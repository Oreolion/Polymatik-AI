import {
  readBoundedBody,
  BodyLimitError,
} from '@polymatik/domain-types/bounded-body';
import type { components } from './api.generated';

export type StudyNote = components['schemas']['StudyNote'];
export type StudySnapshot = components['schemas']['StudySnapshot'];
export type QueueSnapshot = components['schemas']['QueueSnapshot'];
export type NoteUpdate = components['schemas']['NoteUpdate'];
export type QueueUpdate = components['schemas']['QueueUpdate'];
const object = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);
const exact = (v: Record<string, unknown>, keys: string[]) =>
  Object.keys(v).length === keys.length &&
  keys.every((k) => Object.hasOwn(v, k));
export const studyId = (v: unknown): v is string =>
  typeof v === 'string' && /^[a-z][a-z0-9-]{0,47}$/.test(v);
const revision = (v: unknown): v is string | null =>
  v === null ||
  (typeof v === 'string' &&
    /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(v));
const ids = (v: unknown): v is string[] =>
  Array.isArray(v) &&
  v.length <= 20 &&
  v.every(studyId) &&
  new Set(v).size === v.length;
export function isStudyNote(v: unknown): v is StudyNote {
  return (
    object(v) &&
    exact(v, ['text', 'seconds', 'watched', 'practiced']) &&
    typeof v.text === 'string' &&
    v.text.length <= 8000 &&
    !v.text.includes('\0') &&
    (v.seconds === null ||
      (typeof v.seconds === 'number' &&
        Number.isInteger(v.seconds) &&
        v.seconds >= 0 &&
        v.seconds <= 86400)) &&
    typeof v.watched === 'boolean' &&
    typeof v.practiced === 'boolean'
  );
}
export function isStudySnapshot(v: unknown): v is StudySnapshot {
  return (
    object(v) &&
    exact(v, ['revision', 'note']) &&
    revision(v.revision) &&
    (v.note === null || (v.revision !== null && isStudyNote(v.note)))
  );
}
export function isQueueSnapshot(v: unknown): v is QueueSnapshot {
  return (
    object(v) &&
    exact(v, ['revision', 'ids']) &&
    revision(v.revision) &&
    ids(v.ids) &&
    (v.revision !== null || v.ids.length === 0)
  );
}
export function isNoteResult(
  v: unknown,
  update?: NoteUpdate,
): v is StudySnapshot {
  return (
    isStudySnapshot(v) &&
    (!update ||
      ((v.note === null
        ? update.note === null
        : update.note !== null &&
          v.note.text === update.note.text &&
          v.note.seconds === update.note.seconds &&
          v.note.watched === update.note.watched &&
          v.note.practiced === update.note.practiced) &&
        (v.revision !== update.expected_revision ||
          (v.revision === null && update.note === null))))
  );
}
export function isQueueResult(
  v: unknown,
  update?: QueueUpdate,
): v is QueueSnapshot {
  return (
    isQueueSnapshot(v) &&
    (!update ||
      (JSON.stringify(v.ids) === JSON.stringify(update.ids) &&
        v.revision !== update.expected_revision))
  );
}
export function studyInput(v: unknown, kind: 'note'): NoteUpdate;
export function studyInput(v: unknown, kind: 'queue'): QueueUpdate;
export function studyInput(
  v: unknown,
  kind: 'note' | 'queue',
): NoteUpdate | QueueUpdate;
export function studyInput(
  v: unknown,
  kind: 'note' | 'queue',
): NoteUpdate | QueueUpdate {
  if (
    !object(v) ||
    !exact(v, ['expected_revision', kind === 'note' ? 'note' : 'ids']) ||
    !revision(v.expected_revision)
  )
    throw new TypeError('Invalid study update.');
  if (kind === 'note' && (v.note === null || isStudyNote(v.note)))
    return { expected_revision: v.expected_revision, note: v.note };
  if (kind === 'queue' && ids(v.ids))
    return { expected_revision: v.expected_revision, ids: v.ids };
  throw new TypeError('Invalid study update.');
}
export function studyTarget(
  path: string,
  prefix: string,
):
  | { kind: 'queue' }
  | { kind: 'note'; id: string }
  | { kind: 'invalid' }
  | { kind: 'missing' } {
  if (path === `${prefix}/queue`) return { kind: 'queue' };
  if (!path.startsWith(`${prefix}/`)) return { kind: 'missing' };
  const match = new RegExp(`^${prefix}/notes/([^/]+)$`).exec(path);
  try {
    const id = decodeURIComponent(match?.[1] ?? '');
    if (studyId(id)) return { kind: 'note', id };
  } catch {
    /* Finite path only. */
  }
  return { kind: 'invalid' };
}
export async function studyBody(request: Request, kind: 'note' | 'queue') {
  if (
    request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !==
    'application/json'
  )
    return { error: 415 };
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(3000)]);
  try {
    if (!request.body) return { error: 422 };
    const bytes = await readBoundedBody(request.body, 49152, signal);
    return {
      value: studyInput(
        JSON.parse(new TextDecoder().decode(bytes)) as unknown,
        kind,
      ),
    };
  } catch (error) {
    return {
      error: error instanceof BodyLimitError ? 413 : signal.aborted ? 408 : 422,
    };
  }
}
