import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CHECKSUM_0014,
  applyPrivacyMigration,
  devPrivacyPlan,
  loadFourteenMigrations,
} from '../../scripts/dev-privacy-rollout.mjs';

test('devPrivacyPlan verifies pinned 0001-0014 checksums without contacting a database', async () => {
  const plan = await devPrivacyPlan();
  assert.equal(plan.production_allowed, false);
  assert.equal(plan.database_inspected, false);
  assert.deepEqual(plan.migrations, [
    { version: '0014', checksum: CHECKSUM_0014 },
  ]);
});

test('applyPrivacyMigration applies 0014 atomically over 0013 baseline, stays idempotent, and rejects unsafe baselines', async () => {
  const migrations = await loadFourteenMigrations();
  const baseLedger = migrations
    .slice(0, 13)
    .map((m) => ({ version: m.version, checksum: m.checksum }));

  /** @param {{ ledger: { version: string; checksum: string }[] }} cfg */
  function makeMockClient({ ledger }) {
    const appliedLedger = [...ledger];
    let committed = false;
    let rolledBack = false;
    return {
      get committed() {
        return committed;
      },
      get rolledBack() {
        return rolledBack;
      },
      /** @param {string} text @param {unknown[]} [params] */
      async query(text, params = []) {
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
        if (
          text.includes(
            'CREATE OR REPLACE FUNCTION polymatik.purge_own_account',
          )
        ) {
          return { rows: [] };
        }
        throw new Error(`Unexpected SQL: ${text}`);
      },
    };
  }

  const state = { data: { users: 2 }, roles: ['polymatik_app'] };
  const client = makeMockClient({ ledger: baseLedger });
  const result = await applyPrivacyMigration(client, {
    inspect: async () => state,
    schema: async () => true,
  });
  assert.deepEqual(result, { commit_state: 'committed', applied: ['0014'] });
  assert.equal(client.committed, true);

  // Idempotent when 0014 already present
  const already = makeMockClient({
    ledger: [...baseLedger, { version: '0014', checksum: CHECKSUM_0014 }],
  });
  const second = await applyPrivacyMigration(already, {
    inspect: async () => state,
    schema: async () => true,
  });
  assert.deepEqual(second, { commit_state: 'committed', applied: [] });

  // Rejects baseline missing 0013 and rolls back cleanly
  const stale = makeMockClient({ ledger: baseLedger.slice(0, 12) });
  await assert.rejects(
    applyPrivacyMigration(stale, {
      inspect: async () => state,
      schema: async () => true,
    }),
    (err) => err?.code === 'ROLLOUT_BASELINE_0013_REQUIRED',
  );
  assert.equal(stale.rolledBack, true);
  assert.equal(stale.committed, false);
});
