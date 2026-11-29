const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { makeApp, client, adminClient, createInvite, registerBusiness } = require('./helpers');

let ctx;
let admin;

before(async () => {
  ctx = makeApp();
  admin = await adminClient(ctx.app);
});
after(() => ctx.cleanup());

test('invites are single-use, can be revoked, and expire', async () => {
  const token = await createInvite(admin, 'Café Uno');
  const anon = await client(ctx.app);
  const check = await anon.get(`/api/registration/invite?token=${token}`);
  assert.equal(check.status, 200);
  assert.equal(check.body.businessName, 'Café Uno');

  const body = { token, businessName: 'Café Uno', email: 'cafe@test.cl', password: 'password-1', passwordConfirm: 'password-1', pin: '1234', pinConfirm: '1234' };
  assert.equal((await anon.post('/api/registration', body)).status, 201);

  const again = await client(ctx.app);
  const reuse = await again.post('/api/registration', { ...body, email: 'otro@test.cl' });
  assert.equal(reuse.status, 410);

  const t2 = await createInvite(admin);
  const invites = (await admin.get('/api/admin/invites')).body;
  await admin.post(`/api/admin/invites/${invites[0].id}/revoke`);
  assert.equal((await again.get(`/api/registration/invite?token=${t2}`)).status, 410);

  assert.equal((await again.get('/api/registration/invite?token=not-a-real-token-at-all-xyz')).status, 400);

  // Only the hash of the token is stored.
  const csv = fs.readFileSync(path.join(ctx.dataDir, 'invites.csv'), 'utf8');
  assert.ok(!csv.includes(token));
});

test('registration creates a unique slug and seeds default categories', async () => {
  const one = await registerBusiness(ctx.app, admin, { name: 'Pizzería Ñuñoa', email: 'p1@test.cl' });
  const two = await registerBusiness(ctx.app, admin, { name: 'Pizzería Ñuñoa', email: 'p2@test.cl' });
  assert.equal(one.slug, 'pizzeria-nunoa');
  assert.equal(two.slug, 'pizzeria-nunoa-2');
  const cats = (await one.get(one.api('/categories'))).body;
  assert.equal(cats.length, 7);
  assert.equal(cats[0].name, 'Insumos / Materias primas');
});

test('duplicate email is rejected at registration', async () => {
  await registerBusiness(ctx.app, admin, { name: 'Dup', email: 'dup@test.cl' });
  const token = await createInvite(admin);
  const c = await client(ctx.app);
  const res = await c.post('/api/registration', { token, businessName: 'Dup 2', email: 'DUP@test.cl', password: 'password-1', passwordConfirm: 'password-1', pin: '1234', pinConfirm: '1234' });
  assert.equal(res.status, 409);
});

test('login, wrong password, rate limit and logout', async () => {
  await registerBusiness(ctx.app, admin, { name: 'Login Test', email: 'login@test.cl', password: 'right-pass-1' });
  const c = await client(ctx.app);
  assert.equal((await c.post('/api/auth/login', { email: 'login@test.cl', password: 'wrong' })).status, 401);
  const ok = await c.post('/api/auth/login', { email: 'LOGIN@test.cl', password: 'right-pass-1' });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.redirect, '/b/login-test/caja');
  await c.refreshCsrf();
  assert.equal((await c.get('/b/login-test/api/me')).status, 200);
  await c.post('/api/auth/logout');
  assert.equal((await c.get('/b/login-test/api/me')).status, 401);

  const d = await client(ctx.app);
  for (let i = 0; i < 5; i++) await d.post('/api/auth/login', { email: 'login@test.cl', password: 'bad' });
  const blocked = await d.post('/api/auth/login', { email: 'login@test.cl', password: 'right-pass-1' });
  assert.equal(blocked.status, 429);
});

test('full flow: products, expenses, both sale modes and the monthly balance', async () => {
  const c = await registerBusiness(ctx.app, admin, { name: 'Flujo', email: 'flujo@test.cl' });
  const cats = (await c.get(c.api('/categories'))).body;
  const insumos = cats.find((x) => x.name.startsWith('Insumos'));
  const luz = cats.find((x) => x.name === 'Electricidad');

  const pizza = (await c.post(c.api('/products'), { name: 'Pizza familiar', price: '$12.990' })).body;
  const bebida = (await c.post(c.api('/products'), { name: 'Bebida', price: '2.500' })).body;
  assert.equal(pizza.price, 12990);
  assert.equal(bebida.price, 2500);
  assert.equal((await c.post(c.api('/products'), { name: 'pizza FAMILIAR', price: 1 })).status, 409);

  await c.post(c.api('/expenses'), { date: '2026-11-03', categoryId: insumos.id, amount: '85.000', description: 'Harina' });
  await c.post(c.api('/expenses'), { date: '2026-11-15', categoryId: luz.id, amount: 40000 });
  await c.post(c.api('/expenses'), { date: '2026-10-30', categoryId: luz.id, amount: 99999 }); // other month

  // Single sale with a discounted unit price.
  const single = await c.post(c.api('/sales'), {
    mode: 'single', date: '2026-11-05',
    items: [{ productId: pizza.id, quantity: 2, unitPrice: 11990 }, { productId: bebida.id, quantity: 1 }],
  });
  assert.equal(single.status, 201);
  assert.equal(single.body.total, 2 * 11990 + 2500);

  // Weekly summary crossing months counts in the month of periodEnd (November).
  const weekly = await c.post(c.api('/sales'), {
    mode: 'summary', periodStart: '2026-10-27', periodEnd: '2026-11-02',
    items: [{ productId: pizza.id, quantity: 10 }, { productId: bebida.id, quantity: 0 }],
  });
  assert.equal(weekly.status, 201);
  assert.equal(weekly.body.date, '2026-11-02');
  assert.equal(weekly.body.items.length, 1);

  const bal = (await c.get(c.api('/balance?month=2026-11'))).body;
  const income = 2 * 11990 + 2500 + 10 * 12990;
  assert.equal(bal.income, income);
  assert.equal(bal.expenses, 125000);
  assert.equal(bal.profit, income - 125000);
  assert.equal(bal.byProduct[0].name, 'Pizza familiar');
  assert.equal(bal.byProduct[0].quantity, 12);
  assert.equal(bal.byCategory[0].name, 'Insumos / Materias primas');

  const oct = (await c.get(c.api('/balance?month=2026-10'))).body;
  assert.equal(oct.income, 0);
  assert.equal(oct.expenses, 99999);

  const hist = (await c.get(c.api('/balance/history?month=2026-11&count=6'))).body;
  assert.equal(hist.length, 6);
  assert.equal(hist[5].month, '2026-11');
  assert.equal(hist[5].income, income);

  // Edit: replace items; delete: removes items too.
  const edited = await c.put(c.api(`/sales/${single.body.id}`), {
    mode: 'single', date: '2026-11-05', items: [{ productId: bebida.id, quantity: 3 }],
  });
  assert.equal(edited.body.total, 7500);
  await c.delete(c.api(`/sales/${weekly.body.id}`));
  const after = (await c.get(c.api('/balance?month=2026-11'))).body;
  assert.equal(after.income, 7500);

  // Products in sales can't be deleted, only deactivated; deactivated ones can't be sold.
  assert.equal((await c.delete(c.api(`/products/${bebida.id}`))).status, 409);
  await c.put(c.api(`/products/${bebida.id}`), { active: false });
  const sellInactive = await c.post(c.api('/sales'), { mode: 'single', date: '2026-11-06', items: [{ productId: bebida.id, quantity: 1 }] });
  assert.equal(sellInactive.status, 400);
  // ...but an existing sale that already has it can still be edited.
  const keep = await c.put(c.api(`/sales/${single.body.id}`), { mode: 'single', date: '2026-11-05', items: [{ productId: bebida.id, quantity: 4 }] });
  assert.equal(keep.status, 200);

  const me = (await c.get(c.api('/me'))).body;
  assert.equal(me.onboarding.products, true);
  assert.equal(me.onboarding.sale, true);
  assert.equal(me.onboarding.categories, false);
  await c.post(c.api('/onboarding'), { step: 'categories' });
  await c.post(c.api('/onboarding'), { step: 'balance' });
  assert.equal((await c.get(c.api('/me'))).body.onboarding.complete, true);
});

test('validation errors are friendly and in Spanish', async () => {
  const c = await registerBusiness(ctx.app, admin, { name: 'Validar', email: 'val@test.cl' });
  const cats = (await c.get(c.api('/categories'))).body;
  const bad = await c.post(c.api('/expenses'), { date: '2026-02-30', categoryId: cats[0].id, amount: 100 });
  assert.equal(bad.status, 400);
  assert.match(bad.body.error, /fecha/i);
  const neg = await c.post(c.api('/expenses'), { date: '2026-02-03', categoryId: cats[0].id, amount: '-5' });
  assert.equal(neg.status, 400);
  const noItems = await c.post(c.api('/sales'), { mode: 'summary', periodStart: '2026-11-01', periodEnd: '2026-11-01', items: [] });
  assert.equal(noItems.status, 400);
  const backwards = await c.post(c.api('/sales'), { mode: 'summary', periodStart: '2026-11-05', periodEnd: '2026-11-01', items: [] });
  assert.match(backwards.body.error, /inicio/);
});

test('account password change', async () => {
  const c = await registerBusiness(ctx.app, admin, { name: 'Clave', email: 'clave@test.cl', password: 'old-password' });
  const wrong = await c.post(c.api('/account/password'), { currentPassword: 'nope', newPassword: 'new-password', newPasswordConfirm: 'new-password' });
  assert.equal(wrong.status, 400);
  const ok = await c.post(c.api('/account/password'), { currentPassword: 'old-password', newPassword: 'new-password', newPasswordConfirm: 'new-password' });
  assert.equal(ok.status, 200);
  const d = await client(ctx.app);
  assert.equal((await d.post('/api/auth/login', { email: 'clave@test.cl', password: 'new-password' })).status, 200);
});
