# 工程契约 · Build Contract（并行协作版）

> 读前必读：`docs/canon-brief.md`。本文件规定**模块接口、状态形状、文件所有权**。
> 根目录：`/Users/lu/work/fab/LiveRefu/lab/worlds/xirang/`。所有路径相对此目录。
> 不改别人的文件；不改 `docs/canon-brief.md`；不做 git commit；不安装依赖（原生 ESM，Three.js 已放 `vendor/`）。
> 完成后回报：写了哪些文件、验证命令与结果、已知风险/待主创注意处。

## 1. 目标与分工

- 主创（lead）：`index.html`、`src/main.js`、`src/styles.css`、`src/three/town.js`、`src/content/world.js`、`src/content/actions.js`、集成与终验。
- **世界志作者**：`docs/world-bible.md`、`src/content/codex.js`、`src/content/dossiers.js`。
- **剧情作者**：`src/content/events.js`、`src/content/endings.js`、`src/content/letters.js`。
- **模拟工程师**：`src/sim/rules.js`、`src/sim/engine.js`、`src/sim/ending.js`、`src/sim/selectors.js`、`tests/sim.test.mjs`。
- **3D 星球作者**：`src/three/planet.js` + 自己的临时测试文件（放 `tests/manual/`，不要引到主页面构建）。
- **声音作者**：`src/audio/soundscape.js`。

## 2. 游戏流程与状态形状（所有模块共享）

一季 12 旬。每旬：`phase='event'`（读旬事 → 3 选 1，结算 → 写 journal、flags、效果）→ `phase='action'`（2 点「心灯」= 2 次行动；`action` 可从 6 个地点动作选，可少用 1 次吗？**不可以：必须用完 2 次**才能入夜；同一动作一旬只能用一次）→ 玩家点「收拢心灯 · 入夜」→ `settleTurn` 自动结算、推进到下一旬（新 `phase='event'`）；第 12 旬入夜后 `phase='ended'`、`endingId` 定稿。

```js
// state —— 纯 JSON、可 structuredClone、可 localStorage 序列化
{
  version: 1,
  playerName: '听汐使',
  turn: 1,                     // 1..12
  phase: 'event',              // 'event' | 'action' | 'ended'
  actionsLeft: 2,              // 0..2
  usedActions: [],             // 本旬已用 action id（'well' | 'sunyard' | 'market' | 'north' | 'heart' | 'home'）
  stats: { water: 41, food: 55, livelihood: 47, trust: 61, burnout: 36, border: 43, standing: 50 },
  macro: { prices: 124, jobs: 57, debt: 68 },
  factions: { council: 52, workers: 45, merchants: 40, wardens: 48, healers: 56 },
  bonds: { cheng: 24, wenjin: 22, luolan: 18, qilan: 20, lingzhou: 26 },
  flags: {},                   // 字符串键 -> true
  clues: [],                   // [{ id, text, turn, source }]
  journal: [],                 // 见下；按时间顺序，最新在末尾
  history: [],                 // 快照：初始 {turn:0, stats, macro, factions, bonds}；每次入夜后 push {turn, stats, macro, factions, bonds}
  visits: { well:0, sunyard:0, market:0, north:0, heart:0, home:0 },
  currentEventId: 'e01',       // 已结束时为 null
  endingId: null,              // 'common-tide' | 'together-winter' | 'hard-shore' | 'salt-war' | 'ochre-crash' | 'silent-well' | 'warm-afterglow'
  endingTurn: null,            // 结束时的 turn
  lastNight: null,             // 最近一次入夜的 report（见 settleTurn）
}
```

`journal` 条目（UI「手记」/时间线按它渲染，简单纯文本）：

```js
{
  id: 'j-...',           // 唯一即可，如 `evt-1-e01`, `act-1-well`, `night-1`
  turn: 1,
  kind: 'event' | 'action' | 'night',
  icon: 'drop' | 'well' | 'coin' | ...,
  kicker: '第 1 旬 · 旬事',
  title: '井绳短了一指',
  choice: '先蹲下来，听完打水的人怎么说', // 可选：事件选项/动作名
  text: '结果正文',
  changes: { stats:{}, macro:{}, factions:{}, bonds:{} }, // 实际施加的增量，未变项可省略或为 0
  flags: ['...'],        // 可选
  news: ['...'],         // 可选，事件 outcome.news / 夜账新闻
  target: 'cheng'        // 可选，回信对象
}
```

## 3. 模拟引擎接口（`src/sim/*`）

`src/sim/rules.js` 导出：
- `MAX_TURNS = 12`
- `STAT_KEYS`, `MACRO_KEYS`, `FACTION_KEYS`, `NPC_KEYS`, `ACTION_IDS`, `ENDING_IDS`
- `STAT_META`：`{ water: { label:'水位', env:'water', good:'high', ... }, ... }`（至少 label；可含 tone 提示）
- `MACRO_META`：`{ prices:{label:'灯价',unit:''}, jobs:{label:'有工率',unit:'%'}, debt:{label:'灯债压力',unit:''} }`
- `FACTION_META`：`{ council:{label:'泉议', glyph:'well', color:'#..'}, ... }`
- 起始值常量（与 canon-brief 一致）
- 阈值/描述函数：`describeStat(key, value)`、`describeMacro(key, value)` 返回 `{ label, tone: 'good'|'ok'|'warn'|'bad', text }`。

`src/sim/engine.js` 导出（全部纯函数，不修改入参；无 `Math.random`；返回新 state）：

- `createRun({ playerName = '听汐使' } = {})`：初始 state，`phase:'event'`, `currentEventId:'e01'`，history 预置 turn 0 快照，`flags:{}`。
- `getCurrentEvent(state)`：返回对应 event 对象（来自 `content/events.js`；ended 时 null）。
- `chooseEventOption(state, optionId)` → `{ state, event, option, outcome, changes }`。校验 phase==='event' 与 option 存在；应用 outcome 的 `effects`→stats、`macro`、`factions`、`bonds`、`flags`、`news`；push journal；`phase='action'`；`actionsLeft=2`；`usedActions=[]`；`currentEventId=null`。值 clamp 0..100（macro.prices/jobs/debt 也 0..100；prices 可上限 200？统一 0..200 给 prices，其余 0..100；见 §4）。
- `useAction(state, actionId, options = {})` → `{ state, action, receipt, changes }`。校验 phase==='action'、actionsLeft>0、未用过该动作；对 `home` 要求 `options.target` ∈ NPC_KEYS；应用动作的 `effects/macro/factions/bonds/flags`；`home` 另外给 `bonds[target] + 12` 与 flag `wroteLetter_<target>`；`visits[actionId]++`；选择 `action.receipts[Math.min(prevVisits, receipts.length-1)]` 作为正文（`{name}` 占位符替换成该 NPC 的名字，仅 home 用）；首次触发 action.clue 时加入 `state.clues` 并写进 receipt；push journal（kind:'action' / home 带 target）；`actionsLeft--`，`usedActions.push(actionId)`；返回 `receipt = { actionId, title, text, target?, targetName?, changes, clue?, firstVisit }`。
- `settleTurn(state)` → `{ state, report }`。要求 `phase==='action' && actionsLeft===0`；执行**自动旬末结算**（见 §5）、push night journal、push history 快照；生成 `report` 并存入 `state.lastNight`；若 `turn < 12`：`turn++`，`currentEventId` = 下一旬事件 id，`phase='event'`，`actionsLeft=2`，`usedActions=[]`；否则 `phase='ended'`，`endingId = resolveEnding(state)`，`endingTurn=turn`，`currentEventId=null`。返回 `report = { turn, entries:[{ key, kind:'stat'|'macro'|'faction'|'bond', label, delta }], before, after, news:[...] }`。
- `getDerived(state)` → `{ statuses: {statKey: {label,tone,text}, macroKey:...}, description: '...', canSettle, currentEventId, endingId }`（至少包含各指标描述；`canSettle = phase==='action' && actionsLeft===0`）。
- `hydrateRun(raw)`：校验/补默认并返回 state（用于读 localStorage 的存档；损坏时返回 null 或抛错，文档写清）。

`src/sim/ending.js` 导出 `resolveEnding(state)` → ending id（只用 state 的 stats/macro/flags/bonds/factions）。按 canon-brief §8 的大方向实现；必须保证 7 个结局都有可达路径（自己用搜索/定向策略验证），并在注释中写明实际阈值。最终由 `tests/sim.test.mjs` 保障。

`tests/sim.test.mjs`（`node --test tests/` 运行）至少覆盖：
1. 初始值、回合、history、journal、clamp；
2. 完整 12 旬可达（固定策略），状态不变量（0–100 等）、确定性（同选择同结果）；
3. 非法操作（重复行动、跳过事件、无目标回信、耗尽心灯前入夜）抛清晰错误；
4. 7 个结局都可达（给出至少 7 条策略/脚本或搜索到的一条路径；如果某结局不可达，调整数值/事件权重或向 lead 报告不要静默删掉结局）；
5. action/event 数据一致性（每事件 3 选项、turn 连续、唯一 id、effects 键合法）。
测试只依赖 Node 内建模块。可另写一个 `scripts/playtest.mjs` 做平衡性蒙特卡洛（可选，若放 `tests/balance.test.mjs` 注意运行时长 <10s，或作为 `npm run balance`）。

## 4. 数值范围与施加规则

- 统计 7 项、factions、bonds：clamp 到 0..100。
- `macro.jobs` 0..100；`macro.debt` 0..100；`macro.prices` clamp 到 40..200（起始 124）。
- `effects`（stats）应保留 `water/food/livelihood/trust/burnout/border/standing` 的键名；`macro` 用 `prices/jobs/debt`；`factions` 用五方 id；`bonds` 用五 NPC id。未知键报错或忽略（建议开发期 throw 便于发现拼写）。
- 事件/行动 outcome 中未写的键视为 0。
- 行动后可触发旗标；所有 effects 即时生效并在 `changes` 中返回（只含非零）。

## 5. 自动旬末结算（`settleTurn`，模拟作者定稿并调平衡）

必须让「水/粮/物价/就业/民生/心疲/界险/心汐/五方/羁绊」呈现**可解释的因果链**，并在 report.entries 里逐条显示（中文标签 + delta）。建议：

- 水：基准消耗 −3~−4/旬；`covenant_tiered`/`covenant_assembly` 节水 +1~2；`water<25` 额外损耗；`rain_*` 事件已在选项里加水。
- 粮：基准消耗 −2/旬；`water<25` 再 −1~2；`sunyard_coop` / `border_market` 等 +1；`grain_pledge` 后续每旬 +1~2。
- 灯价：基准 +1/旬；水或粮过低时额外 +1~2；`debt>75` 额外 +1；`ledger_open`/`ledger_people` 或 `covenant_tiered` 可 −1 压价；`market` 行动、`grain_pledge`、`ledger_sealed` 等已在选项/行动里即时调价。注意别让物价无脑爆表；玩家有干预手段。
- 就业：受 `sunyard_coop`、`grain_pledge`、`border_market`、`debt_takeover` 等影响每旬 ±1~2。
- 民生：每旬按 `jobs`、`prices`、`food`、`water` 自动漂移；也可被事件/行动即时调整；尽量别让「自动漂移」推翻玩家的即时成果。
- 心疲：物价/缺水/界险高时 +1~2；心汐高、`cool_night`、`little_lights`、`ledger_people` 等 −1。
- 心汐：民生、食足、物价、心疲、账本公开性等共同推动（差则 −1~2，好则 +1）；高心汐能缓冲心疲。
- 界险：`north_firm`、`storm_grab` 后续可 +1/旬；`north_shared`、`north_healing`、`north_water`、`storm_shelter`、`border_market` 可 −1/旬（有下限）；不要自动把界险推爆。
- 五方信任：每旬按各自的关注点小幅漂移（±1），让事件/行动仍是主要来源；不要都在涨。
- 羁绊：不自动衰减。
- 声望：`trust`、三事表现可小幅影响；以事件/行动为主。
- `border >= 62` 或 `prices >= 154` 等会触发结局，自动漂移需留有可玩空间。
- 首旬若自动结算太狠会让前期挫败；建议总平衡：合理但非最优玩法应能落在「余温」附近，善意且会算账的玩法可到「共潮」，偏科/冷漠/强硬/放任有各自代价。请用脚本验证各结局可达，并把数值和路径写进 `docs/balance-notes.md`（模拟作者可新建，属你的文件）。
- report.entries 里要有让玩家「看懂这一旬为什么变了」的 5–10 条明细（含自动变化 + 回合固定事件，如「母井蒸发 −3」「晒场共厨 +1」「灯价上涨 +1」）。`report.news` 给 1–3 条可选的盐垭短讯（由状态/旗标生成，如「灯价指数报 128，街市灯油一日三改价」）；不能是随机 Math.random（按 turn 与数值选定即可）。

## 6. 内容数据结构

### 6.1 `src/content/actions.js`（lead 写，sim 读取）

```js
export const ACTIONS = [
  {
    id: 'well', location: 'well', name: '坐井听泉', glyph: 'well',
    verb: '去井边坐一会儿', summary: '一句在行动台上显示的短句',
    receipts: ['第一次到访的结果正文（2–4 句）', '再次到访的另一段', ...],
    effects: {...}, macro: {...}, factions: {...}, bonds: {...},
    flags: ['heardWell'], clue: { id: 'clue-well', text: '...' },
    targeted: false, // 仅 home 为 true
  }, ...
]
```

### 6.2 `src/content/events.js`（剧情作者）

```js
export const EVENTS = [
  {
    id: 'e01', turn: 1, chapter: '第一幕 · 旱',
    kicker: '初霜旬 · 井绳收紧',      // 旬首小标
    title: '井绳短了一指',
    place: '滴井院', glyph: 'drop',    // 图标 key，见下
    lede: '一句像报纸导语的引子。',
    body: ['正文段 1', '正文段 2'],   // 2–4 段；总长 160–300 字
    quote: { text: '……', who: '阿澄' },  // 可省略
    options: [
      {
        id: 'listen',            // 事件内唯一
        label: '先蹲下来，听完打水的人怎么说',  // 选项按钮上的标题（≤24 字）
        hint: '把耳朵放低，不急着给答案。',        // 一句倾向说明（≤34 字）
        outcome: {
          title: '听见了井底的回声',   // 结局面板标题
          text: '2–4 句结果叙述，承接选择，写清发生了什么；不要把数值写成说明书。',
          effects: { trust: 5, burnout: -2, standing: 1 },
          macro: { prices: 0 },
          factions: { council: 2, workers: 3 },
          bonds: { cheng: 4 },
          flags: ['well_night'],
          news: ['盐垭旬报短讯，可选 1–2 条'],
        }
      }, // 恰好 3 个
    ]
  }, ...
]
```

- 12 个事件，`turn` 1..12 一一对应，id `e01`..`e12`；必须按 canon-brief §8 的主题与固定旗写。
- 每个选项 outcome 都要有小幅**权衡**（至少 1 个正向、1 个代价；或不同人群之间的再分配），让 3 个选项互有长短。主要剧情旗与数值请与结局可达性配合（可与模拟作者协作；可跑 `node --test`）。
- 允许 `macro.debt` 变化。数值幅度参考：关键选择 stats ±3~8，macro.prices ±3~8，macro.debt ±5~12，jobs ±2~6；factions ±2~8；bonds ±2~7。避免所有选项都只加不减。
- `glyph` 可用：`drop` `well` `coin` `grain` `bowl` `heart` `flame` `tower` `seal` `ear` `ledger` `sun` `lantern` `moon` `storm` `rain` `caravan` `tide` `letter` `scale` `hand` `spark` `mask`。
- 文件顶部注释列出所有 flags（名称 + 一句话含义 + 属性：井/债/界/心/账/终局）。
- 写作要求见 canon-brief §10；每旬事件要像真的发生在这座城，有具体人、地、物、数字、旧事；三选一不要有显而易见的「正确答案」。尽量让同一选项的结果能承接前文选过的旗（可以在 outcome.text 里自然带一句，如「上次你把夜闸改成了明渠，这一次……」）；若做不到，至少不要矛盾。**不要引用不存在的角色或与 canon 冲突的既有事件**。

### 6.3 `src/content/endings.js`（剧情作者）

导出：
- `ENDING_IDS`（可选，从 `sim/ending.js` 也可 import；避免循环依赖：ending.js 不 import endings.js）。
- `buildEndingPage(state)` → 完整页面 view-model（state.endingId 已由引擎写入；若无则用 `warm-afterglow`）：

```js
{
  id: 'common-tide',
  name: '共潮', en: 'THE COMMON TIDE', kicker: '季末评语 · 上上签',
  glyph: 'tide', tone: ['#...', '#...'],   // 可省
  lede: '一句题记',
  body: ['结局正文 2–4 段（要有具体画面、人物、这一季选择的回声）'],
  closing: '一句余韵',
  headline: '《盐垭旬报》季末头版标题',
  verdicts: [
    { key: 'well', label: '井', title: '...', text: '...' },
    { key: 'lamp', label: '灯', title: '...', text: '...' },
    { key: 'border', label: '界', title: '...', text: '...' },
  ],
  epilogues: [ { npcId:'cheng', name:'阿澄', text:'...' }, ... 5 位 ],
  replayHint: '再走一季可以试试……',
}
```
- 7 个结局都有完整正文（每条 300–500 字）、三 verdict、五人 epilogue（要随 bond 高低、flags、结局变化；可以写公共池 + 按结局/羁绊选句）。必须处理：玩家可能已和某人不熟；不要凭空称「挚友」。
- 每个结局的气质要不同：`common-tide` 明亮而不虚假；`together-winter` 温暖但承认物质困局；`hard-shore` 克制发冷；`salt-war` 不热血、写礼战的荒诞和代价；`ochre-crash` 写经济崩解的具体；`silent-well` 写「共感耗竭」；`warm-afterglow` 平实温柔。
- UI 会渲染这些字段；末尾不要 Markdown 标记。

### 6.4 `src/content/letters.js`（剧情作者）

导出 `LETTERS`，按 NPC id：
```js
export const LETTERS = {
  cheng: {
    name: '阿澄', role: '滴井院守井人',
    early: { // turn <= 6
      title: '给阿澄的信 · 水线以下',
      body: ['你写下的话，2–3 句'],
      reply: '阿澄回你的一句/两句（用她的口吻）',
    },
    late: { ... turn >= 7 ... },
  }, ...
}
export function getLetter(npcId, state) // 返回 early/late 对应对象（含 npcId, name, role, title, body, reply）
```
- 5 人 × 2 封，每封 60–120 字正文 + 1–2 句回音；体现人物口吻与季节变化，不能与 canon 冲突。
- `home` 行动 UI 会展示信与回音；引擎只处理数值。

### 6.5 `src/content/codex.js`（世界志作者）

供游戏内「图志」渲染，导出：
```js
export const CODEX = {
  lastUpdated: '归历 213 年 · 枯橙季',
  sections: [
    {
      id: 'planet', nav: '星与壤', label: '01 / 星与壤',
      kicker: '余温星系 · 第二行星',
      title: '一颗更干、更暖的星球',
      lede: '...',
      blocks: [
        { type: 'paragraphs', items: ['...', '...'] },
        { type: 'facts', items: [{ label: '直径', value: '0.94 R⊕', note: '...' }] },
        { type: 'timeline', items: [{ tag: '归历元年', title: '抵达', text: '...' }] },
        { type: 'cards', items: [{ tag: '井', title: '...', text: '...' }] },
        { type: 'quote', text: '...', cite: '...' },
        { type: 'note', title: '...', text: '...' },
      ],
    }, ...
  ]
};
```
- 建议 6–8 个 section：星与壤（天文地理）、绒裔（身体/礼俗/性格）、十二旬之地（盐垭地标）、来处（时间线/历史）、井与灯（经济/三件难事）、边界（礼战/停火约/砾洲）、五方声音（政治/派系）、心汐词典（术语）。
- 每个 section 3–7 个 block；内容可读、有细节、有数字、有轶事，与 canon 一致；总长 3500–6000 中文字。为 UI 排版权衡：`paragraphs` 每段 ≤ 110 字；`cards` 3–5 张；`facts` 4–8 个；`timeline` 6–10 个。支持上述 block 类型即可，不要自造未知类型（可加 `note`）。
- 图志是一个可打开的「世界观百科」；文字质量是作品的一半，请当成一本可独立阅读的小书来写，而非设定清单。

### 6.6 `src/content/dossiers.js`（世界志作者）

```js
export const DOSSIERS = {
  cheng: {
    id: 'cheng', name: '阿澄', role: '滴井院守井人', shortRole: '守井人',
    age: 57, pronoun: '她', glyph: 'well', accent: '#e8b676',
    quote: '井不会骗人，只是人常常不肯蹲下来听。',
    intro: '一句人物志导语（30–50 字）',
    body: ['肖像与来历段 1', '段 2'],   // 3–4 段，约 220–320 字
    tells: ['习惯/小动作 1', '2', '3'],       // 3 条
    wants: '她想要的……',
    girds: '她过不去的……',                  // 心结/防御
    bondLines: [ // 四档羁绊，用于人物卡底部的一句体感
      { min: 0, text: '...' }, { min: 35, text: '...' }, { min: 55, text: '...' }, { min: 75, text: '...' }
    ],
  }, ... 5 人
};
```
- 名字、年龄、代词、角色须与 canon 一致；`accent` 用暖色调；`body` 写具体、有体温的细节；不重复 codex 的大段内容，而是私人的一面。
- `events.js`/`letters.js` 的口吻应与此一致（不必逐句一致，但人设统一）。

## 7. 3D 星球模块（`src/three/planet.js`）

主创会把它挂在标题页（全屏 `<canvas id="planet-canvas">`，深色夜空，左侧覆盖标题/文案，所以**视觉重心在右侧 58–68%**）。

```js
import * as THREE from '../../vendor/three.module.js';
export function createPlanetStage(canvas, { reducedMotion = false } = {}) {
  // 自建 WebGLRenderer/Scene/Camera，自管 requestAnimationFrame（document.hidden 时暂停）
  // 响应 canvas 尺寸（ResizeObserver 或 window.resize）
  // 返回 { dispose(), resize(), setActive(active), setReducedMotion(bool) }
  // 初始化失败/无 WebGL 时返回对象并在 canvas 上给优雅的 2D fallback（不抛到页面）
}
```
- 画面：深靛/墨紫星空 + 暖橙大行星（占画面高约 68–78%，中心约在画布 66–70% 宽、52% 高）；**明确是橙色世界**：赭橙大陆、奶油/浅金盐地、少量深青碧盐海（约 30% 表面，不要蓝色海洋地球）；云带/薄云、边缘大气辉光、晨昏线；两颗卫星（浅杏色盐月、青灰小铃月）；稀疏星点、远处星云/恒星暖光。可缓慢自转、云层微动、星点闪烁、月轨慢移、轻微视差。
- 构图要避开左侧：不要放大标题元素；星球左缘最好在画面 40% 之后；行星光从左上或左侧来，让暗部有层次；整体不要过曝、不要高饱和霓虹。颜色参考：#0e1018 / #1a1420 天空，#f2a45c #d9773e #ffd39a #9e4f2e 行星，#2f6863 #3d8780 盐海，#f5d7aa 盐月。
- 性能：`renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75))`；`antialias:true`；尽量少后处理（可无）；移动端降采样；确保在 1440×900 Chrome headless 可 3–5 秒内出首帧并有截图证据。
- 自测：写一个临时 `tests/manual/planet.html` 引入模块、`node tools/serve-static.mjs` / 本地 `python3 -m http.server` 启动，Chrome headless 截图到 `tests/manual/planet.png`（不要放进 `screenshots/`，主创终验用）。不要在 `index.html` 里写东西（主创拥有）。
- 可参考根仓库 `lab/seaside-cafe` 的 Three.js 用法与 vendor。不要用外部 CDN/图片；一切程序化。**只 import vendor 的 three**。
- 如果时间允许：让 canvas 支持 `?planetOnly=1`? 不必。返回的 API 即可。

## 8. 声音模块（`src/audio/soundscape.js`）

原生 WebAudio，零素材，自包含：
```js
export function createSoundscape() {
  return {
    async enable(),       // 用户手势后创建/恢复 AudioContext；成功 true
    disable(),            // 暂停/静音，不销毁上下文；下次可恢复
    toggle(),             // 返回 boolean enabled
    isEnabled(),
    setMood('title'|'town'|'event'|'ending'), // 平滑切环境
    sfx('click'|'choice'|'chime'|'turn'|'open'|'close'|'ending'), // 短促、克制
    dispose()
  };
}
```
- 氛围：极轻的暖色 pad 长音（D/A/F# 之类）、风声/盐尘颗粒感噪声（滤波）、偶发的五声音阶风铃/风弦、低频柔和「低鸣」；标题更空灵，城镇更暖，事件更专注，结局更开阔。音量小、不刺耳、不循环突兀；所有节点可 clean stop。
- 必须等 `enable()`（用户点击）后才 `new AudioContext`/`resume`，不可自动播放。所有调用在 AudioContext 不可用时静默降级（不要抛错）。
- 自测：Node 下仅做导入/语法检查；headless Chrome 用 `--autoplay-policy=no-user-gesture-required` 简单验证无异常（可选，写进回报）。若无法验证真实听感，说明即可。
- 不要用任何外部音频文件或库。

## 9. 交互/视觉基调（供所有创作者参考）

- 标题页：**晞壤** 大字 + 心潮；「这里没有海啸，只有心潮。」；开场短文；「进入盐垭」。
- 色彩：墨夜 #171210、深赭 #2c1b15、琥珀 #e9a45b、盐白 #f6e8cf、青碧 #5b9a91、珊瑚 #d8755e；衬线中文标题（Songti SC / Noto Serif SC），无衬线正文（PingFang SC）。
- 图标线稿风（1.7px stroke），可用 key 见 §6.2。
- 文案标点用全角中文标点；排版少用感叹号；关键术语保持 canon 写法（「心汐」「心疲」「听息」「回音礼」「共感席」「灯语」「绒裔」「旧骨」「回岸」「砾洲」「井约」「停火约」「潮生祭」「枯橙季」「归历」）。

## 10. 提交回报格式（给 lead）

- 文件清单（绝对/相对路径）
- 完成的验证命令 + 通过/失败结果
- 关键设计决定 & 任何与 canon 的偏差
- 仍需 lead 整合/注意的点
- 时间允许时的可改进项
