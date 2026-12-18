import { Router } from 'express';
import { Album } from '../models/Album.js';
import { slugSchema } from '../utils/validators.js';

const router = Router();

// GET /api/albums — Return only visible albums
router.get('/albums', async (_req, res, next) => {
  try {
    const albums = await Album.find({ isHidden: false })
      .select('title slug googlePhotosUrl coverImageUrl description credit createdAt')
      .sort({ createdAt: -1 })
      .lean();

    return res.json({ albums });
  } catch (err) {
    return next(err);
  }
});

// GET /api/albums/:slug — Return single visible album (404 if hidden or missing)
router.get('/albums/:slug', async (req, res, next) => {
  try {
    const slug = slugSchema.parse(req.params.slug);

    const album = await Album.findOne({ slug, isHidden: false })
      .select('title slug googlePhotosUrl coverImageUrl description credit createdAt')
      .lean();

    if (!album) {
      return res.status(404).json({ error: 'Album not found' });
    }

    return res.json({ album });
  } catch (err) {
    if (err.name === 'ZodError') {
      return res.status(404).json({ error: 'Album not found' });
    }
    return next(err);
  }
});

export default router;