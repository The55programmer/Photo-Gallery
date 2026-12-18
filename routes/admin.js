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

// POST /api/admin/login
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

// Protect EVERY admin route below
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

// GET /api/admin/albums — List all albums (including hidden)
router.get('/albums', async (_req, res, next) => {
  try {
    const albums = await Album.find().sort({ createdAt: -1 }).lean();
    return res.json({ albums });
  } catch (err) {
    return next(err);
  }
});

// POST /api/admin/albums — Create album with Google Photos link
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

// PATCH /api/admin/albums/:id — Edit album or toggle isHidden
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

// DELETE /api/admin/albums/:id — Require exact title confirmation and delete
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

    await Album.findByIdAndDelete(album._id);
    return res.json({ deleted: true });
  } catch (err) {
    return next(err);
  }
});

export default router;