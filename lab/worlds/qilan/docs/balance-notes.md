# 平衡笔记 · 最终数值与馆运路线

> 适用版本：v1.10.0（2026-12-24；v1.0.0 的阈值与数值未改，新增见 §9–§15；v1.7–v1.10 只收尾交互 / 视野 / 岛面 / 地面呈现，无数值变化）  
> 唯一事实来源：`src/content/world.js`（常量）、`src/sim/selectors.js`（速率与账本）、`src/sim/engine.js`（结算）、`src/sim/ending.js`（馆运）、`src/sim/offline.js`（潮息）。  
> `docs/build-contract.md` 是首版施工契约，其中旧数值已被本文与代码覆盖。改动平衡后必须同步更新 `tests/sim.test.mjs`、`tests/playtest.test.mjs` 与本文。

---

## 1. 一季的骨架

| 项 | 值 |
| --- | --- |
| 一季 | 12 潮（`SEASON_PHASES=12`），每潮 90 秒（`PHASE_SECONDS=90`） |
| 一潮四段 | 晨 `morning`（涨潮，活页 ×1.2）→ 午 `noon`（退潮，烛思 ×1.25）→ 暮 `dusk`（涨潮）→ 夜 `night`（退潮）；每段 22.5 秒，每潮固定从晨潮开始到夜潮结束 |
| 昼夜 | `phase` 每 90 秒 +1；`phaseT` 0→1 表示当潮进度 |
| 一季现实时长 | 12 × 90 秒 = 18 分钟；加上操作/暂停，一次完整体验约 20–35 分钟 |
| 长潮 | 第 13 潮起 `phase=13`，**仍会按潮结算账本与产出**，可继续留馆、补课、出师；望潮夜随时可主持 |
| 结局落定 | `holdFinale` 要求 `phase > 12` 且无 `activeEvent`/`pendingEvents`；落定后 `ended=true`；`continueAfterEnding` 可回到长潮（`phase` 保持 13） |
| 潮钟暂停 | 打开潮窗侧栏、任何弹层、`paused`（小柜「暂歇潮钟」）时暂停；留馆时照常走；事件出现自动停表；`activeEvent` 时 `advance` 不再消耗时间 |
| 自动存档 | 每个 action、每约 3.2 秒 tick、`pagehide/beforeunload/visibilitychange`；`lastSeen` 每次一起写入 |

---

## 2. 初始状态

```
phase=1, phaseT=0
pages=36  insight=18  readers=44  cash=180  trust=56  boundary=68  morale=58  grant=22
accessPolicy='gift'  budgetMode='steady'  robotPolicy='three-seal'
robots={yan:1, ye:1, ting:1}
slots=[{nature, close}, {poetry, flow}, null]   // 第三潮眼空着
apprentices: 三位皆 stage 0 / task null / graduated false
distress=0 loan=null crowdFunds=0 commissions=0 flags={}
energyHike=false  ended=false  endingId=null
```

初始账（第 1 潮）：收入 = 定补 22 + 随喜 `round(44×0.38)=17` = **39**；支出 = 灯油纸墨 16 + 津贴 30 + 修缮 `max(1, round(10−3×1))=7` = **53**；**净 −14**。  
→ 什么都不做，现金会一路走低并在中后段见底；这是「财务危机」压力的来源。可以靠共筹、代工、工造录卷流、入藏流通版、瞬答检索窗或控制用度来补。

---

## 3. 潮眼与产出

### 3.1 每槽活页（`slotPreview`）

```
pages = 5.5 × mode.pagesMul × (1 + 0.12 × 同卷种已入藏卷数) × (0.8 + 0.004 × 馆心) × 潮汐倍率 × 砚龟倍率
砚龟倍率 = 1 + 0.07 × 砚龟等级 × (共驾 ? 1.25 : 1)；封存或砚龟不在值时 = 1
潮汐倍率 = 晨/暮 1.2；午/夜 1.0（页按退潮折减 1/1.2；总速率 = 当前潮汐下的每潮等量）
```

- 读法：`close 细读` 活页 ×0.8、+1.4 烛思；`flow 流读` 活页 ×1.1、+0.9 阅众；`shared 共读` 活页 ×0.95、+1.0 公信、+0.6 馆心。
- 初始第 1 潮（晨）：槽 0 = **5.83 页** + 1.9 思 + 0.4 界；槽 1 = **8.02 页** + 1.4 阅 + 0.6 心。
- 每次入藏同卷种 +12%（乘法累加 `1+0.12n`）；18 卷全入藏时该卷种 ×3.16。
- 上表预览与 `computeEffects().slots[i]` 完全一致，`tests/sim.test.mjs` 有精度断言。

### 3.2 卷种副产（每槽每潮，同样受同卷种藏卷倍率影响）

| 卷种 | 副产 / 槽 / 潮 |
| --- | --- |
| 自然志 nature | 烛思 +0.5 · 边界 +0.4 |
| 诗与歌 poetry | 馆心 +0.6 · 阅众 +0.5 |
| 工造录 craft | 卷贝 +5（进入现金结算的 `craft` 收入，取整后） |
| 星图数理 stars | 烛思 +1.1 |
| 人间世 commons | 公信 +0.8 · 阅众 +0.3 |
| 语与思 words | 边界 +0.8 · 烛思 +0.3 |

### 3.3 机器、共阅、用度、政策的持续项

- 听贝 Q-03：每潮阅众 += `0.4 × 等级 × (共驾 ? 1.25 : 1)`；封存时不生效。
- 页蛾 M-02：修缮费 `max(1, round(10 − 3×等级×(共驾?1.25:1)))`；封存时固定 10。
- 砚龟 T-01：见上；封存时倍率 1。
- 机器人政策：`three-seal` 边界 +0.5/潮；`copilot` 机器效果 ×1.25、边界 −1.8/潮；`sealed` 机器全不生效、边界 +0.9/潮、馆心 −0.4/潮。
- 共阅方案：`free` 收入 0，阅众 +1.1、公信 +0.35、馆心 +0.1/潮；`gift` 收入 `round(readers×0.38)`，阅众 +0.15、公信 +0.05/潮；`card` 收入 `round(readers×0.76)`，阅众 −0.5、公信 −0.45、馆心 −0.1/潮。
- 用度：`lean` 现金 −9/潮、馆心 −0.8、公信 −0.15；`steady` 0；`ample` 现金 +12/潮、馆心 +0.7、公信 +0.15。
- 旗标漂移：`dealFull` 边界 −0.8、公信 −0.2、阅众 +0.4；`robotLoose` 边界 −0.4；`robotCharter` 边界 +0.2。
- 阅众「口碑」：`(trust−50)×0.015 + 已入藏卷数×0.07`；若边界 <45 再 −0.35。
- 均值回落（每潮，含所有潮）：公信 `+(53−trust)×0.045`；边界 `+(60−boundary)×0.04`；馆心 `+(54−morale)×0.05`。**事件推高的水位会被慢慢磨回**，想守真结局要持续投资，而非一次冲高。
- 公信、边界、馆心始终夹在 0–100；阅众最低 0；活页/烛思不会为负（随机事件扣到 0 即止）。

### 3.4 现金结算（每潮结束时一次性）

```
收入 = grant + accessIncome + round(Σ craft 槽产) + dealIncome
      dealIncome = (dealSearch ? 2 : 0) + (dealFull ? 5 : 0)
支出 = 16 + 30 + repair + budgetDelta + (energyHike ? 8 : 0)
净   = 收入 − 支出
cash = round2(cash + 净)
```

- `energyHike` 在第 7 潮开始时自动置真（灯油调价）；第 7 潮起支 +8。
- 若结算后 `cash < 0`：`distress += 1`。
- 借款：`takeLoan` 得 120，`duePhase=当前+4`，`dueAmount=140`；到期在 `finishPhase` 自动扣，若扣后不足则 `loanDefaulted`、`distress += 1`；提前 `repayLoan` 也需 140。一季只能借一次。
- 催缴：`cash < 0` 时条件事件 `debt-warning` 会在 `checkEvents` 时入队（不占固定相位）。
- 破产/危机：`distress >= 3` 或 `cash < −100` 或 `morale ≤ 20` 或 `loanDefaulted` → 灯熄结局（优先级最高）。

---

## 4. 行动

| 行动 | 限制 | 效果 |
| --- | --- | --- |
| 共筹 `crowdfund` | 每季 2 次；间隔 ≥2 潮；`phase − lastCrowdPhase ≥ 2` | 第一次 +55 贝、第二次 +35 贝；公信 −1、馆心 +1 |
| 代工 `takeCommission` | 每季 3 次；活页 ≥6 | 活页 −6、卷贝 +16 |
| 借款 `takeLoan` | 每季 1 次；无未还借款 | +120 贝；4 潮后自动还 140；可提前还 |
| 升级机器人 `upgradeRobot` | 1→2：42 贝 + 2 思；2→3：78 贝 + 5 思 | 提升砚龟/页蛾/听贝对应效果 |
| 入藏 `curateVolume` | 每卷一次；18 卷；需活页 | 精校 −20 页 → +8 思 +1 信；流通 −11 页 → +4 阅 +10 贝；共读 −13 页 → +3 信 +2 心；同卷种每卷 +12% 潮眼 |
| 拾游页 `collectPage` | 6 张；岛上靠近按 E / 点提示 | 每张 +4/+5/+6 页（`LOOSE_PAGES`），另有馆笺 |
| 改潮眼 `setSlot` | 任意时刻（面板开着潮钟暂停） | 立即改变本潮产出；编辑不影响已经过去的潮 |
| 设共阅/用度/机器人政策 | 任意时刻；下次结算生效 | 见 §3.3 |
| 望潮夜 `holdFinale` | `phase≥13`；无未读/待处理事件 | 落定一个馆运（`endingId`）并结束本季 |
| 继续长潮 `continueAfterEnding` | 已结束 | `ended=false`；保留 phase 13、资源、课业、馆运簿；可继续补课/等望潮夜 |

> `advance`、所有动作均返回新对象（clone），不修改入参；`tests/sim.test.mjs` 验证不可变更新。失败动作抛 `simError`，UI 由 `panelMutate` 捕获并以 toast 呈现。

---

## 5. 学徒

| 教法 | 时长 | 花费 | 基础效果（每学段） | 合拍（+额外） |
| --- | --- | --- | --- | --- |
| 亲授 `close` | 1 潮 | 烛思 2 | 馆心 +2 | 合拍额外 烛思 +1 |
| 共读 `group` | 2 潮 | 免费 | 阅众 +2、公信 +1 | 合拍额外 馆心 +2 |
| 田野 `field` | 1 潮 | 活页 8 | 阅众 +3、馆心 +1 | 合拍额外 烛思 +1 |

- 合拍：**阿棠 field（田野）**、**阿栎 group（共读）**、**小满 close（亲授）**。
- 三段课业（`LESSON_STAGES=3`）→ `stage=3` → 到育才院点「主持出师答辩」→ 该学徒答辩事件（defense-tang/li/man）三选一 → `graduated=true`、`path` 写入；出师后不能继续上课/再答辩。
- 课业只在**在线、潮钟推进**时走秒（`tickTasks`），离线「潮息」不结课。
- 出师答辩结果影响 `ENDING_FATES`（三人的去向）以及 `page-tide` 的 `graduates≥2` 条件；`half-open`/`broad-calm` 只需要 1 位也可成立。
- 答辩路径与 `path`：阿棠 poet/teacher/envoy；阿栎 curator/teacher/seed；小满 scholar/envoy/jury-stay|jury-leave（`stayed:'auto'` 按答辩时 `boundary≥60 && trust≥56` 决定）。

---

## 6. 潮息（离线 / 切后台）

实现：`src/sim/offline.js` · `catchUpOffline(state, now, options)`。**与早期契约的「离线 8 小时封顶、按 1 倍挂机」完全不同。**

- 离馆/页面隐藏时：**潮钟停驻、事件不触发、课业不完成、账本不结算**。回来时只按**当前三股卷流速率**把三股产出凝成「潮息」。
- 只结算 **活页、烛思、阅众**；不结算卷贝、公信、边界、馆心、账本、任务、事件。
- 真实时长 ≥ **45 秒**才出《归馆笺》；否则静默恢复并把 `lastSeen` 推到当前。
- 等量上限：`min(elapsedSec, 8h) / 90 秒`，再封顶 **8 潮等量**；折率 **0.6**；即 `bankedSec = min(eq, 8) × 90`，20 分钟即攒满（1200 秒 = 13.33 潮等量 → 封顶 8）。
- 增益：`pages = round(rates.pages × eq × 0.6)`；`insight = round(rates.insight × eq × 0.6)`；`readers = round1(rates.readers × eq × 0.6)`；若三项都为 0 则保底 `pages≥1`（`round(eq×1.2)`）。
- `report` 含：`elapsedSec / bankedSec / capped / cappedByTime / cappedByEquiv / equivPhases / rate / gain / before / after / phase / noteText / readyForFinale`。
- 有未读 `activeEvent`（或 `ended`）时不结算，仅更新 `lastSeen`；`lastSeen` 永不回拨。
- 留馆（页面开着、`idle`）**潮钟照常走**，不属于潮息；只有页面隐藏/离开并经过 ≥45 秒才触发。
- UI：《归馆笺》展示离馆时长、三项增益与「8 潮等量 · 0.6 折率」；关闭后继续案头流程。

---

## 7. 8 个馆运（`src/sim/ending.js`，按优先级顺序判定）

| # | id | 标题 | 条件（全部满足才命中） | 备注 |
| --- | --- | --- | --- | --- |
| 1 | `lights-out` | 灯熄了，书还在 | `distress≥3` 或 `cash<−100` 或 `morale≤20` 或 `loanDefaulted` | 最高优先级 |
| 2 | `full-answers` | 答案很满，问题很轻 | `boundary<44` 或（`dealFull` 且 `boundary<56`）或 `trust<38` | 人机边界失守 |
| 3 | `lone-lamp` | 一盏灯，万卷书 | `vols≥7`、`insight≥48`、`boundary≥60`，且（`trust<66` 或 `readers<58`） | 深藏但孤高 |
| 4 | `warm-crowd` | 人来了，卷没留住 | `trust≥64`、`morale≥62`，且（`vols<5` 或 `insight<35`） | 热闹但没长出馆藏 |
| 5 | `page-tide` | 万卷潮生（真结局） | `vols≥8`、`insight≥55`、`trust≥68`、`boundary≥64`、`morale≥56`、`readers≥60`、`cash≥40`、`distress===0`、`grads≥2` | 需要长期均衡 |
| 6 | `half-open` | 半开的窗 |（`dealSearch` 或 `dealRestructured`）且 `boundary≥56`、`vols≥5`、`trust≥52`、`insight≥35`、`cash≥−20` | 有限合作、守住边界 |
| 7 | `broad-calm` | 潮平岸阔 | `cash≥0`、`trust≥52`、`boundary≥50`、`vols≥4` | 稳的一季 |
| 8 | `shallow-roots` | 根还浅，潮还长 | 兜底 | 不是失败，是还在长 |

**优先级效应（测试已断言）**：同时满足 `lights-out` 与 `page-tide` → `lights-out`；同时满足 `full-answers` 与 `page-tide` → `full-answers`；`page-tide` 失败但账平人稳有 4 卷 → `broad-calm`；`readers=59` 不足以真结局，若 `trust<66` 则落 `lone-lamp`；`page-tide` 要求「未陷财务危机」（`distress=0`），有 1 次危机后即便达标也退到 `broad-calm`/其他。

### 7.1 八条确定性策略（`node scripts/playtest.mjs` / `tests/playtest.test.mjs`）

所有策略都由同一个 1 秒步进循环执行：每潮到点前先处理事件、出师答辩、排课、入藏、补现金；12 潮走完后 `holdFinale`。结果（v1.0.0）：

| 策略 | 目标馆运 | 卷/师 | 思/阅 | 信/界/心 | 贝/危 | 关键做法 |
| --- | --- | --- | --- | --- | --- | --- |
| page-tide | **page-tide** | 12 / 3 | 109 / 131 | 94 / 91 / 97 | 150 / 0 | 三股平衡、12 卷入藏、全员出师、适度共筹/代工、收回授权/检窗 |
| full-answers | **full-answers** | 0 / 0 | 18 / 112 | 55 / 26 / 60 | 490 / 0 | 全量签「万卷云」、共驾、宽裕、不办课、不藏卷 |
| lights-out | **lights-out** | 0 / 0 | 48 / 99 | 80 / 88 / 86 | −601 / 8 | 免费开放 + 宽裕 + 夜校全开 + 借钱不还 → 违约 |
| lone-lamp | **lone-lamp** | 9 / 0 | 169 / 61 | 64 / 81 / 48 | 495 / 0 | 季卡 + 俭省、只做深藏、不办学徒、紧缩社交 |
| half-open | **half-open** | 6 / 1 | 78 / 115 | 83 / 86 / 83 | 230 / 0 | 只开检索窗、藏 6 卷、1 位出师、谨慎扩张 |
| broad-calm | **broad-calm** | 5 / 1 | 56 / 104 | 86 / 88 / 83 | 96 / 0 | 小而稳：5 卷、1 位出师、稳定账本与公信 |
| shallow-roots | **shallow-roots** | 1 / 0 | 52 / 105 | 49 / 64 / 49 | 401 / 0 | 低公信、少藏卷、不上课、紧缩、冷处理 |
| warm-crowd | **warm-crowd** | 0 / 0 | 49 / 77 | 76 / 88 / 79 | −8 / 1 | 什么都不做、按默认选项过日子：人气高、没留下书 |

> 证据由脚本实时生成；上表是当前引擎跑出来的结果（四舍五入到整数）。`tests/playtest.test.mjs` 强制 8 条策略全部命中对应 target 且覆盖 8 个不同馆运。若后续改数值导致某条偏离，`npm run playtest` 会直接以非零退出码失败。

---

## 8. 平衡观察与调参记录

- **前 3 潮是现金最紧的窗口**：固定支出 53、初始随喜收入 17，净 −14；第 4 潮起若开了共阅/工造录或入藏流通版，账才会缓过来。第 7 潮灯油上涨（+8）是第二次压力点。
- **均值回落是防「一次冲高」的**：公信/边界/馆心每潮都向 53/60/54 回归；真结局要求 68/64/56，必须靠课程、共读、藏卷、共阅方案与事件组合持续托住。
- **真结局的难点是同时满足 8 个阈值**：`vols≥8` 与 `grads≥2` 占去大量活页与时间（入藏 8×最低 11=88 页；课程与答辩共需多潮）；`cash≥40` 与 `distress===0` 要求账本不能失控。`page-tide` 策略证明可行，但容错不高。
- **`full-answers` 是「高收入、低边界」的陷阱路线**：全量授权 + 共驾后现金极好，但 boundary 每潮 −0.8 −1.8 加基础回归，第 8 潮已到 30 以下。
- **`lone-lamp` 与 `warm-crowd` 是镜像**：一个藏得很深却无人来，一个很热闹却没有书；两者都提醒「藏卷」与「公共性」需要同时长。
- **`lights-out` 可以很晚才发生**：distress 可叠加债务违约，现金 < −100 也能直接触发；不要把借款当收入。
- **潮息不是主要收入**：封顶 8 潮等量 ×0.6 ≈ 4.8 潮的「三项产出」，回馆后不推进相位、不给卷贝、不触发事件；适合挂机看岛，不足以替代经营。
- **离线防刷**：8 潮等量与 45 秒门槛让刷新页面不触发、隔夜不跳事件；`lastSeen` 只增不减。


---

## 9. v1.1 潮间带与年轮：对数值的唯一影响

> 规则来源：`src/content/shore.js`、`src/sim/chronicle.js`；不改变 §7 的 8 条通关路线。

- **低潮**：沿用现有时段，午潮（`noon`）与夜潮（`night`）为低潮；晨 / 暮涨潮不能下滩，无新时间系统，无额外潮汐数值。
- **潮间带 · 听风滩**：5 位邻居（小钳 / 白扣 / 红碗 / 灰弦 / 小页）+ 2 件潮水送来的东西（湿页 / 海玻璃），共 12 页手记。
  - **每季**第一次观察任意一位邻居：**烛思 +1**；每位每季只给一次，**每季上限 5**（五位邻居全看到时）。第二眼只解锁第二页手记，**不再给烛思**；2 件「东西」只给手记，不给烛思。
  - **不产出**：卷贝、活页、阅众、公信、馆心、人机边界；照护动作（小钳 / 红碗 / 小页）**无数值效果**；无新货币 / 新资源 / 新槽位。
  - 结果：对一季烛思的理论上限 +5（约等于 5–6 秒的常规产出），不改变 8 馆运阈值、不改变 `playtest.mjs` 的 8 条策略与目标。0.6 折率的潮息仍只折算活页 / 烛思 / 阅众，不含潮间带手记。
- **轻潮模式、一页潮报、年轮、给下一季的信、旧物回声、归返笺**：纯信息 / 叙事 / 本地 meta，**无数值效果**，不影响账本、速率、结局判定。
- **月 / 周目数据**：`meta.chronicle`、`meta.shore.notes`、`meta.returnNotes` 上限分别约 60 条 / 合法手记 id / 60 条；不参与任何模拟公式。
- **未改变**：§2 初始状态、§3 潮眼产出、§4 行动、§5 学徒、§6 潮息、§7 8 馆运阈值与优先级；`npm run playtest` 输出与 v1.0.2 相同。


---

## 10. v1.2 第一程：潮心树四季与岛脉（不加任何数值）

- **潮心树四季**：`PHENOLOGIES` 把 12 潮分四候（回芽 1–3 / 润叶 4–6 / 垂露 7–9 / 眠根 10–12；长潮停在眠根）；`phenoForPhase()` 只按 `phase` 推导。3D 只改 `heart.leafMats` 的叶色与 `sun` 的 `emissiveIntensity`（0.08 / 0.14 / 0.04），不改 `computeEffects`、利率、事件或结局。HUD 天气文案加候名；「听树」与「岛历」纯 UI，无数值。
- **岛脉 · 代谢一页**：`islandPulseHTML(state)` 读 `computeEffects(state)` 与 `state` 当前值（`fx.rates` / `fx.cash` / `readers` / `trust` / `morale` / 学徒 / 藏卷），只读展示，无按钮、无点击效果。
- **未新增**：资源、货币、状态字段、存档迁移、事件选项、结局阈值。`SAVE_VERSION` 仍为 1；v1.1.1 → v1.2.0 无数据迁移。
- **验证**：`npm test` 29/29（新增 `phenology.test.mjs` 3 项）；`playtest` 8/8 与 v1.0.2 相同；QA 101/101（+5 条 UI 断言）；对数值零影响。


---

## 11. v1.2 完成：机器年轮 / 余潮 / 残页回浆的数值

> 规则来源：`src/sim/engine.js`（`restRobot` / `continueAfterEnding` / `finishPhase` / `mendScrap` / `mendBook`）、`src/sim/selectors.js`（`isRobotResting`）。`npm run playtest` 仍 **8 / 8**，8 条原策略均未改。

- **机器轮休**（`restRobot`，每潮至多一台；封存时不能轮休）：
  - 当潮该机器效果关闭：砚龟 → 三股潮眼活页加成回到 ×1；页蛾 → 修缮提存回到 10 贝（不减 3×限位×共驾）；听贝 → 阅众加成归零（共驾 ×1.25 也不计）。其它政策 / 馆心 / 边界规则不变。
  - 只在翻出一页**新**旧日志时 **馆心 +1**（每台 2 页，一季最多 6 次）；日志已翻完后再轮休没有馆心，只休息。无轮休费用、无额外扣分。
  - 下一潮自动回岗（`finishPhase` 清 `robotRest`）；`isRobotResting` 只在 `robotRest.phase === state.phase` 时生效。
  - 旧日志按潮次也可自动解锁：`atPhase` 4 / 9 左右（各台略有 4/5/9/10 差异）；提前轮休可提前翻页，不能重复领取。
- **余潮**（`continueAfterEnding`）：`afterglow = 3`。之后每完成一潮 `afterglow - 1`；到 0 时推一条「余潮已尽」便笺。**没有数值奖励 / 惩罚**；0 后仍可继续长潮、收灯或守夜。再次举办望潮夜会重置为 0（`holdFinale`）。
- **残页回浆**（`mendScrap`，浮根圃）：消耗 **1 残页 + 1 烛思** → **+2 活页、+1 馆心**；不产卷贝。
- **旧书修补**（`mendBook`，织卷坊）：消耗 **1 旧书 + 2 活页 + 1 烛思** → **+2 馆心、+1 公信**。
- **残页 / 旧书供给**：新季初始各 1；第 4、8 潮各送 1 残页（上限 3），第 7、11 潮各送 1 旧书（上限 2）。只作可选小循环；不进入资源栏，不影响结局阈值。
- **测试 / QA**：`tests/v12-extras.test.mjs` 4 项（总 33）；QA 111 / 111、48 张主流程截图 + 2 fallback = 50。`playtest` 8/8 不变；8 馆运阈值未改。


---

## 12. v1.3《补页成图》的数值边界

> 规则来源：`src/content/pageScroll.js`、`src/sim/engine.js`（`pagePlace` / `pageLeaveBlank` / `advancePageScrollForPhase`）。**本玩法不写主数值**：没有馆心、公信、烛思、活页、卷贝的奖励或消耗，不改 8 馆运阈值，也不新增货币。`npm run playtest` 仍 **8 / 8** 不变。

- **卷面**：5×5（中心卷心页预置），一季 **12 潮**，每潮 **2 点墨**（= 2 次落页），手牌 **3** 张，页袋 **40** 张（`buildPageDeck` 按开季时间种子洗牌）。第 1 潮手牌 3 张；每换一潮补到 3 张；墨补到 2。
- **计分**（只用于卷评）：接页 **+1 / 条**；互文 **+2 / 对**；合页 **+2**（新页所有已填邻居边全接上且 ≥2 邻居）；留白 **+2 / 墨**（余韵）。`卷面分 = 接页 + 互文×2 + 合页×2 + 留白余韵`。
- **10 套互文**：潮生 / 夜读 / 批注 / 照夜 / 传抄 / 灯芯 / 叠潮 / 连根 / 合卷 / 长明；同词重复仍得分，互文录去重。**互文录 10 个词**对应图志「页下注」。
- **卷评**：万卷潮生（落页 ≥22 且 互文录 ≥8）；留白见月（留白 ≥4 且 互文录 ≥5）；半卷云烟（落页 ≥14）；其它一页初生。**不参与结局判定**，不改 `endingSignals` 或 `resolveEnding`。
- **留白**：未用墨在换潮 / 结卷时自动转留白（余韵 +2 / 墨）；提前按「留白 · 本潮不落页」只锁本潮落页，**不推进潮钟**。
- **结卷**：第 13 潮起自动结卷；24 格补满时提前结卷；结卷后 `meta.pageScrolls` 记一条（最近 24 卷）——含卷名 / 分 / 落页 / 接页 / 合页 / 互文录 / 留白 / 25 格缩略 / `start`；同 start 幂等。
- **兼容**：`SAVE_VERSION` 仍为 1；`pageScroll` 为新增字段，hydrate 清洗坏值。旧档缺页：`phase<=12` 当前潮启一卷；长潮（>12）为 null。
- **验证**：`tests/pageScroll.test.mjs` 5 项；QA 121/121（+10）；playtest 8/8 不变；`npm run check` 通过。


---

## 13. v1.4《校书有灵》的数值

> 规则来源：`src/content/collation.js`、`src/sim/engine.js`（`chooseCollationPath` / `startCollation` / `collationPlay` / `collationEndTurn` / `collationChooseReward`）。**没有新货币**；本玩法只对主数值有一处入口：**定本 +1 烛思**（每卷每季只能校一次，最多 +6 烛思 / 季）。存疑本不扣；不改 8 馆运阈值；`playtest` 8/8 不变。

- **节奏**：一季 6 卷，开卷潮 `1 / 3 / 5 / 7 / 9 / 11`；每卷 **4 回合**，每回合 **3 点灯油**；手牌 **5** 张；回合结束弃手牌、再抽 5 张；灯油不跨回合。每卷每季只能校一次（定本或存疑本都记 `completed`）。
- **起手**：三条路各 8 张：自然志（对校 2 / 旁证 2 / 细读 2 / 批注 1 / 留白 1）、诗与歌（细读 3 / 批注 2 / 对校 2 / 阙疑 1）、星图数理（理校 2 / 他校 2 / 对校 2 / 细读 1 / 留白 1）。同席牌每场临时 +1 张（共 9 张）。
- **牌面数值**见 `04-collation-design.md` §2 或 `COLLATION_CARDS`（24 张：8 起始 + 12 奖励 + 4 同席）。关键：清样 1–5；异文 / 讹 / 脱 / 衍各有一批 +1 / +2 加成；批注 2–3；存疑 1；守阙每点存疑 = 全体清样 1（最多 4 点）；灯油 +1；抽 1–2。奖励牌 `reward:true`，每卷 3 选 1（or 不取）。
- **六卷 needs**：卷一 5/4/4；卷二 5/5/4；卷三 6/5/4；卷四 5/5/5；卷五 5/6/5；卷六 6/5/6（共 13–17）。简单策略三路均可六卷定本；4 回合上限留作容错。
- **入账 / 不写**：定本 `+1 烛思`；无其他资源；无八结局阈值 / 结束条件 / 优先级变化；存档 `SAVE_VERSION` 仍 1；`hydrateRun` 新字段清洗。
- **验证**：`tests/collation.test.mjs` 7 项；QA 132/132（+11）；playtest 8/8；`npm run check` 通过。


---

## 14. v1.5《一池一世界》的数值边界

> 规则来源：`src/content/tidePool.js`、`src/sim/engine.js`（`tidePoolAct` / `advanceTidePoolForPhase`）。**本玩法不写任何主数值**：没有活页、烛思、阅众、卷贝、公信、边界、馆心的产出或消耗；不能影响 8 馆运阈值；`playtest` 8/8 不变。

- **照料**：每潮 `care = 2`；7 道照料各消耗 1：水深 ±1（1–4）、遮荫 ±1（0–4）、礁石 +1（0–4）、海草 +1（0–4）、纸气 +1（0–2）。到边界 / 用完不可点。
- **邻居条件**（`when`）：小钳 `stone≥1 & depth≥1`；白扣 `stone≥2`；红碗 `shade≥2 & depth≥2`；灰弦 `shade≤1 & depth≥1 & plant≥1`；小页 `paper≥1 & shade≥2 & depth≤2`；灯螺 `plant≥2 & shade≥3 & depth≥2`；纸蕨 `paper≥2 & plant≥2`。初值 `depth2 / shade2 / stone1 / plant1 / paper0` → 初始 crab + anemone。**灰弦与红碗 / 小页 / 灯螺环境互斥，不能同住**；`everMet` 可累计先后全部 7 位。
- **换潮**：每新潮 `care` 回 2；第 13 潮 `finished=true`、care 0（入冬），不再响应照料；新季 `createRun` 新池。`present` 由 env 重算；`everMet` 只增。
- **归档**：`meta.tidePools` 最近 24 季（`start` 幂等）；`showEndingScreen` 写入；`ending-tidepool` / `gallery-tidepools` 展示。
- **验证**：`tests/tidePool.test.mjs` 4 项；QA 140/140（+8）；playtest 8/8；`npm run check` 通过。


---

## 15. v1.6 场景实体交互的数值边界

> 交互层重构（默认 scene、按钮进设置备选）**不增删任何数值与规则**：产出、消耗、8 馆运阈值、三条主线、存档版本均同 v1.5.0。

- `meta.settings.uiButtons` 是纯偏好开关（默认 false）；`?ui=buttons` 只读切换旧路径，不写存档；`forceUiButtons` 仅当前会话在 3D 世界失败时生效。
- 场景层的 `scenePick` / `sceneArmed` 是视图选择 / 两步确认状态，不参与模拟；`data-entity` 动作最终仍调 v1.5 的同一 ACTIONS / 引擎函数（沿用原 `slot-track`、`curate` 等 handler）。
- 场景 QA 35 项 / 旧 QA 140 项 / 单测 49 项 / playtest 8 条通关全部通过；无新货币、无新产出；`npm run playtest` 8 / 8。
