// 校书有灵 · 主线玩法 A（v1.4）：校勘牌组构筑。
// 一季六卷，一卷四回合、每回合三灯油；用手里的校勘牌清掉「疑点」，得定本或存疑本。
// 不新增货币；定本 +1 烛思，其余是校勘牌、校书录与图志 / 馆运簿里的字。

export const COLLATION_MAX_TURNS = 4;
export const COLLATION_OIL = 3;

export const COLLATION_PATHS = [
  {
    id: 'nature', name: '自然志', en: 'NATURE', glyph: '根', color: '#4eae7a',
    tagline: '先看物候，再信纸页。',
    desc: '旁证与细读多。看清一处再落一笔，不急。',
    deck: { duixiao: 2, pangzheng: 2, xidu: 2, pizhu: 1, liubai: 1 },
  },
  {
    id: 'poetry', name: '诗与歌', en: 'POETRY', glyph: '诗', color: '#ef8d76',
    tagline: '一个字有一个字的脾气。',
    desc: '细读与批注多。把一个字读软了，再读下一处。',
    deck: { xidu: 3, pizhu: 2, duixiao: 2, queyi: 1 },
  },
  {
    id: 'stars', name: '星图数理', en: 'STARS', glyph: '星', color: '#639edb',
    tagline: '算一算，旁边那本怎么说。',
    desc: '理校与他校多。灯油要算得准，一次照亮几处。',
    deck: { lixiao: 2, taxiao: 2, duixiao: 2, xidu: 1, liubai: 1 },
  },
];
export const COLLATION_PATH_BY_ID = Object.fromEntries(COLLATION_PATHS.map((p) => [p.id, p]));

/** 所有校勘牌（含起始牌、奖励牌、同席牌）。 */
export const COLLATION_CARDS = [
  // ── 起始牌 8 ────────────────────────────────────────────────────────────
  { id: 'duixiao', name: '对校', seal: '对', cost: 1, target: 'one', kind: '校法', text: '选一疑点，清样 2；若为「异文」，再 +1。', effects: { proof: 2, bonusKind: '异文', bonus: 1 } },
  { id: 'xidu', name: '细读', seal: '细', cost: 1, target: 'one', kind: '校法', text: '清样 1，抽 1 张；若为「讹字」，再 +1。', effects: { proof: 1, draw: 1, bonusKind: '讹', bonus: 1 } },
  { id: 'pangzheng', name: '旁证', seal: '证', cost: 1, target: 'one', kind: '校法', text: '清样 1，抽 1 张；若为「异文」，再 +1。', effects: { proof: 1, draw: 1, bonusKind: '异文', bonus: 1 } },
  { id: 'pizhu', name: '批注', seal: '批', cost: 0, target: 'one', kind: '批注', text: '选一疑点：下一次对它造成的清样 +2。', effects: { mark: 2 } },
  { id: 'lixiao', name: '理校', seal: '理', cost: 2, target: 'one', kind: '校法', text: '清样 4；若为「脱文」，再 +1。', effects: { proof: 4, bonusKind: '脱', bonus: 1 } },
  { id: 'taxiao', name: '他校', seal: '他', cost: 1, target: 'all', kind: '校法', text: '所有未定疑点清样 1；若为「衍文」，再 +1。', effects: { proofAll: 1, bonusKind: '衍', bonus: 1 } },
  { id: 'queyi', name: '阙疑', seal: '阙', cost: 0, target: 'none', kind: '存疑', text: '这处先不改：抽 1 张，存疑 +1。', effects: { draw: 1, doubt: 1 } },
  { id: 'liubai', name: '留白', seal: '白', cost: 0, target: 'none', kind: '留白', text: '把灯留久一点：灯油 +1，抽 1 张；本场移出。', effects: { oil: 1, draw: 1, exhaust: true } },
  // ── 奖励牌 12 ───────────────────────────────────────────────────────────
  { id: 'fujiao', name: '覆校', seal: '覆', cost: 1, target: 'one', kind: '校法', text: '清样 3；若本回合已用过「对校」，再 +1。', effects: { proof: 3, bonusIfPlayed: 'duixiao', bonus: 1 }, reward: true },
  { id: 'sanxiao', name: '三校', seal: '三', cost: 2, target: 'all', kind: '校法', text: '所有未定疑点清样 2。', effects: { proofAll: 2 }, reward: true },
  { id: 'tuiding', name: '推定', seal: '推', cost: 1, target: 'one', kind: '校法', text: '清样 2；若这张牌校定了疑点，抽 2 张。', effects: { proof: 2, drawIfClear: 2 }, reward: true },
  { id: 'shouque', name: '守阙', seal: '守', cost: 1, target: 'none', kind: '存疑', text: '消耗全部存疑（最多 4 点）：每点对所有未定疑点清样 1。', effects: { spendDoubt: true, proofAllPerDoubt: 1 }, reward: true },
  { id: 'xudeng', name: '续灯', seal: '续', cost: 0, target: 'none', kind: '留白', text: '灯油 +1。本场移出。', effects: { oil: 1, exhaust: true }, reward: true },
  { id: 'jiaoding', name: '校定', seal: '定', cost: 2, target: 'one', kind: '校法', text: '清样 5。本场移出。', effects: { proof: 5, exhaust: true }, reward: true },
  { id: 'bilei', name: '比类', seal: '比', cost: 1, target: 'all', kind: '校法', text: '所有未定疑点清样 1，抽 1 张。', effects: { proofAll: 1, draw: 1 }, reward: true },
  { id: 'queding', name: '阙定', seal: '定', cost: 1, target: 'one', kind: '批注', text: '选一疑点：下一次对它造成的清样 +3，抽 1 张。', effects: { mark: 3, draw: 1 }, reward: true },
  { id: 'cunyi', name: '存疑', seal: '存', cost: 0, target: 'none', kind: '存疑', text: '抽 2 张，存疑 +1。本场移出。', effects: { draw: 2, doubt: 1, exhaust: true }, reward: true },
  { id: 'zhengwen', name: '征文', seal: '征', cost: 1, target: 'one', kind: '校法', text: '清样 2；若目标已带批注，再 +2。', effects: { proof: 2, bonusIfMarked: 2 }, reward: true },
  { id: 'canjiao', name: '参校', seal: '参', cost: 1, target: 'one', kind: '校法', text: '清样 2；若为「衍文」，再 +2。', effects: { proof: 2, bonusKind: '衍', bonus: 2 }, reward: true },
  { id: 'huijiao', name: '汇校', seal: '汇', cost: 2, target: 'all', kind: '校法', text: '所有未定疑点清样 1；若因此校定疑点，抽 2 张。', effects: { proofAll: 1, drawIfClear: 2 }, reward: true },
  // ── 同席牌 4（每场临时加入，一次性） ──────────────────────────────────────
  { id: 'comp-tang', name: '阿棠 · 共读', seal: '棠', cost: 0, target: 'none', kind: '同席', text: '同席：抽 2 张。本场移出。', effects: { draw: 2, exhaust: true }, companion: true },
  { id: 'comp-li', name: '阿栎 · 访根', seal: '栎', cost: 0, target: 'one', kind: '同席', text: '同席：选一疑点，清样 2。本场移出。', effects: { proof: 2, exhaust: true }, companion: true },
  { id: 'comp-man', name: '小满 · 推星', seal: '满', cost: 0, target: 'all', kind: '同席', text: '同席：所有未定疑点清样 1。本场移出。', effects: { proofAll: 1, exhaust: true }, companion: true },
  { id: 'comp-ting', name: '听贝 · 提问', seal: '听', cost: 0, target: 'none', kind: '同席', text: '同席：它不代答。抽 2 张，存疑 +1。本场移出。', effects: { draw: 2, doubt: 1, exhaust: true }, companion: true },
];
export const COLLATION_CARD_BY_ID = Object.fromEntries(COLLATION_CARDS.map((c) => [c.id, c]));

export const COLLATION_COMPANIONS = [
  { id: 'tang', name: '阿棠', role: '诗与歌', cardId: 'comp-tang', line: '把声音读出来，字会自己让路。' },
  { id: 'li', name: '阿栎', role: '自然志', cardId: 'comp-li', line: '根知道哪一页该换土了。' },
  { id: 'man', name: '小满', role: '星图数理', cardId: 'comp-man', line: '先算一遍，再决定信哪一本。' },
  { id: 'ting', name: '听贝', role: '缄默机 Q-03', cardId: 'comp-ting', line: '它答不上来，但可以把问题留在桌上。' },
];
export const COLLATION_COMPANION_BY_ID = Object.fromEntries(COLLATION_COMPANIONS.map((c) => [c.id, c]));

export const COLLATION_CASES = [
  {
    id: 'case-1', no: '卷一', title: '潮生', en: 'THE TIDE WORD', seal: '潮', unlockPhase: 1,
    intro: '一页《潮间带手记》被潮气泡软了：卷首的「潮生」像「潮声」，根字缺了半撇，末句还空着。先把这一页立起来。',
    doubts: [
      { id: 'd1', kind: '异文', label: '「潮生」还是「潮声」？', need: 5 },
      { id: 'd2', kind: '讹', label: '「根」字误抄成了「跟」', need: 4 },
      { id: 'd3', kind: '脱', label: '“潮水退去时，___还在。”', need: 4 },
    ],
    rewards: ['fujiao', 'tuiding', 'queding'],
  },
  {
    id: 'case-2', no: '卷二', title: '夜读', en: 'A LAMP BESIDE THE PAGE', seal: '灯', unlockPhase: 3,
    intro: '夜校的灯下压着一页残稿。有人说灯在「字旁」，有人说灯在「字下」——墨迹被灯油洇开了一小圈。',
    doubts: [
      { id: 'd1', kind: '异文', label: '「灯下」还是「灯畔」？', need: 5 },
      { id: 'd2', kind: '讹', label: '「已」字误作「己」', need: 5 },
      { id: 'd3', kind: '衍', label: '行间多出一句小注', need: 4 },
    ],
    rewards: ['sanxiao', 'bilei', 'xudeng'],
  },
  {
    id: 'case-3', no: '卷三', title: '缺页', en: 'THE MISSING PAGE', seal: '缺', unlockPhase: 5,
    intro: '一册口述史缺了中间四页。前后两段的口气，像是同一个人的两个年纪——得把空处慢慢补回来。',
    doubts: [
      { id: 'd1', kind: '脱', label: '口述中间缺了「那一年的潮」', need: 6 },
      { id: 'd2', kind: '脱', label: '回目缺一句落款', need: 5 },
      { id: 'd3', kind: '讹', label: '「听风」误刻成「听凤」', need: 4 },
    ],
    rewards: ['shouque', 'cunyi', 'zhengwen'],
  },
  {
    id: 'case-4', no: '卷四', title: '虫蛀', en: 'THE WORM’S MARGIN', seal: '蛀', unlockPhase: 7,
    intro: '书页边上的字被虫蛀成了小洞。补字之前，先分清哪些是虫咬的，哪些是后来的人添的。',
    doubts: [
      { id: 'd1', kind: '衍', label: '页边多了一行后人的批语', need: 5 },
      { id: 'd2', kind: '衍', label: '一个词被重复抄了两遍', need: 5 },
      { id: 'd3', kind: '异文', label: '两版相差一个「又」字', need: 5 },
    ],
    rewards: ['jiaoding', 'canjiao', 'huijiao'],
  },
  {
    id: 'case-5', no: '卷五', title: '旧账', en: 'THE OLD LEDGER', seal: '账', unlockPhase: 9,
    intro: '青芷账房翻出一页旧账：借、贷、还，三个字的笔画都被人动过。账要对，字也要对。',
    doubts: [
      { id: 'd1', kind: '讹', label: '「借」字少了单人旁', need: 5 },
      { id: 'd2', kind: '异文', label: '「已还」还是「未还」？', need: 6 },
      { id: 'd3', kind: '脱', label: '还款日期少了一个字', need: 5 },
    ],
    rewards: ['shouque', 'tuiding', 'xudeng'],
  },
  {
    id: 'case-6', no: '卷六', title: '听贝的问题', en: 'THE QUESTION JAR', seal: '问', unlockPhase: 11,
    intro: '最后一卷没有答案：只有听贝留在罐里的五个问题，和一页被人改过的旧答。校书不是替它答，是把问题重新摆正。',
    doubts: [
      { id: 'd1', kind: '异文', label: '「答」还是「问」？', need: 6 },
      { id: 'd2', kind: '脱', label: '问题罐底缺了一句', need: 5 },
      { id: 'd3', kind: '衍', label: '一条被反复抄写的答案', need: 6 },
    ],
    rewards: ['fujiao', 'jiaoding', 'zhengwen'],
  },
];
export const COLLATION_CASE_BY_ID = Object.fromEntries(COLLATION_CASES.map((c) => [c.id, c]));

export function starterDeck(pathId) {
  const p = COLLATION_PATH_BY_ID[pathId];
  if (!p) return [];
  const deck = [];
  for (const [id, n] of Object.entries(p.deck)) for (let i = 0; i < n; i++) deck.push(id);
  return deck;
}

export function collationRng(seed) {
  let a = (Number(seed) >>> 0) || 1;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function shuffleCards(arr, seed) {
  const rng = collationRng(seed);
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}

export function collationUnlockedCases(phase) {
  const n = Math.max(1, Math.floor(Number(phase) || 1));
  return COLLATION_CASES.filter((c) => n >= c.unlockPhase);
}
export function collationKindLabel(kind) {
  return ({ 讹: '讹字', 脱: '脱文', 衍: '衍文', 异文: '异文' })[kind] || kind || '疑点';
}
export function collationResultLabel(result) {
  return result === 'dingben' ? '定本' : '存疑本';
}

export const COLLATION_PASSAGES = {
  dingben: '疑点都落了笔。这一卷有了可以传下去的定本。',
  cunyi: '还有没改完的地方，但你把它们留成了「存疑」——不打叉，也不硬改。',
};

/** 归档：给馆运簿留一份「校书录」。 */
export function buildCollationArchive(state) {
  const c = state?.collation;
  if (!c || (!c.path && !Object.keys(c.completed || {}).length)) return null;
  const list = COLLATION_CASES.filter((cs) => c.completed?.[cs.id]).map((cs) => {
    const h = c.completed[cs.id];
    return { caseId: cs.id, no: cs.no, title: cs.title, result: h.result, cleared: h.cleared || 0, total: h.total || cs.doubts.length, turnsUsed: h.turnsUsed || 0, rewardCard: h.rewardCard || null };
  });
  return {
    start: state.startedAt || 0, path: c.path || null, pathName: COLLATION_PATH_BY_ID[c.path]?.name || null,
    deckSize: Array.isArray(c.deck) ? c.deck.length : 0, cases: list,
    dingben: list.filter((x) => x.result === 'dingben').length,
    cunyi: list.filter((x) => x.result === 'cunyi').length,
    at: Date.now(),
  };
}
export function withCollationArchive(meta, state) {
  const entry = buildCollationArchive(state);
  if (!entry) return meta;
  const list = Array.isArray(meta?.collations) ? meta.collations.filter((e) => e && e.start !== entry.start) : [];
  list.push(entry);
  return { ...meta, collations: list.slice(-24) };
}
export function normalizeCollations(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.filter((e) => e && typeof e === 'object' && Number.isFinite(e.start) && Array.isArray(e.cases)).slice(-24);
}

/** 把存档里的校书状态清洗回合法值；坏掉的进行中局直接丢弃。 */
export function sanitizeCollation(raw) {
  const clean = { path: null, deck: [], completed: {}, current: null, pendingReward: null };
  if (!raw || typeof raw !== 'object') return clean;
  if (COLLATION_PATH_BY_ID[raw.path]) clean.path = raw.path;
  clean.deck = (Array.isArray(raw.deck) ? raw.deck : []).filter((id) => COLLATION_CARD_BY_ID[id] && COLLATION_CARD_BY_ID[id].reward === true || COLLATION_CARD_BY_ID[id] && !COLLATION_CARD_BY_ID[id].companion).slice(0, 60);
  if (raw.completed && typeof raw.completed === 'object') {
    for (const cs of COLLATION_CASES) {
      const h = raw.completed[cs.id];
      if (h && (h.result === 'dingben' || h.result === 'cunyi')) {
        clean.completed[cs.id] = {
          result: h.result,
          cleared: Number.isFinite(h.cleared) ? Math.max(0, Math.min(cs.doubts.length, Math.floor(h.cleared))) : 0,
          total: cs.doubts.length,
          turnsUsed: Number.isFinite(h.turnsUsed) ? Math.max(1, Math.min(COLLATION_MAX_TURNS, Math.floor(h.turnsUsed))) : COLLATION_MAX_TURNS,
          rewardCard: h.rewardCard && COLLATION_CARD_BY_ID[h.rewardCard] ? h.rewardCard : null,
        };
      }
    }
  }
  // 进行中局只在结构完整时保留；否则丢弃（completed/pending 也要一致）。
  const cur = raw.current;
  if (cur && typeof cur === 'object' && COLLATION_CASE_BY_ID[cur.caseId] && Array.isArray(cur.doubts) && cur.doubts.length) {
    const base = COLLATION_CASE_BY_ID[cur.caseId];
    const validCard = (id) => typeof id === 'string' && !!COLLATION_CARD_BY_ID[id];
    const c = {
      caseId: cur.caseId, companionId: COLLATION_COMPANION_BY_ID[cur.companionId] ? cur.companionId : null,
      turn: Number.isFinite(cur.turn) ? Math.max(1, Math.min(COLLATION_MAX_TURNS, Math.floor(cur.turn))) : 1,
      maxTurns: COLLATION_MAX_TURNS, oil: Number.isFinite(cur.oil) ? Math.max(0, Math.min(9, Math.floor(cur.oil))) : 0,
      doubts: base.doubts.map((d, i) => {
        const s = cur.doubts[i] || {};
        return { id: d.id, kind: d.kind, label: d.label, need: d.need, proof: Number.isFinite(s.proof) ? Math.max(0, Math.min(d.need, Math.floor(s.proof))) : 0, bonus: Number.isFinite(s.bonus) ? Math.max(0, Math.min(9, Math.floor(s.bonus))) : 0, done: s.done === true || (Number.isFinite(s.proof) && s.proof >= d.need) };
      }),
      hand: (Array.isArray(cur.hand) ? cur.hand : []).filter(validCard).slice(0, 9),
      draw: (Array.isArray(cur.draw) ? cur.draw : []).filter(validCard).slice(0, 60),
      discard: (Array.isArray(cur.discard) ? cur.discard : []).filter(validCard).slice(0, 60),
      exhaust: (Array.isArray(cur.exhaust) ? cur.exhaust : []).filter(validCard).slice(0, 60),
      playedIds: (Array.isArray(cur.playedIds) ? cur.playedIds : []).filter(validCard),
      doubt: Number.isFinite(cur.doubt) ? Math.max(0, Math.min(30, Math.floor(cur.doubt))) : 0,
      shuffleSeed: Number.isFinite(cur.shuffleSeed) ? (cur.shuffleSeed >>> 0) : 1,
      status: cur.status === 'settled' ? 'settled' : 'playing',
      result: cur.result === 'dingben' || cur.result === 'cunyi' ? cur.result : null,
      log: (Array.isArray(cur.log) ? cur.log : []).filter((x) => x && typeof x.text === 'string').slice(0, 16),
    };
    // 若已 settled 却没有 pendingReward，按已结状态补 pendingReward，避免死在结算界面。
    clean.current = c;
    const pending = raw.pendingReward;
    if (c.status === 'settled' && pending && pending.caseId === c.caseId && Array.isArray(pending.choices)) {
      const validChoices = pending.choices.filter((id) => COLLATION_CARD_BY_ID[id] && COLLATION_CARD_BY_ID[id].reward === true).slice(0, 3);
      clean.pendingReward = { caseId: c.caseId, result: c.result || pending.result || 'cunyi', choices: validChoices };
    } else if (c.status === 'settled') {
      const baseCase = COLLATION_CASE_BY_ID[c.caseId];
      clean.pendingReward = { caseId: c.caseId, result: c.result || 'cunyi', choices: baseCase.rewards.slice(0, 3) };
    }
  }
  return clean;
}
