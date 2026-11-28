const rateLimit = require('express-rate-limit');

const isRateLimitBypassed = () => process.env.DISABLE_RATE_LIMIT === 'true';

function createLimiter({ windowMs, max, message }) {
  return rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    skip: isRateLimitBypassed,
    message: { error: message },
  });
}

const loginLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: 15,
  message: 'Too many login attempts from this IP. Please wait 15 minutes and try again.',
});

const registerLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: 12,
  message: 'Too many registration attempts. Please try again later.',
});

const sensitiveActionLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: 25,
  message: 'Too many requests for this protected action. Please wait before retrying.',
});

const apiLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: 300,
  message: 'Rate limit exceeded. Please slow down your requests.',
});

module.exports = {
  loginLimiter,
  registerLimiter,
  sensitiveActionLimiter,
  apiLimiter,
};
