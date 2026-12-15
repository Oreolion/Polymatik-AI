import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { rankFeed, feedPage } from '../../apps/api/src/feed.ts';
import {
  FEED_POLICY_V1,
  FEED_POLICY_V2,
  selectInterestAwarePool,
  rankFeedV2,
} from '../../apps/api/src/feed-retrieval.ts';
import { feedInput } from '../../packages/domain-types/src/feed.ts';
import {
  buildSyntheticCatalog,
  evaluateGrowingPool,
} from './feed-growing-pool.mjs';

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

/** @param {number[]} values */
const mean = (values) =>
  values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0;

/** @param {number} n */
const round4 = (n) => Number(n.toFixed(4));

/**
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
function metricsAtK(ranked, fullRelevantPool, subjects, k) {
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

/** @param {readonly CatalogEntry[]} items */
function consecutiveSubjectViolations(items) {
  let violations = 0;
  for (let i = 2; i < items.length; i += 1) {
    const t = items[i]?.topic;
    if (t && items[i - 1]?.topic === t && items[i - 2]?.topic === t) {
      if (items.slice(i + 1).some((x) => x.topic !== t)) violations += 1;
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
 * Evaluate a specific retrieval + ranker variant on one synthetic catalog size.
 *
 * @param {readonly CatalogEntry[]} catalog
 * @param {readonly EvalProfile[]} profiles
 * @param {{ useInterestPool: boolean; usePublisherDiversity: boolean }} variant
 */
async function evaluateVariant(catalog, profiles, variant) {
  const withdrawnIds = new Set([catalog[0]?.id ?? 'syn-00000']);
  const dismissedIds = [
    catalog[1]?.id ?? 'syn-00001',
    catalog[2]?.id ?? 'syn-00002',
  ];
  const activeCatalog = catalog.filter((item) => !withdrawnIds.has(item.id));

  let totalDuplicateExposure = 0;
  let totalWithdrawnExposure = 0;
  let totalDismissedExposure = 0;
  let totalConsecutiveViolations = 0;
  let validExplanationProfiles = 0;

  const perProfile = [];
  for (const profile of profiles) {
    const filters = {
      ...(profile.subject ? { subject: profile.subject } : {}),
      ...(profile.kind ? { kind: profile.kind } : {}),
      ...(profile.q ? { q: profile.q } : {}),
    };
    const pool = selectInterestAwarePool(activeCatalog, {
      ...filters,
      interests: variant.useInterestPool ? profile.subjects : [],
    });
    const preferences = { status: 'selected', subjects: profile.subjects };
    const ranked = variant.usePublisherDiversity
      ? rankFeedV2(pool.items, preferences, filters)
      : rankFeed(pool.items, preferences, filters);
    const rankedResources = ranked.map((x) => x.resource);

    const excludedSet = new Set(dismissedIds);
    const afterDismissal = rankedResources.filter(
      (item) => !excludedSet.has(item.id),
    );
    const pageWithDismissals = await feedPage(
      pool.items,
      preferences,
      'eval-ab-user',
      feedInput({ ...filters, excluded: dismissedIds }),
      'synthetic-cd08a-session',
      pool.limited,
    );

    const fullRelevant = activeCatalog.filter(
      (item) =>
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

    const at5 = metricsAtK(rankedResources, fullRelevant, profile.subjects, 5);
    const at10 = metricsAtK(
      rankedResources,
      fullRelevant,
      profile.subjects,
      10,
    );

    totalDuplicateExposure +=
      rankedResources.length - new Set(rankedResources.map((x) => x.id)).size;
    totalWithdrawnExposure += rankedResources.filter((x) =>
      withdrawnIds.has(x.id),
    ).length;
    totalDismissedExposure +=
      pageWithDismissals.items.filter((x) =>
        dismissedIds.includes(x.resource.id),
      ).length +
      afterDismissal.filter((x) => dismissedIds.includes(x.id)).length;
    totalConsecutiveViolations += consecutiveSubjectViolations(rankedResources);
    if (reasonsValid(ranked, profile.subjects)) validExplanationProfiles += 1;

    perProfile.push({
      id: profile.id,
      pool_recall_of_relevant: round4(poolRecall),
      starvation_rate: round4(1 - poolRecall),
      precision_at_5: at5.precision,
      precision_at_10: at10.precision,
      ndcg_at_5: at5.ndcg,
      ndcg_at_10: at10.ndcg,
      subjects_at_10: at10.subjects,
      kinds_at_10: at10.kinds,
      publishers_at_10: at10.publishers,
      adjacent_publisher_repetition_at_10: adjacentPublisherRepetitionRate(
        rankedResources.slice(0, 10),
      ),
    });
  }

  let engineeringRejected = false;
  try {
    const basePool = selectInterestAwarePool(activeCatalog, { interests: [] });
    if (variant.usePublisherDiversity) {
      rankFeedV2(basePool.items, {
        status: 'selected',
        subjects: ['Engineering'],
      });
    } else {
      rankFeed(basePool.items, {
        status: 'selected',
        subjects: ['Engineering'],
      });
    }
  } catch {
    engineeringRejected = true;
  }

  const timings = [];
  for (let run = 0; run < 15; run += 1) {
    const t0 = performance.now();
    const pool = selectInterestAwarePool(activeCatalog, {
      interests: variant.useInterestPool
        ? ['Physics', 'Mathematics', 'Computing']
        : [],
    });
    if (variant.usePublisherDiversity) {
      rankFeedV2(pool.items, {
        status: 'selected',
        subjects: ['Physics', 'Mathematics', 'Computing'],
      });
    } else {
      rankFeed(pool.items, {
        status: 'selected',
        subjects: ['Physics', 'Mathematics', 'Computing'],
      });
    }
    timings.push(performance.now() - t0);
  }
  timings.sort((a, b) => a - b);

  return {
    aggregate: {
      precision_at_5: round4(mean(perProfile.map((p) => p.precision_at_5))),
      precision_at_10: round4(mean(perProfile.map((p) => p.precision_at_10))),
      ndcg_at_5: round4(mean(perProfile.map((p) => p.ndcg_at_5))),
      ndcg_at_10: round4(mean(perProfile.map((p) => p.ndcg_at_10))),
      pool_recall_of_relevant: round4(
        mean(perProfile.map((p) => p.pool_recall_of_relevant)),
      ),
      starvation_rate: round4(mean(perProfile.map((p) => p.starvation_rate))),
      subjects_at_10: round4(mean(perProfile.map((p) => p.subjects_at_10))),
      kinds_at_10: round4(mean(perProfile.map((p) => p.kinds_at_10))),
      publishers_at_10: round4(mean(perProfile.map((p) => p.publishers_at_10))),
      adjacent_publisher_repetition_at_10: round4(
        mean(perProfile.map((p) => p.adjacent_publisher_repetition_at_10)),
      ),
    },
    invariants: {
      duplicate_exposure: totalDuplicateExposure,
      dismissed_exposure: totalDismissedExposure,
      withdrawn_exposure: totalWithdrawnExposure,
      consecutive_subject_violations: totalConsecutiveViolations,
      explanation_correctness: round4(
        validExplanationProfiles / perProfile.length,
      ),
      engineering_interest_rejected: engineeringRejected,
    },
    node_wall_time_ms: {
      p50: round4(timings[Math.floor(timings.length / 2)] ?? 0),
      p95: round4(timings[Math.floor(timings.length * 0.95)] ?? 0),
    },
  };
}

/**
 * Head-to-head offline A/B + ablation comparison between `subjects-v1` and `interest-pool-v2`
 * on the frozen `CD-07` 14-profile fixture set across 149, 1k, and 10k synthetic catalogs.
 *
 * @param {{ writeCache?: boolean }} [options]
 */
export async function evaluateFeedAbComparison(options = {}) {
  const fixturePath = new URL(
    './feed-growing-pool-fixtures.json',
    import.meta.url,
  );
  const fixtureRaw = await readFile(fixturePath);
  /** @type {{ version: string; catalog_sizes: number[]; profiles: EvalProfile[] }} */
  const fixture = JSON.parse(fixtureRaw.toString('utf8'));
  const baselineReport = await evaluateGrowingPool({ writeCache: false });

  const scales = [];
  for (const size of fixture.catalog_sizes) {
    const catalog = buildSyntheticCatalog(size);
    const baseline = baselineReport.scales.find((s) => s.catalog_size === size);
    if (!baseline) throw new Error(`Missing baseline scale ${size}`);

    const candidate = await evaluateVariant(catalog, fixture.profiles, {
      useInterestPool: true,
      usePublisherDiversity: true,
    });
    const interestPoolOnly = await evaluateVariant(catalog, fixture.profiles, {
      useInterestPool: true,
      usePublisherDiversity: false,
    });
    const publisherDiversityOnly = await evaluateVariant(
      catalog,
      fixture.profiles,
      {
        useInterestPool: false,
        usePublisherDiversity: true,
      },
    );

    const deltas = {
      precision_at_5: round4(
        candidate.aggregate.precision_at_5 - baseline.aggregate.precision_at_5,
      ),
      precision_at_10: round4(
        candidate.aggregate.precision_at_10 -
          baseline.aggregate.precision_at_10,
      ),
      ndcg_at_5: round4(
        candidate.aggregate.ndcg_at_5 - baseline.aggregate.ndcg_at_5,
      ),
      ndcg_at_10: round4(
        candidate.aggregate.ndcg_at_10 - baseline.aggregate.ndcg_at_10,
      ),
      pool_recall_of_relevant: round4(
        candidate.aggregate.pool_recall_of_relevant -
          baseline.aggregate.pool_recall_of_relevant,
      ),
      starvation_rate: round4(
        candidate.aggregate.starvation_rate -
          baseline.aggregate.starvation_rate,
      ),
      publishers_at_10: round4(
        candidate.aggregate.publishers_at_10 -
          baseline.aggregate.publishers_at_10,
      ),
      adjacent_publisher_repetition_at_10: round4(
        candidate.aggregate.adjacent_publisher_repetition_at_10 -
          baseline.aggregate.adjacent_publisher_repetition_at_10,
      ),
    };

    scales.push({
      catalog_size: size,
      baseline: {
        aggregate: baseline.aggregate,
        invariants: baseline.invariants,
        node_wall_time_ms: baseline.node_wall_time_ms,
      },
      candidate,
      deltas,
      ablations: {
        interest_pool_only: interestPoolOnly.aggregate,
        publisher_diversity_only: publisherDiversityOnly.aggregate,
      },
    });
  }

  const deterministicDigest = createHash('sha256')
    .update(
      JSON.stringify(
        scales.map((s) => ({
          catalog_size: s.catalog_size,
          baseline: s.baseline.aggregate,
          candidate: s.candidate.aggregate,
          deltas: s.deltas,
          ablations: s.ablations,
        })),
      ),
    )
    .digest('hex');

  const report = {
    evaluation_version: 'feed-ab-comparison-v1',
    dataset_version: fixture.version,
    baseline_policy: FEED_POLICY_V1,
    candidate_policy: FEED_POLICY_V2,
    synthetic: true,
    runtime: process.version,
    dataset_sha256: createHash('sha256').update(fixtureRaw).digest('hex'),
    deterministic_digest: deterministicDigest,
    cost: {
      feed_model_calls: 0,
      external_model_calls: 0,
      tool_calls: 0,
      paid_usage: 0,
    },
    limits:
      'Offline synthetic A/B and ablation evaluation comparing unchanged subjects-v1 against flagged interest-pool-v2. Live activation requires a separate policy-constraint migration on feed_batches and owner approval.',
    scales,
  };

  if (options.writeCache !== false) {
    await mkdir(new URL('../../.cache/', import.meta.url), { recursive: true });
    await writeFile(
      new URL('../../.cache/feed-ab-comparison.json', import.meta.url),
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
  const result = await evaluateFeedAbComparison({ writeCache: true });
  console.log(JSON.stringify(result, null, 2));
}
