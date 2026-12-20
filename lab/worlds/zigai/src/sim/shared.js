// 模拟层共享小工具：随机数、新闻、效果结算、占格与快照。
// 不依赖 state.js / economy.js，避免循环 import。

import { BALANCE } from '../content/defs.js';
import { FACTIONS, FACTION_ORDER, TRUST_THRESHOLDS } from '../content/factions.js';
import { key, parseKey, hexDistance, hexesInRange, isPassable, inBounds } from './hex.js';
import { hexToWorld, worldToHex, MAP } from './board.js';

export function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
export function round1(v) { return Math.round(v * 10) / 10; }
export function round2(v) { return Math.round(v * 100) / 100; }
export function mean(arr) { return arr.reduce((a, b) => a + b, 0) / Math.max(1, arr.length); }

// 确定性 PRNG：状态保存在 state.rngState，读档/测试可复现。
export function nextRandom(state) {
  let t = (state.rngState = (state.rngState + 0x6D2B79F5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function pick(state, arr) {
  if (!arr || !arr.length) return null;
  return arr[Math.floor(nextRandom(state) * arr.length) % arr.length];
}

export function nextId(state, prefix) {
  state.nextId = (state.nextId || 0) + 1;
  return `${prefix}${state.nextId}`;
}

// 新闻/电波：最新在前，最多保留 40 条。time 为全局模拟秒。
export function pushNews(state, channel, text, opts = {}) {
  if (!text) return null;
  const item = {
    id: nextId(state, 'n'),
    t: round1(state.elapsed || 0),
    watch: state.watch || 1,
    channel: channel || 'wire',
    text,
    ...(opts.tone ? { tone: opts.tone } : {}),
    ...(opts.kind ? { kind: opts.kind } : {}),
  };
  state.news.unshift(item);
  if (state.news.length > 40) state.news.length = 40;
  return item;
}

export function addFx(state, fx) {
  if (!state.fx) state.fx = [];
  const item = {
    id: nextId(state, 'fx'),
    ttl: fx.ttl ?? 0.4,
    maxTtl: fx.ttl ?? 0.4,
    ...fx,
  };
  state.fx.push(item);
  if (state.fx.length > 80) state.fx.splice(0, state.fx.length - 80);
  return item;
}

/**
 * 统一效果应用：res / trust / meters / flags。
 * 供事件、环务令、科技、采办等所有渠道使用；只会加/减并 clamp，不会把资源扣成负数。
 */
export function applyEffects(state, effects, source = '') {
  if (!effects) return;
  const beforeTrust = { ...state.trust };
  const beforeMeters = { ...state.meters };
  if (effects.res) {
    for (const [k, v] of Object.entries(effects.res)) {
      if (state.resources[k] === undefined) continue;
      const prev = state.resources[k];
      state.resources[k] = Math.max(0, round2(prev + v));
      if (v > 0) state.stats.resGained[k] = round2((state.stats.resGained[k] || 0) + v);
    }
  }
  if (effects.trust) {
    for (const [k, v] of Object.entries(effects.trust)) {
      if (state.trust[k] === undefined) continue;
      state.trust[k] = clamp(state.trust[k] + v, 0, 100);
    }
  }
  if (effects.meters) {
    for (const [k, v] of Object.entries(effects.meters)) {
      if (state.meters[k] === undefined) continue;
      state.meters[k] = clamp(state.meters[k] + v, 0, 100);
    }
  }
  if (effects.flags) {
    for (const f of effects.flags) state.flags[f] = true;
  }
  // 信任跨过盟约线/翻脸线时，给一条电波（不重复刷屏：只在首次越过时）。
  for (const id of FACTION_ORDER) {
    const f = FACTIONS[id];
    const wasAlly = beforeTrust[id] >= TRUST_THRESHOLDS.ally;
    const isAlly = state.trust[id] >= TRUST_THRESHOLDS.ally;
    const wasHostile = beforeTrust[id] < TRUST_THRESHOLDS.hostile;
    const isHostile = state.trust[id] < TRUST_THRESHOLDS.hostile;
    if (!wasAlly && isAlly) {
      pushNews(state, 'wire', `〔盟约〕${f.name}把「${f.short}」的灯徽挂到了归灯站门口——${f.leader}愿意与你共担这段长夜。`, { kind: 'ally' });
    }
    if (!wasHostile && isHostile) {
      pushNews(state, 'street', `〔翻脸〕${f.name}的人开始绕开归灯站办事。${f.leader}说：“灯可以借，账得先清。”`, { tone: 'bad', kind: 'hostile' });
    }
  }
  // 记录可见变化，方便更报/测试
  if (source) {
    state.stats.effectLog = state.stats.effectLog || [];
    state.stats.effectLog.push({
      t: round1(state.elapsed),
      source,
      trust: diffKeys(beforeTrust, state.trust),
      meters: diffKeys(beforeMeters, state.meters),
    });
    if (state.stats.effectLog.length > 120) state.stats.effectLog.shift();
  }
  return state;
}

function diffKeys(before, after) {
  const out = {};
  for (const k of Object.keys(after)) {
    const d = round1(after[k] - before[k]);
    if (d !== 0) out[k] = d;
  }
  return out;
}

export function snapshot(state) {
  return {
    t: round1(state.elapsed),
    watch: state.watch,
    resources: { ...state.resources },
    trust: { ...state.trust },
    meters: { ...state.meters },
    pop: state.pop,
    popCap: state.popCap,
    buildings: state.buildings.length,
    units: state.units.filter((u) => u.owner === 'player').length,
    districts: Object.values(state.districts).filter((d) => d.owner === 'player').length,
    sites: Object.values(state.sites).filter((s) => s.owner === 'player').length,
    stats: {
      kills: state.stats.kills,
      losses: state.stats.losses,
      built: state.stats.built,
      contractsDone: state.stats.contractsDone,
      tradedLumen: state.stats.tradedLumen,
      districtsCaptured: state.stats.districtsCaptured,
      sitesClaimed: state.stats.sitesClaimed,
    },
  };
}

// ── 棋盘占格 ─────────────────────────────────────────────────────────────

/** 建筑（含在建）与所有据点都占格；单位不占格（允许同格叠站，渲染层给偏移）。 */
export function getBlockedHexes(state) {
  const s = new Set();
  for (const b of state.buildings) s.add(key(b.c, b.r));
  for (const [id, d] of Object.entries(state.districts)) {
    if (d && d.owner !== null) {
      const pos = id === 'homelamp' ? MAP.home : MAP.districts[id];
      if (pos) s.add(key(pos.c, pos.r));
    }
  }
  return s;
}

export function blockedFn(set) {
  return (c, r) => set.has(key(c, r));
}

/** 在 center 周围找 count 个可站立的空格（不占建筑/据点/已有单位）。 */
export function findFreeHexes(state, center, count, { maxRadius = 4, avoid = new Set(), allowOnBlocked = false } = {}) {
  const blocked = getBlockedHexes(state);
  const taken = new Set(avoid);
  for (const u of state.units) taken.add(key(u.c, u.r));
  const out = [];
  for (let radius = 0; radius <= maxRadius && out.length < count; radius++) {
    const ring = hexesInRange(center, radius).filter((h) => hexDistance(h, center) === radius);
    ring.sort((a, b) => (a.r - b.r) || (a.c - b.c));
    for (const h of ring) {
      if (out.length >= count) break;
      if (!inBounds(h.c, h.r, MAP.cols, MAP.rows)) continue;
      if (!isPassable(MAP, h.c, h.r)) continue;
      const k = key(h.c, h.r);
      if (taken.has(k)) continue;
      if (!allowOnBlocked && blocked.has(k)) continue;
      taken.add(k);
      out.push({ c: h.c, r: h.r });
    }
  }
  return out;
}

export function unitWorldPos(unit) { return { x: unit.px, z: unit.pz }; }

export function ensureUnitPosition(unit) {
  if (typeof unit.px !== 'number' || typeof unit.pz !== 'number') {
    const w = hexToWorld(unit.c, unit.r);
    unit.px = w.x; unit.pz = w.z;
  }
  return unit;
}

export function entityPos(state, kind, id) {
  if (kind === 'unit') {
    const u = state.units.find((u) => u.id === id);
    return u ? { c: u.c, r: u.r, x: u.px, z: u.pz, alive: u.hp > 0 } : null;
  }
  if (kind === 'building') {
    const b = state.buildings.find((b) => b.id === id);
    if (!b || b.hp <= 0) return null;
    const w = hexToWorld(b.c, b.r);
    return { c: b.c, r: b.r, x: w.x, z: w.z, alive: true };
  }
  if (kind === 'district') {
    if (id === 'homelamp') {
      const d = state.districts.homelamp;
      if (!d || d.hp <= 0) return null;
      const w = hexToWorld(MAP.home.c, MAP.home.r);
      return { c: MAP.home.c, r: MAP.home.r, x: w.x, z: w.z, alive: true };
    }
    const def = MAP.districts[id];
    const d = state.districts[id];
    if (!def || !d || d.hp <= 0) return null;
    const w = hexToWorld(def.c, def.r);
    return { c: def.c, r: def.r, x: w.x, z: w.z, alive: true };
  }
  return null;
}

export function mapDistrictToHex(id) {
  return id === 'homelamp' ? { c: MAP.home.c, r: MAP.home.r } : MAP.districts[id] || null;
}

export function districtIdAt(state, c, r) {
  if (MAP.home.c === c && MAP.home.r === r) return 'homelamp';
  for (const [id, pos] of Object.entries(MAP.districts)) if (pos.c === c && pos.r === r) return id;
  return null;
}

export function buildingAt(state, c, r) {
  return state.buildings.find((b) => b.c === c && b.r === r) || null;
}

export function unitsAt(state, c, r) {
  return state.units.filter((u) => u.c === c && u.r === r && u.hp > 0);
}

export function countBuilt(state, type) {
  return state.buildings.filter((b) => b.type === type && b.complete && b.hp > 0).length;
}

export function ownedDistricts(state) {
  return Object.entries(state.districts).filter(([, d]) => d.owner === 'player').map(([id]) => id);
}

export const B = BALANCE;
