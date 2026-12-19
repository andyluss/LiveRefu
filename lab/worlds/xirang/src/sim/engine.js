// 《晞壤 · 心潮》模拟引擎（build-contract §2–§5）。
//
// 设计约定：
//  - 所有导出函数都是纯函数：不修改入参，返回新 state；无 Math.random / Date.now / I/O。
//  - state 是纯 JSON（可 structuredClone、可 localStorage 序列化）。
//  - 非法操作抛出带 `code` 的 Error（见各函数注释；错误信息为中文）。
//  - 旬末自动结算（因）在 computeSettlement / settleTurn 中，报告可解释：
//      report.entries 5–10 条，report.news 1–3 条（由 turn/state 决定，无随机）。
//  - hydrateRun 对损坏 / 版本不符 / 不变量破坏的存档返回 null（不抛错），文档见函数注释。
//
// 回合流程：createRun → phase 'event' → chooseEventOption → phase 'action'
//   → useAction ×2（必须 2 次、同一动作一旬一次、home 需 target）→ settleTurn
//   → 下一旬 phase 'event' … 第 12 旬入夜后 phase 'ended'，endingId 定稿。

import { EVENTS } from '../content/events.js';
import { ACTIONS } from '../content/actions.js';
import {
  MAX_TURNS, SAVE_VERSION, ACTIONS_PER_TURN, DEFAULT_PLAYER_NAME, HOME_ACTION_ID,
  STAT_KEYS, MACRO_KEYS, FACTION_KEYS, NPC_KEYS, ACTION_IDS, ENDING_IDS,
  INITIAL_STATS, INITIAL_MACRO, INITIAL_FACTIONS, INITIAL_BONDS,
  STAT_META, MACRO_META, FACTION_META, NPC_META, ENDING_META,
  clampStatValue, clampMacroValue,
} from './rules.js';
import {
  describeStat, describeMacro, describeAllStats, describeAllMacros,
  describeFactions, describeBonds, describeTrials, describeState, describePhase,
  collectWarnings, snapshotOf,
} from './selectors.js';
import { resolveEnding } from './ending.js';

// ── 内容索引 ────────────────────────────────────────────────────────────────

const EVENT_BY_ID = new Map(EVENTS.map((e) => [e.id, e]));
const EVENT_BY_TURN = new Map(EVENTS.map((e) => [e.turn, e]));
const ACTION_BY_ID = new Map(ACTIONS.map((a) => [a.id, a]));

export function eventForTurn(turn) {
  return EVENT_BY_TURN.get(turn) ?? null;
}

// ── 小工具 ──────────────────────────────────────────────────────────────────

function clone(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function isInt(v) {
  return typeof v === 'number' && Number.isFinite(v) && Number.isInteger(v);
}

/** 抛带 code 的 Error。所有引擎非法操作都走这里。 */
export function simError(code, message, extra = {}) {
  const err = new Error(`[${code}] ${message}`);
  err.code = code;
  Object.assign(err, extra);
  return err;
}

function fail(code, message, extra = {}) {
  throw simError(code, message, extra);
}

/** 校验 effects / macro / factions / bonds 的键；未知键在开发期直接抛错（拼写保护）。 */
function assertDeltaKeys(map, allowedKeys, where) {
  if (map == null) return {};
  if (!isPlainObject(map)) fail('INVALID_CONTENT', `${where} 必须是对象`);
  for (const key of Object.keys(map)) {
    if (!allowedKeys.includes(key)) {
      fail('INVALID_CONTENT', `${where} 含未知键「${key}」`);
    }
    if (typeof map[key] !== 'number' || !Number.isFinite(map[key])) {
      fail('INVALID_CONTENT', `${where}.${key} 必须是有限数字`);
    }
  }
  return map;
}

function assertFlagList(flags, where) {
  if (flags == null) return [];
  if (!Array.isArray(flags)) fail('INVALID_CONTENT', `${where} 必须是字符串数组`);
  for (const f of flags) {
    if (typeof f !== 'string' || !f) fail('INVALID_CONTENT', `${where} 含非法旗标`);
  }
  return flags;
}

function assertOptionalClue(clue, where) {
  if (clue == null) return null;
  if (!isPlainObject(clue) || typeof clue.id !== 'string' || !clue.id || typeof clue.text !== 'string') {
    fail('INVALID_CONTENT', `${where} 的 clue 需形如 { id, text }`);
  }
  return clue;
}

function assertNewsArray(news, where) {
  if (news == null) return [];
  if (!Array.isArray(news) || news.some((n) => typeof n !== 'string')) {
    fail('INVALID_CONTENT', `${where} 的 news 必须是字符串数组`);
  }
  return news;
}

/**
 * 把一组增量施加到已 clone 的 state 上。
 * 返回实际生效的增量（已 clamp，只含非零项）：{ stats, macro, factions, bonds }。
 * 未知键会抛 INVALID_CONTENT。
 */
function applyDeltaMaps(next, payload) {
  const { effects, macro, factions, bonds } = payload;
  assertDeltaKeys(effects, STAT_KEYS, 'effects');
  assertDeltaKeys(macro, MACRO_KEYS, 'macro');
  assertDeltaKeys(factions, FACTION_KEYS, 'factions');
  assertDeltaKeys(bonds, NPC_KEYS, 'bonds');

  const changes = { stats: {}, macro: {}, factions: {}, bonds: {} };

  for (const key of STAT_KEYS) {
    const d = effects?.[key] ?? 0;
    if (!d) continue;
    const before = next.stats[key];
    const after = clampStatValue(before + d);
    next.stats[key] = after;
    if (after !== before) changes.stats[key] = after - before;
  }
  for (const key of MACRO_KEYS) {
    const d = macro?.[key] ?? 0;
    if (!d) continue;
    const before = next.macro[key];
    const after = clampMacroValue(key, before + d);
    next.macro[key] = after;
    if (after !== before) changes.macro[key] = after - before;
  }
  for (const key of FACTION_KEYS) {
    const d = factions?.[key] ?? 0;
    if (!d) continue;
    const before = next.factions[key];
    const after = clampStatValue(before + d);
    next.factions[key] = after;
    if (after !== before) changes.factions[key] = after - before;
  }
  for (const key of NPC_KEYS) {
    const d = bonds?.[key] ?? 0;
    if (!d) continue;
    const before = next.bonds[key];
    const after = clampStatValue(before + d);
    next.bonds[key] = after;
    if (after !== before) changes.bonds[key] = after - before;
  }
  return changes;
}

// ── createRun ───────────────────────────────────────────────────────────────

/**
 * 开一季：返回初始 state（纯 JSON）。
 * 初始 stats / macro / factions / bonds 来自 canon-brief §6；history 预置 turn 0 快照。
 * @param {{ playerName?: string }} [options]
 */
export function createRun({ playerName = DEFAULT_PLAYER_NAME } = {}) {
  const name = typeof playerName === 'string' && playerName.trim() ? playerName.trim().slice(0, 24) : DEFAULT_PLAYER_NAME;
  const firstEvent = eventForTurn(1);
  if (!firstEvent) throw simError('INVALID_CONTENT', '缺少第 1 旬事件（EVENTS 为空或 turn 不连续）');

  const state = {
    version: SAVE_VERSION,
    playerName: name,
    turn: 1,
    phase: 'event',
    actionsLeft: ACTIONS_PER_TURN,
    usedActions: [],
    stats: { ...INITIAL_STATS },
    macro: { ...INITIAL_MACRO },
    factions: { ...INITIAL_FACTIONS },
    bonds: { ...INITIAL_BONDS },
    flags: {},
    clues: [],
    journal: [],
    history: [{
      turn: 0,
      stats: { ...INITIAL_STATS },
      macro: { ...INITIAL_MACRO },
      factions: { ...INITIAL_FACTIONS },
      bonds: { ...INITIAL_BONDS },
    }],
    visits: Object.fromEntries(ACTION_IDS.map((id) => [id, 0])),
    currentEventId: firstEvent.id,
    endingId: null,
    endingTurn: null,
    lastNight: null,
  };
  return state;
}

// ── 读当前旬事 ──────────────────────────────────────────────────────────────

/**
 * 返回当前旬事事件对象（来自 content/events.js）。已结束（ended）时返回 null。
 * 若 state 处于 event 阶段却没有对应事件 → 抛 EVENT_NOT_FOUND。
 */
export function getCurrentEvent(state) {
  if (!state || state.phase === 'ended' || !state.currentEventId) return null;
  const event = EVENT_BY_ID.get(state.currentEventId);
  if (!event) {
    fail('EVENT_NOT_FOUND', `找不到事件「${state.currentEventId}」`);
  }
  if (event.turn !== state.turn) {
    fail('STATE_CORRUPT', `事件 ${event.id} 属于第 ${event.turn} 旬，但 state.turn 是 ${state.turn}`);
  }
  return event;
}

// ── chooseEventOption ───────────────────────────────────────────────────────

/**
 * 回应旬事（3 选 1）。
 * 校验：phase 必须为 'event'；optionId 必须存在于当前事件。
 * 应用 outcome 的 effects→stats / macro / factions / bonds / flags / news；
 * push journal（kind:'event'）；进入 phase:'action'，actionsLeft=2，usedActions=[]，
 * currentEventId=null。
 *
 * @returns {{ state: object, event: object, option: object, outcome: object,
 *             changes: { stats:object, macro:object, factions:object, bonds:object } }}
 * 抛错 code：INVALID_PHASE / INVALID_OPTION / EVENT_NOT_FOUND / STATE_CORRUPT / INVALID_CONTENT
 */
export function chooseEventOption(state, optionId) {
  if (!state || state.phase !== 'event') {
    fail('INVALID_PHASE', `只有旬事阶段（phase='event'）才能回应旬事；当前 phase='${state?.phase}'`);
  }
  const event = getCurrentEvent(state);
  if (!event) fail('EVENT_NOT_FOUND', '当前没有待回应的旬事');

  const option = Array.isArray(event.options) ? event.options.find((o) => o.id === optionId) : undefined;
  if (!option) {
    fail('INVALID_OPTION', `事件「${event.id}」没有选项「${optionId}」`, { eventId: event.id, optionId });
  }
  const outcome = option.outcome;
  if (!isPlainObject(outcome)) fail('INVALID_CONTENT', `事件 ${event.id} 选项 ${option.id} 缺少 outcome`);

  const flags = assertFlagList(outcome.flags, `event ${event.id}/${option.id} flags`);
  const news = assertNewsArray(outcome.news, `event ${event.id}/${option.id} news`);
  const clue = assertOptionalClue(outcome.clue, `event ${event.id}/${option.id}`);

  const next = clone(state);
  const changes = applyDeltaMaps(next, outcome);

  for (const flag of flags) next.flags[flag] = true;
  if (clue && !next.clues.some((c) => c.id === clue.id)) {
    next.clues.push({ id: clue.id, text: clue.text, turn: next.turn, source: event.id });
  }

  const journalEntry = {
    id: `evt-${state.turn}-${event.id}`,
    turn: state.turn,
    kind: 'event',
    icon: event.glyph ?? 'drop',
    kicker: `第 ${state.turn} 旬 · 旬事`,
    title: event.title,
    choice: option.label,
    text: outcome.text ?? '',
    outcomeTitle: outcome.title ?? '',
    changes: clone(changes),
    flags: [...flags],
    news: [...news],
    eventId: event.id,
    optionId: option.id,
  };

  next.journal = [...next.journal, journalEntry];
  next.phase = 'action';
  next.actionsLeft = ACTIONS_PER_TURN;
  next.usedActions = [];
  next.currentEventId = null;

  return { state: next, event, option, outcome, changes };
}

// ── useAction ───────────────────────────────────────────────────────────────

/**
 * 使用一盏心灯（一次行动）。只允许在 phase==='action'、actionsLeft>0、该动作本旬未用时调用。
 * home 行动必须给 options.target ∈ NPC_KEYS，另加 bonds[target] +12 与 wroteLetter_<target> 旗。
 * 返回 { state, action, receipt, changes }；receipt 里第一次到访会带 clue。
 *
 * 抛错 code：INVALID_PHASE / NO_ACTIONS_LEFT / INVALID_ACTION / ACTION_ALREADY_USED /
 *            MISSING_TARGET / INVALID_TARGET / INVALID_CONTENT
 */
export function useAction(state, actionId, options = {}) {
  if (!state || state.phase !== 'action') {
    fail('INVALID_PHASE', `只有心灯阶段（phase='action'）才能行动；当前 phase='${state?.phase}'`);
  }
  const action = ACTION_BY_ID.get(actionId);
  if (!action) {
    fail('INVALID_ACTION', `没有名为「${actionId}」的行动；可选：${ACTION_IDS.join(' / ')}`, { actionId });
  }
  if (state.actionsLeft <= 0) {
    fail('NO_ACTIONS_LEFT', `本旬 ${ACTIONS_PER_TURN} 盏心灯都已点完，请入夜。`);
  }
  if (state.usedActions.includes(actionId)) {
    fail('ACTION_ALREADY_USED', `「${action.name}」本旬已经做过一次；同一处一旬只去一次。`, { actionId });
  }

  const targeted = action.id === HOME_ACTION_ID || action.targeted === true;
  let target = null;
  let targetName = null;
  if (targeted) {
    if (options == null || typeof options !== 'object' || options.target === undefined || options.target === null || options.target === '') {
      fail('MISSING_TARGET', '「写一封回信」需要指定对象：useAction(state, "home", { target: "<npcId>" })，target 必须是 ' + NPC_KEYS.join(' / ') + ' 之一。');
    }
    if (!NPC_KEYS.includes(options.target)) {
      fail('INVALID_TARGET', `未知的回信对象「${options.target}」；target 必须是 ${NPC_KEYS.join(' / ')} 之一。`, { target: options.target });
    }
    target = options.target;
    targetName = NPC_META[target].label;
  }

  // 用一旬一次：action 数据里若有 effects 等键写错，这里会抛 INVALID_CONTENT。
  const flags = [...assertFlagList(action.flags, `action ${action.id} flags`)];
  if (targeted) flags.push(`wroteLetter_${target}`);

  const bondsExtra = { ...(action.bonds || {}) };
  if (targeted) bondsExtra[target] = (bondsExtra[target] ?? 0) + 12;

  const next = clone(state);
  const changes = applyDeltaMaps(next, {
    effects: action.effects || {},
    macro: action.macro || {},
    factions: action.factions || {},
    bonds: bondsExtra,
  });

  for (const flag of flags) next.flags[flag] = true;

  const prevVisits = next.visits[actionId] ?? 0;
  const firstVisit = prevVisits === 0;
  next.visits[actionId] = prevVisits + 1;

  const receipts = Array.isArray(action.receipts) && action.receipts.length > 0
    ? action.receipts
    : [action.summary ?? ''];
  const rawReceipt = receipts[Math.min(prevVisits, receipts.length - 1)] ?? '';
  let text = String(rawReceipt);
  if (targetName) text = text.replaceAll('{name}', targetName);

  // 第一次到访触发线索；已在 clues 里（例如别的来源）则不重复加。
  let clueAdded = null;
  if (action.clue && typeof action.clue === 'object' && action.clue.id && typeof action.clue.text === 'string') {
    if (!next.clues.some((c) => c.id === action.clue.id)) {
      clueAdded = { id: action.clue.id, text: action.clue.text, turn: state.turn, source: actionId };
      next.clues = [...next.clues, clueAdded];
    }
  }

  next.actionsLeft = state.actionsLeft - 1;
  next.usedActions = [...state.usedActions, actionId];

  const journalEntry = {
    id: `act-${state.turn}-${actionId}`,
    turn: state.turn,
    kind: 'action',
    icon: action.glyph ?? 'hand',
    kicker: `第 ${state.turn} 旬 · 心灯`,
    title: action.name,
    choice: action.verb ?? action.name,
    text,
    changes: clone(changes),
    flags: [...flags],
  };
  if (target) journalEntry.target = target;
  if (clueAdded) journalEntry.clue = { id: clueAdded.id, text: clueAdded.text };

  next.journal = [...next.journal, journalEntry];

  const receipt = {
    actionId,
    title: action.name,
    header: action.receiptHeader ?? '',
    text,
    changes: clone(changes),
    firstVisit,
  };
  if (target) {
    receipt.target = target;
    receipt.targetName = targetName;
  }
  if (clueAdded) receipt.clue = { id: clueAdded.id, text: clueAdded.text };

  return { state: next, action, receipt, changes };
}

// ── 旬末自动结算 ────────────────────────────────────────────────────────────
//
// 结算按「水 → 粮 → 灯价 → 就业 → 民生 → 心疲 → 心汐 → 界险 → 声望 → 五方」顺序
// 逐步施加，后面的项会读到前面已更新的数（因果链）。
// 每个指标把若干「因」聚合为一条 entry（用 detail 列出全部因，delta 是净值）；
// entries 超过 10 条时按 ENTRY_PRIORITY 保留前 10 条（changes 里仍有完整增量），
// 不足 5 条时补零增量的「持平」条目。report.news 1–3 条，全部由 turn/state 决定。

/** entries 的保留优先级（越靠前越重要）。 */
export const ENTRY_PRIORITY = Object.freeze([
  'water', 'food', 'prices', 'livelihood', 'burnout', 'trust', 'border',
  'jobs', 'standing', 'council', 'workers', 'merchants', 'wardens', 'healers',
]);

const STAT_LABEL = Object.fromEntries(STAT_KEYS.map((k) => [k, STAT_META[k].label]));
const MACRO_LABEL = Object.fromEntries(MACRO_KEYS.map((k) => [k, MACRO_META[k].label]));
const FACTION_LABEL = Object.fromEntries(FACTION_KEYS.map((k) => [k, FACTION_META[k].label]));

const ENTRY_KEY_TO_KIND = {
  ...Object.fromEntries(STAT_KEYS.map((k) => [k, 'stat'])),
  ...Object.fromEntries(MACRO_KEYS.map((k) => [k, 'macro'])),
  ...Object.fromEntries(FACTION_KEYS.map((k) => [k, 'faction'])),
};

function fmtDelta(delta) {
  return delta > 0 ? `+${delta}` : `−${Math.abs(delta)}`;
}

function pickPrimary(parts) {
  let primary = parts[0];
  for (const p of parts) if (Math.abs(p.delta) > Math.abs(primary.delta)) primary = p;
  return primary;
}

function buildEntry(kind, key, parts, actualDelta) {
  const primary = pickPrimary(parts);
  const detail = parts.map((p) => `${p.label} ${fmtDelta(p.delta)}`).join('，');
  return { key, kind, label: primary.label, delta: actualDelta, detail };
}

/** 每旬的天气/季候短讯（由 turn 决定）。 */
const TURN_NEWS = [
  '晚风初凉，滴井院的井绳收短了一指。',
  '回岸的信车进了城，车辙里都是赭红的土。',
  '市集的灯亮得比往常早，铃栈的价牌换了一轮。',
  '北风起，北哨的空炮响了三声，没有人受伤。',
  '泉议的门开了一整天，井约摊在桌上，茶换了三回。',
  '长昼白得发亮，风帆电站的叶片转得发烫。',
  '双月同辉，长夜节的灯从心塔一路亮到盐田。',
  '盐尘暴提前到了，能见度不足十步。',
  '盐雨落下来，是八十三日来头一场。',
  '回岸商队到了，驮铃响过铃栈的半条街。',
  '全城熄灯，只留心灯；风里有纸页翻动的声音。',
  '潮生祭的锣响了，停火约的墨迹等着最后落笔。',
];

/**
 * 旬末自动结算（纯函数，不推进回合、不校验 phase）。
 * @returns {{ state: object, entries: Array, news: string[], changes: object }}
 *   changes 是实际生效的增量（含 stats/macro/factions/bonds，仅非零）。
 */
export function computeSettlement(state) {
  const next = clone(state);
  const f = state.flags || {};
  const has = (k) => f[k] === true;
  const turn = state.turn;
  const late = turn >= 9;
  const mid = turn >= 5 && turn <= 8;
  const collected = []; // { entry }

  const pushEntry = (entry) => { collected.push(entry); return entry; };

  const applyStat = (key, parts) => {
    if (!parts.length) return null;
    const net = parts.reduce((a, p) => a + p.delta, 0);
    if (net === 0) return null;
    const before = next.stats[key];
    const after = clampStatValue(before + net);
    const actual = after - before;
    if (actual === 0) return null;
    next.stats[key] = after;
    const entry = buildEntry('stat', key, parts, actual);
    if (actual !== net) entry.detail = `${entry.detail}（触界，净 ${fmtDelta(net)}）`;
    pushEntry(entry);
    return actual;
  };

  const applyMacro = (key, parts) => {
    if (!parts.length) return null;
    const net = parts.reduce((a, p) => a + p.delta, 0);
    if (net === 0) return null;
    const before = next.macro[key];
    const after = clampMacroValue(key, before + net);
    const actual = after - before;
    if (actual === 0) return null;
    next.macro[key] = after;
    const entry = buildEntry('macro', key, parts, actual);
    if (actual !== net) entry.detail = `${entry.detail}（触界，净 ${fmtDelta(net)}）`;
    pushEntry(entry);
    return actual;
  };

  const applyFaction = (key, delta, reason) => {
    if (!delta) return null;
    const before = next.factions[key];
    const after = clampStatValue(before + delta);
    const actual = after - before;
    if (actual === 0) return null;
    next.factions[key] = after;
    pushEntry({
      key, kind: 'faction', label: `${FACTION_LABEL[key]}信任`, delta: actual, detail: reason,
    });
    return actual;
  };

  // 1) 水：母井蒸发（首旬 −1，中段 −2，末段 −3）；井约节水 / 荒池接雨 / 抢修潜流 +1；
  //    水位 <25 时「井底见泥」再 −1。
  {
    const parts = [{ label: '母井蒸发', delta: turn === 1 ? -1 : turn <= 8 ? -2 : -3 }];
    if (has('covenant_tiered')) parts.push({ label: '阶梯滴票节水', delta: 1 });
    if (has('covenant_assembly')) parts.push({ label: '公议轮灌节水', delta: 1 });
    if (has('rain_harvest')) parts.push({ label: '荒池接雨', delta: 1 });
    if (has('storm_grab')) parts.push({ label: '潜流抢修补水', delta: 1 });
    if (next.stats.water < 25) parts.push({ label: '井底见泥', delta: -1 });
    applyStat('water', parts);
  }

  // 2) 粮：粮仓消耗（−1 → −2 → −3 → −4）；晒场共厨 / 守仓 / 互市 / 抵押粮 / 盐雨补种 +1；
  //    缺水减产 −1；粮仓见底 −1。
  {
    const parts = [{ label: '粮仓消耗', delta: turn === 1 ? -1 : turn <= 4 ? -2 : turn <= 8 ? -3 : -4 }];
    if (has('sunyard_coop')) parts.push({ label: '晒场共厨', delta: 1 });
    if (has('sunyard_saved')) parts.push({ label: '晒场复灶', delta: 1 });
    if (has('border_market')) parts.push({ label: '砾洲互市粮', delta: 1 });
    if (has('grain_pledge')) parts.push({ label: '抵押粮入仓', delta: 1 });
    if (has('rain_sow')) parts.push({ label: '盐雨补种', delta: 1 });
    if (next.stats.water < 25) parts.push({ label: '缺水减产', delta: -1 });
    if (next.stats.food < 30) parts.push({ label: '粮仓见底', delta: -1 });
    applyStat('food', parts);
  }

  // 3) 灯价：季初不涨 → 中段 +1 → 末段 +2；水粮紧 / 灯债重 / 「灯价预期」各 +1；
  //    账本公开（ledger_open / ledger_people）或阶梯滴票 −1。
  {
    const parts = [{ label: '灯价上涨', delta: turn === 1 ? 0 : turn <= 8 ? 1 : 2 }];
    if (next.stats.water < 30 || next.stats.food < 35) parts.push({ label: '水粮涨价', delta: 1 });
    if (next.macro.debt >= 75) parts.push({ label: '灯债推价', delta: 1 });
    if (next.macro.prices >= 145) parts.push({ label: '灯价预期走俏', delta: 1 });
    if (has('ledger_open') || has('ledger_people')) parts.push({ label: '账本见光压价', delta: -1 });
    if (has('covenant_tiered')) parts.push({ label: '阶梯滴票稳价', delta: -1 });
    applyMacro('prices', parts);
  }

  // 4) 有工率：晒场共厨 / 守场 / 互市 / 街坊共审 +1；商团接管 / 卖场 −1；中段 −1、末段再 −1；
  //    灯价 ≥145 时铺面关张 −1。
  {
    const parts = [];
    if (has('sunyard_coop')) parts.push({ label: '晒场共厨增工', delta: 1 });
    if (has('sunyard_saved')) parts.push({ label: '晒场复灶增工', delta: 1 });
    if (has('border_market')) parts.push({ label: '互市开张增工', delta: 1 });
    if (has('ledger_people')) parts.push({ label: '街坊共审增工', delta: 1 });
    if (has('debt_takeover')) parts.push({ label: '商团接管减工', delta: -1 });
    if (has('sunyard_sold')) parts.push({ label: '最后一锅盐', delta: -1 });
    if (turn >= 5) parts.push({ label: '季末岗位收缩', delta: -1 });
    if (late) parts.push({ label: '秋风又紧一层', delta: -1 });
    if (next.macro.prices >= 145) parts.push({ label: '铺面关张', delta: -1 });
    applyMacro('jobs', parts);
  }

  // 5) 民生：枯橙季的日常消耗（首旬 −1，之后 −2 → −3），再按有工率 / 灯价 / 食足 / 水位漂移。
  //    负因最多取 2 条、正因最多取 2 条，避免雪崩式滚雪球。
  {
    const parts = [{ label: '日子消耗', delta: turn === 1 ? -1 : turn <= 4 ? -1 : -2 }];
    if (next.macro.jobs <= 49) parts.push({ label: '有工率低落', delta: -1 });
    if (next.macro.prices >= 140) parts.push({ label: '灯价压垮日子', delta: -1 });
    if (next.stats.food < 30) parts.push({ label: '缺粮拖累民生', delta: -1 });
    if (next.stats.water < 25) parts.push({ label: '缺水拖累民生', delta: -1 });
    if (next.macro.jobs >= 60 && next.macro.prices <= 128) parts.push({ label: '有工有价，日子回稳', delta: 1 });
    if (next.stats.food >= 60 && next.stats.water >= 36) parts.push({ label: '粮水有余，日子回稳', delta: 1 });
    if (has('ledger_people')) parts.push({ label: '共审稳住日子', delta: 1 });
    const rest = parts.slice(1);
    const negatives = rest.filter((p) => p.delta < 0).slice(0, 2);
    const positives = rest.filter((p) => p.delta > 0).slice(0, 2);
    applyStat('livelihood', [parts[0], ...negatives, ...positives]);
  }

  // 6) 心疲：枯橙季的累积（+2 → +3 → +4 → +5）；灯价 / 缺水 / 界险 / 低心汐各 +1；
  //    心汐 ≥85 可托底 −1；cool_night / little_lights / ledger_people / power_care 各 −1（最多 −2）。
  {
    const parts = [{ label: '长季积疲', delta: turn === 1 ? 2 : turn <= 4 ? 3 : turn <= 8 ? 4 : 5 }];
    if (next.macro.prices >= 140) parts.push({ label: '灯价压心', delta: 1 });
    if (next.stats.water < 25) parts.push({ label: '缺水熬人', delta: 1 });
    if (next.stats.border >= 55) parts.push({ label: '北风压心', delta: 1 });
    if (next.stats.trust < 45) parts.push({ label: '无处分说', delta: 1 });
    const relief = [];
    if (next.stats.trust >= 85) relief.push({ label: '心汐托底', delta: -1 });
    if (has('cool_night')) relief.push({ label: '共享凉夜', delta: -1 });
    if (has('little_lights')) relief.push({ label: '无名灯暖', delta: -1 });
    if (has('ledger_people')) relief.push({ label: '账本共审', delta: -1 });
    if (has('power_care')) relief.push({ label: '心塔有灯', delta: -1 });
    applyStat('burnout', [...parts, ...relief.slice(0, 2)]);
  }

  // 7) 心汐：枯橙季的日常磨损（−2 → −3 → −4 → −5），再由日子、水线、灯价、心疲、界险、账本推拉。
  //    负因最多 3 条、正因最多 2 条。
  {
    const parts = [{ label: '枯橙季磨损', delta: turn === 1 ? -2 : turn <= 4 ? -3 : turn <= 8 ? -4 : -5 }];
    if (next.stats.livelihood < 55) parts.push({ label: '日子还紧', delta: -1 });
    if (next.stats.water < 36) parts.push({ label: '水线未稳', delta: -1 });
    if (next.macro.prices >= 128) parts.push({ label: '灯价离心', delta: -1 });
    if (next.stats.burnout >= 40) parts.push({ label: '心疲拖累心汐', delta: -1 });
    if (next.stats.border >= 52) parts.push({ label: '北风离心', delta: -1 });
    if (turn >= 11 && !(has('ledger_open') || has('ledger_people'))) parts.push({ label: '账未摊开', delta: -1 });
    if (next.stats.livelihood >= 60 && next.macro.prices <= 130 && next.stats.burnout <= 40) {
      parts.push({ label: '日子回暖，心汐回升', delta: 1 });
    }
    if (has('ledger_open') || has('ledger_people')) parts.push({ label: '账本见光', delta: 1 });
    if (has('covenant_assembly')) parts.push({ label: '全城公议', delta: 1 });
    const rest = parts.slice(1);
    const negatives = rest.filter((p) => p.delta < 0).slice(0, 3);
    const positives = rest.filter((p) => p.delta > 0).slice(0, 2);
    applyStat('trust', [parts[0], ...negatives, ...positives]);
  }

  // 8) 界险：强硬线 / 抢修 +1；和谈 / 让水 / 风门 / 互市 −1；缺水与末段风紧再 +1。
  {
    const parts = [];
    if (has('north_firm')) parts.push({ label: '北线强硬', delta: 1 });
    if (has('storm_grab')) parts.push({ label: '风沙抢修', delta: 1 });
    if (has('north_shared')) parts.push({ label: '和谈余温', delta: -1 });
    if (has('north_water')) parts.push({ label: '让水三成', delta: -1 });
    if (has('storm_shelter')) parts.push({ label: '风门留人', delta: -1 });
    if (has('border_market')) parts.push({ label: '互市开', delta: -1 });
    if (next.stats.water < 25) parts.push({ label: '争水起风', delta: 1 });
    if (late && next.stats.border >= 52) parts.push({ label: '季末风紧', delta: 1 });
    applyStat('border', parts);
  }

  // 9) 声望：季中起「看客也会倦」−1；三事与心汐都好 +1；信任崩 / 民生崩 −1。
  {
    const parts = [];
    if (turn >= 5) parts.push({ label: '一季将半，看客也倦', delta: -1 });
    if (next.stats.trust >= 80 && next.stats.water >= 36 && next.stats.livelihood >= 50) {
      parts.push({ label: '众望渐起', delta: 1 });
    }
    if (next.stats.trust < 45 || next.stats.livelihood < 38 || next.stats.water < 22) parts.push({ label: '声望受损', delta: -1 });
    applyStat('standing', parts);
  }

  // 10) 五方信任：每旬按各自关注点小幅漂移（±1），事件/行动仍是主要来源。
  {
    // 泉议：水位 / 秩序 / 声望。
    if (next.stats.water >= 36 && next.stats.border <= 52) applyFaction('council', 1, '水位稳、界碑安，泉议称许。');
    else if (next.stats.water < 25 || next.stats.border >= 58) applyFaction('council', -1, '水线低、界风紧，泉议皱眉。');

    // 晒场工盟：有工率 / 民生 / 物价。
    if (next.macro.jobs >= 58 && next.macro.prices <= 132) applyFaction('workers', 1, '有工可做、灯价还付得起，工盟记这一笔。');
    else if (next.macro.jobs < 55 || next.macro.prices >= 140) applyFaction('workers', -1, '工少价高，工盟的耳朵压了下去。');

    // 回岸商团：物价 / 灯债压力 / 界线稳定。
    if (next.macro.prices <= 128 && next.macro.debt < 75 && next.stats.border < 56) applyFaction('merchants', 1, '价稳、债缓、界线安静，商团点了点头。');
    else if (next.macro.debt >= 80 || next.macro.prices >= 140) applyFaction('merchants', -1, '债重价高，商团把算盘收了起来。');

    // 北哨：界险 / 停火约 / 旧伤。
    if (next.stats.border <= 42) applyFaction('wardens', 1, '界碑边安静，北哨的旗垂了一角。');
    else if (next.stats.border >= 54) applyFaction('wardens', -1, '风声又紧了，北哨的夜里多了几班哨。');

    // 聆心院：心汐 / 心疲 / 被照护的人。
    if (next.stats.trust >= 60 && next.stats.burnout <= 42) applyFaction('healers', 1, '心汐尚暖，心塔的灯也稳。');
    else if (next.stats.burnout >= 60 || next.stats.trust < 48) applyFaction('healers', -1, '心疲难支，聆心院接不住每一句话。');
  }

  // ── 组装 entries：按优先级截到 10 条；不足 5 条补「持平」条目 ──────────────
  let entries = [...collected];
  if (entries.length > 10) {
    const rank = (key) => {
      const i = ENTRY_PRIORITY.indexOf(key);
      return i === -1 ? 999 : i;
    };
    entries = [...entries].sort((a, b) => rank(a.key) - rank(b.key)).slice(0, 10);
  }
  if (entries.length < 5) {
    const present = new Set(entries.map((e) => e.key));
    const fillers = ['water', 'food', 'prices', 'livelihood', 'burnout', 'trust', 'border', 'standing'];
    for (const key of fillers) {
      if (entries.length >= 5) break;
      if (present.has(key)) continue;
      entries.push({
        key, kind: 'stat', label: `${STAT_LABEL[key]}持平`, delta: 0,
        detail: '这一项本旬没有变化。',
      });
      present.add(key);
    }
  }

  // ── changes：完整实际增量（不因 entries 截断而丢失）───────────────────────
  const changes = { stats: {}, macro: {}, factions: {}, bonds: {} };
  for (const key of STAT_KEYS) {
    const d = next.stats[key] - state.stats[key];
    if (d !== 0) changes.stats[key] = d;
  }
  for (const key of MACRO_KEYS) {
    const d = next.macro[key] - state.macro[key];
    if (d !== 0) changes.macro[key] = d;
  }
  for (const key of FACTION_KEYS) {
    const d = next.factions[key] - state.factions[key];
    if (d !== 0) changes.factions[key] = d;
  }
  for (const key of NPC_KEYS) {
    const d = next.bonds[key] - state.bonds[key];
    if (d !== 0) changes.bonds[key] = d;
  }

  const news = buildSettlementNews(next);
  return { state: next, entries, news, changes };
}

/**
 * 旬末短讯：1–3 条，全部由 turn / state 决定（无随机）。
 * ① 季候一句（TURN_NEWS，由 turn 决定）
 * ② 状态头条（按最紧的那件事）
 * ③ 旗标回声（如果有值得写进旬报的旗）
 */
export function buildSettlementNews(state) {
  const s = state.stats;
  const m = state.macro;
  const f = state.flags || {};
  const has = (k) => f[k] === true;
  const news = [];

  const weather = TURN_NEWS[Math.max(0, Math.min(MAX_TURNS - 1, state.turn - 1))];
  news.push(`《盐垭旬报》· 第 ${state.turn} 旬：${weather}`);

  // 状态头条：按最紧的那件事（固定优先级，不随机）
  if (s.border >= 58) {
    news.push(`界碑两侧的哨灯一夜没熄；北哨把巡线加到了两班。`);
  } else if (m.prices >= 145) {
    news.push(`灯价指数报 ${m.prices}，街市灯油一日三改价，盐藻饼跟着涨了半铢。`);
  } else if (s.water <= 26) {
    news.push(`母井水位报 ${s.water}，滴井院把取水时辰又提前了一刻。`);
  } else if (s.burnout >= 62) {
    news.push(`心塔的长明灯亮到后半夜，共感席上有人坐着坐着就不说话了。`);
  } else if (s.livelihood <= 36) {
    news.push(`街市冷清，晒场的盐藻饼一天一个价，灯所门口排起了队。`);
  } else if (m.debt >= 82) {
    news.push(`灯所门前贴出了延期兑付的告示，回岸清算所的人又进了铃栈。`);
  } else if (m.prices >= 132) {
    news.push(`灯价指数报 ${m.prices}，铃栈的价牌又换了一轮；有工率 ${m.jobs}%。`);
  } else if (s.water < 36) {
    news.push(`母井水位报 ${s.water}，取水的人比上旬多站了一会儿；灯价 ${m.prices}。`);
  } else {
    news.push(`灯价指数报 ${m.prices}，有工率 ${m.jobs}%；盐垭又过了一旬。`);
  }

  // 旗标回声：按最近的、最显眼的旗挑一句（固定优先级）。
  const flagLines = [];
  if (has('tide_covenant')) flagLines.push('《共潮约》贴在泉议的门楣上，墨还没干。');
  else if (has('hold_home')) flagLines.push('北哨的灯又添了一盏；守夜的人说，先看住自己的门。');
  else if (has('tide_vote')) flagLines.push('潮生祭的票箱抬到泉议门口，队伍绕了半条街。');
  if (has('ledger_open') || has('ledger_people')) flagLines.push('灯所门前贴出了新账，识字的人念给不识字的人听。');
  else if (has('ledger_sealed')) flagLines.push('灯所的账本被封进了铁匣，街市上议论纷纷。');
  if (has('border_market')) flagLines.push('砾洲的驮队过了界岭，铃铛声一直响到铃栈。');
  else if (has('north_shared') || has('north_water')) flagLines.push('北哨的旗收了一角，界碑边多了一壶盐茶。');
  else if (has('north_firm')) flagLines.push('北哨的望风台添了岗，界碑边的风一阵紧过一阵。');
  if (has('little_lights')) flagLines.push('双月之后，街巷的窗台还留着没灭的小灯。');
  else if (has('cool_night')) flagLines.push('心塔的凉夜席还没撤，夜里有人在那儿坐到很晚。');
  else if (has('covenant_tiered')) flagLines.push('阶梯滴票头一天施行，滴井院的队伍排队时辰短了半刻。');

  if (flagLines.length && news.length < 3) news.push(flagLines[0]);

  return news.slice(0, 3);
}

// ── settleTurn ──────────────────────────────────────────────────────────────

/**
 * 入夜结算：只允许 phase==='action' && actionsLeft===0 时调用。
 * 执行自动结算 → 写 report → push night journal → push history 快照 → lastNight=report。
 * turn<12：turn++、currentEventId=下一旬事件、phase='event'、actionsLeft=2、usedActions=[]。
 * turn===12：phase='ended'、endingId=resolveEnding(state)、endingTurn=12、currentEventId=null。
 * 返回 { state, report }。
 * 抛错 code：INVALID_PHASE / ACTIONS_REMAIN
 */
export function settleTurn(state) {
  if (!state || state.phase !== 'action') {
    fail('INVALID_PHASE', `只有心灯阶段（phase='action'）才能入夜；当前 phase='${state?.phase}'`);
  }
  if (state.actionsLeft !== 0) {
    fail('ACTIONS_REMAIN', `还有 ${state.actionsLeft} 盏心灯没点完；必须用完 ${ACTIONS_PER_TURN} 次行动才能入夜。`);
  }

  const beforeSnapshot = snapshotOf(state);
  const settlement = computeSettlement(state);
  const next = settlement.state;
  const { entries, news } = settlement;

  const afterSnapshot = snapshotOf(next);
  const report = {
    turn: state.turn,
    entries: clone(entries),
    before: beforeSnapshot,
    after: afterSnapshot,
    news: [...news],
  };
  next.lastNight = clone(report);

  // 夜账 journal
  const parts = entries.filter((e) => e.delta !== 0).slice(0, 6)
    .map((e) => `${e.label} ${fmtDelta(e.delta)}`);
  const nightJournal = {
    id: `night-${state.turn}`,
    turn: state.turn,
    kind: 'night',
    icon: 'moon',
    kicker: `第 ${state.turn} 旬 · 夜账`,
    title: `第 ${state.turn} 旬 · 入夜`,
    choice: '收拢心灯 · 入夜',
    text: parts.length
      ? `灯熄之后，盐垭自己算了一笔账：${parts.join('，')}${entries.filter((e) => e.delta !== 0).length > 6 ? '……' : '。'}`
      : '灯熄之后，盐垭安静地过了一夜。',
    changes: clone(settlement.changes),
    entries: clone(entries),
    news: [...news],
  };
  next.journal = [...next.journal, nightJournal];

  // history 快照（每次入夜后 push）
  next.history = [...next.history, afterSnapshot];

  if (state.turn < MAX_TURNS) {
    const nextTurn = state.turn + 1;
    const nextEvent = eventForTurn(nextTurn);
    if (!nextEvent) fail('INVALID_CONTENT', `缺少第 ${nextTurn} 旬事件，无法推进回合`);
    next.turn = nextTurn;
    next.currentEventId = nextEvent.id;
    next.phase = 'event';
    next.actionsLeft = ACTIONS_PER_TURN;
    next.usedActions = [];
    next.endingId = null;
    next.endingTurn = null;
  } else {
    next.phase = 'ended';
    next.currentEventId = null;
    next.endingTurn = state.turn;
    next.endingId = resolveEnding(next);
    next.endingTurn = state.turn;
  }

  return { state: next, report };
}

// ── getDerived ──────────────────────────────────────────────────────────────

/**
 * 给 UI 的派生视图：statuses（7 项 stat + 3 项 macro 的 {label,tone,text,...}）、
 * 一句话 description、canSettle、currentEventId、endingId，以及 factions/bonds/trials/warnings 等。
 * 纯读，不修改 state。
 */
export function getDerived(state) {
  const statuses = { ...describeAllStats(state), ...describeAllMacros(state) };
  return {
    statuses,
    description: describeState(state),
    canSettle: state.phase === 'action' && state.actionsLeft === 0,
    currentEventId: state.currentEventId,
    endingId: state.endingId,
    phase: state.phase,
    turn: state.turn,
    actionsLeft: state.actionsLeft,
    usedActions: [...state.usedActions],
    factions: describeFactions(state),
    bonds: describeBonds(state),
    trials: describeTrials(state),
    warnings: collectWarnings(state),
    phaseText: describePhase(state),
    endingName: state.endingId ? (ENDING_META[state.endingId]?.name ?? null) : null,
  };
}

// ── hydrateRun ──────────────────────────────────────────────────────────────

function readBoundedMap(obj, keys, bounds) {
  if (!isPlainObject(obj)) return null;
  const out = {};
  for (const key of keys) {
    const v = obj[key];
    if (!isInt(v)) return null;
    const b = Array.isArray(bounds) ? bounds : (typeof bounds === 'number' ? [0, bounds] : bounds[key]);
    if (!b) return null;
    if (v < b[0] || v > b[1]) return null;
    out[key] = v;
  }
  return out;
}

const STAT_BOUNDS_ARR = [0, 100];
const MACRO_BOUNDS_ARR = { prices: [40, 200], jobs: [0, 100], debt: [0, 100] };
const FACTION_BOUNDS_ARR = [0, 100];
const BOND_BOUNDS_ARR = [0, 100];

function readSnapshot(snap, expectedTurn) {
  if (!isPlainObject(snap) || snap.turn !== expectedTurn) return null;
  const stats = readBoundedMap(snap.stats, STAT_KEYS, STAT_BOUNDS_ARR);
  const macro = readBoundedMap(snap.macro, MACRO_KEYS, MACRO_BOUNDS_ARR);
  const factions = readBoundedMap(snap.factions, FACTION_KEYS, FACTION_BOUNDS_ARR);
  const bonds = readBoundedMap(snap.bonds, NPC_KEYS, BOND_BOUNDS_ARR);
  if (!stats || !macro || !factions || !bonds) return null;
  return { turn: expectedTurn, stats, macro, factions, bonds };
}

function sameMaps(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

function readEntries(entries) {
  if (!Array.isArray(entries) || entries.length < 5 || entries.length > 10) return null;
  const out = [];
  for (const e of entries) {
    if (!isPlainObject(e)) return null;
    if (typeof e.key !== 'string' || typeof e.label !== 'string') return null;
    if (!['stat', 'macro', 'faction', 'bond'].includes(e.kind)) return null;
    if (typeof e.delta !== 'number' || !Number.isFinite(e.delta)) return null;
    out.push(clone(e));
  }
  return out;
}

function readReport(report, turn, phase) {
  if (!isPlainObject(report)) return null;
  const expectedTurn = phase === 'ended' ? turn : turn - 1;
  if (report.turn !== expectedTurn) return null;
  const entries = readEntries(report.entries);
  if (!entries) return null;
  if (!Array.isArray(report.news) || report.news.length < 1 || report.news.length > 3) return null;
  if (report.news.some((n) => typeof n !== 'string' || !n)) return null;
  const before = readSnapshot(report.before, report.turn);
  const after = readSnapshot(report.after, report.turn);
  if (!before || !after) return null;
  const out = clone(report);
  out.entries = entries;
  out.before = before;
  out.after = after;
  out.news = [...report.news];
  return out;
}

/**
 * 读取 / 校验存档（用于 localStorage 里读出的 JSON）。**永不抛错**：
 *  - 接受 object 或 JSON 字符串；
 *  - 损坏 / 版本不符 / 关键字段缺失或越界 / 回合不变量不成立 / endingId 与重算不符 → 返回 null；
 *  - 可选字段缺失（playerName / flags / clues / journal / visits / lastNight）会补默认；
 *  - 返回的是一个全新的规范化 state（不会修改入参）。
 */
export function hydrateRun(raw) {
  let data = raw;
  if (typeof data === 'string') {
    try { data = JSON.parse(data); } catch { return null; }
  }
  if (!isPlainObject(data)) return null;
  if (data.version !== SAVE_VERSION) return null;

  const turn = data.turn;
  if (!isInt(turn) || turn < 1 || turn > MAX_TURNS) return null;

  const phase = data.phase;
  if (!['event', 'action', 'ended'].includes(phase)) return null;

  const stats = readBoundedMap(data.stats, STAT_KEYS, STAT_BOUNDS_ARR);
  const macro = readBoundedMap(data.macro, MACRO_KEYS, MACRO_BOUNDS_ARR);
  const factions = readBoundedMap(data.factions, FACTION_KEYS, FACTION_BOUNDS_ARR);
  const bonds = readBoundedMap(data.bonds, NPC_KEYS, BOND_BOUNDS_ARR);
  if (!stats || !macro || !factions || !bonds) return null;

  const actionsLeft = data.actionsLeft;
  if (!isInt(actionsLeft) || actionsLeft < 0 || actionsLeft > ACTIONS_PER_TURN) return null;

  if (!Array.isArray(data.usedActions) || data.usedActions.length > ACTIONS_PER_TURN) return null;
  if (new Set(data.usedActions).size !== data.usedActions.length) return null;
  if (!data.usedActions.every((a) => ACTION_IDS.includes(a))) return null;
  const usedActions = [...data.usedActions];

  // phase 与 actionsLeft / usedActions 的对应不变量
  if (phase === 'event') {
    if (actionsLeft !== ACTIONS_PER_TURN || usedActions.length !== 0) return null;
  } else if (phase === 'action') {
    if (actionsLeft !== ACTIONS_PER_TURN - usedActions.length) return null;
  } else {
    if (actionsLeft !== 0 || usedActions.length !== ACTIONS_PER_TURN) return null;
  }

  // flags
  let flags = {};
  if (data.flags !== undefined) {
    if (!isPlainObject(data.flags)) return null;
    for (const [k, v] of Object.entries(data.flags)) {
      if (typeof v !== 'boolean') return null;
      if (v === true) flags[k] = true;
    }
  }

  // clues
  let clues = [];
  if (data.clues !== undefined) {
    if (!Array.isArray(data.clues)) return null;
    for (const c of data.clues) {
      if (!isPlainObject(c) || typeof c.id !== 'string' || !c.id || typeof c.text !== 'string') return null;
      const cturn = c.turn === undefined ? turn : c.turn;
      if (!isInt(cturn) || cturn < 1 || cturn > MAX_TURNS) return null;
      clues.push({
        id: c.id,
        text: c.text,
        turn: cturn,
        source: typeof c.source === 'string' ? c.source : 'unknown',
      });
    }
  }

  // journal
  let journal = [];
  if (data.journal !== undefined) {
    if (!Array.isArray(data.journal)) return null;
    const ids = new Set();
    for (const j of data.journal) {
      if (!isPlainObject(j)) return null;
      if (typeof j.id !== 'string' || !j.id || ids.has(j.id)) return null;
      ids.add(j.id);
      if (!isInt(j.turn) || j.turn < 1 || j.turn > MAX_TURNS) return null;
      if (!['event', 'action', 'night'].includes(j.kind)) return null;
      if (typeof j.text !== 'string') return null;
      journal.push(clone(j));
    }
  }

  // history：初始 turn 0 快照 + 每次入夜快照
  if (!Array.isArray(data.history)) return null;
  const expectedHistoryLen = phase === 'ended' ? turn + 1 : turn;
  if (data.history.length !== expectedHistoryLen) return null;
  const history = [];
  for (let i = 0; i < data.history.length; i += 1) {
    const snap = readSnapshot(data.history[i], i);
    if (!snap) return null;
    history.push(snap);
  }
  // 初始快照必须是 canon 起始值（防篡改/串档）
  if (!sameMaps(history[0].stats, INITIAL_STATS)
    || !sameMaps(history[0].macro, INITIAL_MACRO)
    || !sameMaps(history[0].factions, INITIAL_FACTIONS)
    || !sameMaps(history[0].bonds, INITIAL_BONDS)) return null;

  // visits
  const visits = Object.fromEntries(ACTION_IDS.map((id) => [id, 0]));
  if (data.visits !== undefined) {
    if (!isPlainObject(data.visits)) return null;
    for (const id of ACTION_IDS) {
      const v = data.visits[id] === undefined ? 0 : data.visits[id];
      if (!isInt(v) || v < 0 || v > MAX_TURNS * 2) return null;
      visits[id] = v;
    }
  }

  // currentEventId 与 phase
  let currentEventId = null;
  if (phase === 'event') {
    const ev = eventForTurn(turn);
    if (!ev || data.currentEventId !== ev.id) return null;
    currentEventId = ev.id;
  } else if (data.currentEventId !== null && data.currentEventId !== undefined) {
    return null;
  }

  // endingId / endingTurn 与 phase
  let endingId = null;
  let endingTurn = null;
  if (phase === 'ended') {
    if (!ENDING_IDS.includes(data.endingId)) return null;
    if (data.endingTurn !== turn) return null;
    const recomputed = resolveEnding({ stats, macro, flags, factions, bonds });
    if (recomputed !== data.endingId) return null;
    endingId = data.endingId;
    endingTurn = turn;
  } else if (data.endingId != null || data.endingTurn != null) {
    return null;
  }

  // lastNight
  let lastNight = null;
  if (turn === 1) {
    if (data.lastNight != null) return null;
  } else {
    if (data.lastNight == null) return null;
    lastNight = readReport(data.lastNight, turn, phase);
    if (!lastNight) return null;
    // report.after 必须等于对应 turn 的 history 快照
    const snap = history[lastNight.turn];
    if (!snap || !sameMaps(snap, lastNight.after)) return null;
    // 若存档带了该旬夜账（journal 可选，但有则必须自洽）：before + changes == after
    const nightEntry = journal.find((j) => j.kind === 'night' && j.turn === lastNight.turn);
    if (nightEntry && isPlainObject(nightEntry.changes)) {
      const ch = nightEntry.changes;
      for (const key of STAT_KEYS) {
        if ((lastNight.before.stats[key] ?? 0) + (ch.stats?.[key] ?? 0) !== lastNight.after.stats[key]) return null;
      }
      for (const key of MACRO_KEYS) {
        if ((lastNight.before.macro[key] ?? 0) + (ch.macro?.[key] ?? 0) !== lastNight.after.macro[key]) return null;
      }
      for (const key of FACTION_KEYS) {
        if ((lastNight.before.factions[key] ?? 0) + (ch.factions?.[key] ?? 0) !== lastNight.after.factions[key]) return null;
      }
      for (const key of NPC_KEYS) {
        if ((lastNight.before.bonds[key] ?? 0) + (ch.bonds?.[key] ?? 0) !== lastNight.after.bonds[key]) return null;
      }
    }
  }
  if (phase === 'ended') {
    // 结局时当下数值必须等于最后一张 history 快照
    const last = history[history.length - 1];
    if (!sameMaps(last.stats, stats) || !sameMaps(last.macro, macro)
      || !sameMaps(last.factions, factions) || !sameMaps(last.bonds, bonds)) return null;
  }

  const playerName = data.playerName === undefined
    ? DEFAULT_PLAYER_NAME
    : (typeof data.playerName === 'string' && data.playerName.trim()
      ? data.playerName.trim().slice(0, 24)
      : null);
  if (playerName === null) return null;

  return {
    version: SAVE_VERSION,
    playerName,
    turn,
    phase,
    actionsLeft,
    usedActions,
    stats,
    macro,
    factions,
    bonds,
    flags,
    clues,
    journal,
    history,
    visits,
    currentEventId,
    endingId,
    endingTurn,
    lastNight,
  };
}

// ── 内容数据一致性校验（开发/测试用；不影响运行）────────────────────────────

/**
 * 校验 events / actions 数据结构（键合法、选项数、turn 连续、唯一 id 等）。
 * @returns {{ ok: boolean, errors: string[] }}
 */
export function validateGameData({ events = EVENTS, actions = ACTIONS } = {}) {
  const errors = [];
  const err = (m) => errors.push(m);
  const num = (v) => typeof v === 'number' && Number.isFinite(v);

  if (!Array.isArray(events)) {
    err('EVENTS 不是数组');
  } else {
    if (events.length !== MAX_TURNS) err(`EVENTS 应有 ${MAX_TURNS} 条，实际 ${events.length}`);
    const ids = new Set();
    const turns = new Set();
    for (let i = 0; i < events.length; i += 1) {
      const ev = events[i];
      const at = `EVENTS[${i}]`;
      if (!isPlainObject(ev)) { err(`${at} 不是对象`); continue; }
      if (typeof ev.id !== 'string' || !ev.id) err(`${at}.id 缺失`);
      else if (ids.has(ev.id)) err(`EVENTS 有重复 id：${ev.id}`);
      else ids.add(ev.id);
      if (!isInt(ev.turn) || ev.turn < 1 || ev.turn > MAX_TURNS) err(`${at}.turn 非法：${ev.turn}`);
      else if (turns.has(ev.turn)) err(`EVENTS 有重复 turn：${ev.turn}`);
      else turns.add(ev.turn);
      if (typeof ev.title !== 'string' || !ev.title) err(`${at}.title 缺失`);
      if (!Array.isArray(ev.options) || ev.options.length !== 3) {
        err(`${at} 应有恰好 3 个选项，实际 ${ev.options?.length}`);
        continue;
      }
      const optIds = new Set();
      for (let j = 0; j < ev.options.length; j += 1) {
        const opt = ev.options[j];
        const oat = `${at}.options[${j}]`;
        if (!isPlainObject(opt)) { err(`${oat} 不是对象`); continue; }
        if (typeof opt.id !== 'string' || !opt.id) err(`${oat}.id 缺失`);
        else if (optIds.has(opt.id)) err(`${oat}.id 在事件内重复：${opt.id}`);
        else optIds.add(opt.id);
        if (typeof opt.label !== 'string' || !opt.label) err(`${oat}.label 缺失`);
        const o = opt.outcome;
        if (!isPlainObject(o)) { err(`${oat}.outcome 缺失`); continue; }
        if (typeof o.title !== 'string' || !o.title) err(`${oat}.outcome.title 缺失`);
        if (typeof o.text !== 'string' || !o.text) err(`${oat}.outcome.text 缺失`);
        for (const [field, allowed] of [
          ['effects', STAT_KEYS], ['macro', MACRO_KEYS], ['factions', FACTION_KEYS], ['bonds', NPC_KEYS],
        ]) {
          const map = o[field];
          if (map === undefined) { err(`${oat}.outcome.${field} 缺失`); continue; }
          if (!isPlainObject(map)) { err(`${oat}.outcome.${field} 不是对象`); continue; }
          for (const [k, v] of Object.entries(map)) {
            if (!allowed.includes(k)) err(`${oat}.outcome.${field} 含未知键 ${k}`);
            if (!num(v)) err(`${oat}.outcome.${field}.${k} 不是数字`);
          }
        }
        if (!Array.isArray(o.flags)) err(`${oat}.outcome.flags 必须是数组`);
        else if (o.flags.some((x) => typeof x !== 'string' || !x)) err(`${oat}.outcome.flags 含非法项`);
        if (o.news !== undefined && (!Array.isArray(o.news) || o.news.some((x) => typeof x !== 'string'))) {
          err(`${oat}.outcome.news 必须是字符串数组`);
        }
        if (o.clue != null && !(isPlainObject(o.clue) && typeof o.clue.id === 'string' && typeof o.clue.text === 'string')) {
          err(`${oat}.outcome.clue 需形如 { id, text }`);
        }
      }
    }
    for (let t = 1; t <= MAX_TURNS; t += 1) if (!turns.has(t)) err(`EVENTS 缺少 turn ${t} 的事件`);
    // 终局三旗必须存在
    const allFlags = new Set(events.flatMap((e) => (e?.options ?? []).flatMap((o) => o?.outcome?.flags ?? [])));
    for (const f of ['tide_covenant', 'hold_home', 'tide_vote']) {
      if (!allFlags.has(f)) err(`EVENTS 缺少终局旗：${f}`);
    }
  }

  if (!Array.isArray(actions)) {
    err('ACTIONS 不是数组');
  } else {
    if (actions.length !== ACTION_IDS.length) err(`ACTIONS 应有 ${ACTION_IDS.length} 条，实际 ${actions.length}`);
    const seen = new Set();
    for (let i = 0; i < actions.length; i += 1) {
      const a = actions[i];
      const at = `ACTIONS[${i}]`;
      if (!isPlainObject(a)) { err(`${at} 不是对象`); continue; }
      if (!ACTION_IDS.includes(a.id)) err(`${at}.id 非法：${a.id}`);
      else if (seen.has(a.id)) err(`ACTIONS 有重复 id：${a.id}`);
      else seen.add(a.id);
      if (typeof a.name !== 'string' || !a.name) err(`${at}.name 缺失`);
      if (!Array.isArray(a.receipts) || a.receipts.length === 0) err(`${at}.receipts 不能为空`);
      else if (a.receipts.some((r) => typeof r !== 'string' || !r)) err(`${at}.receipts 含非法项`);
      if ((a.id === HOME_ACTION_ID) !== (a.targeted === true)) err(`${at}.targeted 仅 home 为 true`);
      if (a.id === HOME_ACTION_ID) {
        if (!a.receipts?.some((r) => r.includes('{name}'))) err('home.receipts 应含 {name} 占位符');
      } else if (a.receipts?.some((r) => r.includes('{name}'))) {
        err(`只有 home 的 receipts 可以含 {name} 占位符（${a.id}）`);
      }
      for (const [field, allowed] of [
        ['effects', STAT_KEYS], ['macro', MACRO_KEYS], ['factions', FACTION_KEYS], ['bonds', NPC_KEYS],
      ]) {
        const map = a[field] ?? {};
        if (!isPlainObject(map)) { err(`${at}.${field} 不是对象`); continue; }
        for (const [k, v] of Object.entries(map)) {
          if (!allowed.includes(k)) err(`${at}.${field} 含未知键 ${k}`);
          if (!num(v)) err(`${at}.${field}.${k} 不是数字`);
        }
      }
      if (a.flags !== undefined && (!Array.isArray(a.flags) || a.flags.some((x) => typeof x !== 'string'))) {
        err(`${at}.flags 必须是字符串数组`);
      }
      if (a.clue != null && !(isPlainObject(a.clue) && typeof a.clue.id === 'string' && typeof a.clue.text === 'string')) {
        err(`${at}.clue 需形如 { id, text }`);
      }
    }
  }

  return { ok: errors.length === 0, errors };
}
