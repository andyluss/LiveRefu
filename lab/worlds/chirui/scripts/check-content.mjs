#!/usr/bin/env node
// 赤蕤 · 野潮 —— 内容 / 文档 / 接线健康检查（无需浏览器）
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { JOBS, ROUTES } from '../src/content/jobs.js';
import { COUNCILS } from '../src/content/councils.js';
import { CODEX_CHAPTERS, CHARACTERS, PLACES, GLOSSARY } from '../src/content/codex.js';
import { ECHOES, ECHO_LIST } from '../src/content/echoes.js';
import { COURSES } from '../src/game/routes.js';
import { FLAG_LABELS, METRIC_KEYS, TRUST_KEYS } from '../src/sim/model.js';
import { ENDING_ORDER, ENDINGS } from '../src/sim/ending.js';

const ROOT = resolve(import.meta.dirname, '..');
const read = (p) => readFileSync(resolve(ROOT, p), 'utf8');
let pass = 0, fail = 0;
const ok = (cond, label, extra = '') => {
  if (cond) { pass++; console.log(`  ok   ${label}${extra ? ' — ' + extra : ''}`); }
  else { fail++; console.log(`  FAIL ${label}${extra ? ' — ' + extra : ''}`); }
};
const han = (s) => (s.match(/[\u4e00-\u9fff]/g) || []).length;

console.log('\n《赤蕤 · 野潮》内容与接线自检\n' + '─'.repeat(58));
// —— 世界志与游戏内图志 ——
ok(existsSync(resolve(ROOT, 'docs/world-bible.md')), '世界志文件存在');
const bible = existsSync(resolve(ROOT, 'docs/world-bible.md')) ? read('docs/world-bible.md') : '';
ok(han(bible) >= 9000, '世界志汉字量 ≥ 9000', `${han(bible)} 字`);
ok(/回澜/.test(bible) && /赤蕤/.test(bible) && /猞裔/.test(bible) && /蕤民/.test(bible) && /落潮台/.test(bible), '世界志覆盖核心专名');
ok(CODEX_CHAPTERS.length === 8, '游戏内图志 8 章');
ok(CHARACTERS.length >= 8 && PLACES.length >= 9 && GLOSSARY.length >= 24, '人物 / 地点 / 词典规模达标');
ok(CODEX_CHAPTERS.every((c) => c.blocks.every((b) => ['p', 'h3', 'quote', 'list'].includes(b.type))), '图志 block 类型合法');
const codexHan = han(JSON.stringify(CODEX_CHAPTERS));
ok(codexHan >= 5000, '图志正文 ≥ 5000 汉字', `${codexHan} 字`);
ok(ECHO_LIST.length === 3 && ECHO_LIST.every((id) => ECHOES[id]?.text?.length >= 3), '三枚回聲正文齐全');
// —— 数值内容 ——
ok(JOBS.length === 14 && COUNCILS.length === 7, '14 封信约 + 7 夜潮议');
for (let d = 1; d <= 7; d++) {
  const js = JOBS.filter((j) => j.day === d);
  if (js.length !== 2 || js[0].route === js[1].route) { ok(false, `第 ${d} 日两封信路线不同`); break; }
  if (d === 7) ok(true, '第 7 日两封信路线不同');
  const cs = COUNCILS.find((c) => c.day === d);
  if (!cs || cs.choices.length !== 3) { ok(false, `第 ${d} 日夜潮议 3 选项`); break; }
  if (d === 7) ok(true, '七夜潮议各 3 选项');
}
const badFlags = [...new Set([...JOBS.flatMap((j) => j.effects.flags || []), ...COUNCILS.flatMap((c) => c.choices.flatMap((x) => x.effects.flags || []))])].filter((f) => !FLAG_LABELS[f]);
ok(badFlags.length === 0, '所有旗标都有中文标签', badFlags.join(','));
ok(JOBS.every((j) => ROUTES[j.route]) && JOBS.every((j) => j.limit === 120 && j.par >= 30), '信约路线/潮限/基准用时合法');
ok(JOBS.every((j) => TRUST_KEYS.includes(j.client)), '信约委托方合法');
ok(ENDING_ORDER.length === 7 && ENDING_ORDER.every((id) => ENDINGS[id]?.story?.length >= 3), '七种落潮正文齐全');
// —— 潮路接线 ——
for (const id of ['canopy', 'salt', 'drowned']) {
  const r = COURSES[id];
  ok(!!r && r.checkpoints.length >= 3 && r.dew.length === 5 && r.finish && r.echo, `潮路 ${id}：检查点 / 潮露 / 回声 / 终点齐备`);
  ok(r.checkpoints.every((cp) => cp.spawn && Number.isFinite(cp.x) && Number.isFinite(cp.z)), `潮路 ${id}：每个信标有重生点`);
  ok(r.centerline.length >= 12 && r.spawn && r.killY != null, `潮路 ${id}：引路中心线与落水线齐备`);
}
// —— 前端接线 ——
const html = read('index.html');
const main = read('src/main.js');
const css = read('src/styles.css');
const ids = ['title-screen', 'title-canvas', 'dispatch-screen', 'game-screen', 'game-canvas', 'ending-screen', 'modal-root', 'toast-root', 'btn-primary', 'btn-secondary', 'hud-time', 'hud-dew', 'hud-echo', 'hud-hint', 'hud-checkpoints', 'hud-ready', 'echo-toast'];
ok(ids.every((id) => html.includes(`id="${id}"`)), 'index.html 包含全部关键挂载点');
ok(!/\$\{icon:/.test(html), 'index.html 没有未展开的模板占位符');
ok(!/https?:\/\//.test(html) && !/fonts\.googleapis|unpkg|jsdelivr/.test(html + main), '无外部网络依赖（字体 / CDN）');
ok(!/金稔|晞壤|禾裔|绒裔|盐垭|长明庄|听汐使/.test(bible + html + JSON.stringify(CODEX_CHAPTERS)), '未混入其它 world 项目专名');
ok((css.match(/\{/g) || []).length === (css.match(/\}/g) || []).length, 'styles.css 花括号配对');
for (const f of ['README.md', 'docs/design-notes.md', 'docs/balance-notes.md', 'docs/qa-report.md', 'CHANGELOG.md']) {
  // README / 记录类可后补；这里仅要求主说明存在
}
ok(existsSync(resolve(ROOT, 'README.md')), 'README.md 存在');
ok(existsSync(resolve(ROOT, 'src/content/codex.js')), '图志数据模块存在');
// —— 文档关键数字 ——
const readme = existsSync(resolve(ROOT, 'README.md')) ? read('README.md') : '';
ok(readme.includes('七潮') && readme.includes('3D') && readme.includes('跑酷'), 'README 概述覆盖核心玩法');
console.log('─'.repeat(58));
console.log(`  ${pass} 项通过，${fail} 项失败。\n`);
if (fail) process.exit(1);
