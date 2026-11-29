// Low-level CSV table storage.
// - Each table is one CSV file with a fixed list of columns.
// - Writes go through a per-key async lock so read-modify-write cycles never interleave.
// - Writes are atomic: a temp file in the same folder is renamed over the original,
//   so readers never see a half-written file.
const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const crypto = require('crypto');
const { parse } = require('csv-parse/sync');
const { stringify } = require('csv-stringify/sync');

const locks = new Map();

// Runs fn while holding the lock for `key`. Calls for the same key run one at a time.
function withLock(key, fn) {
  const previous = locks.get(key) || Promise.resolve();
  const run = previous.then(() => fn());
  const tail = run.catch(() => {});
  locks.set(key, tail);
  tail.then(() => {
    if (locks.get(key) === tail) locks.delete(key);
  });
  return run;
}

async function ensureFile(filePath, columns) {
  if (fs.existsSync(filePath)) return;
  await fsp.mkdir(path.dirname(filePath), { recursive: true });
  await atomicWrite(filePath, stringify([], { header: true, columns }));
}

async function atomicWrite(filePath, content) {
  const tmp = `${filePath}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  await fsp.writeFile(tmp, content, 'utf8');
  await fsp.rename(tmp, filePath);
}

async function readRows(filePath, columns) {
  await ensureFile(filePath, columns);
  const content = await fsp.readFile(filePath, 'utf8');
  const rows = parse(content, { columns: true, skip_empty_lines: true, bom: true });
  // Normalize: every row has every column (missing columns become '').
  return rows.map((row) => {
    const out = {};
    for (const col of columns) out[col] = row[col] === undefined ? '' : row[col];
    return out;
  });
}

async function writeRows(filePath, columns, rows) {
  await fsp.mkdir(path.dirname(filePath), { recursive: true });
  const clean = rows.map((row) => {
    const out = {};
    for (const col of columns) {
      const value = row[col];
      out[col] = value === undefined || value === null ? '' : String(value);
    }
    return out;
  });
  await atomicWrite(filePath, stringify(clean, { header: true, columns }));
}

function nextId(rows) {
  let max = 0;
  for (const row of rows) {
    const n = parseInt(row.id, 10);
    if (n > max) max = n;
  }
  return max + 1;
}

// A table bound to one CSV file.
class Table {
  constructor(filePath, columns) {
    this.filePath = filePath;
    this.columns = columns;
  }

  all() {
    return readRows(this.filePath, this.columns);
  }

  // Locked read-modify-write. fn receives the rows and returns
  // { rows, result } (rows to save) or undefined (nothing to save).
  mutate(fn) {
    return withLock(this.filePath, async () => {
      const rows = await readRows(this.filePath, this.columns);
      const out = await fn(rows);
      if (out && out.rows) await writeRows(this.filePath, this.columns, out.rows);
      return out ? out.result : undefined;
    });
  }

  async insert(data) {
    return this.mutate((rows) => {
      const row = { ...data, id: String(nextId(rows)) };
      rows.push(row);
      return { rows, result: normalize(row, this.columns) };
    });
  }

  // Inserts several rows in one locked write.
  async insertMany(list) {
    return this.mutate((rows) => {
      let id = nextId(rows);
      const created = list.map((data) => ({ ...data, id: String(id++) }));
      rows.push(...created);
      return { rows, result: created.map((r) => normalize(r, this.columns)) };
    });
  }

  async update(id, patch, where = () => true) {
    return this.mutate((rows) => {
      const index = rows.findIndex((r) => r.id === String(id) && where(r));
      if (index === -1) return { result: null };
      rows[index] = { ...rows[index], ...patch, id: rows[index].id };
      return { rows, result: normalize(rows[index], this.columns) };
    });
  }

  async remove(id, where = () => true) {
    return this.mutate((rows) => {
      const index = rows.findIndex((r) => r.id === String(id) && where(r));
      if (index === -1) return { result: false };
      rows.splice(index, 1);
      return { rows, result: true };
    });
  }

  async removeWhere(predicate) {
    return this.mutate((rows) => {
      const kept = rows.filter((r) => !predicate(r));
      return { rows: kept, result: rows.length - kept.length };
    });
  }

  async ensure() {
    await ensureFile(this.filePath, this.columns);
  }
}

function normalize(row, columns) {
  const out = {};
  for (const col of columns) {
    const v = row[col];
    out[col] = v === undefined || v === null ? '' : String(v);
  }
  return out;
}

module.exports = { Table, withLock };
