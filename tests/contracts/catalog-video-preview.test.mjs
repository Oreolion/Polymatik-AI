import assert from 'node:assert/strict';
import test from 'node:test';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { preflightBrowserBundle } from '../helpers/browser-bundle-preflight.mjs';

test('browser startup preflight rejects unresolved Node globals before the DOM entry', () => {
  assert.throws(() =>
    preflightBrowserBundle(
      "if(process.env.NODE_ENV==='production') document.getElementById('root');",
    ),
  );
  assert.throws(() =>
    preflightBrowserBundle('throw new Error("dependency failed");'),
  );
  assert.throws(() =>
    preflightBrowserBundle('document.getElementById("wrong");'),
  );
  assert.doesNotThrow(() =>
    preflightBrowserBundle('document.getElementById("root");'),
  );
});

test('actual catalog video browser bundle starts without a Node process shim', async () => {
  const run = promisify(execFile);
  const { stdout } = await run(
    process.execPath,
    ['tests/helpers/catalog-video-browser.mjs', '--build-only'],
    {
      cwd: fileURLToPath(new URL('../../', import.meta.url)),
      windowsHide: true,
      timeout: 45000,
      maxBuffer: 1024 * 1024,
    },
  );
  assert.match(stdout, /browser-startup preflight passed/);
});
