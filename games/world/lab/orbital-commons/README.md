# ORBITAL COMMONS · 环带公社

![ORBITAL COMMONS](screenshot.png)

一座失电轨道城的 **2.5D 叙事 + 系统模拟** 垂直切片。你是外部审计员，要在长夜里恢复电力与水、听三个派系说话，并签署下一周期的公民指令。

- 引擎：RefuWorld **L0–L5** 全栈
- 表现：Canvas 2D 等距渲染，无外部美术/模型依赖
- 入口：[`index.html`](index.html)
- 设计文档：[`docs/GAME_DESIGN.md`](docs/GAME_DESIGN.md)

## 运行

```bash
cd games/world
node tools/serve-web.mjs --port 8787
# http://127.0.0.1:8787/lab/orbital-commons/
```

不能直接双击打开：ES modules / wasm 需要 HTTP(S)。

## 玩法

- WASD / 方向键移动，点击地面寻路；
- 点击人物或设施选中，右侧执行交谈 / 调查 / 拾取 / 支持 / 质询；
- 与 Mara、Ivo、Sana、Rusk 交谈，恢复电力与水循环；
- 在议事终端选择政策：均衡 / 公共 / 水培 / 算力 / 市场；
- 时间加速：×1 / ×60 / ×300；
- 自动/手动存档到 localStorage；开始页可继续存档；
- 结局后可进入下一周期，继承派系信任；
- 一轮 6 小时，政策决定结局；R 重开，Space 暂停。

## 六层使用

| 层 | 用法 |
| --- | --- |
| L0 | 2.5D 移动、碰撞、点击寻路 |
| L1 | 距离门槛、设施调查、审计印、交谈 |
| L2 | 5 个 NPC 的日程、冲突与换班 |
| L3 | 主线任务、分支对话、规则、政策结局 ScriptHost |
| L4 | 三派系、关系、声望、支持/质询 |
| L5 | 电池、水、AI 负载、城市政策 |

## 构建与测试

```bash
./lab/orbital-commons/build.sh
node lab/orbital-commons/test/static.test.mjs
node lab/orbital-commons/test/game.test.cjs
node web/test_orbital_playthrough.mjs   # 真实浏览器：开局政策→结局→下一周期→读档
```

内容包源：`lab/orbital-commons/content/`  
构建产物：`lab/orbital-commons/pack.data`

## 当前范围

这是垂直切片：

- 2 个 Zone（环带 / 下层脊环）、5 个 NPC、10 个交互设施、1 条主线 + 5 条支线；
- 每 Zone 实体持久化：离开/返回不重生已拾取道具；
- 非活动 Zone 每 60 tick 推进 NPC 日程/behavior/粗略位置；L5 资源全局继续演化；
- 每 Zone 独立 local_grid（电池/水/局部负载），上层与下层各有资源；
- 输电/输水调度：手动按钮，commons 政策下每 600 tick 自动互济（5% 损耗）；
- 自动互济会同步提升公共/码头/机务/水培等派系 trust；手动调度不刷信任；
- 每对 Zone 每 600 tick 线路容量：电力 10 kWh、水 4 m³，UI 显示剩余额度；
- 每 1800 tick 轮换一条联络线故障 300 tick，期间调度被拒绝、容量降级；
- 可在本区抢修故障线路，消耗 2 kWh 并提升机务 trust；
- 调度/抢修会写入 civic flags 与 metrics；派系大会按调度/抢修次数分档加权。
- 政策权重/分级阈值来自内容 `world.ending`；核心计算评分并写入 Snapshot，前端读取 `state.ending`。
- 结局公式项来自 `world.ending.formula`；自定义 source 可组合多个 metrics 并乘 scale。
- 开局前/结算页都可选择初始政策；开局默认读取上次推荐/选择。
- 下一周期按结局档位修正派系 trust 与资源压力。
- 右侧新增 Zone Grid Network，显示两个 Zone 的电池/水/压力与联络线状态；调度时连线按持续测量的 kW 加速流动点；≥80% 容量显示 CONGESTED 并提高损耗。
- 进入下一周期时，上一周期局部资源按危机/压力系数继承。
- 非活动 Zone 压力从本地电池/水短缺累积，跨阈值发 `zone_pressure`/`zone_event`；
- 压力事件会覆盖 NPC behavior（shelter/ration/repair）并临时关闭压力敏感设施（泄放阀）。
- 定时故障链（冷却回路 / 信号继电）与城市压力面板；
- 20:00 两组日程冲突：玛拉/伊沃、Rusk/Sana；议事环可调解；
- 下层脊环：气闸进入、回程梯返回、Toma 与中继电池；
- 21:00 派系大会：议事终端召开，影响派系 trust；
- 故障/修复/危机/政策会即时改变 L4 派系 trust；
- 5 种政策、5 种结局；
- 不做战斗、建造、存档槽 UI、Godot 版。

后续里程碑见设计文档第十四节。

## 项目记录

- [变更日志](CHANGELOG.md)
- [待办](TODO.md)
