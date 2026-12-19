#!/usr/bin/env node
// 赤蕤 · 野潮 —— 首页星球「变小 + 可拖动」与图志「原地换页不刷新」专项验收。
// 用法：先 ./run.sh；再 node scripts/qa-title.mjs（可选 QA_SHOTS=1 写入 screenshots/qa-*.png）。
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';

const ROOT = resolve(import.meta.dirname, '..');
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const BASE = process.env.CHIRUI_URL || 'http://127.0.0.1:8797';
const SHOTS = process.env.QA_SHOTS === '1';
const SHOT_DIR = resolve(ROOT, 'screenshots');
const port = 9480 + Math.floor(Math.random() * 60);
const profile = resolve(tmpdir(), `chirui-qa-title-${process.pid}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
rmSync(profile, { recursive: true, force: true });
if (SHOTS) mkdirSync(SHOT_DIR, { recursive: true });

const proc = spawn(CHROME, [
  '--headless=new', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
  '--disable-background-networking', '--disable-component-update', '--disable-sync', '--disable-extensions',
  '--force-color-profile=srgb', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--mute-audio',
  `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--window-size=1440,900', 'about:blank',
], { stdio: ['ignore', 'ignore', 'pipe'] });
let chromeErr = ''; proc.stderr.on('data', (d) => { chromeErr += d.toString(); });

let ws; let seq = 0; const pending = new Map(); const errors = []; const consoleErrors = [];
const checks = [];
function ok(cond, label, extra = '') {
  checks.push({ label, pass: !!cond });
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
async function shot(name) {
  if (!SHOTS) return;
  const s = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  writeFileSync(resolve(SHOT_DIR, name), Buffer.from(s.data, 'base64'));
}
async function waitTitle() {
  for (let i = 0; i < 120; i++) {
    if (await ev('!!window.__CHIRUI__ && document.body.dataset.screen === "title"').catch(() => false)) break;
    await sleep(150);
  }
  await sleep(800);
}

async function main() {
  let info = null;
  for (let i = 0; i < 100; i++) {
    try { info = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); break; } catch { await sleep(150); }
  }
  if (!info) throw new Error('Chrome 未启动：' + chromeErr.slice(-400));
  const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); if (m.error) p.rej(new Error(m.error.message)); else p.res(m.result); }
    else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') consoleErrors.push((m.params.args || []).map((a) => a.value ?? a.description ?? '').join(' '));
    else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
  };
  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: BASE + '/' });
  await waitTitle();

  console.log('\n《赤蕤 · 野潮》首页星球 × 图志专项 QA\n' + '─'.repeat(64));
  console.log('\n[一] 首页星球：变小 / 命中 / 拖动 / 惯性 / 键盘');
  const m0 = await ev('window.__CHIRUI__.app.planet.getViewMetrics()');
  ok(m0.scale >= 0.64 && m0.scale <= 0.70, '首屏星球已缩小（场景比例 0.68）', 'scale ' + m0.scale);
  ok(m0.r >= 0.28 * 900 && m0.r <= 0.36 * 900, '星球视半径落在 28%–36% 屏高', `${m0.r}px / 900 = ${(m0.r / 9).toFixed(1)}%`);
  ok(m0.cx > 0.62 * 1440 && m0.cx < 0.78 * 1440 && m0.cy > 0.38 * 900 && m0.cy < 0.58 * 900, '星球构图：右侧偏中，四边留白', `center ${m0.cx},${m0.cy}`);
  const geo = await ev(`(()=>{const r=document.createRange(); r.selectNodeContents(document.querySelector('.title-logo')); const t=r.getBoundingClientRect(); const h=document.querySelector('.title-logo').getBoundingClientRect(); const b=document.querySelector('#btn-primary').getBoundingClientRect(); return {textRight:+t.right.toFixed(1), textLeft:+t.left.toFixed(1), hTop:+h.top.toFixed(1), btn:{x:b.left+b.width/2,y:b.top+b.height/2}, hit:document.elementFromPoint(${m0.cx},${m0.cy})?.id||null, btnHit:!!document.elementFromPoint(b.left+b.width/2,b.top+b.height/2)?.closest('#btn-primary')};})()`);
  ok(geo.textRight < m0.cx - m0.r - 8, '标题字与星球不再重叠', `logo text right ${geo.textRight} < planet left ${(m0.cx - m0.r).toFixed(1)}`);
  ok(geo.hit === 'title-canvas', '星球圆盘中心可命中画布（UI 不再挡住拖拽）');
  ok(geo.btnHit, '「启程」按钮仍可命中（按钮区 pointer-events:auto）');


  console.log('\n[一·蜕月] 模型 / 半径 / 轨道天文 / 潮汐锁定');
  const mo0 = await ev('window.__CHIRUI__.app.planet.getMoonMetrics()');
  ok(mo0.moonRadiusKm === 240 && Math.abs(mo0.moonRadiusRatio - 240 / 5180) < 0.0003, '半径 240 km 对赤蕤 5,180 km 的真实比例', `${mo0.moonRadiusRatio} (物理)`);
  ok(mo0.moonScreen.r >= 20 && mo0.moonScreen.r <= 26 && mo0.displayExaggeration === 1.7, '屏幕半径 22.8px（旧 39px 的 59%），月面细节取 1.7× 可读放大', `r=${mo0.moonScreen.r}, ×${mo0.displayExaggeration}`);
  ok(mo0.moonShader && mo0.moonGeometry === 'SphereGeometry' && mo0.moonVertices > 1000, '月面：48×32 球体 + 自定义 shader（月海 / 高地 / 环形山 / 晨昏线）', `${mo0.moonGeometry} · ${mo0.moonVertices} verts`);
  ok(mo0.orbitRing && mo0.trail, '蜕月有轨道线环与公转拖尾');
  ok(Math.abs(mo0.orbitCenter.x - m0.cx) < 0.2 && Math.abs(mo0.orbitCenter.y - m0.cy) < 0.2, '轨道中心 = 赤蕤球心（不再悬空偏移）', JSON.stringify(mo0.orbitCenter));
  ok(Math.abs(mo0.moonDistanceLocal - mo0.orbitRadiusLocal) < 0.001 && Math.abs(mo0.orbitMinMaxLocal.max - mo0.orbitMinMaxLocal.min) < 0.001, '近圆轨道：全程距球心恒为 1.75 R⊕（e≈0）', `r=${mo0.orbitRadiusLocal}`);
  ok(mo0.prograde && mo0.inclinationDeg >= 26 && mo0.inclinationDeg <= 28.5, '顺行 + 相对赤道面倾角约 27°（斜倾近圆）', `i=${mo0.inclinationDeg}°, prograde=${mo0.prograde}`);
  const kepH = 2 * Math.PI * Math.sqrt((mo0.orbitRadiusKm * 1000) ** 3 / (6.6743e-11 * 0.52 * 5.9722e24)) / 3600;
  ok(Math.abs(kepH - mo0.periodHours) < 0.01 && mo0.periodHours >= 3.25 && mo0.periodHours <= 3.4, '开普勒第三定律：a=9,065 km → T≈3.31 h', `QA 独立算 ${kepH.toFixed(3)}h / 页面 ${mo0.periodHours}h`);
  ok(Math.abs(mo0.angularRatio - 7.16) < 0.05 && Math.abs(mo0.orbitRate - 0.2149) < 0.02, '公转:自转角速度比 7.16 与 23.7h:3.31h 一致（统一时间压缩）', `ratio ${mo0.angularRatio}, ω=${mo0.orbitRate}`);
  ok(mo0.tidallyLocked && mo0.tidalLockErrorDeg < 0.5, '潮汐锁定：月面正面始终朝向赤蕤（误差 0°）', `err ${mo0.tidalLockErrorDeg}°`);
  ok(mo0.orbitScreen.minX > 580 && mo0.orbitScreen.maxX < 1420 && mo0.orbitScreen.minY > 70 && mo0.orbitScreen.maxY < 860, '整条轨道留在画面内（不压顶栏、不出屏）', JSON.stringify(mo0.orbitScreen));
  await shot('qa-title-desktop.png');
  const mmv = await ev(`(async()=>{const w=ms=>new Promise(r=>setTimeout(r,ms)); const p=window.__CHIRUI__.app.planet; const a=p.getMoonMetrics(); await w(900); const b=p.getMoonMetrics(); return {a:a.moonAngleRad,b:b.moonAngleRad, ax:a.moonScreen.x,ay:a.moonScreen.y,bx:b.moonScreen.x,by:b.moonScreen.y};})()`);
  ok(mmv.b > mmv.a + 0.15 && mmv.b < mmv.a + 0.26 && (Math.abs(mmv.bx - mmv.ax) + Math.abs(mmv.by - mmv.ay)) > 5, '0.9s 内公转相位前进 ≈0.19 rad，月亮在轨道上移动', `Δu ${(mmv.b - mmv.a).toFixed(3)} rad · (${mmv.ax},${mmv.ay}) → (${mmv.bx},${mmv.by})`);
  const hover = await ev(`(async()=>{window.dispatchEvent(new PointerEvent('pointermove',{clientX:${m0.cx},clientY:${m0.cy},pointerType:'mouse',bubbles:true})); await new Promise(r=>setTimeout(r,60)); const c=document.querySelector('#title-canvas'); return {grab:c.classList.contains('is-grabbable'), cursor:getComputedStyle(c).cursor};})()`);
  ok(hover.grab && hover.cursor === 'grab', '悬停星球 → grab 光标', hover.cursor);
  const drag = await ev(`(async()=>{const w=ms=>new Promise(r=>setTimeout(r,ms)); const p=window.__CHIRUI__.app.planet; const c=document.querySelector('#title-canvas'); const ev=(t,x,y,ex={})=>c.dispatchEvent(new PointerEvent(t,Object.assign({clientX:x,clientY:y,pointerId:17,pointerType:'mouse',button:0,buttons:1,bubbles:true,cancelable:true},ex))); const a=p.getViewMetrics(); ev('pointerdown',${m0.cx},${m0.cy}); const down=p.getViewMetrics(); const downCls=c.className; for(let i=1;i<=5;i++){ev('pointermove',${m0.cx}+i*24,${m0.cy}); await w(16);} const mid=p.getViewMetrics(); ev('pointerup',${m0.cx}+120,${m0.cy},{buttons:0}); const up=p.getViewMetrics(); await w(600); const after=p.getViewMetrics(); return {a:a.spin,down:{spin:down.spin,dragging:down.dragging,cls:downCls}, mid:{spin:mid.spin,dragging:mid.dragging}, up:{spin:up.spin,dragging:up.dragging,inertia:up.inertia}, after:{spin:after.spin,inertia:after.inertia}, focus:document.activeElement===c};})()`);
  ok(drag.down.dragging && drag.down.cls.includes('is-dragging'), 'pointerdown（星球内）→ 进入拖动状态', JSON.stringify(drag.down));
  ok(drag.mid.dragging && drag.mid.spin > drag.down.spin + 0.5, '向右拖 120px → 自转相位跟手增加', `Δ${(drag.mid.spin - drag.down.spin).toFixed(2)} rad`);
  ok(!drag.up.dragging && drag.up.inertia > 0.4, '松手 → 拖动结束并留下惯性', `inertia ${drag.up.inertia}`);
  ok(drag.after.spin > drag.up.spin + 0.15, '松手后仍顺势转动（惯性）', `+${(drag.after.spin - drag.up.spin).toFixed(2)} rad / 0.6s`);
  ok(drag.focus, '拖动后画布获得焦点（方向键可继续转）');
  await sleep(1800);
  const settled = await ev('window.__CHIRUI__.app.planet.getViewMetrics()');
  ok(Math.abs(settled.inertia) < 0.8 && settled.spin > drag.after.spin, '惯性衰减、自动自转继续', `inertia ${settled.inertia}, spin ${settled.spin}`);
  const keys = await ev(`(async()=>{const w=ms=>new Promise(r=>setTimeout(r,ms)); const p=window.__CHIRUI__.app.planet; const c=document.querySelector('#title-canvas'); const s=p.getViewMetrics().spin; c.focus(); c.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true})); await w(50); const s1=p.getViewMetrics().spin; c.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true})); await w(50); const s2=p.getViewMetrics().spin; return {s,s1,s2};})()`);
  ok(keys.s1 > keys.s + 0.2 && keys.s2 < keys.s1, '← / → 方向键也可转动星球', `${keys.s} → ${keys.s1} → ${keys.s2}`);
  const outside = await ev(`(async()=>{const w=ms=>new Promise(r=>setTimeout(r,ms)); const p=window.__CHIRUI__.app.planet; const c=document.querySelector('#title-canvas'); c.dispatchEvent(new PointerEvent('pointerdown',{clientX:40,clientY:300,pointerId:19,pointerType:'mouse',button:0,buttons:1,bubbles:true,cancelable:true})); await w(20); return {drag:p.getViewMetrics().dragging, active:c.classList.contains('is-dragging')};})()`);
  ok(!outside.drag && !outside.active, '星球圆盘以外按下 → 不抢拖动（文本区可正常划过）');
  // 左拖 / 轻点
  const leftTap = await ev(`(async()=>{const w=ms=>new Promise(r=>setTimeout(r,ms)); const p=window.__CHIRUI__.app.planet; const c=document.querySelector('#title-canvas'); const m=p.getViewMetrics(); const ev=(t,x,y,ex={})=>c.dispatchEvent(new PointerEvent(t,Object.assign({clientX:x,clientY:y,pointerId:21,pointerType:'mouse',button:0,buttons:1,bubbles:true,cancelable:true},ex))); ev('pointerdown',m.cx,m.cy); for(let i=1;i<=3;i++){ev('pointermove',m.cx-i*20,m.cy); await w(16);} ev('pointerup',m.cx-60,m.cy,{buttons:0}); const a=p.getViewMetrics(); await w(60); ev('pointerdown',m.cx,m.cy); await w(30); ev('pointerup',m.cx,m.cy,{buttons:0}); const b=p.getViewMetrics(); return {before:m.spin, afterDrag:a.spin, inertiaAfterDrag:a.inertia, afterTap:b.inertia};})()`);
  ok(leftTap.afterDrag < leftTap.before - 0.1, '向左拖 → 反向转动', `Δ${(leftTap.afterDrag - leftTap.before).toFixed(2)} rad`);
  ok(leftTap.afterTap > 0.2, '轻点星球 → 给一个很小的前推惯性', `inertia ${leftTap.afterTap}`);

  console.log('\n[二] 图志：左侧 / 标签 / 正文内切换 → 原地更新不刷新');
  await ev('document.querySelector(".title-nav [data-action=open-codex]").click()'); await sleep(720);
  ok(await ev('window.__CHIRUI__.app.modal?.type') === 'codex', '图志已打开');
  await ev('window.__ov=document.querySelector(".codex-overlay"); window.__sh=document.querySelector(".codex-shell"); window.__ct=document.querySelector("#codex-content");');
  await sleep(120);
  const noAnim = await ev('document.querySelector(".codex-overlay").getAnimations().filter(a=>a.playState==="running").length + document.querySelector(".codex-shell").getAnimations().filter(a=>a.playState==="running").length');
  ok(noAnim === 0, '入场动画结束后无 running 动画');
  const step1 = await ev(`(async()=>{const w=ms=>new Promise(r=>setTimeout(r,ms)); document.querySelector('[data-codex-chapter="1"]').click(); await w(90); return {sameOv:document.querySelector('.codex-overlay')===window.__ov, sameSh:document.querySelector('.codex-shell')===window.__sh, sameCt:document.querySelector('#codex-content')===window.__ct, h:document.querySelector('.codex-chapter h2')?.textContent, active:document.querySelector('.codex-item.is-active')?.dataset.codexChapter, tab:document.querySelector('.codex-tab.is-active')?.dataset.codexTab, aria:document.querySelector('.codex-tab.is-active')?.getAttribute('aria-current'), scroll:document.querySelector('#codex-content').scrollTop, anims:document.querySelector('.codex-overlay').getAnimations().filter(a=>a.playState==='running').length};})()`);
  ok(step1.sameOv && step1.sameSh && step1.sameCt, '点左侧卷 02 → 弹层 / 外壳 / 正文容器节点原封不动');
  ok(step1.h === '九根湾' && step1.active === '1' && step1.aria === 'page' && step1.scroll === 0, '章节内容 / active / aria-current / 滚动位置正确', step1.h);
  ok(step1.anims === 0, '切换后没有重播入场动画');
  const step2 = await ev(`(async()=>{const w=ms=>new Promise(r=>setTimeout(r,ms)); document.querySelector('[data-codex-action=next-chapter]').click(); await w(90); const a={same:document.querySelector('.codex-overlay')===window.__ov, h:document.querySelector('.codex-chapter h2')?.textContent, focus:document.activeElement?.dataset?.codexChapter||null}; document.querySelector('[data-codex-action=prev-chapter]').click(); await w(90); a.h2=document.querySelector('.codex-chapter h2')?.textContent; a.same2=document.querySelector('.codex-overlay')===window.__ov; return a;})()`);
  ok(step2.same && step2.h === '蕤民' && step2.h2 === '九根湾' && step2.same2, '正文底部「上一卷 / 下一卷」也原地更新', `${step2.h} → ${step2.h2}`);
  ok(step2.focus === '2', '翻章后焦点交给新 active 章节，不丢键盘位', `focus chapter ${step2.focus}`);
  const tabs = await ev(`(async()=>{const w=ms=>new Promise(r=>setTimeout(r,ms)); const r={}; const tab=s=>document.querySelector('[data-codex-tab='+s+']').click(); tab('people'); await w(90); r.people={same:document.querySelector('.codex-overlay')===window.__ov, n:document.querySelectorAll('#codex-list .codex-item').length, h:document.querySelector('.codex-person h2')?.textContent, aria:document.querySelector('.codex-tab.is-active')?.dataset.codexTab, oldAria:document.querySelector('[data-codex-tab=chapters]').getAttribute('aria-current')}; document.querySelector('[data-codex-char=zhishuo]').click(); await w(90); r.person2={h:document.querySelector('.codex-person h2')?.textContent, active:document.querySelector('.codex-item.is-active')?.dataset.codexChar, same:document.querySelector('.codex-overlay')===window.__ov}; tab('places'); await w(110); r.places={same:document.querySelector('.codex-overlay')===window.__ov, labels:document.querySelectorAll('.bay-map .map-label').length, h:document.querySelector('.place-detail h2')?.textContent}; const list=document.querySelector('#codex-list'); list.style.maxHeight='300px'; list.style.flex='0 1 auto'; const max=list.scrollHeight-list.clientHeight; list.scrollTop=Math.min(90,max); r.listBefore=list.scrollTop; document.querySelector('.bay-map [data-place=nursery]').dispatchEvent(new MouseEvent('click',{bubbles:true})); await w(90); r.place2={h:document.querySelector('.place-detail h2')?.textContent, same:document.querySelector('.codex-overlay')===window.__ov, listAfter:document.querySelector('#codex-list').scrollTop, max}; tab('echoes'); await w(90); r.echoes={h:document.querySelector('.codex-echo h2')?.textContent, n:document.querySelectorAll('#codex-list .codex-item').length}; document.querySelector('[data-codex-echo=echo_salt]').click(); await w(90); r.echo2={h:document.querySelector('.codex-echo h2')?.textContent, same:document.querySelector('.codex-overlay')===window.__ov}; tab('endings'); await w(90); r.endings={n:document.querySelectorAll('.ending-card').length, h:document.querySelector('.ending-detail h3')?.textContent}; document.querySelector('.ending-card[data-codex-ending=war]').click(); await w(90); r.ending2={h:document.querySelector('.ending-detail h3')?.textContent, active:document.querySelector('.codex-item.is-active')?.dataset.codexEnding, same:document.querySelector('.codex-overlay')===window.__ov}; return r;})()`);
  ok(tabs.people.same && tabs.people.n === 10 && tabs.people.h === '阿蹊' && tabs.people.aria === 'people' && tabs.people.oldAria === null, '切「人物」→ 原地换栏，10 人列表 / active / aria 正确');
  ok(tabs.person2.h === '枝朔' && tabs.person2.active === 'zhishuo' && tabs.person2.same, '点左侧人物「枝朔」→ 原地换详情');
  ok(tabs.places.same && tabs.places.labels === 13 && tabs.places.h === '风驿·听树台', '切「潮图」→ 13 地点仍完整');
  ok(tabs.place2.h === '育树台' && tabs.place2.same && tabs.place2.listAfter === tabs.listBefore, '潮图点「育树台」→ 原地换详情，左侧列表滚动位置保留', `list scroll ${tabs.listBefore} → ${tabs.place2.listAfter} (max ${tabs.place2.max})`);
  ok(tabs.echoes.n === 3 && tabs.echo2.same && tabs.echo2.h === '一枚还在潮水里的回声', '回声列表与回声详情原地切换', tabs.echo2.h);
  ok(tabs.endings.n === 7 && tabs.ending2.same && tabs.ending2.active === 'war', '落潮列表 / 落潮卡切换原地更新', tabs.ending2.h);
  const gloss = await ev(`(async()=>{const w=ms=>new Promise(r=>setTimeout(r,ms)); document.querySelector('[data-codex-tab=glossary]').click(); await w(100); const inp=document.querySelector('#glossary-search'); inp.focus(); inp.value='潮眼'; inp.dispatchEvent(new Event('input',{bubbles:true})); await w(80); const a={focus:document.activeElement===inp, sameInput:document.querySelector('#glossary-search')===inp, n:document.querySelectorAll('.gloss-item').length, count:document.querySelector('#glossary-count')?.textContent}; inp.value='zzzz'; inp.dispatchEvent(new Event('input',{bubbles:true})); await w(80); a.empty=!!document.querySelector('.glossary-empty'); a.focus2=document.activeElement===inp; a.sameInput2=document.querySelector('#glossary-search')===inp; a.count2=document.querySelector('#glossary-count')?.textContent; return a;})()`);
  ok(gloss.focus && gloss.sameInput, '词典输入框在打字后仍是同一个节点并保持焦点');
  ok(gloss.n >= 1 && /条/.test(gloss.count), '搜「潮眼」→ 结果即时刷新', `${gloss.count}, ${gloss.n} 条`);
  ok(gloss.empty && gloss.focus2 && gloss.sameInput2 && gloss.count2 === '0 条', '无结果提示 + 输入框仍保持焦点');
  const scrollCase = await ev(`(async()=>{const w=ms=>new Promise(r=>setTimeout(r,ms)); document.querySelector('[data-codex-tab=chapters]').click(); await w(90); const ct=document.querySelector('#codex-content'); ct.scrollTop=400; document.querySelector('[data-codex-chapter="4"]').click(); await w(90); return {h:document.querySelector('.codex-chapter h2')?.textContent, scroll:document.querySelector('#codex-content').scrollTop, same:document.querySelector('.codex-overlay')===window.__ov, ctSame:document.querySelector('#codex-content')===window.__ct};})()`);
  ok(scrollCase.same && scrollCase.ctSame && scrollCase.scroll === 0 && scrollCase.h === '旧人与长庚号', '正文滚动后换章 → 回到新章顶部，容器不换', scrollCase.h);
  await shot('qa-codex-local.png');
  await ev(`window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`); await sleep(250);
  ok(await ev('window.__CHIRUI__.app.modal === null && !document.querySelector(".codex-overlay")'), 'Esc 关闭图志');

  console.log('\n[三] 390×844 手机：星球更小 / 触摸拖动 / 图志不刷新');
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await send('Page.reload'); await waitTitle();
  const mm = await ev('window.__CHIRUI__.app.planet.getViewMetrics()');
  ok(mm.r >= 0.18 * 844 && mm.r <= 0.28 * 844, '手机星球视半径约 19%–28% 屏高', `${mm.r}px / 844 = ${(mm.r / 8.44).toFixed(1)}%`);
  ok(await ev('document.documentElement.scrollWidth <= innerWidth + 1'), '手机标题无横向溢出');
  const mo = await ev(`(()=>{const c=document.querySelector('#title-canvas'); const e=document.elementFromPoint(${mm.cx},${mm.cy}); const f=document.querySelector('.title-foot .foot-mid'); return {hit:e?.id||e?.tagName, hint:!!f && f.offsetParent!==null && f.getBoundingClientRect().height>0, hintText:f?.innerText.trim()||''};})()`);
  ok(mo.hit === 'title-canvas', '手机星球中心可命中画布');
  ok(mo.hint && /拖动/.test(mo.hintText), '手机页脚保留「按住左右拖动」提示', mo.hintText);
  const mdrag = await ev(`(async()=>{const w=ms=>new Promise(r=>setTimeout(r,ms)); const p=window.__CHIRUI__.app.planet; const c=document.querySelector('#title-canvas'); const e=(t,x,y,ex={})=>c.dispatchEvent(new PointerEvent(t,Object.assign({clientX:x,clientY:y,pointerId:31,pointerType:'touch',button:0,buttons:1,bubbles:true,cancelable:true},ex))); const a=p.getViewMetrics(); e('pointerdown',${mm.cx},${mm.cy}); for(let i=1;i<=4;i++){e('pointermove',${mm.cx}+i*14,${mm.cy}); await w(16);} const b=p.getViewMetrics(); e('pointerup',${mm.cx}+56,${mm.cy},{buttons:0}); await w(30); return {before:a.spin, mid:b.spin, dragging:b.dragging, after:p.getViewMetrics().dragging};})()`);
  ok(mdrag.dragging && mdrag.mid > mdrag.before + 0.1 && !mdrag.after, '手机触摸左右拖星球 → 可转', `Δ${(mdrag.mid - mdrag.before).toFixed(2)} rad`);
  await shot('qa-title-mobile.png');
  await ev('document.querySelector(".title-nav [data-action=open-codex]").click()'); await sleep(650);
  await ev('window.__mov=document.querySelector(".codex-overlay"); window.__mct=document.querySelector("#codex-content");');
  const mcodex = await ev(`(async()=>{const w=ms=>new Promise(r=>setTimeout(r,ms)); const main=document.querySelector('.codex-main'); const a={sw:main.scrollWidth, cw:main.clientWidth, same:true}; document.querySelector('[data-codex-tab=people]').click(); await w(100); a.same=document.querySelector('.codex-overlay')===window.__mov; a.h=document.querySelector('.codex-person h2')?.textContent; a.labels=document.querySelectorAll('.codex-tab').length; document.querySelector('[data-codex-tab=places]').click(); await w(100); a.same2=document.querySelector('.codex-overlay')===window.__mov; a.sameCt=document.querySelector('#codex-content')===window.__mct; a.mainW=main.getBoundingClientRect().width; a.iww=innerWidth; return a;})()`);
  ok(mcodex.same && mcodex.same2 && mcodex.sameCt, '手机图志切栏 / 切潮图仍不重建弹层');
  ok(mcodex.mainW <= mcodex.iww && mcodex.sw === mcodex.cw, '手机图志正文不横向撑破', `main ${mcodex.mainW}/${mcodex.iww}, scrollW ${mcodex.sw}/${mcodex.cw}`);
  await shot('qa-codex-mobile.png');
  await ev(`window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`); await sleep(200);

  console.log('─'.repeat(64));
  const ce = consoleErrors.filter(Boolean);
  ok(errors.length === 0, '运行时异常 0', errors.slice(0, 2).join(' | '));
  ok(ce.length === 0, 'console.error 0', ce.slice(0, 2).join(' | '));
  const failed = checks.filter((c) => !c.pass);
  console.log(`\n结果：${checks.length - failed.length} / ${checks.length} 通过；console error ${ce.length}；异常 ${errors.length}。\n`);
  proc.kill('SIGKILL'); try { ws.close(); } catch {} try { rmSync(profile, { recursive: true, force: true }); } catch {}
  setTimeout(() => process.exit(failed.length || errors.length ? 1 : 0), 100);
}

main().catch((err) => {
  console.error('\nQA 异常中止：', err);
  if (errors.length) console.error('页面异常：', errors.slice(0, 6));
  if (consoleErrors.length) console.error('console errors：', consoleErrors.slice(0, 6));
  proc.kill('SIGKILL');
  setTimeout(() => process.exit(1), 100);
});
