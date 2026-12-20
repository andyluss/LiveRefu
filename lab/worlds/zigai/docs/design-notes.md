# 《紫垓 · 环外长夜》设计与工程说明

> 面向维护者、后续扩展者与评审。玩家向说明见 [`README.md`](../README.md)；世界设定见 [`world-bible.md`](world-bible.md) 与 [`canon-brief.md`](canon-brief.md)；数值与试玩见 [`balance-notes.md`](balance-notes.md)；验收见 [`qa-report.md`](qa-report.md)。

## 1. 目标与体验

**一句话**：在太阳照不到的地方，灯就是疆域。

玩家是新任「执灯人」，在一颗紫褐色矮行星的七更长夜里，把一座重新亮起半边灯的归灯站撑到启明；同时决定夜港成为哪一种地方。

设计上要同时做到四件在浏览器小体量里不容易兼容的事：

1. **真的 RTS**：不是「点按钮结算」的伪战斗，而是六边格上的真实寻路、射程、冷却、自动迎击、炮台、单位击毁、建筑摧毁与街区接管。左键/框选/右键是主路径，数值与战斗由同一个确定性 `tick` 推进。
2. **真的 4X**：不是菜单里的「探索进度 +1」，而是三档迷雾、测绘耗时、远征泊位、设标竞速、对手时钟、站点持续产出、缔约接管，以及 12 处各自有名字与 lore 的余垓站点。
3. **真的社会模拟**：不是结尾给你弹一段总结，而是可信/舆情/暗账/职位/供电/人口/事件/环务令让每一更的经营与站位互相牵动；5 方有真实诉求、可交易筹码与不体面的账，有线上（镜域）与线下（街面）两条独立民意线，有 AI/机工、义体、义体租约与机籍、暗账审计、军单回扣。
4. **真的好玩且可重玩**：7 个三选一事件（21 个选择、21 个 flag）、8 种结局、4 种出身、5 种开局经营路线与「征服/共治/独大/余灯/熄灯」多种玩法；不是一本只有一条正确解法的设定集。

时间上限（20–40 分钟）与每更 150 秒的节奏是刻意的：RTS 需要一段不被打断的微操窗口；4X 决策需要可暂停阅读；每更事件/更账给整局划出可见的段落。**暂停不算计时**；每个操作都有即时反馈。

## 2. 一局的状态机

```text
                       ┌──────────────┐
        createGame ──▶ │ phase=event  │ ── resolveEvent(choice) ──▶ phase=playing
                       └──────────────┘                               │
                                                                       │ tick: watchTime↑
                     ┌────────────────────────────────────────────────┘
                     ▼
              watchTime ≥ 150  ──▶ finishWatch() ──▶ phase=watchEnd + lastReport
                     │                                          │
                     │                               advanceWatch() when watch<7
                     │                                          ▼
                     │                                   watch+1, phase=event
                     │
                     └─ checkOutcome(): 归灯站毁/人口 0/街面 0 → dark；五区全占 → hegemon
                     
              advanceWatch() when watch==7 ──▶ evaluateEnding() ──▶ phase=ended
```

- 入口：`src/sim/game.js` 的 `createGame(originId)`；`tick(state, dt)` 供浏览器主循环；`advance(state, seconds)` 供测试快进；遇到 `phase` 改变即停。
- 主循环（`src/main.js` → `frame`）：`running = phase==='playing' && !ui.paused && !blockingModal`；`tick(state, dt * ui.speed)`；`worldScene.sync(state)`；`updateHudLive()`；事件/更账/终局由 `handlePhaseChanged()` 弹层处理。
- **自动保存点**：每次动作（`afterAction` 内 `saveGame`）、更末/结局、每 5 秒运行中、`visibilitychange` 隐藏时、`beforeunload`。刷新恢复时仅恢复状态与 HUD；不恢复瞬态选择/面板（避免恢复到半截操作），并按照 `phase` 打开对应事件/更账/结局。
- **暂停语义**：
  * `ui.paused`（玩家暂停/空格）：阻止 `tick`，但世界仍可选中/建造/查看面板；`pause-banner` 显示。
  * 事件/更账/结局：`state.phase !== 'playing'`，天然不推进；弹层不可 Esc 关闭。
  * 图志 / 须知 / 菜单 / 确认：`isBlockingModal()` 阻止 `tick`，关闭后继续；标题页会暂停标题 3D。
  * 星图：**不暂停**（属于 4X 操作层）；`M`/`Esc` 或更末会自动收起。
  * 标题场景：`titleScene` 有自己的 `setPaused`；`/howto`、`/codex`、`confirm` 打开时暂停；关闭恢复。

## 3. RTS 地图与系统

### 3.1 六边格坐标
- 14×10 **odd-r offset**（奇数行向右半格），点顶六边形。`src/sim/hex.js` 提供 offset↔axial、距离、邻居、`hexesInRange`、A*、`findPathToRange`、`reachableHexes`。
- `src/sim/board.js` 用 `makeProjection(MAP)` 生成唯一的 `hexToWorld/worldToHex`（中心化世界坐标：x 向右、z 向下），模拟、世界场景、小地图与 `screenToHex` 全部共用。
- 地形字符：`p` 紫褐 tholin 原野、`b` 盐霜盆地、`c` 撞击坑、`x` 堇晶露头、`r` 冰脊（不可通行）、`w` 甲烷湖（不可通行）。`MAP.nodes` 19 个资源节点；`MAP.landmarks` 纯装饰；`MAP.edges` 黑潮入口。
- 初始布局特意拉开：归灯站 (3,6)、深井塔 (1,1)、六署稽核哨 (7,1)、灰隼营 (11,2)、不夜街 (11,7)、机工坞 (8,9)。一开始单位警戒 2 格、开局无自动交火（有单测锁定）。
- 建筑/据点占格；单位不占格（可叠站，渲染层错位）；寻路绕开占格与不可通行地形；攻击寻路用 `findPathToRange` 停在射程内。

### 3.2 建造与生产
- 规则集中在 `src/content/defs.js`（数据）+ `src/sim/economy.js`（修正/成本/产出）+ `src/sim/combat.js`（落子/施工/训练/战斗）。
- 采集井只可落在对应节点；非采集建筑需在己方建筑/据点的 `buildRadius=5` 格内；节点禁止普通建筑；不能压在建筑/据点/任何单位上；不在冰脊/甲烷湖上。
- 建筑落子即扣全款，自动施工（`buildTime`）；工蜂在 2 格内每只 +45% 进度（最多 +100%）；完成后 `stats.built++` 并写入电波。拆除：完成返 40% 成本（按当前成本），未完成不退；拆掉的加成/岗位/供电立刻消失。
- 训练队列为全局串行队列（最多 8），每单位一条；工蜂在归灯站旁编成，其余在最近的守备坞旁编成（被围满则退回归灯站）；取消返 50%。
- 单位/建筑/科技/出身的成本与修正都通过 `getMods(state)`、`getBuildingCost`、`getUnitCost` 统一计算，UI 只调用它们，不复制算式。

### 3.3 战斗与街区
- 单位属性：`hp / dmg / range（按六边格距离） / cooldown / speed（格/秒→世界坐标） / aggro`。每次 `tickCombat` 顺序：施工 → 训练 → 工蜂维修 → 警报衰减 → 单位 AI/移动/攻击 → 防御塔/据点 → 清理死亡与 fx。
- **索敌**：玩家单位闲置时只在 2 格内自动接敌；右键目标为显式攻击；自动追击超过 6.5 格会放弃。守军平时只反制 2 格内玩家单位；街区受击后 `alarm=12s`，9 格内守军驰援；守军追出 `home` 5.5 格会回撤。黑潮/翻脸突袭队优先打 4 格内玩家单位，否则打最近的玩家建筑/归灯站。
- **街区接管**：所有街区（含归灯站）在 `state.districts` 中；`homelamp` 用 `core` 数值（HP 1100，炮击 16 / 程 3 / 1.5s），五个可争夺街区用 `stronghold` 数值（HP 520，炮击 11 / 程 3 / 1.7s）。核心 HP 归零时：
  * `homelamp` → `dark`（立即）；
  * 其它街区 → `owner='player'`，HP 恢复 45%，原主信任 −25，原主残部 `guardOf=null, raid=true` 转化为突袭队；`stats.districtsCaptured++`；写入电波；若五区全为玩家，则 `checkOutcome` 立即 `hegemon`。
  * 玩家据点的炮台（`homelamp`/已接管街区）自动打 3 格内敌人；哨戒塔同理（`getDefenseFor`）。
  * **已接管的街区不再易手、不再被扣血**（`hitDistrict` 对非 homelamp 的己方街区直接返回）；夺点瞬间清除所有仍瞄准该街区的己方单位 target/order（防「0 血空壳」）。归灯站是唯一会失守的据点。
- **敌方来袭**：`advanceWatch()` 在进入 2/4/6 更时 `spawnRogueWave`（3/4/5 台）；任何非六署势力在信任 <28 且其街区未被玩家接管时 `spawnHostileRaid`（2–3 台）；六署低信任不派队，在更末走 `doAudit`。黑潮/突袭队被击毁会掉落灯币赏金（18 / 22）。
- **保护与失败**：`checkOutcome` 每 tick 末检查归灯站被毁/人口 0/街面 0；`evaluateEnding` 在七更末另判均信 <22 或街面 <20 为 dark。`.ending` 会记录原因。
- **数值**：防御塔/街区炮台/玩家单位/黑潮的实际 DPS 由统一数据与 `getUnitAtk / getDefenseFor` 算出；平衡见 `balance-notes.md`。

### 3.4 星图
- 站点静态定义在 `src/content/sites.js`（`tier`、`rival`、`initialOwner/initialSurveyed`、`yields`、`claimCost`、`transferCost`、`claimTime`、`rivalRate`、`orbit`）；动态字段在 `state.sites[id]`。
- `tickStarMap`：
  1. 先推进玩家远征（`action.remaining -= dt`），完成时 `survey` / `claim` / `transfer` 结算；**同一 tick 玩家先手**（避免与对手同时到 100 时误判）。
  2. 再推进无主、已测绘站点的 `rivalClaim`（`rivalRate × (1 + 0.14 × (watch−1))`）；到 100 归对手，并取消玩家的进行中行动。
- 迷雾：`tier 1` 初始可见；`tier 2` 在累计测绘 ≥3 或 watch≥3 时揭示；`tier 3` 需研发 `deep_survey`；`refreshSiteVisibility` 在每次测绘、更次推进、科技完成时调用，并写电波。
- 远征泊位：`1 + 完成远航埠数`，每个进行中的站点行动占 1 槽（`expeditionSlots / activeExpeditions`）。
- 对手竞速是一种资源压力而非直接战斗：站点先到先得；被对手拿走之后只能「缔约接管」（信任≥55；花更多、−4 信任）；这给 4X 扩张两条路径：抢时间 / 谈关系。
- 星图产出通过 `getDerived` 汇入 `rates`；归灯席名下站点可叠加；`state.sites[].owner` 也用于界面与结局的灯网计数。

## 4. 经济、社会与终局

### 4.1 经济循环
- 每 tick `tickEconomy` 计算 `getDerived`：岗位需求 = `(8 + Σ建筑 jobs) × jobsMult`，供电需求 = `2 + Σ建筑 power`，供电上限 = `(10 + 16×燃灯站) × powerCapMult`。`laborEff = clamp(pop/jobsDemand, .55, 1)`，`powerEff = clamp(powerCap/powerDemand, .55, 1)`，`workEff = min(...)`。采集、月税、市场/算力基础产出都乘 `workEff`（采集还乘 `extract/oreMult/he3Mult`）。
- 人口：`popCap = 32 + 18×鸽笼居舱 + 4×义体诊所`；更末若 `ice ≥20 && street ≥35 && pop<popCap` 则增长 `3 + (诊所?2:0)`；`ice<5` 则 −2 人并扣街面。
- 灯币基础流入：`pop × 0.014 /s`，加上不夜集市 `0.35/s`、已接管不夜街 `0.35/s`、镜域分红、站点；灯币没有被动维护费——成本由建造/训练/环务令/采办构成，避免新手因隐性维护破产。
- 市场：基准价 `2.4 / 5.2 / 10.0`；每 8 秒随机游走并向基准回归，限制 ±22%；买入 `mid×(1+fee)`、卖出 `mid×(1−fee)`；`fee` 由出身/科技/已接管不夜街/霓虹盟约决定，范围 0.03–0.25；每次买卖对价格有极小推动。暗盘价 `mid×1.04`，需要不夜集市或「夜港夜约」，并涨暗账。
- 商约/采办在 `contracts.js`；`procurementQuote` 是唯一报价入口（测试曾抓出 inflate 的 `consume` 比例字段覆盖实际数量的问题，已修复并锁测试）。
- 科技/环务令/研究/冷却在 `economy.js`；`applyEffects` 是事件/科技/令/采办的统一结算入口，跨阈值会写电波，并记 `stats.effectLog` 便于审计。

### 4.2 五方信任与两条民意线
- 初始信任：矿 48 / 霓 45 / 隼 44 / 机 45 / 署 42（出身另加）；`TRUST_START`、`TRUST_THRESHOLDS`、颜色/领袖在 `factions.js`。
- `applyEffects` 对 `trust` 只是 clamp 0–100，不自动衰减；玩家用事件、商约（+3）、采办、环务令、科技、接管（−25）来改变。阈值效果：
  * `≥65`（或共治宪章后 `≥60`）= 盟约：常驻加成 + 结局「盟友」计数；`≤28` = 翻脸：下一更施压队（六署改审计）。
  * `endingScores` 的四个阵营倾向分也吃信任/资产/科技/暗账/街面；见 `campaign.js` 与 `balance-notes.md`。
- `net`（镜域）与 `street`（街面）是独立的两条 0–100 线：
  * 起始 50 / 52；更末按就业、岗位缺口、供电、诊所、集市、镜域中继、暗账、审计、事件与环务令调整，并有向 50 的弱回归（`net +5%`、`street +4%`）。
  * `street ≤0` 立即 dark；终局 `street<20` 或均信 <22 → dark；common 要求两者 ≥58。
  * `leverage` 起始 0；来源：暗盘、报损/转包采办、暗账打点、清街、部分事件；更末 ≥60 审计（罚灯币、−4 六署信任、−10 暗账；接管稽核哨则减半）；≥35 时镜域每更 −2；部分结局/条件要求 ≤45。
- 七更事件：`events.js` 为唯一文案与数值源；`resolveEvent` 走 `applyEffects`，写 `eventChoices`、`flags`、电波；选择禁止重复。事件幅度遵守 `resources ≤60 / trust ≤10 / meters ≤10` 的检查红线（实际多数 ±2–8）。
- 21 个 flag 目前只存档与供文案/后续扩展使用，不参与硬性阈值（保证判定透明可测）；`canon-brief.md` 有完整语义表。

### 4.3 终局
`ENDING_RULES` + `endingScores` + `computeEnding`（`campaign.js`）为唯一判定；UI 的「终局罗盘」「灯谱」与文档都引用同一组阈值：

1. **dark**：`homelamp.hp≤0` / `pop≤0` / `street≤0` 立即；七更末另判 `avgTrust<22 || street<20`。
2. **hegemon**：五个 contested 街区全为玩家（任何时刻，优先于其它）。
3. **common**：`avgTrust≥56 && allies≥2 && minTrust≥38 && net≥58 && street≥58 && leverage≤45 && sites≥5 && pop≥32 && corePct≥50`。
4. 四阵营：各自 `eligible`（信任≥60 + 资产条件）且 `score≥68`；取最高分；并列按 `FACTION_ORDER`。
   - vein = 信任 + 拥有深井塔 10 + 堇晶井×4 + 冷提纯 4 + 聚变回环 3
   - neon = 信任 + 不夜街 10 + 集市×5 + min(8, 交易总额/50) + 夜港夜约 4
   - falcon = max(灰隼,六署) + 灰隼营 10 + 稽核哨 8 + 哨戒塔×3 + (暗账≥40?6:0) + (街面≥60?4:0)
   - machine = 信任 + 机工坞 10 + 中继×5 + 机籍法案 8 + 共治宪章 4 + min(4, 算力产出×10)
5. **drift**：其余。

`common` 曾只要求均信/盟约/两线/暗账/灯网/人口，自动试玩发现「六署信任 0、建筑全毁也能共治」的荒诞路径，于是加入 `minTrust≥38` 与 `corePct≥50`，并同步 `ENDINGS.common.condition`、`canon-brief.md` 与 UI 罗盘（9 项勾选）。`hegemon` 与 `dark` 的优先级也有单测锁定。

## 5. 3D 与视觉工程

### 5.1 三个 3D 场景
- **标题**（`titleScene.js`）：程序化烘焙 1536×768 tholin 行星地表（HalfFloat）、实时 shader（晨昏线、云带/云影、夜面灯网、极光、Fresnel 大气、环影）、尘埃环（带纹/吸收缝/团块/环尘粒子）、弦月、余垓碎冰、轨道灯带、空间站剪影、天空/星云/星芒。自管理 DPR/ResizeObserver/visibilitychange/`prefers-reduced-motion`、指针视差、`setPaused()`；WebGL 创建失败会 throw → `#title-fallback` CSS 行星。
  * **按住行星拖动自转（1.0.1，参考 `xirang` 的标题星球手感）**：只在行星圆盘（+ 抓取余量）内起拖；横向拖动改 `planetMesh.rotation.y`（`SPIN_DRAG_GAIN=2.3`，拖过一个星球半径约 2.3 rad；**向右拖 → spin 增大 → 星面向屏幕右移**，相机 +Z 的右手系符号与 xirang 相反，1.0.2 已修正），地表与云层同球跟随；**不**转 `planetSystem` 的倾角，因此尘埃环、弦月、空间站与相机视差保持稳定，环影仍按 `planetSystem` 世界四元数计算。松手按拖动速度甩出惯性（`SPIN_INERTIA_MAX=4.8` rad/s、`SPIN_INERTIA_DAMP=1.75`/s），回落到 0.0125 rad/s 自转；轻点（<6px / <450ms）加 0.85 rad/s 前向轻推。`prefers-reduced-motion`：不自动、无惯性，仍可手动拖（松手停住）。盘面内 hover 才显示 grab，拖动 grabbing，盘外拖动不误触。对外 `spinBy(rad) ` 与 `getMetrics()` 的 `spinAngle / spinInertia / dragVelocity / dragging / hoverPlanet` 供 QA；旧 `yaw/pitch` 弹簧回弹模型已移除。
- **战术沙盘**（`worldScene.js` + `models.js` + `worldFx.js`）：14×10 六边格地形（高度、断崖、冰脊、甲烷湖、撞击坑、节点晶簇、landmark）；11 种建筑与六据点/归灯站各有轮廓与灯光；5 种单位由小队/六足机/机兵/噪灵组成；阴影、点光、雪尘、极光、甲烷湖微光、烟汽、弹道/命中/爆炸 fx、血条/选择环/悬停/建造幽灵/射程与地格高亮、DOM-free 文本 Sprite / 节点标签；相机（透视、俯斜、yaw、dist 9.5–48、view offset 为右栏/底部让位）与 `screenToHex/worldToScreen`。
  * 重要：`enterGameScreen` 默认 `resetCamera()`（总览）；`F` 才 `focusHex(HOME)`。`setView` 接受 `selectedUnitIds / selectedBuildingId / selectedDistrictId / hover / ghost / rangeHexes`。
  * `sync(state)` 是每帧对账（按 id 增量）；会随单位移动/死亡、建筑进度/毁坏、据点换主、fx 更新。不要直接改 state。
- **余垓天图**（`starScene.js`）：紫垓 + 弦月 + 12 站（矮行星/彗星/残骸/空间站/镜阵/先代灯塔分别造型）；revelation/owner/action/rival 状态用环/光/弧线表达；`setOnSelect` 点击；`sync` 有签名缓存；`resize/dispose/setPaused`；没有 `forceContextLoss`，可同 canvas 重建。
- **平面 UI**：`index.html` 静态骨架 + `src/ui/*` 纯函数渲染；`main.js` 事件委托（`data-action`）与实时更新。
  * 弹窗交互（1.0.3）：`handleBackdropClick` 监听无 `data-action` 的点击；`pointerdown/up` 捕获确认按下与抬起都在 `.modal-backdrop` 自身才关闭（防卡片内拖选误关）。codex/howto/menu/confirm/star 可点窗外关闭；event/report 是必须处理的阻塞层，只 toast 提示不关闭；confirm 等同取消。
  * 图志视觉类命名空间（1.0.4）：卷章用 `ca-scene-*`，装饰子元素用 `.ca-grid/.ca-ring/.ca-orb/.ca-line/.ca-ticks`；两套前缀不能混用——第 03 卷曾因 `ca-grid` 与 `.ca-grid{position:absolute;inset:0}` 撞名，导致 03 卷的装饰图铺满整本图志、盖住页眉与目录，真实鼠标点不了 01/02。

### 5.2 视觉语言
- 色板：深茄紫/墨黑底（`#07050d/#120b1d`），tholin 紫褐（`#6d465a–#a26a7e`），甲烷青（`#7bf5df`），霓虹洋红（`#ff5fa2`），钠灯金（`#ffd37c`），冷白（`#f4eefb`）；警示珊瑚 `#ff8b7c`。
- 字体：中文标题 `Songti SC` 系（宋体的大字重给「星球旧档案」的质感），正文 `PingFang SC` 系，数据/英文 `SF Mono` / `Menlo`；全部系统字体，无外链。
- 语言：图志/事件/结局用克制、有职业细节的文学笔法；UI 文案短促、带夜港口吻（「落更」「灯芯」「灯网」「暗账」）。
- 响应式：标题/图志/须知/就任/结局均有 ≤820px 布局；HUD 在 ≤820px 变成紧凑顶栏 + 侧栏抽屉 + 底部选中栏（可读，但 RTS 舒适操作按桌面设计）。`@media (max-height:790px)` 单独压标题/就任/事件间距，修复 1280×720 溢出。
- 动效：`prefers-reduced-motion` 把动画/过渡压到 0；3D 标题与场景也有 reduced 分支。避免持续强动效遮挡操作。

### 5.3 代码边界
| 层 | 文件 | 依赖 | 禁止 |
| --- | --- | --- | --- |
| 内容 | `src/content/*` | 无（纯数据） | 不 import DOM/Three/sim |
| 模拟 | `src/sim/*` | content + `shared/board/hex`；`state→economy→starMap` 单向 | 不 import DOM/Three/main/ui |
| 场景 | `src/game/*Scene.js` | Three + sim/board/content；只读 state | 不改 state，不碰 HUD DOM |
| UI | `src/ui/*` | content + 部分 sim 纯函数 | 不直接写 state（按钮都走 main 委托） |
| 总控 | `src/main.js` | 全部 | 不重复规则；只调用 sim/场景/UI |
- 依赖方向避免环：`campaign → combat → state → economy → starMap → shared → content/hex/board`；`hud/overlays → campaign/economy` 只读；`main` 是唯一组合根。
- 若扩展新建筑/单位/科技/站点：优先在 `defs.js`/`sites.js`/`techs.js` 加数据，再在 `economy.getMods`/`combat` 明确分支；UI 的 build/train/tech/site 列表都是数据驱动的。新事件/结局只需加 `events.js`/`endings.js` 与（若判定需要）`campaign.js`。

## 6. 存储、自动化与测试

- `localStorage['zigai-save-v1']`：`{v:1, savedAt, state}`（`state` 由 `serializeState` 产出；`fx` 瞬态不存）。`deserializeState` 校验 `version` 与 `watch`，缺字段做轻量修补；损坏存档返回 `null`，标题按无存档处理。
- `localStorage['zigai-ledger-v1']`：已见结局 id 数组；`addLedger` 去重；标题「灯谱 N/8」，图志「灯谱」与终局屏共享。`localStorage['zigai-sound-v1']`：声景偏好。
- `scripts/playtest.mjs`：不引浏览器，直接 import sim；七种策略（common/vein/neon/falcon/machine/drift/dark）用正常指令 + `advance` 跑完整七更；`hegemon` 是独立战斗测试（在归灯站外部署测试部队，但攻击/寻路/守军/炮台/接管/终局全部是真实 sim）；断言 8/8。
- `scripts/qa.mjs`：自起静态服务器 + Chrome CDP；真实鼠标/键盘；`Page.bringToFront()` 解决 headless 下 rAF 因被判定 hidden 而停摆的问题（**这是无头测试的已知特性，不是产品 bug**）；三处明确测试加速写在文件头与 `qa-report.md`。
- `scripts/check-content.mjs`：文件齐全、内容计数/红线、地图合法、无外链、所有 `data-action` 有 click 处理、动态 import 接线、文档链接与厚度。
- 单测 31 项覆盖：hex A*/投影、地图、初始和平、建造规则、产出/维修、市场/暗盘、科技/深空测绘、环务令、商约/采办三模式、星图全流程、单位移动/训练/战斗/夺点、取消训练/存档往返、黑潮/翻脸接口；七事件、自然更漏、审计、更账、dark/hegemon/common 新阈值、四阵营倾向与 drift、七更末往返。

## 7. 已知取舍与后续可做

- **已经做**：RTS 六边格、5 单位/12 科技/11 建筑、5 街区可攻占、3 档星图 12 站点、动态市场、商约/采办/暗盘、6 环务令、7 事件、8 结局、3 出身加成 + 1 额外守备向、标题/沙盘/星图 3D、图志/掌灯须知/灯谱、存档续玩、声景、桌面+移动可读。
- **没做**：多人/联机；云存档；完整手写配乐；单位编队编号/路径点/巡逻；建筑朝向；更复杂的外交条约树（只有信任/盟约/缔约让渡/翻脸）；可破坏地形；存档中途选择/面板状态的恢复（故意不恢复，防半截操作）；完整移动端 RTS 操作（仅可读性适配）。
- **可继续的方向**：给 21 个 flag 做轻量终局风向 tie-break 或事件链；加入第二个可玩行星/余垓出航小场景；为每个街区增加独特地图事件；兵种/科技扩到 3 级；添加挑战码（种子）与每日长夜；把 `qa.mjs` 的加速入口做成正式「测试模式」；为无头/低端 GPU 做画质档位。

## 8. 文件地图（维护者速查）

| 想改什么 | 去哪里 |
| --- | --- |
| 建筑/单位/黑潮/守军数值与文字 | `src/content/defs.js` |
| 地图/节点/据点坐标 | `src/content/map.js`（改了要重跑 `npm test` + `npm run check`） |
| 五方、据点、出身、科技、环务令、站点 | `src/content/{factions,districts,origins,techs,orders,sites}.js` |
| 事件/结局/图志/电波 | `src/content/{events,endings,codex,voices}.js` |
| 规则判定 | `src/sim/{economy,combat,starMap,campaign,contracts}.js`（先看 `shared.applyEffects` 与 `economy.getMods`） |
| HUD/弹层文字与结构 | `src/ui/{hud,overlays,codex,util}.js` |
| 样式/响应式 | `src/styles.css` |
| 3D | `src/game/{titleScene,worldScene,models,worldFx,starScene,audio}.js` |
| 测试/验收 | `tests/*.test.mjs`、`scripts/{playtest,qa,check-content,shot}.mjs` |
| 事实速查 | `docs/canon-brief.md` |
