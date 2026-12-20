// 六边格数学：odd-r offset 坐标 (c, r)，点顶 hex；世界坐标 x 向右、z 向下。
// 地图 14×10；场景与模拟共用这一份换算，保证 raycast 与寻路一致。

export const SQRT3 = Math.sqrt(3);

const DIRS_AXIAL = [
  [1, 0], [1, -1], [0, -1],
  [-1, 0], [-1, 1], [0, 1],
];

export function offsetToAxial(c, r) {
  return { q: c - (r - (r & 1)) / 2, r };
}

export function axialToOffset(q, r) {
  return { c: q + (r - (r & 1)) / 2, r };
}

export function key(c, r) { return `${c},${r}`; }
export function parseKey(k) {
  const [c, r] = String(k).split(',').map(Number);
  return { c, r };
}

export function inBounds(c, r, cols, rows) {
  return c >= 0 && r >= 0 && c < cols && r < rows;
}

export function hexDistance(a, b) {
  const A = offsetToAxial(a.c, a.r);
  const B = offsetToAxial(b.c, b.r);
  const dx = A.q - B.q;
  const dz = A.r - B.r;
  const dy = -dx - dz;
  return Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dz));
}

export function hexNeighbors(c, r) {
  const a = offsetToAxial(c, r);
  return DIRS_AXIAL.map(([dq, dr]) => axialToOffset(a.q + dq, a.r + dr));
}

export function hexesInRange(center, radius) {
  const a = offsetToAxial(center.c, center.r);
  const out = [];
  for (let dq = -radius; dq <= radius; dq++) {
    for (let dr = Math.max(-radius, -dq - radius); dr <= Math.min(radius, -dq + radius); dr++) {
      const off = axialToOffset(a.q + dq, a.r + dr);
      if (inBounds(off.c, off.r, 99, 99)) out.push(off);
    }
  }
  return out;
}

// 地图中心：让 14×10 的棋盘大致以原点为中心。场景与模拟统一调用。
export function makeProjection(map) {
  const { cols, rows, hexSize = 1 } = map;
  const cx = (cols - 1) / 2 + 0.25;
  const cz = (rows - 1) / 2;
  return {
    cx, cz, s: hexSize,
    toWorld(c, r) {
      return {
        x: hexSize * SQRT3 * (c + 0.5 * (r & 1) - cx),
        z: hexSize * 1.5 * (r - cz),
      };
    },
    toHex(x, z) {
      const rf = z / (hexSize * 1.5) + cz;
      const r0 = Math.round(rf);
      let best = null;
      let bestD = Infinity;
      // 暴力扫附近三行即可覆盖所有可能（地图小，稳妥优先）。
      for (let r = Math.max(0, r0 - 2); r <= Math.min(rows - 1, r0 + 2); r++) {
        const cf = x / (hexSize * SQRT3) + cx - 0.5 * (r & 1);
        const c0 = Math.round(cf);
        for (let c = Math.max(0, c0 - 2); c <= Math.min(cols - 1, c0 + 2); c++) {
          const w = this.toWorld(c, r);
          const d = (w.x - x) ** 2 + (w.z - z) ** 2;
          if (d < bestD) { bestD = d; best = { c, r }; }
        }
      }
      // 离所有格心都太远（棋盘外）时返回 null，交给调用方判断。
      if (best && bestD > (hexSize * 0.86) ** 2) return null;
      return best;
    },
  };
}

export function isPassable(map, c, r) {
  if (!inBounds(c, r, map.cols, map.rows)) return false;
  const t = map.terrain[r]?.[c];
  return t !== 'r' && t !== 'w';
}

/**
 * A* 寻路。返回不含起点的路径 [{c,r}, ...]；不可达返回 null。
 * blocked(c,r) 用于建筑/据点占位；start 自己永远允许离开。
 */
export function findPath(map, start, goal, blocked = () => false) {
  if (!inBounds(goal.c, goal.r, map.cols, map.rows)) return null;
  if (start.c === goal.c && start.r === goal.r) return [];
  const W = map.cols;
  const idx = (c, r) => r * W + c;
  const open = [{ ...start, g: 0, f: hexDistance(start, goal) }];
  const came = new Map();
  const gScore = new Map([[idx(start.c, start.r), 0]]);
  const closed = new Set();
  while (open.length) {
    let bi = 0;
    for (let i = 1; i < open.length; i++) if (open[i].f < open[bi].f) bi = i;
    const cur = open.splice(bi, 1)[0];
    const ck = idx(cur.c, cur.r);
    if (closed.has(ck)) continue;
    closed.add(ck);
    if (cur.c === goal.c && cur.r === goal.r) {
      const path = [];
      let k = ck;
      while (came.has(k)) {
        path.push({ c: k % W, r: Math.floor(k / W) });
        k = came.get(k);
      }
      path.reverse();
      return path;
    }
    for (const nb of hexNeighbors(cur.c, cur.r)) {
      if (!inBounds(nb.c, nb.r, map.cols, map.rows)) continue;
      if (!isPassable(map, nb.c, nb.r)) continue;
      const nk = idx(nb.c, nb.r);
      if (closed.has(nk)) continue;
      if (blocked(nb.c, nb.r) && !(nb.c === goal.c && nb.r === goal.r)) continue;
      const tentative = cur.g + 1;
      const prev = gScore.get(nk);
      if (prev === undefined || tentative < prev) {
        came.set(nk, ck);
        gScore.set(nk, tentative);
        open.push({ ...nb, g: tentative, f: tentative + hexDistance(nb, goal) });
      }
    }
  }
  return null;
}

/**
 * 找一条走到「距目标 <= range」的路径。destination 本身可为被占格（建筑/单位）。
 * 若起点已在射程内，返回 []。不可达返回 null。
 */
export function findPathToRange(map, start, target, range, blocked = () => false) {
  if (hexDistance(start, target) <= range) return [];
  // 构造目标集合：所有 passable 且不 blocked、距 target <= range 的格。
  const goals = [];
  for (const h of hexesInRange(target, range)) {
    if (!inBounds(h.c, h.r, map.cols, map.rows)) continue;
    if (!isPassable(map, h.c, h.r)) continue;
    if (blocked(h.c, h.r)) continue;
    goals.push(h);
  }
  if (!goals.length) return null;
  const goalSet = new Set(goals.map((g) => key(g.c, g.r)));
  const W = map.cols;
  const idx = (c, r) => r * W + c;
  const open = [{ ...start, g: 0, f: 0 }];
  const came = new Map();
  const gScore = new Map([[idx(start.c, start.r), 0]]);
  const closed = new Set();
  while (open.length) {
    let bi = 0;
    for (let i = 1; i < open.length; i++) if (open[i].f < open[bi].f) bi = i;
    const cur = open.splice(bi, 1)[0];
    const ck = idx(cur.c, cur.r);
    if (closed.has(ck)) continue;
    closed.add(ck);
    if (goalSet.has(key(cur.c, cur.r))) {
      if (cur.c === start.c && cur.r === start.r) return [];
      const path = [];
      let k = ck;
      while (came.has(k)) {
        path.push({ c: k % W, r: Math.floor(k / W) });
        k = came.get(k);
      }
      path.reverse();
      return path;
    }
    for (const nb of hexNeighbors(cur.c, cur.r)) {
      if (!inBounds(nb.c, nb.r, map.cols, map.rows)) continue;
      if (!isPassable(map, nb.c, nb.r)) continue;
      const nk = idx(nb.c, nb.r);
      if (closed.has(nk)) continue;
      if (blocked(nb.c, nb.r)) continue;
      const tentative = cur.g + 1;
      const prev = gScore.get(nk);
      if (prev === undefined || tentative < prev) {
        came.set(nk, ck);
        gScore.set(nk, tentative);
        const h = Math.max(0, hexDistance(nb, target) - range);
        open.push({ ...nb, g: tentative, f: tentative + h });
      }
    }
  }
  return null;
}

export function reachableHexes(map, start, steps, blocked = () => false) {
  const seen = new Map([[key(start.c, start.r), 0]]);
  const q = [{ ...start, d: 0 }];
  while (q.length) {
    const cur = q.shift();
    if (cur.d >= steps) continue;
    for (const nb of hexNeighbors(cur.c, cur.r)) {
      if (!inBounds(nb.c, nb.r, map.cols, map.rows)) continue;
      if (!isPassable(map, nb.c, nb.r) || blocked(nb.c, nb.r)) continue;
      const k = key(nb.c, nb.r);
      if (!seen.has(k)) { seen.set(k, cur.d + 1); q.push({ ...nb, d: cur.d + 1 }); }
    }
  }
  return seen;
}

export function hexesInLine(a, b) {
  // 供特效/标签使用，不作战斗判定。
  const n = hexDistance(a, b);
  if (n === 0) return [{ ...a }];
  const A = offsetToAxial(a.c, a.r);
  const B = offsetToAxial(b.c, b.r);
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const q = A.q + (B.q - A.q) * t;
    const r = A.r + (B.r - A.r) * t;
    // 立方坐标舍入
    const x = q; const z = r; const y = -x - z;
    let rx = Math.round(x); let ry = Math.round(y); let rz = Math.round(z);
    const dx = Math.abs(rx - x), dy = Math.abs(ry - y), dz = Math.abs(rz - z);
    if (dx > dy && dx > dz) rx = -ry - rz;
    else if (dy > dz) ry = -rx - rz;
    else rz = -rx - ry;
    out.push(axialToOffset(rx, rz));
  }
  return out;
}
