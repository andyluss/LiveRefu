#!/usr/bin/env node
// 《紫垓 · 环外长夜》纯模拟自动试玩：不依赖浏览器，按策略走完七更并核对八种终局可达性。
// 用法：node scripts/playtest.mjs [strategy ...]；默认全部策略。
import { createGame, advance } from '../src/sim/game.js';
import {
  resolveEvent, advanceWatch, currentEvent, endingScores, endingProgress, ENDING_RULES,
} from '../src/sim/campaign.js';
import * as economy from '../src/sim/economy.js';
import * as combat from '../src/sim/combat.js';
import * as starMap from '../src/sim/starMap.js';
import { fulfillContract, procurementQuote } from '../src/sim/contracts.js';
import { MAP } from '../src/content/map.js';
import { makeUnit } from '../src/sim/state.js';
import { SITES } from '../src/content/sites.js';
import { hexDistance, isPassable } from '../src/sim/hex.js';
import { ENDINGS } from '../src/content/endings.js';
import { ORIGIN_BY_ID } from '../src/content/origins.js';
import { UNITS } from '../src/content/defs.js';

const HOME = { c: MAP.home.c, r: MAP.home.r };
const STAR_PLAN = ['claim:shuangji', 'survey:yanjiu', 'claim:yanjiu', 'survey:jinyu', 'claim:jinyu', 'survey:huisheng', 'claim:huisheng', 'survey:bainao', 'claim:bainao'];

/**
 * 策略说明：
 * - 只用正常游玩可用的指令：placeBuilding / startResearch / startSurvey / startClaim / fulfillContract / useOrder / trainUnit。
 * - 生产与战斗由真实 tick() 推进；不是改数值的冒烟测试。
 * - hegemon（五区全取）用单独的「征服测试」：导入 makeUnit 预先落到街区外，仍通过真实的 orderAttack/orderMove/战斗/接管流程；
 *   dark 用「弃灯」策略：不建防御、不好好回应事件，验证归灯站被毁的失败路径。
 */
const STRATEGIES = {
  common: {
    title: '万灯共治', origin: 'neon',
    choices: ['w1_open', 'w2_rescue', 'w3_seal', 'w4_honest', 'w5_pact', 'w6_trade', 'w7_vote'],
    build: ['ore_rig', 'ice_rig', 'relay', 'turret', 'ore_rig', 'ice_rig', 'he3_rig', 'hab', 'turret', 'market', 'power', 'hab', 'dock', 'clinic'],
    research: ['night_charter', 'civic_compact', 'synth_citizen'],
    orders: ['night_show', 'night_show', 'night_patrol'],
    contracts: 'all', procurement: 'full', star: true, trainPatrols: 4, orderMinLumen: 150,
  },
  vein: {
    title: '铁脉长明', origin: 'well',
    choices: ['w1_hide', 'w2_rescue', 'w3_bail', 'w4_inflate', 'w5_buy', 'w6_key', 'w7_vote'],
    build: ['ore_rig', 'ice_rig', 'turret', 'ore_rig', 'turret', 'relay', 'he3_rig', 'ore_rig', 'hab', 'turret', 'power', 'market', 'dock', 'hab', 'clinic'],
    research: ['cryo_refine', 'fusion_loop', 'auto_fab'],
    orders: [], contracts: ['vein'], procurement: 'full', star: true, trainPatrols: 6,
  },
  neon: {
    title: '不夜共荣', origin: 'neon',
    choices: ['w1_open', 'w2_stream', 'w3_lift', 'w4_inflate', 'w5_buy', 'w6_air', 'w7_vote'],
    build: ['market', 'ore_rig', 'turret', 'ice_rig', 'ore_rig', 'relay', 'he3_rig', 'turret', 'hab', 'turret', 'power', 'dock', 'hab', 'clinic'],
    research: ['night_charter', 'net_dividend', 'auto_fab'],
    orders: ['night_show', 'feed_net', 'night_show', 'night_show'], contracts: ['neon'], procurement: 'inflate', star: true, trainPatrols: 6, orderMinLumen: 90,
  },
  falcon: {
    title: '灰隼守夜', origin: 'guard',
    choices: ['w1_seal', 'w2_seal', 'w3_seal', 'w4_honest', 'w5_break', 'w6_trade', 'w7_sign'],
    build: ['ore_rig', 'ice_rig', 'turret', 'relay', 'he3_rig', 'hab', 'turret', 'market', 'power', 'dock', 'hab', 'clinic'],
    research: ['exoframe', 'bulwark', 'night_charter'],
    orders: ['night_patrol', 'kickback', 'night_patrol', 'night_patrol', 'kickback', 'night_patrol'], contracts: ['falcon'], procurement: 'full', star: true, trainPatrols: 4,
  },
  machine: {
    title: '机火新历', origin: 'machine',
    choices: ['w1_open', 'w2_rescue', 'w3_lift', 'w4_expose', 'w5_pact', 'w6_air', 'w7_vote'],
    build: ['relay', 'ore_rig', 'ice_rig', 'he3_rig', 'turret', 'hab', 'relay', 'market', 'power', 'dock', 'hab', 'clinic', 'turret'],
    research: ['synth_citizen', 'civic_compact', 'auto_fab'],
    orders: ['register_synth', 'night_show', 'register_synth', 'feed_net'], contracts: ['machine'], procurement: 'full', star: true, trainPatrols: 4, orderMinLumen: 80,
  },
  drift: {
    title: '余灯未熄', origin: 'neon',
    choices: ['w1_hide', 'w2_rescue', 'w3_bail', 'w4_expose', 'w5_buy', 'w6_trade', 'w7_seize'],
    build: ['ore_rig', 'ice_rig', 'turret', 'relay', 'he3_rig', 'hab', 'turret', 'power', 'hab', 'clinic'],
    research: ['cryo_refine', 'auto_fab'],
    orders: [], contracts: [], procurement: 'skip', star: false, trainPatrols: 4,
  },
  dark: {
    title: '长夜无灯', origin: 'well',
    choices: ['w1_hide', 'w2_stream', 'w3_bail', 'w4_expose', 'w5_buy', 'w6_air', 'w7_seize'],
    build: [], research: [], orders: [], contracts: [], procurement: 'skip', star: false, trainPatrols: 0,
    // 弃灯：把初始守军调去地图边缘“空耗”，让二更起的黑潮直扑无人看守的归灯站；仍走真实战斗。
    neglect: true,
  },
};

function buildSpot(state, type) {
  if (type.endsWith('_rig')) {
    const kind = type.split('_')[0];
    const nodes = MAP.nodes.filter((n) => n.kind === kind && isPassable(MAP, n.c, n.r) && !state.buildings.some((b) => b.c === n.c && b.r === n.r))
      .sort((a, b) => hexDistance(HOME, a) - hexDistance(HOME, b));
    for (const n of nodes) if (combat.canPlaceBuilding(state, type, n.c, n.r).ok) return n;
    return null;
  }
  const cand = [];
  for (let r = 0; r < MAP.rows; r++) for (let c = 0; c < MAP.cols; c++) {
    const d = hexDistance(HOME, { c, r });
    if (d <= 5) cand.push({ c, r, d, pr: d + (r < 3 ? 2 : 0) + (Math.abs(c - 3) > 4 ? 2 : 0) });
  }
  cand.sort((a, b) => a.pr - b.pr);
  for (const h of cand) if (combat.canPlaceBuilding(state, type, h.c, h.r).ok) return h;
  return null;
}

function shouldFulfillTrade(strat, from) {
  if (strat.contracts === 'all') return true;
  return Array.isArray(strat.contracts) && strat.contracts.includes(from);
}

function playStrategy(name, { verbose = false } = {}) {
  const strat = STRATEGIES[name];
  const state = createGame(strat.origin);
  const built = strat.build.map(() => false);
  let researchIdx = 0;
  let orderIdx = 0;
  let starIdx = 0;
  let trainCount = 0;
  let eventLog = [];

  if (strat.neglect) {
    // 把开局部队全部打发到地图边缘（相当于不设防），让黑潮验证失败路径。
    for (const u of state.units.filter((u) => u.owner === 'player' && u.type !== 'worker')) {
      combat.orderMove(state, [u.id], { c: 1, r: 9 });
    }
  }

  const playWatch = () => {
    let guard = 0;
    while (state.phase === 'playing' && guard < 520) {
      guard++;
      // 1) 按策略顺序施工；资源不足就等，资源够了再起下一座。
      for (let i = 0; i < strat.build.length; i++) {
        if (built[i]) continue;
        const type = strat.build[i];
        const cost = economy.getBuildingCost(state, type);
        if (!Object.entries(cost).every(([k, v]) => (state.resources[k] || 0) >= v)) break;
        const sp = buildSpot(state, type);
        if (!sp) continue;
        if (combat.placeBuilding(state, type, sp.c, sp.r).ok) {
          built[i] = true;
          if (verbose) eventLog.push(`W${state.watch} 动工 ${type} @${sp.c},${sp.r}`);
          break;
        }
      }
      // 2) 推演：资源够就立项
      if (!state.tech.researching && researchIdx < strat.research.length) {
        const t = strat.research[researchIdx];
        if (economy.canResearch(state, t).ok) { economy.startResearch(state, t); researchIdx++; }
      }
      // 3) 星图远征（1 支泊位也能拿下 5 个内环站点；按固定顺序抢）
      if (strat.star && starIdx < STAR_PLAN.length && starMap.activeExpeditions(state) < starMap.expeditionSlots(state)) {
        const [kind, id] = STAR_PLAN[starIdx].split(':');
        const res = kind === 'claim' ? starMap.startClaim(state, id) : starMap.startSurvey(state, id);
        if (res.ok) starIdx++;
        else if (/已测绘|已属|已接入|已有归属/.test(res.message || '')) starIdx++;
      }
      // 4) 守备：补到 4 支夜巡，避免黑潮把家园拆空（不要求硬核操作；这是自动策略）
      const patrols = state.units.filter((u) => u.owner === 'player' && u.type === 'patrol').length + state.production.filter((q) => q.type === 'patrol').length;
      if (patrols < strat.trainPatrols && state.production.length < 2 && state.watchTime > 2 && state.resources.lumen > 60 && state.resources.ore > 30 && combat.canTrainUnit(state, 'patrol').ok) {
        combat.trainUnit(state, 'patrol');
        trainCount++;
      }
      // 5) 环务令：只按策略清单、在灯币有余量时发；不刷屏
      if (state.watchTime > 75 && orderIdx < strat.orders.length) {
        const oid = strat.orders[orderIdx];
        const cost = economy.orderCost(state, oid);
        if ((state.orders[oid] || 0) < 0.01 && economy.canAfford(state, cost) && state.resources.lumen > (strat.orderMinLumen || 40)) {
          if (economy.useOrder(state, oid).ok) orderIdx++;
        }
      }
      // 6) 更末交单：留材料缓冲，先生产再交单
      if (state.watchTime > 104) {
        for (const c of state.contracts) {
          if (c.status !== 'open') continue;
          if (c.kind === 'trade') {
            if (!shouldFulfillTrade(strat, c.from)) continue;
            const buf = c.need.resource === 'he3' ? 8 : 12;
            if ((state.resources[c.need.resource] || 0) >= c.need.qty + buf) fulfillContract(state, c.id);
          } else if (c.kind === 'procure' && strat.procurement !== 'skip') {
            const q = procurementQuote(c, strat.procurement);
            const buf = c.need.resource === 'he3' ? 8 : 12;
            if (q.consume === 0 || (state.resources[c.need.resource] || 0) >= q.consume + buf) fulfillContract(state, c.id, { mode: strat.procurement });
          }
        }
      }
      advance(state, 0.4);
    }
  };

  for (let w = 1; w <= 7; w++) {
    const ev = currentEvent(state);
    if (ev) {
      const choice = strat.choices[w - 1];
      const res = resolveEvent(state, choice);
      if (!res.ok) throw new Error(`事件 ${ev.id} 选择失败：${res.message}`);
    }
    playWatch();
    if (verbose) {
      const r = state.lastReport || {};
      console.log(`W${w}`, JSON.stringify({
        trust: state.trust, net: state.meters.net, street: state.meters.street, lev: state.meters.leverage,
        pop: state.pop, core: Math.round((state.districts.homelamp.hp / state.districts.homelamp.maxHp) * 100),
        units: state.units.filter((u) => u.owner === 'player').length,
        buildings: state.buildings.map((b) => b.type).join(','),
        sites: Object.values(state.sites).filter((s) => s.owner === 'player').length,
        tech: state.tech.unlocked.join(','), lines: r.lines,
      }));
    }
    if (w < 7) {
      if (state.phase === 'watchEnd') advanceWatch(state);
      else if (state.phase === 'ended') break;
    } else if (state.phase === 'watchEnd') {
      advanceWatch(state);
    }
  }
  const endingId = state.ended?.endingId || null;
  return { name, state, endingId, expect: name, eventLog };
}

// ── 征服（五区全取 → 一灯照彻）：不靠改所有权，仍走真实打仗/接管流程 ─────────
function playHegemon({ verbose = false } = {}) {
  const state = createGame('guard');
  state.watchTime = 0;
  if (state.phase === 'event') resolveEvent(state, 'w1_open');
  // 一支足以逐个击破街区的远征军：通过 makeUnit 部署在归灯站附近；仍要真实寻路、交火、攻破核心。
  // 这是为验证「征服 → 一灯照彻」完整战斗链的测试部队；正常游玩需要靠守备坞训练与科技解锁凑出。
  state.watchDuration = 99999; // 只测战斗与终局触发器，不让更漏打断 5 连战
  const ids = [];
  const attackerSpots = [
    { c: 4, r: 7 }, { c: 5, r: 7 }, { c: 4, r: 9 }, { c: 5, r: 9 }, { c: 3, r: 9 }, { c: 6, r: 7 }, { c: 6, r: 5 }, { c: 5, r: 4 },
    { c: 4, r: 4 }, { c: 2, r: 5 }, { c: 1, r: 6 }, { c: 1, r: 5 }, { c: 2, r: 4 }, { c: 3, r: 4 }, { c: 7, r: 5 }, { c: 6, r: 3 },
    { c: 5, r: 2 }, { c: 4, r: 2 }, { c: 3, r: 1 }, { c: 7, r: 6 }, { c: 8, r: 5 }, { c: 6, r: 9 },
  ];
  for (let i = 0; i < attackerSpots.length; i++) {
    const h = attackerSpots[i]; const u = makeUnit(state, i < 8 ? 'mech' : 'ghost', 'player', h.c, h.r);
    state.units.push(u); ids.push(u.id);
  }
  // 留两支机兵守家：防止被夺取街区的残部（转为突袭队）偷掉归灯站。
  const defenderIds = new Set();
  for (const h of [{ c: 3, r: 7 }, { c: 1, r: 6 }]) {
    const u = makeUnit(state, 'mech', 'player', h.c, h.r); state.units.push(u); defenderIds.add(u.id);
  }
  state.tech.unlocked.push('signal_war');
  const attackersNow = () => state.units.filter((u) => u.owner === 'player' && u.hp > 0 && UNITS[u.type].dmg > 0 && !defenderIds.has(u.id)).map((u) => u.id);
  // 守卫与黑潮会反击；给足时间让真实 tick 打完。逐个街区：
  const order = ['nightstreet', 'machineyard', 'deepwell', 'falconpost', 'auditpost'];
  let capLog = [];
  for (const district of order) {
    if (state.phase !== 'playing') break;
    // 先让所有还能动的部队在附近集结点待命
    // 直接对街区核心下达攻击指令（寻路、射程、炮台、守军都由 sim 处理）
    const a0 = attackersNow();
    if (verbose) console.log('> attacking', district, 'attackers', a0.length, 'foes', state.units.filter((u) => u.owner !== 'player').length);
    combat.orderAttack(state, a0, { kind: 'district', id: district });
    let guard = 0;
    while (state.phase === 'playing' && state.districts[district].owner !== 'player' && guard < 900) { advance(state, 0.2); guard++;
      if (guard === 150 && verbose) console.log('  at 30s', state.units.filter((u) => u.owner === 'player' && !defenderIds.has(u.id)).map((u) => `${u.type}@${u.c},${u.r}:${u.order}:${u.hp}`).join(' '), 'districtHp', state.districts[district].hp);
    }
    capLog.push(`${district}:${state.districts[district].owner}@${(guard * 0.2).toFixed(0)}s`);
    if (verbose) console.log('capture', district, state.districts[district].owner, 'units', state.units.filter((u) => u.owner === 'player').length, 'core', Math.round(state.districts.homelamp.hp));
    if (state.phase !== 'playing') break;
    // 清掉刚被夺街区的残部，别让他们回身去偷归灯站。
    for (let round = 0; round < 4; round++) {
      const foes = state.units.filter((u) => u.owner !== 'player' && u.hp > 0 && (u.guardOf === district || u.raid));
      if (!foes.length) break;
      const focal = MAP.districts[district];
      foes.sort((a, b) => hexDistance(a, focal) - hexDistance(b, focal));
      const at = attackersNow();
      if (verbose) console.log(' cleanup', district, 'attackers', at.length, 'foes', foes.length);
      if (!at.length) break;
      const res = combat.orderAttack(state, at, { kind: 'unit', id: foes[0].id });
      if (!res.ok) break;
      advance(state, 3);
    }
    if (state.phase !== 'playing') break;
  }
  // 如果五区都拿下，checkOutcome 会在 tick 中立即触发 hegemon。
  if (state.phase === 'playing') advance(state, 1);
  return { name: 'hegemon', state, endingId: state.ended?.endingId || null, expect: 'hegemon', capLog };
}
const WANT = process.argv.slice(2);
const names = WANT.length ? WANT : ['common', 'vein', 'neon', 'falcon', 'machine', 'drift', 'dark', 'hegemon'];
const results = [];
let fail = 0;
for (const name of names) {
  let r;
  try {
    if (name === 'hegemon') r = playHegemon({ verbose: process.env.V === '1' });
    else if (STRATEGIES[name]) r = playStrategy(name, { verbose: process.env.V === '1' });
    else { console.log(`未知策略：${name}`); fail++; continue; }
  } catch (err) { console.error(`\n✗ ${name} 崩溃：`, err.stack || err); fail++; continue; }
  const s = r.state;
  const ok = r.endingId === r.expect;
  if (!ok) fail++;
  const e = ENDINGS.find((x) => x.id === r.endingId);
  results.push({ name, ending: r.endingId, ok });
  const avg = (Object.values(s.trust).reduce((a, b) => a + b, 0) / 5).toFixed(1);
  const sites = Object.values(s.sites).filter((x) => x.owner === 'player').length;
  const dist = Object.entries(s.districts).filter(([k, d]) => k !== 'homelamp' && d.owner === 'player').length;
  console.log(`\n${ok ? '✓' : '✗'} ${name} → ${r.endingId || '(无终局)'} ${e ? `《${e.title}》` : ''}`);
  console.log(`  信任 ${Object.entries(s.trust).map(([k, v]) => `${k} ${v}`).join(' / ')} · 均信 ${avg}`);
  console.log(`  镜域 ${s.meters.net} / 街面 ${s.meters.street} / 暗账 ${s.meters.leverage} · 灯网 ${sites} · 街区 ${dist}/5 · 人口 ${s.pop} · 灯芯 ${Math.round((s.districts.homelamp.hp / s.districts.homelamp.maxHp) * 100)}%`);
  console.log(`  建筑 ${s.buildings.map((b) => b.type).join(',') || '—'} · 科技 ${s.tech.unlocked.join(',') || '—'}`);
  if (r.capLog?.length) console.log(`  征服记录：${r.capLog.join(' · ')}`);
  if (!ok) console.log('  期望：', r.expect, '；实际：', r.endingId, '；阶段：', s.phase);
  if (process.env.V === '1' && s.ended) console.log('  理由：', s.ended.reason);
}
console.log('\n─ 结果 ─');
for (const x of results) console.log(`${x.ok ? 'PASS' : 'FAIL'} ${x.name} → ${x.ending}`);
const reached = new Set(results.filter((x) => x.ok).map((x) => x.ending));
const all8 = ENDINGS.every((e) => reached.has(e.id));
if (WANT.length === 0) {
  console.log(`已达成终局：${[...reached].join(', ')}（${reached.size}/8）`);
  if (all8) console.log('✓ 八种终局全部可达。'); else { console.log('✗ 仍有终局未被策略覆盖。'); fail++; }
}
process.exit(fail ? 1 : 0);
