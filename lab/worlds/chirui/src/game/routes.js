// 赤蕤 · 野潮 —— 三条 3D 潮路的数据（纯数据 + 小工具，不依赖 Three.js）
// 坐标约定：起点在 +Z，路线大体向 -Z 延伸；y 是脚底可站立的平台顶面高度。
// 平台：shape 'box'（rot 绕 Y，w 沿本地 X，d 沿本地 Z）或 'disc'（半径 r）。
// 正常步伐约可跨 6.4–7.2 米（见 controller 的 PHYS）；平台间距据此设计，跳跃落在下一块平台中央附近。

const box = (id, kind, x, z, y, w, d, rot = 0, extra = {}) => ({ id, shape: 'box', kind, x, z, y, w, d, rot, ...extra });
const disc = (id, kind, x, z, y, r, extra = {}) => ({ id, shape: 'disc', kind, x, z, y, r, ...extra });

export const ROUTE_INFO = {
  canopy: {
    id: 'canopy', name: '绛冠线', en: 'VERMILION CROWN', index: '壹',
    tagline: '从风驿的树冠，一直跑到育树台的门前。',
    place: '育树台', color: '#ff6b5d', sky: '金霞', icon: 'leaf',
    time: '初汛 · 金霞', weather: '金霞', desc: '红紫巨树与悬空根桥，在灯果之间往上跑。过了育树台前的那道老树干，才算进了门。',
  },
  salt: {
    id: 'salt', name: '盐镜线', en: 'SALT MIRROR RISE', index: '贰',
    tagline: '跨过盐阶、风帆与潮眼井，跑到渡巢的吊脚廊。',
    place: '渡巢', color: '#ffc56e', sky: '镜风', icon: 'wind',
    time: '镜风 · 落日', weather: '镜风', desc: '夕阳把盐镜坂照成碎金。踩亮弹力烛苞，借一根悬藤荡过潮眼井，别让盐风把你吹偏。',
  },
  drowned: {
    id: 'drowned', name: '沉湾线', en: 'THE DROWNED BAY', index: '叁',
    tagline: '沿长庚号的旧船骨，穿过退潮后的镜滩，抵达望乡所。',
    place: '望乡所', color: '#55d8c4', sky: '暮潮', icon: 'wave',
    time: '赤雾 · 暮潮', weather: '赤雾', desc: '暮色里的半沉船骨与青蓝荧光。贴着锈蚀的船腹壁走，从高桅滑进镜滩。',
  },
};

// ————————————————————————————————————————————————
// 壹 · 绛冠线（教学线：跑 / 跃 / 二段 / 壁走 / 滑翔）
// ————————————————————————————————————————————————
const canopy = {
  id: 'canopy',
  spawn: { x: 0, z: 21.2, y: 9.0 },
  killY: -1.0,
  waterY: -5.0,
  centerline: [
    { x: 0, z: 21 }, { x: 0.6, z: 7.0 }, { x: -2.0, z: -1.2 }, { x: -4.0, z: -9.6 }, { x: -6.0, z: -18.0 },
    { x: -8.8, z: -26.0 }, { x: -11.2, z: -34.6 }, { x: -8.6, z: -43.2 }, { x: -3.4, z: -50.8 },
    { x: 1.4, z: -58.6 }, { x: 6.2, z: -67.4 }, { x: 8.8, z: -77.0 }, { x: 8.8, z: -84.6 },
    { x: 10.2, z: -89.5 }, { x: 10.2, z: -96.0 }, { x: 9.7, z: -100.3 }, { x: 8.0, z: -102.5 }, { x: 7.5, z: -104.0 },
    { x: 3.2, z: -110.2 }, { x: -0.4, z: -118.6 }, { x: 3.2, z: -125.6 },
  ],
  platforms: [
    box('c0', 'moss', 0, 18, 9.0, 10, 10),
    disc('c1', 'leaf', 0.6, 7.0, 9.5, 2.6),
    disc('c2', 'root', -2.0, -1.2, 10.3, 2.4),
    disc('c3', 'root', -4.0, -9.6, 11.2, 2.4),
    box('c4', 'root', -6.0, -18.0, 12.0, 3.6, 7.5, 0.12),
    disc('c5', 'moss', -8.8, -26.0, 13.0, 2.7),
    disc('c6', 'leaf', -11.2, -34.6, 14.0, 2.4),
    disc('c7', 'root', -8.6, -43.2, 15.0, 2.4),
    disc('c8', 'leaf', -3.4, -50.8, 16.0, 2.4),
    disc('c9', 'root', 1.4, -58.6, 17.0, 2.4),
    disc('c10', 'leaf', 6.2, -67.4, 17.8, 2.4),
    disc('c10b', 'moss', 11.2, -70.8, 19.0, 1.7, { optional: true }),
    disc('c11', 'root', 8.8, -77.0, 18.4, 2.4),
    box('c12', 'root', 8.8, -84.6, 18.8, 4.0, 6.8, 0),
    disc('c12b', 'moss', 8.6, -95.0, 15.4, 3.2, { optional: true, safety: true }),
    box('c13', 'root', 7.5, -104.0, 19.6, 7.6, 7.6, 0),
    disc('c14', 'leaf', 3.2, -110.2, 20.0, 2.6),
    disc('c15', 'root', -0.4, -118.6, 20.6, 2.4),
    box('c16', 'moss', 3.2, -125.6, 20.8, 9.0, 9.0, 0),
  ],
  walls: [
    { id: 'c_wall', ax: 10.9, az: -86.5, bx: 10.9, bz: -100.5, nx: -1, nz: 0, yMin: 17.0, yMax: 27.5, kind: 'trunk' },
  ],
  anchors: [
    { id: 'c_anchor', x: 8.4, y: 23.8, z: -72.6, optional: true },
  ],
  springs: [
    { id: 'c_spring', x: 8.6, z: -95.8, y: 15.4, r: 1.7, power: 17.2, optional: true },
  ],
  checkpoints: [
    { id: 'cp1', index: 0, x: -8.8, y: 13.0, z: -26.0, spawn: { x: -8.8, y: 13.0, z: -26.0 }, label: '根桥驿', radius: 3.0 },
    { id: 'cp2', index: 1, x: 8.8, y: 18.8, z: -84.6, spawn: { x: 8.8, y: 18.8, z: -84.0 }, label: '老干下', radius: 3.2 },
    { id: 'cp3', index: 2, x: 7.5, y: 19.6, z: -104.0, spawn: { x: 7.6, y: 19.6, z: -103.4 }, label: '育树台门', radius: 3.6 },
  ],
  finish: { x: 3.2, y: 20.8, z: -126.6, radius: 3.9, label: '育树台' },
  dew: [
    { id: 'c_dew1', x: 0.6, y: 12.5, z: 7.0 },
    { id: 'c_dew2', x: -6.0, y: 14.7, z: -18.0 },
    { id: 'c_dew3', x: -8.6, y: 17.8, z: -43.2 },
    { id: 'c_dew4', x: 6.2, y: 20.7, z: -67.4 },
    { id: 'c_dew5', x: 3.2, y: 22.9, z: -110.2 },
  ],
  echo: { id: 'echo_canopy', x: 11.2, y: 21.2, z: -70.8 },
  landmark: { start: '风驿 · 听树台', finish: '育树台' },
};

// ————————————————————————————————————————————————
// 贰 · 盐镜线（烛苞弹跃 / 悬藤摆荡 / 盐镜落日）
// ————————————————————————————————————————————————
const salt = {
  id: 'salt',
  spawn: { x: 0, z: 21.2, y: 10.0 },
  killY: -0.2,
  waterY: -5.0,
  centerline: [
    { x: 0, z: 21 }, { x: 1.0, z: 6.6 }, { x: -2.2, z: -2.0 }, { x: -5.2, z: -11.4 }, { x: -7.6, z: -20.0 },
    { x: -8.2, z: -28.2 }, { x: -8.0, z: -29.4 }, { x: -6.8, z: -34.0 }, { x: -5.0, z: -41.0 },
    { x: -9.0, z: -50.5 }, { x: -7.0, z: -59.6 }, { x: -2.0, z: -67.0 }, { x: 3.4, z: -75.0 },
    { x: 7.6, z: -83.2 }, { x: 9.0, z: -91.0 }, { x: 8.5, z: -96.0 }, { x: 8.3, z: -101.0 },
    { x: 8.4, z: -106.0 }, { x: 8.4, z: -109.0 }, { x: 4.6, z: -118.0 }, { x: 0.8, z: -125.8 },
    { x: 4.0, z: -134.2 },
  ],
  platforms: [
    box('s0', 'salt', 0, 18, 10.0, 10, 10),
    disc('s1', 'salt', 1.0, 6.6, 10.2, 2.6),
    disc('s2', 'salt', -2.2, -2.0, 11.0, 2.4),
    box('s3', 'salt', -5.2, -11.4, 12.0, 3.8, 7.5, 0.14),
    disc('s4', 'salt', -7.6, -20.0, 13.0, 2.4),
    disc('s5', 'salt', -8.2, -28.2, 13.8, 3.0),
    disc('s6', 'salt', -5.0, -41.0, 17.6, 3.6),
    disc('s7', 'salt', -9.0, -50.5, 18.6, 2.6),
    disc('s8', 'salt', -7.0, -59.6, 19.6, 2.4),
    disc('s8b', 'salt', -2.6, -59.8, 21.0, 1.7, { optional: true }),
    disc('s9', 'salt', -2.0, -67.0, 20.2, 2.4),
    disc('s10', 'salt', 3.4, -75.0, 20.8, 2.4),
    disc('s11', 'salt', 7.6, -83.2, 21.2, 2.4),
    box('s12', 'salt', 9.0, -91.0, 21.6, 4.2, 7.0, 0.08),
    disc('s12b', 'salt', 8.0, -99.8, 17.8, 2.2, { optional: true, safety: true }),
    disc('s14', 'salt', 8.4, -109.0, 20.4, 4.0),
    disc('s15', 'salt', 4.6, -118.0, 20.8, 2.6),
    disc('s16', 'salt', 0.8, -125.8, 21.2, 2.5),
    box('s17', 'salt', 4.0, -134.2, 21.4, 9.0, 9.0, 0),
  ],
  walls: [],
  anchors: [
    { id: 's_anchor', x: 8.8, y: 29.0, z: -97.0 },
  ],
  springs: [
    { id: 's_spring', x: -8.0, z: -29.4, y: 13.8, r: 1.7, power: 17.5 },
  ],
  checkpoints: [
    { id: 'sp1', index: 0, x: -5.0, y: 17.6, z: -41.0, spawn: { x: -5.0, y: 17.6, z: -41.0 }, label: '盐阶上', radius: 3.3 },
    { id: 'sp2', index: 1, x: 9.0, y: 21.6, z: -91.0, spawn: { x: 8.8, y: 21.6, z: -90.2 }, label: '潮眼井口', radius: 3.3 },
    { id: 'sp3', index: 2, x: 8.4, y: 20.4, z: -109.0, spawn: { x: 8.4, y: 20.4, z: -109.0 }, label: '渡巢廊桥', radius: 3.7 },
    { id: 'sp4', index: 3, x: 4.0, y: 21.4, z: -134.2, spawn: { x: 4.0, y: 21.4, z: -133.0 }, label: '渡巢门前', radius: 3.8 },
  ],
  finish: { x: 4.0, y: 21.4, z: -135.4, radius: 3.9, label: '渡巢' },
  dew: [
    { id: 's_dew1', x: 1.0, y: 13.2, z: 6.6 },
    { id: 's_dew2', x: -5.2, y: 15.0, z: -11.4 },
    { id: 's_dew3', x: 7.6, y: 23.6, z: -83.2 },
    { id: 's_dew4', x: 8.4, y: 23.2, z: -109.0 },
    { id: 's_dew5', x: 4.6, y: 23.4, z: -118.0 },
  ],
  echo: { id: 'echo_salt', x: -2.6, y: 23.2, z: -59.8 },
  landmark: { start: '盐镜坂 · 风帆坡', finish: '渡巢 · 潮眼井' },
};

// ————————————————————————————————————————————————
// 叁 · 沉湾线（贴船腹壁走 / 高桅滑翔 / 镜滩夜色）
// ————————————————————————————————————————————————
const drowned = {
  id: 'drowned',
  spawn: { x: 0, z: 21.2, y: 7.5 },
  killY: -1.2,
  waterY: -4.0,
  centerline: [
    { x: 0, z: 21 }, { x: 1.5, z: 6.4 }, { x: -2.0, z: -2.0 }, { x: -5.4, z: -11.0 }, { x: -3.0, z: -19.6 },
    { x: -6.0, z: -27.8 }, { x: -4.0, z: -36.0 }, { x: -6.8, z: -44.8 }, { x: -8.2, z: -49.0 },
    { x: -8.0, z: -53.0 }, { x: -8.0, z: -55.8 }, { x: -7.6, z: -59.8 }, { x: -8.0, z: -69.0 },
    { x: -2.8, z: -76.4 }, { x: 2.4, z: -83.0 }, { x: 5.2, z: -90.6 }, { x: 4.4, z: -97.0 },
    { x: 5.2, z: -103.0 }, { x: 6.0, z: -111.5 }, { x: -1.8, z: -124.6 }, { x: 1.4, z: -132.4 },
    { x: 4.2, z: -141.0 },
  ],
  platforms: [
    box('d0', 'ship', 0, 18, 7.5, 9.5, 10.0, 0),
    disc('d1', 'buoy', 1.5, 6.4, 8.1, 2.6),
    disc('d2', 'root', -2.0, -2.0, 8.9, 2.4),
    box('d3', 'gantry', -5.4, -11.0, 9.9, 4.0, 7.2, 0.18),
    disc('d4', 'buoy', -3.0, -19.6, 10.7, 2.4),
    disc('d5', 'moss', -6.0, -27.8, 11.4, 2.4),
    disc('d6', 'wreck', -4.0, -36.0, 12.2, 2.4),
    disc('d6b', 'wreck', -7.8, -37.2, 13.4, 1.7, { optional: true }),
    box('d7', 'gantry', -6.8, -44.8, 12.6, 4.4, 7.0, 0),
    disc('d8', 'buoy', -7.6, -59.8, 14.2, 3.6),
    disc('d9', 'root', -8.0, -69.0, 15.0, 2.4),
    disc('d10', 'buoy', -2.8, -76.4, 15.8, 2.4),
    disc('d11', 'root', 2.4, -83.0, 16.4, 2.4),
    disc('d12', 'gantry', 5.2, -90.6, 17.0, 2.8),
    box('d12b', 'wreck', 4.8, -99.5, 13.0, 4.0, 5.0, 0, { optional: true, safety: true }),
    box('d13', 'ship', 6.0, -111.5, 10.8, 8.0, 14.0, 0),
    disc('d14', 'buoy', -1.8, -124.6, 11.6, 2.5),
    disc('d15', 'root', 1.4, -132.4, 12.2, 2.4),
    box('d16', 'ship', 4.2, -141.0, 12.6, 9.0, 9.0, 0),
  ],
  walls: [
    { id: 'd_wall', ax: -8.8, az: -42.5, bx: -8.8, bz: -56.0, nx: 1, nz: 0, yMin: 11.2, yMax: 19.8, kind: 'hull' },
  ],
  anchors: [
    { id: 'd_anchor', x: 3.2, y: 23.8, z: -99.8, optional: true },
  ],
  springs: [],
  checkpoints: [
    { id: 'dp1', index: 0, x: -6.0, y: 11.4, z: -27.8, spawn: { x: -6.0, y: 11.4, z: -27.8 }, label: '浮标台', radius: 3.2 },
    { id: 'dp2', index: 1, x: -6.8, y: 12.6, z: -44.8, spawn: { x: -6.8, y: 12.6, z: -44.8 }, label: '船腹下', radius: 3.3 },
    { id: 'dp3', index: 2, x: -7.6, y: 14.2, z: -59.8, spawn: { x: -7.6, y: 14.2, z: -59.8 }, label: '旧锚链', radius: 3.6 },
    { id: 'dp4', index: 3, x: 5.2, y: 17.0, z: -90.6, spawn: { x: 5.2, y: 17.0, z: -90.6 }, label: '高桅', radius: 3.4 },
    { id: 'dp5', index: 4, x: 6.0, y: 10.8, z: -112.0, spawn: { x: 6.0, y: 10.8, z: -112.0 }, label: '镜滩', radius: 4.5 },
  ],
  finish: { x: 4.2, y: 12.6, z: -142.6, radius: 3.9, label: '望乡所' },
  dew: [
    { id: 'd_dew1', x: 1.5, y: 11.0, z: 6.4 },
    { id: 'd_dew2', x: -5.4, y: 12.8, z: -11.0 },
    { id: 'd_dew3', x: -4.0, y: 15.0, z: -36.0 },
    { id: 'd_dew4', x: -8.0, y: 17.5, z: -69.0 },
    { id: 'd_dew5', x: -1.8, y: 14.2, z: -124.6 },
  ],
  echo: { id: 'echo_drowned', x: -7.8, y: 15.2, z: -37.2 },
  landmark: { start: '沉湾 · 断桥栈', finish: '望乡所 · 回苔台' },
};

export const COURSES = { canopy, salt, drowned };
export const COURSE_LIST = [canopy, salt, drowned];

export function courseFor(id) {
  return COURSES[id] || null;
}

export function platformById(route, id) {
  return route.platforms.find((p) => p.id === id) || null;
}

/** 给定世界坐标，返回某平台顶面高度；不在平台上返回 null。 */
export function surfaceOnPlatform(p, x, z, pad = 0.28) {
  if (p.shape === 'disc') {
    const dx = x - p.x;
    const dz = z - p.z;
    if (dx * dx + dz * dz <= (p.r + pad) * (p.r + pad)) return p.y;
    return null;
  }
  const cos = Math.cos(p.rot || 0);
  const sin = Math.sin(p.rot || 0);
  const dx = x - p.x;
  const dz = z - p.z;
  // 与 Three.js rotation.y 一致的逆变换
  const lx = cos * dx - sin * dz;
  const lz = sin * dx + cos * dz;
  if (Math.abs(lx) <= p.w / 2 + pad && Math.abs(lz) <= p.d / 2 + pad) return p.y;
  return null;
}

export function allSurfacesAt(route, x, z, pad = 0.28) {
  const out = [];
  for (const p of route.platforms) {
    const y = surfaceOnPlatform(p, x, z, pad);
    if (y != null) out.push({ id: p.id, y, platform: p });
  }
  return out;
}

export function checkpointSpawn(route, nextCheckpoint) {
  if (nextCheckpoint <= 0) return { ...route.spawn };
  const cp = route.checkpoints[Math.min(nextCheckpoint - 1, route.checkpoints.length - 1)];
  return { ...(cp?.spawn || route.spawn) };
}

export function wallPoint(wall, t, offset = 0.56) {
  const dx = wall.bx - wall.ax;
  const dz = wall.bz - wall.az;
  const len = Math.hypot(dx, dz) || 1;
  const tx = dx / len;
  const tz = dz / len;
  return {
    x: wall.ax + tx * t + wall.nx * offset,
    z: wall.az + tz * t + wall.nz * offset,
    tx, tz, len,
  };
}

/** 主路径平台（去掉可选支路）。 */
export function mainPlatforms(route) {
  return route.platforms.filter((p) => !p.optional);
}
