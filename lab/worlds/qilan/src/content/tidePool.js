// 一池一世界 · 主线玩法 D（v1.5）：后园潮池生态缸。
// 每潮两次照料：挖深 / 填浅、遮荫 / 让光、添石、理草、晾旧页；
// 条件合适时，潮间带的邻居会自己来；不捕捉、不投喂、不采集。

export const TIDE_POOL_CARE = 2;
export const TIDE_POOL_ENV_KEYS = ['depth', 'shade', 'stone', 'plant', 'paper'];
export const TIDE_POOL_ENV_META = {
  depth: { label: '水深', glyph: '深', min: 1, max: 4, hint: '浅 / 中 / 深' },
  shade: { label: '遮荫', glyph: '荫', min: 0, max: 4, hint: '让光进来 / 遮一遮' },
  stone: { label: '礁石', glyph: '石', min: 0, max: 4, hint: '硬底与背阴' },
  plant: { label: '海草', glyph: '草', min: 0, max: 4, hint: '藏身处与食物' },
  paper: { label: '纸气', glyph: '纸', min: 0, max: 2, hint: '泡软的旧页' },
};
export const TIDE_POOL_START_ENV = { depth: 2, shade: 2, stone: 1, plant: 1, paper: 0 };
export const TIDE_POOL_BOUNDS = Object.fromEntries(TIDE_POOL_ENV_KEYS.map((k) => [k, [TIDE_POOL_ENV_META[k].min, TIDE_POOL_ENV_META[k].max]]));

export const TIDE_POOL_ACTIONS = [
  { id: 'deepen', label: '再挖深一点', glyph: '深', hint: '水深 +1 · 更静、更深的池子', changes: { depth: 1 } },
  { id: 'shallow', label: '填回一点沙', glyph: '浅', hint: '水深 −1 · 让浅水露出来', changes: { depth: -1 } },
  { id: 'shade', label: '把旧瓶片挪过来', glyph: '荫', hint: '遮荫 +1 · 给红碗一点阴凉', changes: { shade: 1 } },
  { id: 'sun', label: '把旧瓶片挪开', glyph: '光', hint: '遮荫 −1 · 让光落进水里', changes: { shade: -1 } },
  { id: 'stone', label: '添一块礁石', glyph: '石', hint: '礁石 +1 · 给白扣一块硬底', changes: { stone: 1 } },
  { id: 'plant', label: '理一理海草', glyph: '草', hint: '海草 +1 · 让水里有更多藏身处', changes: { plant: 1 } },
  { id: 'paper', label: '晾一张旧页', glyph: '纸', hint: '纸气 +1 · 把泡软的旧页晾在水边', changes: { paper: 1 } },
];
export const TIDE_POOL_ACTION_BY_ID = Object.fromEntries(TIDE_POOL_ACTIONS.map((a) => [a.id, a]));

/** 七位邻居：条件写 when；名字与字沿用潮间带（小钳 / 白扣 / 红碗 / 灰弦 / 小页），另添灯螺、纸蕨。 */
export const TIDE_POOL_NEIGHBORS = [
  {
    id: 'crab', name: '小钳', species: '招潮蟹', glyph: '钳', color: '#e58b64', x: 24, y: 60,
    when: { stoneMin: 1, depthMin: 1 }, needText: '礁石 ≥1 · 水深 ≥1',
    tagline: '一只螯特别大，走路横着，像在量这片滩有多宽。',
    arrive: '小钳从沙洞口探出半个身子，横着走了两步，又回去把它的沙塔堆高了一点。',
    leave: '小钳缩回沙洞口，等下一次安静。',
  },
  {
    id: 'barnacle', name: '白扣', species: '藤壶', glyph: '扣', color: '#8ba9a3', x: 37, y: 42,
    when: { stoneMin: 2 }, needText: '礁石 ≥2 · 要一块背阴的硬底',
    tagline: '一小簇贴在礁石背阴面。壳上有一圈一圈的纹，像被潮水数过很多遍。',
    arrive: '白扣把一小簇壳贴在新添的礁石上，像几枚小白扣子，把海缝在了石头上。',
    leave: '白扣合上壳，随着潮水退回到更深的石缝里。',
  },
  {
    id: 'anemone', name: '红碗', species: '海葵', glyph: '碗', color: '#e69398', x: 58, y: 66,
    when: { shadeMin: 2, depthMin: 2 }, needText: '遮荫 ≥2 · 水深 ≥2 · 阴凉的一小碗水',
    tagline: '潮池边的一只海葵。触手一开一合，像一只盛着海水的小碗。',
    arrive: '红碗把触手慢慢张开，像一把撑在水里的小伞，盛着一小片斜过来的光。',
    leave: '红碗把触手一根根收回去，缩进石缝里等下一次阴凉。',
  },
  {
    id: 'bird', name: '灰弦', species: '迁徙的候鸟', glyph: '弦', color: '#7d96a9', x: 78, y: 26,
    when: { shadeMax: 1, depthMin: 1, plantMin: 1 }, needText: '遮荫 ≤1 · 水深 ≥1 · 海草 ≥1 · 要看得见天空',
    tagline: '迁徙途中停下来的候鸟。细长的腿，灰白的羽，叫起来像一根被风拨动的弦。',
    arrive: '灰弦落在浅水边，低头啄了一下，又抬头听了一会儿风。它只是路过，歇一歇脚。',
    leave: '灰弦展开翅膀，往另一片更开阔的滩去了。它只是借住一程。',
  },
  {
    id: 'ray', name: '小页', species: '幼年页鲼', glyph: '页', color: '#65c6c2', x: 74, y: 68,
    when: { paperMin: 1, shadeMin: 2, depthMax: 2 }, needText: '纸气 ≥1 · 遮荫 ≥2 · 水深 ≤2 · 浅水与旧页',
    tagline: '两片鳍像翻开的书页，薄得透光。',
    arrive: '小页躺在浅水里，两片鳍像翻开的书页，轻轻扑了一下。晾着的旧页旁边，它好像不那么怕了。',
    leave: '小页沿着浅水滑回深处，鳍尖划开水面，像有人翻过了一页。',
  },
  {
    id: 'lamp-snail', name: '灯螺', species: '会微光的潮池螺', glyph: '螺', color: '#dfb24f', x: 33, y: 28,
    when: { plantMin: 2, shadeMin: 3, depthMin: 2 }, needText: '海草 ≥2 · 遮荫 ≥3 · 水深 ≥2 · 深一点的荫凉',
    tagline: '背上一小盏微光，只在最安静的阴凉里慢慢爬出来。',
    arrive: '灯螺背着一小盏微光，从海草深处慢慢爬出来，在池底划出一条很细的亮线。',
    leave: '灯螺收起微光，慢慢爬回海草最深的影子里去了。',
  },
  {
    id: 'paper-fern', name: '纸蕨', species: '长在旧页边上的蕨', glyph: '蕨', color: '#84b77f', x: 60, y: 34,
    when: { paperMin: 2, plantMin: 2 }, needText: '纸气 ≥2 · 海草 ≥2 · 两张泡软的旧页',
    tagline: '从旧页边上卷起两片新叶，像有人把一页书重新翻开。',
    arrive: '纸蕨从泡软的旧页边上卷起两片新叶，叶脉里还留着几行看不清的字。',
    leave: '纸蕨把叶子慢慢卷回去，像把没读完的那一页轻轻合上。',
  },
];
export const TIDE_POOL_NEIGHBOR_BY_ID = Object.fromEntries(TIDE_POOL_NEIGHBORS.map((n) => [n.id, n]));
export const TIDE_POOL_NEIGHBOR_IDS = TIDE_POOL_NEIGHBORS.map((n) => n.id);

export function tidePoolFits(env, when = {}) {
  if (!env || !when) return false;
  for (const [k, v] of Object.entries(when)) {
    let key = k, op = 'min';
    if (k.endsWith('Min')) { key = k.slice(0, -3); op = 'min'; }
    else if (k.endsWith('Max')) { key = k.slice(0, -3); op = 'max'; }
    const n = Number(env[key]);
    if (!Number.isFinite(n)) return false;
    if (op === 'min' && n < v) return false;
    if (op === 'max' && n > v) return false;
  }
  return true;
}
export function tidePoolEligible(env) {
  return TIDE_POOL_NEIGHBORS.filter((n) => tidePoolFits(env, n.when)).map((n) => n.id);
}
export function tidePoolEnvLabel(env) {
  return TIDE_POOL_ENV_KEYS.map((k) => `${TIDE_POOL_ENV_META[k].label} ${env?.[k] ?? 0}`).join(' · ');
}
export function tidePoolCanAct(tp, actionId) {
  if (!tp || tp.finished || tp.care <= 0) return false;
  const act = TIDE_POOL_ACTION_BY_ID[actionId];
  if (!act) return false;
  return Object.entries(act.changes).every(([k, v]) => {
    const [lo, hi] = TIDE_POOL_BOUNDS[k];
    const next = tp.env[k] + v;
    return next >= lo && next <= hi;
  });
}

function initialLog(eligible) {
  const log = [{ kind: 'tide', text: '第 1 潮。后园的石洼里积了一池潮水：池底有沙，一块小礁石，和一丛刚冒头的海草。' }];
  for (const id of eligible) {
    const n = TIDE_POOL_NEIGHBOR_BY_ID[id];
    if (n) log.unshift({ kind: 'arrive', text: n.arrive });
  }
  return log;
}

export function newTidePool(phase = 1) {
  const tide = Math.max(1, Math.min(12, Math.floor(Number(phase) || 1)));
  const env = { ...TIDE_POOL_START_ENV };
  const eligible = tidePoolEligible(env);
  return {
    tide, care: TIDE_POOL_CARE, env, present: eligible.slice(), everMet: eligible.slice(),
    log: initialLog(eligible), finished: false,
  };
}

/** 读档清洗；缺省旧档由引擎决定是否补池。 */
export function sanitizeTidePool(raw, phase = 1) {
  try {
    if (!raw || typeof raw !== 'object') return null;
    const base = newTidePool(phase);
    const env = { ...base.env };
    if (raw.env && typeof raw.env === 'object') {
      for (const k of TIDE_POOL_ENV_KEYS) {
        const [lo, hi] = TIDE_POOL_BOUNDS[k];
        const v = Number(raw.env[k]);
        if (Number.isFinite(v)) env[k] = Math.max(lo, Math.min(hi, Math.round(v)));
      }
    }
    const eligible = tidePoolEligible(env);
    const rawMet = Array.isArray(raw.everMet) ? raw.everMet.filter((id) => TIDE_POOL_NEIGHBOR_BY_ID[id]) : [];
    const everMet = [...new Set([...rawMet, ...eligible])];
    const finished = raw.finished === true || (Number(phase) || 1) > 12;
    const care = Number.isFinite(raw.care) ? Math.max(0, Math.min(TIDE_POOL_CARE, Math.floor(raw.care))) : TIDE_POOL_CARE;
    const log = Array.isArray(raw.log) ? raw.log.filter((l) => l && typeof l.text === 'string').slice(0, 16) : base.log;
    return {
      tide: Number.isFinite(raw.tide) ? Math.max(1, Math.min(12, Math.floor(raw.tide))) : base.tide,
      care: finished ? 0 : care, env, present: eligible, everMet, log, finished,
    };
  } catch { return null; }
}

export function buildTidePoolArchive(state) {
  const tp = state?.tidePool;
  if (!tp || !tp.finished) return null;
  return {
    start: state.startedAt || 0, tide: tp.tide, env: { ...tp.env },
    present: Array.isArray(tp.present) ? [...tp.present] : [],
    everMet: Array.isArray(tp.everMet) ? [...tp.everMet] : [],
    at: Date.now(),
  };
}
export function withTidePoolArchive(meta, state) {
  const entry = buildTidePoolArchive(state);
  if (!entry) return meta;
  const list = Array.isArray(meta?.tidePools) ? meta.tidePools.filter((e) => e && e.start !== entry.start) : [];
  list.push(entry);
  return { ...meta, tidePools: list.slice(-24) };
}
export function normalizeTidePools(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.filter((e) => e && typeof e === 'object' && Number.isFinite(e.start) && Array.isArray(e.everMet)).slice(-24);
}
