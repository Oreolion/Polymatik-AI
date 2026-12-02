// Separate rollback-only Python editor probe. No apply, import or deployment mode.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runNeon } from './catalog-rehearsal.mjs';
import { loadProductMigrations } from './product-migrations.mjs';
import {
  evidenceStoragePlan,
  evidenceFailureDiagnostic,
  rehearseEvidenceStorage,
} from './evidence-storage-rehearsal.mjs';

const receipt = {
  editor_verified: true,
  fixtures_rolled_back: true,
  migration_committed: false,
};

/** Child stderr may contain secrets: consume/bound it, never return or print it.
 * @param {string} connection
 * @param {typeof spawn} spawnProcess
 */
export async function pythonEditorProbe(connection, spawnProcess = spawn) {
  const migrations = (await loadProductMigrations())
    .filter((m) => m.version <= '0008')
    .map(({ version, checksum }) => ({ version, checksum }));
  const root = fileURLToPath(new URL('../', import.meta.url));
  const python = fileURLToPath(
    new URL(
      process.platform === 'win32'
        ? '../.venv/Scripts/python.exe'
        : '../.venv/bin/python',
      import.meta.url,
    ),
  );
  return new Promise((resolve, reject) => {
    const child = spawnProcess(
      python,
      ['-m', 'polymatik_agent.evidence_editor_probe'],
      {
        cwd: root,
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'pipe'],
      },
    );
    let output = '',
      stderr = '',
      stderrBytes = 0,
      failed = false;
    const fail = () => {
      failed = true;
      child.kill();
    };
    const timer = setTimeout(fail, 120000);
    child.stdout.on('data', (data) => {
      output += data.toString();
      if (Buffer.byteLength(output) > 4096) fail();
    });
    child.stderr.on('data', (data) => {
      stderrBytes += data.length;
      if (stderrBytes > 32768) fail();
      else stderr += data.toString();
    });
    child.stdin.on('error', () => {
      failed = true;
    });
    child.on('error', () => {
      clearTimeout(timer);
      reject(Error('EVIDENCE_EDITOR_PROCESS_FAILED'));
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      try {
        assert.ok(!failed && code === 0, 'EVIDENCE_EDITOR_PROBE_FAILED');
        assert.deepEqual(
          JSON.parse(output),
          receipt,
          'EVIDENCE_EDITOR_RECEIPT_INVALID',
        );
        resolve(receipt);
      } catch {
        let code = 'EVIDENCE_EDITOR_PROBE_FAILED';
        let connectionReason, evidenceRollback;
        if (!failed) {
          try {
            const diagnostic = JSON.parse(stderr);
            if (
              Object.keys(diagnostic).every((key) =>
                ['code', 'connection_reason', 'rollback'].includes(key),
              ) &&
              /^EVIDENCE_EDITOR_(INPUT|VALIDATION|CONNECTION|SCHEMA|STAGE|ACTIVATE|REPLACE|WITHDRAW|PRESERVATION)_FAILED$/.test(
                diagnostic.code,
              )
            ) {
              code = diagnostic.code;
              if (
                code === 'EVIDENCE_EDITOR_CONNECTION_FAILED' &&
                [
                  'ROOT_CERTIFICATE_MISSING',
                  'CERTIFICATE_VERIFY_FAILED',
                  'AUTHENTICATION_FAILED',
                  'DNS_FAILED',
                  'TIMEOUT',
                  'CONNECTION_REFUSED',
                  'CONNECTION_UNAVAILABLE',
                ].includes(diagnostic.connection_reason)
              ) {
                connectionReason = diagnostic.connection_reason;
                if (diagnostic.rollback === 'not_started')
                  evidenceRollback = 'not_started';
              }
            }
          } catch {
            /* Unstructured driver output is never exposed. */
          }
        }
        reject(
          Object.assign(Error(code), { connectionReason, evidenceRollback }),
        );
      }
    });
    // Sensitive payload travels only over the private pipe, not process argv/env.
    child.stdin.end(JSON.stringify({ connection, migrations }));
  });
}

export async function rehearseEvidenceEditor(deps) {
  let childConnection, editorReceipt;
  const result = await rehearseEvidenceStorage({
    ...deps,
    async connect(connection) {
      // Existing wrapper verifies both inventories before each validated URL.
      childConnection = connection;
      return deps.connect(connection);
    },
    async probe() {
      editorReceipt = await (deps.pythonProbe ?? pythonEditorProbe)(
        childConnection,
      );
      assert.deepEqual(
        editorReceipt,
        receipt,
        'EVIDENCE_EDITOR_RECEIPT_INVALID',
      );
    },
  });
  assert.deepEqual(editorReceipt, receipt, 'EVIDENCE_EDITOR_RECEIPT_INVALID');
  // The storage wrapper supplies preservation checks, not editor GIN/login proof.
  return {
    branch_id: result.branch_id,
    migrations: ['0007', '0008'],
    editor_verified: true,
    migration_committed: false,
    fixtures_rolled_back: true,
    source_unchanged: result.source_unchanged,
    private_data_preserved: result.private_data_preserved,
    shared_development_changed: false,
    reader_login_tested: false,
    real_corpus_imported: false,
  };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    const [action, ...extra] = process.argv.slice(2);
    assert.ok(
      !extra.length && ['--plan', '--rehearse'].includes(action),
      'EVIDENCE_EDITOR_USAGE',
    );
    if (action === '--plan') {
      console.log(
        JSON.stringify(
          {
            ...(await evidenceStoragePlan()),
            operation: 'python-editor-synthetic-rollback',
            real_source_import: false,
          },
          null,
          2,
        ),
      );
    } else {
      const { Client } = createRequire(
        new URL('../apps/api/package.json', import.meta.url),
      )('pg');
      console.log(
        JSON.stringify(
          await rehearseEvidenceEditor({
            neon: runNeon,
            report: console.log,
            async connect(connectionString) {
              const c = new Client({
                connectionString,
                connectionTimeoutMillis: 15000,
                query_timeout: 20000,
              });
              try {
                await c.connect();
                return c;
              } catch (error) {
                await c.end().catch(() => {});
                throw error;
              }
            },
          }),
        ),
      );
    }
  } catch (error) {
    console.error(
      JSON.stringify({
        event: 'evidence_editor_failure',
        ...evidenceFailureDiagnostic(error),
      }),
    );
    console.error(
      'Evidence editor rehearsal failed. No apply mode; no credentials, SQL or rows printed. See docs/57.',
    );
    process.exitCode = 1;
  }
}
