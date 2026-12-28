import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { postgresFeedCandidates } from '../../apps/api/src/catalog-v2.ts';
import { rankFeed, feedPage } from '../../apps/api/src/feed.ts';
import {
  catalogKinds,
  catalogSubjects,
  persistedSubjects,
} from '../../packages/domain-types/src/catalog-v2.ts';
import { feedInput } from '../../packages/domain-types/src/feed.ts';

/**
 * @typedef {import('../../packages/domain-types/src/catalog-v2.ts').CatalogEntry} CatalogEntry
 * @typedef {import('../../packages/domain-types/src/catalog-v2.ts').CatalogKind} CatalogKind
 * @typedef {import('../../packages/domain-types/src/catalog-v2.ts').CatalogSubject} CatalogSubject
 * @typedef {import('../../packages/domain-types/src/feed.ts').FeedItem} FeedItem
 * @typedef {{
 *   id: string;
 *   subjects: CatalogSubject[];
 *   subject?: CatalogSubject;
 *   kind?: CatalogKind;
 *   q?: string;
 * }} EvalProfile
 */

const PUBLISHERS = Object.freeze([
  'Synthetic OpenStax Press',
  'Synthetic MIT OCW Press',
  'Synthetic Yale Courses',
  'Synthetic Stanford Reference',
  'Synthetic Independent Lab',
  'Synthetic University Monograph',
  'Synthetic Public Archive',
  'Synthetic Civic Institute',
]);

/**
 * Build a deterministic synthetic catalog of exact size across all catalog subjects and 7 kinds.
 * Never published; mimics publisher skew, secondary bridges (including Engineering->Mathematics/Physics),
 * and mixed covered/coverless entries.
 *
 * @param {number} size
 * @returns {CatalogEntry[]}
 */
export function buildSyntheticCatalog(size) {
  /** @type {CatalogEntry[]} */
  const items = [];
  for (let i = 0; i < size; i += 1) {
    const topic = catalogSubjects[i % catalogSubjects.length];
    if (!topic) continue;
    const kind = catalogKinds[i % catalogKinds.length] ?? 'Article';
    // Realistic publisher skew (~50% from first 2 publishers) decoupled from catalogSubjects.length multiples of 4.
    const skewSlot = i + Math.floor(i / catalogSubjects.length);
    const pubIndex =
      skewSlot % 4 === 0
        ? 0
        : skewSlot % 4 === 1
          ? 1
          : 2 + (skewSlot % (PUBLISHERS.length - 2));
    const publisher = PUBLISHERS[pubIndex] ?? 'Synthetic Archive';
    const id = `syn-${String(i).padStart(5, '0')}`;

    /** @type {CatalogSubject[]} */
    const secondary = [];
    if (topic === 'Engineering') {
      secondary.push(i % 2 === 0 ? 'Mathematics' : 'Physics');
    } else if (i % 3 === 0) {
      const next = catalogSubjects[(i + 1) % persistedSubjects.length];
      if (next && next !== topic) secondary.push(next);
    }
    const canonicalSecondary = catalogSubjects.filter((s) =>
      secondary.includes(s),
    );

    const hasCover = i < 54;
    items.push({
      id,
      title: `Synthetic ${topic} ${kind} Resource ${i}`,
      source: `Synthetic Collection ${i % 25}`,
      publisher,
      kind,
      topic,
      url: `https://example.org/eval/${id}`,
      description: `Synthetic offline evaluation entry ${i} covering ${topic} in ${kind} format; never published or fetched from any provider.`,
      note: 'Synthetic CD-07 evaluation fixture',
      secondary_subjects: canonicalSecondary,
      cover: hasCover
        ? {
            key: `resource-covers/${id}/cover-v1.webp`,
            version: 1,
            alt: `Synthetic cover placeholder for ${id}.`,
            width: 1200,
            height: 800,
            media_type: 'image/webp',
          }
        : null,
    });
  }
  return items;
}

/**
 * Deterministic in-memory SQL adapter implementing the exact query semantics of
 * `postgresFeedCandidates()` (primary-subject round-robin ROW_NUMBER, filters, LIMIT 101).
 *
 * @param {readonly CatalogEntry[]} catalog
 * @param {ReadonlySet<string>} [withdrawnIds]
 */
function createInMemoryFeedCandidateLoader(catalog, withdrawnIds = new Set()) {
  /** @type {import('../../apps/api/src/catalog.ts').CatalogQuery} */
  const query = async (_sql, params = []) => {
    const subject = /** @type {CatalogSubject | null} */ (params[0] ?? null);
    const kind = /** @type {CatalogKind | null} */ (params[1] ?? null);
    const pattern = /** @type {string | null} */ (params[2] ?? null);
    const limit = Number(params[3] ?? 101);
    const needle = pattern
      ? pattern
          .slice(1, -1)
          .replace(/\\([%_\\])/g, '$1')
          .toLowerCase()
      : null;

    /** @type {Map<string, number>} */
    const subjectCounters = new Map();
    /** @type {Array<Record<string, unknown>>} */
    const eligible = [];

    for (let sortOrder = 0; sortOrder < catalog.length; sortOrder += 1) {
      const item = catalog[sortOrder];
      if (!item || withdrawnIds.has(item.id)) continue;
      if (
        subject &&
        item.topic !== subject &&
        !item.secondary_subjects.includes(subject)
      )
        continue;
      if (kind && item.kind !== kind) continue;
      if (
        needle &&
        ![item.title, item.source, item.publisher, item.description]
          .join(' ')
          .toLowerCase()
          .includes(needle)
      )
        continue;
      const pos = (subjectCounters.get(item.topic) ?? 0) + 1;
      subjectCounters.set(item.topic, pos);
      eligible.push({
        ...item,
        sort_order: sortOrder,
        subject_position: pos,
      });
    }

    eligible.sort(
      (a, b) =>
        Number(a.subject_position) - Number(b.subject_position) ||
        Number(a.sort_order) - Number(b.sort_order) ||
        String(a.id).localeCompare(String(b.id)),
    );
    return { rows: eligible.slice(0, limit) };
  };
  return postgresFeedCandidates(query);
}

/** @param {number[]} values */
const mean = (values) =>
  values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0;

/** @param {number} n */
const round4 = (n) => Number(n.toFixed(4));

/**
 * Relevance label: primary match = 2, secondary match = 1, unmatched = 0.
 *
 * @param {CatalogEntry} item
 * @param {readonly CatalogSubject[]} subjects
 * @returns {number}
 */
function relevanceGrade(item, subjects) {
  if (subjects.includes(item.topic)) return 2;
  if (item.secondary_subjects.some((s) => subjects.includes(s))) return 1;
  return 0;
}

/**
 * @param {readonly CatalogEntry[]} ranked
 * @param {readonly CatalogEntry[]} fullRelevantPool
 * @param {readonly CatalogSubject[]} subjects
 * @param {number} k
 */
function rankingMetricsAtK(ranked, fullRelevantPool, subjects, k) {
  const top = ranked.slice(0, k);
  const binary = top.map((item) =>
    relevanceGrade(item, subjects) > 0 ? 1 : 0,
  );
  const dcg = top.reduce(
    (sum, item, idx) =>
      sum + (2 ** relevanceGrade(item, subjects) - 1) / Math.log2(idx + 2),
    0,
  );
  const idealGrades = fullRelevantPool
    .map((item) => relevanceGrade(item, subjects))
    .sort((a, b) => b - a)
    .slice(0, k);
  const idcg = idealGrades.reduce(
    (sum, grade, idx) => sum + (2 ** grade - 1) / Math.log2(idx + 2),
    0,
  );
  return {
    precision: round4(mean(binary)),
    ndcg: round4(idcg > 0 ? dcg / idcg : 0),
    subjects: new Set(top.map((x) => x.topic)).size,
    kinds: new Set(top.map((x) => x.kind)).size,
    publishers: new Set(top.map((x) => x.publisher)).size,
  };
}

/** @param {readonly CatalogEntry[]} items */
function adjacentPublisherRepetitionRate(items) {
  if (items.length < 2) return 0;
  let repeats = 0;
  for (let i = 1; i < items.length; i += 1) {
    if (items[i]?.publisher === items[i - 1]?.publisher) repeats += 1;
  }
  return round4(repeats / (items.length - 1));
}

/**
 * Count third-consecutive primary subject occurrences where another subject remained available.
 * @param {readonly CatalogEntry[]} items
 */
function consecutiveSubjectViolations(items) {
  let violations = 0;
  for (let i = 2; i < items.length; i += 1) {
    const t = items[i]?.topic;
    if (t && items[i - 1]?.topic === t && items[i - 2]?.topic === t) {
      const hasAlternativeAhead = items.slice(i + 1).some((x) => x.topic !== t);
      if (hasAlternativeAhead) violations += 1;
    }
  }
  return violations;
}

/**
 * @param {readonly FeedItem[]} ranked
 * @param {readonly CatalogSubject[]} subjects
 */
function reasonsValid(ranked, subjects) {
  return ranked.every(
    (item) =>
      item.reason.kind === 'explore' ||
      (item.reason.kind === 'interest' &&
        item.reason.subject !== null &&
        subjects.includes(item.reason.subject) &&
        (item.resource.topic === item.reason.subject ||
          item.resource.secondary_subjects.includes(item.reason.subject))),
  );
}

/**
 * Evaluate `subjects-v1` + `postgresFeedCandidates` across 149 / 1,000 / 10,000 synthetic catalogs.
 *
 * @param {{ writeCache?: boolean }} [options]
 */
export async function evaluateGrowingPool(options = {}) {
  const fixturePath = new URL(
    './feed-growing-pool-fixtures.json',
    import.meta.url,
  );
  const fixtureRaw = await readFile(fixturePath);
  /** @type {{ version: string; catalog_sizes: number[]; profiles: EvalProfile[] }} */
  const fixture = JSON.parse(fixtureRaw.toString('utf8'));
  const selfRaw = await readFile(new URL(import.meta.url));

  const scales = [];

  for (const size of fixture.catalog_sizes) {
    const catalog = buildSyntheticCatalog(size);
    const withdrawnIds = new Set([catalog[0]?.id ?? 'syn-00000']);
    const dismissedIds = [
      catalog[1]?.id ?? 'syn-00001',
      catalog[2]?.id ?? 'syn-00002',
    ];
    const loader = createInMemoryFeedCandidateLoader(catalog, withdrawnIds);

    const basePool = await loader({});
    const subjectPoolCoverage = new Set(basePool.items.map((x) => x.topic))
      .size;

    const profileResults = [];
    let totalDuplicateExposure = 0;
    let totalWithdrawnExposure = 0;
    let totalDismissedExposure = 0;
    let totalConsecutiveViolations = 0;
    let validExplanationProfiles = 0;

    for (const profile of fixture.profiles) {
      const filters = {
        ...(profile.subject ? { subject: profile.subject } : {}),
        ...(profile.kind ? { kind: profile.kind } : {}),
        ...(profile.q ? { q: profile.q } : {}),
      };
      const pool = await loader(filters);
      const preferences = {
        status: 'selected',
        subjects: profile.subjects,
      };
      const ranked = rankFeed(pool.items, preferences, filters);
      const rankedResources = ranked.map((x) => x.resource);

      const pageWithDismissals = await feedPage(
        pool.items,
        preferences,
        'eval-user',
        feedInput({ ...filters, excluded: dismissedIds }),
        'synthetic-cd07-session',
        pool.limited,
      );

      // Full catalog eligible relevant set (excluding withdrawn)
      const fullRelevant = catalog.filter(
        (item) =>
          !withdrawnIds.has(item.id) &&
          (!profile.subject ||
            item.topic === profile.subject ||
            item.secondary_subjects.includes(profile.subject)) &&
          (!profile.kind || item.kind === profile.kind) &&
          relevanceGrade(item, profile.subjects) > 0,
      );
      const poolRelevantCount = pool.items.filter(
        (item) => relevanceGrade(item, profile.subjects) > 0,
      ).length;
      const poolRecall =
        fullRelevant.length > 0 ? poolRelevantCount / fullRelevant.length : 1;
      const starvationRate = 1 - poolRecall;

      const at5 = rankingMetricsAtK(
        rankedResources,
        fullRelevant,
        profile.subjects,
        5,
      );
      const at10 = rankingMetricsAtK(
        rankedResources,
        fullRelevant,
        profile.subjects,
        10,
      );

      const uniqueCount = new Set(rankedResources.map((x) => x.id)).size;
      totalDuplicateExposure += rankedResources.length - uniqueCount;
      totalWithdrawnExposure += rankedResources.filter((x) =>
        withdrawnIds.has(x.id),
      ).length;
      totalDismissedExposure += pageWithDismissals.items.filter((x) =>
        dismissedIds.includes(x.resource.id),
      ).length;
      totalConsecutiveViolations +=
        consecutiveSubjectViolations(rankedResources);
      const validReasons = reasonsValid(ranked, profile.subjects);
      if (validReasons) validExplanationProfiles += 1;

      profileResults.push({
        id: profile.id,
        pool_size: pool.items.length,
        pool_limited: pool.limited,
        full_relevant_count: fullRelevant.length,
        pool_relevant_count: poolRelevantCount,
        pool_recall_of_relevant: round4(poolRecall),
        starvation_rate: round4(starvationRate),
        precision_at_5: at5.precision,
        precision_at_10: at10.precision,
        ndcg_at_5: at5.ndcg,
        ndcg_at_10: at10.ndcg,
        subjects_at_5: at5.subjects,
        subjects_at_10: at10.subjects,
        kinds_at_10: at10.kinds,
        publishers_at_10: at10.publishers,
        adjacent_publisher_repetition_at_10: adjacentPublisherRepetitionRate(
          rankedResources.slice(0, 10),
        ),
        reasons_valid: validReasons,
      });
    }

    // Cold start & no-matches checks
    const cold = await feedPage(
      basePool.items,
      { status: 'skipped', subjects: [] },
      'eval-cold',
      feedInput({}),
      'synthetic-cd07-session',
      basePool.limited,
    );
    const noMatchPool = await loader({ subject: 'Engineering' });
    const noMatch = await feedPage(
      noMatchPool.items,
      { status: 'selected', subjects: ['Art'] },
      'eval-nomatch',
      feedInput({ subject: 'Engineering' }),
      'synthetic-cd07-session',
      noMatchPool.limited,
    );

    // Engineering cannot be persisted as an account interest
    let engineeringRejected = false;
    try {
      rankFeed(basePool.items, {
        status: 'selected',
        subjects: ['Engineering'],
      });
    } catch {
      engineeringRejected = true;
    }

    // Measure local Node wall time (pool load + rankFeed) over 15 iterations
    const timings = [];
    for (let run = 0; run < 15; run += 1) {
      const t0 = performance.now();
      const loaded = await loader({});
      rankFeed(loaded.items, {
        status: 'selected',
        subjects: ['Physics', 'Mathematics', 'Computing'],
      });
      timings.push(performance.now() - t0);
    }
    timings.sort((a, b) => a - b);

    scales.push({
      catalog_size: size,
      pool_limit: 100,
      subject_pool_coverage: subjectPoolCoverage,
      aggregate: {
        precision_at_5: round4(
          mean(profileResults.map((p) => p.precision_at_5)),
        ),
        precision_at_10: round4(
          mean(profileResults.map((p) => p.precision_at_10)),
        ),
        ndcg_at_5: round4(mean(profileResults.map((p) => p.ndcg_at_5))),
        ndcg_at_10: round4(mean(profileResults.map((p) => p.ndcg_at_10))),
        pool_recall_of_relevant: round4(
          mean(profileResults.map((p) => p.pool_recall_of_relevant)),
        ),
        starvation_rate: round4(
          mean(profileResults.map((p) => p.starvation_rate)),
        ),
        subjects_at_10: round4(
          mean(profileResults.map((p) => p.subjects_at_10)),
        ),
        kinds_at_10: round4(mean(profileResults.map((p) => p.kinds_at_10))),
        publishers_at_10: round4(
          mean(profileResults.map((p) => p.publishers_at_10)),
        ),
        adjacent_publisher_repetition_at_10: round4(
          mean(
            profileResults.map((p) => p.adjacent_publisher_repetition_at_10),
          ),
        ),
      },
      invariants: {
        duplicate_exposure: totalDuplicateExposure,
        dismissed_exposure: totalDismissedExposure,
        withdrawn_exposure: totalWithdrawnExposure,
        consecutive_subject_violations: totalConsecutiveViolations,
        explanation_correctness: round4(
          validExplanationProfiles / profileResults.length,
        ),
        engineering_interest_rejected: engineeringRejected,
      },
      cold_start: {
        basis: cold.basis,
        subjects_at_10: new Set(cold.items.map((x) => x.resource.topic)).size,
        kinds_at_10: new Set(cold.items.map((x) => x.resource.kind)).size,
      },
      no_matches: {
        basis: noMatch.basis,
        only_exploration: noMatch.items.every(
          (x) => x.reason.kind === 'explore',
        ),
      },
      node_wall_time_ms: {
        p50: round4(timings[Math.floor(timings.length / 2)] ?? 0),
        p95: round4(timings[Math.floor(timings.length * 0.95)] ?? 0),
        note: 'Local Node wall time for in-memory pool simulation + rankFeed; not deployed Workers CPU or PostgreSQL I/O.',
      },
      profiles: profileResults,
    });
  }

  // Deterministic digest excludes wall-clock timings and timestamps
  const deterministicPayload = scales.map((s) => ({
    catalog_size: s.catalog_size,
    subject_pool_coverage: s.subject_pool_coverage,
    aggregate: s.aggregate,
    invariants: s.invariants,
    cold_start: s.cold_start,
    no_matches: s.no_matches,
    profiles: s.profiles,
  }));
  const deterministicDigest = createHash('sha256')
    .update(JSON.stringify(deterministicPayload))
    .digest('hex');

  const report = {
    evaluation_version: 'feed-growing-pool-eval-v1',
    dataset_version: fixture.version,
    policy: 'subjects-v1',
    synthetic: true,
    runtime: process.version,
    dataset_sha256: createHash('sha256').update(fixtureRaw).digest('hex'),
    evaluation_sha256: createHash('sha256').update(selfRaw).digest('hex'),
    deterministic_digest: deterministicDigest,
    cost: {
      feed_model_calls: 0,
      external_model_calls: 0,
      tool_calls: 0,
      paid_usage: 0,
    },
    limits:
      'Synthetic offline growing-pool benchmark using in-memory SQL simulation of postgresFeedCandidates() and unchanged subjects-v1 rankFeed(). Does not establish live Neon query plans, Workers CPU, or real user learning outcomes.',
    scales,
  };

  if (options.writeCache !== false) {
    await mkdir(new URL('../../.cache/', import.meta.url), { recursive: true });
    await writeFile(
      new URL(
        '../../.cache/feed-growing-pool-evaluation.json',
        import.meta.url,
      ),
      JSON.stringify(report, null, 2) + '\n',
      'utf8',
    );
  }
  return report;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const result = await evaluateGrowingPool({ writeCache: true });
  console.log(
    JSON.stringify(
      {
        evaluation_version: result.evaluation_version,
        policy: result.policy,
        deterministic_digest: result.deterministic_digest,
        scales: result.scales.map((s) => ({
          catalog_size: s.catalog_size,
          subject_pool_coverage: s.subject_pool_coverage,
          aggregate: s.aggregate,
          invariants: s.invariants,
          node_wall_time_ms: s.node_wall_time_ms,
        })),
      },
      null,
      2,
    ),
  );
}
