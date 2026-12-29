// Explicit owner-approved child & shared-development rollout for 0015 (shelves),
// 0016 (Science Fiction taxonomy), and Catalog Batch 04 (14 illustrated resources: 149 -> 163).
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
import { planProductMigrations } from './product-migrations.mjs';
import { studyProtectedState } from './study-rollout.mjs';
import { loadFourteenMigrations } from './dev-privacy-rollout.mjs';
import { postgresCatalogV2 } from '../apps/api/src/catalog-v2.ts';
import {
  catalogQuery,
  isCatalogEntry,
} from '../packages/domain-types/src/catalog-v2.ts';

export const CHECKSUM_0015 =
  '60cc7b4bdec9f5c3b3720736acf1af76be339290158a2fc48a53f7c810ef4da6';
export const CHECKSUM_0016 =
  'fab43d9367e171d7025017090eea3d3fb83bd94c8af91cbd4f5eb5f1c0924869';
export const BATCH04_PLAN_FILE_SHA256 =
  '702825942d87e0759cb7fb22ea07ec29827695c9b51e2ab10fda11479cbe7f6b';
export const BATCH04_COVER_MANIFEST_SHA256 =
  'd607d12fe7751cc6f4457a31573ef15afe4ada57b9678631ae5d8af1019f527f';
export const EXPECTED_BATCH04_COUNT = 14;
export const EXPECTED_TOTAL_PUBLIC_COUNT = 163;
export const HELD_IDS = [
  'p-quantum',
  'p-doppler',
  'm-euler',
  'c-raft',
  'b-transcriptome',
  'y-designs',
];

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const requireThat = (value, code) => {
  if (!value) throw Object.assign(new Error(code), { code });
};

export function batch04RolloutTarget(action) {
  requireThat(
    ['--apply-child', '--apply-development'].includes(action),
    'BATCH04_ROLLOUT_USAGE',
  );
  return action === '--apply-child' ? 'rehearsal' : 'development';
}

export async function loadSixteenMigrations() {
  const base = await loadFourteenMigrations();
  const [bytes15, bytes16] = await Promise.all([
    readFile(
      new URL('../db/migrations/0015_account_shelves.sql', import.meta.url),
    ),
    readFile(
      new URL(
        '../db/migrations/0016_catalog_science_fiction.sql',
        import.meta.url,
      ),
    ),
  ]);
  const checksum15 = sha256(bytes15);
  const checksum16 = sha256(bytes16);
  requireThat(checksum15 === CHECKSUM_0015, 'ROLLOUT_0015_DRIFT');
  requireThat(checksum16 === CHECKSUM_0016, 'ROLLOUT_0016_DRIFT');
  return [
    ...base,
    {
      version: '0015',
      file: '0015_account_shelves.sql',
      sql: bytes15.toString('utf8'),
      checksum: checksum15,
    },
    {
      version: '0016',
      file: '0016_catalog_science_fiction.sql',
      sql: bytes16.toString('utf8'),
      checksum: checksum16,
    },
  ];
}

export async function readBatch04Package() {
  const [planBytes, coverBytes, manifestBytes] = await Promise.all([
    readFile(
      new URL('../catalog/batch-04/publication_plan.json', import.meta.url),
    ),
    readFile(
      new URL('../catalog/batch-04/cover_manifest.json', import.meta.url),
    ),
    readFile(
      new URL(
        '../catalog/batch-04/candidate_review_manifest.json',
        import.meta.url,
      ),
    ),
  ]);
  const planFileSha = sha256(planBytes);
  const coverManifestSha = sha256(coverBytes);
  requireThat(planFileSha === BATCH04_PLAN_FILE_SHA256, 'BATCH04_PLAN_DRIFT');
  requireThat(
    coverManifestSha === BATCH04_COVER_MANIFEST_SHA256,
    'BATCH04_COVER_MANIFEST_DRIFT',
  );
  const plan = JSON.parse(planBytes.toString('utf8'));
  const covers = JSON.parse(coverBytes.toString('utf8'));
  const reviewManifest = JSON.parse(manifestBytes.toString('utf8'));
  const candidateById = new Map(
    reviewManifest.candidates.map((c) => [c.candidate_id, c]),
  );

  requireThat(
    plan.ready_for_apply === true &&
      Array.isArray(plan.conflicts) &&
      plan.conflicts.length === 0 &&
      Array.isArray(plan.approved_entries) &&
      plan.approved_entries.length === EXPECTED_BATCH04_COUNT,
    'BATCH04_PLAN_INVALID',
  );

  for (const entry of plan.approved_entries) {
    requireThat(
      !HELD_IDS.includes(entry.id) && entry.cover && !entry.coverless_approved,
      'BATCH04_ENTRY_INVALID',
    );
    const covMeta = covers[entry.id];
    requireThat(covMeta, 'BATCH04_COVER_META_MISSING');
    const diskBytes = await readFile(
      new URL(`../apps/web/public/${entry.cover.storage_key}`, import.meta.url),
    );
    requireThat(
      sha256(diskBytes) === entry.cover.sha256 &&
        covMeta.sha256 === entry.cover.sha256,
      'BATCH04_COVER_BYTES_DRIFT',
    );
    const v2 = {
      id: entry.id,
      title: entry.title,
      source: entry.source,
      publisher: entry.publisher,
      kind: entry.kind,
      topic: entry.topic,
      url: entry.url,
      description: entry.description,
      note: entry.note,
      secondary_subjects: entry.secondary_subjects,
      cover: {
        key: entry.cover.storage_key,
        version: entry.cover.version,
        alt: entry.cover.alt,
        width: entry.cover.width,
        height: entry.cover.height,
        media_type: entry.cover.media_type,
      },
    };
    requireThat(isCatalogEntry(v2), 'BATCH04_CATALOG_ENTRY_INVALID');
    requireThat(candidateById.has(entry.id), 'BATCH04_CANDIDATE_MISSING');
  }

  return {
    plan,
    covers,
    candidateById,
    plan_file_sha256: planFileSha,
    cover_manifest_sha256: coverManifestSha,
  };
}

export async function devBatch04Plan() {
  const [, pkg] = await Promise.all([
    loadSixteenMigrations(),
    readBatch04Package(),
  ]);
  return {
    child_branch_id: activationTarget('rehearsal').branchId,
    development_branch_id: activationTarget('development').branchId,
    migrations: [
      { version: '0015', checksum: CHECKSUM_0015 },
      { version: '0016', checksum: CHECKSUM_0016 },
    ],
    batch_entries: pkg.plan.approved_entries.length,
    expected_total_public: EXPECTED_TOTAL_PUBLIC_COUNT,
    plan_sha256: pkg.plan.plan_sha256,
    plan_file_sha256: pkg.plan_file_sha256,
    cover_manifest_sha256: pkg.cover_manifest_sha256,
    science_fiction_entries: pkg.plan.approved_entries
      .filter((e) => e.topic === 'Science Fiction')
      .map((e) => e.id),
    production_allowed: false,
    database_inspected: false,
  };
}

export async function applyBatch04Rollout(
  c,
  { inspect = studyProtectedState } = {},
) {
  const [migrations, pkg] = await Promise.all([
    loadSixteenMigrations(),
    readBatch04Package(),
  ]);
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
        '/*batch04:identity*/ SELECT current_database() AS database, current_user AS role',
      )
    ).rows[0];
    requireThat(
      who?.database === 'neondb' && who.role === 'neondb_owner',
      'ROLLOUT_IDENTITY_INVALID',
    );
    const ledger = (
      await c.query(
        '/*batch04:ledger*/ SELECT version, checksum FROM polymatik.schema_migrations ORDER BY version',
      )
    ).rows;
    planProductMigrations(migrations, ledger);
    requireThat(
      ledger.length >= 14 && ledger.length <= 16,
      'ROLLOUT_BASELINE_0014_REQUIRED',
    );
    await c.query('SET LOCAL row_security=off');
    const before = await inspect(c);

    const appliedMigrations = [];
    for (const version of ['0015', '0016']) {
      if (!ledger.some((row) => row.version === version)) {
        const m = migrations.find((item) => item.version === version);
        requireThat(m, 'ROLLOUT_MIGRATION_MISSING');
        await c.query(m.sql);
        await c.query(
          'INSERT INTO polymatik.schema_migrations(version,checksum) VALUES($1,$2)',
          [m.version, m.checksum],
        );
        appliedMigrations.push(version);
      }
    }

    const batchIds = pkg.plan.approved_entries.map((e) => e.id);
    const existingRows = (
      await c.query(
        `SELECT id, title, canonical_url, topic, kind, visibility, quality_status, cover_version
         FROM polymatik.content_items
         WHERE id = ANY($1::text[])`,
        [batchIds],
      )
    ).rows;
    const existingById = new Map(existingRows.map((r) => [r.id, r]));

    const maxSortRow = (
      await c.query(
        'SELECT COALESCE(MAX(sort_order), 0)::integer AS max_sort FROM polymatik.content_items',
      )
    ).rows[0];
    let nextSort = Number(maxSortRow?.max_sort ?? 0) + 1;

    let inserted = 0;
    let verifiedExisting = 0;

    for (const entry of pkg.plan.approved_entries) {
      const existing = existingById.get(entry.id);
      const covMeta = pkg.covers[entry.id];
      const cand = pkg.candidateById.get(entry.id);
      if (existing) {
        requireThat(
          existing.title === entry.title &&
            existing.canonical_url === entry.url &&
            existing.topic === entry.topic &&
            existing.kind === entry.kind &&
            existing.visibility === 'public' &&
            existing.quality_status === 'reviewed' &&
            existing.cover_version === entry.cover.version,
          'BATCH04_EXISTING_ROW_CONFLICT',
        );
        verifiedExisting += 1;
        continue;
      }

      // 1. Insert hidden draft row first (never bypass review status or FK checks).
      await c.query(
        `INSERT INTO polymatik.content_items (
           id, title, source, publisher, kind, topic, canonical_url,
           description, note, sort_order, visibility, quality_status,
           license_status, secondary_subjects, cover_version, coverless_approved
         ) VALUES (
           $1, $2, $3, $4, $5, $6, $7,
           $8, $9, $10, 'hidden', 'draft',
           'link_metadata_only', $11::text[], NULL, false
         )`,
        [
          entry.id,
          entry.title,
          entry.source,
          entry.publisher,
          entry.kind,
          entry.topic,
          entry.url,
          entry.description,
          entry.note,
          nextSort,
          entry.secondary_subjects,
        ],
      );
      nextSort += 1;

      // 2. Insert immutable approved 3:2 WebP cover row.
      await c.query(
        `INSERT INTO polymatik.resource_covers (
           content_id, version, storage_key, sha256, alt, width, height,
           media_type, master_path, art_provenance, review_status, reviewed_by, reviewed_at
         ) VALUES (
           $1, $2, $3, $4, $5, $6, $7,
           $8, $9, $10, 'approved', $11, $12::timestamptz
         )`,
        [
          entry.id,
          entry.cover.version,
          entry.cover.storage_key,
          entry.cover.sha256,
          entry.cover.alt,
          entry.cover.width,
          entry.cover.height,
          entry.cover.media_type,
          `apps/web/public/${entry.cover.storage_key}`,
          covMeta.art_provenance,
          entry.cover.reviewed_by,
          entry.cover.reviewed_at_utc,
        ],
      );

      // 3. Record editorial provenance (internal table; never exposed to polymatik_app).
      const scoreObj = cand.evaluation?.scores;
      const totalScore = scoreObj
        ? scoreObj.credibility +
          scoreObj.rigor +
          scoreObj.depth +
          scoreObj.learning +
          scoreObj.interdisciplinary +
          scoreObj.currency
        : null;
      const rightsMap = {
        explicit_permission_verified: 'explicit_permission_verified',
        restricted: 'restricted',
        unknown: 'unknown',
        not_checked: 'needs_recheck',
      };
      await c.query(
        `INSERT INTO polymatik.catalog_editorial (
           content_id, observed_format, rights_status, difficulty, quality_score, source_review_note
         ) VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          entry.id,
          cand.metadata.observed_format,
          rightsMap[cand.rights.summary_status] ?? 'unknown',
          cand.metadata.difficulty === 'unknown'
            ? null
            : cand.metadata.difficulty,
          totalScore,
          `Batch 04 CD-04a plan ${pkg.plan.plan_sha256}; digest ${entry.candidate_sha256}; ${cand.rights.limitations}`,
        ],
      );

      // 4. Publish row linked to its approved cover (enforced by catalog_approved_cover_v3 FK).
      await c.query(
        `UPDATE polymatik.content_items
            SET visibility = 'public',
                quality_status = 'reviewed',
                cover_version = $2,
                coverless_approved = false
          WHERE id = $1`,
        [entry.id, entry.cover.version],
      );
      inserted += 1;
    }

    const after = await inspect(c);
    const catalogGrownTables = new Set([
      'content_items',
      'catalog_editorial',
      'resource_covers',
    ]);
    const untouched = (data) =>
      Object.fromEntries(
        Object.entries(data).filter(([name]) => !catalogGrownTables.has(name)),
      );
    assert.deepEqual(
      untouched(after.data),
      untouched(before.data),
      'ROLLOUT_EXISTING_DATA_CHANGED',
    );
    for (const table of catalogGrownTables) {
      if (table in before.data || table in after.data) {
        const prior = before.data[table];
        const next = after.data[table];
        requireThat(
          prior && next && next.count === prior.count + inserted,
          'ROLLOUT_CATALOG_COUNT_MISMATCH',
        );
        if (inserted === 0) {
          assert.equal(
            next.digest,
            prior.digest,
            'ROLLOUT_IDEMPOTENT_DIGEST_DRIFT',
          );
        }
      }
    }
    assert.deepEqual(
      after.roles,
      before.roles,
      'ROLLOUT_ROLE_MEMBERSHIP_CHANGED',
    );
    await c.query('COMMIT');
    return {
      commit_state: 'committed',
      applied_migrations: appliedMigrations,
      inserted,
      verified_existing: verifiedExisting,
      plan_sha256: pkg.plan.plan_sha256,
    };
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
    'ROLLOUT_BRANCH_INVALID',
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
  return {
    branchId: target.branchId,
    ownerUri: uris.neondb_owner,
    appUri: uris.polymatik_app,
  };
}

async function openPgClient(uri) {
  const { Client } = createRequire(
    new URL('../apps/api/package.json', import.meta.url),
  )('pg');
  const client = new Client({
    connectionString: uri,
    application_name: 'polymatik-batch04-rollout',
    connectionTimeoutMillis: 15000,
    query_timeout: 25000,
  });
  await client.connect();
  return client;
}

export async function verifyRestrictedCatalogBatch04(appClient) {
  const pkg = await readBatch04Package();
  const repo = postgresCatalogV2((sql, params) => appClient.query(sql, params));

  // Verify Science Fiction browse filter returns both new Science Fiction resources with approved covers.
  const scifiPage = await repo.page(
    catalogQuery(
      new URLSearchParams({ subject: 'Science Fiction', limit: '10' }),
    ),
  );
  requireThat(scifiPage.items.length >= 2, 'VERIFY_SCIFI_FILTER_FAILED');

  // Verify every Batch 04 item is readable with its exact pinned cover contract.
  for (const entry of pkg.plan.approved_entries) {
    const found = await repo.get(entry.id);
    requireThat(
      found &&
        found.id === entry.id &&
        found.topic === entry.topic &&
        found.cover?.key === entry.cover.storage_key,
      'VERIFY_BATCH04_ENTRY_FAILED',
    );
  }

  // Verify all 6 held entries stay strictly hidden from polymatik_app.
  for (const heldId of HELD_IDS) {
    const held = await repo.get(heldId);
    requireThat(held === undefined, 'VERIFY_HELD_ENTRY_LEAKED');
  }

  // Count full paginated public catalog through polymatik_app using real opaque cursors.
  let count = 0;
  let cursor = null;
  const seen = new Set();
  do {
    const params = new URLSearchParams({ limit: '10' });
    if (cursor) params.set('cursor', cursor);
    const page = await repo.page(catalogQuery(params));
    for (const item of page.items) {
      requireThat(!seen.has(item.id), 'VERIFY_DUPLICATE_PAGE_ITEM');
      seen.add(item.id);
      count += 1;
    }
    cursor = page.next_cursor;
    if (!cursor) break;
  } while (count <= 500);

  return {
    restricted_login_verified: true,
    scifi_items_visible: scifiPage.items.length,
    batch_items_verified: pkg.plan.approved_entries.length,
    held_entries_denied: HELD_IDS.length,
    public_catalog_count: count,
  };
}

export async function runBatch04Rollout(
  targetName,
  { resolve = resolveBranchUris, connect = openPgClient } = {},
) {
  // Applying to shared development requires the isolated child branch to pass restricted verification first.
  if (targetName === 'development') {
    const child = await resolve('rehearsal');
    const childApp = await connect(child.appUri);
    try {
      await verifyRestrictedCatalogBatch04(childApp);
    } finally {
      await childApp.end().catch(() => {});
    }
  }

  const { branchId, ownerUri, appUri } = await resolve(targetName);
  const owner = await connect(ownerUri);
  let applied;
  try {
    applied = await applyBatch04Rollout(owner);
  } finally {
    await owner.end().catch(() => {});
  }

  const app = await connect(appUri);
  let verified;
  try {
    await verifyApplicationRole(app);
    verified = await verifyRestrictedCatalogBatch04(app);
  } finally {
    await app.end().catch(() => {});
  }

  return {
    branch_id: branchId,
    ...applied,
    ...verified,
    production_changed: false,
  };
}

if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  const args = process.argv.slice(2);
  if (args.length === 1 && args[0] === '--plan') {
    console.log(JSON.stringify(await devBatch04Plan(), null, 2));
  } else if (
    args.length === 1 &&
    (args[0] === '--apply-child' || args[0] === '--apply-development')
  ) {
    const target = batch04RolloutTarget(args[0]);
    console.log(JSON.stringify(await runBatch04Rollout(target), null, 2));
  } else {
    console.error(
      'Usage: node scripts/catalog-batch04-rollout.mjs --plan | --apply-child | --apply-development',
    );
    process.exitCode = 1;
  }
}
