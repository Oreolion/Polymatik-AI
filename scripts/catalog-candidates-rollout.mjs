// Explicit owner-approved development operation. Never a startup/CI/deploy hook.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { readCandidatePlan } from './catalog-candidates.mjs';
import { readActivationPlan, activationTarget } from './catalog-activation.mjs';
import {
  activationConnections,
  verifyExpandedIsolation,
} from './catalog-activate.mjs';
import {
  loadProductMigrations,
  planProductMigrations,
} from './product-migrations.mjs';
import { verifyApplicationRole } from './catalog-role.mjs';
import { verifySubjectCapacity } from './subject-capacity.mjs';
import { postgresCatalogV2 } from '../apps/api/src/catalog-v2.ts';
import { postgresCatalog } from '../apps/api/src/catalog.ts';
import { createApi } from '../apps/api/src/index.ts';
import { createApiClient } from '../packages/api-client/src/index.ts';
import {
  catalogSubjects,
  catalogKinds,
} from '../packages/domain-types/src/catalog-v2.ts';

const packageHash =
  '939f42585a54f45ebd5154e7b3634d7711abad5c56f62f1163dfcefdc43f4b5e';
const migrationHashes = [
  '961ac901a66bfe298cf2c449011ceb853b8e5dc9b59c9005e64f5c8bc11c1a42',
  'e33f0436a400c162e242f6725a407be8696234e6eb970e8a3406a63864f9d98d',
  '61fdfdafff5f815fa803182fb9ad0d324716f6b2af07ca7947c76f32706b5923',
];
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
const hash = (v) => createHash('sha256').update(v).digest('hex');
const requireThat = (value, code) => {
  if (!value) throw Object.assign(new Error(code), { code });
};
const editorialNote = (plan) =>
  `Owner-supplied link metadata; package ${plan.candidate.package_sha256}. Full-text rights and playback not verified.`;
const aliasReason =
  'Exact source URL match in owner candidate collection; historical identity retained.';

export function candidateRolloutTarget(action) {
  requireThat(
    ['--apply-child', '--apply-development'].includes(action),
    'CANDIDATE_ROLLOUT_USAGE',
  );
  return action === '--apply-child' ? 'rehearsal' : 'development';
}

function validatePlan(plan) {
  requireThat(
    plan.candidate.package_sha256 === packageHash && plan.registry.length === 9,
    'CANDIDATE_ROLLOUT_INPUT_CHANGED',
  );
  for (const [i, expected] of migrationHashes.entries()) {
    const migration = plan.registry[i + 6];
    requireThat(
      migration.version === `000${i + 7}` &&
        migration.checksum === expected &&
        hash(migration.sql) === expected,
      'CANDIDATE_ROLLOUT_INPUT_CHANGED',
    );
  }
  requireThat(
    plan.candidate.new_entries.length === 95 &&
      plan.candidate.aliases.length === 10 &&
      plan.candidate.expected_public_count === 149,
    'CANDIDATE_ROLLOUT_INPUT_CHANGED',
  );
  const body = {
    package_sha256: plan.candidate.package_sha256,
    initial_package_sha256: plan.prior.package_sha256,
    initial_review_sha256: plan.prior.review_sha256,
    entries: plan.candidate.new_entries,
    aliases: plan.candidate.aliases,
    migrations: plan.registry.map(({ version, checksum }) => ({
      version,
      checksum,
    })),
  };
  requireThat(
    plan.plan_sha256 === hash(JSON.stringify(body)),
    'CANDIDATE_ROLLOUT_INPUT_CHANGED',
  );
}

export async function readCandidateRolloutPlan() {
  const [candidate, prior, registry] = await Promise.all([
    readCandidatePlan(),
    readActivationPlan(),
    // This accepted operation is bound to 0001-0009, not future study DDL.
    loadProductMigrations().then((registry) => registry.slice(0, 9)),
  ]);
  const body = {
    package_sha256: candidate.package_sha256,
    initial_package_sha256: prior.package_sha256,
    initial_review_sha256: prior.review_sha256,
    entries: candidate.new_entries,
    aliases: candidate.aliases,
    migrations: registry.map(({ version, checksum }) => ({
      version,
      checksum,
    })),
  };
  const plan = {
    candidate,
    prior,
    registry,
    plan_sha256: hash(JSON.stringify(body)),
  };
  validatePlan(plan);
  return plan;
}

async function ledger(client, plan) {
  const rows = (
    await client.query(
      'SELECT version,checksum FROM polymatik.schema_migrations ORDER BY version',
    )
  ).rows;
  const status = planProductMigrations(plan.registry, rows);
  requireThat(rows.length >= 6, 'CANDIDATE_ROLLOUT_BASELINE_REQUIRED');
  return status;
}

export async function candidateProtectedState(client, plan) {
  const ids = plan.prior.content.map((r) => r.id);
  const scopes = [
    ...[...privateTables, 'resource_covers', 'catalog_source_runs'].map(
      (table) => [table, 'to_jsonb(t)', '', []],
    ),
    [
      'content_items',
      "to_jsonb(t)-'coverless_approved'",
      'WHERE id=ANY($1::text[])',
      [ids],
    ],
    [
      'catalog_editorial',
      'to_jsonb(t)',
      'WHERE content_id=ANY($1::text[])',
      [ids],
    ],
    [
      'resource_aliases',
      'to_jsonb(t)',
      'WHERE NOT alias_id=ANY($1::text[])',
      [plan.candidate.aliases.map((a) => a.alias_id)],
    ],
  ];
  const result = {};
  for (const [table, projection, where, values] of scopes) {
    const row = (
      await client.query(
        `/*candidate:protected*/ SELECT count(*)::integer AS count,
      encode(sha256(convert_to(coalesce(jsonb_agg(row ORDER BY row::text)::text,'[]'),'UTF8')),'hex') AS digest
      FROM (SELECT ${projection} AS row FROM polymatik.${table} t ${where} ORDER BY to_jsonb(t)::text LIMIT 1001) s`,
        values,
      )
    ).rows[0];
    requireThat(
      Number.isInteger(row?.count) &&
        row.count <= 1000 &&
        /^[a-f0-9]{64}$/.test(row.digest),
      'CANDIDATE_ROLLOUT_SNAPSHOT_BUDGET',
    );
    result[table] = row;
  }
  return result;
}

export async function inspectCandidateInventory(
  client,
  plan,
  state = 'published',
) {
  const added = state !== 'baseline';
  const rows = (
    await client.query(
      '/*candidate:inventory*/ SELECT * FROM polymatik.content_items ORDER BY sort_order,id LIMIT 1001',
    )
  ).rows;
  requireThat(
    rows.length === (added ? 155 : 60) &&
      new Set(rows.map((r) => r.id)).size === rows.length,
    'CANDIDATE_ROLLOUT_INVENTORY_CONFLICT',
  );
  const start = Math.max(...plan.prior.content.map((r) => r.sort_order)) + 1;
  const metadataKeys = [
    'id',
    'title',
    'source',
    'publisher',
    'kind',
    'topic',
    'canonical_url',
    'description',
    'note',
    'sort_order',
    'secondary_subjects',
    'license_status',
  ];
  for (const [index, expected] of [
    ...plan.prior.content,
    ...(added ? plan.candidate.new_entries : []),
  ].entries()) {
    const old = index < 60;
    const row = rows.find((r) => r.id === expected.id);
    requireThat(row, 'CANDIDATE_ROLLOUT_IDENTITY_CONFLICT');
    const normalized = old
      ? expected
      : {
          ...expected,
          canonical_url: expected.url,
          sort_order: start + index - 60,
          license_status: 'link_metadata_only',
        };
    for (const key of metadataKeys)
      assert.deepEqual(
        row[key],
        normalized[key],
        'CANDIDATE_ROLLOUT_METADATA_CONFLICT',
      );
    const held = old && plan.prior.held.includes(row.id);
    const published = old ? !held : state === 'published';
    requireThat(
      row.visibility === (published ? 'public' : 'hidden') &&
        row.quality_status === (published ? 'reviewed' : 'draft'),
      'CANDIDATE_ROLLOUT_PUBLICATION_CONFLICT',
    );
    if (old)
      requireThat(
        row.coverless_approved !== true &&
          (held
            ? row.cover_version === null
            : plan.prior.originalIds.includes(row.id)
              ? [null, 1].includes(row.cover_version)
              : row.cover_version === 1),
        'CANDIDATE_ROLLOUT_COVER_CONFLICT',
      );
    else
      requireThat(
        row.cover_version === null && row.coverless_approved === published,
        'CANDIDATE_ROLLOUT_COVER_CONFLICT',
      );
  }
  const actualAliases = (
    await client.query(
      '/*candidate:aliases*/ SELECT alias_id,content_id,reason FROM polymatik.resource_aliases ORDER BY alias_id LIMIT 1001',
    )
  ).rows;
  const expectedAliases = [
    ...plan.prior.aliases.map((a) => ({
      alias_id: a.old_run_id,
      content_id: a.canonical_id,
      reason: a.reason,
    })),
    ...(added
      ? plan.candidate.aliases.map((a) => ({
          alias_id: a.alias_id,
          content_id: a.content_id,
          reason: aliasReason,
        }))
      : []),
  ];
  const sorted = (items) =>
    [...items].sort((a, b) => a.alias_id.localeCompare(b.alias_id));
  assert.deepEqual(
    sorted(actualAliases),
    sorted(expectedAliases),
    'CANDIDATE_ROLLOUT_ALIAS_CONFLICT',
  );
  const editorial = (
    await client.query(
      '/*candidate:editorial*/ SELECT content_id,observed_format,rights_status,source_review_note FROM polymatik.catalog_editorial WHERE content_id=ANY($1::text[]) ORDER BY content_id',
      [plan.candidate.new_entries.map((r) => r.id)],
    )
  ).rows;
  const expectedEditorial = added
    ? plan.candidate.new_entries.map((r) => ({
        content_id: r.id,
        observed_format: r.kind,
        rights_status: 'needs_recheck',
        source_review_note: editorialNote(plan),
      }))
    : [];
  const byId = (items) =>
    [...items].sort((a, b) => a.content_id.localeCompare(b.content_id));
  assert.deepEqual(
    byId(editorial),
    byId(expectedEditorial),
    'CANDIDATE_ROLLOUT_EDITORIAL_CONFLICT',
  );
}

export async function inspectEmptyEvidence(client) {
  const row = (
    await client.query(`/*candidate:evidence*/ SELECT
    (SELECT count(*)::integer FROM polymatik.evidence_sources) AS sources,
    (SELECT count(*)::integer FROM polymatik.evidence_versions) AS versions,
    (SELECT count(*)::integer FROM polymatik.evidence_passages) AS passages,
    EXISTS(SELECT 1 FROM pg_roles r WHERE r.rolname='polymatik_evidence_reader'
      AND NOT (r.rolcanlogin OR r.rolsuper OR r.rolbypassrls OR r.rolcreatedb OR r.rolcreaterole OR r.rolreplication OR r.rolinherit)
      AND NOT EXISTS(SELECT 1 FROM pg_auth_members m WHERE m.member=r.oid)
      AND has_schema_privilege(r.rolname,'polymatik','USAGE')
      AND NOT has_schema_privilege(r.rolname,'polymatik','CREATE')
      AND NOT has_database_privilege(r.rolname,current_database(),'CREATE')
      AND NOT EXISTS(SELECT 1 FROM unnest(ARRAY['users','saved_items','user_interests','feed_batches','feed_batch_items','feed_dismissals']) t
        WHERE has_table_privilege(r.rolname,'polymatik.'||t,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')))
    AND (SELECT count(*)=3 AND bool_and(c.relrowsecurity AND c.relforcerowsecurity)
      FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='polymatik' AND c.relname IN ('evidence_sources','evidence_versions','evidence_passages'))
    AND NOT EXISTS(SELECT 1 FROM unnest(ARRAY['evidence_sources','evidence_versions','evidence_passages']) t
      WHERE has_table_privilege('polymatik_app','polymatik.'||t,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
      OR NOT has_table_privilege('polymatik_evidence_reader','polymatik.'||t,'SELECT')
      OR has_table_privilege('polymatik_evidence_reader','polymatik.'||t,'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'))
    AND EXISTS(SELECT 1 FROM pg_policy p WHERE p.polrelid='polymatik.evidence_passages'::regclass
      AND p.polname='evidence_passage_reader' AND position('polymatik.evidence_query' IN pg_get_expr(p.polqual,p.polrelid))>0)
    AND EXISTS(SELECT 1 FROM pg_index i JOIN pg_class c ON c.oid=i.indexrelid
      JOIN pg_am a ON a.oid=c.relam WHERE i.indrelid='polymatik.evidence_passages'::regclass
      AND c.relname='evidence_passage_search' AND a.amname='gin' AND i.indisvalid AND i.indisready)
    AND (SELECT count(*)=3 FROM pg_trigger WHERE NOT tgisinternal AND tgenabled='O'
      AND tgrelid IN ('polymatik.evidence_sources'::regclass,'polymatik.evidence_versions'::regclass,'polymatik.evidence_passages'::regclass)
      AND tgname IN ('evidence_source_guard','evidence_version_guard','evidence_passage_guard'))
    AS safe`)
  ).rows[0];
  requireThat(
    row?.safe === true &&
      row.sources === 0 &&
      row.versions === 0 &&
      row.passages === 0,
    'CANDIDATE_ROLLOUT_EVIDENCE_UNSAFE',
  );
}

/** Caller independently verifies remote branch/endpoint. One atomic owner transaction. */
export async function applyCandidateRollout(client, plan) {
  validatePlan(plan);
  let commitState = 'not_committed',
    step = 'begin';
  await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
  try {
    await client.query("SET LOCAL lock_timeout='5s'");
    await client.query("SET LOCAL statement_timeout='20s'");
    await client.query("SET LOCAL idle_in_transaction_session_timeout='30s'");
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtext('polymatik.catalog.migrations'))",
    );
    const identity = (
      await client.query(
        '/*candidate:identity*/ SELECT current_database() AS database,current_user AS role',
      )
    ).rows[0];
    requireThat(
      identity?.database === 'neondb' && identity.role === 'neondb_owner',
      'CANDIDATE_ROLLOUT_IDENTITY',
    );
    step = 'baseline';
    const migrations = await ledger(client, plan);
    await client.query('SET LOCAL row_security=off');
    await client.query(
      `LOCK TABLE ${[...privateTables, 'content_items', 'catalog_editorial', 'resource_covers', 'resource_aliases', 'catalog_source_runs', 'schema_migrations'].map((t) => `polymatik.${t}`).join(',')} IN SHARE ROW EXCLUSIVE MODE`,
    );
    const before = await candidateProtectedState(client, plan);
    const retry = migrations[8].state === 'applied';
    await inspectCandidateInventory(
      client,
      plan,
      retry ? 'published' : 'baseline',
    );
    for (const migration of plan.registry.slice(6)) {
      if (
        migrations.find((m) => m.version === migration.version).state ===
        'pending'
      ) {
        step = `migration-${migration.version}`;
        await client.query(migration.sql);
        await client.query(
          'INSERT INTO polymatik.schema_migrations(version,checksum) VALUES($1,$2)',
          [migration.version, migration.checksum],
        );
      }
    }
    step = 'evidence-guard';
    await inspectEmptyEvidence(client);
    if (!retry) {
      step = 'draft-import';
      const start =
        Math.max(...plan.prior.content.map((r) => r.sort_order)) + 1;
      for (const [index, r] of plan.candidate.new_entries.entries()) {
        await client.query(
          `INSERT INTO polymatik.content_items
          (id,title,source,publisher,kind,topic,canonical_url,description,note,sort_order,secondary_subjects,visibility,quality_status,license_status,coverless_approved)
          VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'{}','hidden','draft','link_metadata_only',false)`,
          [
            r.id,
            r.title,
            r.source,
            r.publisher,
            r.kind,
            r.topic,
            r.url,
            r.description,
            r.note,
            start + index,
          ],
        );
        await client.query(
          `INSERT INTO polymatik.catalog_editorial (content_id,observed_format,rights_status,source_review_note)
          VALUES($1,$2,'needs_recheck',$3)`,
          [r.id, r.kind, editorialNote(plan)],
        );
      }
      for (const a of plan.candidate.aliases)
        await client.query(
          'INSERT INTO polymatik.resource_aliases(alias_id,content_id,reason) VALUES($1,$2,$3)',
          [a.alias_id, a.content_id, aliasReason],
        );
      await inspectCandidateInventory(client, plan, 'draft');
      step = 'publication';
      await client.query(
        "UPDATE polymatik.content_items SET visibility='public',quality_status='reviewed',coverless_approved=true WHERE id=ANY($1::text[])",
        [plan.candidate.new_entries.map((r) => r.id)],
      );
    }
    step = 'preservation';
    await inspectCandidateInventory(client, plan);
    assert.deepEqual(
      await candidateProtectedState(client, plan),
      before,
      'CANDIDATE_ROLLOUT_PRESERVATION',
    );
    requireThat(
      (await ledger(client, plan)).every((m) => m.state === 'applied'),
      'CANDIDATE_ROLLOUT_LEDGER',
    );
    step = 'commit';
    commitState = 'unknown';
    await client.query('COMMIT');
    commitState = 'committed';
    return {
      commit_state: commitState,
      inserted: retry ? 0 : 95,
      plan_sha256: plan.plan_sha256,
    };
  } catch (error) {
    error.commitState = commitState;
    error.rolloutStep = step;
    // A failed COMMIT acknowledgement may already have committed. Never claim rollback.
    if (commitState === 'not_committed') {
      try {
        await client.query('ROLLBACK');
        error.rollback = 'confirmed';
      } catch {
        error.rollback = 'unconfirmed';
      }
    }
    throw error;
  }
}

/** Actual restricted login, real repositories and typed HTTP boundary; no network fetch. */
export async function verifyCandidatePublicApi(client, plan) {
  await verifyApplicationRole(client);
  await client.query('BEGIN READ ONLY');
  try {
    await client.query("SET LOCAL statement_timeout='10s'");
    const query = (sql, values) => client.query(sql, values);
    const api = createApi({
      catalogV2: postgresCatalogV2(query),
      catalog: postgresCatalog(query),
      log: () => {},
    });
    const http = createApiClient({
      baseUrl: 'https://candidate-verification.test',
      fetch: async (input, init) => api.fetch(new Request(input, init)),
    });
    async function pages(filters = {}) {
      const items = [];
      let cursor;
      do {
        const result = await http.catalogPage({
          ...filters,
          ...(cursor ? { cursor } : {}),
        });
        requireThat(result.data, 'CANDIDATE_ROLLOUT_PUBLIC_READ');
        items.push(...result.data.items);
        requireThat(items.length <= 149, 'CANDIDATE_ROLLOUT_PAGE_BUDGET');
        cursor = result.data.next_cursor;
      } while (cursor);
      return items;
    }
    const all = await pages();
    const expectedIds = [
      ...plan.prior.approved.map((r) => r.resource.id),
      ...plan.candidate.new_entries.map((r) => r.id),
    ];
    assert.deepEqual(
      all.map((r) => r.id),
      expectedIds,
      'CANDIDATE_ROLLOUT_PUBLIC_INVENTORY',
    );
    for (const r of plan.candidate.new_entries)
      assert.deepEqual(
        (await http.catalogResource(r.id)).data,
        r,
        'CANDIDATE_ROLLOUT_DETAIL',
      );
    for (const a of plan.candidate.aliases) {
      const result = await http.catalogResource(a.alias_id);
      if (a.held)
        requireThat(
          result.error?.error.code === 'not_found',
          'CANDIDATE_ROLLOUT_HELD_ALIAS',
        );
      else
        requireThat(
          result.data?.id === a.content_id,
          'CANDIDATE_ROLLOUT_ALIAS',
        );
    }
    for (const id of plan.prior.held)
      requireThat(
        (await http.catalogResource(id)).error?.error.code === 'not_found',
        'CANDIDATE_ROLLOUT_HELD_RESOURCE',
      );
    for (const subject of catalogSubjects)
      assert.deepEqual(
        (await pages({ subject })).map((r) => r.id),
        all
          .filter(
            (r) =>
              r.topic === subject || r.secondary_subjects.includes(subject),
          )
          .map((r) => r.id),
      );
    for (const kind of catalogKinds)
      assert.deepEqual(
        (await pages({ kind })).map((r) => r.id),
        all.filter((r) => r.kind === kind).map((r) => r.id),
      );
    const q = '%_';
    assert.deepEqual(
      (await pages({ q })).map((r) => r.id),
      all
        .filter((r) =>
          [r.title, r.source, r.publisher, r.description]
            .join(' ')
            .toLowerCase()
            .includes(q),
        )
        .map((r) => r.id),
    );
    assert.deepEqual(
      (await http.resources()).data?.items.map((r) => r.id),
      plan.prior.originalIds,
    );
    for (const table of evidenceTables) {
      await client.query('SAVEPOINT evidence_denial');
      await assert.rejects(
        client.query(`SELECT 1 FROM polymatik.${table} LIMIT 1`),
        (error) => error?.code === '42501',
      );
      await client.query('ROLLBACK TO SAVEPOINT evidence_denial');
      await client.query('RELEASE SAVEPOINT evidence_denial');
    }
    await client.query('COMMIT');
    return { public_resources: all.length, restricted_login_verified: true };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  }
}

const phases = [
  'plan',
  'child-inventory',
  'child-connect',
  'child-acceptance',
  'target-inventory',
  'target-connect',
  'preflight',
  'transaction',
  'postcommit',
  'preservation',
  'complete',
  'commit',
];
export function rolloutFailure(error, phase, commitState) {
  const code =
    [error?.code, error?.message].find(
      (v) =>
        typeof v === 'string' &&
        /^(?:CANDIDATE|MIGRATION|NEON|ACTIVATION|APPLICATION)_[A-Z0-9_]{1,80}$/.test(
          v,
        ),
    ) ?? 'CANDIDATE_ROLLOUT_FAILED';
  return {
    event: 'candidate_rollout_failure',
    code,
    phase: phases.includes(phase) ? phase : 'unknown',
    commit_state: ['not_committed', 'committed', 'unknown'].includes(
      error?.commitState,
    )
      ? error.commitState
      : commitState,
    rollback: error?.rollback === 'confirmed' ? 'confirmed' : 'not_confirmed',
    step: [
      'begin',
      'baseline',
      'migration-0007',
      'migration-0008',
      'migration-0009',
      'evidence-guard',
      'draft-import',
      'publication',
      'preservation',
      'commit',
    ].includes(error?.rolloutStep)
      ? error.rolloutStep
      : null,
    sqlstate:
      typeof error?.code === 'string' && /^[A-Z0-9]{5}$/.test(error.code)
        ? error.code
        : null,
  };
}

async function connectRolloutDatabase(connectionString) {
  const { Client } = createRequire(
    new URL('../apps/api/package.json', import.meta.url),
  )('pg');
  const client = new Client({
    connectionString,
    connectionTimeoutMillis: 10000,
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

async function protectedSnapshot(client, plan) {
  await client.query('BEGIN READ ONLY');
  try {
    await client.query("SET LOCAL statement_timeout='10s'");
    await client.query('SET LOCAL row_security=off');
    return await candidateProtectedState(client, plan);
  } finally {
    await client.query('ROLLBACK');
  }
}

/** Dependencies are trusted operator transports, never CLI arguments or env URLs. */
export async function runCandidateRollout(
  target,
  { resolve = activationConnections, connect = connectRolloutDatabase } = {},
) {
  requireThat(
    ['rehearsal', 'development'].includes(target),
    'CANDIDATE_ROLLOUT_TARGET',
  );
  const clients = [];
  let phase = 'plan',
    commitState = 'not_committed';
  try {
    const plan = await readCandidateRolloutPlan();
    async function connections(name) {
      const credentials = await resolve(name);
      const result = {};
      for (const role of ['neondb_owner', 'polymatik_app']) {
        const client = await connect(credentials[role]);
        clients.push(client);
        result[role] = client;
      }
      return result;
    }
    if (target === 'development') {
      phase = 'child-inventory';
      const child = await connections('rehearsal');
      phase = 'child-acceptance';
      await child.neondb_owner.query('BEGIN READ ONLY');
      try {
        await child.neondb_owner.query("SET LOCAL statement_timeout='10s'");
        await child.neondb_owner.query('SET LOCAL row_security=off');
        requireThat(
          (await ledger(child.neondb_owner, plan)).every(
            (r) => r.state === 'applied',
          ),
          'CANDIDATE_ROLLOUT_CHILD_REQUIRED',
        );
        await inspectCandidateInventory(child.neondb_owner, plan);
        await inspectEmptyEvidence(child.neondb_owner);
      } finally {
        await child.neondb_owner.query('ROLLBACK');
      }
      await verifyCandidatePublicApi(child.polymatik_app, plan);
    }
    phase = 'target-inventory';
    const targetClients = await connections(target);
    const { neondb_owner: owner, polymatik_app: app } = targetClients;
    phase = 'preflight';
    await verifyApplicationRole(app);
    phase = 'transaction';
    const result = await applyCandidateRollout(owner, plan);
    commitState = result.commit_state;
    phase = 'postcommit';
    const before = await protectedSnapshot(owner, plan);
    const publicResult = await verifyCandidatePublicApi(app, plan);
    await verifyExpandedIsolation(app, {
      approved: plan.candidate.new_entries.map((resource) => ({ resource })),
      originalIds: plan.prior.originalIds,
    });
    await verifySubjectCapacity(app);
    phase = 'preservation';
    assert.deepEqual(
      await protectedSnapshot(owner, plan),
      before,
      'CANDIDATE_ROLLOUT_PROBE_PRESERVATION',
    );
    await inspectCandidateInventory(owner, plan);
    await inspectEmptyEvidence(owner);
    phase = 'complete';
    return {
      ...result,
      ...publicResult,
      branch_id: activationTarget(target).branchId,
      aliases: 10,
      held_unchanged: 3,
      private_data_preserved: true,
      evidence_empty: true,
      reader_login_created: false,
      deployed: false,
    };
  } catch (error) {
    error.rolloutDiagnostic = rolloutFailure(error, phase, commitState);
    throw error;
  } finally {
    await Promise.allSettled(clients.map((c) => c.end()));
  }
}

if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  try {
    const [action, ...extra] = process.argv.slice(2);
    requireThat(extra.length === 0, 'CANDIDATE_ROLLOUT_USAGE');
    if (action === '--plan') {
      const plan = await readCandidateRolloutPlan();
      console.log(
        JSON.stringify({
          plan_sha256: plan.plan_sha256,
          package_sha256: plan.candidate.package_sha256,
          migrations: plan.registry
            .slice(6)
            .map(({ version, checksum }) => ({ version, checksum })),
          new_entries: 95,
          aliases: 10,
          expected_public: 149,
          database_inspected: false,
          changes_applied: false,
        }),
      );
    } else
      console.log(
        JSON.stringify(
          await runCandidateRollout(candidateRolloutTarget(action)),
        ),
      );
  } catch (error) {
    console.error(
      JSON.stringify(
        error.rolloutDiagnostic ??
          rolloutFailure(error, 'plan', 'not_committed'),
      ),
    );
    process.exitCode = 1;
  }
}
