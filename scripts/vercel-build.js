const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const { configureDatabaseEnv } = require('../backend/config/dbEnv');

const rootDir = path.resolve(__dirname, '..');
const frontendDir = path.join(rootDir, 'frontend');
const publicDir = path.join(rootDir, 'public');

console.log('Preparing static frontend directory (public/) for Vercel CDN...');
fs.rmSync(publicDir, { recursive: true, force: true });
fs.cpSync(frontendDir, publicDir, { recursive: true });

console.log('Running Vercel build: generating Prisma Client...');
execSync('npx prisma generate --schema=backend/prisma/schema.prisma', {
  stdio: 'inherit',
  cwd: rootDir,
});

const { hasDatabaseUrl, migrationUrl } = configureDatabaseEnv();
if (hasDatabaseUrl && migrationUrl) {
  console.log('Database URL detected. Applying Prisma migrations to Supabase PostgreSQL...');
  execSync('npx prisma migrate deploy --schema=backend/prisma/schema.prisma', {
    stdio: 'inherit',
    cwd: rootDir,
    env: { ...process.env, DATABASE_URL: migrationUrl },
  });

  console.log('Ensuring initial mock election and admin seed exist in PostgreSQL...');
  execSync('node backend/prisma/seed.js', {
    stdio: 'inherit',
    cwd: rootDir,
    env: { ...process.env, DATABASE_URL: migrationUrl },
  });
} else {
  console.warn(
    'Warning: DATABASE_URL is not set in build environment. Skipping automatic migrate deploy and seed.'
  );
}
