import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile, stat } from 'node:fs/promises';
import { smokePreview } from '../../scripts/smoke-cloudflare-preview.mjs';
import { validatePreviewConfig } from '../../scripts/cloudflare-preview.mjs';
import { resources } from '../../packages/domain-types/src/discovery-preview.ts';
import { startExpandedCatalog } from '../helpers/expanded-catalog.mjs';
import { startWebWorker } from '../helpers/local-workers.mjs';

test('isolated deployment artifact passes checkpoint smoke with real workerd, bounded synthetic catalog and no public-network fallback', async () => {
  const artifactDir = new URL(
    '../../.cache/cloudflare-preview/web/server/',
    import.meta.url,
  );
  const config = JSON.parse(
    await readFile(new URL('wrangler.json', artifactDir), 'utf8'),
  );
  validatePreviewConfig('web', config);
  assert.equal(config.vars.LEARNING_PATH_PREVIEW, 'draft-v1');
  const localVars = await stat(new URL('.dev.vars', artifactDir)).catch(
    (error) => {
      if (error.code === 'ENOENT') return null;
      throw error;
    },
  );
  assert.ok(!localVars || localVars.size === 0, 'local secrets are excluded');
  const api = await startExpandedCatalog();
  const baseline = resources.map((item) => ({
    ...item,
    secondary_subjects: [],
    cover: null,
  }));
  const videos = Array.from({ length: 12 }, (_, index) => ({
    ...baseline[0],
    id: `video-${index}`,
    title: index === 0 ? 'Video & source' : `Video ${index}`,
    kind: /** @type {const} */ ('Video'),
    topic: /** @type {const} */ ('Mathematics'),
    url: 'https://www.youtube.com/watch?v=WUvTyaaNkzM',
  }));
  api.items.splice(0, api.items.length, ...baseline, ...videos);
  let web;
  let publicCalls = 0;
  const diagnostics = [];
  try {
    web = await startWebWorker(
      api.origin,
      {
        PRODUCT_API_ORIGIN: config.vars.PRODUCT_API_ORIGIN,
        LEARNING_PATH_PREVIEW: config.vars.LEARNING_PATH_PREVIEW,
      },
      {
        artifactDir,
        serviceBindings: {
          PRODUCT_API: async (request) => {
            const url = new URL(request.url);
            assert.equal(
              url.origin,
              'https://polymatik-api-preview.remyoreo11.workers.dev',
            );
            assert.equal(request.method, 'GET');
            return fetch(`${api.origin}${url.pathname}${url.search}`, {
              redirect: 'error',
            });
          },
        },
        outboundService: async () => {
          publicCalls++;
          throw new Error('Public network disabled.');
        },
      },
    );
    const artifact = web;
    await smokePreview(
      async (input, init) => {
        const url = new URL(String(input));
        if (
          url.origin === 'https://polymatik-api-preview.remyoreo11.workers.dev'
        )
          return fetch(`${api.origin}${url.pathname}${url.search}`, init);
        assert.equal(
          url.origin,
          'https://polymatik-web-preview.remyoreo11.workers.dev',
        );
        // Dispatch locally with the public URL intact, so origin guards exercise
        // the actual packaged settings rather than a localhost replacement.
        return artifact.dispatchFetch(url.href, init ?? {});
      },
      (event) => diagnostics.push(event),
      'v2',
      true,
    );
    assert.equal(diagnostics.length, 9);
    assert.ok(diagnostics.every((event) => event.outcome === 'passed'));
    assert.equal(publicCalls, 0);
  } finally {
    await web?.stop();
    await api.stop();
  }
});
