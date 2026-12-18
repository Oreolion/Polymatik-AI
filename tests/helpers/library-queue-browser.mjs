// Actual account shelf with synthetic loopback-only HTTP fixtures. No live auth/DB.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { studyInput } from '../../packages/domain-types/src/study.ts';
import { themes } from '../../packages/ui-tokens/src/index.ts';
import { preflightBrowserBundle } from './browser-bundle-preflight.mjs';

const webRequire = createRequire(
  new URL('../../apps/web/package.json', import.meta.url),
);
const { build } = await import(pathToFileURL(webRequire.resolve('vite')).href);
await mkdir('.cache', { recursive: true });
const directory = await mkdtemp(resolve('.cache/library-queue-'));
const file = (path) => JSON.stringify(resolve(path).replaceAll('\\', '/'));
await writeFile(
  resolve(directory, 'main.tsx'),
  `
import React,{useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import AccountWatchLater from ${file('apps/web/app/account-watch-later.tsx')};
import ${file('apps/web/app/globals.css')};
function Preview(){
 const [account,setAccount]=useState('alice'),[mode,setMode]=useState('normal');
 useEffect(()=>{const nativeFetch=window.fetch.bind(window);window.fetch=(url,init)=>nativeFetch(url,{...init,headers:{...Object.fromEntries(new Headers(init?.headers)),'x-fixture-mode':mode}});return()=>{window.fetch=nativeFetch}},[mode]);
 return <main style={{maxWidth:1100,margin:'auto',padding:'24px'}}>
  <p className="eyebrow">LOCAL SYNTHETIC ACCOUNT SHELF · NO LIVE ACCOUNTS OR DATABASE</p>
  <nav className="video-note-actions" aria-label="Fixture controls">
   <button className="detail-save" onClick={()=>document.documentElement.dataset.theme=document.documentElement.dataset.theme==='dark'?'light':'dark'}>Switch light / dark</button>
   <button className="detail-save" onClick={()=>setAccount(account==='alice'?'bob':'alice')}>Switch synthetic account ({account})</button>
   <label>Response <select value={mode} onChange={event=>setMode(event.target.value)}>{['normal','conflict','unknown-ack','signed-out','metadata-outage'].map(value=><option key={value}>{value}</option>)}</select></label>
  </nav>
  <AccountWatchLater accountId={account}/>
 </main>
}
createRoot(document.getElementById('root')).render(<Preview/>);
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
    rolldownOptions: { output: { inlineDynamicImports: true } },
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
const html = `<!doctype html><html lang="en" data-theme="light"><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Polymatik account queue — synthetic preview</title><link rel="stylesheet" href="/style.css"><style>:root{${vars(themes.light)}}html[data-theme=dark]{${vars(themes.dark)}}</style></head><body><div id="root"></div><script type="module" src="/ui.js"></script></body></html>`;
const queues = new Map([
  [
    'alice',
    {
      revision: randomUUID(),
      ids: ['video-one', 'video-two', 'missing-video'],
    },
  ],
  ['bob', { revision: null, ids: [] }],
]);
const resource = (id) => ({
  id,
  title:
    id === 'video-one'
      ? 'A first look at change'
      : 'Seeing a connection in motion',
  source: 'Synthetic teaching fixture',
  publisher: 'Local fixture publisher',
  kind: 'Video',
  topic: 'Mathematics',
  url: 'https://example.org/lesson',
  description:
    'An intentionally long source-attributed lesson title and description for checking responsive queue controls. This is synthetic metadata, not a published learning resource.',
  note: 'Fixture only',
  secondary_subjects: [],
  cover: null,
});
if (process.argv.includes('--build-only'))
  console.log(
    'Actual Library queue bundle and startup preflight passed. No server, live account or database.',
  );
else
  createServer(async (request, response) => {
    const path = new URL(request.url ?? '/', 'http://127.0.0.1').pathname;
    const json = (status, body) => {
      response.writeHead(status, {
        'content-type': 'application/json',
        'cache-control': 'no-store',
      });
      response.end(JSON.stringify(body));
    };
    const mode = request.headers['x-fixture-mode'];
    if (path === '/api/account/v2/study/queue') {
      const key = String(request.headers['x-polymatik-account'] ?? '');
      const queue = queues.get(key);
      if (!queue || mode === 'signed-out') {
        json(401, { code: 'UNAUTHORIZED' });
        return;
      }
      if (request.method === 'GET') {
        json(200, queue);
        return;
      }
      if (request.method !== 'PUT') {
        json(405, { code: 'METHOD_NOT_ALLOWED' });
        return;
      }
      try {
        let body = '';
        for await (const part of request) {
          body += part.toString();
          if (body.length > 5000) throw new Error();
        }
        const update = studyInput(JSON.parse(body), 'queue');
        if (
          mode === 'conflict' ||
          update.expected_revision !== queue.revision
        ) {
          json(409, { code: 'STUDY_CONFLICT' });
          return;
        }
        const next = { revision: randomUUID(), ids: update.ids };
        queues.set(key, next);
        json(
          mode === 'unknown-ack' ? 503 : 200,
          mode === 'unknown-ack' ? { code: 'STUDY_UNAVAILABLE' } : next,
        );
      } catch {
        json(422, { code: 'INVALID_INPUT' });
      }
      return;
    }
    if (path.startsWith('/api/catalog/')) {
      const id = path.slice('/api/catalog/'.length);
      if (mode === 'metadata-outage') json(503, { status: 'unavailable' });
      else if (['video-one', 'video-two'].includes(id))
        json(200, { status: 'ready', resource: resource(id) });
      else json(404, { status: 'not-found' });
      return;
    }
    if (path.startsWith('/resource/')) {
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      response.end(
        '<h1>Synthetic lesson destination</h1><p>No external player or account notes are loaded in this fixture.</p><a href="/">Back to shelf preview</a>',
      );
      return;
    }
    if (!['/', '/ui.js', '/style.css'].includes(path)) {
      response.writeHead(404);
      response.end();
      return;
    }
    response.writeHead(200, {
      'content-type':
        path === '/'
          ? 'text/html; charset=utf-8'
          : path === '/ui.js'
            ? 'text/javascript'
            : 'text/css',
      'cache-control': 'no-store',
    });
    response.end(
      path === '/'
        ? html
        : await readFile(resolve(directory, 'dist', path.slice(1))),
    );
  }).listen(5194, '127.0.0.1', () =>
    console.log(
      'Account Library shelf preview: http://127.0.0.1:5194/ — synthetic accounts only. Ctrl+C to stop.',
    ),
  );
