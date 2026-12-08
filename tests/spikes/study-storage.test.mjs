import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import {
  studyStoragePlan,
  probeStudyStorage,
  rehearseStudyStorage,
} from '../../scripts/study-storage-rehearsal.mjs';
test('study rehearsal plan is file-only and rejects all apply/custom-target modes', async () => {
  const plan = await studyStoragePlan();
  assert.equal(plan.migration, '0010');
  assert.equal(plan.mode, 'rollback-only');
  assert.equal(plan.database_inspected, false);
  assert.match(plan.checksum, /^[a-f0-9]{64}$/);
  for (const args of [
    ['--apply-development'],
    ['--rehearse', '--branch', 'production'],
  ]) {
    const r = spawnSync(
      process.execPath,
      ['scripts/study-storage-rehearsal.mjs', ...args],
      { encoding: 'utf8' },
    );
    assert.equal(r.status, 1);
    assert.ok(!r.stdout.trim());
    assert.ok(!r.stderr.includes('postgresql://'));
  }
  const source = await readFile(
    new URL('../../scripts/study-storage-rehearsal.mjs', import.meta.url),
    'utf8',
  );
  assert.doesNotMatch(
    source.slice(
      source.indexOf('export async function probeStudyStorage'),
      source.indexOf('export async function rehearseStudyStorage'),
    ),
    /schema_migrations\([^)]*\) VALUES|query\('COMMIT'\)/,
  );
  assert.match(source, /SET LOCAL ROLE polymatik_app/);
});
test('new study DDL failure rolls back and reports only a finite SQLSTATE', async () => {
  /** @type {string[]} */ const sql = [];
  await assert.rejects(
    probeStudyStorage({
      async query(s) {
        sql.push(s);
        if (s.startsWith('SELECT current_database'))
          return { rows: [{ database: 'wrong', role: 'neondb_owner' }] };
        return { rows: [] };
      },
    }),
    (e) => e instanceof Error && Reflect.get(e, 'rollback') === 'confirmed',
  );
  assert.equal(sql.at(-1), 'ROLLBACK');
  assert.ok(!sql.includes('COMMIT'));
  assert.ok(!sql.some((s) => s.includes('CREATE TABLE')));
});
test('study rehearsal refuses a source/default branch before credentials, SQL or connection', async () => {
  let connects = 0;
  await assert.rejects(
    rehearseStudyStorage({
      neon: async () =>
        JSON.stringify([
          { id: 'br-muddy-bar-zayn69jl', name: 'production', default: true },
        ]),
      connect: async () => {
        connects++;
        throw Error('must not run');
      },
    }),
  );
  assert.equal(connects, 0);
});

test('study CLI failure keeps a finite actionable reason without credentials or raw provider errors', async () => {
  for (const [code, expected] of [
    ['NEON_CREDENTIAL_ACCESS', 'NEON_CREDENTIAL_ACCESS'],
    ['NEON_CLI_NOT_CACHED', 'NEON_CLI_NOT_CACHED'],
    ['NEON_CLI_TIMEOUT', 'NEON_CLI_TIMEOUT'],
    ['postgresql://owner:private-secret@example.test/neondb', null],
  ]) {
    let connected = false;
    await assert.rejects(
      rehearseStudyStorage({
        neon: async () => {
          throw Object.assign(new Error('private-secret'), { code });
        },
        connect: async () => {
          connected = true;
          throw Error('must not run');
        },
      }),
      (error) => {
        assert.equal(error.phase, 'branch-inventory');
        assert.equal(error.rollback, 'not_started');
        assert.equal(error.reason, expected);
        assert.ok(!JSON.stringify(error).includes('private-secret'));
        return true;
      },
    );
    assert.equal(connected, false);
  }
});
