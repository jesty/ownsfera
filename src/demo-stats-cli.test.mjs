import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { spawnSync } from 'node:child_process';

const script = new URL('../scripts/demo-stats.mjs', import.meta.url);
const run = (root) => spawnSync(process.execPath, [script.pathname], {
  encoding: 'utf8', env: { ...process.env, WATCH_DATA_DIR: root }
});

test('demo stats CLI reports lifetime and daily counts, and only unexpired demo accounts', () => {
  const root = mkdtempSync(join(tmpdir(), 'demo-stats-cli-'));
  try {
    const db = new DatabaseSync(join(root, 'secondwatch.db'));
    db.exec(`CREATE TABLE demo_registration_daily(day TEXT PRIMARY KEY, anonymous INTEGER, passkey INTEGER, peak_active INTEGER);
      CREATE TABLE records(kind TEXT, data TEXT);
      INSERT INTO demo_registration_daily VALUES ('2026-12-12', 2, 1, 2), ('2026-12-13', 3, 4, 5);`);
    const insert = db.prepare('INSERT INTO records VALUES (?, ?)');
    insert.run('demo-account', JSON.stringify({ expires: Date.now() + 600000 }));
    insert.run('demo-account', JSON.stringify({ expires: 0 }));
    insert.run('other', JSON.stringify({ expires: Date.now() + 600000 }));
    db.close();
    const result = run(root);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /│\s*0\s*│\s*5\s*│\s*5\s*│\s*10\s*│\s*5\s*│\s*1\s*│/);
    assert.match(result.stdout, /'2026-12-13'\s*│\s*3\s*│\s*4\s*│\s*7\s*│\s*5\s*│/);
    assert.ok(result.stdout.indexOf('2026-12-13') < result.stdout.indexOf('2026-12-12'));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('demo stats CLI fails without creating a missing database', () => {
  const root = mkdtempSync(join(tmpdir(), 'demo-stats-cli-'));
  try {
    const result = run(root);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Cannot read demo statistics/);
    assert.equal(existsSync(join(root, 'secondwatch.db')), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
