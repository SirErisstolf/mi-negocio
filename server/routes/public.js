// Public pages that need no login: the business's "Carta / Catálogo".
// A business that is deactivated, or whose owner hasn't turned the page on, gives the same 404.
const express = require('express');
const { readCatalog, publicCatalog } = require('../services/storefront');
const { HttpError } = require('../utils/validate');

function createPublicRouter({ globalRepo, tenantDb, pagesDir }) {
  const router = express.Router();

  async function findPublished(slug) {
    if (!/^[a-z0-9-]{1,60}$/.test(String(slug || ''))) return null;
    const business = await globalRepo.findBusinessBySlug(slug);
    if (!business || business.active !== 'true') return null;
    const db = tenantDb(business.id);
    const catalog = await readCatalog(db);
    return catalog.enabled ? { business, db } : null;
  }

  router.get('/c/:slug', async (req, res) => {
    const found = await findPublished(req.params.slug);
    if (!found) return res.status(404).sendFile('404.html', { root: pagesDir });
    res.sendFile('catalog.html', { root: pagesDir });
  });

  router.get('/c/:slug/data', async (req, res) => {
    const found = await findPublished(req.params.slug);
    if (!found) throw new HttpError(404, 'No encontrado.');
    res.set('Cache-Control', 'public, max-age=60');
    res.json(await publicCatalog(found.db, found.business));
  });

  return router;
}

module.exports = { createPublicRouter };
