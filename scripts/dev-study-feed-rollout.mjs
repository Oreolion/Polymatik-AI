// Explicit owner-approved child & shared-development rollout for 0010 (study) and 0011 (feed policy v2).
// Never a startup, CI or deployment hook. Production is strictly excluded.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { activationTarget } from './catalog-activation.mjs';
import { activationConnection } from './catalog-activate.mjs';
import { runNeon } from './catalog-rehearsal.mjs';
import { verifyApplicationRole } from './catalog-role.mjs';
import {
  loadProductMigrations,
  planProductMigrations,
} from './product-migrations.mjs';
import { studyProtectedState, verifyStudySchema } from './study-rollout.mjs';
import { verifyStudyLogin } from './study-verify.mjs';
import { postgresInterestAwareFeedCandidates } from '../apps/api/src/feed-retrieval.ts';

export const CHECKSUM_0010 =
  '27579b279e4058f2d48514fb3cfbf4687909a87ffd2d8f9eb9c58bbfafa24b4e';
export const CHECKSUM_0011 =
  '048c3c0f2cb4f7b1afabfe76ca966267064052cc74a84c5c9171dbdae54e0b19';

const requireThat = (value, code) => {
  if (!value) throw Object.assign(new Error(code), { code });
};

export async function loadElevenMigrations() {
  const base = await loadProductMigrations();
  requireThat(
    base.length === 10 &&
      base[9]?.version === '0010' &&
      base[9]?.checksum === CHECKSUM_0010,
    'ROLLOUT_0010_DRIFT',
  );
  const bytes11 = await readFile(
    new URL('../db/migrations/0011_feed_policy_v2.sql', import.meta.url),
  );
  const checksum11 = createHash('sha256').update(bytes11).digest('hex');
  requireThat(checksum11 === CHECKSUM_0011, 'ROLLOUT_0011_DRIFT');
  return [
    ...base,
    {
      version: '0011',
      file: '0011_feed_policy_v2.sql',
      sql: bytes11.toString('utf8'),
      checksum: checksum11,
    },
  ];
}

export async function devStudyFeedPlan() {
  await loadElevenMigrations();
  return {
    child_branch_id: activationTarget('rehearsal').branchId,
    development_branch_id: activationTarget('development').branchId,
    migrations: [
      { version: '0010', checksum: CHECKSUM_0010 },
      { version: '0011', checksum: CHECKSUM_0011 },
    ],
    production_allowed: false,
    database_inspected: false,
  };
}

export async function applyStudyAndFeedPolicy(
  c,
  { inspect = studyProtectedState, schema = verifyStudySchema } = {},
) {
  const migrations = await loadElevenMigrations();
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
      ledger.length >= 9 && ledger.length <= 11,
      'ROLLOUT_BASELINE_REQUIRED',
    );
    await c.query('SET LOCAL row_security=off');
    const before = await inspect(c);

    const applied = [];
    if (ledger.length === 9) {
      await c.query(migrations[9].sql);
      await c.query(
        'INSERT INTO polymatik.schema_migrations(version,checksum) VALUES($1,$2)',
        ['0010', CHECKSUM_0010],
      );
      applied.push('0010');
    }
    if (ledger.length <= 10) {
      await c.query(migrations[10].sql);
      await c.query(
        'INSERT INTO polymatik.schema_migrations(version,checksum) VALUES($1,$2)',
        ['0011', CHECKSUM_0011],
      );
      applied.push('0011');
    }

    await schema(c);
    await verifyFeedPolicyConstraint(c);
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

export async function verifyFeedPolicyConstraint(c) {
  const row = (
    await c.query(
      `SELECT pg_get_constraintdef(con.oid) AS def
       FROM pg_constraint con
       JOIN pg_class rel ON rel.oid = con.conrelid
       JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
       WHERE nsp.nspname = 'polymatik'
         AND rel.relname = 'feed_batches'
         AND con.conname = 'feed_batches_policy_check'`,
    )
  ).rows[0];
  const def = String(row?.def ?? '');
  requireThat(
    def.includes('subjects-v1') && def.includes('interest-pool-v2'),
    'FEED_POLICY_CONSTRAINT_MISSING',
  );
  return def;
}

export async function runInterestPoolExplain(appClient) {
  let explainSummary = null;
  const loader = postgresInterestAwareFeedCandidates(async (sql, values) => {
    const planRows = (
      await appClient.query(`EXPLAIN (ANALYZE, FORMAT JSON) ${sql}`, values)
    ).rows;
    const planJson = planRows[0]?.['QUERY PLAN'];
    const rootPlan = Array.isArray(planJson) ? planJson[0] : null;
    explainSummary = {
      execution_time_ms:
        typeof rootPlan?.['Execution Time'] === 'number'
          ? Number(rootPlan['Execution Time'].toFixed(2))
          : null,
      planning_time_ms:
        typeof rootPlan?.['Planning Time'] === 'number'
          ? Number(rootPlan['Planning Time'].toFixed(2))
          : null,
      actual_rows: rootPlan?.Plan?.['Actual Rows'] ?? null,
    };
    return appClient.query(sql, values);
  });
  const result = await loader({ interests: ['Physics', 'Mathematics'] });
  requireThat(result.items.length > 0, 'EXPLAIN_POOL_EMPTY');
  return {
    pool_count: result.items.length,
    limited: result.limited,
    explain: explainSummary,
  };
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

export async function executeTargetRollout(targetName) {
  const { target, uris } = await resolveBranchUris(targetName);
  const clients = [];
  const open = async (uri) => {
    const c = await connectPg(uri);
    clients.push(c);
    return c;
  };
  try {
    const owner = await open(uris.neondb_owner);
    const app = await open(uris.polymatik_app);
    const contender = await open(uris.polymatik_app);
    const unsigned = await open(uris.polymatik_app);
    for (const c of [app, contender, unsigned]) {
      await verifyApplicationRole(c);
    }

    const migration = await applyStudyAndFeedPolicy(owner);
    const constraint = await verifyFeedPolicyConstraint(owner);
    const studyProof = await verifyStudyLogin({
      owner,
      app,
      contender,
      unsigned,
    });
    const explainProof = await runInterestPoolExplain(app);

    return {
      event: 'dev_study_feed_rollout',
      target: targetName,
      branch_id: target.branchId,
      endpoint_id: target.endpointId,
      commit_state: migration.commit_state,
      migrations_applied: migration.applied,
      feed_policy_constraint_verified: Boolean(constraint),
      study_restricted_login_tested: studyProof.restricted_login_tested,
      study_concurrency_tested: studyProof.concurrency_tested,
      study_fixtures_removed: studyProof.cleanup === 'confirmed',
      interest_pool_explain: explainProof,
      production_changed: false,
    };
  } finally {
    await Promise.allSettled(clients.map((c) => c.end()));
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
        ? await devStudyFeedPlan()
        : args[0] === '--apply-child'
          ? await executeTargetRollout('rehearsal')
          : await executeTargetRollout('development');
    console.log(JSON.stringify(output, null, 2));
  })().catch((error) => {
    console.error(
      JSON.stringify({
        event: 'dev_study_feed_rollout_failure',
        code: error?.code ?? error?.message ?? 'ROLLOUT_FAILED',
        sqlstate: /^[A-Z0-9]{5}$/.test(error?.code ?? '') ? error.code : null,
      }),
    );
    process.exitCode = 1;
  });
}
