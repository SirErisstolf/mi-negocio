// Builds the Express app. Kept separate from index.js so tests can create isolated instances.
const path = require('path');
const fs = require('fs');
const express = require('express');
const session = require('express-session');

const { createGlobalRepo } = require('./db/globalRepo');
const { createTenantRepo } = require('./db/tenantRepo');
const { createDb } = require('./db/sql');
const { securityHeaders, csrfProtection } = require('./middleware/security');
const { createLoginLimiter } = require('./middleware/rateLimit');
const { createTenantResolver } = require('./middleware/tenant');
const { createAuthRouter } = require('./routes/auth');
const { createRegistrationRouter } = require('./routes/registration');
const { createAdminRouter } = require('./routes/admin');
const { createCatalogRouter } = require('./routes/tenant/catalog');
const { createMoneyRouter } = require('./routes/tenant/money');
const { createAccountRouter, createMeRouter } = require('./routes/tenant/account');
const { createLockRouter, requireUnlocked } = require('./routes/tenant/lock');
const { createPosRouter } = require('./routes/tenant/pos');
const { createStorefrontRouter } = require('./routes/tenant/storefront');
const { createPublicRouter } = require('./routes/public');
const { HttpError } = require('./utils/validate');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const PAGES_DIR = path.join(PUBLIC_DIR, 'pages');

// pool: a mysql2 pool whose schema is already migrated (see server/index.js).
function createApp(config, { sessionStore, pool } = {}) {
  if (!pool) throw new Error('createApp needs a MySQL pool');
  const db = createDb(pool);
  const globalRepo = createGlobalRepo(db);
  const tenantDb = (businessId) => createTenantRepo(db, businessId);
  const tenant = createTenantResolver({ globalRepo, tenantDb });
  const limiter = createLoginLimiter();

  if (!sessionStore) {
    fs.mkdirSync(config.dataDir, { recursive: true });
    const FileStore = require('session-file-store')(session);
    sessionStore = new FileStore({
      path: path.join(config.dataDir, 'sessions'),
      ttl: 14 * 24 * 60 * 60,
      retries: 1,
      logFn: () => {},
    });
  }

  const app = express();
  app.set('pagesDir', PAGES_DIR);
  app.set('trust proxy', 1); // cPanel/Passenger sits behind a proxy
  app.disable('x-powered-by');
  app.use(securityHeaders);
  app.use(express.json({ limit: '200kb' }));
  app.use(
    session({
      name: 'mn.sid',
      secret: config.sessionSecret,
      store: sessionStore,
      resave: false,
      saveUninitialized: false,
      rolling: true,
      cookie: {
        httpOnly: true,
        sameSite: 'lax',
        secure: config.isProduction,
        maxAge: 14 * 24 * 60 * 60 * 1000,
      },
    })
  );

  // express-session sends the body before the store has finished saving, so a fast next
  // request (unlock → open Administración, csrf → login) could read the old session.
  // Save first, then answer.
  app.use((req, res, next) => {
    const json = res.json.bind(res);
    res.json = (body) => {
      const s = req.session;
      // Anonymous visitors (public catalog) keep having no session at all.
      if (!s || typeof s.save !== 'function' || !Object.keys(s).some((k) => k !== 'cookie')) return json(body);
      s.save((err) => (err ? next(err) : json(body)));
      return res;
    };
    next();
  });

  app.use('/assets', express.static(path.join(PUBLIC_DIR, 'assets'), { maxAge: '1h' }));
  app.use('/help', express.static(path.join(PUBLIC_DIR, 'help'), { maxAge: '1h' }));

  const page = (name) => (req, res) => res.sendFile(name, { root: PAGES_DIR });

  // ----- public pages -----
  app.get('/', async (req, res) => {
    if (req.session && req.session.businessId) {
      const business = await globalRepo.findBusinessById(req.session.businessId);
      if (business) return res.redirect(`/b/${business.slug}/caja`);
    }
    res.redirect('/ingresar');
  });
  app.get('/ingresar', page('login.html'));
  app.get('/registro', page('register.html'));
  app.get('/admin', page('admin.html'));
  app.use(createPublicRouter({ globalRepo, tenantDb, pagesDir: PAGES_DIR }));
  app.get('/api/health', async (req, res) => {
    try {
      await pool.query('SELECT 1');
      res.json({ status: 'ok', db: 'ok' });
    } catch {
      res.status(503).json({ status: 'error', db: 'unavailable' });
    }
  });

  // ----- public + admin API (CSRF-protected) -----
  app.use('/api', csrfProtection);
  app.use('/api', createAuthRouter({ globalRepo, limiter }));
  app.use(
    '/api',
    createRegistrationRouter({ globalRepo, tenantDb, bcryptRounds: config.bcryptRounds })
  );
  app.use('/api/admin', createAdminRouter({ globalRepo, limiter, config }));

  // ----- tenant API: /b/:slug/api/... -----
  const tenantApi = express.Router({ mergeParams: true });
  tenantApi.use(csrfProtection);
  tenantApi.use(tenant.api);
  // Caja: available without the owner PIN.
  tenantApi.use(createMeRouter());
  tenantApi.use(createLockRouter({ globalRepo, limiter, bcryptRounds: config.bcryptRounds }));
  tenantApi.use(createPosRouter());
  // Administración: everything below needs the PIN unlock.
  tenantApi.use(requireUnlocked);
  tenantApi.use(createAccountRouter({ globalRepo, bcryptRounds: config.bcryptRounds }));
  tenantApi.use(createCatalogRouter());
  tenantApi.use(createMoneyRouter());
  tenantApi.use(createStorefrontRouter({ globalRepo }));
  tenantApi.use((req, res, next) => next(new HttpError(404, 'No encontrado.')));
  app.use('/b/:slug/api', tenantApi);

  // ----- tenant pages: every /b/:slug/... path serves the app shell -----
  app.get('/b/:slug', (req, res) => res.redirect(`/b/${encodeURIComponent(req.params.slug)}/caja`));
  app.get('/b/:slug/{*rest}', tenant.page, page('app.html'));

  // ----- 404 + errors -----
  app.use('/api', (req, res, next) => next(new HttpError(404, 'No encontrado.')));
  app.use((req, res) => res.status(404).sendFile('404.html', { root: PAGES_DIR }));

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    let status = err.status || err.statusCode || 500;
    let message = err instanceof HttpError ? err.message : 'Ocurrió un error inesperado. Inténtalo de nuevo.';
    if (err.type === 'entity.parse.failed') message = 'La solicitud no es válida.';
    if (err.type === 'entity.too.large') message = 'La solicitud es demasiado grande.';
    if (status >= 500) {
      status = 500;
      console.error(err);
    }
    res.status(status).json(err.code ? { error: message, code: err.code } : { error: message });
  });

  return app;
}

module.exports = { createApp };
