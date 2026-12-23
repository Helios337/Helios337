// Drives the Chrome that is already on the machine (GitHub's runners have it),
// and serves this folder to it. No packages needed.
import { spawn } from 'node:child_process';
import { access, mkdtemp, readFile, rm } from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('..', import.meta.url));

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp',
};
const CHROMES = [
  process.env.CHROME_PATH, '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean);

/** Serves the repository on a free local port. */
export async function serve(root = ROOT) {
  const server = http.createServer(async (request, response) => {
    const name = decodeURIComponent(new URL(request.url, 'http://local').pathname);
    const file = path.join(root, path.normalize(name.endsWith('/') ? `${name}index.html` : name));
    try {
      const body = await readFile(file);
      response.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
      response.end(body);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise((done) => { server.listen(0, '127.0.0.1', done); });
  return { url: `http://127.0.0.1:${server.address().port}`, close: () => server.close() };
}

export async function openChrome({ width = 1280, height = 800, scale = 1, mobile = false, flags = [] } = {}) {
  let binary;
  for (const file of CHROMES) if (!binary && await access(file).then(() => true, () => false)) binary = file;
  if (!binary) throw new Error('Chrome was not found. Set CHROME_PATH to its location.');
  const profile = await mkdtemp(path.join(os.tmpdir(), 'library-chrome-'));
  const chrome = spawn(binary, [
    '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--hide-scrollbars',
    '--no-default-browser-check', '--mute-audio', ...flags, 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe'] });
  const address = await new Promise((done, fail) => {
    let text = '';
    chrome.stderr.on('data', (part) => {
      text += part;
      const found = text.match(/ws:\/\/\S+/);
      if (found) done(found[0]);
    });
    chrome.on('exit', () => fail(new Error(`Chrome closed at start:\n${text}`)));
    setTimeout(() => fail(new Error('Chrome did not start in 30 seconds')), 30000).unref();
  });

  const socket = new WebSocket(address);
  await new Promise((done, fail) => { socket.onopen = done; socket.onerror = fail; });
  const waiting = new Map();
  const messages = [];
  let last = 0, session;
  const send = (method, params = {}, sessionId = session) => new Promise((done, fail) => {
    last += 1;
    waiting.set(last, { done, fail, method });
    socket.send(JSON.stringify({ id: last, method, params, sessionId }));
  });
  socket.onmessage = ({ data }) => {
    const { id, result, error, method, params } = JSON.parse(data);
    if (id) {
      const { done, fail, method: asked } = waiting.get(id);
      waiting.delete(id);
      if (error) fail(new Error(`${asked}: ${error.message}`)); else done(result);
    } else if (method === 'Runtime.exceptionThrown') {
      messages.push(`error: ${params.exceptionDetails.exception?.description ?? params.exceptionDetails.text}`);
    } else if (method === 'Runtime.consoleAPICalled') {
      messages.push(`${params.type}: ${params.args.map((a) => a.value ?? a.description).join(' ')}`);
    } else if (method === 'Log.entryAdded') {
      messages.push(`${params.entry.level}: ${params.entry.text} ${params.entry.url ?? ''}`);
    }
  };

  const { targetInfos } = await send('Target.getTargets');
  const page = targetInfos.find((t) => t.type === 'page');
  ({ sessionId: session } = await send('Target.attachToTarget', { targetId: page.targetId, flatten: true }));
  await Promise.all(['Page', 'Runtime', 'Log', 'Network'].map((part) => send(`${part}.enable`)));
  const resize = (w, h, s = scale, m = mobile) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: s, mobile: m });
  await resize(width, height);
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });

  const run = async (code) => {
    const { result, exceptionDetails } = await send('Runtime.evaluate', { expression: code, awaitPromise: true, returnByValue: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };
  return {
    send, run, resize, messages,
    open: (url) => send('Page.navigate', { url }),
    async mouse(x, y, press = false) {
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
      if (!press) return;
      for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
    },
    async key(key, code = key) {
      const keys = { Enter: 13, Escape: 27, Tab: 9, ArrowLeft: 37, ArrowRight: 39 };
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: keys[key], text: key === 'Enter' ? '\r' : undefined });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: keys[key] });
    },
    /** Waits until an expression is true in the page. */
    async until(code, seconds = 60) {
      const end = Date.now() + seconds * 1000;
      while (Date.now() < end) {
        if (await run(code).catch(() => false)) return;
        await new Promise((done) => { setTimeout(done, 100); });
      }
      throw new Error(`Timed out waiting for: ${code}\n${messages.join('\n')}`);
    },
    async photograph({ format = 'png', quality, transparent = false, clip } = {}) {
      await send('Emulation.setDefaultBackgroundColorOverride', transparent ? { color: { r: 0, g: 0, b: 0, a: 0 } } : {});
      const { data } = await send('Page.captureScreenshot', { format, quality, clip: clip && { scale: 1, ...clip } });
      return Buffer.from(data, 'base64');
    },
    async close() {
      const gone = new Promise((done) => { chrome.on('exit', done); });
      socket.close();
      chrome.kill();
      await gone;
      await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {});
    },
  };
}
