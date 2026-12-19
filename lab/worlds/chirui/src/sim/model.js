// 赤蕤 · 野潮 —— 世界状态模型（纯数据与纯函数，无 DOM / Three 依赖）

export const SAVE_KEY = 'chirui-wildtide-save-v1';
export const ENDINGS_KEY = 'chirui-wildtide-endings-v1';
export const SETTINGS_KEY = 'chirui-wildtide-settings-v1';

export const METRICS = [
  {
    key: 'canopy', label: '冠林', en: 'CANOPY', icon: 'leaf', good: 'high',
    blurb: '烛冠林与黑脉病。树活着，灯果才亮，根桥才稳。',
    thresholds: [[62, '葱郁', 'good'], [48, '尚稳', 'ok'], [36, '染墨', 'warn'], [-1, '黑脉', 'bad']],
  },
  {
    key: 'tide', label: '潮境', en: 'TIDE', icon: 'wave', good: 'high',
    blurb: '沉湾与赤潮。水清，潮贝才无毒，孩子才不起红痒。',
    thresholds: [[58, '清亮', 'good'], [45, '回青', 'ok'], [33, '泛红', 'warn'], [-1, '赤潮', 'bad']],
  },
  {
    key: 'water', label: '淡泉', en: 'SPRING', icon: 'drop', good: 'high',
    blurb: '潮眼与淡水。井线每落一指，树、田、锅都跟着紧。',
    thresholds: [[58, '丰沛', 'good'], [46, '可用', 'ok'], [34, '见浅', 'warn'], [-1, '将枯', 'bad']],
  },
  {
    key: 'food', label: '粮火', en: 'HEARTH', icon: 'grain', good: 'high',
    blurb: '灯果、红芒、潮贝与船料。饿着的人，听不进道理。',
    thresholds: [[58, '有余', 'good'], [46, '够吃', 'ok'], [35, '紧巴', 'warn'], [-1, '断炊', 'bad']],
  },
  {
    key: 'equity', label: '公义', en: 'ROOT-RIGHT', icon: 'scales', good: 'high',
    blurb: '树份、席位、客水税与赤茴构陷。泥脚也是这棵树的。',
    thresholds: [[58, '根脉通', 'good'], [46, '尚可', 'ok'], [36, '偏枯', 'warn'], [-1, '裂根', 'bad']],
  },
  {
    key: 'war', label: '裂痕', en: 'RIFT', icon: 'blade', good: 'low',
    blurb: '根庭、渡巢与断脊之间的刀口。到 72，就是剪枝之夜。',
    thresholds: [[72, '剪枝', 'bad'], [60, '临战', 'bad'], [46, '拔刃', 'warn'], [31, '暗涌', 'ok'], [-1, '潮平', 'good']],
  },
  {
    key: 'fame', label: '风誉', en: 'RENOWN', icon: 'feather', good: 'high',
    blurb: '两方还愿不愿意把信交给你。风驿的招牌，也是你的脚程。',
    thresholds: [[55, '一呼百应', 'good'], [35, '有人认你', 'ok'], [22, '初来乍到', 'neutral'], [-1, '生面孔', 'warn']],
  },
];

export const METRIC_MAP = Object.fromEntries(METRICS.map((m) => [m.key, m]));
export const METRIC_KEYS = METRICS.map((m) => m.key);
export const CORE_KEYS = ['canopy', 'tide', 'water', 'food', 'equity', 'war'];

export const FACTIONS = [
  { id: 'root', name: '根庭', short: '根庭', leader: '枝朔', color: '#ffc56e', icon: 'root', blurb: '九大根姓的司藤与长老。守树、守约，也守着旧席与旧账。' },
  { id: 'mud', name: '泥脚会', short: '泥脚', leader: '阿蕤', color: '#ff8565', icon: 'fist', blurb: '没有根姓的雇工、挑夫、拾穗人与船工。要树份，也要一个席位。' },
  { id: 'nest', name: '渡巢', short: '渡巢', leader: '绡', color: '#5fdcc9', icon: 'ear', blurb: '长庚号船尾的猞裔聚落。修潮环、养潮贝，不吃「野」这一套。' },
  { id: 'claw', name: '铁爪营', short: '铁爪', leader: '断须·赫', color: '#dc7685', icon: 'claw', blurb: '断脊上的猞裔 militia。不信纸约，只信手里的铜叶刀与火油。' },
  { id: 'archive', name: '望乡所', short: '望乡', leader: '纸鸢', color: '#b9a8ff', icon: 'book', blurb: '沉湾船首的旧人与档案。存种子、修电台、把地球写成编号。' },
];

export const FACTION_MAP = Object.fromEntries(FACTIONS.map((f) => [f.id, f]));
export const TRUST_KEYS = FACTIONS.map((f) => f.id);

export const FLAG_LABELS = {
  accord: '新《共根约》落印',
  cure_trial: '愈脉菌开始试种',
  cure_delivered: '愈脉种送抵育树台',
  water_deal: '潮眼水契已送达',
  sluice_offer: '盐镜水门方案递出',
  sluice_opened: '盐镜水门已开',
  filter_run: '泥脚滤根送到',
  antitoxin: '红痒解药送到',
  antitoxin_shared: '解药两边都用了',
  seed_bank: '抗病种灯北迁',
  fennel_ledger: '赤茴账本现世',
  ledger_open: '井底旧账见了光',
  white_feather: '白羽停战信送到',
  petition_sent: '泥脚请愿书送出',
  petition_read: '泥脚请愿书当众宣读',
  truth_carried: '潮眼旧账送达根庭',
  truth_told: '把旧账当众摊开',
  ironclaw_deal: '断须接了你的话',
  child_shielded: '那个孩子没被绑上树',
  mud_seat: '泥脚得了分潮议席位',
  last_seed: '最后一盏种灯送到',
  war_broken: '刀已经出鞘',
};

const TRUST_STATUS = [
  [62, '托付', 'good'],
  [48, '信你', 'ok'],
  [32, '观望', 'warn'],
  [-1, '疑你', 'bad'],
];

export function clamp(n, lo = 0, hi = 100) {
  return Math.max(lo, Math.min(hi, Math.round(Number.isFinite(n) ? n : 0)));
}

export function createState() {
  return {
    version: 1,
    day: 1,
    phase: 'dispatch', // dispatch | council | ending
    chosenJobId: null,
    lastResult: null,
    endingId: null,
    metrics: {
      canopy: 46,
      tide: 42,
      water: 48,
      food: 50,
      equity: 34,
      war: 38,
      fame: 18,
    },
    trust: { root: 46, mud: 42, nest: 46, claw: 16, archive: 40 },
    flags: [],
    dew: 0,
    echoes: [],
    history: [],
    councilLog: [],
    startedAt: null,
  };
}

export function cloneState(state) {
  return structuredClone(state);
}

export function hasFlag(state, flag) {
  return Array.isArray(state.flags) && state.flags.includes(flag);
}

export function metricStatus(key, value) {
  const meta = METRIC_MAP[key];
  if (!meta) return { label: '', tone: 'neutral', key };
  for (const [min, label, tone] of meta.thresholds) {
    if (value >= min) return { label, tone, key };
  }
  return { label: '', tone: 'neutral', key };
}

export function trustStatus(value) {
  for (const [min, label, tone] of TRUST_STATUS) {
    if (value >= min) return { label, tone };
  }
  return { label: '疑你', tone: 'bad' };
}

export function trustTone(value) {
  return trustStatus(value).tone;
}

export function formatSigned(n) {
  if (!n) return '0';
  return (n > 0 ? '+' : '−') + Math.abs(n);
}

export function emptyEffects() {
  return { metrics: {}, trust: {}, flags: [] };
}

/** 把「稀疏效果」规整成统一形状。输入可写 {canopy:5, trust:{root:2}, flags:['x']} 或 {metrics:{...}} */
export function normalizeEffects(effects = {}) {
  const out = emptyEffects();
  if (!effects) return out;
  const m = effects.metrics || effects;
  for (const key of METRIC_KEYS) {
    if (typeof m[key] === 'number' && m[key] !== 0) out.metrics[key] = m[key];
  }
  const tr = effects.trust || {};
  for (const key of TRUST_KEYS) {
    if (typeof tr[key] === 'number' && tr[key] !== 0) out.trust[key] = tr[key];
  }
  if (Array.isArray(effects.flags)) out.flags = [...new Set(effects.flags)];
  return out;
}

export function mergeEffects(...list) {
  const out = emptyEffects();
  for (const eff of list) {
    const norm = normalizeEffects(eff);
    for (const [k, v] of Object.entries(norm.metrics)) out.metrics[k] = (out.metrics[k] || 0) + v;
    for (const [k, v] of Object.entries(norm.trust)) out.trust[k] = (out.trust[k] || 0) + v;
    for (const f of norm.flags) if (!out.flags.includes(f)) out.flags.push(f);
  }
  return out;
}

/** 把统一形状效果作用到 state 的克隆上。返回 { state, changes }。 */
export function applyEffects(state, effects) {
  const next = cloneState(state);
  const norm = normalizeEffects(effects);
  const changes = [];
  for (const [key, delta] of Object.entries(norm.metrics)) {
    const before = next.metrics[key] ?? 0;
    const after = clamp(before + delta);
    const real = after - before;
    next.metrics[key] = after;
    if (real !== 0) {
      changes.push({
        kind: 'metric', key, label: METRIC_MAP[key]?.label || key,
        delta: real, before, after, good: METRIC_MAP[key]?.good || 'high',
      });
    }
  }
  for (const [key, delta] of Object.entries(norm.trust)) {
    const before = next.trust[key] ?? 0;
    const after = clamp(before + delta);
    const real = after - before;
    next.trust[key] = after;
    if (real !== 0) {
      changes.push({ kind: 'trust', key, label: FACTION_MAP[key]?.name || key, delta: real, before, after });
    }
  }
  if (norm.flags.length) {
    const fresh = norm.flags.filter((f) => !next.flags.includes(f));
    next.flags = [...new Set([...next.flags, ...norm.flags])];
    for (const f of fresh) changes.push({ kind: 'flag', key: f, label: FLAG_LABELS[f] || f, delta: 1 });
  }
  return { state: next, changes };
}

/** 供预览用：把效果转成 [{label, delta, tone}]，忽略旗标。 */
export function effectChips(effects) {
  const norm = normalizeEffects(effects);
  const chips = [];
  for (const [key, delta] of Object.entries(norm.metrics)) {
    const meta = METRIC_MAP[key];
    const tone = key === 'war' ? (delta > 0 ? 'bad' : 'good') : delta > 0 ? 'good' : 'bad';
    chips.push({ key, label: meta?.label || key, delta, tone, text: `${meta?.label || key} ${formatSigned(delta)}` });
  }
  for (const [key, delta] of Object.entries(norm.trust)) {
    chips.push({ key, label: FACTION_MAP[key]?.name || key, delta, tone: delta > 0 ? 'good' : 'bad', text: `${FACTION_MAP[key]?.short || key} ${formatSigned(delta)}` });
  }
  return chips;
}

/** 把两次状态/指标差转成可读变化列表（用于结算摘要）。 */
export function diffSnapshot(before, after) {
  const changes = [];
  for (const key of METRIC_KEYS) {
    const b = before.metrics[key];
    const a = after.metrics[key];
    if (a !== b) changes.push({ kind: 'metric', key, label: METRIC_MAP[key].label, delta: a - b, before: b, after: a, good: METRIC_MAP[key].good });
  }
  for (const key of TRUST_KEYS) {
    const b = before.trust[key];
    const a = after.trust[key];
    if (a !== b) changes.push({ kind: 'trust', key, label: FACTION_MAP[key].name, delta: a - b, before: b, after: a });
  }
  return changes;
}

export function isNewGame(state) {
  return state.day === 1 && state.phase === 'dispatch' && state.history.length === 0;
}

export function progressMeta(state) {
  const day = Math.max(1, Math.min(7, state.day || 1));
  return { day, total: 7, left: 8 - day };
}
