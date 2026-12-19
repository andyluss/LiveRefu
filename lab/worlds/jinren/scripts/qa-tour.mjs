#!/usr/bin/env node
// 截图巡游（真实鼠标；给 README / 验收用的界面组图）。
// 用法：node scripts/qa-tour.mjs（先 ./run.sh）
// 产出：screenshots/07-field-selected.png, 08-crop-picker.png, 10-heart-modal.png,
//       11-market.png, 12-trade.png, 13-forward.png, 14-society.png, 15-dossier.png,
//       16-codex-star.png, 17-codex-map.png, 18-help.png

import { spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const BASE = process.env.JINREN_URL || 'http://127.0.0.1:8799';
const PORT = 9375;
const PROFILE = '/tmp/jinren-qa-tour-profile';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let proc; let ws; let seq = 0; const pending = new Map(); const errors = []; const checks = [];
function send(m, p = {}) { return new Promise((res, rej) => { const id = ++seq; pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method: m, params: p })); setTimeout(() => { if (pending.has(id)) { pending.delete(id); rej(new Error('timeout ' + m)); } }, 30000); }); }
async function ev(expression) { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result?.value; }
function ok(c, label, extra = '') { checks.push({ label, pass: !!c }); console.log(`${c ? '  ok' : '  FAIL'}  ${label}${extra ? ' — ' + extra : ''}`); if (!c) process.exitCode = 1; }
async function waitFor(sel, timeout = 6000) { const t = Date.now(); while (Date.now() - t < timeout) { if (await ev(`!!document.querySelector(${JSON.stringify(sel)})`)) return true; await sleep(100); } return false; }
async function waitGone(sel, timeout = 4000) { const t = Date.now(); while (Date.now() - t < timeout) { if (!(await ev(`!!document.querySelector(${JSON.stringify(sel)})`))) return true; await sleep(100); } return false; }
async function realClick(sel, wait = 380) {
  const info = await ev(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return {e:'missing'}; if (el.disabled) return {e:'disabled'}; el.scrollIntoView({block:'center', inline:'center'}); const r = el.getBoundingClientRect(); return {x:r.left+r.width/2, y:r.top+r.height/2}; })()`);
  if (info.e) throw new Error(`realClick ${sel}: ${info.e}`);
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: info.x, y: info.y });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: info.x, y: info.y, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: info.x, y: info.y, button: 'left', clickCount: 1 });
  await sleep(wait);
}
async function shot(name) { const s = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(resolve(ROOT, 'screenshots', name), Buffer.from(s.data, 'base64')); console.log('  shot', name); }

async function main() {
  mkdirSync(resolve(ROOT, 'screenshots'), { recursive: true });
  rmSync(PROFILE, { recursive: true, force: true }); mkdirSync(PROFILE, { recursive: true });
  const h = await fetch(BASE + '/').catch(() => null); if (!h || !h.ok) throw new Error(`无法访问 ${BASE}；请先 ./run.sh`);
  proc = spawn(CHROME, ['--headless=new', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--disable-component-update', '--disable-sync', '--disable-extensions', '--force-color-profile=srgb', '--enable-unsafe-swiftshader', `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`, '--window-size=1440,900', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  let info = null; for (let i = 0; i < 80; i++) { try { info = await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json(); break; } catch { await sleep(150); } }
  const target = await (await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: 'PUT' })).json();
  ws = new WebSocket(target.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); if (m.error) p.rej(new Error(m.error.message)); else p.res(m.result); } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push((m.params.args || []).map((a) => a.value ?? a.description ?? '').join(' ')); else if (m.method === 'Runtime.exceptionThrown') errors.push('EXC: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text)); };
  await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: BASE + '/?qa=tour' }); await sleep(4800);

  await realClick('[data-action="new-year"]', 650); await waitFor('.intro-modal');
  await realClick('[data-action="intro-done"]', 550); await waitFor('.event-modal');
  await realClick('[data-action="event-choice"][data-choice="oldway"]', 500); await waitFor('.event-modal--result');
  await realClick('#modal-root [data-action="close-modal"]', 750);
  await waitFor('.scene-pin:not(.is-hidden)', 4000);

  console.log('\n[1] 3D 地名 pin：去金桥墟 → 回田垄');
  await realClick('.scene-pin--market', 1000);
  ok(await ev(`document.querySelector('.tab-btn.is-active')?.dataset.tab === 'market'`), '点「墟」pin → 切到墟市');
  ok(await ev(`document.querySelector('.scene-place-btn')?.innerText.includes('金桥墟')`), '场景条显示当前地点');
  ok(await ev(`document.querySelector('.scene-pin--market').classList.contains('is-active')`), '当前 pin 高亮');
  await realClick('.scene-place-btn', 900);
  ok(await ev(`document.querySelector('.scene-place-btn')?.innerText.includes('全景')`), '点场景条回全景');
  await realClick('[data-action="tab"][data-tab="fields"]', 450);

  console.log('\n[2] 田块选中 → 播种弹层');
  await realClick('.field-head[data-field="upper"]', 1000);
  ok(await ev(`!!document.querySelector('.field-card[data-field="upper"].is-selected')`), '上堰田选中展开');
  await shot('07-field-selected.png');
  await realClick('[data-action="open-sow"][data-field="upper"]', 550);
  ok(await waitFor('.crop-modal'), '播种弹层打开');
  await shot('08-crop-picker.png');
  await realClick('.crop-modal .modal-close', 400);

  console.log('\n[3] 灯下 → 墟市 → 青穗契 → 乡情 → 人物志');
  await realClick('[data-action="tab"][data-tab="heart"]', 450);
  await realClick('[data-action="heart"][data-heart="ma"]', 550);
  ok(await waitFor('.heart-modal'), '灯下场景打开');
  await shot('10-heart-modal.png');
  await realClick('#modal-root [data-action="close-modal"]', 400);

  await realClick('[data-action="tab"][data-tab="market"]', 450);
  await realClick('[data-action="trade"][data-crop="wheat"]', 500);
  ok(await waitFor('.trade-modal'), '交易弹层打开');
  await shot('12-trade.png');
  await realClick('.trade-modal .modal-close', 400);
  await realClick('[data-action="open-forward-confirm"][data-qty="10"]', 550);
  ok(await waitFor('.forward-modal'), '青穗契确认弹层打开');
  await shot('13-forward.png');
  await realClick('.forward-modal .modal-close', 400);
  await shot('11-market.png');

  await realClick('[data-action="tab"][data-tab="society"]', 500);
  ok(await ev(`document.querySelectorAll('.people-row').length === 6`), '乡情显示六人');
  await shot('14-society.png');
  await realClick('[data-action="open-dossier"][data-kind="person"][data-id="ma"]', 500);
  ok(await waitFor('.dossier-modal'), '人物志打开');
  await shot('15-dossier.png');
  await realClick('.dossier-modal .modal-close', 400);

  console.log('\n[4] 图志 / 农事手册');
  await realClick('#topbar [data-action="open-codex"]', 650);
  await waitFor('.codex-shell');
  await shot('16-codex-star.png');
  await realClick('[data-action="codex-chapter"][data-chapter="home"]', 800);
  ok(await waitFor('.codex-map .jin-map'), '图志长明庄舆图');
  await shot('17-codex-map.png');
  await realClick('#modal-root .modal-close', 450);

  await realClick('#topbar [data-action="open-menu"]', 500);
  await waitFor('.menu-modal');
  await realClick('.menu-row[data-action="open-help"]', 550);
  ok(await waitFor('.help-modal'), '农事手册打开');
  await shot('18-help.png');
  await realClick('#modal-root .modal-close', 400); // 回菜单
  await realClick('#modal-root .modal-close', 350);

  ok(errors.length === 0, '控制台 0 error / 0 exception', errors.slice(0, 3).join(' | '));
  const failed = checks.filter((c) => !c.pass);
  console.log(`\n检查：${checks.length - failed.length}/${checks.length} 通过`);
  if (failed.length) throw new Error(failed.map((f) => f.label).join('; '));
  console.log('✓ 截图巡游通过。');
}
main().catch((e) => { console.error('\n✗ 巡游失败：', e?.message || e); if (errors.length) console.error(errors.slice(0, 5)); }).finally(() => { try { proc?.kill('SIGKILL'); } catch {} setTimeout(() => process.exit(process.exitCode || 0), 200); });
