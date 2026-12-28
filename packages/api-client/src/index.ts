import {
  evidenceInput,
  isEvidenceResponse,
  type EvidenceInput,
} from '@polymatik/domain-types/evidence';
import type {
  ApiError,
  Health,
  Me,
  paths,
  PreviewResource,
  ResourceList,
} from '@polymatik/domain-types';
import { resources } from '@polymatik/domain-types/discovery-preview';
import {
  studyInput,
  studyId,
  isNoteResult,
  isQueueResult,
  type NoteUpdate,
  type QueueUpdate,
} from '@polymatik/domain-types/study';
import {
  learnPathId,
  learnPathInput,
  isLearnPathResult,
  type LearnPathUpdate,
} from '@polymatik/domain-types/learn-account';
import {
  isMemoryDeleteResult,
  isMemoryItem,
  isMemoryListSnapshot,
  isMemorySettingsSnapshot,
  memoryCreateInput,
  memoryDeleteInput,
  memoryId,
  memoryPatchInput,
  memorySettingsInput,
  type MemoryCreateInput,
  type MemoryDeleteInput,
  type MemoryDeleteResult,
  type MemoryItem,
  type MemoryListSnapshot,
  type MemoryPatchInput,
  type MemorySettingsSnapshot,
  type MemorySettingsUpdate,
} from '@polymatik/domain-types/memory';
import {
  ACCOUNT_EXPORT_MAX_BYTES,
  accountDeleteInput,
  isAccountExportArchive,
  isAccountPurgeResult,
  type AccountDeleteInput,
  type AccountExportArchive,
  type AccountPurgeResult,
} from '@polymatik/domain-types/privacy';
import {
  isShelfDeleteResult,
  isShelfListSnapshot,
  isShelfSummary,
  shelfContentId,
  shelfCreateInput,
  shelfDeleteInput,
  shelfId,
  shelfItemAddInput,
  shelfItemRemoveInput,
  shelfRenameInput,
  type ShelfCreateInput,
  type ShelfDeleteInput,
  type ShelfItemAddInput,
  type ShelfItemRemoveInput,
  type ShelfRenameInput,
} from '@polymatik/domain-types/shelves';
import {
  feedInput,
  isFeedPageForRequest,
  type FeedPage,
  type FeedRequest,
  dismissalQuery,
  isDismissalPage,
  isDismissalChange,
  type FeedDismissalPage,
  type FeedDismissalChange,
} from '@polymatik/domain-types/feed';
import { isCatalogResource } from '@polymatik/domain-types/catalog-resource';
import { readBoundedBody } from '@polymatik/domain-types/bounded-body';
import {
  catalogSearch,
  catalogQuery,
  isCatalogEntry,
  isCatalogPageForQuery,
  type CatalogPage,
  type CatalogPageInput,
} from '@polymatik/domain-types/catalog-v2';
import {
  isInterests,
  interestUpdate,
  type InterestUpdate,
} from '@polymatik/domain-types/interests';
import {
  librarySearch,
  LIBRARY_PAGE_LIMIT,
  isLibraryPage,
  isLibraryChange,
  interestUpdateV2,
  isInterestsV2,
  type LibraryPageInput,
  type InterestUpdateV2,
  type AccountLibraryPage,
  type AccountLibraryChange,
} from '@polymatik/domain-types/account-v2';

export type { ApiError, Health, Me } from '@polymatik/domain-types';
type Result<T> = { data: T; error?: never } | { data?: never; error: ApiError };
export type ApiClientOptions = {
  baseUrl: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
  allowInsecureHttp?: boolean;
};
const object = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isHealth = (value: unknown): value is Health =>
  object(value) &&
  Object.keys(value).length === 3 &&
  value.status === 'ok' &&
  value.service === 'polymatik-api' &&
  typeof value.version === 'string' &&
  value.version.length > 0;
const isMe = (value: unknown): value is Me =>
  object(value) &&
  Object.keys(value).length === 1 &&
  typeof value.user_id === 'string' &&
  value.user_id.length > 0 &&
  value.user_id.length <= 128;
const isResource = isCatalogResource;
const isResourceList = (value: unknown): value is ResourceList =>
  object(value) &&
  Object.keys(value).length === 1 &&
  Array.isArray(value.items) &&
  value.items.length <= resources.length &&
  value.items.every(isResource) &&
  new Set(value.items.map((item: PreviewResource) => item.id)).size ===
    value.items.length;
const isError = (value: unknown): value is ApiError =>
  object(value) &&
  Object.keys(value).length === 1 &&
  object(value.error) &&
  Object.keys(value.error).length === 4 &&
  typeof value.error.code === 'string' &&
  value.error.code.length > 0 &&
  typeof value.error.message === 'string' &&
  value.error.message.length > 0 &&
  typeof value.error.request_id === 'string' &&
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(
    value.error.request_id,
  ) &&
  typeof value.error.retryable === 'boolean';

// Generated contract types, with native fetch for browser and Expo compatibility.
export function createApiClient(options: ApiClientOptions) {
  const base = new URL(options.baseUrl);
  if (
    !['http:', 'https:'].includes(base.protocol) ||
    base.username ||
    base.password ||
    base.search ||
    base.hash ||
    !['', '/'].includes(base.pathname)
  ) {
    throw new TypeError(
      'API base URL must be an HTTP(S) origin without credentials.',
    );
  }
  if (base.protocol === 'http:' && !options.allowInsecureHttp) {
    throw new TypeError('HTTP requires an explicit local-development opt-in.');
  }
  const timeoutMs = options.timeoutMs ?? 10_000;
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0 || timeoutMs > 60_000) {
    throw new TypeError('API timeout must be between 0 and 60000ms.');
  }
  async function get<T>(
    path:
      | Extract<keyof paths, string>
      | `/v1/resources/${string}`
      | `/v2/resources?${string}`
      | `/v2/resources/${string}`
      | '/v1/library'
      | '/v1/interests'
      | `/v1/library/${string}`
      | `/v2/library?${string}`
      | `/v2/feed/dismissals?${string}`
      | `/v2/feed/dismissals/${string}`
      | `/v2/library/${string}`
      | `/v2/study/notes/${string}`
      | `/v2/learn/paths/${string}`
      | '/v2/memory'
      | '/v2/memory/settings'
      | '/v2/memory/items'
      | `/v2/memory/items/${string}`
      | '/v2/account/export'
      | '/v2/account/delete'
      | '/v2/shelves'
      | `/v2/shelves/${string}`
      | `/v2/shelves/${string}/items`
      | `/v2/shelves/${string}/items/${string}`,
    validate: (value: unknown) => value is T,
    signal?: AbortSignal,
    token?: string,
    method: 'GET' | 'PUT' | 'DELETE' | 'POST' | 'PATCH' = 'GET',
    body?:
      | InterestUpdate
      | InterestUpdateV2
      | FeedRequest
      | EvidenceInput
      | NoteUpdate
      | QueueUpdate
      | LearnPathUpdate
      | MemorySettingsUpdate
      | MemoryCreateInput
      | MemoryPatchInput
      | MemoryDeleteInput
      | AccountDeleteInput
      | ShelfCreateInput
      | ShelfRenameInput
      | ShelfDeleteInput
      | ShelfItemAddInput
      | ShelfItemRemoveInput,
    maxBytes = 64 * 1024,
  ): Promise<Result<T>> {
    const controller = new AbortController();
    const abort = () => controller.abort();
    if (signal?.aborted) controller.abort();
    signal?.addEventListener('abort', abort, { once: true });
    const timer = setTimeout(abort, timeoutMs);
    try {
      const response = await (options.fetch ?? fetch)(
        new URL(path, base).href,
        {
          method,
          headers: {
            accept: 'application/json',
            ...(token ? { authorization: `Bearer ${token}` } : {}),
            ...(body ? { 'content-type': 'application/json' } : {}),
          },
          credentials: 'omit',
          ...(body ? { body: JSON.stringify(body) } : {}),
          // Workers supports manual/follow, while browsers may return an opaque
          // redirect. Reject both forms below without contacting a destination.
          redirect: 'manual',
          signal: controller.signal,
        },
      );
      if (
        response.type === 'opaqueredirect' ||
        (response.status >= 300 && response.status < 400)
      ) {
        throw new TypeError('API redirects are not allowed.');
      }
      if (!response.body) throw new TypeError('Missing API response body.');
      const value: unknown = JSON.parse(
        new TextDecoder().decode(
          await readBoundedBody(response.body, maxBytes, controller.signal),
        ),
      );
      if (response.ok && validate(value)) return { data: value };
      if (!response.ok && isError(value)) return { error: value };
      throw new TypeError('API response does not match its contract.');
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
    }
  }
  function setSaved(
    id: string,
    method: 'PUT' | 'DELETE',
    token?: string,
    signal?: AbortSignal,
  ) {
    if (!/^[a-z][a-z0-9-]{0,47}$/.test(id))
      throw new TypeError('Invalid resource ID.');
    return get(
      `/v1/library/${encodeURIComponent(id)}`,
      isResourceList,
      signal,
      token,
      method,
    );
  }
  return {
    studyNote: (
      id: string,
      update?: NoteUpdate,
      token?: string,
      signal?: AbortSignal,
    ) => {
      if (!studyId(id)) throw new TypeError('Invalid lesson identity.');
      return get(
        `/v2/study/notes/${id}`,
        (v): v is import('@polymatik/domain-types/study').StudySnapshot =>
          isNoteResult(v, update),
        signal,
        token,
        update ? 'PUT' : 'GET',
        update ? studyInput(update, 'note') : undefined,
      );
    },
    studyQueue: (update?: QueueUpdate, token?: string, signal?: AbortSignal) =>
      get(
        '/v2/study/queue',
        (v): v is import('@polymatik/domain-types/study').QueueSnapshot =>
          isQueueResult(v, update),
        signal,
        token,
        update ? 'PUT' : 'GET',
        update ? studyInput(update, 'queue') : undefined,
      ),
    learnPath: (
      id: string,
      update?: LearnPathUpdate,
      token?: string,
      signal?: AbortSignal,
    ) => {
      if (!learnPathId(id))
        throw new TypeError('Invalid learning path identity.');
      return get(
        `/v2/learn/paths/${id}`,
        (
          v,
        ): v is import('@polymatik/domain-types/learn-account').LearnPathSnapshot =>
          isLearnPathResult(v, update),
        signal,
        token,
        update ? 'PUT' : 'GET',
        update ? learnPathInput(update) : undefined,
      );
    },
    memoryList: (token?: string, signal?: AbortSignal) =>
      get(
        '/v2/memory',
        (v): v is MemoryListSnapshot => isMemoryListSnapshot(v),
        signal,
        token,
      ),
    updateMemorySettings: (
      update: MemorySettingsUpdate,
      token?: string,
      signal?: AbortSignal,
    ) =>
      get(
        '/v2/memory/settings',
        (v): v is MemorySettingsSnapshot => isMemorySettingsSnapshot(v),
        signal,
        token,
        'PUT',
        memorySettingsInput(update),
      ),
    createMemoryItem: (
      input: MemoryCreateInput,
      token?: string,
      signal?: AbortSignal,
    ) =>
      get(
        '/v2/memory/items',
        (v): v is MemoryItem => isMemoryItem(v),
        signal,
        token,
        'POST',
        memoryCreateInput(input),
      ),
    patchMemoryItem: (
      id: string,
      input: MemoryPatchInput,
      token?: string,
      signal?: AbortSignal,
    ) => {
      if (!memoryId(id)) throw new TypeError('Invalid memory identity.');
      return get(
        `/v2/memory/items/${id}`,
        (v): v is MemoryItem => isMemoryItem(v),
        signal,
        token,
        'PATCH',
        memoryPatchInput(input),
      );
    },
    deleteMemoryItem: (
      id: string,
      input: MemoryDeleteInput,
      token?: string,
      signal?: AbortSignal,
    ) => {
      if (!memoryId(id)) throw new TypeError('Invalid memory identity.');
      return get(
        `/v2/memory/items/${id}`,
        (v): v is MemoryDeleteResult => isMemoryDeleteResult(v),
        signal,
        token,
        'DELETE',
        memoryDeleteInput(input),
      );
    },
    exportAccount: (token?: string, signal?: AbortSignal) =>
      get(
        '/v2/account/export',
        (v): v is AccountExportArchive => isAccountExportArchive(v),
        signal,
        token,
        'GET',
        undefined,
        ACCOUNT_EXPORT_MAX_BYTES,
      ),
    deleteAccount: (
      input: AccountDeleteInput,
      token?: string,
      signal?: AbortSignal,
    ) =>
      get(
        '/v2/account/delete',
        (v): v is AccountPurgeResult => isAccountPurgeResult(v),
        signal,
        token,
        'POST',
        accountDeleteInput(input),
      ),
    feedDismissals: (cursor?: string, token?: string, signal?: AbortSignal) => {
      const params = new URLSearchParams(
        cursor !== undefined ? { cursor } : {},
      );
      const after = dismissalQuery(params);
      return get(
        params.size ? `/v2/feed/dismissals?${params}` : '/v2/feed/dismissals',
        (v): v is FeedDismissalPage => isDismissalPage(v, after),
        signal,
        token,
      );
    },
    changeFeedDismissal: (
      id: string,
      dismissed: boolean,
      token?: string,
      signal?: AbortSignal,
    ) => {
      if (!/^[a-z][a-z0-9-]{0,47}$/.test(id) || typeof dismissed !== 'boolean')
        throw new TypeError('Invalid set-aside change.');
      return get(
        `/v2/feed/dismissals/${encodeURIComponent(id)}`,
        (v): v is FeedDismissalChange =>
          isDismissalChange(v) && v.id === id && v.dismissed === dismissed,
        signal,
        token,
        dismissed ? 'PUT' : 'DELETE',
      );
    },
    feed: (input: FeedRequest = {}, token?: string, signal?: AbortSignal) => {
      const body = feedInput(input);
      if (!body) throw new TypeError('Invalid feed request.');
      return get(
        '/v2/feed',
        (value): value is FeedPage => isFeedPageForRequest(value, body),
        signal,
        token,
        'POST',
        body,
      );
    },
    libraryPage: (
      input: LibraryPageInput = {},
      token?: string,
      signal?: AbortSignal,
    ) => {
      const params = librarySearch(input);
      return get(
        `/v2/library?${params}`,
        (value): value is AccountLibraryPage =>
          isLibraryPage(value) &&
          value.items.length <=
            Number(params.get('limit') ?? LIBRARY_PAGE_LIMIT),
        signal,
        token,
      );
    },
    changeLibrary: async (
      id: string,
      saved: boolean,
      token?: string,
      signal?: AbortSignal,
    ) => {
      if (!/^[a-z][a-z0-9-]{0,47}$/.test(id))
        throw new TypeError('Invalid resource ID.');
      return get(
        `/v2/library/${encodeURIComponent(id)}`,
        (value): value is AccountLibraryChange =>
          isLibraryChange(value) && value.saved === saved,
        signal,
        token,
        saved ? 'PUT' : 'DELETE',
      );
    },
    interestsV2: (token?: string, signal?: AbortSignal) =>
      get('/v2/interests', isInterestsV2, signal, token),
    updateInterestsV2: (
      value: InterestUpdateV2,
      token?: string,
      signal?: AbortSignal,
    ) => {
      const parsed = interestUpdateV2(value);
      if (!parsed) throw new TypeError('Invalid subject choices.');
      return get('/v2/interests', isInterestsV2, signal, token, 'PUT', parsed);
    },
    resetInterestsV2: (token?: string, signal?: AbortSignal) =>
      get('/v2/interests', isInterestsV2, signal, token, 'DELETE'),
    evidence: (input: EvidenceInput, token?: string, signal?: AbortSignal) => {
      const value = evidenceInput(input);
      if (!value) throw new TypeError('Invalid resource question.');
      return get(
        '/v2/evidence/search',
        (
          page,
        ): page is import('@polymatik/domain-types/evidence').EvidenceResponse =>
          isEvidenceResponse(page, value.resource_id),
        signal,
        token,
        'POST',
        value,
      );
    },
    shelvesList: (token?: string, signal?: AbortSignal) =>
      get('/v2/shelves', isShelfListSnapshot, signal, token),
    createShelf: (
      input: ShelfCreateInput,
      token?: string,
      signal?: AbortSignal,
    ) =>
      get(
        '/v2/shelves',
        isShelfSummary,
        signal,
        token,
        'POST',
        shelfCreateInput(input),
      ),
    renameShelf: (
      id: string,
      input: ShelfRenameInput,
      token?: string,
      signal?: AbortSignal,
    ) => {
      if (!shelfId(id)) throw new TypeError('Invalid shelf ID.');
      return get(
        `/v2/shelves/${id}`,
        isShelfSummary,
        signal,
        token,
        'PATCH',
        shelfRenameInput(input),
      );
    },
    deleteShelf: (
      id: string,
      input: ShelfDeleteInput,
      token?: string,
      signal?: AbortSignal,
    ) => {
      if (!shelfId(id)) throw new TypeError('Invalid shelf ID.');
      return get(
        `/v2/shelves/${id}`,
        isShelfDeleteResult,
        signal,
        token,
        'DELETE',
        shelfDeleteInput(input),
      );
    },
    addShelfItem: (
      id: string,
      input: ShelfItemAddInput,
      token?: string,
      signal?: AbortSignal,
    ) => {
      if (!shelfId(id)) throw new TypeError('Invalid shelf ID.');
      return get(
        `/v2/shelves/${id}/items`,
        isShelfSummary,
        signal,
        token,
        'POST',
        shelfItemAddInput(input),
      );
    },
    removeShelfItem: (
      id: string,
      contentId: string,
      input: ShelfItemRemoveInput,
      token?: string,
      signal?: AbortSignal,
    ) => {
      if (!shelfId(id) || !shelfContentId(contentId)) {
        throw new TypeError('Invalid shelf item.');
      }
      return get(
        `/v2/shelves/${id}/items/${encodeURIComponent(contentId)}`,
        isShelfSummary,
        signal,
        token,
        'DELETE',
        shelfItemRemoveInput(input),
      );
    },
    health: (signal?: AbortSignal) => get('/v1/health', isHealth, signal),
    // Server adapters may supply the session cookie through their trusted fetch.
    me: (token?: string, signal?: AbortSignal) =>
      get('/v1/me', isMe, signal, token),
    resources: (signal?: AbortSignal) =>
      get('/v1/resources', isResourceList, signal),
    catalogPage: (input: CatalogPageInput = {}, signal?: AbortSignal) => {
      const search = catalogSearch(input);
      const query = catalogQuery(search);
      return get(
        `/v2/resources?${search.toString()}`,
        (value): value is CatalogPage => isCatalogPageForQuery(value, query),
        signal,
      );
    },
    catalogResource: async (id: string, signal?: AbortSignal) => {
      if (!/^[a-z][a-z0-9-]{0,47}$/.test(id))
        throw new TypeError('Invalid resource ID.');
      // Public aliases intentionally resolve to the canonical ID in the body.
      return get(
        `/v2/resources/${encodeURIComponent(id)}`,
        isCatalogEntry,
        signal,
      );
    },
    library: (token?: string, signal?: AbortSignal) =>
      get('/v1/library', isResourceList, signal, token),
    interests: (token?: string, signal?: AbortSignal) =>
      get('/v1/interests', isInterests, signal, token),
    updateInterests: (
      value: InterestUpdate,
      token?: string,
      signal?: AbortSignal,
    ) => {
      const parsed = interestUpdate(value);
      if (!parsed) throw new TypeError('Invalid subject choices.');
      return get('/v1/interests', isInterests, signal, token, 'PUT', parsed);
    },
    resetInterests: (token?: string, signal?: AbortSignal) =>
      get('/v1/interests', isInterests, signal, token, 'DELETE'),
    saveResource: async (id: string, token?: string, signal?: AbortSignal) =>
      setSaved(id, 'PUT', token, signal),
    removeResource: async (id: string, token?: string, signal?: AbortSignal) =>
      setSaved(id, 'DELETE', token, signal),
    resource: async (id: string, signal?: AbortSignal) => {
      if (!/^[a-z][a-z0-9-]{0,47}$/.test(id))
        throw new TypeError('Invalid resource ID.');
      const result = await get(
        `/v1/resources/${encodeURIComponent(id)}`,
        isResource,
        signal,
      );
      if (result.data && result.data.id !== id)
        throw new TypeError(
          'API resource identity does not match its contract.',
        );
      return result;
    },
  };
}
