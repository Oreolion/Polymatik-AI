import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { compileFunction } from 'node:vm';
import ts from 'typescript';
import * as pathModule from '../../apps/web/src/learning-path.ts';
import * as reviewModule from '../../apps/web/src/learning-review.ts';
import {
  createLearningReview,
  checkReviewAnswer,
  openReviewSupport,
  moveReview,
  reviewSummary,
  applyReviewChecks,
} from '../../apps/web/src/learning-review.ts';
import {
  emptyProgress,
  updateStep,
  starterPath,
} from '../../apps/web/src/learning-path.ts';
import {
  emptyNotebook,
  editNotebook,
} from '../../apps/web/src/learning-desk.ts';

test('review selection freezes explicit reasons, preserves lesson order and refuses an empty flagged session', () => {
  const progress = updateStep(emptyProgress(), 'motion', { practice: 'retry' });
  const notebook = editNotebook(emptyNotebook(), 'functions', {
    revisit: true,
  });
  const session = createLearningReview(progress, notebook, 'flagged');
  assert.deepEqual(
    session.items.map((s) => s.id),
    ['functions', 'motion'],
  );
  assert.match(session.items[0]?.reasons.join(' ') ?? '', /chose to revisit/);
  assert.equal(session.index, 0);
  assert.equal(session.items[0]?.result, 'not-tried');
  assert.equal(createLearningReview(progress, notebook, 'all').items.length, 5);
  assert.throws(() =>
    createLearningReview(emptyProgress(), emptyNotebook(), 'flagged'),
  );
  assert.deepEqual(notebook.steps.functions, {
    reflection: '',
    confidence: 'unset',
    revisit: true,
  });
});

test('numeric checks reject executable/oversized values without mutating the session or auto advancing', () => {
  const session = createLearningReview(emptyProgress(), emptyNotebook(), 'all');
  const initial = structuredClone(session);
  for (const answer of ['7+0', 'Infinity', '<script>', '0x7', '7'.repeat(25)]) {
    const result = checkReviewAnswer(session, answer);
    assert.equal(result.feedback, 'invalid');
    assert.deepEqual(result.session, initial);
  }
  const wrong = checkReviewAnswer(session, '8').session;
  assert.equal(wrong.items[0]?.result, 'retry');
  const correct = checkReviewAnswer(wrong, '7').session;
  assert.equal(correct.items[0]?.result, 'correct');
  assert.equal(correct.index, 0);
  assert.deepEqual(session, initial);
  assert.equal(Object.hasOwn(correct.items[0] ?? {}, 'answer'), false);
});

test('support opened before a correct check remains visible in summary even after retry and navigation', () => {
  let session = createLearningReview(emptyProgress(), emptyNotebook(), 'all');
  session = openReviewSupport(session);
  session = checkReviewAnswer(session, '7').session;
  assert.equal(reviewSummary(session)[0]?.supportBeforeCheck, true);
  session = moveReview(session, 1);
  session = checkReviewAnswer(session, '2').session;
  assert.equal(reviewSummary(session)[1]?.supportBeforeCheck, false);
  session = openReviewSupport(session);
  // Opening support after the check does not rewrite the original check order.
  assert.equal(reviewSummary(session)[1]?.supportBeforeCheck, false);
  session = checkReviewAnswer(session, '2').session;
  assert.equal(reviewSummary(session)[1]?.supportBeforeCheck, true);
  session = moveReview(session, 0);
  assert.equal(reviewSummary(session)[0]?.supportBeforeCheck, true);
});

test('explicitly keeping checks merges only attempted examples into current progress and never completes steps', () => {
  let current = updateStep(emptyProgress(), 'functions', {
    status: 'completed',
  });
  let session = createLearningReview(current, emptyNotebook(), 'all');
  session = checkReviewAnswer(session, '7').session;
  // Work done outside this snapshot must remain intact when the session is kept.
  current = updateStep(current, 'motion', {
    practice: 'correct',
    status: 'skipped',
  });
  current = { ...current, current: 'accumulation' };
  const next = applyReviewChecks(current, session);
  assert.equal(next.steps.functions?.practice, 'correct');
  assert.equal(next.steps.functions?.status, 'completed');
  assert.deepEqual(next.steps.motion, current.steps.motion);
  assert.equal(next.current, 'accumulation');
  assert.equal(current.steps.functions?.practice, 'not-tried');
  const changed = updateStep(current, 'functions', { practice: 'retry' });
  assert.throws(() => applyReviewChecks(changed, session), /checks changed/);
});

test('review state rejects foreign versions, injected identities, duplicate steps and out-of-range navigation', () => {
  const session = createLearningReview(emptyProgress(), emptyNotebook(), 'all');
  assert.throws(() => moveReview(session, -1));
  assert.throws(() => moveReview(session, 5));
  assert.throws(() => moveReview(session, NaN));
  assert.throws(() => reviewSummary({ ...session, version: 'other' }));
  assert.throws(() => reviewSummary({ ...session, user_id: 'someone' }));
  assert.throws(() =>
    reviewSummary({ ...session, items: [session.items[0], session.items[0]] }),
  );
  assert.throws(() =>
    applyReviewChecks({ ...emptyProgress(), version: 'other' }, session),
  );
  assert.equal(reviewSummary(session).length, starterPath.steps.length);
});

test('the real review component renders a bounded accessible question without exposing notes, answers or worked support before intent', () => {
  const file = new URL(
    '../../apps/web/app/learning-review.tsx',
    import.meta.url,
  );
  const require = createRequire(file);
  const { createElement } = require(require.resolve('react'));
  const { renderToStaticMarkup } = require(require.resolve('react-dom/server'));
  const output = ts.transpileModule(readFileSync(file, 'utf8'), {
    compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX,
      module: ts.ModuleKind.CommonJS,
    },
  }).outputText;
  const target = { exports: /** @type {Record<string,any>} */ ({}) };
  compileFunction(output, ['require', 'module', 'exports'])(
    (/** @type {string} */ id) =>
      id === '../src/learning-path'
        ? pathModule
        : id === '../src/learning-review'
          ? reviewModule
          : require(id),
    target,
    target.exports,
  );
  const notebook = editNotebook(emptyNotebook(), 'functions', {
    reflection: 'Private thought not yet opened.',
    revisit: true,
  });
  for (const mode of /** @type {const} */ (['all', 'flagged'])) {
    const markup = renderToStaticMarkup(
      createElement(target.exports.default, {
        initial: createLearningReview(emptyProgress(), notebook, mode),
        notebook,
        onKeep() {
          assert.fail('no progress writes during SSR');
        },
        onClose() {
          assert.fail('no navigation during SSR');
        },
        onLesson() {
          assert.fail('no navigation during SSR');
        },
      }),
    );
    assert.match(markup, /aria-label="Review examples"/);
    assert.match(markup, /Recall first\. Then check\./);
    assert.match(markup, /for="review-answer"/);
    assert.match(markup, /maxlength="24"/i);
    assert.match(markup, /Worked explanation/);
    assert.match(markup, /My saved reflection/);
    assert.ok(!markup.includes('Private thought not yet opened.'));
    assert.ok(
      !markup.includes(starterPath.steps[0]?.practice.explanation ?? ''),
    );
    assert.ok(!markup.includes('Keep these example checks'));
    assert.match(markup, /value=""/);
    assert.match(markup, /rel="noreferrer"/);
  }
});
