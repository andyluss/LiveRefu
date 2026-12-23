// 《补页成图》· 主线玩法 B 的数据与纯函数（v1.3）
// 一季十二潮、每潮两点墨、5×5 卷面；边对边是接页，心对心是互文。
// 规则只做轻叙事与小额图志回响：没有新货币，也不改 8 馆运阈值。

export const PAGE_THEMES = ['潮', '根', '字', '灯'];
export const PAGE_SCROLL_SIZE = 5;
export const PAGE_SCROLL_CELLS = 25;
export const PAGE_SCROLL_TIDES = 12;
export const PAGE_SCROLL_INKS = 2;
export const PAGE_SCROLL_HAND = 3;
export const PAGE_SCROLL_CENTER_INDEX = 12;

export const PAGE_CENTER_TILE = Object.freeze({
  id: 'page-center', theme: '潮', edges: ['潮', '字', '根', '灯'], center: true,
});

// 页心两两成套。key 按 PAGE_THEMES 顺序归一（例如 字+灯 → 字|灯）。
export const PAGE_RECIPES = [
  { a: '潮', b: '根', name: '潮生', note: '潮把根泡软，根把潮留住。' },
  { a: '字', b: '灯', name: '夜读', note: '灯把字照亮，字把灯熬到很晚。' },
  { a: '根', b: '字', name: '批注', note: '根在土里写批注，字在纸上长根。' },
  { a: '潮', b: '灯', name: '照夜', note: '涨潮的夜里，灯是岸。' },
  { a: '潮', b: '字', name: '传抄', note: '潮水抄走一页，又把它送回来。' },
  { a: '根', b: '灯', name: '灯芯', note: '灯芯是根做的，烧起来有草木香。' },
  { a: '潮', b: '潮', name: '叠潮', note: '两重潮叠在一起，像翻过一页。' },
  { a: '根', b: '根', name: '连根', note: '根碰到根，就不怕风。' },
  { a: '字', b: '字', name: '合卷', note: '两页字正好合成一卷。' },
  { a: '灯', b: '灯', name: '长明', note: '两盏灯守着同一片夜。' },
];

export const PAGE_RECIPE_BY_NAME = Object.fromEntries(PAGE_RECIPES.map((r) => [r.name, r]));
export const PAGE_RECIPE_BY_KEY = Object.fromEntries(PAGE_RECIPES.map((r) => [pagePairKey(r.a, r.b), r]));

export function pagePairKey(a, b) {
  const ia = PAGE_THEMES.indexOf(a), ib = PAGE_THEMES.indexOf(b);
  if (ia < 0 || ib < 0) return '';
  return ia <= ib ? `${a}|${b}` : `${b}|${a}`;
}
export function pageRecipeFor(a, b) {
  return PAGE_RECIPE_BY_KEY[pagePairKey(a, b)] || null;
}
export function rotatePageEdges(edges, rotations = 0) {
  let out = Array.isArray(edges) ? edges.slice(0, 4) : [];
  const n = ((Math.floor(Number(rotations) || 0) % 4) + 4) % 4;
  for (let i = 0; i < n; i++) out = [out[3], out[0], out[1], out[2]];
  return out;
}

export const PAGE_GRADES = {
  full: { name: '万卷潮生', line: '一卷长成了：有字，有根，有潮，有灯。', rule: '落页 ≥ 22，互文录 ≥ 8' },
  blank: { name: '留白见月', line: '空着的地方，也是这张图的一部分。', rule: '留白 ≥ 4，互文录 ≥ 5' },
  half: { name: '半卷云烟', line: '还有半卷可以慢慢补。', rule: '落页 ≥ 14' },
  first: { name: '一页初生', line: '第一页长出来了；下一程，让它多几个邻居。', rule: '其它' },
};
export function pageGradeFor(scroll) {
  if (!scroll) return { ...PAGE_GRADES.first };
  if ((scroll.placed || 0) >= 22 && (scroll.recipeNames?.length || 0) >= 8) return { ...PAGE_GRADES.full };
  if ((scroll.blanks || 0) >= 4 && (scroll.recipeNames?.length || 0) >= 5) return { ...PAGE_GRADES.blank };
  if ((scroll.placed || 0) >= 14) return { ...PAGE_GRADES.half };
  return { ...PAGE_GRADES.first };
}

export function pageScore(scroll) {
  if (!scroll) return 0;
  return (scroll.edgeHits || 0) + (scroll.recipeHits || 0) * 2 + (scroll.joint || 0) * 2 + (scroll.blankPoints || 0);
}

/** 由开季时间派生一个稳定的 32 位种子；同一起点得到同一袋页片。 */
export function pageSeedFromRun(startedAt = 0) {
  const n = Math.floor(Number(startedAt) || 0) >>> 0;
  return (((n ^ 0x9e3779b9) * 2654435761) >>> 0) || 20261222;
}

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function shuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/** 40 张页片：每种页心 10 张；边纹包含两枚本页心 + 两枚随机，洗匀。 */
export function buildPageDeck(seed) {
  const rng = mulberry32((Number(seed) >>> 0) || 1);
  const deck = [];
  let n = 0;
  for (const theme of PAGE_THEMES) {
    for (let i = 0; i < 10; i++) {
      const other = () => PAGE_THEMES[Math.floor(rng() * PAGE_THEMES.length)];
      const edges = shuffle([theme, theme, other(), other()], rng);
      deck.push({ id: `page-${theme}-${i}-${n++}`, theme, edges });
    }
  }
  return shuffle(deck, rng);
}

export function refillPageHand(scroll) {
  if (!scroll || !Array.isArray(scroll.hand) || !Array.isArray(scroll.bag)) return scroll;
  while (scroll.hand.length < PAGE_SCROLL_HAND && scroll.bag.length) scroll.hand.push(scroll.bag.pop());
  return scroll;
}

export function newPageScroll(seed, phase = 1) {
  const tide = Math.max(1, Math.min(PAGE_SCROLL_TIDES, Math.floor(Number(phase) || 1)));
  const scroll = {
    seed: (Number(seed) >>> 0) || 1,
    tide, ink: PAGE_SCROLL_INKS, board: Array(PAGE_SCROLL_CELLS).fill(null),
    hand: [], bag: buildPageDeck(seed),
    placed: 0, edgeHits: 0, joint: 0, recipeHits: 0, recipeNames: [], blanks: 0, blankPoints: 0,
    score: 0, finished: false, grade: null, log: [],
  };
  scroll.board[PAGE_SCROLL_CENTER_INDEX] = { ...PAGE_CENTER_TILE, edges: PAGE_CENTER_TILE.edges.slice() };
  refillPageHand(scroll);
  scroll.log.unshift({ kind: 'tide', text: `第 ${tide} 潮。卷心页已经铺好，手中的三张页片等你落笔。` });
  return scroll;
}

/** 结卷：余墨转留白，算分、给卷评。调用方负责把它放进 clone 后的 state。 */
export function finalizePageScroll(scroll) {
  if (!scroll || scroll.finished) return scroll?.grade || null;
  if (scroll.ink > 0) {
    scroll.blanks = (scroll.blanks || 0) + scroll.ink;
    scroll.blankPoints = (scroll.blankPoints || 0) + scroll.ink * 2;
    scroll.log = Array.isArray(scroll.log) ? scroll.log : [];
    scroll.log.unshift({ kind: 'blank', text: `余墨 ${scroll.ink} 点化作留白，余韵 +${scroll.ink * 2}。` });
    scroll.ink = 0;
  }
  scroll.score = pageScore(scroll);
  scroll.grade = pageGradeFor(scroll);
  scroll.finished = true;
  scroll.log = Array.isArray(scroll.log) ? scroll.log.slice(0, 18) : [];
  scroll.log.unshift({ kind: 'finish', text: `结卷：「${scroll.grade.name}」· 卷面分 ${scroll.score}。` });
  scroll.log = scroll.log.slice(0, 18);
  return scroll.grade;
}

function cleanTile(raw, index) {
  if (!raw || typeof raw !== 'object') return null;
  if (!PAGE_THEMES.includes(raw.theme) || !Array.isArray(raw.edges) || raw.edges.length !== 4) return null;
  if (!raw.edges.every((e) => PAGE_THEMES.includes(e))) return null;
  return {
    id: typeof raw.id === 'string' ? raw.id.slice(0, 40) : `page-restored-${index}`,
    theme: raw.theme, edges: raw.edges.slice(0, 4), ...(index === PAGE_SCROLL_CENTER_INDEX ? { center: true } : (raw.center ? { center: true } : {})),
  };
}

/** 读档清洗：旧的 / 坏字段回退；不信任外部数字。返回新的 pageScroll 或 null。 */
export function sanitizePageScroll(raw, fallbackSeed = 20261222, phase = 1) {
  try {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.board) || raw.board.length !== PAGE_SCROLL_CELLS) return null;
    const base = newPageScroll(fallbackSeed, phase);
    const s = {
      seed: Number.isInteger(raw.seed) ? (raw.seed >>> 0) : base.seed,
      tide: Number.isInteger(raw.tide) ? Math.max(1, Math.min(PAGE_SCROLL_TIDES, raw.tide)) : base.tide,
      ink: Number.isInteger(raw.ink) ? Math.max(0, Math.min(PAGE_SCROLL_INKS, raw.ink)) : 0,
      board: Array(PAGE_SCROLL_CELLS).fill(null), hand: [], bag: [],
      placed: 0, edgeHits: 0, joint: 0, recipeHits: 0, recipeNames: [], blanks: 0, blankPoints: 0,
      score: 0, finished: raw.finished === true, grade: null, log: [],
    };
    for (let i = 0; i < PAGE_SCROLL_CELLS; i++) s.board[i] = cleanTile(raw.board[i], i);
    if (!s.board[PAGE_SCROLL_CENTER_INDEX] || !s.board[PAGE_SCROLL_CENTER_INDEX].center) {
      s.board[PAGE_SCROLL_CENTER_INDEX] = { ...PAGE_CENTER_TILE, edges: PAGE_CENTER_TILE.edges.slice() };
    }
    s.board = s.board.map((t, i) => (t && i !== PAGE_SCROLL_CENTER_INDEX && t.center ? { ...t, center: undefined } : t));
    s.hand = (Array.isArray(raw.hand) ? raw.hand : []).map((t, i) => cleanTile(t, -1 - i)).filter(Boolean).filter((t) => !t.center).slice(0, PAGE_SCROLL_HAND);
    s.bag = (Array.isArray(raw.bag) ? raw.bag : []).map((t, i) => cleanTile(t, -100 - i)).filter(Boolean).filter((t) => !t.center).slice(0, 80);
    s.placed = Math.max(0, s.board.filter((t) => t && !t.center).length);
    s.edgeHits = Number.isInteger(raw.edgeHits) ? Math.max(0, raw.edgeHits) : 0;
    s.joint = Number.isInteger(raw.joint) ? Math.max(0, raw.joint) : 0;
    s.recipeHits = Number.isInteger(raw.recipeHits) ? Math.max(0, raw.recipeHits) : 0;
    s.recipeNames = Array.isArray(raw.recipeNames) ? [...new Set(raw.recipeNames.filter((n) => PAGE_RECIPE_BY_NAME[n]))].slice(0, 30) : [];
    s.blanks = Number.isInteger(raw.blanks) ? Math.max(0, Math.min(24, raw.blanks)) : 0;
    s.blankPoints = s.blanks * 2;
    s.log = Array.isArray(raw.log) ? raw.log.filter((l) => l && typeof l.text === 'string').slice(0, 18) : base.log;
    s.score = pageScore(s);
    if (s.finished) s.grade = pageGradeFor(s);
    // 旧档 / 异常：phase 已过十二潮但卷未结，则按当前状态结卷。
    if ((Number(phase) || 1) > PAGE_SCROLL_TIDES && !s.finished) {
      finalizePageScroll(s);
    }
    return s;
  } catch { return null; }
}

/** 给馆运簿 / 图志留一张「季版」缩略（只保存必要字段）。 */
export function buildPageArchive(state) {
  const ps = state?.pageScroll;
  if (!ps?.finished) return null;
  const grade = ps.grade || pageGradeFor(ps);
  return {
    start: state.startedAt || 0,
    grade: grade.name, gradeLine: grade.line || '', score: ps.score || pageScore(ps),
    placed: ps.placed || 0, edgeHits: ps.edgeHits || 0, joint: ps.joint || 0,
    recipeNames: Array.isArray(ps.recipeNames) ? [...ps.recipeNames] : [],
    recipeHits: ps.recipeHits || 0, blanks: ps.blanks || 0,
    board: ps.board.map((t) => (t ? { theme: t.theme, edges: Array.isArray(t.edges) ? [...t.edges] : [], center: !!t.center } : null)),
    at: Date.now(),
  };
}
export function withPageScrollEntry(meta, state) {
  const entry = buildPageArchive(state);
  if (!entry) return meta;
  const list = Array.isArray(meta?.pageScrolls) ? meta.pageScrolls.filter((e) => e && e.start !== entry.start) : [];
  list.push(entry);
  return { ...meta, pageScrolls: list.slice(-24) };
}
export function normalizePageScrolls(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.filter((e) => e && typeof e === 'object' && Number.isFinite(e.start) && typeof e.grade === 'string').slice(-24);
}
