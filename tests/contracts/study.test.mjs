import test from 'node:test';
import assert from 'node:assert/strict';
import {
  studyInput,
  isStudyNote,
  isStudySnapshot,
  isQueueSnapshot,
  studyTarget,
  studyBody,
} from '../../packages/domain-types/src/study.ts';

const revision = '7ee4e34a-c012-4a62-989f-0123456789ab';
const note = {
  text: 'An idea worth revisiting.',
  seconds: 750,
  watched: true,
  practiced: false,
};
test('study contracts bound private notes, manual locators, queues and exact revisions', () => {
  assert.ok(isStudyNote(note));
  assert.ok(isStudySnapshot({ revision, note }));
  assert.ok(isStudySnapshot({ revision: null, note: null }));
  assert.ok(isStudySnapshot({ revision, note: null }));
  assert.ok(!isStudySnapshot({ revision: null, note }));
  for (const bad of [
    { ...note, text: 'x'.repeat(8001) },
    { ...note, text: '\0' },
    { ...note, seconds: 86401 },
    { ...note, seconds: 1.5 },
    { ...note, user_id: 'bob' },
  ])
    assert.ok(!isStudyNote(bad));
  assert.ok(isQueueSnapshot({ revision, ids: ['lesson-a', 'lesson-b'] }));
  for (const ids of [
    ['lesson-a', 'lesson-a'],
    ['../x'],
    Array.from({ length: 21 }, (_, i) => `lesson-${i}`),
  ])
    assert.ok(!isQueueSnapshot({ revision, ids }));
  assert.throws(() => studyInput({ expected_revision: 1, note }, 'note'));
  assert.throws(() =>
    studyInput({ expected_revision: revision, note, user_id: 'bob' }, 'note'),
  );
  assert.deepEqual(studyInput({ expected_revision: revision, note }, 'note'), {
    expected_revision: revision,
    note,
  });
  assert.deepEqual(studyTarget('/v2/study/notes/lesson-a', '/v2/study'), {
    kind: 'note',
    id: 'lesson-a',
  });
  assert.equal(
    studyTarget('/v2/study/notes/a%2Fb', '/v2/study').kind,
    'invalid',
  );
  assert.equal(studyTarget('/v2/study/queue', '/v2/study').kind, 'queue');
});

test('study body accepts only JSON and reports cancellation without parsing private content', async () => {
  const aborted = new AbortController();
  aborted.abort();
  const request = new Request('https://app.test/v2/study/queue', {
    method: 'PUT',
    signal: aborted.signal,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ expected_revision: null, ids: [] }),
  });
  assert.equal((await studyBody(request, 'queue')).error, 408);
  const invalid = new Request('https://app.test/v2/study/queue', {
    method: 'PUT',
    headers: { 'content-type': 'application/json-not-really' },
    body: '{}',
  });
  assert.equal((await studyBody(invalid, 'queue')).error, 415);
});
