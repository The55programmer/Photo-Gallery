import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

export const ADMIN_COOKIE_NAME = 'admin_session';

export const adminCookieOptions = {
  httpOnly: true,
  secure: env.isProd,
  sameSite: 'strict',
  path: '/api/admin',
  maxAge: 8 * 60 * 60 * 1000 // 8 hours
};

export function signAdminToken(username) {
  return jwt.sign({ sub: username, role: 'admin' }, env.JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: '8h',
    issuer: 'event-photo-gallery',
    audience: 'event-photo-admin'
  });
}

export function requireCsrfHeader(req, res, next) {
  if (['POST', 'PATCH', 'PUT', 'DELETE'].includes(req.method)) {
    if (req.get('X-Requested-With') !== 'XMLHttpRequest') {
      return res.status(403).json({ error: 'Missing required security header' });
    }
  }
  return next();
}

export function requireAdmin(req, res, next) {
  const token = req.cookies?.[ADMIN_COOKIE_NAME];
  if (!token || typeof token !== 'string') {
    return res.status(401).json({ error: 'Authentication required' });
  }

  try {
    const payload = jwt.verify(token, env.JWT_SECRET, {
      algorithms: ['HS256'],
      issuer: 'event-photo-gallery',
      audience: 'event-photo-admin'
    });

    if (payload.role !== 'admin') {
      return res.status(403).json({ error: 'Insufficient permissions' });
    }

    req.admin = { username: payload.sub };
    return next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired session' });
  }
}