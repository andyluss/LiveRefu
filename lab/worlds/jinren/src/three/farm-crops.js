// 《金稔纪 · 万穗长明》主屏 3D —— 五块田与五谷
// 田块：不规则圆角田垄 + 田埂 + 木牌 + 选中环 / 熟田柔光 / 悬浮金穗标记。
// 作物：全程序化低模 InstancedMesh（每块田 1 个 draw call），随 sync 的 progress/status 重建；
// 风摆完全在顶点着色器里做（不逐帧改矩阵）。
import * as THREE from '../../vendor/three.module.js';
import {
  TAU, clamp, lerp, smoothstep, makeRng, rr, pick, GeoBag,
  patchGeometry, roundedFieldOutline, makeFieldSignTexture, createWindMaterial,
  createRadialTexture, terrainHeight,
} from './farm-utils.js';

// 五块田的坐标（世界单位；x 向右，z 朝镜头）。整体居中前景，上堰靠北、南坡靠前。
export const FIELD_LAYOUT = {
  upper: { x: -3.1, z: -1.35, w: 5.95, d: 3.5, ry: 0.045, radii: { nw: 1.15, ne: 0.8, se: 1.05, sw: 0.75 }, sign: [2.1, 1.2], soil: '#b98c55', accent: '#cfa64f', short: '上堰田' },
  bend: { x: 0.38, z: 2.62, w: 6.0, d: 3.7, ry: -0.055, radii: { nw: 0.9, ne: 1.15, se: 0.82, sw: 1.05 }, sign: [2.35, 1.28], soil: '#b18451', accent: '#b98a41', short: '河湾田' },
  old: { x: -5.5, z: 2.55, w: 4.3, d: 3.45, ry: 0.095, radii: { nw: 1.0, ne: 0.78, se: 0.92, sw: 0.98 }, sign: [1.5, 1.24], soil: '#9f7a4b', accent: '#d1b169', short: '祖屋田' },
  south: { x: -2.7, z: 6.85, w: 5.5, d: 3.2, ry: 0.04, radii: { nw: 1.05, ne: 0.82, se: 0.95, sw: 0.8 }, sign: [2.0, 1.12], soil: '#bb955c', accent: '#c38d52', short: '南坡田' },
  new: { x: 4.35, z: 0.95, w: 3.95, d: 3.0, ry: -0.14, radii: { nw: 0.88, ne: 0.75, se: 0.9, sw: 0.85 }, sign: [1.25, 1.05], soil: '#b77c4d', accent: '#be784d', short: '新垦田' },
};
export const FIELD_IDS = ['upper', 'bend', 'old', 'south', 'new'];
export const CROP_LABEL = {
  wheat: '金穗麦', sorghum: '甜黍', oil: '油葵', bean: '豆青', flax: '蓝麻',
};
export const CROP_GLYPH = {
  wheat: '麦', sorghum: '黍', oil: '葵', bean: '豆', flax: '麻',
};

const _C = (hex) => new THREE.Color(hex);
function cgrad(stops, t) {
  // stops: [[t, hex], ...]
  if (t <= stops[0][0]) return _C(stops[0][1]);
  for (let i = 0; i < stops.length - 1; i++) {
    const [t0, h0] = stops[i], [t1, h1] = stops[i + 1];
    if (t <= t1) return _C(h0).lerp(_C(h1), (t - t0) / Math.max(1e-5, t1 - t0));
  }
  return _C(stops[stops.length - 1][1]);
}

// ---------- 极简三角袋（带顶点色，只给作物几何用） ----------
class TriBag {
  constructor() { this.p = []; this.c = []; }
  tri(a, b, c, ca, cb, cc) {
    this.p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    this.c.push(ca.r, ca.g, ca.b, cb.r, cb.g, cb.b, cc.r, cc.g, cc.b);
  }
  quad(a, b, c, d, ca, cb, cc, cd) {
    this.tri(a, b, c, ca, cb, cc);
    this.tri(a, c, d, ca, cc, cd);
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.computeVertexNormals();
    return g;
  }
}

// 一片草叶/麦叶：从 (ox,0,oz) 起，朝 yaw 方向弯出去
function addBlade(bag, ox, oz, yaw, height, width, bendX, bendZ, baseC, tipC, segs = 2) {
  const dx = Math.cos(yaw), dz = Math.sin(yaw);
  const px = -dz, pz = dx;
  for (let i = 0; i < segs; i++) {
    const t0 = i / segs, t1 = (i + 1) / segs;
    const b0 = t0 * t0 * 0.55 + t0 * 0.45, b1 = t1 * t1 * 0.55 + t1 * 0.45;
    const w0 = width * (1 - t0 * 0.78), w1 = width * (1 - t1 * 0.78);
    const ax = ox + bendX * b0, az = oz + bendZ * b0, ay = height * t0;
    const bx = ox + bendX * b1, bz = oz + bendZ * b1, by = height * t1;
    const a0 = [ax - px * w0, ay, az - pz * w0], a1 = [ax + px * w0, ay, az + pz * w0];
    const b0p = [bx - px * w1, by, bz - pz * w1], b1p = [bx + px * w1, by, bz + pz * w1];
    const c0 = baseC.clone().lerp(tipC, t0), c1 = baseC.clone().lerp(tipC, t1);
    bag.quad(a0, a1, b1p, b0p, c0, c0, c1, c1);
  }
}

// 一片叶子（菱形四边形）：从 origin 朝 (dirX,dirZ) 伸出，抬起 lift
function addLeaf(bag, origin, dirX, dirZ, len, wid, lift, c0, c1) {
  const l = Math.hypot(dirX, dirZ) || 1;
  const ux = dirX / l, uz = dirZ / l;
  const sx = -uz, sz = ux;
  const o = origin;
  const mid = [o[0] + ux * len * 0.45, o[1] + lift * 0.55, o[2] + uz * len * 0.45];
  const tip = [o[0] + ux * len, o[1] + lift, o[2] + uz * len];
  const left = [mid[0] + sx * wid, mid[1] + 0.02, mid[2] + sz * wid];
  const right = [mid[0] - sx * wid, mid[1] + 0.02, mid[2] - sz * wid];
  bag.quad(o, left, tip, right, c0, c1, c1, c1);
}

// ---------- 各种作物几何 ----------
// 叶菜类通用小苗（春麦苗 / 休耕杂草）
export function buildBladeTuft(rng, { blades = 6, hMin = 0.22, hMax = 0.55, w = 0.03, base = '#5b7734', mid = '#7f9445', tip = '#b3c268', spread = 0.1 } = {}) {
  const bag = new TriBag();
  const cB = _C(base), cT = _C(tip);
  for (let i = 0; i < blades; i++) {
    const a = rng() * TAU, rad = rng() * spread;
    const h = hMin + rng() * (hMax - hMin);
    const yaw = rng() * TAU;
    const bend = 0.12 + rng() * 0.22;
    addBlade(bag, Math.cos(a) * rad, Math.sin(a) * rad, yaw, h, w * (0.75 + rng() * 0.5),
      Math.cos(a) * bend * h, Math.sin(a) * bend * h, cB, cT, 2);
  }
  return bag.build();
}

function buildWheatGeo(m, rng, ripe) {
  // 苗期：嫩绿细叶
  if (m < 0.3) {
    const g = buildBladeTuft(rng, {
      blades: 7, hMin: 0.2, hMax: 0.46 + m * 0.5, w: 0.034, spread: 0.11,
      base: '#567234', tip: '#a9bf63',
    });
    return { geometry: g, height: 0.9 };
  }
  const t = clamp((m - 0.3) / 0.7, 0, 1);
  const bag = new TriBag();
  const stalks = 4;
  const hBase = 0.58 + 0.62 * t;
  for (let s = 0; s < stalks; s++) {
    const a = rng() * TAU, rad = 0.035 + rng() * 0.13;
    const ox = Math.cos(a) * rad, oz = Math.sin(a) * rad;
    const h = hBase * (0.8 + rng() * 0.38);
    const yaw = rng() * TAU;
    const dx = Math.cos(yaw), dz = Math.sin(yaw);
    const px = -dz, pz = dx;
    const bend = (rng() - 0.5) * 0.2 * t;
    const bx = dx * bend, bz = dz * bend;
    const cBase = cgrad([[0, '#5c6f35'], [0.55, '#877c36'], [1, '#a87e30']], t).multiplyScalar(0.82);
    const cTip = cgrad([[0, '#98ab50'], [0.55, '#c7b152'], [1, '#e7b944']], t);
    if (ripe) { cTip.lerp(_C('#ffd66e'), 0.24); cBase.lerp(_C('#c8a24a'), 0.12); }
    // 茎：交叉双片
    const w0 = 0.024, w1 = 0.012;
    for (const [sx, sz] of [[px, pz], [dx, dz]]) {
      const a0 = [ox - sx * w0, 0, oz - sz * w0], a1 = [ox + sx * w0, 0, oz + sz * w0];
      const b0 = [ox + bx - sx * w1, h, oz + bz - sz * w1], b1 = [ox + bx + sx * w1, h, oz + bz + sz * w1];
      const cm = cBase.clone().lerp(cTip, 0.5);
      bag.quad(a0, a1, b1, b0, cBase, cBase, cTip, cTip);
    }
    // 穗
    const earT = smoothstep(0.0, 0.5, t);
    const L = 0.14 + 0.2 * t + (ripe ? 0.03 : 0);
    const eW = 0.028 + 0.038 * earT;
    const ex = ox + bx, ez = oz + bz, ey = h - 0.02;
    const droop = (0.03 + 0.17 * t * t) * (ripe ? 1.25 : 1);
    const tdx = dx * droop + (rng() - 0.5) * 0.06, tdz = dz * droop + (rng() - 0.5) * 0.06;
    const earC = cgrad([[0, '#b2b25c'], [0.55, '#d3ae49'], [1, '#eab845']], t);
    if (ripe) earC.lerp(_C('#ffd66e'), 0.26);
    const earD = earC.clone().multiplyScalar(0.78);
    const base0 = [ex, ey, ez];
    const midC = [ex + tdx * 0.45, ey + L * 0.52, ez + tdz * 0.45];
    const top = [ex + tdx, ey + L * 0.9, ez + tdz];
    for (const [sx, sz] of [[px, pz], [dx, dz]]) {
      const l = [midC[0] - sx * eW, midC[1], midC[2] - sz * eW];
      const r = [midC[0] + sx * eW, midC[1], midC[2] + sz * eW];
      bag.quad(base0, r, top, l, earD, earC, earC.clone().lerp(_C('#fff3c0'), 0.25), earD);
    }
    // 麦芒（成熟后）
    if (t > 0.45) {
      const awnC = _C(ripe ? '#f6dfa0' : '#e6cf8e');
      const aLen = 0.14 + 0.1 * t;
      for (const [sx, sz] of [[px, pz], [dx, dz]]) {
        const tip2 = [top[0] + tdx * 0.5 + sx * 0.018, top[1] + aLen * 0.62, top[2] + tdz * 0.5 + sz * 0.018];
        bag.quad([top[0] - sx * 0.008, top[1], top[2] - sz * 0.008], [top[0] + sx * 0.008, top[1], top[2] + sz * 0.008],
          tip2, tip2, earC, earC, awnC, awnC);
      }
    }
  }
  return { geometry: bag.build(), height: 1.2 };
}

function buildSorghumGeo(m, rng, ripe) {
  const t = clamp(m, 0, 1);
  const bag = new TriBag();
  const mature = smoothstep(0.1, 0.85, t);
  const hBase = 0.85 + 0.85 * mature;
  const stalks = 2;
  for (let s = 0; s < stalks; s++) {
    const a = rng() * TAU, rad = rng() * 0.1;
    const ox = Math.cos(a) * rad, oz = Math.sin(a) * rad;
    const h = hBase * (0.86 + rng() * 0.28);
    const yaw = rng() * TAU;
    const dx = Math.cos(yaw), dz = Math.sin(yaw);
    const px = -dz, pz = dx;
    const lean = (rng() - 0.5) * 0.18;
    const cBase = cgrad([[0, '#5e6b37'], [0.6, '#8a7d40'], [1, '#a86a3b']], t).multiplyScalar(0.8);
    const cTip = cgrad([[0, '#93a053'], [0.6, '#c4a353'], [1, '#d18a4a']], t);
    const w0 = 0.038, w1 = 0.02;
    for (const [sx, sz] of [[px, pz], [dx, dz]]) {
      const a0 = [ox - sx * w0, 0, oz - sz * w0], a1 = [ox + sx * w0, 0, oz + sz * w0];
      const bx = ox + dx * lean, bz = oz + dz * lean;
      const b0 = [bx - sx * w1, h, bz - sz * w1], b1 = [bx + sx * w1, h, bz + sz * w1];
      bag.quad(a0, a1, b1, b0, cBase, cBase, cTip, cTip);
    }
    // 宽叶：3 片
    const leafC0 = cgrad([[0, '#5d7537'], [0.6, '#8c8a42'], [1, '#b28643']], t);
    const leafC1 = cgrad([[0, '#8b9a4e'], [0.6, '#c2a653'], [1, '#d99b52']], t);
    for (let li = 0; li < 3; li++) {
      const ly = h * (0.3 + li * 0.19 + rng() * 0.04);
      const la = rng() * TAU;
      const lx = ox + dx * lean * (ly / h), lz = oz + dz * lean * (ly / h);
      addLeaf(bag, [lx, ly, lz], Math.cos(la), Math.sin(la), 0.34 + rng() * 0.22, 0.055 + rng() * 0.02, 0.16 + rng() * 0.12, leafC0, leafC1);
    }
    // 黍穗：铜红/赭色的穗团
    if (t > 0.42) {
      const pT = smoothstep(0.42, 0.85, t);
      const topX = ox + dx * lean, topZ = oz + dz * lean;
      const pC = cgrad([[0, '#a7673c'], [0.5, '#bd6e3c'], [1, '#a8502f']], pT);
      if (ripe) pC.lerp(_C('#d9863f'), 0.3);
      const pD = pC.clone().multiplyScalar(0.76);
      for (let k = 0; k < 6; k++) {
        const ka = rng() * TAU, kr = rng() * 0.1;
        const kx = topX + Math.cos(ka) * kr, kz = topZ + Math.sin(ka) * kr;
        const ky0 = h * 0.94 + rng() * 0.08, ky1 = ky0 + 0.2 + rng() * 0.16;
        const kw = 0.028 + rng() * 0.02;
        const kdx = Math.cos(ka) * 0.05, kdz = Math.sin(ka) * 0.05;
        const q1 = [kx - kw, (ky0 + ky1) / 2, kz], q2 = [kx + kw, (ky0 + ky1) / 2, kz];
        bag.quad([kx, ky0, kz], q2, [kx + kdx, ky1, kz + kdz], q1, pD, pC, pC, pD);
        bag.quad([kx, ky0, kz], [kx, (ky0 + ky1) / 2, kz - kw], [kx + kdx, ky1, kz + kdz], [kx, (ky0 + ky1) / 2, kz + kw], pD, pC, pC, pD);
      }
    }
  }
  return { geometry: bag.build(), height: 1.75 };
}

function buildOilGeo(m, rng, ripe) {
  const t = clamp(m, 0, 1);
  const bag = new TriBag();
  const mature = smoothstep(0.08, 0.75, t);
  const h = 0.62 + 0.72 * mature;
  const yaw = (rng() - 0.5) * 0.5;
  const dx = Math.sin(yaw), dz = Math.cos(yaw) * 0.1; // 轻微歪
  // 茎
  const cBase = cgrad([[0, '#4e6b33'], [0.6, '#5f7d3a'], [1, '#7d8a43']], t);
  const cTip = cgrad([[0, '#7f9a4a'], [0.6, '#8fa64d'], [1, '#a3a04c']], t);
  const w0 = 0.038, w1 = 0.02;
  for (const [sx, sz] of [[1, 0], [0, 1]]) {
    bag.quad([-sx * w0, 0, -sz * w0], [sx * w0, 0, sz * w0],
      [dx + sx * w1, h, dz + sz * w1], [dx - sx * w1, h, dz - sz * w1], cBase, cBase, cTip, cTip);
  }
  // 叶：3 片
  const lc0 = cgrad([[0, '#4b6a32'], [1, '#6f8b3f']], t);
  const lc1 = cgrad([[0, '#7d9a4d'], [1, '#a4ae58']], t);
  for (let i = 0; i < 3; i++) {
    const ly = h * (0.26 + i * 0.19);
    const la = i * 2.2 + rng() * 1.5;
    addLeaf(bag, [dx * (ly / h), ly, dz * (ly / h)], Math.cos(la), Math.sin(la), 0.3 + rng() * 0.16, 0.075 + rng() * 0.03, 0.1 + rng() * 0.1, lc0, lc1);
  }
  // 花盘：朝向镜头，略微上仰
  const hx = dx, hz = dz + 0.02, hy = h + 0.02;
  const n = new THREE.Vector3(Math.sin(yaw) * 0.3, 0.64, 0.8).normalize();
  const u = new THREE.Vector3(0, 1, 0).cross(n).normalize();
  const v = new THREE.Vector3().crossVectors(n, u).normalize();
  const R = 0.13 + 0.2 * mature;
  const center = [hx, hy, hz];
  const pt = (a, r) => [center[0] + (u.x * Math.cos(a) + v.x * Math.sin(a)) * r, center[1] + (u.y * Math.cos(a) + v.y * Math.sin(a)) * r, center[2] + (u.z * Math.cos(a) + v.z * Math.sin(a)) * r];
  const diskC = cgrad([[0, '#6b4f26'], [0.6, '#7a5526'], [1, '#5d421e']], t);
  const diskD = diskC.clone().multiplyScalar(0.72);
  const ringN = 8;
  for (let i = 0; i < ringN; i++) {
    const a0 = (i / ringN) * TAU, a1 = ((i + 1) / ringN) * TAU;
    bag.tri(center, pt(a1, R * 0.62), pt(a0, R * 0.62), diskC, diskC, diskC);
    bag.tri(pt(a0, R * 0.62), pt(a1, R * 0.62), pt(a1, R), diskD, diskD, diskD);
    bag.tri(pt(a0, R * 0.62), pt(a1, R), pt(a0, R), diskD, diskD, diskD);
  }
  // 花瓣
  if (t > 0.35) {
    const petalT = smoothstep(0.35, 0.8, t);
    const petalC = cgrad([[0, '#efb52f'], [0.6, '#f9ca3d'], [1, '#fbd550']], petalT);
    if (ripe) petalC.lerp(_C('#ffe770'), 0.28);
    const petalD = petalC.clone().multiplyScalar(0.86);
    const petals = 11;
    for (let i = 0; i < petals; i++) {
      const a = (i / petals) * TAU + 0.12;
      const w = 0.16; // angular half width
      const rIn = R * 0.82, rOut = R * (1.56 + 0.12 * Math.sin(i * 2.1)) * (0.66 + 0.34 * petalT);
      const p0 = pt(a, rIn);
      const p1 = pt(a - w, (rIn + rOut) * 0.55);
      const p2 = pt(a, rOut);
      const p3 = pt(a + w, (rIn + rOut) * 0.55);
      bag.quad(p0, p1, p2, p3, petalD, petalC, petalC.clone().lerp(_C('#fff0a8'), 0.35), petalD);
    }
  } else {
    // 花苞（青绿）
    const budC = _C('#83984c');
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU;
      bag.tri(center, pt(a, R * 0.95), pt(a + 0.7, R * 0.95), budC, budC.clone().multiplyScalar(0.8), budC);
    }
  }
  return { geometry: bag.build(), height: 1.35 };
}

function buildFlaxGeo(m, rng, ripe) {
  const t = clamp(m, 0, 1);
  const bag = new TriBag();
  const mature = smoothstep(0.12, 0.8, t);
  const stems = t < 0.35 ? 4 : 3;
  const cBase = cgrad([[0, '#5a763b'], [0.6, '#657d40'], [1, '#7c8546']], t).multiplyScalar(0.85);
  const cTip = cgrad([[0, '#9cb05c'], [0.6, '#aeb362'], [1, '#b9b56c']], t);
  for (let s = 0; s < stems; s++) {
    const a = rng() * TAU, rad = rng() * 0.09;
    const ox = Math.cos(a) * rad, oz = Math.sin(a) * rad;
    const h = (0.5 + 0.42 * mature) * (0.82 + rng() * 0.36) + (t < 0.35 ? 0.1 : 0);
    const yaw = rng() * TAU;
    const dx = Math.cos(yaw), dz = Math.sin(yaw);
    const px = -dz, pz = dx;
    const lean = (rng() - 0.5) * 0.14;
    const w0 = 0.02, w1 = 0.009;
    for (const [sx, sz] of [[px, pz], [dx, dz]]) {
      const a0 = [ox - sx * w0, 0, oz - sz * w0], a1 = [ox + sx * w0, 0, oz + sz * w0];
      const b0 = [ox + dx * lean - sx * w1, h, oz + dz * lean - sz * w1], b1 = [ox + dx * lean + sx * w1, h, oz + dz * lean + sz * w1];
      bag.quad(a0, a1, b1, b0, cBase, cBase, cTip, cTip);
    }
    // 细叶
    addBlade(bag, ox, oz, rng() * TAU, h * 0.55, 0.016, (rng() - 0.5) * 0.2, (rng() - 0.5) * 0.2, cBase, cTip, 1);
    // 蓝紫小花
    if (t > 0.4) {
      const ft = smoothstep(0.4, 0.85, t);
      const fc = cgrad([[0, '#8b97da'], [0.6, '#909ee8'], [1, '#8c8ce0']], ft);
      if (ripe) fc.lerp(_C('#a9a4f4'), 0.28);
      const fd = fc.clone().multiplyScalar(0.72);
      const fx = ox + dx * lean, fz = oz + dz * lean, fy = h;
      const rr0 = 0.05 + 0.035 * ft;
      for (let p = 0; p < 5; p++) {
        const pa = (p / 5) * TAU + s;
        const cx = Math.cos(pa), cz = Math.sin(pa);
        bag.quad([fx, fy, fz], [fx + cx * rr0 * 0.5 - cz * rr0 * 0.42, fy + rr0 * 0.32, fz + cz * rr0 * 0.5 + cx * rr0 * 0.42],
          [fx + cx * rr0, fy + rr0 * 0.2, fz + cz * rr0],
          [fx + cx * rr0 * 0.5 + cz * rr0 * 0.42, fy + rr0 * 0.32, fz + cz * rr0 * 0.5 - cx * rr0 * 0.42], fd, fc, fc, fd);
      }
    }
  }
  return { geometry: bag.build(), height: 1.0 };
}

function buildBeanGeo(m, rng, ripe) {
  const t = clamp(m, 0, 1);
  const bag = new TriBag();
  const mature = smoothstep(0.1, 0.8, t);
  const cStem0 = cgrad([[0, '#526d35'], [1, '#657d3c']], t);
  const cStem1 = cgrad([[0, '#7f9a4b'], [1, '#8fa052']], t);
  for (let s = 0; s < 3; s++) {
    const a = rng() * TAU, rad = rng() * 0.1;
    const ox = Math.cos(a) * rad, oz = Math.sin(a) * rad;
    const h = (0.28 + 0.24 * mature) * (0.8 + rng() * 0.4);
    const yaw = rng() * TAU, dx = Math.cos(yaw), dz = Math.sin(yaw), px = -dz, pz = dx;
    for (const [sx, sz] of [[px, pz], [dx, dz]]) {
      bag.quad([ox - sx * 0.02, 0, oz - sz * 0.02], [ox + sx * 0.02, 0, oz + sz * 0.02],
        [ox + sx * 0.012, h, oz + sz * 0.012], [ox - sx * 0.012, h, oz - sz * 0.012], cStem0, cStem0, cStem1, cStem1);
    }
  }
  // 叶团
  const leaves = 7 + Math.floor(rng() * 2);
  const lc0 = cgrad([[0, '#466330'], [0.6, '#567636'], [1, '#5b7a37']], t);
  const lc1 = cgrad([[0, '#7a964a'], [0.6, '#8da152'], [1, '#a3a75a']], t);
  for (let i = 0; i < leaves; i++) {
    const a = rng() * TAU, rad = 0.06 + rng() * 0.16;
    const ly = 0.1 + rng() * (0.3 + 0.2 * mature);
    const ang = rng() * TAU;
    addLeaf(bag, [Math.cos(a) * rad, ly, Math.sin(a) * rad], Math.cos(ang), Math.sin(ang), 0.16 + rng() * 0.12, 0.06 + rng() * 0.03, 0.05 + rng() * 0.08, lc0, lc1);
  }
  // 豆荚 / 小花
  if (t > 0.55) {
    const podC = cgrad([[0, '#a7ad68'], [1, '#c9c278']], smoothstep(0.55, 0.95, t));
    for (let i = 0; i < 4; i++) {
      const a = rng() * TAU, rad = 0.1 + rng() * 0.15;
      const px = Math.cos(a) * rad, pz = Math.sin(a) * rad, py = 0.16 + rng() * 0.26;
      bag.quad([px, py, pz], [px + 0.035, py - 0.02, pz + 0.02], [px + 0.05, py - 0.19, pz + 0.01], [px + 0.015, py - 0.18, pz], podC.clone().multiplyScalar(0.8), podC, podC, podC.clone().multiplyScalar(0.82));
    }
  } else if (t > 0.3) {
    const flC = _C('#f2edd6');
    for (let i = 0; i < 3; i++) {
      const a = rng() * TAU, rad = 0.1 + rng() * 0.15;
      const px = Math.cos(a) * rad, pz = Math.sin(a) * rad, py = 0.22 + rng() * 0.15;
      bag.quad([px, py, pz], [px + 0.035, py + 0.02, pz], [px + 0.02, py + 0.06, pz + 0.02], [px - 0.015, py + 0.02, pz + 0.01], flC, flC, flC, flC);
    }
  }
  return { geometry: bag.build(), height: 0.7 };
}

function buildFallowGeo(rng) {
  const bag = new TriBag();
  // 麦茬 + 一点新绿
  for (let i = 0; i < 7; i++) {
    const a = rng() * TAU, rad = rng() * 0.2;
    const h = 0.1 + rng() * 0.16;
    addBlade(bag, Math.cos(a) * rad, Math.sin(a) * rad, rng() * TAU, h, 0.022, (rng() - 0.5) * 0.1, (rng() - 0.5) * 0.1, _C('#b19352'), _C('#dfc47a'), 1);
  }
  for (let i = 0; i < 3; i++) {
    const a = rng() * TAU, rad = rng() * 0.22;
    addBlade(bag, Math.cos(a) * rad, Math.sin(a) * rad, rng() * TAU, 0.1 + rng() * 0.1, 0.018, (rng() - 0.5) * 0.16, (rng() - 0.5) * 0.16, _C('#63773c'), _C('#95a65c'), 1);
  }
  return { geometry: bag.build(), height: 0.35 };
}

// 每块田里摆多少、怎么摆
const CROP_SCATTER = {
  wheat: { rows: 0.56, gapX: 0.255, jitter: 0.1, double: 0.15, scale: [0.85, 1.18] },
  sorghum: { rows: 0.62, gapX: 0.36, jitter: 0.1, double: 0.15, scale: [0.82, 1.16] },
  oil: { rows: 0.5, gapX: 0.36, jitter: 0.11, double: 0.14, scale: [0.82, 1.16] },
  bean: { rows: 0.56, gapX: 0.3, jitter: 0.1, double: 0.15, scale: [0.8, 1.18] },
  flax: { rows: 0.5, gapX: 0.26, jitter: 0.09, double: 0.14, scale: [0.84, 1.16] },
  fallow: { rows: 0.52, gapX: 0.3, jitter: 0.14, double: 0.16, scale: [0.7, 1.15] },
};

function insideField(x, z, w, d, inset = 0.34) {
  const hw = w / 2 - inset, hd = d / 2 - inset, cr = Math.max(0.1, 0.8 - inset * 0.3);
  const dx = Math.abs(x) - (hw - cr), dz = Math.abs(z) - (hd - cr);
  return Math.hypot(Math.max(dx, 0), Math.max(dz, 0)) + Math.min(Math.max(dx, dz), 0) - cr < 0;
}

// 生成一组实例（每块田的行列）
function scatterCrop(crop, w, d, fertility, rng, m, ripe) {
  const cfg = CROP_SCATTER[crop] || CROP_SCATTER.fallow;
  const density = 0.78 + 0.22 * clamp(fertility / 100, 0, 1);
  const out = [];
  const rowsZ = [];
  const usableD = d - 0.85;
  const nRows = Math.max(2, Math.round(usableD / cfg.rows));
  for (let r = 0; r < nRows; r++) {
    const z0 = -usableD / 2 + (r + 0.5) * (usableD / nRows);
    rowsZ.push(z0);
    for (const dz of (cfg.double ? [-cfg.double, cfg.double] : [0])) {
      const z = z0 + dz + (rng() - 0.5) * cfg.jitter;
      const usableW = w - 0.72;
      const n = Math.ceil(usableW / cfg.gapX);
      for (let i = 0; i < n; i++) {
        const x = -usableW / 2 + (i + 0.5) * (usableW / n) + (rng() - 0.5) * cfg.jitter;
        if (!insideField(x, z, w, d, 0.26)) continue;
        if (rng() > density) continue;
        out.push({ x, z, s: rr(rng, cfg.scale[0], cfg.scale[1]), rot: rng() * TAU, v: 0.84 + rng() * 0.3 });
      }
    }
  }
  return out;
}

// 田垄（翻过的土脊）
function makeFieldBaseGeometry(layout, topColorHex) {
  const { w, d, radii } = layout;
  const outline = roundedFieldOutline(w, d, radii);
  const bag = new GeoBag();
  // 外圈田埂
  const rimOutline = outline.map(([x, z]) => [x * 1.055 + 0.01, z * 1.07 - 0.01]);
  const rim = patchGeometry(rimOutline, 0.12, -0.16, '#b29a60', '#80643e', '#7a5f3b');
  bag.addColored(rim);
  rim.dispose();
  // 田面
  const patch = patchGeometry(outline, 0.27, -0.2, topColorHex, '#74542f', '#7e5b35');
  bag.addColored(patch);
  patch.dispose();
  // 土垄：矮矮的翻土脊（贴地、不抢作物）
  const rng = makeRng(Math.round((layout.x + 20) * 131 + (layout.z + 20) * 57));
  const rows = Math.max(4, Math.round((d - 0.8) / 0.55));
  const cRidge = _C(topColorHex).multiplyScalar(0.76).lerp(_C('#6b4f30'), 0.34);
  const cRidgeTop = _C(topColorHex).multiplyScalar(0.98);
  for (let r = 0; r < rows; r++) {
    const z = -d / 2 + 0.5 + r * ((d - 1.0) / Math.max(1, rows - 1));
    const len = w * (0.76 + rng() * 0.07);
    const g = new THREE.CylinderGeometry(0.07, 0.1, len, 5, 1);
    bag.add(g, cRidge.clone().lerp(cRidgeTop, 0.4), { position: [0, 0.26, z], rz: Math.PI / 2, ry: (rng() - 0.5) * 0.03 });
    g.dispose();
    // 小土块
    for (let k = 0; k < 3; k++) {
      const g2 = new THREE.DodecahedronGeometry(0.035 + rng() * 0.035, 0);
      bag.add(g2, cRidgeTop.clone().multiplyScalar(0.85 + rng() * 0.2), { position: [rr(rng, -len * 0.44, len * 0.44), 0.285, z + rr(rng, -0.2, 0.2)], ry: rng() * TAU });
      g2.dispose();
    }
  }
  return bag.build(null, 'field-base').geometry;
}

function ringBandGeometry(outline, kIn, kOut, y) {
  const pos = [], idx = [];
  const n = outline.length;
  for (let i = 0; i < n; i++) {
    const [x, z] = outline[i];
    pos.push(x * kIn, y, z * kIn, x * kOut, y, z * kOut);
    if (i < n) {
      const a = i * 2, b = ((i + 1) % n) * 2;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function makeMarker() {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: '#ffe29a', toneMapped: false, transparent: true, opacity: 0.95 });
  const oct = new THREE.Mesh(new THREE.OctahedronGeometry(0.21, 0), mat);
  oct.scale.set(1, 1.5, 1);
  g.add(oct);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.03, 5, 20), mat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = -0.42;
  g.add(ring);
  g.userData.mat = mat;
  g.userData.oct = oct;
  g.userData.ring = ring;
  return g;
}

export function createFieldUnits({ root, windUniforms, glowTex }) {
  const units = {};
  const pickables = [];
  const groupAll = new THREE.Group();
  groupAll.name = 'fields';
  root.add(groupAll);

  // 农作物风摆材质（按作物高度给不同摆幅）
  const windOpts = {
    wheat: { height: 1.2, amp: 0.5 },
    sorghum: { height: 1.75, amp: 0.62 },
    oil: { height: 1.35, amp: 0.36 },
    bean: { height: 0.7, amp: 0.22 },
    flax: { height: 1.0, amp: 0.42 },
    fallow: { height: 0.35, amp: 0.08 },
  };
  const cropMats = {};
  for (const [k, o] of Object.entries(windOpts)) {
    cropMats[k] = createWindMaterial(windUniforms, { instanced: true, mode: 'plant', height: o.height, amp: o.amp, vertexColors: true });
  }

  // 共享的选中 / 悬停 / 柔光材质
  const selMat = new THREE.MeshBasicMaterial({ color: '#ffe08a', transparent: true, opacity: 1.0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  const selGlowMat = new THREE.MeshBasicMaterial({ color: '#ffd070', transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, map: glowTex, toneMapped: false });
  const hoverMat = new THREE.MeshBasicMaterial({ color: '#fff3d2', transparent: true, opacity: 0.38, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  const ripeMat = new THREE.MeshBasicMaterial({ color: '#ffdf8e', transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, map: glowTex, toneMapped: false });

  for (const id of FIELD_IDS) {
    const L = FIELD_LAYOUT[id];
    const gy = terrainHeight(L.x, L.z);
    const group = new THREE.Group();
    group.name = 'field-' + id;
    group.position.set(L.x, gy, L.z);
    group.rotation.y = L.ry;
    groupAll.add(group);

    const outline = roundedFieldOutline(L.w, L.d, L.radii);
    const fieldMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const baseGeo = makeFieldBaseGeometry(L, L.soil);
    const baseMesh = new THREE.Mesh(baseGeo, fieldMat);
    baseMesh.name = 'field-base-' + id;
    baseMesh.receiveShadow = true;
    baseMesh.userData.fieldId = id;
    group.add(baseMesh);
    pickables.push(baseMesh);

    // 柔光（熟田 / 选中）
    const glowGeo = new THREE.PlaneGeometry(L.w * 1.42, L.d * 1.5);
    const ripeGlow = new THREE.Mesh(glowGeo, ripeMat);
    ripeGlow.rotation.x = -Math.PI / 2;
    ripeGlow.position.y = 0.34;
    ripeGlow.visible = false;
    group.add(ripeGlow);
    const selGlow = new THREE.Mesh(glowGeo, selGlowMat);
    selGlow.rotation.x = -Math.PI / 2;
    selGlow.position.y = 0.36;
    selGlow.visible = false;
    group.add(selGlow);

    // 选中环 + 悬停环
    const selRing = new THREE.Mesh(ringBandGeometry(outline, 1.03, 1.145, 0.42), selMat);
    selRing.visible = false; selRing.renderOrder = 4;
    group.add(selRing);
    const selRing2 = new THREE.Mesh(ringBandGeometry(outline, 1.17, 1.195, 0.42), selMat);
    selRing2.visible = false; selRing2.renderOrder = 4;
    group.add(selRing2);
    const hoverRing = new THREE.Mesh(ringBandGeometry(outline, 1.04, 1.1, 0.36), hoverMat);
    hoverRing.visible = false; hoverRing.renderOrder = 2;
    group.add(hoverRing);

    // 悬浮标记
    const marker = makeMarker();
    marker.position.set(0, 2.2, 0);
    marker.visible = false;
    group.add(marker);

    // 木牌
    const sg = L.sign;
    const wx = L.x + sg[0] * Math.cos(L.ry) + sg[1] * Math.sin(L.ry);
    const wz = L.z - sg[0] * Math.sin(L.ry) + sg[1] * Math.cos(L.ry);
    const wy = terrainHeight(wx, wz);
    const signTex = makeFieldSignTexture(L.short, '休耕', L.accent, '歇一季');
    const signMat = new THREE.MeshBasicMaterial({ map: signTex, transparent: false, toneMapped: false });
    const signMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.75), signMat);
    signMesh.position.set(wx, wy + 1.32, wz + 0.02);
    signMesh.rotation.y = -0.08;
    signMesh.name = 'field-sign-' + id;
    root.add(signMesh);
    // 木桩 + 横木
    const postBag = new GeoBag();
    postBag.add(new THREE.CylinderGeometry(0.05, 0.065, 1.25, 5), _C('#6b4a2c'), { position: [wx, wy + 0.62, wz] });
    postBag.add(new THREE.BoxGeometry(0.06, 0.06, 0.5), _C('#7a5632'), { position: [wx, wy + 1.2, wz - 0.02] });
    const postMesh = postBag.build(new THREE.MeshLambertMaterial({ vertexColors: true }), 'field-sign-post');
    postMesh.castShadow = true;
    root.add(postMesh);

    units[id] = {
      id, layout: L, group, baseMesh, fieldMat, outline, silhouette: outline,
      cropMesh: null, cropSig: '', signMesh, signMat, signTex, signSig: '', postMesh,
      ripeGlow, selGlow, selRing, selRing2, hoverRing, marker,
      state: null, selected: false, hovered: false, ripe: false, phase: (FIELD_IDS.indexOf(id) + 1) * 0.9,
    };
  }

  function disposeCrop(u) {
    if (u.cropMesh) {
      u.group.remove(u.cropMesh);
      u.cropMesh.geometry?.dispose();
      u.cropMesh.dispose?.();
      u.cropMesh = null;
    }
  }

  function rebuildCrop(u, st) {
    disposeCrop(u);
    const L = u.layout;
    const rng = makeRng(9173 + FIELD_IDS.indexOf(u.id) * 733);
    const crop = st.crop || null;
    const progress = clamp(Number.isFinite(st.progress) ? st.progress : 0, 0, 100);
    const m = progress / 100;
    const status = st.status || (crop ? (m >= 0.99 ? 'ripe' : 'growing') : 'fallow');
    const ripe = status === 'ripe' || m >= 0.995;
    let built;
    let key;
    if (!crop) {
      built = buildFallowGeo(rng);
      key = 'fallow';
    } else if (crop === 'wheat') {
      built = buildWheatGeo(m, rng, ripe);
      key = 'wheat';
    } else if (crop === 'sorghum') {
      built = buildSorghumGeo(m, rng, ripe);
      key = 'sorghum';
    } else if (crop === 'oil') {
      built = buildOilGeo(m, rng, ripe);
      key = 'oil';
    } else if (crop === 'flax') {
      built = buildFlaxGeo(m, rng, ripe);
      key = 'flax';
    } else {
      built = buildBeanGeo(m, rng, ripe);
      key = 'bean';
    }

    const inst = scatterCrop(crop || 'fallow', L.w, L.d, st.fertility ?? 60, rng, m, ripe);
    const mesh = new THREE.InstancedMesh(built.geometry, cropMats[key], inst.length);
    mesh.name = 'crop-' + u.id;
    mesh.frustumCulled = false;
    mesh.receiveShadow = false;
    mesh.castShadow = false;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    const moisture = clamp(st.moisture ?? 50, 0, 100);
    const dry = smoothstep(55, 12, moisture); // 越干越黄瘦
    for (let i = 0; i < inst.length; i++) {
      const it = inst[i];
      dummy.position.set(it.x, 0.395, it.z);
      dummy.rotation.set(0, it.rot, 0);
      // 干田略矮、略瘦
      dummy.scale.set(it.s * (1 - dry * 0.12), it.s * (1 - dry * 0.2), it.s * (1 - dry * 0.12));
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      const v = it.v * (1 - dry * 0.08);
      const warm = key === 'wheat' || key === 'sorghum' ? 0.1 : key === 'oil' ? 0.05 : 0.025;
      color.setRGB(v * (1 + dry * 0.06) * (1 + warm), v * 0.99, v * (1 - dry * 0.1) * (1 - warm * 0.7));
      mesh.setColorAt(i, color);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    u.group.add(mesh);
    u.cropMesh = mesh;
    u.cropSig = key;
    return built;
  }

  function updateSign(u, st) {
    const L = u.layout;
    const cropName = st.crop ? CROP_LABEL[st.crop] || st.crop : '休耕';
    let status = '';
    if (st.crop) {
      if (st.status === 'ripe' || (st.progress ?? 0) >= 99) status = '可开镰';
      else status = Math.round(st.progress ?? 0) + '%';
    } else status = '歇一季';
    const tex = makeFieldSignTexture(L.shortName || '', cropName, L.accent, status);
    // 用短名
    u.signMat.map?.dispose();
    u.signMat.map = tex;
    u.signMat.needsUpdate = true;
    u.signTex = tex;
  }

  function setState(id, st) {
    const u = units[id];
    if (!u) return;
    const sig = [st.crop || '-', Math.round((st.progress ?? 0) / 3), st.status || '-', Math.round((st.fertility ?? 60) / 20), Math.round((st.moisture ?? 50) / 15)].join('|');
    if (sig === u.stateSig) { u.state = st; return; }
    u.state = st;
    u.stateSig = sig;
    rebuildCrop(u, st);
    // 田面颜色：湿 → 深，干 → 浅黄；休耕 → 稍浅
    const moist = clamp((st.moisture ?? 50) / 100, 0, 1);
    const dry = 1 - smoothstep(0.12, 0.72, moist);
    const col = new THREE.Color().setRGB(
      lerp(0.72, 1.16, dry) * (st.crop ? 1 : 1.08),
      lerp(0.74, 1.04, dry) * (st.crop ? 1 : 1.04),
      lerp(0.8, 0.82, dry),
    );
    u.fieldMat.color.copy(col);
    u.ripe = st.status === 'ripe' || (!!st.crop && (st.progress ?? 0) >= 99.5);
    u.ripeGlow.visible = u.ripe;
    const signSig = [st.crop || '-', Math.round((st.progress ?? 0) / 10), st.status || '-'].join('|');
    if (signSig !== u.signSig) { u.signSig = signSig; updateSign(u, st); }
  }

  function setSelected(id) {
    for (const u of Object.values(units)) {
      const on = u.id === id;
      u.selected = on;
      u.selRing.visible = on;
      u.selRing2.visible = on;
      u.selGlow.visible = on;
      u.marker.visible = on;
      if (on) { u.marker.position.y = 2.3; }
    }
  }
  function setHover(id) {
    for (const u of Object.values(units)) {
      u.hovered = u.id === id;
      u.hoverRing.visible = u.id === id && !u.selected;
    }
  }

  function update(t, dt) {
    for (const u of Object.values(units)) {
      if (u.ripe) {
        // 柔光缓缓呼吸（共享材质，同相位）
      }
      if (u.selected) {
        const ph = t * 1.6 + u.phase;
        u.marker.position.y = 2.5 + Math.sin(ph) * 0.16;
        u.marker.rotation.y = t * 0.9;
        u.marker.userData.ring.rotation.z = -t * 0.7;
        u.selRing.material.opacity = 0.82 + 0.16 * Math.sin(ph * 1.3);
        u.selGlow.material.opacity = 0.27 + 0.08 * Math.sin(ph * 1.1);
      }
    }
    if (ripeMat) ripeMat.opacity = 0.16 + 0.06 * Math.sin(t * 1.15);
  }

  return {
    units, pickables, group: groupAll,
    setState, setSelected, setHover, update,
    disposeCropFor(id) { disposeCrop(units[id]); },
    getUnit(id) { return units[id]; },
  };
}
