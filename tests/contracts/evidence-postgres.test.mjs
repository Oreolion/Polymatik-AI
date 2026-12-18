import assert from 'node:assert/strict';
import test from 'node:test';
import { createApi } from '../../apps/api/src/index.ts';
import {
  postgresEvidenceReader,
  workerEvidenceReader,
} from '../../apps/api/src/evidence-postgres.ts';
import { isEvidenceResponse } from '../../packages/domain-types/src/evidence.ts';

const HASH_A = 'a'.repeat(64);
const HASH_B = 'b'.repeat(64);
const HASH_C = 'c'.repeat(64);
const HASH_D = 'd'.repeat(64);

const sampleSourceRecord = {
  source_id: 'openstax-phys-7-1',
  resource_id: 'physics-potential',
  title: 'Electric Potential Energy',
  author: 'OpenStax University Physics Volume 2',
  canonical_uri:
    'https://openstax.org/books/university-physics-volume-2/pages/7-1-electric-potential-energy',
  version: 'v1',
  sha256: HASH_D,
  visibility: 'public',
  rights: {
    status: 'approved',
    mode: 'excerpt',
    reference: 'CC BY 4.0 OpenStax',
    license_label: 'CC BY 4.0',
    license_url: 'https://creativecommons.org/licenses/by/4.0/',
    attribution_notice:
      'Access for free at https://openstax.org/books/university-physics-volume-2/pages/1-introduction',
    changes_notice: 'Unmodified short quotation.',
    reviewed_by: 'owner',
    reviewed_on: '2026-12-18',
    max_index_chars: 10000,
    max_quote_chars: 1000,
  },
};

/**
 * @param {{
 *   activeSourceCount?: number;
 *   passageRows?: Record<string, unknown>[];
 *   failQuery?: boolean;
 * }} [options]
 */
function makeFixture({
  activeSourceCount = 1,
  passageRows = [],
  failQuery = false,
} = {}) {
  /** @type {{ sql: string; values: unknown[] }[]} */
  const calls = [];
  let ended = 0;
  const connect = async () => ({
    /** @param {string} sql @param {unknown[]} [values] */
    async query(sql, values = []) {
      calls.push({ sql, values });
      if (failQuery && sql.includes('evidence_passages')) {
        throw new Error('secret-db-internal');
      }
      if (sql.includes('COUNT(*)::integer AS active_sources')) {
        return { rows: [{ active_sources: activeSourceCount }] };
      }
      if (sql.includes('FROM polymatik.evidence_passages')) {
        return { rows: passageRows };
      }
      return { rows: [] };
    },
    async end() {
      ended += 1;
    },
  });
  return { connect, calls, getEnded: () => ended };
}

test('workerEvidenceReader strictly requires dedicated EVIDENCE_HYPERDRIVE and never reuses HYPERDRIVE', () => {
  const ctx = { waitUntil: () => {} };
  assert.equal(workerEvidenceReader({}, ctx), undefined);
  assert.equal(
    workerEvidenceReader(
      {
        CATALOG_BACKEND: 'postgres',
        HYPERDRIVE: { connectionString: 'postgresql://app@db/neondb' },
      },
      ctx,
    ),
    undefined,
  );
  const configured = workerEvidenceReader(
    {
      CATALOG_BACKEND: 'postgres',
      EVIDENCE_HYPERDRIVE: {
        connectionString: 'postgresql://evidence_reader@db/neondb',
      },
    },
    ctx,
  );
  assert.equal(typeof configured, 'function');
});

test('postgresEvidenceReader sets transaction-local FTS query policy, enforces per-source caps, and returns validated EvidenceResponse', async () => {
  const f = makeFixture({
    activeSourceCount: 1,
    passageRows: [
      {
        passage_id: HASH_A,
        source_id: 'openstax-phys-7-1',
        version: 'v1',
        start_char: 0,
        end_char: 120,
        line_start: 1,
        line_end: 3,
        passage_text:
          'Work done by a conservative electric force depends only on the initial and final positions of the charge.',
        source_record: sampleSourceRecord,
        normalization_version: 'nfc-lf-v1',
      },
      {
        passage_id: HASH_B,
        source_id: 'openstax-phys-7-1',
        version: 'v1',
        start_char: 130,
        end_char: 240,
        line_start: 4,
        line_end: 6,
        passage_text:
          'Potential energy decreases when a positive charge moves in the direction of the electric field.',
        source_record: sampleSourceRecord,
        normalization_version: 'nfc-lf-v1',
      },
      {
        // 3rd passage from same source must be capped at 2 citations per source!
        passage_id: HASH_C,
        source_id: 'openstax-phys-7-1',
        version: 'v1',
        start_char: 250,
        end_char: 360,
        line_start: 7,
        line_end: 9,
        passage_text:
          'This third passage exceeds the 2-citation-per-source limit and must be excluded.',
        source_record: sampleSourceRecord,
        normalization_version: 'nfc-lf-v1',
      },
    ],
  });

  const reader = postgresEvidenceReader(f.connect);
  const response = await reader(
    'user-1',
    {
      resource_id: 'physics-potential',
      query: 'How does electric potential energy depend on position?',
    },
    new AbortController().signal,
  );

  assert.ok(isEvidenceResponse(response, 'physics-potential'));
  assert.equal(response.status, 'evidence');
  assert.equal(response.retriever_version, 'postgres-fts-simple-v1');
  assert.equal(response.citations.length, 2);
  assert.equal(response.citations[0]?.license_label, 'CC BY 4.0');
  assert.equal(
    response.citations[0]?.license_url,
    'https://creativecommons.org/licenses/by/4.0/',
  );
  assert.ok(response.limitations.length >= 1);
  assert.equal(f.getEnded(), 1);
  assert.match(f.calls[0]?.sql ?? '', /READ ONLY/);
  assert.ok(
    f.calls.some(
      (entry) =>
        entry.sql.includes("set_config('polymatik.evidence_query'") &&
        String(entry.values[0]).includes("'electric'"),
    ),
  );
});

test('postgresEvidenceReader distinguishes quotation_unavailable from no_evidence and fails closed on DB error', async () => {
  const unavailable = makeFixture({ activeSourceCount: 0 });
  const r1 = await postgresEvidenceReader(unavailable.connect)(
    'user-1',
    { resource_id: 'physics-potential', query: 'electric charge' },
    new AbortController().signal,
  );
  assert.ok(isEvidenceResponse(r1, 'physics-potential'));
  assert.equal(r1.status, 'quotation_unavailable');
  assert.equal(r1.citations.length, 0);
  assert.equal(unavailable.getEnded(), 1);

  const noMatch = makeFixture({ activeSourceCount: 1, passageRows: [] });
  const r2 = await postgresEvidenceReader(noMatch.connect)(
    'user-1',
    { resource_id: 'physics-potential', query: 'quantum chromodynamics' },
    new AbortController().signal,
  );
  assert.ok(isEvidenceResponse(r2, 'physics-potential'));
  assert.equal(r2.status, 'no_evidence');
  assert.equal(r2.citations.length, 0);
  assert.equal(noMatch.getEnded(), 1);

  // Error fails closed through createApi as sanitized 503 without leaking internal message.
  const broken = makeFixture({ activeSourceCount: 1, failQuery: true });
  const api = createApi({
    log: () => {},
    allowedOrigins: ['https://app.test'],
    verifySession: async () => ({
      userId: 'user-1',
      scopes: ['research:read'],
    }),
    catalogV2: {
      async page() {
        return { items: [], next_cursor: null };
      },
      async get(id) {
        return id === 'physics-potential'
          ? {
              id: 'physics-potential',
              title: 'Electric Potential Energy',
              source: 'OpenStax',
              publisher: 'OpenStax',
              kind: 'Chapter',
              topic: 'Physics',
              secondary_subjects: [],
              url: 'https://openstax.org/books/university-physics-volume-2/pages/7-1-electric-potential-energy',
              description: 'Potential energy in electric fields.',
              note: 'OpenStax',
              cover: null,
            }
          : undefined;
      },
    },
    evidence: postgresEvidenceReader(broken.connect),
  });
  const res = await api.fetch(
    new Request('https://api.test/v2/evidence/search', {
      method: 'POST',
      headers: {
        origin: 'https://app.test',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        resource_id: 'physics-potential',
        query: 'electric field',
      }),
    }),
  );
  assert.equal(res.status, 503);
  assert.doesNotMatch(await res.text(), /secret-db-internal/);
  assert.equal(broken.getEnded(), 1);
});
