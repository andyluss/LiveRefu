#!/usr/bin/env node
// 赤蕤 · 野潮 —— 真实浏览器验收（Chrome Headless + CDP，零第三方依赖）
// 覆盖：标题/图志 → 开场 → 潮讯 → 简报 → 真实按键跑酷（跑、跃、暂停、壁走、终点）→ 送达 → 潮议 → 七潮 → 落潮 → 图鉴 → 重开 → 潮封/重试/弃信；0 console error。
// 用法：先 ./run.sh；再 node scripts/qa.mjs  （可选 QA_SHOTS=1 保存过程截图到 screenshots/qa-*.png）
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';

const ROOT = resolve(import.meta.dirname, '..');
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const BASE = process.env.CHIRUI_URL || 'http://127.0.0.1:8797';
const SHOTS = process.env.QA_SHOTS === '1';
const SHOT_DIR = resolve(ROOT, 'screenshots');
const port = 9420 + Math.floor(Math.random() * 60);
const profile = resolve(tmpdir(), `chirui-qa-${process.pid}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
rmSync(profile, { recursive: true, force: true });
if (SHOTS) mkdirSync(SHOT_DIR, { recursive: true });

const proc = spawn(CHROME, [
  '--headless=new', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
  '--disable-background-networking', '--disable-component-update', '--disable-sync', '--disable-extensions',
  '--force-color-profile=srgb', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--mute-audio',
  `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--window-size=1440,900', 'about:blank',
], { stdio: ['ignore', 'ignore', 'pipe'] });
let chromeErr = '';
proc.stderr.on('data', (d) => { chromeErr += d.toString(); });

let ws; let seq = 0; const pending = new Map(); const errors = []; const consoleErrors = [];
const checks = []; let pageReady = false;
function ok(cond, label, extra = '') {
  checks.push({ label, pass: !!cond, extra });
  console.log(`  ${cond ? 'ok  ' : 'FAIL'}  ${label}${extra ? ' — ' + extra : ''}`);
  if (!cond) process.exitCode = 1;
  return !!cond;
}
function send(method, params = {}) {
  return new Promise((res, rej) => {
    const id = ++seq; pending.set(id, { res, rej });
    ws.send(JSON.stringify({ id, method, params }));
    setTimeout(() => { if (pending.has(id)) { pending.delete(id); rej(new Error('CDP timeout: ' + method)); } }, 60000);
  });
}
async function ev(expression) {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result?.value;
}
async function click(selector, wait = 180) {
  const r = await ev(`(async()=>{const el=document.querySelector(${JSON.stringify(selector)}); if(!el) return 'missing'; el.click(); await new Promise(r=>setTimeout(r,${wait})); return 'ok';})()`);
  if (r !== 'ok') throw new Error(`click failed: ${selector} -> ${r}`);
}
async function key(code, key, downMs = 70) {
  await keyDown(code, key); await sleep(downMs); await keyUp(code, key);
}
async function keyDown(code, key = code) {
  await ev(`window.dispatchEvent(new KeyboardEvent('keydown', { code: ${JSON.stringify(code)}, key: ${JSON.stringify(key)}, bubbles: true }))`);
}
async function keyUp(code, key = code) {
  await ev(`window.dispatchEvent(new KeyboardEvent('keyup', { code: ${JSON.stringify(code)}, key: ${JSON.stringify(key)}, bubbles: true }))`);
}
async function shot(name) {
  if (!SHOTS) return;
  const s = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  writeFileSync(resolve(SHOT_DIR, name), Buffer.from(s.data, 'base64'));
}
async function setup() {
  let info = null;
  for (let i = 0; i < 100; i++) {
    try { info = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); break; } catch { await sleep(150); }
  }
  if (!info) throw new Error('Chrome 未启动：' + chromeErr.slice(-500));
  const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) {
      const p = pending.get(m.id); pending.delete(m.id);
      if (m.error) p.rej(new Error(m.error.message)); else p.res(m.result);
    } else if (m.method === 'Runtime.consoleAPICalled') {
      if (m.params.type === 'error') { const t = (m.params.args || []).map((a) => a.value ?? a.description ?? '').join(' '); consoleErrors.push(t); }
    } else if (m.method === 'Runtime.exceptionThrown') {
      errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    } else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') {
      if (!/favicon/.test(m.params.entry.text)) errors.push('LOG: ' + m.params.entry.text);
    }
  };
  await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: BASE + '/' });
  for (let i = 0; i < 100; i++) {
    if (await ev('!!window.__CHIRUI__ && document.body.dataset.screen === "title"').catch(() => false)) break;
    await sleep(150);
  }
  await sleep(900);
  pageReady = true;
}
async function main() {
  await setup();
  const A = () => ev('window.__CHIRUI__');
  console.log('\n《赤蕤 · 野潮》真实浏览器 QA · 1440×900\n' + '─'.repeat(64));

  // 1. 标题与图志
  ok(await ev('document.body.dataset.screen') === 'title', '标题页加载成功');
  ok(await ev('document.querySelector(".title-logo").innerText.replace(/\\s/g, "")') === '赤蕤·野潮', '标题字标正确');
  ok(await ev('document.documentElement.scrollWidth <= innerWidth + 1'), '标题页无横向溢出');
  ok(await ev('!!document.querySelector("#title-canvas") && document.querySelector("#title-canvas").width > 500'), '标题星球 WebGL 画布已渲染');
  ok(await ev('!document.querySelector("#btn-secondary").offsetParent'), '首次进入不显示「重新启程」');
  await click('.title-nav [data-action=open-how]');
  ok(await ev('window.__CHIRUI__.app.modal?.type') === 'how', '「怎么跑」弹层打开');
  await key('Escape', 'Escape'); await sleep(180);
  ok(await ev('window.__CHIRUI__.app.modal === null'), 'Esc 关闭操作说明');
  await click('.title-nav [data-action=open-codex]', 420);
  ok(await ev('window.__CHIRUI__.app.modal?.type') === 'codex', '图志打开');
  await click('[data-codex-tab=places]', 260);
  ok(await ev('document.querySelectorAll(".bay-map .map-label").length') === 13, '九根湾潮图 13 处地点标签齐全');
  await click('[data-place=nursery]', 260);
  ok((await ev('document.querySelector(".place-detail h2")?.textContent')) === '育树台', '潮图点选地点 → 育树台详情');
  await click('[data-codex-tab=chapters]', 200);
  await click('[data-codex-chapter="1"]', 200);
  ok((await ev('document.querySelector(".codex-chapter h2")?.textContent')) === '九根湾', '图志切章：九根湾');
  await shot('qa-codex.png');
  await key('Escape', 'Escape'); await sleep(200);
  ok(await ev('window.__CHIRUI__.app.modal === null'), 'Esc 合上图志');

  // 2. 开场 → 潮讯
  await click('#btn-primary', 300);
  ok(await ev('window.__CHIRUI__.app.modal?.type') === 'intro', '初次启程 → 开场信囊');
  ok((await ev('document.querySelector(".intro-panel h2")?.textContent')).includes('七潮'), '开场标题正确');
  await shot('qa-intro.png');
  await click('[data-action=intro-go]', 420);
  ok(await ev('document.body.dataset.screen') === 'dispatch', '进入潮讯调度页');
  ok(await ev('document.querySelectorAll(".job-card").length') === 2, '第一潮有两封待送的信');
  ok(await ev('document.querySelectorAll(".day-dot").length') === 7, '七日潮程显示 7 日');
  ok(await ev('document.querySelector(".job-card h3").textContent') === '第一罐愈脉菌', '第一封信标题正确');
  await shot('qa-dispatch.png');

  // 3. 简报 → 真实按键跑酷
  await click('[data-action=choose-job][data-job=d1_cure]', 350);
  ok(await ev('window.__CHIRUI__.app.modal?.type') === 'briefing', '接信 → 出发前简报');
  await shot('qa-briefing.png');
  await click('[data-action=launch-run]', 900);
  ok(await ev('window.__CHIRUI__.screen') === 'game' && await ev('!!window.__CHIRUI__.game?.active'), '3D 跑酷场景加载并开始');
  ok((await ev('document.querySelector("#hud-job-title").textContent')) === '第一罐愈脉菌', 'HUD 显示当前信约');
  ok(await ev('!document.querySelector("#hud-ready").classList.contains("is-hidden")'), '待启程提示可见');
  await shot('qa-game-ready.png');
  // 真实按键：W 启程，跑 1 秒，跳，二段跳
  await key('KeyW', 'w', 40); // keyDown 后立即 keyUp → 用 send 自定保持
  // 重新按 W 并保持 1.15 秒
  await keyDown('KeyW', 'w');
  await sleep(950);
  const t1 = await ev('({t:window.__CHIRUI__.game.controller.time, z:window.__CHIRUI__.game.controller.pos.z, started:window.__CHIRUI__.game.started})');
  ok(t1.started && t1.t > 0.5 && t1.z < 15, 'W 真实按键：沿潮径起跑并计时', JSON.stringify(t1));
  await key('Space', ' ', 90);
  await sleep(130);
  const j = await ev('({y:window.__CHIRUI__.game.controller.pos.y, vy:window.__CHIRUI__.game.controller.vel.y, g:window.__CHIRUI__.game.controller.grounded})');
  ok(j.y > 9.2 && !j.g, '空格真实按键：起跳离地', JSON.stringify(j));
  await key('Space', ' ', 80);
  await sleep(90);
  await keyUp('KeyW', 'w');
  ok(await ev('!document.querySelector("#hud-ready").classList.contains("is-hidden")') === false, '启程后 ready 面板收起');
  await shot('qa-game-move.png');
  // 暂停 → 潮钟冻结 → 继续
  await key('Escape', 'Escape'); await sleep(320);
  ok(await ev('window.__CHIRUI__.app.modal?.type') === 'pause' && await ev('window.__CHIRUI__.game.paused'), 'Esc 暂停并冻结潮钟');
  const tPause = await ev('window.__CHIRUI__.game.controller.time');
  await sleep(450);
  ok(Math.abs(await ev('window.__CHIRUI__.game.controller.time') - tPause) < 0.01, '暂停期间潮钟不流逝');
  await shot('qa-pause.png');
  await click('[data-action=resume-run]', 260);
  ok(await ev('!window.__CHIRUI__.game.paused && window.__CHIRUI__.app.modal === null'), '「继续跑」恢复游戏');

  // 4. 真实壁走 + 信标 + 终点（teleport 仅用于缩短 QA；按键与判定都是真实逻辑）
  await ev(`(()=>{const g=window.__CHIRUI__.game; window.__ev=[]; const old=g.controller.emit.bind(g.controller); g.controller.emit=(t,d)=>{ window.__ev.push(t); old(t,d); }; g.debugTeleport(8.8,18.8,-82.4,1); })()`);
  await sleep(250);
  await keyDown('KeyW', 'w');
  await sleep(620);
  await key('Space', ' ', 70);
  await sleep(700);
  const wall = await ev('({wall:!!window.__CHIRUI__.game.controller.wall, ev:window.__ev.slice(-12)})');
  ok(wall.wall || wall.ev.includes('wallStart'), '真实按键触发贴干壁走', wall.ev.join(','));
  await sleep(900);
  await keyUp('KeyW', 'w');
  await sleep(200);
  const cp = await ev('({cp:window.__CHIRUI__.game.controller.nextCheckpoint, ev:window.__ev.slice(-8)})');
  ok(cp.cp >= 2 && cp.ev.includes('checkpoint'), '壁走落地依次点亮信标', JSON.stringify(cp));
  await shot('qa-game-wall.png');
  // 终点：放到门前，按 W 走进去
  await ev(`(()=>{const g=window.__CHIRUI__.game; const f=g.course.finish; g.controller.pos.x=f.x; g.controller.pos.y=f.y; g.controller.pos.z=f.z+4.8; g.controller.vel.x=g.controller.vel.y=g.controller.vel.z=0; g.controller.grounded=true; g.controller.nextCheckpoint=g.course.checkpoints.length; g.world.setCheckpointStates(g.controller.nextCheckpoint); g.world.setFinishActive(true); g.cam.init=false; g._resetCamera(true); })()`);
  await sleep(200);
  await keyDown('KeyW', 'w');
  await sleep(420);
  await keyUp('KeyW', 'w');
  await sleep(1150);
  const r1 = await ev('({screen:window.__CHIRUI__.screen, modal:window.__CHIRUI__.app.modal?.type, phase:window.__CHIRUI__.state.phase, grade:window.__CHIRUI__.app.reportData?.grade, title:document.querySelector(".report-panel h2")?.textContent})');
  ok(r1.modal === 'report' && r1.phase === 'council', '真实跑入终点 → 送达报告', JSON.stringify(r1));
  ok(r1.title === '第一罐愈脉菌' && ['S','A','B','C'].includes(r1.grade), '报告标题与评级生成', r1.grade);
  await shot('qa-report.png');

  // 5. 潮议 → 结果 → 第二潮
  await click('[data-action=go-council]', 400);
  ok(await ev('window.__CHIRUI__.app.modal?.type') === 'council', '打开第一夜潮议');
  ok(await ev('document.querySelectorAll(".choice-card").length') === 3, '潮议三选一');
  await shot('qa-council.png');
  await click('[data-choice=d1_shelter]', 420);
  ok(await ev('window.__CHIRUI__.app.modal?.type') === 'councilResult', '做出选择 → 潮议结果');
  ok(await ev('document.querySelectorAll(".night-note").length') >= 3, '入夜结算逐条列出');
  await shot('qa-council-result.png');
  await click('[data-action=council-continue]', 420);
  ok(await ev('window.__CHIRUI__.state.day') === 2 && await ev('window.__CHIRUI__.screen') === 'dispatch', '进入第二潮 · 回潮');
  ok(await ev('document.querySelectorAll(".job-card").length') === 2, '第二潮仍有两封信');

  // 6. 刷新续玩
  await send('Page.reload');
  await sleep(2300);
  ok(await ev('window.__CHIRUI__.screen') === 'title', '刷新后回到标题');
  ok((await ev('document.querySelector("#btn-primary").innerText')).includes('续跑 · 第二潮'), '标题显示「续跑 · 第二潮」');
  ok(await ev('!document.querySelector("#btn-secondary").hidden'), '存档存在时显示「重新启程」');
  await click('#btn-primary', 450);
  ok(await ev('window.__CHIRUI__.screen') === 'dispatch' && await ev('window.__CHIRUI__.state.day') === 2, '续玩恢复到第二潮潮讯');
  ok((await ev('window.__CHIRUI__.state.trust.nest')) === 52, '存档保留第一夜潮议结果（渡巢信任 52）');

  // 7. 第 2–7 潮走「百根共潮」路径（用会话内 API 快速结算，仍经过真实 UI 潮议点击）
  const rest = [
    ['d2_rash', 'd2_nest_first'], ['d3_dose', 'd3_half_half'], ['d4_ledger', 'd4_report'],
    ['d5_gate', 'd5_trial_mother'], ['d6_truth', 'd6_water_only'], ['d7_lastseed', 'd7_three_seals'],
  ];
  let failed = '';
  for (let i = 0; i < rest.length; i++) {
    const [jid, cid] = rest[i];
    await ev(`(()=>{const A=window.__CHIRUI__; A.beginRun(${JSON.stringify(jid)});})()`);
    await sleep(300);
    await ev(`(()=>{const A=window.__CHIRUI__; const j=A.getJob(${JSON.stringify(jid)}); A.handleRunFinish({time:j.par, dew:3, falls:0, echoIds:[]});})()`);
    await sleep(1180);
    if (!(await ev('window.__CHIRUI__.app.modal?.type === "report"'))) { failed = `day ${i + 2} report missing`; break; }
    await click('[data-action=go-council]', 300);
    await click(`[data-choice=${cid}]`, 300);
    await click('[data-action=council-continue]', 450);
    if (i < rest.length - 1 && !(await ev('window.__CHIRUI__.screen === "dispatch"'))) { failed = `day ${i + 2} dispatch missing`; break; }
  }
  await sleep(700);
  const endInfo = await ev('({screen:window.__CHIRUI__.screen, phase:window.__CHIRUI__.state.phase, ending:window.__CHIRUI__.state.endingId, h:document.querySelector(".ending-hero h1")?.textContent, seen:[...window.__CHIRUI__.app.seenEndings]})');
  ok(!failed, '七潮逐日走完，全程无卡点', failed || 'confluence path');
  ok(endInfo.screen === 'ending' && endInfo.phase === 'ending' && endInfo.h === '百根共潮', '抵达落潮结局「百根共潮」', JSON.stringify(endInfo));
  ok(endInfo.seen.includes('confluence'), '落潮写入已见图鉴');
  await shot('qa-ending.png');
  await ev('window.scrollTo(0, 1350)'); await sleep(350);
  await shot('qa-ending-lower.png');
  await ev('window.scrollTo(0, 0)');
  // 落潮图鉴
  await click('.ending-top [data-action=open-codex]', 500);
  ok(await ev('window.__CHIRUI__.app.modal?.type') === 'codex', '终幕打开落潮图鉴');
  ok(await ev('document.querySelectorAll(".ending-card").length') === 7, '落潮图鉴 7 张卡');
  ok(await ev('document.querySelectorAll(".ending-card:not(.is-locked)").length') === 1, '已见落潮 1/7 标记正确');
  await shot('qa-ending-gallery.png');
  await key('Escape', 'Escape'); await sleep(250);
  // 重新启程
  await click('.ending-hero [data-action=ending-replay]', 500);
  ok(await ev('window.__CHIRUI__.state.day === 1 && window.__CHIRUI__.state.phase === "dispatch" && window.__CHIRUI__.screen === "dispatch"'), '「再跑一季」重置到第一潮，已见落潮保留');
  ok(await ev('window.__CHIRUI__.app.seenEndings.has("confluence")'), '已见落潮跨周目保留');

  // 8. 潮封 → 重试 → 潮封 → 弃信 → 潮议
  await click('[data-action=choose-job][data-job=d1_water]', 260);
  await click('[data-action=launch-run]', 800);
  await key('KeyW', 'w', 120);
  await sleep(160);
  await ev('window.__CHIRUI__.game.limit = 1.3');
  await sleep(1700);
  ok(await ev('window.__CHIRUI__.app.modal?.type') === 'fail', '潮钟走完 → 潮封弹层');
  await shot('qa-fail.png');
  await click('[data-action=retry-run]', 700);
  ok(await ev('window.__CHIRUI__.app.modal === null && window.__CHIRUI__.game.started === false && window.__CHIRUI__.game.controller.time < 0.3'), '「再跑一次」重置潮钟与起跑状态');
  await key('KeyW', 'w', 120);
  await sleep(120);
  await ev('window.__CHIRUI__.game.limit = 0.55');
  await sleep(1300);
  ok(await ev('window.__CHIRUI__.app.modal?.type') === 'fail', '第二次潮封再次出现');
  const beforeAb = await ev('({fame:window.__CHIRUI__.state.metrics.fame, war:window.__CHIRUI__.state.metrics.war, mud:window.__CHIRUI__.state.trust.mud})');
  await click('[data-action=confirm-abandon-fail]', 500);
  const afterAb = await ev('({modal:window.__CHIRUI__.app.modal?.type, phase:window.__CHIRUI__.state.phase, fame:window.__CHIRUI__.state.metrics.fame, war:window.__CHIRUI__.state.metrics.war, mud:window.__CHIRUI__.state.trust.mud})');
  ok(afterAb.modal === 'council' && afterAb.phase === 'council', '弃信 → 不卡流程，直接入夜潮议');
  ok(afterAb.fame === beforeAb.fame - 4 && afterAb.war === beforeAb.war + 1 && afterAb.mud === beforeAb.mud - 2, '弃信惩罚：风誉 −4、裂痕 +1、泥脚会 −2', JSON.stringify({ beforeAb, afterAb }));

  // 9. 总结
  console.log('─'.repeat(64));
  const consErr = consoleErrors.filter(Boolean);
  ok(errors.length === 0, '运行时异常 0', errors.slice(0, 2).join(' | '));
  ok(consErr.length === 0, 'console.error 0', consErr.slice(0, 3).join(' | '));
  const failedChecks = checks.filter((c) => !c.pass);
  console.log(`\n结果：${checks.length - failedChecks.length} / ${checks.length} 通过；console error ${consErr.length}；异常 ${errors.length}。\n`);
  if (errors.length) console.log('异常：', errors.slice(0, 5));
  if (consErr.length) console.log('console error：', consErr.slice(0, 5));
  proc.kill('SIGKILL');
  try { ws.close(); } catch {}
  try { rmSync(profile, { recursive: true, force: true }); } catch {}
  setTimeout(() => process.exit(failedChecks.length || errors.length ? 1 : 0), 100);
}

main().catch((err) => {
  console.error('\nQA 异常中止：', err);
  if (errors.length) console.error('页面异常：', errors.slice(0, 6));
  if (consoleErrors.length) console.error('console errors：', consoleErrors.slice(0, 6));
  proc.kill('SIGKILL');
  setTimeout(() => process.exit(1), 100);
});
