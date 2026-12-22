// 年轮、回声、潮报与归返笺的纯函数：不碰 DOM，可单测、可重放。
// 一切都从真实的 state / meta 里长出来：不调用 AI，不编造玩家没做过的事。

import { APPRENTICES, EVENTS, VOLUMES, phaseInfo } from '../content/index.js';
import { ENDINGS } from '../content/endings.js';
import { shoreLogOf } from '../content/shore.js';

const EVENT_BY_ID = Object.fromEntries(EVENTS.map((e) => [e.id, e]));
const ENDING_BY_ID = Object.fromEntries(ENDINGS.map((e) => [e.id, e]));
const VOLUME_BY_ID = Object.fromEntries(VOLUMES.map((v) => [v.id, v]));
const APP_BY_ID = Object.fromEntries(APPRENTICES.map((a) => [a.id, a]));

// ── 潮报（每潮一页） ─────────────────────────────────────────────────────────

const WEATHER_LINES = [
  '晨雾还没散，潮心树的叶尖挂着一层薄光。',
  '水光正好，潮心树把影子收回到树根脚边。',
  '金粉落海，树上的光点比平常多亮了一刻。',
  '万灯入水，潮心树安静得像在听什么。',
];

function roundSigned(n) { return `${n > 0 ? '+' : '−'}${Math.abs(Math.round(n))}`; }

function shoreObservedTotal(state) {
  const log = shoreLogOf(state);
  return Object.values(log.observed).reduce((a, b) => a + (Number(b) || 0), 0);
}

/**
 * 用「这一潮结束前 / 结束后」两份 state 生成一张三行潮报。
 * 不修改入参；不依赖当前时间 / 随机数。
 */
export function buildTideReport(before, after) {
  if (!before || !after) return null;
  const bi = phaseInfo(before.phase, 0.999);
  const ai = phaseInfo(after.phase, 0);
  const title = after.phase === before.phase + 1
    ? `第 ${before.phase} 潮 · ${bi.partName} → ${ai.partName}`
    : `第 ${before.phase} 潮 · ${bi.partName} → 第 ${after.phase} 潮`;

  // 1) 这一潮长出了什么（真实差值）
  const dp = after.pages - before.pages;
  const di = after.insight - before.insight;
  const dr = after.readers - before.readers;
  const grown = [];
  if (Math.abs(dp) >= 0.8) grown.push(`潮水送来 ${Math.abs(Math.round(dp))} 页纸`);
  if (di >= 0.6) grown.push(`灯下多出 ${Math.round(di)} 点烛思`);
  if (dr >= 0.3) grown.push(`多了 ${Math.round(dr)} 位愿意坐下来的人`);
  if (di <= -0.6) grown.push(`烛思薄了 ${Math.abs(Math.round(di))} 点`);
  let growth = grown.length ? `${grown.join('，')}。` : '这一潮很轻，纸页和灯芯都没怎么动。';

  // 2) 谁在忙（课业 / 入藏 / 游页 / 滩上 / 信笺）
  const busy = [];
  for (const id of ['tang', 'li', 'man']) {
    const a0 = before.apprentices?.[id], a1 = after.apprentices?.[id];
    if (a0 && a1 && a1.stage > a0.stage && !a1.graduated) busy.push(`${APP_BY_ID[id]?.name || id}读完了一段课业`);
    if (a0 && a1 && a1.graduated && !a0.graduated) busy.push(`${APP_BY_ID[id]?.name || id}出师了`);
  }
  const newVols = Object.keys(after.curated || {}).filter((v) => !(before.curated || {})[v]);
  if (newVols.length) busy.push(`《${VOLUME_BY_ID[newVols[0]]?.title || '一卷'}》被缝进了馆藏`);
  if ((after.foundPages || []).length > (before.foundPages || []).length) busy.push('风里的一张游页被拾了起来');
  const shoreGain = shoreObservedTotal(after) - shoreObservedTotal(before);
  if (shoreGain > 0) busy.push(`你在听风滩记下了 ${shoreGain} 页新见闻`);
  if (after.activeEvent && !before.activeEvent) busy.push('案头多了一封刚到的笺');
  let who = busy.length ? `${busy.slice(0, 2).join('；')}。` : '馆里照常亮着灯，扫落叶的人没有停。';

  // 3) 岛上的天气（来自真实 phase）
  let weather = WEATHER_LINES[ai.slot] || '潮水按自己的节拍走着。';
  if (after.cash < 0 && before.cash >= 0) weather += '账上见了底，灯芯该剪短一些了。';

  return {
    phase: before.phase,
    title,
    lines: [growth, who, weather],
    part: ['morning', 'noon', 'dusk', 'night'][ai.slot] || '',
    partName: ai.partName,
    at: after.phase,
  };
}

/** 把一张潮报挂进 state.tideReports（保留最近 12 期，不修改入参）。 */
export function withTideReport(state, report) {
  if (!report) return state;
  const list = Array.isArray(state.tideReports) ? state.tideReports.slice(-11) : [];
  return { ...state, tideReports: [...list, report] };
}

// ── 年轮与回声 ──────────────────────────────────────────────────────────────

const FLAG_LINES = [
  ['dealFull', '你把「万卷云」整个接进了馆里，答案来得更快了。'],
  ['dealRestructured', '你从「万卷云」收回了授权，把门重新留了一条缝。'],
  ['dealSearch', '你只开了一扇检索窗，门把手还握在自己手里。'],
  ['dealDeclined', '你谢绝了「万卷云」，把《慢读宣言》贴在了门口。'],
  ['nightSchoolFull', '夜校的灯多亮了两个时辰，纸墨由馆里出。'],
  ['nightSchool', '夜校的灯亮着，你给想读书的人留了一张书桌。'],
  ['floodRepaired', '沉页窖进水那夜，你点着灯把旧页一页页捞了出来。'],
  ['floodLost', '有一批旧页被水带走了，你记住了那个空出来的架子。'],
  ['loanDefaulted', '有一笔借款没能还上，账本上留了一个红印。'],
  ['loanTaken', '你借过一笔钱，后来把它还上了。'],
];

/** 这一季的年轮，要刻下的 3–6 行真话。不含「第几圈」的编号（由 UI 加）。 */
export function buildYearRingLines(state) {
  if (!state) return [];
  const lines = [];
  const flags = state.flags || {};
  const picked = FLAG_LINES.filter(([k]) => flags[k]).slice(0, 2).map(([, text]) => text);
  lines.push(...picked);
  if (state.robotPolicy === 'copilot') lines.push('三台缄默机跑得更快了，你时时留意着刹车。');
  else if (state.robotPolicy === 'sealed') lines.push('你把三台缄默机封存起来，重新用双手做慢事。');
  const grads = APPRENTICES.filter((a) => state.apprentices?.[a.id]?.graduated);
  if (grads.length) lines.push(`${grads.map((a) => a.name).join('、')}出师了，带着这里教给她们的东西。`);
  const vols = Object.keys(state.curated || {}).length;
  if (vols > 0) lines.push(`你把 ${vols} 卷书缝进了馆藏。`);
  const shoreN = shoreObservedTotal(state);
  if (shoreN > 0) lines.push(`你在听风滩记下了 ${shoreN} 页手记，认识了那几位邻居。`);
  if (!lines.length) lines.push('你按时添了灯油，把一季的账一页页翻过。');
  const ending = ENDING_BY_ID[state.endingId];
  if (ending) lines.push(`潮水退下去时，这一季落成了「${ending.title}」。`);
  return lines.slice(0, 6);
}

/** 案头「回声」：本季真实发生过的重要选择与去留。 */
export function buildLiveEchoes(state) {
  if (!state) return [];
  const out = [];
  const hist = Array.isArray(state.eventHistory) ? state.eventHistory.slice(-4).reverse() : [];
  for (const h of hist) {
    const ev = EVENT_BY_ID[h.eventId];
    const opt = ev?.options?.find((o) => o.id === h.optionId);
    if (ev && opt) out.push({ kind: 'choice', kicker: h.at || ev.kicker || '潮笺', title: `《${ev.title}》`, text: `你选了「${opt.label}」` });
  }
  for (const a of APPRENTICES) {
    if (state.apprentices?.[a.id]?.graduated) out.push({ kind: 'person', kicker: '出师', title: a.name, text: '完成出师答辩，带着自己的答案去了下一段路。' });
  }
  if (shoreObservedTotal(state) > 0) out.push({ kind: 'shore', kicker: '潮间带', title: '听风滩', text: `听风滩的手记里，多了 ${shoreObservedTotal(state)} 页不是账目的字。` });
  return out;
}

const OLD_ECHO_BY_ENDING = {
  'page-tide': '窗台上多了一张旧书签，背面写着：「留给下一季的读者。」',
  'lights-out': '抽屉最底下压着一页旧账，边角有灯油的味道。账还清了一半。',
  'lone-lamp': '某本书的第 41 页夹着一片压干的叶子；书页上有人用铅笔写：「有人来过。」',
  'full-answers': '旧抽屉里有一张写满答案的卡片，背面是空的。你把它翻了过来。',
  'warm-crowd': '案头多了一叠签名簿，纸页很热闹；翻到最后，书架上却还空着几格。',
  'half-open': '窗框上留着一把小铜锁，钥匙挂在门边。旁边写着：「开一扇，就够了。」',
  'broad-calm': '去年晒的干花还挂在檐下，颜色淡了，但风一过还是香的。',
  'shallow-roots': '花盆边露出半截新根，很细，但还活着。土上有一行小字：「明年再长一寸。」',
};

/** 下一季开场的 1–2 件「旧物回声」，从上一季真实的结局与旗标里长出来。 */
export function buildOldEchoes(prev) {
  if (!prev) return [];
  const out = [];
  const e = OLD_ECHO_BY_ENDING[prev.endingId];
  if (e) out.push(e);
  const f = prev.flags || {};
  if (f.nightSchool) out.push('夜校的黑板上还留着半行粉笔字：「今天晚上，读诗。」');
  else if (f.dealFull) out.push('有一页旧的合作函还夹在账本里，纸角写着：『答案已经够多了。』');
  else if (f.dealSearch) out.push('检索窗边压着一张小纸条：「只问一句，剩下的自己读。」');
  else if (f.loanTaken) out.push('账本里夹着一张还清的借据，背面是栗伯的字：「下回先算一算灯油。」');
  else if (prev.shoreNotes > 0) out.push('听风滩的手记上，多了一行不是你的字迹：「我今天也看见它了。」');
  else if (prev.endingId) out.push('潮水退下去又涨上来，沙滩上留着一道旧水线。');
  return out.slice(0, 2);
}

// ── 上一季的账本 ─────────────────────────────────────────────────────────────

export function chronicalOf(meta) {
  return Array.isArray(meta?.chronicle) ? meta.chronicle.filter((e) => e && typeof e === 'object' && e.start !== undefined) : [];
}
export function findChronicle(meta, startedAt) {
  return chronicalOf(meta).find((e) => e.start === startedAt) || null;
}
/** 与当前这一季不同的上一份年轮（用于案头回声 / 旧信）。 */
export function getPrevChronicle(meta, state) {
  const list = chronicalOf(meta);
  for (let i = list.length - 1; i >= 0; i--) {
    if (!state || list[i].start !== state.startedAt) return list[i];
  }
  return null;
}
export function makeChronicleEntry(state, meta, existing = null) {
  const idx = chronicalOf(meta).findIndex((e) => e.start === state.startedAt);
  const ringIndex = idx >= 0 ? (chronicalOf(meta)[idx].ringIndex || idx + 1) : chronicalOf(meta).length + 1;
  const ending = ENDING_BY_ID[state.endingId];
  const shore = shoreLogOf(state);
  return {
    start: state.startedAt,
    run: meta?.runCount || ringIndex,
    ringIndex,
    endedAt: existing?.endedAt || Date.now(),
    endingId: state.endingId || existing?.endingId || null,
    endingTitle: ending?.title || existing?.endingTitle || '未落定的望潮夜',
    lines: buildYearRingLines(state),
    letter: existing?.letter || { text: '', prompt: '', at: 0 },
    flags: { ...(state.flags || {}) },
    shoreNotes: Object.values(shore.observed).reduce((a, b) => a + (Number(b) || 0), 0),
    oldEchoes: existing?.oldEchoes || null,
    returnNote: existing?.returnNote || null,
  };
}
/** 把这一季写进 meta.chronicle（按 start 幂等更新，不改原 meta）。 */
export function withChronicleEntry(meta, state) {
  const list = chronicalOf(meta).slice();
  const i = list.findIndex((e) => e.start === state.startedAt);
  const existing = i >= 0 ? list[i] : null;
  const entry = makeChronicleEntry(state, meta, existing);
  if (i >= 0) list[i] = entry; else list.push(entry);
  return { ...meta, chronicle: list };
}

// ── 归返笺 ──────────────────────────────────────────────────────────────────

export const RETURN_NOTES = [
  { id: 'sky', text: '今天抬头看一次天，记下它是什么颜色。' },
  { id: 'paper', text: '读一页纸质的书，把一句话抄在纸上。' },
  { id: 'ask', text: '问一个你认识的人：你最近在读什么？' },
  { id: 'tree', text: '去看一眼离你最近的树或水，不拍照，只站一会儿。' },
  { id: 'repair', text: '把一件拖了很久的小事，修好它。' },
  { id: 'tell', text: '把这封信里的一句话，讲给另一个人听。' },
];
export const RETURN_NOTE_BY_ID = Object.fromEntries(RETURN_NOTES.map((n) => [n.id, n]));

/** 每次从固定池里轮换三张；同一季稳定。 */
export function returnNoteChoices(meta) {
  const n = (Number(meta?.runCount) || 1) - 1;
  const out = [];
  for (let i = 0; i < 3; i++) out.push(RETURN_NOTES[((n + i * 2) % RETURN_NOTES.length + RETURN_NOTES.length) % RETURN_NOTES.length]);
  return out;
}
export function findReturnNote(meta, startedAt) {
  const list = Array.isArray(meta?.returnNotes) ? meta.returnNotes : [];
  for (let i = list.length - 1; i >= 0; i--) if (list[i].start === startedAt) return list[i];
  return null;
}

// ── 供测试 / UI 的简单统计 ───────────────────────────────────────────────────
export function chronicleStats(meta) {
  const list = chronicalOf(meta);
  return {
    seasons: list.length,
    endings: new Set(list.map((e) => e.endingId).filter(Boolean)).size,
    letters: list.filter((e) => e.letter?.text).length,
    returnNotes: list.filter((e) => e.returnNote?.text).length,
  };
}
