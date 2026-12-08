import { readBoundedBody } from '@polymatik/domain-types/bounded-body';
import {
  studyId,
  studyInput,
  isNoteResult,
  isQueueResult,
  type NoteUpdate,
  type QueueUpdate,
} from '@polymatik/domain-types/study';
import { manualTimestamp, type StudyDraft } from './video-workspace.ts';
type Options = {
  accountId: string;
  signal?: AbortSignal;
  fetch?: typeof fetch;
};
export class AccountStudyError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string) {
    super('Account study request failed.');
    this.status = status;
    this.code = code;
  }
}
async function request(
  path: string,
  update: NoteUpdate | QueueUpdate | undefined,
  options: Options,
) {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(options.accountId))
    throw new AccountStudyError(422, 'INVALID_ACCOUNT');
  const signal = AbortSignal.any([
    ...(options.signal ? [options.signal] : []),
    AbortSignal.timeout(10000),
  ]);
  signal.throwIfAborted();
  const response = await (options.fetch ?? fetch)(
    `/api/account/v2/study/${path}`,
    {
      method: update ? 'PUT' : 'GET',
      credentials: 'same-origin',
      redirect: 'manual',
      signal,
      headers: {
        accept: 'application/json',
        'x-polymatik-account': options.accountId,
        ...(update ? { 'content-type': 'application/json' } : {}),
      },
      ...(update ? { body: JSON.stringify(update) } : {}),
    },
  );
  if (
    response.type === 'opaqueredirect' ||
    (response.status >= 300 && response.status < 400) ||
    !response.body
  )
    throw new AccountStudyError(502, 'INVALID_RESPONSE');
  const value: unknown = JSON.parse(
    new TextDecoder().decode(
      await readBoundedBody(response.body, 49152, signal),
    ),
  );
  signal.throwIfAborted();
  if (!response.ok) {
    const code =
      value &&
      typeof value === 'object' &&
      typeof Reflect.get(value, 'code') === 'string'
        ? String(Reflect.get(value, 'code'))
        : 'STUDY_UNAVAILABLE';
    throw new AccountStudyError(
      response.status,
      [
        'STUDY_CONFLICT',
        'STUDY_LIMIT',
        'ACCOUNT_CHANGED',
        'UNAUTHORIZED',
      ].includes(code)
        ? code
        : 'STUDY_UNAVAILABLE',
    );
  }
  return value;
}
export async function accountNote(
  id: string,
  update: NoteUpdate | undefined,
  options: Options,
) {
  if (!studyId(id)) throw new AccountStudyError(422, 'INVALID_LESSON');
  const value = await request(
    `notes/${id}`,
    update ? studyInput(update, 'note') : undefined,
    options,
  );
  if (!isNoteResult(value, update))
    throw new AccountStudyError(502, 'INVALID_RESPONSE');
  return value;
}
export async function accountQueue(
  update: QueueUpdate | undefined,
  options: Options,
) {
  const value = await request(
    'queue',
    update ? studyInput(update, 'queue') : undefined,
    options,
  );
  if (!isQueueResult(value, update))
    throw new AccountStudyError(502, 'INVALID_RESPONSE');
  return value;
}
export function toAccountNote(draft: StudyDraft) {
  const seconds = draft.timestamp ? manualTimestamp(draft.timestamp) : null;
  if (draft.timestamp && seconds === null)
    throw new TypeError('Invalid manual timestamp.');
  return {
    text: draft.text,
    seconds,
    watched: draft.watched,
    practiced: draft.practiced,
  };
}
export function formatStudyTime(seconds: number | null) {
  if (seconds === null) return '';
  return `${Math.floor(seconds / 3600)}:${String(Math.floor((seconds % 3600) / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}
