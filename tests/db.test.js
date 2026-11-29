const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { makeApp } = require('./helpers');
const { createDb } = require('../server/db/sql');
const { createTenantRepo } = require('../server/db/tenantRepo');
const { migrate } = require('../server/db/migrate');

let ctx;
let db;
before(async () => {
  ctx = await makeApp();
  db = createDb(ctx.pool);
});
after(() => ctx.cleanup());

test('tenant repo rejects malformed business ids', () => {
  for (const bad of ['../1', '1/../2', '0', '', 'abc', '1.5', '1 OR 1=1']) {
    assert.throws(() => createTenantRepo(db, bad), `businessId ${JSON.stringify(bad)}`);
  }
  assert.doesNotThrow(() => createTenantRepo(db, '12'));
});

test('migrations are idempotent', async () => {
  await migrate(ctx.pool);
  const [rows] = await ctx.pool.query('SELECT version FROM schema_migrations');
  assert.deepEqual(rows.map((r) => r.version), ['001_init.sql']);
});

test('rows round-trip as the strings the app expects', async () => {
  const b = await ctx.globalRepo.createBusiness('Prueba Tipos');
  assert.equal(b.active, 'true');
  assert.match(b.createdAt, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
  const t = createTenantRepo(db, b.id);
  const sale = await t.insert('sales', { mode: 'single', date: '2026-11-29', periodStart: '', periodEnd: '', total: 4500, note: '' });
  assert.equal(sale.total, '4500');
  assert.equal(sale.date, '2026-11-29');
  assert.equal(sale.periodStart, '');
  const [i1, i2] = await t.insertMany('sale_items', [
    { saleId: sale.id, productId: '', productName: 'Pan', quantity: 1.5, unitPrice: 3000, subtotal: 4500 },
    { saleId: sale.id, productId: '999', productName: 'Borrado', quantity: 2, unitPrice: 0, subtotal: 0 },
  ]);
  assert.equal(i1.quantity, '1.5');
  assert.equal(i1.productId, '');
  assert.equal(i2.quantity, '2');
  // Items go away with their sale.
  assert.equal(await t.remove('sales', sale.id), true);
  assert.equal((await t.list('sale_items')).length, 0);
});

test("a tenant repo can't read, change or delete another business's rows", async () => {
  const a = await ctx.globalRepo.createBusiness('Negocio A');
  const b = await ctx.globalRepo.createBusiness('Negocio B');
  const ta = createTenantRepo(db, a.id);
  const tb = createTenantRepo(db, b.id);
  const p = await ta.insert('products', { name: 'Secreto', price: 100, active: 'true', businessId: b.id });
  assert.equal(p.businessId, a.id, 'businessId in the data is ignored');
  assert.equal(await tb.get('products', p.id), null);
  assert.equal(await tb.update('products', p.id, { name: 'Robado' }), null);
  assert.equal(await tb.remove('products', p.id), false);
  assert.equal(await tb.removeWhere('products', () => true), 0);
  assert.equal(await ta.update('products', p.id, { businessId: b.id }).then((r) => r.businessId), a.id);
  assert.equal((await ta.get('products', p.id)).name, 'Secreto');
  // An item can't be attached to another business's sale (composite foreign key).
  const saleA = await ta.insert('sales', { mode: 'single', date: '2026-11-29', total: 0 });
  await assert.rejects(tb.insert('sale_items', { saleId: saleA.id, productName: 'x', quantity: 1 }));
});

test('concurrent business creation never reuses a slug', async () => {
  const created = await Promise.all(Array.from({ length: 10 }, () => ctx.globalRepo.createBusiness('Mismo Nombre')));
  assert.equal(new Set(created.map((b) => b.slug)).size, 10);
});
