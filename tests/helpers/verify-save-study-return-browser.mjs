// Order 0 (Handoff V2) real-browser verification for the signed-in
// save -> study -> return learner journey against the real built Next.js
// Cloudflare Worker (workerd) and deterministic local account/catalog fixtures.
// Uses only Node 24 built-in WebSocket + local Google Chrome (zero new packages).
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { startAccountWebWorker } from './account-web-worker.mjs';

const CHROME =
  process.env.CHROME_PATH ??
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const ARTIFACTS = resolve('.cache/verification/order-0-save-study-return');
await mkdir(ARTIFACTS, { recursive: true });

async function launchChrome() {
  const userDataDir = resolve('.cache/chrome-order0-profile');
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
    cdp.onEvent((msg) => {
      if (msg.sessionId !== sessionId) return;
      if (
        msg.method === 'Runtime.consoleAPICalled' &&
        msg.params?.type === 'error'
      ) {
        this.consoleErrors.push(
          (msg.params.args ?? [])
            .map((a) => a.value ?? a.description ?? '')
            .join(' '),
        );
      } else if (msg.method === 'Runtime.exceptionThrown') {
        this.pageErrors.push(
          msg.params?.exceptionDetails?.exception?.description ??
            msg.params?.exceptionDetails?.text ??
            'Unknown page error',
        );
      } else if (msg.method === 'Page.javascriptDialogOpening') {
        void cdp.send(
          'Page.handleJavaScriptDialog',
          { accept: true },
          sessionId,
        );
      }
    });
  }
  async init() {
    await this.cdp.send('Page.enable', {}, this.sessionId);
    await this.cdp.send('Runtime.enable', {}, this.sessionId);
    await this.cdp.send('Network.enable', {}, this.sessionId);
  }
  async setViewport(width, height) {
    await this.cdp.send(
      'Emulation.setDeviceMetricsOverride',
      { width, height, deviceScaleFactor: 2, mobile: width <= 420 },
      this.sessionId,
    );
  }
  async setSessionCookie(origin, user) {
    await this.cdp.send('Network.clearBrowserCookies', {}, this.sessionId);
    if (user) {
      await this.cdp.send(
        'Network.setCookie',
        {
          name: '__Secure-neon-auth.session_token',
          value: user,
          url: origin,
          path: '/',
          secure: true,
          httpOnly: true,
          sameSite: 'Lax',
        },
        this.sessionId,
      );
    }
  }
  async goto(url) {
    const loaded = new Promise((resolvePromise, reject) => {
      const timer = setTimeout(
        () => reject(new Error(`Timed out loading ${url}`)),
        15000,
      );
      const handler = (msg) => {
        if (
          msg.sessionId === this.sessionId &&
          msg.method === 'Page.loadEventFired'
        ) {
          clearTimeout(timer);
          resolvePromise();
        }
      };
      this.cdp.onEvent(handler);
    });
    await this.cdp.send('Page.navigate', { url }, this.sessionId);
    await loaded;
    await this.wait(300);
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
      `({ url: location.href, h1: document.querySelector('h1')?.textContent, text: document.querySelector('main')?.innerText?.slice(0, 1200) })`,
    ).catch(() => ({}));
    throw new Error(
      `Timed out waiting for: ${label} (consoleErrors=${JSON.stringify(this.consoleErrors)}, pageErrors=${JSON.stringify(this.pageErrors)}, diag=${JSON.stringify(diag)})`,
    );
  }
  async clickButton(text, rootSelector = 'body') {
    const clicked = await this.eval(`(() => {
      const target = ${JSON.stringify(text)};
      const root = document.querySelector(${JSON.stringify(rootSelector)});
      const buttons = [...(root?.querySelectorAll('button') ?? [])];
      const match = buttons.find((b) => !b.disabled && (b.textContent?.trim() === target || b.getAttribute('aria-label') === target || b.textContent?.includes(target)));
      if (!match) return false;
      match.click();
      return true;
    })()`);
    assert.equal(clicked, true, `Expected clickable button matching "${text}"`);
    await this.wait(120);
  }
  async clickLink(text) {
    const clicked = await this.eval(`(() => {
      const target = ${JSON.stringify(text)};
      const links = [...document.querySelectorAll('a[href]')];
      const match = links.find((a) => a.textContent?.includes(target));
      if (!match) return false;
      match.click();
      return true;
    })()`);
    assert.equal(clicked, true, `Expected link matching "${text}"`);
    await this.wait(300);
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
  async checkBoxByLabel(labelText, rootSelector = 'body') {
    const ok = await this.eval(`(() => {
      const root = document.querySelector(${JSON.stringify(rootSelector)});
      const labels = [...(root?.querySelectorAll('label') ?? [])];
      const match = labels.find((l) => l.textContent?.includes(${JSON.stringify(labelText)}));
      const input = match?.querySelector('input[type="checkbox"]');
      if (!input || input.disabled) return false;
      input.click();
      return true;
    })()`);
    assert.equal(ok, true, `Expected checkbox "${labelText}"`);
    await this.wait(80);
  }
  async checkLayout(label) {
    const info = await this.eval(`(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      iframes: document.querySelectorAll('iframe').length,
    }))()`);
    assert.equal(info.iframes, 0, `${label}: expected zero iframes`);
    assert.ok(
      info.scrollWidth <= info.innerWidth + 1,
      `${label}: horizontal overflow (${info.scrollWidth}px > ${info.innerWidth}px)`,
    );
    return info;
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
}

let worker;
let chromeProc;
let cdp;

try {
  worker = await startAccountWebWorker();
  const chrome = await launchChrome();
  chromeProc = chrome.proc;
  cdp = new CdpClient(chrome.wsUrl);
  await cdp.connect();
  const { targetId } = await cdp.send('Target.createTarget', {
    url: 'about:blank',
  });
  const { sessionId } = await cdp.send('Target.attachToTarget', {
    targetId,
    flatten: true,
  });
  const page = new Page(cdp, sessionId);
  await page.init();
  await page.setViewport(1440, 960);

  // Step 1: Signed-in learner opens a Video resource from Discover.
  await page.setSessionCookie(worker.origin, 'alice');
  await page.goto(`${worker.origin}/resource/fixture-10?from=discover`);
  await page.waitFor(
    `() => document.body.innerText.includes('Fixture learning resource 10') && document.body.innerText.includes('Save to account')`,
    'Video detail ready with Save to account',
  );
  // Privacy check on Discover arrival: account study must start collapsed without loading private notes.
  const discoverOpenState = await page.eval(
    `(() => ({ expanded: document.querySelector('.account-study button')?.getAttribute('aria-expanded'), noteEl: Boolean(document.querySelector('#account-lesson-note')) }))()`,
  );
  assert.equal(
    discoverOpenState.expanded,
    'false',
    'Discover visit must keep AccountStudy closed until explicit action',
  );
  assert.equal(
    discoverOpenState.noteEl,
    false,
    'Discover visit must not mount private note editor before user intent',
  );

  // Step 2: Save resource to private account Library.
  await page.clickButton('Save to account');
  await page.waitFor(
    `() => document.body.innerText.includes('Saved in your account')`,
    'Save to account confirmed',
  );

  // Step 3: Study the lesson, record a pursuing question + timestamp, and add to Account Watch later.
  await page.clickButton('Open account study');
  await page.waitFor(
    `() => document.body.innerText.includes('Load latest account notes')`,
    'Account study panel opened',
  );
  await page.clickButton('Load latest account notes');
  await page.waitFor(
    `() => Boolean(document.querySelector('#account-lesson-note'))`,
    'Account lesson note editor loaded',
  );
  const question =
    'Why can a thermostat with delayed readings still overshoot?';
  await page.setInput('#account-lesson-note', question);
  await page.setInput('#account-lesson-time', '04:30');
  await page.checkBoxByLabel('I watched this lesson', '.account-study-editor');
  await page.clickButton('Save to account');
  await page.waitFor(
    `() => document.body.innerText.includes('Notes saved privately in your account.')`,
    'Account study note saved',
  );
  await page.clickButton('Load / refresh account queue');
  await page.waitFor(
    `() => document.body.innerText.includes('Add lesson to account queue')`,
    'Account Watch later queue loaded',
  );
  await page.clickButton('Add lesson to account queue');
  await page.waitFor(
    `() => document.body.innerText.includes('Account Watch later saved.')`,
    'Lesson added to account Watch later',
  );

  // Step 4: Simulate returning tomorrow (fresh browser storage, navigate to /library).
  await page.eval(
    `(() => { localStorage.clear(); sessionStorage.clear(); })()`,
  );
  await page.goto(`${worker.origin}/library`);
  await page.waitFor(
    `() => document.body.innerText.includes('Fixture learning resource 10') && document.body.innerText.includes('Open account Watch later')`,
    'Saved lesson visible in Account Library and Continue learning closed',
  );
  await page.clickButton('Open account Watch later');
  await page.waitFor(
    `() => document.body.innerText.includes('Open lesson & notes →')`,
    'Continue learning queue opened with queued lesson',
  );
  await page.screenshot('library-return-desktop.png', false);

  // Step 5: Click "Open lesson & notes →" and expect to land back on the lesson with our question & timestamp resumed!
  const href = await page.eval(
    `(() => [...document.querySelectorAll('a[href]')].find((a) => a.textContent?.includes('Open lesson & notes'))?.getAttribute('href') ?? null)()`,
  );
  assert.ok(href, 'Expected Open lesson & notes href');
  await page.goto(`${worker.origin}${href}`);
  await page.waitFor(
    `() => document.querySelector('#account-lesson-note')?.value === ${JSON.stringify(question)}`,
    'Returning via Open lesson & notes must automatically resume private account notes without extra clicks',
    5000,
  );
  const resumed = await page.eval(`(() => ({
    note: document.querySelector('#account-lesson-note')?.value ?? '',
    time: document.querySelector('#account-lesson-time')?.value ?? '',
    watched: Boolean(document.querySelector('#account-lesson-note')?.closest('.account-study-editor')?.querySelector('input[type="checkbox"]')?.checked),
  }))()`);
  assert.equal(resumed.note, question);
  assert.equal(resumed.time, '0:04:30');
  assert.equal(resumed.watched, true);
  await page.checkLayout('return-desktop-1440');
  await page.screenshot('study-resumed-desktop.png', false);

  // Step 6: Continue studying — update note on return, save, and verify reload persists.
  const updated = `${question}\nFollow-up: delay shifts phase so correction reinforces error.`;
  await page.setInput('#account-lesson-note', updated);
  await page.clickButton('Save to account', '.account-study-editor');
  await page.waitFor(
    `() => document.body.innerText.includes('Notes saved privately in your account.')`,
    'Updated note saved on return',
  );
  await page.goto('about:blank');
  await page.goto(`${worker.origin}${href}`);
  await page.waitFor(
    `() => document.querySelector('#account-lesson-note')?.value === ${JSON.stringify(updated)}`,
    'Updated note persisted after reload',
  );

  // Step 7: Mobile viewport (360px) layout check on resumed study view.
  await page.setViewport(360, 800);
  await page.wait(150);
  await page.checkLayout('return-mobile-360');
  await page.screenshot('study-resumed-mobile-360.png', false);

  // Step 8: Cross-account isolation — switch to bob and confirm zero leakage of alice's notes.
  await page.setViewport(1440, 960);
  await page.setSessionCookie(worker.origin, 'bob');
  await page.goto('about:blank');
  await page.goto(`${worker.origin}${href}`);
  await page.waitFor(
    `() => Boolean(document.querySelector('#account-lesson-note')) && document.body.innerText.includes('No account notes yet.')`,
    'Bob sees empty account notes on resume',
  );
  const bobNote = await page.eval(
    `document.querySelector('#account-lesson-note')?.value ?? ''`,
  );
  assert.equal(bobNote, '', 'Bob must never see Alice notes');

  assert.deepEqual(page.consoleErrors, [], 'Zero console errors');
  assert.deepEqual(page.pageErrors, [], 'Zero page errors');

  console.log(
    JSON.stringify(
      {
        status: 'passed',
        journey:
          'discover -> save -> study -> library -> resume -> update -> cross-account-isolation',
        artifactsDir: ARTIFACTS,
      },
      null,
      2,
    ),
  );
} finally {
  cdp?.close();
  chromeProc?.kill('SIGTERM');
  await worker?.stop();
}
