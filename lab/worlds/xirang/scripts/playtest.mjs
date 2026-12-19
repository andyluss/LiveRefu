#!/usr/bin/env node
// 《晞壤 · 心潮》自动试玩 / 策略扫描 / 平衡依据
//
// 用法（在 lab/worlds/xirang/ 下）：
//   node scripts/playtest.mjs                        # 中文报告（默认）
//   node scripts/playtest.mjs --json                 # 机器可读 JSON
//   node scripts/playtest.mjs --seeds=24 --random-seeds=160
//   node scripts/playtest.mjs --out=.tmp/playtest.json
//
// 内容：
//   1. ENDING_PATHS —— 7 条完整、合法、真实的 12 旬选择序列（每旬 1 个选项 + 2 次不同行动）。
//      逐条走完 engine（chooseEventOption → useAction ×2 → settleTurn ×12），断言落点 == 目标结局。
//   2. THEME_STRATEGIES —— care / economy / security / neglect / mixed 五支主题策略 +
//      hardline（强硬守界）/ indulgent（只花不赚）两支偏科补充策略。每支跑 N 个 seed：
//      对每个选项/行动按「权重 × 数值增量 + 种子噪声」打分，取最高；同一旬行动不重复。
//   3. random —— 均匀随机选项 × 随机两次不同行动（种子 1..R），作为「随意玩」的基线。
//   4. EXTRA_ROUTES —— 阈值边界补充路径（如 debt=86 的赭潮卷城）。
//
// 全部随机来自 mulberry32(seed)；不使用 Math.random / Date.now。同参数 → 同输出。
// 只读 src/，不写任何文件（除非显式 --out）；供主创做平衡依据。

import { pathToFileURL } from 'node:url';
import {
  createRun, getCurrentEvent, chooseEventOption, useAction, settleTurn,
} from '../src/sim/engine.js';
import {
  MAX_TURNS, ACTION_IDS, NPC_KEYS, STAT_KEYS, MACRO_KEYS, ENDING_IDS, ENDING_META,
} from '../src/sim/rules.js';
import { ACTIONS } from '../src/content/actions.js';
import { resolveEnding, ENDING_ORDER, ENDING_THRESHOLDS } from '../src/sim/ending.js';

// ─────────────────────────────────────────────────────────────────────────────
// 0. 小工具
// ─────────────────────────────────────────────────────────────────────────────

const everyTurn = (pair) => Array.from({ length: MAX_TURNS }, () => [...pair]);

const mean1 = (n) => Math.round(n * 10) / 10;

function finalOf(state) {
  return {
    endingId: state.endingId,
    stats: { ...state.stats },
    macro: { ...state.macro },
    flags: Object.keys(state.flags).filter((k) => state.flags[k]).sort(),
  };
}

function stateLine(state) {
  const s = state.stats;
  const m = state.macro;
  return `水${s.water} 食${s.food} 民${s.livelihood} 汐${s.trust} 疲${s.burnout} 界${s.border} 望${s.standing} ｜ 价${m.prices} 工${m.jobs} 债${m.debt}`;
}

function median(values) {
  const a = [...values].sort((x, y) => x - y);
  const mid = Math.floor(a.length / 2);
  return a.length % 2 ? a[mid] : (a[mid - 1] + a[mid]) / 2;
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. 七结局可达序列（真实 12 旬，逐条断言）
// ─────────────────────────────────────────────────────────────────────────────

/**
 * 每条：{ ending, summary, options[12], actions[12][] }。
 * actions 的每项是 action id 字符串，或 { id:'home', target:'cheng' }。
 * 这些序列都经过 engine 的真实校验（不能跳事件、必须两次行动、本旬不可重复）。
 */
export const ENDING_PATHS = [
  {
    ending: 'common-tide',
    summary: '善意 + 会算账：一路选「先听、先救急」的选项，但每旬去铃栈算账、去井边听水；第十一旬把账本摊开，第十二旬签《共潮约》。',
    options: ['listen', 'small_first', 'saved', 'shared', 'tiered', 'care', 'little_lights', 'shelter', 'harvest', 'pledge', 'open', 'covenant'],
    actions: everyTurn(['market', 'well']),
  },
  {
    ending: 'together-winter',
    summary: '人心很暖、账也守住了，但没顾上水与粮：一路选善意选项，行动只去铃栈与心塔——最后水、粮见底，被彼此接住过冬。',
    options: ['listen', 'small_first', 'saved', 'shared', 'assembly', 'cool_night', 'little_lights', 'home', 'joy', 'limited', 'people', 'covenant'],
    actions: everyTurn(['market', 'heart']),
  },
  {
    ending: 'hard-shore',
    summary: '硬岸：严管 + 守账 + 守界，不签共潮约；用市场与北哨撑住账目和界线，人心被磨到发冷（trust 30），但城没有散。',
    options: ['strict', 'takeover', 'coop', 'water', 'market', 'cool_night', 'festival_cash', 'home', 'sow', 'limited', 'sealed', 'hold_home'],
    actions: [
      ['market', 'north'], ['market', 'north'], ['market', 'north'], ['market', 'north'],
      ['market', { id: 'home', target: 'cheng' }], ['market', { id: 'home', target: 'cheng' }],
      ['market', { id: 'home', target: 'cheng' }], ['market', 'north'],
      ['market', { id: 'home', target: 'cheng' }], ['market', { id: 'home', target: 'cheng' }],
      ['north', { id: 'home', target: 'cheng' }], ['north', { id: 'home', target: 'cheng' }],
    ],
  },
  {
    ending: 'salt-war',
    summary: '强硬线走到底：北线加哨、抢修潜流、拒签共约，界险一路推到 82——空炮之后，停火约碎了。',
    options: ['listen', 'small_first', 'saved', 'firm', 'tiered', 'care', 'little_lights', 'grab', 'harvest', 'pledge', 'open', 'hold_home'],
    actions: everyTurn(['well', 'sunyard']),
  },
  {
    ending: 'ochre-crash',
    summary: '善意但不会算账：一路选最心软的选项，行动只去井边与心塔，不碰账本——灯价 139、灯债 83、民生被拖到 28，灯所关门。',
    options: ['listen', 'small_first', 'saved', 'shared', 'tiered', 'care', 'little_lights', 'shelter', 'harvest', 'pledge', 'open', 'covenant'],
    actions: everyTurn(['well', 'heart']),
  },
  {
    ending: 'silent-well',
    summary: '又硬又冷：严管、接管、卖锅、封账，只去晒场和北哨，从不坐下来听——心疲 90、心汐 5，共感席没人再开口。',
    options: ['strict', 'takeover', 'sold', 'water', 'market', 'economy', 'no_festival', 'grab', 'sow', 'pledge', 'sealed', 'hold_home'],
    actions: [
      ['sunyard', 'north'], ['sunyard', 'north'], ['sunyard', 'north'], ['sunyard', 'north'],
      ['sunyard', 'north'], ['sunyard', 'north'], ['sunyard', 'north'],
      ['north', { id: 'home', target: 'cheng' }], ['north', { id: 'home', target: 'cheng' }],
      ['sunyard', 'north'], ['sunyard', 'north'], ['well', 'sunyard'],
    ],
  },
  {
    ending: 'warm-afterglow',
    summary: '默认的余温：一路选善意选项、每旬去市集和心塔，人心与账本都还不错，但井水只有 31（吃紧）——差一口气，够不到共潮。',
    options: ['listen', 'small_first', 'saved', 'shared', 'tiered', 'care', 'little_lights', 'shelter', 'harvest', 'pledge', 'open', 'covenant'],
    actions: everyTurn(['market', 'heart']),
  },
];

/** 走完一条 12 旬序列（可传 { stopAfterTurn } 只走前 N 旬，供测试取中间状态）。非法输入直接抛错。 */
export function playSequence(seq, { stopAfterTurn = MAX_TURNS } = {}) {
  let state = createRun();
  for (let t = 0; t < stopAfterTurn; t += 1) {
    const event = getCurrentEvent(state);
    if (!event || event.turn !== t + 1) throw new Error(`playSequence: 第 ${t + 1} 旬拿不到对应事件`);
    state = chooseEventOption(state, seq.options[t]).state;
    for (const raw of seq.actions[t]) {
      const spec = typeof raw === 'string' ? { id: raw } : raw;
      state = useAction(state, spec.id, spec.target ? { target: spec.target } : {}).state;
    }
    state = settleTurn(state).state;
  }
  return state;
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. 阈值边界补充路径
// ─────────────────────────────────────────────────────────────────────────────

/**
 * 不用于「七结局」主表，只用来证明某条边界单独也可触发：
 *  - ochre-crash 的「灯债爆雷」线（原阈值 debt≥88 不可达；下调到 86 后可走通）。
 * 这里终局 debt=86，灯价 141、民生 65，仅由 debt≥86 触发。
 */
export const EXTRA_ROUTES = [
  {
    ending: 'ochre-crash',
    label: '灯债爆雷线：debt 86 → 赭潮卷城',
    options: ['listen', 'small_first', 'saved', 'shared', 'tiered', 'care', 'little_lights', 'shelter', 'harvest', 'pledge', 'people', 'vote'],
    actions: everyTurn(['well', 'sunyard']),
  },
];

// ─────────────────────────────────────────────────────────────────────────────
// 3. 主题策略（权重 + 种子噪声）
// ─────────────────────────────────────────────────────────────────────────────
//
// 权重键 = stats 7 项 + macro 3 项。分值 = Σ weight[k] × delta[k]。
// 每个 seed 的噪声幅度 noise 会让相邻选项有概率换手，于是得到「同一理念、不同随机应变」的分布。
// 这是启发式扫描（不是最优解）：它只回答「这样想的人，通常会走到哪」。
//
// hardline / indulgent 是补充的「偏科」策略：用于证明 salt-war / ochre-crash 在偏科玩法下可达。

export const THEME_STRATEGIES = [
  {
    id: 'care',
    label: 'care · 听心优先',
    description: '人心与心疲权重最高；也懂一点水粮账，但不把账本当第一件事。',
    noise: 4,
    weights: { trust: 3, burnout: -3, standing: 0.5, livelihood: 1.4, water: 1.2, food: 1, border: -0.7, prices: -1.2, jobs: 0.5, debt: -0.6 },
  },
  {
    id: 'economy',
    label: 'economy · 账本优先',
    description: '民生、灯价、就业、灯债、食足、水位一把抓；心汐与心疲靠边。',
    noise: 4,
    weights: { livelihood: 2.5, prices: -1, jobs: 1.3, debt: -1, food: 1.5, water: 1.2, trust: 0.5, standing: 0.4, burnout: -0.2, border: -0.4 },
  },
  {
    id: 'security',
    label: 'security · 守界安民',
    description: '界险权重最高，声望、水位、食足其次；尽量和谈、让水、开互市。',
    noise: 4,
    weights: { border: -2.5, standing: 1.5, water: 1.2, food: 0.8, livelihood: 0.6, trust: 0.6, prices: -0.3, debt: -0.4, burnout: -0.3, jobs: 0.4 },
  },
  {
    id: 'neglect',
    label: 'neglect · 放任不管',
    description: '只盯着省钱与眼前的日子，不当回事的项被压价；人心与心疲几乎不计。',
    noise: 4,
    weights: { prices: -1, debt: -1, jobs: 0.5, livelihood: 1, food: 0.8, standing: 0.5, trust: -0.3, burnout: 0.2, water: 0, border: -0.2 },
  },
  {
    id: 'mixed',
    label: 'mixed · 均衡',
    description: '七项指标 + 宏观三项都在乎的温和均衡派；不极端，但也不一定算得够细。',
    noise: 4,
    weights: { trust: 1.2, burnout: -1, livelihood: 1.2, water: 1.2, food: 0.9, border: -0.9, prices: -0.6, jobs: 0.7, debt: -0.6, standing: 0.5 },
  },
  {
    id: 'hardline',
    label: 'hardline · 强硬守界（补充）',
    description: '把「硬起来」当安全：界险越高越觉得稳，声望、食足、水位其次；心汐不当回事。',
    noise: 4,
    weights: { border: 2, standing: 1.5, water: 1, food: 0.8, livelihood: 0.6, trust: -0.2, prices: -0.3, debt: -0.4, burnout: -0.1, jobs: 0.4 },
  },
  {
    id: 'indulgent',
    label: 'indulgent · 只花不赚（补充）',
    description: '只顺着善意与心疲走：人心、心疲、声望优先；水、粮、账本都只给一点点权重。',
    noise: 4,
    weights: { trust: 1, burnout: -1, standing: 1, food: 0.3, livelihood: 0.3, water: 0, prices: 0, jobs: 0, debt: 0, border: 0 },
  },
];

// ─────────────────────────────────────────────────────────────────────────────
// 4. 带种子的伪随机（mulberry32）
// ─────────────────────────────────────────────────────────────────────────────

export function hashStr(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function mulberry32(a) {
  let s = a >>> 0;
  return function next() {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function scoreDelta(delta, weights) {
  let sc = 0;
  for (const k of STAT_KEYS) if (delta[k]) sc += (weights[k] ?? 0) * delta[k];
  for (const k of MACRO_KEYS) if (delta[k]) sc += (weights[k] ?? 0) * delta[k];
  return sc;
}

/** 按权重 + 种子噪声走完 12 旬。 */
export function simulateTheme(theme, seed) {
  const rng = mulberry32(hashStr(`${theme.id}:${seed}`));
  let state = createRun();
  for (let turn = 1; turn <= MAX_TURNS; turn += 1) {
    const event = getCurrentEvent(state);
    let best = null;
    let bestScore = -Infinity;
    for (const option of event.options) {
      const delta = { ...(option.outcome.effects ?? {}), ...(option.outcome.macro ?? {}) };
      const sc = scoreDelta(delta, theme.weights) + theme.noise * (rng() * 2 - 1);
      if (sc > bestScore) { bestScore = sc; best = option; }
    }
    state = chooseEventOption(state, best.id).state;

    const candidates = ACTIONS
      .filter((a) => !state.usedActions.includes(a.id))
      .map((a) => ({
        action: a,
        sc: scoreDelta({ ...(a.effects ?? {}), ...(a.macro ?? {}) }, theme.weights) + theme.noise * (rng() * 2 - 1),
      }))
      .sort((x, y) => y.sc - x.sc);

    let used = 0;
    for (const { action } of candidates) {
      if (used >= 2) break;
      const options = action.id === 'home'
        ? { target: NPC_KEYS[Math.floor(rng() * NPC_KEYS.length)] }
        : {};
      state = useAction(state, action.id, options).state;
      used += 1;
    }
    state = settleTurn(state).state;
  }
  return state;
}

/** 均匀随机：「随意玩」的基线。 */
export function simulateRandom(seed) {
  const rng = mulberry32(hashStr(`random:${seed}`));
  let state = createRun();
  for (let turn = 1; turn <= MAX_TURNS; turn += 1) {
    const event = getCurrentEvent(state);
    const option = event.options[Math.floor(rng() * event.options.length)];
    state = chooseEventOption(state, option.id).state;

    const pool = [...ACTION_IDS];
    const picked = [];
    for (let k = 0; k < 2; k += 1) {
      const idx = Math.floor(rng() * pool.length);
      picked.push(pool.splice(idx, 1)[0]);
    }
    for (const id of picked) {
      const options = id === 'home' ? { target: NPC_KEYS[Math.floor(rng() * NPC_KEYS.length)] } : {};
      state = useAction(state, id, options).state;
    }
    state = settleTurn(state).state;
  }
  return state;
}

// ─────────────────────────────────────────────────────────────────────────────
// 5. 汇总
// ─────────────────────────────────────────────────────────────────────────────

function distributionOf(states) {
  const counts = {};
  for (const s of states) counts[s.endingId] = (counts[s.endingId] ?? 0) + 1;
  const total = states.length;
  const rows = Object.entries(counts)
    .map(([id, count]) => ({ id, count, pct: +(100 * count / total).toFixed(1) }))
    .sort((a, b) => b.count - a.count
      || ENDING_ORDER.indexOf(a.id) - ENDING_ORDER.indexOf(b.id));
  return rows;
}

function meansOf(states) {
  const mean = (pick) => mean1(states.reduce((acc, s) => acc + pick(s), 0) / states.length);
  const stats = {};
  for (const k of STAT_KEYS) stats[k] = mean((s) => s.stats[k]);
  const macro = {};
  for (const k of MACRO_KEYS) macro[k] = mean((s) => s.macro[k]);
  const medians = {};
  for (const k of [...STAT_KEYS, ...MACRO_KEYS]) {
    medians[k] = mean1(median(states.map((s) => (k in s.stats ? s.stats[k] : s.macro[k]))));
  }
  return { stats, macro, medians };
}

/** 跑完整套试玩，返回结构化结果（CLI 与 JSON 共用）。 */
export function runPlaytest({ seeds = 24, randomSeeds = 160 } = {}) {
  // 1) 七结局可达序列
  const endingPaths = ENDING_PATHS.map((def) => {
    const state = playSequence(def);
    const ok = state.endingId === def.ending && resolveEnding(state) === def.ending;
    return {
      ending: def.ending,
      name: ENDING_META[def.ending]?.name ?? def.ending,
      ok,
      summary: def.summary,
      options: [...def.options],
      actions: def.actions.map((turn) => turn.map((a) => (typeof a === 'string' ? a : `${a.id}(${a.target})`))),
      final: finalOf(state),
      stateLine: stateLine(state),
    };
  });

  const extraRoutes = EXTRA_ROUTES.map((def) => {
    const state = playSequence(def);
    return {
      ending: def.ending,
      label: def.label,
      ok: state.endingId === def.ending,
      options: [...def.options],
      actions: def.actions.map((turn) => turn.map((a) => (typeof a === 'string' ? a : `${a.id}(${a.target})`))),
      final: finalOf(state),
      stateLine: stateLine(state),
    };
  });

  // 2) 主题策略
  const themes = THEME_STRATEGIES.map((theme) => {
    const states = [];
    for (let seed = 1; seed <= seeds; seed += 1) states.push(simulateTheme(theme, seed));
    return {
      id: theme.id,
      label: theme.label,
      description: theme.description,
      noise: theme.noise,
      weights: { ...theme.weights },
      seeds,
      distribution: distributionOf(states),
      means: meansOf(states),
    };
  });

  // 3) 随机基线
  const randomStates = [];
  for (let seed = 1; seed <= randomSeeds; seed += 1) randomStates.push(simulateRandom(seed));
  const random = {
    seeds: randomSeeds,
    distribution: distributionOf(randomStates),
    means: meansOf(randomStates),
  };

  // 4) 汇总判断
  const reached = endingPaths.filter((p) => p.ok).map((p) => p.ending);
  const allReachable = ENDING_IDS.every((id) => reached.includes(id));
  const randomCommon = random.distribution.find((d) => d.id === 'common-tide')?.pct ?? 0;

  return {
    title: '《晞壤 · 心潮》自动试玩 / 策略扫描',
    seeds,
    randomSeeds,
    thresholds: ENDING_THRESHOLDS,
    endingOrder: [...ENDING_ORDER],
    endingPaths,
    extraRoutes,
    themes,
    random,
    summary: {
      allSevenReachable: allReachable,
      reachedCount: reached.length,
      randomCommonPct: randomCommon,
    },
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 6. 文本报告
// ─────────────────────────────────────────────────────────────────────────────

const LINE = '────────────────────────────────────────────────────────────────────────';

function pctText(rows) {
  return rows.map((r) => `${r.id} ${r.count} (${r.pct}%)`).join(' · ');
}

function actionSummary(actions) {
  if (actions.length === MAX_TURNS && actions.every((a) => a.join('+') === actions[0].join('+'))) {
    return `${actions[0].join(' + ')} ×12 旬`;
  }
  return actions.map((a, i) => `t${i + 1} ${a.join('+')}`).join(' · ');
}

export function formatReport(result) {
  const out = [];
  out.push('《晞壤 · 心潮》自动试玩 / 策略扫描');
  out.push(`主题 seeds=${result.seeds} · random seeds=${result.randomSeeds} · 确定性（同参数 → 同结果）`);
  out.push(LINE);

  out.push('');
  out.push('一、七结局可达序列（真实 12 旬；每条均走完事件 × 12、行动 × 24、入夜 × 12，并断言落点）');
  out.push('');
  for (let i = 0; i < result.endingPaths.length; i += 1) {
    const p = result.endingPaths[i];
    out.push(`[${i + 1}] ${p.ending} · ${p.name}  ${p.ok ? '✓ 可达' : '✗ 不可达！'}`);
    out.push(`    说明  ${p.summary}`);
    out.push(`    选项  ${p.options.join(' → ')}`);
    out.push(`    行动  ${actionSummary(p.actions)}`);
    out.push(`    终值  ${p.stateLine}`);
    out.push('');
  }
  out.push(`七结局：${result.summary.reachedCount}/7 可达 ${result.summary.allSevenReachable ? '✓' : '✗'}`);
  out.push('');

  out.push(LINE);
  out.push('二、主题策略分布（每支策略按「主题权重 + 种子噪声」打分，跑 seeds 个种子）');
  out.push('');
  for (const t of result.themes) {
    out.push(`● ${t.label}`);
    out.push(`    ${t.description}`);
    out.push(`    分布  ${pctText(t.distribution)}`);
    out.push(`    均值  ${stateLine({ stats: t.means.stats, macro: t.means.macro })}`);
    out.push('');
  }

  out.push(`● random · 随意（均匀随机；${result.random.seeds} 个种子）`);
  out.push(`    分布  ${pctText(result.random.distribution)}`);
  out.push(`    均值  ${stateLine({ stats: result.random.means.stats, macro: result.random.means.macro })}`);
  out.push('');

  if (result.extraRoutes.length) {
    out.push(LINE);
    out.push('三、阈值边界补充路径');
    out.push('');
    for (const r of result.extraRoutes) {
      out.push(`● ${r.label}  ${r.ok ? '✓ 可达' : '✗ 未命中'}`);
      out.push(`    选项  ${r.options.join(' → ')}`);
      out.push(`    终值  ${r.stateLine}`);
      out.push('');
    }
  }

  out.push(LINE);
  out.push('四、怎么读');
  out.push('');
  out.push('  · 「七结局可达序列」是人工挑选的、每一步都合法的完整路径；不是最优解，只证明可达。');
  out.push('  · 主题策略是启发式（单步加权打分 + 种子噪声），不是强化学习最优策略；它模拟「这样想的人」。');
  const randomIds = result.random.distribution.map((r) => r.id);
  const missingRandom = ENDING_IDS.filter((id) => !randomIds.includes(id));
  out.push(`  · random 是「随意玩」基线：${result.random.seeds} seeds 的落点为 ${randomIds.join(' / ')}${missingRandom.length ? `；未出现 ${missingRandom.join(' / ')}（随机极难撞到，属偏科专属）` : ''}。`);
  out.push(`  · common-tide 在 random 中约 ${result.summary.randomCommonPct}% —— 收紧后「随意玩」已不容易碰到，但不是 0（见 docs/balance-notes.md §6.2）。`);
  out.push('  · 精确阈值、公式、遗留风险见 docs/balance-notes.md。');
  out.push('');
  return out.join('\n');
}

// ─────────────────────────────────────────────────────────────────────────────
// 7. CLI
// ─────────────────────────────────────────────────────────────────────────────

function parseArgs(argv) {
  const args = { json: false, seeds: 24, randomSeeds: 160, out: null };
  for (const a of argv) {
    if (a === '--json') args.json = true;
    else if (a.startsWith('--seeds=')) args.seeds = Math.max(1, Number(a.split('=')[1]) || 24);
    else if (a.startsWith('--random-seeds=')) args.randomSeeds = Math.max(1, Number(a.split('=')[1]) || 160);
    else if (a.startsWith('--out=')) args.out = a.split('=')[1];
    else if (a === '--help' || a === '-h') args.help = true;
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log('用法: node scripts/playtest.mjs [--json] [--seeds=24] [--random-seeds=160] [--out=path]');
    return;
  }
  const result = runPlaytest({ seeds: args.seeds, randomSeeds: args.randomSeeds });
  const text = args.json ? `${JSON.stringify(result, null, 2)}\n` : formatReport(result);
  if (args.out) {
    const { writeFileSync, mkdirSync } = await import('node:fs');
    const { dirname } = await import('node:path');
    mkdirSync(dirname(args.out), { recursive: true });
    writeFileSync(args.out, text);
    console.log(`wrote ${args.out}`);
  } else {
    console.log(text);
  }
  if (!result.summary.allSevenReachable) process.exitCode = 1;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) main();
