# 《赤蕤 · 野潮》数值与平衡手记

> 所有数字与判定以源码为准：`src/sim/model.js`（初始值）、`src/sim/engine.js`（送达 / 夜结 / 潮议）、`src/sim/ending.js`（落潮阈值）、`src/content/jobs.js`（14 封信）、`src/content/councils.js`（7 夜 × 3 选）。本文档与代码同步；改动请跑 `npm test` + `npm run playtest` + `npm run check`。

## 1. 读数与初始状态

| 读数 | 初始 | 危险 / 转折阈值 | 作用 |
| --- | ---: | --- | --- |
| 冠林 canopy | 46 | <36 加速崩坏；≥58 开始回青；≤31 黑潮没冠 | 黑脉病、树冠丰歉 |
| 潮境 tide | 42 | <34 加速崩坏；≥56 回青；≤28 黑潮没冠 | 赤潮、潮贝与渔获 |
| 淡泉 water | 48 | <40 拖累树与粮 | 潮眼井、淡水 |
| 粮火 food | 50 | <36 激起怨与裂痕 | 吃饭与稳定 |
| 公义 equity | 34 | <32 泥脚拦路；≥58 泥脚上树条件之一 | 树份、席位、赤茴构陷 |
| 裂痕 war | 38 | ≥48 每晚额外 +3；≥60 夜袭；≥72 剪枝之夜 | 战争与和平 |
| 风誉 fame | 18 | — | 跑潮人信用；部分结算与 UI |
| 根庭 | 46 | — | root |
| 泥脚会 | 42 | — | mud |
| 渡巢 | 46 | — | nest |
| 铁爪营 | 16 | — | claw |
| 望乡所 | 40 | — | archive |

全部读数与信任钳制在 0–100。初始状态由 `createState()` 生成；`validateState()` 检查 day / 读数 / 信任 / flags。

## 2. 送达与潮评

- `computeGrade(result, job)`：
  - **S**：用时 ≤ `par * 0.85`，且落水 ≤ 1，且潮露 ≥ 3；
  - **A**：用时 ≤ `par`；
  - **B**：用时 ≤ `min(limit, par * 1.45)`；
  - **C**：其余（仍在潮限内）。
- 14 封信的 `par` 按路线设定：绛冠 35–36s、盐镜 38–40s、沉湾 38–40s；`limit` 统一 **120s**。设计依据：`check-routes` 自动引路（最优连跳）约 16.8 / 17.3 / 18.2s，所以人类玩家正常跑约 25–45s；S 需要熟练且拾 ≥3 露；A 是「跑得不错」；B 允许慢慢来。
- 送达结算（`completeDelivery`）：
  - 基础 = `job.effects`（见 §3 表） + 评级加成：S 风誉 +6、委托方信任 +2；A +3 / +1；B +1 / 0；C 0 / −1。
  - 潮露：每 2 滴 +1 风誉，最多 +3；首次听到的回声每枚 +1 风誉，最多 +2（共 3 枚）；`state.dew` 累加、`state.echoes` 去重。
  - 送达后 `phase = council`，`chosenJobId` 记录；进入夜晚潮议。
- 弃信（`abandonDelivery`）：风誉 −4、裂痕 +1、委托方信任 −2；`phase = council`，历史记 `abandon`。不会阻断后续。
- 潮露只在前一次路线里累计显示；不作货币消费，只影响风誉与报告。水 / 粮 / 公义等影响通过信约基础效果进入。

## 3. 14 封信约（14 jobs）

每日两封，路线不同；`effects` 为送达且 A 级时的基础效果（S/A/B/C 另加）。`client` 是获得信任加成的委托方。

| 日 | 信约 | 路线 | 发 → 收 | par | 基础效果（概览） | client | flags |
| ---: | --- | --- | --- | ---: | --- | --- | --- |
| 1 | `d1_cure` 第一罐愈脉菌 | 绛冠 | 望乡所 → 育树台 | 36 | 冠林+5 淡泉+1 粮火+1；望乡+3 根庭−1 | 望乡 | cure_trial |
| 1 | `d1_water` 潮眼水契 | 盐镜 | 泥脚滩 → 渡巢 | 39 | 淡泉+2 公义+4；泥脚+3 渡巢+2 根庭−2 | 泥脚 | water_deal |
| 2 | `d2_sluice` 开闸的价钱 | 盐镜 | 烛冠砦 → 渡巢 | 38 | 潮境+3 淡泉+2 公义−1；根庭+2 渡巢+1 泥脚−2 | 根庭 | sluice_offer |
| 2 | `d2_rash` 一罐锈水 | 沉湾 | 渡巢 → 望乡所 | 40 | 潮境+3 公义+2；渡巢+2 望乡+2 泥脚+1 | 渡巢 | antitoxin |
| 3 | `d3_dose` 半罐清潮菌 | 盐镜 | 泥脚滩 → 渡巢 | 38 | 公义+3 粮火+1 淡泉+1；泥脚+3 望乡+1 根庭−1 | 泥脚 | — |
| 3 | `d3_filter` 泥脚滤根 | 沉湾 | 渡巢 → 望乡所 | 39 | 潮境+3 淡泉+2 粮火+1；渡巢+2 泥脚+1 望乡+2 | 渡巢 | filter_run |
| 4 | `d4_ledger` 赤茴的斤两 | 盐镜 | 望乡所 → 渡巢 | 38 | 公义+4 裂痕−1；泥脚+2 渡巢+1 根庭−2 | 望乡 | fennel_ledger |
| 4 | `d4_white` 断脊的白羽 | 绛冠 | 断脊 → 育树台 | 36 | 裂痕−3 公义+2；铁爪+4 根庭−2 望乡+1 | 铁爪 | white_feather |
| 5 | `d5_seed` 愈脉种 | 绛冠 | 回苔台 → 育树台 | 35 | 冠林+6 淡泉+1 粮火+1；望乡+2 根庭+1 泥脚+1 | 望乡 | seed_bank, cure_delivered |
| 5 | `d5_gate` 开盐镜水门 | 盐镜 | 烛冠砦 → 渡巢 | 39 | 潮境+6 淡泉+1 粮火−2 公义−3；渡巢+3 根庭+2 泥脚−4 | 根庭 | sluice_opened |
| 6 | `d6_truth` 潮眼旧账 | 绛冠 | 泥脚滩 → 烛冠砦 | 36 | 公义+4 淡泉+2 裂痕−1；泥脚+3 望乡+1 根庭−1 | 泥脚 | truth_carried, petition_sent |
| 6 | `d6_oldname` 断脊的旧账 | 沉湾 | 断脊 → 望乡所 | 40 | 公义+4 淡泉+1 裂痕−1；铁爪+3 望乡+2 根庭−2 | 铁爪 | ledger_open |
| 7 | `d7_accord` 共根新约 | 绛冠 | 烛冠砦 → 育树台 | 35 | 公义+5 淡泉+2 裂痕−2；根庭+1 泥脚+3 渡巢+1 望乡+1 | 根庭 | accord |
| 7 | `d7_lastseed` 最后一盏种灯 | 沉湾 | 育树台 → 望乡所 | 39 | 冠林+4 粮火+2 公义+1；望乡+3 泥脚+2 根庭+1 | 望乡 | last_seed |

（完整文本与 `tags` 见 `src/content/jobs.js`；上表数值为脚本读取校验过的概览。）

## 4. 七夜潮议

每晚 3 选 1；每项有 `label / hint / cost / effects / result / tone`；`soft`（向弱）、`hard`（向序）、`cunning`（问底）。`effects` 同时包含读数、五方信任与旗标。完整文本在 `src/content/councils.js`；21 个选项均已校验：每项至少影响 2 个读数 + 1 个信任或旗标，无严格占优。

要点：
- **第 1 夜 偷灯果的猞仔**：护下孩子（公义↑、渡巢↑、根庭↓、裂痕+2、粮−1）、照旧例游树（根庭↑、渡巢↓、公义↓、冠林+2）、当众问赤茴（公义↑、裂痕+3、根庭↓、渡巢↑、泥脚↑，`fennel_ledger`）。
- **第 2 夜 先浇谁的田**：泥脚先（公义↑、粮↑、裂痕+2、泥脚↑）、渡巢按约（潮境↑、渡巢↑、泥脚↓）、开闸换水（潮境+6、公义−4、泥脚↓、`sluice_opened`）。
- **第 3 夜 红痒的孩子**：先给泥脚（公义↑、泥脚↑、渡巢↓）、先给渡巢（潮境↑、渡巢↑、泥脚↓）、两边各半（公义+3、裂痕−1、声望+1、`antitoxin_shared`）。
- **第 4 夜 断脊的鼓**：先报守枝队（根庭↑、铁爪↓、裂痕−3）、上断脊劝（裂痕−4、铁爪↑、`ironclaw_deal`）、摊开账本（公义↑、裂痕−2、`truth_told`、`fennel_ledger`）。
- **第 5 夜 烧不烧病树**：划火隔离（冠林+3、粮+2、公义−3）、给大烛试菌（冠林+6、淡泉−3、粮−2、望乡↑、`cure_delivered`）、砍病枝换粮（粮+5、冠林−5、公义+3、泥脚↑）。
- **第 6 夜 井底的旧账**：把账念完（公义+6、裂痕+2、泥脚↑、根庭↓、`ledger_open/petition_read/truth_told/mud_seat`）、只算水账（淡泉+3、公义+2、裂痕−2、根庭↑、`ledger_open`）、封回井底（淡泉+3、冠林+2、公义−5、根庭↑、泥脚↓）。
- **第 7 夜 潮水会记得**：三印共立新约（公义+7、裂痕−6、`accord/mud_seat`、根庭−2、泥脚+7、渡巢+5）、两印加补水（冠林+3、潮境+3、公义−1、根庭+5、渡巢+4、泥脚−5、`accord`）、把七封信读完（公义+5、声望+5、裂痕−3、`truth_told/petition_read`；无 `accord`）。

## 5. 入夜自动结算（`nightTick`）

按下列顺序逐步作用，每一步产生实际变化就显示在「入夜 · 潮势自己在走」列表里（UI 逐条可读）：

1. **黑脉**：冠林 −1；若冠林 <36 → 冠林 −2、粮 −1；否则若冠林 ≥58 → 冠林 +1。
2. **赤潮**：潮境 −1；若潮境 <34 → 潮境 −2、粮 −1；否则若潮境 ≥56 → 潮境 +1、粮 +1。
3. **潮眼**：淡泉 −1；若淡泉 <40 → 淡泉 −1、冠林 −1、粮 −1。
4. **旧约期限**：裂痕 +2；若裂痕 ≥48 → 裂痕 +3、粮 −1；若裂痕 ≥60 → 粮 −2、冠林 −1、潮境 −1、根庭/渡巢/泥脚信任各 −1；若裂痕 ≥72 → 粮 −2、公义 −1、裂痕 +2。
5. **饥与怨**：粮 <36 → 公义 −2、裂痕 +3；公义 <32 → 裂痕 +2、泥脚信任 −2。
6. **生机回流**：冠林 ≥56 且潮境 ≥50 → 淡泉 +1、粮 +1；冠林 ≥60 → 冠林 +1。
7. **潮平与人和**：裂痕 ≤34、公义 ≥42、粮 ≥44 → 裂痕 −1、根庭/渡巢信任 +1；公义 ≥52、粮 ≥46 → 泥脚/望乡信任 +1。
8. **烟火**：粮 >24 → 粮 −1。

设计效应：
- 不治时，冠林、潮境、淡泉、粮都在掉；裂痕自动爬向 48 后加速。到第 4–6 潮，坏选择会明显滚雪球。
- 正向也有通路：冠林/潮境够好 → 水粮回补；冠林 ≥60 连续回青；裂痕低 + 公义/粮够 → 刀回鞘、信任涨。好状态能自我维持，但前提是前几潮先投入。
- 阈值是「边」：冠林 58、潮境 56、裂痕 48/60、粮 36、公义 32 都是可记忆的关键点（图志 / 潮势详解里也有「线」的说明）。

## 6. 七种落潮（判定顺序）

`endingFor(state)` 按顺序：

1. **剪枝之夜 `war`**：`war >= 72`。
2. **黑潮没冠 `blacktide`**：`canopy <= 31` 或 `tide <= 28`。
3. **百根共潮 `confluence`**：`canopy >= 56 && tide >= 50 && food >= 42 && equity >= 46 && war <= 44 && trust.root >= 48 && trust.nest >= 52 && trust.mud >= 50 && hasFlag('accord')`。
4. **泥脚上树 `mudfoot`**：`equity >= 58 && trust.mud >= 62 && trust.root <= 42`。
5. **红冠余晖 `afterglow`**：`canopy >= 56 && tide >= 50`。
6. **铁枝停火 `ironbough`**：`war <= 46 && equity <= 50 && (canopy < 56 || tide < 50)`。
7. **余烬未冷 `embers`**：其余。

`endingDetails(state, id)` 会按旗标追加「后来，潮水记得这些」的细节：如 `mud_seat`、`sluice_opened`、`cure_delivered`、`child_shielded`、三枚回声等。

## 7. 七条可达路径（`scripts/playtest.mjs` 逐条断言）

以下每条：7 天；送达按 **A 级**（用时 = `par`）、**潮露 3**、每条路第一次走时拾其回声；然后选对应潮议选项。已由 `npm run playtest` 实跑确认（7/7）：

| 落潮 | 7 日信约 / 潮议（依次） |
| --- | --- |
| **百根共潮** | `d1_cure/d1_shelter` → `d2_rash/d2_nest_first` → `d3_dose/d3_half_half` → `d4_ledger/d4_report` → `d5_gate/d5_trial_mother` → `d6_truth/d6_water_only` → `d7_lastseed/d7_three_seals` |
| **红冠余晖** | `d1_cure/d1_shelter` → `d2_rash/d2_flush_gate` → `d3_filter/d3_half_half` → `d4_white/d4_report` → `d5_gate/d5_trial_mother` → `d6_oldname/d6_seal_back` → `d7_lastseed/d7_two_seals` |
| **余烬未冷** | `d1_water/d1_shame_walk` → `d2_rash/d2_flush_gate` → `d3_filter/d3_half_half` → `d4_ledger/d4_report` → `d5_seed/d5_trial_mother` → `d6_truth/d6_water_only` → `d7_lastseed/d7_three_seals` |
| **铁枝停火** | `d1_water/d1_shame_walk` → `d2_rash/d2_flush_gate` → `d3_dose/d3_half_half` → `d4_white/d4_ridge_talk` → `d5_seed/d5_trial_mother` → `d6_oldname/d6_water_only` → `d7_lastseed/d7_two_seals` |
| **泥脚上树** | `d1_water/d1_shelter` → `d2_rash/d2_mud_first` → `d3_dose/d3_half_half` → `d4_ledger/d4_ledger_expose` → `d5_seed/d5_cut_for_food` → `d6_oldname/d6_read_aloud` → `d7_accord/d7_three_seals` |
| **黑潮没冠** | `d1_water/d1_fennel_ask` → `d2_sluice/d2_mud_first` → `d3_dose/d3_mud_first` → `d4_ledger/d4_ledger_expose` → `d5_gate/d5_cut_for_food` → `d6_truth/d6_read_aloud` → `d7_accord/d7_read_letters` |
| **剪枝之夜** | `d1_cure/d1_shame_walk` → `d2_rash/d2_flush_gate` → `d3_filter/d3_mud_first` → `d4_white/d4_report` → `d5_seed/d5_trial_mother` → `d6_oldname/d6_read_aloud` → `d7_accord/d7_read_letters` |

> 注：百根共潮的路径里，第 2 日 `d2_nest_first` 表面偏向渡巢，但与 `d2_rash` 的潮境 + 渡巢信任一起，是这条较窄的均衡线的一部分；这也是它只在有意识均衡时出现的原因。

## 8. 随机策略基线（N=1200，种子 20261219）

`node scripts/playtest.mjs 1200`：等概率选每日信约 / 潮议，评级按 8% S、27% A、45% B、20% C 抽样，潮露随机 0–3。

| 落潮 | 局数 | 占比 |
| --- | ---: | ---: |
| 百根共潮 | 0 | 0.0% |
| 红冠余晖 | 28 | 2.3% |
| 余烬未冷 | 837 | 69.8% |
| 铁枝停火 | 14 | 1.2% |
| 泥脚上树 | 195 | 16.3% |
| 黑潮没冠 | 21 | 1.8% |
| 剪枝之夜 | 105 | 8.8% |

读法：
- 随机乱选最容易落在「余烬未冷」（默认吸收态），也可能因大量偏袒泥脚而走到「泥脚上树」，或把裂痕推过 72 落入「剪枝之夜」。
- 「百根共潮」需要同时守住生态 + 粮 + 公义 + 裂痕 + 三信任 + 新约；随机命中 0/1200。它是一条有意图的窄路，不是善良选项的自动奖励。
- 「黑潮没冠」「铁枝停火」「红冠余晖」在随机下较低，但都已被 §7 的可复现路径验证可达；继续玩 / 不同顺序会遇到的概率更高。
- 这不是「唯一正确答案」：七种落潮都写了完整正文与 6 条人物后日谈；任何一条都可作为这一季的结局。

## 9. 如何调参

1. 改 `src/content/jobs.js` / `councils.js` 的效果或 `src/sim/engine.js` 的 `nightTick`；
2. `npm test` 快速查数值与旗标约束；
3. `npm run playtest` 验证 7 路径是否仍成立，并看随机分布；
4. `npm run check` 查内容/文档一致性；必要时更新本文档 §3/§6/§7/§8 与 README 验证表；
5. `npm run qa` 确认真实 UI 流未被破坏（若改了阈值，QA 的「百根共潮」路径也要确认）。
