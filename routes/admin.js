import crypto from 'node:crypto';
import { Router } from 'express';
import bcrypt from 'bcrypt';
import sharp from 'sharp';
import { env } from '../config/env.js';
import { Album } from '../models/Album.js';
import { Photo } from '../models/Photo.js';
import {
  uploadThumbnailToR2,
  uploadOriginalToR2,
  deleteAlbumObjectsFromR2
} from '../services/r2.js';
import {
  ADMIN_COOKIE_NAME,
  adminCookieOptions,
  signAdminToken,
  requireAdmin,
  requireCsrfHeader
} from '../middleware/auth.js';
import { loginLimiter } from '../middleware/rateLimiters.js';
import { uploadPhotosMulter, verifyMagicBytes } from '../middleware/upload.js';
import {
  slugify,
  objectIdSchema,
  loginSchema,
  createAlbumSchema,
  updateAlbumSchema,
  deleteAlbumBodySchema
} from '../utils/validators.js';

const router = Router();

// Enforce custom CSRF header on all state-changing admin calls
router.use(requireCsrfHeader);

function safeEqualStrings(a, b) {
  const hashA = crypto.createHash('sha256').update(String(a)).digest();
  const hashB = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function escapeXml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function createWatermarkSvg(label) {
  const safeText = escapeXml((label || 'PREVIEW ONLY').slice(0, 36));
  return Buffer.from(`
    <svg width="700" height="320" xmlns="http://www.w3.org/2000/svg">
      <g transform="rotate(-24 350 160)">
        <text x="50%" y="50%" text-anchor="middle" dominant-baseline="middle"
              font-family="sans-serif" font-size="34" font-weight="bold"
              fill="rgba(255,255,255,0.42)" stroke="rgba(0,0,0,0.35)" stroke-width="1.2">
          ${safeText}
        </text>
      </g>
    </svg>
  `);
}

// POST /api/admin/login
router.post('/login', loginLimiter, async (req, res, next) => {
  try {
    const { username, password } = loginSchema.parse(req.body);

    const usernameMatches = safeEqualStrings(username, env.ADMIN_USERNAME);
    // Always run bcrypt.compare to eliminate username-enumeration timing differences
    const passwordMatches = await bcrypt.compare(password, env.ADMIN_PASSWORD_HASH);

    if (!usernameMatches || !passwordMatches) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const token = signAdminToken(env.ADMIN_USERNAME);
    res.cookie(ADMIN_COOKIE_NAME, token, adminCookieOptions);
    return res.json({ authenticated: true, username: env.ADMIN_USERNAME });
  } catch (err) {
    return next(err);
  }
});

// Protect EVERY route below with admin JWT verification
router.use(requireAdmin);

// POST /api/admin/logout
router.post('/logout', (_req, res) => {
  res.clearCookie(ADMIN_COOKIE_NAME, {
    httpOnly: true,
    secure: env.isProd,
    sameSite: 'strict',
    path: '/api/admin'
  });
  return res.json({ ok: true });
});

// GET /api/admin/me
router.get('/me', (req, res) => {
  return res.json({ authenticated: true, username: req.admin.username });
});

// GET /api/admin/albums — List all albums (including hidden) with photo counts
router.get('/albums', async (_req, res, next) => {
  try {
    const [albums, counts] = await Promise.all([
      Album.find().sort({ createdAt: -1 }).lean(),
      Photo.aggregate([{ $group: { _id: '$albumId', count: { $sum: 1 } } }])
    ]);

    const countMap = new Map(counts.map((c) => [String(c._id), c.count]));
    const enriched = albums.map((album) => ({
      ...album,
      photoCount: countMap.get(String(album._id)) || 0
    }));

    return res.json({ albums: enriched });
  } catch (err) {
    return next(err);
  }
});

// POST /api/admin/albums — Create album
router.post('/albums', async (req, res, next) => {
  try {
    const payload = createAlbumSchema.parse(req.body);
    const derivedSlug = payload.slug || slugify(payload.title);

    if (!derivedSlug) {
      return res.status(400).json({ error: 'Unable to generate URL-safe slug from title' });
    }

    const album = await Album.create({
      ...payload,
      slug: derivedSlug
    });

    return res.status(201).json({ album });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ error: 'An album with this slug already exists' });
    }
    return next(err);
  }
});

// PATCH /api/admin/albums/:id — Edit metadata or toggle isHidden
router.patch('/albums/:id', async (req, res, next) => {
  try {
    const albumId = objectIdSchema.parse(req.params.id);
    const updates = updateAlbumSchema.parse(req.body);

    const album = await Album.findByIdAndUpdate(
      albumId,
      { $set: updates },
      { new: true, runValidators: true }
    ).lean();

    if (!album) {
      return res.status(404).json({ error: 'Album not found' });
    }

    return res.json({ album });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ error: 'Slug is already in use by another album' });
    }
    return next(err);
  }
});

// POST /api/admin/albums/:id/photos — Upload photos to R2 + store metadata
router.post('/albums/:id/photos', uploadPhotosMulter, verifyMagicBytes, async (req, res, next) => {
  const uploadedForRollback = [];

  try {
    const albumId = objectIdSchema.parse(req.params.id);
    const album = await Album.findById(albumId);

    if (!album) {
      return res.status(404).json({ error: 'Album not found' });
    }

    const watermarkSvg = !album.isFree
      ? createWatermarkSvg(album.credit?.name ? `PREVIEW • ${album.credit.name}` : 'PREVIEW')
      : null;

    const photoDocs = [];

    for (const file of req.files) {
      const uuid = crypto.randomUUID();
      const thumbKey = `thumbs/${album._id}/${uuid}.webp`;
      const fullKey = `originals/${album._id}/${uuid}.${file.verifiedExt}`;

      // Strip sensitive EXIF (GPS coordinates) while keeping orientation & color profile
      const cleanFullBuffer = await sharp(file.buffer)
        .rotate()
        .keepIccProfile()
        .toBuffer();

      let thumbPipeline = sharp(cleanFullBuffer).resize({
        width: album.isFree ? 1000 : 800,
        height: album.isFree ? 1000 : 800,
        fit: 'inside',
        withoutEnlargement: true
      });

      if (watermarkSvg) {
        thumbPipeline = thumbPipeline.composite([{ input: watermarkSvg, gravity: 'center', tile: true }]);
      }

      const thumbBuffer = await thumbPipeline
        .webp({ quality: album.isFree ? 80 : 62 })
        .toBuffer();

      const [thumbUrl] = await Promise.all([
        uploadThumbnailToR2(thumbKey, thumbBuffer, 'image/webp'),
        uploadOriginalToR2(fullKey, cleanFullBuffer, file.verifiedMime)
      ]);

      uploadedForRollback.push({ r2Keys: { thumb: thumbKey, full: fullKey } });

      photoDocs.push({
        albumId: album._id,
        filename: file.safeDisplayName,
        thumbUrl,
        r2Keys: {
          thumb: thumbKey,
          full: fullKey
        }
      });
    }

    const inserted = await Photo.insertMany(photoDocs);

    if (!album.coverImageUrl && inserted.length > 0) {
      album.coverImageUrl = inserted[0].thumbUrl;
      await album.save();
    }

    const safePhotos = inserted.map((p) => ({
      _id: p._id,
      albumId: p.albumId,
      filename: p.filename,
      thumbUrl: p.thumbUrl,
      createdAt: p.createdAt
    }));

    return res.status(201).json({ uploadedCount: safePhotos.length, photos: safePhotos });
  } catch (err) {
    if (uploadedForRollback.length > 0) {
      await deleteAlbumObjectsFromR2(uploadedForRollback).catch((cleanupErr) => {
        console.error('[R2RollbackError]', cleanupErr);
      });
    }
    return next(err);
  }
});

// DELETE /api/admin/albums/:id — Hard delete R2 objects in batches, then DB documents
router.delete('/albums/:id', async (req, res, next) => {
  try {
    const albumId = objectIdSchema.parse(req.params.id);
    const { confirmTitle } = deleteAlbumBodySchema.parse(req.body);

    const album = await Album.findById(albumId).lean();
    if (!album) {
      return res.status(404).json({ error: 'Album not found' });
    }

    if (confirmTitle !== album.title) {
      return res.status(400).json({
        error: 'Album title confirmation does not match exactly'
      });
    }

    const photos = await Photo.find({ albumId: album._id })
      .select('_id +r2Keys.thumb +r2Keys.full')
      .lean();

    const r2Result = await deleteAlbumObjectsFromR2(photos);

    if (r2Result.failedKeys.length > 0) {
      console.error('[R2HardDeleteFailure] Failed to remove keys for album', {
        albumId: String(album._id),
        failedKeys: r2Result.failedKeys
      });
      return res.status(502).json({
        error: 'Cloudflare R2 failed to delete all objects. Database records were kept so you can safely retry.',
        failedCount: r2Result.failedKeys.length
      });
    }

    await Photo.deleteMany({ albumId: album._id });
    await Album.findByIdAndDelete(album._id);

    return res.json({
      deleted: true,
      deletedPhotosCount: photos.length,
      deletedR2ObjectsCount: r2Result.deletedCount
    });
  } catch (err) {
    return next(err);
  }
});

export default router;