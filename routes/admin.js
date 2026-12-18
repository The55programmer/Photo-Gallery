import crypto from 'node:crypto';
import { Router } from 'express';
import bcrypt from 'bcrypt';
import { env } from '../config/env.js';
import { Album } from '../models/Album.js';
import {
  ADMIN_COOKIE_NAME,
  adminCookieOptions,
  signAdminToken,
  requireAdmin,
  requireCsrfHeader
} from '../middleware/auth.js';
import { loginLimiter } from '../middleware/rateLimiters.js';
import {
  slugify,
  objectIdSchema,
  loginSchema,
  googlePhotosUrlSchema,
  createAlbumSchema,
  updateAlbumSchema,
  deleteAlbumBodySchema
} from '../utils/validators.js';

const router = Router();

router.use(requireCsrfHeader);

function safeEqualStrings(a, b) {
  const hashA = crypto.createHash('sha256').update(String(a)).digest();
  const hashB = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

async function fetchGoogleAlbumMeta(shareUrl) {
  const pageRes = await fetch(shareUrl, {
    redirect: 'follow',
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0 Safari/537.36'
    }
  });

  const html = await pageRes.text();
  const ogMatch =
    html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) ||
    html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i);

  if (!ogMatch || !ogMatch[1]) return null;

  const imgUrl = ogMatch[1].replace(/&amp;/g, '&').replace(/=w\d+-h\d+[^"']*/, '=w900');
  const parsedImg = new URL(imgUrl);
  if (parsedImg.protocol !== 'https:' || !parsedImg.hostname.endsWith('googleusercontent.com')) {
    return null;
  }

  const imgRes = await fetch(parsedImg.href);
  const mime = (imgRes.headers.get('content-type') || 'image/jpeg').split(';')[0].trim();
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(mime)) return null;

  const buf = await imgRes.arrayBuffer();
  if (buf.byteLength > 650 * 1024) return null;

  const coverDataUrl = `data:${mime};base64,${Buffer.from(buf).toString('base64')}`;
  const titleMatch = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i);
  const suggestedTitle = titleMatch?.[1]?.replace(/\s*[–-]\s*Google Photos$/i, '').trim() || '';

  return { coverDataUrl, suggestedTitle };
}

router.post('/login', loginLimiter, async (req, res, next) => {
  try {
    const { username, password } = loginSchema.parse(req.body);
    const usernameMatches = safeEqualStrings(username, env.ADMIN_USERNAME);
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

router.use(requireAdmin);

router.post('/logout', (_req, res) => {
  res.clearCookie(ADMIN_COOKIE_NAME, {
    httpOnly: true,
    secure: env.isProd,
    sameSite: 'strict',
    path: '/api/admin'
  });
  return res.json({ ok: true });
});

router.get('/me', (req, res) => {
  return res.json({ authenticated: true, username: req.admin.username });
});

// 1-Click Auto-Fetch Cover & Title from Google Photos Link
router.post('/extract-google-cover', async (req, res, next) => {
  try {
    const url = googlePhotosUrlSchema.parse(req.body.googlePhotosUrl);
    const meta = await fetchGoogleAlbumMeta(url);
    if (!meta) {
      return res.status(422).json({
        error: 'Could not extract cover automatically. Drag & drop a photo below instead.'
      });
    }
    return res.json(meta);
  } catch (err) {
    return next(err);
  }
});

router.get('/albums', async (_req, res, next) => {
  try {
    const albums = await Album.find().sort({ createdAt: -1 }).lean();
    return res.json({ albums });
  } catch (err) {
    return next(err);
  }
});

router.post('/albums', async (req, res, next) => {
  try {
    const payload = createAlbumSchema.parse(req.body);
    const derivedSlug = payload.slug || slugify(payload.title) || `album-${Date.now()}`;

    // Automatically grab the Google Photos album cover if admin left cover blank!
    let finalCover = payload.coverImageUrl;
    if (!finalCover) {
      const autoMeta = await fetchGoogleAlbumMeta(payload.googlePhotosUrl).catch(() => null);
      if (autoMeta?.coverDataUrl) finalCover = autoMeta.coverDataUrl;
    }

    const album = await Album.create({
      ...payload,
      coverImageUrl: finalCover,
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

router.delete('/albums/:id', async (req, res, next) => {
  try {
    const albumId = objectIdSchema.parse(req.params.id);
    const { confirmTitle } = deleteAlbumBodySchema.parse(req.body);

    const album = await Album.findById(albumId).lean();
    if (!album) {
      return res.status(404).json({ error: 'Album not found' });
    }

    if (confirmTitle !== album.title) {
      return res.status(400).json({ error: 'Album title confirmation does not match exactly' });
    }

    await Album.findByIdAndDelete(album._id);
    return res.json({ deleted: true });
  } catch (err) {
    return next(err);
  }
});

export default router;