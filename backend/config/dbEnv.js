function appendQueryParam(urlStr, key, value) {
  if (!urlStr) return urlStr;
  const hasKey = new RegExp(`[?&]${key}=`, 'i').test(urlStr);
  if (hasKey) return urlStr;
  const sep = urlStr.includes('?') ? '&' : '?';
  return `${urlStr}${sep}${key}=${value}`;
}

function isSupabaseTransactionPooler(urlStr) {
  return /pooler\.supabase\.com:6543/i.test(urlStr);
}

function deriveDirectMigrationUrl(runtimeUrl) {
  if (isSupabaseTransactionPooler(runtimeUrl)) {
    // Supabase Session Pooler (port 5432) supports Prisma advisory locks when Direct IPv6 isn't used
    return runtimeUrl.replace(/:6543\b/, ':5432').replace(/([?&])pgbouncer=true(&|$)/i, '$1').replace(/[?&]$/, '');
  }
  return runtimeUrl;
}

function configureDatabaseEnv() {
  const rawDbUrl =
    process.env.DATABASE_URL ||
    process.env.SUPABASE_DB_URL ||
    process.env.POSTGRES_PRISMA_URL ||
    process.env.POSTGRES_URL ||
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
  if (isSupabaseTransactionPooler(runtimeUrl) || /pgbouncer/i.test(runtimeUrl)) {
    runtimeUrl = appendQueryParam(runtimeUrl, 'pgbouncer', 'true');
  }
  if (/supabase\.(co|com)/i.test(runtimeUrl)) {
    runtimeUrl = appendQueryParam(runtimeUrl, 'sslmode', 'require');
  }

  const rawDirectUrl =
    process.env.DIRECT_URL ||
    process.env.SUPABASE_DIRECT_URL ||
    process.env.POSTGRES_URL_NON_POOLING ||
    '';

  let migrationUrl = rawDirectUrl.trim() || deriveDirectMigrationUrl(trimmedDbUrl);
  if (/supabase\.(co|com)/i.test(migrationUrl)) {
    migrationUrl = appendQueryParam(migrationUrl, 'sslmode', 'require');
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
  const safeMsg = rawMsg.replace(/postgres(?:ql)?:\/\/[^\s'"]+/gi, '[REDACTED_DB_URL]');
  return { code, message: safeMsg };
}

module.exports = {
  configureDatabaseEnv,
  sanitizeDbError,
};
