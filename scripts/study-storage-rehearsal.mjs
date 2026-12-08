// Explicit fixed-child rollback probe. No apply/deploy/startup caller.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import {
  loadProductMigrations,
  planProductMigrations,
} from './product-migrations.mjs';
import { taxonomyTarget, inspectTaxonomyState } from './subject-taxonomy.mjs';
import {
  runNeon,
  branchConnection,
  validateRehearsalBranch,
} from './catalog-rehearsal.mjs';
import { postgresStudy, StudyError } from '../apps/api/src/study.ts';

const tables = [
  'users',
  'saved_items',
  'user_interests',
  'feed_batches',
  'feed_batch_items',
  'feed_dismissals',
  'evidence_sources',
  'evidence_versions',
  'evidence_passages',
];
const newTables = ['video_notes', 'video_queues', 'video_queue_items'];
const cliReasons = new Set([
  'NEON_CLI_UNAVAILABLE',
  'NEON_CLI_TIMEOUT',
  'NEON_CLI_NOT_CACHED',
  'NEON_CREDENTIAL_ACCESS',
  'NEON_NETWORK_FAILED',
  'NEON_LOGIN_REQUIRED',
  'NEON_CLI_FAILED',
  'NEON_OUTPUT_INVALID',
]);
export async function studyStoragePlan() {
  const m = (await loadProductMigrations()).at(-1);
  assert.equal(m.version, '0010');
  return {
    target: taxonomyTarget.branchId,
    source: taxonomyTarget.parentId,
    migration: m.version,
    checksum: m.checksum,
    mode: 'rollback-only',
    new_tables: newTables,
    grants: 'new tables only; temporary role membership rolls back',
    migration_committed: false,
    database_inspected: false,
  };
}
export async function inspectStudyBaseline(c) {
  const baseline = await inspectTaxonomyState(c);
  await c.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  try {
    await c.query("SET LOCAL statement_timeout='15s'");
    await c.query('SET LOCAL row_security=off');
    const records = {};
    for (const table of tables) {
      const row = (
        await c.query(
          `SELECT count(*)::integer AS count,encode(sha256(convert_to(coalesce(jsonb_agg(payload ORDER BY payload::text)::text,'[]'),'UTF8')),'hex') AS digest FROM (SELECT to_jsonb(t) AS payload FROM (SELECT * FROM polymatik.${table} LIMIT 1001) t) bounded`,
        )
      ).rows[0];
      assert.ok(
        row && row.count <= 1000 && /^[a-f0-9]{64}$/.test(row.digest),
        'STUDY_SNAPSHOT_BOUNDS',
      );
      records[table] = row;
    }
    const protections = (
      await c.query(
        "SELECT c.relname,c.relrowsecurity,c.relforcerowsecurity,c.relacl,(SELECT jsonb_agg(to_jsonb(p) ORDER BY p.polname) FROM pg_policy p WHERE p.polrelid=c.oid) AS policies FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='polymatik' AND c.relname=ANY($1) ORDER BY c.relname",
        [tables],
      )
    ).rows;
    const roles = (
      await c.query(
        "SELECT roleid,member,admin_option,inherit_option,set_option FROM pg_auth_members WHERE roleid IN (SELECT oid FROM pg_roles WHERE rolname IN ('polymatik_app','neondb_owner')) OR member IN (SELECT oid FROM pg_roles WHERE rolname IN ('polymatik_app','neondb_owner')) ORDER BY roleid,member",
      )
    ).rows;
    const absent = (
      await c.query(
        "SELECT count(*)::integer AS count FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='polymatik' AND c.relname=ANY($1)",
        [newTables],
      )
    ).rows[0];
    assert.equal(absent.count, 0, 'STUDY_ALREADY_PROVISIONED');
    await c.query('COMMIT');
    return { baseline, records, protections, roles };
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    throw e;
  }
}
export async function probeStudyStorage(c) {
  let problem,
    rollback = 'unconfirmed';
  try {
    await c.query('BEGIN');
    await c.query("SET LOCAL statement_timeout='15s'");
    await c.query("SET LOCAL lock_timeout='5s'");
    await c.query(
      "SELECT pg_advisory_xact_lock(hashtext('polymatik.catalog.migrations'))",
    );
    const who = (
      await c.query(
        'SELECT current_database() AS database,current_user AS role',
      )
    ).rows[0];
    assert.ok(
      who.database === 'neondb' && who.role === 'neondb_owner',
      'STUDY_IDENTITY',
    );
    const registry = await loadProductMigrations(),
      ledger = (
        await c.query(
          'SELECT version,checksum FROM polymatik.schema_migrations ORDER BY version',
        )
      ).rows;
    planProductMigrations(registry, ledger);
    assert.equal(ledger.length, 9, 'STUDY_ACCEPTED_0009_REQUIRED');
    assert.equal(registry[9].version, '0010');
    const role = (
      await c.query(
        "SELECT NOT (rolsuper OR rolbypassrls OR rolcreatedb OR rolcreaterole OR rolreplication) AND NOT EXISTS(SELECT 1 FROM pg_auth_members m WHERE m.member=r.oid) AS safe FROM pg_roles r WHERE rolname='polymatik_app'",
      )
    ).rows[0];
    assert.equal(role.safe, true, 'STUDY_ROLE_UNSAFE');
    await c.query(registry[9].sql);
    await c.query('GRANT polymatik_app TO neondb_owner');
    await c.query('SET LOCAL ROLE polymatik_app');
    const flags = (
      await c.query(
        "SELECT count(*)=3 AND bool_and(relrowsecurity AND relforcerowsecurity) AS safe FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='polymatik' AND c.relname=ANY($1)",
        [newTables],
      )
    ).rows[0];
    assert.equal(flags.safe, true, 'STUDY_RLS_REQUIRED');
    // Actual repository SQL inside savepoints; outer DDL/fixtures can never commit.
    const repo = postgresStudy(async () => ({
      query(sql, values) {
        return c.query(
          sql === 'BEGIN' || sql === 'BEGIN READ ONLY'
            ? 'SAVEPOINT study_operation'
            : sql === 'COMMIT'
              ? 'RELEASE SAVEPOINT study_operation'
              : sql === 'ROLLBACK'
                ? 'ROLLBACK TO SAVEPOINT study_operation'
                : sql,
          values,
        );
      },
      async end() {},
    }));
    const videos = (
      await c.query(
        "SELECT id FROM polymatik.content_items WHERE kind='Video' AND visibility='public' AND quality_status='reviewed' ORDER BY id LIMIT 2",
      )
    ).rows;
    assert.equal(videos.length, 2, 'STUDY_VIDEOS_REQUIRED');
    const alice = `study-alice-${crypto.randomUUID()}`,
      bob = `study-bob-${crypto.randomUUID()}`;
    const draft = {
      text: 'Synthetic study verification only.',
      seconds: 90,
      watched: true,
      practiced: false,
    };
    const saved = await repo.note(alice, videos[0].id, {
      expected_revision: null,
      note: draft,
    });
    assert.deepEqual(saved.note, draft);
    assert.deepEqual(await repo.note(bob, videos[0].id), {
      revision: null,
      note: null,
    });
    await assert.rejects(
      repo.note(alice, videos[0].id, { expected_revision: null, note: draft }),
      (e) => e instanceof StudyError && e.code === 'study_conflict',
    );
    const removed = await repo.note(alice, videos[0].id, {
      expected_revision: saved.revision,
      note: null,
    });
    assert.equal(removed.note, null);
    await assert.rejects(
      repo.note(alice, videos[0].id, {
        expected_revision: saved.revision,
        note: draft,
      }),
      (e) => e instanceof StudyError && e.code === 'study_conflict',
    );
    const restored = await repo.note(alice, videos[0].id, {
      expected_revision: removed.revision,
      note: draft,
    });
    assert.deepEqual(restored.note, draft);
    const q = await repo.queue(alice, {
      expected_revision: null,
      ids: videos.map((v) => v.id),
    });
    assert.deepEqual(
      q.ids,
      videos.map((v) => v.id),
    );
    assert.deepEqual(await repo.queue(bob), { revision: null, ids: [] });
    await repo.note(bob, videos[1].id, {
      expected_revision: null,
      note: { ...draft, text: 'Second synthetic user.' },
    });
    await repo.queue(bob, { expected_revision: null, ids: [] });
    const reordered = await repo.queue(alice, {
      expected_revision: q.revision,
      ids: [...q.ids].reverse(),
    });
    assert.deepEqual(reordered.ids, [...q.ids].reverse());
    await assert.rejects(
      repo.queue(alice, { expected_revision: q.revision, ids: [] }),
      (e) => e instanceof StudyError && e.code === 'study_conflict',
    );
    await c.query("SELECT set_config('polymatik.auth_subject',$1,true)", [bob]);
    assert.equal(
      (
        await c.query(
          'UPDATE polymatik.video_notes SET note_text=$1 WHERE content_id=$2',
          ['forged', videos[0].id],
        )
      ).rowCount,
      0,
      'STUDY_CROSS_USER_UPDATE',
    );
    assert.equal(
      (await repo.note(alice, videos[1].id)).note,
      null,
      'STUDY_TWO_USER_READ',
    );
    await c.query("SELECT set_config('polymatik.auth_subject',$1,true)", [
      alice,
    ]);
    const aliceId = (
      await c.query('SELECT id FROM polymatik.users WHERE auth_subject=$1', [
        alice,
      ])
    ).rows[0].id;
    await c.query("SELECT set_config('polymatik.auth_subject',$1,true)", [bob]);
    async function denied(sql, values, code) {
      await c.query('SAVEPOINT study_denial');
      let seen;
      try {
        await c.query(sql, values);
      } catch (e) {
        seen = e.code;
      } finally {
        await c.query('ROLLBACK TO SAVEPOINT study_denial');
        await c.query('RELEASE SAVEPOINT study_denial');
      }
      assert.equal(seen, code, 'STUDY_DIRECT_SQL_DENIAL');
    }
    await denied(
      'INSERT INTO polymatik.video_notes(user_id,content_id,slot,note_text) VALUES($1,$2,1,$3)',
      [aliceId, videos[1].id, 'forged'],
      '42501',
    );
    await denied(
      'UPDATE polymatik.video_notes SET note_text=$1 WHERE content_id=$2',
      ['x'.repeat(8001), videos[1].id],
      '23514',
    );
    await denied(
      'INSERT INTO polymatik.video_queue_items(user_id,position,content_id) SELECT id,20,$2 FROM polymatik.users WHERE auth_subject=$1',
      [bob, videos[0].id],
      '23514',
    );
    await c.query("SELECT set_config('polymatik.auth_subject','',true)");
    for (const table of newTables)
      assert.equal(
        (
          await c.query(
            `SELECT count(*)::integer AS count FROM polymatik.${table}`,
          )
        ).rows[0].count,
        0,
        'STUDY_UNSIGNED_DENIED',
      );
  } catch (e) {
    problem = e;
  } finally {
    try {
      await c.query('ROLLBACK');
      rollback = 'confirmed';
    } catch (e) {
      problem ??= e;
    }
  }
  if (problem)
    throw Object.assign(new Error('STUDY_SQL_FAILED'), {
      rollback,
      sqlstate: /^[A-Z0-9]{5}$/.test(problem.code ?? '') ? problem.code : null,
    });
  return { rollback };
}
export async function rehearseStudyStorage(deps) {
  const clients = [];
  let phase = 'branch-inventory',
    rollback = 'not_started';
  try {
    const global = ['--project-id', taxonomyTarget.projectId];
    const list = JSON.parse(
      await deps.neon(['branches', 'list', ...global, '--output', 'json']),
    );
    assert.ok(Array.isArray(list));
    assert.equal(
      list.filter((b) => b.id === taxonomyTarget.branchId).length,
      1,
      'STUDY_CHILD_REQUIRED',
    );
    assert.equal(
      list.filter((b) => b.id === taxonomyTarget.parentId).length,
      1,
      'STUDY_SOURCE_REQUIRED',
    );
    const child = validateRehearsalBranch(
        list.find((b) => b.id === taxonomyTarget.branchId),
      ),
      source = list.find((b) => b.id === taxonomyTarget.parentId);
    assert.ok(
      source && source.name === 'dev-auth-working' && source.default === false,
    );
    const targets = [];
    phase = 'endpoint-inventory';
    for (const [branch, id] of [
      [source, taxonomyTarget.parentEndpointId],
      [child, taxonomyTarget.endpointId],
    ]) {
      const computes = JSON.parse(
        await deps.neon([
          'postgres',
          'computes',
          'list',
          ...global,
          '--branch',
          branch.id,
          '--output',
          'json',
        ]),
      );
      const writers = computes.filter(
        (e) => e.branch_id === branch.id && e.type === 'read_write',
      );
      assert.equal(writers.length, 1);
      assert.equal(writers[0].id, id);
      targets.push({ branch, compute: writers[0] });
    }
    phase = 'verified-connections';
    for (const { branch, compute } of targets) {
      const uri = await deps.neon([
        'connection-string',
        branch.id,
        ...global,
        '--database-name',
        'neondb',
        '--role-name',
        'neondb_owner',
        '--endpoint-type',
        'read_write',
        '--no-pooled',
        '--ssl',
        'verify-full',
      ]);
      clients.push(
        await deps.connect(
          branchConnection(uri, compute, branch, 'neondb_owner'),
        ),
      );
    }
    const inspect = deps.inspect ?? inspectStudyBaseline;
    phase = 'preservation-baseline';
    const before = await Promise.all(clients.map(inspect));
    phase = 'rollback-only-sql';
    rollback = 'unconfirmed';
    let probeError;
    try {
      await (deps.probe ?? probeStudyStorage)(clients[1]);
      rollback = 'confirmed';
    } catch (e) {
      rollback = e.rollback ?? 'unconfirmed';
      probeError = e;
    }
    phase = 'preservation-verification';
    assert.deepEqual(await inspect(clients[0]), before[0]);
    assert.deepEqual(await inspect(clients[1]), before[1]);
    if (probeError) throw probeError;
    return {
      branch_id: child.id,
      migration: '0010',
      verified: true,
      fixtures_rolled_back: true,
      migration_committed: false,
      source_unchanged: true,
      private_data_preserved: true,
      shared_development_changed: false,
      restricted_role_sql_verified: true,
      restricted_login_tested: false,
      concurrency_tested: false,
    };
  } catch (e) {
    throw Object.assign(new Error('STUDY_REHEARSAL_FAILED'), {
      phase,
      rollback,
      sqlstate: e.sqlstate ?? null,
      reason: cliReasons.has(e.code) ? e.code : null,
    });
  } finally {
    const closed = await Promise.allSettled(clients.map((c) => c.end()));
    assert.ok(
      closed.every((c) => c.status === 'fulfilled'),
      'STUDY_CLEANUP_UNCONFIRMED',
    );
  }
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    const args = process.argv.slice(2);
    assert.ok(
      args.length === 1 && ['--plan', '--rehearse'].includes(args[0]),
      'STUDY_USAGE',
    );
    if (args[0] === '--plan')
      console.log(JSON.stringify(await studyStoragePlan()));
    else {
      const { Client } = createRequire(
        new URL('../apps/api/package.json', import.meta.url),
      )('pg');
      console.log(
        JSON.stringify(
          await rehearseStudyStorage({
            neon: runNeon,
            async connect(connectionString) {
              const c = new Client({
                connectionString,
                connectionTimeoutMillis: 15000,
                query_timeout: 20000,
              });
              try {
                await c.connect();
                return c;
              } catch (e) {
                await c.end().catch(() => {});
                throw e;
              }
            },
          }),
        ),
      );
    }
  } catch (e) {
    console.error(
      JSON.stringify({
        event: 'study_rehearsal_failure',
        code: 'STUDY_REHEARSAL_FAILED',
        phase: e.phase ?? 'arguments',
        rollback: e.rollback ?? 'not_started',
        sqlstate: e.sqlstate ?? null,
        reason: e.reason ?? null,
      }),
    );
    console.error(
      'No migration commit is permitted. No credentials, SQL or rows printed. See docs/65.',
    );
    process.exitCode = 1;
  }
}
