# 栖澜 · 万卷潮

### QILAN — THE PAGE TIDE

> **「潮水把答案推向岸边，我们负责把问题留下。」**

一颗被青蓝水域与绿色植物覆盖的星球，一座被浮根托起的活体图书馆，一季十二潮的听卷人生。  
**太阳朋克 × Frutiger Aero** · 3D 浮岛漫游 · 沉浸挂机 · 开放式馆务经营 · 社会与财务模拟

![标题页](screenshots/01-title.png)

| 浮岛与七窗 | 潮心馆 |
| --- | --- |
| ![浮岛](screenshots/03-island-day.png) | ![潮心馆](screenshots/04-heart-panel.png) |
| 万卷图志 | 望潮夜 · 馆运 |
| ![图志](screenshots/12-codex.png) | ![结局](screenshots/14-ending.png) |
| 留馆 | 手机 · 标题 |
| ![留馆](screenshots/13-idle.png) | ![手机标题](screenshots/15-mobile-title.png) |

> 更多截图（36 张）在 [`screenshots/`](screenshots/)，从标题、到馆帖、七窗、信笺、图志、结局、归馆笺到移动端全套都有。

---

## 立即开始

**不需要安装依赖、不需要构建、不需要联网。** 只需要 Node 22+ 与现代浏览器（推荐 Chrome / Safari / Edge）。

```bash
cd lab/worlds/qilan
./run.sh                # 或：node serve.mjs
# 打开 http://127.0.0.1:8804/
```

- 指定端口：`./run.sh 9000` 或 `node serve.mjs 9000`。
- 首次打开会有约 1 秒的启动幕；点击 **「接住听卷铜环」** → 读到馆帖 → 进入浮岛。
- 存档在浏览器 `localStorage`（单槽）：`qilan-page-tide-save-v1`；馆运簿与「已看过到馆帖」跨周目保留。想重新开始可在 HUD「菜单 / 小柜」→「重新开始本季」（会先确认）。
- 标题页 / HUD 右上角「声景」可开环境音（需要一次点击，浏览器才允许出声）。

### 操作

| 操作 | 说明 |
| --- | --- |
| 点底栏七窗 / 点地图图钉 / 数字键 `1–7` | 自动寻路走到该窗并打开潮窗侧栏 |
| `W A S D` / 方向键 | 在岛上走动（打开面板时会先关面板再走） |
| 鼠标 / 单指拖动 | 环视浮岛；滚轮缩放；图中发光游页靠过去按 `E` 或点提示拾取 |
| `E` | 拾取附近游页 / 进入最近地点 |
| `Esc` | 关弹层 → 关面板 → 退留馆 → 开小柜（只关最上层） |
| 点顶部潮钟 | 手动暂歇潮钟（再点恢复）；开面板/弹层也会自动暂停 |
| 「留馆」 | 收起界面，环岛看潮；潮钟照常走；出现归馆笺或未读事件时不打扰，点提示回案前 |
| 其它 | 顶部「案头」看手边事与馆务手记；「图志」读《万卷图志》；「馆势」看总览；「菜单」暂歇/回标题/重开 |

---

## 这一季，你会经历什么

你是新到任的**听卷人阿澄**，接手前任**闻溪**留下的听卷铜环。大潮季有 **12 潮**（每潮现实 90 秒：晨 → 午 → 暮 → 夜），每潮结束结一次账、推进一次剧情；第 13 潮起进入「长潮」，可以继续留馆补课，也可以随时上望潮台主持**望潮夜**，让一季的「馆运」落定。

### 七扇潮窗

| 潮窗 | 你在这里做什么 |
| --- | --- |
| **潮心馆** | 定三股潮眼：六种卷种 × 三种读法（细读 / 流读 / 共读）。这是所有产出的心脏。 |
| **育才院** | 给三位学徒排课：阿棠（诗与歌）、阿栎（自然志）、小满（星图数理）；亲授 / 共读 / 田野；三段课业后主持出师答辩。 |
| **织卷坊** | 把 18 卷馆藏以精校 / 流通 / 共读三个版本之一入藏；每卷永久提升同卷种潮眼 +12%，并解锁《万卷图志》卷灵条目。 |
| **青芷账房** | 看一本现实的账：定补、共阅收入、代工、合作金、灯油纸墨、津贴、修缮、用度、灯油涨价；调共阅方案 / 用度，发起共筹、接代工、借钱与还钱。 |
| **缄默库** | 三台受控 AI：**砚龟 T-01**（归架）、**页蛾 M-02**（修纸）、**听贝 Q-03**（应答）；三缄「不代答、不擅断、不越夜」；选三缄 / 共驾 / 封存，给限位器升级。 |
| **浮根圃** | 3 段岛上口述史、6 张可拾起的游页；苔婆、阿栎与慢慢长的根。 |
| **望潮台** | 十二潮之后，在这里举灯主持望潮夜；把这一季的账、人和书念给潮水听，落定 8 个馆运之一。 |

岛南的**听潮埠**是出生点，阿锅的「一勺潮」夜宵摊与去往外岛的船在这里；**万卷图志**（八章 40 条 + 人物志 11 人 + 卷灵 + 年表 + 口述 + 词条搜索）随时可在标题或游戏内翻开——一开始全部可读，不锁内容。

### 三位学徒

| 学徒 | 年岁 / 卷种 | 最合拍的教法 | 出师后可能去向 |
| --- | --- | --- | --- |
| **阿棠** | 17 · 诗与歌（狸花耳、橘红围巾） | 田野 | 留馆编诗选 / 去听潮埠夜校教诗 / 去铜垣做内容顾问 |
| **阿栎** | 22 · 自然志（墨绿绒毛、粗稳尾巴） | 共读 | 守浮根圃 / 带夜校孩子下潮间带 / 带种子去外岛开分圃 |
| **小满** | 19 · 星图数理（淡金耳尖；弟弟小豆的药费） | 亲授 | 留馆开「星图与潮汐」/ 瞬答驻外观察员 / 公开答辩（留下或离开） |

### 八种馆运

| 馆运 | 一句话 |
| --- | --- |
| **万卷潮生** | 藏卷、烛思、公信、边界、馆心、账本与学徒都长成了。 |
| **半开的窗** | 有限合作下守住了边界与公共性；不是纯白，但清醒。 |
| **潮平岸阔** | 没有奇迹也没有大错；账平、人和、书在。 |
| **一盏灯，万卷书** | 藏卷与边界很硬，公信或读者却疏远，像一座漂亮的孤岛。 |
| **人来了，卷没留住** | 热闹、温暖，却经不起下一季。 |
| **答案很满，问题很轻** | 馆还在，读者可能更多，但人不再自己想了。 |
| **灯熄了，书还在** | 财务或人心撑不住，馆门合上；但书与种子还在。 |
| **根还浅，潮还长** | 活下来了，但很多事还浅；不是失败，是还在长。 |

完整阈值、优先级与 8 条确定性通关路线见 [`docs/balance-notes.md`](docs/balance-notes.md)；八条路线都可以用 `npm run playtest` 复现。

---

## 核心系统速览

- **资源**：活页（产出 / 课程 / 入藏 / 代工消耗）· 烛思（深度与思考）· 阅众 · 卷贝 · 公信（0–100）· 人机边界（0–100）· 馆心（0–100）· 藏卷（18 卷）· 出师（0–3）· 馆运。
- **潮汐**：晨 / 暮涨潮 → 活页 ×1.2；午 / 夜退潮 → 烛思 ×1.25；每潮 90 秒，从晨潮开始走完四段。
- **财务压力**：初始账净 **−14 贝 / 潮**；第 7 潮起灯油每潮再 +8。可以靠共筹、代工、工造录卷流、入藏流通版、瞬答检窗、调配用度与共阅方案来撑；现金见底会触发债务提醒，借款 4 潮后自动扣 140，违约直接进入「灯熄」结局。
- **17 封潮笺**（12 封定相 + 条件支线 + 3 封出师答辩），每封三个选项；选择带即时数值 + 长期旗标，改变后续来信与结局。
- **离线潮息**：离开页面 / 切后台时**潮钟不走、事件不触发、课业不完成**；回来按当前三股卷流折算「潮息」，只收活页 / 烛思 / 阅众，**封顶 8 潮等量、折率 0.6**（约离馆 20 分钟攒满）；≥45 秒才弹《归馆笺》。留馆时页面开着潮钟照常走。
- **馆运簿**：8 种结局收满后解锁全部卡片；跨周目保留。**《万卷图志》** 8 章 40 条 + 11 位人物 + 3 段口述 + 年表 + 41 词条 + 星体数据，从标题页与游戏内均可读。
- **无外链、无 CDN、无远端字体 / 图片 / 模型**：星球、浮岛、建筑、角色、页鲼、气泡、光点、图标全部程序化生成；声景为 WebAudio 实时合成。

---

## 技术架构

零依赖、零构建：**原生 ES Modules + vendored Three.js r187 + Node 静态服务器**。

```
index.html              标题 / 游戏 / 留馆 / 结局 / 弹层 / 启动幕 语义骨架
src/
  main.js               状态机：标题→游戏→结局→标题；存档/读档；潮钟；离线；声景；事件委托；焦点管理
  styles.css            全部视觉：太阳朋克 × Frutiger Aero；响应式；动画降级
  content/              世界常量 world.js · 事件 events.js · 学徒 apprentices.js · 卷 volumes.js · 结局 endings.js · 图志 codex.js
  sim/                  engine.js 纯函数引擎 · selectors.js 速率/账本/提醒 · ending.js 馆运判定 · offline.js 潮息
  three/                worldArt.js 程序化浮岛 · worldStage.js 相机/寻路/输入/图钉投影 · avatar.js 听风裔 · titleScene.js 独立标题场景
  ui/                   views.js HTML 模板 · codex.js 《万卷图志》 · icons.js 手写 SVG 图标
  audio/soundscape.js   WebAudio 环境声
scripts/                playtest.mjs · qa.mjs · check-content.mjs · shot.mjs
tests/                  content.test.mjs · sim.test.mjs · playtest.test.mjs（19 项）
docs/                   world-bible · canon-brief · design-notes · balance-notes · qa-report · qa-results.json · build-contract（历史契约）
vendor/three.module.js  Three.js r187
screenshots/            QA 生成 36 张最终截图（主流程 34 + WebGL 回退 2）
```

- **纯模拟核心**：所有动作返回新 state；`hydrateRun` 做存档清洗；时间由调用方给，单测可完整快进一季。
- **3D 渐进增强**：`worldStage` / `titleScene` 失败时自动回退 CSS 场景；DOM 的七窗、图钉、底栏、侧栏、弹层始终可用。`window.__QILAN__.worldFailed` 可观测。
- **自动寻路与取景**：A* 网格路点；自动走到各窗时相机按目的地环绕到外侧（避免潮心树挡镜头）；WASD、拖拽、滚轮与点地行走共用同一相机。
- **存档**：`localStorage` 单槽；`meta` 独立（馆运簿、是否看过到馆帖、周目数）；每动作 + 3.2 秒自动存；`visibilitychange/pagehide/beforeunload` 兜底。
- **可访问性**：语义按钮与 ARIA、焦点陷阱 / 恢复、`skip-link`、`:focus-visible`、`prefers-reduced-motion`、移动端断点（1000 / 760 / 390）。
- **调试接口**：`window.__QILAN__` 只读状态 / `advance` / `setPhase` / `teleport` / `loadState` 等，QA 用它读状态与做分支；正常玩不需要。

更细的设计动机、踩坑记录与工程取舍：**[`docs/design-notes.md`](docs/design-notes.md)**。

---

## 测试与验收

```bash
npm test            # 19 项：内容结构 / 模拟规则 / 8 馆运通关
npm run playtest    # 8 条确定性策略 → 8 个不同结局（实测 8/8）
npm run qa          # 自起服务器 + 无头 Chrome 全流程 70 项断言 + 34 张截图 + 0 console error
npm run qa:fallback # 禁用 WebGL 的回退链路 6 项断言 + 2 张截图 + 0 console error
npm run check       # 内容 / 交付 / 文档自检
npm run shot -- --url http://127.0.0.1:8804/ --out screenshots/x.png --width 1440 --height 900
```

**最近一次验收（2026-12-20）**：`npm test` 19/19 通过；`npm run playtest` 8/8；`npm run qa` **70/70** 通过、34 张截图；`npm run qa:fallback` **6/6** 通过、2 张截图；合计 **36 张截图、0 console error**。证据在 [`docs/qa-results.json`](docs/qa-results.json)、[`docs/qa-fallback-results.json`](docs/qa-fallback-results.json) 与 [`docs/qa-report.md`](docs/qa-report.md)。细节与残余风险（Safari/Firefox、真机触屏、低端 GPU 帧率等）见该报告。

> 环境：macOS + Node v24.22.1 + Chrome 159 Headless（SwiftShader 软件 WebGL）。`scripts/qa.mjs` 会自己启动静态服务器（默认 8846）与 Chrome，不需要显示器；可用 `QILAN_QA_PORT` / `CHROME` 覆盖。

---

## 文档索引

| 文件 | 内容 |
| --- | --- |
| [`docs/world-bible.md`](docs/world-bible.md) | 世界圣经：星球、生态、听风裔、社会、经济、七窗、人物、历史、事件与结局设定 |
| [`docs/canon-brief.md`](docs/canon-brief.md) | 给内容作者与美术的速查简报 |
| [`docs/design-notes.md`](docs/design-notes.md) | 设计命题、视觉 / UX / 3D / 架构决策、踩坑与已知边界 |
| [`docs/balance-notes.md`](docs/balance-notes.md) | **最终数值**：公式、初始状态、行动、学徒、潮息、8 馆运阈值与 8 条通关证据 |
| [`docs/qa-report.md`](docs/qa-report.md) | 验收报告：70 项 QA、19 项单测、缺陷修复表、残余风险 |
| [`docs/qa-results.json`](docs/qa-results.json) | 最近一次 QA 的机器可读结果（逐条断言 + 截图清单） |
| [`docs/build-contract.md`](docs/build-contract.md) | 首版施工契约与数据字典；**历史数值已由 balance-notes 覆盖**（文首有说明） |
| [`docs/theory/new-naturalism.md`](docs/theory/new-naturalism.md) | **新自然主义 · 自然与科技共生的游戏创作纲领**（理论草稿 v0.1，约 5 万字符）：定义与公理、三重自然、美学、机制、AI 伦理、评价量表、未来种子与工具箱 |
| [`docs/proposals/new-naturalism-improvement.md`](docs/proposals/new-naturalism-improvement.md) | **《栖澜》新自然主义改进提案 · 潮间带计划**（v0.1，待评审）：潮间带听风滩、年轮与回声、轻潮与一页潮报、归返笺、下一步路线与决策清单 |
| [`CHANGELOG.md`](CHANGELOG.md) | 交付与修订记录（当前 v1.0.4） |

---

## 已知边界

- 只在 macOS Chrome 无头环境中完成自动化验收；Safari / Firefox / 真机触屏 / 真实听感 / 低端 GPU 帧率未自动覆盖（详见 `docs/qa-report.md` §5）。WebGL 被禁用时的标题与世界回退由 `npm run qa:fallback` 覆盖（进入游戏、七窗侧栏可用；未跑完整一季）。
- 世界没有物理碰撞与建筑内部；点地寻路是网格 A* + 圆形避让。
- 单存档槽；新季覆盖旧季，仅馆运簿、已见结局与到馆帖标记跨周目保留。
- 字体使用系统宋体 / 黑体 / 圆体回退；跨平台字形略有差异。
- 全部美术与声音为程序化 / 合成，无外部素材；Three.js r187 已随仓库 vendored（MIT License）。

---

## 制作

- 设计、世界观、叙事、程序、美术、声音、QA 于 2026-12-20 一次成型交付；`lab/worlds/qilan/`。
- 世界名、人物、文本与程序化美术均为原创；若你也是第一次来栖澜——**请把耳朵借给风，把灯交给夜。**
