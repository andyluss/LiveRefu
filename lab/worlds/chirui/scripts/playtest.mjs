#!/usr/bin/env node
// 赤蕤 · 野潮 —— 自动试玩：七种落潮各有一条可复现路径，并给出随机策略分布。
// 用法：node scripts/playtest.mjs [随机局数]
import {
  startNewGame, getJob, getCouncil, completeDelivery, resolveCouncil,
} from '../src/sim/engine.js';
import { ENDINGS, ENDING_ORDER, endingFor } from '../src/sim/ending.js';
import { ECHO_BY_ROUTE } from '../src/content/echoes.js';

// 每条路径：7 组「信约 / 当夜潮议」。结果统一按 A 级 + 3 潮露；三条潮路各拾一次回声。
const PATHS = {
  confluence: {
    title: '百根共潮', path: [
      ['d1_cure', 'd1_shelter'], ['d2_rash', 'd2_nest_first'], ['d3_dose', 'd3_half_half'], ['d4_ledger', 'd4_report'],
      ['d5_gate', 'd5_trial_mother'], ['d6_truth', 'd6_water_only'], ['d7_lastseed', 'd7_three_seals'],
    ],
  },
  afterglow: {
    title: '红冠余晖', path: [
      ['d1_cure', 'd1_shelter'], ['d2_rash', 'd2_flush_gate'], ['d3_filter', 'd3_half_half'], ['d4_white', 'd4_report'],
      ['d5_gate', 'd5_trial_mother'], ['d6_oldname', 'd6_seal_back'], ['d7_lastseed', 'd7_two_seals'],
    ],
  },
  embers: {
    title: '余烬未冷', path: [
      ['d1_water', 'd1_shame_walk'], ['d2_rash', 'd2_flush_gate'], ['d3_filter', 'd3_half_half'], ['d4_ledger', 'd4_report'],
      ['d5_seed', 'd5_trial_mother'], ['d6_truth', 'd6_water_only'], ['d7_lastseed', 'd7_three_seals'],
    ],
  },
  ironbough: {
    title: '铁枝停火', path: [
      ['d1_water', 'd1_shame_walk'], ['d2_rash', 'd2_flush_gate'], ['d3_dose', 'd3_half_half'], ['d4_white', 'd4_ridge_talk'],
      ['d5_seed', 'd5_trial_mother'], ['d6_oldname', 'd6_water_only'], ['d7_lastseed', 'd7_two_seals'],
    ],
  },
  mudfoot: {
    title: '泥脚上树', path: [
      ['d1_water', 'd1_shelter'], ['d2_rash', 'd2_mud_first'], ['d3_dose', 'd3_half_half'], ['d4_ledger', 'd4_ledger_expose'],
      ['d5_seed', 'd5_cut_for_food'], ['d6_oldname', 'd6_read_aloud'], ['d7_accord', 'd7_three_seals'],
    ],
  },
  blacktide: {
    title: '黑潮没冠', path: [
      ['d1_water', 'd1_fennel_ask'], ['d2_sluice', 'd2_mud_first'], ['d3_dose', 'd3_mud_first'], ['d4_ledger', 'd4_ledger_expose'],
      ['d5_gate', 'd5_cut_for_food'], ['d6_truth', 'd6_read_aloud'], ['d7_accord', 'd7_read_letters'],
    ],
  },
  war: {
    title: '剪枝之夜', path: [
      ['d1_cure', 'd1_shame_walk'], ['d2_rash', 'd2_flush_gate'], ['d3_filter', 'd3_mud_first'], ['d4_white', 'd4_report'],
      ['d5_seed', 'd5_trial_mother'], ['d6_oldname', 'd6_read_aloud'], ['d7_accord', 'd7_read_letters'],
    ],
  },
};

function runPath(path, { grade = 'A', dew = 3, collectEchoes = true } = {}) {
  let state = startNewGame();
  const gotEcho = new Set();
  for (let i = 0; i < 7; i++) {
    const [jobId, choiceId] = path[i];
    const job = getJob(jobId);
    if (!job) throw new Error(`unknown job ${jobId}`);
    const council = getCouncil(i + 1);
    if (!council.choices.some((c) => c.id === choiceId)) throw new Error(`unknown choice ${choiceId} on day ${i + 1}`);
    const echoId = ECHO_BY_ROUTE[job.route];
    const echoIds = collectEchoes && !gotEcho.has(echoId) ? [echoId] : [];
    if (echoIds.length) gotEcho.add(echoId);
    const time = grade === 'S' ? job.par * 0.8 : grade === 'A' ? job.par : grade === 'B' ? job.par * 1.2 : job.par * 1.7;
    const d = completeDelivery(state, job, { time, dew, falls: 0, echoIds });
    const r = resolveCouncil(d.state, council, choiceId);
    state = r.state;
  }
  return state;
}

let bad = 0;
console.log('\n赤蕤 · 野潮 —— 七种落潮自动试玩\n' + '─'.repeat(64));
for (const id of ENDING_ORDER) {
  const def = PATHS[id];
  if (!def) { console.log(`  FAIL  ${id} 没有测试路径`); bad++; continue; }
  const st = runPath(def.path);
  const ok = st.endingId === id;
  if (!ok) bad++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${ENDINGS[id].no} ${ENDINGS[id].title.padEnd(5, '　')} → ${st.endingId}  [${st.metrics.canopy}/${st.metrics.tide}/${st.metrics.war}/${st.metrics.equity}]  ${ok ? '' : '期望 ' + id}`);
}
if (bad) { console.error(`\n${bad} 条结局路径失败`); process.exit(1); }
console.log('─'.repeat(64));
console.log('  7 / 7 落潮可达。');

// 随机策略基线：只是看系统是否把选择推向不同方向，不作为平衡唯一标准。
import { jobsForDay } from '../src/sim/engine.js';
const N = Number(process.argv[2] || 1200);
let seed = 20261219;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
const counts = Object.fromEntries(ENDING_ORDER.map((id) => [id, 0]));
for (let n = 0; n < N; n++) {
  let state = startNewGame();
  const got = new Set();
  for (let d = 1; d <= 7; d++) {
    const job = pick(jobsForDay(d));
    const council = getCouncil(d);
    const ch = pick(council.choices);
    const echoId = ECHO_BY_ROUTE[job.route];
    const echoIds = got.has(echoId) ? [] : [echoId];
    echoIds.forEach((e) => got.add(e));
    const roll = rnd();
    const grade = roll < 0.08 ? 'S' : roll < 0.35 ? 'A' : roll < 0.8 ? 'B' : 'C';
    const time = grade === 'S' ? job.par * 0.8 : grade === 'A' ? job.par : grade === 'B' ? job.par * 1.2 : job.par * 1.7;
    const dew = grade === 'S' ? 3 : Math.floor(rnd() * 4);
    const dd = completeDelivery(state, job, { time, dew, falls: 0, echoIds });
    state = resolveCouncil(dd.state, council, ch.id).state;
  }
  counts[endingFor(state)] = (counts[endingFor(state)] || 0) + 1;
}
console.log(`\n随机策略 ${N} 局（等概率选信、选潮议，评级随机）的落潮分布：`);
for (const id of ENDING_ORDER) console.log(`  ${ENDINGS[id].title.padEnd(5, '　')} ${String(counts[id]).padStart(4)}  ${(counts[id] / N * 100).toFixed(1).padStart(5)}%`);
