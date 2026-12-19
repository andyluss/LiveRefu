// 《晞壤 · 心潮》—— 系统层世界元数据（单一事实源：标签、顺序、地点、阵营、旬序）
// 叙事内容见 codex.js / dossiers.js / events.js / endings.js；数值与判定见 sim/*。

export const GAME = {
  title: '晞壤',
  subtitle: '心潮',
  en: 'XIRANG',
  enSub: 'TIDES OF THE HEART',
  tagline: '这里没有海啸，只有心潮。',
  motto: '先听，再答。',
  edition: '归历 213 年 · 枯橙季',
  seasonName: '枯橙季',
  starSystem: '余温星系',
  planetOrdinal: '第二行星',
  planetName: '晞壤',
  role: '听汐使',
  place: '盐垭',
  version: '1.0.0',
  totalTurns: 12,
  prologue: [
    '地球已经是很久以前的事了。',
    '两百一十三年前，三艘方舟载着最后一批远行者，降落在余温星系的第二颗行星——晞壤。这里的天很亮，水很少，土是橙色的。留下来的人把身体交给新的风土，长出会转动的耳朵、会说话的尾巴，还有一层替别人发烫的心绒。',
    '他们比从前的人类更和善，也更擅长把难听的话说软。但井水还是会少，账还是会坏，边界还是会冒烟。',
    '现在，你是共感议会派来的「听汐使」。一季，十二旬。盐垭城把它的井、它的账、它的北风，都交到你手里。',
  ],
  journey: '从第一旬的初霜，到第十二旬的潮生祭。十二旬之后，潮生祭的锣响，季末评议会要看这三件事的结果，也看你把这里的人带向了哪里。',
  howTo: {
    title: '怎样走完这一季',
    steps: [
      { n: '01', title: '听一件旬事', text: '每旬旬首，会有一件事必须回应。读完，三选一。没有标准答案，只有不同的代价。' },
      { n: '02', title: '点两盏心灯', text: '每旬你只能亲赴两处：滴井院、晒场、铃栈、北哨、心塔，或回栖沙小院写一封信。同一处一旬只去一次。' },
      { n: '03', title: '听夜里的回音', text: '两盏心灯都点完，入夜。井、灯、粮、心会自行结算，你会看到这一旬究竟为什么变了。' },
      { n: '04', title: '走到潮生祭', text: '十二旬后，水、账与北风会给出它们的答案。七种结局，没有哪一种能讨好所有人。' },
    ],
    note: '进度自动保存在这台设备上；随时可以合上页面，下次再听。',
  },
};

// 旬序：与 events.js 的 turn 一一对应。
export const TURN_META = [
  { turn: 1, name: '初霜旬', short: '初霜', epithet: '井绳收紧', weather: '晚风初凉 · 盐尘轻', sky: '余温将落', temp: '17°C' },
  { turn: 2, name: '盐信旬', short: '盐信', epithet: '回岸来的信车', weather: '信车入关 · 南风 2 级', sky: '薄云压城', temp: '19°C' },
  { turn: 3, name: '灯市旬', short: '灯市', epithet: '市集的灯亮得早', weather: '夜灯早明 · 无风', sky: '橙霞铺地', temp: '21°C' },
  { turn: 4, name: '风信旬', short: '风信', epithet: '北风起，空炮三响', weather: '北风 5 级 · 盐粒扑面', sky: '灰金交叠', temp: '16°C' },
  { turn: 5, name: '泉议旬', short: '泉议', epithet: '井约重审', weather: '干热 · 母井水位再落', sky: '日轮惨白', temp: '30°C' },
  { turn: 6, name: '长昼旬', short: '长昼', epithet: '最长的白昼', weather: '46°C · 长昼 · 风帆满载', sky: '白热天光', temp: '46°C' },
  { turn: 7, name: '双月旬', short: '双月', epithet: '双月同辉，长夜节', weather: '双月同升 · 夜温 9°C', sky: '双月同辉', temp: '23°C' },
  { turn: 8, name: '枯信旬', short: '枯信', epithet: '盐尘暴提前', weather: '盐尘暴 · 能见度不足十步', sky: '赤褐天幕', temp: '25°C' },
  { turn: 9, name: '盐雨旬', short: '盐雨', epithet: '第一场盐雨', weather: '盐雨 · 83 日来头一场', sky: '雨脚斜白', temp: '18°C' },
  { turn: 10, name: '归雁旬', short: '归雁', epithet: '回岸商队抵达', weather: '驮铃过街 · 南风 3 级', sky: '金尘远扬', temp: '20°C' },
  { turn: 11, name: '熄灯旬', short: '熄灯', epithet: '熄灯夜；匿名账本', weather: '全城熄灯 · 只余心灯', sky: '深靛无月', temp: '13°C' },
  { turn: 12, name: '潮生旬', short: '潮生', epithet: '潮生祭；停火约到期', weather: '长夜将明 · 盐雾低垂', sky: '一线鱼白', temp: '14°C' },
];

export const TURN_BY_NUMBER = Object.fromEntries(TURN_META.map((t) => [t.turn, t]));

// 文中的「三幕」
export const ACTS = [
  { id: 1, name: '第一幕 · 旱', range: [1, 4], line: '水少了一口，什么都跟着紧起来。' },
  { id: 2, name: '第二幕 · 潮', range: [5, 8], line: '人心涨起来，又退下去；灯与尘都在试探这座城。' },
  { id: 3, name: '第三幕 · 界', range: [9, 12], line: '雨落下来，商队来了，潮生祭的锣也要响了。' },
];

// 图标 key → 由 UI 的 icons.js 提供线条图标。展示顺序即行动台顺序。
export const LOCATIONS = [
  {
    id: 'well', actionId: 'well', name: '滴井院', en: 'THE MOTHER WELL', glyph: 'well',
    tagline: '母井 · 听水人的石屋',
    blurb: '盐垭最高处的一口老井。井栏被几代人的手摸得发亮，井底有风，也有回音。',
    prompt: '去井边坐一会儿',
  },
  {
    id: 'sunyard', actionId: 'sunyard', name: '晒场', en: 'THE SUNYARD', glyph: 'sun',
    tagline: '日盐田 · 盐藻棚 · 暖硼选矿棚',
    blurb: '城西的盐田铺到天边。夏天是白花花的盐镜，黄昏是赭红的棚影，夜里还有人在翻晒最后一锅盐。',
    prompt: '去盐田里翻一锅盐',
  },
  {
    id: 'market', actionId: 'market', name: '铃栈', en: 'THE BELL YARD', glyph: 'lantern',
    tagline: '市集 · 灯所 · 回岸商团分号',
    blurb: '驮铃、叫卖声、算盘声与风弦琴的声音挤在一条街。灯所的门口，总有人把账本抱得很紧。',
    prompt: '去市集里听一听账',
  },
  {
    id: 'north', actionId: 'north', name: '北哨', en: 'THE NORTHWATCH', glyph: 'tower',
    tagline: '望风台 · 界碑 · 停火约',
    blurb: '再往北就是界岭。望风台上晾着旧战旗，也晾着守夜人的外套；界碑背面刻着四个旧字：井先于旗。',
    prompt: '去风里听一听界碑',
  },
  {
    id: 'heart', actionId: 'heart', name: '心塔', en: 'THE HEART TOWER', glyph: 'heart',
    tagline: '聆心院 · 共感席 · 长明灯',
    blurb: '塔身不高，却像一只竖起来的耳朵。塔顶的长明灯一夜不熄，共感席上，最慢的话往往最重。',
    prompt: '去心塔开一席共感席',
  },
  {
    id: 'home', actionId: 'home', name: '栖沙小院', en: 'A SMALL HOUSE OF SAND', glyph: 'letter',
    tagline: '你的住处 · 回音灯 · 未写完的信',
    blurb: '你借住的小院。窗台的灯绒花有点蔫，桌上摊着盐纸、旧信和一颗还没熄的灯芯。',
    prompt: '回小院写一封信',
  },
];

export const LOCATION_BY_ID = Object.fromEntries(LOCATIONS.map((l) => [l.id, l]));

// 五方声音。color 同时用于 UI 细线与 3D 标记。
export const FACTIONS = [
  {
    id: 'council', name: '泉议', full: '盐垭议事会', glyph: 'well', color: '#e5b76f',
    leader: '岑望', role: '议长',
    creed: '慢一点，别让今天的火把明天的井烧干。',
    concern: ['水位', '秩序', '声望'],
    blurb: '守《井约》与程序的人。相信账要一笔笔算、井要一代代守；弱点是把程序当成了答案。',
    voice: '泉议的声音像一盏罩了纱的灯：温吞、周全，也容易让人看不清里面还亮不亮。',
  },
  {
    id: 'workers', name: '晒场工盟', full: '晒场与选矿工盟', glyph: 'sun', color: '#e47b5c',
    leader: '闻烬', role: '代声人',
    creed: '别替我们难过，替我们把账算清楚。',
    concern: ['有工率', '民生', '物价'],
    blurb: '晒场、盐藻棚和暖硼选矿棚的手。要活计、要口粮、要一句算数；护短，也会把「我们最苦」当成资格。',
    voice: '工盟的声音总是从盐田里直接传到街上，带着盐粒磨过手掌的粗粝。',
  },
  {
    id: 'merchants', name: '回岸商团', full: '回岸商团 · 盐垭分号', glyph: 'lantern', color: '#e8c67a',
    leader: '霍原', role: '会首',
    creed: '账本不会哭，但每一页后面都有人在哭。',
    concern: ['物价', '灯债压力', '边界稳定'],
    blurb: '靠回岸航线与灯债吃饭的商号和账房。不是天生的反派，只是先看账；也有坏账、也有伙计要养。',
    voice: '商团的声音像算珠落盘，清脆、利落，偶尔漏出一点疲惫。',
  },
  {
    id: 'wardens', name: '北哨', full: '北哨守界队', glyph: 'tower', color: '#9ebcc7',
    leader: '祁岚', role: '队长',
    creed: '我们不是不怕，只是学会了不让害怕替我们扣扳机。',
    concern: ['界险', '停火约', '旧伤'],
    blurb: '守北线与界碑的人。最清楚停火有多薄，也最怕它再破；旧兵们把「礼战」的响声带回了梦里。',
    voice: '北哨的声音很轻，像有人把耳朵贴在风里，听它今天往哪边吹。',
  },
  {
    id: 'healers', name: '聆心院', full: '心塔聆心院', glyph: 'heart', color: '#efb1b7',
    leader: '聆昼', role: '调律师',
    creed: '我不是在替大家原谅，我只是怕他们把话都咽下去。',
    concern: ['心汐', '心疲', '被照护的人'],
    blurb: '心塔的调律师、照护者与共感席主持。负责接住那些没处放的情绪；也会累，也会接不住。',
    voice: '聆心院的声音像一盏被手心拢住的灯，亮得不烫，但你得靠近才听得见。',
  },
];

export const FACTION_BY_ID = Object.fromEntries(FACTIONS.map((f) => [f.id, f]));

// 五位可亲近的人。详细肖像/心结见 dossiers.js。
export const PEOPLE = [
  {
    id: 'cheng', name: '阿澄', shortRole: '守井人', role: '滴井院守井人', age: 57, pronoun: '她',
    glyph: 'well', accent: '#e8b676', place: 'well',
    quote: '井不会骗人，只是人常常不肯蹲下来听。',
    card: '守了三十一年井的人。她能从水声里听出裂缝，却不大肯说自己的累。',
  },
  {
    id: 'wenjin', name: '闻烬', shortRole: '代声人', role: '晒场工盟代声人', age: 34, pronoun: '她',
    glyph: 'sun', accent: '#e27e5e', place: 'sunyard',
    quote: '别替我们难过，替我们把账算清楚。',
    card: '晒场里长大的代声人。说话直，耳朵上缺了一小角，尾巴却总在别人紧张时悄悄递过去。',
  },
  {
    id: 'luolan', name: '罗阑', shortRole: '账房', role: '回岸商团账房', age: 29, pronoun: '他',
    glyph: 'ledger', accent: '#e5c16d', place: 'market',
    quote: '账本不会哭，但每一页后面都有人在哭。',
    card: '回岸来的年轻账房。算珠拨得快，墨沾在袖口；被工盟当成「商团的脸」，其实也替街坊垫过账。',
  },
  {
    id: 'qilan', name: '祁岚', shortRole: '北哨队长', role: '北哨队长', age: 41, pronoun: '她',
    glyph: 'tower', accent: '#9dbfca', place: 'north',
    quote: '我们不是不怕，只是学会了不让害怕替我们扣扳机。',
    card: '十二年前守过界碑的人。左肩有旧伤，夜里听见空炮会醒；她比谁都希望停火约还能再签一次。',
  },
  {
    id: 'lingzhou', name: '聆昼', shortRole: '调律师', role: '聆心院调律师', age: 27, pronoun: '她',
    glyph: 'heart', accent: '#efb1b7', place: 'heart',
    quote: '我不是在替大家原谅，我只是怕他们把话都咽下去。',
    card: '共感席的主持，心塔里最会听人说话的人。她总让别人把话说完，自己的那一句却常常留在最后。',
  },
];

export const PEOPLE_BY_ID = Object.fromEntries(PEOPLE.map((p) => [p.id, p]));
export const NPC_IDS = PEOPLE.map((p) => p.id);
export const NPC_NAMES = Object.fromEntries(PEOPLE.map((p) => [p.id, p.name]));

// 核心面板指标（顺序即展示顺序）。tone: high 值越大越好 / low 值越大越危险。
export const STAT_META = [
  { key: 'water', label: '水位', glyph: 'drop', tone: 'high', group: '井', hint: '母井还有多少水。低于 36 吃紧，低于 22 告急。' },
  { key: 'food', label: '食足', glyph: 'grain', tone: 'high', group: '井', hint: '盐藻、沙麦与粮仓能撑多久。低于 45 紧张，低于 30 缺粮。' },
  { key: 'livelihood', label: '民生', glyph: 'bowl', tone: 'high', group: '灯', hint: '街坊的日子：有工、有饭、灯价还付得起吗。' },
  { key: 'trust', label: '心汐', glyph: 'heart', tone: 'high', group: '心', hint: '这座城彼此之间的信任、共情与愿意开口的程度。' },
  { key: 'burnout', label: '心疲', glyph: 'flame', tone: 'low', group: '心', hint: '共感过载与情绪倦怠。越高越危险；过 66 会压垮心塔。' },
  { key: 'border', label: '界险', glyph: 'tower', tone: 'low', group: '界', hint: '停火约与七号潜流的风声。过 50 临战，过 62 会破。' },
  { key: 'standing', label: '声望', glyph: 'seal', tone: 'high', group: '心', hint: '街坊与五方还愿不愿意听你的话。' },
];

export const STAT_META_BY_KEY = Object.fromEntries(STAT_META.map((s) => [s.key, s]));

export const MACRO_META = [
  { key: 'prices', label: '灯价', glyph: 'coin', unit: '', hint: '一篮子生活的价格指数；归历 199 年 = 100。越高，日子越紧。' },
  { key: 'jobs', label: '有工率', glyph: 'hand', unit: '%', hint: '有稳定活计的人所占的比例。' },
  { key: 'debt', label: '灯债压力', glyph: 'ledger', unit: '', hint: '灯债缺口与抽贷的压力。越高，越接近爆雷。' },
];

export const MACRO_META_BY_KEY = Object.fromEntries(MACRO_META.map((m) => [m.key, m]));

// 三件难事 → 面板上的三个读数（由 UI 从 state 派生，文案供图鉴和结算用）。
export const THREE_TRIALS = [
  { id: 'well', name: '井', kicker: '水', stat: 'water', line: '母井的水线，还能撑过几旬？' },
  { id: 'lamp', name: '灯', kicker: '债', stat: 'livelihood', line: '灯所的账，晒场的锅，街坊的灯。' },
  { id: 'border', name: '界', kicker: '风', stat: 'border', line: '停火约到期之前，让炮口继续空着。' },
];

export const ENDING_LABELS = {
  'common-tide': { name: '共潮', en: 'THE COMMON TIDE', tone: 'tide' },
  'together-winter': { name: '相拥过冬', en: 'WINTER, HELD TOGETHER', tone: 'ember' },
  'hard-shore': { name: '硬岸', en: 'THE HARD SHORE', tone: 'stone' },
  'salt-war': { name: '盐风裂境', en: 'THE SALT WIND', tone: 'storm' },
  'ochre-crash': { name: '赭潮卷城', en: 'THE OCHRE TIDE', tone: 'rust' },
  'silent-well': { name: '静默的井', en: 'THE QUIET WELL', tone: 'mist' },
  'warm-afterglow': { name: '余温', en: 'AFTERGLOW', tone: 'glow' },
};

// 世界小知识（标题页轮播 / 加载用，短句不重复）
export const WORLD_WHISPERS = [
  '这里没有海啸，只有心潮。',
  '盐垭人斟水，是最高礼遇。',
  '耳朵后压，是「对不起」；尾巴打结，是「别看我」。',
  '心灯不点，是「今晚只听风」。',
  '旧战旗上写着：井先于旗。',
  '盐月升起的时候，整片盐海会像一面没睡着的镜子。',
  '阿澄说，井水的声音不会骗人。',
  '在盐垭，慢三拍才开口的人，往往不是在走神。',
];

export function getTurnMeta(turn) {
  return TURN_META[Math.min(Math.max(turn, 1), TURN_META.length) - 1];
}

export function getActForTurn(turn) {
  return ACTS.find((a) => turn >= a.range[0] && turn <= a.range[1]) || ACTS[0];
}
