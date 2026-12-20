/**
 * 《紫垓 · 环外长夜》余垓带星图 3D 场景 — starScene.js
 * ---------------------------------------------------------------------------
 * 游戏内星图面板的主画布（约 760–880 × 560–620，自适应任意尺寸）。
 * 单文件、零外链：vendored Three.js r187 + 全程序化 CanvasTexture / GLSL。
 *
 * 画面：
 *   · 深空星野 + 紫/玫/青/琥珀星云（2D 烘焙），3D 星点层与余垓带尘埃颗粒；
 *   · 中心偏左的紫褐色 tholin 行星「紫垓」：程序化地表（条带、霜冠、甲烷雾带、
 *     环形山）、晨昏线暖边、大气 rim + 外层散射壳、暗面灯点、极光、细尘埃环；
 *   · 卫星「弦月」在弦月背站旁（与站点位置绑定）；
 *   · 12 个站点按 SITES[].orbit{r,angle,y} 落位：矮行星岩球 / 彗星带尾 /
 *     旧中继残骸 / 环防哨站 / 聚落船 / 镜阵 / 先代灯塔等；
 *   · 每站一条轨道细线 + 站点方位弧光；未揭示 = 雾（虚线弧 + 尘影 + 暗点），
 *     未测绘 = 暗、虚（虚线环），已测绘 = 中性灰紫，owner = 阵营色；
 *     玩家拥有 = 亮青环 + 信标光柱；
 *   · 选中：双环准星 + 金色虚线环脉冲 + 轨道弧提亮 + 相机轻微靠近/移焦；
 *     悬停：细环 + pointer；
 *   · 动作/竞标进度弧（测绘/设标/让渡、rivalClaim）。
 *
 * 接口（契约 §6.3）：
 *   const scene = createStarScene(canvas, SITES);
 *   scene.sync(state, selectedId)   // 读 state.sites[id].{revealed,surveyed,owner,...}
 *   scene.setOnSelect(fn)           // 点击节点回调 siteId（亦支持 scene.onSelect = fn）
 *   scene.resize() / scene.setPaused(bool) / scene.dispose()
 *   // 附加：screenToSite(clientX, clientY) / getSiteScreenPosition(siteId) /
 *   //       renderOnce() / getInfo() / select(siteId)（供 QA 与 UI 定位 tooltip）
 *
 * 场景不绘制中文标签、不触碰画布以外的 DOM；文字与卡片由 UI 侧栏负责。
 * 只读 state；绝不修改传入的 state / sites。
 * sync() 带状态签名缓存：lead 在 rAF 里每帧调用也只做一次字符串比对。
 * 画布 hidden / 滚出视口时自动停 rAF；关闭动画（transform）落定后会补测尺寸。
 */

import * as THREE from '../../vendor/three.module.js';
import { SITES as DEFAULT_SITES } from '../content/sites.js';
import { FACTIONS, PLAYER } from '../content/factions.js';

const TAU = Math.PI * 2;
const FOV = 30;
const TAN_HALF_FOV = Math.tan((FOV * Math.PI) / 360);
const ELEV = (44 * Math.PI) / 180;

const PLANET_R = 1.6;
const ORBIT_Y = 1.15; // orbit.y → 世界 y 的轻微抬升

// 烬弧的 K 型橙矮星方向（世界坐标；相机在 +z 上方俯视）：右上前方照来，
// 与标题页「亮面在右」的光向一致；行星左下落在夜面，露出灯点与极光。
const SUN_DIR = new THREE.Vector3(0.78, 0.46, 0.42).normalize();

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth01 = (x) => {
  const t = clamp(x, 0, 1);
  return t * t * (3 - 2 * t);
};
const smoothstep = (a, b, x) => smooth01((x - a) / (b - a));

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 可复现的二维 value noise（支持 x 方向周期，用于等距柱状贴图无缝）。 */
function makeValueNoise(seed = 1) {
  const S = seed | 0;
  function hash(ix, iy) {
    let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(S, 1442695041);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }
  return function noise(x, y, px = 0, py = 0) {
    let x0 = Math.floor(x);
    let y0 = Math.floor(y);
    let fx = x - x0;
    let fy = y - y0;
    fx = fx * fx * (3 - 2 * fx);
    fy = fy * fy * (3 - 2 * fy);
    let x1 = x0 + 1;
    let y1 = y0 + 1;
    if (px > 0) { x0 = ((x0 % px) + px) % px; x1 = ((x1 % px) + px) % px; }
    if (py > 0) { y0 = ((y0 % py) + py) % py; y1 = ((y1 % py) + py) % py; }
    const a = hash(x0, y0);
    const b = hash(x1, y0);
    const c = hash(x0, y1);
    const d = hash(x1, y1);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
}

function fbm(noise, x, y, oct = 4, px = 0, py = 0, gain = 0.5, lac = 2) {
  let v = 0;
  let amp = 1;
  let norm = 0;
  let fx = x;
  let fy = y;
  let ppx = px;
  let ppy = py;
  for (let i = 0; i < oct; i++) {
    v += amp * noise(fx, fy, ppx, ppy);
    norm += amp;
    fx *= lac;
    fy *= lac;
    ppx *= lac;
    ppy *= lac;
    amp *= gain;
  }
  return v / norm;
}

// ---------------------------------------------------------------------------
// 色板（与契约 §7 对齐）
// ---------------------------------------------------------------------------
const OWNER_HEX = { player: (PLAYER && PLAYER.color) || '#7bf5df' };
if (FACTIONS && typeof FACTIONS === 'object') {
  for (const f of Object.values(FACTIONS)) if (f && f.id && f.color) OWNER_HEX[f.id] = f.color;
}
const HEX = {
  neutral: '#bcabdf', // 已测绘 · 无主（灰紫）
  neutralDim: '#8a7eab', // 未测绘（暗）
  hidden: '#8472ae', // 尘影
  fog: '#8f7fbe',
  white: '#fff6ec',
  gold: '#ffd37c',
  cyan: '#7bf5df',
  ice: '#d8f4ff',
};

// ---------------------------------------------------------------------------
// 2D canvas helpers
// ---------------------------------------------------------------------------
function canvas2d(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

function clamp255(v) {
  return v < 0 ? 0 : v > 255 ? 255 : v | 0;
}

function hexRgb(hex) {
  const h = hex.replace('#', '');
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ];
}

function mixRgb(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

// ---------------------------------------------------------------------------
// Sprite / particle / ring tiles（全部程序化绘制，白色为底，用材质 color 染色）
// ---------------------------------------------------------------------------
function paintGlowTile() {
  const S = 128;
  const [cv, ctx] = canvas2d(S, S);
  const img = ctx.createImageData(S, S);
  const d = img.data;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const dx = ((x + 0.5) / S) * 2 - 1;
      const dy = ((y + 0.5) / S) * 2 - 1;
      const r2 = dx * dx + dy * dy;
      let a = Math.exp(-r2 * 5.4) * 0.7 + Math.exp(-r2 * 36) * 0.6;
      a *= smooth01((1 - r2) * 4.5);
      a = clamp(a, 0, 1);
      const i = (y * S + x) * 4;
      d[i] = 255; d[i + 1] = 255; d[i + 2] = 255; d[i + 3] = Math.round(a * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  return cv;
}

function paintFlareTile() {
  const S = 128;
  const [cv, ctx] = canvas2d(S, S);
  const img = ctx.createImageData(S, S);
  const d = img.data;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const dx = ((x + 0.5) / S) * 2 - 1;
      const dy = ((y + 0.5) / S) * 2 - 1;
      const r2 = dx * dx + dy * dy;
      const core = Math.exp(-r2 * 34) * 0.95;
      const halo = Math.exp(-r2 * 7.0) * 0.26;
      const rayH = Math.exp(-dy * dy * 520) * Math.exp(-Math.abs(dx) * 3.4) * 0.85;
      const rayV = Math.exp(-dx * dx * 520) * Math.exp(-Math.abs(dy) * 3.4) * 0.85;
      const d1 = (dx + dy) * 0.7071;
      const d2 = (dx - dy) * 0.7071;
      const diag = (Math.exp(-d1 * d1 * 900) * Math.exp(-Math.abs(d2) * 8.0) +
        Math.exp(-d2 * d2 * 900) * Math.exp(-Math.abs(d1) * 8.0)) * 0.32;
      let a = core + halo + rayH + rayV + diag;
      a *= smooth01((1 - r2) * 3.0);
      a = clamp(a, 0, 1);
      const i = (y * S + x) * 4;
      d[i] = 255; d[i + 1] = 255; d[i + 2] = 255; d[i + 3] = Math.round(a * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  return cv;
}

function paintFogTile() {
  const S = 256;
  const [cv, ctx] = canvas2d(S, S);
  const img = ctx.createImageData(S, S);
  const d = img.data;
  const n = makeValueNoise(733);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const dx = ((x + 0.5) / S) * 2 - 1;
      const dy = ((y + 0.5) / S) * 2 - 1;
      const r = Math.hypot(dx, dy);
      const w1 = fbm(n, dx * 2.3 + 11.3, dy * 2.3 + 4.1, 3) - 0.5;
      const n1 = fbm(n, dx * 4.1 + w1 * 2.4 + 6.2, dy * 4.1 - w1 * 1.6 + 2.4, 4);
      const n2 = fbm(n, dx * 9.0 + 17.0, dy * 9.0 + 5.0, 2);
      const env = Math.pow(smooth01((0.95 - r) / 0.78), 1.35);
      let a = clamp((n1 * 0.72 + n2 * 0.28 - 0.41) * 3.2, 0, 1) * env;
      a = Math.max(a, Math.exp(-r * r * 6.5) * 0.36 * env);
      a = clamp(a * 1.05, 0, 1);
      const i = (y * S + x) * 4;
      // 雾带一点冷紫/玫色偏移，避免死灰
      d[i] = 238; d[i + 1] = 228; d[i + 2] = 255; d[i + 3] = Math.round(a * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  return cv;
}

/**
 * 环纹理：主环画在半径 100/128 处（供世界尺寸换算）。
 * kind: 'solid' | 'dashed' | 'hover' | 'select'
 */
function paintRingTile(kind) {
  const S = 256;
  const [cv, ctx] = canvas2d(S, S);
  const c = S / 2;
  ctx.strokeStyle = '#ffffff';
  ctx.fillStyle = '#ffffff';
  ctx.lineCap = 'round';
  const arc = (r, a0, a1, w, alpha) => {
    ctx.globalAlpha = alpha;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.arc(c, c, r, a0, a1);
    ctx.stroke();
  };
  const tick = (a, r0, r1, w, alpha) => {
    ctx.globalAlpha = alpha;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(a) * r0, c + Math.sin(a) * r0);
    ctx.lineTo(c + Math.cos(a) * r1, c + Math.sin(a) * r1);
    ctx.stroke();
  };
  if (kind === 'solid') {
    arc(100, -0.3, TAU - 0.52, 5.2, 1);
    for (const a of [Math.PI / 4, (3 * Math.PI) / 4, (5 * Math.PI) / 4, (7 * Math.PI) / 4]) tick(a, 104, 116, 5.4, 0.95);
    for (let k = 0; k < 4; k++) arc(82, k * (Math.PI / 2) + 0.22, k * (Math.PI / 2) + 0.82, 2.2, 0.45);
  } else if (kind === 'dashed') {
    const N = 12;
    for (let i = 0; i < N; i++) {
      const a0 = (i * TAU) / N;
      arc(100, a0, a0 + 0.26, 6, i % 2 === 0 ? 0.96 : 0.72);
    }
    for (let i = 0; i < 4; i++) {
      const a = i * (Math.PI / 2) + 0.35;
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.arc(c + Math.cos(a) * 100, c + Math.sin(a) * 100, 3.4, 0, TAU);
      ctx.fill();
    }
  } else if (kind === 'hover') {
    arc(100, 0, TAU, 2.6, 0.85);
    for (const a of [0.5, 0.5 + Math.PI / 2, 0.5 + Math.PI, 0.5 + Math.PI * 1.5]) tick(a, 104, 114, 4.4, 0.95);
  } else if (kind === 'select') {
    arc(100, 0, TAU, 4.8, 1);
    for (let k = 0; k < 4; k++) {
      const a0 = k * (Math.PI / 2) + 0.2;
      arc(84, a0, a0 + 0.6, 2.4, 0.62);
    }
    for (const a of [Math.PI / 4, (3 * Math.PI) / 4, (5 * Math.PI) / 4, (7 * Math.PI) / 4]) {
      tick(a, 103, 122, 5.6, 1);
    }
  }
  ctx.globalAlpha = 1;
  return cv;
}

function paintBeamTile() {
  const W = 64;
  const H = 256;
  const [cv, ctx] = canvas2d(W, H);
  const img = ctx.createImageData(W, H);
  const d = img.data;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const u = ((x + 0.5) / W) * 2 - 1;
      const v = (y + 0.5) / H; // 0 顶部 → 1 底部
      let a = Math.exp(-(u * u) / (2 * 0.085 * 0.085)) * Math.pow(v, 1.7) * 0.8;
      a += Math.exp(-(u * u) / (2 * 0.21 * 0.21)) * Math.pow(v, 2.4) * 0.22;
      a += Math.exp(-((u * u) / (2 * 0.11 * 0.11) + (v - 0.975) * (v - 0.975) * 320)) * 1.0;
      a += Math.exp(-((u * u) / (2 * 0.13 * 0.13) + (v - 0.075) * (v - 0.075) * 260)) * 0.85;
      a = clamp(a, 0, 1);
      const i = (y * W + x) * 4;
      d[i] = 255; d[i + 1] = 255; d[i + 2] = 255; d[i + 3] = Math.round(a * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  return cv;
}

function paintTailTile() {
  const W = 256;
  const H = 96;
  const [cv, ctx] = canvas2d(W, H);
  const img = ctx.createImageData(W, H);
  const d = img.data;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / W;
      const v = (y + 0.5) / H - 0.5;
      const env = smooth01((1 - u) / 0.14) * smooth01(u / 0.025);
      const head = Math.exp(-((u - 0.035) * (u - 0.035) * 2200 + v * v * 160));
      const coreW = 0.012 + 0.115 * u;
      const core = Math.exp(-(v * v) / (coreW * coreW)) * Math.pow(Math.max(0, 1 - u), 1.35);
      const broadW = 0.085 + 0.34 * u;
      const broad = Math.exp(-(v * v) / (broadW * broadW)) * Math.pow(Math.max(0, 1 - u), 1.9) * 0.55;
      const streaks = 0.82 + 0.18 * Math.sin(v * 46 + u * 9 + Math.sin(u * 13) * 1.3);
      const a = clamp((core * 0.82 + broad * 0.62) * streaks + head * 1.1, 0, 1) * env;
      const i = (y * W + x) * 4;
      // 离子尾偏青白，尘埃尾偏暖白
      d[i] = clamp255((0.62 * core + 0.93 * broad + head) * 255);
      d[i + 1] = clamp255((0.94 * core + 0.88 * broad + head) * 255);
      d[i + 2] = clamp255((1.0 * core + 0.98 * broad + head) * 255);
      d[i + 3] = clamp255(a * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  return cv;
}

/** 行星细尘埃环（平面贴图 512×512）。环带在半径 165–244px（世界 1.8–2.66）。 */
function paintDustRingTile() {
  const S = 512;
  const [cv, ctx] = canvas2d(S, S);
  const c = S / 2;
  const rng = mulberry32(90210);
  const palette = ['198,166,218', '232,214,239', '243,201,143', '157,228,221', '214,160,190'];
  ctx.lineCap = 'round';
  for (let i = 0; i < 190; i++) {
    const rr = 168 + Math.pow(rng(), 0.85) * 76;
    const a0 = rng() * TAU;
    const span = 0.25 + rng() * 1.9;
    const alpha = 0.035 + rng() * 0.16;
    const w = 0.6 + rng() * 2.8;
    ctx.strokeStyle = `rgba(${palette[(rng() * palette.length) | 0]},${alpha.toFixed(3)})`;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.arc(c, c, rr, a0, a0 + span);
    ctx.stroke();
  }
  // 两条较明确的环线（带缺口）
  for (let k = 0; k < 2; k++) {
    const rr = k === 0 ? 172 : 238;
    for (let seg = 0; seg < 7; seg++) {
      const a0 = rng() * TAU;
      ctx.strokeStyle = k === 0 ? 'rgba(236,214,240,0.34)' : 'rgba(243,208,156,0.38)';
      ctx.lineWidth = k === 0 ? 1.6 : 2.2;
      ctx.beginPath();
      ctx.arc(c, c, rr, a0, a0 + 0.35 + rng() * 0.7);
      ctx.stroke();
    }
  }
  // 尘粒
  for (let i = 0; i < 240; i++) {
    const rr = 166 + rng() * 82;
    const a = rng() * TAU;
    ctx.fillStyle = `rgba(238,224,248,${(0.08 + rng() * 0.35).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(c + Math.cos(a) * rr, c + Math.sin(a) * rr, 0.5 + rng() * 1.4, 0, TAU);
    ctx.fill();
  }
  // 径向收边
  ctx.globalCompositeOperation = 'destination-in';
  const g = ctx.createRadialGradient(c, c, 150, c, c, 255);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(0.16, 'rgba(0,0,0,0.85)');
  g.addColorStop(0.62, 'rgba(0,0,0,1)');
  g.addColorStop(0.9, 'rgba(0,0,0,0.6)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  ctx.globalCompositeOperation = 'source-over';
  return cv;
}

// ---------------------------------------------------------------------------
// 紫垓：等距柱状地表 + 灯点/极光辅助图
// ---------------------------------------------------------------------------
function paintPlanetDay() {
  const W = 768;
  const H = 384;
  const [cv, ctx] = canvas2d(W, H);
  const img = ctx.createImageData(W, H);
  const d = img.data;
  const n = makeValueNoise(512);
  const P = {
    deep: [22, 13, 28],
    low: [48, 27, 45],
    mid: [86, 52, 72],
    hi: [132, 82, 103],
    pale: [164, 110, 128],
    frost: [188, 170, 200],
    cyan: [118, 168, 188],
    ochre: [132, 90, 66],
  };
  const ramp = (t) => {
    if (t < 0.26) return mixRgb(P.deep, P.low, t / 0.26);
    if (t < 0.52) return mixRgb(P.low, P.mid, (t - 0.26) / 0.26);
    if (t < 0.78) return mixRgb(P.mid, P.hi, (t - 0.52) / 0.26);
    return mixRgb(P.hi, P.pale, (t - 0.78) / 0.22);
  };
  for (let y = 0; y < H; y++) {
    const v = (y + 0.5) / H;
    for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / W;
      const w1 = fbm(n, u * 4.2, v * 4.2, 3, 4, 0) - 0.5;
      const w2 = fbm(n, u * 3.1 + 9.2, v * 3.1 + 4.7, 3, 3, 0) - 0.5;
      const fb = fbm(n, u * 5.2 + w1 * 1.5 + 0.15, v * 3.0 + w2 * 1.1 + 0.7, 5, 5, 0);
      const bands = 0.5 + 0.5 * Math.sin(v * Math.PI * 11 + w1 * 4.8 + 0.5);
      const streak = fbm(n, u * 9 + w2 * 0.6 + 0.3, v * 20 + 7.0, 3, 9, 0);
      let t = 0.52 * fb + 0.31 * bands + 0.17 * streak;
      t = clamp((t - 0.5) * 1.9 + 0.39, 0, 1);
      let col = ramp(t);
      // 堇晶/赭色带（低饱和）
      const och = smoothstep(0.55, 0.82, fbm(n, u * 3.4 + 21.0, v * 2.4 + 5.0, 3, 3, 0)) * 0.3;
      col = mixRgb(col, P.ochre, och);
      // 极冠霜
      const pol = smoothstep(0.73, 0.94, Math.abs(v - 0.5) * 2 + (fb - 0.5) * 0.1);
      col = mixRgb(col, P.frost, pol * 0.62);
      // 赤道附近甲烷青雾带
      const ribbon = Math.exp(-Math.pow((v - (0.515 + 0.035 * Math.sin(u * TAU * 2 + 0.8) + w1 * 0.06)) / 0.022, 2));
      const m = ribbon * smoothstep(0.42, 0.82, streak) * 0.26;
      col = mixRgb(col, P.cyan, m);
      // 山脊/亮霜纹
      const ridge = 1 - Math.abs(2 * fbm(n, u * 7.5 + 3.3, v * 15 + 1.1, 3, 7, 0) - 1);
      col = mixRgb(col, P.pale, smoothstep(0.76, 0.96, ridge) * 0.26);
      // 暗色 tholin 海
      const sea = smoothstep(0.4, 0.24, fb) * 0.38;
      col = mixRgb(col, P.deep, sea);
      const i = (y * W + x) * 4;
      d[i] = clamp255(col[0]);
      d[i + 1] = clamp255(col[1]);
      d[i + 2] = clamp255(col[2]);
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // 环形山：暗坑 + 亮缘（按纬度修正横向拉伸）
  const rng = mulberry32(808);
  for (let k = 0; k < 26; k++) {
    const u = rng();
    const v = 0.22 + rng() * 0.56;
    const lat = (0.5 - v) * Math.PI;
    const rr = (3.2 + rng() * 8.5);
    const rx = rr / Math.max(0.42, Math.cos(lat));
    const cx = u * W;
    const cy = v * H;
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, rr);
    g.addColorStop(0, 'rgba(18,10,24,0.34)');
    g.addColorStop(0.6, 'rgba(24,14,28,0.22)');
    g.addColorStop(1, 'rgba(24,14,28,0)');
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(rx / rr, 1);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rr, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(230,200,214,0.30)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(0, 0, rr * 0.94, -2.5, -0.6);
    ctx.stroke();
    ctx.restore();
  }
  return cv;
}

/** 辅助图（线性数据，不做 sRGB 解码）：R=暖灯点 B=冷灯点 G=极光。 */
function paintPlanetAux() {
  const W = 512;
  const H = 256;
  const [cv, ctx] = canvas2d(W, H);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);
  const rng = mulberry32(2024);
  // 夜面灯点：聚集的中低纬聚落
  for (let k = 0; k < 60; k++) {
    const cx = rng() * W;
    const cy = (0.3 + rng() * 0.42) * H;
    const warm = rng() < 0.72;
    const n = 2 + ((rng() * 6) | 0);
    for (let j = 0; j < n; j++) {
      const x = cx + (rng() - 0.5) * 15;
      const y = cy + (rng() - 0.5) * 5.5;
      const rr = 0.45 + rng() * 1.25;
      ctx.globalAlpha = 0.32 + rng() * 0.62;
      ctx.fillStyle = warm ? 'rgb(255,0,0)' : 'rgb(0,0,255)';
      ctx.beginPath();
      ctx.arc(x, y, rr, 0, TAU);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
  // 极光：北半球高纬的波动帘幕（G 通道）
  ctx.globalCompositeOperation = 'lighter';
  for (let k = 0; k < 5; k++) {
    const baseV = 0.06 + k * 0.018 + rng() * 0.012;
    for (let pass = 0; pass < 3; pass++) {
      ctx.beginPath();
      for (let x = 0; x <= W; x += 4) {
        const u = x / W;
        const y = (baseV + 0.013 * Math.sin(u * TAU * (1 + k * 0.35) + k * 1.7) +
          0.007 * Math.sin(u * TAU * (2.3 + k * 0.2) + k * 0.9)) * H;
        if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      if (pass === 0) {
        ctx.strokeStyle = 'rgba(0,255,0,0.055)';
        ctx.lineWidth = 7;
        ctx.shadowBlur = 9;
        ctx.shadowColor = 'rgba(0,255,0,0.6)';
      } else if (pass === 1) {
        ctx.strokeStyle = 'rgba(0,255,0,0.16)';
        ctx.lineWidth = 2.8;
        ctx.shadowBlur = 9;
        ctx.shadowColor = 'rgba(0,255,0,0.7)';
      } else {
        ctx.strokeStyle = 'rgba(0,255,0,0.85)';
        ctx.lineWidth = 1.0;
        ctx.shadowBlur = 4;
        ctx.shadowColor = 'rgba(0,255,0,0.9)';
      }
      ctx.stroke();
    }
  }
  // 极冠的弥散绿辉
  {
    const g = ctx.createRadialGradient(W * 0.5, 0, 0, W * 0.5, 0, H * 0.55);
    g.addColorStop(0, 'rgba(0,255,0,0.05)');
    g.addColorStop(0.55, 'rgba(0,255,0,0.015)');
    g.addColorStop(1, 'rgba(0,255,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H * 0.45);
  }
  ctx.shadowBlur = 0;
  ctx.globalCompositeOperation = 'source-over';
  return cv;
}

function paintMoonTile() {
  const W = 256;
  const H = 128;
  const [cv, ctx] = canvas2d(W, H);
  const img = ctx.createImageData(W, H);
  const d = img.data;
  const n = makeValueNoise(919);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / W;
      const v = (y + 0.5) / H;
      const fb = fbm(n, u * 5.5, v * 3.0, 4, 5, 0);
      const maria = smoothstep(0.46, 0.68, fbm(n, u * 2.6 + 3.0, v * 2.0 + 1.0, 3, 2, 0));
      let c = mixRgb([146, 138, 165], [208, 202, 220], clamp((fb - 0.32) * 1.9, 0, 1));
      c = mixRgb(c, [87, 80, 108], maria * 0.72);
      const i = (y * W + x) * 4;
      d[i] = clamp255(c[0]);
      d[i + 1] = clamp255(c[1]);
      d[i + 2] = clamp255(c[2]);
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const rng = mulberry32(414);
  for (let k = 0; k < 18; k++) {
    const cx = rng() * W;
    const cy = 14 + rng() * (H - 28);
    const rr = 2.5 + rng() * 8.5;
    const lat = Math.max(0.35, Math.sin((cy / H) * Math.PI));
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1 / lat, 1);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rr);
    g.addColorStop(0, 'rgba(36,30,50,0.42)');
    g.addColorStop(0.7, 'rgba(44,38,58,0.24)');
    g.addColorStop(1, 'rgba(44,38,58,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rr, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(236,228,246,0.4)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(0, 0, rr * 0.92, -2.4, -0.55);
    ctx.stroke();
    ctx.restore();
  }
  return cv;
}

// ---------------------------------------------------------------------------
// 深空背景（2D 烘焙，每次画布长宽比变化时重绘一次）
// ---------------------------------------------------------------------------
function paintBackgroundCanvas(W, H) {
  const [cv, ctx] = canvas2d(W, H);
  const aspect = W / H;
  const NW = 208;
  const NH = Math.max(96, Math.round(NW / aspect));
  const [nc, nctx] = canvas2d(NW, NH);
  const img = nctx.createImageData(NW, NH);
  const d = img.data;
  const n = makeValueNoise(4242);
  for (let y = 0; y < NH; y++) {
    const v = (y + 0.5) / NH;
    for (let x = 0; x < NW; x++) {
      const u = (x + 0.5) / NW;
      const w1 = fbm(n, u * 2.4 + 3.1, v * 2.4 + 7.7, 3) - 0.5;
      const w2 = fbm(n, u * 2.1 + 11.0, v * 2.1 + 2.2, 3) - 0.5;
      const n1 = fbm(n, u * 3.0 + w1 * 1.2 + 1.2, v * 3.0 + w2 * 1.2 + 5.0, 5);
      const n2 = fbm(n, u * 6.5 - w1 * 0.8 + 9.0, v * 6.5 + w2 * 0.6 + 2.0, 4);
      const n3 = fbm(n, u * 12.0 + 4.0, v * 12.0 + 8.0, 3);
      const bandY = 0.86 - 0.76 * u + 0.055 * Math.sin(u * 4.6 + 0.7);
      const bd = (v - bandY) / 0.175;
      const band = Math.exp(-bd * bd);
      const cloud = smoothstep(0.42, 0.78, n1 * 0.62 + n2 * 0.38 + band * 0.24);
      const cloud2 = smoothstep(0.52, 0.86, n1 * 0.35 + n2 * 0.5 + n3 * 0.15);
      // 深茄紫底
      let R = 6 + 4 * v + 2 * (1 - u);
      let G = 4 + 3 * v + 1 * (1 - u);
      let B = 11 + 9 * v + 6 * (1 - u);
      // 紫 / 玫 / 青 / 琥珀
      const roseMask = smoothstep(0.5, 0.88, n2) * smoothstep(0.2, 0.7, u) * smoothstep(0.65, 0.15, v);
      const tealMask = smoothstep(0.52, 0.85, n3 * 0.6 + n1 * 0.4) * smoothstep(0.4, 0.85, 1 - v) * (1 - 0.4 * smoothstep(0.5, 1, u));
      R += 30 * cloud + 26 * cloud2 + 34 * roseMask + 8 * tealMask;
      G += 12 * cloud + 8 * cloud2 + 9 * roseMask + 24 * tealMask;
      B += 44 * cloud + 30 * cloud2 + 18 * roseMask + 32 * tealMask;
      // 右上角 K 型橙矮星的暖晕（画外）
      const gx = (u - 1.02) * 1.2;
      const gy = (v - 0.0) * 1.2;
      const sun = Math.exp(-Math.sqrt(gx * gx + gy * gy) * 3.0);
      R += 56 * sun;
      G += 27 * sun;
      B += 11 * sun;
      // 暗尘带
      const lane = smoothstep(0.58, 0.85, n2 * 0.6 + n3 * 0.4) * band;
      const lf = 1 - 0.48 * lane;
      R *= lf; G *= lf; B *= lf;
      const i = (y * NW + x) * 4;
      d[i] = clamp255(R);
      d[i + 1] = clamp255(G);
      d[i + 2] = clamp255(B);
      d[i + 3] = 255;
    }
  }
  nctx.putImageData(img, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(nc, 0, 0, W, H);

  // 额外柔光斑（青 / 玫 / 紫）
  const glow = (x, y, r, rgb, a) => {
    const g = ctx.createRadialGradient(x * W, y * H, 0, x * W, y * H, r * W);
    g.addColorStop(0, `rgba(${rgb},${a})`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  };
  ctx.globalCompositeOperation = 'lighter';
  glow(0.12, 0.9, 0.42, '20,72,76', 0.20);
  glow(0.92, 0.06, 0.34, '112,62,28', 0.22);
  glow(0.66, 0.32, 0.45, '66,32,96', 0.16);
  glow(0.2, 0.2, 0.3, '40,24,84', 0.14);
  ctx.globalCompositeOperation = 'source-over';

  // 星星（背景层：细小、克制）
  const rng = mulberry32(777);
  const tints = ['255,250,255', '226,214,255', '255,220,190', '188,255,246', '206,196,255'];
  for (let i = 0; i < 520; i++) {
    let u = rng();
    let v = rng();
    if (i < 150) {
      // 沿银河带加密度
      u = rng();
      const bandY = 0.86 - 0.76 * u + 0.055 * Math.sin(u * 4.6 + 0.7);
      v = clamp(bandY + (rng() + rng() + rng() - 1.5) * 0.13, 0, 1);
    }
    const size = 0.3 + Math.pow(rng(), 5.2) * 1.75;
    const alpha = 0.14 + Math.pow(rng(), 2.2) * 0.68;
    ctx.fillStyle = `rgba(${tints[(rng() * tints.length) | 0]},${alpha.toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(u * W, v * H, size, 0, TAU);
    ctx.fill();
  }
  // 少量亮星带十字晕
  for (let i = 0; i < 8; i++) {
    const u = 0.08 + rng() * 0.84;
    const v = 0.06 + rng() * 0.82;
    const x = u * W;
    const y = v * H;
    const R = 7 + rng() * 9;
    const g = ctx.createRadialGradient(x, y, 0, x, y, R);
    g.addColorStop(0, 'rgba(255,248,236,0.85)');
    g.addColorStop(0.25, 'rgba(220,208,255,0.32)');
    g.addColorStop(1, 'rgba(190,170,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - R, y - R, R * 2, R * 2);
    ctx.strokeStyle = 'rgba(240,232,255,0.22)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(x - R * 1.8, y);
    ctx.lineTo(x + R * 1.8, y);
    ctx.moveTo(x, y - R * 1.3);
    ctx.lineTo(x, y + R * 1.3);
    ctx.stroke();
  }
  // 轻微暗角
  const vg = ctx.createRadialGradient(W * 0.5, H * 0.5, Math.min(W, H) * 0.32, W * 0.5, H * 0.5, Math.max(W, H) * 0.72);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(2,1,6,0.52)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, W, H);
  return cv;
}

// ---------------------------------------------------------------------------
// Shaders
// ---------------------------------------------------------------------------
const FULLSCREEN_VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const BG_FRAG = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tBg;
uniform float uTime;
uniform float uViewAspect;
uniform float uTexAspect;
uniform vec2 uShift;
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
void main() {
  vec2 uv = vUv - 0.5;
  float ratio = uViewAspect / max(uTexAspect, 0.001);
  if (ratio > 1.0) uv.y /= ratio; else uv.x *= ratio;
  uv = uv / 1.035 + 0.5 + uShift;
  uv = clamp(uv, 0.002, 0.998);
  vec3 c = texture2D(tBg, uv).rgb;
  c *= 0.955 + 0.045 * (0.5 + 0.5 * sin(uTime * 0.11));
  vec2 v = vUv - 0.5;
  c *= 1.0 - 0.20 * smoothstep(0.38, 0.82, length(v * vec2(1.04, 1.18)));
  gl_FragColor = vec4(max(c, 0.0), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor.rgb += (hash12(gl_FragCoord.xy * 0.73) - 0.5) * (1.5 / 255.0);
}
`;

const PLANET_VERT = /* glsl */ `
varying vec2 vUv;
varying vec3 vNormalW;
varying vec3 vPosW;
void main() {
  vUv = uv;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vPosW = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const PLANET_FRAG = /* glsl */ `
uniform sampler2D tDay;
uniform sampler2D tAux;
uniform vec3 uSunDir;
uniform float uTime;
varying vec2 vUv;
varying vec3 vNormalW;
varying vec3 vPosW;
void main() {
  vec3 N = normalize(vNormalW);
  vec3 V = normalize(cameraPosition - vPosW);
  float ndl = dot(N, uSunDir);
  float lit = smoothstep(-0.16, 0.42, ndl);
  vec3 day = texture2D(tDay, vUv).rgb;
  vec3 aux = texture2D(tAux, vUv).rgb;
  float dayLum = dot(day, vec3(0.299, 0.587, 0.114));
  vec3 sunTint = mix(vec3(1.0, 0.74, 0.62), vec3(0.97, 0.93, 1.0), lit);
  vec3 col = day * (0.038 + 1.02 * lit) * sunTint;
  // 晨昏线附近的暖色散射
  float term = exp(-pow(ndl / 0.24, 2.0));
  col += vec3(0.95, 0.44, 0.20) * term * (0.10 + 0.34 * dayLum) * 0.85;
  // 夜面灯点 + 极光
  float night = 1.0 - smoothstep(-0.22, 0.10, ndl);
  float tw = 0.78 + 0.22 * sin(uTime * 1.2 + vUv.x * 62.0 + vUv.y * 31.0);
  vec3 warmLights = vec3(1.0, 0.66, 0.32) * aux.r * 3.0 * tw;
  vec3 coolLights = vec3(0.34, 0.86, 0.92) * aux.b * 2.2 * tw;
  col += (warmLights + coolLights) * night;
  float aur = aux.g;
  col += vec3(0.28, 0.80, 1.0) * aur * (0.30 + 0.70 * night) *
    (0.74 + 0.26 * sin(uTime * 0.9 + vUv.x * 18.0)) * 0.58;
  // 大气边缘光
  float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.4);
  vec3 rimCol = mix(vec3(0.40, 0.20, 0.72), vec3(0.98, 0.55, 0.36), smoothstep(-0.1, 0.7, ndl) * 0.62);
  rimCol = mix(rimCol, vec3(0.24, 0.78, 0.86), 0.34 * (1.0 - lit));
  col += rimCol * fres * (0.5 + 0.6 * lit) * 1.55;
  gl_FragColor = vec4(max(col, 0.0), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const ATMO_VERT = /* glsl */ `
varying vec3 vN;
varying vec3 vV;
varying vec3 vNW;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * normal);
  vNW = normalize(mat3(modelMatrix) * normal);
  vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}
`;

const ATMO_FRAG = /* glsl */ `
uniform vec3 uSunDir;
varying vec3 vN;
varying vec3 vV;
varying vec3 vNW;
void main() {
  float rim = pow(clamp(1.0 - abs(dot(normalize(vN), normalize(vV))), 0.0, 1.0), 2.7);
  float lit = smoothstep(-0.32, 0.62, dot(normalize(vNW), uSunDir));
  vec3 c = mix(vec3(0.26, 0.13, 0.52), vec3(0.98, 0.55, 0.36), lit * 0.78);
  c += vec3(0.13, 0.52, 0.58) * 0.35 * (1.0 - lit);
  float a = pow(rim, 1.5) * (0.34 + 0.52 * lit);
  gl_FragColor = vec4(c * a * 1.85, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

// 通用点精灵 shader：星点 / 尘埃（柔边圆点 + 闪烁）
const POINT_VERT = /* glsl */ `
attribute float aSize;
attribute float aPhase;
attribute vec3 aColor;
uniform float uScale;
uniform float uTime;
uniform float uTwinkle;
varying vec3 vCol;
varying float vA;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(aSize * uScale / max(-mv.z, 0.6), 1.0, 46.0);
  float tw = 1.0 - uTwinkle * (0.5 + 0.5 * sin(uTime * (0.35 + aPhase * 1.25) + aPhase * 41.0));
  vCol = aColor;
  vA = tw;
}
`;

const POINT_FRAG = /* glsl */ `
varying vec3 vCol;
varying float vA;
void main() {
  vec2 q = gl_PointCoord - 0.5;
  float d = length(q);
  float a = smoothstep(0.5, 0.06, d);
  a *= a;
  gl_FragColor = vec4(vCol * a * vA, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

// 动作 / 竞标进度弧（billboard quad）
const ARC_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const ARC_FRAG = /* glsl */ `
varying vec2 vUv;
uniform float uProgress;
uniform float uOpacity;
uniform float uInner;
uniform float uOuter;
uniform vec3 uColor;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  if (r < 0.12 || r > 0.995) discard;
  float a = atan(p.x, p.y);
  if (a < 0.0) a += 6.28318530718;
  float ang = a / 6.28318530718;
  float band = smoothstep(uInner - 0.035, uInner + 0.02, r) * (1.0 - smoothstep(uOuter - 0.02, uOuter + 0.035, r));
  float prog = clamp(uProgress, 0.0, 1.0);
  float fill = 1.0 - smoothstep(prog - 0.006, prog + 0.006, ang);
  fill *= step(0.0015, prog);
  float head = exp(-pow((ang - prog) * 32.0, 2.0)) * step(0.004, prog);
  float track = band * 0.13 * (1.0 - fill);
  float g = (band * fill + band * head * 2.4 + track) * uOpacity;
  gl_FragColor = vec4(uColor * g, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

// ---------------------------------------------------------------------------
// 节点几何体：不规则岩球 / 晶体 / 小构件
// ---------------------------------------------------------------------------
function makeRockGeo(seed, detail = 1, amp = 0.24) {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const pos = g.attributes.position;
  const n = makeValueNoise(seed * 37 + 5);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const d = 1 + amp * (fbm(n, x * 1.7 + 5.1, y * 1.7 + z * 1.3 + 2.3, 2) - 0.5) * 2 +
      amp * 0.35 * (fbm(n, z * 2.4 + 7.7, x * 2.4 + y * 1.6 + 1.1, 2) - 0.5) * 2;
    pos.setXYZ(i, x * d, y * d * 0.92, z * d);
  }
  g.computeVertexNormals();
  return g;
}

// ---------------------------------------------------------------------------
// 小工具
// ---------------------------------------------------------------------------
function orbitR(def) {
  const r = def && def.orbit ? Number(def.orbit.r) : NaN;
  return Number.isFinite(r) ? r : 6;
}
function orbitAngle(def) {
  const a = def && def.orbit ? Number(def.orbit.angle) : NaN;
  return Number.isFinite(a) ? a : 0;
}
function orbitY(def) {
  const y = def && def.orbit ? Number(def.orbit.y) : NaN;
  return Number.isFinite(y) ? y : 0;
}
function siteWorldPos(def) {
  const r = orbitR(def);
  const a = orbitAngle(def);
  return new THREE.Vector3(Math.cos(a) * r, orbitY(def) * ORBIT_Y, Math.sin(a) * r);
}

function normalizeSites(input) {
  let list = input;
  if (!list) list = DEFAULT_SITES;
  if (!Array.isArray(list)) list = Object.values(list || {});
  return list.filter((s) => s && s.id && s.orbit);
}

function readSiteState(state, siteId) {
  const hasSites = !!(state && state.sites && typeof state.sites === 'object');
  const s = hasSites ? state.sites[siteId] : null;
  if (!s) {
    if (hasSites) {
      return { revealed: false, surveyed: false, owner: null, rival: null, claim: 0, rivalClaim: 0, action: null };
    }
    // 没有 state 时给一张「预览星图」：全部已测绘、无主。
    return { revealed: true, surveyed: true, owner: null, rival: null, claim: 0, rivalClaim: 0, action: null };
  }
  return {
    revealed: !!s.revealed,
    surveyed: !!s.surveyed,
    owner: s.owner || null,
    rival: s.rival || null,
    claim: Number.isFinite(+s.claim) ? +s.claim : 0,
    rivalClaim: Number.isFinite(+s.rivalClaim) ? +s.rivalClaim : 0,
    action: s.action && typeof s.action === 'object' ? s.action : null,
  };
}

function actionProgress(act) {
  if (!act) return 0;
  const rem = Number(act.remaining);
  const tot = Number(act.total);
  if (Number.isFinite(rem) && Number.isFinite(tot) && tot > 0) return clamp(1 - rem / tot, 0, 1);
  return 0;
}

// 精灵世界尺寸换算（环纹理主环半径 = 0.78125 归一化）
const RING_TEX_R = 100 / 128;

// ---------------------------------------------------------------------------
// 主工厂
// ---------------------------------------------------------------------------
export function createStarScene(canvas, sitesDefs) {
  if (!canvas || typeof canvas.getContext !== 'function') {
    throw new Error('createStarScene: 需要 <canvas> 元素');
  }
  // 同一块 canvas 重建时，先把旧实例清干净（防 rAF / WebGL 上下文泄漏）。
  const prev = canvas.__zigaiStarScene;
  if (prev && typeof prev.dispose === 'function') {
    try { prev.dispose(); } catch { /* ignore */ }
  }

  const sites = normalizeSites(sitesDefs);
  const nSites = sites.length;
  const siteIndex = new Map(sites.map((s, i) => [s.id, i]));

  // ---- 资源追踪（dispose 用） ----------------------------------------------
  const ownedGeo = new Set();
  const ownedMat = new Set();
  const ownedTex = new Set();
  const trackG = (g) => { ownedGeo.add(g); return g; };
  const trackM = (m) => { ownedMat.add(m); return m; };
  const trackT = (t) => { ownedTex.add(t); return t; };

  function canvasTex(cv, { srgb = true, wrap = false, mip = true } = {}) {
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.wrapS = wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    t.wrapT = wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    t.magFilter = THREE.LinearFilter;
    if (mip) {
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.generateMipmaps = true;
    } else {
      t.minFilter = THREE.LinearFilter;
      t.generateMipmaps = false;
    }
    t.needsUpdate = true;
    return trackT(t);
  }

  // ---- renderer -------------------------------------------------------------
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    depth: true,
    stencil: false,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.autoClear = false;

  let disposed = false;
  let paused = false;
  let visible = typeof document !== 'undefined' ? !document.hidden : true;
  let raf = 0;
  let lastNow = 0;
  let simTime = 0;
  let lastRectCheck = 0;

  let sizeW = 0;
  let sizeH = 0;
  let dpr = 1;
  let lastBgAspect = 0;
  let bgTimer = 0;

  let selectedId = null;
  let hoveredId = null;
  let onSelect = null;

  // ---- 颜色表 ---------------------------------------------------------------
  const C = {
    neutral: new THREE.Color(HEX.neutral),
    neutralDim: new THREE.Color(HEX.neutralDim),
    hidden: new THREE.Color(HEX.hidden),
    fog: new THREE.Color(HEX.fog),
    white: new THREE.Color(HEX.white),
    gold: new THREE.Color(HEX.gold),
    cyan: new THREE.Color(HEX.cyan),
    ice: new THREE.Color(HEX.ice),
  };
  const ownerColors = {};
  for (const [id, hex] of Object.entries(OWNER_HEX)) ownerColors[id] = new THREE.Color(hex);
  const ownerColor = (id) => ownerColors[id] || C.neutral;

  // ---- 共享纹理 -------------------------------------------------------------
  const texGlow = canvasTex(paintGlowTile(), { srgb: false });
  const texFlare = canvasTex(paintFlareTile(), { srgb: false });
  const texFog = canvasTex(paintFogTile(), { srgb: false });
  const texRingSolid = canvasTex(paintRingTile('solid'));
  const texRingDash = canvasTex(paintRingTile('dashed'));
  const texRingHover = canvasTex(paintRingTile('hover'));
  const texRingSelect = canvasTex(paintRingTile('select'));
  const texBeam = canvasTex(paintBeamTile(), { srgb: false });
  const texTail = canvasTex(paintTailTile());
  const texDustRing = canvasTex(paintDustRingTile());
  const texPlanetDay = canvasTex(paintPlanetDay());
  const texPlanetAux = canvasTex(paintPlanetAux(), { srgb: false });
  const texMoon = canvasTex(paintMoonTile());

  // ---- 背景（独立正交场景，先画） ------------------------------------------
  const bgScene = new THREE.Scene();
  const bgCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const bgUniforms = {
    tBg: { value: null },
    uTime: { value: 0 },
    uViewAspect: { value: 1.6 },
    uTexAspect: { value: 1.6 },
    uShift: { value: new THREE.Vector2(0, 0) },
  };
  const bgMat = trackM(new THREE.ShaderMaterial({
    uniforms: bgUniforms,
    vertexShader: FULLSCREEN_VERT,
    fragmentShader: BG_FRAG,
    depthTest: false,
    depthWrite: false,
  }));
  const bgGeo = trackG(new THREE.PlaneGeometry(2, 2));
  const bgMesh = new THREE.Mesh(bgGeo, bgMat);
  bgMesh.frustumCulled = false;
  bgScene.add(bgMesh);
  let bgTexture = null;

  function rebuildBackground(force) {
    if (disposed || !sizeW || !sizeH) return;
    const a = sizeW / sizeH;
    if (!force && Math.abs(a - lastBgAspect) < 0.075) return;
    const long = 1024;
    let bw;
    let bh;
    if (a >= 1) { bw = long; bh = Math.max(220, Math.round(long / a)); } else { bh = long; bw = Math.max(220, Math.round(long * a)); }
    const cv = paintBackgroundCanvas(bw, bh);
    const next = canvasTex(cv, { srgb: true, mip: false });
    next.wrapS = THREE.ClampToEdgeWrapping;
    next.wrapT = THREE.ClampToEdgeWrapping;
    const old = bgTexture;
    bgTexture = next;
    bgUniforms.tBg.value = next;
    bgUniforms.uTexAspect.value = bw / bh;
    lastBgAspect = a;
    if (old) {
      ownedTex.delete(old);
      try { old.dispose(); } catch { /* ignore */ }
    }
  }

  // ---- 主场景 ---------------------------------------------------------------
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 320);
  camera.position.set(0, 16, 22);

  // 灯光只作用于小岩球 / 机械体（行星用自定义 shader）。
  const hemi = new THREE.HemisphereLight(0x9f8dd8, 0x1a1128, 1.25);
  scene.add(hemi);
  const sunLight = new THREE.DirectionalLight(0xffe6cf, 2.7);
  sunLight.position.copy(SUN_DIR).multiplyScalar(30);
  scene.add(sunLight);
  const rimLight = new THREE.DirectionalLight(0x7c66d8, 0.8);
  rimLight.position.set(-8, 4, -10);
  scene.add(rimLight);

  // ---- 紫垓 ---------------------------------------------------------------
  const planetTilt = new THREE.Group();
  planetTilt.rotation.x = 0.36;
  planetTilt.rotation.z = 0.31;
  scene.add(planetTilt);

  const planetGeo = trackG(new THREE.SphereGeometry(PLANET_R, 56, 40));
  const planetMat = trackM(new THREE.ShaderMaterial({
    uniforms: {
      tDay: { value: texPlanetDay },
      tAux: { value: texPlanetAux },
      uSunDir: { value: SUN_DIR },
      uTime: { value: 0 },
    },
    vertexShader: PLANET_VERT,
    fragmentShader: PLANET_FRAG,
  }));
  const planetMesh = new THREE.Mesh(planetGeo, planetMat);
  planetMesh.rotation.y = 1.9;
  planetTilt.add(planetMesh);

  const atmoGeo = trackG(new THREE.SphereGeometry(PLANET_R * 1.075, 40, 28));
  const atmoMat = trackM(new THREE.ShaderMaterial({
    uniforms: { uSunDir: { value: SUN_DIR } },
    vertexShader: ATMO_VERT,
    fragmentShader: ATMO_FRAG,
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  }));
  const atmoMesh = new THREE.Mesh(atmoGeo, atmoMat);
  atmoMesh.renderOrder = 2;
  planetTilt.add(atmoMesh);

  // 行星背后的大柔光（放在行星后一点，受 depth 遮挡，只在轮廓外发光）
  const haloMat = trackM(new THREE.SpriteMaterial({
    map: texGlow,
    color: new THREE.Color('#7e48c0'),
    transparent: true,
    opacity: 0.42,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
  }));
  const halo = new THREE.Sprite(haloMat);
  halo.position.set(-0.2, 0.15, -0.9);
  halo.scale.set(6.6, 5.4, 1);
  halo.renderOrder = 1;
  scene.add(halo);

  // 细尘埃环（平面贴图，XZ 平面略倾）
  const ringPlaneSize = 5.3;
  const ringGeo = trackG(new THREE.PlaneGeometry(ringPlaneSize, ringPlaneSize));
  const ringMat = trackM(new THREE.MeshBasicMaterial({
    map: texDustRing,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: true,
  }));
  const dustRing = new THREE.Mesh(ringGeo, ringMat);
  dustRing.rotation.x = -Math.PI / 2 + 0.12;
  dustRing.rotation.z = 0.10;
  dustRing.position.y = -0.02;
  dustRing.renderOrder = 3;
  scene.add(dustRing);

  // ---- 弦月（与弦月背站共用位置；即使 site 未揭示，月亮本身也在） -----------
  const moonNodeIndex = siteIndex.has('xianyue') ? siteIndex.get('xianyue') : -1;
  const moonPos = moonNodeIndex >= 0 ? siteWorldPos(sites[moonNodeIndex]) : new THREE.Vector3(2.67, 0.345, -1.58);
  const moonGeo = trackG(new THREE.SphereGeometry(0.40, 30, 22));
  const moonMat = trackM(new THREE.MeshPhongMaterial({
    map: texMoon,
    color: 0xd6cfe4,
    specular: 0x2a2434,
    shininess: 8,
    emissive: 0x0c0a12,
  }));
  const moonMesh = new THREE.Mesh(moonGeo, moonMat);
  moonMesh.position.copy(moonPos);
  moonMesh.rotation.set(0.2, 1.2, 0.16);
  scene.add(moonMesh);
  let moonDimCur = 1;

  // ---- 节点 -----------------------------------------------------------------
  const nodes = [];
  const nodeById = new Map();
  const hitMeshes = [];
  const glowGeo = trackG(new THREE.SphereGeometry(1, 8, 6));
  const hitMat = trackM(new THREE.MeshBasicMaterial({ visible: false }));
  const basePlaneGeo = trackG(new THREE.PlaneGeometry(1, 1));
  const arcMaterials = [];

  // 共享小几何
  const gBox = trackG(new THREE.BoxGeometry(1, 1, 1));
  const gCyl = trackG(new THREE.CylinderGeometry(1, 1, 1, 7));
  const gCone = trackG(new THREE.ConeGeometry(1, 1, 7));
  const gSph = trackG(new THREE.SphereGeometry(1, 14, 10));
  const gOcta = trackG(new THREE.OctahedronGeometry(1, 0));
  const gDisc = trackG(new THREE.CircleGeometry(1, 18));
  const gTorusArc = trackG(new THREE.TorusGeometry(0.30, 0.05, 6, 20, Math.PI * 1.32));
  const gTorusArc2 = trackG(new THREE.TorusGeometry(0.42, 0.085, 6, 26, TAU * 0.72));
  const gTorusArc3 = trackG(new THREE.TorusGeometry(0.3, 0.035, 5, 18, Math.PI * 1.6));
  const gTorusRing = trackG(new THREE.TorusGeometry(0.32, 0.018, 5, 30));
  const gTorusSmall = trackG(new THREE.TorusGeometry(0.2, 0.035, 5, 24));

  function matPhong(color, opts = {}) {
    return trackM(new THREE.MeshPhongMaterial({
      color,
      flatShading: opts.flat !== false,
      shininess: opts.shininess ?? 26,
      specular: opts.specular ?? 0x9d8cb4,
      emissive: opts.emissive ?? 0x000000,
      side: opts.side ?? THREE.FrontSide,
    }));
  }
  function matBasic(color, opts = {}) {
    return trackM(new THREE.MeshBasicMaterial({
      color,
      transparent: !!opts.transparent,
      opacity: opts.opacity ?? 1,
      blending: opts.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      depthWrite: opts.depthWrite ?? true,
      side: opts.side ?? THREE.FrontSide,
    }));
  }
  function addMesh(parent, geo, mat, pos = [0, 0, 0], scale = [1, 1, 1], rot = [0, 0, 0]) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(pos[0], pos[1], pos[2]);
    if (typeof scale === 'number') m.scale.setScalar(scale);
    else m.scale.set(scale[0], scale[1], scale[2]);
    m.rotation.set(rot[0], rot[1], rot[2]);
    parent.add(m);
    return m;
  }
  function sprite(tex, color, opts = {}) {
    const mat = trackM(new THREE.SpriteMaterial({
      map: tex,
      color: color || new THREE.Color('#ffffff'),
      transparent: true,
      opacity: 0,
      blending: opts.normal ? THREE.NormalBlending : THREE.AdditiveBlending,
      depthTest: opts.depthTest !== false,
      depthWrite: false,
      rotation: opts.rotation || 0,
    }));
    const sp = new THREE.Sprite(mat);
    sp.visible = false;
    if (opts.center) sp.center.set(opts.center[0], opts.center[1]);
    if (opts.renderOrder !== undefined) sp.renderOrder = opts.renderOrder;
    return sp;
  }

  // ---- 各类站点的本体造型 ---------------------------------------------------
  function buildBody(node, parent) {
    const def = node.def;
    const id = def.id;
    const kind = def.kind || '';
    const add = (geo, mat, pos, scale, rot) => addMesh(parent, geo, mat, pos, scale, rot);

    if (id === 'xianyue' || kind.includes('卫星')) {
      // 背站：月面上的小天线 + 灯，月亮本体是场景级 mesh。
      const steel = matPhong('#8d84a6', { shininess: 40, specular: 0xb8b0d0 });
      add(gCyl, steel, [0.02, 0.46, 0], [0.018, 0.34, 0.018]);
      add(gBox, steel, [0.02, 0.63, 0], [0.26, 0.022, 0.022]);
      add(gBox, steel, [0.02, 0.76, 0], [0.02, 0.26, 0.02]);
      const lampMat = matBasic('#b9fff4');
      add(gSph, lampMat, [0.02, 0.9, 0], 0.055);
      return;
    }

    if (kind.includes('彗星')) {
      const coreMat = matBasic('#e8ffff');
      add(gSph, coreMat, [0, 0, 0], 0.115);
      const iceMat = matPhong('#b9e9f3', { shininess: 60, specular: 0xe6ffff, emissive: 0x234a55 });
      add(gOcta, iceMat, [-0.1, 0.09, 0.05], [0.1, 0.2, 0.1], [0.4, 0.3, 0.5]);
      add(gOcta, iceMat, [0.1, -0.08, 0.02], [0.075, 0.14, 0.075], [0.1, 0.9, 0.3]);
      return;
    }

    if (id === 'huisheng' || kind.includes('残骸')) {
      const steel = matPhong('#8a7f9f', { shininess: 42, specular: 0xc4b9dc });
      const dark = matPhong('#514867', { shininess: 20 });
      add(gTorusArc, steel, [0, 0.02, 0], [1.25, 1.25, 1.25], [1.15, 0.3, 0.25]);
      add(gCyl, dark, [0.02, 0.07, 0], [0.022, 0.62, 0.022], [0.1, 0, 0.2]);
      add(gBox, steel, [0.12, 0.26, 0], [0.44, 0.035, 0.035], [0, 0, 0.28]);
      add(gDisc, matPhong('#9a8eb4', { shininess: 55, specular: 0xd6c9f2, side: THREE.DoubleSide }),
        [-0.12, 0.33, 0.04], 0.13, [0.7, 0.3, 0.25]);
      add(gBox, dark, [0.26, -0.06, 0.08], [0.15, 0.09, 0.12], [0.4, 0.5, 0.2]);
      add(gBox, dark, [-0.2, -0.16, 0.1], [0.11, 0.07, 0.1], [0.1, 0.9, 0.4]);
      // 残存的红色信号灯
      add(gSph, matBasic('#ff6f8e'), [0.02, 0.44, 0], 0.038);
      return;
    }

    if (id === 'yuangai' || kind.includes('哨站')) {
      const steel = matPhong('#b8b6d0', { shininess: 50, specular: 0xf2f0ff });
      const dark = matPhong('#565070', { shininess: 24 });
      add(gCyl, dark, [0, -0.02, 0], [0.19, 0.07, 0.19]);
      add(gCyl, steel, [0, 0.27, 0], [0.024, 0.56, 0.024]);
      add(gBox, steel, [0.03, 0.42, 0], [0.36, 0.028, 0.028], [0, 0, 0.06]);
      add(gBox, steel, [-0.04, 0.3, 0.02], [0.24, 0.022, 0.022], [0, 0, -0.12]);
      add(gSph, matBasic('#f6f4ff'), [0, 0.57, 0], 0.062);
      add(gTorusRing, steel, [0, 0.1, 0], [1.15, 1.15, 1.15], [Math.PI / 2, 0, 0]);
      return;
    }

    if (id === 'dunhuan' || kind.includes('聚落船')) {
      const bronze = matPhong('#907a62', { shininess: 34, specular: 0xdcc4a0 });
      const dark = matPhong('#4b435c', { shininess: 18 });
      add(gTorusArc2, bronze, [0, 0.03, 0], [1.28, 1.28, 1.28], [1.2, 0.35, 0.35]);
      add(gTorusArc3, dark, [0.03, 0.04, -0.02], [1.02, 1.02, 1.02], [1.05, -0.3, 0.6]);
      add(gSph, dark, [0.02, 0.02, 0.02], [0.12, 0.11, 0.12]);
      add(gBox, bronze, [0.26, 0.06, 0.02], [0.32, 0.035, 0.04], [0, 0.3, 0.35]);
      add(gBox, bronze, [-0.26, -0.05, 0.05], [0.3, 0.03, 0.035], [0.2, -0.4, 0.15]);
      add(gSph, matBasic('#ffd7a0'), [0.02, 0.02, 0.02], 0.032);
      return;
    }

    if (id === 'chijing' || kind.includes('集光阵')) {
      const rose = matPhong('#ff9b84', {
        shininess: 85, specular: 0xffe2c8, emissive: 0x5c1e1a, side: THREE.DoubleSide,
      });
      const steel = matPhong('#6e5d74', { shininess: 30 });
      add(gSph, matPhong('#b1877f', { shininess: 40 }), [0, 0.02, 0], [0.09, 0.085, 0.09]);
      add(gTorusRing, steel, [0, 0.02, 0], [1.05, 1.05, 1.05], [1.15, 0.25, 0.2]);
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * TAU + 0.35;
        const rr = 0.33;
        add(gDisc, rose, [Math.cos(a) * rr, 0.1 + (k % 2) * 0.07, Math.sin(a) * rr],
          [0.17, 0.13, 1], [0.35 - (k % 2) * 0.5, a + 0.5, 0.35]);
      }
      return;
    }

    if (id === 'guihang' || kind.includes('灯塔')) {
      const bronze = matPhong('#b28a58', { shininess: 55, specular: 0xffdca8, emissive: 0x221407 });
      add(gCyl, bronze, [0, -0.05, 0], [0.15, 0.12, 0.15]);
      add(gCone, bronze, [0, 0.13, 0], [0.14, 0.2, 0.14]);
      add(gTorusSmall, bronze, [0, 0.04, 0], [1.15, 1.15, 1.15], [Math.PI / 2, 0, 0]);
      add(gSph, matBasic('#ffe3ad'), [0, 0.28, 0], [0.115, 0.13, 0.115]);
      add(gTorusRing, bronze, [0, 0.27, 0], [1.55, 1.55, 1.55], [Math.PI / 2 + 0.25, 0, 0.15]);
      add(gTorusRing, bronze, [0, 0.34, 0], [1.25, 1.25, 1.25], [Math.PI / 2 - 0.3, 0.2, 0]);
      return;
    }

    // 矮行星 / 柯伊伯带天体（以及未知 fallback）
    const rockSpec = {
      shuangji: { color: '#a6afcb', r: 0.265, seed: 3 },
      yanjiu: { color: '#c7a0a4', r: 0.235, seed: 7 },
      jinyu: { color: '#7d5266', r: 0.235, seed: 11 },
      hanzhi: { color: '#8d99b9', r: 0.23, seed: 17 },
      heibing: { color: '#342d46', r: 0.26, seed: 23 },
    }[id] || { color: '#8b6078', r: 0.23, seed: 31 + node.index };
    const rockGeo = trackG(makeRockGeo(rockSpec.seed, 1, 0.25));
    const rockMat = matPhong(rockSpec.color, {
      shininess: 16, specular: 0x6d6282, emissive: 0x0b0710, flat: true,
    });
    addMesh(parent, rockGeo, rockMat, [0, 0, 0], rockSpec.r * 1.14,
      [0.3, rockSpec.seed * 0.7, 0.2]);

    if (id === 'shuangji') {
      // 蓝白霜冠 + 冰棱
      add(gSph, matPhong('#d9e5f4', { shininess: 30, emissive: 0x1b2633 }), [0.02, 0.19, 0.02], [0.15, 0.07, 0.15], [0.2, 0, 0.15]);
      add(gOcta, matPhong('#bfe9f6', { shininess: 60, emissive: 0x1c3c46 }), [0.16, 0.12, 0.08], [0.06, 0.13, 0.06], [0.2, 0.4, 0.5]);
      add(gOcta, matPhong('#bfe9f6', { shininess: 60, emissive: 0x1c3c46 }), [-0.12, 0.1, 0.13], [0.05, 0.1, 0.05], [0.5, 0.2, 0.2]);
    } else if (id === 'yanjiu') {
      // 盐雾喷口：粉白晶簇
      add(gCone, matPhong('#f2d9da', { shininess: 18, emissive: 0x2a1c1e }), [0.02, 0.23, 0.0], [0.09, 0.2, 0.09], [0.1, 0.2, 0.15]);
      add(gOcta, matPhong('#ffd9d3', { shininess: 40, emissive: 0x2a1a18 }), [-0.14, 0.13, 0.08], [0.055, 0.1, 0.055], [0.2, 0.2, 0.5]);
    } else if (id === 'jinyu') {
      const crystal = matPhong('#c59bff', { shininess: 70, emissive: 0x3d2260, specular: 0xf0dcff });
      add(gOcta, crystal, [0.13, 0.2, 0.07], [0.06, 0.22, 0.06], [0.2, 0.4, 0.3]);
      add(gOcta, crystal, [-0.15, 0.13, 0.12], [0.05, 0.17, 0.05], [0.5, 0.2, 0.1]);
      add(gOcta, crystal, [0.02, 0.17, -0.16], [0.045, 0.14, 0.045], [-0.3, 0.2, 0.5]);
    } else if (id === 'hanzhi') {
      add(gSph, matPhong('#d5e0f1', { shininess: 26, emissive: 0x17202e }), [-0.03, 0.17, 0.02], [0.14, 0.065, 0.14], [0.2, 0, 0.2]);
      add(gOcta, matPhong('#b8d9ea', { shininess: 50, emissive: 0x162e3a }), [0.15, 0.1, 0.08], [0.045, 0.1, 0.045], [0.2, 0.3, 0.4]);
    } else if (id === 'heibing') {
      const glint = matPhong('#8e6dff', { shininess: 80, emissive: 0x3b2a7a, specular: 0xdcd0ff });
      add(gOcta, glint, [0.1, 0.17, 0.06], [0.05, 0.17, 0.05], [0.15, 0.2, 0.3]);
      add(gOcta, glint, [-0.14, 0.1, 0.1], [0.04, 0.12, 0.04], [0.3, 0.5, 0.1]);
      add(gOcta, matPhong('#7de6ff', { shininess: 70, emissive: 0x1b4756 }), [0.02, -0.08, 0.22], [0.035, 0.09, 0.035], [0.5, 0.2, 0.3]);
    }
  }

  // ---- 建节点 ---------------------------------------------------------------
  for (let i = 0; i < nSites; i++) {
    const def = sites[i];
    const pos = siteWorldPos(def);
    const node = {
      def,
      id: def.id,
      index: i,
      pos,
      isMoonSite: i === moonNodeIndex,
      st: null,
      cur: {}, tgt: {},
      beamH: 1.9,
      heart: def.id === 'guihang',
      arcColor: new THREE.Color(HEX.cyan),
      rivalColor: new THREE.Color(HEX.neutral),
      arcProgRaw: 0,
      rivalProgRaw: 0,
    };
    const VIZ = ['glow', 'gScale', 'fog', 'ringDash', 'ringBase', 'ringOwner', 'beam', 'tip', 'tipScale', 'body', 'tail', 'arcOp', 'arcProg', 'rivalOp', 'rivalProg'];
    for (const k of VIZ) { node.cur[k] = 0; node.tgt[k] = 0; }

    // 本体
    const bodyGrp = new THREE.Group();
    bodyGrp.position.copy(pos);
    scene.add(bodyGrp);
    node.bodyGrp = bodyGrp;
    buildBody(node, bodyGrp);

    // 本体组缓转：岩球/机械体一起绕本体 y 轴慢转（机械体转得慢一点更利落）。
    node.bodyGrp.rotation.y = i * 1.37;
    node.spinSpeed = 0;
    // 仅对岩球做很慢的自转（其他机械体保持静止更利落）
    if ((def.kind || '').includes('矮行星') || (def.kind || '').includes('柯伊伯')) {
      node.spinSpeed = 0.045 + (i % 3) * 0.012;
    }

    // 精灵：光晕 / 虚线环 / 中性环 / 归属环 / 雾 / 光柱 / 核心星芒
    const spGlow = sprite(texGlow, C.neutral, { renderOrder: 4 });
    const spRingDash = sprite(texRingDash, C.neutralDim, { renderOrder: 6 });
    const spRingBase = sprite(texRingSolid, C.neutral, { renderOrder: 6 });
    const spRingOwner = sprite(texRingSolid, C.neutral, { renderOrder: 7 });
    const spFog = sprite(texFog, C.fog, { normal: true, depthTest: true, renderOrder: 3 });
    const spBeam = sprite(texBeam, C.cyan, { center: [0.5, 0], renderOrder: 5 });
    const spTip = sprite(texFlare, C.white, { renderOrder: 8 });

    spGlow.position.copy(pos);
    spRingDash.position.copy(pos);
    spRingBase.position.copy(pos);
    spRingOwner.position.copy(pos);
    spFog.position.copy(pos);
    if (i === moonNodeIndex) spFog.position.set(pos.x - 0.4, pos.y + 0.36, pos.z + 0.1);
    spBeam.position.copy(pos);
    spTip.position.copy(pos);

    // 环的基准世界尺寸（主环半径 → 纹理 0.78125 半径）
    spRingDash.scale.setScalar((2 * 0.64) / RING_TEX_R);
    spRingBase.scale.setScalar((2 * 0.61) / RING_TEX_R);
    spRingOwner.scale.setScalar((2 * 0.67) / RING_TEX_R);
    spFog.scale.set(2.7, 2.3, 1);

    node.sprites = {
      glow: spGlow, ringDash: spRingDash, ringBase: spRingBase, ringOwner: spRingOwner,
      fog: spFog, beam: spBeam, tip: spTip,
    };
    node.fogScale = i === moonNodeIndex ? 0.6 : 1;
    for (const sp of Object.values(node.sprites)) scene.add(sp);

    // 彗尾（bainao）：world-space billboard plane，沿背日方向
    if (def.id === 'bainao') {
      const tailMat = trackM(new THREE.MeshBasicMaterial({
        map: texTail,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: true,
      }));
      const tg = new THREE.PlaneGeometry(1, 1);
      tg.translate(0.5, 0, 0);
      trackG(tg);
      const tailMesh = new THREE.Mesh(tg, tailMat);
      tailMesh.scale.set(3.4, 1.05, 1);
      const tailGrp = new THREE.Group();
      tailGrp.position.copy(pos);
      tailGrp.add(tailMesh);
      scene.add(tailGrp);
      node.tail = { grp: tailGrp, mesh: tailMesh, mat: tailMat };
      node.tailDir = new THREE.Vector3(-SUN_DIR.x, 0.10, -SUN_DIR.z).normalize();
      node.tailLen = 3.4;
    }

    // 动作 / 竞标进度弧
    function makeArcMesh(inner, outer, scale, renderOrder) {
      const mat = trackM(new THREE.ShaderMaterial({
        uniforms: {
          uProgress: { value: 0 },
          uOpacity: { value: 0 },
          uColor: { value: new THREE.Color(HEX.cyan) },
          uInner: { value: inner },
          uOuter: { value: outer },
        },
        vertexShader: ARC_VERT,
        fragmentShader: ARC_FRAG,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthTest: false,
        depthWrite: false,
        side: THREE.DoubleSide,
      }));
      arcMaterials.push(mat);
      const m = new THREE.Mesh(basePlaneGeo, mat);
      m.position.copy(pos);
      m.scale.set(scale, scale, 1);
      m.visible = false;
      m.renderOrder = renderOrder;
      m.frustumCulled = false;
      scene.add(m);
      return m;
    }
    node.arcMesh = makeArcMesh(0.655, 0.725, 2.25, 9);
    node.rivalMesh = makeArcMesh(0.79, 0.845, 2.35, 8);

    // 不可见热区球
    const hit = new THREE.Mesh(glowGeo, hitMat);
    hit.position.copy(pos);
    hit.scale.setScalar(0.98);
    hit.userData.siteId = def.id;
    scene.add(hit);
    hitMeshes.push(hit);
    node.hit = hit;

    nodeById.set(def.id, node);
    nodes.push(node);
  }

  // ---- 轨道线（合并成一个 LineSegments） -------------------------------------
  const orbitPositions = [];
  const orbitDescs = []; // { si, layer: 0 ring | 1 arc | 2 arc2 | 3 tick | 4 dash, fade }
  const ringSegs = 96;
  const arcHalf = 0.42;
  const arcSegs = 26;
  function pushOrbitVertex(x, z, si, layer, fade) {
    orbitPositions.push(x, 0, z);
    orbitDescs.push({ si, layer, fade });
  }
  for (let si = 0; si < nSites; si++) {
    const r = orbitR(sites[si]);
    const a = orbitAngle(sites[si]);
    // 完整轨道细线
    for (let k = 0; k < ringSegs; k++) {
      const t0 = (k / ringSegs) * TAU;
      const t1 = ((k + 1) / ringSegs) * TAU;
      pushOrbitVertex(Math.cos(t0) * r, Math.sin(t0) * r, si, 0, 1);
      pushOrbitVertex(Math.cos(t1) * r, Math.sin(t1) * r, si, 0, 1);
    }
    // 站点方位亮弧（两端渐隐）
    for (let k = 0; k < arcSegs; k++) {
      const u0 = k / arcSegs;
      const u1 = (k + 1) / arcSegs;
      const f0 = Math.sin(Math.PI * u0);
      const f1 = Math.sin(Math.PI * u1);
      const a0 = a - arcHalf + u0 * arcHalf * 2;
      const a1 = a - arcHalf + u1 * arcHalf * 2;
      pushOrbitVertex(Math.cos(a0) * r, Math.sin(a0) * r, si, 1, f0);
      pushOrbitVertex(Math.cos(a1) * r, Math.sin(a1) * r, si, 1, f1);
      // 外侧伴弧（细一点的环境弧）
      pushOrbitVertex(Math.cos(a0) * (r + 0.055), Math.sin(a0) * (r + 0.055), si, 2, f0);
      pushOrbitVertex(Math.cos(a1) * (r + 0.055), Math.sin(a1) * (r + 0.055), si, 2, f1);
    }
    // 方位刻度（径向短线）
    pushOrbitVertex(Math.cos(a) * (r - 0.16), Math.sin(a) * (r - 0.16), si, 3, 1);
    pushOrbitVertex(Math.cos(a) * (r + 0.16), Math.sin(a) * (r + 0.16), si, 3, 1);
    // 未揭示：虚线弧（只露一小段「这里有尘影」）
    const DASH = 13;
    for (let k = 0; k < DASH; k++) {
      const u = (k + 0.5) / DASH;
      const ca = a - 0.48 + u * 0.96;
      const halfW = 0.018;
      const f = 0.5 + 0.5 * Math.sin(Math.PI * u);
      pushOrbitVertex(Math.cos(ca - halfW) * r, Math.sin(ca - halfW) * r, si, 4, f);
      pushOrbitVertex(Math.cos(ca + halfW) * r, Math.sin(ca + halfW) * r, si, 4, f);
    }
  }
  const orbitGeo = trackG(new THREE.BufferGeometry());
  orbitGeo.setAttribute('position', new THREE.Float32BufferAttribute(orbitPositions, 3));
  const orbitColorArr = new Float32Array(orbitPositions.length);
  const orbitColorAttr = new THREE.BufferAttribute(orbitColorArr, 3);
  orbitColorAttr.setUsage(THREE.DynamicDrawUsage);
  orbitGeo.setAttribute('color', orbitColorAttr);
  const orbitMat = trackM(new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 1,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: true,
  }));
  const orbitLines = new THREE.LineSegments(orbitGeo, orbitMat);
  orbitLines.frustumCulled = false;
  orbitLines.renderOrder = 1;
  scene.add(orbitLines);

  // 扫掠光（一条极淡的径向扫描线，缓慢转动——给星图一点「仪表」气）
  const sweepGeo = trackG(new THREE.BufferGeometry());
  sweepGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0], 3));
  const sweepLine = new THREE.Line(sweepGeo, trackM(new THREE.LineBasicMaterial({
    color: new THREE.Color('#7bc9ff'), transparent: true, opacity: 0.06,
    blending: THREE.AdditiveBlending, depthWrite: false,
  })));
  sweepLine.frustumCulled = false;
  sweepLine.renderOrder = 0;
  scene.add(sweepLine);

  // ---- 星点 / 尘埃 ----------------------------------------------------------
  function makePointLayer({ positions, colors, sizes, phases, twinkle, opacity }) {
    const g = trackG(new THREE.BufferGeometry());
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('aColor', new THREE.Float32BufferAttribute(colors, 3));
    g.setAttribute('aSize', new THREE.Float32BufferAttribute(sizes, 1));
    g.setAttribute('aPhase', new THREE.Float32BufferAttribute(phases, 1));
    const m = trackM(new THREE.ShaderMaterial({
      uniforms: {
        uScale: { value: 1000 },
        uTime: { value: 0 },
        uTwinkle: { value: twinkle },
      },
      vertexShader: POINT_VERT,
      fragmentShader: POINT_FRAG,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
    }));
    const pts = new THREE.Points(g, m);
    pts.frustumCulled = false;
    scene.add(pts);
    return { pts, mat: m, opacity };
  }

  // 3D 星星：放在相机前方的远空
  const starLayer = (() => {
    const rng = mulberry32(1337);
    const N = 560;
    const positions = [];
    const colors = [];
    const sizes = [];
    const phases = [];
    const tints = ['#d7deff', '#c6b0ff', '#ffe0bd', '#b7fff4', '#f2eaff', '#bcbcff'];
    for (let i = 0; i < N; i++) {
      const x = (rng() - 0.5) * 210;
      const y = -40 + rng() * 140;
      const z = -30 - rng() * 130;
      positions.push(x, y, z);
      const tint = new THREE.Color(tints[(rng() * tints.length) | 0]);
      const b = 0.25 + Math.pow(rng(), 1.8) * 0.95;
      colors.push(tint.r * b, tint.g * b, tint.b * b);
      const big = rng();
      sizes.push(0.065 + Math.pow(rng(), 2.2) * 0.14 + (big > 0.94 ? 0.17 : 0));
      phases.push(rng());
    }
    return makePointLayer({ positions, colors, sizes, phases, twinkle: 0.48, opacity: 1 });
  })();

  // 余垓带尘埃（+ 行星环尘粒）
  const dustLayer = (() => {
    const rng = mulberry32(2027);
    const positions = [];
    const colors = [];
    const sizes = [];
    const phases = [];
    const palette = ['#c3b0e8', '#a99ae0', '#e4bcd2', '#ffd5a0', '#9fe8e4', '#d7c8ff'];
    const N = 1750;
    function addDust(r, y, sizeMin, sizeMax, brightMin, brightMax, colorHex) {
      const a = rng() * TAU;
      positions.push(Math.cos(a) * r, y, Math.sin(a) * r);
      const tint = new THREE.Color(colorHex || palette[(rng() * palette.length) | 0]);
      const b = brightMin + rng() * (brightMax - brightMin);
      colors.push(tint.r * b, tint.g * b, tint.b * b);
      sizes.push(sizeMin + rng() * (sizeMax - sizeMin));
      phases.push(rng());
    }
    for (let i = 0; i < N; i++) {
      const r = 2.95 + 9.35 * Math.pow(rng(), 0.86);
      const y = clamp((rng() + rng() + rng() - 1.5) * 0.27, -0.72, 0.72);
      addDust(r, y, 0.028, 0.085, 0.25, 0.85);
    }
    // 亮尘 / 碎冰
    for (let i = 0; i < 85; i++) {
      const r = 3.1 + 8.8 * Math.pow(rng(), 0.8);
      const y = clamp((rng() + rng() + rng() - 1.5) * 0.3, -0.7, 0.7);
      addDust(r, y, 0.085, 0.17, 0.5, 1.15);
    }
    // 行星尘埃环的尘粒
    for (let i = 0; i < 190; i++) {
      const r = 1.86 + rng() * 0.72;
      addDust(r, (rng() - 0.5) * 0.09, 0.022, 0.06, 0.35, 0.95,
        rng() < 0.55 ? '#f0cf9c' : '#d9bde8');
    }
    // 紧邻行星的少量「余垓」细尘
    for (let i = 0; i < 80; i++) {
      const r = 2.8 + rng() * 0.4;
      addDust(r, (rng() - 0.5) * 0.5, 0.025, 0.07, 0.25, 0.65);
    }
    const layer = makePointLayer({ positions, colors, sizes, phases, twinkle: 0.3, opacity: 1 });
    layer.mat.uniforms.uTime.value = 0;
    return layer;
  })();

  // 远处亮星（带星芒的 sprite）
  const heroGroup = new THREE.Group();
  scene.add(heroGroup);
  {
    const rng = mulberry32(555);
    for (let i = 0; i < 7; i++) {
      const m = sprite(texFlare, new THREE.Color(i % 3 === 0 ? '#ffe3bd' : i % 3 === 1 ? '#d9e2ff' : '#cdb6ff'), {
        renderOrder: 0, depthTest: true,
      });
      m.position.set((rng() - 0.5) * 120, -12 + rng() * 62, -40 - rng() * 70);
      const s = 2.0 + rng() * 2.4;
      m.scale.set(s, s, 1);
      m.material.opacity = 0.55 + rng() * 0.3;
      m.visible = true;
      m.userData.tw = 0.6 + rng() * 0.4;
      heroGroup.add(m);
    }
  }

  // ---- 选中 / 悬停 准星 ------------------------------------------------------
  const selRing = sprite(texRingSelect, new THREE.Color('#d7fff8'), { renderOrder: 20, depthTest: false });
  const selDashes = sprite(texRingDash, C.gold, { renderOrder: 19, depthTest: false });
  selRing.scale.setScalar((2 * 0.98) / RING_TEX_R);
  selDashes.scale.setScalar((2 * 1.17) / RING_TEX_R);
  selRing.visible = false;
  selDashes.visible = false;
  scene.add(selRing, selDashes);

  const hoverRing = sprite(texRingHover, new THREE.Color('#d9fff8'), { renderOrder: 18, depthTest: false });
  hoverRing.scale.setScalar((2 * 0.9) / RING_TEX_R);
  hoverRing.visible = false;
  scene.add(hoverRing);

  const selPos = new THREE.Vector3(0, 0, 0);
  const hoverPos = new THREE.Vector3(0, 0, 0);
  let selMix = 0;
  let hoverMix = 0;
  let selTgt = 0;
  let hoverTgt = 0;
  let selSnap = true;

  // ---- 相机 / 布局拟合 -------------------------------------------------------
  const fit = { D: 34, tx: 0, tz: 0, anchorX: 0.42, anchorY: 0.53, pxPerUnit: 34 };
  const camRig = { dragX: 0, dragY: 0, dragTX: 0, dragTY: 0 };
  const focusCur = new THREE.Vector2(0, 0);
  let selZoom = 0;
  const _v3 = new THREE.Vector3();
  const _v3b = new THREE.Vector3();

  function setPose(D, tx, tz, yaw = 0, elev = ELEV) {
    const ce = Math.cos(elev);
    camera.position.set(tx + Math.sin(yaw) * ce * D, Math.sin(elev) * D, tz + Math.cos(yaw) * ce * D);
    camera.up.set(0, 1, 0);
    camera.lookAt(tx, 0, tz);
    camera.updateMatrixWorld(true);
  }
  function projNdc(x, y, z, out) {
    _v3.set(x, y, z).project(camera);
    out.x = _v3.x;
    out.y = _v3.y;
    return out;
  }
  const _a = { x: 0, y: 0 };
  const _b = { x: 0, y: 0 };
  const _c = { x: 0, y: 0 };

  function solveAnchor(D, anchorX, anchorY) {
    let tx = 0;
    let tz = 0;
    const wantX = anchorX * 2 - 1;
    const wantY = 1 - anchorY * 2;
    for (let it = 0; it < 5; it++) {
      setPose(D, tx, tz);
      projNdc(0, 0, 0, _a);
      const gx = wantX - _a.x;
      const gy = wantY - _a.y;
      if (Math.abs(gx) + Math.abs(gy) < 2e-4) break;
      const eps = 0.3;
      setPose(D, tx + eps, tz);
      projNdc(0, 0, 0, _b);
      setPose(D, tx, tz + eps);
      projNdc(0, 0, 0, _c);
      const a = (_b.x - _a.x) / eps;
      const b = (_c.x - _a.x) / eps;
      const c = (_b.y - _a.y) / eps;
      const d = (_c.y - _a.y) / eps;
      const det = a * d - b * c;
      if (Math.abs(det) < 1e-9) break;
      tx += clamp((gx * d - b * gy) / det, -4, 4);
      tz += clamp((a * gy - gx * c) / det, -4, 4);
    }
    return { tx, tz };
  }

  function fitCamera() {
    const W = sizeW;
    const H = sizeH;
    if (!W || !H) return;
    const aspect = W / H;
    const wide = aspect >= 1.08;
    const anchorX = wide ? (aspect > 2.0 ? 0.38 : 0.445) : 0.5;
    const anchorY = wide ? 0.44 : 0.45;
    fit.anchorX = anchorX;
    fit.anchorY = anchorY;

    // 以像素计的留白
    // 预留「选中时相机轻推近 + 移焦」的余量，保证任何选中态圆环都不出画
    const reserve = Math.min(W, H) * 0.038;
    const padL = W * (wide ? 0.052 : 0.055) + reserve;
    const padR = W * (wide ? 0.05 : 0.055) + reserve;
    const padT = H * 0.065 + reserve * 0.8;
    const padB = H * 0.08 + reserve;
    const ax = anchorX * W;
    const ay = anchorY * H;

    let D = 30;
    let res = { tx: 0, tz: 0 };
    for (let it = 0; it < 18; it++) {
      res = solveAnchor(D, anchorX, anchorY);
      setPose(D, res.tx, res.tz);
      // 采样屏幕包围盒（站点 + 行星 + 热点余量）
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const node of nodes) {
        projNdc(node.pos.x, node.pos.y, node.pos.z, _a);
        const cx = (_a.x + 1) * 0.5 * W;
        const cy = (1 - _a.y) * 0.5 * H;
        // 世界 0.95 单位在该深度的像素半径
        _v3b.set(node.pos.x + 0.95, node.pos.y, node.pos.z).project(camera);
        const rx = Math.abs((_v3b.x - _a.x) * 0.5 * W);
        _v3b.set(node.pos.x, node.pos.y + 0.95, node.pos.z).project(camera);
        const ry = Math.abs((_v3b.y - _a.y) * 0.5 * H);
        const rr = Math.max(rx, ry, 10);
        minX = Math.min(minX, cx - rr);
        maxX = Math.max(maxX, cx + rr);
        minY = Math.min(minY, cy - rr);
        maxY = Math.max(maxY, cy + rr);
      }
      // 完整轨道圆环也纳入包围盒（避免外圈轨道被画布边缘裁掉）
      for (const node of nodes) {
        const rr0 = orbitR(node.def) + 0.06;
        for (let k = 0; k < 24; k++) {
          const a = (k / 24) * TAU;
          projNdc(Math.cos(a) * rr0, 0, Math.sin(a) * rr0, _a);
          const cx = (_a.x + 1) * 0.5 * W;
          const cy = (1 - _a.y) * 0.5 * H;
          if (cx - 2 < minX) minX = cx - 2;
          if (cx + 2 > maxX) maxX = cx + 2;
          if (cy - 2 < minY) minY = cy - 2;
          if (cy + 2 > maxY) maxY = cy + 2;
        }
      }
      // 行星球体 + 大气 + 柔光
      projNdc(0, 0, 0, _a);
      const pcx = (_a.x + 1) * 0.5 * W;
      const pcy = (1 - _a.y) * 0.5 * H;
      _v3b.set(1.72, 0, 0).project(camera);
      const prx = Math.abs((_v3b.x - _a.x) * 0.5 * W);
      _v3b.set(0, 1.72, 0).project(camera);
      const pry = Math.abs((_v3b.y - _a.y) * 0.5 * H);
      const pr = Math.max(prx, pry, 30);
      minX = Math.min(minX, pcx - pr);
      maxX = Math.max(maxX, pcx + pr);
      minY = Math.min(minY, pcy - pr);
      maxY = Math.max(maxY, pcy + pr);

      // 以锚点为中心做缩放：四条边各自给出「容许放大倍率」ratio，
      // ratio<1 表示越界要拉远，ratio>1 表示有富余可推近。
      const rl = (ax - padL) / Math.max(1e-3, ax - minX);
      const rr = (W - padR - ax) / Math.max(1e-3, maxX - ax);
      const rt = (ay - padT) / Math.max(1e-3, ay - minY);
      const rb = (H - padB - ay) / Math.max(1e-3, maxY - ay);
      const k = Math.max(1, 1 / rl, 1 / rr, 1 / rt, 1 / rb);
      if (k > 1.004) {
        D *= Math.min(k, 1.5);
        continue;
      }
      const s = Math.min(rl, rr, rt, rb);
      if (s > 1.012) {
        D = Math.max(12, D / Math.min(s, 1.5));
        continue;
      }
      break;
    }
    fit.D = D;
    fit.tx = res.tx;
    fit.tz = res.tz;
    // 中心 1 世界单位 ≈ 多少 CSS 像素（用行星处估算，仅作读数）
    setPose(D, res.tx, res.tz);
    projNdc(0, 0, 0, _a);
    _v3b.set(1, 0, 0).project(camera);
    fit.pxPerUnit = Math.abs((_v3b.x - _a.x) * 0.5 * W);
    fit.pc = { x: (_a.x + 1) * 0.5 * W, y: (1 - _a.y) * 0.5 * H };
  }

  // ---- 状态 → 视觉 -----------------------------------------------------------
  function applyNodeTargets(node) {
    const st = node.st;
    const own = st.owner;
    const owned = !!own;
    const isPlayer = own === 'player';
    const ownCol = owned ? ownerColor(own) : null;
    const mainCol = ownCol || (st.surveyed ? C.neutral : C.neutralDim);
    const t = node.tgt;

    t.glow = !st.revealed ? 0.34 : owned ? (isPlayer ? 0.95 : 0.78) : st.surveyed ? 0.5 : 0.4;
    t.gScale = !st.revealed ? 1.85 : owned ? (isPlayer ? 3.2 : 2.6) : st.surveyed ? 1.95 : 1.6;
    t.fog = st.revealed ? 0 : (node.isMoonSite ? 0.62 : 0.92);
    t.ringDash = !st.revealed ? 0.3 : st.surveyed ? 0 : 0.8;
    t.ringBase = st.revealed && st.surveyed && !owned ? 0.62 : 0;
    t.ringOwner = owned ? (isPlayer ? 1 : 0.88) : 0;
    t.beam = owned ? (isPlayer ? 1 : 0.64) : 0;
    node.beamH = isPlayer ? 2.0 : 1.4;
    t.tip = !st.revealed ? 0.22 : owned ? (isPlayer ? 0.95 : 0.8) : st.surveyed ? 0.6 : 0.46;
    t.tipScale = !st.revealed ? 0.46 : owned ? (isPlayer ? 1.08 : 0.9) : 0.62;
    t.body = st.revealed ? (st.surveyed ? 1 : 0.82) : 0;
    t.tail = st.revealed ? 1 : 0.18;

    node.sprites.glow.material.color.copy(st.revealed ? mainCol : C.hidden);
    node.sprites.ringDash.material.color.copy(st.revealed ? (st.surveyed ? C.neutralDim : C.neutralDim) : C.hidden);
    node.sprites.ringBase.material.color.copy(C.neutral);
    if (ownCol) node.sprites.ringOwner.material.color.copy(ownCol);
    if (ownCol) node.sprites.beam.material.color.copy(ownCol);
    const tipCol = st.revealed ? (ownCol ? ownCol.clone().lerp(C.white, 0.35) : C.neutral) : C.hidden;
    node.sprites.tip.material.color.copy(tipCol);
    node.sprites.fog.material.color.copy(C.fog);

    // 动作进度弧
    const act = st.action;
    if (act && st.revealed) {
      const type = act.type || 'claim';
      node.arcColor.set(type === 'survey' ? '#cfe2ff' : type === 'transfer' ? '#ffd37c' : '#7bf5df');
      node.arcMesh.material.uniforms.uColor.value.copy(node.arcColor);
      t.arcOp = 0.95;
      t.arcProg = actionProgress(act);
    } else {
      t.arcOp = 0;
      t.arcProg = node.cur.arcProg;
    }
    // 竞标弧（rivalClaim）
    if (st.revealed && st.surveyed && !owned && st.rivalClaim > 0.5 && st.rival) {
      node.rivalColor.copy(ownerColor(st.rival));
      node.rivalMesh.material.uniforms.uColor.value.copy(node.rivalColor);
      t.rivalOp = 0.66;
      t.rivalProg = clamp(st.rivalClaim / 100, 0, 1);
    } else {
      t.rivalOp = 0;
      t.rivalProg = node.cur.rivalProg;
    }
    // 有动作/竞标弧时，弱化中性环，避免三层圆环挤在一起
    if (t.arcOp > 0 || t.rivalOp > 0) t.ringBase *= 0.55;
    node.st = st;
  }

  function refreshOrbitColors() {
    const arr = orbitColorArr;
    for (let i = 0; i < orbitDescs.length; i++) {
      const d = orbitDescs[i];
      const node = nodes[d.si];
      const st = node.st || { revealed: false, surveyed: false, owner: null };
      const owned = !!st.owner;
      const isPlayer = st.owner === 'player';
      let col = null;
      let k = 0;
      switch (d.layer) {
        case 0: // 完整轨道
          if (st.revealed) {
            col = owned ? ownerColor(st.owner) : st.surveyed ? C.neutral : C.neutralDim;
            k = owned ? (isPlayer ? 0.24 : 0.17) : st.surveyed ? 0.115 : 0.06;
          }
          break;
        case 1: // 主方位弧
          if (st.revealed) {
            col = owned ? ownerColor(st.owner) : st.surveyed ? C.neutral : C.neutralDim;
            k = owned ? (isPlayer ? 0.95 : 0.74) : st.surveyed ? 0.46 : 0.3;
          }
          break;
        case 2: // 伴弧
          if (st.revealed) {
            col = owned ? ownerColor(st.owner) : C.neutral;
            k = owned ? (isPlayer ? 0.34 : 0.26) : st.surveyed ? 0.16 : 0.09;
          }
          break;
        case 3: // 刻度
          if (st.revealed) {
            col = owned ? ownerColor(st.owner) : C.neutral;
            k = owned ? 0.62 : st.surveyed ? 0.42 : 0.28;
          }
          break;
        case 4: // 未揭示的虚线弧
          if (!st.revealed) {
            col = C.hidden;
            k = 0.42;
          }
          break;
        default:
          break;
      }
      if (col && k > 0) {
        if (d.si === siteIndex.get(selectedId)) k *= 1.62;
        else if (d.si === siteIndex.get(hoveredId)) k *= 1.28;
        k *= d.fade;
        arr[i * 3] = col.r * k;
        arr[i * 3 + 1] = col.g * k;
        arr[i * 3 + 2] = col.b * k;
      } else {
        arr[i * 3] = 0;
        arr[i * 3 + 1] = 0;
        arr[i * 3 + 2] = 0;
      }
    }
    orbitColorAttr.needsUpdate = true;
  }

  let lastStateRef = null;
  let lastSyncSig = '';

  // 轻量签名：lead 会在 rAF 里每帧调用 sync(state, selectedId)。状态没变时
  // 直接跳过 12 节点的材质写入 + 轨道线顶点色重算（只留一次字符串拼接）。
  function makeSyncSig(state, sel) {
    const ss = state && state.sites && typeof state.sites === 'object' ? state.sites : null;
    let sig = (ss ? 's' : 'n') + '|' + (sel || '') + '|';
    if (ss) {
      for (let i = 0; i < nSites; i++) {
        const s = ss[nodes[i].id];
        if (!s) { sig += '-|'; continue; }
        const a = s.action;
        sig += (s.revealed ? 1 : 0) + '' + (s.surveyed ? 1 : 0) + ':' + (s.owner || '') + ':' + (s.rival || '') + ':' +
          Math.round((+s.rivalClaim || 0) * 2) + ':' +
          (a ? (a.type || '') + ',' + Math.round((+a.remaining || 0) * 4) + ',' + (a.total | 0) : '') + '|';
      }
    }
    return sig;
  }

  function sync(state, nextSelected) {
    if (disposed) return;
    const effSel = nextSelected !== undefined ? (nextSelected || null) : selectedId;
    const sig = makeSyncSig(state, effSel);
    if (sig === lastSyncSig && state === lastStateRef && effSel === selectedId) {
      if (paused) renderOnce();
      return;
    }
    lastSyncSig = sig;
    lastStateRef = state || null;
    for (const node of nodes) {
      node.st = readSiteState(state, node.id);
      applyNodeTargets(node);
    }
    if (nextSelected !== undefined) setSelected(nextSelected || null, true);
    refreshOrbitColors();
    if (paused) renderOnce();
  }

  function setSelected(id, fromSync = false) {
    let next = id || null;
    if (next && !nodeById.has(next)) next = null;
    if (next === selectedId) {
      if (!fromSync) refreshOrbitColors();
      return;
    }
    selectedId = next;
    selTgt = next ? 1 : 0;
    if (next) {
      const p = nodeById.get(next).pos;
      if (selMix < 0.05) {
        selPos.copy(p);
        selSnap = true;
      }
    }
    refreshOrbitColors();
    if (paused) renderOnce();
  }

  function setHover(id) {
    const next = id && nodeById.has(id) ? id : null;
    if (next === hoveredId) return;
    hoveredId = next;
    hoverTgt = next ? 1 : 0;
    if (next && hoverMix < 0.05) hoverPos.copy(nodeById.get(next).pos);
    refreshOrbitColors();
    if (paused) renderOnce();
  }

  // ---- 屏幕坐标 / 拾取 -------------------------------------------------------
  const _projA = { x: 0, y: 0 };
  const _projB = { x: 0, y: 0 };
  function projectSite(node, out) {
    _v3.copy(node.pos).project(camera);
    out.x = (_v3.x + 1) * 0.5 * sizeW;
    out.y = (1 - _v3.y) * 0.5 * sizeH;
    out.z = _v3.z;
    return out;
  }
  function siteRadiusPx(node) {
    projectSite(node, _projA);
    _v3.copy(node.pos);
    _v3.x += 0.95;
    _v3.project(camera);
    const rx = Math.abs((_v3.x + 1) * 0.5 * sizeW - _projA.x);
    _v3.copy(node.pos);
    _v3.y += 0.95;
    _v3.project(camera);
    const ry = Math.abs((1 - _v3.y) * 0.5 * sizeH - _projA.y);
    return Math.max(rx, ry, 14);
  }

  const raycaster = new THREE.Raycaster();
  const _ndc = new THREE.Vector2();

  function pickAt(clientX, clientY) {
    if (disposed || !sizeW || !sizeH) return null;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    if (px < 0 || py < 0 || px > rect.width || py > rect.height) return null;
    _ndc.set((px / rect.width) * 2 - 1, -((py / rect.height) * 2 - 1));
    raycaster.setFromCamera(_ndc, camera);
    const hits = raycaster.intersectObjects(hitMeshes, false);
    if (hits.length) {
      // 多个热区重叠时：选屏幕投影最近的一个
      let best = null;
      let bd = Infinity;
      for (const h of hits) {
        const n = nodeById.get(h.object.userData.siteId);
        if (!n) continue;
        projectSite(n, _projA);
        const d = Math.hypot(_projA.x - px, _projA.y - py);
        if (d < bd) { bd = d; best = n; }
      }
      if (best) return best.id;
    }
    // 屏幕空间最近点兜底（遮挡 / 小尺寸 / 热区边缘）
    let best = null;
    let bd = Infinity;
    for (const n of nodes) {
      projectSite(n, _projA);
      if (_projA.z > 1 || _projA.z < -1) continue;
      const r = siteRadiusPx(n) * 0.92;
      const d = Math.hypot(_projA.x - px, _projA.y - py);
      if (d < r && d < bd) { bd = d; best = n; }
    }
    return best ? best.id : null;
  }

  // ---- 指针交互 -------------------------------------------------------------
  let pointerDown = null;
  let cursorMode = '';
  function setCursor(mode) {
    if (cursorMode === mode) return;
    cursorMode = mode;
    canvas.style.cursor = mode;
  }
  const DRAG_X_LIM = 0.14;
  const DRAG_Y_LIM = 0.06;

  function onPointerDown(e) {
    if (disposed) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    pointerDown = {
      id: e.pointerId,
      sx: e.clientX, sy: e.clientY,
      x: e.clientX, y: e.clientY,
      dragging: false,
      t: performance.now(),
    };
    try { canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    e.preventDefault();
  }
  function onPointerMove(e) {
    if (disposed) return;
    if (pointerDown && e.pointerId === pointerDown.id) {
      const dx = e.clientX - pointerDown.x;
      const dy = e.clientY - pointerDown.y;
      pointerDown.x = e.clientX;
      pointerDown.y = e.clientY;
      if (!pointerDown.dragging && Math.hypot(e.clientX - pointerDown.sx, e.clientY - pointerDown.sy) > 5) {
        pointerDown.dragging = true;
        setHover(null);
        if (paused) renderOnce();
      }
      if (pointerDown.dragging) {
        camRig.dragTX = clamp(camRig.dragTX - dx * 0.0020, -DRAG_X_LIM, DRAG_X_LIM);
        camRig.dragTY = clamp(camRig.dragTY + dy * 0.0010, -DRAG_Y_LIM, DRAG_Y_LIM);
        setCursor('grabbing');
        return;
      }
    }
    if (!pointerDown) {
      const id = pickAt(e.clientX, e.clientY);
      setHover(id);
      setCursor(id ? 'pointer' : 'grab');
    }
  }
  function finishPointer(e, cancelled) {
    if (!pointerDown || e.pointerId !== pointerDown.id) return;
    const down = pointerDown;
    pointerDown = null;
    try { canvas.releasePointerCapture(down.id); } catch { /* ignore */ }
    if (cancelled) { setCursor('grab'); return; }
    const wasDrag = down.dragging;
    const dur = performance.now() - down.t;
    if (!wasDrag && dur < 800) {
      const id = pickAt(e.clientX, e.clientY);
      if (id) {
        // 未揭示的尘影：仍回调 onSelect 让 UI 决定是否可选；不先抢选中态，
        // 避免 lead 的 UI 拒绝选择时出现一帧高亮闪烁。
        const nd = nodeById.get(id);
        if (nd && nd.st && nd.st.revealed && selectedId !== id) setSelected(id, true);
        if (typeof onSelect === 'function') {
          try { onSelect(id); } catch (err) { console.error('[starScene] onSelect 回调异常:', err); }
        }
      }
    }
    const id = pickAt(e.clientX, e.clientY);
    setHover(id);
    setCursor(id ? 'pointer' : 'grab');
    if (paused) renderOnce();
  }
  function onPointerUp(e) { finishPointer(e, false); }
  function onPointerCancel(e) { finishPointer(e, true); }
  function onPointerLeave() {
    if (!pointerDown) { setHover(null); setCursor('grab'); }
  }
  function onContextMenu(e) { e.preventDefault(); }

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerCancel);
  canvas.addEventListener('pointerleave', onPointerLeave);
  canvas.addEventListener('contextmenu', onContextMenu);

  if (!canvas.hasAttribute('aria-label')) {
    canvas.setAttribute('aria-label', '余垓天图 3D 星图：拖动可轻微旋转视角，点击站点可选择');
  }
  const prevTouchAction = canvas.style.touchAction;
  canvas.style.touchAction = 'none';
  setCursor('grab');

  // ---- resize ----------------------------------------------------------------
  function calcDpr(w, h) {
    const raw = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
    const capped = Math.min(raw, 2);
    // 画布特别大时再压一点像素预算（SwiftShader / 低端集显友好）
    const budget = Math.sqrt(2.5e6 / Math.max(1, w * h));
    return Math.max(1, Math.min(capped, budget));
  }

  function resize() {
    if (disposed) return;
    const rect = canvas.getBoundingClientRect();
    const w = Math.round(rect.width || canvas.clientWidth || 0);
    const h = Math.round(rect.height || canvas.clientHeight || 0);
    // 面板 hidden（display:none / 0 尺寸）时不要拿 canvas.width 当 CSS 尺寸——
    // 那是 dpr 放大后的绘制缓冲；直接返回，等 ResizeObserver 再次触发。
    if (!w || !h) return;
    const nextDpr = calcDpr(w, h);
    const changed = w !== sizeW || h !== sizeH || nextDpr !== dpr;
    if (!changed) return;
    sizeW = w;
    sizeH = h;
    dpr = nextDpr;
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    fitCamera();

    bgUniforms.uViewAspect.value = w / h;
    if (!bgTexture) {
      rebuildBackground(true);
    } else if (Math.abs(w / h - lastBgAspect) > 0.075) {
      if (bgTimer) clearTimeout(bgTimer);
      bgTimer = setTimeout(() => { bgTimer = 0; rebuildBackground(false); if (paused) renderOnce(); }, 160);
    }
    const bufH = h * dpr;
    starLayer.mat.uniforms.uScale.value = bufH / (2 * TAN_HALF_FOV);
    dustLayer.mat.uniforms.uScale.value = bufH / (2 * TAN_HALF_FOV);

    if (paused || (!raf && !isLoopStarted)) renderOnce();
  }

  let ro = null;
  let io = null;
  let inView = true;
  let winResizeAttached = false;
  function onWindowResize() { resize(); }
  function onVisibility() {
    visible = !document.hidden;
    if (!visible) {
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
    } else if (!paused && !disposed && !raf && inView) {
      lastNow = performance.now();
      raf = requestAnimationFrame(frame);
    }
  }
  // 画布滚出视口 / 面板收起时停掉 rAF；回到视口再续上（省电、SwiftShader 友好）。
  function onIntersect(entries) {
    const e = entries[entries.length - 1];
    const nowIn = !!(e && e.isIntersecting);
    if (nowIn === inView) return;
    inView = nowIn;
    if (!inView) {
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      isLoopStarted = false;
    } else if (!paused && !disposed && visible && !raf) {
      lastNow = performance.now();
      raf = requestAnimationFrame(frame);
    }
  }

  // ---- 每帧更新 -------------------------------------------------------------
  function easeKey(cur, tgt, dt, rate) {
    const k = 1 - Math.exp(-dt * rate);
    return cur + (tgt - cur) * k;
  }

  function applyNodeFrame(n, i, t, dt) {
    const c = n.cur;
    const tg = n.tgt;
    for (const k of Object.keys(c)) {
      if (k === 'arcProg' || k === 'rivalProg') c[k] = easeKey(c[k], tg[k], dt, 8);
      else c[k] = easeKey(c[k], tg[k], dt, 6.5);
    }

    // 本体
    const bs = c.body;
    n.bodyGrp.visible = bs > 0.012;
    if (n.bodyGrp.visible) {
      n.bodyGrp.scale.setScalar(bs);
      if (n.spinSpeed) n.bodyGrp.rotation.y = i * 1.37 + t * n.spinSpeed;
    }

    // 心跳（归航灯每 11 秒眨一次）
    let hb = 1;
    if (n.heart) {
      const x = t % 11;
      hb = 1 + 0.85 * Math.exp(-Math.pow(x / 0.55, 2)) + 0.32 * Math.exp(-Math.pow((x - 1.1) / 0.5, 2));
    }
    const pulse = 0.5 + 0.5 * Math.sin(t * 1.05 + i * 1.73);
    const own = n.st && n.st.owner;
    const isPlayer = own === 'player';
    const playerPulse = isPlayer ? 0.86 + 0.14 * Math.sin(t * 2.1 + i * 0.8) : 1;

    // glow
    const sg = n.sprites.glow;
    sg.visible = c.glow > 0.004;
    if (sg.visible) {
      sg.material.opacity = clamp(c.glow * (0.9 + 0.1 * pulse) * playerPulse * (0.9 + 0.1 * (hb - 1)), 0, 1);
      const gs = c.gScale * (1 + 0.05 * pulse) * (1 + 0.04 * (hb - 1));
      sg.scale.set(gs, gs, 1);
    }

    // rings
    const rd = n.sprites.ringDash;
    rd.visible = c.ringDash > 0.004;
    if (rd.visible) {
      rd.material.opacity = clamp(c.ringDash * (0.84 + 0.16 * Math.sin(t * 0.9 + i * 0.6)), 0, 1);
      rd.material.rotation = -t * 0.11 + i * 0.7;
    }
    const rb = n.sprites.ringBase;
    rb.visible = c.ringBase > 0.004;
    if (rb.visible) {
      rb.material.opacity = clamp(c.ringBase * (0.9 + 0.1 * Math.sin(t * 0.7 + i)), 0, 1);
      rb.material.rotation = t * 0.07 + i;
    }
    const ro = n.sprites.ringOwner;
    ro.visible = c.ringOwner > 0.004;
    if (ro.visible) {
      ro.material.opacity = clamp(c.ringOwner * (isPlayer ? 0.86 + 0.14 * Math.sin(t * 2.1 + i * 0.8) : 0.92 + 0.08 * Math.sin(t * 1.1 + i)), 0, 1);
      ro.material.rotation = t * (isPlayer ? 0.24 : 0.12) + i * 0.5;
    }

    // fog
    const sf = n.sprites.fog;
    sf.visible = c.fog > 0.004;
    if (sf.visible) {
      sf.material.opacity = clamp(c.fog * (0.8 + 0.12 * Math.sin(t * 0.55 + i * 1.3)), 0, 1);
      sf.material.rotation = t * 0.022 + i * 0.9;
      const fs = 1 + 0.05 * Math.sin(t * 0.62 + i);
      sf.scale.set(2.7 * fs * n.fogScale, 2.3 * fs * n.fogScale, 1);
    }

    // beam
    const sb = n.sprites.beam;
    sb.visible = c.beam > 0.004;
    if (sb.visible) {
      sb.material.opacity = clamp(c.beam * (0.78 + 0.22 * Math.sin(t * 1.9 + i * 0.7)) * (0.94 + 0.06 * (hb - 1)), 0, 1);
      const bh = n.beamH * (1 + 0.035 * Math.sin(t * 1.7 + i));
      sb.scale.set(0.46, bh, 1);
    }

    // core flare
    const stp = n.sprites.tip;
    stp.visible = c.tip > 0.004;
    if (stp.visible) {
      stp.material.opacity = clamp(c.tip * (0.82 + 0.18 * Math.sin(t * 1.7 + i * 1.1)) * (0.92 + 0.08 * (hb - 1)), 0, 1);
      const ts = c.tipScale * (1 + 0.08 * pulse) * (0.92 + 0.08 * hb);
      stp.scale.set(ts, ts, 1);
      stp.material.rotation = t * 0.08 + i;
    }

    // comet tail
    if (n.tail) {
      n.tail.grp.visible = c.tail > 0.02;
      if (n.tail.grp.visible) {
        n.tail.mat.opacity = clamp(c.tail * (0.82 + 0.18 * Math.sin(t * 1.4 + 0.5)), 0, 1);
        n.tail.grp.position.copy(n.pos);
        n.tail.grp.quaternion.copy(camera.quaternion);
        // 屏幕空间上的尾向
        projectSite(n, _projA);
        _v3.copy(n.pos).addScaledVector(n.tailDir, 1.0).project(camera);
        const dx = (_v3.x + 1) * 0.5 * sizeW - _projA.x;
        const dy = -((_v3.y + 1) * 0.5 * sizeH - _projA.y);
        n.tail.mesh.rotation.z = Math.atan2(dy, dx);
        const len = n.tailLen * (0.55 + 0.45 * c.tail) * (1 + 0.04 * Math.sin(t * 1.1));
        n.tail.mesh.scale.set(len, 1.05, 1);
      }
    }

    // arcs
    const am = n.arcMesh;
    am.visible = c.arcOp > 0.004;
    if (am.visible) {
      am.quaternion.copy(camera.quaternion);
      am.material.uniforms.uProgress.value = c.arcProg;
      am.material.uniforms.uOpacity.value = c.arcOp * (0.9 + 0.1 * Math.sin(t * 2.6 + i));
    }
    const rm = n.rivalMesh;
    rm.visible = c.rivalOp > 0.004;
    if (rm.visible) {
      rm.quaternion.copy(camera.quaternion);
      rm.material.uniforms.uProgress.value = c.rivalProg;
      rm.material.uniforms.uOpacity.value = c.rivalOp * (0.88 + 0.12 * Math.sin(t * 1.9 + i * 1.4));
    }
  }

  function updateCamera(t, dt) {
    // 拖拽平滑
    camRig.dragX = easeKey(camRig.dragX, camRig.dragTX, dt, 6);
    camRig.dragY = easeKey(camRig.dragY, camRig.dragTY, dt, 6);

    // 选中：相机轻微靠近 + 向选中节点移焦
    selZoom = easeKey(selZoom, selectedId ? 1 : 0, dt, 2.7);
    const selNode = selectedId ? nodeById.get(selectedId) : null;
    const fx = selNode ? selNode.pos.x : 0;
    const fz = selNode ? selNode.pos.z : 0;
    focusCur.x = easeKey(focusCur.x, fx, dt, 2.2);
    focusCur.y = easeKey(focusCur.y, fz, dt, 2.2);

    const motion = prefersReduced ? 0.35 : 1;
    const yaw = camRig.dragX + (Math.sin(t * 0.105) * 0.030 + Math.sin(t * 0.047 + 1.3) * 0.012) * motion;
    const elev = ELEV + camRig.dragY + Math.sin(t * 0.083 + 0.5) * 0.011 * motion;
    const dist = fit.D * (1 + Math.sin(t * 0.13) * 0.006 * motion) * (1 - 0.055 * selZoom);
    const tx = fit.tx + focusCur.x * 0.04 * selZoom;
    const tz = fit.tz + focusCur.y * 0.04 * selZoom;
    const ce = Math.cos(elev);
    camera.position.set(tx + Math.sin(yaw) * ce * dist, Math.sin(elev) * dist, tz + Math.cos(yaw) * ce * dist);
    camera.up.set(0, 1, 0);
    camera.lookAt(tx, 0, tz);
    camera.updateMatrixWorld(true);
  }

  function updateSelectionVisual(t, dt) {
    selMix = easeKey(selMix, selTgt, dt, 7);
    hoverMix = easeKey(hoverMix, hoverTgt, dt, 9);
    const sn = selectedId ? nodeById.get(selectedId) : null;
    if (sn) {
      if (selSnap) { selPos.copy(sn.pos); selSnap = false; }
      else selPos.lerp(sn.pos, 1 - Math.exp(-dt * 12));
    }
    const sVis = selMix > 0.008 && !!sn;
    selRing.visible = sVis;
    selDashes.visible = sVis;
    if (sVis) {
      selRing.position.copy(selPos);
      selDashes.position.copy(selPos);
      const p1 = 0.5 + 0.5 * Math.sin(t * 3.1);
      const p2 = 0.5 + 0.5 * Math.sin(t * 2.1 + 0.9);
      selRing.material.opacity = clamp(selMix * (0.78 + 0.22 * p1), 0, 1);
      selRing.material.rotation = t * 0.22;
      const s1 = (1 + 0.045 * p1) * (0.9 + 0.1 * selMix);
      selRing.scale.setScalar(((2 * 0.98) / RING_TEX_R) * s1);
      selDashes.material.opacity = clamp(selMix * (0.55 + 0.3 * p2), 0, 1);
      selDashes.material.rotation = -t * 0.3;
      const s2 = (1 + 0.075 * p2) * (0.88 + 0.12 * selMix);
      selDashes.scale.setScalar(((2 * 1.17) / RING_TEX_R) * s2);
    }
    const hn = hoveredId && hoveredId !== selectedId ? nodeById.get(hoveredId) : null;
    if (hoverMix > 0.01 && hn) hoverPos.lerp(hn.pos, 1 - Math.exp(-dt * 14));
    hoverRing.visible = hoverMix > 0.01 && !!hn;
    if (hoverRing.visible) {
      hoverRing.position.copy(hoverPos);
      hoverRing.material.opacity = clamp(hoverMix * 0.95, 0, 1);
      hoverRing.material.rotation = t * 0.35;
      const hs = 1 + 0.03 * Math.sin(t * 2.4);
      hoverRing.scale.setScalar(((2 * 0.9) / RING_TEX_R) * hs);
    }
  }

  function updateSweep(t) {
    const ang = t * 0.085 + 0.5;
    const r0 = 3.15;
    const r1 = 11.55;
    const arr = sweepGeo.attributes.position.array;
    arr[0] = Math.cos(ang) * r0; arr[1] = 0; arr[2] = Math.sin(ang) * r0;
    arr[3] = Math.cos(ang) * r1; arr[4] = 0; arr[5] = Math.sin(ang) * r1;
    sweepGeo.attributes.position.needsUpdate = true;
  }

  function renderOnce() {
    if (disposed || !sizeW || !sizeH) return;
    renderer.clear();
    renderer.render(bgScene, bgCam);
    renderer.autoClear = false;
    renderer.render(scene, camera);
    renderer.autoClear = true;
  }

  function step(dt, t) {
    updateCamera(t, dt);
    // 行星自转 / 极光
    planetMesh.rotation.y = 1.9 + t * 0.011;
    planetMat.uniforms.uTime.value = t;
    moonMesh.rotation.y = 1.2 + t * 0.035;
    // 月面亮度随弦月背站揭示状态轻微变化
    const moonNode = moonNodeIndex >= 0 ? nodes[moonNodeIndex] : null;
    const moonTgt = moonNode && !moonNode.st.revealed ? 0.82 : 1;
    moonDimCur = easeKey(moonDimCur, moonTgt, dt, 3);
    moonMat.color.setRGB(0.84 * moonDimCur, 0.81 * moonDimCur, 0.9 * moonDimCur);

    // 背景漂移（随相机 yaw 轻微视差 + 极慢漂移）
    bgUniforms.uTime.value = t;
    bgUniforms.uShift.value.set(-camRig.dragX * 0.028, camRig.dragY * 0.03 + Math.sin(t * 0.05) * 0.004);
    halo.material.opacity = 0.38 + 0.05 * Math.sin(t * 0.5);
    dustRing.rotation.z = 0.10 + Math.sin(t * 0.05) * 0.02;

    starLayer.mat.uniforms.uTime.value = t;
    dustLayer.mat.uniforms.uTime.value = t;

    for (let i = 0; i < nodes.length; i++) applyNodeFrame(nodes[i], i, t, dt);
    updateSelectionVisual(t, dt);
    updateSweep(t);

    // 远处亮星的呼吸
    for (const s of heroGroup.children) {
      s.material.opacity = s.userData.tw * (0.72 + 0.28 * Math.sin(t * 0.7 + s.position.x));
    }
  }

  let isLoopStarted = false;
  function frame(now) {
    raf = 0;
    if (disposed || paused || !visible || !inView) { isLoopStarted = false; return; }
    isLoopStarted = true;
    // 面板开合动画（transform: scale）不会触发 ResizeObserver；每 ~0.45s
    // 对一次真实 CSS 尺寸，动画落定后把绘制缓冲补到精确尺寸（避免轻微发虚）。
    if (now - lastRectCheck > 450) {
      lastRectCheck = now;
      const r = canvas.getBoundingClientRect();
      const rw = Math.round(r.width);
      const rh = Math.round(r.height);
      if (rw && rh && (rw !== sizeW || rh !== sizeH)) resize();
    }
    if (!lastNow) lastNow = now;
    let dt = (now - lastNow) / 1000;
    lastNow = now;
    if (!(dt > 0)) dt = 0.016;
    if (dt > 0.08) dt = 0.05;
    simTime += dt;
    step(dt, simTime);
    renderOnce();
    raf = requestAnimationFrame(frame);
  }

  function startLoop() {
    if (disposed || paused || raf || !visible || !inView) return;
    lastNow = performance.now();
    raf = requestAnimationFrame(frame);
  }
  function stopLoop() {
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    isLoopStarted = false;
  }

  // ---- 生命周期 / API ---------------------------------------------------------
  let prefersReduced = false;
  let mq = null;
  function onReduced(e) { prefersReduced = !!e.matches; }
  try {
    mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    prefersReduced = !!mq.matches;
    if (mq.addEventListener) mq.addEventListener('change', onReduced);
  } catch { /* ignore */ }

  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(() => resize());
    ro.observe(canvas);
  }
  if (typeof IntersectionObserver !== 'undefined') {
    io = new IntersectionObserver(onIntersect, { threshold: 0.01 });
    io.observe(canvas);
  }
  window.addEventListener('resize', onWindowResize);
  winResizeAttached = true;
  document.addEventListener('visibilitychange', onVisibility);

  // 首次布局（若 canvas 还不可见，等 ResizeObserver / 显式 resize()）
  resize();
  // 模态卡入场动画（scale .97→1）期间的补测；动画结束后 rect 才稳定。
  const rectTimers = [setTimeout(() => resize(), 80), setTimeout(() => resize(), 360), setTimeout(() => resize(), 800)];
  if (!raf && !paused) startLoop();
  if (sizeW && sizeH) renderOnce();

  function setPaused(v) {
    if (disposed) return;
    const next = !!v;
    if (next === paused) return;
    paused = next;
    if (paused) {
      stopLoop();
      renderOnce();
    } else {
      lastNow = performance.now();
      startLoop();
    }
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    stopLoop();
    if (bgTimer) { clearTimeout(bgTimer); bgTimer = 0; }
    for (const t of rectTimers) { try { clearTimeout(t); } catch { /* ignore */ } }
    try { canvas.removeEventListener('pointerdown', onPointerDown); } catch { /* ignore */ }
    try { canvas.removeEventListener('pointermove', onPointerMove); } catch { /* ignore */ }
    try { canvas.removeEventListener('pointerup', onPointerUp); } catch { /* ignore */ }
    try { canvas.removeEventListener('pointercancel', onPointerCancel); } catch { /* ignore */ }
    try { canvas.removeEventListener('pointerleave', onPointerLeave); } catch { /* ignore */ }
    try { canvas.removeEventListener('contextmenu', onContextMenu); } catch { /* ignore */ }
    try { if (ro) ro.disconnect(); } catch { /* ignore */ }
    try { if (io) io.disconnect(); } catch { /* ignore */ }
    try { if (winResizeAttached) window.removeEventListener('resize', onWindowResize); } catch { /* ignore */ }
    try { document.removeEventListener('visibilitychange', onVisibility); } catch { /* ignore */ }
    try { if (mq && mq.removeEventListener) mq.removeEventListener('change', onReduced); } catch { /* ignore */ }
    try { canvas.style.cursor = ''; canvas.style.touchAction = prevTouchAction; } catch { /* ignore */ }
    if (canvas.__zigaiStarScene === apiRef) {
      try { delete canvas.__zigaiStarScene; } catch { canvas.__zigaiStarScene = null; }
    }
    // dispose 所有 GPU 资源
    for (const g of ownedGeo) { try { g.dispose(); } catch { /* ignore */ } }
    for (const m of ownedMat) { try { m.dispose(); } catch { /* ignore */ } }
    for (const t of ownedTex) { try { t.dispose(); } catch { /* ignore */ } }
    try { bgUniforms.tBg.value = null; } catch { /* ignore */ }
    try { renderer.dispose(); } catch { /* ignore */ }
    // 注意：不调用 forceContextLoss() —— 同一块 canvas 上 dispose 后立刻重建
    // 新 WebGLRenderer 时需要复用上下文（lead 的面板可能反复开关）。
    ownedGeo.clear();
    ownedMat.clear();
    ownedTex.clear();
    bgTexture = null;
    hitMeshes.length = 0;
    nodes.length = 0;
    nodeById.clear();
  }

  const api = {
    sync,
    setOnSelect(fn) { onSelect = typeof fn === 'function' ? fn : null; },
    get onSelect() { return onSelect; },
    set onSelect(fn) { onSelect = typeof fn === 'function' ? fn : null; },
    resize,
    dispose,
    setPaused,
    /** 备用：把客户端坐标换算成站点 id（未命中返回 null）。 */
    screenToSite(clientX, clientY /* , state */) { return pickAt(clientX, clientY); },
    /** 附加：站点中心相对 canvas 左上角的 CSS 像素坐标（给 UI tooltip / 自动化测试用）。 */
    getSiteScreenPosition(siteId) {
      const n = nodeById.get(siteId);
      if (!n || !sizeW || !sizeH) return null;
      const p = projectSite(n, { x: 0, y: 0 });
      return { x: p.x, y: p.y };
    },
    /** 附加：立刻渲染一帧（暂停时截图 / 强制刷新用）。 */
    renderOnce() { if (!sizeW || !sizeH) resize(); renderOnce(); },
    /** 附加：诊断读数（尺寸 / dpr / draw calls / 当前选中与悬停）。 */
    getInfo() {
      return {
        width: sizeW, height: sizeH, dpr,
        paused, selectedId, hoveredId,
        sites: nSites,
        calls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        buffer: [renderer.domElement.width, renderer.domElement.height],
        reducedMotion: prefersReduced,
        fit: {
          D: +fit.D.toFixed(2), tx: +fit.tx.toFixed(2), tz: +fit.tz.toFixed(2),
          pxPerUnit: +fit.pxPerUnit.toFixed(2), anchorX: fit.anchorX, anchorY: fit.anchorY,
          planetPx: fit.pc ? { x: +fit.pc.x.toFixed(1), y: +fit.pc.y.toFixed(1) } : null,
        },
        cam: [+camera.position.x.toFixed(2), +camera.position.y.toFixed(2), +camera.position.z.toFixed(2)],
      };
    },
    /** 附加：直接设置选中（等价于下一次 sync 传 selectedId）；不触发 onSelect。 */
    select(siteId) { setSelected(siteId, true); if (paused) renderOnce(); },
  };
  const apiRef = api;
  canvas.__zigaiStarScene = api;

  // 初始给一个预览状态（lead 随后 sync(state, selectedId) 会覆盖）。
  sync(null, undefined);

  return api;
}

export default createStarScene;
