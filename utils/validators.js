import { z } from 'zod';

export function slugify(text) {
  return text
    .toString()
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100);
}

const ALLOWED_GOOGLE_PHOTO_HOSTS = new Set([
  'photos.app.goo.gl',
  'photos.google.com'
]);

export const googlePhotosUrlSchema = z
  .string()
  .trim()
  .min(1, 'Google Photos link is required')
  .max(1024)
  .refine((val) => {
    try {
      const parsed = new URL(val);
      return (
        parsed.protocol === 'https:' &&
        ALLOWED_GOOGLE_PHOTO_HOSTS.has(parsed.hostname.toLowerCase())
      );
    } catch {
      return false;
    }
  }, 'Must be an https://photos.app.goo.gl/... or https://photos.google.com/... share link');

const optionalCoverUrlSchema = z
  .string()
  .trim()
  .max(900000, 'Cover image is too large')
  .default('')
  .refine((val) => {
    if (!val) return true;
    // Allow compressed browser/server base64 images (SVG blocked to prevent XSS)
    if (/^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(val)) {
      return true;
    }
    if (/^\/(?!\/)[a-zA-Z0-9/_.-]+$/.test(val) && !val.includes('..')) {
      return true;
    }
    try {
      const parsed = new URL(val);
      return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
      return false;
    }
  }, 'Invalid cover image format');

const instagramHandleSchema = z
  .string()
  .trim()
  .max(120)
  .default('')
  .transform((val) => {
    if (!val) return '';
    let cleaned = val;
    if (/^https?:\/\/(www\.)?instagram\.com\//i.test(cleaned)) {
      try {
        const parsed = new URL(cleaned);
        cleaned = parsed.pathname.split('/').filter(Boolean)[0] || '';
      } catch {
        return '__INVALID__';
      }
    }
    return cleaned.replace(/^@/, '').trim();
  })
  .refine(
    (handle) => handle === '' || /^[a-zA-Z0-9._]{1,30}$/.test(handle),
    'Invalid Instagram handle or URL'
  );

export const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1)
  .max(100)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug must be lowercase alphanumeric with hyphens');

export const objectIdSchema = z
  .string()
  .regex(/^[a-fA-F0-9]{24}$/, 'Invalid identifier format');

export const loginSchema = z.object({
  username: z.string().trim().min(1).max(64),
  password: z.string().min(1).max(256)
});

export const createAlbumSchema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(160),
  slug: slugSchema.optional(),
  googlePhotosUrl: googlePhotosUrlSchema,
  coverImageUrl: optionalCoverUrlSchema,
  description: z.string().trim().max(300).default(''),
  isHidden: z.boolean().default(false),
  credit: z
    .object({
      name: z.string().trim().max(120).default(''),
      ig: instagramHandleSchema,
      message: z.string().trim().max(500).default('')
    })
    .default({})
});

export const updateAlbumSchema = createAlbumSchema.partial();

export const deleteAlbumBodySchema = z.object({
  confirmTitle: z.string().min(1, 'Confirmation title is required')
});