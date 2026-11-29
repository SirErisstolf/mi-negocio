// Column types for every table. The app works with plain string rows (ids as "12",
// booleans as "true"/"false", money as "12990", dates as "2026-11-29", timestamps as ISO);
// server/db/sql.js converts to and from MySQL types using this map.
// The real table definitions live in server/db/migrations/*.sql (keep both in sync).
//
// id       AUTO_INCREMENT primary key
// ref      nullable id of another row ('' ↔ NULL)
// int      integer (money in CLP, sort orders)
// decimal  quantities with up to 2 decimals
// bool     TINYINT(1)
// date     DATE ('' ↔ NULL)
// datetime DATETIME(3) in UTC ('' ↔ NULL)
// text     VARCHAR / TEXT

const TABLES = {
  businesses: { id: 'id', name: 'text', slug: 'text', createdAt: 'datetime', active: 'bool' },
  users: {
    id: 'id', businessId: 'ref', email: 'text', passwordHash: 'text', pinHash: 'text',
    createdAt: 'datetime', lastLoginAt: 'datetime',
  },
  invites: {
    id: 'id', tokenHash: 'text', businessName: 'text', note: 'text', createdAt: 'datetime',
    expiresAt: 'datetime', usedAt: 'datetime', usedByBusinessId: 'ref', revokedAt: 'datetime',
  },

  expense_categories: { id: 'id', businessId: 'ref', name: 'text', active: 'bool' },
  expenses: {
    id: 'id', businessId: 'ref', date: 'date', categoryId: 'ref', amount: 'int',
    description: 'text', createdAt: 'datetime',
  },
  product_groups: { id: 'id', businessId: 'ref', name: 'text', active: 'bool', sortOrder: 'int' },
  products: {
    id: 'id', businessId: 'ref', groupId: 'ref', name: 'text', description: 'text', price: 'int',
    active: 'bool', showInCatalog: 'bool', createdAt: 'datetime',
  },
  sales: {
    id: 'id', businessId: 'ref', mode: 'text', date: 'date', periodStart: 'date', periodEnd: 'date',
    total: 'int', note: 'text', createdAt: 'datetime',
  },
  sale_items: {
    id: 'id', businessId: 'ref', saleId: 'ref', productId: 'ref', productName: 'text',
    quantity: 'decimal', unitPrice: 'int', subtotal: 'int',
  },
  // Key/value preferences, e.g. onboarding steps, catalog and business profile.
  settings: { id: 'id', businessId: 'ref', key: 'text', value: 'text' },
};

const GLOBAL_TABLES = ['businesses', 'users', 'invites'];
const TENANT_TABLES = Object.keys(TABLES).filter((t) => !GLOBAL_TABLES.includes(t));

const DEFAULT_CATEGORIES = [
  'Insumos / Materias primas',
  'Sueldos',
  'Arriendo',
  'Electricidad',
  'Gas',
  'Agua',
  'Otros',
];

module.exports = { TABLES, GLOBAL_TABLES, TENANT_TABLES, DEFAULT_CATEGORIES };
