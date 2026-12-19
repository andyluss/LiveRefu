// 金稔纪 · 万穗长明 — 世界基础数据
// 这里是「数值与名词的唯一事实源」：模拟、界面、3D 与叙事的 id 都从这份文件对齐。
// 文案长文在 codex.js / dossiers.js / events.js / endings.js / heart.js；改数值先改这里。

export const WORLD = {
  title: '金稔纪',
  subtitle: '万穗长明',
  titleEn: 'JINREN CHRONICLE',
  subtitleEn: 'THE EVERLIT HARVEST',
  tagline: '把一年的光，收进灶火里。',
  shortTagline: '把一年的光，收进灶火里。',
  star: '丰垣',
  starSystem: '丰垣星系',
  planet: '金稔',
  planetEn: 'JINREN',
  planetOrdinal: '第三行星',
  region: '九穗原 · 长明庄',
  household: '长明灶',
  calendar: '归禾历 312 年',
  yearName: '金潮之年',
  species: '禾裔',
  currency: '穗券',
  currencyUnit: '券',
  grainUnit: '担',
  saveKey: 'jinren.save.v1',
  metaKey: 'jinren.meta.v1',
  version: '1.0.4',
  verdicts: {
    house: '六口人，五块田，一渠活水。',
    rule: '三工一灯，十二候。种什么、卖什么、护什么，都由你落笔。',
  },
  // 标题页脚与世界卡片用的硬事实（数值与 world-bible 对齐）
  facts: [
    { value: '0.96', unit: 'R⊕', label: '半径' },
    { value: '0.89', unit: 'g', label: '重力' },
    { value: '26.6', unit: 'h', label: '昼夜' },
    { value: '40.8', unit: '%', label: '水覆盖' },
    { value: '54', unit: '%', label: '星系口粮' },
    { value: '01', unit: '枚', label: '镰月' },
  ],
  orbit: {
    starType: 'G8V 黄矮星',
    starAge: '52 亿年',
    distanceAu: '1.06 AU',
    yearDays: 360,
    yearHours: '约 399 地球日',
    waterPercent: 40.8,
    landPercent: 59.2,
    moon: '镰月（单卫星）',
    population: '约 1.9 亿禾裔',
    systemPopulation: '约 5.6 亿',
    foodShare: '占丰垣星系口粮的 54%',
    neighbours: ['赤砺', '澄澜', '风砧', '长夜', '远钟'],
  },
  seasons: ['醒禾季', '长穗季', '金潮季', '藏雪季'],
};

export const SEASONS = [
  {
    id: 'spring', no: 1, name: '醒禾', en: 'Awakening', span: [1, 3], color: '#859a5c',
    line: '把种子交给土。', months: '第 1–3 候',
  },
  {
    id: 'summer', no: 2, name: '长穗', en: 'Growing', span: [4, 6], color: '#557d5f',
    line: '风一过，田里起浪。', months: '第 4–6 候',
  },
  {
    id: 'autumn', no: 3, name: '金潮', en: 'Golden Tide', span: [7, 9], color: '#cf9638',
    line: '万事让一让，让麦子先回家。', months: '第 7–9 候',
  },
  {
    id: 'winter', no: 4, name: '藏雪', en: 'Keeping', span: [10, 12], color: '#73818c',
    line: '把一年的光，收进暗处。', months: '第 10–12 候',
  },
];

export const SEASON_BY_ID = Object.fromEntries(SEASONS.map((s) => [s.id, s]));

// 一候 = 三十日；一年十二候，三百六十日。游戏只走过金潮年这十二候。
export const TURN_META = [
  {
    turn: 1, seasonId: 'spring', ord: '第一候', name: '惊穗', sub: '土醒，穗也醒。',
    weather: 'warmSun', hint: '把第一把种子交给土。先看田，再开犁。',
    prompt: '去田垄，选一块田，落下今年的第一把种子。',
  },
  {
    turn: 2, seasonId: 'spring', ord: '第二候', name: '分雨', sub: '春雨分行，水薄如油。',
    weather: 'drizzle', hint: '水簿上的每一笔，都有人盯着。',
    prompt: '雨会自己落，水筹要省着用。留意墒情。',
  },
  {
    turn: 3, seasonId: 'spring', ord: '第三候', name: '秧信', sub: '插下的不只是秧。',
    weather: 'softSun', hint: '老种与新种，各有各的道理。',
    prompt: '第 3 候是金穗麦最后的播种窗口；过了这候，只能等来年。',
  },
  {
    turn: 4, seasonId: 'summer', ord: '第四候', name: '薰风', sub: '南风一过，田里起浪。',
    weather: 'dryWind', hint: '旱风要来了，水要省着用。',
    prompt: '旱风一吹，全田失墒。该开闸，或者补灌了。',
  },
  {
    turn: 5, seasonId: 'summer', ord: '第五候', name: '灌浆', sub: '麦粒往里灌月光。',
    weather: 'cloudy', hint: '环港的粮船，改了道。',
    prompt: '麦子正在灌浆，田里不能旱。油葵也可以下种了。',
  },
  {
    turn: 6, seasonId: 'summer', ord: '第六候', name: '芒信', sub: '穗上生芒，人也有芒。',
    weather: 'nightRain', hint: '雾岭的牛，越了旧界。',
    prompt: '夜雨正来；这是最后的管水窗口。第 7 候，金潮就到了。',
  },
  {
    turn: 7, seasonId: 'autumn', ord: '第七候', name: '初金', sub: '第一块田金了。',
    weather: 'golden', hint: '头镰落下去，一年就有了颜色。',
    prompt: '最早播下的金穗麦熟了。先收熟的；油葵还可以赶晚种。',
  },
  {
    turn: 8, seasonId: 'autumn', ord: '第八候', name: '开镰', sub: '万事让一让，让麦子先回家。',
    weather: 'golden', hint: '金潮变盘。仓门与秤，都看你。',
    prompt: '开镰。所有成熟的金穗麦都该收了；没熟的也快了。',
  },
  {
    turn: 9, seasonId: 'autumn', ord: '第九候', name: '金潮', sub: '风从九穗原尽头吹来。',
    weather: 'golden', hint: '粮契到期，雾岭有火。',
    prompt: '金潮最盛的一候。青穗契在本候入夜时交割。',
  },
  {
    turn: 10, seasonId: 'winter', ord: '第十候', name: '归仓', sub: '把一年的光，收进暗处。',
    weather: 'coolRain', hint: '新麦归仓；有些账要慢慢算。',
    prompt: '凉雨落下来。能收的赶紧收——初霜就在下一候。',
  },
  {
    turn: 11, seasonId: 'winter', ord: '第十一候', name: '霜信', sub: '霜一落，账就清了。',
    weather: 'firstFrost', hint: '霜前最后一晚，把该收的收好。',
    prompt: '初霜将在本候入夜时落下。田里没收的庄稼，会留在田里。',
  },
  {
    turn: 12, seasonId: 'winter', ord: '第十二候', name: '守岁', sub: '留一盏灯，给没回来的人。',
    weather: 'lightSnow', hint: '团年饭上，把这一年说给家里人听。',
    prompt: '落灯之前，再陪家里人坐一坐。把守岁灯点上，就过年了。',
  },
];
export const TURN_BY_NO = Object.fromEntries(TURN_META.map((t) => [t.turn, t]));

export const WEATHER = {
  warmSun: {
    key: 'warmSun', name: '晴暖', temp: 17, tone: 'dawn', glyph: 'sun',
    rain: 0, evap: 7, growth: 1.0, desc: '风里有新土的味道。',
  },
  drizzle: {
    key: 'drizzle', name: '细雨', temp: 14, tone: 'rain', glyph: 'rain',
    rain: 11, evap: 3, growth: 1.05, desc: '雨脚很细，刚好润到根。',
  },
  softSun: {
    key: 'softSun', name: '薄晴', temp: 19, tone: 'clear', glyph: 'sun',
    rain: 0, evap: 8, growth: 1.0, desc: '云薄，日头正好。',
  },
  dryWind: {
    key: 'dryWind', name: '旱风', temp: 26, tone: 'wind', glyph: 'wind',
    rain: 0, evap: 15, growth: 0.92, desc: '南风带火，田土一天一个样。',
  },
  cloudy: {
    key: 'cloudy', name: '浮云', temp: 23, tone: 'cloud', glyph: 'cloud',
    rain: 0, evap: 7, growth: 0.98, desc: '云影从麦尖上慢慢走过。',
  },
  nightRain: {
    key: 'nightRain', name: '夜雨', temp: 22, tone: 'rain', glyph: 'rain',
    rain: 15, evap: 4, growth: 1.05, desc: '夜里落雨，清晨听见根在喝水。',
  },
  golden: {
    key: 'golden', name: '金阳', temp: 24, tone: 'gold', glyph: 'sun',
    rain: 0, evap: 8, growth: 1.0, desc: '日头把九穗原晒成一面金鼓。',
  },
  coolRain: {
    key: 'coolRain', name: '凉雨', temp: 12, tone: 'rain', glyph: 'rain',
    rain: 9, evap: 5, growth: 0.96, desc: '秋雨带着凉意，催人归仓。',
  },
  firstFrost: {
    key: 'firstFrost', name: '初霜', temp: 2, tone: 'frost', glyph: 'frost',
    rain: 0, evap: 6, growth: 0.35, desc: '霜落在穗上；还没回家的庄稼，要留在田里了。',
  },
  lightSnow: {
    key: 'lightSnow', name: '薄雪', temp: -2, tone: 'snow', glyph: 'snow',
    rain: 3, evap: 3, growth: 0, desc: '雪很轻，压住了整年的声音。',
  },
};

// 五谷。进度 0–100；每候按 baseGrowth × 天时 × 草情 生长，缺水或草情差会掉速。
// soilCost 为正 = 收一茬耗地力；为负 = 还地力（豆青）。
export const CROP_ORDER = ['wheat', 'sorghum', 'oil', 'bean', 'flax'];

export const CROPS = {
  wheat: {
    id: 'wheat', name: '金穗麦', en: 'Golden Ear', glyph: '麦', color: '#d7a543',
    line: '长明灶的主粮。沉，稳，也最耗地力。',
    yieldPerMu: 3.2, basePrice: 6.0, baseGrowth: 18, waterNeed: 44, soilCost: 9,
    sowTurns: [1, 2, 3], seedCostPerMu: 0, seedKind: 'wheat',
    tag: '主粮 · 稳 · 可用老种',
    fieldNote: '第 1–3 候播种；约 5–6 候成熟。第 11 候入夜落霜，务必在霜前开镰。',
    use: '口粮、面、头镰饼；也最压得住金潮。',
  },
  sorghum: {
    id: 'sorghum', name: '甜黍', en: 'Sweet Sorghum', glyph: '黍', color: '#bc7439',
    line: '耐旱、早熟。秆子甜，酒也甜。',
    yieldPerMu: 3.6, basePrice: 4.6, baseGrowth: 22, waterNeed: 26, soilCost: 7,
    sowTurns: [1, 2, 3, 4], seedCostPerMu: 1.4, seedKind: 'bought',
    tag: '耐旱 · 早熟 · 可接秋油葵',
    fieldNote: '第 1–4 候播种；约 5 候成熟。收得早，可赶在第 7 候前再接一茬油葵（地力要够）。',
    use: '甜黍酒、糖稀与饲料；旱年最靠得住。',
  },
  oil: {
    id: 'oil', name: '油葵', en: 'Oil Sunflower', glyph: '葵', color: '#e5bd44',
    line: '一根秆子顶一轮小太阳，省水，值钱。',
    yieldPerMu: 2.1, basePrice: 8.4, baseGrowth: 28, waterNeed: 28, soilCost: 6,
    sowTurns: [4, 5, 6, 7], seedCostPerMu: 2.0, seedKind: 'bought',
    tag: '省水 · 价高 · 夏播秋收',
    fieldNote: '第 4–7 候播种；约 4 候成熟。最晚第 7 候下种，才赶得及霜前。',
    use: '榨油，灯用与食用都缺不得。',
  },
  bean: {
    id: 'bean', name: '豆青', en: 'Green Pulse', glyph: '豆', color: '#748b51',
    line: '收一茬豆，还一茬地力。土也喜欢它。',
    yieldPerMu: 2.0, basePrice: 4.9, baseGrowth: 34, waterNeed: 30, soilCost: -12,
    sowTurns: [1, 2, 3, 4, 5], seedCostPerMu: 1.6, seedKind: 'bought',
    tag: '养地 +12 · 早熟 · 可接秋茬',
    fieldNote: '第 1–5 候播种；约 3 候成熟。开镰后地力 +12；收完可接油葵。',
    use: '豆饭、豆酱、豆饼；也是给下一茬留的肥。',
  },
  flax: {
    id: 'flax', name: '蓝麻', en: 'Blue Flax', glyph: '麻', color: '#7480ae',
    line: '开一田蓝花，织一匹好布。娇气，喝水多。',
    yieldPerMu: 2.3, basePrice: 8.8, baseGrowth: 20, waterNeed: 50, soilCost: 10,
    sowTurns: [1, 2, 3], seedCostPerMu: 2.6, seedKind: 'bought',
    tag: '价高 · 耗水 · 喜肥田',
    fieldNote: '第 1–3 候播种；约 5 候成熟。墒情门槛 50，水不够就给你脸色看。',
    use: '纺线、染布；金桥墟的织坊按匹收。',
  },
};

export const WHEAT_SEEDS = {
  old: {
    id: 'old', name: '百穗老种', short: '老种', yieldMul: 1.0, blightMul: 0.35,
    note: '灶里传下来的种。稳、省、留得住；收后可按播种量还种。',
    cost: '不花券 · 每块田约需 ceil(亩数) 升',
  },
  new: {
    id: 'new', name: '金穗九号', short: '新种', yieldMul: 1.12, blightMul: 1.15,
    note: '星垦署的新种。多收一成二；要水要肥，留不下种，穗锈病也更爱找它。',
    cost: '1.8 券 / 升 · 每块田约需 ceil(亩数) 升',
  },
};

// 五块田：合计 17.7 亩。traitKey 由模拟引擎具体执行。
export const FIELDS = [
  {
    id: 'upper', name: '上堰田', short: '上堰', area: 4.2, fertility: 74, moisture: 58,
    traitKey: 'waterHead', trait: '水头田',
    traitDesc: '挨着堰口。开闸轮灌时，这块田多涨 3 点墒情。',
    soil: '壤土', accent: '#cfa64f', pos: '北',
  },
  {
    id: 'bend', name: '河湾田', short: '河湾', area: 4.0, fertility: 82, moisture: 64,
    traitKey: 'silt', trait: '老淤土',
    traitDesc: '淤了百年的河泥。无论种什么，收成多 6%。',
    soil: '淤土', accent: '#b98a41', pos: '中',
  },
  {
    id: 'south', name: '南坡田', short: '南坡', area: 3.6, fertility: 58, moisture: 40,
    traitKey: 'drySlope', trait: '坡上风',
    traitDesc: '水散得快（每候多蒸发 4 点）；甜黍与油葵在这里多结 8%。',
    soil: '砂壤', accent: '#c38d52', pos: '南',
  },
  {
    id: 'old', name: '祖屋田', short: '祖屋', area: 3.3, fertility: 68, moisture: 54,
    traitKey: 'heirloom', trait: '祖田',
    traitDesc: '屋后老田。百穗老种在这里多收 10%；金穗九号在这里少收 6%。',
    soil: '熟土', accent: '#d1b169', pos: '西',
  },
  {
    id: 'new', name: '新垦田', short: '新垦', area: 2.6, fertility: 46, moisture: 48,
    traitKey: 'redEarth', trait: '红土',
    traitDesc: '去岁才翻的红土。地力薄，但追肥时多涨 5 点地力。',
    soil: '红土', accent: '#be784d', pos: '东',
  },
];

export const FIELD_BY_ID = Object.fromEntries(FIELDS.map((f) => [f.id, f]));

export const BOND_ORDER = ['ma', 'jie', 'jiu', 'gu', 'shu', 'tuan'];

export const PEOPLE = {
  ma: {
    id: 'ma', name: '麦娘', relation: '阿嬷', role: '长明灶老灶主', age: 74, color: '#b06a3e',
    line: '灶火不能灭，留种不能断。',
  },
  jie: {
    id: 'jie', name: '禾姜', relation: '阿姐', role: '留种会种师', age: 31, color: '#5e7b68',
    line: '老种不是旧东西，是还没用完的明天。',
  },
  jiu: {
    id: 'jiu', name: '石磨', relation: '阿舅', role: '长明磨坊主', age: 52, color: '#9b744d',
    line: '粮价像磨盘，转一圈，总有人被碾着。',
  },
  gu: {
    id: 'gu', name: '谷生', relation: '小弟', role: '守望骑预备队', age: 18, color: '#a35638',
    line: '我不是想打仗。我只是想站在田的前面。',
  },
  shu: {
    id: 'shu', name: '阿黍', relation: '渠上发小', role: '云渠闸首', age: 27, color: '#3d747c',
    line: '水不会听人讲道理。可人会。',
  },
  tuan: {
    id: 'tuan', name: '穗团', relation: '小外甥女', role: '续灯院一年级', age: 7, color: '#c78c46',
    line: '草人叔叔，你替我看住麻雀，我替你看住外婆。',
  },
};

export const FACTION_ORDER = ['council', 'canal', 'guild', 'watch', 'seed'];

export const FACTIONS = {
  council: {
    id: 'council', name: '百灶议事会', short: '灶议', lead: '稔姑', color: '#9b6a37',
    seat: '三老槐下', creed: '有商有量，慢一点也算数。',
  },
  canal: {
    id: 'canal', name: '云渠工社', short: '渠社', lead: '堰生', color: '#3f7a7e',
    seat: '云渠闸屋', creed: '水有先后，账要写在明处。',
  },
  guild: {
    id: 'guild', name: '金穗粜行', short: '粜行', lead: '谷九娘', color: '#b2822e',
    seat: '金桥墟大秤台', creed: '先看行情，再谈人情；秤不哄人。',
  },
  watch: {
    id: 'watch', name: '守望骑', short: '守望', lead: '岑砺', color: '#90503a',
    seat: '雾岭守望台', creed: '手里有镰，也守界碑。',
  },
  seed: {
    id: 'seed', name: '留种会', short: '留种', lead: '苔婆', color: '#59734d',
    seat: '留种祠 · 续灯院', creed: '有些东西，不能买，只能留。',
  },
};

// 地点：3D 场景锚点 id（fields/home/canal/market/watch/seedhall）与界面一致。
export const PLACES = [
  {
    id: 'home', name: '长明灶', short: '灶屋', kicker: '你的家', glyph: '灶',
    desc: '六口人，一灶火。烟囱里总有烟，灶台上总有留给夜归人的半碗饭。',
  },
  {
    id: 'fields', name: '五块田', short: '田垄', kicker: '十七亩七分', glyph: '田',
    desc: '上堰、河湾、南坡、祖屋、新垦。每块田的脾气，都写在土里。',
  },
  {
    id: 'canal', name: '云渠闸', short: '云渠', kicker: '一渠活水', glyph: '渠',
    desc: '从雾岭脚下引来，穿过五块田。闸口一响，全庄都听得见。',
  },
  {
    id: 'market', name: '金桥墟', short: '墟市', kicker: '八里外的秤', glyph: '墟',
    desc: '金穗粜行、过路粮船、卖新种和灶肥的铺子，都在桥那头。',
  },
  {
    id: 'watch', name: '雾岭守望台', short: '雾岭', kicker: '庄子的北窗', glyph: '岭',
    desc: '再往北就是北麓牧盟的冬牧场。守望骑轮值于此，界碑旁有三垛麦秸。',
  },
  {
    id: 'seedhall', name: '留种祠', short: '留种祠', kicker: '百穗之所', glyph: '种',
    desc: '一墙的陶罐，一屋的旧名。阿姐禾姜在这里拣种，苔婆在这里点灯。',
  },
];

// 「灯下」的八种过夜方式。effects 由 sim/engine.js 执行，moistureAll 为引擎特殊项。
export const HEART_ACTIONS = [
  {
    id: 'ma', kind: 'family', person: 'ma', title: '灶边理穗', kicker: '陪阿嬷理一理明年的种',
    desc: '把新穗一束束捋齐，听阿嬷讲每一只陶罐的来历。',
    hint: '家火 +2 · 留种 +2 · 灶肥 +2',
    effects: { bonds: { ma: 5 }, family: 2, factions: { seed: 2 }, fertilizer: 2 },
  },
  {
    id: 'jie', kind: 'family', person: 'jie', title: '灯下拣种', kicker: '帮阿姐挑百穗老种',
    desc: '灯芯剪短些，把瘪粒拣出去。阿姐说，选种就是选明年。',
    hint: '家火 +1 · 留种 +3 · 百穗种 +2 升',
    effects: { bonds: { jie: 5 }, family: 1, factions: { seed: 3 }, oldSeed: 2 },
  },
  {
    id: 'jiu', kind: 'family', person: 'jiu', title: '和阿舅盘账', kicker: '听磨坊里的行情',
    desc: '阿舅把磨盘停了，掏出小账本，说起环港四行最近的手脚。',
    hint: '家火 +2 · 金潮风险 −2',
    effects: { bonds: { jiu: 5 }, family: 2, factions: { guild: 1 }, crisisRisk: -2 },
  },
  {
    id: 'gu', kind: 'family', person: 'gu', title: '陪谷生守夜', kicker: '在院墙下坐到后半夜',
    desc: '谷生把木镰横在膝上，问你当兵到底是怎么回事。你没法替他回答。',
    hint: '家火 +2 · 守望 +4 · 边靖 +4',
    effects: { bonds: { gu: 5 }, family: 2, factions: { watch: 4 }, borderPeace: 4 },
  },
  {
    id: 'shu', kind: 'family', person: 'shu', title: '渠上找阿黍', kicker: '看看闸，也看看人',
    desc: '阿黍巡完最后一截渠，顺手替你担来两桶水。你们坐在闸板上听水。',
    hint: '渠社 +3 · 乡望 +1 · 全田墒情 +8',
    effects: { bonds: { shu: 5 }, factions: { canal: 3 }, reputation: 1, moistureAll: 8 },
  },
  {
    id: 'tuan', kind: 'family', person: 'tuan', title: '给穗团编草人', kicker: '在院里编一个看田的伴',
    desc: '穗团给草人系上红布条，认真交代它：要看好田，也要看好外婆。',
    hint: '家火 +2 · 乡望 +1 · 乡暖 +1',
    effects: { bonds: { tuan: 5, jie: 1 }, family: 2, reputation: 1, village: 1 },
  },
  {
    id: 'council', kind: 'public', person: null, title: '去议事堂听会', kicker: '三老槐下，把话听完',
    desc: '稔姑敲一下铜钟，各家把难处摆到桌上。你只带着耳朵去。',
    hint: '灶议 +4 · 乡望 +3 · 金潮风险 −3',
    effects: { factions: { council: 4 }, reputation: 3, crisisRisk: -3 },
  },
  {
    id: 'hall', kind: 'public', person: null, title: '续灯院讲古', kicker: '给孩子们讲一粒种子的来历',
    desc: '你讲长夏号、讲第一把土，也讲灶火为什么不能熄。',
    hint: '留种 +3 · 乡暖 +2 · 乡望 +2',
    effects: { factions: { seed: 3 }, village: 2, reputation: 2 },
  },
];

export const HEART_BY_ID = Object.fromEntries(HEART_ACTIONS.map((h) => [h.id, h]));

// 九种年终结局的固定顺序与「不剧透的一句话题签」；正文在 content/endings.js。
export const ENDING_ORDER = [
  'everlight', 'newseed', 'fullgranary', 'sharedbowl', 'homeward',
  'bubble', 'war', 'emptyhearth', 'afterglow',
];

export const ENDING_TEASERS = {
  everlight: '田有人种，仓有人守，灯有人添。',
  newseed: '新种落进旧田，明年长出什么？',
  fullgranary: '仓廪很满，可灶边少了一双筷子。',
  sharedbowl: '荒年不荒心，一碗粥分给两家人。',
  homeward: '刀放回架上，犁重新下地。',
  bubble: '金潮退去，留在滩上的是借条和空仓。',
  war: '雾岭的火，烧过了本该开镰的夜。',
  emptyhearth: '田还在，灶冷了。',
  afterglow: '没有哪一本账是满的，但这一年确实过完了。',
};

// 简洁的基准数值（详细初始状态在 sim/rules.js，以免两处漂移）。
export const GAME = {
  turns: 12,
  workPerTurn: 3,
  heartPerTurn: 1,
  consumptionPerTurn: 0.5,
  interestRatePerTurn: 0.015,
  debtCap: 140,
  oldSeedLotsPerWheatField: 'ceil(area)',
  initialOldSeed: 20,
  initialFertilizer: 10,
  initialWaterShares: 3,
  initialCash: 78,
  initialDebt: 48,
  initialGrainIndex: 108,
  initialCrisisRisk: 38,
  initialReserve: 8,
  crisisThreshold: 62,
  crisisTurn: 8,
  warPeaceThreshold: 24,
  canalFee: 2,
  waterShareCost: 8,
  newSeedPrice: 1.8,
  fertilizerPrice: 2,
  forwardQtyStep: 10,
  forwardMax: 30,
  forwardAdvanceRate: 0.2,
  forwardPremium: { 1: 10, 2: 9, 3: 8, 4: 7, 5: 6, 6: 6, 7: 4 },
  marketTrend: { 2: 4, 3: 3, 4: 6, 5: 4, 6: 6, 7: 5, 9: 2, 10: 2, 11: 2, 12: 2 },
  crisisMultiplier: { mild: 0.70, deep: 0.55, soft: 0.84 },
  war: {
    workPerTurn: 2,
    villageLossPerTurn: 4,
    familyLossPerTurn: 2,
    requisition: 3,
    indexDrift: -4,
  },
};
