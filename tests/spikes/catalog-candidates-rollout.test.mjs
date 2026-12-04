import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import {
  readCandidateRolloutPlan,
  applyCandidateRollout,
  rolloutFailure,
  candidateRolloutTarget,
  runCandidateRollout,
  verifyCandidatePublicApi,
} from '../../scripts/catalog-candidates-rollout.mjs';

const plan = await readCandidateRolloutPlan();
const digest = (v) =>
  createHash('sha256').update(JSON.stringify(v)).digest('hex');

function fixture(options = {}) {
  const state = {
    ledger: plan.registry
      .slice(0, 6)
      .map(({ version, checksum }) => ({ version, checksum })),
    content: plan.prior.content.map((r) => ({
      ...r,
      visibility: plan.prior.held.includes(r.id) ? 'hidden' : 'public',
      quality_status: plan.prior.held.includes(r.id) ? 'draft' : 'reviewed',
      cover_version: plan.prior.held.includes(r.id) ? null : 1,
    })),
    aliases: plan.prior.aliases.map((a) => ({
      alias_id: a.old_run_id,
      content_id: a.canonical_id,
      reason: a.reason,
    })),
    editorial: [],
    private: 0,
  };
  const calls = [];
  let saved;
  const client = {
    async query(sql, values = []) {
      calls.push(sql);
      if (sql.startsWith('BEGIN')) saved = structuredClone(state);
      if (sql === 'ROLLBACK' && saved) Object.assign(state, saved);
      if (sql === 'COMMIT' && options.commitLost)
        throw Error('private driver URL');
      if (sql.includes('candidate:identity'))
        return {
          rows: [
            {
              database: 'neondb',
              role: options.wrongRole ? 'polymatik_app' : 'neondb_owner',
            },
          ],
        };
      if (sql.includes('FROM polymatik.schema_migrations ORDER'))
        return { rows: structuredClone(state.ledger) };
      if (sql.includes('candidate:protected'))
        return { rows: [{ count: 1, digest: digest(state.private) }] };
      if (sql.includes('candidate:inventory'))
        return { rows: structuredClone(state.content) };
      if (sql.includes('candidate:aliases'))
        return { rows: structuredClone(state.aliases) };
      if (sql.includes('candidate:editorial'))
        return { rows: structuredClone(state.editorial) };
      if (sql.includes('candidate:evidence'))
        return {
          rows: [
            {
              safe: !options.unsafeEvidence,
              sources: 0,
              versions: 0,
              passages: 0,
            },
          ],
        };
      const migration = plan.registry.find((r) => r.sql === sql);
      if (migration) {
        if (options.failMigration === migration.version)
          throw Error('private migration detail');
        if (migration.version === '0009')
          state.content.forEach((r) => {
            r.coverless_approved = false;
          });
      }
      if (sql.startsWith('INSERT INTO polymatik.schema_migrations'))
        state.ledger.push({ version: values[0], checksum: values[1] });
      if (sql.startsWith('INSERT INTO polymatik.content_items')) {
        if (options.failInsert) throw Error('private SQL parameters');
        const [
          id,
          title,
          source,
          publisher,
          kind,
          topic,
          canonical_url,
          description,
          note,
          sort_order,
        ] = values;
        state.content.push({
          id,
          title,
          source,
          publisher,
          kind,
          topic,
          canonical_url,
          description,
          note,
          sort_order,
          secondary_subjects: [],
          visibility: 'hidden',
          quality_status: 'draft',
          license_status: 'link_metadata_only',
          cover_version: null,
          coverless_approved: false,
        });
      }
      if (sql.startsWith('INSERT INTO polymatik.catalog_editorial'))
        state.editorial.push({
          content_id: values[0],
          observed_format: values[1],
          rights_status: 'needs_recheck',
          source_review_note: values[2],
        });
      if (sql.startsWith('INSERT INTO polymatik.resource_aliases'))
        state.aliases.push({
          alias_id: values[0],
          content_id: values[1],
          reason: values[2],
        });
      if (sql.startsWith('UPDATE polymatik.content_items')) {
        for (const r of state.content)
          if (values[0].includes(r.id))
            Object.assign(r, {
              visibility: 'public',
              quality_status: 'reviewed',
              coverless_approved: true,
            });
        if (options.corruptPrivate) state.private++;
      }
      return { rows: [] };
    },
  };
  return { client, state, calls };
}

test('rollout is pinned to the reviewed package/migrations and fixed nonproduction targets', async () => {
  assert.equal(plan.candidate.new_entries.length, 95);
  assert.equal(plan.candidate.expected_public_count, 149);
  assert.equal(candidateRolloutTarget('--apply-child'), 'rehearsal');
  assert.equal(candidateRolloutTarget('--apply-development'), 'development');
  for (const action of [
    'production',
    '--apply',
    '--apply-production',
    undefined,
  ])
    assert.throws(() => candidateRolloutTarget(action));
  for (const kind of ['package', 'sql']) {
    const changed = structuredClone(plan);
    if (kind === 'package') changed.candidate.package_sha256 = '0'.repeat(64);
    else changed.registry[6].sql += '\n-- changed';
    const f = fixture();
    await assert.rejects(applyCandidateRollout(f.client, changed));
    assert.equal(f.calls.length, 0, 'input drift cannot start SQL');
  }
});

test('rollout rejects wrong identity, missing, out-of-order and changed history before DDL', async () => {
  for (const kind of ['identity', 'missing', 'order', 'checksum']) {
    const f = fixture({ wrongRole: kind === 'identity' });
    if (kind === 'missing') f.state.ledger.pop();
    if (kind === 'order') f.state.ledger[1].version = '0003';
    if (kind === 'checksum') f.state.ledger[0].checksum = '0'.repeat(64);
    await assert.rejects(applyCandidateRollout(f.client, plan));
    assert.equal(f.calls.at(-1), 'ROLLBACK');
    assert.ok(!f.calls.some((sql) => plan.registry.some((r) => r.sql === sql)));
    assert.ok(!f.calls.includes('COMMIT'));
  }
});

test('ordered rollout commits all three migrations and catalog atomically; exact retry only verifies', async () => {
  const f = fixture();
  const first = await applyCandidateRollout(f.client, plan);
  assert.equal(first.commit_state, 'committed');
  assert.equal(first.inserted, 95);
  assert.deepEqual(
    f.state.ledger.map((r) => r.version),
    plan.registry.map((r) => r.version),
  );
  assert.deepEqual(
    f.calls.filter((sql) => plan.registry.some((r) => r.sql === sql)),
    plan.registry.slice(6).map((r) => r.sql),
  );
  assert.equal(
    f.state.content.filter((r) => r.visibility === 'public').length,
    149,
  );
  assert.ok(
    plan.prior.held.every(
      (id) => f.state.content.find((r) => r.id === id)?.visibility === 'hidden',
    ),
  );
  const before = structuredClone(f.state);
  f.calls.length = 0;
  const second = await applyCandidateRollout(f.client, plan);
  assert.equal(second.inserted, 0);
  assert.deepEqual(f.state, before);
  assert.ok(
    !f.calls.some((sql) => /^(CREATE|ALTER|INSERT|UPDATE|DELETE)/.test(sql)),
  );
});

test('migration, insert, unsafe evidence and preservation failures cannot commit partial state', async () => {
  for (const options of [
    { failMigration: '0008' },
    { failInsert: true },
    { unsafeEvidence: true },
    { corruptPrivate: true },
  ]) {
    const f = fixture(options);
    const before = structuredClone(f.state);
    await assert.rejects(applyCandidateRollout(f.client, plan));
    assert.deepEqual(f.state, before);
    assert.equal(f.calls.at(-1), 'ROLLBACK');
    assert.ok(!f.calls.includes('COMMIT'));
  }
});

test('exact retry rejects changed candidate metadata, aliases and publication rather than overwriting', async () => {
  for (const kind of ['metadata', 'alias', 'publication']) {
    const f = fixture();
    await applyCandidateRollout(f.client, plan);
    if (kind === 'metadata') f.state.content.at(-1).title += ' drift';
    if (kind === 'alias') f.state.aliases.at(-1).content_id = 'atoms';
    if (kind === 'publication') f.state.content.at(-1).visibility = 'hidden';
    const before = structuredClone(f.state);
    f.calls.length = 0;
    await assert.rejects(applyCandidateRollout(f.client, plan));
    assert.deepEqual(f.state, before);
    assert.ok(!f.calls.includes('COMMIT'));
    assert.ok(!f.calls.some((sql) => /^(INSERT|UPDATE|DELETE)/.test(sql)));
  }
});

test('lost commit acknowledgement is unknown, never reported as a confirmed rollback', async () => {
  const f = fixture({ commitLost: true });
  await assert.rejects(applyCandidateRollout(f.client, plan), (error) => {
    assert.equal(error.commitState, 'unknown');
    const safe = rolloutFailure(error, 'commit', 'not_committed');
    assert.equal(safe.commit_state, 'unknown');
    assert.doesNotMatch(JSON.stringify(safe), /private|driver|URL/);
    return true;
  });
});

test('CLI plan is file-only and arbitrary targets/extra arguments are rejected', async () => {
  const exec = promisify(execFile);
  const root = new URL('../../', import.meta.url);
  const result = await exec(
    process.execPath,
    ['scripts/catalog-candidates-rollout.mjs', '--plan'],
    { cwd: root, windowsHide: true },
  );
  const receipt = JSON.parse(result.stdout);
  assert.equal(receipt.database_inspected, false);
  assert.equal(receipt.expected_public, 149);
  await assert.rejects(
    exec(
      process.execPath,
      ['scripts/catalog-candidates-rollout.mjs', '--apply-production'],
      { cwd: root, windowsHide: true },
    ),
  );
});

test('development cannot resolve or connect its parent until the child has an accepted ordered ledger', async () => {
  const f = fixture();
  const resolved = [];
  let closed = 0;
  await assert.rejects(
    runCandidateRollout('development', {
      resolve: async (target) => {
        resolved.push(target);
        return { neondb_owner: 'owner', polymatik_app: 'app' };
      },
      connect: async () => ({
        ...f.client,
        end: async () => {
          closed++;
        },
      }),
    }),
    (error) => {
      assert.equal(
        error.rolloutDiagnostic.code,
        'CANDIDATE_ROLLOUT_CHILD_REQUIRED',
      );
      assert.equal(error.rolloutDiagnostic.commit_state, 'not_committed');
      return true;
    },
  );
  assert.deepEqual(resolved, ['rehearsal']);
  assert.equal(closed, 2);
  assert.ok(
    !f.calls.some((sql) =>
      /^(CREATE|ALTER|INSERT|UPDATE|DELETE|COMMIT)/.test(sql),
    ),
  );
});

test('postcommit verification failure retains committed state and closes both connections', async () => {
  const f = fixture();
  let roles = 0,
    closed = 0;
  const app = {
    query: async () => {
      if (++roles > 1) throw Error('private verification detail');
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
    end: async () => {
      closed++;
    },
  };
  await assert.rejects(
    runCandidateRollout('rehearsal', {
      resolve: async () => ({ neondb_owner: 'owner', polymatik_app: 'app' }),
      connect: async (key) =>
        key === 'owner'
          ? {
              ...f.client,
              end: async () => {
                closed++;
              },
            }
          : app,
    }),
    (error) => {
      assert.equal(error.rolloutDiagnostic.commit_state, 'committed');
      assert.equal(error.rolloutDiagnostic.phase, 'postcommit');
      assert.doesNotMatch(JSON.stringify(error.rolloutDiagnostic), /private/);
      return true;
    },
  );
  assert.equal(f.state.content.length, 155);
  assert.equal(closed, 2);
});

test('postcommit catalog proof uses actual API/client validation for 149 entries, filters, aliases and denied evidence', async () => {
  const f = fixture();
  await applyCandidateRollout(f.client, plan);
  let aborted = false,
    denied = 0,
    pages = 0;
  const publicEntry = (row) => {
    const record = plan.prior.records.find((r) => r.resource.id === row.id);
    return {
      id: row.id,
      title: row.title,
      source: row.source,
      publisher: row.publisher,
      kind: row.kind,
      topic: row.topic,
      url: row.canonical_url,
      description: row.description,
      note: row.note,
      secondary_subjects: row.secondary_subjects,
      cover: record
        ? {
            key: record.cover.storage_key,
            version: 1,
            alt: record.cover.alt,
            width: 1200,
            height: 800,
            media_type: 'image/webp',
          }
        : null,
    };
  };
  const app = {
    async query(sql, values = []) {
      if (sql.startsWith('ROLLBACK TO')) {
        aborted = false;
        return { rows: [] };
      }
      assert.equal(
        aborted,
        false,
        'expected privilege errors must be recovered using savepoints',
      );
      if (sql.includes('FROM pg_roles WHERE rolname = current_user'))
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
      if (/^SELECT 1 FROM polymatik.evidence_/.test(sql)) {
        aborted = true;
        denied++;
        throw Object.assign(Error('denied'), { code: '42501' });
      }
      const visible = f.state.content
        .filter(
          (r) => r.visibility === 'public' && r.quality_status === 'reviewed',
        )
        .sort(
          (a, b) => a.sort_order - b.sort_order || a.id.localeCompare(b.id),
        );
      if (sql.includes('LEFT JOIN polymatik.published_resource_covers')) {
        if (sql.includes('ORDER BY i.sort_order,i.id LIMIT')) {
          const [subject, kind, pattern, after, afterId, limit] = values;
          assert.ok(limit <= 11);
          const literal = pattern?.slice(1, -1).replace(/\\([\\%_])/g, '$1');
          pages++;
          return {
            rows: visible
              .filter(
                (r) =>
                  (!subject ||
                    r.topic === subject ||
                    r.secondary_subjects.includes(subject)) &&
                  (!kind || r.kind === kind) &&
                  (!literal ||
                    [r.title, r.source, r.publisher, r.description]
                      .join(' ')
                      .toLowerCase()
                      .includes(literal.toLowerCase())) &&
                  (after === null ||
                    r.sort_order > after ||
                    (r.sort_order === after && r.id > afterId)),
              )
              .slice(0, limit)
              .map((r) => ({ ...publicEntry(r), sort_order: r.sort_order })),
          };
        }
        const id =
          f.state.aliases.find((a) => a.alias_id === values[0])?.content_id ??
          values[0];
        return { rows: visible.filter((r) => r.id === id).map(publicEntry) };
      }
      if (sql.includes('AND id IN'))
        return {
          rows: visible
            .filter((r) => plan.prior.originalIds.includes(r.id))
            .map((r) => {
              return Object.fromEntries(
                Object.entries(publicEntry(r)).filter(
                  ([key]) => !['cover', 'secondary_subjects'].includes(key),
                ),
              );
            }),
        };
      return { rows: [] };
    },
  };
  assert.deepEqual(await verifyCandidatePublicApi(app, plan), {
    public_resources: 149,
    restricted_login_verified: true,
  });
  assert.equal(denied, 3);
  assert.ok(pages > 15);
});
