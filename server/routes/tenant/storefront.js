// Configuración (business data) and Mi catálogo (publish switch). Administración, PIN required.
const express = require('express');
const {
  readSettings, saveSettings, readCatalog, setCatalogEnabled, publicCatalog,
} = require('../../services/storefront');

function createStorefrontRouter({ globalRepo }) {
  const router = express.Router();

  router.get('/settings', async (req, res) => {
    res.json(await readSettings(req.tenantDb, req.business));
  });

  router.put('/settings', async (req, res) => {
    res.json(await saveSettings({ db: req.tenantDb, globalRepo, business: req.business }, req.body || {}));
  });

  router.get('/storefront', async (req, res) => {
    const catalog = await readCatalog(req.tenantDb);
    res.json({
      enabled: catalog.enabled,
      title: catalog.title,
      path: `/c/${req.business.slug}`,
      preview: await publicCatalog(req.tenantDb, req.business),
    });
  });

  router.put('/storefront', async (req, res) => {
    const catalog = await setCatalogEnabled(req.tenantDb, Boolean(req.body && req.body.enabled));
    res.json({ enabled: catalog.enabled, title: catalog.title, path: `/c/${req.business.slug}` });
  });

  return router;
}

module.exports = { createStorefrontRouter };
