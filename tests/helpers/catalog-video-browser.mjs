// Actual video components with local candidate metadata. No accounts or SQL.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { themes } from '../../packages/ui-tokens/src/index.ts';
import { readCandidatePlan } from '../../scripts/catalog-candidates.mjs';
import { preflightBrowserBundle } from './browser-bundle-preflight.mjs';

const webRequire = createRequire(
  new URL('../../apps/web/package.json', import.meta.url),
);
const { build } = await import(pathToFileURL(webRequire.resolve('vite')).href);
const tailwind = webRequire('@tailwindcss/postcss');
const portArgument = process.argv.find((value) => value.startsWith('--port='));
const port = portArgument ? Number(portArgument.slice(7)) : 5192;
if (!Number.isInteger(port) || port < 1024 || port > 65535)
  throw new TypeError('Use --port= followed by an integer from 1024 to 65535.');
await mkdir('.cache', { recursive: true });
const directory = await mkdtemp(resolve('.cache/catalog-video-'));
const videos = (await readCandidatePlan()).new_entries.filter(
  (r) => r.kind === 'Video',
);
const component = resolve('apps/web/app/resource-video.tsx').replaceAll(
  '\\',
  '/',
);
const art = resolve('apps/web/app/resource-art.tsx').replaceAll('\\', '/');
const google = resolve('apps/web/app/google-sign-in-button.tsx').replaceAll(
  '\\',
  '/',
);
const css = resolve('apps/web/app/globals.css').replaceAll('\\', '/');
await writeFile(
  resolve(directory, 'main.tsx'),
  `
import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import ResourceVideo from ${JSON.stringify(component)};
import ResourceArt from ${JSON.stringify(art)};
import GoogleSignInButton from ${JSON.stringify(google)};
import ${JSON.stringify(css)};
const videos=${JSON.stringify(videos)};
function Preview(){
 const [id,setId]=useState(videos.find(v=>v.id===globalThis.location?.pathname?.split('/').pop())?.id??videos[0].id),[saved,setSaved]=useState(false),[notice,setNotice]=useState('');
 const r=videos.find(r=>r.id===id);
 return <main style={{maxWidth:1000,margin:'0 auto',padding:'32px 24px'}}>
  <p className="eyebrow">LOCAL CATALOG / VIDEO PREVIEW · NO DATABASE WRITES</p>
  <nav style={{display:'flex',gap:16,flexWrap:'wrap',margin:'24px 0'}}>
   <button className="detail-save" onClick={()=>document.documentElement.dataset.theme=document.documentElement.dataset.theme==='dark'?'light':'dark'}>Switch light / dark</button>
   <label>Lesson <select value={id} onChange={e=>{setId(e.target.value);setSaved(false);}}>{videos.map(v=><option key={v.id} value={v.id}>{v.title}</option>)}</select></label>
  </nav>
  <section className="profile-section" aria-label="Local action review">
   <h2>Comfortable controls, everywhere.</h2>
   <p>No real account writes run in this fixture. Account study requests are unavailable here. Check focus, wrapping and light/dark at narrow widths.</p>
   <div className="detail-actions">
    <GoogleSignInButton onClick={()=>setNotice('Preview only. No Google request was made.')} />
    <button className="detail-primary" onClick={()=>setNotice('Preview action confirmed.')}>Save choices</button>
    <button className="detail-save" disabled>Unavailable action</button>
   </div>
   <p role="status">{notice}</p>
  </section>
  <p className="eyebrow">{r.topic} / VIDEO</p>
  <h1 style={{fontFamily:'var(--serif)',fontSize:'clamp(2rem,5vw,3.5rem)',margin:'16px 0'}}>{r.title}</h1>
  <p style={{color:'var(--muted)',lineHeight:1.7}}>{r.description}</p>
  <button className="detail-save" aria-pressed={saved} onClick={()=>setSaved(!saved)} style={{marginTop:24}}>{saved?'Saved in this preview':'Try preview save'}</button>
  <ResourceVideo key={r.id} resource={r}/>
  <h2 style={{fontFamily:'var(--serif)',marginBottom:24}}>In the feed</h2>
  <div style={{maxWidth:360}}><ResourceArt resource={r}/></div>
 </main>;
}
createRoot(document.getElementById('root')).render(<Preview/>);
`,
);
await build({
  configFile: false,
  // Vite library mode preserves process.env for library consumers. This bundle
  // runs directly in a browser, where no Node process global exists.
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  root: directory,
  logLevel: 'warn',
  css: { postcss: { plugins: [tailwind()] } },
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
    // The fixture and its startup VM consume one file; the optional Auth import
    // must not turn that file into an unresolved module graph.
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
  await readFile(resolve(directory, 'dist', 'ui.js'), 'utf8'),
);
const declarations = (theme) =>
  Object.entries(theme)
    .map(([k, v]) => `--${k}:${v}`)
    .join(';');
const html = `<!doctype html><html lang="en" data-theme="light"><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Polymatik AI — video preview</title><link rel="stylesheet" href="/style.css"><style>:root{${declarations(themes.light)}}html[data-theme=dark]{${declarations(themes.dark)}}select{max-width:100%}button,select{min-height:44px}</style></head><body><div id="root"></div><script type="module" src="/ui.js"></script></body></html>`;
if (process.argv.includes('--build-only'))
  console.log(
    'Catalog video preview bundle and browser-startup preflight passed; no server or database started.',
  );
else
  createServer(async (req, res) => {
    const path = new URL(req.url ?? '/', 'http://127.0.0.1').pathname;
    if (path === '/brand/google-g.png') {
      try {
        const bytes = await readFile(
          resolve('apps/web/public/brand/google-g.png'),
        );
        res.writeHead(200, {
          'content-type': 'image/png',
          'cache-control': 'no-store',
        });
        res.end(bytes);
      } catch {
        res.writeHead(404);
        res.end();
      }
      return;
    }
    const apiId = path.startsWith('/api/catalog/')
      ? path.slice('/api/catalog/'.length)
      : null;
    if (apiId !== null) {
      const resource = videos.find((video) => video.id === apiId);
      res.writeHead(resource ? 200 : 404, {
        'content-type': 'application/json',
        'cache-control': 'no-store',
      });
      res.end(
        JSON.stringify(
          resource ? { status: 'ready', resource } : { status: 'not-found' },
        ),
      );
      return;
    }
    const detail =
      path.startsWith('/resource/') &&
      videos.some((video) => path === `/resource/${video.id}`);
    if (!['/', '/ui.js', '/style.css'].includes(path) && !detail) {
      res.writeHead(404);
      res.end();
      return;
    }
    res.setHeader('cache-control', 'no-store');
    res.setHeader(
      'content-type',
      path === '/' || detail
        ? 'text/html; charset=utf-8'
        : path === '/ui.js'
          ? 'text/javascript'
          : 'text/css',
    );
    res.end(
      path === '/' || detail
        ? html
        : await readFile(resolve(directory, 'dist', path.slice(1))),
    );
  }).listen(port, '127.0.0.1', () =>
    console.log(
      `Catalog video preview: http://127.0.0.1:${port}/ — local metadata only. Ctrl+C to stop.`,
    ),
  );
