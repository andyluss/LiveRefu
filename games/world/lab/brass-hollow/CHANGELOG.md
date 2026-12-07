# BRASS HOLLOW · 变更日志

> 独立项目日志，记录 `games/world/lab/brass-hollow/` 的生产模拟实验。
> 遵循工作区 [R05 变更日志约定](../../../../rules/R05-changelog.md)。

## [0.2.0] - 2026-12-07 13:36

### 新增

- 6 名个体工人：专长、技能、疲劳、休息与轮换。
- 第二个 Zone：公司塔、合同室、回程升降梯、经理郝尔、保底合同任务。
- 生产结算迁移到内容 ScriptHost `scripts/brass.js`：读取 ctx.stocks/ctx.systems，返回库存与派系命令。
- 2D 蒸汽朋克生产模拟：8 个设施、4 个 NPC、3 个派系、5 个任务、12 天冬约。
- RefuWorld L0–L5 接入：地图/移动、库存、日程、对话/任务、派系 trust、L5 电力/水/政策、ScriptHost 生产。
- 内容定义 `stocks` 与 `adjust_stock` 命令：煤/铁/谷物/面粉/货箱/工具/零件/药/票据/水/蒸汽/照护/磨损。
- 生产链：煤→蒸汽/铸铁→货箱→票据；谷物→面粉→食堂；零件→工具→维修。
- 每日消耗、短缺、磨损、事件、政策（公司/行会/公共食堂）。
- 每日自动存档 + 手动保存 + 继续游戏；跨 Zone 存档。
- 真实浏览器 12 天 playthrough 测试。

### 验证

- `node lab/brass-hollow/test/static.test.mjs` PASS。
- `node lab/brass-hollow/test/game.test.cjs` PASS。
- `worldc content-test --pack lab/brass-hollow/content` PASS。
- `web/test_browser_runtime.mjs` BRASS PASS。
- `web/test_brass_playthrough.mjs` 12 天 + 存档继续 PASS。

## [0.1.0] - 2026-12-07 13:25

### 新增

- 2D 蒸汽朋克生产模拟：8 个设施、3 个 NPC、3 个派系、4 个任务、12 天冬约。
- RefuWorld L0–L5 接入：地图/移动、库存、日程、对话/任务、派系 trust、L5 电力/水/政策。
- 内容定义 `stocks` 与 `adjust_stock` 命令：煤/铁/谷物/面粉/货箱/工具/零件/药/票据/水/蒸汽/照护/磨损。
- 生产链：煤→蒸汽/铸铁→货箱→票据；谷物→面粉→食堂；零件→工具→维修。
- 每日消耗、短缺、磨损、事件、政策（公司/行会/公共食堂）。
- 每日自动存档 + 手动保存 + 继续游戏。
- 真实浏览器 12 天 playthrough 测试。

### 验证

- `node lab/brass-hollow/test/static.test.mjs` PASS。
- `node lab/brass-hollow/test/game.test.cjs` PASS。
- `worldc content-test --pack lab/brass-hollow/content` PASS。
- `web/test_browser_runtime.mjs` BRASS PASS。
- `web/test_brass_playthrough.mjs` 12 天 + 存档继续 PASS。
