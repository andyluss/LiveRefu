// 金稔纪 · 万穗长明 — 模拟规则常量与小工具
// 纯数据、纯函数；不触碰 DOM / Three / 时间 / 随机数。所有模拟结果可重放。

import {
  BOND_ORDER, FACTION_ORDER, FIELDS, FIELD_BY_ID, CROPS, CROP_ORDER,
  TURN_BY_NO, WEATHER, GAME,
} from '../content/world.js';

export { BOND_ORDER, FACTION_ORDER, FIELD_BY_ID, CROPS, CROP_ORDER, GAME };

export const SAVE_VERSION = 1;
export const SAVE_KEY = 'jinren.save.v1';
export const META_KEY = 'jinren.meta.v1';

export const INITIAL = Object.freeze({
  turn: 1,
  work: GAME.workPerTurn,
  heart: GAME.heartPerTurn,
  inventory: { wheat: 5, sorghum: 0, oil: 0.6, bean: 1.8, flax: 0 },
  cash: GAME.initialCash,
  debt: GAME.initialDebt,
  oldSeed: GAME.initialOldSeed,
  newSeed: 0,
  fertilizer: GAME.initialFertilizer,
  waterShares: GAME.initialWaterShares,
  macro: {
    grainIndex: GAME.initialGrainIndex,
    crisisRisk: GAME.initialCrisisRisk,
    crisis: 0,
    reserve: GAME.initialReserve,
  },
  family: 64,
  reputation: 50,
  village: 55,
  border: { peace: 54, war: false },
  bonds: { ma: 68, jie: 62, jiu: 56, gu: 58, shu: 66, tuan: 74 },
  factions: { council: 52, canal: 50, guild: 48, watch: 52, seed: 52 },
});

export const DEFAULT_FIELD_CARE = 62;
export const FIELD_MUTABLE_KEYS = [
  'id', 'crop', 'progress', 'moisture', 'fertility', 'care', 'stress',
  'ripeTurns', 'seed', 'sownTurn', 'fertilizedTurn', 'tendedTurn',
];

export const OVERRIPE_FACTOR = [1, 0.86, 0.68, 0.45, 0.3];

export const ALLOWED_EFFECT_KEYS = new Set([
  'cash', 'debt', 'family', 'reputation', 'village', 'borderPeace',
  'crisisRisk', 'waterShares', 'fertilizer', 'oldSeed', 'newSeed',
  'reserve', 'grainIndex', 'inventory', 'bonds', 'factions', 'flags',
  'forward', 'autoSell', 'startWarIfPeaceBelow', 'startWar', 'ceasefire',
]);

export function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

export function round1(n) {
  return Math.round((Number(n) + Number.EPSILON) * 10) / 10;
}

export function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

export function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n));
}

export function clampInt(n, min, max) {
  return Math.round(clamp(Number(n) || 0, min, max));
}

export function isNum(n) {
  return typeof n === 'number' && Number.isFinite(n);
}

export function emptyInventory() {
  return Object.fromEntries(CROP_ORDER.map((id) => [id, 0]));
}

export function createInitialFields() {
  return FIELDS.map((def) => ({
    id: def.id,
    crop: null,
    progress: 0,
    moisture: def.moisture,
    fertility: def.fertility,
    care: DEFAULT_FIELD_CARE,
    stress: 0,
    ripeTurns: 0,
    seed: null,
    sownTurn: null,
    fertilizedTurn: null,
    tendedTurn: null,
  }));
}

export function fieldDef(id) {
  return FIELD_BY_ID[id];
}

export function fieldState(state, id) {
  return state.fields.find((f) => f.id === id) || null;
}

export function currentTurnMeta(state) {
  return TURN_BY_NO[state?.turn] || TURN_BY_NO[1];
}

export function currentWeather(state) {
  return WEATHER[currentTurnMeta(state).weather];
}

export function nextTurnMeta(state) {
  return TURN_BY_NO[Math.min(GAME.turns, (state?.turn || 1) + 1)] || null;
}

export function seedLotsForField(fieldId) {
  const def = fieldDef(fieldId);
  return def ? Math.ceil(def.area) : 0;
}

export function cropName(id) {
  return CROPS[id]?.name || id;
}

export function totalSeedArea(state) {
  return round1((state.stats?.oldSeedArea || 0) + (state.stats?.newSeedArea || 0));
}

export function newSeedShare(state) {
  const total = totalSeedArea(state);
  return total > 0 ? (state.stats.newSeedArea || 0) / total : 0;
}

export function isEnded(state) {
  return Boolean(state?.ended);
}

export function isFrostTurn(state) {
  return state?.turn === 11;
}

export function normalizeInventory(inv) {
  const out = {};
  for (const id of CROP_ORDER) out[id] = round1(Math.max(0, Number(inv?.[id]) || 0));
  return out;
}

// 往手记里添一条（作用于 draft；文本是供人读的，不参与结算）。
export function logHistory(state, entry) {
  if (!Array.isArray(state.history)) state.history = [];
  state.history.push({
    turn: state.turn,
    kind: entry.kind || 'note',
    title: entry.title || '',
    text: entry.text || '',
  });
  return state;
}

export function money(n) {
  const v = round1(n);
  return Number.isInteger(v) ? String(v) : v.toFixed(1).replace(/\.0$/, '');
}
