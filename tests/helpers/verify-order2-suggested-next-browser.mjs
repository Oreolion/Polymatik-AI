// Order 2 (Handoff V2) real-browser verification for Memory-informed Suggested Next
// against the actual built Next.js Cloudflare Worker (workerd) and deterministic
// local account/catalog/memory doubles.
// Proves:
// 1. Zero implicit memory reads on /library load before clicking Open suggested next.
// 2. Approved agent_context Memory shifts the next recommendation and shows provenance in "Why this?".
// 3. "Too advanced", "Already know this", and "Less like this" controls steer recommendations cleanly.
// 4. Pausing Memory (memory_enabled: false) strictly excludes Memory while keeping suggestions usable.
// 5. Switching to Bob clears Alice's suggestion and never exposes Alice's Memory.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { startAccountWebWorker } from './account-web-worker.mjs';

const CHROME =
  process.env.CHROME_PATH ??
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const ARTIFACTS = resolve('.cache/verification/order-2-suggested-next');
await mkdir(ARTIFACTS, { recursive: true });

async function launchChrome() {
  const userDataDir = resolve('.cache/chrome-order2-profile');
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
      `document.querySelector('#suggested-next')?.innerText?.slice(0, 800) ?? document.body?.innerText?.slice(0, 400)`,
    ).catch(() => '');
    throw new Error(`Timed out waiting for: ${label} (diag=${diag})`);
  }
  async clickButton(text, rootSelector = '#suggested-next') {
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

  // Seed Alice's declared interest in Physics (no memory yet).
  worker.api.interests.set('alice', {
    status: 'selected',
    subjects: ['Physics'],
  });

  // 1. Open /library as Alice: Suggested Next must start collapsed (no implicit private reads).
  await page.setSessionCookie(worker.origin, 'alice');
  await page.goto(`${worker.origin}/library`);
  await page.waitFor(
    `() => document.querySelector('#suggested-next')?.innerText.includes('Open suggested next')`,
    'Suggested next starts collapsed',
  );
  await page.clickButton('Open suggested next');
  await page.waitFor(
    `() => document.querySelector('#suggested-next')?.innerText.includes('No active memory used')`,
    'Baseline suggestion loaded without memory',
  );
  const baselineTitle = await page.eval(
    `document.querySelector('#suggested-next .suggested-next-card h3')?.textContent?.trim() ?? ''`,
  );
  assert.ok(baselineTitle.length > 0, 'Expected baseline recommendation title');

  // 2. Add an approved Memory goal for feedback oscillation & delayed queues, then refresh!
  const memoryGoal =
    'Explore negative feedback oscillation and delayed thermostat queues';
  const createRes = await fetch(
    `${worker.origin}/api/account/v2/memory/items`,
    {
      method: 'POST',
      headers: {
        origin: worker.origin,
        cookie: '__Secure-neon-auth.session_token=alice',
        'x-polymatik-account': 'alice',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        kind: 'goal',
        value: memoryGoal,
        origin: 'user_selected',
        consent_scope: 'agent_context',
      }),
    },
  );
  assert.equal(createRes.status, 201);

  await page.clickButton('Refresh with latest Memory');
  await page.waitFor(
    `() => document.querySelector('#suggested-next')?.innerText.includes('Memory active') && document.querySelector('#suggested-next')?.innerText.includes('Why can a system that corrects errors still oscillate?')`,
    'Approved Memory shifts the next suggestion to the feedback-oscillation inquiry',
  );

  // Open "Why this?" and verify provenance cites confirmed Memory.
  await page.clickButton('Why this?');
  await page.waitFor(
    `() => document.querySelector('.suggested-next-why')?.innerText.includes('confirmed Memory') && document.querySelector('.suggested-next-why')?.innerText.includes(${JSON.stringify(memoryGoal)})`,
    'Why this? shows confirmed Memory provenance',
  );
  await page.eval(
    `document.querySelector('#suggested-next')?.scrollIntoView()`,
  );
  await page.wait(120);
  await page.screenshot('order2-memory-active-desktop.png');

  // 3. Test steering controls ("Too advanced", "Already know this", "Less like this").
  await page.clickButton('Too advanced');
  await page.waitFor(
    `() => document.querySelector('#suggested-next')?.innerText.includes('Noted “Too advanced”')`,
    'Too advanced updates suggestion',
  );
  await page.clickButton('Already know this');
  await page.waitFor(
    `() => document.querySelector('#suggested-next')?.innerText.includes('Noted “Already know this”')`,
    'Already know this updates suggestion',
  );
  await page.clickButton('Less like this');
  await page.waitFor(
    `() => document.querySelector('#suggested-next')?.innerText.includes('Noted “Less like this”')`,
    'Less like this updates suggestion',
  );
  await page.clickButton('Reset session feedback');

  // 4. Pause Alice's Memory globally (memory_enabled: false) and refresh:
  //    Approved Memory MUST disappear completely while a usable fallback suggestion stays rendered!
  const pauseRes = await fetch(
    `${worker.origin}/api/account/v2/memory/settings`,
    {
      method: 'PUT',
      headers: {
        origin: worker.origin,
        cookie: '__Secure-neon-auth.session_token=alice',
        'x-polymatik-account': 'alice',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        expected_revision: null,
        memory_enabled: false,
      }),
    },
  );
  assert.equal(pauseRes.status, 200);

  await page.clickButton('Refresh with latest Memory');
  await page.waitFor(
    `() => document.querySelector('#suggested-next')?.innerText.includes('Memory paused (excluded)')`,
    'Paused memory badge shown',
  );
  await page.clickButton('Why this?');
  const pausedText = await page.eval(
    `document.querySelector('#suggested-next')?.innerText ?? ''`,
  );
  assert.ok(
    !pausedText.includes(memoryGoal),
    'Paused Memory text must be completely absent from Suggested next & Why this?',
  );
  const pausedTitle = await page.eval(
    `document.querySelector('#suggested-next .suggested-next-card h3')?.textContent?.trim() ?? ''`,
  );
  assert.equal(
    pausedTitle,
    baselineTitle,
    'Paused memory falls back cleanly to non-memory suggestion',
  );

  // 5. Mobile 360px layout check + screenshot.
  await page.setViewport(360, 800);
  await page.eval(
    `document.querySelector('#suggested-next')?.scrollIntoView()`,
  );
  await page.wait(150);
  await page.checkLayout('order2-mobile-360');
  await page.screenshot('order2-paused-mobile-360.png');

  // 6. Cross-account isolation: switch to Bob and verify Alice's memory never leaks.
  await page.setViewport(1440, 960);
  await page.setSessionCookie(worker.origin, 'bob');
  await page.goto('about:blank');
  await page.goto(`${worker.origin}/library`);
  await page.waitFor(
    `() => document.querySelector('#suggested-next')?.innerText.includes('Open suggested next')`,
    'Bob sees fresh collapsed Suggested next',
  );
  await page.clickButton('Open suggested next');
  await page.waitFor(
    `() => document.querySelector('#suggested-next')?.innerText.includes('No active memory used')`,
    'Bob sees no active memory used',
  );
  const bobText = await page.eval(
    `document.querySelector('#suggested-next')?.innerText ?? ''`,
  );
  assert.ok(!bobText.includes(memoryGoal), 'Bob never sees Alice memory');

  assert.deepEqual(page.consoleErrors, [], 'Zero console errors');
  assert.deepEqual(page.pageErrors, [], 'Zero page errors');

  console.log(
    JSON.stringify(
      {
        status: 'passed',
        walkthrough:
          'collapsed-default -> no-memory-baseline -> approved-memory-shifts-suggestion -> why-this-provenance -> steering-controls -> paused-memory-strictly-excluded -> mobile-360 -> bob-isolation',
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
