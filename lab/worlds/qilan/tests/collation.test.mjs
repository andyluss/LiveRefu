// v1.4 · 主线玩法 A《校书有灵》：牌组 / 六卷 / 出牌 / 回合 / 结卷 / 奖励 / 存档。
import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/sim/engine.js';
import {
  COLLATION_PATHS, COLLATION_CARDS, COLLATION_CARD_BY_ID, COLLATION_CASES, COLLATION_CASE_BY_ID,
  COLLATION_COMPANIONS, starterDeck, collationUnlockedCases, collationKindLabel, collationResultLabel,
  shuffleCards, buildCollationArchive, withCollationArchive, normalizeCollations, sanitizeCollation,
  COLLATION_MAX_TURNS, COLLATION_OIL,
} from '../src/content/collation.js';

function pathState(path = 'nature') { return E.chooseCollationPath(E.createRun(11000), path); }
function handState(hand) {
  let s = pathState('nature');
  s = E.startCollation(s, 'case-1', 'tang');
  s.collation.current.hand = hand.slice();
  s.collation.current.draw = [];
  s.collation.current.discard = [];
  s.collation.current.oil = COLLATION_OIL;
  return s;
}

test('校书有灵内容：3 条路 / 24 张牌（8 起始 + 12 奖励 + 4 同席）/ 6 卷', () => {
  assert.equal(COLLATION_PATHS.length, 3);
  assert.deepEqual(COLLATION_PATHS.map((p) => p.id), ['nature', 'poetry', 'stars']);
  for (const p of COLLATION_PATHS) assert.equal(starterDeck(p.id).length, 8);
  assert.equal(COLLATION_CARDS.length, 24);
  assert.equal(COLLATION_CARDS.filter((c) => c.reward).length, 12);
  assert.equal(COLLATION_CARDS.filter((c) => c.companion).length, 4);
  assert.equal(COLLATION_COMPANIONS.length, 4);
  assert.equal(COLLATION_CASES.length, 6);
  assert.deepEqual(COLLATION_CASES.map((c) => c.unlockPhase), [1, 3, 5, 7, 9, 11]);
  assert.equal(collationUnlockedCases(1).length, 1);
  assert.equal(collationUnlockedCases(5).length, 3);
  assert.equal(collationUnlockedCases(12).length, 6);
  for (const cs of COLLATION_CASES) {
    assert.equal(cs.doubts.length, 3);
    assert.equal(cs.rewards.length, 3);
    for (const id of cs.rewards) assert.equal(COLLATION_CARD_BY_ID[id]?.reward, true);
    for (const d of cs.doubts) assert.ok(d.need >= 4 && d.need <= 7, `${cs.id} need`);
  }
  for (const id of ['duixiao', 'xidu', 'pizhu', 'pangzheng', 'lixiao', 'taxiao', 'queyi', 'liubai']) {
    assert.equal(COLLATION_CARD_BY_ID[id]?.reward, undefined, `${id} 是起始牌`);
    assert.equal(starterDeck('nature').includes(id) || starterDeck('poetry').includes(id) || starterDeck('stars').includes(id), true);
  }
  assert.equal(COLLATION_CARD_BY_ID.pizhu.cost, 0);
  assert.equal(collationKindLabel('异文'), '异文');
  assert.equal(collationResultLabel('dingben'), '定本');
  assert.equal(collationResultLabel('cunyi'), '存疑本');
  assert.deepEqual(shuffleCards(['a', 'b', 'c'], 7), shuffleCards(['a', 'b', 'c'], 7));
});

test('选路 / 开卷：一季只能选一次；一卷四回合三灯油；同席牌临时入组', () => {
  let s = E.createRun(11100);
  assert.throws(() => E.startCollation(s, 'case-1'), /校书路/);
  assert.throws(() => E.chooseCollationPath(s, 'bogus'), /校书路/);
  s = E.chooseCollationPath(s, 'nature');
  assert.equal(s.collation.path, 'nature');
  assert.equal(s.collation.deck.length, 8);
  assert.throws(() => E.chooseCollationPath(s, 'poetry'), /选过/);
  assert.throws(() => E.startCollation(s, 'case-2'), /第 3 潮/);
  s = E.startCollation(s, 'case-1', 'tang');
  const cur = s.collation.current;
  assert.equal(cur.caseId, 'case-1');
  assert.equal(cur.turn, 1);
  assert.equal(cur.maxTurns, COLLATION_MAX_TURNS);
  assert.equal(cur.oil, 3);
  assert.equal(cur.hand.length, 5);
  assert.equal(cur.doubts.length, 3);
  assert.equal(cur.doubts.every((d) => d.proof === 0 && !d.done), true);
  const all = [...cur.hand, ...cur.draw, ...cur.discard, ...cur.exhaust];
  assert.equal(all.length, 9, '8 起始牌 + 1 张同席牌');
  assert.equal(all.includes('comp-tang'), true);
  assert.throws(() => E.startCollation(s, 'case-1'), /手上还有一卷/);
  assert.throws(() => E.collationPlay(s, 99, 0), /手/);
  assert.throws(() => E.collationPlay(s, 0, 99), /疑点|手|目标/);
});

test('出牌：批注→对校 combo；异文加成；他校全体；消耗存疑；灯油 / 目标校验', () => {
  let s = handState(['pizhu', 'duixiao']);
  s.collation.current.doubts[0].need = 9;
  s.collation.current.doubts[0].kind = '异文';
  s.collation.current.doubts[1].need = 9;
  s.collation.current.doubts[2].need = 9;
  s = E.collationPlay(s, 0, 0); // 批注：+2
  assert.equal(s.collation.current.doubts[0].bonus, 2);
  assert.equal(s.collation.current.oil, 3, '批注 0 费');
  assert.equal(s.collation.current.hand.length, 1);
  s = E.collationPlay(s, 0, 0); // 对校：2 + 异文1 + 批注2 = 5
  assert.equal(s.collation.current.doubts[0].proof, 5);
  assert.equal(s.collation.current.doubts[0].bonus, 0);
  assert.equal(s.collation.current.oil, 2);
  assert.equal(s.collation.current.playedIds.includes('duixiao'), true);

  // 他校：全体 1，衍文 +1
  let t = handState(['taxiao']);
  t.collation.current.doubts[0].kind = '衍';
  t = E.collationPlay(t, 0, null);
  assert.equal(t.collation.current.doubts[0].proof, 2);
  assert.equal(t.collation.current.doubts[1].proof, 1);
  assert.equal(t.collation.current.doubts[2].proof, 1);

  // 守阙：先阙疑攒 1 存疑，再消耗：所有未定各 +1
  let q = handState(['queyi', 'shouque']);
  q.collation.current.draw = [];
  q = E.collationPlay(q, 0, null);
  assert.equal(q.collation.current.doubt, 1);
  q = E.collationPlay(q, 0, null);
  assert.equal(q.collation.current.doubt, 0);
  assert.equal(q.collation.current.doubts[0].proof, 1);

  // 灯油不够 / 目标已校定 / 无存疑可守
  let u = handState(['lixiao']);
  u.collation.current.oil = 1;
  assert.throws(() => E.collationPlay(u, 0, 0), /灯油/);
  let v = handState(['shouque']);
  assert.throws(() => E.collationPlay(v, 0, null), /存疑/);
  let w = handState(['duixiao']);
  w.collation.current.doubts[0].done = true;
  w.collation.current.doubts[0].proof = w.collation.current.doubts[0].need;
  assert.throws(() => E.collationPlay(w, 0, 0), /疑点|目标/);
});

test('抽牌 / 回合：回合结束弃手牌抽 5、灯油回 3；四回合没清完 → 存疑本', () => {
  let s = pathState('poetry');
  s = E.startCollation(s, 'case-1', 'tang');
  const cur = s.collation.current;
  // 故意不打：用一张最贵的牌把灯油耗一点，然后连按 4 个回合结束
  // 找一张 cost>0、非 one 或 one 的牌；用简单方式直接把灯油设为 0 也行？仍要验证 endTurn 逻辑。
  s.collation.current.oil = 0;
  s = E.collationEndTurn(s);
  assert.equal(s.collation.current.turn, 2);
  assert.equal(s.collation.current.oil, 3);
  assert.equal(s.collation.current.hand.length, 5);
  assert.equal(s.collation.current.log[0].text.includes('第 2 回合'), true);
  s = E.collationEndTurn(s);
  s = E.collationEndTurn(s);
  assert.equal(s.collation.current.turn, 4);
  assert.equal(s.collation.current.status, 'playing');
  s = E.collationEndTurn(s);
  assert.equal(s.collation.current.status, 'settled');
  assert.equal(s.collation.current.result, 'cunyi');
  assert.equal(s.collation.pendingReward?.caseId, 'case-1');
  assert.equal(s.collation.completed['case-1'].result, 'cunyi');
  assert.equal(s.insight, 18, '存疑本不扣不加');
  assert.equal(s.collation.pendingReward.choices.length, 3);
  assert.throws(() => E.collationEndTurn(s), /没有在做的校次/);
  // 三选一：加牌 + 清 pending + 当前卷清空
  const cardId = s.collation.pendingReward.choices[0];
  const before = s.collation.deck.length;
  s = E.collationChooseReward(s, cardId);
  assert.equal(s.collation.deck.length, before + 1);
  assert.equal(s.collation.deck.includes(cardId), true);
  assert.equal(s.collation.completed['case-1'].rewardCard, cardId);
  assert.equal(s.collation.current, null);
  assert.equal(s.collation.pendingReward, null);
  assert.throws(() => E.collationChooseReward(s, cardId), /待选/);
  assert.throws(() => E.startCollation(s, 'case-1'), /校过了/);
});

test('定本：清完疑点即结卷、+1 烛思；只能收本卷 3 张奖励之一；after 可开下一卷', () => {
  let s = handState(['duixiao']);
  s.collation.current.doubts = [
    { id: 'd1', kind: '异文', label: '校定这一处', need: 1, proof: 0, bonus: 0, done: false },
    { id: 'd2', kind: '讹', label: '一处', need: 1, proof: 0, bonus: 0, done: false },
    { id: 'd3', kind: '脱', label: '一处', need: 1, proof: 0, bonus: 0, done: false },
  ];
  s = E.collationPlay(s, 0, 0); // 第一处清掉，其余还没清，仍 playing
  assert.equal(s.collation.current.status, 'playing');
  assert.equal(s.collation.current.doubts[0].done, true);

  // 让第二处已定，第三处差 2 点：用「对校」收尾
  s.collation.current.doubts[1] = { id: 'd2', kind: '讹', label: '一处', need: 1, proof: 1, bonus: 0, done: true };
  s.collation.current.doubts[2] = { id: 'd3', kind: '脱', label: '一处', need: 2, proof: 0, bonus: 0, done: false };
  s.collation.current.hand = ['duixiao'];
  s.collation.current.oil = 3;
  s = E.collationPlay(s, 0, 2);
  assert.equal(s.collation.current.status, 'settled');
  assert.equal(s.collation.current.result, 'dingben');
  assert.equal(s.insight, 19, '定本 +1 烛思');
  assert.equal(s.collation.completed['case-1'].result, 'dingben');
  assert.throws(() => E.collationChooseReward(s, 'not-a-card'), /不在这一卷/);
  const cardId = s.collation.pendingReward.choices[1];
  s = E.collationChooseReward(s, cardId);
  assert.equal(s.collation.current, null);
  s.phase = 3;
  s = E.startCollation(s, 'case-2', 'li');
  assert.equal(s.collation.current.caseId, 'case-2');
  assert.equal([...s.collation.current.hand, ...s.collation.current.draw].includes('comp-li'), true, '同席牌随第二卷加入');
});

test('整季六卷：简单策略下三条路都能把六卷校成定本；奖励能进牌组', () => {
  const auto = (state) => {
    let s = state;
    let guard = 0;
    while (s.collation.current?.status === 'playing' && guard++ < 30) {
      const cur = s.collation.current;
      if (!cur.hand.length) { s = E.collationEndTurn(s); continue; }
      const opts = [];
      for (let i = 0; i < cur.hand.length; i++) {
        const card = COLLATION_CARD_BY_ID[cur.hand[i]];
        if (!card || card.cost > cur.oil) continue;
        if (card.target === 'one') for (let t = 0; t < cur.doubts.length; t++) { if (!cur.doubts[t].done) opts.push({ i, t, card }); }
        else if (!(card.effects?.spendDoubt && cur.doubt <= 0)) opts.push({ i, t: 0, card });
      }
      if (!opts.length) { s = E.collationEndTurn(s); continue; }
      const score = ({ t, card }) => {
        const e = card.effects || {}; const d = cur.doubts[t]; let sc = 1;
        if (e.mark) sc = d.bonus === 0 ? 2.5 : 0.2;
        else if (e.proof) sc = e.proof + (e.bonusKind === d.kind ? e.bonus || 0 : 0) + (d.bonus || 0) + (e.bonusIfMarked && d.bonus ? e.bonusIfMarked : 0);
        else if (e.proofAll) sc = 2.3 * cur.doubts.filter((x) => !x.done).length;
        else if (e.spendDoubt) sc = cur.doubt > 0 ? 3 * cur.doubt : -1;
        else if (e.oil) sc = 2.8; else if (e.draw) sc = 2; else if (e.doubt) sc = 1.5;
        if (card.cost === 0 && e.exhaust) sc += 0.3;
        return sc;
      };
      opts.sort((a, b) => score(b) - score(a));
      s = E.collationPlay(s, opts[0].i, opts[0].t);
    }
    if (s.collation.current?.status === 'playing') s = E.collationEndTurn(s);
    return s;
  };
  for (const path of ['nature', 'poetry', 'stars']) {
    let s = pathState(path);
    let ding = 0;
    for (const cs of COLLATION_CASES) {
      s.phase = cs.unlockPhase;
      s = E.startCollation(s, cs.id, 'tang');
      let guard = 0;
      while (s.collation.current?.status === 'playing' && guard++ < 20) s = auto(s);
      assert.equal(s.collation.current.result, 'dingben', `${path} ${cs.id} 应可定本`);
      ding += 1;
      const pick = s.collation.pendingReward.choices[0];
      s = E.collationChooseReward(s, pick);
    }
    assert.equal(ding, 6);
    assert.equal(Object.keys(s.collation.completed).length, 6);
    assert.equal(s.collation.deck.length, 14);
    assert.equal(s.insight, 24, '6 个定本 +6 烛思');
  }
});

test('hydrate / 旧档 / 归档：进行中局保留；坏档回退空；meta.collations 幂等', () => {
  let s = pathState('poetry');
  s = E.startCollation(s, 'case-1', 'man');
  s = E.collationPlay(s, 0, 0).collation?.current ? s : s; // noop
  // 直接打一张可打的牌，保证状态变化
  const c0 = s.collation.current;
  const idx = c0.hand.findIndex((id) => { const c = COLLATION_CARD_BY_ID[id]; return c && c.cost <= c0.oil && (c.target !== 'one' || c0.doubts.some((d) => !d.done)) && !(c.effects?.spendDoubt && c0.doubt <= 0); });
  if (idx >= 0) s = E.collationPlay(s, idx, 0);
  const h = E.hydrateRun(JSON.parse(JSON.stringify(s)));
  assert.ok(h);
  assert.equal(h.collation.path, 'poetry');
  assert.equal(h.collation.deck.length, 8);
  assert.equal(h.collation.current?.caseId, 'case-1');
  assert.equal(h.collation.current?.hand.length, s.collation.current.hand.length);
  assert.deepEqual(h.collation.current.doubts.map((d) => d.proof), s.collation.current.doubts.map((d) => d.proof));

  // 旧档无 collation → 空校书录
  const raw = JSON.parse(JSON.stringify(s)); delete raw.collation;
  const old = E.hydrateRun(raw);
  assert.ok(old); assert.equal(old.collation.path, null); assert.deepEqual(old.collation.deck, []);

  // 坏档：非法牌 / 坏进行中局 → 清掉
  const bad = E.hydrateRun({ ...JSON.parse(JSON.stringify(s)), collation: { ...s.collation, deck: ['bogus', 'duixiao'], current: { caseId: 'bogus' }, pendingReward: { caseId: 'x', choices: ['junk'] } } });
  assert.ok(bad); assert.deepEqual(bad.collation.deck, ['duixiao']); assert.equal(bad.collation.current, null); assert.equal(bad.collation.pendingReward, null);
  assert.equal(sanitizeCollation(null).path, null);
  assert.deepEqual(normalizeCollations([{ start: 1, cases: [] }, { start: 2 }, null]), [{ start: 1, cases: [] }]);

  // 归档
  let f = pathState('nature'); f = E.startCollation(f, 'case-1', 'tang');
  f.collation.current.doubts.forEach((d) => { d.done = true; d.proof = d.need; });
  // 通过结束回合触发存疑？不，直接造定本：用 collationEndTurn 会判 done → dingben
  f = E.collationEndTurn(f);
  assert.equal(f.collation.pendingReward?.result, 'dingben');
  const entry = buildCollationArchive(f);
  assert.ok(entry); assert.equal(entry.pathName, '自然志'); assert.equal(entry.cases.length, 1); assert.equal(entry.dingben, 1);
  let meta = withCollationArchive({ collations: [] }, f);
  assert.equal(meta.collations.length, 1);
  meta = withCollationArchive(meta, f);
  assert.equal(meta.collations.length, 1, '同一起点幂等');
  assert.equal(withCollationArchive(meta, E.createRun(11999)).collations.length, 1, '没选路的不归档');
});
