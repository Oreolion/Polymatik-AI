-- Prepared only. Explicit reviewed isolated rollout; never invoked at startup.
-- Additive private named bookshelves for already-saved resources (Handoff V2 Order 3).
-- Preserves all 0001-0014 migrations; enforces forced RLS, same-owner saved-item FK,
-- unique per-shelf membership, bounded shelf slots (0..49), and atomic GDPR purge cleanup.

CREATE TABLE polymatik.user_shelves (
  shelf_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES polymatik.users(id),
  slot smallint CHECK (slot BETWEEN 0 AND 49),
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 80),
  revision uuid NOT NULL DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  CHECK ((deleted_at IS NULL AND slot IS NOT NULL) OR (deleted_at IS NOT NULL AND slot IS NULL)),
  UNIQUE (user_id, slot),
  UNIQUE (shelf_id, user_id)
);

CREATE INDEX user_shelves_owner_active_idx
  ON polymatik.user_shelves (user_id, updated_at DESC)
  WHERE deleted_at IS NULL;

CREATE TABLE polymatik.user_shelf_items (
  shelf_id uuid NOT NULL,
  user_id uuid NOT NULL,
  content_id text NOT NULL,
  position integer NOT NULL CHECK (position >= 0),
  added_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (shelf_id, content_id),
  FOREIGN KEY (shelf_id, user_id)
    REFERENCES polymatik.user_shelves (shelf_id, user_id),
  FOREIGN KEY (user_id, content_id)
    REFERENCES polymatik.saved_items (user_id, content_id)
    ON DELETE CASCADE
);

CREATE INDEX user_shelf_items_owner_shelf_idx
  ON polymatik.user_shelf_items (user_id, shelf_id, position ASC, added_at ASC);

ALTER TABLE polymatik.user_shelves ENABLE ROW LEVEL SECURITY;
ALTER TABLE polymatik.user_shelves FORCE ROW LEVEL SECURITY;

CREATE POLICY own_user_shelves ON polymatik.user_shelves
  USING (user_id IN (SELECT id FROM polymatik.users))
  WITH CHECK (user_id IN (SELECT id FROM polymatik.users));

ALTER TABLE polymatik.user_shelf_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE polymatik.user_shelf_items FORCE ROW LEVEL SECURITY;

CREATE POLICY own_user_shelf_items ON polymatik.user_shelf_items
  USING (user_id IN (SELECT id FROM polymatik.users))
  WITH CHECK (user_id IN (SELECT id FROM polymatik.users));

REVOKE ALL ON polymatik.user_shelves FROM PUBLIC;
GRANT SELECT,INSERT,UPDATE ON polymatik.user_shelves TO polymatik_app;

REVOKE ALL ON polymatik.user_shelf_items FROM PUBLIC;
GRANT SELECT,INSERT,UPDATE,DELETE ON polymatik.user_shelf_items TO polymatik_app;

-- Keep atomic zero-argument privacy purge (0014) complete across shelves as well.
CREATE OR REPLACE FUNCTION polymatik.purge_own_account()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, polymatik
AS $$
DECLARE
  v_subject text;
  v_user_id uuid;
  v_now timestamptz := now();
  v_saved integer := 0;
  v_interests integer := 0;
  v_batches integer := 0;
  v_dismissals integer := 0;
  v_notes integer := 0;
  v_queue_items integer := 0;
  v_learn integer := 0;
  v_memories integer := 0;
BEGIN
  v_subject := current_setting('polymatik.auth_subject', true);
  IF v_subject IS NULL OR btrim(v_subject) = '' OR char_length(v_subject) > 128 THEN
    RAISE EXCEPTION 'PRIVACY_SUBJECT_REQUIRED' USING ERRCODE = '42501';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('privacy-purge:' || v_subject, 0));

  SELECT id
    INTO v_user_id
    FROM polymatik.users
   WHERE auth_subject = v_subject
     AND deleted_at IS NULL
     FOR UPDATE;

  IF v_user_id IS NOT NULL THEN
    DELETE FROM polymatik.user_shelf_items WHERE user_id = v_user_id;
    DELETE FROM polymatik.user_shelves WHERE user_id = v_user_id;

    DELETE FROM polymatik.saved_items WHERE user_id = v_user_id;
    GET DIAGNOSTICS v_saved = ROW_COUNT;

    DELETE FROM polymatik.user_interests WHERE user_id = v_user_id;
    GET DIAGNOSTICS v_interests = ROW_COUNT;

    DELETE FROM polymatik.feed_batch_items WHERE user_id = v_user_id;
    DELETE FROM polymatik.feed_batches WHERE user_id = v_user_id;
    GET DIAGNOSTICS v_batches = ROW_COUNT;

    DELETE FROM polymatik.feed_dismissals WHERE user_id = v_user_id;
    GET DIAGNOSTICS v_dismissals = ROW_COUNT;

    DELETE FROM polymatik.video_queue_items WHERE user_id = v_user_id;
    GET DIAGNOSTICS v_queue_items = ROW_COUNT;
    DELETE FROM polymatik.video_queues WHERE user_id = v_user_id;

    DELETE FROM polymatik.video_notes WHERE user_id = v_user_id;
    GET DIAGNOSTICS v_notes = ROW_COUNT;

    DELETE FROM polymatik.learning_path_records WHERE user_id = v_user_id;
    GET DIAGNOSTICS v_learn = ROW_COUNT;

    DELETE FROM polymatik.user_memories WHERE user_id = v_user_id;
    GET DIAGNOSTICS v_memories = ROW_COUNT;
    DELETE FROM polymatik.user_memory_settings WHERE user_id = v_user_id;

    UPDATE polymatik.users
       SET deleted_at = v_now
     WHERE id = v_user_id
       AND deleted_at IS NULL;
  END IF;

  RETURN jsonb_build_object(
    'deleted', true,
    'purged_at', to_char(v_now AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'counts', jsonb_build_object(
      'saved_items', v_saved,
      'interests', v_interests,
      'feed_batches', v_batches,
      'feed_dismissals', v_dismissals,
      'video_notes', v_notes,
      'video_queue_items', v_queue_items,
      'learning_paths', v_learn,
      'memories', v_memories
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION polymatik.purge_own_account() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION polymatik.purge_own_account() TO polymatik_app;
