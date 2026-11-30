import assert from 'node:assert/strict';
import test from 'node:test';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { applySubjectCapacity } from '../../scripts/subject-capacity.mjs';
import { loadProductMigrations } from '../../scripts/product-migrations.mjs';
import { maxInterestSubjects } from '../../packages/domain-types/src/account-v2.ts';
import { interestUpdate } from '../../packages/domain-types/src/interests.ts';
const registry = await loadProductMigrations();

/** @param {{ledger?:number,role?:string,safe?:boolean,fail?:boolean,changed?:boolean,checksum?:boolean}} [options] */
function connection(options = {}) {
  /** @type {{sql:string,values:unknown[]}[]} */ const calls = [];
  let reads = 0;
  const client = {
    async query(
      /** @type {string} */ sql,
      /** @type {unknown[]} */ values = [],
    ) {
      calls.push({ sql, values });
      if (sql.includes('current_database()'))
        return {
          rows: [{ database: 'neondb', role: options.role ?? 'neondb_owner' }],
        };
      if (sql.startsWith('SELECT version,checksum'))
        return {
          rows: registry
            .slice(0, options.ledger ?? 5)
            .map(({ version, checksum }) => ({
              version,
              checksum: options.checksum ? '0'.repeat(64) : checksum,
            })),
        };
      if (sql.includes('AS safe'))
        return { rows: [{ safe: options.safe ?? true }] };
      if (sql.includes('AS digest'))
        return {
          rows: [
            {
              count: 1,
              digest:
                options.changed && ++reads > 1
                  ? 'b'.repeat(64)
                  : 'a'.repeat(64),
            },
          ],
        };
      if (sql === registry[5].sql && options.fail)
        throw Error('synthetic driver error');
      return { rows: [] };
    },
  };
  return { client, calls };
}

test('subject capacity is an ordered migration that widens only the exact cardinality constraint', () => {
  assert.equal(registry[5].version, '0006');
  const sql = registry[5].sql;
  assert.match(sql, /pg_get_constraintdef/);
  assert.match(sql, /cardinality\(matches\) IS DISTINCT FROM 1/);
  assert.match(sql, /BETWEEN 1 AND 3/);
  assert.match(sql, /BETWEEN 1 AND 5/);
  assert.match(sql, /interests_capacity_v6/);
  assert.doesNotMatch(
    sql.replace(/--[^\n]*/g, ''),
    /\b(?:INSERT|UPDATE|DELETE|GRANT|REVOKE|TRUNCATE|ALTER ROLE)\b/i,
  );
  assert.equal(maxInterestSubjects, 5);
  assert.equal(
    interestUpdate({
      status: 'selected',
      subjects: ['Physics', 'Mathematics', 'Computing', 'Chemistry'],
    }),
    null,
  );
});

test('capacity migration is atomic, idempotent and checksum guarded; unsafe baselines cannot commit', async () => {
  const f = connection();
  assert.match(await applySubjectCapacity(f.client), /^0006 applied/);
  assert.equal(f.calls.at(-1)?.sql, 'COMMIT');
  const ddl = f.calls.findIndex((c) => c.sql === registry[5].sql);
  const ledger = f.calls.findIndex((c) =>
    c.sql.startsWith('INSERT INTO polymatik.schema_migrations'),
  );
  assert.ok(ddl > 0 && ledger > ddl);
  assert.deepEqual(f.calls[ledger].values, ['0006', registry[5].checksum]);
  const repeat = connection({ ledger: 6 });
  assert.match(await applySubjectCapacity(repeat.client), /already applied/);
  assert.ok(!repeat.calls.some((c) => c.sql === registry[5].sql));
  for (const option of [
    { ledger: 4 },
    { role: 'polymatik_app' },
    { safe: false },
    { fail: true },
    { changed: true },
    { checksum: true },
  ]) {
    const blocked = connection(option);
    await assert.rejects(applySubjectCapacity(blocked.client));
    assert.equal(blocked.calls.at(-1)?.sql, 'ROLLBACK');
    assert.ok(!blocked.calls.some((c) => c.sql === 'COMMIT'));
  }
});

test('capacity plan is file-only and rejects custom/production targets', () => {
  const cli = fileURLToPath(
    new URL('../../scripts/subject-capacity.mjs', import.meta.url),
  );
  const run = (/** @type {string[]} */ ...args) =>
    spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });
  const plan = run('--plan');
  assert.equal(plan.status, 0, plan.stderr);
  const parsed = JSON.parse(plan.stdout);
  assert.equal(parsed.selection_limit, 5);
  assert.equal(parsed.changes_applied, false);
  assert.equal(parsed.database_inspected, false);
  assert.equal(parsed.migration.version, '0006');
  assert.equal(plan.stdout, run('--plan').stdout);
  assert.notEqual(run('--rehearse', '--branch', 'production').status, 0);
  assert.notEqual(run('--apply').status, 0);
});
