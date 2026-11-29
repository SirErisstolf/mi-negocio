// Applies server/db/migrations/NNN_name.sql files in order, once each.
// Runs at startup; a MySQL named lock keeps two app processes from migrating at the same time.
const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, 'migrations');

function splitStatements(sql) {
  return sql
    .split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n')
    .split(/;\s*(?:\n|$)/)
    .map((s) => s.trim())
    .filter(Boolean);
}

async function migrate(pool, { log = () => {} } = {}) {
  const conn = await pool.getConnection();
  try {
    const [[{ db }]] = await conn.query('SELECT DATABASE() AS db');
    if (!db) throw new Error('No database selected: set DB_NAME');
    const lockName = `mi_negocio_migrate:${db}`.slice(0, 64);
    const [[lock]] = await conn.query('SELECT GET_LOCK(?, 30) AS ok', [lockName]);
    if (Number(lock.ok) !== 1) throw new Error('Could not get the migration lock');
    try {
      await conn.query(
        'CREATE TABLE IF NOT EXISTS schema_migrations (version VARCHAR(100) NOT NULL PRIMARY KEY, ' +
          'applied_at DATETIME NOT NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4'
      );
      const [rows] = await conn.query('SELECT version FROM schema_migrations');
      const done = new Set(rows.map((r) => r.version));
      const files = fs.readdirSync(DIR).filter((f) => /^\d+_.+\.sql$/.test(f)).sort();
      for (const file of files) {
        if (done.has(file)) continue;
        for (const statement of splitStatements(fs.readFileSync(path.join(DIR, file), 'utf8'))) {
          await conn.query(statement);
        }
        await conn.query('INSERT INTO schema_migrations (version, applied_at) VALUES (?, UTC_TIMESTAMP())', [file]);
        log(`[db] applied migration ${file}`);
      }
    } finally {
      await conn.query('SELECT RELEASE_LOCK(?)', [lockName]);
    }
  } finally {
    conn.release();
  }
}

module.exports = { migrate, splitStatements };
