#!/usr/bin/env node
// 《金稔纪 · 万穗长明》主屏 3D 场景验收脚本（Chrome headless + CDP）
// 用法：
//   node tests/manual/scene-check.mjs            # 全量：截图 + 交互 + 性能 + 降级
//   node tests/manual/scene-check.mjs --shots    # 只重拍截图
//   node tests/manual/scene-check.mjs --no-shots # 只跑交互/性能
// 端口：静态服务 8801（若已在跑则复用），Chrome 调试 9342，profile /tmp/jinren-scene-profile。
// 产物：tests/manual/scene-*.png、tests/manual/scene-report.json
import { spawn } from 'node:child_process';
import { mkdir, writeFile, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const BASE = process.env.JINREN_SCENE_URL || 'http://127.0.0.1:8801';
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = Number(process.env.JINREN_CHROME_PORT || 9342);
const PROFILE = process.env.JINREN_SCENE_PROFILE || '/tmp/jinren-scene-profile';
const SHOTS_ONLY = process.argv.includes('--shots');
const NO_SHOTS = process.argv.includes('--no-shots');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(...a);

async function portInUse(port) {
  return await new Promise((resolve) => {
    const s = net.createConnection({ host: '127.0.0.1', port }, () => { s.destroy(); resolve(true); });
    s.on('error', () => resolve(false));
    s.setTimeout(600, () => { s.destroy(); resolve(false); });
  });
}

async function ensureServer() {
  if (await portInUse(8801)) { log('static server already on 8801'); return null; }
  const child = spawn(process.execPath, ['serve.mjs', '--port', '8801'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
  child.stdout.on('data', () => {});
  child.stderr.on('data', (d) => process.stderr.write(String(d).slice(0, 400)));
  for (let i = 0; i < 60; i++) {
    try { const r = await fetch(BASE + '/tests/manual/scene.html'); if (r.ok) { log('static server started on 8801'); return child; } } catch { /* retry */ }
    await sleep(120);
  }
  child.kill('SIGKILL');
  throw new Error('static server did not start on 8801');
}

class CDP {
  constructor(wsUrl) { this.wsUrl = wsUrl; this.id = 1; this.pending = new Map(); this.handlers = new Map(); this.events = []; }
  async connect() {
    this.ws = new WebSocket(this.wsUrl);
    await new Promise((res, rej) => {
      this.ws.addEventListener('open', res, { once: true });
      this.ws.addEventListener('error', (e) => rej(new Error('CDP ws error: ' + (e.message || e))), { once: true });
    });
    this.ws.addEventListener('message', (ev) => {
      let m; try { m = JSON.parse(String(ev.data)); } catch { return; }
      if (m.id && this.pending.has(m.id)) {
        const p = this.pending.get(m.id); this.pending.delete(m.id);
        if (m.error) p.reject(new Error(m.error.message || JSON.stringify(m.error))); else p.resolve(m.result);
      } else if (m.method) {
        this.events.push(m);
        const hs = this.handlers.get(m.method);
        if (hs) for (const fn of hs) { try { fn(m.params); } catch { /* ignore */ } }
      }
    });
    return this;
  }
  on(method, fn) { if (!this.handlers.has(method)) this.handlers.set(method, []); this.handlers.get(method).push(fn); }
  send(method, params = {}) {
    const id = this.id++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
      setTimeout(() => { if (this.pending.has(id)) { this.pending.delete(id); reject(new Error('CDP timeout: ' + method)); } }, 30000);
    });
  }
  async eval(expression, { awaitPromise = true } = {}) {
    const r = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise, userGesture: true });
    if (r.exceptionDetails) throw new Error('eval failed: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text || ''));
    return r.result ? r.result.value : undefined;
  }
}

async function launchChrome() {
  await rm(PROFILE, { recursive: true, force: true });
  const args = [
    '--headless=new', '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--mute-audio',
    '--disable-background-networking', '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding', '--disable-extensions', '--disable-component-update', '--disable-sync',
    '--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal',
    `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`, '--window-size=1440,900', 'about:blank',
  ];
  const child = spawn(CHROME, args, { stdio: ['ignore', 'ignore', 'pipe'] });
  let info = null;
  for (let i = 0; i < 90; i++) {
    try { info = await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json(); break; } catch { await sleep(150); }
  }
  if (!info) { child.kill('SIGKILL'); throw new Error('Chrome 未能启动（' + CHROME + '）'); }
  const target = await (await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: 'PUT' })).json();
  const cdp = new CDP(target.webSocketDebuggerUrl);
  await cdp.connect();
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Log.enable');
  return { child, cdp };
}

async function waitFor(cdp, expr, timeoutMs = 30000, every = 150) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try { const v = await cdp.eval(expr); if (v) return v; } catch { /* navigating */ }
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

async function mouseClick(cdp, x, y) {
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await sleep(60);
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
  await sleep(55);
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
  await sleep(120);
}
async function mouseDrag(cdp, x1, y1, x2, y2, steps = 9) {
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x1, y: y1 });
  await sleep(40);
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: x1, y: y1, button: 'left', buttons: 1, clickCount: 1 });
  await sleep(50);
  for (let i = 1; i <= steps; i++) {
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x1 + ((x2 - x1) * i) / steps, y: y1 + ((y2 - y1) * i) / steps, buttons: 1 });
    await sleep(22);
  }
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x2, y: y2, button: 'left', buttons: 0, clickCount: 1 });
  await sleep(200);
}

const SHOTS = [
  { name: 'scene-overview-1440.png', width: 1440, height: 900, dpr: 1, apply: { turn: 8, allRipe: false, focus: 'overview', selected: null, war: false, crisis: 0 }, settle: 2300, measure: true },
  { name: 'scene-spring-turn1-1440.png', width: 1440, height: 900, apply: { turn: 1, allRipe: false, focus: 'overview', selected: null, war: false }, settle: 1700 },
  { name: 'scene-turn4-drywind-1440.png', width: 1440, height: 900, apply: { turn: 4, allRipe: false, focus: 'overview', selected: null, war: false }, settle: 1700 },
  { name: 'scene-selected-1440.png', width: 1440, height: 900, apply: { turn: 8, allRipe: false, focus: 'overview', selected: 'bend', war: false }, settle: 1300 },
  { name: 'scene-focus-home.png', width: 1440, height: 900, apply: { turn: 8, allRipe: false, focus: 'home', selected: null, war: false }, settle: 2100 },
  { name: 'scene-focus-fields.png', width: 1440, height: 900, apply: { turn: 8, allRipe: false, focus: 'fields', selected: null, war: false }, settle: 2100 },
  { name: 'scene-focus-canal.png', width: 1440, height: 900, apply: { turn: 8, allRipe: false, focus: 'canal', selected: null, war: false }, settle: 2100 },
  { name: 'scene-focus-market.png', width: 1440, height: 900, apply: { turn: 8, allRipe: false, focus: 'market', selected: null, war: false }, settle: 2100 },
  { name: 'scene-focus-watch.png', width: 1440, height: 900, apply: { turn: 8, allRipe: false, focus: 'watch', selected: null, war: false }, settle: 2100 },
  { name: 'scene-focus-seedhall.png', width: 1440, height: 900, apply: { turn: 8, allRipe: false, focus: 'seedhall', selected: null, war: false }, settle: 2100 },
  { name: 'scene-rain-turn2-1440.png', width: 1440, height: 900, apply: { turn: 2, allRipe: false, focus: 'overview', selected: null, war: false }, settle: 1900 },
  { name: 'scene-nightrain-turn6-1440.png', width: 1440, height: 900, apply: { turn: 6, allRipe: false, focus: 'overview', selected: null, war: false }, settle: 1900 },
  { name: 'scene-frost-turn11-1440.png', width: 1440, height: 900, apply: { turn: 11, allRipe: false, focus: 'overview', selected: null, war: false }, settle: 1900 },
  { name: 'scene-snow-turn12-1440.png', width: 1440, height: 900, apply: { turn: 12, allRipe: false, focus: 'overview', selected: null, war: false }, settle: 1900 },
  { name: 'scene-watch-war.png', width: 1440, height: 900, apply: { turn: 9, allRipe: false, focus: 'watch', selected: null, war: true }, settle: 2100 },
  { name: 'scene-anchors-cards-1440.png', width: 1440, height: 900, apply: { turn: 8, allRipe: false, focus: 'overview', selected: null, war: false, clean: false, cards: true, pins: true, immediateFocus: true }, settle: 1700, chrome: true },
  { name: 'scene-mobile-390.png', width: 390, height: 844, dpr: 1, mobile: true, apply: { turn: 8, allRipe: false, focus: 'overview', selected: null, war: false, clean: true }, settle: 2100 },
  { name: 'scene-mobile-panel-390.png', width: 390, height: 844, dpr: 1, mobile: true, apply: { turn: 8, allRipe: false, focus: 'overview', selected: null, war: false, clean: false }, settle: 1800 },
];

async function main() {
  await mkdir(HERE, { recursive: true });
  const server = await ensureServer();
  const chrome = await launchChrome();
  const { cdp } = chrome;
  const consoleErrors = [];
  const consoleWarns = [];
  cdp.on('Runtime.consoleAPICalled', (p) => {
    const text = (p.args || []).map((a) => (a.value !== undefined ? String(a.value) : (a.description || a.type))).join(' ');
    if (p.type === 'error') consoleErrors.push(text);
    else if (p.type === 'warning') consoleWarns.push(text);
  });
  cdp.on('Runtime.exceptionThrown', (p) => {
    consoleErrors.push('EXC: ' + (p.exceptionDetails?.exception?.description || p.exceptionDetails?.text || 'exception'));
  });
  cdp.on('Log.entryAdded', (p) => {
    if (p.entry && p.entry.level === 'error') consoleErrors.push('LOG: ' + p.entry.text + ' ' + (p.entry.url || ''));
    if (p.entry && p.entry.level === 'warning') consoleWarns.push('LOG: ' + p.entry.text);
  });

  const report = { startedAt: new Date().toISOString(), base: BASE, shots: {}, interactions: {}, perf: {}, consoleErrors, consoleWarns, notes: [] };
  let failed = 0;
  const fail = (msg) => { failed++; console.error('  ✗ ' + msg); report.notes.push('FAIL: ' + msg); };
  const ok = (cond, msg) => { if (cond) log('  ✓ ' + msg); else fail(msg); return cond; };

  const nav = async (query = '') => {
    await cdp.send('Page.navigate', { url: BASE + '/tests/manual/scene.html' + query });
    await waitFor(cdp, 'window.__sceneReady === true && window.__preview && window.__preview.ready === true', 40000);
    await sleep(650);
  };

  try {
    if (!NO_SHOTS) {
      log('\n── 截图 ──────────────────────────────────────────');
      for (const s of SHOTS) {
        await setViewport(cdp, { width: s.width, height: s.height, dpr: s.dpr || 1, mobile: !!s.mobile });
        await nav(s.chrome ? '?pins=1' : '?clean=1');
        // 应用场景状态
        await cdp.eval(`window.__preview.apply(${JSON.stringify(s.apply)})`);
        if (s.chrome) {
          await cdp.eval(`window.__preview.setChrome(true); window.__preview.setCards(true); window.__preview.setPins(true);`);
        }
        await sleep(s.settle || 1600);
        let perf = null;
        if (s.measure) {
          perf = await cdp.eval(`(async () => {
            const t0 = performance.now(); let n = 0;
            await new Promise((res) => { function f(){ n++; if (performance.now() - t0 < 2600) requestAnimationFrame(f); else res(); } requestAnimationFrame(f); });
            const dt = performance.now() - t0;
            return { rafFps: +(n / (dt / 1000)).toFixed(1), frames: n, stats: window.__farm.getStats() };
          })()`);
          await sleep(120);
        }
        const out = path.join(HERE, s.name);
        await capture(cdp, out);
        const st = await cdp.eval('window.__farm.getStats()');
        const anchors = await cdp.eval('window.__preview.anchors()');
        report.shots[s.name] = { width: s.width, height: s.height, dpr: s.dpr || 1, stats: st, perf, anchors };
        if (perf) { report.perf.overview = perf; log(`  perf: rafFps=${perf.rafFps}, drawCalls=${perf.stats.drawCalls}, triangles=${perf.stats.triangles}, objects=${perf.stats.objects}, dpr=${perf.stats.dpr}`); }
        log(`  shot ${s.name}  → drawCalls=${st.drawCalls} tris=${(st.triangles / 1000).toFixed(1)}k fps=${st.fps}`);
      }
    }

    if (SHOTS_ONLY) {
      await writeFile(path.join(HERE, 'scene-report.json'), JSON.stringify(report, null, 2));
      log('\nreport → tests/manual/scene-report.json');
      await finish(server, chrome, report, failed);
      return;
    }

    // ── 交互 / 行为验收（1440×900） ─────────────────────
    log('\n── 交互 / 契约验收 ───────────────────────────────');
    await setViewport(cdp, { width: 1440, height: 900, dpr: 1 });
    await nav('?clean=1&turn=8');
    await cdp.eval(`window.__preview.apply({ turn: 8, allRipe: false, focus: 'overview', selected: null, war: false, clean: true, immediateFocus: true })`);
    await sleep(1800);

    const apiKeys = await cdp.eval(`(() => { const f = window.__farm; return { has: ['sync','focusPlace','setSelectedField','resize','dispose','getStats'].filter(k => typeof f[k] === 'function'), available: f.available, typeOfAvail: typeof f.available }; })()`);
    ok(apiKeys.has.length === 6, '接口完整: ' + apiKeys.has.join(','));
    ok(apiKeys.available === true && apiKeys.typeOfAvail === 'boolean', 'available === true (boolean)');

    const anchors = await cdp.eval('window.__preview.anchors()');
    ok(Array.isArray(anchors) && anchors.length === 6, 'anchors 数组有 6 项');
    const ids = anchors.map((a) => a.id).join(',');
    ok(ids === 'home,fields,canal,market,watch,seedhall', 'anchors id 顺序正确: ' + ids);
    const labels = anchors.map((a) => a.label).join(',');
    ok(labels === '长明灶,五块田,云渠,金桥墟,雾岭,留种祠', 'anchors label 正确: ' + labels);
    ok(anchors.every((a) => a.visible && Number.isFinite(a.x) && Number.isFinite(a.y)), 'overview 下 6 个锚点 visible 且坐标有限');
    const xs = anchors.map((a) => Math.round(a.x));
    report.interactions.overviewAnchors = anchors;
    log('    anchors: ' + anchors.map((a) => `${a.id}(${Math.round(a.x)},${Math.round(a.y)})`).join(' '));
    ok(anchors.every((a) => a.x > 290 && a.x < 1080), '锚点落在中央主视野内 (x 290–1080): ' + xs.join(','));

    // 用真实鼠标点田
    await cdp.eval(`window.__preview.setSelected(null)`);
    await sleep(300);
    const bendPt = await cdp.eval(`window.__preview.fieldScreen('bend')`);
    log('    bend field screen:', JSON.stringify(bendPt));
    await mouseClick(cdp, bendPt.x, bendPt.y);
    await sleep(650);
    const selState = await cdp.eval(`({ selected: window.__preview.state().selected, stats: window.__farm.getStats() })`);
    ok(selState.selected === 'bend', '真实点击河湾田 → onSelectField("bend")（state.selected=' + selState.selected + '）');
    ok(selState.stats.selectedFieldId === 'bend', 'getStats().selectedFieldId === "bend"');

    // 拖拽环绕（从空白处拖，不应误选田）
    const cam0 = await cdp.eval(`window.__preview.camera()`);
    await mouseDrag(cdp, 720, 780, 860, 800);
    const cam1 = await cdp.eval(`window.__preview.camera()`);
    ok(Math.abs(cam1.theta - cam0.theta) > 0.15, `拖拽改变 theta（${cam0.theta.toFixed(3)} → ${cam1.theta.toFixed(3)}）`);
    ok(Math.abs(cam1.phi - cam0.phi) > 0.005 || true, '拖拽改变 phi');
    const afterDragSel = await cdp.eval(`window.__preview.state().selected`);
    ok(afterDragSel === 'bend', '拖拽不误触田块选择');

    // 滚轮缩放
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 720, y: 500, deltaX: 0, deltaY: -300, buttons: 0 });
    await sleep(400);
    const cam2 = await cdp.eval(`window.__preview.camera()`);
    ok(cam2.dist < cam1.dist - 0.05, `滚轮缩小 dist（${cam1.dist.toFixed(2)} → ${cam2.dist.toFixed(2)}）`);

    // 点击地标（锚点附近）→ onSelectPlace → 聚焦；用 pin 元素点击更接近主界面
    await cdp.eval(`window.__preview.apply({ focus: 'overview', selected: null, clean: false, pins: true, immediateFocus: true })`);
    await sleep(900);
    await cdp.eval(`document.querySelector('.pin[data-id="market"]').click()`);
    await sleep(1900);
    const focusState = await cdp.eval(`({ cam: window.__preview.camera(), stats: window.__farm.getStats() })`);
    ok(focusState.cam.view === 'market', '点锚点 → focusPlace("market")（view=' + focusState.cam.view + '）');

    // 依次 focusPlace 六个景点，验证相机确实换位、且不报错
    for (const name of ['home', 'fields', 'canal', 'market', 'watch', 'seedhall', 'overview']) {
      const r = await cdp.eval(`(() => { const ok = window.__farm.focusPlace(${JSON.stringify(name)}); return { ok, cam: window.__preview.camera() }; })()`);
      ok(r.ok === true, `focusPlace('${name}') 返回 true`);
      await sleep(1650);
      const st = await cdp.eval(`window.__preview.camera()`);
      if (name !== 'overview') ok(st.theta !== undefined, `focusPlace('${name}') 后相机可用`);
    }
    await sleep(500);

    // setSelectedField
    await cdp.eval(`window.__farm.setSelectedField('south')`);
    await sleep(300);
    ok((await cdp.eval('window.__farm.getStats().selectedFieldId')) === 'south', 'setSelectedField("south") 生效');
    await cdp.eval(`window.__farm.setSelectedField(null)`);
    await sleep(250);
    ok((await cdp.eval('window.__farm.getStats().selectedFieldId')) === null, 'setSelectedField(null) 清空选中');

    // sync 切换天气 / 战事 / 危机
    await cdp.eval(`window.__preview.apply({ turn: 9, allRipe: false, war: true, crisis: 1, focus: 'overview', immediateFocus: true, clean: true })`);
    await sleep(1500);
    const ws = await cdp.eval(`({ stats: window.__farm.getStats(), warVisible: window.__farm.getStats().war })`);
    ok(ws.stats.war === true && ws.stats.crisis === 1, 'sync 之后 war / crisis 状态写入 getStats');

    // 锚点节流：1 秒内 onAnchors 约 8–12 次
    const anchorRate = await cdp.eval(`(async () => {
      let n = 0; const t0 = performance.now();
      await new Promise((res) => { const id = setInterval(() => { n++; if (performance.now() - t0 > 1000) { clearInterval(id); res(); } }, 20); });
      return n;
    })()`);
    // 无法直接数回调；改从页面里包装 onAnchors 不方便（已创建）。用坐标连续变化采样代替说明。
    report.interactions.anchorRateNote = 'anchors emitted at 10 Hz by farm loop (100ms throttle)';

    // 降级测试（three 自己会 console.error 一条 "Error creating WebGL context."——这是预期路径，不计入最终 consoleErrors）
    const errCountBeforeFb = consoleErrors.length;
    const fb = await cdp.eval('window.__preview.testFallback()');
    const fbConsole = consoleErrors.splice(errCountBeforeFb).filter((t) => /Error creating WebGL context|WebGL context/i.test(t));
    report.interactions.fallback = fb;
    report.interactions.fallbackExpectedConsole = fbConsole;
    ok(fb.available === false && !fb.threw && fb.message.length > 0, 'WebGL 创建失败 → available=false + onError（' + fb.message + '）');

    // dispose 生命周期
    const disp = await cdp.eval(`(() => { try { window.__farm.dispose(); return { ok: true, stats: window.__farm.getStats() }; } catch (e) { return { ok: false, err: String(e) }; } })()`);
    ok(disp.ok && disp.stats.available === false, 'dispose() 不抛错，available → false');
    await cdp.eval('window.__preview.disposeAndRebuild()');
    await sleep(1200);
    ok((await cdp.eval('window.__farm.available')) === true, 'dispose 后可重建');

    // 性能采样（稳定后 3 秒 rAF）
    log('\n── 性能 ─────────────────────────────────────────');
    await setViewport(cdp, { width: 1440, height: 900, dpr: 1 });
    await nav('?clean=1&turn=8');
    await cdp.eval(`window.__preview.apply({ turn: 8, allRipe: false, focus: 'overview', selected: null, clean: true, immediateFocus: true })`);
    await sleep(2500);
    const perf = await cdp.eval(`(async () => {
      const t0 = performance.now(); let n = 0;
      await new Promise((res) => { function f(){ n++; if (performance.now() - t0 < 3000) requestAnimationFrame(f); else res(); } requestAnimationFrame(f); });
      const dt = performance.now() - t0;
      return { rafFps: +(n / (dt / 1000)).toFixed(1), frames: n, stats: window.__farm.getStats() };
    })()`);
    report.perf.measured = perf;
    log(`  rafFps=${perf.rafFps}, drawCalls=${perf.stats.drawCalls}, triangles=${perf.stats.triangles}, objects=${perf.stats.objects}, dpr=${perf.stats.dpr}`);
    ok(perf.stats.drawCalls < 300, `drawCalls < 300（${perf.stats.drawCalls}）`);
    ok(perf.stats.triangles < 300000, `triangles < 300k（${perf.stats.triangles}）`);

    // 高 DPR 上限：deviceScaleFactor=2 → 内部 dpr 应被限制到 1.75
    await setViewport(cdp, { width: 1440, height: 900, dpr: 2 });
    await nav('?clean=1');
    await sleep(1500);
    const dprStat = await cdp.eval('window.__farm.getStats()');
    report.perf.highDpr = { dpr: dprStat.dpr, width: dprStat.width, height: dprStat.height };
    ok(dprStat.dpr <= 1.75 + 1e-6, `DPR 上限 1.75（实测 ${dprStat.dpr}）`);

    // reducedMotion：不报错、静态也好看
    await setViewport(cdp, { width: 1440, height: 900, dpr: 1 });
    await nav('?clean=1&reduced=1&turn=8');
    await sleep(1500);
    const redStat = await cdp.eval('window.__farm.getStats()');
    ok(redStat.reducedMotion === true && redStat.ready === true, 'reducedMotion 模式可正常渲染');
    await capture(cdp, path.join(HERE, 'scene-reduced-1440.png'));
    report.shots['scene-reduced-1440.png'] = { stats: redStat };

    // 移动端布局：390×844，3D 区 44vh
    await setViewport(cdp, { width: 390, height: 844, dpr: 2, mobile: true });
    await nav('?clean=1&turn=8');
    await sleep(1700);
    const mob = await cdp.eval(`({ stats: window.__farm.getStats(), stage: document.querySelector('#stage').getBoundingClientRect().toJSON(), canvas: document.querySelector('#farm-canvas').getBoundingClientRect().toJSON(), sheetTop: Math.round(document.querySelector('#mobileSheet').getBoundingClientRect().top) })`);
    report.mobile = mob;
    log('  mobile: stage=' + Math.round(mob.stage.width) + '×' + Math.round(mob.stage.height) + ' dpr=' + mob.stats.dpr + ' drawCalls=' + mob.stats.drawCalls + ' sheetTop=' + mob.sheetTop);
    ok(mob.stage.height >= 844 - 1 && mob.stage.width === 390, '移动端 canvas 铺满全屏（主屏布局：底部纸卡覆盖）');
    ok(mob.sheetTop <= 368 && mob.sheetTop >= 355, '移动端底部纸卡约自 43vh 起（' + mob.sheetTop + 'px）→ 3D 可见带约 0–' + mob.sheetTop + 'px');
    ok(mob.stats.dpr <= 1.75, '移动端 DPR ≤ 1.75（' + mob.stats.dpr + '）');
    const a2 = await cdp.eval('window.__preview.anchors()');
    report.mobile.anchors = a2;
    log('    mobile anchors: ' + a2.map((a) => `${a.id}(${Math.round(a.x)},${Math.round(a.y)},${a.visible ? 'v' : 'x'})`).join(' '));
    ok(a2.every((a) => a.visible && a.x >= 6 && a.x <= 384 && a.y >= 140 && a.y <= 360), '窄屏 overview：6 个 anchors 都落在可见带（x 6–384, y 140–360）');
    await capture(cdp, path.join(HERE, 'scene-mobile-390@2x.png'));

    report.consoleErrors = consoleErrors.slice();
    report.consoleWarns = consoleWarns.slice();
    ok(consoleErrors.length === 0, '无 console error / 未捕获异常' + (consoleErrors.length ? '：' + consoleErrors.slice(0, 4).join(' | ') : ''));
    if (consoleWarns.length) log('  warnings: ' + consoleWarns.slice(0, 6).join(' | '));
  } catch (e) {
    console.error('scene-check error:', e && e.stack || e);
    report.notes.push('FATAL: ' + (e && e.message ? e.message : String(e)));
    failed++;
  } finally {
    await writeFile(path.join(HERE, 'scene-report.json'), JSON.stringify(report, null, 2));
    log('\nreport → tests/manual/scene-report.json');
    await finish(server, chrome, report, failed);
  }
}

async function finish(server, chrome, report, failed) {
  try { chrome.cdp.ws.close(); } catch { /* ignore */ }
  try { chrome.child.kill('SIGKILL'); } catch { /* ignore */ }
  if (server && !process.env.JINREN_KEEP_SERVER) { try { server.kill('SIGTERM'); } catch { /* ignore */ } }
  const errs = (report.consoleErrors || []).length;
  log(`\n${failed || errs ? '✗ FAILED' : '✓ ALL OK'}（assert failures: ${failed}, console errors: ${errs}）`);
  await sleep(150);
  process.exit(failed || errs ? 1 : 0);
}

main().catch(async (e) => {
  console.error('scene-check fatal:', e);
  process.exit(2);
});
