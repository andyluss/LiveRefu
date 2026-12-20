// 纯函数 / 可变状态式流水线模拟：格子、设备、传送带、物料与出货闸。
// 不依赖 DOM / Three.js，可在 Node 与浏览器里直接运行。
import {
  DIRS, TILE, ITEMS, ITEM_ORDER, MACHINES, LAYOUT,
  BELT_SPEED, INPUT_CAP, OUTPUT_CAP, BASE_POWER_QUOTA, OVERLOAD_MIN_EFFICIENCY,
  DEMOLISH_REFUND_RATE,
} from './constants.js';

const SUBSTEP = 0.05;
const DIR_COUNT = DIRS.length;

export function cellIndex(f, x, y) {
  return y * f.cols + x;
}

export function inBounds(f, x, y) {
  return Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < f.cols && y < f.rows;
}

export function cellAt(f, x, y) {
  if (!inBounds(f, x, y)) return null;
  return f.cells[y * f.cols + x] || null;
}

export function getMachine(f, x, y) {
  return cellAt(f, x, y)?.machine || null;
}

export function getBelt(f, x, y) {
  return cellAt(f, x, y)?.belt || null;
}

function emptyDelivered() {
  const d = {};
  for (const id of ITEM_ORDER) d[id] = 0;
  return d;
}

/** 新建一个干净的 13×9 车间。 */
export function createFactoryState(layout = LAYOUT) {
  const { cols, rows } = layout;
  const nodeMap = new Map(layout.nodes.map((n) => [`${n.x},${n.y}`, n.kind]));
  const cells = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      let kind = TILE.GROUND;
      if (layout.dock && layout.dock.x === x && layout.dock.y === y) kind = TILE.DOCK;
      else if (nodeMap.has(`${x},${y}`)) kind = nodeMap.get(`${x},${y}`);
      cells.push({ x, y, kind, machine: null, belt: null });
    }
  }
  return {
    version: 1,
    cols, rows, cells,
    nextId: 1, nextUid: 1,
    delivered: emptyDelivered(),
    elapsed: 0,
    overloadSeconds: 0,
    buildCount: 0,
    demolishCount: 0,
    peakInstalledPower: 0,
  };
}

export function resetShiftMetrics(f) {
  f.delivered = emptyDelivered();
  f.elapsed = 0;
  f.overloadSeconds = 0;
  f.buildCount = 0;
  f.demolishCount = 0;
  f.peakInstalledPower = installedPower(f);
  return f;
}

export function installedPower(f) {
  let p = 0;
  for (const cell of f.cells) {
    if (cell.machine) p += MACHINES[cell.machine.type]?.power || 0;
  }
  return p;
}

export function machineCount(f) {
  let n = 0;
  for (const c of f.cells) if (c.machine) n++;
  return n;
}

export function beltCount(f) {
  let n = 0;
  for (const c of f.cells) if (c.belt) n++;
  return n;
}

export function refundFor(type) {
  return Math.floor((MACHINES[type]?.cost || 0) * DEMOLISH_REFUND_RATE);
}

/** 检查能否在某格安装某设备（不检查现金）。 */
export function canPlaceMachine(f, type, x, y) {
  const def = MACHINES[type];
  if (!def || type === 'belt') return { ok: false, reason: '没有这种设备' };
  if (!inBounds(f, x, y)) return { ok: false, reason: '超出车间主跨' };
  const cell = cellAt(f, x, y);
  if (!cell) return { ok: false, reason: '超出车间主跨' };
  if (cell.machine) return { ok: false, reason: '这一格已经有设备了' };
  if (cell.belt) return { ok: false, reason: '这一格铺着传送带，先拆掉' };
  if (def.node) {
    const want = { ice: TILE.ICE, sand: TILE.SAND, gas: TILE.GAS }[def.node];
    if (cell.kind === TILE.DOCK) return { ok: false, reason: '出货闸不能被占用' };
    if (cell.kind !== want) {
      const map = { ice: '冰晶矿点', sand: '铁砂矿点', gas: '氦气矿点' };
      return { ok: false, reason: `${def.name}只能建在${map[def.node]}` };
    }
    return { ok: true, reason: '' };
  }
  if (cell.kind === TILE.DOCK) return { ok: false, reason: '出货闸不能被占用' };
  if (cell.kind !== TILE.GROUND) return { ok: false, reason: '矿点要留给对应的采集设备' };
  return { ok: true, reason: '' };
}

/** 安装设备；调用方负责检查并扣除 cash（用返回的 cost）。 */
export function placeMachine(f, type, x, y) {
  const check = canPlaceMachine(f, type, x, y);
  if (!check.ok) return { ...check, cost: 0 };
  const def = MACHINES[type];
  const cell = cellAt(f, x, y);
  const machine = {
    id: `m${f.nextId++}`,
    type, x, y,
    input: {},
    out: null,
    outCount: 0,
    progress: 0,
  };
  cell.machine = machine;
  f.buildCount++;
  return { ok: true, cost: def.cost, machine, reason: '' };
}

/** 检查能否铺带（不检查现金）。已有带则只改方向，免费。 */
export function canPlaceBelt(f, x, y, dir) {
  if (!Number.isInteger(dir) || dir < 0 || dir >= DIR_COUNT) return { ok: false, reason: '方向不对' };
  if (!inBounds(f, x, y)) return { ok: false, reason: '超出车间主跨' };
  const cell = cellAt(f, x, y);
  if (!cell) return { ok: false, reason: '超出车间主跨' };
  if (cell.machine) return { ok: false, reason: '这一格有设备' };
  if (cell.kind !== TILE.GROUND) {
    if (cell.kind === TILE.DOCK) return { ok: false, reason: '这是出货闸' };
    return { ok: false, reason: '矿点上不能铺带' };
  }
  return { ok: true, reason: '', existing: !!cell.belt };
}

/** 铺 / 转向一格传送带。 */
export function placeBelt(f, x, y, dir) {
  const check = canPlaceBelt(f, x, y, dir);
  if (!check.ok) return { ...check, cost: 0 };
  const cell = cellAt(f, x, y);
  if (cell.belt) {
    cell.belt.dir = dir;
    return { ok: true, cost: 0, updated: true, belt: cell.belt, reason: '' };
  }
  cell.belt = { dir, item: null };
  f.buildCount++;
  return { ok: true, cost: 1, updated: false, belt: cell.belt, reason: '' };
}

/** 拆除设备或传送带。返回实际返还焦钞与被清掉的料。 */
export function removeAt(f, x, y) {
  if (!inBounds(f, x, y)) return { ok: false, reason: '超出车间主跨', refund: 0 };
  const cell = cellAt(f, x, y);
  if (cell.machine) {
    const m = cell.machine;
    const def = MACHINES[m.type];
    let lost = 0;
    for (const n of Object.values(m.input || {})) lost += n;
    lost += m.out?.count || 0;
    const refund = refundFor(m.type);
    cell.machine = null;
    f.demolishCount++;
    return { ok: true, refund, removed: 'machine', type: m.type, name: def.name, lost, reason: '' };
  }
  if (cell.belt) {
    const lost = cell.belt.item ? 1 : 0;
    cell.belt = null;
    f.demolishCount++;
    return { ok: true, refund: 0, removed: 'belt', type: 'belt', name: '传送带', lost, reason: '' };
  }
  return { ok: false, reason: '这一格没有可拆的东西', refund: 0 };
}

/** 把一格带子的箭头转向（不新建）。 */
export function rotateBelt(f, x, y, delta = 1) {
  const cell = cellAt(f, x, y);
  if (!cell?.belt) return false;
  cell.belt.dir = (cell.belt.dir + delta + DIR_COUNT) % DIR_COUNT;
  return true;
}

// ── 内部流转 ────────────────────────────────────────────────────────────

function deliverToDock(f, item) {
  if (!(item.type in f.delivered)) f.delivered[item.type] = 0;
  f.delivered[item.type]++;
}

function acceptsInput(machine, itemType) {
  const def = MACHINES[machine.type];
  if (!def?.input || !(itemType in def.input)) return false;
  return (machine.input[itemType] || 0) < INPUT_CAP;
}

function acceptMachineInput(machine, itemType) {
  if (!acceptsInput(machine, itemType)) return false;
  machine.input[itemType] = (machine.input[itemType] || 0) + 1;
  return true;
}

function hasInputs(machine) {
  const def = MACHINES[machine.type];
  if (!def) return false;
  if (!def.input || Object.keys(def.input).length === 0) return true;
  for (const [k, need] of Object.entries(def.input)) {
    if ((machine.input[k] || 0) < need) return false;
  }
  return true;
}

function consumeInputs(machine) {
  const def = MACHINES[machine.type];
  if (!def?.input) return;
  for (const [k, need] of Object.entries(def.input)) {
    machine.input[k] -= need;
    if (machine.input[k] <= 0) delete machine.input[k];
  }
}

function addOutput(machine) {
  const def = MACHINES[machine.type];
  if (!machine.out) machine.out = { type: def.output, count: 0 };
  machine.out.count++;
  machine.outCount = machine.out.count;
}

function tryMoveFrom(f, cell, visited) {
  const belt = cell.belt;
  if (!belt || !belt.item || belt.item.p < 1) return false;
  const d = DIRS[belt.dir];
  const dest = cellAt(f, cell.x + d.x, cell.y + d.y);
  if (!dest) return false;
  if (dest.kind === TILE.DOCK) {
    deliverToDock(f, belt.item);
    belt.item = null;
    return true;
  }
  if (dest.machine) {
    if (acceptMachineInput(dest.machine, belt.item.type)) {
      belt.item = null;
      return true;
    }
    return false;
  }
  if (dest.belt) {
    const db = dest.belt;
    if (!db.item) {
      const moving = belt.item;
      moving.p = 0;
      db.item = moving;
      belt.item = null;
      return true;
    }
    const di = cellIndex(f, dest.x, dest.y);
    if (db.item.p >= 1 && !visited.has(di)) {
      visited.add(di);
      if (tryMoveFrom(f, dest, visited) && !db.item) {
        const moving = belt.item;
        moving.p = 0;
        db.item = moving;
        belt.item = null;
        return true;
      }
    }
  }
  return false;
}

/**
 * 机器向相邻的空传送带吐出 1 件产物。
 * 只要求那条带的箭头不指回这台机器：从机器旁起手、带着拐弯铺的带也能接料，
 * 这比“必须直着离开机器”更符合直觉，也更好铺。
 */
function tryPushOutput(f, machine) {
  if (!machine.out || machine.out.count <= 0) return false;
  for (let di = 0; di < DIR_COUNT; di++) {
    const d = DIRS[di];
    const c = cellAt(f, machine.x + d.x, machine.y + d.y);
    if (!c || !c.belt) continue;
    const bd = DIRS[c.belt.dir];
    const backIntoMachine = c.x + bd.x === machine.x && c.y + bd.y === machine.y;
    if (backIntoMachine) continue; // 这条带是给机器送料的
    if (c.belt.item) continue;
    c.belt.item = { uid: `u${f.nextUid++}`, type: machine.out.type, p: 0 };
    machine.out.count--;
    machine.outCount = machine.out.count;
    if (machine.out.count <= 0) machine.out = null;
    return true;
  }
  return false;
}

function stepFactory(f, dt, opts) {
  const speedMul = Number.isFinite(opts.speedMul) ? Math.max(0.2, opts.speedMul) : 1;
  const quota = Math.max(0, Number.isFinite(opts.powerQuota) ? opts.powerQuota : BASE_POWER_QUOTA);
  const installed = installedPower(f);
  const efficiency = installed > quota ? Math.max(OVERLOAD_MIN_EFFICIENCY, quota / Math.max(1, installed)) : 1;
  const overloaded = installed > quota;
  if (overloaded) f.overloadSeconds += dt;
  if (installed > f.peakInstalledPower) f.peakInstalledPower = installed;
  const macSpeed = speedMul * efficiency;

  // 1) 传送带前进
  for (const cell of f.cells) {
    const belt = cell.belt;
    if (belt?.item && belt.item.p < 1) {
      belt.item.p = Math.min(1, belt.item.p + dt * BELT_SPEED);
    }
  }
  // 2) 到头的带子把料送进下一格 / 设备 / 出货闸
  for (const cell of f.cells) {
    if (cell.belt?.item && cell.belt.item.p >= 1) {
      tryMoveFrom(f, cell, new Set([cellIndex(f, cell.x, cell.y)]));
    }
  }
  // 3) 机器加工
  for (const cell of f.cells) {
    const m = cell.machine;
    if (!m) continue;
    const def = MACHINES[m.type];
    if (!def) continue;
    if (m.out && m.out.count >= OUTPUT_CAP) continue; // 出料口堵了
    if (!hasInputs(m)) continue; // 等料
    m.progress += (dt / def.cycle) * macSpeed;
    while (m.progress >= 1) {
      if (!hasInputs(m) || (m.out && m.out.count >= OUTPUT_CAP)) break;
      m.progress -= 1;
      consumeInputs(m);
      addOutput(m);
    }
    if (m.out && m.out.count >= OUTPUT_CAP) m.progress = Math.min(m.progress, 0.999);
  }
  // 4) 机器把成品吐到离开它的带上
  for (const cell of f.cells) {
    if (cell.machine?.out?.count > 0) tryPushOutput(f, cell.machine);
  }
  return { installed, quota, efficiency, overloaded, macSpeed };
}

/**
 * 推进车间模拟。dt 秒；内部自动切 ≤0.05s 子步，防高速下带子穿模。
 * opts.powerQuota 不含基础负荷；设备功率见 installedPower()。
 */
export function tickFactory(f, dt, opts = {}) {
  if (!(dt > 0) || !Number.isFinite(dt)) return { installed: installedPower(f), quota: opts.powerQuota ?? BASE_POWER_QUOTA, efficiency: 1, overloaded: false };
  const total = Math.min(dt, 30);
  f.elapsed += total;
  let remaining = total;
  let last = null;
  while (remaining > 1e-9) {
    const step = Math.min(SUBSTEP, remaining);
    last = stepFactory(f, step, opts);
    remaining -= step;
  }
  return last;
}

/** 把当前装机功率换算成 HUD 上的超载系数（仅用于显示，不推进）。 */
export function previewEfficiency(f, powerQuota) {
  const installed = installedPower(f);
  if (!(installed > powerQuota) || powerQuota <= 0) return { installed, efficiency: installed > powerQuota ? OVERLOAD_MIN_EFFICIENCY : 1, overloaded: installed > powerQuota };
  return { installed, efficiency: Math.max(OVERLOAD_MIN_EFFICIENCY, powerQuota / installed), overloaded: true };
}

/** 给 UI 用的快照摘要（不修改）。 */
export function factorySummary(f) {
  let working = 0, waiting = 0, blocked = 0;
  for (const c of f.cells) {
    if (!c.machine) continue;
    const m = c.machine;
    if (m.out && m.out.count >= OUTPUT_CAP) blocked++;
    else if (!hasInputs(m)) waiting++;
    else working++;
  }
  return {
    machines: machineCount(f), belts: beltCount(f), installedPower: installedPower(f),
    working, waiting, blocked, delivered: { ...f.delivered }, elapsed: f.elapsed,
    overloadSeconds: f.overloadSeconds,
  };
}

// ── 存档校验 ─────────────────────────────────────────────────────────────

const VALID_KINDS = new Set(Object.values(TILE));
const VALID_ITEMS = new Set(ITEM_ORDER);

export function validateFactoryState(f) {
  const errs = [];
  if (!f || typeof f !== 'object') return ['factory 不是对象'];
  if (f.version !== 1) errs.push('factory.version 应为 1');
  if (f.cols !== LAYOUT.cols || f.rows !== LAYOUT.rows) errs.push('factory 尺寸不符');
  if (!Array.isArray(f.cells) || f.cells.length !== f.cols * f.rows) return [...errs, 'factory.cells 不完整'];
  for (let i = 0; i < f.cells.length; i++) {
    const c = f.cells[i];
    if (!c || c.x !== i % f.cols || c.y !== Math.floor(i / f.cols)) { errs.push(`cell ${i} 坐标不符`); break; }
    if (!VALID_KINDS.has(c.kind)) { errs.push(`cell ${i} kind 非法`); break; }
    if (c.machine) {
      const def = MACHINES[c.machine.type];
      if (!def || def.id === 'belt') { errs.push(`cell ${i} machine 非法`); break; }
      if (!Number.isFinite(c.machine.progress)) { errs.push(`cell ${i} progress 非法`); break; }
      if (c.machine.out && !VALID_ITEMS.has(c.machine.out.type)) { errs.push(`cell ${i} out 非法`); break; }
    }
    if (c.belt) {
      if (!Number.isInteger(c.belt.dir) || c.belt.dir < 0 || c.belt.dir > 3) { errs.push(`cell ${i} belt.dir 非法`); break; }
      if (c.belt.item && (!VALID_ITEMS.has(c.belt.item.type) || !Number.isFinite(c.belt.item.p))) { errs.push(`cell ${i} belt.item 非法`); break; }
    }
  }
  if (errs.length) return errs;
  if (!f.delivered || typeof f.delivered !== 'object') errs.push('delivered 缺失');
  if (!Number.isFinite(f.elapsed) || f.elapsed < 0) errs.push('elapsed 非法');
  return errs;
}

/** 只保留快照需要的数据（也充当深拷贝）。 */
export function cloneFactoryState(f) {
  return JSON.parse(JSON.stringify(f));
}
