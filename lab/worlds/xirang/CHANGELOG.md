# 《晞壤 · 心潮》变更日志

> 实验区项目自记；时间取东八区。世界与设计细节见 `README.md` 与 `docs/`。

## [1.0.0] - 2026-12-19 11:00

### 新增

- **世界与叙事**：建立余温星系 · 第二行星「晞壤」与盐垭盆地——约 30% 水域、赭橙/赤陶/奶油色土地、两颗卫星、归历 213 年枯橙季；绒裔的身体、心汐伦理、礼俗、灯语、经济、五方政治、低烈度「礼战」与十二年停火约；12 件旬事 × 3 选项（36 结果 / 36 固定旗）；7 种结局（3 评 + 5 人 epilogue）；5 位人物志、10 封书信与回音、8 章图志（45 blocks + 盐垭盆地 SVG 地图）、约 1 万字世界圣经。
- **模拟系统**：确定性、纯函数、可序列化的引擎；7 项社会读数 + 3 项宏观账 + 五方信任 + 五人羁绊；`event → action ×2 → night → next` 12 旬状态机；可解释的夜账自动结算（5–10 条 entries + 1–3 条旬报）；6 个地点行动（4 段回执 + 线索 + 回信选人）；七结局判定与阈值；63 项 node:test 单测；`scripts/playtest.mjs`（7 条真实路径 + 7 支主题策略 + random 基线）；`scripts/check-content.mjs` 内容检查。
- **3D 与声音**：标题页轨道星球（程序化橙色行星、29.6% 水、薄云、大气、双月、轨道弧、星点；WebGL2 + 2D fallback）；**首页星球互动**（按住/触摸左右拖动，绕既有倾角轴自转；松手惯性再回到 0.0105 rad/s 缓缓自转；轻点轻推；悬停 grab 与提示；`planetFrame` 倾角 −0.32 / 0.10 不变；reduced-motion 可手动拖、无自动/惯性；fallback 隐藏提示）；盐垭城程序化低多边形城（滴井院、晒场、铃栈、北哨、心塔、栖沙小院；14 位绒裔/驮砂兽；合批渲染；拖拽环绕、滚轮、六处运镜、六处 Pin、NPC pin；9 套天时与结局换天）；程序化 WebAudio 声景（四档 mood、7 个短音效、风/暖 pad/五声风铃/低鸣/心跳，无音频素材，用户手势后启用）。
- **界面与体验**：完整流程（标题 → 序章 → 旬事 → 余波 → 主屏 → 夜账 → 结局）与弹层体系（图志 / 人物志 / 手记 / 菜单 / 玩法 / 回信 / 确认 / 再开一季）；暮色 / 晨光双主题；1440×900、1280 桌面与 390×844 移动端响应式（底部五键 + 上滑面板）；自动存档、继续上回、损坏存档拒绝、结局再开一季；季志 Markdown 下载；无障碍基础（dialog 角色/焦点圈定/Esc/焦点归还、aria-label、`prefers-reduced-motion`、非仅颜色状态提示）；纯本地、无外链、无追踪。
- **验收与文档**：31 张最终验收截图；`docs/design-notes.md` 记录设计取舍与 QA；`docs/balance-notes.md` 记录平衡公式、阈值、七路径与风险；`docs/world-bible.md`、`docs/canon-brief.md`、`docs/build-contract.md`；`tests/manual/` 的星球/声音/城市场景手动验收页与报告。

### 修复

- 修复共潮判定 `any` 条件写法、`debt=86` 边界可达路径、`tide_covenant` 低信任误落硬岸；收紧共潮/赭潮/静默/硬岸阈值并补 63 项测试。
- 修复弹层无法用真实鼠标/触摸点击：`#modal-root` 的 `pointer-events:none` 在弹层打开时未恢复，事件穿透到下层；补 `body.modal-open #modal-root` / `.modal-backdrop` 的 `pointer-events:auto`。新增 `tests/manual/interaction-smoke.mjs` 真实鼠标回归（+ 390×844 真实触摸 / 结局页鼠标验收）与 `check-content` CSS 守卫；旧 JS `.click()` QA 漏检，记录在 `docs/design-notes.md` §5.4。
- 修复首页加载 / 刷新时星球「闪两下」：`#planet-canvas` 原先从透明/暗底直接硬切到首帧，且 `resize()` 重建 buffer 后要等下一 RAF 才重绘；新增按 `computeLayout` 对齐的 84KB 自渲染首帧海报 `assets/planet-poster.webp`、内联暗底 + `meta color-scheme`、`xirang-planet--ready` 后的 0.9s opacity 淡入、`resize()` 立即补帧、fallback 首帧再淡入、`modulepreload`；CDP screencast 刷新 199 帧 0 次亮度跳变（86–87 连续），初始加载无黑底。记录在 `docs/design-notes.md` §5.7。
- 修复图志切章时弹层「闪一下」：`codex-nav` 原会调用 `renderModal()` 重建整个弹层，导致 `.codex-backdrop` / `.codex-shell` 的入场动画每次重播；拆出 `renderCodexNav` / `renderCodexArticle`，切章改为原地更新 active 与正文、壳层/遮罩保持挂载。补 `interaction-smoke` 的无闪屏断言与 `check-content` 静态守卫；CDP 实测 `animationstart=0`、opacity 45 帧恒 1、0 errors。记录在 `docs/design-notes.md` §5.5。
- 修复标题页星球水陆比与配色（29.6% 水、橙色陆地、软云、深空）；修复地点相机遮挡、双月不在画面、移动端 scene bar / codex 横向溢出 / 边缘 Pin 裁切、toast 压弹层、`hydrateRun` 夜账守恒校验。
- 统一玩家可见处的「约 30% 水」口径与结局阈值文档。

### 已知限制

- 音频未人耳调音；只测 Chrome 159 headless（macOS）；`hard-shore` 结局偏窄；`localStorage` 单机存档；无 i18n；3D 为程序化低多边形而非写实资产。详见 `README.md` §九。
