// 战术层：建造、训练、寻路移动、自动交战、守军/黑潮/翻脸施压、街区攻占。
// 只操作 state；渲染层读取 state，不在这里碰 DOM/Three。

import {
  BALANCE, BUILDINGS, UNITS, GUARD_SETS, ROGUE_WAVES, HOSTILE_RAIDS,
  WATCH_META,
} from '../content/defs.js';
import { MAP, nodeAt } from '../content/map.js';
import { FACTIONS, FACTION_ORDER } from '../content/factions.js';
import { DISTRICTS, CONTESTED_DISTRICTS } from '../content/districts.js';
import {
  hexDistance, findPath, findPathToRange, hexNeighbors, inBounds, isPassable, hexesInRange,
} from './hex.js';
import { hexToWorld, worldToHex } from './board.js';
import {
  getMods, getDerived, getBuildingCost, getUnitCost, getUnitAtk,
  getDefenseFor, getUnitMaxHp, getBuildingMaxHp, canAfford, payCost, hasTech,
} from './economy.js';
import {
  clamp, addFx, applyEffects, pushNews, nextId, round1, round2,
  getBlockedHexes, blockedFn, findFreeHexes, buildingAt, districtIdAt, mapDistrictToHex,
  entityPos,
} from './shared.js';
import { makeUnit, makeBuilding } from './state.js';

const SQRT3 = Math.sqrt(3);

// ── 查询 ────────────────────────────────────────────────────────────────

export function getPlayerUnits(state) {
  return state.units.filter((u) => u.owner === 'player' && u.hp > 0);
}

export function findUnit(state, id) { return state.units.find((u) => u.id === id && u.hp > 0) || null; }

function targetAlive(state, target) {
  if (!target) return false;
  if (target.kind === 'unit') return !!findUnit(state, target.id);
  if (target.kind === 'building') {
    const b = state.buildings.find((b) => b.id === target.id);
    return !!b && b.hp > 0;
  }
  if (target.kind === 'district') {
    const d = state.districts[target.id];
    return !!d && d.hp > 0;
  }
  return false;
}

function targetHex(state, target) {
  if (!target) return null;
  if (target.kind === 'unit') {
    const u = findUnit(state, target.id);
    return u ? { c: u.c, r: u.r } : null;
  }
  if (target.kind === 'building') {
    const b = state.buildings.find((b) => b.id === target.id);
    return b ? { c: b.c, r: b.r } : null;
  }
  if (target.kind === 'district') return mapDistrictToHex(target.id);
  return null;
}

export function describeTarget(state, target) {
  if (!target) return '';
  if (target.kind === 'unit') {
    const u = findUnit(state, target.id);
    return u ? `${UNITS[u.type].name}` : '单位';
  }
  if (target.kind === 'building') {
    const b = state.buildings.find((b) => b.id === target.id);
    return b ? BUILDINGS[b.type].name : '建筑';
  }
  if (target.kind === 'district') return DISTRICTS[target.id]?.name || '街区';
  return '';
}

export function findNearestPlayerUnit(state, fromHex, radius) {
  let best = null; let bd = Infinity;
  for (const u of state.units) {
    if (u.hp <= 0 || u.owner !== 'player') continue;
    const d = hexDistance(fromHex, { c: u.c, r: u.r });
    if (d <= radius && d < bd) { bd = d; best = u; }
  }
  return best;
}

/** 给突袭单位挑一个玩家目标：近处单位优先，否则打建筑/归灯站。 */
function pickRaidTarget(state, unit) {
  const from = { c: unit.c, r: unit.r };
  const near = findNearestPlayerUnit(state, from, 4);
  if (near) return { kind: 'unit', id: near.id };
  let best = null; let bd = Infinity;
  for (const b of state.buildings) {
    if (b.owner !== 'player' || b.hp <= 0) continue;
    const d = hexDistance(from, { c: b.c, r: b.r });
    if (d < bd) { bd = d; best = { kind: 'building', id: b.id }; }
  }
  const home = state.districts.homelamp;
  if (home && home.hp > 0) {
    const hx = mapDistrictToHex('homelamp');
    const d = hexDistance(from, hx);
    if (d < bd) { bd = d; best = { kind: 'district', id: 'homelamp' }; }
  }
  return best;
}

// ── 建造 ────────────────────────────────────────────────────────────────

/** 校验能否在 (c,r) 落一座建筑。返回 { ok, reason?, cost, def? }。 */
export function canPlaceBuilding(state, type, c, r) {
  const def = BUILDINGS[type];
  if (!def || !def.buildable) return { ok: false, reason: '这不是可建造的建筑。' };
  const cost = getBuildingCost(state, type);
  if (!inBounds(c, r, MAP.cols, MAP.rows)) return { ok: false, reason: '地图之外。', cost };
  if (!isPassable(MAP, c, r)) return { ok: false, reason: '这里是冰脊或甲烷湖，落不了地基。', cost };
  const blocked = getBlockedHexes(state);
  if (blocked.has(`${c},${r}`)) return { ok: false, reason: '这一格已经有建筑或据点。', cost };
  if (state.units.some((u) => u.hp > 0 && u.c === c && u.r === r)) return { ok: false, reason: '有单位挡在工地上。', cost };
  const node = nodeAt(c, r);
  if (def.node) {
    if (!node || node.kind !== def.node) {
      return { ok: false, reason: `${def.name}只能建在${def.node === 'ice' ? '冰晶' : def.node === 'ore' ? '堇晶' : '氦三'}节点上。`, cost };
    }
  } else if (node) {
    return { ok: false, reason: '资源节点只能落对应的采集井。', cost };
  }
  if (!def.node) {
    // 常规建筑要挨着自己的灯：离任一己方建筑/己方据点 ≤ buildRadius。
    const anchors = state.buildings.filter((b) => b.owner === 'player' && b.hp > 0).map((b) => ({ c: b.c, r: b.r }));
    for (const [id, d] of Object.entries(state.districts)) {
      if (d.owner === 'player' && d.hp > 0) anchors.push(mapDistrictToHex(id));
    }
    const near = anchors.some((a) => hexDistance(a, { c, r }) <= BALANCE.buildRadius);
    if (!near) return { ok: false, reason: `离你的灯太远了（要 ≤${BALANCE.buildRadius} 格）；先把据点或前哨往前推。`, cost };
  }
  if (!canAfford(state, cost)) {
    const short = Object.entries(cost).filter(([k, v]) => (state.resources[k] || 0) < v).map(([k, v]) => `${k === 'ice' ? '冰晶' : k === 'ore' ? '堇晶' : k === 'he3' ? '氦三' : k === 'lumen' ? '灯币' : '算力'}差 ${Math.ceil(v - (state.resources[k] || 0))}`);
    return { ok: false, reason: `资源不足：${short.join('、')}。`, cost };
  }
  return { ok: true, cost, def };
}

export function placeBuilding(state, type, c, r) {
  const check = canPlaceBuilding(state, type, c, r);
  if (!check.ok) return { ok: false, message: check.reason };
  payCost(state, check.cost);
  const b = makeBuilding(state, type, c, r, { complete: false });
  b.progress = 0;
  state.buildings.push(b);
  addFx(state, { type: 'spark', from: { ...hexToWorld(c, r) }, to: { ...hexToWorld(c, r) }, ttl: 0.35, color: '#7bf5df' });
  return { ok: true, message: `已动工：${BUILDINGS[type].name}。`, building: b };
}

export function demolishBuilding(state, id) {
  const b = state.buildings.find((b) => b.id === id);
  if (!b) return { ok: false, message: '没有这座建筑。' };
  if (b.owner !== 'player') return { ok: false, message: '只能拆自己的建筑。' };
  if (!b.complete) {
    state.buildings = state.buildings.filter((x) => x.id !== id);
    return { ok: true, message: `已取消未完成的${BUILDINGS[b.type].name}（材料不退）。` };
  }
  const def = BUILDINGS[b.type];
  for (const [k, v] of Object.entries(getBuildingCost(state, b.type))) {
    state.resources[k] = round2((state.resources[k] || 0) + Math.floor(v * 0.4));
  }
  state.buildings = state.buildings.filter((x) => x.id !== id);
  pushNews(state, 'wire', `〔拆除〕${def.name}已拆解，回收了四成材料。`);
  return { ok: true, message: `已拆除${def.name}，回收四成材料。` };
}

// ── 单位训练 ────────────────────────────────────────────────────────────

export function canTrainUnit(state, type) {
  const def = UNITS[type];
  if (!def) return { ok: false, reason: '没有这种单位。' };
  if (def.reqTech && !hasTech(state, def.reqTech)) return { ok: false, reason: `需要先研发「${def.reqTech === 'exoframe' ? '外骨骼框架' : '信号战'}」。` };
  if (def.source === 'garrison' && !state.buildings.some((b) => b.type === 'garrison' && b.complete && b.hp > 0)) {
    return { ok: false, reason: '先建一座守备坞。' };
  }
  const cost = getUnitCost(state, type);
  if (!canAfford(state, cost)) return { ok: false, reason: '资源不足。', cost };
  if (state.production.length >= 8) return { ok: false, reason: '训练队列已满（8）。', cost };
  return { ok: true, cost };
}

export function trainUnit(state, type) {
  const check = canTrainUnit(state, type);
  if (!check.ok) return { ok: false, message: check.reason };
  payCost(state, check.cost);
  const def = UNITS[type];
  const mods = getMods(state);
  const time = Math.max(2, round1(def.trainTime * mods.unitTime));
  state.production.push({ id: nextId(state, 'q'), type, remaining: time, total: time });
  return { ok: true, message: `已加入训练队列：${def.name}（${time} 秒）。` };
}

export function cancelTraining(state, id) {
  const idx = state.production.findIndex((q) => q.id === id);
  if (idx < 0) return { ok: false, message: '队列里没有这一项。' };
  const q = state.production[idx];
  const cost = getUnitCost(state, q.type);
  for (const [k, v] of Object.entries(cost)) state.resources[k] = round2((state.resources[k] || 0) + Math.floor(v * 0.5));
  state.production.splice(idx, 1);
  return { ok: true, message: `已取消 ${UNITS[q.type].name}，返还一半资源。` };
}

// ── 命令：移动 / 攻击 / 停止 ─────────────────────────────────────────────

function cleanPathForUnit(state, unit, goal, range = 0) {
  const blockedSet = getBlockedHexes(state);
  const blocked = (c, r) => blockedSet.has(`${c},${r}`);
  const start = { c: unit.c, r: unit.r };
  if (range > 0) {
    return findPathToRange(MAP, start, goal, range, blocked);
  }
  if (hexDistance(start, goal) === 0) return [];
  // 目标格不可站立时，找周围最近的可站立格。
  if (blockedSet.has(`${goal.c},${goal.r}`) || !isPassable(MAP, goal.c, goal.r)) {
    const candidates = hexesInRange(goal, 3)
      .filter((h) => inBounds(h.c, h.r, MAP.cols, MAP.rows) && isPassable(MAP, h.c, h.r) && !blockedSet.has(`${h.c},${h.r}`))
      .sort((a, b) => (hexDistance(a, start) - hexDistance(b, start)) || (a.r - b.r) || (a.c - b.c));
    for (const c of candidates) {
      const p = findPath(MAP, start, c, blocked);
      if (p) return p;
    }
    return null;
  }
  return findPath(MAP, start, goal, blocked);
}

export function orderMove(state, unitIds, hex) {
  const ids = unitIds.filter((id) => {
    const u = findUnit(state, id);
    return u && u.owner === 'player';
  });
  if (!ids.length) return { ok: false, message: '没有可指挥的己方单位。' };
  let moved = 0;
  for (const id of ids) {
    const u = findUnit(state, id);
    if (!u) continue;
    const path = cleanPathForUnit(state, u, { c: hex.c, r: hex.r }, 0);
    if (!path) continue;
    u.order = path.length ? 'move' : 'idle';
    u.target = null;
    u.auto = false;
    u.autoFrom = null;
    u.path = path;
    u.pathIndex = 0;
    u.repathAt = 0;
    moved += 1;
  }
  if (!moved) return { ok: false, message: '过不去：冰脊、甲烷湖或建筑把路堵死了。' };
  return { ok: true, message: `移动 ${moved} 个单位。` };
}

export function orderAttack(state, unitIds, target) {
  if (!targetAlive(state, target)) return { ok: false, message: '目标已经不在了。' };
  const ids = unitIds.filter((id) => {
    const u = findUnit(state, id);
    return u && u.owner === 'player' && UNITS[u.type].dmg > 0;
  });
  if (!ids.length) return { ok: false, message: '选中的单位不能作战（工蜂不参战）。' };
  const th = targetHex(state, target);
  if (!th) return { ok: false, message: '找不到目标。' };
  let count = 0;
  for (const id of ids) {
    const u = findUnit(state, id);
    if (!u) continue;
    const def = UNITS[u.type];
    const path = cleanPathForUnit(state, u, th, def.range);
    u.order = 'attack';
    u.target = { ...target };
    u.auto = false;
    u.autoFrom = null;
    u.path = path || [];
    u.pathIndex = 0;
    u.repathAt = state.elapsed + 0.7;
    count += 1;
  }
  if (!count) return { ok: false, message: '没有能执行攻击的单位。' };
  return { ok: true, message: `攻击 ${describeTarget(state, target)}（${count} 个单位）。` };
}

export function orderStop(state, unitIds) {
  let n = 0;
  for (const id of unitIds) {
    const u = findUnit(state, id);
    if (!u || u.owner !== 'player') continue;
    u.order = 'idle'; u.target = null; u.path = []; u.pathIndex = 0; u.auto = false; u.autoFrom = null;
    n += 1;
  }
  return { ok: n > 0, message: n ? `已让 ${n} 个单位原地待命。` : '没有可指挥的单位。' };
}

// ── 核心循环：施工 / 训练 / 单位 / 防御 ──────────────────────────────────

function tickConstruction(state, dt) {
  const mods = getMods(state);
  for (const b of state.buildings) {
    if (b.complete || b.hp <= 0) continue;
    const def = BUILDINGS[b.type];
    let assist = 0;
    for (const u of state.units) {
      if (u.owner !== 'player' || u.type !== 'worker' || u.hp <= 0) continue;
      if (hexDistance({ c: u.c, r: u.r }, { c: b.c, r: b.r }) <= BALANCE.buildAssistRange) assist += 0.45;
    }
    assist = Math.min(1.0, assist);
    const duration = Math.max(1, def.buildTime / mods.buildSpeed);
    b.progress = clamp((b.progress || 0) + (dt * (1 + assist)) / duration, 0, 1);
    if (b.progress >= 1 - 1e-9) {
      b.progress = 1;
      b.complete = true;
      b.hp = b.maxHp;
      state.stats.built += 1;
      pushNews(state, 'wire', `〔夜港工地〕${def.name}落成。`, { kind: 'build' });
    }
  }
}

function tickWorkerRepair(state, dt) {
  if (!state.units.length) return;
  const playerBuildings = state.buildings.filter((b) => b.owner === 'player' && b.hp < b.maxHp && b.hp > 0);
  for (const u of state.units) {
    if (u.owner !== 'player' || u.type !== 'worker' || u.hp <= 0) continue;
    // 找 2 格内最需要修的己方建筑/据点
    let target = null; let best = 0;
    for (const b of playerBuildings) {
      if (hexDistance({ c: u.c, r: u.r }, { c: b.c, r: b.r }) > BALANCE.repairRange) continue;
      const ratio = b.hp / b.maxHp;
      if (ratio < 1 && (target === null || ratio < best)) { target = b; best = ratio; }
    }
    for (const [id, d] of Object.entries(state.districts)) {
      if (d.owner !== 'player' || d.hp <= 0 || d.hp >= d.maxHp) continue;
      const h = mapDistrictToHex(id);
      if (hexDistance({ c: u.c, r: u.r }, h) > BALANCE.repairRange) continue;
      const ratio = d.hp / d.maxHp;
      if (ratio < 1 && (target === null || ratio < best)) { target = { districtId: id, kind: 'district' }; best = ratio; }
    }
    if (!target) continue;
    const amount = 4.5 * dt;
    if (target.kind === 'district') {
      const d = state.districts[target.districtId];
      d.hp = Math.min(d.maxHp, d.hp + amount);
    } else {
      target.hp = Math.min(target.maxHp, target.hp + amount);
    }
  }
}

function tickProduction(state, dt) {
  if (!state.production.length) return;
  const q = state.production[0];
  q.remaining = Math.max(0, q.remaining - dt);
  if (q.remaining > 1e-9) return;
  const def = UNITS[q.type];
  let center = null;
  if (q.type !== 'worker') {
    const g = state.buildings.find((b) => b.type === 'garrison' && b.complete && b.hp > 0);
    if (g) center = { c: g.c, r: g.r };
  }
  if (!center) center = mapDistrictToHex('homelamp');
  let spots = findFreeHexes(state, center, 1, { maxRadius: 4 });
  if (!spots.length && q.type !== 'worker') {
    // 守备坞被围满时，退回归灯站门口
    spots = findFreeHexes(state, mapDistrictToHex('homelamp'), 1, { maxRadius: 4 });
  }
  if (!spots.length) { q.remaining = 0.2; return; }
  const h = spots[0];
  const unit = makeUnit(state, q.type, 'player', h.c, h.r);
  state.units.push(unit);
  state.production.shift();
  state.stats.unitsTrained = (state.stats.unitsTrained || 0) + 1;
  addFx(state, { type: 'spark', from: { ...hexToWorld(h.c, h.r) }, to: { ...hexToWorld(h.c, h.r) }, ttl: 0.4, color: '#7bf5df' });
  // 新单位自动被选中由 UI 决定；这里只给条短讯。
  pushNews(state, 'wire', `〔守备坞〕${def.name}编成，已在归灯站附近就位。`, { kind: 'unit' });
}

function advanceMove(state, unit, dt) {
  const def = UNITS[unit.type];
  if (!unit.path || unit.pathIndex >= unit.path.length) return false;
  let remain = def.speed * SQRT3 * dt;
  while (remain > 1e-7 && unit.pathIndex < unit.path.length) {
    const h = unit.path[unit.pathIndex];
    const w = hexToWorld(h.c, h.r);
    const dx = w.x - unit.px; const dz = w.z - unit.pz;
    const d = Math.hypot(dx, dz);
    if (d <= remain + 1e-7) {
      unit.px = round2(w.x); unit.pz = round2(w.z);
      unit.c = h.c; unit.r = h.r;
      unit.pathIndex += 1; remain -= d;
    } else {
      unit.px = round2(unit.px + (dx / d) * remain);
      unit.pz = round2(unit.pz + (dz / d) * remain);
      remain = 0;
    }
  }
  // 逻辑格随实际位置走：跨过半格边界后 c/r 立刻更新（而不是等到抵达格心），
  // 这样「在射程边缘清空 path」时点选/索敌/渲染仍然对得上。
  if (Number.isFinite(unit.px) && Number.isFinite(unit.pz)) {
    const at = worldToHex(unit.px, unit.pz);
    if (at) { unit.c = at.c; unit.r = at.r; }
  }
  if (unit.pathIndex >= unit.path.length) {
    unit.path = []; unit.pathIndex = 0;
    return true; // arrived
  }
  return false;
}

function hitUnit(state, target, dmg, fromPos, color = '#ff8c9c') {
  if (!target || target.hp <= 0) return;
  target.hp = Math.max(0, round2(target.hp - dmg));
  const tp = { x: target.px, z: target.pz };
  addFx(state, { type: 'hit', from: fromPos, to: tp, ttl: 0.24, color });
  if (target.hp <= 0) killUnit(state, target);
}

function killUnit(state, unit) {
  if (unit._dead) return;
  unit._dead = true;
  unit.hp = 0;
  unit.order = 'idle'; unit.target = null; unit.path = []; unit.pathIndex = 0;
  addFx(state, { type: 'boom', from: { x: unit.px, z: unit.pz }, to: { x: unit.px, z: unit.pz }, ttl: 0.7, color: unit.owner === 'player' ? '#7bf5df' : '#ff8f76' });
  if (unit.owner === 'player') {
    state.stats.losses += 1;
    state.stats.unitsLost += 1;
    pushNews(state, 'street', `〔战损〕一名${UNITS[unit.type].name}在夜港的街面上失去了信号。`, { tone: 'bad' });
  } else {
    state.stats.kills += 1;
    if (unit.owner === 'rogue') {
      state.stats.rogueKilled += 1;
      state.resources.lumen = round2(state.resources.lumen + BALANCE.rogueKillBounty);
    } else if (unit.raid) {
      state.resources.lumen = round2(state.resources.lumen + BALANCE.raidKillBounty);
    }
    if (unit.guardOf) {
      const d = state.districts[unit.guardOf];
      if (d) d.alarm = Math.max(d.alarm || 0, 8);
    }
  }
}

function destroyBuilding(state, b) {
  if (!b || b.hp > 0) return;
  const def = BUILDINGS[b.type];
  state.buildings = state.buildings.filter((x) => x.id !== b.id);
  const w = hexToWorld(b.c, b.r);
  addFx(state, { type: 'boom', from: { x: w.x, z: w.z }, to: { x: w.x, z: w.z }, ttl: 0.85, color: '#ffd37c' });
  if (b.owner === 'player') {
    state.stats.buildingsLost += 1;
    pushNews(state, 'street', `〔失火〕${def.name}被击毁。夜港少了一盏灯。`, { tone: 'bad' });
  }
}

function hitBuilding(state, b, dmg, fromPos, color) {
  if (!b || b.hp <= 0) return;
  b.hp = Math.max(0, round2(b.hp - dmg));
  const w = hexToWorld(b.c, b.r);
  addFx(state, { type: 'hit', from: fromPos, to: { x: w.x, z: w.z }, ttl: 0.24, color });
  if (b.hp <= 0) destroyBuilding(state, b);
}

function captureDistrict(state, id) {
  const d = state.districts[id];
  if (!d || id === 'homelamp' || d.owner === 'player') return;
  const prev = d.owner;
  d.owner = 'player';
  d.hp = Math.round(d.maxHp * 0.45);
  d.cooldown = 0;
  d.alarm = 0;
  state.stats.districtsCaptured += 1;
  state.flags[`captured_${id}`] = true;
  // 夺点的同一瞬间，停止所有仍把它当攻击目标的己方单位：否则它们会在归属已变后继续开火，
  // 把刚接管的街区打到 0 血（空壳）。接管后的街区不再易手；只有归灯站会被摧毁。
  for (const u of state.units) {
    if (u.owner === 'player' && u.target && u.target.kind === 'district' && u.target.id === id) {
      u.target = null; u.order = 'idle'; u.path = []; u.pathIndex = 0; u.auto = false;
    }
  }
  if (prev && FACTION_ORDER.includes(prev)) {
    state.trust[prev] = clamp(state.trust[prev] - 25, 0, 100);
    // 残部改为突袭队；其余街区守军不动
    for (const u of state.units) {
      if (u.owner === prev && u.guardOf === id && u.hp > 0) {
        u.guardOf = null; u.raid = true; u.home = null; u.order = 'idle'; u.target = null; u.path = []; u.pathIndex = 0;
      }
    }
  }
  const def = DISTRICTS[id];
  const f = FACTIONS[prev];
  pushNews(state, 'wire', `〔街区易手〕归灯席的灯号升上了${def.name}。${f?.name || '旧主'}的${f?.leader || '人'}没有来道贺，只把原先的账本合上了。`, { tone: 'major', kind: 'capture' });
  addFx(state, { type: 'boom', from: hexToWorld(MAP.districts[id].c, MAP.districts[id].r), to: hexToWorld(MAP.districts[id].c, MAP.districts[id].r), ttl: 1.0, color: '#7bf5df' });
}

function hitDistrict(state, id, dmg, fromPos, color) {
  const d = state.districts[id];
  if (!d || d.hp <= 0) return;
  // 已接管的街区是归灯席的灯火：不再被扣血，也不会易手（归灯站走另外的失败分支）。
  if (d.owner === 'player' && id !== 'homelamp') return;
  d.hp = Math.max(0, round2(d.hp - dmg));
  d.alarm = Math.max(d.alarm || 0, 12);
  const h = mapDistrictToHex(id);
  const w = hexToWorld(h.c, h.r);
  addFx(state, { type: 'hit', from: fromPos, to: { x: w.x, z: w.z }, ttl: 0.26, color });
  if (d.hp <= 0) {
    if (id === 'homelamp') {
      d.hp = 0;
      pushNews(state, 'street', `〔断灯〕归灯枢核的灯丝断了。灰湾盆地的所有灯牌同时暗了下去。`, { tone: 'fatal', kind: 'collapse' });
      addFx(state, { type: 'boom', from: { x: w.x, z: w.z }, to: { x: w.x, z: w.z }, ttl: 1.2, color: '#ffb28a' });
    } else if (d.owner !== 'player') {
      captureDistrict(state, id);
    }
  }
}

function doUnitAttack(state, unit, target) {
  const def = UNITS[unit.type];
  const dmg = getUnitAtk(state, unit);
  const th = targetHex(state, target);
  if (!th) return;
  const from = { x: unit.px, z: unit.pz };
  if (target.kind === 'unit') {
    const t = findUnit(state, target.id);
    if (t) hitUnit(state, t, dmg, from, unit.owner === 'player' ? '#7bf5df' : '#ff8f76');
  } else if (target.kind === 'building') {
    const b = state.buildings.find((b) => b.id === target.id);
    if (b) hitBuilding(state, b, dmg * (unit.type === 'ghost' ? def.vsBuilding || 1 : 1), from, unit.owner === 'player' ? '#7bf5df' : '#ff8f76');
  } else if (target.kind === 'district') {
    hitDistrict(state, target.id, dmg * (unit.type === 'ghost' ? def.vsBuilding || 1 : 1), from, unit.owner === 'player' ? '#7bf5df' : '#ff8f76');
  }
  addFx(state, { type: 'shot', from, to: { x: hexToWorld(th.c, th.r).x, z: hexToWorld(th.c, th.r).z }, ttl: 0.18, color: unit.owner === 'player' ? '#9ffcf0' : '#ffab91' });
  unit.attackFlash = 0.16;
  unit.cooldown = def.cooldown;
}

function tryStartAttack(state, unit, target, isAuto = true, autoFrom = null) {
  const th = targetHex(state, target);
  if (!th) return false;
  const def = UNITS[unit.type];
  unit.order = 'attack';
  unit.target = target;
  unit.auto = isAuto;
  unit.autoFrom = autoFrom || { c: unit.c, r: unit.r };
  const path = cleanPathForUnit(state, unit, th, def.range);
  unit.path = path || [];
  unit.pathIndex = 0;
  unit.repathAt = state.elapsed + 0.7;
  return !!path || hexDistance({ c: unit.c, r: unit.r }, th) <= def.range;
}

function decrementAlarms(state, dt) {
  for (const d of Object.values(state.districts)) {
    if (d.alarm > 0) d.alarm = Math.max(0, d.alarm - dt);
  }
}

function tickUnits(state, dt) {
  const units = state.units;
  for (const u of units) {
    if (u.hp <= 0) continue;
    const def = UNITS[u.type];
    // 位置（px/pz）是点选、框选与渲染的唯一事实来源；逻辑格 c/r 必须与它一致。
    // 单位可能在「走到目标格心」之前就因进入射程而清空 path（autonomous engage），
    // 所以每 tick 先按当前位置回填 c/r，避免出现渲染在 A 格、逻辑还在 B 格的错位。
    if (Number.isFinite(u.px) && Number.isFinite(u.pz)) {
      const at = worldToHex(u.px, u.pz);
      if (at && (at.c !== u.c || at.r !== u.r)) { u.c = at.c; u.r = at.r; }
    }
    u.cooldown = Math.max(0, (u.cooldown || 0) - dt);
    u.attackFlash = Math.max(0, (u.attackFlash || 0) - dt);
    if (u.type === 'worker') {
      if (u.order === 'move') { if (advanceMove(state, u, dt)) u.order = 'idle'; }
      continue;
    }
    // 目标失效
    if (u.target && !targetAlive(state, u.target)) {
      u.target = null; u.order = 'idle'; u.path = []; u.pathIndex = 0; u.auto = false;
    }
    // 入战/索敌
    if (u.owner !== 'player') {
      if (!u.target) {
        if (u.raid || u.owner === 'rogue') {
          const t = pickRaidTarget(state, u);
          if (t) tryStartAttack(state, u, t, true, { c: u.c, r: u.r });
        } else if (u.guardOf) {
          const d = state.districts[u.guardOf];
          const alarm = d?.alarm || 0;
          // 平时守军只反制贴脸的敌人（2 格）；据点被打响警报后才大范围驰援。
          const radius = alarm > 0 ? 9 : 2;
          const near = findNearestPlayerUnit(state, { c: u.c, r: u.r }, radius);
          if (near) tryStartAttack(state, u, { kind: 'unit', id: near.id }, true, u.home || { c: u.c, r: u.r });
        }
      } else if (u.guardOf && u.home && !u.raid) {
        // 守军不追出防区太远
        if (hexDistance({ c: u.c, r: u.r }, u.home) > 5.5) {
          u.target = null; u.order = 'idle'; u.path = []; u.pathIndex = 0; u.auto = false;
        }
      }
    } else if (!u.target && u.order === 'idle') {
      // 玩家单位闲置时只在警戒圈内自动接敌。
      const aggro = def.aggro || 0;
      if (aggro > 0) {
        let best = null; let bd = Infinity;
        for (const e of units) {
          if (e.hp <= 0 || e.owner === 'player') continue;
          const d = hexDistance({ c: u.c, r: u.r }, { c: e.c, r: e.r });
          if (d <= aggro && d < bd) { bd = d; best = e; }
        }
        if (best) tryStartAttack(state, u, { kind: 'unit', id: best.id }, true, { c: u.c, r: u.r });
      }
    }
    // 自动接敌不追太远
    if (u.auto && u.autoFrom && u.target) {
      if (hexDistance({ c: u.c, r: u.r }, u.autoFrom) > 6.5) {
        u.target = null; u.order = 'idle'; u.path = []; u.pathIndex = 0; u.auto = false;
      }
    }
    if (u.order === 'attack' && u.target) {
      const th = targetHex(state, u.target);
      if (!th) { u.target = null; u.order = 'idle'; continue; }
      const dist = hexDistance({ c: u.c, r: u.r }, th);
      if (dist <= def.range) {
        u.path = []; u.pathIndex = 0;
        if (u.cooldown <= 0) doUnitAttack(state, u, u.target);
      } else {
        const needRepath = !u.path.length || u.pathIndex >= u.path.length || state.elapsed >= (u.repathAt || 0);
        if (needRepath) {
          const path = cleanPathForUnit(state, u, th, def.range);
          u.path = path || [];
          u.pathIndex = 0;
          u.repathAt = state.elapsed + 0.75;
          if (!path) { u.target = null; u.order = 'idle'; u.auto = false; continue; }
        }
        advanceMove(state, u, dt);
      }
    } else if (u.order === 'move') {
      const arrived = advanceMove(state, u, dt);
      if (arrived) u.order = 'idle';
    }
  }
  // 清死单位
  if (units.some((u) => u.hp <= 0)) {
    state.units = units.filter((u) => u.hp > 0);
  } else {
    state.units = units;
  }
}

function tickDefenses(state, dt) {
  const unitFrom = (h) => { const w = hexToWorld(h.c, h.r); return { x: w.x, z: w.z }; };
  // 据点（含归灯站与已接管街区）
  for (const [id, d] of Object.entries(state.districts)) {
    if (!d || d.hp <= 0) continue;
    d.cooldown = Math.max(0, (d.cooldown || 0) - dt);
    if (d.cooldown > 0) continue;
    const h = mapDistrictToHex(id);
    const st = getDefenseFor(state, id === 'homelamp' ? 'homelamp' : 'stronghold', id);
    if (!st) continue;
    let best = null; let bd = Infinity;
    for (const u of state.units) {
      if (u.hp <= 0) continue;
      if (d.owner === 'player' ? u.owner === 'player' : u.owner !== 'player') continue;
      const dist = hexDistance(h, { c: u.c, r: u.r });
      if (dist <= st.range && dist < bd) { bd = dist; best = u; }
    }
    if (best) {
      hitUnit(state, best, st.dmg, unitFrom(h), d.owner === 'player' ? '#9ffcf0' : '#ffab91');
      addFx(state, { type: 'shot', from: unitFrom(h), to: { x: best.px, z: best.pz }, ttl: 0.18, color: d.owner === 'player' ? '#9ffcf0' : '#ffab91' });
      d.cooldown = st.cooldown;
    }
  }
  // 哨戒塔
  for (const b of state.buildings) {
    if (b.type !== 'turret' || !b.complete || b.hp <= 0 || b.owner !== 'player') continue;
    b.cooldown = Math.max(0, (b.cooldown || 0) - dt);
    if (b.cooldown > 0) continue;
    const st = getDefenseFor(state, 'turret', b.id);
    if (!st) continue;
    let best = null; let bd = Infinity;
    for (const u of state.units) {
      if (u.hp <= 0 || u.owner === 'player') continue;
      const dist = hexDistance({ c: b.c, r: b.r }, { c: u.c, r: u.r });
      if (dist <= st.range && dist < bd) { bd = dist; best = u; }
    }
    if (best) {
      hitUnit(state, best, st.dmg, unitFrom({ c: b.c, r: b.r }), '#9ffcf0');
      addFx(state, { type: 'shot', from: unitFrom({ c: b.c, r: b.r }), to: { x: best.px, z: best.pz }, ttl: 0.18, color: '#9ffcf0' });
      b.cooldown = st.cooldown;
    }
  }
}

function tickFx(state, dt) {
  if (!state.fx || !state.fx.length) return;
  for (const f of state.fx) f.ttl -= dt;
  state.fx = state.fx.filter((f) => f.ttl > 0);
  if (state.fx.length > 80) state.fx.splice(0, state.fx.length - 80);
}

export function tickCombat(state, dt) {
  tickConstruction(state, dt);
  tickProduction(state, dt);
  tickWorkerRepair(state, dt);
  decrementAlarms(state, dt);
  tickUnits(state, dt);
  tickDefenses(state, dt);
  tickFx(state, dt);
}

// ── 敌方增援 / 黑潮 / 翻脸 ───────────────────────────────────────────────

export function spawnRogueWave(state, watch) {
  const types = ROGUE_WAVES[watch];
  if (!types) return [];
  const edge = MAP.edges[(watch + 1) % MAP.edges.length] || MAP.edges[0];
  const spots = findFreeHexes(state, edge, types.length, { maxRadius: 2 });
  const out = [];
  types.forEach((type, i) => {
    const h = spots[i] || spots[0];
    if (!h) return;
    const u = makeUnit(state, type, 'rogue', h.c, h.r, { order: 'raid', raid: true });
    u.raid = true; u.guardOf = null; u.home = null;
    state.units.push(u);
    out.push(u);
  });
  state.raids.rogueWaves.push(watch);
  return out;
}

export function spawnHostileRaid(state, factionId) {
  const types = HOSTILE_RAIDS[factionId];
  if (!types) return [];
  const pos = MAP.districts[FACTIONS[factionId]?.district];
  if (!pos) return [];
  if (state.districts[FACTIONS[factionId].district]?.owner === 'player') return [];
  const spots = findFreeHexes(state, { c: pos.c, r: pos.r }, types.length, { maxRadius: 2 });
  const out = [];
  types.forEach((type, i) => {
    const h = spots[i] || spots[0];
    if (!h) return;
    const u = makeUnit(state, type, factionId, h.c, h.r, { order: 'raid', raid: true });
    u.raid = true; u.guardOf = null; u.home = null;
    state.units.push(u);
    out.push(u);
  });
  state.raids.hostileRaids.push(factionId);
  return out;
}

/** 给调试/测试用：直接读所有可行动玩家单位。 */
export function getSelectionActions(state, unitIds) {
  const units = unitIds.map((id) => findUnit(state, id)).filter(Boolean);
  return {
    count: units.length,
    canAttack: units.some((u) => UNITS[u.type].dmg > 0),
    isWorker: units.every((u) => u.type === 'worker'),
  };
}
