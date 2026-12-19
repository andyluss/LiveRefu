#!/usr/bin/env node
// 墟市专项浏览器验收：真实鼠标完成 卖粮 / 青穗契 / 借还 / 农资 / 义仓 / 买粮，读 localStorage 校验状态。
// 用法：node scripts/qa-market.mjs（先 ./run.sh）

import { spawn } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const BASE = process.env.JINREN_URL || 'http://127.0.0.1:8799';
const PORT = 9381;
const PROFILE = '/tmp/jinren-qa-market-profile';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let proc; let ws; let seq = 0; const pending = new Map(); const errors = []; const checks = [];
function send(m, p = {}) { return new Promise((res, rej) => { const id = ++seq; pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method: m, params: p })); setTimeout(() => { if (pending.has(id)) { pending.delete(id); rej(new Error('timeout ' + m)); } }, 30000); }); }
async function ev(expression) { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result?.value; }
function ok(c, label, extra = '') { checks.push({ label, pass: !!c }); console.log(`${c ? '  ok' : '  FAIL'}  ${label}${extra ? ' — ' + extra : ''}`); if (!c) process.exitCode = 1; }
async function waitFor(sel, timeout = 6000) { const t = Date.now(); while (Date.now() - t < timeout) { if (await ev(`!!document.querySelector(${JSON.stringify(sel)})`)) return true; await sleep(100); } return false; }
async function realClick(sel, wait = 400) {
  const info = await ev(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return {e:'missing'}; if (el.disabled) return {e:'disabled'}; el.scrollIntoView({block:'center', inline:'center'}); const r = el.getBoundingClientRect(); return {x:r.left+r.width/2, y:r.top+r.height/2}; })()`);
  if (info.e) throw new Error(`realClick ${sel}: ${info.e}`);
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: info.x, y: info.y });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: info.x, y: info.y, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: info.x, y: info.y, button: 'left', clickCount: 1 });
  await sleep(wait);
}
const state = async () => JSON.parse(await ev(`localStorage.getItem('jinren.save.v1')`)).state;

async function main() {
  rmSync(PROFILE, { recursive: true, force: true }); mkdirSync(PROFILE, { recursive: true });
  const h = await fetch(BASE + '/').catch(() => null); if (!h || !h.ok) throw new Error(`无法访问 ${BASE}；请先 ./run.sh`);
  proc = spawn(CHROME, ['--headless=new', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--disable-component-update', '--disable-sync', '--disable-extensions', '--force-color-profile=srgb', '--enable-unsafe-swiftshader', `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`, '--window-size=1440,900', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  let info = null; for (let i = 0; i < 80; i++) { try { info = await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json(); break; } catch { await sleep(150); } }
  const target = await (await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: 'PUT' })).json();
  ws = new WebSocket(target.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); if (m.error) p.rej(new Error(m.error.message)); else p.res(m.result); } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push((m.params.args || []).map((a) => a.value ?? a.description ?? '').join(' ')); else if (m.method === 'Runtime.exceptionThrown') errors.push('EXC: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text)); };
  await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: BASE + '/?qa=market' }); await sleep(4400);

  await realClick('[data-action="new-year"]', 600); await waitFor('.intro-modal');
  await realClick('[data-action="intro-done"]', 500); await waitFor('.event-modal');
  await realClick('[data-action="event-choice"][data-choice="oldway"]', 450); await waitFor('.event-modal--result');
  await realClick('#modal-root [data-action="close-modal"]', 450);
  await realClick('[data-action="tab"][data-tab="market"]', 450);

  console.log('\n[1] 现货卖出');
  await realClick('[data-action="trade"][data-crop="wheat"]', 450); await waitFor('.trade-modal');
  ok(await ev(`document.querySelector('.trade-head .modal-title')?.innerText === '金穗麦'`), '交易弹层显示金穗麦');
  await realClick('.trade-modal .btn-primary', 650);
  let s = await state();
  ok(!(await ev(`!!document.querySelector('.trade-modal')`)), '成交后交易弹层关闭');
  ok(s.inventory.wheat === 4, '卖 1 担后仓里金穗麦 4 担', String(s.inventory.wheat));
  ok(s.cash === 78 + Math.round(6.48), '入账 6 券（6.48 四舍五入）', String(s.cash));
  ok((await ev(`document.querySelector('#toast')?.innerText || ''`)).includes('卖出'), 'toast 回执写出卖出');

  console.log('\n[2] 青穗契（真实确认弹层）');
  await realClick('[data-action="open-forward-confirm"][data-qty="10"]', 500); await waitFor('.forward-modal');
  ok(await ev(`document.querySelector('.forward-modal')?.innerText.includes('7.08')`), '确认弹层显示第 1 候锁价 7.08');
  await realClick('.forward-modal [data-action="confirm-forward"]', 650);
  s = await state();
  ok(s.contracts.length === 1 && s.contracts[0].qty === 10, '签下 10 担青穗契');
  ok(s.contracts[0].price === 7.08 && s.contracts[0].advance === 14, '锁价 7.08 / 定金 14 券', `${s.contracts[0].price}/${s.contracts[0].advance}`);
  ok(s.macro.crisisRisk === 40, '墟市签 10 担：金潮风险 38 → 40', String(s.macro.crisisRisk));
  ok(s.cash === 84 + 14, '定金 14 券入账', String(s.cash));
  ok(!(await ev(`!!document.querySelector('.forward-modal')`)), '确认后弹层关闭');

  console.log('\n[3] 青苗贷借还');
  await realClick('[data-action="borrow"][data-amount="20"]', 450);
  s = await state();
  ok(s.debt === 68 && s.cash === 118, '借 20：债 68，现金 118', `债 ${s.debt} / 现 ${s.cash}`);
  await realClick('[data-action="repay"][data-amount="10"]', 450);
  s = await state();
  ok(s.debt === 58 && s.cash === 108, '还 10：债 58，现金 108', `债 ${s.debt} / 现 ${s.cash}`);

  console.log('\n[4] 农资铺与义仓');
  await realClick('[data-action="buy-newseed"][data-qty="4"]', 450);
  s = await state();
  ok(s.newSeed === 4 && Math.abs(s.cash - 100.8) < 1e-9, '买 4 升金穗九号：7.2 券', `新种 ${s.newSeed} / 现 ${s.cash}`);
  await realClick('[data-action="donate"]', 500);
  s = await state();
  ok(s.inventory.wheat === 2 && s.macro.reserve === 10, '捐 2 担麦：仓 2 担 / 义仓 10 担', `${s.inventory.wheat}/${s.macro.reserve}`);
  ok(s.reputation === 52 && s.factions.council === 53 && s.village === 56, '捐粮：乡望 52 / 灶议 53 / 乡暖 56');
  ok(s.macro.crisisRisk === 38, '捐粮：金潮风险 40 → 38', String(s.macro.crisisRisk));

  console.log('\n[5] 买粮（切换买入 / 数量）');
  await realClick('[data-action="trade"][data-crop="bean"]', 450); await waitFor('.trade-modal');
  await realClick('[data-action="trade-mode"][data-mode="buy"]', 400);
  ok(await ev(`document.querySelector('.trade-tab.is-active')?.dataset.mode === 'buy'`), '交易弹层切到买入');
  await realClick('[data-action="trade-qty"][data-qty="2"]', 350);
  await realClick('.trade-modal .btn-primary', 650);
  s = await state();
  ok(s.inventory.bean === 3.8, '买入 2 担豆青：1.8 → 3.8 担', String(s.inventory.bean));
  const expectedCash = Math.round((100.8 - Math.round(2 * 5.71)) * 10) / 10;
  ok(Math.abs(s.cash - expectedCash) < 1e-9, '买 2 担豆青按 5.71 券/担扣款', `${s.cash} ≈ ${expectedCash}`);
  ok(await ev(`JSON.parse(localStorage.getItem('jinren.save.v1')).state.cash > 0`), '存档仍是合法状态');

  console.log('\n[6] 控制台 / 异常');
  ok(errors.length === 0, '浏览器控制台 0 error / 0 exception', errors.slice(0, 3).join(' | '));
  const failed = checks.filter((c) => !c.pass);
  console.log(`\n检查：${checks.length - failed.length}/${checks.length} 通过`);
  if (failed.length) throw new Error(failed.map((f) => f.label).join('; '));
  if (errors.length) throw new Error(errors.slice(0, 3).join(' | '));
  console.log('✓ 墟市专项 QA 通过。');
}
main().catch((e) => { console.error('\n✗ 墟市 QA 失败：', e?.message || e); if (errors.length) console.error(errors.slice(0, 5)); }).finally(() => { try { proc?.kill('SIGKILL'); } catch {} setTimeout(() => process.exit(process.exitCode || 0), 200); });
