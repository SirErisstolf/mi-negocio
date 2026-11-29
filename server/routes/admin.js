// Platform admin (the owner of mi-negocio): invites and businesses.
const express = require('express');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { ensureCsrfToken } = require('../middleware/security');
const { regenerate } = require('./auth');
const { hashToken, inviteStatus } = require('./registration');
const { HttpError, cleanText, parsePassword, parseId } = require('../utils/validate');

function createAdminRouter({ globalRepo, limiter, config }) {
  const router = express.Router();

  router.post('/login', async (req, res) => {
    const body = req.body || {};
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    const key = `admin:${req.ip}`;
    if (limiter.isBlocked(key)) {
      throw new HttpError(429, 'Demasiados intentos. Espera 15 minutos e inténtalo de nuevo.');
    }
    if (!config.adminEmail || !config.adminPasswordHash) {
      throw new HttpError(503, 'El administrador no está configurado (ADMIN_EMAIL / ADMIN_PASSWORD_HASH).');
    }
    const ok =
      email === config.adminEmail && (await bcrypt.compare(password, config.adminPasswordHash));
    if (!ok) {
      limiter.fail(key);
      throw new HttpError(401, 'El correo o la contraseña no son correctos.');
    }
    limiter.reset(key);
    await regenerate(req);
    req.session.isAdmin = true;
    res.json({ ok: true, csrfToken: ensureCsrfToken(req.session) });
  });

  router.post('/logout', (req, res) => {
    req.session.destroy(() => res.json({ ok: true }));
  });

  router.get('/me', (req, res) => {
    res.json({ isAdmin: Boolean(req.session && req.session.isAdmin) });
  });

  // Everything below requires the admin session.
  router.use((req, res, next) => {
    if (!req.session || !req.session.isAdmin) return next(new HttpError(401, 'Debes iniciar sesión.'));
    next();
  });

  router.get('/invites', async (req, res) => {
    const [invites, businesses] = await Promise.all([
      globalRepo.listInvites(),
      globalRepo.listBusinesses(),
    ]);
    const slugById = new Map(businesses.map((b) => [b.id, b.slug]));
    res.json(
      invites
        .map((i) => ({
          id: i.id,
          businessName: i.businessName,
          note: i.note,
          createdAt: i.createdAt,
          expiresAt: i.expiresAt,
          usedAt: i.usedAt,
          revokedAt: i.revokedAt,
          usedBySlug: slugById.get(i.usedByBusinessId) || '',
          status: inviteStatus(i),
        }))
        .reverse()
    );
  });

  router.post('/invites', async (req, res) => {
    const body = req.body || {};
    const businessName = cleanText(body.businessName, { label: 'El nombre del negocio', max: 80 });
    const note = cleanText(body.note, { label: 'La nota', max: 200 });
    const token = crypto.randomBytes(32).toString('base64url');
    const now = new Date();
    const expires = new Date(now.getTime() + config.inviteTtlDays * 24 * 60 * 60 * 1000);
    const invite = await globalRepo.createInvite({
      tokenHash: hashToken(token),
      businessName,
      note,
      createdAt: now.toISOString(),
      expiresAt: expires.toISOString(),
      usedAt: '',
      usedByBusinessId: '',
      revokedAt: '',
    });
    // The token is only shown now; only its hash is stored.
    res.status(201).json({
      id: invite.id,
      link: `${config.baseUrl}/registro?token=${token}`,
      expiresAt: invite.expiresAt,
    });
  });

  router.post('/invites/:id/revoke', async (req, res) => {
    const id = parseId(req.params.id);
    const invite = await globalRepo.findInviteById(id);
    if (!invite) throw new HttpError(404, 'No encontrado.');
    if (inviteStatus(invite) !== 'pending') {
      throw new HttpError(409, 'Solo se pueden anular invitaciones pendientes.');
    }
    await globalRepo.updateInvite(id, { revokedAt: new Date().toISOString() });
    res.json({ ok: true });
  });

  router.get('/businesses', async (req, res) => {
    const [businesses, users] = await Promise.all([
      globalRepo.listBusinesses(),
      globalRepo.listUsers(),
    ]);
    const userByBusiness = new Map(users.map((u) => [u.businessId, u]));
    res.json(
      businesses.map((b) => {
        const u = userByBusiness.get(b.id);
        return {
          id: b.id,
          name: b.name,
          slug: b.slug,
          createdAt: b.createdAt,
          active: b.active === 'true',
          email: u ? u.email : '',
          lastLoginAt: u ? u.lastLoginAt : '',
        };
      })
    );
  });

  router.post('/businesses/:id/active', async (req, res) => {
    const id = parseId(req.params.id);
    const updated = await globalRepo.setBusinessActive(id, Boolean(req.body && req.body.active));
    if (!updated) throw new HttpError(404, 'No encontrado.');
    res.json({ ok: true, active: updated.active === 'true' });
  });

  router.post('/businesses/:id/password', async (req, res) => {
    const id = parseId(req.params.id);
    const password = parsePassword(req.body && req.body.password);
    const user = await globalRepo.findUserByBusinessId(id);
    if (!user) throw new HttpError(404, 'No encontrado.');
    const passwordHash = await bcrypt.hash(password, config.bcryptRounds);
    await globalRepo.updateUser(user.id, { passwordHash });
    res.json({ ok: true });
  });

  return router;
}

module.exports = { createAdminRouter };
