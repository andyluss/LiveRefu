// 棋盘投影的唯一入口：模拟、3D 场景、小地图与 UI 都从这里取坐标。

import { MAP, tileAt, nodeAt, landmarkAt } from '../content/map.js';
import { makeProjection, key, parseKey, inBounds, isPassable } from './hex.js';

export const PROJECTION = makeProjection(MAP);

export function hexToWorld(c, r) {
  return PROJECTION.toWorld(c, r);
}

export function worldToHex(x, z) {
  return PROJECTION.toHex(x, z);
}

export function hexCenter(c, r) {
  const w = hexToWorld(c, r);
  return { x: w.x, z: w.z };
}

export { MAP, tileAt, nodeAt, landmarkAt, key, parseKey, inBounds, isPassable };

export const MAP_CENTER = { c: 6, r: 5 };
export const HOME_HEX = { c: MAP.home.c, r: MAP.home.r };
export const CONTESTED_IDS = ['deepwell', 'auditpost', 'falconpost', 'nightstreet', 'machineyard'];
