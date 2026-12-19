// 金稔纪 · 万穗长明 — 金桥墟：现货、农资、青苗贷、青穗契与义仓
// 所有公开操作返回 { ok, state, message, summary?, ... }；不修改入参 state。
// 需要批量结算时，使用 *ToDraft 的内部函数（只供 engine / events 调用）。

import { CROPS, CROP_ORDER, GAME } from '../content/world.js';
import { clone, round1, clamp, logHistory } from './rules.js';
import {
  priceOf, buyPriceOf, forwardPriceOf, debtPressure, diffSummary,
} from './selectors.js';

function fail(error) {
  return { ok: false, error, state: null };
}

function done(before, state, message, extra = {}) {
  return { ok: true, state, message, summary: diffSummary(before, state), ...extra };
}

function guardMarket(state) {
  if (!state) return '没有可用的存档。';
  if (state.ended) return '这一年已经收尾了，墟市也收了秤。';
  return null;
}

function cleanQty(qty) {
  const n = Number(qty);
  if (!Number.isFinite(n) || n <= 0) return null;
  return round1(n);
}

export function sellCrop(state, cropId, qty) {
  if (!CROPS[cropId]) return fail('没有这种粮。');
  const q = cleanQty(qty);
  if (!q) return fail('卖出的数量要大于 0。');
  if ((state.inventory[cropId] || 0) + 1e-9 < q) return fail(`仓里的${CROPS[cropId].name}不够 ${q} 担。`);
  const before = clone(state);
  const draft = clone(state);
  const r = autoSellToDraft(draft, cropId, q);
  if (!r.qty) return fail('没有可卖的粮。');
  logHistory(draft, {
    kind: 'market', title: '墟市卖粮',
    text: `在金桥墟卖出${CROPS[cropId].name} ${r.qty} 担，按 ${r.price} 券/担，入账 ${r.revenue} 券。`,
  });
  return done(before, draft, `卖出${CROPS[cropId].name} ${r.qty} 担，入账 ${r.revenue} 券。`);
}

export function autoSellToDraft(draft, cropId, qty) {
  const avail = draft.inventory[cropId] || 0;
  const actual = round1(Math.min(Number(qty) || 0, avail));
  if (actual <= 0) return { qty: 0, revenue: 0, price: priceOf(draft, cropId), cropId };
  const price = priceOf(draft, cropId);
  const revenue = Math.round(actual * price);
  draft.inventory[cropId] = round1(avail - actual);
  draft.cash += revenue;
  draft.stats.soldQty = round1((draft.stats.soldQty || 0) + actual);
  draft.stats.soldRevenue = (draft.stats.soldRevenue || 0) + revenue;
  return { qty: actual, revenue, price, cropId };
}

export function buyCrop(state, cropId, qty) {
  if (!CROPS[cropId]) return fail('没有这种粮。');
  const q = cleanQty(qty);
  if (!q) return fail('买入的数量要大于 0。');
  const unit = buyPriceOf(state, cropId);
  const cost = Math.round(q * unit);
  if (state.cash < cost) return fail(`买 ${q} 担${CROPS[cropId].name}要 ${cost} 券，穗券不够。`);
  const before = clone(state);
  const draft = clone(state);
  draft.cash -= cost;
  draft.inventory[cropId] = round1((draft.inventory[cropId] || 0) + q);
  draft.stats.boughtQty = round1((draft.stats.boughtQty || 0) + q);
  draft.stats.boughtSpent = (draft.stats.boughtSpent || 0) + cost;
  logHistory(draft, {
    kind: 'market', title: '墟市买粮',
    text: `在金桥墟买进${CROPS[cropId].name} ${q} 担，按 ${unit} 券/担，付出 ${cost} 券。`,
  });
  return done(before, draft, `买入${CROPS[cropId].name} ${q} 担，付出 ${cost} 券。`);
}

export function buyNewSeed(state, qty) {
  const q = Math.round(Number(qty));
  if (!Number.isInteger(q) || q <= 0) return fail('新种要按整数升买。');
  if (state.newSeed + q > 40) return fail('种柜放不下了（金穗九号最多存 40 升）。');
  const cost = Math.round(q * GAME.newSeedPrice * 10) / 10;
  if (state.cash < cost) return fail(`买 ${q} 升金穗九号要 ${cost} 券，穗券不够。`);
  const before = clone(state);
  const draft = clone(state);
  draft.cash = round1(draft.cash - cost);
  draft.newSeed += q;
  logHistory(draft, { kind: 'market', title: '农资铺', text: `买入金穗九号 ${q} 升，付出 ${cost} 券。` });
  return done(before, draft, `买入金穗九号 ${q} 升，付出 ${cost} 券。`);
}

export function buyFertilizer(state, qty) {
  const q = Math.round(Number(qty));
  if (!Number.isInteger(q) || q <= 0) return fail('灶肥要按整数单位买。');
  if (state.fertilizer + q > 30) return fail('肥棚堆不下了（灶肥最多存 30 单位）。');
  const cost = q * GAME.fertilizerPrice;
  if (state.cash < cost) return fail(`买 ${q} 单位灶肥要 ${cost} 券，穗券不够。`);
  const before = clone(state);
  const draft = clone(state);
  draft.cash -= cost;
  draft.fertilizer += q;
  logHistory(draft, { kind: 'market', title: '农资铺', text: `买入灶肥 ${q} 单位，付出 ${cost} 券。` });
  return done(before, draft, `买入灶肥 ${q} 单位，付出 ${cost} 券。`);
}

export function buyWaterShare(state, qty = 1) {
  const q = Math.round(Number(qty));
  if (!Number.isInteger(q) || q <= 0) return fail('水筹要按整数筹买。');
  if (state.waterShares + q > 8) return fail('水簿上最多只能挂 8 筹水。');
  const cost = q * GAME.waterShareCost;
  if (state.cash < cost) return fail(`买 ${q} 筹水要 ${cost} 券，穗券不够。`);
  const before = clone(state);
  const draft = clone(state);
  draft.cash -= cost;
  draft.waterShares += q;
  logHistory(draft, { kind: 'market', title: '渠社买水', text: `向云渠工社买水 ${q} 筹，付出 ${cost} 券。` });
  return done(before, draft, `向渠社买水 ${q} 筹，付出 ${cost} 券。`);
}

export function borrow(state, amount) {
  const a = Math.round(Number(amount));
  if (!Number.isInteger(a) || a <= 0) return fail('借钱的数目要大于 0。');
  if (state.debt + a > GAME.debtCap + 1e-9) {
    return fail(`粜行只肯借到欠债 ${GAME.debtCap} 券的上限；你现在已欠 ${round1(state.debt)} 券。`);
  }
  const before = clone(state);
  const draft = clone(state);
  draft.cash += a;
  draft.debt = round1(draft.debt + a);
  draft.stats.borrowed = (draft.stats.borrowed || 0) + a;
  logHistory(draft, { kind: 'market', title: '青苗贷', text: `向金穗粜行借青苗钱 ${a} 券；每候按当前欠款计 1.5% 利息。` });
  return done(before, draft, `借到青苗钱 ${a} 券。每候利息 1.5%。`);
}

export function repay(state, amount) {
  const a = Number(amount);
  if (!Number.isFinite(a) || a <= 0) return fail('还钱的数目要大于 0。');
  if (state.debt <= 0) return fail('账上已经没有欠债了。');
  if (state.cash <= 0) return fail('穗券不够，先卖点粮吧。');
  const pay = round1(Math.min(a, state.debt, state.cash));
  if (pay <= 0) return fail('还不了。');
  const before = clone(state);
  const draft = clone(state);
  draft.cash = round1(draft.cash - pay);
  draft.debt = round1(draft.debt - pay);
  draft.stats.repaid = round1((draft.stats.repaid || 0) + pay);
  logHistory(draft, { kind: 'market', title: '还青苗贷', text: `还给金穗粜行 ${pay} 券，账上还剩 ${draft.debt} 券。` });
  return done(before, draft, `还了 ${pay} 券，账上还剩 ${draft.debt} 券。`);
}

/** 市场签青穗契：第 1–7 候，10 担为一档；每 10 担令金潮风险 +2。 */
export function signForward(state, qty) {
  const q = Math.round(Number(qty));
  if (!Number.isInteger(q) || q <= 0) return fail('青穗契要按整数担签。');
  if (state.turn > 7) return fail('青穗契已经在第 7 候封簿，等第 9 候交割吧。');
  const price = forwardPriceOf(state);
  if (price == null) return fail('现在没有青穗契的价。');
  const existing = state.contracts.filter((c) => !c.settled && c.source === 'market');
  const existingQty = existing.reduce((s, c) => s + c.qty, 0);
  if (existingQty + q > GAME.forwardMax) {
    return fail(`在墟市最多签 ${GAME.forwardMax} 担青穗契；你已签 ${existingQty} 担。`);
  }
  const before = clone(state);
  const draft = clone(state);
  const c = addForwardToDraft(draft, q, { source: 'market' });
  draft.macro.crisisRisk = clamp(draft.macro.crisisRisk + Math.ceil(q / 10) * 2, 0, 100);
  logHistory(draft, {
    kind: 'market', title: '签青穗契',
    text: `与金穗粜行签下 ${q} 担青穗契，锁价 ${c.price} 券/担；先领定金 ${c.advance} 券，第 9 候入夜交割。`,
  });
  return done(before, draft, `签下 ${q} 担青穗契 @ ${c.price} 券/担，定金 ${c.advance} 券入账。金潮风险 +${Math.ceil(q / 10) * 2}。`, { contract: c });
}

export function addForwardToDraft(draft, qty, { source = 'event' } = {}) {
  const q = Math.round(Number(qty));
  const price = forwardPriceOf(draft) ?? round1(CROPS.wheat.basePrice * draft.macro.grainIndex / 100);
  const advance = Math.round(q * price * GAME.forwardAdvanceRate);
  const contract = {
    id: `fwd-${draft.contracts.length + 1}`,
    qty: q,
    price,
    advance,
    signedTurn: draft.turn,
    dueTurn: 9,
    settled: false,
    source,
  };
  draft.contracts.push(contract);
  draft.cash = round1(draft.cash + advance);
  draft.flags.forward = true;
  return contract;
}

/** 捐 2 担金穗麦（或 2 的整数倍）入义仓：+reserve、乡望/灶议/乡暖、降金潮风险。 */
export function donateGrain(state, qty = 2) {
  const q = cleanQty(qty);
  if (!q || q < 2) return fail('至少捐 2 担金穗麦。');
  if ((state.inventory.wheat || 0) + 1e-9 < q) return fail(`仓里的金穗麦不够 ${q} 担。`);
  const units = Math.floor(q / 2);
  const before = clone(state);
  const draft = clone(state);
  draft.inventory.wheat = round1(draft.inventory.wheat - q);
  draft.macro.reserve = round1(draft.macro.reserve + q);
  draft.reputation = clamp(draft.reputation + units, 0, 100);
  draft.factions.council = clamp(draft.factions.council + units, 0, 100);
  draft.village = clamp(draft.village + units, 0, 100);
  draft.macro.crisisRisk = clamp(draft.macro.crisisRisk - 2 * units, 0, 100);
  draft.stats.donations = round1((draft.stats.donations || 0) + q);
  logHistory(draft, {
    kind: 'market', title: '义仓捐粮',
    text: `把 ${q} 担金穗麦送进百灶义仓，义仓现有 ${draft.macro.reserve} 担。`,
  });
  return done(before, draft, `捐 ${q} 担金穗麦入义仓。乡望 +${units}、灶议 +${units}、乡暖 +${units}、金潮风险 −${2 * units}。`);
}

/**
 * 第 9 候入夜时结算所有未交割青穗契。
 * 自己仓里的麦先交；不足部分按当日市价 ×1.08 补买，现金不够则记入欠账。
 * 直接修改 draft，并向 ledger.lines 添条目；返回结算摘要。
 */
export function settleForwardContracts(draft, ledger) {
  const open = draft.contracts.filter((c) => !c.settled && c.dueTurn <= draft.turn);
  const results = [];
  for (const c of open) {
    const gross = Math.round(c.qty * c.price);
    const due = gross - c.advance;
    const stock = draft.inventory.wheat || 0;
    const own = round1(Math.min(stock, c.qty));
    const shortfall = round1(c.qty - own);
    draft.inventory.wheat = round1(stock - own);
    draft.cash = round1(draft.cash + due);
    let buyCost = 0;
    let deficit = 0;
    if (shortfall > 0) {
      const spot = buyPriceOf(draft, 'wheat');
      buyCost = Math.round(shortfall * spot);
      if (draft.cash >= buyCost) {
        draft.cash = round1(draft.cash - buyCost);
      } else {
        deficit = round1(buyCost - draft.cash);
        draft.cash = 0;
        draft.debt = round1(draft.debt + deficit);
      }
    }
    c.settled = true;
    c.settledTurn = draft.turn;
    c.deliveredOwn = own;
    c.shortfall = shortfall;
    draft.stats.forwardDelivered = round1((draft.stats.forwardDelivered || 0) + c.qty);
    draft.stats.forwardIncome = (draft.stats.forwardIncome || 0) + gross;

    let text = `青穗契交割：${c.qty} 担金穗麦，锁价 ${c.price} 券/担，共 ${gross} 券（已预支 ${c.advance} 券，补收 ${due} 券）。`;
    if (shortfall > 0) {
      text += ` 自家仓里只凑出 ${own} 担，不足 ${shortfall} 担按市价补买，花 ${buyCost} 券`;
      text += deficit > 0 ? `，其中 ${deficit} 券转成了欠账。` : '。';
    }
    results.push({ contract: c, gross, due, own, shortfall, buyCost, deficit, text });
    if (ledger?.lines) {
      ledger.lines.push({ tone: shortfall > 0 ? 'warn' : 'good', label: '粮契', text });
    }
    logHistory(draft, { kind: 'market', title: '青穗契交割', text });
  }
  return results;
}

export function outstandingForward(state) {
  return state.contracts.filter((c) => !c.settled);
}

export function forwardQty(state) {
  return outstandingForward(state).reduce((s, c) => s + c.qty, 0);
}

export { debtPressure };
