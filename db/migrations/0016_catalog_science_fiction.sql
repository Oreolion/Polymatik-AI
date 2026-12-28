-- PREPARED ONLY: explicit reviewed catalog rollout, never invoked at startup.
-- Additive migration 0016: adds 'Science Fiction' to primary and secondary catalog subjects
-- (and aligns secondary_subjects with 'Engineering' already allowed as a primary topic in 0009).
-- Preserves all 0001-0015 migrations, existing rows, user_interests (14 choices), covers, and RLS.

CREATE TEMP TABLE taxonomy_v16_expected (
  topic text,
  secondary_subjects text[],
  CONSTRAINT expected_topic CHECK (topic IN (
    'Physics', 'Mathematics', 'Computing', 'Biology', 'Psychology',
    'Philosophy', 'Sociology', 'Chemistry', 'Art', 'Metaphysics',
    'Politics', 'History', 'Literature', 'Economics', 'Engineering'
  )),
  CONSTRAINT expected_secondary CHECK (
    cardinality(secondary_subjects) BETWEEN 0 AND 2
    AND NOT (topic = ANY(secondary_subjects))
    AND secondary_subjects = array_remove(ARRAY[
      CASE WHEN 'Physics' = ANY(secondary_subjects) THEN 'Physics' END,
      CASE WHEN 'Mathematics' = ANY(secondary_subjects) THEN 'Mathematics' END,
      CASE WHEN 'Computing' = ANY(secondary_subjects) THEN 'Computing' END,
      CASE WHEN 'Biology' = ANY(secondary_subjects) THEN 'Biology' END,
      CASE WHEN 'Psychology' = ANY(secondary_subjects) THEN 'Psychology' END,
      CASE WHEN 'Philosophy' = ANY(secondary_subjects) THEN 'Philosophy' END,
      CASE WHEN 'Sociology' = ANY(secondary_subjects) THEN 'Sociology' END,
      CASE WHEN 'Chemistry' = ANY(secondary_subjects) THEN 'Chemistry' END,
      CASE WHEN 'Art' = ANY(secondary_subjects) THEN 'Art' END,
      CASE WHEN 'Metaphysics' = ANY(secondary_subjects) THEN 'Metaphysics' END,
      CASE WHEN 'Politics' = ANY(secondary_subjects) THEN 'Politics' END,
      CASE WHEN 'History' = ANY(secondary_subjects) THEN 'History' END,
      CASE WHEN 'Literature' = ANY(secondary_subjects) THEN 'Literature' END,
      CASE WHEN 'Economics' = ANY(secondary_subjects) THEN 'Economics' END
    ], NULL)
  )
) ON COMMIT DROP;

DO $$
DECLARE item record; actual pg_constraint%ROWTYPE; expected text;
BEGIN
  FOR item IN SELECT * FROM (VALUES
    ('catalog_topic_v9', 'expected_topic'),
    ('catalog_secondary_v4', 'expected_secondary')
  ) AS checks(actual_name, expected_name) LOOP
    SELECT * INTO actual FROM pg_constraint
      WHERE conrelid = 'polymatik.content_items'::regclass AND conname = item.actual_name;
    SELECT pg_get_constraintdef(oid, false) INTO expected FROM pg_constraint
      WHERE conrelid = 'pg_temp.taxonomy_v16_expected'::regclass AND conname = item.expected_name;
    IF actual.oid IS NULL OR actual.contype <> 'c' OR NOT actual.convalidated
      OR pg_get_constraintdef(actual.oid, false) IS DISTINCT FROM expected THEN
      RAISE EXCEPTION 'Science Fiction taxonomy baseline constraint drift';
    END IF;
  END LOOP;
END $$;
DROP TABLE pg_temp.taxonomy_v16_expected;

ALTER TABLE polymatik.content_items
  DROP CONSTRAINT catalog_topic_v9,
  DROP CONSTRAINT catalog_secondary_v4,
  ADD CONSTRAINT catalog_topic_v16 CHECK (topic IN (
    'Physics', 'Mathematics', 'Computing', 'Biology', 'Psychology',
    'Philosophy', 'Sociology', 'Chemistry', 'Art', 'Metaphysics',
    'Politics', 'History', 'Literature', 'Economics', 'Engineering',
    'Science Fiction'
  )),
  ADD CONSTRAINT catalog_secondary_v16 CHECK (
    cardinality(secondary_subjects) BETWEEN 0 AND 2
    AND NOT (topic = ANY(secondary_subjects))
    AND secondary_subjects = array_remove(ARRAY[
      CASE WHEN 'Physics' = ANY(secondary_subjects) THEN 'Physics' END,
      CASE WHEN 'Mathematics' = ANY(secondary_subjects) THEN 'Mathematics' END,
      CASE WHEN 'Computing' = ANY(secondary_subjects) THEN 'Computing' END,
      CASE WHEN 'Biology' = ANY(secondary_subjects) THEN 'Biology' END,
      CASE WHEN 'Psychology' = ANY(secondary_subjects) THEN 'Psychology' END,
      CASE WHEN 'Philosophy' = ANY(secondary_subjects) THEN 'Philosophy' END,
      CASE WHEN 'Sociology' = ANY(secondary_subjects) THEN 'Sociology' END,
      CASE WHEN 'Chemistry' = ANY(secondary_subjects) THEN 'Chemistry' END,
      CASE WHEN 'Art' = ANY(secondary_subjects) THEN 'Art' END,
      CASE WHEN 'Metaphysics' = ANY(secondary_subjects) THEN 'Metaphysics' END,
      CASE WHEN 'Politics' = ANY(secondary_subjects) THEN 'Politics' END,
      CASE WHEN 'History' = ANY(secondary_subjects) THEN 'History' END,
      CASE WHEN 'Literature' = ANY(secondary_subjects) THEN 'Literature' END,
      CASE WHEN 'Economics' = ANY(secondary_subjects) THEN 'Economics' END,
      CASE WHEN 'Engineering' = ANY(secondary_subjects) THEN 'Engineering' END,
      CASE WHEN 'Science Fiction' = ANY(secondary_subjects) THEN 'Science Fiction' END
    ], NULL)
  );
