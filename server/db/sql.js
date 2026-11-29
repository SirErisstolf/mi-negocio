// MySQL access: the connection pool and a small table helper that converts between
// the app's string rows (camelCase) and MySQL rows (snake_case, real types).
// Every query uses placeholders; table and column names only come from schema.js.
const mysql = require('mysql2/promise');
const { TABLES } = require('./schema');

function createPool(db) {
  return mysql.createPool({
    host: db.socketPath ? undefined : db.host,
    port: db.port,
    socketPath: db.socketPath || undefined,
    user: db.user,
    password: db.password,
    database: db.database,
    connectionLimit: db.connectionLimit || 5,
    charset: 'utf8mb4_unicode_ci',
    dateStrings: true, // DATE/DATETIME come back as strings: no timezone surprises
    supportBigNumbers: true,
    waitForConnections: true,
  });
}

const snake = (name) => name.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
const q = (name) => `\`${name}\``;
const ID_RE = /^[1-9][0-9]{0,9}$/;

// '2026-11-29T15:04:05.123Z' ↔ '2026-11-29 15:04:05.123' (stored in UTC).
function toSqlDatetime(value) {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().replace('T', ' ').replace('Z', '');
}
function fromSqlDatetime(value) {
  const [day, time = '00:00:00'] = String(value).split(' ');
  const [hms, ms = '0'] = time.split('.');
  return `${day}T${hms}.${ms.padEnd(3, '0').slice(0, 3)}Z`;
}

// Returns undefined to mean "leave the column out" (so the DB default applies).
function toDb(type, value) {
  const empty = value === undefined || value === null || value === '';
  switch (type) {
    case 'id':
    case 'ref':
      return empty || !ID_RE.test(String(value)) ? null : Number(value);
    case 'int':
      return parseInt(value, 10) || 0;
    case 'decimal':
      return Number(value) || 0;
    case 'bool':
      if (empty) return undefined;
      return value === true || value === 'true' || value === 1 || value === '1' ? 1 : 0;
    case 'date':
      return empty ? null : String(value);
    case 'datetime':
      return empty ? null : toSqlDatetime(value);
    default:
      return empty ? '' : String(value);
  }
}

function fromDb(type, value) {
  if (value === null || value === undefined) return '';
  switch (type) {
    case 'bool':
      return Number(value) ? 'true' : 'false';
    case 'decimal':
      return String(Number(value));
    case 'datetime':
      return fromSqlDatetime(value);
    default:
      return String(value);
  }
}

class SqlTable {
  constructor(pool, name) {
    const spec = TABLES[name];
    if (!spec) throw new Error(`Unknown table: ${name}`);
    this.pool = pool;
    this.name = name;
    this.spec = spec;
    this.fields = Object.keys(spec);
  }

  toRow(dbRow) {
    const out = {};
    for (const f of this.fields) out[f] = fromDb(this.spec[f], dbRow[snake(f)]);
    return out;
  }

  // { businessId: '3', id: '7' } → "`business_id` = ? AND `id` = ?". Returns null when a
  // value can never match (e.g. a malformed id), so callers skip the query.
  where(filter) {
    const parts = [];
    const params = [];
    for (const [field, value] of Object.entries(filter)) {
      const type = this.spec[field];
      if (!type) throw new Error(`Unknown column ${this.name}.${field}`);
      if (Array.isArray(value)) {
        const ids = value.map((v) => toDb(type, v)).filter((v) => v !== null);
        if (!ids.length) return null;
        parts.push(`${q(snake(field))} IN (?)`);
        params.push(ids);
        continue;
      }
      const v = toDb(type, value);
      if ((type === 'id' || type === 'ref') && v === null) return null;
      parts.push(`${q(snake(field))} = ?`);
      params.push(v);
    }
    return { sql: parts.length ? parts.join(' AND ') : '1=1', params };
  }

  async select(filter = {}, conn = this.pool) {
    const w = this.where(filter);
    if (!w) return [];
    const [rows] = await conn.query(`SELECT * FROM ${q(this.name)} WHERE ${w.sql} ORDER BY ${q('id')}`, w.params);
    return rows.map((r) => this.toRow(r));
  }

  async findOne(filter, conn = this.pool) {
    const w = this.where(filter);
    if (!w) return null;
    const [rows] = await conn.query(`SELECT * FROM ${q(this.name)} WHERE ${w.sql} LIMIT 1`, w.params);
    return rows.length ? this.toRow(rows[0]) : null;
  }

  values(data, { skipId = true } = {}) {
    const cols = [];
    const params = [];
    for (const f of this.fields) {
      if ((skipId && f === 'id') || !(f in data)) continue;
      const v = toDb(this.spec[f], data[f]);
      if (v === undefined) continue;
      cols.push(q(snake(f)));
      params.push(v);
    }
    return { cols, params };
  }

  async insert(data, conn = this.pool) {
    const row = { ...data };
    if ('createdAt' in this.spec && !row.createdAt) row.createdAt = new Date().toISOString();
    const { cols, params } = this.values(row);
    const [res] = await conn.query(
      `INSERT INTO ${q(this.name)} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`,
      params
    );
    return this.findOne({ id: String(res.insertId) }, conn);
  }

  // All rows or none.
  async insertMany(list) {
    if (!list.length) return [];
    const conn = await this.pool.getConnection();
    try {
      await conn.beginTransaction();
      const out = [];
      for (const data of list) out.push(await this.insert(data, conn));
      await conn.commit();
      return out;
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  }

  // Returns the updated row, or null when nothing matched the filter.
  async update(filter, patch) {
    const w = this.where(filter);
    if (!w) return null;
    const { id: _id, ...rest } = patch;
    const { cols, params } = this.values(rest);
    if (cols.length) {
      await this.pool.query(
        `UPDATE ${q(this.name)} SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE ${w.sql}`,
        [...params, ...w.params]
      );
    }
    return this.findOne(filter);
  }

  // Returns the number of deleted rows.
  async delete(filter) {
    const w = this.where(filter);
    if (!w) return 0;
    const [res] = await this.pool.query(`DELETE FROM ${q(this.name)} WHERE ${w.sql}`, w.params);
    return res.affectedRows;
  }
}

function createDb(pool) {
  const tables = {};
  for (const name of Object.keys(TABLES)) tables[name] = new SqlTable(pool, name);
  return {
    pool,
    table(name) {
      const t = tables[name];
      if (!t) throw new Error(`Unknown table: ${name}`);
      return t;
    },
  };
}

module.exports = { createPool, createDb, SqlTable, toDb, fromDb, ID_RE };
