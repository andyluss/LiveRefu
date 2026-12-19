// 盐垭城 3D：基础工具 —— 确定性随机、噪声、合批几何袋、辉光贴图、水面材质。
import * as THREE from '../../../vendor/three.module.js';

export const TAU = Math.PI * 2;

export function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
export function lerp(a, b, t) { return a + (b - a) * t; }
export function smoothstep(e0, e1, x) {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}
export function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

// 确定性 PRNG（mulberry32）—— 场景每次都长得一样。
export function makeRng(seed = 213) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function rr(rng, a, b) { return a + (b - a) * rng(); }
export function pick(rng, arr) { return arr[Math.floor(rng() * arr.length) % arr.length]; }

// 2D value noise + fbm，用于地形。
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

// 颜色：sRGB hex → THREE.Color（自动转线性）。带一点手工感的明度抖动。
export function tint(hex, rng = null, amt = 0.045) {
  const c = new THREE.Color(hex);
  if (rng && amt) {
    const k = 1 + (rng() * 2 - 1) * amt;
    c.multiplyScalar(k);
  }
  return c;
}

// ---------- 合批几何袋：把大量静态小物合成 1 个 draw call ----------
export class GeoBag {
  constructor() {
    this.positions = [];
    this.normals = [];
    this.colors = [];
    this.count = 0;
  }

  add(geometry, color, opts = {}) {
    let g = geometry.index ? geometry.toNonIndexed() : geometry;
    if (g === geometry) g = geometry.clone();

    const p = opts.position || [0, 0, 0];
    const r = opts.rotation || [0, 0, 0];
    const s = opts.scale === undefined ? [1, 1, 1] : (typeof opts.scale === 'number' ? [opts.scale, opts.scale, opts.scale] : opts.scale);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(r[0] || 0, r[1] || 0, r[2] || 0, opts.order || 'XYZ'));
    m.compose(new THREE.Vector3(p[0], p[1], p[2]), q, new THREE.Vector3(s[0], s[1], s[2]));
    g.applyMatrix4(m);

    const pos = g.getAttribute('position');
    const nor = g.getAttribute('normal');
    if (!pos || !nor) throw new Error('GeoBag: geometry needs position & normal');
    const n = pos.count;
    const ca = new THREE.Color(color);
    for (let i = 0; i < n; i++) {
      this.positions.push(pos.getX(i), pos.getY(i), pos.getZ(i));
      this.normals.push(nor.getX(i), nor.getY(i), nor.getZ(i));
      this.colors.push(ca.r, ca.g, ca.b);
    }
    this.count += n;
    g.dispose();
    return this;
  }

  build(material) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    geo.computeBoundingSphere();
    geo.computeBoundingBox();
    const mesh = new THREE.Mesh(geo, material);
    mesh.name = 'xirang-merged-geometry';
    return mesh;
  }
}

// 包装：常用几何体放入 bag。位置均为几何中心。
export function box(bag, color, w, h, d, x, y, z, opts = {}) {
  const g = new THREE.BoxGeometry(w, h, d, opts.segX || 1, opts.segY || 1, opts.segZ || 1);
  bag.add(g, color, { position: [x, y, z], rotation: [opts.rx || 0, opts.ry || 0, opts.rz || 0], scale: opts.scale || [1, 1, 1] });
  g.dispose();
}
export function cyl(bag, color, rt, rb, h, x, y, z, opts = {}) {
  const g = new THREE.CylinderGeometry(rt, rb, h, opts.seg || 8, opts.hseg || 1, opts.open || false, opts.thetaStart || 0, opts.thetaLength || TAU);
  bag.add(g, color, { position: [x, y, z], rotation: [opts.rx || 0, opts.ry || 0, opts.rz || 0], scale: opts.scale || [1, 1, 1] });
  g.dispose();
}
export function cone(bag, color, r, h, x, y, z, opts = {}) {
  const g = new THREE.ConeGeometry(r, h, opts.seg || 7, opts.hseg || 1, opts.open || false, opts.thetaStart || 0, opts.thetaLength || TAU);
  bag.add(g, color, { position: [x, y, z], rotation: [opts.rx || 0, opts.ry || 0, opts.rz || 0], scale: opts.scale || [1, 1, 1] });
  g.dispose();
}
export function sphere(bag, color, r, x, y, z, opts = {}) {
  const g = new THREE.SphereGeometry(r, opts.ws || 8, opts.hs || 6, opts.phiStart || 0, opts.phiLength || TAU, opts.thetaStart || 0, opts.thetaLength || Math.PI);
  bag.add(g, color, { position: [x, y, z], rotation: [opts.rx || 0, opts.ry || 0, opts.rz || 0], scale: opts.scale || [1, 1, 1] });
  g.dispose();
}
export function torus(bag, color, r, tube, x, y, z, opts = {}) {
  const g = new THREE.TorusGeometry(r, tube, opts.rseg || 5, opts.tseg || 12, opts.arc || TAU);
  bag.add(g, color, { position: [x, y, z], rotation: [opts.rx || 0, opts.ry || 0, opts.rz || 0], scale: opts.scale || [1, 1, 1] });
  g.dispose();
}
export function ico(bag, color, r, x, y, z, opts = {}) {
  const g = new THREE.IcosahedronGeometry(r, opts.detail === undefined ? 0 : opts.detail);
  bag.add(g, color, { position: [x, y, z], rotation: [opts.rx || 0, opts.ry || 0, opts.rz || 0], scale: opts.scale || [1, 1, 1] });
  g.dispose();
}
export function dodeca(bag, color, r, x, y, z, opts = {}) {
  const g = new THREE.DodecahedronGeometry(r, opts.detail === undefined ? 0 : opts.detail);
  bag.add(g, color, { position: [x, y, z], rotation: [opts.rx || 0, opts.ry || 0, opts.rz || 0], scale: opts.scale || [1, 1, 1] });
  g.dispose();
}

// ---------- 贴图：辉光、烟雾、云、月面（全部程序化 canvas）----------
export function createRadialTexture(size = 128, stops = [[0, 1], [0.28, 0.62], [0.65, 0.16], [1, 0]]) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [p, a] of stops) g.addColorStop(p, `rgba(255,255,255,${a})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createCloudTexture(seed = 5) {
  const rng = makeRng(seed);
  const c = document.createElement('canvas');
  c.width = 512; c.height = 192;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, c.width, c.height);
  for (let i = 0; i < 26; i++) {
    const x = 70 + rng() * 372;
    const y = 78 + rng() * 44;
    const rx = 32 + rng() * 58;
    const ry = 14 + rng() * 26;
    const g = ctx.createRadialGradient(x, y, 0, x, y, rx);
    const a = 0.08 + rng() * 0.13;
    g.addColorStop(0, `rgba(255,245,229,${a})`);
    g.addColorStop(0.55, `rgba(255,238,220,${a * 0.55})`);
    g.addColorStop(1, 'rgba(255,235,220,0)');
    ctx.save();
    ctx.translate(x, y); ctx.scale(1, ry / rx); ctx.translate(-x, -y);
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, rx, 0, TAU); ctx.fill();
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createMoonTexture(base = '#f4d8a8', dark = '#be8f64', seed = 3) {
  const rng = makeRng(seed);
  const c = document.createElement('canvas');
  c.width = 512; c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, c.width, 0);
  g.addColorStop(0, dark); g.addColorStop(0.42, base); g.addColorStop(0.68, base); g.addColorStop(1, dark);
  ctx.fillStyle = g; ctx.fillRect(0, 0, c.width, c.height);
  for (let i = 0; i < 34; i++) {
    const x = rng() * c.width, y = rng() * c.height, r = 4 + rng() * 22;
    ctx.fillStyle = rng() > 0.4 ? 'rgba(120,83,55,0.16)' : 'rgba(255,246,222,0.18)';
    ctx.beginPath(); ctx.ellipse(x, y, r, r * (0.5 + rng() * 0.5), rng() * 3, 0, TAU); ctx.fill();
  }
  // 柔化边缘的暗角
  const vg = ctx.createLinearGradient(0, 0, 0, c.height);
  vg.addColorStop(0, 'rgba(40,25,40,0.42)'); vg.addColorStop(0.25, 'rgba(40,25,40,0)');
  vg.addColorStop(0.75, 'rgba(40,25,40,0)'); vg.addColorStop(1, 'rgba(40,25,40,0.52)');
  ctx.fillStyle = vg; ctx.fillRect(0, 0, c.width, c.height);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function makeSpriteMaterial(map, color = '#ffd18c', opacity = 0.5, additive = true) {
  return new THREE.SpriteMaterial({
    map, color, transparent: true, opacity,
    depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    fog: false,
  });
}

// 水面 shader：细碎金色的盐光 + 流动的涟漪。不依赖后处理。
export function createWaterMaterial({
  deep = '#1c5458', shallow = '#5eb3a0', sky = '#ffc88b',
  gloss = 0.7, scale = 9.0, flow = 0.55, opacity = 1.0,
} = {}) {
  return new THREE.ShaderMaterial({
    transparent: opacity < 1,
    depthWrite: opacity >= 1,
    side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    uniforms: {
      uTime: { value: 0 },
      uDeep: { value: new THREE.Color(deep) },
      uShallow: { value: new THREE.Color(shallow) },
      uSky: { value: new THREE.Color(sky) },
      uGloss: { value: gloss },
      uScale: { value: scale },
      uFlow: { value: flow },
      uOpacity: { value: opacity },
    },
    vertexShader: /* glsl */`
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */`
      uniform float uTime, uGloss, uScale, uFlow, uOpacity;
      uniform vec3 uDeep, uShallow, uSky;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        float t = uTime * uFlow;
        // 横向的细波与缓慢的涌，不要棋盘格。
        float r1 = sin(vUv.y * 16.0 * uScale + t * 1.15 + sin(vUv.x * 5.0 * uScale + t * 0.4) * 1.35);
        float r2 = sin(vUv.x * 9.0 * uScale - t * 0.62 + vUv.y * 3.4);
        float n = 0.5 + 0.27 * r1 + 0.17 * r2;
        n = smoothstep(0.2, 0.86, n);
        vec3 col = mix(uDeep, uShallow, 0.18 + 0.68 * n);
        float glint = pow(max(0.0, 0.5 + 0.5 * sin(vUv.x * 19.0 * uScale + t * 1.9) * sin(vUv.y * 14.0 * uScale - t * 1.25)), 15.0);
        col += uSky * glint * uGloss * 0.85;
        float edge = smoothstep(0.0, 0.10, vUv.x) * smoothstep(0.0, 0.10, 1.0 - vUv.x);
        col = mix(uDeep * 0.72, col, 0.45 + 0.55 * edge);
        gl_FragColor = vec4(col, uOpacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

// 等宽 ribbon：沿控制点生成贴地水渠/道路。返回 BufferGeometry。
export function makeRibbonGeometry(points, width = 1.0, y = 0.07, segments = 48, widthFn = null) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p[0], 0, p[1])), false, 'catmullrom', 0.35);
  const pts = curve.getSpacedPoints(segments);
  const positions = [], uvs = [], indices = [];
  for (let i = 0; i <= segments; i++) {
    const p = pts[i];
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(segments, i + 1)];
    const dx = next.x - prev.x, dz = next.z - prev.z;
    const len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len, nz = dx / len;
    const u = i / segments;
    const w = (widthFn ? widthFn(u) : 1) * width * 0.5;
    positions.push(p.x + nx * w, y, p.z + nz * w, p.x - nx * w, y, p.z - nz * w);
    uvs.push(u, 0, u, 1);
    if (i < segments) {
      const a = i * 2;
      indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}
