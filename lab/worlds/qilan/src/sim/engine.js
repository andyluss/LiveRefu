// 《栖澜 · 万卷潮》纯模拟引擎。
//
// 约定：
//  - 导出动作均不修改入参：克隆 → 变更 → 返回新 state。
//  - 只有 advance / finishPhase 会消耗现实时间；无 Math.random、Date.now、I/O。
//  - 非法操作抛带 .code 的 Error；内容错误在测试期暴露。
//  - 事件：state.activeEvent 为当前待回应的笺（非空时界面应暂停潮钟）；pendingEvents 排队。
//  - 十二潮满（phase ≥ 13）后可以随时 holdFinale；continueAfterEnding 可继续长潮。

import {
  EVENTS, APPRENTICES, VOLUMES, TRACK_BY_ID, MODE_BY_ID,
  ACCESS_BY_ID, BUDGET_BY_ID, ROBOT_BY_ID, ROBOT_POLICY_BY_ID,
  EDITION_BY_ID, METHOD_BY_ID, LOOSE_PAGE_BY_ID,
  PHASE_SECONDS, SEASON_PHASES, MAX_CROWDFUNDS, MAX_COMMISSIONS,
  LOAN_TERM_PHASES, LOAN_PRINCIPAL, LOAN_DUE, LESSON_STAGES,
  ENDING_IDS, phaseInfo,
} from '../content/index.js';
import {
  computeEffects, clamp, volumeCount, readyForFinale, optionForState,
} from './selectors.js';
import { resolveEnding } from './ending.js';
import { SHORE_BY_ID, maxObserveStage } from '../content/shore.js';
import { ROBOT_LOG_BY_ID, nextRobotLog } from '../content/robotYears.js';
import {
  PAGE_SCROLL_SIZE, PAGE_SCROLL_CELLS, PAGE_SCROLL_TIDES, PAGE_SCROLL_INKS, PAGE_SCROLL_HAND,
  PAGE_SCROLL_CENTER_INDEX, pageRecipeFor, rotatePageEdges, refillPageHand,
  newPageScroll, pageSeedFromRun, pageScore, finalizePageScroll, sanitizePageScroll,
} from '../content/pageScroll.js';
import {
  COLLATION_MAX_TURNS, COLLATION_OIL, COLLATION_PATH_BY_ID, COLLATION_CARD_BY_ID,
  COLLATION_COMPANION_BY_ID, COLLATION_CASE_BY_ID, starterDeck, shuffleCards, sanitizeCollation,
} from '../content/collation.js';
import {
  TIDE_POOL_CARE, TIDE_POOL_ACTION_BY_ID, TIDE_POOL_NEIGHBOR_BY_ID, TIDE_POOL_BOUNDS,
  TIDE_POOL_ENV_KEYS, newTidePool, sanitizeTidePool, tidePoolEligible, tidePoolCanAct,
} from '../content/tidePool.js';

export const SAVE_VERSION = 1;

const APP_IDS = ['tang', 'li', 'man'];
const APP_BY_ID = Object.fromEntries(APPRENTICES.map((a) => [a.id, a]));
const VOLUME_BY_ID = new Map(VOLUMES.map((v) => [v.id, v]));
const EVENT_BY_ID = new Map(EVENTS.map((e, i) => [e.id, { ...e, _order: e.order ?? i }]));
const EVENT_IDS = new Set(EVENT_BY_ID.keys());
const DEFENSE_BY_APP = Object.fromEntries(APPRENTICES.map((a) => [a.id, a.defenseId]));
const RESOURCE_KEYS = ['pages', 'insight', 'readers', 'cash', 'trust', 'boundary', 'morale'];

export function simError(code, message, extra = {}) {
  const err = new Error(`[${code}] ${message}`);
  err.code = code;
  Object.assign(err, extra);
  return err;
}
function fail(code, message, extra = {}) {
  throw simError(code, message, extra);
}
function clone(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}
function isObj(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }
function isNum(v) { return typeof v === 'number' && Number.isFinite(v); }
function isInt(v) { return Number.isInteger(v); }
function round2(v) { return Math.round(v * 100) / 100; }

// ── 初始状态 ────────────────────────────────────────────────────────────────

function blankApprentice() {
  return { stage: 0, task: null, graduated: false, stayed: null, path: null, bond: 0 };
}

export function createRun(now = 0) {
  const s = {
    version: SAVE_VERSION,
    runId: `run-${Math.floor(now || 0)}`,
    startedAt: now || 0,
    lastSeen: now || 0,

    phase: 1,
    phaseT: 0,

    pages: 36,
    insight: 18,
    readers: 44,
    cash: 180,
    trust: 56,
    boundary: 68,
    morale: 58,

    grant: 22,
    accessPolicy: 'gift',
    budgetMode: 'steady',
    robotPolicy: 'three-seal',
    robots: { yan: 1, ye: 1, ting: 1 },
    slots: [
      { track: 'nature', mode: 'close' },
      { track: 'poetry', mode: 'flow' },
      null,
    ],

    apprentices: { tang: blankApprentice(), li: blankApprentice(), man: blankApprentice() },
    curated: {},
    foundPages: [],
    flags: {},

    // v1.1：潮间带本季观察 / 照护；每潮潮报；下一季旧物回声
    shoreLog: { observed: {}, cared: {} },
    tideReports: [],
    oldEchoes: [],
    // v1.2：机器年轮 / 余潮 / 残页与旧书
    robotRest: null,
    robotLogs: [],
    afterglow: 0,
    mending: { scraps: 1, books: 1, mendedScraps: 0, mendedBooks: 0 },
    // v1.3：主线玩法 B《补页成图》的卷面（一季一卷）
    pageScroll: newPageScroll(pageSeedFromRun(now), 1),
    // v1.4：主线玩法 A《校书有灵》的校书路 / 牌组 / 六卷进度
    collation: { path: null, deck: [], completed: {}, current: null, pendingReward: null },
    // v1.5：主线玩法 D《一池一世界》的后园潮池
    tidePool: newTidePool(1),

    seenEvents: [],
    activeEvent: null,
    pendingEvents: [],
    eventHistory: [],
    lastResolution: null,

    notes: [],
    noteSeq: 0,
    ledger: [],

    energyHike: false,
    distress: 0,
    loan: null,
    crowdFunds: 0,
    commissions: 0,
    lastCrowdPhase: -9,

    stats: {
      lessonsStarted: 0, lessonsDone: 0, volumesCurated: 0, pagesCollected: 0,
      eventsResolved: 0, finalesHeld: 0, totalPagesEarned: 0, robotRested: 0, mendedScraps: 0, mendedBooks: 0,
    },
    ended: false,
    endingId: null,
    introSeen: false,
  };
  pushNote(s, {
    kind: 'system', tone: 'info', title: '到馆第一日',
    text: '闻溪把听卷铜环放进你掌心，铜环还带着一点旧茶的温度。「书不是等的，是养的。」她说。十二潮之后，望潮台见。',
  });
  return s;
}

// ── 小工具 ──────────────────────────────────────────────────────────────────

function pushNote(s, { kind = 'system', title = '', text = '', tone = 'info' }) {
  s.noteSeq = (s.noteSeq || 0) + 1;
  const info = phaseInfo(s.phase, s.phaseT);
  s.notes.push({
    id: `n${s.noteSeq}`, seq: s.noteSeq, phase: s.phase, phaseLabel: info.fullName,
    kind, title, text, tone,
  });
  if (s.notes.length > 90) s.notes.splice(0, s.notes.length - 90);
}

function applyDelta(s, delta) {
  if (!delta) return;
  for (const [k, raw] of Object.entries(delta)) {
    if (!RESOURCE_KEYS.includes(k)) fail('BAD_DELTA', `未知资源「${k}」`);
    if (!isNum(raw)) fail('BAD_DELTA', `资源「${k}」的增减不是有限数字`);
    s[k] += raw;
  }
  if (s.pages < 0) s.pages = 0;
  if (s.insight < 0) s.insight = 0;
  if (s.readers < 0) s.readers = 0;
  s.trust = clamp(s.trust, 0, 100);
  s.boundary = clamp(s.boundary, 0, 100);
  s.morale = clamp(s.morale, 0, 100);
}

function addLoan(s, loan) {
  if (!isObj(loan) || !isNum(loan.amount) || !isNum(loan.dueAmount) || !isNum(loan.dueIn)) {
    fail('BAD_CONTENT', '借款效果格式不对');
  }
  s.cash += loan.amount;
  s.loan = {
    principal: loan.amount,
    amount: loan.amount,
    dueAmount: loan.dueAmount,
    duePhase: s.phase + Math.max(1, Math.round(loan.dueIn)),
    takenPhase: s.phase,
  };
  s.flags.loanTaken = true;
}

function loseLastVolumes(s, n) {
  const keys = Object.keys(s.curated || {});
  const remove = keys.slice(-Math.max(0, Math.floor(n)));
  for (const k of remove) delete s.curated[k];
  return remove;
}

function applyApprenticeChange(s, id, change) {
  const app = s.apprentices[id];
  if (!app) fail('BAD_CONTENT', `未知学徒「${id}」`);
  if (!isObj(change)) return;
  if (isNum(change.bond)) app.bond = (app.bond || 0) + change.bond;
  if (change.path && change.stayed !== 'auto' && change.stayed !== false) app.path = change.path;
  if (typeof change.graduated === 'boolean') app.graduated = change.graduated;
  if (change.stayed === 'auto') {
    const stay = s.boundary >= 60 && s.trust >= 56;
    app.stayed = stay;
    app.path = stay ? 'jury-stay' : 'jury-leave';
  } else {
    if (change.path && change.path !== 'jury') app.path = change.path;
    if (typeof change.stayed === 'boolean') app.stayed = change.stayed;
  }
  if (change.graduated && app.stage < LESSON_STAGES) app.stage = LESSON_STAGES;
}

// 返回要入队的事件 id 列表；其余效果即刻生效。
function applyEffects(s, effects, ev) {
  if (!effects) return [];
  if (effects.delta) applyDelta(s, effects.delta);
  if (effects.flags) {
    if (!isObj(effects.flags)) fail('BAD_CONTENT', 'effects.flags 必须是对象');
    Object.assign(s.flags, effects.flags);
  }
  if (effects.grant !== undefined) {
    if (!isNum(effects.grant) || effects.grant < 0) fail('BAD_CONTENT', 'grant 必须是非负数字');
    s.grant = effects.grant;
  }
  if (effects.accessPolicy !== undefined) {
    if (!ACCESS_BY_ID[effects.accessPolicy]) fail('BAD_CONTENT', `未知共阅方案「${effects.accessPolicy}」`);
    s.accessPolicy = effects.accessPolicy;
  }
  if (effects.budgetMode !== undefined) {
    if (!BUDGET_BY_ID[effects.budgetMode]) fail('BAD_CONTENT', `未知用度「${effects.budgetMode}」`);
    s.budgetMode = effects.budgetMode;
  }
  if (effects.robotPolicy !== undefined) {
    if (!ROBOT_POLICY_BY_ID[effects.robotPolicy]) fail('BAD_CONTENT', `未知机器人政策「${effects.robotPolicy}」`);
    s.robotPolicy = effects.robotPolicy;
  }
  if (effects.loan) addLoan(s, effects.loan);
  if (effects.loseVolume) {
    const lost = loseLastVolumes(s, effects.loseVolume);
    if (lost.length) pushNote(s, { kind: 'system', tone: 'warn', title: '水进了沉页窖', text: `最晚入藏的 ${lost.length} 卷被潮水浸坏了。` });
  }
  if (effects.apprentice) {
    for (const [id, change] of Object.entries(effects.apprentice)) applyApprenticeChange(s, id, change);
  }
  if (Array.isArray(effects.enqueue)) {
    for (const id of effects.enqueue) {
      if (!EVENT_IDS.has(id)) fail('BAD_CONTENT', `enqueue 的事件不存在：${id}`);
    }
    return effects.enqueue;
  }
  return [];
}

// ── 事件 ────────────────────────────────────────────────────────────────────

export function getEventById(id) {
  return EVENT_BY_ID.get(id) || null;
}
export function getActiveEvent(state) {
  return state?.activeEvent ? EVENT_BY_ID.get(state.activeEvent) || null : null;
}
export function eventIds() {
  return [...EVENT_IDS];
}

function isEventKnown(s, id) {
  return s.seenEvents.includes(id) || s.activeEvent === id || s.pendingEvents.includes(id);
}

function enqueueEvent(s, id) {
  if (!EVENT_IDS.has(id) || isEventKnown(s, id)) return false;
  if (!s.activeEvent) s.activeEvent = id;
  else s.pendingEvents.push(id);
  return true;
}

// 触发：到达某潮的定时事件 + 条件事件。已在场/已见/已排队的不重复。
function checkEvents(s) {
  if (!s || s.ended) return;
  const scheduled = [];
  const conditional = [];
  for (const ev of EVENTS) {
    if (ev.kind === 'defense') continue;
    if (ev.triggerPhase === s.phase && (!ev.when || ev.when(s))) scheduled.push(ev);
    else if (ev.conditional && (!ev.when || ev.when(s))) conditional.push(ev);
  }
  scheduled.sort((a, b) => a._order - b._order);
  conditional.sort((a, b) => a._order - b._order);
  for (const ev of [...scheduled, ...conditional]) enqueueEvent(s, ev.id);
}

export function resolveEvent(state, optionId) {
  const s = clone(state);
  if (!s.activeEvent) fail('NO_EVENT', '眼下没有等你回应的笺。');
  const ev = EVENT_BY_ID.get(s.activeEvent);
  if (!ev) fail('BAD_STATE', `事件不存在：${s.activeEvent}`);
  let opt = ev.options.find((o) => o.id === optionId);
  if (!opt && typeof optionId === 'number') opt = ev.options[optionId];
  if (!opt) fail('NO_OPTION', `这封笺没有选项「${optionId}」。`);

  // 自动去留结果需要在 delta 生效之后判定（比如答辩评审看的是当下边界与公信）。
  let toEnqueue = [];
  let autoOutcome = null;
  const enforceOrder = () => {
    // applyEffects 内部按 delta→flags→...；这里先做即时效果，再决定 auto。
    toEnqueue = applyEffects(s, opt.effects, ev);
    if (opt.effects?.apprentice) {
      for (const [id, change] of Object.entries(opt.effects.apprentice)) {
        if (change.stayed === 'auto') autoOutcome = { id, stayed: !!s.apprentices[id].stayed };
      }
    }
  };
  enforceOrder();

  let text = opt.outcome || '';
  if (opt.outcomes) {
    if (autoOutcome) text = autoOutcome.stayed ? (opt.outcomes.stay || opt.outcome || '') : (opt.outcomes.leave || opt.outcome || '');
    else if (ev.apprentice) {
      const app = s.apprentices[ev.apprentice];
      if (app && app.stayed === false) text = opt.outcomes.leave || opt.outcome || text;
      else if (app && app.stayed === true) text = opt.outcomes.stay || opt.outcome || text;
    }
  }

  s.seenEvents.push(ev.id);
  s.eventHistory.push({ eventId: ev.id, optionId: opt.id, phase: s.phase, at: phaseInfo(s.phase, s.phaseT).fullName });
  s.stats.eventsResolved = (s.stats.eventsResolved || 0) + 1;
  s.lastResolution = {
    eventId: ev.id, optionId: opt.id, title: opt.label, text,
    auto: autoOutcome ? { apprenticeId: autoOutcome.id, stayed: autoOutcome.stayed } : null,
    phase: s.phase, phaseLabel: phaseInfo(s.phase, s.phaseT).fullName,
  };
  pushNote(s, {
    kind: ev.kind === 'defense' ? 'defense' : 'event',
    tone: 'event', title: `${ev.title} · ${opt.label}`, text,
  });

  s.activeEvent = null;
  if (s.pendingEvents.length) s.activeEvent = s.pendingEvents.shift();
  for (const id of toEnqueue) enqueueEvent(s, id);
  checkEvents(s);
  return s;
}

// ── 潮汐推进 ────────────────────────────────────────────────────────────────

function applyRates(s, rates, frac) {
  s.pages = Math.max(0, s.pages + rates.pages * frac);
  s.insight = Math.max(0, s.insight + rates.insight * frac);
  s.readers = Math.max(0, s.readers + rates.readers * frac);
  s.trust = clamp(s.trust + rates.trust * frac, 0, 100);
  s.boundary = clamp(s.boundary + rates.boundary * frac, 0, 100);
  s.morale = clamp(s.morale + rates.morale * frac, 0, 100);
}

function completeLesson(s, id) {
  const app = s.apprentices[id];
  if (!app || !app.task) return;
  const info = APP_BY_ID[id] || {};
  const method = METHOD_BY_ID[app.task.methodId] || METHOD_BY_ID.close;
  const matched = info.likedMethod === method.id;
  if (method.id === 'group' && matched) applyDelta(s, { morale: 2 });
  else if (matched) applyDelta(s, { insight: 1 });
  applyDelta(s, method.delta || {});
  app.stage = Math.min(LESSON_STAGES, app.stage + 1);
  app.bond = (app.bond || 0) + 1;
  app.task = null;
  s.stats.lessonsDone = (s.stats.lessonsDone || 0) + 1;
  const stageInfo = info.stages?.[app.stage - 1];
  const noteText = info.lessonNotes?.[app.stage] || info.lessonNotes?.[String(app.stage)] || '';
  const tail = app.stage >= LESSON_STAGES
    ? ' 三段课业已满，回育才院可以为她主持出师答辩了。'
    : '';
  pushNote(s, {
    kind: 'lesson', tone: 'good',
    title: `${info.name || id} · 第 ${app.stage} 程${matched ? ' · 合拍' : ''}`,
    text: `${noteText}${matched && info.likedNote ? ` ${info.likedNote}` : ''}${tail}`,
  });
}

function tickTasks(s, dt) {
  for (const id of APP_IDS) {
    const app = s.apprentices[id];
    if (!app?.task) continue;
    app.task.remainingSec = Math.max(0, app.task.remainingSec - dt);
    if (app.task.remainingSec <= 1e-6) completeLesson(s, id);
  }
}

function finishPhase(s, { offline = false } = {}) {
  if (s.ended) return;
  const oldPhase = s.phase;
  const info = phaseInfo(oldPhase, 0.999);
  const fx = computeEffects(s);
  const ledger = {
    phase: oldPhase, dayLabel: info.dayLabel, partName: info.partName,
    grant: fx.cash.grant, access: fx.cash.access, craft: fx.cash.craft, deal: fx.cash.deal,
    income: fx.cash.income,
    base: fx.cash.base, staff: fx.cash.staff, repair: fx.cash.repair,
    budget: fx.cash.budget, energy: fx.cash.energy, expenses: fx.cash.expenses,
    net: fx.cash.net, cashBefore: round2(s.cash), loan: null, distressInc: 0,
  };
  s.cash = round2(s.cash + fx.cash.net);

  if (s.cash < 0) {
    s.distress += 1;
    ledger.distressInc += 1;
  }

  // 到期借款：自动扣还；余额不足记违约并再记一次财务危机。
  if (s.loan && oldPhase + 1 >= s.loan.duePhase) {
    const due = s.loan.dueAmount;
    const canPay = s.cash >= due;
    s.cash = round2(s.cash - due);
    ledger.loan = { amount: due, status: canPay ? 'repaid' : 'defaulted', duePhase: s.loan.duePhase };
    if (canPay) {
      s.flags.loanRepaid = true;
    } else {
      s.flags.loanDefaulted = true;
      s.distress += 1;
      ledger.distressInc += 1;
    }
    s.loan = null;
  }
  ledger.cashAfter = round2(s.cash);
  s.ledger.push(ledger);
  if (s.ledger.length > 24) s.ledger.splice(0, s.ledger.length - 24);

  const newPhase = oldPhase + 1;
  s.phase = newPhase;
  s.phaseT = 0;

  if (newPhase === 7 && !s.energyHike) {
    s.energyHike = true;
    pushNote(s, {
      kind: 'system', tone: 'warn', title: '灯油调价',
      text: '第 7 潮起，灯油每潮多支 8 贝。潮声里夹着一点焦味——今年的大潮来得比日历上早。',
    });
  }
  if (newPhase === SEASON_PHASES + 1) {
    pushNote(s, {
      kind: 'system', tone: 'gold', title: '十二潮已满',
      text: '潮心树的叶子齐齐亮了一瞬。十二潮走完了，你可以去望潮台主持望潮夜；也可以继续留在长潮里，把没做完的事做完。',
    });
  }
  // v1.2：下一潮回岗；余潮递减；残页与旧书随潮水送来（有上限，不催人）。
  s.robotRest = null;
  if (s.afterglow > 0) {
    s.afterglow -= 1;
    if (s.afterglow === 0) {
      pushNote(s, {
        kind: 'system', tone: 'gold', title: '余潮已尽',
        text: '三潮余韵走完了。灯还亮着——可以去望潮台「收灯过冬」，也可以继续留馆守夜。树不催你。',
      });
    }
  }
  if ((newPhase === 4 || newPhase === 8) && s.mending.scraps < 3) {
    s.mending.scraps += 1;
    pushNote(s, { kind: 'system', tone: 'info', title: '潮水送来一页残页', text: '一页被浪泡软的旧纸卡在浮根圃的石缝里，字迹还认得一半。回浆，或者先让它躺在那里。' });
  }
  if ((newPhase === 7 || newPhase === 11) && s.mending.books < 2) {
    s.mending.books += 1;
    pushNote(s, { kind: 'system', tone: 'info', title: '一册旧书受潮了', text: '不知谁把一册旧书落在了窗边。书页鼓起来，像在轻轻喘气；去织卷坊修一修，还能读。' });
  }
  // v1.3：补页换潮（余墨留白 / 补手牌 / 第 13 潮结卷）
  advancePageScrollForPhase(s, newPhase);
  // v1.5：潮池换潮（照料回 2 / 邻居按条件来去 / 第 13 潮收池）
  advanceTidePoolForPhase(s, newPhase);
  checkEvents(s);
}

/**
 * 推进现实时间。返回新 state。
 * 在线调用时，若中途触发事件，会停在事件出现的地方（余下时间不再消耗）；
 * offline=true 用于离线补算，事件会入队但不阻止时间继续。
 */
export function advance(state, seconds, { offline = false } = {}) {
  const s = clone(state);
  if (s.ended) return s;
  if (s.activeEvent && !offline) return s;
  if (!isNum(seconds) || seconds <= 0) return s;
  let left = Math.min(seconds, 24 * 3600);
  const maxStep = offline ? 5 : 0.5;
  let guard = 0;
  while (left > 1e-7 && guard++ < 250000) {
    if (s.ended) break;
    if (!offline && s.activeEvent) break;
    let phaseRemain = Math.max(0, (1 - s.phaseT) * PHASE_SECONDS);
    if (phaseRemain <= 1e-7) {
      s.phaseT = 0;
      finishPhase(s, { offline });
      continue;
    }
    const step = Math.min(left, phaseRemain, maxStep);
    const fx = computeEffects(s);
    applyRates(s, fx.rates, step / PHASE_SECONDS);
    tickTasks(s, step);
    s.phaseT += step / PHASE_SECONDS;
    left -= step;
    if (s.phaseT >= 1 - 1e-9) {
      s.phaseT = 0;
      finishPhase(s, { offline });
    }
    if (!offline && s.activeEvent) break;
  }
  if (s.phaseT < 0) s.phaseT = 0;
  if (s.phaseT > 1) s.phaseT = 1;
  return s;
}

// ── 玩家动作 ────────────────────────────────────────────────────────────────

export function markSeen(state, now) {
  const s = clone(state);
  s.lastSeen = isNum(now) ? now : s.lastSeen;
  return s;
}
export function markIntroSeen(state) {
  const s = clone(state);
  s.introSeen = true;
  return s;
}

export function setSlot(state, index, trackId, modeId = 'close') {
  const s = clone(state);
  if (!Number.isInteger(index) || index < 0 || index > 2) fail('BAD_SLOT', '潮眼只有三股。');
  if (trackId === null || trackId === undefined) { s.slots[index] = null; return s; }
  if (!TRACK_BY_ID[trackId]) fail('BAD_TRACK', `未知卷种「${trackId}」`);
  if (!MODE_BY_ID[modeId]) fail('BAD_MODE', `未知读法「${modeId}」`);
  s.slots[index] = { track: trackId, mode: modeId };
  checkEvents(s);
  return s;
}

export function setAccessPolicy(state, id) {
  const s = clone(state);
  if (!ACCESS_BY_ID[id]) fail('BAD_POLICY', `未知共阅方案「${id}」`);
  s.accessPolicy = id;
  checkEvents(s);
  return s;
}
export function setBudgetMode(state, id) {
  const s = clone(state);
  if (!BUDGET_BY_ID[id]) fail('BAD_BUDGET', `未知用度「${id}」`);
  s.budgetMode = id;
  checkEvents(s);
  return s;
}
export function setRobotPolicy(state, id) {
  const s = clone(state);
  if (!ROBOT_POLICY_BY_ID[id]) fail('BAD_POLICY', `未知机器人政策「${id}」`);
  s.robotPolicy = id;
  checkEvents(s);
  return s;
}

export function upgradeRobot(state, id) {
  const s = clone(state);
  if (!ROBOT_BY_ID[id]) fail('BAD_ROBOT', `没有这台缄默机：${id}`);
  const lvl = s.robots[id] || 1;
  if (lvl >= 3) fail('MAX_LEVEL', '这台缄默机的限位器已经加到最高档。');
  const cost = lvl === 1 ? { cash: 42, insight: 2 } : { cash: 78, insight: 5 };
  if (s.cash < cost.cash) fail('NO_CASH', `卷贝不够，升级需要 ${cost.cash} 贝。`);
  if (s.insight < cost.insight) fail('NO_INSIGHT', `烛思不够，升级需要 ${cost.insight} 烛思。`);
  s.cash -= cost.cash;
  s.insight -= cost.insight;
  s.robots[id] = lvl + 1;
  const r = ROBOT_BY_ID[id];
  pushNote(s, {
    kind: 'system', tone: 'good', title: `${r.name} · 限位器升到 ${lvl + 1} 级`,
    text: lvl + 1 >= 3 ? '闻砚把最后一道铜环扣上：“再往上就没有刻度了。剩下的，靠人看着。”' : '铜环又紧了一扣。机器做窄事的本事更稳了一点。',
  });
  checkEvents(s);
  return s;
}

export function restRobot(state, id) {
  const s = clone(state);
  const r = ROBOT_BY_ID[id];
  if (!r) fail('BAD_ROBOT', `没有这台缄默机：${id}`);
  if (s.robotPolicy === 'sealed') fail('ROBOT_SEALED', '三台缄默机都封存着。先让它们回到岗位，再说轮休。');
  if (s.robotRest && s.robotRest.phase === s.phase) {
    fail('ROBOT_REST_BUSY', s.robotRest.id === id ? `${r.name}这一潮已经在轮休了。` : '这一潮已经有一台机器在轮休了；让它们一台一台来。');
  }
  const log = nextRobotLog(s, id);
  s.robotRest = { id, phase: s.phase };
  let unlocked = null;
  if (log && !s.robotLogs.includes(log.id)) { s.robotLogs.push(log.id); unlocked = log; }
  if (unlocked) applyDelta(s, { morale: 1 });
  s.stats.robotRested = (s.stats.robotRested || 0) + 1;
  pushNote(s, {
    kind: 'robot', tone: 'info', title: `${r.name} · 轮休一潮`,
    text: unlocked ? `${unlocked.title}：${unlocked.text}` : `${r.name}把工具放回架子上，安静地待了一潮。这一潮它不工作，也不打扰谁。`,
  });
  checkEvents(s);
  return s;
}

export function mendScrap(state) {
  const s = clone(state);
  if (!s.mending || s.mending.scraps < 1) fail('NO_SCRAP', '眼下没有待回浆的残页。等潮水送来，或先去听风滩坐一会儿。');
  if (s.insight < 1) fail('NO_INSIGHT', '回浆要一点烛思；先去读一页书，或等灯下安静下来。');
  s.mending.scraps -= 1;
  s.insight -= 1;
  s.mending.mendedScraps += 1;
  s.stats.mendedScraps = (s.stats.mendedScraps || 0) + 1;
  applyDelta(s, { pages: 2, morale: 1 });
  pushNote(s, { kind: 'system', tone: 'good', title: '残页回浆 · 又长回两页', text: '把残页泡软、抄清、重新抄进纸里。浮根圃的苔把最后一角慢慢舔平——两页新的活页，从旧纸里长回来。' });
  checkEvents(s);
  return s;
}

export function mendBook(state) {
  const s = clone(state);
  if (!s.mending || s.mending.books < 1) fail('NO_BOOK', '眼下没有受潮的旧书。等潮水送来，或先去窗边看看。');
  if (s.pages < 2) fail('NO_PAGES', '修一册旧书要 2 页底纸。');
  if (s.insight < 1) fail('NO_INSIGHT', '修书要一点烛思；先让自己慢下来。');
  s.mending.books -= 1;
  s.pages -= 2;
  s.insight -= 1;
  s.mending.mendedBooks += 1;
  s.stats.mendedBooks = (s.stats.mendedBooks || 0) + 1;
  applyDelta(s, { morale: 2, trust: 1 });
  pushNote(s, { kind: 'system', tone: 'good', title: '旧书修补 · 又是一册能读的书', text: '掀开受潮的书页，一页页垫上吸水纸。书没有变新；它只是又可以被借走了。织卷坊的窗边多了一点旧纸的味道。' });
  checkEvents(s);
  return s;
}

// ── v1.3 · 补页成图（主线 B） ───────────────────────────────────────────────

const PAGE_DIRS = [
  { dr: -1, dc: 0, e: 0, n: 2 }, { dr: 0, dc: 1, e: 1, n: 3 },
  { dr: 1, dc: 0, e: 2, n: 0 }, { dr: 0, dc: -1, e: 3, n: 1 },
];
function pageNeighborIndices(cellIndex) {
  const r = Math.floor(cellIndex / PAGE_SCROLL_SIZE), c = cellIndex % PAGE_SCROLL_SIZE;
  const out = [];
  for (const d of PAGE_DIRS) {
    const nr = r + d.dr, nc = c + d.dc;
    if (nr < 0 || nr >= PAGE_SCROLL_SIZE || nc < 0 || nc >= PAGE_SCROLL_SIZE) continue;
    out.push({ index: nr * PAGE_SCROLL_SIZE + nc, ...d });
  }
  return out;
}
function pageAdjacent(scroll, cellIndex) {
  return pageNeighborIndices(cellIndex).some(({ index }) => !!scroll.board[index]);
}

/** 落一张页片：手牌 handIndex，空格 cellIndex，旋转 rotation×90°（顺时针）。 */
export function pagePlace(state, handIndex, cellIndex, rotation = 0) {
  const s = clone(state);
  const ps = s.pageScroll;
  if (!ps) fail('NO_PAGE_SCROLL', '这一季还没有铺开补页卷面。');
  if (ps.finished) fail('PAGE_SCROLL_DONE', '这一卷已经结卷了；去图志「补页」看看吧。');
  if (!isInt(handIndex) || handIndex < 0 || handIndex >= ps.hand.length) fail('BAD_PAGE_HAND', '手里没有这张页片。');
  if (!isInt(cellIndex) || cellIndex < 0 || cellIndex >= PAGE_SCROLL_CELLS) fail('BAD_PAGE_CELL', '卷面上没有这一格。');
  if (ps.board[cellIndex]) fail('PAGE_CELL_FILLED', '这一格已经有页片了。');
  if (ps.ink <= 0) fail('PAGE_NO_INK', '本潮的两点墨已经用完了；等下一潮，或让余墨留白。');
  if (!pageAdjacent(ps, cellIndex)) fail('PAGE_NOT_ADJACENT', '要挨着已有的页片放；点亮的空格才行。');

  const tile = ps.hand[handIndex];
  const rot = ((Math.floor(Number(rotation) || 0) % 4) + 4) % 4;
  const edges = rotatePageEdges(tile.edges, rot);
  let matched = 0, occupied = 0, joints = false;
  const recipes = [];
  for (const d of pageNeighborIndices(cellIndex)) {
    const nb = ps.board[d.index];
    if (!nb) continue;
    occupied += 1;
    if (edges[d.e] === nb.edges[d.n]) matched += 1;
    const rec = pageRecipeFor(tile.theme, nb.theme);
    if (rec) recipes.push(rec);
  }
  joints = occupied >= 2 && matched === occupied;

  ps.board[cellIndex] = { id: tile.id, theme: tile.theme, edges };
  ps.hand.splice(handIndex, 1);
  ps.ink -= 1;
  ps.placed += 1;
  ps.edgeHits += matched;
  if (joints) ps.joint += 1;
  const fresh = [];
  for (const rec of recipes) {
    ps.recipeHits += 1;
    if (!ps.recipeNames.includes(rec.name)) { ps.recipeNames.push(rec.name); fresh.push(rec.name); }
  }
  const bits = [];
  bits.push(matched > 0 ? `接上 ${matched}/${occupied} 条边` : `落下一张「${tile.theme}」页，边上留着缝`);
  if (joints) bits.push('合页 +2');
  if (recipes.length) bits.push(`互文「${recipes.map((r) => r.name).join('、')}」+${recipes.length * 2}`);
  if (fresh.length) bits.push(`新入录：${fresh.join('、')}`);
  if (ps.ink === 0) bits.push('本潮两点墨已用尽');
  ps.log = Array.isArray(ps.log) ? ps.log : [];
  ps.log.unshift({ kind: recipes.length ? 'recipe' : 'place', text: `第 ${ps.tide} 潮 · ${bits.join('；')}。` });
  ps.log = ps.log.slice(0, 18);
  ps.score = pageScore(ps);

  if (ps.placed >= PAGE_SCROLL_CELLS - 1) {
    const grade = finalizePageScroll(ps);
    pushNote(s, {
      kind: 'system', tone: 'gold', title: `补页收卷 · ${grade.name}`,
      text: `《万卷图志》的补页收卷了：卷评「${grade.name}」，卷面分 ${ps.score}。${ps.recipeNames.length ? `互文录：${ps.recipeNames.join('、')}。` : ''}`,
    });
  }
  return s;
}

/** 本潮余墨不落页：余墨 → 留白 + 余韵（2 分 / 点）。 */
export function pageLeaveBlank(state) {
  const s = clone(state);
  const ps = s.pageScroll;
  if (!ps) fail('NO_PAGE_SCROLL', '这一季还没有铺开补页卷面。');
  if (ps.finished) fail('PAGE_SCROLL_DONE', '这一卷已经结卷了。');
  if (ps.ink <= 0) fail('PAGE_NO_INK', '本潮的两点墨已经用完了。');
  const n = ps.ink;
  ps.blanks += n;
  ps.blankPoints += n * 2;
  ps.ink = 0;
  ps.score = pageScore(ps);
  ps.log = Array.isArray(ps.log) ? ps.log : [];
  ps.log.unshift({ kind: 'blank', text: `第 ${ps.tide} 潮 · 留白 ×${n}：空着的也是图的一部分，余韵 +${n * 2}。` });
  ps.log = ps.log.slice(0, 18);
  return s;
}

/** 潮水换潮：余墨转留白；第 13 潮起结卷；否则补手牌、墨回 2。 */
function advancePageScrollForPhase(s, newPhase) {
  const ps = s.pageScroll;
  if (!ps || ps.finished || newPhase <= ps.tide) return;
  if (ps.ink > 0) {
    ps.blanks += ps.ink;
    ps.blankPoints += ps.ink * 2;
    ps.log = Array.isArray(ps.log) ? ps.log : [];
    ps.log.unshift({ kind: 'blank', text: `第 ${ps.tide} 潮 · 余墨 ${ps.ink} 点化作留白，余韵 +${ps.ink * 2}。` });
    ps.ink = 0;
  }
  ps.score = pageScore(ps);
  if (newPhase > PAGE_SCROLL_TIDES) {
    const grade = finalizePageScroll(ps);
    pushNote(s, {
      kind: 'system', tone: 'gold', title: `补页收卷 · ${grade.name}`,
      text: `十二潮走完，《万卷图志》的补页收卷了：卷评「${grade.name}」，卷面分 ${ps.score}。${ps.recipeNames.length ? `互文录：${ps.recipeNames.join('、')}。` : '下一季再铺一卷吧。'}`,
    });
    return;
  }
  ps.tide = newPhase;
  ps.ink = PAGE_SCROLL_INKS;
  refillPageHand(ps);
  ps.log = Array.isArray(ps.log) ? ps.log : [];
  ps.log.unshift({ kind: 'tide', text: `第 ${newPhase} 潮。手中页片补到 ${ps.hand.length} 张，墨补到 ${PAGE_SCROLL_INKS} 点。` });
  ps.log = ps.log.slice(0, 18);
  ps.score = pageScore(ps);
}

/** 望潮夜前若卷面还没走完十二潮（旧档 / 调试跳潮），按当前状态结卷。 */
function ensurePageScrollFinal(s) {
  const ps = s.pageScroll;
  if (!ps || ps.finished) return;
  if (ps.ink > 0) {
    ps.blanks += ps.ink; ps.blankPoints += ps.ink * 2; ps.ink = 0;
  }
  const grade = finalizePageScroll(ps);
  pushNote(s, {
    kind: 'system', tone: 'gold', title: `补页收卷 · ${grade.name}`,
    text: `《万卷图志》的补页收卷了：卷评「${grade.name}」，卷面分 ${ps.score}。`,
  });
}

// ── v1.4 · 校书有灵（主线 A） ───────────────────────────────────────────────

function collationLog(cur, text) {
  cur.log = Array.isArray(cur.log) ? cur.log : [];
  cur.log.unshift({ text, at: Date.now() });
  if (cur.log.length > 16) cur.log.length = 16;
}
function collationDraw(cur, n) {
  for (let i = 0; i < n; i++) {
    if (!cur.draw.length) {
      if (!cur.discard.length) break;
      cur.shuffleSeed = (Math.imul((cur.shuffleSeed >>> 0) || 1, 1664525) + 1013904223) >>> 0;
      cur.draw = shuffleCards(cur.discard, cur.shuffleSeed);
      cur.discard = [];
    }
    cur.hand.push(cur.draw.shift());
  }
}
function collationFirstOpen(cur) {
  return cur?.doubts ? cur.doubts.findIndex((d) => !d.done) : -1;
}

/** 选一条校书路：自然志 / 诗与歌 / 星图数理；一季只能选一次。 */
export function chooseCollationPath(state, pathId) {
  const s = clone(state);
  if (!s.collation) s.collation = { path: null, deck: [], completed: {}, current: null, pendingReward: null };
  if (s.collation.path) fail('COLLATION_PATH_SET', '这一季的校书路已经选过了；换一季再选一条。');
  if (!COLLATION_PATH_BY_ID[pathId]) fail('BAD_COLLATION_PATH', '没有这条校书路。');
  s.collation.path = pathId;
  s.collation.deck = starterDeck(pathId);
  return s;
}

/** 开一卷校次：把本季牌组 + 同席牌洗成抽牌堆；第一回合抽 5 张、3 点灯油、4 回合。 */
export function startCollation(state, caseId, companionId = 'tang') {
  const s = clone(state);
  const c = s.collation;
  if (!c?.path) fail('NO_COLLATION_PATH', '先在图志「校书」里选一条校书路。');
  if (c.current) fail('COLLATION_ACTIVE', '手上还有一卷没校完。');
  if (c.pendingReward) fail('COLLATION_REWARD', '先把上一卷的校勘牌收好。');
  const cs = COLLATION_CASE_BY_ID[caseId];
  if (!cs) fail('BAD_COLLATION_CASE', '没有这一卷。');
  if (s.phase < cs.unlockPhase) fail('COLLATION_LOCKED', `这一卷要到第 ${cs.unlockPhase} 潮才开卷。`);
  if (c.completed[caseId]) fail('COLLATION_DONE', '这一卷已经校过了；换一季再校它。');
  if (!COLLATION_COMPANION_BY_ID[companionId]) companionId = 'tang';
  const comp = COLLATION_COMPANION_BY_ID[companionId];
  const deck = [...c.deck, comp.cardId].filter((id) => COLLATION_CARD_BY_ID[id]);
  const idx = Math.max(0, Object.keys(c.completed).length);
  const seed = (((Math.floor(Number(s.startedAt) || 0) + (idx + 1) * 7919) ^ 0x9e3779b9) >>> 0) || 1;
  const cur = {
    caseId, companionId, turn: 1, maxTurns: COLLATION_MAX_TURNS, oil: COLLATION_OIL,
    doubts: cs.doubts.map((d) => ({ id: d.id, kind: d.kind, label: d.label, need: d.need, proof: 0, bonus: 0, done: false })),
    hand: [], draw: shuffleCards(deck, seed), discard: [], exhaust: [], playedIds: [],
    doubt: 0, shuffleSeed: seed, status: 'playing', result: null,
    log: [{ text: `${cs.no}《${cs.title}》开卷：${cs.doubts.length} 处疑点，${COLLATION_MAX_TURNS} 回合，${COLLATION_OIL} 点灯油。`, at: Date.now() }],
  };
  collationDraw(cur, 5);
  c.current = cur;
  c.pendingReward = null;
  return s;
}

/** 打出一张手牌。单点牌需要传 doubtIndex；范围 / 无目标牌忽略它。 */
export function collationPlay(state, handIndex, doubtIndex = null) {
  const s = clone(state);
  const c = s.collation;
  const cur = c?.current;
  if (!cur || cur.status !== 'playing') fail('NO_COLLATION_ACTIVE', '眼下没有在做的校次。');
  if (!isInt(handIndex) || handIndex < 0 || handIndex >= cur.hand.length) fail('BAD_COLLATION_HAND', '手里没有这张牌。');
  const cardId = cur.hand[handIndex];
  const card = COLLATION_CARD_BY_ID[cardId];
  if (!card) fail('BAD_COLLATION_CARD', '这张校勘牌不见了。');
  if (cur.oil < card.cost) fail('NO_COLLATION_OIL', `灯油不够：这张牌要 ${card.cost} 点灯油。`);
  let target = null;
  if (card.target === 'one') {
    if (!isInt(doubtIndex) || doubtIndex < 0 || doubtIndex >= cur.doubts.length || cur.doubts[doubtIndex].done) fail('BAD_COLLATION_TARGET', '先选一处还没校定的疑点。');
    target = cur.doubts[doubtIndex];
  }
  const fx = card.effects || {};
  if (fx.spendDoubt && (cur.doubt || 0) <= 0) fail('NO_COLLATION_DOUBT', '眼下没有存疑可以守；先「阙疑」攒一点吧。');

  cur.oil -= card.cost;
  cur.hand.splice(handIndex, 1);
  cur.playedIds = Array.isArray(cur.playedIds) ? cur.playedIds : [];
  cur.playedIds.push(cardId);
  if (fx.exhaust) cur.exhaust.push(cardId); else cur.discard.push(cardId);

  const clearedBefore = cur.doubts.filter((d) => d.done).length;
  const clearedNow = [];
  const bits = [];
  const applyProof = (d, base) => {
    if (!d || d.done) return 0;
    let amount = base;
    if (fx.bonusKind && d.kind === fx.bonusKind) amount += fx.bonus || 0;
    if (fx.bonusIfMarked && d.bonus > 0) amount += fx.bonusIfMarked;
    if (fx.bonusIfPlayed && cur.playedIds.includes(fx.bonusIfPlayed)) amount += fx.bonus || 0;
    if (d.bonus > 0) { amount += d.bonus; d.bonus = 0; }
    d.proof = Math.min(d.need, (d.proof || 0) + amount);
    if (d.proof >= d.need && !d.done) { d.done = true; clearedNow.push(d.label); }
    return amount;
  };

  if (fx.proof && target) {
    const amount = applyProof(target, fx.proof);
    bits.push(`「${target.label}」清样 +${amount}（${target.done ? '校定' : `余 ${target.need - target.proof}`}）`);
  }
  if (fx.proofAll) {
    let total = 0;
    for (const d of cur.doubts) { if (!d.done) total += applyProof(d, fx.proofAll); }
    bits.push(`未定疑点各清样 +${fx.proofAll}（共 ${total}）`);
  }
  if (fx.spendDoubt) {
    const n = Math.min(4, cur.doubt || 0);
    cur.doubt -= n;
    let total = 0;
    if (fx.proofAllPerDoubt) for (const d of cur.doubts) { if (!d.done) total += applyProof(d, n * fx.proofAllPerDoubt); }
    bits.push(`消耗 ${n} 点存疑 · 未定疑点清样 +${total}`);
  }
  if (fx.mark && target) {
    target.bonus = (target.bonus || 0) + fx.mark;
    bits.push(`「${target.label}」批注 +${fx.mark}`);
  }
  if (fx.doubt) { cur.doubt = (cur.doubt || 0) + fx.doubt; bits.push(`存疑 +${fx.doubt}`); }
  if (fx.oil) { cur.oil += fx.oil; bits.push(`灯油 +${fx.oil}`); }
  if (fx.draw) { collationDraw(cur, fx.draw); bits.push(`抽 ${fx.draw} 张`); }
  if (fx.drawIfClear && clearedNow.length) { collationDraw(cur, fx.drawIfClear); bits.push(`因校定抽 ${fx.drawIfClear} 张`); }
  if (fx.bonusIfPlayed && cur.playedIds.includes(fx.bonusIfPlayed) && bits.length) bits.push('连校生威');
  if (clearedNow.length) bits.push(`校定：${clearedNow.join('、')}`);

  collationLog(cur, `${card.name}：${bits.join('；') || '落下一笔'}。`);

  const allDone = cur.doubts.every((d) => d.done);
  if (allDone) settleCollation(s, 'dingben');
  // 清完疑点就结卷；否则保持 playing，等玩家结束回合或继续出牌。
  return s;
}

/** 结束本回合：弃掉手牌；若已到最后一回合 → 存疑本；否则补 5 张、灯油回 3。 */
export function collationEndTurn(state) {
  const s = clone(state);
  const cur = s.collation?.current;
  if (!cur || cur.status !== 'playing') fail('NO_COLLATION_ACTIVE', '眼下没有在做的校次。');
  if (cur.doubts.every((d) => d.done)) { settleCollation(s, 'dingben'); return s; }
  cur.discard.push(...cur.hand);
  cur.hand = [];
  if (cur.turn >= cur.maxTurns) {
    settleCollation(s, cur.doubts.every((d) => d.done) ? 'dingben' : 'cunyi');
    return s;
  }
  cur.turn += 1;
  cur.oil = COLLATION_OIL;
  cur.playedIds = [];
  collationDraw(cur, 5);
  collationLog(cur, `第 ${cur.turn} 回合：灯油回 ${COLLATION_OIL} 点，抽 5 张牌。`);
  return s;
}

/** 结卷：定本 +1 烛思；存疑本不扣分；两路都进校书录并发 3 张奖励牌。 */
function settleCollation(s, result) {
  const cur = s.collation.current;
  if (!cur || cur.status !== 'playing') return;
  cur.status = 'settled';
  cur.result = result;
  const cs = COLLATION_CASE_BY_ID[cur.caseId];
  const cleared = cur.doubts.filter((d) => d.done).length;
  cur.cleared = cleared;
  cur.total = cur.doubts.length;
  s.collation.completed[cur.caseId] = {
    result, cleared, total: cur.doubts.length, turnsUsed: cur.turn, rewardCard: null,
  };
  s.collation.pendingReward = { caseId: cur.caseId, result, choices: cs.rewards.slice(0, 3) };
  if (result === 'dingben') applyDelta(s, { insight: 1 });
  collationLog(cur, result === 'dingben'
    ? `校成定本：${cleared}/${cur.doubts.length} 处疑点落定，+1 烛思。`
    : `存疑本：校定 ${cleared}/${cur.doubts.length} 处，余下留待下一季；不打叉，也不硬改。`);
}

/** 三选一收下一张校勘牌；传 null 或空则这一卷不取牌。 */
export function collationChooseReward(state, cardId = null) {
  const s = clone(state);
  const c = s.collation;
  const pr = c?.pendingReward;
  if (!pr) fail('NO_COLLATION_REWARD', '眼下没有待选的校勘牌。');
  if (cardId) {
    if (!pr.choices.includes(cardId)) fail('BAD_COLLATION_REWARD', '这张牌不在这一卷的校勘牌里。');
    const card = COLLATION_CARD_BY_ID[cardId];
    if (!card || card.companion) fail('BAD_COLLATION_REWARD', '这张牌不能收进牌组。');
    c.deck.push(cardId);
  }
  const h = c.completed[pr.caseId];
  if (h) h.rewardCard = cardId || null;
  c.pendingReward = null;
  c.current = null;
  return s;
}

// ── v1.5 · 一池一世界（主线 D） ─────────────────────────────────────────────

function tidePoolLog(tp, kind, text) {
  tp.log = Array.isArray(tp.log) ? tp.log : [];
  tp.log.unshift({ kind, text });
  if (tp.log.length > 16) tp.log.length = 16;
}

/** 按当前环境重算「谁此刻在池边」；新来的记 everMet，离开的留一句。 */
function tidePoolSync(s) {
  const tp = s.tidePool;
  if (!tp) return { added: [], left: [] };
  const eligible = tidePoolEligible(tp.env);
  const added = eligible.filter((id) => !tp.present.includes(id));
  const left = tp.present.filter((id) => !eligible.includes(id));
  tp.present = eligible;
  tp.everMet = [...new Set([...(tp.everMet || []), ...added])];
  for (const id of left) { const n = TIDE_POOL_NEIGHBOR_BY_ID[id]; if (n) tidePoolLog(tp, 'leave', n.leave); }
  for (const id of added) { const n = TIDE_POOL_NEIGHBOR_BY_ID[id]; if (n) tidePoolLog(tp, 'arrive', n.arrive); }
  return { added, left };
}

/** 做一次照料（每潮 2 次）：改变环境 → 邻居自己来 / 走。 */
export function tidePoolAct(state, actionId) {
  const s = clone(state);
  const tp = s.tidePool;
  if (!tp) fail('NO_TIDE_POOL', '这一季的潮池还没醒来。');
  if (tp.finished) fail('TIDE_POOL_DONE', '潮池在冬天里睡着了；下一季再来看它。');
  const act = TIDE_POOL_ACTION_BY_ID[actionId];
  if (!act) fail('BAD_TIDE_POOL_ACTION', '没有这道照料。');
  if (tp.care <= 0) fail('TIDE_POOL_CARE', '这一潮的两次照料已经用完了；潮水会再来的。');
  if (!tidePoolCanAct(tp, actionId)) fail('TIDE_POOL_LIMIT', '这一项已经到边了，没法再改。');
  for (const [k, v] of Object.entries(act.changes)) {
    const [lo, hi] = TIDE_POOL_BOUNDS[k];
    tp.env[k] = Math.max(lo, Math.min(hi, tp.env[k] + v));
  }
  tp.care -= 1;
  tidePoolLog(tp, 'care', `你${act.label}。`);
  tidePoolSync(s);
  return s;
}

/** 换潮：照料回 2；第 13 潮起潮池在冬天里收起来。 */
function advanceTidePoolForPhase(s, newPhase) {
  const tp = s.tidePool;
  if (!tp || tp.finished) return;
  if (newPhase > SEASON_PHASES) {
    tp.finished = true;
    tp.care = 0;
    tidePoolLog(tp, 'tide', '十二潮走完，潮池在冬天里安静下来。水还在，等下一季的潮再来。');
    return;
  }
  tp.tide = newPhase;
  tp.care = TIDE_POOL_CARE;
  tidePoolLog(tp, 'tide', `第 ${newPhase} 潮。潮水换了一层，池边又有了新的影子。`);
  tidePoolSync(s);
}

/** 望潮夜兜底：调试跳潮 / 旧档在 13 潮以后还没收池时收起来。 */
function ensureTidePoolFinal(s) {
  const tp = s.tidePool;
  if (!tp || tp.finished) return;
  tp.finished = true;
  tp.care = 0;
  tidePoolLog(tp, 'tide', '潮池在冬天里安静下来。水还在，等下一季的潮再来。');
}

export function startLesson(state, apprenticeId, methodId) {
  const s = clone(state);
  const app = s.apprentices[apprenticeId];
  if (!app) fail('BAD_APPRENTICE', `没有这位学徒：${apprenticeId}`);
  if (!APP_BY_ID[apprenticeId]) fail('BAD_CONTENT', `学徒内容缺失：${apprenticeId}`);
  if (app.graduated) fail('ALREADY_GRADUATED', '她已经出师了。');
  if (app.stage >= LESSON_STAGES) fail('DEFENSE_READY', '课业已满，该为她主持出师答辩了。');
  if (app.task) fail('TASK_ACTIVE', '她手上还有一程课业没读完。');
  const method = METHOD_BY_ID[methodId];
  if (!method) fail('BAD_METHOD', `未知教法「${methodId}」`);
  if (method.cost?.pages && s.pages < method.cost.pages) fail('NO_PAGES', `活页不够，需要 ${method.cost.pages} 页。`);
  if (method.cost?.insight && s.insight < method.cost.insight) fail('NO_INSIGHT', `烛思不够，需要 ${method.cost.insight} 烛思。`);
  if (method.cost) applyDelta(s, { pages: -(method.cost.pages || 0), insight: -(method.cost.insight || 0) });
  app.task = {
    methodId, startedPhase: s.phase,
    totalSec: method.phases * PHASE_SECONDS,
    remainingSec: method.phases * PHASE_SECONDS,
  };
  s.stats.lessonsStarted = (s.stats.lessonsStarted || 0) + 1;
  pushNote(s, {
    kind: 'lesson', tone: 'info', title: `${APP_BY_ID[apprenticeId].name} · ${method.name}`,
    text: `安排了一程「${method.name}」，约 ${method.phases} 潮后读完。${method.blurb || ''}`,
  });
  checkEvents(s);
  return s;
}

export function curateVolume(state, volumeId, editionId) {
  const s = clone(state);
  const vol = VOLUME_BY_ID.get(volumeId);
  if (!vol) fail('BAD_VOLUME', `没有这一卷：${volumeId}`);
  if (s.curated[volumeId]) fail('ALREADY_CURATED', '这一卷已经入藏了。');
  const ed = EDITION_BY_ID[editionId];
  if (!ed) fail('BAD_EDITION', `未知版本「${editionId}」`);
  if (s.pages + 1e-9 < ed.pages) fail('NO_PAGES', `活页不够，${ed.name}需要 ${ed.pages} 页。`);
  s.pages -= ed.pages;
  applyDelta(s, ed.delta);
  s.curated[volumeId] = editionId;
  s.stats.volumesCurated = (s.stats.volumesCurated || 0) + 1;
  pushNote(s, {
    kind: 'volume', tone: 'good', title: `《${vol.title}》入藏 · ${ed.name}`,
    text: `${vol.inscription ? `${vol.inscription} ` : ''}${ed.desc}`,
  });
  checkEvents(s);
  return s;
}

export function collectPage(state, pageId) {
  const s = clone(state);
  const page = LOOSE_PAGE_BY_ID[pageId];
  if (!page) fail('BAD_PAGE', `没有这张游页：${pageId}`);
  if (s.foundPages.includes(pageId)) fail('ALREADY_FOUND', '这张游页已经拾起来了。');
  s.foundPages.push(pageId);
  s.pages += page.reward;
  s.stats.pagesCollected = (s.stats.pagesCollected || 0) + 1;
  s.stats.totalPagesEarned = (s.stats.totalPagesEarned || 0) + page.reward;
  pushNote(s, { kind: 'page', tone: 'good', title: `拾起游页 · ${page.title}`, text: page.text });
  checkEvents(s);
  return s;
}

export function crowdfund(state) {
  const s = clone(state);
  if (s.crowdFunds >= MAX_CROWDFUNDS) fail('CROWDFUND_LIMIT', '这一季的共筹已经发起两次了。');
  if (s.phase - s.lastCrowdPhase < 2) fail('CROWDFUND_COOLDOWN', '大家刚捐过一轮，让热心先落落地。');
  const amount = s.crowdFunds === 0 ? 55 : 35;
  s.cash += amount;
  s.crowdFunds += 1;
  s.lastCrowdPhase = s.phase;
  applyDelta(s, { trust: -1, morale: 1 });
  pushNote(s, {
    kind: 'system', tone: 'info', title: '发起共筹',
    text: `岛民与旧读者凑来 ${amount} 贝。有人放下卷贝就走，有人留了一张字条：“灯亮着就好。”`,
  });
  checkEvents(s);
  return s;
}

export function takeCommission(state) {
  const s = clone(state);
  if (s.commissions >= MAX_COMMISSIONS) fail('COMMISSION_LIMIT', '这一季织卷坊已接了三次代工。');
  if (s.pages + 1e-9 < 6) fail('NO_PAGES', '接代工修裱需要 6 页底纸。');
  s.pages -= 6;
  s.cash += 16;
  s.commissions += 1;
  pushNote(s, { kind: 'system', tone: 'info', title: '接下一单代工修裱', text: '邻岛的书肆送来一箱受潮的账册。六页纸、半盏灯，换回十六枚卷贝。' });
  checkEvents(s);
  return s;
}

export function takeLoan(state) {
  const s = clone(state);
  if (s.loan) fail('LOAN_ACTIVE', '上一笔文脉银行的借款还没有结清。');
  if (s.flags.loanTaken) fail('LOAN_ONCE', '这一季已经向文脉银行借过一次了。');
  addLoan(s, { amount: LOAN_PRINCIPAL, dueAmount: LOAN_DUE, dueIn: LOAN_TERM_PHASES });
  pushNote(s, {
    kind: 'system', tone: 'warn', title: '向文脉银行借一季',
    text: `借得 ${LOAN_PRINCIPAL} 贝，${LOAN_TERM_PHASES} 潮后自动扣还 ${LOAN_DUE} 贝。栗伯叹了口气，把借据压在算盘下面。`,
  });
  checkEvents(s);
  return s;
}

export function repayLoan(state) {
  const s = clone(state);
  if (!s.loan) fail('NO_LOAN', '眼下没有需要偿还的借款。');
  if (s.cash + 1e-9 < s.loan.dueAmount) fail('NO_CASH', `卷贝不够，需要 ${s.loan.dueAmount} 贝才能提前还清。`);
  s.cash -= s.loan.dueAmount;
  s.flags.loanRepaid = true;
  s.loan = null;
  pushNote(s, { kind: 'system', tone: 'good', title: '提前还清文脉银行借款', text: `栗伯在借据上盖了“清”字，算盘珠子轻轻一响。` });
  checkEvents(s);
  return s;
}

export function startDefense(state, apprenticeId) {
  const s = clone(state);
  const app = s.apprentices[apprenticeId];
  if (!app) fail('BAD_APPRENTICE', `没有这位学徒：${apprenticeId}`);
  if (app.graduated) fail('ALREADY_GRADUATED', '她已经出师了。');
  if (app.stage < LESSON_STAGES) fail('NOT_READY', '她还没有读完三段课业。');
  if (s.activeEvent || s.pendingEvents.length) fail('EVENT_ACTIVE', '先把案头等你回应的笺处理完。');
  const defId = DEFENSE_BY_APP[apprenticeId];
  const ev = EVENT_BY_ID.get(defId);
  if (!ev) fail('BAD_CONTENT', `找不到答辩事件：${defId}`);
  if (s.seenEvents.includes(defId)) fail('DEFENSE_DONE', '答辩已经举行过了。');
  s.activeEvent = defId;
  return s;
}

export function holdFinale(state) {
  const s = clone(state);
  if (s.ended) fail('ALREADY_ENDED', '望潮夜已经举行过了。');
  if (!readyForFinale(s)) fail('FINALE_NOT_READY', '十二潮还没走完。等最后一潮的灯落下，再上望潮台。');
  if (s.activeEvent || s.pendingEvents.length) fail('EVENT_ACTIVE', '先把案头等你回应的笺处理完，再主持望潮夜。');
  ensurePageScrollFinal(s);
  ensureTidePoolFinal(s);
  const id = resolveEnding(s);
  if (!ENDING_IDS.includes(id)) fail('BAD_ENDING', `未知馆运：${id}`);
  s.endingId = id;
  s.ended = true;
  s.afterglow = 0;
  s.flags.finaleHeld = true;
  s.stats.finalesHeld = (s.stats.finalesHeld || 0) + 1;
  pushNote(s, { kind: 'finale', tone: 'gold', title: '望潮夜', text: `你在望潮台把这一季的账、人和书念给潮水听。潮水退去时，馆运有了名字：${id}。` });
  return s;
}

export function continueAfterEnding(state) {
  const s = clone(state);
  if (!s.ended) fail('NOT_ENDED', '眼下并没有落定的望潮夜。');
  s.flags.finaleHeld = true;
  s.afterglow = 3;
  pushNote(s, { kind: 'system', tone: 'info', title: '回到馆中 · 余下三潮', text: '望潮夜散场了，灯还亮着。余下三潮，慢慢把没收尾的事收一收；之后可以去望潮台「收灯过冬」，或者继续守夜。' });
  s.ended = false;
  s.endingId = null;
  return s;
}

// 供测试/界面查询
export function canStartLesson(state, apprenticeId, methodId) {
  const app = state.apprentices?.[apprenticeId];
  const method = METHOD_BY_ID[methodId];
  if (!app || !method || app.graduated || app.task || app.stage >= LESSON_STAGES) return false;
  if ((method.cost?.pages || 0) > state.pages + 1e-9) return false;
  if ((method.cost?.insight || 0) > state.insight + 1e-9) return false;
  return true;
}

// ── 存档读取 ────────────────────────────────────────────────────────────────

function numOrNull(v) { return isNum(v) ? v : null; }

export function hydrateRun(raw) {
  try {
    if (!isObj(raw) || raw.version !== SAVE_VERSION) return null;
    if (!isInt(raw.phase) || raw.phase < 1) return null;
    if (!isNum(raw.phaseT) || raw.phaseT < 0 || raw.phaseT > 1) return null;
    for (const k of ['pages', 'insight', 'readers', 'cash', 'trust', 'boundary', 'morale', 'grant']) {
      if (!isNum(raw[k])) return null;
    }
    if (!Array.isArray(raw.slots) || raw.slots.length !== 3) return null;
    if (!isObj(raw.apprentices) || !isObj(raw.curated) || !isObj(raw.flags) || !Array.isArray(raw.notes) || !Array.isArray(raw.ledger)) return null;

    const base = createRun(raw.startedAt || 0);
    const s = clone(base);
    s.version = SAVE_VERSION;
    s.runId = typeof raw.runId === 'string' ? raw.runId : base.runId;
    s.startedAt = isNum(raw.startedAt) ? raw.startedAt : 0;
    s.lastSeen = isNum(raw.lastSeen) ? raw.lastSeen : s.startedAt;
    s.phase = raw.phase;
    s.phaseT = clamp(raw.phaseT, 0, 1);

    for (const k of ['pages', 'insight', 'readers', 'cash', 'trust', 'boundary', 'morale']) {
      s[k] = raw[k];
    }
    s.trust = clamp(s.trust, 0, 100);
    s.boundary = clamp(s.boundary, 0, 100);
    s.morale = clamp(s.morale, 0, 100);
    s.grant = Math.max(0, raw.grant);
    if (ACCESS_BY_ID[raw.accessPolicy]) s.accessPolicy = raw.accessPolicy;
    if (BUDGET_BY_ID[raw.budgetMode]) s.budgetMode = raw.budgetMode;
    if (ROBOT_POLICY_BY_ID[raw.robotPolicy]) s.robotPolicy = raw.robotPolicy;
    s.robots = { ...base.robots };
    if (isObj(raw.robots)) {
      for (const id of ['yan', 'ye', 'ting']) {
        const lv = raw.robots[id];
        if (isInt(lv) && lv >= 1 && lv <= 3) s.robots[id] = lv;
      }
    }
    s.slots = raw.slots.map((sl) => {
      if (sl == null) return null;
      if (!isObj(sl) || !TRACK_BY_ID[sl.track] || !MODE_BY_ID[sl.mode]) return null;
      return { track: sl.track, mode: sl.mode };
    });
    s.apprentices = {};
    for (const id of APP_IDS) {
      const cur = isObj(raw.apprentices[id]) ? raw.apprentices[id] : {};
      const app = { ...blankApprentice(), ...cur };
      app.stage = isInt(app.stage) ? clamp(app.stage, 0, LESSON_STAGES) : 0;
      app.graduated = !!app.graduated;
      app.bond = isNum(app.bond) ? app.bond : 0;
      app.path = typeof app.path === 'string' ? app.path : null;
      app.stayed = typeof app.stayed === 'boolean' ? app.stayed : null;
      if (app.task) {
        if (!isObj(app.task) || !METHOD_BY_ID[app.task.methodId] || !isNum(app.task.remainingSec) || !isNum(app.task.totalSec)) app.task = null;
        else app.task = { methodId: app.task.methodId, startedPhase: app.task.startedPhase ?? s.phase, totalSec: Math.max(1, app.task.totalSec), remainingSec: clamp(app.task.remainingSec, 0, app.task.totalSec) };
      } else app.task = null;
      s.apprentices[id] = app;
    }
    s.curated = {};
    for (const [vid, ed] of Object.entries(raw.curated)) {
      if (VOLUME_BY_ID.has(vid) && EDITION_BY_ID[ed]) s.curated[vid] = ed;
    }
    s.foundPages = Array.isArray(raw.foundPages) ? raw.foundPages.filter((id) => LOOSE_PAGE_BY_ID[id]) : [];
    s.flags = isObj(raw.flags) ? clone(raw.flags) : {};
    s.seenEvents = Array.isArray(raw.seenEvents) ? raw.seenEvents.filter((id) => EVENT_IDS.has(id)) : [];
    s.pendingEvents = Array.isArray(raw.pendingEvents) ? raw.pendingEvents.filter((id) => EVENT_IDS.has(id) && !s.seenEvents.includes(id)) : [];
    s.activeEvent = (typeof raw.activeEvent === 'string' && EVENT_IDS.has(raw.activeEvent) && !s.seenEvents.includes(raw.activeEvent)) ? raw.activeEvent : null;
    if (s.activeEvent && s.pendingEvents.includes(s.activeEvent)) s.pendingEvents = s.pendingEvents.filter((id) => id !== s.activeEvent);
    if (!s.activeEvent && s.pendingEvents.length) s.activeEvent = s.pendingEvents.shift();
    s.eventHistory = Array.isArray(raw.eventHistory) ? raw.eventHistory.slice(-40) : [];
    s.lastResolution = isObj(raw.lastResolution) ? raw.lastResolution : null;
    s.notes = Array.isArray(raw.notes) ? raw.notes.filter(isObj).slice(-90) : [];
    s.noteSeq = isInt(raw.noteSeq) ? Math.max(raw.noteSeq, s.notes.length) : s.notes.length;
    s.ledger = Array.isArray(raw.ledger) ? raw.ledger.filter(isObj).slice(-24) : [];
    s.energyHike = raw.energyHike === true || raw.phase >= 7;
    s.distress = isInt(raw.distress) ? Math.max(0, raw.distress) : 0;
    s.loan = null;
    if (isObj(raw.loan) && isNum(raw.loan.dueAmount)) {
      s.loan = {
        principal: isNum(raw.loan.principal) ? raw.loan.principal : LOAN_PRINCIPAL,
        amount: isNum(raw.loan.amount) ? raw.loan.amount : LOAN_PRINCIPAL,
        dueAmount: raw.loan.dueAmount,
        duePhase: isInt(raw.loan.duePhase) ? raw.loan.duePhase : s.phase + 1,
        takenPhase: isInt(raw.loan.takenPhase) ? raw.loan.takenPhase : s.phase,
      };
    }
    s.crowdFunds = isInt(raw.crowdFunds) ? clamp(raw.crowdFunds, 0, MAX_CROWDFUNDS) : 0;
    s.commissions = isInt(raw.commissions) ? clamp(raw.commissions, 0, MAX_COMMISSIONS) : 0;
    s.lastCrowdPhase = isInt(raw.lastCrowdPhase) ? raw.lastCrowdPhase : -9;
    s.stats = { ...base.stats, ...(isObj(raw.stats) ? raw.stats : {}) };
    s.ended = raw.ended === true;
    s.endingId = s.ended && ENDING_IDS.includes(raw.endingId) ? raw.endingId : null;
    s.introSeen = raw.introSeen === true;
    // v1.1 新字段：缺省为空，旧档直接兼容；未知 id 丢弃、数值夹取。
    {
      const rl = isObj(raw.shoreLog) ? raw.shoreLog : {};
      const observed = {}, cared = {};
      if (isObj(rl.observed)) {
        for (const [id, stage] of Object.entries(rl.observed)) {
          if (SHORE_BY_ID[id] && isInt(stage) && stage >= 1) observed[id] = Math.min(stage, maxObserveStage(SHORE_BY_ID[id]));
        }
      }
      if (isObj(rl.cared)) for (const id of Object.keys(rl.cared)) if (SHORE_BY_ID[id] && rl.cared[id]) cared[id] = true;
      s.shoreLog = { observed, cared };
    }
    s.tideReports = Array.isArray(raw.tideReports)
      ? raw.tideReports.filter((r) => isObj(r) && typeof r.title === 'string' && Array.isArray(r.lines)).slice(-12)
      : [];
    s.oldEchoes = Array.isArray(raw.oldEchoes) ? raw.oldEchoes.filter((x) => typeof x === 'string').slice(0, 4) : [];
    // v1.2 新字段：旧档回退空；轮休 / 余潮 / 残页与旧书都清洗
    s.robotRest = (isObj(raw.robotRest) && ['yan', 'ye', 'ting'].includes(raw.robotRest.id) && isInt(raw.robotRest.phase) && raw.robotRest.phase >= 1)
      ? { id: raw.robotRest.id, phase: raw.robotRest.phase } : null;
    s.robotLogs = Array.isArray(raw.robotLogs) ? [...new Set(raw.robotLogs.filter((id) => ROBOT_LOG_BY_ID[id]))] : [];
    s.afterglow = isInt(raw.afterglow) ? clamp(raw.afterglow, 0, 3) : 0;
    const rm = isObj(raw.mending) ? raw.mending : {};
    s.mending = {
      scraps: isInt(rm.scraps) ? clamp(rm.scraps, 0, 3) : 0,
      books: isInt(rm.books) ? clamp(rm.books, 0, 2) : 0,
      mendedScraps: isInt(rm.mendedScraps) ? Math.max(0, rm.mendedScraps) : 0,
      mendedBooks: isInt(rm.mendedBooks) ? Math.max(0, rm.mendedBooks) : 0,
    };
    // 旧档没有 mending 字段：给一点初始手尾，等同新季（仅当两个 key 都缺）
    if (!isObj(raw.mending)) s.mending = { scraps: 1, books: 1, mendedScraps: 0, mendedBooks: 0 };
    // v1.3 补页：已有则清洗；旧档缺省时，若仍在十二潮内，按当前潮启一卷；长潮旧档保持 null。
    {
      const pageSeed = pageSeedFromRun(s.startedAt);
      if (raw.pageScroll !== undefined && raw.pageScroll !== null) {
        s.pageScroll = sanitizePageScroll(raw.pageScroll, pageSeed, s.phase);
      } else s.pageScroll = null;
      if (!s.pageScroll) s.pageScroll = s.phase <= SEASON_PHASES ? newPageScroll(pageSeed, s.phase) : null;
    }
    // v1.4 校书有灵：旧档缺省为空校书录；进行中局清洗后非法即丢弃。
    s.collation = sanitizeCollation(raw.collation);
    // v1.5 潮池：已有则清洗；旧档缺省时，若仍在十二潮内按当前潮补池，长潮旧档为 null。
    s.tidePool = (raw.tidePool !== undefined && raw.tidePool !== null) ? sanitizeTidePool(raw.tidePool, s.phase) : null;
    if (!s.tidePool) s.tidePool = s.phase <= SEASON_PHASES ? newTidePool(s.phase) : null;
    return s;
  } catch {
    return null;
  }
}

export { EVENT_BY_ID, APP_BY_ID, VOLUME_BY_ID, optionForState, volumeCount };
