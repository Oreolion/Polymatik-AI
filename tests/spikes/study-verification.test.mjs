import test from 'node:test';
import assert from 'node:assert/strict';
import {
  studyConflictRace,
  verifyStudyLogin,
  studyVerificationDiagnostic,
} from '../../scripts/study-verify.mjs';
import { studyRolloutFailure } from '../../scripts/study-rollout.mjs';
import { studyRaceFixture } from '../helpers/study-race-fixture.mjs';

test('race prepares the first write before starting the contender and holds its lock until actual COMMIT', async () => {
  const f = studyRaceFixture();
  assert.deepEqual(
    await studyConflictRace({
      ...f,
      secondPid: 123,
      wait: async () => {},
      call: (repo) =>
        repo.queue('study-proof-offline', { expected_revision: null, ids: [] }),
    }),
    { revision: f.revision, ids: [] },
  );
  assert.equal(f.state.finished, 2);
  assert.equal(f.state.committed, true);
  assert.ok(f.state.statements.includes("SET LOCAL lock_timeout='1s'"));
  assert.ok(f.state.statements.includes("SET LOCAL statement_timeout='5s'"));
});

test('failed first writer retains a bounded SQLSTATE and never starts a contender', async () => {
  const f = studyRaceFixture({ firstSqlstate: '42501' });
  await assert.rejects(
    studyConflictRace({
      ...f,
      secondPid: 123,
      wait: async () => {},
      call: (repo) =>
        repo.queue('study-proof-offline', { expected_revision: null, ids: [] }),
    }),
    (e) => {
      assert.equal(e.reason, 'STUDY_FIRST_WRITER_FAILED');
      assert.equal(e.sqlstate, '42501');
      return true;
    },
  );
  assert.equal(f.state.secondStarted, false);
  assert.equal(f.state.finished, 1);
});

test('a lock timeout is not accepted as a revision conflict and both writers are drained', async () => {
  const f = studyRaceFixture({ secondSqlstate: '55P03' });
  await assert.rejects(
    studyConflictRace({
      ...f,
      secondPid: 123,
      wait: async () => {},
      call: (repo) =>
        repo.queue('study-proof-offline', { expected_revision: null, ids: [] }),
    }),
    (e) => {
      assert.equal(e.reason, 'STUDY_STALE_WRITER_NOT_DENIED');
      assert.equal(e.sqlstate, '55P03');
      return true;
    },
  );
  assert.equal(f.state.finished, 2);
});

test('verification and rollout preserve the failed step and SQLSTATE through successful fixture cleanup', async () => {
  let pid = 100,
    deleted = 0;
  function app() {
    const ownPid = ++pid;
    return {
      async query(sql) {
        if (sql.includes('session_user'))
          return {
            rows: [
              {
                role: 'polymatik_app',
                login: 'polymatik_app',
                database: 'neondb',
                pid: ownPid,
              },
            ],
          };
        if (sql.includes('elevated'))
          return {
            rows: [
              {
                name: 'polymatik_app',
                elevated: false,
                memberships: false,
                schema_create: false,
                database_create: false,
              },
            ],
          };
        if (sql.includes("kind='Video'"))
          return { rows: [{ id: 'video-a' }, { id: 'video-b' }] };
        if (sql.startsWith('INSERT INTO polymatik.users'))
          throw Object.assign(
            Error('postgresql://private:secret@host with private note'),
            { code: '42501' },
          );
        return { rows: [] };
      },
    };
  }
  const owner = {
    async query(sql) {
      if (sql.startsWith('DELETE FROM polymatik.users')) deleted++;
      return { rows: [{ count: 0 }], rowCount: 0 };
    },
  };
  await assert.rejects(
    verifyStudyLogin({ owner, app: app(), contender: app(), unsigned: app() }),
    (e) => {
      assert.equal(e.cleanup, 'confirmed');
      const r = studyRolloutFailure(e, 'verification', 'committed');
      assert.equal(r.commit_state, 'committed');
      assert.equal(r.verification_step, 'note-create-race');
      assert.equal(r.reason, 'STUDY_FIRST_WRITER_FAILED');
      assert.equal(r.sqlstate, '42501');
      assert.ok(!JSON.stringify(r).includes('private'));
      return true;
    },
  );
  assert.equal(deleted, 1);
});

test('verification diagnostics reject arbitrary step, reason and malformed SQLSTATE strings', () => {
  const r = studyRolloutFailure(
    { reason: 'secret', verificationStep: 'secret', sqlstate: 'private-sql' },
    'verification',
    'committed',
  );
  assert.equal(r.verification_step, null);
  assert.equal(r.reason, null);
  assert.equal(r.sqlstate, null);
  assert.ok(!JSON.stringify(r).includes('secret'));
});

test('observation failure drains both writers without overwriting its original SQLSTATE', async () => {
  const f = studyRaceFixture();
  const observe = f.owner.query;
  f.owner.query = async () => {
    await observe();
    throw Object.assign(Error('private observation SQL'), { code: '57014' });
  };
  await assert.rejects(
    studyConflictRace({
      ...f,
      secondPid: 123,
      wait: async () => {},
      call: (repo) =>
        repo.queue('study-proof-offline', { expected_revision: null, ids: [] }),
    }),
    (e) => {
      assert.equal(studyVerificationDiagnostic(e).sqlstate, '57014');
      assert.ok(
        !JSON.stringify(studyVerificationDiagnostic(e)).includes('private'),
      );
      return true;
    },
  );
  assert.equal(f.state.finished, 2);
});

test('fixed value and assertion categories survive verifier wrapping without raw messages', () => {
  for (const error of [
    new TypeError('private result'),
    Object.assign(Error('private assertion'), { code: 'ERR_ASSERTION' }),
  ]) {
    const first = studyVerificationDiagnostic(error);
    assert.ok(
      ['STUDY_VALUE_INVALID', 'STUDY_ASSERTION_FAILED'].includes(first.reason),
    );
    assert.equal(
      studyVerificationDiagnostic({ reason: first.reason }).reason,
      first.reason,
    );
    assert.ok(!JSON.stringify(first).includes('private'));
  }
});
