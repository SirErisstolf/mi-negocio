// One-time copy of the old CSV data folder into an EMPTY MySQL database.
//   node scripts/migrate-csv-to-mysql.js [path/to/data]      (default: DATA_DIR or ./data)
// Uses the DB_* settings from .env. Ids are renumbered by MySQL, and every reference
// (sale → items, product → group, expense → category, invite → business) is rewritten.
// The CSV files are only read, never changed: keep them as a backup.
const fs = require('fs');
const path = require('path');
const { parse } = require('csv-parse/sync');
const config = require('../server/config');
const { createPool, SqlTable } = require('../server/db/sql');
const { migrate } = require('../server/db/migrate');

const dataDir = path.resolve(process.argv[2] || config.dataDir);

function readCsv(file) {
  if (!fs.existsSync(file)) return [];
  return parse(fs.readFileSync(file, 'utf8'), { columns: true, skip_empty_lines: true, bom: true });
}

(async () => {
  if (!fs.existsSync(path.join(dataDir, 'businesses.csv'))) {
    throw new Error(`No businesses.csv in ${dataDir}`);
  }
  const pool = createPool(config.db);
  await migrate(pool, { log: console.log });

  const [[{ n }]] = await pool.query('SELECT COUNT(*) AS n FROM businesses');
  if (Number(n) > 0) throw new Error('The database already has businesses. This script only fills an empty database.');

  const conn = await pool.getConnection();
  const t = (name) => new SqlTable(pool, name);
  const insert = async (name, row) => (await t(name).insert(row, conn)).id;
  const report = [];

  try {
    await conn.beginTransaction();

    const businessIds = new Map();
    const businesses = readCsv(path.join(dataDir, 'businesses.csv'));
    for (const b of businesses) businessIds.set(b.id, await insert('businesses', { ...b, id: undefined }));

    for (const u of readCsv(path.join(dataDir, 'users.csv'))) {
      if (!businessIds.has(u.businessId)) continue;
      await insert('users', { ...u, businessId: businessIds.get(u.businessId) });
    }
    for (const i of readCsv(path.join(dataDir, 'invites.csv'))) {
      await insert('invites', { ...i, usedByBusinessId: businessIds.get(i.usedByBusinessId) || '' });
    }

    for (const b of businesses) {
      const bid = businessIds.get(b.id);
      const dir = path.join(dataDir, 'tenants', b.id);
      const rows = (name) => readCsv(path.join(dir, `${name}.csv`)).filter((r) => r.businessId === b.id);
      const copy = async (name, remap = (r) => r) => {
        const ids = new Map();
        for (const r of rows(name)) ids.set(r.id, await insert(name, { ...remap(r), businessId: bid }));
        return ids;
      };

      const categories = await copy('expense_categories');
      const groups = await copy('product_groups');
      const products = await copy('products', (r) => ({ ...r, groupId: groups.get(r.groupId) || '' }));
      await copy('expenses', (r) => ({ ...r, categoryId: categories.get(r.categoryId) || '' }));
      const sales = await copy('sales');
      const items = rows('sale_items').filter((r) => sales.has(r.saleId));
      for (const r of items) {
        await insert('sale_items', {
          ...r, businessId: bid, saleId: sales.get(r.saleId), productId: products.get(r.productId) || '',
        });
      }
      await copy('settings');

      // Check: same number of rows and same money totals as the CSV files.
      const sum = (list, f) => list.reduce((s, r) => s + (parseInt(r[f], 10) || 0), 0);
      const [[db]] = await conn.query(
        `SELECT (SELECT COUNT(*) FROM sales WHERE business_id = ?) AS sales,
                (SELECT COALESCE(SUM(total), 0) FROM sales WHERE business_id = ?) AS salesTotal,
                (SELECT COUNT(*) FROM sale_items WHERE business_id = ?) AS items,
                (SELECT COUNT(*) FROM expenses WHERE business_id = ?) AS expenses,
                (SELECT COALESCE(SUM(amount), 0) FROM expenses WHERE business_id = ?) AS expensesTotal,
                (SELECT COUNT(*) FROM products WHERE business_id = ?) AS products`,
        Array(6).fill(bid)
      );
      const csv = {
        sales: rows('sales').length, salesTotal: sum(rows('sales'), 'total'), items: items.length,
        expenses: rows('expenses').length, expensesTotal: sum(rows('expenses'), 'amount'),
        products: rows('products').length,
      };
      for (const k of Object.keys(csv)) {
        if (Number(db[k]) !== csv[k]) throw new Error(`${b.slug}: ${k} is ${db[k]} in MySQL but ${csv[k]} in CSV`);
      }
      report.push({ business: b.slug, ...csv });
    }

    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
    await pool.end();
  }
  console.table(report);
  console.log('Done. The CSV files were not changed.');
})().catch((err) => {
  console.error('Migration failed, nothing was saved:', err.message);
  process.exit(1);
});
