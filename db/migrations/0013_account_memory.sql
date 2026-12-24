-- Prepared only. Explicit reviewed isolated rollout; never invoked at startup.
-- Additive private account explicit & inferred memory persistence; preserves all 0001-0012 migrations.
-- Soft-delete tombstones preserve revision history so stale devices cannot resurrect deleted memories.

CREATE TABLE polymatik.user_memory_settings (
  user_id uuid PRIMARY KEY REFERENCES polymatik.users(id),
  memory_enabled boolean NOT NULL DEFAULT true,
  revision uuid NOT NULL DEFAULT gen_random_uuid(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE polymatik.user_memories (
  memory_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES polymatik.users(id),
  slot smallint CHECK (slot BETWEEN 0 AND 99),
  kind text NOT NULL CHECK (
    kind IN (
      'interest',
      'thinker',
      'work',
      'goal',
      'depth',
      'format',
      'inferred_preference',
      'semantic'
    )
  ),
  value text NOT NULL CHECK (char_length(btrim(value)) BETWEEN 1 AND 240),
  origin text NOT NULL CHECK (origin IN ('user_selected', 'user_corrected', 'inferred')),
  confidence double precision NOT NULL CHECK (confidence >= 0 AND confidence <= 1),
  confirmed boolean NOT NULL,
  source_ref text CHECK (source_ref IS NULL OR char_length(btrim(source_ref)) BETWEEN 1 AND 120),
  consent_scope text NOT NULL DEFAULT 'agent_context' CHECK (consent_scope IN ('profile', 'agent_context', 'disabled')),
  observed_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  revision uuid NOT NULL DEFAULT gen_random_uuid(),
  deleted_at timestamptz,
  CHECK ((deleted_at IS NULL AND slot IS NOT NULL) OR (deleted_at IS NOT NULL AND slot IS NULL)),
  CHECK (origin = 'inferred' OR confirmed = true),
  UNIQUE (user_id, slot)
);

CREATE INDEX user_memories_owner_active_idx
  ON polymatik.user_memories (user_id, confirmed DESC, observed_at DESC)
  WHERE deleted_at IS NULL;

ALTER TABLE polymatik.user_memory_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE polymatik.user_memory_settings FORCE ROW LEVEL SECURITY;

CREATE POLICY own_user_memory_settings ON polymatik.user_memory_settings
  USING (user_id IN (SELECT id FROM polymatik.users))
  WITH CHECK (user_id IN (SELECT id FROM polymatik.users));

ALTER TABLE polymatik.user_memories ENABLE ROW LEVEL SECURITY;
ALTER TABLE polymatik.user_memories FORCE ROW LEVEL SECURITY;

CREATE POLICY own_user_memories ON polymatik.user_memories
  USING (user_id IN (SELECT id FROM polymatik.users))
  WITH CHECK (user_id IN (SELECT id FROM polymatik.users));

REVOKE ALL ON polymatik.user_memory_settings FROM PUBLIC;
GRANT SELECT,INSERT,UPDATE ON polymatik.user_memory_settings TO polymatik_app;

REVOKE ALL ON polymatik.user_memories FROM PUBLIC;
GRANT SELECT,INSERT,UPDATE ON polymatik.user_memories TO polymatik_app;
