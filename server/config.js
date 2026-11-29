const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const isProduction = process.env.NODE_ENV === 'production';

const config = {
  isProduction,
  port: parseInt(process.env.PORT, 10) || 3000,
  baseUrl: (process.env.BASE_URL || 'http://localhost:3000').replace(/\/+$/, ''),
  dataDir: process.env.DATA_DIR
    ? path.resolve(process.env.DATA_DIR)
    : path.join(__dirname, '..', 'data'),
  sessionSecret: process.env.SESSION_SECRET || '',
  adminEmail: (process.env.ADMIN_EMAIL || '').trim().toLowerCase(),
  adminPasswordHash: process.env.ADMIN_PASSWORD_HASH || '',
  bcryptRounds: parseInt(process.env.BCRYPT_ROUNDS, 10) || 12,
  inviteTtlDays: 7,
  // Trimmed: a stray space pasted into cPanel's env var form breaks the login.
  db: {
    host: (process.env.DB_HOST || '').trim() || '127.0.0.1',
    port: parseInt(process.env.DB_PORT, 10) || 3306,
    socketPath: (process.env.DB_SOCKET || '').trim(),
    database: (process.env.DB_NAME || '').trim(),
    user: (process.env.DB_USER || '').trim(),
    password: (process.env.DB_PASSWORD || '').trim(),
  },
};

// Some hosts (e.g. LiteSpeed SetEnv) mangle "$" in env values, which bcrypt hashes are full of.
// So the hash may also be given hex-encoded (what scripts/hash-password.js prints): only 0-9a-f.
const BCRYPT_RE = /^\$2[aby]\$\d\d\$[./A-Za-z0-9]{53}$/;
function decodeHash(value) {
  const v = String(value || '').trim();
  if (/^[0-9a-f]{120}$/i.test(v)) {
    const decoded = Buffer.from(v, 'hex').toString('utf8');
    if (BCRYPT_RE.test(decoded)) return decoded;
  }
  return v;
}
config.adminPasswordHash = decodeHash(config.adminPasswordHash);

if (config.adminPasswordHash && !BCRYPT_RE.test(config.adminPasswordHash)) {
  // Never log the value itself, only its shape.
  console.error(
    `[config] ADMIN_PASSWORD_HASH does not look like a bcrypt hash (length ${config.adminPasswordHash.length}). ` +
      'Admin login will fail. Use the hex value printed by scripts/hash-password.js.'
  );
}

if (!config.db.database || !config.db.user) {
  throw new Error('DB_NAME and DB_USER must be set (see .env.example)');
}

if (!config.sessionSecret) {
  if (isProduction) {
    throw new Error('SESSION_SECRET must be set in production');
  }
  config.sessionSecret = 'dev-only-secret-change-me';
}

module.exports = config;
