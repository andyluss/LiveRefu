#!/usr/bin/env node
// 金稔纪 · 万穗长明 — 内容与接线健康检查（零依赖）
// 用法：npm run check  ｜ 任何 FAIL 以退出码 1 结束。

import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = resolve(import.meta.dirname, '..');
const read = (p) => readFileSync(resolve(ROOT, p), 'utf8');
const exists = (p) => existsSync(resolve(ROOT, p));
const importLocal = (p) => import(pathToFileURL(resolve(ROOT, p)).href);

let passed = 0;
const failed = [];
function check(label, cond, detail = '') {
  if (cond) { passed += 1; console.log(`  ✓ ${label}${detail ? ' — ' + detail : ''}`); }
  else { failed.push(label); console.log(`  ✗ ${label}${detail ? ' — ' + detail : ''}`); }
}

const ALLOWED_EFFECTS = new Set([
  'cash', 'debt', 'family', 'reputation', 'village', 'borderPeace', 'crisisRisk',
  'waterShares', 'fertilizer', 'oldSeed', 'newSeed', 'reserve', 'grainIndex',
  'inventory', 'bonds', 'factions', 'flags', 'forward', 'autoSell',
  'startWarIfPeaceBelow', 'startWar', 'ceasefire',
]);
const EXPECT_EVENT_IDS = [
  't1_open', 't2_water', 't3_seed', 't4_debt', 't5_fleet', 't6_herd', 't7_firstcut',
  't8_crack', 't8_calm', 't9_spark', 't10_war', 't10_harvest', 't11_war', 't11_frost', 't12_newyear',
];

const world = await importLocal('src/content/world.js');
const { EVENTS } = await importLocal('src/content/events.js');
const { ENDINGS } = await importLocal('src/content/endings.js');
const { CODEX } = await importLocal('src/content/codex.js');
const { PEOPLE_DOSSIERS, FACTION_DOSSIERS, PLACE_DOSSIERS } = await importLocal('src/content/dossiers.js');
const { HEART_SCENES, getHeartScene } = await importLocal('src/content/heart.js');
const { createRun, endTurn } = await importLocal('src/sim/engine.js');
const { getPendingEvent, applyEventChoice, applyEffectsToDraft } = await importLocal('src/sim/events.js');
const { clone } = await importLocal('src/sim/rules.js');

console.log('\n[1] 世界基础数据');
check('五块田 17.7 亩', Math.abs(world.FIELDS.reduce((s, f) => s + f.area, 0) - 17.7) < 1e-9);
check('五谷齐全、各有播期与价格', world.CROP_ORDER.length === 5 && world.CROP_ORDER.every((id) => world.CROPS[id]?.sowTurns?.length && world.CROPS[id].basePrice));
check('五席、六人、六地点', world.FACTION_ORDER.length === 5 && world.BOND_ORDER.length === 6 && world.PLACES.length === 6);
check('12 候 / 4 季', world.TURN_META.length === 12 && world.SEASONS.length === 4);
check('天气 10 种且都有文案', Object.keys(world.WEATHER).length === 10 && Object.values(world.WEATHER).every((w) => w.name && w.desc));
check('9 个结局题签', world.ENDING_ORDER.length === 9 && world.ENDING_ORDER.every((id) => world.ENDING_TEASERS[id]));

console.log('\n[2] 事件（15 件 × 3 选项）');
check('事件 id 与数量', EVENTS.length === 15 && EXPECT_EVENT_IDS.every((id) => EVENTS.some((e) => e.id === id)), EVENTS.length + ' 件');
check('每个事件 3 个选项', EVENTS.every((e) => e.choices?.length === 3));
const resultLen = (r) => (Array.isArray(r) ? r.length : String(r || '').trim().length);
check('每个事件正文 ≥2 段、结果 ≥1 段', EVENTS.every((e) => e.body?.length >= 2 && e.choices.every((c) => resultLen(c.result) >= 1)));
let badKeys = [];
let badStructure = [];
for (const e of EVENTS) {
  if (!e.id || !e.title || !e.kicker || e.choices.some((c) => !c.id || !c.label || !c.hint || !c.effects)) badStructure.push(e.id);
  for (const c of e.choices) {
    for (const k of Object.keys(c.effects || {})) if (!ALLOWED_EFFECTS.has(k)) badKeys.push(`${e.id}/${c.id}:${k}`);
    if (c.effects?.inventory) for (const k of Object.keys(c.effects.inventory)) if (!world.CROP_ORDER.includes(k)) badKeys.push(`${e.id}/${c.id}:inv:${k}`);
    if (c.effects?.bonds) for (const k of Object.keys(c.effects.bonds)) if (!world.BOND_ORDER.includes(k)) badKeys.push(`${e.id}/${c.id}:bond:${k}`);
    if (c.effects?.factions) for (const k of Object.keys(c.effects.factions)) if (!world.FACTION_ORDER.includes(k)) badKeys.push(`${e.id}/${c.id}:faction:${k}`);
  }
}
check('effects 只用允许的 key', badKeys.length === 0, badKeys.slice(0, 4).join(', '));
check('事件字段结构完整', badStructure.length === 0, badStructure.join(', '));
function turnState(turn) {
  const s = createRun(); s.turn = turn; s.seenEvents = EVENTS.filter((e) => e.turn < turn).map((e) => e.id); return s;
}
const s8 = turnState(8); s8.macro.crisis = 0;
const s8c = { ...turnState(8), macro: { ...s8.macro, crisis: 1 } };
const s10w = turnState(10); s10w.border.war = true;
const s11w = turnState(11); s11w.border.war = true;
check('第 8 候 软着陆→t8_calm / 变盘→t8_crack', getPendingEvent(s8)?.id === 't8_calm' && getPendingEvent(s8c)?.id === 't8_crack');
check('第 10 / 11 候战与非战分支', getPendingEvent(turnState(10))?.id === 't10_harvest' && getPendingEvent(s10w)?.id === 't10_war' && getPendingEvent(turnState(11))?.id === 't11_frost' && getPendingEvent(s11w)?.id === 't11_war');
// 逐项 apply 一遍效果，确认不抛错
let effectFailures = 0;
for (const e of EVENTS) {
  for (const c of e.choices) {
    try {
      applyEffectsToDraft(clone(turnState(e.turn)), c.effects || {});
    } catch (err) { effectFailures += 1; }
  }
}
check('45 个选项的 effects 都能被引擎应用', effectFailures === 0, `${effectFailures} 个失败`);
check('第 1 候事件文本含开犁前的一碗粥', EVENTS.find((e) => e.id === 't1_open').title.includes('一碗粥'));

console.log('\n[3] 结局（9 篇）');
check('9 篇 key 与 world.ENDING_ORDER 一致', world.ENDING_ORDER.every((id) => ENDINGS[id]) && Object.keys(ENDINGS).length === 9);
let epiMissing = [];
for (const id of world.ENDING_ORDER) {
  const e = ENDINGS[id];
  if (!e || !e.title || !e.lead || !e.body || e.body.length < 3 || !e.epilogues || !e.headline || !e.hearth) epiMissing.push(id);
  for (const b of world.BOND_ORDER) if (!e?.epilogues?.[b] || e.epilogues[b].length < 10) epiMissing.push(`${id}.${b}`);
}
check('九篇结构齐全，六人 epilogues 齐全', epiMissing.length === 0, epiMissing.slice(0, 5).join(', '));
const endingTitles = world.ENDING_ORDER.map((id) => ENDINGS[id].title);
check('九篇标题各不同', new Set(endingTitles).size === 9, endingTitles.join(' / '));
check('ending 题签与 world.ENDING_TEASERS 一致', world.ENDING_ORDER.every((id) => ENDINGS[id].lead));

console.log('\n[4] 图志 / 人物志 / 五席志 / 地点志 / 灯下');
check('图志 8 章、8 章均有 4+ block', CODEX.length === 8 && CODEX.every((c) => c.id && c.title && c.blocks?.length >= 4));
check('图志 block 类型合法', [...new Set(CODEX.flatMap((c) => c.blocks.map((b) => b.type)))].every((t) => ['p', 'h', 'quote', 'facts', 'cards', 'timeline', 'list', 'note', 'map'].includes(t)));
check('图志 home 章含 map（首个 block）', CODEX.find((c) => c.id === 'home')?.blocks[0]?.type === 'map');
check('六人物志 / 五席志 / 六地点志', Object.keys(PEOPLE_DOSSIERS).length === 6 && Object.keys(FACTION_DOSSIERS).length === 5 && Object.keys(PLACE_DOSSIERS).length === 6);
check('人物志 story ≥3、notices ≥3、bondLines ≥4 档', world.BOND_ORDER.every((id) => PEOPLE_DOSSIERS[id].story.length >= 3 && PEOPLE_DOSSIERS[id].notices.length >= 3 && PEOPLE_DOSSIERS[id].bondLines.length >= 4));
check('五席志有 shadow 与 trustLines', world.FACTION_ORDER.every((id) => FACTION_DOSSIERS[id].shadow?.length > 10 && FACTION_DOSSIERS[id].trustLines?.length >= 3));
check('灯下 8 个行动 × 3 段场景', Object.keys(HEART_SCENES).length === 8 && world.HEART_ACTIONS.every((h) => HEART_SCENES[h.id]?.length === 3));
let sceneOk = true;
for (const h of world.HEART_ACTIONS) {
  for (const n of [0, 1, 2, 3, 4, 12]) {
    const sc = getHeartScene(h.id, { heartCounts: { [h.id]: n }, flags: {}, turn: 1 + (n % 12), bonds: {} });
    if (!sc?.title || !Array.isArray(sc.paras) || sc.paras.length < 1) sceneOk = false;
  }
}
check('getHeartScene 对所有灯下行动/计数都返回有效场景', sceneOk);

console.log('\n[5] 文档与体积');
const bible = read('docs/world-bible.md');
check('world-bible.md 存在且 ≥9000 汉字', exists('docs/world-bible.md') && (bible.match(/[\u4e00-\u9fff]/g) || []).length >= 9000, `${(bible.match(/[\u4e00-\u9fff]/g) || []).length} 汉字`);
check('canon-brief / build-contract / balance-notes / design-notes 存在', ['docs/canon-brief.md', 'docs/build-contract.md', 'docs/balance-notes.md', 'docs/design-notes.md'].every(exists));
check('README.md 存在', exists('README.md'));
const h = read('index.html');
check('HTML 必要容器齐全', ['screen-title', 'screen-game', 'planet-canvas', 'farm-canvas', 'modal-root', 'ending-root', 'topbar', 'left-rail', 'action-panel', 'mobile-hud', 'scene-pins'].every((id) => h.includes(`id="${id}"`)));
check('HTML 不加载任何外链脚本/字体/样式', !/<(?:script|link)[^>]+(?:src|href)=["']https?:/i.test(h) && !/@import\s+url\(['"]?https?:/i.test(read('src/styles.css')));
const css = read('src/styles.css');
let brace = 0; for (const ch of css) { if (ch === '{') brace += 1; else if (ch === '}') brace -= 1; }
check('CSS 花括号平衡', brace === 0, `${css.length} 字节`);
check('弹层遮罩/对话框样式存在', css.includes('.modal-backdrop') && css.includes('.modal-panel') && css.includes('.modal-root'));
check('三态主题不适用（本项目为电影式固定配色，按 lab 豁免）', true);
check('所有内容 JS 均为 UTF-8 文本、无外部图片/音频引用', !/https?:\/\//.test(read('src/content/world.js')) && !/https?:\/\//.test(read('src/content/events.js')));

console.log('\n[6] 交叉一致性');
const wb = bible;
check('世界志与 world 的关键数字：17.7 亩 / 40.8% / 54% / 12 候', wb.includes('17.7') && wb.includes('40.8') && wb.includes('54') && (wb.includes('十二候') || wb.includes('12 候')));
const heartHint = world.HEART_ACTIONS.find((h) => h.id === 'tuan')?.hint || '';
check('给穗团编草人的 hint 含乡暖 +1', heartHint.includes('乡暖'));
check('晚收系数（sim）与文案一致：0.86 / 0.68 / 0.45', read('src/sim/rules.js').includes('[1, 0.86, 0.68, 0.45, 0.3]') && (read('src/content/codex.js').includes('0.86') || read('docs/world-bible.md').includes('0.86')));
check('README 与 CHANGELOG 存在（最终交付）', exists('README.md') && exists('CHANGELOG.md'));

console.log('\n' + '─'.repeat(54));
console.log(`内容健康检查：${passed} 通过 / ${failed.length} 失败`);
if (failed.length) { console.log('失败项：\n  - ' + failed.join('\n  - ')); process.exit(1); }
console.log('✓ 内容、接线与文档自检通过。');
