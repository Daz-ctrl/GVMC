const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const EmbeddedPostgres = require('embedded-postgres').default;

async function startLocalDev() {
  const dbDir = path.resolve(__dirname, '../.pgdata');
  const pgPort = 54320;
  const pgPassword = 'gvmc_local_dev';
  const dbName = 'gvmc_vote_portal';

  const isInitialized = fs.existsSync(path.join(dbDir, 'PG_VERSION'));

  const pg = new EmbeddedPostgres({
    databaseDir: dbDir,
    user: 'postgres',
    password: pgPassword,
    port: pgPort,
    persistent: true,
  });

  if (!isInitialized) {
    console.log('Initializing local embedded PostgreSQL cluster...');
    await pg.initialise();
  }

  console.log(`Starting local PostgreSQL on port ${pgPort}...`);
  await pg.start();

  try {
    await pg.createDatabase(dbName);
  } catch (err) {
    // Database already exists on persistent cluster
    if (!String(err.message || '').includes('already exists')) {
      console.warn('Database creation note:', err.message);
    }
  }

  const databaseUrl = `postgresql://postgres:${pgPassword}@localhost:${pgPort}/${dbName}?schema=public`;
  process.env.DATABASE_URL = databaseUrl;

  console.log('Applying Prisma migrations...');
  execSync('npx prisma migrate deploy --schema=backend/prisma/schema.prisma', {
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: databaseUrl },
  });

  const env = require('./config/env');
  const prisma = require('./config/prisma');
  const { seedDatabase } = require('./prisma/seed');
  const { createApp } = require('./server');

  console.log('Seeding default administrator, mock election, and demo voters...');
  await seedDatabase();

  const app = createApp();
  const server = app.listen(env.port, () => {
    console.log(`\nGVMC Vote Casting Portal (Local Demo) is running at http://localhost:${env.port}`);
    console.log(`Voter Login:  http://localhost:${env.port}/index.html`);
    console.log(`Registration: http://localhost:${env.port}/register.html`);
    console.log(`Admin Portal: http://localhost:${env.port}/admin.html`);
  });

  const shutdown = async () => {
    console.log('\nShutting down local server and PostgreSQL...');
    server.close(async () => {
      await prisma.$disconnect();
      await pg.stop();
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

startLocalDev().catch((err) => {
  console.error('Failed to start local environment:', err);
  process.exit(1);
});
