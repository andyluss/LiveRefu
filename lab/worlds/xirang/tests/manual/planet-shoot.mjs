#!/usr/bin/env node
/* ============================================================================
   tests/manual/planet-shoot.mjs — 用本机 Chrome (CDP) 给 planet.js 做视觉 / 控制台 / 生命周期验收
   ----------------------------------------------------------------------------
   用法：
     node tests/manual/planet-shoot.mjs                 # 全套：桌面 + 移动 + fallback + reduced + 生命周期
     node tests/manual/planet-shoot.mjs --only desktop  # 只跑桌面
     node tests/manual/planet-shoot.mjs --only mobile
     node tests/manual/planet-shoot.mjs --only fallback
     node tests/manual/planet-shoot.mjs --only reduced
     node tests/manual/planet-shoot.mjs --only bare
     node tests/manual/planet-shoot.mjs --only lifecycle
     node tests/manual/planet-shoot.mjs --keep-open     # 产物留在 .tmp/planet 供调试
   依赖：只用 Node 内置模块（>=22 有全局 WebSocket）+ 本机 Google Chrome。
   ========================================================================== */

import { spawn } from 'node:child_process';
import { mkdir, writeFile, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const OUT = HERE;
const TMP = path.join(ROOT, '.tmp/planet');
const CHROME = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const CHROME_FLAGS = [
  '--headless=new',
  '--no-first-run',
  '--no-default-browser-check',
  '--disable-background-networking',
  '--disable-background-timer-throttling',
  '--disable-backgrounding-occluded-windows',
  '--disable-renderer-backgrounding',
  '--hide-scrollbars',
  '--mute-audio',
  '--enable-gpu',
  '--ignore-gpu-blocklist',
  '--use-angle=metal',
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------------------------------------------------------------- helpers */
async function freePort() {
  return await new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

async function startServer() {
  const port = await freePort();
  const child = spawn(process.execPath, ['serve.mjs', '--port', String(port)], {
    cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', () => {});
  child.stderr.on('data', () => {});
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(base + '/tests/manual/planet.html');
      if (r.ok) return { base, child, port };
    } catch (e) { /* retry */ }
    await sleep(100);
  }
  child.kill('SIGKILL');
  throw new Error('static server did not start on ' + base);
}

class CDP {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.nextId = 1;
    this.pending = new Map();
    this.handlers = new Map();
    this.events = [];
    this.ws = null;
  }
  async connect() {
    this.ws = new WebSocket(this.wsUrl);
    await new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', (e) => reject(new Error('CDP websocket error: ' + (e.message || e))), { once: true });
    });
    this.ws.addEventListener('message', (ev) => {
      let msg;
      try { msg = JSON.parse(String(ev.data)); } catch (e) { return; }
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else resolve(msg.result);
      } else if (msg.method) {
        this.events.push(msg);
        const list = this.handlers.get(msg.method);
        if (list) for (const fn of list) { try { fn(msg.params); } catch (e) {} }
      }
    });
    return this;
  }
  on(method, fn) {
    if (!this.handlers.has(method)) this.handlers.set(method, []);
    this.handlers.get(method).push(fn);
  }
  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expression, { awaitPromise = false, returnByValue = true } = {}) {
    const r = await this.send('Runtime.evaluate', { expression, awaitPromise, returnByValue, userGesture: true });
    if (r.exceptionDetails) {
      throw new Error('evaluate failed: ' + (r.exceptionDetails.text || '') + ' ' + (r.exceptionDetails.exception?.description || ''));
    }
    return r.result ? r.result.value : undefined;
  }
  close() { try { this.ws && this.ws.close(); } catch (e) {} }
}

async function launchChrome(userDir) {
  await rm(userDir, { recursive: true, force: true });
  const child = spawn(CHROME, [
    ...CHROME_FLAGS,
    '--remote-debugging-port=0',
    `--user-data-dir=${userDir}`,
    'about:blank',
  ], { stdio: ['ignore', 'pipe', 'pipe'] });
  let buf = '';
  const wsUrl = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Chrome DevTools endpoint timeout\n' + buf.slice(-800))), 20000);
    child.stderr.on('data', (chunk) => {
      buf += String(chunk);
      const m = buf.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (m) { clearTimeout(timer); resolve(m[1]); }
    });
    child.on('exit', (code) => { clearTimeout(timer); reject(new Error('Chrome exited early: ' + code + '\n' + buf.slice(-800))); });
  });
  const port = Number(new URL(wsUrl).port);
  let pageWs = null;
  for (let i = 0; i < 80; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      const page = list.find((t) => t.type === 'page');
      if (page && page.webSocketDebuggerUrl) { pageWs = page.webSocketDebuggerUrl; break; }
    } catch (e) {}
    await sleep(100);
  }
  if (!pageWs) throw new Error('no page target from Chrome');
  const cdp = new CDP(pageWs);
  await cdp.connect();
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Log.enable');
  return { child, cdp };
}

function attachConsoleCollector(cdp, bucket) {
  cdp.on('Runtime.consoleAPICalled', (p) => {
    const text = (p.args || []).map((a) => a.value !== undefined ? String(a.value) : (a.description || a.type)).join(' ');
    bucket.push({ kind: 'console.' + p.type, text });
  });
  cdp.on('Runtime.exceptionThrown', (p) => {
    bucket.push({ kind: 'exception', text: p.exceptionDetails?.exception?.description || p.exceptionDetails?.text || 'exception' });
  });
  cdp.on('Log.entryAdded', (p) => {
    if (p.entry && (p.entry.level === 'error' || p.entry.level === 'warning')) {
      bucket.push({ kind: 'log.' + p.entry.level, text: p.entry.text, url: p.entry.url || '' });
    }
  });
}

async function waitFor(cdp, expr, timeoutMs = 20000, every = 120) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try {
      const v = await cdp.eval(expr);
      if (v) return v;
    } catch (e) { /* page may be navigating */ }
    await sleep(every);
  }
  throw new Error('waitFor timeout: ' + expr);
}

async function setViewport(cdp, { width, height, dpr = 1, mobile = false }) {
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width, height, deviceScaleFactor: dpr, mobile,
    screenWidth: width, screenHeight: height,
  });
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: !!mobile, maxTouchPoints: mobile ? 5 : 1 });
}

async function capture(cdp, outPath) {
  const shot = await cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true, captureBeyondViewport: false });
  await writeFile(outPath, Buffer.from(shot.data, 'base64'));
  return outPath;
}

/* ---------------------------------------------------------------- main */
export async function run(opts = {}) {
  const only = opts.only || 'all';
  const want = (name) => only === 'all' || only === name;
  await mkdir(OUT, { recursive: true });
  await mkdir(TMP, { recursive: true });
  const server = await startServer();
  const chrome = await launchChrome(path.join(TMP, 'chrome-shoot'));
  const { cdp } = chrome;
  const consoleBucket = [];
  attachConsoleCollector(cdp, consoleBucket);
  const results = { startedAt: new Date().toISOString(), runs: {}, notes: [] };
  const page = (q = '') => `${server.base}/tests/manual/planet.html${q}`;

  const shot = async ({ name, query = '', width, height, dpr = 1, mobile = false, waitMs = 2800, measure = false, checks = null }) => {
    const before = consoleBucket.length;
    await setViewport(cdp, { width, height, dpr, mobile });
    await cdp.send('Page.navigate', { url: page(query) });
    await waitFor(cdp, `window.__planetReady === true`, 25000);
    await sleep(waitMs);
    const diag = await cdp.eval(`window.__planetStage ? window.__planetStage.getDiagnostics() : null`);
    let perf = null;
    if (measure) {
      perf = await cdp.eval(`(async () => {
        const t0 = performance.now(); let n = 0;
        await new Promise((res) => { function f(){ n++; if (performance.now() - t0 < 2500) requestAnimationFrame(f); else res(); } requestAnimationFrame(f); });
        const dt = performance.now() - t0;
        return { rafFps: +(n / (dt / 1000)).toFixed(1), frames: n, diag: window.__planetStage.getDiagnostics() };
      })()`, { awaitPromise: true });
    }
    let extra = null;
    if (checks) extra = await checks(cdp);
    const outPath = path.join(OUT, name);
    await capture(cdp, outPath);
    const run = {
      name, file: outPath, query, width, height, dpr, mobile,
      diag, perf, extra,
      console: consoleBucket.slice(before),
      pageErrors: await cdp.eval(`window.__planetErrors || []`),
    };
    results.runs[name] = run;
    return run;
  };

  try {
    if (want('desktop')) {
      await shot({ name: 'planet-1440.png', query: '?debug=0', width: 1440, height: 900, dpr: 1, waitMs: 3200, measure: true });
    }
    if (want('hidpi')) {
      await shot({ name: 'planet-1440@dpr175.png', query: '?pr=1.75', width: 1440, height: 900, dpr: 1, waitMs: 3000, measure: true });
    }
    if (want('bare')) {
      await shot({ name: 'planet-bare-1440.png', query: '?bare=1', width: 1440, height: 900, dpr: 1, waitMs: 2600, measure: true });
    }
    if (want('mobile')) {
      await shot({ name: 'planet-mobile.png', query: '', width: 390, height: 844, dpr: 1, mobile: true, waitMs: 3000, measure: true });
      await shot({ name: 'planet-mobile@2x.png', query: '', width: 390, height: 844, dpr: 2, mobile: true, waitMs: 2400, measure: true });
    }
    if (want('fallback')) {
      await shot({
        name: 'planet-fallback-1440.png', query: '?fallback=1', width: 1440, height: 900, dpr: 1, waitMs: 900,
        checks: async (c) => await c.eval(`({ mode: window.__planetStage.mode, isFallback: window.__planetStage.isFallback, state: document.getElementById('planet-canvas').dataset.planetState })`),
      });
      await shot({
        name: 'planet-fallback-mobile.png', query: '?fallback=1', width: 390, height: 844, dpr: 2, mobile: true, waitMs: 800,
      });
    }
    if (want('reduced')) {
      await shot({
        name: 'planet-reduced-1440.png', query: '?reduced=1', width: 1440, height: 900, dpr: 1, waitMs: 900,
        checks: async (c) => await c.eval(`({ reduced: window.__planetStage.getDiagnostics().reducedMotion, running: !!window.__planetStage.rafId, elapsed: window.__planetStage.elapsed })`),
      });
    }
    if (want('lifecycle')) {
      // 在桌面场景上验证 API 行为（用同一页面）
      await setViewport(cdp, { width: 1440, height: 900, dpr: 1, mobile: false });
      await cdp.send('Page.navigate', { url: page('') });
      await waitFor(cdp, `window.__planetReady === true`, 25000);
      await sleep(1200);
      const out = await cdp.eval(`(async () => {
        const s = window.__planetStage; const out = {};
        out.mode = s.mode;
        out.start = s.getDiagnostics();
        s.setActive(false); await new Promise(r => setTimeout(r, 400));
        out.afterInactive = { running: !!s.rafId, active: s.active };
        s.setActive(true); await new Promise(r => setTimeout(r, 500));
        out.afterActive = { running: !!s.rafId, active: s.active };
        s.setReducedMotion(true); await new Promise(r => setTimeout(r, 300));
        out.afterReduced = { running: !!s.rafId, reduced: s.reducedMotion, elapsed: +s.elapsed.toFixed(2) };
        s.setReducedMotion(false); await new Promise(r => setTimeout(r, 500));
        out.afterUnreduced = { running: !!s.rafId, reduced: s.reducedMotion };
        const w0 = s.width; s.resize();
        out.resize = { widthBefore: w0, widthAfter: s.width };
        // 用 CSS 改 canvas 尺寸 → ResizeObserver 应触发重排
        const cv = document.getElementById('planet-canvas');
        cv.style.width = '1000px'; cv.style.height = '700px';
        await new Promise(r => setTimeout(r, 500));
        out.roResize = { width: s.width, height: s.height, dpr: s.dpr };
        cv.style.width = ''; cv.style.height = '';
        await new Promise(r => setTimeout(r, 500));
        out.roRestore = { width: s.width, height: s.height };
        s.setActive(true);
        await new Promise(r => setTimeout(r, 200));
        out.diag = s.getDiagnostics();
        out.errors = window.__planetErrors.slice();
        return out;
      })()`, { awaitPromise: true });
      results.lifecycle = out;
      // dispose: 再取一次状态
      const after = await cdp.eval(`(async () => {
        const s = window.__planetStage;
        s.dispose();
        await new Promise(r => setTimeout(r, 200));
        return { disposed: s.disposed, hasRenderer: !!s.renderer, rafId: s.rafId, state: document.getElementById('planet-canvas').dataset.planetState || null, errors: window.__planetErrors.slice() };
      })()`, { awaitPromise: true });
      results.lifecycleAfterDispose = after;
    }
    if (want('contextlost')) {
      await setViewport(cdp, { width: 1440, height: 900, dpr: 1, mobile: false });
      await cdp.send('Page.navigate', { url: page('') });
      await waitFor(cdp, `window.__planetReady === true`, 25000);
      await sleep(1200);
      const out = await cdp.eval(`(async () => {
        const s = window.__planetStage; const out = {};
        out.before = s.mode;
        const gl = s.gl; const ext = gl && gl.getExtension('WEBGL_lose_context');
        out.hasExt = !!ext;
        if (ext) ext.loseContext();
        await new Promise(r => setTimeout(r, 900));
        out.afterMode = s.mode;
        out.after = s.getDiagnostics ? s.getDiagnostics() : null;
        out.errors = window.__planetErrors.slice();
        out.overlay = !!document.querySelector('.xirang-planet-fallback');
        return out;
      })()`, { awaitPromise: true });
      results.contextLost = out;
      await capture(cdp, path.join(OUT, 'planet-contextlost-fallback-1440.png'));
    }
  } finally {
    cdp.close();
    try { chrome.child.kill('SIGKILL'); } catch (e) {}
    try { server.child.kill('SIGKILL'); } catch (e) {}
  }

  results.console = consoleBucket;
  results.finishedAt = new Date().toISOString();
  return results;
}

export { startServer, launchChrome, attachConsoleCollector, waitFor, setViewport, capture, sleep };

/* ---------------------------------------------------------------- CLI */
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const args = process.argv.slice(2);
  const onlyIdx = args.indexOf('--only');
  const only = onlyIdx >= 0 ? args[onlyIdx + 1] : 'all';
  try {
    const res = await run({ only });
    await writeFile(path.join(TMP, 'shoot-result.json'), JSON.stringify(res, null, 2));
    const names = Object.keys(res.runs || {});
    console.log('=== planet-shoot: ' + only + ' ===');
    for (const n of names) {
      const r = res.runs[n];
      const d = r.diag || {};
      console.log(`- ${n}: ${r.width}x${r.height}@${r.dpr}${r.mobile ? ' mobile' : ''}  mode=${d.mode}  fps=${d.fps}  dprCap=${d.baseDpr}  calls=${d.drawCalls}  tris=${d.triangles}  ms=${d.frameMs}  down=${d.downgrades}`);
      if (r.perf) console.log(`    rafFps=${r.perf.rafFps}  diag.fps=${r.perf.diag && r.perf.diag.fps}`);
      if (r.extra) console.log('    extra:', JSON.stringify(r.extra));
      if (r.pageErrors && r.pageErrors.length) console.log('    PAGE ERRORS:', r.pageErrors);
      const bad = (r.console || []).filter((c) => !/^console\.(log|info|debug)$/.test(c.kind));
      if (bad.length) console.log('    console:', JSON.stringify(bad));
    }
    if (res.lifecycle) console.log('lifecycle:', JSON.stringify(res.lifecycle));
    if (res.lifecycleAfterDispose) console.log('after dispose:', JSON.stringify(res.lifecycleAfterDispose));
    if (res.contextLost) console.log('contextlost:', JSON.stringify(res.contextLost));
    const allBad = (res.console || []).filter((c) => c.kind !== 'console.log' && c.kind !== 'console.info' && c.kind !== 'console.debug');
    console.log('console errors/warnings total:', allBad.length, allBad.length ? JSON.stringify(allBad.slice(0, 10)) : '(none)');
    console.log('full result → .tmp/planet/shoot-result.json');
  } catch (e) {
    console.error('planet-shoot failed:', e);
    process.exitCode = 1;
  }
}
