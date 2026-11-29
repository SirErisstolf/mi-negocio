// The public "Carta / Catálogo" page: off by default, publishes only what the owner chose.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { makeApp, client, adminClient, registerBusiness } = require('./helpers');

let ctx;
let owner;
let admin;

before(async () => {
  ctx = await makeApp();
  admin = await adminClient(ctx.app);
  owner = await registerBusiness(ctx.app, admin, { name: 'Pizzería Carta', email: 'carta@test.cl' });
  const bebidas = (await owner.post(owner.api('/product-groups'), { name: 'Bebidas' })).body;
  const pizzas = (await owner.post(owner.api('/product-groups'), { name: 'Pizzas' })).body;
  await owner.post(owner.api('/products'), { name: 'Pizza familiar', price: 12990, groupId: pizzas.id, description: 'Mozzarella y tomate' });
  await owner.post(owner.api('/products'), { name: 'Coca-Cola', price: 1500, groupId: bebidas.id });
  await owner.post(owner.api('/products'), { name: 'Caja de cartón', price: 300, showInCatalog: false });
  const off = (await owner.post(owner.api('/products'), { name: 'Pizza antigua', price: 9990, groupId: pizzas.id })).body;
  await owner.put(owner.api(`/products/${off.id}`), { active: false });
  await owner.post(owner.api('/products'), { name: 'Tiramisú', price: 3500 });
  // Pizzas first, then Bebidas.
  await owner.post(owner.api(`/product-groups/${pizzas.id}/move`), { direction: 'up' });
});

after(() => ctx.cleanup());

test('the carta is off by default (404 for page and data)', async () => {
  assert.equal((await request(ctx.app).get(`/c/${owner.slug}`)).status, 404);
  assert.equal((await request(ctx.app).get(`/c/${owner.slug}/data`)).status, 404);
  assert.equal((await request(ctx.app).get('/c/no-existe/data')).status, 404);
});

test('Configuración and Mi catálogo need the PIN and validate contact data', async () => {
  const c = await client(ctx.app);
  await c.post('/api/auth/login', { email: 'carta@test.cl', password: 'password-123' });
  await c.refreshCsrf();
  for (const p of ['/settings', '/storefront']) assert.equal((await c.get(owner.api(p))).status, 423, p);
  assert.equal((await c.put(owner.api('/storefront'), { enabled: true })).status, 423);
  assert.equal((await c.put(owner.api('/settings'), { businessName: 'Hack' })).status, 423);

  const defaults = (await owner.get(owner.api('/settings'))).body;
  assert.equal(defaults.businessName, 'Pizzería Carta');
  assert.equal(defaults.catalogTitle, 'Catálogo');

  assert.equal((await owner.put(owner.api('/settings'), { businessName: 'Pizzería Carta', whatsapp: '123' })).status, 400);
  assert.equal((await owner.put(owner.api('/settings'), { businessName: '  ' })).status, 400);
  const ok = await owner.put(owner.api('/settings'), {
    businessName: 'Pizzería Carta', catalogTitle: 'Menú', description: 'Las mejores pizzas', whatsapp: '9 1234 5678',
    address: 'Av. Siempre Viva 123', hours: 'Mar–Dom 12–23', instagram: 'https://instagram.com/pizzeria.carta/',
  });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.whatsapp, '56912345678');
  assert.equal(ok.body.instagram, 'pizzeria.carta');

  // Saving settings doesn't publish anything: the switch is separate.
  assert.equal((await request(ctx.app).get(`/c/${owner.slug}/data`)).status, 404);
  const on = await owner.put(owner.api('/storefront'), { enabled: true });
  assert.equal(on.body.enabled, true);
  assert.equal(on.body.path, `/c/${owner.slug}`);
});

test('the public data shows only active, visible products, grouped in order', async () => {
  const res = await request(ctx.app).get(`/c/${owner.slug}/data`);
  assert.equal(res.status, 200);
  assert.equal((await request(ctx.app).get(`/c/${owner.slug}`)).status, 200);
  const data = res.body;
  assert.equal(data.title, 'Menú');
  assert.equal(data.business, 'Pizzería Carta');
  assert.equal(data.address, 'Av. Siempre Viva 123');
  assert.equal(data.whatsapp, '56912345678');
  assert.deepEqual(data.sections.map((s) => s.name), ['Pizzas', 'Bebidas', 'Otros']);
  assert.deepEqual(data.sections[0].products, [{ name: 'Pizza familiar', description: 'Mozzarella y tomate', price: 12990 }]);
  const all = JSON.stringify(data);
  assert.ok(!all.includes('Caja de cartón'), 'hidden product is not published');
  assert.ok(!all.includes('Pizza antigua'), 'inactive product is not published');
  assert.ok(!/"id"|businessId|sold|total|email/.test(all), 'no internal fields');
});

test('renaming the business keeps the same link', async () => {
  const settings = (await owner.get(owner.api('/settings'))).body;
  const renamed = await owner.put(owner.api('/settings'), { ...settings, businessName: 'Pizzería La Nueva' });
  assert.equal(renamed.body.businessName, 'Pizzería La Nueva');
  const data = (await request(ctx.app).get(`/c/${owner.slug}/data`)).body;
  assert.equal(data.business, 'Pizzería La Nueva');
  assert.equal((await owner.get(owner.api('/me'))).body.business.slug, owner.slug);
});

test('turning it off or deactivating the business removes it', async () => {
  await owner.put(owner.api('/storefront'), { enabled: false });
  assert.equal((await request(ctx.app).get(`/c/${owner.slug}/data`)).status, 404);
  await owner.put(owner.api('/storefront'), { enabled: true });
  assert.equal((await request(ctx.app).get(`/c/${owner.slug}/data`)).status, 200);

  const list = (await admin.get('/api/admin/businesses')).body;
  const b = list.find((x) => x.slug === owner.slug);
  await admin.post(`/api/admin/businesses/${b.id}/active`, { active: false });
  assert.equal((await request(ctx.app).get(`/c/${owner.slug}/data`)).status, 404);
  await admin.post(`/api/admin/businesses/${b.id}/active`, { active: true });
});

test('the caja lists groups in the same order', async () => {
  const catalog = (await owner.get(owner.api('/pos/catalog'))).body;
  assert.deepEqual(catalog.groups.map((g) => g.name), ['Pizzas', 'Bebidas']);
});
