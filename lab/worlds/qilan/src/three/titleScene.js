/**
 * 栖澜 · 万卷潮 — 标题页 3D 场景（Three.js r187 本地 vendored；零外部素材）
 * ---------------------------------------------------------------------------
 * 太阳朋克 × Frutiger Aero：晨光里的栖澜星球、淡金「字环」与「砚月」，
 * 右下方的万卷岛浮空图书馆（潮心树 / 玻璃穹顶 / 听风塔 / 拱廊 / 飞瀑 / 浮根 / 书舟），
 * 以及滑翔的页鲼、气泡、柔光尘埃、游页、远鸟与云层。全部纹理运行时由 Canvas 2D / GLSL 生成。
 *
 * 用法：
 *   import { createTitleStage } from './three/titleScene.js';
 *   const stage = createTitleStage(canvas, { reducedMotion: false });
 *   if (!stage.ok) { /!* 自己显示 CSS 兜底 *!/ }
 *   await stage.ready;                    // true = 首帧已画完；false = WebGL2 不可用（不抛异常）
 *   stage.start();                        // 创建时会自动开始；stop() 后可用它恢复
 *   stage.stop(); stage.setEnabled(false); stage.setEnabled(true);
 *   stage.setMood('day' | 'dusk' | 'night');   // 可选天光；默认 day（明亮晨光）
 *   stage.resize(); stage.getInfo(); stage.dispose();
 *
 * 约定 / 集成注意：
 *   - 画布请铺满标题页（建议 position: fixed/absolute; inset: 0; width/height: 100%; z-index 低于文字 UI）。
 *   - 本模块只监听尺寸（ResizeObserver + resize），不改布局；canvas 的 CSS 尺寸归使用方。
 *   - 默认在 canvas 上监听 pointerdown 实现拖动环视（不监听 wheel）。若文字玻璃片会盖住 canvas，
 *     可传 options.dragRoot = 一个覆盖层/容器（会跳过 button/a/input/[role=button] 等交互元素），
 *     或让文字面板 pointer-events: none（按钮除外）即可。
 *   - 触摸只接管横向拖动：canvas 默认 touch-action: pan-y，不挡页面纵向滚动。
 *   - canvas 可聚焦（tabindex=0）时，方向键也可轻推视角，Home 回正。
 *   - reducedMotion（options.reducedMotion 或系统 prefers-reduced-motion）下只渲染一帧静态画面、
 *     不启动 RAF、不响应拖动；start() 也只重绘静态帧。
 *   - 约定画面重心在右：桌面在 45% 左侧留出干净天空/柔光，手机在下方约 35% 留出文字空间。
 *   - 资源：单方向光 + 环境光（仅给岛上白瓷/木/石上色）；其余全部程序化 shader / Sprite / Points。
 */
import * as THREE from '../../vendor/three.module.js';

/* ============================================================================
 * 1. 常量与色板
 * ========================================================================== */

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;

/** 透视相机：长焦、抬高的机位，让整幅画面像一册摊开的立体绘本。 */
const CAM_DIST = 26;
const CAM_FOV = 30;
const TAN_HALF_FOV = Math.tan((CAM_FOV * DEG) / 2);
/** 像素→世界换算：在景深 z 处，1 个「设计像素」等于多少世界单位。 */
const wppAt = (z, h) => (2 * (CAM_DIST - z) * TAN_HALF_FOV) / h;

/** 场景基准时间缩放（1 = 正常；reducedMotion 下时间停在 0）。 */
const TIME_SCALE = 1;

/** 桌面 / 手机两套构图（都被视为「设计稿像素」）。 */
const MAX_YAW = 0.052;   // 拖动环视的最大水平偏航（rad）
const MAX_PITCH = 0.03;  // 最大俯仰（rad）
const DRAG_GAIN_YAW = 0.00026;
const DRAG_GAIN_PITCH = 0.00016;

/* 星球自转互动（参考 xirang 的轨道星球）：按住星球横拖，绕星球自身倾角轴转地表，
   松手带惯性甩出去并缓缓回落；轻点给一点轻推。只动自转相位，不动相机 / 倾角。
   云层长在同一张球面 shader 上，随球体一起转，只叠一点点相对漂移（约 19°/90 秒）。 */
const SPIN_DRAG_GAIN = 2.3;       // 横拖一个星球半径 ≈ 2.3 rad
const SPIN_INERTIA_MAX = 4.8;     // rad/s
const SPIN_INERTIA_DAMP = 1.75;   // 1/s
const SPIN_TAP_NUDGE = 0.85;      // rad/s 轻推
const PLANET_HIT_PAD = 16;        // 星球抓取余量（CSS px）
const CLOUD_DRIFT_RATE = 0.0006;  // 云层相对地表的额外漂移（UV / s，极慢）

/** 星球在局部设计空间里的半径；其它元素都以它为基准。 */
const PLANET_R = 268;
const PLANET_Z = -2.4;
const RING_INNER = 1.115;
const RING_OUTER = 1.405;

const PALETTE = {
  skyTopLeft: '#fbf2d2',
  skyTopRight: '#58c7e9',
  skyBottom: '#c3f3e8',
  skyMint: '#9aedd8',
  skyWarm: '#ffe5a6',
};

/* ============================================================================
 * 2. 小工具：随机、插值、噪声
 * ========================================================================== */

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** 可复现的 32 位 PRNG（mulberry32）。 */
function makeRng(seed) {
  let a = seed >>> 0;
  return function rng() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 整数格点哈希 → [0,1)。 */
function hash3i(ix, iy, iz, seed) {
  let h = Math.imul(ix | 0, 0x8da6b343) ^ Math.imul(iy | 0, 0xd8163841) ^ Math.imul(iz | 0, 0xcb1ab31f) ^ (seed | 0);
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return ((h ^ (h >>> 16)) >>> 0) * 2.3283064365386963e-10;
}

/** 3D value noise（五次缓动）。 */
function vnoise3(x, y, z, seed = 0) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  let fx = x - ix, fy = y - iy, fz = z - iz;
  fx = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  fy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  fz = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  const n000 = hash3i(ix, iy, iz, seed), n100 = hash3i(ix + 1, iy, iz, seed);
  const n010 = hash3i(ix, iy + 1, iz, seed), n110 = hash3i(ix + 1, iy + 1, iz, seed);
  const n001 = hash3i(ix, iy, iz + 1, seed), n101 = hash3i(ix + 1, iy, iz + 1, seed);
  const n011 = hash3i(ix, iy + 1, iz + 1, seed), n111 = hash3i(ix + 1, iy + 1, iz + 1, seed);
  const x00 = lerp(n000, n100, fx), x10 = lerp(n010, n110, fx);
  const x01 = lerp(n001, n101, fx), x11 = lerp(n011, n111, fx);
  return lerp(lerp(x00, x10, fy), lerp(x01, x11, fy), fz);
}

/** 分形布朗运动（返回约 0..1，均值 0.5）。 */
function fbm3(x, y, z, octaves = 4, seed = 0, lacunarity = 2.02, gain = 0.5) {
  let amp = 1, sum = 0, norm = 0, f = 1;
  for (let o = 0; o < octaves; o++) {
    sum += amp * vnoise3(x * f, y * f, z * f, seed + o * 131);
    norm += amp;
    amp *= gain;
    f *= lacunarity;
  }
  return sum / norm;
}

/** '#rrggbb' → [r,g,b] 0..1（用于自定义 shader 的线性直出色彩）。 */
function hexToRgb(hex) {
  const v = parseInt(hex.slice(1), 16);
  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
}
function hexToVec3(hex) {
  const c = hexToRgb(hex);
  return new THREE.Vector3(c[0], c[1], c[2]);
}
function rgba(hex, a) {
  const c = hexToRgb(hex);
  return `rgba(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)},${a})`;
}

/** 色带插值：stops = [[t, [r,g,b]], ...]，返回 [r,g,b]（0..255 浮点）。 */
function rampColor(stops, t) {
  const x = clamp01(t);
  for (let i = 1; i < stops.length; i++) {
    if (x <= stops[i][0]) {
      const [t0, c0] = stops[i - 1];
      const [t1, c1] = stops[i];
      const k = (x - t0) / Math.max(1e-6, t1 - t0);
      return [lerp(c0[0], c1[0], k), lerp(c0[1], c1[1], k), lerp(c0[2], c1[2], k)];
    }
  }
  return stops[stops.length - 1][1].slice();
}

/* ============================================================================
 * 3. Canvas 与纹理工厂
 * ========================================================================== */

function makeCanvas(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w));
  canvas.height = Math.max(1, Math.round(h));
  const ctx = canvas.getContext('2d');
  return { canvas, ctx, w: canvas.width, h: canvas.height };
}

/** 统一出纹理：记录到 ctx.textures 以便 dispose；默认 sRGB 给内建材质用。 */
function makeTex(ctx, canvas, { srgb = true, wrapS = THREE.RepeatWrapping, wrapT = THREE.ClampToEdgeWrapping, anisotropy = 4 } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = wrapS;
  tex.wrapT = wrapT;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = Math.min(anisotropy, ctx.aniso || 4);
  tex.needsUpdate = true;
  ctx.textures.add(tex);
  return tex;
}

/** 径向柔光贴图（additive sprite / 光晕）。stops = [[offset, cssColor], ...] */
function radialGlowCanvas(size, stops) {
  const { canvas, ctx } = makeCanvas(size, size);
  const r = size / 2;
  const g = ctx.createRadialGradient(r, r, 0, r, r, r);
  for (const [t, col] of stops) g.addColorStop(clamp01(t), col);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return canvas;
}

/**
 * 蓬松积云：先在一张蒙版上用柔边圆团并出云朵剪影，再用 source-atop 上色。
 * 这样不会出现「一堆圆球叠在一起」的内部描边，轮廓蓬松、腹部带淡青阴影。
 */
function makeCloudPuffCanvas(seed, w = 640, h = 360) {
  const rng = makeRng(seed);
  const out = makeCanvas(w, h);
  const mask = makeCanvas(w, h);
  const mc = mask.ctx;
  const lobes = [];
  // 底排（托出云底）
  for (let i = 0; i < 6; i++) {
    const t = (i + 0.5) / 6;
    const rx = w * (0.085 + rng() * 0.03);
    lobes.push({ cx: w * (0.185 + 0.63 * t) + (rng() - 0.5) * w * 0.03, cy: h * (0.63 + rng() * 0.05) + (i === 1 || i === 4 ? -h * 0.03 : 0), rx, ry: rx * (0.62 + rng() * 0.12), kind: 0 });
  }
  // 中排
  for (let i = 0; i < 5; i++) {
    const t = (i + 0.5) / 5;
    const rx = w * (0.062 + rng() * 0.032);
    lobes.push({ cx: w * (0.25 + 0.5 * t) + (rng() - 0.5) * w * 0.04, cy: h * (0.51 + rng() * 0.07), rx, ry: rx * (0.74 + rng() * 0.18), kind: 1 });
  }
  // 顶部云冠
  for (let i = 0; i < 4; i++) {
    const t = (i + 0.5) / 4;
    const rx = w * (0.048 + rng() * 0.03);
    lobes.push({ cx: w * (0.33 + 0.34 * t) + (rng() - 0.5) * w * 0.035, cy: h * (0.365 + rng() * 0.075), rx, ry: rx * (0.82 + rng() * 0.18), kind: 2 });
  }
  // 两翼拖出的小云絮
  lobes.push({ cx: w * 0.115, cy: h * 0.64, rx: w * 0.045, ry: w * 0.03, kind: 0 });
  lobes.push({ cx: w * 0.885, cy: h * 0.655, rx: w * 0.052, ry: w * 0.034, kind: 0 });
  lobes.push({ cx: w * 0.145, cy: h * 0.585, rx: w * 0.032, ry: w * 0.024, kind: 1 });
  lobes.push({ cx: w * 0.845, cy: h * 0.575, rx: w * 0.034, ry: w * 0.026, kind: 1 });

  // 蒙版：柔边圆团并集（白色）
  for (const l of lobes) {
    mc.save();
    mc.translate(l.cx, l.cy);
    mc.scale(1, l.ry / l.rx);
    const R = l.rx * 1.16;
    const g = mc.createRadialGradient(0, 0, 0, 0, 0, R);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.68, 'rgba(255,255,255,1)');
    g.addColorStop(0.86, 'rgba(255,255,255,0.82)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    mc.fillStyle = g;
    mc.beginPath(); mc.arc(0, 0, R, 0, TAU); mc.fill();
    mc.restore();
  }

  // 云体底色：上暖白 → 下淡青
  const c = out.ctx;
  const bg = c.createLinearGradient(0, h * 0.18, 0, h * 0.88);
  bg.addColorStop(0, '#fffdf5');
  bg.addColorStop(0.42, '#fcfdf8');
  bg.addColorStop(0.7, '#eef8f9');
  bg.addColorStop(0.9, '#d5ecf2');
  bg.addColorStop(1, '#c2e2ec');
  c.fillStyle = bg; c.fillRect(0, 0, w, h);

  // 套上蒙版
  c.globalCompositeOperation = 'destination-in';
  c.drawImage(mask.canvas, 0, 0);
  c.globalCompositeOperation = 'source-atop';

  // 柔软的顶光（左上暖白）
  const hl = c.createRadialGradient(w * 0.42, h * 0.34, 0, w * 0.42, h * 0.34, w * 0.34);
  hl.addColorStop(0, 'rgba(255,252,234,0.82)');
  hl.addColorStop(0.5, 'rgba(255,250,228,0.42)');
  hl.addColorStop(1, 'rgba(255,248,220,0)');
  c.fillStyle = hl; c.fillRect(0, 0, w, h);

  // 每一团顶部的小高光 & 底部的冷影（source-atop，不会画出硬边）
  for (const l of lobes) {
    if (l.kind === 0) continue;
    c.save();
    c.translate(l.cx - l.rx * 0.22, l.cy - l.ry * 0.28);
    c.scale(1, 0.72);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, l.rx * 0.86);
    g.addColorStop(0, 'rgba(255,253,241,0.72)');
    g.addColorStop(0.55, 'rgba(255,250,230,0.25)');
    g.addColorStop(1, 'rgba(255,248,222,0)');
    c.fillStyle = g;
    c.beginPath(); c.arc(0, 0, l.rx * 0.86, 0, TAU); c.fill();
    c.restore();
  }
  for (const l of lobes) {
    c.save();
    c.translate(l.cx + l.rx * 0.1, l.cy + l.ry * 0.55);
    c.scale(1, 0.6);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, l.rx * 0.95);
    g.addColorStop(0, 'rgba(124,178,206,0.42)');
    g.addColorStop(0.55, 'rgba(140,192,216,0.22)');
    g.addColorStop(1, 'rgba(150,200,222,0)');
    c.fillStyle = g;
    c.beginPath(); c.arc(0, 0, l.rx * 0.95, 0, TAU); c.fill();
    c.restore();
  }
  // 底部一条更深的淡青阴影
  const shade = c.createLinearGradient(0, h * 0.56, 0, h * 0.84);
  shade.addColorStop(0, 'rgba(118,172,202,0)');
  shade.addColorStop(0.62, 'rgba(118,172,202,0.28)');
  shade.addColorStop(1, 'rgba(112,166,198,0.44)');
  c.fillStyle = shade; c.fillRect(0, 0, w, h);
  // 左上角晨光
  const warm = c.createLinearGradient(0, 0, w * 0.78, h * 0.9);
  warm.addColorStop(0, 'rgba(255,243,202,0.36)');
  warm.addColorStop(0.45, 'rgba(255,246,214,0.10)');
  warm.addColorStop(1, 'rgba(255,244,206,0)');
  c.fillStyle = warm; c.fillRect(0, 0, w, h);

  c.globalCompositeOperation = 'source-over';
  return out.canvas;
}

/** 细长的卷云 / 薄雾带。 */
function makeWispCanvas(seed, w = 640, h = 160) {
  const rng = makeRng(seed);
  const { canvas, ctx } = makeCanvas(w, h);
  ctx.globalCompositeOperation = 'source-over';
  for (let k = 0; k < 5; k++) {
    const cy = h * (0.46 + (rng() - 0.5) * 0.22);
    const rx = w * (0.28 + rng() * 0.17);
    const ry = h * (0.07 + rng() * 0.06);
    const cx = w * (0.35 + rng() * 0.3);
    for (let j = 0; j < 3; j++) {
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, rx);
      g.addColorStop(0, 'rgba(255,253,242,0.42)');
      g.addColorStop(0.55, 'rgba(255,251,235,0.20)');
      g.addColorStop(1, 'rgba(255,251,235,0)');
      ctx.save();
      ctx.translate(cx + (j - 1) * rx * 0.25, cy + (j - 1) * ry * 0.5);
      ctx.scale(1, ry / rx);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
  }
  return canvas;
}

/* ============================================================================
 * 4. 栖澜星球：程序化地表、云带、字环与砚月
 * ========================================================================== */

const PLANET_TEX_W = 1536;
const PLANET_TEX_H = 768;

/** 球面高度场：域扭曲 fbm —— 让大陆有海湾、群岛与柔软的海岸线。 */
function qilanElevation(x, y, z, seed) {
  const w1 = fbm3(x * 2.05 + 1.31, y * 2.05 + 4.17, z * 2.05 + 7.23, 3, seed + 3) - 0.5;
  const w2 = fbm3(x * 2.05 + 5.73, y * 2.05 + 0.29, z * 2.05 + 2.91, 3, seed + 17) - 0.5;
  const w3 = fbm3(x * 2.05 + 8.17, y * 2.05 + 6.53, z * 2.05 + 4.47, 3, seed + 29) - 0.5;
  return fbm3(
    x * 1.62 + w1 * 1.38 + 2.71,
    y * 1.62 + w2 * 1.38 + 6.13,
    z * 1.62 + w3 * 1.38 + 1.07,
    5, seed + 41, 2.04, 0.52,
  );
}

const OCEAN_STOPS = [
  [0.0, [190, 252, 236]],
  [0.07, [122, 240, 224]],
  [0.2, [70, 216, 217]],
  [0.42, [37, 180, 204]],
  [0.68, [21, 135, 175]],
  [1.0, [12, 95, 134]],
];

const LAND_STOPS = [
  [0.0, [253, 245, 207]],
  [0.035, [235, 241, 178]],
  [0.1, [179, 235, 130]],
  [0.24, [128, 221, 120]],
  [0.42, [82, 197, 119]],
  [0.58, [58, 170, 113]],
  [0.72, [114, 193, 102]],
  [0.84, [193, 220, 133]],
  [0.93, [238, 235, 172]],
  [1.0, [253, 249, 228]],
];

/**
 * 画一张「手绘感」的栖澜地表等距柱状图，并返回：
 *   map        — 彩色地表（CanvasTexture）
 *   water      — 海陆遮罩（1 = 海洋，给海面高光用）
 *   canvas     — 原画布（调试/检出用）
 */
export function buildPlanetSurface(seed = 19) {
  const W = PLANET_TEX_W, H = PLANET_TEX_H;
  const GW = 512, GH = 256;
  const grid = new Float32Array((GW + 1) * (GH + 1));
  for (let j = 0; j <= GH; j++) {
    const lat = (0.5 - j / GH) * Math.PI;
    const cl = Math.cos(lat), sl = Math.sin(lat);
    for (let i = 0; i <= GW; i++) {
      const lon = (i / GW) * TAU;
      grid[j * (GW + 1) + i] = qilanElevation(cl * Math.cos(lon), sl, cl * Math.sin(lon), seed);
    }
  }

  // 自适应海平面：让海洋约占 67%（设定：栖澜水域 67%）。
  const sorted = Float32Array.from(grid).sort();
  const seaLevel = sorted[Math.floor(sorted.length * 0.67)];
  let minH = Infinity, maxH = -Infinity;
  for (let i = 0; i < grid.length; i++) { if (grid[i] < minH) minH = grid[i]; if (grid[i] > maxH) maxH = grid[i]; }
  const spanLow = Math.max(1e-5, seaLevel - minH);
  const spanHigh = Math.max(1e-5, maxH - seaLevel);

  const sampleLow = (fx, fy) => {
    let x = fx % GW; if (x < 0) x += GW;
    const y = clamp(fy, 0, GH - 1e-5);
    const x0 = Math.floor(x), y0 = Math.floor(y);
    const tx = x - x0, ty = y - y0;
    const i0 = y0 * (GW + 1) + x0, i1 = i0 + GW + 1;
    const a = lerp(grid[i0], grid[i0 + 1], tx);
    const b = lerp(grid[i1], grid[i1 + 1], tx);
    return lerp(a, b, ty);
  };

  // 给细节绘制用的高程查询（设计像素坐标系）
  const gridAtPx = (px, py) => {
    const u = ((px % W) + W) % W / W;
    const v = clamp(py, 0, H - 1) / H;
    return sampleLow(u * GW, v * GH);
  };

  const { canvas, ctx } = makeCanvas(W, H);
  const img = ctx.createImageData(W, H);
  const data = img.data;
  const landAlpha = new Uint8ClampedArray(W * H);
  const MW = 512, MH = 256;
  const waterData = new Uint8ClampedArray(MW * MH * 4);

  for (let py = 0; py < H; py++) {
    const v = (py + 0.5) / H;
    const lat = (0.5 - v) * Math.PI;
    const cl = Math.cos(lat), sl = Math.sin(lat);
    for (let px = 0; px < W; px++) {
      const u = (px + 0.5) / W;
      const lon = u * TAU;
      const sx = cl * Math.cos(lon), sy = sl, sz = cl * Math.sin(lon);
      const h = sampleLow(u * GW, v * GH);
      const idx = (py * W + px) * 4;

      // 墨点 / 高原的细碎纹理
      const m1 = vnoise3(sx * 7.5 + 1.3, sy * 7.5 + 9.1, sz * 7.5 + 2.8, seed + 91) - 0.5;
      const m2 = vnoise3(sx * 21.0 + 4.1, sy * 21.0 + 0.7, sz * 21.0 + 6.2, seed + 137) - 0.5;
      const polar = smoothstep(1.18, 1.42, Math.abs(lat));

      let r, g, b;
      if (h < seaLevel) {
        const depth = Math.pow(clamp01((seaLevel - h) / spanLow), 0.72);
        const c = rampColor(OCEAN_STOPS, depth);
        // 洋流 / 浅滩的柔和明暗
        const band = Math.sin(lat * 9.0 + m1 * 7.0 + lon * 1.0) * 0.5 + 0.5;
        const k = 1 + m1 * 0.13 + m2 * 0.09 + (band - 0.5) * 0.045;
        r = c[0] * k; g = c[1] * k; b = c[2] * k;
        // 极地海冰
        const iceMix = polar * 0.9;
        r = lerp(r, 233, iceMix); g = lerp(g, 249, iceMix); b = lerp(b, 246, iceMix);
        landAlpha[py * W + px] = 0;
      } else {
        let e = clamp01((h - seaLevel) / spanHigh);
        e = Math.pow(e, 0.82);
        const c = rampColor(LAND_STOPS, e);
        // 嫩叶绿受光面 & 林冠暗部：以高低频噪声调色相
        const tone = 1 + m1 * 0.17 + m2 * 0.12;
        r = c[0] * tone; g = c[1] * (tone + 0.02); b = c[2] * (tone - 0.01);
        if (m1 > 0.13) { r -= 8; g -= 2; b += 6; }
        if (m2 < -0.18) { r += 8; g += 11; b -= 2; }
        // 雪线 / 极冠
        const snow = Math.max(polar, smoothstep(0.9, 0.99, e) * 0.85);
        r = lerp(r, 248, snow); g = lerp(g, 251, snow); b = lerp(b, 243, snow);
        landAlpha[py * W + px] = 255;
      }
      data[idx] = clamp(r, 0, 255);
      data[idx + 1] = clamp(g, 0, 255);
      data[idx + 2] = clamp(b, 0, 255);
      data[idx + 3] = 255;

      if (px % 3 === 0 && py % 3 === 0) {
        const wi = ((py / 3) * MW + px / 3) * 4;
        const wv = h < seaLevel ? 255 : 0;
        waterData[wi] = wv; waterData[wi + 1] = wv; waterData[wi + 2] = wv; waterData[wi + 3] = 255;
      }
    }
  }
  ctx.putImageData(img, 0, 0);

  // ——— 手绘细节：林冠小笔触、河流、湖、沙洲 ———
  const maskCv = makeCanvas(W, H);
  const maskImg = maskCv.ctx.createImageData(W, H);
  for (let i = 0; i < W * H; i++) maskImg.data[i * 4 + 3] = landAlpha[i];
  maskCv.ctx.putImageData(maskImg, 0, 0);

  const det = makeCanvas(W, H);
  const dc = det.ctx;
  const rng = makeRng(seed * 31 + 5);
  const wrapDraw = (x, fn) => {
    // 经向接缝处把同一细节在 x±W 各画一份 → 纹理首尾连续，球面接缝不露线
    fn(x - W);
    fn(x);
    fn(x + W);
  };

  // 林冠点彩（深浅两种绿的小叶簇）
  for (let i = 0; i < 1150; i++) {
    const x = rng() * W, y = rng() * H;
    if (gridAtPx(x, y) < seaLevel + 0.003) continue;
    const rad = 1.2 + rng() * 4.2;
    const light = rng() > 0.46;
    dc.fillStyle = light ? 'rgba(214,246,147,0.20)' : 'rgba(28,116,88,0.20)';
    wrapDraw(x, (xx) => {
      dc.beginPath();
      dc.ellipse(xx, y, rad * 1.7, rad * 0.8, rng() * Math.PI, 0, TAU);
      dc.fill();
    });
  }
  // 河流：从高处顺坡而下，到海为止
  for (let k = 0; k < 20; k++) {
    let x = 60 + rng() * (W - 120), y = 60 + rng() * (H - 120);
    if (gridAtPx(x, y) < seaLevel + 0.045) { k--; continue; }
    const pts = [[x, y]];
    for (let s = 0; s < 90; s++) {
      const e0 = gridAtPx(x, y);
      if (e0 < seaLevel + 0.002) break;
      const dx = gridAtPx(x + 7, y) - gridAtPx(x - 7, y);
      const dy = gridAtPx(x, y + 7) - gridAtPx(x, y - 7);
      const len = Math.hypot(dx, dy) || 1e-5;
      // 沿下坡 + 一点蛇形
      x -= (dx / len) * 5.2 - (rng() - 0.5) * 3.4;
      y -= (dy / len) * 5.2 - (rng() - 0.5) * 3.4;
      // 不把 x 夹回画布：允许河跨过经向接缝，下面在 ±W 处重绘同一条河
      y = clamp(y, 40, H - 40);
      pts.push([x, y]);
    }
    if (pts.length < 10) continue;
    const riverW = 1.4 + rng() * 1.6;
    const strokeRiver = (off) => {
      dc.beginPath();
      pts.forEach(([px, py], i) => (i ? dc.lineTo(px + off, py) : dc.moveTo(px + off, py)));
      dc.lineCap = 'round'; dc.lineJoin = 'round';
      dc.strokeStyle = 'rgba(188,250,236,0.42)';
      dc.lineWidth = riverW;
      dc.stroke();
      dc.strokeStyle = 'rgba(255,255,255,0.20)';
      dc.lineWidth = 0.7;
      dc.stroke();
    };
    strokeRiver(-W); strokeRiver(0); strokeRiver(W);
  }
  // 小湖 & 沙洲
  for (let k = 0; k < 26; k++) {
    const x = rng() * W, y = 80 + rng() * (H - 160);
    if (gridAtPx(x, y) < seaLevel + 0.02) continue;
    const rx = 4 + rng() * 9, ry = rx * (0.4 + rng() * 0.3);
    const rot = rng() * Math.PI;
    for (const off of [-W, 0, W]) {
      dc.save();
      dc.translate(x + off, y); dc.rotate(rot);
      dc.fillStyle = 'rgba(150,242,228,0.65)';
      dc.beginPath(); dc.ellipse(0, 0, rx, ry, 0, 0, TAU); dc.fill();
      dc.fillStyle = 'rgba(255,255,255,0.35)';
      dc.beginPath(); dc.ellipse(-rx * 0.2, -ry * 0.2, rx * 0.45, ry * 0.4, 0, 0, TAU); dc.fill();
      dc.restore();
    }
  }
  // 金色花粉 / 灯点（极少量）
  for (let k = 0; k < 90; k++) {
    const x = rng() * W, y = rng() * H;
    const rr = 0.8 + rng() * 1.3;
    const al = 0.25 + rng() * 0.35;
    dc.fillStyle = `rgba(255,236,168,${al})`;
    for (const off of [-W, 0, W]) { dc.beginPath(); dc.arc(x + off, y, rr, 0, TAU); dc.fill(); }
  }

  // 细节只在陆地上显影
  dc.globalCompositeOperation = 'destination-in';
  dc.drawImage(maskCv.canvas, 0, 0);
  dc.globalCompositeOperation = 'source-over';
  ctx.drawImage(det.canvas, 0, 0);

  // 海面轻笔触：极淡的白色洋流弧线（只画在海上）
  const seaLayer = makeCanvas(W, H);
  const sc = seaLayer.ctx;
  for (let k = 0; k < 46; k++) {
    const x = rng() * W, y = 60 + rng() * (H - 120);
    if (gridAtPx(x, y) > seaLevel - 0.012) continue;
    const len = 28 + rng() * 150;
    const curl = (rng() - 0.5) * 32;
    const alpha = 0.05 + rng() * 0.11, lw = 1 + rng() * 2.6;
    for (const off of [-W, 0, W]) {
      sc.beginPath();
      sc.moveTo(x + off, y);
      sc.quadraticCurveTo(x + off + len * 0.5, y + curl, x + off + len, y + curl * 0.2);
      sc.strokeStyle = `rgba(238,255,250,${alpha})`;
      sc.lineWidth = lw;
      sc.lineCap = 'round';
      sc.stroke();
    }
  }
  // 反选：只在海洋保留
  const oceanMaskCv = makeCanvas(W, H);
  const om = oceanMaskCv.ctx.createImageData(W, H);
  for (let i = 0; i < W * H; i++) {
    const a = 255 - landAlpha[i];
    om.data[i * 4] = 255; om.data[i * 4 + 1] = 255; om.data[i * 4 + 2] = 255; om.data[i * 4 + 3] = a;
  }
  oceanMaskCv.ctx.putImageData(om, 0, 0);
  sc.globalCompositeOperation = 'destination-in';
  sc.drawImage(oceanMaskCv.canvas, 0, 0);
  sc.globalCompositeOperation = 'source-over';
  ctx.drawImage(seaLayer.canvas, 0, 0);

  // 海陆遮罩（小图）+ 主图纹理
  const waterCv = makeCanvas(MW, MH);
  const wImg = new ImageData(waterData, MW, MH);
  waterCv.ctx.putImageData(wImg, 0, 0);
  return { canvas, waterCanvas: waterCv.canvas };
}

/**
 * 星球云带：拉长的 fbm + 纬度带 → 柔白涡卷；只保留 ALPHA（着色器里按日光染色）。
 */
export function buildPlanetClouds(seed = 73) {
  const W = 1024, H = 512;
  const GW = 384, GH = 192;
  const agrid = new Float32Array((GW + 1) * (GH + 1));
  for (let j = 0; j <= GH; j++) {
    const lat = (0.5 - j / GH) * Math.PI;
    const cl = Math.cos(lat), sl = Math.sin(lat);
    for (let i = 0; i <= GW; i++) {
      const lon = (i / GW) * TAU;
      const x = cl * Math.cos(lon), y = sl, z = cl * Math.sin(lon);
      const wx = fbm3(x * 1.6 + 2.1, y * 2.8 + 7.3, z * 1.6 + 4.5, 2, seed + 2) - 0.5;
      const wy = fbm3(x * 1.6 + 5.6, y * 2.8 + 1.9, z * 1.6 + 8.2, 2, seed + 5) - 0.5;
      const wz = fbm3(x * 1.6 + 7.7, y * 2.8 + 3.4, z * 1.6 + 0.6, 2, seed + 8) - 0.5;
      let f = fbm3(
        x * 2.05 + wx * 1.5 + 3.3, y * 3.9 + wy * 1.9 + 8.8, z * 2.05 + wz * 1.5 + 1.2,
        5, seed + 13, 2.02, 0.55,
      );
      // 云带：沿纬线卷起，形成柔亮弧带
      f += 0.085 * Math.sin(lat * 6.2 + f * 12.0 + lon * 1.35) * (0.55 + 0.45 * Math.cos(lat));
      let a = smoothstep(0.515, 0.64, f);
      a *= 0.55 + 0.45 * smoothstep(0.54, 0.7, f);
      agrid[j * (GW + 1) + i] = a;
    }
  }
  const { canvas, ctx } = makeCanvas(W, H);
  const img = ctx.createImageData(W, H);
  const d = img.data;
  for (let py = 0; py < H; py++) {
    const fy = ((py + 0.5) / H) * GH - 0.5;
    const y0 = clamp(Math.floor(fy), 0, GH - 1), ty = clamp01(fy - y0);
    for (let px = 0; px < W; px++) {
      const fx = ((px + 0.5) / W) * GW;
      const x0 = Math.floor(fx) % GW, x1 = (x0 + 1) % GW, tx = fx - Math.floor(fx);
      const a0 = lerp(agrid[y0 * (GW + 1) + x0], agrid[y0 * (GW + 1) + x1], tx);
      const a1 = lerp(agrid[(y0 + 1) * (GW + 1) + x0], agrid[(y0 + 1) * (GW + 1) + x1], tx);
      const a = clamp01(lerp(a0, a1, ty));
      const i = (py * W + px) * 4;
      d[i] = 255; d[i + 1] = 253; d[i + 2] = 247; d[i + 3] = Math.round(a * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  // 几缕手绘卷云丝（提升「手绘」感）
  const rng = makeRng(seed + 999);
  ctx.globalCompositeOperation = 'source-over';
  for (let k = 0; k < 16; k++) {
    const x = rng() * W, y = H * (0.2 + rng() * 0.6);
    const len = 80 + rng() * 150;
    const c1y = y - 14 - rng() * 18, c2y = y + 12 + rng() * 16;
    const lw = 5 + rng() * 10;
    ctx.strokeStyle = 'rgba(255,255,252,0.55)';
    ctx.lineWidth = lw;
    ctx.lineCap = 'round';
    ctx.filter = 'blur(4px)';
    // 经向接缝：同一笔在 x±W 各画一份，云层环绕无缝
    for (const off of [-W, 0, W]) {
      ctx.beginPath();
      ctx.moveTo(x + off, y);
      ctx.bezierCurveTo(x + off + len * 0.3, c1y, x + off + len * 0.6, c2y, x + off + len, y - 2);
      ctx.stroke();
    }
    ctx.filter = 'none';
  }
  return canvas;
}

/** 淡金色「字环」：卷轴式的字、弧线、细点，绕星球一圈。 */
function buildGlyphRingCanvas() {
  const W = 2048, H = 176;
  const { canvas, ctx } = makeCanvas(W, H);
  // 柔金底带（外沿在上：v=1 是画布顶部）
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, 'rgba(255,232,168,0)');
  bg.addColorStop(0.2, 'rgba(255,226,156,0.10)');
  bg.addColorStop(0.5, 'rgba(250,232,182,0.20)');
  bg.addColorStop(0.8, 'rgba(255,226,156,0.08)');
  bg.addColorStop(1, 'rgba(255,232,168,0)');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const goldLight = '#ffe6a6', goldMid = '#eab359', goldDeep = '#c88b32';
  // 细金线（上、下沿）
  const line = (y, alpha, lw) => {
    ctx.strokeStyle = `rgba(255,236,186,${alpha})`;
    ctx.lineWidth = lw;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
  };
  line(34, 0.62, 2); line(40, 0.22, 5);
  line(142, 0.62, 2); line(136, 0.22, 5);
  // 点线
  for (let x = 8; x < W; x += 22) {
    ctx.fillStyle = 'rgba(255,240,198,0.55)';
    ctx.beginPath(); ctx.arc(x, 58, 1.7, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(x, 118, 1.7, 0, TAU); ctx.fill();
  }

  // 字：万卷潮生 · 听风读海 · 一页一舟 · 心灯长明（重复两圈）
  const phrase = '万卷潮生·听风读海·一页一舟·心灯长明·';
  const chars = Array.from(phrase + phrase);
  const slot = W / chars.length;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const x = (i + 0.5) * slot;
    const isDot = ch === '·';
    if (isDot) {
      ctx.fillStyle = 'rgba(255,238,190,0.85)';
      ctx.beginPath(); ctx.arc(x, 92, 3.6, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(255,244,214,0.45)';
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(x, 92, 8.5, 0, TAU); ctx.stroke();
      continue;
    }
    const size = 49 + (i % 5 === 0 ? 3 : 0);
    ctx.font = `600 ${size}px "Songti SC", "STSong", "Noto Serif CJK SC", "Source Han Serif SC", serif`;
    ctx.fillStyle = i % 3 === 0 ? goldLight : i % 3 === 1 ? goldMid : goldDeep;
    ctx.save();
    ctx.shadowColor = 'rgba(96,74,24,0.55)';
    ctx.shadowBlur = 5;
    ctx.fillText(ch, x, 91 + (i % 2 ? 1 : -1));
    ctx.restore();
    ctx.fillStyle = 'rgba(255,248,224,0.45)';
    ctx.fillText(ch, x, 90.2);
  }
  // 散点星屑
  const rng = makeRng(912);
  for (let i = 0; i < 110; i++) {
    const x = rng() * W, y = 20 + rng() * (H - 40);
    ctx.fillStyle = `rgba(255,243,206,${0.25 + rng() * 0.5})`;
    ctx.beginPath(); ctx.arc(x, y, 0.8 + rng() * 1.8, 0, TAU); ctx.fill();
  }
  // 四芒小星
  for (let i = 0; i < 14; i++) {
    const x = rng() * W, y = 30 + rng() * (H - 60);
    const s = 4 + rng() * 5;
    ctx.strokeStyle = 'rgba(255,245,214,0.75)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x - s, y); ctx.lineTo(x + s, y); ctx.moveTo(x, y - s); ctx.lineTo(x, y + s);
    ctx.stroke();
  }
  return canvas;
}

/** 砚月：暖象牙色的月面，软青灰环形山与淡金月海。 */
function buildMoonCanvas() {
  const W = 512, H = 256;
  const { canvas, ctx } = makeCanvas(W, H);
  const base = ctx.createLinearGradient(0, 0, 0, H);
  base.addColorStop(0, '#fff7e2');
  base.addColorStop(0.5, '#f7ebc9');
  base.addColorStop(1, '#e9ddba');
  ctx.fillStyle = base; ctx.fillRect(0, 0, W, H);
  const rng = makeRng(304);
  // 月海
  for (let i = 0; i < 12; i++) {
    const x = rng() * W, y = 40 + rng() * (H - 80);
    const rx = 26 + rng() * 48, ry = rx * (0.45 + rng() * 0.35);
    const g = ctx.createRadialGradient(x, y, 0, x, y, rx);
    g.addColorStop(0, 'rgba(203,205,178,0.52)');
    g.addColorStop(0.7, 'rgba(203,205,178,0.24)');
    g.addColorStop(1, 'rgba(203,205,178,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rng() * 3, 0, TAU); ctx.fill();
  }
  // 环形山
  for (let i = 0; i < 26; i++) {
    const x = rng() * W, y = 30 + rng() * (H - 60);
    const r = 4 + rng() * 15;
    const g = ctx.createRadialGradient(x - r * 0.25, y - r * 0.3, 0, x, y, r);
    g.addColorStop(0, 'rgba(255,252,238,0.85)');
    g.addColorStop(0.55, 'rgba(236,224,194,0.5)');
    g.addColorStop(0.8, 'rgba(176,164,140,0.55)');
    g.addColorStop(1, 'rgba(190,178,150,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(255,250,231,0.55)';
    ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(x - 0.8, y - 0.8, r * 0.82, Math.PI * 1.05, Math.PI * 1.85); ctx.stroke();
  }
  // 金尘
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = `rgba(255,236,186,${0.2 + rng() * 0.3})`;
    ctx.beginPath(); ctx.arc(rng() * W, rng() * H, 0.8 + rng() * 1.2, 0, TAU); ctx.fill();
  }
  return canvas;
}

/* ============================================================================
 * 5. 天空：全屏 GLSL 渐变 + 晨光 + 柔光晕
 * ========================================================================== */

const SKY_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 1.0, 1.0);
  }
`;

const SKY_FRAG = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform float uTime;
  uniform float uAspect;
  uniform vec2 uLook;
  uniform vec2 uSun;
  uniform vec3 uTopL;
  uniform vec3 uTopR;
  uniform vec3 uBottom;
  uniform vec3 uMint;
  uniform vec3 uWarm;
  uniform float uRayAmt;
  uniform float uRainbowAmt;

  float hash21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }

  void main() {
    vec2 p = vUv + uLook * vec2(0.016, 0.010);
    float diag = clamp(p.x * 0.82 + (1.0 - p.y) * 0.42 - 0.12, 0.0, 1.0);
    vec3 col = mix(uTopL, uTopR, smoothstep(0.05, 0.95, diag));
    col = mix(col, uBottom, smoothstep(0.70, 0.0, p.y) * 0.95);
    vec2 md = (p - vec2(0.56, 0.46)) * vec2(uAspect, 1.0);
    col = mix(col, uMint, exp(-dot(md, md) * 3.0) * 0.36);
    vec2 sd = (p - uSun) * vec2(uAspect, 1.0);
    float sr = length(sd);
    col = mix(col, uWarm, smoothstep(0.50, 0.0, sr) * 0.72);
    col += uWarm * exp(-sr * 14.0) * 0.22;
    // Aero 柔光圆环（很淡）
    col += uWarm * smoothstep(0.006, 0.0, abs(sr - 0.215)) * 0.03;
    col += uWarm * smoothstep(0.004, 0.0, abs(sr - 0.305)) * 0.014;
    // 晨光光束：从太阳斜斜洒下的柔金光芒
    float ang = atan(sd.y, sd.x);
    float rays = pow(max(0.0, sin(ang * 4.0 + 0.7 + uTime * 0.02)), 5.0);
    rays += 0.45 * pow(max(0.0, sin(ang * 7.0 - 1.2 - uTime * 0.012)), 9.0);
    rays += 0.25 * pow(max(0.0, sin(ang * 11.0 + 2.1)), 14.0);
    col += uWarm * rays * smoothstep(0.55, 0.10, sr) * 0.075 * uRayAmt;
    // 淡彩日晕：Aero 的小虹环
    float hr = smoothstep(0.36, 0.40, sr) * (1.0 - smoothstep(0.40, 0.445, sr));
    float ht = clamp((sr - 0.36) / 0.085, 0.0, 1.0);
    vec3 rb = mix(vec3(1.0, 0.74, 0.74), vec3(1.0, 0.93, 0.64), smoothstep(0.0, 0.33, ht));
    rb = mix(rb, vec3(0.64, 0.95, 0.83), smoothstep(0.33, 0.66, ht));
    rb = mix(rb, vec3(0.68, 0.84, 1.0), smoothstep(0.66, 1.0, ht));
    col = mix(col, rb, hr * 0.15 * uRainbowAmt);
    // 极轻的呼吸
    col += 0.006 * sin(p.x * 7.0 + uTime * 0.12 + p.y * 5.0);
    // 抖动，防色带
    float n = hash21(gl_FragCoord.xy + fract(uTime) * 17.0);
    col += (n - 0.5) * 0.010;
    gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
  }
`;

function createSky(ctx) {
  const uniforms = {
    uTime: { value: 0 },
    uAspect: { value: 1.6 },
    uLook: { value: new THREE.Vector2(0, 0) },
    uSun: { value: new THREE.Vector2(0.27, 0.8) },
    uTopL: { value: hexToVec3(PALETTE.skyTopLeft) },
    uTopR: { value: hexToVec3(PALETTE.skyTopRight) },
    uBottom: { value: hexToVec3(PALETTE.skyBottom) },
    uMint: { value: hexToVec3(PALETTE.skyMint) },
    uWarm: { value: hexToVec3(PALETTE.skyWarm) },
    uRayAmt: { value: 1 },
    uRainbowAmt: { value: 1 },
  };
  const material = new THREE.ShaderMaterial({
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    uniforms,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1000;
  mesh.name = 'sky';
  return { mesh, uniforms, material };
}

/* ============================================================================
 * 6. 栖澜星球系统：地表 shader / 大气 / 光晕 / 字环 / 砚月
 * ========================================================================== */

/** 所有球面 shader 共用：法线与视线放到观察空间，日光方向也用观察空间常量。 */
const SPHERE_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vN;
  varying vec3 vV;
  void main() {
    vUv = uv;
    vN = normalize(normalMatrix * normal);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vV = -mv.xyz;
    gl_Position = projectionMatrix * mv;
  }
`;

const PLANET_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D uDay;
  uniform sampler2D uCloud;
  uniform sampler2D uWater;
  uniform vec3 uSun;
  uniform float uCloudShift;
  uniform float uExposure;
  varying vec2 vUv;
  varying vec3 vN;
  varying vec3 vV;

  void main() {
    vec3 N = normalize(vN);
    vec3 V = normalize(vV);
    vec3 L = normalize(uSun);
    float ndl = dot(N, L);
    float day = smoothstep(-0.24, 0.62, ndl);

    vec3 base = texture2D(uDay, vUv).rgb;
    float water = texture2D(uWater, vUv).r;

    // 晨光把向光面染暖；背光面留一层通透的湖蓝
    vec3 shade = mix(vec3(0.47, 0.67, 0.82), vec3(0.99, 0.975, 0.91), day);
    vec3 col = base * shade;

    // 晨昏线的暖金过渡
    float term = smoothstep(-0.30, 0.03, ndl) * (1.0 - smoothstep(0.03, 0.40, ndl));
    col += vec3(1.0, 0.60, 0.27) * term * 0.20;

    // 海面柔亮高光
    vec3 H = normalize(L + V);
    float spec = pow(max(dot(N, H), 0.0), 46.0);
    col += vec3(1.0, 0.95, 0.80) * spec * water * 0.34;
    float spec2 = pow(max(dot(N, H), 0.0), 9.0);
    col += vec3(0.86, 0.97, 1.0) * spec2 * water * 0.07;

    // 云带与地表同球面自转；uCloudShift 只是相对地表的极慢漂移。
    // 不再用 fract()：避免 uv 跨越 1→0 时导数突变造成经向 mip 缝。
    vec2 cuv = vec2(vUv.x + uCloudShift, vUv.y);
    float ca = texture2D(uCloud, cuv).a;
    vec3 cloudLit = mix(vec3(0.66, 0.81, 0.92), vec3(1.0, 0.985, 0.94), smoothstep(-0.18, 0.55, ndl));
    col = mix(col, cloudLit * (0.94 + 0.10 * day), ca * 0.84);

    // 大气边光：向光侧暖金，背光侧湖蓝
    float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);
    float rimSun = smoothstep(-0.38, 0.72, ndl);
    vec3 rimCol = mix(vec3(0.42, 0.85, 1.0), vec3(1.0, 0.92, 0.68), rimSun * 0.80);
    col += rimCol * fres * (0.16 + 0.62 * rimSun);

    gl_FragColor = vec4(clamp(col * uExposure, 0.0, 1.0), 1.0);
  }
`;

const ATMO_FRAG = /* glsl */ `
  precision highp float;
  uniform vec3 uSun;
  varying vec3 vN;
  varying vec3 vV;
  void main() {
    vec3 N = normalize(vN);
    vec3 V = normalize(vV);
    float f = pow(1.0 - max(dot(N, V), 0.0), 2.5);
    float sun = smoothstep(-0.55, 0.80, dot(N, normalize(uSun)));
    vec3 c = mix(vec3(0.36, 0.80, 1.0), vec3(1.0, 0.90, 0.68), sun * 0.82);
    gl_FragColor = vec4(c, f * (0.15 + 0.52 * sun));
  }
`;

const MOON_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D uMap;
  uniform vec3 uSun;
  varying vec2 vUv;
  varying vec3 vN;
  varying vec3 vV;
  void main() {
    vec3 N = normalize(vN);
    float ndl = dot(N, normalize(uSun));
    float day = smoothstep(-0.32, 0.62, ndl);
    vec3 base = texture2D(uMap, vUv).rgb;
    vec3 col = mix(base * vec3(0.56, 0.70, 0.82), base * vec3(1.05, 1.02, 0.95), day);
    float fres = pow(1.0 - max(dot(N, normalize(vV)), 0.0), 2.2);
    col += vec3(1.0, 0.94, 0.78) * fres * 0.35;
    gl_FragColor = vec4(col, 1.0);
  }
`;

/** 字环几何：XY 平面上的环带，u 沿圆周、v 沿径向（0 内 → 1 外）。 */
function makeRingGeometry(inner, outer, segments = 200) {
  const rows = 3;
  const pos = [], uvs = [], index = [];
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * TAU;
    const ca = Math.cos(a), sa = Math.sin(a);
    for (let j = 0; j < rows; j++) {
      const r = lerp(inner, outer, j / (rows - 1));
      pos.push(ca * r, sa * r, 0);
      uvs.push(i / segments, j / (rows - 1));
    }
  }
  for (let i = 0; i < segments; i++) {
    for (let j = 0; j < rows - 1; j++) {
      const a = i * rows + j, b = a + rows;
      index.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(index);
  return geo;
}

/** 砚月与字环的初始方位（局部像素，以星球心为原点）。 */
const MOON_X = 236;
const MOON_Y = 176;
const MOON_RADIUS = 25;
const SPIN0 = -2.325;      // 让纹理中段的大陆朝向观众
const SPIN_RATE = 0.013;   // rad/s，缓慢自转

const SUN_DIRECTION = [-0.58, 0.52, 0.62];
const planetSunDir = new THREE.Vector3(...SUN_DIRECTION).normalize();

function createPlanetSystem(ctx) {
  const R = PLANET_R;
  const root = new THREE.Group();
  root.name = 'qilan-planet';

  // 太阳方向（观察空间）：左上前方 → 星球左上受光、右下落入晨昏线
  const sunDir = planetSunDir.clone();

  // ——— 大光晕（在星球背后）
  const haloTex = makeTex(ctx, radialGlowCanvas(512, [
    [0, 'rgba(196,250,246,0.40)'],
    [0.34, 'rgba(176,244,242,0.22)'],
    [0.64, 'rgba(160,238,240,0.06)'],
    [1, 'rgba(150,232,238,0)'],
  ]), { srgb: true, wrapS: THREE.ClampToEdgeWrapping });
  const haloMat = new THREE.SpriteMaterial({
    map: haloTex, transparent: true, opacity: 0.82, depthWrite: false, depthTest: true,
    blending: THREE.AdditiveBlending, toneMapped: false,
  });
  haloMat.userData.noMoodTint = true;
  const halo = new THREE.Sprite(haloMat);
  halo.scale.set(R * 3.05, R * 3.05, 1);
  halo.position.set(0, 0, -90);
  root.add(halo);

  // ——— 轴倾组：球体、云、大气壳
  const tilt = new THREE.Group();
  tilt.rotation.set(0.08, 0, -0.22);
  root.add(tilt);

  const spin = new THREE.Group();
  spin.rotation.y = SPIN0;
  tilt.add(spin);

  // 地表纹理
  const surface = buildPlanetSurface(19);
  const dayTex = makeTex(ctx, surface.canvas, { srgb: false, wrapS: THREE.RepeatWrapping });
  const waterTex = makeTex(ctx, surface.waterCanvas, { srgb: false, wrapS: THREE.RepeatWrapping, anisotropy: 2 });
  const cloudTex = makeTex(ctx, buildPlanetClouds(73), { srgb: false, wrapS: THREE.RepeatWrapping });

  const planetMat = new THREE.ShaderMaterial({
    vertexShader: SPHERE_VERT,
    fragmentShader: PLANET_FRAG,
    uniforms: {
      uDay: { value: dayTex },
      uCloud: { value: cloudTex },
      uWater: { value: waterTex },
      uSun: { value: sunDir.clone() },
      uCloudShift: { value: 0 },
      uExposure: { value: 0.95 },
    },
    toneMapped: false,
  });
  const sphereGeo = new THREE.SphereGeometry(R, 96, 64);
  const planetMesh = new THREE.Mesh(sphereGeo, planetMat);
  planetMesh.frustumCulled = false;
  spin.add(planetMesh);

  // 大气壳（加色边光）
  const atmoMat = new THREE.ShaderMaterial({
    vertexShader: SPHERE_VERT,
    fragmentShader: ATMO_FRAG,
    uniforms: { uSun: { value: sunDir.clone() } },
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.FrontSide,
    toneMapped: false,
  });
  const atmoMesh = new THREE.Mesh(new THREE.SphereGeometry(R * 1.036, 64, 44), atmoMat);
  atmoMesh.frustumCulled = false;
  tilt.add(atmoMesh);

  // 受光侧的一团暖金晨光（压在球缘上，让轮廊更亮）
  const warmTex = makeTex(ctx, radialGlowCanvas(256, [
    [0, 'rgba(255,246,214,0.95)'],
    [0.35, 'rgba(255,239,190,0.55)'],
    [0.7, 'rgba(255,229,170,0.16)'],
    [1, 'rgba(255,225,165,0)'],
  ]), { srgb: true, wrapS: THREE.ClampToEdgeWrapping });
  const warmMat = new THREE.SpriteMaterial({
    map: warmTex, transparent: true, opacity: 0.34, depthWrite: false,
    blending: THREE.AdditiveBlending, toneMapped: false,
  });
  warmMat.userData.noMoodTint = true;
  const warmGlow = new THREE.Sprite(warmMat);
  warmGlow.scale.set(R * 1.35, R * 1.35, 1);
  warmGlow.position.set(-R * 0.64, R * 0.52, 20);
  root.add(warmGlow);

  // ——— 字环：倾斜的淡金轨道
  const ringTex = makeTex(ctx, buildGlyphRingCanvas(), { srgb: true, wrapS: THREE.RepeatWrapping });
  const ringPlane = new THREE.Group();
  const ringTilt = new THREE.Group();
  ringTilt.rotation.x = -1.06;
  ringTilt.rotation.z = -0.30;
  ringTilt.add(ringPlane);
  root.add(ringTilt);

  const ringGeo = makeRingGeometry(R * RING_INNER, R * RING_OUTER, 220);
  const ringMat = new THREE.MeshBasicMaterial({
    map: ringTex, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, opacity: 0.96,
  });
  const ringMesh = new THREE.Mesh(ringGeo, ringMat);
  ringMesh.frustumCulled = false;
  ringPlane.add(ringMesh);

  // 字环的柔金辉光（更宽的加色环带）
  const ringGlowTex = makeTex(ctx, radialGlowCanvas(256, [
    [0, 'rgba(255,236,178,0)'],
    [0.4, 'rgba(255,232,170,0.42)'],
    [0.5, 'rgba(255,240,196,0.58)'],
    [0.62, 'rgba(255,232,170,0.38)'],
    [1, 'rgba(255,232,170,0)'],
  ]), { srgb: true, wrapS: THREE.ClampToEdgeWrapping });
  // 用一个薄薄的环形面片承载柔光（使用环带贴图的 alpha 分布较难，这里用 RingGeometry + 透明放射渐变近似）
  const glowBand = new THREE.Mesh(
    new THREE.RingGeometry(R * (RING_INNER - 0.06), R * (RING_OUTER + 0.08), 180, 1),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color('#ffe2a2'), transparent: true, opacity: 0.032, depthWrite: false,
      side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false,
    }),
  );
  glowBand.frustumCulled = false;
  ringPlane.add(glowBand);

  // ——— 砚月
  const moonRoot = new THREE.Group();
  root.add(moonRoot);
  const moonTex = makeTex(ctx, buildMoonCanvas(), { srgb: false, wrapS: THREE.RepeatWrapping });
  const moonMat = new THREE.ShaderMaterial({
    vertexShader: SPHERE_VERT,
    fragmentShader: MOON_FRAG,
    uniforms: { uMap: { value: moonTex }, uSun: { value: sunDir.clone() } },
    toneMapped: false,
  });
  const moonMesh = new THREE.Mesh(new THREE.SphereGeometry(MOON_RADIUS, 40, 28), moonMat);
  moonMesh.frustumCulled = false;
  moonMesh.rotation.y = 0.7;
  moonRoot.add(moonMesh);
  const moonGlowTex = makeTex(ctx, radialGlowCanvas(128, [
    [0, 'rgba(255,247,214,0.85)'],
    [0.4, 'rgba(255,240,190,0.36)'],
    [1, 'rgba(255,236,180,0)'],
  ]), { srgb: true, wrapS: THREE.ClampToEdgeWrapping });
  const moonGlowMat = new THREE.SpriteMaterial({
    map: moonGlowTex, transparent: true, opacity: 0.9, depthWrite: false,
    blending: THREE.AdditiveBlending, toneMapped: false,
  });
  moonGlowMat.userData.noMoodTint = true;
  const moonGlow = new THREE.Sprite(moonGlowMat);
  moonGlow.scale.set(150, 150, 1);
  moonGlow.position.set(0, 0, -12);
  moonRoot.add(moonGlow);

  // 小星屑（围绕字环与月亮，极淡）
  const starCount = 20;
  const starGeo = new THREE.BufferGeometry();
  const starPos = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const a = (i / starCount) * TAU + 0.4;
    const rr = R * (1.46 + 0.1 * Math.sin(i * 2.7));
    starPos[i * 3] = Math.cos(a) * rr;
    starPos[i * 3 + 1] = Math.sin(a) * rr * 0.48 + 41;
    starPos[i * 3 + 2] = 30;
  }
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const starTex = makeTex(ctx, radialGlowCanvas(32, [
    [0, 'rgba(255,250,226,1)'], [0.4, 'rgba(255,244,202,0.6)'], [1, 'rgba(255,240,190,0)'],
  ]), { srgb: true, wrapS: THREE.ClampToEdgeWrapping });
  const starsMat = new THREE.PointsMaterial({
    map: starTex, size: 0.17, sizeAttenuation: true, transparent: true, opacity: 0.7,
    depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
  });
  starsMat.userData.noMoodTint = true;
  const stars = new THREE.Points(starGeo, starsMat);
  stars.frustumCulled = false;
  root.add(stars);

  /**
   * @param {number} t 场景时间
   * @param {number} dt 本帧秒数（reducedMotion / 静态帧传 0）
   * @param {{angle:number,inertia:number,cloudDrift:number,dragging:boolean}} spinState
   *   星球自转由 main 的指针逻辑驱动；云层贴图在同一球面上，随 spin 一起转，
   *   uCloudShift 只承载「相对地表的极慢漂移」——不再是旧的独立快漂。
   */
  function update(t, dt, spinState) {
    const st = spinState || { angle: SPIN0, inertia: 0, cloudDrift: 0, dragging: false };
    if (!st.dragging) {
      st.angle += (SPIN_RATE + st.inertia) * dt;
      st.inertia *= Math.exp(-dt * SPIN_INERTIA_DAMP);
      if (Math.abs(st.inertia) < 0.0015) st.inertia = 0;
    }
    if (dt > 0) st.cloudDrift = (st.cloudDrift + CLOUD_DRIFT_RATE * dt) % 1;
    spin.rotation.y = st.angle;
    planetMat.uniforms.uCloudShift.value = st.cloudDrift;
    ringPlane.rotation.z = t * 0.011;
    moonRoot.position.set(
      MOON_X + Math.sin(t * 0.13) * 5.2,
      MOON_Y + Math.cos(t * 0.11 + 0.4) * 4.2,
      18 + Math.sin(t * 0.09) * 8,
    );
    moonMesh.rotation.y = 0.7 + t * 0.012;
    haloMat.opacity = 0.82 + Math.sin(t * 0.35) * 0.03;
  }

  return { root, tilt, ringTilt, ringPlane, halo, warmGlow, moonRoot, planetMat, atmoMat, moonMat, sunDir, update };
}

/* ============================================================================
 * 6.5 万卷岛：台地 / 岩体 / 植被 / 建筑纹理（全部 Canvas 2D 手绘）
 * ========================================================================== */

/** 闭合/开放曲线的中点二次插值，用来画柔软的手绘轮廓。 */
function traceSmoothPath(ctx, pts, closed = false) {
  if (!pts.length) return;
  ctx.beginPath();
  if (closed) {
    const n = pts.length;
    const m0 = [(pts[n - 1][0] + pts[0][0]) / 2, (pts[n - 1][1] + pts[0][1]) / 2];
    ctx.moveTo(m0[0], m0[1]);
    for (let i = 0; i < n; i++) {
      const p = pts[i], q = pts[(i + 1) % n];
      ctx.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
    }
    ctx.closePath();
  } else {
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length - 1; i++) {
      const p = pts[i], q = pts[i + 1];
      ctx.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last[0], last[1]);
  }
}

/** 万卷岛台地（1024×368）：草地、石径、广场、池塘、花与阴影。原点 = 台地中心。 */
function buildIslandTopCanvas() {
  const W = 1024, H = 368;
  const { canvas, ctx } = makeCanvas(W, H);
  const X0 = -266, X1 = 270, YT = 104, YB = -88;
  const sx = W / (X1 - X0), sy = H / (YT - YB);
  const tx = (x) => (x - X0) * sx, ty = (y) => (YT - y) * sy;
  const rng = makeRng(4471);
  const E = { cx: 0, cy: -8, rx: 252, ry: 54 };

  ctx.save();
  ctx.beginPath();
  ctx.ellipse(tx(E.cx), ty(E.cy), E.rx * sx, E.ry * sy, 0, 0, TAU);
  ctx.clip();

  // 草地基色：左上受光偏嫩黄绿，右下临水偏湖绿
  const g = ctx.createLinearGradient(tx(-250), ty(60), tx(250), ty(-70));
  g.addColorStop(0, '#d9f3a2');
  g.addColorStop(0.35, '#9fe18b');
  g.addColorStop(0.68, '#63c583');
  g.addColorStop(1, '#2f9d8a');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // 大块明暗斑（草坪的起伏）
  const patches = [
    [-150, 26, 150, 40, 'rgba(240,250,170,0.38)'],
    [20, 8, 120, 34, 'rgba(224,246,154,0.30)'],
    [150, 22, 110, 30, 'rgba(210,246,168,0.24)'],
    [200, -30, 100, 34, 'rgba(34,132,120,0.24)'],
    [-20, -44, 130, 24, 'rgba(38,138,112,0.26)'],
    [-210, -20, 80, 30, 'rgba(40,142,116,0.22)'],
    [90, -36, 90, 20, 'rgba(40,140,112,0.22)'],
  ];
  for (const [x, y, rx, ry, col] of patches) {
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.ellipse(tx(x), ty(y), rx * sx, ry * sy, 0, 0, TAU); ctx.fill();
  }
  // 细碎草纹
  for (let i = 0; i < 900; i++) {
    const x = -255 + rng() * 510, y = -62 + rng() * 106;
    const yy = y;
    const ax = tx(x), ay = ty(yy);
    if (((ax - tx(E.cx)) ** 2) / (E.rx * sx) ** 2 + ((ay - ty(E.cy)) ** 2) / (E.ry * sy) ** 2 > 0.98) continue;
    const light = rng() > 0.5;
    ctx.strokeStyle = light ? `rgba(232,250,170,${0.18 + rng() * 0.22})` : `rgba(38,120,92,${0.14 + rng() * 0.22})`;
    ctx.lineWidth = 1 + rng() * 1.4;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.quadraticCurveTo(ax + (rng() - 0.5) * 5, ay - 4 - rng() * 5, ax + (rng() - 0.5) * 8, ay - 7 - rng() * 6);
    ctx.stroke();
  }

  // ——— 石径：几条奶油色小路在台地上交织
  const pathStroke = (pts, w, alpha = 1) => {
    const p2 = pts.map(([x, y]) => [tx(x), ty(y)]);
    ctx.save();
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    // 阴影
    traceSmoothPath(ctx, p2.map(([x, y]) => [x, y + 5]), false);
    ctx.strokeStyle = `rgba(24,92,80,${0.24 * alpha})`;
    ctx.lineWidth = w * sx + 6; ctx.stroke();
    // 路面
    traceSmoothPath(ctx, p2, false);
    ctx.strokeStyle = '#f8efce'; ctx.lineWidth = w * sx; ctx.stroke();
    ctx.strokeStyle = 'rgba(255,251,232,0.7)'; ctx.lineWidth = w * sx * 0.42; ctx.stroke();
    ctx.strokeStyle = 'rgba(212,190,138,0.55)'; ctx.lineWidth = 1.6;
    ctx.setLineDash([2, 13]); ctx.stroke(); ctx.setLineDash([]);
    ctx.restore();
  };
  pathStroke([[-262, -22], [-206, -10], [-152, 2], [-112, 10]], 13);
  pathStroke([[-104, 12], [-58, 16], [-6, 20], [40, 24]], 12);
  pathStroke([[-64, 16], [-68, -4], [-72, -24], [-70, -46]], 11);
  pathStroke([[2, 18], [62, 16], [124, 18], [176, 24]], 10);
  pathStroke([[96, 16], [112, -6], [124, -22]], 8);
  pathStroke([[-150, 4], [-160, -22], [-172, -42]], 7);
  pathStroke([[-2, 20], [-24, 8], [-48, 6]], 8);

  // 穹顶前的小广场（圆与环）
  {
    const cx = tx(-62), cy = ty(6), rx = 64 * sx, ry = 20 * sy;
    ctx.fillStyle = '#f9f0cf';
    ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(255,253,234,0.8)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(cx, cy, rx - 4, ry - 2, 0, 0, TAU); ctx.stroke();
    ctx.strokeStyle = '#d7bd84'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.ellipse(cx, cy, rx * 0.86, ry * 0.82, 0, 0, TAU); ctx.stroke();
    ctx.strokeStyle = 'rgba(78,168,142,0.75)'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.ellipse(cx, cy, rx * 0.55, ry * 0.55, 0, 0, TAU); ctx.stroke();
    // 放射小石片
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * TAU;
      ctx.strokeStyle = 'rgba(196,168,110,0.7)'; ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * rx * 0.58, cy + Math.sin(a) * ry * 0.58);
      ctx.lineTo(cx + Math.cos(a) * rx * 0.83, cy + Math.sin(a) * ry * 0.83);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(244,214,140,0.95)';
    ctx.beginPath(); ctx.ellipse(cx, cy, rx * 0.13, ry * 0.32, 0, 0, TAU); ctx.fill();
  }

  // 拱廊前的半圆台阶
  {
    const cx = tx(-70), cy = ty(-44), rx = 82 * sx, ry = 12 * sy;
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = ['#f2e6c2', '#f8efd2', '#fbf4dc'][i];
      ctx.strokeStyle = 'rgba(170,142,92,0.55)'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.ellipse(cx, cy + i * 5, rx - i * 9, ry - i * 1.2, 0, 0, Math.PI); ctx.fill(); ctx.stroke();
    }
  }

  // ——— 池塘
  {
    const px = 112, py = -31, prx = 43, pry = 17;
    ctx.save();
    ctx.fillStyle = '#e9dfb6';
    ctx.beginPath(); ctx.ellipse(tx(px), ty(py), (prx + 5) * sx, (pry + 3.6) * sy, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(255,250,224,0.8)'; ctx.lineWidth = 2; ctx.stroke();
    const wg = ctx.createLinearGradient(tx(px - 34), ty(py + 14), tx(px + 30), ty(py - 14));
    wg.addColorStop(0, '#c8fff0');
    wg.addColorStop(0.32, '#7deee0');
    wg.addColorStop(0.65, '#32c3d0');
    wg.addColorStop(1, '#1b8ba9');
    ctx.fillStyle = wg;
    ctx.beginPath(); ctx.ellipse(tx(px), ty(py), prx * sx, pry * sy, 0, 0, TAU); ctx.fill();
    // 高光弧与涟漪
    ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.ellipse(tx(px - 8), ty(py + 3), 21 * sx, 7 * sy, -0.05, Math.PI * 1.06, Math.PI * 1.62); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.ellipse(tx(px + 8), ty(py - 5), 15 * sx, 4.5 * sy, 0.04, Math.PI * 1.1, Math.PI * 1.7); ctx.stroke();
    // 荷叶
    for (const [lx, ly, r] of [[-16, -2, 5], [9, 5, 4], [22, -5, 3.4], [-27, 5, 3]]) {
      ctx.fillStyle = 'rgba(64,170,110,0.9)';
      ctx.beginPath(); ctx.ellipse(tx(px + lx), ty(py + ly), r * sx, r * 0.55 * sy, 0.2, 0, TAU); ctx.fill();
    }
    ctx.fillStyle = '#fff6d6';
    ctx.beginPath(); ctx.arc(tx(px - 16), ty(py - 2), 2.6, 0, TAU); ctx.fill();
    ctx.restore();
  }

  // 池塘流出的细溪，往台地前缘
  {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#f0e6c0'; ctx.lineWidth = 15;
    ctx.beginPath(); ctx.moveTo(tx(118), ty(-44)); ctx.quadraticCurveTo(tx(128), ty(-52), tx(136), ty(-56)); ctx.stroke();
    ctx.strokeStyle = '#7deee0'; ctx.lineWidth = 9;
    ctx.beginPath(); ctx.moveTo(tx(118), ty(-44)); ctx.quadraticCurveTo(tx(128), ty(-52), tx(136), ty(-56)); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(tx(118), ty(-43)); ctx.quadraticCurveTo(tx(128), ty(-51), tx(135), ty(-55)); ctx.stroke();
    ctx.restore();
  }

  // ——— 建筑落影（让建筑“踩”在草地上）
  const softShadow = (x, y, rx, ry, a = 0.28) => {
    const rg = ctx.createRadialGradient(tx(x), ty(y), 0, tx(x), ty(y), rx * sx);
    rg.addColorStop(0, `rgba(20,82,74,${a})`);
    rg.addColorStop(0.62, `rgba(20,82,74,${a * 0.7})`);
    rg.addColorStop(1, 'rgba(20,82,74,0)');
    ctx.save(); ctx.translate(tx(x), ty(y)); ctx.scale(1, (ry * sy) / (rx * sx));
    ctx.fillStyle = rg; ctx.beginPath(); ctx.arc(0, 0, rx * sx, 0, TAU); ctx.fill(); ctx.restore();
  };
  softShadow(-64, 30, 86, 20, 0.32);
  softShadow(52, 28, 56, 16, 0.3);
  softShadow(182, 30, 42, 12, 0.28);
  softShadow(-74, -34, 96, 14, 0.22);

  // ——— 灌木丛与花
  const bush = (bx, by, r, palette) => {
    for (let k = 0; k < 9; k++) {
      const a = rng() * TAU, rr = rng() * r * 0.9;
      const cx = tx(bx + Math.cos(a) * rr), cy = ty(by + Math.sin(a) * rr * 0.42);
      ctx.fillStyle = palette[Math.floor(rng() * palette.length)];
      ctx.beginPath(); ctx.arc(cx, cy, (r * (0.34 + rng() * 0.25)) * sx, 0, TAU); ctx.fill();
    }
    for (let k = 0; k < 5; k++) {
      ctx.fillStyle = 'rgba(238,250,170,0.7)';
      ctx.beginPath(); ctx.arc(tx(bx + (rng() - 0.5) * r * 1.3), ty(by + rng() * r * 0.4), 1.5 + rng() * 1.4, 0, TAU); ctx.fill();
    }
  };
  const bushPalettes = [
    ['#3f9e74', '#55b67c', '#6cc884', '#8dd98a'],
    ['#2f8e76', '#45a67d', '#69c283', '#97dc8c'],
    ['#55af7a', '#7fce7f', '#a5df89', '#c9ec98'],
  ];
  for (const [bx, by, r, p] of [
    [-214, 2, 20, 0], [-184, 20, 16, 1], [-125, 34, 15, 2], [-16, 40, 14, 1],
    [20, 41, 11, 2], [104, 34, 13, 0], [132, 8, 12, 1], [212, 10, 15, 2],
    [-228, -16, 13, 1], [232, -20, 12, 0], [-200, -34, 10, 1], [160, 34, 11, 2],
    [-142, -30, 10, 1], [38, -30, 9, 1],
  ]) bush(bx, by, r, bushPalettes[p]);

  // 花：白 / 金 / 淡桃
  for (let i = 0; i < 120; i++) {
    const a = rng() * TAU, rr = Math.sqrt(rng()) * 0.9;
    const x = tx(E.cx + Math.cos(a) * E.rx * rr), y = ty(E.cy + Math.sin(a) * E.ry * rr * 1.2 + 6);
    ctx.fillStyle = ['rgba(255,252,236,0.95)', 'rgba(255,233,160,0.95)', 'rgba(255,213,178,0.9)'][Math.floor(rng() * 3)];
    ctx.beginPath(); ctx.arc(x, y, 1.3 + rng() * 1.9, 0, TAU); ctx.fill();
  }
  // 零星细叶
  for (let i = 0; i < 160; i++) {
    const a = rng() * TAU, rr = Math.sqrt(rng()) * 0.92;
    const x = tx(E.cx + Math.cos(a) * E.rx * rr), y = ty(E.cy + Math.sin(a) * E.ry * rr + 4);
    ctx.fillStyle = rng() > 0.5 ? 'rgba(225,248,160,0.55)' : 'rgba(36,124,94,0.4)';
    ctx.beginPath(); ctx.ellipse(x, y, 2 + rng() * 3, 1 + rng() * 1.4, rng() * 3, 0, TAU); ctx.fill();
  }

  ctx.restore(); // end clip

  // 台地边缘：上缘被晨光照亮的草边 + 下缘苔藓厚度
  ctx.save();
  ctx.lineCap = 'round';
  // 下缘：深一点的地被
  const rimB = ctx.createLinearGradient(0, ty(30), 0, ty(-64));
  rimB.addColorStop(0, 'rgba(46,134,104,0)');
  rimB.addColorStop(0.7, 'rgba(38,122,100,0.55)');
  rimB.addColorStop(1, 'rgba(26,98,88,0.95)');
  ctx.strokeStyle = rimB; ctx.lineWidth = 9;
  ctx.beginPath(); ctx.ellipse(tx(E.cx), ty(E.cy), E.rx * sx - 5, E.ry * sy - 5, 0, 0, Math.PI); ctx.stroke();
  // 上缘：嫩叶高光
  const rimT = ctx.createLinearGradient(tx(-250), 0, tx(250), 0);
  rimT.addColorStop(0, 'rgba(238,252,180,0.95)');
  rimT.addColorStop(0.45, 'rgba(210,242,158,0.55)');
  rimT.addColorStop(1, 'rgba(160,224,146,0.25)');
  ctx.strokeStyle = rimT; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.ellipse(tx(E.cx), ty(E.cy), E.rx * sx - 3, E.ry * sy - 3, 0, Math.PI * 1.03, Math.PI * 1.97); ctx.stroke();
  // 苔藓垂边
  for (let i = 0; i < 46; i++) {
    const t = i / 45;
    const a = Math.PI * (0.06 + t * 0.88);
    const x = tx(E.cx) + Math.cos(a) * (E.rx * sx - 2);
    const y = ty(E.cy) + Math.sin(a) * (E.ry * sy - 2);
    ctx.fillStyle = i % 3 === 0 ? 'rgba(160,226,132,0.85)' : 'rgba(54,140,104,0.8)';
    ctx.beginPath(); ctx.ellipse(x, y + 3, 4 + (i % 4) * 2.2, 5 + (i % 3) * 3, 0, 0, TAU); ctx.fill();
  }
  ctx.restore();
  return canvas;
}

/** 万卷岛岩体与浮根（1024×520）：苔顶、砂岩层理、暖光矿脉与垂落的根。 */
function buildIslandRockCanvas() {
  const W = 1024, H = 520;
  const { canvas, ctx } = makeCanvas(W, H);
  const X0 = -266, X1 = 270, YT = 62, YB = -198;
  const sx = W / (X1 - X0), sy = H / (YT - YB);
  const tx = (x) => (x - X0) * sx, ty = (y) => (YT - y) * sy;
  const rng = makeRng(8802);

  // 轮廓（局部像素）：上缘贴住台地，向下收成一个不规则的岩心
  const outline = [
    [-252, -12], [-243, -30], [-228, -42], [-212, -51], [-198, -64], [-181, -76],
    [-163, -84], [-146, -97], [-124, -105], [-104, -121], [-82, -131], [-66, -146],
    [-54, -164], [-42, -179], [-26, -191], [-12, -187], [4, -198], [22, -190],
    [38, -199], [55, -190], [72, -186], [86, -169], [101, -160], [116, -146],
    [128, -132], [146, -124], [164, -112], [178, -100], [196, -92], [210, -78],
    [224, -66], [236, -48], [246, -32], [252, -12], [200, -5], [120, -8], [40, -12], [-40, -12], [-130, -8], [-200, -4],
  ];
  const pts = outline.map(([x, y]) => [tx(x), ty(y)]);
  traceSmoothPath(ctx, pts, true);

  // 用裁剪画内部
  ctx.save();
  ctx.clip();

  // 基础岩色：苔绿 → 暖砂岩 → 湖青
  const g = ctx.createLinearGradient(0, ty(0), 0, ty(-200));
  g.addColorStop(0, '#5db87a');
  g.addColorStop(0.08, '#8bc784');
  g.addColorStop(0.16, '#dcc38d');
  g.addColorStop(0.34, '#d1ad7a');
  g.addColorStop(0.52, '#b9926c');
  g.addColorStop(0.7, '#8fa58a');
  g.addColorStop(0.86, '#6fa39a');
  g.addColorStop(1, '#55928f');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // 右侧冷影、左侧暖光
  const side = ctx.createLinearGradient(tx(-260), 0, tx(260), 0);
  side.addColorStop(0, 'rgba(255,244,200,0.30)');
  side.addColorStop(0.35, 'rgba(255,242,200,0.05)');
  side.addColorStop(0.68, 'rgba(40,92,96,0.05)');
  side.addColorStop(1, 'rgba(30,78,88,0.46)');
  ctx.fillStyle = side; ctx.fillRect(0, 0, W, H);

  // 水平层理（弯曲的砂岩条带）
  for (let k = 0; k < 11; k++) {
    const y = -24 - k * 15 - rng() * 6;
    const pts2 = [];
    for (let x = -270; x <= 275; x += 34) {
      pts2.push([tx(x), ty(y + Math.sin(x * 0.024 + k * 1.3) * 5 + Math.sin(x * 0.06 + k) * 2.2)]);
    }
    traceSmoothPath(ctx, pts2, false);
    ctx.strokeStyle = k % 2 ? 'rgba(255,238,200,0.26)' : 'rgba(92,66,46,0.22)';
    ctx.lineWidth = k % 3 === 0 ? 5.5 : 2.6;
    ctx.lineCap = 'round';
    ctx.stroke();
  }
  // 竖向裂纹
  for (let k = 0; k < 20; k++) {
    let x = -220 + rng() * 440, y = -30 - rng() * 40;
    traceSmoothPath(ctx, [[tx(x), ty(y)]].concat(Array.from({ length: 5 }, () => {
      x += (rng() - 0.5) * 16; y -= 8 + rng() * 12;
      return [tx(x), ty(y)];
    })), false);
    ctx.strokeStyle = `rgba(68,52,40,${0.16 + rng() * 0.2})`;
    ctx.lineWidth = 1.2 + rng() * 1.6;
    ctx.stroke();
  }
  // 台地遮影：紧贴台地下缘的一条冷影，让岛“厚”起来
  {
    const sg = ctx.createLinearGradient(0, ty(-40), 0, ty(-100));
    sg.addColorStop(0, 'rgba(36,78,82,0.42)');
    sg.addColorStop(1, 'rgba(36,78,82,0)');
    ctx.fillStyle = sg; ctx.fillRect(0, ty(-40), W, ty(-100) - ty(-40));
  }
  // 苔藓垂披：沿台地下缘挂下来的细碎苔条（长度与宽度参差）
  for (let k = 0; k < 86; k++) {
    const x = -246 + rng() * 492;
    const rim = -8 - Math.sqrt(Math.max(0, 1 - (x / 252) ** 2)) * 52;
    const len = 8 + rng() * rng() * 40;
    const cols = ['#7bcb86', '#5bb77d', '#a5df8e', '#439e79', '#69c183', '#8ed58b'];
    ctx.fillStyle = cols[Math.floor(rng() * cols.length)];
    ctx.globalAlpha = 0.65 + rng() * 0.35;
    const ax = tx(x), ay = ty(rim + 4);
    ctx.beginPath();
    ctx.ellipse(ax, ay + (len * sy) / 2, (3.5 + rng() * 7) * sx, (len * sy) / 2, (rng() - 0.5) * 0.16, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  // 几缕垂下的细藤（画在岩面上）
  for (let k = 0; k < 16; k++) {
    let x = -230 + rng() * 460;
    const rim = -8 - Math.sqrt(Math.max(0, 1 - (x / 252) ** 2)) * 52;
    let y = rim - 2;
    const pts = [[tx(x), ty(y)]];
    for (let j = 0; j < 5; j++) {
      x += (rng() - 0.5) * 12; y -= 8 + rng() * 9;
      pts.push([tx(x), ty(y)]);
    }
    traceSmoothPath(ctx, pts, false);
    ctx.strokeStyle = k % 3 === 0 ? 'rgba(150,214,140,0.85)' : 'rgba(255,236,190,0.72)';
    ctx.lineWidth = 1.8 + rng() * 2.2; ctx.lineCap = 'round'; ctx.stroke();
  }
  // 暖金矿点 & 青色晶石
  for (let k = 0; k < 70; k++) {
    const x = tx(-230 + rng() * 460), y = ty(-40 - rng() * 140);
    if (rng() > 0.65) {
      ctx.fillStyle = `rgba(255,236,164,${0.35 + rng() * 0.5})`;
      ctx.beginPath(); ctx.arc(x, y, 1.2 + rng() * 2.2, 0, TAU); ctx.fill();
    } else {
      ctx.fillStyle = `rgba(160,248,232,${0.3 + rng() * 0.45})`;
      ctx.beginPath(); ctx.arc(x, y, 1 + rng() * 1.8, 0, TAU); ctx.fill();
    }
  }
  // 几缕从岩体垂下的细根（之后还会有 3D 浮根）
  for (let k = 0; k < 9; k++) {
    let x = -150 + rng() * 300, y = -112 - rng() * 50;
    const path = [[x, y]];
    for (let s = 0; s < 6; s++) {
      x += (rng() - 0.5) * 14; y -= 6 + rng() * 7;
      path.push([x, y]);
    }
    traceSmoothPath(ctx, path.map(([a, b]) => [tx(a), ty(b)]), false);
    ctx.strokeStyle = k % 2 ? 'rgba(255,236,190,0.75)' : 'rgba(212,188,138,0.8)';
    ctx.lineWidth = 2.4 + rng() * 2.6; ctx.lineCap = 'round'; ctx.stroke();
  }
  ctx.restore();

  // 外轮廓：左侧暖边、底部微光
  ctx.save();
  traceSmoothPath(ctx, pts, true);
  const eg = ctx.createLinearGradient(tx(-250), ty(0), tx(250), ty(-190));
  eg.addColorStop(0, 'rgba(255,248,214,0.85)');
  eg.addColorStop(0.45, 'rgba(255,238,196,0.35)');
  eg.addColorStop(1, 'rgba(140,224,214,0.42)');
  ctx.strokeStyle = eg; ctx.lineWidth = 3.4; ctx.stroke();
  ctx.restore();
  return canvas;
}

/** 潮心树叶团（512×512，透明底）：三层色调的叶簇，用在 Sprite 上叠出蓬松树冠。 */
function buildFoliageCanvas(kind) {
  const W = 512;
  const { canvas, ctx } = makeCanvas(W, W);
  const rng = makeRng(1601 + kind * 97);
  const palettes = [
    { base: ['#2a7a69', '#246a65', '#2e8871', '#1f5f5e'], leaf: ['#2c8a70', '#359d78', '#28726c', '#3ba57c', '#256b68'], hi: ['#57b487', '#69c391'], gold: '#ffe2a0' },
    { base: ['#3a9573', '#348c71', '#4aa47b', '#2e7f6b'], leaf: ['#4caf7b', '#59bc81', '#3c9a78', '#6ec882', '#45a476'], hi: ['#a4e092', '#bde99c'], gold: '#ffe6ac' },
    { base: ['#68bd80', '#5cb47c', '#7bcd89', '#4fa679'], leaf: ['#84d080', '#98db86', '#73c683', '#a9e38c', '#65ba80'], hi: ['#dcf5a8', '#eefbc0'], gold: '#fff0bd' },
  ];
  const pal = palettes[kind];

  // 柔软的团块底
  ctx.save();
  for (let k = 0; k < 16; k++) {
    const a = rng() * TAU, rr = rng() * W * 0.23;
    const cx = W * 0.5 + Math.cos(a) * rr, cy = W * 0.5 + Math.sin(a) * rr;
    const rad = W * (0.16 + rng() * 0.14);
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
    const c = pal.base[Math.floor(rng() * pal.base.length)];
    g.addColorStop(0, c + 'e6');
    g.addColorStop(0.65, c + 'b0');
    g.addColorStop(1, c + '00');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(cx, cy, rad, 0, TAU); ctx.fill();
  }
  ctx.restore();

  // 叶片：由深到浅分层落笔
  const leaf = (x, y, len, ang, color, alpha) => {
    ctx.save();
    ctx.translate(x, y); ctx.rotate(ang);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    const wd = len * 0.42;
    ctx.beginPath();
    ctx.moveTo(0, -len);
    ctx.bezierCurveTo(wd, -len * 0.5, wd * 0.9, len * 0.45, 0, len);
    ctx.bezierCurveTo(-wd * 0.9, len * 0.45, -wd, -len * 0.5, 0, -len);
    ctx.fill();
    if (len > 15) {
      ctx.strokeStyle = 'rgba(235,252,200,0.30)';
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(0, -len * 0.8); ctx.lineTo(0, len * 0.75); ctx.stroke();
    }
    ctx.restore();
  };
  const layers = [
    { n: 190, rmin: 0.02, rmax: 0.44, lmin: 13, lmax: 27, cols: pal.leaf, alphas: [0.72, 0.95] },
    { n: 150, rmin: 0.015, rmax: 0.39, lmin: 10, lmax: 22, cols: pal.leaf.concat(pal.hi), alphas: [0.7, 0.95] },
    { n: 70, rmin: 0.02, rmax: 0.32, lmin: 8, lmax: 17, cols: pal.hi.concat(pal.leaf), alphas: [0.75, 0.95] },
  ];
  for (let li = 0; li < layers.length; li++) {
    const L = layers[li];
    for (let i = 0; i < L.n; i++) {
      const a = rng() * TAU;
      const rr = Math.pow(rng(), 0.58) * L.rmax + L.rmin;
      // 偏左上受光，右下更深
      let x = W * 0.5 + Math.cos(a) * rr * W * 0.94;
      let y = W * 0.5 + Math.sin(a) * rr * W * 0.86;
      const shadeBias = (x - W * 0.5) / W + (y - W * 0.5) / W;
      if (li === 2 && shadeBias > 0.14) continue;
      const len = L.lmin + rng() * (L.lmax - L.lmin);
      const ang = Math.atan2(y - W * 0.5, x - W * 0.5) + (rng() - 0.5) * 1.5 + Math.PI * 0.5;
      leaf(x, y, len, ang + 0.6, L.cols[Math.floor(rng() * L.cols.length)], lerp(L.alphas[0], L.alphas[1], rng()));
    }
  }
  // 金露 / 花点
  for (let i = 0; i < 16; i++) {
    const a = rng() * TAU, rr = Math.pow(rng(), 0.6) * W * 0.34;
    const x = W * 0.5 + Math.cos(a) * rr, y = W * 0.5 + Math.sin(a) * rr;
    const g = ctx.createRadialGradient(x, y, 0, x, y, 14);
    g.addColorStop(0, rgba('#fff3c4', 0.95));
    g.addColorStop(0.35, rgba(pal.gold, 0.55));
    g.addColorStop(1, rgba(pal.gold, 0));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, 14, 0, TAU); ctx.fill();
    ctx.fillStyle = '#fffbe8';
    ctx.beginPath(); ctx.arc(x, y, 2.6, 0, TAU); ctx.fill();
  }
  return canvas;
}

/** 树皮：暖赭色纵向纹路 + 一点苔斑（贴在 TubeGeometry 上）。 */
function buildBarkCanvas() {
  const W = 256, H = 256;
  const { canvas, ctx } = makeCanvas(W, H);
  const rng = makeRng(552);
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#b98455');
  g.addColorStop(0.35, '#dcae74');
  g.addColorStop(0.68, '#c8965f');
  g.addColorStop(1, '#9b6b47');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 38; i++) {
    const y = rng() * H;
    ctx.strokeStyle = rng() > 0.5 ? `rgba(255,229,184,${0.14 + rng() * 0.2})` : `rgba(98,62,38,${0.15 + rng() * 0.22})`;
    ctx.lineWidth = 1.5 + rng() * 3.6;
    ctx.beginPath(); ctx.moveTo(-10, y);
    ctx.bezierCurveTo(W * 0.33, y + (rng() - 0.5) * 26, W * 0.66, y + (rng() - 0.5) * 26, W + 10, y + (rng() - 0.5) * 14);
    ctx.stroke();
  }
  for (let i = 0; i < 10; i++) {
    const x = rng() * W, y = rng() * H;
    ctx.fillStyle = `rgba(112,176,102,${0.18 + rng() * 0.22})`;
    ctx.beginPath(); ctx.ellipse(x, y, 12 + rng() * 20, 8 + rng() * 12, rng() * 3, 0, TAU); ctx.fill();
  }
  return canvas;
}

/** 玻璃穹顶下的鼓座：奶白墙 + 一圈暖金拱窗（柱面贴图）。 */
function buildDomeDrumCanvas() {
  const W = 1024, H = 192;
  const { canvas, ctx } = makeCanvas(W, H);
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#fffdf2');
  g.addColorStop(0.55, '#f7f3df');
  g.addColorStop(1, '#c8e6e2');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  const bays = 8, bw = W / bays;
  for (let i = 0; i < bays; i++) {
    const cx = i * bw + bw / 2;
    // 壁柱
    ctx.fillStyle = 'rgba(255,255,250,0.9)';
    ctx.fillRect(i * bw - 7, 0, 14, H);
    ctx.fillStyle = 'rgba(128,176,172,0.42)';
    ctx.fillRect(i * bw + 7, 0, 3, H);
    ctx.fillStyle = 'rgba(255,250,235,0.7)';
    ctx.fillRect(i * bw - 7, 0, 3, H);
    // 拱窗
    const ww = 46, wh = 100, wx = cx - ww / 2, wy = 50;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(wx, wy + wh);
    ctx.lineTo(wx, wy + ww / 2);
    ctx.arc(cx, wy + ww / 2, ww / 2, Math.PI, 0);
    ctx.lineTo(wx + ww, wy + wh);
    ctx.closePath();
    ctx.clip();
    const wg = ctx.createLinearGradient(0, wy, 0, wy + wh);
    wg.addColorStop(0, '#fff5c8');
    wg.addColorStop(0.45, '#ffd88e');
    wg.addColorStop(1, '#ffab5d');
    ctx.fillStyle = wg; ctx.fillRect(wx, wy, ww, wh);
    // 窗棂
    ctx.strokeStyle = 'rgba(190,128,62,0.65)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(cx, wy + 8); ctx.lineTo(cx, wy + wh); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(wx, wy + 52); ctx.lineTo(wx + ww, wy + 52); ctx.stroke();
    // 一点暖光
    const lg = ctx.createRadialGradient(cx, wy + 46, 0, cx, wy + 46, 34);
    lg.addColorStop(0, 'rgba(255,250,220,0.75)'); lg.addColorStop(1, 'rgba(255,250,220,0)');
    ctx.fillStyle = lg; ctx.fillRect(wx, wy, ww, wh);
    ctx.restore();
    // 窗框
    ctx.strokeStyle = '#d5a55c'; ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.moveTo(wx, wy + wh);
    ctx.lineTo(wx, wy + ww / 2);
    ctx.arc(cx, wy + ww / 2, ww / 2, Math.PI, 0);
    ctx.lineTo(wx + ww, wy + wh);
    ctx.closePath(); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,246,210,0.9)'; ctx.lineWidth = 1.4; ctx.stroke();
    // 小圆饰
    ctx.fillStyle = '#e9bd70';
    ctx.beginPath(); ctx.arc(cx, 24, 7, 0, TAU); ctx.fill();
    ctx.fillStyle = '#fff5d4';
    ctx.beginPath(); ctx.arc(cx - 1.6, 22, 2.2, 0, TAU); ctx.fill();
    // 底部金线
    ctx.fillStyle = 'rgba(214,164,86,0.75)';
    ctx.fillRect(0, H - 16, W, 3.5);
    ctx.fillStyle = 'rgba(255,250,230,0.65)';
    ctx.fillRect(0, H - 22, W, 2);
  }
  // 顶部檐口
  ctx.fillStyle = 'rgba(255,252,240,0.9)'; ctx.fillRect(0, 0, W, 12);
  ctx.fillStyle = 'rgba(214,170,96,0.8)'; ctx.fillRect(0, 12, W, 4);
  return canvas;
}

/** 拱廊里的暖光书墙（半透明，透过白拱看进去）。 */
function buildArcadeInteriorCanvas() {
  const W = 512, H = 256;
  const { canvas, ctx } = makeCanvas(W, H);
  const rng = makeRng(724);
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#b9764f');
  g.addColorStop(0.28, '#e39b60');
  g.addColorStop(0.58, '#ffc77d');
  g.addColorStop(0.82, '#ffe3a4');
  g.addColorStop(1, '#ffd68c');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // 书架（深青色剪影 + 彩色书脊）
  for (let row = 0; row < 3; row++) {
    const baseY = 66 + row * 58;
    ctx.fillStyle = 'rgba(63,86,76,0.62)';
    ctx.fillRect(0, baseY, W, 8);
    for (let x = 0; x < W; x += 14 + Math.floor(rng() * 8)) {
      const hgt = 24 + rng() * 24;
      const cols = ['#3f8a7e', '#7a5548', '#d49b58', '#576f69', '#b96b52', '#e8c88c'];
      ctx.fillStyle = cols[Math.floor(rng() * cols.length)];
      ctx.globalAlpha = 0.7;
      ctx.fillRect(x, baseY - hgt, 8 + rng() * 4, hgt);
      ctx.globalAlpha = 1;
    }
  }
  // 吊灯
  for (let i = 0; i < 4; i++) {
    const x = 62 + i * 122;
    ctx.strokeStyle = 'rgba(76,58,44,0.7)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 28); ctx.stroke();
    const lg = ctx.createRadialGradient(x, 38, 0, x, 38, 42);
    lg.addColorStop(0, 'rgba(255,250,214,1)');
    lg.addColorStop(0.3, 'rgba(255,229,152,0.75)');
    lg.addColorStop(1, 'rgba(255,220,130,0)');
    ctx.fillStyle = lg; ctx.beginPath(); ctx.arc(x, 38, 42, 0, TAU); ctx.fill();
    ctx.fillStyle = '#fff4c6'; ctx.beginPath(); ctx.arc(x, 38, 6, 0, TAU); ctx.fill();
  }
  // 暗角
  const vg = ctx.createLinearGradient(0, 0, W, 0);
  vg.addColorStop(0, 'rgba(70,48,40,0.4)');
  vg.addColorStop(0.2, 'rgba(70,48,40,0)');
  vg.addColorStop(0.8, 'rgba(70,48,40,0)');
  vg.addColorStop(1, 'rgba(70,48,40,0.4)');
  ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
  return canvas;
}

/** 塔楼拱窗（透明底、暖光）。 */
function buildArchWindowCanvas() {
  const W = 96, H = 132;
  const { canvas, ctx } = makeCanvas(W, H);
  ctx.clearRect(0, 0, W, H);
  const m = 12, w = W - m * 2, r = w / 2;
  const path = () => {
    ctx.beginPath();
    ctx.moveTo(m, H - 10);
    ctx.lineTo(m, m + r);
    ctx.arc(m + r, m + r, r, Math.PI, 0);
    ctx.lineTo(W - m, H - 10);
    ctx.closePath();
  };
  path();
  const g = ctx.createLinearGradient(0, m, 0, H - 10);
  g.addColorStop(0, '#fff7cf');
  g.addColorStop(0.45, '#ffd88c');
  g.addColorStop(1, '#ffae61');
  ctx.fillStyle = g; ctx.fill();
  ctx.save(); path(); ctx.clip();
  ctx.strokeStyle = 'rgba(190,126,56,0.65)'; ctx.lineWidth = 3.4;
  ctx.beginPath(); ctx.moveTo(W / 2, m); ctx.lineTo(W / 2, H - 10); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(m, 76); ctx.lineTo(W - m, 76); ctx.stroke();
  const lg = ctx.createRadialGradient(W / 2, 64, 0, W / 2, 64, 46);
  lg.addColorStop(0, 'rgba(255,252,230,0.85)'); lg.addColorStop(1, 'rgba(255,252,230,0)');
  ctx.fillStyle = lg; ctx.fillRect(0, 0, W, H);
  ctx.restore();
  path();
  ctx.strokeStyle = '#c9954e'; ctx.lineWidth = 5; ctx.stroke();
  path();
  ctx.strokeStyle = 'rgba(255,247,214,0.8)'; ctx.lineWidth = 1.6; ctx.stroke();
  return canvas;
}

/** 听风盘（塔上的金色圆盘）：青底、金环、四芒风纹。 */
function buildWindDialCanvas() {
  const S = 128;
  const { canvas, ctx } = makeCanvas(S, S);
  const c = S / 2;
  const g = ctx.createRadialGradient(c - 12, c - 14, 4, c, c, 54);
  g.addColorStop(0, '#c8faf4'); g.addColorStop(0.6, '#59c6cf'); g.addColorStop(1, '#1d899f');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(c, c, 50, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#f2cb7c'; ctx.lineWidth = 7; ctx.stroke();
  ctx.strokeStyle = '#b6843e'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(c, c, 57, 0, TAU); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,247,214,0.85)'; ctx.lineWidth = 2.6;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    ctx.beginPath(); ctx.moveTo(c + Math.cos(a) * 38, c + Math.sin(a) * 38); ctx.lineTo(c + Math.cos(a) * 45, c + Math.sin(a) * 45); ctx.stroke();
  }
  // 四芒风纹
  ctx.save(); ctx.translate(c, c); ctx.rotate(0.35);
  ctx.fillStyle = '#fff2c4';
  for (let i = 0; i < 4; i++) {
    ctx.rotate(Math.PI / 2);
    ctx.beginPath(); ctx.moveTo(0, -32); ctx.quadraticCurveTo(9, -10, 4, 0); ctx.quadraticCurveTo(3, -14, 0, -18); ctx.quadraticCurveTo(-3, -14, -4, 0); ctx.quadraticCurveTo(-9, -10, 0, -32); ctx.fill();
  }
  ctx.fillStyle = '#ffd68d'; ctx.beginPath(); ctx.arc(0, 0, 6, 0, TAU); ctx.fill();
  ctx.restore();
  return canvas;
}

/** 飞瀑水帘：纵向流纹透明贴图（在 shader 里滚动）。 */
function buildWaterfallCanvas() {
  const W = 128, H = 512;
  const { canvas, ctx } = makeCanvas(W, H);
  const rng = makeRng(9128);
  ctx.clearRect(0, 0, W, H);
  for (let i = 0; i < 72; i++) {
    const x = rng() * W;
    const w = 2 + rng() * 11;
    const y0 = rng() * H;
    const len = 140 + rng() * 380;
    const grad = ctx.createLinearGradient(0, y0, 0, y0 + len);
    grad.addColorStop(0, 'rgba(255,255,255,0)');
    grad.addColorStop(0.22, `rgba(244,255,253,${0.35 + rng() * 0.5})`);
    grad.addColorStop(0.68, `rgba(220,252,252,${0.3 + rng() * 0.42})`);
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(x, y0, w, len);
    if (y0 + len > H) ctx.fillRect(x, y0 - H, w, len);
  }
  // 中间一条更亮的水芯
  for (let i = 0; i < 7; i++) {
    const x = W * 0.42 + rng() * W * 0.2;
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, 'rgba(255,255,255,0.12)');
    grad.addColorStop(0.5, 'rgba(255,255,255,0.5)');
    grad.addColorStop(1, 'rgba(255,255,255,0.1)');
    ctx.fillStyle = grad;
    ctx.fillRect(x, 0, 3 + rng() * 6, H);
  }
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = `rgba(255,255,255,${0.4 + rng() * 0.5})`;
    ctx.beginPath();
    ctx.ellipse(rng() * W, rng() * H, 1.5 + rng() * 2.5, 4 + rng() * 8, 0, 0, TAU);
    ctx.fill();
  }
  return canvas;
}

/** 书舟（纸船 + 书页帆）。 */
function buildBoatCanvas(seed = 1) {
  const S = 256;
  const { canvas, ctx } = makeCanvas(S, S);
  const rng = makeRng(seed * 41 + 7);
  ctx.clearRect(0, 0, S, S);
  // 光晕
  const halo = ctx.createRadialGradient(128, 128, 10, 128, 128, 124);
  halo.addColorStop(0, 'rgba(255,245,208,0.42)');
  halo.addColorStop(0.55, 'rgba(255,240,196,0.14)');
  halo.addColorStop(1, 'rgba(255,240,196,0)');
  ctx.fillStyle = halo; ctx.fillRect(0, 0, S, S);

  // 船身（折纸船）
  ctx.save();
  ctx.translate(0, 10);
  ctx.beginPath();
  ctx.moveTo(28, 168);
  ctx.quadraticCurveTo(68, 196, 128, 196);
  ctx.quadraticCurveTo(188, 196, 228, 168);
  ctx.quadraticCurveTo(196, 180, 160, 174);
  ctx.quadraticCurveTo(128, 170, 96, 174);
  ctx.quadraticCurveTo(60, 180, 28, 168);
  ctx.closePath();
  const hullG = ctx.createLinearGradient(30, 165, 225, 198);
  hullG.addColorStop(0, '#fff8df');
  hullG.addColorStop(0.5, '#ffe9b9');
  hullG.addColorStop(1, '#e9b874');
  ctx.fillStyle = hullG; ctx.fill();
  ctx.strokeStyle = 'rgba(206,150,78,0.85)'; ctx.lineWidth = 2.6; ctx.stroke();
  // 船身折线
  ctx.strokeStyle = 'rgba(196,138,70,0.55)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(64, 174); ctx.lineTo(128, 190); ctx.lineTo(192, 174); ctx.stroke();
  ctx.restore();

  // 帆：一页青色的书页 + 一页奶白的书页
  const sail = (flip) => {
    ctx.save();
    if (flip) { ctx.translate(256, 0); ctx.scale(-1, 1); }
    ctx.beginPath();
    ctx.moveTo(124, 42);
    ctx.quadraticCurveTo(88, 78, 48, 92);
    ctx.quadraticCurveTo(78, 132, 70, 160);
    ctx.quadraticCurveTo(108, 158, 124, 156);
    ctx.closePath();
    const sg = ctx.createLinearGradient(60, 50, 124, 160);
    sg.addColorStop(0, flip ? '#fffbea' : '#aef2e7');
    sg.addColorStop(0.55, flip ? '#f9e7b8' : '#63d4d2');
    sg.addColorStop(1, flip ? '#e9b56f' : '#1e98aa');
    ctx.fillStyle = sg; ctx.fill();
    ctx.strokeStyle = flip ? 'rgba(206,150,78,0.8)' : 'rgba(255,246,206,0.9)';
    ctx.lineWidth = 2.4; ctx.stroke();
    // 书页字行
    ctx.strokeStyle = flip ? 'rgba(150,108,58,0.5)' : 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 1.3;
    for (let i = 0; i < 5; i++) {
      ctx.beginPath(); ctx.moveTo(104 - i * 3, 74 + i * 14); ctx.lineTo(82 - i * 3, 82 + i * 14); ctx.stroke();
    }
    ctx.restore();
  };
  sail(false); sail(true);
  // 中缝 / 桅杆
  ctx.strokeStyle = '#c8944d'; ctx.lineWidth = 4.5; ctx.beginPath(); ctx.moveTo(128, 34); ctx.lineTo(128, 168); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,244,208,0.85)'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(127, 36); ctx.lineTo(127, 164); ctx.stroke();
  // 桅顶灯
  const lg = ctx.createRadialGradient(128, 32, 0, 128, 32, 22);
  lg.addColorStop(0, 'rgba(255,252,224,1)'); lg.addColorStop(0.35, 'rgba(255,232,150,0.8)'); lg.addColorStop(1, 'rgba(255,224,130,0)');
  ctx.fillStyle = lg; ctx.beginPath(); ctx.arc(128, 32, 22, 0, TAU); ctx.fill();
  ctx.fillStyle = '#fff6cf'; ctx.beginPath(); ctx.arc(128, 32, 5, 0, TAU); ctx.fill();
  // 小旗
  ctx.fillStyle = '#ffd78e';
  ctx.beginPath(); ctx.moveTo(130, 42); ctx.quadraticCurveTo(148, 46, 162, 38); ctx.quadraticCurveTo(150, 52, 130, 54); ctx.closePath(); ctx.fill();
  return canvas;
}

/** 飘散的游页（小小的带字纸片）。 */
function buildPageSheetCanvas() {
  const W = 128, H = 160;
  const { canvas, ctx } = makeCanvas(W, H);
  ctx.clearRect(0, 0, W, H);
  ctx.save();
  ctx.translate(64, 80); ctx.rotate(-0.1); ctx.translate(-64, -80);
  const g = ctx.createLinearGradient(16, 12, 112, 150);
  g.addColorStop(0, '#fffdf0'); g.addColorStop(0.6, '#fff3d0'); g.addColorStop(1, '#f0d59a');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(22, 18); ctx.lineTo(88, 12); ctx.quadraticCurveTo(106, 11, 108, 30);
  ctx.lineTo(114, 122); ctx.quadraticCurveTo(114, 142, 96, 144);
  ctx.lineTo(34, 150); ctx.quadraticCurveTo(16, 150, 15, 132);
  ctx.lineTo(12, 36); ctx.quadraticCurveTo(11, 19, 22, 18); ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(213,166,96,0.75)'; ctx.lineWidth = 2; ctx.stroke();
  // 折角
  ctx.fillStyle = '#ffe6ab';
  ctx.beginPath(); ctx.moveTo(88, 12); ctx.lineTo(108, 30); ctx.lineTo(84, 32); ctx.closePath(); ctx.fill();
  // 字行
  ctx.strokeStyle = 'rgba(70,120,116,0.58)'; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
  for (let i = 0; i < 7; i++) {
    ctx.beginPath();
    ctx.moveTo(32, 48 + i * 12);
    ctx.lineTo(32 + (i === 6 ? 30 : 54 + (i % 3) * 9), 48 + i * 12);
    ctx.stroke();
  }
  // 金印
  ctx.strokeStyle = 'rgba(216,160,80,0.8)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(86, 124, 8, 0, TAU); ctx.stroke();
  ctx.restore();
  return canvas;
}

/** 远鸟（两笔白弧）。 */
function buildBirdCanvas() {
  const S = 64;
  const { canvas, ctx } = makeCanvas(S, S);
  ctx.strokeStyle = 'rgba(255,255,248,0.92)'; ctx.lineWidth = 4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(6, 40); ctx.quadraticCurveTo(20, 22, 32, 34); ctx.quadraticCurveTo(44, 22, 58, 40); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,248,0.45)'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(12, 42); ctx.quadraticCurveTo(22, 30, 32, 37); ctx.quadraticCurveTo(42, 30, 52, 42); ctx.stroke();
  return canvas;
}

/** 页鲼：像一页摊开的纸，长着鳐鱼/蝠鲼的翼与长尾。variant 0 = 暖纸金边，1 = 青岚水色。 */
function buildMantaCanvas(variant = 0) {
  const W = 640, H = 320;
  const { canvas, ctx } = makeCanvas(W, H);
  const rng = makeRng(661 + variant * 37);
  const pal = variant === 0
    ? { c0: '#fffdf3', c1: '#fff2d2', c2: '#ffd99a', wash: 'rgba(118,220,214,0.34)', ink: 'rgba(48,132,136,0.58)', edge: '#e5b257', edgeHi: 'rgba(255,248,222,0.95)', body0: '#fff8e2', body1: '#ffe8b6', seal: '#dca64a' }
    : { c0: '#f6fffd', c1: '#dbfaf5', c2: '#9feae4', wash: 'rgba(255,240,196,0.42)', ink: 'rgba(20,108,124,0.60)', edge: '#f2d287', edgeHi: 'rgba(255,255,250,0.95)', body0: '#f8fffb', body1: '#c8f4ec', seal: '#e4b45e' };

  const wing = (mirror) => {
    ctx.save();
    if (mirror) { ctx.translate(W, 0); ctx.scale(-1, 1); }
    ctx.beginPath();
    ctx.moveTo(320, 88);
    ctx.bezierCurveTo(300, 78, 272, 72, 240, 69);
    ctx.bezierCurveTo(190, 63, 136, 59, 92, 64);
    ctx.bezierCurveTo(58, 67, 28, 82, 8, 99);
    ctx.bezierCurveTo(40, 109, 72, 119, 100, 127);
    ctx.bezierCurveTo(156, 139, 208, 151, 254, 176);
    ctx.bezierCurveTo(282, 190, 302, 205, 320, 216);
    ctx.closePath();
    ctx.restore();
  };

  // 翼面
  for (const m of [false, true]) {
    ctx.save();
    ctx.translate(W / 2, 140);
    if (m) ctx.scale(-1, 1);
    ctx.translate(-W / 2, -140);
    const g = ctx.createLinearGradient(320, 120, 10, 84);
    g.addColorStop(0, pal.c0);
    g.addColorStop(0.55, pal.c1);
    g.addColorStop(1, pal.c2);
    wing(false);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.restore();
  }
  // 翼尖的金边 / 折光
  for (const m of [false, true]) {
    ctx.save();
    if (m) { ctx.translate(W, 0); ctx.scale(-1, 1); }
    const tipG = ctx.createLinearGradient(160, 70, 8, 100);
    tipG.addColorStop(0, 'rgba(255,255,255,0)');
    tipG.addColorStop(1, variant === 0 ? 'rgba(255,210,130,0.75)' : 'rgba(255,255,255,0.85)');
    ctx.strokeStyle = tipG; ctx.lineWidth = 13; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(150, 70); ctx.quadraticCurveTo(80, 72, 14, 98); ctx.stroke();
    ctx.restore();
  }

  // 翼面上的“书页字行”：顺着翼形排列的细墨线
  for (const m of [false, true]) {
    ctx.save();
    if (m) { ctx.translate(W, 0); ctx.scale(-1, 1); }
    wing(false);
    ctx.clip();
    ctx.strokeStyle = pal.ink;
    ctx.lineCap = 'round';
    const rows = [
      { y0: 86, len: 150, x0: 84, sag: 10, lw: 2.0, dash: [10, 5, 14, 5] },
      { y0: 101, len: 175, x0: 70, sag: 12, lw: 2.4, dash: [16, 6, 8, 6] },
      { y0: 117, len: 180, x0: 78, sag: 13, lw: 2.0, dash: [12, 5, 18, 7] },
      { y0: 134, len: 150, x0: 100, sag: 13, lw: 2.2, dash: [8, 6, 16, 5] },
      { y0: 152, len: 120, x0: 132, sag: 12, lw: 1.8, dash: [14, 5, 9, 6] },
    ];
    for (const r of rows) {
      ctx.setLineDash(r.dash);
      ctx.lineWidth = r.lw;
      ctx.beginPath();
      ctx.moveTo(r.x0, r.y0 + 8);
      ctx.quadraticCurveTo(r.x0 + r.len * 0.5, r.y0 - r.sag, r.x0 + r.len, r.y0 + 26);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    // 行首的“墨点”与小节标记
    for (let k = 0; k < 4; k++) {
      ctx.fillStyle = pal.ink;
      ctx.beginPath(); ctx.arc(96 + k * 46, 93 + k * 15, 2.1, 0, TAU); ctx.fill();
    }
    // 内侧青岚晕染
    const wg = ctx.createRadialGradient(320, 160, 10, 320, 160, 190);
    wg.addColorStop(0, pal.wash);
    wg.addColorStop(0.75, pal.wash.replace(/0\.\d+\)/, '0.08)'));
    wg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = wg;
    ctx.fillRect(0, 0, W, H);
    // 放射状折痕
    ctx.strokeStyle = 'rgba(255,250,230,0.55)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(312, 150); ctx.quadraticCurveTo(220, 128, 120, 96); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(328, 150); ctx.quadraticCurveTo(420, 128, 520, 96); ctx.stroke();
    ctx.restore();
  }

  // 翼缘描金
  for (const m of [false, true]) {
    ctx.save();
    if (m) { ctx.translate(W, 0); ctx.scale(-1, 1); }
    wing(false);
    ctx.strokeStyle = pal.edge; ctx.lineWidth = 4.2; ctx.lineJoin = 'round';
    ctx.shadowColor = 'rgba(90,72,30,0.35)'; ctx.shadowBlur = 5;
    ctx.stroke();
    ctx.shadowBlur = 0;
    wing(false);
    ctx.strokeStyle = pal.edgeHi; ctx.lineWidth = 1.4; ctx.stroke();
    ctx.restore();
  }

  // 头鳍（两只小卷角）
  for (const m of [false, true]) {
    ctx.save();
    if (m) { ctx.translate(W, 0); ctx.scale(-1, 1); }
    ctx.beginPath();
    ctx.moveTo(304, 82);
    ctx.bezierCurveTo(290, 62, 276, 50, 286, 40);
    ctx.bezierCurveTo(298, 46, 308, 60, 314, 72);
    ctx.closePath();
    ctx.fillStyle = pal.body1; ctx.fill();
    ctx.strokeStyle = pal.edge; ctx.lineWidth = 3; ctx.stroke();
    ctx.restore();
  }

  // 身体（中轴）
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(320, 52);
  ctx.bezierCurveTo(336, 62, 346, 96, 344, 128);
  ctx.bezierCurveTo(342, 164, 330, 196, 320, 216);
  ctx.bezierCurveTo(310, 196, 298, 164, 296, 128);
  ctx.bezierCurveTo(294, 96, 304, 62, 320, 52);
  ctx.closePath();
  const bg = ctx.createLinearGradient(296, 70, 344, 212);
  bg.addColorStop(0, pal.body0); bg.addColorStop(1, pal.body1);
  ctx.fillStyle = bg; ctx.fill();
  ctx.strokeStyle = pal.edge; ctx.lineWidth = 3; ctx.stroke();
  // 脊线
  ctx.strokeStyle = 'rgba(214,160,84,0.75)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(320, 62); ctx.lineTo(320, 208); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,245,0.7)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(317, 66); ctx.lineTo(317, 200); ctx.stroke();
  // 金印
  ctx.strokeStyle = pal.seal; ctx.lineWidth = 2.8;
  ctx.beginPath(); ctx.arc(320, 118, 13, 0, TAU); ctx.stroke();
  ctx.fillStyle = 'rgba(255,244,212,0.82)'; ctx.beginPath(); ctx.arc(320, 118, 10.5, 0, TAU); ctx.fill();
  ctx.strokeStyle = pal.seal; ctx.lineWidth = 2.2;
  ctx.beginPath();
  for (let i = 0; i < 20; i++) {
    const a = i * 0.62, rr = 1.4 + i * 0.3;
    const px = 320 + Math.cos(a) * rr, py = 118 + Math.sin(a) * rr;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.stroke();
  // 头部眼睛（两粒小墨点）
  for (const sx of [-1, 1]) {
    ctx.fillStyle = 'rgba(38,92,98,0.85)';
    ctx.beginPath(); ctx.arc(320 + sx * 13, 78, 2.6, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath(); ctx.arc(320 + sx * 13 - 1, 77, 1, 0, TAU); ctx.fill();
  }
  ctx.restore();

  // 长尾：像垂下的书签带
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = pal.edge; ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(320, 214);
  ctx.bezierCurveTo(320, 244, 296, 258, 306, 286);
  ctx.bezierCurveTo(312, 300, 336, 304, 328, 318);
  ctx.stroke();
  ctx.strokeStyle = pal.edgeHi; ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(320, 216);
  ctx.bezierCurveTo(320, 244, 298, 258, 308, 286);
  ctx.stroke();
  ctx.fillStyle = pal.seal;
  ctx.beginPath(); ctx.arc(328, 314, 4, 0, TAU); ctx.fill();
  ctx.restore();

  // 星屑 / 金粉
  for (let i = 0; i < 22; i++) {
    const x = 60 + rng() * 520, y = 44 + rng() * 200;
    ctx.fillStyle = `rgba(255,246,208,${0.4 + rng() * 0.5})`;
    ctx.beginPath(); ctx.arc(x, y, 0.9 + rng() * 1.8, 0, TAU); ctx.fill();
  }
  return canvas;
}

/** 玻璃泡泡贴图：一圈亮边 + 左上高光 + 下缘虹彩。 */
function buildBubbleCanvas() {
  const S = 128;
  const { canvas, ctx } = makeCanvas(S, S);
  const c = S / 2;
  const g = ctx.createRadialGradient(c - 14, c - 16, 2, c, c, 56);
  g.addColorStop(0, 'rgba(255,255,255,0.34)');
  g.addColorStop(0.45, 'rgba(205,250,252,0.10)');
  g.addColorStop(0.86, 'rgba(150,235,250,0.20)');
  g.addColorStop(1, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(c, c, 56, 0, TAU); ctx.fill();
  ctx.strokeStyle = 'rgba(242,255,255,0.92)'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(c, c, 52, 0, TAU); ctx.stroke();
  ctx.strokeStyle = 'rgba(118,218,240,0.46)'; ctx.lineWidth = 6;
  ctx.beginPath(); ctx.arc(c, c, 48, 0.25, 1.75); ctx.stroke();
  const hg = ctx.createRadialGradient(41, 36, 0, 41, 36, 22);
  hg.addColorStop(0, 'rgba(255,255,255,1)');
  hg.addColorStop(0.45, 'rgba(255,255,255,0.6)');
  hg.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = hg; ctx.beginPath(); ctx.arc(41, 36, 22, 0, TAU); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 3; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(37, 40, 12, Math.PI * 1.05, Math.PI * 1.55); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,244,200,0.62)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(c, c, 40, 0.42, 1.15); ctx.stroke();
  return canvas;
}

/* ============================================================================
 * 6.6 万卷岛：3D 浮空图书馆（台地、穹顶、潮心树、听风塔、拱廊、飞瀑、浮根、书舟）
 * ========================================================================== */

const DOME_FRAG = /* glsl */ `
  precision highp float;
  uniform vec3 uSun;
  varying vec2 vUv;
  varying vec3 vN;
  varying vec3 vV;
  void main() {
    vec3 N = normalize(vN);
    vec3 V = normalize(vV);
    float h = clamp((vUv.y - 0.5) * 2.0, 0.0, 1.0);
    vec3 col = mix(vec3(0.10, 0.52, 0.66), vec3(0.44, 0.86, 0.88), smoothstep(0.0, 0.55, h));
    col = mix(col, vec3(0.82, 0.98, 0.95), smoothstep(0.55, 1.0, h));
    float key = pow(max(dot(N, normalize(vec3(-0.5, 0.65, 0.6))), 0.0), 5.0);
    col += vec3(1.0, 0.97, 0.85) * key * 0.38;
    float band = smoothstep(0.06, 0.0, abs(dot(N, normalize(vec3(-0.55, 0.72, 0.42))) - 0.28));
    col += vec3(1.0, 1.0, 0.96) * band * 0.22;
    float fres = pow(1.0 - max(dot(N, V), 0.0), 2.4);
    col += vec3(0.88, 0.99, 1.0) * fres * 0.5;
    gl_FragColor = vec4(clamp(col, 0.0, 1.0), 0.80 + fres * 0.18);
  }
`;

const WATERFALL_FRAG = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform sampler2D uMap;
  uniform float uTime;
  void main() {
    vec2 uv = vec2(vUv.x, fract(vUv.y + uTime * 0.24));
    float a = texture2D(uMap, uv).a;
    float edge = smoothstep(0.0, 0.22, vUv.x) * smoothstep(1.0, 0.78, vUv.x);
    edge *= smoothstep(0.0, 0.05, vUv.y) * (0.2 + 0.8 * smoothstep(0.22, 0.8, vUv.y));
    vec3 col = mix(vec3(0.66, 0.95, 1.0), vec3(1.0, 1.0, 0.97), smoothstep(0.20, 0.85, a));
    col += vec3(0.18, 0.12, 0.05) * smoothstep(0.5, 1.0, a) * (0.5 + 0.5 * sin(vUv.y * 34.0 + uTime * 5.0));
    gl_FragColor = vec4(col, clamp(a * edge * 1.7, 0.0, 1.0));
  }
`;

function createIsland(ctx) {
  const root = new THREE.Group();
  root.name = 'wanjuan-island';
  const rng = makeRng(2027);
  const CLAMP = THREE.ClampToEdgeWrapping;
  const tex = (canvas, o = {}) => makeTex(ctx, canvas, { wrapS: CLAMP, wrapT: CLAMP, ...o });

  // ——— 共享柔光贴图
  const warmTex = tex(radialGlowCanvas(256, [
    [0, 'rgba(255,250,226,0.95)'], [0.32, 'rgba(255,232,168,0.62)'],
    [0.68, 'rgba(255,220,140,0.16)'], [1, 'rgba(255,215,130,0)'],
  ]));
  const goldDustTex = tex(radialGlowCanvas(64, [
    [0, 'rgba(255,250,226,1)'], [0.35, 'rgba(255,238,180,0.7)'], [1, 'rgba(255,225,150,0)'],
  ]));
  const aquaGlowTex = tex(radialGlowCanvas(256, [
    [0, 'rgba(214,255,250,0.85)'], [0.4, 'rgba(160,246,246,0.38)'], [1, 'rgba(140,238,244,0)'],
  ]));
  const mistTex = tex(makeCloudPuffCanvas(4201, 256, 128));
  const mistTex2 = tex(makeCloudPuffCanvas(4202, 256, 128));
  const leafTex = tex(buildFoliageCanvas(1));

  const twinkles = []; // { sprite, base, phase, speed }
  const leafPages = []; // 树冠上随风轻摆的“书页叶”
  const addGlow = (x, y, z, w, { h = w, opacity = 0.8, tex: t = warmTex, additive = true, phase = rng() * TAU, speed = 0.6 + rng() * 0.9 } = {}) => {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: t, transparent: true, opacity, depthWrite: false, toneMapped: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    }));
    sp.position.set(x, y, z); sp.scale.set(w, h, 1);
    sp.material.userData.noMoodTint = true;
    root.add(sp);
    twinkles.push({ sprite: sp, base: opacity, phase, speed });
    return sp;
  };
  const addSprite = (t, x, y, z, w, h = w, opts = {}) => {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: t, transparent: true, depthWrite: false, toneMapped: false, ...opts,
    }));
    sp.position.set(x, y, z); sp.scale.set(w, h, 1);
    root.add(sp);
    return sp;
  };

  // ——— 材质
  const porcelain = new THREE.MeshLambertMaterial({ color: 0xfffaf0 });
  const porcelainWarm = new THREE.MeshLambertMaterial({ color: 0xfff0d2 });
  const goldMat = new THREE.MeshLambertMaterial({ color: 0xf3c36c, emissive: 0x2c1f0a });
  const paleGoldMat = new THREE.MeshLambertMaterial({ color: 0xf7dc9c, emissive: 0x2a200d });
  const rockMat = new THREE.MeshLambertMaterial({ color: 0xdcc290 });
  const mossMat = new THREE.MeshLambertMaterial({ color: 0x88cc8d });
  const stepMat = new THREE.MeshLambertMaterial({ color: 0xf4e9cd });

  // ===== 1. 台地与岩体背板
  const topTex = tex(buildIslandTopCanvas());
  const topPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(536, 192),
    new THREE.MeshBasicMaterial({ map: topTex, transparent: true, depthWrite: false, toneMapped: false }),
  );
  topPlane.position.set(2, 8, -8);
  root.add(topPlane);

  const rockTex = tex(buildIslandRockCanvas());
  const rockPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(536, 260),
    new THREE.MeshBasicMaterial({ map: rockTex, transparent: true, depthWrite: false, toneMapped: false }),
  );
  rockPlane.position.set(2, -68, -22);
  root.add(rockPlane);

  // 岛后的柔光（从云与日光里托出一层亮边）
  addSprite(aquaGlowTex, 4, -8, -100, 760, 500, { opacity: 0.26, blending: THREE.AdditiveBlending });
  addSprite(warmTex, 0, -26, -92, 720, 470, { opacity: 0.2, blending: THREE.AdditiveBlending });

  // ===== 2. 玻璃穹顶（潮心馆）
  const DOME = { x: -64, y: 54, z: -4, r: 56, drumBottom: 30, drumH: 24 };
  {
    // 鼓座（暖金拱窗一圈）
    const drumTex = tex(buildDomeDrumCanvas());
    const drum = new THREE.Mesh(
      new THREE.CylinderGeometry(55, 57, DOME.drumH, 48, 1, true),
      new THREE.MeshLambertMaterial({ map: drumTex, color: 0xffffff, side: THREE.DoubleSide }),
    );
    drum.position.set(DOME.x, DOME.drumBottom + DOME.drumH / 2, DOME.z);
    root.add(drum);

    // 内部暖光（透过玻璃）
    addGlow(DOME.x, DOME.y + 2, DOME.z - 24, 122, { h: 100, opacity: 0.85 });
    addGlow(DOME.x - 20, DOME.y + 6, DOME.z - 18, 44, { opacity: 0.55 });
    addGlow(DOME.x + 18, DOME.y + 2, DOME.z - 18, 50, { opacity: 0.5 });
    addGlow(DOME.x, DOME.y - 4, DOME.z - 10, 64, { opacity: 0.4 });

    // 玻璃壳
    const glassMat = new THREE.ShaderMaterial({
      vertexShader: SPHERE_VERT, fragmentShader: DOME_FRAG,
      uniforms: { uSun: { value: planetSunDir } },
      transparent: true, depthWrite: false, side: THREE.FrontSide, toneMapped: false,
    });
    const glass = new THREE.Mesh(new THREE.SphereGeometry(DOME.r, 48, 26, 0, TAU, 0, Math.PI / 2), glassMat);
    glass.position.set(DOME.x, DOME.y, DOME.z);
    glass.frustumCulled = false;
    root.add(glass);

    // 白色玻璃肋
    const ribGeo = new THREE.TorusGeometry(DOME.r + 2.0, 1.75, 6, 36, Math.PI);
    for (const a of [0, 0.56, -0.56, 1.08, -1.08]) {
      const rib = new THREE.Mesh(ribGeo, porcelain);
      rib.position.set(DOME.x, DOME.y, DOME.z);
      rib.rotation.y = a;
      root.add(rib);
    }
    for (const dy of [20, 38]) {
      const rr = Math.sqrt(DOME.r * DOME.r - dy * dy) + 2.1;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(rr, 1.35, 6, 48), porcelain);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(DOME.x, DOME.y + dy, DOME.z);
      root.add(ring);
    }
    const baseRing = new THREE.Mesh(new THREE.TorusGeometry(DOME.r + 2.8, 2.5, 8, 64), paleGoldMat);
    baseRing.rotation.x = Math.PI / 2;
    baseRing.position.set(DOME.x, DOME.y, DOME.z);
    root.add(baseRing);
    // 顶饰
    const fin = new THREE.Mesh(new THREE.SphereGeometry(5, 16, 12), goldMat);
    fin.position.set(DOME.x, DOME.y + DOME.r + 4.4, DOME.z);
    root.add(fin);
    const spire = new THREE.Mesh(new THREE.ConeGeometry(2.4, 17, 10), paleGoldMat);
    spire.position.set(DOME.x, DOME.y + DOME.r + 15.5, DOME.z);
    root.add(spire);
    addGlow(DOME.x, DOME.y + DOME.r + 8, DOME.z + 4, 56, { opacity: 0.85 });
  }

  // ===== 3. 潮心树
  const canopy = new THREE.Group();
  canopy.position.set(58, 156, 0);
  root.add(canopy);
  {
    const barkTex = tex(buildBarkCanvas(), { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
    const barkMat = new THREE.MeshLambertMaterial({ map: barkTex, color: 0xffffff });
    const curve = (pts) => new THREE.CatmullRomCurve3(pts.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
    const tube = (pts, radius, mat, seg = 22) => {
      const m = new THREE.Mesh(new THREE.TubeGeometry(curve(pts), seg, radius, 8, false), mat);
      root.add(m); return m;
    };
    // 主干、根部、枝桠
    tube([[52, 22, 0], [48, 42, 4], [56, 62, 6], [50, 82, 4], [60, 102, 2], [58, 124, 0]], 8.7, barkMat, 28);
    tube([[52, 27, 1], [39, 23, 4], [29, 22, 6], [20, 24, 6]], 4.3, barkMat, 14);
    tube([[52, 27, 1], [67, 22, 5], [79, 22, 6], [90, 25, 5]], 4.3, barkMat, 14);
    tube([[52, 27, 2], [53, 20, 7], [57, 17, 11], [60, 16, 13]], 4.0, barkMat, 12);
    tube([[55, 84, 2], [42, 98, 4], [28, 112, 6], [18, 128, 6]], 4.4, barkMat, 18);
    tube([[56, 90, 2], [72, 102, 4], [88, 114, 6], [100, 128, 6]], 4.4, barkMat, 18);
    tube([[58, 102, 1], [48, 120, 2], [40, 138, 2], [42, 152, 2]], 3.3, barkMat, 16);
    tube([[60, 104, 1], [74, 122, 2], [82, 140, 2], [84, 154, 2]], 3.3, barkMat, 16);
    // 缠干藤蔓
    const vinePts = [];
    for (let i = 0; i <= 20; i++) {
      const u = i / 20;
      const y = 30 + u * 76;
      const a = u * TAU * 1.35 + 0.5;
      vinePts.push([54 + Math.cos(a) * (9.6 - u * 2.2), y, 2 + Math.sin(a) * (9.6 - u * 2.2)]);
    }
    tube(vinePts, 1.5, mossMat, 40);

    // 叶团：三层色调（后深 / 中 / 前亮）
    const foliageTex = [0, 1, 2].map((k) => tex(buildFoliageCanvas(k)));
    const foliageMat = foliageTex.map((t) => new THREE.SpriteMaterial({
      map: t, transparent: true, depthWrite: false, toneMapped: false, opacity: 1,
    }));
    const puffs = [
      [-40, -12, 150, 132, -22, 0], [28, -20, 150, 132, -26, 0], [-2, 0, 156, 140, -24, 0],
      [-54, 4, 110, 100, -30, 0], [54, 6, 110, 100, -28, 0],
      [-60, -28, 120, 104, -4, 1], [-10, -20, 126, 110, -2, 1], [44, -12, 116, 104, 2, 1],
      [-30, 20, 118, 104, -2, 1], [20, 22, 118, 104, 0, 1], [58, -32, 90, 82, 6, 1],
      [-44, 2, 92, 82, 16, 2], [-4, -8, 96, 86, 20, 2], [36, -18, 84, 76, 18, 2],
      [-18, 34, 84, 72, 10, 2], [22, 32, 82, 72, 12, 2], [-52, -26, 66, 60, 14, 2],
      [-34, 12, 82, 70, 18, 2], [4, 44, 74, 64, 14, 2], [54, -2, 68, 60, 16, 2],
    ];
    const canopySprites = [];
    for (const [dx, dy, w, h, z, kind] of puffs) {
      const sp = new THREE.Sprite(foliageMat[kind]);
      sp.position.set(dx, dy, z); sp.scale.set(w, h, 1);
      canopy.add(sp); canopySprites.push(sp);
    }
    // 树心的一点暖光
    const coreGlowMat = new THREE.SpriteMaterial({
      map: warmTex, transparent: true, opacity: 0.4, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending,
    });
    coreGlowMat.userData.noMoodTint = true;
    const coreGlow = new THREE.Sprite(coreGlowMat);
    coreGlow.position.set(-4, -6, -8); coreGlow.scale.set(150, 130, 1);
    canopy.add(coreGlow);

    // 金露灯笼
    for (const [dx, dy, z, w] of [[-48, 4, 34, 20], [8, 22, 32, 24], [42, -20, 30, 18], [-12, 38, 26, 16], [30, 34, 24, 18], [-32, -28, 28, 16], [56, 4, 26, 14], [4, -32, 30, 14]]) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({
        map: goldDustTex, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending,
      }));
      sp.position.set(dx, dy, z); sp.scale.set(w, w, 1);
      sp.material.userData.noMoodTint = true;
      canopy.add(sp);
      twinkles.push({ sprite: sp, base: 0.9, phase: rng() * TAU, speed: 0.8 + rng() * 1.1 });
    }

    // 枝头长出的“书页叶”
    const pageTex = tex(buildPageSheetCanvas());
    for (const [dx, dy, z, w, rot] of [[-38, 18, 30, 16, -0.45], [12, 10, 34, 15, 0.3], [42, 10, 32, 14, -0.25], [-14, 42, 26, 14, 0.42], [26, 44, 26, 13, -0.3], [50, -20, 28, 13, 0.36], [-50, -16, 26, 12, -0.3]]) {
      const mat = new THREE.SpriteMaterial({ map: pageTex, transparent: true, depthWrite: false, toneMapped: false, color: 0xfff2d2, opacity: 0.88 });
      mat.rotation = rot;
      const sp = new THREE.Sprite(mat);
      sp.position.set(dx, dy, z); sp.scale.set(w, w * 1.25, 1);
      canopy.add(sp);
      leafPages.push({ sprite: sp, rot, phase: rng() * TAU, amp: 0.14 + rng() * 0.12 });
    }
    addGlow(58, 160, -18, 200, { h: 160, opacity: 0.2 });
  }

  // ===== 4. 听风塔（白塔 + 金环 + 风铃）
  const TOWER = { x: 186, baseY: 26, z: 0 };
  const chimes = [];
  {
    const profile = [
      [25, 0], [26, 4], [22, 10], [19, 28], [25, 31], [27, 35], [24, 39], [18, 44],
      [16, 60], [21, 64], [23, 68], [20, 72], [15, 78], [13, 92], [17, 96], [19, 100],
      [16, 104], [11, 110], [9, 118], [6, 128], [3.2, 138], [0.8, 148],
    ];
    const towerGeo = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 44);
    const tower = new THREE.Mesh(towerGeo, porcelain);
    tower.position.set(TOWER.x, TOWER.baseY, TOWER.z);
    root.add(tower);
    // 檐口金环
    for (const [yy, rr] of [[34, 28.5], [67, 24.2], [99, 20.6], [111, 13.4]]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(rr, 1.6, 6, 40), paleGoldMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(TOWER.x, TOWER.baseY + yy, TOWER.z);
      root.add(ring);
    }
    // 顶饰
    const fin = new THREE.Mesh(new THREE.SphereGeometry(4.6, 14, 10), goldMat);
    fin.position.set(TOWER.x, TOWER.baseY + 152, TOWER.z); root.add(fin);
    const spire = new THREE.Mesh(new THREE.ConeGeometry(2.2, 18, 10), paleGoldMat);
    spire.position.set(TOWER.x, TOWER.baseY + 161, TOWER.z); root.add(spire);
    addGlow(TOWER.x, TOWER.baseY + 155, TOWER.z + 4, 46, { opacity: 0.85 });

    // 拱窗与听风盘
    const winTex = tex(buildArchWindowCanvas());
    const winMat = new THREE.MeshBasicMaterial({ map: winTex, transparent: true, depthWrite: false, toneMapped: false });
    const w1 = new THREE.Mesh(new THREE.PlaneGeometry(15, 21), winMat);
    w1.position.set(TOWER.x, TOWER.baseY + 24, 20.8); root.add(w1);
    addGlow(TOWER.x, TOWER.baseY + 24, 24, 46, { opacity: 0.62 });
    const w3 = new THREE.Mesh(new THREE.PlaneGeometry(11, 15), winMat);
    w3.position.set(TOWER.x, TOWER.baseY + 86, 13.6); root.add(w3);
    addGlow(TOWER.x, TOWER.baseY + 86, 17, 32, { opacity: 0.55 });

    const dialTex = tex(buildWindDialCanvas());
    const dial = new THREE.Mesh(new THREE.PlaneGeometry(25, 25), new THREE.MeshBasicMaterial({ map: dialTex, transparent: true, depthWrite: false, toneMapped: false }));
    dial.position.set(TOWER.x, TOWER.baseY + 55, 17.6); root.add(dial);
    addGlow(TOWER.x, TOWER.baseY + 55, 19, 42, { opacity: 0.4 });

    // 侧边的小窗（让塔有环绕感）
    for (const [sx, yy, zz] of [[-14, 46, 16], [15, 88, 9.5], [-11, 108, 8]]) {
      const wp = new THREE.Mesh(new THREE.PlaneGeometry(7, 11), winMat);
      wp.position.set(TOWER.x + sx, TOWER.baseY + yy, zz); root.add(wp);
    }
  }

  // 风铃：一根金枝上垂下的四枚铃 + 一枚琉璃坠
  function buildChime(x, y, z, arm = 30, size = 1) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    const armCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0), new THREE.Vector3(arm * 0.34, 4.4 * size, 0),
      new THREE.Vector3(arm * 0.72, 3.4 * size, 0), new THREE.Vector3(arm, -3 * size, 0),
    ]);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(armCurve, 14, 1.3 * size, 5, false), paleGoldMat));
    const items = [];
    for (let i = 0; i < 4; i++) {
      const sx = arm * (0.3 + i * 0.22);
      const sy = 2.6 * size + Math.sin(i * 1.4) * 2;
      const len = (15 + i * 6.5) * size;
      const sg = new THREE.Group();
      sg.position.set(sx, sy, 0);
      const str = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, len, 5), paleGoldMat);
      str.position.y = -len / 2; sg.add(str);
      const bell = new THREE.Mesh(new THREE.ConeGeometry(3.8 * size, 7 * size, 9), i === 2 ? paleGoldMat : goldMat);
      bell.position.y = -len; sg.add(bell);
      const bead = new THREE.Mesh(new THREE.SphereGeometry(1.7 * size, 8, 6), goldMat);
      bead.position.y = -len - 4.2 * size; sg.add(bead);
      if (i === 3) {
        const glass = new THREE.Mesh(new THREE.SphereGeometry(3.4 * size, 10, 8), new THREE.MeshBasicMaterial({ color: 0xc8fbf4, transparent: true, opacity: 0.8 }));
        glass.position.y = -len - 9 * size; sg.add(glass);
        const leaf = new THREE.Mesh(new THREE.PlaneGeometry(7 * size, 10 * size), new THREE.MeshBasicMaterial({ map: tex(buildPageSheetCanvas()), transparent: true, depthWrite: false, toneMapped: false }));
        leaf.position.y = -len - 20 * size; sg.add(leaf);
        items.push({ g: leaf, phase: 0.4, amp: 0.2, axis: 'z' });
      }
      g.add(sg);
      items.push({ g: sg, phase: i * 0.7, amp: 0.055 + i * 0.014, axis: 'z' });
    }
    root.add(g);
    chimes.push({ group: g, items, baseZ: 0, phase: rng() * TAU });
    return g;
  }
  buildChime(TOWER.x + 4, TOWER.baseY + 112, 12, 34, 1);
  buildChime(-46, 20, 34, 26, 0.82);
  buildChime(100, 126, 30, 26, 0.8);

  // ===== 5. 白色拱廊（前排）
  {
    const colXs = [-170, -128, -86, -44, -2];
    const colGeo = new THREE.CylinderGeometry(4.6, 5.2, 32, 12);
    const capGeo = new THREE.BoxGeometry(13, 3.8, 13);
    const plinthGeo = new THREE.BoxGeometry(14, 4.2, 14);
    for (const x of colXs) {
      const c = new THREE.Mesh(colGeo, porcelain);
      c.position.set(x, -28, 28); root.add(c);
      const cap = new THREE.Mesh(capGeo, porcelain); cap.position.set(x, -11, 28); root.add(cap);
      const pl = new THREE.Mesh(plinthGeo, stepMat); pl.position.set(x, -43, 28); root.add(pl);
    }
    const archGeo = new THREE.TorusGeometry(21, 3.4, 8, 28, Math.PI);
    for (let i = 0; i < 4; i++) {
      const a = new THREE.Mesh(archGeo, porcelain);
      a.position.set((colXs[i] + colXs[i + 1]) / 2, -12, 28);
      root.add(a);
    }
    // 屋檐（圆润的胶囊）
    const roof = new THREE.Mesh(new THREE.CapsuleGeometry(8.2, 172, 8, 18), porcelain);
    roof.rotation.z = Math.PI / 2; roof.position.set(-86, 14, 28); root.add(roof);
    const trim = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 1.8, 190, 8), paleGoldMat);
    trim.rotation.z = Math.PI / 2; trim.position.set(-86, 6.2, 30); root.add(trim);
    // 檐上金饰
    for (const xx of [-176, -86, 4]) {
      const knob = new THREE.Mesh(new THREE.SphereGeometry(4.4, 12, 10), paleGoldMat);
      knob.position.set(xx, 23, 28); root.add(knob);
    }
    // 廊内暖光书墙
    const interiorTex = tex(buildArcadeInteriorCanvas());
    const interior = new THREE.Mesh(
      new THREE.PlaneGeometry(180, 66),
      new THREE.MeshBasicMaterial({ map: interiorTex, transparent: true, opacity: 0.96, depthWrite: false, toneMapped: false }),
    );
    interior.position.set(-86, -12, 8);
    root.add(interior);
    addGlow(-86, -14, 14, 310, { h: 120, opacity: 0.2 });
    // 檐下小灯串
    for (let i = 0; i < 7; i++) {
      addGlow(-160 + i * 24, 3.2, 35, 16 + (i % 2) * 4, { opacity: 0.85, tex: goldDustTex });
    }
    // 台阶
    const s1 = new THREE.Mesh(new THREE.BoxGeometry(132, 7, 24), stepMat); s1.position.set(-86, -49, 38); root.add(s1);
    const s2 = new THREE.Mesh(new THREE.BoxGeometry(160, 7, 22), stepMat); s2.position.set(-86, -55, 45); root.add(s2);
    const s2top = new THREE.Mesh(new THREE.BoxGeometry(160, 2.4, 22), new THREE.MeshLambertMaterial({ color: 0xfffbe9 })); s2top.position.set(-86, -50.6, 45); root.add(s2top);
  }

  // ===== 6. 飞瀑、水雾与池面碎光
  let waterfallMat = null;
  const mists = [];
  {
    const wfTex = tex(buildWaterfallCanvas(), { wrapT: THREE.RepeatWrapping });
    waterfallMat = new THREE.ShaderMaterial({
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: WATERFALL_FRAG,
      uniforms: { uMap: { value: wfTex }, uTime: { value: 0 } },
      transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
    });
    const wf = new THREE.Mesh(new THREE.PlaneGeometry(44, 140), waterfallMat);
    wf.position.set(136, -102, 34);
    root.add(wf);
    addGlow(136, -96, 28, 122, { h: 176, opacity: 0.27, tex: aquaGlowTex });

    // 瀑口白沫
    for (const [x, y, w, h, op] of [[136, -33, 62, 32, 0.9], [124, -38, 44, 25, 0.8], [150, -37, 40, 23, 0.8], [136, -43, 34, 18, 0.75]]) {
      addSprite(mistTex, x, y, 38, w, h, { opacity: op });
    }
    // 落水处的雾
    for (const [x, y, z, w, h, op, ph] of [
      [136, -166, 40, 140, 84, 0.8, 0.2], [110, -160, 39, 100, 64, 0.65, 1.7], [163, -162, 39, 110, 68, 0.7, 2.6],
      [136, -180, 38, 164, 82, 0.58, 3.6], [88, -176, 36, 86, 54, 0.46, 4.2],
    ]) {
      const sp = addSprite(ph > 2 ? mistTex2 : mistTex, x, y, z, w, h, { opacity: op });
      mists.push({ sprite: sp, baseX: x, baseY: y, base: op, phase: ph, amp: 8 + (ph % 2) * 6 });
    }
    // 池面碎光
    for (const [x, y, w] of [[102, -28, 14], [124, -33, 16], [113, -37, 11], [92, -32, 9]]) {
      addGlow(x, y, 28, w, { opacity: 0.8, tex: goldDustTex });
    }
    // 瀑布上方的小彩雾与飞沫
    addSprite(aquaGlowTex, 136, -90, 30, 120, 180, { opacity: 0.14, blending: THREE.AdditiveBlending });
    for (const [x, y, w] of [[128, -66, 12], [143, -86, 10], [134, -112, 14], [140, -136, 12]]) {
      addGlow(x, y, 36, w, { opacity: 0.85, tex: aquaGlowTex });
    }
  }

  // ===== 7. 浮根与垂须
  {
    const rootMat = new THREE.MeshLambertMaterial({ color: 0xd6b581 });
    const rootMossMat = new THREE.MeshLambertMaterial({ color: 0x94be8c });
    const curve = (pts) => new THREE.CatmullRomCurve3(pts.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
    const rootTube = (pts, radius, mat, seg = 16) => {
      const m = new THREE.Mesh(new THREE.TubeGeometry(curve(pts), seg, radius, 7, false), mat);
      root.add(m); return m;
    };
    rootTube([[-40, -122, -4], [-48, -140, 0], [-62, -156, 3], [-68, -174, 4]], 4.2, rootMat, 16);
    rootTube([[-66, -166, 4], [-72, -182, 5], [-64, -194, 5]], 2.4, rootMossMat, 10);
    rootTube([[20, -150, 0], [16, -166, 4], [24, -180, 6], [20, -192, 5]], 3.4, rootMat, 14);
    rootTube([[80, -146, 0], [92, -162, 4], [98, -180, 6], [94, -194, 5]], 3.7, rootMat, 14);
    rootTube([[-120, -102, -4], [-136, -120, 0], [-148, -134, 4], [-152, -152, 4]], 3.5, rootMat, 14);
    rootTube([[150, -112, -2], [162, -128, 2], [176, -140, 4], [182, -158, 4]], 3.4, rootMat, 14);
    rootTube([[-86, -112, -2], [-90, -126, 0], [-98, -138, 2], [-96, -150, 3]], 2.7, rootMossMat, 12);
    rootTube([[52, -160, 0], [48, -174, 3], [56, -186, 4], [52, -198, 4]], 2.6, rootMat, 12);
    rootTube([[118, -132, 0], [126, -148, 3], [132, -164, 5], [128, -176, 5]], 2.3, rootMossMat, 12);
    // 根尖的光珠
    for (const [x, y, w, t] of [[-68, -176, 16, aquaGlowTex], [20, -194, 13, aquaGlowTex], [94, -196, 15, goldDustTex], [-152, -154, 13, aquaGlowTex], [182, -160, 13, goldDustTex], [-97, -152, 11, goldDustTex], [52, -200, 11, aquaGlowTex]]) {
      addGlow(x, y, 8, w, { opacity: 0.85, tex: t });
    }
    // 根上的小叶簇
    for (const [x, y, z, w] of [[-62, -150, 8, 46], [96, -174, 8, 42], [-142, -130, 6, 34], [172, -144, 8, 36]]) {
      addSprite(leafTex, x, y, z, w, w, { opacity: 0.96 });
    }
  }

  // ===== 8. 浮石与小岛
  function addFloatRock(x, y, z, s, seed) {
    const r = makeRng(seed);
    const geo = new THREE.IcosahedronGeometry(1, 1);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const k = 0.8 + r() * 0.36;
      pos.setXYZ(i, pos.getX(i) * k, pos.getY(i) * k * 0.82, pos.getZ(i) * k);
    }
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, rockMat);
    m.position.set(x, y, z); m.scale.setScalar(s); m.rotation.set(r() * 0.4, r() * 2, r() * 0.3);
    root.add(m);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10, 0, TAU, 0, Math.PI / 2), mossMat);
    cap.position.set(x, y + s * 0.6, z); cap.scale.set(s * 0.92, s * 0.42, s * 0.88);
    root.add(cap);
    if (s >= 18) {
      addSprite(leafTex, x, y + s * 1.3, z + 2, s * 1.8, s * 1.8, { opacity: 0.98 });
    }
  }
  addFloatRock(-244, -86, 34, 21, 11);
  addFloatRock(252, -62, 40, 25, 12);
  addFloatRock(-176, -130, 42, 14, 13);
  addFloatRock(176, -154, 44, 15, 14);
  addFloatRock(-212, 22, 46, 11, 15);

  // ===== 9. 书舟（轻轻起伏）
  const boats = [];
  {
    const boatTex = tex(buildBoatCanvas(1));
    const addBoat = (x, y, z, size, rot) => {
      const mat = new THREE.SpriteMaterial({ map: boatTex, transparent: true, depthWrite: false, toneMapped: false });
      mat.rotation = rot;
      const sp = new THREE.Sprite(mat);
      sp.position.set(x, y, z); sp.scale.set(size, size, 1);
      root.add(sp);
      boats.push({ sp, mat, bx: x, by: y, phase: rng() * TAU, amp: 3.5 + rng() * 2.5, rot, rotAmp: 0.09 });
    };
    addBoat(-238, -20, 48, 96, -0.1);
    addBoat(250, 126, 34, 70, 0.12);
    addBoat(-132, 82, 20, 48, -0.06);
  }

  // ===== 10. 灯柱（沿路的小暖灯）
  {
    const postGeo = new THREE.CylinderGeometry(1.4, 1.9, 20, 6);
    const orbGeo = new THREE.SphereGeometry(3.5, 10, 8);
    for (const [x, y, z] of [[-150, -8, 40], [-22, -10, 40], [96, 10, 36], [164, 4, 38], [16, 22, 26]]) {
      const post = new THREE.Mesh(postGeo, porcelainWarm);
      post.position.set(x, y + 4, z); root.add(post);
      const orb = new THREE.Mesh(orbGeo, goldMat);
      orb.position.set(x, y + 15, z); root.add(orb);
      addGlow(x, y + 15, z + 4, 24, { opacity: 0.85 });
    }
  }

  let waterfallTime = 0;
  function update(t, dt) {
    waterfallTime += dt;
    if (waterfallMat) waterfallMat.uniforms.uTime.value = waterfallTime;
    // 树冠轻轻呼吸
    canopy.rotation.z = Math.sin(t * 0.33) * 0.009 + Math.sin(t * 0.17 + 1.2) * 0.006;
    canopy.position.y = 156 + Math.sin(t * 0.41 + 0.3) * 1.6;
    // 风铃
    for (const ch of chimes) {
      ch.group.rotation.z = Math.sin(t * 0.72 + ch.phase) * 0.018;
      for (const it of ch.items) {
        const a = it.axis === 'z' ? 'rotation' : 'rotation';
        it.g.rotation.z = it.axis === 'z' ? Math.sin(t * 1.25 + it.phase + ch.phase) * it.amp : it.g.rotation.z;
      }
    }
    // 闪烁
    for (const tw of twinkles) {
      tw.sprite.material.opacity = tw.base * (0.72 + 0.28 * Math.sin(t * tw.speed + tw.phase));
    }
    // 书舟
    for (const b of boats) {
      b.sp.position.y = b.by + Math.sin(t * 0.62 + b.phase) * b.amp;
      b.sp.position.x = b.bx + Math.sin(t * 0.23 + b.phase) * 4;
      b.mat.rotation = b.rot + Math.sin(t * 0.5 + b.phase) * b.rotAmp;
    }
    // 水雾
    for (const m of mists) {
      m.sprite.position.x = m.baseX + Math.sin(t * 0.4 + m.phase) * m.amp;
      m.sprite.position.y = m.baseY + Math.cos(t * 0.33 + m.phase) * 4;
      m.sprite.material.opacity = m.base * (0.78 + 0.22 * Math.sin(t * 0.7 + m.phase));
    }
    // 书页叶
    for (const lp of leafPages) {
      lp.sprite.material.rotation = lp.rot + Math.sin(t * 0.8 + lp.phase) * lp.amp;
    }
  }

  return { root, update, canopy, TOWER, DOME };
}

/* ============================================================================
 * 6.7 云层：柔亮积云与高空卷云（分层 Sprite，缓慢飘动）
 * ========================================================================== */

function createClouds(ctx) {
  const cumTex = [0, 1, 2].map((i) => makeTex(ctx, makeCloudPuffCanvas(8100 + i * 37, 512, 288), { srgb: true, wrapS: THREE.ClampToEdgeWrapping }));
  const wispTex = [0, 1].map((i) => makeTex(ctx, makeWispCanvas(8131 + i * 53, 640, 160), { srgb: true, wrapS: THREE.ClampToEdgeWrapping }));
  const ASPECT = { cum: 288 / 512, wisp: 160 / 640 };

  // x / y：画面比例；w：占画面宽度比例；z：世界景深；op：不透明度；ax：漂移幅度（占画面宽度比例）；sp：漂移角速度
  const desktop = [
    // 低处云海（左侧留给文字面板，云要亮而柔）
    { k: 'cum', i: 0, x: 0.075, y: 0.93, w: 0.44, z: -6.4, op: 0.9, ax: 0.022, sp: 0.052, ph: 0.2 },
    { k: 'cum', i: 1, x: 0.3, y: 0.985, w: 0.46, z: -6.0, op: 0.95, ax: 0.02, sp: 0.045, ph: 1.7 },
    { k: 'cum', i: 2, x: 0.47, y: 0.94, w: 0.37, z: -5.6, op: 0.88, ax: 0.018, sp: 0.04, ph: 2.9 },
    { k: 'cum', i: 0, x: 0.61, y: 0.995, w: 0.36, z: -5.3, op: 0.9, ax: 0.016, sp: 0.05, ph: 4.1 },
    { k: 'cum', i: 1, x: 0.9, y: 0.975, w: 0.42, z: -3.2, op: 0.92, ax: 0.016, sp: 0.043, ph: 5.4 },
    { k: 'cum', i: 0, x: 0.33, y: 0.8, w: 0.3, z: -3.4, op: 0.55, ax: 0.024, sp: 0.06, ph: 0.9 },
    { k: 'cum', i: 1, x: 0.16, y: 0.835, w: 0.33, z: -4.8, op: 0.6, ax: 0.02, sp: 0.048, ph: 3.3 },
    // 星球下缘与岛后，一层被晨光染亮的云
    { k: 'cum', i: 2, x: 0.56, y: 0.71, w: 0.23, z: 0.5, op: 0.5, ax: 0.02, sp: 0.055, ph: 1.2 },
    { k: 'cum', i: 0, x: 0.715, y: 0.6, w: 0.205, z: 0.9, op: 0.5, ax: 0.018, sp: 0.06, ph: 2.4 },
    { k: 'cum', i: 1, x: 0.93, y: 0.71, w: 0.24, z: -2.0, op: 0.62, ax: 0.016, sp: 0.045, ph: 4.8 },
    { k: 'cum', i: 2, x: 0.53, y: 0.115, w: 0.24, z: -4.0, op: 0.5, ax: 0.02, sp: 0.04, ph: 3.8 },
    { k: 'cum', i: 0, x: 0.985, y: 0.34, w: 0.2, z: -4.3, op: 0.52, ax: 0.015, sp: 0.05, ph: 5.9 },
    { k: 'cum', i: 1, x: 0.075, y: 0.12, w: 0.24, z: -5.8, op: 0.55, ax: 0.02, sp: 0.042, ph: 2.1 },
    // 前景的薄云（在岛与星球之前）
    { k: 'cum', i: 2, x: 0.695, y: 0.895, w: 0.28, z: 4.6, op: 0.42, ax: 0.022, sp: 0.06, ph: 4.4 },
    { k: 'cum', i: 0, x: 0.975, y: 0.79, w: 0.22, z: 4.2, op: 0.44, ax: 0.018, sp: 0.05, ph: 1.3 },
    // 高空卷云
    { k: 'wisp', i: 0, x: 0.62, y: 0.06, w: 0.32, z: -5.2, op: 0.55, ax: 0.026, sp: 0.036, ph: 0.5 },
    { k: 'wisp', i: 1, x: 0.14, y: 0.35, w: 0.33, z: -6.0, op: 0.42, ax: 0.02, sp: 0.03, ph: 2.6 },
    { k: 'wisp', i: 0, x: 0.87, y: 0.13, w: 0.27, z: -4.6, op: 0.42, ax: 0.022, sp: 0.04, ph: 4.2 },
    { k: 'wisp', i: 1, x: 0.47, y: 0.37, w: 0.2, z: -6.2, op: 0.3, ax: 0.02, sp: 0.032, ph: 1.4 },
    { k: 'wisp', i: 0, x: 0.4, y: 0.59, w: 0.25, z: -5.4, op: 0.34, ax: 0.018, sp: 0.035, ph: 5.1 },
  ];
  const mobile = [
    { k: 'cum', i: 0, x: 0.04, y: 0.8, w: 0.68, z: -5.2, op: 0.82, ax: 0.04, sp: 0.05, ph: 0.2 },
    { k: 'cum', i: 1, x: 0.95, y: 0.79, w: 0.72, z: -4.8, op: 0.86, ax: 0.035, sp: 0.043, ph: 1.8 },
    { k: 'cum', i: 2, x: 0.5, y: 0.9, w: 0.72, z: -4.6, op: 0.82, ax: 0.03, sp: 0.04, ph: 3.2 },
    { k: 'cum', i: 0, x: 0.08, y: 0.61, w: 0.46, z: -3.6, op: 0.56, ax: 0.045, sp: 0.055, ph: 2.5 },
    { k: 'cum', i: 1, x: 0.94, y: 0.3, w: 0.42, z: -3.8, op: 0.5, ax: 0.04, sp: 0.05, ph: 4.3 },
    { k: 'cum', i: 2, x: 0.68, y: 0.7, w: 0.44, z: -0.6, op: 0.55, ax: 0.04, sp: 0.06, ph: 1.1 },
    { k: 'cum', i: 0, x: 0.1, y: 0.1, w: 0.46, z: -5.0, op: 0.52, ax: 0.045, sp: 0.045, ph: 5.2 },
    { k: 'cum', i: 2, x: 0.5, y: 0.755, w: 0.5, z: 4.4, op: 0.36, ax: 0.04, sp: 0.06, ph: 3.7 },
    { k: 'wisp', i: 0, x: 0.42, y: 0.09, w: 0.58, z: -5.4, op: 0.5, ax: 0.05, sp: 0.036, ph: 0.4 },
    { k: 'wisp', i: 1, x: 0.06, y: 0.42, w: 0.54, z: -5.0, op: 0.32, ax: 0.04, sp: 0.032, ph: 2.7 },
    { k: 'wisp', i: 0, x: 0.9, y: 0.4, w: 0.42, z: -4.8, op: 0.36, ax: 0.04, sp: 0.036, ph: 1.5 },
  ];

  const groups = { desktop: new THREE.Group(), mobile: new THREE.Group() };
  const sets = { desktop: [], mobile: [] };
  for (const mode of ['desktop', 'mobile']) {
    const list = mode === 'desktop' ? desktop : mobile;
    groups[mode].name = 'clouds-' + mode;
    for (const d of list) {
      const map = d.k === 'cum' ? cumTex[d.i] : wispTex[d.i];
      const mat = new THREE.SpriteMaterial({
        map, transparent: true, opacity: d.op, depthWrite: false, toneMapped: false,
        blending: THREE.NormalBlending, color: d.k === 'cum' ? 0xffffff : 0xfffbf0,
      });
      const sp = new THREE.Sprite(mat);
      sp.frustumCulled = false;
      groups[mode].add(sp);
      sets[mode].push({ sp, mat, d, baseX: 0, baseY: 0, ampX: 0 });
    }
  }
  let active = 'desktop';

  function setLayout(layout, w, h) {
    active = layout.mobile ? 'mobile' : 'desktop';
    groups.desktop.visible = active === 'desktop';
    groups.mobile.visible = active === 'mobile';
    for (const mode of ['desktop', 'mobile']) {
      for (const it of sets[mode]) {
        const d = it.d;
        const wPx = d.w * w;
        const hPx = wPx * ASPECT[d.k];
        const wpp = wppAt(d.z, h);
        it.baseX = (d.x * w - w / 2) * wpp;
        it.baseY = (h / 2 - d.y * h) * wpp;
        it.ampX = d.ax * w * wpp;
        it.sp.position.set(it.baseX, it.baseY, d.z);
        it.sp.scale.set(wPx * wpp, hPx * wpp, 1);
        it.mat.opacity = d.op;
        it.mat.rotation = d.k === 'wisp' ? (d.i ? -0.06 : 0.05) : 0;
      }
    }
  }
  function update(t) {
    for (const it of sets[active]) {
      const d = it.d;
      const sway = Math.sin(t * d.sp + d.ph);
      it.sp.position.x = it.baseX + sway * it.ampX;
      it.sp.position.y = it.baseY + Math.sin(t * d.sp * 0.7 + d.ph * 1.7) * it.ampX * 0.18;
    }
  }
  return { groups, setLayout, update };
}

/* ============================================================================
 * 6.8 页鲼：纸页般扁平的鳐骨生灵，翼尖在风里轻轻起伏
 * ========================================================================== */

const MANTA_VERT = /* glsl */ `
  varying vec2 vUv;
  uniform float uTime;
  uniform float uPhase;
  uniform float uFlap;
  void main() {
    vUv = uv;
    vec3 p = position;
    float wing = smoothstep(0.03, 0.5, abs(p.x));
    float ang = sin(uTime * uFlap + uPhase + abs(p.x) * 2.4) * 0.36 * wing;
    p.z += p.x * sin(ang) * 2.6;
    p.x *= cos(ang);
    p.y += sin(uTime * uFlap + uPhase) * 0.035 * wing * sign(p.x);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;

const MANTA_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D uMap;
  uniform float uOpacity;
  uniform float uTime;
  uniform vec3 uTint;
  varying vec2 vUv;
  void main() {
    vec4 t = texture2D(uMap, vUv);
    if (t.a < 0.012) discard;
    vec3 col = t.rgb;
    // 纸的透光：外翼被晨光轻轻提亮，并有一道缓慢游走的柔光
    float edge = smoothstep(0.22, 0.48, abs(vUv.x - 0.5));
    col += vec3(0.10, 0.085, 0.045) * edge;
    float sheen = smoothstep(0.08, 0.0, abs((vUv.x + vUv.y * 0.5) - (0.25 + 0.6 * fract(uTime * 0.045))));
    col += vec3(0.10, 0.09, 0.05) * sheen;
    gl_FragColor = vec4(min(col * uTint, vec3(1.0)), t.a * uOpacity);
  }
`;

function createPageRays(ctx) {
  const texs = [0, 1].map((i) => makeTex(ctx, buildMantaCanvas(i), { srgb: false, wrapS: THREE.ClampToEdgeWrapping }));
  const groups = { desktop: new THREE.Group(), mobile: new THREE.Group() };
  // x/y 为画面比例；w 为翼展占画面宽度的比例
  const desktop = [
    { x: 0.548, y: 0.525, w: 0.112, z: 3.4, rot: -0.17, t: 0, flap: 1.45, ph: 0.2, ax: 0.038, ay: 0.028, sx: 0.115, sy: 0.19, rotAmp: 0.12, op: 0.97 },
    { x: 0.862, y: 0.445, w: 0.068, z: 2.8, rot: 0.2, t: 1, flap: 1.8, ph: 2.1, ax: 0.03, ay: 0.022, sx: 0.15, sy: 0.23, rotAmp: 0.14, op: 0.95 },
    { x: 0.492, y: 0.235, w: 0.05, z: 1.6, rot: 0.1, t: 0, flap: 2.0, ph: 4.3, ax: 0.026, ay: 0.02, sx: 0.16, sy: 0.22, rotAmp: 0.15, op: 0.9 },
    { x: 0.605, y: 0.675, w: 0.052, z: 3.8, rot: -0.12, t: 1, flap: 2.1, ph: 3.2, ax: 0.028, ay: 0.018, sx: 0.18, sy: 0.24, rotAmp: 0.16, op: 0.92 },
    { x: 0.78, y: 0.345, w: 0.038, z: 2.2, rot: 0.24, t: 0, flap: 2.3, ph: 5.4, ax: 0.025, ay: 0.018, sx: 0.17, sy: 0.25, rotAmp: 0.17, op: 0.85 },
    { x: 0.955, y: 0.575, w: 0.042, z: 3.0, rot: -0.24, t: 0, flap: 2.0, ph: 1.0, ax: 0.02, ay: 0.015, sx: 0.14, sy: 0.22, rotAmp: 0.14, op: 0.88 },
  ];
  const mobile = [
    { x: 0.20, y: 0.43, w: 0.16, z: 3.0, rot: -0.16, t: 0, flap: 1.5, ph: 0.3, ax: 0.04, ay: 0.024, sx: 0.12, sy: 0.2, rotAmp: 0.12, op: 0.97 },
    { x: 0.89, y: 0.355, w: 0.1, z: 2.6, rot: 0.2, t: 1, flap: 1.8, ph: 2.3, ax: 0.03, ay: 0.02, sx: 0.15, sy: 0.24, rotAmp: 0.14, op: 0.95 },
    { x: 0.145, y: 0.265, w: 0.09, z: 1.8, rot: 0.12, t: 0, flap: 2.0, ph: 4.6, ax: 0.03, ay: 0.018, sx: 0.16, sy: 0.23, rotAmp: 0.15, op: 0.9 },
    { x: 0.49, y: 0.37, w: 0.07, z: 3.4, rot: -0.12, t: 1, flap: 2.1, ph: 3.4, ax: 0.028, ay: 0.018, sx: 0.18, sy: 0.24, rotAmp: 0.16, op: 0.9 },
    { x: 0.905, y: 0.175, w: 0.06, z: 2.2, rot: 0.22, t: 0, flap: 2.3, ph: 5.8, ax: 0.022, ay: 0.016, sx: 0.17, sy: 0.25, rotAmp: 0.17, op: 0.86 },
  ];
  const sets = { desktop: [], mobile: [] };
  const geo = new THREE.PlaneGeometry(1, 1, 36, 14);
  for (const mode of ['desktop', 'mobile']) {
    const list = mode === 'desktop' ? desktop : mobile;
    for (const d of list) {
      const mat = new THREE.ShaderMaterial({
        vertexShader: MANTA_VERT, fragmentShader: MANTA_FRAG,
        uniforms: { uMap: { value: texs[d.t] }, uTime: { value: 0 }, uPhase: { value: d.ph }, uFlap: { value: d.flap }, uOpacity: { value: d.op }, uTint: { value: new THREE.Vector3(1, 1, 1) } },
        transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false;
      mesh.rotation.z = d.rot;
      groups[mode].add(mesh);
      sets[mode].push({ mesh, mat, d, bx: 0, by: 0, ax: 0, ay: 0 });
    }
    groups[mode].visible = false;
  }
  let active = 'desktop';

  function setLayout(layout, w, h) {
    active = layout.mobile ? 'mobile' : 'desktop';
    groups.desktop.visible = active === 'desktop';
    groups.mobile.visible = active === 'mobile';
    for (const mode of ['desktop', 'mobile']) {
      for (const it of sets[mode]) {
        const d = it.d;
        const wpp = wppAt(d.z, h);
        it.bx = (d.x * w - w / 2) * wpp;
        it.by = (h / 2 - d.y * h) * wpp;
        it.ax = d.ax * w * wpp;
        it.ay = d.ay * h * wpp;
        const ww = d.w * w * wpp;
        it.mesh.scale.set(ww, ww * 0.5, ww * 0.5);
        it.mesh.position.set(it.bx, it.by, d.z);
        it.mat.uniforms.uOpacity.value = d.op;
        it.mesh.visible = true;
      }
    }
  }
  function update(t) {
    for (const it of sets[active]) {
      const d = it.d;
      it.mesh.position.x = it.bx + Math.sin(t * d.sx + d.ph) * it.ax + Math.sin(t * d.sx * 0.37 + 1.2) * it.ax * 0.4;
      it.mesh.position.y = it.by + Math.sin(t * d.sy + d.ph * 1.6) * it.ay + Math.sin(t * d.sy * 0.43) * it.ay * 0.35;
      it.mesh.position.z = d.z + Math.sin(t * 0.17 + d.ph) * 0.35;
      it.mesh.rotation.z = d.rot + Math.sin(t * 0.21 + d.ph) * d.rotAmp;
      it.mesh.rotation.y = Math.sin(t * 0.17 + d.ph * 0.8) * 0.14;
      it.mat.uniforms.uTime.value = t;
    }
  }
  function setTint(t) {
    for (const mode of ['desktop', 'mobile']) for (const it of sets[mode]) it.mat.uniforms.uTint.value.set(t[0], t[1], t[2]);
  }
  return { groups, setLayout, update, setTint };
}

/* ============================================================================
 * 6.9 气泡与柔光尘埃：两份 GPU 点云（顶点着色器里完成上升 / 摆动 / 闪烁）
 * ========================================================================== */

function makeBubbleSpecs(mode) {
  const rng = makeRng(mode === 'desktop' ? 711 : 733);
  const list = [];
  const n = mode === 'desktop' ? 34 : 24;
  for (let i = 0; i < n; i++) {
    const big = i % 8 === 0;
    list.push({
      fx: mode === 'desktop' ? 0.40 + rng() * 0.62 : 0.05 + rng() * 0.95,
      fy: mode === 'desktop' ? 0.14 + rng() * 0.8 : 0.12 + rng() * 0.62,
      z: -1.2 + rng() * 5.4,
      size: mode === 'desktop' ? (big ? 24 + rng() * 16 : 6 + rng() * 13) : (big ? 16 + rng() * 10 : 5 + rng() * 8),
      rise: 3.0 + rng() * 5.0,
      phase: rng(),
      speed: 0.012 + rng() * 0.022,
      sway: 0.08 + rng() * 0.28,
    });
  }
  if (mode === 'desktop') {
    for (let i = 0; i < 7; i++) {
      list.push({ fx: 0.03 + rng() * 0.36, fy: 0.35 + rng() * 0.55, z: -1 + rng() * 4, size: 4 + rng() * 7, rise: 2.5 + rng() * 3.5, phase: rng(), speed: 0.012 + rng() * 0.018, sway: 0.06 + rng() * 0.16 });
    }
  }
  return list;
}

function makeDustSpecs(mode) {
  const rng = makeRng(mode === 'desktop' ? 881 : 883);
  const n = mode === 'desktop' ? 170 : 110;
  const list = [];
  for (let i = 0; i < n; i++) {
    const left = mode === 'desktop' && rng() > 0.82;
    list.push({
      fx: left ? rng() * 0.38 : (mode === 'desktop' ? 0.36 + rng() * 0.68 : rng()),
      fy: 0.03 + rng() * 0.94,
      z: -3.2 + rng() * 8.2,
      size: 1.6 + rng() * 4.4,
      phase: rng(),
      warm: rng() < 0.45 ? 1 : 0,
      twinkle: 0.5 + rng() * 1.6,
    });
  }
  return list;
}

function createMotes(ctx) {
  const group = new THREE.Group();
  group.name = 'motes';
  const uTime = { value: 0 };
  const uDpr = { value: 1 };
  const uSizeMul = { value: 1 };
  const CLAMP = THREE.ClampToEdgeWrapping;
  const bubbleTex = makeTex(ctx, buildBubbleCanvas(), { srgb: false, wrapS: CLAMP, wrapT: CLAMP });
  const dustTex = makeTex(ctx, radialGlowCanvas(64, [
    [0, 'rgba(255,255,250,1)'], [0.32, 'rgba(255,252,236,0.85)'], [1, 'rgba(255,246,220,0)'],
  ]), { srgb: false, wrapS: CLAMP, wrapT: CLAMP });

  const bubbleSpec = { desktop: makeBubbleSpecs('desktop'), mobile: makeBubbleSpecs('mobile') };
  const dustSpec = { desktop: makeDustSpecs('desktop'), mobile: makeDustSpecs('mobile') };
  const maxB = Math.max(bubbleSpec.desktop.length, bubbleSpec.mobile.length);
  const maxD = Math.max(dustSpec.desktop.length, dustSpec.mobile.length);

  // ——— 气泡点云
  const bGeo = new THREE.BufferGeometry();
  const bPos = new Float32Array(maxB * 3), bPhase = new Float32Array(maxB), bSpeed = new Float32Array(maxB);
  const bRise = new Float32Array(maxB), bSway = new Float32Array(maxB), bSize = new Float32Array(maxB);
  bGeo.setAttribute('position', new THREE.BufferAttribute(bPos, 3));
  bGeo.setAttribute('aPhase', new THREE.BufferAttribute(bPhase, 1));
  bGeo.setAttribute('aSpeed', new THREE.BufferAttribute(bSpeed, 1));
  bGeo.setAttribute('aRise', new THREE.BufferAttribute(bRise, 1));
  bGeo.setAttribute('aSway', new THREE.BufferAttribute(bSway, 1));
  bGeo.setAttribute('aSize', new THREE.BufferAttribute(bSize, 1));
  const bMat = new THREE.ShaderMaterial({
    uniforms: { uTime, uDpr, uSizeMul, uMap: { value: bubbleTex } },
    vertexShader: /* glsl */ `
      uniform float uTime; uniform float uDpr; uniform float uSizeMul;
      attribute float aPhase; attribute float aSpeed; attribute float aRise; attribute float aSway; attribute float aSize;
      varying float vAlpha;
      void main() {
        float u = fract(aPhase + uTime * aSpeed);
        vec3 p = position;
        p.y += (u - 0.5) * aRise;
        p.x += sin(uTime * 0.33 + aPhase * 41.0) * aSway;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        vAlpha = smoothstep(0.0, 0.12, u) * (1.0 - smoothstep(0.86, 1.0, u));
        gl_PointSize = aSize * uSizeMul * uDpr;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform sampler2D uMap;
      varying float vAlpha;
      void main() {
        vec4 t = texture2D(uMap, vec2(gl_PointCoord.x, 1.0 - gl_PointCoord.y));
        gl_FragColor = vec4(t.rgb, t.a * vAlpha);
      }
    `,
    transparent: true, depthWrite: false, depthTest: true, blending: THREE.NormalBlending, toneMapped: false,
  });
  const bubbles = new THREE.Points(bGeo, bMat);
  bubbles.frustumCulled = false;
  group.add(bubbles);

  // ——— 柔光尘埃点云（加色）
  const dGeo = new THREE.BufferGeometry();
  const dPos = new Float32Array(maxD * 3), dPhase = new Float32Array(maxD), dSize = new Float32Array(maxD);
  const dWarm = new Float32Array(maxD), dTw = new Float32Array(maxD);
  dGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3));
  dGeo.setAttribute('aPhase', new THREE.BufferAttribute(dPhase, 1));
  dGeo.setAttribute('aSize', new THREE.BufferAttribute(dSize, 1));
  dGeo.setAttribute('aWarm', new THREE.BufferAttribute(dWarm, 1));
  dGeo.setAttribute('aTwinkle', new THREE.BufferAttribute(dTw, 1));
  const dMat = new THREE.ShaderMaterial({
    uniforms: { uTime, uDpr, uSizeMul, uMap: { value: dustTex } },
    vertexShader: /* glsl */ `
      uniform float uTime; uniform float uDpr; uniform float uSizeMul;
      attribute float aPhase; attribute float aSize; attribute float aWarm; attribute float aTwinkle;
      varying float vAlpha; varying float vWarm;
      void main() {
        vec3 p = position;
        p.x += sin(uTime * 0.13 + aPhase * 23.0) * 0.14;
        p.y += sin(uTime * 0.1 + aPhase * 31.0) * 0.18;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float tw = 0.5 + 0.5 * sin(uTime * aTwinkle + aPhase * 57.0);
        vAlpha = 0.28 + 0.72 * tw;
        vWarm = aWarm;
        gl_PointSize = aSize * uSizeMul * uDpr;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform sampler2D uMap;
      varying float vAlpha; varying float vWarm;
      void main() {
        float a = texture2D(uMap, gl_PointCoord).a;
        vec3 c = mix(vec3(0.82, 0.98, 1.0), vec3(1.0, 0.90, 0.66), vWarm);
        gl_FragColor = vec4(c, a * a * vAlpha);
      }
    `,
    transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, toneMapped: false,
  });
  const dust = new THREE.Points(dGeo, dMat);
  dust.frustumCulled = false;
  group.add(dust);

  function setLayout(layout, w, h, dpr) {
    const mode = layout.mobile ? 'mobile' : 'desktop';
    uDpr.value = dpr || 1;
    uSizeMul.value = layout.mobile ? 0.82 : 1;
    const bs = bubbleSpec[mode];
    for (let i = 0; i < maxB; i++) {
      const sp = bs[Math.min(i, bs.length - 1)];
      const wpp = wppAt(sp.z, h);
      bPos[i * 3] = (sp.fx * w - w / 2) * wpp;
      bPos[i * 3 + 1] = (h / 2 - sp.fy * h) * wpp;
      bPos[i * 3 + 2] = sp.z;
      bPhase[i] = sp.phase; bSpeed[i] = sp.speed; bRise[i] = sp.rise; bSway[i] = sp.sway; bSize[i] = sp.size;
    }
    bGeo.setDrawRange(0, bs.length);
    for (const k of ['position', 'aPhase', 'aSpeed', 'aRise', 'aSway', 'aSize']) bGeo.attributes[k].needsUpdate = true;

    const ds = dustSpec[mode];
    for (let i = 0; i < maxD; i++) {
      const sp = ds[Math.min(i, ds.length - 1)];
      const wpp = wppAt(sp.z, h);
      dPos[i * 3] = (sp.fx * w - w / 2) * wpp;
      dPos[i * 3 + 1] = (h / 2 - sp.fy * h) * wpp;
      dPos[i * 3 + 2] = sp.z;
      dPhase[i] = sp.phase; dSize[i] = sp.size; dWarm[i] = sp.warm; dTw[i] = sp.twinkle;
    }
    dGeo.setDrawRange(0, ds.length);
    for (const k of ['position', 'aPhase', 'aSize', 'aWarm', 'aTwinkle']) dGeo.attributes[k].needsUpdate = true;
  }
  function update(t) { uTime.value = t; }
  return { group, setLayout, update };
}

/* ============================================================================
 * 6.10 天空小生灵：远鸟、飘散的游页
 * ========================================================================== */

function createSkyLife(ctx) {
  const birdTex = makeTex(ctx, buildBirdCanvas(), { srgb: true, wrapS: THREE.ClampToEdgeWrapping });
  const pageTex = makeTex(ctx, buildPageSheetCanvas(), { srgb: true, wrapS: THREE.ClampToEdgeWrapping });
  const groups = { desktop: new THREE.Group(), mobile: new THREE.Group() };
  const sets = { desktop: [], mobile: [] };

  // [x, y, size, phase, z, kind] —— 'b' 鸟 / 'p' 游页
  const desktop = [
    ['b', 0.497, 0.138, 26, 0.3, 0.6], ['b', 0.521, 0.162, 22, 1.6, 0.2], ['b', 0.474, 0.175, 18, 2.8, 0.9], ['b', 0.543, 0.12, 16, 4.0, 0.5],
    ['b', 0.835, 0.235, 22, 1.1, 1.0], ['b', 0.862, 0.214, 17, 2.2, 0.7], ['b', 0.889, 0.245, 14, 3.3, 0.4],
    ['b', 0.395, 0.31, 15, 4.9, 0.3],
    ['p', 0.468, 0.43, 26, 0.4, 2.4], ['p', 0.59, 0.195, 20, 1.9, 2.0], ['p', 0.80, 0.285, 22, 3.0, 2.6],
    ['p', 0.925, 0.535, 24, 4.2, 2.8], ['p', 0.535, 0.74, 28, 5.1, 3.0], ['p', 0.685, 0.085, 22, 2.5, 2.1],
    ['p', 0.895, 0.325, 18, 0.8, 2.2], ['p', 0.62, 0.62, 18, 3.7, 3.2],
  ];
  const mobile = [
    ['b', 0.16, 0.2, 18, 0.4, 0.5], ['b', 0.205, 0.225, 15, 1.8, 0.2], ['b', 0.24, 0.19, 12, 3.1, 0.8],
    ['p', 0.12, 0.47, 20, 0.5, 2.4], ['p', 0.86, 0.36, 20, 1.7, 2.2], ['p', 0.58, 0.335, 17, 2.9, 2.7], ['p', 0.93, 0.6, 16, 4.1, 2.6],
  ];
  for (const mode of ['desktop', 'mobile']) {
    const list = mode === 'desktop' ? desktop : mobile;
    for (const d of list) {
      const [kind, fx, fy, size, ph, z] = d;
      const mat = new THREE.SpriteMaterial({
        map: kind === 'b' ? birdTex : pageTex, transparent: true, depthWrite: false, toneMapped: false,
        opacity: kind === 'b' ? 0.82 : 0.92,
      });
      const sp = new THREE.Sprite(mat);
      sp.frustumCulled = false;
      groups[mode].add(sp);
      sets[mode].push({ sp, mat, kind, fx, fy, size, ph, z, bwx: 0, bwy: 0, bw: 0 });
    }
    groups[mode].visible = false;
  }
  let active = 'desktop';
  function setLayout(layout, w, h) {
    active = layout.mobile ? 'mobile' : 'desktop';
    groups.desktop.visible = active === 'desktop';
    groups.mobile.visible = active === 'mobile';
    for (const it of sets[active]) {
      const wpp = wppAt(it.z, h);
      it.bwx = (it.fx * w - w / 2) * wpp;
      it.bwy = (h / 2 - it.fy * h) * wpp;
      it.bw = it.size * wpp;
      it.sp.position.set(it.bwx, it.bwy, it.z);
      if (it.kind === 'p') it.sp.scale.set(it.bw, it.bw * 1.25, 1);
      else it.sp.scale.set(it.bw, it.bw, 1);
    }
  }
  function update(t) {
    for (const it of sets[active]) {
      const s = (it.fx * 19 + it.ph * 13) % 1;
      if (it.kind === 'b') {
        it.sp.position.x = it.bwx + Math.sin(t * 0.11 + it.ph) * it.bw * 1.5 + Math.sin(t * 0.31 + it.ph) * it.bw * 0.35;
        it.sp.position.y = it.bwy + Math.sin(t * 0.34 + it.ph * 2.0) * it.bw * 0.42;
        it.mat.rotation = Math.sin(t * 0.7 + it.ph * 3.0) * 0.14;
      } else {
        it.sp.position.x = it.bwx + Math.sin(t * 0.17 + it.ph) * it.bw * 1.3;
        it.sp.position.y = it.bwy + Math.sin(t * 0.26 + it.ph * 1.7) * it.bw * 0.9;
        it.mat.rotation = Math.sin(t * 0.42 + it.ph * 2.3) * 0.42 + it.ph * 0.3;
      }
    }
  }
  return { groups, setLayout, update };
}

/* ============================================================================
 * 6.11 三种天光：晨 / 暮 / 夜（setMood 用；默认 day）
 * ========================================================================== */

const MOODS = {
  day: {
    sky: { topL: '#fbf2d2', topR: '#58c7e9', bottom: '#c3f3e8', mint: '#9aedd8', warm: '#ffe5a6' },
    sun: [0.27, 0.805], planetSun: [-0.58, 0.52, 0.62], exposure: 0.95,
    ambient: ['#cfeaf2', 1.05], direct: ['#fff0cc', 2.4],
    tint: [1, 1, 1], rayTint: [1, 1, 1], rayAmt: 1, rainbowAmt: 1,
  },
  dusk: {
    sky: { topL: '#ffe6b8', topR: '#e9939a', bottom: '#ffdcb7', mint: '#ffc0a6', warm: '#ffc97e' },
    sun: [0.24, 0.71], planetSun: [-0.78, 0.26, 0.58], exposure: 0.93,
    ambient: ['#ead6da', 0.94], direct: ['#ffcf9d', 2.15],
    tint: [1, 0.85, 0.75], rayTint: [0.94, 0.82, 0.74], rayAmt: 0.9, rainbowAmt: 0.85,
  },
  night: {
    sky: { topL: '#3f6f95', topR: '#153d60', bottom: '#6d99ac', mint: '#3c708b', warm: '#cbd9b6' },
    sun: [0.2, 0.84], planetSun: [-0.46, 0.38, 0.78], exposure: 0.68,
    ambient: ['#9ec1e4', 0.8], direct: ['#d7e9ff', 1.7],
    tint: [0.24, 0.31, 0.52], rayTint: [0.56, 0.67, 0.82], rayAmt: 0.6, rainbowAmt: 0.35,
  },
};

/* ============================================================================
 * 7. 构图（设计像素 → 世界坐标）
 * ========================================================================== */

/**
 * 桌面：星球居右上，浮岛在右下，左侧留给文字玻璃片。
 * 手机：星球靠上，浮岛居中，下方 25% 留给标题与按钮。
 */
function computeLayout(w, h) {
  const mobile = w < 700 || w / h < 0.72;
  if (mobile) {
    // 手机：星球略靠上，浮岛抬到 32%–63% 高度带；下方约 35% 留给标题、说明与按钮
    const r = Math.min(w * 0.286, h * 0.136);
    return {
      mobile,
      sun: [0.14, 0.86],
      planet: { cx: w * 0.61, cy: h * 0.235, r, z: -2.2, ringScale: 0.926 },
      island: { cx: w * 0.605, cy: h * 0.51, z: 1.9, s: w / 760 },
    };
  }
  const r = Math.min(h * 0.3, w * 0.19);
  return {
    mobile,
    sun: [0.27, 0.805],
    planet: { cx: w * 0.662, cy: h * 0.345, r, z: PLANET_Z, ringScale: 1 },
    island: { cx: w * 0.747, cy: h * 0.752, z: 2.2, s: Math.min(h / 900, w / 1280) * 1.1 },
  };
}

/* ============================================================================
 * 8. createTitleStage — 对外接口
 * ========================================================================== */

const INTERACTIVE_SELECTOR = 'button,a,input,select,textarea,label,summary,[role="button"],[data-no-stage-drag]';

export function createTitleStage(canvas, options = {}) {
  const noop = () => {};
  const dead = (readyPromise, error) => ({
    ok: false,
    ready: readyPromise || Promise.resolve(false),
    start: noop, stop: noop, setEnabled: noop, setMood: noop, resize: noop,
    getInfo: () => ({ ok: false, error: error || null }),
    dispose: noop,
  });

  if (!canvas || typeof canvas.getContext !== 'function') return dead(null, 'canvas element required');

  // 同一张画布重复创建时，先优雅地释放上一个实例
  try {
    const prev = canvas.__qilanTitleStage;
    if (prev && typeof prev.dispose === 'function') prev.dispose();
  } catch { /* ignore */ }

  let resolveReady;
  const ready = new Promise((res) => { resolveReady = res; });

  const prefersReduced = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const reducedMotion = options.reducedMotion === true || (options.reducedMotion !== false && prefersReduced);
  const dragRoot = options.dragRoot && typeof options.dragRoot.addEventListener === 'function'
    ? options.dragRoot : canvas;

  const state = {
    ok: false, disposed: false, enabled: true, wantRunning: false,
    raf: 0, running: false, lastTs: 0, time: 0,
    w: 0, h: 0, dpr: 1, frames: 0, frameMs: 0, drawCalls: 0, triangles: 0,
  };
  const ctx = { textures: new Set(), aniso: 4 };
  const listeners = [];
  const listen = (target, type, fn, opts) => {
    target.addEventListener(type, fn, opts);
    listeners.push([target, type, fn, opts]);
  };
  const view = {
    yaw: 0, pitch: 0, tYaw: 0, tPitch: 0, vYaw: 0, vPitch: 0,
    dragging: false, pointerId: null, lastX: 0, lastY: 0, lastT: 0, lastMove: 0,
  };
  // 星球自转：拖动时指针直接驱动 angle；松手按 inertia 衰减；cloudDrift 只是相对云漂移。
  const spin = {
    angle: SPIN0, inertia: 0, cloudDrift: 0,
    dragging: false, pointerId: null,
    lastX: 0, lastY: 0, lastT: 0, startX: 0, startY: 0, startT: 0,
    moved: 0, velocity: 0,
  };

  let renderer = null, scene = null, camera = null, sky = null, planet = null, island = null;
  let clouds = null, rays = null, motes = null, skylife = null;
  let layout = null, ro = null;
  let prevCursor = '', prevTouchAction = '';
  let mood = 'day';
  let moodMats = [];
  let ambientLight = null, sunLight = null;

  function measureSize() {
    let w = 0, h = 0;
    try { const rect = canvas.getBoundingClientRect(); w = rect.width; h = rect.height; } catch { /* ignore */ }
    if (!w) w = canvas.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 0) || 1440;
    if (!h) h = canvas.clientHeight || (typeof window !== 'undefined' ? window.innerHeight : 0) || 900;
    return { w: Math.max(2, Math.round(w)), h: Math.max(2, Math.round(h)) };
  }

  // ————— 初始化（任何一步失败都优雅降级）
  try {
    // 先自己拿 WebGL2 上下文：失败时安静降级，不让 Three 往控制台打 error
    let gl = null;
    try {
      gl = canvas.getContext('webgl2', {
        alpha: false, antialias: true, depth: true, stencil: false, powerPreference: 'high-performance',
      });
    } catch { gl = null; }
    if (!gl) throw new Error('WebGL2 context unavailable');
    renderer = new THREE.WebGLRenderer({
      canvas, context: gl, antialias: true, alpha: false, depth: true, stencil: false,
      powerPreference: 'high-performance',
    });
    if (!renderer || !renderer.getContext()) throw new Error('WebGL context unavailable');
    renderer.setClearColor(0xcdeef1, 1);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.autoClear = true;
    ctx.aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy ? renderer.capabilities.getMaxAnisotropy() : 4);

    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(CAM_FOV, 1, 0.5, 140);
    camera.position.set(0, 0, CAM_DIST);
    camera.lookAt(0, 0, 0);

    sky = createSky(ctx);
    scene.add(sky.mesh);

    planet = createPlanetSystem(ctx);
    scene.add(planet.root);

    // 一盏方向光（左上前方的晨光）+ 环境光 —— 只给岛上的白瓷/木/石上色
    ambientLight = new THREE.AmbientLight(0xcfeaf2, 1.05);
    sunLight = new THREE.DirectionalLight(0xfff0cc, 2.4);
    sunLight.position.set(-9, 12, 15);
    scene.add(ambientLight, sunLight);

    island = createIsland(ctx);
    scene.add(island.root);

    clouds = createClouds(ctx);
    scene.add(clouds.groups.desktop, clouds.groups.mobile);

    rays = createPageRays(ctx);
    scene.add(rays.groups.desktop, rays.groups.mobile);

    motes = createMotes(ctx);
    scene.add(motes.group);

    skylife = createSkyLife(ctx);
    scene.add(skylife.groups.desktop, skylife.groups.mobile);

    // 收集可随天光染色的材质（发光体已标 noMoodTint，shader 各自处理）
    {
      const seen = new Set();
      scene.traverse((o) => {
        const list = Array.isArray(o.material) ? o.material : (o.material ? [o.material] : []);
        for (const m of list) {
          if (!m || m.isShaderMaterial || !m.color || m.userData.noMoodTint || seen.has(m)) continue;
          seen.add(m);
          moodMats.push({ m, base: m.color.clone() });
        }
      });
    }

    // ——— 尺寸 & 布局
    function applyLayout() {
      const { w, h } = state;
      layout = computeLayout(w, h);
      sky.uniforms.uAspect.value = w / h;
      sky.uniforms.uSun.value.set(layout.sun[0], layout.sun[1]);
      const p = layout.planet;
      const wpp = wppAt(p.z, h);
      planet.root.position.set((p.cx - w / 2) * wpp, (h / 2 - p.cy) * wpp, p.z);
      planet.root.scale.setScalar(wpp * (p.r / PLANET_R));
      planet.ringTilt.scale.setScalar(p.ringScale);

      const isl = layout.island;
      const iwpp = wppAt(isl.z, h);
      island.root.position.set((isl.cx - w / 2) * iwpp, (h / 2 - isl.cy) * iwpp, isl.z);
      island.root.scale.setScalar(iwpp * isl.s);

      clouds.setLayout(layout, w, h);
      rays.setLayout(layout, w, h);
      motes.setLayout(layout, w, h, state.dpr);
      skylife.setLayout(layout, w, h);
    }

    function applySize(w, h) {
      state.w = w; state.h = h;
      state.dpr = Math.min((typeof window !== 'undefined' && window.devicePixelRatio) || 1, 1.5);
      renderer.setPixelRatio(state.dpr);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      applyLayout();
    }

    // ——— 镜头：轻摆 + 拖动环视 + 惯性 + 缓慢回正
    function updateCamera(dt, t, animate) {
      if (!view.dragging) {
        view.tYaw = clamp(view.tYaw + view.vYaw * dt, -MAX_YAW, MAX_YAW);
        view.tPitch = clamp(view.tPitch + view.vPitch * dt, -MAX_PITCH, MAX_PITCH);
        const damp = Math.exp(-dt * 2.6);
        view.vYaw *= damp; view.vPitch *= damp;
        if (performance.now() - view.lastMove > 1500) {
          const k = 1 - Math.exp(-dt * 0.5);
          view.tYaw += (0 - view.tYaw) * k;
          view.tPitch += (0 - view.tPitch) * k;
        }
      }
      const k = 1 - Math.exp(-dt * 9);
      view.yaw += (view.tYaw - view.yaw) * k;
      view.pitch += (view.tPitch - view.pitch) * k;

      const swayYaw = animate ? Math.sin(t * 0.115) * 0.0060 + Math.sin(t * 0.047) * 0.0024 : 0;
      const swayPitch = animate ? Math.sin(t * 0.097) * 0.0030 : 0;
      const yaw = view.yaw + swayYaw;
      const pitch = view.pitch + swayPitch;
      camera.position.set(
        Math.sin(yaw) * CAM_DIST,
        Math.sin(pitch) * CAM_DIST,
        Math.cos(yaw) * Math.cos(pitch) * CAM_DIST,
      );
      camera.lookAt(0, 0, 0);
      sky.uniforms.uLook.value.set(view.yaw / MAX_YAW, view.pitch / MAX_PITCH);
    }

    function updateScene(dt, t) {
      const animate = !reducedMotion;
      updateCamera(animate ? dt : 0, t, animate);
      sky.uniforms.uTime.value = t;
      planet.update(t, animate ? dt : 0, spin);
      island.update(t, animate ? dt : 0);
      clouds.update(t);
      rays.update(t);
      motes.update(t);
      skylife.update(t);
    }

    function renderFrame() {
      if (state.disposed || !renderer) return;
      renderer.render(scene, camera);
      state.frames++;
      state.drawCalls = renderer.info.render.calls;
      state.triangles = renderer.info.render.triangles;
    }

    // ——— 动画循环
    function tick(ts) {
      state.raf = 0;
      if (state.disposed || !state.wantRunning || !state.enabled || reducedMotion) { state.running = false; return; }
      state.running = true;
      if (!state.lastTs) state.lastTs = ts;
      const rawDt = Math.max(0, (ts - state.lastTs) / 1000);
      state.lastTs = ts;
      const dt = Math.min(0.05, rawDt || 0.016);
      state.frameMs = state.frameMs ? state.frameMs * 0.88 + rawDt * 1000 * 0.12 : rawDt * 1000;
      state.time += dt * TIME_SCALE;
      updateScene(dt, state.time);
      renderFrame();
      if (state.wantRunning && state.enabled && !state.disposed) state.raf = requestAnimationFrame(tick);
      else state.running = false;
    }

    function start() {
      if (state.disposed) return;
      state.wantRunning = true;
      if (reducedMotion) {
        if (!state.raf) { updateScene(0, state.time); renderFrame(); }
        return;
      }
      if (!state.enabled || state.raf) return;
      state.lastTs = 0;
      state.raf = requestAnimationFrame(tick);
    }

    function stop() {
      state.wantRunning = false;
      if (state.raf) { cancelAnimationFrame(state.raf); state.raf = 0; }
      state.running = false;
    }

    function setEnabled(enabled) {
      if (state.disposed) return;
      const on = !!enabled;
      if (state.enabled === on) return;
      state.enabled = on;
      if (!on) {
        if (state.raf) { cancelAnimationFrame(state.raf); state.raf = 0; }
        state.running = false;
        if (spin.dragging) endSpinDrag(null, { cancel: true });
        endDrag();
      } else if (state.wantRunning && !reducedMotion) {
        state.lastTs = 0;
        if (!state.raf) state.raf = requestAnimationFrame(tick);
      }
    }

    // ——— 指针拖动（只在 canvas / dragRoot 上；不碰 wheel）
    function isInteractiveTarget(target) {
      if (!target || typeof target.closest !== 'function') return false;
      try { return !!target.closest(INTERACTIVE_SELECTOR); } catch { return false; }
    }

    // 星球圆盘命中测试（CSS px；和构图里的 px 半径一致，多给 16px 抓取余量）
    function planetHit(clientX, clientY) {
      if (!layout || !layout.planet) return false;
      const P = layout.planet;
      // layout.planet 的 cx / cy / r 已是 CSS 像素（computeLayout 直接吃 w,h）
      const dx = clientX - P.cx;
      const dy = clientY - P.cy;
      const rr = P.r + PLANET_HIT_PAD;
      return dx * dx + dy * dy <= rr * rr;
    }

    // 按住星球：只改自转相位（不动相机 / 倾角），模式与 xirang 的轨道星球一致。
    function beginSpinDrag(e) {
      const now = performance.now();
      spin.dragging = true;
      spin.pointerId = e.pointerId;
      spin.lastX = e.clientX; spin.lastY = e.clientY; spin.lastT = now;
      spin.startX = e.clientX; spin.startY = e.clientY; spin.startT = now;
      spin.moved = 0; spin.velocity = 0; spin.inertia = 0;
      try { if (dragRoot.setPointerCapture) dragRoot.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      try { canvas.style.cursor = 'grabbing'; } catch { /* ignore */ }
      if (e.cancelable) e.preventDefault();
    }

    function moveSpinDrag(e) {
      const now = performance.now();
      const dx = e.clientX - spin.lastX, dy = e.clientY - spin.lastY;
      if (!dx && !dy) return;
      const radiusPx = Math.max(80, layout?.planet?.r || state.h * 0.3);
      const dt = Math.max(0.001, (now - spin.lastT) / 1000);
      // 向右拖 → 地表/云层跟手向右转（本模型 spin 增大 = 视觉向右；旧版符号写反了）
      const step = (dx / radiusPx) * SPIN_DRAG_GAIN;
      spin.angle += step;
      spin.moved += Math.abs(dx) + Math.abs(dy);
      const inst = clamp(step / dt, -SPIN_INERTIA_MAX, SPIN_INERTIA_MAX);
      spin.velocity = spin.velocity * 0.68 + inst * 0.32;
      spin.lastX = e.clientX; spin.lastY = e.clientY; spin.lastT = now;
      if (e.cancelable) e.preventDefault();
    }

    function endSpinDrag(e, { cancel = false } = {}) {
      if (!spin.dragging) return;
      if (e && e.pointerId !== undefined && e.pointerId !== spin.pointerId) return;
      spin.dragging = false;
      spin.pointerId = null;
      try { if (dragRoot.releasePointerCapture && e && e.pointerId !== undefined) dragRoot.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
      try { canvas.style.cursor = 'grab'; } catch { /* ignore */ }
      if (!cancel) {
        const now = performance.now();
        if (spin.moved < 6 && now - spin.startT < 450) {
          spin.inertia = clamp(spin.inertia + SPIN_TAP_NUDGE, -SPIN_INERTIA_MAX, SPIN_INERTIA_MAX);
        } else {
          const idle = Math.max(0, (now - spin.lastT) / 1000);
          spin.inertia = clamp(spin.velocity * Math.exp(-idle * 5), -SPIN_INERTIA_MAX, SPIN_INERTIA_MAX);
        }
      }
    }

    function onPointerDown(e) {
      if (!state.enabled || state.disposed || reducedMotion) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (e.isPrimary === false) return;
      if (view.pointerId !== null || spin.dragging) return;
      if (dragRoot !== canvas && isInteractiveTarget(e.target)) return;
      // 星球圆盘内 → 拨转星球（地表 + 云层）；圆盘外空白 → 轻轻环视浮岛
      if (planetHit(e.clientX, e.clientY)) { beginSpinDrag(e); return; }
      view.pointerId = e.pointerId;
      view.dragging = true;
      view.lastX = e.clientX; view.lastY = e.clientY;
      view.lastT = performance.now(); view.lastMove = view.lastT;
      view.vYaw = 0; view.vPitch = 0;
      try { if (dragRoot.setPointerCapture) dragRoot.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      try { canvas.style.cursor = 'grabbing'; } catch { /* ignore */ }
      if (e.cancelable) e.preventDefault();
    }

    function onPointerMove(e) {
      if (spin.dragging) {
        if (e.pointerId === spin.pointerId) moveSpinDrag(e);
        return;
      }
      if (!view.dragging || e.pointerId !== view.pointerId) return;
      const now = performance.now();
      const dx = e.clientX - view.lastX, dy = e.clientY - view.lastY;
      view.lastX = e.clientX; view.lastY = e.clientY;
      const dt = Math.max(0.008, (now - view.lastT) / 1000);
      view.lastT = now; view.lastMove = now;
      const beforeY = view.tYaw, beforeP = view.tPitch;
      view.tYaw = clamp(view.tYaw - dx * DRAG_GAIN_YAW, -MAX_YAW, MAX_YAW);
      view.tPitch = clamp(view.tPitch + dy * DRAG_GAIN_PITCH, -MAX_PITCH, MAX_PITCH);
      view.vYaw = lerp(view.vYaw, (view.tYaw - beforeY) / dt, 0.6);
      view.vPitch = lerp(view.vPitch, (view.tPitch - beforeP) / dt, 0.6);
      if (e.cancelable) e.preventDefault();
    }

    function endDrag(e) {
      if (!view.dragging) return;
      if (e && e.pointerId !== undefined && e.pointerId !== view.pointerId) return;
      view.dragging = false;
      view.pointerId = null;
      view.lastMove = performance.now();
      try { if (dragRoot.releasePointerCapture && e && e.pointerId !== undefined) dragRoot.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
      try { canvas.style.cursor = 'grab'; } catch { /* ignore */ }
    }

    function onPointerUp(e) { if (spin.dragging) endSpinDrag(e); else endDrag(e); }
    function onPointerCancel(e) { if (spin.dragging) endSpinDrag(e, { cancel: true }); else endDrag(e); }
    function onBlur() {
      if (spin.dragging) endSpinDrag(null, { cancel: true });
      endDrag();
    }

    // 键盘轻推（canvas 可聚焦时）：方向键环视，Home 回正
    function onKeyDown(e) {
      if (!state.enabled || state.disposed || reducedMotion) return;
      const step = e.shiftKey ? 0.02 : 0.012;
      let handled = true;
      if (e.key === 'ArrowLeft') view.tYaw = clamp(view.tYaw + step, -MAX_YAW, MAX_YAW);
      else if (e.key === 'ArrowRight') view.tYaw = clamp(view.tYaw - step, -MAX_YAW, MAX_YAW);
      else if (e.key === 'ArrowUp') view.tPitch = clamp(view.tPitch - step * 0.6, -MAX_PITCH, MAX_PITCH);
      else if (e.key === 'ArrowDown') view.tPitch = clamp(view.tPitch + step * 0.6, -MAX_PITCH, MAX_PITCH);
      else if (e.key === 'Home') { view.tYaw = 0; view.tPitch = 0; }
      else handled = false;
      if (handled) { view.lastMove = performance.now(); e.preventDefault(); }
    }

    // ——— 尺寸监听
    function onResize() {
      if (state.disposed) return;
      const s = measureSize();
      const dpr = Math.min((typeof window !== 'undefined' && window.devicePixelRatio) || 1, 1.5);
      if (s.w === state.w && s.h === state.h && dpr === state.dpr) return;
      applySize(s.w, s.h);
      if (!state.raf) { updateScene(0, state.time); renderFrame(); }
    }

    // ——— 首次尺寸 / 首帧
    const first = measureSize();
    applySize(first.w, first.h);

    prevCursor = canvas.style.cursor || '';
    prevTouchAction = canvas.style.touchAction || '';
    if (!canvas.style.touchAction) canvas.style.touchAction = 'pan-y';
    if (!canvas.style.cursor) canvas.style.cursor = 'grab';

    listen(dragRoot, 'pointerdown', onPointerDown, { passive: false });
    listen(window, 'pointermove', onPointerMove, { passive: false });
    listen(window, 'pointerup', onPointerUp, { passive: true });
    listen(window, 'pointercancel', onPointerCancel, { passive: true });
    listen(window, 'blur', onBlur);
    listen(canvas, 'keydown', onKeyDown);
    listen(window, 'resize', onResize, { passive: true });
    listen(window, 'orientationchange', onResize, { passive: true });
    if (typeof ResizeObserver !== 'undefined') {
      try {
        ro = new ResizeObserver(() => onResize());
        ro.observe(canvas);
      } catch { ro = null; }
    }

    updateScene(0, 0);
    renderFrame();
    state.ok = true;

    // ——— 对外句柄
    function dispose() {
      if (state.disposed) return;
      state.disposed = true;
      state.ok = false;
      state.wantRunning = false;
      state.running = false;
      if (state.raf) { cancelAnimationFrame(state.raf); state.raf = 0; }
      for (const [target, type, fn, opts] of listeners) {
        try { target.removeEventListener(type, fn, opts); } catch { /* ignore */ }
      }
      listeners.length = 0;
      if (ro) { try { ro.disconnect(); } catch { /* ignore */ } ro = null; }
      try { canvas.style.touchAction = prevTouchAction; } catch { /* ignore */ }
      try { canvas.style.cursor = prevCursor; } catch { /* ignore */ }
      try {
        scene.traverse((obj) => {
          if (obj.geometry && typeof obj.geometry.dispose === 'function') { try { obj.geometry.dispose(); } catch { /* ignore */ } }
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) {
            if (m && typeof m.dispose === 'function') { try { m.dispose(); } catch { /* ignore */ } }
          }
        });
      } catch { /* ignore */ }
      for (const t of ctx.textures) { try { t.dispose(); } catch { /* ignore */ } }
      ctx.textures.clear();
      try { if (renderer) renderer.dispose(); } catch { /* ignore */ }
      renderer = null; scene = null; sky = null; planet = null; island = null;
      clouds = null; rays = null; motes = null; skylife = null;
      if (canvas.__qilanTitleStage === handle) canvas.__qilanTitleStage = null;
      resolveReady(false);
    }

    function setMood(next) {
      if (state.disposed) return;
      const def = MOODS[next];
      if (!def) return;
      mood = next;
      const sk = def.sky;
      sky.uniforms.uTopL.value.copy(hexToVec3(sk.topL));
      sky.uniforms.uTopR.value.copy(hexToVec3(sk.topR));
      sky.uniforms.uBottom.value.copy(hexToVec3(sk.bottom));
      sky.uniforms.uMint.value.copy(hexToVec3(sk.mint));
      sky.uniforms.uWarm.value.copy(hexToVec3(sk.warm));
      sky.uniforms.uSun.value.set(def.sun[0], def.sun[1]);
      sky.uniforms.uRayAmt.value = def.rayAmt;
      sky.uniforms.uRainbowAmt.value = def.rainbowAmt;
      const sunVec = new THREE.Vector3(def.planetSun[0], def.planetSun[1], def.planetSun[2]).normalize();
      planet.planetMat.uniforms.uSun.value.copy(sunVec);
      planet.atmoMat.uniforms.uSun.value.copy(sunVec);
      planet.moonMat.uniforms.uSun.value.copy(sunVec);
      planet.planetMat.uniforms.uExposure.value = def.exposure;
      ambientLight.color.set(def.ambient[0]); ambientLight.intensity = def.ambient[1];
      sunLight.color.set(def.direct[0]); sunLight.intensity = def.direct[1];
      const t = def.tint;
      for (const { m, base } of moodMats) {
        m.color.setRGB(clamp01(base.r * t[0]), clamp01(base.g * t[1]), clamp01(base.b * t[2]));
      }
      rays.setTint(def.rayTint || t);
      if (!state.raf) { updateScene(0, state.time); renderFrame(); }
    }

    function getInfo() {
      return {
        ok: state.ok, running: state.running, enabled: state.enabled, disposed: state.disposed,
        reducedMotion, mood, layout: layout ? (layout.mobile ? 'mobile' : 'desktop') : null,
        time: Math.round(state.time * 100) / 100, frames: state.frames,
        viewYaw: Math.round(view.yaw * 10000) / 10000, viewPitch: Math.round(view.pitch * 10000) / 10000,
        dragging: view.dragging || spin.dragging,
        planetDragging: spin.dragging,
        spinAngle: Math.round(spin.angle * 10000) / 10000,
        spinInertia: Math.round(spin.inertia * 1000) / 1000,
        cloudDrift: Math.round(spin.cloudDrift * 100000) / 100000,
        width: state.w, height: state.h, pixelRatio: state.dpr,
        drawCalls: state.drawCalls, triangles: state.triangles,
        textures: ctx.textures.size, frameMs: Math.round(state.frameMs * 10) / 10,
      };
    }

    const handle = {
      ok: true,
      ready,
      start, stop, setEnabled, setMood,
      resize: onResize,
      getInfo,
      // 供键盘/测试直接拨动星球自转（与拖动共用同一相位与惯性系统）
      spinBy(radians = 0) {
        if (state.disposed || !Number.isFinite(radians)) return spin.angle;
        spin.angle += Number(radians);
        if (!state.raf) { updateScene(0, state.time); renderFrame(); }
        return spin.angle;
      },
      dispose,
    };
    canvas.__qilanTitleStage = handle;

    resolveReady(true);
    if (!reducedMotion) start();
    return handle;
  } catch (err) {
    // ——— 兜底：WebGL 不可用 / 初始化异常 → no-op 句柄，不抛未捕获异常
    try { console.warn('[qilan-title] 3D 标题场景初始化失败，已降级：', err && err.message ? err.message : err); } catch { /* ignore */ }
    for (const [target, type, fn, opts] of listeners) {
      try { target.removeEventListener(type, fn, opts); } catch { /* ignore */ }
    }
    listeners.length = 0;
    if (ro) { try { ro.disconnect(); } catch { /* ignore */ } ro = null; }
    try { if (scene) scene.traverse((obj) => { try { obj.geometry && obj.geometry.dispose(); } catch { /* ignore */ } try { obj.material && obj.material.dispose && obj.material.dispose(); } catch { /* ignore */ } }); } catch { /* ignore */ }
    for (const t of ctx.textures) { try { t.dispose(); } catch { /* ignore */ } }
    ctx.textures.clear();
    try { if (renderer) renderer.dispose(); } catch { /* ignore */ }
    try { canvas.style.touchAction = prevTouchAction; canvas.style.cursor = prevCursor; } catch { /* ignore */ }
    resolveReady(false);
    return dead(ready, String((err && err.message) || err || 'init failed'));
  }
}

export default createTitleStage;
