-- Prepared only. Explicit reviewed isolated rollout; never invoked at startup.
-- Additive private account learning-path persistence; preserves all 0001-0011 migrations.
-- Empty tombstones preserve revision history so stale devices cannot resurrect a cleared record.
CREATE TABLE polymatik.learning_path_records (
  user_id uuid NOT NULL REFERENCES polymatik.users(id),
  path_id text NOT NULL CHECK (path_id ~ '^[a-z][a-z0-9-]{0,47}$'),
  slot smallint CHECK (slot BETWEEN 0 AND 49),
  revision uuid NOT NULL DEFAULT gen_random_uuid(),
  record jsonb CHECK (jsonb_typeof(record) = 'object' AND octet_length(record::text) <= 32768),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((record IS NOT NULL AND slot IS NOT NULL) OR (record IS NULL AND slot IS NULL)),
  PRIMARY KEY (user_id, path_id),
  UNIQUE (user_id, slot)
);

ALTER TABLE polymatik.learning_path_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE polymatik.learning_path_records FORCE ROW LEVEL SECURITY;

CREATE POLICY own_learning_path_records ON polymatik.learning_path_records
  USING (user_id IN (SELECT id FROM polymatik.users))
  WITH CHECK (user_id IN (SELECT id FROM polymatik.users));

REVOKE ALL ON polymatik.learning_path_records FROM PUBLIC;
GRANT SELECT,INSERT,UPDATE ON polymatik.learning_path_records TO polymatik_app;
