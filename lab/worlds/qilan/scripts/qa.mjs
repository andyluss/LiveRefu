#!/usr/bin/env node
// 《栖澜 · 万卷潮》真实浏览器 QA：无头 Chrome + CDP，按真实点击/键盘走完主流程，并产出最终截图。
// 运行：node scripts/qa.mjs  （自起静态服务器；不依赖 npm 包）
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, rmSync, existsSync, readFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { tmpdir } from 'node:os';

const ROOT = resolve(import.meta.dirname, '..');
const OUT = resolve(ROOT, 'screenshots');
const SHOT_W = 1440, SHOT_H = 900;
const MOBILE_W = 390, MOBILE_H = 844;
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const QA_PORT = Number(process.env.QILAN_QA_PORT || 8846);
const cdpPort = 9800 + Math.floor(Math.random() * 90);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = resolve(tmpdir(), `qilan-qa-${process.pid}`);
mkdirSync(OUT, { recursive: true }); rmSync(profile, { recursive: true, force: true });

const checks = []; let failed = 0;
function check(name, cond, detail = '') {
  const good = !!cond; checks.push({ name, ok: good, detail });
  if (!good) failed++;
  console.log(`  ${good ? '✓' : '✗'} ${name}${detail && !good ? ` — ${detail}` : ''}`);
}
const results = [];
const consoleErrors = []; const consoleWarns = [];
let server = null, chrome = null, ws = null, seq = 0; const pending = new Map();
function send(method, params = {}) {
  return new Promise((res, rej) => {
    const id = ++seq; pending.set(id, { res, rej });
    ws.send(JSON.stringify({ id, method, params }));
    setTimeout(() => { if (pending.has(id)) { pending.delete(id); rej(new Error('CDP timeout: ' + method)); } }, 60000);
  });
}
async function ev(expression) {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result?.value;
}
async function q(expression) { return JSON.parse(await ev(`JSON.stringify(${expression})`)); }
async function waitFor(expression, timeout = 15000, label = '') {
  const t = Date.now();
  while (Date.now() - t < timeout) {
    try { if (await ev(expression)) return true; } catch { /* page navigating */ }
    await sleep(120);
  }
  throw new Error('waitFor 超时: ' + (label || expression));
}
async function shot(name) {
  const s = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  const p = join(OUT, name); writeFileSync(p, Buffer.from(s.data, 'base64'));
  results.push({ screenshot: name }); console.log(`  · 截图 ${name}`);
}
async function centerOf(sel) {
  return q(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return null; el.scrollIntoView({ block: 'center', inline: 'center' }); const r = el.getBoundingClientRect(); const x = r.left + r.width / 2, y = r.top + r.height / 2; const at = document.elementFromPoint(x, y); return { x, y, w: r.width, h: r.height, hit: !!at && (at === el || el.contains(at) || at.contains(el)), at: at ? at.tagName + '#' + at.id + '.' + String(at.className || '') : null, text: (el.textContent || '').trim().slice(0, 36) }; })()`);
}
async function clickSel(sel, { wait = 280, scroll = true, optional = false } = {}) {
  let p = await centerOf(sel);
  if ((!p || p.w < 1 || p.h < 1) && scroll) { await ev(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (el) el.scrollIntoView({ block: 'center' }); })()`); await sleep(120); p = await centerOf(sel); }
  if (!p || p.w < 1 || p.h < 1) { if (optional) return false; throw new Error('找不到可点击元素: ' + sel); }
  if (!p.hit) console.log(`  ! 点击命中提示 ${sel} → ${p.at}`);
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.x, y: p.y });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: p.x, y: p.y, button: 'left', buttons: 1, clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p.x, y: p.y, button: 'left', buttons: 0, clickCount: 1 });
  await sleep(wait); return true;
}
async function key(k, code, vk = 0) {
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
  await sleep(200);
}
async function holdKey(code, keyName, ms) {
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: keyName, code, windowsVirtualKeyCode: keyName.toUpperCase().charCodeAt(0), nativeVirtualKeyCode: keyName.toUpperCase().charCodeAt(0) });
  await sleep(ms);
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: keyName, code, windowsVirtualKeyCode: keyName.toUpperCase().charCodeAt(0), nativeVirtualKeyCode: keyName.toUpperCase().charCodeAt(0) });
  await sleep(200);
}
async function drag(x1, y1, x2, y2, steps = 8) {
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x1, y: y1 });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: x1, y: y1, button: 'left', buttons: 1, clickCount: 1 });
  for (let i = 1; i <= steps; i++) { await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x1 + ((x2 - x1) * i) / steps, y: y1 + ((y2 - y1) * i) / steps, button: 'left', buttons: 1 }); await sleep(25); }
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x2, y: y2, button: 'left', buttons: 0, clickCount: 1 });
  await sleep(300);
}
const scrollInto = async (sel) => { await ev(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (el) el.scrollIntoView({ block: 'center' }); })()`); await sleep(200); };
const escape = async () => { await key('Escape', 'Escape', 27); await sleep(250); };
const openGame = async () => {
  await waitFor('window.__QILAN__ && window.__QILAN__.screen === "title"', 20000, 'title screen');
  await waitFor('document.querySelector("#boot-veil").hidden', 6000, 'boot veil hidden');
  await waitFor('window.__QILAN__.titleInfo && window.__QILAN__.titleInfo.ok && window.__QILAN__.titleInfo.frames > 8', 12000, 'title scene frames');
};
const loadReady = async () => { await waitFor('window.__QILAN__', 20000); await waitFor('window.__QILAN__.screen === "title"', 20000); await waitFor('document.querySelector("#boot-veil").hidden', 6000); };

async function main() {
  // 1) 静态服务器
  server = spawn(process.execPath, ['serve.mjs', String(QA_PORT)], { cwd: ROOT, stdio: 'ignore' });
  for (let i = 0; i < 80; i++) { try { const r = await fetch(`http://127.0.0.1:${QA_PORT}/?ui=buttons`); if (r.ok) break; } catch { /* retry */ } await sleep(120); }
  // 2) Chrome
  chrome = spawn(CHROME, ['--headless=new', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--disable-component-update', '--disable-sync', '--disable-extensions', '--force-color-profile=srgb', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--mute-audio', `--remote-debugging-port=${cdpPort}`, `--user-data-dir=${profile}`, `--window-size=${SHOT_W},${SHOT_H}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  let errbuf = ''; chrome.stderr.on('data', (d) => { errbuf += d.toString(); });
  let info = null;
  for (let i = 0; i < 120; i++) { try { info = await (await fetch(`http://127.0.0.1:${cdpPort}/json/version`)).json(); break; } catch { await sleep(150); } }
  if (!info) throw new Error('Chrome 未启动: ' + errbuf.slice(-500));
  const target = await (await fetch(`http://127.0.0.1:${cdpPort}/json/new?about:blank`, { method: 'PUT' })).json();
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); }
    else if (m.method === 'Runtime.consoleAPICalled') {
      const txt = (m.params.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
      if (m.params.type === 'error') consoleErrors.push(txt);
      else if (m.params.type === 'warning') consoleWarns.push(txt);
    } else if (m.method === 'Runtime.exceptionThrown') { consoleErrors.push('EXC: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text)); }
    else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') consoleErrors.push('LOG: ' + m.params.entry.text);
  };
  await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: SHOT_W, height: SHOT_H, deviceScaleFactor: 1, mobile: false });

  // ── A. 标题页 ───────────────────────────────────────────────────────────────
  console.log('\nA. 标题页 / 图志 / 馆运簿 / 须知');
  await send('Page.navigate', { url: `http://127.0.0.1:${QA_PORT}/?ui=buttons` });
  await openGame(); await sleep(700);
  check('标题页进入 title 屏', (await q('window.__QILAN__.screen')) === 'title');
  check('标题 3D 已出帧且未失败', (await q('window.__QILAN__.titleInfo?.ok && window.__QILAN__.titleInfo.frames > 20')));
  check('标题无横向溢出', (await q('document.documentElement.scrollWidth <= innerWidth + 1')));
  check('标题主按钮/导航/须知存在', (await q('!!document.querySelector("#btn-primary") && document.querySelectorAll("#title-screen .nav-btn").length >= 4')));
  check('标题数字：12 潮 / 7 窗 / 3 学徒 / 8 馆运', (await q('document.querySelectorAll(".title-facts strong").length === 4 && [...document.querySelectorAll(".title-facts strong")].map(e=>e.textContent).join(",") === "12,7,3,8"')));
  await shot('01-title.png');
  const ti0 = await q('window.__QILAN__.titleInfo');
  await drag(980, 430, 1130, 455);
  const ti1 = await q('window.__QILAN__.titleInfo');
  const dSpin = ti1.spinAngle - ti0.spinAngle;
  check('向右拖星球 → 星球向右自转（地表跟手）', dSpin > 0.25, `spin ${ti0.spinAngle} → ${ti1.spinAngle}`);
  check('云层基本跟随星球（相对漂移很小）', Math.abs(ti1.cloudDrift - ti0.cloudDrift) < 0.02, `cloudDrift ${ti0.cloudDrift} → ${ti1.cloudDrift}; spinΔ ${dSpin.toFixed(2)}`);
  check('拖星球不转整幅画面（viewYaw 仍 ≈0）', Math.abs(ti1.viewYaw) < 0.005, `viewYaw ${ti1.viewYaw}`);
  await sleep(700);
  const ti2 = await q('window.__QILAN__.titleInfo');
  check('松手后带惯性同向继续转', ti2.spinAngle - ti1.spinAngle > 0.01, `spin ${ti1.spinAngle} → ${ti2.spinAngle}`);
  await shot('36-title-spun.png');
  await drag(300, 760, 400, 775);
  const tv = await q('window.__QILAN__.titleInfo');
  check('空白处轻拖仍可环视浮岛（viewYaw 变化）', Math.abs(tv.viewYaw - ti2.viewYaw) > 0.004, `viewYaw ${ti2.viewYaw} → ${tv.viewYaw}`);

  // 标题 → 图志
  await clickSel('.title-nav [data-action="open-codex"]'); await waitFor('window.__QILAN__.modal === "codex"', 6000); await sleep(600);
  check('标题可开《万卷图志》，8 个页签 / 8 章', (await q('document.querySelectorAll(".codex-tab").length === 8 && document.querySelectorAll(".codex-side .side-link").length === 8')));
  await shot('20-codex-title.png');
  await clickSel('[data-codex-chapter="island"]'); await sleep(400);
  check('图志可切章且只换正文', (await q('document.querySelector(".cch-titles h2")?.textContent.includes("七窗") && window.__QILAN__.modal === "codex"')));
  await escape(); await waitFor('window.__QILAN__.modal === null', 3000);
  check('Esc 关闭后焦点归还', (await q('document.activeElement?.dataset?.action === "open-codex"')));
  // 标题 → 馆运簿 / 须知
  await clickSel('.title-nav [data-action="open-endings"]'); await waitFor('window.__QILAN__.modal === "endings"', 5000); await sleep(350);
  check('馆运簿 8 张，初始 0 解锁', (await q('document.querySelectorAll(".gallery-card").length === 8 && document.querySelectorAll(".gallery-card.is-unlocked").length === 0')));
  await shot('21-ending-gallery-empty.png'); await escape(); await waitFor('window.__QILAN__.modal === null', 3000);
  await clickSel('.title-nav [data-action="open-howto"]'); await waitFor('window.__QILAN__.modal === "howto"', 5000); await sleep(350);
  check('入馆须知有关键操作说明', (await q('document.querySelectorAll(".howto-grid section").length >= 4 && document.body.textContent.includes("潮息")')));
  await shot('22-howto.png'); await escape(); await waitFor('window.__QILAN__.modal === null', 3000);

  // ── B. 新局 / 到馆帖 / 浮岛 ─────────────────────────────────────────────────
  console.log('\nB. 新开一季 · 到馆帖 · 浮岛 HUD');
  await clickSel('#btn-primary', { wait: 400 });
  await waitFor('window.__QILAN__.screen === "game" && window.__QILAN__.modal === "intro"', 15000, 'intro modal');
  await sleep(600); await shot('02-intro.png');
  check('到馆帖为非关闭式门（无关闭按钮）', (await q('!document.querySelector(".modal-card [data-action=\\"close-modal\\"]")')));
  check('新局初始资源 36/18/44/180', (await q('["pages","insight","readers","cash"].every(k => [36,18,44,180][["pages","insight","readers","cash"].indexOf(k)] === Math.round(window.__QILAN__.state[k]))')));
  await clickSel('[data-action="intro-done"]', { wait: 300 });
  await waitFor('window.__QILAN__.modal === null && window.__QILAN__.screen === "game"', 12000);
  await waitFor('window.__QILAN__.worldReady && window.__QILAN__.worldInfo.frames > 8', 15000, 'world first frames');
  await sleep(700);
  check('3D 世界未降级，WebGL 在运行', (await q('!window.__QILAN__.worldFailed && window.__QILAN__.worldInfo && !window.__QILAN__.worldInfo.fallback')));
  check('七窗图钉全部可见 & 底栏 7 个地点', (await q('document.querySelectorAll(".world-pin:not([hidden])").length === 7 && document.querySelectorAll(".location-dock .dock-loc").length === 7')));
  check('HUD 显示第 1 潮 · 涨潮', (await q('document.querySelector("#clock-phase").textContent.includes("第 1 日") && document.querySelector("#clock-phase").textContent.includes("晨潮") && document.querySelector("#clock-tide").textContent.includes("涨潮")')));
  check('潮心树四季：第 1 潮 · 回芽候，3D 叶色 stage 0', (await q('document.querySelector("#clock-weather")?.textContent.includes("回芽候") && window.__QILAN__.worldInfo?.pheno === 0')));
  check('初始三股潮眼有一空槽 & 案头便笺不显示分母', (await q('window.__QILAN__.state.slots.filter(Boolean).length === 2 && window.__QILAN__.state.stats.lessonsStarted === 0 && document.querySelector(".ss-guide-cap span")?.textContent === "案头便笺" && !document.querySelector(".ss-guide-cap small")?.textContent.includes("/")')));
  await shot('03-island-day.png');
  const t0 = await q('window.__QILAN__.state.phaseT'); await sleep(500); const t1 = await q('window.__QILAN__.state.phaseT');
  check('正常时潮钟在走', t1 > t0);

  // ── C. 潮心馆 / 槽位 / 走动 / 图志 ──────────────────────────────────────────
  console.log('\nC. 潮心馆：定下第三股潮眼 · 自动寻路 · 键盘走动');
  await clickSel('.dock-loc[data-location="heart"]');
  await waitFor('window.__QILAN__.panel === "heart"', 12000, 'heart panel'); await sleep(700);
  await shot('04-heart-panel.png');
  check('面板打开，潮钟暂歇 & 图钉隐藏', (await q('window.__QILAN__.panel === "heart" && document.querySelector(".pins-layer").classList.contains("is-hidden")')));
  const p0 = await q('window.__QILAN__.state.phaseT'); await sleep(450); const p1 = await q('window.__QILAN__.state.phaseT');
  check('开面板时潮钟不推进', Math.abs(p1 - p0) < 1e-6);
  await clickSel('[data-action="slot-track"][data-slot="2"][data-track="stars"]'); await sleep(250);
  check('选择卷种「星图数理」后，模态按钮启用', (await q('!document.querySelector("[data-action=\\"slot-mode\\"][data-slot=\\"2\\"][data-mode=\\"close\\"]").disabled')));
  await clickSel('[data-action="slot-mode"][data-slot="2"][data-mode="close"]'); await sleep(300);
  check('第三股潮眼 = 星图数理 · 细读', (await q('JSON.stringify(window.__QILAN__.state.slots[2]) === JSON.stringify({track:"stars",mode:"close"})')));
  check('定下三股卷流后，案头便笺换成下一件小事且不催分母', (await q('document.querySelector(".ss-guide-cap span")?.textContent === "案头便笺" && !document.querySelector(".ss-guide")?.textContent.includes("/ 4") && document.querySelector(".ss-guide p")?.textContent.includes("学徒")')));
  await shot('23-heart-filled.png');
  await clickSel('.panel-close'); await waitFor('window.__QILAN__.panel === null', 4000); await sleep(450);
  const t2 = await q('window.__QILAN__.state.phaseT'); await sleep(500); const t3 = await q('window.__QILAN__.state.phaseT');
  check('关面板后潮钟恢复', t3 > t2);
  const av0 = await q('window.__QILAN__.worldInfo.avatar');
  await holdKey('KeyD', 'd', 480); await sleep(250);
  const av1 = await q('window.__QILAN__.worldInfo.avatar');
  check('WASD 可在岛上走动', Math.hypot(av1.x - av0.x, av1.z - av0.z) > 0.3, `${JSON.stringify(av0)} → ${JSON.stringify(av1)}`);
  // 图志
  await clickSel('.hud-actions [data-action="open-codex"]'); await waitFor('window.__QILAN__.modal === "codex"', 6000); await sleep(600);
  await shot('12-codex.png');
  check('游戏内图志不遮死 HUD 操作（有独立关闭）', (await q('!!document.querySelector(".codex-close")')));
  await clickSel('[data-codex-tab="pages"]'); await sleep(500);
  check('图志「补页」：8 页签 / 25 格卷面 / 3 手牌 / 2 墨 / 卷心页', (await q('document.querySelectorAll(".codex-tab").length === 8 && document.querySelectorAll(".ps-cell").length === 25 && document.querySelectorAll(".ps-hand-tile").length === 3 && !!document.querySelector(".ps-cell.is-center") && window.__QILAN__.state.pageScroll?.tide === 1 && window.__QILAN__.state.pageScroll?.ink === 2')));
  await shot('51-page-scroll.png');
  await clickSel('.ps-hand-tile[data-page-hand="0"]'); await sleep(300);
  const psRot0 = await q('document.querySelector(".ps-hand-tile.is-selected")?.dataset.rot');
  await clickSel('[data-page-action="rotate"]'); await sleep(300);
  const psRot1 = await q('document.querySelector(".ps-hand-tile.is-selected")?.dataset.rot');
  check('补页 · 选牌高亮并旋转 90°', psRot0 === '0' && psRot1 === '90' && (await q('document.querySelector("#ps-hint")?.textContent.includes("已选")')));
  await clickSel('.ps-cell.is-open'); await sleep(600);
  const psAfterFirst = await q('window.__QILAN__.state.pageScroll');
  check('补页 · 落页：墨 2→1，互文入录并计分', psAfterFirst.placed === 1 && psAfterFirst.ink === 1 && psAfterFirst.recipeHits >= 1 && psAfterFirst.recipeNames.length >= 1 && psAfterFirst.score > 0 && (await q('document.querySelectorAll(".ps-recipe.is-found").length >= 1 && !!document.querySelector(".ps-log-item.kind-recipe")')));
  await shot('52-page-scroll-placed.png');
  await clickSel('[data-page-action="leave-blank"]'); await sleep(550);
  const psBlank = await q('window.__QILAN__.state.pageScroll');
  check('补页 · 留白：余墨 1 点 → 留白 1 + 余韵 2，本潮不能再落页', psBlank.ink === 0 && psBlank.blanks === 1 && psBlank.blankPoints === 2 && psBlank.score === psAfterFirst.score + 2 && (await q('document.querySelector("[data-page-action=leave-blank]")?.disabled === true')));
  // v1.4 · 主线 A《校书有灵》：8 页签 → 选路 → 开卷 → 出牌 → 定本 → 三选一领牌
  await clickSel('[data-codex-tab="collation"]'); await sleep(500);
  check('图志「校书」：8 页签 / 三条校书路 / 各 8 张起手牌', (await q('document.querySelectorAll(".codex-tab").length === 8 && document.querySelectorAll(".cl-path").length === 3 && document.querySelectorAll(".cl-path .cl-path-btn").length === 3')));
  await shot('53-collation-paths.png');
  await clickSel('[data-collation-path="nature"]'); await sleep(550);
  check('校书 · 选自然志路：牌组 8 张 / 6 卷中第 1 卷可开 / 4 位同席', (await q('window.__QILAN__.state.collation.path === "nature" && window.__QILAN__.state.collation.deck.length === 8 && document.querySelectorAll(".cl-case").length === 6 && document.querySelectorAll(".cl-case.is-locked").length === 5 && document.querySelectorAll("[data-collation-start]").length === 1 && document.querySelectorAll(".cl-comp-btn").length === 4')));
  await clickSel('[data-collation-companion="li"]'); await sleep(200);
  check('校书 · 同席可选阿栎', (await q('!!document.querySelector(".cl-comp-btn.is-on[data-collation-companion=li]")')));
  const insightBeforeCL = await q('window.__QILAN__.state.insight');
  await clickSel('[data-collation-start="case-1"]'); await sleep(600);
  check('校书 · 开卷：第 1 / 4 回合 / 3 灯油 / 5 手牌 / 3 疑点 / 阿栎同席', (await q('window.__QILAN__.state.collation.current?.caseId === "case-1" && window.__QILAN__.state.collation.current?.companionId === "li" && window.__QILAN__.state.collation.current?.turn === 1 && window.__QILAN__.state.collation.current?.oil === 3 && window.__QILAN__.state.collation.current?.hand.length === 5 && window.__QILAN__.state.collation.current?.doubts.length === 3 && document.querySelectorAll(".cl-hand-card").length === 5 && !!document.querySelector(".cl-doubt.is-target")')));
  await shot('54-collation-battle.png');
  const cl0 = await q('window.__QILAN__.state.collation.current');
  await clickSel('.cl-doubt:not(.is-done)'); await sleep(150);
  await clickSel('.cl-hand-card:not([disabled])'); await sleep(450);
  const cl1 = await q('window.__QILAN__.state.collation.current');
  check('校书 · 出牌：打出一张牌，日志与状态随之更新', cl1.playedIds?.length >= 1 && cl1.log[0]?.text !== cl0.log[0]?.text && (cl1.hand.length !== cl0.hand.length || cl1.oil !== cl0.oil || cl1.doubt !== cl0.doubt || JSON.stringify(cl1.doubts.map((d) => [d.proof, d.bonus, d.done])) !== JSON.stringify(cl0.doubts.map((d) => [d.proof, d.bonus, d.done]))));
  let clGuard = 0;
  while (clGuard++ < 40) {
    const st = await q('({ status: window.__QILAN__.state.collation.current?.status, can: !!document.querySelector(".cl-hand-card:not([disabled])"), target: !!document.querySelector(".cl-doubt:not(.is-done)") })');
    if (!st || st.status !== 'playing') break;
    if (st.target) { await clickSel('.cl-doubt:not(.is-done)'); await sleep(120); }
    if (st.can) { await clickSel('.cl-hand-card:not([disabled])'); await sleep(380); }
    else { await clickSel('[data-collation-action="end-turn"]'); await sleep(450); }
  }
  await sleep(350);
  const clEnd = await q('({ cur: window.__QILAN__.state.collation.current, pending: window.__QILAN__.state.collation.pendingReward, insight: window.__QILAN__.state.insight, rewards: document.querySelectorAll(".cl-reward-card").length })');
  check('校书 · 定本结卷：清完 3 / 3 疑点 / 3 张奖励牌三选一 / 烛思 +1', clEnd.cur?.status === 'settled' && clEnd.cur?.result === 'dingben' && clEnd.cur?.doubts?.filter((d) => d.done).length === 3 && clEnd.pending?.result === 'dingben' && clEnd.pending?.choices?.length === 3 && clEnd.rewards === 3 && Math.abs(clEnd.insight - (insightBeforeCL + 1)) < 1e-6);
  await shot('55-collation-result.png');
  await clickSel('.cl-reward-card'); await sleep(500);
  const clDone = await q('({ path: window.__QILAN__.state.collation.path, deck: window.__QILAN__.state.collation.deck.length, current: window.__QILAN__.state.collation.current, pending: window.__QILAN__.state.collation.pendingReward, done: window.__QILAN__.state.collation.completed["case-1"], cases: document.querySelectorAll(".cl-case").length, doneCards: document.querySelectorAll(".cl-case.is-done").length, meta: window.__QILAN__.meta.collations?.length })');
  check('校书 · 三选一领牌 → 牌组 9 张 / 卷一定本入校书录 / 回到卷宗', clDone.path === 'nature' && clDone.deck === 9 && clDone.current === null && clDone.pending === null && clDone.done?.result === 'dingben' && !!clDone.done?.rewardCard && clDone.doneCards === 1 && clDone.cases === 6 && clDone.meta === 1);
  await escape(); await waitFor('window.__QILAN__.modal === null', 3000);

  // ── D. 育才院 / 织卷坊 / 账房 / 缄默库 / 浮根圃 ─────────────────────────────
  console.log('\nD. 五窗：育才院 / 织卷坊 / 青芷账房 / 缄默库 / 浮根圃');
  await clickSel('.dock-loc[data-location="academy"]');
  await waitFor('window.__QILAN__.panel === "academy"', 12000); await sleep(600); await shot('05-academy.png');
  const pagesBeforeLesson = await q('window.__QILAN__.state.pages');
  await clickSel('[data-action="start-lesson"][data-app="tang"][data-method="field"]'); await sleep(450);
  check('阿棠 · 田野开课：−8 活页 + 任务开始', (await q('window.__QILAN__.state.apprentices.tang.task?.methodId === "field" && window.__QILAN__.state.apprentices.tang.task?.totalSec === 90')) && Math.abs(pagesBeforeLesson - 8 - (await q('window.__QILAN__.state.pages'))) < 0.001);
  await escape(); await waitFor('window.__QILAN__.panel === null', 3000);

  await clickSel('.dock-loc[data-location="atelier"]');
  await waitFor('window.__QILAN__.panel === "atelier"', 12000); await sleep(600);
  await scrollInto('[data-action="curate"][data-volume="nature-1"][data-edition="shared"]');
  await clickSel('[data-action="curate"][data-volume="nature-1"][data-edition="shared"]'); await sleep(500);
  check('《潮间带手记》以共读版入藏', (await q('window.__QILAN__.state.curated["nature-1"] === "shared"')));
  await scrollInto('[data-action="curate"][data-volume="nature-1"][data-edition="shared"]');
  await shot('06-atelier.png');
  const mb = await q('({ pages: window.__QILAN__.state.pages, insight: window.__QILAN__.state.insight, morale: window.__QILAN__.state.morale, trust: window.__QILAN__.state.trust, books: window.__QILAN__.state.mending.books })');
  await scrollInto('[data-action="mend-book"]'); await clickSel('[data-action="mend-book"]'); await sleep(500);
  const ma = await q('({ pages: window.__QILAN__.state.pages, insight: window.__QILAN__.state.insight, morale: window.__QILAN__.state.morale, trust: window.__QILAN__.state.trust, books: window.__QILAN__.state.mending.books, mendedBooks: window.__QILAN__.state.mending.mendedBooks })');
  check('旧书修补：−2 活页 · −1 烛思 → +2 馆心 · +1 公信', Math.abs(ma.pages - (mb.pages - 2)) < 1e-6 && Math.abs(ma.insight - (mb.insight - 1)) < 1e-6 && Math.abs(ma.morale - (mb.morale + 2)) < 1e-6 && Math.abs(ma.trust - (mb.trust + 1)) < 1e-6 && ma.books === mb.books - 1 && ma.mendedBooks === 1);
  await escape(); await waitFor('window.__QILAN__.panel === null', 3000);

  await clickSel('.dock-loc[data-location="ledger"]');
  await waitFor('window.__QILAN__.panel === "ledger"', 12000); await sleep(600); await shot('07-ledger.png');
  const cashBefore = await q('window.__QILAN__.state.cash');
  await clickSel('[data-action="crowdfund"]'); await sleep(350);
  check('发起共筹：+55 贝，公信 −1', Math.abs((await q('window.__QILAN__.state.cash')) - cashBefore - 55) < 0.01 && (await q('window.__QILAN__.state.crowdFunds')) === 1);
  await clickSel('[data-action="commission"]'); await sleep(350);
  check('接代工：−6 活页 +16 贝', (await q('window.__QILAN__.state.commissions')) === 1);
  await clickSel('[data-action="set-access"][data-id="free"]'); await sleep(350);
  check('共阅方案可切到免费开放', (await q('window.__QILAN__.state.accessPolicy === "free"')));
  await clickSel('[data-action="set-access"][data-id="gift"]'); await sleep(300);
  await clickSel('[data-action="take-loan"]'); await sleep(350);
  check('借款 +120 贝，记录到期 140', (await q('window.__QILAN__.state.loan?.amount === 120 && window.__QILAN__.state.loan?.dueAmount === 140')));
  await scrollInto('[data-action="repay-loan"]'); await clickSel('[data-action="repay-loan"]'); await sleep(400);
  check('可提前还清借款', (await q('window.__QILAN__.state.loan === null && window.__QILAN__.state.flags.loanRepaid === true')));
  await escape(); await waitFor('window.__QILAN__.panel === null', 3000);

  await clickSel('.dock-loc[data-location="quiet"]');
  await waitFor('window.__QILAN__.panel === "quiet"', 12000); await sleep(600); await shot('08-quiet-vault.png');
  const rob0 = await q('window.__QILAN__.state.robots.yan');
  await scrollInto('[data-action="upgrade-robot"][data-robot="yan"]');
  await clickSel('[data-action="upgrade-robot"][data-robot="yan"]'); await sleep(450);
  check('砚龟限位器 1→2 级', (await q('window.__QILAN__.state.robots.yan')) === rob0 + 1);
  await scrollInto('[data-action="set-robot-policy"][data-id="copilot"]');
  await clickSel('[data-action="set-robot-policy"][data-id="copilot"]'); await sleep(350);
  check('机器人政策可切到「共驾」', (await q('window.__QILAN__.state.robotPolicy === "copilot"')));
  await clickSel('[data-action="set-robot-policy"][data-id="three-seal"]'); await sleep(300);
  await scrollInto('.robot-jar'); await sleep(300);
  check('听贝的问题罐：第 1 潮已听见 1 个问题', (await q('document.querySelectorAll(".robot-jar .jar-q").length === 1 && document.querySelector(".robot-jar")?.textContent.includes("问题罐")')));
  await scrollInto('[data-action="rest-robot"][data-robot="yan"]');
  const morBefore = await q('window.__QILAN__.state.morale');
  await clickSel('[data-action="rest-robot"][data-robot="yan"]'); await sleep(600);
  check('砚龟轮休一潮：+1 馆心，旧日志 yan-1 解锁，robotRest 写入 state', (await q('window.__QILAN__.state.robotRest?.id === "yan" && window.__QILAN__.state.robotRest?.phase === window.__QILAN__.state.phase && window.__QILAN__.state.robotLogs.includes("yan-1") && Math.abs(window.__QILAN__.state.morale - (' + (morBefore + 1) + ')) < 0.01')));
  check('轮休后卡片显示「轮休中」，旧日志可读', (await q('document.querySelector(".robot-card.is-resting")?.textContent.includes("轮休中") && document.querySelector(".robot-card.is-resting .ry-log")?.textContent.includes("第一道划痕")')));
  await escape(); await waitFor('window.__QILAN__.panel === null', 3000);

  await clickSel('.dock-loc[data-location="garden"]');
  await waitFor('window.__QILAN__.panel === "garden"', 12000); await sleep(600); await shot('09-garden.png');
  check('浮根圃有 3 段口述史', (await q('document.querySelectorAll(".oral-card").length === 3')));
  check('浮根圃新增潮间带下滩入口', (await q('!!document.querySelector(".shore-entry [data-action=\\"enter-shore\\"]") && document.querySelector(".shore-entry")?.textContent.includes("听风滩")')));
  await scrollInto('.tp-wrap'); await sleep(350);
  check('浮根圃后园潮池：7 位邻居 / 7 道照料 / 初始 2 位在池边', (await q('!!document.querySelector(".tp-pond") && document.querySelectorAll(".tp-neighbor").length === 7 && document.querySelectorAll(".tp-action").length === 7 && document.querySelectorAll(".tp-swimmer").length === 2 && window.__QILAN__.state.tidePool?.present?.length === 2 && window.__QILAN__.state.tidePool?.care === 2')));
  await shot('56-tide-pool.png');
  await clickSel('[data-pool-action="stone"]'); await sleep(600);
  check('潮池 · 添一块礁石 → 白扣自己来：礁石 2 / 照料 1 / 来过 3 位', (await q('window.__QILAN__.state.tidePool.env.stone === 2 && window.__QILAN__.state.tidePool.care === 1 && window.__QILAN__.state.tidePool.present.includes("barnacle") && window.__QILAN__.state.tidePool.everMet.length === 3 && document.querySelectorAll(".tp-swimmer").length === 3 && document.querySelector(".tp-log-row")?.textContent.includes("白扣")')));
  await clickSel('[data-pool-action="sun"]'); await sleep(600);
  check('潮池 · 让光进来 → 灰弦来、红碗走：遮荫 1 / 照料 0 / 来过 4 位 / 照料键禁用', (await q('window.__QILAN__.state.tidePool.env.shade === 1 && window.__QILAN__.state.tidePool.care === 0 && window.__QILAN__.state.tidePool.present.includes("bird") && !window.__QILAN__.state.tidePool.present.includes("anemone") && window.__QILAN__.state.tidePool.everMet.includes("anemone") && window.__QILAN__.state.tidePool.everMet.length === 4 && [...document.querySelectorAll(".tp-action")].every((b) => b.disabled)')));
  const sb = await q('({ pages: window.__QILAN__.state.pages, insight: window.__QILAN__.state.insight, morale: window.__QILAN__.state.morale, scraps: window.__QILAN__.state.mending.scraps })');
  await scrollInto('[data-action="mend-scrap"]'); await clickSel('[data-action="mend-scrap"]'); await sleep(500);
  const sa = await q('({ pages: window.__QILAN__.state.pages, insight: window.__QILAN__.state.insight, morale: window.__QILAN__.state.morale, scraps: window.__QILAN__.state.mending.scraps, mendedScraps: window.__QILAN__.state.mending.mendedScraps })');
  check('残页回浆：−1 烛思 → +2 活页 · +1 馆心', Math.abs(sa.pages - (sb.pages + 2)) < 1e-6 && Math.abs(sa.insight - (sb.insight - 1)) < 1e-6 && Math.abs(sa.morale - (sb.morale + 1)) < 1e-6 && sa.scraps === sb.scraps - 1 && sa.mendedScraps === 1);
  await escape(); await waitFor('window.__QILAN__.panel === null', 3000);

  // ── E. 游页 / 夜校来信 / 案头 / 总览 / 小柜 ──────────────────────────────────
  console.log('\nE. 游页 · 潮笺选项 · 案头 / 总览 / 小柜 · 声景');
  const pagesBeforePick = await q('window.__QILAN__.state.pages');
  await ev('window.__QILAN__.teleportPoint(3.94, 12.15)'); await sleep(700);
  check('靠近游页出现拾取提示', (await q('window.__QILAN__.nearby?.type === "page"')));
  await key('e', 'KeyE', 69); await sleep(500);
  check('按 E 拾起游页「码头一角」', (await q('window.__QILAN__.state.foundPages.includes("loose-dock") && window.__QILAN__.state.pages > ' + pagesBeforePick)));
  await ev('window.__QILAN__.advance(93)'); await sleep(900);
  await waitFor('window.__QILAN__.modal === "event"', 5000, 'event modal'); await sleep(500);
  check('第 2 潮收到夜校来信（17 选 3）', (await q('document.querySelectorAll(".event-opt").length === 3 && document.body.textContent.includes("夜校的八把椅子")')));
  await shot('11-event-letter.png');
  await clickSel('.event-opt[data-option="eight-chairs"]'); await sleep(700);
  await waitFor('window.__QILAN__.modal === "event-result"', 5000);
  check('选项结算为结果笺，且可关闭', (await q('document.querySelectorAll(".result-chips .chip").length >= 2')));
  await shot('24-event-result.png');
  await clickSel('.event-result-foot [data-action="close-modal"]'); await sleep(600);
  check('选项后事件入账，潮钟恢复', (await q('window.__QILAN__.modal === null && window.__QILAN__.state.seenEvents.includes("night-school")')));
  check('补页随潮换页：第 2 潮 / 墨回 2 / 手牌补到 3 / 留白保留', (await q('window.__QILAN__.state.pageScroll?.tide === 2 && window.__QILAN__.state.pageScroll?.ink === 2 && window.__QILAN__.state.pageScroll?.hand.length === 3 && window.__QILAN__.state.pageScroll?.blanks === 1 && window.__QILAN__.state.pageScroll?.placed === 1')));
  check('潮池随潮换水：第 2 潮 / 照料回 2 / 邻居仍在（白扣、灰弦）', (await q('window.__QILAN__.state.tidePool?.tide === 2 && window.__QILAN__.state.tidePool?.care === 2 && window.__QILAN__.state.tidePool?.present.includes("barnacle") && window.__QILAN__.state.tidePool?.present.includes("bird") && window.__QILAN__.state.tidePool?.everMet.length === 4')));

  await clickSel('#btn-desk'); await waitFor('window.__QILAN__.modal === "desk"', 4000); await sleep(400);
  check('案头显示案头便笺、回声、一页潮报与馆务手记', (await q('document.querySelectorAll(".guide-list li").length >= 4 && document.querySelectorAll(".note-row").length >= 2 && document.querySelectorAll(".tide-report-slip").length >= 1 && document.querySelectorAll(".desk-echo-card").length >= 1 && document.querySelector(".desk-guide")?.textContent.includes("案头便笺")')));
  await shot('25-desk.png');
  const deskHadPageEntry = await q('!!document.querySelector(".desk-page-scroll [data-action=open-codex-pages]")');
  await clickSel('.desk-page-scroll [data-action="open-codex-pages"]'); await waitFor('window.__QILAN__.modal === "codex"', 4000); await sleep(550);
  check('案头补页入口 → 直接打开图志「补页」：第 2 潮 / 墨 2 / 手牌 3', deskHadPageEntry && (await q('document.querySelector("[data-codex-tab=pages]")?.classList.contains("is-active") && !!document.querySelector(".ps-wrap") && window.__QILAN__.state.pageScroll?.tide === 2 && window.__QILAN__.state.pageScroll?.hand.length === 3')));
  await escape(); await waitFor('window.__QILAN__.modal === null', 3000);
  await clickSel('.hud-actions [data-action="open-overview"]'); await waitFor('window.__QILAN__.modal === "overview"', 4000); await sleep(400);
  check('馆势总览 3 条心弦 + 2 栏', (await q('document.querySelectorAll(".ov-pulse").length === 3 && document.querySelectorAll(".ov-card").length >= 4')));
  check('岛脉 · 代谢一页：4 个循环节点 + 真实收支', (await q('document.querySelectorAll(".island-pulse .ip-node").length === 4 && document.querySelector(".island-pulse")?.textContent.includes("青芷账房") && document.querySelector(".island-pulse")?.textContent.includes("活页") && document.querySelector(".island-pulse")?.textContent.includes("支出")')));
  await shot('26-overview.png'); await escape(); await waitFor('window.__QILAN__.modal === null', 3000);
  await clickSel('.hud-actions [data-action="open-menu"]'); await waitFor('window.__QILAN__.modal === "menu"', 4000); await sleep(400);
  check('小柜含轻潮开关、暂停潮钟与回标题/重开', (await q('document.querySelectorAll(".menu-item").length >= 6 && document.querySelectorAll(".menu-grid [data-action=\\"toggle-pause\\"]").length === 1 && !!document.querySelector(".menu-grid [data-action=\\"toggle-light\\"]")')));
  check('小柜有补页与校书入口', (await q('!!document.querySelector(".menu-grid [data-action=open-codex-pages]") && !!document.querySelector(".menu-grid [data-action=open-codex-collation]") && document.querySelectorAll(".menu-item").length >= 7')));
  await shot('27-menu.png'); await escape(); await waitFor('window.__QILAN__.modal === null', 3000);

  // 声景手势开关（headless 允许自动播放）
  const snd0 = await q('window.__QILAN__.soundOn');
  await clickSel('.hud-actions [data-action="toggle-sound"]'); await sleep(900);
  const snd1 = await q('window.__QILAN__.soundOn');
  check('声景可由 HUD 手势开启', snd0 === false ? snd1 === true : true, `state=${JSON.stringify(await q('window.__QILAN__.soundState'))}`);
  if (snd1) { await clickSel('.hud-actions [data-action="toggle-sound"]'); await sleep(700); }
  check('声景可再关闭', (await q('window.__QILAN__.soundOn')) === false);

  // ── F. 留馆 / 望潮夜 / 结局 / 续守 ──────────────────────────────────────────
  console.log('\nF. 留馆 · 望潮夜 · 馆运 · 续守');
  const idleT0 = await q('window.__QILAN__.state.phaseT');
  await clickSel('#idle-btn'); await sleep(1300);
  check('进入留馆：隐藏 HUD 与底栏，显示留馆 HUD', (await q('window.__QILAN__.idle === true && document.body.classList.contains("idle-mode") && !document.querySelector("#idle-hud")?.hidden')));
  const idleT1 = await q('window.__QILAN__.state.phaseT');
  check('留馆时潮钟照常走', idleT1 !== idleT0 || (await q('window.__QILAN__.state.phase')) > 2);
  await shot('13-idle.png');
  await clickSel('#idle-hud [data-action="exit-idle"]'); await sleep(500);
  check('「回到案前」退出留馆', (await q('window.__QILAN__.idle === false')));

  await ev('window.__QILAN__.setPhase(13, 0)'); await sleep(550);
  await ev('window.__QILAN__.teleport("terrace")'); await waitFor('window.__QILAN__.panel === "terrace"', 5000); await sleep(750);
  check('十二潮满后望潮台可主持望潮夜', (await q('!!document.querySelector(".finale-ready") && !document.querySelector("[data-action=\\"hold-finale\\"]").disabled')));
  await shot('10-terrace.png');
  await clickSel('[data-action="hold-finale"]'); await waitFor('window.__QILAN__.modal === "confirm-finale"', 4000); await sleep(350);
  await shot('28-confirm-finale.png');
  await clickSel('[data-action="confirm-finale"]');
  await waitFor('window.__QILAN__.screen === "ending"', 8000, 'ending screen'); await sleep(1300);
  const endState = await q('({ id: window.__QILAN__.state.endingId, ended: window.__QILAN__.state.ended, meta: window.__QILAN__.meta.endings, title: document.querySelector("#ending-title")?.textContent })');
  check('望潮夜落到一个馆运，写入馆运簿', endState.ended && typeof endState.id === 'string' && endState.meta.includes(endState.id));
  check('结局页有标题、账本数字、学徒去向、再来一季按钮', (await q('!!document.querySelector("#ending-title") && document.querySelectorAll(".ending-stats > div").length === 8 && document.querySelectorAll(".fate-card").length >= 3 && !!document.querySelector("#ending-screen [data-action=\\"continue-after-ending\\"]")')));
  check('结局页新增：余下三潮 / 收灯过冬 / 守夜', (await q('document.querySelector("#ending-screen [data-action=\\"continue-after-ending\\"]")?.textContent.includes("余下三潮") && !!document.querySelector("#ending-screen [data-action=\\"close-season\\"]") && !!document.querySelector("#ending-screen [data-action=\\"enter-night-watch\\"]")')));
  const pageMeta = await q('window.__QILAN__.meta.pageScrolls');
  const pageEnd = await q('window.__QILAN__.state.pageScroll');
  const pageCard = await q('({ card: !!document.querySelector(".ending-page-scroll"), text: document.querySelector(".ending-page-scroll")?.textContent || "" })');
  check('望潮夜卷面已结卷并归档：meta.pageScrolls + 结局页卷面卡', pageEnd?.finished === true && Array.isArray(pageMeta) && pageMeta.length === 1 && pageMeta[0].start === (await q('window.__QILAN__.state.startedAt')) && pageMeta[0].board?.length === 25 && pageCard.card && pageCard.text.includes(pageEnd.grade?.name || "一页初生"));
  const colMeta = await q('window.__QILAN__.meta.collations');
  const colEndCard = await q('({ card: !!document.querySelector(".ending-collation"), text: document.querySelector(".ending-collation")?.textContent || "" })');
  check('望潮夜校书录：结局页校书录卡 + meta.collations（自然志 · 卷一《潮生》定本）', Array.isArray(colMeta) && colMeta.length === 1 && colMeta[0].path === 'nature' && colMeta[0].dingben === 1 && colEndCard.card && colEndCard.text.includes('自然志') && colEndCard.text.includes('潮生'));
  const tpMeta = await q('window.__QILAN__.meta.tidePools');
  const tpEnd = await q('window.__QILAN__.state.tidePool');
  const tpCard = await q('({ card: !!document.querySelector(".ending-tidepool"), text: document.querySelector(".ending-tidepool")?.textContent || "" })');
  check('望潮夜潮池卡：入冬 finished / 来过 4 位 / meta.tidePools 归档', tpEnd?.finished === true && tpEnd?.care === 0 && Array.isArray(tpMeta) && tpMeta.length === 1 && tpMeta[0].everMet?.length === 4 && tpCard.card && tpCard.text.includes('4 位') && tpCard.text.includes('灰弦'));
  await shot('14-ending.png');
  await ev(`(() => { const el = document.querySelector("#ending-screen"); el.scrollTop = el.scrollHeight * 0.52; })()`); await sleep(500); await shot('29-ending-mid.png');
  await ev(`(() => { const el = document.querySelector("#ending-screen"); el.scrollTop = el.scrollHeight; })()`); await sleep(500); await shot('30-ending-bottom.png');

  // v1.1：年轮与回声 · 给下一季的信 · 归返笺
  check('结局页新增年轮、给下一季的信、归返笺', (await q('!!document.querySelector(".ending-chronicle") && document.querySelectorAll(".ec-ring-lines li").length >= 1 && !!document.querySelector("#letter-input") && !!document.querySelector("[data-action=\\"open-return-notes\\"]")')));
  await ev(`(() => { const el = document.querySelector('#letter-input'); el.value = '下一季也要记得抬头看天；把没读完的那一页读完。'; el.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  await clickSel('[data-action="save-letter"]'); await sleep(600);
  check('给下一季的信写进年轮，并存在本机 meta.chronicle', (await q('window.__QILAN__.meta.chronicle.length === 1 && window.__QILAN__.meta.chronicle[0].letter.text === "下一季也要记得抬头看天；把没读完的那一页读完。"')));
  await shot('37-ending-yearring.png');
  await clickSel('[data-action="open-return-notes"]'); await waitFor('window.__QILAN__.modal === "return-notes"', 4000); await sleep(400);
  check('归返笺 6 选 3：不打卡、不追踪、可先不带', (await q('document.querySelectorAll(".rn-card").length === 3 && document.body.textContent.includes("不必回来汇报") && !!document.querySelector(".return-notes-sheet [data-action=\\"close-modal\\"]")')));
  await shot('38-return-notes.png');
  await clickSel('.rn-card'); await sleep(600);
  check('选一张归返笺 → 写入 meta.returnNotes 与年轮', (await q('window.__QILAN__.meta.returnNotes.length === 1 && window.__QILAN__.meta.returnNotes[0].text.includes("抬头看一次天") && window.__QILAN__.meta.chronicle[0].returnNote?.text === window.__QILAN__.meta.returnNotes[0].text')));
  await ev(`(() => { const el = document.querySelector('#return-back-input'); el.value = '今天抬头看见一片很淡的云。'; el.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  await clickSel('[data-action="save-return-back"]'); await sleep(600);
  check('归返簿可留一句话（可选、不验证、不排行）', (await q('window.__QILAN__.meta.returnNotes[0].note === "今天抬头看见一片很淡的云。" && window.__QILAN__.meta.chronicle[0].returnNote.note === "今天抬头看见一片很淡的云。"')));
  await scrollInto('.ending-chronicle'); await sleep(400); await shot('39-ending-chronicle.png');
  await clickSel('#ending-screen [data-action="open-endings"]'); await waitFor('window.__QILAN__.modal === "endings"', 4000); await sleep(500);
  check('馆运簿已有 1/8 解锁', (await q('document.querySelectorAll(".gallery-card.is-unlocked").length === 1 && document.querySelectorAll(".gallery-card").length === 8')));
  check('馆运簿出现年轮与回声：1 圈年轮 + 信 + 归返笺', (await q('document.querySelectorAll(".gallery-chronical .gallery-ring").length === 1 && document.querySelector(".gr-letter")?.textContent.includes("下一季也要记得抬头看天") && document.querySelector(".gr-return")?.textContent.includes("很淡的云")')));
  check('馆运簿《往季卷面》：1 卷 + 卷面缩略 + 互文录', (await q('document.querySelectorAll(".gallery-page-item").length === 1 && !!document.querySelector(".gallery-page-item .ps-mini-board") && !!document.querySelector(".gallery-page-item .gpi-grade")')));
  check('馆运簿《往季校书录》：1 季 · 自然志路 · 1 卷定本', (await q('document.querySelectorAll(".gallery-collation-item").length === 1 && document.querySelector(".gallery-collation-item")?.textContent.includes("自然志") && document.querySelector(".gallery-collation-item")?.textContent.includes("卷一")')));
  check('馆运簿《往季潮池》：1 池 · 来过 4 位（小钳 / 白扣 / 红碗 / 灰弦）', (await q('document.querySelectorAll(".gallery-tp-item").length === 1 && document.querySelector(".gallery-tp-item")?.textContent.includes("4 位") && document.querySelector(".gallery-tp-item")?.textContent.includes("小钳")')));
  await shot('31-ending-gallery-after.png'); await scrollInto('.gallery-chronical'); await sleep(400); await clickSel('.gallery-ring summary'); await sleep(450); await shot('48-gallery-chronicle.png'); await escape(); await waitFor('window.__QILAN__.modal === null', 3000);
  await clickSel('#ending-screen [data-action="close-season"]'); await waitFor('window.__QILAN__.modal === "confirm-close-season"', 4000); await sleep(350);
  check('收灯过冬确认：年轮与信会留下，可再想想', (await q('document.querySelector(".close-season-confirm")?.textContent.includes("收灯过冬 · 开新一季") && document.querySelector(".close-season-confirm")?.textContent.includes("年轮")')));
  await escape(); await waitFor('window.__QILAN__.modal === null', 3000);
  await ev(`(() => { const el = document.querySelector("#ending-screen"); el.scrollTop = el.scrollHeight; })()`); await sleep(300);
  await clickSel('#ending-screen [data-action="continue-after-ending"]'); await waitFor('window.__QILAN__.screen === "game" && window.__QILAN__.modal === null', 8000); await sleep(700);
  check('结局后「回到馆中 · 余下三潮」（第 13 潮，afterglow 3）', (await q('window.__QILAN__.state.ended === false && window.__QILAN__.state.phase === 13 && window.__QILAN__.state.afterglow === 3 && window.__QILAN__.screen === "game" && document.querySelector("#clock-sub")?.textContent.includes("余潮 3 / 3")')));
  await shot('32-long-tide.png');

  // ── F2. v1.1 轻潮模式 / 一页潮报 ───────────────────────────────────────────
  console.log('\nF2. 轻潮模式 · 一页潮报');
  check('长潮进入眠根候，3D 叶色 stage 3', (await q('window.__QILAN__.worldInfo?.pheno === 3 && document.querySelector("#clock-weather")?.textContent.includes("眠根候")')));
  await clickSel('#btn-light'); await sleep(3400);
  check('轻潮模式：HUD 资源收起、岛况一行可见、按钮变「看数字」', (await q('window.__QILAN__.lightTide === true && document.body.classList.contains("light-tide") && getComputedStyle(document.querySelector("#hud-resources")).display === "none" && getComputedStyle(document.querySelector("#light-tide-line")).display !== "none" && document.querySelector("#light-tide-text")?.textContent.length > 6 && document.querySelector("#hud-light-label")?.textContent === "看数字"')));
  await shot('40-light-tide.png');
  await clickSel('#btn-desk'); await waitFor('window.__QILAN__.modal === "desk"', 4000); await sleep(500);
  check('案头存有一页潮报（来自真实潮汐差值）', (await q('document.querySelectorAll(".tide-report-slip").length >= 1 && document.querySelector(".tide-report-slip")?.textContent.includes("潮报")')));
  await shot('41-tide-report.png'); await escape(); await waitFor('window.__QILAN__.modal === null', 3000);
  await clickSel('#btn-light'); await sleep(500);
  check('看数字：退出轻潮，HUD 资源回来', (await q('window.__QILAN__.lightTide === false && !document.body.classList.contains("light-tide") && getComputedStyle(document.querySelector("#hud-resources")).display !== "none" && document.querySelector("#hud-light-label")?.textContent === "轻潮"')));

  await clickSel('.hud-actions [data-action="open-menu"]'); await waitFor('window.__QILAN__.modal === "menu"', 4000); await sleep(350);
  await clickSel('.menu-grid [data-action="enter-night-watch"]'); await waitFor('window.__QILAN__.nightWatch === true', 3000); await sleep(700);
  const nwT0 = await q('window.__QILAN__.state.phaseT'); await sleep(800); const nwT1 = await q('window.__QILAN__.state.phaseT');
  check('守夜：不推进潮钟、不产出，只留海、树与灯', (await q('window.__QILAN__.nightWatch === true && !document.querySelector("#night-watch-screen").hidden && !!document.querySelector(".nw-copy") && document.body.classList.contains("night-watch-open")')) && Math.abs(nwT1 - nwT0) < 1e-9);
  await shot('50-night-watch.png');
  await clickSel('[data-action="exit-night-watch"]'); await sleep(600);
  check('守夜可随时退出，回到灯下', (await q('window.__QILAN__.nightWatch === false && document.querySelector("#night-watch-screen").hidden === true')));

  // ── F3. v1.1 潮间带 · 听风滩 · 年轮回声 ─────────────────────────────────────
  console.log('\nF3. 潮间带 · 听风滩（低潮 / 观察 / 照护 / 涨潮退场 / 图志滩上）');
  await ev('window.__QILAN__.setPhase(11, 0.2)'); await sleep(300);
  await ev('window.__QILAN__.openPanel("garden")'); await waitFor('window.__QILAN__.panel === "garden"', 4000); await sleep(500);
  check('高潮时下滩入口关闭，只留一句潮水未退', (await q('document.querySelector("[data-action=\\"enter-shore\\"]")?.disabled === true && document.querySelector(".shore-entry")?.textContent.includes("潮水未退")')));
  await clickSel('.panel-close'); await waitFor('window.__QILAN__.panel === null', 3000);
  await ev('window.__QILAN__.setPhase(12, 0.2)'); await sleep(250);
  await ev('window.__QILAN__.openPanel("garden")'); await waitFor('window.__QILAN__.panel === "garden"', 4000); await sleep(450);
  check('低潮时下滩入口可用', (await q('document.querySelector("[data-action=\\"enter-shore\\"]")?.disabled === false && document.querySelector(".shore-entry")?.textContent.includes("潮水正退")')));
  await clickSel('[data-action="enter-shore"]'); await waitFor('window.__QILAN__.shoreOpen === true', 5000); await sleep(700);
  check('进入潮间带：全屏纸面潮滩、4 位/件（夜潮）可看、无横向溢出', (await q('!!document.querySelector("#shore-screen") && !document.querySelector("#shore-screen").hidden && document.querySelectorAll(".shore-spot").length === 4 && document.documentElement.scrollWidth <= innerWidth + 1')));
  await shot('42-shore.png');
  const insight0 = await q('window.__QILAN__.state.insight');
  await clickSel('[data-action="shore-observe"]'); await sleep(550);
  const insight1 = await q('window.__QILAN__.state.insight');
  check('看一会儿「白扣」：记下 1 页手记，+1 烛思（只此一次；潮钟照走，读数允许微小漂移）', (await q('window.__QILAN__.state.shoreLog.observed.barnacle === 1 && window.__QILAN__.meta.shore.notes.includes("barnacle-1") && document.querySelectorAll(".shore-note").length === 1')) && insight1 - insight0 >= 0.6 && insight1 - insight0 <= 2.0, `insight ${insight0} → ${insight1}`);
  await clickSel('[data-action="shore-observe"]'); await sleep(550);
  const insight2 = await q('window.__QILAN__.state.insight');
  check('再看一会儿：第二页手记，不重复给烛思', (await q('window.__QILAN__.state.shoreLog.observed.barnacle === 2 && window.__QILAN__.meta.shore.notes.includes("barnacle-2") && document.querySelectorAll(".shore-note").length === 2')) && insight2 - insight1 < 0.5, `insight ${insight1} → ${insight2}`);
  await clickSel('[data-action="shore-item"][data-shore="ray"]'); await sleep(500);
  await clickSel('[data-action="shore-observe"]'); await sleep(550);
  check('夜潮的「小页」可观察，并出现轻轻照护的按钮', (await q('window.__QILAN__.state.shoreLog.observed.ray === 1 && !!document.querySelector("[data-action=\\"shore-care\\"]")')));
  await clickSel('[data-action="shore-care"]'); await sleep(550);
  check('照护不记在账上：只留下 cared 与手记回音', (await q('window.__QILAN__.state.shoreLog.cared.ray === true && !!document.querySelector(".shore-care")')));
  await shot('43-shore-observed.png');
  await ev('window.__QILAN__.setPhase(12, 0.985)'); await sleep(2600);
  check('潮水涨起时自动回到岸上（不能赖在滩上）', (await q('window.__QILAN__.shoreOpen === false && document.querySelector("#shore-screen").hidden === true && window.__QILAN__.state.phase >= 13')));
  check('余潮随潮汐递减：涨潮回岸后剩 2 潮', (await q('window.__QILAN__.state.afterglow === 2')));
  if ((await q('window.__QILAN__.modal')) === 'event') { await escape(); await sleep(300); }
  await ev('window.__QILAN__.setPhase(13, 0.15)'); await sleep(300);
  await clickSel('.hud-actions [data-action="open-codex"]'); await waitFor('window.__QILAN__.modal === "codex"', 5000); await sleep(500);
  await clickSel('[data-codex-tab="shore"]'); await sleep(500);
  check('图志「滩上」：3 页手记已开，2 位邻居解锁，其余留白（无完成度分母）', (await q('document.querySelectorAll(".shore-codex-item.is-open").length === 2 && document.querySelectorAll(".shore-codex-item.is-locked").length === 5 && document.querySelector(".shore-codex-head .cv-count b")?.textContent === "3" && !document.querySelector(".shore-codex-head .cv-count")?.textContent.includes("/")')));
  await shot('44-codex-shore.png'); await escape(); await waitFor('window.__QILAN__.modal === null', 3000);

  // ── G. 存档 / 离线归馆 ──────────────────────────────────────────────────────
  console.log('\nG. 刷新续玩 · 离线潮息 · 移动端');
  await send('Page.reload'); await loadReady(); await sleep(500);
  check('刷新后回标题，主按钮变成「续守上一潮」', (await q('document.querySelector("#btn-primary-label")?.textContent === "续守上一潮"')));
  await clickSel('#btn-primary'); await waitFor('window.__QILAN__.screen === "game"', 12000); await sleep(900);
  if ((await q('window.__QILAN__.modal')) === 'return') { await clickSel('.return-foot [data-action="close-modal"]'); await sleep(400); }
  check('读档恢复第三股潮眼与入藏卷', (await q('window.__QILAN__.state.slots[2]?.track === "stars" && window.__QILAN__.state.curated["nature-1"] === "shared"')));
  check('读档恢复校书进度：自然志路 / 卷一《潮生》定本 / 牌组 9 张', (await q('window.__QILAN__.state.collation?.path === "nature" && window.__QILAN__.state.collation?.completed?.["case-1"]?.result === "dingben" && window.__QILAN__.state.collation?.deck?.length === 9')));
  check('读档恢复潮池：礁石 2 / 遮荫 1 / 来过 4 位 / 第 2 潮', (await q('window.__QILAN__.state.tidePool?.env?.stone === 2 && window.__QILAN__.state.tidePool?.env?.shade === 1 && window.__QILAN__.state.tidePool?.everMet?.length === 4 && window.__QILAN__.state.tidePool?.tide === 2')));
  // 离线：在下一份文档加载前把 lastSeen 调到 1 小时前（最接近真实的离线场景）
  const { identifier: preId } = await send('Page.addScriptToEvaluateOnNewDocument', { source: `try { const k = 'qilan-page-tide-save-v1'; const s = JSON.parse(localStorage.getItem(k)); if (s) { s.lastSeen = Date.now() - 3600 * 1000; localStorage.setItem(k, JSON.stringify(s)); } } catch (e) {}` });
  await send('Page.reload'); await loadReady(); await sleep(500);
  await clickSel('#btn-primary'); await waitFor('window.__QILAN__.modal === "return"', 12000, 'return modal'); await sleep(500);
  await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: preId }).catch(() => {});
  check('离线 1 小时收到《归馆笺》，潮钟停在原潮', (await q('window.__QILAN__.state.phase === 13 && document.body.textContent.includes("你不在的时候，潮水没有走远")')));
  check('潮息只给活页/烛思/阅众，且封顶 8 潮等量×0.6', (await q('!!document.querySelector(".return-gains") && document.body.textContent.includes("攒满八潮等量")')));
  await shot('19-return.png');
  await clickSel('.return-foot [data-action="close-modal"]'); await sleep(500);

  // 移动端
  await send('Emulation.setDeviceMetricsOverride', { width: MOBILE_W, height: MOBILE_H, deviceScaleFactor: 2, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
  await send('Page.reload'); await loadReady(); await sleep(900);
  check('移动端标题无横向溢出', (await q('innerWidth === 390 && document.documentElement.scrollWidth <= 391')));
  await shot('15-mobile-title.png');
  await clickSel('#btn-primary'); await waitFor('window.__QILAN__.screen === "game"', 12000); await sleep(1600);
  if ((await q('window.__QILAN__.modal')) === 'return') { await clickSel('.return-foot [data-action="close-modal"]'); await sleep(400); }
  await sleep(1000);
  check('移动端游戏无横向溢出；HUD 资源含文字标签', (await q('document.documentElement.scrollWidth <= 391 && document.querySelectorAll(".res-pill .res-text small").length === 4 && getComputedStyle(document.querySelector(".res-text small")).display !== "none"')));
  check('移动端底栏 7 窗仍可点，图钉隐藏', (await q('document.querySelectorAll(".dock-loc").length === 7 && getComputedStyle(document.querySelector(".pins-layer")).display === "none"')));
  await shot('16-mobile-game.png');
  await ev('window.__QILAN__.setPhase(12, 0.2)'); await sleep(250);
  await ev('window.__QILAN__.openPanel("garden")'); await waitFor('window.__QILAN__.panel === "garden"', 5000); await sleep(500);
  await clickSel('[data-action="enter-shore"]'); await waitFor('window.__QILAN__.shoreOpen === true', 5000); await sleep(700);
  check('移动端潮间带无横向溢出、卡片可读（夜潮 4 项）', (await q('window.__QILAN__.shoreOpen === true && document.documentElement.scrollWidth <= 391 && document.querySelectorAll(".shore-spot").length === 4 && !!document.querySelector(".shore-card")')));
  await shot('45-mobile-shore.png');
  await clickSel('[data-action="shore-back"]'); await sleep(500);
  await ev('window.__QILAN__.setPhase(13, 0.2)'); await sleep(350);
  await clickSel('.dock-loc[data-location="heart"]'); await waitFor('window.__QILAN__.panel === "heart"', 12000); await sleep(800);
  check('移动端面板为底部抽屉且不溢出', (await q('document.documentElement.scrollWidth <= 391 && document.querySelector(".side-panel").getBoundingClientRect().width > 360')));
  await shot('17-mobile-panel.png'); await clickSel('.panel-close'); await sleep(300);
  await clickSel('.hud-actions [data-action="open-codex"]'); await waitFor('window.__QILAN__.modal === "codex"', 5000); await sleep(700);
  check('移动端图志可开，横向页签可见（8 个）', (await q('document.querySelectorAll(".codex-tab").length === 8 && document.documentElement.scrollWidth <= 391')));
  await shot('18-mobile-codex.png'); await escape(); await waitFor('window.__QILAN__.modal === null', 3000);
  await clickSel('.hud-actions [data-action="open-menu"]'); await waitFor('window.__QILAN__.modal === "menu"', 4000); await sleep(400);
  check('移动端小柜无溢出', (await q('document.documentElement.scrollWidth <= 391')));
  await shot('33-mobile-menu.png'); await escape(); await sleep(300);

  // ── G2. 跨季：上一季的信 · 旧物回声 · 永久的潮间手记 ─────────────────────────
  console.log('\nG2. 跨季年轮：上一季的信 · 旧物回声 · 永久的潮间手记');
  await send('Emulation.setDeviceMetricsOverride', { width: SHOT_W, height: SHOT_H, deviceScaleFactor: 1, mobile: false });
  await send('Emulation.setTouchEmulationEnabled', { enabled: false });
  await sleep(700);
  await clickSel('.hud-actions [data-action="open-menu"]'); await waitFor('window.__QILAN__.modal === "menu"', 5000); await sleep(350);
  await clickSel('.menu-danger [data-action="new-game"]'); await waitFor('window.__QILAN__.modal === "confirm-new"', 5000); await sleep(350);
  await clickSel('[data-action="confirm-new"]');
  await waitFor('window.__QILAN__.modal === "old-letter"', 12000, 'old letter'); await sleep(600);
  check('新一季开头：上一季的信被带到了案头', (await q('document.body.textContent.includes("下一季也要记得抬头看天") && document.body.textContent.includes("上一季的信")')));
  check('新一季补页重新铺开：3 手牌 / 2 墨 / 0 落页 / 未结卷', (await q('!!window.__QILAN__.state.pageScroll && !window.__QILAN__.state.pageScroll.finished && window.__QILAN__.state.pageScroll.placed === 0 && window.__QILAN__.state.pageScroll.ink === 2 && window.__QILAN__.state.pageScroll.hand.length === 3 && window.__QILAN__.meta.pageScrolls.length === 1')));
  check('新一季校书重新开始：未选路 / 空牌组 / 无进行中卷；往季校书录保留 1 季', (await q('window.__QILAN__.state.collation.path === null && window.__QILAN__.state.collation.deck.length === 0 && window.__QILAN__.state.collation.current === null && window.__QILAN__.meta.collations?.length === 1')));
  check('新一季潮池重新积水：初始环境 / 2 位邻居 / 照料 2 / 往季潮池保留 1 池', (await q('window.__QILAN__.state.tidePool?.env?.stone === 1 && window.__QILAN__.state.tidePool?.present?.length === 2 && window.__QILAN__.state.tidePool?.care === 2 && window.__QILAN__.state.tidePool?.everMet?.length === 2 && window.__QILAN__.meta.tidePools?.length === 1')));
  await shot('46-old-letter.png');
  await clickSel('.modal-card [data-action="close-modal"]'); await sleep(600);
  await waitFor('window.__QILAN__.modal === null', 4000);
  check('新一季的旧物回声来自上一季结局/旗标，新一季潮报归零', (await q('window.__QILAN__.state.oldEchoes.length >= 1 && window.__QILAN__.state.tideReports.length === 0 && window.__QILAN__.state.phase === 1')));
  await clickSel('#btn-desk'); await waitFor('window.__QILAN__.modal === "desk"', 5000); await sleep(500);
  check('案头回声：上一季的信 + 旧物回声', (await q('!!document.querySelector(".desk-echo-card.is-letter") && !!document.querySelector(".desk-echo-card.is-old") && document.querySelector(".desk-echo-card.is-letter")?.textContent.includes("下一季也要记得抬头看天")')));
  check('新一季案头「岛历 · 四候」：四候齐全，此刻回芽候', (await q('document.querySelectorAll(".desk-phenology .pheno-cell").length === 4 && document.querySelector(".desk-phenology .pheno-cell.is-now b")?.textContent === "回芽候"')));
  await shot('47-new-season-echoes.png');
  await clickSel('.desk-phenology [data-action="listen-tree"]'); await waitFor('window.__QILAN__.modal === "tree-whisper"', 4000); await sleep(500);
  check('听树：树语来自回芽候，只说不评分的句子', (await q('document.body.textContent.includes("回芽候") && document.querySelectorAll(".tw-lines p").length === 2 && document.querySelector(".tw-note")?.textContent.includes("树不评判")')));
  await shot('49-tree-whisper.png'); await escape(); await waitFor('window.__QILAN__.modal === null', 3000);
  check('跨季保留：潮间带手记 3 页 + 年轮 1 圈', (await q('Array.isArray(window.__QILAN__.meta.shore.notes) && window.__QILAN__.meta.shore.notes.length >= 3 && window.__QILAN__.meta.chronicle.length === 1')));
  await clickSel('.hud-actions [data-action="open-codex"]'); await waitFor('window.__QILAN__.modal === "codex"', 5000); await sleep(500);
  await clickSel('[data-codex-tab="shore"]'); await sleep(450);
  check('新一季图志仍保留上一季的潮间带手记', (await q('document.querySelectorAll(".shore-codex-item.is-open").length === 2 && document.querySelector(".shore-codex-head .cv-count b")?.textContent === "3"')));
  await escape(); await waitFor('window.__QILAN__.modal === null', 3000);

  // ── H. 收尾 ────────────────────────────────────────────────────────────────
  console.log('\nH. 控制台与稳定性');
  check('全程 console error / 未捕获异常 = 0', consoleErrors.length === 0, consoleErrors.slice(0, 4).join(' | '));
  console.log(`  · console warning ${consoleWarns.length} 条`);
  const meta = await q('window.__QILAN__.meta');
  check('馆运簿跨周目保留（≥1 馆运）', Array.isArray(meta.endings) && meta.endings.length >= 1);
  check('v1.1 跨周目数据已落盘：年轮 / 手记 / 归返笺 / 馆运', Array.isArray(meta.chronicle) && meta.chronicle.length >= 1 && Array.isArray(meta.shore?.notes) && meta.shore.notes.length >= 3 && Array.isArray(meta.returnNotes) && meta.returnNotes.length >= 1);
  await send('Emulation.setTouchEmulationEnabled', { enabled: false }).catch(() => {});
  const report = { ranAt: new Date().toISOString(), viewport: { desktop: [SHOT_W, SHOT_H], mobile: [MOBILE_W, MOBILE_H] }, platform: process.platform, chrome: 'headless', node: process.version, checks, failed, consoleErrors, consoleWarns, screenshots: results.map((r) => r.screenshot) };
  writeFileSync(resolve(ROOT, 'docs', 'qa-results.json'), JSON.stringify(report, null, 2));
  console.log(`\n${failed ? `✗ QA 有 ${failed} 项失败` : `✓ QA 全部通过：${checks.length} 项检查，${results.length} 张截图，0 console error`}`);
  process.exitCode = failed ? 1 : 0;
}

try { await main(); }
catch (e) {
  console.error('\nQA 中断：', e); failed++;
  try { await shot('qa-failure.png'); } catch { /* ignore */ }
  console.error('console errors:', consoleErrors.slice(-5));
  process.exitCode = 1;
} finally {
  try { ws?.close(); } catch { /* ignore */ }
  try { chrome?.kill('SIGKILL'); } catch { /* ignore */ }
  try { server?.kill('SIGKILL'); } catch { /* ignore */ }
  try { rmSync(profile, { recursive: true, force: true }); } catch { /* ignore */ }
  setTimeout(() => process.exit(process.exitCode || 0), 180);
}
