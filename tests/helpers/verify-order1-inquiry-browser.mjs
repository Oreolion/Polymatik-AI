// Order 1 (Handoff V2) real-browser verification for the Explanation & Application
// Studio ("Why can a system that corrects errors still oscillate?").
// Verifies: prior knowledge, independent vs hinted assistance, rubric criteria,
// explainable follow-up routing (error-only -> delayed thermostat; error+delay ->
// queue transfer), learner disagreement/correction preserving original attempt,
// memory decline + approval, account sync across fresh device, alice/bob isolation,
// and desktop/mobile layout with zero overflow or console errors.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const CHROME =
  process.env.CHROME_PATH ??
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const ARTIFACTS = resolve('.cache/verification/order-1-inquiry');
await mkdir(ARTIFACTS, { recursive: true });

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
  const userDataDir = resolve('.cache/chrome-order1-profile');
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
  }
  async setViewport(width, height) {
    await this.cdp.send(
      'Emulation.setDeviceMetricsOverride',
      { width, height, deviceScaleFactor: 2, mobile: width <= 420 },
      this.sessionId,
    );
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
    await this.wait(250);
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
      `document.querySelector('#inquiry-studio')?.innerText?.slice(0, 600) ?? document.body?.innerText?.slice(0, 400)`,
    ).catch(() => '');
    throw new Error(`Timed out waiting for: ${label} (diag=${diag})`);
  }
  async clickButton(text, rootSelector = '#inquiry-studio') {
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

let helperProc;
let chromeProc;
let cdp;

try {
  helperProc = await startHelper(
    'tests/helpers/learn-account-browser.mjs',
    ['--port', '5211'],
    'Learn + Account Sync synthetic preview',
  );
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

  await page.goto('http://127.0.0.1:5211/learn#inquiry-studio');
  await page.waitFor(
    `() => document.querySelector('#inquiry-studio')?.innerText.includes('Why can a system that corrects errors still oscillate?')`,
    'Inquiry studio mounted',
  );
  // Zero implicit account fetches on load.
  const initialStats = await (
    await fetch('http://127.0.0.1:5211/__fixture/stats')
  ).json();
  assert.equal(initialStats.requestCount, 0, 'Zero implicit account calls');

  // 1. Connect to prior knowledge and submit an error-only explanation (no hints -> independent).
  await page.setInput(
    '#inquiry-prior-knowledge',
    'A home thermostat switches the heater off once the room reaches the setpoint.',
  );
  const attempt1 =
    'Negative feedback compares the room temperature to a target setpoint and turns the heater off to reduce the error.';
  await page.setInput('#inquiry-attempt', attempt1);
  await page.clickButton('Check attempt');
  await page.waitFor(
    `() => document.querySelector('#inquiry-studio')?.innerText.includes('Open delayed thermostat exercise')`,
    'Error-only attempt routes to delayed thermostat exercise with reason',
  );
  await page.eval(
    `document.querySelector('#inquiry-studio')?.scrollIntoView()`,
  );
  await page.wait(120);
  await page.screenshot('order1-feedback-desktop.png');

  // 2. Learner records a disagreement/correction while retaining Attempt 1 verbatim.
  await page.clickButton('Disagree or add a correction');
  await page.setInput(
    '#inquiry-correction-note',
    'I focused on the sensor loop first before adding lag.',
  );
  await page.clickButton('Save correction');
  await page.waitFor(
    `() => document.querySelector('#inquiry-studio')?.innerText.includes('Learner disagreement recorded:')`,
    'Learner disagreement recorded',
  );

  // 3. Learner opens hints -> assistance badge switches to Assisted, then starts a fresh independent retry.
  await page.clickButton('Show hints (records attempt as assisted)');
  await page.waitFor(
    `() => document.querySelector('#inquiry-studio')?.innerText.includes('Assisted (hints opened)')`,
    'Hint opening records assisted mode',
  );
  await page.clickButton('Start fresh independent retry');
  await page.waitFor(
    `() => document.querySelector('#inquiry-studio')?.innerText.includes('Independent (no hints opened)')`,
    'Fresh retry restores independent mode',
  );
  const attempt2 =
    'The controller pushes back against the error from its target, but sensing and heating delay make the correction arrive late and overshoot, creating repeated swings.';
  await page.setInput('#inquiry-attempt', attempt2);
  await page.clickButton('Check attempt');
  await page.waitFor(
    `() => document.querySelector('#inquiry-studio')?.innerText.includes('Open queue transfer exercise')`,
    'Complete independent explanation routes to queue transfer exercise',
  );

  // 4. Follow suggestion into Queue transfer and submit prediction + analogy limit.
  await page.clickButton('Open queue transfer exercise');
  const attempt3 =
    'While new servers take 5 minutes to boot, the autoscaler sees stale latency and over-scales past the burst, then scales down too far and oscillates. Unlike a room thermostat, a software queue can face client retries and dropped requests under saturation.';
  await page.setInput('#inquiry-attempt', attempt3);
  await page.clickButton('Check attempt');
  await page.waitFor(
    `() => document.querySelector('#inquiry-studio')?.innerText.includes('Preserved attempt history (3 attempts)')`,
    'All 3 attempts preserved in history',
  );

  // 5. Decline memory -> verify workspace remains usable, then re-open and approve memory + sync to account!
  await page.clickButton('Decline memory update');
  await page.waitFor(
    `() => document.querySelector('#inquiry-studio')?.innerText.includes('Memory update declined.')`,
    'Memory decline handled cleanly',
  );
  await page.clickButton('Review again');
  await page.clickButton('Open account inquiry sync');
  await page.waitFor(
    `() => document.querySelector('#inquiry-studio')?.innerText.includes('Save inquiry to account')`,
    'Account inquiry sync panel opened',
  );
  await page.clickButton('Approve & save to Memory');
  await page.waitFor(
    `() => document.querySelector('#inquiry-studio')?.innerText.includes('Approved memory saved to your account.')`,
    'Approved memory saved to account',
  );
  await page.clickButton('Save inquiry to account');
  await page.waitFor(
    `() => document.querySelector('#inquiry-studio')?.innerText.includes('Inquiry attempts saved privately to your account.')`,
    'Inquiry saved to account',
  );
  const aliceMemories = await (
    await fetch('http://127.0.0.1:5211/__fixture/memories?account=alice')
  ).json();
  assert.equal(aliceMemories.items.length, 1);

  // 6. Simulate a second session / fresh device and reload inquiry from account.
  await page.clickButton('Simulate fresh device', 'body');
  await page.wait(200);
  await page.clickButton('Open account inquiry sync');
  await page.clickButton('Load inquiry from account');
  await page.waitFor(
    `() => document.querySelector('#inquiry-studio')?.innerText.includes('Preserved attempt history (3 attempts)') && document.querySelector('#inquiry-studio')?.innerText.includes('Disagreement: I focused on the sensor loop first before adding lag.')`,
    'Resumed all 3 attempts and disagreement across fresh device',
  );
  const resumedHistory = await page.eval(
    `document.querySelector('.inquiry-history')?.innerText ?? ''`,
  );
  assert.ok(resumedHistory.includes(attempt1), 'Original Attempt 1 retained');
  assert.ok(resumedHistory.includes(attempt3), 'Transfer Attempt 3 retained');

  // 7. Mobile 360px layout check + screenshot.
  await page.setViewport(360, 800);
  await page.eval(
    `document.querySelector('#inquiry-studio')?.scrollIntoView()`,
  );
  await page.wait(150);
  await page.checkLayout('order1-mobile-360');
  await page.screenshot('order1-mobile-360.png');

  // 8. Cross-account isolation: switch to Bob and verify Alice's attempts never appear.
  await page.setViewport(1440, 960);
  await page.eval(`(() => {
    const sel = document.querySelector('select');
    const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set;
    setter?.call(sel, 'bob');
    sel.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  await page.wait(200);
  const bobBeforeLoad = await page.eval(
    `document.querySelector('#inquiry-studio')?.innerText ?? ''`,
  );
  assert.ok(
    !bobBeforeLoad.includes(attempt1),
    'Switching from Alice to Bob must immediately clear Alice inquiry text',
  );
  await page.clickButton('Open account inquiry sync');
  await page.clickButton('Load inquiry from account');
  await page.waitFor(
    `() => document.querySelector('#inquiry-studio')?.innerText.includes('No saved account inquiry yet.')`,
    'Bob has zero access to Alice inquiry',
  );

  assert.deepEqual(page.consoleErrors, [], 'Zero console errors');
  assert.deepEqual(page.pageErrors, [], 'Zero page errors');

  console.log(
    JSON.stringify(
      {
        status: 'passed',
        walkthrough:
          'prior-knowledge -> error-only -> delayed-thermostat -> disagreement -> hints-assisted -> independent-retry -> queue-transfer -> memory-decline-and-approve -> account-sync -> fresh-device-resume -> mobile-360 -> bob-isolation',
        artifactsDir: ARTIFACTS,
      },
      null,
      2,
    ),
  );
} finally {
  cdp?.close();
  chromeProc?.kill('SIGTERM');
  helperProc?.kill('SIGTERM');
}
