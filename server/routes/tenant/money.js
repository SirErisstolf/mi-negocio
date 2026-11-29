// Expenses, sales and the monthly balance for one business.
const express = require('express');
const { computeBalance, computeHistory } = require('../../services/balance');
const {
  HttpError,
  cleanText,
  parseAmount,
  parseQuantity,
  parseDate,
  parseMonth,
  currentMonth,
  parseId,
} = require('../../utils/validate');

function expenseOut(e) {
  return {
    id: e.id,
    date: e.date,
    categoryId: e.categoryId,
    amount: parseInt(e.amount, 10) || 0,
    description: e.description,
  };
}

function saleOut(s, items) {
  return {
    id: s.id,
    mode: s.mode,
    date: s.date,
    periodStart: s.periodStart,
    periodEnd: s.periodEnd,
    total: parseInt(s.total, 10) || 0,
    note: s.note,
    items: items
      .filter((i) => i.saleId === s.id)
      .map((i) => ({
        productId: i.productId,
        productName: i.productName,
        quantity: Number(i.quantity) || 0,
        unitPrice: parseInt(i.unitPrice, 10) || 0,
        subtotal: parseInt(i.subtotal, 10) || 0,
      })),
  };
}

function monthFromQuery(q) {
  return q && q.month ? parseMonth(q.month) : currentMonth();
}

async function parseExpense(db, body) {
  const date = parseDate(body.date);
  const categoryId = parseIdOr400(body.categoryId, 'Elige una categoría.');
  const category = await db.get('expense_categories', categoryId);
  if (!category) throw new HttpError(400, 'Elige una categoría.');
  return {
    date,
    categoryId,
    amount: parseAmount(body.amount),
    description: cleanText(body.description, { label: 'La descripción', max: 200 }),
    category,
  };
}

function parseIdOr400(value, message) {
  const s = String(value || '');
  if (!/^[1-9][0-9]{0,9}$/.test(s)) throw new HttpError(400, message);
  return s;
}

// Validates a sale body and returns the sale row and its item rows (without ids).
async function parseSale(db, body, existingSaleId = null) {
  const mode = ['single', 'summary', 'pos'].includes(body.mode) ? body.mode : null;
  if (!mode) throw new HttpError(400, 'Elige cómo quieres registrar la venta.');

  let date;
  let periodStart = '';
  let periodEnd = '';
  if (mode !== 'summary') {
    date = parseDate(body.date);
  } else {
    periodStart = parseDate(body.periodStart, 'La fecha de inicio');
    periodEnd = parseDate(body.periodEnd, 'La fecha de término');
    if (periodStart > periodEnd) {
      throw new HttpError(400, 'La fecha de inicio debe ser anterior o igual a la fecha de término.');
    }
    const days = (Date.parse(periodEnd) - Date.parse(periodStart)) / 86400000;
    if (days > 31) throw new HttpError(400, 'El período no puede ser de más de 31 días.');
    date = periodEnd;
  }

  const rawItems = Array.isArray(body.items) ? body.items : [];
  if (rawItems.length > 300) throw new HttpError(400, 'Demasiados productos en una venta.');

  const products = new Map((await db.list('products')).map((p) => [p.id, p]));
  const alreadyInSale = new Set();
  if (existingSaleId) {
    for (const i of await db.list('sale_items')) {
      if (i.saleId === existingSaleId) alreadyInSale.add(i.productId);
    }
  }

  const items = [];
  for (const raw of rawItems) {
    const productId = parseIdOr400(raw && raw.productId, 'Uno de los productos no es válido.');
    const product = products.get(productId);
    if (!product || (product.active !== 'true' && !alreadyInSale.has(productId))) {
      throw new HttpError(400, 'Uno de los productos no existe o está desactivado.');
    }
    const quantity = parseQuantity(raw.quantity, { allowZero: mode === 'summary' });
    if (quantity === 0) continue;
    const unitPrice =
      raw.unitPrice === undefined || raw.unitPrice === null || raw.unitPrice === ''
        ? parseInt(product.price, 10) || 0
        : parseAmount(raw.unitPrice, 'El precio');
    items.push({
      productId,
      productName: product.name,
      quantity,
      unitPrice,
      subtotal: Math.round(quantity * unitPrice),
    });
  }
  if (items.length === 0) throw new HttpError(400, 'Agrega al menos un producto con cantidad.');

  return {
    sale: {
      mode,
      date,
      periodStart,
      periodEnd,
      total: items.reduce((sum, i) => sum + i.subtotal, 0),
      note: cleanText(body.note, { label: 'La nota', max: 200 }),
    },
    items,
  };
}

function createMoneyRouter() {
  const router = express.Router();

  // ----- expenses -----
  router.get('/expenses', async (req, res) => {
    const month = monthFromQuery(req.query);
    const categoryId = req.query.categoryId ? String(req.query.categoryId) : '';
    const rows = (await req.tenantDb.list('expenses'))
      .filter((e) => e.date.startsWith(`${month}-`))
      .filter((e) => !categoryId || e.categoryId === categoryId)
      .sort((a, b) => (b.date + b.id.padStart(10, '0')).localeCompare(a.date + a.id.padStart(10, '0')));
    res.json(rows.map(expenseOut));
  });

  router.post('/expenses', async (req, res) => {
    const { category, ...data } = await parseExpense(req.tenantDb, req.body || {});
    if (category.active !== 'true') throw new HttpError(400, 'Esa categoría está desactivada.');
    const created = await req.tenantDb.insert('expenses', {
      ...data,
      createdAt: new Date().toISOString(),
    });
    res.status(201).json(expenseOut(created));
  });

  router.put('/expenses/:id', async (req, res) => {
    const id = parseId(req.params.id);
    const existing = await req.tenantDb.get('expenses', id);
    if (!existing) throw new HttpError(404, 'No encontrado.');
    const { category, ...data } = await parseExpense(req.tenantDb, req.body || {});
    if (category.active !== 'true' && category.id !== existing.categoryId) {
      throw new HttpError(400, 'Esa categoría está desactivada.');
    }
    const updated = await req.tenantDb.update('expenses', id, data);
    res.json(expenseOut(updated));
  });

  router.delete('/expenses/:id', async (req, res) => {
    const id = parseId(req.params.id);
    if (!(await req.tenantDb.remove('expenses', id))) throw new HttpError(404, 'No encontrado.');
    res.json({ ok: true });
  });

  // ----- sales -----
  router.get('/sales', async (req, res) => {
    const month = monthFromQuery(req.query);
    const [sales, items] = await Promise.all([
      req.tenantDb.list('sales'),
      req.tenantDb.list('sale_items'),
    ]);
    const rows = sales
      .filter((s) => s.date.startsWith(`${month}-`))
      .sort((a, b) => (b.date + b.id.padStart(10, '0')).localeCompare(a.date + a.id.padStart(10, '0')));
    res.json(rows.map((s) => saleOut(s, items)));
  });

  router.get('/sales/:id', async (req, res) => {
    const id = parseId(req.params.id);
    const sale = await req.tenantDb.get('sales', id);
    if (!sale) throw new HttpError(404, 'No encontrado.');
    res.json(saleOut(sale, await req.tenantDb.list('sale_items')));
  });

  router.post('/sales', async (req, res) => {
    const { sale, items } = await parseSale(req.tenantDb, req.body || {});
    const created = await req.tenantDb.insert('sales', { ...sale, createdAt: new Date().toISOString() });
    const createdItems = await req.tenantDb.insertMany(
      'sale_items',
      items.map((i) => ({ ...i, saleId: created.id }))
    );
    res.status(201).json(saleOut(created, createdItems));
  });

  router.put('/sales/:id', async (req, res) => {
    const id = parseId(req.params.id);
    if (!(await req.tenantDb.get('sales', id))) throw new HttpError(404, 'No encontrado.');
    const { sale, items } = await parseSale(req.tenantDb, req.body || {}, id);
    const updated = await req.tenantDb.update('sales', id, sale);
    await req.tenantDb.removeWhere('sale_items', (i) => i.saleId === id);
    const createdItems = await req.tenantDb.insertMany(
      'sale_items',
      items.map((i) => ({ ...i, saleId: id }))
    );
    res.json(saleOut(updated, createdItems));
  });

  router.delete('/sales/:id', async (req, res) => {
    const id = parseId(req.params.id);
    if (!(await req.tenantDb.remove('sales', id))) throw new HttpError(404, 'No encontrado.');
    await req.tenantDb.removeWhere('sale_items', (i) => i.saleId === id);
    res.json({ ok: true });
  });

  // ----- balance -----
  router.get('/balance', async (req, res) => {
    const month = monthFromQuery(req.query);
    const db = req.tenantDb;
    const [sales, saleItems, expenses, categories] = await Promise.all([
      db.list('sales'),
      db.list('sale_items'),
      db.list('expenses'),
      db.list('expense_categories'),
    ]);
    res.json(computeBalance({ month, sales, saleItems, expenses, categories }));
  });

  router.get('/balance/history', async (req, res) => {
    const month = monthFromQuery(req.query);
    const count = Math.min(Math.max(parseInt(req.query.count, 10) || 6, 1), 24);
    const [sales, expenses] = await Promise.all([
      req.tenantDb.list('sales'),
      req.tenantDb.list('expenses'),
    ]);
    res.json(computeHistory({ month, count, sales, expenses }));
  });

  return router;
}

module.exports = { createMoneyRouter, parseSale };
