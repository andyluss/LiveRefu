# 设计与工程笔记 · 栖澜为什么长这样

> v1.0.2 · 2026-12-20  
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
screenshots/            QA 生成的 34 张最终截图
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
