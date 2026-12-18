import path from 'node:path';
import multer from 'multer';
import { fileTypeFromBuffer } from 'file-type';

const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export const uploadPhotosMulter = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 25 * 1024 * 1024, // 25 MB max per photo
    files: 20 // Max 20 photos per upload batch
  },
  fileFilter(_req, file, cb) {
    // Preliminary header check; magic-byte check runs immediately after
    if (!ALLOWED_IMAGE_MIMES.has(file.mimetype)) {
      const err = new Error('Only JPEG, PNG, and WebP images are permitted (SVG/HTML rejected)');
      err.statusCode = 400;
      return cb(err);
    }
    return cb(null, true);
  }
}).array('photos', 20);

export async function verifyMagicBytes(req, res, next) {
  try {
    if (!Array.isArray(req.files) || req.files.length === 0) {
      return res.status(400).json({ error: 'At least one image file is required' });
    }

    for (const file of req.files) {
      const detected = await fileTypeFromBuffer(file.buffer);
      if (!detected || !ALLOWED_IMAGE_MIMES.has(detected.mime)) {
        return res.status(400).json({
          error: 'File content failed magic-byte verification. Only valid JPEG, PNG, or WebP files are allowed.'
        });
      }

      file.verifiedMime = detected.mime;
      file.verifiedExt = detected.ext;
      file.safeDisplayName = sanitizeDisplayFilename(file.originalname, detected.ext);
    }

    return next();
  } catch (err) {
    return next(err);
  }
}

function sanitizeDisplayFilename(originalname, fallbackExt) {
  const base = path.basename(originalname || `photo.${fallbackExt}`);
  const cleaned = base
    .replace(/[\u0000-\u001f\u007f<>:"/\\|?*]/g, '_')
    .trim()
    .slice(0, 180);
  return cleaned || `photo.${fallbackExt}`;
}