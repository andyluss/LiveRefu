// 《金稔纪 · 万穗长明》主屏 3D 长明庄 —— 通用工具
// 数学 / 确定性随机 / 合批几何袋 / 地形函数 / 飘带（水渠、道路）/ 程序化 Canvas 贴图 /
// 风摆材质 / 水面材质。无外部资源，所有纹理都是这里的 canvas 现画。
import * as THREE from '../../vendor/three.module.js';

export const TAU = Math.PI * 2;
export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};
export const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);

// ---------- 确定性随机（每次打开场景，长明庄都长得一样） ----------
export function makeRng(seed = 1) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const rr = (rng, a, b) => a + (b - a) * rng();
export const pick = (rng, arr) => arr[Math.floor(rng() * arr.length) % arr.length];

function hash2(x, y, seed = 17) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}
export function valueNoise(x, y, seed = 17) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi, seed), b = hash2(xi + 1, yi, seed);
  const c = hash2(xi, yi + 1, seed), d = hash2(xi + 1, yi + 1, seed);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}
export function fbm(x, y, octaves = 4, seed = 17) {
  let sum = 0, amp = 0.5, freq = 1, norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise(x * freq, y * freq, seed + i * 31);
    norm += amp; amp *= 0.5; freq *= 2.02;
  }
  return sum / norm;
}

// 颜色：hex → THREE.Color（线性空间），可带明度抖动
export function tint(hex, k = 1) {
  return new THREE.Color(hex).multiplyScalar(k);
}
export function mixColor(a, b, t) {
  return new THREE.Color(a).lerp(new THREE.Color(b), t);
}

// ---------- 合批几何袋：大量静态小物 → 1 个 draw call ----------
export class GeoBag {
  constructor() {
    this.positions = [];
    this.normals = [];
    this.colors = [];
    this.count = 0;
  }

  // add(geometry, color, { position, rx/ry/rz 或 quaternion, scale, order, shade })
  add(geometry, color, opts = {}) {
    const src = geometry.index ? geometry.toNonIndexed() : geometry;
    const g = src === geometry ? geometry.clone() : src;
    const p = opts.position || [0, 0, 0];
    const s = opts.scale === undefined ? [1, 1, 1]
      : (typeof opts.scale === 'number' ? [opts.scale, opts.scale, opts.scale] : opts.scale);
    const q = new THREE.Quaternion();
    if (opts.quaternion) q.copy(opts.quaternion);
    else q.setFromEuler(new THREE.Euler(opts.rx || 0, opts.ry || 0, opts.rz || 0, opts.order || 'XYZ'));
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(p[0], p[1], p[2]), q, new THREE.Vector3(s[0], s[1], s[2]),
    );
    g.applyMatrix4(m);

    const pos = g.getAttribute('position');
    let nor = g.getAttribute('normal');
    if (!nor) { g.computeVertexNormals(); nor = g.getAttribute('normal'); }
    if (!pos || !nor) throw new Error('GeoBag.add: geometry needs position');

    const c = color instanceof THREE.Color ? color : new THREE.Color(color);
    const shade = opts.shade === undefined ? 1 : opts.shade;
    const r = c.r * shade, gg = c.g * shade, b = c.b * shade;
    const n = pos.count;
    const P = this.positions, N = this.normals, C = this.colors;
    for (let i = 0; i < n; i++) {
      P.push(pos.getX(i), pos.getY(i), pos.getZ(i));
      N.push(nor.getX(i), nor.getY(i), nor.getZ(i));
      C.push(r, gg, b);
    }
    this.count += n;
    g.dispose();
    return this;
  }

  // 直接把一个已经写好的 BufferGeometry（带 color attribute）并进来
  addColored(geometry, matrix = null) {
    let g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    if (matrix) g.applyMatrix4(matrix);
    const pos = g.getAttribute('position');
    let nor = g.getAttribute('normal');
    const colAttr = g.getAttribute('color');
    if (!nor) { g.computeVertexNormals(); nor = g.getAttribute('normal'); }
    for (let i = 0; i < pos.count; i++) {
      this.positions.push(pos.getX(i), pos.getY(i), pos.getZ(i));
      this.normals.push(nor.getX(i), nor.getY(i), nor.getZ(i));
      if (colAttr) this.colors.push(colAttr.getX(i), colAttr.getY(i), colAttr.getZ(i));
      else this.colors.push(1, 1, 1);
    }
    this.count += pos.count;
    g.dispose();
    return this;
  }

  build(material, name = 'jinren-merged') {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    geo.computeBoundingSphere();
    geo.computeBoundingBox();
    const mesh = new THREE.Mesh(geo, material);
    mesh.name = name;
    return mesh;
  }
}

// 常用图元包装（都直接进 bag）
export function addBox(bag, color, w, h, d, x, y, z, opts = {}) {
  const g = new THREE.BoxGeometry(w, h, d, opts.segX || 1, opts.segY || 1, opts.segZ || 1);
  bag.add(g, color, { ...opts, position: [x, y, z] });
  g.dispose();
  return bag;
}
export function addCyl(bag, color, rTop, rBot, h, x, y, z, opts = {}) {
  const g = new THREE.CylinderGeometry(rTop, rBot, h, opts.seg || 8, opts.hseg || 1, !!opts.open, opts.thetaStart || 0, opts.thetaLength || TAU);
  bag.add(g, color, { ...opts, position: [x, y, z] });
  g.dispose();
  return bag;
}
export function addCone(bag, color, r, h, x, y, z, opts = {}) {
  const g = new THREE.ConeGeometry(r, h, opts.seg || 7, opts.hseg || 1, !!opts.open, opts.thetaStart || 0, opts.thetaLength || TAU);
  bag.add(g, color, { ...opts, position: [x, y, z] });
  g.dispose();
  return bag;
}
export function addIco(bag, color, r, x, y, z, opts = {}) {
  const g = new THREE.IcosahedronGeometry(r, opts.detail === undefined ? 0 : opts.detail);
  bag.add(g, color, { ...opts, position: [x, y, z] });
  g.dispose();
  return bag;
}
export function addDodeca(bag, color, r, x, y, z, opts = {}) {
  const g = new THREE.DodecahedronGeometry(r, opts.detail === undefined ? 0 : opts.detail);
  bag.add(g, color, { ...opts, position: [x, y, z] });
  g.dispose();
  return bag;
}
export function addSphere(bag, color, r, x, y, z, opts = {}) {
  const g = new THREE.SphereGeometry(r, opts.ws || 8, opts.hs || 6, opts.phiStart || 0, opts.phiLength || TAU, opts.thetaStart || 0, opts.thetaLength === undefined ? Math.PI : opts.thetaLength);
  bag.add(g, color, { ...opts, position: [x, y, z] });
  g.dispose();
  return bag;
}
export function addTorus(bag, color, r, tube, x, y, z, opts = {}) {
  const g = new THREE.TorusGeometry(r, tube, opts.rseg || 5, opts.tseg || 12, opts.arc || TAU);
  bag.add(g, color, { ...opts, position: [x, y, z] });
  g.dispose();
  return bag;
}
// 一根有粗细的“线/绳/枝”：两点之间的圆柱
export function addBeam(bag, color, a, b, radius, opts = {}) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
  const d = B.clone().sub(A);
  const len = d.length();
  if (len < 1e-5) return bag;
  const g = new THREE.CylinderGeometry(opts.rTop === undefined ? radius : opts.rTop, opts.rBot === undefined ? radius : opts.rBot, len, opts.seg || 5, 1);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize());
  const mid = A.clone().add(B).multiplyScalar(0.5);
  bag.add(g, color, { quaternion: q, position: [mid.x, mid.y, mid.z] });
  g.dispose();
  return bag;
}
// 沿一串点生成的管子（树枝 / 绳 / 尾巴）
export function addTube(bag, color, points, radius, opts = {}) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  const g = new THREE.TubeGeometry(curve, opts.seg || 12, radius, opts.radial || 5, false);
  bag.add(g, color, opts);
  g.dispose();
  return bag;
}

// 一束铺满的四边形（草叶、布条、叶片）
export function addQuad(bag, color, corners, opts = {}) {
  // corners: 4 个 [x,y,z]，顺序 = 逆时针（从正面看）
  const g = new THREE.BufferGeometry();
  const [a, b, c, d] = corners;
  g.setAttribute('position', new THREE.Float32BufferAttribute([
    ...a, ...b, ...c, ...a, ...c, ...d,
  ], 3));
  g.computeVertexNormals();
  bag.add(g, color, opts);
  g.dispose();
  return bag;
}

// ---------- 地形 ----------
// 长明庄的台地：中间（五块田所在）是平的，四周缓缓隆起；后右是雾岭高坡，
// 后左留种祠下有一小丘。整体是一块“从金稔星球上切下来的”浮空 diorama。
export const TERRAIN = {
  cx: 0, cz: -0.5, rx: 24.6, rz: 19.6,
  watch: { x: 10.6, z: -10.0, h: 3.95, r0: 1.35, r1: 5.9 },
  seed: { x: -8.7, z: -11.45, h: 0.78, r0: 1.6, r1: 3.9 },
};
export function rimBoundary(theta) {
  return 1 + 0.055 * Math.sin(theta * 3 + 0.8) + 0.035 * Math.sin(theta * 5 + 2.1) + 0.022 * Math.sin(theta * 9 + 0.3);
}
export function terrainHeight(x, z) {
  const r = Math.hypot((x - TERRAIN.cx) * 0.96, z - TERRAIN.cz);
  let h = smoothstep(13.0, 19.0, r) * 1.1 + smoothstep(15.5, 23.0, r) * 2.0;
  h += (fbm(x * 0.17 + 4.3, z * 0.17 + 9.1, 3, 7) - 0.5) * 0.7 * smoothstep(8.8, 15.5, r);
  // 雾岭高坡（后右）
  const w = TERRAIN.watch;
  const dw = Math.hypot(x - w.x, z - w.z);
  const hill = w.h * (1 - smoothstep(w.r0, w.r1, dw));
  if (hill > 0) h = Math.max(h, hill + smoothstep(13.0, 19.0, r) * 0.3 + (fbm(x * 0.4, z * 0.4, 2, 3) - 0.5) * 0.22 * (1 - smoothstep(w.r1 - 1.4, w.r1, dw)));
  // 留种祠小丘（后左）
  const s = TERRAIN.seed;
  const ds = Math.hypot(x - s.x, z - s.z);
  h += s.h * (1 - smoothstep(s.r0, s.r1, ds));
  return h;
}
// 前右草场 / 前左草坡略微起伏（只用于点缀物的落位，不改地形网格）
export function groundY(x, z) { return terrainHeight(x, z); }

// ---------- 飘带（水渠 / 道路） ----------
export function curveSamples(points, segments = 64) {
  const curve = new THREE.CatmullRomCurve3(points.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'catmullrom', 0.5);
  const pts = curve.getSpacedPoints(segments);
  const out = [];
  let length = 0;
  for (let i = 0; i <= segments; i++) {
    if (i > 0) length += pts[i].distanceTo(pts[i - 1]);
    const p = pts[i], pr = pts[Math.max(0, i - 1)], nx = pts[Math.min(segments, i + 1)];
    let tx = nx.x - pr.x, tz = nx.z - pr.z;
    const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
    out.push({ x: p.x, z: p.z, tx, tz, nx: -tz, nz: tx });
  }
  for (const s of out) s.u = 0;
  return { samples: out, length: length || 1, curve };
}
export function ribbonGeometry(points, {
  width = 1, y = 0.08, segments = 64, widthFn = null, yFn = null, offset = 0,
  uvScale = 0.25, color = null,
} = {}) {
  const { samples, length } = curveSamples(points, segments);
  const pos = [], uv = [], idx = [], col = [];
  const c = color ? new THREE.Color(color) : null;
  const widthAt = typeof width === 'function' ? width : () => (widthFn ? widthFn : width);
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    let w = widthAt(s.u);
    if (widthFn) w *= widthFn(s.u);
    const hw = Math.max(0.01, w * 0.5);
    for (const side of [-1, 1]) {
      const x = s.x + s.nx * (offset + hw * side);
      const z = s.z + s.nz * (offset + hw * side);
      const yy = yFn ? yFn(x, z, s.u) : y;
      pos.push(x, yy, z);
      uv.push((i / segments) * length * uvScale, side < 0 ? 0 : 1);
      if (c) col.push(c.r, c.g, c.b);
    }
    if (i < samples.length - 1) {
      const a = i * 2;
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  if (c) geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return { geometry: geo, samples, length };
}

// ---------- 圆角田块轮廓 ----------
// 返回逆时针（从上往下看，法线朝 +Y 的绕法由调用方修正）的点列 [x,z]
export function roundedFieldOutline(w, d, radii = {}) {
  const r = typeof radii === 'number' ? { nw: radii, ne: radii, se: radii, sw: radii } : radii;
  const rNW = r.nw ?? 0.9, rNE = r.ne ?? 0.9, rSE = r.se ?? 0.9, rSW = r.sw ?? 0.9;
  const hw = w / 2, hd = d / 2;
  const pts = [];
  const arc = (cx, cz, rad, a0, a1, n = 4) => {
    for (let i = 0; i <= n; i++) {
      const a = a0 + (a1 - a0) * (i / n);
      pts.push([cx + Math.cos(a) * rad, cz + Math.sin(a) * rad]);
    }
  };
  // 从左上角开始，顺时针（在 x-right / z-down 的俯视坐标里）
  arc(-hw + rNW, -hd + rNW, rNW, Math.PI, Math.PI * 1.5, 4);
  arc(hw - rNE, -hd + rNE, rNE, Math.PI * 1.5, Math.PI * 2, 4);
  arc(hw - rSE, hd - rSE, rSE, 0, Math.PI * 0.5, 4);
  arc(-hw + rSW, hd - rSW, rSW, Math.PI * 0.5, Math.PI, 4);
  return pts;
}
// 点列（俯视 x,z）→ 朝上的三角扇 + 侧裙；返回带顶点色的 BufferGeometry（局部坐标，顶面 y=topY）
export function patchGeometry(outline, topY = 0.26, bottomY = -0.22, topColor = '#b78a52', sideColor = '#7d5c38', edgeColor = '#8e6a42') {
  // 保证法线朝上：用带符号面积（x-z 平面）判断并反转
  let area = 0;
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i], b = outline[(i + 1) % outline.length];
    area += a[0] * b[1] - b[0] * a[1];
  }
  const pts = area > 0 ? outline.slice().reverse() : outline.slice();
  const n = pts.length;
  const cx = pts.reduce((s, p) => s + p[0], 0) / n;
  const cz = pts.reduce((s, p) => s + p[1], 0) / n;
  const pos = [], col = [];
  const cTop = new THREE.Color(topColor), cSide = new THREE.Color(sideColor), cEdge = new THREE.Color(edgeColor);
  const tri = (a, b, c, ca, cb, cc) => {
    pos.push(...a, ...b, ...c);
    col.push(ca.r, ca.g, ca.b, cb.r, cb.g, cb.b, cc.r, cc.g, cc.b);
  };
  // top fan
  for (let i = 0; i < n; i++) {
    const p = pts[i], q = pts[(i + 1) % n];
    const t = 0.92 + 0.08 * Math.sin(i * 2.1);
    tri([cx, topY, cz], [q[0], topY, q[1]], [p[0], topY, p[1]],
      cTop.clone().multiplyScalar(0.94), cTop.clone().multiplyScalar(t), cTop.clone().multiplyScalar(t));
  }
  // side skirt
  for (let i = 0; i < n; i++) {
    const p = pts[i], q = pts[(i + 1) % n];
    const a = [p[0], topY, p[1]], b = [q[0], topY, q[1]];
    const c = [q[0], bottomY, q[1]], d = [p[0], bottomY, p[1]];
    const s1 = cSide.clone().multiplyScalar(0.86), s2 = cSide.clone().multiplyScalar(0.92);
    const e1 = cEdge.clone().multiplyScalar(0.8), e2 = cEdge.clone().multiplyScalar(0.84);
    tri(a, c, b, s1, s1, s1); tri(a, d, c, s1, e1, s2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  return geo;
}

// ---------- 程序化贴图 ----------
function canvasOf(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}
export function texFromCanvas(c, { srgb = true, anisotropy = 4 } = {}) {
  const tex = new THREE.CanvasTexture(c);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

// 木匾 / 招牌：深色漆木 + 金边 + 宋体大字 + 朱印
export function makePlaqueTexture({
  text = '长明灶', sub = '', width = 512, height = 176, seal = '',
  bg0 = '#3a2417', bg1 = '#24150d', fg = '#f7d98f', border = '#c99a4a', grain = 9,
} = {}) {
  const c = canvasOf(width, height);
  const ctx = c.getContext('2d');
  const rng = makeRng(text.length * 97 + width);
  // 木底
  const g = ctx.createLinearGradient(0, 0, 0, height);
  g.addColorStop(0, bg0); g.addColorStop(0.55, bg1); g.addColorStop(1, bg0);
  ctx.fillStyle = g; ctx.fillRect(0, 0, width, height);
  // 木纹
  for (let i = 0; i < grain; i++) {
    ctx.strokeStyle = `rgba(${rng() > 0.5 ? '255,214,150' : '0,0,0'},${0.045 + rng() * 0.05})`;
    ctx.lineWidth = 1 + rng() * 2.5;
    const y = rng() * height;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(width * 0.3, y + rr(rng, -8, 8), width * 0.65, y + rr(rng, -8, 8), width, y + rr(rng, -5, 5));
    ctx.stroke();
  }
  // 金边（双线）
  const m = height * 0.075;
  ctx.strokeStyle = border; ctx.lineWidth = Math.max(3, height * 0.036);
  ctx.strokeRect(m, m, width - m * 2, height - m * 2);
  ctx.strokeStyle = 'rgba(255,231,170,0.5)'; ctx.lineWidth = Math.max(1, height * 0.012);
  ctx.strokeRect(m + height * 0.06, m + height * 0.06, width - m * 2 - height * 0.12, height - m * 2 - height * 0.12);
  // 角花
  ctx.fillStyle = border;
  for (const [ax, ay] of [[m, m], [width - m, m], [m, height - m], [width - m, height - m]]) {
    ctx.beginPath(); ctx.arc(ax, ay, height * 0.035, 0, TAU); ctx.fill();
  }
  // 文字
  const chars = [...text];
  const fs = Math.min(height * 0.53, (width * 0.72) / Math.max(1, chars.length) * 1.08);
  ctx.font = `700 ${fs}px "Songti SC", "STSong", "Noto Serif CJK SC", "SimSun", serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const cx = width * (seal ? 0.46 : 0.5);
  const cy = height * (sub ? 0.455 : 0.52);
  ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = height * 0.04; ctx.shadowOffsetY = height * 0.02;
  ctx.fillStyle = fg;
  if (chars.length <= 4) {
    const gap = fs * 1.08;
    chars.forEach((ch, i) => ctx.fillText(ch, cx + (i - (chars.length - 1) / 2) * gap, cy));
  } else {
    ctx.fillText(text, cx, cy);
  }
  ctx.shadowColor = 'transparent';
  if (sub) {
    ctx.font = `600 ${height * 0.115}px "Songti SC", "STSong", "Noto Serif CJK SC", serif`;
    ctx.fillStyle = 'rgba(255,230,175,0.72)';
    ctx.fillText(sub, width * 0.5, height * 0.835);
  }
  if (seal) {
    const s = height * 0.22;
    const sx = width * 0.855, sy = height * 0.5 - s / 2;
    ctx.fillStyle = '#b23a2a';
    ctx.beginPath();
    const r = s * 0.14;
    ctx.roundRect(sx, sy, s, s, r); ctx.fill();
    ctx.fillStyle = '#ffe9c7';
    ctx.font = `700 ${s * 0.62}px "Songti SC", "STSong", serif`;
    ctx.fillText(seal, sx + s / 2, sy + s * 0.54);
  }
  return texFromCanvas(c, { anisotropy: 8 });
}

// 田边小木牌（深字浅木，远看也认得出）
export function makeFieldSignTexture(name = '上堰田', cropName = '休耕', accent = '#cfa64f', status = '') {
  const width = 320, height = 160;
  const c = canvasOf(width, height);
  const ctx = c.getContext('2d');
  const rng = makeRng(name.length * 17 + 5);
  // 木底
  ctx.fillStyle = '#d3ad6e'; ctx.fillRect(0, 0, width, height);
  for (let i = 0; i < 10; i++) {
    ctx.strokeStyle = `rgba(84,54,24,${0.06 + rng() * 0.08})`;
    ctx.lineWidth = 1 + rng() * 2;
    const y = rng() * height;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(width, y + rr(rng, -5, 5)); ctx.stroke();
  }
  // 深色木框
  ctx.strokeStyle = '#4a3018'; ctx.lineWidth = 10; ctx.strokeRect(5, 5, width - 10, height - 10);
  ctx.strokeStyle = accent; ctx.lineWidth = 4; ctx.strokeRect(17, 17, width - 34, height - 34);
  // 田名（大）
  ctx.fillStyle = '#26170a';
  ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  ctx.font = '700 70px "Songti SC", "STSong", "Noto Serif CJK SC", serif';
  ctx.fillText(name, 28, 62);
  // 作物（中）+ 状态（小）
  ctx.fillStyle = accent;
  ctx.beginPath(); ctx.arc(width - 46, 52, 15, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#26170a'; ctx.lineWidth = 3; ctx.stroke();
  ctx.fillStyle = '#2a1b0c';
  ctx.font = '700 32px "Songti SC", "STSong", "Noto Serif CJK SC", serif';
  ctx.fillText(cropName, 30, 118);
  if (status) {
    ctx.fillStyle = '#6f4c22';
    ctx.font = '700 25px "Songti SC", "STSong", serif';
    ctx.textAlign = 'right';
    ctx.fillText(status, width - 28, 119);
  }
  return texFromCanvas(c, { anisotropy: 4 });
}

// 竖幌子
export function makeBannerTexture(ch = '粜', bg = '#9c3f2b', fg = '#f9e5b6', sub = '') {
  const w = 128, h = 360;
  const c = canvasOf(w, h);
  const ctx = c.getContext('2d');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(255,235,190,0.72)'; ctx.lineWidth = 5;
  ctx.strokeRect(9, 9, w - 18, h - 18);
  ctx.fillStyle = fg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = '700 76px "Songti SC", "STSong", serif';
  ctx.fillText(ch, w / 2, h * 0.42);
  if (sub) {
    ctx.font = '600 25px "Songti SC", "STSong", serif';
    ctx.fillStyle = 'rgba(255,235,190,0.85)';
    [...sub].forEach((s, i) => ctx.fillText(s, w / 2, h * 0.66 + i * 28));
  }
  // 底部燕尾缺
  ctx.globalCompositeOperation = 'destination-out';
  ctx.beginPath(); ctx.moveTo(0, h); ctx.lineTo(w / 2, h - 30); ctx.lineTo(w, h); ctx.closePath(); ctx.fill();
  ctx.globalCompositeOperation = 'source-over';
  return texFromCanvas(c, { anisotropy: 4 });
}

export function createRadialTexture(size = 128, stops = [[0, 1], [0.28, 0.62], [0.65, 0.16], [1, 0]]) {
  const c = canvasOf(size, size);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [p, a] of stops) g.addColorStop(p, `rgba(255,255,255,${a})`);
  ctx.fillStyle = g; ctx.fillRect(0, 0, size, size);
  return texFromCanvas(c, { anisotropy: 1 });
}

// 柔和的烟团
export function makeSmokeTexture(size = 128) {
  const c = canvasOf(size, size);
  const ctx = c.getContext('2d');
  const rng = makeRng(41);
  ctx.clearRect(0, 0, size, size);
  for (let i = 0; i < 9; i++) {
    const x = size * (0.3 + rng() * 0.4), y = size * (0.3 + rng() * 0.4);
    const r = size * (0.22 + rng() * 0.18);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(255,255,255,0.46)');
    g.addColorStop(0.55, 'rgba(255,255,255,0.2)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  }
  return texFromCanvas(c, { anisotropy: 1 });
}

export function makeCloudTexture(seed = 5) {
  const rng = makeRng(seed);
  const c = canvasOf(512, 256);
  const ctx = c.getContext('2d');
  for (let i = 0; i < 30; i++) {
    const x = 120 + rng() * 272, y = 108 + rng() * 52;
    const rx = 34 + rng() * 56, ry = 16 + rng() * 26;
    const g = ctx.createRadialGradient(x, y, 0, x, y, rx);
    const a = 0.1 + rng() * 0.17;
    g.addColorStop(0, `rgba(255,250,238,${a})`);
    g.addColorStop(0.55, `rgba(255,244,226,${a * 0.55})`);
    g.addColorStop(1, 'rgba(255,240,220,0)');
    ctx.save(); ctx.translate(x, y); ctx.scale(1, ry / rx); ctx.translate(-x, -y);
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, rx, 0, TAU); ctx.fill(); ctx.restore();
  }
  // 四边统一淡出到 0：避免 sprite 在天空里显出方形边
  ctx.globalCompositeOperation = 'destination-in';
  const fade = ctx.createRadialGradient(256, 128, 40, 256, 128, 250);
  fade.addColorStop(0, 'rgba(0,0,0,1)');
  fade.addColorStop(0.58, 'rgba(0,0,0,1)');
  fade.addColorStop(0.84, 'rgba(0,0,0,0.35)');
  fade.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = fade; ctx.fillRect(0, 0, 512, 256);
  ctx.globalCompositeOperation = 'source-over';
  return texFromCanvas(c, { anisotropy: 1 });
}

// 镰月：一枚杏白弯月
export function createMoonTexture(size = 256) {
  const c = canvasOf(size, size);
  const ctx = c.getContext('2d');
  const rng = makeRng(8);
  // 暖光晕
  const halo = ctx.createRadialGradient(size / 2, size / 2, size * 0.12, size / 2, size / 2, size * 0.5);
  halo.addColorStop(0, 'rgba(255,238,200,0.36)'); halo.addColorStop(0.5, 'rgba(255,228,178,0.12)'); halo.addColorStop(1, 'rgba(255,220,160,0)');
  ctx.fillStyle = halo; ctx.fillRect(0, 0, size, size);
  // 满月
  ctx.save();
  ctx.beginPath(); ctx.arc(size * 0.5, size * 0.5, size * 0.27, 0, TAU); ctx.clip();
  ctx.fillStyle = '#f6e8c4'; ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 16; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(190,164,120,0.2)' : 'rgba(255,250,230,0.5)';
    ctx.beginPath(); ctx.arc(size * (0.32 + rng() * 0.36), size * (0.32 + rng() * 0.36), size * (0.02 + rng() * 0.06), 0, TAU); ctx.fill();
  }
  ctx.restore();
  // 挖出一弯月牙
  ctx.globalCompositeOperation = 'destination-out';
  const cut = ctx.createRadialGradient(size * 0.68, size * 0.42, size * 0.08, size * 0.68, size * 0.42, size * 0.27);
  cut.addColorStop(0, 'rgba(0,0,0,1)'); cut.addColorStop(0.86, 'rgba(0,0,0,1)'); cut.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = cut; ctx.beginPath(); ctx.arc(size * 0.66, size * 0.43, size * 0.265, 0, TAU); ctx.fill();
  ctx.globalCompositeOperation = 'source-over';
  return texFromCanvas(c, { anisotropy: 1 });
}

// ---------- 风摆材质（顶点着色器里做） ----------
export function makeWindUniforms() {
  return { uTime: { value: 0 }, uWind: { value: 1 } };
}
// opts: { instanced, mode: 'plant'|'hang', height, amp, color, vertexColors, side, freq }
export function createWindMaterial(uniforms, opts = {}) {
  const {
    instanced = false, mode = 'plant', height = 1.2, amp = 0.38,
    color = 0xffffff, vertexColors = true, side = THREE.DoubleSide,
    freq = 1.0, roughness = 1, map = null, alphaTest = 0, emissive = null,
  } = opts;
  const mat = new THREE.MeshLambertMaterial({ color, vertexColors, side, map: map || null, alphaTest });
  if (map) { mat.transparent = true; mat.alphaTest = alphaTest || 0.2; mat.depthWrite = true; }
  if (emissive) { mat.emissive = new THREE.Color(emissive); }
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uWind = uniforms.uWind;
    shader.vertexShader = 'uniform float uTime;\nuniform float uWind;\n' + shader.vertexShader;
    const hgtExpr = mode === 'uv'
      ? 'clamp(uv.y, 0.0, 1.3)'
      : mode === 'hang'
        ? `clamp(-position.y / ${height.toFixed(2)}, 0.0, 1.3)`
        : `clamp(position.y / ${height.toFixed(2)}, 0.0, 1.4)`;
    const baseExpr = instanced
      ? '(modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz'
      : '(modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz';
    const f = freq.toFixed(2), a = amp.toFixed(3);
    const block = `
      #include <begin_vertex>
      {
        vec3 wp = ${baseExpr};
        float hgt = ${hgtExpr};
        float bend = hgt * hgt;
        float w1 = sin(wp.x * 0.52 * ${f} + wp.z * 0.21 * ${f} - uTime * 1.42);
        float w2 = sin(wp.z * 0.93 * ${f} - wp.x * 0.34 * ${f} - uTime * 2.1 + 1.7);
        float w = 0.62 * w1 + 0.38 * w2;
        transformed.x += (0.34 * w + 0.07) * uWind * bend * ${a};
        transformed.z += (0.16 * w2) * uWind * bend * ${a};
      }
    `;
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', block);
  };
  mat.customProgramCacheKey = () => `jw-${instanced ? 'i' : 'n'}-${mode}-${height}-${amp}-${freq}-${roughness}-${map ? 'm' : ''}`;
  return mat;
}

// ---------- 水面材质 ----------
export function createWaterMaterial({
  deep = '#1d5c63', shallow = '#5aa7a0', sky = '#ffe2a8',
  flow = 1.0, gloss = 0.9, opacity = 1.0, speed = 1.0,
} = {}) {
  const mat = new THREE.ShaderMaterial({
    transparent: opacity < 1,
    depthWrite: opacity >= 1,
    side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    uniforms: {
      uTime: { value: 0 },
      uDeep: { value: new THREE.Color(deep) },
      uShallow: { value: new THREE.Color(shallow) },
      uSky: { value: new THREE.Color(sky) },
      uFlow: { value: flow * speed },
      uGloss: { value: gloss },
      uOpacity: { value: opacity },
    },
    vertexShader: /* glsl */`
      varying vec2 vUv;
      varying vec3 vW;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vW = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */`
      uniform float uTime, uFlow, uGloss, uOpacity;
      uniform vec3 uDeep, uShallow, uSky;
      varying vec2 vUv;
      varying vec3 vW;
      void main() {
        float t = uTime * uFlow;
        float across = vUv.y;
        float along = vUv.x;
        float w1 = sin(along * 5.2 - t * 2.1 + sin(across * 5.0 + along * 1.3 + t * 0.45) * 1.4);
        float w2 = sin(along * 9.6 + t * 1.0 + across * 6.0);
        float w3 = sin(along * 2.1 - t * 0.7 + across * 2.0);
        float n = 0.5 + 0.2 * w1 + 0.1 * w2 + 0.15 * w3;
        n = smoothstep(0.2, 0.86, n);
        vec3 col = mix(uDeep, uShallow, 0.2 + 0.66 * n);
        // 两岸压暗，中间亮一些（像一条真的水）
        float edge = smoothstep(0.0, 0.26, across) * (1.0 - smoothstep(0.74, 1.0, across));
        col = mix(uDeep * 0.82, col, 0.55 + 0.45 * edge);
        // 流金波光（克制一点，只在少数位置闪）
        float gl = pow(max(0.0, sin(along * 7.2 - t * 3.0 + across * 2.0) * sin(across * 7.0 + t * 0.8 + along * 1.5)), 13.0);
        col += uSky * gl * uGloss * 0.95;
        float gl2 = pow(max(0.0, sin(along * 14.6 - t * 4.4 + across * 4.0)), 26.0);
        col += uSky * gl2 * uGloss * 0.5;
        gl_FragColor = vec4(col, uOpacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  return mat;
}

// 通用粒子（烟 / 火星 / 光尘共用一点思路：自定义 shader，JS 只更新极少字段）
export function createPuffMaterial(map, { additive = false, color = '#ffffff' } = {}) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: {
      map: { value: map },
      uColor: { value: new THREE.Color(color) },
      uOpacity: { value: 1 },
    },
    vertexShader: /* glsl */`
      attribute float aAlpha;
      attribute float aSize;
      varying float vA;
      void main() {
        vA = aAlpha;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = aSize * (300.0 / max(1.0, -mv.z));
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */`
      uniform sampler2D map;
      uniform vec3 uColor;
      uniform float uOpacity;
      varying float vA;
      void main() {
        vec4 t = texture2D(map, gl_PointCoord);
        float a = t.a * vA * uOpacity;
        if (a < 0.004) discard;
        gl_FragColor = vec4(uColor * t.rgb, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}
