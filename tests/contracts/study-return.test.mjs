import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { compileFunction } from 'node:vm';
import ts from 'typescript';
import {
  returnView,
  shouldAutoResumeAccountStudy,
} from '../../apps/web/src/resource-navigation.ts';
import * as accountStudyModule from '../../apps/web/src/account-study.ts';
import * as videoWorkspaceModule from '../../apps/web/src/video-workspace.ts';
import * as catalogBrowserModule from '../../apps/web/src/catalog-browser.ts';

test('auto-resuming private account study only activates on explicit return from account Library', () => {
  assert.equal(
    shouldAutoResumeAccountStudy(returnView('account-library')),
    true,
  );
  assert.equal(shouldAutoResumeAccountStudy(returnView('discover')), false);
  assert.equal(shouldAutoResumeAccountStudy(returnView('library')), false);
  assert.equal(shouldAutoResumeAccountStudy(returnView('search')), false);
  assert.equal(
    shouldAutoResumeAccountStudy(returnView('anything-else')),
    false,
  );
});

test('AccountStudy stays closed on Discover SSR and opens safely on account-library resume without leaking private data on the server', () => {
  const file = new URL('../../apps/web/app/account-study.tsx', import.meta.url);
  const require = createRequire(file);
  const { createElement } = require(require.resolve('react'));
  const { renderToStaticMarkup } = require(require.resolve('react-dom/server'));
  function compile(/** @type {URL} */ source) {
    const target = { exports: /** @type {Record<string,any>} */ ({}) };
    const js = ts.transpileModule(readFileSync(source, 'utf8'), {
      compilerOptions: {
        jsx: ts.JsxEmit.ReactJSX,
        module: ts.ModuleKind.CommonJS,
      },
    }).outputText;
    compileFunction(js, ['require', 'module', 'exports'])(
      (/** @type {string} */ id) =>
        id === '../src/account-study'
          ? accountStudyModule
          : id === '../src/video-workspace'
            ? videoWorkspaceModule
            : id === '../src/catalog-browser'
              ? catalogBrowserModule
              : id === './use-managed-client'
                ? {
                    useManagedClient: () => ({
                      client: null,
                      loadFailed: false,
                    }),
                  }
                : id === './action-icon'
                  ? compile(
                      new URL(
                        '../../apps/web/app/action-icon.tsx',
                        import.meta.url,
                      ),
                    )
                  : require(id),
      target,
      target.exports,
    );
    return target.exports;
  }
  const AccountStudy = compile(file).default;
  const resource = {
    id: 'video-one',
    title: 'Feedback Systems',
    source: 'Example Course',
    publisher: 'Open Publisher',
    kind: 'Video',
    topic: 'Engineering',
    url: 'https://example.org/video-one',
    description: 'Feedback loops.',
    note: 'Source note',
    secondary_subjects: [],
    cover: null,
  };
  const browserDraft = {
    text: 'Browser-only secret note',
    timestamp: '',
    watched: false,
    practiced: false,
  };

  const discoverHtml = renderToStaticMarkup(
    createElement(AccountStudy, { resource, browserDraft }),
  );
  assert.match(discoverHtml, /id="account-study"/);
  assert.match(discoverHtml, /aria-expanded="false"/);
  assert.match(discoverHtml, /Open account study/);
  assert.ok(!discoverHtml.includes('Checking account'));
  assert.ok(!discoverHtml.includes('Browser-only secret note'));

  const resumeHtml = renderToStaticMarkup(
    createElement(AccountStudy, {
      resource,
      browserDraft,
      autoResume: true,
    }),
  );
  assert.match(resumeHtml, /id="account-study"/);
  assert.match(resumeHtml, /aria-expanded="true"/);
  assert.match(resumeHtml, /Hide account study/);
  assert.match(resumeHtml, /Checking account/);
  assert.ok(!resumeHtml.includes('Browser-only secret note'));
  assert.ok(!resumeHtml.includes('<iframe'));
});
