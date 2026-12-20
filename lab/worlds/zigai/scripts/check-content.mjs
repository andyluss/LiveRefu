#!/usr/bin/env node
// 《紫垓 · 环外长夜》内容 / 结构 / 接线自检。零依赖，Node 22+。
// 用法：node scripts/check-content.mjs
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { resolve, join, extname } from 'node:path';
const ROOT = resolve(import.meta.dirname, '..');
let pass = 0; const fails = [];
function ok(name, cond, detail = '') {
  if (cond) { pass++; console.log(`  ✓ ${name}${detail ? ' — ' + detail : ''}`); }
  else { fails.push(`${name}${detail ? ' — ' + detail : ''}`); console.log(`  ✗ ${name}${detail ? ' — ' + detail : ''}`); }
}
function section(t) { console.log(`\n── ${t} ──`); }
const read = (p) => readFileSync(resolve(ROOT, p), 'utf8');
const mod = async (p) => import(new URL('../' + p, import.meta.url));

// 1. 文件完整性
section('文件与工程结构');
const REQUIRED = [
  'index.html', 'src/main.js', 'src/styles.css', 'serve.mjs', 'run.sh', 'package.json', 'README.md',
  'src/game/titleScene.js', 'src/game/worldScene.js', 'src/game/models.js', 'src/game/worldFx.js',
  'src/game/starScene.js', 'src/game/audio.js', 'vendor/three.module.js', 'vendor/three.core.js',
  'src/content/codex.js', 'src/content/events.js', 'src/content/endings.js', 'src/content/voices.js',
  'src/content/defs.js', 'src/content/map.js', 'src/content/factions.js', 'src/content/sites.js',
  'src/content/techs.js', 'src/content/orders.js', 'src/content/origins.js', 'src/content/districts.js',
  'src/sim/hex.js', 'src/sim/state.js', 'src/sim/economy.js', 'src/sim/combat.js', 'src/sim/starMap.js',
  'src/sim/campaign.js', 'src/sim/contracts.js', 'src/sim/game.js', 'src/sim/shared.js', 'src/sim/board.js',
  'docs/world-bible.md', 'docs/canon-brief.md', 'docs/design-notes.md', 'docs/balance-notes.md', 'docs/qa-report.md', 'docs/qa-independent.md',
  'screenshots/01-title.png', 'screenshots/06-world.png', 'screenshots/15-ending.png', 'screenshots/18-starmap-1280-fixed.png', 'screenshots/_qa/qa-01-title-1440x900.png', 'screenshots/_qa/qa-48-title-spun.png',
  'scripts/playtest.mjs', 'scripts/qa.mjs', 'scripts/shot.mjs', 'tests/hex.test.mjs', 'tests/sim-core.test.mjs', 'tests/campaign.test.mjs',
  'assets/favicon.svg',
];
for (const f of REQUIRED) ok(f, existsSync(resolve(ROOT, f)));

// 2. 内容数据
section('内容数据');
const { CODEX } = await mod('src/content/codex.js');
const { EVENTS } = await mod('src/content/events.js');
const { ENDINGS } = await mod('src/content/endings.js');
const { VOICES } = await mod('src/content/voices.js');
const { FACTIONS, FACTION_ORDER, TRUST_THRESHOLDS, TRUST_START } = await mod('src/content/factions.js');
const { DISTRICTS, CONTESTED_DISTRICTS } = await mod('src/content/districts.js');
const { SITES, SITE_BY_ID } = await mod('src/content/sites.js');
const { MAP, nodeAt, tileAt } = await mod('src/content/map.js');
const { BUILDINGS, BUILDABLE, BUILD_ORDER, UNITS, UNIT_ORDER, GUARD_SETS, ROGUE_WAVES, WATCH_META, BALANCE } = await mod('src/content/defs.js');
const { ORDERS, ORDER_BY_ID } = await mod('src/content/orders.js');
const { ORIGINS } = await mod('src/content/origins.js');
const { TECHS, TECH_BY_ID } = await mod('src/content/techs.js');
const { isPassable, hexDistance } = await mod('src/sim/hex.js');

ok('CODEX 八卷', CODEX.chapters.length === 8);
ok('CODEX 人物 / 年表 / 词条充足', CODEX.people.length >= 12 && CODEX.timeline.length >= 12 && CODEX.glossary.length >= 22, `${CODEX.people.length}/${CODEX.timeline.length}/${CODEX.glossary.length}`);
ok('CODEX 每章有正文/事实/引语/visual', CODEX.chapters.every((c) => c.paragraphs?.length >= 4 && c.facts?.length >= 2 && c.quote?.text && c.visual));
ok('七更事件与三选一', EVENTS.length === 7 && EVENTS.every((e, i) => e.watch === i + 1 && e.choices?.length === 3 && e.choices.every((c) => c.label && c.outcome && c.effects)));
const allFlags = new Set(); let effectKeysOk = true; let effectValuesOk = true;
for (const e of EVENTS) for (const c of e.choices) {
  for (const k of Object.keys(c.effects)) if (!['res', 'trust', 'meters', 'flags'].includes(k)) effectKeysOk = false;
  for (const f of c.effects.flags || []) allFlags.add(f);
  for (const [k, v] of Object.entries(c.effects.res || {})) if (Math.abs(v) > 60) effectValuesOk = false;
  for (const [k, v] of Object.entries(c.effects.trust || {})) if (Math.abs(v) > 10) effectValuesOk = false;
  for (const [k, v] of Object.entries(c.effects.meters || {})) if (Math.abs(v) > 10) effectValuesOk = false;
}
ok('事件 effects 键合法', effectKeysOk);
ok('事件 effects 幅度在红线内（资源≤60 / 信任≤10 / 指标≤10）', effectValuesOk);
ok('21 个事件 flag 唯一', allFlags.size === 21, `${allFlags.size}`);
ok('事件 flag 在 canon-brief 中可查', [...allFlags].every((f) => read('docs/canon-brief.md').includes(f)));
ok('八结局 id 与顺序', ENDINGS.length === 8 && ENDINGS.map((e) => e.id).join(',') === 'common,vein,neon,falcon,machine,hegemon,drift,dark');
ok('结局文案完整', ENDINGS.every((e) => e.title && e.en && e.summary && e.condition && e.epilogue?.length >= 3 && e.quote?.text && e.tone));
ok('common 条件同步新阈值（≥38 / ≥50%）', ENDINGS.find((e) => e.id === 'common').condition.includes('38') && ENDINGS.find((e) => e.id === 'common').condition.includes('50%'));
ok('voices 数量', VOICES.net.length >= 10 && VOICES.street.length >= 10 && VOICES.wire.length >= 8 && VOICES.watch.length === 7 && FACTION_ORDER.every((f) => VOICES.lowTrust[f]?.length >= 2 && VOICES.highTrust[f]?.length >= 2));
ok('五方身份/配色/据点', FACTION_ORDER.length === 5 && FACTIONS.vein.color === '#f0b35e' && FACTIONS.neon.color === '#ff5fa2' && FACTIONS.falcon.color === '#8fb4e6' && FACTIONS.machine.color === '#74efc0' && FACTIONS.authority.color === '#e4e9ff');
ok('五街区 + 归灯站', Object.keys(DISTRICTS).length === 6 && CONTESTED_DISTRICTS.length === 5);
ok('十二站点 id 齐全', SITES.length === 12 && ['shuangji', 'yanjiu', 'jinyu', 'huisheng', 'yuangai', 'bainao', 'hanzhi', 'dunhuan', 'xianyue', 'heibing', 'chijing', 'guihang'].every((id) => SITE_BY_ID[id]));
ok('站点 rival 合法、yield/cost 完整', SITES.every((s) => FACTION_ORDER.includes(s.rival) && s.yields && s.claimCost && s.surveyCost && s.transferCost && s.claimTime > 0 && s.orbit));
ok('11 种可建建筑 + 5 种单位', BUILDABLE.length === 11 && UNIT_ORDER.length === 5 && BUILD_ORDER.every((t) => BUILDINGS[t]?.buildable) && UNIT_ORDER.every((t) => UNITS[t]));
ok('12 项科技（三支×4）', TECHS.length === 12 && ['industry', 'security', 'society'].every((b) => TECHS.filter((t) => t.branch === b).length === 4));
ok('6 条环务令', ORDERS.length === 6 && ORDERS.every((o) => ORDER_BY_ID[o.id] && o.cooldown > 0 && o.effects));
ok('4 种出身', ORIGINS.length === 4 && new Set(ORIGINS.map((o) => o.id)).size === 4);
ok('七更元数据', WATCH_META.length === 7 && WATCH_META.every((w, i) => w.n === i + 1));
ok('守军与黑潮定义', Object.keys(GUARD_SETS).length === 5 && [2, 4, 6].every((w) => ROGUE_WAVES[w]?.length >= 3));

// 3. 地图
section('夜港盆地地图');
ok('14×10 地形行宽', MAP.terrain.length === 10 && MAP.terrain.every((r) => r.length === 14));
ok('起点/据点/节点都可在可通行格', [...Object.values(MAP.districts), MAP.home, ...MAP.nodes].every((p) => isPassable(MAP, p.c, p.r)));
ok('节点不重复且不压据点', new Set(MAP.nodes.map((n) => `${n.c},${n.r}`)).size === MAP.nodes.length && MAP.nodes.every((n) => !Object.values(MAP.districts).some((d) => d.c === n.c && d.r === n.r) && !(n.c === MAP.home.c && n.r === MAP.home.r)));
const kinds = MAP.nodes.reduce((m, n) => { m[n.kind] = (m[n.kind] || 0) + 1; return m; }, {});
ok('三类节点齐全', kinds.ice >= 6 && kinds.ore >= 5 && kinds.he3 >= 5, `${kinds.ice}/${kinds.ore}/${kinds.he3}`);
ok('起始建筑落在合法位置', MAP.start.buildings.every((b) => b.type && tileAt(b.c, b.r) && !nodeAt(b.c, b.r) || (b.type.endsWith('_rig') && nodeAt(b.c, b.r)?.kind === b.type.split('_')[0])));
ok('起始单位不重叠', new Set(MAP.start.units.map((u) => `${u.c},${u.r}`)).size === MAP.start.units.length);
ok('黑潮边缘点可通行', MAP.edges.every((e) => isPassable(MAP, e.c, e.r)));

// 4. 接线与静态安全
section('接线 / 依赖 / 安全');
const html = read('index.html');
const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
ok('index.html 无重复 id', new Set(ids).size === ids.length);
ok('index.html 引入样式与入口', html.includes('href="src/styles.css"') && html.includes('src="./src/main.js"') && html.includes('type="module"'));
const scripts = [...html.matchAll(/<script[^>]*src="([^"]+)"/g)].map((m) => m[1]);
ok('无外部脚本', scripts.length === 1 && scripts[0] === './src/main.js');
const walk = (dir, out = []) => { for (const name of readdirSync(dir)) { const p = join(dir, name); const st = statSync(p); if (st.isDirectory()) walk(p, out); else if (['.js', '.css', '.html', '.mjs'].includes(extname(p))) out.push(p); } return out; };
const codeFiles = [resolve(ROOT, 'index.html'), ...walk(resolve(ROOT, 'src'))];
let external = [];
for (const f of codeFiles) {
  const t = readFileSync(f, 'utf8');
  if (/https?:\/\//.test(t)) external.push(f);
  if (/@import\s+url\(\s*['"]?https?:/i.test(t)) external.push(f);
}
ok('无外链 / 无外部字体图片', external.length === 0, external.map((p) => p.replace(ROOT + '/', '')).join(', '));
ok('vendor 仅本地 Three.js', read('src/game/titleScene.js').includes("from '../../vendor/three.module.js'") && read('src/game/worldScene.js').includes("from '../../vendor/three.module.js'") && read('src/game/starScene.js').includes("from '../../vendor/three.module.js'"));
const mainSrc = read('src/main.js');
const actionSources = [html, read('src/ui/hud.js'), read('src/ui/overlays.js'), read('src/ui/codex.js')].join('\n');
const actions = [...new Set([...actionSources.matchAll(/data-action="([a-z-]+)"/g)].map((m) => m[1]))];
const handled = new Set([...mainSrc.matchAll(/case '([a-z-]+)'/g)].map((m) => m[1]));
const missingActions = actions.filter((a) => !handled.has(a));
ok('所有 data-action 都有 click 处理', missingActions.length === 0, missingActions.join(', '));
ok('主入口动态加载三套 3D 场景', ['titleScene.js', 'worldScene.js', 'starScene.js'].every((f) => mainSrc.includes(`./game/${f}`)) && mainSrc.includes('createAudio'));
ok('存档键与灯谱键', mainSrc.includes("zigai-save-v1") && mainSrc.includes("zigai-ledger-v1"));
ok('package 脚本齐全', ['start', 'test', 'check', 'playtest', 'qa', 'shot'].every((s) => JSON.parse(read('package.json')).scripts[s]));
ok('server 默认端口 8806 且限制目录穿越', read('serve.mjs').includes('8806') && read('serve.mjs').includes('startsWith(ROOT + sep)'));
const titleSrc = read('src/game/titleScene.js');
ok('标题星球拖动自转接线（xirang 式）', ['SPIN_DRAG_GAIN = 2.3', 'SPIN_INERTIA_DAMP = 1.75', 'SPIN_TAP_NUDGE = 0.85', 'spinBy(radians', 'title-canvas--grabbable', 'planetHit('].every((k) => titleSrc.includes(k)) && !titleSrc.includes('dragGroup'));
ok('标题拖动方向与画面一致（向右拖 → spin 增大 → 星面右移）', titleSrc.includes('const step = (dx / radiusPx) * SPIN_DRAG_GAIN;') && !titleSrc.includes('const step = -(dx / radiusPx) * SPIN_DRAG_GAIN;'));
ok('弹窗支持点击窗外关闭（事件/更账受保护）', mainSrc.includes('function handleBackdropClick') && mainSrc.includes("if (type === 'event')") && mainSrc.includes("if (type === 'report')") && mainSrc.includes("if (type === 'confirm' || type === 'codex' || type === 'howto' || type === 'menu')") && mainSrc.includes("if (type === 'star'") && mainSrc.includes('backdropPressEl'));
const codexSrc = read('src/ui/codex.js');
ok('图志卷章 visual 类用 ca-scene-* 命名空间，不与 .ca-grid 装饰类撞名', codexSrc.includes('codex-art ca-scene-${esc(visual') && read('src/styles.css').includes('.codex-art.ca-scene-spectrum') && read('src/styles.css').includes('.codex-art.ca-scene-grid .ca-orb') && !read('src/styles.css').includes('.codex-art.ca-grid '));
ok('标题提示 / 光标 CSS 同步', html.includes('按住星球 · 左右拖动拨转') && read('src/styles.css').includes('#title-canvas.title-canvas--grabbable { cursor: grab; }') && read('src/styles.css').includes('#title-canvas.title-canvas--dragging { cursor: grabbing; }'));
ok('README 与 docs 互链', ['docs/world-bible.md', 'docs/balance-notes.md', 'docs/qa-report.md', 'docs/qa-independent.md', 'docs/design-notes.md'].every((d) => read('README.md').includes(d)));

// 5. 文档篇幅
section('文档');
ok('world-bible 足够厚', read('docs/world-bible.md').length > 15000, `${read('docs/world-bible.md').length} chars`);
ok('canon-brief 存在且包含结局阈值', read('docs/canon-brief.md').includes('ENDING_RULES') || read('docs/canon-brief.md').includes('common'));
ok('design-notes / balance-notes / qa-report 非空', ['docs/design-notes.md', 'docs/balance-notes.md', 'docs/qa-report.md'].every((p) => read(p).length > 300));
ok('README 提及当前玩法与入口', read('README.md').includes('8806') && read('README.md').includes('RTS') && read('README.md').includes('4X'));

console.log(`\n━━ 结果：${pass} PASS / ${fails.length} FAIL ━━`);
if (fails.length) { console.log('失败项：'); for (const f of fails) console.log(' ✗ ' + f); process.exit(1); }
