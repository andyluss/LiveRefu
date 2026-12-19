# 更新日志 · 赤蕤 · 野潮

本项目位于 `lab/worlds/chirui/`，按 `lab/` 实验区约定维护独立版本记录；不写入根 CHANGELOG。

## [1.0.2] - 2026-12-19 19:43 · 蜕月：月面重做 / 顺行斜倾圆轨道

### 新增

- **蜕月月面重做**：48×32 球体（1617 顶点）+ 自定义 `ShaderMaterial`：月海（低反照玄武岩）、高地、三档 `ridge()` 环形山脊、与赤蕤同向的 `uSunDir` 暖白日光、晨昏线、青绿地球反照（earthshine）、临边辉光。旧版 `MeshBasicMaterial` 白球 + 4 枚 `CircleGeometry` 贴片全部删除；月晕缩至 0.62 / 0.26。
- **半径 / display scale**：物理半径 240 km : 赤蕤 5,180 km = **0.0463**（`MOON_RADIUS=2.05×240/5180`）；为月面细节可读，屏幕显示 ×1.7 → 视半径 **22.85px**（旧 39px 的 59%）。`getMoonMetrics()` 分开记 `moonRadiusRatio` 与 `displayExaggeration`。
- **轨道纠正**：`p(u)=a(e1·cos u+e2·sin u)`，中心为赤蕤球心、`e≈0`、顺行（轨道法线与自转轴同向）、相对赤道面倾角 **27.1°**、半长轴 **1.75 R⊕ = 9,065 km**；由开普勒第三定律得 **T=3.309h**。赤蕤轴倾改用独立 `planetTilt` 组，真实 17.8°，`planet.rotation.y` 只负责沿轴自转；删除旧 `moonGroup` 偏心 Y 轴转动、任意 `arc`「信路弧」与 `beacon` 信标。
- **时间比例**：自转 `SPIN_AUTO` 0.075 → 0.03 rad/s；公转 `MOON_ORBIT_RATE = SPIN_AUTO × 23.7h / 3.309h = 0.2149 rad/s`，两者共用时间压缩（角速度比 7.16；画面约 29s 一周），不改变交互拖拽 / 惯性速率。
- **潮汐锁定**：`moon.quaternion` 每帧把月面 +Z 指向赤蕤球心（`tidalLockErrorDeg=0.00°`），同一面永远朝内。
- **轨道显示**：与真实轨道共面的 192 段线环（opacity 0.20，depth-test，会被星球遮挡）+ 28 点 / 0.62 rad 的顺行渐隐拖尾；月亮会自然经过星球前方与后方。整条轨道留在 1440×900 画面内（x 592–1403 / y 125–844），不压顶栏。
- **`getMoonMetrics()` + QA**：`qa-title.mjs` 新增 12 项（44 → **56**）：物理半径比、显示尺寸、shader/顶点数、线环与拖尾、轨道中心=球心、圆度、顺行与 27.1° 倾角、QA 独立用 G/M 复算开普勒周期 3.309h、角速度比 7.16、潮汐锁定 0°、轨道包围盒、0.9s 相位 Δ0.193 rad。
- **设定同步**：世界志 / 图志 / canon brief 写入同组数字：240 km、9,065 km、1.75 R⊕、3.31 h、倾角约 27°、潮汐锁定。

### 验证

- `npm run qa:title` **56 / 56**（0 console error / 0 异常）；`npm run qa` 58 / 58；`npm test` 10 / 10；`npm run playtest` 7 / 7；`npm run routes` 3 / 3；`npm run check` 32 / 32。
- 重拍 `01-title.png`、`19-mobile-title.png`、`15-ending-confluence.png`、`16-ending-lower.png`、`17-ending-gallery.png`（月面 / 轨道进入标题与终幕背景）。

## [1.0.1] - 2026-12-19 19:31 · 可拖动的首页星球 / 图志原地换页

### 新增

- **首页星球重新构图**：桌面视半径 437px → **290px（32% 屏高）**，圆心 (995, 444)，星球与标题字留 25px 净空，右侧留白；`蜕月` 移到星球右上可见处（原坐标在视口外）；信路弧、光晕、`title-glow` 与 WebGL fallback 一起按 0.68 比例收敛。手机视半径 194px（23% 屏高），标题仍无横向溢出。
- **首页星球可交互**：按住星球左右拖动改自转相位（拖 120px ≈ Δ0.95 rad，跟手）；松手惯性 1.75/s 衰减（上限 4.8 rad/s）；轻点 0.85 rad/s 前推；悬停 grab、拖动 grabbing；画布可聚焦，`← / →` 每次 0.32 rad；只在标题页、只在星球圆盘 +16px 内起手。
- **点击穿透修正**：`.title-ui` 整层 `pointer-events:none`，`.title-top`、`.title-hero button/a` 恢复 `auto`——拖拽能穿过文本，按钮与顶部导航仍可点；`#btn-primary` 命中校验通过。
- **图志原地换页**：标签 / 左侧卷章 / 人物 / 地点 / 回声 / 落潮 / 底部上一卷下一卷 / 潮图地点全部走 `_refresh()`：只更新左侧 active、列表 innerHTML、`#codex-side-count` 与 `#codex-content`；不重建 `.codex-overlay` / `.codex-shell`，不重播 `fadeIn` / `panelIn`；同栏切换保留左侧列表 `scrollTop`；焦点交给新 active 项；标签加 `aria-current`。
- **词典搜索保持焦点**：输入只刷新 `#glossary-count` 与 `#glossary-results`，不再 `innerHTML` 重绘整个正文；连续打字不丢焦点（原实现输入 1 个字符后 input 就被替换，后续打字失效）。
- **`scripts/qa-title.mjs`（44 项）**：桌面/手机星球尺寸与构图、`elementFromPoint` 命中、hover/grab、拖动 / 惯性 / 轻点 / 键盘 / 圆盘外不抢拖；图志 overlay/shell/content 节点同一性、running 动画 0、active / aria / 焦点 / 滚动；glossary 输入焦点；手机触摸拖转与手机图志不撑破。`npm run qa:title`。

### 修复

- 首页星球过大并压住标题字、大片占据右半屏；`title-foot` 文案说「按住拖动」但此前没有任何拖拽事件——现在文案与行为一致，并在手机页脚保留提示。
- 图志点击左侧按钮整层重建 → 入场动画重播、滚动回顶、焦点丢失的「刷新感」；现在容器节点不变、不重播动画。
- 图志「落潮」页点击卡片 / 「潮图」点选地点等正文内交互同样走原地更新；潮图地点用 SVG `closest('[data-place]')` 兼容（QA 用 `dispatchEvent(new MouseEvent('click'))` 点击）。
- 手机图志切栏后列表回到左端；正文换页后统一 `scrollTop=0`。

### 验证

- `npm test` 10/10；`npm run playtest` 7/7；`npm run routes` 3/3；`npm run check` 32/32；`npm run qa` 58/58；`npm run qa:title` **44/44**；0 console error / 0 运行时异常。
- 重拍 `screenshots/01-title.png`、`19-mobile-title.png`、`15-ending-confluence.png`、`16-ending-lower.png`、`17-ending-gallery.png`（缩小后的星球也影响终幕背景）。

## [1.0.0] - 2026-12-19 19:22 · 落潮初版

《赤蕤 · 野潮》一次性交付：回澜星系第一行星「赤蕤」上的 3D 跑酷信使 × 生态社会模拟。

### 新增

#### 世界与内容

- 全新世界设定：回澜星系 / 赤蕤星 / 九根湾；绛冠林染红的 68.4% 海洋行星；原生蕤民、长庚号来的猞裔（猫裔）、旧人与望乡所。
- `docs/world-bible.md`：12,600+ 汉字、10 章 + 风物词典；`docs/canon-brief.md` 内部基准。
- 游戏内图志：8 卷、10 人物志、13 地点、81 词条、三枚回声、七落潮图鉴；九根湾手绘 SVG 潮图可点地点。
- 14 封「信约」（两条路线 / 两种立场 / 每日二选一），7 夜「潮议」× 3 选（21 项带明示代价与多条效果），7 种落潮结局（每篇 4 段正文 + 6 条人物后日谈 + 旗标细节）。
- 三条 3D 潮路：绛冠线（3 信标）、盐镜线（4 信标）、沉湾线（5 信标）；各 5 滴潮露、1 枚回声、1 个终点、独有布景与机制组合。

#### 玩法

- 第三人称 3D 跑酷：跑、跃、二段「猫跃」、滑翔、冲刺、贴干/船腹壁走、悬藤摆荡、烛苞弹跃；潮径引路 + 可偏路探索；落水回信标。
- 计时 / 潮露 / 回声 / 落水 → S/A/B/C 评级；S 需快 + 稳 + 拾够露。
- 潮势耦合系统：冠林 / 潮境 / 淡泉 / 粮火 / 公义 / 裂痕 / 风誉 + 五方信任；每晚自动结算有阈值与反馈环（裂痕 48 加速、60 夜袭、72 剪枝；生态 31/28 崩坏）。
- 七落潮全部有可复现路径（`npm run playtest` 7/7）；`百根共潮` 需同时守生态、粮、公义、裂痕、三方信任与新约，是窄路真结局。
- 完整流程：标题 → 开场信囊 → 潮讯 → 简报 → 跑酷 → 送达报告 → 潮议 → 结果 → 下一潮 / 终幕 → 图鉴 → 再跑一季；自动存档（localStorage），刷新可续到潮讯 / 潮议 / 终幕。
- 潮封 → 重试 → 弃信入夜（带惩罚但不卡流程）；Esc 暂停冻结潮钟；R 回信标。
- 触屏设备：可读图志 / 潮势 / 潮议；发起跑酷有诚实提示与「小铅代跑（B 级）」按钮，也可接键盘出发。

#### 3D / 界面 / 声景

- 标题与终幕：自写程序化星球 shader（3D fbm 大陆、绛冠林、青绿海、云带、夜灯、晨昏线、大气边、蜕月、信路轨道弧、星野视差），支持按落潮切换色温；WebGL 失败有 CSS 星球兜底。
- 三条潮路的程序化低多边形场景：1000+ 树冠叶团、1700 草簇实例、190 浮游孢子、灯果光晕、水面 GLSL、烛冠母树 / 盐晶 / 潮眼井 / 渡巢吊脚楼 / 长庚号船骨 / 望乡所档案舱与温室。
- 程序化主角阿蹊：猫耳、长尾、红围巾飘带、叶翼、邮囊、奔跑 / 跳跃 / 猫跃翻转 / 滑翔 / 壁走 / 摆荡 / 冲刺姿态。
- UI：墨梅 / 纸骨 / 朱砂 / 青潮 / 星金；标题、调度、纸本图志、潮议、终幕、HUD；响应式 390 / 720 / 980 / 1440；`prefers-reduced-motion`。
- 纯 WebAudio 声景：风、潮、根鸣 pad、五声木铃与 20+ 短音效；首次手势解锁，声景开关与偏好保存。

#### 工程与验证

- 零依赖、零构建：Node 22+ 静态服务器 + 原生 ES Modules + vendored Three.js r187。
- 分层：`content`（唯一内容源）/ `sim`（纯函数）/ `game`（route 数据、纯控制器、world、avatar、parkour）/ `ui`（planet、views、codex、map、icons）/ `audio`；`main.js` 状态机与事件委托。
- 自动化：`npm test` 10/10；`npm run playtest` 7/7 + 1200 局随机分布；`npm run routes` 3/3 可达零落水；`npm run check` 32/32；`QA_SHOTS=1 npm run qa` 58/58，0 console error / 0 异常；`shot.mjs` 单页截图。
- 修复与记录见 `docs/qa-report.md` 与 `docs/design-notes.md`；23 张验收截图在 `screenshots/`。
