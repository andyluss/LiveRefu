// 赤蕤 · 野潮 —— 潮势引擎：送达、潮议、入夜结算、结局。
// 纯函数；所有数值改动返回明确的变化明细，界面直接拿来解释「为什么会变」。
import {
  createState, cloneState, applyEffects, mergeEffects, normalizeEffects,
  diffSnapshot, hasFlag, clamp, emptyEffects, METRIC_MAP, FACTION_MAP, FLAG_LABELS,
} from './model.js';
import { endingFor } from './ending.js';
import { JOBS, ROUTES } from '../content/jobs.js';
import { COUNCILS } from '../content/councils.js';

export { JOBS, ROUTES, COUNCILS };

export const GRADE_BONUS = {
  S: { fame: 6, client: 2, label: '踏潮无痕', note: '快、稳、还拾了三滴以上的潮露。' },
  A: { fame: 3, client: 1, label: '信不过夜', note: '赶在约定的潮刻前把信送到。' },
  B: { fame: 1, client: 0, label: '赶上了潮尾', note: '比约定慢了些，信还是送到了。' },
  C: { fame: 0, client: -1, label: '迟来的信', note: '潮水已经漫过了桥脚。' },
};

export function getJob(id) {
  return JOBS.find((j) => j.id === id) || null;
}

export function jobsForDay(day) {
  return JOBS.filter((j) => j.day === day);
}

export function getCouncil(day) {
  return COUNCILS.find((c) => c.day === day) || null;
}

export function getRoute(id) {
  return ROUTES[id] || null;
}

export function computeGrade(result, job) {
  const time = Number(result?.time ?? 9999);
  const falls = Number(result?.falls ?? 0);
  const dew = Number(result?.dew ?? 0);
  const par = Number(job?.par ?? 85);
  const limit = Number(job?.limit ?? 240);
  if (time <= par * 0.85 && falls <= 1 && dew >= 3) return 'S';
  if (time <= par) return 'A';
  if (time <= Math.min(limit, par * 1.45)) return 'B';
  return 'C';
}

/**
 * 送达一封信：基础信约效果 + 评级奖励 + 潮露/回声。
 * result = { time, dew, falls, echoIds: string[] }
 */
export function completeDelivery(state, job, result = {}) {
  if (!job) throw new Error('completeDelivery: missing job');
  const before = cloneState(state);
  const time = Math.max(0, Number(result.time) || 0);
  const dew = Math.max(0, Math.min(5, Math.round(Number(result.dew) || 0)));
  const falls = Math.max(0, Math.round(Number(result.falls) || 0));
  const echoIds = Array.isArray(result.echoIds) ? result.echoIds : [];
  const grade = result.grade || computeGrade({ time, dew, falls }, job);
  const gb = GRADE_BONUS[grade] || GRADE_BONUS.C;

  const next = cloneState(state);
  const existingEchoes = new Set(next.echoes || []);
  const newEchoes = echoIds.filter((id) => !existingEchoes.has(id));
  next.echoes = [...new Set([...(next.echoes || []), ...echoIds])];
  next.dew = (next.dew || 0) + dew;

  const dewFame = Math.min(3, Math.floor(dew / 2));
  const echoFame = Math.min(2, newEchoes.length);
  const bonus = emptyEffects();
  bonus.metrics.fame = gb.fame + dewFame + echoFame;
  if (gb.client !== 0) bonus.trust[job.client] = gb.client;

  const full = mergeEffects(job.effects || {}, bonus);
  const applied = applyEffects(next, full);
  const after = applied.state;
  after.chosenJobId = job.id;
  after.lastResult = {
    jobId: job.id, grade, time: Math.round(time), dew, falls,
    echoIds: newEchoes, newEchoes, bonusFame: bonus.metrics.fame, clientBonus: gb.client || 0,
  };
  after.phase = 'council';
  after.history = [
    ...(after.history || []),
    {
      kind: 'delivery', day: state.day, jobId: job.id, title: job.title,
      route: job.route, grade, time: Math.round(time), dew, falls,
      echoIds: newEchoes, changes: diffSnapshot(before, after),
    },
  ];
  return {
    state: after,
    grade,
    changes: applied.changes,
    bonus,
    bonusInfo: gb,
    dew,
    dewFame,
    echoFame,
    newEchoes,
    before,
    diff: diffSnapshot(before, after),
  };
}

/** 弃信：信没送到，潮势照样往前走；风誉与委托方信任受损。 */
export function abandonDelivery(state, job, reason = 'timeout') {
  if (!job) throw new Error('abandonDelivery: missing job');
  const before = cloneState(state);
  const penalty = emptyEffects();
  penalty.metrics = { fame: -4, war: 1 };
  penalty.trust[job.client] = -2;
  const applied = applyEffects(state, penalty);
  const after = applied.state;
  after.chosenJobId = job.id;
  after.lastResult = { jobId: job.id, grade: '—', abandoned: true, reason, time: 0, dew: 0, falls: 0, echoIds: [] };
  after.phase = 'council';
  after.history = [
    ...(after.history || []),
    {
      kind: 'abandon', day: state.day, jobId: job.id, title: job.title, route: job.route,
      grade: '—', abandoned: true, reason, changes: diffSnapshot(before, after),
    },
  ];
  return { state: after, changes: applied.changes, before, diff: diffSnapshot(before, after), penalty };
}

/**
 * 入夜自动结算：一组有阈值、有反馈环的规则。
 * 规则按顺序作用在当前状态上，每条产生的实际变化写入 notes。
 * 最后一条「夜潮本身」的缓慢漂移也计入。
 */
export function nightTick(state) {
  let cur = cloneState(state);
  const notes = [];

  const step = (label, tone, effects) => {
    const applied = applyEffects(cur, effects);
    const changed = applied.changes.filter((c) => c.kind !== 'flag');
    cur = applied.state;
    if (changed.length) notes.push({ label, tone, changes: changed });
  };

  // —— 1. 黑脉夜行：不治，树冠每夜都在薄下去 ——
  step('黑脉没有睡，沿着旧根又走了一寸', 'bad', { canopy: -1 });
  if (cur.metrics.canopy < 36) {
    step('黑脉成了片，老根一夜间空了半截', 'bad', { canopy: -2, food: -1 });
  } else if (cur.metrics.canopy >= 58) {
    step('新叶压住了旧墨，灯果在枝头重新亮起', 'good', { canopy: 1 });
  }

  // —— 2. 赤潮：暖水里的血藻每晚都会再铺一层 ——
  step('血藻在暖水里又铺开一层，沉湾的水色深了一分', 'bad', { tide: -1 });
  if (cur.metrics.tide < 34) {
    step('沉湾的潮贝翻了白，潮麻顺水进了锅', 'bad', { tide: -2, food: -1 });
  } else if (cur.metrics.tide >= 56) {
    step('潮清了，潮贝养得回来，渡巢的锅又满了', 'good', { tide: 1, food: 1 });
  }

  // —— 3. 潮眼：全湾的喝水、煮盐、烧灯都算在井线上 ——
  step('一湾人煮盐、烧灯、活命，潮眼又落了一指', 'neutral', { water: -1 });
  if (cur.metrics.water < 40) {
    step('井线见浅，树先渴了，灯果跟着瘦', 'bad', { water: -1, canopy: -1, food: -1 });
  }

  // —— 4. 旧约的期限：不主动压，裂痕每晚自己往前走 ——
  step('落潮节又近一潮，岸上的人都把刀往前提了提', 'bad', { war: 2 });
  if (cur.metrics.war >= 48) {
    step('裂痕过了线：断脊的鼓与守枝队的哨子，一夜没有停', 'bad', { war: 3, food: -1 });
  }
  if (cur.metrics.war >= 60) {
    step('夜袭与路卡：盐路断了，火把烧到了树脚', 'bad', {
      food: -2, canopy: -1, tide: -1,
      trust: { root: -1, nest: -1, mud: -1 },
    });
  }
  if (cur.metrics.war >= 72) {
    step('火把过了桥：这一夜没有信，只有逃难的人', 'bad', { food: -2, equity: -1, war: 2 });
  }

  // —— 5. 饥与怨 ——
  if (cur.metrics.food < 36) {
    step('锅里见底，分潮议外头先吵了起来', 'bad', { equity: -2, war: 3 });
  }
  if (cur.metrics.equity < 32) {
    step('树根底下的怨气没处去，泥脚开始拦路', 'bad', { war: 2, trust: { mud: -2 } });
  }

  // —— 6. 生机回流（正反馈：把系统拉回好的一侧） ——
  if (cur.metrics.canopy >= 56 && cur.metrics.tide >= 50) {
    step('冠林回了青，夜露在叶尖多停了一指', 'good', { water: 1, food: 1 });
  }
  if (cur.metrics.canopy >= 60) {
    step('新叶连成了片，几处旧根瘤抽出了新芽', 'good', { canopy: 1 });
  }
  // —— 7. 潮平与人和 ——
  if (cur.metrics.war <= 34 && cur.metrics.equity >= 42 && cur.metrics.food >= 44) {
    step('潮平了两日，两边都悄悄把刀收回鞘里', 'good', { war: -1, trust: { root: 1, nest: 1 } });
  }
  if (cur.metrics.equity >= 52 && cur.metrics.food >= 46) {
    step('泥脚与拾穗人肯留下来修桥了', 'good', { trust: { mud: 1, archive: 1 } });
  }

  // —— 8. 每天的烟火：灯果、盐与船料一直在少 ——
  if (cur.metrics.food > 24) {
    step('一湾人的灯果、盐与船料，又用去了一日', 'neutral', { food: -1 });
  }

  if (!notes.length) {
    notes.push({
      label: '夜潮退得平缓。九根湾把今天咽了下去，等明天的潮。',
      tone: 'neutral', changes: [],
    });
  }
  return { state: cur, notes };
}

/**
 * 潮议抉择 → 入夜 → 次日（或落潮结局）。
 * 返回 { state, choice, note, choiceChanges, tickNotes, allChanges, endingId, before }
 */
export function resolveCouncil(state, council, choiceId) {
  if (!council) throw new Error('resolveCouncil: missing council');
  const choice = (council.choices || []).find((c) => c.id === choiceId);
  if (!choice) throw new Error(`resolveCouncil: unknown choice ${choiceId}`);
  const before = cloneState(state);
  const applied = applyEffects(state, choice.effects || {});
  let next = applied.state;
  next.councilLog = [
    ...(next.councilLog || []),
    {
      day: state.day, councilId: council.id, choiceId: choice.id, label: choice.label,
      tone: choice.tone || 'soft', changes: applied.changes,
    },
  ];
  const tick = nightTick(next);
  next = tick.state;

  const dayDone = state.day;
  if (dayDone >= 7) {
    next.phase = 'ending';
    next.endingId = endingFor(next);
  } else {
    next.day = dayDone + 1;
    next.phase = 'dispatch';
    next.chosenJobId = null;
    next.lastResult = null;
  }
  next.history = [
    ...(next.history || []),
    {
      kind: 'council', day: dayDone, councilId: council.id, choiceId: choice.id,
      label: choice.label, result: choice.result,
    },
  ];

  return {
    state: next,
    choice,
    note: tick.notes,
    choiceChanges: applied.changes,
    tickNotes: tick.notes,
    allChanges: diffSnapshot(before, next),
    endingId: next.phase === 'ending' ? next.endingId : null,
    before,
  };
}

/** 初始化一个全新周目。 */
export function startNewGame() {
  const state = createState();
  state.startedAt = Date.now();
  return state;
}

/** 给 UI 的当前摘要（只读）。 */
export function stateSummary(state) {
  return {
    day: state.day,
    phase: state.phase,
    metrics: { ...state.metrics },
    trust: { ...state.trust },
    flags: [...(state.flags || [])],
    dew: state.dew || 0,
    echoes: [...(state.echoes || [])],
    endingId: state.endingId || null,
  };
}

export function describeChange(c) {
  if (!c) return '';
  const sign = c.delta > 0 ? '+' : '−';
  return `${c.label} ${sign}${Math.abs(c.delta)}`;
}

export function validateState(state) {
  const errors = [];
  if (!state || typeof state !== 'object') return ['state is empty'];
  if (!Number.isInteger(state.day) || state.day < 1 || state.day > 7) errors.push('day out of range');
  for (const key of ['canopy', 'tide', 'water', 'food', 'equity', 'war', 'fame']) {
    if (typeof state.metrics?.[key] !== 'number' || state.metrics[key] < 0 || state.metrics[key] > 100) errors.push(`metric ${key} invalid`);
  }
  for (const key of ['root', 'mud', 'nest', 'claw', 'archive']) {
    if (typeof state.trust?.[key] !== 'number' || state.trust[key] < 0 || state.trust[key] > 100) errors.push(`trust ${key} invalid`);
  }
  if (!Array.isArray(state.flags)) errors.push('flags invalid');
  return errors;
}
