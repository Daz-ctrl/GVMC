const prisma = require('../backend/config/prisma');
const { seedDatabase } = require('../backend/prisma/seed');
const { createApp } = require('../backend/server');

const app = createApp();
let seedInitPromise = null;

async function ensureSeededOnce() {
  if (!seedInitPromise) {
    seedInitPromise = (async () => {
      const adminCount = await prisma.admin.count();
      if (adminCount === 0) {
        await seedDatabase();
      }
    })().catch((err) => {
      // Reset so a subsequent request can retry if transient DB wake-up occurred
      seedInitPromise = null;
      throw err;
    });
  }
  return seedInitPromise;
}

module.exports = async (req, res) => {
  try {
    await ensureSeededOnce();
  } catch (err) {
    console.error('Database initialization error on serverless request:', err);
    return res.status(500).json({
      error: 'Database connection or migration check failed. Verify DATABASE_URL and Prisma migrations on Neon.',
    });
  }
  return app(req, res);
};
