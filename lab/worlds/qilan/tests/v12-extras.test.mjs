// v1.2 其余内容：机器年轮 / 轮休 / 问题罐、余潮与收灯、残页回浆 / 旧书修补。
import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/sim/engine.js';
import { computeEffects, isRobotResting } from '../src/sim/selectors.js';
import {
  ROBOT_LOGS, ROBOT_LOG_BY_ID, ROBOT_QUESTIONS, unlockedRobotLogs, questionJar, robotAge, nextRobotLog,
} from '../src/content/robotYears.js';

function quietState(seed = 1000) {
  const s = E.createRun(seed);
  s.phase = 13; s.phaseT = 0;
  s.seenEvents = E.eventIds();
  s.pendingEvents = []; s.activeEvent = null;
  return s;
}

test('机器年轮内容：3 台 × 2 页旧日志；问题罐 5 个问题按潮次解锁', () => {
  assert.equal(Object.keys(ROBOT_LOGS).length, 3);
  assert.equal(Object.values(ROBOT_LOGS).flat().length, 6);
  assert.equal(new Set(Object.keys(ROBOT_LOG_BY_ID)).size, 6);
  assert.equal(ROBOT_QUESTIONS.length, 5);
  for (let ph = 1; ph <= 12; ph++) {
    const jar = questionJar({ phase: ph });
    assert.equal(jar.filter((q) => q.collected).length, ROBOT_QUESTIONS.filter((q) => q.atPhase <= ph).length);
  }
  assert.equal(questionJar({ phase: 1 }).filter((q) => q.collected).length, 1);
  assert.equal(questionJar({ phase: 12 }).filter((q) => q.collected).length, 5);
  assert.equal(unlockedRobotLogs({ phase: 1, robotLogs: [] }, 'yan').filter((l) => l.unlocked).length, 0);
  assert.equal(unlockedRobotLogs({ phase: 4, robotLogs: [] }, 'yan').filter((l) => l.unlocked).length, 1);
  assert.equal(unlockedRobotLogs({ phase: 12, robotLogs: [] }, 'yan').filter((l) => l.unlocked).length, 2);
  assert.equal(robotAge({ phase: 7 }), 7);
  assert.equal(nextRobotLog({ phase: 1, robotLogs: [] }, 'yan').id, 'yan-1');
});

test('轮休：该潮不工作，+1 馆心并翻出一页旧日志；下一潮自动回岗；每潮只休一台', () => {
  let s = E.createRun(2000); s.phase = 2; s.phaseT = 0.2;
  s.seenEvents = E.eventIds(); s.pendingEvents = []; s.activeEvent = null;
  const base = computeEffects(s);
  const beforeMorale = s.morale;
  s = E.restRobot(s, 'yan');
  assert.deepEqual(s.robotRest, { id: 'yan', phase: 2 });
  assert.equal(isRobotResting(s, 'yan'), true);
  assert.ok(s.robotLogs.includes('yan-1'));
  assert.equal(s.morale, beforeMorale + 1);
  assert.ok(computeEffects(s).rates.pages < base.rates.pages, '砚龟轮休 → 活页少');
  // 同潮再休别的机器 → 拒绝
  assert.throws(() => E.restRobot(s, 'ye'), /轮休|一台/);
  assert.throws(() => E.restRobot(s, 'yan'), /轮休|已经/);
  // 下一潮回岗
  s.phaseT = 0.99;
  s = E.advance(s, 2);
  assert.equal(s.phase, 3);
  assert.equal(s.robotRest, null);
  assert.equal(isRobotResting(s, 'yan'), false);
  assert.ok(s.robotLogs.includes('yan-1'), '旧日志不会被回岗清掉');
  // 封存时不能轮休
  const sealed = { ...E.createRun(2001), robotPolicy: 'sealed' };
  assert.throws(() => E.restRobot(sealed, 'yan'), /封存/);
  // 页蛾轮休 → 修缮支出上升；听贝轮休 → 阅众减少
  let s2 = { ...E.createRun(2002), phase: 3, phaseT: .3 };
  s2.seenEvents = E.eventIds(); s2.activeEvent = null; s2.pendingEvents = [];
  s2.robotLogs = ['ye-1', 'ye-2', 'ting-1', 'ting-2'];
  const yeBefore = computeEffects(s2).cash.expenses;
  s2 = E.restRobot(s2, 'ye');
  assert.ok(computeEffects(s2).cash.expenses > yeBefore, '页蛾轮休 → 修缮支出上升');
  let s3 = { ...E.createRun(2003), phase: 2, phaseT: .3 };
  s3.seenEvents = E.eventIds(); s3.activeEvent = null; s3.pendingEvents = [];
  s3.robotLogs = ['ting-1', 'ting-2'];
  const tBefore = computeEffects(s3).rates.readers;
  s3 = E.restRobot(s3, 'ting');
  assert.ok(computeEffects(s3).rates.readers < tBefore, '听贝轮休 → 阅众减少');
});

test('余潮：continueAfterEnding 给 3 潮；逐潮递减到 0，并留一张便笺；不会变负', () => {
  let s = quietState(3000);
  s = E.holdFinale(s);
  assert.equal(s.ended, true);
  assert.equal(s.afterglow, 0);
  s = E.continueAfterEnding(s);
  assert.equal(s.ended, false);
  assert.equal(s.afterglow, 3);
  assert.ok(s.notes.some((n) => n.title.includes('余下三潮')));
  for (let i = 1; i <= 3; i++) {
    s.phaseT = 0.995;
    s = E.advance(s, 1.2);
    assert.equal(s.phase, 13 + i);
    assert.equal(s.afterglow, 3 - i);
  }
  assert.ok(s.notes.some((n) => n.title === '余潮已尽'));
  s.phaseT = 0.995;
  s = E.advance(s, 1.2);
  assert.equal(s.phase, 17);
  assert.equal(s.afterglow, 0, '不会变负');
  // 再次望潮夜重置余潮
  s = E.holdFinale(s);
  assert.equal(s.afterglow, 0);
  s = E.continueAfterEnding(s);
  assert.equal(s.afterglow, 3);
});

test('残页回浆 / 旧书修补：初始各一件；行动有得有失；潮水每几潮再送 1 件，有上限', () => {
  let s = E.createRun(4000);
  assert.deepEqual(s.mending, { scraps: 1, books: 1, mendedScraps: 0, mendedBooks: 0 });
  const p0 = s.pages, i0 = s.insight, m0 = s.morale, t0 = s.trust;
  s = E.mendScrap(s);
  assert.equal(s.mending.scraps, 0);
  assert.equal(s.mending.mendedScraps, 1);
  assert.equal(s.pages, p0 + 2);
  assert.equal(s.insight, i0 - 1);
  assert.equal(s.morale, m0 + 1);
  assert.throws(() => E.mendScrap(s), /没有待回浆|残页/);
  s = E.mendBook(s);
  assert.equal(s.mending.books, 0);
  assert.equal(s.mending.mendedBooks, 1);
  assert.equal(s.pages, p0 + 2 - 2);
  assert.equal(s.insight, i0 - 2);
  assert.equal(s.trust, t0 + 1);
  assert.equal(s.morale, m0 + 3);
  assert.throws(() => E.mendBook(s), /没有受潮的旧书|旧书/);
  // 潮水送新残页 / 旧书
  let t = E.createRun(4001); t.phase = 3; t.phaseT = 0.99; t.seenEvents = E.eventIds(); t.activeEvent = null; t.pendingEvents = [];
  const stat = E.advance(t, 1.2);
  assert.equal(stat.phase, 4);
  assert.equal(stat.mending.scraps, 2, '第 4 潮送来一页残页');
  assert.ok(stat.notes.some((n) => n.title === '潮水送来一页残页'));
  let b = E.createRun(4002); b.phase = 6; b.phaseT = 0.99; b.seenEvents = E.eventIds(); b.activeEvent = null; b.pendingEvents = [];
  const statB = E.advance(b, 1.2);
  assert.equal(statB.phase, 7);
  assert.equal(statB.mending.books, 2, '第 7 潮送来一册旧书');
  assert.ok(statB.notes.some((n) => n.title === '一册旧书受潮了'));
  // 上限
  const capped = { ...E.createRun(4003), phase: 3, phaseT: .99, mending: { scraps: 3, books: 2, mendedScraps: 0, mendedBooks: 0 } };
  capped.seenEvents = E.eventIds(); capped.activeEvent = null; capped.pendingEvents = [];
  const statC = E.advance(capped, 1.2);
  assert.equal(statC.mending.scraps, 3, '残页上限 3');
  // hydrate 清洗
  const h = E.hydrateRun({ ...E.createRun(4004), robotRest: { id: 'yan', phase: 2 }, robotLogs: ['yan-1', 'bogus'], afterglow: 9, mending: { scraps: 99, books: -3, mendedScraps: 2, mendedBooks: 1 } });
  assert.ok(h);
  assert.deepEqual(h.robotRest, { id: 'yan', phase: 2 });
  assert.deepEqual(h.robotLogs, ['yan-1']);
  assert.equal(h.afterglow, 3);
  assert.deepEqual(h.mending, { scraps: 3, books: 0, mendedScraps: 2, mendedBooks: 1 });
  // 旧档（没有这些字段）可读，并得到初始手尾
  const raw = JSON.parse(JSON.stringify(E.createRun(4005)));
  delete raw.robotRest; delete raw.robotLogs; delete raw.afterglow; delete raw.mending;
  const lh = E.hydrateRun(raw);
  assert.ok(lh);
  assert.equal(lh.robotRest, null); assert.deepEqual(lh.robotLogs, []); assert.equal(lh.afterglow, 0);
  assert.deepEqual(lh.mending, { scraps: 1, books: 1, mendedScraps: 0, mendedBooks: 0 });
});
