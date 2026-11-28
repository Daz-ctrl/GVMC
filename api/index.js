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
    try {
      await ensureSeededOnce();
    } catch (err) {
      console.error('Database initialization error on serverless request:', err);
      return res.status(503).json({
        error:
          'Neon database is not ready yet. Verify DATABASE_URL in Vercel Environment Variables and ensure Prisma migrations have been applied.',
      });
    }
  }
  return app(req, res);
};
