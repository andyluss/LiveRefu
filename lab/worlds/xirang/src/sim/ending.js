// 《晞壤 · 心潮》结局判定（canon-brief §8 大方向 → 本文件定稿）。
//
// 只读 state.stats / state.macro / state.flags（必要时也可读 bonds / factions）；
// 不 import content/endings.js（文本由 story 的 buildEndingPage(state) 负责）。
// resolveEnding(state) 返回 7 个固定 id 之一；判定是纯函数、无随机。
//
// 判定顺序（先灾难 → 再希望 → 再中间态 → 默认）：
//   1. salt-war         停火约破碎 / 被强行顶破
//   2. ochre-crash      灯价失控、民生崩解或灯债爆雷
//   3. silent-well      心疲压垮共感席（且心汐已低）
//   4. common-tide      签了共潮约（或公投 + 心汐足够），账本见光、三事与人心都接住
//   5. together-winter  人心很暖、彼此接住，但井或灯没有真的接住你们
//   6. hard-shore       秩序、账目、界线守住了，但这座城更安静了
//   7. warm-afterglow   其余：不完美但过完了这一季的默认收束
//
// 实际阈值见 ENDING_THRESHOLDS；改阈值时请同步 docs/balance-notes.md 与 tests/sim.test.mjs。

import { ENDING_IDS } from './rules.js';

export { ENDING_IDS };

/** 判定顺序（同时也是灾难优先级）。 */
export const ENDING_ORDER = Object.freeze([
  'salt-war',
  'ochre-crash',
  'silent-well',
  'common-tide',
  'together-winter',
  'hard-shore',
  'warm-afterglow',
]);

/**
 * 定稿阈值（全部为含等号的实际比较；「<」的是未达条件）。
 * 说明：
 *  - salt-war：border ≥ 62 自动破；或终局硬守 hold_home 且 border ≥ 53；或北线强硬 north_firm 且 border ≥ 56。
 *  - ochre-crash：prices ≥ 154；或 livelihood ≤ 30；或 debt ≥ 86。
 *  - silent-well：burnout ≥ 66 且 trust < 60（心疲压垮，心汐也没到「同心」带）。
 *  - common-tide：「善良且会算账」的最优收束：
 *       共潮之约（tide_covenant，或 tide_vote 且 trust ≥ 60）
 *       且账本见光（ledger_open 或 ledger_people）
 *       且 border ≤ 48 且 water ≥ 38 且 livelihood ≥ 48 且 food ≥ 40 且 jobs ≥ 50
 *       且 debt ≤ 75 且 prices ≤ 135 且 standing ≥ 55
 *       且 trust ≥ 60 且 burnout ≤ 50。
 *  - together-winter：trust ≥ 58 且 burnout ≤ 58，且「井或灯没有真的接住」：
 *       water < 30 或 livelihood < 44 或 food < 30 或 prices ≥ 140 或 debt ≥ 85。
 *  - hard-shore：未签 tide_covenant，且 border < 55 且 livelihood ≥ 46 且 standing ≥ 52 且 trust < 56。
 *       （签了共潮约却人心不暖的，不再落「硬岸」，让给余温。）
 *  - 其余 → warm-afterglow。
 */
export const ENDING_THRESHOLDS = Object.freeze({
  saltWar: Object.freeze({ border: 62, holdHomeBorder: 53, northFirmBorder: 56 }),
  ochreCrash: Object.freeze({ prices: 154, livelihood: 30, debt: 86 }),
  silentWell: Object.freeze({ burnout: 66, trustBelow: 60 }),
  commonTide: Object.freeze({
    border: 48, water: 38, livelihood: 48, trust: 60, burnout: 50,
    food: 40, jobs: 50, debt: 75, prices: 135, standing: 55, voteTrust: 60,
  }),
  togetherWinter: Object.freeze({
    trust: 58, burnout: 58, waterBelow: 30, livelihoodBelow: 44, foodBelow: 30, prices: 140, debt: 85,
  }),
  hardShore: Object.freeze({
    borderBelow: 55, livelihood: 46, standing: 52, trustBelow: 56, noCovenant: true,
  }),
});

function readState(state) {
  if (!state || typeof state !== 'object' || !state.stats || !state.macro) {
    throw new Error('resolveEnding: 需要一个带 stats / macro 的 state');
  }
  const flags = state.flags && typeof state.flags === 'object' ? state.flags : {};
  const has = (key) => flags[key] === true;
  return {
    s: state.stats,
    m: state.macro,
    has,
    f: flags,
  };
}

function check(name, ok, detail) {
  return { name, ok: !!ok, detail };
}

/**
 * 对 7 个结局逐条评估（不短路），返回判定依据，便于调试 / 试玩 / 平衡分析。
 * 返回按 ENDING_ORDER 排序：`[{ id, hit, checks: [{name, ok, detail}] }]`。
 */
export function evaluateEndings(state) {
  const { s, m, has } = readState(state);
  const T = ENDING_THRESHOLDS;

  const evaluations = [];

  // 1. salt-war
  evaluations.push({
    id: 'salt-war',
    mode: 'any',
    checks: [
      check('界险破线', s.border >= T.saltWar.border, `border ${s.border} ≥ ${T.saltWar.border}`),
      check('终局硬守', has('hold_home') && s.border >= T.saltWar.holdHomeBorder, `hold_home 且 border ${s.border} ≥ ${T.saltWar.holdHomeBorder}`),
      check('北线强硬', has('north_firm') && s.border >= T.saltWar.northFirmBorder, `north_firm 且 border ${s.border} ≥ ${T.saltWar.northFirmBorder}`),
    ],
  });

  // 2. ochre-crash
  evaluations.push({
    id: 'ochre-crash',
    mode: 'any',
    checks: [
      check('灯价失控', m.prices >= T.ochreCrash.prices, `prices ${m.prices} ≥ ${T.ochreCrash.prices}`),
      check('民生崩解', s.livelihood <= T.ochreCrash.livelihood, `livelihood ${s.livelihood} ≤ ${T.ochreCrash.livelihood}`),
      check('灯债爆雷', m.debt >= T.ochreCrash.debt, `debt ${m.debt} ≥ ${T.ochreCrash.debt}`),
    ],
  });

  // 3. silent-well
  evaluations.push({
    id: 'silent-well',
    mode: 'all',
    checks: [
      check('心疲压垮', s.burnout >= T.silentWell.burnout, `burnout ${s.burnout} ≥ ${T.silentWell.burnout}`),
      check('心汐已低', s.trust < T.silentWell.trustBelow, `trust ${s.trust} < ${T.silentWell.trustBelow}`),
    ],
  });

  // 4. common-tide
  const covenant = has('tide_covenant');
  const voteWarm = has('tide_vote') && s.trust >= T.commonTide.voteTrust;
  evaluations.push({
    id: 'common-tide',
    mode: 'all',
    checks: [
      check('共潮之约', covenant || voteWarm, covenant ? 'tide_covenant' : (voteWarm ? `tide_vote 且 trust ${s.trust} ≥ ${T.commonTide.voteTrust}` : '未签共潮约（或 tide_vote 但 trust 不足）')),
      check('账本见光', has('ledger_open') || has('ledger_people'), has('ledger_open') ? 'ledger_open' : (has('ledger_people') ? 'ledger_people' : '账本未公开（ledger_sealed 或未到账本事件）')),
      check('界安', s.border <= T.commonTide.border, `border ${s.border} ≤ ${T.commonTide.border}`),
      check('井稳', s.water >= T.commonTide.water, `water ${s.water} ≥ ${T.commonTide.water}`),
      check('灯亮', s.livelihood >= T.commonTide.livelihood, `livelihood ${s.livelihood} ≥ ${T.commonTide.livelihood}`),
      check('仓廪尚足', s.food >= T.commonTide.food, `food ${s.food} ≥ ${T.commonTide.food}`),
      check('有工可做', m.jobs >= T.commonTide.jobs, `jobs ${m.jobs} ≥ ${T.commonTide.jobs}`),
      check('灯债可控', m.debt <= T.commonTide.debt, `debt ${m.debt} ≤ ${T.commonTide.debt}`),
      check('灯价不过热', m.prices <= T.commonTide.prices, `prices ${m.prices} ≤ ${T.commonTide.prices}`),
      check('人心可依', s.trust >= T.commonTide.trust, `trust ${s.trust} ≥ ${T.commonTide.trust}`),
      check('心灯未枯', s.burnout <= T.commonTide.burnout, `burnout ${s.burnout} ≤ ${T.commonTide.burnout}`),
      check('声望尚在', s.standing >= T.commonTide.standing, `standing ${s.standing} ≥ ${T.commonTide.standing}`),
    ],
  });

  // 5. together-winter
  const materialNotHeld = s.water < T.togetherWinter.waterBelow
    || s.livelihood < T.togetherWinter.livelihoodBelow
    || s.food < T.togetherWinter.foodBelow
    || m.prices >= T.togetherWinter.prices
    || m.debt >= T.togetherWinter.debt;
  evaluations.push({
    id: 'together-winter',
    mode: 'all',
    checks: [
      check('人心很暖', s.trust >= T.togetherWinter.trust, `trust ${s.trust} ≥ ${T.togetherWinter.trust}`),
      check('尚未耗竭', s.burnout <= T.togetherWinter.burnout, `burnout ${s.burnout} ≤ ${T.togetherWinter.burnout}`),
      check('井或灯未接住', materialNotHeld, `water ${s.water}＜${T.togetherWinter.waterBelow}? / livelihood ${s.livelihood}＜${T.togetherWinter.livelihoodBelow}? / food ${s.food}＜${T.togetherWinter.foodBelow}? / prices ${m.prices}≥${T.togetherWinter.prices}? / debt ${m.debt}≥${T.togetherWinter.debt}?`),
    ],
  });

  // 6. hard-shore
  evaluations.push({
    id: 'hard-shore',
    mode: 'all',
    checks: [
      check('未签共潮约', !T.hardShore.noCovenant || !has('tide_covenant'), '未签 tide_covenant'),
      check('界线守得住', s.border < T.hardShore.borderBelow, `border ${s.border} < ${T.hardShore.borderBelow}`),
      check('账目过得去', s.livelihood >= T.hardShore.livelihood, `livelihood ${s.livelihood} ≥ ${T.hardShore.livelihood}`),
      check('声望尚在', s.standing >= T.hardShore.standing, `standing ${s.standing} ≥ ${T.hardShore.standing}`),
      check('城更安静', s.trust < T.hardShore.trustBelow, `trust ${s.trust} < ${T.hardShore.trustBelow}`),
    ],
  });

  evaluations.push({ id: 'warm-afterglow', mode: 'default', checks: [check('默认收束', true, '以上皆未命中 → 余温')] });

  for (const ev of evaluations) {
    if (ev.id === 'warm-afterglow') ev.hit = true;
    else if (ev.mode === 'any') ev.hit = ev.checks.some((c) => c.ok);
    else ev.hit = ev.checks.every((c) => c.ok);
  }
  return evaluations;
}

/**
 * 详细判定：返回 { id, rule, reasons, checks, evaluations }。
 * rule 是命中的结局 id（总是等于 id），reasons 是命中的条件说明（中文）。
 */
export function resolveEndingDetailed(state) {
  const evaluations = evaluateEndings(state);
  const hit = evaluations.find((ev) => ev.hit) || evaluations[evaluations.length - 1];
  // warm-afterglow 之前是否有任一「灾难/希望/中间」条件被部分满足？留作调试。
  const reasons = hit.id === 'warm-afterglow'
    ? ['未达任何专门结局的条件 → 默认收束']
    : hit.checks.filter((c) => c.ok).map((c) => c.detail);
  return {
    id: hit.id,
    rule: hit.id,
    reasons,
    checks: hit.checks,
    evaluations,
  };
}

/** build-contract §3：resolveEnding(state) → ending id。 */
export function resolveEnding(state) {
  return resolveEndingDetailed(state).id;
}

/**
 * 试玩 / 平衡分析用：对未命中希望结局的情况，列出离每条线还差什么。
 * 返回 [{ id, missing: [string] }]（只含非 warm-afterglow 的线）。
 */
export function endingNearMisses(state) {
  const evaluations = evaluateEndings(state);
  const out = [];
  for (const ev of evaluations) {
    if (ev.id === 'warm-afterglow' || ev.hit) continue;
    out.push({ id: ev.id, missing: ev.checks.filter((c) => !c.ok).map((c) => `${c.name}: ${c.detail}`) });
  }
  return out;
}
