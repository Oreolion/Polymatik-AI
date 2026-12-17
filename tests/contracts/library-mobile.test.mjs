import assert from 'node:assert/strict';
import test from 'node:test';
import { createApi } from '../../apps/api/src/index.ts';
import { createManagedBearerVerifier } from '../../apps/api/src/managed-session.ts';
import {
  formatFeedReason,
  interestBrowseOrder,
  loadMobileAccountLibrary,
  loadMobileFeedPage,
  loadMobileInterests,
  resetMobileInterests,
  saveMobileInterests,
  searchMobileEvidence,
  setMobileAccountSaved,
  setMobileFeedDismissed,
} from '../../apps/mobile/src/account.ts';

/** @typedef {import('../../packages/domain-types/src/catalog-v2.ts').CatalogEntry} CatalogEntry */
/** @typedef {import('../../packages/domain-types/src/account-v2.ts').InterestsV2} InterestsV2 */

const authEnv = {
  NEON_AUTH_BASE_URL:
    'https://ep-test.neonauth.c-2.eu-west-2.aws.neon.tech/neondb/auth',
  AUTH_PUBLIC_ORIGIN: 'https://polymatik-web-preview.remyoreo11.workers.dev',
};

/** @type {readonly CatalogEntry[]} */
const entries = [
  {
    id: 'p-atoms',
    title: 'Atoms in Motion',
    source: 'The Feynman Lectures on Physics',
    publisher: 'Caltech',
    kind: 'Chapter',
    topic: 'Physics',
    secondary_subjects: [],
    url: 'https://www.feynmanlectures.caltech.edu/I_01.html',
    description: 'Introduction to matter and atomic motion.',
    note: 'Volume I · Chapter 1',
    cover: null,
  },
  {
    id: 'm-calculus',
    title: 'The Essence of Calculus',
    source: '3Blue1Brown',
    publisher: '3Blue1Brown',
    kind: 'Video',
    topic: 'Mathematics',
    secondary_subjects: ['Physics'],
    url: 'https://www.youtube.com/watch?v=WUvTyaaNkzM',
    description: 'Visual intuition for derivatives and integrals.',
    note: 'Visual series',
    cover: null,
  },
];

function createAccountTestApi() {
  const activeTokens = new Map([['tok-user-1', 'user-1']]);
  /** @type {Set<string>} */
  const library = new Set(['p-atoms']);
  /** @type {Set<string>} */
  const dismissed = new Set();
  /** @type {InterestsV2} */
  let interests = { status: 'selected', subjects: ['Physics'] };
  /** @type {Map<string, import('../../apps/api/src/feed-storage.ts').StoredBatch>} */
  const batches = new Map();

  const api = createApi({
    log: () => {},
    allowedOrigins: [authEnv.AUTH_PUBLIC_ORIGIN],
    verifyBearer: createManagedBearerVerifier(authEnv, {
      fetch: async (_input, init) => {
        const cookie = new Headers(init?.headers).get('cookie') ?? '';
        const match = /^__Secure-neon-auth\.session_token=([^\s;]+)$/.exec(
          cookie,
        );
        const uid = match ? activeTokens.get(match[1] ?? '') : undefined;
        if (!uid) return Response.json({ user: null, session: null });
        return Response.json({
          user: { id: uid },
          session: {
            userId: uid,
            expiresAt: new Date(Date.now() + 3600_000).toISOString(),
          },
        });
      },
    }),
    libraryV2: {
      async page() {
        return {
          items: [...library].map((id) => ({
            id,
            resource: entries.find((item) => item.id === id) ?? null,
          })),
          next_cursor: null,
        };
      },
      async setSaved(_userId, resourceId, shouldSave) {
        if (!entries.some((item) => item.id === resourceId)) return undefined;
        if (shouldSave) library.add(resourceId);
        else library.delete(resourceId);
        return { id: resourceId, saved: shouldSave };
      },
    },
    interestsV2: {
      async read() {
        return interests;
      },
      async write(_userId, next) {
        interests = next;
        return interests;
      },
      async reset() {
        interests = { status: 'not_started', subjects: [] };
        return interests;
      },
    },
    feedCandidates: async () => ({ items: [...entries], limited: false }),
    feedStorage: {
      async load(userId) {
        return batches.get(userId);
      },
      async batch(userId, seed) {
        const stored = {
          id: '11111111-1111-4111-8111-111111111111',
          fingerprint: seed.fingerprint,
          basis: seed.basis,
          limited: seed.limited,
          expires_at: new Date(Date.now() + 86_400_000).toISOString(),
          items: seed.items.map((item, position) => ({ ...item, position })),
        };
        batches.set(userId, stored);
        return stored;
      },
    },
    feedDismissals: {
      async dismissalPage() {
        return { items: [], next_cursor: null };
      },
      async setDismissed(_userId, resourceId, value) {
        if (value) dismissed.add(resourceId);
        else dismissed.delete(resourceId);
        return { id: resourceId, dismissed: value };
      },
    },
  });

  return {
    api,
    activeTokens,
    library,
    dismissed,
    /** @type {typeof fetch} */
    transport: async (input, init) => api.fetch(new Request(input, init)),
  };
}

test('mobile account Library loads pages, saves/removes via Bearer auth, and fails closed on revoked or bad tokens', async () => {
  const { transport, activeTokens } = createAccountTestApi();
  const options = { baseUrl: 'https://api.test', fetch: transport };

  const initial = await loadMobileAccountLibrary(options, 'tok-user-1');
  assert.equal(initial.status, 'ready');
  assert.deepEqual(
    initial.items.map((item) => item.id),
    ['p-atoms'],
  );

  const saved = await setMobileAccountSaved(
    options,
    'tok-user-1',
    'm-calculus',
    true,
  );
  assert.deepEqual(saved, { status: 'ready', id: 'm-calculus', saved: true });

  const updated = await loadMobileAccountLibrary(options, 'tok-user-1');
  assert.equal(updated.status, 'ready');
  assert.deepEqual(
    updated.items.map((item) => item.id),
    ['p-atoms', 'm-calculus'],
  );

  const removed = await setMobileAccountSaved(
    options,
    'tok-user-1',
    'p-atoms',
    false,
  );
  assert.deepEqual(removed, { status: 'ready', id: 'p-atoms', saved: false });

  // Malformed token fails locally without contacting the API.
  assert.deepEqual(await loadMobileAccountLibrary(options, 'bad; token'), {
    status: 'unauthenticated',
  });

  // Revoked token returns unauthenticated immediately.
  activeTokens.delete('tok-user-1');
  assert.deepEqual(await loadMobileAccountLibrary(options, 'tok-user-1'), {
    status: 'unauthenticated',
  });
});

test('mobile Interests v2 supports owner browse order, 1..5 subject saves, skip, reset, and rejects >5 subjects locally', async () => {
  assert.equal(interestBrowseOrder.length, 14);
  assert.ok(
    !interestBrowseOrder.includes(/** @type {never} */ ('Engineering')),
  );
  assert.deepEqual(interestBrowseOrder.slice(0, 5), [
    'Mathematics',
    'Physics',
    'Computing',
    'Chemistry',
    'Biology',
  ]);

  const { transport } = createAccountTestApi();
  const options = { baseUrl: 'https://api.test', fetch: transport };

  const current = await loadMobileInterests(options, 'tok-user-1');
  assert.deepEqual(current, {
    status: 'ready',
    interests: { status: 'selected', subjects: ['Physics'] },
  });

  const saved = await saveMobileInterests(options, 'tok-user-1', {
    status: 'selected',
    subjects: ['Mathematics', 'Physics'],
  });
  assert.equal(saved.status, 'ready');
  assert.deepEqual(saved.interests.subjects, ['Physics', 'Mathematics']);

  // Over-budget (>5) fails locally before network.
  const tooMany = await saveMobileInterests(options, 'tok-user-1', {
    status: 'selected',
    subjects: [
      'Mathematics',
      'Physics',
      'Computing',
      'Chemistry',
      'Biology',
      'History',
    ],
  });
  assert.deepEqual(tooMany, { status: 'invalid' });

  const reset = await resetMobileInterests(options, 'tok-user-1');
  assert.deepEqual(reset, {
    status: 'ready',
    interests: { status: 'not_started', subjects: [] },
  });
});

test('mobile For you feed returns attributed recommendations and persists set-aside dismissals and Undo', async () => {
  const { transport, dismissed } = createAccountTestApi();
  const options = { baseUrl: 'https://api.test', fetch: transport };

  const feed = await loadMobileFeedPage(options, 'tok-user-1');
  assert.equal(feed.status, 'ready');
  assert.equal(feed.page.items.length, 2);
  assert.equal(feed.page.items[0]?.resource.id, 'p-atoms');
  assert.equal(feed.page.items[0]?.reason.kind, 'interest');
  assert.equal(feed.page.items[0]?.reason.subject, 'Physics');
  assert.equal(
    formatFeedReason(feed.page.items[0].reason),
    'Matches your interest in Physics',
  );

  const hide = await setMobileFeedDismissed(
    options,
    'tok-user-1',
    'p-atoms',
    true,
  );
  assert.deepEqual(hide, { status: 'ready', id: 'p-atoms', dismissed: true });
  assert.ok(dismissed.has('p-atoms'));

  const restore = await setMobileFeedDismissed(
    options,
    'tok-user-1',
    'p-atoms',
    false,
  );
  assert.deepEqual(restore, {
    status: 'ready',
    id: 'p-atoms',
    dismissed: false,
  });
  assert.ok(!dismissed.has('p-atoms'));
});

test('searchMobileEvidence returns validated citations, handles cancellation/unavailability, and rejects invalid questions before network', async () => {
  const sampleEvidence = {
    protocol_version: 'evidence-read-v1',
    resource_id: 'p-atoms',
    status: 'evidence',
    citations: [
      {
        passage_id: 'a'.repeat(64),
        source_id: 'feynman-vol1',
        title: 'Atoms in Motion',
        author: 'Richard P. Feynman',
        url: 'https://www.feynmanlectures.caltech.edu/I_01.html',
        license_label: 'Publisher web edition',
        license_url: null,
        attribution_notice: 'Caltech / Feynman Lectures website.',
        changes_notice: 'Unmodified short quotation.',
        version: 'v1',
        checksum: 'b'.repeat(64),
        normalization_version: 'nfc-lf-v1',
        start: 0,
        end: 120,
        line_start: 1,
        line_end: 3,
        quote:
          'All things are made of atoms, little particles moving in perpetual motion.',
      },
    ],
    retriever_version: 'lexical-overlap-v1',
    limitations: [
      'Quotations are limited to reviewed passages for this single resource.',
    ],
    request_id: '22222222-2222-4222-8222-222222222222',
  };

  let networkCalls = 0;
  const api = createApi({
    log: () => {},
    allowedOrigins: [authEnv.AUTH_PUBLIC_ORIGIN],
    verifyBearer: createManagedBearerVerifier(authEnv, {
      fetch: async (_input, init) => {
        const cookie = new Headers(init?.headers).get('cookie') ?? '';
        if (cookie !== '__Secure-neon-auth.session_token=tok-user-1') {
          return Response.json({ user: null, session: null });
        }
        return Response.json({
          user: { id: 'user-1' },
          session: {
            userId: 'user-1',
            expiresAt: new Date(Date.now() + 3600_000).toISOString(),
          },
        });
      },
    }),
    catalogV2: {
      async page() {
        return { items: [...entries], next_cursor: null };
      },
      async get(id) {
        return entries.find((entry) => entry.id === id);
      },
    },
    evidence: async () =>
      /** @type {import('../../packages/domain-types/src/evidence.ts').EvidenceResponse} */ (
        sampleEvidence
      ),
  });

  const options = {
    baseUrl: 'https://api.test',
    /** @type {typeof fetch} */
    fetch: async (input, init) => {
      networkCalls += 1;
      return api.fetch(new Request(input, init));
    },
  };

  // Empty question fails locally before network.
  assert.deepEqual(
    await searchMobileEvidence(options, 'tok-user-1', {
      resource_id: 'p-atoms',
      query: '   ',
    }),
    { status: 'invalid' },
  );
  assert.equal(networkCalls, 0);

  // Valid question returns strictly validated citations & limitations.
  const ok = await searchMobileEvidence(options, 'tok-user-1', {
    resource_id: 'p-atoms',
    query: 'What are all things made of?',
  });
  assert.equal(ok.status, 'ready');
  assert.equal(ok.response.citations.length, 1);
  assert.equal(
    ok.response.citations[0]?.url,
    'https://www.feynmanlectures.caltech.edu/I_01.html',
  );
  assert.equal(ok.response.limitations.length, 1);

  // Revoked token returns unauthenticated.
  assert.deepEqual(
    await searchMobileEvidence(options, 'tok-revoked', {
      resource_id: 'p-atoms',
      query: 'atoms',
    }),
    { status: 'unauthenticated' },
  );

  // Caller AbortSignal returns aborted cleanly.
  const controller = new AbortController();
  controller.abort();
  assert.deepEqual(
    await searchMobileEvidence(
      options,
      'tok-user-1',
      { resource_id: 'p-atoms', query: 'atoms' },
      controller.signal,
    ),
    { status: 'aborted' },
  );
});
