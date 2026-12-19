// 《晞壤 · 心潮》模拟层测试（node:test，零依赖）
//
// 运行：cd lab/worlds/xirang && node --test tests/
//
// 覆盖：
//   1. 初始 state / canon 起始值
//   2. 内容一致性（events / actions / endings）
//   3. chooseEventOption / useAction / settleTurn / getDerived 的契约与纯函数性
//   4. 非法操作错误码：重复行动、跳事件、未用尽心灯入夜、home 缺 target …
//   5. clamp 与 state 不变量
//   6. 确定性、JSON 序列化 → hydrateRun → 继续
//   7. 完整 12 旬、journal / history / lastNight / report
//   8. hydrateRun 损坏存档拒绝与可选字段补默认
//   9. ending.js 阈值边界与判定顺序
//  10. 七个结局各自的可达序列（真实 12 旬，逐条断言）
//  11. playtest.mjs 的确定性小样

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  createRun, getCurrentEvent, chooseEventOption, useAction, settleTurn,
  getDerived, hydrateRun, validateGameData, eventForTurn,
} from '../src/sim/engine.js';
import {
  MAX_TURNS, SAVE_VERSION, ACTIONS_PER_TURN, ACTION_IDS, STAT_KEYS, MACRO_KEYS,
  FACTION_KEYS, NPC_KEYS, ENDING_IDS, STAT_META, MACRO_META, FACTION_META,
  STAT_BOUNDS, MACRO_BOUNDS, INITIAL_STATS, INITIAL_MACRO, INITIAL_FACTIONS, INITIAL_BONDS,
  describeStat, describeMacro,
} from '../src/sim/rules.js';
import {
  resolveEnding, resolveEndingDetailed, evaluateEndings, endingNearMisses,
  ENDING_ORDER, ENDING_THRESHOLDS,
} from '../src/sim/ending.js';
import { EVENTS } from '../src/content/events.js';
import { ACTIONS } from '../src/content/actions.js';
import { ENDING_IDS as CONTENT_ENDING_IDS, buildEndingPage } from '../src/content/endings.js';
import {
  ENDING_PATHS, EXTRA_ROUTES, playSequence, THEME_STRATEGIES,
  simulateRandom, simulateTheme, runPlaytest,
} from '../scripts/playtest.mjs';

// ── 测试小工具 ──────────────────────────────────────────────────────────────

const clone = (v) => JSON.parse(JSON.stringify(v));

function deepFreeze(obj) {
  if (obj && typeof obj === 'object' && !Object.isFrozen(obj)) {
    Object.freeze(obj);
    for (const v of Object.values(obj)) deepFreeze(v);
  }
  return obj;
}

function assertSimError(fn, code) {
  let caught = null;
  try {
    fn();
  } catch (err) {
    caught = err;
  }
  assert.ok(caught, `应当抛出 ${code}，但没有抛错`);
  assert.equal(caught.code, code, `错误码应为 ${code}，实际为 ${caught.code}：${caught.message}`);
  return caught;
}

const SNAPSHOT_KEYS = ['stats', 'macro', 'factions', 'bonds'];

function snapshotOf(state) {
  return {
    turn: state.turn,
    stats: { ...state.stats },
    macro: { ...state.macro },
    factions: { ...state.factions },
    bonds: { ...state.bonds },
  };
}

/** 全量不变量：任何一步结束后都必须成立。 */
function assertStateInvariants(state, where = '') {
  const ctx = where ? `（${where}）` : '';
  assert.equal(state.version, SAVE_VERSION, `version${ctx}`);
  assert.equal(typeof state.playerName, 'string', `playerName${ctx}`);
  assert.ok(state.playerName.length > 0, `playerName 非空${ctx}`);
  assert.ok(Number.isInteger(state.turn) && state.turn >= 1 && state.turn <= MAX_TURNS, `turn${ctx}`);
  assert.ok(['event', 'action', 'ended'].includes(state.phase), `phase${ctx}`);

  for (const key of STAT_KEYS) {
    const v = state.stats[key];
    assert.ok(Number.isInteger(v) && v >= 0 && v <= 100, `stats.${key} 越界：${v}${ctx}`);
  }
  assert.equal(Object.keys(state.stats).length, STAT_KEYS.length, `stats 键数${ctx}`);
  for (const key of FACTION_KEYS) {
    const v = state.factions[key];
    assert.ok(Number.isInteger(v) && v >= 0 && v <= 100, `factions.${key} 越界：${v}${ctx}`);
  }
  for (const key of NPC_KEYS) {
    const v = state.bonds[key];
    assert.ok(Number.isInteger(v) && v >= 0 && v <= 100, `bonds.${key} 越界：${v}${ctx}`);
  }
  assert.ok(Number.isInteger(state.macro.prices) && state.macro.prices >= 40 && state.macro.prices <= 200, `prices${ctx}`);
  assert.ok(Number.isInteger(state.macro.jobs) && state.macro.jobs >= 0 && state.macro.jobs <= 100, `jobs${ctx}`);
  assert.ok(Number.isInteger(state.macro.debt) && state.macro.debt >= 0 && state.macro.debt <= 100, `debt${ctx}`);

  assert.ok(Array.isArray(state.usedActions), `usedActions${ctx}`);
  assert.equal(new Set(state.usedActions).size, state.usedActions.length, `usedActions 重复${ctx}`);
  for (const a of state.usedActions) assert.ok(ACTION_IDS.includes(a), `usedActions 未知行动 ${a}${ctx}`);
  assert.ok(state.actionsLeft >= 0 && state.actionsLeft <= ACTIONS_PER_TURN, `actionsLeft${ctx}`);
  assert.equal(state.actionsLeft + state.usedActions.length, ACTIONS_PER_TURN, `actionsLeft + usedActions ≠ 2${ctx}`);

  assert.ok(state.flags && typeof state.flags === 'object' && !Array.isArray(state.flags), `flags${ctx}`);
  for (const v of Object.values(state.flags)) assert.equal(typeof v, 'boolean', `flags 值应为 boolean${ctx}`);

  assert.ok(Array.isArray(state.clues), `clues${ctx}`);
  for (const c of state.clues) {
    assert.equal(typeof c.id, 'string');
    assert.equal(typeof c.text, 'string');
    assert.ok(Number.isInteger(c.turn) && c.turn >= 1 && c.turn <= MAX_TURNS);
  }
  assert.equal(new Set(state.clues.map((c) => c.id)).size, state.clues.length, `clues.id 重复${ctx}`);

  // journal：按时间顺序、id 唯一、turn 落在 1..当前
  assert.ok(Array.isArray(state.journal), `journal${ctx}`);
  const jids = new Set();
  let prevTurn = 0;
  for (const j of state.journal) {
    assert.equal(typeof j.id, 'string', `journal.id${ctx}`);
    assert.ok(!jids.has(j.id), `journal.id 重复：${j.id}${ctx}`);
    jids.add(j.id);
    assert.ok(['event', 'action', 'night'].includes(j.kind), `journal.kind${ctx}`);
    assert.ok(Number.isInteger(j.turn) && j.turn >= 1 && j.turn <= state.turn, `journal.turn${ctx}`);
    assert.ok(j.turn >= prevTurn, `journal.turn 应非递减${ctx}`);
    prevTurn = j.turn;
    assert.equal(typeof j.text, 'string', `journal.text${ctx}`);
    assert.equal(typeof j.title, 'string', `journal.title${ctx}`);
    assert.equal(typeof j.icon, 'string', `journal.icon${ctx}`);
    assert.equal(typeof j.kicker, 'string', `journal.kicker${ctx}`);
    assert.ok(j.changes && typeof j.changes === 'object', `journal.changes${ctx}`);
  }

  // history：0..turn 的逐旬快照（ended 时含第 12 旬）
  const expectedHistory = state.phase === 'ended' ? state.turn + 1 : state.turn;
  assert.equal(state.history.length, expectedHistory, `history 长度${ctx}`);
  assert.equal(state.history[0].turn, 0, `history[0].turn${ctx}`);
  for (let i = 0; i < state.history.length; i += 1) {
    const snap = state.history[i];
    assert.equal(snap.turn, i, `history[${i}].turn${ctx}`);
    for (const key of SNAPSHOT_KEYS) assert.ok(snap[key], `history[${i}].${key}${ctx}`);
  }
  assert.deepEqual(state.history[0].stats, INITIAL_STATS, `history[0] 起始水位${ctx}`);
  assert.deepEqual(state.history[0].macro, INITIAL_MACRO, `history[0] 起始宏观${ctx}`);

  if (state.phase === 'event') {
    assert.equal(state.actionsLeft, ACTIONS_PER_TURN, `event 阶段 actionsLeft${ctx}`);
    assert.equal(state.usedActions.length, 0, `event 阶段 usedActions${ctx}`);
    assert.equal(state.currentEventId, eventForTurn(state.turn)?.id, `event 阶段 currentEventId${ctx}`);
    assert.equal(state.endingId, null, `event 阶段 endingId${ctx}`);
    assert.equal(state.endingTurn, null, `event 阶段 endingTurn${ctx}`);
  } else if (state.phase === 'action') {
    assert.equal(state.currentEventId, null, `action 阶段 currentEventId${ctx}`);
    assert.equal(state.endingId, null, `action 阶段 endingId${ctx}`);
    assert.equal(state.endingTurn, null, `action 阶段 endingTurn${ctx}`);
  } else {
    assert.equal(state.actionsLeft, 0, `ended 阶段 actionsLeft${ctx}`);
    assert.equal(state.usedActions.length, ACTIONS_PER_TURN, `ended 阶段 usedActions${ctx}`);
    assert.equal(state.currentEventId, null, `ended 阶段 currentEventId${ctx}`);
    assert.ok(ENDING_IDS.includes(state.endingId), `ended 阶段 endingId${ctx}`);
    assert.equal(state.endingTurn, state.turn, `ended 阶段 endingTurn${ctx}`);
    assert.equal(state.endingId, resolveEnding(state), `endingId 应 == resolveEnding(state)${ctx}`);
  }

  if (state.turn === 1) {
    assert.equal(state.lastNight, null, `第 1 旬 lastNight 应为 null${ctx}`);
  } else {
    assert.ok(state.lastNight && typeof state.lastNight === 'object', `turn>1 应有 lastNight${ctx}`);
    const expectedReportTurn = state.phase === 'ended' ? state.turn : state.turn - 1;
    assert.equal(state.lastNight.turn, expectedReportTurn, `lastNight.turn${ctx}`);
    const lastSnap = state.history[state.history.length - 1];
    assert.deepEqual(state.lastNight.after, lastSnap, `lastNight.after 应 == 最新 history 快照${ctx}`);
    assert.equal(state.lastNight.before.turn, expectedReportTurn, `lastNight.before.turn${ctx}`);
    assert.ok(state.lastNight.entries.length >= 5 && state.lastNight.entries.length <= 10, `lastNight.entries 5–10${ctx}`);
  }
}

/** 从某条序列的第 startTurn 旬（0-based）接着走。 */
function continueSequence(seq, startState, startTurn = 0) {
  let state = startState;
  for (let t = startTurn; t < MAX_TURNS; t += 1) {
    state = chooseEventOption(state, seq.options[t]).state;
    for (const raw of seq.actions[t]) {
      const spec = typeof raw === 'string' ? { id: raw } : raw;
      state = useAction(state, spec.id, spec.target ? { target: spec.target } : {}).state;
    }
    state = settleTurn(state).state;
  }
  return state;
}

// ── 1. 初始 state ───────────────────────────────────────────────────────────

describe('1. 初始 state 与 canon 起始值', () => {
  it('createRun 的起始 state 与 canon §6 完全一致', () => {
    const s = createRun();
    assert.equal(s.version, SAVE_VERSION);
    assert.equal(s.playerName, '听汐使');
    assert.equal(s.turn, 1);
    assert.equal(s.phase, 'event');
    assert.equal(s.actionsLeft, ACTIONS_PER_TURN);
    assert.equal(s.actionsLeft, 2);
    assert.deepEqual(s.usedActions, []);
    assert.deepEqual(s.stats, {
      water: 41, food: 55, livelihood: 47, trust: 61, burnout: 36, border: 43, standing: 50,
    });
    assert.deepEqual(s.macro, { prices: 124, jobs: 57, debt: 68 });
    assert.deepEqual(s.factions, { council: 52, workers: 45, merchants: 40, wardens: 48, healers: 56 });
    assert.deepEqual(s.bonds, { cheng: 24, wenjin: 22, luolan: 18, qilan: 20, lingzhou: 26 });
    assert.deepEqual(s.flags, {});
    assert.deepEqual(s.clues, []);
    assert.deepEqual(s.journal, []);
    assert.deepEqual(s.visits, { well: 0, sunyard: 0, market: 0, north: 0, heart: 0, home: 0 });
    assert.equal(s.currentEventId, 'e01');
    assert.equal(s.endingId, null);
    assert.equal(s.endingTurn, null);
    assert.equal(s.lastNight, null);
    assert.equal(s.history.length, 1);
    assert.deepEqual(s.history[0], {
      turn: 0,
      stats: { ...INITIAL_STATS },
      macro: { ...INITIAL_MACRO },
      factions: { ...INITIAL_FACTIONS },
      bonds: { ...INITIAL_BONDS },
    });
    assertStateInvariants(s, 'createRun');
  });

  it('playerName 规范化：trim / 缺省 / 超长截断', () => {
    assert.equal(createRun({ playerName: '  小满  ' }).playerName, '小满');
    assert.equal(createRun({ playerName: '' }).playerName, '听汐使');
    assert.equal(createRun({ playerName: '   ' }).playerName, '听汐使');
    assert.equal(createRun({ playerName: null }).playerName, '听汐使');
    assert.equal(createRun({ playerName: '耳'.repeat(40) }).playerName.length, 24);
    assert.equal(createRun({ playerName: '耳'.repeat(40) }).playerName, '耳'.repeat(24));
    assert.equal(createRun({}).playerName, '听汐使');
    assert.equal(createRun().playerName, '听汐使');
  });

  it('createRun 每次返回全新对象（深改一个不影响另一个）', () => {
    const a = createRun();
    a.stats.water = 0;
    a.flags.hacked = true;
    a.history[0].stats.water = 0;
    a.visits.well = 99;
    const b = createRun();
    assert.equal(b.stats.water, 41);
    assert.deepEqual(b.flags, {});
    assert.equal(b.history[0].stats.water, 41);
    assert.equal(b.visits.well, 0);
  });

  it('getCurrentEvent 第 1 旬返回 e01；事件与 turn 对应；phase 改变后为 null', () => {
    const s = createRun();
    const ev = getCurrentEvent(s);
    assert.equal(ev.id, 'e01');
    assert.equal(ev.turn, 1);
    assert.equal(ev.title, '井绳短了一指');
    assert.equal(ev.options.length, 3);
    const after = chooseEventOption(s, 'listen').state;
    assert.equal(getCurrentEvent(after), null);
  });

  it('rules 元数据：STAT_META / MACRO_META / describeStat / describeMacro 的形状', () => {
    for (const key of STAT_KEYS) {
      const meta = STAT_META[key];
      assert.ok(meta, `STAT_META.${key}`);
      assert.equal(typeof meta.label, 'string');
      assert.ok(meta.label.length > 0);
      assert.ok(['high', 'low'].includes(meta.good));
    }
    for (const key of MACRO_KEYS) {
      const meta = MACRO_META[key];
      assert.ok(meta && typeof meta.label === 'string' && meta.label.length > 0);
      assert.equal(typeof meta.unit, 'string');
    }
    for (const key of FACTION_KEYS) {
      const meta = FACTION_META[key];
      assert.ok(meta && typeof meta.label === 'string' && typeof meta.glyph === 'string' && meta.color);
    }
    const d = describeStat('water', 41);
    assert.equal(d.label, '水位');
    assert.ok(['good', 'ok', 'warn', 'bad'].includes(d.tone));
    assert.equal(typeof d.text, 'string');
    assert.equal(describeStat('water', 0).tone, 'bad');
    assert.equal(describeStat('water', 100).tone, 'good');
    assert.equal(describeStat('burnout', 100).tone, 'bad');
    const m = describeMacro('prices', 124);
    assert.equal(m.label, '灯价');
    assert.equal(typeof m.text, 'string');
    assert.equal(m.tone, 'ok');
    assert.equal(describeMacro('prices', 160).tone, 'bad');
    assert.equal(describeMacro('jobs', 57).label, '有工率');
    assert.equal(describeMacro('jobs', 57).unit, '%');
  });
});

// ── 2. 内容一致性 ───────────────────────────────────────────────────────────

describe('2. 内容一致性（events / actions / endings）', () => {
  it('validateGameData 通过（ok === true，errors 为空）', () => {
    const res = validateGameData();
    assert.equal(res.ok, true, `validateGameData errors: ${res.errors.join(' | ')}`);
    assert.deepEqual(res.errors, []);
  });

  it('12 个事件：id e01..e12、turn 1..12 连续不重复、每事件恰好 3 个唯一选项', () => {
    assert.equal(EVENTS.length, 12);
    const ids = new Set();
    for (let i = 0; i < EVENTS.length; i += 1) {
      const ev = EVENTS[i];
      assert.equal(ev.id, `e${String(i + 1).padStart(2, '0')}`);
      assert.equal(ev.turn, i + 1);
      assert.ok(!ids.has(ev.id));
      ids.add(ev.id);
      assert.equal(typeof ev.title, 'string');
      assert.ok(ev.title.length > 0);
      assert.equal(typeof ev.kicker, 'string');
      assert.equal(typeof ev.lede, 'string');
      assert.ok(Array.isArray(ev.body) && ev.body.length >= 2 && ev.body.length <= 4, `${ev.id} body 2–4 段`);
      assert.ok(ev.body.every((p) => typeof p === 'string' && p.length > 0));
      assert.equal(typeof ev.place, 'string');
      assert.equal(typeof ev.glyph, 'string');
      assert.equal(ev.options.length, 3, `${ev.id} 应有 3 个选项`);
      assert.equal(new Set(ev.options.map((o) => o.id)).size, 3, `${ev.id} 选项 id 必须唯一`);
      for (const o of ev.options) {
        assert.equal(typeof o.label, 'string');
        assert.ok(o.label.length > 0 && o.label.length <= 24, `${ev.id}/${o.id} label ≤24 字`);
        assert.equal(typeof o.hint, 'string');
        assert.ok(o.hint.length > 0 && o.hint.length <= 34, `${ev.id}/${o.id} hint ≤34 字`);
      }
      if (ev.quote != null) {
        assert.equal(typeof ev.quote.text, 'string');
        assert.equal(typeof ev.quote.who, 'string');
      }
    }
    assert.equal(eventForTurn(1).id, 'e01');
    assert.equal(eventForTurn(12).id, 'e12');
    assert.equal(eventForTurn(13), null);
  });

  it('每个选项的 outcome 合法：文本、数值键、旗标、news，并且有得有失（权衡）', () => {
    for (const ev of EVENTS) {
      for (const opt of ev.options) {
        const o = opt.outcome;
        const at = `${ev.id}/${opt.id}`;
        assert.ok(o && typeof o === 'object', `${at} outcome`);
        assert.equal(typeof o.title, 'string');
        assert.ok(o.title.length > 0, `${at} outcome.title`);
        assert.equal(typeof o.text, 'string');
        assert.ok(o.text.length > 0, `${at} outcome.text`);
        for (const [field, allowed] of [
          ['effects', STAT_KEYS], ['macro', MACRO_KEYS], ['factions', FACTION_KEYS], ['bonds', NPC_KEYS],
        ]) {
          assert.ok(o[field] && typeof o[field] === 'object', `${at}.${field}`);
          for (const [k, v] of Object.entries(o[field])) {
            assert.ok(allowed.includes(k), `${at}.${field} 未知键 ${k}`);
            assert.ok(Number.isFinite(v) && Number.isInteger(v), `${at}.${field}.${k} 应为整数`);
          }
        }
        assert.ok(Array.isArray(o.flags), `${at}.flags`);
        assert.ok(o.flags.every((f) => typeof f === 'string' && f.length > 0));
        assert.equal(new Set(o.flags).size, o.flags.length, `${at}.flags 不应重复`);
        assert.ok(o.flags.length >= 1, `${at} 至少设置 1 个 flag`);
        assert.ok(Array.isArray(o.news), `${at}.news`);
        assert.ok(o.news.every((n) => typeof n === 'string' && n.length > 0), `${at}.news`);
        assert.ok(o.news.length >= 1 && o.news.length <= 2, `${at}.news 1–2 条`);

        // 权衡：stats+macro+factions+bonds 里既有正也有负
        const allDeltas = [
          ...Object.values(o.effects), ...Object.values(o.macro),
          ...Object.values(o.factions), ...Object.values(o.bonds),
        ];
        assert.ok(allDeltas.some((v) => v > 0), `${at} 至少有一个正向收益`);
        assert.ok(allDeltas.some((v) => v < 0), `${at} 至少有一个代价`);
      }
    }
  });

  it('终局三旗：e12 的三个选项各设一个；且只由终局选项设置', () => {
    const e12 = EVENTS.find((e) => e.turn === 12);
    assert.deepEqual(e12.options.map((o) => o.outcome.flags).flat().sort(),
      ['hold_home', 'tide_covenant', 'tide_vote']);
    const counts = {};
    for (const ev of EVENTS) {
      for (const opt of ev.options) {
        for (const f of opt.outcome.flags) counts[f] = (counts[f] ?? 0) + 1;
      }
    }
    for (const f of ['tide_covenant', 'hold_home', 'tide_vote']) {
      assert.equal(counts[f], 1, `终局旗 ${f} 应只在 e12 出现一次`);
    }
    // 既有约定旗（canon §9）至少有一部分真实出现
    for (const f of ['well_night', 'well_strict', 'covenant_tiered', 'debt_small_first', 'north_firm', 'north_shared', 'ledger_open', 'ledger_people', 'ledger_sealed', 'grain_pledge', 'border_market']) {
      assert.ok(counts[f] >= 1, `缺少约定旗 ${f}`);
    }
  });

  it('六个行动：id 与 ACTION_IDS 对齐、字段齐备、receipts 与 {name} 规则正确', () => {
    assert.equal(ACTIONS.length, 6);
    assert.deepEqual(ACTIONS.map((a) => a.id), [...ACTION_IDS]);
    assert.equal(new Set(ACTION_IDS).size, 6);
    const clueIds = new Set();
    for (const a of ACTIONS) {
      assert.equal(typeof a.name, 'string');
      assert.equal(typeof a.location, 'string');
      assert.equal(typeof a.glyph, 'string');
      assert.equal(typeof a.verb, 'string');
      assert.equal(typeof a.summary, 'string');
      assert.ok(Array.isArray(a.receipts) && a.receipts.length === 4, `${a.id} 应有 4 段 receipts`);
      assert.ok(a.receipts.every((r) => typeof r === 'string' && r.length > 0));
      assert.equal(a.targeted, a.id === 'home', `${a.id} targeted 仅 home 为 true`);
      if (a.id === 'home') {
        assert.ok(a.receipts.every((r) => r.includes('{name}')), 'home 每段 receipt 都应含 {name}');
      } else {
        assert.ok(a.receipts.every((r) => !r.includes('{name}')), `${a.id} 不应含 {name}`);
      }
      for (const [field, allowed] of [
        ['effects', STAT_KEYS], ['macro', MACRO_KEYS], ['factions', FACTION_KEYS], ['bonds', NPC_KEYS],
      ]) {
        assert.ok(a[field] && typeof a[field] === 'object', `${a.id}.${field}`);
        for (const [k, v] of Object.entries(a[field])) {
          assert.ok(allowed.includes(k), `${a.id}.${field} 未知键 ${k}`);
          assert.ok(Number.isFinite(v));
        }
      }
      assert.ok(Array.isArray(a.flags), `${a.id}.flags`);
      if (a.id === 'home') {
        assert.equal(a.clue, null, 'home 不应有 clue');
      } else {
        assert.ok(a.clue && typeof a.clue.id === 'string' && typeof a.clue.text === 'string', `${a.id}.clue`);
        assert.ok(!clueIds.has(a.clue.id), `clue id 重复：${a.clue.id}`);
        clueIds.add(a.clue.id);
      }
      assert.ok(Array.isArray(a.lean));
    }
  });

  it('结局 id 与 story 的 endings.js 一致；buildEndingPage 对七条结局路径都给完整页面', () => {
    assert.deepEqual([...CONTENT_ENDING_IDS].sort(), [...ENDING_IDS].sort());
    assert.equal(ENDING_ORDER.length, 7);
    assert.deepEqual([...ENDING_ORDER].sort(), [...ENDING_IDS].sort());
    for (const def of ENDING_PATHS) {
      const state = playSequence(def);
      const page = buildEndingPage(state);
      assert.equal(page.id, def.ending, 'buildEndingPage 应尊重 state.endingId');
      assert.ok(Array.isArray(page.body) && page.body.length >= 2, `${def.ending}.body`);
      assert.ok(Array.isArray(page.verdicts) && page.verdicts.length === 3, `${def.ending}.verdicts`);
      assert.ok(Array.isArray(page.epilogues) && page.epilogues.length === 5, `${def.ending}.epilogues`);
      assert.equal(typeof page.name, 'string');
      assert.equal(typeof page.headline, 'string');
    }
  });
});

// ── 3. chooseEventOption ────────────────────────────────────────────────────

describe('3. chooseEventOption', () => {
  it('happy path：phase / actionsLeft / currentEventId / journal / flags / changes 全按契约', () => {
    const s = createRun();
    const before = clone(s);
    const res = chooseEventOption(s, 'listen');

    assert.deepEqual(s, before, '入参 state 不应被修改');
    assert.equal(res.event.id, 'e01');
    assert.equal(res.option.id, 'listen');
    assert.equal(res.outcome, res.option.outcome);

    const next = res.state;
    assert.equal(next.phase, 'action');
    assert.equal(next.actionsLeft, 2);
    assert.deepEqual(next.usedActions, []);
    assert.equal(next.currentEventId, null);
    assert.equal(next.turn, 1);
    assert.equal(next.flags.well_night, true);
    assert.deepEqual(next.clues, []);
    assert.deepEqual(next.stats, {
      water: 40, food: 55, livelihood: 47, trust: 66, burnout: 34, border: 43, standing: 51,
    });
    assert.deepEqual(next.factions, { council: 50, workers: 47, merchants: 40, wardens: 48, healers: 58 });
    assert.deepEqual(next.bonds, { cheng: 28, wenjin: 23, luolan: 18, qilan: 20, lingzhou: 26 });
    assert.deepEqual(next.macro, { prices: 124, jobs: 57, debt: 68 });

    // changes 是「实际生效的非零增量」
    assert.deepEqual(res.changes, {
      stats: { water: -1, trust: 5, burnout: -2, standing: 1 },
      macro: {},
      factions: { council: -2, workers: 2, healers: 2 },
      bonds: { cheng: 4, wenjin: 1 },
    });
    assert.deepEqual(res.changes.bonds, { cheng: 4, wenjin: 1 });
    assert.equal(res.changes.stats.trust, next.stats.trust - before.stats.trust);

    // journal
    assert.equal(next.journal.length, 1);
    const j = next.journal[0];
    assert.equal(j.id, 'evt-1-e01');
    assert.equal(j.turn, 1);
    assert.equal(j.kind, 'event');
    assert.equal(j.icon, 'well');
    assert.equal(j.title, '井绳短了一指');
    assert.equal(j.choice, res.option.label);
    assert.equal(j.text, res.outcome.text);
    assert.equal(j.outcomeTitle, res.outcome.title);
    assert.deepEqual(j.changes, res.changes);
    assert.deepEqual(j.flags, ['well_night']);
    assert.deepEqual(j.news, res.outcome.news);
    assert.equal(j.eventId, 'e01');
    assert.equal(j.optionId, 'listen');

    assert.equal(getCurrentEvent(next), null);
    assertStateInvariants(next, 'chooseEventOption');
  });

  it('深冻结入参也能跑（纯函数、不写回）；结果与未冻结一致', () => {
    const s = deepFreeze(createRun());
    const fresh = clone(s);
    const a = chooseEventOption(s, 'strict').state;
    const b = chooseEventOption(fresh, 'strict').state;
    assert.deepEqual(a, b);
    assert.equal(a.stats.water, 43);
    assert.equal(a.stats.trust, 58);
  });

  it('非法选项 / 重复回答 / phase 不对 → 清晰错误码', () => {
    const s = createRun();
    assertSimError(() => chooseEventOption(s, 'no-such-option'), 'INVALID_OPTION');
    assertSimError(() => chooseEventOption(s, undefined), 'INVALID_OPTION');

    const actionPhase = chooseEventOption(s, 'listen').state;
    assertSimError(() => chooseEventOption(actionPhase, 'strict'), 'INVALID_PHASE');

    const ended = playSequence(ENDING_PATHS[0]);
    assertSimError(() => chooseEventOption(ended, 'covenant'), 'INVALID_PHASE');

    // 非法调用后原 state 仍然可用
    assert.equal(chooseEventOption(s, 'listen').state.phase, 'action');
  });

  it('clamp：stats 夹在 0..100；macro.prices 夹在 40..200；触界增量按实际值记', () => {
    // trust 98 + 5 → 100，changes 只记 +2
    const s = clone(createRun());
    s.stats.trust = 98;
    const r = chooseEventOption(s, 'listen');
    assert.equal(r.state.stats.trust, 100);
    assert.equal(r.changes.stats.trust, 2);
    assert.equal(r.state.journal[0].changes.stats.trust, 2);

    // water 0 + (−1) → 仍为 0，changes 不含 water
    const s2 = clone(createRun());
    s2.stats.water = 0;
    const r2 = chooseEventOption(s2, 'listen');
    assert.equal(r2.state.stats.water, 0);
    assert.equal('water' in r2.changes.stats, false);

    // 下界：strict 的 water +2 不会从 100 溢出
    const s3 = clone(createRun());
    s3.stats.water = 100;
    s3.stats.standing = 99;
    s3.stats.trust = 0;
    const r3 = chooseEventOption(s3, 'strict');
    assert.equal(r3.state.stats.water, 100);
    assert.equal(r3.state.stats.standing, 100);
    assert.equal(r3.state.stats.trust, 0);
    assert.equal('water' in r3.changes.stats, false);

    // 宏观：第 2 旬 small_first 的 prices +2；prices 199 → 200（changes 只记 +1）
    let t2 = chooseEventOption(createRun(), 'listen').state;
    t2 = useAction(t2, 'well').state;
    t2 = useAction(t2, 'heart').state;
    t2 = settleTurn(t2).state;
    const c2 = clone(t2);
    c2.macro.prices = 199;
    const r4 = chooseEventOption(c2, 'small_first');
    assert.equal(r4.state.macro.prices, 200);
    assert.equal(r4.changes.macro.prices, 1);
    assert.equal(r4.state.macro.debt, 76);
    assert.equal(r4.changes.macro.debt, 8);

    // prices 40 下界：haircut 的 −3 不会低于 40
    const c3 = clone(t2);
    c3.macro.prices = 40;
    const r5 = chooseEventOption(c3, 'haircut');
    assert.equal(r5.state.macro.prices, 40);
    assert.equal('prices' in r5.changes.macro, false);
    assert.equal(r5.state.macro.debt, 56);
  });
});

// ── 4. useAction ────────────────────────────────────────────────────────────

describe('4. useAction', () => {
  const afterListen = () => chooseEventOption(createRun(), 'listen').state;

  it('行动按契约结算：心灯、usedActions、visits、journal、changes', () => {
    const s = afterListen();
    const res = useAction(s, 'well');
    const next = res.state;

    assert.equal(res.action.id, 'well');
    assert.equal(res.receipt.actionId, 'well');
    assert.equal(res.receipt.title, '坐井听泉');
    assert.equal(res.receipt.header, ACTIONS.find((a) => a.id === 'well').receiptHeader);
    assert.equal(res.receipt.firstVisit, true);
    assert.equal(res.receipt.text, ACTIONS.find((a) => a.id === 'well').receipts[0]);
    assert.equal(res.receipt.clue.id, 'clue-well');
    assert.deepEqual(res.receipt.changes, res.changes);

    assert.equal(next.actionsLeft, 1);
    assert.deepEqual(next.usedActions, ['well']);
    assert.equal(next.visits.well, 1);
    assert.equal(next.phase, 'action');
    assert.equal(next.flags.heardWell, true);
    assert.equal(next.clues.length, 1);
    assert.deepEqual(next.clues[0], {
      id: 'clue-well',
      text: ACTIONS.find((a) => a.id === 'well').clue.text,
      turn: 1,
      source: 'well',
    });

    assert.deepEqual(next.stats, {
      water: 42, food: 55, livelihood: 47, trust: 70, burnout: 32, border: 43, standing: 52,
    });
    assert.deepEqual(next.factions, { council: 52, workers: 47, merchants: 40, wardens: 48, healers: 61 });
    assert.deepEqual(next.bonds, { cheng: 36, wenjin: 23, luolan: 18, qilan: 20, lingzhou: 26 });
    assert.deepEqual(res.changes, {
      stats: { water: 2, trust: 4, burnout: -2, standing: 1 },
      macro: {},
      factions: { council: 2, healers: 3 },
      bonds: { cheng: 8 },
    });

    assert.equal(next.journal.length, 2);
    const j = next.journal[1];
    assert.equal(j.id, 'act-1-well');
    assert.equal(j.turn, 1);
    assert.equal(j.kind, 'action');
    assert.equal(j.icon, 'well');
    assert.equal(j.title, '坐井听泉');
    assert.equal(j.choice, '去井边坐一会儿');
    assert.equal(j.text, res.receipt.text);
    assert.deepEqual(j.changes, res.changes);
    assert.ok(j.flags.includes('heardWell'));
    assert.deepEqual(j.clue, { id: 'clue-well', text: ACTIONS.find((a) => a.id === 'well').clue.text });
    assertStateInvariants(next, 'useAction well');
  });

  it('同一动作一旬只能一次；两盏心灯用尽后不能再行动', () => {
    let s = afterListen();
    const r1 = useAction(s, 'well');
    s = r1.state;
    assertSimError(() => useAction(s, 'well'), 'ACTION_ALREADY_USED');

    const r2 = useAction(s, 'heart');
    s = r2.state;
    assert.equal(s.actionsLeft, 0);
    assert.deepEqual(s.usedActions, ['well', 'heart']);
    assert.equal(s.journal.length, 3);

    assertSimError(() => useAction(s, 'well'), 'NO_ACTIONS_LEFT');
    assertSimError(() => useAction(s, 'market'), 'NO_ACTIONS_LEFT');
    assert.equal(s.journal.length, 3, '失败调用不应写 journal');

    // 入夜后下一旬，usedActions 清空、同一动作可再做
    const next = settleTurn(s).state;
    assert.deepEqual(next.usedActions, []);
    assert.equal(next.actionsLeft, 2);
    const ev = getCurrentEvent(next);
    const afterE02 = chooseEventOption(next, ev.options[0].id).state;
    assert.equal(useAction(afterE02, 'well').state.visits.well, 2);
  });

  it('phase 不对 / 未知动作 → INVALID_PHASE / INVALID_ACTION', () => {
    assertSimError(() => useAction(createRun(), 'well'), 'INVALID_PHASE');
    const s = afterListen();
    assertSimError(() => useAction(s, 'teleport'), 'INVALID_ACTION');
    assertSimError(() => useAction(s, ''), 'INVALID_ACTION');
    const ended = playSequence(ENDING_PATHS[0]);
    assertSimError(() => useAction(ended, 'well'), 'INVALID_PHASE');
  });

  it('home 必须给合法 target：+12 羁绊、wroteLetter 旗、{name} 被替换成该 NPC 姓名', () => {
    const s = afterListen();
    assertSimError(() => useAction(s, 'home'), 'MISSING_TARGET');
    assertSimError(() => useAction(s, 'home', {}), 'MISSING_TARGET');
    assertSimError(() => useAction(s, 'home', { target: null }), 'MISSING_TARGET');
    assertSimError(() => useAction(s, 'home', { target: 'nobody' }), 'INVALID_TARGET');
    assertSimError(() => useAction(s, 'home', { target: 'cheng ' }), 'INVALID_TARGET');
    assert.equal(s.actionsLeft, 2, '失败调用不应扣心灯');

    const res = useAction(s, 'home', { target: 'cheng' });
    const next = res.state;
    assert.equal(next.bonds.cheng, 28 + 12);
    assert.equal(next.flags.wroteLetter_cheng, true);
    assert.equal('wroteLetter_wenjin' in next.flags, false);
    assert.equal(res.changes.bonds.cheng, 12);
    assert.equal(res.receipt.target, 'cheng');
    assert.equal(res.receipt.targetName, '阿澄');
    assert.ok(!res.receipt.text.includes('{name}'));
    assert.ok(res.receipt.text.includes('阿澄'));
    assert.equal(next.journal[1].target, 'cheng');
    assert.ok(next.journal[1].flags.includes('wroteLetter_cheng'));
    assert.equal(next.actionsLeft, 1);

    // effects：burnout −5, trust +2, standing +1
    assert.equal(next.stats.burnout, 34 - 5);
    assert.equal(next.stats.trust, 66 + 2);
    assert.equal(next.stats.standing, 51 + 1);
    assert.equal(next.phase, 'action');
    assertStateInvariants(next, 'useAction home');
  });

  it('home 的目标决定羁绊/旗标，可分别写给不同的人；非 home 不受 options.target 影响', () => {
    const s = afterListen();
    const r = useAction(s, 'home', { target: 'qilan' });
    assert.equal(r.state.bonds.qilan, 20 + 12);
    assert.equal(r.state.flags.wroteLetter_qilan, true);
    assert.ok(r.receipt.text.includes('祁岚'));
    assert.equal('wroteLetter_cheng' in r.state.flags, false);

    const r2 = useAction(s, 'well', { target: 'cheng' });
    assert.equal('wroteLetter_cheng' in r2.state.flags, false);
    assert.equal(r2.state.bonds.cheng, 28 + 8);
    assert.equal(r2.receipt.target, undefined);
    assert.equal(r2.state.journal[1].target, undefined);
  });

  it('receipts 按 visits 轮换：第 1/2/3/4 次依次取，之后停在最后一段', () => {
    const well = ACTIONS.find((a) => a.id === 'well');
    let s = createRun();
    const seen = [];
    for (let turn = 1; turn <= 6; turn += 1) {
      const ev = getCurrentEvent(s);
      s = chooseEventOption(s, ev.options[0].id).state;
      const r = useAction(s, 'well');
      s = r.state;
      seen.push({
        text: r.receipt.text,
        firstVisit: r.receipt.firstVisit,
        clue: r.receipt.clue?.id ?? null,
      });
      const second = useAction(s, turn % 2 ? 'market' : 'heart');
      s = second.state;
      s = settleTurn(s).state;
    }
    assert.deepEqual(seen.map((x) => x.text), [
      well.receipts[0], well.receipts[1], well.receipts[2], well.receipts[3], well.receipts[3], well.receipts[3],
    ]);
    assert.deepEqual(seen.map((x) => x.firstVisit), [true, false, false, false, false, false]);
    assert.deepEqual(seen.map((x) => x.clue), ['clue-well', null, null, null, null, null]);
    assert.equal(s.visits.well, 6);
    assert.equal(s.clues.filter((c) => c.id === 'clue-well').length, 1);
    assert.equal(s.flags.heardWell, true);
  });

  it('clue 只加一次：已经拥有的线索不重复 push；journal 的 clue 仅第一次有', () => {
    let s = afterListen();
    const r1 = useAction(s, 'well');
    s = r1.state;
    assert.equal(s.clues.length, 1);
    assert.ok(r1.receipt.clue);

    s = useAction(s, 'heart').state;
    assert.equal(s.clues.length, 2);
    assert.ok(s.clues.some((c) => c.id === 'clue-heart'));

    s = settleTurn(s).state;
    s = chooseEventOption(s, getCurrentEvent(s).options[0].id).state;
    const r2 = useAction(s, 'well');
    assert.equal(r2.state.clues.filter((c) => c.id === 'clue-well').length, 1);
    assert.equal(r2.receipt.clue, undefined);
    assert.equal(r2.receipt.firstVisit, false);
    assert.equal(r2.state.journal.at(-1).clue, undefined);
    assert.equal(r2.state.clues.length, 2);
  });
});

// ── 5. settleTurn / report / journal ────────────────────────────────────────

describe('5. settleTurn 与 report', () => {
  /** listen + well + heart 后的「两盏心灯用尽」状态。 */
  function readyTurn1() {
    let s = chooseEventOption(createRun(), 'listen').state;
    s = useAction(s, 'well').state;
    s = useAction(s, 'heart').state;
    return s;
  }

  it('未用尽心灯 / phase 不对 → ACTIONS_REMAIN / INVALID_PHASE', () => {
    assertSimError(() => settleTurn(createRun()), 'INVALID_PHASE');
    const afterChoose = chooseEventOption(createRun(), 'listen').state;
    assertSimError(() => settleTurn(afterChoose), 'ACTIONS_REMAIN');
    const afterOne = useAction(afterChoose, 'well').state;
    assertSimError(() => settleTurn(afterOne), 'ACTIONS_REMAIN');
    assertSimError(() => settleTurn(playSequence(ENDING_PATHS[0])), 'INVALID_PHASE');

    // 失败调用不改 state
    assert.equal(afterOne.actionsLeft, 1);
  });

  it('report 结构：entries 5–10 条（中文 label + delta + detail）、news 1–3 条、before/after 快照', () => {
    const ready = readyTurn1();
    const before = clone(ready);
    const { state, report } = settleTurn(ready);

    assert.deepEqual(ready, before, 'settleTurn 不应修改入参');
    assert.equal(report.turn, 1);
    assert.ok(Array.isArray(report.entries));
    assert.ok(report.entries.length >= 5 && report.entries.length <= 10, `entries=${report.entries.length}`);
    for (const e of report.entries) {
      assert.equal(typeof e.key, 'string');
      assert.ok(['stat', 'macro', 'faction', 'bond'].includes(e.kind));
      assert.equal(typeof e.label, 'string');
      assert.ok(/[\u4e00-\u9fff]/.test(e.label), `label 应为中文：${e.label}`);
      assert.ok(Number.isFinite(e.delta));
      assert.equal(typeof e.detail, 'string');
      assert.ok(e.detail.length > 0);
    }
    assert.ok(report.entries.some((e) => e.delta !== 0), '至少有一条非零变化');
    assert.ok(Array.isArray(report.news));
    assert.ok(report.news.length >= 1 && report.news.length <= 3, `news=${report.news.length}`);
    assert.ok(report.news.every((n) => typeof n === 'string' && n.length > 0));
    assert.ok(report.news[0].includes('第 1 旬'), '首条短讯含旬序');
    assert.equal(report.before.turn, 1);
    assert.equal(report.after.turn, 1);
    assert.deepEqual(report.before, snapshotOf(ready));
    assert.deepEqual(report.after, { ...snapshotOf(state), turn: report.turn });

    // 与真实增量核对：对每个 key，before + changes = after
    for (const key of STAT_KEYS) {
      const c = state.journal.at(-1).changes.stats[key] ?? 0;
      assert.equal(report.before.stats[key] + c, report.after.stats[key], `stat ${key}`);
      assert.ok(report.after.stats[key] >= 0 && report.after.stats[key] <= 100);
    }
    for (const key of MACRO_KEYS) {
      const c = state.journal.at(-1).changes.macro[key] ?? 0;
      assert.equal(report.before.macro[key] + c, report.after.macro[key], `macro ${key}`);
    }
    for (const key of FACTION_KEYS) {
      const c = state.journal.at(-1).changes.factions[key] ?? 0;
      assert.equal(report.before.factions[key] + c, report.after.factions[key], `faction ${key}`);
    }
    assert.equal(Object.values(state.journal.at(-1).changes.stats).every((v) => v !== 0), true);
  });

  it('第 1 旬 listen+well+heart 的自动结算精确结果（因果链可解释）', () => {
    const { state, report } = settleTurn(readyTurn1());
    assert.deepEqual(state.stats, {
      water: 41, food: 54, livelihood: 46, trust: 74, burnout: 29, border: 43, standing: 53,
    });
    assert.deepEqual(state.macro, { prices: 124, jobs: 57, debt: 68 });
    assert.deepEqual(state.factions, { council: 53, workers: 49, merchants: 40, wardens: 48, healers: 68 });
    assert.deepEqual(state.bonds, { cheng: 36, wenjin: 23, luolan: 18, qilan: 20, lingzhou: 34 });

    const byKey = Object.fromEntries(report.entries.map((e) => [e.key, e]));
    assert.equal(byKey.water.delta, -1);
    assert.ok(byKey.water.detail.includes('母井蒸发'));
    assert.equal(byKey.food.delta, -1);
    assert.ok(byKey.food.detail.includes('粮仓消耗'));
    assert.equal(byKey.livelihood.delta, -1);
    assert.ok(byKey.livelihood.detail.includes('日子消耗'));
    assert.equal(byKey.burnout.delta, 2);
    assert.ok(byKey.burnout.detail.includes('长季积疲'));
    assert.equal(byKey.trust.delta, -3);
    assert.ok(byKey.trust.detail.includes('枯橙季磨损'));
    assert.equal(byKey.council.delta, 1);
    assert.equal(byKey.merchants.delta, 1);
    assert.equal(byKey.healers.delta, 1);
    assert.equal(report.entries.length, 8);
  });

  it('lastNight / history / night journal 落盘，快照与 changes 一致', () => {
    const ready = readyTurn1();
    const { state, report } = settleTurn(ready);

    assert.deepEqual(state.lastNight, report, 'lastNight 应落盘为同一 report');
    assert.equal(state.history.length, 2);
    assert.equal(state.history[1].turn, 1);
    assert.deepEqual(state.history[1], report.after);
    assert.equal(state.lastNight.before.turn, 1);
    assert.equal(state.lastNight.after.turn, 1);

    const night = state.journal.at(-1);
    assert.equal(night.id, 'night-1');
    assert.equal(night.turn, 1);
    assert.equal(night.kind, 'night');
    assert.equal(night.icon, 'moon');
    assert.equal(night.title, '第 1 旬 · 入夜');
    assert.ok(night.text.includes('母井蒸发'));
    assert.deepEqual(night.entries, report.entries);
    assert.deepEqual(night.news, report.news);
    assert.deepEqual(night.changes, state.journal.at(-1).changes);
    assert.equal(state.journal.length, 4);

    // 夜账 changes == before→after 的实际差
    for (const key of STAT_KEYS) {
      assert.equal(report.after.stats[key] - report.before.stats[key], night.changes.stats[key] ?? 0);
    }
    for (const key of MACRO_KEYS) {
      assert.equal(report.after.macro[key] - report.before.macro[key], night.changes.macro[key] ?? 0);
    }
    for (const key of FACTION_KEYS) {
      assert.equal(report.after.factions[key] - report.before.factions[key], night.changes.factions[key] ?? 0);
    }
  });

  it('advance 到下一旬：turn+1、e02、actionsLeft=2、usedActions 清空；同 state 两次调用结果一致', () => {
    const ready = readyTurn1();
    const r1 = settleTurn(ready);
    const r2 = settleTurn(ready);
    assert.deepEqual(r1, r2, 'settleTurn 必须确定性');

    const next = r1.state;
    assert.equal(next.turn, 2);
    assert.equal(next.phase, 'event');
    assert.equal(next.currentEventId, 'e02');
    assert.equal(next.actionsLeft, 2);
    assert.deepEqual(next.usedActions, []);
    assert.equal(next.endingId, null);
    assert.equal(next.endingTurn, null);
    assert.equal(getCurrentEvent(next).id, 'e02');
    assert.equal(getCurrentEvent(next).turn, 2);
    assertStateInvariants(next, 'after settle turn 1');
  });

  it('第 12 旬入夜 → phase=ended、endingId/endingTurn 定稿、currentEventId=null', () => {
    // 走到 turn 12 event
    let s = createRun();
    for (let t = 0; t < 11; t += 1) {
      s = chooseEventOption(s, ENDING_PATHS[0].options[t]).state;
      for (const raw of ENDING_PATHS[0].actions[t]) {
        const spec = typeof raw === 'string' ? { id: raw } : raw;
        s = useAction(s, spec.id, spec.target ? { target: spec.target } : {}).state;
      }
      s = settleTurn(s).state;
    }
    assert.equal(s.turn, 12);
    assert.equal(s.phase, 'event');
    assert.equal(s.currentEventId, 'e12');
    s = chooseEventOption(s, 'covenant').state;
    s = useAction(s, 'market').state;
    s = useAction(s, 'well').state;
    const { state, report } = settleTurn(s);
    assert.equal(report.turn, 12);
    assert.equal(state.turn, 12);
    assert.equal(state.phase, 'ended');
    assert.equal(state.currentEventId, null);
    assert.equal(state.endingTurn, 12);
    assert.ok(ENDING_IDS.includes(state.endingId));
    assert.equal(state.endingId, resolveEnding(state));
    assert.equal(state.actionsLeft, 0);
    assert.equal(state.history.length, 13);
    assert.equal(state.history[12].turn, 12);
    assert.equal(state.lastNight.turn, 12);
    assert.equal(state.journal.at(-1).id, 'night-12');
    assert.equal(state.journal.at(-1).kind, 'night');
    assertStateInvariants(state, 'ended');
  });
});

// ── 6. 完整 12 旬 ───────────────────────────────────────────────────────────

describe('6. 完整 12 旬与不变量', () => {
  it('完整 12 旬：每步不变量、journal 48 条、history 13 条、visits 合计 24', () => {
    const seq = ENDING_PATHS[0]; // common-tide 路径
    let s = createRun();
    assertStateInvariants(s, 'before turn 1');
    let actionsTaken = 0;
    let totalEntries = 0;

    for (let t = 0; t < MAX_TURNS; t += 1) {
      const ev = getCurrentEvent(s);
      assert.equal(ev.turn, t + 1);
      s = chooseEventOption(s, seq.options[t]).state;
      assertStateInvariants(s, `t${t + 1} after event`);

      for (const raw of seq.actions[t]) {
        const spec = typeof raw === 'string' ? { id: raw } : raw;
        s = useAction(s, spec.id, spec.target ? { target: spec.target } : {}).state;
        actionsTaken += 1;
        assertStateInvariants(s, `t${t + 1} after action ${actionsTaken}`);
      }
      assert.equal(s.actionsLeft, 0);

      const beforeSettle = clone(s);
      const { state: after, report } = settleTurn(s);
      assert.ok(report.entries.length >= 5 && report.entries.length <= 10, `t${t + 1} entries=${report.entries.length}`);
      assert.ok(report.news.length >= 1 && report.news.length <= 3, `t${t + 1} news=${report.news.length}`);
      assert.equal(report.turn, t + 1);
      totalEntries += report.entries.length;
      assert.deepEqual(beforeSettle, s, 'settleTurn 不应改写入参');
      s = after;
      assertStateInvariants(s, `t${t + 1} after night`);
    }

    assert.equal(actionsTaken, 24);
    assert.equal(s.phase, 'ended');
    assert.equal(s.turn, 12);
    assert.equal(s.endingId, 'common-tide');
    assert.equal(s.endingTurn, 12);
    assert.equal(s.journal.length, 48);
    assert.equal(s.history.length, 13);
    assert.equal(s.lastNight.turn, 12);
    assert.equal(s.visits.market, 12);
    assert.equal(s.visits.well, 12);
    assert.equal(Object.values(s.visits).reduce((a, b) => a + b, 0), 24);
    assert.ok(totalEntries >= 60);

    // journal 完整性：每旬 event → 2 action → night，顺序与 turn 正确
    const byKind = { event: 0, action: 0, night: 0 };
    for (const j of s.journal) byKind[j.kind] += 1;
    assert.deepEqual(byKind, { event: 12, action: 24, night: 12 });
    assert.equal(new Set(s.journal.map((j) => j.id)).size, 48);
    for (let t = 1; t <= 12; t += 1) {
      const js = s.journal.filter((j) => j.turn === t);
      assert.equal(js.length, 4, `第 ${t} 旬应有 4 条 journal`);
      assert.equal(js[0].kind, 'event');
      assert.equal(js[1].kind, 'action');
      assert.equal(js[2].kind, 'action');
      assert.equal(js[3].kind, 'night');
      assert.equal(js[3].id, `night-${t}`);
    }

    // history 逐旬快照：第 1 旬入夜后的快照 == state.history[1]
    assert.equal(s.history[1].turn, 1);
    assert.equal(s.history[12].turn, 12);
    assert.deepEqual(s.history[12], snapshotOf(s));
    assert.equal(s.lastNight.entries.length <= 10, true);
  });

  it('12 旬结束后拒绝任何操作', () => {
    const ended = playSequence(ENDING_PATHS[0]);
    assert.equal(ended.phase, 'ended');
    assertSimError(() => chooseEventOption(ended, 'covenant'), 'INVALID_PHASE');
    assertSimError(() => useAction(ended, 'well'), 'INVALID_PHASE');
    assertSimError(() => settleTurn(ended), 'INVALID_PHASE');
    assert.equal(getCurrentEvent(ended), null);
  });

  it('getDerived：10 个 status / canSettle 变化 / endingName', () => {
    const s = createRun();
    const d0 = getDerived(s);
    assert.deepEqual(Object.keys(d0.statuses).sort(), [...STAT_KEYS, ...MACRO_KEYS].sort());
    assert.equal(Object.keys(d0.statuses).length, 10);
    for (const key of STAT_KEYS) {
      const st = d0.statuses[key];
      assert.equal(st.label, STAT_META[key].label);
      assert.equal(st.value, s.stats[key]);
      assert.ok(['good', 'ok', 'warn', 'bad'].includes(st.tone));
      assert.equal(typeof st.text, 'string');
    }
    for (const key of MACRO_KEYS) {
      assert.equal(d0.statuses[key].value, s.macro[key]);
      assert.equal(typeof d0.statuses[key].text, 'string');
    }
    assert.equal(d0.canSettle, false);
    assert.equal(d0.currentEventId, 'e01');
    assert.equal(d0.endingId, null);
    assert.equal(typeof d0.description, 'string');
    assert.ok(d0.description.includes('第 1 旬'));
    assert.equal(d0.factions.council.label, '泉议');
    assert.equal(d0.bonds.cheng.label, '阿澄');
    assert.equal(d0.trials.length, 3);
    assert.ok(Array.isArray(d0.warnings));
    assert.equal(d0.phaseText, '旬事未答');

    const afterChoose = chooseEventOption(s, 'listen').state;
    assert.equal(getDerived(afterChoose).canSettle, false);
    const afterOne = useAction(afterChoose, 'well').state;
    assert.equal(getDerived(afterOne).canSettle, false);
    const afterTwo = useAction(afterOne, 'heart').state;
    const d2 = getDerived(afterTwo);
    assert.equal(d2.canSettle, true);
    assert.equal(d2.actionsLeft, 0);
    assert.deepEqual(d2.usedActions, ['well', 'heart']);
    assert.ok(d2.phaseText.includes('心灯已尽'));

    const ended = playSequence(ENDING_PATHS[0]);
    const de = getDerived(ended);
    assert.equal(de.canSettle, false);
    assert.equal(de.endingId, 'common-tide');
    assert.equal(de.endingName, '共潮');
    assert.ok(de.description.includes('季末'));
  });

  it('getDerived 是纯读：深冻结 state 可用，且调用前后 state 不变', () => {
    const s = chooseEventOption(createRun(), 'listen').state;
    const snap = clone(s);
    deepFreeze(s);
    const d1 = getDerived(s);
    const d2 = getDerived(s);
    assert.deepEqual(d1, d2);
    assert.deepEqual(s, snap);
  });
});

// ── 7. 确定性、纯函数、JSON / hydrate ───────────────────────────────────────

describe('7. 纯函数、确定性与 JSON 存取', () => {
  it('同一序列跑两次 → 终态 deepEqual；structuredClone / JSON roundtrip 保真', () => {
    const a = playSequence(ENDING_PATHS[0]);
    const b = playSequence(ENDING_PATHS[0]);
    assert.deepEqual(a, b);
    assert.equal(a.endingId, b.endingId);

    const json = JSON.parse(JSON.stringify(a));
    assert.deepEqual(json, a);
    const sc = structuredClone(a);
    assert.deepEqual(sc, a);

    // 同一中间状态出发，确定性
    const x = chooseEventOption(createRun(), 'listen').state;
    assert.deepEqual(useAction(x, 'well').state, useAction(x, 'well').state);
  });

  it('深冻结 state 全程可跑（引擎不写回入参）', () => {
    let s = deepFreeze(createRun());
    const seq = ENDING_PATHS[0];
    for (let t = 0; t < MAX_TURNS; t += 1) {
      const chosen = chooseEventOption(s, seq.options[t]);
      s = deepFreeze(chosen.state);
      for (const raw of seq.actions[t]) {
        const spec = typeof raw === 'string' ? { id: raw } : raw;
        const res = useAction(s, spec.id, spec.target ? { target: spec.target } : {});
        s = deepFreeze(res.state);
      }
      const { state: after } = settleTurn(s);
      s = deepFreeze(after);
      getDerived(s);
    }
    assert.equal(s.endingId, 'common-tide');
    assert.equal(s.phase, 'ended');
  });

  it('JSON.parse(JSON.stringify(state)) → hydrateRun → 可继续，结果与不中断一致', () => {
    const seq = ENDING_PATHS[0];
    // 走到第 6 旬入夜之后（turn 7 事件阶段）
    let state = createRun();
    for (let t = 0; t < 6; t += 1) {
      state = chooseEventOption(state, seq.options[t]).state;
      for (const raw of seq.actions[t]) {
        const spec = typeof raw === 'string' ? { id: raw } : raw;
        state = useAction(state, spec.id, spec.target ? { target: spec.target } : {}).state;
      }
      state = settleTurn(state).state;
    }
    assert.equal(state.turn, 7);
    assert.equal(state.phase, 'event');

    // 保存 → 读档
    const saved = JSON.stringify(state);
    const hydrated = hydrateRun(saved);
    assert.ok(hydrated, '合法存档 hydrateRun 不应为 null');
    assert.deepEqual(hydrated, state);

    // 从 hydrate 后继续，和不中断的对照
    const cont = continueSequence(seq, hydrated, 6);
    const uninterrupted = continueSequence(seq, state, 6);
    assert.deepEqual(cont, uninterrupted);
    assert.equal(cont.endingId, 'common-tide');
    assert.equal(cont.turn, 12);
    assert.equal(cont.phase, 'ended');
    assertStateInvariants(cont, 'hydrated→continued');
  });

  it('每个阶段 hydrateRun 都还原为等价 state（create / event / action / 已入夜 / ended）', () => {
    const seq = ENDING_PATHS[2]; // hard-shore：含 home 行动
    let s = createRun();
    const check = (label) => {
      const raw = JSON.parse(JSON.stringify(s));
      const h = hydrateRun(raw);
      assert.ok(h, `${label} hydrateRun 返回 null`);
      assert.deepEqual(h, s, `${label} hydrate 结果应与原 state 一致`);
    };
    check('create');
    for (let t = 0; t < MAX_TURNS; t += 1) {
      s = chooseEventOption(s, seq.options[t]).state;
      check(`t${t + 1}-after-event`);
      for (const raw of seq.actions[t]) {
        const spec = typeof raw === 'string' ? { id: raw } : raw;
        s = useAction(s, spec.id, spec.target ? { target: spec.target } : {}).state;
        check(`t${t + 1}-after-action`);
      }
      s = settleTurn(s).state;
      check(`t${t + 1}-after-night`);
    }
    assert.equal(s.endingId, 'hard-shore');
  });

  it('hydrateRun 接受 JSON 字符串与对象，且不修改入参', () => {
    const ended = playSequence(ENDING_PATHS[0]);
    const obj = clone(ended);
    const before = JSON.stringify(obj);
    const h1 = hydrateRun(obj);
    assert.equal(JSON.stringify(obj), before, 'hydrateRun 不应修改入参');
    assert.deepEqual(h1, ended);
    const h2 = hydrateRun(JSON.stringify(ended));
    assert.deepEqual(h2, ended);
    assert.deepEqual(h1, h2);
  });
});

// ── 8. hydrateRun 损坏存档 ───────────────────────────────────────────────────

describe('8. hydrateRun 拒绝损坏存档', () => {
  // 第 2 旬 event 阶段（刚过完第 1 旬）
  const atTurn2 = () => playSequence({
    options: ENDING_PATHS[0].options,
    actions: ENDING_PATHS[0].actions,
  }, { stopAfterTurn: 1 });

  it('非对象 / 解析失败 / 版本不符 / 关键字段缺失 → null', () => {
    assert.equal(hydrateRun(null), null);
    assert.equal(hydrateRun(undefined), null);
    assert.equal(hydrateRun('{not json'), null);
    assert.equal(hydrateRun('[]'), null);
    assert.equal(hydrateRun([]), null);
    assert.equal(hydrateRun({}), null);
    assert.equal(hydrateRun(42), null);

    const base = atTurn2();
    const cases = [
      ['version 2', (s) => { s.version = 2; }],
      ['version 缺失', (s) => { delete s.version; }],
      ['stats 缺失', (s) => { delete s.stats; }],
      ['stats 缺键', (s) => { delete s.stats.food; }],
      ['macro 缺失', (s) => { delete s.macro; }],
      ['factions 缺失', (s) => { delete s.factions; }],
      ['bonds 缺失', (s) => { delete s.bonds; }],
      ['turn 13', (s) => { s.turn = 13; }],
      ['turn 0', (s) => { s.turn = 0; }],
      ['phase 非法', (s) => { s.phase = 'night'; }],
      ['history 缺失', (s) => { delete s.history; }],
      ['history 长度不对', (s) => { s.history.pop(); }],
      ['history[0] 被改（不是起始值）', (s) => { s.history[0].stats.water = 42; }],
      ['history[1] 的 turn 不对', (s) => { s.history[1].turn = 5; }],
    ];
    for (const [name, mut] of cases) {
      const c = clone(base);
      mut(c);
      assert.equal(hydrateRun(c), null, `${name} 应被拒绝`);
    }
  });

  it('数值越界 / 非整数 / 未知键 → null', () => {
    const base = atTurn2();
    const cases = [
      ['stats.water 101', (s) => { s.stats.water = 101; }],
      ['stats.trust −1', (s) => { s.stats.trust = -1; }],
      ['stats 非整数', (s) => { s.stats.food = 50.5; }],
      ['stats 字符串', (s) => { s.stats.food = '50'; }],
      ['factions 越界', (s) => { s.factions.council = 101; }],
      ['bonds 越界', (s) => { s.bonds.cheng = 101; }],
      ['prices 39', (s) => { s.macro.prices = 39; }],
      ['prices 201', (s) => { s.macro.prices = 201; }],
      ['jobs 101', (s) => { s.macro.jobs = 101; }],
      ['debt −1', (s) => { s.macro.debt = -1; }],
    ];
    for (const [name, mut] of cases) {
      const c = clone(base);
      mut(c);
      assert.equal(hydrateRun(c), null, `${name} 应被拒绝`);
    }
  });

  it('phase 不变量破坏（actionsLeft / usedActions / currentEventId）→ null', () => {
    const base = atTurn2(); // phase event, turn 2, e02
    const cases = [
      ['event: actionsLeft 1', (s) => { s.actionsLeft = 1; }],
      ['event: usedActions 非空', (s) => { s.usedActions = ['well']; s.actionsLeft = 1; }],
      ['event: currentEventId=e03', (s) => { s.currentEventId = 'e03'; }],
      ['event: currentEventId=null', (s) => { s.currentEventId = null; }],
      ['event: usedActions 未知行动', (s) => { s.usedActions = ['fly']; }],
      ['event: usedActions 重复', (s) => { s.usedActions = ['well', 'well']; s.actionsLeft = 0; }],
    ];
    for (const [name, mut] of cases) {
      const c = clone(base);
      mut(c);
      assert.equal(hydrateRun(c), null, `${name} 应被拒绝`);
    }

    // action 阶段：合法与非法
    const chosen = chooseEventOption(base, 'haircut').state;
    assert.ok(hydrateRun(clone(chosen)), 'action 阶段（2 心灯全在）应可用');
    const afterOne = useAction(chosen, 'well').state;
    assert.ok(hydrateRun(clone(afterOne)), 'action 阶段（usedActions=[well], actionsLeft=1）应可用');
    for (const [name, mut] of [
      ['action: actionsLeft 与 usedActions 不符', (s) => { s.actionsLeft = 1; }],
      ['action: actionsLeft 0 但只用了 1 个行动', (s) => { s.actionsLeft = 0; }],
      ['action: currentEventId 非空', (s) => { s.currentEventId = 'e02'; }],
      ['action: 用了不存在的行动', (s) => { s.usedActions = ['nope']; s.actionsLeft = 1; }],
      ['action: usedActions 重复', (s) => { s.usedActions = ['well', 'well']; s.actionsLeft = 0; }],
    ]) {
      const c = clone(chosen);
      mut(c);
      assert.equal(hydrateRun(c), null, `${name} 应被拒绝`);
    }
  });

  it('lastNight / report 被篡改 → null', () => {
    const ended = playSequence(ENDING_PATHS[0]);
    const cases = [
      ['report.turn 错', (s) => { s.lastNight.turn = 11; }],
      ['entries 只剩 4 条', (s) => { s.lastNight.entries = s.lastNight.entries.slice(0, 4); }],
      ['entries 超过 10 条', (s) => { s.lastNight.entries = [...s.lastNight.entries, ...s.lastNight.entries].slice(0, 11); }],
      ['news 为空', (s) => { s.lastNight.news = []; }],
      ['news 4 条', (s) => { s.lastNight.news = ['1', '2', '3', '4']; }],
      ['news 含非字符串', (s) => { s.lastNight.news = [42]; }],
      ['before 被改', (s) => { s.lastNight.before.stats.water += 1; }],
      ['after 与 history 不一致', (s) => { s.lastNight.after.stats.water += 1; }],
      ['lastNight 缺失（turn 12）', (s) => { s.lastNight = null; }],
    ];
    for (const [name, mut] of cases) {
      const c = clone(ended);
      mut(c);
      assert.equal(hydrateRun(c), null, `${name} 应被拒绝`);
    }

    // turn 2+ 但 lastNight 为 null
    const base = atTurn2();
    const c = clone(base);
    c.lastNight = null;
    assert.equal(hydrateRun(c), null);
  });

  it('ended 的 endingId / endingTurn 与重算不符 → null；history 末条与当前值不一致 → null', () => {
    const ended = playSequence(ENDING_PATHS[0]);
    assert.equal(ended.endingId, 'common-tide');

    const cases = [
      ['endingId 改成别的结局', (s) => { s.endingId = 'warm-afterglow'; }],
      ['endingId 缺失', (s) => { s.endingId = null; }],
      ['endingTurn 不对', (s) => { s.endingTurn = 11; }],
      ['ended 但 phase=event', (s) => { s.phase = 'event'; s.currentEventId = 'e12'; }],
      ['ended 但 actionsLeft 不是 0', (s) => { s.actionsLeft = 1; }],
      ['stats 与 history 末条不一致', (s) => { s.stats.water = 54; }],
      ['history 末条被改', (s) => { s.history[s.history.length - 1].stats.water = 54; }],
      ['flags 被改到重算不匹配', (s) => {
        s.flags = { ...s.flags };
        delete s.flags.ledger_open;
        delete s.flags.ledger_people;
        s.flags.ledger_sealed = true;
      }],
    ];
    for (const [name, mut] of cases) {
      const c = clone(ended);
      mut(c);
      assert.equal(hydrateRun(c), null, `${name} 应被拒绝`);
    }
  });

  it('可选字段缺失时补默认：flags/clues/journal/visits/playerName', () => {
    const raw = clone(createRun());
    delete raw.flags;
    delete raw.clues;
    delete raw.journal;
    delete raw.visits;
    delete raw.playerName;
    const h = hydrateRun(raw);
    assert.ok(h);
    assert.deepEqual(h.flags, {});
    assert.deepEqual(h.clues, []);
    assert.deepEqual(h.journal, []);
    assert.deepEqual(h.visits, { well: 0, sunyard: 0, market: 0, north: 0, heart: 0, home: 0 });
    assert.equal(h.playerName, '听汐使');
    assert.deepEqual(h.stats, INITIAL_STATS);

    // 空字符串 playerName 应被拒绝（不是可缺省，而是非法）
    const bad = clone(createRun());
    bad.playerName = '   ';
    assert.equal(hydrateRun(bad), null);
  });
});

// ── 9. 结局判定与阈值边界 ───────────────────────────────────────────────────

describe('9. 结局判定与阈值边界', () => {
  /** 合成一个「除指定字段外都健康」的判定输入（resolveEnding 只读 stats/macro/flags）。 */
  function synth({ stats = {}, macro = {}, flags = [] } = {}) {
    return {
      stats: { water: 50, food: 60, livelihood: 60, trust: 70, burnout: 30, border: 40, standing: 60, ...stats },
      macro: { prices: 110, jobs: 60, debt: 50, ...macro },
      flags: Object.fromEntries(flags.map((f) => [f, true])),
    };
  }

  it('ENDING_ORDER：7 个唯一 id，顺序为先灾难 → 希望 → 中间态 → 默认', () => {
    assert.deepEqual([...ENDING_ORDER], [
      'salt-war', 'ochre-crash', 'silent-well', 'common-tide',
      'together-winter', 'hard-shore', 'warm-afterglow',
    ]);
    assert.equal(new Set(ENDING_ORDER).size, 7);
    assert.deepEqual([...ENDING_ORDER].sort(), [...ENDING_IDS].sort());
    assert.equal(ENDING_THRESHOLDS.saltWar.border, 62);
    assert.equal(ENDING_THRESHOLDS.ochreCrash.prices, 154);
    assert.equal(ENDING_THRESHOLDS.silentWell.burnout, 66);
    assert.equal(ENDING_THRESHOLDS.hardShore.trustBelow, 56);
  });

  it('默认基线 → warm-afterglow；evaluateEndings 结构完整', () => {
    const s = synth();
    assert.equal(resolveEnding(s), 'warm-afterglow');
    const ev = evaluateEndings(s);
    assert.equal(ev.length, 7);
    assert.deepEqual(ev.map((e) => e.id), [...ENDING_ORDER]);
    for (const e of ev) {
      assert.ok(Array.isArray(e.checks) && e.checks.length >= 1);
      assert.equal(typeof e.hit, 'boolean');
      for (const c of e.checks) {
        assert.equal(typeof c.name, 'string');
        assert.equal(typeof c.ok, 'boolean');
        assert.equal(typeof c.detail, 'string');
      }
    }
    assert.equal(ev.find((e) => e.id === 'warm-afterglow').hit, true);
    assert.equal(ev.find((e) => e.id === 'common-tide').hit, false);

    const detailed = resolveEndingDetailed(s);
    assert.equal(detailed.id, 'warm-afterglow');
    assert.equal(detailed.rule, 'warm-afterglow');
    assert.ok(Array.isArray(detailed.reasons));
    assert.ok(Array.isArray(detailed.evaluations));

    const near = endingNearMisses(s);
    assert.ok(Array.isArray(near));
    assert.ok(near.every((x) => Array.isArray(x.missing) && x.missing.length > 0));

    assert.throws(() => resolveEnding(null));
    assert.throws(() => resolveEnding({}));
  });

  it('salt-war 三条触发线（border≥62 / hold_home+border≥53 / north_firm+border≥56）的边界', () => {
    assert.equal(resolveEnding(synth({ stats: { border: 62 } })), 'salt-war');
    assert.equal(resolveEnding(synth({ stats: { border: 61 } })), 'warm-afterglow');
    assert.equal(resolveEnding(synth({ stats: { border: 53 }, flags: ['hold_home'] })), 'salt-war');
    assert.equal(resolveEnding(synth({ stats: { border: 52 }, flags: ['hold_home'] })), 'warm-afterglow');
    assert.equal(resolveEnding(synth({ stats: { border: 56 }, flags: ['north_firm'] })), 'salt-war');
    assert.equal(resolveEnding(synth({ stats: { border: 55 }, flags: ['north_firm'] })), 'warm-afterglow');
  });

  it('ochre-crash 三条触发线（prices≥154 / livelihood≤30 / debt≥86）的边界', () => {
    assert.equal(resolveEnding(synth({ macro: { prices: 154 } })), 'ochre-crash');
    assert.equal(resolveEnding(synth({ macro: { prices: 153 } })), 'together-winter');
    assert.equal(resolveEnding(synth({ stats: { livelihood: 30 } })), 'ochre-crash');
    assert.equal(resolveEnding(synth({ stats: { livelihood: 31 } })), 'together-winter');
    assert.equal(resolveEnding(synth({ macro: { debt: 86 } })), 'ochre-crash');
    assert.equal(resolveEnding(synth({ macro: { debt: 85 } })), 'together-winter');
  });

  it('silent-well：burnout≥66 且 trust<60 的边界', () => {
    assert.equal(resolveEnding(synth({ stats: { burnout: 66, trust: 59 } })), 'silent-well');
    assert.equal(resolveEnding(synth({ stats: { burnout: 65, trust: 59 } })), 'warm-afterglow');
    assert.equal(resolveEnding(synth({ stats: { burnout: 66, trust: 60 } })), 'warm-afterglow');
    assert.equal(resolveEnding(synth({ stats: { burnout: 66, trust: 70 } })), 'warm-afterglow');
  });

  it('hard-shore 边界；签了共潮约不再落「硬岸」', () => {
    const hs = synth({ stats: { trust: 40, border: 40, livelihood: 60, standing: 60 } });
    assert.equal(resolveEnding(hs), 'hard-shore');

    assert.equal(resolveEnding(synth({ stats: { trust: 56, border: 40, livelihood: 60, standing: 60 } })), 'warm-afterglow');
    assert.equal(resolveEnding(synth({ stats: { trust: 40, border: 55, livelihood: 60, standing: 60 } })), 'warm-afterglow');
    assert.equal(resolveEnding(synth({ stats: { trust: 40, border: 40, livelihood: 45, standing: 60 } })), 'warm-afterglow');
    assert.equal(resolveEnding(synth({ stats: { trust: 40, border: 40, livelihood: 60, standing: 51 } })), 'warm-afterglow');

    // 签了 tide_covenant（即使人心冷、其他 hard-shore 条件满足）→ 不落硬岸，落到余温
    assert.equal(resolveEnding(synth({
      stats: { trust: 40, border: 40, livelihood: 60, standing: 60 },
      flags: ['tide_covenant'],
    })), 'warm-afterglow');
    // tide_vote 不算「共潮约」，仍可落硬岸
    assert.equal(resolveEnding(synth({
      stats: { trust: 40, border: 40, livelihood: 60, standing: 60 },
      flags: ['tide_vote'],
    })), 'hard-shore');
  });

  it('common-tide：以真实 common-tide 终态为基底，逐项阈值（含等号）与越线边界', () => {
    const base = playSequence(ENDING_PATHS.find((p) => p.ending === 'common-tide'));
    assert.equal(resolveEnding(base), 'common-tide');
    const T = ENDING_THRESHOLDS.commonTide;

    const at = {
      border: T.border, water: T.water, livelihood: T.livelihood, trust: T.trust, burnout: T.burnout,
      food: T.food, jobs: T.jobs, debt: T.debt, prices: T.prices, standing: T.standing,
    };
    const worse = {
      border: T.border + 1, water: T.water - 1, livelihood: T.livelihood - 1, trust: T.trust - 1,
      burnout: T.burnout + 1, food: T.food - 1, jobs: T.jobs - 1, debt: T.debt + 1,
      prices: T.prices + 1, standing: T.standing - 1,
    };
    const setKey = (state, key, val) => {
      if (key in state.stats) state.stats[key] = val;
      else state.macro[key] = val;
    };

    for (const key of Object.keys(at)) {
      const meet = clone(base);
      setKey(meet, key, at[key]);
      assert.equal(resolveEnding(meet), 'common-tide', `等号边界 ${key}=${at[key]} 仍应 common-tide`);

      const miss = clone(base);
      setKey(miss, key, worse[key]);
      assert.notEqual(resolveEnding(miss), 'common-tide', `越过 ${key}=${worse[key]} 不应 common-tide`);
      assert.equal(resolveEnding(miss), 'warm-afterglow', `${key} 单项跌线后应落 warm-afterglow`);
    }
  });

  it('common-tide：需要账本见光；tide_vote + trust≥60 可替代 tide_covenant', () => {
    const base = playSequence(ENDING_PATHS.find((p) => p.ending === 'common-tide'));
    assert.equal(base.flags.ledger_open, true);
    assert.equal(base.flags.tide_covenant, true);

    for (const ledgerFlag of ['ledger_open', 'ledger_people']) {
      const s = clone(base);
      delete s.flags.ledger_open;
      delete s.flags.ledger_people;
      delete s.flags.ledger_sealed;
      s.flags[ledgerFlag] = true;
      assert.equal(resolveEnding(s), 'common-tide', `${ledgerFlag} 也能满足账本见光`);
    }

    const sealed = clone(base);
    delete sealed.flags.ledger_open;
    delete sealed.flags.ledger_people;
    sealed.flags.ledger_sealed = true;
    assert.notEqual(resolveEnding(sealed), 'common-tide');
    assert.equal(resolveEnding(sealed), 'warm-afterglow');

    // tide_vote 路线：trust 97 ≥ 60 → common-tide
    const vote = clone(base);
    delete vote.flags.tide_covenant;
    vote.flags.tide_vote = true;
    assert.equal(resolveEnding(vote), 'common-tide');
    // vote 但 trust 只有 59 → 不落共潮
    vote.stats.trust = 59;
    assert.notEqual(resolveEnding(vote), 'common-tide');
  });

  it('判定优先级：salt-war → ochre-crash → silent-well → common-tide → together-winter', () => {
    // salt-war 压过 ochre-crash
    const warCrash = synth({ stats: { border: 62, livelihood: 20 }, macro: { prices: 170, debt: 90 } });
    assert.equal(evaluateEndings(warCrash).find((e) => e.hit).id, 'salt-war');

    // ochre-crash 压过 silent-well
    const crashSilent = synth({ stats: { burnout: 80, trust: 30, livelihood: 20 } });
    assert.equal(evaluateEndings(crashSilent).find((e) => e.hit).id, 'ochre-crash');

    // silent-well 压过 common-tide：把 common 终态改成高心疲 + 低心汐
    const base = playSequence(ENDING_PATHS.find((p) => p.ending === 'common-tide'));
    const sw = clone(base);
    sw.stats.burnout = 70;
    sw.stats.trust = 59;
    assert.equal(evaluateEndings(sw).find((e) => e.hit).id, 'silent-well');

    // common-tide 压过 together-winter：把 water 降到 25（common 与 together 都「本该」成立）
    const cw = clone(base);
    cw.stats.water = 25;
    assert.equal(evaluateEndings(cw).find((e) => e.hit).id, 'together-winter');

    // together-winter 压过 hard-shore（构造 trust 60 的温暖物缺状态；hard 的 trust 条件本就不成立）
    const tw = synth({ stats: { trust: 60, water: 20 } });
    assert.equal(evaluateEndings(tw).find((e) => e.hit).id, 'together-winter');

    // 不短路：evaluateEndings 始终返回 7 条；且默认 warm 永远 hit
    const all = evaluateEndings(sw);
    assert.equal(all.length, 7);
    assert.equal(all.find((e) => e.id === 'warm-afterglow').hit, true);
  });
});

// ── 10. 七结局可达 ──────────────────────────────────────────────────────────

describe('10. 七结局可达（真实 12 旬序列）', () => {
  it('ENDING_PATHS 恰好覆盖 7 个结局（每个 1 条，无重复）', () => {
    assert.equal(ENDING_PATHS.length, 7);
    assert.deepEqual(ENDING_PATHS.map((p) => p.ending).sort(), [...ENDING_IDS].sort());
    for (const def of ENDING_PATHS) {
      assert.equal(def.options.length, MAX_TURNS, `${def.ending} options 应 12 条`);
      assert.equal(def.actions.length, MAX_TURNS, `${def.ending} actions 应 12 条`);
      for (let t = 0; t < MAX_TURNS; t += 1) {
        assert.equal(def.actions[t].length, 2, `${def.ending} t${t + 1} 应有 2 次行动`);
        const ids = def.actions[t].map((a) => (typeof a === 'string' ? a : a.id));
        assert.notEqual(ids[0], ids[1], `${def.ending} t${t + 1} 同一旬行动不应重复`);
        for (const id of ids) assert.ok(ACTION_IDS.includes(id), `${def.ending} t${t + 1} 未知行动 ${id}`);
      }
    }
  });

  for (const def of ENDING_PATHS) {
    it(`${def.ending}：真实 12 旬走通，落点 = ${def.ending}，resolveEnding 一致`, () => {
      const state = playSequence(def);
      assert.equal(state.phase, 'ended');
      assert.equal(state.turn, 12);
      assert.equal(state.endingTurn, 12);
      assert.equal(state.endingId, def.ending);
      assert.equal(resolveEnding(state), def.ending);
      assert.equal(evaluateEndings(state).find((e) => e.hit).id, def.ending);
      assertStateInvariants(state, `ending path ${def.ending}`);
      assert.equal(state.journal.length, 48);
      assert.equal(state.history.length, 13);
      assert.equal(state.lastNight.turn, 12);
      assert.ok(state.lastNight.entries.length >= 5 && state.lastNight.entries.length <= 10);
      assert.ok(state.lastNight.news.length >= 1 && state.lastNight.news.length <= 3);

      // 可达性不是靠「最后一步硬改状态」：全部 12 旬都走的是合法引擎调用
      assert.ok(def.options.every((o, i) => EVENTS[i].options.some((x) => x.id === o)), 'options 必须是真实事件选项');
    });
  }

  it('补充阈值边界路径：debt 86 → ochre-crash（灯债爆雷线）可达', () => {
    assert.ok(EXTRA_ROUTES.length >= 1);
    for (const def of EXTRA_ROUTES) {
      const state = playSequence(def);
      assert.equal(state.endingId, def.ending);
      assert.equal(resolveEnding(state), def.ending);
      assert.ok(state.macro.debt >= ENDING_THRESHOLDS.ochreCrash.debt, 'debt 应 ≥ 阈值');
      assert.ok(state.macro.prices < ENDING_THRESHOLDS.ochreCrash.prices, 'prices 应未达阈值（隔离 debt 线）');
      assert.ok(state.stats.livelihood > ENDING_THRESHOLDS.ochreCrash.livelihood, 'livelihood 应未达阈值（隔离 debt 线）');
    }
  });

  it('场景核查：care-only（idx0 + well+heart）→ ochre-crash；刚好差一口气 → warm-afterglow', () => {
    // 见 ENDING_PATHS：ochre-crash 路径即「善意但不会算账」的 care-only 线
    const ochre = playSequence(ENDING_PATHS.find((p) => p.ending === 'ochre-crash'));
    assert.equal(ochre.endingId, 'ochre-crash');
    assert.ok(ochre.stats.livelihood <= ENDING_THRESHOLDS.ochreCrash.livelihood);

    // 把「井水」多救回一点（warm-afterglow 路径 w=31）：四舍五入到 38 就够共潮？不——账本与结构决定它仍不是共潮
    const warm = playSequence(ENDING_PATHS.find((p) => p.ending === 'warm-afterglow'));
    assert.equal(warm.endingId, 'warm-afterglow');
    assert.equal(warm.stats.water, 31);
  });
});

// ── 11. playtest.mjs 确定性小样 ──────────────────────────────────────────────

describe('11. playtest.mjs 确定性小样', () => {
  it('simulateRandom / simulateTheme 同 seed 同结果；runPlaytest 摘要一致', () => {
    const a = simulateRandom(3);
    const b = simulateRandom(3);
    assert.deepEqual(a, b);
    assert.ok(ENDING_IDS.includes(a.endingId));

    const theme = THEME_STRATEGIES.find((t) => t.id === 'care');
    assert.ok(theme);
    assert.deepEqual(simulateTheme(theme, 7), simulateTheme(theme, 7));

    const small = runPlaytest({ seeds: 2, randomSeeds: 2 });
    assert.equal(small.endingPaths.length, 7);
    assert.equal(small.endingPaths.every((p) => p.ok), true);
    assert.equal(small.summary.allSevenReachable, true);
    assert.equal(small.themes.length, THEME_STRATEGIES.length);
  });
});
