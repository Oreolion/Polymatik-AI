import assert from 'node:assert/strict';
import test from 'node:test';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  probeEvidenceStorage,
  rehearseEvidenceStorage,
  evidenceStoragePlan,
  loadEvidenceProbe,
  evidenceFailureDiagnostic,
  evidencePlanSummary,
} from '../../scripts/evidence-storage-rehearsal.mjs';
import { taxonomyTarget } from '../../scripts/subject-taxonomy.mjs';
import { loadProductMigrations } from '../../scripts/product-migrations.mjs';
const registry = await loadProductMigrations();

function database(options = {}) {
  const calls = [];
  return {
    calls,
    async query(sql, values) {
      calls.push({ sql, values });
      if (sql.includes('current_database()'))
        return {
          rows: [{ database: 'neondb', role: options.role ?? 'neondb_owner' }],
        };
      if (sql.startsWith('SELECT version,checksum'))
        return {
          rows: registry
            .slice(0, options.ledger ?? 6)
            .map(({ version, checksum }) => ({
              version,
              checksum: options.badChecksum ? '0'.repeat(64) : checksum,
            })),
        };
      if (sql.includes('AS safe_baseline'))
        return { rows: [{ safe_baseline: !options.unsafe }] };
      if (sql.includes('AS reader_exists'))
        return { rows: [{ reader_exists: !!options.readerExists }] };
      if (
        (sql === registry[6].sql && options.ddlFail) ||
        (sql === registry[7].sql && options.policyFail)
      )
        throw Error('private driver detail');
      if (sql.startsWith('ROLLBACK') && options.rollbackFail)
        throw Error('rollback transport failure');
      return { rows: [] };
    },
  };
}

test('evidence probe rolls back DDL and fixtures even on success; records no committed ledger', async () => {
  const db = database();
  let verified = false;
  await probeEvidenceStorage(db, async () => {
    verified = true;
  });
  assert.equal(verified, true);
  assert.equal(db.calls.at(-1).sql, 'ROLLBACK');
  assert.equal(db.calls.filter((c) => c.sql === registry[6].sql).length, 1);
  assert.ok(
    !db.calls.some((c) =>
      /^(COMMIT|INSERT INTO polymatik.schema_migrations)/.test(c.sql),
    ),
  );
  assert.ok(db.calls.some((c) => c.sql.includes('pg_advisory_xact_lock')));
  assert.ok(db.calls.some((c) => c.sql.includes('lock_timeout')));
});

test('unsafe identity, checksum, baseline and unexpected reader abort before DDL', async () => {
  for (const options of [
    { role: 'polymatik_app' },
    { ledger: 5 },
    { badChecksum: true },
    { unsafe: true },
    { readerExists: true },
  ]) {
    const db = database(options);
    await assert.rejects(probeEvidenceStorage(db, async () => {}));
    assert.equal(db.calls.at(-1).sql, 'ROLLBACK');
    assert.ok(!db.calls.some((c) => c.sql === registry[6].sql));
  }
});

test('DDL/verification failures roll back; failed rollback cannot become accepted evidence', async () => {
  for (const mode of ['ddl', 'policy', 'verify', 'rollback']) {
    const db = database({
      ddlFail: mode === 'ddl',
      policyFail: mode === 'policy',
      rollbackFail: mode === 'rollback',
    });
    await assert.rejects(
      probeEvidenceStorage(db, async () => {
        if (mode === 'verify') throw Error('fixture denial');
      }),
    );
    assert.ok(db.calls.some((c) => c.sql === 'ROLLBACK'));
    assert.ok(!db.calls.some((c) => c.sql === 'COMMIT'));
  }
  const db = database({ ledger: 8 });
  await probeEvidenceStorage(db, async () => {});
  assert.ok(
    !db.calls.some(
      (c) => c.sql === registry[6].sql || c.sql === registry[7].sql,
    ),
  );
});

function environment(options = {}) {
  const parent = {
    id: taxonomyTarget.parentId,
    name: 'dev-auth-working',
    default: false,
  };
  const child = {
    id: taxonomyTarget.branchId,
    name: taxonomyTarget.branchName,
    parent_id: parent.id,
    default: false,
    init_source: 'parent-data',
  };
  const clients = [],
    commands = [];
  let probes = 0,
    reads = 0;
  return {
    clients,
    commands,
    get probes() {
      return probes;
    },
    deps: {
      async neon(args) {
        commands.push(args);
        if (args[0] === 'branches')
          return JSON.stringify([
            parent,
            { ...child, ...(options.badBranch ? { default: true } : {}) },
          ]);
        const id = args[args.indexOf('--branch') + 1];
        const endpoint =
          id === parent.id
            ? taxonomyTarget.parentEndpointId
            : taxonomyTarget.endpointId;
        if (args[0] === 'postgres')
          return JSON.stringify([
            {
              id: endpoint,
              host:
                (options.badEndpoint ? 'ep-wrong' : endpoint) +
                '.c-2.eu-west-2.aws.neon.tech',
              project_id: taxonomyTarget.projectId,
              branch_id: id,
              type: 'read_write',
            },
          ]);
        const ep =
          args[1] === parent.id
            ? taxonomyTarget.parentEndpointId
            : taxonomyTarget.endpointId;
        return (
          'postgresql://neondb_owner:synthetic-secret@' +
          (options.badConnection ? 'ep-wrong' : ep) +
          '.c-2.eu-west-2.aws.neon.tech/neondb?sslmode=verify-full'
        );
      },
      async connect(uri) {
        const c = {
          uri,
          ended: false,
          async end() {
            c.ended = true;
            if (options.closeFail) throw Error('private cleanup detail');
          },
        };
        clients.push(c);
        return c;
      },
      async inspect() {
        reads++;
        return {
          fingerprint: options.changed && reads > 2 ? 'changed' : 'same',
          ledger: registry
            .slice(0, 6)
            .map(({ version, checksum }) => ({ version, checksum })),
        };
      },
      async probe(c) {
        assert.ok(c.uri.includes(taxonomyTarget.endpointId));
        probes++;
        if (options.probeFail) throw Error('synthetic-secret');
      },
    },
  };
}

test('fixed-child rehearsal verifies endpoints before credentials and never probes the parent', async () => {
  const e = environment();
  const result = await rehearseEvidenceStorage(e.deps);
  assert.equal(e.probes, 1);
  assert.equal(result.migration_committed, false);
  assert.equal(result.fixtures_rolled_back, true);
  assert.equal(result.source_unchanged, true);
  assert.equal(result.branch_id, taxonomyTarget.branchId);
  assert.ok(e.clients.every((c) => c.ended));
  assert.ok(
    e.commands.findIndex((a) => a[0] === 'connection-string') >
      e.commands.findIndex((a) => a[0] === 'postgres'),
  );
  assert.ok(
    !e.commands.some(
      (a) =>
        a.includes('create') || a.includes('delete') || a.includes('reset'),
    ),
  );
});

test('pre-SQL Python connection failures keep their phase, trust category and not-started state', async () => {
  const e = environment();
  e.deps.probe = async () => {
    throw Object.assign(Error('EVIDENCE_EDITOR_CONNECTION_FAILED'), {
      connectionReason: 'ROOT_CERTIFICATE_MISSING',
      evidenceRollback: 'not_started',
      private: 'secret-dsn',
    });
  };
  await assert.rejects(rehearseEvidenceStorage(e.deps), (error) => {
    const d = evidenceFailureDiagnostic(error);
    assert.equal(d.phase, 'rollback-only-sql');
    assert.equal(d.rollback, 'not_started');
    assert.equal(d.preservation, 'confirmed');
    assert.equal(d.connection_reason, 'ROOT_CERTIFICATE_MISSING');
    assert.ok(!JSON.stringify(d).includes('secret'));
    return true;
  });
});

test('wrong branch/endpoint/connection, preservation drift and SQL failure fail closed', async () => {
  for (const options of [
    { badBranch: true },
    { badEndpoint: true },
    { badConnection: true },
    { changed: true },
    { probeFail: true },
  ]) {
    const e = environment(options);
    await assert.rejects(rehearseEvidenceStorage(e.deps));
    assert.ok(e.clients.every((c) => c.ended));
    if (options.badBranch || options.badEndpoint || options.badConnection)
      assert.equal(e.probes, 0);
  }
});

test('plan is file-only, stable and cannot request apply or arbitrary targets', async () => {
  assert.deepEqual(await evidenceStoragePlan(), await evidenceStoragePlan());
  const cli = fileURLToPath(
    new URL('../../scripts/evidence-storage-rehearsal.mjs', import.meta.url),
  );
  const run = (...args) =>
    spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });
  const result = run('--plan');
  assert.equal(result.status, 0, result.stderr);
  const plan = JSON.parse(result.stdout);
  assert.equal(plan.changes_applied, false);
  assert.equal(plan.migration_committed, false);
  assert.equal(plan.target.branchId, taxonomyTarget.branchId);
  for (const args of [
    [],
    ['--apply-development'],
    ['--rehearse', '--branch', 'production'],
    ['--apply'],
  ])
    assert.notEqual(run(...args).status, 0);
});

test('SQL fixture batch cannot commit or manage the caller transaction', async () => {
  const sql = await loadEvidenceProbe();
  assert.match(sql, /SET LOCAL ROLE polymatik_evidence_reader/);
  assert.match(sql, /EXPLAIN \(FORMAT JSON\)/);
  assert.match(sql, /Ninth active source accepted/);
  assert.match(sql, /Private table readable/);
  assert.match(sql, /Withdrawal reactivation accepted/);
  assert.doesNotMatch(
    sql.replace(/--[^\n]*/g, ''),
    /\b(?:COMMIT|ROLLBACK)\s*;/i,
  );
});

test('fixture DO blocks retain paired dollar delimiters', async () => {
  const sql = await loadEvidenceProbe();
  assert.doesNotMatch(sql, /^DO \$(?!\$)/m);
  assert.equal(
    (sql.match(/^DO \$\$/gm) ?? []).length,
    (sql.match(/^END \$\$;/gm) ?? []).length,
  );
});

test('failure diagnostics retain only fixed phase, SQLSTATE, numeric location and rollback state', () => {
  const result = evidenceFailureDiagnostic(
    Object.assign(Error('postgresql://secret@host/private row'), {
      code: '42601',
      position: '12',
      detail: 'private row',
      where: 'secret function',
      evidencePhase: 'fixture-product-role',
      evidenceRollback: 'confirmed',
      evidencePreservation: 'confirmed',
    }),
  );
  assert.deepEqual(result, {
    code: 'EVIDENCE_REHEARSAL_FAILED',
    phase: 'fixture-product-role',
    sqlstate: '42601',
    position: 12,
    rollback: 'confirmed',
    preservation: 'confirmed',
  });
  assert.doesNotMatch(JSON.stringify(result), /secret|private|postgresql/);
  assert.equal(
    evidenceFailureDiagnostic(
      Object.assign(Error('GIN index not usable'), { code: 'P0001' }),
    ).code,
    'EVIDENCE_GIN_UNUSABLE',
  );
  const unsafe = evidenceFailureDiagnostic({
    code: 'secret',
    message: 'secret',
    position: 'secret',
    evidencePhase: 'secret',
    evidenceRollback: 'secret',
  });
  assert.equal(unsafe.phase, 'unknown');
  assert.equal(unsafe.sqlstate, null);
  assert.equal(unsafe.position, null);
  assert.equal(unsafe.rollback, 'unconfirmed');
  assert.equal(
    evidenceFailureDiagnostic(
      Object.assign(Error('EVIDENCE_OWNER_IDENTITY'), {
        code: 'ERR_ASSERTION',
      }),
    ).code,
    'EVIDENCE_OWNER_IDENTITY',
  );
});

test('SQL failure exposes exact fixed phase and confirms rollback without masking original SQLSTATE', async () => {
  for (const rollbackFail of [false, true]) {
    const db = database({ rollbackFail });
    let failure;
    try {
      await probeEvidenceStorage(db, async (_client, step) => {
        step('fixture-product-role');
        throw Object.assign(Error('sensitive SQL'), {
          code: '42601',
          position: '9',
        });
      });
    } catch (error) {
      failure = error;
    }
    const result = evidenceFailureDiagnostic(failure);
    assert.equal(result.phase, 'fixture-product-role');
    assert.equal(result.sqlstate, '42601');
    assert.equal(result.rollback, rollbackFail ? 'unconfirmed' : 'confirmed');
    assert.doesNotMatch(JSON.stringify(result), /sensitive/);
  }
});

test('failed SQL still checks parent/child preservation before returning its failure', async () => {
  const e = environment({ probeFail: true });
  let snapshots = 0;
  const inspect = e.deps.inspect;
  e.deps.inspect = async (...args) => {
    snapshots++;
    return inspect(...args);
  };
  let failure;
  try {
    await rehearseEvidenceStorage(e.deps);
  } catch (error) {
    failure = error;
  }
  assert.equal(snapshots, 4);
  assert.equal(evidenceFailureDiagnostic(failure).preservation, 'confirmed');
  assert.ok(e.clients.every((c) => c.ended));
});

test('pre-SQL failure reports no transaction started; cleanup cannot mask the SQL failure', async () => {
  const early = environment({ badBranch: true });
  let error;
  try {
    await rehearseEvidenceStorage(early.deps);
  } catch (e) {
    error = e;
  }
  assert.equal(evidenceFailureDiagnostic(error).rollback, 'not_started');
  assert.equal(evidenceFailureDiagnostic(error).preservation, 'not_checked');
  const late = environment({ closeFail: true });
  late.deps.probe = async () => {
    throw Object.assign(Error('private statement'), {
      code: '42601',
      evidencePhase: 'fixture-product-role',
      evidenceRollback: 'confirmed',
    });
  };
  try {
    await rehearseEvidenceStorage(late.deps);
  } catch (e) {
    error = e;
  }
  const result = evidenceFailureDiagnostic(error);
  assert.equal(result.sqlstate, '42601');
  assert.equal(result.phase, 'fixture-product-role');
  assert.equal(result.cleanup, 'unconfirmed');
  assert.ok(late.clients.every((c) => c.ended));
  assert.doesNotMatch(JSON.stringify(result), /private/);
});

test('query policy follows base DDL in the same rollback transaction and plan binds both checksums', async () => {
  const db = database();
  await probeEvidenceStorage(db, async () => {});
  const base = db.calls.findIndex((c) => c.sql === registry[6].sql),
    policy = db.calls.findIndex((c) => c.sql === registry[7].sql);
  assert.ok(base > 0 && policy > base);
  assert.equal(db.calls.at(-1).sql, 'ROLLBACK');
  const existing = database({ ledger: 7 });
  await probeEvidenceStorage(existing, async () => {});
  assert.ok(!existing.calls.some((c) => c.sql === registry[6].sql));
  assert.ok(existing.calls.some((c) => c.sql === registry[7].sql));
  assert.deepEqual(
    (await evidenceStoragePlan()).migrations.map((m) => m.version),
    ['0007', '0008'],
  );
});

test('planner diagnostics expose only fixed booleans and counts, never names or filters', () => {
  const raw = [
    { rows: [{ operator_leakproof: false, secret: 'private row' }] },
    {
      rows: [
        {
          'QUERY PLAN': [
            {
              Plan: {
                'Node Type': 'Bitmap Heap Scan',
                'Relation Name': 'secret',
                Filter: 'private query',
                Plans: [
                  {
                    'Node Type': 'Bitmap Index Scan',
                    'Index Name': 'evidence_passage_search',
                  },
                  {
                    'Node Type': 'Seq Scan',
                    'Relation Name': 'private other table',
                  },
                ],
              },
            },
          ],
        },
      ],
    },
  ];
  assert.deepEqual(evidencePlanSummary(raw), {
    gin_used: true,
    fts_leakproof: false,
    plan_nodes: 3,
    sequential_scans: 1,
  });
  assert.doesNotMatch(
    JSON.stringify(evidencePlanSummary(raw)),
    /private|secret|query|table|Filter/,
  );
  assert.throws(() =>
    evidencePlanSummary({ rows: [{ 'QUERY PLAN': 'private string' }] }),
  );
});
