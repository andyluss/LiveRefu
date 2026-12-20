// 契约、班前抉择、结算、时局与交班结局。
// 纯逻辑（不依赖 DOM / Three.js）；所有随机性都在玩家手里。
import {
  ITEMS, ITEM_ORDER, WORLD,
  START_CASH, START_STATS, BASE_POWER_QUOTA, POWER_UPGRADE_COST, POWER_UPGRADE_KW,
  MAX_POWER_UPGRADES, WARTIME_THRESHOLD, WARTIME_POWER_PENALTY, WARTIME_OVERHEAD_SURCHARGE,
  GRID, LAYOUT,
} from './constants.js';
import {
  createFactoryState, resetShiftMetrics, validateFactoryState, installedPower,
} from './factory.js';
import { SHIFTS, FLAG_LABELS } from '../content/shifts.js';

export { FLAG_LABELS };

export const STAT_KEYS = Object.freeze(['credit', 'labor', 'machine', 'tension', 'boom']);
export const STAT_META = Object.freeze({
  credit: {
    key: 'credit', name: '信约', en: 'CREDIT', tone: 'gold',
    desc: '总社稽核处是否相信你会把字签完。≥60 时班务费八折；<40 时加收 25%。',
  },
  labor: {
    key: 'labor', name: '班盟', en: 'SHIFT LEAGUE', tone: 'orange',
    desc: '有机劳动者愿不愿意把班表交给你。与机工信任一起决定班效。',
  },
  machine: {
    key: 'machine', name: '机工', en: 'MACHINE GUILD', tone: 'cyan',
    desc: '机工愿不愿意把电池与传感器交给你。与班盟信任一起决定班效。',
  },
  tension: {
    key: 'tension', name: '战云', en: 'WAR CLOUD', tone: 'red',
    desc: '铆轨危机烈度。≥55 进入战时管制（馈电 −4 kW、班务费 +8 焦）；≥62 将进入“战时特供”。',
  },
  boom: {
    key: 'boom', name: '景气', en: 'BUSINESS', tone: 'teal',
    desc: '月面景气指数。影响工单酬金系数与余货牌价。',
  },
});
export const STAT_TONE = Object.freeze({ credit: 'gold', labor: 'orange', machine: 'cyan', tension: 'red', boom: 'teal' });

/** 交单对时局的自动回响。数值与 canon-brief §3.5 对齐。 */
export const DELIVERY_DELTAS = Object.freeze({
  full: Object.freeze({ credit: 3, labor: 2, machine: 1, boom: 2 }),
  partial: Object.freeze({ credit: -2, labor: -1, machine: 0, boom: -1 }),
  poor: Object.freeze({ credit: -5, labor: -4, machine: -2, boom: -3 }),
});
export const DELIVERY_TIER_LABEL = Object.freeze({ full: '足额交单', partial: '短交', poor: '严重短交' });

export const PHASE = Object.freeze({ BRIEF: 'brief', FACTORY: 'factory', REPORT: 'report', ENDING: 'ending' });
export const ENDING_LABELS = Object.freeze({
  broke: '熄炉', revoked: '拆机清场', longshift: '长班不熄', wartime: '战时特供',
  coop: '三签工坊', machineguild: '无眠班', model: '蓝星模范', dusk: '带霜的余温',
});

export function clampStat(n) {
  return Math.max(0, Math.min(100, Math.round(Number.isFinite(n) ? n : 0)));
}

export function snap(state) {
  return {
    cash: state.cash,
    credit: state.credit, labor: state.labor, machine: state.machine,
    tension: state.tension, boom: state.boom,
  };
}

export function diffSnap(before, after, keys = ['cash', ...STAT_KEYS]) {
  const out = {};
  for (const k of keys) out[k] = (after[k] ?? 0) - (before[k] ?? 0);
  return out;
}

export function applyEffects(state, effects = {}) {
  for (const k of STAT_KEYS) {
    if (Number.isFinite(effects[k])) state[k] = clampStat(state[k] + effects[k]);
  }
  if (Number.isFinite(effects.cash)) state.cash += Math.round(effects.cash);
  return state;
}

/** 用初始数值创建一个新的十班长班。 */
export function startCampaign() {
  const state = {
    version: 1,
    phase: PHASE.BRIEF,
    shiftIndex: 0,
    choiceId: null,
    cash: START_CASH,
    credit: START_STATS.credit,
    labor: START_STATS.labor,
    machine: START_STATS.machine,
    tension: START_STATS.tension,
    boom: START_STATS.boom,
    powerExtra: 0,
    flags: {},
    history: [],
    fulfilledShifts: 0,
    totalRatio: 0,
    totalEarned: 0,
    totalSpent: 0,
    totalRewardsBase: 0,
    shiftStart: null,
    shiftChoiceDelta: null,
    shiftUpgradeSpend: 0,
    shiftStarted: false,
    report: null,
    endingId: null,
    factory: createFactoryState(LAYOUT),
  };
  state.shiftStart = snap(state);
  resetShiftMetrics(state.factory);
  return state;
}

export function getShift(state) {
  return SHIFTS[state.shiftIndex] || SHIFTS[SHIFTS.length - 1];
}

export function getShiftDuration(state) {
  return getShift(state).duration;
}

export function getChoice(state, choiceId = state.choiceId) {
  const shift = getShift(state);
  return shift.choices.find((c) => c.id === choiceId) || null;
}

export function selectChoice(state, choiceId) {
  if (state.phase !== PHASE.BRIEF) return { ok: false, reason: '现在不能改班前抉择' };
  const ch = getChoice(state, choiceId);
  if (!ch) return { ok: false, reason: '没有这个选项' };
  state.choiceId = choiceId;
  return { ok: true, choice: ch };
}

/**
 * 当前班次的推算修正值。班前简报阶段会按“已选抉择”预演战云与班效，
 * 进厂后则使用已经生效的实际状态，所以前后数字是接得上的。
 */
export function getShiftModifiers(state) {
  const shift = getShift(state);
  const choice = getChoice(state);
  const briefProjection = state.phase === PHASE.BRIEF && !!choice;
  const tensionForRules = briefProjection
    ? clampStat(state.tension + (choice.effects?.tension || 0))
    : state.tension;
  const wartime = tensionForRules >= WARTIME_THRESHOLD;
  const powerQuota = Math.max(0,
    BASE_POWER_QUOTA + state.powerExtra * POWER_UPGRADE_KW + (shift.powerDelta || 0)
    + (choice?.mods?.power || 0) - (wartime ? WARTIME_POWER_PENALTY : 0));
  const moraleSpeed = 0.92 + 0.0008 * (state.labor + state.machine);
  const speedMul = Math.max(0.45, Math.min(1.5,
    moraleSpeed * (choice?.mods?.speed ?? 1) * (shift.speedMul ?? 1)));
  const payFactor = 0.82 + state.boom / 250;
  const payMul = choice?.mods?.payMul ?? 1;
  const rewardBase = shift.reward;
  const rewardEffective = Math.round(rewardBase * payFactor * payMul);
  const spotFactor = 0.75 + state.boom / 200;
  const spotPrices = {};
  for (const id of ITEM_ORDER) spotPrices[id] = Math.round(ITEMS[id].price * spotFactor);
  const overheadBase = shift.overhead + (wartime ? WARTIME_OVERHEAD_SURCHARGE : 0);
  const creditFactor = state.credit >= 60 ? 0.8 : state.credit < 40 ? 1.25 : 1;
  const overhead = Math.round(overheadBase * creditFactor);
  const maxUpgrades = MAX_POWER_UPGRADES;
  const canUpgrade = state.powerExtra < maxUpgrades;
  const upgradeCost = POWER_UPGRADE_COST;
  return {
    shiftId: shift.id, duration: shift.duration,
    tensionForRules, wartime,
    powerQuota, powerExtra: state.powerExtra, upgradeCost, canUpgrade, maxUpgrades,
    moraleSpeed, speedMul, payFactor, payMul, rewardBase, rewardEffective,
    spotFactor, spotPrices, overheadBase, creditFactor, overhead,
  };
}

/** 买一次永久馈电增容（+6 kW / 28 焦），班前或车间里都可。 */
export function buyPowerUpgrade(state) {
  if (![PHASE.BRIEF, PHASE.FACTORY].includes(state.phase)) return { ok: false, reason: '现在不能增容' };
  if (state.powerExtra >= MAX_POWER_UPGRADES) return { ok: false, reason: `最多增容 ${MAX_POWER_UPGRADES} 次` };
  if (state.cash < POWER_UPGRADE_COST) return { ok: false, reason: '焦钞不够，增容要 28 焦' };
  state.cash -= POWER_UPGRADE_COST;
  state.powerExtra += 1;
  state.shiftUpgradeSpend = (state.shiftUpgradeSpend || 0) + POWER_UPGRADE_COST;
  return { ok: true, cost: POWER_UPGRADE_COST, kw: POWER_UPGRADE_KW, powerExtra: state.powerExtra };
}

/** 在班前简报里选定抉择后，落笔进厂。抉择效果此刻生效。 */
export function beginFactory(state) {
  if (state.phase !== PHASE.BRIEF) return { ok: false, reason: '当前不在班前简报' };
  const shift = getShift(state);
  const choice = getChoice(state);
  if (!choice) return { ok: false, reason: '先在“班前抉择”里选一种做法' };

  const before = snap(state);
  applyEffects(state, choice.effects || {});
  state.shiftChoiceDelta = diffSnap(before, snap(state), STAT_KEYS);
  if (choice.flag) state.flags[choice.flag] = true;
  if (choice.mods?.flag) state.flags[choice.mods.flag] = true;
  if (choice.tags) for (const t of choice.tags) state.flags[t] = true;

  state.phase = PHASE.FACTORY;
  state.shiftStarted = false;
  state.endingId = null;
  // 班前阶段也许买过增容；车间计时与出货量从零开始。
  resetShiftMetrics(state.factory);
  return { ok: true, shift, choice };
}

/** 把班钟拨到“开工”。只允许一次；之后由主循环推进。 */
export function markShiftStarted(state) {
  if (state.phase !== PHASE.FACTORY) return false;
  if (state.shiftStarted) return false;
  state.shiftStarted = true;
  return true;
}

export function remainingSeconds(state) {
  return Math.max(0, getShiftDuration(state) - state.factory.elapsed);
}

/** 交班结算：纯函数式地更新 state，并返回一份可读的回执。 */
export function finishShift(state) {
  if (state.phase !== PHASE.FACTORY) return { ok: false, reason: '当前不在车间' };
  const shift = getShift(state);
  const mods = getShiftModifiers(state);
  const factory = state.factory;
  const delivered = { ...factory.delivered };
  const entries = [];
  let requiredUnits = 0;
  let matchedUnits = 0;
  let extraIncome = 0;
  let extraUnits = 0;

  for (const line of shift.order) {
    const got = delivered[line.item] || 0;
    const kept = Math.min(got, line.qty);
    const extra = Math.max(0, got - line.qty);
    const extraValue = extra * (mods.spotPrices[line.item] || 0);
    requiredUnits += line.qty;
    matchedUnits += kept;
    extraIncome += extraValue;
    extraUnits += extra;
    entries.push({ item: line.item, need: line.qty, got, kept, short: Math.max(0, line.qty - got), extra, extraValue });
  }

  const ratio = requiredUnits > 0 ? matchedUnits / requiredUnits : 1;
  const fulfilled = matchedUnits >= requiredUnits;
  const tier = fulfilled ? 'full' : ratio >= 0.5 ? 'partial' : 'poor';
  const rewardEffective = mods.rewardEffective;
  let earned;
  let penalty;
  if (fulfilled) {
    earned = rewardEffective;
    penalty = 0;
  } else {
    earned = Math.round(rewardEffective * ratio * 0.8);
    penalty = Math.round(rewardEffective * (1 - ratio) * 0.15);
  }
  const overhead = mods.overhead;
  const net = earned - penalty + extraIncome - overhead;

  const beforeDelivery = snap(state);
  state.cash += net;
  // 交单回响
  applyEffects(state, DELIVERY_DELTAS[tier]);
  const afterDelivery = snap(state);
  const deliveryDelta = diffSnap(beforeDelivery, afterDelivery, STAT_KEYS);
  // 剧情时局自动变化
  const beforeWorld = snap(state);
  applyEffects(state, shift.worldDelta || {});
  const afterWorld = snap(state);
  const worldDelta = diffSnap(beforeWorld, afterWorld, STAT_KEYS);

  if (fulfilled) state.fulfilledShifts += 1;
  state.totalRatio += ratio;
  state.totalEarned += earned + extraIncome;
  state.totalSpent += overhead;
  state.totalRewardsBase += shift.reward;

  const before = state.shiftStart || snap(state);
  const end = snap(state);
  const totalDelta = diffSnap(before, end, STAT_KEYS);
  const choiceDelta = state.shiftChoiceDelta || {};
  const choice = getChoice(state);

  const report = {
    ok: true,
    shiftId: shift.id, shiftNo: shift.no, shiftName: shift.name,
    client: shift.client, orderTitle: shift.orderTitle,
    elapsed: factory.elapsed, duration: shift.duration,
    entries, requiredUnits, matchedUnits, extraUnits,
    ratio, fulfilled, tier, tierLabel: DELIVERY_TIER_LABEL[tier],
    rewardBase: shift.reward, rewardEffective,
    earned, penalty, extraIncome, overhead, net,
    fulfilledShifts: state.fulfilledShifts,
    cashFlow: {
      startCash: before.cash,
      choiceCash: choice?.effects?.cash || 0,
      upgradeSpend: state.shiftUpgradeSpend || 0,
      net,
      endCash: end.cash,
    },
    macro: {
      before: { credit: before.credit, labor: before.labor, machine: before.machine, tension: before.tension, boom: before.boom },
      choice: choiceDelta,
      delivery: deliveryDelta,
      world: worldDelta,
      after: { credit: end.credit, labor: end.labor, machine: end.machine, tension: end.tension, boom: end.boom },
      total: totalDelta,
    },
    choice: choice ? { id: choice.id, label: choice.label, outcome: choice.outcome, effects: choice.effects, mods: choice.mods, flag: choice.flag || null } : null,
    worldDelta: shift.worldDelta || {},
    afterword: shift.aftermath,
    aftermath: shift.aftermath,
    bankrupt: state.cash < 0,
    flags: { ...state.flags },
    macroNow: { credit: state.credit, labor: state.labor, machine: state.machine, tension: state.tension, boom: state.boom },
    notice: buildReportNotice(tier, fulfilled, state, shift),
  };

  state.history.push({
    shiftIndex: state.shiftIndex, shiftNo: shift.no, shiftName: shift.name,
    choiceId: choice?.id || null,
    delivered, ratio, fulfilled, tier,
    rewardEffective, earned, penalty, extraIncome, overhead, net,
    cashAfter: state.cash,
    flagsAdded: choice?.flag ? [choice.flag] : [],
  });

  state.report = report;
  state.phase = PHASE.REPORT;
  state.shiftStarted = false;

  if (state.cash < 0) {
    state.endingId = 'broke';
    report.bankrupt = true;
  }
  return report;
}

function buildReportNotice(tier, fulfilled, state, shift) {
  if (fulfilled && state.cash < 0) return '货交齐了，账却没平。清算所的红色欠费单比回执先到。';
  if (fulfilled) {
    if (shift.no === 10) return '最后一班足额交单。原子钟敲了十二下，十班长契走到最后一格。';
    return '足额交单。码头收货员在回执上用力盖了一个“讫”字。';
  }
  if (tier === 'partial') return '短交：酬金按八成折算，并按缺口扣了一笔短交违约金。';
  return '严重短交：总社的调度电话比回执先到。班务长的名字被记在了观察栏里。';
}

/** 结算后离开回执：进入下一班简报，或进入结局。返回 { ending: boolean, endingId? } */
export function proceedFromReport(state) {
  if (state.phase !== PHASE.REPORT) return { ok: false, reason: '当前不在回执页' };
  if (state.cash < 0) {
    state.endingId = 'broke';
    state.phase = PHASE.ENDING;
    return { ok: true, ending: true, endingId: 'broke' };
  }
  if (state.shiftIndex >= SHIFTS.length - 1) {
    const id = endingForState(state);
    state.endingId = id;
    state.phase = PHASE.ENDING;
    return { ok: true, ending: true, endingId: id };
  }
  state.shiftIndex += 1;
  state.phase = PHASE.BRIEF;
  state.choiceId = null;
  state.report = null;
  state.endingId = null;
  state.shiftStarted = false;
  state.shiftUpgradeSpend = 0;
  state.shiftChoiceDelta = null;
  state.shiftStart = snap(state);
  resetShiftMetrics(state.factory);
  return { ok: true, ending: false };
}

/** 中途现金为负（例如增容后交班）也允许在回执处直接确认熄炉。 */
export function forcedEnding(state) {
  if (state.cash < 0) return 'broke';
  if (state.phase === PHASE.REPORT && state.shiftIndex >= SHIFTS.length - 1) return endingForState(state);
  return null;
}

/**
 * 结局判定（优先级严格按 canon-brief §3.5）：
 * broke > revoked > longshift > wartime > coop > machineguild > model > dusk
 */
export function endingForState(state) {
  if (state.cash < 0) return 'broke';
  if (state.fulfilledShifts <= 3 || state.credit <= 0) return 'revoked';
  if (
    state.fulfilledShifts >= 8 && state.cash >= 240 && state.credit >= 55
    && state.labor >= 55 && state.machine >= 55 && state.tension <= 42
    && state.boom >= 46 && state.flags?.three_sign
  ) return 'longshift';
  if (state.tension >= 62) return 'wartime';
  if (state.labor >= 62 && state.machine >= 54) return 'coop';
  if (state.machine >= 66 && state.credit < 60) return 'machineguild';
  if (state.credit >= 62) return 'model';
  return 'dusk';
}

/** 班前简报里的“时局简报”，根据阈值生成。 */
export function stateBulletins(state) {
  const out = [];
  if (state.tension >= WARTIME_THRESHOLD) out.push({ tag: '战时', tone: 'red', text: '战时管制生效：本班馈电 −4 kW、班务费 +8 焦。' });
  if (state.credit >= 60) out.push({ tag: '信约', tone: 'gold', text: '稽核处把三号车间列为“优质班务”：班务费八折。' });
  if (state.credit < 40) out.push({ tag: '信约', tone: 'red', text: '总社将三号车间列入观察名单：班务费上浮 25%。' });
  if (state.labor >= 62) out.push({ tag: '班盟', tone: 'orange', text: '班盟把三号车间写进“自己人的炉子”名单，班效更稳。' });
  if (state.labor < 40) out.push({ tag: '班盟', tone: 'red', text: '班盟会馆门口贴了手写条：“三号车间，慎入。”' });
  if (state.machine >= 62) out.push({ tag: '机工', tone: 'cyan', text: '机工自治会通知：三号车间的充电位可以排进新班次。' });
  if (state.machine < 40) out.push({ tag: '机工', tone: 'red', text: '机工自治会警告：三号车间存在“未登记过载”。' });
  if (state.boom < 40) out.push({ tag: '经济', tone: 'teal', text: '景气跌破 40：余货牌价与工单酬金双双走低。' });
  if (state.boom >= 66) out.push({ tag: '经济', tone: 'teal', text: '景气走强：清算所上调本班酬金系数。' });
  if (state.tension >= 62) out.push({ tag: '战云', tone: 'red', text: '战云压到 62 以上：照此收班，结局将落入“战时特供”。' });
  if (state.fulfilledShifts >= 8) out.push({ tag: '长班', tone: 'gold', text: `已足额交单 ${state.fulfilledShifts} 班：长班不熄的门槛越来越近。` });
  return out;
}

/** 抉择效果 / 本班修正的中文标签，用于班前卡片和回执。 */
export function effectChips(choice) {
  const chips = [];
  if (!choice) return chips;
  for (const k of ['cash', ...STAT_KEYS]) {
    const v = choice.effects?.[k];
    if (Number.isFinite(v) && v !== 0) {
      const label = k === 'cash' ? '焦钞' : STAT_META[k].name;
      chips.push({ key: k, tone: k === 'cash' ? 'gold' : STAT_TONE[k], text: `${v > 0 ? '+' : '−'}${Math.abs(v)} ${label}`, value: v });
    }
  }
  if (choice.flag) chips.push({ key: 'flag', tone: 'gold', text: FLAG_LABELS[choice.flag] || choice.flag });
  const mods = choice.mods || {};
  if (mods.speed && mods.speed !== 1) {
    const pct = Math.round((mods.speed - 1) * 100);
    chips.push({ key: 'speed', tone: 'cyan', text: `班效 ${pct > 0 ? '+' : '−'}${Math.abs(pct)}%` });
  }
  if (mods.power) chips.push({ key: 'power', tone: 'teal', text: `本班馈电 ${mods.power > 0 ? '+' : '−'}${Math.abs(mods.power)} kW` });
  if (mods.payMul && mods.payMul !== 1) chips.push({ key: 'payMul', tone: 'gold', text: `本班酬金 ${mods.payMul > 1 ? '+' : '−'}${Math.abs(Math.round((mods.payMul - 1) * 100))}%` });
  return chips;
}

export function worldDeltaChips(delta) {
  const chips = [];
  for (const k of STAT_KEYS) {
    const v = delta?.[k];
    if (Number.isFinite(v) && v !== 0) {
      chips.push({ key: k, tone: STAT_TONE[k], text: `${v > 0 ? '+' : '−'}${Math.abs(v)} ${STAT_META[k].name}`, value: v });
    }
  }
  return chips;
}

/** 简单但严格的存档校验。 */
export function validateCampaignState(state) {
  const errs = [];
  if (!state || typeof state !== 'object') return ['state 不是对象'];
  if (state.version !== 1) errs.push('state.version 应为 1');
  if (!Object.values(PHASE).includes(state.phase)) errs.push('phase 非法');
  if (!Number.isInteger(state.shiftIndex) || state.shiftIndex < 0 || state.shiftIndex >= SHIFTS.length) errs.push('shiftIndex 非法');
  for (const k of ['cash', ...STAT_KEYS]) if (!Number.isFinite(state[k])) errs.push(`${k} 非法`);
  if (state.credit < 0 || state.credit > 100 || state.labor < 0 || state.labor > 100 || state.machine < 0 || state.machine > 100 || state.tension < 0 || state.tension > 100 || state.boom < 0 || state.boom > 100) errs.push('时局数值越界');
  if (!Number.isInteger(state.powerExtra) || state.powerExtra < 0 || state.powerExtra > MAX_POWER_UPGRADES) errs.push('powerExtra 非法');
  if (!state.flags || typeof state.flags !== 'object') errs.push('flags 非法');
  if (!Array.isArray(state.history)) errs.push('history 非法');
  if (!Number.isInteger(state.fulfilledShifts) || state.fulfilledShifts < 0) errs.push('fulfilledShifts 非法');
  errs.push(...validateFactoryState(state.factory).map((e) => `factory: ${e}`));
  if (state.phase === PHASE.FACTORY && !state.choiceId) errs.push('factory 阶段缺 choiceId');
  if (state.phase === PHASE.BRIEF && state.choiceId) {
    if (!getChoice(state)) errs.push('choiceId 不在当前班选项里');
  }
  if (state.shiftStart && !Number.isFinite(state.shiftStart.cash)) errs.push('shiftStart 非法');
  return errs;
}

/** 档案里显示的一行“十班摘要”。 */
export function historyLine(entry) {
  return `第 ${entry.shiftNo} 班 · ${entry.shiftName} · ${entry.tier === 'full' ? '足额' : entry.tier === 'partial' ? '短交' : '严重短交'} · ${entry.ratio >= 1 ? '100' : Math.round(entry.ratio * 100)}%`;
}

export const WORLD_META = WORLD;
export const GRID_META = GRID;
export { installedPower };
