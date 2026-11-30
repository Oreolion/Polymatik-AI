-- PREPARED ONLY: reviewed isolated-branch runner required before any execution.
-- No corpus import, activation, old-table rewrite, extension or provider change.
-- No password or usable login is created here. Provisioning a restricted LOGIN
-- later requires an explicit reviewed operator step with a private random secret.
CREATE ROLE polymatik_evidence_reader NOLOGIN NOSUPERUSER NOBYPASSRLS
  NOCREATEDB NOCREATEROLE NOREPLICATION NOINHERIT;
GRANT USAGE ON SCHEMA polymatik TO polymatik_evidence_reader;
CREATE VIEW polymatik.evidence_public_catalog WITH (security_barrier = true) AS
  SELECT id FROM polymatik.content_items WHERE visibility='public' AND quality_status='reviewed';
REVOKE ALL ON polymatik.evidence_public_catalog FROM PUBLIC;
GRANT SELECT ON polymatik.evidence_public_catalog TO polymatik_evidence_reader;
CREATE TABLE polymatik.evidence_sources (
  source_id text PRIMARY KEY CHECK (source_id ~ '^[a-z0-9][a-z0-9_-]{0,79}$'),
  resource_id text NOT NULL REFERENCES polymatik.content_items(id),
  canonical_uri text NOT NULL UNIQUE CHECK (length(canonical_uri) BETWEEN 1 AND 2000 AND canonical_uri ~ '^https://'),
  state text NOT NULL DEFAULT 'draft' CHECK (state IN ('draft','active','withdrawn')),
  current_version text,
  activation_digest text CHECK (activation_digest ~ '^[a-f0-9]{64}$'),
  CHECK (state<>'active' OR (current_version IS NOT NULL AND activation_digest IS NOT NULL))
);

CREATE TABLE polymatik.evidence_versions (
  source_id text NOT NULL REFERENCES polymatik.evidence_sources(source_id),
  version text NOT NULL CHECK (version ~ '^[a-z0-9][a-z0-9_-]{0,79}$'),
  source_record jsonb NOT NULL CHECK (jsonb_typeof(source_record)='object' AND octet_length(source_record::text)<=65536),
  raw_bytes bytea NOT NULL CHECK (octet_length(raw_bytes) BETWEEN 1 AND 262144),
  normalized_text text NOT NULL CHECK (length(normalized_text) BETWEEN 1 AND 100000),
  normalization_version text NOT NULL CHECK (normalization_version='nfc-lf-v1'),
  search_text text NOT NULL CHECK (length(search_text) <= 400000),
  PRIMARY KEY (source_id,version),
  CHECK ((source_record->>'source_id'=source_id AND source_record->>'version'=version
    AND source_record->>'visibility'='public'
    AND source_record#>>'{rights,status}'='approved'
    AND source_record#>>'{rights,mode}' IN ('excerpt','full_text')
    AND encode(sha256(raw_bytes),'hex')=source_record->>'sha256'
    AND length(normalized_text)<=(source_record#>>'{rights,max_index_chars}')::integer) IS TRUE),
  CHECK (normalized_text=normalize(replace(replace(convert_from(raw_bytes,'UTF8'),E'\r\n',E'\n'),E'\r',E'\n'),NFC))
);
ALTER TABLE polymatik.evidence_sources ADD CONSTRAINT evidence_current_version
  FOREIGN KEY (source_id,current_version) REFERENCES polymatik.evidence_versions(source_id,version)
  DEFERRABLE INITIALLY DEFERRED;

CREATE TABLE polymatik.evidence_passages (
  passage_id text PRIMARY KEY CHECK (passage_id ~ '^[a-f0-9]{64}$'),
  source_id text NOT NULL,
  version text NOT NULL,
  start_char integer NOT NULL CHECK (start_char>=0),
  end_char integer NOT NULL CHECK (end_char>start_char AND end_char-start_char<=1600),
  line_start integer NOT NULL CHECK (line_start>=1),
  line_end integer NOT NULL CHECK (line_end>=line_start),
  passage_text text NOT NULL CHECK (length(passage_text)=end_char-start_char),
  search_text text NOT NULL CHECK (length(search_text)<=6400),
  search_vector tsvector GENERATED ALWAYS AS (to_tsvector('simple'::regconfig,search_text)) STORED,
  FOREIGN KEY (source_id,version) REFERENCES polymatik.evidence_versions(source_id,version),
  UNIQUE (source_id,version,start_char)
);
CREATE INDEX evidence_passage_search ON polymatik.evidence_passages USING gin(search_vector);
CREATE INDEX evidence_source_resource ON polymatik.evidence_sources(resource_id) WHERE state='active';

CREATE FUNCTION polymatik.guard_evidence_storage() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,polymatik AS $$
DECLARE item polymatik.evidence_versions; expected text; document text;
BEGIN
  IF TG_TABLE_NAME='evidence_sources' THEN
    IF TG_OP='UPDATE' THEN
      IF ROW(NEW.source_id,NEW.resource_id,NEW.canonical_uri) IS DISTINCT FROM
         ROW(OLD.source_id,OLD.resource_id,OLD.canonical_uri) THEN
        RAISE EXCEPTION 'Evidence source identity is immutable';
      END IF;
      IF OLD.state='withdrawn' AND NEW.state<>'withdrawn' THEN
        RAISE EXCEPTION 'Withdrawn sources require a separately reviewed recovery';
      END IF;
    END IF;
    IF NEW.state='active' THEN
      -- Serialize resource activation and cap the complete readable snapshot.
      PERFORM 1 FROM polymatik.content_items WHERE id=NEW.resource_id
        AND visibility='public' AND quality_status='reviewed' FOR UPDATE;
      IF NOT FOUND THEN RAISE EXCEPTION 'Evidence needs a reviewed public resource'; END IF;
      IF (SELECT count(*) FROM polymatik.evidence_sources WHERE resource_id=NEW.resource_id
          AND state='active' AND source_id<>NEW.source_id)>=8 THEN
        RAISE EXCEPTION 'Evidence resource source budget exceeded';
      END IF;
    END IF;
  ELSE
    IF TG_OP='UPDATE' THEN RAISE EXCEPTION 'Evidence versions and passages are immutable'; END IF;
    IF TG_TABLE_NAME='evidence_versions' THEN
      IF NOT EXISTS (SELECT 1 FROM polymatik.evidence_sources s WHERE s.source_id=NEW.source_id
        AND s.resource_id=NEW.source_record->>'resource_id'
        AND s.canonical_uri=NEW.source_record->>'canonical_uri') THEN
        RAISE EXCEPTION 'Evidence version source identity mismatch';
      END IF;
    ELSE
      SELECT * INTO STRICT item FROM polymatik.evidence_versions
        WHERE source_id=NEW.source_id AND version=NEW.version FOR UPDATE;
      document:=item.normalized_text;
      expected:=encode(sha256(convert_to(replace(jsonb_build_array(NEW.source_id,
        NEW.version,item.source_record->>'sha256','nfc-lf-v1',NEW.start_char,NEW.end_char)::text,' ',''),'UTF8')),'hex');
      IF NEW.end_char>length(document) OR NEW.passage_id<>expected
        OR NEW.passage_text<>substring(document FROM NEW.start_char+1 FOR NEW.end_char-NEW.start_char)
        OR NEW.line_start<>1+length(left(document,NEW.start_char))-length(replace(left(document,NEW.start_char),E'\n',''))
        OR NEW.line_end<>1+length(left(document,NEW.end_char-1))-length(replace(left(document,NEW.end_char-1),E'\n','')) THEN
        RAISE EXCEPTION 'Evidence passage integrity mismatch';
      END IF;
      IF (SELECT count(*) FROM polymatik.evidence_passages WHERE source_id=NEW.source_id AND version=NEW.version)>=64 THEN
        RAISE EXCEPTION 'Evidence passage budget exceeded';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER evidence_source_guard BEFORE INSERT OR UPDATE ON polymatik.evidence_sources
  FOR EACH ROW EXECUTE FUNCTION polymatik.guard_evidence_storage();
CREATE TRIGGER evidence_version_guard BEFORE INSERT OR UPDATE ON polymatik.evidence_versions
  FOR EACH ROW EXECUTE FUNCTION polymatik.guard_evidence_storage();
CREATE TRIGGER evidence_passage_guard BEFORE INSERT OR UPDATE ON polymatik.evidence_passages
  FOR EACH ROW EXECUTE FUNCTION polymatik.guard_evidence_storage();

ALTER TABLE polymatik.evidence_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE polymatik.evidence_sources FORCE ROW LEVEL SECURITY;
ALTER TABLE polymatik.evidence_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE polymatik.evidence_versions FORCE ROW LEVEL SECURITY;
ALTER TABLE polymatik.evidence_passages ENABLE ROW LEVEL SECURITY;
ALTER TABLE polymatik.evidence_passages FORCE ROW LEVEL SECURITY;
CREATE POLICY evidence_source_reader ON polymatik.evidence_sources FOR SELECT TO polymatik_evidence_reader
  USING (state='active' AND current_version IS NOT NULL AND EXISTS (
    SELECT 1 FROM polymatik.evidence_public_catalog c WHERE c.id=evidence_sources.resource_id));
CREATE POLICY evidence_version_reader ON polymatik.evidence_versions FOR SELECT TO polymatik_evidence_reader
  USING (EXISTS (SELECT 1 FROM polymatik.evidence_sources s
    WHERE s.source_id=evidence_versions.source_id AND s.current_version=evidence_versions.version));
CREATE POLICY evidence_passage_reader ON polymatik.evidence_passages FOR SELECT TO polymatik_evidence_reader
  USING (EXISTS (SELECT 1 FROM polymatik.evidence_versions v
    WHERE v.source_id=evidence_passages.source_id AND v.version=evidence_passages.version));
-- Explicit editorial operator; runtime receives no write policy or privilege.
CREATE POLICY evidence_source_operator ON polymatik.evidence_sources TO neondb_owner USING (true) WITH CHECK (true);
CREATE POLICY evidence_version_operator ON polymatik.evidence_versions TO neondb_owner USING (true) WITH CHECK (true);
CREATE POLICY evidence_passage_operator ON polymatik.evidence_passages TO neondb_owner USING (true) WITH CHECK (true);
REVOKE ALL ON polymatik.evidence_sources,polymatik.evidence_versions,polymatik.evidence_passages FROM PUBLIC,polymatik_app,polymatik_evidence_reader;
GRANT SELECT ON polymatik.evidence_sources,polymatik.evidence_versions,polymatik.evidence_passages TO polymatik_evidence_reader;
REVOKE ALL ON FUNCTION polymatik.guard_evidence_storage() FROM PUBLIC;
