// Platform-wide data: businesses, users and invites.
const path = require('path');
const { Table, withLock } = require('./csvStore');
const { GLOBAL_TABLES } = require('./schema');

const RESERVED_SLUGS = new Set(['admin', 'api', 'assets', 'b', 'ingresar', 'registro', 'salir']);

function slugify(name) {
  const base = String(name)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '');
  return base || 'negocio';
}

function createGlobalRepo(dataDir) {
  const businesses = new Table(path.join(dataDir, 'businesses.csv'), GLOBAL_TABLES.businesses);
  const users = new Table(path.join(dataDir, 'users.csv'), GLOBAL_TABLES.users);
  const invites = new Table(path.join(dataDir, 'invites.csv'), GLOBAL_TABLES.invites);

  return {
    // --- businesses ---
    async listBusinesses() {
      return businesses.all();
    },
    async findBusinessById(id) {
      return (await businesses.all()).find((b) => b.id === String(id)) || null;
    },
    async findBusinessBySlug(slug) {
      return (await businesses.all()).find((b) => b.slug === String(slug)) || null;
    },
    // Creates a business with a unique slug (checked inside the file lock).
    async createBusiness(name) {
      return businesses.mutate((rows) => {
        const taken = new Set(rows.map((r) => r.slug));
        const base = slugify(name);
        let slug = base;
        let n = 2;
        while (taken.has(slug) || RESERVED_SLUGS.has(slug)) slug = `${base}-${n++}`;
        let max = 0;
        for (const r of rows) max = Math.max(max, parseInt(r.id, 10) || 0);
        const row = {
          id: String(max + 1),
          name,
          slug,
          createdAt: new Date().toISOString(),
          active: 'true',
        };
        rows.push(row);
        return { rows, result: row };
      });
    },
    async updateBusiness(id, patch) {
      const { name } = patch; // only the display name is editable; slug and status are not
      return businesses.update(id, { name });
    },
    async setBusinessActive(id, active) {
      return businesses.update(id, { active: active ? 'true' : 'false' });
    },

    // --- users ---
    async listUsers() {
      return users.all();
    },
    async findUserByEmail(email) {
      const e = String(email).trim().toLowerCase();
      return (await users.all()).find((u) => u.email === e) || null;
    },
    async findUserById(id) {
      return (await users.all()).find((u) => u.id === String(id)) || null;
    },
    async findUserByBusinessId(businessId) {
      return (await users.all()).find((u) => u.businessId === String(businessId)) || null;
    },
    async createUser({ businessId, email, passwordHash, pinHash = '' }) {
      return users.insert({
        businessId: String(businessId),
        email: String(email).trim().toLowerCase(),
        passwordHash,
        pinHash,
        createdAt: new Date().toISOString(),
        lastLoginAt: '',
      });
    },
    async updateUser(id, patch) {
      return users.update(id, patch);
    },

    // --- invites ---
    async listInvites() {
      return invites.all();
    },
    async findInviteById(id) {
      return (await invites.all()).find((i) => i.id === String(id)) || null;
    },
    async findInviteByTokenHash(tokenHash) {
      return (await invites.all()).find((i) => i.tokenHash === tokenHash) || null;
    },
    async createInvite(data) {
      return invites.insert(data);
    },
    async updateInvite(id, patch) {
      return invites.update(id, patch);
    },

    withLock,
  };
}

module.exports = { createGlobalRepo, slugify };
