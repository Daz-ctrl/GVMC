const { PrismaClient } = require('@prisma/client');
const { configureDatabaseEnv } = require('./dbEnv');

configureDatabaseEnv();

const globalForPrisma = globalThis;

const prisma =
  globalForPrisma.__prismaClient ||
  new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  });

// Always cache across warm serverless invocations (Vercel + Neon) and dev reloads
globalForPrisma.__prismaClient = prisma;

module.exports = prisma;
