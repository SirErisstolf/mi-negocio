const crypto = require('crypto');
const { HttpError } = require('../utils/validate');

function securityHeaders(req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; " +
      "object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"
  );
  next();
}

function ensureCsrfToken(session) {
  if (!session.csrfToken) session.csrfToken = crypto.randomBytes(24).toString('base64url');
  return session.csrfToken;
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

// Every state-changing request must send the session's token in the X-CSRF-Token header.
// Forms on other sites can't set custom headers, and can't read the token.
function csrfProtection(req, res, next) {
  if (SAFE_METHODS.has(req.method)) return next();
  const expected = req.session && req.session.csrfToken;
  const given = req.get('x-csrf-token') || '';
  if (
    !expected ||
    given.length !== expected.length ||
    !crypto.timingSafeEqual(Buffer.from(given), Buffer.from(expected))
  ) {
    return next(new HttpError(403, 'Tu sesión expiró. Recarga la página e inténtalo de nuevo.'));
  }
  next();
}

module.exports = { securityHeaders, csrfProtection, ensureCsrfToken };
