# 晞壤 · 心潮 — 标题页 3D 星球舞台 · 验收报告

> 交付：`src/three/planet.js`（原生 ES module，`import * as THREE from '../../vendor/three.module.js'`）
> 自测：`tests/manual/planet.html`（全屏 canvas + 左侧占位标题，模拟标题页构图）
> 作者：planet（task-4）｜2026-12-19

---

## 1. 截图（1440×900 与 390×844，绝对路径）

| 文件 | 尺寸 | 说明 |
| --- | --- | --- |
| `/Users/lu/work/fab/LiveRefu/lab/worlds/xirang/tests/manual/planet-1440.png` | 1440×900 | **主交付图**：全屏标题页构图（左侧占位标题 + 3D 星球） |
| `/Users/lu/work/fab/LiveRefu/lab/worlds/xirang/tests/manual/planet.png` | 1440×900 | 同 `planet-1440.png`（任务板命名的别名） |
| `/Users/lu/work/fab/LiveRefu/lab/worlds/xirang/tests/manual/planet-bare-1440.png` | 1440×900 | 纯场景（`?bare=1`，无标题/纱幕），方便主创核对星球本体 |
| `/Users/lu/work/fab/LiveRefu/lab/worlds/xirang/tests/manual/planet-1440@dpr175.png` | 1440×900 | `?pr=1.75`：按 2520×1575 内部分辨率渲染后截图（DPR 1.75 档） |
| `/Users/lu/work/fab/LiveRefu/lab/worlds/xirang/tests/manual/planet-mobile.png` | 390×844 | 移动端构图（DPR 1，居中偏上 + 标题上下分置） |
| `/Users/lu/work/fab/LiveRefu/lab/worlds/xirang/tests/manual/planet-mobile@2x.png` | 780×1688 | 移动端 DPR 2 模拟：renderer 自动封顶 1.35 倍后放大到 2× 设备像素 |
| `/Users/lu/work/fab/LiveRefu/lab/worlds/xirang/tests/manual/planet-reduced-1440.png` | 1440×900 | `?reduced=1`：减少动效（静止在好看的相位，无 RAF） |
| `/Users/lu/work/fab/LiveRefu/lab/worlds/xirang/tests/manual/planet-fallback-1440.png` | 1440×900 | 强制 2D fallback（`?fallback=1`，无 WebGL 时同一路径） |
| `/Users/lu/work/fab/LiveRefu/lab/worlds/xirang/tests/manual/planet-fallback-mobile.png` | 780×1688 | 2D fallback 移动端（DPR 2） |
| `/Users/lu/work/fab/LiveRefu/lab/worlds/xirang/tests/manual/planet-contextlost-fallback-1440.png` | 1440×900 | 运行中触发 `WEBGL_lose_context` 后的自动降级画面（叠层 2D canvas） |

运行环境：macOS / Apple M1 Pro / Chrome 159.0.8154.108 headless（ANGLE Metal，`--use-angle=metal --enable-gpu`）。

---

## 2. 本轮修改（对照主创 4 点反馈）

| 反馈 | 处理 |
| --- | --- |
| 青绿海面太大、像地球换色 | 海平面阈值由 0.4915 → **0.459**，水域从 37.7% → **29.6%（陆 70.4%）**；初始可见半球水域 **26.6%**。盐海色整体压暗降饱和：`#1c4f4c` 深青墨绿 / 深处 `#0f2a30`，浅滩只留很窄一圈青灰绿 + 奶油色盐壳；海面高光/菲涅尔减到原来的 ~50%。 |
| 陆地死黑 + 亮黄边缘像熔岩 | 去掉了「强 bump + 高对比」的组合：bump 系数 7.4 → **0.105**（并改成细粒高度场），漫反射由硬 Lambert 改为宽包裹 + 平滑 S 曲线，环境光提高到 0.125 并偏深褐紫；夜侧再加一点深靛大气散射。陆地色板改为赭橙 `#d17f42`、赤陶 `#a35430`、锈褐 `#803f2b`、奶油盐地 `#e8d1a3`、浅金高原 `#dbb06b`，盐地/高原/海岸盐壳都有上限，不再出现大面积亮黄。 |
| 白色长条云像划痕 | 云层重写：3 个涡旋扭转 + 纬向拉伸 fbm 降到更细碎的各向异性；阈值改成宽软边（`smoothstep(0.505, 0.665)` + 细碎 breakup + 区域 mask），透明度上限压到 ~0.3–0.4；颜色由纯白 → 暖奶油，夜侧压暗；同时去掉云壳在行星轮廓外的露边。现在只剩柔和的半透明云絮，没有白硬线。 |
| 星云背景再深一点以托住标题 | 夜空底色压深至 `#04050b`–`#09081a` 的深靛/墨紫；星云改为冷紫/靛蓝为主，暖色分量大幅削减；远景「余温」暖星与行星外圈 halo 的暖光减到原来的 ~1/3；左侧压暗加强到 0.50 + 暗角 0.50。实测背景：左上 `(18,11,21)`、左中 `(30,24,26)`、左下 `(6,6,11)`。 |

同时顺手修掉的：
- **星点方形切边**：原 starLayer 的光晕跨 hash 格边界被裁成方块 → 改为「星点留 0.28 格边距 + 高斯光晕」，现在星点是干净的圆形光点。
- **2D fallback 重画**：新画法（软边盐海 + 奶油盐壳、赭橙/赤陶/浅金/奶油分层、软云絮、修好月球径向渐变在 Canvas 下的退化、DPR 变换 bug）。
- **移动端构图**：窄屏（aspect < 0.72）planet 中心 `(52%, 50%)`、半径 `25.5% H`（直径约 430px，略微出血）；双月/轨道弧整体下移，不再压住标题；`.meta` 在移动端隐藏。
- 自测页 favicon 404 修掉（内联 data URI）；debug 面板改回 `?debug=1` 才显示（之前 `?debug=0` 也会显示）。
- 自适应降采样：连续 50 帧均值 > 29ms 才触发，最多两次、最低 0.55 倍 DPR（默认开启）。

---

## 3. API

```js
import { createPlanetStage } from '../../src/three/planet.js';

const stage = createPlanetStage(canvas, {
  reducedMotion: undefined, // 省略 = 跟随 prefers-reduced-motion；true/false = 初始值
  dprCap: undefined,        // 省略 = 桌面 1.75 / 小屏 1.35
  adaptiveQuality: true,    // 默认 true：持续掉帧时最多两次降采样
  parallax: true,           // 默认 true：极轻指针视差
  forceFallback: false,     // 强制 2D fallback（自测 / 降级演示）
  pixelRatio: undefined,    // 显式覆盖 DPR（自测用，clamp 0.5–2.5）
  onReady: (stage) => {},
  onFallback: (err) => {},
});
```

**契约 API（必须）**
- `stage.dispose()` — 取消 RAF、断开 ResizeObserver / IntersectionObserver、移除全部监听、释放 geometry / material / renderer（并 `forceContextLoss()`）、清 canvas dataset / class、删掉 fallback 叠层；dispose 后所有方法安全空转。
- `stage.resize()` — 读 `canvas.clientWidth/Height`（0 时回退父元素 / window），重算布局、相机、DPR；ResizeObserver 也会自动调用。
- `stage.setActive(bool)` — false 暂停 RAF（保持最后一帧），true 恢复。
- `stage.setReducedMotion(bool)` — true 立即停 RAF 并渲染一张静止构图（elapsed=12 的好看相位），false 恢复循环；同时监听系统 `prefers-reduced-motion` 变化（用户显式 set 之后以显式值为准）。

**附加（可忽略）**
- `stage.mode` = `'webgl' | 'fallback'`；`stage.isFallback`；`stage.error`（fallback 原因）。
- `stage.ready` — 首帧绘制完成的 Promise（测试等待用）。
- `stage.getDiagnostics()` — `{ mode, width, height, dpr, baseDpr, qualityScale, downgrades, fps, frameMs, drawCalls, triangles, elapsed, reducedMotion, active, running, shaderError }`。
- canvas 上会写 `data-planet-state="webgl|fallback"`、`data-planet-ready="1"`；WebGL 就绪时加 class `xirang-planet--ready`。

**初始化失败 / 无 WebGL 的行为**：`createPlanetStage` 内部 try/catch 捕获所有初始化错误（含 shader 编译）→ 同一 canvas 上画 2D fallback（`getContext('2d')` 可用时）；若 WebGL 上下文已占用（如运行中 context lost），则插入一张同尺寸 2D canvas 叠层并把原 canvas 隐藏，返回同一个 API 形状（`mode:'fallback'`、`isFallback:true`、`error` 为原因）。**不向页面抛异常**。
WebGL 上下文丢失：`webglcontextlost` → 停 RAF → 自动 2D fallback（不会自动恢复 WebGL，见限制）。

**自测页参数**（`tests/manual/planet.html`）：`?bare=1`（只留场景）、`?fallback=1`、`?reduced=1`、`?debug=1`（诊断面板）、`?adaptive=0`、`?parallax=0`、`?pr=1.75`、`?spin=4.9`（自转相位调参）、`?clouds=0`、`?atmo=0`（调试用）。

---

## 4. 画面 / 构图

- 桌面：行星中心 **67% / 52%**，视半径 **38% H**（直径 76% H）；左缘在 **43.3% W**，右侧大气辉光到 ~92% W；左侧 38% 留给标题。
- 移动（390×844）：中心 **52% / 50%**，半径 **25.5% H**（直径约 430px，左右各出血 ~20px）；标题在顶部（eyebrow + 晞壤 + 拉丁行，y ≤ 140），双月/轨道弧在 150–215px，星球 207–640，底部 700–830 放 tagline + CTA。
- 光照：左上偏前暖金主光 `(-0.625, 0.333, 0.706)`；晨昏线落在右下；夜侧为深赭/褐紫（叠加淡靛色大气散射），不是死黑。
- 层次：星云/星点（bg pass）→ 行星（地表 + 云壳 + 大气 BackSide 壳 + 双月）→ 轨道弧/刻度/月晕/尘埃（overlay 加色 pass）。**共 7 个 draw call**，无后处理（无 EffectComposer/RT，单 pass 直出 + ACES 内置在各 shader 里）。
- 行星表面：3D 值噪声 fbm + ridged noise + 域扭曲；屏幕空间导数 bump；盐海/浅滩/盐壳/盐盆/浅金高原/锈色山脊/盐脉裂纹；渲染时水域 `e<0`。`planetFrame()` 自转 + 轴倾（-0.32 rad / 0.10 rad）。
- 云：独立球壳（r=1.013），3 个涡旋中心 + 纬向拉伸 fbm；同一 `cloudSwirl()` 也在地表 shader 里算云影（覆盖率/位置对得上）。
- 双月：盐月 `#edcfa2`（半径 0.099 R → 桌面 ~34px）、小铃月 `#9aa8b2`（0.044 R → ~15px），各自沿轨道以 ±0.045/0.07 rad 慢摆（约 2 分钟周期）。轨道弧：2 条椭圆/圆轨 + 每 6° 短刻度 + 淡月晕。
- 动效：行星自转 0.0105 rad/s（约 10 分钟一圈）；云相对漂移 +0.0042 rad/s；星点闪烁（每颗不同频/相）；相机 Lissajous 漂移 ±0.02 + 指针视差 ±0.04（world）；尘埃微尘缓慢漂移/闪烁。
- 背景：fbm 星云 + 斜向银河带 + 4 层 hash 星点（tiny/medium/bright + 大颗柔光）；远处「余温」暖星；行星外圈柔光；左侧压暗 + 暗角 + 极细 dither。

---

## 5. 验证命令与结果

```bash
cd /Users/lu/work/fab/LiveRefu/lab/worlds/xirang

# 1) 静态契约 + 水域占比（不依赖浏览器，~2s）
node tests/manual/planet-check.mjs
# → ALL CHECKS PASSED
#   global water = 29.6% → land 70.4%
#   visible disc = 26.6% (initial spin 4.9, z>0)
#   module imports in Node；只 import ../../vendor/three.module.js；无外部 URL / fetch / Image / Audio
#   含 dispose / ResizeObserver / visibilitychange / prefers-reduced-motion / webgl2 检测 / DPR cap

# 2) 全套 Chrome headless CDP 验收（桌面 / DPR1.75 / mobile / fallback / reduced / 生命周期 / context lost）
node tests/manual/planet-shoot.mjs
# → 结果见下表；console errors/warnings total: 0
# → 细节 JSON：.tmp/planet/shoot-result.json
```

`node tests/manual/planet-shoot.mjs` 实测（Chrome 159 / ANGLE Metal / Apple M1 Pro）：

| 场景 | 结果 |
| --- | --- |
| `planet-1440.png` | 1440×900 DPR1，**60 fps**（rAF 实测 60.3），frame 16.66ms，**7 draw calls，71,620 tris**，downgrades 0，console 0 |
| `?pr=1.75` | 内部 2520×1575 缓冲，**60 fps**，frame 16.67ms，downgrades 0 |
| `planet-mobile.png` | 390×844，DPR 1，**60 fps** |
| `planet-mobile@2x.png` | 390×844 @DPR2 → `baseDpr=1.35`（小屏封顶），60 fps |
| `?fallback=1` | `mode=fallback`，`isFallback=true`，`data-planet-state=fallback`，无报错 |
| `?reduced=1` | `reducedMotion=true`，`running=false`，elapsed=0，仅一帧静止构图 |
| 生命周期 | `setActive(false)` → running=false；`setActive(true)` → running=true；`setReducedMotion(true)` → running=false / elapsed=12；false → running=true；`resize()` ok；CSS 改为 1000×700 → ResizeObserver 自动重排为 1000×700，再改回 1440×900；`dispose()` → disposed=true, renderer=null, rafId=0, canvas dataset 清空，无异常 |
| context lost | `WEBGL_lose_context.loseContext()` → `mode=fallback`，插入 2D 叠层（`.xirang-planet-fallback`），无异常，截图 = `planet-contextlost-fallback-1440.png` |
| console | 全流程 **0 errors / 0 warnings**（含 favicon 已修） |

截图色彩统计（`planet-1440.png`，行星圆盘内）：

- 盘面平均 RGB ≈ `(0.583, 0.387, 0.208)` → 明显暖橙
- 「青绿感」像素占比 **7.4%**（另外近水的暗青灰也计入暗部）→ 水面克制
- 过曝浅色（r>.9 & g>.78）**0.0%**；暗部（r<.25）**18.2%**（主要是右下夜侧，不是死黑）
- 盘面亮度 q10/q50/q90 = `0.132 / 0.462 / 0.628`
- 背景抽样：左上 `(18,11,21)`、左中 `(30,24,26)`、左下 `(6,6,11)`、右上 `(15,10,20)`、右下 `(8,6,17)` → 深靛/墨紫

---

## 6. 性能 / 兼容性

**性能**
- 无外部资源；全部程序化。7 draw calls / 71.6k tris；几何只有一个 160×110 球（行星）、112×72 云壳、96×64 大气壳、2×56×40 月、1 个全屏 quad ×2。
- 桌面 M1 Pro：DPR 1 与 DPR 1.75 均 60 fps（headless 实测）。未在真实手机上跑；移动端以 390×844@DPR2 模拟 → 内部 1.35× 封顶，60 fps（桌面 Chrome）。
- 降级：`adaptiveQuality` 默认开（>29ms 均值连续 50 帧 → 降 DPR 0.78×，最多 2 次，最低 0.55×；不回升）。可通过 `adaptiveQuality:false` 关闭。
- 暂停：`document.hidden`、`setActive(false)`、IntersectionObserver 离开视口、reduced motion 都会停 RAF；`lastTs` 重置避免恢复后跳帧。

**兼容性**
- 需要 WebGL2（three r1xx 只支持 WebGL2）；不可用/初始化失败 → 2D fallback（不抛异常，页面照常可读）。
- 依赖：`ResizeObserver` / `IntersectionObserver` / `matchMedia` 有 guard（缺失也不抛）。
- CSS：`canvas` 需由页面给尺寸（`width/height:100%` 或 `100vw/100vh`）；模块只读 `clientWidth/Height`，用 `renderer.setSize(w,h,false)` 不改写 canvas 的 CSS 尺寸。
- 触屏：pointerType=touch 不参与指针视差（避免滑动页面时抖动）。
- 字体/标题：均不在模块内 —— 模块只画 canvas；`planet.html` 的标题只是自测占位。

**已知限制**
- 运行中 `webglcontextlost` 只降级到 2D fallback，不会自动重建 WebGL（需要重新 `createPlanetStage` 或刷新）。`webglcontextrestored` 未做恢复。
- 2D fallback 是静态海报（无动画），只保证优雅可读；DPR 封顶 1.75。
- 自适应降采样只有降级、没有升级；极端低端机上最终停在 0.55× 的 DPR。
- 移动端未做 `deviceorientation` 视差（只有缓慢漂移 + 桌面指针视差）；真机帧率未实测（以 390×844@DPR2 headless 代替）。
- `planet.html` 的标题/文案/CTA 是自测占位，主创接 `index.html` 时不要依赖它；`?spin` `?clouds` `?atmo` `?pr` 只用于调试。
- 行星表面是纯程序化 3D 噪声，不是固定大陆地图；每帧自转会让大陆缓慢漂移，静态截图之间会看到轻微位移属预期。

---

## 7. 文件清单

- `src/three/planet.js` — 主模块（~1900 行，含 GLSL / GL stage / 2D fallback / 生命周期）
- `tests/manual/planet.html` — 全屏自测页（模拟标题页；`?bare/fallback/reduced/debug/...`）
- `tests/manual/planet-shoot.mjs` — Chrome CDP 截图 + 控制台 + 生命周期 + context lost 验收脚本（`--only desktop|hidpi|bare|mobile|fallback|reduced|lifecycle|contextlost|all`）
- `tests/manual/planet-check.mjs` — 静态契约 + JS 端口水域占比校验
- `tests/manual/planet-report.md` — 本报告
- `tests/manual/planet*.png` — 上述截图（`tests/manual/*.png` 已按仓库 .gitignore 忽略，但文件都在本地）
