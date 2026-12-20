// 《紫垓 · 环外长夜》— 夜港盆地战术 3D 沙盘：程序化模型库
// 零外部素材：所有建筑 / 据点 / 单位 / 节点 / 地标 / 地形几何都由代码生成。
// 用法：createWorldScene 会从本文件取 buildTerrain / buildBuildingModel / buildDistrictModel / buildUnitModel ...

import * as THREE from '../../vendor/three.module.js';

// ────────────────────────────────────────────────────────────────────────────
// 色板 / 归属色
// ────────────────────────────────────────────────────────────────────────────
export const OWNER_COLORS = {
  player: '#7bf5df',
  vein: '#f0b35e',
  neon: '#ff5fa2',
  falcon: '#8fb4e6',
  machine: '#74efc0',
  authority: '#e4e9ff',
  rogue: '#ff8f7a',
  neutral: '#a79bb5',
};
export const OWNER_GLYPHS = {
  player: '灯', vein: '矿', neon: '霓', falcon: '隼', machine: '机', authority: '署', rogue: '潮', neutral: '?',
};
export const OWNER_NAMES = {
  player: '归灯席', vein: '深矿联合', neon: '霓虹商会', falcon: '灰隼安保',
  machine: '机工社', authority: '六署环防', rogue: '黑潮机群', neutral: '无主',
};
export function ownerColor(owner) { return OWNER_COLORS[owner] || OWNER_COLORS.neutral; }
export function ownerGlyph(owner) { return OWNER_GLYPHS[owner] || OWNER_GLYPHS.neutral; }

export const PAL = {
  void: '#07050d', night: '#0d0918', deepPurple: '#1b1228',
  metalDark: '#1e1b2c', metal: '#2e2a40', metalMid: '#413a58', metalLite: '#61587c', steel: '#7b7696', steelLite: '#a9a4c3',
  cream: '#c8bacf', bone: '#e7dce9', white: '#f2ecff',
  tholin: '#5a3a4f', tholinLite: '#7c5569', tholinDark: '#362333',
  rust: '#6d4038', amber: '#c98f52', copper: '#a86a49',
  ice: '#b6dcff', iceMid: '#7fa9dc', iceDeep: '#3f6699',
  violet: '#a77bff', violetLite: '#dcc0ff', violetDeep: '#6b4bb0',
  teal: '#58d9cf', cyan: '#7bf5df', gold: '#ffd37c', warm: '#ffb35e',
  neon: '#ff5fa2', mint: '#74efc0', blue: '#8fb4e6', cold: '#e4e9ff',
  glass: '#1b3040', glassCyan: '#2a6f77', glassWarm: '#7a5528',
};

// ────────────────────────────────────────────────────────────────────────────
// 小型数学 / 噪声（确定性，无 Math.random 依赖）
// ────────────────────────────────────────────────────────────────────────────
export function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
export function lerp(a, b, t) { return a + (b - a) * t; }
export function smoothstep(a, b, x) { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
export function hash2(x, y) {
  let h = Math.imul((x * 374761393) | 0, 668265263) ^ Math.imul((y * 1274126177) | 0, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function hash3(x, y, z) { return hash2(x + z * 57.37, y - z * 31.13); }
function vnoise2(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}
export function fbm2(x, y, oct = 4) {
  let s = 0, a = 0.5, f = 1;
  for (let i = 0; i < oct; i++) { s += a * vnoise2(x * f, y * f); f *= 2.03; a *= 0.5; }
  return s;
}

// sRGB hex → linear rgb 三元组（顶点色用线性空间）
const _linCache = new Map();
export function hexLin(hex) {
  let v = _linCache.get(hex);
  if (!v) {
    const c = new THREE.Color();
    c.setStyle(hex, THREE.SRGBColorSpace);
    v = [c.r, c.g, c.b];
    _linCache.set(hex, v);
  }
  return v;
}
function mixLin(a, b, t) { return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }
function mulLin(a, k) { return [a[0] * k, a[1] * k, a[2] * k]; }

// ────────────────────────────────────────────────────────────────────────────
// 共享材质
// ────────────────────────────────────────────────────────────────────────────
export const MAT = {
  lit: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.2 }),
  emit: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, fog: true }),
  terrain: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, metalness: 0.02 }),
};
const _accentMats = new Map();
export function accentMat(owner) {
  const hex = ownerColor(owner);
  let m = _accentMats.get(hex);
  if (!m) {
    m = new THREE.MeshBasicMaterial({ color: hex, toneMapped: false, fog: true });
    _accentMats.set(hex, m);
  }
  return m;
}
export function disposeSharedMaterials() {
  for (const m of _accentMats.values()) m.dispose();
  _accentMats.clear();
}

// ────────────────────────────────────────────────────────────────────────────
// 程序化几何 builder：把很多小零件 merge 成 1 个 lit + 1 个 emit + 1 个 accent 网格
// ────────────────────────────────────────────────────────────────────────────
const _m4 = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _v = new THREE.Vector3();
const _s = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _dir = new THREE.Vector3();

const GEO = {
  box: new THREE.BoxGeometry(1, 1, 1),
  ico1: new THREE.IcosahedronGeometry(0.5, 1),
  ico0: new THREE.IcosahedronGeometry(0.5, 0),
  sph: new THREE.SphereGeometry(0.5, 12, 8),
  circle: new THREE.CircleGeometry(0.5, 28),
  plane: new THREE.PlaneGeometry(1, 1),
};
const _geoCache = new Map();
function cylGeo(rTop, rBot, seg) {
  const k = `c:${rTop.toFixed(3)}:${rBot.toFixed(3)}:${seg}`;
  let g = _geoCache.get(k);
  if (!g) { g = new THREE.CylinderGeometry(Math.max(rTop, 0.0005), Math.max(rBot, 0.0005), 1, seg); _geoCache.set(k, g); }
  return g;
}
function torusGeo(R, tube, radial = 5, tubular = 22) {
  const k = `t:${R.toFixed(3)}:${tube.toFixed(3)}:${radial}:${tubular}`;
  let g = _geoCache.get(k);
  if (!g) { g = new THREE.TorusGeometry(R, tube, radial, tubular); _geoCache.set(k, g); }
  return g;
}
export function disposeGeometryCaches() {
  for (const g of _geoCache.values()) g.dispose();
  _geoCache.clear();
  for (const g of Object.values(GEO)) g.dispose();
}

function pushGeo(batch, geo, matrix, rgb) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  g.applyMatrix4(matrix);
  const p = g.attributes.position.array;
  const n = g.attributes.normal.array;
  const len = p.length;
  const pos = new Float32Array(len), nor = new Float32Array(len), col = new Float32Array(len);
  pos.set(p); nor.set(n);
  for (let i = 0; i < len; i += 3) { col[i] = rgb[0]; col[i + 1] = rgb[1]; col[i + 2] = rgb[2]; }
  batch.push({ pos, nor, col, tri: len / 9 });
  g.dispose();
}

function mergeBatch(parts, material) {
  if (!parts || !parts.length) return null;
  let len = 0;
  for (const p of parts) len += p.pos.length;
  const pos = new Float32Array(len), nor = new Float32Array(len), col = new Float32Array(len);
  let off = 0;
  for (const p of parts) { pos.set(p.pos, off); nor.set(p.nor, off); col.set(p.col, off); off += p.pos.length; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeBoundingSphere();
  const mesh = new THREE.Mesh(g, material);
  mesh.frustumCulled = true;
  return mesh;
}

export class Builder {
  constructor(owner = 'player') {
    this.owner = owner;
    this.lit = [];
    this.emit = [];
    this.accent = [];
    this.raws = [];
    this._subs = [];
    this.glows = [];
    this.emitters = [];
    this.spinners = [];
    this.triangles = 0;
    this.emitScale = 1;
  }

  _add(geo, color, x, y, z, o, sx = 1, sy = 1, sz = 1) {
    const mat = o.mat || 'lit';
    const batch = mat === 'emit' ? this.emit : mat === 'accent' ? this.accent : this.lit;
    let rgb;
    if (mat === 'accent') rgb = [1, 1, 1];
    else rgb = typeof color === 'string' ? hexLin(color) : color;
    const sh = (o.shade ?? 1) * (mat === 'emit' ? this.emitScale : 1);
    if (sh !== 1) rgb = [rgb[0] * sh, rgb[1] * sh, rgb[2] * sh];
    const sc = o.scale ?? 1;
    _e.set(o.rx || 0, o.ry || 0, o.rz || 0, 'YXZ');
    _q.setFromEuler(_e);
    _v.set(x, y, z);
    _s.set(sx * sc, sy * sc, sz * sc);
    _m4.compose(_v, _q, _s);
    pushGeo(batch, geo, _m4, rgb);
  }

  box(w, h, d, color, x = 0, y = 0, z = 0, o = {}) { this._add(GEO.box, color, x, y, z, o, w, h, d); return this; }
  cyl(r, h, color, x = 0, y = 0, z = 0, o = {}) {
    this._add(cylGeo(0.5, 0.5, o.seg || 10), color, x, y, z, o, r * 2, h, r * 2); return this;
  }
  cy(rTop, rBot, h, color, x = 0, y = 0, z = 0, o = {}) {
    this._add(cylGeo(rTop, rBot, o.seg || 10), color, x, y, z, o, 1, h, 1); return this;
  }
  cone(r, h, color, x = 0, y = 0, z = 0, o = {}) {
    this._add(cylGeo(0.001, 0.5, o.seg || 8), color, x, y, z, o, r * 2, h, r * 2); return this;
  }
  sph(r, color, x = 0, y = 0, z = 0, o = {}) { this._add(GEO.sph, color, x, y, z, o, r * 2, r * 2, r * 2); return this; }
  ico(r, color, x = 0, y = 0, z = 0, o = {}) {
    const g = o.detail ? GEO.ico1 : GEO.ico0;
    this._add(g, color, x, y, z, o, r * 2 * (o.sx ?? 1), r * 2 * (o.sy ?? 1), r * 2 * (o.sz ?? 1)); return this;
  }
  torus(R, tube, color, x = 0, y = 0, z = 0, o = {}) {
    const flat = o.flat !== false;
    const oo = { ...o, rx: (o.rx || 0) + (flat ? Math.PI / 2 : 0) };
    this._add(torusGeo(R, tube, o.radial || 5, o.tubular || 22), color, x, y, z, oo, 1, 1, 1); return this;
  }
  disc(r, color, x = 0, y = 0, z = 0, o = {}) {
    const oo = { ...o, mat: o.mat || 'emit', rx: (o.rx || 0) - Math.PI / 2 };
    this._add(GEO.circle, color, x, y, z, oo, r * 2, r * 2, 1); return this;
  }
  /** 两点之间的方截面梁（桁架 / 桅杆 / 斜撑 / 悬臂） */
  bar(x1, y1, z1, x2, y2, z2, thick, color, o = {}) {
    const dx = x2 - x1, dy = y2 - y1, dz = z2 - z1;
    const len = Math.hypot(dx, dy, dz) || 0.001;
    const mat = o.mat || 'lit';
    const batch = mat === 'emit' ? this.emit : mat === 'accent' ? this.accent : this.lit;
    let rgb = mat === 'accent' ? [1, 1, 1] : (typeof color === 'string' ? hexLin(color) : color);
    const sh = o.shade ?? 1;
    if (sh !== 1) rgb = [rgb[0] * sh, rgb[1] * sh, rgb[2] * sh];
    _v.set((x1 + x2) / 2, (y1 + y2) / 2, (z1 + z2) / 2);
    _q.setFromUnitVectors(_up, _dir.set(dx / len, dy / len, dz / len));
    _s.set(thick, len, thick);
    _m4.compose(_v, _q, _s);
    pushGeo(batch, GEO.box, _m4, rgb);
    return this;
  }
  /** 裸网格：用于需要独立材质 / 动画的部件（旋转环、光束、旗帜等） */
  raw(obj, opts = {}) { this.raws.push({ obj, accent: !!opts.accent }); return obj; }
  /** 子 builder：返回独立 group，可绕自身原点旋转/扫掠 */
  sub(x = 0, y = 0, z = 0, o = {}) {
    const s = new Builder(this.owner);
    s._sub = { x, y, z, spin: o.spin || null, name: o.name || '' };
    this._subs.push(s);
    return s;
  }
  /** 加一个会旋转的简单零件（挂在当前位置） */
  spinRaw(obj, spec) { this.raws.push({ obj, accent: false, spin: { obj, ...spec } }); return obj; }
  glow(x, y, z, size, color, o = {}) {
    this.glows.push({ x, y, z, size, color, phase: o.phase ?? hash2(x * 13 + y * 7, z * 11) * 6.283, speed: o.speed ?? 1.2, pulse: o.pulse ?? 0.18, alpha: o.alpha ?? 1 });
    return this;
  }
  emitter(x, y, z, o = {}) {
    this.emitters.push({ x, y, z, rate: o.rate ?? 3, size: o.size ?? 0.22, life: o.life ?? 2.2, rise: o.rise ?? 0.55, spread: o.spread ?? 0.12, color: o.color ?? '#cfd8ff', alpha: o.alpha ?? 0.3, sway: o.sway ?? 0.25 });
    return this;
  }
  build(meta = {}) {
    const group = new THREE.Group();
    const accentMeshes = [];
    const spinners = [];
    const tri = { lit: 0, emit: 0, accent: 0 };

    const fill = (b, grp) => {
      const lm = mergeBatch(b.lit, MAT.lit);
      if (lm) { lm.castShadow = true; lm.receiveShadow = true; grp.add(lm); tri.lit += lm.geometry.attributes.position.count / 3; }
      const em = mergeBatch(b.emit, MAT.emit);
      if (em) { grp.add(em); tri.emit += em.geometry.attributes.position.count / 3; }
      const am = mergeBatch(b.accent, accentMat(b.owner));
      if (am) { grp.add(am); accentMeshes.push(am); tri.accent += am.geometry.attributes.position.count / 3; }
      for (const r of b.raws) {
        grp.add(r.obj);
        if (r.accent) accentMeshes.push(r.obj);
        if (r.spin) spinners.push({ obj: r.spin.obj, ...r.spin });
      }
      if (b.spinners) for (const s of b.spinners) spinners.push(s);
      for (const s of b._subs) {
        const g = new THREE.Group();
        g.position.set(s._sub.x, s._sub.y, s._sub.z);
        fill(s, g);
        grp.add(g);
        if (s._sub.spin) spinners.push({ obj: g, ...s._sub.spin });
      }
      return b;
    };
    fill(this, group);
    this.triangles = tri.lit + tri.emit + tri.accent;

    const out = {
      group, owner: this.owner, accentMeshes, spinners,
      glows: this.glows.slice(), emitters: this.emitters.slice(),
      triangles: this.triangles,
      kind: meta.kind || 'prop', type: meta.type || '', id: meta.id || '',
      top: meta.top ?? 2, labelY: meta.labelY ?? (meta.top ?? 2) + 0.6, barY: meta.barY ?? (meta.top ?? 2) + 0.45,
      label: meta.label || '', radius: meta.radius ?? 0.7,
      accentOffsets: meta.accentOffsets || null,
    };
    return out;
  }
}

export function applyOwner(meta, owner) {
  if (meta.owner === owner) return;
  meta.owner = owner;
  const mat = accentMat(owner);
  for (const m of meta.accentMeshes) {
    if (m && m.material && m.material.userData && m.material.userData.__accent) { /* shared */ }
    if (m) m.material = mat;
  }
}

// ────────────────────────────────────────────────────────────────────────────
// 六边格地形数据（与 worldScene 放置共用）
// ────────────────────────────────────────────────────────────────────────────
export const HEX_CORNERS = [[0, -1], [0.8660254, -0.5], [0.8660254, 0.5], [0, 1], [-0.8660254, 0.5], [-0.8660254, -0.5]];
export const WATER_Y = 0.015;
export const SKIRT_Y = -0.62;

export function tileElev(map, c, r) {
  const t = map.terrain?.[r]?.[c] || 'p';
  const n = hash2(c * 13.7 + 1.3, r * 7.1 + 2.7);
  switch (t) {
    case 'p': return 0.20 + n * 0.16;
    case 'b': return 0.055 + n * 0.05;
    case 'c': return 0.26 + n * 0.08;
    case 'r': return 0.52 + n * 0.22;
    case 'w': return WATER_Y;
    case 'x': return 0.30 + n * 0.05;
    default: return 0.25;
  }
}
export function craterDepth(c, r) { return 0.34 + hash2(c * 3.1 + 9.2, r * 5.7 + 2.6) * 0.26; }
/** 实体（单位/建筑）落脚的表面高度。 */
export function surfaceY(map, c, r) {
  const t = map.terrain?.[r]?.[c] || 'p';
  const e = tileElev(map, c, r);
  if (t === 'c') return e - craterDepth(c, r) * 0.5;
  if (t === 'w') return WATER_Y;
  return e;
}

const TERRAIN_COLORS = {
  p: ['#442c40', '#69465d', '#90667c', '#b894a4'],
  b: ['#8a7ca0', '#c0aed2', '#e0d2ec', '#f5ecfb'],
  c: ['#21152d', '#433055', '#917294', '#cbb0c7'],
  r: ['#33243f', '#54405f', '#7e6690', '#b7a1c8'],
  w: ['#0b2630', '#123a46', '#1e5660', '#2d7d80'],
  x: ['#3f2a40', '#62415d', '#86637f', '#b090b6'],
};

// ────────────────────────────────────────────────────────────────────────────
// 地形网格（棋盘 + 外圈荒原 + 断崖 + 冰脊 + 湖面 + 小物件）
// ────────────────────────────────────────────────────────────────────────────
export function buildTerrain({ map, toWorld, waterMat, groundTex, groundBump }) {
  const cols = map.cols, rows = map.rows;
  const P = [], N = [], U = [], C = []; // 主地形（顶点色 + UV）
  const W = []; // 外围填充
  const landTris = { n: 0 };

  function tri(a, b, c, na, nb, nc, ua, ub, uc, ca, cb, cc) {
    P.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    N.push(na[0], na[1], na[2], nb[0], nb[1], nb[2], nc[0], nc[1], nc[2]);
    U.push(ua[0], ua[1], ub[0], ub[1], uc[0], uc[1]);
    C.push(ca[0], ca[1], ca[2], cb[0], cb[1], cb[2], cc[0], cc[1], cc[2]);
  }
  const up = [0, 1, 0];

  function topHex(cx, cz, elev, colBase, colMid, colHi, seed, crown = 0.05) {
    const cB = hexLin(colBase), cM = hexLin(colMid), cH = hexLin(colHi);
    const sz = 7.2;
    const uv = (x, z) => [x / sz, z / sz];
    const cy = elev + crown * 0.8;
    const ringY = (k) => elev + crown * (0.5 + 0.5 * hash3(seed, k, 3)) + (hash3(seed, k, 7) - 0.5) * 0.045;
    const midY = (k) => elev + crown * 0.35 + (hash3(seed, k, 11) - 0.5) * 0.04;
    const center = [cx, cy, cz];
    const mids = [], rims = [];
    for (let k = 0; k < 6; k++) {
      const [hx, hz] = HEX_CORNERS[k];
      const mR = 0.60, rR = 1.0;
      mids.push([cx + hx * mR, midY(k), cz + hz * mR]);
      rims.push([cx + hx * rR, ringY(k), cz + hz * rR]);
    }
    const mix = (a, b, t) => mixLin(a, b, clamp(t, 0, 1));
    const cCenter = mix(cB, cM, 0.35 + 0.3 * hash3(seed, 1, 5));
    for (let k = 0; k < 6; k++) {
      const kn = (k + 1) % 6;
      const m0 = mids[k], m1 = mids[kn], r0 = rims[k], r1 = rims[kn];
      const cm0 = mix(cB, cM, 0.45 + 0.4 * hash3(seed, k, 21));
      const cm1 = mix(cB, cM, 0.45 + 0.4 * hash3(seed, k + 1, 21));
      const cr0 = mix(cM, cH, 0.25 + 0.5 * hash3(seed, k, 31));
      const cr1 = mix(cM, cH, 0.25 + 0.5 * hash3(seed, k + 1, 31));
      // center fan
      tri(center, m0, m1, up, up, up, uv(cx, cz), uv(m0[0], m0[2]), uv(m1[0], m1[2]), cCenter, cm0, cm1);
      // mid → rim
      tri(m0, r0, r1, up, up, up, uv(m0[0], m0[2]), uv(r0[0], r0[2]), uv(r1[0], r1[2]), cm0, cr0, cr1);
      tri(m0, r1, m1, up, up, up, uv(m0[0], m0[2]), uv(r1[0], r1[2]), uv(m1[0], m1[2]), cm0, cr1, cm1);
    }
  }

  function topCrater(cx, cz, elev, seed) {
    // 用 tile 坐标的 seed 更稳定
    const dp = 0.42 + hash2(seed * 3.1 + 9.2, seed * 5.7 + 2.6) * 0.28;
    const t = TERRAIN_COLORS.c;
    const cDeep = hexLin('#150e21'), cIn = hexLin('#332245'), cSlope = hexLin(t[2]), cRim = hexLin(t[3]);
    const sz = 7.2, uv = (x, z) => [x / sz, z / sz];
    const nrm = (x, y, z) => { const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; };
    const centerY = elev - dp;
    const center = [cx, centerY, cz];
    const ringA = [], ringB = [], ringC = [];
    const nA = [], nB = [], nC = [];
    for (let k = 0; k < 6; k++) {
      const [hx, hz] = HEX_CORNERS[k];
      const wob = 0.9 + 0.2 * hash3(seed, k, 17);
      ringA.push([cx + hx * 0.42 * wob, elev - dp * 0.68 + (hash3(seed, k, 4) - 0.5) * 0.03, cz + hz * 0.42 * wob]);
      ringB.push([cx + hx * 0.80 * wob, elev + 0.13 + (hash3(seed, k, 9) - 0.5) * 0.07, cz + hz * 0.80 * wob]);
      ringC.push([cx + hx * 1.0, elev + 0.0 + (hash3(seed, k, 14) - 0.5) * 0.05, cz + hz * 1.0]);
      // 内壁朝井心倾斜，rim 朝外；给足法线对比，凹坑才有体积
      nA.push(nrm(-hx * 1.0, 1.0, -hz * 1.0));
      nB.push(nrm(hx * 0.42, 1.0, hz * 0.42));
      nC.push(nrm(hx * 0.14, 1.0, hz * 0.14));
    }
    const cCenter = mulLin(cDeep, 1.0);
    const upN = [0, 1, 0];
    for (let k = 0; k < 6; k++) {
      const kn = (k + 1) % 6;
      const a0 = ringA[k], a1 = ringA[kn], b0 = ringB[k], b1 = ringB[kn], c0 = ringC[k], c1 = ringC[kn];
      const dark = mixLin(cIn, cDeep, 0.35 + 0.3 * hash3(seed, k, 5));
      const dark1 = mixLin(cIn, cDeep, 0.35 + 0.3 * hash3(seed, kn, 5));
      const sl = mixLin(cIn, cSlope, 0.62 + 0.28 * hash3(seed, k, 6));
      const sl1 = mixLin(cIn, cSlope, 0.62 + 0.28 * hash3(seed, kn, 6));
      const rm = mixLin(cSlope, cRim, 0.55 + 0.42 * hash3(seed, k, 8));
      const rm1 = mixLin(cSlope, cRim, 0.55 + 0.42 * hash3(seed, kn, 8));
      tri(center, a0, a1, upN, nA[k], nA[kn], uv(cx, cz), uv(a0[0], a0[2]), uv(a1[0], a1[2]), cCenter, dark, dark1);
      tri(a0, b0, b1, nA[k], nB[k], nB[kn], uv(a0[0], a0[2]), uv(b0[0], b0[2]), uv(b1[0], b1[2]), dark, sl, sl1);
      tri(a0, b1, a1, nA[k], nB[kn], nA[kn], uv(a0[0], a0[2]), uv(b1[0], b1[2]), uv(a1[0], a1[2]), dark, sl1, dark1);
      tri(b0, c0, c1, nB[k], nC[k], nC[kn], uv(b0[0], b0[2]), uv(c0[0], c0[2]), uv(c1[0], c1[2]), sl, rm, rm1);
      tri(b0, c1, b1, nB[k], nC[kn], nB[kn], uv(b0[0], b0[2]), uv(c1[0], c1[2]), uv(b1[0], b1[2]), sl, rm1, sl1);
    }
    return { centerY, rimY: elev, depth: dp };
  }

  function addWalls(cx, cz, eTop, cTop, cLow, seed, flare = 1.0) {
    const bc = hexLin(cLow);
    for (let k = 0; k < 6; k++) {
      const kn = (k + 1) % 6;
      const a = HEX_CORNERS[k], b = HEX_CORNERS[kn];
      const topA = [cx + a[0], eTop + (hash3(seed, k, 2) - 0.5) * 0.03, cz + a[1]];
      const topB = [cx + b[0], eTop + (hash3(seed, kn, 2) - 0.5) * 0.03, cz + b[1]];
      const out = 1.035 * flare;
      const midY = lerp(eTop, SKIRT_Y, 0.45);
      const mA = [cx + a[0] * out, midY, cz + a[1] * out];
      const mB = [cx + b[0] * out, midY, cz + b[1] * out];
      const botA = [cx + a[0] * 1.07 * flare, SKIRT_Y, cz + a[1] * 1.07 * flare];
      const botB = [cx + b[0] * 1.07 * flare, SKIRT_Y, cz + b[1] * 1.07 * flare];
      const ct = hexLin(cTop), cd = mixLin(ct, bc, 0.55);
      // 法线：朝外
      const nx = (a[0] + b[0]) * 0.5, nz = (a[1] + b[1]) * 0.5;
      const nl = Math.hypot(nx, nz) || 1;
      const n = [nx / nl * 0.94, 0.34, nz / nl * 0.94];
      const uva = [a[0] * 0.14 + 0.5, 0.5], uvb = [b[0] * 0.14 + 0.5, 0.5];
      const uvm = (x) => [x, 0.72];
      // 上段
      tri(topA, mA, mB, n, n, n, uva, [uva[0], 0.7], [uvb[0], 0.7], ct, mulLin(ct, 0.62), mulLin(ct, 0.62));
      tri(topA, mB, topB, n, n, n, uva, [uvb[0], 0.7], uvb, ct, mulLin(ct, 0.62), ct);
      // 下段
      const cLowTint = mulLin(cd, 0.8);
      tri(mA, botA, botB, n, n, n, [uva[0], 0.7], [uva[0], 1], [uvb[0], 1], cLowTint, bc, bc);
      tri(mA, botB, mB, n, n, n, [uva[0], 0.7], [uvb[0], 1], [uvb[0], 0.7], cLowTint, bc, cLowTint);
    }
  }

  // —— 湖面几何（单独 mesh）————
  const wPos = [], wUV = [], wShore = [];
  const wIdx = [];
  function addWaterHex(cx, cz, seed) {
    const base = wPos.length / 3;
    wPos.push(cx, WATER_Y, cz); wUV.push(cx / 6.5, cz / 6.5); wShore.push(0);
    for (let k = 0; k < 6; k++) {
      const [hx, hz] = HEX_CORNERS[k];
      wPos.push(cx + hx * 1.0, WATER_Y, cz + hz * 1.0);
      wUV.push((cx + hx) / 6.5, (cz + hz) / 6.5);
      wShore.push(1);
    }
    for (let k = 0; k < 6; k++) wIdx.push(base, base + 1 + k, base + 1 + ((k + 1) % 6));
  }

  // —— 遍历所有格子 ——
  const elevLookup = new Map();
  const craterPools = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const t = map.terrain[r][c];
      const { x: cx, z: cz } = toWorld(c, r);
      const e = tileElev(map, c, r);
      elevLookup.set(`${c},${r}`, e);
      const seed = c * 131 + r * 37 + 5;
      const tc = TERRAIN_COLORS[t] || TERRAIN_COLORS.p;

      if (t === 'w') {
        addWaterHex(cx, cz, seed);
        addWalls(cx, cz, e, tc[1], tc[0], seed, 1.0);
        continue;
      }
      if (t === 'c') {
        const cr = topCrater(cx, cz, e, seed);
        addWalls(cx, cz, cr.rimY, tc[2], tc[0], seed);
        // 少数撞击坑底有一汪荧蓝冰池
        if (hash2(c * 3.3 + 1.7, r * 5.9 + 2.2) < 0.24) {
          const py = cr.centerY + 0.035;
          // 用 emit 圆盘做亮池：这里单独记录，稍后用独立材质加
          craterPools.push({ x: cx + (hash2(c + 5, r) - 0.5) * 0.12, z: cz + (hash2(c, r + 5) - 0.5) * 0.12, y: py, r: 0.13 + 0.07 * hash2(c, r) });
        }
        continue;
      }
      // plain / salt / ridge base / crystal
      const crown = t === 'b' ? 0.02 : t === 'r' ? 0.06 : 0.055;
      topHex(cx, cz, e, tc[0], tc[1], tc[2], seed, crown);
      addWalls(cx, cz, e, t === 'b' ? tc[2] : tc[1], t === 'b' ? tc[1] : tc[0], seed);
    }
  }

  // —— 外围荒原：紧贴棋盘外缘的有机岩盘；北侧收窄，给星空 / 极光 / 带环行星让出画面 ——
  let edgeRadius = null;
  {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const w = toWorld(c, r);
      minX = Math.min(minX, w.x - 0.9); maxX = Math.max(maxX, w.x + 0.9);
      minZ = Math.min(minZ, w.z - 0.9); maxZ = Math.max(maxZ, w.z + 0.9);
    }
    const rectHalf = (th) => {
      const cs = Math.abs(Math.cos(th)), sn = Math.abs(Math.sin(th));
      const tx = cs > 1e-4 ? Math.max(Math.abs(minX), Math.abs(maxX)) / cs : 1e9;
      const tz = sn > 1e-4 ? Math.max(Math.abs(minZ), Math.abs(maxZ)) / sn : 1e9;
      return Math.min(tx, tz);
    };
    const northness = (th) => Math.max(0, -Math.sin(th)); // 画面上方 = -z
    const edgeMargin = (th) => {
      const n = vnoise2(Math.cos(th) * 2.7 + 8.1, Math.sin(th) * 2.7 + 3.3);
      const n2 = vnoise2(Math.cos(th) * 5.9 + 2.2, Math.sin(th) * 5.9 + 7.7);
      return 1.55 + n * 1.7 + n2 * 0.75 - northness(th) * 1.05;
    };
    edgeRadius = (th) => rectHalf(th) + 0.42 + edgeMargin(th);

    const na = 104, nr = 10;
    const grid = [];
    const colA = hexLin('#211729'), colB = hexLin('#3a2a45'), colC = hexLin('#675377'), colF = hexLin('#9a8bb3');
    for (let i = 0; i <= na; i++) {
      const th = (i / na) * Math.PI * 2;
      const r0 = Math.max(4.5, rectHalf(th) - 0.4);
      const r1 = edgeRadius(th);
      const row = [];
      for (let j = 0; j <= nr; j++) {
        const u = j / nr;
        const rr = r0 + u * (r1 - r0);
        const nx = Math.cos(th), nz = Math.sin(th);
        const n1 = fbm2(nx * 3.4 + 17, nz * 3.4 + 5, 3);
        const n2 = fbm2(nx * 8.5 + 5, nz * 8.5 + 2, 2);
        let y = -0.78;
        const rise = smoothstep(0.28, 0.66, u) * (0.34 + 0.8 * n1);
        const ridge = Math.exp(-(((u - 0.70) / 0.13) ** 2)) * (0.28 + 1.3 * n1 * n1 + 0.72 * n2 * n2);
        y += rise + ridge;
        if (u > 0.86) {
          const f = smoothstep(0.86, 1.0, u);
          y = lerp(y, -3.1, f * f);
        }
        row.push({ x: nx * rr, y, z: nz * rr, u, th, rr });
      }
      grid.push(row);
    }
    const colAt = (p) => {
      const h = fbm2(p.x * 0.35 + 3, p.z * 0.35 + 8, 3);
      const hi = smoothstep(0.5, 0.92, h + (p.y + 0.5) * 0.22);
      const c0 = mixLin(colA, colB, 0.35 + 0.5 * h);
      return mixLin(c0, mixLin(colC, colF, 0.35 + 0.5 * hash2(p.x * 2.3, p.z * 2.1)), hi * 0.66);
    };
    const uv = (p) => [p.x / 7.2, p.z / 7.2];
    for (let i = 0; i < na; i++) {
      for (let j = 0; j < nr; j++) {
        const p00 = grid[i][j], p10 = grid[i + 1][j], p01 = grid[i][j + 1], p11 = grid[i + 1][j + 1];
        const A = [p00.x, p00.y, p00.z], B = [p10.x, p10.y, p10.z], Cc = [p11.x, p11.y, p11.z], D = [p01.x, p01.y, p01.z];
        tri(A, D, Cc, up, up, up, uv(p00), uv(p01), uv(p11), colAt(p00), colAt(p01), colAt(p11));
        tri(A, Cc, B, up, up, up, uv(p00), uv(p11), uv(p10), colAt(p00), colAt(p11), colAt(p10));
      }
    }
    // 外侧断崖：从边缘环下垂（浮空岩盘的侧壁）
    const cliffTop = [], cliffBot = [];
    for (let i = 0; i <= na; i++) {
      const p = grid[i][nr];
      const th = p.th;
      cliffTop.push([p.x, p.y, p.z]);
      const rr = p.rr * 1.02;
      cliffBot.push([Math.cos(th) * rr, -6.6 - 0.9 * hash2(i, 5), Math.sin(th) * rr]);
    }
    const dark = hexLin('#0c0814'), mid = hexLin('#1b1328');
    for (let i = 0; i < na; i++) {
      const a0 = cliffTop[i], a1 = cliffTop[i + 1], b0 = cliffBot[i], b1 = cliffBot[i + 1];
      const nx = Math.cos(grid[i][nr].th), nz = Math.sin(grid[i][nr].th);
      const n = [nx * 0.85, 0.45, nz * 0.85];
      tri(a0, b0, b1, n, n, n, uv({ x: a0[0], z: a0[2] }), uv({ x: b0[0], z: b0[2] }), uv({ x: b1[0], z: b1[2] }), mid, dark, dark);
      tri(a0, b1, a1, n, n, n, uv({ x: a0[0], z: a0[2] }), uv({ x: b1[0], z: b1[2] }), uv({ x: a1[0], z: a1[2] }), mid, dark, mid);
    }
  }

  const mainGeo = new THREE.BufferGeometry();
  mainGeo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  mainGeo.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  mainGeo.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  mainGeo.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  mainGeo.computeBoundingSphere();

  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.93, metalness: 0.04,
    map: groundTex || null, bumpMap: groundBump || null, bumpScale: 0.055,
  });
  const terrainMesh = new THREE.Mesh(mainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  terrainMesh.name = 'terrain';

  const group = new THREE.Group();
  group.add(terrainMesh);

  // 湖面
  const waterGeo = new THREE.BufferGeometry();
  waterGeo.setAttribute('position', new THREE.Float32BufferAttribute(wPos, 3));
  waterGeo.setAttribute('uv', new THREE.Float32BufferAttribute(wUV, 2));
  waterGeo.setAttribute('aShore', new THREE.Float32BufferAttribute(wShore, 1));
  waterGeo.setIndex(wIdx);
  waterGeo.computeVertexNormals();
  let waterMesh = null;
  if (waterMat && wPos.length) {
    waterMesh = new THREE.Mesh(waterGeo, waterMat);
    waterMesh.renderOrder = 2;
    group.add(waterMesh);
  }

  // 撞击坑底的荧蓝冰池
  if (craterPools.length) {
    const mat = new THREE.MeshBasicMaterial({ color: '#289e9b', toneMapped: false, transparent: true, opacity: 0.62 });
    const ringMat = new THREE.MeshBasicMaterial({ color: '#7ff2e8', toneMapped: false, transparent: true, opacity: 0.4 });
    const poolGeo = new THREE.CircleGeometry(1, 7);
    const rimGeo = new THREE.RingGeometry(0.82, 1.0, 7);
    for (const p of craterPools) {
      const m = new THREE.Mesh(poolGeo, mat);
      m.rotation.x = -Math.PI / 2; m.rotation.z = p.x * 2.3;
      m.position.set(p.x, p.y, p.z);
      m.scale.set(p.r * 2, p.r * 2, 1);
      m.renderOrder = 2;
      group.add(m);
      const r = new THREE.Mesh(rimGeo, ringMat);
      r.rotation.x = -Math.PI / 2; r.rotation.z = p.x * 2.3;
      r.position.set(p.x, p.y + 0.008, p.z);
      r.scale.set(p.r * 2.15, p.r * 2.15, 1);
      r.renderOrder = 2;
      group.add(r);
    }
  }

  return {
    group, terrainMesh, waterMesh,
    elevAt: (c, r) => elevLookup.get(`${c},${r}`) ?? 0.2,
    edgeRadius,
    craterPools,
  };
}

// ────────────────────────────────────────────────────────────────────────────
// 冰脊 / 晶体 / 岩石 等合并几何（用于棋盘上的 r、x 地块 + 外围装饰）
// ────────────────────────────────────────────────────────────────────────────
export function buildRidges({ map, toWorld, surfaceAt }) {
  // 把棋盘上的 r / x 地块的大晶体与石块用统一 builder 生成（静态 → 可合批）
  const b = new Builder('player');
  const rocks = []; // {x,z,y,s,ry,color}
  const crystals = [];
  for (let r = 0; r < map.rows; r++) {
    for (let c = 0; c < map.cols; c++) {
      const t = map.terrain[r][c];
      if (t !== 'r' && t !== 'x') continue;
      const { x: cx, z: cz } = toWorld(c, r);
      const e = surfaceAt(c, r);
      if (t === 'r') {
        const n = 6 + Math.floor(hash2(c * 7.3 + 1, r * 9.1 + 4) * 4);
        // 主峰
        const mainH = 2.0 + hash2(c + 3, r + 11) * 1.3;
        addSpire(b, cx + (hash2(c, r) - 0.5) * 0.2, cz + (hash2(c + 9, r) - 0.5) * 0.2, e - 0.05, 0.32, mainH, '#9c84d6', '#efe5ff', '#c7b6f0');
        // 次峰
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2 + hash2(c, r + i) * 1.5;
          const rr = 0.34 + 0.34 * hash2(c + i * 3, r + 2);
          const h = 0.7 + 1.25 * hash2(c + i * 7, r + 5);
          addSpire(b, cx + Math.cos(a) * rr, cz + Math.sin(a) * rr, e - 0.04, 0.13 + 0.13 * hash2(c + i, r + 9), h, '#7560b4', '#e2d5ff', '#b9a4e8');
        }
        // 雪 / 岩脚
        for (let i = 0; i < 4; i++) {
          const a = hash2(c + i * 11, r + 4) * Math.PI * 2;
          const rr = 0.55 + 0.3 * hash2(c + i, r + 13);
          rocks.push({ x: cx + Math.cos(a) * rr, z: cz + Math.sin(a) * rr, y: e + 0.02, s: 0.18 + 0.14 * hash2(i, c), color: i % 2 ? '#3a2b4c' : '#7d6a94', ry: a });
        }
      } else if (t === 'x') {
        // 堇晶露头：晶体朝边缘散开，中心留给可能建在上面的井
        const n = 7;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2 + 0.4;
          const rr = 0.58 + 0.2 * hash2(c + i * 5, r + 3);
          const h = 0.55 + 0.85 * hash2(c + i * 3, r + 8);
          addSpire(b, cx + Math.cos(a) * rr, cz + Math.sin(a) * rr, e - 0.03, 0.1 + 0.08 * hash2(i, c), h, '#7d54c9', '#eed9ff', '#b88bff');
          crystals.push({ x: cx + Math.cos(a) * rr, z: cz + Math.sin(a) * rr, y: e + h * 0.75 });
        }
        b.glow(cx, e + 0.5, cz, 1.5, '#b77dff', { phase: 1.2, speed: 1.1 });
      }
    }
  }
  const meta = b.build({ kind: 'ridges' });
  meta.group.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return { group: meta.group, glows: meta.glows, crystals };
}

function addSpire(b, x, z, yBase, r, h, colBody, colTip, colMid) {
  // 六棱晶柱（下粗上细）+ 尖顶
  b.cy(r * 0.82, r, h * 0.62, colBody, x, yBase + h * 0.31, z, { seg: 6, ry: (x * 3.1 + z * 5.3) % 3 });
  b.cy(r * 0.82, r * 0.82, h * 0.14, colMid, x, yBase + h * 0.69, z, { seg: 6, ry: (x * 3.1 + z * 5.3) % 3 });
  b.cone(r * 0.82, h * 0.24, colTip, x, yBase + h * 0.88, z, { seg: 6, ry: (x * 3.1 + z * 5.3) % 3 });
}

// ────────────────────────────────────────────────────────────────────────────
// 石块 / 碎冰 实例化（棋盘地表细节）
// ────────────────────────────────────────────────────────────────────────────
export function buildScatter({ map, toWorld, surfaceAt }) {
  const list = [];
  const iceList = [];
  for (let r = 0; r < map.rows; r++) {
    for (let c = 0; c < map.cols; c++) {
      const t = map.terrain[r][c];
      if (t === 'w') continue;
      const { x: cx, z: cz } = toWorld(c, r);
      const e = surfaceAt(c, r);
      const count = t === 'r' ? 2 : t === 'c' ? 3 : 4;
      for (let i = 0; i < count; i++) {
        const a = hash2(c * 17 + i * 5.3, r * 11 + i * 2.7) * Math.PI * 2;
        const rr = 0.34 + 0.55 * hash2(c * 3 + i * 7.1, r * 5 + i);
        const s = 0.055 + 0.11 * hash2(c * 7 + i, r * 13 + i * 3);
        const isIce = (t === 'b' || t === 'c' || t === 'r') ? hash2(c + i * 9, r + i * 4) < 0.5 : hash2(c + i * 9, r + i * 4) < 0.16;
        const item = { x: cx + Math.cos(a) * rr, y: e + 0.015, z: cz + Math.sin(a) * rr, s, ry: a * 2, sx: 0.8 + hash2(i, c) * 0.7 };
        if (isIce) iceList.push(item); else list.push(item);
      }
    }
  }
  // 合并成一个带顶点色的 mesh（与建筑共用 MAT.lit，减少着色器程序与 draw call）
  const parts = [];
  function pushTransformed(geo, matrix, rgb) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.applyMatrix4(matrix);
    const p = g.attributes.position.array, n = g.attributes.normal.array;
    const len = p.length;
    const pos = new Float32Array(len), nor = new Float32Array(len), col = new Float32Array(len);
    pos.set(p); nor.set(n);
    for (let i = 0; i < len; i += 3) { col[i] = rgb[0]; col[i + 1] = rgb[1]; col[i + 2] = rgb[2]; }
    parts.push({ pos, nor, col });
    g.dispose();
  }
  const dummy = new THREE.Object3D();
  const rockGeo = new THREE.IcosahedronGeometry(1, 0);
  const rockCols = ['#3a2a44', '#4d3756', '#614b6c', '#2e2239', '#75618a'].map(hexLin);
  list.forEach((p, i) => {
    dummy.position.set(p.x, p.y + p.s * 0.28, p.z);
    dummy.rotation.set(0, p.ry, 0);
    dummy.scale.set(p.s * p.sx, p.s * 0.65, p.s * (1.4 - p.sx * 0.5));
    dummy.updateMatrix();
    const c = rockCols[Math.floor(hash2(i * 3.1, i * 7.7) * rockCols.length)];
    pushTransformed(rockGeo, dummy.matrix, c);
  });
  const iceGeo = new THREE.ConeGeometry(1, 1.7, 5);
  const iceCols = ['#d6c8f7', '#b8c9f4', '#9b86d0'].map(hexLin);
  iceList.forEach((p, i) => {
    dummy.position.set(p.x, p.y + p.s * 0.75, p.z);
    dummy.rotation.set((hash2(i, 3) - 0.5) * 0.5, p.ry, (hash2(i, 7) - 0.5) * 0.5);
    dummy.scale.set(p.s * 0.85, p.s * 1.3, p.s * 0.85);
    dummy.updateMatrix();
    pushTransformed(iceGeo, dummy.matrix, iceCols[i % 3]);
  });
  let total = 0; for (const q of parts) total += q.pos.length;
  const pos = new Float32Array(total), nor = new Float32Array(total), col = new Float32Array(total);
  let off = 0;
  for (const q of parts) { pos.set(q.pos, off); nor.set(q.nor, off); col.set(q.col, off); off += q.pos.length; }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeBoundingSphere();
  const mesh = new THREE.Mesh(geo, MAT.lit);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.name = 'scatter';
  rockGeo.dispose(); iceGeo.dispose();
  return mesh;
}

// ────────────────────────────────────────────────────────────────────────────
// 外部荒原装饰：远山晶簇、界灯、残骸剪影
// ────────────────────────────────────────────────────────────────────────────
export function buildOuterProps({ edgeRadius = null } = {}) {
  const b = new Builder('player');
  const R = edgeRadius || ((th) => 15);
  const degs = [-158, -141, -123, -106, -90, -74, -57, -38, -18, 6, 28, 49, 72, 98, 124, 148, 170, 190];
  let k = 0;
  for (const d of degs) {
    const th = d * Math.PI / 180;
    const rad = R(th) * (0.80 + 0.08 * hash2(k, 3.3));
    const x = Math.cos(th) * rad, z = Math.sin(th) * rad;
    const h = (1.25 + 1.8 * hash2(k, 6.1)) * (k % 4 === 0 ? 1.3 : 1);
    const baseY = -0.35;
    const n = 3 + (k % 3);
    // 暗色晶岩峰
    for (let i = 0; i < n; i++) {
      const a = hash2(k * 3.7 + i, 5.1) * Math.PI * 2;
      const rr = 0.18 + 0.52 * hash2(k + i * 7, 2.3);
      const hh = h * (0.45 + 0.65 * hash2(k + i * 3, 8.7));
      addSpire(b, x + Math.cos(a) * rr, z + Math.sin(a) * rr, baseY + hh * 0.06, 0.22 + 0.25 * hash2(i, k), hh,
        '#3c2c55', i === 0 ? '#c8bbef' : '#8f80bd', '#655692');
    }
    b.glow(x, baseY + h * 0.72, z, 1.8 + h * 0.5, k % 3 === 0 ? '#8c7bf0' : '#6f86e0', { phase: k * 1.7, speed: 0.7, alpha: 0.45, pulse: 0.25 });
    k++;
  }
  // 荒原边界灯（小灯柱 + 暖光点），一圈“灯就是疆域”
  for (let i = 0; i < 20; i++) {
    const th = (i / 20) * Math.PI * 2 + 0.24;
    const rad = R(th) * (0.88 + 0.045 * hash2(i, 3));
    const x = Math.cos(th) * rad, z = Math.sin(th) * rad;
    b.cyl(0.028, 0.82, PAL.metal, x, 0.22, z, { seg: 5 });
    b.box(0.085, 0.075, 0.085, '#ffd37c', x, 0.68, z, { mat: 'emit', ry: th });
    b.glow(x, 0.78, z, 1.05, '#ffbf6e', { phase: i * 0.9, speed: 0.8, alpha: 0.8 });
  }
  const meta = b.build({ kind: 'outerProps' });
  meta.group.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
  return meta;
}

// ────────────────────────────────────────────────────────────────────────────
// 资源节点 & 地标
// ────────────────────────────────────────────────────────────────────────────
export function buildNodeModel(kind) {
  const b = new Builder('player');
  const info = {
    ice: { color: '#8fd2ff', glow: 1.25, name: '冰晶' },
    ore: { color: '#c79aff', glow: 1.45, name: '堇晶' },
    he3: { color: '#ffd37c', glow: 1.35, name: '氦三' },
  }[kind] || { color: '#c9b8e0', glow: 1.1, name: '节点' };
  if (kind === 'ice') {
    // 蓝白尖冰簇
    const shards = [[0, 0, 0.17, 0.85, -0.2, 0], [0.24, 0.12, 0.13, 0.6, 0.3, 0.1], [-0.22, 0.18, 0.12, 0.55, -0.1, 0.35], [0.06, -0.25, 0.1, 0.46, 0.2, -0.2], [-0.16, -0.2, 0.1, 0.42, 0.1, -0.3]];
    for (const [x, z, r, h, rz, rx] of shards) {
      b.cy(r * 0.7, r, h * 0.6, '#86b8e8', x, 0.12 + h * 0.3, z, { seg: 5, rz, rx });
      b.cone(r * 0.7, h * 0.42, '#e7f5ff', x + rz * 0.15, 0.12 + h * 0.8, z + rx * 0.15, { seg: 5, rz, rx });
    }
    b.ico(0.2, '#5b4a72', 0.02, 0.09, 0.04, { sx: 1.3, sy: 0.5, sz: 1.1 });
    b.glow(0, 0.62, 0, 1.35, '#8fd2ff', { phase: 0.4, speed: 1.4 });
    b.glow(0.14, 0.35, 0.1, 0.65, '#e5f6ff', { phase: 2.1, speed: 2.1, pulse: 0.25 });
  } else if (kind === 'ore') {
    const shards = [[0, 0, 0.16, 0.72, 0, 0], [0.23, 0.1, 0.12, 0.52, 0.3, 0.1], [-0.22, 0.16, 0.11, 0.45, -0.1, 0.3], [0.05, -0.24, 0.1, 0.4, 0.2, -0.2], [-0.1, -0.2, 0.09, 0.36, 0.1, -0.25]];
    for (const [x, z, r, h, rz, rx] of shards) {
      b.cy(r * 0.72, r, h * 0.62, '#7c52c4', x, 0.1 + h * 0.31, z, { seg: 5, rz, rx });
      b.cone(r * 0.72, h * 0.42, '#e5c8ff', x + rz * 0.15, 0.12 + h * 0.82, z + rx * 0.15, { seg: 5, rz, rx });
    }
    b.ico(0.22, '#4a3a5c', 0, 0.08, 0, { sx: 1.25, sy: 0.45, sz: 1.05 });
    b.glow(0, 0.55, 0, 1.35, '#c48dff', { phase: 1.1, speed: 1.2 });
  } else {
    // 氦三：小气井 + 琥珀光柱
    b.cy(0.26, 0.32, 0.08, PAL.metalDark, 0, 0.06, 0, { seg: 8 });
    b.cy(0.14, 0.2, 0.1, PAL.metal, 0, 0.15, 0, { seg: 8 });
    b.cy(0.055, 0.08, 0.34, PAL.metalLite, 0, 0.36, 0, { seg: 6 });
    b.torus(0.16, 0.03, PAL.amber, 0, 0.24, 0, {});
    b.cone(0.085, 0.24, '#ffe3a8', 0, 0.64, 0, { mat: 'emit', seg: 6 });
    b.cyl(0.03, 0.26, '#ffd37c', 0, 0.42, 0, { mat: 'emit', seg: 5, scale: 0.5 });
    for (let i = 0; i < 4; i++) {
      const a = i * 1.57 + 0.4;
      b.box(0.06, 0.05, 0.06, '#f0b35e', Math.cos(a) * 0.22, 0.08, Math.sin(a) * 0.22, { mat: 'emit' });
    }
    b.glow(0, 0.72, 0, 1.5, '#ffcf7c', { phase: 0.2, speed: 1.7 });
  }
  b.emitter(0, 0.5, 0, { rate: kind === 'he3' ? 2.6 : 0.9, size: kind === 'he3' ? 0.18 : 0.13, life: 1.9, rise: 0.6, spread: 0.1, color: kind === 'he3' ? '#ffe1ac' : '#bfe9ff', alpha: kind === 'he3' ? 0.26 : 0.16 });
  return b.build({ kind: 'node', type: kind, top: 0.9, labelY: 1.2, barY: 1.1, radius: 0.45, color: info.color });
}

// 地标：晶体 / 冒汽孔 / 旧残骸 / 小神龛
export function buildLandmarkModel(kind, seed = 0) {
  const b = new Builder('player');
  let top = 1.0;
  if (kind === 'crystal') {
    const h = 1.2 + 0.6 * hash2(seed, 1);
    b.ico(0.3, '#40304f', 0, 0.08, 0, { sx: 1.3, sy: 0.45, sz: 1.1 });
    addSpire(b, 0.02, 0.02, 0.05, 0.17, h, '#8e62df', '#f4e4ff', '#c59cff');
    for (let i = 0; i < 4; i++) {
      const a = i * 1.57 + seed;
      addSpire(b, Math.cos(a) * 0.22, Math.sin(a) * 0.22, 0.04, 0.09, h * (0.4 + 0.25 * hash2(i, seed)), '#6f4cbc', '#e6d0ff', '#a97fe8');
    }
    b.glow(0, h * 0.62, 0, 1.7, '#b77dff', { phase: seed, speed: 1.1 });
    top = h + 0.3;
  } else if (kind === 'vent') {
    b.ico(0.42, '#3b2e45', 0, 0.09, 0, { sx: 1.2, sy: 0.55, sz: 1.1 });
    b.cy(0.16, 0.3, 0.32, '#4b3a57', 0, 0.32, 0, { seg: 9 });
    b.cy(0.11, 0.17, 0.1, '#2a1f33', 0, 0.5, 0, { seg: 9 });
    b.disc(0.11, '#ffb56a', 0, 0.555, 0, { mat: 'emit' });
    b.torus(0.28, 0.035, '#5a4462', 0, 0.14, 0, {});
    for (let i = 0; i < 3; i++) {
      const a = i * 2.1 + seed;
      b.ico(0.11, '#54425e', Math.cos(a) * 0.36, 0.08, Math.sin(a) * 0.36, { sy: 0.6 });
    }
    b.glow(0, 0.62, 0, 1.3, '#ffb872', { phase: seed * 1.3, speed: 0.9 });
    b.emitter(0, 0.58, 0, { rate: 7, size: 0.24, life: 2.6, rise: 0.62, spread: 0.16, color: '#e3c9ff', alpha: 0.22, sway: 0.45 });
    top = 1.3;
  } else if (kind === 'wreck') {
    // 半埋的旧穿梭机 / 舱段残骸
    b.ico(0.5, '#4a3a4c', 0, 0.08, 0, { sx: 1.5, sy: 0.35, sz: 1.1 });
    b.box(0.7, 0.22, 0.32, '#5a4a5e', 0.08, 0.28, 0, { rz: 0.24, ry: 0.32 });
    b.box(0.36, 0.2, 0.26, '#6b5a70', -0.24, 0.5, 0.02, { rz: 0.52, ry: 0.2 });
    b.box(0.18, 0.06, 0.36, '#3a2d42', 0.38, 0.4, 0.05, { rz: 0.24, ry: 0.32 });
    for (let i = 0; i < 3; i++) {
      b.box(0.035, 0.3, 0.04, '#8a7794', -0.16 + i * 0.14, 0.42 + i * 0.03, 0.16, { rz: 0.3 + i * 0.1, ry: 0.3 });
    }
    b.box(0.05, 0.05, 0.05, '#ff8f76', 0.34, 0.52, 0.14, { mat: 'emit', rx: 0.2 }); // 微弱信标
    b.glow(0.34, 0.55, 0.14, 0.8, '#ff9b7a', { phase: seed * 2, speed: 2.6, pulse: 0.75 });
    for (let i = 0; i < 3; i++) b.ico(0.08 + 0.04 * i, '#3d3045', (hash2(i, seed) - 0.5) * 0.9, 0.07, 0.3 + (hash2(seed, i) - 0.5) * 0.4);
    top = 1.0;
  } else {
    // shrine 小神龛：石座 + 小灯亭
    b.cy(0.26, 0.32, 0.1, '#4a3d57', 0, 0.07, 0, { seg: 6 });
    b.cy(0.2, 0.24, 0.08, '#5c4c69', 0, 0.16, 0, { seg: 6 });
    b.box(0.085, 0.62, 0.085, '#6f5c7d', 0.13, 0.5, 0.08);
    b.box(0.085, 0.62, 0.085, '#6f5c7d', -0.13, 0.5, 0.08);
    b.box(0.4, 0.07, 0.28, '#3a2e45', 0, 0.84, 0.08);
    b.cone(0.32, 0.2, '#54416a', 0, 0.97, 0.08, { seg: 4, ry: Math.PI / 4 });
    b.box(0.075, 0.07, 0.075, '#ffe2a8', 0, 0.78, 0.08, { mat: 'emit' });
    b.ico(0.11, '#ffd37c', 0, 0.78, 0.08, { mat: 'emit' });
    b.box(0.05, 0.32, 0.02, '#ff8ab8', 0.2, 0.66, 0.2, { ry: 0.4, mat: 'emit', shade: 0.8 });
    b.box(0.05, 0.26, 0.02, '#7bf5df', -0.2, 0.68, 0.2, { ry: -0.4, mat: 'emit', shade: 0.75 });
    b.glow(0, 0.82, 0.1, 1.35, '#ffcf8a', { phase: seed * 0.7, speed: 0.9, pulse: 0.22 });
    top = 1.2;
  }
  return b.build({ kind: 'landmark', type: kind, top, labelY: top + 0.2, barY: top + 0.1, radius: 0.55 });
}

// ────────────────────────────────────────────────────────────────────────────
// 单位（工蜂 / 夜巡队 / 萤火 / 铆钉机兵 / 噪灵）
// 模型面朝 +z（南），worldScene 通过 rotation.y 转向
// ────────────────────────────────────────────────────────────────────────────
export function buildUnitModel(type, owner = 'player') {
  const b = new Builder(owner);
  let top = 0.6;
  let radius = 0.3;
  if (type === 'worker') {
    // 六足工蜂：圆壳 + 机械臂 + 焊灯
    b.sph(0.15, PAL.metal, 0, 0.27, 0, { sy: 0.8, sz: 1.15 });
    b.sph(0.1, PAL.metalMid, 0, 0.34, 0.09, { sy: 0.7, sz: 0.9 });
    b.box(0.19, 0.07, 0.24, '#3c3650', 0, 0.33, -0.02, {});
    // 六足
    for (let i = 0; i < 6; i++) {
      const side = i < 3 ? 1 : -1;
      const k = i % 3;
      const x = side * 0.14, z = -0.13 + k * 0.13;
      b.box(0.04, 0.19, 0.04, PAL.metalLite, x, 0.14, z, { rz: side * -0.6, rx: k === 1 ? 0 : (k === 0 ? 0.35 : -0.35) });
      b.box(0.05, 0.035, 0.08, '#1e1b2c', x + side * 0.1, 0.035, z, {});
    }
    // 机械臂（前伸）
    b.box(0.045, 0.045, 0.26, PAL.metalLite, 0.12, 0.4, 0.17, { rx: -0.55, ry: 0.2 });
    b.box(0.04, 0.04, 0.2, PAL.steelLite, 0.17, 0.47, 0.31, { rx: 0.35, ry: 0.2 });
    b.ico(0.05, '#bff9ff', 0.19, 0.405, 0.4, { mat: 'emit' });
    // 顶部小灯（owner 色）
    b.box(0.07, 0.05, 0.07, '#ffffff', 0, 0.43, -0.08, { mat: 'accent' });
    b.cyl(0.012, 0.15, PAL.metalLite, -0.04, 0.46, -0.1, { seg: 5 });
    b.sphereTip = null;
    b.sph(0.025, '#ffd37c', -0.04, 0.55, -0.1, { mat: 'emit' });
    b.glow(0, 0.36, 0, 0.62, 'owner', { phase: 0.3, speed: 1.8, pulse: 0.12, alpha: 0.55 });
    b.glow(0.19, 0.42, 0.42, 0.38, '#c8fbff', { phase: 2.1, speed: 4.5, pulse: 0.5, alpha: 0.9 });
    top = 0.62; radius = 0.3;
  } else if (type === 'patrol') {
    // 2–3 个猫耳小兵组成小队剪影
    const squads = [[0, 0.02, 0.0, 0], [-0.21, -0.08, -0.14, 0.4], [0.2, -0.06, -0.16, -0.35]];
    for (let i = 0; i < squads.length; i++) {
      const [ox, oz, oy, ry] = squads[i];
      const h = 0.4;
      // 腿
      b.box(0.06, 0.15, 0.06, '#262334', ox - 0.045, 0.09, oz);
      b.box(0.06, 0.15, 0.06, '#262334', ox + 0.045, 0.09, oz);
      // 躯干 / 护甲
      b.box(0.17, 0.21, 0.13, '#3a344c', ox, 0.27, oz, { ry });
      b.box(0.19, 0.09, 0.14, '#4e4663', ox, 0.35, oz, { ry });
      // 猫耳兜帽 + 头
      b.sph(0.085, '#5c536f', ox, 0.48, oz + 0.01, { sy: 0.95, sz: 0.95 });
      b.cone(0.032, 0.085, '#5c536f', ox - 0.055, 0.565, oz + 0.01, { seg: 4, rz: 0.25 });
      b.cone(0.032, 0.085, '#5c536f', ox + 0.055, 0.565, oz + 0.01, { seg: 4, rz: -0.25 });
      // 护目镜 / 肩灯（owner 色）
      b.box(0.075, 0.028, 0.02, '#ffffff', ox, 0.49, oz + 0.085, { mat: 'accent', ry });
      b.box(0.045, 0.045, 0.045, '#ffffff', ox + 0.1, 0.4, oz, { mat: 'accent', ry });
      // 短铳
      b.box(0.045, 0.045, 0.3, '#23202f', ox + 0.12, 0.29, oz + 0.16, { ry: ry + 0.1 });
      b.box(0.025, 0.025, 0.14, '#8c88a0', ox + 0.12, 0.31, oz + 0.34, { ry: ry + 0.1 });
      // 尾巴
      b.box(0.03, 0.03, 0.2, '#4b445c', ox - 0.07, 0.22, oz - 0.14, { rx: 0.5, ry: -0.2 });
    }
    b.glow(0, 0.45, 0, 0.7, 'owner', { phase: 0.6, speed: 1.6, pulse: 0.14, alpha: 0.5 });
    b.glow(0, 0.42, 0.12, 0.36, 'owner', { phase: 1.9, speed: 2.3, pulse: 0.2, alpha: 0.6 });
    top = 0.66; radius = 0.36;
  } else if (type === 'drone') {
    // 萤火：三叶旋翼 + 灯
    b.sph(0.1, '#3b354e', 0, 0.42, 0, { sy: 0.7, sz: 1.1 });
    b.cy(0.085, 0.045, 0.12, '#5b5373', 0, 0.34, 0, { seg: 8 });
    b.sph(0.07, '#ffd98d', 0, 0.29, 0, { mat: 'emit' });
    // 三条旋翼臂
    for (let i = 0; i < 3; i++) {
      const a = i * (Math.PI * 2 / 3) + 0.3;
      const ax = Math.cos(a), az = Math.sin(a);
      b.box(0.035, 0.025, 0.25, '#4b4463', ax * 0.15, 0.46, az * 0.15, { ry: -a + Math.PI / 2 });
      b.cyl(0.035, 0.05, '#69618a', ax * 0.28, 0.48, az * 0.28, { seg: 6 });
      b.box(0.06, 0.015, 0.05, '#ffffff', ax * 0.28, 0.49, az * 0.28, { mat: 'accent' });
    }
    // 旋翼盘（单独旋转）
    const rot = new THREE.Group();
    rot.position.set(0, 0.515, 0);
    const rig = new Builder(owner);
    for (let i = 0; i < 3; i++) {
      const a = i * (Math.PI * 2 / 3) + 0.3;
      rig.box(0.36, 0.01, 0.035, '#9a96b8', Math.cos(a) * 0.18, 0, Math.sin(a) * 0.18, { ry: -a + Math.PI / 2, mat: 'emit', shade: 0.5 });
      rig.box(0.035, 0.01, 0.36, '#7b7696', Math.cos(a) * 0.18, 0, Math.sin(a) * 0.18, { ry: -a + Math.PI / 2 + 1.57, mat: 'emit', shade: 0.28 });
    }
    // 将小 rig merge 进 rot：直接生成 mesh
    const rg = new THREE.Group();
    const rm = mergeBatch(rig.lit.concat(rig.emit), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.32, toneMapped: false, depthWrite: false }));
    if (rm) { rm.position.set(0, 0, 0); rg.add(rm); }
    rot.add(rg);
    b.raw(rot);
    b.spinners.push({ obj: rot, axis: 'y', speed: 14, phase: 0.3 });
    b.glow(0, 0.3, 0, 1.0, '#ffd98d', { phase: 0.1, speed: 2.4, pulse: 0.25, alpha: 0.9 });
    b.glow(0, 0.46, 0, 0.55, 'owner', { phase: 1.4, speed: 1.8, pulse: 0.18, alpha: 0.6 });
    top = 0.7; radius = 0.32;
  } else if (type === 'mech') {
    // 铆钉机兵：双足重装外骨骼 + 肩炮
    for (const s of [-1, 1]) {
      b.box(0.11, 0.28, 0.13, '#343047', s * 0.15, 0.16, 0.02, {});
      b.box(0.14, 0.1, 0.22, '#49425f', s * 0.15, 0.05, 0.05, {}); // 脚
      b.box(0.1, 0.22, 0.1, '#4d4664', s * 0.15, 0.36, -0.01, { rx: -0.15 });
      b.box(0.11, 0.12, 0.13, '#6a6182', s * 0.15, 0.25, 0.04, { rx: 0.2 }); // 膝甲
    }
    // 髋 / 躯干
    b.box(0.32, 0.12, 0.2, '#3d3652', 0, 0.48, 0, {});
    b.box(0.38, 0.3, 0.26, '#524a6b', 0, 0.68, 0, {});
    b.box(0.3, 0.12, 0.3, '#3c3551', 0, 0.85, 0.0, {});
    b.box(0.12, 0.18, 0.06, '#ffffff', 0, 0.7, 0.145, { mat: 'accent', shade: 0.9 }); // 胸灯
    b.box(0.1, 0.05, 0.05, '#ffb37c', 0.12, 0.76, 0.14, {}); // 铆钉
    // 头盔
    b.box(0.15, 0.13, 0.14, '#5f5679', 0, 0.99, 0.03, {});
    b.box(0.11, 0.035, 0.02, '#ffffff', 0, 0.99, 0.105, { mat: 'accent' });
    b.box(0.02, 0.2, 0.02, '#8e88a6', 0.08, 1.1, 0.02, {});
    // 左臂
    b.box(0.1, 0.3, 0.12, '#443d5b', -0.26, 0.72, 0.01, { rz: -0.12 });
    b.box(0.12, 0.14, 0.13, '#5d5578', -0.3, 0.55, 0.02, {});
    // 右肩炮
    b.box(0.18, 0.16, 0.24, '#4d4568', 0.3, 0.88, 0, {});
    b.cyl(0.045, 0.52, '#262335', 0.3, 0.86, 0.35, { seg: 8, rx: Math.PI / 2 });
    b.cyl(0.06, 0.14, '#6a6285', 0.3, 0.86, 0.52, { seg: 8, rx: Math.PI / 2 });
    b.cyl(0.035, 0.04, '#ffe2a8', 0.3, 0.86, 0.63, { seg: 8, rx: Math.PI / 2, mat: 'emit' });
    // 背包
    b.box(0.22, 0.24, 0.12, '#3d3652', 0, 0.72, -0.18, {});
    b.box(0.05, 0.08, 0.05, '#ffffff', -0.08, 0.82, -0.25, { mat: 'accent' });
    b.glow(0, 0.56, 0, 1.15, 'owner', { phase: 0.5, speed: 1.2, pulse: 0.12, alpha: 0.55 });
    b.glow(0.3, 0.86, 0.66, 0.5, '#ffd9a0', { phase: 1.1, speed: 2.2, pulse: 0.3, alpha: 0.7 });
    top = 1.15; radius = 0.42;
  } else if (type === 'ghost') {
    // 噪灵：瘦长改造人 + 背后扇形天线阵列
    b.box(0.09, 0.27, 0.1, '#2c293c', -0.07, 0.18, 0);
    b.box(0.09, 0.27, 0.1, '#2c293c', 0.07, 0.18, 0);
    b.box(0.24, 0.32, 0.15, '#343049', 0, 0.46, 0, {});
    b.box(0.2, 0.1, 0.17, '#5b536e', 0, 0.6, 0, {});
    b.box(0.06, 0.26, 0.06, '#38344d', -0.17, 0.48, 0.04, { rz: 0.2 });
    b.box(0.06, 0.26, 0.06, '#38344d', 0.17, 0.48, 0.04, { rz: -0.2 });
    // 头 + 单目
    b.sph(0.09, '#4a425f', 0, 0.72, 0.02, { sy: 1.05 });
    b.box(0.105, 0.032, 0.02, '#ffffff', 0, 0.735, 0.105, { mat: 'accent' });
    // 天线阵列（扇面 3 根 + 横杆）
    b.box(0.34, 0.035, 0.045, '#50475f', 0, 0.66, -0.13, {});
    for (let i = -1; i <= 1; i++) {
      b.cyl(0.014, 0.52, '#7c7496', i * 0.13, 0.92, -0.15, { seg: 5, rz: i * 0.28, rx: -0.12 });
      b.box(0.045, 0.045, 0.045, '#ffffff', i * 0.2, 1.17, -0.18, { mat: 'accent', rx: -0.12 });
    }
    b.box(0.24, 0.03, 0.03, '#5a526f', 0, 1.02, -0.17, {});
    // 手持干扰器 + 线圈
    b.box(0.07, 0.07, 0.32, '#262333', 0.13, 0.44, 0.2, { ry: -0.22 });
    b.box(0.09, 0.03, 0.09, '#ffb8f0', 0.14, 0.45, 0.37, { mat: 'emit' });
    b.torus(0.12, 0.022, '#c299ff', 0, 0.72, -0.12, { flat: true, rx: 0.3 });
    b.glow(0, 0.6, 0, 0.95, 'owner', { phase: 0.2, speed: 1.6, pulse: 0.16, alpha: 0.55 });
    b.glow(0, 1.0, -0.15, 0.7, '#d29bff', { phase: 1.7, speed: 2.8, pulse: 0.34, alpha: 0.75 });
    top = 1.22; radius = 0.34;
  } else {
    // 兜底：小方块
    b.box(0.3, 0.4, 0.3, PAL.metalMid, 0, 0.2, 0);
    b.box(0.1, 0.1, 0.1, '#fff', 0, 0.44, 0, { mat: 'accent' });
    top = 0.5;
  }
  const meta = b.build({ kind: 'unit', type, top, barY: top + 0.36, radius });
  // 单位模型的材质共享；仅保留微小的 accent 材质独立
  meta.group.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return meta;
}

// ────────────────────────────────────────────────────────────────────────────
// 建筑 / 据点模型
// ────────────────────────────────────────────────────────────────────────────
function addFlag(b, x, y, z, h = 0.62, w = 0.3, ry = 0.3) {
  b.cyl(0.014, h, PAL.metalLite, x, y + h / 2, z, { seg: 5 });
  b.box(w, w * 0.52, 0.018, '#fff', x + Math.cos(ry) * w * 0.5, y + h - w * 0.28, z + Math.sin(ry) * w * 0.5, { mat: 'accent', ry });
  b.box(w * 0.42, w * 0.12, 0.02, '#fff', x + Math.cos(ry) * w * 0.28, y + h - w * 0.55, z + Math.sin(ry) * w * 0.28, { mat: 'accent', ry, shade: 0.7 });
}

function addBeam(b, x, y, z, colorHex, { len = 4.4, radius = 0.52, tilt = 0.72, yaw = 0, sweep = 0.55, speed = 0.42, phase = 0, opacity = 0.12 } = {}) {
  const geo = new THREE.ConeGeometry(radius, len, 16, 1, true);
  geo.translate(0, -len / 2, 0);
  const mat = new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = Math.PI;
  mesh.renderOrder = 3;
  const arm = new THREE.Group();
  arm.rotation.z = tilt;
  arm.add(mesh);
  const pivot = new THREE.Group();
  pivot.position.set(x, y, z);
  pivot.rotation.y = yaw;
  pivot.add(arm);
  pivot.userData.noGhost = true;
  b.raw(pivot);
  if (sweep) b.spinners.push({ obj: pivot, mode: 'sweep', axis: 'y', amp: sweep, speed, phase, base: yaw });
  return mesh;
}

// ── 归灯枢核（主基地）──────────────────────────────────────────────────────
function buildCore(owner = 'player') {
  const b = new Builder(owner);
  // 六边形基座 + 台阶
  b.cy(0.9, 0.98, 0.14, PAL.metalDark, 0, 0.07, 0, { seg: 6 });
  b.cy(0.8, 0.89, 0.11, PAL.metal, 0, 0.195, 0, { seg: 6, ry: Math.PI / 6 });
  b.cy(0.64, 0.72, 0.11, PAL.metalMid, 0, 0.305, 0, { seg: 8 });
  // 基座环灯 / 六条 accent 辐条 / 角灯
  b.torus(0.86, 0.018, '#fff', 0, 0.15, 0, { mat: 'accent', radial: 4, tubular: 30 });
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3 + Math.PI / 6;
    const sx = Math.sin(a), sz = Math.cos(a);
    b.box(0.05, 0.028, 0.36, '#fff', sx * 0.64, 0.385, sz * 0.64, { mat: 'accent', ry: a });
    b.box(0.11, 0.24, 0.11, PAL.metal, sx * 0.78, 0.42, sz * 0.78, { ry: a });
    b.box(0.05, 0.05, 0.05, '#fff', sx * 0.78, 0.565, sz * 0.78, { mat: 'accent' });
    b.cone(0.03, 0.14, PAL.steel, sx * 0.78, 0.62, sz * 0.78, { seg: 4 });
  }
  // 六片扶壁
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3;
    const sx = Math.sin(a), sz = Math.cos(a);
    b.box(0.1, 0.46, 0.3, PAL.metalMid, sx * 0.58, 0.5, sz * 0.58, { ry: a, rx: 0.2 });
    b.box(0.06, 0.3, 0.36, PAL.metal, sx * 0.48, 0.63, sz * 0.48, { ry: a, rx: 0.32 });
    b.box(0.036, 0.2, 0.036, '#fff', sx * 0.68, 0.58, sz * 0.68, { mat: 'accent', ry: a, rx: 0.2 });
  }
  // 主塔三段
  b.cy(0.31, 0.4, 0.82, PAL.metal, 0, 0.76, 0, { seg: 8 });
  b.torus(0.36, 0.04, PAL.metalLite, 0, 1.18, 0);
  b.cy(0.23, 0.31, 0.78, PAL.metalMid, 0, 1.56, 0, { seg: 8 });
  b.torus(0.27, 0.035, PAL.steel, 0, 1.96, 0);
  b.cy(0.2, 0.26, 0.2, PAL.metal, 0, 2.04, 0, { seg: 8 });
  // 塔身竖窗
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2 + Math.PI / 4;
    b.box(0.036, 0.6, 0.03, '#fff', Math.sin(a) * 0.325, 0.82, Math.cos(a) * 0.325, { mat: 'accent', ry: a });
    b.box(0.028, 0.34, 0.028, '#ffd37c', Math.sin(a) * 0.25, 1.6, Math.cos(a) * 0.25, { mat: 'emit', ry: a, shade: 0.9 });
  }
  // 灯亭底座 + 笼骨
  b.cy(0.46, 0.54, 0.1, PAL.metalDark, 0, 2.19, 0, { seg: 8 });
  b.torus(0.44, 0.028, PAL.metalLite, 0, 2.27, 0, { radial: 5, tubular: 24 });
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2 + Math.PI / 4;
    b.bar(Math.sin(a) * 0.46, 2.25, Math.cos(a) * 0.46, Math.sin(a) * 0.3, 2.98, Math.cos(a) * 0.3, 0.045, PAL.metalLite);
  }
  // 大灯芯（暖金）+ 内核
  b.sph(0.255, '#ffe3a6', 0, 2.6, 0, { mat: 'emit' });
  b.sph(0.17, '#fff6dc', 0, 2.6, 0, { mat: 'emit' });
  b.torus(0.3, 0.024, '#ffe9b8', 0, 2.6, 0, { mat: 'emit', flat: false });
  // 灯亭顶冠 + 尖塔 + 信标
  b.cy(0.13, 0.32, 0.15, PAL.metalLite, 0, 3.05, 0, { seg: 8 });
  b.cy(0.055, 0.11, 0.42, PAL.metal, 0, 3.32, 0, { seg: 6 });
  b.cy(0.035, 0.05, 0.34, PAL.steel, 0, 3.7, 0, { seg: 6 });
  b.cone(0.07, 0.34, PAL.steelLite, 0, 4.0, 0, { seg: 6 });
  b.sph(0.04, '#fff0c0', 0, 4.2, 0, { mat: 'emit' });
  // 半亮灯翼：两侧伸出的弧形霓虹翼片
  for (const s of [-1, 1]) {
    b.box(0.04, 0.5, 0.14, PAL.metalMid, s * 0.46, 2.62, 0, { rz: s * 0.22 });
    b.box(0.025, 0.32, 0.05, '#ffd37c', s * 0.47, 2.66, 0.09, { mat: 'emit', rz: s * 0.22, shade: 0.95 });
    b.box(0.025, 0.32, 0.05, '#7bf5df', s * 0.47, 2.66, -0.09, { mat: 'emit', rz: s * 0.22, shade: 0.7 });
  }
  // 侧舱（左 / 右 / 后）
  const annex = [[0.64, 0.3, 0.26, 0.3, 0.34, 0.42, 0], [-0.62, 0.28, -0.16, 0.3, 0.3, 0.36, 0.2], [0.02, 0.28, 0.68, 0.42, 0.3, 0.26, 0]];
  for (const [ax, ay, az, w, h, d, ry] of annex) {
    b.box(w, h, d, PAL.metalMid, ax, ay + h / 2 - 0.1, az, { ry });
    b.box(w * 0.82, 0.045, d * 0.84, PAL.metalLite, ax, ay + h - 0.08, az, { ry });
    b.box(w * 0.5, 0.055, 0.02, '#ffd37c', ax, ay + h * 0.58, az + d * 0.5, { mat: 'emit', ry });
    b.box(w * 0.18, 0.03, 0.02, '#7bf5df', ax - w * 0.3, ay + h * 0.32, az + d * 0.51, { mat: 'emit', ry });
  }
  // 小天线 & 管线
  b.cyl(0.016, 0.7, PAL.metalLite, 0.68, 0.92, 0.26, { seg: 5 });
  b.box(0.11, 0.13, 0.02, PAL.steel, 0.68, 1.14, 0.27);
  b.sph(0.032, '#fff', 0.68, 1.29, 0.26, { mat: 'accent' });
  b.bar(0.5, 0.24, 0.32, 0.18, 0.55, 0.22, 0.055, PAL.metalMid);
  b.bar(-0.45, 0.24, -0.2, -0.24, 0.6, -0.14, 0.05, PAL.metalMid);
  b.bar(0.24, 0.24, 0.46, 0.16, 0.5, 0.25, 0.05, PAL.metalMid);
  // 门前台阶
  for (let i = 0; i < 3; i++) b.box(0.34 - i * 0.05, 0.045, 0.12, PAL.metalLite, 0, 0.075 + i * 0.055, 0.9 + i * 0.1);
  // 旋转灯环（player 色外环 + 金内环）
  const ring1 = b.sub(0, 2.3, 0, { spin: { axis: 'y', speed: 0.32 } });
  ring1.torus(0.95, 0.024, '#fff', 0, 0, 0, { mat: 'accent', flat: true, rx: 0.3, radial: 4, tubular: 40 });
  for (let i = 0; i < 3; i++) {
    const a = i * 2.094;
    ring1.ico(0.045, '#fff', Math.cos(a) * 0.95, Math.sin(a) * 0.95 * 0.3, Math.sin(a) * 0.95, { mat: 'accent' });
  }
  const ring2 = b.sub(0, 2.88, 0, { spin: { axis: 'y', speed: -0.5 } });
  ring2.torus(0.62, 0.018, '#ffd37c', 0, 0, 0, { mat: 'emit', flat: true, rx: -0.4, radial: 4, tubular: 34 });
  // 光
  b.glow(0, 2.6, 0, 3.6, '#ffd28a', { phase: 0.2, speed: 1.05, pulse: 0.16 });
  b.glow(0, 2.6, 0, 1.7, '#fff2d0', { phase: 0.8, speed: 1.05, pulse: 0.2, alpha: 1 });
  b.glow(0.68, 1.3, 0.26, 0.7, '#ffd37c', { phase: 2, speed: 1.8, pulse: 0.3 });
  b.glow(0, 0.48, 0, 2.6, 'owner', { phase: 1.4, speed: 0.9, pulse: 0.18, alpha: 0.55 });
  b.glow(0, 4.22, 0, 0.9, '#fff4d6', { phase: 0.4, speed: 2.6, pulse: 0.4 });
  b.emitter(0.44, 0.42, 0.36, { rate: 1.9, size: 0.2, life: 2.4, rise: 0.45, spread: 0.12, color: '#e8ddff', alpha: 0.16 });
  return b.build({ kind: 'building', type: 'core', top: 4.3, labelY: 5.35, barY: 4.55, radius: 0.95, label: '归灯枢核' });
}

// ── 挥冰井 ──────────────────────────────────────────────────────────────────
function buildIceRig(owner = 'player') {
  const b = new Builder(owner);
  b.cy(0.62, 0.7, 0.1, PAL.metalDark, 0, 0.05, 0, { seg: 6 });
  b.box(0.74, 0.1, 0.52, PAL.metal, 0, 0.15, 0);
  // 桁架井架
  const base = [[-0.34, 0.2, -0.24], [0.34, 0.2, -0.24], [0.34, 0.2, 0.24], [-0.34, 0.2, 0.24]];
  const apex = [[-0.09, 2.3, -0.07], [0.09, 2.3, -0.07], [0.09, 2.3, 0.07], [-0.09, 2.3, 0.07]];
  const at = (i, t) => [lerp(base[i][0], apex[i][0], t), lerp(base[i][1], apex[i][1], t), lerp(base[i][2], apex[i][2], t)];
  for (let i = 0; i < 4; i++) b.bar(...base[i], ...apex[i], 0.055, PAL.metalLite);
  for (const t of [0.26, 0.52, 0.78]) {
    for (let i = 0; i < 4; i++) {
      const a = at(i, t), c = at((i + 1) % 4, t);
      b.bar(...a, ...c, 0.032, PAL.metalMid);
      const d = at((i + 1) % 4, Math.min(0.95, t + 0.24));
      b.bar(...a, ...d, 0.022, PAL.steel, { shade: 0.85 });
    }
  }
  // 天车 / 滑轮
  b.box(0.3, 0.08, 0.24, PAL.metalMid, 0, 2.33, 0);
  b.torus(0.15, 0.035, PAL.steelLite, 0, 2.5, 0, { flat: false });
  b.box(0.035, 0.3, 0.035, PAL.steel, 0, 2.5, 0);
  // 钻杆 + 钻头（青蓝发光）
  b.cyl(0.045, 1.25, '#3e4c68', 0, 1.46, 0, { seg: 6 });
  b.cyl(0.075, 0.16, PAL.metalMid, 0, 0.95, 0, { seg: 8 });
  b.cone(0.11, 0.32, '#bff5ff', 0, 0.58, 0, { met: 'emit', mat: 'emit', rx: Math.PI, seg: 6 });
  b.torus(0.13, 0.022, '#8ff2ff', 0, 0.93, 0, { mat: 'emit', flat: true });
  // 钻机舱
  b.box(0.42, 0.36, 0.34, PAL.metalMid, 0, 0.38, 0.02);
  b.box(0.46, 0.06, 0.38, PAL.metalLite, 0, 0.57, 0.02);
  b.box(0.3, 0.038, 0.02, '#8ff2ff', 0, 0.42, 0.2, { mat: 'emit' });
  b.box(0.07, 0.08, 0.02, '#ffd37c', -0.14, 0.32, 0.2, { mat: 'emit' });
  // 液氮储罐
  for (const [tx, tz, sc] of [[-0.5, 0.2, 1], [0.52, 0.12, 0.9]]) {
    b.cyl(0.13 * sc, 0.46 * sc, '#c9d7ea', tx, 0.36 + 0.2, tz, { seg: 10 });
    b.sph(0.13 * sc, '#d8e6f4', tx, 0.36 + 0.42 + 0.1, tz);
    b.torus(0.135 * sc, 0.02, PAL.cyan, tx, 0.46, tz, { mat: 'emit', flat: true, shade: 0.8 });
    b.torus(0.135 * sc, 0.018, PAL.metalLite, tx, 0.26, tz, { flat: true });
    b.ico(0.2, '#93a8c4', tx, 0.12 + 0.0, tz, { sy: 0.3 });
  }
  // 管线
  b.bar(-0.42, 0.62, 0.2, -0.2, 0.45, 0.12, 0.045, PAL.metalMid);
  b.bar(0.45, 0.6, 0.1, 0.22, 0.44, 0.1, 0.045, PAL.metalMid);
  // 绞盘（旋转）
  const winch = b.sub(0.34, 0.48, 0.22, { spin: { axis: 'x', speed: 1.2 } });
  winch.cyl(0.075, 0.16, '#7b7696', 0, 0, 0, { seg: 8, rz: Math.PI / 2 });
  winch.box(0.03, 0.19, 0.03, PAL.metalDark, 0.08, 0, 0);
  winch.box(0.03, 0.19, 0.03, PAL.metalDark, -0.08, 0, 0);
  b.box(0.07, 0.16, 0.18, PAL.metal, 0.34, 0.42, 0.22);
  // 小灯
  b.sph(0.035, '#ffe0a8', 0.36, 0.36, 0.26, { mat: 'emit' });
  b.glow(0, 0.68, 0, 1.45, '#8fe8ff', { phase: 0.2, speed: 1.3 });
  b.glow(0.36, 0.4, 0.28, 0.6, '#ffd9a0', { phase: 1.3, speed: 1.7 });
  b.glow(-0.5, 0.85, 0.2, 0.7, '#a8ecff', { phase: 2.2, speed: 1.1, alpha: 0.7 });
  b.emitter(-0.06, 2.42, 0.02, { rate: 4.5, size: 0.24, life: 2.3, rise: 0.56, spread: 0.14, color: '#e7f2ff', alpha: 0.3, sway: 0.3 });
  b.emitter(-0.46, 0.94, 0.2, { rate: 2.2, size: 0.17, life: 1.8, rise: 0.42, spread: 0.1, color: '#e4f0ff', alpha: 0.22 });
  return b.build({ kind: 'building', type: 'ice_rig', top: 2.75, labelY: 3.35, barY: 2.95, radius: 0.75, label: '挥冰井' });
}

// ── 堇晶井 ──────────────────────────────────────────────────────────────────
function buildOreRig(owner = 'player') {
  const b = new Builder(owner);
  b.cy(0.62, 0.7, 0.1, PAL.metalDark, 0, 0.05, 0, { seg: 6 });
  b.box(0.76, 0.1, 0.56, PAL.metal, 0, 0.15, -0.02);
  // 立式切割轮
  const wheel = b.sub(0.0, 1.02, -0.36, { spin: { axis: 'z', speed: 0.75 } });
  wheel.torus(0.42, 0.075, PAL.steelLite, 0, 0, 0, { flat: false, radial: 5, tubular: 26 });
  wheel.torus(0.25, 0.035, PAL.metalLite, 0, 0, 0.02, { flat: false, radial: 4, tubular: 20 });
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3;
    wheel.box(0.05, 0.42, 0.06, PAL.metal, Math.cos(a) * 0.2, Math.sin(a) * 0.2, 0, { rz: a });
    const tx = Math.cos(a) * 0.5, ty = Math.sin(a) * 0.5;
    wheel.box(0.1, 0.09, 0.1, '#b58cff', tx, ty, 0, { rz: a, mat: 'emit', shade: 0.8 });
  }
  wheel.ico(0.09, '#c99cff', 0, 0, 0.06, { mat: 'emit' });
  // A 字架 + 吊臂
  b.bar(-0.42, 0.24, 0.12, 0.02, 2.05, -0.02, 0.06, PAL.metalLite);
  b.bar(0.42, 0.24, 0.12, 0.02, 2.05, -0.02, 0.06, PAL.metalLite);
  b.bar(-0.42, 0.24, 0.12, -0.12, 1.15, 0.06, 0.035, PAL.metalMid);
  b.bar(0.42, 0.24, 0.12, 0.12, 1.15, 0.06, 0.035, PAL.metalMid);
  b.box(0.36, 0.075, 0.16, PAL.metalMid, 0, 2.09, -0.02);
  b.torus(0.11, 0.028, PAL.steelLite, 0, 2.19, 0, { flat: false });
  b.bar(0, 2.12, 0.03, 0.1, 1.2, 0.28, 0.022, PAL.metalLite);
  // 吊斗（装紫晶）
  b.cy(0.1, 0.16, 0.3, PAL.metal, 0.12, 0.96, 0.3, { seg: 8 });
  for (let i = 0; i < 4; i++) b.cone(0.06 + 0.02 * (i % 2), 0.24 + 0.1 * (i % 3), '#b385ff', 0.08 + Math.cos(i * 1.9) * 0.8 * 0.06, 1.16, 0.3 + Math.sin(i * 1.9) * 0.05, { mat: 'emit', shade: 0.72 });
  // 传送带
  b.bar(0.24, 0.36, 0.28, 0.56, 0.95, -0.04, 0.14, PAL.metalMid, { shade: 0.9 });
  for (let i = 0; i < 4; i++) {
    const t = 0.2 + i * 0.2;
    b.box(0.07, 0.06, 0.07, '#c295ff', lerp(0.24, 0.56, t), lerp(0.42, 1.01, t), lerp(0.28, -0.04, t), { mat: 'emit', shade: 0.8 });
  }
  // 矿仓
  b.box(0.3, 0.4, 0.32, PAL.metalMid, -0.36, 0.42, 0.28);
  b.box(0.22, 0.05, 0.02, '#c79aff', -0.36, 0.5, 0.445, { mat: 'emit' });
  for (let i = 0; i < 3; i++) b.cone(0.07, 0.3, '#b385ff', -0.44 + i * 0.08, 0.78, 0.28 + (i % 2) * 0.06, { mat: 'emit', shade: 0.75 });
  b.box(0.32, 0.05, 0.38, PAL.metalLite, -0.36, 0.64, 0.28);
  // 灯
  b.sph(0.035, '#ffe0a8', 0.3, 0.35, 0.22, { mat: 'emit' });
  b.glow(0, 1.05, -0.3, 1.7, '#c08bff', { phase: 0.7, speed: 1.15 });
  b.glow(0.12, 1.12, 0.28, 1.0, '#e5c4ff', { phase: 1.6, speed: 1.5 });
  b.glow(-0.36, 0.8, 0.28, 0.8, '#c08bff', { phase: 2.5, speed: 1.25, alpha: 0.8 });
  b.emitter(0.12, 1.08, 0.3, { rate: 1.8, size: 0.16, life: 1.6, rise: 0.42, spread: 0.08, color: '#d7b8ff', alpha: 0.22 });
  return b.build({ kind: 'building', type: 'ore_rig', top: 2.55, labelY: 3.15, barY: 2.75, radius: 0.75, label: '堇晶井' });
}

// ── 氦三塔 ──────────────────────────────────────────────────────────────────
function buildHe3Rig(owner = 'player') {
  const b = new Builder(owner);
  b.cy(0.6, 0.68, 0.1, PAL.metalDark, 0, 0.05, 0, { seg: 6 });
  b.box(0.7, 0.09, 0.5, PAL.metal, 0, 0.15, 0);
  // 球形储罐 3 个
  const tanks = [[-0.26, 0.55, 0.14, 0.2], [0.22, 0.55, 0.16, 0.19], [-0.02, 0.92, -0.1, 0.18]];
  for (const [tx, ty, tz, tr] of tanks) {
    b.sph(tr, '#c7ab72', tx, ty, tz);
    b.torus(tr * 1.01, 0.028, PAL.amber, tx, ty, tz, { mat: 'emit', flat: true, shade: 0.85 });
    b.torus(tr * 1.01, 0.026, PAL.metalDark, tx, ty, tz, { flat: false });
    b.ico(0.09, PAL.metalMid, tx, ty, tz, { sy: 1.1 });
    b.box(0.1, 0.05, 0.12, PAL.metal, tx, ty - tr - 0.04, tz);
  }
  // 中央井架 + 火炬
  b.bar(-0.2, 0.24, -0.3, -0.06, 1.9, -0.14, 0.04, PAL.metalLite);
  b.bar(0.2, 0.24, -0.3, 0.06, 1.9, -0.14, 0.04, PAL.metalLite);
  for (let i = 0; i < 3; i++) b.bar(-0.2 + i * 0.07, i === 1 ? 0.9 : 1.35, -0.34 + i * 0.12, 0.2 - i * 0.07, i === 1 ? 0.9 : 1.35, -0.34 + i * 0.12, 0.028, PAL.metalMid);
  b.cy(0.065, 0.1, 0.6, PAL.metal, 0, 2.2, -0.08, { seg: 8 });
  b.cy(0.05, 0.065, 0.34, PAL.metalMid, 0, 2.67, -0.08, { seg: 8 });
  b.torus(0.09, 0.024, PAL.amber, 0, 2.83, -0.08, { flat: true });
  b.cone(0.075, 0.3, '#ffe2a2', 0, 2.98, -0.08, { mat: 'emit', seg: 7 });
  b.cone(0.04, 0.2, '#fff6e0', 0, 3.1, -0.08, { mat: 'emit', seg: 6 });
  // 管线
  b.bar(-0.26, 0.5, 0.16, 0.02, 0.8, 0.06, 0.05, PAL.metalMid);
  b.bar(0.22, 0.5, 0.18, 0.02, 0.84, 0.08, 0.05, PAL.metalMid);
  b.bar(0.02, 0.9, 0.08, 0.02, 1.3, -0.04, 0.05, PAL.metalMid);
  b.cy(0.07, 0.085, 0.5, PAL.metalMid, 0.34, 0.4, -0.02, { seg: 8 });
  b.cy(0.045, 0.06, 0.3, PAL.metal, 0.34, 0.8, -0.02, { seg: 6 });
  b.torus(0.085, 0.02, PAL.amber, 0.34, 0.66, -0.02, { mat: 'emit', flat: true, shade: 0.8 });
  b.box(0.16, 0.2, 0.06, '#ffcf80', 0.12, 0.42, 0.29, { mat: 'emit', ry: -0.13, shade: 0.55 });
  b.box(0.03, 0.1, 0.03, '#ffd37c', 0.18, 0.44, 0.32, { mat: 'emit' });
  // 小灯塔
  b.cyl(0.018, 0.5, PAL.metalLite, -0.36, 0.42, 0.32, { seg: 5 });
  b.sph(0.035, '#ffe6b0', -0.36, 0.7, 0.32, { mat: 'emit' });
  b.glow(0, 3.0, -0.08, 2.1, '#ffcf7a', { phase: 0.1, speed: 2.2, pulse: 0.35 });
  b.glow(0.02, 0.82, 0, 1.5, '#ffc46e', { phase: 1.2, speed: 1.1 });
  b.glow(0.34, 0.85, -0.02, 0.6, '#ffdc9a', { phase: 2.4, speed: 1.6, alpha: 0.8 });
  b.emitter(0, 3.16, -0.08, { rate: 4.2, size: 0.2, life: 2.2, rise: 0.6, spread: 0.11, color: '#ffd9a2', alpha: 0.26, sway: 0.4 });
  return b.build({ kind: 'building', type: 'he3_rig', top: 3.15, labelY: 3.85, barY: 3.45, radius: 0.75, label: '氦三塔' });
}

// ── 鸽笼居舱 ────────────────────────────────────────────────────────────────
function buildHab(owner = 'player') {
  const b = new Builder(owner);
  b.cy(0.62, 0.68, 0.09, PAL.metalDark, 0, 0.045, 0, { seg: 6 });
  // 框架
  for (const sx of [-0.52, 0.52]) { b.bar(sx, 0.12, 0.16, sx, 1.45, 0.1, 0.04, PAL.metalMid); b.bar(sx, 0.12, -0.2, sx, 1.2, -0.16, 0.04, PAL.metalMid); }
  // 居舱（横向胶囊）
  const pods = [
    [-0.27, 0.34, 0.16, 0.58, '#b4a4c2', 0.0], [0.27, 0.34, 0.14, 0.58, '#9a8598', 0.04],
    [-0.28, 0.68, -0.06, 0.58, '#7f94a4', -0.04], [0.25, 0.68, -0.08, 0.58, '#c0aeb9', 0.03],
    [-0.05, 1.0, 0.18, 0.56, '#b9a6b4', 0.0], [0.0, 0.34, -0.22, 0.5, '#7e738f', 0.0],
  ];
  for (let pi = 0; pi < pods.length; pi++) {
    const [px, py, pz, plen, colr, ry] = pods[pi];
    b.cyl(0.135, plen, colr, px, py, pz, { seg: 10, rz: Math.PI / 2, ry });
    b.sph(0.135, colr, px - plen / 2 * Math.cos(ry), py, pz + plen / 2 * Math.sin(ry), { sx: 0.55 });
    b.sph(0.135, colr, px + plen / 2 * Math.cos(ry), py, pz - plen / 2 * Math.sin(ry), { sx: 0.55 });
    // 暖窗
    for (let wi = 0; wi < 3; wi++) {
      const wx = px + (wi - 1) * 0.16;
      const lit = hash2(pi * 7 + wi * 3.1, 5.2) > 0.25;
      b.box(0.075, 0.065, 0.02, lit ? (wi === 1 ? '#ffe2a2' : '#ffcd7e') : '#28303b', wx, py + 0.015, pz + 0.13, { mat: lit ? 'emit' : 'lit', ry, shade: lit ? 0.95 : 1 });
    }
    // 舱顶箍
    b.torus(0.142, 0.016, PAL.metalMid, px - 0.15, py, pz, { flat: false, radial: 4, tubular: 14 });
    b.torus(0.142, 0.016, PAL.metalMid, px + 0.15, py, pz, { flat: false, radial: 4, tubular: 14 });
    // 舱底横撑
    b.box(plen * 0.8, 0.04, 0.2, PAL.metalMid, px, py - 0.16, pz);
  }
  // 梯子 & 走道
  for (const ly of [0.24, 0.58, 0.92]) b.box(0.66, 0.028, 0.1, PAL.metalLite, 0, ly, 0.32);
  b.bar(0.36, 0.14, 0.38, 0.36, 1.1, 0.34, 0.024, PAL.steelLite);
  b.bar(0.46, 0.14, 0.38, 0.46, 1.1, 0.34, 0.024, PAL.steelLite);
  for (let i = 0; i < 5; i++) b.box(0.13, 0.022, 0.022, PAL.steelLite, 0.41, 0.24 + i * 0.2, 0.36);
  // 屋顶水罐 + 天线 + 彩灯串
  b.cyl(0.11, 0.22, PAL.metalMid, 0.2, 1.22, -0.12, { seg: 8 });
  b.sph(0.11, PAL.metalLite, 0.2, 1.35, -0.12, { sy: 0.5 });
  b.cyl(0.014, 0.62, PAL.metalLite, -0.3, 1.3, -0.16, { seg: 5 });
  b.sph(0.03, '#fff', -0.3, 1.6, -0.16, { mat: 'accent' });
  b.torus(0.1, 0.016, PAL.steel, -0.3, 1.5, -0.16, { flat: true });
  // 晾衣绳 + 小灯串
  const stringPts = [[-0.52, 1.28, 0.12], [-0.3, 1.15, 0.2], [0, 1.12, 0.24], [0.28, 1.16, 0.2], [0.5, 1.26, 0.12]];
  for (let i = 0; i < stringPts.length - 1; i++) b.bar(...stringPts[i], ...stringPts[i + 1], 0.014, PAL.metalLite);
  for (let i = 1; i < 4; i++) {
    const p = stringPts[i];
    b.sph(0.028, i % 2 ? '#ffd37c' : '#ff9fc5', p[0], p[1] - 0.05, p[2] + 0.01, { mat: 'emit' });
  }
  b.glow(0.0, 0.72, 0.2, 1.65, '#ffc778', { phase: 0.6, speed: 1.0, pulse: 0.12 });
  b.glow(-0.3, 0.62, 0.24, 0.8, '#ffd899', { phase: 1.9, speed: 1.4, alpha: 0.8 });
  b.glow(0, 1.28, 0.2, 1.1, 'owner', { phase: 2.7, speed: 0.9, alpha: 0.5, pulse: 0.15 });
  b.emitter(0.46, 0.9, 0.34, { rate: 1.2, size: 0.14, life: 1.7, rise: 0.36, spread: 0.08, color: '#e6dcff', alpha: 0.14 });
  return b.build({ kind: 'building', type: 'hab', top: 1.72, labelY: 2.35, barY: 1.95, radius: 0.72, label: '鸽笼居舱' });
}

// ── 燃灯站 ──────────────────────────────────────────────────────────────────
function buildPower(owner = 'player') {
  const b = new Builder(owner);
  b.cy(0.68, 0.76, 0.12, PAL.metalDark, 0, 0.06, 0, { seg: 6 });
  b.cy(0.58, 0.64, 0.08, PAL.metal, 0, 0.16, 0, { seg: 8 });
  // 聚变环：三根支柱 + 大环 + 内环
  for (let i = 0; i < 3; i++) {
    const a = i * 2.094 + 0.5;
    const sx = Math.sin(a), sz = Math.cos(a);
    b.bar(sx * 0.56, 0.22, sz * 0.56, sx * 0.62, 1.16, sz * 0.62, 0.085, PAL.metalMid);
    b.box(0.16, 0.2, 0.1, PAL.metal, sx * 0.58, 0.3, sz * 0.58, { ry: a });
    b.box(0.05, 0.12, 0.05, '#fff', sx * 0.6, 0.92, sz * 0.6, { mat: 'accent', ry: a });
    b.torus(0.11, 0.035, '#e0a95c', sx * 0.6, 1.02, sz * 0.6, { mat: 'emit', flat: true, shade: 0.8 });
  }
  // 大环（水平放置，微微倾斜）— 暖金
  b.torus(0.5, 0.105, '#ffc46e', 0, 1.3, 0, { mat: 'emit', flat: true, radial: 8, tubular: 30 });
  b.torus(0.5, 0.14, '#5a4636', 0, 1.3, 0, { flat: true, radial: 5, tubular: 26 });
  b.torus(0.36, 0.03, '#fff0c0', 0, 1.3, 0, { mat: 'emit', flat: true, radial: 5, tubular: 28 });
  b.sph(0.22, '#ffe8b8', 0, 1.3, 0, { mat: 'emit' });
  b.sph(0.14, '#fffaf0', 0, 1.3, 0, { mat: 'emit' });
  // 冷却塔 2 座
  for (const [tx, tz, sc] of [[-0.46, -0.32, 1], [0.42, -0.36, 0.85]]) {
    b.cy(0.15 * sc, 0.22 * sc, 0.62, '#5e586e', tx, 0.45, tz, { seg: 10 });
    b.cy(0.19 * sc, 0.16 * sc, 0.1, '#77708a', tx, 0.8, tz, { seg: 10 });
    b.torus(0.15 * sc, 0.02, '#ffc879', tx, 0.82, tz, { mat: 'emit', flat: true, shade: 0.8 });
    b.torus(0.205 * sc, 0.022, PAL.metalMid, tx, 0.4, tz, { flat: true });
  }
  // 配电箱 & 管线
  b.box(0.3, 0.28, 0.24, PAL.metalMid, 0.38, 0.3, 0.3);
  b.box(0.04, 0.1, 0.02, '#fff', 0.38, 0.36, 0.425, { mat: 'accent' });
  b.box(0.12, 0.035, 0.02, '#ffd37c', 0.38, 0.28, 0.425, { mat: 'emit' });
  b.bar(-0.4, 0.24, 0.3, -0.2, 0.35, 0.12, 0.055, PAL.metalMid);
  b.bar(0.36, 0.24, 0.26, 0.24, 0.42, 0.1, 0.045, PAL.metalMid);
  // 旋转小环
  const spin = b.sub(0, 1.3, 0, { spin: { axis: 'y', speed: 0.9 } });
  spin.torus(0.64, 0.018, '#fff', 0, 0, 0, { mat: 'accent', flat: true, radial: 4, tubular: 34 });
  for (let i = 0; i < 3; i++) spin.ico(0.035, '#fff', Math.cos(i * 2.094) * 0.64, 0, Math.sin(i * 2.094) * 0.64, { mat: 'accent' });
  // 光
  b.glow(0, 1.3, 0, 3.2, '#ffc46e', { phase: 0.3, speed: 1.1, pulse: 0.16 });
  b.glow(0, 1.3, 0, 1.5, '#fff3d4', { phase: 1.1, speed: 2.0, pulse: 0.24 });
  b.glow(-0.46, 0.92, -0.3, 1.0, '#ffd7a0', { phase: 0.8, speed: 0.85, alpha: 0.7 });
  b.glow(0, 0.3, 0.3, 1.6, '#ffbf6a', { phase: 1.7, speed: 0.7, alpha: 0.5 });
  b.emitter(-0.46, 0.9, -0.32, { rate: 3.2, size: 0.24, life: 2.5, rise: 0.5, spread: 0.13, color: '#ffe4c0', alpha: 0.22, sway: 0.35 });
  b.emitter(0.42, 0.82, -0.36, { rate: 2.4, size: 0.2, life: 2.2, rise: 0.46, spread: 0.11, color: '#ffe4c0', alpha: 0.2, sway: 0.3 });
  return b.build({ kind: 'building', type: 'power', top: 1.95, labelY: 2.65, barY: 2.25, radius: 0.78, label: '燃灯站' });
}

// ── 守备坞 ──────────────────────────────────────────────────────────────────
function buildGarrison(owner = 'player') {
  const b = new Builder(owner);
  b.cy(0.68, 0.76, 0.1, PAL.metalDark, 0, 0.05, 0, { seg: 6 });
  // 机库（拱顶）
  b.box(0.82, 0.42, 0.58, PAL.metal, -0.02, 0.36, -0.14);
  b.cy(0.29, 0.29, 0.86, PAL.metalMid, 0, 0.62, -0.13, { rz: Math.PI / 2, seg: 12 });
  b.cy(0.34, 0.34, 0.1, PAL.metalDark, 0, 0.6, -0.13, { rz: Math.PI / 2, seg: 12, scale: 0.98 });
  // 屋顶肋条
  for (const rx of [-0.33, -0.1, 0.13, 0.35]) b.torus(0.29, 0.028, PAL.metalLite, rx, 0.63, -0.13, { flat: false, radial: 4, tubular: 14 });
  // 机库大门（朝南）
  b.box(0.5, 0.34, 0.035, '#13111d', -0.02, 0.35, 0.165);
  b.box(0.06, 0.4, 0.05, PAL.metalLite, -0.29, 0.35, 0.17);
  b.box(0.06, 0.4, 0.05, PAL.metalLite, 0.25, 0.35, 0.17);
  b.box(0.52, 0.05, 0.05, PAL.metalLite, -0.02, 0.55, 0.17);
  b.box(0.42, 0.024, 0.02, '#fff', -0.02, 0.5, 0.185, { mat: 'accent' });
  // 门内暖灯 / 机甲剪影
  b.box(0.26, 0.22, 0.05, '#2c2a3a', -0.02, 0.25, 0.16);
  b.box(0.1, 0.1, 0.04, '#fff', -0.02, 0.32, 0.19, { mat: 'accent', shade: 0.5 });
  b.box(0.34, 0.03, 0.03, '#ffd37c', -0.02, 0.52, 0.19, { mat: 'emit' });
  // 停机坪
  b.cy(0.42, 0.46, 0.05, PAL.metalDark, 0.12, 0.11, 0.48, { seg: 6 });
  b.torus(0.3, 0.024, '#fff', 0.12, 0.14, 0.48, { mat: 'accent', flat: true, radial: 4, tubular: 28 });
  b.torus(0.17, 0.018, '#ffd37c', 0.12, 0.14, 0.48, { mat: 'emit', flat: true, radial: 4, tubular: 22 });
  for (let i = 0; i < 4; i++) b.box(0.14, 0.02, 0.04, '#fff', 0.12 + Math.cos(i * 1.57) * 0.24, 0.14, 0.48 + Math.sin(i * 1.57) * 0.24, { mat: 'accent', ry: -i * 1.57 });
  // 探照灯桅杆
  b.cyl(0.03, 1.5, PAL.metalLite, -0.48, 0.78, 0.28, { seg: 5 });
  b.box(0.2, 0.09, 0.14, PAL.metalMid, -0.48, 1.52, 0.3);
  b.box(0.12, 0.05, 0.03, '#fff', -0.48, 1.52, 0.38, { mat: 'emit' });
  b.bar(-0.48, 1.42, 0.28, -0.28, 1.58, 0.3, 0.025, PAL.metalLite);
  // 右侧瞭望塔 + 天线
  b.bar(0.4, 0.3, -0.4, 0.4, 1.68, -0.42, 0.05, PAL.metalLite);
  b.box(0.2, 0.14, 0.18, PAL.metalMid, 0.4, 1.74, -0.42);
  b.box(0.14, 0.04, 0.02, '#fff', 0.4, 1.77, -0.32, { mat: 'accent' });
  b.cone(0.16, 0.1, PAL.metal, 0.4, 1.86, -0.42, { seg: 4, ry: Math.PI / 4 });
  b.cyl(0.012, 0.42, PAL.metalLite, 0.4, 2.08, -0.42, { seg: 5 });
  b.sph(0.03, '#fff', 0.4, 2.3, -0.42, { mat: 'accent' });
  // 门前沙袋 / 箱
  for (let i = 0; i < 3; i++) b.box(0.24, 0.1, 0.14, '#5a4a57', -0.24 + i * 0.22, 0.21, 0.55 + (i % 2) * 0.05, { ry: 0.3 + i * 0.5 });
  // 小旗
  addFlag(b, 0.56, 0.9, 0.18, 0.6, 0.28, 0.2);
  // 灯
  b.glow(-0.48, 1.56, 0.34, 1.9, '#ffd28a', { phase: 0.5, speed: 1.2, pulse: 0.22 });
  b.glow(0.12, 0.22, 0.48, 1.45, 'owner', { phase: 1.3, speed: 0.9, pulse: 0.14 });
  b.glow(0.4, 2.32, -0.42, 0.75, '#ffd37c', { phase: 2, speed: 2.4, pulse: 0.45 });
  b.glow(-0.02, 0.76, -0.13, 1.2, '#ffd9a0', { phase: 0.9, speed: 1.1, alpha: 0.6 });
  return b.build({ kind: 'building', type: 'garrison', top: 2.35, labelY: 3.0, barY: 2.62, radius: 0.82, label: '守备坞' });
}

// ── 镜域中继 ────────────────────────────────────────────────────────────────
function buildRelay(owner = 'player') {
  const b = new Builder(owner);
  b.cy(0.58, 0.66, 0.1, PAL.metalDark, 0, 0.05, 0, { seg: 6 });
  // 设备舱
  b.box(0.52, 0.34, 0.42, PAL.metal, 0, 0.3, -0.04);
  b.box(0.56, 0.05, 0.46, PAL.metalLite, 0, 0.49, -0.04);
  b.box(0.3, 0.024, 0.02, '#8ff2ff', 0, 0.36, 0.175, { mat: 'emit' });
  b.box(0.05, 0.05, 0.02, '#ffd37c', -0.18, 0.28, 0.175, { mat: 'emit' });
  for (let i = 0; i < 3; i++) b.cyl(0.02, 0.16, PAL.steelLite, 0.18 + i * 0.06, 0.5, 0.16, { seg: 5 });
  // 格构桅杆（4 条腿）
  const baseP = [[-0.16, 0.5, -0.2], [0.16, 0.5, -0.2], [0.16, 0.5, 0.08], [-0.16, 0.5, 0.08]];
  const topP = [[-0.05, 3.2, -0.08], [0.05, 3.2, -0.08], [0.05, 3.2, 0.02], [-0.05, 3.2, 0.02]];
  for (let i = 0; i < 4; i++) b.bar(...baseP[i], ...topP[i], 0.036, PAL.metalLite);
  for (let li = 0; li < 5; li++) {
    const t = 0.16 + li * 0.17;
    for (let i = 0; i < 4; i++) {
      const a = baseP[i], c = baseP[(i + 1) % 4];
      const ax = lerp(a[0], topP[i][0], t), ay = lerp(a[1], topP[i][1], t), az = lerp(a[2], topP[i][2], t);
      const cx = lerp(c[0], topP[(i + 1) % 4][0], t), cy = lerp(c[1], topP[(i + 1) % 4][1], t), cz = lerp(c[2], topP[(i + 1) % 4][2], t);
      b.bar(ax, ay, az, cx, cy, cz, 0.024, PAL.metalMid);
    }
  }
  // 大天线碟（子级，缓慢扫掠）
  const dish = b.sub(0.0, 1.72, 0.08, { spin: { mode: 'sweep', axis: 'y', amp: 0.55, speed: 0.42, base: 0.2 } });
  dish.cy(0.46, 0.07, 0.22, '#a7a3c2', 0, 0, 0.16, { seg: 16, rx: 0.86 });
  dish.cy(0.38, 0.06, 0.02, '#6d6888', 0, 0.07, 0.205, { seg: 16, rx: 0.86 });
  dish.torus(0.42, 0.022, '#fff', 0, 0.02, 0.11, { mat: 'accent', flat: false, rx: 0.86, radial: 4, tubular: 28 });
  dish.bar(0, 0.02, 0.08, 0, 0.34, 0.48, 0.035, PAL.metalLite);
  dish.sph(0.07, '#fff', 0, 0.36, 0.5, { mat: 'accent' });
  dish.cone(0.035, 0.12, '#ffd37c', 0, 0.36, 0.5, { mat: 'emit', seg: 6 });
  // 小碟
  dish.cy(0.17, 0.03, 0.12, '#938fac', -0.32, 0.1, 0.14, { seg: 10, rx: 0.9, ry: 0.6 });
  // 顶部信号环
  b.cy(0.04, 0.06, 0.2, PAL.metalMid, 0, 3.26, -0.03, { seg: 6 });
  b.sph(0.055, '#fff2c8', 0, 3.4, -0.03, { mat: 'emit' });
  b.cone(0.09, 0.26, PAL.metalLite, 0, 3.62, -0.03, { seg: 5 });
  const halo = b.sub(0, 2.62, 0, { spin: { axis: 'y', speed: 0.8 } });
  halo.torus(0.34, 0.02, '#fff', 0, 0, 0, { mat: 'accent', flat: true, radial: 4, tubular: 30 });
  halo.torus(0.5, 0.014, '#8ff2ff', 0, 0.3, 0, { mat: 'emit', flat: true, rx: 0.25, radial: 4, tubular: 30 });
  // 灯 / 蒸汽
  b.glow(0, 1.8, 0.2, 2.0, '#8ff2ff', { phase: 0.4, speed: 1.2, pulse: 0.2 });
  b.glow(0, 3.42, -0.03, 1.2, '#fff0c2', { phase: 0.9, speed: 2.4, pulse: 0.4 });
  b.glow(0.05, 2.6, 0, 1.6, 'owner', { phase: 1.5, speed: 0.9, alpha: 0.55, pulse: 0.15 });
  b.emitter(0.3, 0.56, -0.1, { rate: 1.4, size: 0.15, life: 2.0, rise: 0.42, spread: 0.09, color: '#d9e9ff', alpha: 0.16 });
  return b.build({ kind: 'building', type: 'relay', top: 3.72, labelY: 4.35, barY: 3.95, radius: 0.75, label: '镜域中继' });
}

// ── 不夜集市 ────────────────────────────────────────────────────────────────
function buildMarket(owner = 'player') {
  const b = new Builder(owner);
  b.cy(0.68, 0.76, 0.09, PAL.metalDark, 0, 0.045, 0, { seg: 6 });
  // 中央舞台 / 灯柱
  b.cy(0.26, 0.32, 0.1, PAL.metalMid, 0.04, 0.16, 0.1, { seg: 8 });
  b.cyl(0.05, 1.6, PAL.metal, 0.04, 0.98, 0.1, { seg: 8 });
  b.sph(0.19, '#ff8fc2', 0.04, 1.94, 0.1, { mat: 'emit' });
  b.torus(0.26, 0.022, '#ffd37c', 0.04, 1.94, 0.1, { mat: 'emit', flat: true });
  b.torus(0.34, 0.018, '#7bf5df', 0.04, 1.94, 0.1, { mat: 'emit', flat: true, rx: 0.5 });
  // 霓虹牌楼（南侧入口）
  for (const sx of [-0.46, 0.46]) {
    b.bar(sx, 0.2, 0.52, sx, 1.55, 0.52, 0.07, PAL.metalMid);
    b.box(0.1, 0.04, 0.04, '#fff', sx, 1.42, 0.55, { mat: 'emit' });
    b.box(0.11, 0.11, 0.11, PAL.metal, sx, 1.6, 0.52);
  }
  b.box(1.0, 0.09, 0.12, PAL.metalMid, 0, 1.64, 0.52);
  b.box(0.9, 0.07, 0.05, '#ff5fa2', 0, 1.67, 0.59, { mat: 'emit' });
  b.box(0.52, 0.07, 0.05, '#ffd37c', 0, 1.67, 0.585, { mat: 'emit' });
  for (let i = 0; i < 5; i++) b.box(0.1, 0.1, 0.06, i % 2 ? '#7bf5df' : '#ff8fc2', -0.34 + i * 0.17, 1.52, 0.54, { mat: 'emit', shade: 0.8 });
  // 摊位棚顶（彩色斜顶）
  const stalls = [
    [-0.32, 0.62, 0.18, 0.42, 0.34, '#ff5fa2', '#ffd37c', 0.16],
    [0.3, 0.66, 0.2, 0.4, 0.34, '#7bf5df', '#ffd37c', -0.12],
    [-0.36, 0.74, -0.24, 0.4, 0.34, '#ffd37c', '#ff7fb6', 0.1],
    [0.32, 0.78, -0.26, 0.42, 0.36, '#b48cff', '#7bf5df', -0.14],
    [-0.02, 0.62, -0.42, 0.4, 0.3, '#7bf5df', '#ff8fc2', 0.0],
  ];
  for (const [sx, sy, sz, sw, sd, c1, c2, slope] of stalls) {
    b.box(sw * 0.82, 0.28, sd * 0.8, '#39324d', sx, 0.3, sz);
    b.box(sw * 0.7, 0.06, sd * 0.6, '#ffcb8a', sx, 0.49, sz, { mat: 'emit', shade: 0.55 });
    // 四角柱
    for (const [ux, uz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) b.bar(sx + ux * sw * 0.4, 0.16, sz + uz * sd * 0.4, sx + ux * sw * 0.4, 0.86, sz + uz * sd * 0.4, 0.028, PAL.metalLite);
    // 棚顶两坡
    b.box(sw * 0.52, 0.045, sd * 1.12, c1, sx - sw * 0.25, sy + 0.06, sz, { rz: slope });
    b.box(sw * 0.52, 0.045, sd * 1.12, c2, sx + sw * 0.25, sy + 0.06, sz, { rz: -slope });
    // 灯牌 / 暖帘
    b.box(sw * 0.62, 0.05, 0.04, '#ffd37c', sx, 0.68, sz + sd * 0.5, { mat: 'emit' });
    b.box(sw * 0.36, 0.045, 0.04, c1, sx, 0.55, sz + sd * 0.5, { mat: 'emit', shade: 0.9 });
  }
  // 高灯牌塔（右后）— 堆叠霓虹
  b.bar(0.42, 0.2, -0.46, 0.42, 2.5, -0.46, 0.07, PAL.metalMid);
  for (let i = 0; i < 4; i++) {
    b.box(0.3, 0.2, 0.06, i === 0 ? '#ff5fa2' : i === 1 ? '#7bf5df' : i === 2 ? '#ffd37c' : '#ff8fc2', 0.42, 2.26 - i * 0.23, -0.4, { mat: 'emit', ry: 0.12, shade: 0.92 });
    b.box(0.2, 0.05, 0.02, '#1a1426', 0.42, 2.26 - i * 0.23, -0.36, { ry: 0.12 });
  }
  b.sph(0.04, '#fff', 0.42, 2.58, -0.46, { mat: 'emit' });
  // 灯串（两串跨过摊位）
  for (const [ax, ay, az, bx, by, bz] of [[-0.46, 1.42, 0.52, 0.2, 1.85, 0.1], [0.2, 1.85, 0.1, 0.46, 1.42, 0.52], [-0.5, 1.2, -0.2, 0.42, 1.3, -0.44]]) {
    b.bar(ax, ay, az, bx, by, bz, 0.014, PAL.metalLite);
    for (let i = 1; i < 5; i++) {
      const t = i / 5;
      b.sph(0.03, i % 2 ? '#ffd37c' : '#ff8fc2', lerp(ax, bx, t), lerp(ay, by, t) - 0.06 - Math.sin(t * Math.PI) * 0.08, lerp(az, bz, t), { mat: 'emit' });
    }
  }
  // 木箱 / 桶
  b.box(0.16, 0.16, 0.16, '#5a4a52', 0.5, 0.27, 0.24, { ry: 0.4 });
  b.cyl(0.08, 0.18, '#4a3d50', -0.56, 0.29, 0.12, { seg: 8 });
  b.cyl(0.08, 0.18, '#4a3d50', -0.42, 0.29, 0.34, { seg: 8 });
  // 光
  b.glow(0.04, 1.94, 0.1, 3.1, '#ff6eb2', { phase: 0.2, speed: 1.25, pulse: 0.2 });
  b.glow(0, 1.68, 0.55, 2.2, '#ff7fb8', { phase: 0.8, speed: 1.7, pulse: 0.22 });
  b.glow(-0.32, 1.0, 0.2, 1.3, '#ffd37c', { phase: 1.4, speed: 1.1 });
  b.glow(0.3, 1.0, 0.2, 1.3, '#7bf5df', { phase: 2.1, speed: 1.3 });
  b.glow(0.42, 2.0, -0.4, 1.5, '#ff9fc9', { phase: 2.9, speed: 1.9, pulse: 0.3 });
  b.glow(0.32, 0.8, -0.26, 1.1, '#c39aff', { phase: 3.3, speed: 1.2 });
  return b.build({ kind: 'building', type: 'market', top: 2.62, labelY: 3.35, barY: 2.92, radius: 0.82, label: '不夜集市' });
}

// ── 哨戒塔 ──────────────────────────────────────────────────────────────────
function buildTurret(owner = 'player') {
  const b = new Builder(owner);
  b.cy(0.46, 0.56, 0.18, PAL.metalDark, 0, 0.09, 0, { seg: 8 });
  b.cy(0.38, 0.46, 0.14, PAL.metal, 0, 0.25, 0, { seg: 8 });
  // 装甲裙板
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + Math.PI / 4;
    b.box(0.34, 0.24, 0.09, PAL.metalMid, Math.sin(a) * 0.4, 0.3, Math.cos(a) * 0.4, { ry: a, rx: -0.24 });
    b.box(0.2, 0.04, 0.03, '#fff', Math.sin(a) * 0.455, 0.33, Math.cos(a) * 0.455, { mat: 'accent', ry: a, rx: -0.24, shade: 0.8 });
  }
  b.torus(0.48, 0.022, PAL.metalLite, 0, 0.42, 0, { flat: true });
  // 转塔（子级：缓慢扫掠）
  const head = b.sub(0, 0.44, 0, { spin: { mode: 'sweep', axis: 'y', amp: 1.0, speed: 0.45, phase: 0.4 } });
  head.cy(0.28, 0.36, 0.14, PAL.metalMid, 0, 0.07, 0, { seg: 8 });
  head.box(0.42, 0.2, 0.36, PAL.metal, 0, 0.26, -0.02);
  head.box(0.44, 0.06, 0.22, PAL.metalLite, 0, 0.37, 0.02);
  head.box(0.34, 0.12, 0.08, PAL.metal, 0, 0.24, 0.2, { rx: 0.3 });
  // 双联炮管
  for (const sx of [-0.105, 0.105]) {
    head.cyl(0.04, 0.54, '#252236', sx, 0.26, 0.42, { seg: 8, rx: Math.PI / 2 });
    head.cyl(0.055, 0.12, PAL.metalLite, sx, 0.26, 0.55, { seg: 8, rx: Math.PI / 2 });
    head.cyl(0.028, 0.05, '#ffe3ae', sx, 0.26, 0.71, { seg: 6, rx: Math.PI / 2, mat: 'emit' });
    head.box(0.07, 0.055, 0.16, PAL.metalMid, sx, 0.36, 0.3);
  }
  // 观瞄眼 + 顶盖天线
  head.sph(0.075, '#fff', 0, 0.4, 0.18, { mat: 'accent' });
  head.sph(0.036, '#ffd37c', 0, 0.4, 0.235, { mat: 'emit' });
  head.box(0.03, 0.24, 0.03, PAL.metalLite, -0.15, 0.5, -0.1);
  head.sph(0.028, '#ffd37c', -0.15, 0.63, -0.1, { mat: 'emit' });
  head.box(0.2, 0.16, 0.07, PAL.metalDark, 0.02, 0.26, -0.22);
  // 光
  b.glow(0, 0.7, 0, 1.3, 'owner', { phase: 0.3, speed: 1.3, pulse: 0.16 });
  b.glow(0, 0.95, 0.35, 1.0, '#fff0c8', { phase: 1.2, speed: 1.7, pulse: 0.26 });
  b.glow(0, 0.32, 0, 1.3, 'owner', { phase: 2, speed: 0.8, alpha: 0.42 });
  return b.build({ kind: 'building', type: 'turret', top: 1.55, labelY: 2.15, barY: 1.8, radius: 0.55, label: '哨戒塔' });
}

// ── 义体诊所 ────────────────────────────────────────────────────────────────
function buildClinic(owner = 'player') {
  const b = new Builder(owner);
  b.cy(0.66, 0.72, 0.09, PAL.metalDark, 0, 0.045, 0, { seg: 6 });
  // 主体（浅色圆角舱）
  b.box(0.74, 0.48, 0.56, '#b8b4c9', 0, 0.4, -0.06);
  b.box(0.78, 0.08, 0.6, '#d6d1e3', 0, 0.66, -0.06);
  b.box(0.6, 0.06, 0.44, '#7a9aa0', 0, 0.42, 0.22, { rx: 0.2 });
  // 大窗（荧青）
  for (let i = 0; i < 3; i++) b.box(0.15, 0.17, 0.03, '#8ff3ee', -0.22 + i * 0.21, 0.42, 0.215, { mat: 'emit', shade: 0.82 });
  b.box(0.7, 0.03, 0.04, '#8ff3ee', 0, 0.56, 0.215, { mat: 'emit', shade: 0.7 });
  // 入口雨棚
  b.box(0.3, 0.03, 0.18, PAL.metalLite, 0.26, 0.42, 0.36, { rx: 0.14 });
  b.box(0.16, 0.26, 0.03, '#2b3a44', 0.26, 0.32, 0.21);
  b.box(0.17, 0.07, 0.04, '#8ff3ee', 0.26, 0.5, 0.22, { mat: 'emit', shade: 0.8 });
  // 屋顶发光十字（标志）
  b.box(0.09, 0.48, 0.07, '#c8fff6', -0.12, 1.1, -0.08, { mat: 'emit' });
  b.box(0.4, 0.09, 0.07, '#c8fff6', -0.12, 1.1, -0.08, { mat: 'emit' });
  b.box(0.14, 0.06, 0.1, PAL.metalMid, -0.12, 0.82, -0.08);
  // 侧面十字灯柱
  b.cyl(0.028, 1.35, PAL.metalLite, -0.5, 0.78, 0.24, { seg: 5 });
  b.box(0.05, 0.22, 0.03, '#c8fff6', -0.5, 1.34, 0.25, { mat: 'emit' });
  b.box(0.2, 0.05, 0.03, '#c8fff6', -0.5, 1.34, 0.25, { mat: 'emit' });
  b.box(0.16, 0.03, 0.04, '#ffd37c', -0.5, 1.6, 0.25, { mat: 'emit' });
  // 医疗气罐 / 管线 / 花槽
  b.cyl(0.1, 0.36, '#7f9aa8', 0.42, 0.4, -0.3, { seg: 8 });
  b.sph(0.1, '#8fb0be', 0.42, 0.68, -0.3, { sy: 0.55 });
  b.bar(0.42, 0.42, -0.2, 0.3, 0.44, -0.06, 0.04, PAL.metalMid);
  b.box(0.2, 0.1, 0.12, '#6b5766', -0.36, 0.19, 0.46);
  for (let i = 0; i < 3; i++) b.cone(0.045, 0.16, i % 2 ? '#7bf5df' : '#8fe7c9', -0.42 + i * 0.06, 0.3, 0.46, { seg: 5 });
  // 小天线
  b.cyl(0.012, 0.36, PAL.metalLite, 0.36, 0.9, -0.28, { seg: 5 });
  b.sph(0.028, '#fff', 0.36, 1.08, -0.28, { mat: 'accent' });
  // 光
  b.glow(-0.12, 1.12, -0.04, 2.3, '#a8fff2', { phase: 0.3, speed: 0.95, pulse: 0.16 });
  b.glow(0, 0.46, 0.2, 1.6, '#9ff5ee', { phase: 1.2, speed: 1.2, pulse: 0.12, alpha: 0.8 });
  b.glow(-0.5, 1.36, 0.25, 1.05, '#c8fff6', { phase: 2.1, speed: 1.4 });
  b.glow(0.26, 0.5, 0.36, 0.75, '#ffd9a0', { phase: 0.7, speed: 1.8, alpha: 0.8 });
  b.emitter(0.42, 0.74, -0.3, { rate: 1.1, size: 0.14, life: 1.9, rise: 0.38, spread: 0.08, color: '#d8fff9', alpha: 0.14 });
  return b.build({ kind: 'building', type: 'clinic', top: 1.72, labelY: 2.4, barY: 2.0, radius: 0.76, label: '义体诊所' });
}

// ── 远航埠 ──────────────────────────────────────────────────────────────────
function buildDock(owner = 'player') {
  const b = new Builder(owner);
  b.cy(0.68, 0.76, 0.1, PAL.metalDark, 0, 0.05, 0, { seg: 6 });
  // 发射台
  b.cy(0.5, 0.56, 0.08, PAL.metal, 0, 0.14, 0.06, { seg: 12 });
  b.torus(0.4, 0.025, '#fff', 0, 0.185, 0.06, { mat: 'accent', flat: true, radial: 4, tubular: 30 });
  b.torus(0.26, 0.018, '#ffd37c', 0, 0.185, 0.06, { mat: 'emit', flat: true, radial: 4, tubular: 26 });
  for (let i = 0; i < 4; i++) {
    const a = i * 1.57 + 0.78;
    b.box(0.075, 0.035, 0.075, '#ffd37c', Math.sin(a) * 0.46, 0.07, 0.06 + Math.cos(a) * 0.46, { mat: 'emit' });
  }
  // 火箭
  b.cy(0.14, 0.075, 0.12, '#3a374e', 0, 0.26, 0.06, { seg: 10 });
  b.cyl(0.115, 0.82, '#d7d2e3', 0, 0.7, 0.06, { seg: 12 });
  b.cy(0.115, 0.115, 0.08, '#ffb35e', 0, 0.74, 0.06, { seg: 12 });
  b.cyl(0.117, 0.1, '#8ff3ee', 0, 0.94, 0.06, { seg: 12, mat: 'emit', shade: 0.7 });
  b.cy(0.115, 0.115, 0.36, '#e9e4f4', 0, 1.3, 0.06, { seg: 12 });
  b.cone(0.115, 0.42, '#f2eefb', 0, 1.69, 0.06, { seg: 12 });
  b.cone(0.04, 0.16, '#ffb35e', 0, 1.95, 0.06, { seg: 8 });
  for (let i = 0; i < 3; i++) {
    const a = i * 2.094 + 0.5;
    b.box(0.06, 0.3, 0.2, '#8b86a3', Math.sin(a) * 0.16, 0.36, 0.06 + Math.cos(a) * 0.16, { ry: a, rz: -0.12 });
  }
  b.sph(0.04, '#ffe3ae', 0.13, 1.36, 0.08, { mat: 'emit' });
  // 发射架（左侧格构 + 悬臂）
  const tower = [[-0.44, 0.18, -0.06], [-0.34, 0.18, -0.06], [-0.34, 0.18, -0.26], [-0.44, 0.18, -0.26]];
  const tt = [[-0.43, 2.62, -0.1], [-0.38, 2.62, -0.1], [-0.38, 2.62, -0.2], [-0.43, 2.62, -0.2]];
  for (let i = 0; i < 4; i++) b.bar(...tower[i], ...tt[i], 0.036, PAL.metalLite);
  for (let li = 0; li < 5; li++) {
    const t = 0.2 + li * 0.16;
    for (let i = 0; i < 4; i++) {
      const a = tower[i], c = tower[(i + 1) % 4];
      b.bar(lerp(a[0], tt[i][0], t), lerp(a[1], tt[i][1], t), lerp(a[2], tt[i][2], t), lerp(c[0], tt[(i + 1) % 4][0], t), lerp(c[1], tt[(i + 1) % 4][1], t), lerp(c[2], tt[(i + 1) % 4][2], t), 0.024, PAL.metalMid);
    }
  }
  // 悬臂横跨火箭
  b.box(0.5, 0.07, 0.1, PAL.metalMid, -0.18, 2.26, -0.14);
  b.bar(-0.4, 2.3, -0.14, -0.02, 1.96, -0.02, 0.03, PAL.metalMid);
  b.box(0.1, 0.34, 0.08, PAL.metalLite, -0.08, 2.06, -0.06);
  b.box(0.05, 0.1, 0.05, '#fff', -0.08, 1.94, 0.0, { mat: 'accent' });
  b.cyl(0.016, 0.36, PAL.metalLite, -0.43, 2.8, -0.15, { seg: 5 });
  b.sph(0.035, '#fff', -0.43, 2.99, -0.15, { mat: 'accent' });
  // 燃料罐
  for (const [tx, tz] of [[0.42, -0.34], [0.54, -0.16]]) {
    b.cyl(0.11, 0.34, '#b8adc6', tx, 0.36, tz, { seg: 8 });
    b.sph(0.11, '#c8bfd6', tx, 0.6, tz, { sy: 0.6 });
    b.torus(0.115, 0.018, '#ffd37c', tx, 0.42, tz, { mat: 'emit', flat: true, shade: 0.8 });
  }
  b.bar(0.4, 0.3, -0.24, 0.22, 0.3, 0.02, 0.045, PAL.metalMid);
  // 小旗
  addFlag(b, 0.5, 0.62, 0.36, 0.5, 0.24, 0.4);
  // 光
  b.glow(0, 1.3, 0.06, 2.2, '#ffd28a', { phase: 0.2, speed: 1.1, pulse: 0.14 });
  b.glow(0, 0.3, 0.06, 2.0, 'owner', { phase: 1.2, speed: 0.9, pulse: 0.16 });
  b.glow(-0.43, 3.02, -0.15, 0.9, '#ffd37c', { phase: 1.8, speed: 2.4, pulse: 0.45 });
  b.glow(0, 0.32, 0.06, 1.4, '#ffe5bc', { phase: 0.6, speed: 1.7, pulse: 0.3, alpha: 0.8 });
  b.emitter(0.0, 0.2, 0.16, { rate: 2.0, size: 0.2, life: 2.1, rise: 0.42, spread: 0.14, color: '#dbe6ff', alpha: 0.2 });
  b.emitter(0.42, 0.66, -0.34, { rate: 1.3, size: 0.14, life: 1.8, rise: 0.36, spread: 0.08, color: '#e6ecff', alpha: 0.16 });
  return b.build({ kind: 'building', type: 'dock', top: 3.1, labelY: 3.85, barY: 3.42, radius: 0.78, label: '远航埠' });
}

// ── 通用据点（兜底）─────────────────────────────────────────────────────────
function buildStronghold(owner = 'player') {
  const b = new Builder(owner);
  b.cy(0.72, 0.82, 0.14, PAL.metalDark, 0, 0.07, 0, { seg: 6 });
  b.box(0.9, 0.62, 0.78, PAL.metalMid, 0, 0.45, 0);
  b.box(1.0, 0.12, 0.86, PAL.metalLite, 0, 0.8, 0);
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + Math.PI / 4;
    b.box(0.3, 0.22, 0.12, PAL.metalDark, Math.sin(a) * 0.5, 0.95, Math.cos(a) * 0.5, { ry: a });
  }
  b.cy(0.3, 0.42, 0.8, PAL.metal, 0, 1.28, 0, { seg: 8 });
  b.box(0.3, 0.06, 0.03, '#fff', 0, 1.2, 0.32, { mat: 'accent' });
  b.box(0.06, 0.3, 0.03, '#fff', 0, 1.2, 0.32, { mat: 'accent' });
  b.cy(0.46, 0.56, 0.12, PAL.metalDark, 0, 1.72, 0, { seg: 8 });
  addFlag(b, 0.32, 1.7, 0, 0.7, 0.34, 0.4);
  b.glow(0, 1.2, 0.3, 1.8, 'owner', { phase: 0.4, speed: 1.2, pulse: 0.18 });
  b.glow(0, 1.93, 0, 1.4, '#ffd37c', { phase: 1.1, speed: 1.8, pulse: 0.3 });
  return b.build({ kind: 'building', type: 'stronghold', top: 2.3, labelY: 2.8, barY: 2.5, radius: 0.8, label: '街区核心' });
}

// ── 五方街区据点 ────────────────────────────────────────────────────────────
function buildDeepwell(owner = 'vein') {
  const b = new Builder(owner);
  // 基座
  b.cy(0.88, 0.98, 0.16, PAL.metalDark, 0, 0.08, 0, { seg: 6 });
  b.cy(0.78, 0.86, 0.14, '#3a3330', 0, 0.23, 0, { seg: 6, ry: Math.PI / 6 });
  // 主井架 — 四根巨型铆接腿
  const bs = [[-0.46, 0.3, -0.34], [0.46, 0.3, -0.34], [0.46, 0.3, 0.34], [-0.46, 0.3, 0.34]];
  const tp = [[-0.14, 4.05, -0.1], [0.14, 4.05, -0.1], [0.14, 4.05, 0.1], [-0.14, 4.05, 0.1]];
  const at = (i, t) => [lerp(bs[i][0], tp[i][0], t), lerp(bs[i][1], tp[i][1], t), lerp(bs[i][2], tp[i][2], t)];
  for (let i = 0; i < 4; i++) b.bar(...bs[i], ...tp[i], 0.095, '#4c4440');
  for (const t of [0.2, 0.42, 0.64, 0.84]) {
    for (let i = 0; i < 4; i++) {
      const a = at(i, t), c = at((i + 1) % 4, t);
      b.bar(...a, ...c, 0.045, '#6a5a50');
      const d = at((i + 1) % 4, Math.min(0.98, t + 0.19));
      b.bar(...a, ...d, 0.03, '#8a7660', { shade: 0.9 });
      // 补丁板
      if ((i + Math.round(t * 10)) % 3 === 0) {
        const pm = [(a[0] + c[0]) / 2, a[1], (a[2] + c[2]) / 2];
        b.box(0.22, 0.15, 0.04, i % 2 ? '#7a5a3e' : '#5a4a52', pm[0], pm[1], pm[2], { ry: (i + 0.5) * Math.PI / 2 + Math.PI / 4 });
      }
    }
  }
  // 天车平台 + 大滑轮
  b.box(0.52, 0.12, 0.38, '#514844', 0, 4.08, 0);
  b.box(0.62, 0.06, 0.48, '#6f6256', 0, 4.17, 0);
  b.torus(0.27, 0.055, '#a38d70', 0, 4.44, 0, { flat: false, radial: 5, tubular: 28 });
  b.box(0.05, 0.54, 0.05, '#8a7a66', 0, 4.44, 0);
  b.box(0.08, 0.08, 0.12, '#615548', 0, 4.44, 0.02);
  // 提升罐笼（井架内）
  b.cy(0.2, 0.24, 0.5, '#5a5049', 0, 1.55, 0, { seg: 8 });
  b.box(0.08, 0.28, 0.08, '#ffb35e', 0, 1.64, 0.22, { mat: 'emit', shade: 0.85 });
  b.torus(0.27, 0.032, '#c58a4a', 0, 1.55, 0, { mat: 'emit', flat: true, shade: 0.8 });
  b.cyl(0.025, 2.6, '#5a5148', 0, 3.0, 0, { seg: 5 });
  // 井口厂房
  b.box(0.62, 0.36, 0.36, '#5a4a3c', 0, 0.48, 0.32);
  b.box(0.68, 0.07, 0.4, '#7d6650', 0, 0.68, 0.32);
  for (let i = 0; i < 4; i++) b.box(0.085, 0.12, 0.02, i === 2 ? '#ffc071' : '#3a2c22', -0.21 + i * 0.14, 0.5, 0.51, { mat: i === 2 ? 'emit' : 'lit' });
  b.box(0.16, 0.26, 0.03, '#2a211c', 0.16, 0.38, 0.51);
  // 矿仓 + 管线
  for (const [sx, sz, sr, sh] of [[-0.6, 0.34, 0.15, 0.72], [0.62, 0.3, 0.13, 0.6]]) {
    b.cyl(sr, sh, '#6b5a4a', sx, 0.16 + sh / 2, sz, { seg: 10 });
    b.cone(sr * 1.02, 0.16, '#7e6a56', sx, 0.16 + sh + 0.08, sz, { seg: 10 });
    b.torus(sr * 1.02, 0.022, '#e2a85c', sx, 0.16 + sh * 0.6, sz, { mat: 'emit', flat: true, shade: 0.85 });
  }
  b.bar(-0.46, 0.5, 0.38, -0.22, 0.44, 0.3, 0.07, '#5a4f48');
  b.bar(0.46, 0.5, 0.36, 0.25, 0.5, 0.28, 0.07, '#5a4f48');
  b.bar(-0.25, 0.7, -0.2, -0.1, 1.3, -0.12, 0.055, '#6a5a4a');
  // 侧边大齿轮组 + 排气烟囱
  const gear = b.sub(0.5, 1.02, -0.06, { spin: { axis: 'z', speed: 0.5 } });
  gear.torus(0.3, 0.055, '#8a745c', 0, 0, 0, { flat: false, radial: 5, tubular: 24 });
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    gear.box(0.095, 0.095, 0.08, '#8a745c', Math.cos(a) * 0.34, Math.sin(a) * 0.34, 0, { rz: a });
  }
  gear.box(0.08, 0.42, 0.08, '#a08a6e', 0, 0, 0.06);
  gear.ico(0.08, '#e2a85c', 0, 0, 0.07, { mat: 'emit' });
  // 烟囱
  for (const [sx, sz, sh] of [[-0.58, -0.3, 1.0], [0.56, -0.38, 0.82]]) {
    b.cy(0.07, 0.1, sh, '#4b423d', sx, 0.3 + sh / 2, sz, { seg: 8 });
    b.torus(0.1, 0.025, '#c58a4a', sx, 0.3 + sh - 0.05, sz, { mat: 'emit', flat: true, shade: 0.8 });
    b.cy(0.075, 0.075, 0.07, '#221c1c', sx, 0.3 + sh + 0.02, sz, { seg: 8 });
  }
  // 灯与旗
  addFlag(b, 0.6, 1.62, 0.1, 0.72, 0.36, 0.4);
  addFlag(b, -0.58, 1.42, 0.1, 0.56, 0.28, -0.4);
  b.sph(0.06, '#ffe0b0', 0, 4.74, 0, { mat: 'emit' });
  b.box(0.26, 0.06, 0.04, '#ffcb7a', 0, 2.55, 0.45, { mat: 'emit' });
  b.box(0.1, 0.3, 0.04, '#ffcb7a', -0.36, 2.1, 0.42, { mat: 'emit', ry: 0.2 });
  // 光
  b.glow(0, 2.5, 0.1, 3.2, '#ffc06a', { phase: 0.2, speed: 1.1, pulse: 0.16 });
  b.glow(0, 4.56, 0, 1.9, '#ffd28a', { phase: 0.8, speed: 1.8, pulse: 0.28 });
  b.glow(0.5, 1.0, -0.1, 1.4, '#ffb35e', { phase: 1.6, speed: 1.35, pulse: 0.2 });
  b.glow(0, 0.5, 0.5, 2.2, '#ffae5a', { phase: 2.3, speed: 0.85, alpha: 0.5 });
  b.glow(0, 1.7, 0.2, 1.4, 'owner', { phase: 2.8, speed: 1.0, alpha: 0.5 });
  b.emitter(0, 4.3, 0, { rate: 4.5, size: 0.3, life: 2.8, rise: 0.62, spread: 0.16, color: '#e8d6bd', alpha: 0.24, sway: 0.4 });
  b.emitter(-0.58, 1.36, -0.3, { rate: 4.2, size: 0.26, life: 2.6, rise: 0.58, spread: 0.14, color: '#e8d6bd', alpha: 0.26, sway: 0.45 });
  b.emitter(0.56, 1.2, -0.38, { rate: 3.2, size: 0.22, life: 2.4, rise: 0.55, spread: 0.12, color: '#e8d6bd', alpha: 0.22, sway: 0.4 });
  return b.build({ kind: 'district', type: 'deepwell', id: 'deepwell', top: 4.85, labelY: 5.95, barY: 5.18, radius: 1, label: '深井塔' });
}

function buildAuditpost(owner = 'authority') {
  const b = new Builder(owner);
  // 六边形双层台基
  b.cy(0.86, 0.96, 0.12, '#3f4358', 0, 0.06, 0, { seg: 6 });
  b.cy(0.7, 0.82, 0.14, '#737890', 0, 0.19, 0, { seg: 6, ry: Math.PI / 6 });
  b.cy(0.56, 0.64, 0.1, '#c2c6db', 0, 0.31, 0, { seg: 6 });
  // 白塔主体（六棱）
  b.cy(0.32, 0.46, 2.25, '#cfd3e6', 0, 1.48, 0, { seg: 6 });
  b.cy(0.3, 0.33, 0.18, '#858ba6', 0, 0.44, 0, { seg: 6 });
  b.cy(0.28, 0.3, 0.08, '#eef0fb', 0, 1.62, 0, { seg: 6 });
  // 竖向冷白窗
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3;
    for (let k = 0; k < 3; k++) {
      b.box(0.045, 0.34, 0.03, k === 1 ? '#ffffff' : '#b8c1e6', Math.sin(a) * (0.385 - k * 0.02), 0.88 + k * 0.55, Math.cos(a) * (0.385 - k * 0.02), { mat: 'emit', ry: a, shade: k === 1 ? 1 : 0.72 });
    }
  }
  // 悬挑顶台
  b.cy(0.62, 0.42, 0.16, '#d8dcec', 0, 2.72, 0, { seg: 6, ry: Math.PI / 6 });
  b.cy(0.5, 0.62, 0.07, '#f3f4ff', 0, 2.83, 0, { seg: 6 });
  // 顶部指挥舱 + 窗带
  b.cy(0.26, 0.32, 0.36, '#b9bfd8', 0, 3.06, 0, { seg: 8 });
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3 + 0.3;
    b.box(0.11, 0.05, 0.03, '#ffffff', Math.sin(a) * 0.3, 3.12, Math.cos(a) * 0.3, { mat: 'emit', ry: a });
  }
  b.cy(0.1, 0.24, 0.14, '#8e94ae', 0, 3.3, 0, { seg: 8 });
  // 天线阵列 + 雷达碟
  b.cyl(0.03, 0.72, '#c4c9dd', 0.2, 3.46, -0.1, { seg: 6 });
  b.sph(0.06, '#fff', 0.2, 3.84, -0.1, { mat: 'emit' });
  b.torus(0.14, 0.018, '#e4e9ff', 0.2, 3.68, -0.1, { mat: 'emit', flat: true });
  const dish = b.sub(-0.14, 3.42, 0.12, { spin: { mode: 'sweep', axis: 'y', amp: 0.8, speed: 0.5, base: 0.4 } });
  dish.cy(0.36, 0.05, 0.17, '#e0e3f2', 0, 0, 0.12, { seg: 14, rx: 0.8 });
  dish.torus(0.34, 0.02, '#fff', 0, 0.02, 0.07, { mat: 'accent', flat: false, rx: 0.8, radial: 4, tubular: 24 });
  dish.bar(0, 0, 0.05, 0, 0.26, 0.4, 0.03, '#c4c9dd');
  dish.ico(0.05, '#ffffff', 0, 0.27, 0.4, { mat: 'emit' });
  // 旋转扫描环（白）
  const ring = b.sub(0, 2.06, 0, { spin: { axis: 'y', speed: 0.55 } });
  ring.torus(0.62, 0.026, '#fff', 0, 0, 0, { mat: 'accent', flat: true, radial: 4, tubular: 36 });
  for (let i = 0; i < 3; i++) ring.box(0.16, 0.05, 0.05, '#fff', Math.cos(i * 2.094) * 0.62, 0.03, Math.sin(i * 2.094) * 0.62, { mat: 'accent', ry: -i * 2.094 });
  // 侧翼楼 / 台阶 / 廊柱
  b.box(0.42, 0.32, 0.28, '#aeb4cc', -0.48, 0.42, 0.24, { ry: 0.35 });
  b.box(0.2, 0.045, 0.02, '#fff', -0.48, 0.48, 0.39, { mat: 'emit', ry: 0.35, shade: 0.8 });
  for (let i = 0; i < 3; i++) b.box(0.42 - i * 0.08, 0.045, 0.12, '#c9cddf', 0, 0.07 + i * 0.055, 0.8 + i * 0.1);
  for (const sx of [-0.2, 0.2]) {
    b.cyl(0.035, 0.5, '#e2e5f4', sx, 0.56, 0.62, { seg: 6 });
    b.box(0.1, 0.04, 0.1, '#b4b9d0', sx, 0.82, 0.62);
  }
  // 灯 / 探照光束
  addBeam(b, 0.2, 3.84, -0.1, '#dfe8ff', { len: 5.5, radius: 0.55, tilt: 0.62, yaw: 1.2, sweep: 0.6, speed: 0.3, phase: 0.2, opacity: 0.1 });
  addBeam(b, -0.3, 2.96, 0.3, '#cfdcff', { len: 4.2, radius: 0.42, tilt: 0.95, yaw: 2.8, sweep: 0.5, speed: 0.25, phase: 1.4, opacity: 0.08 });
  // 六署徽记：六根白条围成的环
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3;
    b.box(0.055, 0.24, 0.035, '#fff', Math.sin(a) * 0.2, 2.45, Math.cos(a) * 0.2 + 0.01, { mat: 'accent', ry: a });
  }
  b.glow(0, 3.05, 0, 3.0, '#e8ecff', { phase: 0.2, speed: 0.8, pulse: 0.12 });
  b.glow(0, 2.74, 0, 2.2, '#bdc9ff', { phase: 1.1, speed: 1.05, pulse: 0.16, alpha: 0.8 });
  b.glow(0, 3.9, 0, 1.3, '#ffffff', { phase: 2, speed: 2.2, pulse: 0.4 });
  b.glow(0, 0.5, 0.4, 2.4, '#c9d4ff', { phase: 1.7, speed: 0.7, alpha: 0.5 });
  b.emitter(-0.42, 0.56, -0.3, { rate: 1.3, size: 0.16, life: 2.0, rise: 0.38, spread: 0.08, color: '#eef2ff', alpha: 0.14 });
  return b.build({ kind: 'district', type: 'auditpost', id: 'auditpost', top: 3.95, labelY: 5.15, barY: 4.32, radius: 1, label: '六署稽核哨' });
}

function buildFalconpost(owner = 'falcon') {
  const b = new Builder(owner);
  // 基座
  b.cy(0.86, 0.96, 0.16, PAL.metalDark, 0, 0.08, 0, { seg: 6 });
  // 主营房
  b.box(0.86, 0.5, 0.62, '#3a4459', 0, 0.42, -0.04);
  b.box(0.94, 0.1, 0.7, '#55627b', 0, 0.7, -0.04);
  // 斜顶（前低后高）
  b.box(0.96, 0.07, 0.44, '#4a5770', 0, 0.85, 0.22, { rx: 0.2 });
  b.box(0.96, 0.07, 0.42, '#3d4a62', 0, 0.9, -0.28, { rx: -0.2 });
  b.cy(0.16, 0.16, 0.94, '#5d6a84', 0, 0.93, -0.04, { rz: Math.PI / 2, seg: 8 });
  // 窗带（钢蓝）
  for (let i = 0; i < 4; i++) b.box(0.13, 0.07, 0.02, '#cfe0ff', -0.28 + i * 0.18, 0.46, 0.275, { mat: 'emit', shade: 0.85 });
  for (let i = 0; i < 2; i++) b.box(0.13, 0.07, 0.02, '#cfe0ff', -0.22 + i * 0.28, 0.52, 0.43, { mat: 'emit', shade: 0.75, rx: 0.2 });
  // 门口沙袋 / 路障
  for (let i = 0; i < 4; i++) b.box(0.26, 0.1, 0.15, '#5e5860', -0.3 + i * 0.2, 0.24 + (i % 2) * 0.075, 0.5, { ry: 0.2 + i * 0.15 });
  // 中央塔楼
  b.box(0.34, 0.9, 0.34, '#4b5876', 0.26, 1.18, -0.2);
  b.box(0.42, 0.12, 0.42, '#67758f', 0.26, 1.68, -0.2);
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2;
    b.box(0.16, 0.06, 0.02, '#dbe9ff', 0.26 + Math.sin(a) * 0.18, 1.38, -0.2 + Math.cos(a) * 0.18, { mat: 'emit', ry: a, shade: 0.85 });
  }
  b.cy(0.17, 0.24, 0.16, '#5d6a84', 0.26, 1.86, -0.2, { seg: 6 });
  b.sph(0.06, '#e8f0ff', 0.26, 1.98, -0.2, { mat: 'emit' });
  b.cyl(0.016, 0.5, '#a9b8d4', 0.26, 2.26, -0.2, { seg: 5 });
  b.ico(0.04, '#fff', 0.26, 2.52, -0.2, { mat: 'accent' });
  // 隼翼（V 形双鳍）
  for (const s of [-1, 1]) {
    b.box(0.62, 0.1, 0.3, '#7d8ba6', s * 0.48, 1.42, -0.34, { rz: s * 0.46, ry: s * 0.18 });
    b.box(0.44, 0.07, 0.22, '#aebbd4', s * 0.52, 1.7, -0.36, { rz: s * 0.62, ry: s * 0.18 });
    b.box(0.26, 0.05, 0.18, '#e3ecff', s * 0.55, 1.96, -0.38, { rz: s * 0.78, ry: s * 0.18 });
    b.box(0.5, 0.035, 0.05, '#fff', s * 0.46, 1.47, -0.18, { rz: s * 0.46, mat: 'accent' });
  }
  // 侧边哨塔
  b.bar(-0.52, 0.24, 0.34, -0.52, 1.95, 0.34, 0.055, '#5a6884');
  b.box(0.24, 0.16, 0.24, '#56647f', -0.52, 2.0, 0.34);
  b.box(0.16, 0.05, 0.02, '#dbe9ff', -0.52, 2.02, 0.465, { mat: 'emit' });
  b.cone(0.22, 0.14, '#3c4860', -0.52, 2.16, 0.34, { seg: 4, ry: Math.PI / 4 });
  // 停放的机兵
  b.box(0.14, 0.26, 0.16, '#46516a', 0.56, 0.36, 0.38);
  b.box(0.22, 0.16, 0.2, '#5c6984', 0.56, 0.56, 0.38);
  b.box(0.06, 0.24, 0.06, '#7f8ca8', 0.68, 0.64, 0.42, { rx: 1.1 });
  // 旗帜 + 探照光束
  addFlag(b, -0.3, 1.2, -0.4, 0.8, 0.4, 0.3);
  addBeam(b, 0.26, 2.02, -0.2, '#c9e0ff', { len: 5.4, radius: 0.55, tilt: 0.7, yaw: 0.3, sweep: 0.72, speed: 0.34, phase: 0.4, opacity: 0.11 });
  addBeam(b, -0.52, 2.05, 0.34, '#c9e0ff', { len: 4.4, radius: 0.46, tilt: 0.9, yaw: 2.2, sweep: 0.62, speed: 0.3, phase: 1.8, opacity: 0.09 });
  // 光
  b.glow(0.26, 1.98, -0.2, 2.2, '#cfe2ff', { phase: 0.3, speed: 1.1, pulse: 0.18 });
  b.glow(0.26, 1.4, -0.16, 1.6, 'owner', { phase: 1.1, speed: 0.9, pulse: 0.14 });
  b.glow(0, 0.62, 0.42, 2.4, '#8fb4e6', { phase: 1.7, speed: 0.8, alpha: 0.5 });
  b.glow(-0.52, 2.03, 0.36, 1.0, '#ffd28a', { phase: 2.2, speed: 1.6, pulse: 0.25 });
  b.glow(0.26, 2.54, -0.2, 0.8, '#e6f0ff', { phase: 0.7, speed: 2.5, pulse: 0.4 });
  b.emitter(-0.3, 1.05, -0.35, { rate: 2.2, size: 0.2, life: 2.3, rise: 0.42, spread: 0.1, color: '#dfe7ff', alpha: 0.18 });
  return b.build({ kind: 'district', type: 'falconpost', id: 'falconpost', top: 2.7, labelY: 4.25, barY: 3.25, radius: 1, label: '灰隼营' });
}

function buildNightstreet(owner = 'neon') {
  const b = new Builder(owner);
  b.emitScale = 0.56;
  b.cy(0.86, 0.96, 0.14, '#2c1b37', 0, 0.07, 0, { seg: 6 });
  // 主拱门（南）
  for (const sx of [-0.5, 0.5]) {
    b.bar(sx, 0.2, 0.46, sx, 2.06, 0.46, 0.09, '#4a2a55');
    b.box(0.13, 0.13, 0.13, '#6a3a72', sx, 2.12, 0.46);
    b.box(0.06, 0.5, 0.04, '#ff5fa2', sx, 1.56, 0.52, { mat: 'emit' });
    b.box(0.12, 0.05, 0.04, '#ffd37c', sx, 0.84, 0.52, { mat: 'emit' });
  }
  b.box(1.18, 0.11, 0.16, '#4a2a55', 0, 2.14, 0.46);
  b.box(1.06, 0.085, 0.05, '#ff5fa2', 0, 2.19, 0.54, { mat: 'emit' });
  b.box(0.58, 0.08, 0.05, '#ffd37c', 0, 2.18, 0.545, { mat: 'emit' });
  for (let i = 0; i < 7; i++) b.box(0.075, 0.075, 0.05, i % 3 === 0 ? '#7bf5df' : i % 3 === 1 ? '#ffd37c' : '#ff8fc2', -0.42 + i * 0.14, 2.04, 0.51, { mat: 'emit', shade: 0.85 });
  b.box(0.28, 0.3, 0.06, '#2a1734', 0, 2.3, 0.46);
  b.cyl(0.02, 0.34, '#5a3264', 0, 2.58, 0.46, { seg: 5 });
  b.sph(0.065, '#ffe0a8', 0, 2.77, 0.46, { mat: 'emit' });
  // 高灯牌塔（左侧）
  b.bar(-0.46, 0.24, -0.36, -0.46, 2.72, -0.36, 0.08, '#4a2a55');
  for (let i = 0; i < 5; i++) {
    b.box(0.36, 0.22, 0.07, ['#ff5fa2', '#7bf5df', '#ffd37c', '#b68cff', '#ff8fc2'][i], -0.46, 2.48 - i * 0.24, -0.29, { mat: 'emit', ry: 0.16, shade: 0.95 });
    b.box(0.23, 0.055, 0.02, '#1e1428', -0.46, 2.48 - i * 0.24, -0.24, { ry: 0.16 });
  }
  b.sph(0.045, '#fff', -0.46, 2.82, -0.36, { mat: 'emit' });
  // 中央圆顶 / 舞台
  b.cy(0.32, 0.38, 0.18, '#553062', 0.02, 0.2, -0.12, { seg: 10 });
  b.sph(0.34, '#6a3574', 0.02, 0.44, -0.12, { sy: 0.72 });
  b.torus(0.34, 0.024, '#ff5fa2', 0.02, 0.4, -0.12, { mat: 'emit', flat: true });
  b.torus(0.26, 0.02, '#ffd37c', 0.02, 0.55, -0.12, { mat: 'emit', flat: true, rx: 0.25 });
  b.sph(0.075, '#ffe4b8', 0.02, 0.82, -0.12, { mat: 'emit' });
  b.torus(0.12, 0.025, '#ff5fa2', 0.02, 0.82, -0.12, { mat: 'emit', flat: true, rx: 0.9 });
  // 霓虹棚顶摊位群
  const stalls = [
    [-0.34, 0.74, 0.1, 0.44, 0.34, '#ff5fa2', '#ffd37c', 0.2],
    [0.32, 0.76, 0.08, 0.42, 0.34, '#7bf5df', '#ff5fa2', -0.18],
    [-0.32, 0.86, -0.28, 0.42, 0.34, '#ffd37c', '#ff8fc2', 0.12],
    [0.3, 0.92, -0.3, 0.42, 0.34, '#b68cff', '#7bf5df', -0.15],
  ];
  for (const [sx, sy, sz, sw, sd, c1, c2, slope] of stalls) {
    b.box(sw * 0.82, 0.28, sd * 0.78, '#33203d', sx, 0.32, sz);
    b.box(sw * 0.68, 0.06, sd * 0.58, '#ffcf8f', sx, 0.5, sz, { mat: 'emit', shade: 0.28 });
    for (const [ux, uz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) b.bar(sx + ux * sw * 0.4, 0.18, sz + uz * sd * 0.4, sx + ux * sw * 0.4, 0.92, sz + uz * sd * 0.4, 0.026, '#6a4174');
    b.box(sw * 0.53, 0.045, sd * 1.1, c1, sx - sw * 0.25, sy + 0.05, sz, { rz: slope, shade: 0.52 });
    b.box(sw * 0.53, 0.045, sd * 1.1, c2, sx + sw * 0.25, sy + 0.05, sz, { rz: -slope, shade: 0.52 });
    b.box(sw * 0.5, 0.028, 0.03, c1, sx - sw * 0.25, sy + 0.02, sz + sd * 0.54, { mat: 'emit', shade: 0.85, rz: slope });
    b.box(sw * 0.5, 0.028, 0.03, c2, sx + sw * 0.25, sy + 0.02, sz + sd * 0.54, { mat: 'emit', shade: 0.85, rz: -slope });
    b.box(sw * 0.6, 0.05, 0.04, '#ffd37c', sx, 0.72, sz + sd * 0.52, { mat: 'emit', shade: 0.72 });
    b.box(sw * 0.3, 0.18, 0.04, c1, sx + sw * 0.32, 0.62, sz + sd * 0.53, { mat: 'emit', shade: 0.62, ry: 0.2 });
  }
  // 灯串
  for (const [ax, ay, az, bx, by, bz] of [[-0.46, 1.7, 0.46, 0.0, 2.0, 0.1], [0.0, 2.0, 0.1, 0.46, 1.7, 0.48], [-0.46, 1.6, -0.34, 0.26, 1.8, -0.24], [-0.5, 1.24, -0.18, 0.42, 1.4, 0.2]]) {
    b.bar(ax, ay, az, bx, by, bz, 0.013, '#8b5c94');
    for (let i = 1; i < 6; i++) {
      const t = i / 6;
      b.sph(0.028, i % 3 === 0 ? '#7bf5df' : i % 3 === 1 ? '#ffd37c' : '#ff8fc2', lerp(ax, bx, t), lerp(ay, by, t) - 0.07 - Math.sin(t * Math.PI) * 0.1, lerp(az, bz, t), { mat: 'emit' });
    }
  }
  // 地面灯箱 / 霓虹地贴
  b.box(0.34, 0.035, 0.16, '#ff5fa2', 0.06, 0.16, 0.64, { mat: 'emit', shade: 0.8 });
  b.box(0.2, 0.035, 0.1, '#7bf5df', 0.34, 0.16, 0.6, { mat: 'emit', shade: 0.75 });
  // 小灯柱
  for (const [lx, lz] of [[-0.56, 0.1], [0.56, 0.12]]) {
    b.cyl(0.024, 0.78, '#5a3466', lx, 0.5, lz, { seg: 5 });
    b.sph(0.075, '#ff8fc2', lx, 0.92, lz, { mat: 'emit' });
    b.torus(0.11, 0.016, '#ffd37c', lx, 0.92, lz, { mat: 'emit', flat: true });
  }
  // 光
  b.glow(0, 1.64, 0.45, 0.72, '#ff5fa2', { phase: 0.2, speed: 1.3, pulse: 0.2, alpha: 0.14 });
  b.glow(-0.46, 1.9, -0.36, 0.55, '#ff7fbd', { phase: 0.9, speed: 1.75, pulse: 0.25, alpha: 0.15 });
  b.glow(0.02, 0.82, -0.12, 0.6, '#ffd37c', { phase: 1.5, speed: 1.1, pulse: 0.2, alpha: 0.15 });
  b.glow(0.34, 0.9, 0.08, 0.46, '#7bf5df', { phase: 2.2, speed: 1.4, pulse: 0.22, alpha: 0.16 });
  b.glow(-0.34, 0.95, 0.1, 0.46, '#ffa4cc', { phase: 2.7, speed: 1.12, alpha: 0.14 });
  b.glow(0.3, 1.06, -0.3, 0.46, '#c39aff', { phase: 3.3, speed: 1.5, alpha: 0.14 });
  b.glow(0, 2.86, 0.46, 0.4, '#ffe2b0', { phase: 0.6, speed: 2.0, pulse: 0.35, alpha: 0.22 });
  return b.build({ kind: 'district', type: 'nightstreet', id: 'nightstreet', top: 2.85, labelY: 4.05, barY: 3.18, radius: 1, label: '不夜街' });
}

function buildMachineyard(owner = 'machine') {
  const b = new Builder(owner);
  b.cy(0.86, 0.96, 0.14, '#162b2b', 0, 0.07, 0, { seg: 6 });
  // 机工车间（圆柱 + 方舱）
  b.cy(0.42, 0.48, 0.7, '#3a5050', -0.2, 0.5, -0.2, { seg: 12 });
  b.cy(0.46, 0.46, 0.08, '#587674', -0.2, 0.88, -0.2, { seg: 12 });
  b.torus(0.44, 0.022, '#74efc0', -0.2, 0.86, -0.2, { mat: 'emit', flat: true });
  b.box(0.5, 0.44, 0.44, '#324a4a', 0.3, 0.36, 0.1);
  b.box(0.55, 0.06, 0.48, '#5a7a76', 0.3, 0.6, 0.1);
  for (let i = 0; i < 3; i++) b.box(0.12, 0.1, 0.02, i === 1 ? '#a8ffe2' : '#3a5a58', 0.12 + i * 0.16, 0.42, 0.33, { mat: i === 1 ? 'emit' : 'lit' });
  // 烟囱 / 管道
  for (const [px, pz, ph] of [[-0.5, 0.22, 1.1], [0.56, -0.3, 0.9]]) {
    b.cy(0.07, 0.1, ph, '#2f4545', px, 0.28 + ph / 2, pz, { seg: 8 });
    b.torus(0.095, 0.022, '#74efc0', px, 0.28 + ph - 0.04, pz, { mat: 'emit', flat: true, shade: 0.8 });
    b.cy(0.075, 0.075, 0.06, '#0e1c1c', px, 0.28 + ph + 0.02, pz, { seg: 8 });
  }
  b.bar(-0.3, 0.3, 0.25, -0.5, 0.86, 0.22, 0.07, '#46625f');
  b.bar(-0.2, 0.5, 0.2, 0.3, 0.5, 0.34, 0.06, '#46625f');
  // 大齿轮（旋转）
  const gear = b.sub(0.34, 1.1, -0.3, { spin: { axis: 'z', speed: 0.55 } });
  gear.torus(0.4, 0.07, '#6d8e88', 0, 0, 0, { flat: false, radial: 5, tubular: 28 });
  gear.torus(0.2, 0.035, '#98bcb2', 0, 0, 0.02, { flat: false, radial: 4, tubular: 20 });
  for (let i = 0; i < 10; i++) {
    const a = i * Math.PI / 5;
    gear.box(0.1, 0.1, 0.1, '#7da39c', Math.cos(a) * 0.45, Math.sin(a) * 0.45, 0, { rz: a });
  }
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; gear.box(0.05, 0.4, 0.06, '#5c7c78', Math.cos(a) * 0.2, Math.sin(a) * 0.2, 0, { rz: a }); }
  gear.ico(0.09, '#74efc0', 0, 0, 0.08, { mat: 'emit' });
  b.bar(0.34, 0.7, -0.32, 0.34, 1.1, -0.3, 0.1, '#3c5553');
  // 吊臂（旋转扫掠）
  const crane = b.sub(-0.34, 0.76, 0.3, { spin: { axis: 'y', speed: 0.35 } });
  crane.cy(0.12, 0.17, 0.9, '#4a6864', 0, 0.45, 0, { seg: 8 });
  crane.box(0.16, 0.12, 0.16, '#6f918a', 0, 0.94, 0);
  crane.bar(0, 0.98, 0, 0.7, 1.76, 0, 0.09, '#6d8e88');
  crane.bar(0, 1.3, 0, 0.52, 1.76, 0, 0.05, '#5d7c77');
  crane.bar(0.68, 1.72, 0, 0.68, 1.18, 0, 0.022, '#9fc4bb');
  crane.box(0.16, 0.12, 0.12, '#3c5553', 0.68, 1.12, 0);
  crane.box(0.05, 0.05, 0.05, '#fff', 0.68, 1.05, 0, { mat: 'accent' });
  crane.sph(0.06, '#ffe0a8', 0, 1.02, 0, { mat: 'emit' });
  // 机械臂组
  for (const [ax, az, ar, sc] of [[0.46, 0.36, 0.6, 1], [0.3, 0.48, -0.5, 0.8]]) {
    b.cy(0.1 * sc, 0.14 * sc, 0.22, '#3d5855', ax, 0.24, az, { seg: 8 });
    b.bar(ax, 0.36, az, ax + Math.cos(ar) * 0.28, 0.72, az + Math.sin(ar) * 0.28, 0.075 * sc, '#6d8e88');
    b.bar(ax + Math.cos(ar) * 0.28, 0.72, az + Math.sin(ar) * 0.28, ax + Math.cos(ar) * 0.44, 0.52, az + Math.sin(ar) * 0.44, 0.055 * sc, '#98bcb2');
    b.ico(0.05, '#74efc0', ax + Math.cos(ar) * 0.44, 0.5, az + Math.sin(ar) * 0.44, { mat: 'emit' });
  }
  // 太阳能板 / 天线
  for (const sx of [-0.36, 0.36]) {
    b.bar(sx, 0.84, 0.36, sx, 1.2, 0.36, 0.035, '#6f918a');
    b.box(0.42, 0.035, 0.3, '#2b4d52', sx, 1.24, 0.38, { rx: 0.5, ry: sx > 0 ? 0.3 : -0.3 });
    b.box(0.36, 0.012, 0.24, '#74efc0', sx, 1.265, 0.385, { rx: 0.5, ry: sx > 0 ? 0.3 : -0.3, mat: 'emit', shade: 0.35 });
  }
  b.cyl(0.016, 0.62, '#9fc4bb', 0.56, 1.0, -0.2, { seg: 5 });
  b.sph(0.035, '#fff', 0.56, 1.32, -0.2, { mat: 'accent' });
  addFlag(b, -0.58, 1.0, 0.06, 0.62, 0.3, 0.2);
  // 光
  b.glow(0, 1.14, -0.02, 3.0, '#74efc0', { phase: 0.2, speed: 1.1, pulse: 0.16 });
  b.glow(-0.2, 0.92, -0.2, 2.0, '#a8ffe2', { phase: 0.9, speed: 1.25, pulse: 0.16 });
  b.glow(0.34, 1.1, -0.3, 1.7, '#7ff5d2', { phase: 1.6, speed: 1.45, pulse: 0.2 });
  b.glow(0.3, 0.5, 0.36, 2.0, '#74efc0', { phase: 2.2, speed: 0.8, alpha: 0.5 });
  b.glow(-0.34, 1.06, 0.3, 1.2, '#ffd9a0', { phase: 2.6, speed: 1.7, pulse: 0.3 });
  b.glow(0, 0.4, 0.3, 1.5, 'owner', { phase: 3.0, speed: 1.0, alpha: 0.45 });
  b.emitter(-0.5, 1.42, 0.22, { rate: 3.8, size: 0.24, life: 2.4, rise: 0.52, spread: 0.12, color: '#d3ffe9', alpha: 0.2, sway: 0.35 });
  b.emitter(0.56, 1.22, -0.3, { rate: 2.8, size: 0.2, life: 2.2, rise: 0.46, spread: 0.1, color: '#d3ffe9', alpha: 0.18, sway: 0.3 });
  return b.build({ kind: 'district', type: 'machineyard', id: 'machineyard', top: 3.05, labelY: 4.15, barY: 3.32, radius: 1, label: '机工坞' });
}

// 对外：建筑 / 据点入口
const BUILDING_BUILDERS = {
  core: buildCore, ice_rig: buildIceRig, ore_rig: buildOreRig, he3_rig: buildHe3Rig,
  hab: buildHab, power: buildPower, garrison: buildGarrison, relay: buildRelay,
  market: buildMarket, turret: buildTurret, clinic: buildClinic, dock: buildDock,
  stronghold: buildStronghold,
};
const DISTRICT_BUILDERS = {
  homelamp: buildCore, deepwell: buildDeepwell, auditpost: buildAuditpost,
  falconpost: buildFalconpost, nightstreet: buildNightstreet, machineyard: buildMachineyard,
};

export function buildBuildingModel(type, owner = 'player') {
  const fn = BUILDING_BUILDERS[type] || buildStronghold;
  const meta = fn(owner);
  meta.kind = 'building';
  meta.type = type;
  return meta;
}

export function buildDistrictModel(id, owner) {
  const fn = DISTRICT_BUILDERS[id] || buildStronghold;
  const meta = fn(owner || 'player');
  meta.kind = 'district';
  meta.id = id;
  meta.type = id;
  return meta;
}

// ────────────────────────────────────────────────────────────────────────────
// 建造幽灵共用：把模型的几何（lit 合并网格）复制成一个 hologram 材质网格
// 在 worldScene 里直接用模型 group 遍历替换材质也行；这里留一个工具。
// ────────────────────────────────────────────────────────────────────────────
export function makeGhostFromMeta(meta, valid) {
  const g = meta.group.clone(true);
  g.traverse((o) => { if (o.userData && o.userData.noGhost) o.visible = false; });
  const col = valid ? '#7ff5e4' : '#ff5c6e';
  const matFill = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.42, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false });
  const matWire = new THREE.MeshBasicMaterial({ color: col, wireframe: true, transparent: true, opacity: 0.62, depthWrite: false, toneMapped: false, fog: false });
  const meshes = [];
  g.traverse((o) => { if (o.isMesh) meshes.push(o); });
  for (const m of meshes) {
    // 只保留 lit 网格 + accent 网格；发光小灯在幽灵态也用同一 tint
    m.material = matFill;
    m.castShadow = false; m.receiveShadow = false;
    if (m.geometry.attributes.position.count < 6000) {
      const w = new THREE.Mesh(m.geometry, matWire);
      w.renderOrder = 4;
      m.add(w);
    }
  }
  g.renderOrder = 3;
  return { group: g, matFill, matWire };
}
