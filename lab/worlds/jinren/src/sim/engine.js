// 金稔纪 · 万穗长明 — 核心模拟引擎
// 所有公开操作是纯函数：state in → 新 state out；可 deep-clone、可序列化、可在 Node 中跑完整一年。
// 行动：sowField / irrigateAll / irrigateField / tendField / fertilizeField / harvestField / doHeart / endTurn
// 市场：见 sim/market.js；事件：见 sim/events.js；结局：见 sim/ending.js。

import {
  CROPS, CROP_ORDER, FIELD_BY_ID, FIELDS, GAME, TURN_BY_NO, WEATHER,
  HEART_ACTIONS, HEART_BY_ID,
} from '../content/world.js';
import { getHeartScene } from '../content/heart.js';
import {
  clone, round1, clamp, seedLotsForField, createInitialFields, logHistory,
  currentTurnMeta, currentWeather, nextTurnMeta, DEFAULT_FIELD_CARE,
} from './rules.js';
import {
  canSowCrop, getFieldActions, getGateAction, getBulletins, diffSummary,
  projectedYield, buyPriceOf, totalGrain,
} from './selectors.js';
import {
  settleForwardContracts,
} from './market.js';
import { startWarInDraft, applyEffectsToDraft, applyEventChoice, getPendingEvent } from './events.js';
import { resolveEnding } from './ending.js';

// —— 新开一年 ——
export function createRun() {
  const state = {
    version: 1,
    turn: 1,
    ended: false,
    endingId: null,
    ap: { work: GAME.workPerTurn, heart: GAME.heartPerTurn },
    fields: createInitialFields(),
    inventory: { wheat: 5, sorghum: 0, oil: 0.6, bean: 1.8, flax: 0 },
    cash: GAME.initialCash,
    debt: GAME.initialDebt,
    oldSeed: GAME.initialOldSeed,
    newSeed: 0,
    fertilizer: GAME.initialFertilizer,
    waterShares: GAME.initialWaterShares,
    macro: {
      grainIndex: GAME.initialGrainIndex,
      crisisRisk: GAME.initialCrisisRisk,
      crisis: 0,
      reserve: GAME.initialReserve,
    },
    family: 64,
    reputation: 50,
    village: 55,
    border: { peace: 54, war: false },
    bonds: { ma: 68, jie: 62, jiu: 56, gu: 58, shu: 66, tuan: 74 },
    factions: { council: 52, canal: 50, guild: 48, watch: 52, seed: 52 },
    flags: {},
    contracts: [],
    seenEvents: [],
    heartCounts: Object.fromEntries(HEART_ACTIONS.map((h) => [h.id, 0])),
    stats: {
      harvested: { wheat: 0, sorghum: 0, oil: 0, bean: 0, flax: 0 },
      harvestCount: 0,
      oldSeedArea: 0,
      newSeedArea: 0,
      farmActions: 0,
      heartActions: 0,
      waterOpened: 0,
      soldQty: 0,
      soldRevenue: 0,
      boughtQty: 0,
      boughtSpent: 0,
      borrowed: 0,
      repaid: 0,
      donations: 0,
      warTurns: 0,
      seedSaved: 0,
      forwardDelivered: 0,
      forwardIncome: 0,
    },
    history: [],
  };
  logHistory(state, {
    kind: 'note', title: '开犁',
    text: '归禾历 312 年，金潮之年。长明灶的灶印交到你手里：六口人，五块田，一渠活水。',
  });
  return state;
}

function fail(message) {
  return { ok: false, error: message };
}

function success(before, draft, message, extra = {}) {
  return { ok: true, state: draft, message, summary: diffSummary(before, draft), ...extra };
}

function getField(draft, fieldId) {
  return draft.fields.find((f) => f.id === fieldId) || null;
}

function resetFieldForFallow(f) {
  f.crop = null;
  f.progress = 0;
  f.care = DEFAULT_FIELD_CARE;
  f.stress = 0;
  f.ripeTurns = 0;
  f.seed = null;
  f.sownTurn = null;
  f.fertilizedTurn = null;
  f.tendedTurn = null;
}

function ensureCanAct(state) {
  if (!state) return '没有可用的存档。';
  if (state.ended) return '这一年已经收尾了。';
  if (!state.fields || state.fields.length !== FIELDS.length) return '这份存档不完整，请重新开一年。';
  return null;
}

// ———————————————————————— 田事 ————————————————————————

export function sowField(state, fieldId, { crop: cropId, seed = 'old' } = {}) {
  const can = canSowCrop(state, fieldId, cropId, seed);
  if (!can.ok) return fail(can.reason);
  const def = FIELD_BY_ID[fieldId];
  const crop = CROPS[cropId];
  const before = clone(state);
  const draft = clone(state);
  const f = getField(draft, fieldId);
  let seedDesc = '';
  let seedCost = 0;
  if (crop.seedKind === 'wheat') {
    const lots = seedLotsForField(fieldId);
    if (seed === 'new') {
      draft.newSeed -= lots;
      draft.stats.newSeedArea = round1(draft.stats.newSeedArea + def.area);
      seedDesc = `金穗九号 ${lots} 升`;
    } else {
      draft.oldSeed -= lots;
      draft.stats.oldSeedArea = round1(draft.stats.oldSeedArea + def.area);
      seedDesc = `百穗老种 ${lots} 升`;
    }
    f.seed = seed;
  } else {
    seedCost = round1(crop.seedCostPerMu * def.area);
    draft.cash = round1(draft.cash - seedCost);
    f.seed = 'bought';
    seedDesc = `买种 ${seedCost} 券`;
  }
  f.crop = cropId;
  f.progress = 0;
  f.care = DEFAULT_FIELD_CARE;
  f.stress = 0;
  f.ripeTurns = 0;
  f.sownTurn = draft.turn;
  f.tendedTurn = null;
  draft.ap.work -= 1;
  draft.stats.farmActions += 1;
  const message = `在${def.name}播下${crop.name}（${seedDesc}）。`;
  logHistory(draft, { kind: 'farm', title: '播种', text: message });
  return success(before, draft, message);
}

export function irrigateAll(state) {
  const gate = getGateAction(state);
  if (!gate.enabled) return fail(gate.reason);
  const before = clone(state);
  const draft = clone(state);
  draft.ap.work -= 1;
  draft.cash = round1(draft.cash - GAME.canalFee);
  draft.waterShares -= 1;
  let upperGain = 0;
  for (const f of draft.fields) {
    const def = FIELD_BY_ID[f.id];
    const gain = 24 + (def.traitKey === 'waterHead' ? 3 : 0);
    if (def.traitKey === 'waterHead') upperGain = gain;
    f.moisture = round1(clamp(f.moisture + gain, 0, 100));
  }
  draft.stats.waterOpened += 1;
  draft.stats.farmActions += 1;
  const message = `开闸轮灌：全田墒情 +24${upperGain ? '（上堰田 +27）' : ''}，用了 1 筹水、${GAME.canalFee} 券。`;
  logHistory(draft, { kind: 'farm', title: '开闸轮灌', text: message });
  return success(before, draft, message);
}

export function irrigateField(state, fieldId) {
  const f0 = state?.fields?.find((x) => x.id === fieldId);
  if (!f0) return fail('没有这块田。');
  const actions = getFieldActions(state, fieldId);
  if (!actions.irrigateField.enabled) return fail(actions.irrigateField.reason);
  const def = FIELD_BY_ID[fieldId];
  const before = clone(state);
  const draft = clone(state);
  const f = getField(draft, fieldId);
  draft.ap.work -= 1;
  draft.cash = round1(draft.cash - 3);
  f.moisture = round1(clamp(f.moisture + 20, 0, 100));
  draft.stats.farmActions += 1;
  const message = `单田补灌：${def.name}墒情 +20，花了 3 券。`;
  logHistory(draft, { kind: 'farm', title: '单田补灌', text: message });
  return success(before, draft, message);
}

export function tendField(state, fieldId) {
  const f0 = state?.fields?.find((x) => x.id === fieldId);
  if (!f0) return fail('没有这块田。');
  const actions = getFieldActions(state, fieldId);
  if (!actions.tend.enabled) return fail(actions.tend.reason);
  const def = FIELD_BY_ID[fieldId];
  const before = clone(state);
  const draft = clone(state);
  const f = getField(draft, fieldId);
  draft.ap.work -= 1;
  f.care = clamp(f.care + 24, 0, 100);
  f.tendedTurn = draft.turn;
  draft.stats.farmActions += 1;
  const message = `巡田：${def.name}的草情 +24，现在 ${f.care}。`;
  logHistory(draft, { kind: 'farm', title: '巡田', text: message });
  return success(before, draft, message);
}

export function fertilizeField(state, fieldId) {
  const f0 = state?.fields?.find((x) => x.id === fieldId);
  if (!f0) return fail('没有这块田。');
  const actions = getFieldActions(state, fieldId);
  if (!actions.fertilize.enabled) return fail(actions.fertilize.reason);
  const def = FIELD_BY_ID[fieldId];
  const before = clone(state);
  const draft = clone(state);
  const f = getField(draft, fieldId);
  const gain = 12 + (def.traitKey === 'redEarth' ? 5 : 0);
  draft.ap.work -= 1;
  draft.fertilizer -= 3;
  f.fertility = clamp(f.fertility + gain, 0, 100);
  f.fertilizedTurn = draft.turn;
  draft.stats.farmActions += 1;
  const message = `追肥：${def.name}地力 +${gain}（灶肥 −3），现在 ${f.fertility}。`;
  logHistory(draft, { kind: 'farm', title: '追肥', text: message });
  return success(before, draft, message);
}

export function harvestField(state, fieldId) {
  const f0 = state?.fields?.find((x) => x.id === fieldId);
  if (!f0) return fail('没有这块田。');
  const actions = getFieldActions(state, fieldId);
  if (!actions.harvest.enabled) return fail(actions.harvest.reason);
  const def = FIELD_BY_ID[fieldId];
  const crop = CROPS[f0.crop];
  const yieldAmt = projectedYield(state, f0);
  if (!(yieldAmt > 0)) return fail('这一块田里没有可收的粮。');
  const before = clone(state);
  const draft = clone(state);
  const f = getField(draft, fieldId);
  draft.ap.work -= 1;
  draft.inventory[f.crop] = round1((draft.inventory[f.crop] || 0) + yieldAmt);
  draft.stats.harvested[f.crop] = round1((draft.stats.harvested[f.crop] || 0) + yieldAmt);
  draft.stats.harvestCount += 1;
  draft.stats.farmActions += 1;
  let extra = '';
  if (f.crop === 'wheat' && f.seed === 'old') {
    const lots = Math.min(40 - draft.oldSeed, seedLotsForField(fieldId));
    if (lots > 0) {
      draft.oldSeed += lots;
      draft.stats.seedSaved += lots;
      extra += ` 留百穗老种 ${lots} 升。`;
    }
  }
  const overripe = f.ripeTurns || 0;
  if (overripe > 0) extra += ' 晚收了，穗子落了一些。';
  if (crop.soilCost < 0) extra += ` 地力 +${-crop.soilCost}。`;
  else extra += ` 地力 −${crop.soilCost}。`;
  f.fertility = clamp(f.fertility - crop.soilCost, 0, 100);
  resetFieldForFallow(f);
  const message = `开镰：${def.name}的${crop.name}入仓 ${yieldAmt} 担。${extra.trim()}`;
  logHistory(draft, { kind: 'farm', title: '开镰', text: message });
  return success(before, draft, message, { yield: yieldAmt, crop: crop.id, fieldId });
}

// ———————————————————————— 灯下 ————————————————————————

export function doHeart(state, actionId) {
  const broke = ensureCanAct(state);
  if (broke) return fail(broke);
  const action = HEART_BY_ID[actionId];
  if (!action) return fail('没有这一种灯下安排。');
  if ((state.ap?.heart || 0) < 1) return fail('本候的灯已经点过了。');
  const before = clone(state);
  const draft = clone(state);
  const { moistureAll = 0, ...effects } = action.effects || {};
  try {
    applyEffectsToDraft(draft, effects);
    if (moistureAll) {
      for (const f of draft.fields) f.moisture = round1(clamp(f.moisture + moistureAll, 0, 100));
    }
  } catch (err) {
    return fail(`灯下的事没有算清：${err.message}`);
  }
  draft.ap.heart -= 1;
  draft.heartCounts[actionId] = (draft.heartCounts[actionId] || 0) + 1;
  draft.stats.heartActions += 1;
  let scene = null;
  try { scene = getHeartScene(actionId, draft); } catch (err) { scene = null; }
  if (!scene || !Array.isArray(scene.paras)) {
    scene = { title: action.title, paras: [action.desc], quote: null };
  }
  logHistory(draft, {
    kind: 'heart', title: `灯下 · ${action.title}`,
    text: scene.paras[0] || action.kicker,
  });
  return { ok: true, state: draft, action, scene, message: `灯下 · ${action.title}`, summary: diffSummary(before, draft) };
}

// ———————————————————————— 落灯 · 入夜 ————————————————————————

function takeFromEdible(draft, qty) {
  let need = round1(qty);
  const taken = [];
  for (const id of ['wheat', 'sorghum', 'bean']) {
    if (need <= 0) break;
    const avail = draft.inventory[id] || 0;
    const use = round1(Math.min(avail, need));
    if (use > 0) {
      draft.inventory[id] = round1(avail - use);
      taken.push({ crop: id, qty: use });
      need = round1(need - use);
    }
  }
  return { taken, short: round1(Math.max(0, need)) };
}

export function endTurn(state) {
  const broke = ensureCanAct(state);
  if (broke) return { ok: false, error: broke };
  const before = clone(state);
  const draft = clone(state);
  const meta = currentTurnMeta(state);
  const weather = currentWeather(state);
  const ledger = { turn: state.turn, title: `${meta.ord} · ${meta.name}`, lines: [], bulletins: [], ended: false, endingId: null };
  const line = (label, text, tone = 'neutral') => ledger.lines.push({ label, text, tone });
  const fname = (id) => FIELD_BY_ID[id].name;

  // 1. 天时 · 雨水
  if (weather.rain > 0) {
    for (const f of draft.fields) f.moisture = round1(clamp(f.moisture + weather.rain, 0, 100));
    line('天时', `${weather.name}：${weather.desc} 全田墒情 +${weather.rain}。`, 'good');
  } else {
    line('天时', `${weather.name}：${weather.desc}`, 'neutral');
  }

  // 2. 禾苗生长
  const grewNames = [];
  const ripened = [];
  const dryNames = [];
  const lowCareNames = [];
  for (const f of draft.fields) {
    const def = FIELD_BY_ID[f.id];
    if (!f.crop) {
      f.fertility = clamp(round1(f.fertility + 3), 0, 100);
      f.care = DEFAULT_FIELD_CARE;
      f.stress = 0;
      f.ripeTurns = 0;
      continue;
    }
    const crop = CROPS[f.crop];
    const wasRipe = f.progress >= 100;
    if (wasRipe) {
      f.ripeTurns = Math.min(4, (f.ripeTurns || 0) + 1);
      continue;
    }
    const dry = f.moisture < crop.waterNeed;
    const lowCare = f.care < 35;
    let inc = crop.baseGrowth * weather.growth;
    if (dry) { inc *= 0.28; f.stress = (f.stress || 0) + 1; dryNames.push(def.name); }
    if (lowCare) { inc *= 0.84; lowCareNames.push(def.name); }
    f.progress = Math.min(100, round1(f.progress + inc));
    f.care = clamp(f.care - 6, 0, 100);
    grewNames.push(def.name);
    if (f.progress >= 100) {
      f.progress = 100;
      f.ripeTurns = 0;
      ripened.push(def.name);
    }
  }
  if (ripened.length) line('禾事', `新熟：${ripened.join('、')}。金穗低垂，可以开镰了。`, 'good');
  else if (grewNames.length && weather.growth > 0) line('禾事', `禾苗又长了一候：${grewNames.join('、')}。`, 'neutral');
  if (dryNames.length) line('墒情', `${dryNames.join('、')}缺水，这一候只长了三成；旱计数 +1，收成会打折。`, 'warn');
  if (lowCareNames.length) line('草情', `${lowCareNames.join('、')}草情低于 35，长势打了折。抽空巡田。`, 'warn');

  // 3. 蒸发与坡地
  for (const f of draft.fields) {
    const def = FIELD_BY_ID[f.id];
    const evap = weather.evap + (def.traitKey === 'drySlope' ? 4 : 0);
    f.moisture = round1(clamp(f.moisture - evap, 0, 100));
  }
  if (weather.evap > 0) {
    line('田土', `日头收走田里的水：一般田 −${weather.evap}，南坡田 −${weather.evap + 4}。`, weather.evap >= 12 ? 'warn' : 'neutral');
  }

  // 4. 初霜封田（第 11 候入夜）
  if (state.turn === 11) {
    const lost = [];
    for (const f of draft.fields) {
      if (f.crop) {
        const def = FIELD_BY_ID[f.id];
        lost.push(`${def.name}的${CROPS[f.crop].name}`);
        resetFieldForFallow(f);
      }
    }
    if (lost.length) {
      draft.flags.frostLoss = true;
      line('初霜', `霜落下来了：${lost.join('、')}留在了田里，收成归零。这一年的收成到此为止。`, 'bad');
    } else {
      line('初霜', '霜落下来了。田里已经空了，仓门关得正好。', 'neutral');
    }
  }

  // 5. 口粮
  const eaten = takeFromEdible(draft, GAME.consumptionPerTurn);
  if (eaten.taken.length) {
    const detail = eaten.taken.map((t) => `${CROPS[t.crop].name} ${t.qty} 担`).join('、');
    line('灶粮', `一灶六口，本候吃掉 ${GAME.consumptionPerTurn} 担（${detail}）。`, 'neutral');
  }
  if (eaten.short > 0.001) {
    const unit = buyPriceOf(draft, 'wheat');
    const cost = Math.round(eaten.short * unit);
    if (draft.cash >= cost) {
      draft.cash = round1(draft.cash - cost);
      line('口粮', `仓里短了 ${eaten.short} 担口粮，按市价赊买，花 ${cost} 券。`, 'warn');
    } else {
      const deficit = round1(cost - draft.cash);
      draft.cash = 0;
      draft.debt = round1(draft.debt + deficit);
      line('口粮', `仓里短了 ${eaten.short} 担口粮，赊粮要 ${cost} 券；现钱不够，${deficit} 券记进了欠账。`, 'bad');
    }
    draft.stats.boughtQty = round1((draft.stats.boughtQty || 0) + eaten.short);
    draft.stats.boughtSpent = (draft.stats.boughtSpent || 0) + cost;
  }

  // 6. 利息
  if (draft.debt > 0) {
    const interest = round1(draft.debt * GAME.interestRatePerTurn);
    draft.debt = round1(draft.debt + interest);
    line('账', `青苗旧账计息 ${interest} 券（每候 1.5%），账上现欠 ${draft.debt} 券。`, 'warn');
  }

  // 7. 家火自然消耗
  draft.family = clamp(draft.family - 3, 0, 100);
  line('家火', `日子磨人：家火 −3。灯下添一把柴，火会旺回来。`, draft.family < 45 ? 'warn' : 'neutral');

  // 8. 金潮与粮价
  if (state.turn <= 7) draft.macro.crisisRisk = clamp(draft.macro.crisisRisk + 3, 0, 100);
  if (state.turn === 7) {
    const risk = draft.macro.crisisRisk;
    const severity = risk >= GAME.crisisThreshold ? (risk >= 74 ? 2 : 1) : 0;
    draft.macro.crisis = severity;
    const oldIndex = draft.macro.grainIndex;
    if (severity > 0) {
      const mult = severity === 2 ? GAME.crisisMultiplier.deep : GAME.crisisMultiplier.mild;
      draft.macro.grainIndex = round1(Math.round(oldIndex * mult));
      let loss = severity === 2 ? 14 : 8;
      if (draft.macro.reserve >= 16) loss = Math.round(loss / 2);
      draft.village = clamp(draft.village - loss, 0, 100);
      line('金潮', `第 8 候前，金潮${severity === 2 ? '深变盘' : '变盘'}（风险 ${risk}）：金穗指数从 ${oldIndex} 跌到 ${draft.macro.grainIndex}。${draft.macro.reserve >= 16 ? '义仓开仓托底，' : '义仓没能托住，'}乡暖 −${loss}。`, 'bad');
    } else {
      draft.macro.grainIndex = round1(Math.round(oldIndex * GAME.crisisMultiplier.soft));
      line('金潮', `第 8 候前，金潮软着陆（风险 ${risk}）：金穗指数从 ${oldIndex} 回落到 ${draft.macro.grainIndex}。`, 'warn');
    }
  } else if (state.turn < 7) {
    const drift = GAME.marketTrend[state.turn + 1] || 0;
    if (drift) {
      const oldIndex = draft.macro.grainIndex;
      draft.macro.grainIndex = round1(clamp(oldIndex + drift, 50, 220));
      line('墟市', `环港粮价波动：金穗指数 ${oldIndex} → ${draft.macro.grainIndex}。`, 'neutral');
    }
  } else if (state.turn >= 8 && state.turn < 12) {
    let delta = 2;
    if (draft.border.war) delta += GAME.war.indexDrift;
    const oldIndex = draft.macro.grainIndex;
    draft.macro.grainIndex = round1(clamp(oldIndex + delta, 50, 220));
    if (draft.border.war) line('商路', `雾岭商路受阻：金穗指数 ${oldIndex} → ${draft.macro.grainIndex}。`, 'warn');
  }

  // 9. 战事（若由边靖触发，或当前在战中）
  if (!draft.border.war && draft.border.peace <= GAME.warPeaceThreshold) {
    startWarInDraft(draft);
    line('边事', '边靖跌破底线，雾岭的号角响了：战事起。', 'bad');
  }
  if (draft.border.war) {
    draft.stats.warTurns = (draft.stats.warTurns || 0) + 1;
    draft.village = clamp(draft.village - GAME.war.villageLossPerTurn, 0, 100);
    draft.family = clamp(draft.family - GAME.war.familyLossPerTurn, 0, 100);
    draft.border.peace = clamp(draft.border.peace - 1, 0, 100);
    const req = takeFromEdible(draft, GAME.war.requisition);
    const takenQty = round1(GAME.war.requisition - req.short);
    const shortText = req.short > 0.001 ? `（仓里只凑出 ${takenQty} 担）` : '';
    line('军粮', `守望骑的灶要开火：征走 ${takenQty} 担粮${shortText}；乡暖 −${GAME.war.villageLossPerTurn}，家火 −${GAME.war.familyLossPerTurn}，边靖 −1。`, 'bad');
  }

  // 10. 青穗契交割（第 9 候入夜）
  if (state.turn === 9) settleForwardContracts(draft, ledger);

  // 11. 共仓返利（第 9 候入夜；第一次共仓分红）
  if (state.turn === 9 && draft.flags.coop && !draft.flags.coopDividendPaid) {
    const div = draft.macro.crisis === 2 ? 4 : 14;
    draft.cash = round1(draft.cash + div);
    draft.reputation = clamp(draft.reputation + 1, 0, 100);
    draft.flags.coopDividendPaid = true;
    line('共仓', `百灶共仓按股返利 ${div} 券。${draft.macro.crisis === 2 ? '年景虽坏，粮没有贱卖。' : '一季的粮拢在一起卖，价钱稳住了。'}`, 'good');
  }

  // 12. 收尾或进入下一候
  if (state.turn === 12) {
    draft.ended = true;
    draft.endingId = resolveEnding(draft);
    ledger.ended = true;
    ledger.endingId = draft.endingId;
  } else {
    draft.turn = state.turn + 1;
    draft.ap = {
      work: draft.border.war ? GAME.war.workPerTurn : GAME.workPerTurn,
      heart: GAME.heartPerTurn,
    };
  }

  // 手记与风闻
  logHistory(draft, {
    kind: 'ledger', title: `第 ${state.turn} 候夜账`,
    text: ledger.lines.map((l) => `· ${l.text}`).join('\n'),
  });
  ledger.bulletins = getBulletins(draft);
  ledger.summary = diffSummary(before, draft);
  ledger.weatherNext = draft.ended ? null : WEATHER[TURN_BY_NO[draft.turn].weather];
  ledger.nextMeta = draft.ended ? null : TURN_BY_NO[draft.turn];
  return { ok: true, state: draft, ledger };
}

// —— 统一调度入口（UI / 测试均可使用）——
export function dispatch(state, action) {
  if (!action || typeof action !== 'object') return fail('没有这个动作。');
  switch (action.type) {
    case 'sow': return sowField(state, action.fieldId, { crop: action.crop, seed: action.seed });
    case 'irrigateAll': return irrigateAll(state);
    case 'irrigateField': return irrigateField(state, action.fieldId);
    case 'tend': return tendField(state, action.fieldId);
    case 'fertilize': return fertilizeField(state, action.fieldId);
    case 'harvest': return harvestField(state, action.fieldId);
    case 'heart': return doHeart(state, action.actionId);
    case 'endTurn': return endTurn(state);
    default: return fail(`没有这个动作：${action.type}`);
  }
}

export { applyEventChoice, getPendingEvent, resolveEnding, totalGrain };
