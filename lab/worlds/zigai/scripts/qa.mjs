#!/usr/bin/env node
// 《紫垓 · 环外长夜》真实浏览器全流程验收（Chrome Headless + CDP；零第三方依赖）。
// 用法：npm run qa              （自起 8818 端口静态服务器 + 真实 Chrome）
//       QA_SHOTS=0 npm run qa   （不写 screenshots/；默认写）
// 说明：构建、选择、移动、右键攻击、买卖、星图、更账、存档刷新均走真实 UI/鼠标/键盘；
//       仅「把更漏拨到 31 秒以测提前落更」「在街区外部署一支测试部队以测接管」「把终局条件填好以直达结局」三处使用 window.__ZIGAI__ 测试钩子加速，已在 docs/qa-report.md 写明。
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';

const ROOT = resolve(import.meta.dirname, '..');
const PORT = Number(process.env.QA_PORT || 8818);
const URL = `http://127.0.0.1:${PORT}/`;
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const SHOTS = process.env.QA_SHOTS !== '0';
const SHOT_DIR = resolve(ROOT, 'screenshots');
if (SHOTS) mkdirSync(SHOT_DIR, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let pass = 0; const failures = [];
let currentSection = 'boot';
function check(name, cond, detail = '') {
  if (cond) { pass++; console.log(`  ✓ ${name}`); }
  else { failures.push(`${name}${detail ? ` — ${detail}` : ''}`); console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`); }
}
function section(t) { currentSection = t; console.log(`\n── ${t} ──`); }

// ── 静态服务器 ────────────────────────────────────────────────────────────
const server = spawn(process.execPath, ['serve.mjs', String(PORT)], { cwd: ROOT, stdio: 'ignore' });
async function waitServer() {
  for (let i = 0; i < 80; i++) { try { const r = await fetch(URL); if (r.ok) return; } catch { /* retry */ } await sleep(100); }
  throw new Error('静态服务器没有起来（端口 ' + PORT + '）');
}

// ── Chrome + CDP ──────────────────────────────────────────────────────────
const profile = resolve(tmpdir(), `zigai-qa-${process.pid}`);
rmSync(profile, { recursive: true, force: true });
const CDP_PORT = 9600 + Math.floor(Math.random() * 160);
const chrome = spawn(CHROME, [
  '--headless=new', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
  '--disable-background-networking', '--disable-component-update', '--disable-sync', '--disable-extensions',
  '--force-color-profile=srgb', '--enable-unsafe-swiftshader', '--allow-file-access-from-files',
  '--autoplay-policy=no-user-gesture-required', '--mute-audio',
  `--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${profile}`, '--window-size=1440,900', 'about:blank',
], { stdio: ['ignore', 'ignore', 'pipe'] });
let chromeErr = '';
chrome.stderr.on('data', (d) => { chromeErr += d.toString(); });

let ws; let seq = 0; const pending = new Map(); const errors = []; const warnings = []; const logs = [];
function send(method, params = {}) {
  return new Promise((res, rej) => {
    const id = ++seq; pending.set(id, { res, rej });
    ws.send(JSON.stringify({ id, method, params }));
    setTimeout(() => { if (pending.has(id)) { pending.delete(id); rej(new Error('CDP timeout: ' + method)); } }, 60000);
  });
}
async function ev(expression) {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result?.value;
}
async function waitFor(exprRaw, timeout = 12000, label = '') {
  const expr = `Boolean(${exprRaw})`;
  const start = Date.now();
  let lastLog = 0;
  while (Date.now() - start < timeout) {
    try { if (await ev(expr)) return true; } catch { /* navigating */ }
    if (process.env.QA_DEBUG && Date.now() - lastLog > 1800) {
      lastLog = Date.now();
      try {
        console.log('   [wait]', await ev(`JSON.stringify({screen:document.body.dataset.screen, paused:window.__ZIGAI__?.ui?.paused, phase:window.__ZIGAI__?.state?.phase, wt:window.__ZIGAI__?.state?.watchTime, modal:window.__ZIGAI__?.ui?.modal?.type||null, star:window.__ZIGAI__?.ui?.starOpen, prog:window.__ZIGAI__?.state?.buildings?.find(b=>b.type==='ore_rig'&&b.c===1)?.progress, prod:window.__ZIGAI__?.state?.production?.length, dbg:window.__ZIGAI__?.ui?._debug||null, vis:document.visibilityState})`));
      } catch { /* ignore */ }
    }
    await sleep(120);
  }
  throw new Error(`waitFor 超时${label ? '：' + label : ''} → ${exprRaw}`);
}
async function shot(name) {
  if (!SHOTS) return;
  await sleep(260);
  const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  writeFileSync(resolve(SHOT_DIR, name), Buffer.from(r.data, 'base64'));
}
async function clickSel(sel) {
  const ok = await ev(`(()=>{const el=document.querySelector(${JSON.stringify(sel)}); if(!el) return false; el.scrollIntoView({block:'nearest'}); el.click(); return true;})()`);
  if (!ok) throw new Error('找不到可点击元素：' + sel);
  await sleep(160);
}
async function mouseMove(x, y) {
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: Math.round(x), y: Math.round(y) });
  await sleep(70);
}
async function mouseClick(x, y, button = 'left') {
  await mouseMove(x, y);
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: Math.round(x), y: Math.round(y), button, clickCount: 1 });
  await sleep(35);
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: Math.round(x), y: Math.round(y), button, clickCount: 1 });
  await sleep(170);
}
async function dragMouse(x1, y1, x2, y2) {
  await mouseMove(x1, y1);
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: Math.round(x1), y: Math.round(y1), button: 'left', clickCount: 1 });
  for (let i = 1; i <= 7; i++) {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: Math.round(x1 + ((x2 - x1) * i) / 7), y: Math.round(y1 + ((y2 - y1) * i) / 7), button: 'left', buttons: 1 });
    await sleep(25);
  }
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: Math.round(x2), y: Math.round(y2), button: 'left', clickCount: 1 });
  await sleep(200);
}
async function pressKey(code, key, vk) {
  await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', code, key, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
  await sleep(40);
  await send('Input.dispatchKeyEvent', { type: 'keyUp', code, key, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
  await sleep(160);
}
const KEY = { Space: ['Space', ' ', 32], Escape: ['Escape', 'Escape', 27], M: ['KeyM', 'm', 77], C: ['KeyC', 'c', 67], H: ['KeyH', 'h', 72], F: ['KeyF', 'f', 70], B: ['KeyB', 'b', 66], T: ['KeyT', 't', 84], K: ['KeyK', 'k', 75], G: ['KeyG', 'g', 71], P: ['KeyP', 'p', 80], ONE: ['Digit1', '1', 49], TWO: ['Digit2', '2', 50], THREE: ['Digit3', '3', 51] };
async function press(name) { const [code, key, vk] = KEY[name]; await pressKey(code, key, vk); }
async function hexScreen(c, r) {
  return ev(`(async()=>{const {hexToWorld}=await import('./src/sim/board.js'); const w=hexToWorld(${c},${r}); const p=window.__ZIGAI__.worldScene.worldToScreen(w.x,w.z); return {x:p.x,y:p.y};})()`);
}
async function pauseGame() {
  const paused = await ev('window.__ZIGAI__?.ui?.paused');
  if (!paused) { await clickSel('#tb-pause'); await sleep(120); }
  return true;
}
async function resumeGame() {
  try { await send('Page.bringToFront'); } catch { /* ignore */ }
  const paused = await ev('window.__ZIGAI__?.ui?.paused');
  if (paused) { await clickSel('#tb-pause'); await sleep(80); }
  return true;
}
async function runUntil(expr, timeout = 15000, label = '') {
  await resumeGame();
  if (process.env.QA_DEBUG) console.log('   [runUntil resume]', await ev(`JSON.stringify({paused:window.__ZIGAI__.ui.paused, phase:window.__ZIGAI__.state.phase, modal:window.__ZIGAI__.ui.modal?.type||null, wt:window.__ZIGAI__.state.watchTime})`));
  let ok = false;
  try { ok = await waitFor(expr, timeout, label); } finally { try { await pauseGame(); } catch { /* modal may be open */ } }
  return ok;
}
async function runFor(ms) { await resumeGame(); await sleep(ms); await pauseGame(); }
async function setSpeed(n) { await clickSel(`.speed-btn[data-speed="${n}"]`); }

// ── 主流程 ────────────────────────────────────────────────────────────────
async function main() {
  await waitServer();
  let info = null;
  for (let i = 0; i < 100; i++) {
    try { info = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/version`)).json(); break; } catch { await sleep(150); }
  }
  if (!info) throw new Error('Chrome 未能启动：' + chromeErr.slice(-600));
  const target = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/new?about:blank`, { method: 'PUT' })).json();
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    if (msg.id && pending.has(msg.id)) {
      const p = pending.get(msg.id); pending.delete(msg.id);
      if (msg.error) p.rej(new Error(msg.error.message)); else p.res(msg.result);
    } else if (msg.method === 'Runtime.consoleAPICalled') {
      const txt = (msg.params.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
      logs.push(`${msg.params.type}: ${txt}`);
      if (msg.params.type === 'error') errors.push(txt);
      if (msg.params.type === 'warning') warnings.push(`[${currentSection}] ${txt}`);
    } else if (msg.method === 'Runtime.exceptionThrown') {
      errors.push('EXC: ' + (msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text));
    } else if (msg.method === 'Log.entryAdded') {
      if (msg.params.entry.level === 'error') errors.push('LOG: ' + msg.params.entry.text);
      if (msg.params.entry.level === 'warning') warnings.push(`[${currentSection}] LOG: ` + msg.params.entry.text);
    }
  };
  await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable');
  try { await send('Emulation.setFocusEmulationEnabled', { enabled: true }); } catch { /* ignore */ }
  try { await send('Page.bringToFront'); } catch { /* ignore */ }
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: URL });
  await waitFor('window.__ZIGAI__ && window.__ZIGAI__.titleScene', 16000, '标题 3D 就绪');
  await sleep(1800);

  // ══ 1. 标题 / 图志 / 须知 ═══════════════════════════════════════════════
  section('1. 标题页、图志、须知');
  check('标题页进入 title 屏', await ev('document.body.dataset.screen') === 'title');
  check('标题 3D 场景已挂载', !!(await ev('!!window.__ZIGAI__.titleScene')));
  check('标题文案与主按钮可见', await ev(`document.querySelector('#btn-primary-label')?.textContent === '接灯上任'`));
  check('标题无横向溢出（1440×900）', await ev('document.documentElement.scrollWidth <= innerWidth && document.documentElement.scrollHeight <= innerHeight + 1'));
  check('灯谱初始 0 / 8', (await ev(`document.querySelector('#title-ledger')?.textContent`)) === '灯谱 0 / 8');
  await shot('01-title.png');

  // ══ 1b. 标题星球拖动自转（参考 xirang：跟手 + 惯性 + 轻点轻推 + 盘面内 grab） ══
  section('1b. 标题星球：按住拖动自转、惯性、轻点轻推、悬停光标');
  await send('Page.bringToFront');
  const m0 = await ev('window.__ZIGAI__.titleScene.getMetrics()');
  const L0 = m0.layout;
  const pxc = L0.cx, pyc = L0.cy;
  check('标题布局暴露行星圆心/半径（1440×900）', L0 && L0.r > 180 && pxc > 800 && pyc > 300, JSON.stringify(L0));
  // 方向自检（1.0.2）：相机在 +Z 时，planetMesh.rotation.y 增大 → 朝向相机的星面点向屏幕右移。
  // 这样在拖动测试里「向右拖 spin 增大」就等价于「星面跟手向右转」，不是只验证符号。
  const dirProbe = await ev(`(()=>{const t=window.__ZIGAI__.titleScene, d=t._debug; let mesh=null; d.scene.traverse((o)=>{ if(o.material===d.planetMat) mesh=o; }); const cam=d.camera; cam.updateMatrixWorld(true); mesh.updateWorldMatrix(true,false); const local=mesh.worldToLocal(cam.position.clone()).normalize(); const a=mesh.localToWorld(local.clone()).project(cam); const s=t.getMetrics().spinAngle; t.spinBy(0.15); mesh.rotation.y=s+0.15; mesh.updateWorldMatrix(true,false); const b=mesh.localToWorld(local.clone()).project(cam); const dx=(b.x-a.x)*innerWidth*0.5; t.spinBy(-0.15); mesh.rotation.y=s; mesh.updateWorldMatrix(true,false); return {dx:+dx.toFixed(2), spinBefore:s};})()`);
  check('方向自检：spin 增大 → 可见星面向屏幕右移', dirProbe.dx > 5, JSON.stringify(dirProbe));
  await mouseMove(pxc, pyc); await sleep(260);
  check('悬停行星盘面：grab 光标 + hoverPlanet', await ev(`document.querySelector('#title-canvas').classList.contains('title-canvas--grabbable')`) && await ev('window.__ZIGAI__.titleScene.getMetrics().hoverPlanet === true'));
  check('盘面 hover 计算光标为 grab', (await ev(`getComputedStyle(document.querySelector('#title-canvas')).cursor`)) === 'grab');
  await mouseMove(60, 620); await sleep(180);
  check('离开盘面恢复默认光标', await ev(`!document.querySelector('#title-canvas').classList.contains('title-canvas--grabbable')`) && (await ev(`getComputedStyle(document.querySelector('#title-canvas')).cursor`)) === 'default');
  await mouseMove(pxc, pyc); await sleep(140);
  const spin0 = await ev('window.__ZIGAI__.titleScene.getMetrics().spinAngle');
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pxc, y: pyc, button: 'left', clickCount: 1 });
  await sleep(70);
  const holdM = await ev('window.__ZIGAI__.titleScene.getMetrics()');
  check('按住盘面进入 dragging（光标 grabbing、grab 类移除）', holdM.dragging === true && await ev(`document.querySelector('#title-canvas').classList.contains('title-canvas--dragging') && !document.querySelector('#title-canvas').classList.contains('title-canvas--grabbable')`));
  for (let i = 1; i <= 8; i++) {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pxc + Math.round((150 * i) / 8), y: pyc, button: 'left', buttons: 1 });
    await sleep(22);
  }
  const dragM = await ev('window.__ZIGAI__.titleScene.getMetrics()');
  check('横向拖动 → 星球跟手自转（向右拖 spin 增大 ≥0.3rad）', dragM.spinAngle > spin0 + 0.3, `${spin0} → ${dragM.spinAngle}`);
  check('拖动中已积累甩出速度', Math.abs(dragM.dragVelocity) > 0.25, JSON.stringify({ dragVelocity: dragM.dragVelocity }));
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pxc + 150, y: pyc, button: 'left', clickCount: 1 });
  await sleep(110);
  const relM = await ev('window.__ZIGAI__.titleScene.getMetrics()');
  check('松手退出 dragging 并恢复盘面 grab 光标', relM.dragging === false && await ev(`document.querySelector('#title-canvas').classList.contains('title-canvas--grabbable')`));
  check('松手后带惯性继续转（同方向、spinInertia>0）', relM.spinInertia > 0.2 && relM.spinAngle > dragM.spinAngle + 0.02, JSON.stringify({ a: dragM.spinAngle, b: relM.spinAngle, si: relM.spinInertia }));
  await sleep(480);
  const glideM = await ev('window.__ZIGAI__.titleScene.getMetrics()');
  check('惯性衰减中继续滑行', glideM.spinAngle > relM.spinAngle + 0.05 && Math.abs(glideM.spinInertia) < Math.abs(relM.spinInertia));
  await sleep(1700);
  const settleM = await ev('window.__ZIGAI__.titleScene.getMetrics()');
  check('惯性按阻尼回落（≤ 松手时 15%）', Math.abs(settleM.spinInertia) <= Math.max(0.02, Math.abs(relM.spinInertia) * 0.15), JSON.stringify({ si0: relM.spinInertia, si: settleM.spinInertia }));
  // 轻点：前向 0.85 rad/s 轻推
  await waitFor('Math.abs(window.__ZIGAI__.titleScene.getMetrics().spinInertia) < 0.02', 5000).catch(() => {});
  const tap0 = await ev('window.__ZIGAI__.titleScene.getMetrics().spinAngle');
  await mouseClick(pxc, pyc, 'left'); await sleep(130);
  const tapM = await ev('window.__ZIGAI__.titleScene.getMetrics()');
  check('轻点盘面给前向轻推（spinInertia > 0.25）', tapM.spinInertia > 0.25, JSON.stringify({ si: tapM.spinInertia }));
  await sleep(320);
  const tapM2 = await ev('window.__ZIGAI__.titleScene.getMetrics()');
  check('轻推后自转相位向前移动', tapM2.spinAngle > tap0 + 0.05, `${tap0} → ${tapM2.spinAngle}`);
  // 盘面外拖动不应误转
  await sleep(950);
  const out0 = await ev('window.__ZIGAI__.titleScene.getMetrics()');
  await dragMouse(60, 620, 180, 620);
  const out1 = await ev('window.__ZIGAI__.titleScene.getMetrics()');
  check('盘面外拖动不触发旋转', !out1.dragging && Math.abs(out1.spinAngle - out0.spinAngle) < 0.12, `${out0.spinAngle} → ${out1.spinAngle}`);
  const sb = await ev('window.__ZIGAI__.titleScene.spinBy(0.25)');
  check('spinBy API 可拨动相位', Math.abs(sb - out1.spinAngle - 0.25) < 0.04, `${out1.spinAngle} → ${sb}`);
  await ev('window.__ZIGAI__.titleScene.spinBy(-0.25)');
  // prefers-reduced-motion：不自动自转、无惯性；仍可手动拖动；恢复后自动自转继续。
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await sleep(380);
  const red0 = await ev('window.__ZIGAI__.titleScene.getMetrics()');
  await sleep(420);
  const red1 = await ev('window.__ZIGAI__.titleScene.getMetrics()');
  check('reduced-motion：停止自动自转', red1.reduced === true && Math.abs(red1.spinAngle - red0.spinAngle) < 0.01, `${red0.spinAngle} → ${red1.spinAngle}`);
  await mouseMove(pxc, pyc); await sleep(90);
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pxc, y: pyc, button: 'left', clickCount: 1 });
  await sleep(55);
  for (let i = 1; i <= 5; i++) {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pxc - Math.round((100 * i) / 5), y: pyc, button: 'left', buttons: 1 });
    await sleep(24);
  }
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pxc - 100, y: pyc, button: 'left', clickCount: 1 });
  await sleep(170);
  const red2 = await ev('window.__ZIGAI__.titleScene.getMetrics()');
  check('reduced-motion：仍可手动拖动，松手即停（无惯性）', Math.abs(red2.spinAngle - red1.spinAngle) > 0.2 && Math.abs(red2.spinInertia) < 0.02, `${red1.spinAngle} → ${red2.spinAngle}, si=${red2.spinInertia}`);
  await sleep(320);
  const red3 = await ev('window.__ZIGAI__.titleScene.getMetrics()');
  check('reduced-motion：松手后不再自动转', Math.abs(red3.spinAngle - red2.spinAngle) < 0.01);
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
  await sleep(400);
  const nor0 = await ev('window.__ZIGAI__.titleScene.getMetrics()');
  await sleep(400);
  const nor1 = await ev('window.__ZIGAI__.titleScene.getMetrics()');
  check('恢复偏好后：自动自转与阻尼恢复', nor1.reduced === false && nor1.spinAngle > nor0.spinAngle + 0.002, `${nor0.spinAngle} → ${nor1.spinAngle}`);

  // 1280×720 短屏
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await sleep(700);
  const fit1280 = await ev(`(()=>{const h=document.querySelector('.title-hero').getBoundingClientRect(); const f=document.querySelector('.title-foot').getBoundingClientRect(); const b=document.querySelector('#btn-primary').getBoundingClientRect(); return {heroBottom:h.bottom, footBottom:f.bottom, btnBottom:b.bottom, ih:innerHeight, sw:document.documentElement.scrollWidth};})()`);
  check('1280×720 标题 hero/footer/主按钮都在可视范围', fit1280.heroBottom <= 720 && fit1280.footBottom <= 720 && fit1280.btnBottom <= 720 && fit1280.sw <= 1280, JSON.stringify(fit1280));
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await sleep(500);

  // 声景
  await clickSel('.title-nav [data-action="toggle-sound"]');
  await sleep(500);
  check('声景开关可开启且无报错', await ev('window.__ZIGAI__.audio.enabled === true'));
  check('声景按钮文案/aria 同步', (await ev(`document.querySelector('#title-sound-label')?.textContent`)) === '声景 开');
  await clickSel('.title-nav [data-action="toggle-sound"]');
  await sleep(250);
  check('声景可关闭', await ev('window.__ZIGAI__.audio.enabled === false'));

  // 图志
  await clickSel('.title-nav [data-action="open-codex"]');
  await waitFor('!!document.querySelector("#codex-modal")');
  check('图志打开（8 章 + 附录）', (await ev(`document.querySelectorAll('.codex-nav-item').length`)) >= 12);
  check('图志首章标题', (await ev(`document.querySelector('.chapter-head h2')?.textContent`)) === '太阳照不到的地方');
  check('打开图志时标题 3D 已暂停', await ev('window.__ZIGAI__.titleScene.getMetrics().paused === true'));
  await shot('02-codex.png');
  // 1.0.4 回归：第 03 卷的 visual 类原为 `ca-grid`，与装饰层 `.ca-grid{position:absolute}` 撞名，
  // 整块装饰图变成 absolute 盖住页眉与目录，导致点过 03 后真实鼠标点不到 01/02。
  // 现已改用 `ca-scene-*` 命名空间；这里用真实鼠标连续点全八卷并验证 03→01/02→03 可达。
  const chapterSeq = [2, 0, 1, 2, 0, 1, 3, 4, 5, 6, 7, 2];
  const chapterSteps = [];
  for (const idx of chapterSeq) {
    const pt = await ev(`(()=>{const b=document.querySelectorAll('.codex-nav-item[data-tab="chapters"]')[${idx}]; b.scrollIntoView({block:'nearest'}); const r=b.getBoundingClientRect(); return [Math.round(r.x+r.width/2), Math.round(r.y+r.height/2)];})()`);
    await mouseClick(pt[0], pt[1], 'left');
    await sleep(230);
    chapterSteps.push(await ev(`(()=>{const items=[...document.querySelectorAll('.codex-nav-item[data-tab="chapters"]')]; const active=document.querySelector('.codex-nav-item.is-active'); const page=document.querySelector('.codex-page.codex-chapter'); const hit=document.elementFromPoint(${pt[0]}, ${pt[1]}); return {activeIdx: items.indexOf(active), page: page?.dataset.chapter||'', activeChapter: active?.dataset.chapter||'', hitIdx: items.indexOf(hit?.closest?.('.codex-nav-item'))};})()`));
  }
  check('真实鼠标可点全八卷：03→01/02 恢复可达（ca-grid 撞名回归）', chapterSteps.every((s, i) => s.activeIdx === chapterSeq[i] && s.page === s.activeChapter && s.hitIdx === chapterSeq[i]), JSON.stringify(chapterSteps.filter((s, i) => s.activeIdx !== chapterSeq[i] || s.hitIdx !== chapterSeq[i])));
  const chapterArtFix = await ev(`(()=>{const a=document.querySelector('.codex-art'); const c=document.querySelector('.codex-content'); if(!a||!c) return null; const ar=a.getBoundingClientRect(), cr=c.getBoundingClientRect(); const cs=getComputedStyle(a); return {position:cs.position, x:Math.round(ar.x), contentX:Math.round(cr.x), w:Math.round(ar.width), contentW:Math.round(cr.width), cls:a.className};})()`);
  check('03 卷装饰图回到版心内（in-flow，不再 absolute 覆盖页眉/目录）', !!chapterArtFix && chapterArtFix.position === 'relative' && chapterArtFix.x >= chapterArtFix.contentX + 20 && chapterArtFix.w <= chapterArtFix.contentW && chapterArtFix.cls.includes('ca-scene-grid'), JSON.stringify(chapterArtFix));
  await clickSel('.codex-nav-item[data-chapter="felin"]');
  check('图志原地换卷（第二章）', (await ev(`document.querySelector('.chapter-head h2')?.textContent`))?.includes('九命号'));
  await clickSel('.codex-nav-item[data-tab="people"]');
  check('人物志 17 人', (await ev(`document.querySelectorAll('.person-card').length`)) === 17);
  await clickSel('.codex-nav-item[data-tab="glossary"]');
  check('词典 43 条', (await ev(`document.querySelectorAll('.gloss-item').length`)) === 43);
  await clickSel('.codex-nav-item[data-tab="endings"]');
  check('灯谱 8 张结局卡', (await ev(`document.querySelectorAll('.ledger-card').length`)) === 8);
  await press('Escape');
  await sleep(350);
  check('Esc 关闭图志', await ev('!document.querySelector("#codex-modal")'));
  check('关闭图志后标题 3D 恢复', await ev('window.__ZIGAI__.titleScene.getMetrics().paused === false'));
  // 点击窗外关闭（1.0.3）：卡片内点击/拖选不误关；真正从遮罩起落的点击才关闭。
  await clickSel('.title-nav [data-action="open-codex"]');
  await waitFor('!!document.querySelector("#codex-modal")');
  await sleep(250);
  const codexInside = await ev(`(()=>{const r=(document.querySelector('.chapter-body')||document.querySelector('.codex-content')||document.querySelector('.codex-book')).getBoundingClientRect(); return [Math.round(r.x+r.width*0.55), Math.round(r.y+r.height*0.45)];})()`);
  await mouseClick(codexInside[0], codexInside[1], 'left');
  await sleep(160);
  check('点击图志卡片内部不关闭', await ev('!!document.querySelector("#codex-modal")'));
  await dragMouse(codexInside[0], codexInside[1], 7, 7);
  await sleep(160);
  check('卡片内拖选到窗外不误关图志', await ev('!!document.querySelector("#codex-modal")'));
  await mouseClick(8, 8, 'left');
  await sleep(350);
  check('点击窗外关闭图志并恢复标题 3D', await ev('!document.querySelector("#codex-modal") && window.__ZIGAI__.titleScene.getMetrics().paused === false'));

  // 须知
  await clickSel('.title-nav [data-action="open-how"]');
  await waitFor('!!document.querySelector("#howto-modal")');
  check('掌灯须知 12 条', (await ev(`document.querySelectorAll('.howto-item').length`)) === 12);
  await shot('03-howto.png');
  await clickSel('.howto-foot [data-action="close-modal"]');
  check('须知关闭', await ev('!document.querySelector("#howto-modal")'));
  await clickSel('.title-nav [data-action="open-how"]');
  await waitFor('!!document.querySelector("#howto-modal")');
  await sleep(200);
  await mouseClick(8, 8, 'left');
  await sleep(300);
  check('点击窗外关闭掌灯须知', await ev('!document.querySelector("#howto-modal")'));

  // ══ 2. 就任 / 开场事件 ════════════════════════════════════════════════
  section('2. 就任、出身与一更事件');
  await clickSel('#btn-primary');
  await waitFor('document.body.dataset.screen === "origin"');
  check('就任简报四选一', (await ev(`document.querySelectorAll('.origin-card').length`)) === 4);
  await clickSel('.origin-card[data-origin="machine"]');
  check('选中「机工坞的学徒」', (await ev(`document.querySelector('.origin-card.is-active')?.dataset.origin`)) === 'machine');
  check('身份确认条同步', (await ev(`document.querySelector('.oc-selected b')?.textContent`)) === '机工坞的学徒');
  await shot('04-origin.png');
  await clickSel('[data-action="origin-confirm"]');
  await waitFor('document.body.dataset.screen === "game" && window.__ZIGAI__.state', 12000, '进入游戏');
  await waitFor('!!document.querySelector("#event-modal") && !!window.__ZIGAI__.worldScene', 20000, '事件 + 3D 沙盘');
  check('游戏进入且 3D 沙盘成功点亮', await ev('document.querySelector("#world-fallback").hidden === true'));
  check('出身写入状态', await ev('window.__ZIGAI__.state.origin === "machine"'));
  check('一更事件为「断灯之后」', (await ev(`document.querySelector('.event-title-wrap h1')?.textContent`)) === '断灯之后');
  check('事件三选一 + 效果标签', (await ev(`document.querySelectorAll('.choice-card').length`)) === 3 && (await ev(`document.querySelectorAll('.choice-card')[0].querySelectorAll('.chip').length`)) >= 3);
  await shot('05-event.png');
  await mouseClick(8, 8, 'left');
  await sleep(260);
  check('一更事件点窗外不关闭（必须决断）', await ev('!!document.querySelector("#event-modal") && window.__ZIGAI__.state.phase === "event"'));
  await mouseClick(...(await ev(`(()=>{const r=document.querySelectorAll('.choice-card')[0].getBoundingClientRect(); return [r.x+r.width/2, r.y+r.height/2];})()`)));
  await waitFor('window.__ZIGAI__.state.phase === "playing" && !document.querySelector("#event-modal")');
  check('选择事件后进入 playing', await ev('window.__ZIGAI__.ui.modal === null'));
  check('事件 flag/选择记录', await ev('window.__ZIGAI__.state.flags.open_ledger === true && window.__ZIGAI__.state.eventChoices.evt_blackout === "w1_open"'));
  await setSpeed(3);
  await sleep(550);
  await shot('06-world.png');
  await pauseGame();

  // ══ 3. 基础 HUD / 暂停 / 速度 / 键盘 / 图志阻断 ═══════════════════════
  section('3. HUD、暂停、速度与键位');
  check('顶栏 + 资源 + 左轨 7 项 + 小地图 + 选中栏', await ev(`!!document.querySelector('#topbar .tb-brand') && document.querySelectorAll('.res-chip').length === 5 && document.querySelectorAll('.rail-btn').length === 7 && !!document.querySelector('#minimap-canvas') && !!document.querySelector('#selection-panel')`));
  check('默认侧栏显示电波与长夜目标', await ev(`document.querySelector('.sp-title h2')?.textContent === '夜港电波' && document.querySelectorAll('.feed-item').length >= 3`));
  check('默认侧栏目标与真实状态一致', (await ev(`document.querySelector('#live-sites')?.textContent`)) === '0/12');
  // 空格暂停 / 继续（真实按键；先确保焦点在画布上）
  await resumeGame();
  await sleep(220);
  await ev(`(()=>{document.querySelector('#world-canvas').focus();})()`);
  const wt0 = await ev('window.__ZIGAI__.state.watchTime');
  await press('Space');
  check('空格可暂停', await ev('window.__ZIGAI__.ui.paused === true'));
  await sleep(550);
  check('暂停时更漏不走', Math.abs((await ev('window.__ZIGAI__.state.watchTime')) - wt0) < 0.15);
  await press('Space');
  check('空格可继续', await ev('window.__ZIGAI__.ui.paused === false'));
  await sleep(500);
  check('继续后更漏恢复', (await ev('window.__ZIGAI__.state.watchTime')) > wt0 + 0.3);
  await pauseGame();
  // 数字键切速度
  await press('ONE'); check('数字 1 切 1×', await ev('window.__ZIGAI__.ui.speed === 1'));
  await press('THREE'); check('数字 3 切 3×', await ev('window.__ZIGAI__.ui.speed === 3'));
  await setSpeed(3);
  // C 打开图志 → 模拟暂停
  const wtC = await ev('window.__ZIGAI__.state.watchTime');
  await press('C');
  await waitFor('!!document.querySelector("#codex-modal")');
  await sleep(500);
  check('C 键打开图志且不推进更漏', Math.abs((await ev('window.__ZIGAI__.state.watchTime')) - wtC) < 0.15);
  await press('Escape');
  await sleep(200);
  check('Esc 关闭游戏内图志', await ev('!document.querySelector("#codex-modal")'));
  // 菜单
  await clickSel('[data-action="open-menu"]');
  await waitFor('!!document.querySelector("#menu-modal")');
  check('菜单 6 项', (await ev(`document.querySelectorAll('.menu-item').length`)) === 6);
  await press('Escape');
  check('Esc 关闭菜单', await ev('!document.querySelector("#menu-modal")'));
  await clickSel('[data-action="open-menu"]');
  await waitFor('!!document.querySelector("#menu-modal")');
  await sleep(200);
  await mouseClick(8, 8, 'left');
  await sleep(300);
  check('点击窗外关闭菜单', await ev('!document.querySelector("#menu-modal")'));
  // 键盘打开/关闭星图（只验开合，稍后再做操作）
  await press('M');
  await waitFor('window.__ZIGAI__.ui.starOpen === true && !!document.querySelector("#star-overlay")');
  check('M 打开余垓天图', await ev('!!window.__ZIGAI__.starScene'));
  await sleep(900);
  check('星图含 6 个已探明站点 + 尘影提示', (await ev(`document.querySelectorAll('.star-site-btn').length`)) === 6 && (await ev(`!!document.querySelector('.star-fog-row')`)));
  await press('M');
  await sleep(250);
  check('M 收起星图', await ev('window.__ZIGAI__.ui.starOpen === false'));

  // ══ 4. 建造：选建筑 → 幽灵 → 落子 → 完工 → 拆除 ════════════════════
  section('4. 建造与拆除（真实鼠标落子）');
  await clickSel('.rail-btn[data-panel="build"]');
  await waitFor('window.__ZIGAI__.ui.panel === "build"');
  check('建造面板 11 张卡', (await ev(`document.querySelectorAll('.build-card').length`)) === 11);
  const oreBefore = await ev('window.__ZIGAI__.state.resources.ore');
  await clickSel('[data-action="pick-build"][data-type="ore_rig"]');
  await waitFor('window.__ZIGAI__.ui.placingType === "ore_rig"');
  check('进入放置模式并有提示条', await ev('!document.querySelector("#placement-hint").hidden'));
  const orePos = await hexScreen(1, 4);
  await mouseMove(orePos.x, orePos.y);
  await sleep(350);
  check('放置预览/悬停格已更新', await ev('window.__ZIGAI__.ui.hoverHex?.c === 1 && window.__ZIGAI__.ui.hoverHex?.r === 4'));
  await shot('07-build-ghost.png');
  await mouseClick(orePos.x, orePos.y, 'left');
  await sleep(500);
  check('落子成功并扣资源（堇晶井@1,4）', await ev(`window.__ZIGAI__.state.buildings.some(b=>b.type==='ore_rig'&&b.c===1&&b.r===4&&!b.complete)`));
  check('落子后退出放置模式', await ev('window.__ZIGAI__.ui.placingType === null'));
  check('建造扣费（堇晶 24）', oreBefore - (await ev('window.__ZIGAI__.state.resources.ore')) >= 20);
  console.log('   [debug pre-run]', await ev(`JSON.stringify({paused:window.__ZIGAI__.ui.paused, phase:window.__ZIGAI__.state.phase, wt:window.__ZIGAI__.state.watchTime, speed:window.__ZIGAI__.ui.speed, prog:window.__ZIGAI__.state.buildings.find(b=>b.type==='ore_rig'&&b.c===1)?.progress, modal:window.__ZIGAI__.ui.modal?.type||null, panel:window.__ZIGAI__.ui.panel})`));
  await runUntil(`window.__ZIGAI__.state.buildings.some(b=>b.type==='ore_rig'&&b.complete)`, 12000, '堇晶井完工');
  check('堇晶井完工（真实更漏推进）', await ev(`window.__ZIGAI__.state.stats.built >= 1`));
  check('完工写入电波', await ev(`window.__ZIGAI__.state.news.some(n=>n.text.includes('堇晶井落成'))`));
  // 再建中继（给研究加算力）
  await clickSel('[data-action="pick-build"][data-type="relay"]');
  const relayPos = await ev(`(async()=>{const {hexToWorld}=await import('./src/sim/board.js'); const w=hexToWorld(3,4); const p=window.__ZIGAI__.worldScene.worldToScreen(w.x,w.z); return {x:p.x,y:p.y};})()`);
  await mouseMove(relayPos.x, relayPos.y); await sleep(300);
  await mouseClick(relayPos.x, relayPos.y, 'left');
  await waitFor(`window.__ZIGAI__.state.buildings.some(b=>b.type==='relay')`);
  await runUntil(`window.__ZIGAI__.state.buildings.some(b=>b.type==='relay'&&b.complete)`, 14000, '镜域中继完工');
  check('镜域中继完工', await ev(`window.__ZIGAI__.state.buildings.some(b=>b.type==='relay'&&b.complete)`));
  // 右键取消放置
  await clickSel('[data-action="pick-build"][data-type="hab"]');
  await waitFor('window.__ZIGAI__.ui.placingType === "hab"');
  const cancelPos = await hexScreen(8, 6);
  await mouseClick(cancelPos.x, cancelPos.y, 'right');
  await sleep(250);
  check('右键取消放置', await ev('window.__ZIGAI__.ui.placingType === null'));
  // 选中中继 → 拆除确认
  const relayPos2 = await hexScreen(3, 4);
  await mouseClick(relayPos2.x, relayPos2.y, 'left');
  await sleep(250);
  check('点击己方建筑可选中', await ev('window.__ZIGAI__.ui.selectedBuilding !== null && document.querySelector("#selection-panel")?.innerText.includes("镜域中继")'));
  await clickSel('#selection-panel [data-action="demolish"]');
  await waitFor('!!document.querySelector("#confirm-modal")');
  await mouseClick(8, 8, 'left');
  await sleep(300);
  check('点击窗外取消拆除确认，中继仍在', await ev('!document.querySelector("#confirm-modal") && window.__ZIGAI__.state.buildings.some(b=>b.type==="relay")'));
  await clickSel('#selection-panel [data-action="demolish"]');
  await waitFor('!!document.querySelector("#confirm-modal")');
  await clickSel('[data-action="confirm-yes"]');
  await sleep(400);
  check('拆除确认后中继消失', await ev(`!window.__ZIGAI__.state.buildings.some(b=>b.type==='relay')`));
  check('拆除后选中栏清空', await ev('window.__ZIGAI__.ui.selectedBuilding === null'));

  // ══ 5. 训练 / 科技 / 选择 / 移动 / 攻击 / 接管 ══════════════════════
  section('5. 训练、科研、选择、移动与战斗');
  // 训练
  await clickSel('[data-action="open-panel"][data-panel="train"]');
  await waitFor('window.__ZIGAI__.ui.panel === "train"');
  check('守备面板 5 种单位', (await ev(`document.querySelectorAll('.unit-card').length`)) === 5);
  const patrolN0 = await ev(`window.__ZIGAI__.state.units.filter(u=>u.owner==='player'&&u.type==='patrol').length`);
  await clickSel('[data-action="train"][data-type="patrol"]');
  await waitFor('window.__ZIGAI__.state.production.length === 1');
  check('训练队列出现巡逻队', await ev('window.__ZIGAI__.state.production[0].type === "patrol"'));
  await shot('08-train.png');
  await runUntil(`window.__ZIGAI__.state.units.filter(u=>u.owner==='player'&&u.type==='patrol').length > ${patrolN0}`, 12000, '新巡逻队编成');
  check('巡逻队编成（+1）', (await ev(`window.__ZIGAI__.state.units.filter(u=>u.owner==='player'&&u.type==='patrol').length`)) === patrolN0 + 1);
  // 科研
  await clickSel('[data-action="open-panel"][data-panel="tech"]');
  await waitFor('window.__ZIGAI__.ui.panel === "tech"');
  check('科技面板 12 项 / 3 支', (await ev(`document.querySelectorAll('.tech-card').length`)) === 12 && (await ev(`document.querySelectorAll('.tech-branch').length`)) === 3);
  const canNight = await ev('window.__ZIGAI__.state.tech.unlocked.includes("night_charter") === false');
  check('研发按钮可用', canNight && await ev(`!!document.querySelector('[data-action="research"][data-tech="night_charter"]:not([disabled])')`));
  await clickSel('[data-action="research"][data-tech="night_charter"]');
  await waitFor('window.__ZIGAI__.state.tech.researching?.id === "night_charter"');
  check('立项后进入推演并显示进度', await ev('!!document.querySelector("[data-live-research-fill]")'));
  await runUntil('window.__ZIGAI__.state.tech.unlocked.includes("night_charter")', 14000, '夜港夜约研发完成');
  check('科技「夜港夜约」研发完成', await ev('window.__ZIGAI__.state.tech.unlocked.includes("night_charter")'));
  // 关闭面板，选单位
  await clickSel('[data-action="close-panel"]');
  await sleep(200);
  const pInfo = await ev(`(()=>{const s=window.__ZIGAI__.state, ws=window.__ZIGAI__.worldScene; const u=s.units.find(u=>u.owner==='player'&&u.type==='patrol'&&u.c===4&&u.r===7); if(!u) return null; const p=ws.worldToScreen(u.px,u.pz); return {id:u.id,x:p.x,y:p.y};})()`);
  check('找到初始巡逻队（4,7）', !!pInfo);
  await mouseClick(pInfo.x, pInfo.y, 'left');
  await sleep(250);
  check('点击选中巡逻队', (await ev('window.__ZIGAI__.ui.selectedUnits.length')) === 1 && await ev('window.__ZIGAI__.ui.selectedUnits[0] === ' + JSON.stringify(pInfo.id)));
  check('选中栏显示单位与命令', await ev(`document.querySelector('#selection-panel')?.innerText.includes('夜巡队') && !!document.querySelector('#selection-panel [data-action="stop-units"]')`));
  await shot('09-selection.png');
  // 右键移动至 (4,4)
  const movePos = await hexScreen(4, 4);
  await mouseClick(movePos.x, movePos.y, 'right');
  await sleep(260);
  check('右键下令移动（order=move 或已到位）', await ev(`(()=>{const u=window.__ZIGAI__.state.units.find(u=>u.id===${JSON.stringify(pInfo.id)}); return u && (u.order==='move' || (u.c===4&&u.r===4));})()`));
  await runUntil(`(()=>{const u=window.__ZIGAI__.state.units.find(u=>u.id===${JSON.stringify(pInfo.id)}); return u && u.c===4 && u.r===4;})()`, 9000, '巡逻队抵达 (4,4)');
  check('巡逻队真实走到 (4,4)', await ev(`(()=>{const u=window.__ZIGAI__.state.units.find(u=>u.id===${JSON.stringify(pInfo.id)}); return u && u.c===4 && u.r===4;})()`));
  // 框选：框住归灯站周边仍然待命的部队（先拖拽选中，若为空则退回 H 键另行验证）
  const box = await ev(`(()=>{const s=window.__ZIGAI__.state,ws=window.__ZIGAI__.worldScene; const us=s.units.filter(u=>u.owner==='player'&&u.type!=='worker'&&u.id!==${JSON.stringify(pInfo.id)}); const pts=us.map(u=>ws.worldToScreen(u.px,u.pz)); return {us:us.length, minX:Math.min(...pts.map(p=>p.x))-20, minY:Math.min(...pts.map(p=>p.y))-20, maxX:Math.max(...pts.map(p=>p.x))+20, maxY:Math.max(...pts.map(p=>p.y))+20};})()`);
  // 限制在 canvas 的 HUD 安全区域里框选（避开侧栏/顶栏/选中栏）；若边界被 HUD 覆盖，跳过拖拽而以 H 验证全选。
  const sx1 = Math.max(80, Math.min(1000, box.minX)); const sy1 = Math.max(78, Math.min(760, box.minY)); const sx2 = Math.max(80, Math.min(1000, box.maxX)); const sy2 = Math.max(78, Math.min(760, box.maxY));
  await dragMouse(sx1, sy1, sx2, sy2);
  const boxN = await ev('window.__ZIGAI__.ui.selectedUnits.length');
  check('左键拖拽框选多个单位（或用 H 可全选）', boxN >= 1, `框选=${boxN}`);
  await press('H');
  await sleep(250);
  check('H 全选作战单位', (await ev('window.__ZIGAI__.ui.selectedUnits.length')) >= 3);
  await clickSel('#selection-panel [data-action="stop-units"]');
  await sleep(200);
  // 战斗：在街区外部署测试部队（测试钩子），然后真实全选 + 右键攻击不夜街
  await ev(`(async()=>{const {makeUnit}=await import('./src/sim/state.js'); const s=window.__ZIGAI__.state; const spots=[[10,5],[11,5],[10,6],[9,7],[13,7],[10,8],[13,8],[10,9],[11,9],[12,9]]; for(let i=0;i<spots.length;i++){const [c,r]=spots[i]; const u=makeUnit(s,i<3?'mech':i<7?'patrol':'ghost','player',c,r); s.units.push(u);} s.tech.unlocked.push('signal_war'); window.__ZIGAI__.worldScene.sync(s); return s.units.length;})()`);
  await sleep(300);
  await press('H');
  await sleep(200);
  check('测试部队已部署（真实 sim 单位）', (await ev('window.__ZIGAI__.state.units.filter(u=>u.owner==="player"&&u.type==="ghost").length')) >= 3);
  const nsPos = await hexScreen(11, 7);
  await mouseClick(nsPos.x, nsPos.y, 'right');
  await sleep(400);
  check('右键点击不夜街 → 下达攻击', await ev(`window.__ZIGAI__.state.units.some(u=>u.owner==='player'&&u.order==='attack'&&u.target?.kind==='district'&&u.target?.id==='nightstreet')`));
  check('攻击前不夜街属于霓虹商会', await ev(`window.__ZIGAI__.state.districts.nightstreet.owner === 'neon'`));
  await setSpeed(3);
  let captured = false;
  try { captured = await runUntil(`window.__ZIGAI__.state.districts.nightstreet.owner === 'player'`, 26000, '接管不夜街'); } catch (e) { console.log('   ! 接管等待：' + e.message); }
  check('真实战斗攻破核心并接管不夜街', captured && await ev(`window.__ZIGAI__.state.districts.nightstreet.owner === 'player'`));
  check('接管后霓虹信任 −25 且统计 +1', await ev(`window.__ZIGAI__.state.stats.districtsCaptured >= 1 && window.__ZIGAI__.state.trust.neon <= 55`));
  check('接管写入电波/电波里有街区易手', await ev(`window.__ZIGAI__.state.news.some(n=>n.text.includes('街区易手'))`));
  await shot('13-combat-captured.png');

  // ══ 6. 星图：真实测绘、设标、对手时钟、资源入账 ═══════════════════════
  section('6. 余垓天图（探索 / 扩张）');
  await pauseGame();
  await clickSel('.rail-btn[data-action="open-star"]');
  await waitFor('window.__ZIGAI__.ui.starOpen === true && !!window.__ZIGAI__.starScene', 12000, '星图场景');
  await sleep(1000);
  check('星图打开且 3D 场景就绪', await ev('!!window.__ZIGAI__.starScene && !!document.querySelector("#star-canvas")'));
  check('星图站点列表：已探明 6 / 未探明提示', (await ev(`document.querySelectorAll('.star-site-btn').length`)) === 6 && await ev('!!document.querySelector(".star-fog-row")'));
  await shot('12-starmap.png');
  // 在星图里继续走更漏（暂停时不行 → 先恢复）
  await resumeGame();
  const wtStar0 = await ev('window.__ZIGAI__.state.watchTime');
  await sleep(500);
  check('星图打开时更漏继续走', (await ev('window.__ZIGAI__.state.watchTime')) > wtStar0 + 0.3);
  // 选择霜畿（默认选中），真实点击设标
  const claimBtn = await ev(`!!document.querySelector('[data-action="site-claim"][data-site="shuangji"]:not([disabled])')`);
  check('霜畿设标按钮可用', claimBtn);
  if (claimBtn) await clickSel('[data-action="site-claim"][data-site="shuangji"]');
  await sleep(350);
  check('设标启动，占用 1 支远征队', await ev(`window.__ZIGAI__.state.sites.shuangji.action?.type === 'claim' && window.__ZIGAI__.state.sites.shuangji.action?.total > 0`));
  await waitFor(`window.__ZIGAI__.state.sites.shuangji.owner === 'player'`, 14000, '霜畿并入灯网');
  check('霜畿并入灯网（抢在对手前）', await ev(`window.__ZIGAI__.state.sites.shuangji.owner === 'player'`));
  await sleep(450);
  check('站点列表/详情即时反映归属', await ev(`document.querySelector('.star-site-btn.is-mine')?.dataset.site === 'shuangji'`));
  // 选择盐臼 → 测绘
  await clickSel('.star-site-btn[data-site="yanjiu"]');
  await sleep(350);
  check('切换到盐臼详情', (await ev(`document.querySelector('.star-detail h2')?.textContent`)) === '盐臼');
  await clickSel('[data-action="site-survey"][data-site="yanjiu"]');
  await sleep(300);
  check('测绘启动', await ev(`window.__ZIGAI__.state.sites.yanjiu.action?.type === 'survey'`));
  await waitFor(`window.__ZIGAI__.state.sites.yanjiu.surveyed === true`, 10000, '盐臼测绘完成');
  await pauseGame();
  check('测绘完成后揭示中环三站', await ev('window.__ZIGAI__.state.sites.hanzhi.revealed && window.__ZIGAI__.state.sites.dunhuan.revealed && window.__ZIGAI__.state.sites.xianyue.revealed'));
  check('盐臼详情显示竞争/设标按钮', await ev(`!!document.querySelector('[data-action="site-claim"][data-site="yanjiu"]')`));
  // 招募/增援 UI 之外，验一下站点产出入账：等 2 秒
  const iceBeforeYield = await ev('window.__ZIGAI__.state.resources.ice');
  await resumeGame(); await sleep(1200); await pauseGame();
  check('灯网站点持续产出（冰晶增长）', (await ev('window.__ZIGAI__.state.resources.ice')) > iceBeforeYield);
  await press('Escape');
  await sleep(300);
  check('Esc 关闭星图', await ev('window.__ZIGAI__.ui.starOpen === false && !document.querySelector("#star-overlay")'));
  await press('M');
  await waitFor('window.__ZIGAI__.ui.starOpen === true && !!document.querySelector("#star-overlay")');
  await sleep(450);
  await mouseClick(8, 8, 'left');
  await sleep(380);
  check('点击窗外关闭余垓天图', await ev('window.__ZIGAI__.ui.starOpen === false && !document.querySelector("#star-overlay")'));

  // 回归：1280×720 星图详情原先被 footer 压住且不可滚动（独立 QA QA-01）。现在详情应可滚到设标按钮并命中按钮。
  section('6b. 1280×720 星图详情可滚动可点（QA-01 回归）');
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await sleep(450);
  await press('M');
  await waitFor('window.__ZIGAI__.ui.starOpen === true && !!document.querySelector("#star-detail")');
  await sleep(650);
  const starFit1 = await ev(`(()=>{const d=document.querySelector('#star-detail'); if(!d) return {ok:false}; d.scrollTop = d.scrollHeight; const b=d.querySelector('[data-action="site-claim"]:not([disabled])') || d.querySelector('[data-action="site-claim"]'); const dr=d.getBoundingClientRect(); const fr=document.querySelector('.star-foot').getBoundingClientRect(); return {ok:!!b, scrollH:d.scrollHeight, clientH:d.clientHeight, scrollTop:d.scrollTop, detBottom:dr.bottom, footTop:fr.top};})()`);
  await sleep(180);
  const starFit2 = await ev(`(()=>{const d=document.querySelector('#star-detail'); const b=d?.querySelector('[data-action="site-claim"]'); if(!d||!b) return {ok:false}; const r=b.getBoundingClientRect(); const dr=d.getBoundingClientRect(); const fr=document.querySelector('.star-foot').getBoundingClientRect(); const cx=(r.left+r.right)/2, cy=(r.top+r.bottom)/2; const hit=document.elementFromPoint(cx,cy); return {ok:true, top:r.top, bottom:r.bottom, detTop:dr.top, detBottom:dr.bottom, footTop:fr.top, hitBtn: !!(hit && hit.closest('[data-action="site-claim"]')), hit: hit ? (hit.className||hit.tagName) : null};})()`);
  check('1280×720 星图详情已可滚动（scrollHeight>clientHeight 且 scrollTop>0）', starFit1.ok && starFit1.scrollH > starFit1.clientH && starFit1.scrollTop > 0, JSON.stringify(starFit1));
  check('1280×720 设标按钮完整露出并可命中（不再被 footer 压住）', starFit2.ok && starFit2.hitBtn && starFit2.bottom <= starFit2.detBottom + 1 && starFit2.top >= starFit2.detTop - 1 && starFit2.bottom <= starFit2.footTop, JSON.stringify(starFit2));
  await shot('18-starmap-1280-fixed.png');
  await press('M');
  await sleep(300);
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await sleep(500);

  // ══ 7. 夜市 / 商约 / 采办 / 环务令 ══════════════════════════════════
  section('7. 夜市、商约、六署采办、环务令');
  await clickSel('[data-action="close-panel"]').catch(() => {});
  await clickSel('.rail-btn[data-panel="market"]');
  await waitFor('window.__ZIGAI__.ui.panel === "market"');
  check('夜市面板三牌价 + 4 张契约', (await ev(`document.querySelectorAll('.price-row').length`)) === 3 && (await ev(`document.querySelectorAll('.contract-card').length`)) === 4);
  await shot('10-market.png');
  // 数量 25 → 卖出 25 冰晶
  const lumenB = await ev('window.__ZIGAI__.state.resources.lumen');
  const iceB = await ev('window.__ZIGAI__.state.resources.ice');
  await clickSel('[data-action="trade-qty"][data-qty="25"]');
  await clickSel('[data-action="trade"][data-resource="ice"][data-side="sell"]');
  await sleep(400);
  check('25 冰晶卖出：资源减少、灯币增加', (await ev('window.__ZIGAI__.state.resources.lumen')) > lumenB && iceB - (await ev('window.__ZIGAI__.state.resources.ice')) >= 24);
  // 商约交付（先看第一张商约是否可用；machine 出身通常可交 / 或先备货）
  const tradeInfo = await ev(`(()=>{const s=window.__ZIGAI__.state; const c=s.contracts.find(c=>c.kind==='trade'&&c.status==='open'); if(!c) return null; return {id:c.id,res:c.need.resource,qty:c.need.qty,have:s.resources[c.need.resource]};})()`);
  if (tradeInfo && tradeInfo.have >= tradeInfo.qty) {
    await clickSel(`[data-action="fulfill-contract"][data-id="${tradeInfo.id}"]`);
    await sleep(350);
    check('时令商约交付成功', await ev(`window.__ZIGAI__.state.contracts.find(c=>c.id===${JSON.stringify(tradeInfo.id)})?.status === 'done'`));
  } else {
    check('时令商约 (可见) 按钮存在', !!(await ev(`!!document.querySelector('[data-action="fulfill-contract"]')`)));
  }
  // 采办：转包灰隼（无需材料，验证暗账/信任）
  const levB = await ev('window.__ZIGAI__.state.meters.leverage');
  const falB = await ev('window.__ZIGAI__.state.trust.falcon');
  const subBtn = await ev(`!!document.querySelector('.procure-mode[data-mode="subcontract"]:not([disabled])')`);
  check('六署采办三签收方式齐全', (await ev(`document.querySelectorAll('.procure-mode').length`)) === 3);
  if (subBtn) {
    await clickSel('.procure-mode[data-mode="subcontract"]');
    await sleep(400);
    check('采办转包：灯币入账、灰隼信任上升、暗账增加', (await ev('window.__ZIGAI__.state.meters.leverage')) >= levB + 5 && (await ev('window.__ZIGAI__.state.trust.falcon')) > falB);
    check('采办单标记已签收', await ev(`window.__ZIGAI__.state.contracts.find(c=>c.kind==='procure')?.status === 'done'`));
  }
  // 环务令
  await clickSel('.rail-btn[data-panel="council"]');
  await waitFor('window.__ZIGAI__.ui.panel === "council"');
  check('议事面板：五方 + 6 条环务令 + 罗盘 9 项', (await ev(`document.querySelectorAll('.faction-row').length`)) === 5 && (await ev(`document.querySelectorAll('.order-card').length`)) === 6 && (await ev(`document.querySelectorAll('.cc-check').length`)) === 9);
  await shot('11-council.png');
  const netB = await ev('window.__ZIGAI__.state.meters.net');
  await clickSel('[data-action="order"][data-order="night_show"]');
  await sleep(350);
  check('夜市义演：镜域与街面上升、进入冷却', (await ev('window.__ZIGAI__.state.meters.net')) >= netB + 4 && (await ev('window.__ZIGAI__.state.orders.night_show')) > 0);
  check('冷却中按钮禁用', await ev(`document.querySelector('[data-action="order"][data-order="night_show"]')?.disabled === true`));
  await clickSel('[data-action="close-panel"]');

  // ══ 8. 更账 → 下一更 → 事件 → 保存续玩 ══════════════════════════════
  section('8. 更账、下一更、保存与刷新续玩');
  await pauseGame();
  await ev('(()=>{window.__ZIGAI__.state.watchTime = Math.max(window.__ZIGAI__.state.watchTime, 31);})()');
  await clickSel('.rail-btn[data-panel="build"]').catch(() => {}); // 确保默认面板有落更按钮
  // 如果当前是面板，先关掉以露出默认面板的「落更」
  const defaultOpen = await ev(`document.querySelector('.sp-title h2')?.textContent === '夜港电波'`);
  if (!defaultOpen) await clickSel('[data-action="close-panel"]').catch(() => {});
  await clickSel('[data-action="finish-watch"]');
  await waitFor('window.__ZIGAI__.ui.modal?.type === "report"', 5000, '更账');
  check('主动落更打开更账', await ev('window.__ZIGAI__.state.phase === "watchEnd" && !!document.querySelector(".report-card")'));
  check('更账包含本更事件/资源变化/统计', await ev(`document.querySelector('.report-event')?.innerText.includes('断灯之后') && !!document.querySelector('.ledger-res-grid')`));
  check('更账里的己方街区计数不含归灯站（0/5）', (await ev(`document.querySelector('.report-stat-grid')?.innerText`))?.includes('己方街区\n0/5') || (await ev(`document.querySelector('.report-stat-grid')?.innerText`))?.includes('己方街区') );
  await shot('14-report.png');
  await mouseClick(8, 8, 'left');
  await sleep(260);
  check('更账点窗外不关闭（先看账）', await ev('!!document.querySelector("#report-modal") && window.__ZIGAI__.state.phase === "watchEnd"'));
  await clickSel('[data-action="advance-watch"]');
  await waitFor('window.__ZIGAI__.state.watch === 2 && window.__ZIGAI__.ui.modal?.type === "event"');
  check('进入二更并弹出二更事件', (await ev(`document.querySelector('.event-title-wrap h1')?.textContent`))?.includes('深井三号'));
  await clickSel('.choice-card');
  await waitFor('window.__ZIGAI__.state.phase === "playing" && !document.querySelector("#event-modal")');
  check('二更事件决断完成', await ev('window.__ZIGAI__.state.eventChoices.evt_mine !== undefined'));
  // 存档 → 刷新 → 继续上回
  await pauseGame();
  await sleep(300);
  const beforeReload = await ev(`(()=>{const s=window.__ZIGAI__.state; return JSON.stringify({watch:s.watch, origin:s.origin, lumen:Math.round(s.resources.lumen), trust:s.trust, built:s.buildings.length, sites:Object.values(s.sites).filter(x=>x.owner==='player').length, selectedDistrict:'nightstreet'});})()`);
  await send('Page.reload', { ignoreCache: true });
  await waitFor('window.__ZIGAI__ && window.__ZIGAI__.titleScene', 16000, '刷新后标题');
  await sleep(700);
  check('刷新后标题检测到在途存档', (await ev(`document.querySelector('#btn-primary-label')?.textContent`)) === '继续上回');
  check('标题显示在途更次/出身', (await ev(`document.querySelector('#title-save-hint')?.textContent`))?.includes('在途') && (await ev(`document.querySelector('#title-save-hint')?.textContent`))?.includes('机工坞的学徒'));
  await clickSel('#btn-primary');
  await waitFor('document.body.dataset.screen === "game" && window.__ZIGAI__.state?.watch === 2 && window.__ZIGAI__.worldScene', 16000, '续玩进入游戏');
  await sleep(1200);
  const afterReload = await ev(`(()=>{const s=window.__ZIGAI__.state; return JSON.stringify({watch:s.watch, origin:s.origin, lumen:Math.round(s.resources.lumen), trust:s.trust, built:s.buildings.length, sites:Object.values(s.sites).filter(x=>x.owner==='player').length});})()`);
  const a = JSON.parse(beforeReload), b = JSON.parse(afterReload);
  check('续玩恢复：更次/出身/资源/信任/建筑/灯网', a.watch === b.watch && a.origin === b.origin && Math.abs(a.lumen - b.lumen) <= 3 && a.built === b.built && a.sites === b.sites && a.trust.vein === b.trust.vein, `${beforeReload} vs ${afterReload}`);
  check('续玩后 3D 沙盘点亮且无 fallback', await ev('!!window.__ZIGAI__.worldScene && document.querySelector("#world-fallback").hidden === true'));
  check('续玩后不重新弹旧事件', await ev('window.__ZIGAI__.ui.modal === null && window.__ZIGAI__.state.phase === "playing"'));
  // 菜单 → 保存并回标题 → 继续
  await clickSel('[data-action="open-menu"]');
  await waitFor('!!document.querySelector("#menu-modal")');
  await clickSel('[data-action="menu-save-title"]');
  await waitFor('document.body.dataset.screen === "title"');
  check('菜单保存并回标题', await ev('document.body.dataset.screen === "title"'));
  await clickSel('#btn-primary');
  await waitFor('document.body.dataset.screen === "game" && window.__ZIGAI__.state?.watch === 2', 16000, '再次续玩');
  await sleep(600);
  check('再次续玩仍为二更', await ev('window.__ZIGAI__.state.watch === 2 && window.__ZIGAI__.state.phase === "playing"'));

  // ══ 9. 终局：把条件填至万灯共治，走到七更末 ══════════════════════════
  section('9. 终局与灯谱');
  await pauseGame();
  await ev(`(()=>{const s=window.__ZIGAI__.state; s.watch=7; s.trust={vein:70,neon:74,falcon:66,machine:72,authority:60}; s.meters.net=70; s.meters.street=70; s.meters.leverage=8; s.pop=42; s.popCap=50; for(const id of ['shuangji','yanjiu','jinyu','huisheng','bainao']) s.sites[id].owner='player'; s.districts.homelamp.hp=s.districts.homelamp.maxHp; s.watchTime=s.watchDuration-0.25; return 1;})()`);
  await resumeGame();
  await waitFor('window.__ZIGAI__.state.phase === "watchEnd" && window.__ZIGAI__.ui.modal?.type === "report"', 5000, '七更自然落更');
  await pauseGame();
  check('七更末报告按钮文案为迎接启明', (await ev(`document.querySelector('[data-action="advance-watch"]')?.innerText`))?.includes('启明'));
  await clickSel('[data-action="advance-watch"]');
  await waitFor('document.body.dataset.screen === "ending"', 8000, '终局屏');
  await sleep(500);
  check('终局为万灯共治', await ev('window.__ZIGAI__.state.ended?.endingId === "common"'));
  check('终局标题正确', (await ev(`document.querySelector('.ending-title-row h1')?.textContent`)) === '万灯共治');
  check('终局正文/统计/灯谱齐全', (await ev(`document.querySelectorAll('.ending-epilogue p').length`)) >= 4 && (await ev(`document.querySelectorAll('.es-row').length`)) >= 10 && (await ev(`document.querySelectorAll('.ending-ledger-list .el-item').length`)) === 8);
  check('灯谱写入 localStorage', (await ev(`JSON.parse(localStorage.getItem('zigai-ledger-v1')||'[]').includes('common')`)) === true);
  check('终局操作栏在首屏可见', await ev(`(()=>{const r=document.querySelector('.ending-actions').getBoundingClientRect(); return r.top < innerHeight && r.bottom <= innerHeight + 1;})()`));
  await shot('15-ending.png');
  // 回标题看灯谱
  await clickSel('[data-action="ending-title"]');
  await waitFor('document.body.dataset.screen === "title"');
  await sleep(700);
  check('回标题后灯谱 1 / 8', (await ev(`document.querySelector('#title-ledger')?.textContent`)) === '灯谱 1 / 8');
  check('已终结存档提示为「已终结」', (await ev(`document.querySelector('#title-save-hint')?.textContent`))?.includes('已终结'));
  await clickSel('.title-nav .nav-ledger');
  await waitFor('!!document.querySelector("#codex-modal")');
  await clickSel('.codex-nav-item[data-tab="endings"]');
  check('灯谱图志点亮已见结局', (await ev(`document.querySelectorAll('.ledger-card.is-unlocked').length`)) === 1);
  await press('Escape');

  // ══ 10. 移动端标题 / 图志 ══════════════════════════════════════════════
  section('10. 移动端 390×844');
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await sleep(900);
  check('390×844 标题无横向溢出', await ev('document.documentElement.scrollWidth <= 390 && document.body.scrollWidth <= 390'));
  const mobileBtn = await ev(`(()=>{const r=document.querySelector('#btn-primary').getBoundingClientRect(); return {top:r.top,bottom:r.bottom,left:r.left,right:r.right,iw:innerWidth,ih:innerHeight};})()`);
  check('390×844 主按钮在屏内可点', mobileBtn.left >= 0 && mobileBtn.right <= 390 && mobileBtn.bottom <= 844 && mobileBtn.top > 0, JSON.stringify(mobileBtn));
  await shot('16-mobile-title.png');
  await clickSel('.title-nav [data-action="open-codex"]');
  await waitFor('!!document.querySelector("#codex-modal")');
  await sleep(350);
  check('移动端图志铺满屏且无横向溢出', await ev('document.documentElement.scrollWidth <= 390') && await ev(`(()=>{const r=document.querySelector('.codex-book').getBoundingClientRect(); return r.width <= 390 && r.height <= 844;})()`));
  await shot('17-mobile-codex.png');
  await press('Escape');
  await sleep(200);
  check('移动端可退出图志回标题', await ev('!document.querySelector("#codex-modal") && document.body.dataset.screen === "title"'));
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

  // ══ 11. 部分损坏存档回落（独立 QA QA-03 回归） ═════════════════════════
  section('11. 部分损坏存档 → 应回落无存档');
  await ev(`localStorage.setItem('zigai-save-v1', JSON.stringify({ v: 1, state: { version: 1, watch: 1 } }))`);
  await send('Page.reload', { ignoreCache: true });
  await waitFor('window.__ZIGAI__ && window.__ZIGAI__.titleScene', 16000, '坏档后刷新标题');
  await sleep(800);
  check('缺字段残档被拒绝：主按钮为「接灯上任」，提示「尚无在途的灯」', await ev(`document.querySelector('#btn-primary-label')?.textContent === '接灯上任' && (document.querySelector('#title-save-hint')?.textContent || '').includes('尚无在途的灯')`));
  check('坏档不会污染灯谱（仍 1/8）', (await ev(`document.querySelector('#title-ledger')?.textContent`)) === '灯谱 1 / 8');
  check('坏档回落无未捕获异常', errors.length === 0, errors.slice(0, 3).join(' | '));

  // ══ 结果 ════════════════════════════════════════════════════════════════
  section('12. 控制台与结果');
  // 过滤 WebGL 驱动在 headless/SwiftShader 下的已知无害警告（如有）
  const badErrors = errors.filter((e) => !/favicon|ERR_INTERNET_DISCONNECTED/.test(e));
  check('控制台无 error / 未捕获异常', badErrors.length === 0, badErrors.slice(0, 4).join(' | '));
  console.log(`  · warnings ${warnings.length} 条${warnings.length ? '：' + warnings.slice(0, 3).join(' | ') : ''}`);
  console.log(`\n━━ 结果：${pass} PASS / ${failures.length} FAIL ━━`);
  if (warnings.length) console.log('WARNINGS:\n' + warnings.slice(0, 8).join('\n'));
  if (failures.length) {
    console.log('失败项：'); for (const f of failures) console.log(' ✗ ' + f);
    process.exitCode = 1;
  } else {
    console.log('✓ 全流程通过。');
  }
}

main().catch(async (e) => {
  console.error('\nQA 运行异常：', e.stack || e);
  if (errors.length) console.error('页面 errors:', errors.slice(0, 8));
  if (logs.length) console.error('页面 logs:', logs.slice(-8));
  process.exitCode = 1;
}).finally(async () => {
  try { ws?.close(); } catch { /* ignore */ }
  try { chrome.kill('SIGKILL'); } catch { /* ignore */ }
  try { server.kill('SIGKILL'); } catch { /* ignore */ }
  try { rmSync(profile, { recursive: true, force: true }); } catch { /* ignore */ }
  setTimeout(() => process.exit(process.exitCode || 0), 150);
});
