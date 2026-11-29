const express = require('express');
const bcrypt = require('bcryptjs');
const { ensureCsrfToken } = require('../middleware/security');
const { HttpError, cleanText } = require('../utils/validate');

// Used so a login for an unknown email takes as long as one for a known email.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);

function regenerate(req) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((err) => (err ? reject(err) : resolve()));
  });
}

function createAuthRouter({ globalRepo, limiter }) {
  const router = express.Router();

  router.get('/csrf', (req, res) => {
    res.json({ token: ensureCsrfToken(req.session) });
  });

  router.post('/auth/login', async (req, res) => {
    const body = req.body || {};
    const email = cleanText(body.email, { max: 254 }).toLowerCase();
    const password = String(body.password || '');
    if (!email || !password) throw new HttpError(400, 'Escribe tu correo y tu contraseña.');

    const key = `user:${req.ip}:${email}`;
    if (limiter.isBlocked(key)) {
      throw new HttpError(429, 'Demasiados intentos. Espera 15 minutos e inténtalo de nuevo.');
    }

    const user = await globalRepo.findUserByEmail(email);
    const ok = await bcrypt.compare(password, user ? user.passwordHash : DUMMY_HASH);
    if (!user || !ok) {
      limiter.fail(key);
      throw new HttpError(401, 'El correo o la contraseña no son correctos.');
    }
    const business = await globalRepo.findBusinessById(user.businessId);
    if (!business) throw new HttpError(401, 'El correo o la contraseña no son correctos.');
    if (business.active !== 'true') {
      throw new HttpError(403, 'Tu cuenta está desactivada. Contacta al administrador.');
    }

    limiter.reset(key);
    limiter.reset(`pin:${business.id}`);
    await regenerate(req);
    req.session.userId = user.id;
    req.session.businessId = business.id;
    ensureCsrfToken(req.session);
    await globalRepo.updateUser(user.id, { lastLoginAt: new Date().toISOString() });

    const home = `/b/${business.slug}/caja`;
    const next = String(body.next || '');
    const redirect = /^\/b\/[a-z0-9-]+\/[a-z0-9/-]*$/.test(next) && next.startsWith(`/b/${business.slug}/`) ? next : home;
    res.json({ redirect });
  });

  router.post('/auth/logout', (req, res) => {
    req.session.destroy(() => {
      res.clearCookie('mn.sid');
      res.json({ ok: true });
    });
  });

  return router;
}

module.exports = { createAuthRouter, regenerate };
