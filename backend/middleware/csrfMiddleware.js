const crypto = require('crypto');
const env = require('../config/env');

const CSRF_COOKIE_NAME = 'gvmc_csrf';

function generateCsrfToken() {
  return crypto.randomBytes(24).toString('hex');
}

function setCsrfCookie(res, token) {
  res.cookie(CSRF_COOKIE_NAME, token, {
    httpOnly: false,
    sameSite: 'lax',
    secure: env.cookieSecure,
    maxAge: 4 * 60 * 60 * 1000,
    path: '/',
  });
}

function getOrIssueCsrfToken(req, res) {
  let token = req.cookies?.[CSRF_COOKIE_NAME];
  if (!token || typeof token !== 'string' || token.length < 32) {
    token = generateCsrfToken();
    setCsrfCookie(res, token);
  }
  return token;
}

function verifyCsrf(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    return next();
  }

  const cookieToken = req.cookies?.[CSRF_COOKIE_NAME];
  const headerToken = req.headers['x-csrf-token'];

  if (
    typeof cookieToken !== 'string' ||
    typeof headerToken !== 'string' ||
    cookieToken.length < 32 ||
    cookieToken.length !== headerToken.length
  ) {
    return res.status(403).json({
      error: 'CSRF verification failed. Please refresh the page and try again.',
    });
  }

  const cookieBuf = Buffer.from(cookieToken, 'utf8');
  const headerBuf = Buffer.from(headerToken, 'utf8');

  if (!crypto.timingSafeEqual(cookieBuf, headerBuf)) {
    return res.status(403).json({
      error: 'CSRF token mismatch. Please refresh the page and try again.',
    });
  }

  return next();
}

module.exports = {
  CSRF_COOKIE_NAME,
  getOrIssueCsrfToken,
  verifyCsrf,
};
