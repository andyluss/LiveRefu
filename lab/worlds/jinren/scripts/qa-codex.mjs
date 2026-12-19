#!/usr/bin/env node
// 图志切章回归验收：真实鼠标切左侧导航/页脚翻章，必须局部更新（整层 DOM 不重建、不重播入场动画、不丢滚动）。
// 用法：node scripts/qa-codex.mjs（先 ./run.sh）

import { spawn } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const BASE = process.env.JINREN_URL || 'http://127.0.0.1:8799';
const PORT = 9390;
const PROFILE = '/tmp/jinren-qa-codex-profile';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let proc; let ws; let seq = 0; const pending = new Map(); const errors = []; const checks = [];
function send(m, p = {}) { return new Promise((res, rej) => { const id = ++seq; pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method: m, params: p })); setTimeout(() => { if (pending.has(id)) { pending.delete(id); rej(new Error('timeout ' + m)); } }, 30000); }); }
async function ev(expression) { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result?.value; }
function ok(c, label, extra = '') { checks.push({ label, pass: !!c }); console.log(`${c ? '  ok' : '  FAIL'}  ${label}${extra ? ' — ' + extra : ''}`); if (!c) process.exitCode = 1; }
async function waitFor(sel, timeout = 6000) { const t = Date.now(); while (Date.now() - t < timeout) { if (await ev(`!!document.querySelector(${JSON.stringify(sel)})`)) return true; await sleep(100); } return false; }
async function realClick(sel, wait = 300) {
  const info = await ev(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return {e:'missing'}; if (el.disabled) return {e:'disabled'}; el.scrollIntoView({block:'center', inline:'center', behavior:'instant'}); const r = el.getBoundingClientRect(); return {x:r.left+r.width/2, y:r.top+r.height/2}; })()`);
  if (info.e) throw new Error(`realClick ${sel}: ${info.e}`);
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: info.x, y: info.y });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: info.x, y: info.y, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: info.x, y: info.y, button: 'left', clickCount: 1 });
  await sleep(wait);
}
const runningAnimations = () => ev(`document.getAnimations().filter(a => ['paper-in','veil-in'].includes(a.animationName) && a.playState === 'running').length`);
const activeChapter = () => ev(`document.querySelector('.codex-nav-btn.is-active')?.dataset.chapter || ''`);
const articleTitle = () => ev(`document.querySelector('.codex-chapter-head h1')?.innerText || ''`);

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
  await send('Page.navigate', { url: BASE + '/?qa=codex' }); await sleep(4500);

  await realClick('.title-nav-btn[data-action="open-codex"]', 700); await waitFor('.codex-shell');
  await sleep(500);
  ok(await ev(`!!document.querySelector('.codex-shell')`), '图志弹层打开');
  ok(await ev(`document.querySelector('.codex-chapter-head h1')?.innerText === '星与壤'`), '默认第一章：星与壤');
  ok(await runningAnimations() === 0, '入场动画结束后不再运行');

  // 记录整层 DOM 引用；切章后必须仍然是同一批节点。
  await ev(`(() => { const root = document.querySelector('#modal-root'); window.__codexProbe = { root, backdrop: root.querySelector('.modal-backdrop'), panel: root.querySelector('.modal-panel'), shell: root.querySelector('.codex-shell'), nav: root.querySelector('.codex-nav'), article: root.querySelector('#codex-article') }; })()`);

  console.log('\n[1] 左侧导航切章：局部更新，不重绘整层');
  await realClick('.codex-nav-btn[data-chapter="kin"]', 130);
  ok(await activeChapter() === 'kin', '点击后左侧 active 高亮切到 02 禾裔与灶');
  ok(await articleTitle() === '禾裔与灶', '正文标题切到「禾裔与灶」');
  ok(await ev(`document.querySelector('.modal-panel') === window.__codexProbe.panel`), 'modal-panel 未被替换（无整层重绘）');
  ok(await ev(`document.querySelector('.modal-backdrop') === window.__codexProbe.backdrop`), 'modal-backdrop 未被替换');
  ok(await ev(`document.querySelector('.codex-nav') === window.__codexProbe.nav`), '左侧导航节点未被替换');
  ok(await ev(`document.querySelector('.codex-shell') === window.__codexProbe.shell`), 'codex-shell 未被替换');
  ok(await runningAnimations() === 0, '切章后没有重播 paper-in / veil-in 动画');
  ok(await ev(`document.querySelector('.codex-nav-btn[data-chapter="kin"]')?.getAttribute('aria-current') === 'page'`), 'active 导航有 aria-current=page');
  ok(await ev(`document.querySelector('#codex-article').scrollTop === 0`), '新章从正文顶部开始');
  ok(await ev(`document.querySelector('#modal-root').classList.contains('is-modal-refresh') === false`), '切章路径没有触发整层 refresh 重绘');

  console.log('\n[2] 窄高度下滚动位置保持');
  for (const hgt of [620, 520, 460]) {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: hgt, deviceScaleFactor: 1, mobile: false });
    await sleep(350);
    const m = await ev(`(() => { const n = document.querySelector('.codex-nav'); return { sh: n.scrollHeight, ch: n.clientHeight }; })()`);
    if (m.sh > m.ch + 4) break;
  }
  const over = await ev(`(() => { const n = document.querySelector('.codex-nav'); return { sh: n.scrollHeight, ch: n.clientHeight }; })()`);
  ok(over.sh > over.ch + 4, '缩小视口后导航出现纵向滚动（供测试）', `${over.sh}/${over.ch}`);
  await ev(`(() => { const n = document.querySelector('.codex-nav'); n.scrollTop = n.scrollHeight; })()`);
  const navBefore = await ev(`document.querySelector('.codex-nav').scrollTop`);
  ok(navBefore > 0, '导航滚到底部', String(navBefore));
  await realClick('.codex-nav-btn[data-chapter="year"]', 150);
  ok(await activeChapter() === 'year', '点击 08 十二候与年景');
  ok(await articleTitle() === '十二候与年景', '正文切到「十二候与年景」');
  ok(await ev(`document.querySelector('.codex-nav') === window.__codexProbe.nav && document.querySelector('.modal-panel') === window.__codexProbe.panel`), '窄高度下也无整层重绘');
  const navAfter = await ev(`document.querySelector('.codex-nav').scrollTop`);
  ok(navAfter >= navBefore - 8, '左侧导航滚动位置未跳回顶部', `${navBefore} → ${navAfter}`);
  ok(await runningAnimations() === 0, '窄高度切章仍无入场动画');

  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await sleep(400);

  console.log('\n[3] 页脚翻章 & 键盘/焦点');
  await realClick('.codex-page-btn--next', 160);
  ok(await activeChapter() === 'star' && await articleTitle() === '星与壤', '页脚「下一章」从 08 翻回 01 星与壤');
  ok(await ev(`document.querySelector('.modal-panel') === window.__codexProbe.panel`), '页脚翻章仍不重建整层');
  ok(await runningAnimations() === 0, '页脚翻章无入场动画');
  ok(await ev(`document.activeElement?.id === 'codex-article'`), '页脚按钮被替换后焦点交给正文');
  await realClick('.codex-page-btn', 160);
  ok(await activeChapter() === 'year' && await articleTitle() === '十二候与年景', '页脚「上一章」从 01 翻到 08 十二候与年景', await activeChapter());
  ok(await ev(`document.querySelector('#codex-article').scrollTop === 0`), '翻章后正文从顶部开始');

  console.log('\n[4] 连续切章 8 次不漏更新');
  for (const id of ['star', 'kin', 'home', 'land', 'water', 'market', 'ridge', 'year']) {
    await realClick(`.codex-nav-btn[data-chapter="${id}"]`, 110);
    if (await activeChapter() !== id) { ok(false, `连续切章 ${id} 生效`); break; }
  }
  ok(await activeChapter() === 'year' && await articleTitle() === '十二候与年景', '连切 8 章后停在 08，按钮/正文一致');
  ok(await ev(`document.querySelector('.modal-panel') === window.__codexProbe.panel`), '连续切章未重建 modal-panel');
  ok(await runningAnimations() === 0, '连续切章无入场动画、无闪屏');

  console.log('\n[5] 正常关闭 / 控制台');
  await realClick('#modal-root .modal-close', 350);
  ok(await ev(`document.querySelector('#modal-root').hidden === true`), '关闭图志后 modal-root 隐藏');
  ok(await ev(`!document.querySelector('#modal-root .codex-shell')`), '关闭后图志 DOM 清空');
  ok(errors.length === 0, '浏览器控制台 0 error / 0 exception', errors.slice(0, 3).join(' | '));

  const failed = checks.filter((c) => !c.pass);
  console.log(`\n检查：${checks.length - failed.length}/${checks.length} 通过`);
  if (failed.length) throw new Error('失败：' + failed.map((f) => f.label).join('; '));
  if (errors.length) throw new Error(errors.slice(0, 3).join(' | '));
  console.log('✓ 图志切章回归 QA 通过：局部更新、不重播入场动画、不丢导航滚动。');
}
main().catch((e) => { console.error('\n✗ 图志切章 QA 失败：', e?.message || e); if (errors.length) console.error(errors.slice(0, 5)); }).finally(() => { try { proc?.kill('SIGKILL'); } catch {} setTimeout(() => process.exit(process.exitCode || 0), 200); });
