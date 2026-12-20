# 《栖澜 · 万卷潮》内容与工程契约

> 版本：1.0（2026-12-20）  
> 本文是首版施工时的共享契约。它同时说明世界口径、数据形状、引擎边界与验收口径；后续维护以 `docs/world-bible.md` 与 `docs/design-notes.md` 为主，本文保留作数据字典。  
> 工作目录：`lab/worlds/qilan/`。零依赖、零构建：原生 ES Modules + vendored Three.js r187，Node 22+ 静态服务器。

> **⚠️ 历史契约 · 最终实现以代码与 `docs/balance-notes.md` 为准（v1.0.0, 2026-12-20）**  
> 本文是首版施工契约与数据字典；平衡迭代后下列数值已被覆盖：初始阅众 **44**（旧 48）、初始卷贝 **180**（旧 160）；共阅收入改为 随喜 `round(阅众×0.38)` / 季卡 `round(阅众×0.76)`，成长改为 +0.15/+0.05 与 −0.5/−0.45/−0.1；阅众成长与均值回落公式按 `src/sim/selectors.js` 最终版；机器人三政策与 8 结局阈值按 `src/sim/ending.js`；离线不是「封顶 8 小时」，而是**潮钟停驻 + 潮息（8 潮等量上限、折率 0.6、约 20 分钟攒满）**，详见 `docs/balance-notes.md` §6。本文其余设定、ID、数据形状仍有效。

---

## 一、世界一句话

**澄岚星系第四行星「栖澜」**，一颗被绿色植物与青蓝水域覆盖的星球，是整个星系保存智慧与知识的「活体图书馆」。这里的人是带有听风耳与潮尾的「听风裔」——外人爱叫他们猫娘、猫裔，但他们自己更愿意说「栖澜人」。在一片「答案像自来水一样」的速答时代，栖澜万卷馆仍坚持：**机器能替你找书，不能替你读书；能替你补页，不能替你写页。**

玩家是刚到任的**听卷人阿澄**。在大潮季的十二个潮期里，照看岛上七扇潮窗，养三股潮眼卷流，带三位学徒出师，守住人机边界，也把一本现实的账算平。十二潮后可上望潮台主持**望潮夜**，一季的「馆运」落定；之后还可继续留馆。游戏既可挂机看潮，也可随时在 3D 浮岛上散步。

### 1.1 命名表（必须统一）

| 项 | 定名 | 备注 |
| --- | --- | --- |
| 作品名 | **栖澜 · 万卷潮** | 英文 **QILAN — THE PAGE TIDE**；副题可用「万卷潮生」 |
| 星系 / 恒星 | 澄岚星系 / 昭岚 | 昭岚是一颗温暖安静的黄矮星 |
| 六颗行星 | 炉砂、铜垣、盐珀、**栖澜**、弦霜、远箫 | 栖澜第四；弦霜是带环气态巨行星；远箫最冷 |
| 行星 | **栖澜** Qilan | 1.06 R⊕ · 0.91 g · 一昼夜 26.4 小时 · 一年 318 日 · 水域 67% · 植被 94% · 小卫星「砚月」 · 淡淡的尘埃环「字环」 |
| 地理 | 青潮海、雾栖群岛、**万卷岛**、听潮埠 | 万卷馆在万卷岛上；岛被巨大的浮根托起，随潮轻轻起伏 |
| 图书馆 | **栖澜万卷馆**（简称万卷馆） | 星系智慧图书馆 / 澄岚文脉总库；立馆 112 年；人类抵达 277 年 |
| 岛上的七个地点 | 潮心馆、育才院、织卷坊、青芷账房、缄默库、浮根圃、望潮台 | `heart / academy / atelier / ledger / quiet / garden / terrace`；听潮埠是出生点/码头，不计入七窗 |
| 玩家 | **阿澄**，24 岁 | 新到任的听卷人，从弦霜观象台调来；戴一枚听卷铜环 |
| 前任 | 闻溪 | 退休的老听卷人；留下便笺「书不是等的，是养的」 |
| 创始人 | 青芷 | 112 年前建馆；青芷账房以她命名 |
| 三位学徒 | **阿棠**（17，诗与歌）、**阿栎**（22，自然志）、**小满**（19，星图数理） | 出师答辩的持有者；详见 `apprentices.js` |
| 馆中成人 | **栗伯**（58，青芷账房）、**闻砚**（34，缄默库机师）、阿绫（织卷师）、阿锅（听潮埠「一勺潮」夜宵摊主，管夜校的灯油） | 阿绫、阿锅可作次要人物 |
| 外部来客 | **白鹭**（41，文脉信托审计员）、**云雀**（36，瞬答公共合作部负责人，万卷馆旧学生） | 都不是反派；各有道理 |
| 速答公司 | **瞬答** | 口号「不必读万卷，只需问一句」；旗下答案服务，合作项目名「**万卷云**」 |
| 资助方 | **文脉信托** | 给万卷馆拨「定补」；每潮拨款额由事件改写 |
| 三台缄默机 | **砚龟 T-01**（归架搬运）、**页蛾 M-02**（修裱控湿）、**听贝 Q-03**（检索指路） | 仅此三台；能做窄任务，不能代答、擅断、越夜 |
| 三缄 | **一不代答，二不擅断，三不越夜** | 缄默公约；岛上的人机边界靠它和人的复核守住 |
| 版权/出版方 | 纸页社 | 铜垣的旧牌出版社，第 12 潮来函 |
| 旧岸 | 母星「旧岸」 | 277 年前被「总答」接管；十二艘「听澜书舟」载书、种子与仪器离开 |
| 听风裔 | 栖澜人；「听风适应」的遗传结果 | 外号猫娘/猫裔；耳为「听风耳」，尾为「潮尾」，舒服时会「呼噜」；不抓别人尾巴，耳根只给家人碰 |
| 关键物 | 活页、烛思、阅众、卷贝、公信、人机边界、馆心、藏卷 | 见 §三 |
| 潮期 | 十二潮，三日：第 1 日晨潮/午潮/暮潮/夜潮，第 2 日同，第 3 日同；之后为「长潮」 | 每潮 90 秒；第 13 潮起可随时上望潮台 |
| 结束仪式 | **望潮夜** | 在望潮台主持；产出「馆运」，收入馆运簿 |
| 图志 | **万卷图志** | 八章 + 人物志 + 卷灵 + 年表 + 词条 |

### 1.2 世界基调

- **太阳朋克**：不是回到过去，而是把光、风、水、木、玻璃用在「让人更像人」的地方；城市/馆舍长在植物里，技术温和、可维修、可理解。
- **Frutiger Aero**：青蓝透明的水光、玻璃、气泡、柔亮高光、圆润的白色曲面、橙金色的太阳、水珠与叶脉；界面是透亮的玻璃片，不是暗色终端。
- **感性与理性并存**：账本要算，耳根和尾巴也要听；公信、馆心与人机边界都不是装饰数字。冲突来自立场与稀缺，不来自坏人。
- **不要写死反派**：白鹭要让信托可持续，云雀相信答案平权，小满有弟弟的药费，阿棠有想被看见的心。选择要做的是承担代价，不是「打坏人」。
- **不要提游戏术语**（数值、玩家、结局、关卡、任务）进入正文；文风具体、温和、有细节：纸蕨、灯芯、潮气、桂花糖、铜环、耳尖、尾巴尖、玻璃上的水痕。

---

## 二、文件所有权与数据形状

首轮由多人协作；每个文件只有一个写手，互不覆盖。

### 2.1 `src/content/codex.js`（lorekeeper）

导出：

```js
export const CODEX_CHAPTERS = [
  {
    id: 'planet',            // 8 章，id 依次：planet, library, people, machines, academy, ledger, island, history
    no: '01',
    title: '潮上的第四行星',
    en: 'THE FOURTH WORLD',
    lede: '一句导语（≤48 字）',
    entries: [
      {
        id: 'planet-qilan',
        title: '一颗会呼吸的绿色行星',
        kicker: '星图 · 1.1',
        body: ['段落 1', '段落 2', '段落 3'], // 2–4 段，每段 50–150 字
        quote: { text: '……', cite: '——……' }, // 可选
      },
    ],
  },
  // ... 共 8 章，每章 3–5 条 entry；总字数 9000–13000 字
];

export const DOSSIERS = [
  {
    id: 'tang',             // acheng, tang, li, man, libo, wenyan, bailu, yunque；可另加 aguo, qingzhi, wenxi
    name: '阿棠',
    en: 'TANG',
    role: '育才院学徒 · 诗与歌',
    meta: '十七岁 · 狸花耳 · 橘红围巾',
    quote: '一句能立住的人物原话',
    intro: '一段 50–90 字的侧写',
    bio: ['生平段 1', '生平段 2', '她此刻的心事'],
    traits: ['……', '……', '……'], // 3 个短标签
    bond: '一句话说明她与听卷人/万卷馆的关系',
  },
];

export const PLANET_FACTS = [
  { label: '半径', value: '1.06', unit: 'R⊕' },
  // 6 条左右：半径、重力、昼夜、水域、植被、卫星/年
];

export const GLOSSARY = [{ term: '听卷人', text: '……' }]; // ≥18 条：活页、烛思、阅众、卷贝、藏卷、潮眼、卷流、细读、流读、共读、三缄、缄默机、听风裔、听风耳、潮尾、页鲼、纸蕨、浮根、沉页窖、听卷铜环、望潮夜、瞬答、万卷云、文脉信托、青芷账房、潮窗……
export const TIMELINE = [{ when: '277 年前', title: '十二艘听澜书舟离开旧岸', text: '……' }]; // 7–9 条，直到「馆历 112 年 · 大潮季」
export const VOICES = [{ name: '阿锅', role: '听潮埠夜宵摊主', text: '一段口述（80–160 字）' }]; // 4–6 条小人物口述，给浮根圃/图志增香
export const ORAL_HISTORIES = [{ id: 'story-1', title: '……', teller: '……', text: '……' }]; // 3 条；供图志「岛民口述」与游戏内「浮根圃」引用
```

要求：八章主题分别为——① 行星与星图；② 万卷馆与「活体图书馆」；③ 听风裔（猫娘/猫裔变异人类、耳尾文化、日常与礼仪）；④ 缄默机与三缄（AI 时代、人机边界、三台机器人）；⑤ 育才院与深培（学徒制、出师、人才与去留）；⑥ 青芷账房与财务（卷贝、文脉信托、共阅方案、用度、财务危机、共读公社）；⑦ 七扇潮窗与岛民生活（地点、夜校、节庆、冲突与温度和理性）；⑧ 馆史与年表。必须提到或解释：大潮季、十二潮、七窗、三台缄默机、三缄、瞬答、万卷云、文脉信托、三位学徒、三位成人、白鹭、云雀、旧岸、听澜书舟、听风适应、望潮夜、馆运簿、页鲼、活页、烛思、卷贝、公信、馆心、边界、藏卷。必须保持与本节其他条目的口径一致（特别是名字、数字、地点、机器人编号）。`docs/world-bible.md` 与 `docs/canon-brief.md` 由同一人写：world-bible 是更完整的设定集（可含地理、历法、礼俗、经济、建筑、技术、冲突、日常、未解之谜），canon-brief 是 2–3 页速览。两份文档可引用代码与截图。

### 2.2 `src/content/events.js`（letterwright）

```js
export const EVENTS = [
  {
    id: 'instant-offer',              // 必须用下方表中的 id
    order: 30,                       // 可选，排序用
    kind: 'letter',                  // 'letter' | 'visit' | 'notice' | 'defense'
    triggerPhase: 3,                 // 到该潮开始（进入第 3 潮）触发；条件事件写 null
    conditional: false,              // true：条件满足时触发（如 cash < 0）
    when: (s) => true,               // 可选；只在 triggerPhase/conditional 上使用
    title: '标题（≤18 字）',
    kicker: '第 1 日 · 暮潮 · 访客',
    sender: '云雀',
    senderRole: '瞬答 · 公共合作部',
    seal: '雀',                      // 单字，用作笺上印
    place: '潮心馆',                  // 发生地/来处
    body: ['段落 1', '段落 2', '段落 3'],   // 2–4 段，60–160 字/段
    quote: { text: '……', cite: '——云雀' }, // 可选
    options: [
      {
        id: 'search-only',
        label: '只开一扇检索窗',
        detail: '授权目录与索引检索，不交全文、不做训练；先收 70 贝合作金。', // 明示非数值/持续后果
        effects: {
          delta: { cash: 70, readers: 3, boundary: -2, trust: 1 },
          flags: { dealSearch: true },
          // 可选：grant: 18, accessPolicy: 'free', budgetMode: 'lean', robotPolicy: 'three-seal',
          //       apprentice: { tang: { graduated: true, stayed: true, path: 'poet' } },
          //       loseVolume: 1, loan: { amount: 120, dueAmount: 140, dueIn: 4 },
          //       enqueue: ['some-event-id'], note: '……'
        },
        outcome: '选择之后的一小段结果文字（60–130 字）。',
      },
      // ... 每个事件 3 个选项（小事件可 2 个，但首版全部 3 个）
    ],
  },
];
```

硬要求：

- **选项 ID 必须唯一**（同一事件内唯一即可）。每个选项的 `effects.delta` 只能使用：`pages, insight, readers, cash, trust, boundary, morale`。数值为有限数字；可正可负。
- `flags` 中的键值可自由设计 bool/number/string，但下列**引擎/结局读取的旗标必须照表使用**：
  - `dealSearch`、`dealFull`、`dealRestructured`、`dealDeclined`、`dealLabeled`、`dealEnded`（瞬答线）
  - `perfClause`、`auditMode`（`'argue'|'perf'|'bare'`，grant-audit）、`renewal`（`'slow'|'perf'|'independent'`，grant-renewal）
  - `robotLoose`、`robotRelabel`、`robotCharter`、`robotNightShift`、`noLayoff`（缄默机线）
  - `nightSchool`、`nightSchoolFull`、`poemAd`（`'defend'|'license'|'hush'`）、`floodRepaired`、`floodLost`、`floodVolunteers`、`schoolAI`（`'noscreen'|'cojudge'|'ban'`）、`festival`（`'swap'|'quiet'|'sponsor'`）、`copyright`（`'public'|'paid'|'coedition'`）
  - `debtResolved`、`staffForbearance`（债务危机）；`burnoutResolved`（倦怠）
  - `energyHike` 会由引擎在第 7 潮自动置 true，不要在内容里写；`robots`/gift 等也不要写。
- **不写未定义的持续效果**。引擎自己读取的旗标及效果见 §三：`dealSearch`（每潮 +2 贝）、`dealFull`（每潮 +5 贝、阅众成长 +0.8、边界漂移 −0.8、公信漂移 −0.2）、`robotLoose`（边界漂移 −0.4）、`robotCharter`（边界漂移 +0.2）、`perfClause`（不直接改数值，仅结局/文本可引用）、`nightSchool` 等为叙事旗标。  
- 每个选项的 `detail` 要写清长期后果与关键代价；数值增减由 UI 自动从 `delta` 生成小标签，不要在手写 detail 里重复列所有数字。持续效果请写在 detail 里（如「此后每潮 +5 贝，边界每潮 −0.8」）。
- **必需事件及触发**（都要有，id 不可改）：

| id | 触发 | sender | 主题 / 必须包含的选择方向 |
| --- | --- | --- | --- |
| `night-school` | `triggerPhase: 2` | 阿锅 | 夜班工人想旁听育才院；开夜校（现金 −22）/ 八把旁听椅 / 学位优先。flags 用 `nightSchool`, `nightSchoolFull`。 |
| `instant-offer` | `triggerPhase: 3` | 云雀 | 瞬答「万卷云」合作：只开检索窗（+70 贝，`dealSearch`）/ 谢绝并公开《慢读宣言》/ 签全面合作（+180 贝，`dealFull`）。选项 id 用 `search-only` / `decline` / `full-deal`。 |
| `robot-boundary` | `triggerPhase: 4` | 闻砚 | 听贝越过「不代答」：加装限位（−12 贝，边界 +5）/ 改「问路卡」并标注机器 / 先观察（边界 −5，`robotLoose`）。 |
| `grant-audit` | `triggerPhase: 5` | 白鹭 | 审计后拨款重定：据理力争（grant 18）/ 签绩效条款（grant 28，`perfClause`）/ 只领基础档（grant 12）。选后 `grant` 用 effects 顶层字段改写。 |
| `poem-ad` | `triggerPhase: 6` | 阿棠 | 阿棠的小诗《把夜调成静音》被瞬答广告盗用：陪她交涉公开（−10 贝）/ 补签授权收 45 贝 / 压下。`poemAd` 旗标。 |
| `flood` | `triggerPhase: 7` | 闻砚 | 沉页窖进水（同时灯油涨价，引擎自动 +6 支出）：连夜抢修（−45 贝）/ 封窖等退潮（−15 贝，`loseVolume: 1`）/ 请夜校一起搬（−18 贝）。 |
| `union` | `triggerPhase: 8`，`when: s => !s.flags.dealFull` | 阿绫（馆员联名） | 馆员联名担忧机器顶班：签《人机共驾约》/ 不裁人但夜班交给机器（+12 贝、边界 −3、`robotNightShift`）/ 保班并加夜宵钱（−16 贝）。 |
| `cloud-answer` | `triggerPhase: 8`，`when: s => !!s.flags.dealFull` | 云雀 | 「万卷云」上线后：收回全文授权改只读检索（−52 贝，`dealRestructured`，`dealFull:false`）/ 继续但加「人读一遍」标记（+28 贝，`dealLabeled`）/ 彻底解约（−72 贝，`dealRestructured`、`dealEnded`、`dealFull:false`）。三选项都必须把 `dealFull` 置 false（继续则保持 true）。 |
| `grant-renewal` | `triggerPhase: 9` | 白鹭 | 续约季：提「慢指标」试点（grant 26）/ 续签绩效合约（grant 32，`perfClause`）/ 改成「共阅自立」（grant 8，`renewal:'independent'`）。 |
| `tide-school` | `triggerPhase: 10` | 阿锅 | 孩子们用瞬答写作业：开无屏共读（−16 贝）/ 教他们和机器一起判断 / 先禁了再说。`schoolAI` 旗标。 |
| `festival` | `triggerPhase: 11` | 阿锅 / 岛民 | 潮生小集：办换书夜（−20 贝）/ 静读点灯 / 把场地让给瞬答做推广（+55 贝、边界 −4）。`festival` 旗标。 |
| `copyright` | `triggerPhase: 12` | 纸页社 | 律师函：坚持公版公开答辩（−16 贝）/ 付授权费（−28 贝）/ 联名复刻版（+36 贝）。`copyright` 旗标。 |
| `debt-warning` | `conditional: true`, `when: s => s.cash < 0` | 栗伯 | 账本红字：发起共筹（+55 贝，公信 −1）/ 向馆员坦白暂缓（+36 贝，馆心 −4、公信 −2）/ 向文脉银行借一季（+120 贝，`loan:{amount:120,dueAmount:140,dueIn:4}`）。`debtResolved: true`，`staffForbearance`。 |
| `burnout` | `conditional: true`, `when: s => s.morale < 34` | 栗伯 | 馆员递辞呈：加夜宵钱（−24 贝，馆心 +7）/ 轮休（−4 贝，馆心 +6）/ 让缄默机顶班（+8 贝，边界 −4，馆心 +3）。`burnoutResolved`。 |

- 三个**出师答辩**也放这里（`kind:'defense'`，`triggerPhase: null`，`conditional: false`，不设 `when`；引擎只在 `startDefense` 时启用）：
  - `defense-tang`：`apprentice:'tang'`，`sender:'阿棠'`，`senderRole:'育才院 · 诗与歌'`，`seal:'棠'`；选项 `poet`（留馆编《潮间诗选》，`stayed:true,path:'poet'`）/ `teacher`（去夜校做驻岛诗教，`stayed:true,path:'teacher'`）/ `envoy`（接瞬答内容顾问聘书，`stayed:false,path:'envoy'`）；三者都要 `graduated:true`。
  - `defense-li`：`apprentice:'li'`；选项 `curator`（守浮根圃，`path:'curator',stayed:true`）/ `teacher`（带夜校孩子下潮间带，`path:'teacher',stayed:true`）/ `seed`（去外岛建浮根分馆，`path:'seed',stayed:false`）。
  - `defense-man`：`apprentice:'man'`；选项 `scholar`（留馆开「星图与潮汐」自主课题：现金 −36，`path:'scholar',stayed:true`）/ `envoy`（去瞬答做驻外观察员：`path:'envoy',stayed:false`）/ `jury`（把选择交给公开答辩：`path:'jury', stayed:'auto'`；引擎会按 `boundary >= 60 && trust >= 56` 决定去留，并把 path 改写为 `jury-stay` / `jury-leave`）。`jury` 选项请提供 `outcomes: { stay: '...', leave: '...' }` 两段结果文字；其余选项用 `outcome`。
  - 答辩选项的 `effects.apprentice` 写法：`apprentice: { tang: { graduated: true, stayed: true, path: 'poet' } }`。可用 `bond: 1` 加羁绊。  
- 每个事件正文 + 结果总计 300–700 字，14 个事件 + 3 答辩，总字数约 9000–13000 字。要有**立场、细节、具体物件**，避免说教。所有事件必须可由真实状态触发（事件条件不得依赖玩家不可达的旗标；`when` 只读 `state`：`s.cash`、`s.morale`、`s.trust`、`s.boundary`、`s.insight`、`s.readers`、`s.phase`、`s.flags.*`、`s.curated` 等；不要调用未定义函数，不要用 `Math.random`、`Date.now`）。

### 2.3 `src/content/apprentices.js`（letterwright）

导出 `APPRENTICES`（顺序：tang, li, man），每项：

```js
{
  id: 'tang', name: '阿棠', en: 'TANG', age: 17, track: 'poetry',
  role: '育才院学徒 · 诗与歌', glyph: '棠', color: '#ff9e8a',
  ears: '一只耳尖有橘红绒毛，听诗时会不自觉转向声源',
  tail: '……', quote: '……', intro: '……', wish: '她心里那件没说完的事',
  likedMethod: 'field',       // 最合拍的教法： tang=field, li=group, man=close
  likedNote: '合拍时的一句小记',
  stages: [                   // 恰好 3 段
    { name: '开耳', title: '把耳朵借给风', desc: '……' },
    { name: '临潮', title: '去码头听三夜', desc: '……' },
    { name: '立卷', title: '把诗印成小册', desc: '……' },
  ],
  lessonNotes: { 1: '第一程完成后的课记（50–90 字）', 2: '……', 3: '……' },
  defenseId: 'defense-tang',  // 严格对应
  defenseReadyText: '答辩前的一句台词',
  defenseBlurb: '……',
  epilogues: { stay: '留在馆里时的一句后续', leave: '离开/驻外时的一句后续' }, // 可选，主要写进 endings.js 的 ENDING_FATES
}
```

### 2.4 `src/content/volumes.js`（chronicler）

导出 `VOLUMES`，恰好 18 条，6 个 track 各 3 条，`id` 格式 `<track>-<1..3>`，顺序自然志 → 诗与歌 → 工造录 → 星图数理 → 人间世 → 语与思。标题固定为：

| track | 三卷标题 |
| --- | --- |
| `nature` | 《潮间带手记》《苔与鸟的钟》《雨树年轮》 |
| `poetry` | 《耳尖上的光》《风从纸背来》《晚潮十四行》 |
| `craft` | 《木与水的榫》《灯芯的算术》《页舟的十二根肋骨》 |
| `stars` | 《潮汐里的分数》《第七颗星的位置》《弦霜环上的风》 |
| `commons` | 《借阅簿上的名字》《听潮埠夜话》《一场没有结论的会》 |
| `words` | 《问句的形状》《慢一点的词》《缄默的语法》 |

每条：

```js
{
  id: 'nature-1', track: 'nature', title: '潮间带手记', en: 'FIELD NOTES FROM THE INTERTIDAL',
  author: '苔婆', year: '馆历 84',       // 作者与年代可自拟，但要与 canon 一致（阿棠可写《晚潮十四行》，小满可写《第七颗星的位置》，闻溪、青芷、阿锅、阿绫、闻砚、弦霜观象台等可作作者）
  teaser: '一句 20–36 字的题签，入藏前可见',
  excerpt: '80–140 字的卷中摘录，入藏后可见；要有文学质感与知识气味',
  inscription: '一句 12–30 字的藏书印/题记（可选，推荐写）',
  color?: '#...' // 可选，不填由 UI 从 track 取色
}
```

### 2.5 `src/content/endings.js`（chronicler）

导出：

```js
export const ENDINGS = [
  {
    id: 'page-tide',           // 必须且只能是这 8 个 id
    no: '01', title: '万卷潮生', en: 'THE PAGE TIDE RISES', seal: '潮', tone: 'bright', // tone: bright|soft|blue|amber|dusk|storm
    tagline: '一句判词（≤22 字）',
    opening: '望潮夜开场的一段（60–100 字）',
    paragraphs: ['正文 1', '正文 2', '正文 3', '正文 4'], // 3–5 段，每段 60–150 字；不同结局收束不同馆运
    closing: '留给下一季的一句话（≤40 字）',
    nextSeed: '下一季的种子/提示（≤30 字）',
    quote: { text: '……', cite: '——……' }, // 可选
  },
  // ... 其它 7 个
];

export const ENDING_FATES = {
  tang: { poet: '……', teacher: '……', envoy: '……', none: '还没出师时的后来……' },
  li:   { curator: '……', teacher: '……', seed: '……', none: '……' },
  man:  { scholar: '……', envoy: '……', 'jury-stay': '……', 'jury-leave': '……', none: '……' },
};
```

八个结局 id、标题与判定（由 `src/sim/ending.js` 实现；内容按此气质写）：

| 优先级 | id | 标题 | 一句话气质 |
| ---: | --- | --- | --- |
| 1 | `lights-out` | 灯熄了，书还在 | 财务或人心撑不住，馆门合上；但书与种子还在，潮水会再回来。苦中留有微光，不是惩罚。 |
| 2 | `full-answers` | 答案很满，问题很轻 | 边界失守/公信过低；馆还在，读者可能更多，但人不再自己想了。 |
| 3 | `lone-lamp` | 一盏灯，万卷书 | 藏卷与边界很硬，公信/读者却疏远；像一座漂亮的孤岛。 |
| 4 | `warm-crowd` | 人来了，卷没留住 | 公信与馆心很高，但藏卷/烛思薄；热闹、温暖，却经不起下一季。 |
| 5 | `page-tide` | 万卷潮生 | 真结局：藏卷、烛思、公信、边界、馆心、账本与学徒都长成了。 |
| 6 | `half-open` | 半开的窗 | 有限合作（检索窗或收回授权后）下守住了边界与公共性；不是纯白，但清醒。 |
| 7 | `broad-calm` | 潮平岸阔 | 没有奇迹也没有大错，账平、人和、书在；平稳的普通好结局。 |
| 8 | `shallow-roots` | 根还浅，潮还长 | 兜底：活下来了，但很多事还浅；不是失败，是还在长。 |

`ENDING_FATES` 每个角色至少写齐表中各 path；`none` 写未出师的后来。每段 30–60 字。

---

## 三、模拟与数值（lead 提供，内容引用）

### 3.1 初始状态

- 第 1 潮 · 晨潮（`phase: 1, phaseT: 0`）；`PHASE_SECONDS = 90`；`SEASON_PHASES = 12`；第 13 潮起 `readyForFinale`。
- `pages 36 · insight 18 · readers 48 · cash 160 · trust 56 · boundary 68 · morale 58`
- `grant 22`（文脉信托每潮定补）；`accessPolicy 'gift'`（随喜）；`budgetMode 'steady'`（如常）；`robotPolicy 'three-seal'`（三缄）。
- 三个机器人 `yan / ye / ting` 均为 1 级；三台在值。
- 三股潮眼：槽 1 `nature + close`，槽 2 `poetry + flow`，槽 3 空（引导玩家填上）。
- 学徒：`tang/li/man` 均 `stage:0, task:null, graduated:false, stayed:null, path:null, bond:0`。
- 未入藏任何卷。`curated: {}`。

### 3.2 潮眼三流（每槽，每潮）

- 基础活页 `5.5`。`pages = 5.5 × 读法倍率 × (1 + 0.12 × 同卷种已入藏卷数) × (0.8 + 馆心×0.004) × 潮汐倍率`。
  - 读法：`close 细读` 活页 ×0.80、烛思 +1.4；`flow 流读` 活页 ×1.10、阅众 +0.9；`shared 共读` 活页 ×0.95、公信 +1.0、馆心 +0.6。
  - 潮汐：单数潮（晨/暮）为**涨潮**：活页 ×1.2；双数潮（午/夜）为**退潮**：烛思 ×1.25。
  - 卷种副产（每槽每潮，受同卷种藏卷加成）：自然志 +0.5 烛思、+0.4 边界；诗与歌 +0.6 馆心、+0.5 阅众；工造录 +5 卷贝；星图数理 +1.1 烛思；人间世 +0.8 公信、+0.3 阅众；语与思 +0.8 边界、+0.3 烛思。
  - 机器人：`砚龟` 在值时活页 ×(1 + 0.07×等级)（三缄）；`页蛾` 降低每潮修缮费 3×等级；`听贝` 每潮 +0.9×等级 阅众。`共驾` 政策下机器人效果 ×1.25、边界漂移 −1.8/潮；`封存` 下无机器人效果、边界漂移 +0.9、馆心 −0.4/潮；`三缄` 边界漂移 +0.5/潮。  
- 边界漂移另加：`robotLoose` −0.4；`robotCharter` +0.2；`dealFull` −0.8。  
- 公信漂移：随喜 +0.05；免费 +0.35；季卡 −0.45；用度 俭省 −0.15 / 如常 0 / 宽裕 +0.15；`dealFull` −0.2；`robotRelabel` 不另计。  
- 馆心漂移：用度 俭省 −0.8 / 如常 0 / 宽裕 +0.7；`sealed` 机器人政策 −0.4；免费开放 +0.1；其余由事件/卷种/读法给出。  
- 阅众每潮成长：`(trust − 50)×0.06 + 已入藏卷数×0.25 + 政策成长(免费 +1.6 / 随喜 +0.6 / 季卡 −0.4) + dealFull 0.8 + 听贝 0.9×等级(+共驾×1.25) + 卷种/读法副产 − 若边界<45 的 −0.5`。最低 8。
- 每潮结算：
  - 收入：`grant` + 共阅收入（免费 0 / 随喜 round(阅众×0.58) / 季卡 round(阅众×0.98)）+ 工造录卷贝副产 + `dealSearch` 2 + `dealFull` 5。
  - 支出：基础 14 + 馆员津贴 26 + 修缮 `max(1, 10 − 页蛾减免)` + 用度（俭省 −9 / 如常 0 / 宽裕 +12）+ 灯油涨价 6（第 7 潮起）。  
  - 净额记入 `cash` 与 `ledger`；若 `cash < 0` → `distress += 1`（累计，不自动清零）；若有一笔到期的借款，结算时自动扣 `dueAmount`，若扣后为负或余额不足则 `loanDefaulted` 并为 `distress += 1`。
- 行动（引擎）：给三槽换卷种/读法、改共阅方案/用度/机器人政策、升机器人、开始带读、校勘入藏、共筹（每季 2 次，+55 / +35 贝，公信 −1，馆心 +1，冷却 2 潮）、代工（≤3 次，−6 活页，+16 贝）、借款（一次，+120 贝；4 潮后自动还 140；可提前还清）、望潮夜、继续长潮。  
- 学段：每学徒 3 段必修 + 出师答辩。教法：`close 亲授`（1 潮，−2 烛思，+2 馆心，合拍额外 +1 烛思）；`group 共读`（2 潮，+2 阅众、+1 公信，合拍额外 +2 馆心）；`field 田野`（1 潮，−8 活页，+3 阅众、+1 馆心，合拍额外 +1 烛思）。合拍对象：阿棠 `field`、阿栎 `group`、小满 `close`。完成一段后自动写课记；三段后 `defenseReady`，须由玩家发起出师答辩。
- 入藏版本（三选一，每卷只能入藏一次，18 卷）：`fine 精校本`（−20 活页，+8 烛思、+1 公信）；`flow 流通本`（−11 活页，+4 阅众、+10 卷贝）；`shared 共读本`（−13 活页，+3 公信、+2 馆心）。每一卷都会让同卷种潮眼加成 +12%，并计入藏卷数。
- 机器人升级（1→2：42 贝 + 2 烛思；2→3：78 贝 + 5 烛思）：砚龟活页倍率 0.07→0.14→0.21；页蛾修缮减免 3→6→9（最低修缮 1）；听贝阅众 +0.9→+1.8→+2.7 每潮（共驾再 ×1.25）。
- 结局判定阈值见 `src/sim/ending.js`，内容无需实现。

### 3.3 参考事件数值

事件的 `delta` 由内容写手依叙事微调，但大体遵循上表 2.2 中的数字，`grant` 用绝对值。`effects.loan` 形如 `{ amount:120, dueAmount:140, dueIn:4 }`，表示此刻 +120 贝，`phase + 4` 结算时自动扣 140 贝。`loseVolume: 1` 表示丢失最后入藏的一卷（引擎处理）。所有事件结果都会写入 `state.notes`。

---

## 四、界面与体验（lead 负责；内容作者只需了解）

- 标题：**栖澜 · 万卷潮**；3D 青蓝星球/浮岛/页鲼；明亮玻璃片 UI；「入馆 / 续守」；图志、须知、声景、馆运簿。
- 首次入馆：一页《到馆帖》（非多步门槛）→ 进入浮岛，出生在听潮埠；可自由散步、点七窗、开馆务；「馆笺」给 4 条轻引导（填满三股潮眼、去育才院、去账房、拾一张游页）。
- 3D 岛屿：七窗 + 听潮埠 + 潮心树/玻璃穹顶 + 瀑布 + 书舟 + 页鲼 + 气泡 + 昼夜（晨/午/暮/夜）循环 + 可旋转/缩放镜头 + 第三人称猫耳听卷人；WASD 漫游、点地面/点地点牌自动走、E 进窗；移动端点底部地点栏自动走并打开面板。左下角/顶部有「留馆」沉浸挂机模式：镜头轻绕全岛、HUD 收拢、潮钟与产出照常走。
- 馆务面板：潮心馆（潮眼三流）、育才院（带读/答辩）、织卷坊（十八卷）、青芷账房（账本/共阅/用度/筹借/代工）、缄默库（三机/三缄）、浮根圃（口述/游页）、望潮台（望潮夜）。顶部：潮钟/资源；右侧或抽屉：公信/边界/馆心 + 当前效果。案头：事件记录/馆务笔记/手边事。
- 图志：八章 + 人物志 + 卷灵（已入藏卷）+ 年表 + 词条 + 手绘风地图；桌面和移动端可读。馆运簿：8 个结局收集；未解锁给提示，不剧透正文。
- 存档 `localStorage`，离线收益（封顶 8 小时）弹《归馆笺》；可重开新季（保留图志已读/馆运簿/卷灵？——卷灵每季重生，馆运簿与已读图志跨周目保留）。
- 声音：程序化 WebAudio（水、风、风铃、鸟、轻垫音、点击/页面声），默认关，需用户点开；不加载外部音频。

---

## 五、写作与验收红线

1. 只写简体中文；标题里的间隔号用「·」，破折号用「——」，引号用「“”」或『』皆可，全文统一即可。  
2. 不出现现实品牌、政治实体、宗教；不抄既有《赤蕤》《锭月》《金稔纪》《晞壤》的专名、句子或人物。  
3. 不把「猫娘」写成媚俗对象：耳、尾是身体与文化，不是猎奇；不写露骨、不写歧视性玩笑。  
4. 所有引用的名字、地点、数字必须与 §1/§3 对齐；写到不确定的地方就少写一点，不要造冲突设定。  
5. 所有文件必须为合法 ES Module，`node --input-type=module -e "import('./src/content/xxx.js').then(...)"` 能加载；不得有外部依赖、网络请求、`Math.random` 或对 `window` 的访问（codex/events/apprentices/volumes/endings 必须纯数据/纯函数）。  
6. 完成后在回复里报告：文件路径、条目数/字数、自检结果、任何与契约的偏离。  
7. 不要改别人的文件；如需修 brief 里的冲突，先在回复指出，lead 会处理。
