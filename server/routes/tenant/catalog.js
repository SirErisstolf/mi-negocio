// Expense categories and products for one business.
const express = require('express');
const { HttpError, cleanText, parseAmount, parseId } = require('../../utils/validate');

function categoryOut(c) {
  return { id: c.id, name: c.name, active: c.active === 'true' };
}

function productOut(p) {
  return {
    id: p.id,
    name: p.name,
    price: parseInt(p.price, 10) || 0,
    groupId: p.groupId || '',
    description: p.description || '',
    active: p.active === 'true',
    showInCatalog: p.showInCatalog !== 'false', // older rows have '' → shown
  };
}

function groupOut(g) {
  return { id: g.id, name: g.name, active: g.active === 'true', sortOrder: Number(g.sortOrder) || 0 };
}

// Groups in the owner's order (older rows without sortOrder keep creation order).
function sortGroups(groups) {
  return [...groups].sort((a, b) => (Number(a.sortOrder) || Number(a.id) * 1000) - (Number(b.sortOrder) || Number(b.id) * 1000));
}

// '' means "sin grupo"; anything else must be one of this business's groups.
async function parseGroupId(db, value) {
  const s = value === undefined || value === null ? '' : String(value);
  if (s === '') return '';
  if (!/^[1-9][0-9]{0,9}$/.test(s) || !(await db.get('product_groups', s))) {
    throw new HttpError(400, 'El grupo elegido no existe.');
  }
  return s;
}

function sameName(a, b) {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

function createCatalogRouter() {
  const router = express.Router();

  // ----- expense categories -----
  router.get('/categories', async (req, res) => {
    const rows = await req.tenantDb.list('expense_categories');
    res.json(rows.map(categoryOut));
  });

  router.post('/categories', async (req, res) => {
    const name = cleanText(req.body && req.body.name, { label: 'El nombre', max: 60, required: true });
    const rows = await req.tenantDb.list('expense_categories');
    if (rows.some((c) => sameName(c.name, name))) {
      throw new HttpError(409, 'Ya tienes una categoría con ese nombre.');
    }
    const created = await req.tenantDb.insert('expense_categories', { name, active: 'true' });
    res.status(201).json(categoryOut(created));
  });

  router.put('/categories/:id', async (req, res) => {
    const id = parseId(req.params.id);
    const body = req.body || {};
    const patch = {};
    if (body.name !== undefined) {
      patch.name = cleanText(body.name, { label: 'El nombre', max: 60, required: true });
      const rows = await req.tenantDb.list('expense_categories');
      if (rows.some((c) => c.id !== id && sameName(c.name, patch.name))) {
        throw new HttpError(409, 'Ya tienes una categoría con ese nombre.');
      }
    }
    if (body.active !== undefined) patch.active = body.active ? 'true' : 'false';
    const updated = await req.tenantDb.update('expense_categories', id, patch);
    if (!updated) throw new HttpError(404, 'No encontrado.');
    res.json(categoryOut(updated));
  });

  router.delete('/categories/:id', async (req, res) => {
    const id = parseId(req.params.id);
    const used = (await req.tenantDb.list('expenses')).some((e) => e.categoryId === id);
    if (used) {
      throw new HttpError(409, 'Esta categoría tiene gastos registrados. En vez de borrarla, desactívala.');
    }
    if (!(await req.tenantDb.remove('expense_categories', id))) throw new HttpError(404, 'No encontrado.');
    res.json({ ok: true });
  });

  // ----- product groups (Pizzas, Bebidas…) -----
  router.get('/product-groups', async (req, res) => {
    res.json(sortGroups(await req.tenantDb.list('product_groups')).map(groupOut));
  });

  router.post('/product-groups', async (req, res) => {
    const name = cleanText(req.body && req.body.name, { label: 'El nombre', max: 40, required: true });
    const rows = await req.tenantDb.list('product_groups');
    if (rows.some((g) => sameName(g.name, name))) throw new HttpError(409, 'Ya tienes un grupo con ese nombre.');
    const nextOrder = rows.reduce((m, g) => Math.max(m, Number(g.sortOrder) || Number(g.id) * 1000), 0) + 1000;
    res.status(201).json(groupOut(await req.tenantDb.insert('product_groups', { name, active: 'true', sortOrder: nextOrder })));
  });

  // Move a group one place up or down (the order used by the caja tabs and the public carta).
  router.post('/product-groups/:id/move', async (req, res) => {
    const id = parseId(req.params.id);
    const direction = req.body && req.body.direction === 'up' ? -1 : 1;
    const ordered = sortGroups(await req.tenantDb.list('product_groups'));
    const index = ordered.findIndex((g) => g.id === id);
    if (index === -1) throw new HttpError(404, 'No encontrado.');
    const target = index + direction;
    if (target >= 0 && target < ordered.length) {
      [ordered[index], ordered[target]] = [ordered[target], ordered[index]];
      for (let i = 0; i < ordered.length; i++) {
        const order = String((i + 1) * 1000);
        if (ordered[i].sortOrder !== order) await req.tenantDb.update('product_groups', ordered[i].id, { sortOrder: order });
      }
    }
    res.json(sortGroups(await req.tenantDb.list('product_groups')).map(groupOut));
  });

  router.put('/product-groups/:id', async (req, res) => {
    const id = parseId(req.params.id);
    const body = req.body || {};
    const patch = {};
    if (body.name !== undefined) {
      patch.name = cleanText(body.name, { label: 'El nombre', max: 40, required: true });
      const rows = await req.tenantDb.list('product_groups');
      if (rows.some((g) => g.id !== id && sameName(g.name, patch.name))) {
        throw new HttpError(409, 'Ya tienes un grupo con ese nombre.');
      }
    }
    if (body.active !== undefined) patch.active = body.active ? 'true' : 'false';
    const updated = await req.tenantDb.update('product_groups', id, patch);
    if (!updated) throw new HttpError(404, 'No encontrado.');
    res.json(groupOut(updated));
  });

  router.delete('/product-groups/:id', async (req, res) => {
    const id = parseId(req.params.id);
    if (!(await req.tenantDb.get('product_groups', id))) throw new HttpError(404, 'No encontrado.');
    // Products in the group simply become "sin grupo".
    for (const p of await req.tenantDb.list('products')) {
      if (p.groupId === id) await req.tenantDb.update('products', p.id, { groupId: '' });
    }
    await req.tenantDb.remove('product_groups', id);
    res.json({ ok: true });
  });

  // ----- products -----
  router.get('/products', async (req, res) => {
    const rows = await req.tenantDb.list('products');
    res.json(rows.map(productOut));
  });

  router.post('/products', async (req, res) => {
    const body = req.body || {};
    const name = cleanText(body.name, { label: 'El nombre', max: 80, required: true });
    const price = parseAmount(body.price, 'El precio');
    const rows = await req.tenantDb.list('products');
    if (rows.some((p) => sameName(p.name, name))) {
      throw new HttpError(409, 'Ya tienes un producto con ese nombre.');
    }
    const groupId = await parseGroupId(req.tenantDb, body.groupId);
    const created = await req.tenantDb.insert('products', {
      groupId,
      name,
      description: cleanText(body.description, { label: 'La descripción', max: 200 }),
      showInCatalog: body.showInCatalog === false ? 'false' : 'true',
      price,
      active: 'true',
      createdAt: new Date().toISOString(),
    });
    res.status(201).json(productOut(created));
  });

  router.put('/products/:id', async (req, res) => {
    const id = parseId(req.params.id);
    const body = req.body || {};
    const patch = {};
    if (body.name !== undefined) {
      patch.name = cleanText(body.name, { label: 'El nombre', max: 80, required: true });
      const rows = await req.tenantDb.list('products');
      if (rows.some((p) => p.id !== id && sameName(p.name, patch.name))) {
        throw new HttpError(409, 'Ya tienes un producto con ese nombre.');
      }
    }
    if (body.price !== undefined) patch.price = parseAmount(body.price, 'El precio');
    if (body.groupId !== undefined) patch.groupId = await parseGroupId(req.tenantDb, body.groupId);
    if (body.description !== undefined) {
      patch.description = cleanText(body.description, { label: 'La descripción', max: 200 });
    }
    if (body.showInCatalog !== undefined) patch.showInCatalog = body.showInCatalog ? 'true' : 'false';
    if (body.active !== undefined) patch.active = body.active ? 'true' : 'false';
    const updated = await req.tenantDb.update('products', id, patch);
    if (!updated) throw new HttpError(404, 'No encontrado.');
    res.json(productOut(updated));
  });

  router.delete('/products/:id', async (req, res) => {
    const id = parseId(req.params.id);
    const used = (await req.tenantDb.list('sale_items')).some((i) => i.productId === id);
    if (used) {
      throw new HttpError(409, 'Este producto aparece en ventas registradas. En vez de borrarlo, desactívalo.');
    }
    if (!(await req.tenantDb.remove('products', id))) throw new HttpError(404, 'No encontrado.');
    res.json({ ok: true });
  });

  return router;
}

module.exports = { createCatalogRouter, sortGroups };
