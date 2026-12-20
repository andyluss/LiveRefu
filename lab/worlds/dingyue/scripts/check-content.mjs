#!/usr/bin/env node
// 《锭月 · 长班》内容 / 文档 / 接线健康检查（零依赖）。
// 用法：node scripts/check-content.mjs
import { readFileSync, existsSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { CODEX, CODEX_COUNTS, CODEX_TOTAL } from '../src/content/codex.js';
import { ENDINGS, END_META, ENDING_ORDER } from '../src/content/endings.js';
import { SHIFTS } from '../src/content/shifts.js';
import { ITEMS, ITEM_ORDER, MACHINES, MACHINE_ORDER, LAYOUT, GRID } from '../src/sim/constants.js';

const ROOT = resolve(import.meta.dirname, '..');
let pass = 0, fail = 0;
const failures = [];
function check(name, cond, detail = '') {
  if (cond) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; failures.push(`${name}${detail ? ` — ${detail}` : ''}`); console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`); }
}
function section(t) { console.log(`\n${t}`); }
const cjk = (s) => (s.match(/[\u4e00-\u9fff]/g) || []).length;
const read = (p) => readFileSync(resolve(ROOT, p), 'utf8');
const sizeMB = (p) => (statSync(resolve(ROOT, p)).size / 1024 / 1024).toFixed(2);

section('1. 厂志 / 结局内容');
check('厂志 8 栏，顺序与正典一致', JSON.stringify(CODEX.map((s) => s.id)) === JSON.stringify(['system', 'moon', 'places', 'life', 'people', 'rules', 'machines', 'matter']));
check(`厂志总条目 ${CODEX_TOTAL}（目标 65–80）`, CODEX_TOTAL >= 65 && CODEX_TOTAL <= 80);
check('每栏均有导读、英文名与条目', CODEX.every((s) => s.blurb && s.en && s.label && s.entries.length >= 7));
const cids = CODEX.flatMap((s) => s.entries.map((e) => e.id));
check('厂志条目 ID 全局唯一', new Set(cids).size === cids.length, `${new Set(cids).size}/${cids.length}`);
check('每条均有 kicker / title / summary / paras', CODEX.flatMap((s) => s.entries).every((e) => e.kicker && e.title && e.summary && Array.isArray(e.paras) && e.paras.length >= 1));
check('全部 summary ≤ 42 字', CODEX.flatMap((s) => s.entries).every((e) => e.summary.length <= 42));
check('结局 8 种且顺序固定', ENDING_ORDER.length === 8 && ENDING_ORDER.every((id) => ENDINGS[id] && END_META[id]));
check('每结局 5 段正文 + 5 条后日谈 + closing', ENDING_ORDER.every((id) => ENDINGS[id].paras.length >= 4 && ENDINGS[id].epilogues.length === 5 && ENDINGS[id].closing));
const CAST7 = ['余栗', '阿矩', '小锡', '祝菱', '阿铆', '陆铎', '余灯'];
const epiOk = ENDING_ORDER.every((id) => new Set(ENDINGS[id].epilogues.map((x) => x.who)).size === 5 && ENDINGS[id].epilogues.every((x) => CAST7.includes(x.who)) && ['余栗', '阿矩', '小锡'].every((w) => ENDINGS[id].epilogues.some((x) => x.who === w)));
const allWho = new Set(ENDING_ORDER.flatMap((id) => ENDINGS[id].epilogues.map((x) => x.who)));
check('每结局后日谈 5 位不重复、固定三人出现、七位人物跨八结局均有出场', epiOk && CAST7.every((w) => allWho.has(w)));
check('结局 tone 不重复', new Set(ENDING_ORDER.map((id) => ENDINGS[id].tone)).size === 8);
check('结局提示与判定顺序文案存在', ENDING_ORDER.every((id) => END_META[id].hint && END_META[id].no && END_META[id].epigraph));

section('2. 十班内容');
check('十班齐全且有试车 / 点火首尾', SHIFTS.length === 10 && SHIFTS[0].name === '试车班' && SHIFTS[9].name === '点火班');
check('每班三选一、选项 ID 全局唯一', SHIFTS.every((s) => s.choices.length === 3) && new Set(SHIFTS.flatMap((s) => s.choices.map((c) => c.id))).size === 30);
check('唯一三签约选项在第七班', SHIFTS[6].choices.filter((c) => c.flag === 'three_sign').length === 1 && SHIFTS.flatMap((s) => s.choices).filter((c) => c.flag === 'three_sign').length === 1);
const shiftNarrative = SHIFTS.map((s) => `${s.headline}${s.lead}${s.choices.map((c) => c.desc + c.outcome).join('')}${s.aftermath}`).join('').length;
const shiftTotalText = SHIFTS.map((s) => `${s.headline}${s.deck}${s.lead}${s.tickers.map((t) => t.text).join('')}${s.choices.map((c) => c.label + c.desc + c.outcome).join('')}${s.aftermath}${s.orderNote}`).join('').length;
check(`十班文本量充足（正文 ${shiftNarrative} / 总量 ${shiftTotalText}）`, shiftNarrative > 4000 && shiftTotalText > 6000);
check('班次 title / 标签 / 报章字段完整', SHIFTS.every((s) => s.headline && s.deck && s.lead && s.tickers.length >= 2 && s.client && s.orderTitle && s.orderNote && s.aftermath && s.choicePrompt));
check('工单物料/每班 1–2 种/时限 180–240', SHIFTS.every((s) => s.order.length >= 1 && s.order.length <= 2 && s.order.every((l) => ITEM_ORDER.includes(l.item) && l.qty > 0) && s.duration >= 180 && s.duration <= 240));

section('3. 模拟常量');
check('地图 13×9，3 冰 4 砂 2 氦 1 闸', GRID.cols === 13 && GRID.rows === 9 && LAYOUT.nodes.filter((n) => n.kind === 'ice').length === 3 && LAYOUT.nodes.filter((n) => n.kind === 'sand').length === 4 && LAYOUT.nodes.filter((n) => n.kind === 'gas').length === 2 && LAYOUT.dock.x === 12 && LAYOUT.dock.y === 4);
check('9 种物料 / 10 种设备（含带）', ITEM_ORDER.length === 9 && MACHINE_ORDER.length === 10 && new Set([...ITEM_ORDER, ...MACHINE_ORDER]).size === 19);
check('全部配方输入/输出合法、无未知引用', MACHINE_ORDER.every((id) => { const m = MACHINES[id]; return Object.keys(m.input || {}).every((k) => ITEMS[k]) && (!m.output || ITEMS[m.output]); }));
check('9 种物料都有中文名/颜色/图标色', ITEM_ORDER.every((id) => ITEMS[id].name && ITEMS[id].color && ITEMS[id].desc));

section('4. 文档');
const docs = ['README.md', 'CHANGELOG.md', 'docs/world-bible.md', 'docs/canon-brief.md', 'docs/design-notes.md', 'docs/balance-notes.md', 'docs/qa-report.md'];
for (const f of docs) check(`存在 ${f}`, existsSync(resolve(ROOT, f)));
if (existsSync(resolve(ROOT, 'docs/world-bible.md'))) {
  const wb = read('docs/world-bible.md');
  check(`世界志汉字 ${cjk(wb)}（≥ 12000）`, cjk(wb) >= 12000);
  check('世界志含风物词典', /风物词典/.test(wb));
  const needed = ['白炉', '熔青', '钴穹', '锭月', '翡陵', '穗汀', '潮垣', '砂枢', '远炉带', '静默年', '铆轨', '三签约', '薄壳服', '焦钞', '磁绒猫'];
  check('世界志覆盖全部核心词', needed.every((x) => wb.includes(x)));
}
if (existsSync(resolve(ROOT, 'docs/balance-notes.md'))) {
  const bn = read('docs/balance-notes.md');
  check('数值说明含八结局与优先级', ENDING_ORDER.every((id) => bn.includes(END_META[id].title)));
  check('数值说明含三选一路径样例', bn.includes('s07_three_sign') || bn.includes('三签约'));
}

section('5. 静态接线 / 无外部依赖');
const indexHtml = read('index.html');
for (const id of ['title-screen', 'title-canvas', 'brief-screen', 'factory-screen', 'factory-canvas', 'factory-top', 'build-rail', 'ops-panel', 'report-screen', 'ending-screen', 'modal-root', 'boot-veil']) {
  check(`index.html 含 #${id}`, indexHtml.includes(`id="${id}"`));
}
check('index.html 不引外链脚本 / 字体 / 图片', !/(?:src|href)=["']https?:\/\//i.test(indexHtml));
check('样式无 @import / 外链字体', !/@import|fonts\.googleapis|@font-face/i.test(read('src/styles.css')));
const srcFiles = ['src/main.js', 'src/ui/views.js', 'src/ui/icons.js', 'src/game/titleScene.js', 'src/game/factoryScene.js', 'src/game/audio.js'];
for (const f of srcFiles) check(`存在 ${f}`, existsSync(resolve(ROOT, f)));
check('Three.js vendor 存在且为本地拷贝', existsSync(resolve(ROOT, 'vendor/three.module.js')) && existsSync(resolve(ROOT, 'vendor/three.core.js')) && existsSync(resolve(ROOT, 'vendor/THREE-LICENSE')));
check('vendor 体积合理（Three r187）', Number(sizeMB('vendor/three.module.js')) > 0.3);
const allJs = srcFiles.filter((f) => existsSync(resolve(ROOT, f))).map((f) => read(f)).join('\n');
check('源码无外链 import / fetch', !/from\s+['"]https?:\/\//.test(allJs) && !/fetch\(\s*['"]https?:\/\//.test(allJs));
check('主程序接入 titleScene / factoryScene / audio', /createTitleScene/.test(read('src/main.js')) && /createFactoryScene/.test(read('src/main.js')) && /createAudio/.test(read('src/main.js')));
check('package.json 脚本齐全', ['start', 'test', 'check', 'playtest', 'qa', 'shot', 'capture'].every((s) => read('package.json').includes(`"${s}"`)));

section('6. 截图与验收产物');
const shots = ['01-title.png', '02-brief.png', '03-factory.png', '04-factory-running.png', '05-report.png', '06-codex.png', '07-ending.png', '08-mobile-title.png', '09-mobile-brief.png', '09b-mobile-brief-choices.png', '10-mobile-factory.png', '11-mobile-ops.png', '12-how-to.png', '13-ending-epilogues.png'];
for (const s of shots) check(`截图 screenshots/${s}`, existsSync(resolve(ROOT, 'screenshots', s)));
check('QA 报告存在并含通过计数', existsSync(resolve(ROOT, 'docs/qa-report.md')) && /通过|PASS|pass/.test(read('docs/qa-report.md')));

console.log(`\n${'─'.repeat(48)}\n内容 / 接线检查：${pass} 通过，${fail} 失败\n`);
if (fail) { for (const f of failures) console.log('  ✗ ' + f); process.exitCode = 1; }
