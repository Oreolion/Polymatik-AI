import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  catalogSubjects,
  isCatalogEntry,
  subjectBrowseOrder,
} from '../../packages/domain-types/src/catalog-v2.ts';

const REPO_ROOT = new URL('../../', import.meta.url);

test('Science Fiction is registered in catalogSubjects, subjectBrowseOrder, and 0016_catalog_science_fiction.sql', () => {
  assert.equal(catalogSubjects.includes('Science Fiction'), true);
  assert.equal(subjectBrowseOrder.includes('Science Fiction'), true);
  const sql = readFileSync(
    new URL('db/migrations/0016_catalog_science_fiction.sql', REPO_ROOT),
    'utf8',
  );
  assert.match(sql, /ADD CONSTRAINT catalog_topic_v16 CHECK/i);
  assert.match(sql, /ADD CONSTRAINT catalog_secondary_v16 CHECK/i);
  assert.match(sql, /'Science Fiction'/);
  assert.doesNotMatch(sql, /\bDROP TABLE\s+polymatik\./i);
});

test('Batch 04 CD-04a publication plan is conflict-free, passes v2 CatalogEntry contracts, and pins every 3:2 WebP cover SHA-256', () => {
  const plan = JSON.parse(
    readFileSync(
      new URL('catalog/batch-04/publication_plan.json', REPO_ROOT),
      'utf8',
    ),
  );
  const coverManifest = JSON.parse(
    readFileSync(
      new URL('catalog/batch-04/cover_manifest.json', REPO_ROOT),
      'utf8',
    ),
  );
  const staging = JSON.parse(
    readFileSync(new URL('assets/catalog_staging.json', REPO_ROOT), 'utf8'),
  ).items;
  const candidates = JSON.parse(
    readFileSync(new URL('catalog/catalog_candidates.json', REPO_ROOT), 'utf8'),
  );

  assert.equal(plan.ready_for_apply, true);
  assert.deepEqual(plan.conflicts, []);
  assert.equal(plan.approved_entries.length, 14);

  const existingIds = new Set([
    ...staging.map((/** @type {{id:string}} */ r) => r.id),
    ...candidates.map((/** @type {{id:string}} */ r) => r.id),
  ]);
  const existingUrls = new Set([
    ...staging.map((/** @type {{url:string}} */ r) => r.url),
    ...candidates.map((/** @type {{url:string}} */ r) => r.url),
  ]);

  let sourceOpenCount = 0;
  let bespokeCount = 0;
  let scifiCount = 0;
  const subjects = new Set();
  const kinds = new Set();

  for (const entry of plan.approved_entries) {
    assert.equal(existingIds.has(entry.id), false, `Duplicate ID: ${entry.id}`);
    assert.equal(
      existingUrls.has(entry.url),
      false,
      `Duplicate URL: ${entry.url}`,
    );
    assert.ok(entry.cover, `Expected verified cover for ${entry.id}`);
    assert.equal(entry.coverless_approved, false);

    // Validate exact CatalogEntry wire contract.
    const v2Entry = {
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
    assert.equal(
      isCatalogEntry(v2Entry),
      true,
      `Invalid CatalogEntry contract for ${entry.id}`,
    );

    // Verify on-disk WebP bytes and SHA-256 match both plan and cover manifest.
    const diskBytes = readFileSync(
      new URL(`apps/web/public/${entry.cover.storage_key}`, REPO_ROOT),
    );
    assert.equal(
      diskBytes.subarray(0, 4).toString('ascii'),
      'RIFF',
      `Expected RIFF WebP header for ${entry.id}`,
    );
    assert.equal(
      diskBytes.subarray(8, 12).toString('ascii'),
      'WEBP',
      `Expected WEBP marker for ${entry.id}`,
    );
    const actualSha = createHash('sha256').update(diskBytes).digest('hex');
    assert.equal(actualSha, entry.cover.sha256);
    assert.equal(actualSha, coverManifest[entry.id].sha256);

    if (coverManifest[entry.id].origin === 'source_open_license') {
      sourceOpenCount += 1;
    } else if (coverManifest[entry.id].origin === 'bespoke_editorial') {
      bespokeCount += 1;
    }
    if (entry.topic === 'Science Fiction') scifiCount += 1;
    subjects.add(entry.topic);
    kinds.add(entry.kind);
  }

  assert.equal(
    sourceOpenCount,
    9,
    'Expected 9 open-license source/museum covers',
  );
  assert.equal(bespokeCount, 5, 'Expected 5 varied bespoke editorial covers');
  assert.equal(scifiCount, 2, 'Expected 2 Science Fiction entries');
  assert.ok(
    subjects.size >= 11,
    `Expected >= 11 subjects, got ${subjects.size}`,
  );
  assert.ok(kinds.size >= 6, `Expected >= 6 kinds, got ${kinds.size}`);
});
