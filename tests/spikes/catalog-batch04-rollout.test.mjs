import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyBatch04Rollout,
  batch04RolloutTarget,
  devBatch04Plan,
  loadSixteenMigrations,
} from '../../scripts/catalog-batch04-rollout.mjs';

test('Batch 04 rollout plan is file-only, pins 0015/0016 + 14 entries, and rejects invalid/production targets', async () => {
  const plan = await devBatch04Plan();
  assert.equal(plan.production_allowed, false);
  assert.equal(plan.database_inspected, false);
  assert.equal(plan.batch_entries, 14);
  assert.equal(plan.expected_total_public, 163);
  assert.deepEqual(plan.science_fiction_entries, [
    'scifi-frankenstein',
    'scifi-time-machine',
  ]);
  assert.equal(batch04RolloutTarget('--apply-child'), 'rehearsal');
  assert.equal(batch04RolloutTarget('--apply-development'), 'development');
  assert.throws(
    () => batch04RolloutTarget('--apply-production'),
    /BATCH04_ROLLOUT_USAGE/,
  );
  assert.throws(() => batch04RolloutTarget('--main'), /BATCH04_ROLLOUT_USAGE/);
});

test('applyBatch04Rollout applies 0015 + 0016 + 14 draft/cover/editorial/publish rows atomically and is idempotent on exact retry', async () => {
  const migrations = await loadSixteenMigrations();
  const baseLedger = migrations
    .slice(0, 14)
    .map((m) => ({ version: m.version, checksum: m.checksum }));

  /** @type {Array<{version:string,checksum:string}>} */
  const ledger = [...baseLedger];
  /** @type {Map<string, Record<string, unknown>>} */
  const items = new Map();
  /** @type {Map<string, Record<string, unknown>>} */
  const covers = new Map();
  /** @type {Map<string, Record<string, unknown>>} */
  const editorial = new Map();
  let commits = 0;
  let rollbacks = 0;

  const mockClient = {
    /** @param {string} sql @param {unknown[]} [params] */
    async query(sql, params = []) {
      if (sql.startsWith('BEGIN') || sql.startsWith('SET LOCAL'))
        return { rows: [] };
      if (sql.includes('pg_advisory_xact_lock')) return { rows: [] };
      if (sql.includes('/*batch04:identity*/')) {
        return { rows: [{ database: 'neondb', role: 'neondb_owner' }] };
      }
      if (sql.includes('/*batch04:ledger*/')) {
        return { rows: ledger.map((r) => ({ ...r })) };
      }
      if (sql.includes('INSERT INTO polymatik.schema_migrations')) {
        ledger.push({
          version: String(params[0]),
          checksum: String(params[1]),
        });
        return { rows: [] };
      }
      if (sql.includes('FROM polymatik.content_items\n         WHERE id')) {
        const ids = /** @type {string[]} */ (params[0]);
        return {
          rows: ids.map((id) => items.get(id)).filter(Boolean),
        };
      }
      if (sql.includes('MAX(sort_order)')) {
        return { rows: [{ max_sort: 200 }] };
      }
      if (sql.includes('INSERT INTO polymatik.content_items')) {
        items.set(String(params[0]), {
          id: params[0],
          title: params[1],
          canonical_url: params[6],
          topic: params[5],
          kind: params[4],
          visibility: 'hidden',
          quality_status: 'draft',
          cover_version: null,
        });
        return { rows: [] };
      }
      if (sql.includes('INSERT INTO polymatik.resource_covers')) {
        covers.set(String(params[0]), {
          version: params[1],
          sha256: params[3],
        });
        return { rows: [] };
      }
      if (sql.includes('INSERT INTO polymatik.catalog_editorial')) {
        editorial.set(String(params[0]), { quality_score: params[4] });
        return { rows: [] };
      }
      if (sql.includes('UPDATE polymatik.content_items')) {
        const row = items.get(String(params[0]));
        assert.ok(row);
        row.visibility = 'public';
        row.quality_status = 'reviewed';
        row.cover_version = params[1];
        return { rows: [] };
      }
      if (sql === 'COMMIT') {
        commits += 1;
        return { rows: [] };
      }
      if (sql === 'ROLLBACK') {
        rollbacks += 1;
        return { rows: [] };
      }
      return { rows: [] };
    },
  };

  const steadyState = async () => ({ data: { users: 2 }, roles: ['app'] });

  // First run: applies 0015 + 0016 and inserts + publishes all 14 Batch 04 entries.
  const first = await applyBatch04Rollout(mockClient, { inspect: steadyState });
  assert.equal(first.commit_state, 'committed');
  assert.deepEqual(first.applied_migrations, ['0015', '0016']);
  assert.equal(first.inserted, 14);
  assert.equal(first.verified_existing, 0);
  assert.equal(items.size, 14);
  assert.equal(covers.size, 14);
  assert.equal(editorial.size, 14);
  assert.equal(commits, 1);
  assert.equal(rollbacks, 0);

  // Exact retry: 0 migrations applied, 0 duplicate inserts, 14 existing rows verified.
  const retry = await applyBatch04Rollout(mockClient, { inspect: steadyState });
  assert.equal(retry.commit_state, 'committed');
  assert.deepEqual(retry.applied_migrations, []);
  assert.equal(retry.inserted, 0);
  assert.equal(retry.verified_existing, 14);
  assert.equal(commits, 2);

  // Conflict check: mutated existing title rolls back cleanly.
  const frank = items.get('scifi-frankenstein');
  assert.ok(frank);
  frank.title = 'Drifted Title';
  await assert.rejects(
    applyBatch04Rollout(mockClient, { inspect: steadyState }),
    /BATCH04_EXISTING_ROW_CONFLICT/,
  );
  assert.equal(rollbacks, 1);
});
