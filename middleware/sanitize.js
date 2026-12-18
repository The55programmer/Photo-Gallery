function stripDangerousKeys(obj) {
  if (!obj || typeof obj !== 'object') return;
  if (Array.isArray(obj)) {
    for (const item of obj) stripDangerousKeys(item);
    return;
  }

  for (const key of Object.keys(obj)) {
    if (key.startsWith('$') || key.includes('.') || key === '__proto__' || key === 'constructor') {
      delete obj[key];
    } else {
      stripDangerousKeys(obj[key]);
    }
  }
}

export function mongoSanitizeMiddleware(req, _res, next) {
  stripDangerousKeys(req.body);
  stripDangerousKeys(req.query);
  stripDangerousKeys(req.params);
  next();
}