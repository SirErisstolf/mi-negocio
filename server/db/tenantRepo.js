// Data access scoped to ONE business. Every query this repo runs includes
// "business_id = <this business>", both when reading and when changing rows,
// and callers can never set or change business_id themselves.
const { TENANT_TABLES, DEFAULT_CATEGORIES } = require('./schema');
const { ID_RE } = require('./sql');

function createTenantRepo(db, businessId) {
  const id = String(businessId);
  if (!ID_RE.test(id)) throw new Error('Invalid businessId');

  function table(name) {
    if (!TENANT_TABLES.includes(name)) throw new Error(`Unknown table: ${name}`);
    return db.table(name);
  }

  const strip = ({ businessId: _b, id: _i, ...rest }) => rest;

  return {
    businessId: id,

    async list(name) {
      return table(name).select({ businessId: id });
    },

    async get(name, rowId) {
      return table(name).findOne({ businessId: id, id: rowId });
    },

    async insert(name, data) {
      return table(name).insert({ ...strip(data), businessId: id });
    },

    async insertMany(name, list) {
      return table(name).insertMany(list.map((data) => ({ ...strip(data), businessId: id })));
    },

    async update(name, rowId, patch) {
      return table(name).update({ businessId: id, id: rowId }, strip(patch));
    },

    async remove(name, rowId) {
      return (await table(name).delete({ businessId: id, id: rowId })) > 0;
    },

    // predicate is a JS function over rows, so pick the ids first, then delete them.
    async removeWhere(name, predicate) {
      const ids = (await this.list(name)).filter(predicate).map((r) => r.id);
      if (!ids.length) return 0;
      return table(name).delete({ businessId: id, id: ids });
    },

    // Default expense categories for a new business.
    async initialize() {
      const existing = await this.list('expense_categories');
      if (existing.length === 0) {
        await this.insertMany('expense_categories', DEFAULT_CATEGORIES.map((name) => ({ name, active: 'true' })));
      }
    },
  };
}

module.exports = { createTenantRepo };
