#!/usr/bin/env node
// 生成 README / 验收用产品截图（真实 Chrome + 真实 UI 交互）。
// 用法：npm run capture  → screenshots/*.png
// 依赖：本机 Chrome；脚本自己起静态服务器 8813；QA 专用 debug 钩子只用来加速十班流程。
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';

const ROOT = resolve(import.meta.dirname, '..');
const PORT = Number(process.env.CAPTURE_PORT || 8813);
const URL = `http://127.0.0.1:${PORT}/`;
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const OUT = resolve(ROOT, 'screenshots');
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const server = spawn(process.execPath, ['serve.mjs', String(PORT)], { cwd: ROOT, stdio: 'ignore' });
async function waitServer() {
  for (let i = 0; i < 60; i++) { try { const r = await fetch(URL); if (r.ok) return; } catch { /* retry */ } await sleep(120); }
  throw new Error('静态服务器没有起来');
}
const profile = resolve(tmpdir(), `dingyue-capture-${process.pid}`);
rmSync(profile, { recursive: true, force: true });
const CDP_PORT = 9670 + Math.floor(Math.random() * 120);
const chrome = spawn(CHROME, [
  '--headless=new', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
  '--disable-background-networking', '--disable-component-update', '--disable-sync', '--disable-extensions',
  '--force-color-profile=srgb', '--enable-unsafe-swiftshader', '--allow-file-access-from-files',
  '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling',
  '--autoplay-policy=no-user-gesture-required', '--mute-audio',
  `--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${profile}`, '--window-size=1440,900', 'about:blank',
], { stdio: ['ignore', 'ignore', 'pipe'] });
let ws; let seq = 0; const pending = new Map(); const errors = [];
function send(method, params = {}) {
  return new Promise((res, rej) => {
    const id = ++seq; pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params }));
    setTimeout(() => { if (pending.has(id)) { pending.delete(id); rej(new Error('CDP timeout: ' + method)); } }, 90000);
  });
}
async function evaluate(expression) {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result?.value;
}
async function waitFor(expr, timeout = 12000, label = '') {
  const t = Date.now();
  while (Date.now() - t < timeout) { try { if (await evaluate(expr)) return true; } catch { /* retry */ } await sleep(140); }
  throw new Error('waitFor 超时：' + (label || expr));
}
async function shot(name) {
  const s = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  writeFileSync(resolve(OUT, name), Buffer.from(s.data, 'base64'));
  console.log('  saved', name);
}
async function centerOf(sel) {
  const d = await evaluate(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return null; el.scrollIntoView({block:'center',inline:'center'}); const r = el.getBoundingClientRect(); return {x:r.left+r.width/2, y:r.top+r.height/2, w:r.width, h:r.height}; })()`);
  if (!d || d.w < 1) throw new Error('找不到元素：' + sel);
  return d;
}
async function mouseMove(x, y, buttons = 0) { await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: buttons ? 'left' : 'none', buttons }); }
async function mouseClick(x, y) {
  await mouseMove(x, y); await sleep(25);
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
  await sleep(140);
}
// 截图脚本用 DOM click 保证确定性；画布上的落格 / 选机器仍用真实鼠标事件。
async function clickSel(sel, wait = 180) {
  const ok = await evaluate(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return false; el.click(); return true; })()`);
  if (!ok) throw new Error('找不到可点击元素：' + sel);
  await sleep(wait);
}
async function key(key, code, vk) {
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
  await sleep(140);
}

async function desktopFlow() {
  console.log('\nDesktop 1440×900');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: URL });
  await waitFor('!!window.__DINGYUE__ && __DINGYUE__.screen === "title"', 15000, 'title');
  await sleep(2600);
  await shot('01-title.png');
  // 班前须知
  await clickSel('#title-screen [data-action="open-how"]', 500);
  await waitFor('!!document.querySelector(".how-modal")', 5000, 'how');
  await shot('12-how-to.png');
  await clickSel('.how-modal [data-action="close-modal"]');
  await sleep(250);
  // 厂志：钴穹词条
  await clickSel('#title-screen [data-action="open-codex"]', 400);
  await waitFor('!!document.querySelector(".codex-modal")', 5000, 'codex');
  await clickSel('.codex-tab[data-section="system"]');
  await clickSel('.codex-index-item[data-entry-id="cobalt_vault"]');
  await sleep(350);
  await shot('06-codex.png');
  await key('Escape', 'Escape', 27);
  await sleep(250);

  // 新长班 → 班前简报（选一个做法，CTA 变亮）
  await clickSel('#btn-primary', 400);
  await waitFor('__DINGYUE__.screen === "brief"', 6000, 'brief1');
  await clickSel('[data-choice-id="s01_robot"]');
  await sleep(300);
  await shot('02-brief.png');
  await key('Escape', 'Escape', 27); // no-op if no modal
  await clickSel('[data-action="begin-shift"]', 500);
  await waitFor('__DINGYUE__.screen === "factory"', 7000, 'factory1');
  await waitFor('!!window.__DINGYUE__.getFactoryScene()', 12000, 'scene1');
  await sleep(700);

  // 用 QA 快捷过掉第 1、2 班（真实 finishShift）；进第 3 班后搭参考线拍车间
  for (const choice of ['s01_robot', 's02_bonus']) {
    await evaluate('__DINGYUE__.debugFillOrder(1)');
    await sleep(200);
    await evaluate('__DINGYUE__.debugForceFinish()');
    await waitFor('__DINGYUE__.screen === "report"', 4000, 'report1');
    await sleep(300);
    await clickSel('[data-action="next-shift"]', 500);
    await waitFor('__DINGYUE__.screen === "brief"', 4000, 'brief-next');
    if (choice === 's01_robot') {
      await clickSel('[data-choice-id="s02_bonus"]');
      await sleep(200);
      await clickSel('[data-action="begin-shift"]', 400);
      await waitFor('__DINGYUE__.screen === "factory"', 6000, 'factory2');
      await sleep(300);
    }
  }
  // 现在应该在 brief 3；选 s03_only_combine 并进厂
  await clickSel('[data-choice-id="s03_only_combine"]');
  await sleep(200);
  await clickSel('[data-action="begin-shift"]', 400);
  await waitFor('__DINGYUE__.screen === "factory"', 7000, 'factory3');
  await sleep(500);
  await evaluate('__DINGYUE__.debugBuildReferenceLine({ free: true, powerExtra: 2 })');
  await sleep(1300);
  await shot('03-factory.png');
  // 开工、2×、等实际产出入闸；点总装台看机器档案
  await clickSel('#launch-dock [data-action="start-shift"]', 250);
  await waitFor('__DINGYUE__.getState().shiftStarted === true', 3000, 'shift started');
  await clickSel('#speed-btn', 100);
  // 无头环境在长流程后可能被 Chrome 的后台标签降频；用 QA 钩子直接推进 26s 车间物理（同一 tickFactory），
  // 以保证截图里是“走钟中 + 已出首批货”的真实运行状态。真实 rAF 走钟已在 npm run qa 中单独验证。
  const adv = await evaluate('__DINGYUE__.debugAdvance(26)');
  console.log('  debugAdvance:', JSON.stringify({ elapsed: adv?.elapsed, core: adv?.delivered?.core, coolant: adv?.delivered?.coolant }));
  await clickSel('#speed-btn', 100); // 保持 1× 视觉；截图文字 1× 或 2× 均符合实际状态
  await sleep(400);
  const asm = await evaluate('__DINGYUE__.tileToClient(10, 4)');
  await mouseClick(asm.x, asm.y);
  await sleep(500);
  await shot('04-factory-running.png');
  // 填满第 3 班，回执截图
  await evaluate('__DINGYUE__.debugFillOrder(1)');
  await sleep(250);
  await evaluate('__DINGYUE__.debugForceFinish()');
  await waitFor('__DINGYUE__.screen === "report"', 5000, 'report3');
  await sleep(500);
  await shot('05-report.png');
  await clickSel('[data-action="next-shift"]', 450);
  await waitFor('__DINGYUE__.screen === "brief"', 5000, 'brief4');

  // 第 4–10 班：走长班不熄路线（debugFillOrder + debugForceFinish 只加速验收，规则不变）
  const rest = ['s04_peace_plea', 's05_overtime', 's06_buy_power', 's07_three_sign', 's08_pay_first', 's09_host_talks', 's10_for_combine'];
  for (let i = 0; i < rest.length; i++) {
    await clickSel(`[data-choice-id="${rest[i]}"]`);
    await sleep(160);
    await clickSel('[data-action="begin-shift"]', 320);
    await waitFor('__DINGYUE__.screen === "factory"', 6000, `factory${i + 4}`);
    await sleep(320);
    await evaluate('__DINGYUE__.debugFillOrder(1)');
    await sleep(180);
    await evaluate('__DINGYUE__.debugForceFinish()');
    await waitFor('__DINGYUE__.screen === "report"', 5000, `report${i + 4}`);
    await sleep(250);
    console.log('  shift done', i + 4);
    await clickSel('[data-action="next-shift"]', 450);
    if (i < rest.length - 1) await waitFor('__DINGYUE__.screen === "brief"', 5000, `brief${i + 5}`);
  }
  await waitFor('__DINGYUE__.screen === "ending"', 5000, 'ending');
  await sleep(800);
  const endingId = await evaluate('__DINGYUE__.getApp().campaign.endingId');
  console.log('  ending:', endingId);
  if (endingId !== 'longshift') throw new Error('capture 流程未到达 longshift：' + endingId);
  await shot('07-ending.png');
  const top = await evaluate('document.querySelector(".epilogues")?.getBoundingClientRect().top + window.scrollY | 0');
  await evaluate(`window.scrollTo(0, ${Math.max(0, top - 70)})`);
  await sleep(500);
  await shot('13-ending-epilogues.png');
  await evaluate('window.scrollTo(0, 0)');
}

async function mobileFlow() {
  console.log('\nMobile 390×844');
  await evaluate('__DINGYUE__.getApp().campaign = null; localStorage.clear()');
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await send('Page.reload');
  await waitFor('!!window.__DINGYUE__ && __DINGYUE__.screen === "title"', 15000, 'mobile title');
  await sleep(2300);
  await shot('08-mobile-title.png');
  await clickSel('#btn-primary', 450);
  await waitFor('__DINGYUE__.screen === "brief"', 6000, 'mobile brief');
  await sleep(500);
  await shot('09-mobile-brief.png');
  const ch = await centerOf('[data-choice-id="s01_rule"]');
  await evaluate('window.scrollTo(0, Math.max(0, document.querySelector(".brief-choices").getBoundingClientRect().top + window.scrollY - 30))');
  await sleep(400);
  await shot('09b-mobile-brief-choices.png');
  await clickSel('[data-choice-id="s01_rule"]');
  await sleep(250);
  await clickSel('[data-action="begin-shift"]', 450);
  await waitFor('__DINGYUE__.screen === "factory"', 7000, 'mobile factory');
  await waitFor('!!window.__DINGYUE__.getFactoryScene()', 12000, 'mobile scene');
  await sleep(1300);
  await shot('10-mobile-factory.png');
  // 放一台采冰井，再打开工单抽屉
  await clickSel('#build-rail [data-tool="icewell"]', 200);
  const p = await evaluate('__DINGYUE__.tileToClient(0, 1)');
  await mouseClick(p.x, p.y);
  await sleep(400);
  await clickSel('.f-ops-toggle', 350);
  await sleep(300);
  await shot('11-mobile-ops.png');
}

async function main() {
  await waitServer();
  let info = null;
  for (let i = 0; i < 100; i++) { try { info = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/version`)).json(); break; } catch { await sleep(150); } }
  if (!info) throw new Error('Chrome 未能启动');
  const target = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/new?about:blank`, { method: 'PUT' })).json();
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); if (m.error) p.rej(new Error(m.error.message)); else p.res(m.result); }
    else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push((m.params.args || []).map((a) => a.value ?? a.description ?? '').join(' '));
  };
  await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable');
  try { await send('Page.bringToFront'); } catch { /* ignore */ }
  await desktopFlow();
  await mobileFlow();
  console.log('\nconsole errors:', errors.length);
  if (errors.length) { console.log(errors.slice(0, 8).join('\n')); process.exitCode = 1; }
  else console.log('截图完成。');
  try { await send('Browser.close'); } catch { /* ignore */ }
  await sleep(250);
  try { ws.close(); } catch { /* ignore */ }
  chrome.kill('SIGKILL'); server.kill('SIGKILL');
  try { rmSync(profile, { recursive: true, force: true }); } catch { /* ignore */ }
  setTimeout(() => process.exit(process.exitCode || 0), 120);
}
main().catch(async (e) => { console.error('截图失败：', e?.stack || e); try { chrome.kill('SIGKILL'); server.kill('SIGKILL'); } catch { /* ignore */ } setTimeout(() => process.exit(1), 200); });
