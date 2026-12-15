import assert from 'node:assert/strict';

// SQL transport double for the actual postgresStudy repository, without wall-clock sleeps.
export function studyRaceFixture({
  observed = true,
  firstSqlstate = null,
  secondSqlstate = null,
} = {}) {
  const revision = '7ee4e34a-c012-4a62-989f-0123456789ab';
  const state = {
    prepared: false,
    waiting: false,
    committed: false,
    finished: 0,
    secondStarted: false,
    statements: /** @type {string[]} */ ([]),
  };
  let unlock = () => {};
  function client(second) {
    return {
      async query(sql) {
        state.statements.push(sql);
        if (second && sql === 'BEGIN') {
          state.secondStarted = true;
          assert.equal(
            state.prepared,
            true,
            'Contender started before first writer was ready to commit',
          );
        }
        if (sql.includes('pg_advisory_xact_lock') && second) {
          state.waiting = true;
          await new Promise((resolve) => {
            unlock = () => resolve(undefined);
          });
          state.waiting = false;
          if (secondSqlstate)
            throw Object.assign(Error('private SQL and note text'), {
              code: secondSqlstate,
            });
        }
        if (
          sql.startsWith('INSERT INTO polymatik.users') &&
          !second &&
          firstSqlstate
        )
          throw Object.assign(Error('private SQL and note text'), {
            code: firstSqlstate,
          });
        if (sql.startsWith('SELECT id FROM polymatik.users'))
          return { rows: [{ id: 'internal' }] };
        if (sql.startsWith('SELECT q.revision'))
          return {
            rows: second || state.prepared ? [{ revision, ids: [] }] : [],
          };
        if (sql.startsWith('INSERT INTO polymatik.video_queues'))
          state.prepared = true;
        if (sql === 'COMMIT' && !second) {
          state.committed = true;
          unlock();
        }
        if (sql === 'COMMIT' || sql === 'ROLLBACK') state.finished++;
        return { rows: [] };
      },
    };
  }
  return {
    state,
    revision,
    first: client(false),
    second: client(true),
    owner: {
      async query() {
        // Give the contender's BEGIN/settings microtasks time to reach its actual lock query.
        await new Promise((resolve) => setImmediate(resolve));
        assert.equal(state.prepared, true);
        assert.equal(state.committed, false, 'Barrier must precede COMMIT');
        return { rows: [{ waiting: observed && state.waiting }] };
      },
    },
  };
}
