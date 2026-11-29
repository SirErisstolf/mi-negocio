// One business must never be able to see or change another business's data.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { makeApp, adminClient, registerBusiness } = require('./helpers');

let ctx;
let a;
let b;
let bIds;

before(async () => {
  ctx = await makeApp();
  const admin = await adminClient(ctx.app);
  a = await registerBusiness(ctx.app, admin, { name: 'Pizzería Roma', email: 'a@test.cl' });
  b = await registerBusiness(ctx.app, admin, { name: 'Tienda Lana', email: 'b@test.cl' });

  // Ids are numbered per business, so use a category id that only B has (A has 1-7).
  const extraCat = (await b.post(b.api('/categories'), { name: 'Tintes' })).body;
  const cats = [extraCat];
  const product = (await b.post(b.api('/products'), { name: 'Chaleco', price: 25000 })).body;
  const expense = (await b.post(b.api('/expenses'), {
    date: '2026-11-10', categoryId: cats[0].id, amount: 5000, description: 'Lana',
  })).body;
  const sale = (await b.post(b.api('/sales'), {
    mode: 'single', date: '2026-11-10', items: [{ productId: product.id, quantity: 1 }],
  })).body;
  bIds = { category: cats[0].id, product: product.id, expense: expense.id, sale: sale.id };
});

after(() => ctx.cleanup());

test('anonymous users get 401 on tenant API and are redirected from pages', async () => {
  const res = await request(ctx.app).get(`/b/${b.slug}/api/products`);
  assert.equal(res.status, 401);
  const page = await request(ctx.app).get(`/b/${b.slug}/inicio`);
  assert.equal(page.status, 302);
  assert.match(page.headers.location, /^\/ingresar/);
});

test("A cannot open B's pages or API by slug", async () => {
  assert.equal((await a.get(`/b/${b.slug}/inicio`)).status, 404);
  for (const path of ['/me', '/products', '/categories', '/expenses', '/sales', '/balance']) {
    const res = await a.get(`/b/${b.slug}/api${path}`);
    assert.equal(res.status, 404, `GET ${path}`);
  }
});

test("A gets the same 404 for B's slug and for a slug that doesn't exist", async () => {
  const real = await a.get(`/b/${b.slug}/api/products`);
  const fake = await a.get('/b/no-existe/api/products');
  assert.equal(real.status, fake.status);
  assert.deepEqual(real.body, fake.body);
});

test("A cannot write to B's API by slug", async () => {
  const res = await a.post(`/b/${b.slug}/api/products`, { name: 'Hack', price: 1 });
  assert.equal(res.status, 404);
  const del = await a.delete(`/b/${b.slug}/api/sales/${bIds.sale}`);
  assert.equal(del.status, 404);
  const products = (await b.get(b.api('/products'))).body;
  assert.equal(products.length, 1);
});

test("A cannot reach B's records by id through A's own API", async () => {
  assert.equal((await a.get(a.api(`/sales/${bIds.sale}`))).status, 404);
  assert.equal((await a.put(a.api(`/products/${bIds.product}`), { name: 'x' })).status, 404);
  assert.equal((await a.put(a.api(`/categories/${bIds.category}`), { name: 'x' })).status, 404);
  assert.equal((await a.delete(a.api(`/expenses/${bIds.expense}`))).status, 404);
  assert.equal((await a.delete(a.api(`/sales/${bIds.sale}`))).status, 404);

  // Using B's product or category ids inside A's records is rejected too.
  const sale = await a.post(a.api('/sales'), {
    mode: 'single', date: '2026-11-10', items: [{ productId: bIds.product, quantity: 1 }],
  });
  assert.equal(sale.status, 400);
  const expense = await a.post(a.api('/expenses'), {
    date: '2026-11-10', categoryId: bIds.category, amount: 1000,
  });
  assert.equal(expense.status, 400);

  // B's data is unchanged.
  const bSale = await b.get(b.api(`/sales/${bIds.sale}`));
  assert.equal(bSale.status, 200);
  assert.equal(bSale.body.total, 25000);
});

test("A's lists never include B's rows", async () => {
  // Since tenant ids are sequential, A has id 1 and B id 2; make sure A sees none of B's data.
  assert.equal((await a.get(a.api('/products'))).body.length, 0);
  assert.equal((await a.get(a.api('/sales?month=2026-11'))).body.length, 0);
  assert.equal((await a.get(a.api('/expenses?month=2026-11'))).body.length, 0);
  const balance = (await a.get(a.api('/balance?month=2026-11'))).body;
  assert.equal(balance.income, 0);
  assert.equal(balance.expenses, 0);
});

test('state-changing requests without the CSRF token are rejected', async () => {
  const res = await a.agent.post(a.api('/products')).send({ name: 'Sin token', price: 100 });
  assert.equal(res.status, 403);
});

test('tenant users cannot use the admin API', async () => {
  assert.equal((await a.get('/api/admin/businesses')).status, 401);
  assert.equal((await a.post('/api/admin/invites', {})).status, 401);
});

test('a deactivated business is logged out and cannot log in', async () => {
  const admin = await adminClient(ctx.app);
  const list = (await admin.get('/api/admin/businesses')).body;
  const target = list.find((x) => x.slug === a.slug);
  await admin.post(`/api/admin/businesses/${target.id}/active`, { active: false });

  assert.equal((await a.get(a.api('/products'))).status, 403);
  await a.refreshCsrf();
  const login = await a.post('/api/auth/login', { email: 'a@test.cl', password: 'password-123' });
  assert.equal(login.status, 403);

  await admin.post(`/api/admin/businesses/${target.id}/active`, { active: true });
});
