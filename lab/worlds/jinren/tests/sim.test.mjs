// 金稔纪 · 万穗长明 — 模拟引擎单测
// 覆盖：初值、纯函数、田事、天气/收成/霜、灯下、墟市、青穗契、事件、战事、存档、九种年景可达性。

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

import {
  createRun, sowField, irrigateAll, irrigateField, tendField, fertilizeField,
  harvestField, doHeart, endTurn, dispatch,
} from '../src/sim/engine.js';
import {
  EVENTS, getPendingEvent, getEligibleEvents, applyEventChoice, applyEffectsToDraft, startWarInDraft,
} from '../src/sim/events.js';
import * as market from '../src/sim/market.js';
import {
  priceOf, buyPriceOf, forwardPriceOf, projectedYield, totalGrain, avgBond,
  debtPressure, getDerived, getFieldActions, getGateAction, getSituation,
  diffSummary, getBulletins,
} from '../src/sim/selectors.js';
import { resolveEnding, endingMetrics, endingVerdicts } from '../src/sim/ending.js';
import { serializeRun, hydrateRun, validateState, peekSave } from '../src/sim/save.js';
import { OVERRIPE_FACTOR, clone, round1 } from '../src/sim/rules.js';
import {
  CROPS, CROP_ORDER, FIELDS, FIELD_BY_ID, BOND_ORDER, FACTION_ORDER,
  ENDING_ORDER, HEART_ACTIONS, TURN_BY_NO,
} from '../src/content/world.js';
import { ENDINGS } from '../src/content/endings.js';
import { CODEX } from '../src/content/codex.js';
import { PEOPLE_DOSSIERS, FACTION_DOSSIERS, PLACE_DOSSIERS } from '../src/content/dossiers.js';
import { HEART_SCENES, getHeartScene } from '../src/content/heart.js';

const ROOT = resolve(import.meta.dirname, '..');

function deepFreeze(obj) {
  if (obj && typeof obj === 'object' && !Object.isFrozen(obj)) {
    Object.freeze(obj);
    for (const v of Object.values(obj)) deepFreeze(v);
  }
  return obj;
}

function choose(state, choiceId) {
  const ev = getPendingEvent(state);
  assert.ok(ev, `第 ${state.turn} 候应有事件`);
  if (choiceId === ev.id) choiceId = ev.choices[0].id;
  const res = applyEventChoice(state, ev.id, choiceId);
  assert.equal(res.ok, true, `事件 ${ev.id} 选 ${choiceId} 应成功：${res.error}`);
  return res.state;
}

function stateAt(turn) {
  const s = createRun();
  s.turn = turn;
  s.seenEvents = EVENTS.filter((e) => e.turn < turn).map((e) => e.id);
  return s;
}

// ———————————————————————— 初值与数据 ————————————————————————

test('开年状态：数值、田块、五谷与五席对齐正典', () => {
  const s = createRun();
  assert.equal(s.turn, 1);
  assert.equal(s.ended, false);
  assert.deepEqual(s.ap, { work: 3, heart: 1 });
  assert.deepEqual(s.fields.map((f) => f.id), FIELDS.map((f) => f.id));
  assert.equal(totalGrain(s), 7.4);
  assert.equal(s.inventory.wheat, 5);
  assert.equal(s.cash, 78);
  assert.equal(s.debt, 48);
  assert.equal(s.oldSeed, 20);
  assert.equal(s.newSeed, 0);
  assert.equal(s.fertilizer, 10);
  assert.equal(s.waterShares, 3);
  assert.equal(s.family, 64);
  assert.equal(s.reputation, 50);
  assert.equal(s.village, 55);
  assert.equal(s.border.peace, 54);
  assert.equal(s.border.war, false);
  assert.equal(s.macro.grainIndex, 108);
  assert.equal(s.macro.crisisRisk, 38);
  assert.equal(s.macro.crisis, 0);
  assert.equal(s.macro.reserve, 8);
  assert.deepEqual(s.bonds, { ma: 68, jie: 62, jiu: 56, gu: 58, shu: 66, tuan: 74 });
  assert.deepEqual(s.factions, { council: 52, canal: 50, guild: 48, watch: 52, seed: 52 });
  assert.equal(s.contracts.length, 0);
  assert.equal(s.stats.harvestCount, 0);
  assert.ok(s.history.length >= 1);
  assert.equal(getPendingEvent(s).id, 't1_open');
  assert.equal(validateState(s), null);
});

test('开年市价：粮价按指数两位小数；青穗契锁价公式', () => {
  const s = createRun();
  assert.equal(priceOf(s, 'wheat'), 6.48);
  assert.equal(priceOf(s, 'sorghum'), 4.97);
  assert.equal(priceOf(s, 'oil'), 9.07);
  assert.equal(buyPriceOf(s, 'wheat'), 7.0);
  assert.equal(forwardPriceOf(s), 7.08);
  s.turn = 8;
  assert.equal(forwardPriceOf(s), null);
});

test('五块田合计十七亩七分，初始地力与特质齐备', () => {
  useTiny(() => {
    assert.equal(round1(FIELDS.reduce((s, f) => s + f.area, 0)), 17.7);
    assert.equal(FIELDS.length, 5);
    assert.equal(FIELD_BY_ID.upper.traitKey, 'waterHead');
    assert.equal(FIELD_BY_ID.bend.traitKey, 'silt');
    assert.equal(FIELD_BY_ID.south.traitKey, 'drySlope');
    assert.equal(FIELD_BY_ID.old.traitKey, 'heirloom');
    assert.equal(FIELD_BY_ID.new.traitKey, 'redEarth');
  });
});

// 当前没有 jest 的 useTiny；保持零依赖，直接写一个 no-op 兼容层以免将来复制。
function useTiny(fn) { fn(); }

// ———————————————————————— 纯函数 / 不可变 ————————————————————————

test('所有公开操作不修改入参：冻结 state 后仍可执行', () => {
  const s = deepFreeze(createRun());
  const snapshot = JSON.stringify(s);
  assert.doesNotThrow(() => getPendingEvent(s));
  const r1 = applyEventChoice(s, 't1_open', 'oldway');
  assert.equal(r1.ok, true);
  assert.equal(JSON.stringify(s), snapshot);
  assert.notEqual(r1.state, s);
  const r2 = sowField(deepFreeze(r1.state), 'upper', { crop: 'wheat', seed: 'old' });
  assert.equal(r2.ok, true);
  assert.equal(JSON.stringify(r1.state.bonds), JSON.stringify({ ma: 71, jie: 64, jiu: 56, gu: 58, shu: 66, tuan: 74 }));
  assert.equal(r1.state.fields[0].crop, null);
  const r3 = doHeart(deepFreeze(r2.state), 'ma');
  assert.equal(r3.ok, true);
  const r4 = endTurn(deepFreeze(r3.state));
  assert.equal(r4.ok, true);
  assert.equal(r3.state.turn, 1);
  assert.equal(r4.state.turn, 2);
});

test('相同操作序列可重放：JSON 完全一致', () => {
  const a = createRun();
  const b = createRun();
  for (const s of [a, b]) {
    s.turn = 1;
    Object.assign(s, {});
  }
  const run = (s) => {
    let x = applyEventChoice(s, 't1_open', 'oldway').state;
    x = sowField(x, 'upper', { crop: 'wheat', seed: 'old' }).state;
    x = doHeart(x, 'ma').state;
    return endTurn(x).state;
  };
  assert.equal(JSON.stringify(run(a)), JSON.stringify(run(b)));
});

// ———————————————————————— 田事 ————————————————————————

test('播种：百穗老种按 ceil(亩数) 扣种；未买新种不可用九号', () => {
  let s = choose(createRun(), 'oldway');
  assert.equal(getFieldActions(s, 'upper').sow.enabled, true);
  assert.equal(getFieldActions(s, 'upper').harvest.enabled, false);
  const noNew = dispatch(s, { type: 'sow', fieldId: 'old', crop: 'wheat', seed: 'new' });
  assert.equal(noNew.ok, false);
  assert.match(noNew.error, /金穗九号还差 4 升/);
  const res = sowField(s, 'upper', { crop: 'wheat', seed: 'old' });
  assert.equal(res.ok, true);
  assert.equal(res.state.oldSeed, 15);
  assert.equal(res.state.ap.work, 2);
  assert.equal(res.state.fields[0].crop, 'wheat');
  assert.equal(res.state.fields[0].seed, 'old');
  assert.equal(res.state.stats.oldSeedArea, 4.2);
  assert.match(res.message, /上堰田.*金穗麦.*百穗老种 5 升/);
  // 同一块田不能重播
  const again = sowField(res.state, 'upper', { crop: 'sorghum' });
  assert.equal(again.ok, false);
  assert.match(again.error, /还有庄稼/);
  // 新种：+20 升后播河湾田（ceiling 4）
  s = clone(res.state);
  s.newSeed = 20;
  const r2 = sowField(s, 'bend', { crop: 'wheat', seed: 'new' });
  assert.equal(r2.ok, true);
  assert.equal(r2.state.newSeed, 16);
  assert.equal(r2.state.stats.newSeedArea, 4.0);
  assert.equal(r2.state.newSeed, 16);
  assert.equal(r2.state.fields[1].seed, 'new');
  // 其他作物：买种扣券
  s = clone(r2.state);
  const cash0 = s.cash;
  const r3 = sowField(s, 'old', { crop: 'bean' });
  assert.equal(r3.ok, true);
  assert.equal(r3.state.cash, round1(cash0 - 1.6 * 3.3));
  assert.equal(r3.state.fields[3].seed, 'bought');
  assert.equal(r3.state.ap.work, 0);
  // 工筹用完
  const r4 = sowField(r3.state, 'new', { crop: 'sorghum' });
  assert.equal(r4.ok, false);
  assert.match(r4.error, /工筹/);
});

test('播种窗口：第 7 候还能赶油葵；第 8 候起无作物可播；冬候无作物可播', () => {
  const s = stateAt(7);
  assert.equal(getFieldActions(s, 'new').sow.enabled, true);
  const wheat = sowField(s, 'new', { crop: 'wheat', seed: 'old' });
  assert.equal(wheat.ok, false);
  assert.match(wheat.error, /播种期/);
  const oil = sowField(s, 'new', { crop: 'oil' });
  assert.equal(oil.ok, true);
  assert.equal(oil.state.fields[4].crop, 'oil');
  const late = stateAt(8);
  assert.equal(getFieldActions(late, 'new').sow.enabled, false);
  assert.match(getFieldActions(late, 'new').sow.reason, /没有可播/);
  const w = stateAt(12);
  assert.equal(getFieldActions(w, 'new').sow.enabled, false);
  assert.match(getFieldActions(w, 'new').sow.reason, /没有可播/);
});

test('开闸轮灌：1 水筹 + 2 券 + 1 工；上堰多涨 3；无筹不可开', () => {
  const s = createRun();
  const before = { upper: s.fields[0].moisture, bend: s.fields[1].moisture, south: s.fields[2].moisture };
  const r = irrigateAll(s);
  assert.equal(r.ok, true);
  assert.equal(r.state.waterShares, 2);
  assert.equal(r.state.cash, 76);
  assert.equal(r.state.ap.work, 2);
  assert.equal(r.state.fields[0].moisture, round1(before.upper + 27));
  assert.equal(r.state.fields[1].moisture, round1(before.bend + 24));
  assert.equal(r.state.fields[2].moisture, round1(before.south + 24));
  assert.equal(r.state.stats.waterOpened, 1);
  const empty = clone(r.state);
  empty.waterShares = 0;
  const r2 = irrigateAll(empty);
  assert.equal(r2.ok, false);
  assert.match(r2.error, /水筹用完了/);
});

test('单田补灌 3 券 +20；巡田 +24 草情；追肥 +12 / 新垦 +17；每候一次', () => {
  let s = choose(createRun(), 't1_open');
  let r = irrigateField(s, 'south');
  assert.equal(r.ok, true);
  assert.equal(r.state.cash, 75);
  assert.equal(r.state.fields[2].moisture, 60);
  assert.equal(r.state.ap.work, 2);
  assert.equal(irrigateField(r.state, 'bend').ok, true);
  // 工筹 now 0
  assert.equal(tendField(r.state, 'upper').ok, false);
  // 新开一年：先追肥再播种
  s = choose(createRun(), 't1_open');
  r = fertilizeField(s, 'new');
  assert.equal(r.ok, true);
  assert.equal(r.state.fertilizer, 7);
  assert.equal(r.state.fields[4].fertility, 63);
  assert.equal(r.state.fields[4].fertilizedTurn, 1);
  const again = fertilizeField(r.state, 'new');
  assert.equal(again.ok, false);
  assert.match(again.error, /本候已经追过肥/);
  const sow = sowField(r.state, 'new', { crop: 'sorghum' });
  assert.equal(sow.ok, true);
  // 播完种同一候仍不能重复追肥
  assert.equal(fertilizeField(sow.state, 'new').ok, false);
  const rr = tendField(choose(createRun(), 't1_open'), 'upper');
  // 空田不能巡田
  assert.equal(rr.ok, false);
  // 有作物的田能巡田
  const s3 = choose(createRun(), 't1_open');
  const sown = sowField(s3, 'upper', { crop: 'wheat', seed: 'old' }).state;
  const care0 = sown.fields[0].care;
  const t = tendField(sown, 'upper');
  assert.equal(t.ok, true);
  assert.equal(t.state.fields[0].care, care0 + 24);
  assert.equal(t.state.ap.work, 1);
});

test('开镰：收成入仓、扣地力、还老种；豆青养地；未熟不可收', () => {
  // 上堰田成熟金穗麦（老种）
  let s = createRun();
  const f = s.fields[0];
  Object.assign(f, { crop: 'wheat', seed: 'old', progress: 100, fertility: 74, care: 62, stress: 0, ripeTurns: 0, moisture: 55 });
  const y = projectedYield(s, f);
  assert.equal(y, 11.3);
  const r = harvestField(s, 'upper');
  assert.equal(r.ok, true);
  assert.equal(r.state.inventory.wheat, round1(5 + y));
  assert.equal(r.state.stats.harvestCount, 1);
  assert.equal(r.state.stats.harvested.wheat, y);
  assert.equal(r.state.oldSeed, 20 + 5);
  assert.equal(r.state.fields[0].crop, null);
  assert.equal(r.state.fields[0].fertility, 65);
  assert.equal(r.state.ap.work, 2);
  assert.match(r.message, /留百穗老种 5 升/);
  // 豆青：地力 +12
  s = createRun();
  Object.assign(s.fields[4], { crop: 'bean', seed: 'bought', progress: 100, fertility: 60, care: 62, stress: 0, ripeTurns: 0 });
  const yb = projectedYield(s, s.fields[4]);
  const rb = harvestField(s, 'new');
  assert.equal(rb.ok, true);
  assert.equal(rb.state.fields[4].fertility, 72);
  assert.equal(rb.state.inventory.bean, round1(1.8 + yb));
  assert.match(rb.message, /地力 \+12/);
  // 未熟不可收
  s = createRun();
  Object.assign(s.fields[0], { crop: 'wheat', seed: 'old', progress: 80 });
  const early = harvestField(s, 'upper');
  assert.equal(early.ok, false);
  assert.match(early.error, /还没熟/);
});

test('收成公式：地力/草情/旱/新种/田块特质/晚收都进入乘数', () => {
  const base = createRun();
  const make = (over = {}, fieldId = 'upper', fidx = 0) => {
    const s = clone(base);
    Object.assign(s.fields[fidx], { crop: 'wheat', seed: 'old', progress: 100, fertility: 74, care: 62, stress: 0, ripeTurns: 0, ...over });
    return projectedYield(s, s.fields[fidx]);
  };
  const y0 = make();
  assert.ok(make({ fertility: 90 }) > y0);
  assert.ok(make({ care: 90 }) > y0);
  assert.ok(make({ stress: 3 }) < y0);
  assert.ok(make({ seed: 'new' }) > y0);
  // 老淤土 +6%
  const silt = make({}, 'bend', 1);
  const bendNoTrait = 3.2 * 4.0 * (0.58 + 0.42 * 0.74) * (0.86 + 0.14 * 0.62);
  assert.ok(Math.abs(silt - round1(bendNoTrait * 1.06)) <= 0.1);
  assert.ok(silt > round1(bendNoTrait));
  // 祖田：老种 +10%，新种 −6%
  const oldF = clone(base);
  Object.assign(oldF.fields[3], { crop: 'wheat', seed: 'old', progress: 100, fertility: 68, care: 62, stress: 0, ripeTurns: 0 });
  const oldY = projectedYield(oldF, oldF.fields[3]);
  const oldNew = clone(oldF);
  oldNew.fields[3].seed = 'new';
  const oldNewY = projectedYield(oldNew, oldNew.fields[3]);
  assert.ok(oldNewY < oldY);
  // 南坡：甜黍/油葵 +8%，麦没有
  const southBase = clone(base);
  Object.assign(southBase.fields[2], { crop: 'sorghum', progress: 100, fertility: 58, care: 62, stress: 0, ripeTurns: 0, seed: 'bought' });
  const sY = projectedYield(southBase, southBase.fields[2]);
  const southPlain = clone(southBase);
  southPlain.fields[2].fertility = 58;
  // 同一块地换肥力不可比，故直接与「无特质」的期望值比较（8% 差）
  const expect = round1(3.6 * 3.6 * (0.58 + 0.42 * 0.58) * (0.86 + 0.14 * 0.62) * 1.08);
  assert.ok(Math.abs(sY - expect) <= 0.2);
  // 晚收系数
  assert.deepEqual(OVERRIPE_FACTOR, [1, 0.86, 0.68, 0.45, 0.3]);
  const late1 = make({ ripeTurns: 1 });
  const late2 = make({ ripeTurns: 2 });
  const late3 = make({ ripeTurns: 3 });
  assert.ok(late1 < y0 && late2 < late1 && late3 < late2);
  assert.ok(Math.abs(late1 / y0 - 0.86) < 0.01);
  assert.ok(Math.abs(late3 / y0 - 0.45) < 0.01);
});

test('落夜：生长、草情 −6、蒸发、南坡多蒸发、休耕 +3 地力、家火 −3、利息 1.5%', () => {
  let s = createRun();
  // 播种上堰麦
  s = sowField(choose(s, 'oldway'), 'upper', { crop: 'wheat', seed: 'old' }).state;
  s = doHeart(s, 'ma').state; // 不改变地力/草情
  const before = {
    progress: s.fields[0].progress, care: s.fields[0].care, moisture: s.fields[0].moisture,
    newFert: s.fields[4].fertility, family: s.family, debt: s.debt, cash: s.cash,
  };
  const res = endTurn(s);
  assert.equal(res.ok, true);
  const n = res.state;
  const f = n.fields[0];
  // 晴暖：无雨，生长 18 × 1.0 = 18；草情 62-6=56；蒸发 7 -> 58-7=51
  assert.equal(f.progress, 18);
  assert.equal(f.care, 56);
  assert.equal(f.moisture, round1(before.moisture - 7));
  assert.equal(n.fields[4].fertility, before.newFert + 3);
  assert.equal(n.family, round1(before.family - 3));
  assert.equal(n.debt, round1(48 * 1.015));
  assert.equal(n.cash, before.cash); // 无口粮短缺：wheat 足够
  assert.equal(n.inventory.wheat, 4.5);
  assert.equal(n.stats.farmActions, 1);
  assert.equal(n.stats.heartActions, 1);
  assert.equal(n.turn, 2);
  assert.deepEqual(n.ap, { work: 3, heart: 1 });
  assert.ok(res.ledger.lines.some((l) => l.label === '家火'));
  assert.ok(res.ledger.lines.some((l) => l.label === '账'));
  assert.ok(res.ledger.bulletins.length >= 2);
  assert.ok(res.ledger.summary.length >= 2);
});

test('旱与草情：缺水只长 28% 并记旱；草情 <35 打八四折', () => {
  let s = createRun();
  Object.assign(s.fields[0], { crop: 'wheat', seed: 'old', moisture: 20, care: 62, progress: 0 });
  let res = endTurn(s);
  assert.equal(res.state.fields[0].progress, round1(18 * 0.28));
  assert.equal(res.state.fields[0].stress, 1);
  assert.equal(res.state.fields[0].care, 56);
  assert.ok(res.ledger.lines.some((l) => /缺水/.test(l.text)));
  // 草情低于 35：从 30 开始，成长 ×0.84
  s = createRun();
  Object.assign(s.fields[0], { crop: 'wheat', seed: 'old', moisture: 70, care: 30, progress: 0 });
  res = endTurn(s);
  assert.equal(res.state.fields[0].progress, round1(18 * 0.84));
  assert.equal(res.state.fields[0].care, 24);
  assert.ok(res.ledger.lines.some((l) => /草情/.test(l.text)));
});

test('第 11 候入夜初霜：未收作物全部留在田里；已收/无作物无损', () => {
  let s = stateAt(11);
  Object.assign(s.fields[0], { crop: 'wheat', seed: 'old', progress: 100, fertility: 70, care: 62, ripeTurns: 0 });
  Object.assign(s.fields[1], { crop: 'oil', progress: 60 });
  const res = endTurn(s);
  assert.equal(res.ok, true);
  assert.equal(res.state.ended, false);
  assert.equal(res.state.turn, 12);
  assert.equal(res.state.fields[0].crop, null);
  assert.equal(res.state.fields[1].crop, null);
  assert.equal(res.state.flags.frostLoss, true);
  assert.ok(res.ledger.lines.some((l) => /初霜/.test(l.text) && /留在田里/.test(l.text)));
});

test('熟后每候掉粒：成熟当候不掉，次候 ×0.86、第三候 ×0.68；晚收收成随之下降', () => {
  let s = createRun();
  Object.assign(s.fields[0], { crop: 'wheat', seed: 'old', progress: 95, fertility: 74, care: 62, stress: 0, ripeTurns: 0 });
  let res = endTurn(s);
  assert.equal(res.state.fields[0].progress, 100);
  assert.equal(res.state.fields[0].ripeTurns, 0);
  res = endTurn(res.state);
  assert.equal(res.state.fields[0].ripeTurns, 1);
  res = endTurn(res.state);
  assert.equal(res.state.fields[0].ripeTurns, 2);
  // 新开一年构造 ripeTurns=2 的田收成应低于 ripeTurns=0
  const base = createRun();
  const mk = (rt) => {
    const x = clone(base);
    Object.assign(x.fields[0], { crop: 'wheat', seed: 'old', progress: 100, fertility: 74, care: 62, stress: 0, ripeTurns: rt });
    return x;
  };
  assert.ok(projectedYield(mk(2), mk(2).fields[0]) < projectedYield(mk(0), mk(0).fields[0]));
});

test('口粮：依次吃麦、黍、豆；不足按市价 ×1.08 赊买；现金不够记欠账', () => {
  let s = createRun();
  s.inventory = { wheat: 0.2, sorghum: 0.1, oil: 0.6, bean: 0.1, flax: 0 };
  s.cash = 50;
  const res = endTurn(s);
  assert.equal(res.state.inventory.wheat, 0);
  assert.equal(res.state.inventory.sorghum, 0);
  assert.equal(res.state.inventory.bean, 0);
  assert.equal(res.state.inventory.oil, 0.6);
  // 短 0.1 担；T1 小麦买入价 7.0 -> 0.7，四舍五入 1 券
  assert.equal(res.state.cash, 50 - Math.round(0.1 * buyPriceOf(s, 'wheat')));
  assert.ok(res.ledger.lines.some((l) => /赊买/.test(l.text)));
  // 现金不足 -> 记欠账
  s = createRun();
  s.inventory = { wheat: 0, sorghum: 0, oil: 0, bean: 0, flax: 0 };
  s.cash = 0;
  s.debt = 20;
  const res2 = endTurn(s);
  assert.equal(res2.state.cash, 0);
  assert.ok(res2.state.debt > 20);
  assert.ok(res2.ledger.lines.some((l) => /欠账/.test(l.text)));
});

// ———————————————————————— 灯下 ————————————————————————

test('灯下：一灯一候；陪阿嬷添家火、灶肥；找阿黍润田；场景正确返回', () => {
  let s = choose(createRun(), 'oldway');
  const f0 = s.family;
  const r = doHeart(s, 'ma');
  assert.equal(r.ok, true);
  assert.equal(r.state.ap.heart, 0);
  assert.equal(r.state.family, f0 + 2);
  assert.equal(r.state.bonds.ma, 71 + 5);
  assert.equal(r.state.fertilizer, 12);
  assert.equal(r.state.factions.seed, 55 + 2);
  assert.equal(r.state.heartCounts.ma, 1);
  assert.equal(r.action.id, 'ma');
  assert.ok(Array.isArray(r.scene.paras) && r.scene.paras.length >= 1);
  assert.ok(r.scene.title);
  assert.match(r.history || '', /|/); // noop guard for typing
  const again = doHeart(r.state, 'jie');
  assert.equal(again.ok, false);
  assert.match(again.error, /灯已经点过/);
  // 阿黍：全田墒情 +8（不溢出）
  let s2 = createRun();
  s2.fields[2].moisture = 99;
  const before = s2.fields.map((f) => f.moisture);
  const sh = doHeart(s2, 'shu');
  assert.equal(sh.ok, true);
  assert.equal(sh.state.fields[0].moisture, Math.min(100, before[0] + 8));
  assert.equal(sh.state.fields[2].moisture, 100);
  // 八种灯下行动都能执行一次（新开一年逐项）
  for (const h of HEART_ACTIONS) {
    const x = doHeart(createRun(), h.id);
    assert.equal(x.ok, true, `灯下 ${h.id} 应可执行：${x.error}`);
    assert.ok(x.scene && Array.isArray(x.scene.paras) && x.scene.paras.length);
  }
});

// ———————————————————————— 墟市 ————————————————————————

test('现货：卖粮按现价入账；买粮加 8% 价差；不改动 AP', () => {
  const s = createRun();
  const sell = market.sellCrop(s, 'wheat', 2.5);
  assert.equal(sell.ok, true);
  assert.equal(sell.state.inventory.wheat, 2.5);
  assert.equal(sell.state.cash, 78 + Math.round(2.5 * 6.48));
  assert.equal(sell.state.ap.work, 3);
  assert.equal(sell.state.stats.soldQty, 2.5);
  const bad = market.sellCrop(s, 'wheat', 99);
  assert.equal(bad.ok, false);
  const buy = market.buyCrop(s, 'wheat', 1);
  assert.equal(buy.ok, true);
  assert.equal(buy.state.cash, 78 - Math.round(6.48 * 1.08));
  assert.equal(buy.state.inventory.wheat, 6);
  const poor = clone(s);
  poor.cash = 0;
  assert.equal(market.buyCrop(poor, 'wheat', 1).ok, false);
});

test('农资与义仓：买新种/灶肥/水筹；捐 2 担入义仓', () => {
  let s = createRun();
  let r = market.buyNewSeed(s, 4);
  assert.equal(r.ok, true);
  assert.equal(r.state.newSeed, 4);
  assert.equal(r.state.cash, round1(78 - 7.2));
  r = market.buyFertilizer(r.state, 3);
  assert.equal(r.state.fertilizer, 13);
  r = market.buyWaterShare(r.state, 1);
  assert.equal(r.state.waterShares, 4);
  assert.equal(r.state.cash, round1(78 - 7.2 - 6 - 8));
  assert.equal(market.buyNewSeed(r.state, 99).ok, false);
  assert.equal(market.buyWaterShare(r.state, 99).ok, false);
  const d = market.donateGrain(createRun(), 2);
  assert.equal(d.ok, true);
  assert.equal(d.state.inventory.wheat, 3);
  assert.equal(d.state.macro.reserve, 10);
  assert.equal(d.state.reputation, 51);
  assert.equal(d.state.factions.council, 53);
  assert.equal(d.state.village, 56);
  assert.equal(d.state.macro.crisisRisk, 36);
  assert.equal(d.state.stats.donations, 2);
  const d2 = market.donateGrain(createRun(), 9);
  assert.equal(d2.ok, false);
});

test('青苗贷：借入/还入；上限 140；利息按候 1.5%；债压口径', () => {
  let s = createRun();
  let r = market.borrow(s, 20);
  assert.equal(r.ok, true);
  assert.equal(r.state.cash, 98);
  assert.equal(r.state.debt, 68);
  r = market.repay(r.state, 10);
  assert.equal(r.ok, true);
  assert.equal(r.state.cash, 88);
  assert.equal(r.state.debt, 58);
  const all = market.repay({ ...r.state, cash: 100 }, 100);
  assert.equal(all.ok, true);
  assert.equal(all.state.debt, 0);
  assert.equal(all.state.cash, 42);
  assert.equal(market.repay({ ...createRun(), cash: 0 }, 10).ok, false);
  assert.equal(market.repay({ ...createRun(), debt: 0 }, 0).ok, false);
  assert.equal(debtPressure({ ...createRun(), debt: 140 }), 100);
  assert.equal(market.borrow({ ...createRun(), debt: 130 }, 20).ok, false);
  assert.equal(market.borrow(createRun(), 0).ok, false);
});

test('青穗契：锁价、两成定金、风险 +2/10 担；第 8 候封簿；上限 30 担', () => {
  let s = choose(createRun(), 't1_open');
  const price = forwardPriceOf(s);
  assert.equal(price, 7.08);
  const r = market.signForward(s, 10);
  assert.equal(r.ok, true);
  assert.equal(r.state.contracts.length, 1);
  assert.equal(r.state.contracts[0].qty, 10);
  assert.equal(r.state.contracts[0].price, price);
  assert.equal(r.state.contracts[0].advance, Math.round(10 * price * 0.2));
  assert.equal(r.state.cash, 78 + Math.round(10 * price * 0.2));
  assert.equal(r.state.macro.crisisRisk, 40);
  assert.equal(r.state.flags.forward, true);
  assert.equal(r.state.contracts[0].dueTurn, 9);
  // 超过 30 担
  assert.equal(market.signForward(s, 40).ok, false);
  const r2 = market.signForward(r.state, 20);
  assert.equal(r2.ok, true);
  assert.equal(r2.state.contracts.reduce((a, c) => a + c.qty, 0), 30);
  assert.equal(market.signForward(r2.state, 10).ok, false);
  // 第 8 候封簿
  const late = clone(s);
  late.turn = 8;
  assert.equal(market.signForward(late, 10).ok, false);
});

test('青穗契交割：先交自仓麦，按锁价收尾款；不足按市价 1.08 补买', () => {
  // 自仓足量
  let s = createRun();
  s.turn = 9;
  s.inventory.wheat = 15;
  s.cash = 100;
  s.contracts = [{ id: 'fwd-x', qty: 10, price: 8.0, advance: 16, signedTurn: 5, dueTurn: 9, settled: false, source: 'event' }];
  const ledger = { lines: [] };
  const res = market.settleForwardContracts(s, ledger);
  assert.equal(res.length, 1);
  assert.equal(res[0].own, 10);
  assert.equal(res[0].shortfall, 0);
  assert.equal(s.inventory.wheat, 5);
  assert.equal(s.cash, 100 + 64);
  assert.equal(s.contracts[0].settled, true);
  assert.equal(s.stats.forwardDelivered, 10);
  assert.equal(ledger.lines.length, 1);
  // 仓里不足
  let s2 = createRun();
  s2.turn = 9;
  s2.inventory.wheat = 3;
  s2.cash = 200;
  s2.contracts = [{ id: 'fwd-y', qty: 10, price: 8.0, advance: 16, signedTurn: 5, dueTurn: 9, settled: false, source: 'event' }];
  const l2 = { lines: [] };
  const res2 = market.settleForwardContracts(s2, l2);
  assert.equal(res2[0].own, 3);
  assert.equal(res2[0].shortfall, 7);
  assert.equal(s2.inventory.wheat, 0);
  const spotBuy = buyPriceOf(s2, 'wheat');
  assert.equal(res2[0].buyCost, Math.round(7 * spotBuy));
  assert.equal(s2.cash, 200 + 64 - res2[0].buyCost);
  assert.equal(s2.contracts[0].settled, true);
  assert.match(l2.lines[0].text, /补买/);
  // 尾款不足以补买 -> 欠账
  let s3 = createRun();
  s3.turn = 9;
  s3.cash = 0;
  s3.debt = 0;
  s3.inventory.wheat = 0;
  s3.contracts = [{ id: 'fwd-z', qty: 10, price: 8.0, advance: 16, signedTurn: 5, dueTurn: 9, settled: false, source: 'event' }];
  const l3 = { lines: [] };
  const res3 = market.settleForwardContracts(s3, l3);
  assert.ok(res3[0].deficit > 0);
  assert.ok(s3.debt > 0);
  assert.equal(s3.cash, 0);
});

// ———————————————————————— 事件 ————————————————————————

test('15 个事件 / 45 个选项：结构、合法 effects、四个 when 分支', () => {
  assert.equal(EVENTS.length, 15);
  const ids = new Set();
  for (const e of EVENTS) {
    assert.ok(!ids.has(e.id), `重复事件 id ${e.id}`);
    ids.add(e.id);
    assert.ok(e.turn >= 1 && e.turn <= 12);
    assert.equal(e.choices.length, 3, `${e.id} 应有 3 个选项`);
    assert.ok(e.title && e.body?.length >= 2);
    for (const c of e.choices) {
      assert.ok(c.id && c.label && Array.isArray(c.result) && c.result.length >= 1);
      assert.ok(c.effects && typeof c.effects === 'object');
      const draft = clone(createRun());
      assert.doesNotThrow(() => applyEffectsToDraft(draft, c.effects), `${e.id}/${c.id} effects 应可应用`);
    }
  }
  const t8Calm = stateAt(8);
  t8Calm.macro.crisis = 0;
  assert.equal(getPendingEvent(t8Calm).id, 't8_calm');
  const t8Crack = clone(t8Calm);
  t8Crack.macro.crisis = 1;
  assert.equal(getPendingEvent(t8Crack).id, 't8_crack');
  const t10 = stateAt(10);
  assert.equal(getPendingEvent(t10).id, 't10_harvest');
  const t10w = clone(t10); t10w.border.war = true;
  assert.equal(getPendingEvent(t10w).id, 't10_war');
  const t11 = stateAt(11);
  assert.equal(getPendingEvent(t11).id, 't11_frost');
  const t11w = clone(t11); t11w.border.war = true;
  assert.equal(getPendingEvent(t11w).id, 't11_war');
});

test('每个候在默认走向下都恰好能取到一件事件；已选事件不会重复', () => {
  let s = createRun();
  for (let turn = 1; turn <= 12; turn++) {
    assert.equal(s.turn, turn);
    const ev = getPendingEvent(s);
    assert.ok(ev, `第 ${turn} 候应有事件`);
    assert.equal(getEligibleEvents(s)[0].id, ev.id);
    const pick = ev.choices[0].id;
    const r = applyEventChoice(s, ev.id, pick);
    assert.equal(r.ok, true);
    s = r.state;
    assert.equal(getPendingEvent(s), null);
    if (turn < 12) {
      const e = endTurn(s);
      assert.equal(e.ok, true);
      s = e.state;
      assert.equal(s.turn, turn + 1);
    }
  }
});

test('事件结算：t1 老礼；t5 青穗契；t8 变盘后分支；重复选择被拒绝', () => {
  let s = createRun();
  let r = applyEventChoice(s, 't1_open', 'oldway');
  assert.equal(r.ok, true);
  assert.equal(r.state.family, 67);
  assert.equal(r.state.bonds.ma, 71);
  assert.equal(r.state.flags.openedOldWay, true);
  assert.ok(r.summary.some((d) => d.label === '家火'));
  assert.equal(applyEventChoice(r.state, 't1_open', 'ledger').ok, false);
  // t5 青穗契
  s = stateAt(5);
  const risk0 = s.macro.crisisRisk;
  r = applyEventChoice(s, 't5_fleet', 'forward');
  assert.equal(r.ok, true);
  assert.equal(r.state.contracts.length, 1);
  assert.equal(r.state.contracts[0].qty, 20);
  assert.equal(r.state.contracts[0].price, forwardPriceOf(s));
  assert.equal(r.state.contracts[0].advance, Math.round(20 * forwardPriceOf(s) * 0.2));
  assert.equal(r.state.cash, s.cash + r.state.contracts[0].advance);
  assert.equal(r.state.macro.crisisRisk, risk0 + 8);
  assert.equal(r.state.flags.forward, true);
  // t5 现卖 2.5 担
  s = stateAt(5);
  r = applyEventChoice(s, 't5_fleet', 'spot');
  assert.equal(r.ok, true);
  assert.equal(r.state.inventory.wheat, 2.5);
  assert.equal(r.state.cash, 78 + Math.round(2.5 * priceOf(s, 'wheat')));
  assert.equal(r.state.macro.crisisRisk, risk0 - 4);
  // t8 变盘分支
  const c = stateAt(8);
  c.macro.crisis = 1;
  r = applyEventChoice(c, 't8_crack', 'porridge');
  assert.equal(r.ok, true);
  assert.equal(r.state.inventory.wheat, 3);
  assert.equal(r.state.village, 62);
  assert.equal(r.state.flags.crisisPorridge, true);
});

test('t9 举火：边靖 −16；跌破 40 即起战（AP 2、家火 −2、乡暖 −4、守望 +4）', () => {
  let s = stateAt(9);
  assert.equal(s.border.peace, 54);
  let r = applyEventChoice(s, 't9_spark', 'watch');
  assert.equal(r.ok, true);
  assert.equal(r.state.border.peace, 38);
  assert.equal(r.state.border.war, true);
  assert.equal(r.state.ap.work, 2);
  assert.equal(r.state.flags.warStarted, true);
  assert.equal(r.state.flags.guEnlisted, true);
  assert.equal(r.state.family, 64 - 2);
  assert.equal(r.state.village, 55 - 4);
  assert.equal(r.state.factions.watch, 52 + 6 + 4);
  // 边靖够高时，举火不一定起战
  s = stateAt(9);
  s.border.peace = 70;
  r = applyEventChoice(s, 't9_spark', 'watch');
  assert.equal(r.ok, true);
  assert.equal(r.state.border.peace, 54);
  assert.equal(r.state.border.war, false);
  // 提灯 / 送粮：不起战
  for (const id of ['talk', 'gift']) {
    s = stateAt(9);
    r = applyEventChoice(s, 't9_spark', id);
    assert.equal(r.ok, true);
    assert.equal(r.state.border.war, false);
  }
});

test('战时事件：t10 停火 / 继续；停火后 t11 回到非战事件', () => {
  let s = stateAt(10);
  s.border.war = true;
  s.border.peace = 24;
  s.stats.warTurns = 1;
  s.ap.work = 2;
  let r = applyEventChoice(s, 't10_war', 'cease');
  assert.equal(r.ok, true);
  assert.equal(r.state.border.war, false);
  assert.equal(r.state.flags.ceasefire, true);
  assert.equal(r.state.border.peace, 42);
  assert.equal(r.state.waterShares, 2);
  assert.equal(r.state.inventory.wheat, 2);
  assert.equal(getPendingEvent(r.state), null);
  let e = endTurn(r.state);
  assert.equal(e.ok, true);
  assert.equal(e.state.turn, 11);
  assert.equal(getPendingEvent(e.state).id, 't11_frost');
  // hold -> 战事继续，下一候仍是战时事件
  s = stateAt(10);
  s.border.war = true;
  s.border.peace = 24;
  s.stats.warTurns = 1;
  r = applyEventChoice(s, 't10_war', 'hold');
  assert.equal(r.ok, true);
  assert.equal(r.state.border.war, true);
  e = endTurn(r.state);
  assert.equal(e.store ?? e.state.turn, 11);
  assert.equal(getPendingEvent(e.state).id, 't11_war');
  // t11 再守一夜：战事继续
  r = applyEventChoice(e.state, 't11_war', 'lastNight');
  assert.equal(r.ok, true);
  assert.equal(r.state.border.war, true);
  let e2 = endTurn(r.state);
  assert.equal(e2.state.turn, 12);
  assert.equal(e2.state.ended, false);
  const t12ev = getPendingEvent(e2.state);
  assert.equal(t12ev.id, 't12_newyear');
  const r12 = applyEventChoice(e2.state, t12ev.id, 'common');
  assert.equal(r12.ok, true);
  e2 = endTurn(r12.state);
  assert.equal(e2.state.ended, true);
  assert.equal(e2.state.endingId, 'war');
});

test('第 11 候战中亲自上岭可停火；结局进入「归犁」而非「雾岭烽穗」', () => {
  let s = stateAt(10);
  s.border.war = true;
  s.stats.warTurns = 1;
  s.family = 58;
  s.village = 58;
  s.border.peace = 24;
  s = applyEventChoice(s, 't10_war', 'hold').state;
  let e = endTurn(s);
  assert.equal(e.state.turn, 11);
  let r = applyEventChoice(e.state, 't11_war', 'bringHome');
  assert.equal(r.ok, true);
  assert.equal(r.state.border.war, false);
  assert.equal(r.state.flags.ceasefire, true);
  assert.equal(r.state.bonds.gu, 58 + 1 + 4);
  e = endTurn(r.state);
  assert.equal(e.state.turn, 12);
  const t12 = getPendingEvent(e.state);
  assert.equal(t12.id, 't12_newyear');
  e = endTurn(applyEventChoice(e.state, t12.id, 'common').state);
  assert.equal(e.state.ended, true);
  assert.equal(e.state.endingId, 'homeward');
});

test('战事每候入夜：≥24 自动起战；战时 2 工、乡暖 −4、家火 −2、征 3 担、边靖 −1', () => {
  let s = stateAt(4);
  s.border.peace = 20;
  let e = endTurn(s);
  assert.equal(e.ok, true);
  assert.equal(e.state.border.war, true);
  assert.equal(e.state.ap.work, 2);
  assert.ok(e.state.flags.warStarted);
  assert.equal(e.state.stats.warTurns, 1);
  // 战中消耗
  s = stateAt(10);
  s.border.war = true;
  s.border.peace = 30;
  s.ap = { work: 2, heart: 1 };
  s.family = 60;
  s.village = 60;
  s.inventory.wheat = 10;
  s.inventory.sorghum = 0;
  s.inventory.bean = 0;
  const beforeWheat = 10;
  e = endTurn(s);
  assert.equal(e.state.turn, 11);
  assert.equal(e.state.border.war, true);
  assert.equal(e.state.stats.warTurns, 1);
  assert.equal(e.state.village, 56);
  assert.equal(e.state.family, 55); // -3 日常 -2 战时 = 58-3? 60-3-2=55
  assert.equal(e.state.border.peace, 29);
  // 口粮 0.5 + 军粮 3 = 3.5 担小麦
  assert.equal(e.state.inventory.wheat, round1(beforeWheat - 3.5));
  assert.equal(e.state.ap.work, 2);
  assert.ok(e.ledger.lines.some((l) => l.label === '军粮'));
  assert.ok(e.ledger.lines.some((l) => /商路/.test(l.text)));
});

test('金潮：风险 38 起，1–7 候每候 +3；第 8 候前 ≥62 变盘；≥74 深变盘', () => {
  // 默认无事件风险变化：38 + 7*3 = 59 < 62 -> 软着陆
  let s = stateAt(7);
  s.turn = 1;
  s.macro.crisisRisk = 38;
  for (let i = 0; i < 7; i++) {
    const e = endTurn(s);
    s = e.state;
    if (i < 6) assert.equal(s.turn, i + 2);
  }
  assert.equal(s.turn, 8);
  assert.equal(s.macro.crisis, 0);
  assert.ok(Math.abs(s.macro.grainIndex - Math.round(136 * 0.84)) <= 1);
  // 62 -> 轻变盘
  s = stateAt(7);
  s.macro.crisisRisk = 59;
  s.macro.grainIndex = 136;
  let e = endTurn(s);
  assert.equal(e.state.macro.crisis, 1);
  assert.equal(e.state.macro.grainIndex, Math.round(136 * 0.70));
  assert.equal(e.state.village, 55 - 8);
  assert.ok(e.ledger.lines.some((l) => l.label === '金潮' && /变盘/.test(l.text)));
  // 74 -> 深变盘
  s = stateAt(7);
  s.macro.crisisRisk = 71; // +3 => 74
  s.macro.grainIndex = 136;
  e = endTurn(s);
  assert.equal(e.state.macro.crisis, 2);
  assert.equal(e.state.macro.grainIndex, Math.round(136 * 0.55));
  assert.equal(e.state.village, 55 - 14);
  // 义仓 >=16 时乡暖损失减半
  s = stateAt(7);
  s.macro.crisisRisk = 71;
  s.macro.reserve = 20;
  e = endTurn(s);
  assert.equal(e.state.macro.crisis, 2);
  assert.equal(e.state.village, 55 - 7);
});

test('共仓返利与共仓减风险；青穗契在 turn 9 入夜自动交割', () => {
  let s = stateAt(5);
  let r = applyEventChoice(s, 't5_fleet', 'coop');
  assert.equal(r.ok, true);
  assert.equal(r.state.flags.coop, true);
  assert.equal(r.state.macro.crisisRisk, s.macro.crisisRisk - 12);
  // 连续走到 turn 9：t1-4 未见事件不是问题（endTurn 不依赖事件）
  s = clone(r.state);
  s.turn = 9;
  s.cash = 20;
  s.inventory.wheat = 30;
  s.contracts = [{ id: 'fwd-test', qty: 10, price: 8.0, advance: 16, signedTurn: 5, dueTurn: 9, settled: false, source: 'event' }];
  s.seenEvents.push('t5_fleet');
  const beforeCash = s.cash;
  const e = endTurn(s);
  assert.equal(e.ok, true);
  assert.equal(e.state.turn, 10);
  assert.equal(e.state.contracts[0].settled, true);
  // 先扣 0.5 口粮，再交割 10 担；再共仓返利 14
  assert.equal(e.state.inventory.wheat, round1(30 - 0.5 - 10));
  assert.equal(e.state.cash, beforeCash + (80 - 16) + 14);
  assert.ok(e.ledger.lines.some((l) => l.label === '共仓'));
  assert.ok(e.ledger.lines.some((l) => l.label === '粮契'));
});

// ———————————————————————— 存档 ————————————————————————

test('存档：序列化/恢复往返一致；损坏/版本不符/结构缺失被拒绝', () => {
  let s = choose(createRun(), 'oldway');
  s = sowField(s, 'upper', { crop: 'wheat', seed: 'old' }).state;
  s = doHeart(s, 'ma').state;
  const json = serializeRun(s);
  const back = hydrateRun(json);
  assert.deepEqual(back, s);
  assert.equal(validateState(back), null);
  const peek = peekSave(json);
  assert.equal(peek.turn, 1);
  assert.equal(peek.ended, false);
  assert.equal(peek.cash, s.cash);
  // corrupt
  assert.equal(hydrateRun('{bad json'), null);
  assert.equal(hydrateRun('null'), null);
  assert.equal(hydrateRun('{"state":{}}'), null);
  const badVersion = JSON.parse(json); badVersion.state.version = 9;
  assert.equal(hydrateRun(JSON.stringify(badVersion)), null);
  const badTurn = JSON.parse(json); badTurn.state.turn = 99;
  assert.equal(hydrateRun(JSON.stringify(badTurn)), null);
  const badFields = JSON.parse(json); badFields.state.fields.pop();
  assert.equal(hydrateRun(JSON.stringify(badFields)), null);
  const badCrop = JSON.parse(json); badCrop.state.fields[0].crop = 'rice';
  assert.equal(hydrateRun(JSON.stringify(badCrop)), null);
  const badInv = JSON.parse(json); badInv.state.inventory.wheat = -5;
  assert.equal(hydrateRun(JSON.stringify(badInv)), null);
  const badEnding = JSON.parse(json); badEnding.state.ended = true; badEnding.state.endingId = 'nope';
  assert.equal(hydrateRun(JSON.stringify(badEnding)), null);
});

test('圆满结局不变量：合法结局状态可保存并通过校验', () => {
  // 走一条 everlight 路径的完整表现由 playtest 覆盖；这里只验证结局状态可存档。
  const s = createRun();
  s.turn = 12;
  s.ended = true;
  s.endingId = 'afterglow';
  const back = hydrateRun(serializeRun(s));
  assert.equal(back.endingId, 'afterglow');
  assert.equal(back.ended, true);
  assert.equal(validateState(back), null);
});

// ———————————————————————— 内容与年景 ————————————————————————

test('内容规模：8 章图志 / 6 人物 / 5 席 / 6 地点 / 8×3 灯下场景 / 9 篇结局', () => {
  assert.equal(CODEX.length, 8);
  assert.equal(Object.keys(PEOPLE_DOSSIERS).length, 6);
  assert.equal(Object.keys(FACTION_DOSSIERS).length, 5);
  assert.equal(Object.keys(PLACE_DOSSIERS).length, 6);
  assert.deepEqual(Object.keys(ENDINGS), ENDING_ORDER);
  for (const id of BOND_ORDER) {
    assert.equal(PEOPLE_DOSSIERS[id].story.length >= 2, true);
    assert.ok(PEOPLE_DOSSIERS[id].bondLines.length >= 4);
  }
  for (const id of FACTION_ORDER) {
    assert.ok(FACTION_DOSSIERS[id].story.length >= 2);
    assert.ok(FACTION_DOSSIERS[id].shadow.length > 15);
  }
  assert.deepEqual(Object.keys(HEART_SCENES).sort(), HEART_ACTIONS.map((h) => h.id).sort());
  for (const h of HEART_ACTIONS) {
    assert.equal(HEART_SCENES[h.id].length, 3);
    for (let n = 0; n < 4; n++) {
      const sc = getHeartScene(h.id, { heartCounts: { [h.id]: n }, flags: {}, turn: 1, bonds: {} });
      assert.ok(sc && sc.title && Array.isArray(sc.paras) && sc.paras.length);
    }
  }
  for (const id of ENDING_ORDER) {
    const e = ENDINGS[id];
    assert.equal(e.id, id);
    assert.ok(e.title && e.lead && e.body.length >= 3 && e.epilogues);
    for (const bid of BOND_ORDER) assert.ok(e.epilogues[bid]?.length > 10, `${id}.${bid} epilogue`);
  }
  assert.ok(CODEX.every((ch) => ch.blocks.length >= 4));
  assert.ok(CODEX.find((ch) => ch.id === 'home').blocks.some((b) => b.type === 'map'));
});

test('年景判定：说明、评语与九结局可达（跑 scripts/playtest.mjs）', () => {
  const out = execFileSync(process.execPath, ['scripts/playtest.mjs'], { cwd: ROOT, encoding: 'utf8', timeout: 30000 });
  assert.match(out, /结局覆盖：9\/9/);
  assert.match(out, /场景通过：9\/9/);
  const state = createRun();
  assert.ok(endingVerdicts(state, 'afterglow').length >= 5);
  assert.equal(endingMetrics(state).newSeedShare, 0);
  // 最低限度的判定方向
  assert.equal(resolveEnding({ ...state, border: { ...state.border, war: true } }), 'war');
  assert.equal(resolveEnding({ ...state, family: 20 }), 'emptyhearth');
  assert.equal(resolveEnding({ ...state, debt: 120 }), 'bubble');
});

test('界面提示/夜帐/摘要等纯选择器可直接消费', () => {
  const s = createRun();
  const d = getDerived(s);
  assert.equal(d.fields.length, 5);
  assert.equal(d.forwardPrice, 7.08);
  assert.equal(d.meta.name, '惊穗');
  assert.equal(d.weather.key, 'warmSun');
  assert.ok(d.situations.warnings.length >= 1);
  assert.ok(getSituation(s).prompt.includes('种子'));
  assert.ok(getBulletins(s).length >= 2);
  const e = endTurn(s);
  const diff = diffSummary(s, e.state);
  assert.ok(diff.some((x) => x.label === '家火'));
  assert.equal(diff.some((x) => x.label === '穗券'), false);
  const post = getDerived(e.state);
  assert.equal(post.meta.name, '分雨');
  assert.equal(post.weather.key, 'drizzle');
  assert.equal(getGateAction(s).enabled, true);
  assert.ok(getSituation({ ...e.state, fields: e.state.fields.map((f, i) => i === 0 ? { ...f, crop: 'wheat', progress: 100 } : f) }).warnings.some((w) => w.text.includes('已熟')));
});

test('历史与摘要：事件/田事/灯下/墟市/夜账均入手记', () => {
  let s = createRun();
  s = choose(s, 'oldway');
  assert.ok(s.history.some((h) => h.kind === 'event' && h.title.includes('开犁前')));
  s = sowField(s, 'upper', { crop: 'wheat', seed: 'old' }).state;
  assert.ok(s.history.some((h) => h.kind === 'farm' && h.title === '播种'));
  s = doHeart(s, 'ma').state;
  assert.ok(s.history.some((h) => h.kind === 'heart'));
  s = market.sellCrop(s, 'wheat', 1).state;
  assert.ok(s.history.some((h) => h.kind === 'market'));
  const e = endTurn(s);
  assert.ok(e.state.history.some((h) => h.kind === 'ledger' && h.text.includes('家火')));
  assert.ok(e.state.history.filter((h) => h.turn === 1).length >= 5);
});
