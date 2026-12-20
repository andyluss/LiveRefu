# 《紫垓 · 环外长夜》独立 QA 审计报告

> 审计员：qa-auditor（独立于实现者与 lead 的主 QA 流程）  
> 审计时间：2026-12-20 19:30–19:56（Asia/Shanghai）  
> 被测：`http://127.0.0.1:8806/` 本地实例（未改任何产品代码）  
> 环境：macOS 27.3 (Darwin arm64) · Node v24.22.1 · Google Chrome 159.0.8154.108 `--headless=new` · 无第三方依赖（原生 WebSocket + CDP）
> 渲染：title 场景实测 `ANGLE (Apple, ANGLE Metal Renderer: Apple M1 Pro)`，`softwareGL:false`（非 SwiftShader 路径）  
> 截图：`screenshots/_qa/`（下文用相对 `docs/` 的链接）  
> 报告定位：与主 QA [`qa-report.md`](qa-report.md) 相互独立；本文只列亲自复现的结果。

## 0. 结论

- **没有致命 / 阻塞 / 高优先级缺陷**。标题→就任→事件→HUD→建造→训练→科技→市场/商约/采办→环务令→星图→更账→终局→灯谱→再开一局 的 1440×900 主流程全部真实鼠标/键盘走通。
- **确认缺陷 3 项**：2 项中（1280×720 星图主按钮被页脚遮挡 + 详情不可滚动；接战中单位逻辑格与渲染位置失配导致点选不中），1 项低–中（字段缺失的"部分损坏存档"继续后每帧未捕获 TypeError）。**均不阻塞交付**。
- 5 个自动化套件共 201 条断言记录：初报 188 PASS / 13 FAIL。逐条复核后 **12 条 FAIL 为测试夹具/测量误差**（收入漂移、资源不足、战斗损耗、ESC 先清选中、测试时长门禁等，见 §6），1 条为真实缺陷（QA-03）；另由 2 个定向下钻 probe 确认 QA-01、QA-02。
- 显著 warning：每次加载/切视口时 4–8 条 `WebGL: INVALID_OPERATION: texImage3D: FLIP_Y or PREMULTIPLY_ALPHA isn't allowed for uploading 3D textures`（three.module.js，非 error，不阻塞）。

| 严重度 | 数量 | 编号 |
| --- | --- | --- |
| 致命 / 阻塞 | 0 | — |
| 高 | 0 | — |
| 中 | 2 | QA-01、QA-02 |
| 低–中 | 1 | QA-03 |

---

## 1. 环境、命令与审计方式

- 浏览器：直接 `spawn` Chrome Headless，`--remote-debugging-port`，`Emulation.setDeviceMetricsOverride` 设 1440×900 / 1280×720 / 1024×768 / 390×844（390 时 `mobile:true`），`Input.dispatchMouseEvent` / `Input.dispatchKeyEvent` / `Input.insertText` 发**真实鼠标/键盘事件**（不使用 DOM `.click()` 驱动主流程，仅用 DOM 读取/滚动到元素）。
- 驱动脚本（全部在 `/tmp`，未写入仓库 `scripts/`）；结果 JSON 在 `/tmp/qa-auditor/results/`；存档检查点 `/tmp/qa-auditor/cp2.json`、`cp3.json`：
  - `s1-title.mjs` — 标题 / 图志 / 须知 / 声景 / 拖动 / 4 视口（40 PASS）
  - `s2-game.mjs` — 就任→事件→HUD→暂停/速度→建造落子/施工/拆除/取消（56 PASS）
  - `s3-units-econ-star.mjs` — 点选/框选/Shift/H/移动/攻击/接管→训练→科技→市场/商约/采办→环务令→星图→更账→二更（54 PASS）
  - `s4-flow-ending-edge.mjs` — ESC 层级→提前落更门禁→事件/更账/终局刷新→菜单存档续玩→终局/灯谱/再开一局→损坏存档（34 PASS）
  - `s5-responsive-edge.mjs` — 1280×720 的标题/HUD/星图/事件；空状态/双击（4 PASS，见 §7 局限）
  - `probe1–11.mjs` — 定向下钻（含 QA-01/QA-02 复现）
- 每次 Chrome 使用一次性 profile（干净 localStorage），跨套件通过 localStorage 检查点续玩（`cp2` 第 1 更、`cp3` 第 2 更）。
- 审计期间产品被 lead 更新过（`src/main.js` 19:36、`src/styles.css` 19:42）；本文所有结论均在最终版本上复核。QA-01 在 19:56 的最终 CSS 上复现，QA-02/03 在 19:52–19:54 复现。

## 2. PASS / FAIL 统计

| 套件 | PASS | FAIL（初报） | 复核结论 |
| --- | --- | --- | --- |
| s1 标题/图志/须知 | 40 | 2 | 2 条均为「可滚动容器内首屏外控件」误报（移动端图志横向导航、就任页纵向滚动） |
| s2 就任/事件/HUD/建造 | 56 | 3 | 3 条均为**资源被动收入**导致的 ±0.2 量化误差（扣费/返料/不退款本身正确，见 §6） |
| s3 单位/经济/星图 | 54 | 5 | 5 条均为夹具/时序问题（资源不足、战斗损失、ESC 先清选中、收入漂移） |
| s4 流程/终局/损坏存档 | 34 | 2 | 1 条为击杀赏金 +18 导致的资源比较误差；**1 条为真实缺陷 QA-03** |
| s5 1280 响应式/边缘 | 4 | 1 | 1 条为夹具 `watchTime=10` 未过 30 秒落更门槛；该套件中断后发现 **QA-01** |

**复核后：有效通过 200 条；确认缺陷 3 条（QA-01、QA-02 由下钻 probe 确认，不计入 201 条断言）。**

## 3. 已验证清单（通过项 + 证据）

### 3.1 标题 / 图志 / 须知 / 声景 / 拖动（s1）

- 3D 标题首帧正常：`frames=60, firstFrameMs=54.7ms, drawCalls=31, triangles=53334`；1440×900 无横向溢出、无越界控件、无裁切文本。
- 图志 8 章逐章真实点击切换全部正确（`8/8`，active 与内容 h2 对得上）；人物志 17 卡、年表 19 行、词条 43 条、灯谱 8 张（新档 8 张全 locked）。
- 图志打开时标题场景暂停（`paused=true`，`frames 87→87`），`Esc` 关闭后恢复（`frames 112→154`，`paused=false`）；「灯谱」按钮直达 endings tab；右上 ✕ 可关。
- 图志内容滚轮滚动有效（scrollTop 0→287）。须知 12 条、可滚轮滚动（0→271）、页脚「知道了，点灯去」可关，关闭后标题场景恢复（201→237 帧）。
- 声景开关：`aria-pressed false→true`、文案「声景 关→开」、`audio.enabled` 同步，再点关闭；无报错。
- 标题拖动行星：真实 pointer 拖动 (950,330)→(1110,390) 后 `yaw 0→0.13`、`pitch 0→0.036`。
- 4 视口标题无横向溢出/无 off-screen 控件：1440×900、1280×720、1024×768、390×844（390 导航按设计隐藏「灯谱/怎么掌灯」，灯谱仍可经图志 tab 到达）。
- 390×844 图志可打开、可切章（felin）、可 Esc 关闭；须知 390×844 正常；就任 390×844 可滚动到 CTA。截图：`qa-01` `qa-02` `qa-03` `qa-04` `qa-05` `qa-06-*` `qa-07` `qa-08` `qa-09`。

### 3.2 就任 → 一更事件（s2）

- 四出身逐一点击：`aria-checked` 单选正确、`.oc-selected b` 与 CTA 文案同步（井架里长起来 / 不夜街的账房 / 机工坞的学徒 / 六署退职通信官）；选 `well` 后 `state.origin='well'`，起始信任/资源加成生效（vein 60）。
- 确认后 283 ms 建立 state、287 ms 世界场景、288 ms 弹事件；世界沙盘无 fallback。
- 一更「断灯之后」：3 个选项、每项 6–8 个 effects chip（含资源/信任/舆情/灯志）；`Esc` 不能关、`Space` 不暂停；事件期间更漏冻结（`watchTime/elapsed` 1.3 s 内不变）。
- 真实点击 `w1_open`：phase→playing、modal 关闭、效果逐项正确（compute −10、authority −5、neon +3、machine +2、net +7、street +3、leverage −4→clamp 0）；`eventChoices.evt_blackout='w1_open'`；电波写入 outcome；再次调用 `resolveEvent` 被拒（`ok:false`）；随后更漏开始走（watchTime 1.36）。
- 截图：`qa-10-origin-1440x900.png`、`qa-11-event-1440x900.png`、`qa-30-event2-1440x900.png`。

### 3.3 HUD、暂停/速度、建造（s2）

- 顶栏 5 资源与 state 一致、更名/更次/时间正确；左轨 7 项；HUD 1440×900 无溢出、无不可点控件。
- 暂停：点击 `#tb-pause` → `ui.paused=true`、aria-pressed、`#pause-banner` 显示、`watchTime` 1.734 冻结 0.9 s；再点恢复（1.734→2.465）。空格与数字键 1/2/3 同样生效；实测速度 2×→2.01、3×→2.99 倍率。
- 建造面板 11 项齐全（挥冰井/堇晶井/氦三塔/燃灯站/鸽笼居舱/守备坞/镜域中继/不夜集市/哨戒塔/义体诊所/远航埠）。
- 真实鼠标落子「挥冰井」(@1,7)：选卡后 hint/选中栏切「正在布置」；合法格悬停 `ghost={type:ice_rig,c:1,r:7,valid:true}`；非法格（(0,0) 冰脊）`valid:false` + 原因「这里是冰脊或甲烷湖…」；点击落子成功 `b31`，扣费 `{ice:17, ore:28, lumen:26}` 与实际扣减一致（含 0.19 收入漂移）、`placingType` 清空、toast「已动工：挥冰井」；进度 8%→24%→完成（3× 下 753 ms）；选中显示「运转中」+ 拆除按钮。
- 拆除已完成建筑：确认弹层 → 移除，返料 40%（按收入漂移修正后 ice 6 / ore 11 / lumen 10，等于 `floor(0.4×cost)`）。
- 拆未完成「哨戒塔」(@4,8)：选中栏「施工中 6%」→ 确认文案「材料不退」→ 移除且资源不变（drift 仅收入 0.65）。
- 右键取消放置（不弹菜单/模态）；`Esc` 先取消放置、面板保留（`placingType=null, panel='build'`）。
- 截图：`qa-12-hud-1440x900.png` … `qa-20-building-under-construction.png`。

### 3.4 单位、镜头、战斗、接管（s3；从 cp2 继续）

- 点选夜巡队 → 选中栏「夜巡队」+ HP 条 + 操作按钮；Shift 点选另一队 → ×2；Shift 再点 → 切换取消；点空地清空（回到「等你的下一道灯令」）；**框选**矩形拾取 ≥2 队（含 u4/u5）；`H` → 4 个作战单位（3 夜巡 + 1 萤火）。
- 右键地面 → `order='move'`、path 非空；2× 下 1.8 s 后单位 `c/r` 变化（已移动）。
- 用 `makeUnit` 在 (5,8) 放 1 个 vein 测试巡逻队（hp 55）：选中 u4+u5 右键敌单位 → 两者 `order='attack', target.kind='unit'`；2× 交火后 `stats.kills` 0→1，敌单位死亡（真实弹道/伤害/击杀结算）。
- 街区接管：`makeUnit` 在 nightstreet 旁放 3 个玩家巡逻队，把街区 hp 临时设 24、4 名守军 hp 设 7（测试夹具）→ `H` 全选 → 真实右键街区格 (11,7) → `target.kind='district'`；3× 下真实寻路/交火/炮台 → 捕获：`owner='player'`、`flags.captured_nightstreet=true`、`stats.districtsCaptured=1`、`trust.neon 48→23`（−25）、电波「街区易手」；点击街区 → 选中栏显示归灯席。`qa-21`…`qa-23`。
- 镜头：`D` 按住 400 ms → `target.x -0.15→4.88`；`E` 400 ms → `yaw 0→0.40`；滚轮 300 → `dist → 34.78`；`F` → goal.target 回到归灯点 `(-6.50, 2.25)`。全程 0 error。
- **注意**：本次战斗触发 QA-02（见 §4）。

### 3.5 训练 / 科技 / 市场 / 商约 / 采办 / 环务令（s3）

- 守备面板：5 张单位卡、5 个守备坞说明、队列空态；真实点「训练 夜巡队」→ 队列 1/8 + 进度条 + 取消按钮；3× 下剩余时间下降；取消 → 队列清空并**返还一半**资源；再训练 → 完成（电波「〔守备坞〕夜巡队编成…」；`u299` 生成在 (1,5)，`spawnAt=41.873`）。期间因测试触发的连环战斗，原有单位有 8 个阵亡（`stats.losses=8`），所以"队伍数量 +1"断言不成立（夹具/战斗损耗，非训练失败）。
- 科技面板 12 卡 / 3 支；真实点「深冷提纯」立项 → `researching={id:'cryo_refine',remaining:22,total:22}`、扣 compute 26/lumen 35；3× 推演完成 → `tech.unlocked=['cryo_refine']`、卡片 is-done、`researching=null`。
- 夜市面板：数量 5/10/25/50 按钮切换 `ui.tradeQty`（逐个点过）；卖 5 冰晶 `ice−5, lumen+11`；买 5 堇晶 `ore+5, lumen−28`。
- 商约「井口急单」交付：`status='done'`、`ore−36`、`lumen+210`、vein 信任 +3、`stats.contractsDone=1`；其余未交商约在更末过期（更账列出）。
- 采办：三种签收按钮（足额/报损/转包）齐全；当时因买料后 ore 18 < 26，报损/足额 disabled（正常资源约束），转包可用（未点，主 QA 已覆盖）；更账显示「六署采办单逾期：六署 −4、灰隼 −1」。
- 环务令：6 令 + 5 方信任行 + 9 项罗盘；真实点「投放声量」→ `orders.feed_net=24`、`net+6, neon+2, authority−1, lumen−28`；按钮 disabled + 「24 秒」倒计时，且 1 秒后 24.0→22.2；冷却期间再点无效。
- 截图：`qa-24-train-panel…` `qa-24b-train-complete…` `qa-25-tech-panel…` `qa-26-market-panel…` `qa-27-council-panel…`。

### 3.6 星图（s3）

- `M` 打开：`#star-overlay`、3D canvas 886×719、`starScene` 就绪、6 个已探明站点、默认选中霜畿；1440×900 无溢出、无不可点控件。
- 真实点「盐臼」→ `starSelected='yanjiu'`、详情 h2=盐臼、测绘按钮可用；打开星图后更漏继续（124.55→125.47）。
- 测绘：真实点「发射测绘探针」→ `sites.yanjiu.action={type:'survey',total:6}`、扣 compute 6/lumen 12（断言因收入漂移误报，数值本身对）；remaining 改 0.25（加速）→ surveyed=true、揭示中环三站（revealed 6→9）。
- 设标：选霜畿 → 点「设立信标 · 与矿盟竞速」→ `action.claim`、claim 3.9→8.2、rivalClaim 33.25→33.43 同时走；remaining 改 0.3 → `owner='player'`、`stats.sitesClaimed=1`、`#aux-sites` 1/12。
- `Esc` 关闭；再开 `M`：`starSelected`、`shuangji owner=player`、`yanjiu surveyed=true` 均保留。
- 星图打开时把 `watchTime` 推到 149.85 → 自动 `closeStarOverlay()` + 更账弹层出现（phase 正确转 `watchEnd`）。
- 截图：`qa-28-starmap-1440x900.png`、`qa-28b-starmap-survey.png`、`qa-28c-starmap-claim-race.png`。

### 3.7 更账 / 下一更 / 存档续玩 / 终局 / 灯谱（s3、s4）

- 一更更账：标题「一更 · 落钥」、5 资源格、5 信任 chip、8 格统计、行文案（商约过期 3、采办逾期、漂移）；点「进入 二更 · 矿灯 →」→ 事件「深井三号，二十三个名字」、3 选项、黑潮 3 台失联机群生成；选择 → playing。
- 提前落更门禁：`watchTime=5` 时点「落更」→ toast「再守一会儿：至少守过 30 秒（还有 25 秒）」，无报告；`watchTime=31` 再点 → 报告出现，正文「你在更漏走完前主动落了更」；「进入 三更 · 假面 →」→ 事件「白露没有笑」。
- **刷新于事件**：`Page.reload` → 标题显示「继续上回」（第 3 更）→ 进入后事件弹层重开（标题/3 选项），此前的 `evt_blackout/evt_mine` 选择仍在。
- **菜单 → 保存并回标题 → 继续上回**：标题 hint「在途：第 3 更 · 井架里长起来」；继续后 watch 3 / phase playing / choices `evt_mask='w3_lift'` / 面板 null / 星图 false / 选中 0 / 无弹层（均回到安全 UI 状态）；lumen 346.78→365.40 的差与「继续后击杀 1 台 rogue 的 +18 赏金 + 0.62 收入」吻合（战斗仍在继续），非异常。
- **刷新于更账**：watch 3 到点 → `watchEnd` 报告 → reload → 继续 → 仍是「三更 · 假面」更账（按钮「进入 四更 · 军单 →」）→ 点 → 四更事件「第四页」→ 选择 → playing。
- **ESC 层级**（实测顺序）：空 → 菜单；菜单 → Esc 关；面板 → Esc 关；有选中 → Esc 先清选中；放置中 → Esc 先取消放置（面板留）→ 再 Esc 关面板；星图 → Esc 关；图志/须知/确认/菜单 → Esc 关；**不会**在清选中/取消放置时误开菜单。
- **终局**：`watch=7, watchTime=149.8` + 满足 common 门槛（trust 70/70/70/70/70、net 70、street 66、leverage 5、pop 32、5 站 player、core 100%）→ 七更更账「七更 · 启明」→ 按钮「迎接启明 · 看终局 →」→ ending 屏：`data-ending=common`、h1「万灯共治」、12 行统计、灯谱 1/8、3 个按钮、`localStorage['zigai-ledger-v1']='["common"]'`。
- 终局「翻开图志」→ 图志 modal 打开（仍在 ending 屏）→ Esc 关闭回 ending；「回到标题」→ 标题「灯谱 1 / 8」+ 主按钮「看上一回的终局」；再点 → 回 ending；**刷新于终局** → 标题仍「看上一回的终局」→ 进入 ending；「再掌一回灯」→ 就任 4 卡 → 选 `machine` → 新局 watch 1、origin machine、event 1、choices `{}`、unlocked `[]`、ledger 仍 `["common"]`。
- 截图：`qa-29-report-1440x900.png`、`qa-31-menu-1440x900.png`、`qa-32-report-early-1440x900.png`、`qa-33-report7-1440x900.png`、`qa-34-ending-common-1440x900.png`、`qa-35-title-ledger-1.png`、`qa-36-ending-after-reload.png`。

### 3.8 边界：空状态 / 双击 / 损坏存档（s4、s5）

- 空选中态正常（默认「等你的下一道灯令」）。
- 「没有资源」：把 resources 置 0 → 建造面板 11 张全 `.is-poor`；点卡只弹「资源不足，还差一点才能布置挥冰井」，不进入放置；市场 6 个买卖按钮全部 disabled、暗盘 0 个（未建不夜集市）。
- 「没有守备坞」：移除 garrison 后守备面板显示「需先建守备坞」、巡逻队/萤火训练按钮 disabled（锁文案正确）。
- 暗盘：确认**建集市前** 0 个 `black-sell` 按钮、说明文案为「建成『不夜集市』后开放暗盘出货」；**建成后开放暗盘按钮并实际卖出** 这一步本次独立审计因资源不足（ore 18 < 45）未闭环，列为未闭环项。
- 双击「投放声量 发令」只生效 1 次（`stats.ordersUsed +1`、冷却 24、lumen 仅 −28）；双击图志章导航幂等（仍 felin、无 error）。
- 损坏存档：
  - 非法 JSON `"{broken json"` → 标题回落「接灯上任/尚无在途的灯」，点入就任页正常。✔
  - `{v:1,state:{version:99,watch:1}}` + 坏灯谱 → 回落无存档、灯谱 0/8，无崩。✔
  - **字段缺失的 version=1 存档** → 标题当有效存档「继续上回」→ 进入 game 后每帧 TypeError（QA-03）。
- 损坏存档截图：`qa-37-corrupt-partial-save.png`。

### 3.9 响应式 / 视觉

| 视口 | 标题/图志/须知/就任 | 游戏 HUD | 星图 | 事件 | 更账 | 终局 |
| --- | --- | --- | --- | --- | --- | --- |
| 1440×900 | ✔ 全部截图 | ✔ 无溢出/坏控件 | ✔ | ✔ | ✔ | ✔ |
| 1280×720 | ✔ 标题 | ✔ 无溢出 | ⚠ **QA-01 遮挡** | ✔ 无溢出 | 未截（s5 中断） | 未截（s5 中断） |
| 1024×768 | ✔ 标题 | 未测 | 未测 | 未测 | 未测 | 未测 |
| 390×844 | ✔ 标题/图志/须知/就任 | 未测 | 未测 | 未测 | 未测 | 未测 |

- 1440×900：所有主要弹层/屏幕横向 `scrollWidth == innerWidth`，无越界不可滚控件、无裁切文本（`auditLayout` 逐控件 hit-test）。
- 1280×720 标题/HUD/事件：无横向溢出、无不可点控件（HUD 与 event 的 audit 均 0 bad）。**星图** 1 个坏控件（QA-01）。
- 390×844 的标题/图志/须知/就任：无横向溢出；首屏关键按钮可见（`接灯上任` 等）；图志为横向滚动导航（可滚动，非缺陷）。
- 1280×720 事件卡三个选项高度 126 px 一致，可点。
- 1280×720 星图截图：`qa-42-starmap-1280x720.png`；HUD：`qa-41-hud-1280x720.png`；事件：`qa-43-event-1280x720.png`；标题：`qa-40-title-1280x720.png`。
- lead 在审计期间把 390 就任 CTA 改为底部固定条（`qa-09b-origin-mobile-sticky.png`，lead 提供，我未复核修复后版本）。

### 3.10 控制台

- 除 QA-03 的部分损坏存档场景外，所有套件 `console error / uncaught exception` 均为 0；`Network` 无 4xx/5xx。
- 反复出现（每次加载/视口变更 4–8 条）的 warning：
  `LOG: WebGL: INVALID_OPERATION: texImage3D: FLIP_Y or PREMULTIPLY_ALPHA isn't allowed for uploading 3D textures`（`vendor/three.module.js`）。
  3D 画面正常（标题/沙盘/星图均渲染），非 error；建议 lead 查 titleScene 的 Data3DTexture 上传（`flipY/premultiplyAlpha`）或忽略。

## 4. 缺陷列表（可复现）

### QA-01 · 中 · 1280×720 星图详情底部「设立信标」按钮被页脚遮挡且详情区不可滚动

- **位置**：星图（余垓天图）→ 右侧站点详情 `#star-detail` / `.star-foot`；`src/styles.css` `.star-side` / `.star-main`。
- **复现**：
  1. 1280×720 窗口进入任意进行中的第 1 更存档（或 cp2 续玩）。
  2. `M`（或点左轨「星图」）打开星图；默认选中「霜畿」（已是已测绘未占站点）。
  3. 观察右侧详情底部：`[data-action=site-claim][data-site=shuangji]` 按钮 `top=648.66, bottom=684.25`；`.star-foot` `top=662.39, bottom=697.39` → 按钮下半 22 px 被页脚压住；`document.elementFromPoint(按钮中心 1074,666)` 返回 `FOOTER.star-foot`（不是按钮）。
  4. 对 `#star-detail` 滚轮/设 scrollTop：`scrollHeight == clientHeight == 479`、`scrollTop` 恒 0 → **无法滚动露出按钮**。
- **预期**：1280×720 下星图可用：按钮完整可见可点，或详情区可滚动。
- **实际**：只能点按钮顶部约 14 px（648.7–662.4）；按钮中心命中的是页脚；滚轮无效。`#star-side`（grid item）未设 `min-height:0`，其内容高度溢出 `.star-main` 行并压到 `.star-foot` 下面，导致 `.star-detail` 的 `flex:1; min-height:0; overflow-y:auto` 没拿到受限高度（`scrollHeight=clientHeight`）。
- **截图**：`../screenshots/_qa/qa-42-starmap-1280x720.png`、`qa-probe-starmap-1280-top.png`、`qa-probe-starmap-1280-scrolled.png`（滚动后位置未变）。
- **是否阻塞**：否（可点顶部细条；1440×900 正常；其它分辨率未验证）。
- **建议修复**：`src/styles.css` 给 `.star-side` 加 `min-height: 0; overflow: hidden;`（必要时 `.star-main { overflow: hidden; }`），让 `.star-detail` 真正可滚动；随后在 1280×720 / 1024×768 检查按钮可见/可点。

### QA-02 · 中 · 接战中单位 `c/r` 与渲染位置 `px/pz` 失配 → 点击画面上的单位选不中（逻辑格“错位一格”）

- **复现**（自然触发，无需改 state；在二更黑潮接战时）：
  1. 二更开始（rogue wave 生成）后，我方夜巡队 (1,5) 因 `aggro=2` 自动接敌（目标为靠近的 rogue 无人机，位于 (1,3) 一带）。
  2. 该单位沿 path `[{c:1,r:4}]` 移动；当它到达 (1,4) 格心时 `px=-9.96, pz=-0.75`，`c=1,r=5`（`pathIndex` 仍 0）。
  3. 下一 tick 目标进入 1 格距离，`tickUnits` 的 `if (dist <= def.range) { u.path=[]; ... }` 分支直接清空 path，**不再经过 `advanceMove` 的“到格心同步 c/r”分支**；此后 `order='attack'`、`path=[]`、`c=1,r=5`、`px,pz` 停在 (1,4) 中心。
  4. 真实点击单位在画面上的位置（`worldToScreen(u.px,u.pz)`≈(231,429)）：`screenToHex(231,429)={c:1,r:4}` → `selectAtHex` 在 (1,4) 找不到玩家单位 → 选不中（若 (1,4) 有敌方单位则改为选中敌人，实测 `ui.inspect={kind:'unit',id:'u418'}`）；改点空着的 (1,5) 反而选中它。**框选（用 px/pz）与 H 全选仍可用**。
- **预期**：点击（可见的）单位应选中它；`u.c/u.r` 与 `u.px/u.pz` 一致。
- **实际**：`c=1,r=5` vs 渲染在 (1,4) 格心；点选失败。攻击距离/索敌也按旧格计算。这是自动接敌（目标移动）下的常见时序。
- **证据**：`probe8` 采样（t=0.85 `c:1,r:5,px:-9.96,pz:-0.75,order:'attack',path:[{1,4}]` → t=0.97 `path:[], cooldown:0.75, hp:119`，c/r 未变）；`probe7`（`worldToScreen` → `screenToHex={c:1,r:4}`，而 unit.c=1,r=5；点击后 `selectedUnits=[]`）；`probe9`（点击后 `ui.inspect={kind:'unit',id:'u418'}`）。无截图（状态级）。
- **是否阻塞**：否（框选/H 仍可操作）。
- **建议修复**：在 `tickUnits` 因射程清空 path 时，若 `pathIndex < path.length` 或 `u.px/pz` 已离开 `u.c/u.r` 格心，则 `u.c/u.r = worldToHex(u.px,u.pz)`；或统一用 `px/pz` 推出当前 hex 来算距离；另加“c/r 与 px/pz 的格心一致性”断言。

### QA-03 · 低–中 · 字段缺失的“部分损坏”存档被当作有效存档 → 进入游戏后每帧 TypeError，续玩不可用

- **复现**：
  1. 在**标题页**（游戏屏 beforeunload 会 `saveGame()` 覆盖，必须先回到标题）写 `localStorage.setItem('zigai-save-v1', JSON.stringify({v:1, state:{version:1, watch:1}}))`，刷新。
  2. 标题主按钮显示「继续上回」，hint「在途：第 1 更 · 执灯人 · 刚刚」。
  3. 点击 → 进入 game 屏；每帧未捕获：
     `TypeError: Cannot read properties of undefined (reading 'unlocked') at getMods (src/sim/economy.js:34) → getDerived (economy.js:168) → updateHudLive (src/main.js:503) → frame (src/main.js:1545)`；HUD 无法正常更新。
  4. 因为 `beforeunload` 仍会 `saveGame()`，坏 state 会被再写回；刷新后仍「继续上回」坏档（循环），只能手动清 `localStorage`。
- **预期**：与非法 JSON / 版本不符一样回落「无存档 → 接灯上任」；或提示存档损坏并提供清档；不应未捕获异常。
- **实际**：`readSave→deserializeState` 只做 `version===1 && typeof watch==='number'` 与 9 个字段的浅修补；`resources/trust/meters/buildings/units/tech/sites/districts/pop` 等缺失不拦截 → 渲染与 `getDerived/getMods` 逐帧抛错。
- **截图**：`../screenshots/_qa/qa-37-corrupt-partial-save.png`（进入后的 broken game 屏）。异常堆栈见 `/tmp/qa-auditor/results/s4-flow-ending-edge.json` → `partialSave.newErrors`。
- **是否阻塞**：否（需人为写坏 localStorage；正常启动/崩溃不会产生这种形态）。
- **建议修复**：`readSave()` / `deserializeState()` 校验顶层必备结构（resources、trust、meters、buildings、units、tech.unlocked、sites、districts、pop…），不合格返回 null；或在 `loadSavedGame` 用 try/catch + 顶层校验，失败时清档并 toast「存档损坏，已回到标题」而不是进游戏。

## 5. 可疑但未证实 / 观察（不是确认缺陷，供 lead 判断）

1. **已接管街区 HP 归零后的状态**：s3 中我方接管不夜街后，混战把它打到 `owner:'player', hp:0`（`cp3`）。`hitDistrict` 仅对 `owner !== 'player'` 触发失守；`tickDefenses` 因 `d.hp<=0` 跳过防御 → 变成“己方 0 血空壳街区”，不会失守、不提供防御。是否符合设计待确认（合同只定义了归灯站失守即败）。
2. **WebGL warning（6–8 条/次加载）**：见 §3.10；非 error，3D 渲染正常；建议查 titleScene 的 3D 纹理上传。
3. **战斗损耗观察**：二更+3× 期间，8 个我方单位在 ~25 秒内阵亡（含 2 工蜂、无人机），其中含我夹具设置的“守军 hp 7 / 街区 hp 24”。只记录现象，不做平衡结论。
4. **暂停时的操作**：暂停只冻结 `tick`（计时/生产/施工）；选单位、切面板、发指令仍可用（建造会扣料但暂不施工）。代码未禁止，合同未要求禁用 → 记为观察而非缺陷。
5. **390×844 标题隐藏「灯谱 0/8」与「怎么掌灯」**（`@media max-width:820/420` 隐藏 `.nav-ledger` 与 `.btn-quiet`）：设计取舍；灯谱仍可经图志 tab 到达；无功能阻断。
6. **`Esc` 优先清 `ui.inspect`（点到敌人）再关面板**：行为一致；测试初期误判为 FAIL，复核为正常层级。
7. **暗盘/采办未闭环**：s3 在完成训练/科技/买卖/商约后 ore 仅 18，导致采办「报损」与建「不夜集市」因资源不足不可用（正常约束）。本次独立审计未能在同一会话里实际建成集市验证建成后的 3 个暗盘按钮（已确认建集市前 0 个、条件文案正确）；主 QA 报告也未明确列出暗盘卖出断言。

## 6. 测试夹具 / 加速 / 误报复核（透明记录）

| 项 | 做法 | 原因 / 复核 |
| --- | --- | --- |
| 存档检查点 | `cp2`（第1更，watchTime≈21.5）、`cp3`（第2更） | 跨套件续玩用；不改变产品代码 |
| 提前落更 | `state.watchTime = 5` → 点落更被拒；`=31` → 点落更 | 验证 30 秒门禁，无需真实等 30 s；门禁本身真实生效 |
| 更账/终局 | `watchTime = 149.85`；终局设 `watch=7`、trust 70、net 70、street 66、lev 5、pop 32、5 站 player | 走真实 `finishWatch → report → advanceWatch → evaluateEnding` |
| 战斗 | `makeUnit` 在 (5,8) 放 1 个 vein 巡逻队（hp 55）；在 nightstreet 旁放 3 个玩家巡逻队并临时把街区 hp 设 24、4 守军 hp 设 7 | 直接在街区旁验证「选中→右键→寻路→交火→接管」；不写产品代码 |
| 科技 | `state.resources.compute += 40`（原 20 < 26 立项门槛） | 让 22–34 算力的 T1 科技可立项；推演仍真实计时 22 s（3×）完成 |
| 星图 | `yanjiu.action.remaining=0.25`；`shuangji.action.remaining=0.3` | 缩短测绘 6 s / 设标 16 s 等待；`action`、claim/rival 推进仍真实 tick |
| 终局续玩 | 终局后另开 `machine` 新局 | 验证 ledger 跨周目保留 |
| 误报 1–3（s2） | 「扣费 −16.81 而非 17」「返料 6.28/10.28 而非 6/10」「未完成拆除后 +0.65」 | 均为未暂停时 0.45–0.6/s 的被动收入漂移；按收入补偿后与 `ceil(cost×0.92)`/`floor(cost×0.4)` 精确一致 |
| 误报 4–8（s3） | 训练后人数 5→1；采办报损 disabled；无合法集市格；ESC 关闭面板失败；测绘扣费差 | 全部为夹具/状态时序：战斗损失单位、ore 18<26、ore<45 无集市、`ui.inspect` 先于 panel、1s 收入漂移；逐条已解释，不是 bug |
| 误报 9（s4） | 继续上回后 lumen 346.78→365.40 | 继续后 1 台 rogue 被击杀 +18 赏金 + 0.62 收入；其余 phase/choices/panel/star/sel 全对 |
| 误报 10–11（s1） | 390×844 图志 8 个 nav 按钮「inView=false」、就任 4 卡/CTA 在首屏外 | 均为 `overflow:auto/scroll` 容器内可滚动项；非缺陷（已把 scrollable 从 bad 中剔除） |
| 误报 12（s5 crash） | 设 `watchTime=10` 后 `requestFinishWatch` 被 30 秒门禁拒绝 → 等待 report 超时 | 测试脚本夹具错，改为 31；不影响产品 |
| headless 伪影 | CDP `rawKeyDown` 派发按键会让 Chrome 159 headless 把 `document.visibilityState` 置 hidden → rAF 停转（我们自己的 rAF 计数也停 3） | 测试脚手架伪影：改用 `type:'keyDown'`（不带 nativeVirtualKeyCode）后 `visibilityState` 保持 visible、按键生效；**不是产品 bug**。与主 QA 报告的「headless 偶发 hidden」一致 |

## 7. 未覆盖 / 局限

- 因 lead 要求及时收尾，以下未在本次独立审计中完成：
  - **1024×768 与 390×844 的游戏内屏幕**（HUD / 星图 / 事件 / 更账 / 终局）未截图/未 audit；1280×720 只覆盖到 标题 / HUD / 星图 / 事件（s5 在 report 前中断），更账/终局未截。
  - 1280×720 星图遮挡之外，**1024×768 / 390×844 是否存在同类 `.star-side` 溢出未验证**（从 CSS 推断 1024×768 同构风险高）。
  - 暗盘实际卖出、采办三选一的三项在本次独立会话里未全部点击（资源不足）——主 QA 报告称其已覆盖「三签收按钮齐全、转包灰隼」；暗盘本次未闭环。
  - 390×844 移动端 HUD 的可用性未测。
  - 长时间（>10 分钟）性能/内存仅粗略观察：1440×900 下主循环未见卡死，3× 加速下速度倍率准确；未做 fps 采样。
  - lead 的移动端就任 CTA 固定条修复未由我复核（`qa-09b-origin-mobile-sticky.png` 为 lead 截图）。
- 全部结论基于 Chrome 159 headless；未测 Safari / Firefox。

## 8. 建议修复顺序

1. **QA-01**（1280×720 星图按钮遮挡）：一行 CSS 级修复，优先级最高——它出现在合同要求「1280×720 可用」的必测视口，且挡的是星图主操作「设标」。
2. **QA-02**（接战中 c/r–px/pz 失配）：影响点选与距离判断，建议在 `tickUnits`/`advanceMove` 修正并补一条“单位 c/r 与格心一致”的测试。
3. **QA-03**（部分损坏存档）：在 `readSave/deserializeState` 增加顶层结构校验 + 回退清档 toast。
4. 清理 `texImage3D` WebGL warning（可选）；确认 §5.1 的 0 血己方街区是否设计预期。

---

*配套数据：`/tmp/qa-auditor/results/*.json`（s1–s5 断言明细、auditLayout 原始数据、注入记录）。所有 `/tmp` 文件为临时审计物，不属交付。*
