// v1.1 新自然主义：潮报 / 年轮与回声 / 归返笺 / 潮间带 的纯函数测试。
import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/sim/engine.js';
import {
  SHORE_ITEMS, SHORE_NOTES, SHORE_NOTE_BY_ID, isLowTide, shoreItemsAt, shoreAvailable,
  shoreLogOf, unlockedShoreNoteIds, maxObserveStage, noteIdFor,
} from '../src/content/shore.js';
import {
  buildTideReport, withTideReport, buildYearRingLines, buildOldEchoes, buildLiveEchoes,
  withChronicleEntry, findChronicle, getPrevChronicle, returnNoteChoices, findReturnNote,
  RETURN_NOTES, chronicleStats,
} from '../src/sim/chronicle.js';

test('潮间带：低潮才开放，5 位邻居 + 2 件潮水送来的东西，手记共 12 页', () => {
  assert.equal(isLowTide(1), false, '晨潮涨潮');
  assert.equal(isLowTide(2), true, '午潮低潮');
  assert.equal(isLowTide(4), true, '夜潮低潮');
  assert.equal(isLowTide(5), false, '次日晨潮涨潮');
  assert.equal(SHORE_ITEMS.filter((i) => i.kind === 'neighbor').length, 5);
  assert.equal(SHORE_ITEMS.filter((i) => i.kind === 'find').length, 2);
  assert.equal(SHORE_NOTES.length, 12);
  assert.equal(new Set(SHORE_NOTES.map((n) => n.id)).size, 12);
  assert.equal(SHORE_NOTE_BY_ID['crab-2'].itemId, 'crab');
  assert.ok(shoreItemsAt(2).some((i) => i.id === 'crab') && shoreItemsAt(2).some((i) => i.id === 'anemone'), '午潮：小钳/红碗');
  assert.ok(shoreItemsAt(4).some((i) => i.id === 'bird') && shoreItemsAt(4).some((i) => i.id === 'ray'), '夜潮：灰弦/小页');
  assert.equal(shoreItemsAt(2).some((i) => i.id === 'bird'), false, '夜潮邻居不在午潮出现');
  assert.equal(shoreItemsAt(4).some((i) => i.id === 'crab'), false, '午潮邻居不在夜潮出现');
  assert.equal(shoreAvailable(SHORE_ITEMS[0], 1), false);
  assert.equal(maxObserveStage(SHORE_ITEMS[0]), 2);
  assert.equal(shoreLogOf({}).observed.length, undefined);
  assert.deepEqual(shoreLogOf({}).cared, {});
});

test('潮间带：已解锁手记 = meta.shore.notes ∪ 本季观察进度，不泄露未见的页', () => {
  const state = { shoreLog: { observed: { crab: 1, barnacle: 2 }, cared: {} } };
  const meta = { shore: { notes: ['ray-1'] } };
  const ids = unlockedShoreNoteIds(meta, state);
  assert.ok(ids.has('ray-1'));
  assert.ok(ids.has('crab-1'));
  assert.ok(ids.has('barnacle-1') && ids.has('barnacle-2'));
  assert.equal(ids.has('crab-2'), false);
  assert.equal(ids.has('bird-1'), false);
});

test('潮报：从一潮前后的真实差值生成三行，不修改入参', () => {
  const before = E.createRun(1000);
  before.phase = 1; before.phaseT = 0.99;
  const after = E.advance(before, 1);
  assert.equal(after.phase, 2);
  const report = buildTideReport(before, after);
  assert.ok(report && report.title.includes('第 1 潮') && report.title.includes('晨潮') && report.title.includes('午潮'));
  assert.equal(report.lines.length, 3);
  assert.ok(report.lines[0].includes('页纸') || report.lines[0].includes('潮'), report.lines[0]);
  assert.ok(report.lines[2].includes('水光') || report.lines[2].includes('潮'), report.lines[2]);
  assert.equal(before.tideReports.length, 0, 'before 未被改动');
  const withOne = withTideReport(after, report);
  assert.equal(withOne.tideReports.length, 1);
  assert.equal(after.tideReports.length, 0, 'withTideReport 不修改入参');
  let s = withOne;
  for (let i = 0; i < 20; i++) s = withTideReport(s, { ...report, phase: i });
  assert.equal(s.tideReports.length, 12, '只保留最近 12 期');
});

test('年轮：只写这一季真实发生的事；馆运、入藏、出师、听风滩、关键选择', () => {
  const s = E.createRun(2000);
  s.phase = 13; s.phaseT = 0; s.ended = true; s.endingId = 'page-tide';
  s.flags = { ...(s.flags || {}), nightSchool: true, dealSearch: true };
  s.curated = { 'nature-1': 'shared' };
  s.apprentices.tang = { ...s.apprentices.tang, stage: 3, graduated: true, path: 'night-school' };
  s.shoreLog = { observed: { crab: 2, barnacle: 1 }, cared: { crab: true } };
  const lines = buildYearRingLines(s);
  assert.ok(lines.length >= 4 && lines.length <= 6);
  assert.ok(lines.some((l) => l.includes('夜校')));
  assert.ok(lines.some((l) => l.includes('检索窗')));
  assert.ok(lines.some((l) => l.includes('阿棠') && l.includes('出师')));
  assert.ok(lines.some((l) => l.includes('1 卷书')));
  assert.ok(lines.some((l) => l.includes('听风滩') && l.includes('3 页手记')));
  assert.ok(lines.some((l) => l.includes('「潮生万卷」') || l.includes('「')));
  // 空季也能有一句诚实的年轮
  const quiet = E.createRun(2001); quiet.endingId = 'shallow-roots'; quiet.ended = true;
  assert.ok(buildYearRingLines(quiet).length >= 1);
});

test('年轮写回 meta.chronicle：幂等、保留信与归返笺，不丢前几季', () => {
  const s = E.createRun(3000); s.phase = 13; s.ended = true; s.endingId = 'broad-calm';
  let meta = { runCount: 1, chronicle: [], returnNotes: [] };
  meta = withChronicleEntry(meta, s);
  assert.equal(meta.chronicle.length, 1);
  const first = meta.chronicle[0];
  assert.equal(first.ringIndex, 1);
  assert.equal(first.endingId, 'broad-calm');
  assert.ok(first.lines.length >= 1);
  meta.chronicle[0].letter = { text: '下一季也要好好吃饭。', prompt: '', at: 1 };
  meta = withChronicleEntry(meta, s);
  assert.equal(meta.chronicle.length, 1, '同一 start 不重复追加');
  assert.equal(meta.chronicle[0].letter.text, '下一季也要好好吃饭。', '保留已写的信');
  assert.equal(findChronicle(meta, s.startedAt).ringIndex, 1);
  const s2 = E.createRun(4000); s2.ended = true; s2.endingId = 'lone-lamp';
  meta = withChronicleEntry(meta, s2);
  assert.equal(meta.chronicle.length, 2);
  assert.equal(meta.chronicle[1].ringIndex, 2);
  assert.equal(getPrevChronicle(meta, s2).endingId, 'broad-calm');
  assert.equal(chronicleStats(meta).seasons, 2);
});

test('旧物回声：由上一季结局与旗标长出 1–2 条；归返笺 6 选 3 稳定且不重复', () => {
  const prev = { endingId: 'lights-out', flags: { nightSchool: true }, shoreNotes: 2 };
  const echoes = buildOldEchoes(prev);
  assert.ok(echoes.length >= 1 && echoes.length <= 2);
  assert.ok(echoes[0].includes('旧账') || echoes[0].includes('灯油'));
  assert.ok(echoes.some((e) => e.includes('夜校')));
  assert.ok(buildOldEchoes({ endingId: 'half-open', flags: {}, shoreNotes: 0 }).length >= 2);
  assert.deepEqual(buildOldEchoes(null), []);
  const seen = new Set();
  for (let r = 1; r <= 6; r++) {
    const ch = returnNoteChoices({ runCount: r });
    assert.equal(ch.length, 3);
    assert.equal(new Set(ch.map((n) => n.id)).size, 3);
    ch.forEach((n) => seen.add(n.id));
  }
  assert.equal(seen.size, RETURN_NOTES.length, '六季轮换覆盖全部六张');
  assert.equal(returnNoteChoices({ runCount: 1 })[0].id, returnNoteChoices({ runCount: 1 })[0].id, '同一季稳定');
  assert.equal(findReturnNote({ returnNotes: [{ start: 7, text: 'x' }] }, 7).text, 'x');
});

test('回声 & 归返笺 UI 数据：选项/事件回声来自 eventHistory；hydrate 保留新字段', () => {
  let s = E.createRun(5000);
  s.phase = 1; s.phaseT = 0.99;
  s = E.advance(s, 1);
  if (s.activeEvent) s = E.resolveEvent(s, s.activeEvent.startsWith('night-school') ? 'eight-chairs' : undefined) && s;
  s = E.createRun(5000);
  s.eventHistory = [{ eventId: 'night-school', optionId: 'eight-chairs', phase: 2, at: '第 1 日 · 午潮' }];
  s.ended = true; s.endingId = 'warm-crowd';
  const echoes = buildLiveEchoes(s);
  assert.ok(echoes.some((e) => e.title.includes('夜校') && e.text.includes('旁听椅')));
  s.shoreLog = { observed: { ray: 2 }, cared: { ray: true } };
  s.tideReports = [{ phase: 1, title: '第 1 潮', lines: ['a', 'b', 'c'] }];
  s.oldEchoes = ['旧物回声测试'];
  const h = E.hydrateRun(JSON.parse(JSON.stringify(s)));
  assert.ok(h, 'hydrate 应通过');
  assert.deepEqual(h.shoreLog.observed, { ray: 2 });
  assert.equal(h.tideReports.length, 1);
  assert.deepEqual(h.oldEchoes, ['旧物回声测试']);
  // 旧档（没有 v1.1 字段）也能读入
  const legacy = JSON.parse(JSON.stringify(E.createRun(6000)));
  delete legacy.shoreLog; delete legacy.tideReports; delete legacy.oldEchoes;
  const lh = E.hydrateRun(legacy);
  assert.ok(lh);
  assert.deepEqual(lh.shoreLog, { observed: {}, cared: {} });
  assert.deepEqual(lh.tideReports, []);
  assert.deepEqual(lh.oldEchoes, []);
  // 非法字段被清洗
  legacy.shoreLog = { observed: { crab: 99, bogus: 2 }, cared: { crab: true, bogus: true } };
  legacy.tideReports = [{ nope: 1 }];
  legacy.oldEchoes = ['ok', 5];
  const san = E.hydrateRun(legacy);
  assert.deepEqual(san.shoreLog.observed, { crab: 2 });
  assert.deepEqual(san.shoreLog.cared, { crab: true });
  assert.deepEqual(san.tideReports, []);
  assert.deepEqual(san.oldEchoes, ['ok']);
});
