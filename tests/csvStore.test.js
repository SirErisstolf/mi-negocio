const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Table } = require('../server/db/csvStore');
const { createTenantRepo } = require('../server/db/tenantRepo');

test('concurrent inserts never lose rows or reuse ids', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mn-csv-'));
  const t = new Table(path.join(dir, 'x.csv'), ['id', 'name']);
  await Promise.all(Array.from({ length: 100 }, (_, i) => t.insert({ name: `row ${i}, "quoted"` })));
  const rows = await t.all();
  assert.equal(rows.length, 100);
  assert.equal(new Set(rows.map((r) => r.id)).size, 100);
  assert.ok(rows.some((r) => r.name === 'row 5, "quoted"'));
  assert.deepEqual(fs.readdirSync(dir), ['x.csv']); // no temp files left behind
  fs.rmSync(dir, { recursive: true, force: true });
});

test('tenant repo rejects ids that could escape its folder', () => {
  for (const bad of ['../1', '1/../2', '0', '', 'abc', '1.5', '..']) {
    assert.throws(() => createTenantRepo('/tmp/data', bad), `businessId ${JSON.stringify(bad)}`);
  }
  assert.doesNotThrow(() => createTenantRepo('/tmp/data', '12'));
});
