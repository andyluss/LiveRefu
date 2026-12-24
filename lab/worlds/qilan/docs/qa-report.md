# QA 验收报告 · v1.10.0

> 验收时间：v1.5 初验 2026-12-23；v1.6 / v1.7 场景实体补验 2026-12-24（Asia/Shanghai）  
> 环境：macOS（本机），Node **v24.22.1**，Google Chrome **159.0.8154.108** Headless（SwiftShader 软件 WebGL，`--enable-unsafe-swiftshader --force-color-profile=srgb`），DPR 1（桌面）/ DPR 2（移动端模拟）。  
> 原始证据：`docs/qa-results.json`（备选界面 140 项断言）、`docs/qa-scene-results.json`（默认场景实体 51 项断言）、`docs/qa-fallback-results.json`（WebGL 回退 9 项）、`screenshots/`（69 张最终截图）、`docs/balance-notes.md` §7（8 条通关策略）。

---

## 1. 结论

| 验收项 | 命令 | 结果 |
| --- | --- | --- |
| 内容 + 模拟 + 通关单测 | `npm test` | **49 / 49 通过**（content 7、sim 11、playtest 1、chronicle 7、phenology 3、v12-extras 4、pageScroll 5、collation 7、tidePool 4），0 fail |
| 8 馆运通关 | `npm run playtest` | **8 / 8 条策略命中目标结局，8 个不同馆运全部可达**；`holdFinale` 均成功 |
| 真实浏览器全流程（备选界面 `?ui=buttons`） | `npm run qa` | **140 / 140 项断言通过，54 张截图，0 console error，0 console warning**；`docs/qa-results.json` 已写入 |
| 默认场景实体全流程 | `npm run qa:scene` | **51 / 51 项断言通过，12 张截图（57–68），0 console error，0 console warning**；`docs/qa-scene-results.json` 已写入 |
| WebGL 禁用回退链 | `npm run qa:fallback` | **9 / 9 项断言通过，3 张截图，0 console error**（含默认 scene 自动回退）；`docs/qa-fallback-results.json` 已写入 |
| 内容/交付自检 | `npm run check` | 通过（详见 `scripts/check-content.mjs` 输出） |
| 语法 | `node --check` 全部 `src/**/*.js` | 通过 |
| 视觉验收 | 逐张目视 1440×900 与 390×844 关键截图 | 通过：标题、到馆帖、浮岛、五窗+两窗、信笺、图志（含补页）、留馆、结局、年轮、潮间带、归馆笺、归返笺、听树、移动端 |

> **没有在自动化中覆盖的部分**：Safari/Firefox、真机触屏、真实听感、低端 GPU 帧率；WebGL 回退只覆盖到进入游戏与七窗面板，未跑完整一季（见 §2.3 / §5）。v1.6 的场景 QA 覆盖到望潮夜举灯 / 结局；来笺、听风滩 / 留馆 / 守夜整屏仍由备选界面 QA 覆盖（并见 §2.5 边界）。

---

## 2. 自动化浏览器 QA（`scripts/qa.mjs`）

脚本自起 `serve.mjs`（端口 8846，可 `QILAN_QA_PORT` 覆盖）→ 新开无头 Chrome profile → CDP 真实鼠标/键盘 → 产出截图与 `docs/qa-results.json`。主要读状态走 `window.__QILAN__`，所有主路径操作都是真实点击/按键（`elementFromPoint` 命中检查），只有「跳到第 13 潮」「传送到某点」「模拟 1 小时离线」用了调试入口。

| 区段 | 断言数 | 覆盖内容 |
| --- | --- | --- |
| A 标题 / 图志 / 馆运簿 / 须知 | 15 | title 3D 出帧、无横向溢出、四项数字、星球自转（向右拖→向右转、云层跟随、松手惯性、空白环视）、标题图志 **8 页签**/8 章/切章只换正文、Esc 焦点归还、馆运簿 8 张 0 解锁、须知含潮息 |
| B 新局 / 到馆帖 / 浮岛 HUD | 8 | 到馆帖非可关闭、初始 36/18/44/180、世界 WebGL 正常未降级、7 图钉 + 7 底栏、潮钟/潮汐文案、空槽 + **案头便笺无分母**、潮钟推进、**回芽候 + 3D 叶色 stage 0** |
| C 潮心馆 / 走动 / 图志 | 19 | 面板打开潮钟暂歇 + 图钉隐藏、选卷种后读法按钮启用、第三槽 stars/close、**案头便笺换成下一件小事且不催分母**、关面板续走、WASD 实际位移、游戏内图志、面板关闭焦点、**补页 8 页签 / 25 格卷面 / 卷心页 / 3 手牌 / 2 墨**、**选牌旋转 90°**、**落页 + 互文入录计分**、**留白 1 墨 → 留白 + 余韵 2**、**校书 8 页签 / 三条路 / 选自然志 / 同席阿栎 / 开卷 5 手牌 3 灯油 3 疑点 / 出牌 / 自动定本 / 三选一领牌** |
| D 育才院 / 织卷坊 / 账房 / 缄默库 / 浮根圃 | 19 | 阿棠田野开课 −8 页 + 90s 任务、共读版入藏《潮间带手记》、共筹 +55/信 −1、代工、共阅方案、借款 +120 到期 140、提前还清、砚龟 1→2、政策共驾↔三缄、3 段口述、**浮根圃新增潮间带下滩入口**、**旧书修补 / 残页回浆成本与收益**、**问题罐**、**砚龟轮休 + 旧日志**、**后园潮池 7 邻居 / 7 照料 / 初始 2 位在池边**、**添石 → 白扣来**、**让光 → 灰弦来红碗走 / 照料用完按钮禁用** |
| E 游页 / 潮笺 / 案头 / 总览 / 小柜 / 声景 | 15 | 靠近游页提示、按 E 拾取 loose-dock、advance 触发夜校来信、3 选项、结果笺 chips、事件入账、**案头案头便笺 + 回声 + 一页潮报 + 手记**、总览 3 心弦+多栏、**岛脉 · 代谢一页 4 节点**、小柜含轻潮开关 + 暂停 + **补页入口**、声景 HUD 手势开/关、**补页换潮：第 2 潮 / 墨 2 / 手牌 3 / 留白保留**、**案头补页入口直开图志「补页」**、**潮池随潮换水（第 2 潮 / 照料回 2 / 邻居仍在）** |
| F 留馆 / 望潮夜 / 结局 / 续守 | 22 | 留馆隐藏 HUD + 潮钟照常走、退出留馆、第 13 潮望潮台可主持、确认弹窗、结局页标题/8 统计/3 去向/按钮、**年轮卡、给下一季的信、归返笺 3 选 1、回写归返簿、馆运簿年轮与回声**、馆运簿 1/8 解锁、**结局页收灯 / 守夜按钮、收灯确认弹层**、`continueAfterEnding` 回长潮 phase 13 + **afterglow 3 / 余潮 3 / 3**、**补页卷面结卷归档（meta.pageScrolls + 结局页卷面卡）**、**馆运簿《往季卷面》**、**望潮夜校书录 + meta.collations**、**馆运簿《往季校书录》**、**望潮夜潮池卡 + meta.tidePools**、**馆运簿《往季潮池》** |
| F2 轻潮 / 一页潮报 / 守夜 | 6 | HUD 资源收起 / 岛况一行 / 按钮「看数字」、案头存真实潮报、退出轻潮资源回来、**长潮眠根候 / 3D pheno 3**、**守夜不推进潮钟 + 退回游戏** |
| F3 潮间带 · 听风滩 | 10 | 高潮入口禁用、低潮入口可用、全屏纸面潮滩（夜潮 4 项）、看「白扣」+1 页手记与 +1 烛思（且只一次）、第二眼不给烛思、看「小页」+ 照护按钮、照护只留 cared、**潮水涨起自动回岸**、**余潮 3→2**、图志「滩上」3 页已开 / 2 邻居解锁 / 无完成度分母 |
| G 刷新续玩 / 离线潮息 / 移动端 | 13 | reload 后主按钮「续守上一潮」、恢复第三槽+已入藏卷、**读档恢复校书进度（自然志 / 卷一定本 / 牌组 9 张）**、**读档恢复潮池（礁石 2 / 遮荫 1 / 来过 4 位）**、离线 1h 归馆笺、潮息封顶 8 潮等量文案、移动端标题/游戏/**潮间带**/面板/图志（8 页签）/小柜无横向溢出、资源文字标签可见、图钉隐藏、底栏 7 项 |
| G2 跨季年轮 | 10 | 新一季开头上一季的信自动出现（可跳过）、旧物回声来自上一季结局/旗标、新一季潮报归零、案头保留信与旧物回声、**案头岛历四候 + 听树**、潮间带手记 / 年轮跨季保留，新一季图志「滩上」仍能读；**新一季补页重新铺开（3 手牌 / 2 墨 / 0 落页 / 未结卷）**、**新一季校书重新开始（未选路 / 空牌组）**、**新一季潮池重新积水（往季潮池保留 1 池）** |
| H 稳定性 | 3 | 全程 console error / exception = 0、馆运簿跨周目保留、**v1.1 跨周目数据已落盘（年轮 / 手记 / 归返笺 / 馆运）** |
| **合计** | **140** | v1.0.2 的 70 项 → v1.1 的 96 项（重写/更名 6、新增 26）→ v1.2 第一程 +5 → v1.2 完成 +10 → v1.3 补页成图 +10 → v1.4 校书有灵 +11 → v1.5 一池一世界 +8；另回退 QA 9 项 |


### 2.1 截图索引（`screenshots/`，69 张）

**桌面 1440×900（59 张）**：`01-title` · `02-intro` · `03-island-day` · `04-heart-panel` · `05-academy` · `06-atelier` · `07-ledger` · `08-quiet-vault` · `09-garden` · `10-terrace` · `11-event-letter` · `12-codex` · `13-idle` · `14-ending` · `19-return` · `36-title-spun` · `20-codex-title` · `21-ending-gallery-empty` · `22-howto` · `23-heart-filled` · `24-event-result` · `25-desk` · `26-overview` · `27-menu` · `28-confirm-finale` · `29-ending-mid` · `30-ending-bottom` · `31-ending-gallery-after` · `32-long-tide` · `37-ending-yearring` · `38-return-notes` · `39-ending-chronicle` · `40-light-tide` · `41-tide-report` · `42-shore` · `43-shore-observed` · `44-codex-shore` · `46-old-letter` · `47-new-season-echoes` · `48-gallery-chronicle` · `49-tree-whisper` · `50-night-watch` · `51-page-scroll` · `52-page-scroll-placed` · `53-collation-paths` · `54-collation-battle` · `55-collation-result` · `56-tide-pool` · `57-title-scene` · `58-world-scene` · `59-desk-scene` · `60-codex-pages-scene` · `61-garden-scene` · `62-collation-scene` · `64-ending-scene` · `65-event-letter-scene` · `66-shore-scene` · `67-night-watch-scene` · `68-idle-scene`
**移动端 390×844 @2x（7 张）**：`15-mobile-title` · `16-mobile-game` · `17-mobile-panel` · `18-mobile-codex` · `33-mobile-menu` · `45-mobile-shore` · `63-mobile-scene`
**WebGL 禁用回退 1440×900（3 张）**：`34-fallback-title` · `35-fallback-game` · `69-fallback-auto-scene`

v1.6/v1.7 新截图 57–69：标题 scene（默认 scene / 铜环），世界 scene（静默 HUD / 木牌 / 案头），案头场景（10 件实体），补页 scene，浮根圃 + 后园潮池 scene，校书 scene，望潮夜结局 scene，未拆来信实体 scene，听风滩 scene，守夜 scene，留馆 scene，移动端 scene，WebGL 自动回退 scene。

逐张目视检查过：标题排版无换行溢出/无字体裁切、星球与浮岛是首屏主角；七窗侧栏信息层级与滚动正常；信笺/结果/图志/结局排版无重叠；留馆中心卡可读；手机端无横向滚动条、底栏七项完整、面板为底部抽屉；回退模式 CSS 星球/浮岛可接受，七窗底栏与潮心馆可操作。

### 2.2 v1.1 新自然主义新增覆盖（26 项）

- **潮间带 · 听风滩**：高低潮门槛、夜潮四项、观察两段手记、+1 烛思且只给一次、照护不记数值、潮水涨起自动回岸、图志「滩上」无完成度分母；移动端 390×844 无横向溢出。
- **年轮与回声**：结局页年轮卡 / 信 / 归返笺；信与回写落 `meta.chronicle` / `meta.returnNotes`；馆运簿显示 1 圈年轮 + 信 + 归返笺；新一季自动弹旧信、旧物回声来自上一季、案头「回声」；手记与年轮跨季保留。
- **轻潮模式 + 一页潮报**：HUD 资源收起 / 岛况可见 / 按钮变「看数字」；退出后恢复；案头潮报来自真实差值。
- **文案去分母**：侧栏「手边事 0/4」→「案头便笺」；案头与总览去 `/ 4`；初始/完成态各一条断言。
- **数据落盘**：`meta.chronicle=1`、`meta.shore.notes=3`、`meta.returnNotes=1`；旧档 hydrate 清洗由单测覆盖。
- 以上均由真实点击 / 键盘完成（`advance` / `setPhase` 仅用于跳潮与制造低潮），0 console error。



**v1.2 第一程新增（5 项）**：`回芽候` 写入 HUD 天气 + 3D 世界 `pheno=0`；馆势总览「岛脉 · 代谢一页」4 个节点 + 真实收支；长潮进入 `眠根候` / `pheno=3`；新一季案头「岛历 · 四候」四格、回芽候高亮；「听树」弹层读到回芽候两句树语 + 「树不评判」注记。另：`49-tree-whisper.png` 为新增截图，`47-new-season-echoes.png` 随岛历加入重拍。


**v1.5 一池一世界新增（8 项）**：后园潮池 7 邻居 / 7 照料 / 初始 2 位在池边；添石 → 白扣自己来（礁石 2 / 照料 1 / 来过 3 位）；让光 → 灰弦来、红碗走（遮荫 1 / 照料 0 / 来过 4 位 / 按钮禁用）；潮池随潮换水（第 2 潮 / 照料回 2 / 邻居仍在）；望潮夜潮池卡 + `meta.tidePools`；馆运簿《往季潮池》；读档恢复潮池；新一季潮池重新积水。新增截图 `56-tide-pool.png`。

**v1.4 校书有灵新增（11 项）**：图志「校书」8 页签 / 三条校书路 / 各 8 张起手；选自然志路（牌组 8 张 / 6 卷 / 4 同席 / 第 1 卷可开）；同席选阿栎；开卷第 1 / 4 回合、3 灯油、5 手牌、3 疑点；出牌手牌 −1 / 灯油结算 / 日志与疑点更新；简单策略走完卷一得**定本**（3/3 疑点、3 张奖励牌、烛思 +1）；三选一领牌后牌组 9 张 / 卷一定本入校书录 / 回到卷宗；读档恢复校书进度；望潮夜校书录与 `meta.collations`；馆运簿《往季校书录》；新一季校书重新开始。新增截图 `53-collation-paths.png`、`54-collation-battle.png`、`55-collation-result.png`。

**v1.3 补页成图新增（10 项）**：图志「补页」8 页签 / 25 格卷面 / 3 手牌 / 2 墨 / 卷心页；选牌高亮并旋转 90°；落页墨 2→1 + 互文入录计分；留白 1 墨 → 留白 1 + 余韵 2；补页随潮换页（第 2 潮 / 墨 2 / 手牌 3 / 留白保留）；案头补页入口直开图志「补页」；小柜补页入口；望潮夜卷面结卷归档（`meta.pageScrolls` + 结局页卷面卡）；馆运簿《往季卷面》；新一季补页重新铺开。新增截图 `51-page-scroll.png`、`52-page-scroll-placed.png`。

**v1.2 完成新增（10 项）**：旧书修补成本 / 收益（−2页 −1思 → +2心 +1信）、残页回浆（−1思 → +2页 +1心）、听贝问题罐第 1 潮 1 问、砚龟轮休 +1 馆心 / yan-1 解锁 / 卡片写「轮休中」、结局页「余下三潮 / 收灯过冬 / 守夜」按钮、收灯确认弹层（取消）、`continueAfterEnding` 后 `afterglow=3` 且 HUD「余潮 3 / 3」、守夜不推进潮钟、守夜退出回游戏、潮水回岸后余潮 3→2。新增截图 `50-night-watch.png`。

### 2.3 WebGL 禁用回退 QA（`scripts/qa-fallback.mjs`）

通过 `Page.addScriptToEvaluateOnNewDocument` 在页面脚本前覆盖 `HTMLCanvasElement.prototype.getContext`，让所有 webgl 上下文返回 `null`，然后重跑入口：

| 检查 | 结果 |
| --- | --- |
| 标题仍显示 CSS 场景（`#title-fallback`、`no-title-webgl`、`titleInfo.ok=false`） | ✓ |
| 启动幕退场；标题主按钮/导航可点 | ✓ |
| 无 WebGL 仍能开新局并弹到馆帖（`worldFailed=true`） | ✓ |
| CSS 浮岛 fallback 可见；七窗底栏 7 项完整 | ✓ |
| 回退模式下潮心馆侧栏照常打开（3 张潮眼卡） | ✓ |
| 第二程：默认 scene + WebGL 被禁：标题铜环实体在、旧标题导航隐藏 | ✓ |
| 进入游戏时世界失败 → 自动临时切 `data-ui-mode=buttons`，HUD 与七窗底栏 7 项回来 | ✓ |
| 自动回退不写偏好：`meta.settings.uiButtons` 仍为 `false` | ✓ |
| console error = 0（降级 warning 2 条，不阻断） | ✓ |

截图：`34-fallback-title.png`、`35-fallback-game.png`、`69-fallback-auto-scene.png`；机器结果：`docs/qa-fallback-results.json`。

---

### 2.5 v1.6–v1.10 场景实体优先 QA（`scripts/qa-scene.mjs`，51 项）

独立 profile、独立端口 8847、默认 URL（不带 `?ui=buttons`）——**默认就是 scene 模式**。51 项断言全部真实点击 / 键盘，截图 12 张 `57–68`：

- **标题**（3）：`data-ui-mode=scene`、旧导航 / 标题按钮隐藏；铜环 / 书 / 铜册 / 木牌 / 风铃 5 实体；无可见 `.btn`；大书开图志 8 书签 / 8 章 / 无 `.btn`；铜环进新季到馆帖，帖上铜环为实体。
- **世界 + 设置**（10，含焦点 / 取景 / 半透明岛面）：静默 HUD、8 枚木牌 / 案头牌、无可见 `.btn` / `data-action`；「设」打开设置；打开「显示界面按钮（备选）」→ `data-ui-mode=buttons` + 原 HUD / 底栏回来；再关 → scene；案头 10 实体；无 `.btn`。**焦点**：打开近景后 `document.activeElement` 是 `.sf-head h2`（`tabindex=-1`）。**取景 / 占地**：`worldInfo.bounds` rx 21.1 / rz 16.5（×1.16，面积约 +35%）、`layoutScale=1.16`、`dist ≥ 25 / elev ≥ 0.62`，8 木牌仍全可见（v1.8 镜头与植被；v1.9 岛面 / 建筑 / 路径 / 码头 / 寻路外扩）。**半透明岛面**：`worldInfo.ground` 断言 `topAlpha < 1 && ≥ .8`、`topTransparent`、`leafBed`（不透明叶脉托底）、`pathLift ≥ .03`（v1.10）。
- **补页 / 图志（scene）**（5）：案头大书 → 图志 → 补页，3 手牌 + 2 纸签实体 + 0 `.btn`；选牌 → 转面 → 落格 → `placed=1 / ink=1`；合上图志仍在案头场景。
- **浮根圃 + 潮池 + 听风滩**（8）：点木牌自动走 → garden；3 口述石 / 3 条口述 / 7 潮池照料实体；换口述石；添石 → 白扣来（stone 2 / care 1 / everMet 3）；让光 → 灰弦来红碗走（shade 1 / care 0 / everMet 4）。**听风滩**：点 `garden-shore` 石阶 → `.shore-spot` + 4 个 `shore-*` 实体 / 0 `.btn`；点 `shore-observe` → 手记 +1；点 `shore-back` 回世界、无遗留面板；截图 `66-shore-scene.png`。
- **其余六窗**（12）：潮心馆（石座 → 卷种石 → 读法签 → stars/flow）、育才院（选阿栎 → 亲授 → task）、织卷坊（书签 → 书脊 → 精校本入藏）、青芷账房（随喜 / 俭省 / 代工）、缄默库（选页蛾 → 共驾）、望潮台（大灯未满禁用、铜册开馆运簿）——每窗都断言 `VIS_BTN === 0`；潮心馆点卷种石后焦点留在 `data-entity="heart-track-stars"`；**守夜** / **留馆** 整屏 0 `.btn`（纸面实体存在，截图 `67-night-watch-scene.png` / `68-idle-scene.png`）。
- **校书（scene）**（3）：三条书函 ribbon + 0 `.btn`；自然志 → 开卷一《潮生》→ 5 手牌 / 3 灯油；点手牌出牌。
- **信笺 · 未拆来信（scene）**（4）：第 2 潮 `advance(93)` 后 `activeEvent="night-school"` 但不自动弹层；场景浮出 `event-letter` 实体（未拆的来信）；点它 → 3 个回笺选项；选「夜校的八把椅子」→ 结果笺（`scene-paper-act`、`.btn=0`）；收好 → 事件入账、来信实体消失。新截图 `65-event-letter-scene.png`。
- **望潮夜 · 结局（scene）**（3）：第 13 潮望潮台大灯可举；第一下只是竖起灯柄（is-armed）；第二下举灯 → ending；结局页 `.scene-paper-act` ≥8、`.btn` = 0，新截图 `64-ending-scene.png`。
- **移动端**（1）：390×844 reload 后仍是 scene、标题实体在、无横向溢出。
- **稳定性**（1）：console error / exception = 0。

**边界**：来笺已由未拆来信实体进入（回笺选项是纸面大卡）；听风滩的观察 / 照护 / 回岸与留馆 / 守夜的纸面动作已全部是 `data-entity` 或 `.scene-paper-act`（0 `.btn`），未做场景 QA 的完整一季所有分支（旧 `npm run qa`（`?ui=buttons`，140 项）继续覆盖全季 / 离线 / 年轮 / 三条主线完整回归）。

## 3. 单测覆盖（`npm test` → 49 项）

- `tests/tidePool.test.mjs`（4）：7 位邻居 / 7 道照料 / 初始池与条件；添石→白扣来、让光→灰弦来红碗走、每潮 2 次、边界与未知动作；7 位邻居可先后全来过；换潮 / 第 13 潮入冬 / hydrate 清洗 / 归档幂等。
- `tests/collation.test.mjs`（7）：3 条校书路 / 24 张校勘牌（8 起始 + 12 奖励 + 4 同席）/ 6 卷；选路与开卷（8 起手 + 同席、4 回合 3 灯油 5 手牌）；批注→对校 combo、异文加成、他校全体、存疑→守阙、灯油 / 目标校验；回合与四回合存疑本；定本 +1 烛思 / 三选一奖励 / 下一卷；三条路六卷自动定本（牌组 14 张、+6 烛思）；hydrate / 旧档 / 归档幂等。
- `tests/pageScroll.test.mjs`（5）：补页成图 10 套互文 / 40 张页袋 / 初始卷面与卷评；落页校验（邻接 / 手牌 / 空格 / 墨）、旋转与接页、互文入录、合页；换潮前余墨转留白、未用墨自动留白、手牌补 3、第 13 潮结卷并推便笺；整季 12 潮 × 2 墨自动补满 24 格与结卷；hydrate 清洗 / 旧档（缺 pageScroll：十二潮内补卷、长潮 null）/ `meta.pageScrolls` 归档幂等。
- `tests/content.test.mjs`（7）：世界常量、17 事件/51 选项结构与 effects 合法、事件 ID/选项 ID 作用域、3 学徒×3 学段×合拍教法、18 卷×6 卷种、图志 8 章 40 条/人物志 11/词条 41/年表 9/卷灵 5/口述 3/星体 8、8 结局与 13 条学徒去向、无 TODO/占位。
- `tests/sim.test.mjs`（11）：初始状态与初始账（净 −14）、潮眼预览（5.8304 / 8.0168 页）、潮汐/用度/共阅/机器人/政策；90 秒一潮与事件停表、选项效果与旗标只结算一次；条件事件（云答/工会互斥守卫、负现金债务提醒）；三段课业→出师答辩→去向；入藏/拾页/共筹/代工/借款自动扣还与违约；机器人升级与封存/共驾；潮息 45 秒门槛/8 潮等量/0.6 折率/事件阻塞/不结课；8 结局阈值与优先级、`endingChecklist`、浮点取整；望潮夜前置与继续长潮；`hydrateRun` 往返/坏档/字段清洗。
- `tests/playtest.test.mjs`（1）：8 条确定性策略 → 8 个目标结局、phase 13、`holdFinale` 成功，覆盖集合等于全部 8 馆运。
- `tests/v12-extras.test.mjs`（4）：机器年轮 6 页旧日志 / 5 个问题按潮次收集、轮休效果（停砚龟活页 / 页蛾修缮 / 听贝阅众）、+1 馆心 / 回岗 / 每潮一台 / 封存拒绝、余潮 3→0 与重置、残页回浆 / 旧书修补成本与供给上限、hydrate 新字段与旧档回退。
- `tests/phenology.test.mjs`（3）：四候各三潮 / 无空档 / 长潮停在眠根、物候历 current 唯一 / 进度、每条树语均无数字承诺 / 长潮单独 detail。
- `tests/chronicle.test.mjs`（7）：潮间带低潮/邻居/12 页手记与解锁集合、潮报真实差值 & 最多 12 期、年轮只写真实发生的事、`meta.chronicle` 幂等 / 保留信与归返笺 / 多季、旧物回声与归返 6 选 3 轮换、事件回声、hydrate 新字段（含旧档与非法字段清洗）。

`npm run playtest` 的当前输出（摘要）：

```
✓ page-tide     → page-tide      [13潮] 卷12 师3 思109 阅131 信94 界91 心97 贝150 危0
✓ full-answers  → full-answers   [13潮] 卷0 师0 思18 阅112 信55 界26 心60 贝490 危0
✓ lights-out    → lights-out     [13潮] 卷0 师0 思48 阅99 信80 界88 心86 贝-601 危8 违约
✓ lone-lamp     → lone-lamp      [13潮] 卷9 师0 思169 阅61 信64 界81 心48 贝495 危0
✓ half-open     → half-open      [13潮] 卷6 师1 思78 阅115 信83 界86 心83 贝230 危0
✓ broad-calm    → broad-calm     [13潮] 卷5 师1 思56 阅104 信86 界88 心83 贝96 危0
✓ shallow-roots → shallow-roots  [13潮] 卷1 师0 思52 阅105 信49 界64 心49 贝401 危0
✓ warm-crowd    → warm-crowd     [13潮] 卷0 师0 思49 阅77 信76 界88 心79 贝-8 危1
8 条策略 / 8 个不同结局 / 未覆盖: 无
```

---

## 4. 真实流程中发现并修复的缺陷（按发现顺序）

| # | 现象 | 根因 | 修复 / 回归 |
| --- | --- | --- | --- |
| 1 | 标题「接住听卷铜环」真实点击无反应（无报错） | `#modal-root` 初始没有 `hidden`；其 CSS `:not([hidden]){pointer-events:auto}` 全屏截胡真实点击（`elementFromPoint` 返回 `DIV#modal-root`） | `index.html` 给 `#modal-root` 加 `hidden`；QA 断言标题点击/焦点回归 |
| 2 | 进入游戏后 `worldFailed=true`，显示 fallback，但 console 无错 | `createWorldStage()` 调用 `initStage(...)` 忘了 `return`，返回 `undefined`；`ensureWorldStage` 吞了异常 | `return initStage(...)`；`worldInfo` 断言 `fallback=false` |
| 3 | 标题字标在 1440 下折成两行，页脚/引言被挤出 900 高 | 98px × 5 字超出 565px 容器，flex 子项内部折行 | 字标单行 nowrap，字号 clamp 56–86px，收紧纵向间距；1440×900 完整落位 |
| 4 | 首版世界镜头看不到岛形、树冠出框、潮心树挡住北窗与望潮台 | 相机太低太近，且始终从南面看 | 第三人称拉高拉远（FOV 53 / dist 19 / elev 0.45）；自动寻路与传送按目的地 `viewYawFor(loc)` 从外海侧取景；`resetToSpawn/teleportPoint` |
| 5 | 全部图钉在首帧堆叠错位，心窗图钉被望潮台完全盖住 | `projectAnchors` 在 `onPins` 前未更新相机世界矩阵；心/望潮台锚点同列 | 投影前 `camera.updateMatrixWorld(true)`；`heart.pinY` 8.2→4.2；QA 断言 7 图钉可见 |
| 6 | 潮笺事件弹层透明、选项叠字（第一版截图） | `.event-sheet` 等全套事件 CSS 未写，`.modal-event .modal-card` 被设透明 | 补齐信笺/结果笺样式（`event-ribbon/seal/head/body/options/opt/eo-*/chips/result-*`）与移动端断点 |
| 7 | 留馆 HUD 大字压在树与玻璃顶上看不清，标题换行 | 纯文字阴影 + 长标题 `第 1 日 · 午潮 · 第 2 潮` | 深色 radial 渐晕 + 玻璃中心卡；主标题只留 `fullName`，说明移入副行；`idle-bottom` 垫底 |
| 8 | 望潮台统计显示 `55.99864250477803` 等长浮点，撑爆四列 | `endingSignals` 直接透传 `trust/boundary/morale` 浮点（`readers` 才取整） | `endingSignals` 五项统一 `Math.round`；terrace/confirm 同步干净；QA 截图 10-terrace 目视确认 |
| 9 | 进入留馆抛 `ReferenceError: NOTE_LABELS is not defined`，之后每 tick 复现 | views.js 里 `NOTE_LABELS` 是模块内私有，main.js 的 `updateIdleHud` 直接引用 | main 改用图标分支；QA 留馆/控制台 0 error 回归 |
| 10 | 手机端 HUD 四资源只有数字没有标签 | ≤390 时 `.res-ico{display:none}` 且 `.res-text small{display:none}` | 三行 grid：品牌+操作 / 潮钟 / 资源；恢复 22px 图标与 7.5px 中文标签（QA 断言） |
| 11 | 标题「按住画面拖动」拖不动 | `.title-ui` 全屏覆盖且 pointer-events auto，canvas 收不到 pointerdown | 桌面 `.title-ui{pointer-events:none}`、仅按钮 auto；移动保留 auto 以滚动；QA 实测 yaw 变化 |
| 12 | 行内 `slot-mode` 空槽可点却只 toast；面板动作后双渲染丢焦点 | 空槽未 disabled；`panelMutate` 里 refreshAll 又 renderPanel 一次 | views 加 disabled；`refreshAll(true)` 跳过面板重绘，由 `renderPanel({focusKey})` 统一重建 |
| 13 | 面板打开时侧栏/输入偶发错位；关闭后潮钟未正常续走 | 冷却/暂停状态更新不同步；`refreshAll` 在有活动事件时重复开事件 | 统一 `syncStageInput`、`canAdvance()`；QA 断言面板开/关时 phaseT 一静一动 |
| 14 | 测试中离线归馆笺始终不弹 | 在页面内改 `localStorage.lastSeen` 再 reload，`pagehide` 又用内存 state 覆盖 | QA 用 `Page.addScriptToEvaluateOnNewDocument` 在新文档脚本前把存档 lastSeen 调旧（等价于真实离开 1h）；功能本身正常 |
| 15 | 标题拖拽与手机滚动冲突的风险 | 若传 `dragRoot=title-screen` 会在 touch 下 capture/preventDefault | 未改 titleScene；用 pointer-events 分层解决（见 #11），手机标题无需拖拽也保留可滚动 |
| 16 | 版权事件结果文案把出师答辩写在望潮台 | 叙事内容与育才院设定不一致 | 改为「育才院的长桌旁」；「别在望潮台念」改为「别在答辩上念」 |
| 17 | 标题拖动只是整幅画面 ±3° 轻偏航；星球云层 `uCloudShift` 以 0.0038 UV/s 独立快漂（90 秒漂 122°，比自转还快），不跟星球 | 交互按整景 yaw/pitch 设计，云层当成独立风层 | 参考 xirang：命中星球圆盘则拖动自转（2.3 rad/半径，惯性 4.8 rad/s、阻尼 1.75/s、轻点 0.85 rad/s），倾角/相机不动；云层留在同一球面随 spin 转，`uCloudShift` 只累计 0.0006 UV/s 相对漂移；空白处仍轻拖环视；桌面 `title-ui` 透传 canvas、手机 `title-top/title-hero` 保留交互；QA 新增 5 项断言 + 旋转后截图 `36-title-spun.png` |
| 18 | 星球有一道很显眼的南北经向竖线；转过不同经度时还能看到第二道 | ① `buildPlanetSurface` 的河流/湖泊/花粉/海面笔触、`buildPlanetClouds` 的 16 缕卷云丝跨 x=0/W 不环绕，在纹理边缘被裁断；② 云层 shader 用 `fract(vUv.x + uCloudShift)`，跨 1→0 导数跳变导致 mip seam；③ 河流还把 x 夹在 3..W-4，沿边形成直缝 | 所有经向细节在 x−W / x / x+W 各重绘一份；河流取消 x 夹取；云层采样去掉 `fract` 交给 `RepeatWrapping`；接缝即消失（地表纹理边界列差/相邻列均差 = 0.27；6 个自转相位目检 + 云层接缝预览连续） |
| 19 | 拖动方向与旋转方向相反（向右拖，地表向左转） | `moveSpinDrag` 的 `step = -(dx/radius)*gain` 符号沿用 xirang 的 shader 约定，但本模型的 Three 球面 UV 下 spin 增大才是视觉向右 | 改为 `step = +(dx/radius)*gain`；惯性/轻推同向。QA 断言从绝对值改为 `dSpin > 0.25`、`ti2 − ti1 > 0.01`；实测 −2.30 → +0.24 → +1.25 |
| 20 | v1.1 新写的 `buildTideReport` 在 node 单测抛 `Cannot read properties of undefined (reading 'id')` | `phaseInfo()` 返回 `slot/partName` 而非 `part` 对象，`WEATHER_LINES[ai.part.id]` 取错；`WARM_WEATHER` 键也用错 | 改为按 `slot` 0–3 取天气、`part` 用 slot 名；`tests/chronicle.test.mjs` 潮报用例固定下来 |
| 21 | 夜潮潮滩里仍画着午潮才有的红碗（海葵）/ 小页（页鲼）/ 海玻璃，虽然热点列表不含它们 | SVG 潮滩是静态插画，与按 `parts` 过滤的邻居不同步 | 给三组 SVG 加 class，`shoreScreenHTML` 按本潮可用性加 `hide-anemone` / `hide-ray` / `hide-glass`；截图 42-shore、45-mobile-shore 复核 |
| 22 | 390px 手机潮间带隐藏了整个潮汐倒计时（`shore-tide display:none`） | 窄屏顶部放不下，误把整块藏起来，玩家不知道还剩多少时间 | 改为 `flex:1 1 100%` 单独占一行居中；45-mobile-shore 复核；同时把 `.lt-more` 文案从「看数字」改为「看馆势」，避免与 HUD 的「看数字」退出键重名 |


### 2.4 标题接缝与方向复验（v1.0.2）

- 6 个自转相位（0.88 / 1.8 / 2.7 / 3.6 / 4.5 / 5.4 rad）的 1440×900 截图逐一检查：不再出现南北竖线；旧接缝角度（≈0.88 rad）的旧线位置现为连续海面/云带。
- 纹理生成器接缝度量（浏览器内调用导出的 `buildPlanetSurface` / `buildPlanetClouds`）：地表的边界列差 / 相邻列平均差 = **0.27**（接缝比普通相邻像素还平滑）；云层贴图「末 160 列 + 首 160 列」拼合预览连续。
- 自转方向：向右拖 150px → `spinAngle` 从 −2.30 增至 +0.24，松手惯性继续到 +1.25；期间 `viewYaw` 保持 0。QA 已把方向写成断言。
- `36-title-spun.png` 已更新为修正后的向右转画面。

> 另：`node --test` 首轮暴露过测试侧错误（如 `E.resolveAll`、`APP_BY_ID.get`、误期待 `computeEffects().robot.yan`、`resolveEnding` 期望值等），均已修正为与最终契约一致；不是产品缺陷，但说明「先写测试再用它校准实现」的过程。

---

## 5. 残余风险 / 未自动化项

1. **WebGL 不可用的回退**：已由 `npm run qa:fallback` 自动覆盖入口、新局、CSS 浮岛、潮心馆面板与 v1.7 **默认 scene 自动回退**（9/9，3 张截图，0 console error；2 条降级 warning，不阻断）。进入游戏世界失败会自动临时切备选界面，`meta.settings.uiButtons` 保持 false；未在回退模式整季通关 / 跑事件与结局；`scripts/qa.mjs` 的 140 项主验收仍是 WebGL 正常路径。潮间带是纸面全屏场景（不依赖 WebGL），fallback QA 仍未点进去验收。
7. **新自然主义两程的边界**：潮间带为纸面潮滩（未做 3D 滩地），轻潮只收起 HUD/馆势、打开潮窗仍显示完整细目；旧物回声与旧信只在开新季 / 案头出现，不注入事件流；物候仅改树冠叶色与自发光。v1.2 已实现提案全部动作（含机器年轮、余潮 / 守夜 / 收灯、残页回浆 / 旧书修补）；**「收灯过冬 → 开新一季」的确认弹层 / 取消在 QA 中验证，实际确认后走 `startNewRun` 的路径由 G2 小柜「重新开始本季」覆盖，未在自动化里亲自点下「收灯过冬 · 开新一季」**；守夜与余潮为软引导，不强制结束长潮。真机触屏与低端 GPU 仍未自动覆盖。
2. **浏览器矩阵**：只在 macOS Chrome 159 Headless（SwiftShader）实测。未跑 Safari/Firefox/Edge；CSS 使用 `color-mix()`, `backdrop-filter`, `dvh`, `:has`（未用）等现代特性，Safari 16+/Firefox 113+ 预期可用但未验证。
3. **真机触屏**：移动端通过 CDP 设备度量 + touch emulation 验证（点击以 mouse 事件发送仍能命中，因为主交互是 click）；未验证 iOS 手势滚动/地址栏收起对 `100dvh` 的影响、真实触摸拖拽世界。
4. **性能**：世界场景约 2000 draw calls / 220k tris（含阴影 pass），headless SwiftShader 下仍能推进游戏时钟与动画；未在低端集成 GPU / 高 DPI 真机上测 FPS。若卡顿，优先降 `renderer.setPixelRatio` 上限、关闭/缩小 shadow map，或让用户使用 fallback。
5. **声音听感**：headless `--mute-audio` 下只验证 `soundOn` 开关、AudioContext 状态与无异常；未人工听审音量/旋律。
6. **文案**：图志/事件内含 100 余条内容项、约 3 万字，结构校验通过，但未做外部审校；个别设定细节可能仍需作者拍板。
7. **v1.3《补页成图》边界**：没有新货币 / 馆心 / 公信奖励，不改 8 馆运阈值；只改图志、望潮夜卷面卡、馆运簿与卷评。**E2E 没有在 UI 里逐潮点满 12 潮**——完整 24 格 / 12 潮流程由 `tests/pageScroll.test.mjs` 的整季自动用例覆盖；QA 验证了选牌、旋转、落页、互文、留白、换潮、归档、新季重置。旧档兼容：十二潮内的旧档读取时以当前潮起一卷；已进入长潮的旧档本季无补页，下一季开新卷。`leave-blank` 在游戏内不是“结束本潮”（潮钟照走），只锁住本潮落页；这一处与原型不同，已在设计回执注明。
8. **v1.4《校书有灵》边界**：每卷每季只能校一次；存疑本不扣分但也不能重开这一卷（新一季再来）。定本 +1 烛思（最多 +6），不改 8 馆运阈值；另有 3 张奖励牌三选一的牌组生长。QA 的 UI 自动策略只走自然志的卷一（定本）；三条路 × 六卷自动定本、批注/存疑/覆校等牌组由 `tests/collation.test.mjs` 覆盖，未在 E2E 逐卷点。难度偏温和；同席牌仅临时加入一场。
9. **v1.5《一池一世界》边界**：`present` 每次由 env 重算，不是「拥有」；条件变了邻居立即走（已来过会记着，仍进归档）。第 13 潮起入冬、本季不再照料；新一季重新积水，往季进 `meta.tidePools`。QA 的 UI 只走「添石 → 让光」两次照料；七位邻居全部来过由单测用 7 次照料 + 3 次换潮覆盖。没有喂食 / 捕捉 / 产出；旧长潮档本季无池。
10. **v1.7 场景实体优先边界**：默认 scene 覆盖标题 / 世界 / 七窗 / 案头 / 补页 / 校书 / 潮池 / 设置 / 未拆来信 / 望潮夜结局 / 听风滩 / 留馆 / 守夜；阅读纸页旧 `.btn` 均已转 `.scene-paper-act`；来笺正文 / 落笔结果仍以纸面控件承载；场景 QA 51 项覆盖到望潮夜结局、来信、听风滩、守夜、留馆、v1.9 开阔取景 / ×1.16 岛面与 v1.10 半透明岛面，未跑完整一季所有分支（旧 QA 走备选全季）。3D 世界失败会自动临时打开备选界面；未做 2D 实体世界 fallback。

---

## 6. 复跑方式

```bash
cd lab/worlds/qilan
npm test            # 49 项单测
npm run playtest    # 8 条策略 / 8 馆运
npm run qa          # 自起 8846 静态服务 + 无头 Chrome；重写主流程 screenshots/ 与 docs/qa-results.json
npm run qa:scene    # 自起 8847 服务 + 无头 Chrome（默认 scene）；12 张截图 + docs/qa-scene-results.json
npm run qa:fallback # 自起 8847 服务 + 无头 Chrome（禁用 WebGL）；3 张截图（含自动回退） + docs/qa-fallback-results.json
npm run check       # 内容/交付自检（含截图存在性）
./run.sh            # 开玩 → http://127.0.0.1:8804/
```

若 `8846` 被占用：`QILAN_QA_PORT=8855 npm run qa`；回退 QA 用 `QILAN_FALLBACK_PORT=8855`。若 Chrome 不在默认 macOS 路径：`CHROME=/path/to/chrome npm run qa`。QA 需本机可启动图形浏览器进程（headless），不需要显示器。
