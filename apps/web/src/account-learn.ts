import { readBoundedBody } from '@polymatik/domain-types/bounded-body';
import {
  isLearnPathResult,
  learnPathId,
  learnPathInput,
  type LearnPathRecord,
  type LearnPathSnapshot,
  type LearnPathUpdate,
} from '@polymatik/domain-types/learn-account';
import type { PathProgress } from '../../../packages/domain-types/src/learning-path.ts';
import { emptyProgress, starterPath } from './learning-path.ts';
import { emptyNotebook, type LearningNotebook } from './learning-desk.ts';

type Options = {
  accountId: string;
  signal?: AbortSignal;
  fetch?: typeof fetch;
};

export class AccountLearnError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string) {
    super('Account learning path request failed.');
    this.status = status;
    this.code = code;
  }
}

export function toLearnPathRecord(
  progress: PathProgress,
  notebook: LearningNotebook,
): LearnPathRecord {
  const steps: LearnPathRecord['steps'] = {};
  const notes: LearnPathRecord['notebook'] = {};
  for (const step of starterPath.steps) {
    const p = progress.steps[step.id];
    const n = notebook.steps[step.id];
    steps[step.id] = p
      ? { status: p.status, practice: p.practice }
      : { status: 'planned', practice: 'not-tried' };
    notes[step.id] = n
      ? {
          reflection: n.reflection,
          confidence: n.confidence,
          revisit: n.revisit,
        }
      : { reflection: '', confidence: 'unset', revisit: false };
  }
  const current = starterPath.steps.some((s) => s.id === progress.current)
    ? progress.current
    : starterPath.steps[0]!.id;
  return {
    version: starterPath.version,
    current,
    steps,
    notebook: notes,
  };
}

export function mergeLearnPathRecord(record: LearnPathRecord): {
  progress: PathProgress;
  notebook: LearningNotebook;
} {
  const progress = emptyProgress();
  const notebook = emptyNotebook();
  const stepIds = starterPath.steps.map((s) => s.id);
  for (const id of stepIds) {
    const remoteStep = record.steps[id];
    const remoteNote = record.notebook[id];
    if (remoteStep) {
      progress.steps[id] = {
        status: remoteStep.status,
        practice: remoteStep.practice,
      };
    }
    if (remoteNote) {
      notebook.steps[id] = {
        reflection: remoteNote.reflection,
        confidence: remoteNote.confidence,
        revisit: remoteNote.revisit,
      };
    }
  }
  if (stepIds.includes(record.current)) {
    progress.current = record.current;
  }
  return { progress, notebook };
}

export async function accountLearnPath(
  pathId: string,
  update: LearnPathUpdate | undefined,
  options: Options,
): Promise<LearnPathSnapshot> {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(options.accountId)) {
    throw new AccountLearnError(422, 'INVALID_ACCOUNT');
  }
  if (!learnPathId(pathId)) {
    throw new AccountLearnError(422, 'INVALID_PATH');
  }
  const validated = update ? learnPathInput(update) : undefined;
  const signal = AbortSignal.any([
    ...(options.signal ? [options.signal] : []),
    AbortSignal.timeout(10000),
  ]);
  signal.throwIfAborted();
  const response = await (options.fetch ?? fetch)(
    `/api/account/v2/learn/paths/${pathId}`,
    {
      method: validated ? 'PUT' : 'GET',
      credentials: 'same-origin',
      redirect: 'manual',
      signal,
      headers: {
        accept: 'application/json',
        'x-polymatik-account': options.accountId,
        ...(validated ? { 'content-type': 'application/json' } : {}),
      },
      ...(validated ? { body: JSON.stringify(validated) } : {}),
    },
  );
  if (
    response.type === 'opaqueredirect' ||
    (response.status >= 300 && response.status < 400) ||
    !response.body
  ) {
    throw new AccountLearnError(502, 'INVALID_RESPONSE');
  }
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
        : 'LEARN_UNAVAILABLE';
    throw new AccountLearnError(
      response.status,
      [
        'LEARN_CONFLICT',
        'LEARN_LIMIT',
        'ACCOUNT_CHANGED',
        'UNAUTHORIZED',
      ].includes(code)
        ? code
        : 'LEARN_UNAVAILABLE',
    );
  }
  if (!isLearnPathResult(value, validated)) {
    throw new AccountLearnError(502, 'INVALID_RESPONSE');
  }
  return value;
}
