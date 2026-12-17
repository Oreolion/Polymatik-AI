import type {
  PathProgress,
  StepProgress,
} from '../../../packages/domain-types/src/learning-path.ts';
import {
  starterPath as path,
  checkPractice,
  updateStep,
} from './learning-path.ts';
import { learningReview, type LearningNotebook } from './learning-desk.ts';

type Practice = StepProgress['practice'];
export type ReviewItem = {
  id: string;
  reasons: string[];
  basePractice: Practice;
  result: Practice;
  supportOpened: boolean;
  supportBeforeCheck: boolean | null;
};
export type LearningReviewSession = {
  path: string;
  version: string;
  mode: 'flagged' | 'all';
  index: number;
  items: ReviewItem[];
};
const practices = ['not-tried', 'correct', 'retry'];
function validate(value: unknown): asserts value is LearningReviewSession {
  if (!value || typeof value !== 'object')
    throw new TypeError('Invalid review.');
  const s = value as LearningReviewSession;
  if (
    Object.keys(s).length !== 5 ||
    s.path !== path.id ||
    s.version !== path.version ||
    !['flagged', 'all'].includes(s.mode) ||
    !Array.isArray(s.items) ||
    !s.items.length ||
    s.items.length > path.steps.length ||
    !Number.isInteger(s.index) ||
    s.index < 0 ||
    s.index >= s.items.length ||
    new Set(s.items.map((item) => item?.id)).size !== s.items.length ||
    s.items.some(
      (item) =>
        !item ||
        Object.keys(item).length !== 6 ||
        !path.steps.some((step) => step.id === item.id) ||
        !Array.isArray(item.reasons) ||
        item.reasons.length > 3 ||
        item.reasons.some((r) => typeof r !== 'string' || r.length > 160) ||
        !practices.includes(item.basePractice) ||
        !practices.includes(item.result) ||
        typeof item.supportOpened !== 'boolean' ||
        (item.result === 'not-tried'
          ? item.supportBeforeCheck !== null
          : typeof item.supportBeforeCheck !== 'boolean'),
    )
  ) {
    throw new TypeError('Invalid review.');
  }
}
export function createLearningReview(
  progress: PathProgress,
  notebook: LearningNotebook,
  mode: 'flagged' | 'all',
): LearningReviewSession {
  const flagged = learningReview(progress, notebook);
  if (!['flagged', 'all'].includes(mode))
    throw new TypeError('Invalid review mode.');
  const selected =
    mode === 'flagged'
      ? flagged
      : path.steps.map((step) => ({
          id: step.id,
          reasons: ['You chose to review the whole path.'],
        }));
  const session: LearningReviewSession = {
    path: path.id,
    version: path.version,
    mode,
    index: 0,
    items: selected.map((step) => ({
      id: step.id,
      reasons: [...step.reasons],
      basePractice: progress.steps[step.id]!.practice,
      result: 'not-tried',
      supportOpened: false,
      supportBeforeCheck: null,
    })),
  };
  validate(session);
  return session;
}
function changeCurrent(
  session: LearningReviewSession,
  patch: Partial<ReviewItem>,
): LearningReviewSession {
  const next = {
    ...session,
    items: session.items.map((item, i) =>
      i === session.index ? { ...item, ...patch } : item,
    ),
  };
  validate(next);
  return next;
}
export function checkReviewAnswer(
  session: LearningReviewSession,
  answer: string,
) {
  validate(session);
  const current = session.items[session.index]!;
  const step = path.steps.find((s) => s.id === current.id)!;
  const feedback = checkPractice(step, answer);
  return {
    feedback,
    session:
      feedback === 'invalid'
        ? session
        : changeCurrent(session, {
            result: feedback,
            supportBeforeCheck: current.supportOpened,
          }),
  };
}
export function openReviewSupport(session: LearningReviewSession) {
  validate(session);
  return changeCurrent(session, { supportOpened: true });
}
export function moveReview(session: LearningReviewSession, index: number) {
  const next = { ...session, index };
  validate(next);
  return next;
}
export function reviewSummary(session: unknown) {
  validate(session);
  return session.items.map((item) => ({
    ...item,
    title: path.steps.find((s) => s.id === item.id)!.title,
  }));
}
export function applyReviewChecks(
  progress: PathProgress,
  session: LearningReviewSession,
) {
  validate(session);
  updateStep(progress, path.steps[0]!.id, {});
  // Only the explicit example outcomes are merged. Never replay stale completion,
  // reflection, confidence or navigation state from a session snapshot.
  for (const item of session.items) {
    if (
      item.result !== 'not-tried' &&
      progress.steps[item.id]!.practice !== item.basePractice
    )
      throw new TypeError('Example checks changed since this review started.');
  }
  return session.items.reduce(
    (value, item) =>
      item.result === 'not-tried'
        ? value
        : updateStep(value, item.id, { practice: item.result }),
    progress,
  );
}
