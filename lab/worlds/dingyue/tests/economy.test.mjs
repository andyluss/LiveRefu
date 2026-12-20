// 契约、结算、时局、抉择与八结局的单测。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  startCampaign, selectChoice, beginFactory, buyPowerUpgrade, finishShift, proceedFromReport,
  getShiftModifiers, getShift, endingForState, stateBulletins, validateCampaignState, effectChips,
  snap, STAT_KEYS, DELIVERY_DELTAS, PHASE, remainingSeconds, markShiftStarted,
} from '../src/sim/economy.js';
import { SHIFTS, FLAG_LABELS } from '../src/content/shifts.js';
import { ITEM_ORDER, MAX_POWER_UPGRADES, START_CASH, START_STATS, WARTIME_THRESHOLD } from '../src/sim/constants.js';
import { createFactoryState, placeMachine, placeBelt, tickFactory } from '../src/sim/factory.js';

function fillOrder(state, shift, { only = null } = {}) {
  for (const line of shift.order) {
    if (only && only[line.item] === undefined) continue;
    state.factory.delivered[line.item] = only ? only[line.item] : line.qty;
  }
  state.factory.elapsed = Math.min(shift.duration, 60);
}

/** 用真实经济函数跑一条“交单比率给定”的路线（不依赖车间物理）。 */
function runCampaign(picks, ratios = null) {
  const state = startCampaign();
  const log = [];
  for (let i = 0; i < SHIFTS.length; i++) {
    const shift = SHIFTS[i];
    assert.equal(selectChoice(state, picks[i]).ok, true, `choices[${i}] ${picks[i]}`);
    assert.equal(beginFactory(state).ok, true);
    if (ratios && ratios[i] !== 1) {
      for (const line of shift.order) {
        state.factory.delivered[line.item] = Math.floor(line.qty * ratios[i]);
      }
    } else {
      for (const line of shift.order) state.factory.delivered[line.item] = line.qty;
    }
    state.factory.elapsed = 60;
    const rep = finishShift(state);
    log.push(rep);
    const p = proceedFromReport(state);
    if (p.ending) return { state, log, endingId: p.endingId };
  }
  return { state, log, endingId: null };
}

test('开局：现金、时局、馈电与空车间符合正典', () => {
  const s = startCampaign();
  assert.equal(s.cash, START_CASH);
  for (const k of STAT_KEYS) assert.equal(s[k], START_STATS[k]);
  assert.equal(s.powerExtra, 0);
  assert.equal(s.phase, PHASE.BRIEF);
  assert.equal(s.shiftIndex, 0);
  assert.equal(s.fulfilledShifts, 0);
  assert.equal(s.factory.cells.filter((c) => c.machine).length, 0);
  assert.deepEqual(validateCampaignState(s), []);
  assert.equal(getShift(s).id, 's01');
  assert.equal(remainingSeconds(s), 180);
  // 没有抉择时不能进厂
  assert.equal(beginFactory(s).ok, false);
  assert.equal(markShiftStarted(s), false);
});

test('班前抉择必须从本班三项里选；选定不改状态直到落笔', () => {
  const s = startCampaign();
  assert.equal(selectChoice(s, 's99').ok, false);
  assert.equal(selectChoice(s, 's02_bonus').ok, false, '不能选别班的选项');
  const before = snap(s);
  assert.equal(selectChoice(s, 's01_rule').ok, true);
  assert.equal(s.choiceId, 's01_rule');
  assert.deepEqual(snap(s), before, '选卡阶段还不结算');
  const mods = getShiftModifiers(s);
  assert.equal(mods.rewardEffective, 55);
  assert.equal(mods.overhead, 22);
  assert.equal(beginFactory(s).ok, true);
  assert.equal(s.phase, PHASE.FACTORY);
  assert.equal(s.credit, 58); assert.equal(s.labor, 48);
  assert.equal(s.shiftChoiceDelta.credit, 4);
  assert.equal(s.shiftStarted, false);
  assert.equal(markShiftStarted(s), true);
  assert.equal(markShiftStarted(s), false);
  assert.equal(beginFactory(s).ok, false);
});

test('足额交单：酬金、班务费、回响与现金流精确对账', () => {
  const s = startCampaign();
  selectChoice(s, 's01_rule'); beginFactory(s);
  const shift = getShift(s);
  fillOrder(s, shift);
  const rep = finishShift(s);
  assert.equal(rep.ratio, 1);
  assert.equal(rep.fulfilled, true);
  assert.equal(rep.tier, 'full');
  // reward 52 × (0.82 + 58/250)=1.052 → 55；班务费 22
  assert.equal(rep.rewardEffective, 55);
  assert.equal(rep.earned, 55);
  assert.equal(rep.penalty, 0);
  assert.equal(rep.overhead, 22);
  assert.equal(rep.net, 33);
  assert.equal(rep.cashFlow.startCash, 320);
  assert.equal(rep.cashFlow.endCash, 353);
  assert.equal(rep.cashFlow.endCash, rep.cashFlow.startCash + rep.cashFlow.choiceCash - rep.cashFlow.upgradeSpend + rep.net);
  // 选 s01_rule：credit +4, labor −2；足额回响：credit +3, labor +2, machine +1, boom +2；world: tension +2
  assert.equal(s.cash, 353);
  assert.equal(s.credit, 54 + 4 + 3);
  assert.equal(s.labor, 50 - 2 + 2);
  assert.equal(s.machine, 46 + 1);
  assert.equal(s.tension, 22 + 2);
  assert.equal(s.boom, 58 + 2);
  assert.deepEqual(rep.macro.choice, { credit: 4, labor: -2, machine: 0, tension: 0, boom: 0 });
  assert.deepEqual(rep.macro.delivery, { credit: 3, labor: 2, machine: 1, tension: 0, boom: 2 });
  assert.deepEqual(rep.macro.world, { credit: 0, labor: 0, machine: 0, tension: 2, boom: 0 });
  assert.equal(rep.macro.after.credit, s.credit);
  assert.equal(s.fulfilledShifts, 1);
  assert.equal(s.totalRatio, 1);
  assert.equal(s.history.length, 1);
  assert.equal(s.phase, PHASE.REPORT);
  assert.equal(rep.afterword, shift.aftermath);
  assert.deepEqual(validateCampaignState(s), []);
});

test('短交：八折酬金 + 15% 违约金 + 短交回响，结果精确', () => {
  const s = startCampaign();
  selectChoice(s, 's01_rule'); beginFactory(s);
  s.factory.delivered.ice = 5; s.factory.delivered.steel = 2; s.factory.elapsed = 40;
  const rep = finishShift(s);
  assert.equal(rep.ratio, 0.5);
  assert.equal(rep.tier, 'partial');
  assert.equal(rep.fulfilled, false);
  assert.equal(rep.earned, Math.round(55 * 0.5 * 0.8)); // 22
  assert.equal(rep.penalty, Math.round(55 * 0.5 * 0.15)); // 4
  assert.equal(rep.extraIncome, 0);
  assert.equal(rep.overhead, 22);
  assert.equal(rep.net, 22 - 4 - 22); // −4
  assert.equal(s.cash, 316);
  assert.equal(s.credit, 58 - 2); // 短交 −2，world 不加 credit
  assert.equal(s.labor, 48 - 1);
  assert.equal(s.machine, 46);
  assert.equal(s.tension, 24);
  assert.equal(s.boom, 58 - 1);
  assert.equal(s.fulfilledShifts, 0);
  assert.equal(s.totalRatio, 0.5);
  assert.equal(rep.tierLabel, '短交');
  assert.match(rep.notice, /短交/);
});

test('余货按景气牌价收购；超交不算短交', () => {
  const s = startCampaign();
  selectChoice(s, 's01_rule'); beginFactory(s);
  s.factory.delivered.ice = 14; s.factory.delivered.steel = 5;
  const rep = finishShift(s);
  assert.equal(rep.ratio, 1);
  assert.equal(rep.fulfilled, true);
  assert.equal(rep.extraUnits, 5);
  assert.equal(rep.extraIncome, 4 * 2 + 1 * 7); // spot: ice 2, steel 7（景气 58 → 1.04）
  assert.equal(rep.net, 55 + 15 - 22);
  assert.equal(s.cash, 320 + 48);
  assert.equal(rep.entries.find((e) => e.item === 'ice').extra, 4);
  assert.equal(rep.entries.find((e) => e.item === 'steel').extra, 1);
});

test('严重短交 triggers poor 回响；全空交单现金被班务费拖低', () => {
  const s = startCampaign();
  selectChoice(s, 's01_rule'); beginFactory(s);
  const rep = finishShift(s);
  assert.equal(rep.ratio, 0);
  assert.equal(rep.tier, 'poor');
  assert.equal(rep.earned, 0);
  assert.equal(rep.penalty, Math.round(55 * 0.15));
  assert.equal(rep.net, -22 - rep.penalty);
  assert.equal(s.credit, 58 - 5);
  assert.equal(s.labor, 48 - 4);
  assert.equal(s.machine, 46 - 2);
  assert.equal(s.boom, 58 - 3);
  assert.equal(s.cash, 320 + rep.net);
  assert.ok(s.cash > 0);
});

test('馈电增容：28 焦 +6 kW；最多 6 次；可跨班保留；战时 −4 kW 与班务费 +8', () => {
  const s = startCampaign();
  selectChoice(s, 's01_rule');
  const before = getShiftModifiers(s);
  assert.equal(before.powerQuota, 30);
  const up = buyPowerUpgrade(s);
  assert.deepEqual([up.ok, up.cost, up.kw, s.powerExtra, s.cash], [true, 28, 6, 1, 292]);
  assert.equal(getShiftModifiers(s).powerQuota, 36);
  beginFactory(s);
  fillOrder(s, getShift(s));
  const rep = finishShift(s);
  assert.equal(rep.cashFlow.upgradeSpend, 28);
  assert.equal(rep.cashFlow.startCash, 320);
  assert.equal(rep.cashFlow.endCash, s.cash);
  assert.equal(s.cash, 320 - 28 + 33);
  // 跨班保留
  proceedFromReport(s);
  assert.equal(s.powerExtra, 1);
  assert.equal(getShiftModifiers(s).powerQuota, 36);
  // 上限
  s.powerExtra = MAX_POWER_UPGRADES; s.cash = 100;
  assert.equal(buyPowerUpgrade(s).ok, false);
  s.powerExtra = 0; s.cash = 10;
  assert.equal(buyPowerUpgrade(s).ok, false);
  s.cash = 100;
  assert.equal(buyPowerUpgrade(s).ok, true);
  assert.equal(s.cash, 72);

  // 战时管制
  const w = startCampaign();
  w.tension = WARTIME_THRESHOLD;
  const mods = getShiftModifiers(w);
  assert.equal(mods.wartime, true);
  assert.equal(mods.powerQuota, 30 - 4);
  assert.equal(mods.overheadBase, 22 + 8);
  assert.equal(mods.overhead, 30);
  assert.ok(stateBulletins(w).some((b) => b.tag === '战时'));
  // 班前选择降低战云的选项，应按“预期战云”预演战时状态
  w.tension = 57;
  selectChoice(w, 's04_peace_plea'); // 当前班第 1 班无 s04；先换到第 4 班
  const w4 = startCampaign();
  w4.shiftIndex = 3; w4.tension = 57; w4.choiceId = null;
  selectChoice(w4, 's04_peace_plea');
  assert.equal(getShiftModifiers(w4).wartime, false, '57−5<55，班前预演应解除战时状态');
  beginFactory(w4);
  assert.equal(w4.tension, 52);
  assert.equal(getShiftModifiers(w4).wartime, false);
});

test('现金流归零以下 → 立即熄炉；回执后只能进入 broke 结局', () => {
  const s = startCampaign();
  selectChoice(s, 's01_rule');
  s.cash = 5;
  beginFactory(s);
  const rep = finishShift(s);
  assert.equal(rep.bankrupt, true);
  assert.ok(s.cash < 0);
  assert.equal(s.endingId, 'broke');
  const p = proceedFromReport(s);
  assert.equal(p.ending, true);
  assert.equal(p.endingId, 'broke');
  assert.equal(s.phase, PHASE.ENDING);
  assert.equal(endingForState(s), 'broke');
});

test('结局判定：八种结局与优先级都可达，且条件严格', () => {
  const base = () => {
    const s = startCampaign();
    s.shiftIndex = 9; s.phase = PHASE.REPORT;
    return Object.assign(s, {
      cash: 900, credit: 60, labor: 60, machine: 60, tension: 40, boom: 55,
      fulfilledShifts: 9, flags: { three_sign: true },
      history: [],
    });
  };
  let s = base(); assert.equal(endingForState(s), 'longshift');
  s.flags = {}; assert.notEqual(endingForState(s), 'longshift');
  s = base(); s.tension = 62; s.flags = {}; assert.equal(endingForState(s), 'wartime');
  s = base(); s.tension = 50; s.labor = 62; s.machine = 54; s.credit = 54; assert.equal(endingForState(s), 'coop');
  s = base(); s.tension = 50; s.labor = 50; s.machine = 66; s.credit = 59; assert.equal(endingForState(s), 'machineguild');
  s = base(); s.tension = 50; s.labor = 50; s.machine = 55; s.credit = 62; assert.equal(endingForState(s), 'model');
  s = base(); s.tension = 50; s.labor = 55; s.machine = 55; s.credit = 55; assert.equal(endingForState(s), 'dusk');
  s = base(); s.cash = -1; assert.equal(endingForState(s), 'broke');
  s = base(); s.cash = 100; s.fulfilledShifts = 3; assert.equal(endingForState(s), 'revoked');
  s = base(); s.credit = 0; assert.equal(endingForState(s), 'revoked');
  // 长班不熄逐条门槛
  for (const [k, v] of Object.entries({ filled: 8, cash: 240, credit: 55, labor: 55, machine: 55, tension: 42, boom: 46 })) {
    const t = base();
    if (k === 'filled') t.fulfilledShifts = v; else t[k] = v;
    assert.equal(endingForState(t), 'longshift', `${k} 刚好达标应仍为 longshift`);
    const t2 = base();
    if (k === 'filled') t2.fulfilledShifts = v - 1; else if (k === 'tension') t2[k] = v + 1; else t2[k] = v - 1;
    assert.notEqual(endingForState(t2), 'longshift', `${k} 差一点不应为 longshift`);
  }
});

test('真实经济流程：一条决策路径可达「长班不熄」', () => {
  const picks = ['s01_rule', 's02_bonus', 's03_only_combine', 's04_peace_plea', 's05_overtime', 's06_buy_power', 's07_three_sign', 's08_pay_first', 's09_host_talks', 's10_for_combine'];
  const { state, endingId, log } = runCampaign(picks);
  assert.equal(endingId, 'longshift');
  assert.equal(log.length, 10);
  assert.equal(state.fulfilledShifts, 10);
  assert.equal(state.flags.three_sign, true);
  assert.ok(state.tension <= 42 && state.cash >= 240);
  assert.equal(state.phase, PHASE.ENDING);
  assert.equal(state.endingId, 'longshift');
  assert.deepEqual(validateCampaignState(state), []);
});

test('真实经济流程：战时路径可达「战时特供」；短交路线可落入其他结局', () => {
  const war = runCampaign(['s01_rule', 's02_bonus', 's03_only_combine', 's04_back_combine', 's05_overtime', 's06_buy_power', 's07_three_sign', 's08_pay_first', 's09_keep_working', 's10_for_combine']);
  assert.equal(war.endingId, 'wartime');
  assert.equal(war.state.tension, 63);
  const coop = runCampaign(['s01_rule', 's02_bonus', 's03_only_combine', 's04_back_combine', 's05_overtime', 's06_buy_power', 's07_three_sign', 's08_pay_first', 's09_host_talks', 's10_for_combine']);
  assert.equal(coop.endingId, 'coop');
  const model = runCampaign(['s01_rule', 's02_bonus', 's03_only_combine', 's04_back_combine', 's05_overtime', 's06_buy_power', 's07_human_only', 's08_pay_first', 's09_host_talks', 's10_for_combine']);
  assert.equal(model.endingId, 'model');
});

test('低交单与挤兑路径可达 dusk / machineguild / revoked / broke', () => {
  // 以下路径来自真实经济函数的批量演算（见 scripts/playtest.mjs 的固定样例）。
  const dusk = runCampaign(
    ['s01_league', 's02_rotating', 's03_only_combine', 's04_peace_plea', 's05_machine_night', 's06_ration', 's07_human_only', 's08_pay_first', 's09_host_talks', 's10_for_ceasefire'],
    [0.35, 1, 0.35, 1, 1, 0.75, 1, 1, 0.35, 0.75],
  );
  assert.equal(dusk.endingId, 'dusk');
  const guild = runCampaign(
    ['s01_robot', 's02_machine_night', 's03_only_combine', 's04_quiet_aid', 's05_overtime', 's06_ration', 's07_three_sign', 's08_barter', 's09_open_books', 's10_for_three_sign'],
    [0.35, 1, 1, 1, 1, 0.75, 1, 0.35, 0.35, 0.35],
  );
  assert.equal(guild.endingId, 'machineguild');
  const revoked = runCampaign(
    ['s01_rule', 's02_bonus', 's03_three_sign', 's04_back_combine', 's05_overtime', 's06_machine_swap', 's07_three_sign', 's08_barter', 's09_open_books', 's10_for_three_sign'],
    [1, 0.35, 0.35, 1, 0.35, 0.35, 0.35, 0.35, 0.35, 0.35],
  );
  assert.equal(revoked.endingId, 'revoked');
  const broke = runCampaign(
    ['s01_rule', 's02_rotating', 's03_machine', 's04_quiet_aid', 's05_regular', 's06_machine_swap', 's07_human_only', 's08_barter', 's09_host_talks', 's10_for_three_sign'],
    [0.35, 0.35, 0.35, 0.35, 0, 0.35, 0, 0, 0, 0],
  );
  assert.equal(broke.endingId, 'broke');
  assert.ok(broke.state.cash < 0);
});

test('回执后进入下一班：重置计时、抉择与回执；班次/时长递增', () => {
  const s = startCampaign();
  selectChoice(s, 's01_rule'); beginFactory(s);
  fillOrder(s, getShift(s));
  finishShift(s);
  const p = proceedFromReport(s);
  assert.deepEqual(p, { ok: true, ending: false });
  assert.equal(s.shiftIndex, 1);
  assert.equal(s.phase, PHASE.BRIEF);
  assert.equal(s.choiceId, null);
  assert.equal(s.report, null);
  assert.equal(s.shiftStarted, false);
  assert.equal(s.shiftUpgradeSpend, 0);
  assert.equal(s.factory.elapsed, 0);
  assert.equal(Object.values(s.factory.delivered).reduce((a, b) => a + b, 0), 0);
  assert.equal(getShift(s).id, 's02');
  assert.equal(remainingSeconds(s), 180);
  assert.equal(proceedFromReport(s).ok, false);
});

test('内容校验：十班 × 三选一、效果键合法、旗标有标签、工单完整', () => {
  assert.equal(SHIFTS.length, 10);
  const ids = new Set();
  const validKeys = new Set(['cash', ...STAT_KEYS]);
  const validMods = new Set(['speed', 'power', 'payMul']);
  for (const [i, sh] of SHIFTS.entries()) {
    assert.equal(sh.no, i + 1);
    assert.ok(sh.name && sh.headline && sh.deck && sh.lead && sh.aftermath);
    assert.ok(sh.client && sh.orderNote && sh.choicePrompt && sh.orderTitle);
    assert.ok(sh.duration >= 180 && sh.duration <= 240);
    assert.ok(sh.reward > 0 && sh.overhead > 0);
    assert.ok(sh.order.length >= 1 && sh.order.length <= 2);
    assert.ok(Array.isArray(sh.tickers) && sh.tickers.length >= 2);
    assert.equal(sh.choices.length, 3, `${sh.id} 必须三选一`);
    const cids = new Set();
    for (const k of Object.keys(sh.worldDelta || {})) assert.ok(STAT_KEYS.includes(k), `${sh.id} worldDelta ${k}`);
    for (const ch of sh.choices) {
      assert.ok(!cids.has(ch.id), `重复 choice ${ch.id}`); cids.add(ch.id);
      assert.ok(!ids.has(ch.id), `全局重复 choice ${ch.id}`); ids.add(ch.id);
      assert.ok(ch.label && ch.desc && ch.outcome);
      for (const [k, v] of Object.entries(ch.effects || {})) {
        assert.ok(validKeys.has(k), `${ch.id} 非法效果键 ${k}`);
        assert.ok(Number.isInteger(v) && v !== 0 && Math.abs(v) <= 30, `${ch.id} ${k}=${v}`);
      }
      for (const [k, v] of Object.entries(ch.mods || {})) {
        assert.ok(validMods.has(k), `${ch.id} 非法 mod ${k}`);
        if (k === 'speed') assert.ok(v >= 0.8 && v <= 1.2);
        if (k === 'power') assert.ok(Number.isInteger(v) && Math.abs(v) <= 8);
      }
      if (ch.flag) assert.ok(FLAG_LABELS[ch.flag], `缺旗标标签 ${ch.flag}`);
      assert.ok(effectChips(ch).length >= 1, `${ch.id} 至少有一项可见效果`);
    }
  }
  assert.equal(ids.size, 30);
  assert.ok(ids.has('s07_three_sign'));
  assert.equal(SHIFTS[6].choices.find((c) => c.flag === 'three_sign')?.id, 's07_three_sign');
  for (const sh of SHIFTS) for (const line of sh.order) assert.ok(ITEM_ORDER.includes(line.item));
  assert.equal(SHIFTS[5].powerDelta, -6);
  assert.equal(SHIFTS[4].choices.find((c) => c.id === 's05_overtime').mods.speed, 1.12);
});

test('存档校验能拒绝篡改的字段', () => {
  const s = startCampaign();
  assert.deepEqual(validateCampaignState(s), []);
  assert.ok(validateCampaignState({ ...s, phase: 'hacked' }).length > 0);
  assert.ok(validateCampaignState({ ...s, credit: 101 }).length > 0);
  assert.ok(validateCampaignState({ ...s, shiftIndex: 99 }).length > 0);
  assert.ok(validateCampaignState({ ...s, powerExtra: 9 }).length > 0);
  assert.ok(validateCampaignState({ ...s, factory: null }).length > 0);
  assert.ok(validateCampaignState(null).length > 0);
  // 工厂阶段必须带有效 choice
  const t = startCampaign();
  t.phase = PHASE.FACTORY;
  assert.ok(validateCampaignState(t).some((e) => e.includes('choiceId')));
});

test('新手起手线：采冰井 + 选砂井 + 电弧炉 + 19 格带，约 38 秒足额交第 1 班', () => {
  // 仅用第 1 班可负担的三台设备：采冰井 18 + 选砂井 16 + 电弧炉 30 + 19 格带 19 = 83 焦。
  // 冰晶沿第 1 行东行、在 (11,1) 折向南、从 (11,4) 进闸；钢锭从电弧炉北出，在 (4,1) 汇入同一条带。
  const s = startCampaign();
  selectChoice(s, 's01_robot'); beginFactory(s);
  const f = s.factory;
  const machines = [['icewell', 0, 1], ['sandwell', 4, 8], ['arc', 4, 5]];
  const belts = [];
  for (let x = 1; x <= 10; x++) belts.push([x, 1, 0]);
  belts.push([11, 1, 1], [11, 2, 1], [11, 3, 1], [11, 4, 0]);
  belts.push([4, 7, 3], [4, 6, 3], [4, 4, 3], [4, 3, 3], [4, 2, 3]);
  for (const [type, x, y] of machines) assert.equal(placeMachine(f, type, x, y).ok, true);
  for (const [x, y, dir] of belts) assert.equal(placeBelt(f, x, y, dir).ok, true);
  assert.equal(belts.length, 19);
  s.cash -= 83;
  assert.equal(s.cash, 237);
  const mods = getShiftModifiers(s);
  let elapsed = 0;
  while (elapsed < 90) {
    tickFactory(f, 0.05, { speedMul: mods.speedMul, powerQuota: mods.powerQuota });
    elapsed += 0.05;
    if ((f.delivered.ice || 0) >= 10 && (f.delivered.steel || 0) >= 4) break;
  }
  assert.ok(elapsed < 60, `起手线应在 60 秒内齐单，实际 ${elapsed.toFixed(1)}s`);
  assert.ok((f.delivered.ice || 0) >= 10 && (f.delivered.steel || 0) >= 4);
  const report = finishShift(s);
  assert.equal(report.fulfilled, true);
  assert.ok(report.net > 0);
  assert.equal(s.cash, 237 + report.net);
  assert.equal(s.fulfilledShifts, 1);
  // 真实运行 38 秒左右会多出几块钢锭（余货），所以比值与现金不会因“刚好卡线”而脆弱
  console.log(`    [starter] ${elapsed.toFixed(1)}s · ice ${f.delivered.ice} · steel ${f.delivered.steel} · net ${report.net}`);
});
