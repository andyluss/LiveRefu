#!/usr/bin/env node
// 真实浏览器全流程验收：Chrome Headless + CDP 真实鼠标事件（不是 JS .click()）。
// 覆盖：标题 → 开犁信 → 12 候事件 → 播种/开闸/巡田/追肥/开镰 → 灯下 → 夜账 → 万穗长明结局。
// 用法（先启动服务）：./run.sh  然后  node scripts/qa-playthrough.mjs
// 可选环境变量：CHROME=...  JINREN_URL=http://127.0.0.1:8799  QA_SCREENSHOTS=1（保存关键截图）

import { spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const BASE = process.env.JINREN_URL || 'http://127.0.0.1:8799';
const SCREENSHOT_DIR = resolve(ROOT, 'screenshots');
const DO_SHOTS = process.env.QA_SCREENSHOTS === '1';
const PORT = 9340;
const PROFILE = '/tmp/jinren-qa-profile';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// —— 一条能走到「万穗长明」的路 ——
const CHOICES = {
  1: 'oldway', 2: 'canalPlan', 3: 'both', 4: 'truth', 5: 'coop', 6: 'talk', 7: 'feast',
  8: 'seedReserve', 9: 'talk', 10: 'storedWell', 11: 'seedBook', 12: 'common',
};
const HEARTS = ['ma', 'ma', 'tuan', 'jie', 'gu', 'ma', 'shu', 'tuan', 'jie', 'ma', 'ma', 'tuan'];
const FARM = {
  1: [['sow', 'upper', { crop: 'wheat', seed: 'old' }], ['sow', 'bend', { crop: 'wheat', seed: 'old' }], ['sow', 'old', { crop: 'wheat', seed: 'old' }]],
  2: [['sow', 'south', { crop: 'sorghum' }], ['sow', 'new', { crop: 'bean' }], ['irrigateAll']],
  3: [['tend', 'upper'], ['tend', 'bend'], ['tend', 'old']],
  4: [['irrigateAll'], ['tend', 'new'], ['fertilize', 'upper']],
  5: [['harvest', 'new'], ['sow', 'new', { crop: 'oil' }], ['irrigateAll']],
  6: [['tend', 'south'], ['fertilize', 'bend'], ['fertilize', 'old']],
  7: [['harvest', 'upper'], ['harvest', 'bend'], ['harvest', 'old']],
  8: [['harvest', 'south'], ['tend', 'new']],
  9: [['harvest', 'new']],
  10: [], 11: [], 12: [],
};

let proc; let ws; let seq = 0;
const pending = new Map();
const errors = [];
const checks = [];
let page;
function send(method, params = {}) {
  return new Promise((res, rej) => {
    const id = ++seq;
    pending.set(id, { res, rej });
    ws.send(JSON.stringify({ id, method, params }));
    setTimeout(() => { if (pending.has(id)) { pending.delete(id); rej(new Error('CDP timeout: ' + method)); } }, 30000);
  });
}
async function ev(expression) {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result?.value;
}
function ok(cond, label, extra = '') {
  checks.push({ label, pass: !!cond, extra });
  console.log(`${cond ? '  ok' : '  FAIL'}  ${label}${extra ? ' — ' + extra : ''}`);
  if (!cond) process.exitCode = 1;
}
async function shot(name) {
  if (!DO_SHOTS) return;
  const s = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(resolve(SCREENSHOT_DIR, name), Buffer.from(s.data, 'base64'));
}
async function waitFor(selector, timeout = 6000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (await ev(`!!document.querySelector(${JSON.stringify(selector)})`)) return true;
    await sleep(100);
  }
  return false;
}
async function waitGone(selector, timeout = 4000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (!(await ev(`!!document.querySelector(${JSON.stringify(selector)})`))) return true;
    await sleep(100);
  }
  return false;
}
/** 真实鼠标点击：滚动到可见，取中心点，CDP 派发 mouseMoved/Pressed/Released。 */
async function realClick(selector, { wait = 280, label = '' } = {}) {
  const info = await ev(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return { error: 'missing' };
    if (el.disabled) return { error: 'disabled' };
    el.scrollIntoView({ block: 'center', inline: 'center' });
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height, text: (el.innerText || '').replace(/\\s+/g, ' ').slice(0, 48) };
  })()`);
  if (info.error) throw new Error(`realClick ${label || selector}: ${info.error}`);
  if (info.x < 0 || info.y < 0 || info.x > 1440 || info.y > 900 || info.w < 1 || info.h < 1) throw new Error(`realClick ${label || selector}: 命中点在视口外 (${info.x},${info.y}, ${info.w}x${info.h})`);
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: info.x, y: info.y });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: info.x, y: info.y, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: info.x, y: info.y, button: 'left', clickCount: 1 });
  await sleep(wait);
  return info.text;
}
async function modalState() {
  return ev(`(() => { const m = document.querySelector('#modal-root:not([hidden]) .modal-panel'); if (!m) return null; return { cls: m.className, title: m.querySelector('.modal-title, .event-title')?.innerText || '', text: m.innerText.slice(0, 80) }; })()`);
}
async function closeResult() {
  if (await ev(`!!document.querySelector('#modal-root:not([hidden]) .event-modal--result')`)) {
    await realClick('#modal-root [data-action="close-modal"]', { wait: 420 });
  }
}
async function closeAnyModalIfOpen() {
  const m = await modalState();
  if (m) await realClick('#modal-root [data-action="close-modal"]', { wait: 300 });
}

async function ensureFieldsTab() {
  const active = await ev(`document.querySelector('.tab-btn.is-active')?.dataset.tab`);
  if (active !== 'fields') {
    await realClick('[data-action="tab"][data-tab="fields"]', { wait: 300 });
  }
}
async function selectField(id) {
  const selected = await ev(`document.querySelector('.field-card.is-selected')?.dataset.field === ${JSON.stringify(id)}`);
  if (!selected) await realClick(`.field-head[data-field="${id}"]`, { wait: 280 });
  else await sleep(80);
}
async function farmAction(turn, spec) {
  await ensureFieldsTab();
  const [type, field, opts = {}] = spec;
  if (type === 'irrigateAll') {
    await realClick('[data-action="irrigateAll"]', { wait: 350, label: '开闸轮灌' });
    return;
  }
  await selectField(field);
  if (type === 'sow') {
    await realClick(`[data-action="open-sow"][data-field="${field}"]`, { wait: 350, label: `打开 ${field} 播种` });
    const opened = await waitFor('.crop-modal', 2500);
    if (!opened) throw new Error(`第 ${turn} 候打开播种弹层失败（${field}）`);
    const seedSel = opts.seed ? `[data-seed="${opts.seed}"]` : '';
    const sel = `[data-action="sow"][data-field="${field}"][data-crop="${opts.crop}"]${seedSel}`;
    await realClick(sel, { wait: 700, label: `播 ${field} ${opts.crop}` });
    const closed = await waitGone('.crop-modal', 2500);
    if (!closed) throw new Error(`第 ${turn} 候播种后弹层没有关闭（${field} ${opts.crop}）`);
    return;
  }
  await realClick(`[data-action="${type}"][data-field="${field}"]`, { wait: 400, label: `${type} ${field}` });
}
async function doHeart(actionId) {
  await realClick('[data-action="tab"][data-tab="heart"]', { wait: 320 });
  const btn = `[data-action="heart"][data-heart="${actionId}"]`;
  if (!(await waitFor(btn, 1500))) throw new Error(`找不到灯下按钮 ${actionId}`);
  await realClick(btn, { wait: 480, label: `灯下 ${actionId}` });
  const opened = await waitFor('.heart-modal', 2500);
  if (!opened) throw new Error(`灯下 ${actionId} 未打开场景`);
  const sceneTitle = await ev(`document.querySelector('.heart-modal .modal-title')?.innerText || ''`);
  ok(Boolean(sceneTitle), `第 ${currentTurn} 候 · 灯下「${actionId}」场景打开`, sceneTitle);
  await realClick('#modal-root [data-action="close-modal"]', { wait: 320 });
}
let currentTurn = 0;

async function main() {
  mkdirSync(SCREENSHOT_DIR, { recursive: true });
  // 1) 服务在吗？
  let h = null;
  try { h = await fetch(BASE + '/'); } catch { /* ignore */ }
  if (!h || !h.ok) throw new Error(`无法访问 ${BASE}；请先在项目根运行 ./run.sh`);
  rmSync(PROFILE, { recursive: true, force: true });
  mkdirSync(PROFILE, { recursive: true });
  proc = spawn(CHROME, [
    '--headless=new', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
    '--disable-background-networking', '--disable-component-update', '--disable-sync', '--disable-extensions',
    '--force-color-profile=srgb', '--enable-unsafe-swiftshader',
    `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`, '--window-size=1440,900', 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe'] });
  let info = null;
  for (let i = 0; i < 80; i++) {
    try { info = await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json(); break; } catch { await sleep(150); }
  }
  if (!info) throw new Error('Chrome 未能启动');
  const target = await (await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: 'PUT' })).json();
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) {
      const p = pending.get(m.id); pending.delete(m.id);
      if (m.error) p.rej(new Error(m.error.message)); else p.res(m.result);
    } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
      errors.push((m.params.args || []).map((a) => a.value ?? a.description ?? '').join(' '));
    } else if (m.method === 'Runtime.exceptionThrown') {
      errors.push('EXC: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
    }
  };
  await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: BASE + '/?qa=golden' });
  await sleep(4500);

  console.log('\n[1] 标题页');
  ok(await waitFor('.title-screen:not([hidden])'), '标题页显示');
  ok(await ev(`document.querySelector('#screen-title').classList.contains('is-planet-ready')`), '标题星球 WebGL 已点亮');
  ok(await ev(`document.querySelectorAll('.title-facts > div').length === 6`), '标题页 6 项行星速览');
  await shot('01-title.png');

  console.log('\n[2] 开犁信 → 第 1 候事件');
  await realClick('[data-action="new-year"]', { wait: 700, label: '接过穗印' });
  ok(await waitFor('.intro-modal'), '开犁信弹层');
  ok(await ev(`getComputedStyle(document.querySelector('.modal-backdrop')).pointerEvents !== 'none'`), '弹层遮罩可接收指针事件');
  await shot('02-intro.png');
  await realClick('[data-action="intro-done"]', { wait: 600, label: '去田里' });
  ok(await waitFor('.event-modal'), '第 1 候事件弹层');
  ok(await ev(`document.querySelectorAll('.choice-btn').length === 3`), '事件 3 个选项');
  await shot('03-event.png');
  await realClick('[data-action="event-choice"][data-choice="oldway"]', { wait: 500, label: '选甲：老礼' });
  ok(await waitFor('.event-modal--result'), '事件结果页');
  ok(await ev(`document.querySelectorAll('.delta-chip').length >= 3`), '结果页显示数值变化摘要');
  await shot('04-event-result.png');
  await closeResult();
  ok(await waitGone('#modal-root:not([hidden])'), '回到田里（弹层已关闭）');
  ok(await ev(`!document.querySelector('#screen-game').classList.contains('is-farm-fallback')`), '主屏 3D 场景可用');
  ok(await waitFor('.scene-pin:not(.is-hidden)', 3000), '3D 地名 pin 已就位');
  await shot('06-spring-farm.png');

  for (let turn = 1; turn <= 12; turn++) {
    currentTurn = turn;
    console.log(`\n[3.${turn}] 第 ${turn} 候`);
    // 事件
    if (await waitFor('.event-modal', 4000)) {
      if (await waitFor('.event-modal--result', 300)) await closeResult();
      else {
        const evTitle = await ev(`document.querySelector('.event-title')?.innerText || ''`);
        ok(Boolean(evTitle), `第 ${turn} 候事件已显示`, evTitle);
        const btn = `[data-action="event-choice"][data-choice="${CHOICES[turn]}"]`;
        if (!(await waitFor(btn, 2000))) throw new Error(`第 ${turn} 候找不到选项 ${CHOICES[turn]}`);
        await realClick(btn, { wait: 480, label: `第 ${turn} 候选择 ${CHOICES[turn]}` });
        if (!(await waitFor('.event-modal--result', 2500))) throw new Error(`第 ${turn} 候选择后没有结果页`);
        await closeResult();
      }
    }
    // 农事
    if (turn === 7) await shot('09-golden-harvest.png');
    for (const spec of FARM[turn] || []) await farmAction(turn, spec);
    // 灯下
    await doHeart(HEARTS[turn - 1]);
    // 落灯
    await ensureFieldsTab();
    await realClick('[data-action="end-turn"]', { wait: 400, label: `第 ${turn} 候落灯` });
    if (await waitFor('.confirm-modal', 700)) {
      const ctext = await ev(`document.querySelector('.confirm-modal')?.innerText || ''`);
      ok(ctext.includes('落灯'), `第 ${turn} 候出现落灯确认`);
      await realClick('[data-action="confirm-end-turn"]', { wait: 600, label: '确认落灯' });
    }
    if (!(await waitFor('.ledger-modal', 4000))) {
      const mm = await modalState();
      throw new Error(`第 ${turn} 候落灯后没有夜账弹层：${JSON.stringify(mm)}`);
    }
    if (turn === 1) await shot('05-night-ledger.png');
    const ledgerTitle = await ev(`document.querySelector('.ledger-modal .event-title')?.innerText || ''`);
    ok(ledgerTitle.length > 0, `第 ${turn} 候夜账显示`, ledgerTitle);
    await realClick('[data-action="ledger-next"]', { wait: 650, label: `第 ${turn} 候夜账翻页` });
    if (turn < 12) {
      ok(await waitFor('.event-modal', 3500), `第 ${turn + 1} 候事件出现`);
    } else {
      ok(await waitFor('.ending-wrap', 3500), '进入结局页');
    }
  }

  console.log('\n[4] 结局页');
  await sleep(700);
  const endingTitle = await ev(`document.querySelector('.ending-title')?.innerText || ''`);
  ok(endingTitle === '万穗长明', '金穗路线抵达「万穗长明」', endingTitle);
  const endingText = await ev(`document.querySelector('.ending-wrap')?.innerText || ''`);
  ok(endingText.includes('灶边后来') && endingText.includes('这一年的五本账'), '结局页含六人后来与五本账');
  ok(await ev(`document.querySelectorAll('.epilogue-card').length === 6`), '结局页 6 张人物尾声');
  ok(await ev(`document.querySelectorAll('.ending-numbers > div').length === 8`), '结局页 8 项年账数字');
    await shot('19-ending-top.png');
  await ev(`document.querySelector('.ending-root').scrollTo(0, document.querySelector('.ending-section').offsetTop - 80)`);
  await sleep(400);
    await shot('20-ending-epilogues.png');
  await ev(`document.querySelector('.ending-root').scrollTo(0, document.querySelector('.ending-headline').offsetTop - 100)`);
  await sleep(400);
  await shot('21-ending-bottom.png');

  // 同一结局在 390×844 上的响应式（从桌面切视口，不重走流程）
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await ev(`document.querySelector('.ending-root').scrollTo(0, 0)`);
  await sleep(900);
  const mobDims = await ev(`({sw: document.documentElement.scrollWidth, w: innerWidth})`);
  ok(mobDims.sw <= mobDims.w + 1, '结局页 390×844 无横向溢出', `${mobDims.sw}/${mobDims.w}`);
  await shot('28-mobile-ending.png');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await sleep(500);

  // 年景图鉴
  await realClick('.ending-top-btn', { wait: 450, label: '打开年景图鉴' });
  ok(await waitFor('.gallery-modal'), '年景图鉴弹层打开');
  ok(await ev(`document.querySelectorAll('.gallery-card').length === 9`), '图鉴 9 格');
  ok(await ev(`document.querySelectorAll('.gallery-card.is-unlocked').length === 1`), '刚走完一个结局：已识 1 种');
  await shot('22-ending-gallery.png');
  await realClick('#modal-root [data-action="close-modal"]', { wait: 350 });

  // 回标题 → 继续上回（已结束存档）
  await realClick('.ending-actions [data-action="go-title"]', { wait: 800, label: '回标题' });
  ok(await waitFor('.title-screen:not([hidden])'), '回到标题页');
  ok(await ev(`!document.querySelector('#btn-continue').hidden`), '标题页出现「翻看上一年」');
  // 手记：需要先重新开一年或继续；这里直接开新一年验证不覆盖前先确认
  console.log('\n[5] 开新一年确认 / 存档保护');
  await realClick('[data-action="new-year"]', { wait: 500, label: '再种一年' });
  ok(await waitFor('.confirm-modal', 2500), '已有存档时要求确认');
  await realClick('#modal-root [data-action="close-modal"]', { wait: 250 });

  console.log('\n[6] 控制台 / 异常');
  ok(errors.length === 0, '浏览器控制台 0 error / 0 exception', errors.slice(0, 3).join(' | '));
  const failed = checks.filter((c) => !c.pass);
  console.log(`\n检查：${checks.length - failed.length}/${checks.length} 通过`);
  if (failed.length) throw new Error(`失败检查：${failed.map((f) => f.label).join('; ')}`);
  if (errors.length) throw new Error('存在浏览器错误：' + errors.slice(0, 5).join(' | '));
  console.log('✓ QA 全流程通过：真实鼠标 12 候 → 万穗长明 → 图鉴 → 回标题。');
}

main().catch((err) => {
  console.error('\n✗ QA 流程失败：', err?.message || err);
  if (errors.length) console.error('浏览器错误：', errors.slice(0, 8));
  console.log('已完成的检查：', checks.length, '，其中失败', checks.filter((c) => !c.pass).length);
}).finally(() => {
  try { proc?.kill('SIGKILL'); } catch { /* ignore */ }
  setTimeout(() => process.exit(process.exitCode || 0), 200);
});
