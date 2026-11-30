// Explicit fixed-development rollout only. No startup/deployment imports.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import {
  loadProductMigrations,
  planProductMigrations,
} from './product-migrations.mjs';
import {
  rehearseSubjectCapacity,
  applyDevelopmentSubjectCapacity,
  taxonomyTarget,
} from './subject-taxonomy.mjs';
import { runNeon, safeRehearsalCode } from './catalog-rehearsal.mjs';
import { verifyApplicationRole } from './catalog-role.mjs';
import { verifyLibrary } from './library-verify.mjs';
import { verifyInterests } from './interests-verify.mjs';

/** @typedef {{query(sql:string,values?:unknown[]):Promise<{rows:Record<string,any>[],rowCount?:number|null}>}} Connection */
const snapshot = `SELECT count(*)::integer AS count,
  encode(sha256(convert_to(coalesce(jsonb_agg(to_jsonb(p) ORDER BY p.user_id)::text,'[]'),'UTF8')),'hex') AS digest
  FROM (SELECT * FROM polymatik.user_interests ORDER BY user_id LIMIT 1001) p`;

/** Transactional migration only. Caller must independently verify the fixed remote branch/endpoint.
 * @param {Connection} client */
export async function applySubjectCapacity(client) {
  const registry = await loadProductMigrations();
  await client.query('BEGIN');
  try {
    await client.query("SET LOCAL lock_timeout='5s'");
    await client.query("SET LOCAL statement_timeout='15s'");
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtext('polymatik.catalog.migrations'))",
    );
    const target = (
      await client.query(
        'SELECT current_database() AS database,current_user AS role',
      )
    ).rows[0];
    assert.ok(
      target?.database === 'neondb' && target.role === 'neondb_owner',
      'Invalid migration identity',
    );
    const ledger = (
      await client.query(
        'SELECT version,checksum FROM polymatik.schema_migrations ORDER BY version',
      )
    ).rows;
    const plan = planProductMigrations(
      registry,
      ledger.map(({ version, checksum }) => ({ version, checksum })),
    );
    assert.ok(ledger.length >= 5, 'Accepted 0001-0005 baseline required');
    assert.equal(registry[5]?.version, '0006');
    if (plan[5]?.state === 'applied') {
      await client.query('COMMIT');
      return '0006 already applied; all checksums match';
    }
    const safe = (
      await client.query(`SELECT relrowsecurity AND relforcerowsecurity
      AND EXISTS(SELECT 1 FROM pg_roles r WHERE r.rolname='polymatik_app' AND r.rolcanlogin
        AND NOT (r.rolsuper OR r.rolbypassrls OR r.rolcreatedb OR r.rolcreaterole OR r.rolreplication)
        AND NOT EXISTS(SELECT 1 FROM pg_auth_members WHERE member=r.oid)
        AND NOT has_schema_privilege(r.rolname,'polymatik','CREATE')
        AND NOT has_database_privilege(r.rolname,'neondb','CREATE')) AS safe
      FROM pg_class WHERE oid='polymatik.user_interests'::regclass`)
    ).rows[0];
    assert.equal(safe?.safe, true, 'Unsafe interests baseline');
    await client.query('LOCK TABLE polymatik.user_interests IN SHARE MODE');
    await client.query('SET LOCAL row_security=off');
    const before = (await client.query(snapshot)).rows[0];
    assert.ok(
      before &&
        Number.isInteger(before.count) &&
        before.count <= 1000 &&
        /^[a-f0-9]{64}$/.test(before.digest),
      'Invalid preservation fingerprint',
    );
    await client.query(registry[5].sql);
    assert.deepEqual(
      (await client.query(snapshot)).rows[0],
      before,
      'Existing subject choices changed',
    );
    await client.query(
      'INSERT INTO polymatik.schema_migrations(version,checksum) VALUES($1,$2)',
      ['0006', registry[5].checksum],
    );
    await client.query('COMMIT');
    return '0006 applied; capacity five; existing choices and protections preserved';
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  }
}

/** Actual restricted-login SQL probe. Every fixture rolls back.
 * @param {Connection} client */
export async function verifySubjectCapacity(client) {
  await verifyApplicationRole(client);
  const alice = `capacity-${crypto.randomUUID()}`;
  const bob = `capacity-${crypto.randomUUID()}`;
  const five = ['Physics', 'Mathematics', 'Computing', 'Chemistry', 'Art'];
  await client.query('BEGIN');
  try {
    await client.query("SET LOCAL statement_timeout='15s'");
    /** @param {string} subject */
    const login = async (subject) =>
      client.query("SELECT set_config('polymatik.auth_subject',$1,true)", [
        subject,
      ]);
    /** @param {string} subject */
    const add = async (subject) => {
      await login(subject);
      return (
        await client.query(
          'INSERT INTO polymatik.users(auth_subject) VALUES($1) RETURNING id',
          [subject],
        )
      ).rows[0].id;
    };
    const aliceId = await add(alice);
    await client.query(
      "INSERT INTO polymatik.user_interests(user_id,status,subjects) VALUES($1,'selected',$2)",
      [aliceId, ['Physics']],
    );
    const bobId = await add(bob);
    assert.equal(
      (await client.query('SELECT user_id FROM polymatik.user_interests'))
        .rowCount,
      0,
    );
    await client.query(
      "INSERT INTO polymatik.user_interests(user_id,status,subjects) VALUES($1,'selected',$2)",
      [bobId, ['Economics']],
    );
    await login(alice);
    for (const subjects of [five.slice(0, 4), five, ['Chemistry', 'Art']]) {
      await client.query(
        'UPDATE polymatik.user_interests SET subjects=$2 WHERE user_id=$1',
        [aliceId, subjects],
      );
      assert.deepEqual(
        (await client.query('SELECT subjects FROM polymatik.user_interests'))
          .rows,
        [{ subjects }],
      );
    }
    const invalid = [
      [],
      [...five, 'Economics'],
      ['Art', 'Art'],
      ['Art', 'Physics'],
      ['Unknown'],
      [null],
      [['Physics']],
    ];
    for (const subjects of invalid) {
      await client.query('SAVEPOINT invalid_capacity');
      await assert.rejects(
        client.query(
          'UPDATE polymatik.user_interests SET subjects=$2 WHERE user_id=$1',
          [aliceId, subjects],
        ),
        (e) => e && typeof e === 'object' && 'code' in e && e.code === '23514',
      );
      await client.query('ROLLBACK TO SAVEPOINT invalid_capacity');
    }
    await client.query('SAVEPOINT invalid_skip');
    await assert.rejects(
      client.query(
        "UPDATE polymatik.user_interests SET status='skipped',subjects=$2 WHERE user_id=$1",
        [aliceId, five],
      ),
      (e) => e && typeof e === 'object' && 'code' in e && e.code === '23514',
    );
    await client.query('ROLLBACK TO SAVEPOINT invalid_skip');
    for (const sql of [
      "UPDATE polymatik.user_interests SET status='skipped',subjects='{}' WHERE user_id=$1",
      'DELETE FROM polymatik.user_interests WHERE user_id=$1',
    ])
      assert.equal((await client.query(sql, [bobId])).rowCount, 0);
    await client.query('SAVEPOINT forbidden_capacity');
    await assert.rejects(
      client.query(
        "INSERT INTO polymatik.user_interests(user_id,status,subjects) VALUES($1,'selected',$2)",
        [bobId, five],
      ),
      (e) => e && typeof e === 'object' && 'code' in e && e.code === '42501',
    );
    await client.query('ROLLBACK TO SAVEPOINT forbidden_capacity');
    await client.query(
      "UPDATE polymatik.user_interests SET status='skipped',subjects='{}' WHERE user_id=$1",
      [aliceId],
    );
    assert.deepEqual(
      (
        await client.query(
          'SELECT status,subjects FROM polymatik.user_interests',
        )
      ).rows,
      [{ status: 'skipped', subjects: [] }],
    );
    await client.query(
      'DELETE FROM polymatik.user_interests WHERE user_id=$1',
      [aliceId],
    );
    assert.equal(
      (await client.query('SELECT user_id FROM polymatik.user_interests'))
        .rowCount,
      0,
    );
    await login(bob);
    assert.deepEqual(
      (await client.query('SELECT subjects FROM polymatik.user_interests'))
        .rows,
      [{ subjects: ['Economics'] }],
    );
    await login('');
    for (const table of [
      'users',
      'user_interests',
      'saved_items',
      'feed_batches',
      'feed_batch_items',
      'feed_dismissals',
    ])
      assert.equal(
        (await client.query(`SELECT 1 FROM polymatik.${table}`)).rowCount,
        0,
      );
  } finally {
    await client.query('ROLLBACK');
  }
  await verifyLibrary(client);
  await verifyInterests(client);
  return 'four/five-subject save/edit; six denied; skip/reset; two-user and unsigned isolation; Library retained; fixtures rolled back';
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    const [action, ...extra] = process.argv.slice(2);
    assert.ok(
      !extra.length &&
        ['--plan', '--rehearse', '--apply-development'].includes(action),
      'Invalid capacity operation',
    );
    if (action === '--plan') {
      const migration = (await loadProductMigrations())[5];
      console.log(
        JSON.stringify({
          target: taxonomyTarget,
          migration: {
            version: migration.version,
            checksum: migration.checksum,
          },
          selection_limit: 5,
          changes_applied: false,
          database_inspected: false,
        }),
      );
    } else {
      const { Client } = createRequire(
        new URL('../apps/api/package.json', import.meta.url),
      )('pg');
      const operation =
        action === '--rehearse'
          ? rehearseSubjectCapacity
          : applyDevelopmentSubjectCapacity;
      const result = await operation({
        neon: runNeon,
        async connect(connectionString) {
          const client = new Client({
            connectionString,
            connectionTimeoutMillis: 15000,
            query_timeout: 20000,
          });
          try {
            await client.connect();
            return client;
          } catch (error) {
            await client.end().catch(() => {});
            throw error;
          }
        },
        migrate: applySubjectCapacity,
        verify: async (_owner, app) => {
          console.log(await verifySubjectCapacity(app));
        },
        report: console.log,
      });
      console.log(JSON.stringify(result));
    }
  } catch (error) {
    console.error(
      `Subject capacity failed: ${safeRehearsalCode(error)}. A committed migration may remain; no automatic rollback. No credentials or rows printed. See docs/54.`,
    );
    process.exitCode = 1;
  }
}
