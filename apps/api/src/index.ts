import type {
  ApiError,
  Health,
  Me,
  PreviewResource,
} from '@polymatik/domain-types';
import type { CatalogRepository } from './catalog';
import {
  evidenceBody,
  isEvidenceResponse,
  type EvidenceResponse,
} from '@polymatik/domain-types/evidence';
import {
  EvidenceServiceError,
  type evidenceGateway,
} from './evidence-gateway.ts';
import type { CatalogV2Repository } from './catalog-v2';
import {
  catalogQuery,
  isCatalogEntry,
  isCatalogPageForQuery,
  type CatalogPage,
  type CatalogEntry,
  type CatalogSubject,
} from '@polymatik/domain-types/catalog-v2';
import type { LibraryRepository } from './library';
import type { InterestsRepository, InterestsV2Repository } from './interests';
import type { LibraryV2Repository } from './library-v2';
import { StudyError, type StudyRepository } from './study.ts';
import { LearnError, type LearnRepository } from './learn-storage.ts';
import { MemoryError, type MemoryRepository } from './memory-storage.ts';
import type { PrivacyRepository } from './privacy-storage.ts';
import { ShelfError, type ShelfRepository } from './shelf-storage.ts';
import {
  isShelfDeleteResult,
  isShelfListSnapshot,
  isShelfSummary,
  shelfBody,
  shelfCreateInput,
  shelfDeleteInput,
  shelfItemAddInput,
  shelfItemRemoveInput,
  shelfRenameInput,
  shelfTarget,
  type ShelfCreateInput,
  type ShelfDeleteInput,
  type ShelfDeleteResult,
  type ShelfItemAddInput,
  type ShelfItemRemoveInput,
  type ShelfListSnapshot,
  type ShelfRenameInput,
  type ShelfSummary,
} from '@polymatik/domain-types/shelves';
import {
  ACCOUNT_EXPORT_MAX_BYTES,
  accountDeleteBody,
  isAccountExportArchive,
  isAccountPurgeResult,
  privacyTarget,
  type AccountExportArchive,
  type AccountPurgeResult,
} from '@polymatik/domain-types/privacy';
import {
  isMemoryDeleteResult,
  isMemoryItem,
  isMemoryListSnapshot,
  isMemorySettingsSnapshot,
  memoryBody,
  memoryCreateInput,
  memoryDeleteInput,
  memoryPatchInput,
  memorySettingsInput,
  memoryTarget,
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
  learnPathTarget,
  learnPathBody,
  isLearnPathSnapshot,
  type LearnPathSnapshot,
  type LearnPathUpdate,
} from '@polymatik/domain-types/learn-account';
import {
  studyTarget,
  studyBody,
  isStudySnapshot,
  isQueueSnapshot,
  type StudySnapshot,
  type QueueSnapshot,
  type NoteUpdate,
  type QueueUpdate,
} from '@polymatik/domain-types/study';
import {
  feedRequestBody,
  isFeedPage,
  type FeedPage,
  type FeedRequest,
  dismissalQuery,
  isDismissalPage,
  isDismissalChange,
  type FeedDismissalPage,
  type FeedDismissalChange,
} from '@polymatik/domain-types/feed';
import {
  DismissalLimitError,
  type postgresFeedStorage,
} from './feed-storage.ts';
import {
  FEED_POLICY_V1,
  persistedFeedPage,
  FeedChangedError,
  type FeedBatchStorage,
  type FeedRankingPolicy,
} from './feed.ts';
import {
  libraryQuery,
  isLibraryPage,
  isLibraryChange,
  isInterestsV2,
  type AccountLibraryPage,
  type AccountLibraryChange,
  type InterestsV2,
} from '@polymatik/domain-types/account-v2';
import {
  interestsInput,
  isInterests,
  type Interests,
} from '@polymatik/domain-types/interests';
import {
  libraryTarget,
  libraryBodyError,
} from '@polymatik/domain-types/library-request';
import {
  getResource,
  resources,
} from '@polymatik/domain-types/discovery-preview';

export type Principal = Readonly<{ userId: string; scopes: readonly string[] }>;
type RequestLog = {
  request_id: string;
  route: string;
  status: number;
  duration_ms: number;
};
type Options = {
  evidence?: ReturnType<typeof evidenceGateway>;
  allowedOrigins?: readonly string[];
  // Server-only dependency. Never selected through an HTTP header or environment flag.
  verifyBearer?: (token: string) => Promise<Principal | null>;
  verifySession?: (headers: Headers) => Promise<Principal | null>;
  catalog?: CatalogRepository;
  catalogV2?: CatalogV2Repository;
  library?: LibraryRepository;
  libraryV2?: LibraryV2Repository;
  study?: StudyRepository;
  learn?: LearnRepository;
  memory?: MemoryRepository;
  privacy?: PrivacyRepository;
  shelves?: ShelfRepository;
  interests?: InterestsRepository;
  interestsV2?: InterestsV2Repository;
  feedPolicy?: FeedRankingPolicy;
  feedCandidates?: (
    input: FeedRequest,
    interests?: readonly CatalogSubject[],
  ) => Promise<{ items: CatalogEntry[]; limited: boolean }>;
  feedStorage?: FeedBatchStorage;
  feedDismissals?: Pick<
    ReturnType<typeof postgresFeedStorage>,
    'dismissalPage' | 'setDismissed'
  >;
  log?: (entry: RequestLog) => void;
};

export function createApi(options: Options = {}) {
  return {
    async fetch(request: Request): Promise<Response> {
      const started = Date.now();
      const requestId = crypto.randomUUID();
      const url = new URL(request.url);
      const resourceMatch = /^\/v1\/resources\/([^/]+)$/.exec(url.pathname);
      const resourceV2Match = /^\/v2\/resources\/([^/]+)$/.exec(url.pathname);
      const catalogV2Route =
        url.pathname === '/v2/resources' || resourceV2Match !== null;
      const expandedLibrary = libraryTarget(url.pathname, '/v2/library');
      const libraryV2Route = expandedLibrary.kind !== 'missing';
      const library = libraryV2Route
        ? expandedLibrary
        : libraryTarget(url.pathname, '/v1/library');
      const libraryRoute = library.kind !== 'missing';
      const interestsV2Route = url.pathname === '/v2/interests';
      const study = studyTarget(url.pathname, '/v2/study');
      const studyRoute = study.kind !== 'missing';
      const learn = learnPathTarget(url.pathname, '/v2/learn');
      const learnRoute = learn.kind !== 'missing';
      const memory = memoryTarget(url.pathname, '/v2/memory');
      const memoryRoute = memory.kind !== 'missing';
      const privacy = privacyTarget(url.pathname, '/v2/account');
      const privacyRoute = privacy.kind !== 'missing';
      const shelf = shelfTarget(url.pathname, '/v2/shelves');
      const shelfRoute = shelf.kind !== 'missing';
      const feedRoute = url.pathname === '/v2/feed';
      const evidenceRoute = url.pathname === '/v2/evidence/search';
      const dismissal = libraryTarget(url.pathname, '/v2/feed/dismissals');
      const dismissalRoute = dismissal.kind !== 'missing';
      const interestsRoute =
        url.pathname === '/v1/interests' || interestsV2Route;
      const privateRoute =
        studyRoute ||
        learnRoute ||
        memoryRoute ||
        privacyRoute ||
        shelfRoute ||
        libraryRoute ||
        interestsRoute ||
        feedRoute ||
        dismissalRoute ||
        evidenceRoute;
      const methods =
        studyRoute || learnRoute
          ? ['GET', 'PUT']
          : privacyRoute
            ? privacy.kind === 'export'
              ? ['GET']
              : ['POST']
            : shelfRoute
              ? shelf.kind === 'list'
                ? ['GET', 'POST']
                : shelf.kind === 'shelf'
                  ? ['PATCH', 'DELETE']
                  : shelf.kind === 'items'
                    ? ['POST']
                    : shelf.kind === 'item'
                      ? ['DELETE']
                      : ['GET', 'POST', 'PATCH', 'DELETE']
              : memoryRoute
                ? memory.kind === 'list'
                  ? ['GET']
                  : memory.kind === 'settings'
                    ? ['PUT']
                    : memory.kind === 'items'
                      ? ['POST']
                      : memory.kind === 'item'
                        ? ['PATCH', 'DELETE']
                        : ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']
                : feedRoute || evidenceRoute
                  ? ['POST']
                  : dismissalRoute
                    ? dismissal.kind === 'list'
                      ? ['GET']
                      : ['PUT', 'DELETE']
                    : interestsRoute
                      ? ['GET', 'PUT', 'DELETE']
                      : library.kind === 'item' || library.kind === 'invalid'
                        ? ['PUT', 'DELETE']
                        : ['GET'];
      const knownRoute =
        ['/v1/health', '/v1/me', '/v1/resources'].includes(url.pathname) ||
        resourceMatch !== null ||
        catalogV2Route ||
        privateRoute;
      const origin = request.headers.get('origin');
      const originAllowed =
        origin !== null && (options.allowedOrigins ?? []).includes(origin);
      const headers = new Headers({
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
        'x-request-id': requestId,
        vary: 'Origin',
      });
      if (originAllowed) {
        headers.set('access-control-allow-origin', origin);
        headers.set('access-control-expose-headers', 'x-request-id');
      }
      const json = (
        body:
          | Health
          | Me
          | ApiError
          | Interests
          | PreviewResource
          | CatalogEntry
          | CatalogPage
          | AccountLibraryPage
          | AccountLibraryChange
          | InterestsV2
          | FeedPage
          | FeedDismissalPage
          | FeedDismissalChange
          | EvidenceResponse
          | StudySnapshot
          | QueueSnapshot
          | LearnPathSnapshot
          | MemoryListSnapshot
          | MemorySettingsSnapshot
          | MemoryItem
          | MemoryDeleteResult
          | AccountExportArchive
          | AccountPurgeResult
          | ShelfListSnapshot
          | ShelfSummary
          | ShelfDeleteResult
          | { items: readonly PreviewResource[] },
        status = 200,
      ) => Response.json(body, { status, headers });
      const error = (
        status: number,
        code: string,
        message: string,
        retryable = false,
      ) =>
        json(
          { error: { code, message, request_id: requestId, retryable } },
          status,
        );

      const dispatch = async (): Promise<Response> => {
        if (origin && !originAllowed)
          return error(403, 'origin_forbidden', 'Origin is not allowed.');
        if (!knownRoute) return error(404, 'not_found', 'Route not found.');
        if (request.method === 'OPTIONS') {
          const requestedHeaders = (
            request.headers.get('access-control-request-headers') ?? ''
          )
            .split(',')
            .map((name) => name.trim().toLowerCase())
            .filter(Boolean);
          if (
            !originAllowed ||
            !methods.includes(
              request.headers.get('access-control-request-method') ?? '',
            ) ||
            requestedHeaders.some(
              (name) => !['authorization', 'content-type'].includes(name),
            )
          ) {
            return error(
              403,
              'preflight_forbidden',
              'Preflight is not allowed.',
            );
          }
          headers.set('access-control-allow-methods', methods.join(', '));
          headers.set(
            'access-control-allow-headers',
            'authorization, content-type',
          );
          return new Response(null, { status: 204, headers });
        }
        if (!methods.includes(request.method)) {
          headers.set('allow', [...methods, 'OPTIONS'].join(', '));
          return error(405, 'method_not_allowed', 'Method not allowed.');
        }
        let principal: Principal | null = null;
        const authorization = request.headers.get('authorization');
        const token = /^Bearer ([^\s]{1,4096})$/i.exec(
          authorization ?? '',
        )?.[1];
        // Native mobile Bearer mutations omit Origin and never carry ambient cookies.
        const nativeBearerMutation =
          origin === null &&
          token !== undefined &&
          !request.headers.has('cookie') &&
          Boolean(options.verifyBearer);
        if (
          privateRoute &&
          request.method !== 'GET' &&
          !originAllowed &&
          !nativeBearerMutation
        )
          return error(403, 'origin_forbidden', 'Origin is not allowed.');
        if (url.pathname === '/v1/me' || privateRoute) {
          try {
            if (token && options.verifyBearer) {
              principal = await options.verifyBearer(token);
            } else if (authorization === null && options.verifySession) {
              principal = await options.verifySession(request.headers);
            }
          } catch {
            return error(
              503,
              'identity_unavailable',
              'Identity verification is unavailable.',
              true,
            );
          }
          if (!principal) {
            headers.set('www-authenticate', 'Bearer');
            return error(
              401,
              'unauthorized',
              'A verified identity is required.',
            );
          }
          const requiredScopes = privacyRoute
            ? privacy.kind === 'export'
              ? ['profile:read']
              : ['library:write', 'interests:write']
            : [
                evidenceRoute
                  ? 'research:read'
                  : dismissalRoute || memoryRoute
                    ? request.method === 'GET'
                      ? 'interests:read'
                      : 'interests:write'
                    : feedRoute
                      ? 'interests:read'
                      : interestsRoute
                        ? request.method === 'GET'
                          ? 'interests:read'
                          : 'interests:write'
                        : !libraryRoute &&
                            !studyRoute &&
                            !learnRoute &&
                            !shelfRoute
                          ? 'profile:read'
                          : request.method === 'GET'
                            ? 'library:read'
                            : 'library:write',
              ];
          if (
            !requiredScopes.every((scope) => principal!.scopes.includes(scope))
          ) {
            return error(403, 'forbidden', 'Required permission is missing.');
          }
          if (
            privateRoute &&
            request.headers.has('x-polymatik-account') &&
            request.headers.get('x-polymatik-account') !== principal.userId
          )
            return error(
              409,
              'account_changed',
              'The signed-in account changed. Reload before continuing.',
            );
        }
        if (studyRoute && principal) {
          if (study.kind === 'invalid' || url.searchParams.size)
            return error(
              422,
              'validation_error',
              'Use a supported study route without query parameters.',
            );
          const parsed =
            request.method === 'PUT'
              ? await studyBody(request, study.kind)
              : { error: await libraryBodyError(request) };
          if (parsed.error)
            return error(
              parsed.error,
              'validation_error',
              'Use the supported bounded study format.',
            );
          if (!options.study)
            return error(
              503,
              'study_unavailable',
              'Account study storage is not configured yet.',
              true,
            );
          try {
            const result =
              study.kind === 'queue'
                ? await options.study.queue(
                    principal.userId,
                    'value' in parsed
                      ? (parsed.value as QueueUpdate)
                      : undefined,
                  )
                : await options.study.note(
                    principal.userId,
                    study.id,
                    'value' in parsed
                      ? (parsed.value as NoteUpdate)
                      : undefined,
                  );
            if (
              !(study.kind === 'queue'
                ? isQueueSnapshot(result)
                : isStudySnapshot(result))
            )
              throw new TypeError();
            return json(result);
          } catch (failure) {
            if (failure instanceof StudyError)
              return error(
                failure.code === 'not_found' ? 404 : 409,
                failure.code,
                failure.code === 'study_conflict'
                  ? 'Study data changed. Your draft should be retained; reload the account copy before trying again.'
                  : failure.code === 'study_limit'
                    ? 'Account notes support up to 200 lesson records.'
                    : 'Use a current public video lesson.',
              );
            return error(
              503,
              'study_unavailable',
              'Account study access could not be completed.',
              true,
            );
          }
        }
        if (learnRoute && principal) {
          if (learn.kind === 'invalid' || url.searchParams.size)
            return error(
              422,
              'validation_error',
              'Use a supported learning path route without query parameters.',
            );
          const parsed =
            request.method === 'PUT'
              ? await learnPathBody(request)
              : { error: await libraryBodyError(request) };
          if (parsed.error)
            return error(
              parsed.error,
              'validation_error',
              'Use the supported bounded learning path format.',
            );
          if (!options.learn)
            return error(
              503,
              'learn_unavailable',
              'Account learning path storage is not configured yet.',
              true,
            );
          try {
            const result = await options.learn.path(
              principal.userId,
              learn.id,
              'value' in parsed ? (parsed.value as LearnPathUpdate) : undefined,
            );
            if (!isLearnPathSnapshot(result)) throw new TypeError();
            return json(result);
          } catch (failure) {
            if (failure instanceof LearnError)
              return error(
                409,
                failure.code,
                failure.code === 'learn_conflict'
                  ? 'Learning path progress changed. Your draft should be retained; reload the account copy before trying again.'
                  : 'Account learning records support up to 50 learning paths.',
              );
            return error(
              503,
              'learn_unavailable',
              'Account learning path access could not be completed.',
              true,
            );
          }
        }
        if (memoryRoute && principal) {
          if (memory.kind === 'invalid' || url.searchParams.size)
            return error(
              422,
              'validation_error',
              'Use a supported memory route without query parameters.',
            );
          if (!options.memory)
            return error(
              503,
              'memory_unavailable',
              'Account memory storage is not configured yet.',
              true,
            );
          try {
            if (memory.kind === 'list') {
              const bodyError = await libraryBodyError(request);
              if (bodyError)
                return error(
                  bodyError,
                  'validation_error',
                  'Memory list requests require an empty body.',
                );
              const result = await options.memory.list(principal.userId);
              if (!isMemoryListSnapshot(result)) throw new TypeError();
              return json(result);
            }
            if (memory.kind === 'settings') {
              const parsed = await memoryBody(request, memorySettingsInput);
              if (parsed.error || !parsed.value)
                return error(
                  parsed.error ?? 422,
                  'validation_error',
                  'Use the supported memory settings format.',
                );
              const result = await options.memory.updateSettings(
                principal.userId,
                parsed.value as MemorySettingsUpdate,
              );
              if (!isMemorySettingsSnapshot(result)) throw new TypeError();
              return json(result);
            }
            if (memory.kind === 'items') {
              const parsed = await memoryBody(request, memoryCreateInput);
              if (parsed.error || !parsed.value)
                return error(
                  parsed.error ?? 422,
                  'validation_error',
                  'Use the supported bounded memory format.',
                );
              const result = await options.memory.create(
                principal.userId,
                parsed.value as MemoryCreateInput,
              );
              if (!isMemoryItem(result)) throw new TypeError();
              return json(result, 201);
            }
            if (request.method === 'PATCH') {
              const parsed = await memoryBody(request, memoryPatchInput);
              if (parsed.error || !parsed.value)
                return error(
                  parsed.error ?? 422,
                  'validation_error',
                  'Use the supported bounded memory update format.',
                );
              const result = await options.memory.patch(
                principal.userId,
                memory.id,
                parsed.value as MemoryPatchInput,
              );
              if (!isMemoryItem(result)) throw new TypeError();
              return json(result);
            }
            const parsed = await memoryBody(request, memoryDeleteInput);
            if (parsed.error || !parsed.value)
              return error(
                parsed.error ?? 422,
                'validation_error',
                'Memory deletion requires the current revision.',
              );
            const result = await options.memory.remove(
              principal.userId,
              memory.id,
              parsed.value as MemoryDeleteInput,
            );
            if (!isMemoryDeleteResult(result)) throw new TypeError();
            return json(result);
          } catch (failure) {
            if (failure instanceof MemoryError)
              return error(
                failure.code === 'not_found' ? 404 : 409,
                failure.code,
                failure.code === 'memory_conflict'
                  ? 'Memory changed elsewhere. Reload your account memory before retrying.'
                  : failure.code === 'memory_limit'
                    ? 'Account memory supports up to 100 active items.'
                    : 'Memory item not found.',
              );
            return error(
              503,
              'memory_unavailable',
              'Account memory access could not be completed.',
              true,
            );
          }
        }
        if (shelfRoute && principal) {
          if (shelf.kind === 'invalid' || url.searchParams.size)
            return error(
              422,
              'validation_error',
              'Use a supported shelves route without query parameters.',
            );
          if (!options.shelves)
            return error(
              503,
              'shelves_unavailable',
              'Account shelves storage is not configured yet.',
              true,
            );
          try {
            if (shelf.kind === 'list' && request.method === 'GET') {
              const bodyError = await libraryBodyError(request);
              if (bodyError)
                return error(
                  bodyError,
                  'validation_error',
                  'Shelves list requests require an empty body.',
                );
              const result = await options.shelves.list(principal.userId);
              if (!isShelfListSnapshot(result)) throw new TypeError();
              return json(result);
            }
            if (shelf.kind === 'list' && request.method === 'POST') {
              const parsed = await shelfBody(request, shelfCreateInput);
              if (parsed.error || !parsed.value)
                return error(
                  parsed.error ?? 422,
                  'validation_error',
                  'Use a shelf name between 1 and 80 characters.',
                );
              const result = await options.shelves.create(
                principal.userId,
                parsed.value as ShelfCreateInput,
              );
              if (!isShelfSummary(result)) throw new TypeError();
              return json(result, 201);
            }
            if (shelf.kind === 'shelf' && request.method === 'PATCH') {
              const parsed = await shelfBody(request, shelfRenameInput);
              if (parsed.error || !parsed.value)
                return error(
                  parsed.error ?? 422,
                  'validation_error',
                  'Renaming a shelf requires the current revision and a name between 1 and 80 characters.',
                );
              const result = await options.shelves.rename(
                principal.userId,
                shelf.shelfId,
                parsed.value as ShelfRenameInput,
              );
              if (!isShelfSummary(result)) throw new TypeError();
              return json(result);
            }
            if (shelf.kind === 'shelf' && request.method === 'DELETE') {
              const parsed = await shelfBody(request, shelfDeleteInput);
              if (parsed.error || !parsed.value)
                return error(
                  parsed.error ?? 422,
                  'validation_error',
                  'Deleting a shelf requires the current shelf revision.',
                );
              const result = await options.shelves.remove(
                principal.userId,
                shelf.shelfId,
                parsed.value as ShelfDeleteInput,
              );
              if (!isShelfDeleteResult(result)) throw new TypeError();
              return json(result);
            }
            if (shelf.kind === 'items') {
              const parsed = await shelfBody(request, shelfItemAddInput);
              if (parsed.error || !parsed.value)
                return error(
                  parsed.error ?? 422,
                  'validation_error',
                  'Provide the current shelf revision and a saved resource ID.',
                );
              const result = await options.shelves.addItem(
                principal.userId,
                shelf.shelfId,
                parsed.value as ShelfItemAddInput,
              );
              if (!isShelfSummary(result)) throw new TypeError();
              return json(result);
            }
            if (shelf.kind === 'item') {
              const parsed = await shelfBody(request, shelfItemRemoveInput);
              if (parsed.error || !parsed.value)
                return error(
                  parsed.error ?? 422,
                  'validation_error',
                  'Removing a shelf item requires the current shelf revision.',
                );
              const result = await options.shelves.removeItem(
                principal.userId,
                shelf.shelfId,
                shelf.contentId,
                parsed.value as ShelfItemRemoveInput,
              );
              if (!isShelfSummary(result)) throw new TypeError();
              return json(result);
            }
            return error(405, 'method_not_allowed', 'Method is not allowed.');
          } catch (failure) {
            if (failure instanceof ShelfError)
              return error(
                failure.code === 'not_found' ||
                  failure.code === 'item_not_saved'
                  ? 404
                  : 409,
                failure.code === 'item_not_saved' ? 'not_found' : failure.code,
                failure.code === 'shelf_conflict'
                  ? 'This shelf changed elsewhere. Reload your shelves before retrying.'
                  : failure.code === 'shelf_limit'
                    ? 'Shelf limit reached. Remove an item or shelf before adding more.'
                    : failure.code === 'item_not_saved'
                      ? 'Save this resource to your account Library before adding it to a shelf.'
                      : 'Shelf not found.',
              );
            return error(
              503,
              'shelves_unavailable',
              'Account shelves access could not be completed.',
              true,
            );
          }
        }
        if (privacyRoute && principal) {
          if (url.searchParams.size)
            return error(
              422,
              'validation_error',
              'Query parameters are not supported.',
            );
          if (privacy.kind === 'export') {
            const bodyError = await libraryBodyError(request);
            if (bodyError)
              return error(
                bodyError,
                'validation_error',
                'Account export requests require an empty body.',
              );
            if (!options.privacy)
              return error(
                503,
                'privacy_unavailable',
                'Account export is not configured yet.',
                true,
              );
            try {
              const archive = await options.privacy.exportAccount(
                principal.userId,
              );
              if (
                !isAccountExportArchive(archive) ||
                new TextEncoder().encode(JSON.stringify(archive)).byteLength >
                  ACCOUNT_EXPORT_MAX_BYTES
              )
                throw new TypeError();
              return json(archive);
            } catch {
              return error(
                503,
                'privacy_unavailable',
                'Account export could not be completed.',
                true,
              );
            }
          }
          const parsed = await accountDeleteBody(request);
          if (parsed.error || !parsed.value)
            return error(
              parsed.error ?? 422,
              'validation_error',
              'Account deletion requires explicit confirmation.',
            );
          if (!options.privacy)
            return error(
              503,
              'privacy_unavailable',
              'Account deletion is not configured yet.',
              true,
            );
          try {
            const result = await options.privacy.purgeAccount(principal.userId);
            if (!isAccountPurgeResult(result)) throw new TypeError();
            return json(result);
          } catch {
            return error(
              503,
              'privacy_unavailable',
              'Account deletion could not be completed.',
              true,
            );
          }
        }
        if (evidenceRoute && principal) {
          const input = await evidenceBody(request);
          if (input.error || !input.value)
            return error(
              input.error ?? 422,
              'validation_error',
              'Use the supported resource question format.',
            );
          try {
            const resource = options.catalogV2
              ? await options.catalogV2.get(input.value.resource_id)
              : options.catalog
                ? await options.catalog.get(input.value.resource_id)
                : getResource(input.value.resource_id);
            if (!resource)
              return error(404, 'not_found', 'Resource is not available.');
            // Canonical resource IDs only; aliases cannot widen the evidence association.
            if (resource.id !== input.value.resource_id)
              return error(
                422,
                'validation_error',
                'Use the canonical resource ID.',
              );
            if (!options.evidence)
              return error(
                503,
                'evidence_unavailable',
                'Source evidence is not configured yet.',
                true,
              );
            const page = await options.evidence(
              principal.userId,
              input.value,
              request.signal,
            );
            if (!isEvidenceResponse(page, resource.id)) throw new TypeError();
            return json({ ...page, request_id: requestId });
          } catch (failure) {
            const status =
              failure instanceof EvidenceServiceError ? failure.status : 503;
            return error(
              status,
              status === 504 ? 'evidence_timeout' : 'evidence_unavailable',
              'Source evidence could not be reached.',
              true,
            );
          }
        }
        if (catalogV2Route) {
          let query;
          let id: string | undefined;
          try {
            if (resourceV2Match) {
              id = decodeURIComponent(resourceV2Match[1] ?? '');
              if (!/^[a-z][a-z0-9-]{0,47}$/.test(id) || url.searchParams.size)
                throw new TypeError();
            } else query = catalogQuery(url.searchParams);
          } catch {
            return error(
              422,
              'validation_error',
              'Invalid catalog query or resource ID.',
            );
          }
          if (!options.catalogV2)
            return error(
              503,
              'catalog_unavailable',
              'The resource collection is unavailable.',
              true,
            );
          try {
            const result =
              id !== undefined
                ? await options.catalogV2.get(id)
                : query
                  ? await options.catalogV2.page(query)
                  : undefined;
            if (result === undefined && id !== undefined)
              return error(404, 'not_found', 'Resource not found.');
            if (
              !(id !== undefined
                ? isCatalogEntry(result)
                : query && isCatalogPageForQuery(result, query)) ||
              new TextEncoder().encode(JSON.stringify(result)).byteLength >
                64 * 1024
            )
              throw new TypeError('Invalid catalog response.');
            return json(result as CatalogEntry | CatalogPage);
          } catch {
            return error(
              503,
              'catalog_unavailable',
              'The resource collection is unavailable.',
              true,
            );
          }
        }
        if (dismissalRoute && principal) {
          let after: string | null = null;
          try {
            if (dismissal.kind === 'invalid') throw new TypeError();
            if (dismissal.kind === 'list')
              after = dismissalQuery(url.searchParams);
            else if (url.searchParams.size) throw new TypeError();
          } catch {
            return error(
              422,
              'validation_error',
              'Use the supported set-aside request.',
            );
          }
          const bodyError = await libraryBodyError(request);
          if (bodyError)
            return error(
              bodyError,
              'validation_error',
              'Set-aside requests do not accept a body.',
            );
          if (!options.feedDismissals)
            return error(
              503,
              'feed_unavailable',
              'Your set-aside resources are unavailable.',
              true,
            );
          try {
            if (dismissal.kind === 'list') {
              const page = await options.feedDismissals.dismissalPage(
                principal.userId,
                after,
              );
              if (!isDismissalPage(page, after)) throw new TypeError();
              return json(page);
            }
            if (dismissal.kind !== 'item') throw new TypeError();
            const dismissed = request.method === 'PUT';
            const result = await options.feedDismissals.setDismissed(
              principal.userId,
              dismissal.id,
              dismissed,
            );
            if (!result)
              return error(404, 'not_found', 'This resource is unavailable.');
            if (
              !isDismissalChange(result) ||
              result.id !== dismissal.id ||
              result.dismissed !== dismissed
            )
              throw new TypeError();
            return json(result);
          } catch (failure) {
            if (failure instanceof DismissalLimitError)
              return error(
                409,
                'dismissal_limit',
                'Restore a set-aside resource before hiding another.',
              );
            return error(
              503,
              'feed_unavailable',
              'Your set-aside change could not be confirmed.',
              true,
            );
          }
        }
        if (feedRoute && principal) {
          if (url.searchParams.size)
            return error(
              422,
              'validation_error',
              'Feed query parameters are not supported.',
            );
          const input = await feedRequestBody(request);
          if (input.error || !input.value)
            return error(
              input.error ?? 422,
              'validation_error',
              'Use the supported feed request format.',
            );
          if (
            !options.feedCandidates ||
            !options.interestsV2 ||
            !options.feedStorage
          )
            return error(
              503,
              'feed_unavailable',
              'Your selection is unavailable.',
              true,
            );
          try {
            const preferences = await options.interestsV2.read(
              principal.userId,
            );
            const feedPolicy = options.feedPolicy ?? FEED_POLICY_V1;
            const candidates = await options.feedCandidates(
              input.value,
              preferences.subjects,
            );
            const result = await persistedFeedPage(
              candidates.items,
              preferences,
              principal.userId,
              input.value,
              options.feedStorage,
              candidates.limited,
              feedPolicy,
            );
            if (
              !isFeedPage(result) ||
              new TextEncoder().encode(JSON.stringify(result)).byteLength >
                65536
            )
              throw new TypeError();
            return json(result);
          } catch (failure) {
            if (failure instanceof FeedChangedError)
              return error(
                409,
                'feed_changed',
                'Your selection changed. Refresh to continue.',
              );
            return error(
              503,
              'feed_unavailable',
              'Your selection is unavailable.',
              true,
            );
          }
        }
        if (libraryV2Route && principal) {
          let query;
          try {
            if (library.kind === 'invalid') throw new TypeError();
            if (library.kind === 'list') query = libraryQuery(url.searchParams);
            else if (url.searchParams.size) throw new TypeError();
          } catch {
            return error(
              422,
              'validation_error',
              'Invalid Library query or identity.',
            );
          }
          const bodyError = await libraryBodyError(request);
          if (bodyError)
            return error(
              bodyError,
              'validation_error',
              'Library requests require an empty body.',
            );
          if (!options.libraryV2)
            return error(
              503,
              'library_unavailable',
              'Account Library is unavailable.',
              true,
            );
          try {
            const result = query
              ? await options.libraryV2.page(principal.userId, query)
              : library.kind === 'item'
                ? await options.libraryV2.setSaved(
                    principal.userId,
                    library.id,
                    request.method === 'PUT',
                  )
                : undefined;
            if (result === undefined)
              return error(404, 'not_found', 'Resource not found.');
            if (
              !(query
                ? isLibraryPage(result) && result.items.length <= query.limit
                : isLibraryChange(result) &&
                  result.saved === (request.method === 'PUT')) ||
              new TextEncoder().encode(JSON.stringify(result)).byteLength >
                65536
            )
              throw new Error('Invalid Library response.');
            return json(result);
          } catch {
            return error(
              503,
              'library_unavailable',
              'Account Library is unavailable.',
              true,
            );
          }
        }
        if (url.searchParams.size > 0) {
          return error(
            422,
            'validation_error',
            'Query parameters are not supported.',
          );
        }
        if (interestsRoute && principal) {
          const input = interestsV2Route
            ? await interestsInput(request, true)
            : await interestsInput(request);
          if (input.error)
            return error(
              input.error,
              'validation_error',
              'Use the supported subject choices and request format.',
            );
          const repository: InterestsV2Repository | undefined = interestsV2Route
            ? options.interestsV2
            : options.interests;
          if (!repository)
            return error(
              503,
              'interests_unavailable',
              'Account interests are unavailable.',
              true,
            );
          try {
            const value =
              request.method === 'GET'
                ? await repository.read(principal.userId)
                : request.method === 'DELETE'
                  ? await repository.reset(principal.userId)
                  : input.value
                    ? await repository.write(principal.userId, input.value)
                    : undefined;
            if (!value)
              return error(422, 'validation_error', 'Invalid subject choices.');
            if (!(interestsV2Route ? isInterestsV2(value) : isInterests(value)))
              throw new Error('Invalid interests result.');
            return json(value);
          } catch {
            return error(
              503,
              'interests_unavailable',
              'Account interests are unavailable.',
              true,
            );
          }
        }
        if (libraryRoute && principal) {
          if (library.kind === 'invalid')
            return error(422, 'validation_error', 'Invalid resource ID.');
          const bodyError = await libraryBodyError(request);
          if (bodyError)
            return error(
              bodyError,
              'validation_error',
              'Library requests require an empty body.',
            );
          if (!options.library)
            return error(
              503,
              'library_unavailable',
              'Account Library is unavailable.',
              true,
            );
          try {
            const items =
              library.kind === 'list'
                ? await options.library.list(principal.userId)
                : library.kind === 'item'
                  ? await options.library.setSaved(
                      principal.userId,
                      library.id,
                      request.method === 'PUT',
                    )
                  : undefined;
            if (!items) return error(404, 'not_found', 'Resource not found.');
            return json({ items });
          } catch {
            return error(
              503,
              'library_unavailable',
              'Account Library is unavailable.',
              true,
            );
          }
        }
        if (principal) return json({ user_id: principal.userId });
        if (url.pathname === '/v1/resources') {
          try {
            return json({
              items: options.catalog ? await options.catalog.list() : resources,
            });
          } catch {
            return error(
              503,
              'catalog_unavailable',
              'The resource collection is unavailable.',
              true,
            );
          }
        }
        if (resourceMatch) {
          let id: string;
          try {
            id = decodeURIComponent(resourceMatch[1] ?? '');
          } catch {
            return error(422, 'validation_error', 'Invalid resource ID.');
          }
          if (!/^[a-z][a-z0-9-]{0,47}$/.test(id))
            return error(422, 'validation_error', 'Invalid resource ID.');
          let resource: PreviewResource | undefined;
          try {
            resource = options.catalog
              ? await options.catalog.get(id)
              : getResource(id);
          } catch {
            return error(
              503,
              'catalog_unavailable',
              'The resource is unavailable.',
              true,
            );
          }
          if (!resource) return error(404, 'not_found', 'Resource not found.');
          return json(resource);
        }
        return json({
          status: 'ok',
          service: 'polymatik-api',
          version: '0.0.0',
        });
      };
      let response: Response;
      try {
        response = await dispatch();
      } catch {
        response = error(
          500,
          'internal_error',
          'An unexpected error occurred.',
        );
      }
      const entry: RequestLog = {
        request_id: requestId,
        route: studyRoute
          ? study.kind === 'queue'
            ? '/v2/study/queue'
            : '/v2/study/notes/{id}'
          : learnRoute
            ? '/v2/learn/paths/{id}'
            : memoryRoute
              ? memory.kind === 'list'
                ? '/v2/memory'
                : memory.kind === 'settings'
                  ? '/v2/memory/settings'
                  : memory.kind === 'items'
                    ? '/v2/memory/items'
                    : '/v2/memory/items/{id}'
              : privacyRoute
                ? privacy.kind === 'export'
                  ? '/v2/account/export'
                  : '/v2/account/delete'
                : shelfRoute
                  ? shelf.kind === 'list'
                    ? '/v2/shelves'
                    : shelf.kind === 'shelf'
                      ? '/v2/shelves/{id}'
                      : shelf.kind === 'items'
                        ? '/v2/shelves/{id}/items'
                        : '/v2/shelves/{id}/items/{contentId}'
                  : libraryRoute
                    ? library.kind === 'list'
                      ? libraryV2Route
                        ? '/v2/library'
                        : '/v1/library'
                      : libraryV2Route
                        ? '/v2/library/{id}'
                        : '/v1/library/{id}'
                    : resourceV2Match
                      ? '/v2/resources/{id}'
                      : resourceMatch
                        ? '/v1/resources/{id}'
                        : knownRoute
                          ? url.pathname
                          : 'unmatched',
        status: response.status,
        duration_ms: Date.now() - started,
      };
      (options.log ?? ((record) => console.log(JSON.stringify(record))))(entry);
      return response;
    },
  };
}
