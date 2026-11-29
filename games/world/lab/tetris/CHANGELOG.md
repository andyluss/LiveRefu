# NEON DRIFT · 变更日志

> 独立项目日志，记录 `games/world/lab/tetris/` 的独立版、RefuWorld 变体与 Godot 版。
> 2026-11-29 从 [`games/world/CHANGELOG.md`](../../CHANGELOG.md) 迁移项目相关条目；此后项目变更只写本文件。
> 遵循工作区 [R05 变更日志约定](../../../../rules/R05-changelog.md)。

## [0.1.0] - 2026-11-29 14:15

### 新增

- **Lab · Godot 落块版**：`lab/tetris/godot/` 使用同一 `lab.tetris` 包与落块规则，通过 `world_godot` GDExtension 接入 L0/L3/L5；新增 `command_json` 通用命令入口；Godot 4.7 Control 三栏 UI、键盘操作、任务/能源面板、构建与 headless 测试。
- **Lab · RefuWorld 落块变体**：`lab/tetris/refuworld.html` 复用 NEON DRIFT 玩法，通过 `refuworld-bridge.mjs` 接入 L0 固定 tick、L3 公共任务、L5 光伏/风电/电池/负载/天气；不硬塞 L1/L2/L4；`data/lab.tetris` 生成独立 `refuworld.pack.data`。
- **Lab · NEON DRIFT 方块坠落**：`lab/tetris/` 完整可发布落块游戏；Canvas 2D、7-bag、SRS 踢墙、Hold/Next/Ghost、Lock Delay、T-Spin、Combo/B2B、等级/重力、最高分；WebAudio 合成音效、触屏、R-016 三态、PWA 离线；10 条逻辑测试与静态契约。

### 验证

- 落块逻辑/静态契约测试见 `lab/tetris/test/`；RefuWorld 版接入 L0/L3/L5。
- Godot 版使用同一 `lab.tetris` 包与 GDExtension，构建/headless 测试见 `godot/`。

## 历史说明

- 独立版、RefuWorld 变体与 Godot 版均由世界日志迁移而来；世界日志只保留内核/工具变更与项目日志入口。
