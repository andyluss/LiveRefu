# ORBITAL COMMONS · 变更日志

> 独立项目日志，记录 `games/world/lab/orbital-commons/` 的玩法、内容、UI 与验收。
> 2026-11-29 从 [`games/world/CHANGELOG.md`](../../CHANGELOG.md) 迁移项目相关条目；此后项目变更只写本文件。
> 遵循工作区 [R05 变更日志约定](../../../../rules/R05-changelog.md)。

## [0.1.0] - 2026-11-29 14:15

### 新增

- **Web 收尾验收**：新增真实浏览器 playthrough（开局政策→结局→下一周期→刷新/继续）、移动端 390×844 无横向溢出检查；开始/结算政策联动、焦点可见、toast aria-live。
- **多 metric source**：source_registry 支持 metrics 数组（metric+weight）与 scale。
- **开局政策联动**：上次选择/legacy 推荐写入 next-policy，开局下拉默认读取。
- **线路 kW 测量/拥塞**：每 60 tick 从 dispatch_usage 计算 kW；≥80% 容量标记 congested，损耗升至 12%，UI 显示 CONGESTED。
- **source 注册表**：`ending.source_registry` 把自定义 source 映射到 metrics+scale，公式项可引用。
- **开局预设政策**：开始页 select 选择新周期初始政策；静默设置，不触发签署。
- **网络 kW 动画**：资源网络按 dispatch_usage/最近转移计算实际 kW，并据此调整流动点速度与标签。
- **公式项内容化**：`ending.formula` 支持 policy_weight/civic/avg_trust/avg_pressure/crisis/power/water/manual/repair/metric 项与权重。
- **玩家选择下一周期政策**：结算页 select 决定 `set_initial_policy`，档位只修正派系 trust。
- **网络流向动画**：`resource_transferred` 触发 Zone Grid Network 连线流动点动画。
- **政策权重内容化**：WorldDef 增加 `ending.policy_weights/grades`；核心读取内容表计算结局。
- **跨周期初始政策/派系**：按结局档位设置下一周期初始政策与 trust 修正，`set_initial_policy` 不触发签署。
- **资源网络可视化**：右侧 Zone Grid Network 展示各 Zone 电池/水/压力与联络线状态。
- **核心结局快照**：World 计算 `EndingSnapshot { score_milli, grade }` 并写入 Snapshot；前端优先读取核心结局，存档/legacy 同步。
- **结局评分**：政策权重、civic、平均派系 trust、区域压力与危机共同计算评分；结局分典范/稳定/维持/失衡四档，标题、文案与 legacy 同步记录。
- **分档大会/政策权重/跨周期资源**：大会按 dispatch/repair 次数分 1–3 档提升 trust；结局显示互助权重；下一周期按危机或平均压力系数继承局部电池/水。
- **调度/抢修进入结局权重**：World 增加 metrics；调度/抢修写 civic flags；派系大会按互助记录提升 trust；结局标题/文案显示互助环带与调度/抢修次数。
- **联络线抢修**：`repair_grid_link` 命令；消耗当前 Zone 2 kWh、提升机务 trust、立即恢复故障线路；UI 提供抢修按钮。
- **联络线故障/降级**：每 1800 tick 轮换一条 Zone 联络线故障 300 tick；故障期间调度拒绝、容量降为 50%；UI 显示 OFFLINE/降级。
- **调度线路容量**：每对 Zone/资源每 600 tick 限电力 10 kWh、水 4 m³；超限拒绝；`resource_transferred` 带 capacity/remaining，UI 显示剩余额度。
- **调度纳入 L4**：commons 自动互济按资源类型提升公共/码头/机务/水培派系 trust；`resource_transferred.factions` 进入事件/UI；手动调度不刷信任。
- **跨 Zone 资源调度**：新增 `transfer_resource` 命令与审计按钮；commons 政策每 600 tick 自动互济，电力/水转移带 5% 损耗；事件 `resource_transferred` 支持 UI/存档。
- **每 Zone 独立资源/局部电网**：ZoneDef 增加可选 `local_grid`（电池/水/光伏/风电/基础负载）；World 每 tick 更新、存档持久化；压力优先从当前 Zone 局部电网计算。
- **压力事件反向影响**：`zone_pressure` 跨阈值后写入 ZoneCondition；brownout/vent/ration/repair 覆盖 NPC behavior，brownout/vent 临时关闭压力敏感泄放阀；事件 300 tick 后过期。
- **非活动 Zone 资源压力**：新增 `zone_pressure` 快照/事件，由电池/水短缺累积 0–100；跨阈值发 `zone_pressure`，每 600 tick 发 `zone_event`；UI 显示当前区域压力。
- **非活动 Zone 低频推进**：缓存 Zone 每 60 tick 更新 NPC 日程/behavior 与粗略位置；全局 L5 资源继续每 tick 演化；返回活动 Zone 时恢复碰撞/路径。
- **每 Zone 实体持久化**：World 增加 inactive `zone_entities` 缓存并进入 Snapshot；跨区返回恢复 actor/道具/门状态，已拾取道具不重生；存档恢复全部 Zone 缓存。
- **第二 Zone / 跨区通行**：新增 `zone.orbital.lower`、气闸/回程梯、`EnterZone` 动作与命令、Toma/中继电池支线；World 切换 zone 时重建 bounds/nav/实体，存档恢复 zone 几何。
- **日程冲突 × 支线**：L2 在两名 NPC 同时占用同一目标区域时发出 `schedule_conflict`；环带公社新增「班次撞车」支线与议事终端调解，冲突/调解改变派系 trust。
- **ORBITAL COMMONS 存档/跨周期**：wasm `save_state/load_state`、localStorage 自动/手动存档、继续游戏、下一周期继承派系 trust；读档后通过 `orbital.resume` 重建故障定时器。
- **故障链 × L4 联动**：新增 `AdjustFactionTrust` 命令；故障/修复/危机/政策由 ScriptHost 改变派系 trust，UI 与测试可见。
- **ORBITAL COMMONS 第二轮扩展**：新增三份协议台（公共/机务/水培）与支线、Rusk 日程、8 个交互设施；侧任务/故障/日程内容继续由内容包驱动。
- **ORBITAL COMMONS 内容扩展**：新增 Rusk/码头网络、货运舱单支线、审计印、冷却/继电故障控制台与定时故障链；追加 CITY PRESSURE 与侧任务面板，危机影响结局。
- **ORBITAL COMMONS · 环带公社**：新增 `lab/orbital-commons/` 2.5D 太空城叙事/系统模拟垂直切片；L0–L5 全栈、三派系、日程 NPC、政策与结局；含设计文档、内容包、wasm 端到端测试与 R-016 页面。
- **派系大会与双日程冲突**：20:00 两组日程冲突、21:00 派系大会；议事终端调解/召开，支线与派系 trust 联动。

### 修复

- **下一周期政策选择崩溃**：`const selected` 遮蔽全局 `selected`，点击「进入下一周期」抛 `Assignment to constant variable`；改名后恢复跨周期流程。

### 验证

- `run_m1.sh`：ORBITAL static/wasm/factions/save/resume/zone/inactive/pressure/condition/grid/transfer/link/ending 全 PASS。
- 内容测试：`long_night_vertical_slice`、`fault_chain`、`accords_side_quest`、`schedule_conflict`、`faction_assembly` 全 PASS。
- `web/test_orbital_playthrough.mjs`：开局政策 → 结局 → 下一周期 → 刷新/继续 PASS。
- M2 `godot/test.sh` PASS；R-016 22 页 PASS；浏览器 runtime PASS。

## 历史说明

- 初始垂直切片、内容扩展、故障链、第二 Zone、资源网络与 Web 收尾条目均从世界日志迁移而来。
- 世界日志只保留内核/工具变更与项目日志入口；本文件不重复记录内核通用能力。
