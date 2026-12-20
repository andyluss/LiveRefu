import test from 'node:test';
import assert from 'node:assert/strict';
import { MAP, nodeAt } from '../src/content/map.js';
import {
  key, inBounds, isPassable, hexDistance, hexNeighbors, hexesInRange,
  findPath, findPathToRange, reachableHexes, makeProjection,
} from '../src/sim/hex.js';
import { hexToWorld, worldToHex, HOME_HEX } from '../src/sim/board.js';

test('地图结构：14×10，行宽一致，六个据点与节点落在可通行格且连通', () => {
  assert.equal(MAP.cols, 14);
  assert.equal(MAP.rows, 10);
  assert.equal(MAP.terrain.length, 10);
  for (const row of MAP.terrain) assert.equal(row.length, 14);
  for (const p of [...Object.values(MAP.districts), MAP.home]) {
    assert.ok(isPassable(MAP, p.c, p.r), `据点 ${p.c},${p.r} 应在可通行格`);
  }
  const seen = reachableHexes(MAP, HOME_HEX, 999, () => false);
  for (const d of Object.values(MAP.districts)) assert.ok(seen.has(key(d.c, d.r)), '街区应可达');
  for (const n of MAP.nodes) {
    assert.ok(isPassable(MAP, n.c, n.r), '资源节点应可通行');
    assert.ok(seen.has(key(n.c, n.r)), `节点 ${n.c},${n.r} 应可达`);
  }
  const nodeKeys = new Set();
  for (const n of MAP.nodes) {
    const k = key(n.c, n.r);
    assert.ok(!nodeKeys.has(k), '节点不可重复');
    nodeKeys.add(k);
  }
});

test('六边格距离与邻居：对称、非负、自身为 0', () => {
  const a = { c: 3, r: 6 };
  const b = { c: 9, r: 2 };
  assert.equal(hexDistance(a, a), 0);
  assert.equal(hexDistance(a, b), hexDistance(b, a));
  assert.equal(hexNeighbors(3, 6).length, 6);
  assert.equal(hexDistance(a, { c: 4, r: 6 }), 1);
  assert.equal(hexesInRange(a, 2).length, 19);
});

test('A* 寻路：绕开冰脊与建筑，目标被占时仍能到相邻格', () => {
  const blockedSet = new Set([key(4, 4)]);
  const res = findPath(MAP, { c: 4, r: 7 }, { c: 3, r: 3 }, (c, r) => blockedSet.has(key(c, r)));
  assert.ok(res && res.length > 0);
  assert.ok(!res.some((h) => h.c === 4 && h.r === 4), '不应经过被占格');
  assert.deepEqual(res.at(-1), { c: 3, r: 3 });

  const p2 = findPathToRange(MAP, { c: 3, r: 6 }, { c: 7, r: 8 }, 2, () => false);
  assert.ok(p2);
  assert.ok(hexDistance(p2.at(-1), { c: 7, r: 8 }) <= 2, '应停在射程内');
  assert.deepEqual(findPath(MAP, { c: 3, r: 6 }, { c: 3, r: 6 }), []);
});

test('六边格投影：hexToWorld / worldToHex 可逆', () => {
  for (const [c, r] of [[0, 0], [3, 6], [13, 9], [7, 4], [11, 7]]) {
    const w = hexToWorld(c, r);
    const back = worldToHex(w.x, w.z);
    assert.deepEqual(back, { c, r }, `roundtrip ${c},${r}`);
  }
  const proj = makeProjection(MAP);
  assert.equal(proj.toWorld(3, 6).x, hexToWorld(3, 6).x);
});

test('不可通行格拒绝寻路；地图外返回 null', () => {
  const blockedAll = () => true;
  assert.equal(findPathToRange(MAP, { c: 3, r: 6 }, { c: 7, r: 8 }, 1, blockedAll), null);
  assert.equal(findPath(MAP, { c: 3, r: 6 }, { c: 99, r: 99 }, () => false), null);
  assert.equal(inBounds(-1, 0, 14, 10), false);
  assert.equal(isPassable(MAP, 0, 0), false, '冰脊不可通行');
});
