// The real Learn client with no account, provider, or database connection.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { themes } from '../../packages/ui-tokens/src/index.ts';
import { preflightBrowserBundle } from './browser-bundle-preflight.mjs';

const webRequire = createRequire(
  new URL('../../apps/web/package.json', import.meta.url),
);
const { build } = await import(pathToFileURL(webRequire.resolve('vite')).href);
await mkdir('.cache', { recursive: true });
const directory = await mkdtemp(resolve('.cache/learning-desk-'));
const file = (path) => JSON.stringify(resolve(path).replaceAll('\\', '/'));
await writeFile(
  resolve(directory, 'main.tsx'),
  `
import React from 'react';
import { createRoot } from 'react-dom/client';
import LearningJourney from ${file('apps/web/app/learning-journey.tsx')};
import ${file('apps/web/app/globals.css')};
function Preview(){return <main style={{maxWidth:1200,margin:'auto',padding:'24px'}}>
 <button className="detail-save" onClick={()=>document.documentElement.dataset.theme=document.documentElement.dataset.theme==='dark'?'light':'dark'}>Switch light / dark</button>
 <LearningJourney initialStepId={new URLSearchParams(location.search).get('step')??undefined}/>
</main>}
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
const html = `<!doctype html><html lang="en" data-theme="light"><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Polymatik learning desk — local preview</title><link rel="stylesheet" href="/style.css"><style>:root{${vars(themes.light)}}html[data-theme=dark]{${vars(themes.dark)}}</style></head><body><div id="root"></div><script type="module" src="/ui.js"></script></body></html>`;
if (process.argv.includes('--build-only'))
  console.log(
    'Learning desk actual bundle and browser-startup preflight passed. No server, account or database.',
  );
else
  createServer(async (request, response) => {
    const path = new URL(request.url ?? '/', 'http://127.0.0.1').pathname;
    if (!['/', '/learn', '/ui.js', '/style.css'].includes(path)) {
      response.writeHead(404);
      response.end();
      return;
    }
    const page = path === '/' || path === '/learn';
    response.writeHead(200, {
      'content-type': page
        ? 'text/html; charset=utf-8'
        : path === '/ui.js'
          ? 'text/javascript'
          : 'text/css',
      'cache-control': 'no-store',
    });
    response.end(
      page ? html : await readFile(resolve(directory, 'dist', path.slice(1))),
    );
  }).listen(5193, '127.0.0.1', () =>
    console.log(
      'Learning desk preview: http://127.0.0.1:5193/learn — browser-only draft; no account or database. Ctrl+C to stop.',
    ),
  );
