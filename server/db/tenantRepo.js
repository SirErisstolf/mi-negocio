// Data access scoped to ONE business. A tenant repo can only read and write files
// inside data/tenants/<businessId>/, and every row it returns or changes is also
// filtered by businessId (defense in depth, and ready for a shared MySQL table).
const path = require('path');
const { Table } = require('./csvStore');
const { TENANT_TABLES, DEFAULT_CATEGORIES } = require('./schema');

function createTenantRepo(dataDir, businessId) {
  const id = String(businessId);
  if (!/^[1-9][0-9]{0,9}$/.test(id)) {
    throw new Error('Invalid businessId');
  }
  const tenantsRoot = path.resolve(dataDir, 'tenants');
  const dir = path.resolve(tenantsRoot, id);
  if (path.dirname(dir) !== tenantsRoot) {
    throw new Error('Tenant path escapes the tenants folder');
  }

  const tables = {};
  for (const [name, columns] of Object.entries(TENANT_TABLES)) {
    tables[name] = new Table(path.join(dir, `${name}.csv`), columns);
  }

  function table(name) {
    const t = tables[name];
    if (!t) throw new Error(`Unknown table: ${name}`);
    return t;
  }

  const own = (row) => row.businessId === id;

  return {
    businessId: id,

    async list(name) {
      return (await table(name).all()).filter(own);
    },

    async get(name, rowId) {
      return (await table(name).all()).find((r) => own(r) && r.id === String(rowId)) || null;
    },

    async insert(name, data) {
      return table(name).insert({ ...data, businessId: id });
    },

    async insertMany(name, list) {
      return table(name).insertMany(list.map((data) => ({ ...data, businessId: id })));
    },

    async update(name, rowId, patch) {
      const { businessId: _ignored, ...safe } = patch;
      return table(name).update(rowId, safe, own);
    },

    async remove(name, rowId) {
      return table(name).remove(rowId, own);
    },

    async removeWhere(name, predicate) {
      return table(name).removeWhere((r) => own(r) && predicate(r));
    },

    // Creates all files and the default expense categories for a new business.
    async initialize() {
      for (const t of Object.values(tables)) await t.ensure();
      const existing = await this.list('expense_categories');
      if (existing.length === 0) {
        for (const name of DEFAULT_CATEGORIES) {
          await this.insert('expense_categories', { name, active: 'true' });
        }
      }
    },
  };
}

module.exports = { createTenantRepo };
