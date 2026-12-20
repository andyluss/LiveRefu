// 《紫垓 · 环外长夜》— 夜港盆地 3D 沙盘：氛围 / 粒子 / 战斗特效 / 星空背景
// 全部程序化生成（CanvasTexture + Points + 共享几何池），无外部素材。

import * as THREE from '../../vendor/three.module.js';

// ────────────────────────────────────────────────────────────────────────────
// 小工具
// ────────────────────────────────────────────────────────────────────────────
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hexToRgb(hex) {
  const c = new THREE.Color();
  c.setStyle(hex, THREE.SRGBColorSpace);
  return [c.r, c.g, c.b];
}
function cssRgb(hex, a = 1) {
  const c = new THREE.Color(); c.setStyle(hex, THREE.SRGBColorSpace);
  const s = c.clone().convertLinearToSRGB();
  return `rgba(${Math.round(s.r * 255)},${Math.round(s.g * 255)},${Math.round(s.b * 255)},${a})`;
}
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// ────────────────────────────────────────────────────────────────────────────
// 星空 / 极光 / 带环行星 — 整幅背景（CanvasTexture，随相机旋转保持构图）
// ────────────────────────────────────────────────────────────────────────────
export function createBackdropTexture(W = 1600, H = 1000) {
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  const rnd = mulberry32(4107);

  // 深空底色
  let bg = g.createLinearGradient(0, 0, W * 0.35, H);
  bg.addColorStop(0, '#0a0719');
  bg.addColorStop(0.42, '#0d091d');
  bg.addColorStop(0.72, '#0a0716');
  bg.addColorStop(1, '#06040e');
  g.fillStyle = bg; g.fillRect(0, 0, W, H);

  // 星云团
  g.globalCompositeOperation = 'lighter';
  const blobs = [
    [0.22, 0.22, 0.42, 'rgba(78,54,158,0.30)'],
    [0.62, 0.12, 0.34, 'rgba(140,42,126,0.22)'],
    [0.90, 0.30, 0.30, 'rgba(42,88,150,0.20)'],
    [0.08, 0.74, 0.34, 'rgba(26,104,112,0.20)'],
    [0.52, 0.92, 0.44, 'rgba(36,25,88,0.30)'],
    [0.40, 0.42, 0.55, 'rgba(38,22,74,0.30)'],
  ];
  for (const [bx, by, br, col] of blobs) {
    const gr = g.createRadialGradient(bx * W, by * H, 0, bx * W, by * H, br * W);
    gr.addColorStop(0, col);
    gr.addColorStop(0.55, col.replace(/[\d.]+\)$/, (m) => (parseFloat(m) * 0.42).toFixed(3) + ')'));
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, W, H);
  }
  // 尘埃带
  for (let i = 0; i < 5; i++) {
    const y0 = H * (0.2 + i * 0.055);
    const gr = g.createLinearGradient(0, y0, W, y0 + H * 0.2);
    gr.addColorStop(0, 'rgba(0,0,0,0)');
    gr.addColorStop(0.5, i % 2 ? 'rgba(70,45,110,0.13)' : 'rgba(30,50,90,0.12)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, y0 - 60, W, 140);
  }

  // 极光带（横向飘带）
  function aurora(yBase, x0, x1, amp, width, colA, colB, phase) {
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.filter = 'blur(14px)';
    for (let layer = 0; layer < 3; layer++) {
      const lg = g.createLinearGradient(x0, 0, x1, 0);
      lg.addColorStop(0, 'rgba(0,0,0,0)');
      lg.addColorStop(0.18, cssRgb(colA, 0.16 + layer * 0.04));
      lg.addColorStop(0.5, cssRgb(colB, 0.26 + layer * 0.04));
      lg.addColorStop(0.82, cssRgb(colA, 0.18));
      lg.addColorStop(1, 'rgba(0,0,0,0)');
      g.strokeStyle = lg;
      g.lineWidth = width * (0.55 + layer * 0.35);
      g.lineCap = 'round';
      g.beginPath();
      for (let i = 0; i <= 60; i++) {
        const t = i / 60;
        const x = x0 + (x1 - x0) * t;
        const y = yBase + Math.sin(t * 5.2 + phase + layer * 0.4) * amp + Math.sin(t * 12.5 + phase * 2.1) * amp * 0.35 - Math.sin(t * Math.PI) * amp * 1.5;
        if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.stroke();
    }
    g.restore();
  }
  aurora(H * 0.125, W * 0.22, W * 0.94, H * 0.035, H * 0.085, '#56f1d8', '#9b7cff', 0.4);
  aurora(H * 0.085, W * 0.38, W * 0.86, H * 0.024, H * 0.045, '#7b9dff', '#ff8ad6', 2.1);
  // 竖向极光帘（左上）
  {
    g.save(); g.globalCompositeOperation = 'lighter'; g.filter = 'blur(10px)';
    for (let i = 0; i < 14; i++) {
      const x = W * 0.055 + i * W * 0.011 + Math.sin(i * 0.8) * 14;
      const h = H * (0.16 + 0.10 * Math.sin(i * 0.55 + 1));
      const gr = g.createLinearGradient(x, H * 0.06, x + 20, H * 0.06 + h);
      gr.addColorStop(0, 'rgba(120,255,230,0)');
      gr.addColorStop(0.35, 'rgba(106,245,220,0.16)');
      gr.addColorStop(0.7, 'rgba(150,120,255,0.13)');
      gr.addColorStop(1, 'rgba(120,100,255,0)');
      g.strokeStyle = gr; g.lineWidth = 15 + (i % 3) * 8; g.lineCap = 'round';
      g.beginPath(); g.moveTo(x, H * 0.06); g.quadraticCurveTo(x + 26, H * 0.06 + h * 0.55, x + 8, H * 0.06 + h); g.stroke();
    }
    g.restore();
  }

  // 星点
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 1100; i++) {
    const x = rnd() * W, y = rnd() * H;
    // 底部（被岛遮住）少画一点
    const rr = rnd();
    const r = rr > 0.985 ? 2.4 + rnd() * 1.6 : rr > 0.9 ? 1.2 + rnd() * 0.9 : 0.45 + rnd() * 0.8;
    const a = 0.25 + rnd() * 0.62;
    const tint = rnd();
    g.fillStyle = tint < 0.6 ? `rgba(226,230,255,${a})` : tint < 0.82 ? `rgba(190,214,255,${a})` : tint < 0.94 ? `rgba(255,224,200,${a})` : `rgba(206,170,255,${a})`;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    if (r > 2.2) {
      const gr = g.createRadialGradient(x, y, 0, x, y, r * 6);
      gr.addColorStop(0, `rgba(210,225,255,${a * 0.5})`); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(x - r * 6, y - r * 6, r * 12, r * 12);
    }
  }
  // 少量十字星芒
  for (let i = 0; i < 16; i++) {
    const x = rnd() * W, y = rnd() * H * 0.7, r = 5 + rnd() * 9;
    g.strokeStyle = `rgba(210,226,255,${0.22 + rnd() * 0.3})`; g.lineWidth = 1;
    g.beginPath(); g.moveTo(x - r, y); g.lineTo(x + r, y); g.moveTo(x, y - r); g.lineTo(x, y + r); g.stroke();
  }

  // 带环行星（左上角，半藏在夜港外侧的太空里）
  {
    const cx = W * 0.155, cy = H * 0.135, R = H * 0.105;
    g.save();
    g.globalCompositeOperation = 'lighter';
    // 外层大气辉光
    let gl = g.createRadialGradient(cx, cy, R * 0.86, cx, cy, R * 2.9);
    gl.addColorStop(0, 'rgba(158,136,255,0.34)');
    gl.addColorStop(0.35, 'rgba(118,86,220,0.15)');
    gl.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gl; g.fillRect(cx - R * 3.2, cy - R * 3.2, R * 6.4, R * 6.4);
    g.restore();

    g.save();
    g.translate(cx, cy);
    const tilt = -0.32;
    g.save(); g.rotate(tilt);
    // 环 — 后半（整环先画，行星会盖住中间）
    for (const [rx, ry, w, a] of [[R * 2.05, R * 0.62, R * 0.26, 0.22], [R * 1.8, R * 0.54, R * 0.12, 0.34], [R * 2.3, R * 0.7, R * 0.05, 0.3], [R * 1.62, R * 0.48, R * 0.045, 0.26]]) {
      g.strokeStyle = `rgba(196,176,255,${a})`;
      g.lineWidth = w;
      g.beginPath(); g.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2); g.stroke();
    }
    g.restore();

    // 行星本体
    g.save();
    g.beginPath(); g.arc(0, 0, R, 0, Math.PI * 2); g.clip();
    let pg = g.createRadialGradient(-R * 0.38, -R * 0.42, R * 0.08, 0, 0, R * 1.1);
    pg.addColorStop(0, '#f1dcd3');
    pg.addColorStop(0.22, '#cda8b8');
    pg.addColorStop(0.5, '#8d6a92');
    pg.addColorStop(0.78, '#4b3568');
    pg.addColorStop(1, '#19122e');
    g.fillStyle = pg; g.fillRect(-R * 1.1, -R * 1.1, R * 2.2, R * 2.2);
    // 云带
    for (let i = 0; i < 12; i++) {
      const yy = -R + (i / 12) * R * 2 + (rnd() - 0.5) * R * 0.08;
      const hh = R * (0.05 + rnd() * 0.07);
      g.fillStyle = i % 3 === 0 ? `rgba(255,222,206,${0.12 + rnd() * 0.1})` : i % 3 === 1 ? `rgba(84,60,126,${0.18 + rnd() * 0.12})` : `rgba(214,160,172,${0.14 + rnd() * 0.08})`;
      g.beginPath(); g.ellipse((rnd() - 0.5) * R * 0.5, yy, R * (0.9 + rnd() * 0.4), hh, (rnd() - 0.5) * 0.18, 0, Math.PI * 2); g.fill();
    }
    // 暗面
    let sg = g.createLinearGradient(-R * 0.55, -R * 0.65, R * 0.7, R * 0.75);
    sg.addColorStop(0, 'rgba(0,0,0,0)');
    sg.addColorStop(0.55, 'rgba(10,7,24,0.2)');
    sg.addColorStop(1, 'rgba(5,4,14,0.86)');
    g.fillStyle = sg; g.fillRect(-R, -R, R * 2, R * 2);
    // 极光/边缘光
    g.strokeStyle = 'rgba(170,225,255,0.55)'; g.lineWidth = R * 0.045;
    g.beginPath(); g.arc(0, 0, R * 0.985, Math.PI * 1.05, Math.PI * 1.72); g.stroke();
    g.restore();
    // 环 — 前半（覆盖在行星前的下弧）
    g.save(); g.rotate(tilt);
    for (const [rx, ry, w, a] of [[R * 2.05, R * 0.62, R * 0.2, 0.5], [R * 1.8, R * 0.54, R * 0.1, 0.62], [R * 2.3, R * 0.7, R * 0.045, 0.55], [R * 1.62, R * 0.48, R * 0.04, 0.5]]) {
      g.strokeStyle = `rgba(208,188,255,${a})`;
      g.lineWidth = w;
      g.beginPath(); g.ellipse(0, 0, rx, ry, 0, 0.08, Math.PI - 0.08); g.stroke();
    }
    // 环上的一粒“卫星”亮点
    g.fillStyle = 'rgba(255,240,220,0.9)';
    g.beginPath(); g.arc(R * 2.18, -R * 0.14, R * 0.024, 0, Math.PI * 2); g.fill();
    g.restore();
    g.restore();
  }

  // 底部暗角，让岛屿与背景自然衔接
  g.globalCompositeOperation = 'source-over';
  const vg = g.createRadialGradient(W * 0.5, H * 0.56, H * 0.22, W * 0.5, H * 0.56, H * 0.86);
  vg.addColorStop(0, 'rgba(6,4,12,0)');
  vg.addColorStop(1, 'rgba(4,3,9,0.72)');
  g.fillStyle = vg; g.fillRect(0, 0, W, H);

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  return tex;
}

// ────────────────────────────────────────────────────────────────────────────
// 地表噪声纹理（颜色 + 凹凸）
// ────────────────────────────────────────────────────────────────────────────
function periodicNoise(S, cells, seed) {
  const out = new Float32Array(S * S);
  const grid = new Float32Array(cells * cells);
  const rnd = mulberry32(seed);
  for (let i = 0; i < grid.length; i++) grid[i] = rnd();
  const sm = (t) => t * t * (3 - 2 * t);
  for (let y = 0; y < S; y++) {
    const fy = (y / S) * cells, iy = Math.floor(fy), ty = sm(fy - iy);
    for (let x = 0; x < S; x++) {
      const fx = (x / S) * cells, ix = Math.floor(fx), tx = sm(fx - ix);
      const a = grid[(iy % cells) * cells + (ix % cells)];
      const b = grid[(iy % cells) * cells + ((ix + 1) % cells)];
      const c = grid[((iy + 1) % cells) * cells + (ix % cells)];
      const d = grid[((iy + 1) % cells) * cells + ((ix + 1) % cells)];
      out[y * S + x] = (a + (b - a) * tx) + ((c + (d - c) * tx) - (a + (b - a) * tx)) * ty;
    }
  }
  return out;
}

export function createGroundTextures() {
  const S = 512;
  const n1 = periodicNoise(S, 6, 101), n2 = periodicNoise(S, 14, 202), n3 = periodicNoise(S, 34, 303), n4 = periodicNoise(S, 70, 404);
  const cv = document.createElement('canvas'); cv.width = S; cv.height = S;
  const c2 = document.createElement('canvas'); c2.width = S; c2.height = S;
  const g = cv.getContext('2d'), gb = c2.getContext('2d');
  const img = g.createImageData(S, S), imgb = gb.createImageData(S, S);
  for (let i = 0; i < S * S; i++) {
    const n = n1[i] * 0.42 + n2[i] * 0.28 + n3[i] * 0.2 + n4[i] * 0.1;
    const ridg = 1 - Math.abs(n1[i] * 2 - 1) * 0.45;
    let v = 0.62 + n * 0.52 + (ridg - 0.6) * 0.14;
    v = clamp(v, 0.3, 1.08);
    const r = clamp(v * 1.0, 0, 1), gg = clamp(v * 0.965, 0, 1), b = clamp(v * 1.04, 0, 1);
    img.data[i * 4] = Math.round(r * 255);
    img.data[i * 4 + 1] = Math.round(gg * 255);
    img.data[i * 4 + 2] = Math.round(b * 255);
    img.data[i * 4 + 3] = 255;
    const bv = clamp(0.35 + n * 0.5 + (n4[i] - 0.5) * 0.3, 0, 1);
    imgb.data[i * 4] = imgb.data[i * 4 + 1] = imgb.data[i * 4 + 2] = Math.round(bv * 255);
    imgb.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  gb.putImageData(imgb, 0, 0);

  // 冰裂 / 岩缝
  const rnd = mulberry32(77);
  const drawWrapped = (fn) => { for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) { g.save(); g.translate(ox, oy); fn(); g.restore(); } };
  for (let k = 0; k < 26; k++) {
    let x = rnd() * S, y = rnd() * S, a = rnd() * Math.PI * 2;
    const pts = [[x, y]];
    const steps = 10 + Math.floor(rnd() * 16);
    for (let s = 0; s < steps; s++) {
      a += (rnd() - 0.5) * 1.0;
      x += Math.cos(a) * (8 + rnd() * 14); y += Math.sin(a) * (8 + rnd() * 14);
      pts.push([x, y]);
    }
    drawWrapped(() => {
      g.strokeStyle = `rgba(22,12,26,${0.2 + rnd() * 0.22})`;
      g.lineWidth = 1 + rnd() * 1.8; g.lineCap = 'round'; g.lineJoin = 'round';
      g.beginPath(); pts.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py))); g.stroke();
      // 冰裂的亮边
      g.strokeStyle = 'rgba(190,200,255,0.10)'; g.lineWidth = 1;
      g.beginPath(); pts.forEach(([px, py], i) => (i ? g.lineTo(px + 1.2, py + 1.2) : g.moveTo(px + 1.2, py + 1.2))); g.stroke();
    });
  }
  // 碎石斑点
  for (let k = 0; k < 420; k++) {
    const x = rnd() * S, y = rnd() * S, r = 0.6 + rnd() * 2.6;
    const light = rnd() > 0.45;
    drawWrapped(() => {
      g.fillStyle = light ? `rgba(230,214,244,${0.05 + rnd() * 0.12})` : `rgba(18,10,22,${0.08 + rnd() * 0.16})`;
      g.beginPath(); g.ellipse(x, y, r, r * (0.5 + rnd() * 0.5), rnd() * 3, 0, Math.PI * 2); g.fill();
    });
  }
  // 盐霜晶斑（小白点）
  for (let k = 0; k < 180; k++) {
    const x = rnd() * S, y = rnd() * S, r = 0.5 + rnd() * 1.1;
    drawWrapped(() => {
      g.fillStyle = `rgba(255,244,255,${0.12 + rnd() * 0.25})`;
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    });
  }

  const map = new THREE.CanvasTexture(cv);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 4;
  const bump = new THREE.CanvasTexture(c2);
  bump.wrapS = bump.wrapT = THREE.RepeatWrapping;
  bump.colorSpace = THREE.NoColorSpace;
  return { map, bump, canvas: cv };
}

// ────────────────────────────────────────────────────────────────────────────
// 甲烷湖水 shader
// ────────────────────────────────────────────────────────────────────────────
export function createWaterMaterial() {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 } },
    vertexShader: `
      attribute float aShore;
      varying vec2 vXZ;
      varying float vShore;
      void main() {
        vXZ = position.xz;
        vShore = aShore;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform float uTime;
      varying vec2 vXZ;
      varying float vShore;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p){
        vec2 i = floor(p), f = fract(p);
        f = f*f*(3.0-2.0*f);
        return mix(mix(hash(i), hash(i+vec2(1.,0.)), f.x), mix(hash(i+vec2(0.,1.)), hash(i+vec2(1.,1.)), f.x), f.y);
      }
      float fbm(vec2 p){
        float s=0.0, a=0.5;
        for(int i=0;i<3;i++){ s += a*noise(p); p = p*2.03 + 7.3; a *= 0.5; }
        return s;
      }
      void main(){
        float t = uTime;
        vec2 p = vXZ * 1.35;
        float n = fbm(p + vec2(t*0.11, -t*0.085));
        float n2 = fbm(p*2.2 + vec2(-t*0.16, t*0.1) + n*1.7);
        float m = smoothstep(0.24, 0.74, n * 0.6 + n2 * 0.4);
        vec3 deep = vec3(0.012, 0.085, 0.11);
        vec3 shallow = vec3(0.055, 0.5, 0.5);
        vec3 col = mix(deep, shallow, m) * (0.86 + 0.14 * sin(t * 0.8 + vXZ.x * 1.4));
        // 荧光裂纹
        float vein = smoothstep(0.075, 0.0, abs(n2 - 0.5)) + 0.55 * smoothstep(0.04, 0.0, abs(n - 0.58));
        float flow = 0.55 + 0.45 * sin(t * 0.9 + vXZ.x * 2.6 + vXZ.y * 1.7);
        col += vec3(0.26, 1.15, 1.0) * vein * flow * 1.0;
        // 湖岸荧光
        float edge = smoothstep(0.62, 1.0, vShore);
        col += vec3(0.2, 0.95, 0.84) * edge * (0.5 + 0.22 * sin(t * 1.4 + vXZ.x * 3.0));
        // 波光
        float sp = smoothstep(0.84, 1.0, n2) * (0.5 + 0.5 * sin(t * 2.2 + vXZ.x * 8.0 + vXZ.y * 5.0));
        col += vec3(0.4, 0.95, 0.9) * sp * 0.42;
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

// ────────────────────────────────────────────────────────────────────────────
// 光晕场（所有灯光的柔和 halo，一个 draw call，GPU 脉动）
// ────────────────────────────────────────────────────────────────────────────
export class GlowField {
  constructor({ max = 700 } = {}) {
    this.max = max;
    this.items = new Map();
    this.keyIndex = new Map();
    this.dirty = true;
    this.geometry = new THREE.BufferGeometry();
    this.material = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uScale: { value: 1000 } },
      vertexShader: `
        uniform float uTime; uniform float uScale;
        attribute vec4 aColor; attribute float aSize; attribute float aPhase; attribute float aSpeed; attribute float aPulse;
        varying vec4 vC;
        void main(){
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          float k = 1.0 + aPulse * sin(uTime * aSpeed + aPhase);
          gl_PointSize = min(520.0, aSize * uScale / max(0.1, -mv.z) * k);
          gl_Position = projectionMatrix * mv;
          vC = aColor;
        }`,
      fragmentShader: `
        varying vec4 vC;
        void main(){
          vec2 p = gl_PointCoord - 0.5;
          float d = length(p) * 2.0;
          if (d > 1.0) discard;
          float halo = pow(1.0 - d, 2.6);
          float core = pow(1.0 - d, 12.0);
          float a = (halo * 0.5 + core * 0.58) * vC.a;
          vec3 c = vC.rgb * (0.72 + core * 0.66);
          gl_FragColor = vec4(c, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: true,
    });
    this.mesh = new THREE.Points(this.geometry, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
    this._pos = new Float32Array(0);
  }
  add(key, o) {
    const color = typeof o.color === 'string' ? hexToRgb(o.color) : o.color;
    this.items.set(key, {
      x: o.x, y: o.y, z: o.z, size: o.size ?? 1, rgb: color,
      phase: o.phase ?? 0, speed: o.speed ?? 1.2, pulse: o.pulse ?? 0.2, alpha: o.alpha ?? 1,
    });
    this.dirty = true;
  }
  setColor(key, colorHex) {
    const it = this.items.get(key);
    if (!it) return;
    it.rgb = hexToRgb(colorHex);
    this.dirty = true;
  }
  /** 移动一个光晕（单位用），不重建 geometry，直接改 attribute */
  move(key, x, y, z) {
    const it = this.items.get(key);
    if (!it) return;
    it.x = x; it.y = y; it.z = z;
    const i = this.keyIndex.get(key);
    if (i !== undefined && this.geometry.attributes.position) {
      const arr = this.geometry.attributes.position.array;
      arr[i * 3] = x; arr[i * 3 + 1] = y; arr[i * 3 + 2] = z;
      this.geometry.attributes.position.needsUpdate = true;
    }
  }
  remove(key) { if (this.items.delete(key)) this.dirty = true; }
  removePrefix(prefix) { let any = false; for (const k of [...this.items.keys()]) if (k.startsWith(prefix)) { this.items.delete(k); any = true; } if (any) this.dirty = true; }
  clear() { this.items.clear(); this.dirty = true; }
  rebuild() {
    const n = Math.min(this.items.size, this.max);
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 4), size = new Float32Array(n), phase = new Float32Array(n), speed = new Float32Array(n), pulse = new Float32Array(n);
    let i = 0;
    this.keyIndex.clear();
    for (const [key, it] of this.items) {
      if (i >= n) break;
      this.keyIndex.set(key, i);
      pos[i * 3] = it.x; pos[i * 3 + 1] = it.y; pos[i * 3 + 2] = it.z;
      col[i * 4] = it.rgb[0]; col[i * 4 + 1] = it.rgb[1]; col[i * 4 + 2] = it.rgb[2]; col[i * 4 + 3] = it.alpha;
      size[i] = it.size; phase[i] = it.phase; speed[i] = it.speed; pulse[i] = it.pulse;
      i++;
    }
    this.geometry.dispose();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aColor', new THREE.BufferAttribute(col, 4));
    g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    g.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
    g.setAttribute('aSpeed', new THREE.BufferAttribute(speed, 1));
    g.setAttribute('aPulse', new THREE.BufferAttribute(pulse, 1));
    this.geometry = g;
    this.mesh.geometry = g;
    this.dirty = false;
  }
  update(t) {
    if (this.dirty) this.rebuild();
    this.material.uniforms.uTime.value = t;
  }
  setScale(s) { this.material.uniforms.uScale.value = s; }
  dispose() { this.geometry.dispose(); this.material.dispose(); }
}

// ────────────────────────────────────────────────────────────────────────────
// 烟雾 / 蒸汽（CPU 粒子，普通混合）
// ────────────────────────────────────────────────────────────────────────────
export class SmokeSystem {
  constructor({ max = 360 } = {}) {
    this.max = max;
    this.parts = [];
    this.emitters = new Map(); // key -> {x,y,z,rate,...}
    this.emitAcc = new Map();
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 4);
    this.size = new Float32Array(max);
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.geometry.setAttribute('aColor', new THREE.BufferAttribute(this.col, 4));
    this.geometry.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1));
    this.material = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 1000 } },
      vertexShader: `
        uniform float uScale; attribute vec4 aColor; attribute float aSize; varying vec4 vC;
        void main(){
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * uScale / max(0.1, -mv.z);
          gl_Position = projectionMatrix * mv;
          vC = aColor;
        }`,
      fragmentShader: `
        varying vec4 vC;
        void main(){
          vec2 p = gl_PointCoord - 0.5; float d = length(p) * 2.0;
          if (d > 1.0) discard;
          float a = pow(1.0 - d, 1.8) * vC.a;
          gl_FragColor = vec4(vC.rgb, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false, blending: THREE.NormalBlending, toneMapped: true,
    });
    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 7;
  }
  setEmitter(key, e) {
    if (!e) { this.emitters.delete(key); return; }
    this.emitters.set(key, e);
  }
  clearEmitters(prefix) { for (const k of [...this.emitters.keys()]) if (k.startsWith(prefix)) this.emitters.delete(k); }
  emitBurst(o) {
    const n = o.count ?? 6;
    const rgb = typeof o.color === 'string' ? hexToRgb(o.color) : (o.color || [0.8, 0.82, 0.95]);
    for (let i = 0; i < n; i++) {
      if (this.parts.length >= this.max) this.parts.shift();
      const a = (o.angle ?? 0) + (Math.random() - 0.5) * (o.cone ?? Math.PI * 2);
      const sp = (o.speed ?? 0.3) * (0.3 + Math.random() * 0.8);
      this.parts.push({
        x: o.x + (Math.random() - 0.5) * (o.spread ?? 0.16),
        y: o.y + (Math.random() - 0.5) * (o.spread ?? 0.16) * 0.5,
        z: o.z + (Math.random() - 0.5) * (o.spread ?? 0.16),
        vx: Math.sin(a) * sp, vy: (o.rise ?? 0.4) * (0.5 + Math.random() * 0.8), vz: Math.cos(a) * sp,
        age: 0, life: (o.life ?? 2.0) * (0.7 + Math.random() * 0.6),
        size: (o.size ?? 0.22) * (0.7 + Math.random() * 0.8), s0: o.size ?? 0.22,
        rgb, alpha: o.alpha ?? 0.3, sway: o.sway ?? 0.2, phase: Math.random() * 6.28,
      });
    }
  }
  update(dt, time) {
    // 发射器
    for (const [key, e] of this.emitters) {
      let acc = (this.emitAcc.get(key) || 0) + dt * (e.rate ?? 2);
      if (acc >= 1) {
        const n = Math.min(6, Math.floor(acc)); acc -= n;
        this.emitBurst({
          x: e.x, y: e.y, z: e.z, count: n, color: e.color ?? '#d8d4f0', size: e.size ?? 0.22,
          life: e.life ?? 2.4, rise: e.rise ?? 0.5, spread: e.spread ?? 0.12, alpha: e.alpha ?? 0.26, sway: e.sway ?? 0.25, speed: 0.12,
        });
      }
      this.emitAcc.set(key, acc);
    }
    // 积分
    const parts = this.parts;
    let w = 0;
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      p.age += dt;
      if (p.age >= p.life) continue;
      const t = p.age / p.life;
      p.x += (p.vx + Math.sin(time * 0.7 + p.phase) * p.sway) * dt;
      p.z += p.vz * dt;
      p.y += p.vy * dt * (1 - t * 0.55);
      p.vy *= (1 - 0.22 * dt);
      parts[w++] = p;
    }
    parts.length = w;
    const n = Math.min(parts.length, this.max);
    for (let i = 0; i < this.max; i++) {
      if (i < n) {
        const p = parts[parts.length - n + i];
        const t = p.age / p.life;
        this.pos[i * 3] = p.x; this.pos[i * 3 + 1] = p.y; this.pos[i * 3 + 2] = p.z;
        this.col[i * 4] = p.rgb[0]; this.col[i * 4 + 1] = p.rgb[1]; this.col[i * 4 + 2] = p.rgb[2];
        this.col[i * 4 + 3] = p.alpha * Math.min(1, t * 5) * (1 - t) * (1 - t * 0.35);
        this.size[i] = p.s0 * (0.6 + t * 2.2);
      } else {
        this.col[i * 4 + 3] = 0; this.size[i] = 0;
      }
    }
    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.aColor.needsUpdate = true;
    this.geometry.attributes.aSize.needsUpdate = true;
    this.geometry.setDrawRange(0, this.max);
  }
  setScale(s) { this.material.uniforms.uScale.value = s; }
  dispose() { this.geometry.dispose(); this.material.dispose(); }
}

// ────────────────────────────────────────────────────────────────────────────
// 火花 / 碎屑（CPU 粒子，加色混合）
// ────────────────────────────────────────────────────────────────────────────
export class SparkSystem {
  constructor({ max = 900 } = {}) {
    this.max = max;
    this.parts = [];
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 4);
    this.size = new Float32Array(max);
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.geometry.setAttribute('aColor', new THREE.BufferAttribute(this.col, 4));
    this.geometry.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1));
    this.material = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 1000 } },
      vertexShader: `
        uniform float uScale; attribute vec4 aColor; attribute float aSize; varying vec4 vC;
        void main(){
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = max(1.0, aSize * uScale / max(0.1, -mv.z));
          gl_Position = projectionMatrix * mv;
          vC = aColor;
        }`,
      fragmentShader: `
        varying vec4 vC;
        void main(){
          vec2 p = gl_PointCoord - 0.5; float d = length(p) * 2.0;
          if (d > 1.0) discard;
          float a = pow(1.0 - d, 1.5);
          gl_FragColor = vec4(vC.rgb * (0.7 + a * 0.7), vC.a * a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: true,
    });
    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 8;
    this.points.visible = false; // 有火花时才显示，避免首帧多编译一套 shader
  }
  burst(o) {
    this.points.visible = true;
    const n = o.count ?? 14;
    const rgb = typeof o.color === 'string' ? hexToRgb(o.color) : (o.color || [1, 0.8, 0.5]);
    for (let i = 0; i < n; i++) {
      if (this.parts.length >= this.max) this.parts.shift();
      const a = Math.random() * Math.PI * 2;
      const el = (Math.random() - 0.15) * Math.PI * 0.9;
      const sp = (o.speed ?? 3) * (0.25 + Math.random() * 0.9);
      const life = (o.life ?? 0.6) * (0.5 + Math.random() * 0.9);
      this.parts.push({
        x: o.x, y: o.y, z: o.z,
        vx: Math.cos(a) * Math.cos(el) * sp, vy: Math.sin(el) * sp + (o.up ?? 0.8), vz: Math.sin(a) * Math.cos(el) * sp,
        age: 0, life, size: (o.size ?? 0.14) * (0.6 + Math.random() * 0.9), rgb,
        alpha: (o.alpha ?? 1) * (0.6 + Math.random() * 0.4), gravity: o.gravity ?? -5.5, drag: o.drag ?? 1.6,
      });
    }
  }
  update(dt) {
    const parts = this.parts; let w = 0;
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      p.age += dt;
      if (p.age >= p.life) continue;
      const k = Math.exp(-p.drag * dt);
      p.vx *= k; p.vz *= k; p.vy = p.vy * k + p.gravity * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.y < 0.04) { p.y = 0.04; p.vy *= -0.3; p.vx *= 0.6; p.vz *= 0.6; }
      parts[w++] = p;
    }
    parts.length = w;
    const n = Math.min(parts.length, this.max);
    for (let i = 0; i < this.max; i++) {
      if (i < n) {
        const p = parts[parts.length - n + i];
        const t = p.age / p.life;
        this.pos[i * 3] = p.x; this.pos[i * 3 + 1] = p.y; this.pos[i * 3 + 2] = p.z;
        this.col[i * 4] = p.rgb[0]; this.col[i * 4 + 1] = p.rgb[1]; this.col[i * 4 + 2] = p.rgb[2];
        this.col[i * 4 + 3] = p.alpha * (1 - t) * (1 - t * 0.4);
        this.size[i] = p.size * (1 - t * 0.5);
      } else { this.col[i * 4 + 3] = 0; this.size[i] = 0; }
    }
    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.aColor.needsUpdate = true;
    this.geometry.attributes.aSize.needsUpdate = true;
    this.points.visible = n > 0;
  }
  setScale(s) { this.material.uniforms.uScale.value = s; }
  dispose() { this.geometry.dispose(); this.material.dispose(); }
}

// ────────────────────────────────────────────────────────────────────────────
// 飘雪 / 尘粒（GPU shader 周期场）
// ────────────────────────────────────────────────────────────────────────────
export function createSnow({ count = 480, width = 44, height = 18, depth = 32 } = {}) {
  const rnd = mulberry32(90210);
  const pos = new Float32Array(count * 3), size = new Float32Array(count), seed = new Float32Array(count), alpha = new Float32Array(count), tint = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = (rnd() - 0.5) * width;
    pos[i * 3 + 1] = (rnd() - 0.5) * height;
    pos[i * 3 + 2] = (rnd() - 0.5) * depth;
    const big = rnd() > 0.86;
    size[i] = big ? 0.14 + rnd() * 0.12 : 0.04 + rnd() * 0.06;
    seed[i] = rnd();
    alpha[i] = big ? 0.5 + rnd() * 0.35 : 0.22 + rnd() * 0.35;
    const w = rnd();
    if (w < 0.5) { tint[i * 3] = 0.86; tint[i * 3 + 1] = 0.88; tint[i * 3 + 2] = 1.0; }
    else if (w < 0.8) { tint[i * 3] = 0.72; tint[i * 3 + 1] = 0.96; tint[i * 3 + 2] = 0.98; }
    else { tint[i * 3] = 1.0; tint[i * 3 + 1] = 0.88; tint[i * 3 + 2] = 0.72; }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1));
  geo.setAttribute('aTint', new THREE.BufferAttribute(tint, 3));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uCenter: { value: new THREE.Vector3(0, 5, 0) }, uScale: { value: 1000 } },
    vertexShader: `
      uniform float uTime; uniform vec3 uCenter; uniform float uScale;
      attribute float aSize; attribute float aSeed; attribute float aAlpha; attribute vec3 aTint;
      varying float vA; varying vec3 vC;
      void main(){
        vec3 p = position;
        float t = uTime;
        p.x += sin(t * 0.21 + aSeed * 17.0) * 1.4 + t * 0.26;
        p.z += cos(t * 0.17 + aSeed * 11.0) * 1.0 + t * 0.12;
        p.y -= t * (0.26 + 0.3 * aSeed);
        vec3 box = vec3(${width.toFixed(1)}, ${height.toFixed(1)}, ${depth.toFixed(1)});
        vec3 rel = p - uCenter;
        rel = mod(rel + box * 0.5, box) - box * 0.5;
        vec3 wp = uCenter + rel;
        vec4 mv = modelViewMatrix * vec4(wp, 1.0);
        gl_PointSize = clamp(aSize * uScale / max(0.1, -mv.z), 1.0, 26.0);
        gl_Position = projectionMatrix * mv;
        vA = aAlpha * smoothstep(box.y * 0.5, box.y * 0.28, rel.y);
        vC = aTint;
      }`,
    fragmentShader: `
      varying float vA; varying vec3 vC;
      void main(){
        vec2 p = gl_PointCoord - 0.5; float d = length(p) * 2.0;
        if (d > 1.0) discard;
        float a = pow(1.0 - d, 1.7) * vA;
        gl_FragColor = vec4(vC, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: true,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 9;
  return {
    points,
    update(t, center) { mat.uniforms.uTime.value = t; if (center) mat.uniforms.uCenter.value.set(center.x, 5.0, center.z); },
    setScale(s) { mat.uniforms.uScale.value = s; },
    dispose() { geo.dispose(); mat.dispose(); },
  };
}

// ────────────────────────────────────────────────────────────────────────────
// 战斗特效（弹道 / 命中 / 爆炸 / 火花 / 闪光）
// ────────────────────────────────────────────────────────────────────────────
export function createFx({ scene, heightAt = () => 0.2 }) {
  const group = new THREE.Group();
  group.name = 'fx';
  scene.add(group);
  const rnd = mulberry32(512);

  // 柔和圆点贴图（给 sprite 用）
  function radialTex(size = 128) {
    const cv = document.createElement('canvas'); cv.width = cv.height = size;
    const g = cv.getContext('2d');
    const gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.25, 'rgba(255,255,255,0.65)');
    gr.addColorStop(0.55, 'rgba(255,255,255,0.18)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, size, size);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  const glowTex = radialTex(128);

  const sparks = new SparkSystem({ max: 900 });
  group.add(sparks.points);

  // 光球 sprite 池
  const sprites = [];
  for (let i = 0; i < 40; i++) {
    const m = new THREE.SpriteMaterial({ map: glowTex, color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    const s = new THREE.Sprite(m);
    s.visible = false; s.renderOrder = 7;
    group.add(s);
    sprites.push({ sprite: s, active: false, age: 0, life: 1, x: 0, y: 0, z: 0, s0: 1, s1: 2, alpha: 1 });
  }
  let spriteCursor = 0;
  function spawnSprite(x, y, z, color, s0, s1, life, alpha = 1) {
    const it = sprites[spriteCursor];
    spriteCursor = (spriteCursor + 1) % sprites.length;
    it.active = true; it.age = 0; it.life = life; it.x = x; it.y = y; it.z = z; it.s0 = s0; it.s1 = s1; it.alpha = alpha;
    it.sprite.position.set(x, y, z);
    it.sprite.material.color.set(color);
    it.sprite.material.opacity = alpha;
    it.sprite.scale.set(s0, s0, 1);
    it.sprite.visible = true;
    return it;
  }

  // 冲击波环池
  const ringGeo = new THREE.RingGeometry(0.42, 0.5, 30);
  const rings = [];
  for (let i = 0; i < 18; i++) {
    const m = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false, fog: false });
    const mesh = new THREE.Mesh(ringGeo, m);
    mesh.rotation.x = -Math.PI / 2; mesh.visible = false; mesh.renderOrder = 6;
    group.add(mesh);
    rings.push({ mesh, active: false, age: 0, life: 1, r0: 0.3, r1: 2.4, alpha: 1 });
  }
  let ringCursor = 0;
  function spawnRing(x, y, z, color, r0, r1, life, alpha = 0.8) {
    const it = rings[ringCursor]; ringCursor = (ringCursor + 1) % rings.length;
    it.active = true; it.age = 0; it.life = life; it.r0 = r0; it.r1 = r1; it.alpha = alpha;
    it.mesh.position.set(x, y, z); it.mesh.material.color.set(color); it.mesh.material.opacity = alpha;
    it.mesh.scale.setScalar(r0 / 0.5); it.mesh.visible = true;
  }

  // 弹道池（细圆柱，从 from 到 to）
  const tracers = [];
  const tracerGeo = new THREE.CylinderGeometry(1, 1, 1, 5, 1, true);
  for (let i = 0; i < 20; i++) {
    const m = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false });
    const mesh = new THREE.Mesh(tracerGeo, m);
    mesh.visible = false; mesh.frustumCulled = false; mesh.renderOrder = 7;
    group.add(mesh);
    tracers.push({ mesh, active: false, age: 0, life: 0.16, a: null, b: null, alpha: 1, color: '#fff' });
  }
  let tracerCursor = 0;
  function spawnTracer(a, b, color, life = 0.16) {
    const it = tracers[tracerCursor]; tracerCursor = (tracerCursor + 1) % tracers.length;
    it.active = true; it.age = 0; it.life = life; it.a = a; it.b = b; it.alpha = 1; it.color = color;
    it.mesh.material.color.set(color);
    it.mesh.visible = true;
    updateTracer(it, 0);
  }
  const _va = new THREE.Vector3(), _vb = new THREE.Vector3(), _vd = new THREE.Vector3(), _vq = new THREE.Quaternion(), _upv = new THREE.Vector3(0, 1, 0);
  function updateTracer(it, t) {
    const a = it.a, b = it.b;
    // 弹头沿路径快速推进，尾迹跟随
    const headT = Math.min(1, t * 1.8);
    const tailT = Math.max(0, headT - 0.42);
    _va.set(a.x, a.y, a.z); _vb.set(b.x, b.y, b.z);
    const dx = _vb.x - _va.x, dy = _vb.y - _va.y, dz = _vb.z - _va.z;
    const len = Math.hypot(dx, dy, dz) || 0.001;
    const hx = _va.x + dx * headT, hy = _va.y + dy * headT, hz = _va.z + dz * headT;
    const tx = _va.x + dx * tailT, ty = _va.y + dy * tailT, tz = _va.z + dz * tailT;
    _vd.set(hx - tx, hy - ty, hz - tz);
    const segLen = _vd.length() || 0.001;
    _vd.normalize();
    it.mesh.position.set((hx + tx) / 2, (hy + ty) / 2, (hz + tz) / 2);
    _vq.setFromUnitVectors(_upv, _vd);
    it.mesh.quaternion.copy(_vq);
    // 半径随 life 收细
    const th = 0.032 * (1 - t * 0.5);
    it.mesh.scale.set(th, segLen, th);
    it.mesh.material.opacity = Math.max(0, (1 - t) * 1.25);
  }

  // 闪光灯（一次只亮一盏，避免额外 shader 重编）
  const flashLight = new THREE.PointLight(0xffd9a0, 0, 16, 1.6);
  flashLight.position.set(0, 2, 0);
  scene.add(flashLight);
  let flashT = 0, flashPeak = 0;

  function ground(x, z) { return heightAt(x, z); }

  const api = {
    group, sparks, flashLight,
    spawnShot(from, to, color = '#9ffcf0', life = 0.15) {
      if (!from || !to) return;
      const a = { x: from.x, y: ground(from.x, from.z) + 0.62, z: from.z };
      const b = { x: to.x, y: ground(to.x, to.z) + 0.55, z: to.z };
      spawnTracer(a, b, color, Math.min(0.24, Math.max(0.1, life)));
      spawnSprite(a.x, a.y, a.z, color, 0.5, 0.18, 0.14, 0.85);
      sparks.burst({ x: b.x, y: b.y, z: b.z, count: 4, color, speed: 2.0, life: 0.28, size: 0.09, gravity: -3, up: 0.4 });
    },
    spawnHit(from, to, color = '#9ffcf0') {
      if (!to) return;
      const x = to.x, z = to.z, y = ground(x, z) + 0.5;
      spawnSprite(x, y, z, color, 0.35, 1.05, 0.26, 1);
      spawnSprite(x, y, z, '#fff6ea', 0.25, 0.6, 0.16, 0.9);
      spawnRing(x, ground(x, z) + 0.08, z, color, 0.25, 0.95, 0.34, 0.7);
      sparks.burst({ x, y, z, count: 8, color, speed: 2.8, life: 0.4, size: 0.1, gravity: -5, up: 0.5 });
      flashT = 0.14; flashPeak = 14; flashLight.color.set(color); flashLight.position.set(x, y + 0.4, z);
    },
    spawnBoom(from, to, color = '#ffb37c') {
      const p = to || from; if (!p) return;
      const gy = ground(p.x, p.z);
      const x = p.x, z = p.z, y = gy + 0.55;
      spawnSprite(x, y, z, color, 0.5, 3.4, 0.62, 1);
      spawnSprite(x, y + 0.1, z, '#fff3dc', 0.3, 1.8, 0.34, 1);
      spawnSprite(x, y, z, '#ff9a6a', 0.7, 4.6, 0.8, 0.55);
      spawnRing(x, gy + 0.1, z, color, 0.4, 3.6, 0.72, 0.9);
      spawnRing(x, gy + 0.14, z, '#fff0d0', 0.2, 1.9, 0.4, 0.7);
      sparks.burst({ x, y: y + 0.1, z, count: 26, color, speed: 5.4, life: 0.95, size: 0.16, gravity: -7, up: 1.5 });
      sparks.burst({ x, y: y + 0.1, z, count: 10, color: '#fff0c4', speed: 7.5, life: 0.55, size: 0.11, gravity: -4, up: 2 });
      flashT = 0.34; flashPeak = 70; flashLight.color.set(color); flashLight.position.set(x, y + 0.6, z);
    },
    spawnSpark(from, to, color = '#7bf5df') {
      const p = to || from; if (!p) return;
      const gy = ground(p.x, p.z);
      spawnRing(p.x, gy + 0.12, p.z, color, 0.25, 1.4, 0.62, 0.75);
      spawnSprite(p.x, gy + 0.35, p.z, color, 0.4, 1.5, 0.5, 0.8);
      sparks.burst({ x: p.x, y: gy + 0.35, z: p.z, count: 10, color, speed: 1.6, life: 0.8, size: 0.1, gravity: 0.6, up: 1.3 });
    },
    burstDust(x, z, color = '#cfc6e0', count = 6) {
      const gy = ground(x, z);
      sparks.burst({ x, y: gy + 0.25, z, count, color, speed: 1.2, life: 0.5, size: 0.1, gravity: -1.2, up: 0.7 });
    },
    update(dt, time) {
      sparks.update(dt);
      for (const it of sprites) {
        if (!it.active) continue;
        it.age += dt;
        const t = Math.min(1, it.age / it.life);
        if (t >= 1) { it.active = false; it.sprite.visible = false; continue; }
        const e = 1 - Math.pow(1 - t, 2.2);
        const s = it.s0 + (it.s1 - it.s0) * e;
        it.sprite.scale.set(s, s, 1);
        it.sprite.material.opacity = it.alpha * Math.pow(1 - t, 1.4);
      }
      for (const it of rings) {
        if (!it.active) continue;
        it.age += dt;
        const t = Math.min(1, it.age / it.life);
        if (t >= 1) { it.active = false; it.mesh.visible = false; continue; }
        const e = 1 - Math.pow(1 - t, 2);
        const r = it.r0 + (it.r1 - it.r0) * e;
        it.mesh.scale.setScalar(r / 0.5);
        it.mesh.material.opacity = it.alpha * Math.pow(1 - t, 1.4);
      }
      for (const it of tracers) {
        if (!it.active) continue;
        it.age += dt;
        const t = it.age / it.life;
        if (t >= 1) { it.active = false; it.mesh.visible = false; continue; }
        updateTracer(it, t);
      }
      if (flashT > 0) {
        flashT = Math.max(0, flashT - dt);
        flashLight.intensity = flashPeak * (flashT / 0.34) * (flashT / 0.34);
      } else flashLight.intensity = 0;
    },
    setScale(s) { sparks.setScale(s); },
    dispose() {
      sparks.dispose();
      for (const it of sprites) it.sprite.material.dispose();
      for (const it of rings) it.mesh.material.dispose();
      for (const it of tracers) it.mesh.material.dispose();
      ringGeo.dispose(); tracerGeo.dispose(); glowTex.dispose();
      scene.remove(group); scene.remove(flashLight);
    },
  };
  return api;
}
