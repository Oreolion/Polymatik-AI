// Actual Learn Studio + AccountLearn sync with synthetic loopback HTTP fixtures.
// No live auth, provider, or database connection.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { learnPathInput } from '../../packages/domain-types/src/learn-account.ts';
import { memoryCreateInput } from '../../packages/domain-types/src/memory.ts';
import { themes } from '../../packages/ui-tokens/src/index.ts';
import { preflightBrowserBundle } from './browser-bundle-preflight.mjs';

const webRequire = createRequire(
  new URL('../../apps/web/package.json', import.meta.url),
);
const { build } = await import(pathToFileURL(webRequire.resolve('vite')).href);
await mkdir('.cache', { recursive: true });
const directory = await mkdtemp(resolve('.cache/learn-account-'));
const file = (path) => JSON.stringify(resolve(path).replaceAll('\\', '/'));

await writeFile(
  resolve(directory, 'mock-auth-client.ts'),
  `
import { useSyncExternalStore } from 'react';
let currentUser: { id: string; name: string; email: string } | null = {
  id: 'alice',
  name: 'Alice Synthetic',
  email: 'alice@example.invalid',
};
const listeners = new Set<() => void>();
export function setSyntheticUser(id: 'alice' | 'bob' | 'signed-out') {
  currentUser =
    id === 'signed-out'
      ? null
      : {
          id,
          name: id === 'alice' ? 'Alice Synthetic' : 'Bob Synthetic',
          email: id + '@example.invalid',
        };
  for (const listener of listeners) listener();
}
export function getSyntheticUserId(): 'alice' | 'bob' | 'signed-out' {
  return currentUser ? (currentUser.id as 'alice' | 'bob') : 'signed-out';
}
export const authClient = {
  useSession() {
    const user = useSyncExternalStore(
      (onChange) => {
        listeners.add(onChange);
        return () => listeners.delete(onChange);
      },
      () => currentUser,
      () => currentUser,
    );
    return {
      data: user ? { user } : null,
      isPending: false,
      error: null,
    };
  },
};
`,
);

await writeFile(
  resolve(directory, 'main.tsx'),
  `
import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import LearningJourney from ${file('apps/web/app/learning-journey.tsx')};
import ${file('apps/web/app/globals.css')};
import { getSyntheticUserId, setSyntheticUser } from './mock-auth-client';

function Preview() {
  const [account, setAccount] = useState<'alice' | 'bob' | 'signed-out'>(
    getSyntheticUserId(),
  );
  const [device, setDevice] = useState(1);

  function chooseAccount(next: 'alice' | 'bob' | 'signed-out') {
    setSyntheticUser(next);
    setAccount(next);
  }

  return (
    <main style={{ maxWidth: 1200, margin: 'auto', padding: '24px' }}>
      <p className="eyebrow">
        LOCAL SYNTHETIC LEARN + ACCOUNT SYNC · NO LIVE ACCOUNTS OR DATABASE
      </p>
      <nav
        className="video-note-actions"
        aria-label="Synthetic Learn fixture controls"
        style={{ marginBottom: 20 }}
      >
        <button
          type="button"
          className="detail-save"
          onClick={() => {
            document.documentElement.dataset.theme =
              document.documentElement.dataset.theme === 'dark'
                ? 'light'
                : 'dark';
          }}
        >
          Switch light / dark
        </button>
        <label>
          Account{' '}
          <select
            aria-label="Synthetic account"
            value={account}
            onChange={(e) =>
              chooseAccount(e.target.value as 'alice' | 'bob' | 'signed-out')
            }
          >
            <option value="alice">alice</option>
            <option value="bob">bob</option>
            <option value="signed-out">signed-out</option>
          </select>
        </label>
        <button
          type="button"
          className="detail-save"
          onClick={() => {
            window.localStorage.clear();
            setDevice((n) => n + 1);
          }}
        >
          Simulate fresh device ({device})
        </button>
      </nav>
      <LearningJourney
        key={device}
        catalogLessonAvailable
        initialStepId={
          new URLSearchParams(location.search).get('step') ?? undefined
        }
      />
    </main>
  );
}
createRoot(document.getElementById('root')!).render(<Preview />);
`,
);

await build({
  configFile: false,
  root: directory,
  logLevel: 'warn',
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  css: { postcss: { plugins: [webRequire('@tailwindcss/postcss')()] } },
  resolve: {
    alias: [
      {
        find: '../src/auth-client',
        replacement: resolve(directory, 'mock-auth-client.ts'),
      },
      { find: /^react$/, replacement: webRequire.resolve('react') },
      {
        find: /^react\/jsx-runtime$/,
        replacement: webRequire.resolve('react/jsx-runtime'),
      },
      {
        find: /^react-dom\/client$/,
        replacement: webRequire.resolve('react-dom/client'),
      },
    ],
  },
  build: {
    outDir: resolve(directory, 'dist'),
    rolldownOptions: { output: { codeSplitting: false } },
    lib: {
      entry: resolve(directory, 'main.tsx'),
      formats: ['es'],
      fileName: () => 'ui.js',
      cssFileName: 'style',
    },
  },
});

preflightBrowserBundle(
  await readFile(resolve(directory, 'dist/ui.js'), 'utf8'),
);

const vars = (theme) =>
  Object.entries(theme)
    .map(([key, value]) => `--${key}:${value}`)
    .join(';');

const html = `<!doctype html><html lang="en" data-theme="light"><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex, nofollow"><title>Polymatik Learn + Account Sync — synthetic preview</title><link rel="stylesheet" href="/style.css"><style>:root{${vars(themes.light)}}html[data-theme=dark]{${vars(themes.dark)}}</style></head><body><div id="root"></div><script type="module" src="/ui.js"></script></body></html>`;

/** @type {Map<string, { revision: string | null; record: Record<string, unknown> | null }>} */
const store = new Map([
  ['alice:functions-to-motion', { revision: null, record: null }],
  ['bob:functions-to-motion', { revision: null, record: null }],
  ['alice:feedback-oscillation', { revision: null, record: null }],
  ['bob:feedback-oscillation', { revision: null, record: null }],
]);
/** @type {Map<string, Record<string, unknown>[]>} */
const memories = new Map([
  ['alice', []],
  ['bob', []],
]);
let requestCount = 0;

if (process.argv.includes('--build-only')) {
  console.log(
    'Actual Learn + Account Sync bundle and startup preflight passed. No server, live account or database.',
  );
} else {
  const portIndex = process.argv.indexOf('--port');
  const port =
    portIndex >= 0 && process.argv[portIndex + 1]
      ? Number(process.argv[portIndex + 1])
      : 5195;

  const server = createServer(async (request, response) => {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1');
    const path = url.pathname;
    const json = (status, body) => {
      response.writeHead(status, {
        'content-type': 'application/json',
        'cache-control': 'no-store',
      });
      response.end(JSON.stringify(body));
    };

    if (path === '/' || path === '/learn') {
      response.writeHead(200, {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store',
      });
      response.end(html);
      return;
    }
    if (path === '/ui.js' || path === '/style.css') {
      response.writeHead(200, {
        'content-type': path === '/ui.js' ? 'text/javascript' : 'text/css',
        'cache-control': 'no-store',
      });
      response.end(await readFile(resolve(directory, 'dist', path.slice(1))));
      return;
    }
    if (path === '/__fixture/stats' && request.method === 'GET') {
      json(200, { requestCount });
      return;
    }
    if (path === '/__fixture/remote-update' && request.method === 'POST') {
      const account = url.searchParams.get('account') ?? 'alice';
      const pathId = url.searchParams.get('path') ?? 'functions-to-motion';
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      const payload = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      const next = {
        revision: randomUUID(),
        record: payload.record ?? null,
      };
      store.set(`${account}:${pathId}`, next);
      json(200, next);
      return;
    }
    if (path === '/__fixture/memories' && request.method === 'GET') {
      const account = url.searchParams.get('account') ?? 'alice';
      json(200, { items: memories.get(account) ?? [] });
      return;
    }
    if (path === '/api/account/v2/memory/items' && request.method === 'POST') {
      const account = String(request.headers['x-polymatik-account'] ?? '');
      if (!memories.has(account)) {
        json(401, { code: 'UNAUTHORIZED', message: 'Sign in required.' });
        return;
      }
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      const input = memoryCreateInput(
        JSON.parse(Buffer.concat(chunks).toString('utf8')),
      );
      const now = new Date().toISOString();
      const item = {
        memory_id: randomUUID(),
        revision: randomUUID(),
        kind: input.kind,
        value: input.value,
        origin: input.origin ?? 'inferred',
        confidence: input.confidence ?? 0.85,
        confirmed: false,
        source_ref: input.source_ref ?? null,
        consent_scope: input.consent_scope ?? 'agent_context',
        observed_at: now,
        expires_at: input.expires_at ?? null,
      };
      memories.get(account)?.push(item);
      json(200, item);
      return;
    }
    const learnMatch =
      /^\/api\/account\/v2\/learn\/paths\/([a-z][a-z0-9-]{0,47})$/.exec(path);
    if (learnMatch) {
      const pathId = learnMatch[1];
      requestCount += 1;
      const account = String(request.headers['x-polymatik-account'] ?? '');
      const key = `${account}:${pathId}`;
      if (!store.has(key)) {
        json(401, { code: 'UNAUTHORIZED', message: 'Sign in required.' });
        return;
      }
      const current = store.get(key);
      if (request.method === 'GET') {
        json(200, current);
        return;
      }
      if (request.method === 'PUT') {
        const chunks = [];
        for await (const chunk of request) chunks.push(chunk);
        const body = learnPathInput(
          JSON.parse(Buffer.concat(chunks).toString('utf8')),
        );
        if (body.expected_revision !== current.revision) {
          json(409, {
            code: 'LEARN_CONFLICT',
            message: 'Account copy changed elsewhere.',
          });
          return;
        }
        const next = { revision: randomUUID(), record: body.record };
        store.set(key, next);
        json(200, next);
        return;
      }
    }
    response.writeHead(404);
    response.end();
  });

  server.listen(port, '127.0.0.1', () => {
    const addr = server.address();
    const actualPort = typeof addr === 'object' && addr ? addr.port : port;
    console.log(
      `Learn + Account Sync synthetic preview: http://127.0.0.1:${actualPort}/learn`,
    );
  });
}
