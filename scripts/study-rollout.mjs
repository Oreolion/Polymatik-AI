// Explicit reviewed child operation only. Never a startup, CI or deployment hook.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import {
  loadProductMigrations,
  planProductMigrations,
} from './product-migrations.mjs';
import { activationTarget } from './catalog-activation.mjs';
import { activationConnection } from './catalog-activate.mjs';
import { runNeon } from './catalog-rehearsal.mjs';
import { verifyApplicationRole } from './catalog-role.mjs';
import {
  verifyStudyLogin,
  studyVerificationDiagnostic,
} from './study-verify.mjs';

const checksum =
  '27579b279e4058f2d48514fb3cfbf4687909a87ffd2d8f9eb9c58bbfafa24b4e';
export const studyTables = Object.freeze([
  'video_notes',
  'video_queues',
  'video_queue_items',
]);
const inventorySteps = [
  'cli-version',
  'source-branch',
  'source-compute',
  'source-owner-connection',
  'child-branch',
  'child-compute',
  'child-owner-connection',
  'child-app-connection',
];
async function studyCliCall(neon, args, step) {
  try {
    return await neon(args);
  } catch (error) {
    throw Object.assign(Error('STUDY_INVENTORY_FAILED'), {
      code: error?.code,
      inventoryStep: step,
    });
  }
}
const protectedTables = Object.freeze([
  'content_items',
  'users',
  'saved_items',
  'user_interests',
  'feed_batches',
  'feed_batch_items',
  'feed_dismissals',
  'evidence_sources',
  'evidence_versions',
  'evidence_passages',
  'catalog_editorial',
  'catalog_source_runs',
  'resource_covers',
  'resource_aliases',
]);
const requireThat = (value, code) => assert.ok(value, code);

async function registry() {
  const migrations = await loadProductMigrations();
  requireThat(
    migrations.length === 10 &&
      migrations[9].version === '0010' &&
      migrations[9].checksum === checksum,
    'STUDY_BYTES_CHANGED',
  );
  return migrations;
}
export async function studyRolloutPlan() {
  await registry();
  return {
    branch_id: activationTarget('rehearsal').branchId,
    endpoint_id: activationTarget('rehearsal').endpointId,
    source_branch_id: activationTarget('development').branchId,
    migration: '0010',
    checksum,
    mode: 'explicit-child-only',
    new_tables: studyTables,
    existing_login: 'polymatik_app',
    fixture_policy:
      'unique synthetic subjects only; committed writes then exact cleanup',
    database_inspected: false,
    production_allowed: false,
    shared_development_allowed: false,
  };
}

async function inspectStudyTarget(name, neon) {
  requireThat(
    ['development', 'rehearsal'].includes(name),
    'STUDY_TARGET_INVALID',
  );
  const target = activationTarget(name),
    global = ['--project-id', target.projectId],
    prefix = name === 'development' ? 'source' : 'child';
  const branch = JSON.parse(
    await studyCliCall(
      neon,
      ['branches', 'get', target.branchId, ...global, '--output', 'json'],
      `${prefix}-branch`,
    ),
  );
  requireThat(
    branch.id === target.branchId &&
      branch.name === target.branchName &&
      branch.default === false &&
      branch.primary !== true &&
      branch.protected !== true &&
      (name !== 'rehearsal' ||
        branch.parent_id === activationTarget('development').branchId),
    'STUDY_BRANCH_UNSAFE',
  );
  const computes = JSON.parse(
    await studyCliCall(
      neon,
      [
        'postgres',
        'computes',
        'list',
        ...global,
        '--branch',
        target.branchId,
        '--output',
        'json',
      ],
      `${prefix}-compute`,
    ),
  );
  requireThat(Array.isArray(computes), 'STUDY_ENDPOINT_INVALID');
  const writers = computes.filter(
    (c) => c.branch_id === target.branchId && c.type === 'read_write',
  );
  requireThat(
    writers.length === 1 &&
      writers[0].id === target.endpointId &&
      writers[0].project_id === target.projectId &&
      writers[0].host === target.host,
    'STUDY_ENDPOINT_INVALID',
  );
  return target;
}

export async function checkStudyInventory(neon = runNeon) {
  try {
    const version = await studyCliCall(neon, ['--version'], 'cli-version');
    if (version.trim() !== '8.23.1')
      throw Object.assign(Error('STUDY_CLI_VERSION_INVALID'), {
        code: 'NEON_OUTPUT_INVALID',
        inventoryStep: 'cli-version',
      });
    await inspectStudyTarget('development', neon);
    await inspectStudyTarget('rehearsal', neon);
    return {
      event: 'study_inventory',
      verified: true,
      cli_version: '8.23.1',
      credentials_requested: false,
      database_inspected: false,
      sql_run: false,
    };
  } catch (error) {
    const failure = studyRolloutFailure(error, 'inventory', 'not_committed');
    throw Object.assign(Error('STUDY_INVENTORY_FAILED'), {
      receipt: {
        event: 'study_inventory_failure',
        reason: failure.reason,
        inventory_step: failure.inventory_step,
        credentials_requested: false,
        database_inspected: false,
        sql_run: false,
      },
    });
  }
}

export async function resolveStudyConnections(name, neon = runNeon) {
  const target = await inspectStudyTarget(name, neon),
    global = ['--project-id', target.projectId],
    prefix = name === 'development' ? 'source' : 'child';
  const uris = {};
  for (const role of name === 'rehearsal'
    ? ['neondb_owner', 'polymatik_app']
    : ['neondb_owner']) {
    uris[role] = activationConnection(
      await studyCliCall(
        neon,
        [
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
        ],
        `${prefix}-${role === 'neondb_owner' ? 'owner' : 'app'}-connection`,
      ),
      name,
      role,
    );
  }
  return uris;
}

async function tableDigests(c, tables) {
  const result = {};
  for (const table of tables) {
    const row = (
      await c.query(`SELECT count(*)::integer AS count,
      encode(sha256(convert_to(coalesce(jsonb_agg(payload ORDER BY payload::text)::text,'[]'),'UTF8')),'hex') AS digest
      FROM (SELECT to_jsonb(t) AS payload FROM polymatik.${table} t ORDER BY to_jsonb(t)::text LIMIT 1001) bounded`)
    ).rows[0];
    requireThat(
      row &&
        Number.isInteger(row.count) &&
        row.count <= 1000 &&
        /^[a-f0-9]{64}$/.test(row.digest),
      'STUDY_SNAPSHOT_BUDGET',
    );
    result[table] = row;
  }
  return result;
}

export async function studyProtectedState(c) {
  const data = await tableDigests(c, protectedTables);
  const protections = (
    await c.query(
      `SELECT c.relname,c.relrowsecurity,c.relforcerowsecurity,c.relacl,
    (SELECT jsonb_agg(to_jsonb(p) ORDER BY p.polname) FROM pg_policy p WHERE p.polrelid=c.oid) AS policies
    FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='polymatik' AND c.relname=ANY($1) ORDER BY c.relname`,
      [protectedTables],
    )
  ).rows;
  const roles = (
    await c.query(`SELECT roleid,member,admin_option,inherit_option,set_option FROM pg_auth_members
    WHERE roleid IN (SELECT oid FROM pg_roles WHERE rolname IN ('polymatik_app','neondb_owner'))
    OR member IN (SELECT oid FROM pg_roles WHERE rolname IN ('polymatik_app','neondb_owner')) ORDER BY roleid,member`)
  ).rows;
  return { data, protections, roles };
}

export async function verifyStudySchema(c) {
  const flags = (
    await c.query(
      `SELECT count(*)=3 AND bool_and(c.relrowsecurity AND c.relforcerowsecurity
    AND c.relowner=(SELECT oid FROM pg_roles WHERE rolname='neondb_owner')
    AND NOT EXISTS(SELECT 1 FROM aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) a WHERE a.grantee=0)
    AND (SELECT count(*)=1 FROM pg_policy p WHERE p.polrelid=c.oid)) AS safe
    FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='polymatik' AND c.relname=ANY($1)`,
      [studyTables],
    )
  ).rows[0];
  requireThat(flags?.safe === true, 'STUDY_SCHEMA_UNSAFE');
  const policies = (
    await c.query(
      `SELECT c.relname,p.polcmd,p.polpermissive,p.polroles,
    pg_get_expr(p.polqual,p.polrelid) AS using_expr,pg_get_expr(p.polwithcheck,p.polrelid) AS check_expr
    FROM pg_policy p JOIN pg_class c ON c.oid=p.polrelid JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='polymatik' AND c.relname=ANY($1) ORDER BY c.relname`,
      [studyTables],
    )
  ).rows;
  requireThat(policies.length === 3, 'STUDY_POLICY_DRIFT');
  const own = (expression) =>
    String(expression)
      .replace(/[\s()]/g, '')
      .toLowerCase() === 'user_idinselectusers.idfrompolymatik.users';
  for (const p of policies)
    requireThat(
      p.polcmd === '*' &&
        p.polpermissive === true &&
        JSON.stringify(p.polroles) === '[0]' &&
        own(p.using_expr) &&
        own(p.check_expr),
      'STUDY_POLICY_DRIFT',
    );
  for (const table of studyTables) {
    const grants = (
      await c.query(
        `SELECT has_table_privilege('polymatik_app',$1,'SELECT') AS read,
      has_table_privilege('polymatik_app',$1,'INSERT') AS insert,
      has_table_privilege('polymatik_app',$1,'UPDATE') AS update,
      has_table_privilege('polymatik_app',$1,'DELETE') AS delete,
      has_table_privilege('polymatik_app',$1,'TRUNCATE,REFERENCES,TRIGGER') AS extra`,
        [`polymatik.${table}`],
      )
    ).rows[0];
    assert.deepEqual(
      grants,
      {
        read: true,
        insert: true,
        update: table !== 'video_queue_items',
        delete: table === 'video_queue_items',
        extra: false,
      },
      'STUDY_GRANT_DRIFT',
    );
  }
}

async function snapshot(c) {
  await c.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  try {
    await c.query("SET LOCAL statement_timeout='15s'");
    await c.query('SET LOCAL row_security=off');
    const protectedState = await studyProtectedState(c);
    const ledger = (
      await c.query(
        'SELECT version,checksum FROM polymatik.schema_migrations ORDER BY version',
      )
    ).rows;
    planProductMigrations(await registry(), ledger);
    const present = (
      await c.query(
        "SELECT count(*)::integer AS count FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='polymatik' AND c.relname=ANY($1)",
        [studyTables],
      )
    ).rows[0].count;
    requireThat(present === 0 || present === 3, 'STUDY_PARTIAL_SCHEMA');
    const study = present ? await tableDigests(c, studyTables) : null;
    if (present) await verifyStudySchema(c);
    await c.query('COMMIT');
    return { protectedState, ledger, study };
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    throw e;
  }
}

export async function applyStudyMigration(
  c,
  { inspect = studyProtectedState, schema = verifyStudySchema } = {},
) {
  const migrations = await registry();
  let commitState = 'not_committed',
    rollback = 'not_started';
  try {
    await c.query('BEGIN ISOLATION LEVEL READ COMMITTED');
    await c.query("SET LOCAL lock_timeout='5s'");
    await c.query("SET LOCAL statement_timeout='15s'");
    await c.query("SET LOCAL idle_in_transaction_session_timeout='30s'");
    await c.query(
      "SELECT pg_advisory_xact_lock(hashtext('polymatik.catalog.migrations'))",
    );
    const who = (
      await c.query(
        '/*study:identity*/ SELECT current_database() AS database,current_user AS role',
      )
    ).rows[0];
    requireThat(
      who?.database === 'neondb' && who.role === 'neondb_owner',
      'STUDY_IDENTITY_INVALID',
    );
    const ledger = (
      await c.query(
        '/*study:ledger*/ SELECT version,checksum FROM polymatik.schema_migrations ORDER BY version',
      )
    ).rows;
    planProductMigrations(migrations, ledger);
    requireThat(
      ledger.length === 9 || ledger.length === 10,
      'STUDY_BASELINE_REQUIRED',
    );
    await c.query('SET LOCAL row_security=off');
    await c.query(
      `LOCK TABLE ${[...protectedTables, 'schema_migrations'].map((t) => `polymatik.${t}`).join(',')} IN SHARE ROW EXCLUSIVE MODE`,
    );
    const before = await inspect(c);
    const count = (
      await c.query(
        "/*study:absent*/ SELECT count(*)::integer AS count FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='polymatik' AND c.relname=ANY($1)",
        [studyTables],
      )
    ).rows[0]?.count;
    requireThat(
      count === (ledger.length === 10 ? 3 : 0),
      'STUDY_LEDGER_SCHEMA_DRIFT',
    );
    if (ledger.length === 9) {
      await c.query(migrations[9].sql);
      await c.query(
        'INSERT INTO polymatik.schema_migrations(version,checksum) VALUES($1,$2)',
        ['0010', checksum],
      );
    }
    await schema(c);
    assert.deepEqual(await inspect(c), before, 'STUDY_EXISTING_DATA_CHANGED');
    commitState = 'unknown';
    await c.query('COMMIT');
    commitState = 'committed';
    return { commit_state: commitState, applied: ledger.length === 9 };
  } catch (e) {
    try {
      await c.query('ROLLBACK');
      rollback = 'confirmed';
    } catch {
      rollback = 'unconfirmed';
    }
    throw Object.assign(new Error('STUDY_MIGRATION_FAILED'), {
      commitState,
      rollback,
      sqlstate: /^[A-Z0-9]{5}$/.test(e?.code ?? '') ? e.code : null,
    });
  }
}

export function studyRolloutFailure(error, phase, commitState) {
  const proof = studyVerificationDiagnostic(error);
  return {
    event: 'study_rollout_failure',
    code: 'STUDY_ROLLOUT_FAILED',
    reason: [
      'NEON_CLI_UNAVAILABLE',
      'NEON_CLI_TIMEOUT',
      'NEON_CLI_NOT_CACHED',
      'NEON_CREDENTIAL_ACCESS',
      'NEON_NETWORK_FAILED',
      'NEON_LOGIN_REQUIRED',
      'NEON_CLI_FAILED',
      'NEON_OUTPUT_INVALID',
    ].includes(error?.code)
      ? error.code
      : proof.reason,
    verification_step: proof.verification_step,
    inventory_step: inventorySteps.includes(error?.inventoryStep)
      ? error.inventoryStep
      : null,
    phase: [
      'plan',
      'inventory',
      'connect',
      'baseline',
      'migration',
      'verification',
      'preservation',
      'cleanup',
    ].includes(phase)
      ? phase
      : 'unknown',
    commit_state: ['not_committed', 'committed', 'unknown'].includes(
      error?.commitState,
    )
      ? error.commitState
      : commitState,
    rollback: error?.rollback === 'confirmed' ? 'confirmed' : 'not_confirmed',
    cleanup: ['confirmed', 'unconfirmed', 'not_started'].includes(
      error?.cleanup,
    )
      ? error.cleanup
      : 'not_started',
    sqlstate: proof.sqlstate,
  };
}

async function connectDatabase(connectionString) {
  const { Client } = createRequire(
    new URL('../apps/api/package.json', import.meta.url),
  )('pg');
  const c = new Client({
    connectionString,
    connectionTimeoutMillis: 10000,
    query_timeout: 20000,
  });
  try {
    await c.connect();
    return c;
  } catch (e) {
    await c.end().catch(() => {});
    throw e;
  }
}

export async function runStudyRollout({
  resolve = resolveStudyConnections,
  connect = connectDatabase,
  inspect = snapshot,
  migrate = applyStudyMigration,
  verify = verifyStudyLogin,
} = {}) {
  const clients = [];
  let phase = 'plan',
    commitState = 'not_committed',
    cleanup = 'not_started';
  let result,
    failure,
    source,
    owner,
    sourceBefore,
    childBefore,
    preservation = 'not_checked';
  async function preserve() {
    const checks = await Promise.allSettled([inspect(source), inspect(owner)]);
    requireThat(
      checks.every((c) => c.status === 'fulfilled'),
      'STUDY_PRESERVATION_UNAVAILABLE',
    );
    const [sourceAfter, childAfter] = checks.map((c) => c.value);
    assert.deepEqual(sourceAfter, sourceBefore, 'STUDY_SOURCE_CHANGED');
    assert.deepEqual(
      childAfter.protectedState,
      childBefore.protectedState,
      'STUDY_PRIVATE_DATA_CHANGED',
    );
    if (childBefore.study)
      assert.deepEqual(
        childAfter.study,
        childBefore.study,
        'STUDY_EXISTING_NOTES_CHANGED',
      );
    else
      for (const row of Object.values(childAfter.study ?? {}))
        assert.equal(row.count, 0, 'STUDY_FIXTURES_REMAIN');
    return childAfter;
  }
  try {
    await studyRolloutPlan();
    phase = 'inventory';
    const sourceUris = await resolve('development'),
      childUris = await resolve('rehearsal');
    // Independently bind even injected resolver output before opening any connection.
    const sourceUri = activationConnection(
      sourceUris.neondb_owner,
      'development',
      'neondb_owner',
    );
    const ownerUri = activationConnection(
      childUris.neondb_owner,
      'rehearsal',
      'neondb_owner',
    );
    const appUri = activationConnection(
      childUris.polymatik_app,
      'rehearsal',
      'polymatik_app',
    );
    async function open(uri) {
      const c = await connect(uri);
      clients.push(c);
      return c;
    }
    phase = 'connect';
    source = await open(sourceUri);
    owner = await open(ownerUri);
    const locked = (
      await owner.query(
        "SELECT pg_try_advisory_lock(hashtext('polymatik.video-study.rollout')) AS locked",
      )
    ).rows[0];
    requireThat(locked?.locked === true, 'STUDY_OPERATOR_BUSY');
    const app = await open(appUri),
      contender = await open(appUri),
      unsigned = await open(appUri);
    for (const c of [app, contender, unsigned]) await verifyApplicationRole(c);
    phase = 'baseline';
    sourceBefore = await inspect(source);
    childBefore = await inspect(owner);
    phase = 'migration';
    const migration = await migrate(owner);
    commitState = migration.commit_state;
    requireThat(commitState === 'committed', 'STUDY_COMMIT_UNCONFIRMED');
    phase = 'verification';
    const proof = await verify({ owner, app, contender, unsigned });
    cleanup = proof.cleanup;
    requireThat(
      proof.cleanup === 'confirmed' &&
        proof.restricted_login_tested === true &&
        proof.concurrency_tested === true,
      'STUDY_PROOF_INCOMPLETE',
    );
    phase = 'preservation';
    const after = await preserve();
    preservation = 'confirmed';
    requireThat(
      after.study && after.ledger.length === 10,
      'STUDY_POSTCOMMIT_SCHEMA_REQUIRED',
    );
    result = {
      branch_id: activationTarget('rehearsal').branchId,
      migration: '0010',
      checksum,
      commit_state: commitState,
      migration_applied: migration.applied,
      verified: true,
      restricted_login_tested: true,
      concurrency_tested: true,
      fixtures_removed: cleanup === 'confirmed',
      source_unchanged: true,
      private_data_preserved: true,
      shared_development_changed: false,
      deployed: false,
    };
  } catch (e) {
    failure = studyRolloutFailure(e, phase, commitState);
    if (failure.cleanup === 'not_started') failure.cleanup = cleanup;
  } finally {
    if (
      failure &&
      sourceBefore &&
      childBefore &&
      preservation !== 'confirmed'
    ) {
      try {
        await preserve();
        preservation = 'confirmed';
      } catch {
        preservation = 'unconfirmed';
      }
    }
    if (failure) failure.preservation = preservation;
    const closed = await Promise.allSettled(clients.map((c) => c.end()));
    if (closed.some((r) => r.status !== 'fulfilled'))
      failure = {
        ...(failure ?? studyRolloutFailure(null, 'cleanup', commitState)),
        connections_closed: false,
      };
  }
  if (failure)
    throw Object.assign(new Error('STUDY_ROLLOUT_FAILED'), {
      receipt: failure,
    });
  return result;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    const args = process.argv.slice(2);
    requireThat(
      args.length === 1 &&
        ['--plan', '--check-inventory', '--apply-child'].includes(args[0]),
      'STUDY_USAGE',
    );
    console.log(
      JSON.stringify(
        args[0] === '--plan'
          ? await studyRolloutPlan()
          : args[0] === '--check-inventory'
            ? await checkStudyInventory()
            : await runStudyRollout(),
      ),
    );
  } catch (e) {
    console.error(
      JSON.stringify(
        e.receipt ?? studyRolloutFailure(e, 'plan', 'not_committed'),
      ),
    );
    console.error(
      process.argv[2] === '--check-inventory'
        ? 'Inventory only: no database passwords requested or SQL run. Existing migration state was not inspected. See docs/68.'
        : 'Any committed migration is retained. No credentials or rows printed. See docs/68.',
    );
    process.exitCode = 1;
  }
}
