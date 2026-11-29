// Owner PIN that protects Administración. The Caja works without it.
// The unlock lives in the session and expires after IDLE_MS without admin activity.
const express = require('express');
const bcrypt = require('bcryptjs');
const { HttpError } = require('../../utils/validate');

const IDLE_MS = 15 * 60 * 1000;

function parsePin(value) {
  const s = String(value === undefined || value === null ? '' : value).trim();
  if (!/^\d{4}$/.test(s)) throw new HttpError(400, 'El PIN debe tener exactamente 4 números.');
  return s;
}

function isUnlocked(session) {
  if (!session || !session.adminUnlockedAt || !session.adminSeenAt) return false;
  return Date.now() - session.adminSeenAt < IDLE_MS;
}

function unlock(session) {
  session.adminUnlockedAt = Date.now();
  session.adminSeenAt = Date.now();
}

function lock(session) {
  delete session.adminUnlockedAt;
  delete session.adminSeenAt;
}

// Middleware: every Administración API call needs an unlocked session.
function requireUnlocked(req, res, next) {
  if (!isUnlocked(req.session)) {
    lock(req.session);
    const err = new HttpError(423, 'Administración está bloqueada. Ingresa tu PIN para continuar.');
    err.code = 'locked';
    return next(err);
  }
  req.session.adminSeenAt = Date.now();
  next();
}

function createLockRouter({ globalRepo, limiter, bcryptRounds }) {
  const router = express.Router();
  const pinKey = (req) => `pin:${req.business.id}`;

  router.post('/unlock', async (req, res) => {
    const body = req.body || {};
    const user = req.user;

    // "¿Olvidaste tu PIN?": the account password also unlocks (and resets PIN attempts).
    if (body.password !== undefined) {
      const ok = await bcrypt.compare(String(body.password), user.passwordHash);
      if (!ok) throw new HttpError(400, 'La contraseña no es correcta.');
      limiter.reset(pinKey(req));
      unlock(req.session);
      return res.json({ ok: true });
    }

    if (!user.pinHash) {
      throw new HttpError(409, 'Aún no tienes un PIN. Créalo con tu contraseña.');
    }
    if (limiter.isBlocked(pinKey(req))) {
      throw new HttpError(429, 'Demasiados intentos con el PIN. Usa tu contraseña para entrar.');
    }
    const pin = String(body.pin || '');
    const ok = /^\d{4}$/.test(pin) && (await bcrypt.compare(pin, user.pinHash));
    if (!ok) {
      limiter.fail(pinKey(req));
      throw new HttpError(400, 'El PIN no es correcto.');
    }
    limiter.reset(pinKey(req));
    unlock(req.session);
    res.json({ ok: true });
  });

  router.post('/lock', (req, res) => {
    lock(req.session);
    res.json({ ok: true });
  });

  // Create the PIN (accounts without one: needs the password) or change it (needs unlock).
  router.post('/pin', async (req, res) => {
    const body = req.body || {};
    const user = req.user;
    if (user.pinHash) {
      if (!isUnlocked(req.session)) {
        throw new HttpError(423, 'Administración está bloqueada. Ingresa tu PIN para continuar.');
      }
    } else {
      const ok = await bcrypt.compare(String(body.password || ''), user.passwordHash);
      if (!ok) throw new HttpError(400, 'La contraseña no es correcta.');
    }
    const pin = parsePin(body.pin);
    if (pin !== String(body.pinConfirm || '').trim()) throw new HttpError(400, 'Los PIN no coinciden.');
    await globalRepo.updateUser(user.id, { pinHash: await bcrypt.hash(pin, bcryptRounds) });
    limiter.reset(pinKey(req));
    unlock(req.session);
    res.json({ ok: true });
  });

  return router;
}

module.exports = { createLockRouter, requireUnlocked, isUnlocked, unlock, parsePin, IDLE_MS };
