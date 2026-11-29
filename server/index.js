// Entry point. If startup fails (e.g. wrong DB credentials or a missing module), the reason is
// also written to startup-error.log in the app folder, because on cPanel/Passenger the console
// output is hard to reach. Only error codes and messages are written, never configuration values.
const fs = require('fs');
const path = require('path');

const ERROR_LOG = path.join(__dirname, '..', 'startup-error.log');

function logStartupError(err) {
  const line = `${new Date().toISOString()} ${err.code || ''} ${err.message}\n`;
  console.error('[startup] failed:', line.trim());
  try {
    fs.appendFileSync(ERROR_LOG, line);
  } catch {
    // nothing else we can do
  }
}

(async () => {
  const config = require('./config');
  const { createApp } = require('./app');
  const { createPool } = require('./db/sql');
  const { migrate } = require('./db/migrate');

  const pool = createPool(config.db);
  await migrate(pool, { log: console.log });
  const app = createApp(config, { pool });
  app.listen(config.port, () => {
    console.log(`mi-negocio listening on port ${config.port} (${config.baseUrl})`);
    try {
      fs.rmSync(ERROR_LOG, { force: true });
    } catch {
      // ignore
    }
  });
})().catch((err) => {
  logStartupError(err);
  process.exit(1);
});
