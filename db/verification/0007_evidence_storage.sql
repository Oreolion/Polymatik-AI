-- Invoked only INSIDE the fixed-child runner's transaction. No BEGIN/COMMIT here.
-- All DDL, grants, publication changes and invented text MUST be rolled back.
-- evidence-step: fixture-preconditions
DO $$
BEGIN
  IF (SELECT count(*) FROM polymatik.evidence_sources)<>0
    OR (SELECT count(*) FROM polymatik.evidence_versions)<>0
    OR (SELECT count(*) FROM polymatik.evidence_passages)<>0 THEN
    RAISE EXCEPTION 'Rehearsal requires empty evidence tables; existing corpus is never modified';
  END IF;
  IF (SELECT count(*) FROM polymatik.content_items WHERE id IN ('atoms','theory')
      AND visibility='public' AND quality_status='reviewed')<>2 THEN
    RAISE EXCEPTION 'Reviewed fixture catalog identities required';
  END IF;
END $$;

-- Temporary membership affects only the owner in this uncommitted transaction.
-- NOLOGIN stays intact. This proves effective-role policy, NOT real login access.
-- evidence-step: fixture-reader-membership
GRANT polymatik_evidence_reader TO neondb_owner WITH INHERIT FALSE, SET TRUE;
-- evidence-step: fixture-drafts
SELECT set_config('polymatik.evidence_probe_prefix','probe-'||replace(gen_random_uuid()::text,'-',''),true);
CREATE TEMP TABLE evidence_probe_docs ON COMMIT DROP AS
SELECT current_setting('polymatik.evidence_probe_prefix')||'-'||i AS source_id,
  CASE WHEN i=10 THEN 'theory' ELSE 'atoms' END AS resource_id,
  convert_to('Amber copper caf'||U&'\0065\0301'||E' fixture.\r\nLine two '||U&'\+01F9EA'||'.','UTF8') AS raw,
  'fixture-v1'::text AS version
FROM generate_series(0,10) i;
INSERT INTO polymatik.evidence_sources(source_id,resource_id,canonical_uri)
SELECT source_id,resource_id,'https://example.invalid/evidence-fixture/'||source_id FROM evidence_probe_docs;
INSERT INTO polymatik.evidence_versions(source_id,version,source_record,raw_bytes,normalized_text,normalization_version,search_text)
SELECT source_id,version,jsonb_build_object('source_id',source_id,'resource_id',resource_id,
  'canonical_uri','https://example.invalid/evidence-fixture/'||source_id,'version',version,
  'title','Invented rehearsal text','author','Polymatik test fixture','visibility','public',
  'sha256',encode(sha256(raw),'hex'),'rights',jsonb_build_object('status','approved','mode','full_text',
    'reference','Invented test text only','license_label','Synthetic fixture only',
    'attribution_notice','Invented Polymatik test text; not a product source.',
    'changes_notice','Original synthetic text.','reviewed_by','fixture-author','reviewed_on','2026-11-30',
    'max_index_chars',10000,'max_quote_chars',120)),
  raw,normalize(replace(convert_from(raw,'UTF8'),E'\r\n',E'\n'),NFC),'nfc-lf-v1','amber copper café fixture line two'
FROM evidence_probe_docs;
INSERT INTO polymatik.evidence_passages(passage_id,source_id,version,start_char,end_char,line_start,line_end,passage_text,search_text)
SELECT encode(sha256(convert_to(replace(jsonb_build_array(source_id,version,source_record->>'sha256',
    'nfc-lf-v1',0,length(normalized_text))::text,' ',''),'UTF8')),'hex'),
  source_id,version,0,length(normalized_text),1,2,normalized_text,search_text
FROM polymatik.evidence_versions;

-- evidence-step: fixture-reader-denial
SET LOCAL ROLE polymatik_evidence_reader;
DO $$
DECLARE t text; query_mode text;
BEGIN
  FOREACH query_mode IN ARRAY ARRAY['','''copper''','''polymatikscopesentinel'' | !''polymatikscopesentinel'''] LOOP
    PERFORM set_config('polymatik.evidence_query',query_mode,true);
    IF EXISTS(SELECT 1 FROM polymatik.evidence_sources)
      OR EXISTS(SELECT 1 FROM polymatik.evidence_versions)
      OR EXISTS(SELECT 1 FROM polymatik.evidence_passages) THEN
      RAISE EXCEPTION 'Draft evidence visible';
    END IF;
  END LOOP;
  PERFORM set_config('polymatik.evidence_query','',true);
  PERFORM set_config('polymatik.auth_subject','forged-fixture-owner',true);
  FOREACH t IN ARRAY ARRAY['users','saved_items','user_interests','feed_batches','feed_batch_items','feed_dismissals'] LOOP
    BEGIN
      EXECUTE format('SELECT 1 FROM polymatik.%I LIMIT 1',t);
      RAISE EXCEPTION 'Private table readable';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
  END LOOP;
  FOREACH t IN ARRAY ARRAY['evidence_sources','evidence_versions','evidence_passages'] LOOP
    IF has_table_privilege(current_user,'polymatik.'||t,'INSERT,UPDATE,DELETE,TRUNCATE') THEN
      RAISE EXCEPTION 'Reader has write authority';
    END IF;
    BEGIN
      EXECUTE format('INSERT INTO polymatik.%I DEFAULT VALUES',t);
      RAISE EXCEPTION 'Reader write succeeded';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
  END LOOP;
END $$;
RESET ROLE;

-- evidence-step: fixture-activation
UPDATE polymatik.evidence_sources SET state='active',current_version='fixture-v1',activation_digest=repeat('a',64)
WHERE source_id IN (current_setting('polymatik.evidence_probe_prefix')||'-0',current_setting('polymatik.evidence_probe_prefix')||'-10');
-- evidence-step: fixture-fts-plan
SET LOCAL ROLE polymatik_evidence_reader;
SELECT set_config('polymatik.evidence_query','''copper''',true);
SET LOCAL enable_seqscan=off;
SELECT proleakproof AS operator_leakproof FROM pg_catalog.pg_proc
WHERE oid='pg_catalog.ts_match_vq(pg_catalog.tsvector,pg_catalog.tsquery)'::regprocedure;
EXPLAIN (FORMAT JSON) SELECT passage_id FROM polymatik.evidence_passages
WHERE search_vector @@ to_tsquery('simple','''copper''');
-- evidence-step: fixture-fts
DO $$
DECLARE matches integer; plan json;
BEGIN
  IF NOT (''::tsvector @@ to_tsquery('simple','''polymatikscopesentinel'' | !''polymatikscopesentinel'''))
    OR NOT (to_tsvector('simple','fixture') @@ to_tsquery('simple','''polymatikscopesentinel'' | !''polymatikscopesentinel''')) THEN
    RAISE EXCEPTION 'Snapshot query mode is incomplete';
  END IF;
  SELECT count(*) INTO matches FROM polymatik.evidence_passages p JOIN polymatik.evidence_sources s
    ON (s.source_id,s.current_version)=(p.source_id,p.version)
    WHERE s.resource_id='atoms' AND p.search_vector @@ to_tsquery('simple','''copper''');
  IF matches<>1 THEN RAISE EXCEPTION 'FTS active/resource isolation failed'; END IF;
  SELECT count(*) INTO matches FROM polymatik.evidence_sources WHERE resource_id='theory';
  IF matches<>1 THEN RAISE EXCEPTION 'Other resource fixture missing'; END IF;
  SELECT count(*) INTO matches FROM polymatik.evidence_passages
    WHERE search_vector @@ to_tsquery('simple','''absentword''');
  IF matches<>0 THEN RAISE EXCEPTION 'Unmatched query returned evidence'; END IF;
  EXECUTE $plan$EXPLAIN (FORMAT JSON) SELECT passage_id FROM polymatik.evidence_passages
    WHERE search_vector @@ to_tsquery('simple', '''copper''')$plan$ INTO plan;
  IF position('evidence_passage_search' IN plan::text)=0 THEN
    RAISE EXCEPTION 'GIN index not usable';
  END IF;
  PERFORM set_config('polymatik.evidence_query','''absentword''',true);
  IF EXISTS(SELECT 1 FROM polymatik.evidence_passages) THEN
    RAISE EXCEPTION 'Query policy did not narrow matches';
  END IF;
  PERFORM set_config('polymatik.evidence_query',repeat('x',2049),true);
  IF EXISTS(SELECT 1 FROM polymatik.evidence_passages) THEN
    RAISE EXCEPTION 'Oversized query policy did not fail closed';
  END IF;
  BEGIN
    PERFORM set_config('polymatik.evidence_query','(',true);
    PERFORM 1 FROM polymatik.evidence_passages;
    RAISE EXCEPTION 'Malformed query policy accepted' USING ERRCODE='XX000';
  EXCEPTION WHEN syntax_error THEN NULL;
  END;
  PERFORM set_config('polymatik.evidence_query','',true);
  IF (SELECT count(*) FROM polymatik.evidence_passages)<>2 THEN
    RAISE EXCEPTION 'Query reset did not restore full snapshot';
  END IF;
END $$;
RESET ROLE;
SET LOCAL enable_seqscan=on;

-- evidence-step: fixture-integrity
-- Immutable version/passages and exact byte, NFC, locator and hash checks.
DO $$
DECLARE s text:=current_setting('polymatik.evidence_probe_prefix')||'-0';
BEGIN
  BEGIN
    UPDATE polymatik.evidence_versions SET search_text='injected' WHERE source_id=s;
    RAISE EXCEPTION 'Version mutation accepted' USING ERRCODE='XX000';
  EXCEPTION WHEN raise_exception THEN NULL;
  END;
  BEGIN
    UPDATE polymatik.evidence_passages SET passage_text='injected' WHERE source_id=s;
    RAISE EXCEPTION 'Passage mutation accepted' USING ERRCODE='XX000';
  EXCEPTION WHEN raise_exception THEN NULL;
  END;
  BEGIN
    INSERT INTO polymatik.evidence_versions(source_id,version,source_record,raw_bytes,normalized_text,normalization_version,search_text)
    SELECT source_id,'bad-hash',jsonb_set(jsonb_set(source_record,'{version}','"bad-hash"'),'{sha256}',to_jsonb(repeat('0',64))),
      raw_bytes,normalized_text,normalization_version,search_text FROM polymatik.evidence_versions WHERE source_id=s;
    RAISE EXCEPTION 'Bad hash accepted' USING ERRCODE='XX000';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO polymatik.evidence_passages(passage_id,source_id,version,start_char,end_char,line_start,line_end,passage_text,search_text)
    SELECT repeat('0',64),source_id,version,0,end_char,1,line_end,passage_text,search_text
      FROM polymatik.evidence_passages WHERE source_id=s;
    RAISE EXCEPTION 'Bad passage identity accepted' USING ERRCODE='XX000';
  EXCEPTION WHEN raise_exception THEN NULL;
  END;
END $$;

-- evidence-step: fixture-versioning
-- New version supersedes old evidence; public withdrawal immediately hides it.
INSERT INTO polymatik.evidence_versions(source_id,version,source_record,raw_bytes,normalized_text,normalization_version,search_text)
SELECT source_id,'fixture-v2',jsonb_set(source_record,'{version}','"fixture-v2"'),raw_bytes,normalized_text,normalization_version,search_text
FROM polymatik.evidence_versions WHERE source_id=current_setting('polymatik.evidence_probe_prefix')||'-0';
INSERT INTO polymatik.evidence_passages(passage_id,source_id,version,start_char,end_char,line_start,line_end,passage_text,search_text)
SELECT encode(sha256(convert_to(replace(jsonb_build_array(source_id,version,source_record->>'sha256','nfc-lf-v1',0,length(normalized_text))::text,' ',''),'UTF8')),'hex'),
  source_id,version,0,length(normalized_text),1,2,normalized_text,search_text
FROM polymatik.evidence_versions WHERE version='fixture-v2';
UPDATE polymatik.evidence_sources SET current_version='fixture-v2'
WHERE source_id=current_setting('polymatik.evidence_probe_prefix')||'-0';
-- evidence-step: fixture-current-version
SET LOCAL ROLE polymatik_evidence_reader;
DO $$
BEGIN
  IF (SELECT array_agg(version) FROM polymatik.evidence_versions WHERE source_id=current_setting('polymatik.evidence_probe_prefix')||'-0') IS DISTINCT FROM ARRAY['fixture-v2'] THEN
    RAISE EXCEPTION 'Noncurrent version visible';
  END IF;
  IF (SELECT array_agg(version) FROM polymatik.evidence_passages WHERE source_id=current_setting('polymatik.evidence_probe_prefix')||'-0') IS DISTINCT FROM ARRAY['fixture-v2'] THEN
    RAISE EXCEPTION 'Noncurrent passage visible';
  END IF;
END $$;
RESET ROLE;
-- evidence-step: fixture-publication
UPDATE polymatik.content_items SET visibility='hidden' WHERE id='atoms';
SET LOCAL ROLE polymatik_evidence_reader;
DO $$
BEGIN
  IF EXISTS(SELECT 1 FROM polymatik.evidence_sources WHERE resource_id='atoms')
    OR EXISTS(SELECT 1 FROM polymatik.evidence_passages WHERE source_id=current_setting('polymatik.evidence_probe_prefix')||'-0') THEN
    RAISE EXCEPTION 'Hidden catalog evidence visible';
  END IF;
END $$;
RESET ROLE;
UPDATE polymatik.content_items SET visibility='public' WHERE id='atoms';
-- evidence-step: fixture-withdrawal
UPDATE polymatik.evidence_sources SET state='withdrawn'
WHERE source_id=current_setting('polymatik.evidence_probe_prefix')||'-0';
SET LOCAL ROLE polymatik_evidence_reader;
DO $$
BEGIN
  PERFORM set_config('polymatik.evidence_query','''polymatikscopesentinel'' | !''polymatikscopesentinel''',true);
  IF EXISTS(SELECT 1 FROM polymatik.evidence_sources WHERE resource_id='atoms')
    OR EXISTS(SELECT 1 FROM polymatik.evidence_passages WHERE source_id=current_setting('polymatik.evidence_probe_prefix')||'-0') THEN
    RAISE EXCEPTION 'Withdrawn source visible';
  END IF;
  PERFORM set_config('polymatik.evidence_query','',true);
END $$;
RESET ROLE;
DO $$
BEGIN
  BEGIN
    UPDATE polymatik.evidence_sources SET state='active' WHERE source_id=current_setting('polymatik.evidence_probe_prefix')||'-0';
    RAISE EXCEPTION 'Withdrawal reactivation accepted' USING ERRCODE='XX000';
  EXCEPTION WHEN raise_exception THEN NULL;
  END;
END $$;
-- evidence-step: fixture-source-cap
UPDATE polymatik.evidence_sources SET state='active',current_version='fixture-v1',activation_digest=repeat('b',64)
WHERE source_id IN (SELECT current_setting('polymatik.evidence_probe_prefix')||'-'||i FROM generate_series(1,8) i);
DO $$
BEGIN
  BEGIN
    UPDATE polymatik.evidence_sources SET state='active',current_version='fixture-v1',activation_digest=repeat('c',64)
    WHERE source_id=current_setting('polymatik.evidence_probe_prefix')||'-9';
    RAISE EXCEPTION 'Ninth active source accepted' USING ERRCODE='XX000';
  EXCEPTION WHEN raise_exception THEN NULL;
  END;
END $$;
-- evidence-step: fixture-product-role
DO $$
BEGIN
  IF has_table_privilege('polymatik_app','polymatik.evidence_sources','SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
    OR has_table_privilege('polymatik_app','polymatik.evidence_versions','SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
    OR has_table_privilege('polymatik_app','polymatik.evidence_passages','SELECT,INSERT,UPDATE,DELETE,TRUNCATE') THEN
    RAISE EXCEPTION 'Product role gained evidence authority';
  END IF;
END $$;
RESET ROLE;
-- Runner MUST issue ROLLBACK next. No fixture or role grant is retained.
