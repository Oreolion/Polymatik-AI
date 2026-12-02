// Explicit rollback-only owner operation. No apply or automatic migration mode.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { readCandidatePlan } from './catalog-candidates.mjs';
import { activationConnections } from './catalog-activate.mjs';
import {
  loadProductMigrations,
  planProductMigrations,
} from './product-migrations.mjs';
import { readActivationPlan } from './catalog-activation.mjs';
import { postgresCatalogV2 } from '../apps/api/src/catalog-v2.ts';

const privateTables = [
  'users',
  'saved_items',
  'user_interests',
  'feed_batches',
  'feed_batch_items',
  'feed_dismissals',
];
export async function candidateFingerprint(client) {
  const snapshots = {};
  for (const table of [
    ...privateTables,
    'content_items',
    'catalog_editorial',
    'resource_covers',
    'resource_aliases',
  ]) {
    const row = (
      await client.query(`SELECT count(*)::integer AS count,
      encode(sha256(convert_to(coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text)::text,'[]'),'UTF8')),'hex') AS digest
      FROM (SELECT * FROM polymatik.${table} ORDER BY to_jsonb(${table})::text LIMIT 1001) t`)
    ).rows[0];
    assert.ok(
      Number.isInteger(row?.count) &&
        row.count <= 1000 &&
        /^[a-f0-9]{64}$/.test(row.digest),
      'CANDIDATE_SNAPSHOT_BUDGET',
    );
    snapshots[table] = row;
  }
  return snapshots;
}

/** Caller supplies only the separately verified isolated child connection.
 * Every insert/DDL/publication probe rolls back, including on validation failure.
 */
export async function rehearseCandidates(client, plan) {
  const registry = await loadProductMigrations();
  const prior = await readActivationPlan();
  await client.query('BEGIN');
  try {
    await client.query("SET LOCAL lock_timeout='5s'");
    await client.query("SET LOCAL statement_timeout='20s'");
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtext('polymatik.catalog.migrations'))",
    );
    assert.deepEqual(
      (
        await client.query(
          'SELECT current_database() AS database,current_user AS role',
        )
      ).rows,
      [{ database: 'neondb', role: 'neondb_owner' }],
    );
    const ledger = (
      await client.query(
        'SELECT version,checksum FROM polymatik.schema_migrations ORDER BY version',
      )
    ).rows;
    const migrations = planProductMigrations(registry, ledger);
    assert.ok(
      migrations.slice(0, 6).every((m) => m.state === 'applied'),
      'CANDIDATE_BASELINE_REQUIRED',
    );
    assert.ok(
      migrations[8].state === 'pending',
      'CANDIDATE_REHEARSAL_ALREADY_MIGRATED',
    );
    await client.query('SET LOCAL row_security=off');
    await client.query(
      `LOCK TABLE ${[...privateTables, 'content_items', 'catalog_editorial', 'resource_covers', 'resource_aliases'].map((t) => `polymatik.${t}`).join(',')} IN SHARE ROW EXCLUSIVE MODE`,
    );
    const before = await candidateFingerprint(client);
    const existing = (
      await client.query(
        'SELECT id,title,source,publisher,kind,topic,canonical_url,description,note,sort_order,secondary_subjects,visibility,quality_status,license_status,cover_version FROM polymatik.content_items ORDER BY sort_order,id',
      )
    ).rows;
    assert.equal(existing.length, 60, 'CANDIDATE_EXISTING_INVENTORY_CHANGED');
    for (const row of existing) {
      const expected = prior.content.find((r) => r.id === row.id);
      assert.ok(expected);
      for (const key of Object.keys(row).filter(
        (k) => !['visibility', 'quality_status', 'cover_version'].includes(k),
      ))
        assert.deepEqual(
          row[key],
          expected[key],
          'CANDIDATE_EXISTING_METADATA_CHANGED',
        );
      const held = prior.held.includes(row.id);
      assert.equal(
        row.visibility,
        held ? 'hidden' : 'public',
        'CANDIDATE_EXISTING_PUBLICATION_CHANGED',
      );
      assert.equal(row.quality_status, held ? 'draft' : 'reviewed');
    }
    // Only 0009 is tested temporarily. Never commit or register a ledger gap,
    // and never implicitly execute the separate pending 0007/0008 work.
    await client.query(registry[8].sql);
    const start = Math.max(...existing.map((r) => r.sort_order)) + 1;
    for (const [index, r] of plan.new_entries.entries()) {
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
        [
          r.id,
          r.kind,
          `Owner-supplied link metadata; package ${plan.package_sha256}. Full-text rights and playback not verified.`,
        ],
      );
    }
    for (const a of plan.aliases)
      await client.query(
        'INSERT INTO polymatik.resource_aliases(alias_id,content_id,reason) VALUES($1,$2,$3)',
        [
          a.alias_id,
          a.content_id,
          'Exact source URL match in owner candidate collection; historical identity retained.',
        ],
      );
    assert.equal(
      (
        await client.query(
          "SELECT count(*)::integer AS count FROM polymatik.content_items WHERE visibility='public'",
        )
      ).rows[0].count,
      54,
      'CANDIDATE_DRAFT_LEAK',
    );
    await client.query(
      "UPDATE polymatik.content_items SET visibility='public',quality_status='reviewed',coverless_approved=true WHERE id=ANY($1::text[])",
      [plan.new_entries.map((r) => r.id)],
    );
    const catalog = postgresCatalogV2((sql, values) =>
      client.query(sql, values),
    );
    for (const r of plan.new_entries)
      assert.deepEqual(await catalog.get(r.id), r);
    for (const a of plan.aliases)
      assert.equal(
        (await catalog.get(a.alias_id))?.id,
        a.held ? undefined : a.content_id,
      );
    assert.equal(
      (
        await client.query(
          "SELECT count(*)::integer AS count FROM polymatik.content_items WHERE visibility='public' AND quality_status='reviewed'",
        )
      ).rows[0].count,
      plan.expected_public_count,
    );
    const after = await candidateFingerprint(client);
    for (const table of [...privateTables, 'resource_covers'])
      assert.deepEqual(
        after[table],
        before[table],
        'CANDIDATE_PRESERVATION_FAILED',
      );
    return {
      new_entries: plan.new_entries.length,
      aliases: plan.aliases.length,
      public_resources: plan.expected_public_count,
      held_unchanged: plan.held_overlap_ids.length,
      migration_committed: false,
      catalog_imported: false,
      restricted_login_verified: false,
    };
  } finally {
    await client.query('ROLLBACK');
  }
}

if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  if (process.argv.slice(2).join(' ') !== '--rehearse') {
    console.error('Use --rehearse. No persistent apply mode exists.');
    process.exitCode = 1;
  } else {
    const clients = [];
    try {
      const credentials = await activationConnections('rehearsal');
      const { Client } = createRequire(
        new URL('../apps/api/package.json', import.meta.url),
      )('pg');
      const client = new Client({
        connectionString: credentials.neondb_owner,
        connectionTimeoutMillis: 10000,
      });
      clients.push(client);
      await client.connect();
      const before = await candidateFingerprint(client);
      const result = await rehearseCandidates(
        client,
        await readCandidatePlan(),
      );
      assert.deepEqual(
        await candidateFingerprint(client),
        before,
        'CANDIDATE_ROLLBACK_CHANGED',
      );
      console.log(
        JSON.stringify({
          ...result,
          branch_id: 'br-muddy-bar-zayn69jl',
          rollback_verified: true,
          source_unchanged: true,
        }),
      );
    } catch {
      console.error(
        'Candidate rehearsal failed. No persistent apply mode; no credentials or SQL rows printed. Inspect docs/58 before retrying.',
      );
      process.exitCode = 1;
    } finally {
      await Promise.allSettled(clients.map((c) => c.end()));
    }
  }
}
