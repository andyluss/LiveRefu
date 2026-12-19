// 金稔纪 · 万穗长明 — 旬首事件：挑选、结算、效果 DSL
// 事件文本在 content/events.js；这里是规则层：按候与状态挑事件、把 effects 落到 state。

import { CROPS, CROP_ORDER, GAME, BOND_ORDER, FACTION_ORDER } from '../content/world.js';
import { EVENTS } from '../content/events.js';
import {
  clone, round1, clamp, logHistory, ALLOWED_EFFECT_KEYS,
} from './rules.js';
import { diffSummary, buyPriceOf } from './selectors.js';
import { addForwardToDraft, autoSellToDraft } from './market.js';

export { EVENTS };

const SCALAR_EFFECTS = {
  cash: { get: (s) => s.cash, set: (s, v) => { s.cash = round1(clamp(v, 0, 9999)); } },
  debt: { get: (s) => s.debt, set: (s, v) => { s.debt = round1(clamp(v, 0, 300)); } },
  family: { get: (s) => s.family, set: (s, v) => { s.family = clamp(v, 0, 100); } },
  reputation: { get: (s) => s.reputation, set: (s, v) => { s.reputation = clamp(v, 0, 100); } },
  village: { get: (s) => s.village, set: (s, v) => { s.village = clamp(v, 0, 100); } },
  borderPeace: { get: (s) => s.border.peace, set: (s, v) => { s.border.peace = clamp(v, 0, 100); } },
  crisisRisk: { get: (s) => s.macro.crisisRisk, set: (s, v) => { s.macro.crisisRisk = clamp(v, 0, 100); } },
  grainIndex: { get: (s) => s.macro.grainIndex, set: (s, v) => { s.macro.grainIndex = round1(clamp(v, 50, 220)); } },
  waterShares: { get: (s) => s.waterShares, set: (s, v) => { s.waterShares = clamp(Math.round(v), 0, 8); } },
  fertilizer: { get: (s) => s.fertilizer, set: (s, v) => { s.fertilizer = clamp(Math.round(v), 0, 30); } },
  oldSeed: { get: (s) => s.oldSeed, set: (s, v) => { s.oldSeed = clamp(Math.round(v), 0, 40); } },
  newSeed: { get: (s) => s.newSeed, set: (s, v) => { s.newSeed = clamp(Math.round(v), 0, 40); } },
  reserve: { get: (s) => s.macro.reserve, set: (s, v) => { s.macro.reserve = round1(clamp(v, 0, 120)); } },
};

export function getEventById(id) {
  return EVENTS.find((e) => e.id === id) || null;
}

export function getEligibleEvents(state) {
  if (!state || state.ended) return [];
  // 每候只落一件事：若本候已有事件被选过（包括条件分支的另一版本），就不再返回候选。
  if (state.seenEvents.some((id) => EVENTS.some((e) => e.id === id && e.turn === state.turn))) return [];
  return EVENTS
    .filter((e) => e.turn === state.turn && !state.seenEvents.includes(e.id) && (!e.when || e.when(state)))
    .map((e, i) => ({ e, i }))
    .sort((a, b) => (b.e.priority || 10) - (a.e.priority || 10) || a.i - b.i)
    .map((x) => x.e);
}

/** 当前候待处理的旬首事件；没有则返回 null。 */
export function getPendingEvent(state) {
  return getEligibleEvents(state)[0] || null;
}

export function startWarInDraft(draft, { quiet = false } = {}) {
  if (draft.border.war) return false;
  draft.border.war = true;
  draft.flags.warStarted = true;
  draft.flags.guEnlisted = true;
  draft.family = clamp(draft.family - 2, 0, 100);
  draft.village = clamp(draft.village - 4, 0, 100);
  draft.factions.watch = clamp(draft.factions.watch + 4, 0, 100);
  draft.ap.work = Math.min(draft.ap.work, GAME.war.workPerTurn);
  if (!quiet) {
    logHistory(draft, {
      kind: 'border', title: '雾岭烽火',
      text: '号角从雾岭上吹下来。守望骑上了岭，谷生也披了甲；田里的工少了，灶边的碗多了一副空的。',
    });
  }
  return true;
}

export function ceasefireInDraft(draft) {
  if (!draft.border.war) {
    if (draft.flags.ceasefire) return false;
    draft.flags.ceasefire = true;
    return false;
  }
  draft.border.war = false;
  draft.flags.ceasefire = true;
  logHistory(draft, {
    kind: 'border', title: '雾岭停火',
    text: '火把一支支放下来。界碑旁的风里，终于又听见了牛铃。',
  });
  return true;
}

/**
 * 把一份 effects 施加到 draft（直接修改）。未知 key 会抛错，防止叙事/引擎悄悄脱节。
 * 允许的 key 与 canon-brief §3 一致；内部再调用 startWarInDraft / addForwardToDraft。
 */
export function applyEffectsToDraft(draft, effects = {}) {
  if (!effects || typeof effects !== 'object') return draft;
  for (const key of Object.keys(effects)) {
    if (!ALLOWED_EFFECT_KEYS.has(key)) {
      throw new Error(`未知的事件效果 key: ${key}`);
    }
  }
  // 1) 标量
  for (const [key, spec] of Object.entries(SCALAR_EFFECTS)) {
    if (effects[key] != null) {
      if (typeof effects[key] !== 'number' || !Number.isFinite(effects[key])) {
        throw new Error(`效果 ${key} 必须是数字`);
      }
      spec.set(draft, spec.get(draft) + effects[key]);
    }
  }
  // 2) 库存
  if (effects.inventory) {
    for (const [cropId, delta] of Object.entries(effects.inventory)) {
      if (!CROP_ORDER.includes(cropId)) throw new Error(`未知作物库存: ${cropId}`);
      draft.inventory[cropId] = round1(Math.max(0, (draft.inventory[cropId] || 0) + Number(delta || 0)));
    }
  }
  // 3) 羁绊 / 五席
  if (effects.bonds) {
    for (const [id, delta] of Object.entries(effects.bonds)) {
      if (!BOND_ORDER.includes(id)) throw new Error(`未知羁绊: ${id}`);
      draft.bonds[id] = clamp(draft.bonds[id] + Number(delta || 0), 0, 100);
    }
  }
  if (effects.factions) {
    for (const [id, delta] of Object.entries(effects.factions)) {
      if (!FACTION_ORDER.includes(id)) throw new Error(`未知席位: ${id}`);
      draft.factions[id] = clamp(draft.factions[id] + Number(delta || 0), 0, 100);
    }
  }
  // 4) 旗标
  if (effects.flags) {
    for (const [k, v] of Object.entries(effects.flags)) {
      draft.flags[k] = v;
    }
  }
  // 5) 青穗契（事件内立即签；金潮风险由内容在 crisisRisk 中另写）
  if (effects.forward) {
    const qty = Math.round(Number(effects.forward.qty || 0));
    if (qty > 0) addForwardToDraft(draft, qty, { source: 'event' });
  }
  // 6) 自动卖粮（按当前市价）
  if (effects.autoSell) {
    for (const [cropId, qty] of Object.entries(effects.autoSell)) {
      if (!CROPS[cropId]) throw new Error(`未知作物 autoSell: ${cropId}`);
      autoSellToDraft(draft, cropId, Number(qty) || 0);
    }
  }
  // 7) 战事
  if (effects.startWarIfPeaceBelow != null) {
    if (!draft.border.war && draft.border.peace < Number(effects.startWarIfPeaceBelow)) {
      startWarInDraft(draft);
    }
  }
  if (effects.startWar === true) startWarInDraft(draft);
  // 8) 停火
  if (effects.ceasefire === true) ceasefireInDraft(draft);
  return draft;
}

export function applyEventChoice(state, eventId, choiceRef) {
  if (!state || state.ended) return { ok: false, error: '这一年已经收尾了。' };
  const event = getEventById(eventId);
  if (!event) return { ok: false, error: '没有这件事。' };
  if (state.seenEvents.includes(eventId)) return { ok: false, error: '这件事已经落定了。' };
  const pending = getPendingEvent(state);
  if (!pending || pending.id !== eventId) return { ok: false, error: '此刻还轮不到这件事。' };
  let choice = null;
  if (typeof choiceRef === 'number') choice = event.choices[choiceRef] || null;
  else choice = event.choices.find((c) => c.id === choiceRef) || null;
  if (!choice) return { ok: false, error: '没有这个选择。' };

  const before = clone(state);
  const draft = clone(state);
  try {
    applyEffectsToDraft(draft, choice.effects || {});
  } catch (err) {
    return { ok: false, error: `这件事的账没有算清：${err.message}` };
  }
  if (!draft.seenEvents.includes(eventId)) draft.seenEvents.push(eventId);
  logHistory(draft, {
    kind: 'event', title: `第 ${state.turn} 候 · ${event.title}`,
    text: choice.label,
  });
  return {
    ok: true,
    state: draft,
    event,
    choice,
    summary: diffSummary(before, draft),
  };
}

/** 供测试/检查：把 effects 施加到克隆上并返回 { state, summary }。 */
export function applyEffects(state, effects) {
  const before = clone(state);
  const draft = clone(state);
  applyEffectsToDraft(draft, effects);
  return { state: draft, summary: diffSummary(before, draft) };
}
