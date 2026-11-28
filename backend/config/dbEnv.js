function appendQueryParam(urlStr, key, value) {
  if (!urlStr) return urlStr;
  const hasKey = new RegExp(`[?&]${key}=`, 'i').test(urlStr);
  if (hasKey) return urlStr;
  const sep = urlStr.includes('?') ? '&' : '?';
  return `${urlStr}${sep}${key}=${value}`;
}

function configureDatabaseEnv() {
  const rawDbUrl =
    process.env.DATABASE_URL ||
    process.env.POSTGRES_PRISMA_URL ||
    process.env.POSTGRES_URL ||
    process.env.NEON_DATABASE_URL ||
    '';

  const trimmedDbUrl = rawDbUrl.trim();
  if (!trimmedDbUrl) {
    return {
      hasDatabaseUrl: false,
      runtimeUrl: '',
      migrationUrl: '',
    };
  }

  let runtimeUrl = trimmedDbUrl;
  if (runtimeUrl.includes('-pooler.')) {
    runtimeUrl = appendQueryParam(runtimeUrl, 'pgbouncer', 'true');
  }

  const rawDirectUrl =
    process.env.DIRECT_URL ||
    process.env.POSTGRES_URL_NON_POOLING ||
    process.env.NEON_DIRECT_URL ||
    '';

  let migrationUrl = rawDirectUrl.trim();
  if (!migrationUrl) {
    migrationUrl = trimmedDbUrl.includes('-pooler.')
      ? trimmedDbUrl.replace('-pooler.', '.')
      : trimmedDbUrl;
  }

  process.env.DATABASE_URL = runtimeUrl;
  if (migrationUrl) {
    process.env.DIRECT_URL = migrationUrl;
  }

  return {
    hasDatabaseUrl: true,
    runtimeUrl,
    migrationUrl,
  };
}

function sanitizeDbError(err) {
  const code = err?.code || 'DB_ERROR';
  const rawMsg = String(err?.message || 'Database connection failed');
  // Redact any postgresql:// credential URLs before returning to client
  const safeMsg = rawMsg.replace(/postgres(?:ql)?:\/\/[^\s'"]+/gi, '[REDACTED_DB_URL]');
  return { code, message: safeMsg };
}

module.exports = {
  configureDatabaseEnv,
  sanitizeDbError,
};
