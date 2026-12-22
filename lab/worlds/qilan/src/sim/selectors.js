// 《栖澜 · 万卷潮》只读选择器：把状态算成可读的产出、账本、提示与馆务清单。
// 这里不修改 state，不读时间，不碰 DOM。引擎与界面共用同一套算式。

import {
  TRACKS, TRACK_BY_ID, MODES, MODE_BY_ID, ACCESS_BY_ID, BUDGET_BY_ID,
  ROBOT_BY_ID, ROBOT_LEVEL_COST, ROBOTS, EDITION_BY_ID,
  PHASE_SECONDS, SEASON_PHASES, MAX_VOLUMES, METHODS, METHOD_BY_ID,
  LOAN_DUE, phaseInfo,
} from '../content/world.js';

export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const round1 = (v) => Math.round(v * 10) / 10;
export const round2 = (v) => Math.round(v * 100) / 100;
export const fmt1 = (v) => (Math.abs(v) < 0.005 ? '0' : (Math.round(v * 10) / 10).toFixed(1)).replace(/\.0$/, '');
export const fmtDelta = (v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${fmt1(Math.abs(v))}`;

export function volumeIds(state) {
  return Object.keys(state.curated || {});
}
export function volumeCount(state) {
  return volumeIds(state).length;
}
export function trackVolumeCount(state, trackId) {
  return volumeIds(state).filter((id) => id.startsWith(`${trackId}-`)).length;
}
export function trackVolumeBonus(state, trackId) {
  return 1 + 0.12 * trackVolumeCount(state, trackId);
}
export function graduatedCount(state) {
  return Object.values(state.apprentices || {}).filter((a) => a.graduated).length;
}
export function stayedCount(state) {
  return Object.values(state.apprentices || {}).filter((a) => a.graduated && a.stayed).length;
}
export function readyForFinale(state) {
  return state.phase > SEASON_PHASES;
}
export function isRobotActive(state) {
  return state.robotPolicy !== 'sealed';
}
export function robotFactor(state) {
  return isRobotActive(state) && state.robotPolicy === 'copilot' ? 1.25 : 1;
}
export function robotLevel(state, id) {
  return state.robots?.[id] ?? 1;
}
/** v1.2 机器年轮：这一潮是否轮休（同一 id 且同一 phase 才生效；下一潮回岗）。 */
export function isRobotResting(state, id) {
  return !!state?.robotRest && state.robotRest.id === id && state.robotRest.phase === state.phase;
}

export function slotPreview(state, slot) {
  if (!slot) return null;
  const track = TRACK_BY_ID[slot.track];
  const mode = MODE_BY_ID[slot.mode];
  if (!track || !mode) return null;
  const info = phaseInfo(state.phase, state.phaseT);
  const volMul = trackVolumeBonus(state, track.id);
  const mf = 0.8 + clamp(state.morale, 0, 100) * 0.004;
  const active = isRobotActive(state);
  const coPilot = state.robotPolicy === 'copilot';
  const yanMul = active && !isRobotResting(state, 'yan') ? 1 + 0.07 * robotLevel(state, 'yan') * (coPilot ? 1.25 : 1) : 1;
  let pages = 5.5 * mode.pagesMul * volMul * mf;
  if (info.tide === 'up') pages *= 1.2;
  pages *= yanMul;
  let insight = ((mode.insight || 0) + (track.bonus.insight || 0)) * volMul;
  if (info.tide === 'low') insight *= 1.25;
  const readers = ((mode.readers || 0) + (track.bonus.readers || 0)) * volMul;
  const trust = ((mode.trust || 0) + (track.bonus.trust || 0)) * volMul;
  const morale = ((mode.morale || 0) + (track.bonus.morale || 0)) * volMul;
  const boundary = (track.bonus.boundary || 0) * volMul;
  const cash = (track.bonus.cash || 0) * volMul;
  return {
    track, mode, volMul, mf, yanMul,
    pages, insight, readers, trust, morale, boundary, cash,
    trackVolumes: trackVolumeCount(state, track.id),
  };
}

/**
 * 一潮内的连续产出速率（全为「每潮」），以及本潮结算的现金账。
 * 结算顺序：收入/支出净额 → 到期借款 → 负现金记 distress。
 */
export function computeEffects(state) {
  const info = phaseInfo(state.phase, state.phaseT);
  const active = isRobotActive(state);
  const coPilot = state.robotPolicy === 'copilot';
  const factor = active ? (coPilot ? 1.25 : 1) : 0;
  const yanRested = isRobotResting(state, 'yan');
  const yeRested = isRobotResting(state, 'ye');
  const tingRested = isRobotResting(state, 'ting');

  let pages = 0, insight = 0, readers = 0, trust = 0, boundary = 0, morale = 0, craft = 0;
  const slots = (state.slots || []).map((slot) => slotPreview(state, slot));
  for (const sp of slots) {
    if (!sp) continue;
    pages += sp.pages; insight += sp.insight; readers += sp.readers;
    trust += sp.trust; boundary += sp.boundary; morale += sp.morale; craft += sp.cash;
  }

  // 机器：听贝给阅众；砚龟的活页已在槽位里乘过；页蛾影响修缮费。
  if (active && !tingRested) readers += 0.4 * robotLevel(state, 'ting') * (coPilot ? 1.25 : 1);

  // 共阅方案
  const access = ACCESS_BY_ID[state.accessPolicy] || ACCESS_BY_ID.gift;
  if (state.accessPolicy === 'free') { readers += 1.1; trust += 0.35; morale += 0.1; }
  else if (state.accessPolicy === 'gift') { readers += 0.15; trust += 0.05; }
  else if (state.accessPolicy === 'card') { readers -= 0.5; trust -= 0.45; morale -= 0.1; }

  // 用度
  if (state.budgetMode === 'lean') { trust -= 0.15; morale -= 0.8; }
  else if (state.budgetMode === 'ample') { trust += 0.15; morale += 0.7; }

  // 机器人政策
  if (state.robotPolicy === 'copilot') boundary -= 1.8;
  else if (state.robotPolicy === 'sealed') { boundary += 0.9; morale -= 0.4; }
  else boundary += 0.5;

  // 旗标带来的持续漂移
  const f = state.flags || {};
  if (f.dealFull) { boundary -= 0.8; trust -= 0.2; readers += 0.4; }
  if (f.robotLoose) boundary -= 0.4;
  if (f.robotCharter) boundary += 0.2;

  // 阅众的「口碑」自然成长
  const vols = volumeCount(state);
  readers += (state.trust - 50) * 0.015 + vols * 0.07;
  if (state.boundary < 45) readers -= 0.35;

  // 潮气会磨掉一点热度：公信、边界、馆心都会缓慢向一个平常水位回落。
  // 事件与选择把水位推高，但不会一劳永逸；长期不管，它们自己也会退。
  trust += (53 - state.trust) * 0.045;
  boundary += (60 - state.boundary) * 0.04;
  morale += (54 - state.morale) * 0.05;

  // 现金结算
  let accessIncome = 0;
  if (state.accessPolicy === 'gift') accessIncome = Math.round(state.readers * 0.38);
  else if (state.accessPolicy === 'card') accessIncome = Math.round(state.readers * 0.76);
  const deal = (f.dealSearch ? 2 : 0) + (f.dealFull ? 5 : 0);
  const craftRounded = Math.round(craft);
  const income = state.grant + accessIncome + craftRounded + deal;

  const yeReduction = active && !yeRested ? 3 * robotLevel(state, 'ye') * (coPilot ? 1.25 : 1) : 0;
  const repair = Math.max(1, Math.round(10 - yeReduction));
  const budget = state.budgetMode === 'lean' ? -9 : state.budgetMode === 'ample' ? 12 : 0;
  const energy = state.energyHike ? 8 : 0;
  const base = 16, staff = 30;
  const expenses = base + staff + repair + budget + energy;
  const net = income - expenses;

  const lines = [
    { key: 'grant', label: '文脉信托定补', amount: state.grant, kind: 'income' },
    { key: 'access', label: `共阅收入（${access.name}）`, amount: accessIncome, kind: 'income', detail: state.accessPolicy === 'free' ? '免费开放，不收卷贝' : state.accessPolicy === 'gift' ? `阅众 ${Math.round(state.readers)} × 0.38` : `阅众 ${Math.round(state.readers)} × 0.76` },
    { key: 'craft', label: '工造录 · 代工委托', amount: craftRounded, kind: 'income', detail: craftRounded ? `三股卷流里的工造录所得` : '未开「工造录」卷流' },
    { key: 'deal', label: '瞬答合作金', amount: deal, kind: 'income', detail: f.dealFull ? '万卷云 · 每潮 5 贝' : f.dealSearch ? '检索窗 · 每潮 2 贝' : '无' },
    { key: 'base', label: '灯油、净水与纸墨', amount: -base, kind: 'expense' },
    { key: 'staff', label: '馆员与帮工津贴', amount: -staff, kind: 'expense' },
    { key: 'repair', label: '修缮提存', amount: -repair, kind: 'expense', detail: yeReduction ? `页蛾在值，已减 ${Math.round(yeReduction)} 贝` : '页蛾未在值' },
    { key: 'budget', label: `用度 · ${BUDGET_BY_ID[state.budgetMode]?.name || '如常'}`, amount: -budget, kind: 'expense', detail: budget < 0 ? '俭省：少花 9 贝，也少一点暖' : budget > 0 ? '宽裕：多花 12 贝，多一勺灯油' : '如常' },
    { key: 'energy', label: '灯油调价', amount: -energy, kind: 'expense', detail: energy ? '第 7 潮起，灯油每潮多 8 贝' : '尚未调价' },
  ];

  return {
    phaseInfo: info,
    rates: { pages, insight, readers, trust, boundary, morale },
    slots,
    robot: { active, policy: state.robotPolicy, factor, resting: { yan: yanRested, ye: yeRested, ting: tingRested }, yanFactor: active && !yanRested ? 1 + 0.07 * robotLevel(state, 'yan') * (coPilot ? 1.25 : 1) : 1, yeReduction, tingBonus: active && !tingRested ? 0.4 * robotLevel(state, 'ting') * (coPilot ? 1.25 : 1) : 0 },
    cash: {
      grant: state.grant, access: accessIncome, craft: craftRounded, deal,
      income, base, staff, repair, budget, energy, expenses, net,
      incomeTotal: income, expenseTotal: expenses,
      lines,
      projectedCash: state.cash + net,
      loan: state.loan ? { ...state.loan, dueIn: Math.max(0, state.loan.duePhase - state.phase) } : null,
    },
  };
}

// 文案里常用的「这一潮大概会怎样」提示。
export function rateSummary(state) {
  const fx = computeEffects(state);
  return {
    pages: fmtDelta(fx.rates.pages),
    insight: fmtDelta(fx.rates.insight),
    readers: fmtDelta(fx.rates.readers),
    trust: fmtDelta(fx.rates.trust),
    boundary: fmtDelta(fx.rates.boundary),
    morale: fmtDelta(fx.rates.morale),
    cashNet: fmtDelta(fx.cash.net),
  };
}

export function stateWarnings(state) {
  const fx = computeEffects(state);
  const out = [];
  if (state.cash < 0) out.push({ id: 'cash-negative', tone: 'danger', text: `卷贝已透支 ${Math.round(-state.cash)} 贝。若在望潮夜仍未补上，灯就快熄了。` });
  else if (fx.cash.projectedCash < 0) out.push({ id: 'cash-projected', tone: 'warn', text: `按现在的收支，这一潮结算后账上会变成 ${Math.round(fx.cash.projectedCash)} 贝。去青芷账房想想办法。` });
  if (state.distress > 0) out.push({ id: 'distress', tone: 'danger', text: `本季已有 ${state.distress} 次入不敷出；累计 3 次或透支超过 100 贝，望潮夜会落进「灯熄了，书还在」。` });
  if (state.loan) {
    const dueIn = Math.max(0, state.loan.duePhase - state.phase);
    out.push({ id: 'loan', tone: dueIn <= 1 ? 'danger' : 'warn', text: `文脉银行借款 ${state.loan.dueAmount} 贝将于 ${dueIn <= 0 ? '本潮' : `第 ${state.loan.duePhase} 潮`} 结算时自动扣还。` });
  }
  if (state.boundary < 52) out.push({ id: 'boundary-low', tone: state.boundary < 45 ? 'danger' : 'warn', text: '人机边界正在变薄：来问机器的人变多了，自己发问的人变少了。' });
  if (state.boundary < 45) out.push({ id: 'boundary-very-low', tone: 'danger', text: '边界低于 45 时，望潮夜会落进「答案很满，问题很轻」。' });
  if (state.morale < 38) out.push({ id: 'morale-low', tone: state.morale < 28 ? 'danger' : 'warn', text: '馆心有些凉了：灯还亮着，但留下来添灯油的人少了。' });
  if (state.trust < 48) out.push({ id: 'trust-low', tone: 'warn', text: '公信偏低：岛上的人开始怀疑这盏灯是不是只为少数人亮。' });
  if (state.energyHike) out.push({ id: 'energy', tone: 'info', text: '灯油已调价：第 7 潮起，每潮多支出 8 贝。' });
  return out;
}

// 「案头」的手边事：四件轻引导，不做强制任务。
export function guideTasks(state) {
  const vols = volumeCount(state);
  return [
    { id: 'slots', label: '在潮心馆定下三股卷流', detail: '三股潮眼各选一个卷种与读法，活页与烛思会顺着潮水长出来。', done: (state.slots || []).filter(Boolean).length === 3 },
    { id: 'lesson', label: '给一位学徒安排第一程课业', detail: '去育才院，挑一位学徒，选一种教法。她们会花一潮或两潮读完。', done: (state.stats?.lessonsStarted || 0) >= 1 },
    { id: 'volume', label: '校勘入藏第一卷', detail: '去织卷坊，用活页把一卷散页缝进馆藏。', done: vols >= 1 },
    { id: 'loose', label: '在岛上拾起一张游页', detail: '风会把纸页落在树下、水边和石阶缝里。走近发光的游页，按 E 拾起。', done: (state.foundPages || []).length >= 1 },
  ];
}

export function endingSignals(state) {
  const vols = volumeCount(state);
  const grads = graduatedCount(state);
  const fx = computeEffects(state);
  return {
    volumes: vols, graduates: grads,
    trust: Math.round(state.trust), boundary: Math.round(state.boundary), morale: Math.round(state.morale), insight: Math.round(state.insight), readers: Math.round(state.readers), cash: Math.round(state.cash),
    projectedCash: Math.round(fx.cash.projectedCash),
    distress: state.distress,
    ready: readyForFinale(state),
    phasesLeft: Math.max(0, SEASON_PHASES - state.phase + 1),
    remainingSec: Math.max(0, (SEASON_PHASES - state.phase) * PHASE_SECONDS + (1 - state.phaseT) * PHASE_SECONDS),
  };
}

export function apprenticeStatus(state, id) {
  const app = state.apprentices?.[id];
  if (!app) return null;
  const taskRemain = app.task ? Math.max(0, app.task.remainingSec) : 0;
  return {
    ...app,
    stageLabel: app.graduated ? '已出师' : app.stage >= 3 ? '待出师答辩' : ['初听', '临潮', '立卷'][app.stage] || '初听',
    defenseReady: !app.graduated && app.stage >= 3,
    taskRemain,
    taskProgress: app.task ? 1 - taskRemain / app.task.totalSec : 0,
  };
}

export function robotUpgradeInfo(state, id) {
  const lvl = robotLevel(state, id);
  const cost = ROBOT_LEVEL_COST[lvl];
  return { level: lvl, cost, maxed: !cost, canAfford: cost ? state.cash >= cost.cash && state.insight >= cost.insight : false };
}

export function progressionSummary(state) {
  return {
    volumes: volumeCount(state), maxVolumes: MAX_VOLUMES,
    graduates: graduatedCount(state), stayed: stayedCount(state),
    slotsFilled: (state.slots || []).filter(Boolean).length,
    methods: METHODS.length,
    phase: state.phase, ready: readyForFinale(state),
  };
}

export function eventOptionChips(option) {
  const chips = [];
  const fx = option?.effects || {};
  const d = fx.delta || {};
  const labels = { pages: '活页', insight: '烛思', readers: '阅众', cash: '卷贝', trust: '公信', boundary: '边界', morale: '馆心' };
  for (const [k, v] of Object.entries(d)) {
    if (!v) continue;
    chips.push({ key: k, tone: v > 0 ? 'good' : 'bad', text: `${labels[k] || k} ${fmtDelta(v)}` });
  }
  if (fx.grant !== undefined) chips.push({ key: 'grant', tone: 'info', text: `定补 → ${fx.grant} 贝/潮` });
  if (fx.apprentice) {
    for (const [id, ap] of Object.entries(fx.apprentice)) {
      if (ap.graduated) chips.push({ key: 'grad-' + id, tone: 'info', text: `${id === 'tang' ? '阿棠' : id === 'li' ? '阿栎' : '小满'}出师` });
      if (ap.stayed === true) chips.push({ key: 'stay-' + id, tone: 'good', text: '留在馆里' });
      if (ap.stayed === false) chips.push({ key: 'leave-' + id, tone: 'info', text: '将去岛外' });
      if (ap.stayed === 'auto') chips.push({ key: 'auto-' + id, tone: 'info', text: '由答辩结果决定去留' });
    }
  }
  if (fx.loseVolume) chips.push({ key: 'loseVolume', tone: 'bad', text: `藏卷 −${fx.loseVolume}` });
  if (fx.loan) chips.push({ key: 'loan', tone: 'warn', text: `借 ${fx.loan.amount} 贝 · ${fx.loan.dueIn} 潮后还 ${fx.loan.dueAmount} 贝` });
  if (fx.enqueue?.length) chips.push({ key: 'enqueue', tone: 'info', text: '还会有后续' });
  return chips;
}

export function optionForState(option, state) {
  // 用于 UI 在点击前预告「jury 自动去留」的按钮注脚。
  if (option?.effects?.apprentice) {
    for (const [id, ap] of Object.entries(option.effects.apprentice)) {
      if (ap.stayed === 'auto') {
        const stay = state.boundary >= 60 && state.trust >= 56;
        return { auto: true, stay, text: stay ? '眼下：她大概会留下' : '眼下：她大概会去岛外' };
      }
    }
  }
  return null;
}
