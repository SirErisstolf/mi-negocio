// Caja (point of sale). These endpoints work without the owner PIN, so they only
// expose what a cashier needs: the active catalog, creating sales at catalog prices,
// and today's caja sales. Cancelling a sale requires the PIN.
const express = require('express');
const { parseSale } = require('./money');
const { sortGroups } = require('./catalog');
const { requireUnlocked } = require('./lock');
const { HttpError, parseDate, parseId } = require('../../utils/validate');

const DAY_MS = 86400000;

function isoDay(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

// The client sends its local date (Chile time). Accept only yesterday..tomorrow in UTC terms,
// so the caja can't be used to back-date sales.
function parseTodayDate(value) {
  const date = parseDate(value, 'La fecha');
  const now = Date.now();
  if (date < isoDay(now - DAY_MS) || date > isoDay(now + DAY_MS)) {
    throw new HttpError(400, 'La fecha de la caja no coincide con hoy. Revisa la fecha de tu equipo.');
  }
  return date;
}

function createPosRouter() {
  const router = express.Router();

  router.get('/pos/catalog', async (req, res) => {
    const db = req.tenantDb;
    const [groups, products, sales, items] = await Promise.all([
      db.list('product_groups'),
      db.list('products'),
      db.list('sales'),
      db.list('sale_items'),
    ]);
    const since = isoDay(Date.now() - 30 * DAY_MS);
    const recent = new Set(sales.filter((s) => s.date >= since).map((s) => s.id));
    const sold = new Map();
    for (const i of items) {
      if (recent.has(i.saleId)) sold.set(i.productId, (sold.get(i.productId) || 0) + (Number(i.quantity) || 0));
    }
    const activeGroups = sortGroups(groups).filter((g) => g.active === 'true');
    const activeGroupIds = new Set(activeGroups.map((g) => g.id));
    res.json({
      groups: activeGroups.map((g) => ({ id: g.id, name: g.name })),
      products: products
        .filter((p) => p.active === 'true')
        .map((p) => ({
          id: p.id,
          name: p.name,
          price: parseInt(p.price, 10) || 0,
          groupId: activeGroupIds.has(p.groupId) ? p.groupId : '',
          sold: sold.get(p.id) || 0,
        }))
        .sort((a, b) => b.sold - a.sold || a.name.localeCompare(b.name, 'es')),
    });
  });

  router.post('/pos/sales', async (req, res) => {
    const body = req.body || {};
    const date = parseTodayDate(body.date);
    const rawItems = Array.isArray(body.items) ? body.items : [];
    // Prices always come from the catalog: whatever unitPrice the client sends is ignored.
    const { sale, items } = await parseSale(req.tenantDb, {
      mode: 'pos',
      date,
      note: '',
      items: rawItems.map((i) => ({ productId: i && i.productId, quantity: i && i.quantity })),
    });
    const created = await req.tenantDb.insert('sales', { ...sale, createdAt: new Date().toISOString() });
    await req.tenantDb.insertMany('sale_items', items.map((i) => ({ ...i, saleId: created.id })));
    res.status(201).json({ id: created.id, total: parseInt(created.total, 10) || 0 });
  });

  router.get('/pos/today', async (req, res) => {
    const date = parseTodayDate(req.query.date);
    const [sales, items] = await Promise.all([req.tenantDb.list('sales'), req.tenantDb.list('sale_items')]);
    const today = sales
      .filter((s) => s.mode === 'pos' && s.date === date)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    res.json({
      count: today.length,
      total: today.reduce((sum, s) => sum + (parseInt(s.total, 10) || 0), 0),
      sales: today.map((s) => ({
        id: s.id,
        createdAt: s.createdAt,
        total: parseInt(s.total, 10) || 0,
        items: items
          .filter((i) => i.saleId === s.id)
          .map((i) => ({ productName: i.productName, quantity: Number(i.quantity) || 0 })),
      })),
    });
  });

  router.delete('/pos/sales/:id', requireUnlocked, async (req, res) => {
    const id = parseId(req.params.id);
    const sale = await req.tenantDb.get('sales', id);
    if (!sale || sale.mode !== 'pos') throw new HttpError(404, 'No encontrado.');
    await req.tenantDb.remove('sales', id);
    await req.tenantDb.removeWhere('sale_items', (i) => i.saleId === id);
    res.json({ ok: true });
  });

  return router;
}

module.exports = { createPosRouter };
