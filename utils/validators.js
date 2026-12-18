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

const optionalHttpUrlSchema = z
  .string()
  .trim()
  .max(1024)
  .default('')
  .refine((val) => {
    if (!val) return true;
    try {
      const parsed = new URL(val);
      return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
      return false;
    }
  }, 'URL must start with http:// or https://');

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
  coverImageUrl: optionalHttpUrlSchema,
  isHidden: z.boolean().default(false),
  isFree: z.boolean().default(true),
  pricePerPhoto: z.coerce.number().min(0).max(1_000_000).default(0),
  priceAllAlbum: z.coerce.number().min(0).max(10_000_000).default(0),
  credit: z
    .object({
      name: z.string().trim().max(120).default(''),
      ig: instagramHandleSchema,
      message: z.string().trim().max(500).default('')
    })
    .default({}),
  paymentQrUrl: optionalHttpUrlSchema
});

export const updateAlbumSchema = createAlbumSchema.partial();

export const deleteAlbumBodySchema = z.object({
  confirmTitle: z.string().min(1, 'Confirmation title is required')
});