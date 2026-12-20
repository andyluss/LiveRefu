# 《紫垓 · 环外长夜》设计契约（v1）

> 这份文档是实现期的单一事实来源：命名、玩法循环、数据形状、模块边界与协作写作用域都以它为准。
> 面向玩家的文档在 `README.md` 与 `docs/world-bible.md`；本文件写给实现者与后续维护者。

## 1. 一句话

**在太阳照不到的地方，灯就是疆域。**

《紫垓 · 环外长夜》（**ZIGAI: THE OUTER NIGHT**）是一个发生在架空恒星系「烬弧」最外层第六行星/矮行星「紫垓」及其余垓带上的 **3D 实时战略 × 4X 社会模拟**。玩家是新任「执灯人」，在七个更次的长夜季里，从一座熄过半边的归灯站出发：探索余垓、开采冰晶/堇晶/氦三、建造夜港、扩张灯网、雇佣与制造、谈判与贸易、必要时征服街区，并在镜域（线上）与街面（线下）之间处理五方利益、军单回扣、AI 与改造人权利、劳工与娱乐业的连续危机。

## 2. 世界名词表（必须一致）

| 项 | 定名 | 说明 |
| --- | --- | --- |
| 游戏名 | 《紫垓 · 环外长夜》 / **ZIGAI: THE OUTER NIGHT** | 目录 `lab/worlds/zigai/`，端口 **8806** |
| 恒星系 | **烬弧**（CINDER ARC） | 一颗 K 型橙矮星；六颗行星 |
| 家园行星 | **紫垓**（ZIGAI-6） | 名义第六行星、被行星学会降格为矮行星；紫褐色 tholin 冰原；半径 1,460 km，重力 0.34 g，均温 −208°C，自转 71 小时，公转 311 地球年，薄氮甲烷大气；有一颗卫星「弦月」 |
| 长夜季 | **长夜季**（The Long Night） | 每隔 11 年，紫垓穿过余垓带尘影，太阳暗淡 11 天；七更制由此而来。全游戏一局 = **七更** |
| 游戏时间 | 灯历 41 年 · 长夜季 · 七更 | 一更·落钥 / 二更·矿灯 / 三更·假面 / 四更·军单 / 五更·停摆 / 六更·断线 / 七更·启明（每更 150 秒实时） |
| 主城 | **夜港**（NIGHTPORT） | 建在灰湾盆地的一圈穹顶与井架；不是行政区，是「谁掌灯谁说话」的灯网 |
| 玩家阵地 | **归灯站**（HOMELAMP STATION） | 前执灯人留下的中继枢核；地图中央偏西南 |
| 前任 | **陆烬** | 上一任执灯人；「断灯夜」后失踪；留下半本《夜账》和半枚灯钥；常被提起但不出场 |
| 玩家头衔 | **执灯人** | 夜港共治公约的新任执灯人；玩家自选一种出身（见 §4.2） |
| 居民 | **猫裔**（FELIN） | 「九命号」播种船的后代，猫耳、竖瞳、尾与低光视力；分短耳工裔/长尾航裔/白斑医裔/夜眼哨裔/卷耳簿裔等支系；内环与垓民之间有明显阶层差 |
| 内环宜居世界 | **翠垣**（主星）、**暖渚**（群岛）、**潮畦**（潮间农场） | 猫裔人口最多的三个宜居世界，掌握「垣上」话语权与金融；把外环人叫「垓民」，垓民叫他们「垣上人」 |
| 外环宜居/不宜居世界 | **紫垓**、**炽畿**（内环灼热采矿世界）、**赭鲸**（气态巨行星及其卫星矿站） | 很多猫裔与改造人生活在不宜居世界上；紫垓是外环最大自治社会 |
| 余垓带 | **余垓带**（AFTERVERGE BELT） | 紫垓外侧的柯伊伯带式碎冰、矮行星、彗星与旧时代遗骸；12 个可探索站点（见 `src/content/sites.js`） |
| 虚拟空间 | **镜域**（THE MIRROR） | 夜港的本地神经网/公共投影网；舆论文本与线上行动在这里发生。对应数值 **镜域舆情 `net`** |
| 线下空间 | **街面**（THE STREET） | 穹顶下的夜市、矿道、巷道、营房与罢工线。对应数值 **街面灯势 `street`** |
| 灰色筹码 | **暗账**（THE DARK LEDGER） | 回扣、虚报、黑市与把柄的总和。对应数值 **暗账 `leverage`**。越高越能调动体制内力量，也越接近「审计」与结局反噬 |
| 能源/生存 | **灯权** | 能源配额与公民权绑定；灯是夜港政治的隐喻，也是场景里的视觉母题 |
| 货币 | **灯币**（lumen） | 结算、雇佣、建造、贸易的通用货币 |
| 资源 | **冰晶** ice / **堇晶** ore / **氦三** he3 / **算力** compute | 冰晶=挥发物冰与生命维持；堇晶=紫色 tholin-金属晶格（量子/军工/建材）；氦三=聚变燃料；算力=镜域研究与线上行动 |
| 年份 | **灯历** | 以「九命号」在紫垓点亮第一盏中继灯为灯历元年；现在是灯历 41 年 |
| 其他口头词 | 义体租约、屏籍、机籍、暖壳服、梦盐、九命号、垓民、垣上人、灯网、落更 | 写进图志与事件，不要自相矛盾 |

### 2.1 五方势力（固定 id / 名称 / 颜色）

| id | 名称 | 简称 | 领袖 | 据点 id / 名称 | 主题色 |
| --- | --- | --- | --- | --- | --- |
| `vein` | 深矿联合 | 矿盟 | “铁耳”霍砚 | `deepwell` / 深井塔 | `#f0b35e` 琥珀 |
| `neon` | 霓虹商会 | 商会 | “七尾”娄绯 | `nightstreet` / 不夜街 | `#ff5fa2` 洋红 |
| `falcon` | 灰隼安保 | 灰隼 | “独耳”岑隼 | `falconpost` / 灰隼营 | `#8fb4e6` 钢蓝 |
| `machine` | 机工社 | 机工 | “织梭·零九”阿织 | `machineyard` / 机工坞 | `#74efc0` 薄荷 |
| `authority` | 六署环防 | 六署 | 督察专员白珩 | `auditpost` / 六署稽核哨 | `#e4e9ff` 冷白 |

玩家阵营：**归灯席** / 夜港共治公约；主色 `#7bf5df` 青与 `#ffd37c` 暖金；玩家据点 `homelamp` / 归灯站。

五方**不是**善恶阵营：都有真实诉求、可交易的筹码和不体面的账。不要写成脸谱化的「坏公司」或「好人反抗军」。

## 3. 核心体验与游戏循环

### 3.1 一局的形状

`标题页 → 图志/玩法 → 就任简报（三选一出身）→ 一更事件 → 实时沙盘（可暂停/1×/2×/3×）→ 更账 → 二更事件 → … → 七更结算 → 结局 → 灯谱`

- 每更 150 秒（模拟时间；暂停/读事件不计时）。一局约 20–35 分钟。
- 一更内有五个并行的「战场」：
  1. **生存与生产**：采冰晶/堇晶/氦三 → 造房、供电、供算力、扩人口、上科技。
  2. **RTS 战术**：在 14×10 六边格上选单位、编队、移动、攻击、占点；守好归灯站与采集线。
  3. **4X 星图**：派测绘探针、设信标/竞标，在余垓带 12 个站点与五方抢时间；站点提供持续产出与「灯网」节点。
  4. **经济与贸易**：浮动牌价买卖、三张时令商约、每更一张「六署采办单」（可足额/报损/转包），以及建「不夜集市」后的暗盘。
  5. **社会与权谋**：五方信任（0–100，65 为盟约线，28 以下会翻脸）、镜域舆情、街面灯势、暗账；每更开场一个三选一危机事件，可随时发「环务令」（线上/线下/暗账）；七更事件串起陆烬失踪与军单第四页的线。
- 结束：七更末自动结算；或归灯站被毁/人口归零立即「长夜无灯」；或控制全部五个街区提前进入「一灯照彻」。

### 3.2 玩法支柱（必须都真实可玩，不是文字）

- **探索 Explore**：星图三档迷雾（初始 6 个可测；已测 ≥ 2 个或三更后揭二档 3 个；研发 `deep_survey` 揭三档 3 个）；测绘耗时占远征队；测出站点后对方也开始抢进度；星图有 3D/2D 可视轨道与站点卡。
- **开发 Exploit**：12 种建筑（核心 + 11 种可建）、5 种单位、12 项科技（工业/守备/社会三支）、人口/岗位/电力/算力约束。
- **扩张 Expand**：星图站点设标 + 五个街区据点可征服/可结盟；灯网节点与街区提供被动加成。
- **征服 Exterminate**：真实 RTS 操作：框选/点选、右键移动/攻击、炮塔与强敌守军、强攻街区核心并接管（会重创该方信任）；存活到最后或一统五区。
- **贸易 Trade**：牌价波动 + 手续费 + 批量买卖；商约交单；六署采办回扣三选一；不夜集市暗盘高价（增加暗账）；站点的持续灯币/资源产出。
- **社会权谋 Society**：五方信任与「盟约/翻脸」；镜域/街面双线；暗账；环务令；七更事件链；八种结局 + 灯谱。

### 3.3 结算与结局（固定 id）

判定在 `src/sim/campaign.js`；文本在 `src/content/endings.js`。优先级：collapse → hegemon → （七更末）各项结局。实现细节以代码为准，文案必须兼容。

| id | 名称 | 方向 |
| --- | --- | --- |
| `common` | 万灯共治 | 高难平衡：多方信任、街面与镜域都稳、灯网广、暗账低 |
| `vein` | 铁脉长明 | 矿盟主导：产量与矿权，重工业秩序 |
| `neon` | 不夜共荣 | 霓虹主导：市场、娱乐、现金流与夜色 |
| `falcon` | 灰隼守夜 | 灰隼/六署主导：秩序、安保、暗账与硬手段 |
| `machine` | 机火新历 | 机工社主导：自动化、算力、机籍与合成人自治 |
| `hegemon` | 一灯照彻 | 五个街区全部被玩家接管（武力或混合），强人一统 |
| `drift` | 余灯未熄 | 活下来了，但没有哪一种秩序真正胜出；混合/勉强维持 |
| `dark` | 长夜无灯 | 归灯站被毁 / 人口归零 / 崩溃；失败结局 |

## 4. 数值与系统契约

以下数值是初版基线，**以 `src/content/*.js` 与 `src/sim/*.js` 的最终实现为准**；内容作者只写文案/事件，不要改数值键名。平衡会在试玩后调整。

### 4.1 核心状态（`src/sim/state.js`）

```js
{
  version: 1, seed: 4107, origin: 'well'|'neon'|'machine'|'guard',
  watch: 1, watchTime: 0, watchDuration: 150, elapsed: 0,
  phase: 'event'|'playing'|'watchEnd'|'ended', pendingEvent: 'evt_1',
  ended: null | { endingId, title, ... }, lastReport: null|{...},
  resources: { ice, ore, he3, lumen, compute },
  pop: 46, popCap: 46,
  trust: { vein, neon, falcon, machine, authority },
  meters: { net: 50, street: 52, leverage: 0 },
  districts: { homelamp:{owner:'player',hp,maxHp}, deepwell:{...,owner:'vein'}, ... },
  buildings: [{ id, type, c, r, owner:'player', hp, maxHp, progress:0..1, complete:boolean }],
  units: [{ id, type, owner:'player'|'vein'|..., c, r, px, pz, path, pathIndex, hp, maxHp, order, targetId, cooldown, ... }],
  tech: { unlocked: [], researching: null|{id, remaining, total} },
  market: { prices:{ice,ore,he3}, base:{ice,ore,he3}, history:[] },
  contracts: [{ id, kind:'trade'|'procure', title, from, desc, need:{resource, qty}, reward:{lumen, trust}, status:'open'|'done'|'expired', mode?, ... }],
  orders: { [orderId]: cooldownSeconds },
  sites: { [siteId]: { revealed, surveyed, owner, claim, rivalClaim, rival, action, ... } },
  news: [{ id, t, channel:'net'|'street'|'wire'|'system', text }],
  fx: [{ id, type:'shot'|'hit'|'boom'|'spark', from:{x,z}, to:{x,z}, ttl }],
  stats: { built, kills, losses, mined, tradedLumen, contractsDone, districtsCaptured, sitesClaimed, events:{} },
  flags: {}, eventChoices: {}, raids: {...},
}
```

单位/建筑坐标用 **odd-r offset** `{c,r}`：14 列 × 10 行；点顶六边形；世界坐标由 `src/sim/hex.js` 的 `hexToWorld(c,r)` 计算（x 向右，z 向下/屏幕下方）。

### 4.2 出身（四选一，`src/content/origins.js`）

`well` 井架里长起来（矿盟 +12，建造/采掘向小加成）；`neon` 不夜街的账房（霓虹 +12，起始灯币多，交易有利）；`machine` 机工坞的学徒（机工 +12，算力/工蜂向）；`guard` 六署退职通信官（灰隼 +6 / 六署 +8，守备向）。文案与效果以最终代码为准。

### 4.3 建筑（`src/content/defs.js` 的 `BUILDINGS`）

`core` 归灯枢核（已建）、`ice_rig` 挥冰井（冰晶节点）、`ore_rig` 堇晶井（堇晶节点）、`he3_rig` 氦三塔（氦三节点）、`hab` 鸽笼居舱、`power` 燃灯站、`garrison` 守备坞、`relay` 镜域中继、`market` 不夜集市、`turret` 哨戒塔、`clinic` 义体诊所、`dock` 远航埠。

### 4.4 单位（`UNITS`）

`worker` 工蜂（建造/维修/采集增效率；不占击杀荣耀）、`patrol` 夜巡队、`drone` 萤火侦察机、`mech` 铆钉机兵（需外骨骼科技）、`ghost` 噪灵（需信号战科技，电子压制/对建筑加成，可选）。
初始：3 夜巡队、1 萤火、2 工蜂。

### 4.5 科技（`TECHS`，三支 × 4，12 项）

- 工业 `industry`：`cryo_refine` 深冷提纯、`fusion_loop` 聚变回环、`auto_fab` 自动母机、`deep_survey` 深空测绘（揭三档星图）
- 守备 `security`：`exoframe` 外骨骼框架（解铆钉机兵）、`drone_link` 蜂群链路、`signal_war` 信号战（解噪灵 + 线上/建筑加成）、`bulwark` 街垒网络（炮塔与核心防御）
- 社会 `society`：`night_charter` 夜港夜约（商约/集市）、`net_dividend` 镜域分红、`synth_citizen` 机籍法案、`civic_compact` 共治宪章（终局向）

### 4.6 环务令（`src/content/orders.js`，代号/键名固定）

`feed_net` 投放声量、`night_show` 夜市义演、`night_patrol` 夜巡亮灯、`register_synth` 机籍登记、`kickback` 暗账打点、`clear_street` 清街行动。具体数值/冷却在 lead 的实现中；文案可被内容作者补全。

### 4.7 星图站点（`src/content/sites.js`，12 个，id 固定）

`shuangji` 霜畿 / `yanjiu` 盐臼 / `jinyu` 烬屿 / `huisheng` 回声礁 / `yuangai` 远垓站 / `bainao` 白噪彗 / `hanzhi` 寒垈 / `dunhuan` 钝环遗骸 / `xianyue` 弦月背站 / `heibing` 黑冰矿脉 / `chijing` 赤镜阵 / `guihang` 归航灯。

站点动态在 `state.sites[id]`：`revealed, surveyed, owner (null|'player'|faction), claim(0..100), rivalClaim(0..100), action (null|{type:'survey'|'claim'|'transfer', remaining, total}), rival`。详情见 `src/content/sites.js` 与 `src/sim/starMap.js`。

## 5. 模块边界与写作用域（Agent Teams）

> lead 负责 `index.html`, `src/main.js`, `src/styles.css`, `src/ui/*`, `src/sim/*`, `src/content/{map,defs,factions,sites,origins,techs,orders}.js`, `scripts/*`, `tests/*`, `README.md`, `docs/{design-notes,balance-notes,qa-report}.md`。

- **内容作者（lore）** 独占：`src/content/codex.js`、`src/content/events.js`、`src/content/endings.js`、`src/content/voices.js`、`docs/world-bible.md`、`docs/canon-brief.md`。不得改其它文件；命名必须遵循本契约。
- **标题 3D** 独占：`src/game/titleScene.js`。
- **战术 3D** 独占：`src/game/worldScene.js`、`src/game/models.js`（可加 `src/game/worldFx.js`）。必须遵守 §6 的接口。
- **星图 3D** 独占：`src/game/starScene.js`（若时间允许，由 lead 或指定 teammate 做；接口见 §6.3）。
- **QA** 独占：`scripts/qa.mjs`、`scripts/shot.mjs`、`tests/browser` 等；不改产品代码，只报告问题（由 lead 修）。

共享约定：不装依赖、不联网、不用外部字体/图片/音频；ES Modules 原生浏览器可直接跑；引入 Three.js 用 `import * as THREE from '../../vendor/three.module.js'`（从 `src/game/*.js` 出发）。

## 6. 3D 接口契约

### 6.1 标题场景 `src/game/titleScene.js`

```js
export function createTitleScene(canvas) {
  // 渲染到 canvas；自行处理 DPR、resize、rAF、visibilitychange、dispose
  return {
    resize(),          // 可选；若监听 window resize 可不实现
    setPaused(bool),   // 暂停/恢复 rAF 与时间推进
    dispose(),         // 取消 rAF、移除监听、释放 renderer
  };
}
```

- 主题：深空中的紫褐色 tholin 行星（尽量有云带/极光/环形山/冰原层次），细薄尘埃环、弦月、轨道灯带/空间站剪影、余垓碎冰与星野。左侧留给标题文案（约 54% 宽），主体行星在右侧/中右，不得压住文案；1440×900 与 390×844 都要合理（移动端行星在下半屏或弱化）。**1.0.1 交互（参考 xirang）**：只在行星盘面内按住并左右拖动 → 绕既有极轴改 `planetMesh` 自转（2.3 rad / 星球半径；向右拖 → spin 增大 → 星面右移，相机 +Z；地表与云层同球跟随，环/月/站不动）；松手 4.8 rad/s 上限惯性 + 1.75/s 阻尼，轻点 0.85 rad/s 前推；盘面 hover grab、拖动 grabbing、盘外不误触；prefers-reduced-motion 不自动、无惯性、可手动拖。无外部素材。
- `main.js` 会 `try { titleScene = createTitleScene(canvas); } catch { 显示 #title-fallback }`。

### 6.2 战术场景 `src/game/worldScene.js`

```js
export function createWorldScene({ canvas, map, defs, hex }) {
  // 返回对象：
  return {
    sync(state),                         // 按 state 对账建筑/单位/据点/特效/fx；每帧或每 tick 调用
    setView({ selectedIds, hover, placement, showRanges }), // 选中环、悬停格、建造幽灵、射程圈
    resize(), dispose(), setPaused(bool),
    screenToHex(clientX, clientY),       // → {c,r} | null
    worldToScreen(x, z),                 // → {x,y} 相对 canvas 的 CSS 像素 | null（在屏外也可）
    focusHex(c, r, immediate=false),
    panBy(dx, dz), rotateBy(rad), zoomBy(factor), resetCamera(),
    getCameraInfo(),                     // 可选：给 minimap 用 {target:{x,z}, yaw, dist}
    renderOnce(),                        // 供截图 / 暂停时重绘
  };
}
```

- 输入与选择由 `main.js` 负责（点击、框选、右键命令、WASD/滚轮/QE/R）；场景只负责相机、渲染、坐标换算、选择/悬停/幽灵提示。`sync(state)` 要能处理增删（建筑建成、单位死亡/新单位）与状态变化（hp、owner、district owner）。
- 场景数据只读 `state`；不要直接改 state。
- 视觉目标见 §7。无外部素材；用 CanvasTexture、程序化几何、ShaderMaterial、Points 等均可。性能：1440×900 下 Chrome 软件渲染（SwiftShader）也要能于 10 秒内首帧，正常交互不持续卡顿（详见 QA 约束）。

### 6.3 星图场景 `src/game/starScene.js`（可选增强；若未完成 lead 用 SVG/Canvas 2D 版）

```js
export function createStarScene(canvas, sitesDefs) {
  return { sync(state, selectedId), resize(), dispose(), setPaused(bool), onSelect?, setOnSelect(fn) };
}
```
渲染紫垓 + 弦月 + 余垓带轨道 + 12 站点光点；未揭示站点显示为雾；点击光点回调 siteId。UI 侧栏仍可用卡片列表操作。

## 7. 视觉与交互总纲

- 色板：深茄紫/墨黑背景 `#090611`, `#120b1d`；tholin 紫褐 `#6d465a` / `#a26a7e`；甲烷青 `#6ff6df`；霓虹洋红 `#ff5fa2`；钠灯暖金 `#ffd37c`；冷白 `#f0eaff`。避免纯黑纯白大面积；整体有层次、有雾、有光。
- 字体：标题中文用 `"Songti SC","STSong","Noto Serif SC",serif`（或更有棱角的系统无衬线做标题，视视觉需要）；正文 `"PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif`；数据/英文 `"SF Mono","Menlo","JetBrains Mono",monospace`。零外部字体。
- 标题页：全屏 3D 行星 + 左侧大标题/导语/「接灯上任」「继续上回」「读图志」「怎么玩」；右上导航；底部灯历与数据；不要与其它 world 的版式雷同。
- 游戏 HUD：顶部资源与更漏；左侧竖排功能入口（建造/生产/星图/夜市/议事/图志/菜单）；右侧「夜港电波」动态与目标清单；底部选中对象信息/快捷操作；左下小地图；顶部时间控制（暂停/1×/2×/3×）；事件与结算用居中大卡片。
- 关键点：截图要一眼可读；1440×900 不溢出；1280×720 可用；390×844 至少标题/图志/玩法可用，游戏区有明确的「建议桌面端」提示或可用降级布局（不可出现遮挡到无法返回/无法阅读）。
- HTML 若采用主题三态要求：本项目是固定暗色视觉世界（游戏画面与氛围必须暗色），按 lab 豁免不套用 R-016 的亮色；但 `<html lang="zh-CN">`、skip link、语义标签、键盘可达按钮、焦点可见、aria-live 提示必须有。

## 8. 内容文件 schema（内容作者直接照此写）

### 8.1 `src/content/codex.js`

```js
export const CODEX = {
  title: '夜港图志', subtitle: 'NIGHTPORT FIELD NOTES',
  chapters: [
    { id: 'world', no: '01', kicker: 'WORLD / 行星', title: '……', lead: '一句话导语', paragraphs: ['……', '……'], facts: [{ label:'半径', value:'1,460 km' }], quote: { text:'……', by:'……' }, visual: 'planet'|'spectrum'|'rings'|'grid'|'street'|'ledger'|'belt'|'watch' },
    // 至少 8 章：world / felin / nightport / five-lamps / mirror-street / ledger / afterverge / seven-watches
  ],
  people: [{ id, name, alias, faction:'vein'|'neon'|'falcon'|'machine'|'authority'|'player'|'other', role, tagline, bio:['…','…'], quote:'…' }],
  timeline: [{ year:'灯历元年', title:'……', text:'……' }],
  glossary: [{ term:'灯权', en:'LAMP RIGHT', def:'……' }],
};
```
章节尽量配 3–5 段有画面感的正文、2–5 条事实、1 句引语。**不要写成设定说明书**：要有具体的人、地点、日常细节、俚语与矛盾。至少 12 位人物、12 条年表、22 条词条。

### 8.2 `src/content/events.js`

```js
export const EVENTS = [
  { id:'evt_blackout', watch:1, kicker:'一更 · 落钥', title:'断灯之后',
    source:'镜域热帖 #陆烬去哪了', 
    body:['……','……'], 
    quote:{ text:'……', by:'……' },
    choices:[
      { id:'open', label:'公开半本《夜账》', hint:'让所有灯下的人都来当审账人。',
        effects:{ res:{ lumen:-20 }, trust:{ authority:-4, neon:3 }, meters:{ net:6, street:2, leverage:-4 }, flags:['open_ledger'] },
        outcome:'……（选择后写入电波/更报的一句话后果）' },
      // 每条 3 个 choice，id 各不相同
    ] },
  // 恰好 7 条，watch 1..7 各一条；顺序与 watch 对齐。
];
```

- `effects` 的键只能是：`res:{ice,ore,he3,lumen,compute}`、`trust:{vein,neon,falcon,machine,authority}`、`meters:{net,street,leverage}`、`flags:['...']`。所有值均可正可负，UI 会自动生成增减标签。
- 七更主题链：一更·断灯之后（陆烬失踪/半本夜账）→ 二更·矿难直播（深井三号透水/镜域直播）→ 三更·假面（不夜街 AI 偶像/义体租约/梦盐）→ 四更·军单（六署采办/第四页/回扣）→ 五更·停摆（机工社罢工/机籍）→ 六更·断线（镜域被黑/熄灯者/陆烬录音）→ 七更·启明（长庚号抵轨/托管令或自治公投/终局）。
- 每个选择必须有真实取舍，不能有严格占优项；数值幅度合理（信任 ±2–8，meters ±3–8，资源 ±10–60）。与结局相扣的 `flags` 可用：`open_ledger`, `cover_ledger`, `faithful_procurement`, `inflated_procurement`, `hidden_ledger`? 具体命名见 lead 建议（内容作者可自定，但需要让 lead 知道；最终在契约末尾的「事件 flag」列表同步）。**七更的最终选择应显著影响 `authority`/`street`/`net`/`trust` 与结局走向**。

### 8.3 `src/content/endings.js`

```js
export const ENDINGS = [
  { id:'common', title:'万灯共治', en:'THE TEN THOUSAND LIGHTS', kicker:'终局 · 共治', tone:'……', 
    summary:'……', epilogue:['……','……','……'], quote:{ text:'……', by:'……' }, condition:'……（给玩家看的达成提示）' },
  // 8 条，id 必须为 common, vein, neon, falcon, machine, hegemon, drift, dark
];
```
- 每条 epilogue 3–5 段，要有具体人物/地点收束（霍砚、娄绯、岑隼、阿织、白珩、周岚、韩青等），不要泛泛而谈；`condition` 用玩家能理解的条件描述；`tone` 是 1–2 个词的印章/气质（如「共治」「铁脉」「长夜」）。
- 结局不是道德评分：vein/neon/falcon/machine 各有代价与尊严；dark 也不是单纯「输了」。

### 8.4 `src/content/voices.js`

```js
export const VOICES = {
  net: ['……', '……'],      // 镜域热帖/弹幕口吻，8+ 条，可带 #话题
  street: ['……', '……'],   // 街面耳语/夜摊闲话，8+ 条
  wire: ['……', '……'],     // 官方通报/六署电文/商情，6+ 条
  lowTrust: { vein:['…'], neon:['…'], falcon:['…'], machine:['…'], authority:['…'] },
  highTrust: { vein:['…'], neon:['…'], falcon:['…'], machine:['…'], authority:['…'] },
  watch: ['一更·落钥：……', ... 7 条氛围句],
};
```
lead 会按局面随机抽取并替换 `{name}` 占位符（若有）；避免依赖额外占位符。每条 18–48 字，像真人在夜里说话，不要像标语。

### 8.5 文档

- `docs/world-bible.md`：完整世界圣经（地理/生态/历史/经济/五方/日常/语言/禁忌/冲突/未解之谜），应能支撑后续作者与维护者，含 3000 字以上有质感的内容；可以复用 codex 但更系统。
- `docs/canon-brief.md`：面向实现/QA 的一页速查：名字、颜色、阵营、结局 id、事件 flag、数字与禁忌（如紫垓重力/温度/卫星名/年份）。

## 9. 技术约束与验证

- Node 22+；零依赖、零构建、零外网；Chrome/Edge/Safari 桌面；移动端可读标题、图志、玩法，HUD 响应式不崩。
- `node --test tests/*.test.mjs`：至少覆盖 hex 距离/寻路、经济与建筑、战斗与占点、星图流程、事件效果、七更循环、八结局可达、存档往返。
- `npm run playtest`：纯 Node 自动策略；输出各结局可达性与一局摘要。
- `npm run check`：内容一致性、无外链、必要文件/资源完整性。
- `npm run qa`：真实 Chrome（CDP，无依赖）全流程：标题 → 图志 → 开始 → 事件 → 建造/生产/移动/战斗/星图/贸易/环务令 → 更账 → 存档续玩 → 结局；输出断言与截图。
- 截图：`screenshots/01-title.png`、`02-codex.png`、`03-world.png`、`04-starmap.png`、`05-market.png`、`06-event.png`、`07-combat.png`、`08-ending.png`、`09-mobile-title.png`、`10-mobile-codex.png` 等。
- 不得有控制台 error；WebGL 不可用时显示 `#title-fallback` 与可读静态说明。

## 10. 协作规则

- 共享任务板：每项任务写清 `write_scopes`，先 `team_task_get` 再 `claim`，完成前跑自己的检查。
- 不要改别人独占的文件；需要改契约先告知 lead（root）。文件交叉只在 lead 集成时发生。
- 提交信息（若 lead 最终提交）：`feat(worlds): 新增《紫垓 · 环外长夜》3D 赛博朋克 RTS/4X 世界`。
- 实验区（`lab/`）豁免根仓库其余约定；本项目文档与变更日志自成一体。

---

## 11. 实现后注记（v1.0.0，2026-12-20）

> 契约在实现期有少量演化；**以当前代码与 README/design-notes/balance-notes 为准**。本节记录与上文示例的差异，供后续维护者对齐。

### 11.1 状态与流程
- 初始 `phase` 为 `'event'`；事件不存 `pendingEvent`，由 `campaign.currentEvent(state)` 按 `state.watch` 取 `EVENTS` 对应条目；`state.eventChoices[evtId]` 防重复。
- 新增/明确字段：`state.production`（串行训练队列）、`state.orders`（环务令冷却）、`state.lastReport`、`state.watchSnapshot`、`state.raids`、`state.stats`、`state.flags`、`state.eventChoices`、`state.fx`、`state.nextId`、`state.market.tick`。
- 归灯站不是 `state.buildings` 里的建筑，而是 `state.districts.homelamp`（`core` 数值）；`BUILDINGS.core` / `BUILDINGS.stronghold` 仅作元数据，`BUILDABLE` 为 11 项。`MAP.start.buildings` 为 3 座（冰井/燃灯站/守备坞）。
- `finishWatch(state)` 在更末同时做：商约过期、审计（暗账 ≥60 或六署信任 <28）、人口增减、镜域/街面漂移，并产出 `lastReport`；`advanceWatch(state)` 负责 2 更黑潮（2/4/6）、低信任施压队、新商约与新事件；`checkOutcome(state)` 每 tick 末触发立即失败/全占；`evaluateEnding` 仅在七更末调用。
- `requestFinishWatch` 30 秒门禁；`finishWatch(state,{early:true})` 直接更末（`requestFinishWatch` 封装）。

### 11.2 终局阈值（最终）
```js
ENDING_RULES = {
  common: { avgTrust:56, minAllies:2, minTrust:38, net:58, street:58, leverageMax:45, sites:5, pop:32, corePct:50 },
  factionMinTrust:60, factionScore:68,
}
```
新增 `minTrust` 与 `corePct`（`homelamp.hp/homelamp.maxHp ≥ 50%`），已同步 `endings.js common.condition`、`canon-brief.md` §6/§8、HUD 罗盘 9 项、`tests/campaign.test.mjs`。优先级：`dark → hegemon → common → 四阵营按分数 → drift`。

### 11.3 地图与开局（相对早期草图的改动）
- 深井塔 `(1,1)`（原 2,2）；机工坞 `(8,9)`（原 7,8）；he3 节点 (3,3)/(11,0)，ice 节点 (12,4)（避让冰湖/冰脊）；`MAP.edges = [(0,9),(13,7),(12,0),(0,3)]`。
- 初始单位：3 巡逻（4,7 / 2,7 / 1,6）、1 萤火（4,5）、2 工蜂（3,7 / 2,5）；星图初始已测绘：霜畿、远垓站；初始契约 3 商约 + 1 采办。
- 索敌：玩家单位闲置/守军平时均 **2 格**；守军警报 9 格；`guardAggro` 常量实际不使用。开局 8 秒无自动交火由单测锁定。

### 11.4 接口
- 三套 3D 场景均为动态 `import()`，由 `main.js` 的 `ensureTitleScene/ensureWorldScene/ensureStarScene` 创建与容错；`worldScene` 构造参数 `{canvas, map}`；`starScene` 构造参数 `(canvas, SITES)`。
- `starScene` 实际 API 还包括 `screenToSite/getSiteScreenPosition/renderOnce/select/getInfo`，选择回调用 `setOnSelect(fn)`；标题 `titleScene` 还含 `start/stop/renderOnce/getMetrics/spinBy/_debug`。`getMetrics()` 自 1.0.1 起给 `spinAngle / spinInertia / dragVelocity / dragging / hoverPlanet`（旧 `yaw/pitch` 弹簧字段已移除）；`spinBy(rad)` 拨动自转相位。
- `state.fx` 条目：`{id,type:'shot'|'hit'|'boom'|'spark',from:{x,z},to:{x,z},ttl,maxTtl?,color}`；`worldScene.sync` 消费。
- `worldScene.setView` 接受契约形状，并兼容 `selectedIds`、`placement`、`buildHexes` 等别名；主控传 `selectedUnitIds/selectedBuildingId/selectedDistrictId/hover/ghost`。
- 质量保证：`scripts/qa.mjs` 162 项真实 Chrome 流程；`scripts/playtest.mjs` 8/8 结局；`scripts/check-content.mjs` 105 项；`npm test` 31 项。详见 `docs/qa-report.md`。
- 已接管的街区不再易手/不再被扣血；`captureDistrict` 会清除玩家单位对该街区的残留 attack target。`hitDistrict` 对非 homelamp 的己方街区直接返回。归灯站是唯一可失守据点。
- 单位 `c/r` 与 `px/pz` 必须一致：`advanceMove` 每步与 `tickUnits` 每 tick 用 `worldToHex(px,pz)` 回填（边角死区 null 保留）；避免自动接敌清 path 时的点选错位。
- 读档：`deserializeState` 先过 `isValidState` 必需结构校验；残档返回 null（标题回落无存档），可选字段再修补。

### 11.5 内容
- 最终内容计数：CODEX 8 章 / 17 人 / 19 年表 / 43 词条；EVENTS 7 × 3；ENDINGS 8 × 5 段；VOICES net 18 / street 18 / wire 14 / low-high 各 15 / watch 7。
- 21 个 flag 留痕，不作硬阈值；完整语义表在 `canon-brief.md` §5.2。
- 新事件链：`evt_blackout → evt_mine → evt_mask → evt_procure → evt_strike → evt_blackout2 → evt_dawn`；半本《夜账》→ 第四页 → 41.7 MHz 录音 → 归航灯里的另半枚灯钥。
- `common` 结局正文与新前提（五方无翻脸 / 灯芯≥50%）已由内容作者核对，无冲突。


### 11.6 弹窗点击窗外关闭（1.0.3）
- `handleBackdropClick` + `backdropPressEl`（pointerdown/up capture）实现：codex/howto/menu/confirm/star 可点遮罩关闭；event/report 保护并 toast 提示；confirm 等 cancel。按下与抬起均在遮罩本身才关闭。

### 11.7 图志卷章视觉类命名空间（1.0.4）
- `chapterPage()` 的卷章 visual 类为 `ca-scene-<visual>`（`ca-scene-grid / rings / spectrum / street / ledger / belt / watch`），不要用 `ca-<visual>`：会与装饰子元素 `.ca-grid / .ca-ring / .ca-orb …` 撞名。第 03 卷 `grid` 曾因此让 `.codex-art` 吃上 `.ca-grid{position:absolute}`，脱离文档流并盖住页眉与目录，导致真实鼠标点不了 01/02。
- QA 需用真实鼠标逐卷点选并断言 `elementFromPoint` 命中卷章按钮；不能用 DOM `.click()` 代替。
