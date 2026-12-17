import {
  isCatalogEntry,
  type CatalogEntry,
} from '@polymatik/domain-types/catalog-v2';
import {
  isInterestsV2,
  interestUpdateV2,
} from '@polymatik/domain-types/account-v2';
import {
  decodeFeedCursor,
  encodeFeedCursor,
  feedInput,
  matchesFeedResource,
  FEED_POOL_LIMIT,
  FEED_PAGE_LIMIT,
  type FeedRequest,
  type FeedPage,
  type FeedItem,
} from '@polymatik/domain-types/feed';
import type { BatchSeed, StoredBatch } from './feed-storage';

export const FEED_POLICY_V1 = 'subjects-v1' as const;
export const FEED_POLICY_V2 = 'interest-pool-v2' as const;
export type FeedRankingPolicy = typeof FEED_POLICY_V1 | typeof FEED_POLICY_V2;

export function isFeedRankingPolicy(
  value: unknown,
): value is FeedRankingPolicy {
  return value === FEED_POLICY_V1 || value === FEED_POLICY_V2;
}

/** Resolve Worker ranking policy fail-closed: `interest-pool-v2` only on exact opt-in. */
export function resolveFeedRankingPolicy(env: object): FeedRankingPolicy {
  return Reflect.get(env, 'FEED_RANKING_POLICY') === FEED_POLICY_V2
    ? FEED_POLICY_V2
    : FEED_POLICY_V1;
}

export type FeedBatchStorage = {
  load(subject: string): Promise<StoredBatch | undefined>;
  batch(
    subject: string,
    seed: BatchSeed,
    refresh?: boolean,
    policy?: FeedRankingPolicy,
  ): Promise<StoredBatch>;
};

async function digest(value: unknown) {
  const bytes = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(JSON.stringify(value)),
  );
  return [...new Uint8Array(bytes)]
    .map((v) => v.toString(16).padStart(2, '0'))
    .join('');
}

/** Account-owned derived selection. Cursors are freshness markers, never credentials.
 * A continuation only reads; stale tabs cannot replace a newer account batch. */
export async function persistedFeedPage(
  resources: readonly CatalogEntry[],
  preferences: unknown,
  owner: string,
  raw: FeedRequest | null,
  storage: FeedBatchStorage,
  limited = false,
  policy: FeedRankingPolicy = FEED_POLICY_V1,
): Promise<FeedPage> {
  const input = feedInput(raw);
  if (
    !input ||
    !/^[A-Za-z0-9_-]{1,128}$/.test(owner) ||
    typeof limited !== 'boolean' ||
    !isFeedRankingPolicy(policy)
  )
    throw new TypeError('Invalid feed request.');
  const ranked = rankFeedWithPolicy(resources, preferences, input, policy);
  const choices = interestUpdateV2(preferences) ?? {
    status: 'not_started',
    subjects: [],
  };
  const basis: FeedPage['basis'] = choices.subjects.length
    ? ranked.some((item) => item.reason.kind === 'interest')
      ? 'interests'
      : 'no_matches'
    : 'cold_start';
  const fingerprint = await digest({
    policy,
    owner,
    preferences: choices,
    resources,
    limited,
    subject: input.subject ?? null,
    kind: input.kind ?? null,
    q: input.q ?? null,
  });
  const prior = input.cursor ? decodeFeedCursor(input.cursor) : null;
  const seed: BatchSeed = {
    fingerprint,
    basis,
    limited,
    items: ranked.map((item) => ({
      id: item.resource.id,
      subject: item.reason.subject,
    })),
  };
  const current = prior
    ? await storage.load(owner)
    : policy === FEED_POLICY_V1
      ? await storage.batch(owner, seed)
      : await storage.batch(owner, seed, false, policy);
  if (
    !current ||
    current.fingerprint !== fingerprint ||
    Date.parse(current.expires_at) <= Date.now()
  )
    throw new FeedChangedError();
  if (
    !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(current.id) ||
    !Number.isFinite(Date.parse(current.expires_at)) ||
    current.basis !== basis ||
    current.limited !== limited ||
    !Array.isArray(current.items) ||
    current.items.length > FEED_POOL_LIMIT
  )
    throw new TypeError('Invalid stored feed.');
  // The random stored batch ID binds cursors across sessions without retaining a
  // session key. Identity and SQL ownership are independently rechecked per page.
  const token = await digest({ owner, id: current.id, fingerprint });
  if (prior && (prior.batch !== token || prior.offset >= ranked.length))
    throw new FeedChangedError();
  let previous = -1;
  const ids = new Set<string>();
  for (const item of current.items) {
    const expected = ranked[item.position];
    if (
      !Number.isInteger(item.position) ||
      item.position <= previous ||
      !expected ||
      expected.resource.id !== item.id ||
      expected.reason.subject !== item.subject ||
      ids.has(item.id)
    )
      throw new TypeError('Invalid stored feed item.');
    previous = item.position;
    ids.add(item.id);
  }
  const excluded = new Set(input.excluded ?? []);
  const remaining = current.items.filter(
    (item) => item.position >= (prior?.offset ?? 0) && !excluded.has(item.id),
  );
  const selected = remaining.slice(0, FEED_PAGE_LIMIT);
  const last = selected.at(-1);
  return {
    items: selected.map((item) => ranked[item.position]!),
    next_cursor:
      last && remaining.length > selected.length
        ? encodeFeedCursor(token, last.position + 1)
        : null,
    basis,
    limited,
  };
}

/** Fixed policy, curated order breaks ties. No random, learned or inferred interests. */
export function rankFeed(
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
    const last = recent.at(-1)?.resource.topic;
    const avoid =
      last &&
      recent.at(-2)?.resource.topic === last &&
      remaining.some((x) => x.resource.topic !== last)
        ? last
        : null;
    let best = -1,
      score = -Infinity;
    for (let i = 0; i < remaining.length; i++) {
      const item = remaining[i]!;
      if (item.resource.topic === avoid) continue;
      const value =
        item.relevance -
        3 *
          recent.filter((x) => x.resource.topic === item.resource.topic)
            .length -
        recent.filter((x) => x.resource.kind === item.resource.kind).length;
      if (value > score) {
        best = i;
        score = value;
      }
    }
    const item = remaining.splice(best, 1)[0]!;
    result.push({
      resource: item.resource,
      reason: item.subject
        ? { kind: 'interest', subject: item.subject }
        : { kind: 'explore', subject: null },
    });
  }
  return result;
}

/**
 * Policy v2 ranker (`interest-pool-v2`): preserves v1 relevance weights and
 * subject/format diversity while adding gentle publisher diversity (`-1` per
 * recent repeat, `-1.5` soft back-to-back avoidance).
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
export class FeedChangedError extends Error {
  readonly code = 'FEED_CHANGED';
  constructor() {
    super('Refresh this selection.');
  }
}
export async function feedPage(
  resources: readonly CatalogEntry[],
  preferences: unknown,
  owner: string,
  raw: FeedRequest | null,
  sessionKey: string,
  limited = false,
): Promise<FeedPage> {
  const input = feedInput(raw);
  if (!input || !sessionKey || !/^[A-Za-z0-9_-]{1,128}$/.test(owner))
    throw new TypeError('Invalid feed request.');
  const ranked = rankFeed(resources, preferences, input);
  const preferencesValue = interestUpdateV2(preferences) ?? {
    status: 'not_started',
    subjects: [],
  };
  // A freshness/account binding, not an authorization token. Every page rechecks identity.
  // Use the already verified opaque credential as the per-session HMAC key.
  // No new server secret or stored batch; cursors reveal neither preferences nor identity.
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(sessionKey),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const digest = await crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(
      JSON.stringify({
        policy: 'subjects-v1',
        owner,
        preferences: preferencesValue,
        resources,
        limited,
        subject: input.subject ?? null,
        kind: input.kind ?? null,
        q: input.q ?? null,
      }),
    ),
  );
  const batch = [...new Uint8Array(digest)]
    .map((x) => x.toString(16).padStart(2, '0'))
    .join('');
  const prior = input.cursor ? decodeFeedCursor(input.cursor) : null;
  if (prior && (prior.batch !== batch || prior.offset >= ranked.length))
    throw new FeedChangedError();
  let offset = prior?.offset ?? 0;
  const excluded = new Set(input.excluded ?? []);
  const items: FeedItem[] = [];
  while (offset < ranked.length && items.length < FEED_PAGE_LIMIT) {
    const item = ranked[offset++]!;
    if (!excluded.has(item.resource.id)) items.push(item);
  }
  while (offset < ranked.length && excluded.has(ranked[offset]!.resource.id))
    offset++;
  return {
    items,
    next_cursor:
      offset < ranked.length ? encodeFeedCursor(batch, offset) : null,
    basis: preferencesValue.subjects.length
      ? ranked.some((x) => x.reason.kind === 'interest')
        ? 'interests'
        : 'no_matches'
      : 'cold_start',
    limited,
  };
}
