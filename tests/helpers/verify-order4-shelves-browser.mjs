/* global WebSocket */
/**
 * Real Chrome CDP verification for Handoff V2 Order 4:
 * Shelf management — multi-shelf membership, rename, second-device stale-write
 * conflict recovery preserving unsent draft, explicit delete retaining other
 * shelves & saved Library items, 360px mobile layout, and Bob isolation.
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startAccountWebWorker } from './account-web-worker.mjs';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const SCREENSHOT_DIR = join(
  process.cwd(),
  '.cache',
  'verification',
  'order-4-shelves',
);

async function waitForDevTools(port) {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (res.ok) return await res.json();
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Chrome DevTools did not open on port ${port}`);
}

class CdpClient {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 1;
    this.pending = new Map();
    this.consoleErrors = [];
    this.pageErrors = [];
    ws.addEventListener('message', (event) => {
      const msg = JSON.parse(String(event.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      } else if (msg.method === 'Runtime.consoleAPICalled') {
        if (msg.params?.type === 'error') {
          this.consoleErrors.push(
            (msg.params.args ?? [])
              .map((a) => a.value ?? a.description ?? '')
              .join(' '),
          );
        }
      } else if (msg.method === 'Runtime.exceptionThrown') {
        this.pageErrors.push(
          msg.params?.exceptionDetails?.text ?? 'Unknown page exception',
        );
      }
    });
  }
  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      throw new Error(
        `Eval exception: ${res.exceptionDetails.exception?.description ?? res.exceptionDetails.text}`,
      );
    }
    return res.result?.value;
  }
  async waitFor(predicateJs, label, timeoutMs = 15_000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (await this.eval(`Boolean(${predicateJs})`)) return;
      await new Promise((r) => setTimeout(r, 120));
    }
    const text = await this.eval('document.body.innerText.slice(0, 1500)');
    throw new Error(`Timed out waiting for ${label}. Body:\n${text}`);
  }
  async screenshot(filePath) {
    const { data } = await this.send('Page.captureScreenshot', {
      format: 'png',
    });
    await writeFile(filePath, Buffer.from(data, 'base64'));
  }
  close() {
    this.ws.close();
  }
}

async function openCdp(port) {
  const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const page = list.find((t) => t.type === 'page');
  if (!page?.webSocketDebuggerUrl) throw new Error('No Chrome page target');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });
  const cdp = new CdpClient(ws);
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Network.enable');
  return cdp;
}

async function clickButtonByText(cdp, text) {
  const clicked = await cdp.eval(`(() => {
    const btn = [...document.querySelectorAll('button')].find(
      (b) => !b.disabled && b.textContent?.trim() === ${JSON.stringify(text)}
    );
    if (!btn) return false;
    btn.scrollIntoView({ block: 'center' });
    btn.click();
    return true;
  })()`);
  assert.equal(clicked, true, `Expected enabled button "${text}"`);
}

async function setInputValue(cdp, selector, value) {
  const ok = await cdp.eval(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return false;
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    setter.call(el, ${JSON.stringify(value)});
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`);
  assert.equal(ok, true, `Expected input "${selector}"`);
}

async function run() {
  await mkdir(SCREENSHOT_DIR, { recursive: true });
  const env = await startAccountWebWorker();
  const profileDir = await mkdtemp(join(tmpdir(), 'polymatik-order4-chrome-'));
  const port = 9249;
  const chrome = spawn(
    CHROME,
    [
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${profileDir}`,
      '--window-size=1440,980',
      'about:blank',
    ],
    { stdio: 'ignore' },
  );

  let cdp;
  try {
    await waitForDevTools(port);
    cdp = await openCdp(port);

    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 980,
      deviceScaleFactor: 2,
      mobile: false,
    });

    await cdp.send('Network.setCookie', {
      name: '__Secure-neon-auth.session_token',
      value: 'alice',
      url: env.origin,
      path: '/',
      secure: true,
      httpOnly: true,
      sameSite: 'Lax',
    });

    // 1. Open /library and open My shelves.
    await cdp.send('Page.navigate', { url: `${env.origin}/library` });
    await cdp.waitFor(
      `document.querySelector('#my-shelves') && document.body.innerText.includes('Open my shelves')`,
      'My shelves collapsed on /library',
    );
    await clickButtonByText(cdp, 'Open my shelves');
    await cdp.waitFor(
      `document.querySelector('#new-shelf-name')`,
      'My shelves opened',
    );

    // 2. Create Shelf 1 & add fixture-0.
    await setInputValue(cdp, '#new-shelf-name', 'Feedback across systems');
    await clickButtonByText(cdp, 'Create shelf');
    await cdp.waitFor(
      `document.querySelector('#my-shelves').innerText.includes('Created private shelf')`,
      'Shelf 1 created',
    );
    await clickButtonByText(cdp, 'Add to shelf');
    await cdp.waitFor(
      `document.querySelector('#my-shelves').innerText.includes('Added to “Feedback across systems” (1 item).')`,
      'fixture-0 added to Shelf 1',
    );

    // 3. Create Shelf 2 & add the SAME saved resource (multi-shelf membership!).
    await setInputValue(cdp, '#new-shelf-name', 'Queue control');
    await clickButtonByText(cdp, 'Create shelf');
    await cdp.waitFor(
      `document.querySelector('#my-shelves').innerText.includes('Created private shelf “Queue control”')`,
      'Shelf 2 created',
    );
    await clickButtonByText(cdp, 'Add to shelf');
    await cdp.waitFor(
      `document.querySelector('#my-shelves').innerText.includes('Also on: Feedback across systems')`,
      'Multi-shelf indicator shown on Shelf 2',
    );

    // 4. Simulate second-device concurrent edit on Shelf 2 via fixture shelfStore!
    const aliceShelves = env.api.shelfStore.get('alice');
    const shelf2 = [...aliceShelves.values()].find(
      (s) => s.name === 'Queue control',
    );
    assert.ok(shelf2, 'Expected Shelf 2 in fixture store');

    // Open rename form on Shelf 2 and type a draft.
    await clickButtonByText(cdp, 'Rename shelf');
    await cdp.waitFor(
      `document.querySelector('#rename-shelf-input')`,
      'Rename input visible',
    );
    await setInputValue(cdp, '#rename-shelf-input', 'Control & Queues');

    // Second device mutates Shelf 2 revision behind the scenes.
    aliceShelves.set(shelf2.shelf_id, {
      ...shelf2,
      name: 'Remote Device Name',
      revision: crypto.randomUUID(),
      updated_at: new Date().toISOString(),
    });

    // Device 1 attempts Save name -> 409 SHELF_CONFLICT -> draft MUST be preserved!
    await clickButtonByText(cdp, 'Save name');
    await cdp.waitFor(
      `document.querySelector('#my-shelves').innerText.includes('unsent shelf name is preserved')`,
      'Stale-write conflict surfaced with draft preservation message',
    );
    const preservedDraft = await cdp.eval(
      `document.querySelector('#rename-shelf-input')?.value`,
    );
    assert.equal(
      preservedDraft,
      'Control & Queues',
      'Unsent rename draft must survive 409 conflict',
    );

    // Click Reload shelves -> latest remote name loads AND unsent draft stays in input.
    await clickButtonByText(cdp, 'Reload shelves');
    await cdp.waitFor(
      `document.querySelector('#my-shelves').innerText.includes('Remote Device Name') && document.querySelector('#my-shelves').innerText.includes('Your unsent rename draft is ready')`,
      'Reload shelves recovered remote state while keeping draft',
    );
    const draftAfterReload = await cdp.eval(
      `document.querySelector('#rename-shelf-input')?.value`,
    );
    assert.equal(draftAfterReload, 'Control & Queues');

    // Now Save name succeeds with fresh revision!
    await clickButtonByText(cdp, 'Save name');
    await cdp.waitFor(
      `document.querySelector('#my-shelves').innerText.includes('Renamed shelf to “Control & Queues”')`,
      'Rename succeeded after conflict reload',
    );

    await cdp.eval(
      `document.querySelector('#my-shelves').scrollIntoView({ block: 'start' })`,
    );
    await new Promise((r) => setTimeout(r, 200));
    await cdp.screenshot(
      join(SCREENSHOT_DIR, 'order4-multishelf-renamed-desktop.png'),
    );

    // 5. Explicit Delete shelf confirmation on Shelf 2 -> Shelf 1 and saved Library item stay intact!
    await clickButtonByText(cdp, 'Delete shelf');
    await cdp.waitFor(
      `document.querySelector('#my-shelves').innerText.includes('Every saved resource, other shelf membership, and study note stays in your Account Library')`,
      'Explicit delete confirmation shown',
    );
    await clickButtonByText(cdp, 'Confirm delete shelf');
    await cdp.waitFor(
      `document.querySelector('#my-shelves').innerText.includes('Deleted shelf “Control & Queues”')`,
      'Shelf 2 deleted cleanly',
    );

    // Confirm Shelf 1 still exists with 1 item and Account Library still has fixture-0.
    const afterDeleteCheck = await cdp.eval(`(() => {
      const txt = document.querySelector('#my-shelves')?.innerText ?? '';
      return {
        hasShelf1: txt.includes('Feedback across systems') && txt.includes('1 item'),
        shelf2Gone: !txt.includes('Control & Queues'),
      };
    })()`);
    assert.equal(
      afterDeleteCheck.hasShelf1,
      true,
      'Shelf 1 and its membership must survive deleting Shelf 2',
    );
    assert.equal(
      env.api.saves.get('alice')?.has('fixture-0'),
      true,
      'Underlying Account Library save must survive shelf deletion',
    );

    // 6. Check 360px mobile viewport layout (0px overflow).
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 360,
      height: 780,
      deviceScaleFactor: 2,
      mobile: true,
    });
    await clickButtonByText(cdp, 'Open shelf');
    await cdp.waitFor(
      `document.querySelector('#my-shelves').innerText.includes('OPEN SHELF')`,
      'Shelf 1 opened on 360px viewport',
    );
    await cdp.eval(
      `document.querySelector('#my-shelves').scrollIntoView({ block: 'start' })`,
    );
    await new Promise((r) => setTimeout(r, 200));
    const overflow360 = await cdp.eval(
      `document.documentElement.scrollWidth - window.innerWidth`,
    );
    assert.equal(
      overflow360,
      0,
      `Expected 0px horizontal overflow at 360px, got ${overflow360}px`,
    );
    await cdp.screenshot(
      join(SCREENSHOT_DIR, 'order4-shelf-retained-mobile-360.png'),
    );

    // 7. Cross-account isolation: Bob sees zero of Alice's shelves.
    await cdp.send('Network.clearBrowserCookies');
    await cdp.send('Network.setCookie', {
      name: '__Secure-neon-auth.session_token',
      value: 'bob',
      url: env.origin,
      path: '/',
      secure: true,
      httpOnly: true,
      sameSite: 'Lax',
    });
    await cdp.send('Page.navigate', { url: 'about:blank' });
    await new Promise((r) => setTimeout(r, 100));
    await cdp.send('Page.navigate', { url: `${env.origin}/library` });
    await cdp.waitFor(
      `document.querySelector('#my-shelves') && document.body.innerText.includes('Open my shelves')`,
      'Bob /library loaded',
    );
    await clickButtonByText(cdp, 'Open my shelves');
    await cdp.waitFor(
      `document.querySelector('#my-shelves').innerText.includes('No shelves yet.')`,
      'Bob has empty shelves',
    );
    const bobText = await cdp.eval(
      `document.querySelector('#my-shelves').innerText`,
    );
    assert.equal(bobText.includes('Feedback across systems'), false);
    assert.equal(bobText.includes('Control & Queues'), false);

    assert.equal(
      cdp.consoleErrors.length,
      0,
      `Console errors: ${cdp.consoleErrors.join('; ')}`,
    );
    assert.equal(
      cdp.pageErrors.length,
      0,
      `Page errors: ${cdp.pageErrors.join('; ')}`,
    );
    console.log(
      JSON.stringify({
        ok: true,
        checks: [
          'multi-shelf-membership',
          'second-device-conflict-draft-preserved',
          'reload-recovery-and-rename',
          'explicit-delete-retains-other-shelf-and-save',
          'mobile-360-zero-overflow',
          'bob-isolation',
        ],
        overflow360,
        screenshots: [
          join(SCREENSHOT_DIR, 'order4-multishelf-renamed-desktop.png'),
          join(SCREENSHOT_DIR, 'order4-shelf-retained-mobile-360.png'),
        ],
      }),
    );
  } finally {
    cdp?.close();
    chrome.kill('SIGTERM');
    await rm(profileDir, { recursive: true, force: true }).catch(() => {});
    await env.stop();
  }
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
