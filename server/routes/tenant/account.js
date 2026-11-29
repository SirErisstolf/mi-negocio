// Current business info, the "Primeros pasos" checklist and password change.
const express = require('express');
const bcrypt = require('bcryptjs');
const { HttpError, parsePassword } = require('../../utils/validate');
const { isUnlocked } = require('./lock');

const ONBOARDING_FLAGS = { categories: 'onboarding.categoriesReviewed', balance: 'onboarding.balanceViewed' };

async function getSetting(db, key) {
  const row = (await db.list('settings')).find((s) => s.key === key);
  return row ? row.value : '';
}

async function setSetting(db, key, value) {
  const row = (await db.list('settings')).find((s) => s.key === key);
  if (row) await db.update('settings', row.id, { value });
  else await db.insert('settings', { key, value });
}

// /me works in the Caja too (no PIN needed); the rest is Administración.
function createMeRouter() {
  const router = express.Router();

  router.get('/me', async (req, res) => {
    const db = req.tenantDb;
    const [products, expenses, sales, categoriesReviewed, balanceViewed] = await Promise.all([
      db.list('products'),
      db.list('expenses'),
      db.list('sales'),
      getSetting(db, ONBOARDING_FLAGS.categories),
      getSetting(db, ONBOARDING_FLAGS.balance),
    ]);
    const onboarding = {
      categories: categoriesReviewed === 'true',
      products: products.length > 0,
      expense: expenses.length > 0,
      sale: sales.length > 0,
      balance: balanceViewed === 'true',
    };
    res.json({
      business: { name: req.business.name, slug: req.business.slug },
      user: { email: req.user.email },
      pinSet: Boolean(req.user.pinHash),
      adminUnlocked: isUnlocked(req.session),
      onboarding: { ...onboarding, complete: Object.values(onboarding).every(Boolean) },
    });
  });

  return router;
}

function createAccountRouter({ globalRepo, bcryptRounds }) {
  const router = express.Router();

  router.post('/onboarding', async (req, res) => {
    const key = ONBOARDING_FLAGS[req.body && req.body.step];
    if (!key) throw new HttpError(400, 'Paso no válido.');
    await setSetting(req.tenantDb, key, 'true');
    res.json({ ok: true });
  });

  router.post('/account/password', async (req, res) => {
    const body = req.body || {};
    const ok = await bcrypt.compare(String(body.currentPassword || ''), req.user.passwordHash);
    if (!ok) throw new HttpError(400, 'Tu contraseña actual no es correcta.');
    const password = parsePassword(body.newPassword);
    if (password !== String(body.newPasswordConfirm || '')) {
      throw new HttpError(400, 'Las contraseñas nuevas no coinciden.');
    }
    const passwordHash = await bcrypt.hash(password, bcryptRounds);
    await globalRepo.updateUser(req.user.id, { passwordHash });
    res.json({ ok: true });
  });

  return router;
}

module.exports = { createAccountRouter, createMeRouter, getSetting, setSetting };
