// 金稔纪 · 万穗长明 — 纯函数选择器（UI 只读这里派生出来的东西）
// 不修改 state；不依赖 DOM / Three / 时间 / 随机数。

import {
  CROPS, CROP_ORDER, FIELDS, FIELD_BY_ID, TURN_META, TURN_BY_NO, WEATHER,
  GAME, PEOPLE, BOND_ORDER, FACTIONS, FACTION_ORDER, WHEAT_SEEDS,
} from '../content/world.js';
import {
  round1, clamp, totalSeedArea, newSeedShare, seedLotsForField,
  currentTurnMeta, currentWeather, nextTurnMeta, emptyInventory,
  DEFAULT_FIELD_CARE, OVERRIPE_FACTOR,
} from './rules.js';

export { round1, clamp };

export function fieldStatus(field) {
  if (!field.crop) return 'fallow';
  return field.progress >= 100 ? 'ripe' : 'growing';
}

export function totalGrain(state) {
  return round1(CROP_ORDER.reduce((sum, id) => sum + (Number(state.inventory?.[id]) || 0), 0));
}

export function edibleGrain(state) {
  return round1(['wheat', 'sorghum', 'bean'].reduce((s, id) => s + (Number(state.inventory?.[id]) || 0), 0));
}

export function avgBond(state) {
  return BOND_ORDER.reduce((s, id) => s + (state.bonds?.[id] || 0), 0) / BOND_ORDER.length;
}

export function avgFaction(state) {
  return FACTION_ORDER.reduce((s, id) => s + (state.factions?.[id] || 0), 0) / FACTION_ORDER.length;
}

export function debtPressure(state) {
  return clamp(Math.round(((state.debt || 0) / GAME.debtCap) * 100), 0, 100);
}

export function priceOf(state, cropId) {
  const crop = CROPS[cropId];
  if (!crop) return 0;
  return Math.round((crop.basePrice * state.macro.grainIndex / 100 + Number.EPSILON) * 100) / 100;
}

export function buyPriceOf(state, cropId) {
  return Math.round((priceOf(state, cropId) * 1.08 + Number.EPSILON) * 100) / 100;
}

export function forwardPriceOf(state) {
  const premium = GAME.forwardPremium[state.turn];
  if (premium == null) return null;
  return Math.round((CROPS.wheat.basePrice * (state.macro.grainIndex + premium) / 100 + Number.EPSILON) * 100) / 100;
}

export function seedUsedForWheat(state, seed) {
  const stock = seed === 'new' ? state.newSeed : state.oldSeed;
  return stock;
}

// —— 收成预测：与 engine.endTurn / harvestField 使用同一套公式 ——
export function projectedYield(state, field) {
  if (!field?.crop) return 0;
  const crop = CROPS[field.crop];
  const def = FIELD_BY_ID[field.id];
  if (!crop || !def) return 0;
  let y = crop.yieldPerMu * def.area;
  y *= 0.58 + 0.42 * clamp(field.fertility, 0, 100) / 100;
  y *= 0.86 + 0.14 * clamp(field.care, 0, 100) / 100;
  y *= Math.max(0.62, 1 - 0.055 * (field.stress || 0));
  if (field.crop === 'wheat') y *= field.seed === 'new' ? 1.12 : 1.0;
  if (def.traitKey === 'silt') y *= 1.06;
  if (def.traitKey === 'drySlope' && (field.crop === 'sorghum' || field.crop === 'oil')) y *= 1.08;
  if (def.traitKey === 'heirloom' && field.crop === 'wheat') y *= field.seed === 'old' ? 1.10 : 0.94;
  const ripeFactor = OVERRIPE_FACTOR[Math.min(OVERRIPE_FACTOR.length - 1, field.ripeTurns || 0)] ?? 0.3;
  y *= ripeFactor;
  return round1(Math.max(0, y));
}

// 若本候落夜（按当前墒情 + 本候雨水、当前草情），这一块田还能长多少。
export function previewGrowth(state, field) {
  if (!field?.crop || field.progress >= 100) return 0;
  const crop = CROPS[field.crop];
  const weather = currentWeather(state);
  const effMoisture = Math.min(100, field.moisture + weather.rain);
  const dry = effMoisture < crop.waterNeed;
  const lowCare = field.care < 35;
  let inc = crop.baseGrowth * weather.growth;
  if (dry) inc *= 0.28;
  if (lowCare) inc *= 0.84;
  return round1(Math.min(100 - field.progress, inc));
}

export function predictedRipenTurn(state, field) {
  if (!field?.crop) return null;
  if (field.progress >= 100) return state.turn;
  const crop = CROPS[field.crop];
  const weather = currentWeather(state);
  let prog = field.progress;
  let mt = state.turn;
  let safety = 0;
  while (prog < 100 && mt <= 11 && safety < 15) {
    const meta = TURN_BY_NO[mt];
    const w = WEATHER[meta.weather];
    let inc = crop.baseGrowth * w.growth;
    if (field.moisture + w.rain < crop.waterNeed) inc *= 0.28;
    if (field.care < 35) inc *= 0.84;
    prog += inc;
    if (prog >= 100) return mt;
    mt++;
    safety++;
  }
  return null;
}

// —— 行动可用性 ——
export function sowableCrops(state) {
  return CROP_ORDER.filter((id) => CROPS[id].sowTurns.includes(state.turn));
}

export function canSowCrop(state, fieldId, cropId, seed = 'old') {
  const field = state.fields.find((f) => f.id === fieldId);
  if (!field) return { ok: false, reason: '没有这块田。' };
  const crop = CROPS[cropId];
  if (!crop) return { ok: false, reason: '没有这种庄稼。' };
  if (state.ended) return { ok: false, reason: '这一年已经收尾了。' };
  if ((state.ap?.work || 0) < 1) return { ok: false, reason: '本候的工筹用完了。' };
  if (field.crop) return { ok: false, reason: '这块田里还有庄稼。' };
  if (!crop.sowTurns.includes(state.turn)) {
    return { ok: false, reason: `${crop.name}的播种期是第 ${crop.sowTurns[0]}–${crop.sowTurns[crop.sowTurns.length - 1]} 候。` };
  }
  if (crop.seedKind === 'wheat') {
    if (!['old', 'new'].includes(seed)) return { ok: false, reason: '要选百穗老种或金穗九号。' };
    const lots = seedLotsForField(fieldId);
    const stock = seed === 'new' ? state.newSeed : state.oldSeed;
    if (stock < lots) {
      return { ok: false, reason: `${seed === 'new' ? '金穗九号' : '百穗老种'}还差 ${round1(lots - stock)} 升。` };
    }
    return { ok: true, reason: null, lots, cost: 0 };
  }
  const cost = round1(crop.seedCostPerMu * FIELD_BY_ID[fieldId].area);
  if (state.cash < cost) return { ok: false, reason: `买种要 ${cost} 券，穗券不够。` };
  return { ok: true, reason: null, cost };
}

export function getFieldActions(state, fieldId) {
  const f = state.fields.find((x) => x.id === fieldId);
  const def = FIELD_BY_ID[fieldId];
  const work = state.ap?.work || 0;
  const out = {
    sow: { enabled: false, reason: null },
    harvest: { enabled: false, reason: null },
    tend: { enabled: false, reason: null },
    fertilize: { enabled: false, reason: null },
    irrigateField: { enabled: false, reason: null },
  };
  if (!f || !def) return out;
  const ended = Boolean(state.ended);
  const baseNoWork = ended ? '这一年已经收尾了。' : work < 1 ? '本候的工筹用完了。' : null;

  if (!f.crop) {
    out.harvest.reason = '田里还没有庄稼。';
    out.tend.reason = '田里还没有庄稼。';
    if (baseNoWork) out.sow.reason = baseNoWork;
    else if (!sowableCrops(state).length) out.sow.reason = '这一候没有可播的作物了。';
    else out.sow.enabled = true;
    // 空田也可以先养地（追肥），只是不能巡田/开镰
    if (baseNoWork) out.fertilize.reason = baseNoWork;
    else if (f.fertilizedTurn === state.turn) out.fertilize.reason = '本候已经追过肥了。';
    else if (state.fertilizer < 3) out.fertilize.reason = '灶肥不够（需要 3 单位）。';
    else if (f.fertility >= 100) out.fertilize.reason = '地力已经养满了。';
    else out.fertilize.enabled = true;
  }
  if (f.crop) {
    if (baseNoWork) out.harvest.reason = out.tend.reason = out.fertilize.reason = baseNoWork;
    if (f.progress >= 100) {
      out.harvest.enabled = !baseNoWork;
      if (!out.harvest.enabled && baseNoWork) out.harvest.reason = baseNoWork;
      out.tend.reason = '已经成熟，等着开镰。';
      out.fertilize.reason = '已经成熟，不必再追肥。';
      out.sow.reason = '这块田里还有庄稼。';
    } else {
      out.tend.enabled = !baseNoWork;
      out.harvest.reason = `还没熟（${Math.round(f.progress)}%）。`;
      out.sow.reason = '这块田里还有庄稼。';
      if (f.fertilizedTurn === state.turn) out.fertilize.reason = '本候已经追过肥了。';
      else if (state.fertilizer < 3) out.fertilize.reason = '灶肥不够（需要 3 单位）。';
      else if (f.fertility >= 100) out.fertilize.reason = '地力已经养满了。';
      else out.fertilize.enabled = !baseNoWork;
    }
  }
  if (f.moisture >= 99) out.irrigateField.reason = '这块田的墒情已经很足了。';
  else if (baseNoWork) out.irrigateField.reason = baseNoWork;
  else if (state.cash < 3) out.irrigateField.reason = '补灌要 3 券，穗券不够。';
  else out.irrigateField.enabled = true;
  return out;
}

export function getGateAction(state) {
  const work = state.ap?.work || 0;
  const dryish = state.fields.some((f) => f.moisture < 99);
  if (state.ended) return { enabled: false, reason: '这一年已经收尾了。' };
  if (work < 1) return { enabled: false, reason: '本候的工筹用完了。' };
  if (!dryish) return { enabled: false, reason: '全田墒情已足，不用开闸。' };
  if (state.waterShares < 1) return { enabled: false, reason: '水筹用完了，可在墟市买水，或单田补灌。' };
  if (state.cash < GAME.canalFee) return { enabled: false, reason: `开闸要 ${GAME.canalFee} 券，穗券不够。` };
  return { enabled: true, reason: null };
}

// —— 灯下行动 ——
export function heartAvailable(state) {
  if (state.ended) return { enabled: false, reason: '这一年已经收尾了。' };
  if ((state.ap?.heart || 0) < 1) return { enabled: false, reason: '本候的灯已经点过了。' };
  return { enabled: true, reason: null };
}

// —— 档位 / 色彩 ——
function toneOfGoodHigh(value, good, mid, low) {
  if (value >= good) return 'good';
  if (value >= mid) return 'mid';
  if (value >= low) return 'warn';
  return 'bad';
}

const BANDS = {
  house: [
    [72, '滚烫', 'good'], [60, '暖和', 'good'], [48, '将温', 'mid'], [38, '渐凉', 'warn'], [0, '冷灶', 'bad'],
  ],
  reputation: [
    [70, '众望', 'good'], [56, '说得上话', 'good'], [44, '还过得去', 'mid'], [32, '有人嘀咕', 'warn'], [0, '被戳脊梁', 'bad'],
  ],
  village: [
    [70, '兴旺', 'good'], [58, '安稳', 'good'], [46, '紧巴', 'mid'], [35, '萧条', 'warn'], [0, '凋敝', 'bad'],
  ],
  debt: [
    [0, '轻装', 'good'], [20, '轻装', 'good'], [38, '尚可', 'good'], [55, '吃紧', 'mid'], [72, '沉重', 'warn'], [101, '压顶', 'bad'],
  ],
  risk: [
    [80, '风平', 'good'], [64, '起风', 'good'], [52, '暗涌', 'warn'], [40, '风紧', 'warn'], [0, '将倾', 'bad'],
  ],
  faction: [
    [70, '同心', 'good'], [58, '信任', 'good'], [45, '观望', 'mid'], [32, '存疑', 'warn'], [0, '疏离', 'bad'],
  ],
  bond: [
    [80, '滚烫', 'good'], [65, '亲近', 'good'], [50, '暖和', 'mid'], [35, '客气', 'warn'], [0, '生分', 'bad'],
  ],
};

export function bandFor(kind, value, extra = {}) {
  if (kind === 'debt') {
    const v = clamp(value, 0, 100);
    if (v <= 20) return { label: '轻装', tone: 'good' };
    if (v <= 38) return { label: '尚可', tone: 'good' };
    if (v <= 55) return { label: '吃紧', tone: 'mid' };
    if (v <= 72) return { label: '沉重', tone: 'warn' };
    return { label: '压顶', tone: 'bad' };
  }
  if (kind === 'border') {
    if (extra.war) return { label: '烽火', tone: 'bad' };
    if (value >= 60) return { label: '安宁', tone: 'good' };
    if (value >= 45) return { label: '尚可', tone: 'good' };
    if (value >= 32) return { label: '紧张', tone: 'warn' };
    return { label: '临战', tone: 'bad' };
  }
  if (kind === 'risk') {
    if (extra.crisis > 0) return { label: extra.crisis >= 2 ? '深变盘' : '已变盘', tone: 'bad' };
    if (value >= 62) return { label: '将倾', tone: 'bad' };
    if (value >= 50) return { label: '暗涌', tone: 'warn' };
    if (value >= 35) return { label: '起风', tone: 'mid' };
    return { label: '平稳', tone: 'good' };
  }
  for (const [min, label, tone] of BANDS[kind] || []) {
    if (value >= min) return { label, tone };
  }
  return { label: '—', tone: 'mid' };
}

export function getBands(state) {
  return {
    house: { ...bandFor('house', state.family), value: state.family },
    reputation: { ...bandFor('reputation', state.reputation), value: state.reputation },
    village: { ...bandFor('village', state.village), value: state.village },
    border: { ...bandFor('border', state.border.peace, { war: state.border.war }), value: state.border.peace },
    debt: { ...bandFor('debt', debtPressure(state)), value: debtPressure(state) },
    risk: { ...bandFor('risk', state.macro.crisisRisk, { crisis: state.macro.crisis }), value: state.macro.crisisRisk },
    bonds: Object.fromEntries(BOND_ORDER.map((id) => [id, { ...bandFor('bond', state.bonds[id]), value: state.bonds[id] }])),
    factions: Object.fromEntries(FACTION_ORDER.map((id) => [id, { ...bandFor('faction', state.factions[id]), value: state.factions[id] }])),
  };
}

// —— 现场提示（右侧行动台上方的小纸条）——
export function getSituation(state) {
  const warnings = [];
  if (state.ended) return { warnings, prompt: '这一年已经收尾了。' };
  const meta = currentTurnMeta(state);
  const weather = currentWeather(state);
  const next = nextTurnMeta(state);
  const work = state.ap.work;
  const heart = state.ap.heart;
  const ripe = state.fields.filter((f) => fieldStatus(f) === 'ripe');
  const growing = state.fields.filter((f) => fieldStatus(f) === 'growing');
  const dryNext = growing.filter((f) => {
    const crop = CROPS[f.crop];
    return Math.min(100, f.moisture + weather.rain) < crop.waterNeed;
  });
  const empty = state.fields.filter((f) => !f.crop);

  if (state.turn === 11) {
    warnings.push({ tone: 'danger', text: '初霜今夜落下：田里没收的庄稼会留在田里。' });
  } else if (state.turn === 10) {
    warnings.push({ tone: 'warn', text: '初霜在下一候。别让熟了的穗子留在田里过霜。' });
  }
  if (ripe.length) {
    warnings.push({
      tone: state.turn >= 10 ? 'danger' : 'good',
      text: `已熟：${ripe.map((f) => FIELD_BY_ID[f.id].name).join('、')}。点田块开镰。`,
    });
  }
  if (state.border.war) {
    warnings.push({ tone: 'danger', text: `雾岭在打仗：本候只有 ${GAME.war.workPerTurn} 工，入夜还要征 ${GAME.war.requisition} 担军粮。` });
  }
  if (state.turn === 9 && state.contracts.some((c) => !c.settled)) {
    const q = state.contracts.filter((c) => !c.settled).reduce((s, c) => s + c.qty, 0);
    warnings.push({ tone: 'warn', text: `青穗契今夜交割：需 ${q} 担金穗麦，不足按市价补。` });
  }
  if (state.macro.crisisRisk >= 50 && state.turn <= 7 && state.macro.crisis === 0) {
    warnings.push({ tone: 'warn', text: `金潮风险 ${state.macro.crisisRisk}：第 8 候前 ≥ ${GAME.crisisThreshold} 会变盘。` });
  }
  if (dryNext.length) {
    warnings.push({
      tone: 'warn',
      text: `缺水：${dryNext.map((f) => FIELD_BY_ID[f.id].name).join('、')}。${state.waterShares > 0 ? '可开闸轮灌。' : '水筹用完了，可单田补灌或去墟市买水。'}`,
    });
  }
  if (state.turn <= 3 && empty.length) {
    if (state.turn === 3) warnings.push({ tone: 'warn', text: `第 3 候是金穗麦最后播期；还有 ${empty.length} 块田空着。` });
    else warnings.push({ tone: 'info', text: `还有 ${empty.length} 块田空着。点空田选种落土。` });
  }
  if (state.turn >= 4 && state.turn <= 6 && empty.length) {
    const oilSoon = state.turn >= 4 && !state.fields.some((f) => f.crop === 'oil');
    if (oilSoon) warnings.push({ tone: 'info', text: '油葵可在第 4–7 候播种；甜黍与豆青的春播窗口也快关了。' });
  }
  if (state.turn === 7 && empty.length) {
    warnings.push({ tone: 'info', text: '第 7 候还能赶一茬油葵：约 4 候成熟，正好赶在霜前。' });
  }
  if (edibleGrain(state) < GAME.consumptionPerTurn) {
    warnings.push({ tone: 'warn', text: `仓里能吃的粮不足 ${GAME.consumptionPerTurn} 担，入夜要按市价赊粮。` });
  }
  if (state.family < 46) warnings.push({ tone: 'warn', text: '家火有些弱。灯下坐坐吧，别只留一个背影。' });
  if (state.debt >= 95) warnings.push({ tone: 'warn', text: '债压已经很重了。能在墟市还一些，就还一些。' });
  if (work === 0 && heart === 0) warnings.push({ tone: 'info', text: '本候的工与灯都用完了。可以落灯入夜。' });
  if (!warnings.length) {
    warnings.push({ tone: 'info', text: `${weather.name} · ${weather.desc}` });
  }
  return { warnings, prompt: meta.prompt };
}

export function situationSummary(state) {
  const s = getSituation(state);
  return s.warnings[0]?.text || s.prompt;
}

// —— 事件/行动之后的数值变化摘要 ——
const MAIN_DELTAS = [
  { key: 'cash', label: '穗券', unit: '券', kind: 'cash' },
  { key: 'debt', label: '欠债', unit: '券', kind: 'debt' },
  { key: 'family', label: '家火', unit: '', kind: 'good' },
  { key: 'reputation', label: '乡望', unit: '', kind: 'good' },
  { key: 'village', label: '乡暖', unit: '', kind: 'good' },
  { key: 'border.peace', label: '边靖', unit: '', kind: 'good' },
  { key: 'crisisRisk', label: '金潮风险', unit: '', kind: 'bad' },
  { key: 'grainIndex', label: '粮价', unit: '', kind: 'neutral' },
  { key: 'waterShares', label: '水筹', unit: '筹', kind: 'good' },
  { key: 'fertilizer', label: '灶肥', unit: '', kind: 'good' },
  { key: 'oldSeed', label: '百穗种', unit: '升', kind: 'good' },
  { key: 'newSeed', label: '金穗九号', unit: '升', kind: 'good' },
];

function readPath(obj, path) {
  return path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

function fmtDelta(n, unit) {
  const rounded = Number.isInteger(n) ? String(n) : String(round1(n));
  return `${n > 0 ? '+' : ''}${rounded}${unit ? ' ' + unit : ''}`;
}

function toneForDelta(kind, delta) {
  if (kind === 'neutral') return 'neutral';
  if (kind === 'debt') return delta > 0 ? 'bad' : 'good';
  if (kind === 'bad') return delta > 0 ? 'bad' : 'good';
  if (kind === 'cash') return delta > 0 ? 'good' : delta < 0 ? 'warn' : 'neutral';
  return delta > 0 ? 'good' : delta < 0 ? 'warn' : 'neutral';
}

export function diffSummary(before, after) {
  const out = [];
  for (const d of MAIN_DELTAS) {
    let a = readPath(before, d.key);
    let b = readPath(after, d.key);
    if (d.key === 'crisisRisk') { a = before.macro.crisisRisk; b = after.macro.crisisRisk; }
    if (d.key === 'grainIndex') { a = before.macro.grainIndex; b = after.macro.grainIndex; }
    const delta = round1((b ?? 0) - (a ?? 0));
    if (Math.abs(delta) > 1e-9) out.push({ label: d.label, text: fmtDelta(delta, d.unit), tone: toneForDelta(d.kind, delta) });
  }
  for (const cropId of CROP_ORDER) {
    const delta = round1((after.inventory[cropId] || 0) - (before.inventory[cropId] || 0));
    if (Math.abs(delta) > 1e-9) out.push({ label: CROPS[cropId].name, text: fmtDelta(delta, '担'), tone: delta > 0 ? 'good' : 'warn' });
  }
  if (before.macro.crisis !== after.macro.crisis && after.macro.crisis > 0) {
    out.push({ label: '金潮', text: after.macro.crisis >= 2 ? '深变盘' : '变盘', tone: 'bad' });
  }
  const reserveDelta = round1((after.macro.reserve || 0) - (before.macro.reserve || 0));
  if (Math.abs(reserveDelta) > 1e-9) out.push({ label: '义仓', text: fmtDelta(reserveDelta, '担'), tone: reserveDelta > 0 ? 'good' : 'warn' });
  for (const id of BOND_ORDER) {
    const delta = (after.bonds[id] || 0) - (before.bonds[id] || 0);
    if (delta !== 0) {
      const p = PEOPLE[id];
      out.push({ label: `${p.relation}${p.name}`, text: fmtDelta(delta, ''), tone: delta > 0 ? 'good' : 'warn' });
    }
  }
  for (const id of FACTION_ORDER) {
    const delta = (after.factions[id] || 0) - (before.factions[id] || 0);
    if (delta !== 0) out.push({ label: FACTIONS[id].short, text: fmtDelta(delta, ''), tone: delta > 0 ? 'good' : 'warn' });
  }
  if (!before.border.war && after.border.war) out.push({ label: '边事', text: '烽火起', tone: 'bad' });
  if (before.border.war && !after.border.war) out.push({ label: '边事', text: '停火', tone: 'good' });
  const oldQty = before.contracts.filter((c) => !c.settled).reduce((s, c) => s + c.qty, 0);
  const newQty = after.contracts.filter((c) => !c.settled).reduce((s, c) => s + c.qty, 0);
  if (newQty > oldQty) out.push({ label: '青穗契', text: `+${newQty - oldQty} 担`, tone: 'neutral' });
  if (newQty < oldQty) out.push({ label: '青穗契', text: `−${oldQty - newQty} 担`, tone: 'neutral' });
  return out;
}

// —— 墟上风闻（夜账里的两三条小报）——
export function getBulletins(state) {
  const list = [];
  const next = state.turn < 12 ? TURN_BY_NO[state.turn + 1] : null;
  if (state.border.war) {
    list.push('《雾岭急报》：北坡夜火未熄，守望骑轮值上岭；金桥墟往北的商路暂时收了秤。');
  }
  if (state.macro.crisis >= 1) {
    list.push('《金桥墟报》：环港四行停单，青穗契一日跌去三成；百灶共仓连夜挂出“不贱卖”的木牌。');
  } else if (state.macro.grainIndex >= 125) {
    list.push('《九穗原商情》：环港粮价一日三跳，过路粮船改道赤砺，粜行门口的茶摊排到了桥头。');
  } else if (state.macro.grainIndex <= 102) {
    list.push('《九穗原商情》：金潮退去，粮价回到一担六券上下，粜行挂出了“丰年粮约”的木牌。');
  } else {
    list.push('《金桥墟报》：粮船按时靠港，粜行今日开秤；谷九娘说，秤星子比昨天亮。');
  }
  if (state.flags.coop) {
    list.push('《百灶小报》：共仓的粮车排到了桥头。稔姑说，今年谁家都不许空着仓过年。');
  }
  if (state.family <= 42) {
    list.push('《灶边闲话》：有人看见长明灶这几夜的灯熄得早；阿嬷在门槛上坐到很晚。');
  }
  if (state.border.peace <= 36 && !state.border.war) {
    list.push('《雾岭风声》：北坡的牛铃最近很稀，守望台添了夜哨；有人在灯下重新誊那半页霜约。');
  }
  if (state.turn === 7 || state.turn === 8) {
    list.push('《金潮节讯》：头镰已经落下，新麦饼的香气从金桥墟一路飘到长明灶。');
  }
  if (state.macro.crisisRisk >= 50 && state.turn <= 7 && state.macro.crisis === 0) {
    list.push('《金桥墟报》：青穗契炒得一天一个价，老账房们悄悄把现钱压回了箱底。');
  }
  if (next) {
    const w = WEATHER[next.weather];
    list.push(`《田垄小报》：下一候「${next.name}」——${w.name}，${w.desc}`);
  } else {
    list.push('《九穗原岁报》：守岁灯已经点起来了，九穗原今年最后一期岁报正在赶印。');
  }
  const seen = new Set();
  return list.filter((x) => { if (seen.has(x)) return false; seen.add(x); return true; }).slice(0, 3);
}

// —— 页面常用派生 ——
export function getDerived(state) {
  const meta = currentTurnMeta(state);
  const weather = currentWeather(state);
  const nextMeta = state.turn < GAME.turns ? TURN_BY_NO[state.turn + 1] : null;
  const bands = getBands(state);
  const fields = state.fields.map((f) => {
    const def = FIELD_BY_ID[f.id];
    const crop = f.crop ? CROPS[f.crop] : null;
    const status = fieldStatus(f);
    return {
      raw: f,
      def,
      crop,
      status,
      progress: f.progress,
      predictedYield: projectedYield(state, f),
      previewGrowth: previewGrowth(state, f),
      actions: getFieldActions(state, f.id),
      selected: state.selectedFieldId === f.id,
    };
  });
  return {
    meta, weather, nextMeta, bands, fields,
    totalGrain: totalGrain(state),
    avgBond: round1(avgBond(state)),
    debtPressure: debtPressure(state),
    prices: Object.fromEntries(CROP_ORDER.map((id) => [id, { sell: priceOf(state, id), buy: buyPriceOf(state, id) }])),
    forwardPrice: forwardPriceOf(state),
    situations: getSituation(state),
    newSeedShare: round1(newSeedShare(state) * 100),
    oldSeedArea: state.stats.oldSeedArea || 0,
    newSeedArea: state.stats.newSeedArea || 0,
    totalSeedArea: totalSeedArea(state),
  };
}

export const UI_META = { FIELDS, CROPS, CROP_ORDER, WHEAT_SEEDS, PEOPLE, BOND_ORDER, FACTIONS, FACTION_ORDER, TURN_META };
