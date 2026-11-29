const crypto = require('crypto');
const path = require('path');
const dotenv = require('dotenv');
const { configureDatabaseEnv } = require('./dbEnv');

dotenv.config({ path: path.resolve(process.cwd(), '.env') });
configureDatabaseEnv();

const isProd = process.env.NODE_ENV === 'production';
const isVercel = process.env.VERCEL === '1' || process.env.VERCEL === 'true';

const rawJwt = typeof process.env.JWT_SECRET === 'string' ? process.env.JWT_SECRET.trim() : '';
const hasJwtSecret = rawJwt.length >= 16;

if (isProd && !hasJwtSecret) {
  console.error(
    'WARNING: JWT_SECRET environment variable is missing or shorter than 16 characters. Set JWT_SECRET in Vercel Environment Variables.'
  );
}

const jwtSecret = hasJwtSecret ? rawJwt : 'dev-only-gvmc-jwt-secret-change-in-prod-32ch';

function resolveSubSecret(name, contextLabel, devFallback) {
  const val = process.env[name];
  if (val && val.trim().length >= 16) {
    return val.trim();
  }
  if (isProd) {
    return crypto.createHmac('sha256', jwtSecret).update(contextLabel).digest('hex');
  }
  return devFallback;
}

function getMissingProdEnvVars() {
  const missing = [];
  if (!process.env.DATABASE_URL) missing.push('DATABASE_URL');
  if (isProd && !hasJwtSecret) missing.push('JWT_SECRET');
  return missing;
}

module.exports = {
  port: Number(process.env.PORT) || 4000,
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd,
  isVercel,
  hasJwtSecret,
  getMissingProdEnvVars,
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
  supabase: {
    url: (process.env.SUPABASE_URL || '').trim(),
    secretKey: (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim(),
    bucket: (process.env.SUPABASE_STORAGE_BUCKET || 'face-verifications').trim(),
  },
};
