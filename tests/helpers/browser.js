/**
 * Minimal browser driver over the Chrome DevTools Protocol. Uses the Chrome or
 * Edge already installed (or BROWSER_PATH) and Node's built-in WebSocket, so
 * no test dependency is needed. Clicks and typing are real input events.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const CANDIDATES = [
  process.env.BROWSER_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
].filter(Boolean);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function launchBrowser() {
  const exe = CANDIDATES.find((p) => fs.existsSync(p));
  if (!exe) throw new Error('No Chrome or Edge found. Set BROWSER_PATH to run the browser tests.');

  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'bizai-e2e-'));
  const proc = spawn(exe, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1', // tests never leave this machine
    '--disable-background-networking', '--disable-component-update', // helpers that outlive the browser
    '--disable-features=OptimizationGuideOnDeviceModel,OptimizationHints',
    '--force-prefers-reduced-motion', // no animation work, which slows a busy machine
    '--no-first-run', '--no-default-browser-check', '--window-size=1280,900', 'about:blank'], { stdio: 'ignore' });

  try {
    return await driveBrowser(proc, profile);
  } catch (err) {
    proc.kill(); // a browser left running would keep the test process alive
    throw err;
  }
}

async function driveBrowser(proc, profile) {
  const portFile = path.join(profile, 'DevToolsActivePort');
  for (let i = 0; !(fs.existsSync(portFile) && fs.readFileSync(portFile, 'utf8').includes('\n')); i++) {
    if (i > 200) throw new Error('Browser did not start');
    await sleep(100);
  }
  const [port, wsPath] = fs.readFileSync(portFile, 'utf8').trim().split('\n');
  let ws;
  for (let attempt = 1; ; attempt++) {
    ws = new WebSocket(`ws://127.0.0.1:${port.trim()}${wsPath.trim()}`);
    const connected = await new Promise((resolve) => { ws.onopen = () => resolve(true); ws.onerror = () => resolve(false); });
    if (connected) break;
    if (attempt === 10) throw new Error('Could not connect to the browser');
    await sleep(500); // on a busy machine it can need a moment after announcing its port
  }

  let nextId = 1;
  const pending = new Map();
  ws.onmessage = ({ data }) => {
    const msg = JSON.parse(data);
    if (!msg.id) return;
    const call = pending.get(msg.id);
    if (!call) return; // answered after its timeout
    pending.delete(msg.id);
    clearTimeout(call.timer);
    if (msg.error) call.reject(new Error(msg.error.message)); else call.resolve(msg.result);
  };
  // The browser can drop a command when a page navigates at the wrong moment.
  // Without a timeout, that would hang the whole run.
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const id = nextId++;
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`Browser did not answer ${method}`));
    }, 20000); // a computer short of memory can stall for seconds
    pending.set(id, { resolve, reject, timer });
    ws.send(JSON.stringify({ id, method, params, sessionId }));
  });

  /** A page in its own private context: separate storage, like a different person. */
  async function newPage() {
    const { browserContextId } = await send('Target.createBrowserContext');
    const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const cdp = (method, params) => send(method, params, sessionId);
    await cdp('Page.enable');

    const evaluate = async (expression) => {
      const { result, exceptionDetails } = await cdp('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
      return result.value;
    };
    const waitFor = async (expression, label, timeout = 25000) => {
      const end = Date.now() + timeout;
      for (;;) {
        // The page may be mid-navigation; treat errors as "not yet".
        const value = await evaluate(expression).catch(() => null);
        if (value) return value;
        if (Date.now() > end) {
          const seen = await evaluate('location.pathname + "\\n" + document.body.innerText.slice(0, 800)').catch(() => '');
          throw new Error(`Timed out waiting for ${label}. Page shows:\n${seen}`);
        }
        await sleep(50);
      }
    };
    const clickAt = async (finder, label) => {
      const point = await waitFor(`(() => {
        const el = ${finder};
        if (!el || el.disabled) return null;
        el.scrollIntoView({ block: 'center', behavior: 'instant' });
        const r = el.getBoundingClientRect();
        const x = r.left + r.width / 2, y = r.top + r.height / 2;
        const top = document.elementFromPoint(x, y);
        return top && (el === top || el.contains(top)) ? { x, y } : null;
      })()`, `clickable ${label}`);
      for (const type of ['mousePressed', 'mouseReleased']) {
        await cdp('Input.dispatchMouseEvent', { type, ...point, button: 'left', clickCount: 1 });
      }
    };

    return {
      cdp, evaluate,
      waitFor,
      /** Saves a picture when E2E_SCREENSHOT_DIR is set, to check a page by eye. */
      screenshot: async (name) => {
        if (!process.env.E2E_SCREENSHOT_DIR) return;
        const { data } = await cdp('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(path.join(process.env.E2E_SCREENSHOT_DIR, `${name}.png`), Buffer.from(data, 'base64'));
      },
      goto: (url) => cdp('Page.navigate', { url }),
      reload: () => cdp('Page.reload'),
      path: () => evaluate('location.pathname'),
      waitForPath: (p) => waitFor(`location.pathname === ${JSON.stringify(p)}`, `path ${p}`),
      waitForText: (text) => waitFor(`document.body.innerText.includes(${JSON.stringify(text)})`, `text "${text}"`),
      hasText: (text) => evaluate(`document.body.innerText.includes(${JSON.stringify(text)})`),
      click: (text) => clickAt(
        `[...document.querySelectorAll('button, a')].find((e) => e.innerText.trim().includes(${JSON.stringify(text)}))`, `"${text}"`),
      clickSelector: (css) => clickAt(`document.querySelector(${JSON.stringify(css)})`, css),
      type: async (css, text) => {
        await clickAt(`document.querySelector(${JSON.stringify(css)})`, css);
        await evaluate(`document.querySelector(${JSON.stringify(css)}).select()`);
        await cdp('Input.insertText', { text });
      },
      /** Date and time pickers take their value directly; their typing order depends on locale. */
      setValue: (css, value) => waitFor(`(() => {
        const el = document.querySelector(${JSON.stringify(css)});
        if (!el) return false;
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, ${JSON.stringify(value)});
        el.dispatchEvent(new Event('input', { bubbles: true }));
        return true;
      })()`, css),
    };
  }

  return {
    newPage,
    close: async () => {
      const exited = new Promise((r) => proc.once('exit', r));
      await send('Browser.close').catch(() => {});
      await Promise.race([exited, sleep(5000)]);
      if (proc.exitCode === null) proc.kill();
      ws.close();
      try {
        fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
      } catch (err) {
        console.warn(`Could not remove the temporary browser profile ${profile}: ${err.code}`);
      }
    },
  };
}

export { launchBrowser };
