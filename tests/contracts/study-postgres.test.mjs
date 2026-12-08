import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { postgresStudy, StudyError } from '../../apps/api/src/study.ts';
const revision = '7ee4e34a-c012-4a62-989f-0123456789ab';
const note = {
  text: 'A thought',
  seconds: 10,
  watched: true,
  practiced: false,
};
function fixture() {
  /** @type {{sql:string,values:unknown[]}[]} */ const calls = [];
  let ended = 0,
    eligible = true,
    fail = false;
  /** @type {unknown[]} */ let notes = [];
  /** @type {unknown[]} */ let queues = [];
  const repo = postgresStudy(async () => ({
    async query(sql, values = []) {
      calls.push({ sql, values });
      if (fail && sql.startsWith('INSERT INTO polymatik.video_queue_items'))
        throw Error('synthetic late failure');
      if (sql.startsWith('SELECT id FROM polymatik.users'))
        return { rows: [{ id: 'internal' }] };
      if (sql.startsWith('SELECT n.revision')) return { rows: notes };
      if (sql.startsWith('SELECT q.revision')) return { rows: queues };
      if (sql.startsWith('SELECT id FROM polymatik.content_items'))
        return {
          rows: eligible
            ? (Array.isArray(values[0]) ? values[0] : [values[0]]).map(
                (id) => ({ id }),
              )
            : [],
        };
      if (sql.startsWith('SELECT s AS slot')) return { rows: [{ slot: 0 }] };
      if (sql.startsWith('INSERT INTO polymatik.video_notes'))
        notes = [
          {
            revision,
            note_text: values[3],
            manual_seconds: values[4],
            watched: values[5],
            practiced: values[6],
          },
        ];
      if (sql.startsWith('UPDATE polymatik.video_notes'))
        notes = [
          {
            revision: crypto.randomUUID(),
            note_text: values[2],
            manual_seconds: values[3],
            watched: values[4],
            practiced: values[5],
          },
        ];
      if (sql.startsWith('INSERT INTO polymatik.video_queues'))
        queues = [{ revision: crypto.randomUUID(), ids: [] }];
      if (sql.startsWith('INSERT INTO polymatik.video_queue_items')) {
        const row = /** @type {{ids:unknown[]}} */ (queues[0]);
        row.ids.push(values[2]);
      }
      return { rows: [] };
    },
    async end() {
      ended++;
    },
  }));
  return {
    repo,
    calls,
    ended: () => ended,
    withdraw: () => {
      eligible = false;
    },
    lateFailure: () => {
      fail = true;
    },
  };
}
test('PostgreSQL study operations scope RLS to one transaction and CAS protects deletion tombstones', async () => {
  const f = fixture();
  assert.deepEqual(await f.repo.note('alice', 'lesson-a'), {
    revision: null,
    note: null,
  });
  assert.equal(f.calls[0]?.sql, 'BEGIN READ ONLY');
  const first = await f.repo.note('alice', 'lesson-a', {
    expected_revision: null,
    note,
  });
  assert.deepEqual(first.note, note);
  await assert.rejects(
    f.repo.note('alice', 'lesson-a', { expected_revision: null, note }),
    (e) => e instanceof StudyError && e.code === 'study_conflict',
  );
  const removed = await f.repo.note('alice', 'lesson-a', {
    expected_revision: first.revision,
    note: null,
  });
  assert.equal(removed.note, null);
  assert.notEqual(first.revision, removed.revision);
  await assert.rejects(
    f.repo.note('alice', 'lesson-a', {
      expected_revision: first.revision,
      note,
    }),
    (e) => e instanceof StudyError && e.code === 'study_conflict',
  );
  assert.equal(f.ended(), 5);
  assert.ok(f.calls.some((c) => c.sql.includes('pg_advisory_xact_lock')));
  assert.ok(
    f.calls.some(
      (c) => c.sql.includes('set_config') && c.values[0] === 'alice',
    ),
  );
  assert.ok(f.calls.every((c) => !c.sql.includes("'alice'")));
  assert.equal(f.calls.at(-1)?.sql, 'ROLLBACK');
});
test('withdrawn lessons retain private notes/removal and queue positions but cannot be newly added', async () => {
  const f = fixture();
  const first = await f.repo.note('alice', 'lesson-a', {
    expected_revision: null,
    note,
  });
  f.withdraw();
  assert.deepEqual((await f.repo.note('alice', 'lesson-a')).note, note);
  await assert.rejects(
    f.repo.note('alice', 'lesson-a', {
      expected_revision: first.revision,
      note,
    }),
    (e) => e instanceof StudyError && e.code === 'not_found',
  );
  assert.equal(
    (
      await f.repo.note('alice', 'lesson-a', {
        expected_revision: first.revision,
        note: null,
      })
    ).note,
    null,
  );
  await assert.rejects(
    f.repo.queue('alice', { expected_revision: null, ids: ['lesson-a'] }),
    (e) => e instanceof StudyError && e.code === 'not_found',
  );
  const g = fixture();
  const q = await g.repo.queue('alice', {
    expected_revision: null,
    ids: ['lesson-b', 'lesson-a'],
  });
  g.withdraw();
  const next = await g.repo.queue('alice', {
    expected_revision: q.revision,
    ids: ['lesson-a'],
  });
  assert.deepEqual(next.ids, ['lesson-a']);
});
test('late queue failures roll back rather than commit partial ordering and always release connection', async () => {
  const f = fixture();
  f.lateFailure();
  await assert.rejects(
    f.repo.queue('alice', {
      expected_revision: null,
      ids: ['lesson-a', 'lesson-b'],
    }),
  );
  assert.equal(f.calls.at(-1)?.sql, 'ROLLBACK');
  assert.ok(!f.calls.some((c) => c.sql === 'COMMIT'));
  assert.equal(f.ended(), 1);
});
test('0010 is additive and caps own records without weakening existing migrations or elevated grants', async () => {
  const sql = await readFile(
    new URL('../../db/migrations/0010_video_study.sql', import.meta.url),
    'utf8',
  );
  for (const table of ['video_notes', 'video_queues', 'video_queue_items']) {
    assert.match(
      sql,
      new RegExp(`ALTER TABLE polymatik.${table} FORCE ROW LEVEL SECURITY`),
    );
    assert.match(sql, new RegExp(`CREATE POLICY own_${table}`));
  }
  assert.match(sql, /slot BETWEEN 0 AND 199/);
  assert.match(sql, /position BETWEEN 0 AND 19/);
  assert.match(sql, /UNIQUE \(user_id,content_id\)/);
  assert.doesNotMatch(
    sql,
    /SECURITY DEFINER|BYPASSRLS|DROP |GRANT .*ON polymatik\.users/i,
  );
});
