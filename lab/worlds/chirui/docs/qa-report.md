# 《赤蕤 · 野潮》验收报告

> 验收日期：2026-12-19（Asia/Shanghai）  
> 环境：macOS（Apple Silicon）/ Node **v24.22.1** / Google Chrome 159 headless（SwiftShader，1440×900；移动视口 390×844 DPR2）  
> 入口：`./run.sh` → `http://127.0.0.1:8797/`

## 1. 结果总览

| 验收项 | 命令 | 结果 |
| --- | --- | --- |
| 模拟 / 内容单测 | `npm test` | **10 / 10 通过**（约 0.1s） |
| 七落潮自动试玩 | `npm run playtest` | **7 / 7 路径通过**；随机 1200 局分布见 balance-notes |
| 三条潮路可跑性（纯控制器） | `npm run routes` | **3 / 3 主路线可达、零落水**；不借藤兜底可达 |
| 内容 / 文档 / 接线 | `npm run check` | **32 / 32 通过** |
| 真实浏览器全流程 | `QA_SHOTS=1 npm run qa` | **58 / 58 通过**；0 console error / 0 运行时异常 |
| 首页星球互动 + 图志原地换页 + 蜕月天文（2026-12-19 增补） | `QA_SHOTS=1 npm run qa:title` | **56 / 56 通过**（v1.0.2 起含蜕月 12 项）；0 console error / 0 运行时异常 |
| 移动端布局（390×844） | `qa:title` + 手动 + `shot.mjs` | 无横向溢出；星球 194px 视半径可触摸拖转；图志纸页 / 潮讯 / 终幕 / 触屏提示可读可用 |
| 语法 | `node --check`（全部 src / scripts / tests） | 全部通过 |

**核心结论**：标题 → 开场 → 13 步潮讯 → 真实按键跑酷 → 送达 → 潮议 → 七潮 → 百根共潮 → 图鉴 → 重开 → 潮封 → 重试 → 弃信，全流程可玩、可存档、可复现；无 console error / 运行时异常。

## 2. 自动试玩与可跑性

### 2.1 七条结局路径（`npm run playtest`）

`scripts/playtest.mjs` 对七种落潮各给出一条 7 日完整路径（信约 / 潮议 / A 级 / 3 潮露 / 首拾回声），实跑逐条断言：

```text
ok    壹 百根共潮　 → confluence  [59/50/42/56]
ok    贰 红冠余晖　 → afterglow  [63/57/51/35]
ok    叁 余烬未冷　 → embers  [63/49/42/52]
ok    肆 铁枝停火　 → ironbough  [62/47/44/49]
ok    伍 泥脚上树　 → mudfoot  [42/40/47/89]
ok    陆 黑潮没冠　 → blacktide  [26/41/66/84]
ok    柒 剪枝之夜　 → war  [61/43/78/49]
7 / 7 落潮可达。
```

随机 1200 局（等概率选信 / 潮议，评级抽样：8% S、27% A、45% B、20% C）：余烬未冷 69.8%、泥脚上树 16.3%、剪枝之夜 8.8%、红冠余晖 2.3%、黑潮没冠 1.8%、铁枝停火 1.2%、百根共潮 0.0%。结论：随机乱选几乎拿不到百根共潮，它是有意识均衡的窄路；其余六种在随机或定向选择中均可出现。

### 2.2 三条潮路（`npm run routes`）

`scripts/check-routes.mjs` 使用与游戏完全相同的 `PlayerController`（120Hz）与 `routes.js`，按中心线自动引路、在边缘时机起跳，并在盐镜/沉湾的指定区间使用 E 借藤。不依赖渲染、DOM 或 `window`。

```text
ok   canopy   16.8s · 信标 3/3 · 落水 0 · 借藤 0 次
       wallStart@12.6  wallEnd@13.8  finish@16.8
ok   salt     17.3s · 信标 4/4 · 落水 0 · 借藤 1 次
       spring@5.8  swingStart@12.9  swingRelease@13.7  finish@17.3
ok   drowned  18.2s · 信标 5/5 · 落水 0 · 借藤 1 次
       wallStart@7.6  wallEnd@8.7  swingStart@12.8  swingRelease@13.5  finish@18.2
  · 不借藤兜底 salt     可达 18.2s · 落水 1
  · 不借藤兜底 drowned  可达 18.7s · 落水 0
```

这验证了：平台间距 / 高度、二段跳包络、冲刺、贴壁走、烛苞弹跃、悬藤摆荡、滑翔、信标 / 终点触发、兜底路线在几何上可达。QA 中另以真实 `keydown/keyup` 跑过起跳、二段跃（未单独断言）、暂停、壁走与终点进入。

## 3. 真实浏览器全流程（`npm run qa`）

`scripts/qa.mjs`：Chrome Headless + CDP；单页、真实 CSS/WebGL/ES Modules；`Page.captureScreenshot` 截图。键盘用 `window.dispatchEvent(new KeyboardEvent('keydown'|'keyup', {code,key}))` 走完整的 window 键盘监听链；点击用 DOM `.click()` 走 `data-action` 事件委托与模态 / 状态机。**不是**操作系统级键鼠注入；详见 §6「方法与边界」。

覆盖与断言（**58 / 58**）：

1. 标题：字标、无横向溢出、标题星球 canvas 有像素尺寸、首访不显示「重新启程」；
2. 怎么跑：打开、Esc 关闭；
3. 图志：打开、切「潮图」13 地点、点选「育树台」、切「卷章」→「九根湾」、Esc 关闭；
4. 开场：启程 → 开场信囊 → 收下信囊 → 潮讯；两封信、七日潮程、第一封标题；
5. 简报 → 3D 跑酷加载：HUD 标题 / 待启程面板；
6. W 键起跑并计时（`t=1.0s, z=12.56`，由 z=21.2 起）；空格离地（y=10.63, vy=4.77）；ready 收起；
7. Esc 暂停：`modal=pause && game.paused`；暂停 450ms 潮钟不变；「继续跑」恢复；
8. 真实按键贴干壁走：`jump → wallStart → wallEnd → checkpoint → land`，信标 3/3；终点前按 W 跑入，真实触发 finish → 送达报告（A 级、第一罐愈脉菌、council 相位）；
9. 潮议：三选一、选「先把孩子护下」、入夜逐条结算 ≥3 条、进入第二潮「回潮」；
10. **刷新续玩**：Page.reload → 标题显示「续跑 · 第二潮」、显示「重新启程」；续玩回第二潮；渡巢信任 52 保留；
11. 第 2–7 潮沿「百根共潮」路径：经真实 UI 的 report → 潮议三选一 → 结果 → 下一潮；最终抵达「百根共潮」；已见图鉴写入；图鉴 7 张卡、已见 1/7；「再跑一季」重置 state/day 并保留图鉴；
12. **潮封**：启动跑酷并开始计时后把 limit 调短 → fail 弹层；「再跑一次」重置潮钟 / 起跑；第二次潮封 → 「弃信入夜」→ 潮议；惩罚数值逐项核对：风誉 −4、裂痕 +1、泥脚会 −2；
13. 结尾：运行时异常 0，console.error 0。

QA 中用于缩短耗时的跳点：`game.debugTeleport(...)` 把角色放到「老干下」壁走起点与终点门前；`handleRunFinish` 直接给第 2–7 潮结算结果。它们只跳过「跑到那个位置」的过程，不跳过 UI 状态机、送达 / 夜结公式、存档或事件链；完整路线可跑性已由 `check-routes.mjs` 独立验证。

## 4. 移动端（390×844，DPR2）

通过 `shot.mjs --width 390 --height 844 --dsf 2` 与手动流验证：

- 标题：字标 358px 宽，无 x 溢出；星球满屏背景、主按钮 / 数据带可见；`[hidden]` 按钮隐藏。
- 潮讯：单列；隐藏内联潮势面板（点顶栏「潮势」可看完整），两封信与按钮可滚动到达；`scrollWidth=390`。
- 图志：全屏纸页；侧栏收为 icon tabs + 横向章节条；修复后 `.codex-main` 宽 388px、`scrollWidth=388`，正文自动换行、关闭按钮可点。
- 触屏发起跑酷：弹出「这段潮路，要用手来跑。」—「让小铅代跑（按 B 级）」/「我接了键盘 · 照常出发」/「再想想」；代跑实测 → B 级报告 → 潮议；全流程可继续。
- 终幕 / 潮议：单列可滚动；没有横向溢出（QA 截图 `19–23-mobile-*.png`）。

## 5. 过程中发现并修复的问题

| # | 现象 | 根因 | 修复 |
| ---: | --- | --- | --- |
| 1 | 刷新后续玩丢失，存档明明在 localStorage 里 | `boot()` 调了 `loadState()` 却未赋给 `app.state` | `app.state = loadState()`；QA 增加「刷新续玩」断言 |
| 2 | 图志「落潮」标签抛 `ReferenceError: eid is not defined` | 详情模板错误复用列表回调变量 | 改用当前 `id`；补充 tab 冒烟 |
| 3 | 手机图志正文横向被裁切、关闭按钮出屏 | 侧栏横向内容把 grid 列撑宽，`.codex-main` 被 `overflow:hidden` 裁剪 | ≤980 断点改 `grid-template-columns:minmax(0,1fr)`，侧栏 / 菜单 min-width:0 与横向滚动 |
| 4 | 第 2 潮壁走截图右侧一整块浅青大面片挡住画面 | 壁走发光条是一整块大 Box，镜头穿过它 | 改为 5–7 段小光带 + 小灯点；量级降为 1.1m×0.13m |
| 5 | 首次打开标题出现「重新启程」 | `.btn{display:inline-flex}` 优先级压过 `[hidden]` | 全局 `[hidden]{display:none!important}`；QA 断言首访不显示 |
| 6 | 壁走时镜头贴满树干 / 船腹，角色与墙面挤成一团 | 跟随镜头只在玩家正后方 | 壁走时镜头向墙面法线空侧偏移 2.5m、抬高 0.45m；滑翔/摆荡拉 FOV |
| 7 | 在暂停的确认框按 Esc 后，游戏停着但模态消失，形成死状态 | `closeModal` 未区分 confirm 来自暂停 | modal 记 `returnTo:'pause'`；Esc 返回暂停；按钮走 `back-to-pause` |
| 8 | 盐镜线的借藤摆荡落点反复落到平台下方 | 初版锚点过低、摆荡时长过长、释放升力不足 | 用参数扫描找落点；改为锚点 (8.8,29.0,-97.0)、摆荡 0.75s、释放 +5.0 上抛；`check-routes` 与真实 E 键复测通过 |
| 9 | 初版路线过短（自动引路 ~12s）且按固定步距频繁越过下一块台 | 平台中心距 6–7m、半径 2.2–2.8，正常满跳 7.4m 会冲过 | 重新布置为 8.4–9.2m 中心距、边缘留 2–4m；路线拉长到 17–18s 自动引路，并保留兜底台 / 借藤 |
| 10 | 初版夜结过宽 / 无战争与黑潮；随后一版又过严，无共潮 | 未设每晚基本压力 / 阈值斜坡，二次调整又叠太多 | 现值：每晚基础 −1 生态 / +2 裂痕、48 再加速；跑 `playtest` 与随机分布后定稿（见 balance-notes） |
| 11 | 报告里「旗标」显示成 +1；结尾引文只剩落款 | 所有 changes 统一按数值渲染；取错信末行 | 旗标用独立 `chip-flag`；引文取首行 |
| 12 | 移动端点「出发」直接进入无键盘可操作的跑酷 | 手机没有键盘 / 触屏控制 | 增加触屏提示 + 信鸥代跑（B 级）；也可接键盘出发；不影响桌面 QA |
| 13 | 首页星球过大，几乎铺满右半屏并压住标题字；「蜕月」坐标在视口外看不到 | 星球半径 2.05、camera 6.8、FOV 36、group (1.78,0.16) → 视半径约 437px（97% 屏高） | 全组 scale 0.68、group (1.35,0.03) → 290px（32% 屏高），圆心 (995,444)；文字右缘 679px，与星球左缘 705px 留 25px；moons 移到 (2.35,1.35,0.95)；glow / fallback 同步 |
| 14 | 页脚写着「按住拖动 · 看看这颗星球」，但没有任何拖拽代码（首版仅 pointermove 视差） | 交互未实现 | `planet.js` 增加 pointerdown/move/up/cancel/lostpointercapture、命中测试、grab/grabbing 光标、拖拽相位 / 惯性 / 轻点 / ←→；只有标题页且星盘内响应 |
| 15 | 想让画布可拖时，`.title-ui` 整屏拦截 pointer；文本区挡住星球左缘 | `.title-ui` 全屏 z3 默认 pointer-events:auto | `.title-ui{pointer-events:none}`；`.title-top`、`.title-hero button, a` 恢复 auto；`elementFromPoint(995,444)===canvas`、按钮中心可命中通过 |
| 16 | 图志每点一次左侧卷章 / 人物 / 标签 / 翻页就整层 `render()`；弹层闪一下、入场动画重播、左侧列表滚回顶部 | `_onClick` 所有分支都 `this.render()`（`container.innerHTML = ...`） | 重构为 `_refresh()`：只更新 tab active / `#codex-list` / `#codex-side-count` / `#codex-content`；`#codex-list` 同栏保留 scrollTop、切栏回 0；focus 交给新 active 项；补 `aria-current` |
| 17 | 词典搜索输入第一个字后输入框失焦，后续打字无效 | `_onInput` → `_renderContentOnly()` 重建整个正文，替换了 `<input>` | 搜索只刷新 `#glossary-count` 与 `#glossary-results`；输入框节点与焦点保持在 DOM 里（QA 覆盖连续输入 / 无结果） |
| 18 | 蜕月是一个平白无阴影的纯色球 + 四枚 `CircleGeometry` 圆饼浮在球前（不随月面转、像贴纸），而且过亮 | 旧 `MeshBasicMaterial('#e9d2c5')` + 手贴 crater 贴片，贴着 +Z 朝向镜头；无光照 / 无月海 / 无晨昏线 | 48×32 球体 + 自定义月面 shader：月海、高地、3 档环形山脊、晨昏线、地球反照、临边辉光；光向与赤蕤共用 `uSunDir` |
| 19 | 蜕月轨道不是绕赤蕤球心：`moonGroup.rotation.y` 让月亮在 y=1.35 的水平圆上转（悬在球心上方），且与赤蕤 17.8° 轴倾、自转方向无关；另有一条不闭合、非圆的「信路弧」和一颗沿线信标，让人误以为那是月轨 | 旧 `MOON_POS=(2.35,1.35,.95)` 是常数偏移；`arcPts` 是任意 sin/cos 曲线；`beacon` 沿 t 的 0.14×0.62 参数游走 | 轨道改为 `p(u)=a(e1·cos u+e2·sin u)`，过球心、e≈0、顺行（n·自转轴>0）、i=27.1°、a=1.75 R⊕；按开普勒 T=3.31h 与 23.7h 自转共时间压缩（ω比 7.16）；删除旧 `arc`/`beacon`，改为真轨道线环 + 顺行拖尾；月亮每帧 `quaternion=+Z→球心` 实现潮汐锁定 |
| 20 | 蜕月尺寸与赤蕤比例失真（240 km / 5,180 km 应约 4.6%，旧屏幕半径约 39px ≈ 13%）；自转 / 公转相对速度没有物理对应 | 旧 `SphereGeometry(0.28)` 占星球半径 2.05 的 13.7% | 半径按 240/5180 严格比（物理 0.0463；月面 detail 取 1.7× 显示 → 22.8px）；地球时 23.7h : 3.31h 的角速度比 7.16 在画面统一时间压缩下保持；`getViewMetrics` / `getMoonMetrics` 供独立 QA 复算 |

## 6. 方法与边界

- **键盘**：QA 用 `KeyboardEvent` 在 window 上派发；这是游戏完整的 keydown / keyup → `ParkourGame._onKeyDown/_onKeyUp` → `controller.queue*` 输入链。最初尝试使用 CDP `Input.dispatchKeyEvent` 长按 W，在 headless SwiftShader 下出现只推进 0.05s 的行为（输入事件被 headless 自动化回收）；因此 QA 统一改用合成 KeyboardEvent 保证确定性。真实人类键盘使用同一事件路径。
- **点击**：QA 用 `element.click()` 触发 `data-action` 事件委托；和鼠标点击走同一 `document` click 监听。未额外验证触摸手势（`pointerdown` 拖动环视等）的自动化；移动端布局与代跑流程实测。
- **完整跑完全程**：浏览器 QA 没有用键鼠把一整条 100 多米赛道从起点跑到终点（无头环境不现实）；`check-routes.mjs` 用同一控制器 + 同一 route 数据跑完 3/3；浏览器 QA 用真实按键验证起跑、跳跃、暂停、壁走、终点触发。两者合并覆盖「物理—输入—场景—UI」。
- **声景**：纯 WebAudio 合成；自动化静音运行、0 error；没有做听感电平 / 声压级测量；不在自动验收断言内。
- **性能**：只测了 SwiftShader headless 的可用性与正确性，没有做真实 GPU 帧率基准；3D 场景以实例化批量控制 draw call，DPR ≤ 1.65、阴影 1536。
- **浏览器**：只测 Chrome 159；Safari / Firefox 未跑自动流程（使用标准 Three.js / ES2022 / WebAudio；`prefers-reduced-motion`、`matchMedia` 均有可选链）。
- **随机分布**：1200 局为单一随机种子下的等概率抽样，不是穷举 6^7 全部路径；七结局可达性由 §2.1 的七条固定路径证明。

## 7. 截图索引

`screenshots/01–23`：标题、开场、图志卷章、九根湾潮图、潮讯、简报、绛冠跑酷、壁走、盐镜线、沉湾滑翔、暂停、报告、潮议、潮议结果、百根共潮、终幕后半、落潮图鉴、潮封、手机标题、手机潮讯、手机图志、手机报告、触屏提示。

## 8. 复现步骤

```bash
cd lab/worlds/chirui
./run.sh &                       # http://127.0.0.1:8797/
npm test
npm run playtest
npm run routes
npm run check
QA_SHOTS=1 npm run qa            # 需先启动服务；会写 screenshots/qa-*.png
QA_SHOTS=1 npm run qa:title      # 首页星球互动 / 图志原地换页 / 蜕月天文专项（56 项）
```

（QA 会清空浏览器测试 profile 的 localStorage 回到首访态；不影响你日常浏览器里的存档。）


## 9. 增补验收：可交互的首页星球 / 图志原地换页（2026-12-19 19:31）

改动范围：`src/ui/planet.js`（布局缩小 + 拖拽 / 惯性 / 键盘 / 命中）、`src/ui/codex.js`（原地换页 + 词典输入保持焦点）、`src/styles.css`（pointer-events 让位 / 光标 / 移动端页脚提示 / fallback 与 glow 尺寸）、`index.html`（canvas 可聚焦 + aria-label + 首页提示文案）、`scripts/qa-title.mjs`、docs / 截图。

**专项 QA `npm run qa:title`：44 / 44 通过；0 console error / 0 运行时异常。** 关键断言与实测：

- 首页星球：`scale 0.68`；视半径 **290.1px / 900 = 32.2%**；圆心 `(995, 443.9)`；标题字 `Range` 右缘 679.4px < 星球左缘 704.9px；`elementFromPoint(995, 444)` 为 `title-canvas`，`#btn-primary` 中心仍命中按钮。
- 拖动：hover → `is-grabbable` + `cursor:grab`；pointerdown → `is-dragging`；向右拖 120px → 自转 +0.95 rad；松手 `inertia 3.8`，0.6s 内再转 +1.47 rad；1.8s 后 `inertia 0.03` 并继续自动自转；←→ 每次 0.32 rad；向左拖反向 −0.48 rad；轻点 → 0.85 rad/s；星盘外(40,300)按下不进入拖动。
- 图志：点左侧卷章 02 → `.codex-overlay` / `.codex-shell` / `#codex-content` 三者节点全部同一；`h2=九根湾`；`aria-current=page`；`scrollTop=0`；running 动画 0；底部上一卷 / 下一卷 → `蕤民` / `九根湾`，焦点落到新 active 章节；切「人物」→10 人 → 点「枝朔」→ `h2=枝朔`；切「潮图」→13 地点 → 点 SVG 地点「育树台」（`dispatchEvent(MouseEvent)`）→ `h2=育树台`，左侧列表 `scrollTop 90 → 90`（max 410，测试中把列表 max-height 暂设 300 以构造可滚动）；回声、落潮卡同理；词典 `潮眼` → 7 条，输入框节点与 `activeElement` 保持；无结果 → `0 条` + 提示；正文滚到 400 后换章 → 回新章顶部（旧人与长庚号）；Esc 关闭。
- 手机 390×844：视半径 **194px（23.0% 屏高）**；无横向溢出；星球中心命中画布；页脚「按住左右拖动…」可见；触摸拖 56px → +0.66 rad；打开图志切栏 / 潮图 → 节点同一、正文 `main 388/390` 不撑破；手机标题新构图已归档为 `19-mobile-title.png`；`qa-codex-mobile.png` 为专项过程证据，不另占正式 23 张截图编号。

视觉复核：`screenshots/01-title.png`（新构图，蜕月可见、标题字与星球有净空）、`19-mobile-title.png`（新手机构图）、`15-ending-confluence.png`、`16-ending-lower.png`、`17-ending-gallery.png`（终幕背景的星球也同步缩小）。


## 10. 增补验收：蜕月模型 / 轨道天文（2026-12-19 19:41 · v1.0.2）

改动：`src/ui/planet.js`（月面 shader、潮汐锁定、开普勒轨道、轨道线环 + 拖尾、`getMoonMetrics`、自转 / 公转统一时间压缩、`planetTilt` 17.8°）；`src/content/codex.js`、`docs/world-bible.md`、`docs/canon-brief.md` 补轨道事实；`scripts/qa-title.mjs` 加 12 项（44 → 56）。旧版 `moonGroup` / `MOON_POS` / crater `CircleGeometry` / `arc` / `beacon` 全部删除。

**`npm run qa:title`：56 / 56 通过；0 console error / 0 运行时异常。** 蜕月相关断言与实测：

- 半径：`moonRadiusKm=240`，物理半径比 240/5180 = **0.0463**；屏幕视半径 **22.85px**（旧 39px 的 59%；月面可读性 1.7× 显示放大，`displayExaggeration=1.7`）。
- 模型：`SphereGeometry` 48×32、1617 顶点、`ShaderMaterial`（月海 / 高地 / 环形山脊 / 晨昏线 / 地球反照）；有 `orbitRing` 与 `trail`。
- 轨道几何：`orbitCenter = (995, 443.9)` = 赤蕤球心；`moonDistanceLocal = 3.5875 = orbitRadiusLocal`（全程不变）；`orbitMinMaxLocal min=max=3.5875`（圆，e=0）；`a = 1.75 R⊕ = 9,065 km`。
- 方向与倾角：`prograde=true`（n·自转轴 >0）；相对赤道面 **27.1°**；赤蕤轴倾 17.8°（`planetTilt.rotation.z=-17.8°`），`planet.rotation.y` 不再带 z 轴倾角。
- 开普勒：QA 用 G、M=0.52 M⊕、a=9,065 km 独立算 **3.309h**，页面 `periodHours=3.309`；`angularRatio=7.16`（23.7h/3.31h）；`orbitRate=0.2149 rad/s`、`spinRate=0.03 rad/s`（同一时间压缩）。0.9s 实测相位 Δu=0.193 rad，月面屏幕坐标确实在轨道上移动。
- 潮汐锁定：月面 +Z 与“指向赤蕤球心”夹角误差 **0.00°**（已转为 quaternion，不再有独立朝向）。
- 构图：整条轨道屏幕范围 `x 592.1–1403.1 / y 124.5–843.7`，在 1440×900 内、不压顶栏（顶栏底约 64）；初始相位 π/2，月面在右上 / 左上区域；会自然经过星球前方与后方（深度遮挡）。
- 视觉复核：月面 crop（800×600 局部）可见灰青月海、亮环形山与晨昏线；`01-title.png`、`19-mobile-title.png`、`15–17` 终幕已按新模型重拍。
- 文档口径：世界志 / 图志 / canon brief 已写入同一组数字（240km、9,065km、1.75 R⊕、3.31h、27°、潮汐锁定）。
