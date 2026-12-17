import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MAX_REFLECTION_LENGTH,
  checkMobilePractice,
  computeCompletionSummary,
  computeLearningReview,
  computeNextLesson,
  createEmptyLearnState,
  editMobileReflection,
  mobileStarterPath,
  rateWindowSample,
  updateMobileStep,
} from '../../apps/mobile/src/learn.ts';

test('mobile starter path exposes 5 verified HTTPS editorial lessons and deterministic rate-window lab', () => {
  assert.equal(mobileStarterPath.id, 'functions-to-motion');
  assert.equal(mobileStarterPath.steps.length, 5);
  assert.equal(mobileStarterPath.review.status, 'draft');
  for (const step of mobileStarterPath.steps) {
    assert.ok(step.estimatedMinutes > 0);
    assert.ok(step.readings.length > 0);
    for (const reading of step.readings) {
      assert.ok(reading.url.startsWith('https://'));
    }
  }

  assert.deepEqual(rateWindowSample(0.1), {
    h: 0.1,
    end: 2.1,
    average: 4.1,
    limiting: 4,
  });
  assert.deepEqual(rateWindowSample(0.01), {
    h: 0.01,
    end: 2.01,
    average: 4.01,
    limiting: 4,
  });
  assert.throws(() => rateWindowSample(0), RangeError);
});

test('practice check, reversible progress, review reasons, and next-lesson guidance stay transparent and bounded', () => {
  const step0 = mobileStarterPath.steps[0];
  assert.ok(step0);
  assert.equal(checkMobilePractice(step0, '7'), 'correct');
  assert.equal(checkMobilePractice(step0, '6'), 'retry');
  assert.equal(checkMobilePractice(step0, 'seven'), 'invalid');
  assert.equal(checkMobilePractice(step0, '99999999'), 'invalid');

  let state = createEmptyLearnState();
  assert.deepEqual(computeCompletionSummary(state.progress), {
    completed: 0,
    total: 5,
    percent: 0,
  });

  // Initial recommendation points to first planned step.
  const firstNext = computeNextLesson(state.progress, state.notebook);
  assert.equal(firstNext.id, 'functions');
  assert.equal(firstNext.kind, 'continue');

  // Marking step 1 started moves Continue to step 1; failed practice + revisit + uncertain surface explicit reasons.
  state = {
    ...state,
    progress: updateMobileStep(state.progress, 'average-change', {
      status: 'started',
      practice: 'retry',
    }),
    notebook: editMobileReflection(state.notebook, 'average-change', {
      reflection: 'Double-check slope units.',
      confidence: 'uncertain',
      revisit: true,
    }),
  };

  assert.equal(
    computeNextLesson(state.progress, state.notebook).id,
    'average-change',
  );
  const review = computeLearningReview(state.progress, state.notebook);
  assert.equal(review.length, 1);
  assert.equal(review[0]?.id, 'average-change');
  assert.equal(review[0]?.reasons.length, 3);

  // Resolving practice + confidence + revisit removes it from review.
  state = {
    ...state,
    progress: updateMobileStep(state.progress, 'average-change', {
      status: 'completed',
      practice: 'correct',
    }),
    notebook: editMobileReflection(state.notebook, 'average-change', {
      confidence: 'comfortable',
      revisit: false,
    }),
  };
  assert.equal(computeLearningReview(state.progress, state.notebook).length, 0);
  assert.deepEqual(computeCompletionSummary(state.progress), {
    completed: 1,
    total: 5,
    percent: 20,
  });

  // Reflection length > 2000 rejected cleanly.
  assert.throws(
    () =>
      editMobileReflection(state.notebook, 'functions', {
        reflection: 'a'.repeat(MAX_REFLECTION_LENGTH + 1),
      }),
    TypeError,
  );
});
