# 更新日志 · 栖澜 · 万卷潮

> 实验区项目自记；时间取东八区。世界与设计细节见 `README.md` 与 `docs/`。


## [1.10.0] - 2026-12-24 14:21 · 岛顶草地 / 沙地半透明：透出荷叶托底叶脉，不再像悬空实心板

### 变更

- **半透明岛顶**：`buildTerrain` 的 `topMat` → `transparent: true, opacity: 0.84, depthWrite: false`（`top.renderOrder=-1`）；草地 / 沙地保留原 vertex color 与 `receiveShadow`，让下层叶脉透出来。
- **荷叶托底**：岛面下 `y=-0.155` 铺 `leafBed`（`CircleGeometry`，按 `rx*1.022 / rz*1.022` 比岛面大 2.2%）；1024² canvas 贴图：中心深青绿→边缘浅绿，18 条放射叶脉 + 4 圈同心叶脉 + 叶缘线 + 小缺口；叶盘用不透明材质先于透明 top 绘制，避免透明排序盖住地面；岛缘露出叶盘围边。
- **步道防穿帮**：`paths` group `position.y = 0.04`，广场 / 石径 / 落脚石盖住 ±3.5cm 的岛面起伏；否则透明地面会偶尔顶穿广场露出叶脉。叶盘不参与碰撞 / 寻路。
- **可诊断**：`getDebug().ground = { topAlpha, topTransparent, leafBed, leafBedOpaque, pathLift }`。
- **QA**：`qa:scene` +1「岛顶半透明」→ **51 / 51**、12 张截图；旧 `qa` 140 / 140；`qa:fallback` 9 / 9；`npm test` 49 / 49；`playtest` 8 / 8；截图 **69 张**；`npm run check` 通过。
- 文档：README v1.10、design-notes §20、qa-report v1.10；`package.json` 1.9.0 → **1.10.0**。**不改数值、规则、8 馆运、三条主线、存档版本。**

## [1.9.0] - 2026-12-24 14:04 · 岛的实际占地铺开：×1.16 岛面、建筑外扩、路径 / 码头 / 寻路跟随

### 变更

- **岛面实际放大**：`ISLAND_BOUNDS rx 18.2 → 21.1`、`rz 14.2 → 16.5`（×1.16，面积约 +35%）；`LAYOUT_SCALE = 1.16`；地形 / 岸线 / 植被由新边界重新生成。
- **建筑外扩**：6 扇外圈潮窗 `x/z/arrive` 绕 `(0,.2)` 外扩 ×1.16（育才院 -12.99,4.84 / 织卷坊 12.53,5.3 / 账房 12.99,-6.99 / 缄默库 -12.99,-7.22 / 浮根圃 -10.9,10.18 / 望潮台 -3.94,-12.79）；潮心馆与中央广场不动。
- **配套跟随**：`SPAWN z 13.0`、`DOCK 8.0/13.66`（boat 11.37/15.05）；入口石径与码头岔路加长；码头 / 桥 / 听澜号 / 小摊 / 潮瀑整组 ×1.16；风铃塔 / 水塘 / 蕉叶 / 6 张游页 / 额外碰撞点外移；随机树草花随新岛面分布。
- **寻路网格**：`worldStage` A* 的写死边界（-17.3 / -13.2 / 17.3 / 12.9）改为由 `ISLAND_BOUNDS` 推算（`GRID_PAD .9`，约 66×51 格）；建筑碰撞半径不变；`goToLocation` / 木牌 / 图钉 / 走动照常。
- **取景再平衡**：默认桌面 `dist 25.5 / elev .63`、窄屏 `29.5 / .66`（v1.8 为 21.5/.61、25.5/.64）；滚轮上限 32；`getDebug()` 加 `bounds` / `layoutScale`。
- **QA**：`qa:scene` 取景断言升级为 `rx≥21 / rz≥16.4 / layoutScale 1.16 / dist≥25 / elev≥.62` → 50 / 50、12 张截图；旧 `qa` 的 `teleportPoint` 对齐新「码头一角」`3.94,12.15` → 140 / 140；`qa:fallback` 9 / 9；`npm test` 49 / 49；`playtest` 8 / 8；截图 **69 张**；`npm run check` 通过。
- 文档：README v1.9、design-notes §19、qa-report v1.9；`package.json` 1.8.0 → **1.9.0**。**不改数值、规则、8 馆运、三条主线、存档版本。**

## [1.8.0] - 2026-12-24 13:54 · 世界视野更开阔：默认取景退后抬高、植被修剪、望潮台侧移

### 变更

- **默认镜头**（`worldStage`）：桌面 `dist 19 → 21.5` / `elev .45 → .61`，窄屏 `23 → 25.5` / `.5 → .64`；滚轮缩放上限 `27.5 → 32`；`goToLocation` 保持只改 yaw、elev 回默认；`resetToSpawn` 复位新默认。更高更远的鸟瞰让建筑与树不再叠在一个平面。
- **植被减遮挡**（`worldArt`）：潮心树冠 `×0.84`、浮根老树冠 `×0.82` 且左移 0.7；随机树 `18 → 13` 棵、边距 `1.35 → 1.75`、树距 `3.6 → 4.2`、体量 `h 2.3–3.6 / r .95–1.45`；灌木 `36 → 28`、草叶 `560 → 470`、花 `150 → 120`。地标树保留，只是让开前景。
- **望潮台**（`LOCATIONS.terrace`）：`(0,-10.7) → (-3.4,-11.0)`，`arrive (-3.4,-8.35)`；从潮心树正后方挪开，主视角能看见台面与栏杆；路径 / 图钉 / 案头锚点随 LOCATIONS 自动更新；仍是岛最北端。
- **QA**：`qa:scene` 增 1 项「世界取景：dist ≥ 21 / elev ≥ 0.58 且 8 木牌可见」→ **50 / 50**；旧 `qa` 140 / 140、`qa:fallback` 9 / 9、`npm test` 49 / 49、`playtest` 8 / 8；截图仍 **69 张**（`03-island-day` / `58-world-scene` 等随 QA 重拍）；`npm run check` 通过。
- 文档：README v1.8、design-notes §18、qa-report v1.8；`package.json` 1.7.0 → **1.8.0**。**不改数值、规则、8 馆运、三条主线、存档版本。**

## [1.7.0] - 2026-12-24 13:44 · 场景收尾：听风滩 / 留馆 / 守夜实体化、焦点无障碍与 WebGL 自动回退 QA

### 新增

- **听风滩 scene 变体**：`shoreScreenHTML(state, meta, { activeId, scene: isSceneMode() })`；`shore-spot` / `shore-now-chip` 改 `data-entity` + `data-act`；观察镜（`shore-observe`）、照护叶（`shore-care`）、回岸石阶（`shore-back`）为 `.scene-paper-act` 实体；scene 下 0 `.btn`；`?ui=buttons` 保留旧按钮。
- **留馆 / 守夜**：整屏「回到案前 / 听树 / 回到灯下」scene 下为 `.scene-paper-act` 纸面实体（0 `.btn`），纳入场景 QA。
- **无障碍焦点**：`renderPanel` scene 分支给 `.sf-head h2` 设 `tabindex=-1` 并聚焦；动作后按 `data-key` 还原焦点到实体（如 `heart-track-stars`）；原生 `<button>` + `data-entity` 不依赖指针。
- **WebGL 自动回退 QA**：`qa-fallback` 第二程以默认 scene + 禁用 WebGL 启动；标题铜环实体仍在 → 进入游戏世界失败 → 自动 `forceUiButtons` / `data-ui-mode=buttons`，HUD 与七窗底栏 7 项回来，`meta.settings.uiButtons` 仍 `false`（不写偏好）；截图 `69-fallback-auto-scene.png`。
- **QA 计数**：`qa:scene` 42 → **49 / 49**、9 → **12 张截图（57–68）**（新增焦点 2、听风滩 3、守夜 1、留馆 1）；`qa:fallback` 6 → **9 / 9**、2 → **3 张截图（34/35/69）**；旧 `qa` 仍 140 / 140；`npm test` 49 / 49；`playtest` 8 / 8；截图 **69**。
- 文档：README v1.7、design-notes §17、qa-report v1.7（§2.3 / §2.5 补项）、06 号提案 §12.3 收尾；`package.json` 1.6.1 → **1.7.0**。

### 变更

- 只改呈现 / 交互层与 QA，**不改规则、数值、8 馆运、三条主线、存档版本**；`qa:fallback` 第二程验证的是既有 `forceUiButtons` 自动回退机制。

### Verification

- `npm run qa:scene` → **49 / 49**（12 张截图 `57–68`）；`npm run qa` → **140 / 140**；`npm run qa:fallback` → **9 / 9**（3 张截图）；`npm test` → 49 / 49；`npm run playtest` → 8 / 8；`npm run check` 通过；总截图 **69 张**，0 console error。

## [1.6.1] - 2026-12-24 13:21 · 信笺场景实体化：未拆的来信、回笺选项与纸面动作

### 新增

- **默认 scene 下 `activeEvent` 不再自动弹层**：潮钟暂歇，世界 / 场景上方浮出一封蜡封的**未拆来信**（`#scene-event-letter`、`data-entity="event-letter"`、`data-act="open-event-letter"`，标题显示来信名）；碰一碰才 `openEventModal()`；`applySceneEventLetter()` 在 modal / idle / shore / night-watch / 非 scene 时隐藏；旧 `?ui=buttons` 仍自动弹层。
- 回笺选项 `event-opt` 加 `data-entity="event-opt-*"`；落笔结果「收好这封笺」在 scene 下是 `.scene-paper-act`（`data-entity`，`.btn=0`）；收好后回执关闭 → 事件入账、来信实体消失、潮钟恢复。
- `qa-scene` 新增 4 项：第 2 潮来信（`advance(93)`）不弹层 + 来信实体可见；点来信开 3 选项；选「夜校的八把椅子」→ 结果纸面动作；收好 → 入账 / 实体消失 → **42 / 42**、9 张截图（57–65），新增 `65-event-letter-scene.png`。
- 文档：README / design-notes §16 / qa-report §2.5 / 06 号提案 §12.2 同步；`package.json` 1.6.0 → **1.6.1**。

### 变更

- `index.html` 增 `#scene-event-letter`；`main.js` 增 `applySceneEventLetter()` / `open-event-letter`，并在 `maybeOpenEvent` / `simTick` / `debugAdvance` / `afterModalClosed` / `exitIdle` 处按 scene 门控自动弹层；`elapsed` 等规则未变。
- 场景 QA 覆盖到未拆来信（仍不覆盖来笺正文 / 落笔结果纸面以外的全部分支、听风滩 / 留馆 / 守夜整屏）；来笺选项已实体标记，但听风滩 / 留馆 / 守夜仍待完全实体化。

### Verification

- `npm run qa:scene` → **42 / 42**、9 张截图；`npm run qa` → **140 / 140**（`?ui=buttons`）；`npm run qa:fallback` → 6 / 6；`npm test` → 49 / 49；`npm run playtest` → 8 / 8；截图 **65 张**；`npm run check` 通过。

## [1.6.0] - 2026-12-24 13:10 · 场景实体优先交互首程落地：默认 scene，按钮收进设置备选

### 新增

- **默认场景实体模式**：`body[data-ui-mode="scene"]`（默认 `meta.settings.uiButtons=false`）。标题不再显示按钮导航，改为**铜环 / 大书 / 铜册 / 木牌 / 风铃**；世界静默 HUD，只留潮钟/天气与一句提示；七窗木牌 + **听潮埠案头**牌（8 枚世界实体）；「设」印与小柜打设置。
- **七窗全屏近景** `src/ui/sceneViews.js`：潮心馆（3 石座 + 6 卷种石 + 3 读法签）、育才院（3 学徒 + 3 教法实体 + 答辩铃）、织卷坊（6 书签 + 3 书脊 + 3 装帧 + 受潮旧书）、青芷账房（3 阅览牌 + 3 用度壶 + 共筹/工单/借据）、缄默库（3 政策印 + 3 台机器 + 限位/轮休/日志）、浮根圃（3 口述石 + 下滩石阶 + 残页石臼 + 后园潮池 7 照料实体）、望潮台（大灯 / 铜册 / 长椅 / 夜灯石 / 船）。案头场景 10 件：图志、馆运簿、馆势碑、须知、便笺、风铃、听树、留馆、小柜、回标题。
- **实体交互层**：`[data-entity]` + `data-act` 统一走既有 ACTIONS；`app.scenePick` 管石座/学徒/书/机器选择；`app.sceneArmed` 管“举灯 / 盖灯罩”两步确认；`openPanel('desk')` 复用原面板/潮钟暂停。`tidePoolHTML(state,{scene:true})` / `pageScrollHTML(...,{scene})` / `collationHTML(...,{scene})` 的场景变体。图志页签作为书签（`data-entity`），补页 / 校书动作改为纸签实体控件。
- **设置 → 交互**：`meta.settings.uiButtons` 开关「显示界面按钮（备选）」，默认关；打开后原 HUD / 底栏 / 图钉 / 旧七窗面板按钮全部回来，实体仍可用；`?ui=buttons` 进入旧路径（旧 QA 用）；`meta.settings` 跨季保存。
- **到馆帖铜环**：scene 模式下 intro 按钮换成铜环实体（`data-entity="intro-ring"`）；`titleSceneHTML` 读档状态 / 声景开关。
- 新 QA `scripts/qa-scene.mjs`（`npm run qa:scene`）：**38 / 38**、8 张截图（57–64）、`docs/qa-scene-results.json`。覆盖标题 / 世界 / 设置开关 / 案头 / 图志补页 / 浮根圃潮池 / 七窗核心实体动作 / 校书 scene / 望潮夜举灯与结局 / 移动端。旧 `npm run qa` 仍 140 / 140（`?ui=buttons` 备选路径）；`qa:fallback` 6 / 6。

### 变更

- `index.html` 增 `#title-scene-layer`、`.scene-settings-seal`、`.scene-world-hint`；`views.js` 的 pins 改用 `data-entity`，并加 `world-pin-desk`（备选界面隐藏）；`worldArt.js` 加 `desk` 锚点；`main.js` 加 scene 渲染 / 实体点击派发 / 设置 / `scenePick` / `sceneArmed` 等。
- `package.json` 1.5.1 → **1.6.0**（新增 `qa:scene`）；`check-content` 增场景 QA 产物与截图 64 阈值。
- 文档：design-notes §16、README v1.6、qa-report 补场景 QA、`06-scene-first-interaction.md` 状态与实施回执；`SAVE_VERSION` 仍 1，不改数值、不改 8 馆运与三条主线规则。
- 阅读纸页（图志内文、馆运簿、到馆帖正文、来笺正文/落笔、结局纸面等）仍沿用原有纸面控件；scene 模式下用 `sceneifyLegacyActions` 把它们转成**纸面动作**（去 `.btn`、保留 `data-action` 与无障碍）；听风滩 / 留馆 / 守夜整屏也适用；望潮夜举灯 / 结局已纳入 scene QA。来笺选项与听风滩/留馆/守夜仍待完全实体化。

### Verification

- `npm test` → **49 / 49**；`npm run playtest` → **8 / 8**。
- `npm run qa` → **140 / 140**（`?ui=buttons` 备选界面路径）；`npm run qa:scene` → **38 / 38**；`npm run qa:fallback` → 6 / 6；截图 **64 张**（54 旧主流程 + 8 场景 + 2 fallback），0 console error。
- `npm run check` → 通过；首屏标题拖拽自动化曾出现一次时序 flake，重跑通过（见 qa-report 残余风险）。

## [1.5.1] - 2026-12-24 12:42 · 新增「回到场景里」场景实体优先交互提案

### 新增

- 新增 `docs/proposals/06-scene-first-interaction.md`（方向提案 v0.1，待拍板）：针对“交互过于 UI 化”，提出**默认所有交互从场景实体进入；现有 UI 按钮收进「设置 → 备选界面」，默认关闭、开启后恢复**。
- 内容：现状诊断（当前约 61 个唯一 `data-action`，另有 `data-page-*` / `data-collation-*` / `data-pool-action` 等）；三条原则与不做什么；**世界层 3D 浮岛 + 每窗全屏纸面近景**的混合场景模型；七种实体手势；标题 / 七窗 / 图志 8 页签 / 补页 / 校书 / 潮池 / 信笺 / 结局的**实体映射清单**；备选界面开关与三条例外（设置、文字输入、阅读纸页）；无障碍底线；Intent Registry / 场景实体层 / 状态绑定 / 双路径 QA 技术方案；S0–S4 分期与首刀建议（**浮根圃 + 后园潮池**）；硬 / 软验收、风险表与 6 个待拍板问题。
- README 文档索引加入入口；`package.json` 1.5.0 → **1.5.1**。纯方向提案，不改游戏代码、数值、存档或 QA；当前基线仍为 v1.5.0（B→A→D 已全部落地）。

**验证**：新增文档内部相对链接均可解析；`node tools/check_changelog.ts` 通过；无代码改动，未重跑 QA。

## [1.5.0] - 2026-12-23 13:22 · 主线 D《一池一世界》正式接入：浮根圃后园潮池

### 新增

- **《一池一世界》生态缸主线 D**：`src/content/tidePool.js`（5 环境 / 7 道照料 / 7 位邻居 / 条件 / 清洗 / 归档）、`src/ui/tidePool.js`（浮根圃「后园潮池」、望潮夜潮池卡、馆运簿《往季潮池》）、`src/sim/engine.js` 的 `tidePoolAct` / 换潮 / 入冬、`src/main.js` 的 `tide-pool` 行动与 `meta.tidePools` 归档。
- **规则**：每潮 2 次照料；水深 / 遮荫 / 礁石 / 海草 / 纸气 五环境；七位邻居（小钳、白扣、红碗、灰弦、小页、灯螺、纸蕨）条件合适自己来、变了可能走，`everMet` 记得来过；第 13 潮入冬；新一季重新积水。**没有数值奖励、无新货币、不改 8 馆运阈值。**
- 望潮夜新增潮池卡；馆运簿新增《往季潮池》；`meta.tidePools` 按 start 幂等（最近 24 季）；`state.tidePool` 旧档十二潮内补池、长潮旧档 null。
- `tests/tidePool.test.mjs` 4 项（总 49）；QA 新增 8 项（总 140）；新增截图 `56-tide-pool.png`（54 主流程 + 2 fallback = 56 张）。

### 变更

- `package.json` 1.4.0 → **1.5.0**；`SAVE_VERSION` 不变；`hydrateRun` 清洗 `tidePool`；`finishPhase` 增加 `advanceTidePoolForPhase`；`holdFinale` 兜底入冬。
- 文档：新增 `docs/proposals/05-tide-pool-design.md`；README / design-notes §15 / balance-notes §14 / world-bible / qa-report / 主线决策记录同步；**B → A → D 三条主线全部落地**。
- QA 的一处稳健性修正：校书「出牌」断言不再假设手牌一定 −1 / 灯油不升（遇「留白」等抽牌 / 回油牌也成立）。

### Verification

- `npm test` → **49 / 49**（新增 tidePool 4 项）；`npm run playtest` → **8 / 8**。
- `npm run qa` → **140 / 140**、54 张截图、0 console error；`npm run qa:fallback` → 6 / 6、2 张；共 **56 张截图**。
- QA 新增：潮池初始 / 添石→白扣来 / 让光→灰弦来红碗走 / 换潮回 2 / 望潮夜潮池卡与归档 / 馆运簿往季潮池 / 读档恢复 / 新季重新积水。
- `npm run check` → 通过；changelog → 8/8。

## [1.4.0] - 2026-12-23 13:11 · 主线 A《校书有灵》正式接入：图志第八页签「校书」

### 新增

- **《校书有灵》牌组构筑主线 A**：`src/content/collation.js`（3 条校书路 / 24 张校勘牌：8 起始 + 12 奖励 + 4 同席 / 6 卷 / 清洗 / 归档）、`src/ui/collation.js`、`src/ui/codex.js` 第 8 页签「校书」、`src/sim/engine.js` 的 `chooseCollationPath` / `startCollation` / `collationPlay` / `collationEndTurn` / `collationChooseReward`、`src/main.js` 的 `applyCollationAction` / `meta.collations` 归档 / 小柜入口。
- **规则**：一季六卷（1/3/5/7/9/11 潮开卷）；每卷 4 回合、每回合 3 灯油、5 手牌；点疑点设目标再出手牌；四种疑点（异文 / 讹 / 脱 / 衍）与清样加成；批注、存疑、守阙、灯油、抽牌、本场移出；清完疑点 → **定本**（+1 烛思）；四回合用完 → **存疑本**（不扣分）；结卷三选一领校勘牌，牌组跨卷 8 → 14 张；开卷前选同席（阿棠 / 阿栎 / 小满 / 听贝）。
- **记录**：望潮夜结局新增「这一季，你在灯下校了几卷」校书录；馆运簿新增《往季校书录》；`meta.collations` 按 start 幂等归档（最近 24 季）；新一季重新选路。
- `tests/collation.test.mjs` 7 项（总 45）；QA 新增 11 项（总 132）；新增截图 `53-collation-paths.png`、`54-collation-battle.png`、`55-collation-result.png`（53 主流程 + 2 fallback = 55 张）。

### 变更

- 图志 8 页签（新增「校书」）；小柜新增「校书 · 万卷图志」入口；howto 提到补页 / 校书；`package.json` 1.3.0 → **1.4.0**；`SAVE_VERSION` 仍为 1；`hydrateRun` 清洗 `collation`，旧档回退空校书录，坏进行中局丢弃。
- 主数值只增一处：定本 +1 烛思（每卷每季一次，最多 +6/季）；无新货币、不改 8 馆运阈值；`playtest` 8/8 不变。
- 文档：新增 `docs/proposals/04-collation-design.md`；README / design-notes §14 / balance-notes §13 / world-bible / qa-report / 主线决策记录同步。

### Verification

- `npm test` → **45 / 45**（新增 collation 7 项）；`npm run playtest` → **8 / 8**。
- `npm run qa` → **132 / 132**、53 张截图、0 console error；`npm run qa:fallback` → 6 / 6、2 张；共 **55 张截图**。
- QA 新增：8 页签 / 三路 / 选自然志 / 同席阿栎 / 开卷 / 出牌 / 定本 / 三选一领牌 / 读档恢复 / 结局校书录归档 / 馆运簿往季校书录 / 新季重置。
- `npm run check` → 通过；changelog → 8/8。

## [1.3.0] - 2026-12-23 12:52 · 主线 B《补页成图》正式接入：图志第七页签

### 新增

- **《补页成图》主线玩法 B**：`src/content/pageScroll.js`（10 套互文 / 40 张页袋 / 5×5 卷面 / 卷评 / 清洗 / 归档）、`src/ui/pageScroll.js`（图志补页、望潮夜卷面卡、馆运簿《往季卷面》）、`src/ui/codex.js` 第 7 页签「补页」与选牌 / 旋转 / 落页 / 留白交互、`src/sim/engine.js` 的 `pagePlace` / `pageLeaveBlank` / 换潮与结卷、`src/main.js` 状态写回 / `meta.pageScrolls` 归档 / toast。
- **规则**：一季 12 潮、每潮 2 墨、手中 3 张、5×5 卷面（中心卷心页）；边对边「接页」+1、全部邻边接上且 ≥2 邻居「合页」+2、页心成套「互文」+2/对（10 套）、余墨「留白」+2/墨；卷评四档；不新增货币、不写数值、不改 8 馆运阈值。
- **入口**：图志「补页」、案头「补页 · 万卷图志」卡、小柜「补页」；望潮夜结尾新增「这一季的补页卷面」卡；`meta.pageScrolls` 收进馆运簿《往季卷面》。新一季重新铺卷。
- `tests/pageScroll.test.mjs` 5 项（总 38）；QA 新增 10 项（总 121）；新增截图 `51-page-scroll.png`、`52-page-scroll-placed.png`（50 主流程 + 2 fallback = 52 张）。

### 变更

- 图志 6 → 7 页签（新增「补页」）；案头 / 小柜 / howto 加入口；`meta` 新增 `pageScrolls`（最近 24 卷）。
- `package.json` 1.2.3 → **1.3.0**；`SAVE_VERSION` 不变；`hydrateRun` 清洗 `pageScroll`——旧档缺页时十二潮内以当前潮起一卷，长潮旧档为 null，下一季再开。
- `docs/proposals/03-buye-design.md` 增加 v1.3 接入回执；`02-mainline-gameplay-directions.md` 记录 B 落地；README / design-notes §13 / balance-notes §12 / world-bible / qa-report 同步。
- 与原型差异：游戏内没有“结束本潮”，「留白 · 本潮不落页」只锁本潮落页、潮钟照走；余墨不按也会在换潮时自动留白。其余规则一致。

### Verification

- `npm test` → **42 / 42**（新增 pageScroll 5 项）；`npm run playtest` → **8 / 8**。
- `npm run qa` → **121 / 121**、50 张截图、0 console error；`npm run qa:fallback` → 6 / 6、2 张；共 **52 张截图**。
- 新增 QA：7 页签 / 25 格 / 3 手牌 / 2 墨 / 卷心页、选牌旋转 90°、落页互文计分、留白、换潮补牌、案头入口、结卷归档、馆运簿卷面、新季重置。
- `npm run check` → 通过；`node tools/check_changelog.ts` → 8/8。

## [1.2.3] - 2026-12-22 21:38 · 主线 B《补页成图》设计稿与可点击验证原型

### 新增

- 记录选型：**B《补页成图》先行验证 → A《校书有灵》再上牌组；D《一池一世界》作为第二主线；C / E 及其他小玩法保留为以后备选**（`docs/proposals/02-mainline-gameplay-directions.md` 顶部决策记录）。
- 新增 `docs/proposals/03-buye-design.md`（玩法设计稿 v0.1）：核心体验、5×5 卷面 / 十二潮 / 每潮两点墨 / 手牌 3 张 / 旋转 / 接页 / 合页 / 10 套互文 / 留白与卷评规则、页面与文案、新自然主义落点、接入现有图志与潮钟的状态草案、奖励建议、风险、验证门槛与待确认问题。
- 新增 `docs/prototypes/buye-prototype.html`：零依赖单文件可点击原型（5×5 卷面、中心卷心页、40 张页片、3 手牌、2 墨、旋转 / 落页 / 留白 / 合页 / 互文录 / 卷评 / 重开；R-016 系统 / 浅色 / 深色三态）；预览 `docs/prototypes/buye-preview.png`、`docs/prototypes/buye-finish.png`。
- 原型自测：DOM 点击选牌落页通过；固定种子自动走满 12 潮（落页 24/24、互文录 8/10、卷评「万卷潮生」、卷面分 82）；留白余墨转 2 留白 / 余韵 +4 并进入下一潮；390 px 无横向溢出；浅 / 深主题切换正常；`check_html_theme.ts` 通过。**真人试玩尚未进行**。

### 变更

- `package.json` 1.2.2 → **1.2.3**；README 文档索引加入 B 设计稿 / 原型 / 预览；未改主游戏代码、数值、存档、QA；`npm test` / QA 不适用本轮（纯设计 + 独立原型）。待你试玩反馈后，再按 §5 修订规则并决定是否接入图志（接入阶段约 8–12 人日）。

## [1.2.2] - 2026-12-22 21:16 · 新增主线玩法方向提案（五个候选待选型）

### 新增

- 新增 `docs/proposals/02-mainline-gameplay-directions.md`（方向决策稿 v0.1，约 1.2 万字符）：针对「框架已好、可玩性还不够」的问题，提出五个低实时操作、短局、匹配新自然主义与万卷馆世界观的主线玩法方向——
  **A《校书有灵》**（校勘牌组构筑，首推）、**B《补页成图》**（页片拼图 / 织图，稳推）、**C《错页疑云》**（轻推理校勘，内容向首推）、**D《一池一世界》**（潮池生态缸，第二主线）、**E《万卷茶席》**（茶会配对叙事，叙事备选）。
- 每个方向含：一局怎么玩、好玩在哪、如何接进现有七窗 / 潮汐 / 图志 / 学徒 / 机器 / 数值、代价与风险、首版 MVP；另附横向对比表、推荐排序、组合方案、纸面原型验证法与拍板选项。
- `README.md` 文档索引加入入口，并更新潮间带计划为 v1.1 + v1.2 已全部落地；`package.json` → `1.2.2`。
- 纯方向文档，不改任何游戏代码 / 数值 / 存档；待用户选型后再写详细设计稿与原型。

**验证**：`node tools/check_changelog.ts --file lab/worlds/qilan/CHANGELOG.md` 通过；新增文档无外链，相对链接 `../theory/new-naturalism.md` / `01-new-naturalism-improvement.md` 可解析；未运行 QA（无代码改动）。

## [1.2.1] - 2026-12-22 14:02 · v1.2 完成：机器年轮 · 余潮与守夜 · 残页回浆

### 新增

- **机器年轮 / 听贝的问题罐**：`src/content/robotYears.js`（3 台 × 2 页旧日志、5 个按潮次 1/4/6/9/11 听见的问题、机龄）；缄默库每张机器卡显示机龄 / 旧日志，可「让它轮休一潮」（该潮不工作；翻出新日志才 +1 馆心；每潮至多一台，下一潮自动回岗；封存不可）；旧日志随时可读，封存时也可读；新增「听贝的问题罐」列表。
- **收灯与余潮**：`state.afterglow`；望潮夜后「回到馆中 · 余下三潮」（HUD / 留馆显示 `余潮 n / 3`、逐潮递减、到 0 推「余潮已尽」便笺）；结局页与望潮台新增「收灯过冬」（`confirm-close-season` 确认 → 开新一季）、「守夜」。
- **守夜**：`#night-watch-screen` 全屏纯观看模式（星月、岛与树影、萤火；文案与「回到灯下」）；不推进潮钟、不产出、不弹提示；Esc / Tab 焦点陷阱；可从结局页、望潮台、小柜进入，随时退出。
- **残页回浆 / 旧书修补**：`state.mending`（新季残页 1、旧书 1；第 4/8 潮送残页上限 3、第 7/11 潮送旧书上限 2）；浮根圃「残页回浆」（−1 残页 −1 烛思 → +2 活页 +1 馆心）；织卷坊「旧书修补」（−1 旧书 −2 活页 −1 烛思 → +2 馆心 +1 公信）；均为可选小循环，不进资源栏。
- `tests/v12-extras.test.mjs` 4 项（总 33）；QA 新增 10 项（总 111），新增 `50-night-watch.png`（主流程 48 + fallback 2 = 50 张截图）。

### 变更

- `package.json` 1.2.0 → **1.2.1**；`SAVE_VERSION` 不变；`hydrateRun` 清洗 `robotRest` / `robotLogs` / `afterglow` / `mending`，旧档 `mending` 回退初始 1/1。
- `isRobotResting` 接入 `slotPreview` / `computeEffects`：轮休当期对应机器效果关闭，下潮恢复；不改 8 馆运阈值（`playtest` 8/8 不变）。
- 结局页主按钮改为「回到馆中 · 余下三潮」；「再守一季」→「收灯过冬」；留馆 / 望潮台 / 小柜加入守夜入口；`design-notes` §12.7、`balance-notes` §11、`qa-report`、`world-bible`、README、提案回执同步；v1.2 提案动作全部完成。

### Verification

- `npm test` → **33 / 33**（新增 v12-extras 4 项）。
- `npm run playtest` → **8 / 8**，与 v1.0.2 相同。
- `npm run qa` → **111 / 111**、49 张截图、0 console error；`npm run qa:fallback` → 6 / 6、2 张；共 **50 张截图**。
- `npm run check` → 通过；机器轮休 / 问题罐 / 两处修补 / 余潮 3→2 / 收灯确认 / 守夜均经 QA。

## [1.2.0] - 2026-12-22 13:47 · v1.2 第一程：潮心树四季 · 物候历 · 听树 · 岛脉

### 新增

- **潮心树四季**（`src/content/phenology.js`）：12 潮分四候——回芽候 1–3 / 润叶候 4–6 / 垂露候 7–9 / 眠根候 10–12（长潮停在眠根候）。每候有叶色、物候句与 3 句树语；没有新增任何数值、资源、状态字段或结局条件。
- **3D 树冠换季**：`worldArt.buildHeart` 暴露 6 种叶材质；`createWorldArt` 按 `phase` 给叶色 / 自发光做四档 tint（`PHENO_LEAF_TINTS`）；`worldStage.getDebug().pheno` 暴露 stage；其它灯光、雾、模型与产出不变。
- **HUD 物候**：顶部天气行加候名前缀（如「回芽候 · 薄雾初开」「眠根候 · …」）；长潮显示眠根候。
- **案头「岛历 · 四候」**：四格候卡（当前高亮）、本候一句、`听树` 按钮；`phenologyHTML(state)` 插在案头便笺后。
- **听树**：`treeWhisper(state)` + `.modal-tree-whisper` 弹层；本候 3 句树语按潮数轮换取 2 句，附本候 detail 与「树不评判」注记；可从案头或留馆 `.idle-listen` 打开。纯叙事，无增益。
- **岛脉 · 代谢一页**：`islandPulseHTML(state)` 插入馆势总览：潮心树 → 育才院 / 织卷坊 → 共阅 / 读者 → 青芷账房四节点 + 真实收支 / 藏卷 / 出师 / 在读课业 / 现银；只读，无按钮、无写入。
- `tests/phenology.test.mjs` 3 项（四候无空档 / 历与进度 / 树语无数字承诺）；QA 新增 5 项（101 项），截图 `49-tree-whisper.png`（总 49：主流程 47 + fallback 2）。

### 变更

- `package.json` 1.1.1 → **1.2.0**；`SAVE_VERSION` 仍为 1，无新存档字段 / 无迁移。
- `docs/design-notes.md` §12.6、`docs/balance-notes.md` §10、`docs/qa-report.md`、`docs/world-bible.md`、README、提案实施回执同步。
- 未实现、留待下一程：**机器年轮**（旧日志 / 问题罐 / 轮休）、**收灯与余潮**（3 潮余韵 + 守夜）、**残页回浆 / 旧书修补**。

### Verification

- `npm test` → **29 / 29**（新增 phenology 3 项）。
- `npm run playtest` → **8 / 8**，与 v1.0.2 相同。
- `npm run qa` → **101 / 101**、47 张截图、0 console error、0 console warning；`npm run qa:fallback` → 6 / 6、2 张；共 **49 张截图**。
- `npm run check` → 通过；3D 叶色 stage 0 / 3 与 HUD / 案头 / 听树 / 岛脉均经 QA 验证。

## [1.1.1] - 2026-12-22 13:42 · 听风滩美术精修：昼夜双景、邻居插画与潮滩细节

### 新增

- 新增 `src/ui/shoreArt.js`：听风滩纯手绘风 SVG 插画层（无外部图片 / 无新依赖）。重绘潮滩为多层次场景：远岛与潮心树一角、书舟与页鲼、石阶与提灯、藤壶礁石、两处潮池、海草芦苇、沙纹、脚印、贝壳、潮水线白沫、浮游光点与纸纹。
- **昼 / 夜双景**：午潮为金色午后，夜潮叠加月晕、星点、萤火与蓝调潮雾（CSS 夜色层），并隐藏白昼的太阳；天际、潮池与水线随夜色变冷。
- **7 枚独立插画**：小钳（招潮蟹）、白扣（藤壶）、红碗（海葵）、灰弦（候鸟）、小页（幼年页鲼）、湿页、海玻璃；复用于潮滩热点、手记卡与图志「滩上」，替换原先的汉字圆章。
- 轻动效：日照光晕呼吸、云层漂移、浪线轻摆、远页鲼起伏、白沫明灭、星 / 萤火闪烁；`prefers-reduced-motion` 下跟随全局禁用。
- 潮滩入口石阶、提灯与远景小岛让「低潮时从浮根圃下滩」的空间关系更清楚；午 / 夜各自只显示该潮可遇见的邻居，插画也随可用性隐藏（红碗 / 小页 / 海玻璃）。

### 变更

- 潮间带互动逻辑、数值、存档结构完全没有改动；只改 `src/ui/shore.js` 的呈现与 `src/styles.css` 的潮滩样式；`package.json` → `1.1.1`；`scripts/check-content.mjs` 纳入 `shoreArt.js`。
- `screenshots/42-shore.png`、`43-shore-observed.png`、`44-codex-shore.png`、`45-mobile-shore.png` 及同次 QA 产生的截图随新美术重拍。

### Verification

- `npm test` → **26 / 26**；`npm run playtest` → **8 / 8**。
- `npm run qa` → **96 / 96**、46 张截图、0 console error；`npm run qa:fallback` → **6 / 6**、2 张截图；共 48 张。
- `npm run check` → 通过；午潮 / 夜潮预览与移动端 390×844 目检通过。

## [1.1.0] - 2026-12-22 13:25 · 新自然主义 v1.1：潮间带、年轮与回声、轻潮、归返笺

### 新增

- **潮间带 · 听风滩**（纸面全屏潮滩，低潮限定）：午潮 / 夜潮从浮根圃石阶下滩；5 位非人邻居（小钳 / 白扣 / 红碗 / 灰弦 / 小页）+ 2 件潮水送来的东西；不捕捉、不投喂、不采集、不设完成度，只看、等、轻轻帮一下；12 页《潮间手记》入《万卷图志》第六页签「滩上」并跨季保留。每季第一眼看每位邻居 +1 烛思（上限 5），照护无数值；潮水涨起自动回岸；高潮入口禁用。
- **年轮与回声**：望潮夜后刻下年轮卡（从真实 flags / 学徒 / 藏卷 / 听风滩 / 结局生成）；可留一封给下一季的信（≤120 字，仅本机）；下一季开头弹出旧信并带入 1–2 条「旧物回声」；案头新增「回声」区；馆运簿新增「年轮与回声」；`meta.chronicle` / `meta.shore.notes` / `meta.returnNotes` 跨季保存。
- **轻潮模式 + 一页潮报**：HUD 一键收起资源与馆势，显示一行「岛况」，按钮变「看数字」；小柜也有开关，偏好存 `localStorage['qilan-light-tide-v1']`。每潮按真实前后差值生成三行「一页潮报」存 `state.tideReports`（最近 12 期）并进案头；真实相位切换 + 轻潮下以纸报 toast 出现。
- **归返笺**：结局页 6 选 1 现实小纸条；可选回写一句话进本机「归返簿」（≤80 字）；不打卡、不追踪、不推送；「换一张」可重选。
- **手边事去分母**：侧栏「手边事 0/4」→「案头便笺 · 想做就做，不急」；案头与馆势总览不再显示 `/ 4` 完成比例。
- 新模块：`src/content/shore.js`、`src/ui/shore.js`、`src/sim/chronicle.js`、`tests/chronicle.test.mjs`；测试工具 `scripts/check-content.mjs` 纳入新模块与 49 张截图。
- 新增 12 张截图（37–48），QA 覆盖潮间带 / 轻潮 / 年轮 / 归返笺 / 跨季；文档同步：`README.md`、`docs/design-notes.md` §12、`docs/balance-notes.md` §9、`docs/qa-report.md`、`docs/world-bible.md`、提案状态更新为「已落地」。

### 变更

- `package.json` 版本 `1.0.4` → `1.1.0`；`SAVE_VERSION` 不变，旧档自动补空字段（`shoreLog` / `tideReports` / `oldEchoes` / `meta.chronicle` / `meta.shore` / `meta.returnNotes`）。
- 不改 8 馆运阈值与原有数值；潮间带只影响每季最多 +5 烛思（见 `balance-notes` §9）。
- 图志页签 5 → 6（新增「滩上」）；案头新增「回声」「一页潮报」两区。

### Verification

- `npm test` → **26 / 26**（新增 `chronicle.test.mjs` 7 项）。
- `npm run playtest` → **8 / 8**，与 v1.0.2 相同。
- `npm run qa` → **96 / 96**、**46 张截图**、0 console error、0 console warning（v1.0.2 的 70 项上重写/更名 6 项、新增 26 项）。
- `npm run qa:fallback` → **6 / 6**、2 张截图；总截图 **48 张**（桌面 40 + 移动 6 + fallback 2）。
- `npm run check` → 通过（含 49 张截图存在性、新模块与 26 项单测）。

## [1.0.4] - 2026-12-22 12:55 · 新增新自然主义改进提案「潮间带计划」

### 新增

- 新增 `docs/proposals/01-new-naturalism-improvement.md`（v0.1，待评审，约 1.5 万字符）：以《新自然主义》七维量表自查栖澜（自评 17/28），提出三个设计线、八个动作、两批路线——v1.1「潮间带与年轮」（潮间带·听风滩、年轮与回声、轻潮模式 + 一页潮报、归返笺）与 v1.2「共生」（潮心树四季、收灯与余潮、机器年轮、代谢一页）；含数据接口、工作量粗估、玩家测试标准、风险与三项待拍板决策。
- `README.md` 文档索引加入提案入口；`package.json` 版本 → `1.0.4`。
- 仅提案文档与索引，不改任何运行时代码 / 玩法数值；待评审确认后再拆实现任务。

**验证**：`node tools/check_changelog.ts --file lab/worlds/qilan/CHANGELOG.md` 通过；新增提案相对链接 `../theory/new-naturalism.md` 可达；未运行 QA（无代码改动）。

## [1.0.3] - 2026-12-22 08:58 · 新增《新自然主义》游戏创作理论纲领

### 新增

- 新增不依附于单一游戏的世界观 / 方法论长文 `docs/theory/new-naturalism.md`（v0.1，约 4.9 万字符 / 3.4 万汉字，16 章 + 5 附录）：提出「新自然主义」——把自然过程与科技系统视为同一生命—技术连续体的游戏创作论；内容涵盖五条公理与十个「不是」、三重自然与「潮间带」、太阳朋克与 Frutiger Aero 之后的美学、从资源表到代谢链的机制设计、生态志叙事、界面与声景、与 AI 共生的「三缄」、花园式生产运维、七维成熟度量表、对《栖澜 · 万卷潮》的自省、未来游戏的十个种子、立项/原型/评审手册。
- 附录：25 条术语表、8 组立项/代谢/节律/共生/技术器官/回响/排期/评分模板、18 个反模式与 30 个自省问题、60 条札记、相邻思想河流与阅读线索。
- `README.md` 文档索引加入该理论文档入口；`package.json` 版本 → `1.0.3`。

**验证**：纯文档改动，无运行时代码变更；`node tools/check_changelog.ts --file lab/worlds/qilan/CHANGELOG.md` 通过；新文档无相对链接（0 外链）；README 链接路径存在；理论文档字数 48,965 字符 / 33,881 汉字。

## [1.0.2] - 2026-12-20 14:43 · 修复星球经向接缝与自转方向

### Fixed

- **星球南北经向接缝**：`buildPlanetSurface` 里的河流、湖泊、花粉与海面轻笔触跨过 x=0/W 时会被裁断；`buildPlanetClouds` 的 16 缕手绘卷云丝同样不环绕；云层 shader 还用 `fract(vUv.x + uCloudShift)` 采样，跨 1→0 时导数突变形成第二条 mip 缝。现在所有经向细节在 x±W 各重绘一份（河流不再把 x 夹在画布内），云层取样去掉 `fract()`（交给 `RepeatWrapping`），云贴图与地表随同球面自转；经向接缝消失。
- **星球自转方向**：`moveSpinDrag` 的 `step` 去掉负号——向右拖 → 星球/云层向右转（spin 增大）；惯性同向；轻点轻推同理。QA 断言改为验证方向（`dSpin > 0.25` 与惯性 `> 0.01`），不再用绝对值。
- 导出 `buildPlanetSurface` / `buildPlanetClouds` 供接缝度量与调试（纯函数，无运行时副作用）。

### Verification

- `npm run qa` → **70 / 70**，34 张主流程截图（`36-title-spun.png` 已更新为向右转后的无接缝画面），0 console error；`npm test` → 19 / 19；`npm run qa:fallback` → 6 / 6；`npm run check` → pass；合计 36 张截图。
- 经向接缝度量（浏览器内调用导出生成器）：地表纹理边界列差 / 相邻列平均差 = **0.27**（接缝比普通相邻像素更平滑）；云层贴图接缝预览（W−160..W−1 + 0..159）连续。
- 用 `titleStage.spinBy()` 在 6 个自转相位（0.88 / 1.8 / 2.7 / 3.6 / 4.5 / 5.4 rad）回看旧接缝角度与全周，未再见竖线。
- 方向：向右拖 150px，`spinAngle −2.30 → +0.24`（松手后惯性继续增至 +1.25）；`viewYaw` 保持 0。


## [1.0.1] - 2026-12-20 14:30 · 标题星球拖动自转与云层跟随

### Changed

- **标题页星球交互（参考 xirang 的轨道星球）**：在星球圆盘内按住左右拖动 → 绕星球倾角轴自转；松手按 4.8 rad/s 上限与 1.75/s 阻尼甩出惯性并缓缓回落；轻点（<6px、<450ms）给 0.85 rad/s 的轻推。只动自转相位，相机与倾角不动；拖星球以外空白处仍保留原「轻轻环视浮岛」的 yaw/pitch 拖动。（拖动方向符号在 v1.0.2 修正为跟手。）
- **云层基本跟随星球转动**：移除旧 `uCloudShift = t×0.0038` 的独立快漂，云层随球面与 spin 一起转，`uCloudShift` 只累计相对地表的极慢漂移（0.0006 UV/s，约 19°/90 秒）。
- 标题文字层指针行为：桌面整层透传给 canvas（按钮仍可点），手机 `.title-top` / `.title-hero` 保持可点可滚，星球露出的空域可触拖；`title-scene` 提示与 aria 文案更新为「按住星球拨转 · 云与陆一同转；空白处轻拖 · 环视浮岛」。
- `getInfo()` 新增 `spinAngle / spinInertia / cloudDrift / planetDragging`，并通过 `spinBy(radians)` 暴露自转相位（供测试与键盘扩展）。
- QA：`npm run qa` 新增 5 项断言（星球自转、云层相对漂移、拖星球不转整幅、松手惯性、空白环视）并新增 `screenshots/36-title-spun.png`。

### Verification

- `npm test` → 19 / 19 pass；`npm run playtest` → 8 / 8；`npm run qa` → **70 / 70 断言，34 张截图，0 console error**；`npm run qa:fallback` → 6 / 6，2 张截图；合计 36 张截图；`npm run check` → pass。
- 手机（390×844 @2x）用 CDP 触屏模拟实测：星球空域拖动 `spinAngle −2.3055 → −5.0585`，`viewYaw` 保持 0，`cloudDrift≈0.0013`；`.title-hero` 仍为可交互层。

## [1.0.0] - 2026-12-20 14:05 · 栖澜初版

**《栖澜 · 万卷潮》QILAN — THE PAGE TIDE** 首个完整可玩版本：一次成型、零依赖、零构建的 3D 活体图书馆星球。

### Added

- **标题页**：独立 Three.js 场景（青蓝星球 / 云带 / 字环 / 砚月 / 浮空万卷岛 / 潮心树 / 听风塔 / 飞瀑 / 书舟 / 页鲼 / 气泡），可拖拽环视；暖白排版；响应式；`prefers-reduced-motion` 与 CSS fallback；标题处可开《万卷图志》、馆运簿、入馆须知、声景、新局/续玩/另开新季。
- **浮岛 3D 世界**：程序化岛体、浮根、潮心树、七窗建筑、广场、地形植被、月光/晨光、页鲼、书舟、游页光环与角色（听风裔阿澄 + NPC）；WASD、拖拽、滚轮、点地 A* 寻路、数字键 1–7、图钉 / 底栏点击自动寻路 + 按目的地环绕取景；留馆环岛镜头。
- **完整玩法**：12 潮 × 90 秒；三股潮眼 × 六卷种 × 三读法；18 卷 × 三版本入藏；17 封潮笺（51 选项，含条件支线与 3 封出师答辩）；三位学徒 × 三学段 × 三教法；三台受控 AI × 三政策 × 限位器升级；共阅方案、用度、共筹、代工、借款 / 提前还款 / 自动扣还 / 违约；6 张游页；12 潮后望潮台「望潮夜」；8 个馆运结局 + 长潮续玩 + 学徒去向。
- **离线「潮息」**：潮钟停驻、事件不跳、课业不完成；按三股卷流折 0.6、8 潮等量封顶（约 20 分钟攒满）、≥45 秒弹《归馆笺》；只收活页 / 烛思 / 阅众。
- **内容**：《万卷图志》（8 章 40 条、人物志 11、卷灵 18、年表 9、口述 3、词条 41、星体数据 8、手绘风 SVG 地图）、世界圣经 / canon brief、完整事件与结局文本。
- **界面**：潮心馆 / 育才院 / 织卷坊 / 青芷账房 / 缄默库 / 浮根圃 / 望潮台 七套潮窗侧栏；馆势 HUD、潮钟、七窗底栏、图钉、互动提示、留馆 HUD、案头、总览、小柜、到馆帖、归馆笺、信笺与结果笺、图志、馆运簿、须知、确认弹窗、结局页。
- **视觉系统**：太阳朋克 × Frutiger Aero；水光玻璃、松石绿 / 暖金 / 纸白；系统宋体标题；完整 1440 / 760 / 390 响应式；移动端三行 HUD、底部抽屉、横向章签。
- **声音**：WebAudio 程序化环境声（title / roam / idle / night / ending mood）与点击 / 馆笺 / 翻页 / 钟声，必须用户手势开启；偏好持久化。
- **工程**：零依赖 ES Modules + vendored Three.js r187 + `serve.mjs` 静态服务器 + `run.sh`；`window.__QILAN__` 只读调试接口；`localStorage` 单槽存档 / meta / 声音偏好；存档清洗与坏档拒绝。
- **测试与文档**：19 项 `node:test`；8 条确定性策略通关（8/8 馆运）；无头 Chrome CDP 全流程 QA（66 项断言、33 张截图、0 console error）+ WebGL 禁用回退 QA（6 项断言、2 张截图、0 console error，合计 35 张）；`playtest.mjs` / `qa.mjs` / `qa-fallback.mjs` / `check-content.mjs` / `shot.mjs`；README、CHANGELOG、world-bible、canon-brief、design-notes、balance-notes、qa-report、qa-results.json。

### Changed（相对首版施工契约的学习与调整）

- 初始阅众 48 → **44**，初始卷贝 160 → **180**；随喜 / 季卡收入与成长数值改为最终版（见 `docs/balance-notes.md`）。
- 离线模型从「8 小时封顶挂机产出」改为 **潮息**：不推潮钟、不跳事件、不结课，仅三项资源，8 潮等量 / 0.6 折率 / 45 秒门槛。
- 8 馆运阈值、优先级与均值回落公式最终版；`endingSignals` 统一取整显示。
- 3D 镜头改为更高更远的第三人称，自动寻路按目的地环绕取景；心窗图钉锚点调整。
- 标题桌面文字层不再拦截 3D 拖拽；手机标题保持可滚动。
- `docs/build-contract.md` 文首加「历史契约」说明，旧数值以 `balance-notes` 与代码为准；`world-bible` / `canon-brief` 的初始数值与共阅公式同步更新。

### Fixed

- `#modal-root` 未初始化 `hidden` 导致真实点击被全屏截胡。
- `createWorldStage` 漏 `return initStage(...)` 导致世界静默降级。
- 标题字标折行、页脚出框；标题拖拽无效。
- 图钉相机矩阵未更新导致初始错位、心窗 / 望潮台图钉重叠；望潮台取景被树冠遮挡。
- 潮笺事件弹层缺 CSS（透明、叠字）；留馆 HUD 不可读与 `NOTE_LABELS` 未定义报错。
- 望潮台统计显示长浮点；移动端资源无标签；空槽读法按钮未禁用；面板双渲染丢焦点；无 WebGL 时 Three 会先打一条 error（改为预检 `getContext` 后静默降级）。
- 事件版权文案与育才院设定不一致；离线 QA 测试被 `pagehide` 覆盖的问题（QA 改用新文档预置脚本）。

### Verification

- `npm test` → **19 / 19 pass**；`npm run playtest` → **8 / 8 策略 / 8 结局**；`npm run qa` → **66 / 66 断言，33 张截图，0 console error / 0 warning**；`npm run qa:fallback` → **6 / 6 断言，2 张截图，0 console error**；`npm run check` → pass。
- 验收环境：macOS · Node v24.22.1 · Chrome 159.0.8154.108 Headless（SwiftShader）· 1440×900 与 390×844 @2x。
- 残余风险：Safari/Firefox、真机触屏、真实听感、低端 GPU FPS 未自动化/未实测；WebGL 回退只覆盖到进入游戏与七窗面板，未在回退模式跑完整一季。详见 `docs/qa-report.md` §5。

### Notes

- 本版本不涉及任何 Git 提交 / tag / 推送；工作区为 `lab/worlds/qilan/`（lab 为豁免区）。
- 不依赖任何远端资源或第三方运行库（除随附 Three.js r187，MIT）。
