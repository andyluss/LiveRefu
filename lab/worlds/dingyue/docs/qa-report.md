# 《锭月 · 长班》验收报告

> 版本：1.0.2 · 2026-12-20  
> 环境：macOS（Apple Silicon）· Node v24.22.1 · Google Chrome 159 headless（SwiftShader / Metal ANGLE）· 1440×900 与 390×844  
> 结论：**单测 43/43、自动试玩 8/8、内容检查 73/73、真实浏览器 QA 107/107、截图 14 张、0 未捕获异常 / 0 console.error**。  
> 本报告只记录本次交付的实测；`.tmp/` 中临时脚本与日志不入库。

---

## 1. 总览

| 验证层 | 命令 | 结果 | 证据 |
| --- | --- | --- | --- |
| 纯逻辑 / 内容 / 模板单测 | `npm test` | **43 / 43** 通过（工厂 13、经济 16、内容 6、模板 8） | `tests/*.test.mjs` |
| 自动试玩 / 平衡枚举 | `npm run playtest` | **8 / 8 结局可达**；59049 条足额抉择分布；参考单线 60s = 6 芯 + 13 冷媒 | 本报告 §4 |
| 内容 / 文档 / 接线 | `npm run check` | **73 / 73** 通过 | `scripts/check-content.mjs` |
| 真实 Chrome 全流程 | `npm run qa` | **107 / 107**，0 error / 0 异常（含音频电平 3 项） | 本报告 §2 |
| 截图复现 | `npm run capture` | **14 张**，0 error | `screenshots/` |
| 场景模块自检（随实现留档） | `.tmp/qa-factory.log` 等 | 工厂场景 14/14 项；标题场景 1440/390、低运动、DPR2、resize、dispose 全过 | 仅留档，不计入项目 QA 计数 |

> 说明：`npm run qa` 自起本地静态服务器（8812），启动独立无头 Chrome，不需要先开 `./run.sh`，也不需要任何第三方包。`QA_SHOTS=1 npm run qa` 会把过程图写到 `.tmp/qa-*.png`（本报告不把这些过程图当作交付截图）。

---

## 2. `npm run qa`：107 项真实浏览器断言

最终一次结果：**107 通过 / 0 失败**（日志在 `.tmp/qa-audio-fix.log`）。按段统计：

| 段 | 断言数 | 关键覆盖 |
| --- | ---: | --- |
| 1. 标题页（3D / 文案 / 拖动） | 28 | 3D 场景启动、running、钴穹半径 >100、车间台地入镜、鼠标拖拽改变 yaw、无横向溢出、厂志打开 / 9 栏 / 切换 / 三签约 / 中文搜索保持焦点 / Esc；**厂志原地换页**：换栏 / 换词条 / 搜索复用同一 modal / 正文 / 输入框节点，无 running 入场动画，换栏正文回顶，换词条保留左栏滚动且焦点落到当前词条；须知打开 / 含规则与八结局 / 关闭 |
| 2. 新长班 · 班前简报 · 抉择 | 10 | 进入第 1 班、工单状态、未选禁用、真实点击选项、选中高亮、效果 chip、进厂后班钟仍为 0 |
| 3. 真实建造：设备 · 拖带 · 错误拦截 | 14 | **真实点击工具触发可测音效**；真实点选采冰井 → 点 (0,1) 放置；现金 320→302；顶栏同步；已占格放裂解塔被拦截且不扣款；toast；Esc 取消工具；真实鼠标从 (0,1) 拖到 (12,4) 铺出 14 格带（方向、现金 302→288）；点机器打开档案 / 拆除按钮 |
| 4. 开工 · 暂停 · 2× · 真实生产 · 交班 | 17 | **进厂环境声有可测电平**；**按开工触发三音钟且电平可测**；点「开工 · 起钟」；elapsed 递增；暂停 0.65s 内不变；继续恢复；2×；真实采冰井沿 14 格带、约 10s 产出 ≥2 冰晶入闸（2×，实际测试窗口内到达）；班务台计数同步；补齐订单后交班按钮高亮；确认弹层；足额回执（净额 +33、现金 321、交付率 100%）；现金账 / 时局 / 手记；进入第 2 班 |
| 5. 存档 · 刷新续玩 | 4 | 简报写入 `localStorage`；真实 `Page.reload` 后回标题；主按钮「续签第 2 班」；3D 重启；续签回到第 2 班，现金 321 / 历史 1 条 / 足额 1 班保留 |
| 6. 十班长班 · 真结局「长班不熄」 | 21 | 用同一套真实 `finishShift` / `proceedFromReport` 走完第 2–10 班（每班真实选卡、进厂、回执、下一班）；终幕为 `longshift`；标题 / 5 条后日谈 / 10/10 足额 / 结局簿 1/8 / meta 写入 / 进行中存档清理；终幕开厂志自动定位结局栏且解锁可读；再签一季重置（现金 320、无三签约）；结局簿保留；回标题显示 1/8 与「续签第 1 班」 |
| 7. 移动端 390×844 | 11 | 清空后回新标题：无横向溢出、mobile 构图、主按钮在视口内、新档文案与不显示重开；简报无横向溢出；车间无横向溢出；底部建造栏可见；13×9 主跨与矿点可见可点；手机点选工具后点矿点成功放采冰井；工单抽屉打开 / 含工单 / 收起 |
| 8. 总校验 | 2 | 整个流程 0 未捕获异常 / 0 console.error；无意外浏览器级错误日志 |

**音频电平专项（3 项，已计入 107）**：QA 用真实 UI 事件触发、以 `AnalyserNode` 读 WebAudio 输出；`--mute-audio` 只静音设备输出，不阻断分析器。断言阈值：真实点击工具 `peak ≥ 0.08 && rms ≥ 0.002`；进厂环境声 `state=running && ambient && master ≥ 0.8 && rms ≥ 0.012 && peak ≥ 0.04`；开工三音钟 `peak ≥ 0.15 && rms ≥ 0.02`。同机独立探针（`.tmp/audio-check-muted3.log`，默认自动播放策略 + 真实鼠标手势）实测：环境声 RMS **0.032** / 峰值 **0.098**；选择音 + 点击音峰值 **0.333**；开工三音钟峰值 **0.406** / RMS 0.060；落机峰值 **0.405**。对照旧版 `.tmp/audio-measure`（master 0.34）：环境声 RMS **0.00075** / 峰值 **0.00168**（约 −62 / −55 dBFS），几乎全在 47 Hz，笔记本扬声器基本听不到——这就是用户“似乎没听到”的主因；另把 click / select 从约 0.014–0.015 峰值提到约 0.28–0.33。

**补充冒烟（不计入 107）**：第 1 班开工 1.6 秒后真实 `Page.reload`：标题显示「续签第 1 班 · 试车班」；续签后 `elapsed` 保留 1.60 秒、`shiftStarted=true`、暂停条显示「已暂停」；点「继续开工」后 elapsed 到 2.70 秒。说明工厂中刷新不会偷走时间，也不会丢进度。另将 `elapsed` 置 179.3s 后 1.6s，班钟归零自动交班并进入回执（`screen=report`、`elapsed=180`、0 error）。脚本：`.tmp/resume-check.mjs` / `.tmp/auto-finish.png`（临时留档）。

**未在浏览器层逐一走完的结局**：`broke` / `revoked` / `wartime` / `coop` / `machineguild` / `model` / `dusk` 的判定由 `tests/economy.test.mjs` 的优先级与门槛断言、以及 `scripts/playtest.mjs` 的真实经济函数路线覆盖；浏览器层只完整走通一次 `longshift`（其余 UI 模板通过 `tests/views.test.mjs` 用同一份 `endingView` 全量渲染八结局）。这是本次验收的范围边界，不冒称“八结局都在浏览器里各走了一遍”。

---

## 3. 缺陷 / 问题记录（本轮修复）

| # | 现象 | 根因 | 处理 | 验证 |
| ---: | --- | --- | --- | --- |
| 11 | 用户反馈“音效似乎没听到” | master 只有 0.34，SFX gain 0.018–0.15，环境声再加 0.052 小包络；旧版实测环境声 RMS≈0.00075 / 峰值≈0.00168（≈−62 / −55 dBFS）且几乎只有 47 Hz，笔记本扬声器无法还原；click/select 峰值仅约 0.014–0.015 | 调音：master 0.9；新增 SFX 2.4× / ambient 1.8× 子总线；环境包络 0.052→0.25，加约 520 Hz 通风噪声与 141.5 Hz 中频；末端 DynamicsCompressor（−10 dB / 6:1）防削波；click/select/error/belt/place 等增益上调；新增 `audio.measure()` 与 `getAudio()` 供 QA 读取真实输出 | `.tmp/audio-check-muted3.log`：环境 RMS 0.032 / peak 0.098；select+click peak 0.333；开工 peak 0.406；落机 peak 0.405；`qa-audio-fix.log` 107/107，含 3 项音频电平断言 |
| 10 | 点击厂志页签 / 词条 / 搜索时整层闪烁 | `handleModalAction` / `onInput` 每次调用 `renderModal()` 重建 `.modal-veil` 与 `.codex-modal`；CSS `modalIn .24s` 入场动画每次重播，同时丢失左栏滚动与输入焦点 | 拆出 `views.codexPatch()` 模型，`main.js` 的 `refreshCodexModal()` 原地更新页签态、左栏、正文与计数；点击当前页签 / 词条改为 no-op；新增 `codexPatch` 单测与 10 项 QA 断言 | `qa-codex-fix2.log` 段 1：104/104；节点复用、`getAnimations()` 无 running、滚动 / 焦点 / 搜索输入框断言全过；`tests/views.test.mjs` 8/8 |
| 1 | 集成首跑：进入车间时 `b.add is not a function`，3D 场景未初始化 | 场景模块初版初始化路径问题（当时仍在迭代中） | 修正后重新自检；`createFactoryScene` 当前 14/14 模块 QA 与全部浏览器 QA 通过 | `qa` 段 2–4、`qa-factory.log` |
| 2 | 控制台 warning：`THREE.WebGLShadowMap: PCFSoftShadowMap has been removed` | Three r187 移除该类型 | 改为 `THREE.PCFShadowMap` | 最终 QA 段 8：0 意外错误；模块 QA logs `[]` |
| 3 | 1440×900 首屏看不到班前简报主 CTA | 右栏内容总高约 960px | 两轮压缩：面板间距、工单、选项、班前准备与 CTA；最终文档高 900，CTA 底 y≈840，全部入屏 | 手工量测 + `screenshots/02-brief.png` + QA 点击 `begin-shift` 成功 |
| 4 | 手机顶栏在 ≤420px 没有现金、没有暂停；工单按钮占宽 | 初版移动端隐藏策略过紧 | 保留现金 / 暂停；工单按钮改图标（aria-label）；车间顶栏最终 390px 无溢出、现金可见、暂停可点 | `qa` 段 7；`screenshots/10-mobile-factory.png`、`11-mobile-ops.png` |
| 5 | QA 曾报“班务台工单计数未同步” | 测试在状态到达 2 件后立即读 `innerText`，DOM 每 150ms 才刷新；且 flex 子项 `innerText` 带换行 | 测试改为先等 350ms，再把空白归一后比对；真实截图显示 `2 / 10` | `qa` 段 4；`qa-05-factory-running.png` |
| 6 | QA 曾报“结局簿 1/8 未显示” | 测试选择器写错（`.ending-gallery-wrap` vs 实际 `.el-gallery-wrap`） | 修正选择器 | `qa` 段 6 通过 |
| 7 | 长时截图时 `document.hidden === true`，rAF 不推进，运行态截图为 0 进度 | Chrome 后台标签/更新页导致页面隐藏；我们的 `frame()` 按设计在 hidden 时不走钟 | 真实 QA 的走钟另在可见状态下完整通过；截图脚本改用 `__DINGYUE__.debugAdvance(26)` 直接推进同一 `tickFactory` 26 秒后再拍运行态；不修改玩法 | `04-factory-running.png`：02:54、总装台 41%、订单 1/2 芯 + 3/3 冷媒；`qa` 段 4 真实 elapsed / 入闸 |
| 8 | 重复的“班务台”标题出现在右栏与指引卡 | 模板命名重复 | 指引卡标题改为「操作指引 / HOW TO」 | 截图 03/04 |
| 9 | `npm test` 三条内容测试初版误设阈值（十班正文要求 9000 字；要求 7 位人物都出现在每个结局的 5 条后日谈里） | 测试预期写错 | 十班正文按真实叙事字段 >4000、总量 >6000；每个结局 5 位不重复，余栗/阿矩/小锡固定出现，七位人物跨八结局均有出场 | `npm test` 43/43 |

> 备注：以上不包含 `.tmp/` 中场景作者自测阶段已修复、未进入最终文件的问题；最终交付以本表的复验与最终 QA 为准。

---

## 4. 自动试玩 / 平衡验证（`npm run playtest`）

输出摘要（2026-12-20）：

```text
[1] 全部 59049 条班前抉择（每班足额交单）的结局分布：
    长班不熄     9396 局  15.9%
    战时特供      972 局   1.6%
    三签工坊    43440 局  73.6%
    蓝星模范     5241 局   8.9%
    未出现（需要短交/经济危机）：熄炉、拆机清场、无眠班、带霜的余温

[2] 八种交班结局 · 真实经济函数可达性：全部 ✓
    长班不熄 / 战时特供 / 三签工坊 / 蓝星模范 / 带霜的余温 / 无眠班 / 拆机清场 / 熄炉
[3] 参考单线 60 秒：点火芯 6 枚 · 冷媒罐 13 罐 · 累计入闸 19 件
```

- 全部路线、选择序列、交单比例与终局读数在 `scripts/playtest.mjs` 与 `docs/balance-notes.md` §6。
- 枚举部分刻意**不扣建造成本、增容与真实时序**，只观察“决策面”；八结局可达性由真实 `startCampaign → finishShift → proceedFromReport` 逐条断言。
- 参考单线：13 台设备 / 26 格带 / 41 kW（2 次增容到 42 kW）；坐标见 `tests/factory.test.mjs` 的 `LINE` 与 `docs/balance-notes.md` §4.2。
- **限制**：没有机器人把十班全部用真实工厂物理打通（见 §6）。

---

## 5. 截图与复现

`screenshots/` 的 14 张图由 `npm run capture` 生成；该脚本使用真实 Chrome、真实点击 / 拖拽 / `tileToClient` 与真实 `finishShift`。为把一季快速带到终幕与运行态，它在两处用了 QA 钩子：

1. `debugBuildReferenceLine({free:true, powerExtra:2})`：在第 3 班车间直接搭出参考单线（真实调用 `placeMachine/placeBelt`；不扣 444 焦，仅用于让截图呈现完整产线）。
2. `debugAdvance(26)`：截图脚本在长时无头运行后页面被 Chrome 置为 hidden，rAF 停走；改用同一 `tickFactory` 推进 26 秒来拍“运行中”。玩法和结算规则没有跳过。
3. 第 4–10 班的截图流程用 `debugFillOrder(1)` + `debugForceFinish()` 加速；真实 `finishShift`、终幕判定、结局页与存档清理照常执行；QA 的 `qa` 脚本也用 `debugFillOrder(1)` 加速第 2–10 班（第 1 班真实生产并交班）。

| 文件 | 尺寸 | 内容 |
| --- | --- | --- |
| `01-title.png` | 1440×900 | 标题页：钴穹 + 赤道环厂带 + 三号车间台地 |
| `02-brief.png` | 1440×900 | 第 1 班班前简报（已选 C 项，CTA 可见） |
| `03-factory.png` | 1440×900 | 第 3 班：参考单线 13 机 26 带，待开工 |
| `04-factory-running.png` | 1440×900 | 开工 26 秒：02:54、总装台 41%、1/2 芯、3/3 冷媒 +2 余货 |
| `05-report.png` | 1440×900 | 第 3 班足额回执（2 芯 + 3 冷媒、现金账、时局） |
| `06-codex.png` | 1440×900 | 厂志「星系 / 钴穹」 |
| `07-ending.png` | 1440×900 | 长班不熄终幕（真结局） |
| `08-mobile-title.png` | 390×844 | 手机新档标题 |
| `09-mobile-brief.png` | 390×844 | 手机简报顶部（报头 / 导语） |
| `09b-mobile-brief-choices.png` | 390×844 | 手机工单与三选一 |
| `10-mobile-factory.png` | 390×844 | 手机车间 · 待开工 |
| `11-mobile-ops.png` | 390×844 | 手机工单 / 当前工具抽屉 |
| `12-how-to.png` | 1440×900 | 班前须知（节拍 / 配方 / 结局） |
| `13-ending-epilogues.png` | 1440×900 | 终幕后半：五条人物后日谈与操作 |

截图复现：`npm run capture`（约 30–60 秒，包含完整十班 UI 流程）。实测 `console errors: 0`。

**模块级验证留档（不计入 107）**：
- 标题场景：1440×900 / 390×844、DPR2（2880×1800）、低运动、1024 实时 resize、dispose → 重建；无 console error；76 draw calls / ≈43k tris。
- 车间场景：117/117 格 `tileToClient ↔ tileAtClient` 互逆；39/39 机器顶 + 585/585 偏心点 + 货闸 5 点；相机极限 yaw/pitch/zoom 钳制与复位；`bind` no-op / 增删 / 拆除保持；overlay；start/stop/resize/dispose；reduced-motion；14/14 checks 通过、logs `[]`。

---

## 6. QA 钩子（`window.__DINGYUE__`）与边界

**只读 / 定位：** `screen`、`getState()`、`getUi()`、`getMeta()`、`getTitleScene()`、`getFactoryScene()`、`tileToClient(x,y)`、`tileAtClient(x,y)`、`getCameraInfo()`、`orderStats()`、`getAudio()`（`measure(ms)` 读取真实输出 RMS/峰值）。  
**仅用于验收 / 截图：**

| 钩子 | 用途 | 是否绕过规则 |
| --- | --- | --- |
| `debugFillOrder(ratio=1)` | 把当前工单交到指定完成比例，供后续回执 / 结局流程测试 | 绕过真实产出与带子；`finishShift` 仍按真实比例结算 |
| `debugBuildReferenceLine({free,powerExtra})` | 调真实 `placeMachine/placeBelt` 搭参考单线 | `free:true` 绕建造付款；`powerExtra:2` 直接设增容 |
| `debugForceFinish()` | 直接触发交班（不走确认弹窗） | 用于截图 / 加速流程；真实 QA 的第 1 班仍走按钮 + 确认弹窗 |
| `debugAdvance(seconds)` | 用同一 `tickFactory` 推进最多 60 秒车间物理 | 仅用于截图运行态；真实 QA 的走钟由 rAF 驱动 |

这些钩子只存在于本地单机实验项目；零依赖、无服务端，不构成安全承诺。**不宣称“使用 debug 的断言”等于“真实完整产线打通十班”**：

- 真实生产在浏览器覆盖第 1 班“采冰井 → 14 格带 → 出货闸 → 2 件入闸 → 足额回执”的完整链路（其中有 2 件由真实物理产出，其余用 `debugFillOrder(1)` 补齐）；另有一条**三设备起手线**（采冰井 + 选砂井 + 电弧炉 + 19 格带）在纯模拟中 37.7s 交齐冰晶 10 + 钢锭 7、净 +54 焦，由 `tests/economy.test.mjs` 断言，覆盖了钢锭支线与合流带；
- 完整九设备 / 双产物参考线的 60 秒产能在 Node 纯模拟（`factory.test.mjs`、`playtest.mjs`）中验证；
- 十班的**结局、经济、UI、存档**用真实经济函数 + 真实页面走通一次长班不熄；
- 其余七个结局的判定与模板由单测 / 真实经济路线覆盖，未在浏览器逐个走完。

---

## 7. 未覆盖 / 已知边界

1. **浏览器覆盖**：只在本机 Chrome 159 headless（macOS）验证；没有 Safari / Firefox / Windows / 真机移动端；移动端用桌面 Chrome 的 390×844 设备模拟，触摸事件是通过鼠标指针事件模拟验证的（pointer events 共用同一路径；未另跑真实触摸屏）。
2. **移动端车间未自动测拖带**：手机端验证了点选落格、工单抽屉与布局；拖带与桌面共用 `pointerdown/move/up` 逻辑，桌面已真实验证，但移动端拖带没有单独断言。
3. **性能**：无头 SwiftShader 下功能正常，不构成 FPS 基准；标题 60fps 为模块作者实测（Metal ANGLE），本报告未独立复测；车间场景的 drawCalls（~306）与贴图数（19）来自场景模块自检。
4. **十班真实物理全自动**：没有实现；见 §6。
5. **无头截图的环境偏差**：Chrome 后台标签会把 `document.hidden` 置真，导致 `frame()` 不走钟；这是有意的“切后台不偷跑时间”行为，但在长时自动化中会影响运行态截屏，因此截图脚本用了 `debugAdvance`。真实 QA 在页面可见时验证过 elapsed 与真实入闸。
6. **音频**：只有“声景 开/关”，没有音量滑杆；电平用 `AnalyserNode` 测量，不等于人耳 / 不同扬声器的最终响度；47 Hz 低频在部分笔记本喇叭上仍会丢失，此时靠 520 Hz 气流噪声与 141 Hz 中频保留可听度；未做响度标准化 / 声学实验室试听。
7. **未做**：多人、云存档、排行榜、成就系统、手柄、键盘完全操作建造、触屏双指缩放、任意网格尺寸地图、存档版本迁移（仅 v1 校验，损坏存档忽略）。

---

## 8. 复现命令

```bash
cd lab/worlds/dingyue
npm test                    # 43/43
npm run playtest            # 8/8 结局 + 59049 枚举 + 参考线产能
npm run check               # 内容 / 文档 / 接线
npm run qa                  # 107/107 真实 Chrome；自己起 8812
npm run capture             # 重拍 14 张 screenshots
```

> 如果本机 Chrome 不在 `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`，通过 `CHROME=/path/to/chrome npm run qa` 指定；端口冲突时用 `QA_PORT=8899 npm run qa`、`CAPTURE_PORT=8898 npm run capture`。  
> `npm run qa` / `npm run capture` 会启动自己的无头 Chrome 与静态服务器，跑完自动关闭。
