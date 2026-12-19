# 《金稔纪 · 万穗长明》验收报告

> 验收日期：2026-12-19 ｜ 版本：1.0.4 ｜ 项目：`lab/worlds/jinren/`
> 环境：macOS arm64 ｜ Node v24.22.1 ｜ Google Chrome 159 headless（`/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`）｜ 1440×900 @DPR1 / 390×844 @DPR2
> 所有自动化入口都可复现；运行时只访问本机静态服务（`http://127.0.0.1:8799`），无任何外部网络资源。

---

## 1. 结果总览

| # | 检查 | 命令 | 结果 |
| ---: | --- | --- | --- |
| 1 | 模拟/内容单测 | `npm test`（`node --test tests/`） | **37 pass / 0 fail**；~0.2s |
| 2 | 自动试玩 / 九种年景可达 | `npm run playtest` | **9/9 场景通过，9/9 结局覆盖**；确定性可复现 |
| 3 | 内容与接线健康检查 | `npm run check` | **40 通过 / 0 失败** |
| 4 | 桌面真实鼠标 12 候全流程 | `node scripts/qa-playthrough.mjs`（`QA_SCREENSHOTS=1`） | **77/77 检查通过**；0 error / 0 exception；万穗长明 |
| 5 | 移动端触屏 390×844 | `node scripts/qa-mobile.mjs` | **39/39 通过**；0 横向溢出；0 error / 0 exception |
| 6 | 补充 QA：标题页/声景/下载/续玩/菜单 | `node scripts/qa-extras.mjs` | **27/27 通过**；0 error |
| 7 | 墟市专项（真实鼠标） | `node scripts/qa-market.mjs` | **22/22 通过**：卖粮、签 10 担青穗契、借 20/还 10、买新种、捐义仓、买豆青；逐项读存档校验 |
| 8 | 图志切章回归（真实鼠标，v1.0.1） | `node scripts/qa-codex.mjs` | **32/32 通过**：DOM 不重建、无 running 入场动画、导航滚动保持、页脚翻章/焦点、连切 8 章 |
| 9 | 图志→手记入口（真实鼠标，v1.0.3/1.0.4） | `node scripts/qa-journal.mjs` | **24/24 通过**：标题页无死按钮并给说明；游戏内真正打开手记；2 条以上条目；关闭回到原章节 03；1440/390 按钮不重叠、无溢出；0 error |
| 10 | 截图巡游：pin/田块/播种/灯下/墟市/人物志/图志/手册 | `node scripts/qa-tour.mjs` | **14/14 通过**；0 error |
| 11 | 标题星球自检 | `node tests/manual/planet-check.mjs` | **64/64**；0 error；轴⟂星环 / b:a 对齐、云层随自转、向右跟手、轻点轻推、惯性、reducedMotion、降级/context lost/390×844 |
| 12 | 主屏 3D 自检 | `node tests/manual/scene-check.mjs` | 见 `tests/manual/scene-report.json`；60.3fps、221 draw calls、234,718 三角、209 objects；0 errors |
| 13 | 声景自检 | `tests/manual/audio.html`（CDP 真点） | **76/76**；OfflineAudioContext 电平无削波；0 errors；无外部请求 |
| 14 | 语法 | `node --check` 全部 `src/**/*.js`、`scripts/*.mjs`、`tests/**/*.mjs` | 全通过 |
| 15 | 文档/截图 | 人工 + `check-content` | 见 §4–5；28 张最终截图已逐张目检 |

> 注：`qa-playthrough` 的 77 项包括：标题/序章/12 候事件/每次田事/每次灯下/12 次夜账/结局页 4 项/390×844 结局溢出/图鉴/回标题/新一年确认/控制台。机器可读日志位于 `/tmp/jinren-qa-final.log` 等临时路径；本文记录最终计数。`qa-mobile` 39 项、`qa-extras` 27 项、`qa-market` 22 项、`qa-codex` 32 项、`qa-journal` 24 项、`qa-tour` 14 项为脚本 `checks` 数组最终计数。

---

## 2. 逐项说明

### 2.1 `npm test` — 37 项单测

`tests/sim.test.mjs` 覆盖：

- 开年状态/数值/五谷/五席/六人/初始事件；
- 所有公开操作的纯函数性与冻结 state；确定性重放；
- 播种（老种/新种/买种/窗口/工筹）；开闸、补灌、巡田、追肥（新垦 +17、每候一次）；开镰（地力、还种、豆青养地、未熟不可收）；收成公式全部乘数；
- 落夜：生长、草情 −6、蒸发与南坡 +4、休耕 +3、家火 −3、利息 1.5%、口粮顺序与赊买/欠账；
- 旱与草情惩罚；第 11 候初霜全毁；晚收掉粒；
- 8 个灯下行动、一灯一候、场景返回；
- 卖买/农资/义仓/青苗贷/青债上限/青穗契（锁价/定金/风险 +2 每十担/上限/封簿）与交割（自仓/补买/欠账）；
- 15 事件/45 选项结构、effects 合法性、when 分支、事件结算、重复拒绝、举火与起战判定、战时事件、停火、自动起战、战事入夜、战事中的 2 工/征粮/乡暖/家火/边靖/指数、t11 亲自上岭→归犁；
- 金潮风险/变盘阈值/软着陆/轻/深/义仓减半/共仓返利/青穗契第 9 候结算；
- 存档序列化/恢复、损坏/版本/缺字段/非法作物/负库存/非法结局拒绝；合法结局状态可存；
- 内容规模：8 章图志、6/5/6 志、8×3 灯下、9 结局、六人 epilogues；九种年景（实际运行 `playtest`）；界面选择器/摘要/手记。

运行：`37 tests, 37 pass, 0 fail`（Node v24.22.1；~210ms）。

### 2.2 `npm run playtest` — 九条路线

脚本对每个场景从 `createRun()` 开始，逐候应用事件、田事、灯下与市场操作，结束后断言 `endingId === expected`。最终输出：

```
PASS  everlight     → everlight    万穗长明
PASS  newseed       → newseed      新种之年
PASS  fullgranary   → fullgranary  满仓不暖
PASS  sharedbowl    → sharedbowl   荒年有义
PASS  homeward      → homeward     归犁
PASS  war           → war          雾岭烽穗
PASS  bubble        → bubble       金潮泡沫
PASS  emptyhearth   → emptyhearth  空灶
PASS  afterglow     → afterglow    余穗

结局覆盖：9/9 … 场景通过：9/9
✓ 九种年景全部可达，且路径可复现。
```

终值表、关键抉择、阈值设计与已知平衡边界见 [`balance-notes.md`](balance-notes.md) §7–9。

### 2.3 `node scripts/qa-playthrough.mjs` — 真实鼠标 12 候

- Chrome Headless + CDP；每次点击均通过 `Input.dispatchMouseEvent`（moved → pressed → released，真实指针路径，不用 JS `.click()`）；`Page.captureScreenshot` 截图。
- 流程：标题（星球 ready、6 facts）→ 接过穗印 → 开犁信 → 第 1 候事件/选甲/结果/回到田里 → 每一候执行 **3 次田事**（播种/开闸/巡田/追肥/开镰）、**1 次灯下**（8 个行动轮换）、**落灯**（有未用 AP/已熟田/初霜时弹确认）、**夜账 → 下一候** → 第 12 候 → 万穗长明 → 图鉴 → 回标题 → 再种一年需确认。
- 断言：每一步的真实 UI 文案（如 `第 5 候 · 灯下「gu」场景打开`、`第 7 候出现落灯确认`、`第 8 候 金潮好价`、`第 9 候 雾岭夜火`）、结局标题 `万穗长明`、六人 epilogue 6 张、年账 8 项、图鉴 9 格/已识 1、回标题出现「翻看上一年」、新一年确认弹层；结束时 `console errors=0`。
- **77/77 通过**。状态终值：仓 51.6 担（开镰收成）、穗券 57.6、欠债 52.7、家火 62、人均 77.3、乡暖 71、乡望 76、边靖 78、金潮未变盘、新种占比 0%。
- 覆盖的 12 个事件：`t1_open` → `oldway`、`t2_water` → `canalPlan`、`t3_seed` → `both`、`t4_debt` → `truth`、`t5_fleet` → `coop`、`t6_herd` → `talk`、`t7_firstcut` → `feast`、`t8_calm` → `seedReserve`、`t9_spark` → `talk`、`t10_harvest` → `storedWell`、`t11_frost` → `seedBook`、`t12_newyear` → `common`。
- 真实指针穿过的主要元素：标题按钮、开犁信按钮、选项按钮、关闭/回到田里按钮、田块标题、播种按钮、开闸/巡田/追肥/开镰、灯下卡、tab、落灯/确认、夜账翻页、图鉴按钮、回标题、再次开年确认。**弹层遮罩/面板的 pointer-events 经真实点击验证可交互**。

### 2.4 `node scripts/qa-mobile.mjs` — 390×844 触屏

- 设备模拟：390×844、DPR2、`mobile:true`、`Emulation.setTouchEmulationEnabled`；使用 `Input.dispatchTouchEvent`（touchStart → 55ms → touchEnd）。
- 流程：标题页 → 触摸「接过穗印」→ 开犁信 → 去田里 → 事件 → 选第一项 → 结果 → 回田里 → 主屏（3D/pins/移动 HUD/底部纸卡）→ 田块选中 → 播种弹层 → 关闭 → 墟市 → 交易弹层 → 图志 → 长明庄舆图 → 关闭。
- 断言：每一步 `document.documentElement.scrollWidth <= 390`；弹层 `scrollWidth <= clientWidth +2`；6 个 scene pin 可见；左侧岁计 `display:none`、移动 HUD 显示；底部纸卡高度 >350px；图志舆图渲染；控制台 0 error。
- **39/39 通过**；无横向溢出。
- 另外 QA 在结局页切到 390×844 视口验证：`390/390` 无溢出并截 `28-mobile-ending.png`。

### 2.5 `node scripts/qa-extras.mjs` — 标题页/存续/声景/下载

- 真实鼠标：标题页打开图志（8 章侧栏）并关闭；打开农事手册；**点击遮罩关闭**；标题声景开/关（按钮 `is-on` 与 label 验证）；开年 → 第 1 候事件/播种上堰/灯下阿嬷/落灯/第 2 候事件；**Page.reload → 继续上回** 到第 2 候「水簿上的名字」；续玩后上堰田仍是金穗麦、`localStorage` 里 turn=2；手记弹层（有事件/播种/灯下/夜账记录）；下载 `金稔纪_长明灶岁记_第2候.md`（817 字节，含“长明灶岁记”与“第 2 候”）；菜单 → 回标题后仍可继续。
- **27/27 通过**；0 error。
- 说明：`Browser.setDownloadBehavior` 指向 `/tmp/jinren-qa-downloads` 验证真实 Blob 下载。

### 2.6 `node scripts/qa-tour.mjs` — 截图巡游

- 真实鼠标：点 3D pin「墟」→ 切到墟市、场景条显示金桥墟、pin 激活；点场景条回全景；选上堰田并展开；打开播种弹层；灯下阿嬷场景；交易弹层；青穗契确认弹层；乡情六人；人物志；图志星与壤；长明庄舆图；菜单 → 农事手册。
- **14/14 通过**；0 error。

### 2.7 标题星球（`tests/manual/planet-check.mjs`）

- **64/64 检查全过**、0 console error（强制 context lost 有 20 条 Three 的 WebGL delete 警告，非 error）；1440×900 / 390×844；**v1.0.2 新增**：自转轴投影左倾 15.50° ⟂ 星环长轴 15.5°、`sin(12.56°)=0.217` = 内环 b/a、外轨道与内环共长轴、北半球可见；向右拖 → spin 增加（地表向右跟手）、轻点轻推 Δ0.22 rad/0.34s、行星外拖动不响应（清惯性后 Δ0.0036）；另用 24px 向右拖动前后帧亮度的互相关峰值验证：画面位移 +43px（正=向右，与 spin 增加同向）；**v1.0.3 云层**：`cloudDriftRate 0.00082 / spinRate 0.0082 = 10.0%`（修前 56%）；8 秒跨帧亮度互相关：云层位移 4px → 13px、与地表 11px 基本同步（修前云 4px vs 地表 8px）；原有拖动/惯性/慢自转/悬停 cursor/不抢滚轮/`reducedMotion`；`context lost → 兜底 → restored 恢复`；DPR 1.75；`?fail=1` 时 `available:false`、无未捕获异常、CSS 兜底。
- 实测水面 40.16%（目标 40.8% 的等面积量化误差 0.6pp）；初始朝向可见半球 43.3%；行星中心 (979.2, 463.5)，r=306；镰月 (1270.7, 156.9)；60.3fps；drawCalls=1、triangles=2（全屏解析 shader）。
- 已知：强制 context loss 时 Three 有少量 WebGL delete 警告（非 error，恢复正常）。

### 2.8 主屏 3D（`tests/manual/scene-check.mjs` / `scene-report.json`）

- 最终实测：overview **60.3fps**，drawCalls **221**、triangles **234,718**、objects **209**；DPR1.75 有单独测试；`reducedMotion`、战事烽火、雨/雪/旱风、选中、六个 focusPlace、锚点 10Hz、WebGL 失败降级、`onSelectField` 点击、resize/移动端 390×844（DPR1.75，60fps，anchors 在可见带）。
- 集成后的桌面 overview anchors（1440×900）全部落在左右纸卡之间的可见带：home (446, 385)、fields (669, 460)、canal (628, 383)、market (924, 432)、watch (903, 231)、seedhall (482, 286)。
- 手机 390×844：overview 切到高位远机位，anchors 约 y=130–360（可见）；深链/选中/相机焦点测试通过。
- 自检时出现 2 条 Chrome 的 `WebGL: INVALID_OPERATION: texImage3D ...` LOG（非控制台 error），来自纹理上传参数，不影响画面/帧率；完整记录见 `scene-report.json`。

### 2.9 声景（`tests/manual/audio.html`）

- 76/76 通过；0 console errors / 0 exceptions；无外部请求；加载时 `enabled=false, state=off, ctxCount=0`；真实鼠标点击启用后 `state=running, ctxCount=1`；5 档 mood、10 天气+null、12 音效逐个；隐藏→suspend→恢复→running；disable/toggle/dispose 正常；selftest 15/15；R-016 三态测试页（audio.html 自己的试听台，不参与主界面）。
- OfflineAudioContext 电平：ending −26.1 dBFS、title −27.3、farm −30.0、event −31.0、none=0；峰值 0.09–0.18，无削波；12 音效峰值 0.037–0.157，无削波；天气的 wind/rain/雪变化正常；过渡无掉零/无台阶。
- 未做人耳听感验收（无扬声器），已记录为已知限制。

### 2.10 墟市专项（`scripts/qa-market.mjs`）

- 真实鼠标：卖 1 担金穗麦（仓 5→4、入账 6 券、toast 回执）；青穗契确认弹层（锁价 7.08、定金 14、签 10 担 → 风险 38→40、现金 84→98）；借 20/还 10（债 68→58、现金 118→108）；买 4 升金穗九号（−7.2 券）；捐 2 担入义仓（仓 2 担、义仓 10、乡望 52、灶议 53、乡暖 56、风险 40→38）；交易弹层切「买入」、买 2 担豆青（1.8→3.8 担，按 5.71 券/担扣 11 券）；每一步都从 `localStorage['jinren.save.v1']` 读回 state 断言；控制台 0 error。
- **22/22 通过**。

### 2.11 图志切章回归（`scripts/qa-codex.mjs`，v1.0.1 修复）

- 复现：旧实现在 `case 'codex-chapter'` 里整层 `renderModal()`，重建 `modal-root`，`modal-backdrop` 的 `veil-in` 与 `modal-panel` 的 `paper-in` 重播；实测点击后 120ms 仍有 2 个 running 动画，panel/backdrop/nav 全部变新节点，导航滚动归零。
- 修复：新增 `showCodexChapter()` 局部更新左侧 active、`aria-current` 与 `#codex-article` 正文（`modals.renderCodexArticle`），不重建弹层；切章瞬间置顶；页脚翻章后把焦点交给正文；同一弹层 refresh 不重播入场动画（`is-modal-refresh`）。
- 回归：真实鼠标点 `02 禾裔与灶` 后，panel / backdrop / nav / shell 四节点均与点击前同一对象；running 入场动画 = 0；标题与 active 一致；`aria-current=page`；正文 scrollTop=0。把视口缩到 460 高让导航出现滚动（524/493），滚到底（31）后点 08，导航仍 31；页脚下一章→01、上一章→08；连续切 8 章无漏更新；0 console error。**32/32 通过**。

### 2.12 图志→手记入口（`scripts/qa-journal.mjs`，v1.0.3 修复 / v1.0.4 按钮排布）

- 复现：标题页打开图志，点左下「翻看这一年的手记」→ `[金稔纪] 操作出错：TypeError: Cannot read properties of null (reading 'history') at renderJournalModal`；`openModal` 已设成 `journal` 但渲染抛错，旧图志留在屏幕上，看起来像“又开了一个图志”。游戏内有 `app.state` 时该链接原本可正常打开手记。
- 修复：`renderCodexModal(chapterId, { hasJournal: !!app.state })`：标题页隐藏可点按钮，换成说明「开犁之后，手记会写在这里」；`openJournal()` 无 state 时 toast 提示；`renderJournalModal(null)` 返回可读空页兜底（不再抛错）。游戏内保留链接与原有 modal stack（关闭手记回到原图志章节）。
- 回归（真实鼠标）：标题页图志无 `open-journal` 按钮、有 `.codex-nav-foot-note`；关闭 → 开年 → 序章 → 事件 → 游戏内图志切 03 长明庄 → 点左下链接 → `.journal-modal` 且 `.codex-shell` 消失（不是又一个图志）、标题「这一年的手记」、2 条条目 → 合上手记 → 回到图志 03 长明庄 → 关闭回主屏；全程 0 console error。
- **v1.0.4 按钮重叠修复**：旧布局下载按钮在 `.journal-head` 右上，和绝对定位的 `.modal-close` 重叠；现移到弹层底部 `.journal-actions`（左「抄下这一年」/ 右「合上手记」，手机两键等宽）。回归在 1440×900 与 390×844 两档取矩形：桌面 close (954,286,34,34) vs btn (437,600,119,36)，手机 close (323,253,32,32) vs btn (24,571,184,36)，均不相交；390 无横向溢出；按钮在视口内。`qa-extras` 重跑 27/27，下载文件仍为 817 字节。**24/24 通过**。

### 2.13 其他

- `check-content` 40 项：数据、事件、结局、图志、人物志、灯下、文档、HTML 容器、无外链、CSS 平衡、遮罩样式、数值口径、README/CHANGELOG 等；全通过。
- 页面静态检查：`index.html` 无外链脚本/字体/样式；`src/content/*` 无 `http(s)://`；唯一第三方为 vendored Three.js r187（MIT，`vendor/THREE-LICENSE`）。
- 文件清单/大小：`screenshots/` 28 张（约 38 MB）；`tests/manual/` 截图约 57 MB（按 `.gitignore` 不随库提交；验收页与自检脚本提交）；`vendor/` 约 2.1 MB。

---

## 3. 已验证的用户流程（真实浏览器）

1. **首次进入**：标题页（3D 星球，可拖动；图志/怎么玩/声景）→ 开犁信 → 第 1 候事件 → 田垄 → 选田 → 选种 → 播种 → 灯下 → 墟市 → 落灯 → 夜账 → 第 2 候事件 → … → 守岁灯 → 万穗长明 → 六人后来/五本账 → 年景图鉴 → 回标题（可翻看上一年）→ 再种一年需确认。
2. **读档**：刷新 → 标题页出现「继续上回 · 第 2 候」→ 继续 → 落在第 2 候事件（存档中事件待决）→ 选后回到田垄，上堰田仍为金穗麦，库存/AP/工事/家火一致。
3. **图志/人物志/手记**：标题与游戏内均可打开；图志 8 章切换、长明庄舆图；人物志；手记含事件/播种/灯下/夜账；下载 Markdown。
4. **声景**：标题/主屏声景按钮切换；开启后有 UI 状态；关闭恢复；`enable` 只在用户手势里创建 AudioContext。
5. **移动端**：390×844 触摸开年、选事件、选田、打开播种、切墟市、交易、图志、舆图；无横向溢出。
6. **3D 联动**：pin 聚焦/切换页签；选田高亮与右侧田事同步；作物随状态变化；战事/天气/季节切换。

**未人工验收的部分**（诚实记录）：

- 真机（iOS/Android）与 Safari/Firefox 未测；本机为 Chrome 159 headless 设备模拟。
- 声景未用耳机/音箱人耳调音；电平与状态机已测。
- 3D 人物无骨骼动画与写实材质（程序化低模），不值得按 3A 标准验收；视觉目标为“暖金农业 diorama”。
- 轻战/经济危机路径在引擎与自动试玩中已验证；浏览器 QA 主走路踏了「万穗长明」路线，未用真实鼠标逐条走完其余 8 条结局（它们由 `playtest` 与单测覆盖）。其余 8 个结局的结尾文案均已由代码导入与内容检查验证；结局页版式用「万穗长明」实截加 390 视口验证，其余采用同一模板。
- `audio.html` 的三态主题控件是该试验台自身的方便功能，不表示主游戏采用三态主题；主游戏是固定的电影式金 / 墨配色（按 lab 豁免与设计取舍）。

---

## 4. 最终截图清单（`screenshots/`）

| # | 文件 | 内容 |
| ---: | --- | --- |
| 01 | `01-title.png` | 标题页（3D 金稔星球 + 标题 + 六项速览） |
| 02 | `02-intro.png` | 开犁信 / 四条规矩 |
| 03 | `03-event.png` | 第 1 候事件「开犁前的一碗粥」 |
| 04 | `04-event-result.png` | 选择后的余波 + 数值摘要 |
| 05 | `05-night-ledger.png` | 第 1 候夜账 + 长明小报 |
| 06 | `06-spring-farm.png` | 第 1 候主屏（春、初始田） |
| 07 | `07-field-selected.png` | 上堰田选中展开 + 3D 高亮 |
| 08 | `08-crop-picker.png` | 给上堰田选一季种（五谷卡） |
| 09 | `09-golden-harvest.png` | 第 7 候初金：四块田待开镰，金浪与晴光（丰收季） |
| 10 | `10-heart-modal.png` | 灯下 · 陪阿嬷理穗场景 |
| 11 | `11-market.png` | 金桥墟：粮价、金潮风险、青穗契、贷款、农资、义仓 |
| 12 | `12-trade.png` | 金穗麦交易弹层 |
| 13 | `13-forward.png` | 青穗契确认弹层 |
| 14 | `14-society.png` | 乡情：六人羁绊 / 五席 / 边务 |
| 15 | `15-dossier.png` | 人物志 · 麦娘 |
| 16 | `16-codex-star.png` | 图志 01 星与壤 |
| 17 | `17-codex-map.png` | 图志 03 长明庄舆图 |
| 18 | `18-help.png` | 农事手册 |
| 19 | `19-ending-top.png` | 结局 · 万穗长明（上） |
| 20 | `20-ending-epilogues.png` | 结局 · 灶边后来与这一年的五本账 |
| 21 | `21-ending-bottom.png` | 结局 · 岁终头版、年景图鉴入口、再种一年 |
| 22 | `22-ending-gallery.png` | 九景图鉴（已识 1/9） |
| 23 | `23-mobile-title.png` | 移动端 390×844 标题页 |
| 24 | `24-mobile-event.png` | 移动端事件弹层 |
| 25 | `25-mobile-game.png` | 移动端主屏（3D diorama + 底部行止纸卡） |
| 26 | `26-mobile-market.png` | 移动端墟市 |
| 27 | `27-mobile-codex.png` | 移动端图志（长明庄 / 舆图） |
| 28 | `28-mobile-ending.png` | 移动端结局页（390×844 响应式） |

> 均经 `read_image` 目检：无黑屏、无横向溢出、无文字压坏；`19–28` 为真实流程生成（`qa-playthrough` / `qa-tour` / `qa-mobile`）。早期工作截图与测试用图已清理或位于被 `.gitignore` 忽略的 `tests/manual/`。

---

## 5. 复核步骤（他人接手）

```bash
cd lab/worlds/jinren
./run.sh &                         # http://127.0.0.1:8799
npm test                           # 37 pass
npm run playtest                   # 9/9
npm run check                      # 40 pass
QA_SCREENSHOTS=1 node scripts/qa-playthrough.mjs   # 77/77；重生成 01–06/09/19–22/28
node scripts/qa-mobile.mjs         # 39/39；重生成 23–27
node scripts/qa-extras.mjs         # 27/27
node scripts/qa-market.mjs         # 22/22；真实鼠标墟市交易
node scripts/qa-codex.mjs          # 32/32；图志切章无闪屏回归
node scripts/qa-journal.mjs        # 24/24；图志→手记入口 + 按钮不重叠回归
node scripts/qa-tour.mjs           # 14/14；重生成 07–08/10–18
node tests/manual/planet-check.mjs # 64/64（自起停 8802/9343）
node tests/manual/scene-check.mjs  # 自起停 8801/9342；写入 tests/manual/scene-report.json
# 声景：浏览器打开 http://127.0.0.1:8799/tests/manual/audio.html
```

若端口被占用或已有服务：只启动一个 `./run.sh`（8799）；各 QA 脚本使用不同 Chrome 调试端口（9340 / 9360 / 9370 / 9375）与独立 `/tmp/jinren-qa-*-profile`，可重复运行；不要同时跑两个 `qa-playthrough`（共用 9340 端口）。`planet-check` 需 8802/9343，`scene-check` 需 8801/9342；如与其它服务冲突，按脚本顶部常量调整。

---

## 6. 结论

《金稔纪 · 万穗长明》在 **桌面与移动、真实鼠标与触摸、3D 与纯 UI、主流程/存档/声景/下载/图鉴** 上均通过验收；九种年景全部可达，失败路径与成功路径都可解释、可重放。已知限制（低多边形程序化 3D、确定性年景、仅 Chrome 验收、声景未人耳验收、单机本地）均属有意取舍或已明确记录，不阻塞交付。
