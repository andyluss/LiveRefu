// 内容完整性：厂志、八结局、十班文本与正典数字。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { CODEX, CODEX_COUNTS, CODEX_TOTAL } from '../src/content/codex.js';
import { ENDINGS, END_META, ENDING_ORDER } from '../src/content/endings.js';
import { SHIFTS } from '../src/content/shifts.js';
import { ITEMS, MACHINES, LAYOUT, START_CASH, START_STATS, MAX_POWER_UPGRADES, POWER_UPGRADE_COST } from '../src/sim/constants.js';

const ROOT = resolve(import.meta.dirname, '..');
const stripMd = (s) => s.replace(/[#>*`\-_[\]()|]/g, '').replace(/\s+/g, '');
const cjk = (s) => (s.match(/[\u4e00-\u9fff]/g) || []).length;

test('厂志：八栏顺序、条目规模、字段完整、ID 唯一', () => {
  assert.deepEqual(CODEX.map((s) => s.id), ['system', 'moon', 'places', 'life', 'people', 'rules', 'machines', 'matter']);
  assert.deepEqual(CODEX.map((s) => s.label), ['星系', '锭月', '场所', '众生', '人物', '规矩', '机器', '物料']);
  assert.equal(CODEX_TOTAL, 76);
  assert.equal(CODEX_COUNTS.system, 10); assert.equal(CODEX_COUNTS.moon, 9);
  const ids = new Set();
  let total = 0;
  for (const sec of CODEX) {
    assert.ok(sec.en && sec.blurb && sec.entries.length >= 7, `${sec.id} 栏目信息不足`);
    for (const e of sec.entries) {
      total++;
      assert.ok(!ids.has(e.id), `重复 codex id: ${e.id}`); ids.add(e.id);
      assert.match(e.id, /^[a-z][a-z0-9_]*$/);
      assert.ok(e.kicker && e.title && e.summary, `${e.id} 缺字段`);
      assert.ok(e.summary.length <= 42, `${e.id} summary 过长 ${e.summary.length}`);
      assert.ok(Array.isArray(e.paras) && e.paras.length >= 1, `${e.id} 缺正文`);
      for (const p of e.paras) assert.ok(typeof p === 'string' && p.length >= 25, `${e.id} 段落过短`);
      if (e.facts) for (const f of e.facts) { assert.ok(Array.isArray(f) && f.length === 2 && typeof f[0] === 'string' && typeof f[1] === 'string', `${e.id} facts 非法`); }
      if (e.quote) assert.ok(typeof e.quote === 'string' && e.quote.length > 2);
    }
  }
  assert.equal(total, CODEX_TOTAL);
  assert.ok(total >= 65 && total <= 80);
});

test('厂志覆盖关键正典实体，且不写“结局”重复栏', () => {
  const all = CODEX.flatMap((s) => s.entries);
  const text = all.map((e) => `${e.title} ${e.kicker} ${e.summary} ${e.paras.join(' ')} ${(e.facts || []).flat().join(' ')}`).join('\n');
  for (const term of ['熔青', '白炉', '钴穹', '锭月', '远炉带', '翡陵', '穗汀', '潮垣', '砂枢', '七十三', '静默年', '铆轨', '三签约', '焦钞', '薄壳服', '磁绒猫', '余栗', '阿矩', '小锡', '祝菱', '阿铆', '陆铎', '余灯', '采冰井', '裂解塔', '冷媒站', '总装台', '星核点火芯', '冰晶', '冷媒罐']) {
    assert.ok(text.includes(term), `厂志遗漏关键词：${term}`);
  }
  for (const e of all) {
    assert.ok(!/这是.*结局|交班结局/.test(e.kicker), `${e.id} 在厂志里重复写结局`);
  }
});

test('八结局：顺序、字段、篇幅、tone 与五条人物后日谈', () => {
  assert.deepEqual(ENDING_ORDER, ['broke', 'revoked', 'longshift', 'wartime', 'coop', 'machineguild', 'model', 'dusk']);
  assert.equal(Object.keys(ENDINGS).length, 8);
  assert.equal(Object.keys(END_META).length, 8);
  const tones = new Set();
  for (const [i, id] of ENDING_ORDER.entries()) {
    const e = ENDINGS[id]; const m = END_META[id];
    assert.equal(e.id, id); assert.equal(e.no, m.no); assert.equal(e.no, String(i + 1).padStart(2, '0'));
    assert.ok(e.title === m.title && e.en === m.en && e.tone === m.tone);
    assert.ok(m.hint.length >= 6 && m.epigraph === e.epigraph);
    assert.ok(e.kicker && e.epigraph && e.closing);
    assert.ok(Array.isArray(e.paras) && e.paras.length >= 4);
    for (const p of e.paras) assert.ok(cjk(p) >= 60, `${id} 段落过短`);
    assert.equal(e.epilogues.length, 5, `${id} 应有五位人物的后日谈`);
    const whos = e.epilogues.map((x) => x.who);
    assert.equal(new Set(whos).size, 5, `${id} 后日谈人物重复`);
    for (const ep of e.epilogues) {
      assert.ok(ep.who && ep.role && ep.text && cjk(ep.text) >= 30, `${id} 后日谈不完整`);
    }
    assert.ok(!tones.has(e.tone), `tone 重复 ${e.tone}`); tones.add(e.tone);
  }
  const CAST = ['余栗', '阿矩', '小锡', '祝菱', '阿铆', '陆铎', '余灯'];
  for (const id of ENDING_ORDER) {
    for (const ep of ENDINGS[id].epilogues) assert.ok(CAST.includes(ep.who), `${id} 后日谈出现陌生人物 ${ep.who}`);
    for (const must of ['余栗', '阿矩', '小锡']) assert.ok(ENDINGS[id].epilogues.some((x) => x.who === must), `${id} 缺固定人物 ${must}`);
  }
  const seenWho = new Set(ENDING_ORDER.flatMap((id) => ENDINGS[id].epilogues.map((x) => x.who)));
  for (const who of CAST) assert.ok(seenWho.has(who), `人物 ${who} 应在八结局的后日谈里至少出现一次`);
});

test('十班结构、剧情关键词与数值硬约束', () => {
  assert.equal(SHIFTS.length, 10);
  const names = ['试车班', '冷媒班', '试制班', '抽检班', '战时班', '停堆班', '三签班', '挤兑班', '停火班', '点火班'];
  assert.deepEqual(SHIFTS.map((s) => s.name), names);
  const orders = [
    { ice: 10, steel: 4 }, { coolant: 5, steel: 4 }, { core: 2, coolant: 3 }, { core: 5, coolant: 4 },
    { core: 6, coil: 4 }, { coolant: 8, core: 4 }, { core: 7, coolant: 6 }, { core: 8, coolant: 6 }, { core: 9, coolant: 8 }, { core: 12, coolant: 8 },
  ];
  for (const [i, s] of SHIFTS.entries()) {
    const got = Object.fromEntries(s.order.map((l) => [l.item, l.qty]));
    assert.deepEqual(got, orders[i], `${s.name} 工单与正典不符`);
    for (const k of Object.keys(got)) assert.ok(ITEMS[k]);
    assert.equal(s.choices.length, 3);
    assert.equal(s.choices.filter((c) => c.flag === 'three_sign').length, i === 6 ? 1 : 0);
  }
  assert.equal(SHIFTS[4].choices.find((c) => c.id === 's05_overtime').mods.speed, 1.12);
  assert.equal(SHIFTS[5].powerDelta, -6);
  assert.equal(SHIFTS[6].choices.find((c) => c.flag === 'three_sign').id, 's07_three_sign');
  const allText = SHIFTS.map((s) => `${s.headline} ${s.deck} ${s.lead} ${s.tickers.map((t) => t.text).join(' ')} ${s.choices.map((c) => `${c.label} ${c.desc} ${c.outcome}`).join(' ')} ${s.aftermath}`).join('\n');
  for (const term of ['三签约', '铆轨', '静默年', '白炉四期', '焦钞', '三号车间', '第七码头', '落霜街', '白炉', '钴穹', '锭月', '班盟', '机工自治会', '总社', '月政厅', '薄壳服']) {
    assert.ok(allText.includes(term), `十班文本遗漏 ${term}`);
  }
  const narrative = SHIFTS.map((s) => `${s.headline}${s.lead}${s.choices.map((c) => c.desc + c.outcome).join('')}${s.aftermath}`).join('');
  assert.ok(narrative.length > 4000, `十班正文体量不足：${narrative.length}`);
  assert.ok(allText.length > 6000, `十班文本总量不足：${allText.length}`);
});

test('数值与正典：初始状态、车间节点、设备表、价格与升级', () => {
  assert.equal(START_CASH, 320);
  assert.deepEqual(START_STATS, { credit: 54, labor: 50, machine: 46, tension: 22, boom: 58 });
  assert.equal(LAYOUT.cols, 13); assert.equal(LAYOUT.rows, 9);
  assert.equal(LAYOUT.nodes.length, 9);
  assert.equal(LAYOUT.dock.x, 12); assert.equal(LAYOUT.dock.y, 4);
  assert.equal(ITEMS.core.price, 58); assert.equal(ITEMS.coolant.price, 22); assert.equal(ITEMS.ice.price, 2);
  assert.equal(MACHINES.assembler.cycle, 6.0); assert.equal(MACHINES.assembler.power, 6); assert.equal(MACHINES.assembler.cost, 52);
  assert.equal(MACHINES.winder.cycle, 4.2); assert.equal(MACHINES.arc.cycle, 3.4); assert.equal(MACHINES.belt.cost, 1);
  assert.equal(MAX_POWER_UPGRADES, 6); assert.equal(POWER_UPGRADE_COST, 28);
});

test('文档交付物存在且体量达标（世界志 / 正典 / 说明）', () => {
  const must = ['README.md', 'CHANGELOG.md', 'docs/world-bible.md', 'docs/canon-brief.md', 'docs/design-notes.md', 'docs/balance-notes.md', 'docs/qa-report.md'];
  for (const f of must) assert.ok(existsSync(resolve(ROOT, f)), `缺文档 ${f}`);
  const bible = readFileSync(resolve(ROOT, 'docs/world-bible.md'), 'utf8');
  assert.ok(cjk(bible) >= 12000, `世界志汉字数不足：${cjk(bible)}`);
  assert.ok(bible.includes('风物词典'), '世界志应有风物词典');
  const canon = readFileSync(resolve(ROOT, 'docs/canon-brief.md'), 'utf8');
  assert.ok(cjk(canon) >= 6000, `正典过短：${cjk(canon)}`);
  assert.ok(canon.includes('白炉') && canon.includes('钴穹') && canon.includes('锭月'));
  // 文档不得写错世界观核心事实
  const text = `${bible}\n${canon}`;
  assert.ok(text.includes('0.42 atm') || text.includes('0.42atm') || text.includes('0.42 个大气压') || text.includes('0.42'));
});
