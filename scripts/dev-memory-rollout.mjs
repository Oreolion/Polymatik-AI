// Explicit owner-approved child & shared-development rollout for 0013 (account memory).
// Never a startup, CI or deployment hook. Production is strictly excluded.
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { activationTarget } from './catalog-activation.mjs';
import { activationConnection } from './catalog-activate.mjs';
import { runNeon } from './catalog-rehearsal.mjs';
import { verifyApplicationRole } from './catalog-role.mjs';
import { planProductMigrations } from './product-migrations.mjs';
import { studyProtectedState } from './study-rollout.mjs';
import { loadTwelveMigrations } from './dev-learn-rollout.mjs';
import {
  MemoryError,
  postgresMemoryStorage,
} from '../apps/api/src/memory-storage.ts';

export const CHECKSUM_0013 =
  '4a078575b7ec0cb8c50d93801d6c625a0c6e6fcc4e49ac7d4e80d51df7c7bce9';

const requireThat = (value, code) => {
  if (!value) throw Object.assign(new Error(code), { code });
};

export async function loadThirteenMigrations() {
  const base = await loadTwelveMigrations();
  const bytes13 = await readFile(
    new URL('../db/migrations/0013_account_memory.sql', import.meta.url),
  );
  const checksum13 = createHash('sha256').update(bytes13).digest('hex');
  requireThat(checksum13 === CHECKSUM_0013, 'ROLLOUT_0013_DRIFT');
  return [
    ...base,
    {
      version: '0013',
      file: '0013_account_memory.sql',
      sql: bytes13.toString('utf8'),
      checksum: checksum13,
    },
  ];
}

export async function devMemoryPlan() {
  await loadThirteenMigrations();
  return {
    child_branch_id: activationTarget('rehearsal').branchId,
    development_branch_id: activationTarget('development').branchId,
    migrations: [{ version: '0013', checksum: CHECKSUM_0013 }],
    production_allowed: false,
    database_inspected: false,
  };
}

export async function verifyMemorySchema(c) {
  for (const [table, policy] of [
    ['user_memory_settings', 'own_user_memory_settings'],
    ['user_memories', 'own_user_memories'],
  ]) {
    const tbl = (
      await c.query(
        `SELECT c.relrowsecurity AS rls, c.relforcerowsecurity AS force_rls
         FROM pg_class c
         JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname = 'polymatik' AND c.relname = $1`,
        [table],
      )
    ).rows[0];
    requireThat(
      tbl?.rls === true && tbl?.force_rls === true,
      'MEMORY_RLS_MISSING',
    );

    const pol = (
      await c.query(
        `SELECT policyname FROM pg_policies
         WHERE schemaname = 'polymatik'
           AND tablename = $1
           AND policyname = $2`,
        [table, policy],
      )
    ).rows[0];
    requireThat(Boolean(pol), 'MEMORY_POLICY_MISSING');

    const qualified = `polymatik.${table}`;
    const privs = (
      await c.query(
        `SELECT
           has_table_privilege('polymatik_app', $1, 'SELECT') AS app_sel,
           has_table_privilege('polymatik_app', $1, 'INSERT') AS app_ins,
           has_table_privilege('polymatik_app', $1, 'UPDATE') AS app_upd,
           has_table_privilege('polymatik_app', $1, 'DELETE') AS app_del,
           has_table_privilege('public', $1, 'SELECT') AS pub_sel`,
        [qualified],
      )
    ).rows[0];
    requireThat(
      privs?.app_sel === true &&
        privs?.app_ins === true &&
        privs?.app_upd === true &&
        privs?.app_del === false &&
        privs?.pub_sel === false,
      'MEMORY_GRANTS_INVALID',
    );
  }
  return true;
}

export async function applyMemoryMigration(
  c,
  { inspect = studyProtectedState, schema = verifyMemorySchema } = {},
) {
  const migrations = await loadThirteenMigrations();
  await c.query('BEGIN ISOLATION LEVEL READ COMMITTED');
  try {
    await c.query("SET LOCAL lock_timeout='5s'");
    await c.query("SET LOCAL statement_timeout='15s'");
    await c.query("SET LOCAL idle_in_transaction_session_timeout='30s'");
    await c.query(
      "SELECT pg_advisory_xact_lock(hashtext('polymatik.catalog.migrations'))",
    );
    const who = (
      await c.query(
        '/*rollout:identity*/ SELECT current_database() AS database,current_user AS role',
      )
    ).rows[0];
    requireThat(
      who?.database === 'neondb' && who.role === 'neondb_owner',
      'ROLLOUT_IDENTITY_INVALID',
    );
    const ledger = (
      await c.query(
        '/*rollout:ledger*/ SELECT version,checksum FROM polymatik.schema_migrations ORDER BY version',
      )
    ).rows;
    planProductMigrations(migrations, ledger);
    requireThat(
      ledger.length === 12 || ledger.length === 13,
      'ROLLOUT_BASELINE_0012_REQUIRED',
    );
    await c.query('SET LOCAL row_security=off');
    const before = await inspect(c);

    const applied = [];
    if (ledger.length === 12) {
      await c.query(migrations[12].sql);
      await c.query(
        'INSERT INTO polymatik.schema_migrations(version,checksum) VALUES($1,$2)',
        ['0013', CHECKSUM_0013],
      );
      applied.push('0013');
    }

    await schema(c);
    const after = await inspect(c);
    assert.deepEqual(after.data, before.data, 'ROLLOUT_EXISTING_DATA_CHANGED');
    assert.deepEqual(
      after.roles,
      before.roles,
      'ROLLOUT_ROLE_MEMBERSHIP_CHANGED',
    );
    await c.query('COMMIT');
    return { commit_state: 'committed', applied };
  } catch (error) {
    await c.query('ROLLBACK').catch(() => {});
    throw error;
  }
}

async function resolveBranchUris(targetName, neon = runNeon) {
  requireThat(
    ['rehearsal', 'development'].includes(targetName),
    'ROLLOUT_TARGET_INVALID',
  );
  const target = activationTarget(targetName);
  const global = ['--project-id', target.projectId];
  const branch = JSON.parse(
    await neon([
      'branches',
      'get',
      target.branchId,
      ...global,
      '--output',
      'json',
    ]),
  );
  requireThat(
    branch.id === target.branchId &&
      branch.name === target.branchName &&
      branch.default === false &&
      branch.primary !== true &&
      branch.protected !== true,
    'ROLLOUT_BRANCH_UNSAFE',
  );
  const uris = {};
  for (const role of ['neondb_owner', 'polymatik_app']) {
    const raw = await neon([
      'connection-string',
      target.branchId,
      ...global,
      '--database-name',
      'neondb',
      '--role-name',
      role,
      '--endpoint-type',
      'read_write',
      '--no-pooled',
      '--ssl',
      'verify-full',
    ]);
    uris[role] = activationConnection(raw, targetName, role);
  }
  return { target, uris };
}

async function connectPg(connectionString) {
  const { Client } = createRequire(
    new URL('../apps/api/package.json', import.meta.url),
  )('pg');
  const client = new Client({
    connectionString,
    connectionTimeoutMillis: 15000,
    query_timeout: 25000,
  });
  try {
    await client.connect();
    return client;
  } catch (error) {
    await client.end().catch(() => {});
    throw error;
  }
}

async function verifyMemoryLogin(owner, appUri) {
  const suffix = randomUUID().slice(0, 12);
  const subA = `rollout_mem_a_${suffix}`;
  const subB = `rollout_mem_b_${suffix}`;

  await owner.query(
    'INSERT INTO polymatik.users(auth_subject) VALUES($1),($2)',
    [subA, subB],
  );
  try {
    const repo = postgresMemoryStorage(async () => {
      const c = await connectPg(appUri);
      return {
        query: (sql, values) => c.query(sql, values),
        end: () => c.end(),
      };
    });

    const empty = await repo.list(subA);
    assert.deepEqual(empty, {
      memory_enabled: true,
      settings_revision: null,
      items: [],
    });

    const created = await repo.create(subA, {
      kind: 'depth',
      value: 'Short summaries',
      origin: 'inferred',
      confidence: 0.7,
      source_ref: 'rollout:smoke',
    });
    requireThat(created.confirmed === false, 'MEMORY_INFERRED_CONFIRMED');

    // Cross-tenant RLS isolation: subB sees nothing and cannot modify subA's item.
    assert.equal((await repo.list(subB)).items.length, 0);
    await assert.rejects(
      repo.patch(subB, created.memory_id, {
        expected_revision: created.revision,
        confirmed: true,
      }),
      (err) => err instanceof MemoryError && err.code === 'not_found',
    );

    // Correction upgrades inferred -> user_corrected + confirmed.
    const corrected = await repo.patch(subA, created.memory_id, {
      expected_revision: created.revision,
      value: 'First-principles derivations',
    });
    requireThat(
      corrected.origin === 'user_corrected' &&
        corrected.confirmed === true &&
        corrected.confidence === 1,
      'MEMORY_CORRECTION_FAILED',
    );

    // Optimistic revision CAS conflict.
    await assert.rejects(
      repo.patch(subA, created.memory_id, {
        expected_revision: created.revision,
        consent_scope: 'disabled',
      }),
      (err) => err instanceof MemoryError && err.code === 'memory_conflict',
    );

    // Tombstone delete hides item and blocks stale resurrection.
    const removed = await repo.remove(subA, corrected.memory_id, {
      expected_revision: corrected.revision,
    });
    requireThat(removed.deleted === true, 'MEMORY_TOMBSTONE_FAILED');
    assert.equal((await repo.list(subA)).items.length, 0);

    // Restricted polymatik_app cannot DELETE rows directly.
    const appCheck = await connectPg(appUri);
    let deleteRejected = false;
    try {
      await verifyApplicationRole(appCheck);
      await appCheck.query('DELETE FROM polymatik.user_memories');
    } catch (err) {
      if (err?.code === '42501') deleteRejected = true;
    } finally {
      await appCheck.end();
    }
    requireThat(deleteRejected, 'MEMORY_DELETE_NOT_REJECTED');

    return {
      restricted_login_tested: true,
      rls_isolation_tested: true,
      cas_conflict_tested: true,
      tombstone_tested: true,
      delete_rejected: true,
    };
  } finally {
    await owner.query(
      `DELETE FROM polymatik.user_memories
       WHERE user_id IN (SELECT id FROM polymatik.users WHERE auth_subject IN ($1,$2))`,
      [subA, subB],
    );
    await owner.query(
      `DELETE FROM polymatik.user_memory_settings
       WHERE user_id IN (SELECT id FROM polymatik.users WHERE auth_subject IN ($1,$2))`,
      [subA, subB],
    );
    await owner.query(
      'DELETE FROM polymatik.users WHERE auth_subject IN ($1,$2)',
      [subA, subB],
    );
    const remaining = (
      await owner.query(
        'SELECT count(*)::integer AS n FROM polymatik.users WHERE auth_subject IN ($1,$2)',
        [subA, subB],
      )
    ).rows[0]?.n;
    requireThat(remaining === 0, 'MEMORY_CLEANUP_INCOMPLETE');
  }
}

export async function executeMemoryRollout(targetName) {
  const { target, uris } = await resolveBranchUris(targetName);
  const owner = await connectPg(uris.neondb_owner);
  try {
    const migration = await applyMemoryMigration(owner);
    const proof = await verifyMemoryLogin(owner, uris.polymatik_app);
    return {
      event: 'dev_memory_rollout',
      target: targetName,
      branch_id: target.branchId,
      endpoint_id: target.endpointId,
      commit_state: migration.commit_state,
      migrations_applied: migration.applied,
      ...proof,
      fixtures_removed: true,
      production_changed: false,
    };
  } finally {
    await owner.end().catch(() => {});
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const args = process.argv.slice(2);
  (async () => {
    requireThat(
      args.length === 1 &&
        ['--plan', '--apply-child', '--apply-development'].includes(args[0]),
      'ROLLOUT_USAGE',
    );
    const output =
      args[0] === '--plan'
        ? await devMemoryPlan()
        : args[0] === '--apply-child'
          ? await executeMemoryRollout('rehearsal')
          : await executeMemoryRollout('development');
    console.log(JSON.stringify(output, null, 2));
  })().catch((error) => {
    console.error(
      JSON.stringify({
        event: 'dev_memory_rollout_failure',
        code: error?.code ?? error?.message ?? 'ROLLOUT_FAILED',
        sqlstate: /^[A-Z0-9]{5}$/.test(error?.code ?? '') ? error.code : null,
      }),
    );
    process.exitCode = 1;
  });
}
