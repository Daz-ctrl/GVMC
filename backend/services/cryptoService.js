const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const env = require('../config/env');

const BCRYPT_ROUNDS = 10;
const ENCRYPTION_KEY = crypto.createHash('sha256').update(env.tokenEncryptionKey).digest();

async function hashSecret(value) {
  return bcrypt.hash(String(value), BCRYPT_ROUNDS);
}

async function verifySecret(value, hash) {
  if (!value || !hash) return false;
  return bcrypt.compare(String(value), hash);
}

function generatePersonalCode() {
  return crypto.randomInt(100000, 1000000).toString();
}

function hashCmfsCode(cmfsCode) {
  const normalized = String(cmfsCode).trim().toUpperCase();
  return crypto
    .createHmac('sha256', env.cmfsHmacSecret)
    .update(normalized)
    .digest('hex');
}

function maskCmfsCode(cmfsCode) {
  const normalized = String(cmfsCode).trim().toUpperCase();
  if (normalized.length <= 2) {
    return '****';
  }
  if (normalized.length <= 4) {
    return `***${normalized.slice(-1)}`;
  }
  const suffix = normalized.slice(-2);
  const maskLen = Math.min(6, Math.max(3, normalized.length - 2));
  return `${'*'.repeat(maskLen)}${suffix}`;
}

function generateReceiptCode() {
  return `GVMC-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
}

function createEmailDeliveryToken({ userId, personalCode }, ttlMs = 10 * 60 * 1000) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', ENCRYPTION_KEY, iv);
  const payload = JSON.stringify({
    userId,
    personalCode,
    exp: Date.now() + ttlMs,
  });
  const encrypted = Buffer.concat([cipher.update(payload, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString('base64url');
}

function verifyEmailDeliveryToken(token) {
  try {
    const raw = Buffer.from(String(token), 'base64url');
    if (raw.length < 29) return null;
    const iv = raw.subarray(0, 12);
    const tag = raw.subarray(12, 28);
    const ciphertext = raw.subarray(28);
    const decipher = crypto.createDecipheriv('aes-256-gcm', ENCRYPTION_KEY, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
    const data = JSON.parse(decrypted);
    if (!data || typeof data.userId !== 'number' || typeof data.personalCode !== 'string') {
      return null;
    }
    if (Date.now() > data.exp) {
      return null;
    }
    return data;
  } catch {
    return null;
  }
}

module.exports = {
  hashSecret,
  verifySecret,
  generatePersonalCode,
  hashCmfsCode,
  maskCmfsCode,
  generateReceiptCode,
  createEmailDeliveryToken,
  verifyEmailDeliveryToken,
};
