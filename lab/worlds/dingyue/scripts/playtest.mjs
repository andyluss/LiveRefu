#!/usr/bin/env node
// 《锭月 · 长班》自动试玩 / 平衡枚举。
// 1) 枚举全部 3^10 条“班前抉择”；假定每班足额交单，观察结局分布（决策面）。
// 2) 用真实经济函数（startCampaign → finishShift → proceedFromReport）逐条走通八种结局样例；
//    部分路线包含短交比例（0.35 / 0.75 / 0 / 1），反映经济危机的真实后果。
// 3) 跑 60 秒参考单线，确认工厂物理能产出点火芯与冷媒。
import { SHIFTS } from '../src/content/shifts.js';
import { DELIVERY_DELTAS } from '../src/sim/economy.js';
import {
  startCampaign, selectChoice, beginFactory, finishShift, proceedFromReport, endingForState,
} from '../src/sim/economy.js';
import { END_META, ENDING_ORDER } from '../src/content/endings.js';
import {
  createFactoryState, placeMachine, placeBelt, tickFactory, factorySummary, resetShiftMetrics,
} from '../src/sim/factory.js';

const clamp = (n) => Math.max(0, Math.min(100, n));
const TITLES = Object.fromEntries(ENDING_ORDER.map((id) => [id, END_META[id].title]));

// ── 1. 决策面枚举（全部足额；不扣建造成本，仅作选择分布参考） ──────────────
function simulateFull(picks) {
  const s = { cash: 320, credit: 54, labor: 50, machine: 46, tension: 22, boom: 58, fulfilledShifts: 0 };
  const flags = {};
  for (let i = 0; i < SHIFTS.length; i++) {
    const shift = SHIFTS[i]; const ch = shift.choices.find((c) => c.id === picks[i]);
    for (const k of ['cash', 'credit', 'labor', 'machine', 'tension', 'boom']) if (ch.effects?.[k]) s[k] = k === 'cash' ? s[k] + ch.effects[k] : clamp(s[k] + ch.effects[k]);
    if (ch.flag) flags[ch.flag] = true;
    const payFactor = 0.82 + s.boom / 250;
    const pay = Math.round(shift.reward * payFactor);
    const creditFactor = s.credit >= 60 ? 0.8 : s.credit < 40 ? 1.25 : 1;
    s.cash += pay - Math.round(shift.overhead * creditFactor);
    for (const [k, v] of Object.entries(DELIVERY_DELTAS.full)) s[k] = clamp(s[k] + v);
    for (const k of ['credit', 'labor', 'machine', 'tension', 'boom']) if (shift.worldDelta?.[k]) s[k] = clamp(s[k] + shift.worldDelta[k]);
    s.fulfilledShifts++;
  }
  return endingForState({ ...s, flags, fulfilledShifts: s.fulfilledShifts });
}

const counts = {};
const total = 3 ** 10;
for (let code = 0; code < total; code++) {
  let x = code; const picks = [];
  for (let i = 0; i < 10; i++) { picks.push(SHIFTS[i].choices[x % 3].id); x = Math.floor(x / 3); }
  const id = simulateFull(picks);
  counts[id] = (counts[id] || 0) + 1;
}

// ── 2. 真实经济函数的八结局路线 ──────────────────────────────────────────
function runCampaign(picks, ratios = null, label = '') {
  const s = startCampaign();
  for (let i = 0; i < SHIFTS.length; i++) {
    const shift = SHIFTS[i];
    const sel = selectChoice(s, picks[i]);
    if (!sel.ok) throw new Error(`${label} 第 ${i + 1} 班选择无效：${picks[i]}`);
    beginFactory(s);
    const ratio = ratios ? ratios[i] : 1;
    for (const line of shift.order) s.factory.delivered[line.item] = Math.floor(line.qty * ratio);
    s.factory.elapsed = 60;
    finishShift(s);
    const p = proceedFromReport(s);
    if (p.ending) return { id: p.endingId, state: s, shifts: i + 1 };
  }
  return { id: endingForState(s), state: s, shifts: 10 };
}

const ROUTES = [
  {
    id: 'longshift', label: '长班不熄（真结局）', picks: ['s01_rule', 's02_bonus', 's03_only_combine', 's04_peace_plea', 's05_overtime', 's06_buy_power', 's07_three_sign', 's08_pay_first', 's09_host_talks', 's10_for_combine'],
    ratios: null, note: '三签约 + 压战云 + 足额十班（战云刚好 42）',
  },
  {
    id: 'wartime', label: '战时特供', picks: ['s01_rule', 's02_bonus', 's03_only_combine', 's04_back_combine', 's05_overtime', 's06_buy_power', 's07_three_sign', 's08_pay_first', 's09_keep_working', 's10_for_combine'],
    ratios: null, note: '一路替总社背书、战时赶工（战云 63）',
  },
  {
    id: 'coop', label: '三签工坊', picks: ['s01_rule', 's02_bonus', 's03_only_combine', 's04_back_combine', 's05_overtime', 's06_buy_power', 's07_three_sign', 's08_pay_first', 's09_host_talks', 's10_for_combine'],
    ratios: null, note: '足额十班、签了三签约，但战云 53 未压住 / 或信约差一点',
  },
  {
    id: 'model', label: '蓝星模范', picks: ['s01_rule', 's02_bonus', 's03_only_combine', 's04_back_combine', 's05_overtime', 's06_buy_power', 's07_human_only', 's08_pay_first', 's09_host_talks', 's10_for_combine'],
    ratios: null, note: '只签人方合同，机工信任跌破 54，信约拉满',
  },
  {
    id: 'dusk', label: '带霜的余温', picks: ['s01_league', 's02_rotating', 's03_only_combine', 's04_peace_plea', 's05_machine_night', 's06_ration', 's07_human_only', 's08_pay_first', 's09_host_talks', 's10_for_ceasefire'],
    ratios: [0.35, 1, 0.35, 1, 1, 0.75, 1, 1, 0.35, 0.75], note: '几班短交、几班勉强交齐，谁也没特别满意',
  },
  {
    id: 'machineguild', label: '无眠班', picks: ['s01_robot', 's02_machine_night', 's03_only_combine', 's04_quiet_aid', 's05_overtime', 's06_ration', 's07_three_sign', 's08_barter', 's09_open_books', 's10_for_three_sign'],
    ratios: [0.35, 1, 1, 1, 1, 0.75, 1, 0.35, 0.35, 0.35], note: '机工信任 66、信约 42：机器撑起了车间',
  },
  {
    id: 'revoked', label: '拆机清场', picks: ['s01_rule', 's02_bonus', 's03_three_sign', 's04_back_combine', 's05_overtime', 's06_machine_swap', 's07_three_sign', 's08_barter', 's09_open_books', 's10_for_three_sign'],
    ratios: [1, 0.35, 0.35, 1, 0.35, 0.35, 0.35, 0.35, 0.35, 0.35], note: '只足额 3 班：总社收回了馈电',
  },
  {
    id: 'broke', label: '熄炉', picks: ['s01_rule', 's02_rotating', 's03_machine', 's04_quiet_aid', 's05_regular', 's06_machine_swap', 's07_human_only', 's08_barter', 's09_host_talks', 's10_for_three_sign'],
    ratios: [0.35, 0.35, 0.35, 0.35, 0, 0.35, 0, 0, 0, 0], note: '连短交都交不上，班务费把现金拖到负数',
  },
];

let failed = 0;
console.log('\n╔══════════════════════════════════════════════════════════════╗');
console.log('║  锭月 · 长班  /  自动试玩与平衡枚举                        ║');
console.log('╚══════════════════════════════════════════════════════════════╝');
console.log(`\n[1] 全部 ${total} 条班前抉择（每班足额交单）的结局分布：`);
for (const id of ENDING_ORDER) {
  const c = counts[id] || 0;
  if (c) console.log(`    ${TITLES[id].padEnd(5, '　')}  ${String(c).padStart(6)} 局  ${(c / total * 100).toFixed(1)}%`);
}
console.log(`    未出现的结局（需要短交/经济危机触发）：${ENDING_ORDER.filter((id) => !counts[id]).map((id) => TITLES[id]).join('、') || '无'}`);

console.log('\n[2] 八种交班结局 · 真实经济函数可达性：');
console.log('    ' + '结局'.padEnd(10, '　') + '  到达班  交班率  现金  信约 班盟 机工 战云 景气   关键参数');
for (const r of ROUTES) {
  const out = runCampaign(r.picks, r.ratios, r.label);
  const st = out.state;
  let avg = 0;
  for (const h of st.history) avg += h.ratio;
  avg = st.history.length ? avg / st.history.length : 0;
  const ok = out.id === r.id;
  if (!ok) failed++;
  console.log(`    ${ok ? '✓' : '✗'} ${TITLES[r.id].padEnd(7, '　')}  第${String(out.shifts).padStart(2)}班   ${(avg * 100).toFixed(0).padStart(3)}%  ${String(st.cash).padStart(5)}  ${String(st.credit).padStart(3)} ${String(st.labor).padStart(3)} ${String(st.machine).padStart(3)} ${String(st.tension).padStart(3)} ${String(st.boom).padStart(3)}   ${r.note}`);
  if (!ok) console.log(`      !! 期望 ${TITLES[r.id]} (${r.id})，实际 ${TITLES[out.id]} (${out.id})`);
}
for (const id of ENDING_ORDER) {
  if (!ROUTES.some((r) => r.id === id)) { failed++; console.log(`    ✗ 缺少路线：${TITLES[id]}`); }
}
console.log('\n    关键路线：');
console.log('    长班不熄 = 十班足额 8+；现金≥240；信约/班盟/机工≥55；战云≤42；景气≥46；且第七班签三签约。');
console.log('    其余条件与优先级：见 docs/balance-notes.md。');

// ── 3. 参考单线 60 秒产出 ────────────────────────────────
await (async () => {
  const DEMO = {
    machines: [['icewell', 0, 1], ['cracker', 2, 1], ['winder', 4, 1], ['arc', 4, 5], ['press', 7, 3], ['assembler', 10, 4], ['arc', 7, 5], ['sandwell', 4, 8], ['sandwell', 7, 8], ['icewell', 9, 8], ['cracker', 9, 6], ['mixer', 11, 6], ['gaswell', 11, 8]],
    belts: [[1, 1, 0], [3, 1, 0], [5, 1, 0], [6, 1, 0], [7, 1, 0], [8, 1, 0], [9, 1, 0], [10, 1, 1], [10, 2, 1], [10, 3, 1], [4, 7, 3], [4, 6, 3], [4, 4, 3], [4, 3, 3], [4, 2, 3], [7, 7, 3], [7, 6, 3], [7, 4, 3], [8, 3, 0], [9, 3, 1], [9, 4, 0], [11, 4, 0], [9, 7, 3], [10, 6, 0], [11, 7, 3], [11, 5, 3]],
  };
  const f = createFactoryState(); resetShiftMetrics(f);
  for (const [t, x, y] of DEMO.machines) placeMachine(f, t, x, y);
  for (const [x, y, d] of DEMO.belts) placeBelt(f, x, y, d);
  for (let i = 0; i < 1200; i++) tickFactory(f, 0.05, { speedMul: 1, powerQuota: 42 });
  const sum = factorySummary(f);
  console.log('\n[3] 参考单线（13 台设备 / 26 格带 / 41 kW）满电 60 秒：');
  console.log(`    点火芯 ${sum.delivered.core} 枚 · 冷媒罐 ${sum.delivered.coolant} 罐 · 累计入闸 ${Object.values(sum.delivered).reduce((a, b) => a + b, 0)} 件`);
  if (sum.delivered.core < 4 || sum.delivered.coolant < 8) { failed++; console.log('    ✗ 产能低于断言（核心≥4、冷媒≥8）'); }
  else console.log('    ✓ 产能达标；参考布局与逐格坐标见 docs/balance-notes.md / tests/factory.test.mjs');
})();

console.log('\n' + '─'.repeat(64));
if (failed) { console.log(`自动试玩失败：${failed} 项未达预期。`); process.exitCode = 1; }
else console.log('自动试玩通过：八种结局全部可达，决策面与单线产能均通过。');
