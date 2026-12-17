import { createApiClient, type ApiClientOptions } from '@polymatik/api-client';
import {
  interestUpdateV2,
  maxInterestSubjects,
  type AccountLibraryItem,
  type InterestsV2,
  type InterestUpdateV2,
  type LibraryPageInput,
} from '@polymatik/domain-types/account-v2';
import {
  persistedSubjects,
  subjectBrowseOrder,
} from '@polymatik/domain-types/catalog-v2';
import {
  evidenceInput,
  type EvidenceInput,
  type EvidenceResponse,
} from '@polymatik/domain-types/evidence';
import type {
  FeedItem,
  FeedPage,
  FeedRequest,
} from '@polymatik/domain-types/feed';

export function formatFeedReason(reason: FeedItem['reason']): string {
  return reason.kind === 'interest' && reason.subject
    ? `Matches your interest in ${reason.subject}`
    : 'Broadens your exploration';
}

const OPAQUE_TOKEN_RE = /^[A-Za-z0-9._~%+/=-]{1,4096}$/;
const RESOURCE_ID_RE = /^[a-z][a-z0-9-]{0,47}$/;
const isValidToken = (value: unknown): value is string =>
  typeof value === 'string' && OPAQUE_TOKEN_RE.test(value);
const isResourceId = (value: unknown): value is string =>
  typeof value === 'string' && RESOURCE_ID_RE.test(value);

export { maxInterestSubjects };
export type PersistedSubject = (typeof persistedSubjects)[number];

/** The 14 persisted interest subjects ordered in owner browsing progression (Engineering stays browse-only). */
export const interestBrowseOrder: readonly PersistedSubject[] =
  subjectBrowseOrder.filter((subject): subject is PersistedSubject =>
    persistedSubjects.some((persisted) => persisted === subject),
  );

export type MobileAccountLibraryResult =
  | {
      status: 'ready';
      items: readonly AccountLibraryItem[];
      nextCursor: string | null;
    }
  | { status: 'unauthenticated' }
  | { status: 'unavailable' }
  | { status: 'aborted' };

export type MobileAccountSaveResult =
  | { status: 'ready'; id: string; saved: boolean }
  | { status: 'not-found' }
  | { status: 'unauthenticated' }
  | { status: 'unavailable' }
  | { status: 'aborted' };

export type MobileInterestsResult =
  | { status: 'ready'; interests: InterestsV2 }
  | { status: 'invalid' }
  | { status: 'unauthenticated' }
  | { status: 'unavailable' }
  | { status: 'aborted' };

export type MobileFeedResult =
  | { status: 'ready'; page: FeedPage }
  | { status: 'changed' }
  | { status: 'unauthenticated' }
  | { status: 'unavailable' }
  | { status: 'aborted' };

export type MobileFeedDismissalResult =
  | { status: 'ready'; id: string; dismissed: boolean }
  | { status: 'unauthenticated' }
  | { status: 'unavailable' }
  | { status: 'aborted' };

export type MobileEvidenceResult =
  | { status: 'ready'; response: EvidenceResponse }
  | { status: 'invalid' }
  | { status: 'unauthenticated' }
  | { status: 'unavailable' }
  | { status: 'aborted' };

function isUnauthorizedError(code: string): boolean {
  return code === 'unauthorized' || code === 'forbidden';
}

export async function loadMobileAccountLibrary(
  options: ApiClientOptions,
  token: string,
  input: LibraryPageInput = {},
  signal?: AbortSignal,
): Promise<MobileAccountLibraryResult> {
  if (!isValidToken(token)) return { status: 'unauthenticated' };
  if (signal?.aborted) return { status: 'aborted' };
  try {
    const result = await createApiClient(options).libraryPage(
      input,
      token,
      signal,
    );
    if (signal?.aborted) return { status: 'aborted' };
    if (result.data) {
      return {
        status: 'ready',
        items: result.data.items,
        nextCursor: result.data.next_cursor,
      };
    }
    return isUnauthorizedError(result.error.error.code)
      ? { status: 'unauthenticated' }
      : { status: 'unavailable' };
  } catch {
    return signal?.aborted ? { status: 'aborted' } : { status: 'unavailable' };
  }
}

export async function setMobileAccountSaved(
  options: ApiClientOptions,
  token: string,
  id: string,
  saved: boolean,
  signal?: AbortSignal,
): Promise<MobileAccountSaveResult> {
  if (!isValidToken(token)) return { status: 'unauthenticated' };
  if (!isResourceId(id)) return { status: 'not-found' };
  if (signal?.aborted) return { status: 'aborted' };
  try {
    const result = await createApiClient(options).changeLibrary(
      id,
      saved,
      token,
      signal,
    );
    if (signal?.aborted) return { status: 'aborted' };
    if (result.data) {
      return {
        status: 'ready',
        id: result.data.id,
        saved: result.data.saved,
      };
    }
    const code = result.error.error.code;
    if (isUnauthorizedError(code)) return { status: 'unauthenticated' };
    if (code === 'not_found') return { status: 'not-found' };
    return { status: 'unavailable' };
  } catch {
    return signal?.aborted ? { status: 'aborted' } : { status: 'unavailable' };
  }
}

export async function loadMobileInterests(
  options: ApiClientOptions,
  token: string,
  signal?: AbortSignal,
): Promise<MobileInterestsResult> {
  if (!isValidToken(token)) return { status: 'unauthenticated' };
  if (signal?.aborted) return { status: 'aborted' };
  try {
    const result = await createApiClient(options).interestsV2(token, signal);
    if (signal?.aborted) return { status: 'aborted' };
    if (result.data) return { status: 'ready', interests: result.data };
    return isUnauthorizedError(result.error.error.code)
      ? { status: 'unauthenticated' }
      : { status: 'unavailable' };
  } catch {
    return signal?.aborted ? { status: 'aborted' } : { status: 'unavailable' };
  }
}

export async function saveMobileInterests(
  options: ApiClientOptions,
  token: string,
  update: InterestUpdateV2,
  signal?: AbortSignal,
): Promise<MobileInterestsResult> {
  if (!isValidToken(token)) return { status: 'unauthenticated' };
  const parsed = interestUpdateV2(update);
  if (!parsed) return { status: 'invalid' };
  if (signal?.aborted) return { status: 'aborted' };
  try {
    const result = await createApiClient(options).updateInterestsV2(
      parsed,
      token,
      signal,
    );
    if (signal?.aborted) return { status: 'aborted' };
    if (result.data) return { status: 'ready', interests: result.data };
    return isUnauthorizedError(result.error.error.code)
      ? { status: 'unauthenticated' }
      : { status: 'unavailable' };
  } catch {
    return signal?.aborted ? { status: 'aborted' } : { status: 'unavailable' };
  }
}

export async function resetMobileInterests(
  options: ApiClientOptions,
  token: string,
  signal?: AbortSignal,
): Promise<MobileInterestsResult> {
  if (!isValidToken(token)) return { status: 'unauthenticated' };
  if (signal?.aborted) return { status: 'aborted' };
  try {
    const result = await createApiClient(options).resetInterestsV2(
      token,
      signal,
    );
    if (signal?.aborted) return { status: 'aborted' };
    if (result.data) return { status: 'ready', interests: result.data };
    return isUnauthorizedError(result.error.error.code)
      ? { status: 'unauthenticated' }
      : { status: 'unavailable' };
  } catch {
    return signal?.aborted ? { status: 'aborted' } : { status: 'unavailable' };
  }
}

export async function loadMobileFeedPage(
  options: ApiClientOptions,
  token: string,
  input: FeedRequest = {},
  signal?: AbortSignal,
): Promise<MobileFeedResult> {
  if (!isValidToken(token)) return { status: 'unauthenticated' };
  if (signal?.aborted) return { status: 'aborted' };
  try {
    const result = await createApiClient(options).feed(input, token, signal);
    if (signal?.aborted) return { status: 'aborted' };
    if (result.data) return { status: 'ready', page: result.data };
    const code = result.error.error.code;
    if (isUnauthorizedError(code)) return { status: 'unauthenticated' };
    if (code === 'feed_changed') return { status: 'changed' };
    return { status: 'unavailable' };
  } catch {
    return signal?.aborted ? { status: 'aborted' } : { status: 'unavailable' };
  }
}

export async function setMobileFeedDismissed(
  options: ApiClientOptions,
  token: string,
  id: string,
  dismissed: boolean,
  signal?: AbortSignal,
): Promise<MobileFeedDismissalResult> {
  if (!isValidToken(token)) return { status: 'unauthenticated' };
  if (!isResourceId(id)) return { status: 'unavailable' };
  if (signal?.aborted) return { status: 'aborted' };
  try {
    const result = await createApiClient(options).changeFeedDismissal(
      id,
      dismissed,
      token,
      signal,
    );
    if (signal?.aborted) return { status: 'aborted' };
    if (result.data) {
      return {
        status: 'ready',
        id: result.data.id,
        dismissed: result.data.dismissed,
      };
    }
    return isUnauthorizedError(result.error.error.code)
      ? { status: 'unauthenticated' }
      : { status: 'unavailable' };
  } catch {
    return signal?.aborted ? { status: 'aborted' } : { status: 'unavailable' };
  }
}

export async function searchMobileEvidence(
  options: ApiClientOptions,
  token: string,
  input: EvidenceInput,
  signal?: AbortSignal,
): Promise<MobileEvidenceResult> {
  if (!isValidToken(token)) return { status: 'unauthenticated' };
  const parsed = evidenceInput(input);
  if (!parsed) return { status: 'invalid' };
  if (signal?.aborted) return { status: 'aborted' };
  try {
    const result = await createApiClient(options).evidence(
      parsed,
      token,
      signal,
    );
    if (signal?.aborted) return { status: 'aborted' };
    if (result.data) return { status: 'ready', response: result.data };
    return isUnauthorizedError(result.error.error.code)
      ? { status: 'unauthenticated' }
      : { status: 'unavailable' };
  } catch {
    return signal?.aborted ? { status: 'aborted' } : { status: 'unavailable' };
  }
}
