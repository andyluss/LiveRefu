#!/usr/bin/env node
// 内容健康检查：事件/行动/结局/图志/人物志的基本结构 + 引擎数据校验。
// 运行：npm run check（或 node scripts/check-content.mjs）
import { validateGameData, createRun } from '../src/sim/engine.js';
import { EVENTS } from '../src/content/events.js';
import { ACTIONS } from '../src/content/actions.js';
import { CODEX } from '../src/content/codex.js';
import { DOSSIERS } from '../src/content/dossiers.js';
import { ENDING_IDS } from '../src/sim/rules.js';
import { buildEndingPage } from '../src/content/endings.js';
import { readFileSync } from 'node:fs';

let failed = 0;
function check(ok, msg) { console.log(`${ok ? '✓' : '✗'} ${msg}`); if (!ok) failed++; }

console.log('《晞壤 · 心潮》内容检查');
const data = validateGameData({ events: EVENTS, actions: ACTIONS });
check(data.ok, `事件 / 行动契约校验（${EVENTS.length} 事件 / ${ACTIONS.length} 行动）`);
if (!data.ok) for (const e of data.errors.slice(0, 20)) console.log('   -', e);
check(EVENTS.length === 12, '旬事数量 = 12');
check(EVENTS.every((e, i) => e.turn === i + 1 && e.options.length === 3), '旬事 turn 1..12 连续，且每件恰好 3 个选项');
check(new Set(EVENTS.flatMap((e) => e.options.map((o) => `${e.id}:${o.id}`))).size === 36, '36 个选项 id 唯一');
check(ACTIONS.length === 6 && ACTIONS.every((a) => a.receipts?.length >= 3), '6 个行动，每个至少 3 段回执文案');
check(CODEX.sections.length === 8, `图志 8 章（${CODEX.sections.reduce((n, s) => n + s.blocks.length, 0)} blocks）`);
check(CODEX.sections.every((s) => s.id && s.title && Array.isArray(s.blocks) && s.blocks.length >= 3), '图志章节结构完整');
const allowed = new Set(['paragraphs', 'facts', 'timeline', 'cards', 'quote', 'note']);
check(CODEX.sections.every((s) => s.blocks.every((b) => allowed.has(b.type))), '图志只使用约定的 6 种 block');
check(Object.keys(DOSSIERS).length === 5, '人物志 5 篇');
check(Object.values(DOSSIERS).every((d) => d.name && d.quote && d.body?.length >= 3 && d.tells?.length === 3 && d.bondLines?.length === 4), '人物志字段完整');
const baseState = createRun();
const endingPages = ENDING_IDS.map((id) => { const st = structuredClone(baseState); st.endingId = id; return buildEndingPage(st); });
check(ENDING_IDS.length === 7 && endingPages.every((p) => p.name && p.body?.length >= 2 && p.verdicts?.length === 3 && p.epilogues?.length === 5), '七结局内容完整（正文 / 三评 / 五段后来）');
// 交互回归守卫：弹层必须真正接收指针事件（用户反馈：弹出框不能交互）。
// 背景：#modal-root 为 pointer-events:none；若打开时不在 root/backdrop 恢复 auto，真实鼠标点击会穿透到下层。
const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
const modalRootInteractive = /body\.modal-open\s+#modal-root\s*\{[^}]*pointer-events:\s*auto/s.test(css);
const backdropInteractive = /\.modal-backdrop\s*\{[^}]*pointer-events:\s*auto/s.test(css);
check(modalRootInteractive && backdropInteractive, '弹层可交互：modal 打开时 #modal-root 与 .modal-backdrop 恢复 pointer-events:auto');
// 交互回归守卫 2：图志切章必须原地更新（不重建弹层，否则入场动画会重播、弹层闪一下）。
const mainSource = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
const viewsSource = readFileSync(new URL('../src/ui/views.js', import.meta.url), 'utf8');
const codexNavInPlace = /case 'codex-nav'[\s\S]{0,2200}?oldMain\.outerHTML\s*=\s*V\.renderCodexArticle\(nextSection\)/.test(mainSource)
  && /export function renderCodexArticle\s*\(/.test(viewsSource) && /export function renderCodexNav\s*\(/.test(viewsSource);
check(codexNavInPlace, '图志切章原地更新：不重建 .codex-shell / .codex-backdrop（防「闪一下」回归）');
// 交互回归守卫 3：首页星球可拖动，但只改自转相位；planetFrame 的倾角常量必须保持原样。
const planetSource = readFileSync(new URL('../src/three/planet.js', import.meta.url), 'utf8');
const planetTiltHeld = /vec3 planetFrame\(vec3 n, float spin\) \{[\s\S]{0,160}?rotZ\(q, -0\.32\)[\s\S]{0,80}?rotX\(q, 0\.10\)/.test(planetSource);
const planetDrag = /_beginSpinDrag\s*\(/.test(planetSource) && /pointerdown/.test(planetSource) && /SPIN_DRAG_GAIN/.test(planetSource);
check(planetTiltHeld && planetDrag, '首页星球互动：拖动只改自转相位，planetFrame 倾角 -0.32 / 0.10 保持不变');
// 交互回归守卫 4：首屏淡入契约（预渲染海报 + ready 淡入 + 尺寸变化立即补帧；防「刷新闪两下」）。
const htmlSource = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const startupReveal = /\.planet-canvas\s*\{[^}]*opacity:\s*0;[^}]*transition:\s*opacity/s.test(css)
  && /\.planet-canvas\.xirang-planet--ready\s*\{[^}]*opacity:\s*1/s.test(css)
  && /\.planet-poster\s*\{[^}]*background-image:\s*url\("\.\.\/assets\/planet-poster\.webp"\)/s.test(css)
  && htmlSource.includes('id="planet-poster"') && htmlSource.includes('assets/planet-poster.webp')
  && /this\._updateMoons\(\);\s*\n\s*\/\/[^\n]*\n\s*\/\/[^\n]*\n\s*this\._renderNow\(\);\s*\n\s*\}/.test(planetSource)
  && /this\._el\.classList\.add\('xirang-planet--ready'\)/.test(planetSource);
check(startupReveal, '首屏淡入契约：预渲染海报 + planet ready 后淡入 + 尺寸变化立即补帧（防首屏闪动）');

if (failed) { console.error(`\n${failed} 项检查未通过`); process.exit(1); }
console.log('\n全部内容检查通过。先听，再答。');
