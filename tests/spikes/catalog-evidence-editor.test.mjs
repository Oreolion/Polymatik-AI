import assert from 'node:assert/strict';
import test from 'node:test';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import {
  pythonEditorProbe,
  rehearseEvidenceEditor,
} from '../../scripts/evidence-editor-rehearsal.mjs';
import { loadProductMigrations } from '../../scripts/product-migrations.mjs';
import { taxonomyTarget } from '../../scripts/subject-taxonomy.mjs';

const expected = {
  editor_verified: true,
  fixtures_rolled_back: true,
  migration_committed: false,
};

function processDouble(mode) {
  const c = new EventEmitter();
  c.stdin = new PassThrough();
  c.stdout = new PassThrough();
  c.stderr = new PassThrough();
  c.kill = () => {
    queueMicrotask(() => c.emit('close', 1));
    return true;
  };
  let payload = '';
  c.stdin.on('data', (data) => {
    payload += data.toString();
  });
  c.stdin.on('finish', () => {
    assert.equal(JSON.parse(payload).connection, 'synthetic-secret');
    queueMicrotask(() => {
      c.stderr.write(
        mode === 'tls'
          ? JSON.stringify({
              code: 'EVIDENCE_EDITOR_CONNECTION_FAILED',
              connection_reason: 'ROOT_CERTIFICATE_MISSING',
              rollback: 'not_started',
            })
          : 'synthetic-secret raw private SQL',
      );
      c.stdout.write(
        mode === 'success'
          ? JSON.stringify(expected)
          : mode === 'extra'
            ? JSON.stringify({ ...expected, private: 'synthetic-secret' })
            : 'synthetic-secret',
      );
      c.emit('close', mode === 'failure' || mode === 'tls' ? 1 : 0);
    });
  });
  return c;
}

test('editor subprocess uses private stdin; only an exact bounded receipt can succeed', async () => {
  for (const mode of ['success', 'failure', 'extra', 'malformed']) {
    const promise = pythonEditorProbe(
      'synthetic-secret',
      (file, args, options) => {
        assert.ok(
          !JSON.stringify({ file, args, options }).includes('synthetic-secret'),
        );
        assert.deepEqual(args, ['-m', 'polymatik_agent.evidence_editor_probe']);
        assert.equal(options.windowsHide, true);
        return processDouble(mode);
      },
    );
    if (mode === 'success') assert.deepEqual(await promise, expected);
    else
      await assert.rejects(promise, (error) => {
        assert.equal(error.message, 'EVIDENCE_EDITOR_PROBE_FAILED');
        return true;
      });
  }
});

test('connection diagnostics preserve only a fixed reason and pre-transaction state', async () => {
  await assert.rejects(
    pythonEditorProbe('synthetic-secret', () => processDouble('tls')),
    (error) => {
      assert.equal(error.message, 'EVIDENCE_EDITOR_CONNECTION_FAILED');
      assert.equal(error.connectionReason, 'ROOT_CERTIFICATE_MISSING');
      assert.equal(error.evidenceRollback, 'not_started');
      assert.ok(!JSON.stringify(error).includes('synthetic-secret'));
      return true;
    },
  );
});

test('editor subprocess never exposes raw failures and bounds output before accepting a receipt', async () => {
  for (const mode of ['fixed-phase', 'oversized', 'start-failure']) {
    const promise = pythonEditorProbe('private-dsn', (file, args, options) => {
      assert.ok(
        !JSON.stringify({ file, args, options }).includes('private-dsn'),
      );
      const c = new EventEmitter();
      c.stdin = new PassThrough();
      c.stdout = new PassThrough();
      c.stderr = new PassThrough();
      c.kill = () => {
        queueMicrotask(() => c.emit('close', 1));
        return true;
      };
      c.stdin.resume();
      c.stdin.on('finish', () =>
        queueMicrotask(() => {
          if (mode === 'start-failure') c.emit('error', Error('private-dsn'));
          else if (mode === 'oversized') c.stdout.write('x'.repeat(4097));
          else {
            c.stderr.write(
              JSON.stringify({ code: 'EVIDENCE_EDITOR_ACTIVATE_FAILED' }),
            );
            c.emit('close', 1);
          }
        }),
      );
      return c;
    });
    await assert.rejects(promise, (error) => {
      assert.equal(
        error.message,
        mode === 'fixed-phase'
          ? 'EVIDENCE_EDITOR_ACTIVATE_FAILED'
          : mode === 'start-failure'
            ? 'EVIDENCE_EDITOR_PROCESS_FAILED'
            : 'EVIDENCE_EDITOR_PROBE_FAILED',
      );
      return true;
    });
  }
});

test('editor plan is file-only and rejects apply, arbitrary targets and extra flags', () => {
  const cli = fileURLToPath(
    new URL('../../scripts/evidence-editor-rehearsal.mjs', import.meta.url),
  );
  const run = (...args) =>
    spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });
  const result = run('--plan');
  assert.equal(result.status, 0, result.stderr);
  const plan = JSON.parse(result.stdout);
  assert.equal(plan.target.branchId, taxonomyTarget.branchId);
  assert.equal(plan.mode, 'rollback-only');
  assert.equal(plan.operation, 'python-editor-synthetic-rollback');
  assert.equal(plan.changes_applied, false);
  for (const args of [
    [],
    ['--apply'],
    ['--rehearse', '--branch', 'production'],
  ]) {
    const result = run(...args);
    assert.equal(result.status, 1);
    assert.ok(!result.stdout);
  }
});

test('editor inherits inventory/preservation guards and probes only the fixed child', async () => {
  const registry = await loadProductMigrations();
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
  for (const mode of ['success', 'drift', 'bad-child', 'bad-receipt']) {
    const clients = [];
    let reads = 0,
      probes = 0;
    const operation = rehearseEvidenceEditor({
      async neon(args) {
        if (args[0] === 'branches')
          return JSON.stringify([
            parent,
            { ...child, default: mode === 'bad-child' },
          ]);
        const branchId = args[args.indexOf('--branch') + 1];
        const endpoint =
          branchId === parent.id
            ? taxonomyTarget.parentEndpointId
            : taxonomyTarget.endpointId;
        if (args[0] === 'postgres')
          return JSON.stringify([
            {
              id: endpoint,
              branch_id: branchId,
              project_id: taxonomyTarget.projectId,
              type: 'read_write',
              host: endpoint + '.c-2.eu-west-2.aws.neon.tech',
            },
          ]);
        const id =
          args[1] === parent.id
            ? taxonomyTarget.parentEndpointId
            : taxonomyTarget.endpointId;
        return (
          'postgresql://neondb_owner:synthetic-secret@' +
          id +
          '.c-2.eu-west-2.aws.neon.tech/neondb?sslmode=verify-full'
        );
      },
      async connect(uri) {
        const c = {
          uri,
          closed: false,
          async end() {
            c.closed = true;
          },
        };
        clients.push(c);
        return c;
      },
      async inspect() {
        reads++;
        return {
          ledger: registry
            .slice(0, 6)
            .map(({ version, checksum }) => ({ version, checksum })),
          state: mode === 'drift' && reads > 2 ? 'changed' : 'same',
        };
      },
      async pythonProbe(uri) {
        probes++;
        assert.ok(uri.includes(taxonomyTarget.endpointId));
        return mode === 'bad-receipt'
          ? { ...expected, migration_committed: true }
          : expected;
      },
    });
    if (mode === 'success') {
      const r = await operation;
      assert.equal(r.editor_verified, true);
      assert.equal(r.reader_login_tested, false);
      assert.ok(!('gin_reader_verified' in r));
      assert.equal(probes, 1);
    } else {
      await assert.rejects(operation);
      if (mode === 'bad-child') assert.equal(probes, 0);
    }
    assert.ok(clients.every((c) => c.closed));
  }
});

test('editor is not mounted in web/API/runtime or automatic deployment entry points', async () => {
  for (const path of [
    'apps/api/src/index.ts',
    'services/agent/src/polymatik_agent/evidence_runtime.py',
    '.github/workflows/ci.yml',
  ]) {
    const text = await readFile(
      new URL('../../' + path, import.meta.url),
      'utf8',
    );
    assert.doesNotMatch(text, /evidence_editor|evidence-editor-rehearsal/);
  }
});
