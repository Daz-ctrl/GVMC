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
  smtp: (() => {
    const user = (process.env.SMTP_USER || process.env.GMAIL_USER || '').trim();
    const pass = (process.env.SMTP_PASS || process.env.GMAIL_APP_PASSWORD || '').replace(/\s+/g, '');
    const isGmailUser = /@gmail\.com$/i.test(user);
    const host = (process.env.SMTP_HOST || (isGmailUser ? 'smtp.gmail.com' : '')).trim();
    const port = Number(process.env.SMTP_PORT) || (host === 'smtp.gmail.com' ? 465 : 587);
    const secure =
      process.env.SMTP_SECURE !== undefined
        ? process.env.SMTP_SECURE === 'true'
        : port === 465;
    const from =
      (process.env.SMTP_FROM || '').trim() ||
      (user ? `GVMC Vote Casting Portal <${user}>` : 'GVMC Vote Casting Portal <noreply@gvmc-demo.local>');
    return { host, port, secure, user, pass, from };
  })(),
  adminDefault: {
    username: process.env.ADMIN_DEFAULT_USERNAME || 'admin',
    password: process.env.ADMIN_DEFAULT_PASSWORD || 'admin1234',
  },
  supabase: {
    url: (process.env.SUPABASE_URL || '').trim(),
    secretKey: (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim(),
    bucket: (process.env.SUPABASE_STORAGE_BUCKET || 'face-verifications').trim(),
  },
};
