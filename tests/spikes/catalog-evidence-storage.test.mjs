import assert from 'node:assert/strict';
import test from 'node:test';
import { loadProductMigrations } from '../../scripts/product-migrations.mjs';

test('evidence migration is additive, unseeded and runtime receives only new-table reads', async () => {
  const registry = await loadProductMigrations();
  const migration = registry.at(-1);
  assert.equal(migration.version, '0007');
  const sql = migration.sql.replace(/--[^\n]*/g, '');
  assert.doesNotMatch(
    sql,
    /\b(?:INSERT INTO|DELETE FROM|TRUNCATE|CREATE EXTENSION|ALTER ROLE|DROP TABLE)\b/i,
  );
  for (const table of ['sources', 'versions', 'passages']) {
    assert.ok(
      sql.includes(
        `ALTER TABLE polymatik.evidence_${table} FORCE ROW LEVEL SECURITY`,
      ),
    );
    assert.ok(
      sql.includes(
        `ALTER TABLE polymatik.evidence_${table} ENABLE ROW LEVEL SECURITY`,
      ),
    );
  }
  assert.match(
    sql,
    /GRANT SELECT ON polymatik\.evidence_sources,polymatik\.evidence_versions,polymatik\.evidence_passages TO polymatik_evidence_reader/,
  );
  assert.doesNotMatch(sql, /GRANT (?:INSERT|UPDATE|DELETE|ALL)/);
  assert.match(
    sql,
    /CREATE ROLE polymatik_evidence_reader NOLOGIN NOSUPERUSER NOBYPASSRLS/,
  );
  assert.doesNotMatch(sql, /GRANT[^;]*TO polymatik_app/);
  assert.match(
    sql,
    /GENERATED ALWAYS AS \(to_tsvector\('simple'::regconfig,search_text\)\) STORED/,
  );
  assert.match(sql, /USING gin\(search_vector\)/);
  assert.match(sql, /Evidence versions and passages are immutable/);
  assert.match(sql, /Withdrawn sources require a separately reviewed recovery/);
  // Source-policy coverage, not proof that PostgreSQL accepts this DDL.
});
