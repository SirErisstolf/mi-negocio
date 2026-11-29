// Business settings (Configuración) and the public product list ("Catálogo", "Carta", "Menú"…).
// The public page only ever shows names, descriptions and prices of active, visible products,
// plus the contact details the owner chose to fill in.
const { getSetting, setSetting } = require('../routes/tenant/account');
const { sortGroups } = require('../routes/tenant/catalog');
const { HttpError, cleanText } = require('../utils/validate');

const DEFAULT_TITLE = 'Catálogo';
const PROFILE_KEYS = ['description', 'address', 'whatsapp', 'hours', 'instagram'];

// Contact details live under "business.*" (they'll be reused by a future web page).
// Early local builds stored them under "catalog.*", so read that as a fallback.
async function readProfile(db) {
  const out = {};
  for (const key of PROFILE_KEYS) {
    out[key] = (await getSetting(db, `business.${key}`)) || (await getSetting(db, `catalog.${key}`));
  }
  return out;
}

async function readCatalog(db) {
  return {
    enabled: (await getSetting(db, 'catalog.enabled')) === 'true',
    title: (await getSetting(db, 'catalog.title')) || DEFAULT_TITLE,
  };
}

async function readSettings(db, business) {
  const [profile, catalog] = await Promise.all([readProfile(db), readCatalog(db)]);
  return { businessName: business.name, catalogTitle: catalog.title, ...profile };
}

// Chilean-friendly: "9 1234 5678" → 56912345678; "+56 9 1234 5678" → 56912345678.
function parseWhatsapp(value) {
  const digits = String(value || '').replace(/\D/g, '');
  if (!digits) return '';
  const full = digits.length === 9 && digits.startsWith('9') ? `56${digits}` : digits;
  if (full.length < 8 || full.length > 15) {
    throw new HttpError(400, 'El WhatsApp no es válido. Escríbelo como +56 9 1234 5678.');
  }
  return full;
}

// Accepts "@pizzeriaroma", "pizzeriaroma" or "https://instagram.com/pizzeriaroma".
function parseInstagram(value) {
  let s = String(value || '').trim();
  if (!s) return '';
  s = s.replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').replace(/^@/, '').replace(/[/?#].*$/, '');
  if (!/^[A-Za-z0-9._]{1,30}$/.test(s)) throw new HttpError(400, 'El usuario de Instagram no es válido.');
  return s;
}

async function saveSettings({ db, globalRepo, business }, body) {
  const businessName = cleanText(body.businessName, { label: 'El nombre del negocio', max: 80, required: true });
  const catalogTitle = cleanText(body.catalogTitle, { label: 'El nombre del catálogo', max: 40 }) || DEFAULT_TITLE;
  const profile = {
    description: cleanText(body.description, { label: 'La descripción', max: 300 }),
    address: cleanText(body.address, { label: 'La dirección', max: 150 }),
    whatsapp: parseWhatsapp(body.whatsapp),
    hours: cleanText(body.hours, { label: 'El horario', max: 150 }),
    instagram: parseInstagram(body.instagram),
  };
  // Only the name changes; the slug (and so every shared link and printed QR) stays the same.
  const updated = businessName !== business.name
    ? await globalRepo.updateBusiness(business.id, { name: businessName })
    : business;
  await setSetting(db, 'catalog.title', catalogTitle);
  for (const [key, value] of Object.entries(profile)) await setSetting(db, `business.${key}`, value);
  return readSettings(db, updated);
}

async function setCatalogEnabled(db, enabled) {
  await setSetting(db, 'catalog.enabled', enabled ? 'true' : 'false');
  return readCatalog(db);
}

// What a visitor sees: groups in the owner's order, products without a group under "Otros".
async function publicCatalog(db, business) {
  const [profile, catalog, groups, products] = await Promise.all([
    readProfile(db), readCatalog(db), db.list('product_groups'), db.list('products'),
  ]);
  const visible = products
    .filter((p) => p.active === 'true' && p.showInCatalog !== 'false')
    .sort((a, b) => a.name.localeCompare(b.name, 'es'));
  const activeGroups = sortGroups(groups).filter((g) => g.active === 'true');
  const activeIds = new Set(activeGroups.map((g) => g.id));

  const item = (p) => ({ name: p.name, description: p.description || '', price: parseInt(p.price, 10) || 0 });
  const sections = activeGroups
    .map((g) => ({ name: g.name, products: visible.filter((p) => p.groupId === g.id).map(item) }))
    .filter((s) => s.products.length > 0);
  const others = visible.filter((p) => !activeIds.has(p.groupId)).map(item);
  if (others.length) sections.push({ name: sections.length ? 'Otros' : 'Productos', products: others });

  return { business: business.name, title: catalog.title, ...profile, sections };
}

module.exports = { readSettings, saveSettings, readCatalog, setCatalogEnabled, publicCatalog };
