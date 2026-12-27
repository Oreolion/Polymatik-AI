/**
 * Shared learning-evidence contracts and deterministic pilot rubric for
 * Order 1 (Handoff V2): Explanation and Application.
 *
 * Invariants:
 * - Reading completion or self-reported confidence never awards mastery.
 * - Independent vs. hinted assistance is recorded explicitly per attempt.
 * - Original attempts are retained on retry and on learner disagreement/correction.
 * - Follow-up suggestions always include an inspectable reason and remain usable
 *   when memory is declined or unavailable.
 */

export const FEEDBACK_PILOT_ID = 'feedback-oscillation';
export const FEEDBACK_PILOT_CONCEPT = 'negative-feedback-and-delay';
export const FEEDBACK_RUBRIC_VERSION = 'feedback-oscillation-rubric-v1';
export const MAX_EVIDENCE_ATTEMPTS = 20;
export const MAX_ATTEMPT_LENGTH = 2000;
export const MAX_CORRECTION_LENGTH = 1000;

export type AssistanceLevel = 'independent' | 'hinted';
export type InquiryStage = 'explain' | 'apply';
export type InquiryTaskId =
  | 'oscillation-explanation'
  | 'delayed-thermostat'
  | 'queue-transfer';
export type RubricCriterionStatus = 'met' | 'partial' | 'missing';
export type InquiryConfidence =
  | 'unset'
  | 'uncertain'
  | 'developing'
  | 'confident';
export type InquiryNextAction =
  | 'revisit-feedback-loop'
  | 'delayed-thermostat-exercise'
  | 'queue-transfer-exercise'
  | 'ready-for-next-topic';

export type RubricCriterionResult = {
  id: string;
  label: string;
  status: RubricCriterionStatus;
  feedback: string;
};

export type LearnerCorrection = {
  disagreed: boolean;
  note: string;
  updated_at: string;
};

export type LearningEvidenceAttempt = {
  id: string;
  concept: string;
  stage: InquiryStage;
  task_id: InquiryTaskId;
  attempt: string;
  assistance: AssistanceLevel;
  rubric_version: string;
  criteria: readonly RubricCriterionResult[];
  summary: string;
  next_action: InquiryNextAction;
  next_reason: string;
  confidence: InquiryConfidence;
  correction: LearnerCorrection | null;
  submitted_at: string;
};

export type MemoryProposal = {
  kind: 'goal' | 'semantic';
  value: string;
  source_ref: string;
  rationale: string;
};

export type PilotTaskPrompt = {
  id: InquiryTaskId;
  stage: InquiryStage;
  title: string;
  prompt: string;
  hints: readonly string[];
  analogyNote?: string;
};

export const feedbackPilotLesson = {
  id: FEEDBACK_PILOT_ID,
  version: 'pilot-1',
  concept: FEEDBACK_PILOT_CONCEPT,
  rubricVersion: FEEDBACK_RUBRIC_VERSION,
  question: 'Why can a system that corrects errors still oscillate?',
  introduction:
    'A negative-feedback system measures where it is, compares that measurement against a target, and pushes in the opposite direction to close the gap. Yet real systems do not sense or act instantaneously: heat takes time to travel across a room, sensors sample periodically, and new server capacity takes minutes to warm up. When corrective action responds to outdated information, the push can keep driving past the target and trigger a swing back the other way.',
  priorKnowledgePrompt:
    'Before writing your explanation, what do you already know about how a home thermostat keeps a room near its target temperature?',
  tasks: {
    'oscillation-explanation': {
      id: 'oscillation-explanation',
      stage: 'explain',
      title: 'Explain the mechanism in your own words',
      prompt:
        'Keep hints closed for an independent attempt. Explain why a negative-feedback system designed to reduce error can still overshoot its target and oscillate back and forth.',
      hints: [
        'Trace two moments separately: when the room actually reaches the target temperature, and when the thermostat finally notices and turns the heater off.',
        'Combine two mechanisms: (1) corrective action pushes opposite the measured error, and (2) delay/lag means the correction arrives late and overshoots the target, causing a reverse correction.',
      ],
    },
    'delayed-thermostat': {
      id: 'delayed-thermostat',
      stage: 'apply',
      title: 'Apply to delayed thermostat readings',
      prompt:
        'Suppose a thermostat only receives temperature readings from 10 minutes ago. Predict what happens to the room temperature over an hour, explain why, and name one limit of comparing other real-world systems to a thermostat.',
      hints: [
        'Ask what the heater is still doing for the 10 minutes after the room has already warmed up to the setpoint.',
        'For an analogy limit, notice what a simple on/off room heater ignores (such as outside weather changes, open windows, or systems with multiple competing actors).',
      ],
      analogyNote: 'Focusing on timing delay after capturing error correction.',
    },
    'queue-transfer': {
      id: 'queue-transfer',
      stage: 'apply',
      title: 'Transfer to a service queue & autoscaler',
      prompt:
        'A web service watches its request queue and adds servers whenever latency rises above a target, but new servers take 5 minutes to boot. Predict what happens during a traffic burst, explain the mechanism, and state one limit where a software queue behaves differently from a room thermostat.',
      hints: [
        'While servers are booting for 5 minutes, latency stays high—so the autoscaler may keep ordering even more servers before the first batch helps, then scale down too aggressively once latency drops.',
        'Unlike room temperature, a request queue can experience client retries, timeouts, dropped requests, or hard saturation ceilings that do not reverse linearly.',
      ],
      analogyNote:
        'Cross-domain transfer from physical thermal control to software queues.',
    },
  } satisfies Record<InquiryTaskId, PilotTaskPrompt>,
} as const;

const ISO_RE =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/;
const ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/;
const CONTROL_CHAR_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const hasExactKeys = (v: Record<string, unknown>, keys: readonly string[]) =>
  Object.keys(v).length === keys.length &&
  keys.every((key) => Object.hasOwn(v, key));
const cleanText = (v: unknown, max: number): v is string =>
  typeof v === 'string' && v.length <= max && !CONTROL_CHAR_RE.test(v);

export function normalizeInquiryText(raw: string, max: number): string {
  return raw.replace(/\r\n?/g, '\n').trim().slice(0, max);
}

// Deterministic concept detectors for rubric v1 (word-boundary regexes, zero model calls).
const ERROR_CORRECTION_RE =
  /\b(error|target|setpoint|set point|goal|desired|gap|difference|correct\w*|negative feedback|push(?:es|ing)? back|oppos\w*|reduc\w*|compensat\w*|turn(?:s|ing)? (?:on|off)|heater|cool\w*|regul\w*)\b/i;
const DIRECTIONAL_ACTION_RE =
  /\b(correct\w*|reduc\w*|oppos\w*|push(?:es|ing)? back|bring(?:s|ing)? (?:it )?back|adjust\w*|turn(?:s|ing)? (?:on|off)|add(?:s|ing)?|remov\w*|scale(?:s|d)? (?:up|down)|compensat\w*|counteract\w*)\b/i;
const DELAY_TIMING_RE =
  /\b(delay\w*|lag\w*|late|too late|outdated|stale|old (?:data|reading|information|measurement)|time to|minutes?|seconds?|inertia|slow\w*|before it (?:reacts|notices|arrives|takes effect)|boot(?:ing|s)?|warm(?:s|ing)? up|phase|timing)\b/i;
const OVERSHOOT_CYCLE_RE =
  /\b(overshoot\w*|undershoot\w*|past the (?:target|setpoint|goal)|too far|too hot|too cold|too many|overcorrect\w*|swing\w*|oscillat\w*|cycle\w*|back and forth|bounce\w*|repeat\w*|wave|ringing|fluctuat\w*)\b/i;
const ANALOGY_LIMIT_RE =
  /\b(limit\w*|unlike|differ\w*|however|breaks down|doesn'?t capture|does not capture|doesn'?t account|does not account|weather|window|nonlinear|non-linear|retr(?:y|ies|ying)|timeout\w*|drop(?:ped|ping|s)?|saturat\w*|crash\w*|multiple|competing|human|noise|outside|external|discrete|capacity|queue backlog|memory|cost)\b/i;
const QUEUE_DOMAIN_RE =
  /\b(queue|server\w*|worker\w*|traffic|request\w*|latency|autoscal\w*|scale(?:s|d)? (?:up|down)|boot\w*|capacity|load|backlog|throughput|instance\w*)\b/i;
const THERMOSTAT_DOMAIN_RE =
  /\b(thermostat|room|heat\w*|cool\w*|temperature|furnace|warm\w*|cold|hot|reading\w*|sensor)\b/i;

function makeAttemptId(submittedAt: string, stage: InquiryStage): string {
  const compact = submittedAt.replace(/[^0-9]/g, '').slice(0, 17);
  const rand = Math.random().toString(36).slice(2, 8);
  return `${stage}-${compact || 'now'}-${rand}`;
}

export function evaluateExplanationAttempt(input: {
  taskId: InquiryTaskId;
  attempt: string;
  assistance: AssistanceLevel;
  confidence?: InquiryConfidence;
  submittedAt?: string;
  id?: string;
}): LearningEvidenceAttempt {
  const text = normalizeInquiryText(input.attempt, MAX_ATTEMPT_LENGTH);
  if (text.length < 8) {
    throw new TypeError(
      'Write at least a brief sentence (8+ characters) before checking your attempt.',
    );
  }
  const submittedAt = input.submittedAt ?? new Date().toISOString();
  if (!ISO_RE.test(submittedAt)) {
    throw new TypeError('Invalid timestamp.');
  }
  const confidence: InquiryConfidence = input.confidence ?? 'unset';
  const task = feedbackPilotLesson.tasks[input.taskId];
  const id =
    input.id && ID_RE.test(input.id)
      ? input.id
      : makeAttemptId(submittedAt, task.stage);

  if (task.stage === 'explain') {
    const hasErrorRef = ERROR_CORRECTION_RE.test(text);
    const hasDirection = DIRECTIONAL_ACTION_RE.test(text);
    const hasDelay = DELAY_TIMING_RE.test(text);
    const hasOvershoot = OVERSHOOT_CYCLE_RE.test(text);

    const errorStatus: RubricCriterionStatus =
      hasErrorRef && hasDirection
        ? 'met'
        : hasErrorRef || hasDirection
          ? 'partial'
          : 'missing';
    const delayStatus: RubricCriterionStatus = hasDelay ? 'met' : 'missing';
    const overshootStatus: RubricCriterionStatus = hasOvershoot
      ? 'met'
      : hasDelay && hasDirection
        ? 'partial'
        : 'missing';

    const criteria: RubricCriterionResult[] = [
      {
        id: 'error_correction',
        label: 'Error correction against a target',
        status: errorStatus,
        feedback:
          errorStatus === 'met'
            ? 'Clear: you described measuring the gap from a target and pushing back to reduce it.'
            : errorStatus === 'partial'
              ? 'Partly there: name both the target/error being measured and the corrective push in the opposite direction.'
              : 'Not yet explicit: start by describing how the system compares its current state to a target and pushes back against the error.',
      },
      {
        id: 'delay_timing',
        label: 'Delay or timing lag in sensing/acting',
        status: delayStatus,
        feedback:
          delayStatus === 'met'
            ? 'Clear: you identified that lag or delay causes the correction to act on outdated information.'
            : 'Missing timing: explain how delay between sensing, deciding, and acting makes the corrective push arrive too late.',
      },
      {
        id: 'overshoot_cycle',
        label: 'Overshoot and recurring swing',
        status: overshootStatus,
        feedback:
          overshootStatus === 'met'
            ? 'Clear: you linked the late correction to overshooting the target and triggering an opposite swing.'
            : 'Make the loop explicit: show how continuing to push past the target creates an error in the opposite direction, repeating the cycle.',
      },
    ];

    let next_action: InquiryNextAction;
    let next_reason: string;
    let summary: string;

    if (errorStatus === 'met' && delayStatus === 'met') {
      next_action = 'queue-transfer-exercise';
      next_reason =
        'Selected because your explanation connected both error correction and timing delay—ready to test the idea in a different domain (service queues).';
      summary =
        overshootStatus === 'met'
          ? 'Strong explanation: you connected error correction, timing delay, and the resulting overshoot cycle.'
          : 'You connected error correction and timing delay. Next, test the transfer in a queue scenario and make the overshoot swing explicit.';
    } else if (errorStatus === 'met') {
      next_action = 'delayed-thermostat-exercise';
      next_reason =
        'Selected because your explanation captured error correction against a target, while timing/delay was not yet explicit.';
      summary =
        'Good start on error correction. Right now timing lag is missing—try the delayed thermostat exercise to see how stale readings create overshoot.';
    } else {
      next_action = 'revisit-feedback-loop';
      next_reason =
        'Selected because the core negative-feedback correction loop is not yet clear. An uncertain first attempt is useful evidence—revisit the short explanation or open one hint and try again.';
      summary =
        'Your attempt is recorded without penalty. Before moving on, trace how the system notices an error from its target and why a delayed correction keeps pushing past it.';
    }

    if (input.assistance === 'hinted') {
      summary +=
        ' Recorded as assisted (hints were opened); try a fresh attempt with hints closed when ready.';
    }

    return {
      id,
      concept: FEEDBACK_PILOT_CONCEPT,
      stage: 'explain',
      task_id: 'oscillation-explanation',
      attempt: text,
      assistance: input.assistance,
      rubric_version: FEEDBACK_RUBRIC_VERSION,
      criteria,
      summary,
      next_action,
      next_reason,
      confidence,
      correction: null,
      submitted_at: submittedAt,
    };
  }

  // Stage 2: Application & transfer (delayed-thermostat or queue-transfer)
  const isQueue = input.taskId === 'queue-transfer';
  const hasDomain = isQueue
    ? QUEUE_DOMAIN_RE.test(text)
    : THERMOSTAT_DOMAIN_RE.test(text);
  const hasMechanism =
    (DELAY_TIMING_RE.test(text) || DIRECTIONAL_ACTION_RE.test(text)) &&
    OVERSHOOT_CYCLE_RE.test(text);
  const hasLimit = ANALOGY_LIMIT_RE.test(text);

  const predictionStatus: RubricCriterionStatus =
    hasDomain && hasMechanism
      ? 'met'
      : hasDomain || hasMechanism
        ? 'partial'
        : 'missing';
  const limitStatus: RubricCriterionStatus = hasLimit ? 'met' : 'missing';

  const criteria: RubricCriterionResult[] = [
    {
      id: 'prediction_mechanism',
      label: isQueue
        ? 'Queue overshoot prediction & delay mechanism'
        : 'Delayed-thermostat prediction & lag mechanism',
      status: predictionStatus,
      feedback:
        predictionStatus === 'met'
          ? isQueue
            ? 'Clear: you predicted how boot delay causes the autoscaler to over-provision and swing back and forth.'
            : 'Clear: you predicted how 10-minute-old readings cause the heater to keep running past the target and oscillate.'
          : isQueue
            ? 'Connect the 5-minute server boot delay explicitly to over-scaling past the load and then scaling back down too far.'
            : 'Connect the 10-minute reading delay explicitly to the heater overshooting the target temperature and then undershooting as it cools.',
    },
    {
      id: 'analogy_limit',
      label: 'Explicit limit of the analogy',
      status: limitStatus,
      feedback:
        limitStatus === 'met'
          ? 'Clear: you identified a concrete boundary where this analogy stops holding.'
          : isQueue
            ? 'Name one way a software queue differs from a room thermostat (for example, client retries, dropped requests, timeouts, or hard saturation).'
            : 'Name one limit of using a simple thermostat as a model for other systems (for example, external weather shifts, multiple interacting goals, or non-linear saturation).',
    },
  ];

  let next_action: InquiryNextAction;
  let next_reason: string;
  let summary: string;

  if (predictionStatus === 'met' && limitStatus === 'met') {
    next_action = isQueue ? 'ready-for-next-topic' : 'queue-transfer-exercise';
    next_reason = isQueue
      ? 'Selected because you predicted the delayed queue oscillation and justified a concrete limit of the thermostat analogy.'
      : 'Selected because you explained delayed thermostat oscillation and its analogy limit—ready to transfer the mechanism to a software queue.';
    summary = isQueue
      ? 'Applied across domains with a clear analogy limit. Review the proposed memory update below or pick your next exploration.'
      : 'Solid delayed-thermostat application and analogy limit. Try transferring the same pattern to the software queue scenario next.';
  } else {
    next_action = isQueue
      ? 'queue-transfer-exercise'
      : 'delayed-thermostat-exercise';
    next_reason =
      limitStatus !== 'met'
        ? 'Selected because your prediction needs an explicit analogy limit so you do not overgeneralize the model.'
        : 'Selected because the link between timing delay and overshoot in this scenario can be sharpened.';
    summary =
      limitStatus !== 'met'
        ? 'Your attempt is preserved. Add one explicit limit of the analogy (or record a correction if you think the rubric missed your point).'
        : 'Your attempt is preserved. Trace step-by-step what happens during the delay window, then try again or open a hint.';
  }

  if (input.assistance === 'hinted') {
    summary += ' Recorded as assisted (hints were opened).';
  }

  return {
    id,
    concept: FEEDBACK_PILOT_CONCEPT,
    stage: 'apply',
    task_id: input.taskId,
    attempt: text,
    assistance: input.assistance,
    rubric_version: FEEDBACK_RUBRIC_VERSION,
    criteria,
    summary,
    next_action,
    next_reason,
    confidence,
    correction: null,
    submitted_at: submittedAt,
  };
}

export function applyLearnerCorrection(
  attempt: LearningEvidenceAttempt,
  input: { disagreed: boolean; note: string; updatedAt?: string },
): LearningEvidenceAttempt {
  const note = normalizeInquiryText(input.note, MAX_CORRECTION_LENGTH);
  if (!note) {
    throw new TypeError('Add a short note explaining your correction.');
  }
  const updated_at = input.updatedAt ?? new Date().toISOString();
  if (!ISO_RE.test(updated_at)) {
    throw new TypeError('Invalid timestamp.');
  }
  return {
    ...attempt,
    correction: {
      disagreed: Boolean(input.disagreed),
      note,
      updated_at,
    },
  };
}

export function appendLearningAttempt(
  history: readonly LearningEvidenceAttempt[],
  next: LearningEvidenceAttempt,
): LearningEvidenceAttempt[] {
  const combined = [...history, next];
  return combined.length > MAX_EVIDENCE_ATTEMPTS
    ? combined.slice(combined.length - MAX_EVIDENCE_ATTEMPTS)
    : combined;
}

export function proposeMemoryFromEvidence(
  attempts: readonly LearningEvidenceAttempt[],
): MemoryProposal | null {
  const latest = attempts.at(-1);
  if (!latest) return null;

  const hasIndependentExplain = attempts.some(
    (a) =>
      a.stage === 'explain' &&
      a.assistance === 'independent' &&
      a.criteria.every((c) => c.status === 'met'),
  );
  const hasQueueTransfer = attempts.some(
    (a) =>
      a.task_id === 'queue-transfer' &&
      a.criteria.every((c) => c.status === 'met'),
  );

  if (hasQueueTransfer) {
    return {
      kind: 'semantic',
      value:
        'Explained how delayed negative feedback causes oscillation and transferred the mechanism with limits from thermostats to service queues.',
      source_ref: `learn:${FEEDBACK_PILOT_ID}`,
      rationale:
        'Proposed from your completed explanation and queue-transfer attempts. Saving helps future recommendations avoid repeating introductory feedback material.',
    };
  }
  if (hasIndependentExplain) {
    return {
      kind: 'goal',
      value:
        'Practicing cross-domain transfer of delayed negative-feedback oscillation (next: queue control and analogy limits).',
      source_ref: `learn:${FEEDBACK_PILOT_ID}`,
      rationale:
        'Proposed from your independent explanation of error correction and delay. You can edit, decline, or delete this at any time.',
    };
  }
  if (latest.next_action === 'delayed-thermostat-exercise') {
    return {
      kind: 'goal',
      value:
        'Working on how timing delay turns error-correcting negative feedback into overshoot and oscillation.',
      source_ref: `learn:${FEEDBACK_PILOT_ID}`,
      rationale:
        'Proposed because your explanation covered error correction and selected delayed thermostat readings as the next focus.',
    };
  }
  return {
    kind: 'goal',
    value:
      'Exploring why error-correcting feedback loops can still overshoot and oscillate.',
    source_ref: `learn:${FEEDBACK_PILOT_ID}`,
    rationale:
      'Proposed from your active inquiry session. Declining leaves your session follow-up fully usable.',
  };
}

function isRubricCriterionResult(v: unknown): v is RubricCriterionResult {
  return (
    isObject(v) &&
    hasExactKeys(v, ['id', 'label', 'status', 'feedback']) &&
    typeof v.id === 'string' &&
    ID_RE.test(v.id) &&
    cleanText(v.label, 120) &&
    v.label.length > 0 &&
    ['met', 'partial', 'missing'].includes(String(v.status)) &&
    cleanText(v.feedback, 400) &&
    v.feedback.length > 0
  );
}

function isLearnerCorrection(v: unknown): v is LearnerCorrection {
  return (
    isObject(v) &&
    hasExactKeys(v, ['disagreed', 'note', 'updated_at']) &&
    typeof v.disagreed === 'boolean' &&
    cleanText(v.note, MAX_CORRECTION_LENGTH) &&
    v.note.length > 0 &&
    typeof v.updated_at === 'string' &&
    ISO_RE.test(v.updated_at)
  );
}

export function isLearningEvidenceAttempt(
  v: unknown,
): v is LearningEvidenceAttempt {
  return (
    isObject(v) &&
    hasExactKeys(v, [
      'id',
      'concept',
      'stage',
      'task_id',
      'attempt',
      'assistance',
      'rubric_version',
      'criteria',
      'summary',
      'next_action',
      'next_reason',
      'confidence',
      'correction',
      'submitted_at',
    ]) &&
    typeof v.id === 'string' &&
    ID_RE.test(v.id) &&
    typeof v.concept === 'string' &&
    ID_RE.test(v.concept) &&
    ['explain', 'apply'].includes(String(v.stage)) &&
    [
      'oscillation-explanation',
      'delayed-thermostat',
      'queue-transfer',
    ].includes(String(v.task_id)) &&
    cleanText(v.attempt, MAX_ATTEMPT_LENGTH) &&
    v.attempt.length > 0 &&
    ['independent', 'hinted'].includes(String(v.assistance)) &&
    typeof v.rubric_version === 'string' &&
    ID_RE.test(v.rubric_version) &&
    Array.isArray(v.criteria) &&
    v.criteria.length >= 1 &&
    v.criteria.length <= 6 &&
    v.criteria.every(isRubricCriterionResult) &&
    cleanText(v.summary, 600) &&
    v.summary.length > 0 &&
    [
      'revisit-feedback-loop',
      'delayed-thermostat-exercise',
      'queue-transfer-exercise',
      'ready-for-next-topic',
    ].includes(String(v.next_action)) &&
    cleanText(v.next_reason, 500) &&
    v.next_reason.length > 0 &&
    ['unset', 'uncertain', 'developing', 'confident'].includes(
      String(v.confidence),
    ) &&
    (v.correction === null || isLearnerCorrection(v.correction)) &&
    typeof v.submitted_at === 'string' &&
    ISO_RE.test(v.submitted_at)
  );
}

export function isLearningEvidenceList(
  v: unknown,
): v is readonly LearningEvidenceAttempt[] {
  return (
    Array.isArray(v) &&
    v.length <= MAX_EVIDENCE_ATTEMPTS &&
    v.every(isLearningEvidenceAttempt)
  );
}
