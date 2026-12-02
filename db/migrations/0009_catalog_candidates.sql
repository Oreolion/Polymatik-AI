-- PREPARED ONLY: explicit catalog rollout, never application startup.
-- Ordered ledger prerequisites 0001-0008 must be separately accepted first.
-- No grants, RLS, private rows, evidence activation or asset publication.
CREATE TEMP TABLE candidate_expected (
  kind text, topic text, visibility text, quality_status text, id text, cover_version integer,
  CONSTRAINT expected_kind CHECK (kind IN ('Chapter', 'Interactive', 'Article', 'Course', 'Video', 'Book')),
  CONSTRAINT expected_topic CHECK (topic IN ('Physics', 'Mathematics', 'Computing', 'Biology', 'Psychology', 'Philosophy', 'Sociology', 'Chemistry', 'Art', 'Metaphysics', 'Politics', 'History', 'Literature', 'Economics')),
  CONSTRAINT expected_publication CHECK (visibility='hidden' OR (
    quality_status='reviewed' AND (id IN ('atoms','theory','browser','semester') OR cover_version IS NOT NULL)))
) ON COMMIT DROP;
DO $$
DECLARE item record; actual pg_constraint%ROWTYPE; expected text;
BEGIN
  FOR item IN SELECT * FROM (VALUES
    ('catalog_kind_v3','expected_kind'),
    ('catalog_topic_v4','expected_topic'),
    ('catalog_publication_v3','expected_publication')
  ) AS checks(actual_name,expected_name) LOOP
    SELECT * INTO actual FROM pg_constraint
      WHERE conrelid='polymatik.content_items'::regclass AND conname=item.actual_name;
    SELECT pg_get_constraintdef(oid,false) INTO expected FROM pg_constraint
      WHERE conrelid='pg_temp.candidate_expected'::regclass AND conname=item.expected_name;
    IF actual.oid IS NULL OR actual.contype<>'c' OR NOT actual.convalidated
      OR pg_get_constraintdef(actual.oid,false) IS DISTINCT FROM expected THEN
      RAISE EXCEPTION 'Candidate baseline constraint drift';
    END IF;
  END LOOP;
END $$;
DROP TABLE pg_temp.candidate_expected;

ALTER TABLE polymatik.content_items
  ADD COLUMN coverless_approved boolean NOT NULL DEFAULT false,
  DROP CONSTRAINT catalog_kind_v3,
  DROP CONSTRAINT catalog_topic_v4,
  DROP CONSTRAINT catalog_publication_v3,
  ADD CONSTRAINT catalog_kind_v9 CHECK (kind IN ('Chapter', 'Interactive', 'Article', 'Course', 'Video', 'Book', 'Poem')),
  ADD CONSTRAINT catalog_topic_v9 CHECK (topic IN ('Physics', 'Mathematics', 'Computing', 'Biology', 'Psychology', 'Philosophy', 'Sociology', 'Chemistry', 'Art', 'Metaphysics', 'Politics', 'History', 'Literature', 'Economics', 'Engineering')),
  ADD CONSTRAINT catalog_publication_v9 CHECK (visibility='hidden' OR (
    quality_status='reviewed' AND (
      id IN ('atoms','theory','browser','semester') OR cover_version IS NOT NULL OR coverless_approved
    )));
-- Keep catalog_approved_cover_v3 and cover immutability guards intact.
-- Engineering is a primary catalog subject here, not a new saved-interest choice.
