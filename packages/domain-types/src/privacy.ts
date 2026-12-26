import {
  BodyLimitError,
  readBoundedBody,
} from '@polymatik/domain-types/bounded-body';
import {
  isInterestsV2,
  type InterestsV2,
} from '@polymatik/domain-types/account-v2';
import {
  isLearnPathRecord,
  learnPathId,
  type LearnPathRecord,
} from '@polymatik/domain-types/learn-account';
import { isMemoryItem, type MemoryItem } from '@polymatik/domain-types/memory';

export const ACCOUNT_EXPORT_SCHEMA_VERSION = 'account-export-v1' as const;
export const ACCOUNT_DELETE_CONFIRMATION = 'DELETE MY ACCOUNT' as const;
export const ACCOUNT_EXPORT_MAX_BYTES = 262144;

export type ExportedSavedItem = {
  id: string;
  saved_at: string;
};

export type ExportedDismissal = {
  id: string;
  dismissed_at: string;
};

export type ExportedVideoNote = {
  id: string;
  note_text: string;
  manual_seconds: number | null;
  watched: boolean;
  practiced: boolean;
  updated_at: string;
};

export type ExportedLearningPath = {
  path_id: string;
  updated_at: string;
  record: LearnPathRecord;
};

/** Portable owner-scoped account archive; never includes internal user_id or credentials. */
export type AccountExportArchive = {
  schema_version: typeof ACCOUNT_EXPORT_SCHEMA_VERSION;
  exported_at: string;
  saved_items: ExportedSavedItem[];
  interests: InterestsV2;
  feed_dismissals: ExportedDismissal[];
  video_queue: string[];
  video_notes: ExportedVideoNote[];
  learning_paths: ExportedLearningPath[];
  memory: {
    memory_enabled: boolean;
    items: MemoryItem[];
  };
};

export type AccountDeleteInput = {
  confirm: typeof ACCOUNT_DELETE_CONFIRMATION;
};

export type AccountPurgeCounts = {
  saved_items: number;
  interests: number;
  feed_batches: number;
  feed_dismissals: number;
  video_notes: number;
  video_queue_items: number;
  learning_paths: number;
  memories: number;
};

export type AccountPurgeResult = {
  deleted: true;
  purged_at: string;
  counts: AccountPurgeCounts;
};

const RESOURCE_ID_RE = /^[a-z][a-z0-9-]{0,47}$/;

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const hasExactKeys = (v: Record<string, unknown>, keys: readonly string[]) =>
  Object.keys(v).length === keys.length &&
  keys.every((key) => Object.hasOwn(v, key));

const isIso = (v: unknown): v is string =>
  typeof v === 'string' &&
  v.length >= 20 &&
  v.length <= 40 &&
  Number.isFinite(Date.parse(v));

const isResourceId = (v: unknown): v is string =>
  typeof v === 'string' && RESOURCE_ID_RE.test(v);

const isNonNegInt = (v: unknown): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 100000;

export function isAccountExportArchive(v: unknown): v is AccountExportArchive {
  if (
    !isObject(v) ||
    !hasExactKeys(v, [
      'schema_version',
      'exported_at',
      'saved_items',
      'interests',
      'feed_dismissals',
      'video_queue',
      'video_notes',
      'learning_paths',
      'memory',
    ])
  ) {
    return false;
  }
  if (
    v.schema_version !== ACCOUNT_EXPORT_SCHEMA_VERSION ||
    !isIso(v.exported_at) ||
    !Array.isArray(v.saved_items) ||
    !isInterestsV2(v.interests) ||
    !Array.isArray(v.feed_dismissals) ||
    !Array.isArray(v.video_queue) ||
    !Array.isArray(v.video_notes) ||
    !Array.isArray(v.learning_paths) ||
    !isObject(v.memory) ||
    !hasExactKeys(v.memory, ['memory_enabled', 'items']) ||
    typeof v.memory.memory_enabled !== 'boolean' ||
    !Array.isArray(v.memory.items)
  ) {
    return false;
  }
  if (
    !v.saved_items.every(
      (row) =>
        isObject(row) &&
        hasExactKeys(row, ['id', 'saved_at']) &&
        isResourceId(row.id) &&
        isIso(row.saved_at),
    )
  ) {
    return false;
  }
  if (
    !v.feed_dismissals.every(
      (row) =>
        isObject(row) &&
        hasExactKeys(row, ['id', 'dismissed_at']) &&
        isResourceId(row.id) &&
        isIso(row.dismissed_at),
    )
  ) {
    return false;
  }
  if (v.video_queue.length > 20 || !v.video_queue.every(isResourceId)) {
    return false;
  }
  if (
    v.video_notes.length > 200 ||
    !v.video_notes.every(
      (row) =>
        isObject(row) &&
        hasExactKeys(row, [
          'id',
          'note_text',
          'manual_seconds',
          'watched',
          'practiced',
          'updated_at',
        ]) &&
        isResourceId(row.id) &&
        typeof row.note_text === 'string' &&
        row.note_text.length <= 8000 &&
        (row.manual_seconds === null ||
          (typeof row.manual_seconds === 'number' &&
            Number.isInteger(row.manual_seconds) &&
            row.manual_seconds >= 0 &&
            row.manual_seconds <= 86400)) &&
        typeof row.watched === 'boolean' &&
        typeof row.practiced === 'boolean' &&
        isIso(row.updated_at),
    )
  ) {
    return false;
  }
  if (
    v.learning_paths.length > 50 ||
    !v.learning_paths.every(
      (row) =>
        isObject(row) &&
        hasExactKeys(row, ['path_id', 'updated_at', 'record']) &&
        learnPathId(row.path_id) &&
        isIso(row.updated_at) &&
        isLearnPathRecord(row.record),
    )
  ) {
    return false;
  }
  if (v.memory.items.length > 100 || !v.memory.items.every(isMemoryItem)) {
    return false;
  }
  return (
    new TextEncoder().encode(JSON.stringify(v)).byteLength <=
    ACCOUNT_EXPORT_MAX_BYTES
  );
}

export function accountDeleteInput(v: unknown): AccountDeleteInput {
  if (
    !isObject(v) ||
    !hasExactKeys(v, ['confirm']) ||
    v.confirm !== ACCOUNT_DELETE_CONFIRMATION
  ) {
    throw new TypeError(
      `Account deletion requires confirm === "${ACCOUNT_DELETE_CONFIRMATION}".`,
    );
  }
  return { confirm: ACCOUNT_DELETE_CONFIRMATION };
}

export function isAccountPurgeResult(v: unknown): v is AccountPurgeResult {
  if (
    !isObject(v) ||
    !hasExactKeys(v, ['deleted', 'purged_at', 'counts']) ||
    v.deleted !== true ||
    !isIso(v.purged_at) ||
    !isObject(v.counts) ||
    !hasExactKeys(v.counts, [
      'saved_items',
      'interests',
      'feed_batches',
      'feed_dismissals',
      'video_notes',
      'video_queue_items',
      'learning_paths',
      'memories',
    ])
  ) {
    return false;
  }
  return Object.values(v.counts).every(isNonNegInt);
}

export function privacyTarget(
  path: string,
  prefix: string,
): { kind: 'export' } | { kind: 'delete' } | { kind: 'missing' } {
  if (path === `${prefix}/export`) return { kind: 'export' };
  if (path === `${prefix}/delete`) return { kind: 'delete' };
  return { kind: 'missing' };
}

export async function accountDeleteBody(
  request: Request,
): Promise<{ value?: AccountDeleteInput; error?: 400 | 413 | 415 | 422 }> {
  const type = (request.headers.get('content-type') ?? '')
    .split(';')[0]
    ?.trim()
    .toLowerCase();
  if (type !== 'application/json') return { error: 415 };
  if (!request.body) return { error: 400 };
  let text: string;
  try {
    const bytes = await readBoundedBody(request.body, 1024, request.signal);
    text = new TextDecoder().decode(bytes);
  } catch (error) {
    return { error: error instanceof BodyLimitError ? 413 : 400 };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { error: 400 };
  }
  try {
    return { value: accountDeleteInput(parsed) };
  } catch {
    return { error: 422 };
  }
}
