// Explicit owner-approved child & shared-development rollout for 0014 (account privacy purge).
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
import { loadThirteenMigrations } from './dev-memory-rollout.mjs';
import { postgresPrivacyStorage } from '../apps/api/src/privacy-storage.ts';
import { postgresMemoryStorage } from '../apps/api/src/memory-storage.ts';

export const CHECKSUM_0014 =
  '56e40e94ef260eea7daf94e2a5ca19e89f5b42c205cf0a2ef736d31f417089d2';

const requireThat = (value, code) => {
  if (!value) throw Object.assign(new Error(code), { code });
};

export async function loadFourteenMigrations() {
  const base = await loadThirteenMigrations();
  const bytes14 = await readFile(
    new URL('../db/migrations/0014_account_privacy_purge.sql', import.meta.url),
  );
  const checksum14 = createHash('sha256').update(bytes14).digest('hex');
  requireThat(checksum14 === CHECKSUM_0014, 'ROLLOUT_0014_DRIFT');
  return [
    ...base,
    {
      version: '0014',
      file: '0014_account_privacy_purge.sql',
      sql: bytes14.toString('utf8'),
      checksum: checksum14,
    },
  ];
}

export async function devPrivacyPlan() {
  await loadFourteenMigrations();
  return {
    child_branch_id: activationTarget('rehearsal').branchId,
    development_branch_id: activationTarget('development').branchId,
    migrations: [{ version: '0014', checksum: CHECKSUM_0014 }],
    production_allowed: false,
    database_inspected: false,
  };
}

export async function verifyPrivacySchema(c) {
  const fn = (
    await c.query(
      `SELECT p.prosecdef AS secdef,
              p.proconfig AS config,
              has_function_privilege('polymatik_app', p.oid, 'EXECUTE') AS app_exec,
              has_function_privilege('public', p.oid, 'EXECUTE') AS pub_exec
       FROM pg_proc p
       JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = 'polymatik'
         AND p.proname = 'purge_own_account'
         AND p.pronargs = 0`,
    )
  ).rows[0];
  requireThat(
    fn?.secdef === true &&
      Array.isArray(fn.config) &&
      fn.config.some((cfg) =>
        cfg.includes('search_path=pg_catalog, polymatik'),
      ) &&
      fn.app_exec === true &&
      fn.pub_exec === false,
    'PRIVACY_FUNCTION_INVALID',
  );
  return true;
}

export async function applyPrivacyMigration(
  c,
  { inspect = studyProtectedState, schema = verifyPrivacySchema } = {},
) {
  const migrations = await loadFourteenMigrations();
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
      ledger.length === 13 || ledger.length === 14,
      'ROLLOUT_BASELINE_0013_REQUIRED',
    );
    await c.query('SET LOCAL row_security=off');
    const before = await inspect(c);

    const applied = [];
    if (ledger.length === 13) {
      await c.query(migrations[13].sql);
      await c.query(
        'INSERT INTO polymatik.schema_migrations(version,checksum) VALUES($1,$2)',
        ['0014', CHECKSUM_0014],
      );
      applied.push('0014');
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

async function verifyPrivacyLogin(owner, appUri) {
  const suffix = randomUUID().slice(0, 12);
  const subA = `rollout_priv_a_${suffix}`;
  const subB = `rollout_priv_b_${suffix}`;

  await owner.query(
    'INSERT INTO polymatik.users(auth_subject) VALUES($1),($2)',
    [subA, subB],
  );
  try {
    const makeConn = async () => {
      const c = await connectPg(appUri);
      return {
        query: (sql, values) => c.query(sql, values),
        end: () => c.end(),
      };
    };
    const mem = postgresMemoryStorage(makeConn);
    const priv = postgresPrivacyStorage(makeConn);

    // Seed memory for both users via restricted polymatik_app role
    await mem.create(subA, { kind: 'goal', value: 'Rollout privacy A' });
    await mem.create(subB, { kind: 'goal', value: 'Rollout privacy B' });

    // Export subA and verify subB is never included
    const exportedA = await priv.exportAccount(subA);
    assert.equal(exportedA.memory.items.length, 1);
    assert.equal(exportedA.memory.items[0]?.value, 'Rollout privacy A');

    // Calling purge_own_account() without polymatik.auth_subject must fail closed (42501)
    const appCheck = await connectPg(appUri);
    let subjectRequired = false;
    try {
      await verifyApplicationRole(appCheck);
      await appCheck.query('SELECT polymatik.purge_own_account()');
    } catch (err) {
      if (err?.code === '42501') subjectRequired = true;
    } finally {
      await appCheck.end();
    }
    requireThat(subjectRequired, 'PRIVACY_SUBJECT_GUARD_MISSING');

    // Purge subA -> deletes subA's data and sets deleted_at, while subB remains completely intact
    const purgedA = await priv.purgeAccount(subA);
    assert.equal(purgedA.deleted, true);
    assert.equal(purgedA.counts.memories, 1);

    const exportedAAfter = await priv.exportAccount(subA);
    assert.equal(exportedAAfter.memory.items.length, 0);

    const exportedB = await priv.exportAccount(subB);
    assert.equal(exportedB.memory.items.length, 1);
    assert.equal(exportedB.memory.items[0]?.value, 'Rollout privacy B');

    return {
      restricted_login_tested: true,
      subject_guard_tested: true,
      export_tested: true,
      purge_isolation_tested: true,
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
    requireThat(remaining === 0, 'PRIVACY_CLEANUP_INCOMPLETE');
  }
}

export async function executePrivacyRollout(targetName) {
  const { target, uris } = await resolveBranchUris(targetName);
  const owner = await connectPg(uris.neondb_owner);
  try {
    const migration = await applyPrivacyMigration(owner);
    const proof = await verifyPrivacyLogin(owner, uris.polymatik_app);
    return {
      event: 'dev_privacy_rollout',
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
        ? await devPrivacyPlan()
        : args[0] === '--apply-child'
          ? await executePrivacyRollout('rehearsal')
          : await executePrivacyRollout('development');
    console.log(JSON.stringify(output, null, 2));
  })().catch((error) => {
    console.error(
      JSON.stringify({
        event: 'dev_privacy_rollout_failure',
        code: error?.code ?? error?.message ?? 'ROLLOUT_FAILED',
        sqlstate: /^[A-Z0-9]{5}$/.test(error?.code ?? '') ? error.code : null,
      }),
    );
    process.exitCode = 1;
  });
}
