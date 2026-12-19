#!/usr/bin/env node
// 金稔纪 · 万穗长明 — 自动试玩
// 九条明确的年景路径 + 确定性校验。每个场景从 createRun() 开始，模拟 12 候，断言最终结局与关键不变量。
// 用法：node scripts/playtest.mjs ｜ 退出码 0 = 九种年景全部可达；1 = 有断言失败。

import { createRun, endTurn, dispatch } from '../src/sim/engine.js';
import { getPendingEvent, applyEventChoice } from '../src/sim/events.js';
import * as market from '../src/sim/market.js';
import { totalGrain, avgBond } from '../src/sim/selectors.js';
import { endingMetrics } from '../src/sim/ending.js';
import { CROP_ORDER, BOND_ORDER } from '../src/content/world.js';

const clone = (o) => JSON.parse(JSON.stringify(o));

// —— 田事剧本：三种作物轮作 + 一茬豆青还田接油葵 ——
const FARM_GOLDEN = {
  1: [
    { type: 'sow', fieldId: 'upper', crop: 'wheat', seed: 'old' },
    { type: 'sow', fieldId: 'bend', crop: 'wheat', seed: 'old' },
    { type: 'sow', fieldId: 'old', crop: 'wheat', seed: 'old' },
  ],
  2: [
    { type: 'sow', fieldId: 'south', crop: 'sorghum' },
    { type: 'sow', fieldId: 'new', crop: 'bean' },
    { type: 'irrigateAll' },
  ],
  3: [
    { type: 'tend', fieldId: 'upper' },
    { type: 'tend', fieldId: 'bend' },
    { type: 'tend', fieldId: 'old' },
  ],
  4: [
    { type: 'irrigateAll' },
    { type: 'tend', fieldId: 'new' },
    { type: 'fertilize', fieldId: 'upper' },
  ],
  5: [
    { type: 'harvest', fieldId: 'new' },
    { type: 'sow', fieldId: 'new', crop: 'oil' },
    { type: 'irrigateAll' },
  ],
  6: [
    { type: 'tend', fieldId: 'south' },
    { type: 'fertilize', fieldId: 'bend' },
    { type: 'fertilize', fieldId: 'old' },
  ],
  7: [
    { type: 'harvest', fieldId: 'upper' },
    { type: 'harvest', fieldId: 'bend' },
    { type: 'harvest', fieldId: 'old' },
  ],
  8: [
    { type: 'harvest', fieldId: 'south' },
    { type: 'tend', fieldId: 'new' },
  ],
  9: [{ type: 'harvest', fieldId: 'new' }],
  10: [],
  11: [],
  12: [],
};

// 新种路线：上堰/河湾/南坡三块麦田用金穗九号，祖屋田留百穗老种；新垦田豆青→油葵。
const FARM_NEWSEED = {
  1: [
    { type: 'sow', fieldId: 'upper', crop: 'wheat', seed: 'new' },
    { type: 'sow', fieldId: 'bend', crop: 'wheat', seed: 'new' },
    { type: 'sow', fieldId: 'old', crop: 'wheat', seed: 'old' },
  ],
  2: [
    { type: 'sow', fieldId: 'south', crop: 'wheat', seed: 'new' },
    { type: 'sow', fieldId: 'new', crop: 'bean' },
    { type: 'irrigateAll' },
  ],
  3: [
    { type: 'tend', fieldId: 'upper' },
    { type: 'tend', fieldId: 'bend' },
    { type: 'tend', fieldId: 'old' },
  ],
  4: [
    { type: 'irrigateAll' },
    { type: 'tend', fieldId: 'new' },
    { type: 'fertilize', fieldId: 'upper' },
  ],
  5: [
    { type: 'harvest', fieldId: 'new' },
    { type: 'sow', fieldId: 'new', crop: 'oil' },
    { type: 'irrigateAll' },
  ],
  6: [
    { type: 'tend', fieldId: 'south' },
    { type: 'fertilize', fieldId: 'bend' },
    { type: 'fertilize', fieldId: 'old' },
  ],
  7: [
    { type: 'harvest', fieldId: 'upper' },
    { type: 'harvest', fieldId: 'bend' },
    { type: 'harvest', fieldId: 'old' },
  ],
  8: [
    { type: 'harvest', fieldId: 'south' },
    { type: 'tend', fieldId: 'new' },
  ],
  9: [{ type: 'harvest', fieldId: 'new' }],
  10: [],
  11: [],
  12: [],
};

const HEART_GOLD = ['ma', 'ma', 'tuan', 'jie', 'gu', 'ma', 'shu', 'tuan', 'jie', 'ma', 'ma', 'tuan'];
const HEART_AFTERGLOW = ['ma', 'ma', 'tuan', 'jie', 'gu', 'ma', 'shu', 'tuan', 'jie', 'ma', 'council', 'hall'];
const HEART_NEWSEED = ['ma', 'ma', 'tuan', 'jie', 'gu', 'ma', 'shu', 'tuan', 'jie', 'ma', 'council', 'hall'];
const HEART_FULLGRANARY = ['ma', 'tuan', 'council', 'hall', 'shu', 'council', 'hall', 'shu', 'council', 'hall', 'shu', 'council'];
const HEART_COLD = ['council', 'shu', 'hall', 'council', 'shu', 'hall', 'council', 'shu', 'hall', 'council', 'shu', 'hall'];

// 每条路线的旬首选择。函数形式可用 state 做分支。
const CHOICES_WARM = {
  1: 'oldway', 2: 'canalPlan', 3: 'both', 4: 'truth', 5: 'coop', 6: 'talk', 7: 'feast',
  8: (s) => (s.macro.crisis > 0 ? 'stand' : 'seedReserve'),
  9: 'talk', 10: (s) => (s.border.war ? 'cease' : 'storedWell'),
  11: (s) => (s.border.war ? 'bringHome' : 'seedBook'), 12: 'common',
};

const SCENARIOS = [
  {
    id: 'everlight', expect: 'everlight', title: '万穗长明',
    note: '温暖选择 + 老种 + 共仓 + 全家人的灯；粮足、债轻、边靖稳。',
    choices: CHOICES_WARM, hearts: HEART_GOLD, farm: FARM_GOLDEN,
  },
  {
    id: 'newseed', expect: 'newseed', title: '新种之年',
    note: '试种金穗九号，三块新种麦 + 祖屋老种；家里也没冷下来。',
    choices: { ...CHOICES_WARM, 3: 'trial' }, hearts: HEART_NEWSEED, farm: FARM_NEWSEED,
    beforeActions: { 1: [{ op: 'buyNewSeed', qty: 12 }], 2: [{ op: 'buyNewSeed', qty: 4 }] },
  },
  {
    id: 'fullgranary', expect: 'fullgranary', title: '满仓不暖',
    note: '田种得极好，心却大多放在乡里与账上；谷满仓，灶边安静。',
    choices: CHOICES_WARM, hearts: HEART_FULLGRANARY, farm: FARM_GOLDEN,
  },
  {
    id: 'sharedbowl', expect: 'sharedbowl', title: '荒年有义',
    note: '签了青穗契、硬了雾岭的牛，金潮轻变盘；但灯下有人、乡里有人，一起把碗端住。',
    choices: { ...CHOICES_WARM, 4: 'roll', 5: 'forward', 6: 'kind', 7: 'oldRite', 8: (s) => (s.macro.crisis > 0 ? 'porridge' : 'seedReserve'), 9: 'talk' },
    hearts: HEART_GOLD, farm: FARM_GOLDEN,
  },
  {
    id: 'homeward', expect: 'homeward', title: '归犁',
    note: '雾岭起火，守望骑上岭；第七夜选择停火，水与麦种送过岭去。',
    choices: { ...CHOICES_WARM, 6: 'hard', 9: 'watch', 10: 'cease', 11: 'seedBook', 12: 'common' },
    hearts: HEART_GOLD, farm: FARM_GOLDEN,
  },
  {
    id: 'war', expect: 'war', title: '雾岭烽穗',
    note: '一步不让，火把一路烧到岁终；守望骑没回来，谷生的信压在枕下。',
    choices: { ...CHOICES_WARM, 6: 'hard', 9: 'watch', 10: 'hold', 11: 'lastNight', 12: 'common' },
    hearts: HEART_GOLD, farm: FARM_GOLDEN,
  },
  {
    id: 'bubble', expect: 'bubble', title: '金潮泡沫',
    note: '借青苗钱、押青穗契、拍丰年片，风险烧到 78，深变盘；债压过百，金潮吞人。',
    choices: { ...CHOICES_WARM, 4: 'roll', 5: 'forward', 6: 'hard', 7: 'ad', 8: 'loan', 9: 'talk', 10: 'storedWell', 11: 'seedBook', 12: 'common' },
    hearts: HEART_GOLD, farm: FARM_GOLDEN, beforeTurn: { 1: [{ op: 'borrow', amount: 40 }] },
  },
  {
    id: 'emptyhearth', expect: 'emptyhearth', title: '空灶',
    note: '田照种，账照算，灯却从没往灶边挪一挪；家火一路凉到 38 以下。',
    choices: { 1: 'ledger', 2: 'respectBook', 3: 'trial', 4: 'roll', 5: 'forward', 6: 'hard', 7: 'ad', 8: (s) => (s.macro.crisis > 0 ? 'stand' : 'seedReserve'), 9: 'talk', 10: 'winterTrade', 11: 'winterGift', 12: 'peace' },
    hearts: HEART_COLD, farm: FARM_GOLDEN,
  },
  {
    id: 'afterglow', expect: 'afterglow', title: '余穗',
    note: '没变盘，也没达到万穗长明；仓里有余粮，家里差一口热乎气。不完美，但过完了。',
    choices: CHOICES_WARM, hearts: HEART_AFTERGLOW, farm: FARM_GOLDEN,
  },
];

// —— 运行器 ——
function runScenario(sc) {
  let state = createRun();
  const trace = [];
  const errors = [];

  for (let turn = 1; turn <= 12; turn++) {
    const ev = getPendingEvent(state);
    if (!ev) {
      errors.push(`第 ${turn} 候没有可处理的旬首事件`);
      break;
    }
    const pick = typeof sc.choices[turn] === 'function' ? sc.choices[turn](state) : sc.choices[turn];
    const evRes = applyEventChoice(state, ev.id, pick);
    if (!evRes.ok) {
      errors.push(`第 ${turn} 候事件 ${ev.id} 选 ${pick} 失败：${evRes.error}`);
      break;
    }
    state = evRes.state;

    // 行动前市场操作（例如买新种 / 借钱）
    for (const op of sc.beforeActions?.[turn] || []) {
      const r = applyMarketOp(state, op);
      if (!r.ok) { errors.push(`第 ${turn} 候行动前市场操作 ${op.op} 失败：${r.error}`); break; }
      state = r.state;
    }
    // 事件落定后的市场操作（如借款）
    for (const op of sc.beforeTurn?.[turn] || []) {
      const r = applyMarketOp(state, op);
      if (!r.ok) { errors.push(`第 ${turn} 候市场操作 ${op.op} 失败：${r.error}`); break; }
      state = r.state;
    }

    const actions = sc.farm?.[turn] || [];
    for (const a of actions) {
      const r = dispatch(state, a);
      if (!r.ok) {
        errors.push(`第 ${turn} 候农事 ${a.type} ${a.fieldId || ''} 失败：${r.error}`);
      } else {
        state = r.state;
      }
    }
    const heartId = sc.hearts[turn - 1];
    if (heartId && state.ap.heart > 0) {
      const r = dispatch(state, { type: 'heart', actionId: heartId });
      if (!r.ok) errors.push(`第 ${turn} 候灯下 ${heartId} 失败：${r.error}`);
      else state = r.state;
    }

    const endRes = endTurn(state);
    if (!endRes.ok) {
      errors.push(`第 ${turn} 候入夜失败：${endRes.error}`);
      break;
    }
    state = endRes.state;
    trace.push({
      turn,
      lines: endRes.ledger.lines.map((l) => `${l.label}｜${l.text}`),
      grain: Number(totalGrain(state).toFixed(1)),
      family: state.family,
      cash: state.cash,
      debt: Number(state.debt.toFixed(1)),
      risk: state.macro.crisisRisk,
      index: state.macro.grainIndex,
      peace: state.border.peace,
      war: state.border.war,
      crisis: state.macro.crisis,
      ending: state.endingId,
    });
    if (state.ended) break;
  }

  const ending = state.endingId;
  const metrics = endingMetrics(state);
  return {
    id: sc.id, expect: sc.expect, ending, title: sc.title, note: sc.note, state, trace, errors,
    metrics,
    pass: errors.length === 0 && ending === sc.expect,
  };
}

function applyMarketOp(state, op) {
  switch (op.op) {
    case 'borrow': return market.borrow(state, op.amount);
    case 'repay': return market.repay(state, op.amount);
    case 'buyNewSeed': return market.buyNewSeed(state, op.qty);
    case 'buyFertilizer': return market.buyFertilizer(state, op.qty);
    case 'buyWaterShare': return market.buyWaterShare(state, op.qty);
    case 'signForward': return market.signForward(state, op.qty);
    case 'sellCrop': return market.sellCrop(state, op.crop, op.qty);
    case 'buyCrop': return market.buyCrop(state, op.crop, op.qty);
    default: return { ok: false, error: `未知市场操作 ${op.op}` };
  }
}

const results = SCENARIOS.map(runScenario);

// —— 报告 ——
const pad = (s, n) => String(s).padEnd(n, ' ');
function hline(char = '─', n = 78) { return char.repeat(n); }
console.log('\n《金稔纪 · 万穗长明》自动试玩 · 九种年景\n' + hline());
let failures = 0;
for (const r of results) {
  const m = r.metrics;
  const mark = r.pass ? 'PASS' : 'FAIL';
  if (!r.pass) failures += 1;
  console.log(`${mark}  ${pad(r.id, 13)} → ${pad(r.ending, 12)} ${r.title}   [期望 ${r.expect}]`);
  console.log(`      仓 ${totalGrain(r.state)} 担 · 穗券 ${r.state.cash} · 债 ${Number(r.state.debt.toFixed(1))} · 家火 ${r.state.family} · 人均 ${avgBond(r.state).toFixed(1)} · 乡暖 ${r.state.village} · 乡望 ${r.state.reputation} · 边靖 ${r.state.border.peace}${r.state.border.war ? '（战中）' : ''} · 金潮 ${r.state.macro.crisis || '未变盘'} · 新种占比 ${m.newSeedShare}%`);
  if (r.errors.length) for (const e of r.errors) console.log(`      ! ${e}`);
  if (!r.pass) {
    console.log(`      TRACE:`);
    for (const t of r.trace) console.log(`        T${t.turn}: grain ${t.grain} family ${t.family} cash ${t.cash} debt ${t.debt} risk ${t.risk} idx ${t.index} peace ${t.peace} war ${t.war} crisis ${t.crisis}`);
  }
}
console.log(hline());
const reached = new Set(results.filter((r) => r.errors.length === 0).map((r) => r.ending));
const all9 = ['everlight', 'newseed', 'fullgranary', 'sharedbowl', 'homeward', 'bubble', 'war', 'emptyhearth', 'afterglow'];
console.log(`结局覆盖：${reached.size}/9（${all9.filter((id) => reached.has(id)).join(', ')}）`);
console.log(`场景通过：${results.filter((r) => r.pass).length}/${results.length}`);

if (failures) {
  console.error(`\n✗ ${failures} 个场景未通过。`);
  process.exit(1);
}
console.log('\n✓ 九种年景全部可达，且路径可复现。');
