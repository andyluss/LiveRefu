// 所有可玩数值的单一来源：建筑、单位、据点防御、节奏与基础平衡。
// 文本说明与图志在 codex.js；这里只放规则需要的名称与短说明。

export const BALANCE = {
  watchCount: 7,
  watchDuration: 150,
  basePopCap: 32,
  basePowerCap: 10,
  baseComputeRate: 0.02,
  popLumenRate: 0.014,
  startResources: { ice: 160, ore: 120, he3: 45, lumen: 220, compute: 30 },
  startPop: 32,
  trustStart: { vein: 48, neon: 45, falcon: 44, machine: 45, authority: 42 },
  trustAlly: 65,
  trustHostile: 28,
  marketBase: { ice: 2.4, ore: 5.2, he3: 10.0 },
  marketSpread: 0.12,
  marketStep: 8,
  buildRadius: 5,
  repairRange: 2,
  buildAssistRange: 2,
  guardAggro: 4,
  guardLeash: 4,
  raidKillBounty: 22,
  rogueKillBounty: 18,
  sightBase: 4,
  districtStrongholdHp: 520,
  districtDefense: { dmg: 11, range: 3, cooldown: 1.7 },
  coreHp: 1100,
  coreDefense: { dmg: 16, range: 3, cooldown: 1.5 },
  popGrowthBase: 3,
  popGrowthClinic: 2,
};

export const BUILDINGS = {
  core: {
    id: 'core', name: '归灯枢核', en: 'HOMELAMP CORE', glyph: '灯', buildable: false,
    role: '指挥 · 防御',
    desc: '归灯站的旧中继塔。它倒了，夜港就真的黑了。',
    cost: {}, buildTime: 0, hp: BALANCE.coreHp, power: 2, jobs: 8, defense: BALANCE.coreDefense,
    order: 0,
  },
  stronghold: {
    id: 'stronghold', name: '街区核心', en: 'DISTRICT CORE', glyph: '垒', buildable: false,
    role: '据点 · 防御',
    desc: '每个街区的灯与账都从这座楼里过。打空它，街区就换一个掌灯的人。',
    cost: {}, buildTime: 0, hp: BALANCE.districtStrongholdHp, power: 0, jobs: 0, defense: BALANCE.districtDefense,
    order: 0,
  },
  ice_rig: {
    id: 'ice_rig', name: '挥冰井', en: 'VOLATILE RIG', glyph: '冰', buildable: true,
    role: '采集 · 冰晶', desc: '只能建在冰晶节点上。把冻在氮冰里的挥发物抽上来，供整座夜港呼吸。',
    cost: { ice: 18, ore: 30, lumen: 28 }, buildTime: 7, hp: 220, power: 3, jobs: 6,
    node: 'ice', extract: 'ice', baseRate: 0.58, order: 1,
  },
  ore_rig: {
    id: 'ore_rig', name: '堇晶井', en: 'VIOLET SHAFT', glyph: '堇', buildable: true,
    role: '采集 · 堇晶', desc: '只能建在堇晶节点上。切开 tholin 壳，把发着紫光的晶格一筐筐吊上来。',
    cost: { ice: 24, ore: 24, lumen: 36 }, buildTime: 8, hp: 230, power: 4, jobs: 6,
    node: 'ore', extract: 'ore', baseRate: 0.4, order: 2,
  },
  he3_rig: {
    id: 'he3_rig', name: '氦三塔', en: 'HELIUM-3 WELL', glyph: '氦', buildable: true,
    role: '采集 · 氦三', desc: '只能建在氦三节点上。从冰火山缝里收氦三，点灯、造机、跑远航都得靠它。',
    cost: { ice: 30, ore: 42, he3: 6, lumen: 46 }, buildTime: 10, hp: 240, power: 4, jobs: 5,
    node: 'he3', extract: 'he3', baseRate: 0.24, order: 3,
  },
  hab: {
    id: 'hab', name: '鸽笼居舱', en: 'PIGEON STACK', glyph: '居', buildable: true,
    role: '民生 · 人口', desc: '一排叠起来的暖壳居舱，被叫成鸽笼。不好看，但比睡在井口强。人口上限 +18。',
    cost: { ice: 36, ore: 34, lumen: 34 }, buildTime: 8, hp: 260, power: 1, jobs: 2,
    popCap: 18, order: 4,
  },
  power: {
    id: 'power', name: '燃灯站', en: 'LAMP PLANT', glyph: '电', buildable: true,
    role: '能源 · 供电', desc: '把氦三点成灯。供电上限 +16；电不够时，所有生产都会慢下来。',
    cost: { ice: 24, ore: 40, lumen: 30 }, buildTime: 8, hp: 240, power: 0, jobs: 2,
    powerCap: 16, order: 5,
  },
  garrison: {
    id: 'garrison', name: '守备坞', en: 'GARRISON BAY', glyph: '备', buildable: true,
    role: '军备 · 训练', desc: '夜巡队的训练场与整备间。有它，才能把新兵和机兵送上前线。',
    cost: { ice: 32, ore: 52, lumen: 42 }, buildTime: 10, hp: 340, power: 3, jobs: 8, order: 6,
  },
  relay: {
    id: 'relay', name: '镜域中继', en: 'MIRROR RELAY', glyph: '镜', buildable: true,
    role: '算力 · 镜域', desc: '把街巷里的旧光纤接回镜域主干。算力 +0.16/秒，技术研究靠它。',
    cost: { ice: 28, ore: 48, lumen: 44 }, buildTime: 10, hp: 250, power: 3, jobs: 4,
    computeRate: 0.16, order: 7,
  },
  market: {
    id: 'market', name: '不夜集市', en: 'NIGHT BAZAAR', glyph: '市', buildable: true,
    role: '贸易 · 暗盘', desc: '灯牌、摊位与一条只收现币的后巷。灯币 +0.35/秒，并开放「暗盘出货」。',
    cost: { ice: 30, ore: 38, lumen: 54 }, buildTime: 10, hp: 270, power: 3, jobs: 6,
    lumenRate: 0.35, order: 8,
  },
  turret: {
    id: 'turret', name: '哨戒塔', en: 'SENTRY MAST', glyph: '塔', buildable: true,
    role: '防御 · 自动开火', desc: '自动锁定三格内的敌人。塔不会问对方是谁，只认信号。',
    cost: { ice: 18, ore: 44, lumen: 32 }, buildTime: 7, hp: 320, power: 1, jobs: 1,
    defense: { dmg: 16, range: 3, cooldown: 1.25 }, order: 9,
  },
  clinic: {
    id: 'clinic', name: '义体诊所', en: 'CHROME CLINIC', glyph: '医', buildable: true,
    role: '民生 · 街面', desc: '换冷却管、修旧义体、给夜班的人开一剂安眠。人口上限 +4，更账时街面与镜域都会更好看。',
    cost: { ice: 32, ore: 30, he3: 8, lumen: 40 }, buildTime: 9, hp: 260, power: 2, jobs: 5,
    popCap: 4, order: 10,
  },
  dock: {
    id: 'dock', name: '远航埠', en: 'FARHAVEN DOCK', glyph: '埠', buildable: true,
    role: '远征 · 星图', desc: '给测绘探针与设标队一个泊位。每座远航埠 +1 支可同时行动的远征队。',
    cost: { ice: 38, ore: 56, he3: 12, lumen: 54 }, buildTime: 12, hp: 310, power: 3, jobs: 5,
    dock: true, order: 11,
  },
};

export const BUILD_ORDER = ['ice_rig', 'ore_rig', 'he3_rig', 'power', 'hab', 'garrison', 'relay', 'market', 'turret', 'clinic', 'dock'];
export const BUILDABLE = BUILD_ORDER.map((id) => BUILDINGS[id]);

export const UNITS = {
  worker: {
    id: 'worker', name: '工蜂', en: 'HIVE MECHANIC', glyph: '蜂', role: '工蜂 · 不参战',
    desc: '会修会焊的六足小机。靠近在建建筑可加速施工，也会自动修补附近的受损建筑。',
    cost: { ice: 14, ore: 10, lumen: 16 }, trainTime: 5, hp: 70, dmg: 0, range: 0, cooldown: 1,
    speed: 1.35, aggro: 0, source: 'core', order: 1,
  },
  patrol: {
    id: 'patrol', name: '夜巡队', en: 'NIGHT PATROL', glyph: '巡', role: '步兵 · 近距',
    desc: '猫裔夜巡小队：一副旧甲、一支短铳、一盏肩灯。便宜、耐跑，能顶住矿道里的脏活。',
    cost: { ore: 22, lumen: 36 }, trainTime: 6, hp: 130, dmg: 11, range: 1, cooldown: 0.85,
    speed: 1.15, aggro: 2, source: 'garrison', order: 2,
  },
  drone: {
    id: 'drone', name: '萤火', en: 'FIREFLY DRONE', glyph: '萤', role: '侦察 · 轻火力',
    desc: '三叶旋翼的萤火机，飞得快、看得远、挨不了一发。适合探路、骚扰与追残血。',
    cost: { ore: 8, lumen: 26 }, trainTime: 4, hp: 55, dmg: 5, range: 2, cooldown: 0.7,
    speed: 1.75, aggro: 2, source: 'garrison', order: 3,
  },
  mech: {
    id: 'mech', name: '铆钉机兵', en: 'RIVET WALKER', glyph: '铆', role: '重装 · 攻坚',
    desc: '双足外骨骼，肩上一门旧矿用铳。慢，但能顶着哨戒塔走到街区门口。需「外骨骼框架」。',
    cost: { ore: 55, he3: 12, lumen: 70 }, trainTime: 11, hp: 310, dmg: 26, range: 2, cooldown: 1.35,
    speed: 0.7, aggro: 2, source: 'garrison', reqTech: 'exoframe', order: 4,
  },
  ghost: {
    id: 'ghost', name: '噪灵', en: 'GHOST SIGNAL', glyph: '噪', role: '电子战 · 对建筑',
    desc: '背着旧天线阵列的改造人。它的枪声很小，但能让整座楼的控制回路短暂失明。需「信号战」。',
    cost: { ore: 28, lumen: 55, compute: 12 }, trainTime: 8, hp: 85, dmg: 9, range: 2, cooldown: 1.0,
    speed: 1.25, aggro: 2, source: 'garrison', reqTech: 'signal_war', vsBuilding: 2.5, order: 5,
  },
};

export const UNIT_ORDER = ['worker', 'patrol', 'drone', 'mech', 'ghost'];
export const UNIT_BY_ID = UNITS;

// 守军：每个街区在开局时的驻防（不含街区核心自身的防御）。
export const GUARD_SETS = {
  deepwell: ['patrol', 'patrol', 'mech'],
  nightstreet: ['patrol', 'patrol', 'drone', 'drone'],
  falconpost: ['patrol', 'patrol', 'mech'],
  machineyard: ['patrol', 'mech', 'drone'],
  auditpost: ['patrol', 'patrol', 'mech', 'drone'],
};

// 黑潮机群：二/四/六更初从地图边缘涌入的失联机群。
export const ROGUE_WAVES = {
  2: ['patrol', 'patrol', 'drone'],
  4: ['patrol', 'patrol', 'mech', 'drone'],
  6: ['patrol', 'patrol', 'patrol', 'mech', 'drone'],
};

// 某一方翻脸时从该方据点派出的施压队（六署不派队，走审计）。
export const HOSTILE_RAIDS = {
  vein: ['patrol', 'patrol', 'mech'],
  neon: ['patrol', 'patrol', 'drone'],
  falcon: ['patrol', 'patrol', 'mech'],
  machine: ['patrol', 'mech'],
};

export const RESOURCES = {
  ice: { id: 'ice', name: '冰晶', en: 'VOLATILE ICE', glyph: '冰', color: '#8bbff0', desc: '挥发物冰：呼吸、冷却、居舱与施工的底料。' },
  ore: { id: 'ore', name: '堇晶', en: 'VIOLET SHALE', glyph: '堇', color: '#d294ff', desc: '紫褐色 tholin-金属晶格：建材、武器与超导线圈。' },
  he3: { id: 'he3', name: '氦三', en: 'HELIUM-3', glyph: '氦', color: '#ffd37c', desc: '冰火山缝里的聚变燃料：点灯、造机、远航。' },
  lumen: { id: 'lumen', name: '灯币', en: 'LUMEN', glyph: '灯', color: '#ffe4a3', desc: '夜港结算货币。有人用它买灯，有人用它买沉默。' },
  compute: { id: 'compute', name: '算力', en: 'COMPUTE', glyph: '算', color: '#74efc0', desc: '镜域中的思考配额：研究技术、测绘星图、雇噪灵。' },
};
export const RESOURCE_ORDER = ['ice', 'ore', 'he3', 'lumen', 'compute'];

export const WATCH_META = [
  { n: 1, name: '一更 · 落钥', time: '21:00–23:00', en: 'FIRST WATCH · THE KEY TURNS' },
  { n: 2, name: '二更 · 矿灯', time: '23:00–01:00', en: 'SECOND WATCH · MINE LAMP' },
  { n: 3, name: '三更 · 假面', time: '01:00–03:00', en: 'THIRD WATCH · MASQUERADE' },
  { n: 4, name: '四更 · 军单', time: '03:00–05:00', en: 'FOURTH WATCH · THE PROCUREMENT' },
  { n: 5, name: '五更 · 停摆', time: '05:00–07:00', en: 'FIFTH WATCH · THE STOPPAGE' },
  { n: 6, name: '六更 · 断线', time: '07:00–09:00', en: 'SIXTH WATCH · DISCONNECT' },
  { n: 7, name: '七更 · 启明', time: '09:00–11:00', en: 'SEVENTH WATCH · DAYBREAK' },
];

export const ORDER_CHANNEL_STYLE = {
  net: { label: '镜域', color: '#ff7bb5', glyph: '镜' },
  street: { label: '街面', color: '#ffd37c', glyph: '街' },
  shadow: { label: '暗账', color: '#ab9ae0', glyph: '暗' },
};
