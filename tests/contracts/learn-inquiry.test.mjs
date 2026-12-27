import assert from 'node:assert/strict';
import test from 'node:test';
import {
  FEEDBACK_PILOT_CONCEPT,
  FEEDBACK_PILOT_ID,
  FEEDBACK_RUBRIC_VERSION,
  MAX_EVIDENCE_ATTEMPTS,
  appendLearningAttempt,
  applyLearnerCorrection,
  evaluateExplanationAttempt,
  feedbackPilotLesson,
  isLearningEvidenceAttempt,
  proposeMemoryFromEvidence,
} from '../../packages/domain-types/src/learning-evidence.ts';
import {
  isLearnPathRecord,
  isLearnPathSnapshot,
  learnPathInput,
} from '../../packages/domain-types/src/learn-account.ts';

const FIXED_TIME = '2026-12-27T10:00:00.000Z';
const REV_1 = '11111111-1111-4111-8111-111111111111';

test('error-correction explanation overlooking timing routes to delayed-thermostat exercise with inspectable reason', () => {
  const attempt = evaluateExplanationAttempt({
    taskId: 'oscillation-explanation',
    attempt:
      'Negative feedback compares the room temperature to a target setpoint and turns the heater off when it is too hot or on when it is too cold to reduce the error.',
    assistance: 'independent',
    confidence: 'developing',
    submittedAt: FIXED_TIME,
    id: 'explain-1',
  });
  assert.equal(isLearningEvidenceAttempt(attempt), true);
  assert.equal(attempt.concept, FEEDBACK_PILOT_CONCEPT);
  assert.equal(attempt.rubric_version, FEEDBACK_RUBRIC_VERSION);
  assert.equal(attempt.assistance, 'independent');
  assert.equal(attempt.confidence, 'developing');
  assert.equal(
    attempt.criteria.find((c) => c.id === 'error_correction')?.status,
    'met',
  );
  assert.equal(
    attempt.criteria.find((c) => c.id === 'delay_timing')?.status,
    'missing',
  );
  assert.equal(attempt.next_action, 'delayed-thermostat-exercise');
  assert.match(attempt.next_reason, /error correction/i);
  assert.match(attempt.next_reason, /timing\/delay/i);
});

test('explanation covering both error correction and timing delay routes to queue-transfer exercise', () => {
  const attempt = evaluateExplanationAttempt({
    taskId: 'oscillation-explanation',
    attempt:
      'The controller compares the measured value to the target and pushes back to correct the error, but because sensing and actuation have a delay, the correction keeps pushing past the target and overshoots, causing repeated swings.',
    assistance: 'independent',
    confidence: 'confident',
    submittedAt: FIXED_TIME,
    id: 'explain-2',
  });
  assert.equal(
    attempt.criteria.every((c) => c.status === 'met'),
    true,
  );
  assert.equal(attempt.next_action, 'queue-transfer-exercise');
  assert.match(attempt.next_reason, /service queues|different domain/i);
});

test('hinted attempt records assistance accurately and does not claim independent understanding', () => {
  const hinted = evaluateExplanationAttempt({
    taskId: 'oscillation-explanation',
    attempt:
      'Because of lag in sensing, the negative feedback correction pushes past the setpoint and overshoots.',
    assistance: 'hinted',
    submittedAt: FIXED_TIME,
    id: 'explain-hinted',
  });
  assert.equal(hinted.assistance, 'hinted');
  assert.match(hinted.summary, /assisted/i);
  const proposal = proposeMemoryFromEvidence([hinted]);
  assert.ok(proposal);
  assert.equal(
    proposal.kind,
    'goal',
    'hinted explanation proposes a working goal, not completed independent background',
  );
});

test('incorrect or uncertain attempt responds helpfully, preserves uncertainty, and never penalizes the learner', () => {
  const uncertain = evaluateExplanationAttempt({
    taskId: 'oscillation-explanation',
    attempt: 'I am not sure yet—maybe the wires lose electricity randomly.',
    assistance: 'independent',
    confidence: 'uncertain',
    submittedAt: FIXED_TIME,
    id: 'explain-uncertain',
  });
  assert.equal(uncertain.next_action, 'revisit-feedback-loop');
  assert.equal(uncertain.confidence, 'uncertain');
  assert.match(uncertain.summary, /without penalty/i);
  assert.equal(
    uncertain.criteria.every((c) => c.status !== 'met'),
    true,
  );
});

test('queue-transfer attempt checks both delayed-scaling mechanism and an explicit analogy limit', () => {
  const withoutLimit = evaluateExplanationAttempt({
    taskId: 'queue-transfer',
    attempt:
      'While new servers take 5 minutes to boot, the request queue latency stays high so the autoscaler keeps adding too many servers and overshoots.',
    assistance: 'independent',
    submittedAt: FIXED_TIME,
    id: 'apply-no-limit',
  });
  assert.equal(
    withoutLimit.criteria.find((c) => c.id === 'prediction_mechanism')?.status,
    'met',
  );
  assert.equal(
    withoutLimit.criteria.find((c) => c.id === 'analogy_limit')?.status,
    'missing',
  );
  assert.equal(withoutLimit.next_action, 'queue-transfer-exercise');

  const withLimit = evaluateExplanationAttempt({
    taskId: 'queue-transfer',
    attempt:
      'Because servers take 5 minutes to boot, the autoscaler keeps scaling up past the traffic burst and overshoots, then scales down too far. Unlike a room thermostat, a software queue can trigger client retries and dropped requests under saturation.',
    assistance: 'independent',
    submittedAt: FIXED_TIME,
    id: 'apply-with-limit',
  });
  assert.equal(
    withLimit.criteria.every((c) => c.status === 'met'),
    true,
  );
  assert.equal(withLimit.next_action, 'ready-for-next-topic');
  const proposal = proposeMemoryFromEvidence([withLimit]);
  assert.equal(proposal?.kind, 'semantic');
  assert.equal(proposal?.source_ref, `learn:${FEEDBACK_PILOT_ID}`);
});

test('learner correction retains the original attempt verbatim and retries preserve attempt history within bounds', () => {
  const first = evaluateExplanationAttempt({
    taskId: 'oscillation-explanation',
    attempt: 'It pushes back against the gap from the desired goal.',
    assistance: 'independent',
    submittedAt: FIXED_TIME,
    id: 'attempt-1',
  });
  const corrected = applyLearnerCorrection(first, {
    disagreed: true,
    note: 'I implied lag when saying it keeps pushing back, even though I did not use the word delay.',
    updatedAt: '2026-12-27T10:02:00.000Z',
  });
  assert.equal(corrected.attempt, first.attempt);
  assert.equal(corrected.correction?.disagreed, true);
  assert.match(corrected.correction?.note ?? '', /implied lag/i);

  let history = appendLearningAttempt([], corrected);
  for (let i = 0; i < MAX_EVIDENCE_ATTEMPTS + 5; i++) {
    history = appendLearningAttempt(history, {
      ...first,
      id: `attempt-${i + 2}`,
    });
  }
  assert.equal(history.length, MAX_EVIDENCE_ATTEMPTS);
  assert.equal(history.at(-1)?.id, `attempt-${MAX_EVIDENCE_ATTEMPTS + 6}`);
});

test('LearnPathRecord accepts additive optional evidence while keeping legacy 0012 records valid and rejecting invalid evidence', () => {
  const legacyRecord = {
    version: 'draft-1',
    current: 'functions',
    steps: {
      functions: { status: 'started', practice: 'not-tried' },
    },
    notebook: {
      functions: { reflection: 'Test', confidence: 'new', revisit: false },
    },
  };
  assert.equal(isLearnPathRecord(legacyRecord), true);

  const attempt = evaluateExplanationAttempt({
    taskId: 'oscillation-explanation',
    attempt:
      'Negative feedback reduces error from the target, yet sensing delay causes overshoot and oscillation.',
    assistance: 'independent',
    submittedAt: FIXED_TIME,
    id: 'sync-1',
  });
  const inquiryRecord = {
    version: feedbackPilotLesson.version,
    current: 'explain',
    steps: {
      explain: { status: 'completed', practice: 'correct' },
      apply: { status: 'started', practice: 'not-tried' },
    },
    notebook: {
      explain: {
        reflection: 'Thermostat prior knowledge note',
        confidence: 'comfortable',
        revisit: false,
      },
      apply: { reflection: '', confidence: 'unset', revisit: false },
    },
    evidence: [attempt],
  };
  assert.equal(
    isLearnPathSnapshot({ revision: REV_1, record: inquiryRecord }),
    true,
  );
  const validated = learnPathInput({
    expected_revision: null,
    record: inquiryRecord,
  });
  assert.equal(validated.record?.evidence?.length, 1);

  assert.throws(() =>
    learnPathInput({
      expected_revision: null,
      record: {
        ...inquiryRecord,
        evidence: [{ ...attempt, assistance: 'bypassed' }],
      },
    }),
  );
  assert.throws(() =>
    learnPathInput({
      expected_revision: null,
      record: {
        ...inquiryRecord,
        unexpected_field: true,
      },
    }),
  );
});

test('web inquiry browser storage and account record mappers round-trip attempts, corrections, and memory decision', async () => {
  const {
    emptyInquiryState,
    fromInquiryAccountRecord,
    readInquiryState,
    saveInquiryState,
    toInquiryAccountRecord,
  } = await import('../../apps/web/src/learning-inquiry.ts');
  const attempt = evaluateExplanationAttempt({
    taskId: 'oscillation-explanation',
    attempt:
      'Negative feedback reduces error from the target, yet lag causes overshoot and swings.',
    assistance: 'independent',
    confidence: 'confident',
    submittedAt: FIXED_TIME,
    id: 'roundtrip-1',
  });
  const corrected = applyLearnerCorrection(attempt, {
    disagreed: true,
    note: 'Kept my phrasing concise.',
    updatedAt: '2026-12-27T10:05:00.000Z',
  });
  const state = {
    ...emptyInquiryState(),
    priorKnowledge: 'Thermostats turn off the furnace once warm.',
    activeTask: /** @type {const} */ ('queue-transfer'),
    attempts: [corrected],
    memoryDecision: /** @type {const} */ ('declined'),
  };

  /** @type {Map<string, string>} */
  const mem = new Map();
  const store = {
    getItem: (/** @type {string} */ k) => mem.get(k) ?? null,
    setItem: (/** @type {string} */ k, /** @type {string} */ v) => {
      mem.set(k, v);
    },
    removeItem: (/** @type {string} */ k) => {
      mem.delete(k);
    },
  };
  assert.equal(saveInquiryState(store, state, null), 'saved');
  const reloaded = readInquiryState(store);
  assert.equal(reloaded.status, 'ready');
  assert.deepEqual(reloaded.value, state);
  assert.equal(
    saveInquiryState(store, emptyInquiryState(), null),
    'conflict',
    'stale browser write fails closed with conflict',
  );

  const wire = toInquiryAccountRecord(state);
  assert.equal(isLearnPathRecord(wire), true);
  const restored = fromInquiryAccountRecord(wire);
  assert.equal(restored.priorKnowledge, state.priorKnowledge);
  assert.equal(restored.memoryDecision, 'declined');
  assert.equal(restored.attempts.length, 1);
  assert.equal(restored.attempts[0]?.correction?.disagreed, true);
  assert.equal(restored.attempts[0]?.attempt, attempt.attempt);
});
