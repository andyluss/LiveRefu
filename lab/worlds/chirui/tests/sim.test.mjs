// 赤蕤 · 野潮 —— 纯模拟与内容单测（不启动浏览器）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createState, applyEffects, mergeEffects, effectChips, diffSnapshot, clamp,
  METRIC_KEYS, TRUST_KEYS, FLAG_LABELS, metricStatus, trustStatus,
} from '../src/sim/model.js';
import {
  JOBS, ROUTES, COUNCILS, getJob, jobsForDay, getCouncil, computeGrade,
  completeDelivery, abandonDelivery, resolveCouncil, nightTick, validateState, startNewGame,
} from '../src/sim/engine.js';
import { endingFor, ENDING_ORDER, ENDINGS, endingDetails } from '../src/sim/ending.js';
import { ECHOES, ECHO_LIST } from '../src/content/echoes.js';
import { CODEX_CHAPTERS, CHARACTERS, PLACES, GLOSSARY } from '../src/content/codex.js';
import { DAYS } from '../src/content/days.js';

test('内容规模与七潮结构', () => {
  assert.equal(COUNCILS.length, 7);
  for (let i = 0; i < 7; i++) {
    const c = COUNCILS[i];
    assert.equal(c.day, i + 1);
    assert.equal(c.choices.length, 3, `${c.id} 应有三选一`);
    assert.ok(c.scene.length >= 2 && c.voices.length >= 2);
    assert.equal(new Set(c.choices.map((x) => x.id)).size, 3);
  }
  assert.equal(JOBS.length, 14);
  for (let d = 1; d <= 7; d++) {
    const js = jobsForDay(d);
    assert.equal(js.length, 2, `第 ${d} 日应有两封信`);
    assert.notEqual(js[0].route, js[1].route, `第 ${d} 日两封信应走不同潮路`);
    assert.ok(js.every((j) => j.par >= 30 && j.par <= 60 && j.limit === 120));
  }
  assert.equal(Object.keys(ROUTES).length, 3);
  assert.equal(DAYS.length, 7);
  assert.deepEqual(DAYS.map((d) => d.name), ['初汛', '回潮', '赤雾', '镜风', '黑露', '潮眼', '落潮']);
  assert.equal(CODEX_CHAPTERS.length, 8);
  assert.ok(CHARACTERS.length >= 8);
  assert.ok(PLACES.length >= 9);
  assert.ok(GLOSSARY.length >= 24);
  assert.equal(ECHO_LIST.length, 3);
  for (const id of ECHO_LIST) assert.ok(ECHOES[id].text.length >= 3);
});

test('所有内容旗标都有中文标签；效果键合法', () => {
  const used = new Set();
  for (const j of JOBS) {
    for (const [k, v] of Object.entries(j.effects)) {
      if (k === 'trust') {
        for (const tk of Object.keys(v)) assert.ok(TRUST_KEYS.includes(tk), `${j.id} trust ${tk}`);
        for (const [tk, tv] of Object.entries(v)) { assert.ok(Number.isInteger(tv)); assert.ok(Math.abs(tv) <= 8); }
      } else if (k === 'flags') v.forEach((f) => used.add(f));
      else { assert.ok(METRIC_KEYS.includes(k), `${j.id} metric ${k}`); assert.ok(Number.isInteger(v) && Math.abs(v) <= 8); }
    }
    assert.ok(TRUST_KEYS.includes(j.client));
  }
  for (const c of COUNCILS) for (const ch of c.choices) {
    for (const [k, v] of Object.entries(ch.effects)) {
      if (k === 'trust') for (const tk of Object.keys(v)) assert.ok(TRUST_KEYS.includes(tk));
      else if (k === 'flags') v.forEach((f) => used.add(f));
      else assert.ok(METRIC_KEYS.includes(k));
    }
    assert.ok(ch.result.length >= 20);
    assert.ok(ch.cost.length >= 4);
  }
  for (const f of used) assert.ok(FLAG_LABELS[f], `缺旗标中文名：${f}`);
  assert.ok(used.has('accord'));
});

test('初始状态与效果钳制', () => {
  const s = startNewGame();
  assert.deepEqual(validateState(s), []);
  assert.equal(s.day, 1); assert.equal(s.phase, 'dispatch');
  assert.equal(s.metrics.canopy, 46); assert.equal(s.metrics.war, 38);
  assert.equal(s.trust.root, 46); assert.equal(s.trust.claw, 16);
  const r = applyEffects(s, { canopy: 999, war: -999, trust: { nest: 999 }, flags: ['accord'] });
  assert.equal(r.state.metrics.canopy, 100);
  assert.equal(r.state.metrics.war, 0);
  assert.equal(r.state.trust.nest, 100);
  assert.ok(r.state.flags.includes('accord'));
  assert.equal(s.metrics.canopy, 46, '不应修改原状态');
  const m = mergeEffects({ canopy: 2, trust: { root: 1 }, flags: ['a'] }, { canopy: -1, trust: { root: 2, mud: 1 }, flags: ['a', 'b'] });
  assert.equal(m.metrics.canopy, 1); assert.equal(m.trust.root, 3); assert.deepEqual(m.flags, ['a', 'b']);
  assert.ok(effectChips({ canopy: -2 }).some((c) => c.tone === 'bad'));
  assert.ok(effectChips({ war: 2 })[0].tone === 'bad');
  assert.equal(metricStatus('war', 72).label, '剪枝');
  assert.equal(trustStatus(10).tone, 'bad');
});

test('评级：S / A / B / C 与潮限', () => {
  const job = { par: 36, limit: 120 };
  assert.equal(computeGrade({ time: 30.4, dew: 3, falls: 1 }, job), 'S');
  assert.equal(computeGrade({ time: 30, dew: 2, falls: 0 }, job), 'A', '潮露不足 3 不能 S');
  assert.equal(computeGrade({ time: 30, dew: 5, falls: 2 }, job), 'A', '落水超过 1 次不能 S');
  assert.equal(computeGrade({ time: 36, dew: 0, falls: 0 }, job), 'A');
  assert.equal(computeGrade({ time: 50, dew: 0, falls: 0 }, job), 'B');
  assert.equal(computeGrade({ time: 90, dew: 0, falls: 0 }, job), 'C');
});

test('送达：基础效果 + 评级 + 潮露 + 新回声', () => {
  const s = startNewGame();
  const job = getJob('d1_cure');
  const r = completeDelivery(s, job, { time: 30, dew: 4, falls: 0, echoIds: ['echo_canopy'] });
  assert.equal(r.grade, 'S');
  assert.equal(r.state.phase, 'council');
  assert.equal(r.state.chosenJobId, job.id);
  assert.equal(r.state.dew, 4);
  assert.deepEqual(r.state.echoes, ['echo_canopy']);
  assert.deepEqual(r.newEchoes, ['echo_canopy']);
  // 冠林 +5，风誉 +6(S) +2(潮露) +1(回声) = +9；望乡所 +3 +2(S)
  assert.equal(r.state.metrics.canopy, 51);
  assert.equal(r.state.metrics.fame, 18 + 9);
  assert.equal(r.state.trust.archive, 40 + 3 + 2);
  assert.equal(r.state.history.at(-1).kind, 'delivery');
  assert.equal(r.state.history.at(-1).grade, 'S');
  assert.ok(r.changes.some((c) => c.kind === 'flag' && c.key === 'cure_trial'));
  // 再送一次不重复给新回声奖励
  const s2 = { ...r.state, phase: 'dispatch', day: 1 };
  const r2 = completeDelivery(s2, job, { time: 50, dew: 0, falls: 0, echoIds: ['echo_canopy'] });
  assert.equal(r2.grade, 'B');
  assert.deepEqual(r2.newEchoes, []);
  assert.equal(r2.state.dew, 4);
});

test('弃信：扣风誉、裂痕 +1、委托方 -2，仍进入潮议', () => {
  const s = startNewGame();
  const job = getJob('d3_dose'); // client mud, trust 42
  const r = abandonDelivery(s, job, 'timeout');
  assert.equal(r.state.metrics.fame, 14);
  assert.equal(r.state.metrics.war, 39);
  assert.equal(r.state.trust.mud, 40);
  assert.equal(r.state.phase, 'council');
  assert.equal(r.state.lastResult.abandoned, true);
  assert.equal(r.state.history.at(-1).kind, 'abandon');
});

test('潮议 → 入夜 → 次日 / 落潮', () => {
  const s = startNewGame();
  const council = getCouncil(1);
  const r = resolveCouncil(s, council, 'd1_shelter');
  assert.equal(r.state.day, 2);
  assert.equal(r.state.phase, 'dispatch');
  assert.equal(r.endingId, null);
  assert.ok(r.note.length >= 3, '入夜应产出多条结算明细');
  assert.ok(r.choiceChanges.some((c) => c.key === 'equity'));
  assert.ok(r.state.flags.includes('child_shielded'));
  assert.deepEqual(validateState(r.state), []);
  // 第 7 日应落到某个结局
  const s7 = createState(); s7.day = 7; s7.phase = 'council';
  const r7 = resolveCouncil(s7, getCouncil(7), 'd7_three_seals');
  assert.equal(r7.state.phase, 'ending');
  assert.ok(ENDING_ORDER.includes(r7.endingId));
  assert.ok(r7.state.endingId);
  assert.ok(r7.state.flags.includes('accord'));
});

test('入夜结算：坏消息会累积，也会因好状态回流', () => {
  const s = createState();
  s.metrics.canopy = 30; s.metrics.tide = 30; s.metrics.food = 30; s.metrics.war = 55;
  const bad = nightTick(s);
  const labels = bad.notes.map((n) => n.label).join(' ');
  assert.match(labels, /黑脉/);
  assert.match(labels, /血藻/);
  assert.ok(bad.state.metrics.war > s.metrics.war);
  assert.ok(bad.state.metrics.canopy < s.metrics.canopy);
  // 好状态：林冠与潮境互哺
  const g = createState();
  g.metrics.canopy = 64; g.metrics.tide = 60; g.metrics.food = 60; g.metrics.equity = 55; g.metrics.war = 30;
  g.trust.root = 60; g.trust.nest = 60; g.trust.mud = 55;
  const good = nightTick(g);
  assert.ok(good.notes.some((n) => n.tone === 'good'));
  assert.ok(good.notes.some((n) => /潮平/.test(n.label)), '潮平时应出现「把刀收回鞘里」的良性回流');
  assert.ok(good.state.trust.root > g.trust.root, '潮平应回升根庭信任');
  assert.ok(good.state.metrics.war <= g.metrics.war + 2, '好状态不该让裂痕失控');
});

test('七种落潮的判定与优先级', () => {
  const mk = (over = {}) => {
    const s = createState();
    Object.assign(s.metrics, over.metrics || {});
    Object.assign(s.trust, over.trust || {});
    s.flags = over.flags || [];
    return s;
  };
  assert.equal(endingFor(mk({ metrics: { war: 72, canopy: 90, tide: 90, equity: 80 } })), 'war');
  assert.equal(endingFor(mk({ metrics: { canopy: 31, tide: 90, war: 40 } })), 'blacktide');
  assert.equal(endingFor(mk({ metrics: { tide: 28, canopy: 90, war: 40 } })), 'blacktide');
  const conf = mk({ metrics: { canopy: 58, tide: 52, food: 42, equity: 46, war: 44 }, trust: { root: 48, nest: 52, mud: 50 }, flags: ['accord'] });
  assert.equal(endingFor(conf), 'confluence');
  assert.equal(endingFor({ ...mk({ metrics: { canopy: 58, tide: 52, food: 42, equity: 46, war: 44 }, trust: { root: 48, nest: 52, mud: 50 } }) }), 'afterglow', '没有 accord 时退为红冠余晖');
  assert.equal(endingFor(mk({ metrics: { canopy: 40, tide: 40, war: 40, equity: 58 }, trust: { mud: 62, root: 42 } })), 'mudfoot');
  assert.equal(endingFor(mk({ metrics: { canopy: 58, tide: 50, war: 46, equity: 45 } })), 'afterglow');
  assert.equal(endingFor(mk({ metrics: { canopy: 50, tide: 44, war: 42, equity: 40 } })), 'ironbough');
  assert.equal(endingFor(mk({ metrics: { canopy: 50, tide: 44, war: 50, equity: 46 } })), 'embers');
  assert.equal(ENDING_ORDER.length, 7);
  for (const id of ENDING_ORDER) {
    assert.ok(ENDINGS[id].title && ENDINGS[id].story.length >= 3 && ENDINGS[id].voices.length >= 5);
  }
  const det = endingDetails(mk({ flags: ['mud_seat', 'sluice_opened', 'cure_delivered'] }), 'confluence');
  assert.ok(det.length >= 3);
});

test('水位 / 人口等派生读数不越界；未知 job 处理', () => {
  const s = createState();
  for (const k of METRIC_KEYS) assert.ok(s.metrics[k] >= 0 && s.metrics[k] <= 100);
  assert.equal(getJob('nope'), null);
  assert.equal(getCouncil(99), null);
  const cloned = JSON.parse(JSON.stringify(s));
  assert.deepEqual(validateState(cloned), []);
  assert.equal(clamp(120, 0, 100), 100);
  const c = diffSnapshot(s, { ...s, metrics: { ...s.metrics, canopy: s.metrics.canopy + 2 } });
  assert.equal(c.length, 1);
});
