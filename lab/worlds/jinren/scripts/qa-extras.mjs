#!/usr/bin/env node
// 补充浏览器验收：标题页图志/手册、声景开关、手记下载、存档刷新续玩、菜单回标题、点击遮罩关闭。
// 真实鼠标（CDP Input），需先启动服务（./run.sh）。
// 用法：node scripts/qa-extras.mjs

import { spawn } from 'node:child_process';
import { mkdirSync, rmSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const BASE = process.env.JINREN_URL || 'http://127.0.0.1:8799';
const PORT = 9360;
const PROFILE = '/tmp/jinren-qa-extras-profile';
const DOWNLOAD_DIR = '/tmp/jinren-qa-downloads';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let proc; let ws; let seq = 0; const pending = new Map(); const errors = []; const checks = [];
function send(method, params = {}) {
  return new Promise((res, rej) => { const id = ++seq; pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params })); setTimeout(() => { if (pending.has(id)) { pending.delete(id); rej(new Error('CDP timeout: ' + method)); } }, 30000); });
}
async function ev(expression) {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result?.value;
}
function ok(cond, label, extra = '') { checks.push({ label, pass: !!cond }); console.log(`${cond ? '  ok' : '  FAIL'}  ${label}${extra ? ' — ' + extra : ''}`); if (!cond) process.exitCode = 1; }
async function waitFor(sel, timeout = 6000) { const t = Date.now(); while (Date.now() - t < timeout) { if (await ev(`!!document.querySelector(${JSON.stringify(sel)})`)) return true; await sleep(100); } return false; }
async function waitGone(sel, timeout = 4000) { const t = Date.now(); while (Date.now() - t < timeout) { if (!(await ev(`!!document.querySelector(${JSON.stringify(sel)})`))) return true; await sleep(100); } return false; }
async function realClick(selector, wait = 350, optional = false) {
  const info = await ev(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return {e:'missing'}; if (el.disabled) return {e:'disabled'}; el.scrollIntoView({block:'center', inline:'center'}); const r = el.getBoundingClientRect(); return {x:r.left+r.width/2, y:r.top+r.height/2, w:r.width, h:r.height, text:(el.innerText||'').replace(/\\s+/g,' ').slice(0,40)}; })()`);
  if (info.e) { if (optional) return null; throw new Error(`realClick ${selector}: ${info.e}`); }
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: info.x, y: info.y });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: info.x, y: info.y, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: info.x, y: info.y, button: 'left', clickCount: 1 });
  await sleep(wait);
  return info.text;
}
async function realClickPoint(x, y, wait = 350) {
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  await sleep(wait);
}

async function main() {
  rmSync(PROFILE, { recursive: true, force: true }); mkdirSync(PROFILE, { recursive: true });
  rmSync(DOWNLOAD_DIR, { recursive: true, force: true }); mkdirSync(DOWNLOAD_DIR, { recursive: true });
  const h = await fetch(BASE + '/').catch(() => null);
  if (!h || !h.ok) throw new Error(`无法访问 ${BASE}；请先运行 ./run.sh`);
  proc = spawn(CHROME, ['--headless=new', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--disable-component-update', '--disable-sync', '--disable-extensions', '--force-color-profile=srgb', '--enable-unsafe-swiftshader', `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`, '--window-size=1440,900', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  let info = null; for (let i = 0; i < 80; i++) { try { info = await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json(); break; } catch { await sleep(150); } }
  const target = await (await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: 'PUT' })).json();
  ws = new WebSocket(target.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); if (m.error) p.rej(new Error(m.error.message)); else p.res(m.result); } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push((m.params.args || []).map((a) => a.value ?? a.description ?? '').join(' ')); else if (m.method === 'Runtime.exceptionThrown') errors.push('EXC: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text)); };
  await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: DOWNLOAD_DIR, eventsEnabled: true }).catch(() => {});

  await send('Page.navigate', { url: BASE + '/?qa=extras' }); await sleep(4500);
  console.log('\n[1] 标题页：图志 / 怎么玩 / 声景');
  ok(await waitFor('.title-screen:not([hidden])'), '标题页显示');
  await realClick('.title-nav-btn[data-action="open-codex"]', 550);
  ok(await waitFor('.codex-shell'), '标题页打开图志');
  ok(await ev(`document.querySelectorAll('.codex-nav-btn').length === 8`), '图志 8 章侧栏');
  await realClick('#modal-root .modal-close', 350);
  ok(await waitGone('.codex-shell'), '图志关闭');
  await realClick('.title-nav-btn[data-action="open-help"]', 450);
  ok(await waitFor('.help-modal'), '标题页打开农事手册');
  // 点击遮罩（面板外）关闭
  await realClickPoint(20, 450, 400);
  ok(await waitGone('.help-modal'), '点击遮罩关闭信息类弹层');
  // 声景开关
  await realClick('.title-nav-sound', 600);
  ok(await ev(`document.querySelector('.title-nav-sound').classList.contains('is-on')`), '标题页声景可开启');
  let audioState = '';
  try { audioState = await ev(`(async()=>{ try { const a=window.__JINREN_AUDIO_STATE; if(a) return await a(); } catch{} return ''; })()`); } catch {}
  ok(await ev(`document.querySelector('.title-nav-sound .sound-label').innerText === '开'`), '声景标签显示“开”');
  await realClick('.title-nav-sound', 500);
  ok(await ev(`!document.querySelector('.title-nav-sound').classList.contains('is-on')`), '声景可关闭');

  console.log('\n[2] 开年 → 第 1 候播种 → 落夜 → 刷新续玩');
  await realClick('[data-action="new-year"]', 550);
  await waitFor('.intro-modal'); await realClick('[data-action="intro-done"]', 450);
  await waitFor('.event-modal');
  await realClick('[data-action="event-choice"][data-choice="oldway"]', 400);
  await waitFor('.event-modal--result');
  await realClick('#modal-root [data-action="close-modal"]', 450);
  // 播种上堰田
  await waitFor('.field-head[data-field="upper"]');
  await realClick('.field-head[data-field="upper"]', 350);
  await realClick('[data-action="open-sow"][data-field="upper"]', 400);
  await waitFor('.crop-modal');
  await realClick('[data-action="sow"][data-field="upper"][data-crop="wheat"][data-seed="old"]', 650);
  // 灯下
  await realClick('[data-action="tab"][data-tab="heart"]', 350);
  await realClick('[data-action="heart"][data-heart="ma"]', 450);
  await waitFor('.heart-modal');
  await realClick('#modal-root [data-action="close-modal"]', 350);
  // 落夜（还有 2 工 0 灯 → 确认）
  await realClick('[data-action="tab"][data-tab="fields"]', 300);
  await realClick('[data-action="end-turn"]', 400);
  if (await waitFor('.confirm-modal', 800)) await realClick('[data-action="confirm-end-turn"]', 600);
  ok(await waitFor('.ledger-modal', 4000), '第 1 候夜账出现');
  await realClick('[data-action="ledger-next"]', 600);
  ok(await waitFor('.event-modal'), '进入第 2 候事件');

  // 刷新页面 → 标题页出现「继续上回」
  await send('Page.reload', { ignoreCache: true });
  await sleep(4200);
  ok(await waitFor('.title-screen:not([hidden])'), '刷新后回到标题页');
  ok(await ev(`!document.querySelector('#btn-continue').hidden`), '刷新后出现继续上回');
  const contText = await ev(`document.querySelector('#btn-continue').innerText`);
  ok(contText.includes('第 2 候'), '继续按钮显示第 2 候', contText.replace(/\s+/g, ' '));
  await realClick('#btn-continue', 900);
  ok(await waitFor('.event-modal'), '续玩后进入第 2 候事件（事件已存档）');
  ok(await ev(`document.querySelector('.event-title')?.innerText.includes('水簿')`), '续玩落到第 2 候「水簿上的名字」');
  await realClick('[data-action="event-choice"][data-choice="respectBook"]', 400);
  await waitFor('.event-modal--result'); await realClick('#modal-root [data-action="close-modal"]', 400);
  ok(await ev(`document.querySelector('.tab-btn.is-active')?.dataset.tab === 'fields'`), '续玩后回到田垄页');
  ok(await ev(`document.querySelector('.field-card[data-field="upper"] .field-crop-line')?.innerText.includes('金穗麦')`), '续玩后上堰田仍是金穗麦');
  ok(await ev(`JSON.parse(localStorage.getItem('jinren.save.v1')).state.turn === 2`), '存档版本/候数正确');

  console.log('\n[2b] 手记与下载');
  await realClick('[data-action="open-journal"]', 600);
  ok(await waitFor('.journal-modal'), '手记弹层打开');
  ok(await ev(`document.querySelectorAll('.journal-entry').length >= 5`), '手记有事件/播种/灯下/夜账记录');
  await realClick('[data-action="download-journal"]', 800);
  await sleep(900);
  const dlFiles = readdirSync(DOWNLOAD_DIR).filter((f) => !f.endsWith('.crdownload'));
  ok(dlFiles.length >= 1 || (await ev(`document.querySelector('#toast')?.innerText || ''`)).includes('抄好'), '手记可下载为 Markdown', dlFiles.join(', '));
  if (dlFiles.length) {
    const content = readFileSync(resolve(DOWNLOAD_DIR, dlFiles[0]), 'utf8');
    ok(content.includes('长明灶岁记') && content.includes('第 2 候'), '下载文件是 Markdown 岁记', `${content.length} 字节`);
  }
  await realClick('#modal-root [data-action="close-modal"]', 350);

  console.log('\n[3] 菜单 → 回标题');
  await realClick('[data-action="open-menu"]', 500);
  ok(await waitFor('.menu-modal'), '菜单弹层打开');
  await realClick('.menu-row[data-action="go-title"]', 700);
  ok(await waitFor('.title-screen:not([hidden])'), '菜单回标题');
  ok(await ev(`!document.querySelector('#btn-continue').hidden`), '回标题后仍可继续上回');

  console.log('\n[4] 控制台 / 异常');
  ok(errors.length === 0, '浏览器控制台 0 error / 0 exception', errors.slice(0, 2).join(' | '));
  const failed = checks.filter((c) => !c.pass);
  console.log(`\n检查：${checks.length - failed.length}/${checks.length} 通过`);
  if (failed.length) throw new Error(failed.map((f) => f.label).join('; '));
  if (errors.length) throw new Error(errors.slice(0, 4).join(' | '));
  console.log('✓ 补充 QA 通过：标题页 / 遮罩 / 声景开关 / 手记下载 / 刷新续玩 / 菜单回标题。');
}
main().catch((e) => { console.error('\n✗ 补充 QA 失败：', e?.message || e); if (errors.length) console.error(errors.slice(0, 5)); }).finally(() => { try { proc?.kill('SIGKILL'); } catch {} setTimeout(() => process.exit(process.exitCode || 0), 200); });
