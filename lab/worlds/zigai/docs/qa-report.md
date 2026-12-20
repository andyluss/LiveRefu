# QA 与验收报告

> 目标版本：1.0.0（2026-12-20）· 1.0.1 标题星球拖动 · 1.0.2 自转方向修正 · 1.0.3 弹窗点击窗外关闭 · 1.0.4 图志 03 卷章点击修复（2026-12-20 20:54）  
> 环境：macOS 26（Darwin arm64）· Node v24.22.1 · Google Chrome 159 Headless（`--headless=new --enable-unsafe-swiftshader`）· 1440×900，另测 1280×720、1024×768、390×844。  
> 关联：[`README.md`](../README.md)、[`balance-notes.md`](balance-notes.md)、[`design-notes.md`](design-notes.md)、独立审计 [`qa-independent.md`](qa-independent.md)（由独立 QA 代理另行产出）。

## 1. 结论

| 检查 | 命令 | 结果 |
| --- | --- | --- |
| Node 单元测试 | `npm test` | **31 / 31 PASS**（约 0.16 s） |
| 自动试玩 / 八终局可达 | `npm run playtest` | **8 / 8 PASS**（common / vein / neon / falcon / machine / drift / dark / hegemon） |
| 内容与接线健康检查 | `npm run check` | **105 PASS / 0 FAIL**（见 §2） |
| 真实 Chrome 全流程 | `npm run qa` | **162 / 162 PASS**，0 console error / 未捕获异常；12–14 条 headless WebGL 驱动 warning（见 §5） |
| 独立 QA 审计 | 独立代理，见 `docs/qa-independent.md` | 201 条断言；初报 3 项缺陷（2 中 + 1 低–中，无阻塞/高）→ **已全部修复并回归**；38+ 张 `screenshots/_qa/` |

产品状态：**可交付**。核心玩法（RTS 微操 + 4X 星图/贸易/科技/外事 + 七更事件 + 八结局）、三套 3D 场景、图志/须知/灯谱、存档续玩、桌面与移动阅读面均已真实验收。

## 2. 静态检查

`npm run check` 执行 `scripts/check-content.mjs`，校验：

- **文件**：入口、主控、样式、服务器、三套 3D 场景、models/worldFx/audio、12 个 content 文件、9 个 sim 文件、测试、脚本、vendor、文档、截图目录等 50+ 文件存在。
- **内容**：图志 8 卷 / 17 人 / 19 年表 / 43 词条；7 事件 × 3 选项；21 个 flag 唯一且在 `canon-brief` 可查；event effects 键合法且幅度在红线内；8 结局 id 顺序固定且 `common` 新阈值（38 / 50%）已同步；五方配色、五街区、12 站点、11 可建建筑、5 单位、12 科技、6 环务令、4 出身、七更、守军/黑潮表。
- **地图**：14×10 行宽；起点/五据点/19 节点均位于可通行格；节点不重复、不压据点；三类节点数量充足；起始建筑/单位合法；黑潮边缘可通行（hex 单测另测连通与寻路）。
- **接线**：`index.html` 无重复 id、仅 1 个本地 module 入口；`src/` 与 `index.html` 无 `http(s)://` 外链、无外部 @import；所有 `data-action` 都有 `main.js` click 分支；三套场景动态 import；存档/灯谱 key 存在；package 脚本齐全；server 端口 8806 与目录穿越保护；README 链接三份 docs；world-bible 汉字量 / 文档非空。  
- 实际 PASS 数以 `npm run check` 末尾输出为准；当前为 **全部 PASS / 0 FAIL**（105 条，含 50+ 文件存在项）。

## 3. 浏览器全流程（`npm run qa`）

`scripts/qa.mjs` 自起 `serve.mjs 8818` 与 Chrome Headless，通过 CDP 发送**真实鼠标事件**（点击、左键拖拽框选、右键下令、幽灵悬停/落子）、**真实键盘事件**（Space、1/3、C、M、Esc、H）与少量 DOM `.click()`（表单式按钮），逐段断言 162 项。截图写入 `screenshots/01-…18-…png`（`QA_SHOTS=0` 可跳过）。

### 3.1 覆盖清单（全部 PASS）

1. **标题 / 图志 / 须知**：3D 标题挂载、主按钮/标题文案/灯谱 0/8、无横向溢出；1280×720 的 hero/footer/主按钮都在 720 内；声景开关与 aria；图志 8 卷/原地换卷/17 人/43 词/8 结局卡、打开时暂停标题 3D、Esc 关闭并恢复；须知 12 条、可关闭。
1b. **标题星球拖动（1.0.1 / 1.0.2，参考 xirang）**：悬停盘面 grab（`getComputedStyle=cursor:grab` + `.title-canvas--grabbable` + `hoverPlanet`）、盘外 default；**方向自检**：取 `planetMesh` 上朝向相机的局部点，`spin+0.15` 后屏幕 x 投影右移（实测 +~40px）→ spin 增大在画面中真的向右；真实按住盘面 → dragging、横向拖 150px → `spinAngle` **增大** >0.3 rad、拖动中 `dragVelocity` 已积累、松手 `spinInertia>0` 继续同向滑行、阻尼回落至 ≤15%；轻点 → `spinInertia>0.25` 前向轻推；盘外拖动不误触；`spinBy` 可拨相位；`prefers-reduced-motion`（CDP 模拟）停自动自转、仍可手动拖动且松手即停、恢复偏好后自动自转恢复。20 条断言全 PASS；`qa-48-title-spun.png` 为 `spinBy(1.7)` 后的换面截图（尘埃环不动）。
1c. **弹窗点击窗外关闭（1.0.3）**：图志卡片内点击不关、卡片内拖选到窗外不误关、从遮罩起落点击关闭图志并恢复标题 3D；须知/菜单/星图点窗外关闭；拆除确认点窗外＝取消（中继仍在）；一更事件与更账点窗外**不**关闭（必须决断/看账），只给提示。真实鼠标 9 条断言全 PASS。
1d. **图志卷章导航（1.0.4）**：真实鼠标连续点击全八卷与 03→01→02→03 共 12 次；每次 active 卷、正文 `data-chapter`、`elementFromPoint` 命中三者一致；第 03 卷装饰图 `position:relative` 且回到 `.codex-content` 版心（x=413, y=284, 842×156），不再 absolute 覆盖页眉/目录。
2. **就任 / 一更事件**：四出身可选、确认条同步、进入游戏（3D 沙盘无 fallback）、出身写入 state；「断灯之后」三选一+效果 chip；真实鼠标点选项；phase → playing；flag / eventChoices 写入。
3. **HUD / 键位**：顶栏 5 资源 + 7 项左轨 + 小地图 + 选中栏；默认电波/目标同步；空格暂停/继续与更漏冻结/恢复；数字 1/3 切速度；C 开图志阻断更漏、Esc 关闭；菜单 6 项、Esc 关闭；M 开/合星图（6 个已探明站点 + 尘影提示 + 3D 星图）。
4. **建造（真实落子）**：11 张建筑卡；选堇晶井→悬停 (1,4)→`worldToScreen` 坐标 → 真实鼠标移动/点击；幽灵/提示层；落子成功、扣费 24 堇、退出放置；真实更漏跑到完工、电波写入；建中继→右键取消 hab 放置；点选中继→选中栏→拆除确认→确认后消失、选中清空。
5. **训练 / 科技 / 选择 / 移动 / 战斗**：守备面板 5 单位；训练夜巡队→队列→完工 +1；科技面板 12 项/3 支；立项「夜港夜约」→真实更漏推演完成；点击选中巡逻队、选中栏命令；右键移动到 (4,4) 并真实到位；左键拖拽框选 + H 全选；在街区外 `makeUnit` 部署 10 名测试部队 → H 全选 → 真实右键不夜街 → 攻击指令 → 真实 tick 交火/寻路/炮台/守军 → 核心归零 → 所有权转 player、霓虹信任 −25、电波「街区易手」。
6. **余垓天图**：星图 3D 就绪；6 站点 + 尘影行；打开时更漏继续走；真实点击「霜畿设标」→ action.claim → 真实等待→ 100% 归灯席；站点列表即时 `is-mine`；切盐臼→测绘→揭示中环三站（寒垈/钝环遗骸/弦月背站）；站点持续产出（冰增长）；Esc 关闭。
6b. **1280×720 星图回归（QA-01）**：缩小视口→开星图→`#star-detail` 可滚动（scrollHeight>clientHeight、scrollTop>0）→滚到底后设标按钮完整位于详情区/页脚之上 → `elementFromPoint` 命中按钮 → 截图 `18-starmap-1280-fixed.png`。
7. **夜市 / 商约 / 采办 / 环务令**：3 牌价 + 4 契约；选 25 数量→真实卖 25 冰（冰−、币+）；商约交付成功；三签收按钮齐全，转包灰隼→暗账 +≥5、灰隼信任 +、状态 done；议事面板 5 方/6 令/9 项罗盘；真实点「夜市义演」→镜域 +≥4、冷却后按钮禁用；关闭面板。
8. **更账 / 二更 / 存档续玩**：更漏拨到 ≥31 秒（测试加速）→ 点默认侧栏「落更」→ watchEnd + 报告；报告含本更事件/资源/统计、己方街区 0/5；进入二更→二更事件「深井三号」→选择→playing；记录状态后 `Page.reload` → 标题「继续上回」/在途更次/出身 → 续玩恢复并接近原资源/信任/建筑/灯网；不重弹旧事件，3D 重挂；菜单「保存并回标题」→ 回标题→再续玩仍二更。
9. **终局与灯谱**：把 state 调至 common 门槛（`trust` 70/74/66/72/60，`net/street`70，`leverage`8，`pop`42，5 站归玩家，灯芯 100%，`watch`7，`watchTime`=150−0.25）→ 等自然更末 → 报告按钮含「启明」→ 点 → ending 屏：「万灯共治」、≥4 段正文、≥10 统计行、8 灯谱项、操作栏首屏可见、ledger 写入 localStorage；回标题灯谱 1/8、提示「已终结」；图志灯谱点亮 1 张；Esc 关闭。
10. **移动端 390×844**：标题无横向溢出、主按钮在屏内；图志铺满屏、无横向溢出；可退出回标题。
11. **部分损坏存档（QA-03 回归）**：标题页写入 `{v:1,state:{version:1,watch:1}}` → 刷新 → 主按钮「接灯上任」+「尚无在途的灯」、灯谱仍 1/8、0 error（坏档被 `isValidState` 拒绝）。
12. **控制台**：无 error/exception。

### 3.2 明确使用的测试加速（不在正常玩法中）

| 位置 | 加速 | 原因 |
| --- | --- | --- |
| 更账测试 | `state.watchTime = max(watchTime, 31)` 后点「落更」 | 验证「主动落更」入口，无需空等 150 秒；`requestFinishWatch` 的 30 秒门禁是真实的，单测另验证 <30 秒被拒绝 |
| 战斗测试 | 页面内 `await import('./src/sim/state.js')` → `makeUnit` 在街区外预置 10 个测试单位 | 让 162 项流程在 1–2 分钟内覆盖「真实选中→右键→寻路→交火→接管」；攻击、伤害、炮台、守军、接管、信任 −25 全部由真实 sim 处理 |
| 终局测试 | 脚本直接设置 `state` 至 common 门槛并置 `watch=7`、`watchTime=149.75` | 走完真实 `finishWatch → 更账 → advanceWatch → evaluateEnding → ending 屏 → 灯谱`；门槛数值的独立可达性由 `scripts/playtest.mjs` 用正常七更策略验证（8/8） |
| 无头测试稳定性 | 在 `resumeGame()`/启动时调用 `Page.bringToFront`、`Emulation.setFocusEmulationEnabled` | Chrome Headless 在约 20 秒后会偶发把页面判为 hidden 暂停 rAF；这是测试环境特性，不是产品 bug。真实浏览器前台不会发生；切后台时游戏本就不应继续走更漏 |

> `QA_DEBUG=1 npm run qa` 会打印等待期间的状态快照（暂停/阶段/更漏/建造进度/可见性），用于诊断。

### 3.3 逐项结果与截图

`npm run qa` 当前输出 **162 PASS / 0 FAIL**。截图：

| 文件 | 内容 |
| --- | --- |
| `screenshots/01-title.png` | 1440×900 标题页（紫垓行星/尘埃环/标题） |
| `02-codex.png` | 夜港图志 · 第一卷 |
| `03-howto.png` | 掌灯须知（12 条） |
| `04-origin.png` | 就任简报 · 四出身 |
| `05-event.png` | 一更事件「断灯之后」 |
| `06-world.png` | 夜港盆地 · 初始（机工出身） |
| `07-build-ghost.png` | 建造幽灵 + 节点提示 + 建造面板 |
| `08-train.png` | 守备坞训练队列 |
| `09-selection.png` | 选中巡逻队（含世界标签/选中栏） |
| `10-market.png` | 夜市、牌价、商约列表 |
| `11-council.png` | 议事、终局罗盘、五方灯契 |
| `12-starmap.png` | 余垓天图 · 霜畿 |
| `13-combat-captured.png` | 接管不夜街后的战局（混编 15 人、街区换色） |
| `14-report.png` | 一更更账 |
| `15-ending.png` | 终局 · 万灯共治（固定操作栏） |
| `16-mobile-title.png` | 390×844 标题（DPR2） |
| `17-mobile-codex.png` | 390×844 图志（DPR2） |
| `18-starmap-1280-fixed.png` | 1280×720 星图详情（QA-01 修复回归） |

独立审计代理另截了 `screenshots/_qa/qa-*.png`（标题/图志/须知/就任/1024×768/1280×720/390×844 等）；1.0.1 标题星球换面证据：`screenshots/_qa/qa-48-title-spun.png`。

## 4. QA 期间发现并修复的缺陷台账

| # | 严重度 | 发现 | 原因 | 修复 / 回归 |
| ---: | --- | --- | --- | --- |
| 1 | 高 | 开局 1 秒内己方工蜂战损，巡逻队/无人机自动交火 | 深井塔、机工坞离归灯站与初始站位过近；单位/守军索敌 3–4 格 | 移深井塔→(1,1)、机工坞→(8,9)、移初始站位；索敌 2；守军平时 2 格/警报 9 格；单测「开局和平」+ QA 建造前无战损 |
| 2 | 高 | 关闭图志/菜单时页面抛 `TypeError: Cannot read properties of null (reading 'type')` | Esc 分支 `closeModal()` 后继续读 `ui.modal.type` | `closeModal(); return;`；QA 全流程 Esc + 0 errors 回归 |
| 3 | 高 | 六署采办「报损」实际只扣 0.65 单位而非 65% | `procurementQuote` 对象展开顺序被 `inflate.consume=0.65` 覆盖 | 先展开再覆盖 `consume`；单测三模式；playtest 8/8 重跑 |
| 4 | 高 | common 可在六署信任 0、普通建筑全毁时触发，与「五方共桌」叙事不符 | 只检查均信与盟约数 | 新增 `minTrust≥38`、`corePct≥50%`；同步结局文案/canon/罗盘/单测；边界 37/38、49/50%、auth 0 测试 |
| 5 | 中 | 1440×900 终局屏的操作按钮在首屏外，需要滚动才看见 | `.ending-actions` 在长文末尾 | 固定底部操作栏 + 内边距；QA 断言操作栏在首屏；移动端适配 |
| 6 | 中 | 1280×720 标题页 facts/footer 被裁出视口 | 标题 hero 垂直间距过大 | `@media (max-height:790px)` 缩字号/间距；QA 断言 hero/footer/主按钮都在 720 内 |
| 7 | 中 | 关闭图志/菜单后偶发残留 toast 跨屏出现在终局 | 无统一清空；headless 定时器节流 | `showScreen()` 清空 `#toast-root`；终局截图无残留 |
| 8 | 中 | 混编选中时标题显示「夜巡队 ×15」，与实际兵种构成不符 | `unitGroupHtml` 用首单位名 | 多兵种 → 「混编守备队 ×N」，副标题列兵种；QA 截图回归 |
| 9 | 中 | 更账里「己方街区 1/5」把归灯站算入；`report.audit` 缺失 | `Object.values(districts)` 包含 homelamp；buildReport 未透传 | 只数 `CONTESTED_DISTRICTS`；`audit/expired` 入报告；单测 |
| 10 | 中 | 滚轮向下反而拉近（与 `zoomBy` 距离语义相反） | 误解 `zoomBy` 乘的是相机距离 | 改 `deltaY>0 → 1.1`；相机带平滑；无单测（交互观察） |
| 11 | 中 | 星图竞速测试 0.6s 未到 100；QA 测试中 `waitFor` 超时 | 测试对 99→100 的剩余时间估计过短；另 headless hidden 导致 rAF 停 | 测试推 99.5 + 等 5 秒；QA 加 `Page.bringToFront`（环境非产品） |
| 12 | 低 | 首次制作时 7 个 `.wip` 截图中星图/事件/加载态与最终略有差异 | 迭代中 | 最终截图统一由 QA 重拍；清理 `_wip-*` |
| 13 | 低 | `THREE.WebGLShadowMap: PCFSoftShadowMap has been removed` warning | 场景用了已移除常量 | world-3d 已改为 `PCFShadowMap`；该 warning 消失 |
| 14 | 低 | 采办/商约部分按钮文字/禁用状态在资源变动后偶发滞后 | 面板只在动作/新闻时重绘，资源是连续累积 | `updatePanelLive` 更新价格/冷却/研究/训练进度与建造卡可负担样式；动作点击时再次校验 |
| 15 | 低 | 事件首次点击无效 | 初版 `onGlobalClick` 漏 `resolve-event`/`advance-watch` case | 已补 case；QA 真实点击事件/更账按钮通过 |
| 16 | 低 | 390×844 就任页「以此身份接灯」在首屏 y≈1672，需下滚约 850px；独立 QA 审计指出 | 四个出身卡纵向排布，确认区在末尾 | ≤820px 改为底部固定确认条（含已选出身 + CTA，隐藏引语）；`origin-inner` 加 150px 底部留白；截图 `screenshots/_qa/qa-09b-origin-mobile-sticky.png` |
| 17 | 中 | 1280×720 星图详情底部「设立信标」被 `.star-foot` 压住且详情区不可滚动（独立 QA **QA-01**） | `.star-side` 作为 grid item 缺 `min-height:0`，内容溢出覆盖 footer | `.star-side{min-height:0;overflow:hidden}`；QA 新增 §6b 两步回归（可滚动 + 滚到底后 elementFromPoint 命中按钮）；截图 `18-starmap-1280-fixed.png` |
| 18 | 中 | 自动接敌在射程边缘清空 path 时不更新 `c/r` → 渲染位置与逻辑格错位，点图中单位选不中（独立 QA **QA-02**） | `tickUnits` 的 `dist≤range` 分支只清 path；`advanceMove` 仅在到格心时同步 c/r | `advanceMove` 每步后与 `tickUnits` 每 tick 开头用 `worldToHex(px,pz)` 回填 c/r（保留边角死区 null 语义）；新增 Node 回归单测「自动接敌中 c/r 始终与 px/pz 一致」 |
| 19 | 低–中 | 缺字段的部分损坏存档被当有效存档，「继续上回」后每帧 TypeError 且 beforeunload 回写坏档（独立 QA **QA-03**） | `deserializeState` 仅校验 version/watch 并轻量补字段 | 新增 `isValidState` 必需结构校验（资源/信任/指标/人口/科技/市场/街区/站点/建筑/单位/契约/统计/出身/ID 等）；残档 → `null` → 标题回落「接灯上任」。Node 回归 + QA §11 页面级回归 |
| 20 | 中 | 接管街区后己方原攻击单位继续开火，可把刚夺下的街区打到 `hp:0`（独立 QA 的观察） | `captureDistrict` 未清攻击者 target；`hitDistrict` 对己方街区仍扣血 | 夺点时清除所有瞄准该街区的玩家单位 target/order；`hitDistrict` 对非归灯站的己方街区直接忽略；Node 单测断言夺点后 12s HP 不变、无残留 target；规则写入 design-contract |

| — | 测试 | 自动化 QA 初始 `Space` 断言失败 | QA 在测试前已把游戏暂停；与产品无关 | QA 先 `resumeGame()` 再测空格；单测/QA 逻辑修正 |

## 4.1 独立 QA 审计（qa-auditor）

独立审计（不改产品代码）对标题→就任→事件→HUD→建造→训练→科技→市场→环务令→星图→更账→终局→灯谱→新局做了 5 套 CDP 套件、201 条断言 + 下钻 probe：**0 致命 / 0 阻塞 / 0 高**；13 条初报 FAIL 中 12 条经逐条复核为测试夹具/测量误差（收入漂移、资源不足、战斗损耗、ESC 先清选中、30 秒门禁等），**确认 3 项真实缺陷（QA-01/02/03）+ 1 项衍生观察（0 血己方街区）**，本报告 §4 的 #17–#20 即修复与回归记录：

- **QA-01**：1280×720 星图主按钮被 footer 遮挡、详情不可滚动 → 已修（#17）。
- **QA-02**：自动接敌时 `c/r` 与 `px/pz` 失配导致点选不中 → 已修（#18）。
- **QA-03**：缺字段残档被当有效存档 → 已修（#19）。
- 衍生观察：已接管街区被打到 0 血空壳 → 已修（#20，并明确「已接管街区不再易手，归灯站仍可被毁」）。
- 低优先：390 就任 CTA 首屏不可见 → 已改底部固定条（#16）；390 标题隐藏灯谱/怎么掌灯为紧凑导航取舍，已注明。

独立报告与截图：`docs/qa-independent.md`、`screenshots/_qa/`（qa-01…qa-47、probe 图；报告 §6 逐条列明测试加速与误报复核）。独立审计另确认：滚动/拖拽镜头、框选/Shift/H、真实战斗与接管、ESC 层级、刷新于事件/更账/终局、菜单存档续玩、终局→灯谱→再开一局、损坏 JSON/version 不符回落、空资源/无守备坞空状态、双击幂等均通过。

## 4.2 1.0.1 标题星球拖动自转（参考 xirang）

旧版标题拖动会把整个行星系（行星 + 尘埃环）一起转，松手弹簧回弹；1.0.1 按 xirang 标题星球的手感重做：

- **只转行星本体**：`planetMesh.rotation.y` 绕 `planetSystem` 的既有倾斜极轴改变自转相位（`SPIN_DRAG_GAIN=2.3`）；地表与云层同球跟随。尘埃环、弦月、空间站与相机视差不动；环影仍按 `planetSystem` 世界四元数，保持正确。
- **手感**：松手按拖动速度甩出惯性（`SPIN_INERTIA_MAX=4.8` rad/s、`SPIN_INERTIA_DAMP=1.75`/s），回落到 0.0125 rad/s 自转；轻点（<6px/<450ms）加 0.85 rad/s 前向轻推。
- **抓取范围**：只在行星圆盘（+ 抓取余量）内起拖；盘面 hover grab、拖动 grabbing、盘外 default 且不误转。`#title-canvas` 光标改由 `.title-canvas--grabbable / .title-canvas--dragging` 类驱动。
- **reduced-motion**：不自动自转、无惯性；仍可手动拖（松手停住）；恢复偏好后继续。
- **API**：`titleScene.spinBy(rad)`；`getMetrics()` 增 `spinAngle / spinInertia / dragVelocity / dragging / hoverPlanet`，旧 `yaw/pitch` 弹簧字段与 `dragGroup` 移除。提示与 aria 改为「按住星球 · 左右拖动拨转」。
- **1.0.2 方向修正**：1.0.1 的拖动符号写反（向右拖时星面向左走）；改为 `step = +(dx/radiusPx)*gain`（相机 +Z，rotation.y 增大 → 正面 +Z 向屏幕右）。QA 加入屏幕投影方向自检 + 反向断言，§1b 共 20 条；`npm run check` 增加符号守卫。
- **回归**：`scripts/qa.mjs` 新增 §1b 共 20 条断言（160/162 PASS）；Node 单测 31/31、playtest 8/8、check 105/105 未受影响。截图 `_qa/qa-48-title-spun.png`。`docs/qa-independent.md` 中关于 1.0.0 旧 yaw/pitch 拖动的测量是当时版本的历史记录。

## 4.3 1.0.3 弹窗点击窗外关闭

- **关闭范围**：图志（codex）、掌灯须知（howto）、菜单（menu）、确认（confirm，等同取消）与余垓天图（star）点击遮罩关闭；`event`（灯契决断）与 `report`（更账）是必须正面处理的阻塞层，点击窗外**不关闭**，仅 toast 提示（「先在灯契上做出决断，才能继续。」/「先看过这一更的账，再继续掌灯。」）。
- **不误关**：`pointerdown`/`pointerup` 都捕捉确认——只有按下与抬起都发生在 `.modal-backdrop` 本身，且 `click.target` 也是遮罩时才关；在卡片内点击、卡片内拖选文字到窗外、在卡片内按下却在窗外松开，都不会误关弹窗（QA 对图志做了真实拖选回归）。程序触发的 `detail===0` click 也允许关闭。
- **提示与文案**：图志/须知 footer、星图 footer 写明「点击窗外关闭」；README 操作段补充说明。
- **QA**：`scripts/qa.mjs` 新增 9 条真实鼠标断言（见 §3 1c）→ **160/162 PASS**；`npm run check` 增静态守卫 → **105/105**；单测 31/31、playtest 8/8 不变。无头 warning 12–14 条（均为加载标题的 texImage3D 提醒，非 error）。

## 4.4 1.0.4 图志 03 卷章后 01/02 卷章点不了

- **现象**：打开夜港图志点「03 灰湾里的灯网」后，用真实鼠标再也点不中「01 太阳照不到的地方」「02 九命号的孩子」（键盘/DOM `.click()` 仍能切，旧 QA 没抓到）。
- **根因**：`chapterPage()` 把卷章 visual 拼成 `ca-${visual}`；第 03 卷 `visual='grid'` → `.codex-art.ca-grid`，与装饰子元素类 `.ca-grid { position:absolute; inset:0; … }` 撞名。整块 `.codex-art` 被移出文档流，以 `.codex-book`（其祖先为定位上下文）为参照铺成 1178×156、从 (131,63) 开始盖住页眉与左侧目录；`elementFromPoint` 命中 `codex-art ca-grid`，nav 按钮真实点击落空。03 卷之前无 `ca-grid` 视觉类（其余 visual 的 CSS 都带 `.codex-art.` 前缀），所以只在 03 卷后触发。
- **修复**：卷章 visual 类统一改到独立命名空间 `ca-scene-*`（`codex-art ca-scene-planet/spectrum/grid/rings/street/ledger/belt/watch`），`.ca-grid` 只保留为 03 卷的装饰层；对应 CSS 选择器同步。03 卷装饰图回到版心 `(413,284) 842×156`，可正常滚动。
- **回归**：`scripts/qa.mjs` §1 改为**真实鼠标**连续 12 次点击卷章（01→…→08 且 03→01→02→03），断言 `activeIdx / page data-chapter / hitIdx` 三者一致，并断言 03 卷 art 为 in-flow 且位于 `.codex-content` 内 → **162 / 162 PASS**；`check-content` 增静态命名空间守卫 → **105 / 105 PASS**；`npm test` 31/31、`npm run playtest` 8/8 不变。无头 warning 12 条（texImage3D，非 error）。

## 5. 警告与未覆盖

### 5.1 Headless WebGL 警告（不阻塞）
最近一次（1.0.3）与 1.0.1/1.0.2 的 `npm run qa` 分别记录 **12–14 条 warning、0 error**：全部为 `WebGL: INVALID_OPERATION: texImage3D: FLIP_Y or PREMULTIPLY_ALPHA isn't allowed for uploading 3D textures`——分布在多次加载/重载标题时（每次 4–6 条，数量随时序略有波动）。`world-3d` 单独在 SwiftShader 下测其沙盘 0 logs，因此来源应在标题场景的 3D 纹理创建（未最终定位）。早先的 `glCopySubTextureCHROMIUM` 已在 `worldScene` 调整后消失。
这些仅出现在无头 SwiftShader/ANGLE 环境；`title-3d` 在其硬件环境自测记录 0 warning；不影响控制台「无 error」与全部功能。建议后续在真实 GPU 上复查并按需消除。

### 5.2 未覆盖 / 已知限制
- **移动端紧凑导航**：≤820px 时标题导航隐藏「灯谱 N/8」与「怎么掌灯」入口（灯谱可经「夜港图志 → 灯谱」到达，须知可经顶部「掌灯须知」到达）；这是有意的空间取舍，已在独立 QA 报告中注明。
- 只手工/自动跑了 macOS Chrome 159；未在 Firefox、Safari 真机逐项验证（代码只用标准 ES Modules / WebGL2 / WebAudio；Safari 需 16.4+）。
- 移动端只验收了标题/图志/须知/就任/终局的阅读面；触屏 RTS 微操（框选、右键）未设计为完整触控手势，HUD 虽紧凑但按桌面优先。
- 音频只验证 `enabled` 状态切换与无报错；没有做音乐质量/长期听感评估（headless 静音）。
- 未做 30 分钟以上连续挂机稳定性 / 内存泄漏测试；存档在 7 更末可无缝恢复；未测损坏 JSON 的所有分支（`deserializeState` 返回 null，标题按无存档处理，属代码路径）。
- `hegemon` 的自动可达性用预置测试部队验证（见 balance-notes），未自动从零攒出 20 人军；正常游玩资源/训练链与战斗链都已分别验证。
- 独立 QA 的发现与建议见 [`qa-independent.md`](qa-independent.md)；若与本文不一致，以复现步骤与当前代码为准，并在后续提交中修正。

## 6. 复现命令

```bash
cd lab/worlds/zigai
node --test tests/*.test.mjs     # 31 PASS
node scripts/playtest.mjs        # 8/8 endgames
node scripts/check-content.mjs   # content / wiring / docs
node scripts/qa.mjs              # 162 PASS + screenshots/
# 或：npm test && npm run playtest && npm run check && npm run qa
```

`qa` 需要本机 Google Chrome（路径 `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`，可用 `CHROME=` 覆盖），不联网、不装包。若 8818 被占：`QA_PORT=8819 npm run qa`。  
`qa.mjs` 首次运行会写 `screenshots/` 下 01–18 号图；`QA_SHOTS=0` 可只跑断言。

---

*验收人：lead（主代理） + 独立 QA 子代理（见 `qa-independent.md`）。*  
*最后更新：2026-12-20（灯历四十一年 · 长夜季）。*
