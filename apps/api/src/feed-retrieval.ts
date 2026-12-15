import {
  isCatalogEntry,
  persistedSubjects,
  type CatalogEntry,
  type CatalogKind,
  type CatalogSubject,
} from '@polymatik/domain-types/catalog-v2';
import {
  isInterestsV2,
  interestUpdateV2,
} from '@polymatik/domain-types/account-v2';
import {
  FEED_POOL_LIMIT,
  matchesFeedResource,
  type FeedItem,
  type FeedRequest,
} from '@polymatik/domain-types/feed';
import type { CatalogQuery as SqlQuery } from './catalog';
import { postgresFeedCandidates } from './catalog-v2.ts';
import { rankFeed } from './feed.ts';

export const FEED_POLICY_V1 = 'subjects-v1' as const;
export const FEED_POLICY_V2 = 'interest-pool-v2' as const;
export type FeedRankingPolicy = typeof FEED_POLICY_V1 | typeof FEED_POLICY_V2;

/** Bounded quota split within FEED_POOL_LIMIT=100 for interest-aware candidate retrieval. */
export const PRIMARY_INTEREST_QUOTA = 60;
export const SECONDARY_INTEREST_QUOTA = 20;
export const INTEREST_POOL_QUOTA =
  PRIMARY_INTEREST_QUOTA + SECONDARY_INTEREST_QUOTA;
export const EXPLORATION_MIN_QUOTA = FEED_POOL_LIMIT - INTEREST_POOL_QUOTA;

export type InterestAwareFeedInput = {
  interests?: readonly CatalogSubject[];
  subject?: CatalogSubject | null;
  kind?: CatalogKind | null;
  q?: string | null;
};

const columns = `i.id,i.title,i.source,i.publisher,i.kind,i.topic,i.canonical_url AS url,i.description,i.note,i.secondary_subjects,
  CASE WHEN c.content_id IS NULL THEN NULL ELSE jsonb_build_object(
    'key',c.storage_key,'version',c.version,'alt',c.alt,'width',c.width,'height',c.height,'media_type',c.media_type) END AS cover`;
const from = `FROM polymatik.content_items i LEFT JOIN polymatik.published_resource_covers c ON c.content_id=i.id`;
const published = "i.visibility='public' AND i.quality_status='reviewed'";

const position = (value: unknown): value is number =>
  typeof value === 'number' &&
  Number.isInteger(value) &&
  value >= 0 &&
  value <= 2147483647;

function validatePersistedInterests(
  raw: readonly CatalogSubject[] | undefined,
): CatalogSubject[] {
  if (!raw || raw.length === 0) return [];
  if (raw.length > 5) throw new TypeError('Invalid feed interests.');
  const seen = new Set<CatalogSubject>();
  /** @type {CatalogSubject[]} */
  const validated: CatalogSubject[] = [];
  for (const subject of raw) {
    if (
      !persistedSubjects.some((allowed) => allowed === subject) ||
      seen.has(subject)
    )
      throw new TypeError('Invalid feed interests.');
    seen.add(subject);
    validated.push(subject);
  }
  return validated;
}

/**
 * Deterministic in-memory interest-aware candidate pool selector (CD-08a).
 * Allocates up to INTEREST_POOL_QUOTA (80) slots round-robin across selected
 * interests (primary matches before secondary) and reserves remaining slots
 * (>= EXPLORATION_MIN_QUOTA=20) round-robin across other eligible subjects.
 * Falls back to balanced all-subject round-robin when no interests are selected.
 */
export function selectInterestAwarePool(
  catalog: readonly CatalogEntry[],
  input: InterestAwareFeedInput = {},
): { items: CatalogEntry[]; limited: boolean } {
  const interests = validatePersistedInterests(input.interests);
  const filters: FeedRequest = {
    ...(input.subject ? { subject: input.subject } : {}),
    ...(input.kind ? { kind: input.kind } : {}),
    ...(input.q ? { q: input.q } : {}),
  };

  const eligible = catalog
    .map((resource, sortOrder) => ({ resource, sortOrder }))
    .filter(({ resource }) => matchesFeedResource(resource, filters));

  const limited = eligible.length > FEED_POOL_LIMIT;

  // Cold start: exact subjects-v1 balanced primary-subject round-robin
  if (interests.length === 0) {
    const counters = new Map<string, number>();
    const ranked = eligible.map((entry) => {
      const pos = (counters.get(entry.resource.topic) ?? 0) + 1;
      counters.set(entry.resource.topic, pos);
      return { ...entry, pos };
    });
    ranked.sort(
      (a, b) =>
        a.pos - b.pos ||
        a.sortOrder - b.sortOrder ||
        a.resource.id.localeCompare(b.resource.id),
    );
    return {
      items: ranked
        .slice(0, FEED_POOL_LIMIT)
        .sort(
          (a, b) =>
            a.sortOrder - b.sortOrder ||
            a.resource.id.localeCompare(b.resource.id),
        )
        .map((x) => x.resource),
      limited,
    };
  }

  // Partition eligible rows into primary interest matches (round-robin per selected subject),
  // secondary cross-disciplinary matches (round-robin per primary topic), and exploration.
  const primaryBuckets = new Map<
    string,
    { resource: CatalogEntry; sortOrder: number }[]
  >();
  const secondaryBuckets = new Map<
    string,
    { resource: CatalogEntry; sortOrder: number }[]
  >();
  const exploreEntries: { resource: CatalogEntry; sortOrder: number }[] = [];

  for (const entry of eligible) {
    const primary = interests.find((s) => s === entry.resource.topic);
    if (primary) {
      const bucket = primaryBuckets.get(primary) ?? [];
      bucket.push(entry);
      primaryBuckets.set(primary, bucket);
      continue;
    }
    const secondary = interests.find((s) =>
      entry.resource.secondary_subjects.includes(s),
    );
    if (secondary) {
      const bucket = secondaryBuckets.get(entry.resource.topic) ?? [];
      bucket.push(entry);
      secondaryBuckets.set(entry.resource.topic, bucket);
    } else {
      exploreEntries.push(entry);
    }
  }

  /** @param {Map<string, { resource: CatalogEntry; sortOrder: number }[]>} buckets */
  const roundRobinOrder = (
    buckets: Map<string, { resource: CatalogEntry; sortOrder: number }[]>,
  ) => {
    const out: { resource: CatalogEntry; sortOrder: number; slot: number }[] =
      [];
    for (const bucket of buckets.values()) {
      bucket.sort(
        (a, b) =>
          a.sortOrder - b.sortOrder ||
          a.resource.id.localeCompare(b.resource.id),
      );
      bucket.forEach((item, idx) => {
        out.push({ ...item, slot: idx + 1 });
      });
    }
    out.sort(
      (a, b) =>
        a.slot - b.slot ||
        a.sortOrder - b.sortOrder ||
        a.resource.id.localeCompare(b.resource.id),
    );
    return out;
  };

  const prioritizedPrimary = roundRobinOrder(primaryBuckets);
  const prioritizedSecondary = roundRobinOrder(secondaryBuckets);

  const exploreCounters = new Map<string, number>();
  const prioritizedExplore = exploreEntries.map((entry) => {
    const slot = (exploreCounters.get(entry.resource.topic) ?? 0) + 1;
    exploreCounters.set(entry.resource.topic, slot);
    return { ...entry, slot };
  });
  prioritizedExplore.sort(
    (a, b) =>
      a.slot - b.slot ||
      a.sortOrder - b.sortOrder ||
      a.resource.id.localeCompare(b.resource.id),
  );

  const selected: { resource: CatalogEntry; sortOrder: number }[] = [];
  const seen = new Set<string>();
  const appendUnique = (
    source: readonly { resource: CatalogEntry; sortOrder: number }[],
    maxToAdd: number,
  ) => {
    let added = 0;
    for (const entry of source) {
      if (added >= maxToAdd || selected.length >= FEED_POOL_LIMIT) break;
      if (!seen.has(entry.resource.id)) {
        seen.add(entry.resource.id);
        selected.push({ resource: entry.resource, sortOrder: entry.sortOrder });
        added += 1;
      }
    }
    return added;
  };

  const secondaryCount = appendUnique(
    prioritizedSecondary,
    SECONDARY_INTEREST_QUOTA,
  );
  const primaryBudget = INTEREST_POOL_QUOTA - secondaryCount;
  const primaryCount = appendUnique(prioritizedPrimary, primaryBudget);
  // If primary had fewer items than primaryBudget, top up remaining interest quota from secondary.
  const remainingInterest =
    INTEREST_POOL_QUOTA - (secondaryCount + primaryCount);
  if (remainingInterest > 0) {
    appendUnique(prioritizedSecondary, remainingInterest);
  }
  const exploreBudget = FEED_POOL_LIMIT - selected.length;
  appendUnique(prioritizedExplore, exploreBudget);
  // If exploration had fewer rows than reserved, top up remaining slots from overflow interest items.
  if (selected.length < FEED_POOL_LIMIT) {
    appendUnique(prioritizedPrimary, FEED_POOL_LIMIT - selected.length);
    appendUnique(prioritizedSecondary, FEED_POOL_LIMIT - selected.length);
  }

  selected.sort(
    (a, b) =>
      a.sortOrder - b.sortOrder || a.resource.id.localeCompare(b.resource.id),
  );
  return {
    items: selected.map((x) => x.resource),
    limited,
  };
}

/**
 * Parameterized PostgreSQL candidate loader implementing the CD-08a interest-aware
 * 80/20 quota pool. Falls back automatically to `postgresFeedCandidates()` when
 * no persisted interests are selected. Not mounted by default (`subjects-v1` remains
 * active until a separate rollout ADR widens `feed_batches.policy`).
 */
export function postgresInterestAwareFeedCandidates(query: SqlQuery) {
  const fallback = postgresFeedCandidates(query);
  return async (input: InterestAwareFeedInput) => {
    const interests = validatePersistedInterests(input.interests);
    if (interests.length === 0) {
      return fallback({
        ...(input.subject ? { subject: input.subject } : {}),
        ...(input.kind ? { kind: input.kind } : {}),
        ...(input.q ? { q: input.q } : {}),
      });
    }
    const result = await query(
      `WITH eligible AS (
      SELECT ${columns},i.sort_order,
        CASE
          WHEN i.topic = ANY(string_to_array($4::text, ',')) THEN 1
          WHEN i.secondary_subjects && string_to_array($4::text, ',') THEN 2
          ELSE 3
        END AS match_tier
      ${from} WHERE ${published}
      AND ($1::text IS NULL OR i.topic=$1 OR $1=ANY(i.secondary_subjects))
      AND ($2::text IS NULL OR i.kind=$2)
      AND ($3::text IS NULL OR concat_ws(' ',i.title,i.source,i.publisher,i.description) ILIKE $3 ESCAPE '\\')
    ), primary_ranked AS (
      SELECT *, 1 AS pool_tier,
        row_number() OVER (PARTITION BY topic ORDER BY sort_order,id) AS slot_rank
      FROM eligible WHERE match_tier = 1
    ), secondary_ranked AS (
      SELECT *, 2 AS pool_tier,
        row_number() OVER (PARTITION BY topic ORDER BY sort_order,id) AS slot_rank
      FROM eligible WHERE match_tier = 2
    ), explore_ranked AS (
      SELECT *, 3 AS pool_tier,
        row_number() OVER (PARTITION BY topic ORDER BY sort_order,id) AS slot_rank
      FROM eligible WHERE match_tier = 3
    ), combined AS (
      (SELECT * FROM primary_ranked ORDER BY slot_rank,sort_order,id LIMIT ${PRIMARY_INTEREST_QUOTA})
      UNION ALL
      (SELECT * FROM secondary_ranked ORDER BY slot_rank,sort_order,id LIMIT ${SECONDARY_INTEREST_QUOTA})
      UNION ALL
      (SELECT * FROM explore_ranked ORDER BY slot_rank,sort_order,id LIMIT ${FEED_POOL_LIMIT})
    ) SELECT * FROM combined ORDER BY pool_tier,slot_rank,sort_order,id LIMIT $5`,
      [
        input.subject ?? null,
        input.kind ?? null,
        input.q ? `%${input.q.replace(/[\\%_]/g, '\\$&')}%` : null,
        interests.join(','),
        FEED_POOL_LIMIT + 1,
      ],
    );
    if (result.rows.length > FEED_POOL_LIMIT + 1)
      throw new Error('Invalid feed pool.');
    const seen = new Set<string>();
    const rows = result.rows.map((value) => {
      if (!value || typeof value !== 'object' || Array.isArray(value))
        throw new Error('Invalid feed row.');
      const {
        sort_order,
        pool_tier: _poolTier,
        slot_rank: _slotRank,
        match_tier: _matchTier,
        ...resource
      } = value as Record<string, unknown>;
      void _poolTier;
      void _slotRank;
      void _matchTier;
      if (
        !position(sort_order) ||
        !isCatalogEntry(resource) ||
        seen.has(resource.id)
      )
        throw new Error('Invalid feed row.');
      seen.add(resource.id);
      return { resource, sort_order };
    });
    return {
      items: rows
        .slice(0, FEED_POOL_LIMIT)
        .sort(
          (a, b) =>
            a.sort_order - b.sort_order ||
            a.resource.id.localeCompare(b.resource.id),
        )
        .map((r) => r.resource),
      limited: rows.length > FEED_POOL_LIMIT,
    };
  };
}

/**
 * Deterministic `interest-pool-v2` ranker (CD-08a): preserves every `subjects-v1`
 * relevance weight, subject/format diversity rule, filter, validation, and reason
 * contract while adding bounded publisher diversity (-2 per recent repeat in last 5
 * plus -4 soft back-to-back publisher avoidance when another publisher is available).
 */
export function rankFeedV2(
  resources: readonly CatalogEntry[],
  preferences: unknown,
  filters: FeedRequest = {},
): FeedItem[] {
  if (
    resources.length > FEED_POOL_LIMIT ||
    !resources.every(isCatalogEntry) ||
    new Set(resources.map((x) => x.id)).size !== resources.length ||
    !isInterestsV2(preferences)
  )
    throw new TypeError('Invalid feed candidates or interests.');

  const subjects = interestUpdateV2(preferences)?.subjects ?? [];
  const remaining = resources
    .filter((resource) => matchesFeedResource(resource, filters))
    .map((resource) => {
      const subject =
        subjects.find((s) => s === resource.topic) ??
        subjects.find((s) => resource.secondary_subjects.includes(s)) ??
        null;
      return {
        resource,
        subject,
        relevance: subject === resource.topic ? 8 : subject ? 4 : 0,
      };
    });

  const result: FeedItem[] = [];
  while (remaining.length) {
    const recent = result.slice(-5);
    const lastTopic = recent.at(-1)?.resource.topic;
    const lastPublisher = recent.at(-1)?.resource.publisher;
    const avoidTopic =
      lastTopic &&
      recent.at(-2)?.resource.topic === lastTopic &&
      remaining.some((x) => x.resource.topic !== lastTopic)
        ? lastTopic
        : null;
    const hasAltPublisher =
      lastPublisher !== undefined &&
      remaining.some(
        (x) =>
          x.resource.topic !== avoidTopic &&
          x.resource.publisher !== lastPublisher,
      );

    let best = -1;
    let score = -Infinity;
    for (let i = 0; i < remaining.length; i += 1) {
      const item = remaining[i]!;
      if (item.resource.topic === avoidTopic) continue;
      const subjectPenalty =
        3 *
        recent.filter((x) => x.resource.topic === item.resource.topic).length;
      const kindPenalty = recent.filter(
        (x) => x.resource.kind === item.resource.kind,
      ).length;
      const publisherPenalty =
        recent.filter((x) => x.resource.publisher === item.resource.publisher)
          .length +
        (hasAltPublisher && item.resource.publisher === lastPublisher
          ? 1.5
          : 0);
      const value =
        item.relevance - subjectPenalty - kindPenalty - publisherPenalty;
      if (value > score) {
        best = i;
        score = value;
      }
    }
    const chosen = remaining.splice(best, 1)[0]!;
    result.push({
      resource: chosen.resource,
      reason: chosen.subject
        ? { kind: 'interest', subject: chosen.subject }
        : { kind: 'explore', subject: null },
    });
  }
  return result;
}

/** Policy-switched entrypoint with explicit fallback to `subjects-v1`. */
export function rankFeedWithPolicy(
  resources: readonly CatalogEntry[],
  preferences: unknown,
  filters: FeedRequest = {},
  policy: FeedRankingPolicy = FEED_POLICY_V1,
): FeedItem[] {
  if (policy === FEED_POLICY_V2) {
    return rankFeedV2(resources, preferences, filters);
  }
  return rankFeed(resources, preferences, filters);
}
