#!/usr/bin/env node
// 移动端（390×844，触屏）验收：标题 → 事件 → 主屏 → 墟市 → 图志，真实触摸事件 + 无横向溢出。
// 用法：node scripts/qa-mobile.mjs（先 ./run.sh）

import { spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const BASE = process.env.JINREN_URL || 'http://127.0.0.1:8799';
const PORT = 9370;
const PROFILE = '/tmp/jinren-qa-mobile-profile';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let proc; let ws; let seq = 0; const pending = new Map(); const errors = []; const checks = [];
function send(m, p = {}) { return new Promise((res, rej) => { const id = ++seq; pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method: m, params: p })); setTimeout(() => { if (pending.has(id)) { pending.delete(id); rej(new Error('timeout ' + m)); } }, 30000); }); }
async function ev(expression) { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result?.value; }
function ok(c, label, extra = '') { checks.push({ label, pass: !!c }); console.log(`${c ? '  ok' : '  FAIL'}  ${label}${extra ? ' — ' + extra : ''}`); if (!c) process.exitCode = 1; }
async function shot(name) { const s = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(resolve(ROOT, 'screenshots', name), Buffer.from(s.data, 'base64')); }
async function waitFor(sel, timeout = 6000) { const t = Date.now(); while (Date.now() - t < timeout) { if (await ev(`!!document.querySelector(${JSON.stringify(sel)})`)) return true; await sleep(100); } return false; }
async function waitGone(sel, timeout = 4000) { const t = Date.now(); while (Date.now() - t < timeout) { if (!(await ev(`!!document.querySelector(${JSON.stringify(sel)})`))) return true; await sleep(100); } return false; }
async function tap(sel, wait = 380, label = '') {
  const info = await ev(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return {e:'missing'}; if (el.disabled) return {e:'disabled'}; el.scrollIntoView({block:'center', inline:'center'}); const r = el.getBoundingClientRect(); return {x:r.left+r.width/2, y:r.top+r.height/2, w:r.width, h:r.height, text:(el.innerText||'').replace(/\\s+/g,' ').slice(0,36)}; })()`);
  if (info.e) throw new Error(`tap ${label || sel}: ${info.e}`);
  if (info.x < 0 || info.y < 0 || info.x > 390 || info.y > 844) throw new Error(`tap ${label || sel}: outside viewport (${info.x},${info.y})`);
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: info.x, y: info.y, id: 1, radiusX: 4, radiusY: 4, force: 1 }] });
  await sleep(55);
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await sleep(wait);
  return info.text;
}
async function overflow() { return ev(`({w:innerWidth, sw:document.documentElement.scrollWidth, bodySw:document.body.scrollWidth, modalSw:document.querySelector('#modal-root:not([hidden]) .modal-panel')?.scrollWidth || 0, modalCw:document.querySelector('#modal-root:not([hidden]) .modal-panel')?.clientWidth || 0})`); }
async function checkOverflow(label) { const o = await overflow(); ok(o.sw <= o.w + 1, `${label}：无横向溢出`, `scrollWidth ${o.sw} / ${o.w}`); if (o.modalSw) ok(o.modalSw <= o.modalCw + 2, `${label}：弹层无横向溢出`, `${o.modalSw}/${o.modalCw}`); }

async function main() {
  rmSync(PROFILE, { recursive: true, force: true }); mkdirSync(PROFILE, { recursive: true });
  const h = await fetch(BASE + '/').catch(() => null);
  if (!h || !h.ok) throw new Error(`无法访问 ${BASE}；请先 ./run.sh`);
  proc = spawn(CHROME, ['--headless=new', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--disable-component-update', '--disable-sync', '--disable-extensions', '--force-color-profile=srgb', '--enable-unsafe-swiftshader', `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`, '--window-size=390,844', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  let info = null; for (let i = 0; i < 80; i++) { try { info = await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json(); break; } catch { await sleep(150); } }
  const target = await (await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: 'PUT' })).json();
  ws = new WebSocket(target.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); if (m.error) p.rej(new Error(m.error.message)); else p.res(m.result); } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push((m.params.args || []).map((a) => a.value ?? a.description ?? '').join(' ')); else if (m.method === 'Runtime.exceptionThrown') errors.push('EXC: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text)); };
  await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
  await send('Page.navigate', { url: BASE + '/?qa=mobile' }); await sleep(5000);

  console.log('\n[1] 移动端标题页');
  ok(await waitFor('.title-screen:not([hidden])'), '标题页显示');
  ok(await ev(`document.querySelector('#screen-title').classList.contains('is-planet-ready')`), '标题星球点亮');
  await checkOverflow('标题页');
  await shot('23-mobile-title.png');

  console.log('\n[2] 触摸：开犁信 → 旬首事件 → 主屏');
  await tap('[data-action="new-year"]', 700, '接过穗印');
  ok(await waitFor('.intro-modal'), '开犁信弹层出现');
  await checkOverflow('开犁信');
  await tap('[data-action="intro-done"]', 650, '去田里');
  ok(await waitFor('.event-modal'), '事件弹层出现');
  ok(await ev(`document.querySelectorAll('.choice-btn').length === 3`), '事件有 3 个选项');
  await checkOverflow('事件弹层');
  await shot('24-mobile-event.png');
  await tap('.choice-btn', 500, '第一项');
  ok(await waitFor('.event-modal--result'), '触摸选择得到结果页');
  await checkOverflow('事件结果');
  await tap('#modal-root [data-action="close-modal"]', 700, '回到田里');
  ok(await waitGone('#modal-root:not([hidden])'), '返回主屏');
  ok(await ev(`!document.querySelector('#screen-game').classList.contains('is-farm-fallback')`), '主屏 3D 可用');
  ok(await ev(`document.querySelectorAll('.scene-pin:not(.is-hidden)').length >= 4`), '3D 地名 pin 可见', String(await ev(`document.querySelectorAll('.scene-pin:not(.is-hidden)').length`)));
  ok(await ev(`getComputedStyle(document.querySelector('#left-rail')).display === 'none'`), '移动端左侧岁计隐藏');
  ok(await ev(`getComputedStyle(document.querySelector('.mobile-hud')).display !== 'none'`), '移动端岁计速览显示');
  ok(await ev(`document.querySelector('#action-panel').getBoundingClientRect().height > 350`), '底部行止纸卡（bottom sheet）在');
  await checkOverflow('主屏');
  await shot('25-mobile-game.png');

  console.log('\n[3] 触摸：田块与播种弹层');
  // 田块按钮在纸卡内滚动可见
  await tap('.field-head[data-field="upper"]', 600, '上堰田');
  ok(await ev(`!!document.querySelector('.field-card[data-field="upper"].is-selected')`), '触摸选中上堰田');
  await tap('[data-action="open-sow"][data-field="upper"]', 550, '选种播种');
  ok(await waitFor('.crop-modal'), '播种弹层打开');
  await checkOverflow('播种弹层');
  await tap('.crop-modal .modal-close', 400, '关闭播种');
  ok(await waitGone('.crop-modal'), '播种弹层关闭');

  console.log('\n[4] 墟市与图志');
  await tap('[data-action="tab"][data-tab="market"]', 500, '墟市');
  ok(await ev(`document.querySelector('.tab-btn.is-active')?.dataset.tab === 'market'`), '触摸切到墟市');
  ok(await ev(`document.querySelectorAll('.price-row').length === 5`), '五行粮价');
  await checkOverflow('墟市');
  await shot('26-mobile-market.png');
  await tap('.price-row[data-crop="wheat"]', 500, '金穗麦交易');
  ok(await waitFor('.trade-modal'), '交易弹层打开');
  await checkOverflow('交易弹层');
  await tap('.trade-modal .modal-close', 350);
  await waitGone('.trade-modal');
  // 图志
  await tap('#topbar [data-action="open-codex"]', 700, '图志');
  ok(await waitFor('.codex-shell'), '图志打开');
  await checkOverflow('图志');
  await tap('[data-action="codex-chapter"][data-chapter="home"]', 700, '第三章');
  ok(await waitFor('.codex-map .jin-map'), '舆图渲染');
  await checkOverflow('图志·长明庄');
  await shot('27-mobile-codex.png');
  await tap('#modal-root .modal-close', 400);
  ok(await waitGone('.codex-shell'), '图志关闭');

  console.log('\n[5] 控制台 / 异常');
  ok(errors.length === 0, '浏览器控制台 0 error / 0 exception', errors.slice(0, 3).join(' | '));
  const failed = checks.filter((c) => !c.pass);
  console.log(`\n检查：${checks.length - failed.length}/${checks.length} 通过`);
  if (failed.length) throw new Error('失败：' + failed.map((f) => f.label).join('; '));
  if (errors.length) throw new Error(errors.slice(0, 3).join(' | '));
  console.log('✓ 移动端 QA 通过：390×844 触摸全流程无横向溢出、无报错。');
}
main().catch((e) => { console.error('\n✗ 移动端 QA 失败：', e?.message || e); if (errors.length) console.error(errors.slice(0, 5)); }).finally(() => { try { proc?.kill('SIGKILL'); } catch {} setTimeout(() => process.exit(process.exitCode || 0), 200); });
