// v1.3 · 主线玩法 B《补页成图》：规则、引擎动作、换潮留白、结卷、旧档与馆运档。
import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/sim/engine.js';
import {
  PAGE_RECIPES, PAGE_RECIPE_BY_NAME, PAGE_SCROLL_CELLS, PAGE_SCROLL_CENTER_INDEX,
  buildPageDeck, newPageScroll, pageSeedFromRun, pageRecipeFor, rotatePageEdges,
  pageGradeFor, pageScore, finalizePageScroll, buildPageArchive, withPageScrollEntry,
  normalizePageScrolls, sanitizePageScroll,
} from '../src/content/pageScroll.js';

function noEvents(s) { s.seenEvents = E.eventIds(); s.activeEvent = null; s.pendingEvents = []; return s; }
function openCells(s) {
  const b = s.pageScroll.board, out = [];
  for (let i = 0; i < 25; i++) {
    if (b[i]) continue;
    const r = Math.floor(i / 5), c = i % 5;
    if ((r > 0 && b[i - 5]) || (r < 4 && b[i + 5]) || (c > 0 && b[i - 1]) || (c < 4 && b[i + 1])) out.push(i);
  }
  return out;
}

test('补页成图内容：10 套互文 / 40 张页片 / 初始卷面与卷评', () => {
  assert.equal(PAGE_RECIPES.length, 10);
  assert.equal(new Set(PAGE_RECIPES.map((r) => r.name)).size, 10);
  assert.equal(Object.keys(PAGE_RECIPE_BY_NAME).length, 10);
  assert.equal(pageRecipeFor('根', '潮').name, '潮生');
  assert.equal(pageRecipeFor('灯', '字').name, '夜读');
  assert.equal(pageRecipeFor('潮', '灯').name, '照夜');
  assert.equal(pageRecipeFor('字', '字').name, '合卷');
  assert.equal(pageRecipeFor('潮', '不存在'), null);
  assert.deepEqual(rotatePageEdges(['潮', '根', '字', '灯'], 1), ['灯', '潮', '根', '字']);
  assert.deepEqual(rotatePageEdges(['潮', '根', '字', '灯'], 4), ['潮', '根', '字', '灯']);
  const deck = buildPageDeck(123);
  assert.equal(deck.length, 40);
  assert.deepEqual(buildPageDeck(123), deck, '同种子同页袋');
  assert.equal(new Set(deck.map((t) => t.id)).size, 40);
  for (const t of deck) { assert.equal(t.edges.length, 4); assert.equal(t.edges.filter((e) => e === t.theme).length >= 2, true); }
  const ps = newPageScroll(pageSeedFromRun(5000), 1);
  assert.equal(ps.tide, 1); assert.equal(ps.ink, 2); assert.equal(ps.hand.length, 3);
  assert.equal(ps.board[PAGE_SCROLL_CENTER_INDEX].center, true);
  assert.equal(ps.board.filter(Boolean).length, 1);
  assert.equal(pageScore(ps), 0);
  assert.equal(pageGradeFor({ placed: 24, recipeNames: Array(8).fill('潮生'), blanks: 0 }).name, '万卷潮生');
  assert.equal(pageGradeFor({ placed: 10, recipeNames: ['潮生', '夜读', '批注', '叠潮', '长明'], blanks: 4 }).name, '留白见月');
  assert.equal(pageGradeFor({ placed: 15, recipeNames: [] }).name, '半卷云烟');
  assert.equal(pageGradeFor({ placed: 2, recipeNames: [] }).name, '一页初生');
});

test('落页：验证邻接 / 手牌 / 空格 / 墨；旋转影响接页；互文入录；合页', () => {
  let s = E.createRun(6000); noEvents(s);
  assert.throws(() => E.pagePlace(s, 0, 0, 0), /挨着|邻/);
  assert.throws(() => E.pagePlace(s, 9, 7, 0), /手/);
  s = E.pagePlace(s, 0, 7, 0);
  assert.equal(s.pageScroll.placed, 1);
  assert.equal(s.pageScroll.ink, 1);
  assert.equal(s.pageScroll.recipeHits, 1, '任何页心与卷心的潮都成套');
  assert.equal(s.pageScroll.recipeNames.length, 1);
  assert.throws(() => E.pagePlace(s, 0, 7, 0), /已经有页片/);
  assert.throws(() => E.pagePlace(s, 0, 0, 0), /挨着|邻/);
  s = E.pagePlace(s, 0, 13, 0);
  assert.equal(s.pageScroll.ink, 0);
  assert.throws(() => E.pagePlace(s, 0, 8, 0), /墨|用完/);

  // 旋转与接页：中心页上边是 潮；在卷心上方（7）放「根」页，底边必须 潮
  let t = E.createRun(6001); noEvents(t);
  t.pageScroll.hand[0] = { id: 'test-root', theme: '根', edges: ['潮', '潮', '根', '根'] };
  const t2 = E.pagePlace(t, 0, 7, 2); // 两次顺时针：底边变潮
  assert.equal(t2.pageScroll.edgeHits, 1);
  assert.equal(t2.pageScroll.joint, 0);
  assert.equal(t2.pageScroll.recipeNames[0], '潮生');
  let t3 = E.createRun(6002); noEvents(t3);
  t3.pageScroll.hand[0] = { id: 'test-root2', theme: '根', edges: ['潮', '潮', '根', '根'] };
  const t4 = E.pagePlace(t3, 0, 7, 0);
  assert.equal(t4.pageScroll.edgeHits, 0, '底边根 接不上 潮');

  // 合页：三面接上且 >=2 邻居 → +2（并在页心成套时照常给互文）
  let j = E.createRun(6003); noEvents(j);
  j.pageScroll.board[6] = { id: 't-left', theme: '字', edges: ['字', '字', '字', '字'] };
  j.pageScroll.board[8] = { id: 't-right', theme: '根', edges: ['根', '根', '根', '根'] };
  j.pageScroll.hand[0] = { id: 't-mid', theme: '字', edges: ['字', '根', '潮', '字'] };
  const j2 = E.pagePlace(j, 0, 7, 0);
  assert.equal(j2.pageScroll.placed, 1);
  assert.equal(j2.pageScroll.joint, 1);
  assert.equal(j2.pageScroll.edgeHits, 3);
  assert.equal(j2.pageScroll.recipeNames.includes('合卷'), true);
  assert.equal(j2.pageScroll.recipeNames.includes('批注'), true);
  assert.equal(j2.pageScroll.recipeNames.includes('传抄'), true);
});

test('换潮：余墨转留白；未用墨自动留白；手牌补到 3；第 13 潮结卷并推便笺', () => {
  let s = E.createRun(7000); noEvents(s);
  s = E.pageLeaveBlank(s);
  assert.equal(s.pageScroll.ink, 0);
  assert.equal(s.pageScroll.blanks, 2);
  assert.equal(s.pageScroll.blankPoints, 4);
  assert.equal(s.pageScroll.score, 4);
  assert.throws(() => E.pageLeaveBlank(s), /墨|用完/);
  s.phaseT = 0.995; s = E.advance(s, 1.2);
  assert.equal(s.phase, 2);
  assert.equal(s.pageScroll.tide, 2);
  assert.equal(s.pageScroll.ink, 2);
  assert.equal(s.pageScroll.hand.length, 3);
  assert.equal(s.pageScroll.blanks, 2, '留白不会重复结算');
  assert.ok(s.pageScroll.log[0].text.includes('第 2 潮'));

  // 用 1 墨 → 换潮时余 1 墨成留白，手牌补到 3
  let u = E.createRun(7001); noEvents(u);
  u = E.pagePlace(u, 0, 7, 0);
  assert.equal(u.pageScroll.ink, 1);
  u.phaseT = 0.995; u = E.advance(u, 1.2);
  assert.equal(u.phase, 2);
  assert.equal(u.pageScroll.tide, 2);
  assert.equal(u.pageScroll.ink, 2);
  assert.equal(u.pageScroll.hand.length, 3);
  assert.equal(u.pageScroll.blanks, 1);
  assert.equal(u.pageScroll.blankPoints, 2);

  // 第 12 潮走完 → 第 13 潮结卷（即使只落了几张）
  let v = E.createRun(7002); noEvents(v);
  v = E.pagePlace(v, 0, 7, 0);
  v.phase = 12; v.phaseT = 0.995; v.pageScroll.tide = 12;
  v = E.advance(v, 1.2);
  assert.equal(v.phase, 13);
  assert.equal(v.pageScroll.finished, true);
  assert.equal(v.pageScroll.ink, 0);
  assert.equal(v.pageScroll.blanks, 1, '第 12 潮剩的墨成为留白');
  assert.ok(v.pageScroll.grade?.name);
  assert.ok(v.notes.some((n) => n.title.startsWith('补页收卷')));
  assert.equal(v.pageScroll.grade.name, pageGradeFor(v.pageScroll).name);
});

test('整季 12 潮 × 2 墨：24 格补满、页袋足够、落页数与分数一致；结卷评语', () => {
  let s = E.createRun(8000); noEvents(s);
  let turns = 0;
  while (!s.pageScroll.finished && turns++ < 40) {
    const opens = openCells(s);
    if (!opens.length || !s.pageScroll.hand.length) break;
    s = E.pagePlace(s, 0, opens[0], 0);
    if (s.pageScroll.ink === 0 && !s.pageScroll.finished) {
      s.phaseT = 0.995;
      s = E.advance(s, 1.2);
    }
  }
  assert.equal(s.pageScroll.finished, true);
  assert.equal(s.pageScroll.placed, 24);
  assert.equal(s.pageScroll.board.filter((t) => t && !t.center).length, 24);
  assert.equal(s.pageScroll.ink, 0);
  assert.ok(s.pageScroll.grade?.name);
  assert.equal(s.pageScroll.score, pageScore(s.pageScroll));
  assert.ok(s.pageScroll.recipeNames.length >= 1);
  assert.ok(s.pageScroll.log.some((l) => l.kind === 'finish'));
  // 继续往后长潮不会重复发收卷便笺
  const beforeNotes = s.notes.filter((n) => n.title.startsWith('补页收卷')).length;
  s.phaseT = 0.995; const s14 = E.advance(s, 1.2);
  assert.equal(s14.pageScroll.finished, true);
  assert.equal(s14.notes.filter((n) => n.title.startsWith('补页收卷')).length, beforeNotes);
});

test('hydrate 清洗 / 旧档兼容；馆运簿卷面归档幂等', () => {
  let s = E.createRun(9000); noEvents(s);
  s = E.pagePlace(s, 0, 7, 0);
  s.phaseT = 0.995; s = E.advance(s, 1.2);
  const s2 = E.pagePlace(s, 0, 13, 0);
  const h = E.hydrateRun(JSON.parse(JSON.stringify(s2)));
  assert.ok(h);
  assert.equal(h.pageScroll.placed, 2);
  assert.equal(h.pageScroll.ink, 1);
  assert.deepEqual(h.pageScroll.recipeNames, s2.pageScroll.recipeNames);
  assert.equal(h.pageScroll.tide, 2);

  // 旧档没有 pageScroll：仍在十二潮内 → 补一卷；长潮旧档 → null
  const raw = JSON.parse(JSON.stringify(s2));
  delete raw.pageScroll;
  const oldMid = E.hydrateRun(raw);
  assert.ok(oldMid); assert.ok(oldMid.pageScroll); assert.equal(oldMid.pageScroll.tide, 2); assert.equal(oldMid.pageScroll.hand.length, 3);
  const rawLong = JSON.parse(JSON.stringify(s2)); rawLong.phase = 13; rawLong.phaseT = 0; delete rawLong.pageScroll;
  const oldLong = E.hydrateRun(rawLong);
  assert.ok(oldLong); assert.equal(oldLong.pageScroll, null);

  // 坏字段清洗
  const bad = E.hydrateRun({ ...JSON.parse(JSON.stringify(s2)), pageScroll: { ...s2.pageScroll, ink: 99, blanks: -4, recipeNames: ['潮生', 'zzz'], board: s2.pageScroll.board } });
  assert.ok(bad); assert.equal(bad.pageScroll.ink, 2); assert.equal(bad.pageScroll.blanks, 0); assert.deepEqual(bad.pageScroll.recipeNames, ['潮生']);
  const badBoard = E.hydrateRun({ ...JSON.parse(JSON.stringify(s2)), pageScroll: { ...s2.pageScroll, board: [1, 2] } });
  assert.ok(badBoard && badBoard.pageScroll && badBoard.pageScroll.board.length === 25, '坏卷面回退为一张新卷');

  // 归档：finished 的卷面 → meta.pageScrolls，同 start 幂等
  let f = E.createRun(9001); noEvents(f); f = E.pagePlace(f, 0, 7, 0); f.phase = 12; f.phaseT = 0.995; f.pageScroll.tide = 12;
  f = E.advance(f, 1.2);
  assert.ok(f.pageScroll.finished);
  const entry = buildPageArchive(f);
  assert.equal(entry.grade, f.pageScroll.grade.name);
  assert.equal(entry.board.length, 25);
  let meta = withPageScrollEntry({ pageScrolls: [] }, f);
  assert.equal(meta.pageScrolls.length, 1);
  meta = withPageScrollEntry(meta, f);
  assert.equal(meta.pageScrolls.length, 1, '同一起点不重复收录');
  assert.equal(normalizePageScrolls(meta.pageScrolls).length, 1);
  assert.equal(normalizePageScrolls([{}, { start: 'x' }, null]).length, 0);
  assert.equal(withPageScrollEntry(meta, E.createRun(9002)).pageScrolls.length, 1, '未结卷的季不写卷面档');
});
