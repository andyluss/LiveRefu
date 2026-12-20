// 时令商约 + 每更「六署采办单」。
// 商约：一种资源换灯币与信任；采办单：足额/报损/转包灰隼三种签收方式，各有代价。

import { RESOURCES } from '../content/defs.js';
import { FACTIONS } from '../content/factions.js';
import { applyEffects, clamp, pushNews } from './shared.js';

export const TRADE_TEMPLATES = {
  'vein-ore': {
    from: 'vein', title: '井口急单', desc: '深井三号的选矿槽缺料，霍砚要一批堇晶顶上夜班。现结，不问来源。',
    need: { resource: 'ore', qty: 36 }, reward: { lumen: 210, trust: { vein: 3 } },
  },
  'vein-ice': {
    from: 'vein', title: '井架防冻', desc: '北坡的升降轨结了霜，矿盟要冰晶化开液压管。灯下见货，灯下结账。',
    need: { resource: 'ice', qty: 40 }, reward: { lumen: 168, trust: { vein: 3 } },
  },
  'neon-ice': {
    from: 'neon', title: '夜场补给', desc: '不夜街的制冰机又坏了。娄绯要四十份冰晶撑过今晚的满座。',
    need: { resource: 'ice', qty: 42 }, reward: { lumen: 186, trust: { neon: 3 } },
  },
  'neon-ore': {
    from: 'neon', title: '灯牌换芯', desc: '一整条街的霓虹灯牌要换超导芯。商会要一小批堇晶，不开发票。',
    need: { resource: 'ore', qty: 26 }, reward: { lumen: 190, trust: { neon: 3 } },
  },
  'falcon-ice': {
    from: 'falcon', title: '营房口粮', desc: '灰隼营的冷却罐见底了。给夜巡的人一口冰，也算给街面买半宿安稳。',
    need: { resource: 'ice', qty: 34 }, reward: { lumen: 158, trust: { falcon: 3, authority: 1 } },
  },
  'machine-he3': {
    from: 'machine', title: '冷却液轮换', desc: '机工坞要给一批老机工换冷却液。氦三纯度不用太高，够撑过这个长夜就行。',
    need: { resource: 'he3', qty: 12 }, reward: { lumen: 190, trust: { machine: 3 } },
  },
  'machine-ice': {
    from: 'machine', title: '工友的冰',
    desc: '机工社的义体冷却池缺水了。没有大人物会替她们下单，所以单子挂到了你这里。',
    need: { resource: 'ice', qty: 36 }, reward: { lumen: 176, trust: { machine: 3 } },
  },
  'open-ore': {
    from: 'independent', title: '过境买手', desc: '一艘垣上货船在夜港停了一刻钟。船老大不问你姓什么，只要一批堇晶。',
    need: { resource: 'ore', qty: 28 }, reward: { lumen: 222, trust: {} },
  },
};

const CONTRACT_PLANS = {
  1: ['vein-ore', 'neon-ice', 'machine-he3'],
  2: ['vein-ice', 'neon-ore', 'falcon-ice'],
  3: ['vein-ore', 'neon-ice', 'machine-ice'],
  4: ['vein-ice', 'falcon-ice', 'machine-he3'],
  5: ['vein-ore', 'neon-ore', 'machine-ice'],
  6: ['vein-ice', 'neon-ice', 'machine-he3'],
  7: ['vein-ore', 'neon-ice', 'falcon-ice'],
};

// 采办单：足额 / 报损 / 转包。数字固定，方便平衡与测试。
export const PROCUREMENT_PLAN = {
  1: {
    resource: 'ore', qty: 40,
    full: { reward: { lumen: 285, trust: { authority: 5, falcon: 1 } } },
    inflate: { consume: 0.65, reward: { lumen: 232, trust: { authority: -1 } }, meters: { leverage: 7 } },
    subcontract: { reward: { lumen: 150, trust: { falcon: 4, authority: -2 } }, meters: { leverage: 5 } },
  },
  2: {
    resource: 'he3', qty: 18,
    full: { reward: { lumen: 250, trust: { authority: 5, falcon: 1 } } },
    inflate: { consume: 0.65, reward: { lumen: 202, trust: { authority: -1 } }, meters: { leverage: 7 } },
    subcontract: { reward: { lumen: 132, trust: { falcon: 4, authority: -2 } }, meters: { leverage: 5 } },
  },
  3: {
    resource: 'ore', qty: 48,
    full: { reward: { lumen: 340, trust: { authority: 5, falcon: 1 } } },
    inflate: { consume: 0.65, reward: { lumen: 278, trust: { authority: -1 } }, meters: { leverage: 7 } },
    subcontract: { reward: { lumen: 178, trust: { falcon: 4, authority: -2 } }, meters: { leverage: 5 } },
  },
  4: {
    resource: 'he3', qty: 22,
    full: { reward: { lumen: 305, trust: { authority: 5, falcon: 1 } } },
    inflate: { consume: 0.65, reward: { lumen: 250, trust: { authority: -1 } }, meters: { leverage: 7 } },
    subcontract: { reward: { lumen: 162, trust: { falcon: 4, authority: -2 } }, meters: { leverage: 5 } },
  },
  5: {
    resource: 'ore', qty: 52,
    full: { reward: { lumen: 375, trust: { authority: 5, falcon: 1 } } },
    inflate: { consume: 0.65, reward: { lumen: 305, trust: { authority: -1 } }, meters: { leverage: 7 } },
    subcontract: { reward: { lumen: 195, trust: { falcon: 4, authority: -2 } }, meters: { leverage: 5 } },
  },
  6: {
    resource: 'he3', qty: 24,
    full: { reward: { lumen: 330, trust: { authority: 5, falcon: 1 } } },
    inflate: { consume: 0.65, reward: { lumen: 270, trust: { authority: -1 } }, meters: { leverage: 7 } },
    subcontract: { reward: { lumen: 175, trust: { falcon: 4, authority: -2 } }, meters: { leverage: 5 } },
  },
  7: {
    resource: 'ore', qty: 56,
    full: { reward: { lumen: 420, trust: { authority: 5, falcon: 1 } } },
    inflate: { consume: 0.65, reward: { lumen: 342, trust: { authority: -1 } }, meters: { leverage: 7 } },
    subcontract: { reward: { lumen: 220, trust: { falcon: 4, authority: -2 } }, meters: { leverage: 5 } },
  },
};

export const PROCUREMENT_MODES = [
  { id: 'full', name: '足额交割', hint: '按单交足，六署记你一功；夜港的账面也干净。' },
  { id: 'inflate', name: '报损冲抵', hint: '只交六成五，其余写成“途耗”。灯币少拿一截，暗账多一笔。' },
  { id: 'subcontract', name: '转包灰隼', hint: '货不出归灯站，让灰隼去凑。省了材料，欠了人情，还多一张把柄。' },
];

function contractRewardScale(watch) { return 1 + 0.05 * (watch - 1); }
function scaledLumen(v, watch) { return Math.round(v * contractRewardScale(watch)); }

export function generateContracts(state, watch = state.watch) {
  const plan = CONTRACT_PLANS[watch] || CONTRACT_PLANS[1];
  const out = [];
  for (const key of plan) {
    const t = TRADE_TEMPLATES[key];
    out.push({
      id: `trade_${watch}_${key}`,
      kind: 'trade',
      watch,
      from: t.from,
      title: t.title,
      desc: t.desc,
      need: { ...t.need },
      reward: { lumen: scaledLumen(t.reward.lumen, watch), trust: { ...t.reward.trust } },
      status: 'open',
      chosenMode: null,
    });
  }
  const pp = PROCUREMENT_PLAN[watch] || PROCUREMENT_PLAN[1];
  out.push({
    id: `procure_${watch}`,
    kind: 'procure',
    watch,
    from: 'authority',
    title: `六署采办单 · ${RESOURCES[pp.resource].name}`,
    desc: `六署环防的例行采办：本更需 ${pp.qty} 单位${RESOURCES[pp.resource].name}。白珩的签收栏有三格：足额、报损、转包。你知道每一格背后是什么。`,
    need: { resource: pp.resource, qty: pp.qty },
    reward: { lumen: pp.full.reward.lumen, trust: { ...pp.full.reward.trust } },
    status: 'open',
    chosenMode: null,
    modes: pp,
  });
  state.contracts = out;
  return out;
}

export function procurementQuote(contract, mode) {
  if (!contract || contract.kind !== 'procure' || !contract.modes) return null;
  const p = contract.modes;
  const base = contract.modes;
  // 注意：p.inflate 里也有一个 consume 字段（比例 0.65），必须先展开再覆盖成实际数量。
  if (mode === 'full') return { ...p.full, consume: base.qty };
  if (mode === 'inflate') return { ...p.inflate, consume: Math.ceil(base.qty * p.inflate.consume) };
  if (mode === 'subcontract') return { ...p.subcontract, consume: 0 };
  return null;
}

/**
 * 履约。procure 需 opts.mode ∈ full|inflate|subcontract。
 * 返回 { ok, message, contract? }；不会抛出异常给 UI。
 */
export function fulfillContract(state, contractId, opts = {}) {
  const c = state.contracts.find((x) => x.id === contractId);
  if (!c) return { ok: false, message: '没有这张商约。' };
  if (c.status !== 'open') return { ok: false, message: '这张商约已经结清或过期了。' };
  if (c.kind === 'trade') {
    const res = c.need.resource;
    if (state.resources[res] + 1e-6 < c.need.qty) {
      return { ok: false, message: `${RESOURCES[res].name}不足：还差 ${Math.ceil(c.need.qty - state.resources[res])}。` };
    }
    state.resources[res] = Math.max(0, state.resources[res] - c.need.qty);
    state.stats.contractsDone += 1;
    state.stats.contractRevenue = (state.stats.contractRevenue || 0) + c.reward.lumen;
    applyEffects(state, { res: { lumen: c.reward.lumen }, trust: c.reward.trust }, `商约：${c.title}`);
    c.status = 'done';
    c.chosenMode = 'trade';
    c.doneAt = state.elapsed;
    pushNews(state, 'wire', `〔商约结清〕${c.title}：交付 ${c.need.qty} ${RESOURCES[res].name}，入账 ${c.reward.lumen} 灯币。`, { kind: 'contract' });
    return { ok: true, message: `已交付 ${c.need.qty} ${RESOURCES[res].name}，入账 ${c.reward.lumen} 灯币。`, contract: c };
  }
  if (c.kind === 'procure') {
    const mode = opts.mode || 'full';
    const q = procurementQuote(c, mode);
    if (!q) return { ok: false, message: '未知的签收方式。' };
    const res = c.need.resource;
    if (q.consume > 0 && state.resources[res] + 1e-6 < q.consume) {
      return { ok: false, message: `${RESOURCES[res].name}不足：这种方式需要 ${q.consume}。` };
    }
    if (q.consume > 0) state.resources[res] = Math.max(0, state.resources[res] - q.consume);
    state.stats.contractsDone += 1;
    state.stats.contractRevenue = (state.stats.contractRevenue || 0) + q.reward.lumen;
    const effects = { res: { lumen: q.reward.lumen }, trust: q.reward.trust || {} };
    if (q.meters) effects.meters = q.meters;
    applyEffects(state, effects, `采办：${mode}`);
    c.status = 'done';
    c.chosenMode = mode;
    c.doneAt = state.elapsed;
    const modeLabel = { full: '足额交割', inflate: '报损冲抵', subcontract: '转包灰隼' }[mode];
    const text = {
      full: `〔六署回执〕采办单足额入库。白珩在回执上盖了章：“账面干净。”`,
      inflate: `〔六署回执〕采办单记为“途耗”。灯币少了一截，暗账上多了一行谁也没看见的小字。`,
      subcontract: `〔六署回执〕货由灰隼代交。岑隼收了尾款，白珩在备注栏多看了一眼。`,
    }[mode];
    pushNews(state, 'wire', text, { kind: 'procure' });
    return { ok: true, message: `${modeLabel}：入账 ${q.reward.lumen} 灯币。`, contract: c };
  }
  return { ok: false, message: '未知的合约类型。' };
}

/** 更末结算：未完成的商约作废；采办单逾期会掉六署/灰隼信任。 */
export function expireContracts(state) {
  const report = { expired: 0, procurementMissed: false, trust: {} };
  for (const c of state.contracts) {
    if (c.status !== 'open') continue;
    c.status = 'expired';
    report.expired += 1;
    if (c.kind === 'procure') {
      report.procurementMissed = true;
      state.trust.authority = clamp(state.trust.authority - 4, 0, 100);
      state.trust.falcon = clamp(state.trust.falcon - 1, 0, 100);
      report.trust.authority = (report.trust.authority || 0) - 4;
      report.trust.falcon = (report.trust.falcon || 0) - 1;
      pushNews(state, 'wire', `〔逾期〕六署采办单过了签收时点。白珩把单子压进文件夹：“下次别让我等。”`, { tone: 'bad' });
    } else if (c.from && c.from !== 'independent' && FACTIONS[c.from]) {
      state.trust[c.from] = clamp(state.trust[c.from] - 1, 0, 100);
      report.trust[c.from] = (report.trust[c.from] || 0) - 1;
    }
  }
  return report;
}
