// 《栖澜 · 万卷潮》共享世界数据：命名、色彩、系统常量、地点、卷种、读法、机器与游页。
// 只放「不会随一季变化」的静态内容；模拟状态与规则在 src/sim/。

export const GAME = {
  title: '栖澜 · 万卷潮',
  shortTitle: '万卷潮',
  en: 'QILAN — THE PAGE TIDE',
  system: '澄岚星系',
  star: '昭岚',
  planet: '栖澜',
  order: '第四行星',
  era: '馆历一一二年',
  season: '大潮季',
  tagline: '潮水把答案推向岸边，我们负责把问题留下。',
  lead: '让知识，长回人间。',
  saveKey: 'qilan-page-tide-save-v1',
  metaKey: 'qilan-page-tide-meta-v1',
  soundKey: 'qilan-page-tide-sound',
  settingsKey: 'qilan-page-tide-settings',
};

export const PHASE_SECONDS = 90;
export const SEASON_PHASES = 12;
export const MAX_OFFLINE_SECONDS = 8 * 3600;
export const OFFLINE_MIN_SECONDS = 45;
export const DAY_PARTS = [
  { id: 'morning', name: '晨潮', en: 'MORNING TIDE', tide: 'up', tideName: '涨潮', tideHint: '活页 +20%', weather: '薄雾初开' },
  { id: 'noon', name: '午潮', en: 'NOON TIDE', tide: 'low', tideName: '退潮', tideHint: '烛思 +25%', weather: '水光正好' },
  { id: 'dusk', name: '暮潮', en: 'DUSK TIDE', tide: 'up', tideName: '涨潮', tideHint: '活页 +20%', weather: '金粉落海' },
  { id: 'night', name: '夜潮', en: 'NIGHT TIDE', tide: 'low', tideName: '退潮', tideHint: '烛思 +25%', weather: '万灯入水' },
];
export const MAX_VOLUMES = 18;
export const ROBOT_MAX_LEVEL = 3;
export const MAX_CROWDFUNDS = 2;
export const MAX_COMMISSIONS = 3;
export const LOAN_TERM_PHASES = 4;
export const LOAN_PRINCIPAL = 120;
export const LOAN_DUE = 140;
export const LESSON_STAGES = 3;

// ── 资源 ───────────────────────────────────────────────────────────────────
export const RESOURCES = {
  pages: { name: '活页', en: 'LIVING PAGES', glyph: '页', tone: 'leaf', desc: '纸蕨长出的空白页。校勘、织卷、带读都要用它。' },
  insight: { name: '烛思', en: 'CANDLE-THOUGHT', glyph: '烛', tone: 'amber', desc: '把一段话读进骨头里的那点光。带读、精校与好问题都需要它。' },
  readers: { name: '阅众', en: 'READERS', glyph: '众', tone: 'aqua', desc: '这一季愿意坐下来读书、听讲、来借书的人。' },
  cash: { name: '卷贝', en: 'TIDE-SHELLS', glyph: '贝', tone: 'gold', desc: '青芷账房的现银。灯油、津贴、修缮都要从这里出。' },
  trust: { name: '公信', en: 'PUBLIC TRUST', glyph: '信', tone: 'mint', desc: '岛民与星系把「知识」交给你时的那份放心。', max: 100 },
  boundary: { name: '人机边界', en: 'HUMAN BOUNDARY', glyph: '界', tone: 'sky', desc: '人还自己发问、自己判断的分寸。它比机器能答多少题更重要。', max: 100 },
  morale: { name: '馆心', en: 'HEART OF THE HALL', glyph: '心', tone: 'coral', desc: '馆员、学徒与常来的人，还愿不愿意为一盏灯留下来。', max: 100 },
};

export const ENDING_IDS = ['lights-out', 'full-answers', 'lone-lamp', 'warm-crowd', 'page-tide', 'half-open', 'broad-calm', 'shallow-roots'];

// ── 六卷种 ─────────────────────────────────────────────────────────────────
export const TRACKS = [
  {
    id: 'nature', name: '自然志', en: 'NATURALIA', glyph: '蕨', color: '#3fae7c', soft: '#dff6e7',
    desc: '草木、潮间带、候鸟与年轮。记下一株草怎样过完一天。',
    long: '从浮根圃的苔到潮间带的藤壶，把真实世界的细节一条条记下来。它教人把耳朵贴回地面。',
    bonus: { insight: 0.5, boundary: 0.4 }, bonusText: '+0.5 烛思 · +0.4 边界 / 潮',
  },
  {
    id: 'poetry', name: '诗与歌', en: 'POEMS & SONGS', glyph: '诗', color: '#ef8d76', soft: '#ffe9e2',
    desc: '耳尖上的光、码头上的歌、给晚潮的十四行。',
    long: '万卷馆不把诗当装饰。诗让人知道自己为什么记得，也让人愿意把一本书递到陌生人手里。',
    bonus: { morale: 0.6, readers: 0.5 }, bonusText: '+0.6 馆心 · +0.5 阅众 / 潮',
  },
  {
    id: 'craft', name: '工造录', en: 'THE MAKER’S LEDGER', glyph: '榫', color: '#d6a14d', soft: '#fff2d6',
    desc: '木与水的榫、灯芯的算术、怎样把一盏灯修到下一代人手里。',
    long: '会修、会造、会拆开再装回去的知识，最不容易被一句「问机器就好」打发。工造录也为账房带来代工委托。',
    bonus: { cash: 5 }, bonusText: '+5 卷贝 / 潮（代工委托）',
  },
  {
    id: 'stars', name: '星图数理', en: 'CHARTS & NUMBERS', glyph: '星', color: '#5e8edb', soft: '#e6efff',
    desc: '潮汐里的分数、第七颗星的位置、弦霜环上的风。',
    long: '数理不是冷冰冰的答案，而是人替自己造的一副望远镜。看得更远，也更能容忍「还不知道」。',
    bonus: { insight: 1.1 }, bonusText: '+1.1 烛思 / 潮',
  },
  {
    id: 'commons', name: '人间世', en: 'THE COMMON WORLD', glyph: '众', color: '#b285c9', soft: '#f3e9fa',
    desc: '借阅簿上的名字、码头夜话、一场没有结论的会。',
    long: '把普通人的日子也当成值得保存的智慧。谁在什么时候借过哪本书，往往比书本身更动人。',
    bonus: { trust: 0.8, readers: 0.3 }, bonusText: '+0.8 公信 · +0.3 阅众 / 潮',
  },
  {
    id: 'words', name: '语与思', en: 'WORDS & REASON', glyph: '问', color: '#39a9bd', soft: '#dff8fb',
    desc: '问句的形状、慢一点的词、什么时候该说「我不知道」。',
    long: '在人人都有答案的时代，最难的是把问题问完整。语与思守的是判断之前的那口气。',
    bonus: { boundary: 0.8, insight: 0.3 }, bonusText: '+0.8 边界 · +0.3 烛思 / 潮',
  },
];
export const TRACK_BY_ID = Object.fromEntries(TRACKS.map((t) => [t.id, t]));

// ── 三种读法 ───────────────────────────────────────────────────────────────
export const MODES = [
  {
    id: 'close', name: '细读', en: 'CLOSE READING', glyph: '细', color: '#d79a3e',
    desc: '慢一点，把一句话读进骨头里。', long: '活页 ×0.8，每槽每潮 +1.4 烛思。适合想把馆藏做深的时候。',
    pagesMul: 0.8, insight: 1.4,
  },
  {
    id: 'flow', name: '流读', en: 'FLOWING READING', glyph: '流', color: '#2f9fae',
    desc: '让书页去更多人的手里。', long: '活页 ×1.1，每槽每潮 +0.9 阅众。适合把门打开、把回声带回来。',
    pagesMul: 1.1, readers: 0.9,
  },
  {
    id: 'shared', name: '共读', en: 'READING TOGETHER', glyph: '共', color: '#dc7e6e',
    desc: '围灯而坐，读给彼此听。', long: '活页 ×0.95，每槽每潮 +1.0 公信、+0.6 馆心。适合把人心重新拢住。',
    pagesMul: 0.95, trust: 1.0, morale: 0.6,
  },
];
export const MODE_BY_ID = Object.fromEntries(MODES.map((m) => [m.id, m]));

// ── 共阅方案 / 用度 ─────────────────────────────────────────────────────────
export const ACCESS_POLICIES = [
  { id: 'free', name: '免费开放', en: 'OPEN DOOR', glyph: '开', desc: '所有潮窗向所有人敞开，不收一枚卷贝。', detail: '共阅收入 0；每潮阅众成长 +1.1、公信 +0.35、馆心 +0.10。' },
  { id: 'gift', name: '随喜', en: 'GIFT', glyph: '随', desc: '进门不必付钱，读完随喜；多寡随心。', detail: '每潮共阅收入 = 阅众 × 0.38 贝；阅众成长 +0.15、公信 +0.05。' },
  { id: 'card', name: '季卡', en: 'SEASON CARD', glyph: '卡', desc: '一季一张潮窗卡，六枚卷贝换一季的灯。', detail: '每潮共阅收入 = 阅众 × 0.76 贝；阅众成长 −0.50、公信 −0.45、馆心 −0.10。' },
];
export const ACCESS_BY_ID = Object.fromEntries(ACCESS_POLICIES.map((p) => [p.id, p]));

export const BUDGET_MODES = [
  { id: 'lean', name: '俭省', en: 'FRUGAL', glyph: '省', desc: '能省一盏是一盏，灯芯剪短些。', detail: '每潮用度 −9 贝；馆心 −0.8 / 潮，公信 −0.15 / 潮。' },
  { id: 'steady', name: '如常', en: 'STEADY', glyph: '常', desc: '该修的修，该点的灯点，日子照常过。', detail: '每潮用度 ±0；不额外影响馆心与公信。' },
  { id: 'ample', name: '宽裕', en: 'GENEROUS', glyph: '宽', desc: '多加一勺灯油，让夜里读书的人吃口热的。', detail: '每潮用度 +12 贝；馆心 +0.7 / 潮，公信 +0.15 / 潮。' },
];
export const BUDGET_BY_ID = Object.fromEntries(BUDGET_MODES.map((b) => [b.id, b]));

// ── 机器人 ──────────────────────────────────────────────────────────────────
export const ROBOTS = [
  {
    id: 'yan', code: 'T-01', name: '砚龟', en: 'INKSTONE TORTOISE', glyph: '龟', role: '归架与搬运',
    color: '#4f9c8d', desc: '背着三层书斗的小龟，沿地上的铜线慢慢走。它只认得书脊上的编号。',
    effect: (lv, coPilot) => `活页 +${Math.round(7 * lv * (coPilot ? 1.25 : 1))}%（在值）`,
    effectShort: (lv) => `活页 +${7 * lv}%`,
    limit: '不代选，不擅弃：只把书送回它该在的架子。',
  },
  {
    id: 'ye', code: 'M-02', name: '页蛾', en: 'PAGE MOTH', glyph: '蛾', role: '修裱与控湿',
    color: '#d9a34d', desc: '停在书页边上的小灯蛾，翅膀是两片薄如蝉翼的修复纸。它怕火，怕潮，怕人把书撕开。',
    effect: (lv, coPilot) => `修缮费 −${Math.round(3 * lv * (coPilot ? 1.25 : 1))} 贝 / 潮（在值）`,
    effectShort: (lv) => `修缮 −${3 * lv} 贝`,
    limit: '不补字，不改句：只补纸，不补观点。',
  },
  {
    id: 'ting', code: 'Q-03', name: '听贝', en: 'LISTENING SHELL', glyph: '贝', role: '检索与指路',
    color: '#5a8fd0', desc: '一只立在铜座上的大耳朵。它把问题拆成书名和架号，再把指路签递给你——不替你答。',
    effect: (lv, coPilot) => `阅众 +${(0.4 * lv * (coPilot ? 1.25 : 1)).toFixed(2)} / 潮（在值）`,
    effectShort: (lv) => `阅众 +${(0.4 * lv).toFixed(1)} / 潮`,
    limit: '一不代答，二不擅断，三不越夜。',
  },
];
export const ROBOT_BY_ID = Object.fromEntries(ROBOTS.map((r) => [r.id, r]));

export const ROBOT_POLICIES = [
  { id: 'three-seal', name: '三缄', en: 'THREE SEALS', glyph: '缄', desc: '不代答、不擅断、不越夜。人复核每一件机器经手的事。', detail: '机器人正常在值；边界 +0.5 / 潮。' },
  { id: 'copilot', name: '共驾', en: 'CO-PILOT', glyph: '驾', desc: '让听贝替人答些常问的小问题，机器效率更高，但手要一直放在刹车上。', detail: '机器人效果 ×1.25；边界 −1.8 / 潮。' },
  { id: 'sealed', name: '封存', en: 'SEALED', glyph: '封', desc: '把三台缄默机盖回防尘布下。人辛苦些，但夜里只听得见人声。', detail: '机器人不再生效；边界 +0.9 / 潮、馆心 −0.4 / 潮。' },
];
export const ROBOT_POLICY_BY_ID = Object.fromEntries(ROBOT_POLICIES.map((p) => [p.id, p]));
export const ROBOT_LEVEL_COST = {
  1: { cash: 42, insight: 2, next: 2 },
  2: { cash: 78, insight: 5, next: 3 },
  3: null,
};

// ── 织卷版本 ────────────────────────────────────────────────────────────────
export const EDITIONS = [
  { id: 'fine', name: '精校本', en: 'FINE EDITION', glyph: '校', pages: 20, desc: '逐字校勘，留一份错页对照。', delta: { insight: 8, trust: 1 }, detail: '−20 活页 → +8 烛思、+1 公信。' },
  { id: 'flow', name: '流通本', en: 'CIRCULATING COPY', glyph: '流', pages: 11, desc: '用便宜的纸，让书去更多人的手里。', delta: { readers: 4, cash: 10 }, detail: '−11 活页 → +4 阅众、+10 卷贝。' },
  { id: 'shared', name: '共读本', en: 'SHARED COPY', glyph: '共', pages: 13, desc: '留一本给夜校的共读灯下，谁都可以翻开。', delta: { trust: 3, morale: 2 }, detail: '−13 活页 → +3 公信、+2 馆心。' },
];
export const EDITION_BY_ID = Object.fromEntries(EDITIONS.map((e) => [e.id, e]));

// ── 带读教法 ────────────────────────────────────────────────────────────────
export const METHODS = [
  { id: 'close', name: '亲授', en: 'ONE TO ONE', glyph: '授', phases: 1, cost: { insight: 2 }, delta: { morale: 2 }, detail: '1 潮 · −2 烛思 → +2 馆心。合拍时再 +1 烛思。', blurb: '搬两把椅子，坐到她旁边，一页一页过。' },
  { id: 'group', name: '共读', en: 'READING CIRCLE', glyph: '读', phases: 2, cost: {}, delta: { readers: 2, trust: 1 }, detail: '2 潮 · 免费 → +2 阅众、+1 公信。合拍时再 +2 馆心。', blurb: '把灯拨亮一点，让她们彼此问问题。' },
  { id: 'field', name: '田野', en: 'FIELD WORK', glyph: '野', phases: 1, cost: { pages: 8 }, delta: { readers: 3, morale: 1 }, detail: '1 潮 · −8 活页 → +3 阅众、+1 馆心。合拍时再 +1 烛思。', blurb: '把书合上，去潮间带、去码头、去有风的地方。' },
];
export const METHOD_BY_ID = Object.fromEntries(METHODS.map((m) => [m.id, m]));

// ── 七扇潮窗 ────────────────────────────────────────────────────────────────
// x/z 为 3D 坐标；arrive 为自动行走的落脚点；obstacle 用于寻路和碰撞。
// v1.9：把岛的实际占地铺开（坐标 ×1.16；中心 z=0.2 保持）
export const LAYOUT_SCALE = 1.16;

export const LOCATIONS = [
  {
    id: 'heart', order: 1, name: '潮心馆', en: 'TIDAL HEART', glyph: '心', color: '#2e9da8',
    resident: '听卷人 · 阿澄', residentLine: '潮心树的根须正缠着穹顶，潮眼在树下轻轻发亮。',
    tagline: '三股卷流，万卷从这里呼吸。',
    desc: '万卷馆的主馆。玻璃穹顶罩着整座岛的心脏——一棵把根扎进海里的潮心树。三股潮眼绕着树根缓缓转动：你定下卷种与读法，活页、烛思、阅众与卷贝便顺着潮水长出来。',
    action: '看潮眼', prompt: '走进潮心馆，看看潮眼',
    quote: '书不是等的，是养的。', quoteBy: '——闻溪留在铜环下的便笺',
    x: 0, z: -1.0, arrive: { x: 0, z: 4.7 }, obstacle: 4.15, pinY: 4.2,
  },
  {
    id: 'academy', order: 2, name: '育才院', en: 'HOUSE OF CULTIVATION', glyph: '育', color: '#ef8d76',
    resident: '阿棠 · 阿栎 · 小满', residentLine: '风把三张课桌的纸角掀起来，阿棠正把诗念到第三行。',
    tagline: '把问题，一代一代传下去。',
    desc: '半开的圆形讲堂，檐下挂着六盏风灯。三位学徒在这里跟读、下田、立卷。带读一程要花时间，也可能改变她们的去处：出师那天，她们要在你面前答辩，再决定自己要去哪里。',
    action: '进育才院', prompt: '去育才院，看看三位学徒',
    quote: '学会一件事，就是多一双能替别人看路的手。', quoteBy: '——青芷，育才院奠基辞',
    x: -12.99, z: 4.84, arrive: { x: -9.98, z: 5.54 }, obstacle: 2.75, pinY: 5.5,
  },
  {
    id: 'atelier', order: 3, name: '织卷坊', en: 'THE BINDERY', glyph: '织', color: '#d6a14d',
    resident: '织卷师 · 阿绫', residentLine: '晾纸架上，一行行刚校好的句子被风翻得沙沙响。',
    tagline: '把散页，缝成可以传下去的东西。',
    desc: '晒纸、校勘、穿线、压平。织卷坊把潮眼长出的活页做成可以上架的藏卷：精校本留给时间，流通本去读者手里，共读本给夜校的灯。每入藏一卷，同卷种的潮眼就更有底气。',
    action: '上织卷台', prompt: '去织卷坊，校勘一卷',
    quote: '好纸不怕翻，好书不怕问。', quoteBy: '——阿绫',
    x: 12.53, z: 5.3, arrive: { x: 9.74, z: 5.54 }, obstacle: 2.75, pinY: 5.6,
  },
  {
    id: 'ledger', order: 4, name: '青芷账房', en: 'THE QINGZHI LEDGER', glyph: '账', color: '#b285c9',
    resident: '账房先生 · 栗伯', residentLine: '算盘珠拨到一半，栗伯把老花镜往鼻尖推了推：“来，看看这本账。”',
    tagline: '账是冷的，账后面的人得是热的。',
    desc: '共阅方案、每潮用度、文脉信托的定补、灯油与修缮，都记在这里。账面健康与否，会直接改写入夜后每一盏灯的亮度；但只盯着账本，也会把馆心算薄。',
    action: '翻馆务账本', prompt: '去青芷账房，翻翻账本',
    quote: '慢要有慢的证据，热也要有热的算法。', quoteBy: '——白鹭',
    x: 12.99, z: -6.99, arrive: { x: 10.32, z: -6.06 }, obstacle: 2.75, pinY: 5.6,
  },
  {
    id: 'quiet', order: 5, name: '缄默库', en: 'THE QUIET VAULT', glyph: '缄', color: '#5a8fd0',
    resident: '机师 · 闻砚', residentLine: '三台缄默机各占一格充电位，只有听贝偶尔“叮”一声。',
    tagline: '机器能替你找书，不能替你读书。',
    desc: '三台受控的缄默机在这里充电、归架、补纸、检索。它们只做窄任务，每一条日志都要人复核。三缄——不代答、不擅断、不越夜——不是捆住机器的绳，是递给人的扶手。',
    action: '进缄默库', prompt: '去缄默库，看看三台缄默机',
    quote: '界线不是墙，是扶手。', quoteBy: '——闻砚，缄默库门楣',
    x: -12.99, z: -7.22, arrive: { x: -10.32, z: -6.3 }, obstacle: 3.0, pinY: 5.6,
  },
  {
    id: 'garden', order: 6, name: '浮根圃', en: 'THE ROOT GARDEN', glyph: '根', color: '#3fae7c',
    resident: '苔婆 · 阿栎', residentLine: '浮根从土里探出头，像一群还没决定要不要飞的气球。',
    tagline: '记下来，就是救下来。',
    desc: '万卷岛最老的一片园子。纸蕨、育字苔、会发光的大根在这里慢慢长；岛民的口述、歌谣、菜谱与忌讳也在这里被收下。走累了，可以来听一段潮声——或者，拾一张被风落下的游页。',
    action: '听一段口述', prompt: '去浮根圃，听一听岛上的旧事',
    quote: '一棵草的名字被人叫对了，它就不算白长。', quoteBy: '——苔婆',
    x: -10.9, z: 10.18, arrive: { x: -8.35, z: 10.18 }, obstacle: 2.6, pinY: 5.5,
  },
  {
    id: 'terrace', order: 7, name: '望潮台', en: 'THE TIDE-WATCH TERRACE', glyph: '望', color: '#e1a25d',
    resident: '小满常来观星', residentLine: '潮声在脚下铺开，瀑布从台边落下去，水雾里有小小的虹。',
    tagline: '十二潮之后，在这里把灯举起来。',
    desc: '岛的最北端，半圈白栏伸向海面。站在这里能看见潮水在岛下换气。大潮季满十二潮后，你要在这里主持望潮夜：把这一季的账、人和书，面向潮水念一遍，馆运便有了名字。也可以只是来坐一会儿，看页鲼回家。',
    action: '上望潮台', prompt: '去望潮台，望一望潮',
    quote: '潮水不催人，它只是按时回来。', quoteBy: '——闻溪',
    x: -3.94, z: -12.79, arrive: { x: -3.94, z: -9.72 }, obstacle: 2.35, pinY: 5.2,
  },
];
export const LOCATION_BY_ID = Object.fromEntries(LOCATIONS.map((l) => [l.id, l]));
export const SPAWN = { x: 0, z: 13.0, yaw: 0 };
export const ISLAND_BOUNDS = { rx: 21.1, rz: 16.5, centerX: 0, centerZ: 0.2 };
export const DOCK = { x: 8.0, z: 13.66, name: '听潮埠', boatX: 11.37, boatZ: 15.05 };

// ── 游页（探索收集） ────────────────────────────────────────────────────────
export const LOOSE_PAGES = [
  { id: 'loose-dock', title: '码头风里的一页', x: 3.94, z: 12.15, reward: 4, text: '“潮水退下去的时候，字会留在湿润的岸上。像谁来过，又没舍得走。”纸角被盐风卷起，像一只停下来的小翅膀。', kind: 'page' },
  { id: 'loose-grove', title: '林荫下的一页', x: 8.82, z: 8.78, reward: 4, text: '一页没写完的观察笔记：半只寄居蟹换壳的时辰，被谁用铅笔认真记了两个小时。页边画着一只歪歪的耳朵。', kind: 'note' },
  { id: 'loose-stream', title: '瀑布边的一页', x: 3.36, z: -10.24, reward: 5, text: '“慢不是不动。慢是把每一寸路都走成自己的。”纸背有细细的水痕，像一句还没干透的话。', kind: 'page' },
  { id: 'loose-west', title: '西坡草里的一页', x: -15.54, z: 0.9, reward: 5, text: '一段抄了一半的旧童谣，旁边有人用另一种颜色的墨水补了一句：“唱到这里要停一拍，等风。”', kind: 'song' },
  { id: 'loose-north', title: '石阶缝里的一页', x: -6.61, z: -8.62, reward: 5, text: '“机器可以替我们记住所有答案。但总要有人记得，问题是从哪里长出来的。”落款只画了一枚小小的铜环。', kind: 'note' },
  { id: 'loose-ledger', title: '账房廊下的一页', x: 9.28, z: -2.82, reward: 6, text: '一张旧借阅条，借的是《潮间带手记》，借阅人栏里写着：“替全岛的人借的。会还，连本带利息——利息是一壶桂花茶。”', kind: 'slip' },
];
export const LOOSE_PAGE_BY_ID = Object.fromEntries(LOOSE_PAGES.map((p) => [p.id, p]));

// ── 潮期名称 ────────────────────────────────────────────────────────────────
export function phaseInfo(phase, phaseT = 0) {
  const slot = (Math.max(1, phase) - 1) % 4;
  const day = Math.floor((Math.max(1, phase) - 1) / 4) + 1;
  const part = DAY_PARTS[slot];
  const overtime = phase > SEASON_PHASES;
  const dayLabel = overtime ? '长潮' : `第 ${day} 日`;
  return {
    phase, day, dayLabel, slot, overtime,
    partName: part.name, partEn: part.en, tide: part.tide, tideName: part.tideName, tideHint: part.tideHint,
    weather: part.weather,
    fullName: `${dayLabel} · ${part.name}`,
    shortName: overtime ? `长潮 · ${part.name}` : `第 ${day} 日 · ${part.name}`,
    remain: Math.max(0, (1 - phaseT) * PHASE_SECONDS),
  };
}

export const ENDING_ORDER = ENDING_IDS;
