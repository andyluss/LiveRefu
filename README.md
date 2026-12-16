# LiveRefu — 复古未来（Retro-futurism）知识库与项目开发区

> 本工作区专注 **复古未来（Retro-futurism）相关项目的开发**：
> 一侧是题材研究的系统知识库（[`docs/`](docs/)），另一侧是**由项目方直接结合 AI 进行项目开发**的场所（规则 [`rules/`](rules/)、实验 [`lab/`](lab/)）。
> 曾用于"模拟人类组织/角色"的 AI 工作室已**搁置**，更名为 [`archive/studio001/`](archive/studio001/) 保留作历史资料（见下）。

## 〇、先看这里：你是哪种读者

根目录里既有**产品与题材**的内容，也有**工程与治理**的内容。不必都读——按你的角色挑：

| 你是 | 只需看这些 | **可以忽略**（技术面，由维护者/工具管） |
| --- | --- | --- |
| **只想先看整个工作区** | [`HUB.html`](HUB.html)（地图：知识库、游戏、产品、设计、规则、概念） | 各目录内部细节 |
| **产品 / 策划 / 非技术维护者** | [`docs/`](docs/README.md)（**题材知识库索引**，从这进去）、[`games/mainline/README.md`](games/mainline/README.md)（主线纲领：决策与讨论）、各项目自己的 `README.md`、根 [`CHANGELOG.md`](CHANGELOG.md)（改了什么） | `rules/`、`tech/`、`tools/`、`lab/`、`.github/`、`games/.godot-home/` |
| **参与某个具体项目** | 该项目的 `README.md` + `docs/`（如 [`games/future-debris/`](games/future-debris/README.md)） | 同上（除非该项目文档直接引用某条规则） |
| **想知道现在最该做什么** | [`TODO.md`](TODO.md)（跨项目顶级待办、等待拍板、状态） | 各项目内部 `docs/` 与 TODO |
| **只想快速看设计系统** | [`design/GUIDE.html`](design/GUIDE.html)（设计系统本身）/ [`design/HUB.html`](design/HUB.html)（项目状态） | [`design/README.md`](design/README.md) |
| **开发 / 维护者 / 与 AI 协作** | [`rules/`](rules/README.md)（**规则的权威**）、[`AGENTS.md`](AGENTS.md)（AI 提交回报硬规范）、[`tech/`](tech/README.md)（技术详解）、[`tools/`](tools/)（检查器）、[`.github/workflows/`](.github/workflows/verify.yml)（CI） | —— |

> **AI 代理**：开始前先读 [`AGENTS.md`](AGENTS.md)——每次有提交，回答最开头必须列提交表（SHA / 消息 / 时间 / 分支 / 推送）。

> **为什么这样分**：根目录**不追求"条目最少"**，而是**"每类人都能一眼找到自己的入口、并知道哪些与自己无关"**。
> 把技术目录藏起来反而会让人找不到规则；所以做法是**导览**而不是隐藏。
> 新增根级目录前请先读 [M1 文件组织方式](rules/meta/M1-file-organization.md)（关注点优先、类型其次）。

## 一、工作区是什么

- **rules/**：规则目录。面向工作区整体的规则在此集中，分**具体规则**（R 系列，**已转正**，正文权威在此）与**元规则**（M 系列，整合自 lab，见 [`rules/meta/`](rules/meta/README.md)）。对应的 [`tech/`](tech/README.md) 文档为**技术详解 / 实施说明**（非规则权威）。
- **docs/**：题材研究知识库。以《复古未来主义论文集》为核心（21 篇总卷：理论地基、未来的考古、回收的未来、当代乡愁与多元、收束五段），并含蒸汽朋克、原子朋克、柴油朋克、赛博朋克、生物朋克等独立专题卷，以及塔防研究、软件生态与产品机会、星际争霸研究等专题卷，另含合订本（PDF/HTML）与再生脚本。
- ~~**studio/**：AI 开发角色的模拟工作场所~~ → **已搁置**：原"虚拟角色工作室"改为 [`archive/studio001/`](archive/studio001/README.md) **保留作历史资料**（角色身份卡与早期工作留痕），**不再使用/更新**。开发策略已转为**项目方直接结合 AI 开发**（不依赖虚拟角色分工）。
- **design/**：**项目设计系统（LRDS）**。**清澄为核**，一套语法、多种介质：品牌、语义 token、风格卡、组件契约、Web/Godot/App 介质包与验收闸门。**设计系统看 [`design/GUIDE.html`](design/GUIDE.html)，项目状态看 [`design/HUB.html`](design/HUB.html)，实验区看 [`design/lab/`](design/lab/README.md)**；说明见 [`design/README.md`](design/README.md)。
- **games/**：游戏项目区。每个游戏项目一个子目录（如 [`games/tomorrows-channel/`](games/tomorrows-channel/README.md)），内含项目 README、`CHANGELOG.md`（项目日志）与 `docs/`（按角色分目录的项目文档）；Godot 用户数据统一在 `games/.godot-home/`。
- **products/**：可发布产品区。与工作区内部项目/实验区分；当前有 [`products/life/apps/ledger/`](products/life/apps/ledger/README.md)（慢慢记 · 本地记账 + 自由职业扩展包；Life 八款生活应用）。
- **indie/**：独立项目区。存放与工作区主线无直接关联的**独立项目**，每个项目一个子目录、自成体系（见 [`indie/README.md`](indie/README.md)）。
- **lab/**：实验项目区。小范围探索新协作路径、新形式化方法等**实验项目**（见 [`lab/README.md`](lab/README.md)，其下 [`lab/formal-system/`](lab/formal-system/README.md) 为形式化协作实验基地），成熟后回流主项目。

> **约定豁免**：`indie/`（独立项目区）与 `lab/`（实验项目区）下的子目录**默认豁免 [`rules/`](rules/README.md) 中的全部根规则**——当前为 **R01 文档约定**、**R02 Git 与提交信息约定**、**R03 相对链接校验**、**R04 数据 schema 校验**、**R05 变更日志记录约定**，以及**元规则 M0–M3**（见 [`rules/meta/`](rules/meta/README.md)）——除非**特别约定**。各子项目/实验可自定约定；若需引用某条根规则，在该子项目 README 中写明即可。

## 二、目录导览

| 路径 | 内容 | 入口 |
| --- | --- | --- |
| [`HUB.html`](HUB.html) | **工作区总览**：六块地图、当前项目、知识库、概念原型与工作流 | [`HUB.html`](HUB.html) |
| [`ideas/`](ideas/README.md) | **人类手写的设计源**：原始想法、非目标、审美与方向判断；AI 默认只读；[`ideas/AI/`](ideas/AI/README.md) 为 AI 参考区 | [`ideas/README.md`](ideas/README.md) |
| [`rules/`](rules/README.md) | 规则目录：具体规则 R01–R05（**已转正**，权威）+ 元规则 M0–M3（`rules/meta/`，整合自 lab）；`tech/` 为技术详解 | [`rules/README.md`](rules/README.md) |
| [`design/`](design/README.md) | **项目设计系统（LRDS）**：**清澄为核**；GUIDE（设计系统）/ HUB（项目）/ lab（实验区）、三层 token、风格卡、组件契约、Web/Godot/App 介质包、验收闸门 | [`design/GUIDE.html`](design/GUIDE.html) ｜ [Lab](design/lab/README.md) |
| [`TODO.md`](TODO.md) | **工作区顶级待办**：P0/P1/P2、等待拍板、状态；只收跨项目/阻塞发布/需裁决项 | [`TODO.md`](TODO.md) |
| [`docs/`](docs/README.md) | **题材知识库（索引）**：四卷的知识库入口——复古未来主义论文集 + 塔防研究 + 软件生态与产品机会 + 星际争霸研究。**只指路、不重述卷内内容**（卷内清单见各卷卷首） | [`docs/README.md`](docs/README.md) |
| [`docs/retro-futurism/`](docs/retro-futurism/README.md) | 复古未来主义总卷：00—20 篇 + 千禧美学/原子朋克/太阳朋克/柴油朋克/生物朋克/蒸汽朋克/赛博朋克附录卷 + 合订本 | [`README.md`](docs/retro-futurism/README.md) |
| [`docs/retro-futurism/原朋克五卷残留/`](docs/retro-futurism/原朋克五卷残留/README.md) | 原 `docs/punks/` 五卷并入后的整合说明、合订本与总索引；正文见五个朋克附录 | [`原朋克五卷残留/README.md`](docs/retro-futurism/原朋克五卷残留/README.md) |
| [`games/refu-game-001/design/`](games/refu-game-001/design/README.md) | 卡片式塔防游戏策划卷（Refu Game 001）：决策记录 + 卡片规则系统 + 种族/战斗/关卡/移动端/成长/路线图 + 卡表与数值 + 故事 + 可视化 + 美术设定；其**可运行实现**见 [`games/refu-game-001/`](games/refu-game-001/README.md) | [`games/refu-game-001/design/README.md`](games/refu-game-001/design/README.md) |
| [`docs/software/`](docs/software/README.md) | 软件生态与产品机会：青橙/清澄适配的非游戏产品 + 13 篇软件生态文集 | [`docs/software/README.md`](docs/software/README.md) |
| [`docs/starcraft/`](docs/starcraft/README.md) | 星际争霸研究：三种族本体、内部分支与三角关系；设计、军事、政治、人物、文化、批评、作品史、附录与创作工具箱 | [`docs/starcraft/README.md`](docs/starcraft/README.md) |
| [`products/`](products/README.md) | 可发布产品区：当前有 [`products/life/apps/ledger/`](products/life/apps/ledger/README.md)（慢慢记 + Life 十六款生活应用） | [`products/README.md`](products/README.md) |
| [`games/`](games/README.md) | 游戏项目区：**LiveBay（当前主线）**、未来残片（历史主线候选）、Refu Game 001（第二轨）、明日频道；Godot 数据在 `games/.godot-home/` | [`games/README.md`](games/README.md) |
| [`games/mainline/`](games/mainline/README.md) | **主线纲领 · LiveBay**：记录当前主线、旧主线决策历史与更替理由；项目细节不复制 | [`games/mainline/README.md`](games/mainline/README.md) |
| [`games/livebay/`](games/livebay/README.md) | **当前主线游戏《逍遥湾》/ LiveBay**：NASApunk 岗位塔防 + 沉浸 + 放置；v0.1 可玩垂直切片（1 图 / 7 塔位 / 3 塔 / 4 敌 / 5 波），37 项无头断言；设计、数值、规则、艺术、小说、单文件 HTML 已成形 | [`games/livebay/README.md`](games/livebay/README.md) |
| [`games/world/`](games/world/README.md) | **RefuWorld · 世界系统中间层（M0 已通过 · M1 主要切片已通过）**：介于引擎与内容之间，Rust 权威内核 + TypeScript 内容层 + 版本化 C ABI + 薄引擎适配器；M0 已跑通无头内核/C ABI/wasm+QuickJS，M1 主要切片已跑通 TS DSL、wasm Web 预览、编辑器 v0.5 与移动碰撞；目标是内容作者无需引擎知识、同一内容包跨宿主一致、引擎可替换 | [`games/world/README.md`](games/world/README.md) |
| [`games/future-debris/`](games/future-debris/README.md) | **历史主线候选《未来残片》**（2026-11-04 起不再承担主线，保留归档）：Godot 4.7 四层结构 + 八道验收闸门 + 43 项玩法断言；卡池 120 张、16 关 / 8 章；文档与工程保留作历史 | [`games/future-debris/README.md`](games/future-debris/README.md) |
| [`games/tomorrows-channel/`](games/tomorrows-channel/README.md) | 项目《明日频道》：复古未来氛围陪伴应用（Godot 工程 + 按角色的项目文档） | [`games/tomorrows-channel/README.md`](games/tomorrows-channel/README.md) |
| [`games/refu-game-001/`](games/refu-game-001/README.md) | 项目《Refu Game 001 · 节点防线》：卡片式塔防的**可运行实现**（Godot 4.7 竖屏；数据表与策划卷逐字段对账；无头验收 19 项） | [`games/refu-game-001/README.md`](games/refu-game-001/README.md) |
| [`projects/website/`](projects/website/README.md) | 项目《未来档案》：复古未来主义**网站**（Bun 1.4 + Nuxt 4 + Vue 3）。**M0+M1 已交付、M2 第一阶段（Giscus）已上线并端到端验证、M3 除部署外完成**：内容适配层把 `docs/` 129 篇自动转成站点页面 + 全文检索（⌘K）+ 博客 + 多媒体画廊（99 件）+ 七纪时间轴 + SEO/OG 分享图 + 性能与无障碍实测 + Giscus 讨论区 + 自托管 SQLite 数据层与可验证备份 | [`projects/website/README.md`](projects/website/README.md) |
| [`projects/livefab/`](projects/livefab/README.md) | **LiveFab · 前店后厂的在线工作室底座**（提案阶段 P0，尚无代码）：用一套账号、一个入口串起工作室**对外**（运营展示 / 用户沟通）与**对内**（研发管理 / 分级信息）两面；**门户 + 联邦式套件**架构 + **L1–L11 待裁决** | [`projects/livefab/README.md`](projects/livefab/README.md) |
| [`indie/`](indie/README.md) | 独立项目区：与主线无关的独立项目，一项目一子目录、自成体系（默认豁免根目录规则） | [`indie/README.md`](indie/README.md) |
| [`archive/studio001/`](archive/studio001/README.md) | **（已搁置）** 原 AI 开发工作室：六个角色身份卡，保留作历史资料；不再使用/更新 | [`archive/studio001/README.md`](archive/studio001/README.md) |
| [`tech/`](tech/README.md) | 仓库级技术文档：Git 与提交约定、文档约定、相对链接与数据 schema 校验（钩子+CI）、形式化验证 | [`tech/README.md`](tech/README.md) |
| [`tools/`](tools/check_links.py) | 仓库工具：链接校验脚本与 pre-commit 钩子 | [`tools/check_links.py`](tools/check_links.py) |
| [`lab/`](lab/README.md) | 实验项目区：形式化协作等实验基地（Rust/CUE/Alloy + 属性测试），成熟后回流主项目 | [`lab/README.md`](lab/README.md) |

## 三、文档约定

文档书写的**规则与格式规格**见 [`rules/R01-docs-convention.md`](rules/R01-docs-convention.md)。要点：

- 简体中文，Markdown（UTF-8）；`docs/` 编号体例、`archive/studio001/` 角色体例见该文件；
- **相对链接深度**：链接须以「目标文件相对当前文档的正确深度」书写（朝向工作区根每深一级多一个 `../`）；例如从 `archive/studio001/主策划/` 链到 `docs/retro-futurism/` 应写 `../../docs/retro-futurism/...`；
- **校验**：`git commit` 前由 pre-commit 钩子自动拦截失效链接；提交后由 CI 兜底（见 [`rules/R03-link-validation.md`](rules/R03-link-validation.md)）。

## 四、Git 与提交信息约定

本工作区的文件改动由 AI 代理 **自动提交到 Git**（无需人工提醒）。提交信息遵循 Conventional Commits 规范（`<type>(<scope>): <subject>`，type 含 `feat/fix/docs/style/refactor/perf/test/build/ci/chore/revert`）；**描述用简体中文**，`type`/`scope` 等功能性标记保持英文。**规则与格式规格**见 [`rules/R02-git-convention.md`](rules/R02-git-convention.md)。

## 五、快速上手

- 想先看整个工作区 → 打开 [`HUB.html`](HUB.html)；有新的设计想法 → 写进 [`ideas/`](ideas/README.md)；想读题材理论 → 从 [`docs/retro-futurism/00_总论_未来的考古学与全卷地图.md`](docs/retro-futurism/00_总论_未来的考古学与全卷地图.md) 开始。
- 想开发游戏 → 从 [`games/`](games/README.md)（现行游戏项目）或 [`projects/`](projects/website/README.md)（网站/LiveFab）入手；**直接用 AI 协作**，不必套用虚拟角色。
- 想了解工作区规则 / 校验 → [`rules/`](rules/README.md)；想做形式化协作实验 → [`lab/formal-system/`](lab/formal-system/README.md)。
- **运行环境**：Node.js **22.18+**（TS strip types 默认开启，无需额外 flag）；青橙全栈以 Node 24 为主。
- ~~想看工作室整体结构与协作拓扑~~ → 已搁置；仅作历史参考 [`archive/studio001/README.md`](archive/studio001/README.md)。

## 六、变更日志

工作区根级变更记于 [`CHANGELOG.md`](CHANGELOG.md)，遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/) 与 [SemVer](https://semver.org/)；**每次（非琐碎）变更都须记录**（规则与格式规格见 [`rules/R05-changelog.md`](rules/R05-changelog.md)）。琐碎改动（如改错别字、纯格式）豁免。
