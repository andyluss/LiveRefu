import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/sim/engine.js';
import { catchUpOffline, OFFLINE_MAX_EQUIV_PHASES, OFFLINE_RATE } from '../src/sim/offline.js';
import { resolveEnding, endingChecklist, ENDING_CRITERIA } from '../src/sim/ending.js';
import { computeEffects, slotPreview, trackVolumeCount, endingSignals, readyForFinale, volumeCount, graduatedCount } from '../src/sim/selectors.js';
import { PHASE_SECONDS, METHODS, EDITIONS, VOLUMES, EVENTS, LOOSE_PAGES, APPRENTICES } from '../src/content/index.js';

const clone = (x) => JSON.parse(JSON.stringify(x));
const first = 'first';
function pickId(ev, pick) {
  if (typeof pick === 'function') return pick(ev);
  if (pick && typeof pick === 'object' && pick[ev.id]) return pick[ev.id];
  if (typeof pick === 'string' && pick !== 'first' && ev.options.some((o) => o.id === pick)) return pick;
  return ev.options[0].id;
}
function resolveAll(s, pick = first) {
  let guard = 0;
  while (s.activeEvent && guard++ < 30) {
    const ev = E.getEventById(s.activeEvent);
    s = E.resolveEvent(s, pickId(ev, pick));
  }
  return s;
}
function tickPhase(s, pick = first) {
  const remain = Math.max(0.001, (1 - s.phaseT) * PHASE_SECONDS + 0.002);
  let next = E.advance(s, remain);
  next = resolveAll(next, pick);
  return next;
}
function runToPhase(s, target, pick = first) {
  let guard = 0;
  while (s.phase < target && guard++ < 60) s = tickPhase(s, pick);
  assert.ok(s.phase >= target, `未能到第 ${target} 潮`);
  return s;
}
function stateAt13(over = {}) {
  const s = E.createRun(0);
  s.phase = 13; s.phaseT = 0;
  s.lastSeen = 0;
  return Object.assign(s, over);
}
function withVolumes(n) {
  const out = {};
  for (let i = 0; i < n; i++) out[VOLUMES[i].id] = 'fine';
  return out;
}
function withGrads(n) {
  const a = { tang: { stage: 0, task: null, graduated: false, stayed: null, path: null, bond: 0 }, li: { stage: 0, task: null, graduated: false, stayed: null, path: null, bond: 0 }, man: { stage: 0, task: null, graduated: false, stayed: null, path: null, bond: 0 } };
  for (const id of ['tang', 'li', 'man'].slice(0, n)) { a[id].stage = 3; a[id].graduated = true; a[id].path = 'teacher'; }
  return a;
}

test('初始状态与用户规格一致', () => {
  const s = E.createRun(1234);
  assert.equal(s.version, 1);
  assert.equal(s.phase, 1); assert.equal(s.phaseT, 0);
  assert.equal(s.pages, 36); assert.equal(s.insight, 18); assert.equal(s.readers, 44);
  assert.equal(s.cash, 180); assert.equal(s.trust, 56); assert.equal(s.boundary, 68); assert.equal(s.morale, 58); assert.equal(s.grant, 22);
  assert.equal(s.accessPolicy, 'gift'); assert.equal(s.budgetMode, 'steady'); assert.equal(s.robotPolicy, 'three-seal');
  assert.deepEqual(s.robots, { yan: 1, ye: 1, ting: 1 });
  assert.deepEqual(s.slots, [{ track: 'nature', mode: 'close' }, { track: 'poetry', mode: 'flow' }, null]);
  assert.equal(s.distress, 0); assert.equal(s.crowdFunds, 0); assert.equal(s.commissions, 0); assert.equal(s.loan, null);
  assert.equal(s.energyHike, false); assert.equal(s.ended, false); assert.equal(s.endingId, null);
  assert.equal(Object.values(s.apprentices).every((a) => a.stage === 0 && !a.task && !a.graduated), true);
  assert.equal(s.notes.length, 1); assert.ok(s.notes[0].title.includes('到馆'));
  // 初始账：收入 22 + 17，支出 53，净 −14
  const fx = computeEffects(s);
  assert.equal(fx.cash.income, 39); assert.equal(fx.cash.expenses, 53); assert.equal(fx.cash.net, -14);
  assert.equal(fx.cash.repair, 7);
  assert.equal(s.lastSeen, 1234);
});

test('潮眼预览与选择：活页/烛思/阅众/边界/馆心按最终公式结算', () => {
  const s0 = E.createRun(0);
  const p0 = slotPreview(s0, s0.slots[0]);
  const p1 = slotPreview(s0, s0.slots[1]);
  assert.ok(Math.abs(p0.pages - 5.8303872) < 1e-6, `细读活页 ${p0.pages}`);
  assert.ok(Math.abs(p0.insight - 1.9) < 1e-9);
  assert.ok(Math.abs(p0.boundary - 0.4) < 1e-9);
  assert.ok(Math.abs(p1.pages - 8.0167824) < 1e-6, `流读活页 ${p1.pages}`);
  assert.ok(Math.abs(p1.readers - 1.4) < 1e-9);
  assert.ok(Math.abs(p1.morale - 0.6) < 1e-9);
  assert.equal(p0.volMul, 1);
  // 同卷种藏卷加成：+12%
  const s1 = E.curateVolume(s0, 'nature-1', 'fine');
  assert.ok(trackVolumeCount(s1, 'nature') === 1);
  assert.ok(Math.abs(slotPreview(s1, s1.slots[0]).volMul - 1.12) < 1e-9);
  // 空槽 / 未选卷种
  assert.equal(slotPreview(s0, null), null);
  const s2 = E.setSlot(s0, 2, 'stars', 'close');
  assert.deepEqual(s2.slots[2], { track: 'stars', mode: 'close' });
  assert.equal(s0.slots[2], null, '不可变更新：原状态不变');
  const s3 = E.setSlot(s2, 2, null);
  assert.equal(s3.slots[2], null);
  assert.throws(() => E.setSlot(s0, 4, 'nature', 'close'), /潮眼/);
  assert.throws(() => E.setSlot(s0, 0, 'nope', 'close'), /未知卷种/);
  assert.throws(() => E.setSlot(s0, 0, 'nature', 'nope'), /未知读法/);
  // 潮汐：晨潮 +20% 活页；午潮 −25% 页 / +25% 烛思
  const sNoon = { ...s0, phase: 2 };
  const sNoonFx = computeEffects(sNoon).slots[0];
  assert.ok(Math.abs(sNoonFx.pages / p0.pages - (1 / 1.2)) < 1e-9);
  // 用度 / 共阅 / 机器人政策
  const ample = computeEffects(E.setBudgetMode(s0, 'ample'));
  assert.equal(ample.cash.budget, 12); assert.equal(ample.cash.expenses, 65);
  const lean = computeEffects(E.setBudgetMode(s0, 'lean'));
  assert.equal(lean.cash.budget, -9); assert.equal(lean.rates.morale < fxMorale(s0), true);
  const free = computeEffects(E.setAccessPolicy(s0, 'free'));
  assert.equal(free.cash.access, 0); assert.equal(free.rates.readers > computeEffects(s0).rates.readers, true);
  const card = computeEffects(E.setAccessPolicy(s0, 'card'));
  assert.equal(card.cash.access, Math.round(44 * 0.76));
  const copilot = computeEffects(E.setRobotPolicy(s0, 'copilot'));
  assert.ok(copilot.rates.boundary < 0);
  const sealed = computeEffects(E.setRobotPolicy(s0, 'sealed'));
  assert.equal(sealed.robot.active, false); assert.equal(sealed.robot.factor, 0);
});
function fxMorale(s) { return computeEffects(s).rates.morale; }

test('潮钟：90 秒一潮，事件出现即停表；选项结算、旗标与效果只结算一次', () => {
  const s0 = E.createRun(0);
  const sMid = E.advance(s0, 45);
  assert.equal(sMid.phase, 1); assert.ok(Math.abs(sMid.phaseT - 0.5) < 1e-6);
  assert.equal(sMid.activeEvent, null);
  assert.ok(sMid.pages > 36);
  const s1 = E.advance(s0, PHASE_SECONDS);
  assert.equal(s1.phase, 2); assert.equal(s1.phaseT, 0);
  assert.equal(s1.activeEvent, 'night-school');
  assert.equal(s1.ledger.length, 1);
  assert.equal(s1.cash, 166, '第 1 潮净 −14 → 166');
  assert.equal(s1.energyHike, false);
  // 有信时 advance 不推进
  const frozen = E.advance(s1, 60);
  assert.equal(frozen.phase, 2); assert.equal(frozen.phaseT, 0);
  // 选项：开夜校
  const s2 = E.resolveEvent(s1, 'open-night-school');
  assert.equal(s2.activeEvent, null);
  assert.equal(s2.flags.nightSchool, true); assert.equal(s2.flags.nightSchoolFull, true);
  assert.equal(s2.cash, s1.cash - 22);
  assert.ok(Math.abs(s2.trust - (s1.trust + 3)) < 1e-9); assert.ok(Math.abs(s2.morale - (s1.morale + 2)) < 1e-9);
  assert.equal(s2.stats.eventsResolved, 1);
  assert.ok(s2.seenEvents.includes('night-school'));
  assert.equal(s2.eventHistory.length, 1);
  assert.equal(s2.eventHistory[0].optionId, 'open-night-school');
  assert.equal(s2.lastResolution.eventId, 'night-school');
  assert.ok(s2.notes.some((n) => n.kind === 'event'));
  // 再推进一潮：instant-offer 出现
  const s3raw = E.advance(s2, PHASE_SECONDS);
  assert.equal(s3raw.phase, 3); assert.equal(s3raw.activeEvent, 'instant-offer');
  const s3 = E.resolveEvent(s3raw, 'search-only');
  // 不会重复触发 night-school
  assert.equal(s3.seenEvents.filter((x) => x === 'night-school').length, 1);
  // 未知选项 / 无信用错误
  assert.throws(() => E.resolveEvent(E.createRun(0), 'open-night-school'), /没有等你回应/);
  assert.throws(() => E.resolveEvent(s3raw, 'nope'), /没有选项/);
});

test('事件链：条件事件按旗标与资源触发；全量合作后「云答/工会」不互斥错乱', () => {
  // 1) 全量合作：phase 8 应触发 cloud-answer 而不是 union
  const fullPick = { 'instant-offer': 'full-deal', 'robot-boundary': 'observe', 'grant-audit': 'perf', 'poem-ad': 'license', 'flood': 'seal', 'grant-renewal': 'performance', 'tide-school': 'ban', 'festival': 'sponsor', 'copyright': 'coedition', 'night-school': 'open-night-school' };
  const a = runToPhase(E.createRun(0), 8, fullPick);
  assert.ok(a.seenEvents.includes('cloud-answer'), '签下万卷云后应收到云答来信');
  assert.ok(!a.seenEvents.includes('union'), '全量合作后不应再触发工会联合信');
  assert.equal(a.flags.dealRestructured, true, '云答第一选项（收回授权）已生效');
  assert.equal(a.seenEvents.length, new Set(a.seenEvents).size, '事件不重复');
  assert.equal(a.eventHistory.length, a.seenEvents.length);

  // 2) 只搜答案：phase 8 触发 union，不触发 cloud-answer
  const searchPick = { 'instant-offer': 'search-only' };
  const b = runToPhase(E.createRun(0), 8, searchPick);
  assert.ok(b.seenEvents.includes('union'));
  assert.ok(!b.seenEvents.includes('cloud-answer'));
  assert.equal(b.flags.dealSearch, true);

  // 3) 拒绝合作：union 仍按条件出现（未签任何约）
  const c = runToPhase(E.createRun(0), 8, { 'instant-offer': 'decline' });
  assert.ok(c.seenEvents.includes('union'));
  assert.ok(!c.seenEvents.includes('cloud-answer'));

  // 4) 现金流为负会补上债务提醒（条件事件，不占固定相位）
  const poor = E.createRun(0);
  poor.cash = -5;
  const poor2 = resolveAll(E.advance(poor, PHASE_SECONDS), first);
  assert.ok(poor2.seenEvents.includes('debt-warning'), '负现金应触发债务提醒');
  assert.ok(poor2.notes.some((n) => n.kind === 'event' && /债|借款|共筹/.test(n.title + n.text)) || poor2.eventHistory.some((h) => h.eventId === 'debt-warning'));
});

test('学徒：亲授/共读/田野三学段，三段后答辩，答辩结果写入去向', () => {
  let s = E.createRun(0);
  // 田野（1 潮，−8 活页，合拍 阿棠额外 +1 烛思）
  const before = s;
  s = E.startLesson(s, 'tang', 'field');
  assert.equal(s.pages, before.pages - 8);
  assert.equal(s.apprentices.tang.task.totalSec, 90);
  assert.equal(s.apprentices.tang.task.remainingSec, 90);
  assert.equal(before.apprentices.tang.task, null, '不可变');
  assert.throws(() => E.startLesson(s, 'tang', 'field'), /还有一程/);
  assert.equal(E.canStartLesson(s, 'tang', 'close'), false);
  // 推进一潮：第一段完成 + 事件出现
  s = resolveAll(E.advance(s, 90), first);
  assert.equal(s.phase, 2);
  assert.equal(s.apprentices.tang.stage, 1); assert.equal(s.apprentices.tang.task, null);
  assert.equal(s.stats.lessonsDone, 1);
  // 第二、三段：亲授（−2 烛思/潮）
  s = E.startLesson(s, 'tang', 'close');
  s = tickPhase(s); // phase 3
  assert.equal(s.apprentices.tang.stage, 2);
  s = E.startLesson(s, 'tang', 'close');
  s = tickPhase(s); // phase 4
  assert.equal(s.apprentices.tang.stage, 3);
  assert.equal(E.canStartLesson(s, 'tang', 'close'), false);
  assert.throws(() => E.startLesson(s, 'tang', 'close'), /课业已满/);
  // 三段之前不能答辩
  const mid = E.createRun(0);
  assert.throws(() => E.startDefense(mid, 'tang'), /还没有读完/);
  // 出师答辩
  s = E.startDefense(s, 'tang');
  assert.equal(s.activeEvent, 'defense-tang');
  assert.throws(() => E.startLesson(s, 'tang', 'close'), /课业已满/);
  s = E.resolveEvent(s, 'poet');
  assert.equal(s.apprentices.tang.graduated, true);
  assert.equal(s.apprentices.tang.path, 'poet');
  assert.equal(s.seenEvents.includes('defense-tang'), true);
  assert.throws(() => E.startDefense(s, 'tang'), /已经出师|已经举行/);
  // 阿栎更合拍共读；小满更合拍亲授（字段与配置一致）
  for (const [id, liked] of [['tang', 'field'], ['li', 'group'], ['man', 'close']]) {
    const a = APPRENTICES.find((x) => x.id === id);
    assert.equal(a.likedMethod, liked);
  }
});

test('入藏 / 拾页 / 共筹 / 代工 / 借款与自动扣还', () => {
  // 入藏
  let s = E.createRun(0);
  s = E.curateVolume(s, 'nature-1', 'fine');
  assert.equal(s.pages, 36 - 20); assert.equal(s.insight, 18 + 8); assert.equal(s.trust, 57);
  assert.equal(s.curated['nature-1'], 'fine'); assert.equal(s.stats.volumesCurated, 1);
  assert.throws(() => E.curateVolume(s, 'nature-1', 'fine'), /已经入藏/);
  assert.throws(() => E.curateVolume(s, 'st-1', 'fine'), /没有这一卷/);
  assert.throws(() => E.curateVolume(s, 'stars-1', 'fine'), /活页不够/);
  // 拾页
  const page = LOOSE_PAGES[0];
  s = E.collectPage(s, page.id);
  assert.ok(s.foundPages.includes(page.id));
  assert.equal(s.pages, 16 + page.reward);
  assert.equal(s.stats.pagesCollected, 1);
  assert.throws(() => E.collectPage(s, page.id), /已经拾起/);
  assert.throws(() => E.collectPage(s, 'nope'), /没有这张游页/);

  // 共筹：每季 2 次、间隔 2 潮；+55/+35
  let c = E.createRun(0);
  c = E.crowdfund(c);
  assert.equal(c.cash, 235); assert.equal(c.crowdFunds, 1); assert.equal(c.trust, 55); assert.equal(c.morale, 59);
  assert.throws(() => E.crowdfund(c), /刚捐过/);
  c = runToPhase(c, 3, first);
  const cBefore = c.cash;
  c = E.crowdfund(c);
  assert.equal(c.cash, cBefore + 35); assert.equal(c.crowdFunds, 2);
  assert.throws(() => E.crowdfund(c), /两次/);

  // 代工：每季 3 次，−6 页 +16 贝
  let w = E.createRun(0);
  for (let i = 1; i <= 3; i++) { w = E.takeCommission(w); assert.equal(w.commissions, i); assert.equal(w.pages, 36 - 6 * i); assert.equal(w.cash, 180 + 16 * i); }
  assert.throws(() => E.takeCommission(w), /三次/);

  // 借款：+120，4 潮后自动扣 140；提前还清后不能再借
  let l = E.createRun(0);
  l = E.takeLoan(l);
  assert.equal(l.cash, 300); assert.equal(l.loan.amount, 120); assert.equal(l.loan.dueAmount, 140);
  assert.equal(l.loan.duePhase, 5); assert.equal(l.flags.loanTaken, true);
  assert.throws(() => E.takeLoan(l), /还没有结清/);
  l = E.repayLoan(l);
  assert.equal(l.cash, 160); assert.equal(l.loan, null); assert.equal(l.flags.loanRepaid, true);
  assert.throws(() => E.takeLoan(l), /借过一次/);

  // 自动扣还成功
  let auto = E.takeLoan(E.createRun(0));
  auto = runToPhase(auto, 5, first);
  assert.equal(auto.loan, null);
  assert.equal(auto.flags.loanRepaid, true);
  assert.ok(auto.ledger.some((row) => row.loan && row.loan.status === 'repaid' && row.loan.amount === 140));
  assert.ok(auto.ledger.every((row) => row.cashAfter === undefined || Number.isFinite(row.cashAfter)));

  // 违约：余额不足 → loanDefaulted + 额外 distress
  let bad = E.createRun(0);
  bad = E.takeLoan(bad);
  bad.cash = -1000;
  bad = runToPhase(bad, 5, first);
  assert.equal(bad.loan, null);
  assert.equal(bad.flags.loanDefaulted, true);
  assert.ok(bad.distress >= 1);
  assert.ok(bad.ledger.some((row) => row.loan && row.loan.status === 'defaulted'));
});

test('机器人：三缄 / 共驾 / 封存；限位器升级 42+2 → 78+5', () => {
  let s = E.createRun(0);
  s = E.upgradeRobot(s, 'yan');
  assert.deepEqual({ cash: s.cash, insight: s.insight, yan: s.robots.yan }, { cash: 138, insight: 16, yan: 2 });
  s = E.upgradeRobot(s, 'yan');
  assert.deepEqual({ cash: s.cash, insight: s.insight, yan: s.robots.yan }, { cash: 60, insight: 11, yan: 3 });
  assert.throws(() => E.upgradeRobot(s, 'yan'), /最高档/);
  assert.throws(() => E.upgradeRobot(s, 'nope'), /没有这台/);
  assert.throws(() => E.upgradeRobot({ ...E.createRun(0), cash: 0 }, 'ye'), /卷贝不够/);
  assert.throws(() => E.upgradeRobot({ ...E.createRun(0), insight: 0 }, 'ye'), /烛思不够/);
  const sealed = E.setRobotPolicy(E.createRun(0), 'sealed');
  const fx = computeEffects(sealed);
  assert.equal(fx.robot.active, false); assert.equal(fx.robot.factor, 0);
  assert.ok(fx.rates.boundary > computeEffects(E.createRun(0)).rates.boundary);
  const copilot = computeEffects(E.setRobotPolicy(E.createRun(0), 'copilot'));
  assert.equal(copilot.robot.active, true); assert.ok(copilot.robot.factor > 1);
  assert.ok(copilot.rates.boundary < 0);
  assert.throws(() => E.setRobotPolicy(s, 'nope'), /未知机器人政策/);
  assert.throws(() => E.setAccessPolicy(s, 'nope'), /未知共阅方案/);
  assert.throws(() => E.setBudgetMode(s, 'nope'), /未知用度/);
});

test('潮息：离线不推潮钟 / 不触发事件 / 不结课；8 潮等量上限，折率 0.6', () => {
  let s0 = E.createRun(0);
  s0 = E.advance(s0, 30);
  const baseRates = computeEffects(s0).rates;
  // < 45 秒不弹
  const early = catchUpOffline(s0, 44_000);
  assert.equal(early.report, null);
  assert.equal(early.state.pages, s0.pages);
  assert.equal(early.state.lastSeen, 44_000);
  // 5 分钟 = 3.333 潮等量 → 折率 2
  const five = catchUpOffline(s0, 300_000);
  assert.ok(five.report);
  assert.equal(five.report.equivPhases, 3.3);
  assert.ok(Math.abs(five.report.bankedSec - 300) < 1);
  assert.equal(five.state.phase, s0.phase); assert.equal(five.state.phaseT, s0.phaseT);
  assert.equal(five.state.activeEvent, s0.activeEvent);
  assert.equal(five.state.cash, s0.cash); assert.equal(five.state.trust, s0.trust); assert.equal(five.state.boundary, s0.boundary); assert.equal(five.state.morale, s0.morale);
  assert.equal(five.state.stats.lessonsDone, 0);
  assert.ok(five.report.gain.pages > 0); assert.ok(five.report.gain.insight > 0);
  assert.ok(five.state.pages > s0.pages);
  assert.ok(five.state.notes.some((n) => n.kind === 'idle'));
  // 1 小时：超过 8 潮等量 → 封顶 720 秒等量、折率 4.8
  const hour = catchUpOffline(s0, 3_600_000);
  assert.equal(hour.report.cappedByEquiv, true);
  assert.equal(hour.report.bankedSec, 720);
  assert.equal(hour.report.equivPhases, OFFLINE_MAX_EQUIV_PHASES);
  assert.equal(hour.report.rate, OFFLINE_RATE);
  assert.ok(Math.abs(hour.report.gain.pages - Math.round(baseRates.pages * 8 * 0.6)) <= 1);
  // 24 小时：等量仍封顶
  const day = catchUpOffline(s0, 86_400_000);
  assert.equal(day.report.bankedSec, 720); assert.equal(day.report.cappedByTime, true);
  assert.equal(day.state.phase, 1);
  // 有未读事件时完全不结算
  const withEvent = E.advance(E.createRun(0), 90);
  assert.equal(withEvent.activeEvent, 'night-school');
  const blocked = catchUpOffline(withEvent, 3_600_000);
  assert.equal(blocked.report, null);
  assert.equal(blocked.state.pages, withEvent.pages); assert.equal(blocked.state.activeEvent, 'night-school');
  // 已结束不结算
  const ended = { ...stateAt13(), ended: true, endingId: 'shallow-roots' };
  assert.equal(catchUpOffline(ended, 3_600_000).report, null);
  // 不完成课业
  let lesson = E.startLesson(E.createRun(0), 'tang', 'field');
  lesson = { ...lesson, lastSeen: 0 };
  const lessonOff = catchUpOffline(lesson, 3_600_000);
  assert.ok(lessonOff.report);
  assert.equal(lessonOff.state.apprentices.tang.stage, 0);
  assert.equal(lessonOff.state.apprentices.tang.task.remainingSec, 90);
  assert.ok(lessonOff.state.phase === 1 && lessonOff.state.activeEvent === null);
  // 负成长也有保底：至少一点潮息
  const starving = { ...E.createRun(0), lastSeen: 0, readers: 0 };
  const st = catchUpOffline(starving, 3_600_000);
  assert.ok(st.report.gain.pages >= 1);
});

test('馆运判定：优先级、边界条件与 8 结局可命中', () => {
  assert.equal(resolveEnding(stateAt13()), 'shallow-roots');
  assert.equal(resolveEnding(stateAt13({ distress: 3 })), 'lights-out');
  assert.equal(resolveEnding(stateAt13({ cash: -101 })), 'lights-out');
  assert.equal(resolveEnding(stateAt13({ morale: 20 })), 'lights-out');
  assert.equal(resolveEnding(stateAt13({ flags: { loanDefaulted: true } })), 'lights-out');
  assert.equal(resolveEnding(stateAt13({ boundary: 43 })), 'full-answers');
  assert.equal(resolveEnding(stateAt13({ trust: 37 })), 'full-answers');
  assert.equal(resolveEnding(stateAt13({ flags: { dealFull: true }, boundary: 55 })), 'full-answers');
  assert.equal(resolveEnding(stateAt13({ flags: { dealFull: true }, boundary: 56 })), 'shallow-roots');

  const page = stateAt13({ curated: withVolumes(8), insight: 60, trust: 70, boundary: 70, morale: 60, readers: 70, cash: 100, apprentices: withGrads(2) });
  assert.equal(resolveEnding(page), 'page-tide');
  assert.equal(resolveEnding({ ...page, distress: 1 }), 'broad-calm');
  assert.equal(resolveEnding({ ...page, readers: 59, trust: 70 }), 'broad-calm');
  /* readers 低于 60 时 page-tide 不应成立；若同时公信 <66 则落入孤灯 */
  const pageLowReaders = { ...page, readers: 59, trust: 63, morale: 60, insight: 60 };
  assert.equal(resolveEnding(pageLowReaders), 'lone-lamp');
  assert.notEqual(resolveEnding(pageLowReaders), 'page-tide');

  const warm = stateAt13({ trust: 70, morale: 70, curated: withVolumes(1), insight: 20 });
  assert.equal(resolveEnding(warm), 'warm-crowd');
  const lone = stateAt13({ curated: withVolumes(7), insight: 50, boundary: 70, trust: 60, readers: 50 });
  assert.equal(resolveEnding(lone), 'lone-lamp');
  const half = stateAt13({ curated: withVolumes(5), trust: 55, boundary: 60, insight: 40, cash: 0, flags: { dealSearch: true } });
  assert.equal(resolveEnding(half), 'half-open');
  const calm = stateAt13({ curated: withVolumes(4), trust: 60, boundary: 55, insight: 30, morale: 50, cash: 10 });
  assert.equal(resolveEnding(calm), 'broad-calm');
  // 优先级：同时满足 lights-out 与 page-tide 时落 lights-out
  assert.equal(resolveEnding({ ...page, distress: 3 }), 'lights-out');
  assert.equal(resolveEnding({ ...page, trust: 30 }), 'full-answers');
  // 判定清单覆盖 8 个结局
  assert.equal(endingChecklist(page).length, 8);
  assert.deepEqual(Object.keys(ENDING_CRITERIA).sort(), ['broad-calm', 'full-answers', 'half-open', 'lights-out', 'lone-lamp', 'page-tide', 'shallow-roots', 'warm-crowd']);
  // 舍入：endingSignals 不把浮点直接暴露到 UI
  const sig = endingSignals({ ...page, trust: 70.123, boundary: 70.987, morale: 60.555, insight: 60.2 });
  assert.equal(Number.isInteger(sig.trust) && Number.isInteger(sig.boundary) && Number.isInteger(sig.morale) && Number.isInteger(sig.insight), true);
  assert.equal(readyForFinale(stateAt13()), true);
  assert.equal(readyForFinale({ ...stateAt13(), phase: 12 }), false);
});

test('望潮夜：需 12 潮、无未读事件；结束后可继续长潮', () => {
  const early = E.createRun(0);
  assert.throws(() => E.holdFinale(early), /十二潮还没走完/);
  const pending = stateAt13({ activeEvent: 'night-school' });
  assert.throws(() => E.holdFinale(pending), /先把案头/);
  const pageState = stateAt13({ curated: withVolumes(8), insight: 60, trust: 70, boundary: 70, morale: 60, readers: 70, cash: 100, apprentices: withGrads(2) });
  const held = E.holdFinale(pageState);
  assert.equal(held.ended, true); assert.equal(held.endingId, 'page-tide');
  assert.equal(held.flags.finaleHeld, true); assert.equal(held.stats.finalesHeld, 1);
  assert.ok(held.notes.some((n) => n.kind === 'finale'));
  assert.throws(() => E.holdFinale(held), /望潮夜已经举行过了/);
  assert.equal(E.advance(held, 60).phase, 13, '结束状态不推进');
  const cont = E.continueAfterEnding(held);
  assert.equal(cont.ended, false); assert.equal(cont.endingId, null); assert.equal(cont.flags.finaleHeld, true);
  assert.throws(() => E.continueAfterEnding(pageState), /并没有落定/);
  // 长潮仍可继续推进（进入第 14 潮）
  const longer = resolveAll(E.advance(cont, 90), first);
  assert.equal(longer.phase, 14);
});

test('hydrateRun：往返稳定、坏档拒绝、字段清洗', () => {
  const s0 = E.createRun(0);
  let s = E.setSlot(s0, 2, 'stars', 'close');
  s = resolveAll(E.advance(s, 90), first);
  s = E.startLesson(s, 'tang', 'field');
  s = E.curateVolume(s, 'nature-1', 'flow');
  s = E.takeLoan(s);
  const round = E.hydrateRun(JSON.parse(JSON.stringify(s)));
  assert.ok(round);
  for (const k of ['phase', 'phaseT', 'pages', 'insight', 'readers', 'cash', 'trust', 'boundary', 'morale', 'grant', 'accessPolicy', 'budgetMode', 'robotPolicy', 'loan', 'seenEvents', 'activeEvent', 'foundPages', 'curated', 'slots', 'stats']) {
    assert.deepEqual(round[k], s[k], `字段 ${k} 应原样恢复`);
  }
  assert.deepEqual(round.apprentices, s.apprentices);
  assert.deepEqual(round.flags, s.flags);
  assert.equal(round.field, undefined);
  // 坏档
  assert.equal(E.hydrateRun(null), null);
  assert.equal(E.hydrateRun({}), null);
  assert.equal(E.hydrateRun({ ...s, version: 99 }), null);
  assert.equal(E.hydrateRun({ ...s, phase: 0 }), null);
  assert.equal(E.hydrateRun({ ...s, phaseT: 1.5 }), null);
  assert.equal(E.hydrateRun({ ...s, pages: 'many' }), null);
  assert.equal(E.hydrateRun({ ...s, slots: [] }), null);
  assert.equal(E.hydrateRun({ ...s, apprentices: [] }), null);
  // 清洗：未知槽 → null；未知事件不会变成 active；负数与越界 clamp
  const dirty = JSON.parse(JSON.stringify(s));
  dirty.slots = [{ track: 'nature', mode: 'close' }, { track: 'bogus', mode: 'close' }, null];
  dirty.activeEvent = 'not-an-event';
  dirty.pendingEvents = ['night-school', 'not-an-event'];
  dirty.trust = 999; dirty.boundary = -50;
  dirty.curated = { 'nature-1': 'flow', ghost: 'fine', 'stars-1': 'bogus' };
  dirty.foundPages = ['nope', 'loose-dock'];
  dirty.robots.yan = 99;
  dirty.seenEvents = ['night-school', 'nope'];
  const clean = E.hydrateRun(dirty);
  assert.ok(clean);
  assert.equal(clean.slots[1], null);
  assert.ok(clean.activeEvent === null || clean.seenEvents.includes(clean.activeEvent));
  assert.equal(clean.trust, 100); assert.equal(clean.boundary, 0);
  assert.deepEqual(clean.curated, { 'nature-1': 'flow' });
  assert.deepEqual(clean.foundPages, ['loose-dock']);
  assert.equal(clean.robots.yan, 1);
  assert.ok(clean.seenEvents.every((id) => EVENTS.some((e) => e.id === id)));
  // JSON 可序列化（存档）
  assert.doesNotThrow(() => JSON.stringify(round));
});
