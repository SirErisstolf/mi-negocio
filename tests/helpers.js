const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');
const session = require('express-session');
const request = require('supertest');
const { createApp } = require('../server/app');
const { createPool, createDb } = require('../server/db/sql');
const { migrate } = require('../server/db/migrate');
const { createGlobalRepo } = require('../server/db/globalRepo');

// Tests need a local MySQL/MariaDB user that may create and drop databases.
// Defaults fit a Homebrew install (root, no password); override with TEST_DB_* env vars.
const TEST_DB = {
  host: process.env.TEST_DB_HOST || '127.0.0.1',
  port: parseInt(process.env.TEST_DB_PORT, 10) || 3306,
  user: process.env.TEST_DB_USER || 'root',
  password: process.env.TEST_DB_PASSWORD || '',
};

const ADMIN_EMAIL = 'admin@test.cl';
const ADMIN_PASSWORD = 'admin-password-123';

// A fresh app on its own empty database (mn_test_*), dropped again by cleanup().
async function makeApp() {
  const database = `mn_test_${process.pid}_${crypto.randomBytes(4).toString('hex')}`;
  const server = await mysql.createConnection(TEST_DB);
  await server.query(`CREATE DATABASE \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  const pool = createPool({ ...TEST_DB, database });
  await migrate(pool);
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mi-negocio-test-'));
  const config = {
    isProduction: false,
    port: 0,
    baseUrl: 'http://localhost:3000',
    dataDir,
    sessionSecret: 'test-secret',
    adminEmail: ADMIN_EMAIL,
    adminPasswordHash: bcrypt.hashSync(ADMIN_PASSWORD, 4),
    bcryptRounds: 4,
    inviteTtlDays: 7,
  };
  const app = createApp(config, { sessionStore: new session.MemoryStore(), pool });
  const cleanup = async () => {
    await pool.end();
    await server.query(`DROP DATABASE IF EXISTS \`${database}\``);
    await server.end();
    fs.rmSync(dataDir, { recursive: true, force: true });
  };
  return { app, dataDir, pool, globalRepo: createGlobalRepo(createDb(pool)), cleanup };
}

// A supertest agent that keeps cookies and sends the CSRF token automatically.
async function client(app) {
  const agent = request.agent(app);
  const c = { agent, token: null };
  c.refreshCsrf = async () => {
    c.token = (await agent.get('/api/csrf')).body.token;
  };
  await c.refreshCsrf();
  for (const method of ['post', 'put', 'delete']) {
    c[method] = (url, body) => agent[method](url).set('X-CSRF-Token', c.token).send(body);
  }
  c.get = (url) => agent.get(url);
  return c;
}

async function adminClient(app) {
  const c = await client(app);
  const res = await c.post('/api/admin/login', { email: ADMIN_EMAIL, password: ADMIN_PASSWORD });
  if (res.status !== 200) throw new Error(`admin login failed: ${res.status}`);
  c.token = res.body.csrfToken;
  return c;
}

async function createInvite(admin, businessName = '') {
  const res = await admin.post('/api/admin/invites', { businessName });
  return new URL(res.body.link).searchParams.get('token');
}

// Registers a new business through an invite and returns a logged-in client.
async function registerBusiness(app, admin, { name, email, password = 'password-123', pin = '1234' }) {
  const token = await createInvite(admin, name);
  const c = await client(app);
  const res = await c.post('/api/registration', {
    token,
    businessName: name,
    email,
    password,
    passwordConfirm: password,
    pin,
    pinConfirm: pin,
  });
  if (res.status !== 201) throw new Error(`registration failed: ${res.status} ${JSON.stringify(res.body)}`);
  await c.refreshCsrf();
  c.slug = res.body.redirect.split('/')[2];
  c.api = (p) => `/b/${c.slug}/api${p}`;
  return c;
}

module.exports = { makeApp, client, adminClient, createInvite, registerBusiness, ADMIN_EMAIL, ADMIN_PASSWORD };
