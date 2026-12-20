// 工厂模拟纯逻辑单测：搭建、传送、配方、超载、拆除、存档。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createFactoryState, resetShiftMetrics, placeMachine, placeBelt, removeAt, rotateBelt,
  canPlaceMachine, canPlaceBelt, installedPower, machineCount, beltCount, tickFactory, factorySummary,
  validateFactoryState, cloneFactoryState, cellAt, previewEfficiency,
} from '../src/sim/factory.js';
import {
  LAYOUT, MACHINES, MACHINE_ORDER, ITEMS, ITEM_ORDER, DIRS, BASE_POWER_QUOTA,
  POWER_UPGRADE_COST, POWER_UPGRADE_KW, MAX_POWER_UPGRADES, START_CASH, START_STATS,
} from '../src/sim/constants.js';
import { SHIFTS } from '../src/content/shifts.js';

/** 一条已调平的“单线全能”参考产线（13 台机器 + 26 格带，耗电 41kW）。 */
export const LINE = {
  machines: [
    ['icewell', 0, 1], ['cracker', 2, 1], ['winder', 4, 1],
    ['arc', 4, 5], ['press', 7, 3], ['assembler', 10, 4],
    ['arc', 7, 5], ['sandwell', 4, 8], ['sandwell', 7, 8],
    ['icewell', 9, 8], ['cracker', 9, 6], ['mixer', 11, 6], ['gaswell', 11, 8],
  ],
  belts: [
    [1, 1, 0], [3, 1, 0],
    [5, 1, 0], [6, 1, 0], [7, 1, 0], [8, 1, 0], [9, 1, 0], [10, 1, 1], [10, 2, 1], [10, 3, 1],
    [4, 7, 3], [4, 6, 3], [4, 4, 3], [4, 3, 3], [4, 2, 3],
    [7, 7, 3], [7, 6, 3], [7, 4, 3],
    [8, 3, 0], [9, 3, 1], [9, 4, 0],
    [11, 4, 0],
    [9, 7, 3], [10, 6, 0], [11, 7, 3], [11, 5, 3],
  ],
};

export function buildLine(f, { machines = LINE.machines, belts = LINE.belts } = {}) {
  for (const [type, x, y] of machines) {
    const r = placeMachine(f, type, x, y);
    assert.equal(r.ok, true, `机器 ${type}@${x},${y}: ${r.reason}`);
  }
  for (const [x, y, dir] of belts) {
    const r = placeBelt(f, x, y, dir);
    assert.equal(r.ok, true, `带子 ${x},${y}: ${r.reason}`);
  }
  return f;
}

export function tickSeconds(f, seconds, opts = {}) {
  let remaining = seconds;
  while (remaining > 1e-9) {
    const d = Math.min(0.05, remaining);
    tickFactory(f, d, { speedMul: 1, powerQuota: 42, ...opts });
    remaining -= d;
  }
  return f;
}

test('地图与内容表规模符合正典', () => {
  assert.equal(LAYOUT.cols, 13);
  assert.equal(LAYOUT.rows, 9);
  assert.equal(LAYOUT.nodes.filter((n) => n.kind === 'ice').length, 3);
  assert.equal(LAYOUT.nodes.filter((n) => n.kind === 'sand').length, 4);
  assert.equal(LAYOUT.nodes.filter((n) => n.kind === 'gas').length, 2);
  assert.equal(LAYOUT.dock.x, 12); assert.equal(LAYOUT.dock.y, 4);
  assert.equal(ITEM_ORDER.length, 9);
  assert.equal(MACHINE_ORDER.length, 10);
  for (const id of ITEM_ORDER) assert.ok(ITEMS[id].name && ITEMS[id].price > 0 && ITEMS[id].color);
  for (const id of MACHINE_ORDER) {
    const m = MACHINES[id];
    assert.ok(m.name && m.cost > 0 && m.group);
    if (m.output) assert.ok(ITEMS[m.output], `未知产物 ${m.output}`);
    for (const k of Object.keys(m.input || {})) assert.ok(ITEMS[k], `未知原料 ${k}`);
  }
  assert.ok(START_CASH >= 200 && START_STATS.credit > 0);
  assert.equal(SHIFTS.length, 10);
});

test('初始车间 13×9，矿点/出货闸位置固定，计数归零', () => {
  const f = createFactoryState();
  assert.equal(f.cells.length, 117);
  assert.equal(f.cells.filter((c) => c.kind === 'ground').length, 107);
  assert.equal(cellAt(f, 12, 4).kind, 'dock');
  assert.equal(cellAt(f, 4, 8).kind, 'sand');
  assert.equal(cellAt(f, 11, 8).kind, 'gas');
  assert.equal(cellAt(f, 9, 8).kind, 'ice');
  assert.equal(machineCount(f), 0);
  assert.equal(installedPower(f), 0);
  assert.deepEqual(validateFactoryState(f), []);
  resetShiftMetrics(f);
  assert.equal(f.elapsed, 0);
  assert.equal(Object.values(f.delivered).reduce((a, b) => a + b, 0), 0);
});

test('放置规则：采集器只能上匹配矿点，加工设备只能上空地，带子不能上矿点/出货闸', () => {
  const f = createFactoryState();
  assert.equal(canPlaceMachine(f, 'icewell', 0, 1).ok, true);
  assert.equal(canPlaceMachine(f, 'icewell', 4, 8).ok, false);
  assert.equal(canPlaceMachine(f, 'icewell', 2, 3).ok, false);
  assert.equal(canPlaceMachine(f, 'cracker', 0, 1).ok, false);
  assert.equal(canPlaceMachine(f, 'cracker', 2, 3).ok, true);
  assert.equal(canPlaceMachine(f, 'cracker', 12, 4).ok, false);
  assert.equal(canPlaceBelt(f, 0, 1, 0).ok, false);
  assert.equal(canPlaceBelt(f, 12, 4, 0).ok, false);
  assert.equal(canPlaceBelt(f, 2, 3, 0).ok, true);
  placeMachine(f, 'cracker', 2, 3);
  assert.equal(canPlaceBelt(f, 2, 3, 0).ok, false);
  assert.equal(canPlaceMachine(f, 'arc', 2, 3).ok, false);
  assert.equal(placeMachine(f, 'icewell', 0, 1).cost, 18);
  assert.equal(placeMachine(f, 'icewell', 0, 1).ok, false, '不能重复占格');
});

test('铺带：已有带改方向免费；新带 1 焦；拆除返一半（带子向下取整为 0）', () => {
  const f = createFactoryState();
  assert.equal(placeBelt(f, 2, 3, 0).cost, 1);
  assert.equal(beltCount(f), 1);
  const redirect = placeBelt(f, 2, 3, 2);
  assert.equal(redirect.ok, true);
  assert.equal(redirect.updated, true);
  assert.equal(redirect.cost, 0);
  assert.equal(cellAt(f, 2, 3).belt.dir, 2);
  assert.equal(rotateBelt(f, 2, 3, 1), true);
  assert.equal(cellAt(f, 2, 3).belt.dir, 3);
  const rb = removeAt(f, 2, 3);
  assert.deepEqual([rb.removed, rb.refund], ['belt', 0]);
  assert.equal(beltCount(f), 0);
  const p = placeMachine(f, 'cracker', 2, 3);
  assert.equal(p.ok, true);
  const rm = removeAt(f, 2, 3);
  assert.equal(rm.removed, 'machine');
  assert.equal(rm.refund, Math.floor(MACHINES.cracker.cost / 2));
  assert.equal(removeAt(f, 2, 3).ok, false);
});

test('采冰井把冰晶送上带子，沿 L 形带进入出货闸', () => {
  const f = createFactoryState(); resetShiftMetrics(f);
  assert.equal(placeMachine(f, 'icewell', 0, 1).ok, true);
  // 从机器右边起手，先向东再向南再向东进入 dock(12,4)
  const path = [
    [1, 1, 0], [2, 1, 0], [3, 1, 0], [4, 1, 0], [5, 1, 0], [6, 1, 0], [7, 1, 0], [8, 1, 0], [9, 1, 0],
    [10, 1, 0], [11, 1, 1], [11, 2, 1], [11, 3, 1], [11, 4, 0],
  ];
  for (const [x, y, d] of path) assert.equal(placeBelt(f, x, y, d).ok, true);
  tickSeconds(f, 25, { powerQuota: 30 });
  assert.ok(f.delivered.ice >= 5, `应有冰晶入闸，实际 ${f.delivered.ice}`);
  assert.equal(f.delivered.steel, 0);
  assert.equal(f.overloadSeconds, 0);
});

test('机器旁起手就拐弯的带也能接到产出（不必直着离开机器）', () => {
  // 采冰井(0,1) → 东侧带(1,1)向南拐 → (1,2)(1,3)(1,4)… → 走到底后向东进 dock(12,4)
  const f = createFactoryState(); resetShiftMetrics(f);
  placeMachine(f, 'icewell', 0, 1);
  for (let y = 1; y <= 4; y++) assert.equal(placeBelt(f, 1, y, y === 4 ? 0 : 1).ok, true);
  for (let x = 2; x <= 11; x++) assert.equal(placeBelt(f, x, 4, 0).ok, true);
  // (1,4) 已改为向东，会与 (1,3) 向南衔接；从 (0,1) 出料到 (1,1) 时箭头向南，不指回机器 → 可接料
  tickSeconds(f, 20, { powerQuota: 30 });
  assert.ok(f.delivered.ice >= 4, `拐弯带应可接料，实际 ${f.delivered.ice}`);
});

test('完整单线：60 秒内产出点火芯与冷媒并送进出货闸，功率 41 kW', () => {
  const f = createFactoryState(); resetShiftMetrics(f);
  buildLine(f);
  assert.equal(machineCount(f), 13);
  assert.equal(installedPower(f), 41);
  const res = tickFactory(f, 0.05, { speedMul: 1, powerQuota: 42 });
  assert.equal(res.overloaded, false);
  assert.equal(Math.abs(res.efficiency - 1) < 1e-9, true);
  tickSeconds(f, 60, { powerQuota: 42 });
  const sum = factorySummary(f);
  assert.ok(sum.delivered.core >= 4, `60 秒应至少 4 枚点火芯，实际 ${sum.delivered.core}`);
  assert.ok(sum.delivered.coolant >= 8, `60 秒应至少 8 罐冷媒，实际 ${sum.delivered.coolant}`);
  assert.equal(sum.delivered.deut, 0, '中间品不应直接入闸');
  assert.equal(sum.delivered.steel, 0);
});

test('超载：装机 41 > 额度 30 时降速到 30/41，且累计超载秒数', () => {
  const f = createFactoryState(); resetShiftMetrics(f);
  buildLine(f);
  const eff = previewEfficiency(f, 30);
  assert.equal(eff.overloaded, true);
  assert.ok(Math.abs(eff.efficiency - 30 / 41) < 1e-9);
  const f2 = createFactoryState(); resetShiftMetrics(f2);
  buildLine(f2);
  tickSeconds(f, 40, { powerQuota: 30 });
  tickSeconds(f2, 40, { powerQuota: 42 });
  assert.ok(f.overloadSeconds >= 39.9);
  assert.equal(f2.overloadSeconds, 0);
  assert.ok((f.delivered.core || 0) <= f2.delivered.core, '超载不应比满电产出更多');
  assert.ok(f.overloadSeconds > 0);
});

test('错误物料会堵带；缺料的冷媒站不会凭空产出', () => {
  const f = createFactoryState(); resetShiftMetrics(f);
  placeMachine(f, 'icewell', 0, 1);
  placeMachine(f, 'mixer', 4, 3); // 需要氘浆 + 氦-3，不收冰晶
  placeBelt(f, 1, 1, 0); placeBelt(f, 2, 1, 0); placeBelt(f, 3, 1, 1);
  placeBelt(f, 3, 2, 1); placeBelt(f, 3, 3, 0);
  tickSeconds(f, 22, { powerQuota: 30 });
  assert.equal(f.delivered.coolant, 0);
  assert.equal(f.delivered.core, 0);
  const blocked = cellAt(f, 3, 3).belt.item;
  assert.equal(blocked?.type, 'ice', '冰晶应被挡在冷媒站前');
  assert.ok(blocked.p >= 1 - 1e-9);
  assert.deepEqual(cellAt(f, 4, 3).machine.input, {}, '错误物料不会进入冷媒站输入');
  // 完整线上冷媒站接到正确的两种料才会开工
  const f2 = createFactoryState(); resetShiftMetrics(f2);
  buildLine(f2);
  tickSeconds(f2, 10, { powerQuota: 42 });
  const m = cellAt(f2, 11, 6).machine;
  assert.ok((m.input.deut || 0) >= 1 && (m.input.he3 || 0) >= 1, '冷媒站应收到氘浆与氦-3');
  assert.ok((m.progress || 0) >= 0);
});

test('拆除会损失机器内物料并如实记录；拆除后地面可重建', () => {
  const f = createFactoryState(); resetShiftMetrics(f);
  placeMachine(f, 'cracker', 2, 3);
  const m = cellAt(f, 2, 3).machine;
  m.input = { ice: 5 }; m.out = { type: 'deut', count: 2 }; m.outCount = 2;
  const r = removeAt(f, 2, 3);
  assert.equal(r.lost, 7);
  assert.equal(r.refund, 14);
  assert.equal(cellAt(f, 2, 3).machine, null);
  assert.equal(placeMachine(f, 'arc', 2, 3).ok, true);
});

test('存档往返：clone → validate 通过，tick 状态保留', () => {
  const f = createFactoryState(); resetShiftMetrics(f);
  buildLine(f);
  tickSeconds(f, 12, { powerQuota: 42 });
  const snap = cloneFactoryState(f);
  assert.deepEqual(validateFactoryState(snap), []);
  assert.equal(snap.cells.length, 117);
  const beforeDelivered = { ...snap.delivered };
  const beforeElapsed = snap.elapsed;
  tickSeconds(snap, 5, { powerQuota: 42 });
  assert.ok(snap.elapsed > beforeElapsed);
  assert.ok(Object.values(snap.delivered).reduce((a, b) => a + b, 0) >= Object.values(beforeDelivered).reduce((a, b) => a + b, 0));
  assert.deepEqual(validateFactoryState({ ...snap, cells: snap.cells.slice(0, 3) }).length > 0, true);
  assert.equal(validateFactoryState(null)[0], 'factory 不是对象');
});

test('未接出料带时机器会停，不会凭空入闸', () => {
  const f = createFactoryState(); resetShiftMetrics(f);
  placeMachine(f, 'icewell', 0, 1);
  tickSeconds(f, 15, { powerQuota: 30 });
  assert.equal(f.delivered.ice, 0);
  assert.equal(cellAt(f, 0, 1).machine.out?.count, 4, '出料口应堆满 4 件后停止');
  assert.ok(cellAt(f, 0, 1).machine.progress < 1e-9);
});

test('班次订单所需的十班物料组合在表内', () => {
  const allowed = new Set(ITEM_ORDER);
  for (const s of SHIFTS) {
    for (const line of s.order) {
      assert.ok(allowed.has(line.item), `${s.id} 未知物料 ${line.item}`);
      assert.ok(Number.isInteger(line.qty) && line.qty > 0);
    }
    assert.ok(s.duration >= 150 && s.duration <= 260);
  }
});
