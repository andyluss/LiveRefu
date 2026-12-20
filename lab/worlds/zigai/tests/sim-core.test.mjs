import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, advance, serializeState, deserializeState } from '../src/sim/game.js';
import { createInitialState, makeUnit, makeBuilding } from '../src/sim/state.js';
import * as economy from '../src/sim/economy.js';
import * as combat from '../src/sim/combat.js';
import * as starMap from '../src/sim/starMap.js';
import { fulfillContract, procurementQuote } from '../src/sim/contracts.js';
import { MAP } from '../src/content/map.js';
import { BUILDINGS, UNITS, GUARD_SETS, ROGUE_WAVES } from '../src/content/defs.js';
import { ORIGINS } from '../src/content/origins.js';
import { hexDistance } from '../src/sim/hex.js';
import { worldToHex } from '../src/sim/board.js';
import { isValidState } from '../src/sim/state.js';

function playing(origin = 'well') {
  const s = createGame(origin);
  s.phase = 'playing';
  return s;
}

function give(s, patch = {}) {
  Object.assign(s.resources, { ice: 800, ore: 800, he3: 300, lumen: 1600, compute: 200, ...patch });
}

test('初始状态：四出身、三座初始建筑、六名己方单位、23 名场上单位、12 站点、4 张合约', () => {
  const s = createInitialState('well');
  assert.equal(s.phase, 'event');
  assert.deepEqual(s.buildings.map((b) => b.type).sort(), ['garrison', 'ice_rig', 'power']);
  assert.equal(s.units.filter((u) => u.owner === 'player').length, 6);
  assert.equal(s.units.length, 23);
  assert.equal(Object.keys(s.sites).length, 12);
  assert.equal(s.contracts.length, 4);
  assert.equal(s.trust.vein, 60, '井架出身矿盟 +12');
  const n = createInitialState('neon');
  assert.equal(n.trust.neon, 57);
  assert.ok(n.resources.lumen > s.resources.lumen);
  const m = createInitialState('machine');
  assert.equal(m.trust.machine, 57);
  assert.ok(m.resources.compute > s.resources.compute);
  const g = createInitialState('guard');
  assert.equal(g.trust.falcon, 50);
  assert.equal(g.trust.authority, 50);
  assert.equal(ORIGINS.length, 4);
});

test('开局和平：前 8 秒无自动交火、无战损；黑潮只会在 2/4/6 更出现', () => {
  const s = playing('well');
  const before = s.units.length;
  advance(s, 8);
  assert.equal(s.phase, 'playing');
  assert.equal(s.stats.losses, 0, '开局不应自动开战');
  assert.equal(s.units.length, before);
  assert.deepEqual(Object.keys(ROGUE_WAVES), ['2', '4', '6']);
  assert.equal(ROGUE_WAVES[2].length, 3);
});

test('建造规则：采集井限定节点、常规建筑须在灯域内、占格与资源校验', () => {
  const s = playing('well');
  assert.equal(combat.canPlaceBuilding(s, 'ore_rig', 1, 4).ok, true, '1,4 是堇晶节点');
  assert.equal(combat.canPlaceBuilding(s, 'ore_rig', 3, 3).ok, false, '3,3 是氦三节点');
  assert.equal(combat.canPlaceBuilding(s, 'hab', 3, 3).ok, false, '普通建筑不能压在节点上');
  assert.equal(combat.canPlaceBuilding(s, 'hab', 13, 9).ok, false, '离灯太远');
  assert.equal(combat.canPlaceBuilding(s, 'hab', 2, 6).ok, false, '已有建筑');
  assert.equal(combat.canPlaceBuilding(s, 'hab', 5, 5).ok, true);
  const r = combat.placeBuilding(s, 'ore_rig', 1, 4);
  assert.equal(r.ok, true);
  assert.equal(r.building.complete, false);
  assert.equal(combat.canPlaceBuilding(s, 'ice_rig', 1, 4).ok, false, '已占用');
  give(s);
  s.units = s.units.filter((u) => u.owner !== 'player'); // 清空己方单位避免挡工地
  assert.equal(combat.placeBuilding(s, 'hab', 5, 5).ok, true);
  advance(s, 30);
  assert.equal(s.buildings.find((b) => b.type === 'ore_rig').complete, true);
  assert.equal(s.buildings.find((b) => b.type === 'hab').complete, true);
  assert.ok(s.popCap >= 50, '居舱提高人口上限');
});

test('资源产出、电力/岗位与工蜂维修', () => {
  const s = playing('well');
  const d0 = economy.getDerived(s);
  assert.equal(d0.workEff, 1);
  assert.ok(d0.rates.ice > 0.5, '初始挥冰井应产冰');
  const off = s.buildings.find((b) => b.type === 'ice_rig');
  off.hp = 80;
  give(s);
  combat.placeBuilding(s, 'hab', 5, 5);
  advance(s, 3);
  // 工蜂在 2 格内自动修建筑
  assert.ok(off.hp > 80, '工蜂应自动修补受损建筑');
});

test('市场：买卖、价差、暗盘门槛与暗账；暗盘需要不夜集市', () => {
  const s = playing('neon');
  const lumen0 = s.resources.lumen;
  const ice0 = s.resources.ice;
  const sell = economy.trade(s, 'ice', 10, 'sell');
  assert.equal(sell.ok, true);
  assert.ok(s.resources.lumen > lumen0);
  assert.equal(Math.abs((ice0 - s.resources.ice) - 10) < 1e-6, true);
  const noBlack = economy.blackSell(s, 'ore', 10);
  assert.equal(noBlack.ok, false, '没有集市不能暗盘');
  give(s);
  combat.placeBuilding(s, 'market', 3, 4);
  advance(s, 15);
  assert.ok(s.buildings.some((b) => b.type === 'market' && b.complete));
  const lev0 = s.meters.leverage;
  const b = economy.blackSell(s, 'ore', 20);
  assert.equal(b.ok, true);
  assert.ok(s.meters.leverage > lev0, '暗盘会涨暗账');
  assert.equal(economy.trade(s, 'ice', 9999, 'buy').ok, false);
});

test('科技：研发扣费/计时/生效；深空测绘揭三档；auto_fab 降造价', () => {
  const s = playing('machine');
  give(s);
  const iceRate0 = economy.getDerived(s).rates.ice;
  assert.equal(economy.startResearch(s, 'cryo_refine').ok, true);
  assert.equal(economy.startResearch(s, 'auto_fab').ok, false, '一次只能一项');
  advance(s, 24);
  assert.ok(s.tech.unlocked.includes('cryo_refine'));
  assert.ok(economy.getDerived(s).rates.ice > iceRate0 * 1.15, '深冷提纯 +20% 采集');
  const cost0 = economy.getBuildingCost(s, 'hab');
  assert.equal(economy.startResearch(s, 'auto_fab').ok, true);
  advance(s, 30);
  assert.ok(economy.getBuildingCost(s, 'hab').ice <= cost0.ice, '自动母机应降造价');
  // 深空测绘
  s.resources.compute = 300; s.resources.lumen = 600;
  assert.equal(economy.startResearch(s, 'deep_survey').ok, true);
  advance(s, 32);
  assert.ok(s.sites.heibing.revealed && s.sites.chijing.revealed && s.sites.guihang.revealed);
});

test('环务令：冷却、效果与资源扣减', () => {
  const s = playing('well');
  s.resources.lumen = 300;
  const net0 = s.meters.net, neon0 = s.trust.neon, auth0 = s.trust.authority;
  const r = economy.useOrder(s, 'feed_net');
  assert.equal(r.ok, true);
  assert.equal(s.meters.net, net0 + 6);
  assert.equal(s.trust.neon, Math.min(100, neon0 + 2));
  assert.equal(s.trust.authority, auth0 - 1);
  assert.ok(s.orders.feed_net > 20);
  assert.equal(economy.useOrder(s, 'feed_net').ok, false, '冷却中');
  const r2 = economy.useOrder(s, 'clear_street');
  assert.equal(r2.ok, true);
  assert.ok(s.meters.leverage >= 5);
});

test('合约：足额/报损/转包三签收方式；商约交单与逾期', () => {
  for (const mode of ['full', 'inflate', 'subcontract']) {
    const s = playing('well');
    s.resources.ore = 200; s.resources.lumen = 100;
    const c = s.contracts.find((x) => x.kind === 'procure');
    const q = procurementQuote(c, mode);
    const before = { ore: s.resources.ore, lumen: s.resources.lumen, lev: s.meters.leverage, auth: s.trust.authority, falcon: s.trust.falcon };
    const r = fulfillContract(s, c.id, { mode });
    assert.equal(r.ok, true, mode);
    assert.equal(before.ore - s.resources.ore, q.consume);
    assert.equal(s.resources.lumen - before.lumen, q.reward.lumen);
    assert.ok(s.trust.authority >= before.auth + (q.reward.trust.authority || 0) - 1);
    if (mode === 'inflate') assert.equal(s.meters.leverage, before.lev + 7);
    if (mode === 'subcontract') { assert.equal(s.meters.leverage, before.lev + 5); assert.equal(s.trust.falcon, before.falcon + 4); }
    assert.equal(s.contracts.find((x) => x.id === c.id).status, 'done');
    assert.equal(fulfillContract(s, c.id, { mode }).ok, false, '不能重复结单');
  }
  const s2 = playing('well');
  const trade = s2.contracts.find((x) => x.kind === 'trade');
  give(s2);
  const before = s2.trust[trade.from] || 0;
  const r = fulfillContract(s2, trade.id);
  assert.equal(r.ok, true);
  assert.ok(s2.stats.contractsDone === 1);
  if (trade.from !== 'independent') assert.equal(s2.trust[trade.from], before + 3);
});

test('星图：测绘→揭二档、设标竞速、对手先到、缔约接管', () => {
  const s = playing('well');
  give(s);
  assert.equal(starMap.startClaim(s, 'shuangji').ok, true);
  advance(s, 20);
  assert.equal(s.sites.shuangji.owner, 'player');
  assert.ok(economy.getDerived(s).rates.ice >= 0.58 + 0.14 - 0.01, '站点产出应计入');
  assert.equal(starMap.startSurvey(s, 'yanjiu').ok, true);
  advance(s, 9);
  assert.equal(s.sites.yanjiu.surveyed, true);
  assert.ok(s.sites.hanzhi.revealed, '测绘满 3 处后揭中环');
  // 赛跑失败：把邻站对手进度推到 99，让它先满
  s.sites.jinyu.surveyed = true;
  s.sites.jinyu.rivalClaim = 99.5;
  advance(s, 5);
  assert.equal(s.sites.jinyu.owner, 'vein');
  // 缔约接管（远垓站属于六署；信任 ≥55 才能让渡）
  s.trust.authority = 60;
  s.resources.lumen = 500; s.resources.he3 = 80;
  assert.equal(starMap.startTransfer(s, 'yuangai').ok, true);
  advance(s, 18);
  assert.equal(s.sites.yuangai.owner, 'player');
  assert.equal(s.trust.authority, 56);
});

test('单位：训练/取消、移动、攻击与街区接管、信任 −25', () => {
  const s = playing('well');
  give(s);
  assert.equal(combat.trainUnit(s, 'patrol').ok, true);
  advance(s, 10);
  assert.equal(s.units.filter((u) => u.owner === 'player' && u.type === 'patrol').length, 4);
  // 移动
  const p = s.units.find((u) => u.owner === 'player' && u.type === 'patrol');
  const dest = { c: 3, r: 3 };
  assert.equal(combat.orderMove(s, [p.id], dest).ok, true);
  advance(s, 5);
  assert.ok(hexDistance(p, dest) <= 1, '应走到目的地附近');
  // 真实攻击不夜街（手动部署一支测试部队到街区外，仍走 orderAttack / 防御 / 夺点）
  const spots = [{ c: 10, r: 5 }, { c: 11, r: 5 }, { c: 10, r: 6 }, { c: 9, r: 7 }, { c: 13, r: 7 }, { c: 10, r: 8 }, { c: 13, r: 8 }];
  const ids = [];
  for (let i = 0; i < spots.length; i++) {
    const h = spots[i]; const u = makeUnit(s, i < 3 ? 'mech' : i < 6 ? 'patrol' : 'ghost', 'player', h.c, h.r);
    s.units.push(u); ids.push(u.id);
  }
  s.tech.unlocked.push('signal_war');
  const trust0 = s.trust.neon;
  assert.equal(combat.orderAttack(s, ids, { kind: 'district', id: 'nightstreet' }).ok, true);
  let guard = 0;
  while (s.phase === 'playing' && s.districts.nightstreet.owner !== 'player' && guard < 80) { advance(s, 1); guard++; }
  assert.equal(s.districts.nightstreet.owner, 'player', '攻破核心后应接管');
  assert.equal(s.trust.neon, Math.max(0, trust0 - 25), '接管使原主信任 −25');
  assert.equal(s.stats.districtsCaptured, 1);
  assert.ok(s.districts.nightstreet.hp > 0);
  // 接管后原攻击者应立刻停火；不能让刚夺下的街区被打成 0 血空壳（独立 QA QA-02 的衍生观察）。
  const hpAfter = s.districts.nightstreet.hp;
  assert.equal(s.units.some((u) => u.owner === 'player' && u.target?.kind === 'district' && u.target.id === 'nightstreet'), false, '夺点后己方单位不应继续瞄准该街区');
  advance(s, 12);
  assert.equal(s.districts.nightstreet.owner, 'player');
  assert.equal(s.districts.nightstreet.hp, hpAfter, '已接管的街区不再被己方/其他单位扣血');
});

test('自动接敌中 c/r 始终与 px/pz 所在格一致（点选不丢）', () => {
  const s = playing('well');
  const p = makeUnit(s, 'patrol', 'player', 1, 5);
  const e = makeUnit(s, 'drone', 'rogue', 1, 3);
  s.units.push(p, e);
  let bad = null; let sawAttack = false;
  for (let i = 0; i < 160; i++) {
    advance(s, 0.08);
    if (p.hp <= 0) break;
    const at = worldToHex(p.px, p.pz);
    // 六边格边角存在「无格」死区（toHex 返回 null），那是设计内的点空；只要落在某格内就必须与 c/r 一致。
    if (at && (at.c !== p.c || at.r !== p.r)) { bad = { tick: i, c: p.c, r: p.r, at, px: p.px, pz: p.pz, order: p.order, path: p.path, pathIndex: p.pathIndex }; break; }
    if (p.order === 'attack' && p.path.length === 0) sawAttack = true;
  }
  assert.equal(bad, null, JSON.stringify(bad));
  assert.ok(sawAttack, '应发生自动接敌（并进入射程清空 path 的分支）');
});

test('训练队列与销毁：取消返半；建筑被毁移除；存档往返', () => {
  const s = playing('neon');
  give(s);
  const before = s.resources.lumen;
  assert.equal(combat.trainUnit(s, 'patrol').ok, true);
  const afterTrain = s.resources.lumen;
  const q = s.production[0];
  assert.equal(combat.cancelTraining(s, q.id).ok, true);
  assert.ok(s.resources.lumen > afterTrain, '取消应返还一部分资源');
  assert.ok(s.resources.lumen < before, '只返一半，不会全退');
  assert.equal(s.production.length, 0);
  const b = s.buildings.find((x) => x.type === 'ice_rig');
  b.hp = 0;
  give(s);
  const round = deserializeState(serializeState(s));
  assert.equal(round.watch, s.watch);
  assert.equal(round.units.length, s.units.length);
  assert.deepEqual(round.resources, s.resources);
  assert.equal(round.origin, 'neon');
});

test('存档校验：部分损坏/缺字段存档按坏档处理；合法存档往返仍有效', () => {
  const s = playing('well');
  advance(s, 1);
  const raw = serializeState(s);
  assert.equal(isValidState(JSON.parse(raw)), true);
  const back = deserializeState(raw);
  assert.ok(back && back.phase === 'playing');
  // 只有壳的残档（独立 QA QA-03）：version/watch 对，但缺 resources/tech/units...
  assert.equal(deserializeState(JSON.stringify({ version: 1, watch: 1 })), null);
  assert.equal(deserializeState('{broken json'), null);
  assert.equal(deserializeState(JSON.stringify({ ...JSON.parse(raw), version: 99 })), null);
  // 缺一个必需结构 / 被截断的 stats 也应拒绝
  const noTech = JSON.parse(raw); delete noTech.tech;
  assert.equal(deserializeState(JSON.stringify(noTech)), null);
  const badStats = JSON.parse(raw); badStats.stats = { built: 0, mined: {} };
  assert.equal(deserializeState(JSON.stringify(badStats)), null);
  const noSites = JSON.parse(raw); delete noSites.sites.huisheng;
  assert.equal(deserializeState(JSON.stringify(noSites)), null);
  // 可选字段缺失可被修补，不算坏档
  const opt = JSON.parse(raw); delete opt.flags; delete opt.orders; delete opt.news;
  const optBack = deserializeState(JSON.stringify(opt));
  assert.ok(optBack && optBack.flags && optBack.orders && Array.isArray(optBack.news));
});

test('翻脸/黑潮接口：spawnHostileRaid / spawnRogueWave 生成敌方突袭单位', () => {
  const s = playing('vein');
  const n0 = s.units.length;
  const rogue = combat.spawnRogueWave(s, 2);
  assert.ok(rogue.length >= 3);
  assert.ok(rogue.every((u) => u.owner === 'rogue' && u.raid));
  const raid = combat.spawnHostileRaid(s, 'vein');
  assert.ok(raid.length >= 2);
  assert.ok(raid.every((u) => u.owner === 'vein' && u.raid));
  assert.ok(s.units.length > n0);
});
