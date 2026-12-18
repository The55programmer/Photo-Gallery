import multer from 'multer';
import { ZodError } from 'zod';
import { env } from '../config/env.js';

export function errorHandler(err, _req, res, _next) {
  if (err instanceof ZodError) {
    return res.status(400).json({
      error: 'Validation failed',
      details: err.flatten().fieldErrors
    });
  }

  if (err instanceof multer.MulterError) {
    const message =
      err.code === 'LIMIT_FILE_SIZE'
        ? 'File exceeds maximum allowed size (25 MB)'
        : err.code === 'LIMIT_FILE_COUNT'
          ? 'Too many files in one upload (max 20)'
          : 'Invalid file upload payload';
    return res.status(400).json({ error: message });
  }

  const statusCode = err.statusCode && err.statusCode >= 400 && err.statusCode < 500 ? err.statusCode : 500;

  if (statusCode === 500) {
    console.error('[UnhandledError]', env.isProd ? err.message : err);
  }

  return res.status(statusCode).json({
    error: statusCode === 500 && env.isProd ? 'Internal server error' : err.message || 'Request failed'
  });
}