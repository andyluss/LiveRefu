# BRASS HOLLOW · 设计

## 一句话

用 RefuWorld 的 L0–L5 模拟一个**蒸汽朋克山谷的十二日生产危机**：工人、煤、铁、粮食、蒸汽、照护、维护和三方政治互相挤压。

## 为什么是蒸汽朋克

参考 [26 · 复古未来生产体系](../../docs/world-scale/26_复古未来世界的底层生产体系.md)：

- 煤能量密度高，但需要铁路/矿井/锅炉；
- 铁/钢/工具受限于冶炼与运输；
- 食物剩余决定城市能否维持脱产者；
- 维护技能（锅炉工/机修）决定系统寿命；
- 帝国/公司/工会构成不同秩序。

因此游戏的核心不是“升级科技”，而是**在固定能量与材料约束下分配劳动**。

## 世界结构

- 一个 Zone：黄铜谷；
- 2 个 Zone：黄铜谷 + 公司塔；
- 8 个生产设施 + 公司合同室/回程梯；
- 4 个 NPC：工头、工程师、厨娘、公司经理；
- 6 名有专长/技能/疲劳的工人；
- 3 个派系：Company / Guild / Commons；
- 12 天；
- 1 条主任务 + 3 条支线；
- 1 套 L5 城镇电力/水塔 + 天气 + 政策。

## 设计目标

1. 让玩家感到“每个选择都有代价”；
2. 不靠战斗/暴富解决；
3. 生产链可解释；
4. 失败有信息，不是纯惩罚；
5. 能用 RefuWorld 内容包复现。

## 核心张力

```text
产量 vs 照护
煤 vs 水
维护 vs 当期产出
公司信任 vs 行会/食堂信任
当期生存 vs 第 12 天结算
```

## 玩家角色

外部生产审计员：

- 没有无限资金；
- 不能直接替工人工作；
- 可以分配劳动、交易、谈判、调整政策；
- 必须解释自己的取舍。

## 工人模型

每名工人用 stocks 键保存：

```text
crew.<id>.specialty  专长设施代码
crew.<id>.skill      0–10
crew.<id>.fatigue    0–10
crew.<id>.assigned   当前设施代码（0=休息）
```

ScriptHost 按专长/技能/疲劳计算效率；连续工作加疲劳，休息减疲劳；专长工作提升技能。这样“人”不是抽象劳动力，但也不需要为每个工人建独立 ECS 实体。

## 第二个 Zone

公司塔：

- `zone.brass.tower`；
- 公司合同室、回程升降梯、经理郝尔；
- 合同室：8 货箱换 30 票据，公司 +4 / Commons -2；
- 通过 `enter_zone` 往返，存档保存当前 Zone 与局部实体。

## 生产链

```text
煤 → 锅炉蒸汽 → 城镇供暖/健康
煤 + 铁 → 铸铁厂 → 货箱 → 铁路 → 票据
谷物 → 磨坊 → 面粉 → 食堂 → 士气
零件 → 工坊 → 工具/维修 → 锅炉磨损
票据 → 煤/水/药
```

## 失败/结局

- S：山谷自己点了灯；
- A：十二日之后仍有蒸汽；
- B：铁路留下了一条支线；
- C：冬天把账本合上了。

没有“Game Over”弹窗；结算是账本与人的状态。

## RefuWorld 映射

| 层 | 内容 |
| --- | --- |
| L0 | 地图、移动、点击、设施/人物 |
| L1 | 设施交互、库存/物品、存档 |
| L2 | NPC 日程与行为 |
| L3 | 任务、对话、每日事件、ScriptHost 可用 |
| L4 | 派系、关系、信任 |
| L5 | 电力/水、天气、政策 |

## 内容包

`content/` 是唯一事实源：

```text
world/brass.world.json   世界、派系、L5、初始库存
world/zones/brass.zone.json
world/actors/*.actor.json
world/props/*.prop.json
schedules/*.schedule.json
dialogue/*.dlg.json
quests/*.quest.json
rules/*.rule.json
loc/zh-CN.json
tests/*.test.json
```

`pack.data` 由 `build.sh` 生成，不手改。

生产结算在 `content/scripts/brass.js`：

```text
JS emit("brass.day.resolve")
→ ScriptHost 读 ctx.stocks / ctx.systems
→ 返回 adjust_stock / adjust_faction_trust
→ 核心应用
```

## 后续可扩展

- 第二个 Zone：铁路另一端/公司塔；
- 工人个体化（健康/技能/家庭）；
- 季节与多年存档；
- 更复杂的外部市场/合同；
- 蒸汽朋克 L0–L3 事件链；
- Godot 适配器；
- 用 WorldScale L1–L3 做政策/供应链预测。
