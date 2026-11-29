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
};

if (!config.sessionSecret) {
  if (isProduction) {
    throw new Error('SESSION_SECRET must be set in production');
  }
  config.sessionSecret = 'dev-only-secret-change-me';
}

module.exports = config;
