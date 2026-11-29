// Resolves the business for /b/:slug/... and enforces that the logged-in user owns it.
// This is the ONLY place that maps a request to a tenant. When businesses move to
// subdomains, change how `slug` is read here and nothing else.
const { HttpError } = require('../utils/validate');

function createTenantResolver({ globalRepo, tenantDb }) {
  // Returns { business, user } or throws/returns a reason string.
  async function resolve(req) {
    const session = req.session || {};
    if (!session.userId || !session.businessId) return { reason: 'login' };

    const slug = String(req.params.slug || '');
    const business = /^[a-z0-9-]{1,60}$/.test(slug) ? await globalRepo.findBusinessBySlug(slug) : null;
    // Unknown slug or someone else's business: same answer, so existence isn't revealed.
    if (!business || business.id !== String(session.businessId)) return { reason: 'notfound' };

    const user = await globalRepo.findUserById(session.userId);
    if (!user || user.businessId !== business.id) return { reason: 'login', destroy: true };
    if (business.active !== 'true') return { reason: 'inactive', destroy: true };

    return { business, user };
  }

  function attach(req, { business, user }) {
    req.business = business;
    req.user = user;
    req.tenantDb = tenantDb(business.id);
  }

  async function api(req, res, next) {
    const r = await resolve(req);
    if (r.destroy) await destroySession(req);
    if (r.reason === 'login') return next(new HttpError(401, 'Debes iniciar sesión.'));
    if (r.reason === 'inactive') {
      return next(new HttpError(403, 'Tu cuenta está desactivada. Contacta al administrador.'));
    }
    if (r.reason === 'notfound') return next(new HttpError(404, 'No encontrado.'));
    attach(req, r);
    next();
  }

  async function page(req, res, next) {
    const r = await resolve(req);
    if (r.destroy) await destroySession(req);
    if (r.reason === 'login') {
      return res.redirect(`/ingresar?next=${encodeURIComponent(req.originalUrl)}`);
    }
    if (r.reason === 'inactive') return res.redirect('/ingresar?desactivado=1');
    if (r.reason === 'notfound') return res.status(404).sendFile('404.html', { root: req.app.get('pagesDir') });
    attach(req, r);
    next();
  }

  return { api, page };
}

function destroySession(req) {
  return new Promise((resolve) => {
    if (!req.session) return resolve();
    req.session.destroy(() => resolve());
  });
}

module.exports = { createTenantResolver };
