import { Router } from 'express';
import { Album } from '../models/Album.js';
import { Photo } from '../models/Photo.js';
import { createPresignedOriginalUrl } from '../services/r2.js';
import { downloadLimiter } from '../middleware/rateLimiters.js';
import { slugSchema, objectIdSchema } from '../utils/validators.js';

const router = Router();

// GET /api/albums — Return only visible albums
router.get('/albums', async (_req, res, next) => {
  try {
    const albums = await Album.find({ isHidden: false })
      .select('title slug coverImageUrl isFree pricePerPhoto priceAllAlbum createdAt')
      .sort({ createdAt: -1 })
      .lean();

    return res.json({ albums });
  } catch (err) {
    return next(err);
  }
});

// GET /api/albums/:slug — Return visible album + safe photo previews
router.get('/albums/:slug', async (req, res, next) => {
  try {
    const slug = slugSchema.parse(req.params.slug);

    const album = await Album.findOne({ slug, isHidden: false })
      .select(
        'title slug coverImageUrl isFree pricePerPhoto priceAllAlbum credit paymentQrUrl createdAt'
      )
      .lean();

    if (!album) {
      return res.status(404).json({ error: 'Album not found' });
    }

    // Explicitly exclude r2Keys; never generate signed full-res URLs here
    const photos = await Photo.find({ albumId: album._id })
      .select('_id albumId filename thumbUrl createdAt')
      .sort({ createdAt: 1 })
      .lean();

    const safeAlbum = {
      _id: album._id,
      title: album.title,
      slug: album.slug,
      coverImageUrl: album.coverImageUrl,
      isFree: album.isFree,
      pricePerPhoto: album.isFree ? 0 : album.pricePerPhoto,
      priceAllAlbum: album.isFree ? 0 : album.priceAllAlbum,
      credit: {
        name: album.credit?.name || '',
        ig: album.credit?.ig || '',
        message: album.credit?.message || ''
      },
      paymentQrUrl: album.isFree ? '' : album.paymentQrUrl,
      createdAt: album.createdAt
    };

    return res.json({ album: safeAlbum, photos });
  } catch (err) {
    if (err.name === 'ZodError') {
      return res.status(404).json({ error: 'Album not found' });
    }
    return next(err);
  }
});

// GET /api/photos/:id/download — Verify album visibility + free status, issue 60s signed URL
router.get('/photos/:id/download', downloadLimiter, async (req, res, next) => {
  try {
    const photoId = objectIdSchema.parse(req.params.id);

    const photo = await Photo.findById(photoId)
      .select('_id albumId filename +r2Keys.full')
      .lean();

    if (!photo || !photo.r2Keys?.full) {
      return res.status(404).json({ error: 'Photo not found' });
    }

    const album = await Album.findById(photo.albumId)
      .select('_id isHidden isFree')
      .lean();

    if (!album || album.isHidden !== false || album.isFree !== true) {
      return res.status(403).json({
        error: 'Direct download is forbidden for this album'
      });
    }

    const signedUrl = await createPresignedOriginalUrl(photo.r2Keys.full, photo.filename, 60);

    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');

    if (req.query.format === 'json') {
      return res.json({ downloadUrl: signedUrl, expiresIn: 60 });
    }

    return res.redirect(302, signedUrl);
  } catch (err) {
    return next(err);
  }
});

export default router;