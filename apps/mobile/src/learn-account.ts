import { createApiClient, type ApiClientOptions } from '@polymatik/api-client';
import {
  learnPathId,
  learnPathInput,
  type LearnPathRecord,
  type LearnPathSnapshot,
  type LearnPathUpdate,
} from '@polymatik/domain-types/learn-account';

const OPAQUE_TOKEN_RE = /^[A-Za-z0-9._~%+/=-]{1,4096}$/;

const isValidToken = (value: unknown): value is string =>
  typeof value === 'string' && OPAQUE_TOKEN_RE.test(value);

function isUnauthorizedError(code: string): boolean {
  return code === 'unauthorized' || code === 'forbidden';
}

export type MobileLearnPathResult =
  | { status: 'ready'; snapshot: LearnPathSnapshot }
  | { status: 'invalid' }
  | { status: 'conflict' }
  | { status: 'limit' }
  | { status: 'unauthenticated' }
  | { status: 'unavailable' }
  | { status: 'aborted' };

/** Pure structural adapter from mobile Learn state to a durable account record. */
export function toLearnPathRecord(state: {
  progress: {
    version: string;
    current: string;
    steps: Record<
      string,
      {
        status: 'planned' | 'started' | 'completed' | 'skipped';
        practice: 'not-tried' | 'correct' | 'retry';
      }
    >;
  };
  notebook: {
    steps: Record<
      string,
      {
        reflection: string;
        confidence: 'unset' | 'new' | 'uncertain' | 'comfortable';
        revisit: boolean;
      }
    >;
  };
}): LearnPathRecord {
  const steps: LearnPathRecord['steps'] = {};
  const notebook: LearnPathRecord['notebook'] = {};
  for (const [id, entry] of Object.entries(state.progress.steps)) {
    const note = state.notebook.steps[id];
    steps[id] = { status: entry.status, practice: entry.practice };
    notebook[id] = note
      ? {
          reflection: note.reflection,
          confidence: note.confidence,
          revisit: note.revisit,
        }
      : { reflection: '', confidence: 'unset', revisit: false };
  }
  return {
    version: state.progress.version,
    current: state.progress.current,
    steps,
    notebook,
  };
}

type LearnStepShape = {
  status: 'planned' | 'started' | 'completed' | 'skipped';
  practice: 'not-tried' | 'correct' | 'retry';
};

type LearnReflectionShape = {
  reflection: string;
  confidence: 'unset' | 'new' | 'uncertain' | 'comfortable';
  revisit: boolean;
};

type LearnStateShape = {
  progress: {
    path: string;
    version: string;
    current: string;
    steps: Record<string, LearnStepShape>;
  };
  notebook: {
    path: string;
    version: string;
    steps: Record<string, LearnReflectionShape>;
  };
};

/** Merge a server LearnPathRecord back onto a path's default step map safely. */
export function mergeLearnPathRecord(
  fallback: LearnStateShape,
  record: LearnPathRecord,
): LearnStateShape {
  const stepIds = Object.keys(fallback.progress.steps);
  const steps: Record<string, LearnStepShape> = {};
  const notebookSteps: Record<string, LearnReflectionShape> = {};
  for (const id of stepIds) {
    const defaultStep = fallback.progress.steps[id]!;
    const defaultNote = fallback.notebook.steps[id]!;
    const remoteStep = record.steps[id];
    const remoteNote = record.notebook[id];
    steps[id] = remoteStep
      ? { status: remoteStep.status, practice: remoteStep.practice }
      : { ...defaultStep };
    notebookSteps[id] = remoteNote
      ? {
          reflection: remoteNote.reflection,
          confidence: remoteNote.confidence,
          revisit: remoteNote.revisit,
        }
      : { ...defaultNote };
  }
  const current = stepIds.includes(record.current)
    ? record.current
    : fallback.progress.current;
  return {
    progress: {
      ...fallback.progress,
      current,
      steps,
    },
    notebook: {
      ...fallback.notebook,
      steps: notebookSteps,
    },
  };
}

export async function loadMobileLearnPath(
  options: ApiClientOptions,
  token: string,
  pathId: string,
  signal?: AbortSignal,
): Promise<MobileLearnPathResult> {
  if (!isValidToken(token)) return { status: 'unauthenticated' };
  if (!learnPathId(pathId)) return { status: 'invalid' };
  if (signal?.aborted) return { status: 'aborted' };

  try {
    const client = createApiClient(options);
    const result = await client.learnPath(pathId, undefined, token, signal);
    if (result.error) {
      if (isUnauthorizedError(result.error.error.code)) {
        return { status: 'unauthenticated' };
      }
      if (result.error.error.code === 'validation_error') {
        return { status: 'invalid' };
      }
      return { status: 'unavailable' };
    }
    return { status: 'ready', snapshot: result.data };
  } catch {
    return signal?.aborted ? { status: 'aborted' } : { status: 'unavailable' };
  }
}

export async function saveMobileLearnPath(
  options: ApiClientOptions,
  token: string,
  pathId: string,
  update: LearnPathUpdate,
  signal?: AbortSignal,
): Promise<MobileLearnPathResult> {
  if (!isValidToken(token)) return { status: 'unauthenticated' };
  if (!learnPathId(pathId)) return { status: 'invalid' };
  let validated: LearnPathUpdate;
  try {
    validated = learnPathInput(update);
  } catch {
    return { status: 'invalid' };
  }
  if (signal?.aborted) return { status: 'aborted' };

  try {
    const client = createApiClient(options);
    const result = await client.learnPath(pathId, validated, token, signal);
    if (result.error) {
      const code = result.error.error.code;
      if (isUnauthorizedError(code)) return { status: 'unauthenticated' };
      if (code === 'learn_conflict' || code === 'account_changed') {
        return { status: 'conflict' };
      }
      if (code === 'learn_limit') return { status: 'limit' };
      if (code === 'validation_error') return { status: 'invalid' };
      return { status: 'unavailable' };
    }
    return { status: 'ready', snapshot: result.data };
  } catch {
    return signal?.aborted ? { status: 'aborted' } : { status: 'unavailable' };
  }
}
