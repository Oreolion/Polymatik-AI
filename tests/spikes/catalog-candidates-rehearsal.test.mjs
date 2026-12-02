import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { rehearseCandidates } from '../../scripts/catalog-candidates-rehearsal.mjs';
import { readCandidatePlan } from '../../scripts/catalog-candidates.mjs';

test('candidate rehearsal rejects unverified migration history before DDL and always rolls back', async () => {
  const calls = [];
  const client = {
    query: async (sql) => {
      calls.push(sql);
      return {
        rows: sql.startsWith('SELECT current_database')
          ? [{ database: 'neondb', role: 'neondb_owner' }]
          : [],
      };
    },
  };
  await assert.rejects(
    rehearseCandidates(client, await readCandidatePlan()),
    /CANDIDATE_BASELINE_REQUIRED/,
  );
  assert.equal(calls.at(-1), 'ROLLBACK');
  assert.ok(
    !calls.some((sql) =>
      /^(ALTER|INSERT|UPDATE|DELETE|CREATE|COMMIT)/.test(sql),
    ),
  );
});

test('candidate schema preserves cover approval authority and private protections', async () => {
  const sql = await readFile(
    new URL('../../db/migrations/0009_catalog_candidates.sql', import.meta.url),
    'utf8',
  );
  assert.match(sql, /coverless_approved boolean NOT NULL DEFAULT false/);
  assert.match(sql, /catalog_publication_v9 CHECK/);
  assert.match(sql, /catalog_kind_v9 CHECK[\s\S]*'Poem'/);
  assert.match(sql, /catalog_topic_v9 CHECK[\s\S]*'Engineering'/);
  assert.ok(
    !/\b(GRANT|REVOKE|DISABLE ROW LEVEL SECURITY|DROP POLICY)\b/.test(sql),
  );
  assert.ok(
    !/ALTER TABLE polymatik\.(users|saved_items|user_interests|feed_)/.test(
      sql,
    ),
  );
  assert.ok(!/DROP CONSTRAINT catalog_approved_cover_v3/.test(sql));
});
