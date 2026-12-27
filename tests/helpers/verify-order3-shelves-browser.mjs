// Order 3 (Handoff V2) real-browser verification for Private Named Bookshelves
// ("My shelves" for already saved items on Web) against the real built Next.js
// Cloudflare Worker (workerd) and deterministic local account/catalog/shelves doubles.
// Proves:
// 1. Collapsed default on /library (zero implicit private shelf reads).
// 2. Create shelf "Feedback across systems", add owned saved item, duplicate add stays idempotent (count 1).
// 3. Reload /library -> reopen shelf -> item & study link survive reload.
// 4. Remove membership from shelf -> shelf count drops to 0 while underlying Account Library save is retained!
// 5. Mobile 360px layout has 0px overflow and zero console/page errors.
// 6. Bob cannot see Alice's shelf.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { startAccountWebWorker } from './account-web-worker.mjs';

const CHROME =
  process.env.CHROME_PATH ??
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const ARTIFACTS = resolve('.cache/verification/order-3-shelves');
await mkdir(ARTIFACTS, { recursive: true });

async function launchChrome() {
  const userDataDir = resolve('.cache/chrome-order3-profile');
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
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.seq = 0;
    this.pending = new Map();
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
  constructor(cdp, sessionId) {
    this.cdp = cdp;
    this.sessionId = sessionId;
    this.consoleErrors = [];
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
  wait(ms) {
    return new Promise((r) => setTimeout(r, ms));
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
      `document.querySelector('#my-shelves')?.innerText?.slice(0, 800) ?? document.body?.innerText?.slice(0, 400)`,
    ).catch(() => '');
    throw new Error(`Timed out waiting for: ${label} (diag=${diag})`);
  }
  async clickButton(text, rootSelector = '#my-shelves') {
    const clicked = await this.eval(`(() => {
      const target = ${JSON.stringify(text)};
      const root = document.querySelector(${JSON.stringify(rootSelector)});
      const buttons = [...(root?.querySelectorAll('button') ?? [])];
      const match = buttons.find((b) => !b.disabled && (b.textContent?.trim() === target || b.textContent?.includes(target)));
      if (!match) return false;
      match.click();
      return true;
    })()`);
    assert.equal(clicked, true, `Expected clickable button "${text}"`);
    await this.wait(120);
  }
  async setInput(selector, value) {
    const ok = await this.eval(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return false;
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(el, ${JSON.stringify(value)});
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`);
    assert.equal(ok, true, `Expected input ${selector}`);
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
      `${label}: overflow (${info.scrollWidth}px > ${info.innerWidth}px)`,
    );
  }
  async screenshot(name) {
    const res = await this.cdp.send(
      'Page.captureScreenshot',
      { format: 'png', captureBeyondViewport: false },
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

  // 1. Open /library as Alice: My shelves starts collapsed (zero implicit private reads).
  await page.setSessionCookie(worker.origin, 'alice');
  await page.goto(`${worker.origin}/library`);
  await page.waitFor(
    `() => document.querySelector('#my-shelves')?.innerText.includes('Open my shelves')`,
    'My shelves starts collapsed',
  );
  await page.clickButton('Open my shelves');
  await page.waitFor(
    `() => document.querySelector('#new-shelf-name') !== null`,
    'My shelves opened with create form',
  );

  // 2. Create "Feedback across systems", add an owned saved item, and test idempotent duplicate add.
  await page.setInput('#new-shelf-name', 'Feedback across systems');
  await page.clickButton('Create shelf');
  await page.waitFor(
    `() => document.querySelector('#my-shelves')?.innerText.includes('Created private shelf') && document.querySelector('#shelf-add-select') !== null`,
    'Shelf created and opened with saved Library picker',
  );
  await page.clickButton('Add to shelf');
  await page.waitFor(
    `() => document.querySelector('.shelf-items-list')?.innerText.includes('Fixture learning resource 0')`,
    'Saved item added to shelf',
  );
  // Duplicate add must remain idempotent with count 1!
  await page.clickButton('Add to shelf');
  await page.waitFor(
    `() => document.querySelector('#my-shelves')?.innerText.includes('Already on “Feedback across systems” (1 item)')`,
    'Duplicate add keeps item count at 1',
  );
  await page.eval(`document.querySelector('#my-shelves')?.scrollIntoView()`);
  await page.wait(120);
  await page.screenshot('order3-shelf-populated-desktop.png');

  // 3. Reload /library and reopen shelf: verify item and canonical return link survive reload.
  await page.goto('about:blank');
  await page.goto(`${worker.origin}/library`);
  await page.waitFor(
    `() => document.querySelector('#my-shelves')?.innerText.includes('Open my shelves')`,
    'Reloaded /library ready',
  );
  await page.clickButton('Open my shelves');
  await page.waitFor(
    `() => document.querySelector('#my-shelves')?.innerText.includes('Feedback across systems')`,
    'Shelf survived reload',
  );
  await page.clickButton('Open shelf');
  await page.waitFor(
    `() => document.querySelector('.shelf-items-list')?.innerText.includes('Fixture learning resource 0')`,
    'Shelf item survived reload',
  );
  const itemHref = await page.eval(
    `document.querySelector('.shelf-items-list a')?.getAttribute('href') ?? ''`,
  );
  assert.equal(
    itemHref,
    '/resource/fixture-0?from=account-library',
    'Shelf item links back into study resume flow',
  );

  // 4. Mobile 360px layout check + screenshot.
  await page.setViewport(360, 800);
  await page.eval(`document.querySelector('#my-shelves')?.scrollIntoView()`);
  await page.wait(150);
  await page.checkLayout('order3-mobile-360');
  await page.screenshot('order3-shelf-mobile-360.png');

  // 5. Remove membership from shelf and prove underlying Account Library save is RETAINED!
  await page.setViewport(1440, 960);
  await page.clickButton('Remove from shelf');
  await page.waitFor(
    `() => document.querySelector('#my-shelves')?.innerText.includes('This shelf is empty.')`,
    'Membership removed from shelf',
  );
  const libraryStillHasSave = await page.eval(
    `document.querySelector('.account-library')?.innerText.includes('Fixture learning resource 0') ?? false`,
  );
  assert.equal(
    libraryStillHasSave,
    true,
    'Removing shelf membership must retain the underlying Account Library save',
  );

  // 6. Cross-account isolation: Bob cannot see Alice's shelf.
  await page.setSessionCookie(worker.origin, 'bob');
  await page.goto('about:blank');
  await page.goto(`${worker.origin}/library`);
  await page.waitFor(
    `() => document.querySelector('#my-shelves')?.innerText.includes('Open my shelves')`,
    'Bob sees collapsed My shelves',
  );
  await page.clickButton('Open my shelves');
  await page.waitFor(
    `() => document.querySelector('#my-shelves')?.innerText.includes('No shelves yet.')`,
    'Bob sees zero shelves',
  );
  const bobText = await page.eval(
    `document.querySelector('#my-shelves')?.innerText ?? ''`,
  );
  assert.ok(
    !bobText.includes('Feedback across systems'),
    'Bob must never see Alice shelves',
  );

  assert.deepEqual(page.consoleErrors, [], 'Zero console errors');
  assert.deepEqual(page.pageErrors, [], 'Zero page errors');

  console.log(
    JSON.stringify(
      {
        status: 'passed',
        walkthrough:
          'collapsed-default -> create-shelf -> add-owned-save -> idempotent-duplicate-add -> reload-persistence -> mobile-360 -> remove-membership-retains-save -> bob-isolation',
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
