// Column lists for every CSV table. These map 1:1 to future MySQL tables.

const GLOBAL_TABLES = {
  businesses: ['id', 'name', 'slug', 'createdAt', 'active'],
  users: ['id', 'businessId', 'email', 'passwordHash', 'pinHash', 'createdAt', 'lastLoginAt'],
  invites: [
    'id', 'tokenHash', 'businessName', 'note', 'createdAt', 'expiresAt',
    'usedAt', 'usedByBusinessId', 'revokedAt',
  ],
};

const TENANT_TABLES = {
  expense_categories: ['id', 'businessId', 'name', 'active'],
  expenses: ['id', 'businessId', 'date', 'categoryId', 'amount', 'description', 'createdAt'],
  product_groups: ['id', 'businessId', 'name', 'active', 'sortOrder'],
  products: [
    'id', 'businessId', 'groupId', 'name', 'description', 'price', 'active', 'showInCatalog', 'createdAt',
  ],
  sales: [
    'id', 'businessId', 'mode', 'date', 'periodStart', 'periodEnd', 'total', 'note', 'createdAt',
  ],
  sale_items: [
    'id', 'businessId', 'saleId', 'productId', 'productName', 'quantity', 'unitPrice', 'subtotal',
  ],
  // Key/value preferences, e.g. onboarding steps the owner has completed.
  settings: ['id', 'businessId', 'key', 'value'],
};

const DEFAULT_CATEGORIES = [
  'Insumos / Materias primas',
  'Sueldos',
  'Arriendo',
  'Electricidad',
  'Gas',
  'Agua',
  'Otros',
];

module.exports = { GLOBAL_TABLES, TENANT_TABLES, DEFAULT_CATEGORIES };
