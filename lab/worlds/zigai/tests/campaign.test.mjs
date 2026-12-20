import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, advance, serializeState, deserializeState } from '../src/sim/game.js';
import { createInitialState, makeBuilding } from '../src/sim/state.js';
import {
  currentEvent, resolveEvent, finishWatch, advanceWatch, requestFinishWatch,
  computeEnding, evaluateEnding, endingScores, endingProgress, ENDING_RULES,
  EVENT_BY_WATCH, applyEnding, checkOutcome,
} from '../src/sim/campaign.js';
import { EVENTS } from '../src/content/events.js';
import { ENDINGS } from '../src/content/endings.js';
import { FACTION_ORDER } from '../src/content/factions.js';
import { CONTESTED_DISTRICTS } from '../src/content/districts.js';
import { WATCH_META, BALANCE } from '../src/content/defs.js';
import { MAP } from '../src/content/map.js';
import * as combat from '../src/sim/combat.js';
import * as economy from '../src/sim/economy.js';

function fresh(origin = 'well') {
  const s = createGame(origin);
  return s;
}

function resolveFirst(s) {
  const ev = currentEvent(s);
  const r = resolveEvent(s, ev.choices[0].id);
  assert.equal(r.ok, true);
  return s;
}

test('七更事件：与七更一一对应、三选一、flag/数值即时生效且不可重复', () => {
  assert.equal(EVENTS.length, 7);
  for (let w = 1; w <= 7; w++) {
    const ev = EVENT_BY_WATCH[w];
    assert.ok(ev, `第 ${w} 更应有事件`);
    assert.equal(ev.watch, w);
    assert.equal(ev.choices.length, 3);
    assert.equal(new Set(ev.choices.map((c) => c.id)).size, 3);
  }
  const s = fresh('neon');
  assert.equal(s.phase, 'event');
  const ev = currentEvent(s);
  const before = { compute: s.resources.compute, auth: s.trust.authority, neon: s.trust.neon, net: s.meters.net, lev: s.meters.leverage };
  const r = resolveEvent(s, 'w1_open');
  assert.equal(r.ok, true);
  assert.equal(s.phase, 'playing');
  assert.equal(s.resources.compute, before.compute - 10);
  assert.equal(s.trust.authority, before.auth - 5);
  assert.equal(s.trust.neon, before.neon + 3);
  assert.equal(s.meters.net, before.net + 7);
  assert.equal(s.meters.leverage, Math.max(0, before.lev - 4));
  assert.equal(s.flags.open_ledger, true);
  assert.equal(s.eventChoices.evt_blackout, 'w1_open');
  assert.equal(resolveEvent(s, 'w1_seal').ok, false, '事件只能决断一次');
});

test('更漏：守满 150 秒自动落更，更账入档；主动落更需要 30 秒', () => {
  const s = resolveFirst(fresh('well'));
  assert.equal(requestFinishWatch(s).ok, false, '不到 30 秒不能主动落更');
  s.watchTime = 35;
  const rep = requestFinishWatch(s);
  assert.equal(rep.ok, true);
  assert.equal(s.phase, 'watchEnd');
  assert.ok(s.lastReport);
  assert.equal(s.lastReport.watch, 1);
  assert.equal(s.lastReport.districts, 0, '更账里的己方街区不应把归灯站算成 1/5');
  assert.ok(s.lastReport.eventTitle.includes('断灯之后'));
  assert.ok(Array.isArray(s.lastReport.lines));
  const r = advanceWatch(s);
  assert.equal(r.ok, true);
  assert.equal(s.watch, 2);
  assert.equal(s.phase, 'event');
  assert.ok(currentEvent(s));
  assert.equal(currentEvent(s).watch, 2);
  assert.equal(s.contracts.every((c) => c.watch === 2), true, '新一更应该刷新商约');
});

test('自然推进：到 150 秒自动 watchEnd；进入二更开场事件', () => {
  const s = resolveFirst(fresh('well'));
  advance(s, 150.5);
  assert.equal(s.phase, 'watchEnd');
  assert.equal(s.watch, 1);
  assert.ok(s.lastReport);
  advanceWatch(s);
  assert.equal(s.watch, 2);
  assert.equal(s.phase, 'event');
  const ev = currentEvent(s);
  assert.equal(ev.watch, 2);
  resolveEvent(s, ev.choices[0].id);
  assert.equal(s.phase, 'playing');
});

test('黑潮与低信任：二更起有失联机群；翻脸方会派出施压队', () => {
  const s = resolveFirst(fresh('well'));
  s.trust.vein = 20;
  s.trust.authority = 20;
  s.watchTime = 149.95;
  advance(s, 0.2);
  assert.equal(s.phase, 'watchEnd');
  advanceWatch(s);
  assert.equal(s.watch, 2);
  assert.ok(s.units.some((u) => u.owner === 'rogue' && u.raid), '二更应有黑潮');
  assert.ok(s.units.some((u) => u.owner === 'vein' && u.raid), '矿盟翻脸应派施压队');
  // 解决事件，让它们真的动起来；归灯站应该受到威胁（不强制扣血）
  resolveEvent(s, currentEvent(s).choices[0].id);
  advance(s, 3);
  assert.equal(s.phase, 'playing');
});

test('审计：暗账 ≥60 触发六署审计，罚没灯币、掉信任、清暗账', () => {
  const s = resolveFirst(fresh('neon'));
  s.resources.lumen = 600;
  s.meters.leverage = 65;
  s.trust.authority = 55;
  s.watchTime = 149.95;
  advance(s, 0.2);
  assert.equal(s.phase, 'watchEnd');
  const rep = s.lastReport;
  assert.ok(rep.lines.some((l) => l.includes('审计')), '更账应写明审计');
  assert.ok(s.meters.leverage < 60, '审计后暗账应下降');
  assert.ok(s.resources.lumen < 600, '应被罚没灯币');
  assert.ok(rep.audit && rep.audit.kind === 'leverage');
});

test('更账包含资源/信任/舆情变化、事件结果与摘要', () => {
  const s = resolveFirst(fresh('machine'));
  // 建造一口堇晶井、推一项科技，再等 20 秒
  combat.placeBuilding(s, 'ore_rig', 1, 4);
  s.resources.lumen += 100;
  economy.startResearch(s, 'cryo_refine');
  advance(s, 25);
  s.watchTime = 149.95;
  advance(s, 0.2);
  const r = s.lastReport;
  assert.equal(s.phase, 'watchEnd');
  assert.ok(r);
  assert.ok(r.stats.builtDelta >= 1);
  assert.ok(r.eventChoice && r.eventTitle);
  assert.ok(r.highlights.length > 0);
  assert.ok(Object.keys(r.resourceDelta).length > 0);
});

// ── 终局判定 ──────────────────────────────────────────────────────────────

function baseEndingState() {
  const s = createInitialState('neon');
  s.phase = 'playing';
  s.watch = 7;
  s.districts.homelamp.hp = s.districts.homelamp.maxHp;
  s.trust = { vein: 45, neon: 47, falcon: 45, machine: 45, authority: 46 };
  s.meters = { net: 52, street: 54, leverage: 10 };
  s.pop = 40;
  return s;
}

function setCommon(s) {
  s.trust = { vein: 66, neon: 70, falcon: 64, machine: 68, authority: 42 };
  s.meters = { net: 62, street: 64, leverage: 8 };
  s.pop = 42;
  for (const id of ['shuangji', 'yanjiu', 'jinyu', 'huisheng', 'bainao']) s.sites[id].owner = 'player';
  s.districts.homelamp.hp = s.districts.homelamp.maxHp;
  return s;
}

test('终局：dark 的三种触发（归灯站被毁 / 人口归零 / 街面归零）', () => {
  const s = baseEndingState();
  s.districts.homelamp.hp = 0;
  assert.equal(computeEnding(s).endingId, 'dark');
  const s2 = baseEndingState(); s2.pop = 0;
  assert.equal(computeEnding(s2).endingId, 'dark');
  const s3 = baseEndingState(); s3.meters.street = 0;
  assert.equal(computeEnding(s3).endingId, 'dark');
  const s4 = baseEndingState(); s4.meters.street = 10;
  assert.equal(computeEnding(s4).endingId, 'dark', '街面 <20 终局亦为长夜');
});

test('终局：hegemon 五区全占直接触发（优先于其它结局）', () => {
  const s = setCommon(baseEndingState());
  for (const id of CONTESTED_DISTRICTS) s.districts[id].owner = 'player';
  assert.equal(computeEnding(s).endingId, 'hegemon');
  s.phase = 'playing';
  s.districts.homelamp.hp = 0;
  assert.equal(computeEnding(s).endingId, 'dark', '灯毁优先于统治');
  assert.equal(checkOutcome(s)?.endingId, 'dark');
});

test('终局：common 的新旧阈值（均信/盟约/最低信任/灯芯/舆情/暗账/站点/人口）', () => {
  const s = setCommon(baseEndingState());
  assert.equal(computeEnding(s).endingId, 'common');
  const p = endingProgress(s).common;
  assert.equal(p.minTrust, 42);
  assert.equal(p.corePct, 100);
  assert.ok(ENDING_RULES.common.minTrust === 38 && ENDING_RULES.common.corePct === 50);

  let c = setCommon(baseEndingState()); c.trust.authority = 0;
  assert.notEqual(computeEnding(c).endingId, 'common', '六署归零不能叫万灯共治');
  c = setCommon(baseEndingState()); c.trust.falcon = 37;
  assert.notEqual(computeEnding(c).endingId, 'common', '最低信任 <38 不行');
  c = setCommon(baseEndingState()); c.districts.homelamp.hp = c.districts.homelamp.maxHp * 0.49;
  assert.notEqual(computeEnding(c).endingId, 'common', '灯芯 <50% 不行');
  c = setCommon(baseEndingState()); c.meters.leverage = 46;
  assert.notEqual(computeEnding(c).endingId, 'common', '暗账 >45 不行');
  c = setCommon(baseEndingState()); c.sites.bainao.owner = null;
  assert.notEqual(computeEnding(c).endingId, 'common', '灯网站点 <5 不行');
  c = setCommon(baseEndingState()); c.meters.street = 57;
  assert.notEqual(computeEnding(c).endingId, 'common', '街面 <58 不行');
});

test('终局：四阵营倾向分与门槛；未达门槛落 drift', () => {
  // vein：矿盟信任 ≥60，且拥有深井塔或 2 口堇晶井
  let s = baseEndingState();
  s.trust.vein = 66; s.buildings.push(makeBuilding(s, 'ore_rig', 1, 4, { complete: true }), makeBuilding(s, 'ore_rig', 2, 8, { complete: true }));
  assert.equal(computeEnding(s).endingId, 'vein');
  let s2 = baseEndingState(); s2.trust.vein = 66; s2.buildings.push(makeBuilding(s2, 'ore_rig', 1, 4, { complete: true }));
  assert.equal(computeEnding(s2).endingId, 'drift', '只有一口井且无深井塔：不满足 vein 资格');

  // neon：商会信任 ≥60，且拥有不夜街或至少 1 座不夜集市
  s = baseEndingState(); s.trust.neon = 68; s.buildings.push(makeBuilding(s, 'market', 3, 4, { complete: true }));
  s.stats.tradedLumen = 200;
  assert.equal(computeEnding(s).endingId, 'neon');

  // falcon：灰隼或六署至少一方 ≥60；哨戒塔等加权
  s = baseEndingState(); s.trust.falcon = 66; s.trust.authority = 50;
  s.meters.street = 62; s.buildings.push(makeBuilding(s, 'turret', 4, 4, { complete: true }));
  assert.equal(computeEnding(s).endingId, 'falcon');

  // machine：机工信任 ≥60，且有镜域中继
  s = baseEndingState(); s.trust.machine = 68; s.buildings.push(makeBuilding(s, 'relay', 3, 4, { complete: true }));
  assert.equal(computeEnding(s).endingId, 'machine');
  let noRelay = baseEndingState(); noRelay.trust.machine = 68;
  assert.equal(computeEnding(noRelay).endingId, 'drift');

  // 无人达标 → drift
  assert.equal(computeEnding(baseEndingState()).endingId, 'drift');
});

test('终局：common 优先于阵营倾向；applyEnding 写入 ended 与 phase', () => {
  const s = setCommon(baseEndingState());
  s.trust.neon = 70; s.buildings.push(makeBuilding(s, 'market', 3, 4, { complete: true }));
  assert.equal(computeEnding(s).endingId, 'common');
  const e = evaluateEnding(s);
  assert.equal(e.endingId, 'common');
  assert.equal(s.phase, 'ended');
  assert.equal(s.ended.title, '万灯共治');
  assert.equal(ENDING_RULES.common.minTrust, 38);
});

test('七更末：更账 → 看终局；存档往返能回放 ended', () => {
  const s = resolveFirst(fresh('neon'));
  // 用短更直接走到第七更：把更时缩到 1 秒只用于测试循环
  s.watchDuration = 1; s.watchTime = 0.99;
  advance(s, 0.05);
  assert.equal(s.phase, 'watchEnd');
  const r = advanceWatch(s);
  assert.equal(r.ok, true);
  // 直接设到第七更末，验最终入口
  s.watch = 7; s.phase = 'playing'; s.watchTime = s.watchDuration - 0.01;
  advance(s, 0.05);
  assert.equal(s.phase, 'watchEnd');
  const rr = advanceWatch(s);
  assert.equal(rr.ok, true);
  assert.equal(s.phase, 'ended');
  assert.ok(ENDINGS.some((e) => e.id === s.ended.endingId));
  const back = deserializeState(serializeState(s));
  assert.equal(back.phase, 'ended');
  assert.equal(back.ended.endingId, s.ended.endingId);
});
