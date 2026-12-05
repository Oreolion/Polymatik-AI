import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { compileFunction } from 'node:vm';
import ts from 'typescript';
import {
  themes,
  spacing,
  layout,
  typography,
  resolveTheme,
  getMotionTokens,
} from '../../packages/ui-tokens/src/index.ts';

/** @param {string} hex */
function luminance(hex) {
  assert.match(hex, /^#[0-9a-f]{6}$/i);
  /** @param {string} pair */
  const channel = (pair) => {
    const value = Number.parseInt(pair, 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return (
    channel(hex.slice(1, 3)) * 0.2126 +
    channel(hex.slice(3, 5)) * 0.7152 +
    channel(hex.slice(5, 7)) * 0.0722
  );
}

/** @param {string} first @param {string} second */
function contrast(first, second) {
  const a = luminance(first);
  const b = luminance(second);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

test('contrast oracle agrees with black/white reference pairs', () => {
  assert.equal(contrast('#000000', '#FFFFFF'), 21);
  assert.equal(contrast('#202326', '#202326'), 1);
});

test('both themes expose matching semantic roles and accessible foregrounds', () => {
  assert.deepEqual(Object.keys(themes.light), Object.keys(themes.dark));
  for (const [name, colors] of Object.entries(themes)) {
    for (const background of [colors.canvas, colors.surface]) {
      for (const foreground of [
        colors.ink,
        colors.muted,
        colors.accent,
        colors.teal,
        colors.error,
        colors.warning,
      ]) {
        assert.ok(
          contrast(foreground, background) >= 4.5,
          `${name}: text contrast`,
        );
      }
      assert.ok(
        contrast(colors.controlBorder, background) >= 3,
        `${name}: control boundary`,
      );
      assert.ok(
        contrast(colors.accent, background) >= 3,
        `${name}: focus outline`,
      );
    }
    assert.ok(
      contrast(colors.onAccent, colors.accent) >= 4.5,
      `${name}: primary action label`,
    );
  }
});

test('theme preference honors an explicit choice and handles an absent system scheme', () => {
  assert.equal(resolveTheme('light', 'dark'), 'light');
  assert.equal(resolveTheme('dark', 'light'), 'dark');
  assert.equal(resolveTheme('system', 'dark'), 'dark');
  assert.equal(resolveTheme('system', 'light'), 'light');
  assert.equal(resolveTheme('system', null), 'light');
  assert.equal(resolveTheme('system', undefined), 'light');
});

test('reduced motion removes transitions without changing normal feedback settings', () => {
  const regular = getMotionTokens(false);
  assert.ok(regular.feedbackMs > 0 && regular.feedbackMs <= 150);
  assert.ok(regular.transitionMs > 0 && regular.transitionMs <= 250);
  assert.deepEqual(getMotionTokens(true), { feedbackMs: 0, transitionMs: 0 });
  assert.deepEqual(getMotionTokens(false), regular);
});

test('layout and text tokens preserve usable touch targets and reading space', () => {
  assert.ok(layout.minimumTouchTarget >= 44);
  const scale = Object.values(spacing);
  assert.ok(
    scale.every(
      (value) => Number.isInteger(value) && value > 0 && value % 4 === 0,
    ),
  );
  assert.deepEqual(
    scale,
    [...scale].sort((a, b) => a - b),
  );
  for (const platform of [typography.web, typography.native]) {
    assert.ok(platform.body.fontSize >= 17);
    for (const role of Object.values(platform))
      assert.ok(role.lineHeight >= role.fontSize);
  }
});

test('shared tokens cannot be mutated by a consumer and leak into another screen', () => {
  assert.throws(() => {
    Object.assign(themes.light, { ink: '#FFFFFF' });
  }, TypeError);
  assert.throws(() => {
    Object.assign(spacing, { sm: 0 });
  }, TypeError);
});

test('shared action geometry is available outside an action-row wrapper', () => {
  const css = readFileSync(
    new URL('../../apps/web/app/globals.css', import.meta.url),
    'utf8',
  );
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]+)\}/g)];
  for (const name of ['.detail-primary', '.detail-save']) {
    const declarations = rules
      .filter((rule) =>
        rule[1]
          ?.split(',')
          .map((selector) => selector.trim())
          .includes(name),
      )
      .map((rule) => rule[2])
      .join('\n');
    assert.match(declarations, /display:\s*inline-flex/);
    assert.match(declarations, /min-height:\s*48px/);
    assert.match(declarations, /padding:\s*12px 20px/);
    assert.match(declarations, /white-space:\s*normal/);
    assert.match(declarations, /border-radius:\s*8px/);
  }
});

test('Google sign-in control retains an accessible action and local decorative mark in idle and busy states', () => {
  const file = new URL(
    '../../apps/web/app/google-sign-in-button.tsx',
    import.meta.url,
  );
  const require = createRequire(file);
  const { createElement } = require(require.resolve('react'));
  const { renderToStaticMarkup } = require(require.resolve('react-dom/server'));
  const output = ts.transpileModule(readFileSync(file, 'utf8'), {
    compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX,
      module: ts.ModuleKind.CommonJS,
    },
  }).outputText;
  const target = { exports: /** @type {Record<string,any>} */ ({}) };
  compileFunction(output, ['require', 'module', 'exports'])(
    require,
    target,
    target.exports,
  );
  for (const busy of [false, true]) {
    const markup = renderToStaticMarkup(
      createElement(target.exports.default, { busy, onClick: () => {} }),
    );
    assert.match(markup, /type="button"/);
    assert.match(markup, /class="google-sign-in"/);
    assert.match(markup, /src="\/brand\/google-g.png"/);
    assert.match(markup, /alt=""/);
    assert.match(markup, /width="20" height="20"/);
    assert.match(markup, busy ? /Opening Google/ : /Continue with Google/);
    assert.equal(markup.includes('disabled=""'), busy);
    assert.equal(markup.includes('aria-busy="true"'), busy);
    assert.doesNotMatch(markup, /https:\/\//);
  }
});

test('the local Google mark is a bounded PNG rather than a missing or remote placeholder', () => {
  const bytes = readFileSync(
    new URL('../../apps/web/public/brand/google-g.png', import.meta.url),
  );
  assert.ok(bytes.length > 100 && bytes.length <= 65536);
  assert.deepEqual(
    [...bytes.subarray(0, 8)],
    [137, 80, 78, 71, 13, 10, 26, 10],
  );
  for (const dimension of [bytes.readUInt32BE(16), bytes.readUInt32BE(20)])
    assert.ok(dimension > 0 && dimension <= 512);
});
