import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { loadProductMigrations } from '../../scripts/product-migrations.mjs';
import {
  studyRolloutPlan,
  applyStudyMigration,
  runStudyRollout,
  studyRolloutFailure,
  resolveStudyConnections,
  checkStudyInventory,
} from '../../scripts/study-rollout.mjs';
import {
  studyConflictRace,
  removeStudyFixtures,
  verifyStudyLogin,
} from '../../scripts/study-verify.mjs';
import { activationTarget } from '../../scripts/catalog-activation.mjs';
import { studyRaceFixture } from '../helpers/study-race-fixture.mjs';

test('study rollout plan pins the accepted migration and exposes only child scope', async () => {
  const plan = await studyRolloutPlan();
  assert.equal(plan.branch_id, 'br-muddy-bar-zayn69jl');
  assert.equal(plan.migration, '0010');
  assert.equal(
    plan.checksum,
    '27579b279e4058f2d48514fb3cfbf4687909a87ffd2d8f9eb9c58bbfafa24b4e',
  );
  assert.equal(plan.database_inspected, false);
  assert.equal(plan.production_allowed, false);
  assert.equal(plan.shared_development_allowed, false);
  for (const args of [
    ['--apply-development'],
    ['--apply-child', '--branch', 'production'],
  ]) {
    const r = spawnSync(
      process.execPath,
      ['scripts/study-rollout.mjs', ...args],
      { encoding: 'utf8' },
    );
    assert.equal(r.status, 1);
    assert.equal(r.stdout.trim(), '');
    assert.ok(!r.stderr.includes('postgresql://'));
  }
});

async function migrationClient({
  ddlFails = false,
  commitFails = false,
  applied = false,
} = {}) {
  const registry = await loadProductMigrations();
  const statements = [];
  return {
    statements,
    async query(sql) {
      statements.push(sql);
      if (sql.includes('study:identity'))
        return { rows: [{ database: 'neondb', role: 'neondb_owner' }] };
      if (sql.includes('study:ledger'))
        return { rows: registry.slice(0, applied ? 10 : 9) };
      if (sql.includes('study:absent'))
        return { rows: [{ count: applied ? 3 : 0 }] };
      if (sql === registry[9].sql && ddlFails)
        throw Object.assign(Error('private-secret'), { code: '42501' });
      if (sql === 'COMMIT' && commitFails) throw Error('private-secret');
      return { rows: [] };
    },
  };
}

test('study DDL failure rolls back and cannot insert a ledger or commit', async () => {
  const client = await migrationClient({ ddlFails: true });
  await assert.rejects(
    applyStudyMigration(client, {
      inspect: async () => ({ old: 'unchanged' }),
      schema: async () => {},
    }),
    (e) => e.commitState === 'not_committed' && e.rollback === 'confirmed',
  );
  assert.equal(client.statements.at(-1), 'ROLLBACK');
  assert.ok(
    !client.statements.some((s) =>
      s.startsWith('INSERT INTO polymatik.schema_migrations'),
    ),
  );
  assert.ok(!client.statements.includes('COMMIT'));
});

test('lost COMMIT acknowledgment remains unknown despite a successful rollback command', async () => {
  const client = await migrationClient({ commitFails: true });
  await assert.rejects(
    applyStudyMigration(client, {
      inspect: async () => ({ old: 'unchanged' }),
      schema: async () => {},
    }),
    (e) => e.commitState === 'unknown',
  );
  assert.equal(client.statements.at(-2), 'COMMIT');
  assert.equal(client.statements.at(-1), 'ROLLBACK');
});

test('matching migration retry verifies schema without repeating DDL or changing records', async () => {
  const client = await migrationClient({ applied: true });
  let verified = 0;
  const result = await applyStudyMigration(client, {
    inspect: async () => ({ old: 'unchanged' }),
    schema: async () => {
      verified++;
    },
  });
  assert.equal(result.applied, false);
  assert.equal(result.commit_state, 'committed');
  assert.equal(verified, 1);
  assert.ok(!client.statements.some((s) => s.startsWith('CREATE TABLE')));
  assert.ok(
    !client.statements.some((s) =>
      s.startsWith('INSERT INTO polymatik.schema_migrations'),
    ),
  );
});

test('preservation mismatch aborts before COMMIT', async () => {
  const client = await migrationClient();
  let calls = 0;
  await assert.rejects(
    applyStudyMigration(client, {
      inspect: async () => ({ old: calls++ === 0 ? 'before' : 'changed' }),
      schema: async () => {},
    }),
  );
  assert.ok(!client.statements.includes('COMMIT'));
});

test('invalid remote connection is rejected before connecting or changing SQL', async () => {
  let connects = 0;
  await assert.rejects(
    runStudyRollout({
      resolve: async () => ({
        neondb_owner: 'postgresql://owner:private-secret@production/neondb',
      }),
      connect: async () => {
        connects++;
      },
    }),
  );
  assert.equal(connects, 0);
});

test('unsafe branch and endpoint inventories cannot fetch credentials', async () => {
  for (const patch of [
    { default: true },
    { primary: true },
    { protected: true },
    { parent_id: 'production' },
    { name: 'production' },
  ]) {
    let credentials = 0;
    await assert.rejects(
      resolveStudyConnections('rehearsal', async (args) => {
        if (args[0] === 'connection-string') credentials++;
        return JSON.stringify({
          id: activationTarget('rehearsal').branchId,
          name: 'dev-catalog-expansion',
          default: false,
          parent_id: activationTarget('development').branchId,
          ...patch,
        });
      }),
    );
    assert.equal(credentials, 0);
  }
  let credentials = 0;
  await assert.rejects(
    resolveStudyConnections('rehearsal', async (args) => {
      if (args[0] === 'connection-string') credentials++;
      return args[0] === 'branches'
        ? JSON.stringify({
            id: activationTarget('rehearsal').branchId,
            name: 'dev-catalog-expansion',
            default: false,
            parent_id: activationTarget('development').branchId,
          })
        : JSON.stringify([
            {
              branch_id: activationTarget('rehearsal').branchId,
              type: 'read_write',
              id: 'ep-wrong',
            },
          ]);
    }),
  );
  assert.equal(credentials, 0);
});

test('study failure receipt cannot copy arbitrary messages or credentials', () => {
  const receipt = studyRolloutFailure(
    Object.assign(Error('private-secret'), {
      code: 'postgresql://owner:private-secret@production/neondb',
      commitState: 'invented',
    }),
    'private-secret',
    'unknown',
  );
  assert.equal(receipt.commit_state, 'unknown');
  assert.equal(receipt.phase, 'unknown');
  assert.equal(receipt.code, 'STUDY_ROLLOUT_FAILED');
  assert.equal(receipt.reason, null);
  assert.ok(!JSON.stringify(receipt).includes('private-secret'));
});

test('inventory failures retain only fixed CLI reasons and cannot open a database', async () => {
  for (const code of [
    'NEON_CLI_TIMEOUT',
    'NEON_CREDENTIAL_ACCESS',
    'private-secret',
  ]) {
    let connects = 0;
    await assert.rejects(
      runStudyRollout({
        resolve: async () => {
          throw Object.assign(Error('private-secret'), { code });
        },
        connect: async () => {
          connects++;
        },
      }),
      (e) => {
        assert.equal(e.receipt.phase, 'inventory');
        assert.equal(e.receipt.commit_state, 'not_committed');
        assert.equal(e.receipt.reason, code === 'private-secret' ? null : code);
        assert.ok(!JSON.stringify(e.receipt).includes('private-secret'));
        return true;
      },
    );
    assert.equal(connects, 0);
  }
});

function inventoryCli(failAt = 0) {
  const calls = [];
  return {
    calls,
    async neon(args) {
      calls.push(args);
      if (calls.length === failAt)
        throw Object.assign(Error('private CLI output'), {
          code: 'NEON_CLI_TIMEOUT',
        });
      if (args[0] === '--version') return '8.23.1';
      const target = activationTarget(
        args.includes(activationTarget('development').branchId)
          ? 'development'
          : 'rehearsal',
      );
      if (args[0] === 'branches')
        return JSON.stringify({
          id: target.branchId,
          name: target.branchName,
          default: false,
          parent_id: activationTarget('development').branchId,
        });
      if (args[0] === 'postgres')
        return JSON.stringify([
          {
            branch_id: target.branchId,
            id: target.endpointId,
            project_id: target.projectId,
            host: target.host,
            type: 'read_write',
          },
        ]);
      throw Error(
        'Credentials must not be requested by read-only inventory mode',
      );
    },
  };
}

test('read-only inventory checks the pinned CLI and both fixed targets without passwords or SQL', async () => {
  const f = inventoryCli();
  const r = await checkStudyInventory(f.neon);
  assert.equal(r.verified, true);
  assert.equal(r.credentials_requested, false);
  assert.equal(r.database_inspected, false);
  assert.equal(r.sql_run, false);
  assert.equal(f.calls.length, 5);
  assert.ok(f.calls.every((args) => args[0] !== 'connection-string'));
});

test('read-only inventory reports the exact failed fixed step without retry or leaked CLI output', async () => {
  const steps = [
    'cli-version',
    'source-branch',
    'source-compute',
    'child-branch',
    'child-compute',
  ];
  for (let i = 0; i < steps.length; i++) {
    const f = inventoryCli(i + 1);
    await assert.rejects(checkStudyInventory(f.neon), (e) => {
      assert.equal(e.receipt.inventory_step, steps[i]);
      assert.equal(e.receipt.reason, 'NEON_CLI_TIMEOUT');
      assert.equal(e.receipt.sql_run, false);
      assert.equal(e.receipt.credentials_requested, false);
      assert.ok(!JSON.stringify(e.receipt).includes('private'));
      return true;
    });
    assert.equal(f.calls.length, i + 1);
  }
});

test('arbitrary inventory labels never enter rollout receipts', () => {
  assert.equal(
    studyRolloutFailure(
      { inventoryStep: 'private-secret' },
      'inventory',
      'not_committed',
    ).inventory_step,
    null,
  );
});

test('unexpected CLI version fails before API inventory without printing its output', async () => {
  let calls = 0;
  await assert.rejects(
    checkStudyInventory(async () => {
      calls++;
      return 'private unexpected output';
    }),
    (e) => {
      assert.equal(e.receipt.inventory_step, 'cli-version');
      assert.equal(e.receipt.reason, 'NEON_OUTPUT_INVALID');
      assert.ok(!JSON.stringify(e.receipt).includes('private'));
      return true;
    },
  );
  assert.equal(calls, 1);
});

test('credential lookup failures keep a fixed inventory step and never include secret output', async () => {
  for (const name of ['development', 'rehearsal']) {
    const f = inventoryCli();
    await assert.rejects(
      resolveStudyConnections(name, async (args) => {
        if (args[0] === 'connection-string')
          throw Object.assign(Error('private password'), {
            code: 'NEON_CLI_TIMEOUT',
          });
        return f.neon(args);
      }),
      (e) => {
        const r = studyRolloutFailure(e, 'inventory', 'not_committed');
        assert.equal(
          r.inventory_step,
          name === 'development'
            ? 'source-owner-connection'
            : 'child-owner-connection',
        );
        assert.equal(r.reason, 'NEON_CLI_TIMEOUT');
        assert.ok(!JSON.stringify(r).includes('private'));
        return true;
      },
    );
  }
});

function safeUri(target, role) {
  return `postgresql://${role}:test-secret@${activationTarget(target).host}/neondb?sslmode=verify-full`;
}
function orchestration({
  failProof = false,
  badProof = false,
  closeFails = false,
} = {}) {
  const clients = [];
  let migration = false,
    snapshots = 0,
    verification = 0;
  return {
    clients,
    counts: () => ({ snapshots, verification }),
    deps: {
      resolve: async (target) => ({
        neondb_owner: safeUri(target, 'neondb_owner'),
        polymatik_app: safeUri(target, 'polymatik_app'),
      }),
      connect: async (uri) => {
        const owner = new URL(uri).username === 'neondb_owner';
        const source =
          new URL(uri).hostname === activationTarget('development').host;
        const client = {
          source,
          closed: false,
          async query(sql) {
            if (sql.includes('pg_try_advisory_lock'))
              return { rows: [{ locked: true }] };
            assert.equal(owner, false);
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
          },
          async end() {
            this.closed = true;
            if (closeFails) throw Error('secret');
          },
        };
        clients.push(client);
        return client;
      },
      inspect: async (c) => {
        snapshots++;
        return {
          protectedState: { rows: 'unchanged' },
          ledger: Array(c.source || !migration ? 9 : 10).fill({}),
          study: !c.source && migration ? { video_notes: { count: 0 } } : null,
        };
      },
      migrate: async () => {
        migration = true;
        return { commit_state: 'committed', applied: true };
      },
      verify: async () => {
        verification++;
        if (failProof)
          throw Object.assign(Error('private-secret'), {
            cleanup: 'confirmed',
          });
        return {
          cleanup: badProof ? 'unconfirmed' : 'confirmed',
          restricted_login_tested: true,
          concurrency_tested: true,
        };
      },
    },
  };
}

test('completed child flow closes all connections and reports no shared rollout', async () => {
  const f = orchestration();
  const receipt = await runStudyRollout(f.deps);
  assert.equal(receipt.verified, true);
  assert.equal(receipt.restricted_login_tested, true);
  assert.equal(receipt.concurrency_tested, true);
  assert.equal(receipt.shared_development_changed, false);
  assert.equal(receipt.deployed, false);
  assert.ok(f.clients.every((c) => c.closed));
  assert.equal(f.counts().snapshots, 4);
});

test('postcommit proof failures retain committed state, verify preservation and close clients', async () => {
  for (const options of [
    { failProof: true },
    { badProof: true },
    { closeFails: true },
  ]) {
    const f = orchestration(options);
    await assert.rejects(runStudyRollout(f.deps), (e) => {
      assert.equal(e.receipt.commit_state, 'committed');
      assert.ok(!JSON.stringify(e.receipt).includes('private-secret'));
      if (!options.closeFails)
        assert.equal(e.receipt.preservation, 'confirmed');
      return true;
    });
    assert.ok(f.clients.every((c) => c.closed));
    assert.equal(f.counts().snapshots, 4);
  }
});

test('concurrency evidence requires a database-observed waiter and drains writers on refusal', async () => {
  for (const waiting of [true, false]) {
    const f = studyRaceFixture({ observed: waiting });
    const proof = studyConflictRace({
      ...f,
      secondPid: 123,
      wait: async () => {},
      call: (repo) =>
        repo.queue('study-proof-offline', {
          expected_revision: null,
          ids: [],
        }),
    });
    if (waiting)
      assert.deepEqual(await proof, { revision: f.revision, ids: [] });
    else await assert.rejects(proof, /STUDY_OVERLAP_NOT_OBSERVED/);
    assert.equal(f.state.finished, 2);
  }
});

test('fixture cleanup refuses broad selectors before SQL; failed delete rolls back', async () => {
  let queries = 0;
  await assert.rejects(
    removeStudyFixtures(
      {
        async query() {
          queries++;
        },
      },
      ['real-user', 'other-user'],
    ),
  );
  assert.equal(queries, 0);
  const sql = [];
  const subjects = [
    'study-proof-00000000-0000-4000-8000-000000000001-a',
    'study-proof-00000000-0000-4000-8000-000000000001-b',
  ];
  await assert.rejects(
    removeStudyFixtures(
      {
        async query(s, values) {
          sql.push(s);
          if (s.startsWith('DELETE')) {
            assert.deepEqual(values, [subjects]);
            throw Error('refused');
          }
          return { rows: [] };
        },
      },
      subjects,
    ),
  );
  assert.equal(sql.at(-1), 'ROLLBACK');
  assert.ok(!sql.includes('COMMIT'));
});

test('owner SET ROLE cannot be mistaken for a real restricted LOGIN', async () => {
  const c = {
    async query(sql) {
      return sql.includes('session_user')
        ? {
            rows: [
              {
                role: 'polymatik_app',
                login: 'neondb_owner',
                database: 'neondb',
                pid: 1,
              },
            ],
          }
        : {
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
    },
  };
  await assert.rejects(
    verifyStudyLogin({ owner: c, app: c, contender: c, unsigned: c }),
    (e) =>
      e.reason === 'STUDY_REAL_LOGIN_REQUIRED' &&
      e.verificationStep === 'identity',
  );
});
