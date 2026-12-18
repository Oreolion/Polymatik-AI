import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CHECKSUM_0012,
  applyLearnPathMigration,
  devLearnPlan,
  loadTwelveMigrations,
} from '../../scripts/dev-learn-rollout.mjs';

test('devLearnPlan pins 0012 checksum and excludes production', async () => {
  const plan = await devLearnPlan();
  assert.equal(plan.production_allowed, false);
  assert.equal(plan.database_inspected, false);
  assert.deepEqual(plan.migrations, [
    { version: '0012', checksum: CHECKSUM_0012 },
  ]);
});

test('applyLearnPathMigration applies 0012 atomically after 0011 and is idempotent at 12', async () => {
  const all = await loadTwelveMigrations();
  const base11 = all
    .slice(0, 11)
    .map((m) => ({ version: m.version, checksum: m.checksum }));

  /** @param {{ version: string; checksum: string }[]} ledger */
  const fakeClient = (ledger) => {
    /** @type {string[]} */
    const queries = [];
    const inserted = [...ledger];
    return {
      queries,
      /** @param {string} sql @param {unknown[]} [values] */
      async query(sql, values = []) {
        queries.push(sql);
        if (sql.includes('/*rollout:identity*/')) {
          return { rows: [{ database: 'neondb', role: 'neondb_owner' }] };
        }
        if (sql.includes('/*rollout:ledger*/')) {
          return { rows: inserted };
        }
        if (sql.startsWith('INSERT INTO polymatik.schema_migrations')) {
          inserted.push({
            version: String(values[0]),
            checksum: String(values[1]),
          });
        }
        return { rows: [] };
      },
    };
  };

  const snap = async () => ({ data: { users: 2 }, roles: { app: true } });
  const c1 = fakeClient(base11);
  const res1 = await applyLearnPathMigration(c1, {
    inspect: snap,
    schema: async () => true,
  });
  assert.deepEqual(res1, { commit_state: 'committed', applied: ['0012'] });
  assert.ok(c1.queries.some((q) => q.includes('COMMIT')));

  const c2 = fakeClient([
    ...base11,
    { version: '0012', checksum: CHECKSUM_0012 },
  ]);
  const res2 = await applyLearnPathMigration(c2, {
    inspect: snap,
    schema: async () => true,
  });
  assert.deepEqual(res2, { commit_state: 'committed', applied: [] });
});
