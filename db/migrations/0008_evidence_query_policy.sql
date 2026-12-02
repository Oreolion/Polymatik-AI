-- PREPARED ONLY. Additive correction for restricted-reader FTS index planning.
-- No role/grant, old migration, stored evidence or publication changes.
-- This setting narrows search results; it is never identity or authorization.
DO $$
DECLARE original_predicate text;
BEGIN
  SELECT pg_get_expr(p.polqual,p.polrelid) INTO original_predicate
  FROM pg_catalog.pg_policy p
  WHERE p.polrelid='polymatik.evidence_passages'::regclass
    AND p.polname='evidence_passage_reader' AND p.polcmd='r' AND p.polpermissive
    AND p.polroles=ARRAY[(SELECT oid FROM pg_catalog.pg_roles WHERE rolname='polymatik_evidence_reader')]
    AND p.polwithcheck IS NULL;
  IF original_predicate IS NULL OR position('polymatik.evidence_query' IN original_predicate)>0 THEN
    RAISE EXCEPTION 'EVIDENCE_QUERY_POLICY_BASELINE';
  END IF;
  -- Preserve the complete existing current/public predicate verbatim as an AND
  -- term. The trusted built-in FTS condition is now at the same security level.
  EXECUTE format($policy$
    ALTER POLICY evidence_passage_reader ON polymatik.evidence_passages
    USING ((%s) AND search_vector @@ pg_catalog.to_tsquery('pg_catalog.simple'::regconfig,
      CASE WHEN length(coalesce(pg_catalog.current_setting('polymatik.evidence_query',true),''))<=2048
      THEN coalesce(nullif(pg_catalog.current_setting('polymatik.evidence_query',true),''),
        '''polymatikscopesentinel'' | !''polymatikscopesentinel''')
      ELSE '' END))
  $policy$,original_predicate);
END $$;
