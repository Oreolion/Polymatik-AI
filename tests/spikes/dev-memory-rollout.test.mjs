import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CHECKSUM_0013,
  applyMemoryMigration,
  devMemoryPlan,
  loadThirteenMigrations,
} from '../../scripts/dev-memory-rollout.mjs';

test('devMemoryPlan verifies pinned 0001-0013 checksums without contacting a database', async () => {
  const plan = await devMemoryPlan();
  assert.equal(plan.production_allowed, false);
  assert.equal(plan.database_inspected, false);
  assert.deepEqual(plan.migrations, [
    { version: '0013', checksum: CHECKSUM_0013 },
  ]);
});

test('applyMemoryMigration applies 0013 atomically over 0012 baseline, stays idempotent, and rejects unsafe baselines', async () => {
  const migrations = await loadThirteenMigrations();
  const baseLedger = migrations
    .slice(0, 12)
    .map((m) => ({ version: m.version, checksum: m.checksum }));

  /** @param {{ ledger: { version: string; checksum: string }[] }} cfg */
  function makeMockClient({ ledger }) {
    const appliedLedger = [...ledger];
    let committed = false;
    let rolledBack = false;
    /** @type {string[]} */
    const sqlLog = [];
    return {
      get committed() {
        return committed;
      },
      get rolledBack() {
        return rolledBack;
      },
      sqlLog,
      /** @param {string} text @param {unknown[]} [params] */
      async query(text, params = []) {
        sqlLog.push(text);
        if (
          text.startsWith('BEGIN') ||
          text.startsWith('SET LOCAL') ||
          text.includes('pg_advisory_xact_lock')
        ) {
          return { rows: [] };
        }
        if (text === 'COMMIT') {
          committed = true;
          return { rows: [] };
        }
        if (text === 'ROLLBACK') {
          rolledBack = true;
          return { rows: [] };
        }
        if (text.includes('/*rollout:identity*/')) {
          return { rows: [{ database: 'neondb', role: 'neondb_owner' }] };
        }
        if (text.includes('/*rollout:ledger*/')) {
          return { rows: [...appliedLedger] };
        }
        if (text.startsWith('INSERT INTO polymatik.schema_migrations')) {
          appliedLedger.push({
            version: String(params[0]),
            checksum: String(params[1]),
          });
          return { rows: [] };
        }
        if (text.includes('CREATE TABLE polymatik.user_memory_settings')) {
          return { rows: [] };
        }
        throw new Error(`Unexpected SQL: ${text}`);
      },
    };
  }

  const state = { data: { users: 2 }, roles: ['polymatik_app'] };
  const client = makeMockClient({ ledger: baseLedger });
  const result = await applyMemoryMigration(client, {
    inspect: async () => state,
    schema: async () => true,
  });
  assert.deepEqual(result, { commit_state: 'committed', applied: ['0013'] });
  assert.equal(client.committed, true);

  // Idempotent when 0013 already present
  const already = makeMockClient({
    ledger: [...baseLedger, { version: '0013', checksum: CHECKSUM_0013 }],
  });
  const second = await applyMemoryMigration(already, {
    inspect: async () => state,
    schema: async () => true,
  });
  assert.deepEqual(second, { commit_state: 'committed', applied: [] });

  // Rejects baseline missing 0012 and rolls back cleanly
  const stale = makeMockClient({ ledger: baseLedger.slice(0, 11) });
  await assert.rejects(
    applyMemoryMigration(stale, {
      inspect: async () => state,
      schema: async () => true,
    }),
    (err) => err?.code === 'ROLLOUT_BASELINE_0012_REQUIRED',
  );
  assert.equal(stale.rolledBack, true);
  assert.equal(stale.committed, false);
});
