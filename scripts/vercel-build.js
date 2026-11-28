const { execSync } = require('child_process');

console.log('Running Vercel build: generating Prisma Client...');
execSync('npx prisma generate --schema=backend/prisma/schema.prisma', {
  stdio: 'inherit',
});

const migrationUrl = process.env.DIRECT_URL || process.env.DATABASE_URL;
if (migrationUrl) {
  console.log('Database URL detected. Applying Prisma migrations to PostgreSQL (Neon)...');
  execSync('npx prisma migrate deploy --schema=backend/prisma/schema.prisma', {
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: migrationUrl },
  });

  console.log('Ensuring initial mock election and admin seed exist in PostgreSQL...');
  execSync('node backend/prisma/seed.js', {
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: migrationUrl },
  });
} else {
  console.warn(
    'Warning: DATABASE_URL / DIRECT_URL is not set in build environment. Skipping automatic migrate deploy and seed.'
  );
}
