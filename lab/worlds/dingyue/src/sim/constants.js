// 《锭月 · 长班》模拟层常量：物料、配方、设备、地图与数值。
// 这是数值的唯一来源；文案层只消费这里导出的名字/描述/数字。

export const GRID = Object.freeze({ cols: 13, rows: 9 });

/** 方向：E=0, S=1, W=2, N=3（x 向右、y 向下） */
export const DIRS = Object.freeze([
  Object.freeze({ x: 1, y: 0, key: 'E', name: '东' }),
  Object.freeze({ x: 0, y: 1, key: 'S', name: '南' }),
  Object.freeze({ x: -1, y: 0, key: 'W', name: '西' }),
  Object.freeze({ x: 0, y: -1, key: 'N', name: '北' }),
]);
export const DIR_KEYS = DIRS.map((d) => d.key);

export const TILE = Object.freeze({ GROUND: 'ground', ICE: 'ice', SAND: 'sand', GAS: 'gas', DOCK: 'dock' });
export const RESOURCE_LABEL = Object.freeze({ ice: '冰晶矿点', sand: '铁砂矿点', gas: '氦气矿点' });

export const BELT_TRAVEL_SECONDS = 0.55;
export const BELT_SPEED = 1 / BELT_TRAVEL_SECONDS;
export const INPUT_CAP = 8;
export const OUTPUT_CAP = 4;
export const BASE_POWER_QUOTA = 30;
export const POWER_UPGRADE_KW = 6;
export const POWER_UPGRADE_COST = 28;
export const MAX_POWER_UPGRADES = 6;
export const WARTIME_THRESHOLD = 55;
export const WARTIME_POWER_PENALTY = 4;
export const WARTIME_OVERHEAD_SURCHARGE = 8;
export const START_CASH = 320;
export const START_STATS = Object.freeze({ credit: 54, labor: 50, machine: 46, tension: 22, boom: 58 });
export const OVERLOAD_MIN_EFFICIENCY = 0.55;
export const DEMOLISH_REFUND_RATE = 0.5;
export const SHIFT_COUNT = 10;

/**
 * 物料表。`price` 是余货基准牌价；实际牌价 = round(price × (0.75 + 景气/200))。
 * `shape` 给 3D 场景与 SVG 图标共用。
 */
export const ITEMS = Object.freeze({
  ice: {
    id: 'ice', name: '冰晶', en: 'CRYO ICE', sym: '冰', price: 2, color: '#83ece8', dim: '#2b8e96',
    shape: 'crystal', desc: '潮眼井里结出的青蓝冰晶，含氘冰。',
  },
  sand: {
    id: 'sand', name: '铁砂', en: 'REGOLITH', sym: '砂', price: 1, color: '#e3a066', dim: '#8a4f2d',
    shape: 'grains', desc: '锈脊表面的赤铁矿砂，等一炉电弧把它炼成钢。',
  },
  he3: {
    id: 'he3', name: '氦-3', en: 'HELIUM-3', sym: '氦', price: 4, color: '#ffe188', dim: '#9a7a32',
    shape: 'gas', desc: '氦脉里抽出的金色轻气，冷媒与点火阵的引子。',
  },
  deut: {
    id: 'deut', name: '氘浆', en: 'DEUTERIUM', sym: '氘', price: 5, color: '#63d6d5', dim: '#246b72',
    shape: 'drop', desc: '冰晶裂解后的蓝绿重水浆，装在搪瓷管里晃荡。',
  },
  steel: {
    id: 'steel', name: '钢锭', en: 'STEEL INGOT', sym: '钢', price: 7, color: '#c5d2ce', dim: '#64736f',
    shape: 'ingot', desc: '电弧炉里炼出的合金钢锭，还带着炉温。',
  },
  shell: {
    id: 'shell', name: '压力壳', en: 'PRESSURE SHELL', sym: '壳', price: 11, color: '#f0e3c6', dim: '#8e7d5d',
    shape: 'shell', desc: '冲压成形的点火芯承压壳体，搪瓷奶白色。',
  },
  coil: {
    id: 'coil', name: '超导线圈', en: 'SUPERCOIL', sym: '圈', price: 16, color: '#ff9b5c', dim: '#91472a',
    shape: 'coil', desc: '绕线机一圈圈缠出来的铜橙色磁体，中心有冷光。',
  },
  coolant: {
    id: 'coolant', name: '冷媒罐', en: 'COOLANT', sym: '冷', price: 22, color: '#8ce7f1', dim: '#2f7c8c',
    shape: 'can', desc: '氘浆与氦-3 配成的冷媒，让馈电超导环不发烧。',
  },
  core: {
    id: 'core', name: '星核点火芯', en: 'IGNITION CORE', sym: '芯', price: 58, color: '#ffbd63', dim: '#b05f23',
    shape: 'core', desc: '一枚拳头大的点火芯，能让白炉四期的一小段天幕亮起来。',
  },
});

export const ITEM_ORDER = Object.freeze(['ice', 'sand', 'he3', 'deut', 'steel', 'shell', 'coil', 'coolant', 'core']);

export const MACHINE_GROUPS = Object.freeze([
  { id: 'extract', label: '采掘', en: 'EXTRACT' },
  { id: 'refine', label: '精炼', en: 'REFINE' },
  { id: 'make', label: '制造', en: 'MAKE' },
  { id: 'logistics', label: '物流', en: 'LOGISTICS' },
]);

/**
 * 设备表。`input` 用 { item: qty } 表示；`output` 是单个产物。
 * `node` 有值表示这是采集设备，只能放在对应矿点。
 */
export const MACHINES = Object.freeze({
  icewell: {
    id: 'icewell', name: '采冰井', en: 'CRYO WELL', group: 'extract', node: 'ice',
    cost: 18, power: 2, cycle: 3.0, input: {}, output: 'ice',
    blurb: '在潮眼井的蓝冰上打一口井，把冰晶一篮篮提上来。',
    detail: '只能建在冰晶矿点。井口有青色玻璃罩与慢转的刮冰盘。',
    svg: 'icewell',
  },
  sandwell: {
    id: 'sandwell', name: '选砂井', en: 'ORE SORTER', group: 'extract', node: 'sand',
    cost: 16, power: 2, cycle: 3.0, input: {}, output: 'sand',
    blurb: '磁辊从锈脊的赤砂里挑出铁砂。',
    detail: '只能建在铁砂矿点。橙色的磁选滚筒会把废渣甩到一边。',
    svg: 'sandwell',
  },
  gaswell: {
    id: 'gaswell', name: '集气塔', en: 'HELIUM DERRICK', group: 'extract', node: 'gas',
    cost: 26, power: 3, cycle: 4.0, input: {}, output: 'he3',
    blurb: '罩住氦脉往上冒的金色气流，把氦-3 收进钢瓶。',
    detail: '只能建在氦气矿点。塔顶的玻璃球与风向袋会慢慢转。',
    svg: 'gaswell',
  },
  cracker: {
    id: 'cracker', name: '裂解塔', en: 'CRYO CRACKER', group: 'refine',
    cost: 28, power: 3, cycle: 3.0, input: { ice: 1 }, output: 'deut',
    blurb: '冰晶进，氘浆出。玻璃裂解管里永远有气泡往上走。',
    detail: '1 冰晶 → 1 氘浆。塔身有一根被炉火映成青绿色的玻璃管。',
    svg: 'cracker',
  },
  arc: {
    id: 'arc', name: '电弧炉', en: 'ARC FURNACE', group: 'refine',
    cost: 30, power: 4, cycle: 3.4, input: { sand: 1 }, output: 'steel',
    blurb: '两根碳棒之间拉出一道橙白的弧，把铁砂烧成钢锭。',
    detail: '1 铁砂 → 1 钢锭。炉门缝里有橙光，烟囱会冒一小团蒸汽。',
    svg: 'arc',
  },
  press: {
    id: 'press', name: '冲压台', en: 'SHELL PRESS', group: 'make',
    cost: 28, power: 3, cycle: 2.8, input: { steel: 1 }, output: 'shell',
    blurb: '冲头落下，钢锭被压成奶白色的压力壳。',
    detail: '1 钢锭 → 1 压力壳。门型机架，冲头会随进度抬起、落下。',
    svg: 'press',
  },
  winder: {
    id: 'winder', name: '绕线机', en: 'COIL WINDER', group: 'make',
    cost: 38, power: 4, cycle: 4.2, input: { steel: 1, deut: 1 }, output: 'coil',
    blurb: '把钢芯与氘浆一层层绕成超导线圈。',
    detail: '1 钢锭 + 1 氘浆 → 1 超导线圈。线盘会一圈圈转，最费眼力。',
    svg: 'winder',
  },
  mixer: {
    id: 'mixer', name: '冷媒站', en: 'COOLANT STATION', group: 'make',
    cost: 34, power: 3, cycle: 3.2, input: { deut: 1, he3: 1 }, output: 'coolant',
    blurb: '氘浆里压进氦-3，一罐能让超导环冷静下来的冷媒。',
    detail: '1 氘浆 + 1 氦-3 → 1 冷媒罐。球形罐外壁结着一层薄霜。',
    svg: 'mixer',
  },
  assembler: {
    id: 'assembler', name: '总装台', en: 'CORE ASSEMBLER', group: 'make',
    cost: 52, power: 6, cycle: 6.0, input: { shell: 1, coil: 1 }, output: 'core',
    blurb: '把压力壳与超导线圈合拢，点亮那一小粒星核。',
    detail: '1 压力壳 + 1 超导线圈 → 1 星核点火芯。三环总装架，中央会亮。',
    svg: 'assembler',
  },
  belt: {
    id: 'belt', name: '传送带', en: 'CONVEYOR', group: 'logistics', cost: 1, power: 0,
    blurb: '一格格铺过去。箭头指进去，料才进得去；箭头不指回机器，料就出得来。',
    detail: '拖动铺设；右键 / Esc 取消。拆带不返焦，但很快。',
    svg: 'belt',
  },
});

export const MACHINE_ORDER = Object.freeze(['icewell', 'sandwell', 'gaswell', 'cracker', 'arc', 'press', 'winder', 'mixer', 'assembler', 'belt']);

/** 当前班次的固定地图：13×9，3 冰晶矿、4 铁砂矿、2 氦气矿、1 出货闸。 */
export const LAYOUT = Object.freeze({
  cols: GRID.cols,
  rows: GRID.rows,
  nodes: Object.freeze([
    Object.freeze({ x: 0, y: 1, kind: 'ice' }),
    Object.freeze({ x: 0, y: 4, kind: 'ice' }),
    Object.freeze({ x: 9, y: 8, kind: 'ice' }),
    Object.freeze({ x: 2, y: 8, kind: 'sand' }),
    Object.freeze({ x: 4, y: 8, kind: 'sand' }),
    Object.freeze({ x: 7, y: 8, kind: 'sand' }),
    Object.freeze({ x: 10, y: 8, kind: 'sand' }),
    Object.freeze({ x: 8, y: 0, kind: 'gas' }),
    Object.freeze({ x: 11, y: 8, kind: 'gas' }),
  ]),
  dock: Object.freeze({ x: 12, y: 4 }),
});

/** 三、四星之类的基础世界事实，给 UI / 校验脚本引用。 */
export const WORLD = Object.freeze({
  title: '锭月 · 长班',
  en: 'INGOT MOON: THE LONG SHIFT',
  star: '白炉',
  system: '熔青星系',
  planet: '钴穹',
  moon: '锭月',
  port: '第七码头',
  shop: '三号车间',
  year: '班历七十三年',
  month: '霜月',
  tagline: '把一颗月亮，接进流水线。',
  epigraph: '原子能许诺一切，账本问你要抵押。',
  powerCapLabel: '馈电额度',
});

export const CHOICE_EFFECT_LABELS = Object.freeze({
  cash: '现金', credit: '信约', labor: '班盟', machine: '机工', tension: '战云', boom: '景气',
});

export const MOD_LABELS = Object.freeze({
  speed: '班效', power: '本班馈电', payMul: '本班酬金',
});
