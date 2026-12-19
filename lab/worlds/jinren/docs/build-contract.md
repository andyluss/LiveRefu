# 《金稔纪 · 万穗长明》并行构建契约

> 本文件约定并行协作时的**文件所有权**与**接口**。所有成员共享同一个工作区；只写自己 task 的 write scope，不改别人的文件。
> 世界内容与数值以 [`canon-brief.md`](canon-brief.md) 与 [`../src/content/world.js`](../src/content/world.js) 为准。
> 如接口需要变化：先在自己的说明/消息里说明，lead 同步改本文件。

## 0. 所有权一览

| 成员 | 任务 | 独占写入范围 |
| --- | --- | --- |
| lead | 数值、模拟、界面、主流程、集成、README、测试入口 | `src/sim/**`, `src/main.js`, `src/styles.css`, `src/ui/**`, `index.html`, `package.json`, `README.md`, `docs/design-notes.md`, `docs/balance-notes.md`, `docs/qa-report.md`, `scripts/check-content.mjs`, `scripts/playtest.mjs`, `scripts/shot.mjs`, `tests/*.mjs`, `assets/**`（favicon 等） |
| lore | 图志、人物志、五席志、地点志、灯下场景、世界志 | `src/content/codex.js`, `src/content/dossiers.js`, `src/content/heart.js`, `docs/world-bible.md`, `docs/open-questions-lore.md`（可选） |
| story | 事件、结局文本 | `src/content/events.js`, `src/content/endings.js`, `docs/open-questions-story.md`（可选） |
| scene | 主屏 3D 长明庄 | `src/three/farm.js`, `src/three/farm-*.js`, `tests/manual/scene.html`, `tests/manual/scene-check.mjs`, `tests/manual/scene-*.png` |
| planet | 标题页 3D 金稔星球 | `src/three/planet.js`, `tests/manual/planet.html`, `tests/manual/planet-check.mjs`, `tests/manual/planet-*.png` |
| audio | 程序化声景 | `src/audio/soundscape.js`, `tests/manual/audio.html` |
| qa（后续） | 浏览器验收、截图与验收报告 | `scripts/qa-playthrough.mjs`, `tests/manual/qa-*.mjs`, `tests/manual/qa-*.png`, `docs/qa-report.md` |

- 不写入 `lab/worlds/xirang/`，不改工作区根文件，不 `git commit`（lead 统一提交）。
- 公共文件（`world.js`、`canon-brief.md`、`index.html`、`styles.css`）只由 lead 改；如发现矛盾，在消息里报告或在 `docs/open-questions-*.md` 记一条。
- 所有文件 UTF-8，中文引号正常，不用外部 CDN、字体、图片、音频；只用本地 vendored Three.js（`vendor/three.module.js`，MIT）。
- 完成后务必自检：`node --check <file>`；能 import 的用 `node -e "import('./...').then(...)"` 确认无语法/引用错误；3D 要真实用 Chrome 截图检查（不要只写代码就交差）。

---

## 1. 3D 主场景 `src/three/farm.js`（task: scene）

### 1.1 接口

```js
// src/three/farm.js
import * as THREE from '../../vendor/three.module.js';

export function createFarmScene({
  canvas,              // <canvas id="farm-canvas">，CSS 已 fixed inset:0，宽高铺满视口；内部按 clientWidth/Height & DPR 渲染
  reducedMotion = false,
  onSelectField,       // (fieldId) => void —— 用户点击/轻触田块（不是拖拽）时调用
  onSelectPlace,       // 可选：(placeId) => void
  onAnchors,           // (anchors) => void —— 约 8–12 Hz 回调；anchors = [{id, label, x, y, visible}]
  onError,             // 可选：(err) => void
} = {}) -> {
  sync(view, { immediate = false } = {}),   // 更新画面对应游戏状态（见 1.2）
  focusPlace(placeId, { immediate = false } = {}), // 'overview' | 'home' | 'fields' | 'canal' | 'market' | 'watch' | 'seedhall'
  setSelectedField(fieldId | null),        // 同步选中态（也可以把 selectedFieldId 放 view 里；两者都支持更稳）
  resize(),                                // 可省略：内部 ResizeObserver 处理；窗口变化时也能手动调
  dispose(),
  getStats(),                              // { drawCalls?, triangles?, objects?, ready, fps? } — 供 QA
  available,                               // boolean：WebGL 是否可用
}
```

- **不抛未捕获异常**：WebGL 不可用/创建失败时捕获，`available=false`，调用 `onError`；不要让整个页面崩。
- 所有 DOM 锚点（地名 pins）**不由 farm.js 创建**：由 lead 的 `main.js` 用 `onAnchors` 坐标绘制。`x/y` 为相对 canvas 左上角的 **CSS 像素**（与实际显示像素一致，不乘 DPR）。每帧可通过 `camera` 投影六个地点世界坐标得到；被遮挡或在视口外时 `visible:false`。 anchors 的 `id`：`home`, `fields`, `canal`, `market`, `watch`, `seedhall`；`label` 用短名：`长明灶`, `五块田`, `云渠`, `金桥墟`, `雾岭`, `留种祠`。
- 拖拽环绕（水平/俯仰有限位）与滚轮/双指缩放（有限位）；`focusPlace(id)` 用平滑镜头过渡到对应景点，`'overview'` 回全景。拖拽结束后不抢指针；点击田块时不要误触发相机拖拽。尽量提供 `cursor: pointer` 或悬停高亮（可选，经 canvas 的 cursor 样式实现）。
- 场景尺寸/响应式：1440×900 下左侧约 300px、右侧约 390px 被半透明纸卡覆盖，中央约 700px 是主视野；**重要内容集中在画面中部 55–65%**，两侧只放环境/远景。≤900px 时可见 3D 区约上半屏（约 40–45vh），需要重新取景（拉远/适配）并能看清主要景点。`resize()` 要处理 DPR 和尺寸变化；DPR 上限 1.75。
- 性能：目标 1440×900 下 60fps 附近（允许 45+）；draw calls < 300、triangles < 300k。用 InstancedMesh 做麦田/花/树/粒子；避免每帧新建材质/几何体。`sync()` 重建作物时只重建变化田块或可接受地重建全部（每次点击动作一次，不频繁）；**不要每帧重建**。`document.hidden` 时暂停渲染。`prefers-reduced-motion` 由 lead 把 `reducedMotion` 传进来：关闭/大幅减少摆动、粒子、镜头自动动画（镜头过渡可用立即切换），但静态画面仍要好看。
- 无外部资源：纹理用 CanvasTexture 现画（例如牌匾「长明灶」「金桥墟」「留种祠」，用 `Songti SC, STSong, serif` 字体；字体缺失时也能看），不用网络。可用 `vendor/three.module.js`。
- 对外坐标/对象命名简单，便于后续维护；代码分节注释，别写成 3000 行单函数。可以拆 `farm-utils.js` / `farm-actors.js` 等（见所有权）。

### 1.2 `view` 形状（唯一入参）

```js
{
  turn: 1..12,
  season: 'spring' | 'summer' | 'autumn' | 'winter',
  weather: 'warmSun' | 'drizzle' | 'softSun' | 'dryWind' | 'cloudy' | 'nightRain' |
           'golden' | 'coolRain' | 'firstFrost' | 'lightSnow',
  fields: [
    { id: 'upper' | 'bend' | 'south' | 'old' | 'new',
      crop: null | 'wheat' | 'sorghum' | 'oil' | 'bean' | 'flax',
      progress: 0..100, status: 'fallow' | 'growing' | 'ripe',
      moisture: 0..100, fertility: 0..100, care: 0..100, selected: boolean }
  ],
  selectedFieldId: string | null,
  war: boolean,
  crisis: 0 | 1 | 2,
  endingTone?: null | 'gold' | ... // 可以忽略
}
```

- 第一次 `sync` 在首帧前或后尽快调用；若还没 sync，用默认景观（金色傍晚、五块田为空/初绿）先渲染，避免黑屏或空场。
- 季节/天气通过 `turn` 和 `weather` 改变天光、雾、太阳、天色、降雨/雪/风/落叶/萤火等。**每个季节/天气都要看得出不同**，但不要求复杂物理。
- 作物视觉与 `progress` 同步：
  - `wheat`：绿苗 → 青黄 → 金黄麦浪 → 成熟更亮、穗头低垂。`oil`：向日葵（亮黄花盘，绿色茎叶）。`bean`：豆垄/绿丛。`flax`：蓝紫花田。`sorghum`：赭红/铜色高粱。`fallow`：翻过的土垄、麦茬或浅绿休耕。
  - `status:'ripe'` 时田块应明显「可收」（金色、饱满、可能带一圈柔光）。`selected` 时有清晰选中环/光边/浮标。`moisture` 很低时可略偏干土色；`fertility` 影响密度/层次（可以细微）。
- 战争：`war` 时守望台烽火/余烬、更多烟/巡骑剪影、可能红布条；`crisis` 时墟市少亮灯/悬旗。可选但建议有。

### 1.3 艺术方向（要好看、要有「世界」）

**不是背景板**：用户能点田块、点景、拖拽巡游，看到自己的农事改变地形。要一眼觉得是「一颗金色行星上的长明庄」。

- **构图基调**：金稔的九穗原，收成季的暖金色余晖／春夏的暖亮天光。主色：麦金 `#e0b153`、稻纸 `#f4ead2`、土赭 `#b97843`、灶火红 `#b94f2f`、松墨 `#26372b`、渠青 `#3a7c82`、雾岭蓝 `#8fa9b0`、暮蓝 `#2c3d48`。避免荧光赛博/纯白背景。
- **必备地标**（都应有体积、细节和远景层次）：
  1. **长明灶**（左中后）：白墙/夯土墙、木梁、陶瓦或草顶的合院；烟囱冒烟、窗里暖光、檐下晾着玉米/辣椒/布条、院中矮桌长凳、门口贴着红纸/木牌「长明灶」；旁边有陶罐/石磨/柴垛。
  2. **五块田**（中央前景到中景，整体 C 位）：明确五块 patchwork，各有田埂/木牌小标识，风格化 3D 田垄与作物（见 1.2）。排布上要有透视与层次：上堰、河湾、南坡、祖屋、新垦；`fields` 锚点在做局中央。田块最好有柔和圆角/不规则边形，别只是五个方块。田块之间留田埂和小径。
  3. **云渠**（从后景雾岭脚下蜿蜒到中左/中景）：有真实水面的水渠（流动反光 shader/贴图），沿渠的泥土/石砌边缘、木闸/水闸（带闸板与绞盘）、水车（会转，最好在长明灶/磨坊旁）、石桥/木桥，水面反光或波光。船不太需要。
  4. **金桥墟**（右中）：几座摊位/铺面，米色/赭红/青绿布篷，挂灯笼、幌子、秤台、麻袋、筐、粮车、小招牌「金桥墟」；可有一二个禾裔商贩与挑担人。旁边是金桥/水渠。
  5. **雾岭守望台**（后右/后景高坡）：岩石山脊、木制/石制望楼（有旗、烽火盆）、栅栏、界碑、三垛麦秸（第9候「夜火」叙事的呼应）；背后层叠远山与薄雾。战争时燃火、烟。
  6. **留种祠 / 续灯院**（左后或长明灶旁）：较小的旧祠堂/书屋，屋檐下挂着一串串种子罐/葫芦/风铃，门口木牌「留种祠」；有一棵系红布条的老树或金色大树。
  7. **生活细节**：晒谷场、草垛、风车、稻草人（系红布条，呼应穗团）、木栅、菜圃、鸡/鸟/蝶、烟、炊具、陶罐、石磨、推车、灯笼串、经幡/彩旗（布条即可）。可加几头圆滚滚的「角蹄兽」在远处牧场。
- **人物**：至少 6 个可辨识的禾裔小人（低多边形/胶囊风格，**有猫耳与尾巴**）：阿嬷麦娘（银发、深赭披肩，在长明灶院里）、阿姐禾姜（青绿/靛蓝衣、在留种祠）、阿舅石磨（棕褐围裙、在磨坊/水车旁）、谷生（少年、短衣、守望台或田边，持木镰/戴护腕）、阿黍（渠青围巾、在云渠闸口）、穗团（小小一只、红头绳，在院里或田边举草人）。再加 4–8 个村人散在田里/墟市/路上（不必有名字）。造型温暖、比例可爱但不幼态性化；加简单待机/尾巴/耳朵动效和白天的劳作小动作。人物可以放在各自景点附近，作为视觉锚点。可配一个 3D 名牌（可选，不强制）。
- **自然/天光**：渐变天空穹顶（或用 fog + 背景色 + 日盘/云）；远山 2–3 层，层叠剪影，金赭/蓝灰/雾化；金色云/卷云；一轮太阳（不是写实日冕，暖光即可）；远处梯田/金色麦带。单颗「镰月」可以淡占位在天空（可选）。飞鸟群（V 形小点）缓慢飞过。大量随风摆动的麦穗（顶点/实例矩阵摆动皆可；性能允许可做 shader 风摆）和草、摇曳灯笼、飘动的旗与布条、上升炊烟、水车/风车转动、金色花粉/尘埃光点。第 8–9 候最「金」：暖金逆光、空气里有光尘。
- **天气/季节**：
  - spring 醒禾：晨光/浅金绿、薄雾、轻暖；summer 长穗：亮蓝绿天光、阳光更强、绿/金麦浪；autumn 金潮：琥珀金逆光、最饱和的金色、薄雾、光尘；winter 藏雪：暮蓝/淡紫雪、暖窗、薄雪覆盖屋顶/远山。
  - `weather`：`warmSun/softSun` 晴；`drizzle/nightRain/coolRain` 细雨/雨丝；`dryWind` 风痕、尘、麦浪加大；`cloudy` 云影/较柔的光；`golden` 金阳；`firstFrost` 霜白光、冷雾；`lightSnow` 雪粒/积雪。
- **3D 质量检查**：1440×900 全局截图（overview）与至少 5 个 `focusPlace` 视角、秋收满田、选中一块田、雨天/冬雪各一张；自己用 `read_image` 看，确保没有明显穿模、空大块、过暗、文字牌匾乱码、相机怼进地里。
- 可以用 `tests/manual/scene.html` 做独立预览：内嵌 mock `view` 与按钮切换 5 田全熟/不同 weather/turn/focus；方便截图。可用 CDP（参考 `lab/worlds/xirang/tests/manual/interaction-smoke.mjs` 的启动方式，Chrome 在 `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`）。端口别用 8799/9340（用 8801 与 9342；截图保存在 `tests/manual/scene-*.png`）。完成后给 lead 发：接口是否变化、landmark 锚点 id、截图路径、性能/控制说明。

> 主标题星球是另一个 task，不要写 `planet.js`。3D 的标题、说明和加载失败降级由 lead 做。

---

## 2. 标题页 3D 星球 `src/three/planet.js`（task: planet）

接口：

```js
export function createPlanetScene({ canvas, reducedMotion = false, onReady } = {}) {
  // canvas: #planet-canvas，fixed inset:0 / 铺满全屏，在标题文字之下
  return { available: true, ready: Promise.resolve(), dispose(), resize(), setSpin?(rad) };
}
```

- 失败时 `available:false` 并清理，不抛异常（lead 有 CSS 降级）。
- 视觉：**丰垣星系第三行星「金稔」**，不是地球、不是橙色沙球。它是**少水、多黄土与金色麦带**的行星：约 40% 深青/孔雀蓝的盐海与内陆水系，60% 赭黄、麦金、陶土、奶油色的陆地；能看到几片极大规模的「金穗带」——像发光的金色河谷/麦海；细长云带/气旋；晨昏线；大气金橙色边缘辉光；单颗镰月（小、杏白、在行星右上/左上或轨道上）；深墨绿/近黑星空 + 暖金星云；细轨道弧或「环垣九港」的 9 个微小港口光点（可妙用，不必文字）；可能有一点轨道站/星船的剪影。**整体金色、暖、丰饶，不能像荒漠或火球**；海洋要清楚可见（约 40% 水）。
- 构图：1440×900 时行星占右半（中心约 x=68%, y=52%，半径约 290–330px），左侧留给大标题与文字；左侧背景要自动压暗，不抢字。≤900px 时行星移到上方/背景（可被渐变遮罩压暗），仍要好看。全屏 canvas，但只有行星区域负责拖拽；不用 OrbitControls。
- 交互：按住行星左右拖动 → 自转；松手有惯性并逐渐回到慢悠悠的自转；悬停光标 `grab`/`grabbing`（只对行星区域）；轻点可不做事。`prefers-reduced-motion` 时不自动转、无惯性，但仍可手动拖。不要滚轮缩放（会抢页面滚动）。
- 技术：原生 WebGL / Three.js（用 `vendor/three.module.js`），程序化球体（ShaderMaterial 或 CanvasTexture 均可）、星空 Points、大气 Fresnel/背面球壳、云层、月、轨道；DPR ≤1.75；60fps；context lost 时降级；`document.hidden` 暂停。无外部资源。
- 请自己用 `tests/manual/planet.html` + Chrome 截图，1440×900 与 390×844 至少各一张，用 `read_image` 检查；截图存 `tests/manual/planet-*.png`。验证别写到 8799 端口（用 8802 / 9343）。完成后给 lead 报：接口、截图、已知限制。

---

## 3. 声景 `src/audio/soundscape.js`（task: audio）

```js
export function createSoundscape() {
  return {
    get enabled(), get state(),            // state: 'off' | 'suspended' | 'running'
    async enable(),                        // 用户手势后调用；创建/唤醒 AudioContext
    disable(),                             // 静音 + suspend
    async toggle(),                        // 返回新 enabled
    setMood(mood),                         // 'title' | 'farm' | 'event' | 'ending' | 'none'
    setWeather(weatherKey | null),         // warmSun... / null
    play(name),                            // 短音效：'click' | 'sow' | 'water' | 'tend' | 'harvest' | 'coin'
                                           //        | 'heart' | 'event' | 'bell' | 'confirm' | 'error' | 'page'
    dispose(),
  };
}
export const SOUND_NAMES = [...];
```

- 纯 WebAudio 合成，**无外部音频文件、无网络**。默认关闭（不自动出声），`enable()` 必须在点击手势里调用（lead 会在点按钮时调用）。失败静默降级，不抛错。
- 氛围：
  - `title`: 温暖低频 pad（五声音阶/大九和弦）、很轻的风、远处风铃/麦浪。
  - `farm`: 风声、鸟鸣（偶发短促）、草叶/麦浪、低音 pad（很轻）；`setWeather` 为 rain 类时加雨声；dryWind 风声更明显；snow/frost 更安静。
  - `event`: pad 压低、单声木鱼/钟/拨弦点缀；`ending`: 完整的暖 pad + 钟/风铃尾声。
- 短音效：`sow`（轻土声/种子落土）、`water`（水/木闸）、`tend`（草叶沙沙）、`harvest`（镰声+谷粒）、`coin`（穗券/秤砣）、`heart`（木鱼/柔和拨弦）、`event`（轻鼓/铃）、`bell`（铜钟）、`click`/`confirm`/`page` 极短、`error` 低沉。
- 音量整体克制（主增益约 0.18–0.32，短音效不要刺耳）；所有增益用 `setTargetAtTime`/线性渐变，避免爆音；页面隐藏自动 suspend、恢复时按状态恢复（若 enabled）。
- 代码短小清晰（约 250–450 行），模块加载不能自动创建 AudioContext（等 enable）。自检：`node --check`；可做 `tests/manual/audio.html` 点击测试按钮（Chrome headless 不一定有声卡，但可检查 AudioContext state 和 0 errors）；完成后向 lead 报 API 是否一致。

---

## 4. 内容（task: lore / story）

### 4.1 `src/content/events.js`（story）
严格按 canon-brief §3：导出 `EVENTS`（15 个事件，id、turn、when、priority、tag、kicker、title、lede、body、quote?、choices with id/label/hint/result/effects）。每个事件 3 个选项。`when` 只读取 `state.macro.crisis`、`state.border.war` 等稳定字段；不 import `sim/`，只可 import `world.js`（如需要）。`getEventForTurn` 由 sim 实现，不需要你写。
- 注意 `t8_crack` / `t8_calm`、`t10_war` / `t10_harvest`、`t11_war` / `t11_frost` 必须带 `when`；其中第 8 候 `crisis` 事件 priority 20，其余 priority 10。`t10_war`/`t11_war` priority 20。
- 不要用 `Math.random()`/`Date.now()`；纯数据。
- 每个事件正文 2–3 段、结果 2 段左右；所有结果为成稿。`effects` 只使用 canon-brief 列出的 key；一切未列出的 key 会被模拟忽略，所以务必逐项核对。

### 4.2 `src/content/endings.js`（story）
按 canon-brief §4：`ENDINGS` 9 篇（everlight, newseed, fullgranary, sharedbowl, homeward, bubble, war, emptyhearth, afterglow），字段：id/no/title/en/seal/tone/kicker/lead/body/quote?/headline/hearth/epilogues{6}/next。`ENDING_ORDER` 可以 re-export 或直接导出数组。写完自己 `node -e` import 检查九篇 key 齐全、六人 epilogues 齐全。

### 4.3 `src/content/codex.js` / `dossiers.js` / `heart.js` / `docs/world-bible.md`（lore）
按 canon-brief §5 的形状。`getHeartScene(actionId, state)` 必须对 8 个 id 总能返回有效场景。图志 8 章，`map` block 放在 `home` 章开头。`docs/world-bible.md` 约 9k–13k 汉字。所有数值与 `world.js` 一致。完成后 `node --check` + import 检查；给 lead 发一条简短完成消息，列出文件与任何不确定项。

---

## 5. 主流程 / 模拟约定（lead 负责，供内容与 QA 理解）

- 游戏状态 `state` 是纯 JSON。`newRun()` 产生第 1 候状态（`turn:1`, `ap:{work:3,heart:1}`, `seenEvents:[]`...）。
- 流程：新游戏/读档 → 若 `getPendingEvent(state)` 有事件则显示事件弹层 → 选后应用 effects 并写入 `seenEvents` → 主屏行动（田事/灯下/墟市/乡情）→ 「落灯 · 入夜」`endTurn(state)` → 夜账弹层 → 若 `ended` 进入结局；否则进入下一候事件。
- 存档：`localStorage['jinren.save.v1']`，只保存行动阶段状态（事件已决）与结局状态；在每次动作/事件后写入。
- 事件/灯下/夜账结果中的数值变化，UI 会用 `diff` 自动生成摘要；文本负责叙事，不必报告每个数值。
- QA 会用 `scripts/playtest.mjs` 与 `node --test tests/` 验证 9 个结局可达。

---

## 6. 端口与浏览器小贴士

- 主服务：`./run.sh` → http://127.0.0.1:8799/（lead 会改 `serve.mjs`/`run.sh` 的标题与端口；子任务如果先用到，可 `node serve.mjs --port 8801`）。
- Chrome：`/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`，用 `--headless=new --remote-debugging-port=9342 --user-data-dir=/tmp/jinren-scene-profile --window-size=1440,900` 起，再用 CDP `Page.navigate` + `Page.captureScreenshot`；参考 `lab/worlds/xirang/tests/manual/interaction-smoke.mjs`。
- 不要动别人的端口/profile；截图用 `tests/manual/` 自己的命名；不提交（lead 统一提交）。
