-- Explicit development rollout: widen only subject capacity from three to five.
-- No row updates, role/grant changes, publication changes or taxonomy rewrites.
CREATE TEMP TABLE subject_capacity_expected (
  status text, subjects text[],
  CONSTRAINT expected_capacity CHECK (
    (status = 'skipped' AND cardinality(subjects) = 0)
    OR (status = 'selected' AND cardinality(subjects) BETWEEN 1 AND 3)
  )
) ON COMMIT DROP;

DO $$
DECLARE expected text; matches text[];
BEGIN
  SELECT pg_get_constraintdef(oid,false) INTO STRICT expected
    FROM pg_constraint WHERE conrelid='pg_temp.subject_capacity_expected'::regclass
      AND conname='expected_capacity';
  SELECT array_agg(conname ORDER BY conname) INTO matches FROM pg_constraint
    WHERE conrelid='polymatik.user_interests'::regclass AND contype='c'
      AND convalidated AND NOT connoinherit
      AND pg_get_constraintdef(oid,false)=expected;
  IF cardinality(matches) IS DISTINCT FROM 1 THEN
    RAISE EXCEPTION 'Subject capacity baseline drift; no migration applied';
  END IF;
  EXECUTE format('ALTER TABLE polymatik.user_interests DROP CONSTRAINT %I',matches[1]);
END $$;
DROP TABLE pg_temp.subject_capacity_expected;

ALTER TABLE polymatik.user_interests
  ADD CONSTRAINT interests_capacity_v6 CHECK (
    (status = 'skipped' AND cardinality(subjects) = 0)
    OR (status = 'selected' AND cardinality(subjects) BETWEEN 1 AND 5)
  );
