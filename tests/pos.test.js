// Caja (POS) and the owner PIN that protects Administración.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { makeApp, client, adminClient, registerBusiness } = require('./helpers');
const { createGlobalRepo } = require('../server/db/globalRepo');

let ctx;
let owner; // unlocked right after registration
let cashier; // same account, logged in with the password: starts locked
let ids;

const today = () => new Date().toISOString().slice(0, 10);

before(async () => {
  ctx = makeApp();
  const admin = await adminClient(ctx.app);
  owner = await registerBusiness(ctx.app, admin, { name: 'Caja Test', email: 'caja@test.cl', password: 'password-123', pin: '4321' });
  const group = (await owner.post(owner.api('/product-groups'), { name: 'Pizzas' })).body;
  const pizza = (await owner.post(owner.api('/products'), { name: 'Pizza', price: 10000, groupId: group.id })).body;
  const bebida = (await owner.post(owner.api('/products'), { name: 'Bebida', price: 2000 })).body;
  ids = { group: group.id, pizza: pizza.id, bebida: bebida.id };

  cashier = await client(ctx.app);
  const login = await cashier.post('/api/auth/login', { email: 'caja@test.cl', password: 'password-123' });
  assert.equal(login.body.redirect, `/b/${owner.slug}/caja`);
  await cashier.refreshCsrf();
  cashier.api = owner.api;
});

after(() => ctx.cleanup());

test('a fresh login lands locked: Administración answers 423', async () => {
  const me = (await cashier.get(cashier.api('/me'))).body;
  assert.equal(me.adminUnlocked, false);
  assert.equal(me.pinSet, true);
  for (const p of ['/balance', '/expenses', '/sales', '/categories', '/products', '/product-groups']) {
    const res = await cashier.get(cashier.api(p));
    assert.equal(res.status, 423, p);
    assert.equal(res.body.code, 'locked');
  }
  assert.equal((await cashier.post(cashier.api('/products'), { name: 'X', price: 1 })).status, 423);
  assert.equal((await cashier.put(cashier.api(`/products/${ids.pizza}`), { price: 1 })).status, 423);
  assert.equal((await cashier.post(cashier.api('/sales'), { mode: 'single', date: today(), items: [] })).status, 423);
});

test('the caja sells at catalog prices without the PIN', async () => {
  const catalog = (await cashier.get(cashier.api('/pos/catalog'))).body;
  assert.equal(catalog.groups.length, 1);
  assert.equal(catalog.products.find((p) => p.id === ids.pizza).groupId, ids.group);

  const sale = await cashier.post(cashier.api('/pos/sales'), {
    date: today(),
    items: [{ productId: ids.pizza, quantity: 2, unitPrice: 1 }, { productId: ids.bebida, quantity: 1 }],
  });
  assert.equal(sale.status, 201);
  assert.equal(sale.body.total, 22000); // unitPrice from the client is ignored

  const todayRes = (await cashier.get(cashier.api(`/pos/today?date=${today()}`))).body;
  assert.equal(todayRes.count, 1);
  assert.equal(todayRes.total, 22000);

  // Best sellers come first in the catalog.
  const again = (await cashier.get(cashier.api('/pos/catalog'))).body;
  assert.equal(again.products[0].id, ids.pizza);

  // Caja sales count in the balance like any other sale.
  const bal = (await owner.get(owner.api(`/balance?month=${today().slice(0, 7)}`))).body;
  assert.equal(bal.income, 22000);
});

test('the caja cannot back-date sales or sell inactive products', async () => {
  const old = await cashier.post(cashier.api('/pos/sales'), { date: '2026-01-01', items: [{ productId: ids.pizza, quantity: 1 }] });
  assert.equal(old.status, 400);
  await owner.put(owner.api(`/products/${ids.bebida}`), { active: false });
  const inactive = await cashier.post(cashier.api('/pos/sales'), { date: today(), items: [{ productId: ids.bebida, quantity: 1 }] });
  assert.equal(inactive.status, 400);
  await owner.put(owner.api(`/products/${ids.bebida}`), { active: true });
});

test('cancelling a caja sale needs the PIN; lock closes Administración again', async () => {
  const { sales } = (await cashier.get(cashier.api(`/pos/today?date=${today()}`))).body;
  assert.equal((await cashier.delete(cashier.api(`/pos/sales/${sales[0].id}`))).status, 423);
  assert.equal((await cashier.post(cashier.api('/unlock'), { pin: '0000' })).status, 400);
  assert.equal((await cashier.post(cashier.api('/unlock'), { pin: '4321' })).status, 200);
  assert.equal((await cashier.delete(cashier.api(`/pos/sales/${sales[0].id}`))).status, 200);
  assert.equal((await cashier.get(cashier.api('/balance'))).status, 200);
  await cashier.post(cashier.api('/lock'));
  assert.equal((await cashier.get(cashier.api('/balance'))).status, 423);
});

test('the unlock expires after 15 minutes without activity', async () => {
  await cashier.post(cashier.api('/unlock'), { pin: '4321' });
  assert.equal((await cashier.get(cashier.api('/balance'))).status, 200);
  const realNow = Date.now;
  Date.now = () => realNow() + 16 * 60 * 1000;
  try {
    assert.equal((await cashier.get(cashier.api('/balance'))).status, 423);
  } finally {
    Date.now = realNow;
  }
});

test('5 wrong PINs block the PIN; the password still unlocks', async () => {
  for (let i = 0; i < 5; i++) await cashier.post(cashier.api('/unlock'), { pin: '1111' });
  assert.equal((await cashier.post(cashier.api('/unlock'), { pin: '4321' })).status, 429);
  assert.equal((await cashier.post(cashier.api('/unlock'), { password: 'wrong' })).status, 400);
  assert.equal((await cashier.post(cashier.api('/unlock'), { password: 'password-123' })).status, 200);
  await cashier.post(cashier.api('/lock'));
  assert.equal((await cashier.post(cashier.api('/unlock'), { pin: '4321' })).status, 200);
});

test('changing the PIN needs an unlocked session', async () => {
  await cashier.post(cashier.api('/lock'));
  assert.equal((await cashier.post(cashier.api('/pin'), { pin: '9999', pinConfirm: '9999' })).status, 423);
  await cashier.post(cashier.api('/unlock'), { pin: '4321' });
  assert.equal((await cashier.post(cashier.api('/pin'), { pin: '12a4', pinConfirm: '12a4' })).status, 400);
  assert.equal((await cashier.post(cashier.api('/pin'), { pin: '9999', pinConfirm: '9999' })).status, 200);
  await cashier.post(cashier.api('/lock'));
  assert.equal((await cashier.post(cashier.api('/unlock'), { pin: '9999' })).status, 200);
});

test('an account without a PIN creates one with its password', async () => {
  const repo = createGlobalRepo(ctx.dataDir);
  const user = await repo.findUserByEmail('caja@test.cl');
  await repo.updateUser(user.id, { pinHash: '' });
  await cashier.post(cashier.api('/lock'));
  assert.equal((await cashier.post(cashier.api('/unlock'), { pin: '9999' })).status, 409);
  assert.equal((await cashier.post(cashier.api('/pin'), { password: 'nope', pin: '5555', pinConfirm: '5555' })).status, 400);
  assert.equal((await cashier.post(cashier.api('/pin'), { password: 'password-123', pin: '5555', pinConfirm: '5555' })).status, 200);
  assert.equal((await cashier.get(cashier.api('/balance'))).status, 200);
});

test("a product can't use another business's group", async () => {
  const admin = await adminClient(ctx.app);
  const other = await registerBusiness(ctx.app, admin, { name: 'Otro', email: 'otro@test.cl' });
  await other.post(other.api('/product-groups'), { name: 'Uno' });
  const g2 = (await owner.post(owner.api('/product-groups'), { name: 'Bebidas' })).body; // id 2 only in owner
  const res = await other.post(other.api('/products'), { name: 'X', price: 100, groupId: g2.id });
  assert.equal(res.status, 400);
  assert.equal((await other.get(`/b/${owner.slug}/api/pos/catalog`)).status, 404);
});
