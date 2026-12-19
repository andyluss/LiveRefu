# 平衡笔记 · 《晞壤 · 心潮》模拟层

> 适用版本：2026-12-19 落盘的 `src/sim/*`、`src/content/events.js`、`src/content/actions.js`、`src/content/endings.js`。
> 这份文档回答四件事：**自动结算到底怎么算**、**七结局怎么判**、**七结局怎么走到**、**各主题策略实际落在哪**。
> 复现：
>
> ```bash
> cd lab/worlds/xirang
> node --test tests/                 # 63 tests，约 0.65s
> node scripts/playtest.mjs          # 七结局可达序列 + 主题策略分布 + random 基线（约 2.5s）
> node scripts/playtest.mjs --json   # 机器可读；--seeds=24 --random-seeds=160 可调
> ```

## 0. 一页纸结论

- **7 / 7 结局可达**：`tests/sim.test.mjs` 的「10. 七结局可达」用 7 条真实 12 旬序列（每旬 1 选项 + 2 次不同行动 + 入夜）逐条走完并断言 `state.endingId === resolveEnding(state) === 目标`；`scripts/playtest.mjs` 会打印全部序列。
- **common-tide 已从「很容易」收紧到「善良且会算账」**：需要 共潮约（或公投+高心汐）+ **账本见光** + 井/灯/界/粮/工/债/价/声望/人心/心疲 共 12 个条件同时成立。随机 160 seeds 命中 **11.9%**，5000 seeds 长跑命中 **9.4%**（收紧前基线约 39%）。
- **偏科各有去处**：只讲善意不算账 → `ochre-crash`（民生 28）或 `together-winter`；只算账不顾人 → `silent-well`（疲 99 / 汐 59）；强硬守界 → `salt-war`；放任 → `silent-well`；均衡 → 首答 `warm-afterglow`，运气/算计好一些 → `common-tide`。
- **`hard-shore` 可达但偏窄**：需要 低心汐（<56）+ 账与界都稳 + 不签共潮约 + 心疲还不能到 66。定向 beam 搜索给出的路径与随机 160 seeds 的 2 次命中（1.3%）都证实可行；没有一支静态权重主题能稳定落在硬岸（见 §6 风险）。
- **本轮改动**：只改 `src/sim/ending.js` 的阈值/判定（+ `hydrateRun` 的 `before` 自洽校验）。**没有改** `events.js`、`actions.js`、`world.js`，也**没有改自动结算数值**（沿用 10:29 落盘的「长季积疲 / 枯橙季磨损」新结算）。详见 §5。
- **`debt ≥ 88` 是死条件**：终局灯债的可达上限是 86（68 + 8 + 8 + 6 − 2 − 2），已下调为 `debt ≥ 86`，并补了「只由 debt 触发」的可达路径。

---

## 1. 自动旬末结算（`computeSettlement` / `settleTurn`）

代码：`src/sim/engine.js` → `computeSettlement(state)`（纯函数，不改入参、无随机、不推进回合）。
`settleTurn` 在 `phase==='action' && actionsLeft===0` 时调用它，然后写 report / lastNight / night journal / history，再推进回合或定稿结局。

### 1.0 顺序（后面的项读前面**已更新**的值，形成因果链）

```
水 → 粮 → 灯价 → 有工率 → 民生 → 心疲 → 心汐 → 界险 → 声望 → 五方信任
```

- 每项把若干「因」聚成一条 entry：`{ key, kind:'stat'|'macro'|'faction'|'bond', label, delta, detail }`；
  `label` 取绝对值最大的那个因的标签，`delta` 是**触界后实际生效**的净变化，`detail` 是「因 1 −3，因 2 +1」。
- `report.entries` 收集所有非零项；**超过 10 条按 `ENTRY_PRIORITY` 截到 10 条**（顺序：water, food, prices, livelihood, burnout, trust, border, jobs, standing, council, workers, merchants, wardens, healers）；**不足 5 条用 0 增量「持平」补到 5 条**。
  被截掉的变化仍在 `report.before/after`、`night journal.changes` 与 `settlement.changes` 里（完整）。
- `report = { turn, entries, before, after, news }`；`before` 是当晚结算前的 state 快照，`after` 是结算后、`turn++` 之前的快照（`turn` 都等于 report.turn）。
- `lastNight` 落盘 = 这份 report；`history` 追加 `after`（第 t 旬入夜后 `history[t]` 即该旬 `after`）；`journal` 追加 `night-t`。
- 每次 `applyStat` / `applyMacro` 都 clamp：stats/factions/bonds 0..100，`jobs`/`debt` 0..100，`prices` 40..200。触界时 `detail` 末尾加「（触界，净 ±X）」。

### 1.1 逐项公式（`t` = 当前旬 1..12，`late = t>=9`，判定都用**更新后**的值）

| 指标 | 基准项 | 条件项（+为增加，−为减少） |
| --- | --- | --- |
| **水位 water** | 母井蒸发：t1 −1；t2–8 −2；t9–12 −3 | `covenant_tiered` +1；`covenant_assembly` +1；`rain_harvest` +1；`storm_grab` +1；water<25 时「井底见泥」−1 |
| **食足 food** | 粮仓消耗：t1 −1；t2–4 −2；t5–8 −3；t9–12 −4 | `sunyard_coop` +1；`sunyard_saved` +1；`border_market` +1；`grain_pledge` +1；`rain_sow` +1；water<25「缺水减产」−1；food<30「粮仓见底」−1 |
| **灯价 prices** | 灯价上涨：t1 0；t2–8 +1；t9–12 +2 | water<30 或 food<35 → +1；debt≥75 → +1；prices≥145 → +1；`ledger_open`/`ledger_people` −1；`covenant_tiered` −1 |
| **有工率 jobs** | （无固定基准） | `sunyard_coop` +1；`sunyard_saved` +1；`border_market` +1；`ledger_people` +1；`debt_takeover` −1；`sunyard_sold` −1；t≥5 −1；late −1；prices≥145 −1 |
| **民生 livelihood** | 日子消耗：t1 −1；t2–4 −1；t5–12 −2 | 负因最多取 2：jobs≤49 −1；prices≥140 −1；food<30 −1；water<25 −1。正因最多取 2：jobs≥60 且 prices≤128 +1；food≥60 且 water≥36 +1；`ledger_people` +1 |
| **心疲 burnout** | 长季积疲：t1 +2；t2–4 +3；t5–8 +4；t9–12 +5 | 加项：prices≥140 +1；water<25 +1；border≥55 +1；trust<45 +1。减项（**最多取前 2 条**）：trust≥85 −1；`cool_night` −1；`little_lights` −1；`ledger_people` −1；`power_care` −1 |
| **心汐 trust** | 枯橙季磨损：t1 −2；t2–4 −3；t5–8 −4；t9–12 −5 | 负因最多取 3：livelihood<55 −1；water<36 −1；prices≥128 −1；burnout≥40 −1；border≥52 −1；t≥11 且无 `ledger_open`/`ledger_people`「账未摊开」−1。正因最多取 2：livelihood≥60 且 prices≤130 且 burnout≤40 +1；`ledger_open`/`ledger_people` +1；`covenant_assembly` +1 |
| **界险 border** | （无固定基准） | `north_firm` +1；`storm_grab` +1；`north_shared` −1；`north_water` −1；`storm_shelter` −1；`border_market` −1；water<25 +1；late 且 border≥52 +1 |
| **声望 standing** | t≥5「一季将半，看客也倦」−1 | trust≥80 且 water≥36 且 livelihood≥50 → +1；trust<45 或 livelihood<38 或 water<22 → −1 |
| **五方信任** | 每方每旬最多 ±1，看的是上面全部结算后的值 | 泉议：water≥36 且 border≤52 → +1；water<25 或 border≥58 → −1。工盟：jobs≥58 且 prices≤132 → +1；jobs<55 或 prices≥140 → −1。商团：prices≤128 且 debt<75 且 border<56 → +1；debt≥80 或 prices≥140 → −1。北哨：border≤42 → +1；border≥54 → −1。聆心院：trust≥60 且 burnout≤42 → +1；burnout≥60 或 trust<48 → −1 |

> 说明：五方是「if / else if」式：落在中间带不漂移，避免都在涨。羁绊 `bonds` 自动结算**不衰减、不变化**。
> 行动/事件自身的 `factions`、`bonds` 仍照 `applyDeltaMaps` 即时生效（这是五方与羁绊的主要来源）。

### 1.2 `report.news`（1–3 条，无随机，全部由 turn/state 决定）

1. **季候**：`TURN_NEWS[t-1]`，如「《盐垭旬报》· 第 1 旬：晚风初凉，滴井院的井绳收短了一指。」
2. **状态头条**：按固定优先级取第一个命中：
   border≥58 → prices≥145 → water≤26 → burnout≥62 → livelihood≤36 → debt≥82 → prices≥132 → water<36 → 默认「灯价指数报 X，有工率 Y%；盐垭又过了一旬」。
3. **旗标回声**：若还有空位，按固定优先级取一条（tide_covenant / hold_home / tide_vote；ledger_open|people / ledger_sealed；border_market / north_shared|water / north_firm；little_lights / cool_night / covenant_tiered）。

最多 3 条，最少 1 条（季候必在）。

### 1.3 一条因果链实例：为什么「只讲善意」会走到赭潮

`ENDING_PATHS` 的 ochre-crash 路径 = 12 旬都选「最心软」的选项（listen → small_first → saved → shared → tiered → care → little_lights → shelter → harvest → pledge → open → covenant）+ 每旬只去 `well` 与 `heart`：

| 旬 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 民生 | 46 | 49 | 50 | 49 | 46 | 42 | 38 | 35 | 33 | 30 | 28 | **28** |
| 灯价 | 124 | 128 | 133 | 135 | 135 | 137 | 140 | 142 | 143 | 142 | 140 | 139 |
| 灯债 | 68 | 76 | 84 | 84 | 84 | 84 | 84 | 84 | 84 | 90 | 86 | 83 |

- 没有做账（`market`）也不做节水（`covenant_tiered` 有，但 `ledger_*` 直到 e11 才 open，且 `small_first` + `saved` + `pledge` 把灯债推到 84）……
- 第 7 旬起灯价到 140：`prices≥140` 触发「灯价压垮日子 −1」，同时压出「灯价离心」；第 8 旬起民生开始每旬 −2~−3；
- 第 12 旬 `livelihood=28 ≤ 30` → **ochre-crash**（灯所关门）。全程 `trust=94`、`burnout=3`——人心极暖也没能拦住账本。
- 同样的选项换成每旬 `market` + `well`（把账算上、把水听上）→ **common-tide**（水 55、民生 99、价 69、债 47）。这就是「善良且会算账」的分水岭。

### 1.4 其它有用的量级直觉

- 不靠任何救济的 12 旬：水约 −24、粮约 −35、心疲基准 +47、心汐基准 −45——**不行动就一定会掉**；`heart`/`home` 每旬 −5 疲、`market` 每旬 −5 价 −3 债，是「按住」大盘的主要手段。
- `heart`/`well` 每旬给 4~7 点 trust；`heart` 还有 +7 汐。心疲与心汐在好选项下会「越滚越好」、在坏状态里会「越滚越坏」——这是本题想要的心潮感，也是数值会顶到 0/100 的原因（见 §6）。
- `entries` 的 10 条上限在中后段经常触顶（common 路径各旬 entries：9,10,10,10,10,10,10,10,10,10,10,8）→ 被截掉的档位（多为 jobs/standing/部分五方）不会在夜账正文出现，但仍在 `changes` 里完整保留。这一点 UI 需要注意：`report.entries` 只做「讲解」，不要拿它反推 `before→after` 的全部差值（请用 `changes`）。

---

## 2. 结局阈值与判定顺序（`src/sim/ending.js`）

`resolveEnding(state)` 只读 `state.stats` / `state.macro` / `state.flags`，纯函数、无随机。
`evaluateEndings(state)` 会返回 7 条评估（每条 `{id, mode, hit, checks:[{name, ok, detail}]}`）；`resolveEndingDetailed` 取**第一条 `hit`**（顺序即优先级），`warm-afterglow` 永远 hit 作为默认。
`endingNearMisses(state)` 列出未命中线的缺口（试玩/调试用）。

### 2.1 判定顺序与条件（**定稿 · 本轮收紧后**）

| # | id | 名称 | 条件（`mode`；多个条件全满足才 hit，标「或」的为 `any`） |
| --- | --- | --- | --- |
| 1 | `salt-war` | 盐风裂境 | `any`：`border ≥ 62` **或** `hold_home && border ≥ 53` **或** `north_firm && border ≥ 56` |
| 2 | `ochre-crash` | 赭潮卷城 | `any`：`prices ≥ 154` **或** `livelihood ≤ 30` **或** `debt ≥ 86` |
| 3 | `silent-well` | 静默的井 | `all`：`burnout ≥ 66` **且** `trust < 60` |
| 4 | `common-tide` | 共潮 | `all`（12 条）：`(tide_covenant 或 (tide_vote 且 trust ≥ 60))`、`ledger_open 或 ledger_people`、`border ≤ 48`、`water ≥ 38`、`livelihood ≥ 48`、`food ≥ 40`、`jobs ≥ 50`、`debt ≤ 75`、`prices ≤ 135`、`trust ≥ 60`、`burnout ≤ 50`、`standing ≥ 55` |
| 5 | `together-winter` | 相拥过冬 | `all`：`trust ≥ 58`、`burnout ≤ 58`，且「井或灯没接住」：`water < 30` 或 `livelihood < 44` 或 `food < 30` 或 `prices ≥ 140` 或 `debt ≥ 85` |
| 6 | `hard-shore` | 硬岸 | `all`：**未签 `tide_covenant`**、`border < 55`、`livelihood ≥ 46`、`standing ≥ 52`、`trust < 56` |
| 7 | `warm-afterglow` | 余温 | 以上皆未命中（默认收束） |

**判定顺序 = 灾害 → 希望 → 中间态 → 默认**；先命中先返回。`salt-war` / `ochre-crash` 是 `any`（一条破线即可），其余 `all`。
（接手时 `ending.js` 已有 `mode:'any'` 修正；否则 salt-war/ochre-crash 三条 OR 条件会被误当 AND，两个结局都不可达。）

### 2.2 等号边界（`resolveEnding` 的实测边界，测试里逐项断言）

| 项 | 命中 | 差一点（不再命中） |
| --- | --- | --- |
| salt-war | border 62；hold_home border 53；north_firm border 56 | 61；52；55 |
| ochre-crash | prices 154；livelihood 30；debt 86 | prices 153 → together-winter；livelihood 31 → together-winter；debt 85 → together-winter |
| silent-well | burnout 66 & trust 59 | burnout 65 或 trust 60 → 不命中（通常 warm-afterglow） |
| hard-shore | trust 40、border 40、livelihood 60、standing 60 的合成态；trust 55 | trust 56、border 55、livelihood 45、standing 51 → warm-afterglow；带 `tide_covenant` → warm-afterglow |
| common-tide | 全部「≥ / ≤」取等号（border 48、water 38、livelihood 48、trust 60、burnout 50、food 40、jobs 50、debt 75、prices 135、standing 55 都可命中） | 每项各差 1 点（border 49、water 37、livelihood 47、trust 59、burnout 51、food 39、jobs 49、debt 76、prices 136、standing 54）→ 全部 `warm-afterglow` |

其它边界：
- `tide_vote` + `trust ≥ 60` 可替代 `tide_covenant` 的「共潮之约」条件；但**无论哪条，都还要 `ledger_open`/`ledger_people`**。
- 去掉账本见光（改成 `ledger_sealed`）→ common-tide 不成立 → 在 common 终态上落 `warm-afterglow`。
- 在 common 终态上把 `water` 降到 25 → 先过 common（water 37 <38 已不成立）→ `together-winter`（trust/burnout 还暖，水没接住）。
- `tide_covenant` + 人心冷（hard-shore 的其它条件都满足）→ 不再落 hard-shore，落 `warm-afterglow`；`tide_vote` 不算共潮约，仍可落 hard-shore。

### 2.3 与 canon-brief §8 大方向的偏差（明确记录）

canon 给的只是「大方向」；定稿比它**更严**，逐条说明：

| canon 方向 | 定稿 | 说明 |
| --- | --- | --- |
| `common-tide`：tide_covenant 或 (tide_vote 且 trust≥58)，border≤52、water≥30、livelihood≥44、trust≥55 | 12 条全满足，见上表 | **「井稳、灯亮、界安、人心可依」按指标带「平稳」上调**：border 48（安宁）、water 38（吃紧线 36 之上留 2 格）、livelihood 48、trust 60（同心带）、burnout 50；并按「会算账」补 `food≥40`、`jobs≥50`、`debt≤75`、`prices≤135`、`standing≥55` 与 **账本见光** |
| `together-winter`：trust≥58 且 burnout≤58 | 不变（另加「井或灯未接住」：water<30 / livelihood<44 / food<30 / prices≥140 / debt≥85） | 沿用 |
| `hard-shore`：border<55、livelihood≥46、standing≥52、trust<56 | 另加 `!tide_covenant` | 签过《共潮约》却人心冷，不该叫「硬岸」；改落余温 |
| `silent-well`：burnout≥66 且 trust<58 | trust<60 | 心汐没到「同心」带（<60）即可；修正「疲 99 / 汐 59 → 余温」的洞（经济派策略恰好卡 59） |
| `ochre-crash`：debt≥88 | debt≥86 | 可达上限 86（见 §2.4），88 是死条件 |
| `salt-war`：同上 | 不变 | 沿用 |
| `warm-afterglow` | 默认 | 沿用 |

### 2.4 为什么 debt 阈值从 88 收到 86

`events.js` 灯债的最大可达值（story 已核算、我也复算）：

`68`（初始）`+ 8`（e02 `small_first`）`+ 8`（e03 `saved`）`+ 6`（e10 `pledge`）`= 90`；
之后 e11 至少 `−2`（`ledger_people`）、e12 至少 `−2`（`hold_home`/`vote`）→ **上限 = 86**。
其它选项全是减 debt；`market` 行动还会 −3。
→ 原 `debt ≥ 88` 永远触发不了。定稿 `debt ≥ 86`，并补了一条**只由 debt** 触发的可达路径（见 §3.2：终局 debt 86，但 prices 141 <154、livelihood 65 >30）。
若之后 story 再调大某个 `debt` 数值，可重新评估 86；当前不改 events。

---

## 3. 七结局可达路径（真实 12 旬，逐条断言）

来源：`scripts/playtest.mjs` 的 `ENDING_PATHS`；`tests/sim.test.mjs` §10 逐条 `playSequence()` 并断言 `endingId === resolveEnding(state) === 目标`。

> 每条 = 12 个选项（按 e01→e12）+ 每旬 2 次不重复行动。行动写作 `a+b`；`home(cheng)` 表示 `useAction(state,'home',{target:'cheng'})`。
> 完整逐旬结构见 `scripts/playtest.mjs`；`node scripts/playtest.mjs` 会打印全部终值。

| # | 结局 | 选项序列（e01 → e12） | 行动（每旬 2 次） | 终值 |
| --- | --- | --- | --- | --- |
| 1 | **common-tide** 共潮 | `listen → small_first → saved → shared → tiered → care → little_lights → shelter → harvest → pledge → open → covenant` | `market + well` ×12 | 水55 食45 民99 汐97 疲34 界5 望94 ｜ 价69 工72 债47 |
| 2 | **together-winter** 相拥过冬 | `listen → small_first → saved → shared → assembly → cool_night → little_lights → home → joy → limited → people → covenant` | `market + heart` ×12 | 水19 食34 民99 汐96 疲4 界25 望85 ｜ 价87 工71 债46 |
| 3 | **hard-shore** 硬岸 | `strict → takeover → coop → water → market → cool_night → festival_cash → home → sow → limited → sealed → hold_home` | 见下（market/north/home 混搭） | 水28 食45 民98 汐30 疲43 界0 望79 ｜ 价80 工61 债21 |
| 4 | **salt-war** 盐风裂境 | `listen → small_first → saved → firm → tiered → care → little_lights → grab → harvest → pledge → open → hold_home` | `well + sunyard` ×12 | 水45 食98 民68 汐88 疲46 界82 望77 ｜ 价139 工72 债84 |
| 5 | **ochre-crash** 赭潮卷城 | `listen → small_first → saved → shared → tiered → care → little_lights → shelter → harvest → pledge → open → covenant` | `well + heart` ×12 | 水55 食45 民28 汐94 疲3 界5 望80 ｜ 价139 工60 债83 |
| 6 | **silent-well** 静默的井 | `strict → takeover → sold → water → market → economy → no_festival → grab → sow → pledge → sealed → hold_home` | 见下（sunyard/north/home 混搭） | 水30 食96 民59 汐5 疲90 界8 望64 ｜ 价125 工38 债41 |
| 7 | **warm-afterglow** 余温 | `listen → small_first → saved → shared → tiered → care → little_lights → shelter → harvest → pledge → open → covenant` | `market + heart` ×12 | 水31 食45 民99 汐96 疲3 界5 望85 ｜ 价69 工72 债47 |

**#3 hard-shore 的行动**：`t1–4 market+north` · `t5–7 market+home(cheng)` · `t8 market+north` · `t9–10 market+home(cheng)` · `t11–12 north+home(cheng)`。
**#6 silent-well 的行动**：`t1–7 sunyard+north` · `t8–9 north+home(cheng)` · `t10–11 sunyard+north` · `t12 well+sunyard`。

几条读法：
- #1 的账本见光是 `e11 open`（`ledger_open`），#2 是 `people`（`ledger_people`）。
- #5 的 ochre 是 `livelihood 28 ≤ 30`；#4 salt-war 是 `border 82 ≥ 62`（且带 hold_home）；#6 silent 是 `burnout 90 ≥ 66` 且 `trust 5 < 60`。
- #7 warm-afterglow 是「差一口气」：水 31 未达 common 的 38（也没掉到 together 的 <30）→ 不落 common、不落 together，默认余温。
- #3 hard-shore：trust 30 <56、burnout 43 <66、border 0、民生 98、声望 79，且没有 `tide_covenant`（hold_home 收尾）→ 硬岸。
- 所有路径都带合法动作：同旬两个行动不同、不跳事件、用完两盏心灯才入夜。

### 3.2 补充阈值边界路径（`EXTRA_ROUTES`，不计入「七结局」主表）

- **灯债爆雷线（debt 86）**：`listen → small_first → saved → shared → tiered → care → little_lights → shelter → harvest → pledge → people → vote`，行动 `well + sunyard` ×12。
  终值：水32 食98 民65 汐93 疲42 界10 望70 ｜ **价141** 工74 **债86** → 只由 `debt≥86` 触发的 `ochre-crash`（prices<154、livelihood>30，排除另两条线）。
- 测试还断言了「common 终态 → 逐项差 1 点 → 不再 common」的 10 条边界（§9）。

---

## 4. 策略分布（`node scripts/playtest.mjs`，默认 seeds）

`playtest.mjs` 的「主题策略」是**启发式扫描**：每个选项/行动按 `Σ 权重[k] × 数值增量[k] + 噪声` 打分取最高（同旬 2 个不同行动），seed 1..N 的噪声幅度 `±noise`（默认 4，`mulberry32(hash(id:seed))`）。它不是最优策略，也不代表玩家必选；它回答「抱着这种念头的人，通常会走到哪」。
权重全文在 `scripts/playtest.mjs` 的 `THEME_STRATEGIES`；下面是 24 seeds 的分布与终值均值。

### 4.1 主题策略（24 seeds / 支，noise=4）

| 策略 | 权重侧重 | 结局分布（count / %） | 终值均值 |
| --- | --- | --- | --- |
| **care** · 听心优先 | 汐 3、疲 −3；也懂一点水粮账 | `together-winter` 21 (87.5%) · `warm-afterglow` 3 (12.5%) | 水25.7 食37.5 民68.8 汐95.6 疲3.5 界7.6 望86.2 ｜ 价115 工67.7 债60.7 |
| **economy** · 账本优先 | 民 2.5、价 −1、工 1.3、债 −1、食 1.5、水 1.2；心汐/心疲靠边 | `silent-well` 17 (70.8%) · `warm-afterglow` 6 (25%) · `salt-war` 1 (4.2%) | 水0 食97.9 民98.4 汐55.5 疲98.6 界18.6 望56.3 ｜ 价71.6 工83.3 债11.5 |
| **security** · 守界安民 | 界 −2.5、望 1.5、水 1.2、食 0.8、民 0.6、汐 0.6 | `warm-afterglow` 17 (70.8%) · `common-tide` 7 (29.2%) | 水55.8 食44.9 民76.9 汐94.6 疲49.5 界0 望99.4 ｜ 价100.3 工69.8 债43.7 |
| **neglect** · 放任不管 | 只盯省钱/眼前：价 −1、债 −1、民 1、食 0.8；汐 −0.3、疲 +0.2、水 0 | `silent-well` 22 (91.7%) · `salt-war` 2 (8.3%) | 水0.6 食85 民97.2 汐31.3 疲99.8 界24 望59 ｜ 价70.8 工55.3 债0.3 |
| **mixed** · 均衡 | 七项 + 宏观都在乎的温和均衡 | `warm-afterglow` 18 (75%) · `together-winter` 4 (16.7%) · `common-tide` 2 (8.3%) | 水33.1 食45.9 民94 汐96.3 疲17.3 界0 望92.2 ｜ 价84.3 工69.8 债35.2 |
| **hardline** · 强硬守界（补充） | 界 **+2**（越硬越安心）、望 1.5、水 1、食 0.8；汐 −0.2 | `salt-war` 24 (100%) | 水30.2 食81.3 民98.3 汐49.4 疲73.4 界82.7 望73.1 ｜ 价73.1 工70.4 债23.6 |
| **indulgent** · 只花不赚（补充） | 只顺着善意/心疲：汐 1、疲 −1、望 1、食 0.3、民 0.3；水/价/工/债 0 | `together-winter` 15 (62.5%) · `ochre-crash` 6 (25%) · `salt-war` 3 (12.5%) | 水26 食45.1 民36.8 汐93.6 疲4.4 界25.4 望82.7 ｜ 价146.5 工59.4 债78.9 |

### 4.2 random 基线（「随意玩」：均匀随机选项 + 随机 2 个不同行动）

| 样本 | 结局分布 |
| --- | --- |
| **160 seeds**（playtest 默认） | `warm-afterglow` 77 (48.1%) · `together-winter` 57 (35.6%) · `common-tide` 19 (11.9%) · `salt-war` 5 (3.1%) · `hard-shore` 2 (1.3%) |
| **5000 seeds**（长跑，seed 123456789，用来取稳定真值） | `warm-afterglow` 2632 (52.6%) · `together-winter` 1733 (34.7%) · `common-tide` 470 (9.4%) · `salt-war` 115 (2.3%) · `hard-shore` 40 (0.8%) · `ochre-crash` 7 (0.14%) · `silent-well` 3 (0.06%) |

- 160 seeds 均值：水34 食59.6 民72.4 汐89.3 疲27.3 界10.4 望82.2 ｜ 价108.3 工59.5 债44.9。
- 对照：收紧前（旧阈值）random 约 `common-tide 39%` / `together-winter 35%` / `warm-afterglow 23%`；现在 common 约 9–12%。
- random 仍偶发 `salt-war`（3%）与 `hard-shore`（1%）：因为随机也可能碰巧走强硬/低心汐的路线。**「不误伤正常玩法」的判据是「不极端就不会触发」**：`border≥62`、`trust<56` 需要连续踩极端选项，不是普通选择能撞上的。
- `ochre-crash` / `silent-well` 在 random 里几乎不出现（0.1% 量级）→ 必须定向偏科才能到达，符合「偏科结局」的定位。

### 4.3 怎么读这些分布（给主创）

- **「善意 + 会算账」**：`common-tide` 的 7 条路径之外，`security`（守界安民，同时在乎界/望/水/食）在 29% seeds 里也达到了 common；`mixed` 8%。这说明门槛可以靠「有意为之的均衡」达到，不是只有一条手工路径。
- **只讲人心**：`care` 87.5% → `together-winter`（人心暖、水粮缺），其余 `warm-afterglow`；如果连一点账本权重都不给（`indulgent`）→ 25% 掉进 `ochre-crash`。
- **只算账**：`economy` 70.8% → `silent-well`（疲 98.6、汐 55.5）——账面漂亮，但共感席没人说话了。这是「心疲」轴的真实威胁。
- **不要人心也不管账**：`neglect` → 91.7% `silent-well`。
- **把「硬」当安全**：`hardline` → 100% `salt-war`（界险均值 82.7）。
- **`hard-shore` 在主题策略里没有稳定落点**（见 §6.1），需要像 #3 那样「低心汐 + 账/界守住 + 不签共潮约 + 压住心疲」的精确配比。

---

## 5. 本轮改动清单（sim-finisher 收尾）

接手时（10:26–10:29 落盘）已有：`ending.js` 的 `mode:'any'` 修正、`engine.js` 的新结算（「长季积疲 / 枯橙季磨损 / 日子消耗」等）。**以那是基线**；本轮只做以下事（`src/sim` 现在只有我能改）：

### 5.1 `src/sim/ending.js`（阈值收紧 + 判词/注释同步）

| 项 | 基线 | 定稿 | 理由 |
| --- | --- | --- | --- |
| `ochreCrash.debt` | 88 | **86** | 可达上限 86；原值是不可达死条件 |
| `silentWell.trustBelow` | 58 | **60** | 心汐没到「同心」带；修「疲 99/汐 59 → 余温」的边界洞 |
| `commonTide.border` | 52 | **48** | 「界安」；收紧 |
| `commonTide.water` | 30 | **38** | 「井稳」；在吃紧线 36 上留 2 格余量；random common 39%→9.4% 的主杠杆 |
| `commonTide.livelihood` | 44 | **48** | 「灯亮」 |
| `commonTide.trust` | 55 | **60** | 「人心可依」= 同心带 |
| `commonTide.burnout` | 62 | **50** | 「心灯未枯」 |
| `commonTide.food / jobs / debt / prices / standing` | — | **40 / 50 / 75 / 135 / 55** | 新增「会算账」：仓廪、有工、债、价、声望 |
| `commonTide` 账本 | — | **`ledger_open \|\| ledger_people`** | 新增「账本见光」；与《共潮约》的「灯所账目公开」呼应 |
| `commonTide.voteTrust` | 58 | **60** | 与 trust 门槛一致 |
| `hardShore.noCovenant` | — | **true**（`!tide_covenant`） | 签了《共潮约》却人心冷 → 不叫硬岸，让给余温 |
| 文案/`detail`/注释 | — | 同步 12 条 checks 与阈值注释 | — |

### 5.2 `src/sim/engine.js`（只加了一处校验，不动结算）

- `hydrateRun`：若存档带 `journal` 且含该旬 `night` 条目，则校验 `report.before + night.changes == report.after`（防 `before` 被篡改 / 存档半损坏）。没有 `journal` 的旧存档跳过该检查，仍可读。
- 没改 `computeSettlement` / `settleTurn` 的数值或接口；没改 `rules.js`、`selectors.js`。

### 5.3 新增交付

- `tests/sim.test.mjs`（63 tests，11 个 describe；`node --test tests/` 约 0.65s）。
- `tests/index.js`：Node 24 的 `node --test tests/` 不会自动展开目录里的 `*.test.mjs`（会按目录 index 解析），故用一行 `import('./sim.test.mjs')` 做目录入口；`node --test tests/sim.test.mjs` 仍可单独跑。
- `scripts/playtest.mjs`：七结局可达序列 + 主题策略分布 + random 基线 + `--json` / `--out`；全部 seeded，确定性（同参数同输出）。
- `docs/balance-notes.md`（本文件）。

### 5.4 没有改的

- `src/content/events.js`、`actions.js`、`world.js`、`endings.js`、`letters.js`：**0 行**（story 已冻结；story 提醒的 debt 上限通过阈值侧解决，未动 events）。
- 自动结算公式、report 字段、引擎导出接口：**未改**（UI 可继续按 build-contract §2–§3 使用）。

---

## 6. 遗留风险 / 给主创的建议（按重要性）

### 6.1 `hard-shore` 可达但很窄（最需要知道）
- 触发需要 `trust < 56` 且 `burnout < 66` 且 `border < 55` 且 `livelihood ≥ 46` 且 `standing ≥ 52` 且非 covenant。
- 难点：**降心疲的手段（heart/home/cool_night/little_lights/rain_joy/power_care）几乎都会同时抬 trust**；降 trust 的硬选项又会抬 burnout。于是「心冷但没累垮」的带很窄。
- 证据：7 条序列中有 #3；random 160 seeds 命中 2 次（1.3%）、5000 seeds 40 次（0.8%）；7 支主题权重里 **0 支**稳定落在 hard-shore（600+800 组随机权重搜索也只有 silent/salt/warm/together）。
- 若主创希望更易达：可把 `hardShore.trustBelow` 56→60，或加「`north_firm`/`hold_home`/`ledger_sealed`/`well_strict` 等强秩序旗 + border<55 + liv≥46 + standing≥52 + trust<62」的 OR 线。**但会与 silent-well 的 trust<60 重叠**，需重跑 random 与主题扫描后再定。当前为「可达 + 不误伤」取了保守值。

### 6.2 random 仍有 ~9–12% 的 common-tide
- 160 seeds 11.9%，5000 seeds 9.4%。相对收紧前 39% 已经低了很多，但「随意玩」仍可能撞上（10 次里约 1 次）。若要求更「不到」：可把 `commonTide.water` 38→40（5000 seeds 估 ~6.4%）、或要求 `ledger_people`（少一个 free 命中面）。
- 代价：会压缩「合理善良+会算账」的容错；本轮 7 条路径的 water=55 不受影响，但 `mixed`/`security` 的 common 命中会明显变少。
- 另一个原因：random 也会抽到 `tide_covenant`（1/3）并且其他带都还不错（均值 汐 89.3、望 82.2）——数值面板整体偏「宽容」，这是内容数值的基线，不宜只靠阈值继续硬压。

### 6.3 `water` 是一票否决的悬崖
- common 要求 water ≥38，而 together 的井线是 `<30`。water 31–37 且人心暖 → 既不够 common、也不够 together → 直接 `warm-afterglow`（#7 路径就是 water 31）。
- 语义上「吃紧但不致命 → 余温」说得通；但如果希望更多「相拥过冬」，可把 `togetherWinter.waterBelow` 30→36（会显著增加 together 占比，约 +20pp，需重跑）。当前保留 30，避免 together 成为默认。
- 同理：`commonTide` 的 `food/jobs/debt/prices/standing` 与 `togetherWinter` 的 material 条件不是同一套阈值（例如 food 30–39、jobs 40–49、debt 76–84 的「差一口气」会落余温而不是相拥过冬）——这是有意的，但读表时不要误以为两者互补。

### 6.4 `debt ≥ 86` 仅由一条精确路径触发
- 终局 debt 上限 86 是一串「唯一最优」选择的结果（e02 small_first、e03 saved、e10 pledge、e11 people、e12 vote/hold_home，且全程不能去 market）。
- 已用「只由 debt 触发」的路径证明可达。若之后 events 的 debt 数值变动，`debt ≥ 86` 需重审。

### 6.5 数值顶到 0/100 的饱和与截断
- 新结算下强 care/强放任会把 trust/burnout 推到 100/0 或 0/100（例如 silent 路径 汐 5 / 疲 90，common 路径 汐 97）；`applyDeltaMaps`/`applyStat` 按实际触界值记录 `changes`（可能小于选项名义值），`detail` 会标「触界」。
- 夜账 `entries` 的 10 条上限在多数旬会触顶；被截的指标（多为 jobs/standing/部分五方）只在 `changes` / `before→after` 里。UI 若要做「这一旬为什么变了」的完整列表，建议用 `journal.changes` 或比较 `before/after`，不要只读 `entries`。

### 6.6 `hydrateRun` 的边界
- 它是「严格校验型」：版本、范围、phase 不变量、history、lastNight、endingId 重算都会校验；可选字段（playerName/flags/clues/journal/visits）缺失会补默认（`lastNight` 只有 turn1 允许缺）。
- 已知不校验：`journal` 里除 night 外的 `changes` 是否与数值一致、`visits` 是否与 journal 对得上（二者只影响回执进度/展示，不参与判定）。`lastNight.before` 的校验依赖 journal 的 night 条目：如果档案被删掉 journal（可选字段）再改 before，无法发现——这是有意的兼容取舍。
- `endingId` 由 `resolveEnding` 重算校验；若之后又改 `ending.js` 阈值，旧存档会因「重算不符」被 hydrate 拒绝（这是有意行为，会要求玩家重开/清档）。

### 6.7 主题策略是启发式，不是最优/唯一
- `THEME_STRATEGIES` 的权重、`noise=4`、seeds 是人为选择的：换权重或噪声，分布会变（§4 只代表这套设定）。`hardline`/`indulgent` 是为覆盖偏科结局额外加的两支「补充策略」，不在题设的 six 之内。
- 结论（「care→together-winter」「economy→silent-well」「hardline→salt-war」）应作为「平衡读数」，不是对玩家行为的预测。

### 6.8 其它小事
- `settleTurn` 里 `next.endingTurn = state.turn` 写了两次（等价重复，无害，未改）。
- `ENDING_THRESHOLDS` 被多处注释引用；`tests/sim.test.mjs` 有断言 `saltWar.border===62`、`ochreCrash.prices===154`、`silentWell.burnout===66`、`hardShore.trustBelow===56`，改阈值时请同步测试与本文档 §2。
- 若要继续收紧 common：优先动 water→40 / 要求 `ledger_people`；不要动 `trust`/`standing`（random 天然很高，没区分度）。
