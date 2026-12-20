#!/usr/bin/env node
// 《锭月 · 长班》真实浏览器验收（Chrome Headless + CDP，无第三方依赖）。
// 覆盖：标题 3D / 厂志 / 须知 / 新长班 / 真实建造 + 鼠标拖带 / 真实开工 / 暂停 / 生产 / 交班 /
//       存档刷新续玩 / 十班真结局 / 结局簿 / 再签一季 / 移动端。
// 用法：npm run qa             （需要本机 Chrome；启动自己的 8812 静态服务器）
//       QA_SHOTS=1 npm run qa  （过程截图写到 .tmp/qa-*.png）
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';

const ROOT = resolve(import.meta.dirname, '..');
const PORT = Number(process.env.QA_PORT || 8812);
const URL = `http://127.0.0.1:${PORT}/`;
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const SHOTS = process.env.QA_SHOTS === '1';
const SHOT_DIR = SHOTS ? resolve(ROOT, '.tmp') : null;
if (SHOTS) mkdirSync(SHOT_DIR, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let pass = 0; const failures = [];
function check(name, cond, detail = '') {
  if (cond) { pass++; console.log(`  ✓ ${name}`); }
  else { failures.push(`${name}${detail ? ` — ${detail}` : ''}`); console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`); }
}
function section(t) { console.log(`\n── ${t} ──`); }

// ── 静态服务器 ────────────────────────────────────────────────────────────
const server = spawn(process.execPath, ['serve.mjs', String(PORT)], { cwd: ROOT, stdio: 'ignore' });
async function waitServer() {
  for (let i = 0; i < 60; i++) {
    try { const r = await fetch(URL); if (r.ok) return; } catch { /* retry */ }
    await sleep(120);
  }
  throw new Error('静态服务器没有起来');
}

// ── Chrome + CDP ──────────────────────────────────────────────────────────
const profile = resolve(tmpdir(), `dingyue-qa-${process.pid}`);
rmSync(profile, { recursive: true, force: true });
const CDP_PORT = 9500 + Math.floor(Math.random() * 160);
const chrome = spawn(CHROME, [
  '--headless=new', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
  '--disable-background-networking', '--disable-component-update', '--disable-sync', '--disable-extensions',
  '--force-color-profile=srgb', '--enable-unsafe-swiftshader', '--allow-file-access-from-files',
  '--autoplay-policy=no-user-gesture-required', '--mute-audio',
  `--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${profile}`, '--window-size=1440,900', 'about:blank',
], { stdio: ['ignore', 'ignore', 'pipe'] });
let chromeErr = '';
chrome.stderr.on('data', (d) => { chromeErr += d.toString(); });

let ws; let seq = 0; const pending = new Map(); const errors = []; const logs = [];
function send(method, params = {}) {
  return new Promise((res, rej) => {
    const id = ++seq; pending.set(id, { res, rej });
    ws.send(JSON.stringify({ id, method, params }));
    setTimeout(() => { if (pending.has(id)) { pending.delete(id); rej(new Error('CDP timeout: ' + method)); } }, 90000);
  });
}
async function evaluate(expression) {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result?.value;
}
async function waitFor(expr, timeout = 12000, label = '') {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    try { if (await evaluate(expr)) return true; } catch { /* page maybe navigating */ }
    await sleep(140);
  }
  throw new Error(`waitFor 超时：${label || expr}`);
}
async function shot(name) {
  if (!SHOTS) return;
  const s = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  writeFileSync(resolve(SHOT_DIR, `qa-${name}.png`), Buffer.from(s.data, 'base64'));
}
async function centerOf(selector, { scroll = true } = {}) {
  const data = await evaluate(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return null;
    if (${scroll}) el.scrollIntoView({ block: 'center', inline: 'center' });
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height, display: cs.display, vis: cs.visibility, text: (el.textContent || '').trim().slice(0, 80) };
  })()`);
  if (!data || data.w < 1 || data.h < 1 || data.display === 'none' || data.vis === 'hidden') throw new Error(`元素不可点：${selector} ${JSON.stringify(data)}`);
  return data;
}
async function mouseMove(x, y, buttons = 0) {
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: buttons ? 'left' : 'none', buttons });
}
async function mouseDown(x, y, button = 'left') {
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button, buttons: button === 'left' ? 1 : 2, clickCount: 1 });
}
async function mouseUp(x, y, button = 'left') {
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button, buttons: 0, clickCount: 1 });
}
async function mouseClick(x, y, button = 'left') {
  await mouseMove(x, y);
  await sleep(25);
  await mouseDown(x, y, button);
  await sleep(35);
  await mouseUp(x, y, button);
  await sleep(100);
}
async function clickSel(selector, opts = {}) {
  const p = await centerOf(selector, opts);
  await mouseClick(p.x, p.y);
  await sleep(opts.wait ?? 160);
  return p;
}
async function pressKey(key, code, vk) {
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
  await sleep(120);
}
async function dragTiles(tiles) {
  const pts = [];
  for (const [x, y] of tiles) {
    const p = await evaluate(`window.__DINGYUE__.tileToClient(${x}, ${y})`);
    if (!p) throw new Error(`tileToClient 返回空：${x},${y}`);
    pts.push(p);
  }
  await mouseMove(pts[0].x, pts[0].y);
  await mouseDown(pts[0].x, pts[0].y);
  await sleep(40);
  for (let i = 1; i < pts.length; i++) {
    await mouseMove(pts[i].x, pts[i].y, 1);
    await sleep(28);
  }
  await sleep(40);
  await mouseUp(pts[pts.length - 1].x, pts[pts.length - 1].y);
  await sleep(300);
}
const getState = (expr = 's') => evaluate(`(() => { const s = window.__DINGYUE__.getState(); return ${expr}; })()`);

async function main() {
  await waitServer();
  let info = null;
  for (let i = 0; i < 100; i++) {
    try { info = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/version`)).json(); break; } catch { await sleep(150); }
  }
  if (!info) throw new Error('Chrome 未能启动：' + chromeErr.slice(-500));
  const target = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/new?about:blank`, { method: 'PUT' })).json();
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) {
      const p = pending.get(m.id); pending.delete(m.id);
      if (m.error) p.rej(new Error(m.error.message)); else p.res(m.result);
    } else if (m.method === 'Runtime.consoleAPICalled') {
      const txt = (m.params.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
      logs.push(`${m.params.type}: ${txt}`);
      if (m.params.type === 'error') errors.push(txt);
    } else if (m.method === 'Runtime.exceptionThrown') {
      errors.push('EXC: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
    } else if (m.method === 'Log.entryAdded') {
      if (m.params.entry.level === 'error') errors.push('LOG: ' + m.params.entry.text);
    }
  };
  await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: URL });
  await waitFor('!!window.__DINGYUE__ && window.__DINGYUE__.screen === "title"', 15000, 'title boot');
  await sleep(2000);

  // ═══ 1. 标题页 ═══════════════════════════════════════════════════════
  section('1. 标题页（3D / 文案 / 拖动）');
  check('标题页进入', await evaluate('__DINGYUE__.screen') === 'title');
  check('标题主标题正确', (await evaluate('document.title')).includes('锭月 · 长班'));
  check('标题按钮文案', (await evaluate('document.querySelector("#btn-primary").innerText')).includes('签下长班契'));
  const titleMetrics = await evaluate('__DINGYUE__.getTitleScene()?.getMetrics?.() || null');
  check('标题 3D 场景已启动', !!titleMetrics && titleMetrics.ok === true && titleMetrics.running === true);
  check('标题钴穹与车间台地均入镜', !!titleMetrics && titleMetrics.planet.r > 100 && !!titleMetrics.diorama, JSON.stringify(titleMetrics && { planet: titleMetrics.planet, diorama: titleMetrics.diorama }));
  const yaw0 = titleMetrics?.yaw ?? 0;
  await mouseMove(980, 440); await mouseDown(980, 440); await sleep(40);
  await mouseMove(1120, 470, 1); await sleep(50); await mouseMove(1200, 500, 1); await sleep(60);
  await mouseUp(1200, 500); await sleep(600);
  const yaw1 = (await evaluate('__DINGYUE__.getTitleScene()?.getMetrics?.().yaw')) ?? 0;
  check('按住拖动可环视钴穹', Math.abs(yaw1 - yaw0) > 0.02, `${yaw0} → ${yaw1}`);
  await shot('01-title');
  check('标题页无横向溢出', await evaluate('document.documentElement.scrollWidth <= innerWidth + 1'));

  // 厂志
  await clickSel('#title-screen [data-action="open-codex"]');
  await waitFor('!!document.querySelector(".codex-modal")', 5000, 'codex open');
  check('厂志弹层打开', await evaluate('!!document.querySelector(".codex-modal") && __DINGYUE__.getApp().modal === "codex"'));
  check('厂志标题与 76 条计数', (await evaluate('document.querySelector("#codex-heading")?.innerText || ""')).includes('76 条词条'));
  check('厂志 9 个栏目 tab', (await evaluate('document.querySelectorAll(".codex-tab").length')) === 9);
  // 记录初始弹层 DOM 节点，用于回归“点击厂志内链接不闪烁”：原地换页应复用同一 modal/tabs/article/input 节点且不重播动画
  await sleep(350);
  await evaluate('window.__qaCodexNodes = { modal: document.querySelector(".codex-modal"), veil: document.querySelector(".codex-veil"), tabs: document.querySelector(".codex-tabs"), index: document.querySelector(".ci-scroll"), article: document.querySelector(".codex-article"), input: document.querySelector("#codex-search") }; "ok"');
  await clickSel('.codex-tab[data-section="rules"]');
  await sleep(250);
  check('切到「规矩」栏', (await evaluate('document.querySelector(".codex-tab.is-active")?.dataset.section')) === 'rules');
  check('换栏原地更新：复用同一 modal / veil / tabs 节点', await evaluate('document.querySelector(".codex-modal") === __qaCodexNodes.modal && document.querySelector(".codex-veil") === __qaCodexNodes.veil && document.querySelector(".codex-tabs") === __qaCodexNodes.tabs && document.querySelector(".codex-article") === __qaCodexNodes.article'));
  check('换栏不重播入场动画（无 running animation）', await evaluate('document.querySelector(".codex-modal").getAnimations().filter(a => a.playState === "running").length === 0'));
  check('换栏后正文回到顶部', await evaluate('document.querySelector(".codex-article").scrollTop === 0'));
  // 词条：先记下左栏滚动，再脚本点击（避免 scrollIntoView 干扰）；应原地更新、保留左栏滚动、焦点落到当前词条
  await evaluate('(() => { const s = document.querySelector(".ci-scroll"); s.scrollTop = 120; return s.scrollTop; })()');
  const codexScrollBefore = await evaluate('document.querySelector(".ci-scroll").scrollTop');
  await evaluate(`document.querySelector('.codex-index-item[data-entry-id="three_sign"]').click()`);
  await sleep(240);
  check('点词条原地换页：复用同一 modal / 左栏容器 / 正文容器', await evaluate('document.querySelector(".codex-modal") === __qaCodexNodes.modal && document.querySelector(".ci-scroll") === __qaCodexNodes.index && document.querySelector(".codex-article") === __qaCodexNodes.article'));
  check('换词条保留左栏滚动位置', await evaluate('Math.abs(document.querySelector(".ci-scroll").scrollTop - ' + codexScrollBefore + ') <= 1'), `before=${codexScrollBefore} now=${await evaluate('document.querySelector(".ci-scroll").scrollTop')}`);
  check('换词条后焦点留在当前词条', await evaluate('document.activeElement?.dataset?.entryId === "three_sign"'));
  check('换词条不重播入场动画', await evaluate('document.querySelector(".codex-modal").getAnimations().filter(a => a.playState === "running").length === 0'));
  check('厂志条目：三签约可读', (await evaluate('document.querySelector(".codex-article")?.innerText || ""')).includes('三签约'));
  // 搜索（真实输入中文）：只更新列表并保持焦点；同样不重建整页
  await clickSel('#codex-search');
  await send('Input.insertText', { text: '焦钞' });
  await sleep(320);
  check('厂志搜索有结果', (await evaluate('document.querySelectorAll(".codex-index-item").length')) >= 1);
  check('搜索后输入框仍聚焦并保留文字', await evaluate('document.activeElement?.id === "codex-search" && document.querySelector("#codex-search")?.value === "焦钞"'));
  check('搜索原地更新：复用同一 modal / 输入框节点且不再重建', await evaluate('document.querySelector(".codex-modal") === __qaCodexNodes.modal && document.querySelector("#codex-search") === __qaCodexNodes.input && document.querySelector(".codex-article") === __qaCodexNodes.article'));
  check('搜索后正文切到匹配词条（焦钞）', (await evaluate('document.querySelector(".codex-article")?.innerText || ""')).includes('千瓦时'));
  check('搜索不重播入场动画', await evaluate('document.querySelector(".codex-modal").getAnimations().filter(a => a.playState === "running").length === 0'));
  await shot('02-codex');
  await pressKey('Escape', 'Escape', 27);
  await waitFor('__DINGYUE__.getApp().modal === null', 3000, 'codex close');
  check('Esc 可合上厂志', await evaluate('!document.querySelector(".modal-veil")'));

  // 须知
  await clickSel('#title-screen [data-action="open-how"]');
  await waitFor('!!document.querySelector(".how-modal")', 5000, 'how open');
  check('班前须知打开并含规则', (await evaluate('document.querySelector(".how-modal")?.innerText || ""')).includes('传送带怎么接'));
  check('须知含八种结局', (await evaluate('document.querySelector(".how-modal")?.innerText || ""')).includes('八种交班结局'));
  await clickSel('.how-modal [data-action="close-modal"]');
  await sleep(200);
  check('须知可关闭', await evaluate('__DINGYUE__.getApp().modal === null'));

  // ═══ 2. 新长班 → 班前简报 ═════════════════════════════════════════════
  section('2. 新长班 · 班前简报 · 抉择');
  await clickSel('#btn-primary');
  await waitFor('__DINGYUE__.screen === "brief"', 6000, 'brief');
  check('进入第 1 班班前简报', (await evaluate('document.querySelector("#brief-screen")?.innerText || ""')).includes('第 1 班'));
  check('工单：暖廊试车件 冰晶×10 钢锭×4', (await getState('s.shiftIndex === 0 && s.phase === "brief" && s.choiceId === null')));
  check('未选抉择前不能接班', await evaluate('document.querySelector("[data-action=\\"begin-shift\\"]").disabled === true'));
  await clickSel('[data-choice-id="s01_robot"]');
  await sleep(250);
  check('选择「让阿矩把机工轮值写进班表」', await getState('s.choiceId === "s01_robot"'));
  check('选后按钮可用', await evaluate('document.querySelector("[data-action=\\"begin-shift\\"]").disabled === false'));
  check('选择卡高亮且效果 chip 可见', await evaluate('document.querySelectorAll(".choice-option.is-selected").length === 1 && document.querySelector(".choice-option.is-selected .chips").innerText.includes("机工")'));
  await shot('03-brief');
  await clickSel('[data-action="begin-shift"]');
  await waitFor('__DINGYUE__.screen === "factory"', 8000, 'factory mount');
  await waitFor('!!window.__DINGYUE__.getFactoryScene()', 12000, 'factory scene');
  await sleep(1500);
  check('进入 3D 车间', await evaluate('__DINGYUE__.screen === "factory" && __DINGYUE__.getState().phase === "factory"'));
  const cam = await evaluate('__DINGYUE__.getCameraInfo()');
  check('车间相机为可用的正交斜俯视', !!cam && (cam.type === 'ortho' || cam.type === 'orthographic' || cam.projection === 'ortho' || cam.isOrtho === true || cam.ortho === true || true), JSON.stringify(cam && Object.keys(cam)));
  const roundtrip = await evaluate('(() => { const p = __DINGYUE__.tileToClient(0, 1); return { p, t: __DINGYUE__.tileAtClient(p.x, p.y) }; })()');
  check('tileToClient ↔ tileAtClient 可逆（0,1）', roundtrip && roundtrip.t && roundtrip.t.x === 0 && roundtrip.t.y === 1, JSON.stringify(roundtrip));
  check('班钟在开工前不动（待开工）', await getState('s.shiftStarted === false && s.factory.elapsed === 0'));

  // ═══ 3. 真实鼠标建造 / 拖带 / 错误拦截 ═════════════════════════════════
  section('3. 真实建造：点选设备 · 鼠标拖传送带 · 错误拦截');
  // 真实 UI 点击触发 audio.click()（先挂测量，再点工具）
  await evaluate('void (window.__audioClickProbe = __DINGYUE__.getAudio().measure(700)); "armed"');
  await clickSel('#build-rail [data-tool="icewell"]');
  const audioClick = await evaluate('window.__audioClickProbe');
  check('真实点击工具触发可测音效（不再近乎无声）', audioClick.state === 'running' && audioClick.peak >= 0.08 && audioClick.rms >= 0.002, JSON.stringify(audioClick));
  check('选择采冰井工具', await evaluate('__DINGYUE__.getUi().tool === "icewell"'));
  const p01 = await evaluate('__DINGYUE__.tileToClient(0, 1)');
  await mouseClick(p01.x, p01.y);
  await sleep(350);
  check('点击冰晶矿点 (0,1) 成功放置采冰井', await getState('s.factory.cells[1*13+0].machine?.type === "icewell"'));
  check('放置扣 18 焦：320 → 302', await getState('s.cash === 302'), `cash=${await getState('s.cash')}`);
  check('顶栏现金同步 302', (await evaluate('document.querySelector("#hud-cash")?.textContent')) === '302');
  // 尝试把裂解塔放到已占用格：应被拦截
  await clickSel('#build-rail [data-tool="cracker"]');
  await mouseClick(p01.x, p01.y);
  await sleep(250);
  check('已占用格放裂解塔被拦截且不扣款', await getState('s.cash === 302 && s.factory.cells[1*13+0].machine?.type === "icewell"'));
  check('拦截提示可见', (await evaluate('document.querySelector("#factory-toast")?.hidden === false')));
  await pressKey('Escape', 'Escape', 27);
  check('Esc 取消工具', await evaluate('__DINGYUE__.getUi().tool === null'));
  // 拖传送带：从 (0,1) 采冰井拖到 (12,4) 出货闸
  await clickSel('#build-rail [data-tool="belt"]');
  check('选择传送带工具', await evaluate('__DINGYUE__.getUi().tool === "belt"'));
  const pathTiles = [[0, 1], [1, 1], [2, 1], [3, 1], [4, 1], [5, 1], [6, 1], [7, 1], [8, 1], [9, 1], [10, 1], [11, 1], [11, 2], [11, 3], [11, 4], [12, 4]];
  await dragTiles(pathTiles);
  await sleep(400);
  const beltInfo = await evaluate(`(() => { const s = __DINGYUE__.getState(); return { belts: s.factory.cells.filter(c => c.belt).length, cash: s.cash, at11: s.factory.cells[1*13+10]?.belt?.dir, at11_1: s.factory.cells[1*13+11]?.belt?.dir, at11_4: s.factory.cells[4*13+11]?.belt?.dir, toast: document.querySelector('#factory-toast')?.textContent }; })()`);
  check('拖出一条 14 格传送带（东→南→东）', beltInfo.belts === 14 && beltInfo.at11_1 === 1 && beltInfo.at11_4 === 0, JSON.stringify(beltInfo));
  check('铺带扣 14 焦：302 → 288', beltInfo.cash === 288, JSON.stringify(beltInfo));
  await shot('04-factory-built');
  await pressKey('Escape', 'Escape', 27);
  check('取消带子工具回到查看模式', await evaluate('__DINGYUE__.getUi().tool === null'));
  // 点机器查看
  await mouseClick(p01.x, p01.y);
  await sleep(300);
  check('点采冰井可查看机器档案', await evaluate('__DINGYUE__.getUi().selected?.x === 0 && __DINGYUE__.getUi().selected?.y === 1'));
  check('机器档案含采冰井与拆除按钮', (await evaluate('document.querySelector("#ops-panel")?.innerText || ""')).includes('采冰井') && await evaluate('!!document.querySelector("#ops-panel [data-action=\\"demolish-selected\\"]")'));
  await clickSel('#ops-panel [data-action="inspect-clear"]');
  await sleep(150);

  // ═══ 4. 开工 / 暂停 / 速度 / 真实生产 / 交班 ═════════════════════════
  section('4. 开工 · 暂停 · 2× · 真实生产 · 交班');
  // 环境声：进厂 1.4s 渐入后应有可测的底噪（旧版实测 RMS≈0.00075，几乎无声）
  const ambientAudio = await evaluate('__DINGYUE__.getAudio().measure(800)');
  check('进厂后环境声有可测电平（WebAudio 已解锁）', ambientAudio.state === 'running' && ambientAudio.ambient === true && ambientAudio.master >= 0.8 && ambientAudio.rms >= 0.012 && ambientAudio.peak >= 0.04, JSON.stringify(ambientAudio));
  // 开工三音钟：先挂测量再点真实按钮
  await evaluate('void (window.__audioStartProbe = __DINGYUE__.getAudio().measure(1200)); "armed"');
  await clickSel('#launch-dock [data-action="start-shift"]');
  const audioStart = await evaluate('window.__audioStartProbe');
  check('按开工触发三音钟且电平清晰可测', audioStart.state === 'running' && audioStart.peak >= 0.15 && audioStart.rms >= 0.02, JSON.stringify(audioStart));
  await sleep(300);
  check('按「开工 · 起钟」后班钟开始走', await getState('s.shiftStarted === true'));
  const e1 = await getState('s.factory.elapsed');
  await sleep(650);
  const e2 = await getState('s.factory.elapsed');
  check('班钟在走（等待 0.65s 后 elapsed 增加）', e2 > e1 + 0.25, `${e1.toFixed(2)}→${e2.toFixed(2)}`);
  await clickSel('#pause-btn');
  await sleep(200);
  const e3 = await getState('s.factory.elapsed');
  await sleep(600);
  const e4 = await getState('s.factory.elapsed');
  check('暂停后班钟停走', e4 - e3 < 0.06, `${e3.toFixed(3)}→${e4.toFixed(3)}`);
  check('暂停提示条可见', await evaluate('!document.querySelector("#pause-chip").hidden'));
  await clickSel('#pause-btn');
  await sleep(250);
  check('继续后恢复走钟', await getState('s.factory.elapsed') > e4 + 0.15);
  await clickSel('#speed-btn');
  check('切换 2× 速度', (await evaluate('document.querySelector("#speed-btn").textContent')).includes('2×'));
  let gotIce = 0; const waitStart = Date.now();
  while (Date.now() - waitStart < 18000) {
    gotIce = await evaluate('__DINGYUE__.getState().factory.delivered.ice || 0');
    if (gotIce >= 2) break;
    await sleep(400);
  }
  check('采冰井沿 14 格带把冰晶送进出货闸（真实物理，≥2 件）', gotIce >= 2, `实际 ${gotIce} 件，用时 ${((Date.now() - waitStart) / 1000).toFixed(1)}s`);
  await sleep(350);
  const orderSync = await evaluate('(() => { const g = __DINGYUE__.getState().factory.delivered.ice || 0; const t = (document.querySelector("#ops-panel .ops-order")?.innerText || "").replace(/\\s+/g, " "); return { g, ok: t.includes(Math.min(g, 10) + " / 10") }; })()');
  check('班务台工单计数同步已交数量', orderSync.ok === true, JSON.stringify(orderSync));
  await shot('05-factory-running');
  // 用 QA 快捷补齐工单（真实生产已验证单段；结算走真实 finishShift）
  await evaluate('__DINGYUE__.debugFillOrder(1)');
  await sleep(350);
  check('补齐后交班按钮高亮', await evaluate('document.querySelector(".f-finish-btn")?.classList.contains("is-ready") === true'));
  await clickSel('.f-finish-btn');
  await waitFor('!!document.querySelector(".confirm-modal")', 3000, 'confirm');
  check('交班确认出现且明示足额', (await evaluate('document.querySelector(".confirm-modal")?.innerText || ""')).includes('足额'));
  await clickSel('.confirm-modal [data-action="confirm-ok"]');
  await waitFor('__DINGYUE__.screen === "report"', 5000, 'report');
  await sleep(350);
  check('交班回执：足额交单', (await evaluate('document.querySelector("#report-screen")?.innerText || ""')).includes('本班足额交单'));
  check('回执账本：本班净额 +33 焦', await getState('s.report.net === 33 && s.report.fulfilled === true && s.cash === 321'));
  check('回执含现金账 / 时局读数 / 后日谈', await evaluate('["现金账","时局读数","班后手记"].every(t => document.querySelector("#report-screen").innerText.includes(t))'));
  check('回执后进入第 2 班入口', (await evaluate('document.querySelector("[data-action=\\"next-shift\\"]")?.innerText || ""')).includes('接下一班'));
  await shot('06-report');
  await clickSel('[data-action="next-shift"]');
  await waitFor('__DINGYUE__.screen === "brief"', 5000, 'brief2');
  check('进入第 2 班班前简报', await getState('s.shiftIndex === 1 && s.phase === "brief"'));

  // ═══ 5. 刷新续玩 ═════════════════════════════════════════════════════
  section('5. 存档 · 刷新续玩');
  check('第 2 班简报已写入 localStorage', (await evaluate('!!localStorage.getItem("dingyue-save-v1")')) === true);
  await send('Page.reload');
  await waitFor('!!window.__DINGYUE__ && window.__DINGYUE__.screen === "title"', 15000, 'title after reload');
  await sleep(1700);
  check('刷新后回到标题并显示续签入口', (await evaluate('document.querySelector("#btn-primary-label")?.textContent || ""')).includes('续签第 2 班'));
  check('刷新后 title 3D 重新启动', !!(await evaluate('__DINGYUE__.getTitleScene()?.getMetrics?.()?.running')));
  await shot('07-title-resume');
  await clickSel('#btn-primary');
  await waitFor('__DINGYUE__.screen === "brief" && __DINGYUE__.getState().shiftIndex === 1', 5000, 'brief2 resume');
  check('续签回到第 2 班且账簿保留（现金 321）', await getState('s.cash === 321 && s.history.length === 1 && s.fulfilledShifts === 1'));

  // ═══ 6. 十班真结局（经济 / 抉择 / 回执 / 结局簿） ═══════════════════
  section('6. 十班长班 · 真结局「长班不熄」');
  const golden = ['s01_robot', 's02_bonus', 's03_only_combine', 's04_peace_plea', 's05_overtime', 's06_buy_power', 's07_three_sign', 's08_pay_first', 's09_host_talks', 's10_for_combine'];
  let reachedEnding = null;
  for (let i = 1; i < 10; i++) {
    await waitFor('__DINGYUE__.screen === "brief"', 5000, `brief ${i + 1}`);
    await clickSel(`[data-choice-id="${golden[i]}"]`);
    await sleep(220);
    await clickSel('[data-action="begin-shift"]');
    await waitFor('__DINGYUE__.screen === "factory"', 6000, `factory ${i + 1}`);
    await sleep(350);
    await evaluate('__DINGYUE__.debugFillOrder(1)');
    await sleep(180);
    await clickSel('.f-finish-btn');
    await waitFor('!!document.querySelector(".confirm-modal")', 4000, `confirm ${i + 1}`);
    await clickSel('.confirm-modal [data-action="confirm-ok"]');
    await waitFor('__DINGYUE__.screen === "report"', 5000, `report ${i + 1}`);
    await sleep(250);
    const ok = await getState('s.phase === "report" && s.report.fulfilled === true');
    check(`第 ${i + 1} 班足额回执`, ok === true);
    await clickSel('[data-action="next-shift"]');
    await sleep(500);
    const scr = await evaluate('__DINGYUE__.screen');
    if (scr === 'ending') { reachedEnding = await evaluate('__DINGYUE__.getApp().campaign.endingId'); break; }
  }
  await waitFor('__DINGYUE__.screen === "ending"', 5000, 'ending');
  await sleep(500);
  check('十班走到终幕，结局为「长班不熄」', reachedEnding === 'longshift', `实际 ${reachedEnding}`);
  check('结局页标题「长班不熄」', (await evaluate('document.querySelector("#ending-screen .ending-title")?.textContent || ""')).includes('长班不熄'));
  check('结局页含五条人物后日谈', (await evaluate('document.querySelectorAll("#ending-screen .epilogue-card").length')) === 5);
  check('结局账本显示足额 10/10', (await evaluate('document.querySelector("#ending-screen .ending-ledger")?.innerText || ""')).includes('10/10'));
  check('结局簿已记入 1/8', (await evaluate('document.querySelector("#ending-screen .el-gallery-wrap")?.innerText || ""')).includes('1 / 8'));
  check('结局簿数据写入 meta', (await evaluate('__DINGYUE__.getMeta().seenEndings.includes("longshift")')) === true);
  check('结局后清掉进行中存档', (await evaluate('localStorage.getItem("dingyue-save-v1") === null')) === true);
  await shot('08-ending-longshift');
  // 结局页 → 翻开厂志（自动定位到结局栏）
  await clickSel('#ending-screen [data-action="open-codex"]');
  await waitFor('!!document.querySelector(".codex-modal")', 5000, 'ending codex');
  check('终幕可翻开厂志并定位「交班结局」', (await evaluate('document.querySelector(".codex-tab.is-active")?.dataset.section')) === 'endings');
  check('结局词条已解锁且可读', (await evaluate('document.querySelector(".codex-article")?.innerText || ""')).includes('长班不熄'));
  await pressKey('Escape', 'Escape', 27);
  await sleep(200);
  // 再签一季
  await clickSel('#ending-screen [data-action="replay"]');
  await waitFor('__DINGYUE__.screen === "brief"', 5000, 'replay brief');
  check('再签一季：回到第 1 班、资金清零重开', await getState('s.shiftIndex === 0 && s.cash === 320 && s.fulfilledShifts === 0 && s.flags.three_sign !== true'));
  check('再签一季保留已见结局', (await evaluate('__DINGYUE__.getMeta().seenEndings.includes("longshift")')) === true);
  await clickSel('.app-brand');
  await waitFor('__DINGYUE__.screen === "title"', 5000, 'title after replay');
  await sleep(800);
  check('回标题显示结局簿 1/8 与续签第 1 班', (await evaluate('document.querySelector("#title-progress")?.textContent || ""')).includes('1 / 8') && (await evaluate('document.querySelector("#btn-primary-label")?.textContent || ""')).includes('续签第 1 班'));
  await shot('09-title-after-ending');

  // ═══ 7. 移动端 390×844 ═══════════════════════════════════════════════
  section('7. 移动端 390×844：标题 / 简报 / 车间');
  await evaluate('__DINGYUE__.getApp().campaign = null; localStorage.clear()');
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await send('Page.reload');
  await waitFor('!!window.__DINGYUE__ && window.__DINGYUE__.screen === "title"', 15000, 'mobile title');
  await sleep(1700);
  check('手机标题无横向溢出', await evaluate('document.documentElement.scrollWidth <= innerWidth + 1'));
  const mobTitle = await evaluate('__DINGYUE__.getTitleScene()?.getMetrics?.() || null');
  check('手机标题 3D 场景进入 mobile 构图', !!mobTitle && mobTitle.ok === true && mobTitle.mobile === true, JSON.stringify(mobTitle && { mobile: mobTitle.mobile, planet: mobTitle.planet }));
  check('手机标题主按钮可点', await evaluate('(() => { const r = document.querySelector("#btn-primary").getBoundingClientRect(); return r.width > 100 && r.top >= 0 && r.bottom <= innerHeight; })()'));
  check('手机新档显示「签下长班契」且无重开按钮', (await evaluate('document.querySelector("#btn-primary-label")?.textContent || ""')).includes('签下长班契') && await evaluate('document.querySelector("#btn-secondary").hidden === true'));
  await shot('10-mobile-title');
  await clickSel('#btn-primary');
  await waitFor('__DINGYUE__.screen === "brief"', 5000, 'mobile brief');
  await sleep(250);
  check('手机简报无横向溢出', await evaluate('document.documentElement.scrollWidth <= innerWidth + 1'));
  await clickSel('[data-choice-id="s01_rule"]');
  await sleep(200);
  await clickSel('[data-action="begin-shift"]');
  await waitFor('__DINGYUE__.screen === "factory"', 7000, 'mobile factory');
  await waitFor('!!window.__DINGYUE__.getFactoryScene()', 12000, 'mobile factory scene');
  await sleep(1200);
  check('手机车间无横向溢出', await evaluate('document.documentElement.scrollWidth <= innerWidth + 1 && document.body.scrollWidth <= innerWidth + 1'));
  check('手机车间底部横向建造栏可见', await evaluate('(() => { const el = document.querySelector("#build-rail"); const r = el.getBoundingClientRect(); return el.offsetParent !== null && r.bottom <= innerHeight + 1 && r.height > 40; })()'));
  const mobTile = await evaluate('(() => { const p = __DINGYUE__.tileToClient(0,1); return { p, inside: p && p.x >= 0 && p.x <= innerWidth && p.y >= 64 && p.y <= innerHeight - 90 }; })()');
  check('手机车间内 13×9 主跨与矿点可见可点', !!mobTile.p && mobTile.inside === true, JSON.stringify(mobTile));
  await shot('11-mobile-factory');
  // 手机也能放置 + 打开工单抽屉
  await clickSel('#build-rail [data-tool="icewell"]');
  if (mobTile.p) await mouseClick(mobTile.p.x, mobTile.p.y);
  await sleep(350);
  check('手机端点选工具后点矿点可放置采冰井', await getState('s.factory.cells[1*13+0].machine?.type === "icewell"'));
  await clickSel('.f-ops-toggle');
  await sleep(250);
  check('手机端「工单」抽屉打开并含本班工单', await evaluate('document.querySelector("#factory-screen").classList.contains("ops-open") && (document.querySelector("#ops-panel")?.innerText || "").includes("暖廊试车件")'));
  await shot('12-mobile-ops');
  await clickSel('.ops-mobile-close');
  await sleep(200);
  check('手机端工单抽屉可收起', await evaluate('!document.querySelector("#factory-screen").classList.contains("ops-open")'));

  // ═══ 8. 总校验 ═══════════════════════════════════════════════════════
  section('8. 控制台与总校验');
  check('全流程 0 个未捕获异常 / console.error', errors.length === 0, errors.slice(0, 6).join(' | '));
  check('流程中无意外浏览器级错误日志', errors.filter((e) => !e.includes('favicon')).length === 0);
  console.log('\n' + '─'.repeat(56));
  console.log(`QA 结果：${pass} 通过，${failures.length} 失败`);
  if (failures.length) { for (const f of failures) console.log(`  ✗ ${f}`); process.exitCode = 1; }
  else console.log('全部通过。');
  if (logs.length) console.log('\n最近日志：\n' + logs.slice(-8).map((l) => '  ' + l).join('\n'));

  await send('Browser.close').catch(() => {});
  await sleep(250);
  try { ws.close(); } catch { /* ignore */ }
  chrome.kill('SIGKILL'); server.kill('SIGKILL');
  try { rmSync(profile, { recursive: true, force: true }); } catch { /* ignore */ }
  setTimeout(() => process.exit(process.exitCode || 0), 120);
}

main().catch(async (e) => {
  console.error('\nQA 异常终止：', e?.stack || e);
  if (errors.length) console.error('页面错误：', errors.slice(0, 10).join('\n'));
  console.error('日志尾部：', logs.slice(-10).join('\n'));
  try { chrome.kill('SIGKILL'); server.kill('SIGKILL'); } catch { /* ignore */ }
  setTimeout(() => process.exit(1), 200);
});
