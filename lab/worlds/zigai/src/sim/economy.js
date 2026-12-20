// 经济：产出、供电/岗位、市场、科技、环务令与全局修正。
// 约定：本文件不 import state.js（state.js 会 import 这里）；只读 content 与 shared。

import {
  BALANCE, BUILDINGS, UNITS, RESOURCES,
} from '../content/defs.js';
import { TECH_BY_ID as TECH_DEFS } from '../content/techs.js';
import { ORDERS, ORDER_BY_ID } from '../content/orders.js';
import { FACTIONS, FACTION_ORDER } from '../content/factions.js';
import { SITES } from '../content/sites.js';
import { MAP, nodeAt } from '../content/map.js';
import { hexToWorld } from './board.js';
import * as starMap from './starMap.js';
import {
  clamp, round1, round2, applyEffects, pushNews, nextRandom, countBuilt,
} from './shared.js';

export const hasTech = (state, id) => state.tech.unlocked.includes(id);

export function allyThreshold(state) {
  return hasTech(state, 'civic_compact') ? 60 : BALANCE.trustAlly;
}

export function isAlly(state, factionId) {
  return state.trust[factionId] >= allyThreshold(state);
}

function districtOwned(state, id) {
  return state.districts[id]?.owner === 'player';
}

/** 所有修正集中在这里；getMods 的返回值不要修改。 */
export function getMods(state) {
  const u = new Set(state.tech.unlocked);
  const ally = (id) => isAlly(state, id);
  const m = {
    extract: 1, oreMult: 1, he3Mult: 1, computeMult: 1, powerCap: 1,
    buildCost: 1, buildSpeed: 1, unitTime: 1,
    tradeFee: BALANCE.marketSpread, contractReward: 1, orderCost: 1,
    unitHp: 1, unitAtk: 1, turretDmg: 1, turretHp: 1, coreDef: 1,
    jobsMult: 1, workerCost: 1, turretCost: 1,
    droneCost: 1, droneAtk: 1, droneHp: 1,
    claimTime: 1, surveyTime: 1,
    flatCompute: 0, flatLumen: 0,
    allyThreshold: 65,
  };
  // 出身
  if (state.origin === 'well') m.buildCost *= 0.92;
  if (state.origin === 'neon') m.tradeFee -= 0.03;
  if (state.origin === 'machine') { m.computeMult *= 1.2; m.workerCost *= 0.75; }
  if (state.origin === 'guard') { m.unitHp *= 1.08; m.turretCost *= 0.75; }
  // 科技
  if (u.has('cryo_refine')) m.extract *= 1.2;
  if (u.has('fusion_loop')) { m.powerCap *= 1.4; m.he3Mult *= 1.2; }
  if (u.has('auto_fab')) { m.buildCost *= 0.88; m.buildSpeed *= 1.3; m.unitTime *= 0.85; }
  if (u.has('deep_survey')) { m.claimTime *= 0.8; m.surveyTime *= 0.85; }
  if (u.has('exoframe')) m.unitHp *= 1.1;
  if (u.has('drone_link')) { m.droneCost *= 0.75; m.droneAtk *= 1.5; m.droneHp *= 1.25; }
  if (u.has('signal_war')) m.orderCost *= 0.9;
  if (u.has('bulwark')) { m.turretDmg *= 1.5; m.turretHp *= 1.5; m.coreDef *= 1.25; }
  if (u.has('night_charter')) { m.contractReward *= 1.15; m.tradeFee -= 0.03; }
  if (u.has('net_dividend')) { m.flatCompute += 0.15; m.flatLumen += 0.35; }
  if (u.has('synth_citizen')) m.jobsMult *= 0.85;
  if (u.has('civic_compact')) m.allyThreshold = 60;
  // 控制街区
  if (districtOwned(state, 'deepwell')) m.oreMult *= 1.2;
  if (districtOwned(state, 'nightstreet')) { m.tradeFee /= 2; m.flatLumen += 0.35; }
  if (districtOwned(state, 'falconpost')) m.unitAtk *= 1.2;
  if (districtOwned(state, 'machineyard')) m.computeMult *= 1.25;
  if (districtOwned(state, 'auditpost')) m.contractReward *= 1.2;
  // 盟约
  if (ally('vein')) m.oreMult *= 1.1;
  if (ally('neon')) m.tradeFee -= 0.03;
  if (ally('falcon')) m.turretDmg *= 1.15;
  if (ally('machine')) m.computeMult *= 1.1;
  if (ally('authority')) m.contractReward *= 1.1;
  m.tradeFee = clamp(m.tradeFee, 0.03, 0.25);
  m.allyThreshold = allyThreshold(state);
  return m;
}

export function getBuildingCost(state, type) {
  const def = BUILDINGS[type];
  if (!def || !def.buildable) return { ice: 0, ore: 0, he3: 0, lumen: 0 };
  const mods = getMods(state);
  let mult = mods.buildCost;
  if (type === 'turret') mult *= mods.turretCost;
  const out = {};
  for (const [k, v] of Object.entries(def.cost)) out[k] = Math.max(1, Math.ceil(v * mult));
  return out;
}

export function getUnitCost(state, type) {
  const def = UNITS[type];
  if (!def) return {};
  const mods = getMods(state);
  let mult = 1;
  if (type === 'worker') mult *= mods.workerCost;
  if (type === 'drone') mult *= mods.droneCost;
  const out = {};
  for (const [k, v] of Object.entries(def.cost)) out[k] = Math.max(1, Math.ceil(v * mult));
  return out;
}

export function getUnitMaxHp(state, type) {
  const def = UNITS[type];
  const mods = getMods(state);
  return Math.round(def.hp * mods.unitHp * (type === 'drone' ? mods.droneHp : 1));
}

export function getBuildingMaxHp(state, type) {
  const def = BUILDINGS[type];
  const mods = getMods(state);
  return Math.round(def.hp * (type === 'turret' ? mods.turretHp : 1));
}

export function getUnitAtk(state, unit) {
  const def = UNITS[unit.type];
  if (!def.dmg) return 0;
  const mods = getMods(state);
  let atk = def.dmg;
  if (unit.owner === 'player') atk *= mods.unitAtk;
  if (unit.type === 'drone' && unit.owner === 'player') atk *= mods.droneAtk;
  return atk;
}

export function getDefenseFor(state, kind, key) {
  const mods = getMods(state);
  if (kind === 'homelamp') {
    const d = { ...BALANCE.coreDefense };
    d.dmg *= mods.coreDef; d.range = 3;
    return d;
  }
  if (kind === 'stronghold') {
    return { ...BALANCE.districtDefense, range: 3 };
  }
  if (kind === 'turret') {
    const d = { ...BUILDINGS.turret.defense };
    d.dmg *= mods.turretDmg; d.range = 3;
    return d;
  }
  return null;
}

export function canAfford(state, cost) {
  if (!cost) return true;
  for (const [k, v] of Object.entries(cost)) if ((state.resources[k] || 0) + 1e-6 < v) return false;
  return true;
}

export function payCost(state, cost) {
  if (!canAfford(state, cost)) return false;
  for (const [k, v] of Object.entries(cost)) state.resources[k] = round2(state.resources[k] - v);
  return true;
}

export function missingCost(state, cost) {
  const out = {};
  for (const [k, v] of Object.entries(cost || {})) {
    const short = v - (state.resources[k] || 0);
    if (short > 1e-6) out[k] = Math.ceil(short);
  }
  return out;
}

/** 派生量：供 UI、更账与 AI 使用。 */
export function getDerived(state) {
  const mods = getMods(state);
  const built = state.buildings.filter((b) => b.complete && b.hp > 0);
  const count = (type) => built.filter((b) => b.type === type).length;
  const habs = count('hab');
  const clinics = count('clinic');
  const popCap = BALANCE.basePopCap + habs * (BUILDINGS.hab.popCap || 0) + clinics * (BUILDINGS.clinic.popCap || 0);
  const powerCap = Math.round((BALANCE.basePowerCap + count('power') * (BUILDINGS.power.powerCap || 0)) * mods.powerCap);
  let powerDemand = BUILDINGS.core.power || 2;
  let baseJobs = BUILDINGS.core.jobs || 8;
  for (const b of built) {
    powerDemand += BUILDINGS[b.type]?.power || 0;
    baseJobs += BUILDINGS[b.type]?.jobs || 0;
  }
  const jobsDemand = Math.round(baseJobs * mods.jobsMult);
  const laborEff = clamp(state.pop / Math.max(1, jobsDemand), 0.55, 1);
  const powerEff = clamp(powerCap / Math.max(1, powerDemand), 0.55, 1);
  const workEff = Math.min(laborEff, powerEff);
  const unemployed = Math.max(0, state.pop - jobsDemand);
  const jobsShort = Math.max(0, jobsDemand - state.pop);

  // 星图站点与被动收入（只算归灯席名下）
  const siteYields = { ice: 0, ore: 0, he3: 0, lumen: 0, compute: 0 };
  for (const def of SITES) {
    const s = state.sites[def.id];
    if (s && s.owner === 'player') {
      for (const [k, v] of Object.entries(def.yields || {})) siteYields[k] += v;
    }
  }

  let extractIce = 0, extractOre = 0, extractHe3 = 0;
  for (const b of built) {
    const def = BUILDINGS[b.type];
    if (!def.extract) continue;
    const node = nodeAt(b.c, b.r);
    const richness = node?.yield || 1;
    const rate = (def.baseRate || 0) * richness * mods.extract * workEff;
    if (def.extract === 'ice') extractIce += rate;
    if (def.extract === 'ore') extractOre += rate * mods.oreMult;
    if (def.extract === 'he3') extractHe3 += rate * mods.he3Mult;
  }
  const computeBase = BALANCE.baseComputeRate + count('relay') * (BUILDINGS.relay.computeRate || 0) + mods.flatCompute;
  const computeRate = (computeBase + siteYields.compute) * mods.computeMult;
  const lumenRate = state.pop * BALANCE.popLumenRate + count('market') * (BUILDINGS.market.lumenRate || 0) + mods.flatLumen + siteYields.lumen;

  return {
    mods, popCap, powerCap, powerDemand, powerEff, jobsDemand, laborEff, workEff,
    unemployed, jobsShort, siteYields,
    rates: {
      ice: extractIce + siteYields.ice,
      ore: extractOre + siteYields.ore,
      he3: extractHe3 + siteYields.he3,
      lumen: lumenRate,
      compute: computeRate,
    },
    counts: {
      hab: habs, clinic: clinics, power: count('power'), relay: count('relay'),
      market: count('market'), garrison: count('garrison'), turret: count('turret'),
      dock: count('dock'),
    },
    extractors: { ice: extractIce, ore: extractOre, he3: extractHe3 },
    researchSpeed: 1,
  };
}

/** 每更的被动生产。不处理战斗/训练/施工（在 combat.js）。 */
export function tickEconomy(state, dt) {
  const d = getDerived(state);
  state.popCap = d.popCap;
  // 采集与被动收入
  const gains = {
    ice: d.rates.ice * dt,
    ore: d.rates.ore * dt,
    he3: d.rates.he3 * dt,
    lumen: d.rates.lumen * dt,
    compute: d.rates.compute * dt,
  };
  for (const [k, v] of Object.entries(gains)) {
    state.resources[k] = round2((state.resources[k] || 0) + v);
  }
  state.stats.mined.ice = round2(state.stats.mined.ice + d.extractors.ice * dt);
  state.stats.mined.ore = round2(state.stats.mined.ore + d.extractors.ore * dt);
  state.stats.mined.he3 = round2(state.stats.mined.he3 + d.extractors.he3 * dt);
  state.stats.mined.lumen = round2(state.stats.mined.lumen + d.rates.lumen * dt);
  state.stats.mined.compute = round2(state.stats.mined.compute + d.rates.compute * dt);

  // 冷却
  for (const id of Object.keys(state.orders)) {
    if (state.orders[id] > 0) state.orders[id] = Math.max(0, state.orders[id] - dt);
  }
  // 技术研究
  if (state.tech.researching) {
    const r = state.tech.researching;
    r.remaining = Math.max(0, r.remaining - dt * d.researchSpeed);
    if (r.remaining <= 1e-9) completeResearch(state);
  }
  tickMarket(state, dt);
}

// ── 市场 ────────────────────────────────────────────────────────────────

export function marketQuote(state) {
  const mods = getMods(state);
  const fee = mods.tradeFee;
  const out = {};
  for (const k of ['ice', 'ore', 'he3']) {
    const mid = state.market.prices[k];
    out[k] = {
      resource: k,
      mid: round2(mid),
      buy: round2(mid * (1 + fee)),
      sell: round2(mid * (1 - fee)),
      base: state.market.base[k],
      trend: round2((mid - state.market.base[k]) / state.market.base[k]),
    };
  }
  return out;
}

export function tickMarket(state, dt) {
  const market = state.market;
  market.tick = (market.tick || 0) + dt;
  while (market.tick >= BALANCE.marketStep) {
    market.tick -= BALANCE.marketStep;
    for (const k of ['ice', 'ore', 'he3']) {
      const base = market.base[k];
      const cur = market.prices[k];
      const drift = (base - cur) * 0.16;
      const noise = (nextRandom(state) - 0.5) * base * 0.09;
      market.prices[k] = round2(clamp(cur + drift + noise, base * 0.78, base * 1.24));
    }
    market.history.push({ t: round1(state.elapsed), prices: { ...market.prices } });
    if (market.history.length > 40) market.history.shift();
  }
}

function nudgePrice(state, resource, deltaPct) {
  const market = state.market;
  const base = market.base[resource];
  market.prices[resource] = round2(clamp(market.prices[resource] * (1 + deltaPct), base * 0.78, base * 1.24));
}

/** 常规市场买卖。side = buy | sell。 */
export function trade(state, resource, qty, side = 'buy') {
  qty = Math.floor(Number(qty));
  if (!['ice', 'ore', 'he3'].includes(resource)) return { ok: false, message: '这里不交易这种东西。' };
  if (!Number.isFinite(qty) || qty <= 0) return { ok: false, message: '数量不对。' };
  if (qty > 200) return { ok: false, message: '单笔最多 200 单位。' };
  const q = marketQuote(state)[resource];
  if (side === 'buy') {
    const cost = Math.ceil(q.buy * qty);
    if (state.resources.lumen + 1e-6 < cost) return { ok: false, message: `灯币不足：需要 ${cost}。` };
    state.resources.lumen = round2(state.resources.lumen - cost);
    state.resources[resource] = round2(state.resources[resource] + qty);
    state.stats.tradedLumen += cost;
    nudgePrice(state, resource, Math.min(0.035, qty * 0.0012));
    pushNews(state, 'wire', `〔夜港旧市〕买入 ${qty} ${RESOURCES[resource].name}，支出 ${cost} 灯币。`, { kind: 'trade' });
    return { ok: true, message: `买入 ${qty} ${RESOURCES[resource].name}，支出 ${cost} 灯币。` };
  }
  if (side === 'sell') {
    if ((state.resources[resource] || 0) + 1e-6 < qty) return { ok: false, message: `${RESOURCES[resource].name}不足。` };
    const revenue = Math.floor(q.sell * qty);
    state.resources[resource] = round2(state.resources[resource] - qty);
    state.resources.lumen = round2(state.resources.lumen + revenue);
    state.stats.tradedLumen += revenue;
    nudgePrice(state, resource, -Math.min(0.035, qty * 0.0012));
    pushNews(state, 'wire', `〔夜港旧市〕卖出 ${qty} ${RESOURCES[resource].name}，入账 ${revenue} 灯币。`, { kind: 'trade' });
    return { ok: true, message: `卖出 ${qty} ${RESOURCES[resource].name}，入账 ${revenue} 灯币。` };
  }
  return { ok: false, message: '未知的交易方向。' };
}

/** 暗盘出货：需要建成不夜集市；价格比正常卖出高，但涨暗账。 */
export function blackSell(state, resource, qty) {
  qty = Math.floor(Number(qty));
  if (!['ice', 'ore', 'he3'].includes(resource)) return { ok: false, message: '暗盘不收这种东西。' };
  if (!hasTech(state, 'night_charter') && countBuilt(state, 'market') < 1) {
    return { ok: false, message: '还没有不夜集市——暗盘没有落脚的地方。' };
  }
  if (!Number.isFinite(qty) || qty <= 0) return { ok: false, message: '数量不对。' };
  if ((state.resources[resource] || 0) + 1e-6 < qty) return { ok: false, message: `${RESOURCES[resource].name}不足。` };
  const q = marketQuote(state)[resource];
  const price = round2(q.mid * 1.04);
  const revenue = Math.floor(price * qty);
  state.resources[resource] = round2(state.resources[resource] - qty);
  state.resources.lumen = round2(state.resources.lumen + revenue);
  state.stats.tradedLumen += revenue;
  state.meters.leverage = clamp(state.meters.leverage + 3 + Math.floor(qty / 20), 0, 100);
  nudgePrice(state, resource, -Math.min(0.03, qty * 0.001));
  pushNews(state, 'street', `〔暗盘〕${qty} ${RESOURCES[resource].name}没有过秤就换了手，入账 ${revenue} 灯币。`, { tone: 'grey' });
  return { ok: true, message: `暗盘出货 ${qty} ${RESOURCES[resource].name}，入账 ${revenue} 灯币；暗账 +${3 + Math.floor(qty / 20)}。` };
}

// ── 环务令 ──────────────────────────────────────────────────────────────

export function orderCost(state, orderId) {
  const def = ORDER_BY_ID[orderId];
  if (!def) return {};
  const mods = getMods(state);
  const cost = {};
  for (const [k, v] of Object.entries(def.cost)) {
    cost[k] = k === 'lumen' ? Math.max(1, Math.round(v * mods.orderCost)) : v;
  }
  return cost;
}

export function useOrder(state, orderId) {
  const def = ORDER_BY_ID[orderId];
  if (!def) return { ok: false, message: '没有这条环务令。' };
  if ((state.orders[orderId] || 0) > 0.01) return { ok: false, message: `「${def.name}」还在冷却：${Math.ceil(state.orders[orderId])} 秒。` };
  const cost = orderCost(state, orderId);
  if (!canAfford(state, cost)) return { ok: false, message: '资源不够，发不出这条令。' };
  payCost(state, cost);
  applyEffects(state, def.effects, `环务令：${def.name}`);
  state.orders[orderId] = def.cooldown;
  state.stats.ordersUsed = (state.stats.ordersUsed || 0) + 1;
  pushNews(state, def.channel === 'shadow' ? 'street' : def.channel, `〔环务令 · ${def.name}〕${def.effectText}`, { kind: 'order' });
  return { ok: true, message: `已发出「${def.name}」。${def.effectText}` };
}

// ── 科技 ────────────────────────────────────────────────────────────────

export function techCost(state, techId) {
  const def = TECH_DEFS[techId];
  return def ? { ...def.cost } : {};
}

export function canResearch(state, techId) {
  const def = TECH_DEFS[techId];
  if (!def) return { ok: false, reason: '未知科技。' };
  if (hasTech(state, techId)) return { ok: false, reason: '已研发。' };
  if (state.tech.researching) {
    return { ok: false, reason: state.tech.researching.id === techId ? '正在研发。' : `镜域中继正忙着「${TECH_DEFS[state.tech.researching.id]?.name || ''}」。` };
  }
  if (!canAfford(state, def.cost)) return { ok: false, reason: '算力或灯币不足。' };
  return { ok: true };
}

export function startResearch(state, techId) {
  const check = canResearch(state, techId);
  if (!check.ok) return { ok: false, message: check.reason };
  const def = TECH_DEFS[techId];
  payCost(state, def.cost);
  state.tech.researching = { id: techId, remaining: def.time, total: def.time };
  pushNews(state, 'wire', `〔镜域立项〕开始研发「${def.name}」：${def.effectText}。`, { kind: 'tech' });
  return { ok: true, message: `开始研发「${def.name}」，需要 ${def.time} 秒。` };
}

export function completeResearch(state) {
  const r = state.tech.researching;
  if (!r) return null;
  const def = TECH_DEFS[r.id];
  if (!def) { state.tech.researching = null; return null; }
  state.tech.unlocked.push(r.id);
  state.tech.researching = null;
  state.stats.researchDone = (state.stats.researchDone || 0) + 1;
  pushNews(state, 'wire', `〔研发完成〕${def.name}：${def.effectText}。`, { kind: 'tech' });
  // 即刻效果
  if (r.id === 'exoframe') {
    for (const u of state.units) {
      if (u.owner !== 'player' || u.hp <= 0) continue;
      const add = Math.round(u.maxHp * 0.1);
      u.maxHp += add; u.hp = Math.min(u.maxHp, u.hp + add);
    }
  }
  if (r.id === 'drone_link') {
    for (const u of state.units) {
      if (u.owner !== 'player' || u.type !== 'drone' || u.hp <= 0) continue;
      const add = Math.round(u.maxHp * 0.25);
      u.maxHp += add; u.hp = Math.min(u.maxHp, u.hp + add);
    }
  }
  if (r.id === 'bulwark') {
    for (const b of state.buildings) {
      if (b.type === 'turret' && b.hp > 0) {
        const add = Math.round(b.maxHp * 0.5);
        b.maxHp += add; b.hp = Math.min(b.maxHp, b.hp + add);
      }
    }
  }
  if (r.id === 'net_dividend') applyEffects(state, { meters: { net: 4, street: 2 } }, '科技：镜域分红');
  if (r.id === 'synth_citizen') applyEffects(state, { trust: { machine: 10, authority: -2 }, meters: { net: 3 } }, '科技：机籍法案');
  if (r.id === 'civic_compact') applyEffects(state, { trust: { vein: 5, neon: 5, falcon: 5, machine: 5, authority: 5 }, meters: { net: 4, street: 4, leverage: -6 } }, '科技：共治宪章');
  if (r.id === 'deep_survey') starMap.refreshSiteVisibility(state, { announce: true });
  return def;
}

// 给 UI 用的快速预测：当前科技解锁列表（供调试/测试）。
export function techUnlocked(state) { return state.tech.unlocked; }
