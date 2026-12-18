import {
  evidenceInput,
  isEvidenceResponse,
  type EvidenceCitation,
  type EvidenceInput,
  type EvidenceResponse,
} from '@polymatik/domain-types/evidence';
import { EvidenceServiceError } from './evidence-gateway.ts';
import type { LibraryConnection } from './library';

const RETRIEVER_VERSION = 'postgres-fts-simple-v1' as const;
const MAX_CITATIONS = 5;
const MAX_CITATIONS_PER_SOURCE = 2;
const MAX_QUOTE_CHARS = 240;
const MAX_QUOTED_CHARS_PER_SOURCE = 1000;

const LIMITATIONS_EVIDENCE = [
  'Quotations are limited to reviewed, rights-cleared passages stored for this single resource.',
  'Excerpts do not replace reading the full original work and do not assess mastery.',
];
const LIMITATIONS_UNAVAILABLE = [
  'No rights-cleared quotation corpus is active for this resource yet.',
  'Open the original source directly to read the full work.',
];
const LIMITATIONS_NO_MATCH = [
  'No stored reviewed passages matched those terms for this single resource.',
  'Try narrower terms from the topic or read the original source directly.',
];

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function buildSimpleTsQuery(query: string): string {
  const terms = [
    ...new Set(query.toLowerCase().match(/[\p{L}\p{N}_]+/gu) ?? []),
  ].slice(0, 32);
  if (terms.length === 0) return '';
  return terms.map((term) => `'${term.replaceAll("'", '')}'`).join(' | ');
}

function truncateQuote(passageText: string): string {
  const chars = [...passageText.trim()];
  if (chars.length <= MAX_QUOTE_CHARS) return chars.join('');
  return `${chars
    .slice(0, MAX_QUOTE_CHARS - 1)
    .join('')
    .trimEnd()}…`;
}

function toCitation(row: Record<string, unknown>): EvidenceCitation | null {
  const sourceRecord = isObject(row.source_record) ? row.source_record : null;
  const rights =
    sourceRecord && isObject(sourceRecord.rights) ? sourceRecord.rights : null;
  if (!sourceRecord || !rights) return null;

  const quote =
    typeof row.passage_text === 'string' ? truncateQuote(row.passage_text) : '';
  if (!quote) return null;

  return {
    passage_id: String(row.passage_id ?? ''),
    source_id: String(row.source_id ?? ''),
    title: String(sourceRecord.title ?? ''),
    author: String(sourceRecord.author ?? ''),
    url: String(sourceRecord.canonical_uri ?? ''),
    license_label: String(rights.license_label ?? ''),
    license_url:
      rights.license_url === null || rights.license_url === undefined
        ? null
        : String(rights.license_url),
    attribution_notice: String(rights.attribution_notice ?? ''),
    changes_notice: String(rights.changes_notice ?? ''),
    version: String(row.version ?? ''),
    checksum: String(sourceRecord.sha256 ?? ''),
    normalization_version: String(row.normalization_version ?? ''),
    start: Number(row.start_char),
    end: Number(row.end_char),
    line_start: Number(row.line_start),
    line_end: Number(row.line_end),
    quote,
  };
}

/**
 * Direct read-only PostgreSQL evidence adapter bound strictly to the restricted
 * `polymatik_evidence_reader` role (`EVIDENCE_HYPERDRIVE`). Never reuses the
 * product `HYPERDRIVE` (`polymatik_app`) binding.
 */
export function postgresEvidenceReader(
  connect: () => Promise<LibraryConnection>,
) {
  return async (
    _subject: string,
    rawInput: EvidenceInput,
    callerSignal: AbortSignal,
  ): Promise<EvidenceResponse> => {
    const input = evidenceInput(rawInput);
    if (!input) throw new EvidenceServiceError(503);
    if (callerSignal.aborted) throw callerSignal.reason ?? new Error('Aborted');

    const tsQuery = buildSimpleTsQuery(input.query);
    if (!tsQuery) throw new EvidenceServiceError(503);

    const requestId = crypto.randomUUID();
    const client = await connect().catch(() => {
      throw new EvidenceServiceError(503);
    });
    try {
      await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
      await client.query("SET LOCAL statement_timeout='4s'");
      await client.query("SET LOCAL lock_timeout='1s'");

      const countRes = await client.query(
        `SELECT COUNT(*)::integer AS active_sources
         FROM polymatik.evidence_sources
         WHERE resource_id = $1 AND state = 'active'`,
        [input.resource_id],
      );
      const activeSources = Number(
        isObject(countRes.rows[0]) ? countRes.rows[0].active_sources : 0,
      );
      if (!Number.isInteger(activeSources) || activeSources < 0) {
        throw new EvidenceServiceError(503);
      }

      if (activeSources === 0) {
        await client.query('COMMIT');
        const empty: EvidenceResponse = {
          protocol_version: 'evidence-read-v1',
          resource_id: input.resource_id,
          status: 'quotation_unavailable',
          citations: [],
          retriever_version: RETRIEVER_VERSION,
          limitations: LIMITATIONS_UNAVAILABLE,
          request_id: requestId,
        };
        if (!isEvidenceResponse(empty, input.resource_id)) {
          throw new EvidenceServiceError(503);
        }
        return empty;
      }

      await client.query(
        "SELECT set_config('polymatik.evidence_query', $1, true)",
        [tsQuery],
      );
      const passageRes = await client.query(
        `WITH q AS (SELECT pg_catalog.to_tsquery('pg_catalog.simple'::regconfig, $2) AS query)
         SELECT p.passage_id, p.source_id, p.version, p.start_char, p.end_char,
                p.line_start, p.line_end, p.passage_text,
                v.source_record, v.normalization_version
         FROM polymatik.evidence_passages p
         JOIN polymatik.evidence_versions v
           ON v.source_id = p.source_id AND v.version = p.version
         JOIN polymatik.evidence_sources s
           ON s.source_id = v.source_id AND s.current_version = v.version
         CROSS JOIN q
         WHERE s.resource_id = $1
           AND s.state = 'active'
           AND p.search_vector @@ q.query
         ORDER BY pg_catalog.ts_rank_cd(p.search_vector, q.query) DESC, p.passage_id ASC
         LIMIT 20`,
        [input.resource_id, tsQuery],
      );
      await client.query('COMMIT');

      const citations: EvidenceCitation[] = [];
      const seenPassages = new Set<string>();
      const sourceUsage = new Map<string, { count: number; quoted: number }>();

      for (const rawRow of passageRes.rows) {
        if (citations.length >= MAX_CITATIONS) break;
        if (!isObject(rawRow)) throw new EvidenceServiceError(503);
        const candidate = toCitation(rawRow);
        if (!candidate || seenPassages.has(candidate.passage_id)) continue;

        const used = sourceUsage.get(candidate.source_id) ?? {
          count: 0,
          quoted: 0,
        };
        const quoteLen = [...candidate.quote].length;
        if (
          used.count >= MAX_CITATIONS_PER_SOURCE ||
          used.quoted + quoteLen > MAX_QUOTED_CHARS_PER_SOURCE
        ) {
          continue;
        }
        seenPassages.add(candidate.passage_id);
        sourceUsage.set(candidate.source_id, {
          count: used.count + 1,
          quoted: used.quoted + quoteLen,
        });
        citations.push(candidate);
      }

      const response: EvidenceResponse = {
        protocol_version: 'evidence-read-v1',
        resource_id: input.resource_id,
        status: citations.length > 0 ? 'evidence' : 'no_evidence',
        citations,
        retriever_version: RETRIEVER_VERSION,
        limitations:
          citations.length > 0 ? LIMITATIONS_EVIDENCE : LIMITATIONS_NO_MATCH,
        request_id: requestId,
      };
      if (!isEvidenceResponse(response, input.resource_id)) {
        throw new EvidenceServiceError(503);
      }
      return response;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      if (callerSignal.aborted) throw error;
      if (error instanceof EvidenceServiceError) throw error;
      throw new EvidenceServiceError(503);
    } finally {
      await client.end();
    }
  };
}

/** Mounts direct PostgreSQL evidence reader ONLY when dedicated EVIDENCE_HYPERDRIVE is bound. */
export function workerEvidenceReader(
  env: object,
  ctx: { waitUntil(promise: Promise<unknown>): void },
) {
  const mode: unknown = Reflect.get(env, 'CATALOG_BACKEND') ?? 'preview';
  const binding: unknown = Reflect.get(env, 'EVIDENCE_HYPERDRIVE');
  const connection: unknown =
    binding && typeof binding === 'object'
      ? Reflect.get(binding, 'connectionString')
      : undefined;
  if (mode !== 'postgres' || typeof connection !== 'string') return undefined;

  return postgresEvidenceReader(async () => {
    const { Client } = await import('pg');
    const client = new Client({
      connectionString: connection,
      connectionTimeoutMillis: 4000,
      query_timeout: 4500,
    });
    try {
      await client.connect();
    } catch (error) {
      await client.end().catch(() => {});
      throw error;
    }
    return {
      query: (sql, values) => client.query(sql, values),
      async end() {
        ctx.waitUntil(
          client
            .end()
            .catch(() =>
              console.error(
                JSON.stringify({ event: 'evidence_cleanup_failed' }),
              ),
            ),
        );
      },
    };
  });
}
