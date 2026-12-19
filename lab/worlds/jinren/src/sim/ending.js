// 金稔纪 · 万穗长明 — 年终结局判定
// 先看边界与人身，再看仓与灶；不是「分数越高越好」，而是几本账互相牵制。

import { GAME } from '../content/world.js';
import { BOND_ORDER } from './rules.js';
import { totalGrain, avgBond, debtPressure } from './selectors.js';
import { round1, newSeedShare } from './rules.js';

export const ENDING_RULES = {
  war: '年终仍在战事中',
  bubble: '债 ≥ 100；或金潮变盘后现金 < 20 且仓 < 10 担；或深变盘且债 ≥ 72',
  emptyhearth: '家火 < 38；或六人均值 < 36',
  homeward: '打过仗、已停火，且不是空灶或破产',
  fullgranary: '仓 ≥ 20 担，但家火 < 56',
  sharedbowl: '无战事，遇到变盘或仓 < 10，但家火 ≥ 56、乡暖 ≥ 55、人均 ≥ 52',
  everlight: '无战事、金潮未变盘，家火 ≥ 60、人均 ≥ 58、乡暖 ≥ 60、乡望 ≥ 55、边靖 ≥ 42、债 ≤ 64、仓 ≥ 12、现金 ≥ 30，且留根',
  newseed: '无战事、金潮未变盘，新种面积占比 ≥ 55%、仓 ≥ 16、家火 ≥ 50、乡暖 ≥ 48、乡望 ≥ 48、边靖 ≥ 36、债 ≤ 80',
  afterglow: '其余：不完美，但这一年过完了',
};

export function endingMetrics(state) {
  const grain = totalGrain(state);
  const avg = avgBond(state);
  const newShare = newSeedShare(state);
  const warHappened = (state.stats?.warTurns || 0) > 0 || Boolean(state.flags?.warStarted);
  const legacy = Boolean(
    state.oldSeed >= 10 ||
    (state.stats?.oldSeedArea || 0) >= 5 ||
    state.flags?.seedBook ||
    state.flags?.keptOld ||
    state.flags?.seedReserve ||
    state.flags?.vowTradition
  );
  return {
    totalGrain: grain,
    avgBond: round1(avg),
    debtPressure: debtPressure(state),
    newSeedShare: round1(newShare * 100),
    warHappened,
    legacy,
    activeWar: Boolean(state.border.war),
  };
}

/** 返回 ENDING_ORDER 里的 id。规则见 docs/balance-notes.md。 */
export function resolveEnding(state) {
  const m = endingMetrics(state);
  const grain = m.totalGrain;
  const avg = avgBond(state);
  const flags = state.flags || {};

  // 1. 还在打仗
  if (state.border.war) return 'war';

  // 2. 金潮泡沫
  const bubble =
    state.debt >= 100 ||
    (state.macro.crisis >= 1 && state.cash < 20 && grain < 10) ||
    (state.macro.crisis >= 2 && state.debt >= 72);
  if (bubble) return 'bubble';

  // 3. 空灶
  if (state.family < 38 || avg < 36) return 'emptyhearth';

  // 4. 归犁（打过仗，已停火）
  if (m.warHappened && !state.border.war && flags.ceasefire) return 'homeward';

  // 5. 满仓不暖
  if (grain >= 20 && state.family < 56) return 'fullgranary';

  // 6. 荒年有义（变盘年景里，人还拢在一起）
  if (
    !flags.warStarted &&
    (state.macro.crisis >= 1 || grain < 10) &&
    state.family >= 56 &&
    state.village >= 55 &&
    avg >= 52
  ) {
    return 'sharedbowl';
  }

  // 7. 万穗长明（无变盘的完满年景，且留住了根）
  if (
    !flags.warStarted &&
    state.macro.crisis === 0 &&
    state.family >= 60 &&
    avg >= 58 &&
    state.village >= 60 &&
    state.reputation >= 55 &&
    state.border.peace >= 42 &&
    state.debt <= 64 &&
    grain >= 12 &&
    state.cash >= 30 &&
    state.macro.crisis <= 1 &&
    m.legacy
  ) {
    return 'everlight';
  }

  // 8. 新种之年
  if (
    !flags.warStarted &&
    state.macro.crisis === 0 &&
    m.newSeedShare >= 55 &&
    grain >= 16 &&
    state.family >= 50 &&
    state.village >= 48 &&
    state.reputation >= 48 &&
    state.border.peace >= 36 &&
    state.debt <= 80 &&
    state.macro.crisis <= 1
  ) {
    return 'newseed';
  }

  // 9. 余穗
  return 'afterglow';
}

/** 供结局页给每本账配一句短评。 */
export function endingVerdicts(state, endingId) {
  const m = endingMetrics(state);
  const v = [];
  v.push({ label: '田', text: `${Math.round(state.stats.harvestCount || 0)} 次开镰，${round1(CROP_ORDER_SUM(state))} 担新粮入过仓。` });
  v.push({ label: '仓', text: m.totalGrain >= 20 ? '仓廪丰实。' : m.totalGrain >= 12 ? '仓里有底。' : m.totalGrain >= 6 ? '仓底有些薄。' : '仓廪见了底。' });
  v.push({ label: '灶', text: state.family >= 60 ? '灶火很旺。' : state.family >= 48 ? '灶边还暖。' : state.family >= 38 ? '灶火忽明忽暗。' : '灶边冷了。' });
  v.push({ label: '乡', text: state.village >= 58 ? '乡里安稳。' : state.village >= 46 ? '日子紧巴，但还过得下去。' : '乡里不好过。' });
  v.push({ label: '边', text: state.border.war ? '雾岭的烽火还没有熄。' : state.border.peace >= 50 ? '雾岭安宁。' : state.border.peace >= 36 ? '边界还绷着。' : '边界很紧。' });
  const debtText = state.debt <= 0 ? '债已还清。' : state.debt <= 30 ? '债还得七七八八。' : state.debt <= 64 ? '账上还压着一笔。' : state.debt <= 100 ? '债务沉重。' : '债已压顶。';
  v.push({ label: '账', text: debtText });
  if (state.macro.crisis >= 1) v.push({ label: '潮', text: state.macro.crisis >= 2 ? '深变盘过，金潮退了很久才退干净。' : '金潮轻轻变过一次盘。' });
  if (endingId === 'war') v.push({ label: '信', text: '谷生没寄出的那封信，还压在枕头底下。' });
  return v;
}

function CROP_ORDER_SUM(state) {
  return round1(Object.values(state.stats?.harvested || {}).reduce((s, x) => s + (Number(x) || 0), 0));
}

export const ENDING_PRIORITY = [
  'war', 'bubble', 'emptyhearth', 'homeward', 'fullgranary', 'sharedbowl', 'everlight', 'newseed', 'afterglow',
];

export const ENDING_DEBT_NOTE = `债压 = 欠债 / ${GAME.debtCap} × 100`;
