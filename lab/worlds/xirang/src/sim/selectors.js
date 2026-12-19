// 《晞壤 · 心潮》选择器层：把 state 翻译成可读的状态描述与派生 helper。
// 只读、无副作用；engine 的 getDerived 与 UI 都可以直接复用。
// 依赖方向：selectors → rules → content（world/actions）；不反向依赖 engine。

import { getTurnMeta } from '../content/world.js';
import {
  STAT_KEYS, MACRO_KEYS, FACTION_KEYS, NPC_KEYS,
  STAT_META, MACRO_META, FACTION_META, NPC_META,
  FACTION_BANDS, BOND_BANDS, TRIAL_DEFS, ENDING_META,
  describeStat, describeMacro,
} from './rules.js';

export { describeStat, describeMacro };

function pickBand(bands, value) {
  const n = Number(value);
  for (const band of bands) if (n <= band.max) return band;
  return bands[bands.length - 1];
}

// ── 五方 / 羁绊描述 ─────────────────────────────────────────────────────────

/** 描述一方信任（council / workers / merchants / wardens / healers）。 */
export function describeFaction(key, value) {
  const meta = FACTION_META[key];
  if (!meta) throw new Error(`describeFaction: 未知五方「${key}」`);
  const band = pickBand(FACTION_BANDS, value);
  const v = Number(value);
  return {
    key,
    label: meta.label,
    full: meta.full,
    glyph: meta.glyph,
    color: meta.color,
    leader: meta.leader,
    value: v,
    tone: band.tone,
    text: band.text,
    detail: `${meta.full}的信任 ${v}，${band.text}。${meta.leader}在听。`,
  };
}

/** 描述一位同伴的羁绊（cheng / wenjin / luolan / qilan / lingzhou）。 */
export function describeBond(key, value) {
  const meta = NPC_META[key];
  if (!meta) throw new Error(`describeBond: 未知同伴「${key}」`);
  const band = pickBand(BOND_BANDS, value);
  const v = Number(value);
  return {
    key,
    label: meta.label,
    role: meta.shortRole || meta.role,
    glyph: meta.glyph,
    accent: meta.accent,
    value: v,
    tone: band.tone,
    text: band.text,
    detail: `你与${meta.label}的羁绊 ${v}，${band.text}。`,
  };
}

// ── 批量描述 ────────────────────────────────────────────────────────────────

/** @returns {Record<string, ReturnType<typeof describeStat>>} */
export function describeAllStats(state) {
  const out = {};
  for (const key of STAT_KEYS) out[key] = describeStat(key, state.stats[key]);
  return out;
}

/** @returns {Record<string, ReturnType<typeof describeMacro>>} */
export function describeAllMacros(state) {
  const out = {};
  for (const key of MACRO_KEYS) out[key] = describeMacro(key, state.macro[key]);
  return out;
}

/** @returns {Record<string, ReturnType<typeof describeFaction>>} */
export function describeFactions(state) {
  const out = {};
  for (const key of FACTION_KEYS) out[key] = describeFaction(key, state.factions[key]);
  return out;
}

/** @returns {Record<string, ReturnType<typeof describeBond>>} */
export function describeBonds(state) {
  const out = {};
  for (const key of NPC_KEYS) out[key] = describeBond(key, state.bonds[key]);
  return out;
}

/**
 * 三件难事（井 / 灯 / 界）的当前读数。`stat` 与 world.js 的 THREE_TRIALS 对齐：
 * 井 → water；灯 → livelihood（灯所的账、晒场的锅、街坊的灯）；界 → border。
 */
export function describeTrials(state) {
  return TRIAL_DEFS.map((def) => {
    const d = describeStat(def.stat, state.stats[def.stat]);
    return {
      ...def,
      value: d.value,
      tone: d.tone,
      text: d.text,
      detail: d.detail,
    };
  });
}

// ── 警示 / 摘要 ─────────────────────────────────────────────────────────────

/**
 * 需要让玩家看见的告警（tone 为 warn / bad 的指标 + 几个终局前夜的特殊提醒）。
 * 按 bad → warn 排序；同档按 STAT_KEYS / MACRO_KEYS 顺序。
 */
export function collectWarnings(state) {
  const out = [];
  for (const key of STAT_KEYS) {
    const d = describeStat(key, state.stats[key]);
    if (d.tone === 'warn' || d.tone === 'bad') {
      out.push({ key, kind: 'stat', tone: d.tone, label: d.label, text: `${d.label} ${d.value}，${d.text}。`, detail: d.detail });
    }
  }
  for (const key of MACRO_KEYS) {
    const d = describeMacro(key, state.macro[key]);
    if (d.tone === 'warn' || d.tone === 'bad') {
      out.push({ key, kind: 'macro', tone: d.tone, label: d.label, text: `${d.label} ${d.value}${d.unit === '%' ? '%' : ''}，${d.text}。`, detail: d.detail });
    }
  }
  // 终局前夜：停火约的最后一段路。
  const flags = state.flags || {};
  if (state.turn >= 11 && state.stats.border >= 50) {
    out.push({ key: 'border', kind: 'stat', tone: 'warn', label: '停火约', text: '潮生祭将至，界碑边的风还没停。' });
  }
  if (state.turn >= 11 && (flags.hold_home || flags.north_firm) && state.stats.border >= 53) {
    out.push({ key: 'border', kind: 'stat', tone: 'bad', label: '停火约', text: '硬守与旧旗都在，界险已越过 53：再走一步就是盐风裂境。' });
  }
  const order = { bad: 0, warn: 1, ok: 2, good: 3 };
  return out.sort((a, b) => order[a.tone] - order[b.tone]);
}

/** 「第 3 旬 · 灯市旬」 */
export function describeTurn(state) {
  const tm = getTurnMeta(state.turn);
  return `第 ${state.turn} 旬 · ${tm.name}`;
}

/** 旬首 / 入夜 / 结局的短状态文案。 */
export function describePhase(state) {
  if (state.phase === 'ended') {
    const meta = ENDING_META[state.endingId];
    return `季末 · ${meta ? meta.name : state.endingId}`;
  }
  if (state.phase === 'event') return '旬事未答';
  if (state.phase === 'action') {
    if (state.actionsLeft > 0) return `心灯还剩 ${state.actionsLeft} 盏`;
    return '心灯已尽 · 可以入夜';
  }
  return '';
}

/**
 * 一句话状态描述（供 getDerived().description / 存档列表 / 试玩日志）。
 * 例：「第 3 旬 · 灯市旬 —— 水位 35 吃紧，民生 48 尚可，心汐 58 平稳，界险 47 尚可，灯价 128 平稳。」
 */
export function describeState(state) {
  if (!state) return '';
  if (state.phase === 'ended') {
    const meta = ENDING_META[state.endingId];
    return `${describeTurn(state)} · 季末评议会 —— ${meta ? meta.name : state.endingId}`;
  }
  const w = describeStat('water', state.stats.water);
  const l = describeStat('livelihood', state.stats.livelihood);
  const t = describeStat('trust', state.stats.trust);
  const b = describeStat('border', state.stats.border);
  const p = describeMacro('prices', state.macro.prices);
  return `${describeTurn(state)} —— 水位 ${w.value} ${w.text}，民生 ${l.value} ${l.text}，心汐 ${t.value} ${t.text}，界险 ${b.value} ${b.text}，灯价 ${p.value} ${p.text}。`;
}

/** 把 state 的业务快照抽出来（history 快照同形）。 */
export function snapshotOf(state) {
  return {
    turn: state.turn,
    stats: { ...state.stats },
    macro: { ...state.macro },
    factions: { ...state.factions },
    bonds: { ...state.bonds },
  };
}

/** 试玩脚本 / 调试用的紧凑摘要。 */
export function summarizeRun(state) {
  if (!state) return null;
  return {
    turn: state.turn,
    phase: state.phase,
    endingId: state.endingId ?? null,
    stats: { ...state.stats },
    macro: { ...state.macro },
    flags: Object.keys(state.flags || {}).filter((k) => state.flags[k]).sort(),
  };
}

/** 三件难事是否「接住了」的简判（只在简报/试玩里用，不参与 ending 判定）。 */
export function trialVerdict(state) {
  const s = state.stats;
  return {
    well: s.water >= 30 ? '稳' : s.water >= 22 ? '紧' : '危',
    lamp: s.livelihood >= 44 ? '稳' : s.livelihood >= 32 ? '紧' : '危',
    border: s.border <= 52 ? '安' : s.border < 62 ? '险' : '裂',
  };
}

/** 格式化带符号增量：+3 / −2 / 0。用全角减号，贴合中文排版。 */
export function formatDelta(delta) {
  const n = Number(delta) || 0;
  if (n > 0) return `+${n}`;
  if (n < 0) return `−${Math.abs(n)}`;
  return '0';
}
