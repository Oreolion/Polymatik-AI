import test from 'node:test';
import assert from 'node:assert/strict';
import {
  emptyNotebook,
  editNotebook,
  learningNext,
  learningReview,
  readNotebook,
  saveNotebook,
  notebookKey,
  exportLearningRecord,
} from '../../apps/web/src/learning-desk.ts';
import {
  starterPath,
  emptyProgress,
  updateStep,
} from '../../apps/web/src/learning-path.ts';

test('resume and review use explicit choices and practice outcomes without inventing mastery', () => {
  let progress = emptyProgress();
  let notebook = emptyNotebook();
  assert.equal(learningNext(progress, notebook).id, 'functions');
  progress = updateStep(progress, 'functions', { status: 'completed' });
  assert.equal(learningNext(progress, notebook).id, 'average-change');
  progress = updateStep(progress, 'motion', { status: 'started' });
  assert.equal(learningNext(progress, notebook).id, 'motion');
  progress = updateStep(progress, 'average-change', { practice: 'retry' });
  notebook = editNotebook(notebook, 'functions', { revisit: true });
  assert.deepEqual(
    learningReview(progress, notebook).map((r) => r.id),
    ['functions', 'average-change'],
  );
  assert.equal(learningNext(progress, notebook).id, 'motion');
  for (const step of starterPath.steps)
    progress = updateStep(progress, step.id, { status: 'completed' });
  assert.equal(learningNext(progress, notebook).kind, 'review');
  assert.equal(learningNext(progress, notebook).id, 'functions');
  assert.equal(progress.steps.functions?.practice, 'not-tried');
});

test('notebook edits are bounded, version-bound and never change step completion', () => {
  const initial = emptyNotebook();
  const next = editNotebook(initial, 'functions', {
    reflection: '<script>example</script>\nA question about the rule.',
    confidence: 'uncertain',
    revisit: true,
  });
  assert.equal(initial.steps.functions?.reflection, '');
  assert.equal(next.steps.functions?.confidence, 'uncertain');
  assert.throws(() => editNotebook(next, 'other', { revisit: true }));
  assert.throws(() =>
    editNotebook(next, 'functions', { reflection: 'x'.repeat(2001) }),
  );
  assert.throws(() =>
    editNotebook({ ...next, version: 'future' }, 'functions', {}),
  );
  const exported = JSON.parse(exportLearningRecord(emptyProgress(), next));
  assert.equal(exported.progress.steps.functions.status, 'planned');
  assert.equal(
    exported.notebook.steps.functions.reflection,
    next.steps.functions?.reflection,
  );
  assert.equal(exported.scope, 'browser-learning-record');
  assert.equal(exported.mastery_assessed, false);
  assert.throws(() =>
    exportLearningRecord({ ...emptyProgress(), version: 'other' }, next),
  );
});

test('storage refuses stale, corrupt, oversized and unexpected notebook records without replacing work', () => {
  const data = new Map();
  /** @type {Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>} */
  const store = {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
    removeItem: (key) => {
      data.delete(key);
    },
  };
  const value = editNotebook(emptyNotebook(), 'functions', {
    reflection: 'A retained thought.',
  });
  assert.equal(readNotebook(store).status, 'ready');
  assert.equal(saveNotebook(store, value, null), 'saved');
  const original = data.get(notebookKey);
  assert.equal(saveNotebook(store, emptyNotebook(), null), 'conflict');
  assert.equal(data.get(notebookKey), original);
  assert.equal(
    readNotebook(store).value?.steps.functions?.reflection,
    'A retained thought.',
  );
  for (const invalid of [
    '{',
    'x'.repeat(64001),
    JSON.stringify({ ...value, user_id: 'forged' }),
    JSON.stringify({ ...value, version: 'other' }),
  ]) {
    data.set(notebookKey, invalid);
    assert.equal(readNotebook(store).status, 'invalid');
    assert.equal(data.get(notebookKey), invalid);
  }
  assert.equal(saveNotebook(store, null, data.get(notebookKey)), 'saved');
  const blocked = {
    ...store,
    getItem() {
      throw new Error('blocked');
    },
  };
  assert.equal(readNotebook(blocked).status, 'unavailable');
  assert.equal(saveNotebook(blocked, value, null), 'unavailable');
});

test('uncertainty is reversible, completed paths review without locks, and notebook reset leaves other work intact', () => {
  let progress = emptyProgress();
  let notebook = editNotebook(emptyNotebook(), 'motion', {
    confidence: 'uncertain',
  });
  assert.deepEqual(
    learningReview(progress, notebook).map((r) => r.id),
    ['motion'],
  );
  notebook = editNotebook(notebook, 'motion', { confidence: 'comfortable' });
  assert.deepEqual(learningReview(progress, notebook), []);
  for (const step of starterPath.steps)
    progress = updateStep(progress, step.id, { status: 'completed' });
  assert.equal(learningNext(progress, notebook).kind, 'review');
  assert.equal(learningNext(progress, notebook).id, 'functions');
  const values = new Map([['polymatik.video.notes', 'private browser notes']]);
  /** @type {Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>} */
  const store = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
    removeItem: (key) => {
      values.delete(key);
    },
  };
  // JSON escaping can expand bounded input; the reader must accept every valid write.
  for (const step of starterPath.steps)
    notebook = editNotebook(notebook, step.id, {
      reflection: '\t'.repeat(2000),
    });
  assert.equal(saveNotebook(store, notebook, null), 'saved');
  assert.deepEqual(readNotebook(store).value, notebook);
  assert.equal(
    saveNotebook(store, null, values.get(notebookKey) ?? null),
    'saved',
  );
  assert.equal(values.get('polymatik.video.notes'), 'private browser notes');
  assert.equal(readNotebook(store).value, null);
  assert.ok(
    Object.values(progress.steps).every((s) => s.status === 'completed'),
  );
});
