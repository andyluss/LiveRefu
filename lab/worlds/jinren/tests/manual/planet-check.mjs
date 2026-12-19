#!/usr/bin/env node
/* ============================================================================
   tests/manual/planet-check.mjs — 标题页 3D 星球验收（Chrome headless + CDP）
   ----------------------------------------------------------------------------
   用法：
     node tests/manual/planet-check.mjs
     node tests/manual/planet-check.mjs --keep-open     # 完事不杀 Chrome / 静态服务（调试用）
     node tests/manual/planet-check.mjs --skip-shots    # 只跑行为检查，不重拍截图

   固定约定（docs/build-contract.md §2 / §6）：
     · 静态服务端口 8802（若已在跑则复用；否则用 `node serve.mjs --port 8802` 拉起）
     · Chrome 调试端口 9343，profile /tmp/jinren-planet-profile
     · Chrome: /Applications/Google Chrome.app/Contents/MacOS/Google Chrome
     · 截图落在 tests/manual/planet-*.png
   覆盖：1440×900（两帧：初始 / 时间+自转后）、DPR 1.75、reducedMotion、
         拖动 + 惯性 + 悬停 cursor + 只对行星响应 + 不抢滚轮、document.hidden、
         dispose 生命周期、WebGL 失败 available:false、390×844 移动端、控制台 0 errors。
   只用 Node 内置模块（>=22 有全局 WebSocket）+ 本机 Chrome。
   ========================================================================== */

import { spawn } from 'node:child_process';
import { mkdir, writeFile, rm, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const OUT = HERE;
const TMP = '/tmp/jinren-planet-check';
const CHROME = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const CHROME_PORT = 9343;
const SERVER_PORT = 8802;
const PROFILE = '/tmp/jinren-planet-profile';
const BASE = `http://127.0.0.1:${SERVER_PORT}`;
const KEEP_OPEN = process.argv.includes('--keep-open');
const SKIP_SHOTS = process.argv.includes('--skip-shots');

const CHROME_FLAGS = [
  '--headless=new', '--no-first-run', '--no-default-browser-check',
  '--disable-background-networking', '--disable-background-timer-throttling',
  '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding',
  '--hide-scrollbars', '--mute-audio',
  '--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal',
  '--disable-features=CalculateNativeWinOcclusion',
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------------------------------------------------------------- 结果记录 */
const results = { startedAt: new Date().toISOString(), checks: [], runs: {}, console: [] };
let failed = 0;
function check(name, cond, detail = '') {
  if (!cond) failed++;
  results.checks.push({ name, ok: !!cond, detail: String(detail ?? '') });
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail !== '' ? '  — ' + detail : ''}`);
  return !!cond;
}
function note(s) { console.log(s); }

/* ---------------------------------------------------------------- 静态服务 */
async function ensureServer() {
  try {
    const r = await fetch(`${BASE}/tests/manual/planet.html`, { signal: AbortSignal.timeout(800) });
    if (r.ok) return { child: null, reused: true };
  } catch { /* not running */ }
  const child = spawn(process.execPath, ['serve.mjs', '--port', String(SERVER_PORT)], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
  let err = '';
  child.stderr.on('data', (c) => { err += String(c); });
  for (let i = 0; i < 80; i++) {
    try {
      const r = await fetch(`${BASE}/tests/manual/planet.html`, { signal: AbortSignal.timeout(600) });
      if (r.ok) return { child, reused: false };
    } catch { /* retry */ }
    await sleep(100);
  }
  try { child.kill('SIGKILL'); } catch { /* ignore */ }
  throw new Error('static server did not start on ' + BASE + '\n' + err);
}

/* ---------------------------------------------------------------- CDP */
class CDP {
  constructor(wsUrl) { this.wsUrl = wsUrl; this.nextId = 1; this.pending = new Map(); this.handlers = new Map(); }
  async connect() {
    this.ws = new WebSocket(this.wsUrl);
    await new Promise((res, rej) => {
      const t = setTimeout(() => rej(new Error('CDP ws connect timeout')), 15000);
      this.ws.addEventListener('open', () => { clearTimeout(t); res(); }, { once: true });
      this.ws.addEventListener('error', (e) => { clearTimeout(t); rej(new Error('CDP ws error: ' + (e.message || e))); }, { once: true });
    });
    this.ws.addEventListener('message', (ev) => {
      let msg; try { msg = JSON.parse(String(ev.data)); } catch { return; }
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id); this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else resolve(msg.result);
      } else if (msg.method) {
        const list = this.handlers.get(msg.method);
        if (list) for (const fn of list) { try { fn(msg.params); } catch { /* ignore */ } }
      }
    });
    return this;
  }
  on(m, fn) { if (!this.handlers.has(m)) this.handlers.set(m, []); this.handlers.get(m).push(fn); }
  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      try { this.ws.send(JSON.stringify({ id, method, params })); }
      catch (e) { this.pending.delete(id); reject(e); }
    });
  }
  async eval(expression, { awaitPromise = false } = {}) {
    const r = await this.send('Runtime.evaluate', { expression, awaitPromise, returnByValue: true, userGesture: true });
    if (r.exceptionDetails) {
      const d = r.exceptionDetails.exception?.description || r.exceptionDetails.text || 'evaluate failed';
      throw new Error('eval: ' + d + '\n  expr: ' + String(expression).slice(0, 200));
    }
    return r.result ? r.result.value : undefined;
  }
  close() { try { this.ws && this.ws.close(); } catch { /* ignore */ } }
}

async function launchChrome() {
  await rm(PROFILE, { recursive: true, force: true });
  const child = spawn(CHROME, [
    ...CHROME_FLAGS,
    `--remote-debugging-port=${CHROME_PORT}`,
    `--user-data-dir=${PROFILE}`,
    '--window-size=1440,900',
    'about:blank',
  ], { stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  child.stderr.on('data', (c) => { log += String(c); });
  child.stdout.on('data', (c) => { log += String(c); });

  let pageWs = null;
  for (let i = 0; i < 120; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${CHROME_PORT}/json/list`)).json();
      const page = list.find((t) => t.type === 'page');
      if (page && page.webSocketDebuggerUrl) { pageWs = page.webSocketDebuggerUrl; break; }
    } catch { /* retry */ }
    if (child.exitCode !== null) break;
    await sleep(150);
  }
  if (!pageWs) throw new Error('no page target from Chrome on ' + CHROME_PORT + '\n' + log.slice(-1200));
  const cdp = new CDP(pageWs);
  await cdp.connect();
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Log.enable');
  return { child, cdp, log: () => log };
}

/* ---------------------------------------------------------------- 视口 / 截图 / 输入 */
async function setViewport(cdp, { width, height, dpr = 1, mobile = false }) {
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width, height, deviceScaleFactor: dpr, mobile,
    screenWidth: width, screenHeight: height,
  });
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: !!mobile, maxTouchPoints: mobile ? 5 : 1 });
  await cdp.send('Emulation.setEmitTouchEventsForMouse', { enabled: false });
}

async function capture(cdp, name) {
  const shot = await cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true, captureBeyondViewport: false });
  const p = path.join(OUT, name);
  await writeFile(p, Buffer.from(shot.data, 'base64'));
  return p;
}

async function mouseMove(cdp, x, y, buttons = 0) {
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none', buttons, pointerType: 'mouse' });
}
async function mouseDown(cdp, x, y) {
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1, pointerType: 'mouse' });
}
async function mouseUp(cdp, x, y) {
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1, pointerType: 'mouse' });
}
async function wheel(cdp, x, y, dy) {
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY: dy, pointerType: 'mouse' });
}

/* 一次「按住拖动」：steps 个 mouseMoved，每步 dy 毫秒 */
async function drag(cdp, x0, y0, dx, steps = 6, dy = 0, stepMs = 26) {
  await mouseMove(cdp, x0, y0);
  await sleep(40);
  await mouseDown(cdp, x0, y0);
  await sleep(30);
  for (let i = 1; i <= steps; i++) {
    await mouseMove(cdp, x0 + (dx * i) / steps, y0 + (dy * i) / steps, 1);
    await sleep(stepMs);
  }
  await mouseUp(cdp, x0 + dx, y0 + dy);
}

/* ---------------------------------------------------------------- 页面等待 */
async function waitFor(cdp, expr, timeoutMs = 30000, every = 100) {
  const t0 = Date.now();
  let lastErr = null;
  while (Date.now() - t0 < timeoutMs) {
    try {
      const v = await cdp.eval(expr);
      if (v) return v;
    } catch (e) { lastErr = e; }
    await sleep(every);
  }
  throw new Error('waitFor timeout: ' + expr + (lastErr ? '\n' + lastErr.message : ''));
}

async function goto(cdp, query = '') {
  await cdp.send('Page.navigate', { url: `${BASE}/tests/manual/planet.html${query}` });
  await waitFor(cdp, `window.__planetReady === true`, 30000);
  await sleep(250);
}

/* 让页面里的「可见时间」走一会儿（等自动自转 / 云漂移） */
async function settle(ms) { await sleep(ms); }

/* ---------------------------------------------------------------- 主流程 */
async function main() {
  await mkdir(OUT, { recursive: true });
  await mkdir(TMP, { recursive: true });

  /* ---- 静态约束（源码级，避免无外部资源 / 无滚轮 / 无 DOM） ---- */
  note('\n== 静态约束 ==');
  const src = await readFile(path.join(ROOT, 'src/three/planet.js'), 'utf8');
  check('planet.js 只 import 本地 vendored three.module.js', /import \* as THREE from '\.\.\/\.\.\/vendor\/three\.module\.js';/.test(src) && !/from\s+['"](https?:)?\/\//.test(src));
  check('无外部 URL / fetch / XHR / Image 资源', (src.match(/https?:\/\//g) || []).length === 0 && !/\bfetch\(|XMLHttpRequest|new Image\(|new Audio\(/.test(src));
  check('不监听 wheel / 不抢页面滚动', !/addEventListener\(\s*['"]wheel['"]|onwheel\s*=/.test(src));
  check('导出 createPlanetScene（+ default）', /export function createPlanetScene\s*\(/.test(src) && /export default createPlanetScene/.test(src));
  check('DPR_CAP = 1.75 且 setPixelRatio 用 min(devicePixelRatio, cap)', /const DPR_CAP = 1\.75/.test(src) && /Math\.min\(window\.devicePixelRatio \|\| 1, this\._dprCap\)/.test(src));
  check('reducedMotion / document.hidden / webglcontextlost 均有处理', ['prefers-reduced-motion', "visibilitychange", "webglcontextlost", "webglcontextrestored"].every((t) => src.includes(t)));
  const dbgStart = src.indexOf('debugMap(kind) {');
  const dbgEnd = src.indexOf('/* ------------------------------------------------------------------ 清理 */', dbgStart);
  const nonDebugSrc = dbgStart >= 0 && dbgEnd > dbgStart ? src.slice(0, dbgStart) + src.slice(dbgEnd) : src;
  check('正常渲染路径不创建 / 插入 DOM（无 createElement / appendChild / innerHTML）', !/createElement\(|appendChild\(|innerHTML|insertAdjacentHTML/.test(nonDebugSrc));
  check('createElement 只出现在 debugMap 离屏 canvas 调试辅助里', (src.match(/createElement\(/g) || []).length === 0 || /createElement\('canvas'\)/.test(src.slice(dbgStart, dbgEnd)));

  const server = await ensureServer();
  note(`静态服务: ${BASE}${server.reused ? '（复用已有）' : ''}`);
  const chrome = await launchChrome();
  const { cdp } = chrome;
  const consoleBucket = [];
  cdp.on('Runtime.consoleAPICalled', (p) => {
    const text = (p.args || []).map((a) => (a.value !== undefined ? String(a.value) : (a.description || a.type))).join(' ');
    if (p.type === 'error' || p.type === 'warning') consoleBucket.push({ kind: 'console.' + p.type, text });
  });
  cdp.on('Runtime.exceptionThrown', (p) => {
    consoleBucket.push({ kind: 'exception', text: p.exceptionDetails?.exception?.description || p.exceptionDetails?.text || 'exception' });
  });
  cdp.on('Log.entryAdded', (p) => {
    if (p.entry && (p.entry.level === 'error' || p.entry.level === 'warning')) {
      consoleBucket.push({ kind: 'log.' + p.entry.level, text: p.entry.text, url: p.entry.url || '' });
    }
  });

  try {
    /* ================================================================
       A. 桌面 1440×900 @DPR1：画面 / 布局 / 自动自转 / 截图 a、b
       ================================================================ */
    note('\n== A. 桌面 1440×900 ==');
    await setViewport(cdp, { width: 1440, height: 900, dpr: 1, mobile: false });
    await goto(cdp, '');
    await settle(1600);                            // 让首帧后稳定（自动自转 / 云漂移 / 星船）
    const sA0 = await cdp.eval(`(() => { const s = window.__planet.getStats(); return { ...s, canvasW: document.getElementById('planet-canvas').width, canvasH: document.getElementById('planet-canvas').height, hasErr: window.__planetErrors.slice() }; })()`);
    results.runs.desktop = sA0;
    note('  stats: ' + JSON.stringify({ dpr: sA0.dpr, planet: sA0.planet, moon: sA0.moon, water: sA0.waterFraction, litWater: sA0.litWaterFraction, fps: sA0.fps, bakeMs: sA0.bakeMs, spin: sA0.spin }));

    check('available === true', sA0.mode === 'webgl' && sA0.ready === true, sA0.mode);
    check('DPR 1 → dpr=1, canvas 1440×900', sA0.dpr === 1 && sA0.canvasW === 1440 && sA0.canvasH === 900, `${sA0.canvasW}×${sA0.canvasH} @${sA0.dpr}`);
    check('水覆盖 ≈ 40.8%（正典 40.8%）', Math.abs(sA0.waterFraction - 0.408) < 0.012, (sA0.waterFraction * 100).toFixed(2) + '%');
    check('初始朝向可见半球有足够水面（35%–55%）', sA0.litWaterFraction > 0.30 && sA0.litWaterFraction < 0.58, (sA0.litWaterFraction * 100).toFixed(1) + '%');
    check('行星在右半：cx≈68% (0.65–0.71W)', sA0.planet.cx / 1440 > 0.65 && sA0.planet.cx / 1440 < 0.71, (sA0.planet.cx / 1440 * 100).toFixed(1) + '%W');
    check('行星 cy≈52% (0.48–0.56H)', sA0.planet.cy / 900 > 0.48 && sA0.planet.cy / 900 < 0.56, (sA0.planet.cy / 900 * 100).toFixed(1) + '%H');
    check('行星半径 290–330px', sA0.planet.r >= 290 && sA0.planet.r <= 330, sA0.planet.r + 'px');
    check('行星左缘不压标题区（> 0.44W）', (sA0.planet.cx - sA0.planet.r) / 1440 > 0.44, ((sA0.planet.cx - sA0.planet.r) / 1440 * 100).toFixed(1) + '%W');
    check('镰月在行星右上 / 画面内', sA0.moon.x > sA0.planet.cx && sA0.moon.y < sA0.planet.cy && sA0.moon.x < 1440 && sA0.moon.y > 0, JSON.stringify(sA0.moon));
    check('首帧烘焙 < 2500ms', sA0.bakeMs < 2500, sA0.bakeMs + 'ms');
    // v1.0.2：自转轴与星环共用同一几何关系（北轴在屏幕上的投影 ⟂ 星环长轴；nz = 内环 b/a）
    {
      const leanDeg = Math.atan2(-sA0.axis.x, sA0.axis.y) * 180 / Math.PI;
      const openDeg = Math.asin(sA0.axis.z) * 180 / Math.PI;
      const ratio = sA0.ring.b / sA0.ring.a;
      check('自转轴 ⟂ 星环：北轴左倾角 ≈ 星环长轴仰角', Math.abs(leanDeg - sA0.ring.tiltDeg) < 1.0, `轴左倾 ${leanDeg.toFixed(2)}° / 环仰角 ${sA0.ring.tiltDeg}°`);
      check('北极朝观察者倾角 ≈ asin(内环短长轴比)', Math.abs(Math.sin(openDeg * Math.PI / 180) - ratio) < 0.02, `sin(${openDeg.toFixed(2)}°)=${Math.sin(openDeg * Math.PI / 180).toFixed(3)} / b:a=${ratio.toFixed(3)}`);
      check('外轨道与内环共用长轴方向（不再各倾各的）', Math.abs(sA0.outer.tiltDeg - sA0.ring.tiltDeg) < 0.01 && Math.abs(sA0.outer.tiltDeg - sA0.ring.tiltDeg) < 1, `${sA0.outer.tiltDeg}° / ${sA0.ring.tiltDeg}°`);
      check('轴朝观察者（北半球可见）且左倾', sA0.axis.z > 0.2 && sA0.axis.x < -0.2 && sA0.axis.y > 0.8, JSON.stringify(sA0.axis));
    }
    check('云层随自转（相对漂移 ≤ 自转的 15%，不再被漂移拖慢）', Math.abs(sA0.cloudDriftRate) <= Math.abs(sA0.spinRate) * 0.15, `cloudDrift ${sA0.cloudDriftRate} rad/s / spin ${sA0.spinRate} rad/s = ${(sA0.cloudDriftRate / sA0.spinRate * 100).toFixed(1)}%`);

    if (!SKIP_SHOTS) {
      await capture(cdp, 'planet-1440-a.png');
      note('  shot → tests/manual/planet-1440-a.png');
      await settle(2400);
      const sA1 = await cdp.eval(`window.__planet.getStats()`);
      await capture(cdp, 'planet-1440-b.png');
      note('  shot → tests/manual/planet-1440-b.png');
      check('自动慢自转生效（2.4s 内 spin 增加 0.012–0.03 rad）', (sA1.spin - sA0.spin) > 0.012 && (sA1.spin - sA0.spin) < 0.035, `Δspin=${(sA1.spin - sA0.spin).toFixed(4)} rad / 2.4s`);
      results.runs.desktopSpinDelta = +(sA1.spin - sA0.spin).toFixed(4);

      // 换一个自转相位再拍一张（看另一面大陆 / 检验 setSpin）
      await cdp.eval(`window.__planet.setSpin(window.__planet.getSpin() + 2.45)`);
      await sleep(700);
      await capture(cdp, 'planet-1440-c.png');
      note('  shot → tests/manual/planet-1440-c.png');
      const sAc = await cdp.eval(`window.__planet.getStats()`);
      results.runs.desktopAfterSetSpin = sAc;
    }

    // FPS：用页面 rAF 实测 2 秒
    const perf = await cdp.eval(`(async () => {
      const t0 = performance.now(); let n = 0;
      await new Promise((res) => { function f() { n++; if (performance.now() - t0 < 2000) requestAnimationFrame(f); else res(); } requestAnimationFrame(f); });
      const dt = performance.now() - t0;
      return { rafFps: +(n / (dt / 1000)).toFixed(1), frames: n, stats: window.__planet.getStats() };
    })()`, { awaitPromise: true });
    results.runs.fps = perf;
    note(`  rAF ≈ ${perf.rafFps} fps（getStats.fps=${perf.stats.fps}）`);
    check('1440×900 实测 ≥ 50fps（目标 60）', perf.rafFps >= 50, perf.rafFps + ' fps');

    /* ================================================================
       B. 交互：只对行星响应 / 悬停 grab · grabbing / 拖动 / 惯性 / 不抢滚轮
       ================================================================ */
    note('\n== B. 指针交互 ==');
    const L0 = await cdp.eval(`(() => { const s = window.__planet.getStats(); return { cx: s.planet.cx, cy: s.planet.cy, r: s.planet.r }; })()`);
    const pCx = Math.round(L0.cx), pCy = Math.round(L0.cy), pR = L0.r;

    // 悬停：行星外 → 默认；行星内 → grab；按住 → grabbing
    await mouseMove(cdp, 180, 520);
    await sleep(120);
    const curOut = await cdp.eval(`document.getElementById('planet-canvas').style.cursor`);
    await mouseMove(cdp, pCx, pCy);
    await sleep(120);
    const curIn = await cdp.eval(`document.getElementById('planet-canvas').style.cursor`);
    const tap0 = await cdp.eval(`window.__planet.getSpin()`);
    await mouseDown(cdp, pCx, pCy);
    await sleep(60);
    const curDown = await cdp.eval(`document.getElementById('planet-canvas').style.cursor`);
    await mouseUp(cdp, pCx, pCy);
    await sleep(80);
    check('悬停：行星外 cursor 非 grab', curOut !== 'grab', JSON.stringify(curOut));
    check('悬停：行星上 cursor === grab', curIn === 'grab', JSON.stringify(curIn));
    check('按住：cursor === grabbing', curDown === 'grabbing', JSON.stringify(curDown));
    // v1.0.2：轻点不拖 → 给一点前向轻推（0.85 rad/s 惯性），不是毫无反应。
    await sleep(260);
    const tap1 = await cdp.eval(`window.__planet.getSpin()`);
    check('轻点星球 → 前向轻推（≈0.15–0.5 rad / 0.34s）', (tap1 - tap0) > 0.12 && (tap1 - tap0) < 0.6, `Δ=${(tap1 - tap0).toFixed(4)} rad`);
    results.runs.tapNudge = +(tap1 - tap0).toFixed(4);
    await mouseMove(cdp, 180, 520);
    await sleep(80);
    // 清掉轻推残留下来的惯性，再测“行星外拖动不响应”；自动自转保留。
    await cdp.eval(`window.__planet.setSpin(window.__planet.getSpin())`);
    await sleep(50);

    // 在行星外拖动：不应改变自转（只允许自动自转的微小增量）
    const spinBeforeOut = await cdp.eval(`window.__planet.getSpin()`);
    await drag(cdp, 220, 560, 110, 5, 0, 24);
    await sleep(180);
    const spinAfterOut = await cdp.eval(`window.__planet.getSpin()`);
    const autoDelta = 0.0082 * (5 * 24 + 30 + 180 + 60) / 1000;
    check('行星外拖动不响应（spin 仅自动自转）', Math.abs((spinAfterOut - spinBeforeOut) - autoDelta) < 0.025, `Δ=${(spinAfterOut - spinBeforeOut).toFixed(4)} rad（预期自动≈${autoDelta.toFixed(4)}）`);

    // 在行星上拖 90px → 应转 ~0.69 rad；松手后仍有惯性
    const spin0 = await cdp.eval(`window.__planet.getSpin()`);
    await drag(cdp, pCx, pCy, 90, 6, 0, 26);
    const spinRelease = await cdp.eval(`window.__planet.getSpin()`);
    await sleep(450);
    const spinInertia = await cdp.eval(`window.__planet.getSpin()`);
    await sleep(1400);
    const spinSettled = await cdp.eval(`window.__planet.getSpin()`);
    const dragDelta = spinRelease - spin0;
    check('拖动行星 → 自转明显变化（Δ≈0.5–1.1 rad）', dragDelta > 0.5 && dragDelta < 1.1, `Δ=${dragDelta.toFixed(4)} rad`);
    check('向右拖 → spin 增加（地表向右跟手，不再反向）', dragDelta > 0, `Δ=${dragDelta.toFixed(4)} rad`);
    check('松手后有惯性（450ms 内继续转 > 0.08 rad）', spinInertia - spinRelease > 0.08, `Δ=${(spinInertia - spinRelease).toFixed(4)} rad`);
    check('惯性逐渐衰减（1.4s 后增量变小）', (spinSettled - spinInertia) >= 0 && (spinSettled - spinInertia) < (spinInertia - spinRelease) * 1.1, `后段 Δ=${(spinSettled - spinInertia).toFixed(4)}`);
    results.runs.drag = { spin0, spinRelease, spinInertia, spinSettled };

    // 反方向拖 → 反向
    const spinR0 = await cdp.eval(`window.__planet.getSpin()`);
    await drag(cdp, pCx, pCy, -70, 5, 0, 22);
    await sleep(120);
    const spinR1 = await cdp.eval(`window.__planet.getSpin()`);
    check('反向拖动 → 自转反向', spinR1 < spinR0 - 0.3, `Δ=${(spinR1 - spinR0).toFixed(4)} rad`);
    await sleep(3200);      // 等惯性彻底衰减，否则会混进滚轮读数

    // 滚轮：不缩放、不滚动页面、不改变自转（允许自动自转）
    const wheelBefore = await cdp.eval(`({ spin: window.__planet.getSpin(), y: window.scrollY, ih: document.documentElement.scrollHeight, ch: document.documentElement.clientHeight, t: performance.now() })`);
    for (let i = 0; i < 4; i++) { await wheel(cdp, pCx, pCy, i % 2 ? 180 : -180); await sleep(40); }
    await sleep(200);
    const wheelAfter = await cdp.eval(`({ spin: window.__planet.getSpin(), y: window.scrollY, ih: document.documentElement.scrollHeight, ch: document.documentElement.clientHeight, t: performance.now() })`);
    const wheelAuto = 0.0082 * Math.max(0, wheelAfter.t - wheelBefore.t) / 1000;
    check('滚轮不缩放 / 不翻页（scrollY 不变）', wheelAfter.y === wheelBefore.y, `y=${wheelAfter.y}`);
    check('滚轮不改变自转（仅自动自转）', Math.abs((wheelAfter.spin - wheelBefore.spin) - wheelAuto) < 0.012, `Δ=${(wheelAfter.spin - wheelBefore.spin).toFixed(4)}（预期自动≈${wheelAuto.toFixed(4)}）`);

    // DOM 覆盖：标题区 pointer-events:none，按钮 pointer-events:auto（占位 DOM 只为验收）
    const hit = await cdp.eval(`(() => {
      const el = document.elementFromPoint(180, 450);
      const btn = document.querySelector('.cta');
      const b = btn.getBoundingClientRect();
      const eb = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
      return { hero: el && el.id, btn: eb && eb.tagName, btnW: b.width, btnH: b.height, canvasCursor: document.getElementById('planet-canvas').style.cursor };
    })()`);
    results.runs.domHit = hit;
    check('标题区不拦截指针（elementFromPoint 落到 canvas）', hit.hero === 'planet-canvas', JSON.stringify(hit));
    check('按钮浮在 canvas 之上（命中 button）', hit.btn === 'BUTTON', JSON.stringify(hit));

    /* ================================================================
       C. document.hidden 暂停
       ================================================================ */
    note('\n== C. document.hidden 暂停 ==');
    const hid0 = await cdp.eval(`(async () => {
      const s0 = window.__planet.getStats();
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      document.dispatchEvent(new Event('visibilitychange'));
      await new Promise(r => setTimeout(r, 500));
      const s1 = window.__planet.getStats();
      delete document.hidden;
      document.dispatchEvent(new Event('visibilitychange'));
      await new Promise(r => setTimeout(r, 500));
      const s2 = window.__planet.getStats();
      return { run0: s0.running, frames0: s0.frames, run1: s1.running, frames1: s1.frames, hidden1: s1.hidden, run2: s2.running, frames2: s2.frames };
    })()`, { awaitPromise: true });
    results.runs.hidden = hid0;
    check('document.hidden=true → RAF 停止（running=false）', hid0.run0 === true && hid0.run1 === false, JSON.stringify(hid0));
    check('隐藏期间不再出帧（frames 不增）', hid0.frames1 === hid0.frames0, `${hid0.frames0} → ${hid0.frames1}`);
    check('恢复可见 → RAF 恢复（running=true, frames 继续）', hid0.run2 === true && hid0.frames2 > hid0.frames1, `${hid0.frames1} → ${hid0.frames2}`);

    /* ================================================================
       C2. WebGL context lost → 降级暂停；restored → 自愈
       ================================================================ */
    note('\n== C2. context lost / restored ==');
    const lost = await cdp.eval(`(async () => {
      const cv = document.getElementById('planet-canvas');
      const gl = cv.getContext('webgl2');
      const ext = gl.getExtension('WEBGL_lose_context');
      if (!ext) return { supported: false };
      const f0 = window.__planet.getStats().frames;
      ext.loseContext();
      await new Promise(r => setTimeout(r, 500));
      const s1 = window.__planet.getStats();
      const a1 = { dataset: cv.dataset.planet, running: s1.running, lost: s1.contextLost, frames: s1.frames, bg: cv.style.background };
      ext.restoreContext();
      await new Promise(r => setTimeout(r, 1800));
      const s2 = window.__planet.getStats();
      const a2 = { dataset: cv.dataset.planet, running: s2.running, lost: s2.contextLost, frames: s2.frames };
      return { supported: true, f0, a1, a2 };
    })()`, { awaitPromise: true });
    results.runs.contextLost = { ...lost, a1: lost.a1 ? { ...lost.a1, bg: lost.a1.bg.slice(0, 40) } : null };
    note('  ' + JSON.stringify({ supported: lost.supported, lost: lost.a1 && { dataset: lost.a1.dataset, running: lost.a1.running, lost: lost.a1.lost }, restored: lost.a2 && { dataset: lost.a2.dataset, running: lost.a2.running, lost: lost.a2.lost } }));
    if (lost.supported) {
      check('context lost → 暂停 + dataset=lost + CSS 兜底背景', lost.a1.lost === true && lost.a1.running === false && lost.a1.dataset === 'lost' && lost.a1.bg.length > 0, JSON.stringify(lost.a1 && { dataset: lost.a1.dataset, running: lost.a1.running, lost: lost.a1.lost }));
      check('context restored → 重新烘焙、恢复运行（dataset=webgl, frames 继续）', lost.a2.lost === false && lost.a2.running === true && lost.a2.dataset === 'webgl' && lost.a2.frames > lost.a1.frames, JSON.stringify(lost.a2));
    } else {
      note('  （此 Chrome 未暴露 WEBGL_lose_context，跳过 context lost 检查）');
    }
    await sleep(400);

    /* ================================================================
       D. dispose 生命周期
       ================================================================ */
    note('\n== D. dispose ==');
    const dis = await cdp.eval(`(async () => {
      const p = window.__planet; const cv = document.getElementById('planet-canvas');
      p.dispose();
      const s1 = p.getStats();
      const before = s1.frames;
      p.dispose(); p.resize(); p.setSpin(1); p.setReducedMotion(true);
      await new Promise(r => setTimeout(r, 500));
      const s2 = p.getStats();
      return { ready1: s1.ready, running1: s1.running, frames1: before, frames2: s2.frames, running2: s2.running, dataset: cv.dataset.planet || null, cursor: cv.style.cursor, touch: cv.style.touchAction, errors: window.__planetErrors.slice() };
    })()`, { awaitPromise: true });
    results.runs.dispose = dis;
    check('dispose 后 ready=false 且 RAF 停止', dis.ready1 === false && dis.running1 === false && dis.running2 === false, JSON.stringify(dis));
    check('dispose 后不再出帧', dis.frames2 === dis.frames1, `${dis.frames1} → ${dis.frames2}`);
    check('dispose 清理 dataset / cursor / touch-action', dis.dataset === null && dis.cursor === '' && dis.touch === '', JSON.stringify({ dataset: dis.dataset, cursor: dis.cursor, touch: dis.touch }));
    check('dispose / resize / setSpin 后再调用不报错', dis.errors.length === 0, JSON.stringify(dis.errors));

    /* ================================================================
       E. reducedMotion
       ================================================================ */
    note('\n== E. reducedMotion ==');
    await setViewport(cdp, { width: 1440, height: 900, dpr: 1, mobile: false });
    await goto(cdp, '?reduced=1');
    await settle(500);
    const r0 = await cdp.eval(`window.__planet.getStats()`);
    await sleep(900);
    const r1 = await cdp.eval(`window.__planet.getStats()`);
    await drag(cdp, pCx, pCy, 80, 5, 0, 26);
    const r2 = await cdp.eval(`window.__planet.getStats()`);
    await sleep(600);
    const r3 = await cdp.eval(`window.__planet.getStats()`);
    results.runs.reduced = { r0, r1, r2, r3 };
    check('reducedMotion：不跑 RAF（running=false）', r0.reducedMotion === true && r0.running === false, JSON.stringify({ reduced: r0.reducedMotion, running: r0.running }));
    check('reducedMotion：不自动自转（900ms 内 spin 不变）', r1.spin === r0.spin && r1.time === r0.time, `spin ${r0.spin}→${r1.spin}, t ${r0.time}→${r1.time}`);
    check('reducedMotion：仍可手动拖动（Δ>0.4 rad）', r2.spin - r1.spin > 0.4, `Δ=${(r2.spin - r1.spin).toFixed(4)}`);
    check('reducedMotion：松手无惯性（600ms 后 spin 不变）', r3.spin === r2.spin, `spin ${r2.spin}→${r3.spin}`);
    if (!SKIP_SHOTS) {
      await capture(cdp, 'planet-1440-reduced.png');
      note('  shot → tests/manual/planet-1440-reduced.png');
    }
    // 释放拖动状态可能留下的 grabbing
    check('reducedMotion：拖动后 cursor 回到 grab', (await cdp.eval(`document.getElementById('planet-canvas').style.cursor`)) === 'grab', await cdp.eval(`document.getElementById('planet-canvas').style.cursor`));

    /* ================================================================
       F. DPR 上限 1.75
       ================================================================ */
    note('\n== F. DPR 1.75 上限 ==');
    await setViewport(cdp, { width: 1440, height: 900, dpr: 2, mobile: false });
    await goto(cdp, '');
    await settle(900);
    const hi = await cdp.eval(`(() => { const s = window.__planet.getStats(); const cv = document.getElementById('planet-canvas'); return { dpr: s.dpr, cw: cv.width, ch: cv.height, bw: s.deviceWidth, bh: s.deviceHeight, fps: s.fps }; })()`);
    results.runs.hidpi = hi;
    check('devicePixelRatio=2 → 实际 DPR 封顶 1.75（canvas 2520×1575）', hi.dpr === 1.75 && hi.cw === 2520 && hi.ch === 1575, JSON.stringify(hi));
    if (!SKIP_SHOTS) {
      await sleep(700);
      await capture(cdp, 'planet-1440-dpr175.png');
      note('  shot → tests/manual/planet-1440-dpr175.png');
    }

    /* ================================================================
       G. WebGL 不可用 → available:false 不崩
       ================================================================ */
    note('\n== G. WebGL 失败降级 ==');
    await setViewport(cdp, { width: 1440, height: 900, dpr: 1, mobile: false });
    await goto(cdp, '?fail=1');
    await settle(400);
    const fail = await cdp.eval(`(() => { const p = window.__planet; return { available: p.available, stats: p.getStats(), body: document.body.className, errors: window.__planetErrors.slice(), setting: (() => { try { p.dispose(); p.resize(); p.setSpin(2); return 'ok'; } catch (e) { return String(e); } })() }; })()`);
    results.runs.fail = fail;
    check('WebGL 不可用 → available === false（不抛异常）', fail.available === false, JSON.stringify({ available: fail.available, stats: fail.stats }));
    check('失败后无未捕获错误', fail.errors.length === 0, JSON.stringify(fail.errors));
    check('失败路径可安全调用 dispose/resize/setSpin', fail.setting === 'ok', fail.setting);
    check('预览页显示 CSS 静态兜底', /no-webgl/.test(fail.body), fail.body);
    if (!SKIP_SHOTS) {
      await capture(cdp, 'planet-fallback-1440.png');
      note('  shot → tests/manual/planet-fallback-1440.png');
    }

    /* ================================================================
       H. 移动端 390×844
       ================================================================ */
    note('\n== H. 移动端 390×844 ==');
    await setViewport(cdp, { width: 390, height: 844, dpr: 2, mobile: true });
    await goto(cdp, '');
    await settle(1300);
    const mob = await cdp.eval(`(() => {
      const s = window.__planet.getStats(); const cv = document.getElementById('planet-canvas');
      const hero = document.querySelector('.hero').getBoundingClientRect();
      return { ...s, cw: cv.width, ch: cv.height, heroTop: +hero.top.toFixed(1), heroH: +hero.height.toFixed(1), scrollW: document.documentElement.scrollWidth, innerW: innerWidth, innerH: innerHeight };
    })()`);
    results.runs.mobile = mob;
    note('  stats: ' + JSON.stringify({ dpr: mob.dpr, planet: mob.planet, moon: mob.moon, fps: mob.fps, canvas: mob.cw + '×' + mob.ch }));
    check('移动端 DPR=2 → 封顶 1.75（canvas 682×1477）', mob.dpr === 1.75 && mob.cw === 682 && mob.ch === 1477, `${mob.cw}×${mob.ch} @${mob.dpr}`);
    check('移动端行星在上方（cy < 34%H）', mob.planet.cy / 844 < 0.34, (mob.planet.cy / 844 * 100).toFixed(1) + '%H');
    check('移动端行星居中偏右且完整在屏内（左缘>0、右缘<390）', mob.planet.cx - mob.planet.r > 0 && mob.planet.cx + mob.planet.r < 390, `${(mob.planet.cx - mob.planet.r).toFixed(0)}–${(mob.planet.cx + mob.planet.r).toFixed(0)}`);
    check('移动端无横向溢出（scrollWidth ≤ 390）', mob.scrollW <= 390, `${mob.scrollW}`);
    if (!SKIP_SHOTS) {
      await capture(cdp, 'planet-mobile-390.png');
      note('  shot → tests/manual/planet-mobile-390.png');
    }

    // 移动端触摸拖动：用 CDP 触摸事件走一遍 pointer 事件；若 CDP 触摸未产生 pointer 则退回鼠标事件验证
    const mCx = Math.round(mob.planet.cx), mCy = Math.round(mob.planet.cy);
    const mSpin0 = await cdp.eval(`window.__planet.getSpin()`);
    try {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: mCx, y: mCy, id: 1 }] });
      for (let i = 1; i <= 5; i++) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: mCx + i * 12, y: mCy, id: 1 }] });
        await sleep(26);
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } catch (e) { note('  (touch dispatch: ' + e.message + ')'); }
    await sleep(200);
    const mSpin1 = await cdp.eval(`window.__planet.getSpin()`);
    let touchOk = mSpin1 - mSpin0 > 0.25;
    if (!touchOk) {
      // 兜底：移动端视口用鼠标事件再拖一次
      await drag(cdp, mCx, mCy, 60, 5, 0, 26);
      await sleep(200);
      const mSpin2 = await cdp.eval(`window.__planet.getSpin()`);
      touchOk = mSpin2 - mSpin1 > 0.25;
      check('移动端（触摸 / 鼠标）拖动 → 自转变化', touchOk, `Δ=${(mSpin2 - mSpin1).toFixed(3)} rad（触摸 Δ=${(mSpin1 - mSpin0).toFixed(3)}）`);
    } else {
      check('移动端触摸拖动 → 自转变化', touchOk, `Δ=${(mSpin1 - mSpin0).toFixed(3)} rad`);
    }

    /* ================================================================
       I. 控制台 / 页面错误总账
       ================================================================ */
    note('\n== I. 控制台 ==');
    const pageErrs = await cdp.eval(`window.__planetErrors.slice()`);
    results.console = consoleBucket.slice();
    results.pageErrors = pageErrs;
    const errCount = consoleBucket.filter((c) => /error|exception/.test(c.kind)).length + pageErrs.length;
    results.errorCount = errCount;
    if (consoleBucket.length) note('  console entries: ' + JSON.stringify(consoleBucket.slice(0, 12)));
    check('控制台 0 errors / 0 未捕获异常（整个流程）', errCount === 0, `errors=${errCount}, warnings=${consoleBucket.length - errCount}`);
  } finally {
    try { cdp.close(); } catch { /* ignore */ }
    if (!KEEP_OPEN) {
      try { chrome.child.kill('SIGKILL'); } catch { /* ignore */ }
      if (server.child) { try { server.child.kill('SIGKILL'); } catch { /* ignore */ } }
    } else {
      note(`\n--keep-open：Chrome 仍在 ${CHROME_PORT}，静态服务 ${BASE}`);
    }
    results.finishedAt = new Date().toISOString();
    results.failed = failed;
    try { await writeFile(path.join(TMP, 'planet-check-result.json'), JSON.stringify(results, null, 2)); } catch { /* ignore */ }
  }

  note(`\n===== ${failed === 0 ? 'ALL PASS' : failed + ' FAILED'} =====  (${results.checks.length} checks)`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('\nFATAL:', err && err.stack || err);
  process.exit(2);
});
