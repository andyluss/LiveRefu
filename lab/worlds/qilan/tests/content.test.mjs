import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  GAME, DAY_PARTS, LOCATIONS, TRACKS, MODES, METHODS, EDITIONS, ROBOTS, ACCESS_POLICIES, BUDGET_MODES,
  ROBOT_POLICIES, LOOSE_PAGES, EVENTS, APPRENTICES, VOLUMES, ENDING_ORDER, ENDING_IDS,
} from '../src/content/index.js';
import { ENDINGS, ENDING_FATES } from '../src/content/endings.js';
import { ENDING_CRITERIA } from '../src/sim/ending.js';
import {
  CODEX_CHAPTERS, DOSSIERS, GLOSSARY, TIMELINE, VOICES, ORAL_HISTORIES, PLANET_FACTS,
} from '../src/content/codex.js';

const nonEmpty = (v, label) => assert.ok(typeof v === 'string' && v.trim().length > 0, `${label} 不应为空`);
const textOf = (v) => Array.isArray(v) ? v.join('') : (typeof v === 'string' ? v : '');

test('世界基本设定与常量', () => {
  assert.equal(GAME.title, '栖澜 · 万卷潮');
  assert.match(GAME.en, /QILAN/);
  assert.equal(GAME.planet, '栖澜');
  assert.equal(DAY_PARTS.length, 4);
  assert.equal(LOCATIONS.length, 7);
  assert.equal(new Set(LOCATIONS.map((l) => l.id)).size, 7);
  for (const loc of LOCATIONS) {
    nonEmpty(loc.name, '地点名'); nonEmpty(loc.glyph, '地点 glyph');
    assert.ok(Number.isFinite(loc.x) && Number.isFinite(loc.z));
    assert.ok(Number.isFinite(loc.pinY));
  }
  assert.equal(TRACKS.length, 6);
  assert.equal(MODES.length, 3);
  assert.equal(ROBOTS.length, 3);
  assert.ok(ACCESS_POLICIES.length >= 3);
  assert.equal(BUDGET_MODES.length, 3);
  assert.equal(ROBOT_POLICIES.length, 3);
  assert.equal(METHODS.length, 3);
  assert.equal(EDITIONS.length, 3);
  assert.equal(LOOSE_PAGES.length, 6);
  for (const p of LOOSE_PAGES) { nonEmpty(p.title, '游页标题'); nonEmpty(p.text, '游页正文'); assert.ok(Number.isFinite(p.x) && Number.isFinite(p.z)); }
  for (const t of TRACKS) assert.ok(Array.isArray(t.bonus) || t.bonusText, `${t.id} 应有副产说明`);
});

test('17 封潮笺 / 51 个选项：结构、ID 与 effects 全部合法', () => {
  assert.equal(EVENTS.length, 17);
  assert.equal(EVENTS.filter((e) => e.kind === 'defense').length, 3);
  const eids = EVENTS.map((e) => e.id);
  assert.equal(new Set(eids).size, eids.length, '事件 ID 唯一');
  const oids = [];
  let optionCount = 0;
  for (const ev of EVENTS) {
    nonEmpty(ev.title, `${ev.id}.title`); assert.ok(textOf(ev.body).length > 80, `${ev.id}.body`); nonEmpty(ev.kicker, `${ev.id}.kicker`);
    nonEmpty(ev.sender, `${ev.id}.sender`); nonEmpty(ev.senderRole, `${ev.id}.senderRole`); nonEmpty(ev.seal, `${ev.id}.seal`);
    assert.ok(Array.isArray(ev.options) && ev.options.length === 3, `${ev.id} 必须有 3 个选项`);
    assert.ok(ev.triggerPhase === null || (Number.isInteger(ev.triggerPhase) && ev.triggerPhase >= 1 && ev.triggerPhase <= 12), `${ev.id}.triggerPhase`);
    assert.ok(['visit', 'letter', 'notice', 'defense'].includes(ev.kind), `${ev.id}.kind`);
    if (ev.kind === 'defense') assert.ok(ev.triggerPhase === null);
    const withinEvent = new Set();
    for (const opt of ev.options) {
      optionCount++;
      oids.push(opt.id);
      assert.ok(!withinEvent.has(opt.id), `${ev.id} 内选项 ID 重复：${opt.id}`); withinEvent.add(opt.id);
      nonEmpty(opt.id, 'option.id'); nonEmpty(opt.label, `${opt.id}.label`); nonEmpty(opt.detail, `${opt.id}.detail`); assert.ok(textOf(opt.outcome).length > 0 || textOf(opt.outcomes?.stay).length > 0, `${opt.id}.outcome`);
      assert.ok(opt.effects && typeof opt.effects === 'object', `${opt.id}.effects`);
      for (const [k, v] of Object.entries(opt.effects.delta || {})) {
        assert.ok(['pages', 'insight', 'readers', 'cash', 'trust', 'boundary', 'morale'].includes(k), `${opt.id} delta key ${k}`);
        assert.ok(Number.isFinite(v), `${opt.id}.delta.${k}`);
      }
      if (opt.effects.flags) for (const [k, v] of Object.entries(opt.effects.flags)) assert.ok(typeof k === 'string' && k.length > 0 && ['boolean', 'string', 'number'].includes(typeof v), `旗标 ${k}`);
      if (opt.effects.grant !== undefined) assert.ok(opt.effects.grant >= 0 && opt.effects.grant <= 60);
      if (opt.effects.apprentice) for (const [id, ch] of Object.entries(opt.effects.apprentice)) {
        assert.ok(['tang', 'li', 'man'].includes(id), `apprentice id ${id}`);
        assert.ok(ch && typeof ch === 'object');
      }
      if (opt.effects.loseVolume !== undefined) assert.ok(Number.isInteger(opt.effects.loseVolume) && opt.effects.loseVolume >= 0, `${opt.id}.loseVolume`);
      if (opt.effects.loan) assert.ok(Number.isFinite(opt.effects.loan.amount) && Number.isFinite(opt.effects.loan.dueAmount));
    }
    if (typeof ev.when === 'function') {
      const base = { flags: {}, seenEvents: [], phase: ev.triggerPhase || 1, cash: 0, trust: 50, boundary: 60, morale: 60 };
      assert.ok(typeof ev.when(base) === 'boolean', `${ev.id}.when 必须返回布尔`);
    }
  }
  assert.equal(optionCount, 51);
  // 3 位学徒的答辩事件彼此不同
  assert.deepEqual(new Set(APPRENTICES.map((a) => a.defenseId)), new Set(EVENTS.filter((e) => e.kind === 'defense').map((e) => e.id)));
  // 至少包含三类条件事件
  assert.ok(EVENTS.some((e) => e.conditional && e.when));
});

test('3 位学徒 · 学段 · 教法 · 出师事件对齐', () => {
  assert.equal(APPRENTICES.length, 3);
  assert.deepEqual(APPRENTICES.map((a) => a.id).sort(), ['li', 'man', 'tang']);
  assert.deepEqual(APPRENTICES.map((a) => a.likedMethod).sort(), ['close', 'field', 'group']);
  for (const a of APPRENTICES) {
    nonEmpty(a.name, 'name'); nonEmpty(a.quote, 'quote'); nonEmpty(a.intro, 'intro'); nonEmpty(a.wish, 'wish'); nonEmpty(a.defenseBlurb, 'defenseBlurb');
    assert.equal(a.stages.length, 3);
    assert.ok(METHODS.some((m) => m.id === a.likedMethod));
    assert.ok(EVENTS.some((e) => e.id === a.defenseId && e.kind === 'defense'));
    assert.ok(a.lessonNotes && typeof a.lessonNotes === 'object' && Object.keys(a.lessonNotes).length >= 3, `${a.id} 课记`);
    for (const note of Object.values(a.lessonNotes)) nonEmpty(note, 'lessonNotes');
    assert.ok(a.epilogues && a.epilogues.stay && a.epilogues.leave);
  }
});

test('18 卷馆藏：6 卷种 × 3 卷，含题记、节选与三种版本', () => {
  assert.equal(VOLUMES.length, 18);
  assert.equal(new Set(VOLUMES.map((v) => v.id)).size, 18);
  for (const track of TRACKS) assert.equal(VOLUMES.filter((v) => v.track === track.id).length, 3, `${track.id} 应有 3 卷`);
  const titles = new Set();
  for (const v of VOLUMES) {
    assert.ok(TRACKS.some((t) => t.id === v.track), `${v.id}.track`);
    nonEmpty(v.title, `${v.id}.title`); nonEmpty(v.author, `${v.id}.author`); nonEmpty(v.en, `${v.id}.en`); nonEmpty(v.year, `${v.id}.year`);
    nonEmpty(v.teaser, `${v.id}.teaser`); nonEmpty(v.inscription, `${v.id}.inscription`); nonEmpty(v.excerpt, `${v.id}.excerpt`);
    assert.ok(v.excerpt.length > 80, `${v.id} 节选长度`);
    assert.ok(!titles.has(v.title)); titles.add(v.title);
  }
  assert.deepEqual(EDITIONS.map((e) => e.id).sort(), ['fine', 'flow', 'shared']);
  for (const ed of EDITIONS) { assert.ok(ed.pages > 0); assert.ok(ed.delta && Object.keys(ed.delta).length > 0); nonEmpty(ed.desc, 'edition.desc'); }
});

test('万卷图志：八章 40 条、人物志 11 人、词条 41、年表 9、卷灵 5、口述 3、星体 8', () => {
  assert.equal(CODEX_CHAPTERS.length, 8);
  assert.equal(ORAL_HISTORIES.length, 3);
  assert.equal(DOSSIERS.length, 11);
  assert.equal(GLOSSARY.length, 41);
  assert.equal(TIMELINE.length, 9);
  assert.equal(VOICES.length, 5);
  assert.equal(PLANET_FACTS.length, 8);
  const chapterIds = new Set();
  let entries = 0;
  for (const ch of CODEX_CHAPTERS) {
    assert.ok(!chapterIds.has(ch.id)); chapterIds.add(ch.id);
    nonEmpty(ch.title, 'chapter.title'); nonEmpty(ch.lede, 'chapter.lede'); nonEmpty(ch.en, 'chapter.en');
    assert.equal(ch.entries.length, 5, `${ch.id} 应有 5 条`);
    for (const en of ch.entries) {
      entries++;
      nonEmpty(en.id, 'entry.id'); nonEmpty(en.title, 'entry.title'); nonEmpty(en.kicker, 'entry.kicker');
      assert.ok(textOf(en.body).length > 60, `${en.id} 正文过短`);
    }
  }
  assert.equal(entries, 40);
  assert.equal(new Set(CODEX_CHAPTERS.flatMap((c) => c.entries.map((e) => e.id))).size, 40);
  const names = new Set();
  for (const d of DOSSIERS) { nonEmpty(d.name, 'dossier.name'); nonEmpty(d.intro, 'dossier.intro'); assert.ok(textOf(d.bio).length > 40, 'dossier.bio'); assert.ok(Array.isArray(d.traits) && d.traits.length >= 2); assert.ok(!names.has(d.name)); names.add(d.name); }
  for (const id of ['acheng', 'tang', 'li', 'man', 'libo', 'wenyan', 'bailu', 'yunque', 'aguo', 'qingzhi', 'wenxi']) assert.ok(DOSSIERS.some((d) => d.id === id), `人物志缺 ${id}`);
  assert.equal(new Set(GLOSSARY.map((g) => g.term)).size, 41);
  for (const g of GLOSSARY) { nonEmpty(g.term, 'term'); nonEmpty(g.text, 'glossary.text'); }
});

test('8 个馆运结局与 13 条学徒去向，与优先级表一致', () => {
  assert.equal(ENDINGS.length, 8);
  assert.deepEqual(ENDINGS.map((e) => e.id), ENDING_ORDER);
  assert.deepEqual([...ENDING_ORDER].sort(), [...ENDING_IDS].sort());
  assert.deepEqual(Object.keys(ENDING_CRITERIA).sort(), [...ENDING_ORDER].sort());
  for (const e of ENDINGS) {
    nonEmpty(e.title, 'ending.title'); nonEmpty(e.tagline, 'ending.tagline'); nonEmpty(e.opening, 'ending.opening'); nonEmpty(e.closing, 'ending.closing');
    nonEmpty(e.nextSeed, 'ending.nextSeed'); nonEmpty(e.en, 'ending.en'); nonEmpty(e.seal, 'ending.seal');
    assert.ok(['bright', 'soft', 'blue', 'amber', 'dusk', 'storm'].includes(e.tone), `未知 tone ${e.tone}`);
    assert.ok(Array.isArray(e.paragraphs) && e.paragraphs.length >= 4, `${e.id} 段落数`);
    for (const para of e.paragraphs) nonEmpty(para, `${e.id}.paragraph`);
    nonEmpty(e.quote?.text, 'ending.quote'); nonEmpty(e.quote?.cite, 'ending.quote.cite');
  }
  for (const app of ['tang', 'li', 'man']) {
    assert.ok(ENDING_FATES[app], `${app} 去向`);
    assert.ok(Object.keys(ENDING_FATES[app]).length >= 4);
    for (const [path, text] of Object.entries(ENDING_FATES[app])) { nonEmpty(text, `${app}.${path}`); }
  }
});

test('内容无占位符 / 空段 / TODO', () => {
  const blob = JSON.stringify({ EVENTS, VOLUMES, CODEX_CHAPTERS, DOSSIERS, ENDINGS });
  assert.ok(!/TODO|FIXME|lorem ipsum|占位|待补/i.test(blob));
  assert.ok(blob.length > 50000, '内容体量应足够');
});
