// Headless Chrome CDP verification for M3-02d (Learn Studio + Account Sync),
// M1-05e (Account Library Continue Learning Shelf), and optional live preview.
// Uses only Node 24 built-in WebSocket + local Google Chrome (zero new packages).
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const CHROME =
  process.env.CHROME_PATH ??
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const RUN_PREVIEW = process.argv.includes('--preview');
const ARTIFACTS = resolve('.cache/verification/m3-02d-m1-05e');

await mkdir(ARTIFACTS, { recursive: true });

/** @param {string} script @param {string[]} args @param {string} readyText */
function startHelper(script, args, readyText) {
  return new Promise((resolvePromise, reject) => {
    const proc = spawn(process.execPath, [script, ...args], {
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let combined = '';
    const timer = setTimeout(() => {
      proc.kill('SIGKILL');
      reject(new Error(`Timeout waiting for ${script}: ${combined}`));
    }, 30000);
    const onData = (chunk) => {
      combined += chunk.toString('utf8');
      if (combined.includes(readyText)) {
        clearTimeout(timer);
        resolvePromise(proc);
      }
    };
    proc.stdout.on('data', onData);
    proc.stderr.on('data', onData);
    proc.on('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`${script} exited early (${code}): ${combined}`));
    });
  });
}

async function launchChrome() {
  const userDataDir = resolve('.cache/chrome-verify-profile');
  await rm(userDataDir, { recursive: true, force: true });
  const proc = spawn(
    CHROME,
    [
      '--headless=new',
      '--disable-gpu',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-background-networking',
      '--remote-debugging-port=0',
      `--user-data-dir=${userDataDir}`,
      'about:blank',
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] },
  );
  const wsUrl = await new Promise((resolvePromise, reject) => {
    let stderr = '';
    const timer = setTimeout(() => {
      proc.kill('SIGKILL');
      reject(new Error(`Chrome startup timeout: ${stderr}`));
    }, 15000);
    proc.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
      const match = stderr.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (match) {
        clearTimeout(timer);
        resolvePromise(match[1]);
      }
    });
    proc.on('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Chrome exited early (${code}): ${stderr}`));
    });
  });
  return { proc, wsUrl };
}

class CdpClient {
  /** @param {string} wsUrl */
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.seq = 0;
    /** @type {Map<number, { resolve: (v: any) => void; reject: (e: any) => void }>} */
    this.pending = new Map();
    /** @type {Array<(msg: any) => void>} */
    this.listeners = [];
  }
  async connect() {
    this.ws = new globalThis.WebSocket(this.wsUrl);
    await new Promise((resolvePromise, reject) => {
      this.ws.addEventListener('open', resolvePromise, { once: true });
      this.ws.addEventListener('error', reject, { once: true });
    });
    this.ws.addEventListener('message', (event) => {
      const msg = JSON.parse(String(event.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve: res, reject: rej } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) rej(new Error(msg.error.message));
        else res(msg.result);
      } else {
        for (const listener of this.listeners) listener(msg);
      }
    });
  }
  /** @param {string} method @param {Record<string, unknown>} [params] @param {string} [sessionId] */
  send(method, params = {}, sessionId = undefined) {
    const id = ++this.seq;
    const payload = sessionId
      ? { id, method, params, sessionId }
      : { id, method, params };
    this.ws.send(JSON.stringify(payload));
    return new Promise((resolvePromise, reject) => {
      this.pending.set(id, { resolve: resolvePromise, reject });
    });
  }
  onEvent(fn) {
    this.listeners.push(fn);
  }
  close() {
    this.ws?.close();
  }
}

class Page {
  /** @param {CdpClient} cdp @param {string} sessionId */
  constructor(cdp, sessionId) {
    this.cdp = cdp;
    this.sessionId = sessionId;
    /** @type {string[]} */
    this.consoleErrors = [];
    /** @type {string[]} */
    this.pageErrors = [];
    this.confirmAction = true;
    cdp.onEvent((msg) => {
      if (msg.sessionId !== sessionId) return;
      if (msg.method === 'Runtime.consoleAPICalled') {
        if (msg.params?.type === 'error') {
          this.consoleErrors.push(
            (msg.params.args ?? [])
              .map((a) => a.value ?? a.description ?? '')
              .join(' '),
          );
        }
      } else if (msg.method === 'Runtime.exceptionThrown') {
        this.pageErrors.push(
          msg.params?.exceptionDetails?.exception?.description ??
            msg.params?.exceptionDetails?.text ??
            'Unknown page error',
        );
      } else if (msg.method === 'Page.javascriptDialogOpening') {
        void cdp.send(
          'Page.handleJavaScriptDialog',
          { accept: this.confirmAction },
          sessionId,
        );
      }
    });
  }
  async init() {
    await this.cdp.send('Page.enable', {}, this.sessionId);
    await this.cdp.send('Runtime.enable', {}, this.sessionId);
    await this.cdp.send('DOM.enable', {}, this.sessionId);
  }
  async setViewport(width, height) {
    await this.cdp.send(
      'Emulation.setDeviceMetricsOverride',
      { width, height, deviceScaleFactor: 2, mobile: width <= 420 },
      this.sessionId,
    );
  }
  async goto(url) {
    const loaded = new Promise((resolvePromise) => {
      const handler = (msg) => {
        if (
          msg.sessionId === this.sessionId &&
          msg.method === 'Page.loadEventFired'
        ) {
          resolvePromise();
        }
      };
      this.cdp.onEvent(handler);
    });
    await this.cdp.send('Page.navigate', { url }, this.sessionId);
    await loaded;
    await this.wait(250);
  }
  async wait(ms) {
    await new Promise((r) => setTimeout(r, ms));
  }
  async eval(expression) {
    const res = await this.cdp.send(
      'Runtime.evaluate',
      { expression, returnByValue: true, awaitPromise: true },
      this.sessionId,
    );
    if (res.exceptionDetails) {
      throw new Error(
        `Eval error: ${res.exceptionDetails.exception?.description ?? res.exceptionDetails.text}`,
      );
    }
    return res.result?.value;
  }
  async waitFor(fnExpr, label, timeoutMs = 8000) {
    const started = Date.now();
    while (Date.now() - started < timeoutMs) {
      const value = await this.eval(`Boolean((${fnExpr})())`);
      if (value) return;
      await this.wait(80);
    }
    const diag = await this.eval(
      `({ title: document.title, h1: document.querySelector('h1')?.textContent, text: document.body?.innerText?.slice(0, 300) })`,
    ).catch(() => ({}));
    throw new Error(
      `Timed out waiting for: ${label} (consoleErrors=${JSON.stringify(this.consoleErrors)}, pageErrors=${JSON.stringify(this.pageErrors)}, diag=${JSON.stringify(diag)})`,
    );
  }
  async clickButton(text) {
    const clicked = await this.eval(`(() => {
      const target = ${JSON.stringify(text)};
      const buttons = [...document.querySelectorAll('button')];
      const match = buttons.find((b) => !b.disabled && (b.textContent?.trim() === target || b.getAttribute('aria-label') === target || b.textContent?.includes(target)));
      if (!match) return false;
      match.click();
      return true;
    })()`);
    assert.equal(clicked, true, `Expected clickable button matching "${text}"`);
    await this.wait(120);
  }
  async setInput(selector, value) {
    const ok = await this.eval(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return false;
      const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      setter?.call(el, ${JSON.stringify(value)});
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`);
    assert.equal(ok, true, `Expected input ${selector}`);
    await this.wait(80);
  }
  async setSelect(selector, value) {
    const ok = await this.eval(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return false;
      const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set;
      setter?.call(el, ${JSON.stringify(value)});
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`);
    assert.equal(ok, true, `Expected select ${selector}`);
    await this.wait(120);
  }
  async screenshot(name, fullPage = false) {
    const res = await this.cdp.send(
      'Page.captureScreenshot',
      { format: 'png', captureBeyondViewport: fullPage },
      this.sessionId,
    );
    const outPath = resolve(ARTIFACTS, name);
    await writeFile(outPath, Buffer.from(res.data, 'base64'));
    return outPath;
  }
  async checkLayout(label) {
    const info = await this.eval(`(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      iframes: document.querySelectorAll('iframe').length,
      h1Count: document.querySelectorAll('h1').length,
      theme: document.documentElement.dataset.theme ?? 'unset',
    }))()`);
    assert.equal(info.iframes, 0, `${label}: expected zero iframes`);
    assert.ok(
      info.scrollWidth <= info.innerWidth + 1,
      `${label}: horizontal overflow detected (${info.scrollWidth}px > ${info.innerWidth}px)`,
    );
    return info;
  }
}

const results = {
  m3_02d: {},
  m1_05e: {},
  preview: null,
};

let learnProc;
let queueProc;
let chromeProc;
let cdp;

try {
  learnProc = await startHelper(
    'tests/helpers/learn-account-browser.mjs',
    ['--port', '5195'],
    'Learn + Account Sync synthetic preview:',
  );
  queueProc = await startHelper(
    'tests/helpers/library-queue-browser.mjs',
    [],
    'http://127.0.0.1:5194/',
  );

  const chrome = await launchChrome();
  chromeProc = chrome.proc;
  cdp = new CdpClient(chrome.wsUrl);
  await cdp.connect();

  async function openPage() {
    const { targetId } = await cdp.send('Target.createTarget', {
      url: 'about:blank',
    });
    const { sessionId } = await cdp.send('Target.attachToTarget', {
      targetId,
      flatten: true,
    });
    const page = new Page(cdp, sessionId);
    await page.init();
    return { page, targetId };
  }

  // =========================================================================
  // SUITE 1: M3-02d Learn Studio + Account Sync Walkthrough
  // =========================================================================
  {
    const { page, targetId } = await openPage();
    await page.setViewport(1440, 900);
    await page.goto('http://127.0.0.1:5195/learn');
    await page.waitFor(
      `() => document.querySelector('#learning-title')?.textContent?.includes('From a rule to a moving world')`,
      'Learn hero title',
    );

    // Confirm zero account API calls before user opens account sync
    const statsBefore = await (
      await fetch('http://127.0.0.1:5195/__fixture/stats')
    ).json();
    assert.equal(
      statsBefore.requestCount,
      0,
      'Zero account sync requests before user action',
    );

    // Responsive + theme checks across 4 viewports
    const viewports = [
      [1440, 900, 'desktop'],
      [768, 1024, 'tablet'],
      [360, 800, 'mobile-360'],
      [320, 640, 'mobile-320'],
    ];
    results.m3_02d.viewports = [];
    for (const [w, h, tag] of viewports) {
      await page.setViewport(w, h);
      await page.wait(120);
      const lightInfo = await page.checkLayout(`M3-02d ${tag} light`);
      if (tag === 'desktop' || tag === 'mobile-360') {
        await page.screenshot(`learn-${tag}-light.png`, tag === 'desktop');
      }
      await page.eval(`document.documentElement.dataset.theme = 'dark'`);
      await page.wait(80);
      const darkInfo = await page.checkLayout(`M3-02d ${tag} dark`);
      if (tag === 'desktop') {
        await page.screenshot(`learn-${tag}-dark.png`, false);
      }
      await page.eval(`document.documentElement.dataset.theme = 'light'`);
      results.m3_02d.viewports.push({
        tag,
        width: w,
        lightOverflow: lightInfo.scrollWidth - lightInfo.innerWidth,
        darkOverflow: darkInfo.scrollWidth - darkInfo.innerWidth,
      });
    }
    await page.setViewport(1440, 900);

    // Step 1: Invalid practice check rejected, valid check works, does NOT complete step
    await page.setInput('#practice-answer', 'abc');
    await page.clickButton('Check example');
    const invalidFeedback = await page.eval(
      `document.querySelector('#practice-feedback')?.textContent?.trim()`,
    );
    assert.match(invalidFeedback, /finite number/i);

    await page.setInput('#practice-answer', '7');
    await page.clickButton('Check example');
    const validFeedback = await page.eval(
      `document.querySelector('#practice-feedback')?.textContent?.trim()`,
    );
    assert.match(validFeedback, /checks out/i);

    const step1StatusAfterCheck = await page.eval(
      `document.querySelector('.learning-status-pill')?.getAttribute('data-status')`,
    );
    assert.notEqual(
      step1StatusAfterCheck,
      'completed',
      'Checking example must not auto-complete step',
    );

    // Write reflection, set confidence uncertain, flag revisit, mark complete
    await page.setInput(
      '#learning-reflection',
      'A function maps each input t to exactly one output f(t).',
    );
    await page.eval(
      `document.querySelector('input[name="learning-confidence"][value="uncertain"]')?.click()`,
    );
    await page.eval(
      `document.querySelector('.learning-revisit input[type="checkbox"]')?.click()`,
    );
    await page.wait(80);
    await page.clickButton('Mark this step complete');
    const meterAfterStep1 = await page.eval(
      `document.querySelector('.learning-hero-meter strong')?.textContent?.trim()`,
    );
    assert.equal(meterAfterStep1, '1 of 5 steps marked complete');

    // Navigate to Step 3 (smaller-windows) & verify focus management + secant micro-lab
    await page.clickButton('03');
    await page.waitFor(
      `() => document.querySelector('#learning-step-title')?.textContent?.includes('Look through a smaller window')`,
      'Step 3 loaded',
    );
    const activeId = await page.eval(`document.activeElement?.id`);
    assert.equal(
      activeId,
      'learning-step-title',
      'Choosing a step must move keyboard focus to step heading',
    );

    // Exercise all 4 secant window buttons
    const expectedRates = [
      ['h = 1', '5'],
      ['h = 0.5', '4.5'],
      ['h = 0.1', '4.1'],
      ['h = 0.01', '4.01'],
    ];
    for (const [label, expectedAvg] of expectedRates) {
      await page.clickButton(label);
      const readouts = await page.eval(
        `[...document.querySelectorAll('.learning-rate-values dd')].map((el) => el.textContent?.trim())`,
      );
      assert.deepEqual(
        readouts,
        [expectedAvg, '4'],
        `Micro-lab ${label} readouts`,
      );
    }

    // Write Step 3 reflection + check example (4.1) + mark complete
    await page.setInput(
      '#learning-reflection',
      'As h approaches 0, the secant slope approaches 4 without h ever being 0.',
    );
    await page.setInput('#practice-answer', '4.1');
    await page.clickButton('Check example');
    await page.clickButton('Mark this step complete');

    // Open Review flagged ideas (Step 1 was flagged) -> verify support hidden -> check -> keep
    await page.clickButton('Review flagged ideas');
    await page.waitFor(
      `() => document.querySelector('#review-title')?.textContent?.includes('Recall first')`,
      'Review workspace opened',
    );
    const supportHiddenBeforeClick = await page.eval(
      `!document.body.textContent?.includes('A function maps each input t to exactly one output')`,
    );
    assert.equal(
      supportHiddenBeforeClick,
      true,
      'Review mode must not expose reflection before user intent',
    );
    await page.setInput('#review-answer', '7');
    await page.clickButton('Check this example');
    await page.clickButton('Review this session →');
    await page.waitFor(
      `() => document.querySelector('#review-title')?.textContent?.includes('Make room')`,
      'Review summary shown',
    );
    await page.clickButton('Keep these example checks');
    await page.clickButton('Return to lesson');
    await page.waitFor(
      `() => Boolean(document.querySelector('#learning-step-title'))`,
      'Returned to lesson after review',
    );

    // Account Sync: Open -> Save to account (alice)
    await page.clickButton('Open account sync');
    await page.waitFor(
      `() => [...document.querySelectorAll('button')].some((b) => b.textContent?.includes('Save to account'))`,
      'Account sync editor mounted',
    );
    await page.clickButton('Save to account');
    await page.waitFor(
      `() => document.querySelector('.learning-account-panel [role="status"]')?.textContent?.includes('Saved path progress')`,
      'Saved to account confirmation',
    );
    await page.screenshot('learn-account-sync-saved.png', false);

    // Simulate Device B (fresh tab / empty storage) as alice -> enter stale input on Step 1 -> Load from account
    await page.clickButton('Simulate fresh device');
    await page.waitFor(
      `() => document.querySelector('.learning-hero-meter strong')?.textContent?.includes('0 of 5 steps')`,
      'Fresh device starts empty',
    );
    await page.setInput('#practice-answer', '999');
    await page.clickButton('Check example');
    await page.clickButton('Open account sync');
    await page.waitFor(
      `() => [...document.querySelectorAll('button')].some((b) => b.textContent?.includes('Load from account'))`,
      'Device B account sync mounted',
    );
    await page.clickButton('Load from account');
    await page.waitFor(
      `() => document.querySelector('.learning-hero-meter strong')?.textContent?.includes('2 of 5 steps')`,
      'Device B restored 2 completed steps',
    );
    // Verify our regression fix: stale Step 1 input/feedback cleared & step moved to Step 3!
    const deviceBState = await page.eval(
      `(() => ({
      stepTitle: document.querySelector('#learning-step-title')?.textContent?.trim(),
      answerValue: (document.querySelector('#practice-answer') as HTMLInputElement | null)?.value ?? document.querySelector('#practice-answer')?.value,
      feedback: document.querySelector('#practice-feedback')?.textContent?.trim(),
      reflection: document.querySelector('#learning-reflection')?.value,
      urlSearch: window.location.search,
    }))()`.replace(' as HTMLInputElement | null', ''),
    );
    assert.match(deviceBState.stepTitle, /Look through a smaller window/);
    assert.equal(deviceBState.answerValue, '');
    assert.equal(deviceBState.feedback, '');
    assert.match(deviceBState.reflection, /secant slope approaches 4/);
    assert.equal(deviceBState.urlSearch, '?step=smaller-windows');

    // Trigger genuine 409 LEARN_CONFLICT by updating alice remotely on server
    const remoteRes = await fetch(
      'http://127.0.0.1:5195/__fixture/remote-update?account=alice',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          record: {
            version: 'draft-1',
            current: 'motion',
            steps: {
              functions: { status: 'completed', practice: 'correct' },
              'average-change': { status: 'completed', practice: 'not-tried' },
              'smaller-windows': { status: 'completed', practice: 'correct' },
              accumulation: { status: 'planned', practice: 'not-tried' },
              motion: { status: 'started', practice: 'not-tried' },
            },
            notebook: {
              functions: {
                reflection: '',
                confidence: 'unset',
                revisit: false,
              },
              'average-change': {
                reflection: '',
                confidence: 'unset',
                revisit: false,
              },
              'smaller-windows': {
                reflection: 'Updated remotely on mobile.',
                confidence: 'comfortable',
                revisit: false,
              },
              accumulation: {
                reflection: '',
                confidence: 'unset',
                revisit: false,
              },
              motion: {
                reflection: 'Velocity is the derivative of position.',
                confidence: 'comfortable',
                revisit: false,
              },
            },
          },
        }),
      },
    );
    assert.equal(remoteRes.status, 200);

    // Edit draft locally then try Save to account -> must preserve draft & freeze Save
    await page.setInput(
      '#learning-reflection',
      'Unsaved local draft that must survive 409 conflict.',
    );
    await page.clickButton('Save to account');
    await page.waitFor(
      `() => document.querySelector('.learning-account-panel [role="status"]')?.textContent?.includes('changed on another device')`,
      '409 conflict message shown',
    );
    const conflictState = await page.eval(`(() => ({
      draft: document.querySelector('#learning-reflection')?.value,
      saveDisabled: [...document.querySelectorAll('button')].find((b) => b.textContent?.includes('Save to account'))?.disabled,
      hasReloadBtn: [...document.querySelectorAll('button')].some((b) => b.textContent?.trim() === 'Reload account copy'),
    }))()`);
    assert.equal(
      conflictState.draft,
      'Unsaved local draft that must survive 409 conflict.',
      '409 conflict must preserve unsaved local draft',
    );
    assert.equal(
      conflictState.saveDisabled,
      true,
      'Save must freeze until explicit Reload account copy',
    );
    assert.equal(conflictState.hasReloadBtn, true);

    // Click Reload account copy -> loads remote Step 5 ('motion', 3 completed) & unfreezes Save
    await page.clickButton('Reload account copy');
    await page.waitFor(
      `() => document.querySelector('.learning-hero-meter strong')?.textContent?.includes('3 of 5 steps')`,
      'Reloaded remote revision',
    );
    const afterReload = await page.eval(`(() => ({
      stepTitle: document.querySelector('#learning-step-title')?.textContent?.trim(),
      reflection: document.querySelector('#learning-reflection')?.value,
      saveDisabled: [...document.querySelectorAll('button')].find((b) => b.textContent?.includes('Save to account'))?.disabled,
    }))()`);
    assert.match(afterReload.stepTitle, /describe motion/i);
    assert.match(afterReload.reflection, /Velocity is the derivative/);
    assert.equal(afterReload.saveDisabled, false);

    // Private two-account isolation: switch to bob -> Load from account -> must NOT see alice's record
    await page.setSelect('select[aria-label="Synthetic account"]', 'bob');
    await page.clickButton('Load from account');
    await page.waitFor(
      `() => document.querySelector('.learning-account-panel [role="status"]')?.textContent?.includes('No saved learning path record')`,
      'Bob sees empty account record (isolated from Alice)',
    );

    // Switch back to alice -> Load -> Clear account record -> verify tombstone + local preserved
    await page.setSelect('select[aria-label="Synthetic account"]', 'alice');
    await page.clickButton('Load from account');
    await page.waitFor(
      `() => [...document.querySelectorAll('button')].some((b) => b.textContent?.includes('Clear account record'))`,
      'Alice reloaded record before clearing',
    );
    await page.clickButton('Clear account record');
    await page.waitFor(
      `() => document.querySelector('.learning-account-panel [role="status"]')?.textContent?.includes('Cleared the saved path record')`,
      'Account record tombstoned',
    );
    const localPreservedAfterClear = await page.eval(
      `document.querySelector('.learning-hero-meter strong')?.textContent?.trim()`,
    );
    assert.equal(
      localPreservedAfterClear,
      '3 of 5 steps marked complete',
      'Clearing account record must keep local tab work intact',
    );

    // Switch to signed-out -> honest prompt & zero extra API requests
    const statsBeforeSignedOut = await (
      await fetch('http://127.0.0.1:5195/__fixture/stats')
    ).json();
    await page.setSelect(
      'select[aria-label="Synthetic account"]',
      'signed-out',
    );
    await page.waitFor(
      `() => document.querySelector('.learning-account-drawer')?.textContent?.includes('Sign in')`,
      'Signed-out prompt shown',
    );
    const statsAfterSignedOut = await (
      await fetch('http://127.0.0.1:5195/__fixture/stats')
    ).json();
    assert.equal(
      statsAfterSignedOut.requestCount,
      statsBeforeSignedOut.requestCount,
      'Signed-out state must make zero account requests',
    );

    assert.deepEqual(page.consoleErrors, [], 'Zero console errors on M3-02d');
    assert.deepEqual(page.pageErrors, [], 'Zero page errors on M3-02d');
    results.m3_02d.passed = true;
    await cdp.send('Target.closeTarget', { targetId });
  }

  // =========================================================================
  // SUITE 2: M1-05e Account Library Continue Learning Shelf Walkthrough
  // =========================================================================
  {
    const { page, targetId } = await openPage();
    await page.setViewport(1440, 900);
    await page.goto('http://127.0.0.1:5194/');
    await page.waitFor(
      `() => document.querySelector('#account-watch-title')?.textContent?.includes('Continue learning')`,
      'Library shelf rendered',
    );

    // Open account Watch later -> verify 3 items (2 ready + 1 missing-video)
    await page.clickButton('Open account Watch later');
    await page.waitFor(
      `() => document.querySelectorAll('.account-watch-list li').length === 3`,
      '3 queued items rendered',
    );

    // Responsive + theme checks
    results.m1_05e.viewports = [];
    for (const [w, h, tag] of [
      [1440, 900, 'desktop'],
      [768, 1024, 'tablet'],
      [360, 800, 'mobile-360'],
      [320, 640, 'mobile-320'],
    ]) {
      await page.setViewport(w, h);
      await page.wait(100);
      const lightInfo = await page.checkLayout(`M1-05e ${tag} light`);
      if (tag === 'desktop' || tag === 'mobile-360') {
        await page.screenshot(`library-shelf-${tag}-light.png`, false);
      }
      await page.eval(`document.documentElement.dataset.theme = 'dark'`);
      await page.wait(80);
      const darkInfo = await page.checkLayout(`M1-05e ${tag} dark`);
      await page.eval(`document.documentElement.dataset.theme = 'light'`);
      results.m1_05e.viewports.push({
        tag,
        width: w,
        lightOverflow: lightInfo.scrollWidth - lightInfo.innerWidth,
        darkOverflow: darkInfo.scrollWidth - darkInfo.innerWidth,
      });
    }
    await page.setViewport(1440, 900);

    // Reorder second video earlier
    await page.clickButton('Move Seeing a connection in motion earlier');
    await page.waitFor(
      `() => document.querySelector('.account-watch-list li:first-child h3')?.textContent?.includes('Seeing a connection in motion')`,
      'Reordered lesson moved to position 1',
    );

    // Remove missing-video -> focus returns to heading
    await page.clickButton(
      'Remove Lesson missing-video from account Watch later',
    );
    await page.waitFor(
      `() => document.querySelectorAll('.account-watch-list li').length === 2`,
      'Removed missing lesson',
    );
    const focusAfterRemove = await page.eval(`document.activeElement?.id`);
    assert.equal(focusAfterRemove, 'account-watch-title');

    // Conflict mode -> freezes edits until normal + Refresh
    await page.setSelect('select', 'conflict');
    await page.clickButton('Move Seeing a connection in motion later');
    await page.waitFor(
      `() => document.querySelector('.account-watch-status')?.textContent?.toLowerCase().includes('refresh')`,
      'Conflict freezes edits and asks to refresh',
    );
    await page.setSelect('select', 'normal');
    await page.clickButton('Refresh account queue');
    await page.waitFor(
      `() => !document.querySelector('.account-watch-actions button[aria-label*="later"]')?.disabled`,
      'Explicit refresh restores editable state',
    );

    // Metadata outage mode -> distinct outage copy, NOT missing
    await page.setSelect('select', 'metadata-outage');
    await page.clickButton('Refresh account queue');
    await page.waitFor(
      `() => document.body.textContent?.includes('temporary outage')`,
      'Metadata outage message distinct from missing',
    );
    await page.setSelect('select', 'normal');
    await page.clickButton('Refresh account queue');
    await page.waitFor(
      `() => document.body.textContent?.includes('Seeing a connection in motion')`,
      'Metadata restored after outage',
    );

    // Hide queue -> focus returns to Open button
    await page.clickButton('Hide queue');
    const focusAfterHide = await page.eval(
      `document.activeElement?.textContent?.trim()`,
    );
    assert.match(focusAfterHide, /Open account Watch later/);

    // Switch synthetic account alice -> bob -> open -> empty private queue
    await page.clickButton('Switch synthetic account (alice)');
    await page.clickButton('Open account Watch later');
    await page.waitFor(
      `() => document.body.textContent?.includes('A little room for your next question')`,
      'Bob has independent empty Watch later queue',
    );

    assert.deepEqual(page.consoleErrors, [], 'Zero console errors on M1-05e');
    assert.deepEqual(page.pageErrors, [], 'Zero page errors on M1-05e');
    results.m1_05e.passed = true;
    await cdp.send('Target.closeTarget', { targetId });
  }

  // =========================================================================
  // SUITE 3 (optional --preview): Live Cloudflare Preview Rendered Check
  // =========================================================================
  if (RUN_PREVIEW) {
    const { page, targetId } = await openPage();
    await page.setViewport(1440, 900);
    await page.goto(
      'https://polymatik-web-preview.remyoreo11.workers.dev/learn',
    );
    await page.waitFor(
      `() => document.querySelector('#learning-title')?.textContent?.includes('From a rule to a moving world')`,
      'Live preview /learn hydrated',
    );
    const metaRobots = await page.eval(
      `document.querySelector('meta[name="robots"]')?.getAttribute('content')`,
    );
    assert.match(
      metaRobots ?? '',
      /noindex/i,
      'Live preview /learn must remain noindex',
    );
    await page.checkLayout('Live preview /learn desktop');
    await page.screenshot('preview-learn-desktop.png', false);

    // Interactive Step 3 micro-lab & signed-out Open account sync on live preview
    await page.clickButton('03');
    await page.waitFor(
      `() => document.querySelector('#learning-step-title')?.textContent?.includes('Look through a smaller window')`,
      'Live preview Step 3',
    );
    await page.clickButton('h = 0.01');
    const liveReadout = await page.eval(
      `document.querySelector('.learning-rate-values dd')?.textContent?.trim()`,
    );
    assert.equal(liveReadout, '4.01');

    await page.clickButton('Open account sync');
    await page.waitFor(
      `() => document.querySelector('.learning-account-drawer')?.textContent?.includes('Sign in')`,
      'Live preview signed-out account sync prompt',
    );

    await page.setViewport(360, 800);
    await page.wait(120);
    await page.checkLayout('Live preview /learn mobile-360');
    await page.screenshot('preview-learn-mobile-360.png', false);

    // Visit live preview /library
    await page.setViewport(1440, 900);
    await page.goto(
      'https://polymatik-web-preview.remyoreo11.workers.dev/library',
    );
    await page.waitFor(
      `() => document.querySelector('h1') !== null`,
      'Live preview /library rendered',
    );
    await page.checkLayout('Live preview /library desktop');

    assert.deepEqual(
      page.consoleErrors,
      [],
      `Zero console errors on live preview (got: ${page.consoleErrors.join('; ')})`,
    );
    assert.deepEqual(
      page.pageErrors,
      [],
      `Zero page errors on live preview (got: ${page.pageErrors.join('; ')})`,
    );
    results.preview = {
      passed: true,
      robots: metaRobots,
      step3LiveReadout: liveReadout,
    };
    await cdp.send('Target.closeTarget', { targetId });
  }

  console.log(
    JSON.stringify(
      {
        status: 'passed',
        artifactsDir: ARTIFACTS,
        results,
      },
      null,
      2,
    ),
  );
} finally {
  cdp?.close();
  chromeProc?.kill('SIGKILL');
  learnProc?.kill('SIGKILL');
  queueProc?.kill('SIGKILL');
}
