// 初始状态、对象工厂与存档序列化。
// 依赖方向：state → economy/contracts/starMap → shared/content；不要反向 import。

import {
  BALANCE, BUILDINGS, UNITS, GUARD_SETS, RESOURCES,
} from '../content/defs.js';
import { MAP, nodeAt } from '../content/map.js';
import { SITES } from '../content/sites.js';
import { FACTIONS, FACTION_ORDER, TRUST_START, TRUST_THRESHOLDS } from '../content/factions.js';
import { ORIGINS, ORIGIN_BY_ID } from '../content/origins.js';
import { generateContracts } from './contracts.js';
import { getBuildingMaxHp, getUnitMaxHp, getMods } from './economy.js';
import { hexToWorld } from './board.js';
import {
  clamp, snapshot, findFreeHexes, nextId, round1, round2,
} from './shared.js';

export const STATE_VERSION = 1;
export const SAVE_VERSION = 1;

function computeDistrictStates() {
  const out = {};
  out.homelamp = {
    owner: 'player', hp: BALANCE.coreHp, maxHp: BALANCE.coreHp, cooldown: 0, alarm: 0,
    original: 'player',
  };
  for (const id of Object.keys(MAP.districts)) {
    const def = MAP.districts[id];
    out[id] = {
      owner: def.faction, hp: BALANCE.districtStrongholdHp, maxHp: BALANCE.districtStrongholdHp,
      cooldown: 0, alarm: 0, original: def.faction,
    };
  }
  return out;
}

function computeSiteStates() {
  const out = {};
  for (const def of SITES) {
    const surveyed = !!def.initialSurveyed;
    const owner = def.initialOwner || null;
    out[def.id] = {
      revealed: def.tier === 1,
      surveyed,
      owner,
      rival: def.rival || null,
      rivalClaim: owner ? 100 : 0,
      claim: 0,
      action: null,
      discoveredAt: surveyed ? 0 : null,
    };
  }
  return out;
}

export function makeUnit(state, type, owner, c, r, extra = {}) {
  const def = UNITS[type];
  const world = hexToWorld(c, r);
  const maxHp = owner === 'player' ? getUnitMaxHp(state, type) : def.hp;
  return {
    id: nextId(state, 'u'),
    type,
    owner,
    c, r,
    px: round2(world.x), pz: round2(world.z),
    hp: extra.hp ?? maxHp, maxHp,
    path: [], pathIndex: 0,
    order: extra.order || 'idle',
    target: null,
    cooldown: extra.cooldown ?? 0,
    repathAt: 0,
    attackFlash: 0,
    guardOf: extra.guardOf || null,
    home: extra.home || null,
    raid: !!extra.raid,
    spawnAt: state.elapsed || 0,
  };
}

export function makeBuilding(state, type, c, r, extra = {}) {
  const def = BUILDINGS[type];
  const owner = extra.owner || 'player';
  const complete = extra.complete !== false;
  const maxHp = owner === 'player' ? getBuildingMaxHp(state, type) : def.hp;
  return {
    id: nextId(state, 'b'),
    type, c, r, owner,
    hp: extra.hp ?? maxHp, maxHp,
    progress: complete ? 1 : 0,
    complete,
    cooldown: 0,
    startedAt: state.elapsed || 0,
  };
}

export function createInitialState(originId = 'well', opts = {}) {
  const origin = ORIGIN_BY_ID[originId] || ORIGINS[0];
  const state = {
    version: STATE_VERSION,
    seed: opts.seed ?? 4107,
    rngState: opts.rngState ?? (opts.seed ?? 4107),
    origin: origin.id,
    watch: 1,
    watchTime: 0,
    watchDuration: BALANCE.watchDuration,
    elapsed: 0,
    phase: 'event',
    ended: null,
    lastReport: null,
    resources: { ...BALANCE.startResources },
    pop: BALANCE.startPop,
    popCap: BALANCE.basePopCap,
    trust: { ...TRUST_START },
    meters: { net: 50, street: 52, leverage: 0 },
    districts: computeDistrictStates(),
    buildings: [],
    units: [],
    production: [],
    tech: { unlocked: [], researching: null },
    market: {
      prices: { ...BALANCE.marketBase },
      base: { ...BALANCE.marketBase },
      tick: 0,
      history: [{ t: 0, prices: { ...BALANCE.marketBase } }],
    },
    contracts: [],
    orders: {},
    sites: computeSiteStates(),
    news: [],
    fx: [],
    flags: {},
    eventChoices: {},
    stats: {
      built: 0, kills: 0, losses: 0, buildingsLost: 0, unitsLost: 0, unitsTrained: 0,
      mined: { ice: 0, ore: 0, he3: 0, lumen: 0, compute: 0 },
      tradedLumen: 0, contractsDone: 0, contractRevenue: 0,
      districtsCaptured: 0, sitesClaimed: 0, rogueKilled: 0,
      researchDone: 0, ordersUsed: 0, eventsResolved: 0,
      resGained: { ice: 0, ore: 0, he3: 0, lumen: 0, compute: 0 },
      effectLog: [],
    },
    raids: { rogueWaves: [], hostileRaids: [] },
    watchSnapshot: null,
    nextId: 0,
  };

  // 出身
  for (const [k, v] of Object.entries(origin.res || {})) state.resources[k] = round2(state.resources[k] + v);
  for (const [k, v] of Object.entries(origin.trust || {})) state.trust[k] = clamp(state.trust[k] + v, 0, 100);

  // 起始建筑
  for (const b of MAP.start.buildings) {
    state.buildings.push(makeBuilding(state, b.type, b.c, b.r, { complete: true }));
  }
  // 起始单位
  for (const u of MAP.start.units) {
    state.units.push(makeUnit(state, u.type, 'player', u.c, u.r));
  }
  // 各街区守军
  for (const [districtId, types] of Object.entries(GUARD_SETS)) {
    const def = MAP.districts[districtId];
    const pos = findFreeHexes(state, { c: def.c, r: def.r }, types.length, { maxRadius: 2 });
    types.forEach((type, i) => {
      const h = pos[i] || { c: def.c, r: def.r };
      const unit = makeUnit(state, type, def.faction, h.c, h.r, {
        guardOf: districtId, home: { c: h.c, r: h.r }, order: 'guard',
      });
      state.units.push(unit);
    });
  }

  state.popCap = BALANCE.basePopCap;
  generateContracts(state, 1);
  state.watchSnapshot = snapshot(state);
  return state;
}

// ── 存档 ────────────────────────────────────────────────────────────────

export function serializeState(state) {
  // fx 是瞬时特效，无需进存档；其余尽量完整保留，读档后可无缝继续。
  const copy = { ...state, fx: [] };
  return JSON.stringify(copy);
}

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

/**
 * 存档必须是「一局完整游戏」：仅校验 version/watch 不足以挡住被截断、手工改坏或只剩壳的
 * localStorage 数据。这里校验渲染/模拟会直接访问的必需结构；字段缺失 → 视为坏档（回无存档）。
 * 可选的历史兼容字段由 deserializeState 修补。
 */
export function isValidState(s) {
  if (!isObj(s) || s.version !== STATE_VERSION) return false;
  if (!Number.isInteger(s.watch) || s.watch < 1 || s.watch > 7) return false;
  if (!['event', 'playing', 'watchEnd', 'ended'].includes(s.phase)) return false;
  if (!isNum(s.watchTime) || s.watchTime < 0 || !isNum(s.elapsed) || s.elapsed < 0 || !isNum(s.watchDuration) || s.watchDuration <= 0) return false;
  if (!isObj(s.resources) || !['ice', 'ore', 'he3', 'lumen', 'compute'].every((k) => isNum(s.resources[k]))) return false;
  if (!isObj(s.trust) || !FACTION_ORDER.every((f) => isNum(s.trust[f]))) return false;
  if (!isObj(s.meters) || !['net', 'street', 'leverage'].every((k) => isNum(s.meters[k]))) return false;
  if (!isNum(s.pop) || !isNum(s.popCap)) return false;
  if (!isObj(s.tech) || !Array.isArray(s.tech.unlocked)) return false;
  if (!isObj(s.market) || !isObj(s.market.prices)) return false;
  if (!isObj(s.districts)) return false;
  for (const id of ['homelamp', ...Object.keys(MAP.districts)]) {
    const d = s.districts[id];
    if (!isObj(d) || typeof d.owner !== 'string' || !isNum(d.hp) || !isNum(d.maxHp)) return false;
  }
  if (!isObj(s.sites)) return false;
  for (const def of SITES) {
    const x = s.sites[def.id];
    if (!isObj(x) || typeof x.revealed !== 'boolean' || typeof x.surveyed !== 'boolean') return false;
  }
  if (!Array.isArray(s.buildings) || !Array.isArray(s.units) || !Array.isArray(s.contracts) || !Array.isArray(s.production)) return false;
  for (const b of s.buildings) {
    if (!isObj(b) || !BUILDINGS[b.type] || !isNum(b.hp) || !isNum(b.c) || !isNum(b.r)) return false;
  }
  for (const u of s.units) {
    if (!isObj(u) || !UNITS[u.type] || typeof u.owner !== 'string' || !isNum(u.hp) || !isNum(u.px) || !isNum(u.pz) || !isNum(u.c) || !isNum(u.r)) return false;
  }
  for (const c of s.contracts) if (!isObj(c) || typeof c.id !== 'string' || typeof c.kind !== 'string') return false;
  if (!isObj(s.stats)) return false;
  const statNums = ['built', 'kills', 'losses', 'buildingsLost', 'unitsLost', 'unitsTrained', 'tradedLumen', 'contractsDone', 'contractRevenue', 'districtsCaptured', 'sitesClaimed', 'rogueKilled', 'researchDone', 'ordersUsed', 'eventsResolved'];
  if (!statNums.every((k) => isNum(s.stats[k]))) return false;
  for (const bag of ['mined', 'resGained']) {
    if (!isObj(s.stats[bag]) || !['ice', 'ore', 'he3', 'lumen', 'compute'].every((k) => isNum(s.stats[bag][k]))) return false;
  }
  if (typeof s.origin !== 'string' || !ORIGIN_BY_ID[s.origin]) return false;
  if (!isNum(s.nextId) || !isNum(s.seed) || !isNum(s.rngState)) return false;
  if (s.phase === 'watchEnd' && !isObj(s.lastReport)) return false;
  if (s.phase === 'ended' && (!isObj(s.ended) || typeof s.ended.endingId !== 'string')) return false;
  return true;
}

export function deserializeState(raw) {
  let s;
  try {
    s = typeof raw === 'string' ? JSON.parse(raw) : raw;
  } catch {
    return null;
  }
  // 仅认完整的一局；字段缺失/结构不对的残档一律按坏档处理，标题回落「接灯上任」。
  if (!isValidState(s)) return null;
  // 轻量修补：可选/可重建字段缺失或类型不对时补默认值（不影响必需结构校验）。
  s.fx = Array.isArray(s.fx) ? s.fx : [];
  s.news = Array.isArray(s.news) ? s.news : [];
  s.orders = isObj(s.orders) ? s.orders : {};
  s.flags = isObj(s.flags) ? s.flags : {};
  s.eventChoices = isObj(s.eventChoices) ? s.eventChoices : {};
  s.stats.effectLog = Array.isArray(s.stats.effectLog) ? s.stats.effectLog : [];
  s.raids = isObj(s.raids) && Array.isArray(s.raids.rogueWaves) && Array.isArray(s.raids.hostileRaids) ? s.raids : { rogueWaves: [], hostileRaids: [] };
  s.watchSnapshot = isObj(s.watchSnapshot) ? s.watchSnapshot : null;
  s.lastReport = isObj(s.lastReport) ? s.lastReport : null;
  return s;
}

export function cloneState(state) {
  return JSON.parse(JSON.stringify(state));
}

export { ORIGINS, FACTION_ORDER, FACTIONS, TRUST_THRESHOLDS };
