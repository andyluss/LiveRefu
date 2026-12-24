# 设计与工程笔记 · 栖澜为什么长这样

> v1.10.0 · 2026-12-24  
> 面向维护者：读完这一篇，你应当知道每块东西为什么存在、该往哪里改、哪些坑已经踩过。数值另见 `docs/balance-notes.md`，QA 证据见 `docs/qa-report.md`。

---

## 1. 设计命题

**「如果一颗星球是一座图书馆，它会是什么样？」**

- 不是魔法学院，也不是赛博图书馆：是一个**太阳朋克 × Frutiger Aero** 的、会呼吸的活体图书馆星球。树在长，潮在涨，书页由叶脉与潮水长出来，再被页鲼带走。
- 玩家不是「管理员」，而是新到任的**听卷人阿澄**：一季十二潮，照看七扇潮窗、三股潮眼、三位学徒，守住人机边界，把一本现实的账算平。十二潮满，上望潮台主持**望潮夜**，一季「馆运」落定。
- 核心体验 = **沉浸式挂机 + 开放式游玩**：
  - 挂机：留馆时潮钟照常走，可以只看岛、听声景、等灯亮；离线有《归馆笺》潮息。
  - 开放：可随时在 3D 浮岛上走、拖镜头、点图钉，进入七窗做选择；不强迫线性任务。
  - 社会与财务：钱不够是长期底色；共阅方案、用度、机器人政策、借款与共筹都是真实取舍，不是装饰。
- 时代命题：**「答案像自来水一样」之后，人还要不要读书、还要不要自己发问？** 瞬答（「不必读万卷，只需问一句」）不是反派公司，而是一面镜子：它的合作信、检索窗、共驾机器人，每一样都带着好处与代价。

四个不可动摇的体验支柱：

1. **潮钟可读**：一潮 90 秒，四段（晨/午/暮/夜）与两种潮汐清晰可感；暂停、留馆、事件停表都要让玩家知道「现在我在哪、时间在做什么」。
2. **七窗各有性格**：潮心馆定卷流、育才院带学徒、织卷坊入藏、账房看钱、缄默库管机器、浮根圃拾游页与口述、望潮台收束一季。每窗打开是「一张看得懂的桌子」，不是一堆数字。
3. **选择会留下痕迹**：每个选择有 delta 小标签 + 后果文本 + 馆笺 + 事件历史；`flags` 改变后续事件分支与结局；`ENDING_FATES` 让学徒的去向能回看。
4. **岛是主角**：第一眼标题与进入游戏后的第一帧必须说清「青蓝水域、绿色植物、浮根、浮空万卷岛、听风裔、活页/光点/页鲼」。所有 UI 退到它后面。

---

## 2. 视觉与内容

- **标题页**：自研 Three.js 独立场景（`titleScene.js`，~166KB）——青蓝星球、云带、字环、砚月、浮岛、潮心树、听风塔、拱廊书墙、飞瀑、书舟、页鲼与气泡；左侧暖白/晨光留白给排版，支持**按住星球左右拖动自转**（参考 xirang 的轨道星球：地表与云层一起转，松手带惯性、轻点轻推；云层只额外叠 0.0006 UV/s 的极慢相对漂移）与拖空白处轻拖环视；支持天光/夜晚 mood；`prefers-reduced-motion` 静态单帧；WebGL2 不可用走 CSS 场景 fallback。
- **游戏世界**（`worldArt.js` + `worldStage.js`）：程序化浮岛（无外部 3D 模型/贴图）：岛体、浮根、潮心树、书页、页鲼、七窗建筑、广场、地形、植被、气泡、光束、机器、游页光圈；约 220k 三角形、~2000 draw calls（含阴影 pass），`devicePixelRatio ≤ 1.5`。
- **镜头**：第三人称斜俯视（FOV 53，dist 19，elev 0.45），目标点略高于并前于阿澄，默认能同时看到海平线、整座岛与树冠。**自动寻路到各窗时会按目的地环绕到外海一侧取景**（`viewYawFor(loc) = atan2(loc.x, loc.z+1)`）：望潮台从北面望回来、账房/缄默库从东北/西北望进去，避免镜头钻进潮心树冠里。WASD、拖拽、滚轮缩放（8.5–27.5）与点地 A* 寻路共用同一相机；`resetToSpawn`/`teleportPoint` 供开新季与 QA 使用。
- **角色**：程序化听风裔——猫耳（内耳粉、耳尖毛）、尾巴（跟随摆动）、发型、服装配色、行走/待机/眨眼；阿澄青色系，NPC 各有调色板。3D 标签（世界文字）与 DOM 图钉并存：3D 招牌给近景细节，DOM 图钉负责可点与可读。
- **HUD**：品牌 + 潮钟 + 资源/操作三区；左「馆势」三条心弦 + 本潮在长 + 提醒 + 手边事；底部七窗底栏 + 互动提示 + 留馆按钮；图钉层只在有 3D 时显示、面板/弹层/留馆时隐藏。
- **文案**：约 1.7 万字图志 + 1.3 万字事件 + 卷集、结局、人物志、口述；口吻偏散文，只写必要的数值后果，把「算账」留给账房与总览。
- **声音**：`soundscape.js` 程序化环境声（风、潮、远处铃与鸟）、轻点击与馆笺提示音；**不自动播放**，必须用户手势（标题「声景」或 HUD 声景按钮）开启；偏好存 `qilan-page-tide-sound`；按 `title/roam/idle/night/ending` mood 切换；页面隐藏时自动安静。headless QA 验证了开/关状态。

---

## 3. 交互与信息架构

```
标题页 #title-screen
 ├─ 万卷图志(codex) / 馆运簿(endings) / 入馆须知(howto) / 声景(toggle)
 ├─ 接住听卷铜环 → 新局 / 续守上一潮 → 读档 → 归馆笺或到馆帖 → 游戏
 └─ 已有存档：另开新季 → confirm-new

游戏 #game-screen
 ├─ 3D 画布 + world-vignette
 ├─ 图钉层 / HUD / 馆势 / 互动提示 / 七窗底栏 / 留馆按钮
 ├─ 右滑侧栏 .panel-root（潮心馆/育才院/织卷坊/账房/缄默库/浮根圃/望潮台）
 │    └─ 面板内动作 → panelMutate → 引擎返回新 state → save → 重绘面板 + HUD
 ├─ 弹层 #modal-root：intro / return / event / event-result / codex / overview / desk / menu / confirm-new / confirm-finale / endings / howto
 └─ 留馆 #idle-hud：潮钟照常走，中心玻璃卡、资源、提示与馆笺入口；Esc/按钮回案前
```

- **真实点击 & 键盘**：主操作全部是 `<button data-action>`；统一委托 `onDocumentClick`。`Esc` 只关最上层（先关 modal → 关面板 → 退留馆 → 开菜单）；焦点陷阱、`data-autofocus`、关闭后焦点归还（含从标题开图志再 Esc）。
- **潮钟**：`simTick` 每 180ms 用 `performance.now` 推 `phaseT`；`canAdvance()` 要求 `screen==='game' && !ended && !paused && !modal && !activeEvent && (idle || !panelLoc)`。开侧栏、弹层、菜单都暂停；事件出现自动停；关掉后从原处续走。
- **留馆**：`body.idle-mode`；隐藏 HUD/图钉/底栏/侧栏，舞台切到环岛镜头；有信时出现「案头有 N 封笺」，点击退出留馆再开信，不打断挂机。
- **离线**：`visibilitychange` / `pagehide` 记 `lastSeen`；隐藏超过 45 秒，回来走 `catchUpOffline` 弹《归馆笺》；若有 modal/panel 打开时不攒潮息，只更新 lastSeen。留馆界面开着时属于在线，不走潮息。
- **移动端**：≤760px 时改为三行 HUD（品牌+操作 / 潮钟 / 四资源含文字标签）、七窗底栏横排、图钉隐藏（底栏始终可点）、侧栏变底部抽屉、图志侧栏变横向章签、标题文字块变毛玻璃卡片；≤390px 微调。
- **可访问性**：语义按钮、`aria-label`/`aria-pressed`/`aria-current`、`sr-only`、`skip-link`、`:focus-visible` 高对比珊瑚描边、弹层焦点陷阱与恢复、`prefers-reduced-motion`（CSS 动效归零；标题与 3D 世界尊重 `reducedMotion`）、所有按钮最小触控目标（底栏 45px+）、`[hidden]{display:none!important}`。
- **防误触**：事件选项点击后立刻切结果并锁定；`onDocumentClick` 只处理最上层可见 modal；`modal-root` 初始带 `hidden` 属性（否则会全屏截胡 pointer events——QA 已回归）；背景点击可关可关模态；非可关（到馆帖/事件）按 Esc/backdrop 不关闭。

---

## 4. 工程结构与关键决策

```
index.html             语义骨架 + 内联 boot veil；引用 styles.css / main.js
src/main.js            UI 状态机、保存/读档、潮钟、离线、音景、弹层/面板、调试接口
src/styles.css         全部视觉（约 150KB；含响应式与动效降级）
src/content/           world / events / apprentices / volumes / endings / codex
src/sim/               engine（纯函数状态机）/ selectors（速率与账）/ ending / offline
src/three/             worldArt（场景搭建）/ worldStage（相机/寻路/输入/图钉投影）/ avatar / titleScene
src/ui/                views（HTML 模板）/ codex（《万卷图志》）/ icons（手写 SVG）
src/audio/soundscape.js
scripts/               shot / playtest / check-content / qa
tests/                 content / sim / playtest
docs/                  world-bible / canon-brief / build-contract / design-notes / balance-notes / qa-report / qa-results.json
vendor/three.module.js  Three.js r187（离线随附）
screenshots/            QA 生成的 48 张最终截图（主流程 46 + fallback 2）
```

关键决策：

1. **零依赖、零构建**：原生 ES Modules + 本地静态服务器；Three.js vendored；所有美术/声音/字体均为程序化或系统字体，不联网。这对实验室环境与长期可运行性最重要。
2. **纯模拟核心**：`engine.js` 不碰 DOM、不读时间（由调用方给 seconds/now），所有动作返回 clone 后的新 state；`hydrateRun` 是唯一存档入口并做字段清洗。这样单测能覆盖全部平衡与坏档。
3. **选择器负责「解释」**：`computeEffects` 产出速览、槽位、机器人、账本明细、投影现金；UI 与测试都读它。任何数值只改 selectors/engine 一处。
4. **内容与视图解耦**：`views.js` 只收 state 返回 HTML 字符串；`main.js` 只做事件委托与焦点；`codex.js` 自带切章状态（切章不重建侧栏）。
5. **3D 渐进增强**：`worldStage` 失败不会让游戏卡死：`window.__QILAN__.worldFailed=true`，DOM 七窗/底栏/面板全部可用，并显示 CSS 浮岛 fallback。标题 3D 失败也显示 CSS fallback。QA 的 headless SwiftShader 环境里 WebGL 正常（世界 ~2000 calls / 220k tris）；性能较弱的机器可依赖 fallback。
6. **存档版本**：`SAVE_VERSION=1`；`loadSaved` 校验失败返回 null，不崩。`meta`（馆运簿/是否看过到馆帖/runCount）与 `sound` 分开存。
7. **QA 可观测性**：`window.__QILAN__` 暴露仅读取的 state 克隆、screen/modal/panel/idle/worldInfo/titleInfo/soundState 及少量测试入口（`advance`,`setPhase`,`teleport`,`teleportPoint`,`loadState`,`setPause`）。正常游戏完全不依赖它；`scripts/qa.mjs` 用它读状态、跳相位做结局分支，主路径全部真实点击/键盘。
8. **截图即 QA 副产物**：`scripts/qa.mjs` 每次跑都会重拍 `screenshots/`，截图名与文档一一对应；失败会保存 `qa-failure.png`，并把结果写到 `docs/qa-results.json`。

### 已踩过并修复的坑（供维护者少走弯路）

- `#modal-root` 若没有 `hidden` 属性，即使 pointer-events:none 的子层也可能挡住真实点击 → 初始必须 `hidden`，CSS 加 `[hidden]{display:none!important}`；QA 专门回归标题按钮可点。
- `createWorldStage` 里调用 `initStage(...)` 却忘了 `return` → 返回 `undefined`，世界「无错但降级」；`ensureWorldStage` 没记录错误导致排查困难。现在 `return initStage(...)`，`worldInfo.fallback`/`worldFailed` 可观测。
- 相机初始太低太近：看不到岛形与树冠、潮心树挡住望潮台。改为稍高更远的第三人称，并按目的地环绕（见 §2）。`projectAnchors` 在 `onPins` 前必须 `camera.updateMatrixWorld(true)`，否则图钉用上一帧矩阵、初始全部偏位。
- 望潮台/北窗的镜头被潮心树树冠堵住：用 `viewYawFor` 在自动寻路与传送时改从外侧看。
- 心窗与望潮台图钉同屏重叠：`heart.pinY` 从 8.2 调到 4.2（在世界坐标锚点上，不是 CSS hack）。
- 望潮台统计把 `trust/boundary/morale` 的原始浮点直接显示（`55.998642…`）→ `endingSignals` 统一四舍五入，`terracePanel` 也走取整。
- 事件弹层最早就没写 CSS（透明、选项叠在一起），直到真实点开才发现；现在有完整信笺样式与移动端断点。
- 留馆 HUD 原先是裸字压在亮景上不可读，且标题过长换行 → 加深色 radial 渐变 + 玻璃中心卡 + 缩短为「第 1 日 · 午潮」，说明放副行。
- 移动端 HUD 原先资源只有数字无标签；改成三行 grid 区域（品牌+操作 / 潮钟 / 资源）并恢复 22px 图标与 7.5px 标签。
- 标题 `title-ui` 全屏层挡住 3D 拖拽：桌面 `.title-ui` 整层 `pointer-events:none`（仅按钮/链接 auto）把星球拖动与空白环视透传给 canvas；手机让 `.title-top` 与 `.title-hero` 保持 auto（导航可滚、玻璃卡可滚），星球露出的空域仍可拖。
- 标题云层原先 `uCloudShift = t*0.0038` 是独立紫外线快漂（90 秒 122°），比星球自转（67°/90s）还快，拖动后云不跟随；现改为随球面一起转、`uCloudShift` 只累计相对漂移 0.0006 UV/s，并把星球拖动的 `spinAngle` / `cloudDrift` / 惯性暴露在 `getInfo()`，QA 以 5 项断言覆盖。
- 星球经向接缝（v1.0.2）：`buildPlanetSurface` 的手绘细节（河流/湖泊/花粉/海面轻笔触）与 `buildPlanetClouds` 的卷云丝跨 x=0/W 时被裁断；河流还被夹在 3..W−4 沿边画出直缝；云层 shader 的 `fract()` 在 uv 跨 1→0 时导数突变，又多出一条 mip 缝。修法：所有经向细节 `x−W / x / x+W` 重绘三份、取消河流 x 夹取、云层去掉 `fract` 交给 `RepeatWrapping`；云层与地表共享球面自转。度量：地表边界列差/相邻列均差 0.27；6 个自转角度目检 + 云层「末 160 + 首 160」拼合预览连续。
- 星球自转方向（v1.0.2）：xirang 的 `step` 负数约定套到本模型的 Three 球面 UV 上恰好反向——向右拖地表向左走。改为 `step = +(dx/radius)·2.3`；惯性、轻推同向；QA 从「绝对值变化」改为「向右拖必须增加 spin」。
- 标题字标在 1440 下换成两行：改为单行 nowrap + 稍小字号；1440×900 与 390×844 均过目视验收。
- `NOTE_LABELS`（views.js 内的表）在 main.js 里直接用 → `enterIdle` 抛 ReferenceError；已改用图标分支。
- 面板/弹层双渲染导致焦点丢失：`refreshAll(true)` 在 `panelMutate` 中跳过面板重绘，由随后的 `renderPanel({focusKey})` 独占重建。
- `slot-mode` 在空槽时可点却仅 toast：现在 views 给 `disabled`（并保持 aria-pressed）。
- 离线测试不能用「页面里改 localStorage 再 reload」——`pagehide` 会把内存 state（lastSeen=now）写回去覆盖；QA 用 `Page.addScriptToEvaluateOnNewDocument` 在新文档加载前把 lastSeen 调旧，才测到真实链路。

---

## 5. 已知边界与后续可做

- 只在 macOS + Chrome Headless（SwiftShader）自动化验证；Safari/Firefox 与真机触屏仅做了响应式/模拟点击，未做真机实测。3D 场景约 2000 draw calls，低端集成显卡上可能掉帧；`renderer.pixelRatio` 上限 1.5，可继续用 `prefers-reduced-motion` / fallback 控制。
- 世界没有物理碰撞（按边界 clamp），不能进入建筑内部；点地寻路为 A* 路点网格，对大型障碍用圆形避让，不做精确 mesh navmesh。
- 事件是线性 17 封 + 条件支线；最终能覆盖 8 结局，但路线重玩变化主要来自组合与学徒去向；没有随机事件池。
- 存档是单槽（`qilan-page-tide-save-v1`）；新季会覆盖旧季，仅馆运簿/已见结局/是否看过到馆帖跨周目保留。
- 声音完全程序化（WebAudio），无音乐；首次需要手势开启。headless 只验证状态与无异常，听感由实现者在真机检查。
- WebGL 被禁用时的回退由独立的 `npm run qa:fallback` 覆盖（6 项断言：标题 CSS fallback、启动幕、到馆帖、CSS 浮岛、七窗底栏、潮心馆面板；0 console error，仅 1 条降级 warn）。未在回退模式跑完整一季，仍不是主路径的等价替代。
- 字体使用系统宋体/黑体（Songti SC / PingFang SC 等），非 macOS 会退到对应系统的 serif/sans；未内嵌字体。


---

## 12. v1.1 新自然主义：潮间带计划的实现笔记

> 2026-12-22 · 依据 [`docs/theory/new-naturalism.md`](theory/new-naturalism.md) 与 [`docs/proposals/01-new-naturalism-improvement.md`](proposals/01-new-naturalism-improvement.md) 落地。  
> 核心约束：**不加新货币、不加第八扇窗、不改变 8 馆运阈值与大多数原有数值**；v1.1 只在潮间带给一点点烛思（见 `balance-notes` §9）。

### 12.1 落地的四件事

1. **潮间带 · 听风滩**（`src/content/shore.js` · `src/ui/shore.js` · `main.js`）
   - **纸面潮间带**，不是 3D 滩地：全屏 `#shore-screen`，手绘 SVG 潮滩 + HTML 热点 + 手记侧栏；保留原 3D 岛与七窗不动。低潮 = 午潮 / 夜潮，复用 `phaseInfo` / `DAY_PARTS.tide`，不新增时间系统。
   - 入口在浮根圃面板的 `shoreEntryHTML()`；高潮禁用并写「潮水未退」，低潮显示「下滩」；另有 `openShore()` 守卫。低潮时全屏潮滩中显示 4 位/件（夜潮：白扣、灰弦、小页、湿页；午潮：小钳、白扣、红碗、湿页、海玻璃）的可用热点，**不显示不属于此刻的邻居**（SVG 里的红碗/小页/海玻璃也按可用性隐藏）。
   - **不采集**：没有捕捉 / 投喂 / 图鉴完成度 / 新货币。5 位邻居 + 2 件潮水送来的东西；每项 1–2 页手记，共 12 页。观察第一眼：`state.shoreLog.observed[id] = 1`，邻居 +1 烛思（每季最多 5），手记 ID 写进 `meta.shore.notes`（跨季永久）；第二眼只解锁第二页，不再给烛思。照护动作（小钳 / 红碗 / 小页）只记 `shoreLog.cared`，不动任何数值。
   - 潮钟在滩上照常走（它本来就不是弹层）；`simTick` 发现相位变高（低潮 → 高潮）时 `closeShore({silent:true})` + 温和提示；`debugSetPhase` 做同样一致性清理。`canShowPins` / `updatePrompt` / `syncStageInput` 都避开 `shoreOpen`。Esc 退出、Tab 焦点陷阱、`aria-label`、返回后焦点归还。
   - 图志新增第六个页签「滩上」（`codex.js` + `codexShoreHTML`）：`unlockedShoreNoteIds(meta, state)` = `meta.shore.notes` ∪ 本季 `state.shoreLog`；只显示已见页，未见的留白；页首只写「N 页手记已成」而不写 `/ 12` 的分母。标题页也能开（无 state 时全留白）。
   - 旧档兼容：`state.shoreLog`、`meta.shore` 缺失回退空；`hydrateRun` 清洗未知 id、夹取 stage（见 `tests/chronicle.test.mjs`）。

2. **年轮与回声**（`src/sim/chronicle.js` · `views.js` · `main.js`）
   - `buildYearRingLines(state)`：从 `flags`（deal* / nightSchool* / flood* / loan*）、`robotPolicy`、出师名单、藏卷数、`shoreLog` 观察总数、`endingId` 生成 3–6 行；**不写没发生的事**。没有可用事件时给一句朴素的「你按时添了灯油……」。
   - `withChronicleEntry(meta, state)` 以 `state.startedAt` 为键幂等写入 `meta.chronicle`；`showEndingScreen` 先做这一步再渲染。条目保存 `ringIndex`（第几圈）、`endingTitle`、`lines`、`letter`、`returnNote`、`flags`、`shoreNotes`、`endedAt`。
   - 结局页在「他们后来」与「下一季的种子」之间插入 `.ending-chronicle`：年轮卡、给下一季的信（≤120 字、本地）、归返笺；`saveLetter()` 直接更新 `meta.chronicle` 并 `rerenderEnding()`（保留滚动与焦点）。
   - 下一季 `startNewRun()` 用上一份年轮生成 `state.oldEchoes = buildOldEchoes(prev)`（结局 + 旗标，1–2 条）；在 `introSeen` 时开场显示 `old-letter` 弹层（`maybeShowOldLetter()`，每季只自动弹一次，`app.oldLetterShownFor`）；「案头 → 回声」同时保留上一季的信、旧物回声与本季的真实事件回声（`buildLiveEchoes`）。跳过信不影响任何流程。
   - 馆运簿 `endingsGalleryHTML` 增加「年轮与回声」：`<details>` 按圈展开年轮行、信与归返笺；`chronicleStats` 提供圈数 / 信数 / 归返笺数。
   - **不调用 AI**：全部模板化、确定性、可测试。

3. **轻潮模式 + 一页潮报**
   - `app.lightTide` 读取 `localStorage['qilan-light-tide-v1']`；HUD `#btn-light` / 小柜 `toggle-light` 都可开关；`body.light-tide` 只收起 `.hud-resources`、`.side-status`，显示一行 `#light-tide-line` 岛况（按钮打开「馆势」）与新的「看数字」出口。**打开具体潮窗时仍显示完整细目**——这是本轮对提案「面板数字折叠」的收束：只把常驻仪表收起，不把决策信息藏掉；想完全看数字点「看数字」回标准即可。 
   - 每潮相位切换时在 `simTick` / `debugAdvance` 用 `before` / `after` 差值构造 `buildTideReport`（三行：长出什么 / 谁在忙 / 岛上的天气），`withTideReport` 保留最近 12 期到 `state.tideReports`；案头新增「一页潮报」。真实 `simTick` 相位切换且开了轻潮、且没有新事件弹层时，`showTideReportToast()` 显示一张三行纸报；`debugAdvance` 只存不弹（QA 可读状态）。 
   - **文案去分母**：侧栏「手边事 0/4」→「案头便笺 · 想做就做，不急」；案头与总览去掉 `/ 4`；完成不再计比例，引导仍按原 `guideTasks` 逻辑。QA 在 C / E 段检查。

4. **归返笺**
   - `content` 在 `chronicle.js`：`RETURN_NOTES` 6 张；`returnNoteChoices(meta)` 按 `runCount` 轮换（每季 3 张、稳定、六季覆盖全部 6 张）；`meta.returnNotes` 存 `{start, endingId, cardId, text, note, at}`，同时回写 `meta.chronicle[].returnNote`，供馆运簿显示。
   - 结局页 `.ec-return`：未选时 `open-return-notes` 弹 3 选 1（`.rn-card`）；选后显示字条 + 可选回写 textarea（≤80 字）+「留在归返簿」；「换一张」可重选。**不验证、不排行、不发送、不推送**。

### 12.2 数据模型（新增字段）

| 存储 | 字段 | 说明 |
| --- | --- | --- |
| `state` | `shoreLog: { observed: {id: 1\|2}, cared: {id: true} }` | 本季潮间带进度；`hydrateRun` 清洗 |
| `state` | `tideReports: Report[]`（最多 12） | 每潮 `{phase,title,lines,part,partName,at}` |
| `state` | `oldEchoes: string[]`（≤4） | 新季开场旧物回声；`createRun` 默认空 |
| `meta` | `chronicle: Entry[]` | 每季一条，`start` 幂等；含年轮、信、归返笺 |
| `meta` | `shore: { notes: string[] }` | 跨季永久手记 ID；只接受 `SHORE_NOTE_BY_ID` 合法 id |
| `meta` | `returnNotes: Note[]` | 归返簿；支持回写 |
| `localStorage` | `qilan-light-tide-v1` | 轻潮偏好（`'1'`/`'0'`） |

- 未改 `SAVE_VERSION`：旧档缺字段全部用空值补；`tests/chronicle.test.mjs` 覆盖旧档 / 非法字段。
- 新季 `startNewRun` 不再清空 `meta`；`meta.endings` 照旧；`runCount` +1；`meta.chronicle` 保留历史。

### 12.3 取舍与已知边界

- **纸面优先**：提案的推荐是先用纸面潮间带验证玩法；v1.1 未新建 3D 滩地。全屏 SVG 潮滩 + 手记侧栏可同时用于 WebGL 正常与 fallback。
- **不加数值循环**：潮间带只有每季最多 5 烛思的一次性第一眼奖励；无法通过刷手记获得更多。照护没有数值，不会让「帮它」变成功利操作。
- **不碰 v1.2**：潮心树四季、收灯与余潮、机器年轮、代谢一页都未实现；「长潮无限」的问题保持原样等待下一轮。
- **旧物回声**只在下一季案头与「回声」里出现，不注入事件流、不占信件；旧信只在开新季时自动弹一次，刷新不会重复弹。案头始终能读。
- **轻潮范围**：只收起 HUD/馆势，潮窗细目保留；打开面板时潮钟暂歇。无障碍 / fallback 仍可进入潮间带（从浮根圃面板）。
- **未验证**：Safari/Firefox、真机触屏、低端 GPU、小屏（<360px）潮间带；QA 用 390×844 + 1440×900。

### 12.4 v1.1 验收摘要

- `npm test` → **26 / 26**（新增 `tests/chronicle.test.mjs` 7 项：潮间带规则、潮报、年轮、旧物回声、归返笺、hydrate、旧档）。
- `npm run playtest` → **8 / 8**，与 v1.0.2 相同（数值阈值未改）。
- `npm run qa` → **96 / 96**、**46 张截图**、0 console error、0 console warning（在 v1.0.2 的 70 项基础上重写/更名 6 项、新增 26 项）。
- `npm run qa:fallback` → **6 / 6**、2 张截图；总截图 **48 张**。
- 新增截图：`37-ending-yearring`、`38-return-notes`、`39-ending-chronicle`、`40-light-tide`、`41-tide-report`、`42-shore`、`43-shore-observed`、`44-codex-shore`、`45-mobile-shore`、`46-old-letter`、`47-new-season-echoes`、`48-gallery-chronicle`。


### 12.5 听风滩美术精修（v1.1.1）

- **动机**：v1.1 的听风滩先用「一张渐变 + 几块礁石 + 汉字圆章」验证玩法；v1.1.1 把插画层单独拆到 `src/ui/shoreArt.js`，不改任何潮间带逻辑、数值与存档。
- **场景**：单张 1000×620 SVG，分层画远景（万卷岛一角、潮心树冠/浮根、书舟、页鲼、云与日晕）、海面（渐变、浪线、日光倒影）、沙滩（湿沙、干沙、潮水线白沫、沙纹、脚印、贝壳）、入口（浮根圃石阶、苔草、提灯）、中央藤壶礁石、两处潮池、左右岸石 / 海草 / 芦苇；用 SVG 滤镜做柔光、模糊与纸纹。`preserveAspectRatio="xMidYMid slice"` 裁切，入口石阶整体右移 60 以免在窄画幅被裁掉。
- **昼夜**：场景底是金色午后；`shorePart(state.phase).id === 'night'` 时给 `.shore-scene` 加 `is-night`，CSS 压低亮度 / 去饱和 + 蓝调 multiply 夜色层，隐藏日晕、显示 `shoreNightOverlay()`（月、星、萤火）并加大萤火散光。**不复制两份 SVG**，改色由一层 CSS 负责。
- **邻居插画**：`shorePortrait(id)` 七枚（小钳、白扣、红碗、灰弦、小页、湿页、海玻璃），96×96 viewBox；同时用于热点圆章（58px，移动 48/42px）、手记卡头（62px）与图志条目（46px）。没有插画笔触文字说明；名字与手记仍照旧。
- **可用性**：原有 `hide-anemone` / `hide-ray` / `hide-glass` 继续隐藏 SVG 里不该在此时的邻居；`is-night` 只影响风格。
- **动效**：`.sh-sun-halo`、`.sh-clouds`、`.sh-wave-1`、`.sh-far-rays`、`.sh-foam`、夜景星 / 萤火在 `@media (prefers-reduced-motion: reduce)` 的全局规则下被禁用。移动端 390 / 760 断点调整圆章尺寸；不增加横向溢出。
- **验证**：v1.1.1 重新跑 `npm test` 26/26、`playtest` 8/8、`qa` 96/96（46 张截图）、`qa:fallback` 6/6（2 张）；共 49 张截图。新截图里 42-shore（夜潮）、43-shore-observed、44-codex-shore、45-mobile-shore 为主。


### 12.6 v1.2 第一程：潮心树四季 · 岛脉（2026-12-22）

- **物候数据**：`src/content/phenology.js` — `PHENOLOGIES` 四候（回芽 1–3 / 润叶 4–6 / 垂露 7–9 / 眠根 10–12；长潮停在眠根）、`phenoForPhase` / `phenoIndexForPhase` / `phenoLabel` / `phenoProgress` / `phenoCalendar`、`treeWhisper(state)`（本候 3 句按潮数轮换取 2 句 + 本候 detail；长潮用单独一句）。
- **3D 叶色**：`worldArt.buildHeart` 返回 `leafMats`；`createWorldArt` 里 `PHENO_LEAF_TINTS[4]` 按 `Math.floor((phase-1)/3)` 给 6 种叶材质改 `color`，`sun` 材质 `emissiveIntensity` 随候 0.08 / 0.08 / 0.14 / 0.04；`worldArt.update` 在 `info.phase` 时调用 `applyPhenology`；`worldStage.getDebug().pheno` 暴露 stage 供 QA。**除树冠叶色外不改任何灯光 / 雾 / 产出**。
- **HUD**：`main.updateHud` 的 `#clock-weather` 前缀当前候名（`回芽候 · 薄雾初开`），长潮显示 `眠根候`。
- **案头**：`deskHTML` 在「案头便笺」后插入 `phenologyHTML(state)` — 四候条、当前高亮、本候一句 + 「听树」按钮。
- **听树**：`treeWhisperHTML(state)` 弹层（`.modal-tree-whisper`）；可从案头「听树」或留馆 `#idle-hud .idle-listen` 打开；`ACTIONS['listen-tree'] → openTreeWhisper()`；打开后是普通可关弹层，不推进潮钟（弹层本就会暂停）。
- **岛脉**：`islandPulseHTML(state)` 只读视图，插在 `overviewHTML` 的 `.ov-grid` 之后；四节点数值来自 `computeEffects(state)` / `state`（rates、cash、readers、trust、morale、藏卷、出师、在读课业、共阅方案）。无按钮、无写入。
- **未改**：`engine.js`、`selectors.js`、`offline.js`、`ending.js` 与所有数值阈值；`SAVE_VERSION` 不变；没有新存档字段。`balance-notes` §10 记录「不加任何数值」。
- **测试 / QA**：新增 `tests/phenology.test.mjs` 3 项（29 项总单测）；QA 新增 5 项（101 项）：回芽候 HUD / 3D `pheno=0`、岛脉 4 节点、长潮 `眠根候` / `pheno=3`、新一季案头四候、听树；新增截图 `49-tree-whisper.png`（主流程 47 张 + fallback 2 = 49）。
- **留待下一程**：机器年轮（旧日志 / 问题罐 / 轮休）、收灯与余潮（余潮 3 潮 + 守夜）、代谢小动作（残页回浆 / 旧书修补）；本轮未实现。


### 12.7 v1.2 完成：机器年轮 · 余潮与守夜 · 残页回浆（2026-12-22）

- **机器年轮**：新 `src/content/robotYears.js`：`ROBOT_LOGS`（3 台 × 2 页）、`ROBOT_QUESTIONS`（5 个按潮次 1/4/6/9/11 听见）、`unlockedRobotLogs` / `questionJar` / `robotAge` / `nextRobotLog`。`E.restRobot(s,id)`（每潮只一台、封存不可、下一潮回岗；仅翻出新日志时馆心 +1；`stats.robotRested`）；`E.isRobotResting` 接入 `slotPreview` / `computeEffects`（停砚龟的活页乘数 / 页蛾的修缮减免 / 听贝的阅众加成）。`state.robotRest` / `robotLogs` 有默认与 hydrate 清洗；`finishPhase` 清 `robotRest`。`quietPanel` 每卡新增「机龄 / 旧日志 / 轮休按钮」，下方新增「听贝的问题罐」；`NOTE_LABELS` 增加 `robot`。
- **余潮 / 收灯 / 守夜**：`state.afterglow`；`continueAfterEnding` 设 3；`finishPhase` 每潮 −1，到 0 推「余潮已尽」便笺；`holdFinale` 重置为 0。HUD `#clock-sub` / 留馆副题显示 `余潮 n / 3` 或「余潮已尽」。结局页动作换成「回到馆中 · 余下三潮」「收灯过冬」「守夜」「回标题」；望潮台（`flags.finaleHeld` 后）也有「收灯过冬」「守夜」。`close-season` 只开 `confirm-close-season` 确认弹层，`confirm-close-season` 才 `startNewRun`（年轮/信/手记照常留下，旧信照常弹出）。**守夜**：`#night-watch-screen` 全屏覆盖（`V.nightWatchHTML()`：星、月、岛与树影、萤火、文案 + 返回），`app.nightWatch` 使 `canAdvance` 返回 false、隐藏 prompt / 图钉、stage 输入关闭；Esc / Tab 焦点陷阱；从结局页、望潮台或小柜的「守夜」进入；`setScreen` 强制退出。
- **残页回浆 / 旧书修补**：`state.mending = { scraps, books, mendedScraps, mendedBooks }`（新季 1/1）；`finishPhase` 在 4、8 潮送残页（上限 3），7、11 潮送旧书（上限 2）并推便笺；`E.mendScrap`（−1 残页 −1 烛思 → +2 活页 +1 馆心）、`E.mendBook`（−1 旧书 −2 活页 −1 烛思 → +2 馆心 +1 公信）；`gardenPanel` / `atelierPanel` 各插入 `.mending` 段与按钮；`handleNewNotes` 为送页 / 送书 / 余潮便笺 toast。
- **兼容**：`SAVE_VERSION` 仍为 1；hydrate 清洗 `robotRest` / `robotLogs` / `afterglow` / `mending`；旧档缺少 `mending` 时补初始 1/1（与 idempotent hydrate 一致）；没有其它 schema 变更。
- **测试**：`tests/v12-extras.test.mjs` 4 项（总 33）：机器年轮内容、轮休效果与回岗、余潮递減与重置、修补成本与潮水供给 + hydrate 清洗；QA 新增 10 项（总 111）覆盖问题罐、轮休、两处修补、结局按钮 / 收灯确认 / 余潮 3→2、守夜不推进潮钟与退出；新增 `50-night-watch.png`（主流程 48 + fallback 2 = 50）。
- **未做 / 持续注意**：没有新增资源、货币、结局条件；`afterglow` 是软引导（到 0 不强制收灯 / 仍可长潮）；收灯的“开新一季”由确认弹层触发，QA 只验证到确认弹层与取消，未在自动化里实际完成一次「收灯→新季」点击（`startNewRun` 路径由 G2 的 menu new-game 覆盖）；机器轮休 / 修补是可选机制，不强制。


---

### 13. v1.3 主线玩法 B《补页成图》接入（2026-12-23）

**定位**：设计稿 `docs/proposals/03-buye-design.md` 的 v0.1 规则；用户试玩原型后按推荐确认（保留旋转 / 4 类页心 / 留白 2 分 / 奖励只做图志与卷评）并接入。**没有新货币、馆心或公信奖励，不改 8 馆运阈值**。

- **内容层** `src/content/pageScroll.js`：`PAGE_THEMES`（潮 / 根 / 字 / 灯）、`PAGE_RECIPES`（10 套互文 + 一句页下注）、`PAGE_GRADES`（万卷潮生 / 留白见月 / 半卷云烟 / 一页初生）；`buildPageDeck(seed)` 40 张页片（每种页心 10 张，边纹两枚本页心 + 两枚随机，洗匀）；`newPageScroll(seed, phase)`、`rotatePageEdges`、`pageRecipeFor`、`pageGradeFor`、`pageScore`、`finalizePageScroll`、`sanitizePageScroll`、`buildPageArchive` / `withPageScrollEntry` / `normalizePageScrolls`。种子由 `pageSeedFromRun(startedAt)` 派生（同一起点同袋）。
- **状态** `state.pageScroll = { seed, tide, ink, board[25], hand[3], bag, placed, edgeHits, joint, recipeHits, recipeNames, blanks, blankPoints, score, finished, grade, log }`。`createRun` 新建（第 1 潮）；`hydrateRun` 清洗，旧档缺 `pageScroll`：`phase<=12` 以当前潮启一卷、长潮旧档为 `null`（下一季再开）。
- **引擎**：`E.pagePlace(state, handIndex, cellIndex, rotation)`：校验手牌 / 空格 / 邻接 / 墨；计算接页、合页、互文；消费墨、落页、入互文录、写 `pageScroll.log`；到 24 格即结卷（通常第 12 潮第二次落页）。`E.pageLeaveBlank`：把本潮余墨转留白 + 余韵 2 / 墨并清零墨（**不推进潮钟**）。`finishPhase`：每潮余墨自动转留白；第 13 潮起 `finalizePageScroll` 并推「补页收卷」便笺。`holdFinale` 兜底把未结卷的卷面结卷（调试跳潮 / 旧档）。
- **UI**：`src/ui/pageScroll.js` 渲染图志「补页」页签（5×5 卷面、手牌、旋转、留白、互文录、这一潮、规则、往季卷面）与望潮夜卷面卡、馆运簿《往季卷面》；`src/ui/codex.js` 加第 7 页签「补页」与选牌 / 旋转 / 落页 / 留白事件（含 R、1–3 键）；`views.js` 在案头、小柜、howto 加入口；`main.js` 的 `applyPageAction` 负责写回 state / saveState / toast，`showEndingScreen` 调 `withPageScrollEntry` 写 `meta.pageScrolls`；`loadMeta` 归一化。
- **与原型差异**：游戏内没有“结束本潮”按钮（不能跳钟）；「留白 · 本潮不落页」只锁本潮落页、潮钟继续；余墨不按也会在换潮时自动留白。其余规则一致。
- **验证**：`tests/pageScroll.test.mjs` 5 项（总 38）；QA 121/121、主流程 50 张截图 + fallback 2 = 52，新增 `51-page-scroll.png`、`52-page-scroll-placed.png`；`playtest` 8/8 不变。QA 新覆盖：7 页签、25 格、选牌旋转、落页互文、留白、换潮补牌、案头入口、结卷归档、馆运簿卷面、新季重置。
- **未覆盖**：E2E 未逐潮点满 12 潮（单测整季自动跑完）；旧长潮档本季无补页；`留白见月`/`万卷潮生` 的整季 UI 路径没有在 E2E 里逐条点击。


---

### 14. v1.4 主线玩法 A《校书有灵》接入（2026-12-23）

**定位**：主线玩法方向提案的 A；牌组构筑、短回合、低操作。**没有新货币；定本 +1 烛思（最多 +6/季），存疑本不扣分；不改 8 馆运阈值。**

- **内容** `src/content/collation.js`：3 条校书路（自然志 / 诗与歌 / 星图数理，各 8 张起手）、**24 张校勘牌**（8 起始 + 12 奖励 + 4 同席）、6 卷（开卷潮 1/3/5/7/9/11，各 3 疑点 + 3 张奖励候选）、同席 4 人；`starterDeck`、`shuffleCards`、`collationUnlockedCases`、`sanitizeCollation`、`buildCollationArchive` / `withCollationArchive` / `normalizeCollations`。
- **状态** `state.collation = { path, deck[], completed{}, current, pendingReward }`；`current = { caseId, companionId, turn, maxTurns:4, oil, doubts[3], hand, draw, discard, exhaust, playedIds, doubt, shuffleSeed, status, result, log[] }`；`completed[caseId] = { result, cleared, total, turnsUsed, rewardCard }`。`hydrateRun` 清洗；旧档缺省空校书录；坏进行中局丢弃。
- **引擎**（`src/sim/engine.js`）：`chooseCollationPath` / `startCollation` / `collationPlay(state, handIndex, doubtIndex)` / `collationEndTurn` / `collationChooseReward(state, cardId|null)`。内部 `collationDraw`（抽牌堆空则用 `shuffleSeed` 洗弃牌堆）、`settleCollation`、`collationLog`。
  - 出牌校验：手牌 / 灯油 / 单点目标未定 / 守阙需存疑；显示保留。`proof` / `proofAll` 结算 `bonusKind`、`bonusIfMarked`、`bonusIfPlayed` 与目标 `bonus`（批注消耗）；`mark` / `doubt` / `oil` / `draw` / `drawIfClear` / `spendDoubt` / `proofAllPerDoubt` / `exhaust`。清完所有疑点立即结卷（定本）；`collationEndTurn` 在全部已定时也兜底结卷。
  - 结卷：`settleCollation` 写 `completed` / `pendingReward` 三选一、定本 `applyDelta({insight:1})`；`collationChooseReward` 加牌组、写回 `rewardCard`、清 current / pending。
- **UI**：`src/ui/collation.js` + `src/ui/codex.js` 第 8 页签「校书」：路径三选一、同席（本地选择，开卷传 `companionId`）、六卷列表（锁定 / 可开 / 已校）、战局（疑点目标、手牌、灯油、回合、日志）、结卷三选一、牌组详情、规则、往季校书录。`views.js` 望潮夜 `.ending-collation`、馆运簿 `.gallery-collations`、小柜 `open-codex-collation`、howto；`main.js` `applyCollationAction` 写回、保存、`withCollationArchive` 与 toast；`openCodex` 传入回调。
- **归档**：`meta.collations`（最近 24 季，按 start 幂等，每次校书动作与 `showEndingScreen` 兜底更新）—— `{ start, path, pathName, deckSize, cases[], dingben, cunyi }`。
- **难度 / 边界**：简单策略（先设目标、点第一张可打的牌、无牌结束回合）在三路均可六卷定本；四回合上限留作容错。每卷每季只能校一次；存疑本不重开。QA 的 UI 自动策略只走自然志卷一（定本）；三路六卷由单测自动跑完。同席牌临时加入、用后移出。
- **验证**：`tests/collation.test.mjs` 7 项（总 45）；QA 132/132、主流程 53 张 + fallback 2 = 55、新增截图 53–55；`playtest` 8/8 不变。


---

### 15. v1.5 主线玩法 D《一池一世界》接入（2026-12-23）

**定位**：主线 D（第二主线）——后园潮池生态缸；低操作、无产出、无新货币。至此 B → A → D 三条主线全部落地。

- **内容** `src/content/tidePool.js`：`TIDE_POOL_ENV_KEYS/META/BOUNDS`（水深 1–4 / 遮荫 0–4 / 礁石 0–4 / 海草 0–4 / 纸气 0–2）、7 道照料（deepen / shallow / shade / sun / stone / plant / paper）、7 位邻居（crab / barnacle / anemone / bird / ray / lamp-snail / paper-fern；`when` 条件、`arrive` / `leave` / `needText` / `x,y`）、`tidePoolFits` / `tidePoolEligible` / `tidePoolCanAct` / `newTidePool` / `sanitizeTidePool` / `buildTidePoolArchive` / `withTidePoolArchive` / `normalizeTidePools`。
- **状态** `state.tidePool = { tide, care, env, present[], everMet[], log[], finished }`；`newTidePool` 初始 env `{depth:2,shade:2,stone:1,plant:1,paper:0}`，present/everMet = crab + anemone；`hydrateRun` 清洗：旧档缺省十二潮内补池、长潮旧档 null。`present` 每次由 env 重算（不持久所有），`everMet` 累积。
- **引擎**：`E.tidePoolAct(state, actionId)`（校验 finished / 动作 / care>0 / 边界 → 改 env、care−1、写 care 日志 → `tidePoolSync`：新 eligible 加入 everMet、新来 / 离开各写日志）；`finishPhase` 调 `advanceTidePoolForPhase`（新潮 care=2、tide=新潮；第 13 潮 finished、care 0、入冬日志）；`holdFinale` 兜底 `ensureTidePoolFinal`。没有产出 / 消耗 / 数值 hook。
- **UI** `src/ui/tidePool.js`：`tidePoolHTML(state)` → 浮根圃 section（水池小景 `.tp-pond` 显示 present 小徽章，五环境条，7 个照料按钮，7 张邻居条件卡，池边记事，规则）；`tidePoolEndingHTML(state)` → 望潮夜 `.ending-tidepool`；`tidePoolGalleryHTML(meta)` → 馆运簿 `.gallery-tidepools`；`views.js` 接入 garden / ending / gallery / howto；`main.js` ACTIONS `'tide-pool'` → `panelMutate(E.tidePoolAct(...))`，`showEndingScreen` 调 `withTidePoolArchive`；`loadMeta` 归一化 `meta.tidePools`。
- **验证**：`tests/tidePool.test.mjs` 4 项（总 49）；QA 140/140、主流程 54 张 + fallback 2 = 56、新增 `56-tide-pool.png`；`playtest` 8/8（未使用潮池）不变。QA：7 邻居 / 7 照料 / 初始 2 位 → 添石白扣来 → 让光灰弦来红碗走 → 换潮 care 2 → 望潮夜潮池卡 / 馆运簿 / 读档 / 新季重置。
- **边界**：QA UI 只走两次照料；七位全来过由单测（7 次照料 + 3 次换潮）覆盖；`present` 由 env 重算；第 13 潮入冬后不能照料；旧长潮档本季无池、下一季再开；无喂食 / 捕捉 / 产出。


---

### 16. v1.6 场景实体优先交互（「回到场景里」首程）

**定位**：按 [`06-scene-first-interaction.md`](proposals/06-scene-first-interaction.md) 的推荐落地；默认 scene 模式，旧 HUD / 底栏 / 图钉 / 七窗面板按钮收进设置备选（`meta.settings.uiButtons=false`，`?ui=buttons` 可回旧路径）。**不改规则、数值、8 馆运、三条主线、存档版本。**

- **模式**：`body[data-ui-mode="scene" | "buttons"]`；scene 下隐藏 `.hud-left/.hud-right/.hud-actions/.hud-resources/.side-status/.location-dock/.idle-btn/.title-nav/.title-actions`；保留潮钟、`#scene-settings-seal`（「设」印）、`.scene-world-hint`。`applyUiMode()` / `isSceneMode()` / `toggleUiButtons()`；`app.forceUiButtons` 在 WebGL 世界起不来时临时打开备选界面。
- **标题** `titleSceneHTML`：铜环（`data-entity="title-ring"` → primary）、大书（open-codex）、铜册（open-endings）、木牌（open-howto）、风铃（toggle-sound）、可选的另开新季；`#title-scene-layer` 位于 `.title-actions` 之后；scene 隐藏旧 `.title-nav` / `.title-actions`。
- **世界**：`pinsHTML()` 七窗改为 `data-entity` + `data-act="go-location"`；加 `world-pin-desk`（`data-act="open-desk-scene"`、`data-anchor="desk"`）；`worldArt.pinAnchors` 加 desk（码头旁 `DOCK.x-1.3, 2.9, DOCK.z-2.0`）；fallback 模式 `applyPins` 强制隐藏 desk 牌。点击木牌走 `goLocation` 原自动寻路 → `openPanel(id)` → scene 渲染。
- **近景** `src/ui/sceneViews.js`（约 600 行）：`sceneFocusHTML(locId,state,ui,worldFailed)`；潮心馆 / 育才院 / 织卷坊 / 青芷账房 / 缄默库 / 浮根圃 / 望潮台 + `desk` 案头；`settingsHTML`；`titleSceneHTML`。全部实体为 `<button data-entity="..." data-act="...">`，沿用 `data-slot/track/mode/app/method/volume/edition/id/robot/pool-action`；`data-key` 保焦点。`app.scenePick` 选择实体（`scene-pick` / `scene-pick-slot`）；`app.sceneArmed` 用于望潮台大灯 / 灯罩两步确认（`scene-hold-finale` / `scene-close-season`）。
- **面板复用**：`renderPanel` 在 scene 下渲染 `sceneFocusHTML` 到原 `#panel-content`；`#side-panel` 由 CSS 改为全屏（`.scene-focus`）；`app.panelLoc='desk'` 作为伪窗（`openPanel` 放行）；`panelMutate` / `refreshAll` / 潮钟暂停（`app.panelLoc`）不变。`closePanel` 清 `scenePick` / `sceneArmed`。
- **场景变体**：`tidePoolHTML(state,{scene:true})` 7 个 `tp-action tp-obj` + `data-entity="tide-pool-*"`；`pageScrollHTML(...,{scene})` 的 rotate / leave-blank 变 `.ps-entity-btn`；`collationHTML(...,{scene})` 的 path / start / end-turn / skip 变 `.cl-scene-ribbon` / `.cl-scene-link`；`codex.js` `createCodexView({scene})`；图志 tab 加 `data-entity="codex-bookmark-*"`；intro `introHTML(meta,{scene})` 把 `intro-done` 换成 `.scene-intro-ring[data-entity="intro-ring"]`。
- **设置**：`openSettings`（type=settings，`settingsHTML`）；`toggleUiButtons` 立即应用、保存、重渲染面板；`Esc` 在无面板的 scene 下打开设置；`settingsHTML` 是唯一保留常规 `.btn` 的系统页。
- **QA**：`scripts/qa-scene.mjs`（端口 8847，独立 profile）49 项、12 张截图 `57–68`（v1.7）、`docs/qa-scene-results.json`；旧 `qa.mjs` / `qa-fallback.mjs` 改用 `?ui=buttons`。`npm run check` 需 `screenshots ≥ 69` 与 scene 产物。
- **纸面动作**：`sceneifyLegacyActions(root)` 在 scene 下把阅读纸页 / 结局 / 听风滩 / 守夜 / 留馆里遗留的 `.btn` 转为 `.scene-paper-act`（保留 `data-action`、`data-entity` 与无障碍），旧 `?ui=buttons` 不转换。scene QA 已覆盖 `setPhase(13) → 望潮台大灯两步举灯 → ending`（64-ending-scene）。
- **来信实体**：scene 下 `activeEvent` 不再自动弹层；`#scene-event-letter`（`data-entity="event-letter"`、`data-act="open-event-letter"`）浮在潮钟下，点击才 `openEventModal()`；`applySceneEventLetter()` 在 modal / idle / shore / night-watch 中隐藏；`event-opt` 加 `data-entity`；旧 `?ui=buttons` 仍自动弹层。
- **已知边界**：来笺落笔结果 / 听风滩 / 留馆 / 守夜整屏仍保留纸面动作，尚未完全实体化；scene QA 覆盖到望潮夜 / 结局与未拆来信，未跑完整一季分支（旧 QA 覆盖全季）；未做 2D 实体世界 fallback。后续按提案 §12.2 继续。


---

### 17. v1.7 场景收尾：听风滩 / 留馆 / 守夜 + 焦点无障碍 + WebGL 自动回退 QA（2026-12-24）

**承接 06 号提案 §12.2 的剩余边界项**；无规则 / 数值 / 存档变化。

- **听风滩 scene 变体**：`shoreScreenHTML(state, meta, { activeId, scene: isSceneMode() })`。scene 下 `shore-spot` / `shore-now-chip` 用 `data-entity` + `data-act`（`shore-item`）；观察镜（`shore-observe`）、照护叶（`shore-care`）、回岸石阶（`shore-back`）改为 `.scene-paper-act` 实体；`renderShore` 传 `scene`；`?ui=buttons` 旧路径保留原 `.btn` 与 data-action。旧 QA 的 `[data-action="shore-*"]` 选择器只在 fallback 下。
- **留馆 / 守夜**：沿用 `sceneifyLegacyActions`；`enterNightWatch` / `enterIdle` 后的「回到灯下 / 回到案前 / 听树」为 `.scene-paper-act`（`data-entity` + `data-action` 双留），scene 下 0 个 `.btn`。
- **焦点无障碍**：`renderPanel` scene 分支为 `.sf-head h2` 设 `tabindex=-1` 并聚焦；`focusKey` 动作后按 `data-key` 把焦点还回触发的实体（如选卷种石后回到 `heart-track-stars`）；`Tab` 仍可继续走到下一个原生按钮。
- **WebGL 自动回退 QA**：`qa-fallback.mjs` 增加第二程（清 localStorage、默认 URL 不带 `?ui=buttons`、禁用 WebGL）：标题仍显铜环实体；进入游戏世界失败 → `forceUiButtons` 立即切 `data-ui-mode=buttons`，HUD / 底栏 7 项回来，`meta.settings.uiButtons` 仍 false；截图 `69-fallback-auto-scene.png`。`qa:fallback` 9 / 9、3 张截图。
- **QA**：`qa-scene` 49 / 49、12 张截图 `57–68`（新增 66–68），新增 7 项：焦点 2、听风滩 3、守夜 1、留馆 1；`qa` 140 / 140；tests 49；playtest 8；截图 69。
- **边界**：来笺正文 / 落笔结果仍是纸面；听风滩 / 留馆 / 守夜动作以纸面实体按钮承载（原生 button + data-entity，不是 3D 实物）；无 2D 实体世界 fallback。


---

### 18. v1.8 世界视野更开阔（2026-12-24）

**动机**：用户反馈世界场景略拥挤，建筑与树等遮挡严重——「可以变大一些 / 视野更开阔一些」。只改呈现，不改数值、规则、存档。

- **默认镜头**：`worldStage` 的 `DEFAULT_ELEV` `.45 → .61`、`DEFAULT_DIST` `19 → 21.5`（桌面）；窄屏 `.5 → .64` / `23 → 25.5`；滚轮缩放上限 `27.5 → 32`。`goToLocation` 保持只改 yaw、elev 回到默认；`resetToSpawn` 复位到新默认。结果：更俯看的鸟瞰，岛与海留白更足，前景树不再把建筑压在同一层。
- **植被**：`buildHeart` 潮心树冠各团 `×0.84`；`buildGarden` 浮根老树冠 `×0.82` 且树整体左移 0.7；随机树 `18 → 13`，生成 margin 1.35 → 1.75、间距 3.6 → 4.2、`h 2.5–4.1 → 2.3–3.6`、`r 1.05–1.65 → .95–1.45`；灌木 36 → 28、草叶 560 → 470、花 150 → 120。仍保留 18→13 的随机树与两棵地标树，只是让开前景。
- **望潮台**：`LOCATIONS.terrace` 从 `(0,-10.7)` 移到 `(-3.4,-11.0)`，`arrive` `(-3.4,-8.35)`；路径 branch、图钉、anchor 随 LOCATIONS 自动更新。现在从默认视角可见台面与栏杆，而不只一个牌浮在树前；仍是岛最北端。
- **QA**：`qa-scene` 新增 1 项 `世界取景：dist ≥ 21 / elev ≥ 0.58，8 木牌全可见` → 50 / 50；旧 `qa` 140 / 140、`qa:fallback` 9 / 9；`npm test` 49、`playtest` 8；截图仍 69（`03-island-day` / `58-world-scene` 等随 QA 重拍）。


---

### 19. v1.9 岛的实际占地铺开（2026-12-24）

**动机**：v1.8 只是镜头 + 植被让位；用户接着要求「继续把岛的实际占地铺开」。本轮把 **岛面与建筑间距真正放大**（×1.16，面积约 +35%），并让路径 / 码头 / 寻路 / 取景 / QA 一起跟上。无数值、规则、存档变化。

- **content/world.js**：新增 `LAYOUT_SCALE = 1.16`；`ISLAND_BOUNDS = { rx: 21.1, rz: 16.5, centerX: 0, centerZ: .2 }`；6 扇外圈潮窗 `x/z/arrive` 绕 `(0,.2)` 外扩（潮心馆在中心不动）；`SPAWN.z 11.2 → 13.0`；`DOCK 8.0/13.66`（boat 11.37/15.05）；6 张游页坐标同比例外扩（`loose-dock 3.94,12.15` 等）。
- **worldArt.js**：入口石径 `[0,13.2 → … → 0,5.45]`、码头岔路 `[2.2,11.37 → … → 8.4,13.45]` 重排；`buildDockAndWaterfall` 整个 group ×1.16（码头 / 桥 / 听澜号 / 小摊 / 潮瀑一起外移）；风铃塔 `(8.35,-10.79)`；水塘障碍 / 蕉叶 / 植被取水边界跟随；随机树 / 灌 / 草 / 花随 `ISLAND_BOUNDS` 铺满新岛面。
- **worldStage.js**：`GARDEN_LOC` / `EXTRA_SOLIDS`（pond 由 garden loc 计算、stall & wind-tower ×1.16）更新；A* 网格从写死 `GB minX -17.3 / minZ -13.2 / cols 57 / rows 43` 改为由 `ISLAND_BOUNDS` 推算（`GRID_PAD .9`，约 66×51 格）；建筑碰撞半径仍按原建筑尺寸（不缩放）。`getDebug()` 加 `bounds` / `layoutScale` 供 QA。
- **取景**：v1.8 的 21.5/.61 不足以容纳 1.16× 岛面 → 桌面 `25.5 / .63`、窄屏 `29.5 / .66`；滚轮上限仍 32；`resetToSpawn` / 翻窗口 / 传送均用新默认。
- **QA**：`qa-scene` 取景断言升级为 `bounds.rx≥21 && rz≥16.4 && layoutScale===1.16 && dist≥25 && elev≥.62`（仍 50 / 50，12 张）；旧 `qa` 的 `teleportPoint(3.4,10.5)` 改为 `(3.94,12.15)` → 140 / 140；`qa:fallback` 9 / 9；tests 49；playtest 8；截图 69（`03-island-day` / `58-world-scene` 等重拍）。
- **边界**：这是几何坐标 / 路径 / 寻路层的改变；建筑与树本身大小未放大（只把间距铺开），中央广场 / 环线半径不变（留白更多在环外）。若后续还想更松，可再调 `LAYOUT_SCALE` 与 `DEFAULT_DIST` 比例。


---

### 20. v1.10 岛顶草地 / 沙地半透明 + 荷叶托底（2026-12-24）

**动机**：用户反馈「给架在荷叶上的地面加点半透明，这样看起来才不像悬空的」，并确认目标为「岛顶整块草地与沙地」。只改呈现，不改规则 / 数值 / 存档。

- **半透明地面**：`buildTerrain().topMat` 由不透明 `MeshStandardMaterial` → `transparent: true, opacity: 0.84, depthWrite: false`，`top.renderOrder = -1`；仍保留原 vertex color 的草 / 沙渐变、`receiveShadow`。
- **荷叶托底（leafBed）**：在 `y=-0.155` 铺 `CircleGeometry(1, 96)`，按岛面椭圆 `rx*1.022 / rz*1.022` 放大（岛缘露出约 2.2% 的叶盘围边，含一侧小缺口）；1024² Canvas 贴图：中心深青绿→边缘浅绿，18 条放射叶脉 + 4 圈同心叶脉 + 叶缘线。**托底材质不透明**（不使用 alpha/透明排序）——因为实测三层透明（top / leafBed / glass）会按 renderOrder 排序把叶盘盖在草地上；改为不透明 opaque 先画，透明 top 后画，才能得到 0.84 草色 + 0.16 叶脉的正确混合。叶脉只在草地 / 沙地露出，不会盖住建筑或树。
- **路径防穿帮**：`paths` group `position.y = 0.04`（原广场 0.012 / 路径 0.032–0.045，而地形有 ±0.035 噪声；不抬的话透明地面会偶尔顶穿广场，在中央广场看到叶脉）。抬 4cm 后 plaza / 石径 / 落脚石都稳稳盖住，不参与碰撞。
- **可诊断**：`worldStage.getDebug().ground = { topAlpha, topTransparent, leafBed, leafBedOpaque, pathLift }`；`buildTerrain` 返回 `leafBed`。
- **QA**：`qa-scene` 增 1 项半透明地面断言 → **51 / 51**、12 张截图（`58-world-scene` / `03-island-day` 等重拍，`09-garden` 等）；旧 `qa` 140 / 140；`qa:fallback` 9 / 9；tests 49；playtest 8；截图 69。视觉上：草地 / 沙地透出叶脉、岛缘有一圈半透明感的叶盘边（实际是叶盘不透明 + 地面半透明叠加）。
- **边界**：叶盘只做视觉，不是新的可走地形 / 碰撞；夜间 / 不可行走区域不变。若要更「透」，调 `topMat.opacity`（0.80–0.90）即可；若要更明显叶缘，调 `leafBed.scale` 1.022。
