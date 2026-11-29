const config = require('./config');
const { createApp } = require('./app');
const { createPool } = require('./db/sql');
const { migrate } = require('./db/migrate');

(async () => {
  const pool = createPool(config.db);
  await migrate(pool, { log: console.log });
  const app = createApp(config, { pool });
  app.listen(config.port, () => {
    console.log(`mi-negocio listening on port ${config.port} (${config.baseUrl})`);
  });
})().catch((err) => {
  // Only the message: never dump config (it holds credentials).
  console.error('[startup] failed:', err.code || '', err.message);
  process.exit(1);
});
