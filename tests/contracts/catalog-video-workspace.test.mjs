import assert from 'node:assert/strict';
import test from 'node:test';
import {
  readStudy,
  saveStudy,
  readQueue,
  saveQueue,
  changeQueue,
  manualTimestamp,
  studyKey,
  studySnapshot,
} from '../../apps/web/src/video-workspace.ts';

function storage() {
  const data = new Map();
  return {
    getItem: (/** @type {string} */ key) => data.get(key) ?? null,
    setItem: (/** @type {string} */ key, /** @type {string} */ value) => {
      data.set(key, value);
    },
    removeItem: (/** @type {string} */ key) => {
      data.delete(key);
    },
  };
}
const draft = {
  text: 'Explain the example in my own words.',
  timestamp: '12:30',
  watched: true,
  practiced: false,
};
test('lesson drafts round trip without making watching equivalent to practice; clear only removes this lesson', () => {
  const store = storage();
  const first = readStudy(store, 'math-video');
  assert.equal(first.status, 'ready');
  assert.equal(saveStudy(store, 'math-video', draft, first.raw), 'saved');
  assert.deepEqual(readStudy(store, 'math-video').value, draft);
  assert.equal(readStudy(store, 'math-video').raw, studySnapshot(draft));
  assert.equal(
    saveStudy(store, 'other-video', { ...draft, text: 'Another lesson' }, null),
    'saved',
  );
  assert.equal(
    saveStudy(store, 'math-video', null, readStudy(store, 'math-video').raw),
    'saved',
  );
  assert.equal(readStudy(store, 'math-video').value, null);
  assert.equal(readStudy(store, 'other-video').value?.text, 'Another lesson');
});
test('blocked, corrupt, oversized and conflicting storage never silently overwrites a draft', () => {
  const store = storage();
  store.setItem(studyKey('math-video'), '{broken');
  assert.equal(readStudy(store, 'math-video').status, 'invalid');
  assert.equal(saveStudy(store, 'math-video', draft, null), 'conflict');
  assert.equal(store.getItem(studyKey('math-video')), '{broken');
  assert.equal(
    saveStudy(
      store,
      'math-video',
      { ...draft, text: 'x'.repeat(8001) },
      '{broken',
    ),
    'invalid',
  );
  const blocked = {
    getItem() {
      throw new Error('blocked');
    },
    setItem() {
      throw new Error('full');
    },
    removeItem() {
      throw new Error('blocked');
    },
  };
  assert.equal(readStudy(blocked, 'math-video').status, 'unavailable');
  assert.equal(saveStudy(blocked, 'math-video', draft, null), 'unavailable');
  const full = {
    ...store,
    setItem() {
      throw new Error('quota');
    },
  };
  assert.equal(saveStudy(full, 'new-video', draft, null), 'unavailable');
  assert.throws(() => studyKey('../private'));
  assert.equal(manualTimestamp('1:02:03'), 3723);
  for (const value of [
    '-1',
    '12:99',
    '1:60:00',
    '24:00:01',
    'javascript:1',
    '0:1',
  ])
    assert.equal(manualTimestamp(value), null);
});
test('watch queue is bounded, ordered, deduplicated and stores canonical identity strings without URLs or account authority', () => {
  const store = storage();
  let ids = changeQueue([], 'video-one', 'add');
  ids = changeQueue(ids, 'video-two', 'add');
  assert.deepEqual(changeQueue(ids, 'video-one', 'add'), ids);
  assert.deepEqual(changeQueue(ids, 'video-two', 'up'), [
    'video-two',
    'video-one',
  ]);
  assert.deepEqual(changeQueue(ids, 'video-one', 'down'), [
    'video-two',
    'video-one',
  ]);
  assert.deepEqual(changeQueue(ids, 'video-one', 'remove'), ['video-two']);
  assert.equal(saveQueue(store, ids, null), 'saved');
  const read = readQueue(store);
  assert.deepEqual(read.value, ids);
  assert.equal(saveQueue(store, [], null), 'conflict');
  assert.equal(saveQueue(store, [], read.raw), 'saved');
  assert.equal(
    saveQueue(store, ['https://evil.test'], readQueue(store).raw),
    'invalid',
  );
  assert.throws(() =>
    changeQueue(
      Array.from({ length: 20 }, (_, n) => `video-${n}`),
      'extra',
      'add',
    ),
  );
  assert.equal(
    saveQueue(store, ['duplicate', 'duplicate'], readQueue(store).raw),
    'invalid',
  );
});
test('storage reads reject extra authority, unsupported versions and unsafe timestamps rather than upgrading them', () => {
  const store = storage();
  for (const value of [
    { v: 2, data: draft },
    { v: 1, data: { ...draft, user_id: 'another-user' } },
    { v: 1, data: { ...draft, timestamp: '1:99' } },
    { v: 1, data: { ...draft, practiced: 'true' } },
  ]) {
    store.setItem(studyKey('math-video'), JSON.stringify(value));
    assert.equal(readStudy(store, 'math-video').status, 'invalid');
  }
});
test('an idle tab detects a newer saved revision, and a failed retry preserves the newer note', () => {
  const store = storage();
  const tabA = readStudy(store, 'math-video');
  const tabB = readStudy(store, 'math-video');
  assert.equal(saveStudy(store, 'math-video', draft, tabB.raw), 'saved');
  assert.equal(
    saveStudy(store, 'math-video', { ...draft, text: 'Stale draft' }, tabA.raw),
    'conflict',
  );
  assert.equal(readStudy(store, 'math-video').value?.text, draft.text);
  assert.equal(saveStudy(store, 'math-video', null, tabA.raw), 'conflict');
  assert.equal(readStudy(store, 'math-video').value?.text, draft.text);
});
