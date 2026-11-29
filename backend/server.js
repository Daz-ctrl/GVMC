const path = require('path');
const express = require('express');
const cookieParser = require('cookie-parser');
const helmet = require('helmet');
const env = require('./config/env');
const prisma = require('./config/prisma');
const { sanitizeDbError } = require('./config/dbEnv');
const { isStorageConfigured } = require('./services/storageService');
const { isSmtpConfigured } = require('./services/emailService');
const { apiLimiter } = require('./middleware/rateLimitMiddleware');
const { verifyCsrf } = require('./middleware/csrfMiddleware');
const authRoutes = require('./routes/authRoutes');
const voterRoutes = require('./routes/voterRoutes');
const adminRoutes = require('./routes/adminRoutes');

function createApp() {
  const app = express();

  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:', 'blob:', 'https://*.supabase.co'],
          mediaSrc: ["'self'", 'blob:'],
          connectSrc: ["'self'"],
          fontSrc: ["'self'"],
          objectSrc: ["'none'"],
          frameAncestors: ["'none'"],
        },
      },
    })
  );

  app.use(express.json({ limit: '700kb' }));
  app.use(express.urlencoded({ extended: false, limit: '100kb' }));
  app.use(cookieParser());

  app.get('/api/health', async (req, res) => {
    const missingEnv = env.getMissingProdEnvVars();
    const storageConfigured = isStorageConfigured();
    const smtpConfigured = isSmtpConfigured();
    try {
      await prisma.$queryRaw`SELECT 1`;
      const adminCount = await prisma.admin.count();
      res.json({
        status: missingEnv.length === 0 ? 'ok' : 'degraded',
        database: 'connected',
        tablesReady: true,
        adminSeeded: adminCount > 0,
        storageConfigured,
        smtpConfigured,
        missingEnv,
        service: 'gvmc-vote-portal-demo',
      });
    } catch (err) {
      const safeErr = sanitizeDbError(err);
      console.error('Healthcheck database failure:', safeErr);
      res.status(503).json({
        status: 'error',
        database: safeErr.code === 'P2021' ? 'connected-not-migrated' : 'disconnected',
        tablesReady: false,
        storageConfigured,
        dbErrorCode: safeErr.code,
        dbErrorMessage: safeErr.message,
        missingEnv,
        service: 'gvmc-vote-portal-demo',
      });
    }
  });

  app.use('/api', apiLimiter);
  app.use('/api', verifyCsrf);

  app.use('/api/auth', authRoutes);
  app.use('/api/voter', voterRoutes);
  app.use('/api/admin', adminRoutes);

  const frontendDir = path.resolve(__dirname, '../frontend');
  app.use(express.static(frontendDir));

  app.use('/api', (req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  app.use((err, req, res, next) => {
    console.error('Unhandled server error:', err);
    if (res.headersSent) return next(err);
    return res.status(500).json({ error: 'Internal server error.' });
  });

  return app;
}

if (require.main === module) {
  const app = createApp();
  app.listen(env.port, () => {
    console.log(`GVMC Vote Casting Portal (Educational Demo) running at http://localhost:${env.port}`);
  });
}

module.exports = { createApp };
