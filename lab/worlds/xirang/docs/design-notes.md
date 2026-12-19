# 设计手记 · 验收记录

> 《晞壤 · 心潮》 ｜ 2026-12-19 ｜ 版本 1.0.0  
> 本文记录：为什么这样设计、工程上怎样落地、验收了什么、以及 knowingly 留下的局限。  
> 世界设定见 [`world-bible.md`](world-bible.md)；数值与平衡见 [`balance-notes.md`](balance-notes.md)。

---

## 1. 命题与取舍

**用户要的**：一个 3D 游戏新世界 —— 架空新恒星系第二行星，环境类地但水更少、橙色土地/沙漠更多，整颗星球偏橙；主体是地球移民变异来的猫耳类人；社会更和平和善、注重心灵感受，但要模拟轻度战争与经济危机；要合理、复杂、有趣、可维护，一次成型。

**我们决定的回答**：

1. **做「可玩的季候社会模拟」，不做泛用开放世界**。与其做一个空而大的 3D 地图，不如把一季十二旬做深：每一旬都有必须回答的事、必须分配的两盏心灯、必须读的夜账；十二旬之后，三种危机与五种人的期待会一起给出评语。范围小，密度高，因果清楚。
2. **把「更和善」写成一种有成本的选择，而不是种族天赋**。核心句：**「和善不是天性，是每天要做的选择，也有它的成本。」** 心汐、心疲、共感席、心茸、听息、回音礼，都既是文化，也是一个会被消耗、会被人拿来要求别人的系统。温柔可以成为道德绑架；和平可以靠仪式维持，也会被资源与恐惧顶破。
3. **三件难事是同一件事的三张脸**。井少 → 账紧 → 边界硬。如果数值上三条线互不关联，就只是三个进度条；因此自动结算与 36 个旗标把它们连环起来（例：`sunyard_saved` 推高灯债压力，`north_firm` 后续持续抬界险，`covenant_tiered` 让水位缓慢回稳，`ledger_*` 影响物价与信任与结局资格）。题眼：**水少，所以账紧；账紧，所以边界上的手更硬。**
4. **3D 是「可读的风景」，不是贴图竞赛**。整座盐垭城由程序化低多边形几何构成，一眼是「橙色台地里的阶梯小城」；六处地点有各自的镜头、居民、光和声音；十二旬天气从暮色走向双月、沙暴、盐雨、熄灯夜与潮生祭的清晨。少量 JavaScript 场景代码换来完全离线、可改、可测的 3D 世界；标题页则用一颗完全程序化的星球建立「这是另一颗星球」的第一印象。
5. **不与真正的地球政治/民族/宗教对位**：砾洲、旧骨、回岸人、绒裔、五方都是虚构利益与历史；冲突不是善恶阵营，而是水、债、认错与怕再受伤。礼战有「三不」，有真实伤亡，有 PTSD，也有对面守水人乌勒倒得满满的茶。

**不做**：宠物化/性化的猫娘叙事；「其实一切都很美好」的乌托邦；把战争当热血冒险；把贫穷当可爱布景；真人品牌/现实宗教/民族；用数值惩罚玩家「不够善良」的说教。

---

## 2. 世界与叙事的自洽

### 2.1 名称与命名系统

- 星系 **余温**（Afterglow）— 离开地球后剩下的体温；行星 **晞壤**（日出时被照亮的土地）— 日与土；落点 **盐垭** — 盐与山口；河叫 **赤苇河**，潜流叫 **七号潜流**；首都/天空意象：盐月、铃月、灯绒树、心绒、灯藓、盐枣酿、月铃酥。
- 物种 **绒裔**（不是「猫族」）— 有旧骨、回岸人、不同阶层与代际；两位主要角色是男性/女性，性别与家庭形态自然共存（罗阑「他」、祁岚「她」、聆昼「她」；「同行契」七年一续，三户一巢共育等写在图志与人物志中）。
- 核心词汇全部有词条与使用场景：**心汐、心疲、心灯、听息、回音礼、共感席、调律师、灯语、滴票、灯债/灯签、光铢、灯价指数、暖硼、盐藻、礼战三约、停火约、潮生祭、熄灯夜、无名灯、双月同辉、回岸、旧骨、未归人**。

### 2.2 人物与冲突的灰度

- **阿澄**（守井人）：隐忍；用听水绳与旧铜钱听井；把「我没事」说成一种习惯；心结是「那些没被听见的万一」。
- **闻烬**（晒场代声人）：直、护短、会拿「我们最苦」当资格；左耳缺角是小时候从盐池边拽回小孩留下的；会算账也懂丢脸。
- **罗阑**（回岸商团账房）：嘴利心软；被工盟当作「商团的脸」；私下拿月钱给老匠人垫灯签、记「杂项」；喝盐枣酿会耳红。
- **祁岚**（北哨队长）：守过界碑，左肩有旧伤，听见空炮会醒；屋檐下不挂风铃；有没封皮的小册子；想要停火约再签一次。
- **聆昼**（聆心院调律师）：最会听人说话，却把自己放最后；共感席的铜铃；茶总是凉；「我不是在替大家原谅，我只是怕他们把话都咽下去」。
- 五方不是五个立场按钮：泉议要程序与秩序，工盟要活计与尊重，商团要账与可预期，北哨要安全与被听见的旧伤，聆心院要人别把话咽下去。每个选项都尽量让至少两方的合理关切发生冲突，避免「有一边是坏人」。
- **e11 匿名账本** 的灰度：900 光铢「七号潜流维护费」流向已注销的「同舟行」；同月南坡旧仓多出 240 袋沙麦、40 袋已分给老人与病房、60 光铢是驮夫脚钱与老账房病妻的药钱。是「 fearing 回岸先抬粮价而绕账买粮」还是「体制性分肥」，取决于玩家是否在前文拿到线索、是否公开账本。罗阑经手、老账房知情；不是脸谱贪腐。
- **礼战**：双方遵守「三不」（不伤幼老医护、不毁水脉、不动心塔），用声矢、蜂鸣机、空炮；仍死 412 人、流离 1,700 人（归历 198–201）。战争不是冒险高潮，而是 12 年后依然在祁岚肩上、在界碑边、在年轻守卫空炮响起时的一次耳鸣；在结局「盐风裂境」里，它被写成「空炮重新成了日常」的疲惫，而不是胜利。

### 2.3 文本风格约定

- 短句与长句交替；克制、具体、有体温；不网络梗、不翻译腔、不喊口号。每个选项有具体的人、地点、物、数字。
- 每件旬事：标题（具体意象）、lede（一句报纸导语式的钩子）、2–4 段正文、可选当事人引语、3 个选项（≤24 字标签 + ≤34 字倾向说明）、3 个结果（2–4 句）。
- 选项三原则：① 互有长短，至少一个正向、一个代价（或群体再分配）；② 没有显而易见的「正确答案」；③ 因果能在后文/结局里被认出（例如初霜旬夜闸 → 第五旬井约重审里被提起，第七旬灯会/第九旬盐雨接第八旬余沙，第十一旬接下前面「七号潜流维护费」的线索）。
- 结局要能「放在一起读」：七篇各有不同气质与风景；不是简单地把 7 个结局做成 7 个颜色变体。verdict 与 epilogue 随数值 + 旗标 + 羁绊档位变化；不会凭空称某人「挚友」。

### 2.4 文本资产规模

| 资产 | 规模 |
| --- | --- |
| `docs/world-bible.md` | 10 章 + 读法 + 尾声，约 1 万汉字 |
| `src/content/codex.js` | 8 章 · 45 blocks · 约 4,800 汉字 · 107 items；1 张手绘风 SVG 地图 |
| `src/content/dossiers.js` | 5 人 ×（3–4 段正文 + 3 条细节 + 想要/过不去 + 4 档羁绊）|
| `src/content/events.js` | 12 件 ×（lede + 3 段正文 + 引语 + 3 选项 + 3 结果 + 1–2 条短讯）|
| `src/content/endings.js` | 7 篇 ×（4 段正文 + 题记 + 头版 + 3 评 + 5 人 epilogue + 重玩提示）|
| `src/content/letters.js` | 5 人 × 早/晚 2 封（正文 3 句 + 回音 2 句）|
| `src/content/actions.js` | 6 行动 × 4 段回执 + 线索 + lean |
| `src/content/world.js` | 旬序、六处、五方、五人、7+3 指标与全部 UI 标签 |

---

## 3. 系统设计

### 3.1 状态机

```
createRun() → phase:'event', turn:1
   │ chooseEventOption(state, optionId)   [1 次]
   ▼
phase:'action', actionsLeft:2, usedActions:[]
   │ useAction(state, actionId, {target?}) [2 次；同一行动一旬一次；home 需 target]
   ▼
actionsLeft:0 → settleTurn(state)
   ├─ turn<12 → turn+1, currentEventId=下一旬, phase:'event'
   └─ turn=12 → phase:'ended', endingId=resolveEnding(state)
```

- 所有引擎函数是**纯函数**：不修改入参、返回新 state；无 `Math.random` / `Date.now` / DOM / I/O；可直接 `JSON.stringify`，`hydrateRun` 校验并恢复。
- 非法操作抛带 `code` 的 Error（`INVALID_PHASE` / `ACTION_ALREADY_USED` / `NO_ACTIONS_LEFT` / `INVALID_ACTION` / `EVENT_NOT_FOUND` / `OPTION_NOT_FOUND` / `TARGET_REQUIRED` 等）；`hydrateRun` 对损坏/版本不符/不变量破坏的存档返回 `null`（永不抛错）。
- 夜账守恒：`journal` 存在时校验 `report.before + 当夜 changes == report.after`；`history` 保留 turn 0 + 每夜快照，sparkline 用它。
- 事件/行动/结局/图志/人物志是纯数据；`validateGameData()` + `scripts/check-content.mjs` + 63 tests 同时守住内容与引擎。

### 3.2 自动结算（为什么变了）

完整公式见 [`balance-notes.md`](balance-notes.md)。设计要点：

- **默认每旬的小幅压力**：母井蒸发 −1~−3、粮仓消耗 −1、日子消耗、长季积疲（中后段开始）、枯橙季磨损、灯价上涨；使「什么都不做」会慢慢变坏。
- **干预可被看见**：玩家行动和事件效果是主要来源；夜账只做「自动漂移 + 固定事件」的小步修正，并逐条给出中文标签与 delta。例如 `covenant_tiered` 让井约节水生效、`sunyard_coop` 让晒场后续产出回补、`north_shared` / `north_water` / `north_healing` 让界险持续回落、`ledger_open` 压住灯价/信任。
- **心疲是反作用力**：物价高、缺水、界险高时自动涨心疲；心汐高、共感席、`cool_night`、`little_lights` 等会压心疲。因此「只算账不顾人」会一边把民生拉满、一边把心疲顶到 90 → 静默的井；`economy` 策略 70.8% 落在静默井，就是这个机制的直接结果。
- **心汐与民生互相牵制**：物价/心疲/食足反过来侵蚀心汐；`trust` 太高也会缓冲心疲与界险，但不直接救水位。所以「只关怀」会得到相拥过冬；「善良且会算账」才可能共潮。
- **五方每旬 ±1 的自动漂移**：按各自关注点（水位/就业/物价/界险/心汐/心疲），让阵营不是一次性开关，但主变化仍来自选择。
- **羁绊不自动衰减**：写信/拜访/选项是唯一来源。

### 3.3 为什么是 7 结局与这些阈值

- 先灾难（盐风裂境 → 赭潮卷城 → 静默的井）→ 再希望（共潮 → 相拥过冬）→ 再中间态（硬岸 → 余温）。灾难优先意味着「即使很暖，界险 62/物价 154/心疲 66 仍会先吞掉这座城」。
- **共潮** 同时要求：有共潮约或高信任公投、账本见光、井/粮/民生/就业/物价/灯债/心疲/声望；这是「善意 + 会算账 + 透明」三条同时成立，不是「多刷某两个指标」。
- **相拥过冬** 的「井或灯没有真的接住」让「人心很暖」与「物质没撑住」区分；`together-winter` 在 care 策略下 87.5%。
- **硬岸** 的条件 `!tide_covenant`：签了共潮约但人心冷的，不落硬岸而落余温，避免「做了最和平的事却得到最冷结局」的错位。
- **赭潮卷城** 同时允许灯价/民生/灯债三条线：只花不赚可以触发，debt 86 是一条极窄的「只借不还」路径。
- 七结局全部有真实 12 旬路径；`tests/sim.test.mjs` 逐条断言；`scripts/playtest.mjs` 可打印。当前已知偏窄的是 `hard-shore`（随机约 1%），已在 balance-notes 记录，不再为了「凑分布」而稀释它的叙事气质。

### 3.4 平衡是怎么调出来的

1. 第一轮：模拟收尾工程师以「automatic settlement + ending thresholds」为参数，用 `playtest.mjs` 对 care/economy/security/neglect/mixed/hardline/indulgent 七支启发式策略 + random 160 seeds 做扫描；
2. 收紧 `common-tide`（水位 30→38、民生 44→48、心汐 55→60、心疲 62→50，并加 food/jobs/debt/prices/standing/账本见光），把 random common 从约 39% 压到 9–12%；
3. 修复「any/三条全满足」的判定 bug、补 `debt=86` 边界路径、加 `!tide_covenant`；
4. 以 63 个单元测试锁定：阈值、优先级、七路径、夜账 entries 5–10 条、news 1–3 条、`hydrateRun` 守恒。
5. 手动穿行一条「共潮」路线（`market+well` ×12）全程，UI 最终值：水 55 / 食 45 / 民生 99 / 心汐 97 / 心疲 34 / 界险 5 / 声望 94；灯价 69 / 有工率 72 / 灯债 47。这不是唯一解；security 策略 29.2% 也可到共潮。

---

## 4. 视听与交互设计

### 4.1 视觉系统

- **色彩**：深靛夜色 #0e1028 / #352b4d，余温橙 #f0a05e / #f0b273，盐白 #f7ebd8，深青 #1a4c50 / #3a6f6a，赭土 #c87a47 / #b26b42，灯绒粉 #efb1b7。主屏的橙不是单一滤镜：天空（深靛→紫→橘）、赭色台地、奶油盐地、青绿屋顶/经幡、暖黄窗灯与灯绒树、加一点粉/蓝人物披肩。
- **字体**：标题/大字宋体（Songti SC / Noto Serif SC stack），正文 PingFang SC，数字与英文 Iowan Old Style / Palatino，等宽 SF Mono。中文标题的宋体感 + 拉丁小字距是整体气质的锚点。
- **版式**：游戏主屏三栏（左：本旬/三事/引语；中：3D 全景；右：心潮/街坊/手记）+ 底部六处行旅与心灯条；所有面板为「暖色玻璃」：22px 毛玻璃、细 1px 暖边、内高光、深阴影。标题页与结局页留白更大、更多大字号宋体。内容弹层是一张张「灯下的纸」而不是纯白对话框。
- **图标**：24×24 单色线稿，1.6 描边，统一语义（井/日/灯/塔/心/信/滴/穗/碗/焰/印/钱/账/月/风/雨/驼队/潮/秤/耳等），数据层 `glyph` 与 UI 图标同名。
- **地图**：`views.js basinMapSVG()` 手绘风矢量地图，配色由 CSS 变量控制，暮色/晨光都能读；界岭、盐镜滩、盐镜海、北哨、滴井院、晒场、铃栈、回岸港、大盐海、砾洲、七号潜流、指北针、比例尺说明。
- **主题**：`[data-theme="dark"]` 暮色与 `[data-theme="light"]` 晨光两套完整 CSS 变量；标题页/结局页/图志用局部变量固定暗场（「电影式」）；主屏在晨光下仍保留 3D 场景但覆一层暖纸色晕影，面板变成奶油纸面。`data-theme` 在 `<head>` 内联脚本预置，无闪白。

### 4.2 3D 设计

**标题： `src/three/planet.js`**
- 一个自包含 stage：WebGL2、Three r187、自管 RAF、ResizeObserver、自适应质量（持续掉帧降采样两次）、DPR cap 1.75（小屏 1.35）、指针极轻视差、生命周期方法。
- 行星：3D fbm + ridged noise + 域扭曲 + 屏幕空间 bump；海平面阈值让水占约 29.6%；深青墨绿盐海；赭橙/赤陶/奶油盐地；3 涡旋 + 纬向薄云；大气壳 + 暖边辉光；双月（盐月浅杏、铃月青灰）+ 轨道弧 + 尘埃；冷靛星云背景。左侧压暗留给标题。
- 性能实测：1440×900 60fps、7 draw calls / 71,620 tris；DPR1.75 仍 60fps；移动端自动降采样；`WEBGL_lose_context` → 2D fallback 叠层；`?forceFallback=1` 可测；无 console 告警。
- 2D fallback：重画软边盐海 + 盐壳 + 奶油盐地 + 云絮 + 亮月（不是空黑屏）。
- **首屏（2026-12-19 修）**：`<head>` 先内联 `html,body{background:#0b0c18}` + `meta color-scheme=dark` 压住 CSS 到达前的白底；`#planet-poster` 铺一张由本作 `planet-bare-1440.png` 压出的 84KB WebP 首帧海报（与真实 stage 同一套 `computeLayout`：`cx/cy/rH` → 背景图 scale + position 精确对齐，1440×900 时 1:1，390×844 时 `backgroundSize 906×566`、`position -404.3,127.5`）；`planet.js` 往 canvas 加 `.xirang-planet--ready` 后，CSS 让 canvas `opacity 0 → 1` 用 0.9s 淡入，盖住海报。海报层在 `body:not([data-screen="title"])` 时隐藏；2D fallback 也在首帧后加 ready 并淡入。另有 `modulepreload` 缩短暗场时间、`resize()` 重建 buffer 后立即 `_renderNow()` 补帧。
- **互动（2026-12-19 新增）**：按住星球左右拖动 → 只改 `uSpin`（自转相位）；拖动一个星球半径约 2.3 rad（`SPIN_DRAG_GAIN`），松手按最后速度给惯性并指数衰减（`SPIN_INERTIA_DAMP`），再回到 `SPIN_RATE = 0.0105 rad/s` 的缓缓自转；轻点 450ms 内、位移 <6px → +0.85 rad/s 轻推；云层相位 = `spinAngle + cloudDrift`，随星球一起转、仍保留轻微相对漂移。**倾角不变**：`planetFrame()` 的 `rotZ(-0.32)` → `rotX(0.10)` 一字未动；没有 mesh.rotation、没有缩放/倾斜交互。悬停只在星球圆盘内显示 `grab`/`grabbing`；桌面右栏 + 移动端各有「按住星球 · 轻轻转一转」提示（`body.planet-interactive` 时才显示）。`prefers-reduced-motion` 下不自动转/无惯性，但拖动仍逐帧 `_renderNow()` 可手动转；WebGL fallback 不提供拖动，提示自动隐藏。

**城镇： `src/three/town/`**
- **合批**：所有静态建筑/台地/植被/道具/布料/灯球进入 `GeoBag`，最终只有 1 个顶点着色 matte mesh（PBR-ish Standard，flatShading）+ 1 个 emissive glow mesh；水面/天穹/人物/布幡/风车/烟/光晕另算。这使上百个小物在 headless / 移动端也轻。`GeoBag` 支持 box/cyl/cone/sphere/torus/ico/dodeca 及任意 geometry。
- **场景组成**：`world.js` 负责天穹 shader（深靛→紫→暖橘渐变 + 太阳光晕 + 星点/双月/云/尘/雨/雾/光照/九组风蚀台地/地形/盐镜滩/盐镜海/草灌）；`city.js` 负责六处建筑与全部道具/人物位置/锚点/灯串/经幡/炊烟/微风铃；`figures.js` 负责猫耳绒裔（约 2.25 单位高，风耳、尾巴、胸灯、随身物：水桶/钉耙/账本/长杖/铜铃）与驮砂兽；`index.js` 是舞台（相机 tween、拖拽/滚轮、视差/闲置慢转、六视图、anchor 投影、大气 setter、dispose）。
- **相机**：轨道式 spherical 状态，`goToView` 1.5s easeInOutCubic 过渡；用户拖拽改 theta/phi（clamp 0.36–1.44）、滚轮改 dist（5.2–43）；全景闲置 8s 后极慢自动环绕（`prefers-reduced-motion` 下关闭）；`intro()` 从更高更远落到全景，用于首次进入。
- **六视图**：为了避开 UI 与底部行动卡，每个地点的 target y 压到地标高度附近；well 看井台+阿澄，sunyard 从南侧高处俯看盐池与工盟，market 看摊棚街，north 看岩台/望风塔，heart 看整座心塔，home 从树侧看小院。用户可自行拖拽到其它角度。
- **天时**：`ATMOSPHERES` 九套（dusk/golden/wind/hot/doublemoon/storm/rain/night/dawn），按 turn 映射；每套控制天空三段色、雾色/密度、日光色温/强度、半球光/环境光、星、月、云、尘、雨、风、曝光、灯强度；变化用指数插值，切换旬时用约 1.5–4s 自然过渡。结局按 `ENDING_ATMOSPHERE` 换天。
- **地标 Pin**：世界空间 marker 每帧投影到 CSS px；只显示落在安全区内的地标；全景显示六处，走近后只留该处 NPC pin（点击开人物志）。移动端同样可用；越界自动隐藏。`renderPins` 的 `data-show` 控制可见；modal 打开时整体隐藏。
- **降级**：WebGL 初始化失败时 `createTownStage` 返回 noop 且加 `.town-fallback` class；UI 仍可用（没有 3D 背景，但功能性不受阻）。未支持 WebGL2 的极少环境也能玩。
- **不做的**：没有后处理 composer（用 sprite additive glow 做光晕、用 shader 做水面/天穹）；没有阴影级联；没有外部模型/贴图；人物不做骨骼动画（组级 bob + 尾摆 + 胸灯呼吸），换取完全程序化与可维护。

### 4.3 交互细节

- **点击代理**：全站一个 `click` listener + `data-action` 分支；`main.js` 是唯一状态机。键盘 Esc 关可关闭弹层/移动面板/行动卡；Tab 圈定在 modal 内；焦点自动落到 `[data-autofocus]` 或关闭按钮；关闭后归还焦点。
- **心灯规则被操作层面落实**：心灯 2/2 小灯 + dock 状态文案；用掉后变 0/2、按钮文案「心灯已尽，可以入夜」并从 disabled 变成 primary；同一处一旬只能去一次（已用按钮有勾、置灰、点开只给「本旬已点过」）；未用尽心灯不能入夜（按钮 disabled + 引擎抛错 + toast）。
- **回信**：`home` 选中后先弹「写给谁？」5 人选择卡（含人物一句导语、羁绊、档位）；选定后才用掉心灯、展示信全文 + 回音；不强塞给玩家「选错」的惩罚（但不同人羁绊 +12、结局限定 epilogue 会不同）。
- **镜头与界面不阻塞**：行动卡出现时相机已经在飞；关闭后相机停在该地点；「全景」按钮就在场景条左侧。选一处不会弹全屏窗，仍能看见风景。
- **错误处理**：`showToast` 做所有失败反馈；引擎错误不会让页面崩；`window.__xirang` 暴露只读状态和少量验收方法（无写 state 的后门）。
- **显示细节**：数值口径与阈值全部来自 `engine.getDerived()`（tone: good/ok/warn/bad），不做前端二次判断；状态条总宽 = value%；夜账 entries 不用来反推全部差（by design，balance-notes 有说明）；journal changes 是实际值。
- **移动端**：≤1160px 隐藏左右栏与桌面 dock，出现底部 5 键（心潮 / 街坊 / 手记 / 行旅 / 心灯→入夜），点开上滑面板；行动卡固定于底部导航之上；序章/旬事/余波/回音/夜账/图志/结局全屏重排；行旅列表替代地标点击（地标仍可点但不强依赖）。已测 390×844 无横向溢出、操作全程可达。
- **动效**：少量入场（标题 copy 1.1s、卡片 0.36s、toast 0.3s、相机 tween、Pin 过渡）；`prefers-reduced-motion` 全部压到 0.001ms 并关掉相机 intro/drift/标题入场。
- **首页星球**：`pointerdown` 命中星球圆盘（含 12px 抓取余量）才开始拖动；`setPointerCapture` 保证拖出圆盘也跟手；只读横向位移 `dx` 驱动自转，**纵向拖动不改变倾角**。`planet-interactive` 下 canvas 才 `touch-action:none`，移动端拖动不会带动页面滚动；hover 用窗口 `pointermove` 更新 cursor class，`blur`/`visibility`/切屏时清理。

---

## 5. 验收记录

### 5.1 自动检查

```text
$ npm test
ℹ tests 63  ℹ suites 11  ℹ pass 63  ℹ fail 0  ℹ duration_ms 693.46

$ node scripts/check-content.mjs
16 项内容检查全部通过（12 事件 / 36 选项 / 6 行动 / 8 章图志 / 45 blocks / 5 人物志 / 7 结局 / 弹层可交互、图志原地切章、首页星球倾角与首屏淡入守卫）

$ node scripts/playtest.mjs
ENDING_PATHS 7/7 ok（真实 12 旬序列）
allSevenReachable: true
random 160 seeds: warm 77 / together 57 / common 19 / salt-war 5 / hard-shore 2
（24 seeds/theme 的分布见 README 与 docs/balance-notes.md）

$ node tests/manual/planet-check.mjs
ALL CHECKS PASSED（water 29.6% / land 70.4%）

$ node tests/manual/planet-shoot.mjs
ALL PASS，console 0 errors / 0 warnings；1440×900 60fps；7 draw calls；DPR1.75 60fps；mobile 1.35 cap；contextlost → fallback

$ # tests/manual/audio.html?selftest=1（Chrome headless + autoplay flag）
38/38 checks，48.8s，errors 0
```

### 5.2 浏览器全流程验收（Headless Chrome 159 · CDP）

通过本机 `.tmp/qa-lib.mjs`（临时 CDP 工具，未入库）驱动真实 DOM 点击；关键结论：

| 场景 | 结果 |
| --- | --- |
| 1440×900 冷启动 → 标题加载 | 0 console errors；title 4.2s 内稳定；本地 0 外链请求；`scrollWidth=1440`；星球提示可见、无 console 警告 |
| 首页星球互动（2026-12-19 新增） | 真实鼠标拖动 120px → spin 4.939→3.967（含惯性 −0.99 rad）；松手 6s 后惯性 0、自转 Δ0.0105/s；左拖 90px → +0.796；轻点 inertia 0.673 → 0.6s 内转 0.26 rad；drag 圆盘外只走 0.0056 自动漂移；悬停 grab、移出复原；拖动后「进入盐垭」仍可点；0 errors |
| 开始新季 → 序章 → 旬事 1 → 余波 → 主屏 | 0 errors；modal phase 状态与预期一致；关闭序章后自动进 event；`close-outcome` 后进 action |
| 共潮路径完整 12 旬（`market+well ×12` + 选项路径） | 全程 0 console errors / page errors；12 次夜账逐次推进；第 12 旬后 `phase=ended, endingId=common-tide`；页面渲染 `共潮`；最终 48 条 journal；结局页 5 epilogues / 3 verdicts |
| 地点运镜（6 处） | 0 errors；NPC pin 投影在安全区；相机进入后截图确认（well/sunyard/market/north/heart/home） |
| 行动 / 回音 / 回信 | 采到线索；回音正文与 delta 显示；`home` → 选人 → 信全文 + 回音 + 羁绊 +12；用尽 2 盏后 settle 解锁 |
| 存档 / 刷新恢复 | 旬首（event）、行旅中（action）与结局（ended）均可恢复；`hydrateRun` 正确拒绝损坏；标题显示「继续上回 · 第 N 旬 · 旬名（旬首/行旅中）」「回望上一季 · 共潮」 |
| 夜账 | 8 条 entries、2 条 news；theme 切到第 7 旬时镜头/天空切双月，第 8 旬切沙尘暴、第 9 旬切盐雨、第 11 夜、第 12 晨光（实际截图验证双月/沙暴） |
| 图志 8 章 / 地图 | 全部 load 无报错；章节切换、Esc 关闭正常；移动端单列不溢出 |
| 人物志 / 街坊 / 手记 | 5 人 dossier 与 bond 条正常；toast 不再压弹层；手记全卷可读 |
| 结局再走一季 | 点「再走一季」→ 确认 → 新 state(turn1/event)→序章；旧结局不残留；之后返回标题显示新进度 |
| 手记下载 | 下载触发 `盐垭季志_…md`；Markdown 含结局、三评、终值、5 人 epilogue、逐旬手记、线索；共潮季 `getJournalMarkdown()` 约 11.7KB |
| 主题切换 | 暮色↔晨光；刷新后保持；两套 theme 下主屏/图志/人物志/弹层可读（截图为证） |
| 声音按钮 | 真实 CDP 鼠标点击（非 JS click）→ `soundOn:true`、AudioContext running；再次点击静音；标题页 sound 按钮、游戏内 sound 按钮、结局页 sound 按钮同一状态 |
| 移动端 390×844 | 标题/序章/旬事/余波/全景/行旅/行动/回音/心潮/图志/菜单/结局 全流程 0 errors；`scrollWidth=390=clientWidth`；无裁剪（修复了 scene bar 换行、codex 网格溢出与 pins 边缘裁切） |
| 键盘 | Esc 关闭 codex/menu/journal/recipient/dossier 等；Tab 在 modal 内循环；交互控件均为 button/a |

**控制台**：所有最终 QA 流程 `errors: 0`。仅有 Three.js 关于 `PCFSoftShadowMap` 的旧警告，已改用 `PCFShadowMap`（最终运行 0 警告除已知的 headless 字体/Chrome 网络无关日志）。

### 5.3 截图索引（`screenshots/`，31 张，约 19MB）

| 文件 | 说明 | 尺寸 |
| --- | --- | --- |
| `01-title.png` | 标题页（最新星球版本；含「30% 水域」档案） | 1440×900 |
| `02-prologue.png` | 序章 · 抵达盐垭 | 1440×900 |
| `03-event-well-rope.png` | 第 1 旬旬事 · 井绳短了一指 | 1440×900 |
| `04-outcome.png` | 选项余波 · 听见了夜里那半桶水 | 1440×900 |
| `05-yanya-overview.png` | 主屏全景（第 1 旬，修复后含双月/心灯 Dock） | 1440×900 |
| `06-heart-tower.png` | 心塔 · 开共感席行动卡 | 1440×900 |
| `07-bell-market.png` | 铃栈 · 赴市调灯行动卡 | 1440×900 |
| `08-northwatch.png` | 北哨 · 北台听风行动卡 | 1440×900 |
| `09-well-tray.png` | 滴井院 · 坐井听泉（修后相机 + 阿澄 NPC pin） | 1440×900 |
| `10-receipt-well.png` | 回音：坐井听泉 + 线索 + 数值 | 1440×900 |
| `11-letter-a-cheng.png` | 给阿澄的信 + 回音 | 1440×900 |
| `12-letter-recipient.png` | 写给谁（5 人选择 + 羁绊） | 1440×900 |
| `13-folk.png` | 右栏 · 街坊 | 1440×900 |
| `14-dossier-a-cheng.png` | 人物志 · 阿澄 | 1440×900 |
| `15-notes.png` | 右栏 · 手记 | 1440×900 |
| `16-codex-planet.png` | 图志 · 星与壤（含地图） | 1440×900 |
| `17-codex-places.png` | 图志 · 盐垭六处 | 1440×900 |
| `18-night-ledger.png` | 夜账 | 1440×900 |
| `19-doublemoon.png` | 第 7 旬 · 双月同辉（真实旬序状态） | 1440×900 |
| `20-sandstorm.png` | 第 8 旬 · 盐尘暴 | 1440×900 |
| `21-ending-common-tide-top.png` | 共潮 · 结局页顶部 | 1440×900 |
| `22-ending-common-tide-mid.png` | 共潮 · 正文后半 + 三评 + 终值 + 人物后来 | 1440×900 |
| `23-ending-common-tide-bottom.png` | 共潮 · 五人后来 + 重玩/下载/回望 | 1440×900 |
| `24-light-overview.png` | 晨光主题 · 主屏 | 1440×900 |
| `25-light-codex.png` | 晨光主题 · 图志 | 1440×900 |
| `26-mobile-title.png` | 移动端 · 标题 | 390×844 |
| `27-mobile-overview.png` | 移动端 · 全景与底部导航 | 390×844 |
| `28-mobile-event.png` | 移动端 · 旬事 | 390×844 |
| `29-mobile-well-tray.png` | 移动端 · 滴井院行动卡 | 390×844 |
| `30-mobile-ending.png` | 移动端 · 共潮结局 | 390×844 |
| `31-menu.png` | 季中菜单 | 1440×900 |

> 手动验收页与额外证据（planet/audio 截图、脚本）在 `tests/manual/`；PNG 通过 `.gitignore` 不入库，报告/脚本入库。audio 自检与 planet 报告记录在各自文件中。真实鼠标回归：`node tests/manual/interaction-smoke.mjs`（先 `./run.sh`）。

### 5.4 用户反馈回归：弹出框不能交互（2026-12-19 已修）

- **现象**：用户反馈「弹出框不能交互」——弹层里的按钮看似可点，但真实鼠标点下去没有反应。
- **根因**：`#modal-root` 为 `pointer-events: none`（避免无弹层时挡 3D 拖拽）；`.modal-backdrop` 未在弹层打开时恢复 `pointer-events: auto`，所以真实指针事件穿透到下层。旧 QA 用 JS `element.click()` 直接触发 DOM 事件，绕过了 hit-testing，因此没有暴露该问题。
- **修复**：`body.modal-open #modal-root { pointer-events: auto; }` + `.modal-backdrop { pointer-events: auto; }`（仅加两处，不改结构与逻辑）。
- **回归**：
  - `tests/manual/interaction-smoke.mjs`：Chrome Headless + CDP **真实鼠标事件**（带 `elementFromPoint` 遮挡断言）完整走标题→序章→旬事选项→余波→行旅→行动→回执→人物志→图志换章→玩法→声音→主题→全景→地标 Pin；PASS、0 errors。
  - 390×844 真实触摸（CDP touchStart/touchEnd）另测：序章→旬事→余波→行旅→行动→回执全部可点、0 errors。
  - 结局页真实鼠标另测：手记弹层/图志/再走一季确认/回标题全部可点、0 errors（回信选人→写信→回执也走真实鼠标通过）。
  - `scripts/check-content.mjs` 加静态守卫：modal 打开时必须存在 `pointer-events:auto` 规则，`npm run check` 会拦截回归。
- **教训**：真实输入的 hit-testing 必须单独验；`element.click()` 只能验逻辑，不能验「能不能点到」。后续 UI 改动请运行 `interaction-smoke.mjs` + 至少一条移动端触摸路径。

### 5.5 用户反馈回归：图志切章时弹层「闪一下」（2026-12-19 已修）

- **现象**：在图志里点击左侧任何章节，整个图志弹层（含背景与卡片）闪一下；内容虽然切过去了，但每次点击像重新打开一次。
- **根因**：`codex-nav` 点击分支直接调用 `renderModal()`，重建整个 `#modal-root`。`.codex-backdrop` 的 `backdropIn`（0.28s）与 `.codex-shell` 的 `cardIn`（0.36s）入场动画因而每次重播；同时 backdrop blur、焦点、滚动位置一起被重置。`interaction-smoke` 的真实鼠标测试只断言了「标题变了」，没有断言「弹层没有重建 / 动画没有重播」，所以漏掉了。
- **修复**（`src/ui/views.js` + `src/main.js`，不改变结构）：
  - `views.js` 把图志拆成 `renderCodexNav(sectionId)`、`renderCodexArticle(sectionId)`、`renderCodexModal(sectionId)`；
  - `codex-nav` 分支改为**原地切章**：只在现有 `.codex-nav` 按钮上切换 `active` / `aria-current` / 小箭头，用 `oldMain.outerHTML = V.renderCodexArticle(nextSection)` 只替换正文 `<article id="codex-main">`；`.codex-shell` 与 `.codex-backdrop` 保持同一个 DOM 节点，因此不重播入场动画、不重绘遮罩；
  - 重复点击当前章节直接忽略；正文底部的「上一章 / 下一章」pager 也走同一原地路径，并把焦点交回当前章节按钮（键盘/读屏不丢位）；全量 `renderModal()` 只作为找不到 shell 时的回退。
- **验证**（真实鼠标 + `requestAnimationFrame` 采样）：
  - 打开图志 → 点「盐垭六处」→ 点「边界」→ 再点当前「边界」→ 点底部「下一章」：`.codex-shell` / `.codex-backdrop` 引用始终不变；`animationstart` 监听计数 = **0**；shell 的 `opacity` 连续 45 帧恒为 **1**；标题 / active / aria-current / 焦点 / `scrollTop=0` 全部正确；0 console errors。
  - `tests/manual/interaction-smoke.mjs` 已加入 `sameShell` / `sameBackdrop` / `anims.length===0` / active / focus 断言；`scripts/check-content.mjs` 加入「图志切章原地更新」静态守卫；`npm run check` 16 项全过。
- **教训**：验证「切页」不能只看内容最终是否出现，要断言容器是否被重建、动画是否重播；真实动画/闪烁类回归用 `animationstart` + RAF 采样最可靠。

### 5.6 首页星球改为互动式（2026-12-19 新增）

- **需求**：首页那颗缓缓转动的星球改成互动式，**保持自转倾角不变**。
- **实现**（`src/three/planet.js` + `index.html` + `src/styles.css` + `src/main.js`）：
  - 把 `uSpin = spinBase + t * SPIN_RATE` 改为显式 `spinAngle` 状态：未交互时完全等价（初始 `spinBase`，`SPIN_RATE=0.0105`），拖动时由横向位移驱动（`dx / planetRadiusPx * SPIN_DRAG_GAIN`，向右拖 → 表面向右跟手、spin 减小），松手按最后速度给惯性 `spinInertia`，`exp(-dt * 1.75)` 衰减回原有自转；云层 `uCloudSpin = spinAngle + cloudDrift`。
  - 轻点（<450ms 且位移 <6px）→ `+0.85 rad/s` 小推力；只有指针命中星球圆盘（+12px 余量）才起拖，`setPointerCapture` 防丢；纵向位移不产生任何倾斜；悬停 `grab`、拖动 `grabbing`；仅 `body.planet-interactive` 时 `touch-action:none`，移动端不滚页。
  - **倾角零改动**：`GLSL_PLANET_FRAME` 的 `q = rotZ(q, -0.32); q = rotX(q, 0.10);` 保持原样；没有 mesh.rotation、没有相机倾角或缩放交互。`scripts/check-content.mjs` 与 `tests/manual/planet-check.mjs` 都加了静态守卫。
  - 提示：桌面行星档案里加「按住星球 · 轻轻转一转」，移动端在存档提示下加同款小字；只在 WebGL 成功且非 fallback 时显示（`body.planet-interactive`）；触摸/鼠标都能用；有 `role="img"` 与新 `aria-label` 说明可拖动。
  - 降低动效：不自动转、无惯性，但拖动可直接改变相位并渲染（`_renderNow`）；松手停在新角度，尊重系统偏好。WebGL fallback 不提供互动、提示隐藏。
- **验证**：
  - 1440×900（真实鼠标 + CDP）：中心 `[965,468]`、半径 `342px`；初始 spin 4.9385；自动旋转 Δ **0.0105 rad/s**；右拖 120px 后 3.9666（Δ−0.990，含惯性），inertia −1.41；松手 6s 后 inertia=0、恢复 Δ **0.0105 rad/s**；左拖 90px Δ +0.796；轻点 inertia 0.673 → 0.6s 内 +0.26 rad；在圆盘外拖（120,820→260,820）只增加 0.0056（自动漂移量）；悬停 cursor `grab`，移出 class 复原；拖动后「进入盐垭」仍可点；0 console errors / 0 warnings。
  - 390×844 真实触摸：中心 `[203,422]`、半径 `215px`；触摸拖 70px → Δ−0.90，inertia −0.893；`window.scrollY=0`；提示在标题内、无横向溢出（scrollWidth=390）；拖动后触摸「进入盐垭」→ 序章正常；0 errors。截图：`.tmp/planet-mobile-before/after`（验收用，未入库）。
  - `node tests/manual/planet-shoot.mjs`（full：desktop / dpr175 / bare / mobile / mobile@2x / fallback / reduced / lifecycle / contextlost）：全部通过，60fps、7 draw calls、0 errors/warnings；`planet-check` ALL PASS（水 29.6%、可见 26.6%、互动 token、倾角守卫）。
  - `tests/manual/interaction-smoke.mjs` 已内置星球拖动/惯性/轻点断言；`npm run check` 16 项全过；`npm test` 63 pass。
- **已知取舍**：不做滚轮缩放/多点手势/点击地标；拖出后松手会让初始大陆相位改变（可再拖回或等自转）；这是「可玩的小互动」，不抢标题页主 CTA。

### 5.7 用户反馈回归：刷新首页星球「闪两下」（2026-12-19 已修）

- **现象**：用户反馈刚进首页或刷新首页后，星球大概闪动两次。
- **定位**：用 Chrome Headless + CDP `Page.startScreencast` 逐帧录制首屏 / 刷新（960×600 JPEG，逐帧算行星区域平均亮度 + 帧间差），复现到两段硬切：
  1. **加载**：`white(255) → 暗底(15–30) → 星球弹出(86)`，中间暗底约 90–150ms；首次加载还会先被 about:blank 白帧闪一下。
  2. **刷新**：旧星球(86) → 新文档暗底(32) → 0.1s 后星球突然出现(86)；若在真实设备上发生自适应降质，每次 `resize()` 重建 drawing buffer 后要等下一帧才重绘，可能出现空画布帧（最多两次降质 → 「大概两次闪动」）。
  3. 也检查并排除：`frameMs` 30s 均值未触发降质（60fps、down=0）；`resize()` / DPR 变化后重画无空白；`ResizeObserver` 初始回调无二次改尺寸；`spinAngle` 首帧无跳变；hover / pointer 监听不触发重绘。
- **修复**：
  - **预渲染海报**：把本作 `planet-bare-1440.png`（干净的首帧渲染）压成 `assets/planet-poster.webp`（84KB）；`#planet-poster` 放在 canvas 下层，内联脚本按 `computeLayout` 同一公式（`t → cx,cy,rH`）设置 `backgroundSize/Position` 精确对齐；`planet.js` 首帧 ready 加 `.xirang-planet--ready`，canvas CSS `opacity:0` → `1`、`transition: opacity .9s` 淡入盖住海报；`modulepreload` main.js / planet.js、`preload` 海报图，缩短暗场。海报只在 `[data-screen="title"]` 显示，进游戏后 `visibility:hidden`。
  - **无白闪**：`<head>` 内联 `html, body { background: #0b0c18 }` + `<meta name="color-scheme" content="dark">`，CSS 到达前不再白屏；`body[data-screen="title"]` 保留暖色暗场 + 径向柔光（海报未加载时的兜底）。
  - **不留空 buffer**：`resize()` 末尾无论是否 running 都 `_renderNow()`（原先只在 reduced / 非 running 时渲染；降质 / 缩放重建 buffer 后要等下一 RAF，可能露黑）；2D fallback 也在首帧后加 ready 并淡入；`xirang-planet-fallback` 叠层同样有 0.9s opacity 过渡。
  - **不改变画面本身**：构图 `computeLayout`、倾角常量、水陆比、尺寸、相机、自转相位均未动；海报是同一渲染的真实首帧，淡入后完全被 canvas 盖住。
- **验证**（CDP screencast，1440×900）：
  - **刷新**：199 帧内行星区域亮度恒定 86–87，**0 次 >8 的亮度跳变**；旧星球 → 海报 → 真实星球连续（之前 86→32→86，两次跳变）。
  - **初始加载**：白帧（浏览器 about:blank，不可控）后直接海报（86）；0 次后续跳变；无暗底。
  - **海报对齐**：1440×900 `backgroundSize 1440×900 / pos ~0,0`；390×844 `906.19×566.37 / -404.35,127.49`，与 `computeLayout` 的 (202.8, 422, r215.2) 一致。
  - **2D fallback**（注入 webgl getContext → null）：canvas 有 `ready + fallback`、opacity 1；`body.planet-fallback`、`planet-interactive` 不出现、提示隐藏、aria-label 回退；0 errors。
  - 其他：`planet-shoot` 全套、`planet-check`、`interaction-smoke`、`npm test`（63）、`npm run check`（16）全过；`node --check` 通过。
- **守卫**：`scripts/check-content.mjs` 第 16 项检查「首屏淡入契约」：canvas 默认 opacity 0 / ready 后 1、`planet-poster` 引用 `assets/planet-poster.webp`、`resize()` 后立即 `_renderNow()`、fallback 加 ready；任一项删掉会被 `npm run check` 拦下。

### 5.8 审过的视觉与文案问题（已修）

- 标题页星球初版偏青绿/像地球 → 回到 29.6% 水、压暗盐海、去熔岩边、软云、深空；当前一眼橙色。
- 主屏初版过橙单色、无天空 → 降相机俯角、加天空渐变、冷补光、双月、青绿屋顶/经幡；后把双月降低到可见天区，并在第 7 旬验证双月同辉。
- 地点镜头初版太近、被行动卡挡住主体 → 改成 16–21 距离、target 落到地标高度；sunyard 改南侧俯视，home 从树侧看小院，并验证 6 视角。
- 手记/街坊/人物志/回音/图志等弹层 → 统一边缘、字号、语义；toast 改 z-index/top 不压弹层/行动卡。
- 移动端：scene bar 换行 → nowrap + 归位只显示地点；codex 横向溢出 → 单列 minmax(0,1fr)+overflow-x；pins 边缘裁切 → 安全区隐藏；标题文本加暗幕。
- 内容一致性：世界志阈值与 `ending.js` 同步（共潮/相拥/硬岸/赭潮/静默）；水覆盖 38% → 约 30% 在全部玩家可见处 + canon 同步；`?theme` 初始化不闪。

---

## 6. 工程实践与协作

- **并行分工**（同一文件系统、明确写权限/写域，开发契约见 [`build-contract.md`](build-contract.md)）：
  - 叙事/系统正典（canon brief + world.js/actions.js）：主创
  - 世界圣经 + 图志 + 人物志：worldsmith
  - 十二旬事件 + 七结局 + 书信：story
  - 模拟引擎 + 结局判定 + 平衡 + 63 测试 + playtest：sim / sim-finisher
  - 3D 星球：planet；WebAudio 声景：audio
  - 城市场景 / UI / 状态机 / 整合 / 截图 / 文档 / QA：主创（lead）
- **接口先行**：`docs/build-contract.md` 定义 state 形状、引擎函数、数据 schema、模块 API、资源路径、回报格式；各模块按契约落盘；接口变更要求同步。
- **不越权写**：每位协作者只写约定文件；减少冲突（实际只出现过旧 sim 中断/收尾的短暂覆盖，由 mtime 与当前基线确认；最终 `tests` 与引擎一致）。
- **测试与内容检查双保险**：`validateGameData` + 63 tests + `scripts/check-content.mjs`；任何文案/数值改动后跑 `npm test` 与 `npm run check`。
- **没有构建工具**：原生 ESM；浏览器加载 `src/main.js`；Three.js 只 vendored；没有 bundler、没有 npm deps、没有 CDN。这降低长期维护成本，也受限于我们只面向现代浏览器（ES2022+）。
- **失败可恢复**：存档校验、WebGL 失败降级、音频无 AudioContext 降级、未知/损坏 case 均不会抛到页面；`__xirang` 只读调试面用于验收。
- **临时/生成物**：`.tmp/` 忽略；`tests/manual/*.png` 忽略；`screenshots/` 为精选验收图；`vendor` 许可证保留。

---

## 7. 已知局限与下一步（按价值排序）

1. **人耳听感**：声景未由人戴耳机调过；建议 30–50% 音量下听一轮，重点调风铃与低频心跳；`MOOD_SPECS` / `MASTER_LEVEL` 可改。
2. **真机与跨浏览器**：只测 Chrome 159 headless + macOS。Safari 的 WebAudio/WebGL2 行为、移动端触控/性能待真机验；必要可加 `ctx` 创建失败的静态 fallback 文案。
3. **hard-shore 与水位悬崖**：`hard-shore` 太窄（随机 ~1%），`water 31–37` 会从相拥过冬直落余温。若追求更平滑的分布，可考虑 `trustBelow 56→60`（需重测 overlapping）与 `togetherWinter.waterBelow 30→35`，但会稀释「硬岸」的叙事独特性，暂未改。
4. **共潮路径的「刷两项」**：`market+well` 重复可到极值（民生 99、心汐 97）。如果将来要更强调「资源组合」，可加行动收益递减/重复厌倦（在 actions 上加 per-visit diminishing）；当前为了可读的「善意+会算账」路径，保留稳定收益。
5. **3D 细节**：盐场盐池在俯视时纹理还偏「白瓷砖」感；人物是低多边形「棋子」不是精细角色；没有真实昼夜循环（由旬驱动）；可加更多小动物/声音定位/开窗夜景。若继续做，优先「地点小场景 + 微交互（井边听水波、市集听对话、心塔听呼吸）」。
6. **内容规模**：12 旬一季约 20 分钟；第二季/更多事件/更多 NPC 可沿 `events.js` schema 扩，但需要扩 `TURN_META` 与结局阈值/测试；当前把「一季完整」做满。
7. **可访问性**：已做基本语义/键盘/焦点/Esc/reduced motion/对比度抽查；尚未做完整屏幕阅读器穿行或 axe 全量审计；3D 画布本身不可键盘操作，所有地点均有等效按钮入口。
8. **存档与迁移**：只在本机 `localStorage`；`version`/`hydrateRun` 会拒绝旧格式；没有导出/导入进度 JSON（季志 Markdown 可导出）。将来可加「导入存档」按钮。
9. **i18n**：全中文，没有多语言；标题「晞壤」等专名无英文音译表（`en` 只在结局页/标题英文副标）。
10. **构建工程**：没有 TypeScript / lint / CI（lab 实验区）；有 `node --check` + node:test + 内容检查 + 手动 QA。若升级为主项目，建议加 TS JSDoc / eslint / playwright E2E + CI。

---

## 8. 给后来者的一句话

> 如果要改一件东西，先问：它让「井 / 灯 / 界」里哪一条的因果更清楚了？如果只是更好看、更爽、更热闹，也许可以不做。  
> 这个世界的稀缺不是水，也不是钱，而是**愿意先听、再答的人**。别把这件事做成数值游戏。

*记录时间：2026-12-19 · 版本 1.0.0 · 本机 macOS / Node 24.22.1 / Chrome 159 headless*
