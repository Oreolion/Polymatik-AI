import assert from 'node:assert/strict';
import test from 'node:test';
import {
  starterPath,
  learningPreviewEnabled,
  checkPractice,
  rateWindow,
  emptyProgress,
  updateStep,
  readPathProgress,
  savePathProgress,
  pathStepId,
} from '../../apps/web/src/learning-path.ts';
const [first, second, third] = starterPath.steps;
assert.ok(first && second && third);

test('draft path has stable versioned steps, attributed primary readings and no fabricated human approval', () => {
  assert.equal(starterPath.review.status, 'draft');
  assert.equal(starterPath.steps.length, 5);
  assert.equal(new Set(starterPath.steps.map((s) => s.id)).size, 5);
  assert.ok(starterPath.prerequisites.length > 0);
  assert.equal(starterPath.steps.at(-1)?.subject, 'Physics');
  assert.equal(pathStepId('motion'), 'motion');
  for (const value of [
    'https://example.org',
    '../profile',
    ['motion'],
    'unknown',
    undefined,
  ])
    assert.equal(pathStepId(value), undefined);
  for (const step of starterPath.steps) {
    assert.ok(step.objective && step.activity && step.practice.explanation);
    assert.ok(step.readings.length > 0);
    for (const source of step.readings) {
      const url = new URL(source.url);
      assert.equal(url.protocol, 'https:');
      assert.ok(['openstax.org', 'www.3blue1brown.com'].includes(url.hostname));
      assert.ok(source.publisher && source.section);
    }
  }
  assert.equal(
    learningPreviewEnabled({ LEARNING_PATH_PREVIEW: 'draft-v1' }),
    true,
  );
  for (const value of [undefined, true, 'true', 'published', '', 'draft-v2'])
    assert.equal(
      learningPreviewEnabled({ LEARNING_PATH_PREVIEW: value }),
      false,
    );
});
test('practice checks are finite numeric comparisons, keep outcomes distinct from completion and do not execute input', () => {
  const expected = [
    2 * 3 + 1,
    (9 - 1) / (4 - 0),
    (2.1 ** 2 - 2 ** 2) / 0.1,
    3 * 4,
    (1 - 9) / (6 - 2),
  ];
  starterPath.steps.forEach((step, index) => {
    const answer = expected[index];
    assert.equal(typeof answer, 'number');
    assert.ok(answer !== undefined);
    assert.equal(checkPractice(step, String(answer)), 'correct');
    assert.equal(checkPractice(step, String(answer + 2)), 'retry');
    for (const input of [
      '',
      'NaN',
      'Infinity',
      '1/0',
      '2+2',
      '<script>',
      '0x7',
      '7 metres',
      '1e300',
    ])
      assert.equal(checkPractice(step, input), 'invalid');
  });
  const progress = updateStep(emptyProgress(), first.id, {
    practice: 'correct',
  });
  assert.equal(progress.steps[first.id]?.status, 'planned');
});
test('rate diagram keeps a finite secant distinct from the limiting rate and rejects invalid windows', () => {
  assert.deepEqual(rateWindow(1), { h: 1, end: 3, average: 5, limiting: 4 });
  assert.ok(Math.abs(rateWindow(0.1).average - 4.1) < 1e-10);
  assert.ok(rateWindow(0.01).average > rateWindow(0.1).limiting);
  for (const h of [0, -1, NaN, Infinity, 2, 0.000001])
    assert.throws(() => rateWindow(h));
});
test('versioned browser progress supports resume, skip, reopen and reset without silently promoting revised paths', () => {
  const values = new Map();
  const store = {
    getItem: (/** @type {string} */ k) => values.get(k) ?? null,
    setItem: (/** @type {string} */ k, /** @type {string} */ v) => {
      values.set(k, v);
    },
    removeItem: (/** @type {string} */ k) => {
      values.delete(k);
    },
  };
  let progress = updateStep(emptyProgress(), first.id, {
    status: 'completed',
  });
  progress = updateStep(progress, second.id, {
    status: 'skipped',
  });
  progress = { ...progress, current: third.id };
  assert.equal(savePathProgress(store, progress, null), 'saved');
  assert.deepEqual(readPathProgress(store).value, progress);
  const loaded = readPathProgress(store);
  assert.equal(savePathProgress(store, emptyProgress(), null), 'conflict');
  const reopened = updateStep(progress, first.id, {
    status: 'started',
  });
  assert.equal(reopened.steps[first.id]?.status, 'started');
  assert.equal(savePathProgress(store, null, loaded.raw), 'saved');
  assert.equal(readPathProgress(store).value, null);
  assert.equal(
    savePathProgress(store, { ...progress, version: 'future' }, null),
    'invalid',
  );
  assert.throws(() => updateStep(progress, 'unknown', { status: 'completed' }));
});
test('blocked and corrupt progress preserves existing bytes and cannot become valid or account-owned state', () => {
  const blocked = {
    getItem() {
      throw new Error();
    },
    setItem() {
      throw new Error();
    },
    removeItem() {
      throw new Error();
    },
  };
  assert.equal(readPathProgress(blocked).status, 'unavailable');
  assert.equal(savePathProgress(blocked, emptyProgress(), null), 'unavailable');
  const store = {
    getItem: () => JSON.stringify({ ...emptyProgress(), user_id: 'forged' }),
    setItem() {
      assert.fail('must not write');
    },
    removeItem() {
      assert.fail('must not delete');
    },
  };
  assert.equal(readPathProgress(store).status, 'invalid');
  assert.equal(savePathProgress(store, emptyProgress(), null), 'conflict');
});
