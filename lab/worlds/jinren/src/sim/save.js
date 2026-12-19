// 金稔纪 · 万穗长明 — 存档序列化与校验
// state 纯 JSON；localStorage 的读写都经过这里，损坏的存档会被拒绝而不是把页面带崩。

import {
  BOND_ORDER, FACTION_ORDER, CROP_ORDER, FIELDS, ENDING_ORDER, HEART_ACTIONS,
} from '../content/world.js';
import { SAVE_VERSION } from './rules.js';

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isInt = (v) => Number.isInteger(v);

export function validateState(s) {
  if (!isObj(s)) return '存档不是一份有效的年账。';
  if (s.version !== SAVE_VERSION) return '存档版本对不上；这可能是旧年的账本。';
  if (!isInt(s.turn) || s.turn < 1 || s.turn > 12) return '候数不对。';
  if (typeof s.ended !== 'boolean') return '结束标记不对。';
  if (s.ended) {
    if (!ENDING_ORDER.includes(s.endingId)) return '结局标记不对。';
  } else if (s.endingId !== null && s.endingId !== undefined) {
    return '未结束的存档不该带结局。';
  }
  if (!isObj(s.ap) || !isNum(s.ap.work) || !isNum(s.ap.heart)) return '工筹记录不对。';
  if (!Array.isArray(s.fields) || s.fields.length !== FIELDS.length) return '田块数量不对。';
  const ids = new Set(s.fields.map((f) => f?.id));
  for (const def of FIELDS) {
    if (!ids.has(def.id)) return `缺少田块 ${def.id}。`;
  }
  for (const f of s.fields) {
    if (!isObj(f)) return '田块记录不对。';
    if (f.crop !== null && !CROP_ORDER.includes(f.crop)) return `田块 ${f.id} 的作物不对。`;
    for (const k of ['progress', 'moisture', 'fertility', 'care', 'stress', 'ripeTurns']) {
      if (!isNum(f[k])) return `田块 ${f.id} 的 ${k} 不对。`;
    }
    if (f.progress < 0 || f.progress > 100) return '田块进度越界。';
  }
  if (!isObj(s.inventory)) return '粮仓记录不对。';
  for (const id of CROP_ORDER) if (!isNum(s.inventory[id]) || s.inventory[id] < 0) return `库存 ${id} 不对。`;
  for (const k of ['cash', 'debt', 'oldSeed', 'newSeed', 'fertilizer', 'waterShares', 'family', 'reputation', 'village']) {
    if (!isNum(s[k])) return `数值 ${k} 不对。`;
  }
  if (!isObj(s.macro) || !['grainIndex', 'crisisRisk', 'crisis', 'reserve'].every((k) => isNum(s.macro[k]))) return '金潮记录不对。';
  if (!isObj(s.border) || !isNum(s.border.peace) || typeof s.border.war !== 'boolean') return '边务记录不对。';
  if (!isObj(s.bonds) || !BOND_ORDER.every((id) => isNum(s.bonds[id]))) return '羁绊记录不对。';
  if (!isObj(s.factions) || !FACTION_ORDER.every((id) => isNum(s.factions[id]))) return '五席记录不对。';
  if (!isObj(s.flags)) return '旗标记录不对。';
  if (!Array.isArray(s.contracts)) return '粮契记录不对。';
  if (!Array.isArray(s.seenEvents)) return '事件记录不对。';
  if (!isObj(s.heartCounts) || !HEART_ACTIONS.every((h) => isNum(s.heartCounts[h.id]))) return '灯下记录不对。';
  if (!isObj(s.stats) || !isObj(s.stats.harvested)) return '年账统计不对。';
  if (!Array.isArray(s.history)) return '手记记录不对。';
  return null;
}

export function serializeRun(state) {
  return JSON.stringify({ app: 'jinren', v: SAVE_VERSION, state });
}

/** 接收 JSON 字符串或对象；返回克隆后的合法 state；不合法返回 null。 */
export function hydrateRun(raw) {
  try {
    const obj = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!isObj(obj)) return null;
    const state = obj.state && isObj(obj.state) ? obj.state : obj;
    if (validateState(state)) return null;
    return JSON.parse(JSON.stringify(state));
  } catch {
    return null;
  }
}

/** 为“继续上回”提供一点摘要；不合法返回 null。 */
export function peekSave(raw) {
  try {
    const state = hydrateRun(raw);
    if (!state) return null;
    return {
      turn: state.turn,
      ended: state.ended,
      endingId: state.endingId || null,
      cash: state.cash,
      grain: CROP_ORDER.reduce((s, id) => s + state.inventory[id], 0),
      family: state.family,
    };
  } catch {
    return null;
  }
}
