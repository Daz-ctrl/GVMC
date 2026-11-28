const crypto = require('crypto');
const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const isProd = process.env.NODE_ENV === 'production';
const isVercel = process.env.VERCEL === '1' || process.env.VERCEL === 'true';

function resolveJwtSecret() {
  const val = process.env.JWT_SECRET;
  if (val && val.trim().length >= 16) {
    return val.trim();
  }
  if (isProd) {
    throw new Error('Missing or insecure required environment variable: JWT_SECRET (min 16 chars)');
  }
  return 'dev-only-gvmc-jwt-secret-change-in-prod-32ch';
}

const jwtSecret = resolveJwtSecret();

function resolveSubSecret(name, contextLabel, devFallback) {
  const val = process.env[name];
  if (val && val.trim().length >= 16) {
    return val.trim();
  }
  if (isProd) {
    // Derive a deterministic domain-separated key from JWT_SECRET when optional sub-keys are omitted
    return crypto.createHmac('sha256', jwtSecret).update(contextLabel).digest('hex');
  }
  return devFallback;
}

module.exports = {
  port: Number(process.env.PORT) || 4000,
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd,
  isVercel,
  appOrigin:
    process.env.APP_ORIGIN ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : 'http://localhost:4000'),
  cookieSecure: process.env.COOKIE_SECURE === 'true' || isProd || isVercel,
  jwtSecret,
  cmfsHmacSecret: resolveSubSecret(
    'CMFS_HMAC_SECRET',
    'gvmc-cmfs-hmac-key',
    'dev-only-cmfs-hmac-secret-change-in-prod'
  ),
  tokenEncryptionKey: resolveSubSecret(
    'TOKEN_ENCRYPTION_KEY',
    'gvmc-email-token-enc-key',
    'dev-only-token-encryption-key-32-chars'
  ),
  smtp: {
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT) || 587,
    secure: process.env.SMTP_SECURE === 'true',
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.SMTP_FROM || 'GVMC Vote Casting Portal (Demo) <noreply@gvmc-demo.local>',
  },
  adminDefault: {
    username: process.env.ADMIN_DEFAULT_USERNAME || 'gvmc_admin',
    password: process.env.ADMIN_DEFAULT_PASSWORD || 'Admin@Gvmc2026!',
  },
};
