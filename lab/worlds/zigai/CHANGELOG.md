# 变更日志

本文件记录《紫垓 · 环外长夜》的可维护版本变更。版本时间取对应提交的 author time（东八区）；本目录属于 `lab/` 实验区，独立维护。

## [1.0.4] - 2026-12-20 20:54 · 修复图志 03 卷章后 01/02 卷章点不了

### 修复

- **根因**：`chapterPage()` 把卷章 visual 拼成 `ca-${visual}`；第 03 卷 `visual='grid'` → `.codex-art.ca-grid` 与装饰子元素 `.ca-grid { position:absolute; inset:0 }` 撞名。整块装饰图因此脱离文档流，被撑成 1178×156 从 (131,63) 起盖住页眉和左侧卷章目录；真实鼠标点 01/02 时 `elementFromPoint` 命中的是透明装饰层（DOM `.click()` 仍能切，旧 QA 未发现）。
- **修复**：卷章 visual 类统一改用独立命名空间 `ca-scene-*`（`codex-art ca-scene-planet/spectrum/grid/rings/street/ledger/belt/watch`），`.ca-grid` 只保留为装饰子层；对应 CSS 选择器同步。03 卷装饰图回到 `.codex-content` 版心 (413,284) 842×156，八卷装饰均维持原样式。
- **回归**：`scripts/qa.mjs` 改用**真实鼠标**连续 12 次点击卷章（01→08 且 03→01→02→03），断言 active 卷、正文 `data-chapter`、`elementFromPoint` 命中一致，并断言 03 卷 art 为 in-flow 在版心内 → **162 / 162 PASS**；`check-content` 增静态命名空间守卫 → **105 / 105 PASS**；`npm test` 31/31、`npm run playtest` 8/8 不变；0 console error；无头 WebGL warning 12 条非阻塞。

## [1.0.3] - 2026-12-20 20:44 · 弹窗点击窗外关闭

### 变更

- **弹窗支持点击窗外（遮罩）关闭**：夜港图志、掌灯须知、菜单、确认弹层（等同取消，不执行操作）与余垓天图。只认「按下与抬起都落在 `.modal-backdrop` 本身且 `click.target` 也是遮罩」的点击；在卡片内点击、卡片内拖选文字到窗外、卡片内按下却窗外松开都不会误关。
- 事件（灯契决断）与更账是必须正面处理的阻塞层：点窗外**不关闭**，只 toast 提示「先在灯契上做出决断，才能继续。」/「先看过这一更的账，再继续掌灯。」。
- 提示同步：图志与须知 footer、星图 footer 写明点击窗外关闭；README 弹窗说明。
- **验证**：`npm run qa` → **160 / 160 PASS**（新增 9 条真实鼠标断言：图志内部不关、拖选到窗外不误关、窗外关闭并恢复标题 3D，须知/菜单/星图，确认取消后中继仍在，事件与更账受保护）；`npm run check` → 104 / 104（新增静态守卫）；`npm test` 31/31、`npm run playtest` 8/8 不变；0 console error；无头 WebGL warning 12–14 条非阻塞。

## [1.0.2] - 2026-12-20 20:33 · 修正标题星球拖动自转方向

### 修复

- **拖动方向与自转方向相反**：相机在 +Z 时 `planetMesh.rotation.y` 增大让正面（+Z）向屏幕右移；1.0.1 的 `step = -(dx / radiusPx) * gain` 使向右拖时星面向左走。改为 `step = (dx / radiusPx) * gain` → 向右拖 spin 增大、星面跟手向右；松手惯性与轻点前推随之保持同向（惯性 `spinInertia>0`，轻点仍为正向 0.85 rad/s）。xirang 的球体朝向与紫垓相反，不能直接照抄符号。
- **回归**：QA 新增「方向自检：spin 增大 → 可见星面向屏幕右移」（取 `planetMesh` 上朝向相机的局部点，比较 spin+0.15 前后的屏幕 x 投影），并把 §1b 的拖动/惯性断言方向改为 `spinAngle 增大 / spinInertia>0 / 同向滑行`；`npm run qa` → **151 / 151 PASS**。`check-content` 增加防符号回退的静态断言 → **103 / 103 PASS**；`npm test` 31/31、`npm run playtest` 8/8 不变；0 console error；无头 WebGL warning 14 条非阻塞。

## [1.0.1] - 2026-12-20 20:21 · 标题星球拖动自转（参考 xirang）

### 变更

- **标题星球交互重做（参考 xirang 的标题星球）**：旧版拖动会整组旋转行星系并带弹簧回弹；现在只有按在行星盘面（+ 抓取余量）内才起拖，横向拖动让 `planetMesh` 绕既有倾斜极轴改变自转相位（拖过一个星球半径 ≈ 2.3 rad），地表与云层同球跟随；尘埃环、弦月、空间站与相机视差保持稳定，环影仍按 `planetSystem` 世界四元数计算。
- 松手按拖动速度甩出惯性（上限 4.8 rad/s、1.75/s 阻尼衰减），回落到 0.0125 rad/s 的缓慢自转；轻点（<6px / <450ms）给 0.85 rad/s 前向轻推；盘面悬停 grab、拖动 grabbing，盘外拖动不误触。
- `prefers-reduced-motion`：停止自动自转、无惯性；仍可按住盘面手动拖动，松手停在新角度（与 xirang 一致）。
- `titleScene` API：新增 `spinBy(radians)`；`getMetrics()` 新增 `spinAngle / spinInertia / dragVelocity / dragging / hoverPlanet`，移除旧 `yaw/pitch` 弹簧字段与 `dragGroup`。`index.html` 的标题 aria-label 与页脚提示改为「按住星球 · 左右拖动拨转」；`#title-canvas` 的 grab/grabbing 改由 `.title-canvas--grabbable / .title-canvas--dragging` 类驱动。
- 文档：`docs/design-notes.md` §5.1、`docs/design-contract.md` §6.1/§11、`docs/qa-report.md` §1b/§4.2、README 操作表同步；package 版本 1.0.1。
- **验证**：`npm run qa` → 150 / 150 PASS（新增 19 条：盘面 hover grab 光标、盘外默认光标、按住 dragging、向右拖 spin 减小、拖动速度、松手惯性同向滑行与阻尼回落、轻点前向轻推、盘外拖动不误触、spinBy、reduced-motion 四态）；0 console error；无头 WebGL 仍有 14 条非阻塞 texImage3D 警告。`npm test` → 31 / 31；`npm run playtest` → 8 / 8；`npm run check` → 102 / 102。截图证据：`screenshots/_qa/qa-48-title-spun.png`。

## [1.0.0] - 2026-12-20 20:03 · 紫垓初版

首个完整可玩版本。灯历四十一年 · 长夜季。

### 新增

- **3D 世界**：烬弧星系最外层第六行星/矮行星「紫垓」及其余垓带；猫裔变异人类、五方势力、夜港城、镜域/街面、军单第四页与归航灯谜线。
- **标题 3D 场景**（`src/game/titleScene.js`）：程序化紫褐色 tholin 行星、尘埃环、弦月、轨道灯带、空间站、余垓碎冰与星野；支持拖动视差、暂停、响应式与 reduced-motion。
- **夜港盆地战术 3D 沙盘**（`worldScene.js` + `models.js` + `worldFx.js`）：14×10 六边格地形（冰脊/甲烷湖/撞击坑/节点/landmark）、归灯站与五街区、11 种可建建筑、5 种单位、选择/框选/悬停/建造幽灵/血条/弹道/爆炸、昼夜氛围与相机。
- **余垓天图 3D 星图**（`starScene.js`）：紫垓、弦月与 12 站点；三档迷雾、归属/行动/竞速弧线、点击选中。
- **确定性 RTS × 4X 模拟**（`src/sim/`）：固定小步 `tick`；资源/电力/岗位/人口；建造与训练队列；A* 六边格寻路；真实单位/守备/炮台/警报/街区接管；黑潮与翻脸施压；余垓 12 站点测绘/设标竞速/缔约接管；动态市场、暗盘、商约与六署采办（足额/报损/转包）；12 科技；6 环务令；7 更事件；8 结局。
- **社会与叙事**：五方信任与盟约/翻脸；镜域舆情、街面灯势、暗账与审计；四出身；7 更事件（21 个选择/flag）；完整八结局与灯谱；`src/content/` 数据驱动的图志（8 卷/17 人/19 年表/43 词条/43 词条）与电波。
- **界面**：标题/就任/事件/更账/终局屏；全局 HUD、顶栏资源与更漏、左轨七入口、建造/守备/科技/夜市/议事面板、选中栏、小地图、拖拽框选、悬停提示、toast、菜单/确认；移动端可读版式；完整键盘热键与可访问性标注。
- **存档与灯谱**：localStorage `zigai-save-v1` 自动/手动存档与刷新续玩；`zigai-ledger-v1` 跨周目已见结局；`zigai-sound-v1` 声景偏好；损坏存档安全降级。
- **程序化声景**（`src/game/audio.js`）：低频 pad、尘风与 UI/事件/警报音；默认关闭、可开关。
- **工程与文档**：零依赖静态服务器（8806）、`run.sh`、`package.json`；`docs/world-bible.md`、`docs/canon-brief.md`、`docs/design-notes.md`、`docs/balance-notes.md`、`docs/qa-report.md`、`docs/qa-independent.md`（独立 QA）、`docs/design-contract.md`。
- **测试与验收**：31 项 Node 单测；`scripts/playtest.mjs` 八终局可达（8/8）；`scripts/check-content.mjs` 内容/接线/文档/无外链检查；`scripts/qa.mjs` 真实 Chrome 131 项全流程断言；`scripts/shot.mjs` 截图；`screenshots/` 18 张主流程截图 + 独立 QA 截图。

### 修复

- 修正开局自动交火（迁移深井塔/机工坞/初始单位，索敌与守军规则收紧）；锁定「开局 8 秒无战损」。
- 修正六署采办「报损」扣量错误（`consume: 0.65` 覆盖实际数量）及相应单测。
- 「万灯共治」增加 `minTrust≥38` 与 `归灯站灯芯≥50%`，并同步 `endings.js`、`canon-brief.md`、UI 罗盘与测试。
- 修正 Esc 关闭弹层抛错、更账街区计数含归灯站、报损/审计字段缺失、滚轮缩放方向、终局操作栏在首屏不可见、1280×720 标题溢出、toast 跨屏残留、混编队标题等。
- 独立 QA 回归修复：1280×720 星图详情被页脚遮挡且不可滚动（`.star-side` min-height）；自动接敌时逻辑格 `c/r` 与渲染位置 `px/pz` 失配导致点选不中（每 tick/每步回填）；缺字段残档被当有效存档导致每帧异常（新增 `isValidState` 必需结构校验）；接管街区后己方原攻击单位继续开火把街区打到 0 血（夺点停火 + 已接管街区不再扣血/易手）。
- 星图/战斗/更账/存档/移动端 QA 通过；主 QA 131 项、Node 单测 31 项；独立 QA 报告 `docs/qa-independent.md` 与截图归档。

**已知限制**

见 [`README.md`](README.md#已知限制) 与 [`docs/qa-report.md`](docs/qa-report.md) §5：桌面优先；移动端仅完整支持阅读面；未做多人/云存档/完整配乐；无头 SwiftShader 环境有少量非阻塞 WebGL warning。
