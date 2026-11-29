// Invite-only registration: /registro?token=... lets a new owner create their business.
const express = require('express');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { ensureCsrfToken } = require('../middleware/security');
const { regenerate } = require('./auth');
const { parsePin, unlock } = require('./tenant/lock');
const { HttpError, cleanText, parseEmail, parsePassword } = require('../utils/validate');

function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

function inviteStatus(invite, now = new Date()) {
  if (invite.revokedAt) return 'revoked';
  if (invite.usedAt) return 'used';
  if (new Date(invite.expiresAt) <= now) return 'expired';
  return 'pending';
}

const STATUS_MESSAGES = {
  invalid: 'Este enlace de invitación no es válido. Revisa que lo hayas copiado completo.',
  used: 'Este enlace de invitación ya fue usado. Si ya creaste tu cuenta, ingresa con tu correo y contraseña.',
  expired: 'Este enlace de invitación expiró. Pide uno nuevo a quien te lo envió.',
  revoked: 'Este enlace de invitación fue anulado. Pide uno nuevo a quien te lo envió.',
};

function createRegistrationRouter({ globalRepo, tenantDb, bcryptRounds }) {
  const router = express.Router();

  async function findUsableInvite(token) {
    if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{20,100}$/.test(token)) {
      throw new HttpError(400, STATUS_MESSAGES.invalid);
    }
    const invite = await globalRepo.findInviteByTokenHash(hashToken(token));
    if (!invite) throw new HttpError(400, STATUS_MESSAGES.invalid);
    const status = inviteStatus(invite);
    if (status !== 'pending') throw new HttpError(410, STATUS_MESSAGES[status]);
    return invite;
  }

  router.get('/registration/invite', async (req, res) => {
    const invite = await findUsableInvite(req.query.token);
    res.json({ businessName: invite.businessName || '' });
  });

  router.post('/registration', async (req, res) => {
    const body = req.body || {};
    const businessName = cleanText(body.businessName, {
      label: 'El nombre del negocio',
      max: 80,
      required: true,
    });
    const email = parseEmail(body.email);
    const password = parsePassword(body.password);
    if (password !== String(body.passwordConfirm || '')) {
      throw new HttpError(400, 'Las contraseñas no coinciden.');
    }
    const pin = parsePin(body.pin);
    if (pin !== String(body.pinConfirm || '').trim()) throw new HttpError(400, 'Los PIN no coinciden.');

    // One registration at a time, so a token can't be used twice and emails stay unique.
    const business = await globalRepo.withLock('registration', async () => {
      const invite = await findUsableInvite(body.token);
      if (await globalRepo.findUserByEmail(email)) {
        throw new HttpError(409, 'Ya existe una cuenta con este correo. Usa otro o ingresa con ese correo.');
      }
      const passwordHash = await bcrypt.hash(password, bcryptRounds);
      const pinHash = await bcrypt.hash(pin, bcryptRounds);
      const created = await globalRepo.createBusiness(businessName);
      await tenantDb(created.id).initialize();
      const user = await globalRepo.createUser({ businessId: created.id, email, passwordHash, pinHash });
      await globalRepo.updateInvite(invite.id, {
        usedAt: new Date().toISOString(),
        usedByBusinessId: created.id,
      });
      return { ...created, userId: user.id };
    });

    await regenerate(req);
    req.session.userId = business.userId;
    req.session.businessId = business.id;
    ensureCsrfToken(req.session);
    unlock(req.session); // the owner just set the PIN: start in Administración for "Primeros pasos"
    res.status(201).json({ redirect: `/b/${business.slug}/inicio` });
  });

  return router;
}

module.exports = { createRegistrationRouter, hashToken, inviteStatus };
