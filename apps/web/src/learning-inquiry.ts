import type { LearnPathRecord } from '@polymatik/domain-types/learn-account';
import {
  FEEDBACK_PILOT_ID,
  feedbackPilotLesson,
  isLearningEvidenceList,
  normalizeInquiryText,
  type InquiryTaskId,
  type LearningEvidenceAttempt,
} from '@polymatik/domain-types/learning-evidence';

export type InquiryMemoryDecision = 'pending' | 'declined' | 'saved';

export type InquirySessionState = {
  priorKnowledge: string;
  activeTask: InquiryTaskId;
  attempts: LearningEvidenceAttempt[];
  memoryDecision: InquiryMemoryDecision;
};

export const inquiryStorageKey = `polymatik.inquiry.${FEEDBACK_PILOT_ID}.${feedbackPilotLesson.version}`;

export function emptyInquiryState(): InquirySessionState {
  return {
    priorKnowledge: '',
    activeTask: 'oscillation-explanation',
    attempts: [],
    memoryDecision: 'pending',
  };
}

export function inquirySnapshot(state: InquirySessionState): string {
  return JSON.stringify(state);
}

function isValidInquiryState(v: unknown): v is InquirySessionState {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const obj = v as Record<string, unknown>;
  return (
    Object.keys(obj).length === 4 &&
    typeof obj.priorKnowledge === 'string' &&
    obj.priorKnowledge.length <= 1000 &&
    [
      'oscillation-explanation',
      'delayed-thermostat',
      'queue-transfer',
    ].includes(String(obj.activeTask)) &&
    isLearningEvidenceList(obj.attempts) &&
    ['pending', 'declined', 'saved'].includes(String(obj.memoryDecision))
  );
}

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export function readInquiryState(store: Store): {
  status: 'ready' | 'invalid' | 'unavailable';
  raw: string | null;
  value: InquirySessionState | null;
} {
  try {
    const raw = store.getItem(inquiryStorageKey);
    if (raw === null) return { status: 'ready', raw, value: null };
    if (raw.length > 32768) return { status: 'invalid', raw, value: null };
    const parsed: unknown = JSON.parse(raw);
    return isValidInquiryState(parsed)
      ? { status: 'ready', raw, value: parsed }
      : { status: 'invalid', raw, value: null };
  } catch {
    return { status: 'unavailable', raw: null, value: null };
  }
}

export function saveInquiryState(
  store: Store,
  state: InquirySessionState | null,
  expectedRaw: string | null,
): 'saved' | 'conflict' | 'unavailable' {
  try {
    const current = store.getItem(inquiryStorageKey);
    if (current !== expectedRaw) return 'conflict';
    if (state === null) {
      store.removeItem(inquiryStorageKey);
      return 'saved';
    }
    const serialized = inquirySnapshot(state);
    if (serialized.length > 32768) return 'unavailable';
    store.setItem(inquiryStorageKey, serialized);
    return 'saved';
  } catch {
    return 'unavailable';
  }
}

export function toInquiryAccountRecord(
  state: InquirySessionState,
): LearnPathRecord {
  const explainAttempts = state.attempts.filter((a) => a.stage === 'explain');
  const applyAttempts = state.attempts.filter((a) => a.stage === 'apply');
  const explainMet = explainAttempts.some((a) =>
    a.criteria.every((c) => c.status === 'met'),
  );
  const applyMet = applyAttempts.some((a) =>
    a.criteria.every((c) => c.status === 'met'),
  );
  const currentStep =
    state.activeTask === 'oscillation-explanation' ? 'explain' : 'apply';
  return {
    version: feedbackPilotLesson.version,
    current: currentStep,
    steps: {
      explain: {
        status: explainMet
          ? 'completed'
          : explainAttempts.length
            ? 'started'
            : 'planned',
        practice: explainMet
          ? 'correct'
          : explainAttempts.length
            ? 'retry'
            : 'not-tried',
      },
      apply: {
        status: applyMet
          ? 'completed'
          : applyAttempts.length
            ? 'started'
            : 'planned',
        practice: applyMet
          ? 'correct'
          : applyAttempts.length
            ? 'retry'
            : 'not-tried',
      },
    },
    notebook: {
      explain: {
        reflection: normalizeInquiryText(state.priorKnowledge, 1000),
        confidence: 'unset',
        revisit: false,
      },
      apply: {
        reflection:
          state.memoryDecision === 'declined'
            ? 'memory:declined'
            : state.memoryDecision === 'saved'
              ? 'memory:saved'
              : '',
        confidence: 'unset',
        revisit: false,
      },
    },
    evidence: state.attempts,
  };
}

export function fromInquiryAccountRecord(
  record: LearnPathRecord,
): InquirySessionState {
  const attempts = record.evidence ? [...record.evidence] : [];
  const latest = attempts.at(-1);
  const activeTask: InquiryTaskId =
    latest?.next_action === 'queue-transfer-exercise'
      ? 'queue-transfer'
      : latest?.next_action === 'delayed-thermostat-exercise'
        ? 'delayed-thermostat'
        : record.current === 'apply'
          ? 'delayed-thermostat'
          : 'oscillation-explanation';
  const memoryFlag = record.notebook.apply?.reflection ?? '';
  const memoryDecision: InquiryMemoryDecision =
    memoryFlag === 'memory:declined'
      ? 'declined'
      : memoryFlag === 'memory:saved'
        ? 'saved'
        : 'pending';
  return {
    priorKnowledge: record.notebook.explain?.reflection ?? '',
    activeTask,
    attempts,
    memoryDecision,
  };
}
