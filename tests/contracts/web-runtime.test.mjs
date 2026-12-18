import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test, { after, before } from 'node:test';
import ts from 'typescript';
import { resources } from '../../packages/domain-types/src/discovery-preview.ts';
import { subjectBrowseOrder } from '../../packages/domain-types/src/catalog-v2.ts';
import {
  runtimeBackend,
  startApiWorker,
  startWebWorker,
} from '../helpers/local-workers.mjs';
import { startWranglerWorker } from '../helpers/worker-harness.mjs';
import { startExpandedCatalog } from '../helpers/expanded-catalog.mjs';
import { startAccountWebWorker } from '../helpers/account-web-worker.mjs';
import {
  AccountQueueShelf,
  queueLessonHref,
} from '../../apps/web/src/account-queue-shelf.ts';
import { accountQueue } from '../../apps/web/src/account-study.ts';
import { resolveDeviceResources } from '../../apps/web/src/catalog-browser.ts';

let base = new URL(
  process.env.POLYMATIK_WEB_BASE_URL ?? 'http://127.0.0.1:8787',
);
/** @type {{port: number, stop: () => Promise<void>} | undefined} */
let worker;
/** @type {{port: number, stop: () => Promise<void>} | undefined} */
let apiWorker;

before(
  async () => {
    const backend = runtimeBackend(process.env.POLYMATIK_RUNTIME);
    if (process.env.POLYMATIK_WEB_BASE_URL) {
      assert.notEqual(
        backend,
        'miniflare',
        'managed runtime mode cannot use an external Worker',
      );
      return;
    }
    console.log('Web contract runtime:', backend);
    if (backend === 'miniflare') {
      apiWorker = await startApiWorker();
      worker = await startWebWorker(`http://127.0.0.1:${apiWorker.port}`);
      base = new URL(`http://127.0.0.1:${worker.port}`);
      return;
    }
    apiWorker = await startWranglerWorker(
      new URL('../../apps/api/wrangler.jsonc', import.meta.url),
      { env: 'local' },
    );
    assert.ok(apiWorker);
    worker = await startWranglerWorker(
      new URL('../../apps/web/dist/server/wrangler.json', import.meta.url),
      {
        vars: {
          PRODUCT_API_ORIGIN: `http://127.0.0.1:${apiWorker.port}`,
          // This suite exercises unavailable accounts, never the owner's live branch.
          NEON_AUTH_BASE_URL: '',
          NEON_AUTH_COOKIE_SECRET: '',
          AUTH_PUBLIC_ORIGIN: '',
        },
      },
    );
    assert.ok(worker);
    base = new URL(`http://127.0.0.1:${worker.port}`);
  },
  { timeout: 120_000 },
);

after(async () => {
  try {
    await worker?.stop();
  } finally {
    await apiWorker?.stop();
  }
});

test('Google sign-in mark is delivered as a bounded local image asset', async () => {
  const response = await fetch(new URL('/brand/google-g.png', base), {
    signal: AbortSignal.timeout(10000),
  });
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type') ?? '', /^image\/png/);
  const bytes = Buffer.from(await response.arrayBuffer());
  assert.ok(bytes.length > 100 && bytes.length <= 65536);
  assert.deepEqual(
    [...bytes.subarray(0, 8)],
    [137, 80, 78, 71, 13, 10, 26, 10],
  );
  assert.ok(bytes.readUInt32BE(16) > 0 && bytes.readUInt32BE(20) > 0);
});

test('public landing provides a sign-in entry and dedicated registration page without catalog or private data', async () => {
  const home = await (await fetch(new URL('/', base))).text();
  assert.match(home, /href="\/sign-in"/);
  assert.ok(home.includes('Sign in'));
  const response = await fetch(
    new URL('/sign-in?next=https://example.org/', base),
  );
  assert.equal(response.status, 200);
  const html = await response.text();
  for (const text of [
    'Sign in or create an account',
    'Preparing secure sign-in',
    'Keep exploring',
    'Your account Library is private',
  ])
    assert.ok(html.includes(text), text);
  assert.ok(!html.includes('alice@example.test'));
  assert.ok(!html.includes('href="https://example.org/"'));
});

test('built web renders catalog and detail through its service binding with public-network access denied', async () => {
  console.log(
    'Service-binding test runtime: Miniflare/workerd; real local API Worker, no public-network fallback.',
  );
  const api = await startApiWorker();
  let web;
  let publicCalls = 0;
  let available = true;
  /** @type {string[]} */ const paths = [];
  const origin = 'https://polymatik-api-preview.remyoreo11.workers.dev';
  try {
    web = await startWebWorker(
      `http://127.0.0.1:${api.port}`,
      {
        PRODUCT_API_ORIGIN: origin,
      },
      {
        serviceBindings: {
          PRODUCT_API: async (request) => {
            const target = new URL(request.url);
            assert.equal(target.origin, origin);
            paths.push(target.pathname);
            if (!available) return Response.json({}, { status: 503 });
            return fetch(
              `http://127.0.0.1:${api.port}${target.pathname}${target.search}`,
              {
                method: request.method,
                headers: request.headers,
                signal: request.signal,
                redirect: 'manual',
              },
            );
          },
        },
        outboundService: async () => {
          publicCalls++;
          throw new Error('Public network disabled in binding test.');
        },
      },
    );
    const home = await (
      await fetch(`${web.origin}/`, { signal: AbortSignal.timeout(10000) })
    ).text();
    for (const resource of resources) assert.ok(home.includes(resource.title));
    const detail = await fetch(`${web.origin}/resource/atoms`, {
      signal: AbortSignal.timeout(10000),
    });
    assert.equal(detail.status, 200);
    const html = await detail.text();
    assert.ok(html.includes('Atoms in Motion'));
    assert.ok(html.includes('About this resource'));
    assert.ok(html.includes(resources[0].url));
    assert.ok(paths.includes('/v1/resources'));
    assert.ok(paths.includes('/v1/resources/atoms'));
    available = false;
    const outage = await (
      await fetch(`${web.origin}/resource/atoms`, {
        signal: AbortSignal.timeout(10000),
      })
    ).text();
    assert.ok(outage.includes('This resource is unavailable'));
    assert.ok(!outage.includes('About this resource'));
    assert.equal(
      publicCalls,
      0,
      'failed service calls never fall back to a public host',
    );
  } finally {
    try {
      await web?.stop();
    } finally {
      await api.stop();
    }
  }
});

test('configured expanded account BFF uses the real built Worker and mocked Neon/storage with private page and mutation contracts', async () => {
  console.log(
    'Configured account test runtime: Miniflare/workerd; deterministic Neon and storage doubles.',
  );
  const fixture = await startAccountWebWorker();
  try {
    const libraryShell = await fetch(`${fixture.origin}/library`);
    assert.equal(libraryShell.status, 200);
    const libraryHtml = await libraryShell.text();
    for (const text of [
      'Account Library',
      'Browser saves',
      'Opening your account',
      'Saving records curiosity',
    ])
      assert.ok(libraryHtml.includes(text), text);
    assert.ok(!libraryHtml.includes('alice@example.test'));
    assert.ok(
      !libraryHtml.includes('Open next lesson'),
      'private queue is not embedded in the anonymous server shell',
    );
    const accountDetail = await (
      await fetch(`${fixture.origin}/resource/fixture-0?from=account-library`)
    ).text();
    assert.ok(
      accountDetail
        .replace(/<!--[\s\S]*?-->/g, '')
        .includes('Back to account Library'),
    );
    assert.ok(accountDetail.includes('Save in this browser'));
    assert.ok(accountDetail.includes('Checking account saving'));
    for (const text of [
      'Look closer.',
      'READ WITH A QUESTION',
      'Checking research access',
    ])
      assert.ok(accountDetail.includes(text), text);
    const welcome = await fetch(`${fixture.origin}/onboarding`);
    assert.equal(welcome.status, 200);
    const welcomeHtml = await welcome.text();
    for (const text of [
      'Let curiosity',
      'Checking your account',
      'edit your choices in Profile',
      'Browse the collection',
    ])
      assert.ok(welcomeHtml.includes(text), text);
    assert.ok(!welcomeHtml.includes('alice@example.test'));
    assert.equal(
      fixture.api.interests.size,
      0,
      'rendering welcome never writes preferences',
    );
    /** @param {string} path @param {string} [method] @param {unknown} [body] @param {string} [user] @param {string} [expected] */
    const call = (
      path,
      method = 'GET',
      body,
      user = 'alice',
      expected = user,
    ) =>
      fetch(`${fixture.origin}${path}`, {
        method,
        headers: {
          origin: fixture.origin,
          cookie: `__Secure-neon-auth.session_token=${user}`,
          'x-polymatik-account': expected,
          ...(body ? { 'content-type': 'application/json' } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
        signal: AbortSignal.timeout(10000),
      });
    const auth = await call('/api/auth/get-session');
    const studyVideo = fixture.api.resources.find(
      (r) => r.kind === 'Video' && r.id !== 'fixture-6',
    );
    assert.ok(studyVideo);
    const studyPath = `/api/account/v2/study/notes/${studyVideo.id}`;
    const studyNote = {
      text: 'Private built-Worker study note.',
      seconds: 95,
      watched: true,
      practiced: false,
    };
    const createdStudy = await call(studyPath, 'PUT', {
      expected_revision: null,
      note: studyNote,
    });
    assert.equal(createdStudy.status, 200);
    const savedStudy = await createdStudy.json();
    assert.deepEqual(savedStudy.note, studyNote);
    assert.equal(
      (
        await call(studyPath, 'PUT', {
          expected_revision: null,
          note: studyNote,
        })
      ).status,
      409,
    );
    assert.deepEqual(
      await (await call(studyPath, 'GET', undefined, 'bob')).json(),
      { revision: null, note: null },
    );
    assert.equal(
      (await call(studyPath, 'GET', undefined, 'alice', 'bob')).status,
      409,
    );
    const removedStudy = await call(studyPath, 'PUT', {
      expected_revision: savedStudy.revision,
      note: null,
    });
    assert.equal(removedStudy.status, 200);
    assert.equal(
      (
        await call(studyPath, 'PUT', {
          expected_revision: savedStudy.revision,
          note: studyNote,
        })
      ).status,
      409,
    );
    const storedQueue = await call('/api/account/v2/study/queue', 'PUT', {
      expected_revision: null,
      ids: [studyVideo.id],
    });
    assert.equal(storedQueue.status, 200);
    assert.deepEqual((await storedQueue.json()).ids, [studyVideo.id]);
    const videoStudyHtml = await (
      await fetch(`${fixture.origin}/resource/${studyVideo.id}`)
    ).text();
    assert.ok(videoStudyHtml.includes('Private account study'));
    assert.ok(videoStudyHtml.includes('Open Watch later in Library'));
    assert.ok(!videoStudyHtml.includes(studyNote.text));
    /** @type {typeof fetch} */
    const shelfFetch = (input, init) => {
      assert.equal(typeof input, 'string');
      assert.ok(
        typeof input === 'string' &&
          input.startsWith('/') &&
          !input.startsWith('//'),
      );
      const headers = new Headers(init?.headers);
      if (String(input).startsWith('/api/account/')) {
        headers.set('cookie', '__Secure-neon-auth.session_token=alice');
        headers.set('origin', fixture.origin);
      }
      return fetch(new URL(String(input), fixture.origin), {
        ...init,
        headers,
      });
    };
    const services = {
      queue: (
        /** @type {import('../../packages/domain-types/src/study.ts').QueueUpdate | undefined} */ update,
        /** @type {Parameters<typeof accountQueue>[1]} */ options,
      ) => accountQueue(update, { ...options, fetch: shelfFetch }),
      resolve: (
        /** @type {readonly string[]} */ ids,
        /** @type {AbortSignal | undefined} */ signal,
      ) => resolveDeviceResources(ids, signal, shelfFetch),
    };
    const shelf = new AccountQueueShelf('alice', () => {}, services);
    const wrongAccount = new AccountQueueShelf('bob', () => {}, services);
    try {
      await shelf.load();
      assert.equal(shelf.snapshot.phase, 'ready');
      assert.equal(shelf.snapshot.rows[0]?.resource?.id, studyVideo.id);
      const row = shelf.snapshot.rows[0];
      assert.ok(row);
      assert.equal(
        queueLessonHref(row),
        `/resource/${studyVideo.id}?from=account-library#resource-video`,
      );
      const priorNote = await (await call(studyPath)).json();
      await shelf.change(studyVideo.id, 'remove');
      assert.deepEqual(shelf.snapshot.queue?.ids, []);
      assert.deepEqual(
        await (await call(studyPath)).json(),
        priorNote,
        'queue removal must preserve the independently stored note/tombstone',
      );
      await wrongAccount.load();
      assert.equal(wrongAccount.snapshot.phase, 'blocked');
      assert.equal(wrongAccount.snapshot.queue, null);
      assert.deepEqual(wrongAccount.snapshot.rows, []);
    } finally {
      shelf.dispose();
      wrongAccount.dispose();
    }
    assert.equal(auth.status, 200);
    assert.equal((await auth.json()).user.id, 'alice');
    const me = await call('/api/account/me');
    assert.equal(me.status, 200);
    assert.equal((await me.json()).user_id, 'alice');
    const evidenceBody = { resource_id: 'fixture-0', query: 'synthetic' };
    const unavailableEvidence = await call(
      '/api/account/evidence',
      'POST',
      evidenceBody,
    );
    assert.equal(unavailableEvidence.status, 503);
    assert.equal(unavailableEvidence.headers.get('cache-control'), 'no-store');
    assert.equal(
      (await call('/api/account/evidence', 'POST', evidenceBody, 'forged'))
        .status,
      401,
    );
    assert.equal(
      (
        await call(
          '/api/account/evidence',
          'POST',
          evidenceBody,
          'bob',
          'alice',
        )
      ).status,
      409,
    );
    assert.equal(
      (
        await call('/api/account/evidence', 'POST', {
          ...evidenceBody,
          user_id: 'bob',
        })
      ).status,
      422,
    );
    assert.equal(
      (
        await fetch(`${fixture.origin}/api/account/evidence`, {
          method: 'POST',
          headers: {
            origin: 'https://foreign.test',
            'content-type': 'application/json',
          },
          body: JSON.stringify(evidenceBody),
        })
      ).status,
      403,
    );
    const defaultLibrary = await (await call('/api/account/v2/library')).json();
    assert.equal(defaultLibrary.items.length, 7);
    assert.equal(defaultLibrary.next_cursor, null);
    const first = await call('/api/account/v2/library?limit=5');
    assert.equal(first.status, 200);
    const page = await first.json();
    assert.equal(page.items.length, 5);
    assert.ok(page.next_cursor);
    const second = await (
      await call(`/api/account/v2/library?cursor=${page.next_cursor}`)
    ).json();
    assert.equal(second.items.length, 2);
    assert.deepEqual(second.items[1], { id: 'fixture-6', resource: null });
    assert.equal(
      (await call('/api/account/v2/library', 'GET', undefined, 'bob', 'alice'))
        .status,
      409,
    );
    assert.equal(
      (await call('/api/account/v2/library', 'GET', undefined, 'forged'))
        .status,
      401,
    );
    const change = await call('/api/account/v2/library/fixture-9', 'PUT');
    assert.equal(change.status, 200);
    assert.deepEqual(await change.json(), { id: 'fixture-9', saved: true });
    const interests = await call('/api/account/v2/interests', 'PUT', {
      status: 'selected',
      subjects: ['Politics', 'History', 'Art', 'Metaphysics', 'Chemistry'],
    });
    assert.equal(interests.status, 200);
    assert.deepEqual(await interests.json(), {
      status: 'selected',
      subjects: ['Chemistry', 'Art', 'Metaphysics', 'Politics', 'History'],
    });
    const fiveRead = await call('/api/account/v2/interests');
    assert.deepEqual((await fiveRead.json()).subjects, [
      'Chemistry',
      'Art',
      'Metaphysics',
      'Politics',
      'History',
    ]);
    assert.equal(
      (
        await call('/api/account/v2/interests', 'PUT', {
          status: 'selected',
          subjects: [
            'Physics',
            'Mathematics',
            'Computing',
            'Biology',
            'Psychology',
            'Philosophy',
          ],
        })
      ).status,
      422,
    );
    const capacityWelcome = await (
      await fetch(`${fixture.origin}/onboarding`)
    ).text();
    assert.match(
      capacityWelcome.replace(/<[^>]*>/g, ''),
      /Choose up to\s+5 subjects/,
    );
    const readSelection = (body = {}) =>
      fetch(`${fixture.origin}/api/account/v2/feed`, {
        method: 'POST',
        headers: {
          origin: fixture.origin,
          'content-type': 'application/json',
          cookie: 'neon-auth.session_token=alice',
          'x-polymatik-account': 'alice',
        },
        body: JSON.stringify(body),
      });
    const selection = await readSelection();
    assert.equal(selection.status, 200);
    /** @type {import('../../packages/domain-types/src/feed.ts').FeedPage} */
    const noMatches = await selection.json();
    assert.equal(noMatches.basis, 'no_matches');
    assert.equal(noMatches.items.length, 10);
    assert.ok(noMatches.items.every((item) => item.reason.kind === 'explore'));
    assert.equal(selection.headers.get('cache-control'), 'no-store');
    await call('/api/account/v2/interests', 'PUT', {
      status: 'selected',
      subjects: ['Physics', 'Mathematics', 'Computing', 'Chemistry', 'Art'],
    });
    assert.ok(noMatches.next_cursor);
    assert.equal(
      (await readSelection({ cursor: noMatches.next_cursor })).status,
      409,
    );
    /** @type {import('../../packages/domain-types/src/feed.ts').FeedPage} */
    const matching = await (await readSelection()).json();
    assert.equal(matching.basis, 'interests');
    assert.ok(matching.items.some((item) => item.reason.subject === 'Physics'));
    assert.ok(matching.next_cursor);
    /** @type {import('../../packages/domain-types/src/feed.ts').FeedPage} */
    const continued = await (
      await readSelection({ cursor: matching.next_cursor })
    ).json();
    const priorIds = new Set(matching.items.map((item) => item.resource.id));
    assert.ok(continued.items.every((item) => !priorIds.has(item.resource.id)));
    const storedWrites = fixture.api.feedBatches.writes();
    assert.deepEqual(await (await readSelection()).json(), matching);
    assert.equal(
      fixture.api.feedBatches.writes(),
      storedWrites,
      'a fresh BFF request reuses the private account batch',
    );
    assert.equal(
      (await call('/api/account/v2/feed', 'POST', {}, 'bob', 'alice')).status,
      409,
    );
    assert.equal(
      (await call('/api/account/v2/feed', 'POST', {}, 'forged')).status,
      401,
    );
    const setAside = await call(
      '/api/account/v2/feed/dismissals/fixture-0',
      'PUT',
    );
    assert.equal(setAside.status, 200);
    assert.deepEqual(await setAside.json(), {
      id: 'fixture-0',
      dismissed: true,
    });
    const ownDismissals = await call('/api/account/v2/feed/dismissals');
    assert.equal(ownDismissals.headers.get('cache-control'), 'no-store');
    assert.deepEqual(
      (await ownDismissals.json()).items.map(
        (/** @type {{id:string}} */ item) => item.id,
      ),
      ['fixture-0'],
    );
    assert.deepEqual(
      await (
        await call('/api/account/v2/feed/dismissals', 'GET', undefined, 'bob')
      ).json(),
      { items: [], next_cursor: null },
    );
    assert.equal(
      (
        await call(
          '/api/account/v2/feed/dismissals/fixture-0',
          'DELETE',
          undefined,
          'bob',
          'alice',
        )
      ).status,
      409,
    );
    const afterDismissal = await (await readSelection()).json();
    assert.ok(
      afterDismissal.items.every(
        (/** @type {{resource:{id:string}}} */ item) =>
          item.resource.id !== 'fixture-0',
      ),
    );
    assert.equal(
      (await call('/api/account/v2/feed/dismissals?user_id=bob')).status,
      422,
    );
    assert.deepEqual(
      await (
        await call('/api/account/v2/feed/dismissals/fixture-0', 'DELETE')
      ).json(),
      { id: 'fixture-0', dismissed: false },
    );
    const forYouHtml = await (
      await fetch(`${fixture.origin}/?feed=for-you`)
    ).text();
    assert.ok(forYouHtml.includes('Opening your account'));
    assert.ok(!forYouHtml.includes('alice@example.test'));
    const skipped = { status: 'skipped', subjects: [] };
    assert.deepEqual(
      await (await call('/api/account/v2/interests', 'PUT', skipped)).json(),
      skipped,
    );
    assert.deepEqual(
      await (await call('/api/account/v2/interests')).json(),
      skipped,
    );
    const resumed = {
      status: 'selected',
      subjects: ['Mathematics', 'Philosophy'],
    };
    assert.deepEqual(
      await (await call('/api/account/v2/interests', 'PUT', resumed)).json(),
      resumed,
    );
    assert.deepEqual(
      await (await call('/api/account/v2/interests')).json(),
      resumed,
    );
    assert.equal(
      (
        await call('/api/account/v2/interests', 'PUT', {
          status: 'selected',
          subjects: [
            'Physics',
            'Mathematics',
            'Computing',
            'Biology',
            'Psychology',
            'Philosophy',
          ],
        })
      ).status,
      422,
    );
    assert.equal(
      (await call('/api/account/v2/interests', 'PUT', skipped, 'bob', 'alice'))
        .status,
      409,
    );
    assert.deepEqual(
      await (await call('/api/account/v2/interests')).json(),
      resumed,
    );
    assert.deepEqual(
      await (
        await call('/api/account/v2/interests', 'GET', undefined, 'bob')
      ).json(),
      { status: 'not_started', subjects: [] },
    );
    assert.equal(fixture.api.interests.has('bob'), false);
    assert.equal(
      (
        await fetch(`${fixture.origin}/api/account/v2/library/fixture-9`, {
          method: 'DELETE',
          headers: {
            origin: 'https://evil.test',
            cookie: 'neon-auth.session_token=alice',
          },
        })
      ).status,
      403,
    );
    assert.ok(fixture.api.saves.get('alice')?.has('fixture-9'));
    fixture.api.active.delete('alice');
    assert.equal(
      (await call('/api/account/v2/library')).status,
      401,
      'revocation is not concealed by cached UI or a device fallback',
    );
  } finally {
    await fixture.stop();
  }
});

test('Learn stays unpublished by default and a server-enabled draft renders source-backed activities without account data', async () => {
  assert.equal(
    (await fetch(new URL('/learn?LEARNING_PATH_PREVIEW=draft-v1', base)))
      .status,
    404,
  );
  const api = await startExpandedCatalog();
  const video = api.items[4];
  assert.ok(video);
  video.id = 'math-calculus';
  video.cover = null;
  api.setAvailable(false);
  let preview;
  try {
    preview = await startWebWorker(api.origin, {
      LEARNING_PATH_PREVIEW: 'draft-v1',
      PRODUCT_CATALOG_VERSION: 'v2',
    });
    const response = await fetch(`${preview.origin}/learn`);
    assert.equal(response.status, 200);
    const html = await response.text();
    for (const label of [
      'From a rule to a moving world',
      'human curriculum review pending',
      'Follow the source',
      'A small check, not a score',
      'Keep progress in this browser',
      'YOUR LEARNING DESK',
      'Continue this path',
      'Ideas to revisit',
      'Connected ideas in this path',
      'Your reflection or question',
      'Keep this idea on my review list',
      'Download learning record',
      'Reset step progress',
      'Review flagged ideas',
      'Review whole path',
      'Open account sync',
      'Mathematics',
      'Physics',
    ])
      assert.ok(html.includes(label), label);
    assert.match(html, /name="robots"[^>]*content="[^"]*noindex/);
    assert.ok(
      html.includes(
        'openstax.org/books/precalculus-2e/pages/1-1-functions-and-function-notation',
      ),
    );
    assert.ok(!html.includes('<iframe'));
    assert.ok(!html.includes('alice@example.test'));
    const unavailable = await (
      await fetch(`${preview.origin}/learn?step=accumulation`)
    ).text();
    assert.ok(unavailable.includes('catalog video is unavailable'));
    api.setAvailable(true);
    const source = await fetch(`${api.origin}/v2/resources/math-calculus`);
    assert.equal(
      source.status,
      200,
      'the synthetic catalog lesson is independently valid',
    );
    const available = await (
      await fetch(`${preview.origin}/learn?step=accumulation`)
    ).text();
    assert.ok(
      available.includes('href="/resource/math-calculus?from=discover"'),
    );
    const home = await (await fetch(`${preview.origin}/`)).text();
    assert.ok(home.includes('href="/learn"'));
    const diagram = await (
      await fetch(`${preview.origin}/learn?step=smaller-windows`)
    ).text();
    assert.ok(diagram.includes('Same curve, smaller window'));
    assert.ok(diagram.includes('Limiting rate'));
  } finally {
    await preview?.stop();
    await api.stop();
  }
});

test('expanded web SSR and same-origin pages use the browse taxonomy, canonical detail and bounded independent reads', async () => {
  const api = await startExpandedCatalog();
  /** @type {{port:number;stop:()=>Promise<void>}|undefined} */
  let expanded;
  try {
    expanded =
      runtimeBackend(process.env.POLYMATIK_RUNTIME) === 'miniflare'
        ? await startWebWorker(api.origin, { PRODUCT_CATALOG_VERSION: 'v2' })
        : await startWranglerWorker(
            new URL(
              '../../apps/web/dist/server/wrangler.json',
              import.meta.url,
            ),
            {
              vars: {
                PRODUCT_API_ORIGIN: api.origin,
                PRODUCT_CATALOG_VERSION: 'v2',
                NEON_AUTH_BASE_URL: '',
                NEON_AUTH_COOKIE_SECRET: '',
                AUTH_PUBLIC_ORIGIN: '',
              },
            },
          );
    assert.ok(expanded);
    const origin = `http://127.0.0.1:${expanded.port}`;
    const home = await fetch(origin, { signal: AbortSignal.timeout(30000) });
    assert.equal(home.status, 200);
    const html = await home.text();
    for (const text of [
      'Fixture learning resource 0',
      'Biology',
      'Psychology',
      'Philosophy',
      'Sociology',
      'Chemistry',
      'Art',
      'Metaphysics',
      'Politics',
      'History',
      'Literature',
      'Economics',
      'Collection pages',
      'Next page',
      'on this page',
    ])
      assert.ok(html.includes(text), text);
    assert.ok(html.includes('Fixture learning resource 9'));
    assert.ok(!html.includes('Fixture learning resource 10'));
    const videoHtml = await (
      await fetch(`${origin}/?kind=Video`, {
        signal: AbortSignal.timeout(10000),
      })
    ).text();
    assert.ok(videoHtml.includes('Fixture learning resource 4'));
    assert.ok(!videoHtml.includes('Fixture learning resource 0'));
    assert.match(videoHtml, /value="Video" selected/);
    assert.ok(videoHtml.includes('Filter by content type'));
    const intersectionHtml = await (
      await fetch(`${origin}/?subject=Computing&kind=Article`)
    ).text();
    assert.ok(intersectionHtml.includes('Fixture learning resource 2'));
    assert.ok(intersectionHtml.includes('Fixture learning resource 9'));
    assert.ok(!intersectionHtml.includes('Fixture learning resource 4'));
    const contextualDetail = await (
      await fetch(
        `${origin}/resource/fixture-4?from=discover&kind=Video&feed=for-you&q=`,
      )
    ).text();
    const backLinks = [...contextualDetail.matchAll(/href="([^"]+)"/g)].map(
      (match) => match[1]?.replaceAll('&amp;', '&'),
    );
    assert.ok(
      backLinks.some(
        (href) => href === '/?kind=Video&q=&feed=for-you#discover',
      ),
      'resource back link preserves validated format and selection scope',
    );
    for (const region of [
      html.match(/aria-label="Filter by subject"[\s\S]*?<\/div>/)?.[0],
      html.match(/class="subject-index"[\s\S]*?<\/div>/)?.[0],
    ]) {
      assert.ok(region, 'feed filter and collection index are present');
      let previous = -1;
      for (const subject of subjectBrowseOrder) {
        const position = region.indexOf(`>${subject}<`);
        assert.ok(
          position > previous,
          `${subject} follows the requested browse order`,
        );
        previous = position;
      }
    }
    assert.ok(html.includes('class="index-number">10</span>'));
    assert.ok(!html.includes('class="index-number">010</span>'));
    const engineering = await (
      await fetch(`${origin}/api/catalog?subject=Engineering`)
    ).json();
    assert.deepEqual(
      engineering.items,
      [],
      'engineering remains honestly empty without reviewed content',
    );
    assert.ok(
      html.includes('class="resource-art-window"'),
      'cover footer is clipped in the shared presentation',
    );
    assert.ok(
      !html.includes('class="resource-margin"'),
      'resource cards do not imply catalog positions',
    );
    for (const path of ['/api/account/v2/library', '/api/account/v2/interests'])
      assert.equal(
        (await fetch(`${origin}${path}`)).status,
        503,
        'expanded private route exists and has no unconfigured fallback',
      );
    assert.equal(
      (
        await fetch(`${origin}/api/account/v2/library/atoms`, {
          method: 'PUT',
          headers: { origin: 'https://evil.test' },
        })
      ).status,
      403,
    );
    const first = await (
      await fetch(`${origin}/api/catalog`, {
        signal: AbortSignal.timeout(10000),
      })
    ).json();
    assert.equal(first.items.length, 10);
    assert.ok(first.nextCursor);
    const second = await (
      await fetch(`${origin}/api/catalog?cursor=${first.nextCursor}`, {
        signal: AbortSignal.timeout(10000),
      })
    ).json();
    assert.equal(second.items.length, 1);
    assert.equal(second.items[0].id, 'fixture-10');
    const detail = await fetch(`${origin}/resource/fixture-alias`, {
      signal: AbortSignal.timeout(10000),
    });
    assert.equal(detail.status, 200);
    const markup = await detail.text();
    assert.ok(markup.includes('class="resource-art-window"'));
    for (const text of [
      'Fixture learning resource 5',
      'Book',
      'Test publisher',
      'About this resource',
      'Synthetic concept illustration 5.',
    ])
      assert.ok(markup.includes(text), text);
    assert.equal(
      (await fetch(`${origin}/resource/unknown-fixture`)).status,
      404,
      'v2 identity is resolved outside the loading boundary',
    );
    const saved = await (
      await fetch(`${origin}/api/catalog/fixture-10`, {
        signal: AbortSignal.timeout(10000),
      })
    ).json();
    assert.equal(saved.resource.id, 'fixture-10');
    // Exercise actual built presentation with explicit synthetic hosting paths.
    const embedded = api.items[4],
      external = api.items[10];
    assert.ok(embedded && external);
    embedded.url = 'https://www.youtube.com/watch?v=WUvTyaaNkzM';
    embedded.cover = null;
    external.kind = 'Video';
    external.cover = null;
    external.url = 'https://oyc.yale.edu/physics/phys-200/lecture-3';
    /** @type {[string,string][]} */
    const videoCases = [
      ['fixture-4', 'Load YouTube player'],
      ['fixture-10', 'Watch at Test publisher'],
    ];
    for (const [id, action] of videoCases) {
      const video = await fetch(`${origin}/resource/${id}?from=library`);
      assert.equal(video.status, 200);
      const videoHtml = await video.text();
      assert.ok(videoHtml.replace(/<[^>]*>/g, '').includes(action));
      assert.ok(videoHtml.includes('PAUSE &amp; CONSIDER'));
      for (const label of [
        'Your lesson notes',
        'Keep notes in this browser',
        'Download notes',
        'Manual timestamp',
        'Watch later',
        'Add this lesson',
        'I watched this lesson',
        'I tried an exercise or explanation',
      ])
        assert.ok(videoHtml.includes(label), label);
      assert.ok(videoHtml.includes('Anyone using this browser'));
      assert.match(videoHtml, /<textarea[^>]*disabled/);
      assert.ok(
        !videoHtml.includes('youtube.com/iframe_api'),
        'no player SDK is loaded at render',
      );
      assert.ok(
        videoHtml.replace(/<[^>]*>/g, '').includes('Back to browser saves'),
      );
      assert.ok(
        !videoHtml.includes('<iframe'),
        'SSR does not contact a player before user intent',
      );
      assert.ok(
        !videoHtml.includes('i.ytimg.com'),
        'no remote thumbnail request',
      );
    }
    const poem = await (await fetch(`${origin}/resource/fixture-6`)).text();
    assert.ok(poem.includes('Poem'));
    assert.ok(poem.includes('Read once for the whole'));
    api.setAvailable(false);
    const unavailable = await fetch(`${origin}/resource/fixture-5`);
    assert.equal(unavailable.status, 200);
    assert.ok((await unavailable.text()).includes('unavailable right now'));
    assert.equal(
      (
        await fetch(`${origin}/api/catalog`, {
          signal: AbortSignal.timeout(10000),
        })
      ).status,
      503,
    );
  } finally {
    await expanded?.stop();
    await api.stop();
  }
});
assert.equal(base.protocol, 'http:');
assert.ok(
  ['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname),
  'Contract tests target a local Worker only',
);

/** @param {string} path @param {RequestInit} [options] */
const request = (path, options = {}) =>
  fetch(new URL(path, base), {
    ...options,
    signal: options.signal ?? AbortSignal.timeout(10_000),
  });

/** @param {string} html Resource pages retain usable navigation in every state. */
function assertResourceShell(html) {
  const markup = html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '');
  assert.ok(markup.includes('class="atlas-app"'), 'shared Living Atlas shell');
  assert.ok(markup.includes('Skip to content'));
  assert.ok(markup.includes('id="main-content"'));
  for (const view of ['discover', 'library'])
    assert.ok(markup.includes(`href="/#${view}"`), `${view} is reachable`);
  assert.ok(markup.includes('aria-label="Switch to dark appearance"'));
  for (const anchor of markup.matchAll(
    /<a\b[^>]*href="(?:\/#(?:discover|search|library)|\/profile)"[^>]*>/g,
  ))
    assert.ok(
      !anchor[0].includes('aria-current="page"'),
      'a collection destination must not claim to be the resource page',
    );
  assert.match(
    markup,
    /<a\b[^>]*aria-current="page"[^>]*href="#resource-(?:detail|state)-title"/,
  );
  const target = markup.match(/aria-current="page"[^>]*href="#([^"]+)"/)?.[1];
  assert.ok(
    target && markup.includes(`id="${target}"`),
    'breadcrumb target exists in success and recovery states',
  );
}

test('SSR includes request-specific data in initial HTML and a client-component boundary', async (t) => {
  /** @param {string} requestMarker @param {number} timeoutMs @param {string} label */
  async function readSsr(requestMarker, timeoutMs, label) {
    const started = performance.now();
    let stage = 'response headers';
    try {
      const response = await request('/dev/runtime', {
        headers: { 'x-spike-request': requestMarker },
        signal: AbortSignal.timeout(timeoutMs),
      });
      assert.equal(response.status, 200);
      stage = 'HTML body';
      const html = await response.text();
      t.diagnostic(
        `${label}: ${Math.round(performance.now() - started)}ms; deadline ${timeoutMs}ms`,
      );
      return html;
    } catch (error) {
      t.diagnostic(
        `${label} failed during ${stage} after ${Math.round(performance.now() - started)}ms; deadline ${timeoutMs}ms`,
      );
      throw error;
    }
  }
  const marker = randomUUID();
  // First SSR can load the local Worker's lazy module graph. Its separate,
  // bounded allowance is not a production latency target; no request is retried.
  const html = await readSsr(marker, 30_000, 'first SSR');
  assert.ok(html.includes(marker), 'request marker is rendered on the server');
  assert.ok(html.includes('data-testid="counter"'));
  assert.ok(html.includes('Polymatik AI'));
  const bootstrap = html.match(
    /<script\b[^>]*id="appearance-bootstrap"[^>]*>([\s\S]*?)<\/script>/,
  );
  assert.ok(
    bootstrap,
    'saved appearance is restored by a parser-blocking head script',
  );
  assert.ok(html.indexOf(bootstrap[0]) < html.indexOf('<body'));
  assert.ok(
    !/\b(async|defer|src)=/.test(
      bootstrap[0].slice(0, bootstrap[0].indexOf('>')),
    ),
  );
  assert.ok(bootstrap[1]);
  assert.ok(bootstrap[1].includes('localStorage'));
  const secondHtml = await readSsr('second-request', 10_000, 'repeat SSR');
  assert.ok(secondHtml.includes('second-request'));
  assert.ok(
    !secondHtml.includes(marker),
    'SSR output is isolated between requests',
  );
});

test('Profile has a real route, accessible appearance settings and honest device-save scope', async () => {
  const response = await request('/profile');
  assert.equal(response.status, 200);
  const html = (await response.text()).replace(
    /<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,
    '',
  );
  for (const text of [
    'YOUR CORNER OF THE ATLAS',
    'Follow device',
    'Open device Library',
    'not synced to your account',
  ])
    assert.ok(html.includes(text), text);
  assert.match(html, /Checking your account|Continue with Google/);
  assert.ok(html.includes('href="/profile"'));
  assert.ok(html.includes('type="radio"'));
  assert.ok(!html.includes('type="password"'));
  assert.ok(!html.includes('You are signed in'));
});

test('built web auth proxy rejects foreign mutations and reports unavailable accounts safely', async () => {
  const response = await request('/api/auth/get-session', {
    headers: {
      cookie: 'polymatik.session_token=forged-session',
      'x-user-id': 'victim',
    },
  });
  assert.equal(response.status, 503);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.getSetCookie().length, 0);
  const body = await response.text();
  assert.doesNotMatch(
    body,
    /forged-session|victim|postgres|GOOGLE_CLIENT_SECRET/,
  );
  const denied = await request('/api/auth/sign-out', {
    method: 'POST',
    headers: { origin: 'https://evil.test' },
  });
  assert.equal(denied.status, 403);
});

test('built account read is a protected route and rejects foreign origins and caller-selected users', async () => {
  /** @type {[string, Record<string, string>, number][]} */
  const cases = [
    ['', {}, 503],
    ['', { origin: 'https://evil.test' }, 403],
    ['?user_id=victim', {}, 422],
  ];
  for (const [suffix, headers, status] of cases) {
    const response = await fetch(`${base}api/account/me${suffix}`, {
      headers,
      signal: AbortSignal.timeout(10000),
    });
    assert.equal(response.status, status);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(response.headers.getSetCookie().length, 0);
  }
});

test('Discover renders source-attributed preview content before hydration', async () => {
  const response = await request('/');
  assert.equal(response.status, 200);
  const html = await response.text();
  for (const text of [
    'Let curiosity',
    'Atoms in Motion',
    'Seeing Theory',
    'MDN Web Docs',
    'not personalized',
    'browser only',
    'Skip to content',
  ])
    assert.ok(html.includes(text), text);
  assert.ok(html.includes('https://www.feynmanlectures.caltech.edu/I_01.html'));
  assert.ok(!html.includes('data-testid="counter"'));
  const menus = [
    ...html.matchAll(
      /<nav\b[^>]*aria-label="(?:Primary|Mobile primary)"[^>]*>([\s\S]*?)<\/nav>/g,
    ),
  ];
  // Streaming SSR includes both the fallback shell and its replacement.
  assert.ok(menus.length >= 2);
  assert.equal(menus.length % 2, 0);
  for (const menu of menus) {
    assert.ok(menu[1]);
    assert.doesNotMatch(menu[1], /href="\/?#search"|<span>Search<\/span>/);
    for (const label of ['Discover', 'Library', 'Profile'])
      assert.ok(menu[1].includes(label), label);
  }
  assert.ok(html.includes('Search the collection'));
  assert.ok(
    /<main\b(?=[^>]*\bid="main-content")(?=[^>]*\btabindex="-1")[^>]*>/i.test(
      html,
    ),
    'the skip-link destination can receive keyboard focus',
  );
  assert.ok(
    /<input\b(?=[^>]*\btype="search")(?=[^>]*\bname="query")(?=[^>]*\bautoComplete="off")[^>]*>/i.test(
      html,
    ),
    'collection search has an explicit form name and autocomplete policy',
  );
});

test('built account Library BFF has protected routes and rejects foreign writes and injected identities', async () => {
  /** @type {[string,string,Record<string,string>,number][]} */
  const cases = [
    ['/api/account/library', 'GET', {}, 503],
    ['/api/account/library/atoms', 'PUT', { origin: 'https://evil.test' }, 403],
    [
      '/api/account/library/atoms',
      'DELETE',
      { origin: 'https://evil.test' },
      403,
    ],
    ['/api/account/library?user_id=victim', 'GET', {}, 422],
    ['/api/account/interests', 'GET', {}, 503],
    ['/api/account/interests', 'PUT', { origin: 'https://evil.test' }, 403],
    ['/api/account/interests', 'DELETE', { origin: 'https://evil.test' }, 403],
    ['/api/account/interests?user_id=victim', 'GET', {}, 422],
  ];
  for (const [path, method, headers, expected] of cases) {
    const response = await request(path, { method, headers });
    assert.equal(response.status, expected, `${method} ${path}`);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(response.headers.getSetCookie().length, 0);
  }
});

test('resource details render backend metadata, safe return navigation and original links', async () => {
  const oldSearchDetail = await (
    await request('/resource/atoms?from=search')
  ).text();
  assert.ok(oldSearchDetail.includes('href="/#search"'));
  const oldSearchText = oldSearchDetail
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ');
  assert.match(oldSearchText, /Back to Discover/);
  assert.doesNotMatch(oldSearchText, /Back to Search/);
  for (const resource of resources) {
    const response = await request(`/resource/${resource.id}?from=library`);
    assert.equal(response.status, 200);
    const html = await response.text();
    assertResourceShell(html);
    // Assert server-rendered text without matching Flight data or React's
    // separators between adjacent literal and interpolated text nodes.
    const text = html
      .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/<[^>]*>/g, ' ')
      .replace(/\s+/g, ' ');
    for (const value of [
      resource.title,
      'About this resource',
      `Published by ${resource.publisher}`,
      'Open source',
      resource.description,
      'Back to browser saves',
    ])
      assert.ok(text.includes(value), `${resource.id}: ${value}`);
    assert.ok(html.includes('href="/#library"'));
    assert.ok(html.includes(`href="${resource.url}"`));
    assert.match(html, /<nav[^>]*aria-label="Breadcrumb"/);
    assert.ok(html.includes('href="#resource-detail-title"'));
    assert.ok(html.includes('class="detail-summary"'));
    assert.ok(!text.includes('This resource is unavailable right now.'));
  }
  const unsafe = await (
    await request('/resource/atoms?from=https%3A%2F%2Fevil.test')
  ).text();
  assert.ok(unsafe.includes('href="/#discover"'));
  assert.ok(!unsafe.includes('href="https://evil.test"'));
  const missing = await request('/resource/missing');
  assert.equal(missing.status, 404);
  assertResourceShell(await missing.text());
  assert.equal((await request('/resource/%3Cinvalid%3E')).status, 404);
});

test(
  'browser bootstrap module graph has no missing hydration dependencies',
  { timeout: 60_000 },
  async () => {
    const html = await (await request('/')).text();
    const entries = [...html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)].map(
      (match) => new URL(/** @type {string} */ (match[1]), base),
    );
    assert.ok(entries.length, 'server HTML provides a browser entry');
    const seen = new Set();
    while (entries.length) {
      const url = entries.shift();
      assert.ok(url);
      if (seen.has(url.href)) continue;
      seen.add(url.href);
      assert.ok(seen.size <= 400, 'bounded browser dependency graph');
      assert.equal(url.origin, base.origin, 'no external runtime dependency');
      const response = await request(url.pathname + url.search);
      assert.equal(response.status, 200, `browser module ${url.pathname}`);
      const type = response.headers.get('content-type') ?? '';
      assert.match(
        type,
        /javascript|css/,
        `browser module MIME: ${url.pathname}`,
      );
      if (!type.includes('javascript')) continue;
      const source = ts.createSourceFile(
        url.pathname,
        await response.text(),
        ts.ScriptTarget.Latest,
        true,
        ts.ScriptKind.JS,
      );
      /** @param {import('typescript').Node} node */
      function visit(node) {
        let specifier;
        if (
          (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
          node.moduleSpecifier &&
          ts.isStringLiteral(node.moduleSpecifier)
        )
          specifier = node.moduleSpecifier.text;
        if (
          ts.isCallExpression(node) &&
          node.expression.kind === ts.SyntaxKind.ImportKeyword &&
          node.arguments[0] &&
          ts.isStringLiteral(node.arguments[0])
        )
          specifier = node.arguments[0].text;
        if (specifier && !specifier.startsWith('data:')) {
          assert.ok(
            /^(\.?\.?\/|https?:\/\/)/.test(specifier),
            `browser imports are resolved: ${specifier}`,
          );
          entries.push(new URL(specifier, url));
        }
        ts.forEachChild(node, visit);
      }
      visit(source);
    }
    assert.ok(seen.size > 1, 'browser entry and its dependencies are checked');
  },
);

test('dynamic routing and not-found behavior work', async () => {
  const response = await request('/topics/workers');
  assert.equal(response.status, 200);
  const html = (await response.text()).replace(/<!--.*?-->/gs, '');
  assert.ok(html.includes('Topic: workers'));
  assert.equal((await request('/topics/%3Cscript%3E')).status, 404);
  assert.equal((await request('/route-that-does-not-exist')).status, 404);
});

test('JSON handlers validate input and reject unsupported methods', async () => {
  const response = await request('/api/spike/echo?topic=workers');
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { topic: 'workers' });
  assert.match(response.headers.get('cache-control') ?? '', /no-store/);
  for (const query of [
    '',
    '?topic=%3Cscript%3E',
    '?topic=a&topic=b',
    '?topic=ok&extra=1',
  ]) {
    const invalid = await request(`/api/spike/echo${query}`);
    assert.equal(invalid.status, 400);
    assert.equal((await invalid.json()).error.code, 'INVALID_TOPIC');
  }
  assert.equal(
    (await request('/api/spike/echo?topic=workers', { method: 'POST' })).status,
    405,
  );
});

test('auth placeholder rejects absent and forged client identity', async () => {
  for (const headers of [
    {},
    {
      authorization: 'Bearer fake-token',
      cookie: 'user_id=other-user',
      'x-user-id': 'other-user',
    },
  ]) {
    const response = await request('/api/spike/protected', { headers });
    assert.equal(response.status, 401);
    assert.equal(response.headers.get('www-authenticate'), 'Bearer');
    assert.equal((await response.json()).error.code, 'UNAUTHENTICATED');
  }
});

test('SSE is incremental, bounded and ordered', async () => {
  const response = await request('/api/spike/stream?count=3');
  assert.equal(response.status, 200);
  assert.match(
    response.headers.get('content-type') ?? '',
    /text\/event-stream/,
  );
  assert.ok(response.body);
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let text = '';
  try {
    const first = await reader.read();
    text = decoder.decode(first.value);
    assert.ok(text.includes('event: ready'));
    assert.ok(
      !text.includes('event: done'),
      'the response is delivered before completion',
    );
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      text += decoder.decode(chunk.value);
      assert.ok(text.length < 8192);
    }
  } finally {
    await reader.cancel();
  }
  assert.deepEqual(
    [...text.matchAll(/^event: (\w+)$/gm)].map((match) => match[1]),
    ['ready', 'item', 'item', 'item', 'done'],
  );
  assert.equal((await request('/api/spike/stream?count=100')).status, 400);
});

test('disconnecting a stream leaves the Worker responsive', async () => {
  const abort = new AbortController();
  const response = await request('/api/spike/stream?count=5', {
    signal: abort.signal,
  });
  assert.equal(response.status, 200);
  assert.ok(response.body);
  const reader = response.body.getReader();
  await reader.read();
  abort.abort();
  await reader.cancel().catch(() => {});
  assert.equal(
    (await request('/api/spike/echo?topic=after-cancel')).status,
    200,
  );
});

test('static assets and the local Worker binding are available', async () => {
  const asset = await request('/spike.svg');
  assert.equal(asset.status, 200);
  assert.match(asset.headers.get('content-type') ?? '', /image\/svg\+xml/);
  assert.ok((await asset.text()).includes('<svg'));
  assert.equal((await request('/missing-spike.svg')).status, 404);
  const binding = await request('/api/spike/binding');
  assert.equal(binding.status, 200);
  assert.deepEqual(await binding.json(), { fixture: 'local-only-fixture' });
});

test(
  'backend outage offers recovery without changing unknown-resource 404 behavior',
  {
    skip: process.env.POLYMATIK_WEB_BASE_URL
      ? 'Requires the test-managed API Worker'
      : false,
  },
  async () => {
    await apiWorker?.stop();
    apiWorker = undefined;
    const response = await request('/resource/atoms?from=library');
    const html = await response.text();
    assertResourceShell(html);
    assert.ok(html.includes('This resource is unavailable right now.'));
    assert.ok(html.includes('Retry loading resource'));
    assert.ok(html.includes('Back to'));
    assert.ok(html.includes('/#library'));
    assert.equal((await request('/resource/missing')).status, 404);
    const collection = await request('/');
    assert.equal(
      collection.status,
      200,
      'the local Library shell stays reachable',
    );
    const markup = (await collection.text()).replace(
      /<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,
      '',
    );
    assert.ok(markup.includes('The collection could not be loaded.'));
    assert.ok(markup.includes('Retry collection'));
    assert.ok(markup.includes('Open device Library'));
    assert.ok(
      !markup.includes('reached the edge'),
      'an outage is not a completed feed',
    );
    assert.ok(
      !markup.includes('Atoms in Motion'),
      'outage does not substitute a static feed',
    );
  },
);
