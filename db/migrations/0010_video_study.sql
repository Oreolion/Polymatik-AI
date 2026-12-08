-- Prepared only. Explicit reviewed isolated rollout; never invoked at startup.
-- Empty tombstones preserve revision history so stale tabs cannot resurrect a deletion.
CREATE TABLE polymatik.video_notes (
  user_id uuid NOT NULL REFERENCES polymatik.users(id),
  content_id text NOT NULL REFERENCES polymatik.content_items(id),
  slot smallint CHECK (slot BETWEEN 0 AND 199),
  revision uuid NOT NULL DEFAULT gen_random_uuid(),
  note_text text CHECK (length(note_text) <= 8000 AND octet_length(note_text) <= 32000),
  manual_seconds integer CHECK (manual_seconds BETWEEN 0 AND 86400),
  watched boolean NOT NULL DEFAULT false,
  practiced boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((note_text IS NOT NULL AND slot IS NOT NULL) OR (note_text IS NULL AND slot IS NULL AND manual_seconds IS NULL AND NOT watched AND NOT practiced)),
  PRIMARY KEY (user_id,content_id),
  UNIQUE (user_id,slot)
);
CREATE TABLE polymatik.video_queues (
  user_id uuid PRIMARY KEY REFERENCES polymatik.users(id),
  revision uuid NOT NULL DEFAULT gen_random_uuid(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE polymatik.video_queue_items (
  user_id uuid NOT NULL REFERENCES polymatik.video_queues(user_id) ON DELETE CASCADE,
  position smallint NOT NULL CHECK (position BETWEEN 0 AND 19),
  content_id text NOT NULL REFERENCES polymatik.content_items(id),
  PRIMARY KEY (user_id,position),
  UNIQUE (user_id,content_id)
);
ALTER TABLE polymatik.video_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE polymatik.video_notes FORCE ROW LEVEL SECURITY;
CREATE POLICY own_video_notes ON polymatik.video_notes
  USING (user_id IN (SELECT id FROM polymatik.users))
  WITH CHECK (user_id IN (SELECT id FROM polymatik.users));
ALTER TABLE polymatik.video_queues ENABLE ROW LEVEL SECURITY;
ALTER TABLE polymatik.video_queues FORCE ROW LEVEL SECURITY;
CREATE POLICY own_video_queues ON polymatik.video_queues
  USING (user_id IN (SELECT id FROM polymatik.users))
  WITH CHECK (user_id IN (SELECT id FROM polymatik.users));
ALTER TABLE polymatik.video_queue_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE polymatik.video_queue_items FORCE ROW LEVEL SECURITY;
CREATE POLICY own_video_queue_items ON polymatik.video_queue_items
  USING (user_id IN (SELECT id FROM polymatik.users))
  WITH CHECK (user_id IN (SELECT id FROM polymatik.users));
REVOKE ALL ON polymatik.video_notes,polymatik.video_queues,polymatik.video_queue_items FROM PUBLIC;
GRANT SELECT,INSERT,UPDATE ON polymatik.video_notes,polymatik.video_queues TO polymatik_app;
GRANT SELECT,INSERT,DELETE ON polymatik.video_queue_items TO polymatik_app;
