const { configureDatabaseEnv, sanitizeDbError } = require('../backend/config/dbEnv');

configureDatabaseEnv();

const prisma = require('../backend/config/prisma');
const { seedDatabase } = require('../backend/prisma/seed');
const { createApp } = require('../backend/server');

const app = createApp();
let seedInitPromise = null;

const NON_DB_PATHS = new Set([
  '/api/health',
  '/api/auth/csrf-token',
  '/api/auth/metadata',
  '/api/auth/logout',
]);

async function ensureSeededOnce() {
  if (!seedInitPromise) {
    seedInitPromise = (async () => {
      const adminCount = await prisma.admin.count();
      if (adminCount === 0) {
        await seedDatabase();
      }
    })().catch((err) => {
      seedInitPromise = null;
      throw err;
    });
  }
  return seedInitPromise;
}

module.exports = async (req, res) => {
  const pathname = (req.url || '').split('?')[0];
  if (pathname.startsWith('/api/') && !NON_DB_PATHS.has(pathname)) {
    if (!process.env.DATABASE_URL) {
      return res.status(503).json({
        error:
          'DATABASE_URL is not configured in Vercel Environment Variables. Add your Supabase PostgreSQL connection string and redeploy.',
      });
    }

    try {
      await ensureSeededOnce();
    } catch (err) {
      const safeErr = sanitizeDbError(err);
      console.error('Database initialization error on serverless request:', safeErr);

      if (safeErr.code === 'P2021') {
        return res.status(503).json({
          error:
            'Supabase PostgreSQL connected, but schema tables are not migrated yet (P2021). Trigger a Redeploy in Vercel (without build cache) so Prisma migrations apply.',
        });
      }

      return res.status(503).json({
        error: `Supabase database error (${safeErr.code}): ${safeErr.message}`,
      });
    }
  }
  return app(req, res);
};
