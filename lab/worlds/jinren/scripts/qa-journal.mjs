#!/usr/bin/env node
// 图志 → 手记 入口回归：标题页不显示死按钮（改为说明）；游戏内点击左下角「翻看这一年的手记」真正打开手记，关掉后回到原图志章节。
// 用法：node scripts/qa-journal.mjs（先 ./run.sh）

import { spawn } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const BASE = process.env.JINREN_URL || 'http://127.0.0.1:8799';
const PORT = 9396;
const PROFILE = '/tmp/jinren-qa-journal-profile';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let proc; let ws; let seq = 0; const pending = new Map(); const errors = []; const checks = [];
function send(m, p = {}) { return new Promise((res, rej) => { const id = ++seq; pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method: m, params: p })); setTimeout(() => { if (pending.has(id)) { pending.delete(id); rej(new Error('timeout ' + m)); } }, 30000); }); }
async function ev(expression) { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result?.value; }
function ok(c, label, extra = '') { checks.push({ label, pass: !!c }); console.log(`${c ? '  ok' : '  FAIL'}  ${label}${extra ? ' — ' + extra : ''}`); if (!c) process.exitCode = 1; }
async function waitFor(sel, timeout = 6000) { const t = Date.now(); while (Date.now() - t < timeout) { if (await ev(`!!document.querySelector(${JSON.stringify(sel)})`)) return true; await sleep(100); } return false; }
async function waitGone(sel, timeout = 4000) { const t = Date.now(); while (Date.now() - t < timeout) { if (!(await ev(`!!document.querySelector(${JSON.stringify(sel)})`))) return true; await sleep(100); } return false; }
async function realClick(sel, wait = 400) {
  const info = await ev(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return {e:'missing'}; if (el.disabled) return {e:'disabled'}; el.scrollIntoView({block:'center', inline:'center', behavior:'instant'}); const r = el.getBoundingClientRect(); return {x:r.left+r.width/2, y:r.top+r.height/2, text:(el.innerText||'').replace(/\\s+/g,' ').slice(0,40)}; })()`);
  if (info.e) throw new Error(`realClick ${sel}: ${info.e}`);
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: info.x, y: info.y });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: info.x, y: info.y, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: info.x, y: info.y, button: 'left', clickCount: 1 });
  await sleep(wait);
  return info.text;
}
const panelInfo = () => ev(`(() => { const p = document.querySelector('#modal-root:not([hidden]) .modal-panel'); if (!p) return null; return { codex: !!p.querySelector('.codex-shell'), journal: !!p.querySelector('.journal-modal'), title: p.querySelector('.modal-title, .codex-chapter-head h1')?.innerText || '', chapter: p.querySelector('.codex-nav-btn.is-active')?.dataset.chapter || '', entries: p.querySelectorAll('.journal-entry').length }; })()`);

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
  await send('Page.navigate', { url: BASE + '/?qa=journal' }); await sleep(4500);

  console.log('\n[1] 标题页图志：不出现点了没用的手记按钮');
  await realClick('.title-nav-btn[data-action="open-codex"]', 700); await waitFor('.codex-shell');
  ok(await ev(`!!document.querySelector('.codex-shell')`), '标题页图志打开');
  ok(await ev(`!document.querySelector('.codex-nav-foot [data-action="open-journal"]')`), '标题页图志没有可点的「翻看这一年的手记」按钮');
  ok(await ev(`!!document.querySelector('.codex-nav-foot-note')`), '标题页图志显示替代说明');
  const note = await ev(`document.querySelector('.codex-nav-foot-note')?.innerText || ''`);
  ok(note.includes('开犁之后') && note.includes('手记'), '说明写明：开犁之后手记才会落在这里', note.replace(/\s+/g, ' '));
  ok(await ev(`document.querySelectorAll('.codex-nav-foot .text-link').length === 0`), '左下角无 tab 可点的死链接');
  ok(errors.length === 0, '标题页图志阶段无 console error / 异常', errors.slice(0, 2).join(' | '));
  await realClick('#modal-root .modal-close', 400); await waitGone('.codex-shell');

  console.log('\n[2] 游戏内图志：左下角「翻看这一年的手记」真正打开手记');
  await realClick('[data-action="new-year"]', 650); await waitFor('.intro-modal');
  await realClick('[data-action="intro-done"]', 550); await waitFor('.event-modal');
  await realClick('[data-action="event-choice"][data-choice="oldway"]', 500); await waitFor('.event-modal--result');
  await realClick('#modal-root [data-action="close-modal"]', 650);
  await realClick('#topbar [data-action="open-codex"]', 700); await waitFor('.codex-shell');
  await realClick('.codex-nav-btn[data-chapter="home"]', 600);
  ok(await ev(`document.querySelector('.codex-nav-btn.is-active')?.dataset.chapter === 'home'`), '游戏内图志切到 03 长明庄（记录返回章节）');
  ok(await ev(`!!document.querySelector('.codex-nav-foot [data-action="open-journal"]')`), '游戏内图志左下角有「翻看这一年的手记」按钮');
  const before = await panelInfo();
  await realClick('.codex-nav-foot [data-action="open-journal"]', 700);
  ok(await waitFor('.journal-modal', 3000), '点击后打开手记弹层');
  const after = await panelInfo();
  ok(after && after.journal === true && after.codex === false, '当前弹层是手记，不是又一个图志', JSON.stringify(after && { codex: after.codex, journal: after.journal }));
  ok(after && after.title === '这一年的手记', '手记标题正确', after && after.title);
  ok(after && after.entries >= 2, '手记已有开局/事件条目', String(after && after.entries));
  ok(await ev(`document.querySelectorAll('.journal-modal .journal-entry').length === ${after ? after.entries : -1}`), '手记列表条目数一致');
  ok(errors.length === 0, '打开手记无 console error / 异常', errors.slice(0, 2).join(' | '));

  // v1.0.4：关闭按钮（右上绝对定位）与「抄下这一年」不能再重叠；桌面 + 390 触屏都检查。
  const overlapInfo = () => ev(`(() => {
    const c = document.querySelector('.journal-modal .modal-close')?.getBoundingClientRect();
    const b = document.querySelector('.journal-modal [data-action="download-journal"]')?.getBoundingClientRect();
    if (!c || !b) return null;
    const overlap = !(c.right <= b.left || b.right <= c.left || c.bottom <= b.top || b.bottom <= c.top);
    return { overlap, close: [Math.round(c.left), Math.round(c.top), Math.round(c.width), Math.round(c.height)], btn: [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)], vw: innerWidth, sw: document.documentElement.scrollWidth };
  })()`);
  const ovD = await overlapInfo();
  ok(ovD && ovD.overlap === false, '1440×900：关闭按钮与「抄下这一年」不重叠', ovD ? `close ${ovD.close.join(',')} / btn ${ovD.btn.join(',')}` : '');
  ok(ovD && ovD.btn[2] > 40 && ovD.btn[1] > 0 && ovD.btn[1] + ovD.btn[3] < 900, '桌面端「抄下这一年」在弹层底部可见、可点');
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await sleep(550);
  const ovM = await overlapInfo();
  ok(ovM && ovM.overlap === false, '390×844：关闭按钮与「抄下这一年」不重叠', ovM ? `close ${ovM.close.join(',')} / btn ${ovM.btn.join(',')}` : '');
  ok(ovM && ovM.sw <= ovM.vw + 1, '390×844：手记弹层无横向溢出', ovM ? `${ovM.sw}/${ovM.vw}` : '');
  ok(ovM && ovM.btn[1] > 0 && ovM.btn[1] + ovM.btn[3] < 844, '390×844：底部「抄下这一年」在视口内');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await sleep(450);

  console.log('\n[3] 合上手记 → 回到原图志章节（不丢上下文）');
  await realClick('.journal-modal [data-action="close-modal"]', 600);
  const back = await panelInfo();
  ok(back && back.codex === true && back.journal === false, '关闭手记后回到图志');
  ok(back && back.chapter === 'home', '回到原来打开的章节 03 长明庄', back && back.chapter);
  ok(await ev(`document.querySelector('.codex-chapter-head h1')?.innerText === '长明庄'`), '正文仍是长明庄');
  await realClick('#modal-root .modal-close', 400);
  ok(await waitGone('.codex-shell'), '关闭图志，回到主屏');
  ok(errors.length === 0, '整个流程 0 console error / 0 exception', errors.slice(0, 3).join(' | '));

  const failed = checks.filter((c) => !c.pass);
  console.log(`\n检查：${checks.length - failed.length}/${checks.length} 通过`);
  if (failed.length) throw new Error('失败：' + failed.map((f) => f.label).join('; '));
  if (errors.length) throw new Error(errors.slice(0, 3).join(' | '));
  console.log('✓ 图志→手记入口回归通过。');
}
main().catch((e) => { console.error('\n✗ 图志→手记 QA 失败：', e?.message || e); if (errors.length) console.error(errors.slice(0, 5)); }).finally(() => { try { proc?.kill('SIGKILL'); } catch {} setTimeout(() => process.exit(process.exitCode || 0), 200); });
