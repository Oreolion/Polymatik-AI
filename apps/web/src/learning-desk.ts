import type { PathProgress } from '../../../packages/domain-types/src/learning-path.ts';
import { starterPath as path, updateStep } from './learning-path.ts';

export type LearningReflection = {
  reflection: string;
  confidence: 'unset' | 'new' | 'uncertain' | 'comfortable';
  revisit: boolean;
};
export type LearningNotebook = {
  path: string;
  version: string;
  steps: Record<string, LearningReflection>;
};
export const notebookKey = `polymatik.notebook.${path.id}.${path.version}.v1`;
export function emptyNotebook(): LearningNotebook {
  return {
    path: path.id,
    version: path.version,
    steps: Object.fromEntries(
      path.steps.map((step) => [
        step.id,
        {
          reflection: '',
          confidence: 'unset',
          revisit: false,
        },
      ]),
    ),
  };
}
function validNotebook(value: unknown): value is LearningNotebook {
  if (!value || typeof value !== 'object') return false;
  const n = value as LearningNotebook;
  return (
    Object.keys(n).length === 3 &&
    n.path === path.id &&
    n.version === path.version &&
    !!n.steps &&
    typeof n.steps === 'object' &&
    Object.keys(n.steps).length === path.steps.length &&
    path.steps.every(({ id }) => {
      const s = n.steps[id];
      return (
        s &&
        Object.keys(s).length === 3 &&
        typeof s.reflection === 'string' &&
        s.reflection.length <= 2000 &&
        typeof s.revisit === 'boolean' &&
        ['unset', 'new', 'uncertain', 'comfortable'].includes(s.confidence)
      );
    })
  );
}
export function editNotebook(
  notebook: LearningNotebook,
  id: string,
  patch: Partial<LearningReflection>,
): LearningNotebook {
  if (!validNotebook(notebook) || !path.steps.some((s) => s.id === id))
    throw new TypeError('Invalid learning record.');
  const next = {
    ...notebook,
    steps: { ...notebook.steps, [id]: { ...notebook.steps[id], ...patch } },
  };
  if (!validNotebook(next)) throw new TypeError('Invalid learning record.');
  return next;
}
function validateProgress(progress: PathProgress) {
  // Reuse the existing version and status validator; no changes are made.
  updateStep(progress, path.steps[0]!.id, {});
}
export function learningReview(
  progress: PathProgress,
  notebook: LearningNotebook,
) {
  validateProgress(progress);
  if (!validNotebook(notebook)) throw new TypeError('Invalid learning record.');
  return path.steps.flatMap((step) => {
    const notes = notebook.steps[step.id]!;
    const reasons = [
      ...(notes.revisit ? ['You chose to revisit this.'] : []),
      ...(progress.steps[step.id]!.practice === 'retry'
        ? ['The last example needs another try.']
        : []),
      ...(notes.confidence === 'uncertain'
        ? ['You marked this as still uncertain.']
        : []),
    ];
    return reasons.length ? [{ id: step.id, title: step.title, reasons }] : [];
  });
}
export function learningNext(
  progress: PathProgress,
  notebook: LearningNotebook,
) {
  validateProgress(progress);
  const review = learningReview(progress, notebook);
  const started = path.steps.find(
    (s) => progress.steps[s.id]!.status === 'started',
  );
  const planned = path.steps.find(
    (s) => progress.steps[s.id]!.status === 'planned',
  );
  const skipped = path.steps.find(
    (s) => progress.steps[s.id]!.status === 'skipped',
  );
  const step = started ?? planned ?? skipped;
  if (step)
    return {
      id: step.id,
      title: step.title,
      kind: 'continue',
      reason: started
        ? 'Pick up a step you started.'
        : planned
          ? 'The next unstarted investigation in this path.'
          : 'All remaining steps were skipped. Return when you feel ready.',
    };
  const item = review[0] ?? path.steps[0]!;
  return {
    id: item.id,
    title: item.title,
    kind: 'review',
    reason: review.length
      ? 'Return to an idea on your review list.'
      : 'All steps are marked complete. Revisit a connection or explore the source.',
  };
}
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
export function readNotebook(store: Store): {
  status: 'ready' | 'invalid' | 'unavailable';
  raw: string | null;
  value: LearningNotebook | null;
} {
  let raw: string | null = null;
  try {
    raw = store.getItem(notebookKey);
    if (raw === null) return { status: 'ready', raw, value: null };
    if (raw.length > 64000) return { status: 'invalid', raw, value: null };
    const value: unknown = JSON.parse(raw);
    return validNotebook(value)
      ? { status: 'ready', raw, value }
      : { status: 'invalid', raw, value: null };
  } catch {
    return {
      status: raw === null ? 'unavailable' : 'invalid',
      raw,
      value: null,
    };
  }
}
export function saveNotebook(
  store: Store,
  value: LearningNotebook | null,
  expected: string | null,
): 'saved' | 'conflict' | 'unavailable' | 'invalid' {
  if (value !== null && !validNotebook(value)) return 'invalid';
  try {
    if (store.getItem(notebookKey) !== expected) return 'conflict';
    if (value === null) store.removeItem(notebookKey);
    else store.setItem(notebookKey, JSON.stringify(value));
    return 'saved';
  } catch {
    return 'unavailable';
  }
}
export function exportLearningRecord(
  progress: PathProgress,
  notebook: LearningNotebook,
): string {
  validateProgress(progress);
  if (!validNotebook(notebook)) throw new TypeError('Invalid learning record.');
  return JSON.stringify(
    {
      scope: 'browser-learning-record',
      schema_version: 1,
      mastery_assessed: false,
      progress,
      notebook,
    },
    null,
    2,
  );
}
