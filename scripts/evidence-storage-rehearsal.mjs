// Explicit fixed-child probe. All SQL, including new 0007/0008 DDL, rolls back.
// No startup/CI/deployment caller and no shared-development apply operation.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import {
  loadProductMigrations,
  planProductMigrations,
} from './product-migrations.mjs';
import { taxonomyTarget, inspectTaxonomyState } from './subject-taxonomy.mjs';
import {
  branchConnection,
  runNeon,
  validateRehearsalBranch,
} from './catalog-rehearsal.mjs';

const privateTables = [
  'users',
  'saved_items',
  'user_interests',
  'feed_batches',
  'feed_batch_items',
  'feed_dismissals',
];
const evidenceTables = [
  'evidence_sources',
  'evidence_versions',
  'evidence_passages',
];

const fixturePhases = [
  'fixture-preconditions',
  'fixture-reader-membership',
  'fixture-drafts',
  'fixture-reader-denial',
  'fixture-activation',
  'fixture-fts-plan',
  'fixture-fts',
  'fixture-integrity',
  'fixture-versioning',
  'fixture-current-version',
  'fixture-publication',
  'fixture-withdrawal',
  'fixture-source-cap',
  'fixture-product-role',
];
const phases = [
  'branch-inventory',
  'endpoint-inventory',
  'verified-connections',
  'preservation-baseline',
  'rollback-only-sql',
  'rollback-preservation',
  'transaction-begin',
  'migration-guards',
  'migration-ledger',
  'migration-baseline',
  'migration-reader',
  'migration-ddl',
  'migration-query-policy',
  'migration-constraints',
  'reader-policy',
  'schema-policy',
  'index-definition',
  ...fixturePhases,
];

const knownSqlChecks = new Map([
  ['GIN index not usable', 'EVIDENCE_GIN_UNUSABLE'],
  ['Snapshot query mode is incomplete', 'EVIDENCE_QUERY_SNAPSHOT'],
  ['Query policy did not narrow matches', 'EVIDENCE_QUERY_SCOPE'],
  ['Oversized query policy did not fail closed', 'EVIDENCE_QUERY_BUDGET'],
  ['Malformed query policy accepted', 'EVIDENCE_QUERY_INVALID'],
  ['Query reset did not restore full snapshot', 'EVIDENCE_QUERY_RESET'],
  ['FTS active/resource isolation failed', 'EVIDENCE_FTS_ISOLATION'],
  ['Other resource fixture missing', 'EVIDENCE_RESOURCE_FIXTURE'],
  ['Unmatched query returned evidence', 'EVIDENCE_UNMATCHED_EVIDENCE'],
  [
    'Rehearsal requires empty evidence tables; existing corpus is never modified',
    'EVIDENCE_CORPUS_NOT_EMPTY',
  ],
  ['Reviewed fixture catalog identities required', 'EVIDENCE_CATALOG_FIXTURE'],
  ['Evidence passage integrity mismatch', 'EVIDENCE_PASSAGE_INTEGRITY'],
  ['Evidence version source identity mismatch', 'EVIDENCE_VERSION_IDENTITY'],
  ['Draft evidence visible', 'EVIDENCE_DRAFT_VISIBLE'],
  ['Private table readable', 'EVIDENCE_PRIVATE_PRIVILEGE'],
  ['Reader has write authority', 'EVIDENCE_READER_WRITE'],
  ['Reader write succeeded', 'EVIDENCE_READER_WRITE'],
  ['Product role gained evidence authority', 'EVIDENCE_PRODUCT_PRIVILEGE'],
  ['Noncurrent version visible', 'EVIDENCE_OLD_VERSION_VISIBLE'],
  ['Noncurrent passage visible', 'EVIDENCE_OLD_PASSAGE_VISIBLE'],
  ['Hidden catalog evidence visible', 'EVIDENCE_HIDDEN_CATALOG_VISIBLE'],
  ['Withdrawn source visible', 'EVIDENCE_WITHDRAWN_VISIBLE'],
]);

// Deliberately omit PostgreSQL message/detail/where/query and arbitrary object fields.
export function evidenceFailureDiagnostic(error) {
  const code =
    [error?.code, error?.message].find(
      (value) =>
        typeof value === 'string' &&
        /^(?:NEON|REHEARSAL|MIGRATION|EVIDENCE)_[A-Z0-9_]{1,80}$/.test(value),
    ) ??
    knownSqlChecks.get(error?.message) ??
    'EVIDENCE_REHEARSAL_FAILED';
  const sqlstate =
    typeof error?.code === 'string' && /^[A-Z0-9]{5}$/.test(error.code)
      ? error.code
      : typeof error?.sqlstate === 'string' &&
          /^[A-Z0-9]{5}$/.test(error.sqlstate)
        ? error.sqlstate
        : null;
  const location = error?.position;
  const position =
    (typeof location === 'number' || typeof location === 'string') &&
    /^[1-9][0-9]{0,6}$/.test(String(location))
      ? Number(location)
      : null;
  return {
    code,
    phase: phases.includes(error?.evidencePhase)
      ? error.evidencePhase
      : 'unknown',
    sqlstate,
    position,
    rollback: ['confirmed', 'not_started'].includes(error?.evidenceRollback)
      ? error.evidenceRollback
      : 'unconfirmed',
    ...(error?.evidenceCleanup === 'unconfirmed'
      ? { cleanup: 'unconfirmed' }
      : {}),
    preservation: ['confirmed', 'not_checked'].includes(
      error?.evidencePreservation,
    )
      ? error.evidencePreservation
      : 'unconfirmed',
    ...([
      'ROOT_CERTIFICATE_MISSING',
      'CERTIFICATE_VERIFY_FAILED',
      'AUTHENTICATION_FAILED',
      'DNS_FAILED',
      'TIMEOUT',
      'CONNECTION_REFUSED',
      'CONNECTION_UNAVAILABLE',
    ].includes(error?.connectionReason)
      ? { connection_reason: error.connectionReason }
      : {}),
  };
}
function failure(error, context = {}) {
  const safe = evidenceFailureDiagnostic(error);
  return Object.assign(
    new Error(safe.code),
    {
      code: safe.code,
      sqlstate: safe.sqlstate,
      position: safe.position,
      evidencePhase: safe.phase,
      evidenceRollback: safe.rollback,
      evidencePreservation: safe.preservation,
      ...(safe.connection_reason
        ? { connectionReason: safe.connection_reason }
        : {}),
    },
    context,
  );
}

export function evidenceProbeSteps(sql) {
  const parts = sql.split(/^-- evidence-step: ([a-z-]+)\r?$/m);
  assert.equal(
    parts.length,
    fixturePhases.length * 2 + 1,
    'EVIDENCE_PROBE_PHASES',
  );
  assert.equal(
    parts[0].replace(/--[^\n]*/g, '').trim(),
    '',
    'EVIDENCE_PROBE_PREAMBLE',
  );
  return fixturePhases.map((phase, index) => {
    assert.equal(parts[1 + index * 2], phase, 'EVIDENCE_PROBE_PHASES');
    return { phase, sql: parts[2 + index * 2] };
  });
}

// Extract only public planner counts/booleans. Never print plans, names or filters.
export function evidencePlanSummary(result) {
  const batches = Array.isArray(result) ? result : [result];
  const rows = batches.flatMap((batch) =>
    Array.isArray(batch?.rows) ? batch.rows : [],
  );
  const metadata = rows.find(
    (row) => typeof row?.operator_leakproof === 'boolean',
  );
  const root = rows.find((row) => Array.isArray(row?.['QUERY PLAN']))?.[
    'QUERY PLAN'
  ]?.[0]?.Plan;
  assert.ok(root && typeof root === 'object', 'EVIDENCE_PLAN_DIAGNOSTIC');
  const stack = [root];
  let count = 0,
    sequential = 0,
    gin = false;
  while (stack.length) {
    const node = stack.pop();
    assert.ok(
      node && typeof node === 'object' && ++count <= 1000,
      'EVIDENCE_PLAN_DIAGNOSTIC',
    );
    gin ||= node['Index Name'] === 'evidence_passage_search';
    if (node['Node Type'] === 'Seq Scan') sequential++;
    if (Array.isArray(node.Plans)) stack.push(...node.Plans);
  }
  return {
    gin_used: gin,
    fts_leakproof: metadata?.operator_leakproof ?? null,
    plan_nodes: count,
    sequential_scans: sequential,
  };
}

export async function evidenceStoragePlan() {
  const m = (await loadProductMigrations())[6];
  return {
    target: taxonomyTarget,
    migration: { version: m.version, checksum: m.checksum },
    migrations: (await loadProductMigrations())
      .filter((row) => row.version >= '0007' && row.version <= '0008')
      .map(({ version, checksum }) => ({ version, checksum })),
    database_inspected: false,
    changes_applied: false,
    migration_committed: false,
    mode: 'rollback-only',
    real_source_import: false,
    login_created: false,
  };
}

// Digests stay in process; no private rows or role secrets are printed.
async function inspectEvidenceBaseline(client) {
  const baseline = await inspectTaxonomyState(client);
  await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  try {
    await client.query("SET LOCAL statement_timeout='15s'");
    await client.query('SET LOCAL row_security=off');
    const feed = {};
    for (const table of privateTables) {
      const row = (
        await client.query(
          'SELECT count(*)::integer AS count, ' +
            "encode(sha256(convert_to(coalesce(jsonb_agg(payload ORDER BY payload::text)::text,'[]'),'UTF8')),'hex') AS digest " +
            'FROM (SELECT to_jsonb(t) AS payload FROM (SELECT * FROM polymatik.' +
            table +
            ' ORDER BY to_jsonb(' +
            table +
            ')::text LIMIT 1001) t) bounded',
        )
      ).rows[0];
      assert.ok(
        row &&
          Number.isInteger(row.count) &&
          row.count >= 0 &&
          row.count <= 1000 &&
          /^[a-f0-9]{64}$/.test(row.digest),
        'EVIDENCE_SNAPSHOT_INVALID',
      );
      feed[table] = row;
    }
    const protections = (
      await client.query(
        'SELECT c.relname,c.relrowsecurity,c.relforcerowsecurity,c.relacl, ' +
          '(SELECT jsonb_agg(to_jsonb(p) ORDER BY p.polname) FROM pg_policy p WHERE p.polrelid=c.oid) AS policies ' +
          "FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='polymatik' AND c.relname=ANY($1) ORDER BY c.relname",
        [privateTables],
      )
    ).rows;
    assert.equal(
      protections.length,
      privateTables.length,
      'EVIDENCE_PRIVATE_BASELINE_REQUIRED',
    );
    const reader = (
      await client.query(
        "SELECT rolname,rolcanlogin,rolsuper,rolbypassrls,rolcreatedb,rolcreaterole,rolreplication,rolinherit FROM pg_roles WHERE rolname='polymatik_evidence_reader'",
      )
    ).rows;
    const memberships = (
      await client.query(
        'SELECT m.roleid,m.member,m.admin_option,m.inherit_option,m.set_option FROM pg_auth_members m ' +
          "WHERE m.roleid=(SELECT oid FROM pg_roles WHERE rolname='polymatik_evidence_reader') OR m.member=(SELECT oid FROM pg_roles WHERE rolname='polymatik_evidence_reader') ORDER BY m.roleid,m.member",
      )
    ).rows;
    await client.query('COMMIT');
    return { ...baseline, feed, protections, reader, memberships };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
}

// A caller must verify the remote branch/endpoint before supplying this client.
export async function probeEvidenceStorage(
  client,
  verify = verifyEvidenceStorage,
  report = () => {},
) {
  const registry = await loadProductMigrations();
  let phase = 'transaction-begin',
    problem,
    rollback = 'unconfirmed';
  const step = (next) => {
    assert.ok(phases.includes(next), 'EVIDENCE_SQL_PHASE_INVALID');
    phase = next;
    report('Evidence SQL phase: ' + next);
  };
  try {
    step('transaction-begin');
    await client.query('BEGIN');
    await client.query("SET LOCAL statement_timeout='15s'");
    await client.query("SET LOCAL lock_timeout='5s'");
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtext('polymatik.catalog.migrations'))",
    );
    step('migration-guards');
    const identity = (
      await client.query(
        'SELECT current_database() AS database,current_user AS role',
      )
    ).rows[0];
    assert.ok(
      identity?.database === 'neondb' && identity.role === 'neondb_owner',
      'EVIDENCE_OWNER_IDENTITY',
    );
    step('migration-ledger');
    const ledger = (
      await client.query(
        'SELECT version,checksum FROM polymatik.schema_migrations ORDER BY version',
      )
    ).rows;
    planProductMigrations(registry, ledger);
    assert.ok(
      ledger.length === 6 || ledger.length === 7 || ledger.length === 8,
      'EVIDENCE_BASELINE_0006_REQUIRED',
    );
    step('migration-baseline');
    const safe = (
      await client.query(
        'SELECT count(*)=6 AND bool_and(c.relrowsecurity AND c.relforcerowsecurity) ' +
          "AND EXISTS (SELECT 1 FROM pg_roles r WHERE r.rolname='polymatik_app' AND r.rolcanlogin " +
          'AND NOT (r.rolsuper OR r.rolbypassrls OR r.rolcreatedb OR r.rolcreaterole OR r.rolreplication) ' +
          'AND NOT EXISTS(SELECT 1 FROM pg_auth_members m WHERE m.member=r.oid) ' +
          "AND NOT has_schema_privilege(r.rolname,'polymatik','CREATE') AND NOT has_database_privilege(r.rolname,'neondb','CREATE')) AS safe_baseline " +
          "FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='polymatik' AND c.relname=ANY($1)",
        [privateTables],
      )
    ).rows[0];
    assert.equal(safe?.safe_baseline, true, 'EVIDENCE_UNSAFE_BASELINE');
    if (ledger.length === 6) {
      step('migration-reader');
      const exists = (
        await client.query(
          "SELECT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='polymatik_evidence_reader') AS reader_exists",
        )
      ).rows[0];
      assert.equal(exists?.reader_exists, false, 'EVIDENCE_UNEXPECTED_READER');
      step('migration-ddl');
      await client.query(registry[6].sql);
    }
    if (ledger.length < 8) {
      step('migration-query-policy');
      assert.equal(
        registry[7]?.version,
        '0008',
        'EVIDENCE_QUERY_POLICY_REQUIRED',
      );
      await client.query(registry[7].sql);
    }
    step('migration-constraints');
    await client.query('SET CONSTRAINTS ALL IMMEDIATE');
    await verify(client, step, report);
    // No ledger insert. DDL, temporary role grants and synthetic fixtures roll back.
  } catch (error) {
    problem = failure(error, { evidencePhase: phase });
  } finally {
    try {
      await client.query('ROLLBACK');
      rollback = 'confirmed';
    } catch (error) {
      problem ??= failure(error, { evidencePhase: phase });
    }
  }
  if (problem) throw Object.assign(problem, { evidenceRollback: rollback });
}

export async function loadEvidenceProbe() {
  const sql = await readFile(
    new URL('../db/verification/0007_evidence_storage.sql', import.meta.url),
    'utf8',
  );
  assert.doesNotMatch(
    sql.replace(/--[^\n]*/g, ''),
    /\b(?:COMMIT|ROLLBACK)\s*;/i,
    'EVIDENCE_PROBE_TRANSACTION_CONTROL',
  );
  assert.doesNotMatch(sql, /^DO \$(?!\$)/m, 'EVIDENCE_PROBE_QUOTING');
  assert.equal(
    (sql.match(/^DO \$\$/gm) ?? []).length,
    (sql.match(/^END \$\$;/gm) ?? []).length,
    'EVIDENCE_PROBE_QUOTING',
  );
  evidenceProbeSteps(sql);
  return sql;
}

async function verifyEvidenceStorage(client, step, report) {
  step('reader-policy');
  const role = (
    await client.query(
      'SELECT NOT (rolcanlogin OR rolsuper OR rolbypassrls OR rolcreatedb OR rolcreaterole OR rolreplication OR rolinherit) ' +
        'AND NOT EXISTS(SELECT 1 FROM pg_auth_members m WHERE m.member=r.oid) ' +
        "AND NOT has_schema_privilege(r.rolname,'polymatik','CREATE') AND NOT has_database_privilege(r.rolname,'neondb','CREATE') AS safe " +
        "FROM pg_roles r WHERE rolname='polymatik_evidence_reader'",
    )
  ).rows[0];
  assert.equal(role?.safe, true, 'EVIDENCE_READER_NOT_RESTRICTED');
  const scoped = (
    await client.query(
      "SELECT position('polymatik.evidence_query' IN pg_get_expr(polqual,polrelid))>0 AS safe FROM pg_policy WHERE polrelid='polymatik.evidence_passages'::regclass AND polname='evidence_passage_reader'",
    )
  ).rows[0];
  assert.equal(scoped?.safe, true, 'EVIDENCE_QUERY_POLICY_REQUIRED');
  step('schema-policy');
  const schema = (
    await client.query(
      'SELECT count(*)=3 AND bool_and(c.relrowsecurity AND c.relforcerowsecurity) AS safe ' +
        "FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='polymatik' AND c.relname=ANY($1)",
      [evidenceTables],
    )
  ).rows[0];
  assert.equal(schema?.safe, true, 'EVIDENCE_RLS_REQUIRED');
  step('index-definition');
  const index = (
    await client.query(
      "SELECT i.indisvalid AND a.amname='gin' AS safe FROM pg_index i JOIN pg_class c ON c.oid=i.indexrelid JOIN pg_am a ON a.oid=c.relam WHERE c.oid='polymatik.evidence_passage_search'::regclass",
    )
  ).rows[0];
  assert.equal(index?.safe, true, 'EVIDENCE_GIN_REQUIRED');
  const sql = await loadEvidenceProbe();
  for (const part of evidenceProbeSteps(sql)) {
    step(part.phase);
    const result = await client.query(part.sql);
    if (part.phase === 'fixture-fts-plan')
      report(
        JSON.stringify({
          event: 'evidence_fts_plan',
          ...evidencePlanSummary(result),
        }),
      );
  }
}

export async function rehearseEvidenceStorage(deps) {
  const global = ['--project-id', taxonomyTarget.projectId],
    clients = [];
  const inspect = deps.inspect ?? inspectEvidenceBaseline;
  let phase = 'branch-inventory',
    probeStarted = false,
    primaryProblem;
  const reportPhase = (next) => {
    phase = next;
    deps.report?.('Evidence rehearsal phase: ' + next);
  };
  try {
    reportPhase('branch-inventory');
    const list = JSON.parse(
      await deps.neon(['branches', 'list', ...global, '--output', 'json']),
    );
    assert.ok(Array.isArray(list), 'EVIDENCE_BRANCH_INVENTORY');
    const children = list.filter((b) => b.id === taxonomyTarget.branchId),
      parents = list.filter((b) => b.id === taxonomyTarget.parentId);
    assert.equal(children.length, 1, 'EVIDENCE_CHILD_REQUIRED');
    assert.equal(parents.length, 1, 'EVIDENCE_PARENT_REQUIRED');
    const child = validateRehearsalBranch(children[0]),
      parent = parents[0];
    assert.ok(
      parent.name === 'dev-auth-working' && parent.default === false,
      'EVIDENCE_PARENT_INVALID',
    );
    reportPhase('endpoint-inventory');
    const endpoints = [];
    for (const [branch, id] of [
      [parent, taxonomyTarget.parentEndpointId],
      [child, taxonomyTarget.endpointId],
    ]) {
      const all = JSON.parse(
        await deps.neon([
          'postgres',
          'computes',
          'list',
          ...global,
          '--branch',
          branch.id,
          '--output',
          'json',
        ]),
      );
      assert.ok(Array.isArray(all), 'EVIDENCE_ENDPOINT_INVENTORY');
      const writers = all.filter(
        (e) => e.branch_id === branch.id && e.type === 'read_write',
      );
      assert.equal(writers.length, 1, 'EVIDENCE_ENDPOINT_REQUIRED');
      const compute = writers[0];
      assert.ok(
        compute.id === id &&
          compute.project_id === taxonomyTarget.projectId &&
          compute.host === id + '.c-2.eu-west-2.aws.neon.tech',
        'EVIDENCE_ENDPOINT_INVALID',
      );
      endpoints.push({ branch, compute });
    }
    reportPhase('verified-connections');
    // Both real endpoint inventories must pass before any credentials are fetched.
    for (const { branch, compute } of endpoints) {
      const uri = await deps.neon([
        'connection-string',
        branch.id,
        ...global,
        '--database-name',
        'neondb',
        '--role-name',
        'neondb_owner',
        '--endpoint-type',
        'read_write',
        '--no-pooled',
        '--ssl',
        'verify-full',
      ]);
      clients.push(
        await deps.connect(
          branchConnection(uri, compute, branch, 'neondb_owner'),
        ),
      );
    }
    const [source, target] = clients;
    reportPhase('preservation-baseline');
    const beforeSource = await inspect(source),
      beforeTarget = await inspect(target);
    for (const baseline of [beforeSource, beforeTarget]) {
      planProductMigrations(await loadProductMigrations(), baseline.ledger);
      assert.ok(baseline.ledger.length >= 6, 'EVIDENCE_BASELINE_0006_REQUIRED');
    }
    reportPhase('rollback-only-sql');
    probeStarted = true;
    let problem;
    try {
      await (deps.probe ?? probeEvidenceStorage)(
        target,
        undefined,
        deps.report,
      );
    } catch (error) {
      problem = failure(error, {
        evidencePhase:
          evidenceFailureDiagnostic(error).phase === 'unknown'
            ? 'rollback-only-sql'
            : error.evidencePhase,
      });
    }
    reportPhase('rollback-preservation');
    try {
      assert.deepEqual(
        await inspect(target),
        beforeTarget,
        'EVIDENCE_CHILD_CHANGED',
      );
      assert.deepEqual(
        await inspect(source),
        beforeSource,
        'EVIDENCE_SOURCE_CHANGED',
      );
      if (problem) problem.evidencePreservation = 'confirmed';
    } catch (error) {
      problem ??= failure(error);
      problem.evidencePreservation = 'unconfirmed';
    }
    if (problem) throw problem;
    return {
      branch_id: child.id,
      migration: '0007',
      query_policy: '0008',
      verified: true,
      migration_committed: false,
      fixtures_rolled_back: true,
      source_unchanged: true,
      private_data_preserved: true,
      shared_development_changed: false,
      reader_login_tested: false,
      gin_reader_verified: true,
      catalog_imported: false,
    };
  } catch (error) {
    const context = {};
    if (evidenceFailureDiagnostic(error).phase === 'unknown')
      context.evidencePhase = phase;
    if (!probeStarted) {
      context.evidenceRollback = 'not_started';
      context.evidencePreservation = 'not_checked';
    }
    primaryProblem = failure(error, context);
    throw primaryProblem;
  } finally {
    const closed = await Promise.allSettled(
      clients.reverse().map((client) => client.end()),
    );
    if (!closed.every((result) => result.status === 'fulfilled')) {
      if (primaryProblem) primaryProblem.evidenceCleanup = 'unconfirmed';
      else assert.fail('EVIDENCE_CLOSE_FAILED');
    }
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    const [action, ...extra] = process.argv.slice(2);
    assert.ok(
      !extra.length && ['--plan', '--rehearse'].includes(action),
      'EVIDENCE_USAGE',
    );
    if (action === '--plan')
      console.log(JSON.stringify(await evidenceStoragePlan(), null, 2));
    else {
      const { Client } = createRequire(
        new URL('../apps/api/package.json', import.meta.url),
      )('pg');
      const result = await rehearseEvidenceStorage({
        neon: runNeon,
        report: console.log,
        async connect(connectionString) {
          const c = new Client({
            connectionString,
            connectionTimeoutMillis: 15000,
            query_timeout: 20000,
          });
          try {
            await c.connect();
            return c;
          } catch (error) {
            await c.end().catch(() => {});
            throw error;
          }
        },
      });
      console.log(JSON.stringify(result));
    }
  } catch (error) {
    console.error(
      JSON.stringify({
        event: 'evidence_rehearsal_failure',
        ...evidenceFailureDiagnostic(error),
      }),
    );
    console.error(
      'Evidence storage rehearsal failed. No migration commit is permitted. See docs/56; no credentials, SQL or rows printed.',
    );
    process.exitCode = 1;
  }
}
