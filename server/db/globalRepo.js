// Platform-wide data: businesses, users and invites.
const { HttpError } = require('../utils/validate');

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

const isDuplicate = (err) => err && err.code === 'ER_DUP_ENTRY';

function createGlobalRepo(db) {
  const businesses = db.table('businesses');
  const users = db.table('users');
  const invites = db.table('invites');

  return {
    // --- businesses ---
    async listBusinesses() {
      return businesses.select();
    },
    async findBusinessById(id) {
      return businesses.findOne({ id });
    },
    async findBusinessBySlug(slug) {
      return businesses.findOne({ slug: String(slug) });
    },
    // Unique slug: pick a free one, and if another process takes it first, try the next.
    async createBusiness(name) {
      const base = slugify(name);
      const [rows] = await db.pool.query(
        'SELECT slug FROM businesses WHERE slug = ? OR slug LIKE ?',
        [base, `${base}-%`]
      );
      const taken = new Set(rows.map((r) => r.slug));
      let n = 2;
      for (let attempt = 0; attempt < 20; attempt++) {
        let slug = attempt === 0 ? base : `${base}-${n++}`;
        while (taken.has(slug) || RESERVED_SLUGS.has(slug)) slug = `${base}-${n++}`;
        try {
          return await businesses.insert({ name, slug, createdAt: new Date().toISOString(), active: 'true' });
        } catch (err) {
          if (!isDuplicate(err)) throw err;
          taken.add(slug);
        }
      }
      throw new HttpError(503, 'No se pudo crear el negocio. Intenta de nuevo.');
    },
    async updateBusiness(id, patch) {
      const { name } = patch; // only the display name is editable; slug and status are not
      return businesses.update({ id }, { name });
    },
    async setBusinessActive(id, active) {
      return businesses.update({ id }, { active: active ? 'true' : 'false' });
    },

    // --- users ---
    async listUsers() {
      return users.select();
    },
    async findUserByEmail(email) {
      return users.findOne({ email: String(email).trim().toLowerCase() });
    },
    async findUserById(id) {
      return users.findOne({ id });
    },
    async findUserByBusinessId(businessId) {
      return users.findOne({ businessId });
    },
    async createUser({ businessId, email, passwordHash, pinHash = '' }) {
      try {
        return await users.insert({
          businessId: String(businessId),
          email: String(email).trim().toLowerCase(),
          passwordHash,
          pinHash,
          createdAt: new Date().toISOString(),
        });
      } catch (err) {
        if (isDuplicate(err)) throw new HttpError(409, 'Ya existe una cuenta con este correo.');
        throw err;
      }
    },
    async updateUser(id, patch) {
      const { businessId: _b, ...safe } = patch;
      return users.update({ id }, safe);
    },

    // --- invites ---
    async listInvites() {
      return invites.select();
    },
    async findInviteById(id) {
      return invites.findOne({ id });
    },
    async findInviteByTokenHash(tokenHash) {
      return invites.findOne({ tokenHash: String(tokenHash) });
    },
    async createInvite(data) {
      return invites.insert(data);
    },
    async updateInvite(id, patch) {
      return invites.update({ id }, patch);
    },

    // A MySQL named lock: works across every app process, not just this one.
    async withLock(key, fn) {
      const conn = await db.pool.getConnection();
      try {
        const [[{ name }]] = await conn.query('SELECT DATABASE() AS name');
        const lockName = `mi_negocio:${name}:${key}`.slice(0, 64);
        const [[lock]] = await conn.query('SELECT GET_LOCK(?, 10) AS ok', [lockName]);
        if (Number(lock.ok) !== 1) {
          throw new HttpError(503, 'El sistema está ocupado. Intenta de nuevo en unos segundos.');
        }
        try {
          return await fn();
        } finally {
          await conn.query('SELECT RELEASE_LOCK(?)', [lockName]);
        }
      } finally {
        conn.release();
      }
    },
  };
}

module.exports = { createGlobalRepo, slugify };
