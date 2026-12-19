#!/usr/bin/env node
// 真实输入回归测试：用 Chrome Headless + CDP 派发**真实鼠标事件**（不是 JS click），
// 验证弹层与主界面都能被点击 —— 防止「弹出框不能交互」回归。
//
// 用法（先另开终端启动服务）：
//   ./run.sh &                       # 或 npm start
//   node tests/manual/interaction-smoke.mjs
//
// 可选环境变量：CHROME（Chrome 可执行文件路径）、XIRANG_URL（默认 http://127.0.0.1:8798）。
// 说明：2026-12-19 用户报告「弹出框不能交互」；根因是 #modal-root 的 pointer-events:none
//       未在弹层打开时恢复，真实指针事件穿透到下层；JS element.click() 的旧 QA 无法暴露。
//       本脚本只做真实指针路径；同时 scripts/check-content.mjs 有 CSS 静态守卫。
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '../..');
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const BASE = process.env.XIRANG_URL || 'http://127.0.0.1:8798';
const PORT = 9341;
const profileDir = resolve(ROOT, '.tmp/interaction-smoke');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
rmSync(profileDir, { recursive: true, force: true });
mkdirSync(profileDir, { recursive: true });

let proc;
let ws;
let seq = 0;
const pending = new Map();
const errors = [];

function send(method, params = {}) {
  return new Promise((res, rej) => {
    const id = ++seq;
    pending.set(id, { resolve: res, reject: rej });
    ws.send(JSON.stringify({ id, method, params }));
    setTimeout(() => { if (pending.has(id)) { pending.delete(id); rej(new Error('CDP timeout: ' + method)); } }, 20000);
  });
}

async function main() {
  try {
    const h = await fetch(BASE + '/');
    if (!h.ok) throw new Error('bad status ' + h.status);
  } catch {
    throw new Error(`无法访问 ${BASE}，请先在项目目录运行 ./run.sh 或 npm start`);
  }

  proc = spawn(CHROME, [
    '--headless=new', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
    '--disable-background-networking', '--disable-component-update', '--disable-sync', '--disable-extensions',
    `--remote-debugging-port=${PORT}`, `--user-data-dir=${profileDir}`, '--window-size=1440,900', 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe'] });

  let info = null;
  for (let i = 0; i < 80; i++) {
    try { info = await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json(); break; } catch { await sleep(150); }
  }
  if (!info) throw new Error('Chrome 未能启动；可用 CHROME=... 指定 Chrome 路径');

  const target = await (await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: 'PUT' })).json();
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) {
      const p = pending.get(m.id); pending.delete(m.id);
      if (m.error) p.reject(new Error(m.error.message)); else p.resolve(m.result);
    } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
      errors.push((m.params.args || []).map((a) => a.value ?? a.description ?? '').join(' '));
    } else if (m.method === 'Runtime.exceptionThrown') {
      errors.push('EXC: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
    }
  };
  await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: BASE + '/?v=interaction-smoke' });
  await sleep(3600);

  const ev = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true, userGesture: true });
    if (r.exceptionDetails) throw new Error('eval: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
    return r.result?.value;
  };
  const assert = (ok, msg) => { if (!ok) throw new Error('ASSERT FAILED: ' + msg); console.log('  ✓ ' + msg); };
  const modalType = () => ev(`document.querySelector('#modal-root').dataset.type || 'none'`);

  // 真实鼠标：从坐标中心派发 mousePressed/mouseReleased；先确认 elementFromPoint 命中该控件。
  async function click(selector, { index = 0, wait = 550, label = selector } = {}) {
    await ev(`(() => { const els=[...document.querySelectorAll(${JSON.stringify(selector)})].filter(e => e.getClientRects().length); const el=els[${index}]; if (el) el.scrollIntoView({ block:'center', inline:'center' }); return !!el; })()`);
    await sleep(450); // 给 smooth scroll 时间（ending-screen 等）
    const info = await ev(`(() => {
      const els=[...document.querySelectorAll(${JSON.stringify(selector)})].filter(e => e.getClientRects().length);
      const el=els[${index}]; if(!el) return { err:'MISSING' };
      const r=el.getBoundingClientRect(), x=r.x+r.width/2, y=r.y+r.height/2;
      const hit=document.elementFromPoint(x,y);
      return { x, y, ok: !!(hit && (hit===el || el.contains(hit) || hit.closest('[data-action]')===el)), hit: hit ? hit.tagName+'.'+String(hit.className).split(' ')[0] : null };
    })()`);
    if (info.err) throw new Error(`找不到控件：${selector}[${index}]`);
    if (!info.ok) throw new Error(`控件被遮挡：${label} → elementFromPoint=${info.hit}`);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: info.x, y: info.y });
    await sleep(50);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: info.x, y: info.y, button: 'left', buttons: 1, clickCount: 1 });
    await sleep(50);
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: info.x, y: info.y, button: 'left', buttons: 0, clickCount: 1 });
    await sleep(wait);
    console.log('  → 真实点击 ' + label);
  }

  // 真实鼠标拖动（按下 → 多步移动 → 松手），用于首页星球。
  async function mouseDrag(x1, y1, x2, y2, { steps = 7, stepMs = 24 } = {}) {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x1, y: y1 });
    await sleep(60);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: x1, y: y1, button: 'left', buttons: 1, clickCount: 1 });
    await sleep(70);
    for (let i = 1; i <= steps; i++) {
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x1 + ((x2 - x1) * i) / steps, y: y1 + ((y2 - y1) * i) / steps, buttons: 1 });
      await sleep(stepMs);
    }
    await sleep(40);
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x2, y: y2, button: 'left', buttons: 0, clickCount: 1 });
  }

  console.log('\n首页星球：可拖动 / 轻点 / 惯性（自转倾角不变）');
  const planet0 = await ev(`(() => { const p = window.__xirang.planet; const d = p.getDiagnostics(); return { interactive: d.interactive, cx: d.planetCenterPx[0], cy: d.planetCenterPx[1], r: d.planetRadiusPx, spin: d.spinAngle }; })()`);
  assert(planet0.interactive && planet0.r > 100, `首页星球为可交互 WebGL 模式（中心 ${planet0.cx},${planet0.cy} · 半径 ${planet0.r}px）`);
  assert(await ev(`document.body.classList.contains('planet-interactive') && getComputedStyle(document.querySelector('.planet-orbit-hint')).display !== 'none'`), '星球互动提示可见');
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: planet0.cx, y: planet0.cy });
  await sleep(160);
  assert(await ev(`document.querySelector('#planet-canvas').classList.contains('xirang-planet--grabbable')`), '指针移到星球上出现可抓取状态');
  assert((await ev(`getComputedStyle(document.querySelector('#planet-canvas')).cursor`)) === 'grab', '星球上光标为 grab');

  const spinBefore = planet0.spin;
  await mouseDrag(planet0.cx, planet0.cy, planet0.cx + 110, planet0.cy);
  await sleep(160);
  const afterRight = await ev(`window.__xirang.planet.getDiagnostics()`);
  assert(afterRight.spinAngle < spinBefore - 0.25, `向右拖 110px → 自转相位减小（${spinBefore} → ${afterRight.spinAngle}）`);
  assert(await ev(`Math.abs(window.__xirang.planet.u.spin.value - window.__xirang.planet.getDiagnostics().spinAngle) < 0.002`), 'uSpin 与互动自转相位同步');
  assert(await ev(`Math.abs(window.__xirang.planet.u.cloudSpin.value - window.__xirang.planet.u.spin.value) < 0.12`), '云层随星球一起转（仅保留轻微相对漂移）');
  assert(!afterRight.dragging, '松手后结束拖动状态');

  // 等惯性衰减完，确认回到原来的缓缓自转（约 0.0105 rad/s）。
  await sleep(3200);
  const settle0 = await ev(`window.__xirang.planet.getDiagnostics()`);
  await sleep(800);
  const settle1 = await ev(`window.__xirang.planet.getDiagnostics()`);
  assert(Math.abs(settle1.spinInertia) < 0.05, '松手惯性已衰减');
  assert(settle1.spinAngle > settle0.spinAngle + 0.002, `惯性衰减后恢复缓缓自转（约 +0.01 rad/s）`);

  // 轻点给一点很小的前向推力。
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: planet0.cx, y: planet0.cy });
  await sleep(60);
  const tapSpin0 = await ev(`window.__xirang.planet.getDiagnostics().spinAngle`);
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: planet0.cx, y: planet0.cy, button: 'left', buttons: 1, clickCount: 1 });
  await sleep(45);
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: planet0.cx, y: planet0.cy, button: 'left', buttons: 0, clickCount: 1 });
  await sleep(140);
  const tapState = await ev(`window.__xirang.planet.getDiagnostics()`);
  await sleep(600);
  const tapSpin1 = await ev(`window.__xirang.planet.getDiagnostics().spinAngle`);
  assert(tapState.spinInertia > 0.2, `轻点星球 → 一个很小的前向推力（inertia ${tapState.spinInertia}）`);
  assert(tapSpin1 > tapSpin0 + 0.05, '轻点后星球轻轻转了一小段');

  console.log('真实鼠标回归：弹层与主界面');
  await click('[data-action="start-new"]', { wait: 1300, label: '标题 · 进入盐垭' });
  assert((await modalType()) === 'prologue', '序章弹层打开');
  await click('[data-action="close-prologue"]', { wait: 650, label: '序章 · 听第一件旬事' });
  assert((await modalType()) === 'event', '从序章进入旬事弹层');
  await click('[data-action="choose-option"]', { wait: 450, label: '旬事 · 选项 01' });
  assert((await modalType()) === 'outcome', '选项被真实点击后进入余波弹层');
  await click('[data-action="close-outcome"]', { wait: 800, label: '余波 · 走进本旬' });
  assert((await modalType()) === 'none', '关闭余波后回到主屏');

  await click('#action-dock [data-location="well"]', { wait: 1300, label: '行旅 · 滴井院' });
  assert((await ev(`document.querySelector('#action-tray').hidden`)) === false, '行动卡出现');
  await click('[data-action="do-action"]', { wait: 650, label: '行动卡 · 点亮心灯' });
  assert((await modalType()) === 'receipt', '行动回执弹层打开');
  await click('[data-action="close-receipt"]', { wait: 500, label: '回执 · 收下这回声' });
  assert((await modalType()) === 'none', '回执关闭');

  await click('[data-action="select-tab"][data-tab="folk"]', { wait: 350, label: '右栏 · 街坊' });
  await click('[data-action="open-dossier"][data-npc="cheng"]', { wait: 500, label: '街坊 · 阿澄人物志' });
  assert((await modalType()) === 'dossier', '人物志弹层打开');
  await click('.dossier-card [data-action="close-modal"]', { wait: 450, label: '人物志 · 关闭按钮' });
  assert((await modalType()) === 'none', '人物志关闭');

  await click('.top-actions [data-action="open-codex"]', { wait: 650, label: '顶栏 · 图志' });
  assert((await modalType()) === 'codex', '图志打开');
  // 切章无闪屏回归：记录 shell/backdrop 引用与 animationstart；切章时它们必须保持不变。
  await ev(`(() => { window.__smokeCodex = { shell: document.querySelector('.codex-shell'), backdrop: document.querySelector('.codex-backdrop'), anims: [] }; window.__smokeAnim = (e) => window.__smokeCodex.anims.push(e.animationName); document.addEventListener('animationstart', window.__smokeAnim, true); })()`);
  await click('[data-action="codex-nav"][data-section="places"]', { wait: 450, label: '图志 · 盐垭六处' });
  const codexNav = await ev(`(() => ({ sameShell: document.querySelector('.codex-shell') === window.__smokeCodex.shell, sameBackdrop: document.querySelector('.codex-backdrop') === window.__smokeCodex.backdrop, anims: window.__smokeCodex.anims.slice(), title: document.querySelector('#modal-title').textContent, active: document.querySelector('.codex-nav-item.active')?.dataset.section, focus: document.activeElement?.dataset?.section || '' }))()`);
  assert(codexNav.sameShell && codexNav.sameBackdrop, '图志切章原地更新（不重建 shell / backdrop）');
  assert(codexNav.anims.length === 0, `图志切章不重播入场动画（animationstart=${codexNav.anims.length}）`);
  assert(codexNav.title.includes('六处灯') && codexNav.active === 'places', '图志章节可切换且 active 状态同步');
  assert(codexNav.focus === 'places', '切章后焦点仍落在当前章节按钮（键盘/读屏不丢位）');
  await ev(`document.removeEventListener('animationstart', window.__smokeAnim, true)`);
  await click('.codex-close', { wait: 450, label: '图志 · 关闭' });
  assert((await modalType()) === 'none', '图志关闭');

  await click('.top-actions [data-action="open-menu"]', { wait: 450, label: '顶栏 · 菜单' });
  await click('.menu-card [data-action="open-howto"]', { wait: 450, label: '菜单 · 玩法说明' });
  assert((await modalType()) === 'howto', '玩法弹层打开');
  await click('.howto-card [data-action="close-modal"]', { wait: 450, label: '玩法 · 知道了' });
  assert((await modalType()) === 'none', '玩法关闭');

  // 这些不是弹层，但一同走真实点击，防止再次出现「只有 JS click 能点」。
  await click('#game-sound-btn', { wait: 600, label: '顶栏 · 声音' });
  assert((await ev(`document.querySelector('#game-sound-btn').getAttribute('aria-pressed')`)) === 'true', '声音按钮可点（aria-pressed=true）');
  await click('#game-sound-btn', { wait: 400, label: '顶栏 · 静音' });
  await click('#theme-btn', { wait: 450, label: '顶栏 · 主题' });
  assert((await ev(`document.documentElement.dataset.theme`)) === 'light', '主题按钮可点（切到晨光）');
  await click('#theme-btn', { wait: 450, label: '顶栏 · 主题还原' });

  await click('[data-action="go-overview"]', { wait: 1200, label: '场景条 · 全景' });
  await sleep(800);
  await click('.map-pin', { wait: 850, label: '全景 · 第一个地标 Pin' });
  assert((await ev(`window.__xirang.activeView`)) !== 'overview', '地标 Pin 可被真实点击');

  assert(errors.length === 0, `0 console/page errors（实际 ${errors.length}）`);
  console.log('\nPASS：真实输入交互全部通过（首页星球拖动、弹层、图志切章）。');
}

let code = 0;
try {
  await main();
} catch (e) {
  code = 1;
  console.error('\nFAIL：' + e.message);
  if (errors.length) console.error('errors:', errors);
} finally {
  try { await send('Browser.close'); } catch { /* ignore */ }
  try { proc?.kill('SIGKILL'); } catch { /* ignore */ }
  await sleep(200);
  try { rmSync(profileDir, { recursive: true, force: true }); } catch { /* ignore */ }
  // 仅保留退出码；让 shell 可见结果。
  process.exit(code);
}
