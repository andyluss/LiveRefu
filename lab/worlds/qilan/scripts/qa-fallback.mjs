#!/usr/bin/env node
// WebGL 被禁用时的回退链路 QA：标题 CSS 场景 → 新局 → 到馆帖 → CSS 浮岛 → 七窗侧栏。
// 运行：node scripts/qa-fallback.mjs （自起 8847 静态服务器 + 无头 Chrome）
import { spawn } from 'node:child_process';
import { writeFileSync, rmSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';

const ROOT = resolve(import.meta.dirname, '..');
const PORT = Number(process.env.QILAN_FALLBACK_PORT || 8847);
const cdpPort = 9940 + Math.floor(Math.random() * 40);
const profile = resolve(tmpdir(), `qilan-fb-${process.pid}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
rmSync(profile, { recursive: true, force: true });
const checks = []; let failed = 0; const errors = [], warnings = [];
function check(name, ok, detail = '') { checks.push({ name, ok: !!ok, detail }); if (!ok) failed++; console.log(`  ${ok ? '✓' : '✗'} ${name}${!ok && detail ? ' — ' + detail : ''}`); }

let ws, seq = 0; const pending = new Map();
function send(method, params = {}) { return new Promise((res, rej) => { const id = ++seq; pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params })); setTimeout(() => { if (pending.has(id)) { pending.delete(id); rej(new Error('timeout ' + method)); } }, 30000); }); }
async function ev(x) { const r = await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true, userGesture: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result?.value; }
async function q(x) { return JSON.parse(await ev(`JSON.stringify(${x})`)); }
async function waitFor(x, t = 15000) { const s = Date.now(); while (Date.now() - s < t) { try { if (await ev(x)) return true; } catch { /* navigating */ } await sleep(150); } throw new Error('waitFor ' + x); }
async function click(sel) { const p = await ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`); if (!p) throw new Error('no ' + sel); for (const [type, buttons] of [['mouseMoved', 0], ['mousePressed', 1], ['mouseReleased', 0]]) await send('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: type === 'mouseMoved' ? undefined : 'left', buttons, clickCount: 1 }); await sleep(450); }
async function shot(name) { const s = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(resolve(ROOT, 'screenshots', name), Buffer.from(s.data, 'base64')); console.log(`  · 截图 ${name}`); }

let server = null, chrome = null;
try {
  server = spawn(process.execPath, ['serve.mjs', String(PORT)], { cwd: ROOT, stdio: 'ignore' });
  for (let i = 0; i < 80; i++) { try { const r = await fetch(`http://127.0.0.1:${PORT}/?ui=buttons`); if (r.ok) break; } catch { /* retry */ } await sleep(120); }
  chrome = spawn(process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', '--hide-scrollbars', '--no-first-run', '--disable-background-networking', '--disable-sync', '--disable-extensions', '--force-color-profile=srgb', '--enable-unsafe-swiftshader', '--mute-audio', `--remote-debugging-port=${cdpPort}`, `--user-data-dir=${profile}`, '--window-size=1440,900', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  let info; for (let i = 0; i < 100; i++) { try { info = await (await fetch(`http://127.0.0.1:${cdpPort}/json/version`)).json(); break; } catch { await sleep(150); } }
  if (!info) throw new Error('Chrome 未启动');
  const target = await (await fetch(`http://127.0.0.1:${cdpPort}/json/new?about:blank`, { method: 'PUT' })).json();
  ws = new WebSocket(target.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); return; }
    if (m.method === 'Runtime.consoleAPICalled') { const s = (m.params.args || []).map((a) => a.value ?? a.description ?? '').join(' '); if (m.params.type === 'error') errors.push(s); else if (m.params.type === 'warning') warnings.push(s); return; }
    if (m.method === 'Runtime.exceptionThrown') { errors.push('EXC ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text)); return; }
    if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') errors.push('LOG ' + m.params.entry.text);
  };
  await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => { const o = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { if (/webgl/i.test(String(t))) return null; return o.call(this, t, ...a); }; })();` });
  await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/?ui=buttons` });
  await waitFor('window.__QILAN__ && window.__QILAN__.screen === "title"'); await sleep(2300);
  check('WebGL 被禁时标题仍显示（CSS 场景 fallback 可见）', await q('!document.querySelector("#title-fallback").hidden && document.body.classList.contains("no-title-webgl") && window.__QILAN__.titleInfo && window.__QILAN__.titleInfo.ok === false'));
  check('启动幕已退场；标题主按钮/导航可点', await q('document.querySelector("#boot-veil").hidden && document.querySelector("#btn-primary").getBoundingClientRect().width > 50'));
  await shot('34-fallback-title.png');
  await click('#btn-primary'); await waitFor('window.__QILAN__.screen === "game"', 12000); await sleep(1300);
  check('无 WebGL 仍能进入新局并弹到馆帖', await q('window.__QILAN__.modal === "intro" && window.__QILAN__.worldFailed === true'));
  if ((await q('window.__QILAN__.modal')) === 'intro') await click('[data-action="intro-done"]');
  await waitFor('window.__QILAN__.modal === null', 5000); await sleep(500);
  check('CSS 浮岛 fallback 可见；七窗底栏仍完整可用', await q('!document.querySelector("#world-fallback").hidden && document.querySelectorAll(".dock-loc").length === 7'));
  await shot('35-fallback-game.png');
  await click('.dock-loc[data-location="heart"]'); await waitFor('window.__QILAN__.panel === "heart"', 5000); await sleep(400);
  check('回退模式下潮窗侧栏照常打开与操作（潮心馆）', await q('window.__QILAN__.panel === "heart" && document.querySelectorAll(".slot-card").length === 3'));

  // ── 第二程：默认 scene（不带 ?ui=buttons）+ WebGL 被禁 → 进入游戏时自动临时打开备选界面 ──
  await ev('localStorage.clear()');
  await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/` });
  await waitFor('window.__QILAN__ && window.__QILAN__.screen === "title"'); await sleep(2300);
  check('默认 scene + WebGL 被禁：标题场景实体可见（铜环），旧标题导航隐藏', await q('document.body.dataset.uiMode === "scene" && !!document.querySelector("[data-entity=title-ring]") && getComputedStyle(document.querySelector(".title-nav")).display === "none"'));
  await click('[data-entity="title-ring"]'); await waitFor('window.__QILAN__.screen === "game"', 12000); await sleep(1400);
  check('默认 scene 进入游戏：世界失败 → 自动临时打开备选界面（data-ui-mode=buttons / HUD 与七窗底栏回来）', await q('window.__QILAN__.worldFailed === true && document.body.dataset.uiMode === "buttons" && getComputedStyle(document.querySelector(".hud-actions")).display !== "none" && document.querySelectorAll(".dock-loc").length === 7'));
  check('自动回退不写偏好：meta.settings.uiButtons 仍为 false（下次仍是 scene）', await q('window.__QILAN__.meta.settings.uiButtons === false'));
  if ((await q('window.__QILAN__.modal')) === 'intro') await click('[data-action="intro-done"]');
  await waitFor('window.__QILAN__.modal === null', 5000); await sleep(600);
  await shot('69-fallback-auto-scene.png');
  check(`回退模式 console error = 0（降级 warn ${warnings.length} 条，不阻断）`, errors.length === 0, errors.slice(0, 3).join(' | '));
  const report = { ranAt: new Date().toISOString(), checks, failed, errors, warnings, screenshots: ['34-fallback-title.png', '35-fallback-game.png', '69-fallback-auto-scene.png'] };
  writeFileSync(resolve(ROOT, 'docs', 'qa-fallback-results.json'), JSON.stringify(report, null, 2));
  console.log(`\n${failed ? `✗ fallback QA 有 ${failed} 项失败` : `✓ fallback QA 全部通过：${checks.length} 项检查，3 张截图，0 console error`}`);
  process.exitCode = failed ? 1 : 0;
} catch (e) {
  console.error('QA fallback 中断：', e); process.exitCode = 1;
} finally {
  try { ws?.close(); } catch { /* ignore */ }
  try { chrome?.kill('SIGKILL'); } catch { /* ignore */ }
  try { server?.kill('SIGKILL'); } catch { /* ignore */ }
  try { rmSync(profile, { recursive: true, force: true }); } catch { /* ignore */ }
  setTimeout(() => process.exit(process.exitCode || 0), 150);
}
