// Explicit owner-approved child & shared-development rollout for 0012 (account learning path records).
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
import { loadElevenMigrations } from './dev-study-feed-rollout.mjs';
import {
  LearnError,
  postgresLearnStorage,
} from '../apps/api/src/learn-storage.ts';

export const CHECKSUM_0012 =
  '8d11b3c64bdf7ceb3c891a1b14e93b9924e609d61e00b54adad4b7aa8229fb04';

const requireThat = (value, code) => {
  if (!value) throw Object.assign(new Error(code), { code });
};

export async function loadTwelveMigrations() {
  const base = await loadElevenMigrations();
  const bytes12 = await readFile(
    new URL('../db/migrations/0012_account_learn_paths.sql', import.meta.url),
  );
  const checksum12 = createHash('sha256').update(bytes12).digest('hex');
  requireThat(checksum12 === CHECKSUM_0012, 'ROLLOUT_0012_DRIFT');
  return [
    ...base,
    {
      version: '0012',
      file: '0012_account_learn_paths.sql',
      sql: bytes12.toString('utf8'),
      checksum: checksum12,
    },
  ];
}

export async function devLearnPlan() {
  await loadTwelveMigrations();
  return {
    child_branch_id: activationTarget('rehearsal').branchId,
    development_branch_id: activationTarget('development').branchId,
    migrations: [{ version: '0012', checksum: CHECKSUM_0012 }],
    production_allowed: false,
    database_inspected: false,
  };
}

export async function verifyLearnPathSchema(c) {
  const tbl = (
    await c.query(
      `SELECT c.relrowsecurity AS rls, c.relforcerowsecurity AS force_rls
       FROM pg_class c
       JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'polymatik' AND c.relname = 'learning_path_records'`,
    )
  ).rows[0];
  requireThat(
    tbl?.rls === true && tbl?.force_rls === true,
    'LEARN_RLS_MISSING',
  );

  const pol = (
    await c.query(
      `SELECT policyname FROM pg_policies
       WHERE schemaname = 'polymatik'
         AND tablename = 'learning_path_records'
         AND policyname = 'own_learning_path_records'`,
    )
  ).rows[0];
  requireThat(Boolean(pol), 'LEARN_POLICY_MISSING');

  const privs = (
    await c.query(
      `SELECT
         has_table_privilege('polymatik_app', 'polymatik.learning_path_records', 'SELECT') AS app_sel,
         has_table_privilege('polymatik_app', 'polymatik.learning_path_records', 'INSERT') AS app_ins,
         has_table_privilege('polymatik_app', 'polymatik.learning_path_records', 'UPDATE') AS app_upd,
         has_table_privilege('polymatik_app', 'polymatik.learning_path_records', 'DELETE') AS app_del,
         has_table_privilege('public', 'polymatik.learning_path_records', 'SELECT') AS pub_sel`,
    )
  ).rows[0];
  requireThat(
    privs?.app_sel === true &&
      privs?.app_ins === true &&
      privs?.app_upd === true &&
      privs?.app_del === false &&
      privs?.pub_sel === false,
    'LEARN_GRANTS_INVALID',
  );
  return true;
}

export async function applyLearnPathMigration(
  c,
  { inspect = studyProtectedState, schema = verifyLearnPathSchema } = {},
) {
  const migrations = await loadTwelveMigrations();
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
      ledger.length === 11 || ledger.length === 12,
      'ROLLOUT_BASELINE_0011_REQUIRED',
    );
    await c.query('SET LOCAL row_security=off');
    const before = await inspect(c);

    const applied = [];
    if (ledger.length === 11) {
      await c.query(migrations[11].sql);
      await c.query(
        'INSERT INTO polymatik.schema_migrations(version,checksum) VALUES($1,$2)',
        ['0012', CHECKSUM_0012],
      );
      applied.push('0012');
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

async function verifyLearnLogin(owner, appUri) {
  const suffix = randomUUID().slice(0, 12);
  const subA = `rollout_learn_a_${suffix}`;
  const subB = `rollout_learn_b_${suffix}`;
  const sampleRecord = /** @type {const} */ ({
    version: 'draft-1',
    current: 'functions',
    steps: {
      functions: { status: 'completed', practice: 'correct' },
    },
    notebook: {
      functions: {
        reflection: 'Rollout smoke verification.',
        confidence: 'comfortable',
        revisit: false,
      },
    },
  });

  await owner.query(
    'INSERT INTO polymatik.users(auth_subject) VALUES($1),($2)',
    [subA, subB],
  );
  try {
    const repo = postgresLearnStorage(async () => {
      const c = await connectPg(appUri);
      return {
        query: (sql, values) => c.query(sql, values),
        end: () => c.end(),
      };
    });

    const empty = await repo.path(subA, 'functions-to-motion');
    assert.deepEqual(empty, { revision: null, record: null });

    const saved = await repo.path(subA, 'functions-to-motion', {
      expected_revision: null,
      record: sampleRecord,
    });
    requireThat(typeof saved.revision === 'string', 'LEARN_REV_MISSING');
    assert.deepEqual(saved.record, sampleRecord);

    // Cross-tenant RLS isolation: subB sees nothing.
    const other = await repo.path(subB, 'functions-to-motion');
    assert.deepEqual(other, { revision: null, record: null });

    // Optimistic revision CAS conflict.
    await assert.rejects(
      repo.path(subA, 'functions-to-motion', {
        expected_revision: null,
        record: sampleRecord,
      }),
      (err) => err instanceof LearnError && err.code === 'learn_conflict',
    );

    // Tombstone clear preserves revision progression.
    const cleared = await repo.path(subA, 'functions-to-motion', {
      expected_revision: saved.revision,
      record: null,
    });
    requireThat(
      typeof cleared.revision === 'string' &&
        cleared.revision !== saved.revision &&
        cleared.record === null,
      'LEARN_TOMBSTONE_FAILED',
    );

    // Restricted polymatik_app cannot DELETE rows directly.
    const appCheck = await connectPg(appUri);
    let deleteRejected = false;
    try {
      await verifyApplicationRole(appCheck);
      await appCheck.query('DELETE FROM polymatik.learning_path_records');
    } catch (err) {
      if (err?.code === '42501') deleteRejected = true;
    } finally {
      await appCheck.end();
    }
    requireThat(deleteRejected, 'LEARN_DELETE_NOT_REJECTED');

    return {
      restricted_login_tested: true,
      rls_isolation_tested: true,
      cas_conflict_tested: true,
      tombstone_tested: true,
      delete_rejected: true,
    };
  } finally {
    await owner.query(
      `DELETE FROM polymatik.learning_path_records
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
    requireThat(remaining === 0, 'LEARN_CLEANUP_INCOMPLETE');
  }
}

export async function executeLearnRollout(targetName) {
  const { target, uris } = await resolveBranchUris(targetName);
  const owner = await connectPg(uris.neondb_owner);
  try {
    const migration = await applyLearnPathMigration(owner);
    const proof = await verifyLearnLogin(owner, uris.polymatik_app);
    return {
      event: 'dev_learn_rollout',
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
        ? await devLearnPlan()
        : args[0] === '--apply-child'
          ? await executeLearnRollout('rehearsal')
          : await executeLearnRollout('development');
    console.log(JSON.stringify(output, null, 2));
  })().catch((error) => {
    console.error(
      JSON.stringify({
        event: 'dev_learn_rollout_failure',
        code: error?.code ?? error?.message ?? 'ROLLOUT_FAILED',
        sqlstate: /^[A-Z0-9]{5}$/.test(error?.code ?? '') ? error.code : null,
      }),
    );
    process.exitCode = 1;
  });
}
