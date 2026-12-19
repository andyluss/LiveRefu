// 《晞壤 · 心潮》模拟规则层：常量、元数据、数值边界与阈值描述。
// 纯数据 + 纯函数；不读时钟、不用随机、不触碰 DOM / localStorage。
//
// 数值口径（canon-brief §6）：
//   stats 7 项 + factions 5 方 + bonds 5 人：0..100；
//   macro.jobs / macro.debt：0..100；macro.prices：40..200（起始 124）。
// 这里也是模拟层唯一的「标签 / 阈值」定义处；story 文本只引用 id，不重复定义数值。

import { ACTIONS } from '../content/actions.js';
import {
  FACTIONS as WORLD_FACTIONS,
  PEOPLE,
  STAT_META as WORLD_STAT_META,
  MACRO_META as WORLD_MACRO_META,
  ENDING_LABELS,
} from '../content/world.js';

export const MAX_TURNS = 12;
export const SAVE_VERSION = 1;
export const ACTIONS_PER_TURN = 2;
export const DEFAULT_PLAYER_NAME = '听汐使';
export const HOME_ACTION_ID = 'home';

export const STAT_KEYS = Object.freeze([
  'water', 'food', 'livelihood', 'trust', 'burnout', 'border', 'standing',
]);
export const MACRO_KEYS = Object.freeze(['prices', 'jobs', 'debt']);
export const FACTION_KEYS = Object.freeze([
  'council', 'workers', 'merchants', 'wardens', 'healers',
]);
export const NPC_KEYS = Object.freeze(['cheng', 'wenjin', 'luolan', 'qilan', 'lingzhou']);
export const ACTION_IDS = Object.freeze(ACTIONS.map((a) => a.id));
export const ENDING_IDS = Object.freeze([
  'common-tide', 'together-winter', 'hard-shore', 'salt-war',
  'ochre-crash', 'silent-well', 'warm-afterglow',
]);

// ── 数值边界 ────────────────────────────────────────────────────────────────

export const STAT_BOUNDS = Object.freeze({ min: 0, max: 100 });
export const FACTION_BOUNDS = Object.freeze({ min: 0, max: 100 });
export const BOND_BOUNDS = Object.freeze({ min: 0, max: 100 });
export const MACRO_BOUNDS = Object.freeze({
  prices: Object.freeze({ min: 40, max: 200 }),
  jobs: Object.freeze({ min: 0, max: 100 }),
  debt: Object.freeze({ min: 0, max: 100 }),
});

// ── 起始值（canon-brief §6）──────────────────────────────────────────────────

export const INITIAL_STATS = Object.freeze({
  water: 41, food: 55, livelihood: 47, trust: 61, burnout: 36, border: 43, standing: 50,
});
export const INITIAL_MACRO = Object.freeze({ prices: 124, jobs: 57, debt: 68 });
export const INITIAL_FACTIONS = Object.freeze({
  council: 52, workers: 45, merchants: 40, wardens: 48, healers: 56,
});
export const INITIAL_BONDS = Object.freeze({
  cheng: 24, wenjin: 22, luolan: 18, qilan: 20, lingzhou: 26,
});

// ── 元数据 ──────────────────────────────────────────────────────────────────
// 标签/图标/颜色沿用 content/world.js（单一事实源），这里补上模拟层需要的
// good 方向（'high' = 越高越好，'low' = 越高越危险）与阈值带。
// 注意：world.js 的 STAT_META 是「数组」，本文件导出的 STAT_META 是「key → 对象」，
// 与 build-contract §3 一致。

const WORLD_STAT_BY_KEY = Object.fromEntries(WORLD_STAT_META.map((s) => [s.key, s]));
const WORLD_MACRO_BY_KEY = Object.fromEntries(WORLD_MACRO_META.map((m) => [m.key, m]));
const WORLD_FACTION_BY_ID = Object.fromEntries(WORLD_FACTIONS.map((f) => [f.id, f]));
const WORLD_PEOPLE_BY_ID = Object.fromEntries(PEOPLE.map((p) => [p.id, p]));

// 每项指标的「阈值带」：按 max 升序，取第一条 value <= max 的带。
// text 是短描述（UI 直接显示），tone 四档：good / ok / warn / bad。
export const STAT_BANDS = Object.freeze({
  water: Object.freeze([
    { max: 21, tone: 'bad', text: '告急' },
    { max: 35, tone: 'warn', text: '吃紧' },
    { max: 59, tone: 'ok', text: '平稳' },
    { max: 100, tone: 'good', text: '丰盈' },
  ]),
  food: Object.freeze([
    { max: 29, tone: 'bad', text: '缺粮' },
    { max: 44, tone: 'warn', text: '紧张' },
    { max: 64, tone: 'ok', text: '平稳' },
    { max: 100, tone: 'good', text: '丰足' },
  ]),
  livelihood: Object.freeze([
    { max: 31, tone: 'bad', text: '崩坏' },
    { max: 45, tone: 'warn', text: '拮据' },
    { max: 59, tone: 'ok', text: '尚可' },
    { max: 100, tone: 'good', text: '安稳' },
  ]),
  trust: Object.freeze([
    { max: 37, tone: 'bad', text: '疏离' },
    { max: 47, tone: 'warn', text: '冷淡' },
    { max: 59, tone: 'ok', text: '平稳' },
    { max: 100, tone: 'good', text: '同心' },
  ]),
  burnout: Object.freeze([
    { max: 39, tone: 'good', text: '安适' },
    { max: 57, tone: 'ok', text: '有累' },
    { max: 67, tone: 'warn', text: '疲惫' },
    { max: 100, tone: 'bad', text: '危险' },
  ]),
  border: Object.freeze([
    { max: 39, tone: 'good', text: '安宁' },
    { max: 49, tone: 'ok', text: '尚可' },
    { max: 61, tone: 'warn', text: '临战' },
    { max: 100, tone: 'bad', text: '冲突' },
  ]),
  standing: Object.freeze([
    { max: 37, tone: 'bad', text: '孤立' },
    { max: 45, tone: 'warn', text: '低语' },
    { max: 61, tone: 'ok', text: '有信' },
    { max: 100, tone: 'good', text: '众望' },
  ]),
});

export const MACRO_BANDS = Object.freeze({
  prices: Object.freeze([
    { max: 119, tone: 'good', text: '回落' },
    { max: 139, tone: 'ok', text: '平稳' },
    { max: 153, tone: 'warn', text: '炽热' },
    { max: 200, tone: 'bad', text: '失控' },
  ]),
  jobs: Object.freeze([
    { max: 39, tone: 'bad', text: '凋敝' },
    { max: 49, tone: 'warn', text: '萧条' },
    { max: 56, tone: 'ok', text: '尚可' },
    { max: 100, tone: 'good', text: '稳当' },
  ]),
  debt: Object.freeze([
    { max: 49, tone: 'good', text: '轻松' },
    { max: 74, tone: 'ok', text: '承压' },
    { max: 84, tone: 'warn', text: '告急' },
    { max: 100, tone: 'bad', text: '爆雷' },
  ]),
});

// 五方信任阈值（describeFaction）：高 = 愿意把耳朵朝向你。
export const FACTION_BANDS = Object.freeze([
  { max: 29, tone: 'bad', text: '不满' },
  { max: 49, tone: 'warn', text: '观望' },
  { max: 69, tone: 'ok', text: '信任' },
  { max: 100, tone: 'good', text: '拥戴' },
]);

// 羁绊阈值（describeBond）：与 dossiers.js 的 bondLines（0/35/55/75）对齐。
export const BOND_BANDS = Object.freeze([
  { max: 34, tone: 'ok', text: '初识' },
  { max: 54, tone: 'ok', text: '相熟' },
  { max: 74, tone: 'good', text: '亲近' },
  { max: 100, tone: 'good', text: '知己' },
]);

const STAT_EXTRA = {
  water: { env: 'water', good: 'high' },
  food: { env: 'food', good: 'high' },
  livelihood: { env: 'livelihood', good: 'high' },
  trust: { env: 'trust', good: 'high' },
  burnout: { env: 'burnout', good: 'low' },
  border: { env: 'border', good: 'low' },
  standing: { env: 'standing', good: 'high' },
};

export const STAT_META = Object.freeze(Object.fromEntries(STAT_KEYS.map((key) => {
  const w = WORLD_STAT_BY_KEY[key] || {};
  return [key, {
    key,
    label: w.label ?? key,
    glyph: w.glyph ?? 'dot',
    group: w.group ?? '',
    env: STAT_EXTRA[key].env,
    good: STAT_EXTRA[key].good,
    // world.js 的 tone 是 'high'|'low'，语义同 good。两字段都保留，方便 UI 混用。
    tone: STAT_EXTRA[key].good,
    hint: w.hint ?? '',
    bands: STAT_BANDS[key],
  }];
})));

export const MACRO_META = Object.freeze(Object.fromEntries(MACRO_KEYS.map((key) => {
  const w = WORLD_MACRO_BY_KEY[key] || {};
  return [key, {
    key,
    label: w.label ?? key,
    glyph: w.glyph ?? 'coin',
    unit: w.unit ?? '',
    good: key === 'jobs' ? 'high' : 'low',
    hint: w.hint ?? '',
    bands: MACRO_BANDS[key],
    bounds: MACRO_BOUNDS[key],
  }];
})));

export const FACTION_META = Object.freeze(Object.fromEntries(FACTION_KEYS.map((key) => {
  const w = WORLD_FACTION_BY_ID[key] || {};
  return [key, {
    key,
    label: w.name ?? key,
    full: w.full ?? w.name ?? key,
    glyph: w.glyph ?? 'ear',
    color: w.color ?? '#e8b676',
    leader: w.leader ?? '',
    role: w.role ?? '',
    concern: w.concern ?? [],
    creed: w.creed ?? '',
  }];
})));

export const NPC_META = Object.freeze(Object.fromEntries(NPC_KEYS.map((key) => {
  const p = WORLD_PEOPLE_BY_ID[key] || {};
  return [key, {
    key,
    label: p.name ?? key,
    name: p.name ?? key,
    shortRole: p.shortRole ?? '',
    role: p.role ?? '',
    pronoun: p.pronoun ?? '',
    glyph: p.glyph ?? 'ear',
    accent: p.accent ?? '#e8b676',
    place: p.place ?? '',
    quote: p.quote ?? '',
  }];
})));

// 结局 id → 中文名（供 UI / 试玩输出使用；判定逻辑在 ending.js）。
export const ENDING_META = Object.freeze(Object.fromEntries(ENDING_IDS.map((id) => [id, {
  id,
  name: ENDING_LABELS[id]?.name ?? id,
  en: ENDING_LABELS[id]?.en ?? '',
  tone: ENDING_LABELS[id]?.tone ?? '',
}])));

// ── 数值工具 ────────────────────────────────────────────────────────────────

export function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n));
}

export function clampStatValue(v) {
  return Math.round(clamp(Number(v), STAT_BOUNDS.min, STAT_BOUNDS.max));
}

export function clampMacroValue(key, v) {
  const b = MACRO_BOUNDS[key];
  if (!b) return Math.round(Number(v));
  return Math.round(clamp(Number(v), b.min, b.max));
}

/** 把 stats / macro 的原始数值夹回合法区间（补默认时用）。 */
export function clampStatMap(stats = {}) {
  const out = {};
  for (const key of STAT_KEYS) out[key] = clampStatValue(stats[key] ?? INITIAL_STATS[key]);
  return out;
}

export function clampMacroMap(macro = {}) {
  const out = {};
  for (const key of MACRO_KEYS) out[key] = clampMacroValue(key, macro[key] ?? INITIAL_MACRO[key]);
  return out;
}

// ── 阈值描述函数（build-contract §3）────────────────────────────────────────

function pickBand(bands, value) {
  const n = Number(value);
  for (const band of bands) {
    if (n <= band.max) return band;
  }
  return bands[bands.length - 1];
}

/**
 * 描述一项核心指标。
 * @returns {{ key:string, label:string, glyph:string, group:string, value:number,
 *   tone:'good'|'ok'|'warn'|'bad', text:string, detail:string, band:object, hint:string }}
 */
export function describeStat(key, value) {
  const meta = STAT_META[key];
  if (!meta) throw new Error(`describeStat: 未知指标「${key}」`);
  const band = pickBand(meta.bands, value);
  const v = Number(value);
  return {
    key,
    label: meta.label,
    glyph: meta.glyph,
    group: meta.group,
    value: v,
    tone: band.tone,
    text: band.text,
    hint: meta.hint,
    detail: `${meta.label} ${v}，${band.text}。${meta.hint}`,
    band,
  };
}

/**
 * 描述一项宏观指标（灯价 / 有工率 / 灯债压力）。
 * @returns {{ key:string, label:string, glyph:string, unit:string, value:number,
 *   tone:'good'|'ok'|'warn'|'bad', text:string, detail:string, band:object }}
 */
export function describeMacro(key, value) {
  const meta = MACRO_META[key];
  if (!meta) throw new Error(`describeMacro: 未知宏观指标「${key}」`);
  const band = pickBand(meta.bands, value);
  const v = Number(value);
  const suffix = meta.unit === '%' ? '%' : '';
  return {
    key,
    label: meta.label,
    glyph: meta.glyph,
    unit: meta.unit,
    value: v,
    tone: band.tone,
    text: band.text,
    hint: meta.hint,
    detail: `${meta.label} ${v}${suffix}，${band.text}。${meta.hint}`,
    band,
  };
}

/** 三件难事（井 / 灯 / 界）对应的阈值说明，供 selectors 复用。 */
export const TRIAL_DEFS = Object.freeze([
  { id: 'well', name: '井', kicker: '水', stat: 'water', label: '水位' },
  { id: 'lamp', name: '灯', kicker: '债', stat: 'livelihood', label: '民生' },
  { id: 'border', name: '界', kicker: '风', stat: 'border', label: '界险' },
]);
