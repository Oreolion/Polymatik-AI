// Prepared real-login/concurrent-writer probe; called only by reviewed child rollout.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { postgresStudy, StudyError } from '../apps/api/src/study.ts';
import { verifyApplicationRole } from './catalog-role.mjs';

const tables = ['video_notes', 'video_queues', 'video_queue_items'];
function repository(client, afterLock) {
  return postgresStudy(async () => ({
    async query(sql, values) {
      const result = await client.query(sql, values);
      if (afterLock && sql.includes("hashtextextended('video-study:'"))
        await afterLock();
      return result;
    },
    // Dedicated verifier connections are owned/closed by the caller. Repo owns transactions.
    async end() {},
  }));
}
const settled = (promise) =>
  promise.then(
    (value) => ({ ok: true, value }),
    (error) => ({ ok: false, error }),
  );

/** Observe a genuinely overlapping blocked writer, not timing-based Promise.all speculation. */
export async function studyConflictRace({
  owner,
  first,
  second,
  secondPid,
  call,
  wait = delay,
}) {
  assert.ok(Number.isInteger(secondPid) && secondPid > 0, 'STUDY_PID_INVALID');
  let unlock, signal;
  const release = new Promise((resolve) => {
    unlock = resolve;
  });
  const acquired = new Promise((resolve) => {
    signal = resolve;
  });
  const a = repository(first, async () => {
    signal();
    await release;
  });
  const b = repository(second);
  const firstResult = settled(call(a, 0));
  let secondResult,
    observed = false;
  try {
    await Promise.race([
      acquired,
      firstResult.then(() => {
        throw Error('STUDY_FIRST_WRITER_FAILED');
      }),
    ]);
    secondResult = settled(call(b, 1));
    for (let attempt = 0; attempt < 8; attempt++) {
      const row = (
        await owner.query(
          "SELECT EXISTS(SELECT 1 FROM pg_locks WHERE pid=$1 AND locktype='advisory' AND NOT granted) AS waiting",
          [secondPid],
        )
      ).rows[0];
      if (row?.waiting === true) {
        observed = true;
        break;
      }
      await wait(10);
    }
  } finally {
    unlock();
    // Always drain both writers before fixture cleanup, even when observation fails.
    const results = await Promise.all([
      firstResult,
      ...(secondResult ? [secondResult] : []),
    ]);
    if (observed) {
      assert.equal(results[0].ok, true, 'STUDY_FIRST_WRITER_FAILED');
      assert.ok(
        results[1]?.ok === false &&
          results[1].error instanceof StudyError &&
          results[1].error.code === 'study_conflict',
        'STUDY_STALE_WRITER_NOT_DENIED',
      );
    }
  }
  assert.equal(observed, true, 'STUDY_OVERLAP_NOT_OBSERVED');
  return (await firstResult).value;
}

async function identity(c) {
  await verifyApplicationRole(c);
  const who = (
    await c.query(
      'SELECT current_user AS role,session_user AS login,current_database() AS database,pg_backend_pid() AS pid',
    )
  ).rows[0];
  assert.ok(
    who?.role === 'polymatik_app' &&
      who.login === 'polymatik_app' &&
      who.database === 'neondb' &&
      Number.isInteger(who.pid),
    'STUDY_REAL_LOGIN_REQUIRED',
  );
  return who.pid;
}

export async function removeStudyFixtures(owner, subjects) {
  assert.equal(subjects.length, 2, 'STUDY_FIXTURE_SCOPE');
  assert.ok(
    subjects.every((s) => /^study-proof-[a-f0-9-]{36}-[ab]$/.test(s)),
    'STUDY_FIXTURE_SCOPE',
  );
  await owner.query('BEGIN');
  try {
    await owner.query("SET LOCAL statement_timeout='10s'");
    await owner.query("SET LOCAL lock_timeout='2s'");
    await owner.query('SET LOCAL row_security=off');
    for (const table of ['video_queue_items', 'video_queues', 'video_notes'])
      await owner.query(
        `DELETE FROM polymatik.${table} WHERE user_id IN (SELECT id FROM polymatik.users WHERE auth_subject=ANY($1::text[]))`,
        [subjects],
      );
    const removed = await owner.query(
      'DELETE FROM polymatik.users WHERE auth_subject=ANY($1::text[])',
      [subjects],
    );
    assert.ok(removed.rowCount <= 2, 'STUDY_FIXTURE_SCOPE');
    const remaining = (
      await owner.query(
        'SELECT count(*)::integer AS count FROM polymatik.users WHERE auth_subject=ANY($1::text[])',
        [subjects],
      )
    ).rows[0];
    assert.equal(remaining?.count, 0, 'STUDY_FIXTURE_CLEANUP');
    await owner.query('COMMIT');
  } catch (e) {
    await owner.query('ROLLBACK').catch(() => {});
    throw e;
  }
}

export async function verifyStudyLogin({ owner, app, contender, unsigned }) {
  const pids = [];
  for (const c of [app, contender, unsigned]) pids.push(await identity(c));
  assert.equal(new Set(pids).size, 3, 'STUDY_DISTINCT_CONNECTIONS_REQUIRED');
  const videos = (
    await app.query(
      "SELECT id FROM polymatik.content_items WHERE kind='Video' AND visibility='public' AND quality_status='reviewed' ORDER BY id LIMIT 2",
    )
  ).rows.map((r) => r.id);
  assert.equal(videos.length, 2, 'STUDY_VIDEOS_REQUIRED');
  const run = randomUUID(),
    subjects = [`study-proof-${run}-a`, `study-proof-${run}-b`];
  const [alice, bob] = subjects;
  const existing = (
    await owner.query(
      'SELECT count(*)::integer AS count FROM polymatik.users WHERE auth_subject=ANY($1::text[])',
      [subjects],
    )
  ).rows[0];
  assert.equal(existing?.count, 0, 'STUDY_FIXTURE_COLLISION');
  const a = repository(app),
    b = repository(contender);
  const draft = {
    text: 'Synthetic concurrent study proof.',
    seconds: 30,
    watched: false,
    practiced: true,
  };
  let failure,
    cleanup = 'unconfirmed';
  try {
    const common = { owner, first: app, second: contender, secondPid: pids[1] };
    const saved = await studyConflictRace({
      ...common,
      call: (repo, variant) =>
        repo.note(alice, videos[0], {
          expected_revision: null,
          note: {
            ...draft,
            text: variant ? 'Stale competing draft.' : draft.text,
          },
        }),
    });
    assert.deepEqual(
      await a.note(alice, videos[0]),
      saved,
      'STUDY_WINNER_LOST',
    );
    assert.deepEqual(
      await b.note(bob, videos[0]),
      { revision: null, note: null },
      'STUDY_TWO_USER_READ',
    );
    const removed = await studyConflictRace({
      ...common,
      call: (repo, variant) =>
        repo.note(alice, videos[0], {
          expected_revision: saved.revision,
          note: variant ? draft : null,
        }),
    });
    assert.equal(removed.note, null, 'STUDY_DELETE_LOST');
    assert.deepEqual(
      await a.note(alice, videos[0]),
      removed,
      'STUDY_STALE_RESURRECTION',
    );
    const q = await studyConflictRace({
      ...common,
      call: (repo, variant) =>
        repo.queue(alice, {
          expected_revision: null,
          ids: variant ? [videos[1]] : videos,
        }),
    });
    const reordered = await studyConflictRace({
      ...common,
      call: (repo, variant) =>
        repo.queue(alice, {
          expected_revision: q.revision,
          ids: variant ? [] : [...videos].reverse(),
        }),
    });
    assert.deepEqual(
      reordered.ids,
      [...videos].reverse(),
      'STUDY_QUEUE_ATOMICITY',
    );
    assert.deepEqual(await a.queue(alice), reordered);
    assert.deepEqual(await b.queue(bob), { revision: null, ids: [] });
    await b.note(bob, videos[1], { expected_revision: null, note: draft });
    const aliceId = (
      await owner.query(
        'SELECT id FROM polymatik.users WHERE auth_subject=$1',
        [alice],
      )
    ).rows[0]?.id;
    assert.ok(aliceId);
    await contender.query('BEGIN');
    let denied = false;
    try {
      await contender.query(
        "SELECT set_config('polymatik.auth_subject',$1,true)",
        [bob],
      );
      try {
        await contender.query(
          'INSERT INTO polymatik.video_notes(user_id,content_id,slot,note_text) VALUES($1,$2,1,$3)',
          [aliceId, videos[1], 'forged'],
        );
      } catch (e) {
        denied = e.code === '42501';
      }
    } finally {
      await contender.query('ROLLBACK');
    }
    assert.equal(denied, true, 'STUDY_CROSS_USER_INSERT');
    for (const c of [app, contender, unsigned]) {
      // Includes previously authenticated sessions after SET LOCAL is reset at COMMIT.
      for (const table of tables)
        assert.equal(
          (
            await c.query(
              `SELECT count(*)::integer AS count FROM polymatik.${table}`,
            )
          ).rows[0]?.count,
          0,
          'STUDY_UNSIGNED_LEAK',
        );
    }
  } catch (e) {
    failure = e;
  } finally {
    try {
      await removeStudyFixtures(owner, subjects);
      cleanup = 'confirmed';
    } catch (e) {
      failure ??= e;
    }
  }
  if (failure)
    throw Object.assign(new Error('STUDY_LOGIN_PROOF_FAILED'), { cleanup });
  return { cleanup, restricted_login_tested: true, concurrency_tested: true };
}
