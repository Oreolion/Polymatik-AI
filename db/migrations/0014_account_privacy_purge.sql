-- Prepared only. Explicit reviewed isolated rollout; never invoked at startup.
-- Additive atomic self-service account purge function; preserves all 0001-0013 migrations and least-privilege grants.
-- Takes ZERO arguments: reads only the transaction-local verified `polymatik.auth_subject` setting so
-- polymatik_app never gains direct UPDATE/DELETE privileges on users, notes, learn records, or memories.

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
