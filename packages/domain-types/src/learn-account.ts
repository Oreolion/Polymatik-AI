import {
  BodyLimitError,
  readBoundedBody,
} from '@polymatik/domain-types/bounded-body';
import {
  isLearningEvidenceList,
  type LearningEvidenceAttempt,
} from '@polymatik/domain-types/learning-evidence';

export type LearnStepProgress = {
  status: 'planned' | 'started' | 'completed' | 'skipped';
  practice: 'not-tried' | 'correct' | 'retry';
};

export type LearnStepReflection = {
  reflection: string;
  confidence: 'unset' | 'new' | 'uncertain' | 'comfortable';
  revisit: boolean;
};

/** Bounded cross-platform account learning path record; never implies assessed mastery. */
export type LearnPathRecord = {
  version: string;
  current: string;
  steps: Record<string, LearnStepProgress>;
  notebook: Record<string, LearnStepReflection>;
  evidence?: readonly LearningEvidenceAttempt[];
};

export type LearnPathSnapshot = {
  revision: string | null;
  record: LearnPathRecord | null;
};

export type LearnPathUpdate = {
  expected_revision: string | null;
  record: LearnPathRecord | null;
};

const MAX_STEPS = 20;
const MAX_REFLECTION_LENGTH = 2000;
const MAX_RECORD_BYTES = 32768;

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const hasExactKeys = (v: Record<string, unknown>, keys: readonly string[]) =>
  Object.keys(v).length === keys.length &&
  keys.every((key) => Object.hasOwn(v, key));

export const learnPathId = (v: unknown): v is string =>
  typeof v === 'string' && /^[a-z][a-z0-9-]{0,47}$/.test(v);

const isVersion = (v: unknown): v is string =>
  typeof v === 'string' && /^[a-z0-9][a-z0-9-]{0,31}$/.test(v);

const isRevision = (v: unknown): v is string | null =>
  v === null ||
  (typeof v === 'string' &&
    /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(v));

function isStepProgress(v: unknown): v is LearnStepProgress {
  return (
    isObject(v) &&
    hasExactKeys(v, ['status', 'practice']) &&
    ['planned', 'started', 'completed', 'skipped'].includes(String(v.status)) &&
    ['not-tried', 'correct', 'retry'].includes(String(v.practice))
  );
}

function isStepReflection(v: unknown): v is LearnStepReflection {
  return (
    isObject(v) &&
    hasExactKeys(v, ['reflection', 'confidence', 'revisit']) &&
    typeof v.reflection === 'string' &&
    v.reflection.length <= MAX_REFLECTION_LENGTH &&
    !v.reflection.includes('\0') &&
    ['unset', 'new', 'uncertain', 'comfortable'].includes(
      String(v.confidence),
    ) &&
    typeof v.revisit === 'boolean'
  );
}

export function isLearnPathRecord(v: unknown): v is LearnPathRecord {
  if (!isObject(v)) return false;
  const keys = Object.keys(v);
  const allowed = ['version', 'current', 'steps', 'notebook', 'evidence'];
  if (
    !keys.every((key) => allowed.includes(key)) ||
    !Object.hasOwn(v, 'version') ||
    !Object.hasOwn(v, 'current') ||
    !Object.hasOwn(v, 'steps') ||
    !Object.hasOwn(v, 'notebook') ||
    !isVersion(v.version) ||
    !learnPathId(v.current) ||
    !isObject(v.steps) ||
    !isObject(v.notebook) ||
    (Object.hasOwn(v, 'evidence') && !isLearningEvidenceList(v.evidence))
  ) {
    return false;
  }
  const stepIds = Object.keys(v.steps);
  const noteIds = Object.keys(v.notebook);
  if (
    stepIds.length < 1 ||
    stepIds.length > MAX_STEPS ||
    stepIds.length !== noteIds.length ||
    !Object.hasOwn(v.steps, v.current)
  ) {
    return false;
  }
  for (const id of stepIds) {
    if (
      !learnPathId(id) ||
      !Object.hasOwn(v.notebook, id) ||
      !isStepProgress(v.steps[id]) ||
      !isStepReflection(v.notebook[id])
    ) {
      return false;
    }
  }
  return (
    new TextEncoder().encode(JSON.stringify(v)).byteLength <= MAX_RECORD_BYTES
  );
}

export function isLearnPathSnapshot(v: unknown): v is LearnPathSnapshot {
  return (
    isObject(v) &&
    hasExactKeys(v, ['revision', 'record']) &&
    isRevision(v.revision) &&
    (v.record === null || (v.revision !== null && isLearnPathRecord(v.record)))
  );
}

export function isLearnPathResult(
  v: unknown,
  update?: LearnPathUpdate,
): v is LearnPathSnapshot {
  if (!isLearnPathSnapshot(v)) return false;
  if (!update) return true;
  const sameRecord =
    v.record === null
      ? update.record === null
      : update.record !== null &&
        JSON.stringify(v.record) === JSON.stringify(update.record);
  const validRevision =
    v.revision !== update.expected_revision ||
    (v.revision === null && update.record === null);
  return sameRecord && validRevision;
}

export function learnPathInput(v: unknown): LearnPathUpdate {
  if (
    !isObject(v) ||
    !hasExactKeys(v, ['expected_revision', 'record']) ||
    !isRevision(v.expected_revision) ||
    !(v.record === null || isLearnPathRecord(v.record))
  ) {
    throw new TypeError('Invalid learn path update.');
  }
  return { expected_revision: v.expected_revision, record: v.record };
}

export function learnPathTarget(
  path: string,
  prefix: string,
): { kind: 'path'; id: string } | { kind: 'invalid' } | { kind: 'missing' } {
  if (!path.startsWith(`${prefix}/`)) return { kind: 'missing' };
  const match = new RegExp(`^${prefix}/paths/([^/]+)$`).exec(path);
  try {
    const id = decodeURIComponent(match?.[1] ?? '');
    if (learnPathId(id)) return { kind: 'path', id };
  } catch {
    /* Finite path only. */
  }
  return { kind: 'invalid' };
}

export async function learnPathBody(request: Request) {
  if (
    request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !==
    'application/json'
  ) {
    return { error: 415 };
  }
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(3000)]);
  try {
    if (!request.body) return { error: 422 };
    const bytes = await readBoundedBody(request.body, 49152, signal);
    return {
      value: learnPathInput(
        JSON.parse(new TextDecoder().decode(bytes)) as unknown,
      ),
    };
  } catch (error) {
    return {
      error: error instanceof BodyLimitError ? 413 : signal.aborted ? 408 : 422,
    };
  }
}
