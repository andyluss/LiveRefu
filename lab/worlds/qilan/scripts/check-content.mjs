#!/usr/bin/env node
// 内容 / 工程健康检查：跑内容与模拟单测，确认交付文件与截图齐备，页面无外链依赖。
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
let bad = 0;
const ok = (cond, msg) => { console.log(`${cond ? '✓' : '✗'} ${msg}`); if (!cond) bad++; };

console.log('\n1) 内容与规则自检（node:test）');
const r = spawnSync(process.execPath, ['--test', 'tests/content.test.mjs', 'tests/sim.test.mjs', 'tests/chronicle.test.mjs', 'tests/phenology.test.mjs', 'tests/v12-extras.test.mjs', 'tests/pageScroll.test.mjs', 'tests/collation.test.mjs', 'tests/tidePool.test.mjs'], { cwd: ROOT, stdio: 'inherit' });
ok(r.status === 0, 'content + sim 单测通过');

console.log('\n2) 交付文件');
const required = [
  'index.html', 'src/styles.css', 'src/main.js', 'serve.mjs', 'run.sh', 'package.json', 'README.md', 'CHANGELOG.md',
  'docs/world-bible.md', 'docs/canon-brief.md', 'docs/design-notes.md', 'docs/balance-notes.md', 'docs/qa-report.md',
  'docs/build-contract.md', 'src/three/titleScene.js', 'src/three/worldStage.js', 'src/three/worldArt.js',
  'src/three/avatar.js', 'src/audio/soundscape.js', 'src/content/codex.js', 'src/content/events.js', 'src/content/volumes.js',
  'src/content/endings.js', 'src/content/apprentices.js', 'src/ui/codex.js', 'src/ui/views.js', 'src/ui/shore.js', 'src/ui/shoreArt.js', 'src/content/shore.js', 'src/content/phenology.js', 'src/content/robotYears.js', 'src/content/pageScroll.js', 'src/ui/pageScroll.js', 'src/content/collation.js', 'src/ui/collation.js', 'src/content/tidePool.js', 'src/ui/tidePool.js', 'src/ui/sceneViews.js', 'src/sim/chronicle.js', 'scripts/playtest.mjs', 'scripts/qa.mjs', 'scripts/qa-scene.mjs', 'scripts/qa-fallback.mjs', 'docs/qa-results.json', 'docs/qa-scene-results.json', 'docs/qa-fallback-results.json', 'docs/theory/new-naturalism.md', 'docs/proposals/01-new-naturalism-improvement.md',
  'tests/sim.test.mjs', 'tests/content.test.mjs', 'tests/playtest.test.mjs', 'tests/chronicle.test.mjs', 'tests/phenology.test.mjs', 'tests/v12-extras.test.mjs', 'tests/pageScroll.test.mjs', 'tests/collation.test.mjs', 'tests/tidePool.test.mjs', 'assets/favicon.svg',
];
for (const f of required) ok(existsSync(resolve(ROOT, f)), `存在 ${f}`);

console.log('\n3) 页面自足与外链');
const html = readFileSync(resolve(ROOT, 'index.html'), 'utf8');
ok(/<link[^>]+stylesheet[^>]+src\/styles\.css/.test(html) || /href="\.\/src\/styles\.css"/.test(html), 'index.html 引用 src/styles.css');
ok(/<script[^>]+type="module"[^>]+src="\.\/src\/main\.js"/.test(html) || /src="src\/main\.js"/.test(html), 'index.html 以 module 方式加载 src/main.js');
ok(!/(src|href)="https?:\/\//.test(html), 'index.html 不加载任何外链资源');
const css = readFileSync(resolve(ROOT, 'src/styles.css'), 'utf8');
ok(!/url\(\s*['"]?https?:/.test(css), 'styles.css 不含远程 url()');
ok(css.length > 30000, `styles.css 体量 ${Math.round(css.length / 1024)} KB`);
ok(css.includes('[hidden] { display: none !important; }') || css.includes('[hidden]{display:none!important}') || /\[hidden\]\s*\{[^}]*display:\s*none\s*!important/.test(css), '[hidden] 强制隐藏（防 pointer-events 穿透）');

console.log('\n4) 截图与资源');
const shotDir = resolve(ROOT, 'screenshots');
const shots = existsSync(shotDir) ? readdirSync(shotDir).filter((f) => /\.(png|jpg|webp)$/i.test(f)) : [];
ok(shots.length >= 69, `screenshots/ 有 ${shots.length} 张截图（≥ 69）`);
for (const must of ['01-title.png', '03-island-day.png', '04-heart-panel.png', '12-codex.png', '14-ending.png', '15-mobile-title.png', '16-mobile-game.png', '34-fallback-title.png', '35-fallback-game.png', '36-title-spun.png', '37-ending-yearring.png', '39-ending-chronicle.png', '40-light-tide.png', '42-shore.png', '44-codex-shore.png', '45-mobile-shore.png', '47-new-season-echoes.png', '49-tree-whisper.png', '50-night-watch.png', '51-page-scroll.png', '52-page-scroll-placed.png', '53-collation-paths.png', '54-collation-battle.png', '55-collation-result.png', '56-tide-pool.png', '57-title-scene.png', '58-world-scene.png', '59-desk-scene.png', '60-codex-pages-scene.png', '61-garden-scene.png', '62-collation-scene.png', '63-mobile-scene.png', '64-ending-scene.png', '65-event-letter-scene.png', '66-shore-scene.png', '67-night-watch-scene.png', '68-idle-scene.png', '69-fallback-auto-scene.png']) {
  ok(shots.includes(must), `关键截图存在 ${must}`);
}
const total = shots.reduce((n, f) => n + statSync(resolve(shotDir, f)).size, 0);
console.log(`  → 截图合计 ${(total / 1024 / 1024).toFixed(1)} MB`);

console.log('\n5) 文档一致性');
const readme = existsSync(resolve(ROOT, 'README.md')) ? readFileSync(resolve(ROOT, 'README.md'), 'utf8') : '';
ok(/npm (install|start)|node serve\.mjs|run\.sh/.test(readme), 'README 写明启动方式');
ok(/潮息|离线/.test(readme), 'README 说明离线潮息');
const balance = existsSync(resolve(ROOT, 'docs/balance-notes.md')) ? readFileSync(resolve(ROOT, 'docs/balance-notes.md'), 'utf8') : '';
ok(/8 潮等量|8潮等量/.test(balance), 'balance-notes 写明潮息 8 潮等量上限');
ok(/0\.6|60%/.test(balance), 'balance-notes 写明 0.6 折率');
const qa = existsSync(resolve(ROOT, 'docs/qa-report.md')) ? readFileSync(resolve(ROOT, 'docs/qa-report.md'), 'utf8') : '';
ok(qa.length > 1000, 'qa-report 有实际结果');

console.log(`\n${bad ? `✗ ${bad} 项未通过` : '✓ 全部内容与交付自检通过'}\n`);
process.exit(bad ? 1 : 0);
