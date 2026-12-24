#!/usr/bin/env node
// 《栖澜 · 万卷潮》v1.6 场景实体优先 QA（默认 scene 模式；不依赖任何界面按钮入口）。
// 运行：npm run qa:scene  → docs/qa-scene-results.json + screenshots/57–63
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, rmSync, readFileSync, existsSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { tmpdir } from 'node:os';

const ROOT = resolve(import.meta.dirname, '..');
const OUT = resolve(ROOT, 'screenshots');
const W = 1440, H = 900, MW = 390, MH = 844;
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = Number(process.env.QILAN_SCENE_PORT || 8847);
const cdpPort = 9900 + Math.floor(Math.random() * 80);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = resolve(tmpdir(), `qilan-qa-scene-${process.pid}`);
mkdirSync(OUT, { recursive: true }); rmSync(profile, { recursive: true, force: true });
const checks = []; let failed = 0;
function check(name, cond, detail = '') {
  const good = !!cond; checks.push({ name, ok: good, detail });
  if (!good) failed++;
  console.log(`  ${good ? '✓' : '✗'} ${name}${detail && !good ? ` — ${detail}` : ''}`);
}
const results = []; const consoleErrors = []; const consoleWarns = [];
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
  writeFileSync(join(OUT, name), Buffer.from(s.data, 'base64'));
  results.push({ screenshot: name }); console.log(`  · 截图 ${name}`);
}
async function centerOf(sel) {
  return q(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return null; el.scrollIntoView({ block: 'center', inline: 'center' }); const r = el.getBoundingClientRect(); const x = r.left + r.width / 2, y = r.top + r.height / 2; const at = document.elementFromPoint(x, y); return { x, y, w: r.width, h: r.height, hit: !!at && (at === el || el.contains(at) || at.contains(el)) }; })()`);
}
async function clickSel(sel, { wait = 300, optional = false } = {}) {
  let p = await centerOf(sel);
  if (!p || p.w < 1 || p.h < 1) { if (optional) return false; throw new Error('找不到可点击实体: ' + sel); }
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.x, y: p.y });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: p.x, y: p.y, button: 'left', buttons: 1, clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p.x, y: p.y, button: 'left', buttons: 0, clickCount: 1 });
  await sleep(wait); return true;
}
async function escape() {
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
  await sleep(220);
}
const VIS_BTN = `[...document.querySelectorAll('.btn')].filter((e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden' && !e.closest('[hidden]')).length`;

async function main() {
  server = spawn(process.execPath, ['serve.mjs', String(PORT)], { cwd: ROOT, stdio: 'ignore' });
  for (let i = 0; i < 80; i++) { try { const r = await fetch(`http://127.0.0.1:${PORT}/`); if (r.ok) break; } catch { /* retry */ } await sleep(120); }
  chrome = spawn(CHROME, ['--headless=new', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--disable-component-update', '--disable-sync', '--disable-extensions', '--force-color-profile=srgb', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--mute-audio', `--remote-debugging-port=${cdpPort}`, `--user-data-dir=${profile}`, `--window-size=${W},${H}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  let info = null;
  for (let i = 0; i < 120; i++) { try { info = await (await fetch(`http://127.0.0.1:${cdpPort}/json/version`)).json(); break; } catch { await sleep(150); } }
  if (!info) throw new Error('Chrome 未启动');
  const target = await (await fetch(`http://127.0.0.1:${cdpPort}/json/new?about:blank`, { method: 'PUT' })).json();
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); }
    else if (m.method === 'Runtime.consoleAPICalled') {
      const txt = (m.params.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
      if (m.params.type === 'error') consoleErrors.push(txt); else if (m.params.type === 'warning') consoleWarns.push(txt);
    } else if (m.method === 'Runtime.exceptionThrown') consoleErrors.push('EXC: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
    else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') consoleErrors.push('LOG: ' + m.params.entry.text);
  };
  await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/` });
  await waitFor('window.__QILAN__ && window.__QILAN__.screen === "title"', 20000, 'title screen');
  await waitFor('document.querySelector("#boot-veil")?.hidden', 6000, 'boot veil');
  await waitFor('window.__QILAN__.titleInfo?.ok && window.__QILAN__.titleInfo.frames > 8', 12000, 'title frames');
  await sleep(500);

  console.log('\nA. 标题场景实体（默认 scene 模式）');
  check('默认 scene 模式：body[data-ui-mode=scene] / 旧标题导航与按钮隐藏', (await q('document.body.dataset.uiMode === "scene" && getComputedStyle(document.querySelector(".title-nav")).display === "none" && getComputedStyle(document.querySelector(".title-actions")).display === "none"')));
  check('标题实体：铜环 / 书 / 铜册 / 木牌 / 风铃（5 个）', (await q('["title-ring","title-book","title-ledger","title-howto","title-chime"].every((k) => !!document.querySelector(`[data-entity="${k}"]`))')));
  check('标题页没有 gameplay .btn 可见；旧按钮没有露出', (await q(`${VIS_BTN} === 0`)));
  await shot('57-title-scene.png');
  await clickSel('[data-entity="title-book"]'); await waitFor('window.__QILAN__.modal === "codex"', 6000); await sleep(500);
  check('标题大书可开图志：8 条书签 / 8 章 / 无通用 .btn', (await q('document.querySelectorAll(".codex-tab").length === 8 && document.querySelectorAll(".codex-side .side-link").length === 8 && ' + VIS_BTN + ' === 0')));
  await escape(); await waitFor('window.__QILAN__.modal === null', 3000);
  await clickSel('[data-entity="title-ring"]'); await waitFor('window.__QILAN__.screen === "game" && window.__QILAN__.modal === "intro"', 15000, 'intro');
  check('铜环 → 新一季到馆帖；帖上的铜环是实体（无通用 .btn）', (await q('!!document.querySelector("[data-entity=intro-ring]") && ' + VIS_BTN + ' === 0')));
  await clickSel('[data-entity="intro-ring"]'); await waitFor('window.__QILAN__.modal === null', 5000); await sleep(500);
  if (await q('!!window.__QILAN__.modal')) { await ev('window.__QILAN__.closeModal()'); await sleep(300); }

  console.log('\nB. 世界层：静默 HUD / 七窗木牌 / 案头 / 场景设置');
  check('世界层静默 HUD：HUD 按钮 / 资源 / 底栏 / 馆势侧栏全隐藏，只剩潮钟与提示', (await q('["hud-left","hud-right","hud-actions","hud-resources","side-status","location-dock"].every((k) => getComputedStyle(document.querySelector("." + k)).display === "none") && !!document.querySelector("#hud-clock") && getComputedStyle(document.querySelector(".hud-clock")).display !== "none"')));
  check('世界实体：7 块潮窗木牌 + 听潮埠案头牌 = 8；场景里没有可见 .btn / data-action', (await q('document.querySelectorAll(".world-pin:not([hidden])").length === 8 && document.querySelector("[data-entity=world-pin-desk]:not([hidden])") && ' + VIS_BTN + ' === 0 && [...document.querySelectorAll("[data-action]")].filter((e) => e.getClientRects().length).length === 0')));
  await shot('58-world-scene.png');
  check('世界视野与占地：岛 rx 21.1 / rz 16.5（×1.16），镜头 dist 25.5 / elev 0.63，8 木牌仍全可见', (await q('window.__QILAN__.worldInfo?.bounds?.rx >= 21 && window.__QILAN__.worldInfo?.bounds?.rz >= 16.4 && window.__QILAN__.worldInfo?.layoutScale === 1.16 && window.__QILAN__.worldInfo?.dist >= 25 && window.__QILAN__.worldInfo?.elev >= 0.62 && document.querySelectorAll(".world-pin:not([hidden])").length === 8')));
  check('岛顶半透明：草地 / 沙地 opacity 0.84 且不写深度；下铺叶脉托底（不透明）与抬 4cm 的步道', (await q('window.__QILAN__.worldInfo?.ground?.topAlpha < 1 && window.__QILAN__.worldInfo?.ground?.topAlpha >= 0.8 && window.__QILAN__.worldInfo?.ground?.topTransparent === true && window.__QILAN__.worldInfo?.ground?.leafBed === true && window.__QILAN__.worldInfo?.ground?.leafBedOpaque === true && window.__QILAN__.worldInfo?.ground?.pathLift >= 0.03')));
  await clickSel('#scene-settings-seal'); await waitFor('window.__QILAN__.modal === "settings"', 5000); await sleep(350);
  check('小柜设置：可开、默认 uiButtons=false', (await q('!!document.querySelector("[data-action=toggle-ui-buttons]") && document.querySelector("[data-action=toggle-ui-buttons]").getAttribute("aria-checked") === "false"')));
  await clickSel('[data-action="toggle-ui-buttons"]'); await sleep(500);
  check('设置开启备选界面：data-ui-mode=buttons；旧 HUD / 底栏 / 标题按钮回来；场景实体仍在', (await q('document.body.dataset.uiMode === "buttons" && getComputedStyle(document.querySelector(".hud-actions")).display !== "none" && getComputedStyle(document.querySelector(".location-dock")).display !== "none" && window.__QILAN__.meta.settings.uiButtons === true')));
  await clickSel('[data-action="toggle-ui-buttons"]'); await sleep(500);
  check('再关备选界面：回到 scene；uiButtons=false', (await q('document.body.dataset.uiMode === "scene" && getComputedStyle(document.querySelector(".hud-actions")).display === "none" && window.__QILAN__.meta.settings.uiButtons === false')));
  await clickSel('.modal-settings [data-action="close-modal"]'); await waitFor('window.__QILAN__.modal === null', 3000);

  // 信笺：第 2 潮的夜校来信不再自动弹层，而是浮在案上的一封未拆来信实体
  await ev('window.__QILAN__.advance(93)'); await sleep(900);
  check('第 2 潮来信：不自动弹层，场景里浮出「未拆的来信」实体（潮钟暂歇）', (await q('window.__QILAN__.state.activeEvent === "night-school" && window.__QILAN__.modal === null && document.querySelector("[data-entity=event-letter]")?.hidden === false && document.body.textContent.includes("夜校的八把椅子")')));
  await shot('65-event-letter-scene.png');
  await clickSel('[data-entity="event-letter"]'); await waitFor('window.__QILAN__.modal === "event"', 5000); await sleep(500);
  check('碰一碰来信 → 打开夜校来信（3 个回笺选项）', (await q('document.querySelectorAll(".event-opt").length === 3 && document.body.textContent.includes("夜校的八把椅子")')));
  await clickSel('.event-opt[data-option="eight-chairs"]'); await sleep(700); await waitFor('window.__QILAN__.modal === "event-result"', 5000);
  check('选一张回笺 → 落笔结果笺；「收好这封笺」是纸面动作（.scene-paper-act / .btn=0）', (await q('document.querySelectorAll(".event-result .scene-paper-act").length === 1 && ' + VIS_BTN + ' === 0')));
  await clickSel('.event-result-foot [data-action="close-modal"]'); await waitFor('window.__QILAN__.modal === null', 5000); await sleep(400);
  check('收好来信 → 事件入账、潮钟恢复、未拆来信实体消失', (await q('window.__QILAN__.state.seenEvents.includes("night-school") && window.__QILAN__.state.activeEvent === null && document.querySelector("[data-entity=event-letter]")?.hidden === true')));

  await clickSel('[data-entity="world-pin-desk"]'); await waitFor('window.__QILAN__.panel === "desk"', 4000); await sleep(450);
  check('场景焦点：打开近景后焦点落到场景标题（h2 tabindex=-1）', (await q('document.activeElement?.tagName === "H2" && !!document.activeElement.closest(".scene-focus") && document.activeElement.getAttribute("tabindex") === "-1"')));
  check('走到听潮埠案头：全屏场景 / 10 件实体 / 零 .btn', (await q('document.querySelector(".scene-focus")?.dataset.sceneFocus === "desk" && document.querySelectorAll(".sf-dobj").length === 10 && ' + VIS_BTN + ' === 0')));
  await shot('59-desk-scene.png');
  await clickSel('[data-entity="desk-book"]'); await waitFor('window.__QILAN__.modal === "codex"', 5000); await sleep(500);
  await clickSel('[data-codex-tab="pages"]'); await sleep(450);
  check('图志补页（scene）：卷面 / 3 手牌 / 2 个场景实体控件 / 零 .btn', (await q('!!document.querySelector(".ps-wrap") && document.querySelectorAll(".ps-hand-tile").length === 3 && document.querySelectorAll(".ps-wrap [data-entity]").length === 2 && ' + VIS_BTN + ' === 0')));
  await clickSel('.ps-hand-tile'); await sleep(250);
  await clickSel('[data-entity="page-rotate"]'); await sleep(250);
  await clickSel('.ps-cell.is-open:not([disabled])'); await sleep(500);
  check('补页（scene）：选页 → 转面 → 落格 → 卷面 placed 1 / 墨 1', (await q('window.__QILAN__.state.pageScroll?.placed === 1 && window.__QILAN__.state.pageScroll?.ink === 1')));
  await shot('60-codex-pages-scene.png');
  await escape(); await waitFor('window.__QILAN__.modal === null', 3000); await sleep(350);
  check('合上图志后仍在听潮埠案头场景（不是掉回旧面板）', (await q('window.__QILAN__.panel === "desk" && !!document.querySelector(".sf-desk")')));
  await clickSel('[data-entity="desk-exit"]'); await waitFor('window.__QILAN__.panel === null', 3000); await sleep(350);

  console.log('\nC. 浮根圃 + 后园潮池（点世界木牌走进去）');
  await clickSel('[data-entity="world-pin-garden"]'); await waitFor('window.__QILAN__.panel === "garden"', 15000); await sleep(600);
  check('走浮根圃木牌 → 全屏近景：3 块口述石 / 3 条口述 / 后园潮池 7 个照料实体', (await q('document.querySelector(".scene-focus")?.dataset.sceneFocus === "garden" && document.querySelectorAll(".sf-oral-stone").length === 3 && document.querySelectorAll(".sf-pond-block [data-entity^=tide-pool-]").length === 7 && ' + VIS_BTN + ' === 0')));
  await shot('61-garden-scene.png');
  await clickSel('[data-entity="garden-oral-2"]'); await sleep(300);
  check('口述石可换一块：第三块口述文字出现', (await q('document.querySelector(".sf-oral-stone.is-sel")?.dataset.entity === "garden-oral-2" && document.querySelector(".sf-oral-text")?.textContent.includes("青芷已经走了三十多年")')));
  await clickSel('[data-entity="tide-pool-stone"]'); await sleep(550);
  check('潮池添石（实体）：礁石 2 / 照料 1 / 白扣来 / 来过 3 位', (await q('window.__QILAN__.state.tidePool.env.stone === 2 && window.__QILAN__.state.tidePool.care === 1 && window.__QILAN__.state.tidePool.present.includes("barnacle") && window.__QILAN__.state.tidePool.everMet.length === 3')));
  await clickSel('[data-entity="tide-pool-sun"]'); await sleep(550);
  check('潮池让光（实体）：灰弦来 / 红碗走 / 照料 0 / 来过 4 位', (await q('window.__QILAN__.state.tidePool.env.shade === 1 && window.__QILAN__.state.tidePool.present.includes("bird") && !window.__QILAN__.state.tidePool.present.includes("anemone") && window.__QILAN__.state.tidePool.everMet.length === 4 && window.__QILAN__.state.tidePool.care === 0')));
  await clickSel('[data-entity="garden-shore"]'); await waitFor('window.__QILAN__.shoreOpen === true', 5000); await sleep(700);
  check('听风滩（scene）：石阶 → 纸面潮滩；观察 / 照护 / 回岸都是场景实体 / 零 .btn', (await q('!!document.querySelector(".shore-screen .shore-spot") && document.querySelectorAll(".shore-screen [data-entity^=shore-]").length >= 4 && document.querySelectorAll(".shore-screen .btn").length === 0 && ' + VIS_BTN + ' === 0')));
  const shoreBefore = await q('Object.values(window.__QILAN__.state.shoreLog.observed).reduce((a, b) => a + (Number(b) || 0), 0)');
  await shot('66-shore-scene.png');
  await clickSel('[data-entity="shore-observe"]'); await sleep(650);
  check('听风滩（scene）：点「看一会儿」→ 手记 +1（只看、不采集）', (await q('Object.values(window.__QILAN__.state.shoreLog.observed).reduce((a, b) => a + (Number(b) || 0), 0) > ' + shoreBefore)));
  await clickSel('[data-entity="shore-back"]'); await waitFor('window.__QILAN__.shoreOpen === false', 4000); await sleep(500);
  check('回岸石阶 → 回到世界（潮滩关闭 / 无遗留面板）', (await q('window.__QILAN__.shoreOpen === false && window.__QILAN__.panel === null')));

  console.log('\nD. 其余六窗：场景实体动作');
  // 潮心馆
  await ev('window.__QILAN__.teleport("heart")'); await waitFor('window.__QILAN__.panel === "heart"', 6000); await sleep(450);
  check('潮心馆：3 座潮眼石座 / 6 枚卷种石 / 3 枚读法签 / 零 .btn', (await q('document.querySelectorAll(".sf-orb").length === 3 && document.querySelectorAll(".sf-stone").length >= 3 && document.querySelectorAll(".sf-seal").length === 3 && ' + VIS_BTN + ' === 0')));
  await clickSel('[data-entity="heart-slot-2"]'); await sleep(250);
  await clickSel('[data-entity="heart-track-stars"]'); await sleep(450);
  check('场景焦点：点选后焦点留在被触发的实体上（键盘可继续）', (await q('document.activeElement?.dataset?.entity === "heart-track-stars"')));
  await clickSel('[data-entity="heart-mode-flow"]'); await sleep(450);
  check('潮心馆（实体）：第 3 股潮眼 → 星图数理 · 流读', (await q('window.__QILAN__.state.slots[2]?.track === "stars" && window.__QILAN__.state.slots[2]?.mode === "flow"')));
  await escape(); await waitFor('window.__QILAN__.panel === null', 3000); await sleep(250);
  // 育才院
  await ev('window.__QILAN__.teleport("academy")'); await waitFor('window.__QILAN__.panel === "academy"', 6000); await sleep(450);
  check('育才院：3 位学徒 / 3 种教法实体 / 零 .btn', (await q('document.querySelectorAll(".sf-person").length === 3 && document.querySelectorAll(".sf-method").length === 3 && ' + VIS_BTN + ' === 0')));
  await clickSel('[data-entity="academy-person-li"]'); await sleep(250);
  await clickSel('[data-entity="academy-method-li-close"]'); await sleep(450);
  check('育才院（实体）：选阿栎 → 亲授 → 课业开始（task / 关窗后潮钟继续）', (await q('!!window.__QILAN__.state.apprentices.li.task && window.__QILAN__.state.apprentices.li.task.methodId === "close"')));
  await escape(); await waitFor('window.__QILAN__.panel === null', 3000); await sleep(250);
  // 织卷坊
  await ev('window.__QILAN__.teleport("atelier")'); await waitFor('window.__QILAN__.panel === "atelier"', 6000); await sleep(450);
  check('织卷坊：6 条书签 / 3 个书脊 / 3 个装帧样本 / 零 .btn', (await q('document.querySelectorAll(".sf-bookmark").length === 6 && document.querySelectorAll(".sf-spine").length === 3 && document.querySelectorAll(".sf-edition").length === 3 && ' + VIS_BTN + ' === 0')));
  await clickSel('[data-entity="atelier-track-poetry"]'); await sleep(450);
  await clickSel('[data-entity="atelier-volume-poetry-1"]'); await sleep(300);
  await clickSel('[data-entity="atelier-edition-poetry-1-fine"]'); await sleep(450);
  check('织卷坊（实体）：诗与歌书签 → 《潮间带手记》→ 精校本入藏', (await q('window.__QILAN__.state.curated["poetry-1"] === "fine"')));
  await escape(); await waitFor('window.__QILAN__.panel === null', 3000); await sleep(250);
  // 青芷账房
  await ev('window.__QILAN__.teleport("ledger")'); await waitFor('window.__QILAN__.panel === "ledger"', 6000); await sleep(450);
  check('青芷账房：3 阅览牌 / 3 用度壶 / 3 周转实体 / 零 .btn', (await q('document.querySelectorAll(".sf-plaque").length === 6 && document.querySelectorAll(".sf-ledger-act").length === 3 && ' + VIS_BTN + ' === 0')));
  await clickSel('[data-entity="ledger-access-gift"]'); await sleep(300);
  await clickSel('[data-entity="ledger-budget-lean"]'); await sleep(300);
  await clickSel('[data-entity="ledger-commission"]'); await sleep(400);
  check('青芷账房（实体）：随喜共阅 / 俭省用度 / 接一单代工', (await q('window.__QILAN__.state.accessPolicy === "gift" && window.__QILAN__.state.budgetMode === "lean" && window.__QILAN__.state.commissions === 1')));
  await escape(); await waitFor('window.__QILAN__.panel === null', 3000); await sleep(250);
  // 缄默库
  await ev('window.__QILAN__.teleport("quiet")'); await waitFor('window.__QILAN__.panel === "quiet"', 6000); await sleep(450);
  check('缄默库：3 枚政策印 / 3 台机器 / 详细实体 / 零 .btn', (await q('document.querySelectorAll(".sf-seal-policy").length === 3 && document.querySelectorAll(".sf-robot").length === 3 && !!document.querySelector(".sf-robot-detail") && ' + VIS_BTN + ' === 0')));
  await clickSel('[data-entity="quiet-robot-ye"]'); await sleep(300);
  await clickSel('[data-entity="quiet-policy-copilot"]'); await sleep(400);
  check('缄默库（实体）：选页蛾 → 把政策印按成「共驾」', (await q('document.querySelector(".sf-robot.is-sel b")?.textContent === "页蛾" && window.__QILAN__.state.robotPolicy === "copilot"')));
  await escape(); await waitFor('window.__QILAN__.panel === null', 3000); await sleep(250);
  // 望潮台
  await ev('window.__QILAN__.teleport("terrace")'); await waitFor('window.__QILAN__.panel === "terrace"', 6000); await sleep(450);
  check('望潮台：大灯未满潮时禁用 / 铜册 / 长椅 / 夜灯石 / 渡船 = 5 个实体 / 零 .btn', (await q('document.querySelector("[data-entity=terrace-lamp]")?.disabled === true && document.querySelectorAll(".sf-tobj").length === 4 && ' + VIS_BTN + ' === 0')));
  await clickSel('[data-entity="terrace-book"]'); await waitFor('window.__QILAN__.modal === "endings"', 5000); await sleep(350);
  check('望潮台铜册可翻馆运簿（8 张 0 解锁，scene 打开）', (await q('document.querySelectorAll(".gallery-card").length === 8 && document.querySelectorAll(".gallery-card.is-unlocked").length === 0')));
  await escape(); await waitFor('window.__QILAN__.modal === null', 3000);
  await clickSel('[data-entity="terrace-exit"]'); await waitFor('window.__QILAN__.panel === null', 3000); await sleep(300);

  // 守夜（整屏纸面场景；回到灯下是纸面实体）
  await ev('window.__QILAN__.teleport("terrace")'); await waitFor('window.__QILAN__.panel === "terrace"', 6000); await sleep(350);
  await clickSel('[data-entity="terrace-night"]'); await waitFor('window.__QILAN__.nightWatch === true', 5000); await sleep(650);
  check('守夜（scene）：整屏夜色 / 回到灯下是纸面实体 / 零 .btn', (await q('!!document.querySelector("#night-watch-screen .scene-paper-act") && document.querySelectorAll("#night-watch-screen .btn").length === 0 && ' + VIS_BTN + ' === 0')));
  await shot('67-night-watch-scene.png');
  await clickSel('#night-watch-screen [data-action="exit-night-watch"]'); await waitFor('window.__QILAN__.nightWatch === false', 4000); await sleep(400);

  // 留馆（长椅 -> 沉浸挂机；回到案前 / 听树均为纸面实体）
  await ev('window.__QILAN__.openPanel("desk")'); await waitFor('window.__QILAN__.panel === "desk"', 4000); await sleep(350);
  await clickSel('[data-entity="desk-idle"]'); await waitFor('window.__QILAN__.idle === true', 5000); await sleep(650);
  check('留馆（scene）：长椅 → 留馆 / 回到案前与听树是纸面实体 / 零 .btn', (await q('!!document.querySelector("#idle-hud .scene-paper-act") && document.querySelectorAll("#idle-hud .btn").length === 0 && ' + VIS_BTN + ' === 0')));
  await shot('68-idle-scene.png');
  await clickSel('#idle-hud [data-action="exit-idle"]'); await waitFor('window.__QILAN__.idle === false', 4000); await sleep(400);

  console.log('\nE. 校书场景变体（图志书签 → 校书房）');
  await ev('window.__QILAN__.openPanel("desk")'); await waitFor('window.__QILAN__.panel === "desk"', 4000); await sleep(350);
  await clickSel('[data-entity="desk-book"]'); await waitFor('window.__QILAN__.modal === "codex"', 5000); await sleep(450);
  await clickSel('[data-codex-tab="collation"]'); await sleep(500);
  check('校书（scene）：三条书函（scene ribbon）/ 8 页签 / 零 .btn', (await q('document.querySelectorAll(".cl-path").length === 3 && document.querySelectorAll(".cl-scene-ribbon").length === 3 && ' + VIS_BTN + ' === 0')));
  await clickSel('[data-entity="collation-path-nature"]'); await sleep(500);
  await clickSel('[data-entity="collation-start-case-1"]'); await sleep(600);
  check('校书（scene）：抱起自然志书函 → 开卷一《潮生》→ 5 手牌 3 灯油', (await q('window.__QILAN__.state.collation?.path === "nature" && window.__QILAN__.state.collation?.current?.caseId === "case-1" && window.__QILAN__.state.collation.current.hand.length === 5 && window.__QILAN__.state.collation.current.oil === 3')));
  await shot('62-collation-scene.png');
  await clickSel('.cl-hand-card:not([disabled])'); await sleep(450);
  check('校书（scene）：点手牌即出牌，场景日志 / 状态更新', (await q('window.__QILAN__.state.collation.current.playedIds.length >= 1')));
  await escape(); await waitFor('window.__QILAN__.modal === null', 3000); await sleep(300);
  await clickSel('[data-entity="desk-exit"]'); await waitFor('window.__QILAN__.panel === null', 3000); await sleep(300);

  console.log('\nE2. 望潮夜 · 结局（scene）');
  await ev('window.__QILAN__.setPhase(13, 0)'); await sleep(300);
  await ev('window.__QILAN__.teleport("terrace")'); await waitFor('window.__QILAN__.panel === "terrace"', 6000); await sleep(450);
  check('第 13 潮望潮台：大灯点亮可举 / 无 .btn', (await q('document.querySelector("[data-entity=terrace-lamp]")?.disabled === false && ' + VIS_BTN + ' === 0')));
  await clickSel('[data-entity="terrace-lamp"]'); await sleep(300);
  check('大灯两步确认：第一下只是把灯柄立起来（is-armed）', (await q('!!document.querySelector(".sf-lamp.is-armed") && window.__QILAN__.screen === "game"')));
  await clickSel('[data-entity="terrace-lamp"]'); await waitFor('window.__QILAN__.screen === "ending"', 6000); await sleep(800);
  check('第二下举灯 → 望潮夜结局；结局页的纸面动作不再是通用 .btn', (await q('!!document.querySelector(".ending-paper") && document.querySelectorAll(".ending-screen .scene-paper-act").length >= 8 && ' + VIS_BTN + ' === 0')));
  await shot('64-ending-scene.png');

  console.log('\nF. 移动端 / 回归');
  await send('Emulation.setDeviceMetricsOverride', { width: MW, height: MH, deviceScaleFactor: 1, mobile: true });
  await send('Page.reload'); await sleep(1800);
  await waitFor('window.__QILAN__ && window.__QILAN__.screen === "title"', 15000); await waitFor('document.querySelector("#boot-veil")?.hidden', 6000); await sleep(800);
  check('移动端 390：默认仍是 scene / 标题实体在 / 无横向溢出', (await q('document.body.dataset.uiMode === "scene" && !!document.querySelector("[data-entity=title-ring]") && document.documentElement.scrollWidth <= 391')));
  await shot('63-mobile-scene.png');
  await send('Emulation.setTouchEmulationEnabled', { enabled: false }).catch(() => {});

  console.log('\nG. 控制台与稳定性');
  check('全程 console error / 未捕获异常 = 0', consoleErrors.length === 0, consoleErrors.slice(0, 4).join(' | '));
  console.log(`  · console warning ${consoleWarns.length} 条`);
  const report = { ranAt: new Date().toISOString(), mode: 'scene', viewport: { desktop: [W, H], mobile: [MW, MH] }, platform: process.platform, chrome: 'headless', node: process.version, checks, failed, consoleErrors, consoleWarns, screenshots: results.map((r) => r.screenshot) };
  writeFileSync(resolve(ROOT, 'docs', 'qa-scene-results.json'), JSON.stringify(report, null, 2));
  console.log(`\n${failed ? `✗ 场景 QA 有 ${failed} 项失败` : `✓ 场景 QA 全部通过：${checks.length} 项检查，${results.length} 张截图，0 console error`}`);
  process.exitCode = failed ? 1 : 0;
}

try { await main(); }
catch (e) {
  console.error('\n场景 QA 中断：', e); failed++;
  try { await shot('qa-scene-failure.png'); } catch { /* ignore */ }
  console.error('console errors:', consoleErrors.slice(-5));
  process.exitCode = 1;
} finally {
  try { ws?.close(); } catch { /* ignore */ }
  try { chrome?.kill('SIGKILL'); } catch { /* ignore */ }
  try { server?.kill('SIGKILL'); } catch { /* ignore */ }
  try { rmSync(profile, { recursive: true, force: true }); } catch { /* ignore */ }
  setTimeout(() => process.exit(process.exitCode || 0), 180);
}
