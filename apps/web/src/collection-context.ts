import { topics, type Topic } from './discover.ts';
import type { CollectionView } from './resource-navigation';
import {
  catalogKinds,
  catalogQuery,
  type CatalogKind,
  type CatalogPageInput,
} from '@polymatik/domain-types/catalog-v2';

export const COLLECTION_CONTEXT_KEY = 'polymatik.preview.collection-context.v1';
export const MAX_COLLECTION_QUERY = 200;
export type CollectionFilters = {
  topic: Topic;
  query: string;
  kind?: CatalogKind;
};
// Account Library is a private route, not a browser-persisted catalog filter.
type FilterView = Exclude<CollectionView, 'account-library'>;
export type CollectionContext = Record<FilterView, CollectionFilters>;
const views = ['discover', 'search', 'library'] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function emptyCollectionContext(): CollectionContext {
  return {
    discover: { topic: 'All subjects', query: '' },
    search: { topic: 'All subjects', query: '' },
    library: { topic: 'All subjects', query: '' },
  };
}

/** Only an old Search link opts into these filters; ordinary Discover stays intact. */
export function restoreLegacySearch(
  context: CollectionContext,
): CollectionContext {
  return { ...context, discover: { ...context.search } };
}

/** Reset only the active view; saves and session dismissals are separate choices. */
export function resetCollectionFilters(
  context: CollectionContext,
  view: FilterView,
): CollectionContext {
  return { ...context, [view]: { topic: 'All subjects', query: '' } };
}

/** Optional per-tab context; expanded searches go only to our own catalog API. */
export function readCollectionContext(
  store: Pick<Storage, 'getItem'>,
): CollectionContext {
  try {
    const raw = store.getItem(COLLECTION_CONTEXT_KEY);
    if (!raw || raw.length > 4096) return emptyCollectionContext();
    const value: unknown = JSON.parse(raw);
    if (!isRecord(value) || value.version !== 1 || !isRecord(value.views))
      return emptyCollectionContext();
    const context = emptyCollectionContext();
    for (const view of views) {
      const filters = value.views[view];
      if (
        !isRecord(filters) ||
        !topics.some((topic) => topic === filters.topic) ||
        typeof filters.query !== 'string' ||
        filters.query.length > MAX_COLLECTION_QUERY ||
        (filters.kind !== undefined &&
          !catalogKinds.some((kind) => kind === filters.kind))
      )
        return emptyCollectionContext();
      context[view] = {
        topic: filters.topic as Topic,
        query: filters.query,
        ...(filters.kind ? { kind: filters.kind as CatalogKind } : {}),
      };
    }
    return context;
  } catch {
    return emptyCollectionContext();
  }
}

/** The same filter signature drives public pages and private ranked requests. */
export function collectionFilterInput(
  filters: CollectionFilters,
): CatalogPageInput {
  return {
    ...(filters.topic !== 'All subjects' ? { subject: filters.topic } : {}),
    ...(filters.kind ? { kind: filters.kind } : {}),
    ...(filters.query.trim() ? { q: filters.query.trim() } : {}),
  };
}

/** Null means no URL override; an invalid explicit selection safely clears it. */
export function readFilterLocation(
  params: URLSearchParams,
): CollectionFilters | null {
  const keys = ['subject', 'kind', 'q'];
  if (!keys.some((key) => params.has(key))) return null;
  const empty = emptyCollectionContext().discover;
  if (keys.some((key) => params.getAll(key).length > 1)) return empty;
  const topic = params.get('subject') ?? 'All subjects';
  const kind = params.get('kind');
  const query = (params.get('q') ?? '').trim();
  if (
    !topics.some((value) => value === topic) ||
    (kind !== null && !catalogKinds.some((value) => value === kind)) ||
    query.length > MAX_COLLECTION_QUERY
  )
    return empty;
  return {
    topic: topic as Topic,
    query,
    ...(kind ? { kind: kind as CatalogKind } : {}),
  };
}

/** Build a local-only collection destination, never forward arbitrary query keys. */
export function filterLocationHref(
  view: 'discover' | 'library' | 'search',
  filters: CollectionFilters,
  feed: 'all' | 'for-you' = 'all',
) {
  const params = new URLSearchParams();
  const input = collectionFilterInput(filters);
  if (!input.subject && !input.kind && !input.q && feed !== 'for-you')
    return `/#${view}`;
  if (input.subject) params.set('subject', input.subject);
  if (input.kind) params.set('kind', input.kind);
  // A filtered link carries an explicit empty search instead of inheriting one.
  params.set('q', input.q ?? '');
  if (feed === 'for-you' && view === 'discover') params.set('feed', feed);
  return `/?${params}#${view}`;
}

export type CatalogPosition = { page: number; cursors: (string | null)[] };
const positionKey = 'polymatik.public-catalog.position.v1';
function isCatalogPosition(
  value: unknown,
  filters: CollectionFilters,
): value is CatalogPosition {
  if (
    !isRecord(value) ||
    !Number.isInteger(value.page) ||
    typeof value.page !== 'number' ||
    !Array.isArray(value.cursors) ||
    value.cursors.length < 1 ||
    value.cursors.length > 256 ||
    value.page < 0 ||
    value.page >= value.cursors.length ||
    value.cursors[0] !== null ||
    new Set(value.cursors).size !== value.cursors.length
  )
    return false;
  try {
    for (const cursor of value.cursors.slice(1)) {
      if (typeof cursor !== 'string' || cursor.length > 1024) return false;
      const params = new URLSearchParams();
      for (const [key, item] of Object.entries(collectionFilterInput(filters)))
        params.set(key, String(item));
      params.set('cursor', cursor);
      catalogQuery(params);
    }
    return true;
  } catch {
    return false;
  }
}

/** Public browsing only: never persist an account selection or a session token. */
export function readCatalogPosition(
  store: Pick<Storage, 'getItem'>,
  filters: CollectionFilters,
): CatalogPosition | null {
  try {
    const raw = store.getItem(positionKey);
    if (!raw || raw.length > 131072) return null;
    const value: unknown = JSON.parse(raw);
    if (
      !isRecord(value) ||
      value.version !== 1 ||
      JSON.stringify(value.filters) !==
        JSON.stringify(collectionFilterInput(filters)) ||
      !isCatalogPosition(value, filters)
    )
      return null;
    return { page: value.page, cursors: value.cursors };
  } catch {
    return null;
  }
}

export function writeCatalogPosition(
  store: Pick<Storage, 'setItem'>,
  filters: CollectionFilters,
  position: CatalogPosition,
): boolean {
  try {
    if (!isCatalogPosition(position, filters)) return false;
    const raw = JSON.stringify({
      version: 1,
      filters: collectionFilterInput(filters),
      page: position.page,
      cursors: position.cursors,
    });
    if (raw.length > 131072) return false;
    store.setItem(positionKey, raw);
    return true;
  } catch {
    return false;
  }
}

/** Failure affects optional restoration only; never mutate device Library saves. */
export function writeCollectionContext(
  store: Pick<Storage, 'setItem'>,
  context: CollectionContext,
): boolean {
  try {
    store.setItem(
      COLLECTION_CONTEXT_KEY,
      JSON.stringify({ version: 1, views: context }),
    );
    return true;
  } catch {
    return false;
  }
}
