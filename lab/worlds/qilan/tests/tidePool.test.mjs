// v1.5 · 主线玩法 D《一池一世界》：环境照料 / 邻居条件 / 换潮 / 入冬 / 存档 / 归档。
import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/sim/engine.js';
import {
  TIDE_POOL_NEIGHBORS, TIDE_POOL_NEIGHBOR_BY_ID, TIDE_POOL_ACTIONS, TIDE_POOL_ENV_KEYS,
  TIDE_POOL_CARE, TIDE_POOL_BOUNDS, tidePoolFits, tidePoolEligible,
  tidePoolEnvLabel, tidePoolCanAct, newTidePool, sanitizeTidePool, buildTidePoolArchive,
  withTidePoolArchive, normalizeTidePools,
} from '../src/content/tidePool.js';

function quiet(s) { s.seenEvents = E.eventIds(); s.activeEvent = null; s.pendingEvents = []; return s; }

test('一池一世界内容：7 位邻居 / 7 道照料 / 初始池水与条件', () => {
  assert.equal(TIDE_POOL_NEIGHBORS.length, 7);
  assert.equal(new Set(TIDE_POOL_NEIGHBORS.map((n) => n.id)).size, 7);
  assert.equal(TIDE_POOL_ACTIONS.length, 7);
  assert.equal(TIDE_POOL_CARE, 2);
  assert.deepEqual(Object.keys(TIDE_POOL_BOUNDS), TIDE_POOL_ENV_KEYS);
  const base = newTidePool(1);
  assert.deepEqual(base.env, { depth: 2, shade: 2, stone: 1, plant: 1, paper: 0 });
  assert.deepEqual(base.present, ['crab', 'anemone']);
  assert.deepEqual(base.everMet, ['crab', 'anemone']);
  assert.equal(base.care, 2);
  assert.equal(base.finished, false);
  assert.ok(base.log.some((l) => l.kind === 'arrive' && l.text.includes('红碗')));
  assert.equal(tidePoolFits(base.env, { stoneMin: 2 }), false);
  assert.equal(tidePoolFits(base.env, { shadeMax: 1 }), false);
  assert.equal(tidePoolFits(base.env, { shadeMax: 2, depthMin: 2 }), true);
  assert.equal(tidePoolEligible({ depth: 3, shade: 4, stone: 4, plant: 4, paper: 2 }).length, 5, '灰弦与小页不同时在深水荫里');
  assert.equal(tidePoolEligible({ depth: 2, shade: 1, stone: 4, plant: 4, paper: 2 }).includes('bird'), true);
  assert.equal(tidePoolEligible({ depth: 2, shade: 4, stone: 4, plant: 4, paper: 2 }).includes('ray'), true);
  assert.ok(tidePoolEnvLabel(base.env).includes('水深 2') && tidePoolEnvLabel(base.env).includes('纸气 0'));
  assert.equal(tidePoolCanAct(base, 'stone'), true);
  assert.equal(tidePoolCanAct(base, 'sun'), true);
  const full = { ...base, env: { ...base.env, paper: 2 } };
  assert.equal(tidePoolCanAct(full, 'paper'), false);
  // 每位邻居的 when 可被满足
  for (const n of TIDE_POOL_NEIGHBORS) assert.ok(n.arrive && n.leave && n.needText);
});

test('照料：添石 → 白扣来；让光 → 灰弦来、红碗走；每潮两次，用完就等潮', () => {
  let s = quiet(E.createRun(21000));
  assert.deepEqual(s.tidePool.present, ['crab', 'anemone']);
  s = E.tidePoolAct(s, 'stone');
  assert.equal(s.tidePool.env.stone, 2);
  assert.equal(s.tidePool.care, 1);
  assert.deepEqual(s.tidePool.present, ['crab', 'barnacle', 'anemone']);
  assert.equal(s.tidePool.everMet.includes('barnacle'), true);
  assert.ok(s.tidePool.log[0].text.includes('白扣'));
  s = E.tidePoolAct(s, 'sun'); // shade 2→1: 灰弦来，红碗走（小页也不在）
  assert.equal(s.tidePool.env.shade, 1);
  assert.equal(s.tidePool.care, 0);
  assert.equal(s.tidePool.present.includes('bird'), true);
  assert.equal(s.tidePool.present.includes('anemone'), false);
  assert.equal(s.tidePool.everMet.includes('anemone'), true, '来过就记着');
  assert.throws(() => E.tidePoolAct(s, 'stone'), /两次照料|用完/);
  assert.throws(() => E.tidePoolAct(s, 'bogus'), /没有这道照料/);
  // 换潮：照料回 2、环境保留
  s.phaseT = 0.995; s = E.advance(s, 1.2);
  assert.equal(s.phase, 2);
  assert.equal(s.tidePool.tide, 2);
  assert.equal(s.tidePool.care, 2);
  assert.equal(s.tidePool.env.stone, 2);
  assert.equal(s.tidePool.present.includes('bird'), true);

  // 边界：纸气满时再晾旧页
  let t = quiet(E.createRun(21001)); t.tidePool.env.paper = 2;
  assert.throws(() => E.tidePoolAct(t, 'paper'), /到边|没法/);
  // 未知动作
  let u = quiet(E.createRun(21002));
  assert.throws(() => E.tidePoolAct(u, 'bogus'), /没有这道照料/);
});

test('七位邻居都可被吸引来过：7 次照料 + 3 次换潮 → 7 位 everMet；不捕捉不拥有', () => {
  let s = quiet(E.createRun(22000));
  for (const a of ['stone', 'plant', 'shade', 'paper', 'paper', 'sun', 'sun']) {
    if (s.tidePool.care === 0) { s.phaseT = 0.995; s = E.advance(s, 1.2); }
    s = E.tidePoolAct(s, a);
  }
  assert.equal(s.tidePool.everMet.length, 7);
  assert.deepEqual([...s.tidePool.everMet].sort(), [...TIDE_POOL_NEIGHBORS.map((n) => n.id)].sort());
  assert.equal(s.tidePool.present.includes('bird'), true);
  assert.equal(s.tidePool.present.includes('anemone'), false, '此刻不在，不等于失去');
  assert.equal(s.tidePool.everMet.includes('anemone'), true);
  assert.ok(s.tidePool.log.some((l) => l.kind === 'arrive'));
  assert.ok(s.tidePool.log.some((l) => l.kind === 'leave'));
});

test('换潮与入冬：第 13 潮潮池 finished / care 0，照料被拒；hydrate 清洗旧档', () => {
  let s = quiet(E.createRun(23000));
  s = E.tidePoolAct(s, 'stone');
  s.phase = 12; s.phaseT = 0.995; s.tidePool.tide = 12;
  s = E.advance(s, 1.2);
  assert.equal(s.phase, 13);
  assert.equal(s.tidePool.finished, true);
  assert.equal(s.tidePool.care, 0);
  assert.ok(s.tidePool.log.some((l) => l.text.includes('冬天')));
  assert.equal(s.tidePool.present.includes('barnacle'), true, '池水与邻居都还在');
  assert.throws(() => E.tidePoolAct(s, 'stone'), /冬天|睡着/);

  // hydrate 往返
  let h = quiet(E.createRun(23001)); h = E.tidePoolAct(h, 'stone');
  const hh = E.hydrateRun(JSON.parse(JSON.stringify(h)));
  assert.ok(hh);
  assert.deepEqual(hh.tidePool.env, h.tidePool.env);
  assert.deepEqual(hh.tidePool.present, h.tidePool.present);
  assert.deepEqual(hh.tidePool.everMet, h.tidePool.everMet);

  // 旧档缺 tidePool：十二潮内补池；长潮旧档 null
  const raw = JSON.parse(JSON.stringify(h)); delete raw.tidePool;
  const old = E.hydrateRun(raw);
  assert.ok(old.tidePool); assert.equal(old.tidePool.care, 2); assert.deepEqual(old.tidePool.present, ['crab', 'anemone']);
  const rawLong = JSON.parse(JSON.stringify(h)); rawLong.phase = 13; rawLong.phaseT = 0; delete rawLong.tidePool;
  assert.equal(E.hydrateRun(rawLong).tidePool, null);

  // 坏字段清洗
  const bad = sanitizeTidePool({ env: { depth: 99, shade: -5, stone: 2, plant: 2, paper: 9 }, care: 99, everMet: ['crab', 'bogus'], present: ['bird'], finished: false }, 3);
  assert.ok(bad);
  assert.equal(bad.env.depth, 4); assert.equal(bad.env.shade, 0); assert.equal(bad.env.paper, 2);
  assert.equal(bad.care, 2); assert.equal(bad.finished, false);
  assert.ok(bad.everMet.includes('crab') && !bad.everMet.includes('bogus'));
  assert.deepEqual(bad.present, tidePoolEligible(bad.env), 'present 由环境重算，不信任旧 present');
  assert.equal(bad.present.includes('bird'), true);
  assert.equal(sanitizeTidePool(null), null);

  // 归档
  const entry = buildTidePoolArchive(s);
  assert.ok(entry); assert.equal(entry.tide, 12); assert.ok(entry.everMet.includes('barnacle')); assert.ok(entry.env.stone === 2);
  let meta = withTidePoolArchive({ tidePools: [] }, s);
  assert.equal(meta.tidePools.length, 1);
  meta = withTidePoolArchive(meta, s);
  assert.equal(meta.tidePools.length, 1);
  assert.equal(normalizeTidePools(meta.tidePools).length, 1);
  assert.deepEqual(normalizeTidePools([{ start: 1 }, null]), []);
  assert.equal(withTidePoolArchive(meta, E.createRun(23999)).tidePools.length, 1, '未入冬不归档');
});
