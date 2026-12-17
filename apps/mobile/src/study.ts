import { createApiClient, type ApiClientOptions } from '@polymatik/api-client';
import {
  studyId,
  studyInput,
  type NoteUpdate,
  type QueueSnapshot,
  type QueueUpdate,
  type StudySnapshot,
} from '@polymatik/domain-types/study';

export const MAX_STUDY_NOTE_LENGTH = 8000;
export const MAX_WATCH_QUEUE_SIZE = 20;
const MAX_STUDY_SECONDS = 86400;
const OPAQUE_TOKEN_RE = /^[A-Za-z0-9._~%+/=-]{1,4096}$/;

const isValidToken = (value: unknown): value is string =>
  typeof value === 'string' && OPAQUE_TOKEN_RE.test(value);

function isUnauthorizedError(code: string): boolean {
  return code === 'unauthorized' || code === 'forbidden';
}

export type MobileStudyNoteResult =
  | { status: 'ready'; snapshot: StudySnapshot }
  | { status: 'invalid' }
  | { status: 'conflict' }
  | { status: 'limit' }
  | { status: 'not-found' }
  | { status: 'unauthenticated' }
  | { status: 'unavailable' }
  | { status: 'aborted' };

export type MobileStudyQueueResult =
  | { status: 'ready'; snapshot: QueueSnapshot }
  | { status: 'invalid' }
  | { status: 'conflict' }
  | { status: 'not-found' }
  | { status: 'unauthenticated' }
  | { status: 'unavailable' }
  | { status: 'aborted' };

/** Parse empty, integer seconds, mm:ss, or hh:mm:ss into 0..86400 seconds. */
export function parseStudyTimestamp(raw: string): number | null | 'invalid' {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^\d{1,5}$/.test(trimmed)) {
    const value = Number(trimmed);
    return value <= MAX_STUDY_SECONDS ? value : 'invalid';
  }
  const match = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(trimmed);
  if (!match) return 'invalid';
  const first = Number(match[1]);
  const second = Number(match[2]);
  const third = match[3] !== undefined ? Number(match[3]) : undefined;
  if (third !== undefined) {
    if (second >= 60 || third >= 60) return 'invalid';
    const total = first * 3600 + second * 60 + third;
    return total <= MAX_STUDY_SECONDS ? total : 'invalid';
  }
  if (second >= 60) return 'invalid';
  const total = first * 60 + second;
  return total <= MAX_STUDY_SECONDS ? total : 'invalid';
}

/** Format 0..86400 seconds as m:ss or h:mm:ss for manual timestamp input. */
export function formatStudyTimestamp(seconds: number | null): string {
  if (
    seconds === null ||
    !Number.isInteger(seconds) ||
    seconds < 0 ||
    seconds > MAX_STUDY_SECONDS
  ) {
    return '';
  }
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${minutes}:${String(secs).padStart(2, '0')}`;
}

/** Toggle a video ID in the bounded 20-item Watch later queue; returns null if full. */
export function toggleQueueId(
  ids: readonly string[],
  id: string,
): string[] | null {
  if (ids.includes(id)) {
    return ids.filter((entry) => entry !== id);
  }
  if (ids.length >= MAX_WATCH_QUEUE_SIZE) return null;
  return [...ids, id];
}

/** Move a queued video ID one slot up or down without mutating the source array. */
export function moveQueueId(
  ids: readonly string[],
  id: string,
  direction: 'up' | 'down',
): string[] {
  const index = ids.indexOf(id);
  const target = direction === 'up' ? index - 1 : index + 1;
  if (index < 0 || target < 0 || target >= ids.length) return [...ids];
  const next = [...ids];
  const current = next[index];
  const swapped = next[target];
  if (current === undefined || swapped === undefined) return next;
  next[index] = swapped;
  next[target] = current;
  return next;
}

export async function loadMobileStudyNote(
  options: ApiClientOptions,
  token: string,
  id: string,
  signal?: AbortSignal,
): Promise<MobileStudyNoteResult> {
  if (!isValidToken(token)) return { status: 'unauthenticated' };
  if (!studyId(id)) return { status: 'not-found' };
  if (signal?.aborted) return { status: 'aborted' };
  try {
    const result = await createApiClient(options).studyNote(
      id,
      undefined,
      token,
      signal,
    );
    if (signal?.aborted) return { status: 'aborted' };
    if (result.data) return { status: 'ready', snapshot: result.data };
    const code = result.error.error.code;
    if (isUnauthorizedError(code)) return { status: 'unauthenticated' };
    if (code === 'not_found') return { status: 'not-found' };
    return { status: 'unavailable' };
  } catch {
    return signal?.aborted ? { status: 'aborted' } : { status: 'unavailable' };
  }
}

export async function saveMobileStudyNote(
  options: ApiClientOptions,
  token: string,
  id: string,
  update: NoteUpdate,
  signal?: AbortSignal,
): Promise<MobileStudyNoteResult> {
  if (!isValidToken(token)) return { status: 'unauthenticated' };
  if (!studyId(id)) return { status: 'not-found' };
  let parsed: NoteUpdate;
  try {
    parsed = studyInput(update, 'note');
  } catch {
    return { status: 'invalid' };
  }
  if (signal?.aborted) return { status: 'aborted' };
  try {
    const result = await createApiClient(options).studyNote(
      id,
      parsed,
      token,
      signal,
    );
    if (signal?.aborted) return { status: 'aborted' };
    if (result.data) return { status: 'ready', snapshot: result.data };
    const code = result.error.error.code;
    if (isUnauthorizedError(code)) return { status: 'unauthenticated' };
    if (code === 'study_conflict') return { status: 'conflict' };
    if (code === 'study_limit') return { status: 'limit' };
    if (code === 'not_found') return { status: 'not-found' };
    return { status: 'unavailable' };
  } catch {
    return signal?.aborted ? { status: 'aborted' } : { status: 'unavailable' };
  }
}

export async function loadMobileStudyQueue(
  options: ApiClientOptions,
  token: string,
  signal?: AbortSignal,
): Promise<MobileStudyQueueResult> {
  if (!isValidToken(token)) return { status: 'unauthenticated' };
  if (signal?.aborted) return { status: 'aborted' };
  try {
    const result = await createApiClient(options).studyQueue(
      undefined,
      token,
      signal,
    );
    if (signal?.aborted) return { status: 'aborted' };
    if (result.data) return { status: 'ready', snapshot: result.data };
    return isUnauthorizedError(result.error.error.code)
      ? { status: 'unauthenticated' }
      : { status: 'unavailable' };
  } catch {
    return signal?.aborted ? { status: 'aborted' } : { status: 'unavailable' };
  }
}

export async function saveMobileStudyQueue(
  options: ApiClientOptions,
  token: string,
  update: QueueUpdate,
  signal?: AbortSignal,
): Promise<MobileStudyQueueResult> {
  if (!isValidToken(token)) return { status: 'unauthenticated' };
  let parsed: QueueUpdate;
  try {
    parsed = studyInput(update, 'queue');
  } catch {
    return { status: 'invalid' };
  }
  if (signal?.aborted) return { status: 'aborted' };
  try {
    const result = await createApiClient(options).studyQueue(
      parsed,
      token,
      signal,
    );
    if (signal?.aborted) return { status: 'aborted' };
    if (result.data) return { status: 'ready', snapshot: result.data };
    const code = result.error.error.code;
    if (isUnauthorizedError(code)) return { status: 'unauthenticated' };
    if (code === 'study_conflict') return { status: 'conflict' };
    if (code === 'not_found') return { status: 'not-found' };
    return { status: 'unavailable' };
  } catch {
    return signal?.aborted ? { status: 'aborted' } : { status: 'unavailable' };
  }
}
