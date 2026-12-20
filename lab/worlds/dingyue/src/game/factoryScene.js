// 《锭月 · 长班》车间 3D 场景
// 13×9 原子朋克车间主跨：斜俯视正交沙盘（深青金属甲板 / 矿点 / 9 种设备 / 传送带 / 物料 / 出货闸 / 小锡）
// 只依赖 Three.js r187（vendor/three.module.js）与离屏 canvas 程序化纹理；无外部模型 / 图片 / addon。
//
// 用法：
//   import { createFactoryScene } from './game/factoryScene.js';
//   const scene = createFactoryScene(canvas, { reducedMotion: false });
//   scene.bind(factory);                 // 进入车间 / 每次建造拆除后调用；保留 factory 引用
//   scene.start(); scene.stop();         // rAF 渲染循环（每帧从 factory.cells 读 progress / item / delivered）
//   scene.resize();                      // 容器变化（另带 ResizeObserver 自监听）
//   scene.dispose();
//   scene.setHover(tile) / setSelected(tile) / setBuildHint(keys) / setPathPreview(cells)
//   scene.orbitBy(dx, dy) / zoomBy(delta) / resetCamera()
//   scene.tileAtClient(clientX, clientY) / tileToClient(x, y) / getCameraInfo()
//
// 主程序负责所有 pointer 交互；本模块只提供拾取换算与视觉反馈。
// 可选：options.safeArea = {left,right,top,bottom}（CSS px），或 scene.setSafeArea(...) 覆盖自动 UI 留白。
// 自动留白：桌面(≥1100) left 200 / right 300 / top 64 / bottom 8；手机(<720) left 8 / right 8 / top 70 / bottom 220。

import * as THREE from '../../vendor/three.module.js';
import {
  GRID, DIRS, TILE, ITEMS, ITEM_ORDER, MACHINES, LAYOUT, OUTPUT_CAP,
} from '../sim/constants.js';

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (a, b, lambda, dt) => a + (b - a) * (1 - Math.exp(-lambda * dt));
const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const fract = (x) => x - Math.floor(x);

const COLS = GRID.cols;
const ROWS = GRID.rows;
const HALF_W = COLS / 2;
const HALF_D = ROWS / 2;
const TILE_UNIT = 1;
const BELT_TOP = 0.12;
const CAM_DIST = 42;
const BASE_HALF_H = 6;     // 基础正交视锥半高（世界单位），实际比例由 camera.zoom 控制
const YAW_LIMIT = 0.5;     // 相对默认 yaw 的 ±0.5 rad
const PITCH_MIN = 0.58;
const PITCH_MAX = 1.14;
const ZOOM_MIN = 0.85;
const ZOOM_MAX = 2.2;
const PICK_LAYER = 1;

// 适配安全区的“内容包围盒”（13×9 甲板 + 边框 + 东侧货闸外挑平台 + 高设备）
const FIT_BOXES = Object.freeze([
  Object.freeze({ x0: -6.92, x1: 6.92, z0: -4.92, z1: 4.92, y0: 0, y1: 2.05 }),   // 主跨 + 警示边框
  Object.freeze({ x0: 6.5, x1: 8.04, z0: -0.72, z1: 0.72, y0: 0, y1: 2.15 }),     // 东侧货闸外挑平台 + 吊臂
]);

// 相机预设：桌面斜俯视；手机更接近正俯视、yaw 更小，保证 13×9 全入画。
const CAM_WIDE = Object.freeze({ yaw: -0.44, pitch: 0.80, zoom: 1 });
const CAM_PHONE = Object.freeze({ yaw: -0.18, pitch: 1.02, zoom: 1 });

const PALETTE = Object.freeze({
  ink: 0x071416,
  deep: 0x0b2022,
  teal: 0x17464a,
  tealMid: 0x23666a,
  tealLight: 0x3d8e92,
  cyan: 0x57d6d0,
  cyanBright: 0x9af4ea,
  cyanPale: 0xc9fff7,
  orange: 0xff8a3d,
  orangeDeep: 0xd35f28,
  amber: 0xffb35c,
  yellow: 0xf2c14e,
  cream: 0xefe5cf,
  creamDim: 0xcbbfa6,
  rust: 0xc95132,
  rustDeep: 0x8a3a24,
  steel: 0x9fb6b4,
  steelDark: 0x3a5558,
  steelDeep: 0x1b3438,
  brass: 0xc59a54,
  brassDeep: 0x7c5a2e,
  black: 0x122326,
  white: 0xfbf6e8,
});

const wx = (x) => x - (COLS - 1) / 2;
const wz = (y) => y - (ROWS - 1) / 2;
const keyOf = (x, y) => `${x},${y}`;

function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function mkCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function texFromCanvas(cv, opts = {}) {
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = opts.linear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  if (opts.repeat) { t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = opts.aniso ?? 4;
  t.needsUpdate = true;
  return t;
}

const CSS_FONT = '"PingFang SC", "Hiragino Sans GB", "Noto Sans SC", "Microsoft YaHei", sans-serif';
const CSS_SERIF = '"Songti SC", "STSong", "Noto Serif SC", serif';

function drawStarPath(ctx, cx, cy, outer, inner, spikes = 5, rot = -Math.PI / 2) {
  ctx.beginPath();
  for (let i = 0; i < spikes * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = rot + (i / (spikes * 2)) * TAU;
    const px = cx + Math.cos(a) * r, py = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function roundRectPath(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

// ---------------------------------------------------------------------------
// 程序化纹理（离屏 canvas → CanvasTexture）
// ---------------------------------------------------------------------------
function makeGlowCanvas(size = 128) {
  const cv = mkCanvas(size, size);
  const c = cv.getContext('2d');
  const g = c.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.18, 'rgba(255,255,255,0.86)');
  g.addColorStop(0.42, 'rgba(255,255,255,0.36)');
  g.addColorStop(0.72, 'rgba(255,255,255,0.09)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g;
  c.fillRect(0, 0, size, size);
  return cv;
}

function makeHazardCanvas() {
  const w = 128, h = 128;
  const cv = mkCanvas(w, h);
  const c = cv.getContext('2d');
  c.fillStyle = '#d9a631';
  c.fillRect(0, 0, w, h);
  c.fillStyle = '#172528';
  const step = 64;
  for (let i = -2; i < 5; i++) {
    const x = i * step;
    c.beginPath();
    c.moveTo(x, 0);
    c.lineTo(x + step / 2, 0);
    c.lineTo(x + step / 2 + h, h);
    c.lineTo(x + h, h);
    c.closePath();
    c.fill();
  }
  // 轻微磨损颗粒，别像矢量色块
  const rnd = makeRng(4411);
  c.globalAlpha = 0.14;
  for (let i = 0; i < 260; i++) {
    c.fillStyle = rnd() > 0.5 ? '#fff4cf' : '#0a1416';
    c.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 3, 1 + rnd() * 2);
  }
  c.globalAlpha = 1;
  return cv;
}

function makeBeltCanvas() {
  const S = 256;
  const cv = mkCanvas(S, S);
  const c = cv.getContext('2d');
  c.fillStyle = '#0f2326';
  c.fillRect(0, 0, S, S);
  // 橡胶底噪
  const rnd = makeRng(991);
  for (let i = 0; i < 1500; i++) {
    c.fillStyle = rnd() > 0.5 ? 'rgba(90,140,140,0.05)' : 'rgba(0,0,0,0.12)';
    c.fillRect(rnd() * S, rnd() * S, 2, 2);
  }
  // 人字纹 / 防滑肋（无缝平铺：横向周期 32）
  c.lineCap = 'butt';
  for (let x = -32; x < S + 32; x += 32) {
    c.strokeStyle = 'rgba(55,104,106,0.55)';
    c.lineWidth = 7;
    c.beginPath();
    c.moveTo(x, 0);
    c.lineTo(x + 20, S / 2);
    c.lineTo(x, S);
    c.stroke();
    c.strokeStyle = 'rgba(6,18,20,0.75)';
    c.lineWidth = 4;
    c.beginPath();
    c.moveTo(x + 10, 0);
    c.lineTo(x + 30, S / 2);
    c.lineTo(x + 10, S);
    c.stroke();
  }
  // 中线细亮缝
  c.strokeStyle = 'rgba(87,214,208,0.10)';
  c.lineWidth = 2;
  c.beginPath(); c.moveTo(0, S / 2); c.lineTo(S, S / 2); c.stroke();
  // 边缘暗角
  const g = c.createLinearGradient(0, 0, 0, S);
  g.addColorStop(0, 'rgba(0,0,0,0.5)');
  g.addColorStop(0.15, 'rgba(0,0,0,0)');
  g.addColorStop(0.85, 'rgba(0,0,0,0)');
  g.addColorStop(1, 'rgba(0,0,0,0.5)');
  c.fillStyle = g;
  c.fillRect(0, 0, S, S);
  return cv;
}

// 悬停：圆角边框 + 四角括号 + 极淡内填 + 细刻度
function makeHoverCanvas() {
  const S = 256;
  const cv = mkCanvas(S, S);
  const c = cv.getContext('2d');
  c.clearRect(0, 0, S, S);
  c.fillStyle = 'rgba(255,255,255,0.10)';
  roundRectPath(c, 12, 12, S - 24, S - 24, 22);
  c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.86)';
  c.lineWidth = 7;
  roundRectPath(c, 12, 12, S - 24, S - 24, 22);
  c.stroke();
  c.strokeStyle = 'rgba(255,255,255,1)';
  c.lineWidth = 15;
  c.lineCap = 'round';
  const m = 27, L = 44;
  for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const px = sx < 0 ? m : S - m;
    const py = sy < 0 ? m : S - m;
    c.beginPath();
    c.moveTo(px + sx * L, py);
    c.lineTo(px, py);
    c.lineTo(px, py + sy * L);
    c.stroke();
  }
  // 中心小十字，便于对齐
  c.lineWidth = 4;
  c.strokeStyle = 'rgba(255,255,255,0.45)';
  c.beginPath(); c.moveTo(S / 2 - 10, S / 2); c.lineTo(S / 2 + 10, S / 2); c.moveTo(S / 2, S / 2 - 10); c.lineTo(S / 2, S / 2 + 10); c.stroke();
  return cv;
}

function makeSelectedCanvas() {
  const S = 256;
  const cv = mkCanvas(S, S);
  const c = cv.getContext('2d');
  c.fillStyle = 'rgba(255,255,255,0.05)';
  roundRectPath(c, 18, 18, S - 36, S - 36, 12);
  c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.40)';
  c.lineWidth = 4;
  roundRectPath(c, 16, 16, S - 32, S - 32, 12);
  c.stroke();
  c.strokeStyle = 'rgba(255,255,255,1)';
  c.lineWidth = 18;
  c.lineCap = 'square';
  const m = 18, L = 58;
  for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const px = sx < 0 ? m : S - m;
    const py = sy < 0 ? m : S - m;
    c.beginPath();
    c.moveTo(px + sx * L, py);
    c.lineTo(px, py);
    c.lineTo(px, py + sy * L);
    c.stroke();
  }
  // 顶部中心小菱形
  c.save();
  c.translate(S / 2, 24);
  c.rotate(Math.PI / 4);
  c.fillRect(-11, -11, 22, 22);
  c.restore();
  return cv;
}

function makeHintCanvas() {
  const S = 128;
  const cv = mkCanvas(S, S);
  const c = cv.getContext('2d');
  c.clearRect(0, 0, S, S);
  c.strokeStyle = 'rgba(255,255,255,0.95)';
  c.lineWidth = 8;
  c.beginPath(); c.arc(S / 2, S / 2, 30, 0, TAU); c.stroke();
  c.fillStyle = 'rgba(255,255,255,0.95)';
  c.beginPath(); c.arc(S / 2, S / 2, 11, 0, TAU); c.fill();
  c.lineWidth = 5;
  for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
    c.beginPath();
    c.moveTo(S / 2 + dx * 40, S / 2 + dy * 40);
    c.lineTo(S / 2 + dx * 54, S / 2 + dy * 54);
    c.stroke();
  }
  return cv;
}

// 传送带路径预览：圆角边框 + 双箭头（默认指向 +X，实例旋转对应方向）
function makeArrowCanvas() {
  const S = 256;
  const cv = mkCanvas(S, S);
  const c = cv.getContext('2d');
  c.clearRect(0, 0, S, S);
  c.fillStyle = 'rgba(255,255,255,0.16)';
  roundRectPath(c, 14, 14, S - 28, S - 28, 26);
  c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.95)';
  c.lineWidth = 10;
  roundRectPath(c, 14, 14, S - 28, S - 28, 26);
  c.stroke();
  c.lineJoin = 'miter';
  c.fillStyle = 'rgba(255,255,255,0.98)';
  for (const ox of [-54, 24]) {
    c.beginPath();
    c.moveTo(S / 2 + ox - 34, 62);
    c.lineTo(S / 2 + ox + 12, 128);
    c.lineTo(S / 2 + ox - 34, 194);
    c.lineTo(S / 2 + ox + 4, 194);
    c.lineTo(S / 2 + ox + 52, 128);
    c.lineTo(S / 2 + ox + 4, 62);
    c.closePath();
    c.fill();
  }
  return cv;
}

function makeBeamCanvas() {
  const w = 32, h = 256;
  const cv = mkCanvas(w, h);
  const c = cv.getContext('2d');
  const g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(0.55, 'rgba(255,255,255,0.22)');
  g.addColorStop(0.9, 'rgba(255,255,255,0.8)');
  g.addColorStop(1, 'rgba(255,255,255,0.95)');
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
  const gl = c.createLinearGradient(0, 0, w, 0);
  gl.addColorStop(0, 'rgba(0,0,0,1)');
  gl.addColorStop(0.4, 'rgba(0,0,0,0)');
  gl.addColorStop(0.6, 'rgba(0,0,0,0)');
  gl.addColorStop(1, 'rgba(0,0,0,1)');
  c.globalCompositeOperation = 'destination-out';
  c.fillStyle = gl;
  c.fillRect(0, 0, w, h);
  return cv;
}

function makeMachineNameCanvas(def, idx) {
  const W = 512, H = 128;
  const cv = mkCanvas(W, H);
  const c = cv.getContext('2d');
  c.fillStyle = '#0c272b';
  roundRectPath(c, 2, 2, W - 4, H - 4, 18);
  c.fill();
  c.strokeStyle = '#d8c9a6';
  c.lineWidth = 5;
  roundRectPath(c, 6, 6, W - 12, H - 12, 15);
  c.stroke();
  // 左侧橙色星芒
  c.fillStyle = '#ff9a49';
  drawStarPath(c, 58, 64, 31, 12.5, 5);
  c.fill();
  c.fillStyle = '#0c272b';
  c.beginPath(); c.arc(58, 64, 8, 0, TAU); c.fill();
  c.fillStyle = '#ffd9a6';
  c.beginPath(); c.arc(58, 64, 3.4, 0, TAU); c.fill();
  // 中文名
  c.fillStyle = '#f2e8d2';
  c.textBaseline = 'middle';
  c.textAlign = 'left';
  const hasEn = !!def.en;
  c.font = `700 ${def.name.length >= 4 ? 54 : 60}px ${CSS_FONT}`;
  c.fillText(def.name, 104, hasEn ? 50 : 64);
  // 英文 / 编号
  c.fillStyle = 'rgba(154,244,234,0.92)';
  c.font = `600 23px "Helvetica Neue", Arial, sans-serif`;
  c.fillText(`${def.en || ''}${def.en ? '  ·  ' : ''}${String(idx + 1).padStart(2, '0')}`, 108, 96);
  // 右侧小铆钉
  c.fillStyle = 'rgba(239,229,207,0.45)';
  for (const yy of [22, 106]) { c.beginPath(); c.arc(W - 26, yy, 5, 0, TAU); c.fill(); }
  return cv;
}

// 出货闸主标牌（动态：带已出货计数）
const DOCK_SIGN_W = 1024, DOCK_SIGN_H = 320;
function drawDockSign(c, total, core) {
  const W = DOCK_SIGN_W, H = DOCK_SIGN_H;
  c.clearRect(0, 0, W, H);
  // 搪瓷底板
  const bg = c.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#123438');
  bg.addColorStop(1, '#0a2226');
  c.fillStyle = bg;
  roundRectPath(c, 4, 4, W - 8, H - 8, 34);
  c.fill();
  // 炉橙警示外框
  c.strokeStyle = '#ff8a3d';
  c.lineWidth = 16;
  roundRectPath(c, 14, 14, W - 28, H - 28, 28);
  c.stroke();
  c.strokeStyle = 'rgba(239,229,207,0.35)';
  c.lineWidth = 4;
  roundRectPath(c, 34, 34, W - 68, H - 68, 18);
  c.stroke();
  // 左侧星芒徽章
  c.fillStyle = '#ff9a49';
  c.beginPath(); c.arc(122, 138, 68, 0, TAU); c.fill();
  c.fillStyle = '#0c272b';
  c.beginPath(); c.arc(122, 138, 56, 0, TAU); c.fill();
  c.fillStyle = '#ffe0ae';
  drawStarPath(c, 122, 138, 42, 16, 5);
  c.fill();
  // 主字
  c.fillStyle = '#f7eedb';
  c.textBaseline = 'middle';
  c.textAlign = 'left';
  c.font = `900 126px ${CSS_FONT}`;
  c.fillText('出货', 214, 132);
  c.fillStyle = '#ffb35c';
  c.font = `700 40px "Helvetica Neue", Arial, sans-serif`;
  c.fillText('O U T B O U N D   ·   D O C K  0 7', 220, 236);
  // 右侧动态计数
  c.fillStyle = '#0c272b';
  roundRectPath(c, 724, 52, 262, 216, 20);
  c.fill();
  c.strokeStyle = 'rgba(87,214,208,0.75)';
  c.lineWidth = 5;
  roundRectPath(c, 724, 52, 262, 216, 20);
  c.stroke();
  c.textAlign = 'center';
  c.fillStyle = 'rgba(154,244,234,0.85)';
  c.font = `600 30px ${CSS_FONT}`;
  c.fillText('已 出 货', 855, 92);
  c.fillStyle = '#ffe0ae';
  c.font = `800 106px "Helvetica Neue", Arial, sans-serif`;
  c.fillText(String(Math.min(999, total)).padStart(2, '0'), 855, 168);
  c.fillStyle = 'rgba(239,229,207,0.68)';
  c.font = `600 24px ${CSS_FONT}`;
  c.fillText(`星核 ${String(Math.min(99, core)).padStart(2, '0')}  ·  本班`, 855, 238);
  // 底边小刻度
  c.fillStyle = 'rgba(242,193,78,0.65)';
  for (let x = 220; x < 700; x += 22) c.fillRect(x, 276, 12, 6);
}

// ---------------------------------------------------------------------------
// 几何批处理：把不同颜色的小几何合并为一个顶点着色 Mesh
// ---------------------------------------------------------------------------
class Batch {
  constructor() { this.pos = []; this.nor = []; this.col = []; }
  get empty() { return this.pos.length === 0; }
  add(geo, color, o = {}) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    const q = o.quat
      ? new THREE.Quaternion().copy(o.quat)
      : new THREE.Quaternion().setFromEuler(new THREE.Euler(o.rx || 0, o.ry || 0, o.rz || 0, 'XYZ'));
    const s = new THREE.Vector3(o.sx ?? 1, o.sy ?? 1, o.sz ?? 1);
    const m = new THREE.Matrix4().compose(new THREE.Vector3(o.x || 0, o.y || 0, o.z || 0), q, s);
    g.applyMatrix4(m);
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    const c = color instanceof THREE.Color ? color : new THREE.Color(color);
    const br = o.bright ?? 1;
    const r = c.r * br, gg = c.g * br, b = c.b * br;
    for (let i = 0; i < p.count; i++) {
      this.pos.push(p.getX(i), p.getY(i), p.getZ(i));
      if (n) this.nor.push(n.getX(i), n.getY(i), n.getZ(i)); else this.nor.push(0, 1, 0);
      this.col.push(r, gg, b);
    }
    g.dispose();
    geo.dispose();
  }
  build(material, opts = {}) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, material);
    mesh.castShadow = !!opts.cast;
    mesh.receiveShadow = !!opts.receive;
    if (opts.order != null) mesh.renderOrder = opts.order;
    mesh.frustumCulled = !!opts.cull;
    mesh.name = opts.name || '';
    return mesh;
  }
}

// 常用几何小助手（都是即时创建 → 合批 → 立即 dispose 原 geo）
function bBox(b, c, x, y, z, w, h, d, o = {}) { b.add(new THREE.BoxGeometry(w, h, d), c, { x, y, z, ...o }); }
function bCyl(b, c, x, y, z, rt, rb, h, o = {}) {
  b.add(new THREE.CylinderGeometry(rt, rb, h, o.seg ?? 12, o.hseg ?? 1, !!o.open, o.thetaStart ?? 0, o.thetaLength ?? TAU), c, { x, y, z, ...o });
}
function bSph(b, c, x, y, z, r, o = {}) {
  b.add(new THREE.SphereGeometry(r, o.ws ?? 12, o.hs ?? 8, o.phiStart ?? 0, o.phiLength ?? TAU, o.thetaStart ?? 0, o.thetaLength ?? Math.PI), c, { x, y, z, ...o });
}
function bCone(b, c, x, y, z, r, h, o = {}) {
  b.add(new THREE.ConeGeometry(r, h, o.seg ?? 12, o.hseg ?? 1, !!o.open, o.thetaStart ?? 0, o.thetaLength ?? TAU), c, { x, y, z, ...o });
}
function bTor(b, c, x, y, z, R, r, o = {}) {
  b.add(new THREE.TorusGeometry(R, r, o.rs ?? 6, o.ts ?? 18, o.arc ?? TAU), c, { x, y, z, ...o });
}
function bOcta(b, c, x, y, z, r, o = {}) { b.add(new THREE.OctahedronGeometry(r, 0), c, { x, y, z, ...o }); }
function bIco(b, c, x, y, z, r, o = {}) { b.add(new THREE.IcosahedronGeometry(r, 0), c, { x, y, z, ...o }); }
function bDodec(b, c, x, y, z, r, o = {}) { b.add(new THREE.DodecahedronGeometry(r, 0), c, { x, y, z, ...o }); }

function makeStarGeo(outer, inner, depth, spikes = 5) {
  const shape = new THREE.Shape();
  for (let i = 0; i < spikes * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = -Math.PI / 2 + (i / (spikes * 2)) * TAU;
    const px = Math.cos(a) * r, py = Math.sin(a) * r;
    if (i === 0) shape.moveTo(px, py); else shape.lineTo(px, py);
  }
  shape.closePath();
  return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 1 });
}

// ---------------------------------------------------------------------------
// 背景（全屏后置 shader）：深青月夜、薄云、星、远处钴穹与天幕冷光
// ---------------------------------------------------------------------------
const BACKDROP_VERT = /* glsl */`
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }
`;
const BACKDROP_FRAG = /* glsl */`
  precision highp float;
  varying vec2 vUv;
  uniform float uTime;
  uniform float uAspect;
  uniform float uPhone;

  float hash21(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 34.23);
    return fract(p.x * p.y);
  }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i), b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0)), d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }
  float fbm3(vec2 p) {
    float s = 0.0, a = 0.5;
    for (int i = 0; i < 3; i++) { s += a * vnoise(p); p = p * 2.07 + vec2(19.3, 7.1); a *= 0.5; }
    return s;
  }
  float star(vec2 uv, float grid, float seed, float thresh) {
    vec2 sp = vec2(uv.x * uAspect, uv.y) * grid;
    vec2 id = floor(sp);
    vec2 f = fract(sp) - 0.5;
    float h = hash21(id + seed);
    vec2 c = (vec2(hash21(id + seed + vec2(1.7, 4.4)), hash21(id + seed + vec2(4.2, 8.1))) - 0.5) * 0.7;
    float d = length(f - c);
    float rad = mix(0.04, 0.10, hash21(id + seed + vec2(9.1, 2.3)));
    float core = smoothstep(rad, 0.0, d);
    float glow = pow(max(0.0, 1.0 - d / (rad * 4.2)), 3.0);
    float tw = 0.72 + 0.28 * sin(uTime * (0.5 + h * 1.6) + h * 31.0);
    return (core + glow * 0.45) * step(thresh, h) * tw;
  }

  void main() {
    vec2 uv = vUv;
    vec2 q = uv - 0.5;
    vec3 col = vec3(0.014, 0.052, 0.066);

    // 月夜竖向渐变（显示空间）
    vec3 cTop = vec3(0.017, 0.060, 0.076);
    vec3 cMid = vec3(0.040, 0.140, 0.165);
    vec3 cBot = vec3(0.020, 0.076, 0.092);
    float yy = uv.y;
    col = mix(cBot, cMid, smoothstep(0.0, 0.58, yy));
    col = mix(col, cTop, smoothstep(0.58, 1.0, yy));

    // 冷雾 / 极光薄幕
    float n = fbm3(vec2(uv.x * uAspect * 2.1 + 3.2, uv.y * 2.6 - uTime * 0.006));
    float n2 = fbm3(vec2(uv.x * uAspect * 1.3 - 1.7, uv.y * 4.4 + uTime * 0.004 + 8.0));
    col += vec3(0.030, 0.105, 0.118) * smoothstep(0.42, 0.86, n) * (0.35 + 0.45 * smoothstep(0.25, 0.95, uv.y));
    col += vec3(0.022, 0.070, 0.085) * smoothstep(0.50, 0.90, n2) * 0.7;

    // 远方天幕的冷光（右上）
    vec2 gp = vec2(0.78, 0.83) - vec2(0.0, 0.04 * uPhone);
    float gd = length((uv - gp) * vec2(uAspect, 1.0));
    col += vec3(0.040, 0.155, 0.170) * exp(-gd * gd * 5.2) * 0.95;

    // 钴穹：很淡的一枚青蓝大星，在右上方云幕后
    vec2 puv = (uv - vec2(uPhone > 0.5 ? 0.80 : 0.82, uPhone > 0.5 ? 0.80 : 0.79)) * vec2(uAspect, 1.0);
    float pr = uPhone > 0.5 ? 0.17 : 0.185;
    float pd = length(puv);
    float disc = smoothstep(pr, pr * 0.955, pd);
    float bands = 0.5 + 0.5 * sin(puv.y / pr * 9.5 + 0.6 * sin(puv.x / pr * 2.6 + 1.2));
    vec3 planetCol = mix(vec3(0.065, 0.225, 0.290), vec3(0.170, 0.480, 0.560), bands * 0.75 + 0.1);
    planetCol *= mix(0.30, 1.0, smoothstep(-0.75, 0.55, -puv.y / pr * 0.8 + puv.x / pr * 0.2));
    col = mix(col, planetCol, disc * 0.42);
    col += vec3(0.075, 0.250, 0.285) * exp(-max(pd - pr, 0.0) * 16.0) * 0.55;
    // 环（扁椭圆）
    float ra = -0.36;
    mat2 rm = mat2(cos(ra), -sin(ra), sin(ra), cos(ra));
    vec2 rp = rm * puv;
    float ringR = pr * 1.42;
    float ringBand = abs(length(rp * vec2(1.0, 4.4)) - ringR * 1.0);
    float ring = smoothstep(0.016, 0.004, ringBand) * smoothstep(1.62 * pr, 1.12 * pr, pd);
    col += vec3(0.30, 0.62, 0.65) * ring * 0.34;

    // 星
    float s1 = star(uv, 46.0, 5.0, 0.80);
    float s2 = star(uv, 81.0, 23.0, 0.72);
    float s3 = star(uv, 19.0, 51.0, 0.90);
    col += vec3(0.72, 0.90, 0.94) * (s1 * 0.7 + s2 * 0.45 + s3 * 0.95) * (0.35 + 0.65 * smoothstep(0.15, 0.9, uv.y));
    col += vec3(1.0, 0.72, 0.42) * star(uv, 28.0, 77.0, 0.955) * 0.8;

    // 暗角
    float vig = smoothstep(1.25, 0.30, length(q * vec2(0.95, 1.05)));
    col *= 0.48 + 0.60 * vig;
    col *= 1.0 - 0.25 * smoothstep(0.22, 0.0, uv.y);

    // 抖动
    col += (hash21(gl_FragCoord.xy + 0.37) - 0.5) * 0.012;
    gl_FragColor = vec4(max(col, 0.0), 1.0);
  }
`;

function buildBackdrop() {
  const uniforms = { uTime: { value: 0 }, uAspect: { value: 1.6 }, uPhone: { value: 0 } };
  const mat = new THREE.ShaderMaterial({
    vertexShader: BACKDROP_VERT, fragmentShader: BACKDROP_FRAG,
    uniforms, depthTest: false, depthWrite: false, toneMapped: false,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1000;
  mesh.name = 'backdrop';
  return { mesh, uniforms, material: mat };
}

// ---------------------------------------------------------------------------
// 月面冰原：手绘感 canvas 贴图（带 alpha 渐隐） + 阴影 + 冰晶碎块
// ---------------------------------------------------------------------------
function makeTerrainCanvas() {
  const S = 1024;
  const cv = mkCanvas(S, S);
  const c = cv.getContext('2d');
  const rnd = makeRng(20261220);

  // 底色
  const bg = c.createRadialGradient(500, 500, 40, 512, 512, 560);
  bg.addColorStop(0, '#225d66');
  bg.addColorStop(0.36, '#1a4b54');
  bg.addColorStop(0.68, '#123842');
  bg.addColorStop(1, '#0a252c');
  c.fillStyle = bg;
  c.fillRect(0, 0, S, S);

  const blob = (x, y, r, inner, outer, sy = 1) => {
    c.save();
    c.translate(x, y);
    c.scale(1, sy);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, r);
    g.addColorStop(0, inner);
    g.addColorStop(1, outer);
    c.fillStyle = g;
    c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fill();
    c.restore();
  };

  // 大片霜斑
  for (let i = 0; i < 30; i++) {
    const a = rnd() * TAU, d = Math.sqrt(rnd()) * 440;
    const x = 512 + Math.cos(a) * d, y = 500 + Math.sin(a) * d;
    const r = 50 + rnd() * 160;
    blob(x, y, r, `rgba(130,224,226,${0.032 + rnd() * 0.055})`, 'rgba(130,224,226,0)', 0.55 + rnd() * 0.5);
  }
  // 暗冰洼
  for (let i = 0; i < 26; i++) {
    const a = rnd() * TAU, d = 40 + Math.sqrt(rnd()) * 430;
    const x = 512 + Math.cos(a) * d, y = 500 + Math.sin(a) * d;
    blob(x, y, 36 + rnd() * 110, `rgba(4,20,26,${0.14 + rnd() * 0.17})`, 'rgba(4,20,26,0)', 0.5 + rnd() * 0.5);
  }
  // 亮霜脊条带（斜向）
  c.save();
  c.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 22; i++) {
    const x = 60 + rnd() * 900, y = 60 + rnd() * 900;
    const len = 60 + rnd() * 240, ang = -0.6 + rnd() * 0.5;
    const g = c.createLinearGradient(x, y, x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    g.addColorStop(0, 'rgba(150,235,235,0)');
    g.addColorStop(0.5, `rgba(150,235,235,${0.018 + rnd() * 0.028})`);
    g.addColorStop(1, 'rgba(150,235,235,0)');
    c.strokeStyle = g;
    c.lineWidth = 8 + rnd() * 22;
    c.lineCap = 'round';
    c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len); c.stroke();
  }
  c.restore();

  // 冰裂缝（暗线 + 亮边）
  for (let i = 0; i < 20; i++) {
    let x = 40 + rnd() * 940, y = 40 + rnd() * 940;
    let ang = rnd() * TAU;
    const pts = [[x, y]];
    const n = 7 + Math.floor(rnd() * 12);
    for (let k = 0; k < n; k++) {
      ang += (rnd() - 0.5) * 1.1;
      const step = 12 + rnd() * 34;
      x += Math.cos(ang) * step; y += Math.sin(ang) * step;
      pts.push([x, y]);
    }
    const draw = (w, style) => {
      c.strokeStyle = style; c.lineWidth = w; c.lineJoin = 'round'; c.lineCap = 'round';
      c.beginPath(); pts.forEach((p, k) => (k ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]))); c.stroke();
    };
    draw(4.5, 'rgba(4,18,24,0.34)');
    draw(1.4, 'rgba(165,238,240,0.24)');
  }

  // 陨石坑
  for (let i = 0; i < 13; i++) {
    const a = rnd() * TAU, d = 120 + rnd() * 340;
    const x = 512 + Math.cos(a) * d, y = 500 + Math.sin(a) * d * 0.9;
    const r = 16 + rnd() * 46, sy = 0.55 + rnd() * 0.3;
    c.save();
    c.translate(x, y);
    c.scale(1, sy);
    // 坑底
    const g = c.createRadialGradient(-r * 0.18, -r * 0.18, r * 0.1, 0, 0, r);
    g.addColorStop(0, 'rgba(6,24,30,0.52)');
    g.addColorStop(0.72, 'rgba(10,34,40,0.40)');
    g.addColorStop(1, 'rgba(10,34,40,0)');
    c.fillStyle = g;
    c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fill();
    // 边缘高光（西南向受光）
    c.strokeStyle = 'rgba(160,236,236,0.24)';
    c.lineWidth = 2.4;
    c.beginPath(); c.arc(0, 0, r * 0.94, Math.PI * 0.62, Math.PI * 1.72); c.stroke();
    c.strokeStyle = 'rgba(4,18,24,0.4)';
    c.lineWidth = 3;
    c.beginPath(); c.arc(0, 0, r * 1.03, Math.PI * 1.75, Math.PI * 0.55); c.stroke();
    c.restore();
  }

  // 霜粒 / 雪晶闪点
  for (let i = 0; i < 2400; i++) {
    const a = rnd() * TAU, d = Math.pow(rnd(), 0.62) * 490;
    const x = 512 + Math.cos(a) * d, y = 500 + Math.sin(a) * d;
    const r = 0.5 + Math.pow(rnd(), 2.4) * 2.4;
    c.fillStyle = rnd() > 0.35
      ? `rgba(190,250,248,${0.10 + rnd() * 0.45})`
      : `rgba(255,225,170,${0.06 + rnd() * 0.22})`;
    c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
  }

  // 边缘不规则 alpha 渐隐
  c.globalCompositeOperation = 'destination-in';
  const mask = c.createRadialGradient(508, 500, 260, 508, 500, 520);
  mask.addColorStop(0, 'rgba(0,0,0,1)');
  mask.addColorStop(0.56, 'rgba(0,0,0,1)');
  mask.addColorStop(0.80, 'rgba(0,0,0,0.62)');
  mask.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = mask;
  c.fillRect(0, 0, S, S);
  c.globalCompositeOperation = 'source-over';
  return cv;
}

function makeSoftShadowCanvas() {
  const W = 512, H = 288;
  const cv = mkCanvas(W, H);
  const c = cv.getContext('2d');
  const g = c.createRadialGradient(W / 2, H / 2, 20, W / 2, H / 2, W * 0.5);
  g.addColorStop(0, 'rgba(1,9,12,0.86)');
  g.addColorStop(0.42, 'rgba(1,10,13,0.70)');
  g.addColorStop(0.72, 'rgba(2,12,15,0.30)');
  g.addColorStop(1, 'rgba(2,12,15,0)');
  c.save();
  c.translate(W / 2, H / 2);
  c.scale(1, H / W);
  c.translate(-W / 2, -H / 2);
  c.fillStyle = g;
  c.fillRect(0, 0, W, W);
  c.restore();
  return cv;
}

function buildTerrain(env) {
  const group = new THREE.Group();
  group.name = 'terrain';
  const plane = new THREE.Mesh(
    new THREE.PlaneGeometry(46, 46),
    new THREE.MeshBasicMaterial({
      map: env.TEX.terrain, transparent: true, depthWrite: true, alphaTest: 0.015,
      toneMapped: false, fog: false, side: THREE.DoubleSide,
    }),
  );
  plane.rotation.x = -Math.PI / 2;
  plane.position.set(0.3, -0.5, 0.9);
  plane.renderOrder = -60;
  plane.name = 'terrain-plane';
  group.add(plane);

  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(21.5, 14.2),
    new THREE.MeshBasicMaterial({
      map: env.TEX.softShadow, transparent: true, depthWrite: false, toneMapped: false, opacity: 0.95,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(0.5, -0.492, 0.2);
  shadow.renderOrder = -55;
  group.add(shadow);

  // —— 冰晶碎块 / 岩块（合并网格）——
  const rock = new Batch();
  const glow = new Batch();
  const rnd = makeRng(8842);
  const rockCols = ['#3f8890', '#5db4b8', '#2b6670', '#74c4c6', '#1f5059', '#487f83'];
  const iceCols = ['#8ce1e2', '#66c4c8', '#a5eeee', '#4ba3aa'];
  const inPlatform = (x, z) => Math.abs(x - 0.35) < 7.7 && Math.abs(z - 0.05) < 5.5;

  function crystal(x, z, scale, col, glowCol) {
    const h = (0.32 + rnd() * 0.65) * scale;
    const r = (0.09 + rnd() * 0.12) * scale;
    const tilt = (rnd() - 0.5) * 0.55;
    const yaw = rnd() * TAU;
    bOcta(rock, col, x, -0.5 + h * 0.42, z, r, { sx: 1, sy: h / (r * 1.2), sz: 1, rx: tilt, ry: yaw, rz: (rnd() - 0.5) * 0.35 });
    if (glowCol) bOcta(glow, glowCol, x + (rnd() - 0.5) * 0.16, -0.5 + h * 0.5, z + (rnd() - 0.5) * 0.16, r * 0.36, { sx: 1, sy: 1.8, sz: 1, ry: yaw });
  }
  function rockPile(x, z, scale, col) {
    const r = (0.22 + rnd() * 0.36) * scale;
    bDodec(rock, col, x, -0.5 + r * 0.4, z, r, { sx: 1.1, sy: 0.62, sz: 0.92, ry: rnd() * TAU, rx: (rnd() - 0.5) * 0.3 });
  }

  // 近景 & 周边碎晶（避开甲板/外挑平台）
  let tries = 0, placed = 0;
  while (placed < 58 && tries++ < 600) {
    const x = -15 + rnd() * 30, z = -14 + rnd() * 28;
    if (inPlatform(x, z)) continue;
    if (x > 6.5 && x < 9.2 && Math.abs(z) < 2.2) continue; // 货运平台 & 小锡
    const d = Math.hypot(x, z);
    if (d < 7.6) continue;
    placed++;
    if (rnd() < 0.5) crystal(x, z, 0.7 + rnd() * 1.0, iceCols[Math.floor(rnd() * iceCols.length)], rnd() < 0.35 ? '#7fe8e2' : null);
    else rockPile(x, z, 0.7 + rnd() * 0.8, rockCols[Math.floor(rnd() * rockCols.length)]);
  }
  // 平台脚边雪堆
  const snowPos = [[-7.3, -3.6, 0.9], [7.4, 3.9, 0.9], [-6.9, 4.4, 0.7], [8.9, 0.9, 0.7], [-7.6, 1.0, 0.8], [2.0, -5.5, 0.8], [5.2, 5.6, 0.85], [-3.2, 5.5, 0.8]];
  for (const [x, z, s] of snowPos) {
    bSph(rock, '#79c3c7', x, -0.52, z, 0.42 * s, { sx: 1.7, sy: 0.42, sz: 1.0, ws: 10, hs: 5 });
    bSph(rock, '#a6e3e3', x + 0.15, -0.5, z - 0.06, 0.22 * s, { sx: 1.6, sy: 0.35, sz: 1, ws: 8, hs: 4 });
  }
  // 前景岩块（左下 & 右下）
  for (const [x, z, s] of [[-9.0, 3.6, 1.4], [-10.4, 4.6, 1.8], [-8.4, 5.4, 1.1], [6.8, 8.3, 1.5], [8.2, 8.6, 1.2], [4.2, 8.6, 1.0], [-7.6, 6.2, 1.0]]) {
    rockPile(x, z, s, rockCols[Math.floor(rnd() * rockCols.length)]);
    if (rnd() < 0.8) crystal(x + 0.2, z - 0.2, 0.8 + rnd() * 0.6, iceCols[Math.floor(rnd() * iceCols.length)], null);
  }
  const rockMesh = rock.build(env.MAT.rock, { cast: false, receive: false, cull: true, name: 'terrain-rocks' });
  group.add(rockMesh);
  if (!glow.empty) group.add(glow.build(env.MAT.glow, { cull: true, name: 'terrain-glints' }));
  return group;
}

// ---------------------------------------------------------------------------
// 远处工业天际（剪影 + 暖窗 + 原子塔 + 管线）
// ---------------------------------------------------------------------------
function buildSkyline(env) {
  const group = new THREE.Group();
  group.name = 'skyline';
  const sil = new Batch();   // 剪影（MeshBasic 顶点色）
  const glow = new Batch();  // 窗 / 灯 / 青色导光
  const rnd = makeRng(7007);
  const cFar = '#10343c';
  const cMid = '#143d45';
  const cNear = '#0b2a31';
  const cRoof = '#1a464e';
  const warm = ['#ffbf73', '#ff9d4e', '#ffe0a8', '#ffb65c'];
  const cool = ['#8ef3ec', '#5bd6d2', '#b9fff8'];

  function win(x, y, z, c = warm[0], w = 0.10, h = 0.07) {
    bBox(glow, c, x, y, z, w, h, 0.04);
  }
  function chimney(x, z, h, r, col = cFar, capCol = cNear) {
    bCyl(sil, col, x, -0.5 + h / 2, z, r * 0.62, r, h, { seg: 10 });
    bCyl(sil, capCol, x, -0.5 + h - 0.12, z, r * 0.72, r * 0.68, 0.24, { seg: 10 });
    bCyl(sil, cRoof, x, -0.5 + h * 0.62, z, r * 0.85, r * 0.87, 0.14, { seg: 10 });
    // 顶部警示灯
    bSph(glow, rnd() > 0.5 ? '#ffb35c' : '#ff8a3d', x, -0.5 + h + 0.14, z, 0.06, { ws: 6, hs: 4 });
    // 竖向梯线
    bBox(sil, cNear, x + r * 0.72, -0.5 + h * 0.45, z, 0.05, h * 0.75, 0.05);
    for (let i = 0; i < 3; i++) win(x - r * 0.4 + i * r * 0.42, -0.5 + h * (0.3 + 0.14 * i), z + r * 0.9, warm[i % 3], 0.07, 0.08);
  }
  function tank(x, z, r, h, col = cMid) {
    bCyl(sil, col, x, -0.5 + h / 2, z, r, r, h, { seg: 14 });
    bSph(sil, cRoof, x, -0.5 + h, z, r, { ws: 14, hs: 6, thetaStart: 0, thetaLength: Math.PI / 2 });
    bCyl(sil, cNear, x, -0.5 + h * 0.2, z, r * 1.03, r * 1.03, 0.1, { seg: 14 });
    bCyl(sil, cNear, x, -0.5 + h * 0.82, z, r * 1.02, r * 1.02, 0.08, { seg: 14 });
    // 梯子
    bBox(sil, cNear, x + r + 0.03, -0.5 + h * 0.5, z, 0.04, h * 0.9, 0.14);
    for (let i = 0; i < 3; i++) {
      bBox(glow, warm[i % warm.length], x - r * 0.35 + i * r * 0.32, -0.5 + h * 0.62, z + r * 0.94, 0.08, 0.09, 0.04);
    }
    bSph(glow, '#8ef3ec', x, -0.5 + h * 0.5, z + r * 1.0, 0.045, { ws: 6, hs: 4 });
  }
  function hall(x, z, w, d, h, col = cMid) {
    bBox(sil, col, x, -0.5 + h / 2, z, w, h, d);
    // 锯齿屋顶
    const teeth = Math.max(2, Math.round(w / 0.7));
    for (let i = 0; i < teeth; i++) {
      const tx = x - w / 2 + (i + 0.5) * (w / teeth);
      bBox(sil, cRoof, tx, -0.5 + h + 0.16, z, w / teeth * 0.95, 0.10, d * 0.96, { rz: 0.28 });
    }
    // 高窗
    for (let i = 0; i < Math.floor(w / 0.44); i++) {
      for (let row = 0; row < 2; row++) {
        if (rnd() < 0.42) win(x - w / 2 + 0.24 + i * 0.44, -0.5 + h * (0.34 + row * 0.32), z + d / 2 + 0.01, warm[Math.floor(rnd() * warm.length)], 0.16, 0.09);
      }
    }
    // 门洞青光
    bBox(glow, '#5bd6d2', x + w * 0.2, -0.5 + 0.28, z + d / 2 + 0.01, 0.34, 0.34, 0.03);
  }
  function cooling(x, z, r, h, col = cFar) {
    const pts = [];
    for (let i = 0; i <= 6; i++) {
      const t = i / 6;
      const rr = r * (1 - 0.28 * Math.sin(t * Math.PI * 0.92) + 0.12 * t);
      pts.push(new THREE.Vector2(rr, t * h));
    }
    const g = new THREE.LatheGeometry(pts, 14);
    sil.add(g, col, { x, y: -0.5, z });
    bCyl(sil, cNear, x, -0.5 + h * 0.24, z, r * 0.94, r * 0.94, 0.1, { seg: 14 });
    // 顶部蒸汽（静态淡色圆团）
    for (let i = 0; i < 3; i++) {
      bSph(glow, '#3a7d84', x + (rnd() - 0.5) * 0.4, -0.5 + h + 0.2 + i * 0.22, z + (rnd() - 0.5) * 0.4, 0.22 + i * 0.08, { sx: 1.3, sy: 0.8, sz: 1, ws: 8, hs: 5, bright: 0.55 });
    }
    win(x, -0.5 + h * 0.42, z + r * 0.88, '#8ef3ec', 0.1, 0.06);
  }
  function atomSpire(x, z, h) {
    bCyl(sil, cNear, x, -0.5 + h * 0.32, z, 0.34, 0.44, h * 0.64, { seg: 8 });
    bCyl(sil, cMid, x, -0.5 + h * 0.62, z, 0.16, 0.30, h * 0.24, { seg: 8 });
    bCone(sil, cRoof, x, -0.5 + h * 0.9, z, 0.14, h * 0.3, { seg: 8 });
    bSph(glow, '#ffd28a', x, -0.5 + h + 0.02, z, 0.11, { ws: 8, hs: 6 });
    for (let i = 0; i < 3; i++) {
      const R = 0.62 - i * 0.1;
      bTor(sil, cRoof, x, -0.5 + h * (0.55 + i * 0.09), z, R, 0.035, { rx: Math.PI / 2 + 0.4 - i * 0.32, ry: i * 0.9, rs: 4, ts: 22 });
    }
    for (let i = 0; i < 4; i++) win(x, -0.5 + h * (0.32 + i * 0.1), z + 0.36, i === 1 ? '#8ef3ec' : warm[i % 4], 0.1, 0.1);
  }
  function gantry(x, z, h, w, col = cNear) {
    bBox(sil, col, x - w / 2, -0.5 + h / 2, z, 0.16, h, 0.16);
    bBox(sil, col, x + w / 2, -0.5 + h / 2, z, 0.16, h, 0.16);
    bBox(sil, cMid, x, -0.5 + h, z, w + 0.7, 0.16, 0.2);
    bBox(sil, cMid, x, -0.5 + h + 0.22, z, w * 0.4, 0.1, 0.34);
    bBox(sil, cNear, x + w * 0.2, -0.5 + h * 0.68, z, 0.05, h * 0.6, 0.05);
    bBox(glow, '#ffb35c', x - w / 2, -0.5 + h - 0.1, z + 0.1, 0.12, 0.1, 0.05);
    bBox(glow, '#8ef3ec', x + w / 2, -0.5 + h - 0.1, z + 0.1, 0.12, 0.1, 0.05);
  }
  function pipeline(x0, z0, x1, z1, y, r = 0.12, col = cNear) {
    const dx = x1 - x0, dz = z1 - z0, len = Math.hypot(dx, dz);
    const ry = Math.atan2(dx, dz);
    bCyl(sil, col, (x0 + x1) / 2, y, (z0 + z1) / 2, r, r, len, { seg: 8, rx: Math.PI / 2, ry });
    const n = Math.max(2, Math.round(len / 1.2));
    for (let i = 1; i < n; i++) {
      const t = i / n;
      bBox(sil, cNear, x0 + dx * t, y - r - 0.22, z0 + dz * t, 0.1, 0.5, 0.1);
    }
    bCyl(sil, cRoof, (x0 + x1) / 2, y, (z0 + z1) / 2, r * 1.3, r * 1.3, 0.14, { seg: 8, rx: Math.PI / 2, ry });
  }
  function dish(x, z, y, r, col = cMid) {
    bCyl(sil, cNear, x, -0.5 + y / 2, z, 0.09, 0.14, y, { seg: 8 });
    bSph(sil, col, x, y - 0.42, z, r, { ws: 12, hs: 6, thetaStart: 0, thetaLength: Math.PI * 0.45, rx: -0.9 });
    bSph(glow, '#8ef3ec', x, y - 0.42 - r * 0.28, z + 0.12, 0.05, { ws: 6, hs: 4 });
  }

  // —— 西北（左上）烟囱群 ——
  chimney(-3.6, -10.4, 3.1, 0.34, cFar);
  chimney(-2.7, -10.9, 3.35, 0.30, cMid);
  chimney(-1.7, -10.3, 2.5, 0.26, cFar);
  tank(-4.9, -9.4, 0.7, 1.2, cMid);
  pipeline(-4.8, -9.4, -2.2, -9.8, 0.62, 0.10, cNear);
  hall(-0.6, -10.9, 2.6, 1.2, 1.05, cFar);

  // —— 北（中上）厂区 ——
  cooling(1.4, -9.2, 0.92, 2.3, cFar);
  cooling(3.2, -9.9, 0.78, 1.85, cMid);
  chimney(4.35, -8.9, 2.7, 0.28, cMid);
  hall(2.6, -8.4, 2.4, 1.1, 0.95, cMid);
  atomSpire(5.6, -7.9, 3.1);
  pipeline(0.3, -8.2, 4.3, -8.0, 0.7, 0.11);
  tank(6.6, -8.7, 0.7, 1.35, cFar);

  // —— 东北（右上）—— 高处冷却塔与厂房
  cooling(8.7, -6.3, 0.95, 2.2, cMid);
  chimney(7.9, -5.4, 2.9, 0.27, cFar);
  hall(9.8, -5.1, 2.3, 1.1, 0.9, cMid);
  gantry(10.7, -3.7, 2.0, 1.4, cNear);
  tank(11.1, -5.2, 0.62, 1.3, cNear);
  pipeline(7.4, -6.0, 10.6, -5.7, 0.8, 0.11);

  // —— 东（右侧）货栈 / 罐区 / 塔 ——
  tank(12.6, -2.0, 0.78, 1.5, cFar);
  tank(13.6, -0.9, 0.62, 1.1, cMid);
  gantry(12.4, -3.9, 2.3, 1.5, cNear);
  atomSpire(12.9, 1.3, 3.0);
  hall(12.8, 2.2, 2.0, 1.0, 0.85, cFar);
  pipeline(12.2, -0.8, 13.3, 2.6, 0.6, 0.11);
  dish(11.6, -1.0, 1.4, 0.55, cMid);

  // —— 西南 / 左前景：管线、水塔、断桁架 ——
  tank(-9.8, 1.5, 0.8, 1.55, cMid);
  chimney(-10.9, 0.4, 2.6, 0.3, cNear);
  pipeline(-9.2, 2.5, -7.6, 5.1, 0.15, 0.16, cNear);
  bBox(sil, cNear, -8.6, 0.12, 5.0, 1.8, 0.5, 0.35, { ry: 0.5 });
  bBox(sil, cMid, -9.1, 0.6, 4.8, 0.22, 1.4, 0.22, { ry: 0.4 });
  // 右前景管道 & 小罐
  tank(8.3, 9.0, 0.66, 1.1, cNear);
  pipeline(6.9, 8.2, 9.4, 8.8, 0.02, 0.17, cNear);
  bCyl(sil, cNear, 10.0, 0.35, 8.2, 0.28, 0.34, 1.5, { seg: 9, rz: 0.5 });

  // 零星小灯（窗）
  for (let i = 0; i < 26; i++) {
    const x = -5 + rnd() * 18, z = -11 + rnd() * 21;
    if (Math.abs(x - 0.5) < 7.8 && Math.abs(z) < 5.8) continue;
    win(x, -0.35 + rnd() * 0.5, z, rnd() > 0.25 ? warm[Math.floor(rnd() * warm.length)] : cool[0], 0.07 + rnd() * 0.07, 0.06 + rnd() * 0.05);
  }

  const silMesh = sil.build(env.MAT.silhouette, { cull: true, name: 'skyline-sil' });
  const glowMesh = glow.build(env.MAT.skyGlow, { cull: true, name: 'skyline-glow' });
  group.add(silMesh, glowMesh);

  // 远景暖光雾 / 冷光雾（大 sprite，很淡）
  const halos = [];
  const haloDefs = [
    [1.8, 0.6, -9.4, 7.8, 0x59c8ce, 0.16], [7.6, 0.8, -6.6, 6.0, 0xff9d55, 0.16],
    [12.2, 0.3, -2.2, 5.4, 0xffa05a, 0.14], [-3.2, 0.6, -9.8, 5.6, 0xff9d55, 0.14],
    [-9.4, 0.3, 1.8, 4.6, 0x63d2d4, 0.10], [8.6, -0.4, 7.8, 4.2, 0xff9d55, 0.07],
  ];
  for (const [x, y, z, s, col, op] of haloDefs) {
    const m = new THREE.SpriteMaterial({
      map: env.TEX.glow, color: col, transparent: true, opacity: op, depthWrite: false,
      blending: THREE.AdditiveBlending, toneMapped: false, fog: false,
    });
    const sp = new THREE.Sprite(m);
    sp.position.set(x, y, z);
    sp.scale.set(s, s, 1);
    group.add(sp);
    halos.push(sp);
  }
  return { group, halos };
}

// ---------------------------------------------------------------------------
// 甲板、边框、平台侧裙、资源矿点
// ---------------------------------------------------------------------------
const NODE_KIND = new Map((LAYOUT.nodes || []).map((n) => [keyOf(n.x, n.y), n.kind]));

function addHazardPlane(group, env, w, d, x, y, z) {
  const g = new THREE.PlaneGeometry(w, d);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (w / 0.55), uv.getY(i) * (d / 0.55));
  g.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(g, env.MAT.hazard);
  m.position.set(x, y, z);
  m.receiveShadow = true;
  group.add(m);
  return m;
}

function buildDeck(env) {
  const group = new THREE.Group();
  group.name = 'deck';
  const paint = new Batch();
  const metal = new Batch();
  const glow = new Batch();
  const rnd = makeRng(31337);

  // 基础钢板（比甲板略大，托住警示边框）
  bBox(metal, '#0e272b', 0, -0.245, 0, 13.76, 0.40, 9.76);
  bBox(paint, '#15383c', 0, -0.47, 0, 12.6, 0.10, 8.6);
  // 侧裙竖肋（南、西两侧更显眼）
  for (let i = -6; i <= 6; i++) {
    bBox(metal, '#1e4549', i * 0.98, -0.20, 4.885, 0.10, 0.29, 0.06);
    bBox(metal, '#1e4549', 6.885, -0.20, i * 0.9, 0.06, 0.29, 0.10);
  }
  for (let i = -6; i <= 6; i++) {
    bBox(metal, '#173a3e', i * 0.98, -0.20, -4.885, 0.10, 0.29, 0.06);
    bBox(metal, '#173a3e', -6.885, -0.20, i * 0.9, 0.06, 0.29, 0.10);
  }
  // 南侧暖气/冷却管 + 阀轮 + 支架
  bCyl(metal, '#b58b52', 0.3, -0.26, 5.01, 0.085, 0.085, 12.4, { seg: 10, rz: Math.PI / 2 });
  for (const px of [-5.2, -1.7, 2.0, 5.4]) {
    bBox(metal, '#254b4e', px, -0.25, 4.95, 0.12, 0.24, 0.16);
    bCyl(metal, '#e2d5b8', px, -0.26, 5.05, 0.115, 0.115, 0.07, { seg: 10, rz: Math.PI / 2 });
  }
  bTor(metal, '#d8b06a', -2.75, -0.16, 5.10, 0.14, 0.026, { ts: 14, rs: 5, rx: 0.2 });
  bBox(metal, '#d8b06a', -2.75, -0.16, 5.10, 0.05, 0.28, 0.05, { rz: 0.5 });
  // 西侧细管 + 爬梯
  bCyl(metal, '#9c7b48', -6.96, -0.24, 0.2, 0.06, 0.06, 7.8, { seg: 8, rx: Math.PI / 2 });
  for (let i = 0; i < 4; i++) bBox(metal, '#244a4d', -6.93, -0.24, -3.1 + i * 2.1, 0.1, 0.18, 0.12);
  for (const zz of [1.8, 2.62]) bBox(metal, '#c8b787', -6.97, -0.13, zz, 0.05, 0.42, 0.05);
  for (let i = 0; i < 4; i++) bBox(metal, '#c8b787', -6.97, -0.3 + i * 0.12, 2.21, 0.045, 0.04, 0.78);

  // —— 地砖（13×9）——
  const cA = new THREE.Color('#1a4045');
  const cB = new THREE.Color('#21494e');
  const nodeTint = { ice: new THREE.Color('#1a4654'), sand: new THREE.Color('#3a382e'), gas: new THREE.Color('#3b3a2a') };
  const grateTiles = new Set(['1,4', '5,6', '2,3', '8,6']);
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      const k = keyOf(x, y);
      const kind = k === `${LAYOUT.dock.x},${LAYOUT.dock.y}` ? 'dock' : NODE_KIND.get(k) || 'ground';
      const cx = wx(x), cz = wz(y);
      let col = cA.clone().lerp(cB, rnd());
      if (nodeTint[kind]) col = nodeTint[kind].clone().multiplyScalar(0.86 + rnd() * 0.3);
      if (kind === 'dock') col = new THREE.Color('#274144');
      // 地砖板（留 0.04 缝）
      bBox(paint, col, cx, -0.02, cz, 0.955, 0.04, 0.955);
      // 内嵌板
      const ins = col.clone().multiplyScalar(0.86 + rnd() * 0.11);
      bBox(paint, ins, cx, 0.004, cz, 0.72, 0.014, 0.72);
      // 内板细边
      bBox(paint, col.clone().multiplyScalar(1.22), cx, 0.008, cz - 0.375, 0.6, 0.008, 0.016);
      // 四角铆钉
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        bCyl(metal, '#8fa9a6', cx + sx * 0.415, 0.012, cz + sz * 0.415, 0.022, 0.026, 0.018, { seg: 6 });
      }
      // 通风格栅
      if (grateTiles.has(k)) {
        for (let i = 0; i < 4; i++) bBox(metal, '#0c2125', cx - 0.18 + i * 0.12, 0.016, cz, 0.045, 0.012, 0.5);
        bBox(metal, '#2b5558', cx, 0.013, cz, 0.62, 0.01, 0.05);
      }
      // 偶发斜向拉丝小划痕
      if (rnd() < 0.22) bBox(paint, col.clone().multiplyScalar(1.5), cx + (rnd() - 0.5) * 0.4, 0.014, cz + (rnd() - 0.5) * 0.4, 0.34, 0.004, 0.012, { ry: rnd() * 1.4 });
    }
  }

  // —— 警示边框（黄黑）——
  bBox(metal, '#16373b', 0, -0.006, -4.675, 13.72, 0.08, 0.35);
  bBox(metal, '#16373b', 0, -0.006, 4.675, 13.72, 0.08, 0.35);
  bBox(metal, '#16373b', -6.675, -0.006, 0, 0.35, 0.08, 9.0);
  bBox(metal, '#16373b', 6.675, -0.006, 0, 0.35, 0.08, 9.0);
  addHazardPlane(group, env, 13.5, 0.30, 0, 0.036, -4.675);
  addHazardPlane(group, env, 13.5, 0.30, 0, 0.036, 4.675);
  addHazardPlane(group, env, 0.30, 8.9, -6.675, 0.036, 0);
  addHazardPlane(group, env, 0.30, 8.9, 6.675, 0.036, 0);
  // 边框压条 / 包角
  for (const [px, pz] of [[-6.85, -4.85], [6.85, -4.85], [-6.85, 4.85], [6.85, 4.85]]) {
    bBox(metal, '#d8c9a6', px, 0.03, pz, 0.18, 0.09, 0.18);
    bCyl(metal, '#ffb35c', px, 0.085, pz, 0.05, 0.055, 0.05, { seg: 8 });
  }
  // 内侧青蓝导光条（虚线段）
  for (let i = 0; i < 20; i++) {
    const px = -6.15 + i * 0.65;
    bBox(glow, '#63e0d9', px, 0.048, -4.555, 0.36, 0.012, 0.034, { bright: 0.95 });
    bBox(glow, '#63e0d9', px, 0.048, 4.555, 0.36, 0.012, 0.034, { bright: 0.95 });
  }
  for (let i = 0; i < 13; i++) {
    const pz = -3.9 + i * 0.65;
    bBox(glow, '#63e0d9', -6.555, 0.048, pz, 0.034, 0.012, 0.36, { bright: 0.95 });
    bBox(glow, '#63e0d9', 6.555, 0.048, pz, 0.034, 0.012, 0.36, { bright: 0.95 });
  }
  // 角落橙色小灯
  for (const [px, pz] of [[-6.55, -4.5], [6.55, -4.5], [-6.55, 4.5], [6.55, 4.5]]) {
    bBox(glow, '#ffb35c', px, 0.052, pz, 0.10, 0.02, 0.10);
  }

  // 贴地光池（很轻的 additive 光晕，给地砖一点暖/冷层次）
  const poolDefs = [
    [4.0, 0.0, 2.7, 0xffb45c, 0.15],   // 总装台
    [6.3, 0.45, 2.5, 0xffb45c, 0.12],  // 出货闸
    [-2.0, 1.0, 2.0, 0xff9b4c, 0.085], // 电弧炉 (4,5)
    [1.0, 1.0, 2.0, 0xff9b4c, 0.085],  // 电弧炉 (7,5)
    [-6.0, -3.0, 1.9, 0x6fe8e4, 0.10], // 采冰井 (0,1)
    [3.0, 4.0, 1.9, 0x6fe8e4, 0.085],  // 采冰井 (9,8)
    [5.0, 2.0, 1.8, 0x8ff3f5, 0.08],   // 冷媒站
    [-6.0, 0.0, 1.7, 0x6fe8e4, 0.055], // 冰晶矿点 (0,4)
  ];
  for (const [px, pz, s, col, op] of poolDefs) {
    const pm = new THREE.PlaneGeometry(s, s);
    pm.rotateX(-Math.PI / 2);
    const pool = new THREE.Mesh(pm, new THREE.MeshBasicMaterial({
      map: env.TEX.glow, color: col, transparent: true, opacity: op, depthWrite: false,
      blending: THREE.AdditiveBlending, toneMapped: false, fog: false,
    }));
    pool.position.set(px, 0.024, pz);
    pool.renderOrder = 2;
    group.add(pool);
  }

  const paintMesh = paint.build(env.MAT.paint, { cast: false, receive: true, cull: true, name: 'deck-paint' });
  const metalMesh = metal.build(env.MAT.metal, { cast: true, receive: true, cull: true, name: 'deck-metal' });
  const glowMesh = glow.build(env.MAT.glow, { cull: true, name: 'deck-glow' });
  group.add(paintMesh, metalMesh, glowMesh);
  return group;
}

// 矿点装饰：中心区（装采集器后隐藏）+ 四角矿脉（始终露出）
function buildNodes(env) {
  const group = new THREE.Group();
  group.name = 'nodes';
  const rimPaint = new Batch(), rimGlow = new Batch();
  const centers = new Map();
  const rnd = makeRng(7788);
  const iceCols = ['#86e9ea', '#a9f6f2', '#58c4cc', '#6fd8dd'];
  const sandCols = ['#c8643a', '#dd8752', '#98452a', '#e39b63'];
  const gasCols = ['#ffe28a', '#ffd267', '#f3b84a', '#fff0b5'];

  for (const n of LAYOUT.nodes) {
    const k = keyOf(n.x, n.y);
    const cx = wx(n.x), cz = wz(n.y);
    const cg = new THREE.Group();
    cg.name = `node-${k}`;
    const p = new Batch(), g = new Batch();
    const primary = n.kind === 'ice' ? iceCols : n.kind === 'sand' ? sandCols : gasCols;

    // 地面矿斑 + 微光环
    if (n.kind === 'ice') {
      bCyl(p, '#2a6b78', cx, 0.012, cz, 0.37, 0.40, 0.02, { seg: 14 });
      bCyl(p, '#3c8893', cx, 0.02, cz, 0.25, 0.30, 0.012, { seg: 12 });
      bTor(g, '#8ff0ea', cx, 0.03, cz, 0.385, 0.012, { rx: Math.PI / 2, ts: 26, rs: 4, bright: 0.85 });
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * TAU + rnd() * 0.5;
        const dx = Math.cos(a) * 0.21, dz = Math.sin(a) * 0.21;
        const h = 0.18 + rnd() * 0.34;
        bOcta(p, iceCols[i % 4], cx + dx, 0.03 + h * 0.5, cz + dz, 0.075 + rnd() * 0.045, { sx: 1, sy: h / 0.16, sz: 1, rx: (rnd() - 0.5) * 0.35, ry: rnd() * TAU, rz: (rnd() - 0.5) * 0.3 });
        if (i < 3) bOcta(g, '#b5fbf6', cx + dx * 0.8, 0.06 + h * 0.45, cz + dz * 0.8, 0.032, { sy: 1.7 });
      }
      // 中心冰晶
      bOcta(p, '#a9f6f2', cx, 0.24, cz, 0.10, { sy: 2.4, ry: 0.4 });
      bOcta(p, '#7fe0e4', cx - 0.08, 0.16, cz + 0.05, 0.07, { sy: 2.1, rz: 0.35 });
      bOcta(g, '#d8fffb', cx, 0.36, cz, 0.04, { sy: 1.8 });
      // 裂纹冷光
      for (let i = 0; i < 4; i++) {
        const a = rnd() * TAU;
        bBox(g, '#6bdad8', cx + Math.cos(a) * 0.18, 0.026, cz + Math.sin(a) * 0.18, 0.26, 0.006, 0.018, { ry: a, bright: 0.8 });
      }
    } else if (n.kind === 'sand') {
      bCyl(p, '#4c3b2b', cx, 0.012, cz, 0.37, 0.40, 0.02, { seg: 14 });
      bCyl(p, '#6d4a2f', cx, 0.022, cz, 0.28, 0.33, 0.018, { seg: 12 });
      bTor(g, '#ff9c55', cx, 0.03, cz, 0.385, 0.010, { rx: Math.PI / 2, ts: 26, rs: 4, bright: 0.55 });
      // 矿堆
      for (let i = 0; i < 9; i++) {
        const a = rnd() * TAU, d = Math.sqrt(rnd()) * 0.24;
        const r = 0.07 + rnd() * 0.10;
        bDodec(p, sandCols[Math.floor(rnd() * 4)], cx + Math.cos(a) * d, 0.02 + r * 0.48, cz + Math.sin(a) * d, r, { sx: 1.15, sy: 0.62 + rnd() * 0.25, sz: 1, ry: rnd() * TAU });
      }
      // 磁选拱：小马蹄磁铁
      bTor(p, '#c95132', cx + 0.02, 0.19, cz - 0.06, 0.12, 0.034, { arc: Math.PI, rz: 0, rx: 0.12, ts: 14, rs: 6 });
      bBox(p, '#e8e2d0', cx - 0.10, 0.14, cz - 0.06, 0.07, 0.10, 0.07);
      bBox(p, '#e8e2d0', cx + 0.14, 0.14, cz - 0.06, 0.07, 0.10, 0.07);
      bSph(g, '#ffb35c', cx - 0.10, 0.085, cz + 0.02, 0.022);
      bSph(g, '#ffb35c', cx + 0.14, 0.085, cz + 0.02, 0.022);
      // 散粒
      for (let i = 0; i < 5; i++) {
        bDodec(g, '#ffb066', cx + (rnd() - 0.5) * 0.5, 0.035, cz + (rnd() - 0.5) * 0.5, 0.024, { sy: 0.8 });
      }
    } else {
      bCyl(p, '#383522', cx, 0.012, cz, 0.37, 0.40, 0.02, { seg: 14 });
      bCyl(p, '#55502b', cx, 0.02, cz, 0.25, 0.30, 0.014, { seg: 12 });
      bTor(g, '#ffe188', cx, 0.03, cz, 0.385, 0.011, { rx: Math.PI / 2, ts: 26, rs: 4, bright: 0.8 });
      // 气嘴
      bCyl(p, '#c59a54', cx, 0.10, cz, 0.055, 0.075, 0.16, { seg: 10 });
      bTor(p, '#f2c14e', cx, 0.16, cz, 0.062, 0.018, { rx: Math.PI / 2, ts: 12, rs: 4 });
      bSph(g, '#fff4c8', cx, 0.20, cz, 0.05, { ws: 8, hs: 6 });
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU + rnd() * 0.4;
        const dx = Math.cos(a) * (0.2 + rnd() * 0.08), dz = Math.sin(a) * (0.2 + rnd() * 0.08);
        const h = 0.12 + rnd() * 0.28;
        bOcta(p, gasCols[i % 4], cx + dx, 0.03 + h * 0.5, cz + dz, 0.055 + rnd() * 0.03, { sy: h / 0.12, ry: rnd() * TAU, rx: (rnd() - 0.5) * 0.3 });
      }
      for (let i = 0; i < 4; i++) {
        bSph(g, '#ffe9a8', cx + (rnd() - 0.5) * 0.36, 0.12 + rnd() * 0.20, cz + (rnd() - 0.5) * 0.36, 0.018 + rnd() * 0.012);
      }
    }
    if (!p.empty) cg.add(p.build(env.MAT.paint, { cast: true, receive: true, cull: true, name: 'node-center' }));
    if (!g.empty) cg.add(g.build(env.MAT.glow, { cull: true, name: 'node-center-glow' }));

    // 冷/暖 halo
    const haloCol = n.kind === 'ice' ? 0x6fe6e0 : n.kind === 'sand' ? 0xff9d55 : 0xffdd8a;
    const haloMat = new THREE.SpriteMaterial({ map: env.TEX.glow, color: haloCol, transparent: true, opacity: n.kind === 'sand' ? 0.16 : 0.24, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false });
    const halo = new THREE.Sprite(haloMat);
    halo.position.set(cx, n.kind === 'gas' ? 0.34 : 0.24, cz);
    halo.scale.setScalar(n.kind === 'gas' ? 1.5 : 1.15);
    cg.add(halo);
    cg.userData.halo = halo;

    group.add(cg);
    centers.set(k, cg);

    // —— 四角矿脉（始终露出）——
    const corners = [[-0.415, -0.415], [0.415, -0.415], [0.415, 0.415], [-0.415, 0.415]];
    for (let i = 0; i < 4; i++) {
      const [ox, oz] = corners[i];
      const px = cx + ox * (0.94 + rnd() * 0.05), pz = cz + oz * (0.94 + rnd() * 0.05);
      if (n.kind === 'ice') {
        for (let j = 0; j < 2; j++) {
          const h = 0.12 + rnd() * 0.20;
          bOcta(rimPaint, iceCols[Math.floor(rnd() * 4)], px + (rnd() - 0.5) * 0.11, 0.02 + h * 0.5, pz + (rnd() - 0.5) * 0.11, 0.045 + rnd() * 0.03, { sy: h / 0.09, rx: (rnd() - 0.5) * 0.5, rz: (rnd() - 0.5) * 0.5, ry: rnd() * TAU });
        }
        if (i === 0) bOcta(rimGlow, '#b5fbf6', px, 0.14, pz, 0.024, { sy: 1.8 });
      } else if (n.kind === 'sand') {
        const r = 0.07 + rnd() * 0.05;
        bDodec(rimPaint, sandCols[Math.floor(rnd() * 4)], px, 0.02 + r * 0.45, pz, r, { sx: 1.15, sy: 0.55, sz: 1, ry: rnd() * TAU });
        if (i === 2) bDodec(rimPaint, sandCols[1], px + 0.06, 0.05, pz - 0.05, 0.05, { sy: 0.6 });
        if (i === 3) bCyl(rimGlow, '#ffb066', px, 0.09, pz, 0.022, 0.022, 0.035, { seg: 6 });
      } else {
        for (let j = 0; j < 2; j++) {
          const h = 0.10 + rnd() * 0.16;
          bOcta(rimPaint, gasCols[Math.floor(rnd() * 4)], px + (rnd() - 0.5) * 0.1, 0.02 + h * 0.5, pz + (rnd() - 0.5) * 0.1, 0.04 + rnd() * 0.024, { sy: h / 0.08, ry: rnd() * TAU });
        }
        if (i === 1) bSph(rimGlow, '#fff0b5', px, 0.13, pz, 0.026, { ws: 6, hs: 4 });
      }
    }
  }

  const rimPaintMesh = rimPaint.build(env.MAT.paint, { cast: true, receive: true, cull: true, name: 'node-rim-paint' });
  const rimGlowMesh = rimGlow.build(env.MAT.glow, { cull: true, name: 'node-rim-glow' });
  group.add(rimPaintMesh, rimGlowMesh);
  return { group, centers };
}

// ---------------------------------------------------------------------------
// 出货闸（(12,4) + 东侧外挑货运平台 + 吊臂 + 木箱 + 标牌 + 小锡的旧变压器）
// ---------------------------------------------------------------------------
// 拾取盒（世界坐标；与主结构对应，保守取形，避免遮住邻格语义）
const DOCK_PICK_BOXES = [
  // [minX, minY, minZ, maxX, maxY, maxZ]
  [5.50, 0.0, -0.50, 6.50, 0.12, 0.50],     // 闸口地台
  [5.54, 0.0, 0.08, 5.80, 1.34, 0.32],      // 西柱
  [6.20, 0.0, 0.08, 6.50, 1.34, 0.32],      // 东柱
  [5.50, 1.28, 0.06, 6.50, 1.92, 0.46],     // 横梁 + 标牌
  [5.72, 0.0, -0.40, 6.28, 0.66, 0.02],     // 升降台 + 货箱
  [6.62, 0.0, -0.66, 8.02, 0.10, 0.64],     // 外挑平台
  [6.66, 0.0, -0.58, 7.30, 0.92, 0.22],     // 木箱堆
  [7.30, 0.0, -0.42, 7.86, 2.10, 0.42],     // 吊臂塔架
];

function buildDock(env) {
  const group = new THREE.Group();
  group.name = 'dock';
  const paint = new Batch();
  const metal = new Batch();
  const glow = new Batch();
  const rnd = makeRng(6001);

  // —— 外挑货运平台 ——
  bBox(metal, '#17373b', 7.33, -0.02, -0.02, 1.36, 0.12, 1.30);
  bBox(paint, '#274a4c', 7.33, 0.03, -0.02, 1.30, 0.04, 1.24);
  for (let i = 0; i < 5; i++) bBox(paint, '#1d3f42', 6.86 + i * 0.24, 0.052, -0.02, 0.045, 0.016, 1.18);
  // 平台斜撑
  for (const zz of [-0.42, 0.42]) {
    bBox(metal, '#2a5053', 7.5, -0.26, zz, 0.10, 0.10, 1.2, { rz: 0.0 });
    bCyl(metal, '#2b5558', 7.35, -0.26, zz * 0.55, 0.05, 0.05, 1.0, { seg: 8, rz: 0.9 });
    bCyl(metal, '#2b5558', 7.80, -0.26, zz * 0.55, 0.05, 0.05, 1.0, { seg: 8, rz: -0.9 });
  }
  // 护栏（南侧）
  for (const px of [6.86, 7.42, 7.94]) {
    bCyl(metal, '#f0a14a', px, 0.20, 0.58, 0.026, 0.032, 0.36, { seg: 8 });
    bSph(metal, '#f7e7c3', px, 0.40, 0.58, 0.042, { ws: 8, hs: 6 });
  }
  bCyl(metal, '#f0a14a', 7.4, 0.34, 0.58, 0.024, 0.024, 1.14, { seg: 8, rz: Math.PI / 2 });
  bCyl(metal, '#f0a14a', 7.4, 0.20, 0.58, 0.02, 0.02, 1.14, { seg: 8, rz: Math.PI / 2 });
  addHazardPlane(group, env, 1.26, 0.16, 7.33, 0.058, 0.54);
  addHazardPlane(group, env, 1.26, 0.16, 7.33, 0.058, -0.58);

  // —— 出货闸门楼（(12,4)）——
  for (const sx of [-1, 1]) {
    const px = 6.0 + sx * 0.34;
    // 搪瓷白柱
    bBox(paint, '#efe5cf', px, 0.66, 0.20, 0.25, 1.22, 0.22);
    bBox(paint, '#ff8a3d', px, 0.13, 0.20, 0.27, 0.18, 0.24);
    bBox(paint, '#2b6c70', px, 1.15, 0.20, 0.27, 0.10, 0.24);
    // 圆顶帽
    bCyl(paint, '#ffeccd', px, 1.30, 0.20, 0.13, 0.13, 0.10, { seg: 12, rx: Math.PI / 2 });
    bSph(glow, '#ffb35c', px, 1.255, 0.33, 0.045, { ws: 8, hs: 6 });
    // 柱身铆钉 + 青蓝窗条
    for (let i = 0; i < 4; i++) bSph(metal, '#a98f5e', px + sx * 0.10, 0.30 + i * 0.22, 0.32, 0.022, { ws: 6, hs: 4 });
    bBox(glow, '#8ef3ec', px - 0.07, 0.72, 0.315, 0.045, 0.34, 0.014, { bright: 0.9 });
    // 柱脚警示
    bBox(paint, '#172528', px, 0.05, 0.325, 0.05, 0.05, 0.012);
  }
  // 门楣横梁
  bBox(paint, '#efe5cf', 6.0, 1.37, 0.20, 0.98, 0.16, 0.22);
  bBox(paint, '#ff8a3d', 5.58, 1.37, 0.20, 0.09, 0.18, 0.24);
  bBox(paint, '#ff8a3d', 6.42, 1.37, 0.20, 0.09, 0.18, 0.24);
  bCyl(paint, '#fff3da', 6.0, 1.46, 0.20, 0.075, 0.075, 0.95, { seg: 10, rz: Math.PI / 2 });
  // 门楣星章
  const starGeo = makeStarGeo(0.105, 0.042, 0.02);
  paint.add(starGeo, '#ffb35c', { x: 5.80, y: 1.38, z: 0.32 });
  const starGeo2 = makeStarGeo(0.105, 0.042, 0.02);
  paint.add(starGeo2, '#ffb35c', { x: 6.20, y: 1.38, z: 0.32 });

  // 门内吊装平台（升降台）
  bBox(metal, '#1c3a3e', 6.0, 0.16, -0.16, 0.68, 0.10, 0.56);
  bBox(paint, '#33595a', 6.0, 0.22, -0.16, 0.60, 0.04, 0.48);
  addHazardPlane(group, env, 0.62, 0.10, 6.0, 0.242, 0.07);
  addHazardPlane(group, env, 0.62, 0.10, 6.0, 0.242, -0.39);
  for (const [px, pz] of [[5.72, -0.40], [6.28, -0.40], [5.72, 0.07], [6.28, 0.07]]) {
    bCyl(metal, '#b9a77f', px, 0.30, pz, 0.026, 0.03, 0.18, { seg: 6 });
  }
  // 台上升降剪叉
  bBox(metal, '#8f9f98', 6.0, 0.30, -0.16, 0.44, 0.035, 0.04, { rz: 0.5 });
  bBox(metal, '#8f9f98', 6.0, 0.30, -0.16, 0.44, 0.035, 0.04, { rz: -0.5 });

  // 台上一只木箱
  const crateA = { x: 6.0, y: 0.38, z: -0.16, s: 0.34, rot: 0.10 };
  addCrate(paint, metal, glow, crateA, 'wood');

  // —— 外挑平台木箱堆 ——
  addCrate(paint, metal, glow, { x: 6.86, y: 0.24, z: -0.28, s: 0.42, rot: 0.06 }, 'wood');
  addCrate(paint, metal, glow, { x: 7.20, y: 0.22, z: 0.24, s: 0.36, rot: -0.18 }, 'teal');
  addCrate(paint, metal, glow, { x: 6.92, y: 0.60, z: -0.24, s: 0.34, rot: -0.14 }, 'cream');
  addCrate(paint, metal, glow, { x: 7.21, y: 0.53, z: 0.22, s: 0.27, rot: 0.3 }, 'wood');
  addCrate(paint, metal, glow, { x: 7.24, y: 0.78, z: 0.20, s: 0.25, rot: -0.1 }, 'orange');

  // —— 吊臂塔架（右侧）——
  for (const zz of [-0.34, 0.34]) {
    bBox(metal, '#e0913c', 7.56, 1.02, zz, 0.13, 1.98, 0.13);
    bCyl(metal, '#2a5053', 7.74, 1.02, zz, 0.035, 0.035, 1.9, { seg: 6 });
  }
  // 斜撑
  bBox(metal, '#2a5053', 7.56, 0.55, 0, 0.07, 0.07, 0.7, { rx: 0.85 });
  bBox(metal, '#2a5053', 7.56, 1.35, 0, 0.07, 0.07, 0.7, { rx: -0.85 });
  bBox(metal, '#2a5053', 7.56, 0.85, 0, 0.06, 0.06, 0.78);
  // 顶梁 & 斜拉臂
  bBox(metal, '#e0913c', 7.30, 2.02, 0, 0.82, 0.11, 0.14);
  bBox(metal, '#e0913c', 7.72, 2.02, 0, 0.18, 0.16, 0.5);
  bBox(metal, '#e0913c', 6.98, 1.96, 0, 0.5, 0.075, 0.10, { rz: 0.16 });
  // 缆绳 + 吊钩 + 吊箱
  bCyl(metal, '#c7b586', 6.90, 1.71, 0.0, 0.014, 0.014, 0.48, { seg: 5 });
  bBox(metal, '#b98948', 6.90, 1.43, 0.0, 0.12, 0.13, 0.12);
  bTor(metal, '#d8b06a', 6.90, 1.32, 0.0, 0.05, 0.018, { ts: 10, rs: 4, arc: Math.PI * 1.3, rz: 0.9 });
  addCrate(paint, metal, glow, { x: 6.90, y: 1.10, z: 0.0, s: 0.30, rot: 0.16, hanging: true }, 'cream');
  // 塔顶警示灯
  bSph(glow, '#ffb35c', 7.56, 2.14, 0, 0.055, { ws: 8, hs: 6 });
  bCyl(metal, '#2a5053', 7.56, 2.10, 0, 0.03, 0.045, 0.12, { seg: 6 });

  // 外挑平台前沿小青灯
  bBox(glow, '#8ef3ec', 7.97, 0.075, 0.0, 0.025, 0.025, 0.72, { bright: 0.9 });

  // —— 标牌（动态 canvas）——
  const signGroup = new THREE.Group();
  signGroup.position.set(6.0, 1.67, 0.265);
  signGroup.rotation.y = -0.27;
  const signFrame = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.36, 0.055), env.MAT.signFrame);
  signFrame.position.z = -0.028;
  signFrame.castShadow = true;
  signGroup.add(signFrame);
  const signMat = new THREE.MeshBasicMaterial({ map: env.TEX.sign, transparent: true, alphaTest: 0.08, toneMapped: false, fog: false });
  const signMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.98, 0.306), signMat);
  signMesh.position.z = 0.012;
  signGroup.add(signMesh);
  // 连接件
  bBox(metal, '#b9a77f', 5.82, 1.48, 0.24, 0.05, 0.14, 0.05);
  bBox(metal, '#b9a77f', 6.18, 1.48, 0.24, 0.05, 0.14, 0.05);
  // 标牌上方的小信号灯座
  bBox(metal, '#2a5053', 6.0, 1.885, 0.20, 0.12, 0.08, 0.10);
  bSph(glow, '#ffcf7a', 6.0, 1.95, 0.20, 0.055, { ws: 10, hs: 8 });

  // —— 出口地面导光箭头（闸口前） ——
  for (let i = 0; i < 2; i++) {
    const ax = 5.70 + i * 0.20;
    for (const [dx, dz] of [[0, 0.09], [0.07, 0], [0, -0.09]]) {
      bBox(glow, '#ffcf8a', ax + Math.abs(dz) * 1.2, 0.02, 0.40 + dz + 0.1, 0.045, 0.01, 0.12, { ry: dz > 0 ? 0.7 : dz < 0 ? -0.7 : 0, bright: 0.8 });
    }
  }

  const paintMesh = paint.build(env.MAT.paint, { cast: true, receive: true, cull: true, name: 'dock-paint' });
  const metalMesh = metal.build(env.MAT.metal, { cast: true, receive: true, cull: true, name: 'dock-metal' });
  const glowMesh = glow.build(env.MAT.glow, { cull: true, name: 'dock-glow' });
  group.add(paintMesh, metalMesh, glowMesh, signGroup);

  // —— 灯晕 ——
  const haloDefs = [
    [6.0, 1.72, 0.42, 2.3, 0xffb35c, 0.20, 'sign'],
    [6.0, 1.96, 0.25, 0.95, 0xffd08a, 0.55, 'beacon'],
    [6.0, 0.35, -0.16, 2.6, 0xff9d55, 0.14, 'bay'],
    [7.0, 1.86, 0.1, 1.6, 0xffb35c, 0.16, 'crane'],
    [7.96, 0.15, 0.0, 1.6, 0x65e2dc, 0.14, 'edge'],
  ];
  const sprites = {};
  for (const [x, y, z, s, col, op, nm] of haloDefs) {
    const m = new THREE.SpriteMaterial({ map: env.TEX.glow, color: col, transparent: true, opacity: op, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false });
    const sp = new THREE.Sprite(m);
    sp.position.set(x, y, z);
    sp.scale.set(s, s, 1);
    sp.userData.baseOpacity = op;
    sp.userData.baseScale = s;
    group.add(sp);
    sprites[nm] = sp;
  }

  return {
    group,
    signGroup, signMat, signMesh, sprites,
    redraw(total, core) { drawDockSign(env.TEX.signCtx, total, core); env.TEX.sign.needsUpdate = true; },
    update(t, flash) {
      const f = clamp(flash, 0, 1);
      // 标牌在出货瞬间更亮
      signMat.color.setRGB(1 + f * 0.35, 1 + f * 0.28, 1 + f * 0.12);
      const sig = sprites.sign; if (sig) {
        sig.material.opacity = sig.userData.baseOpacity * (1 + f * 0.9);
        const s = sig.userData.baseScale * (1 + f * 0.1);
        sig.scale.set(s, s, 1);
      }
      const b = sprites.beacon; if (b) {
        const p = 0.55 + 0.25 * Math.sin(t * 2.2);
        b.material.opacity = 0.34 + p * 0.28 + f * 0.5;
        const s = b.userData.baseScale * (1 + 0.08 * Math.sin(t * 2.2) + f * 0.4);
        b.scale.set(s, s, 1);
      }
      const bay = sprites.bay; if (bay) bay.material.opacity = bay.userData.baseOpacity * (1 + f * 0.8);
      const edge = sprites.edge; if (edge) edge.material.opacity = edge.userData.baseOpacity * (0.8 + 0.2 * Math.sin(t * 1.7));
    },
  };
}

// 木箱 / 钢箱：带包角、条纹、星章
function addCrate(paint, metal, glow, { x, y, z, s, rot = 0, hanging = false }, style = 'wood') {
  const cols = style === 'wood' ? ['#c18b52', '#d3a266', '#8f6436', '#b57d46']
    : style === 'teal' ? ['#2b666a', '#377c80', '#1e4c50', '#4a9698']
      : style === 'cream' ? ['#e8ddc2', '#d7c9a8', '#bfb18e', '#f1e8d2']
        : ['#e08a45', '#f2a35e', '#b9652c', '#ffbb78'];
  const base = cols[0];
  // 箱体
  bBox(paint, base, x, y + s * 0.42, z, s, s * 0.84, s, { ry: rot });
  // 箱盖
  bBox(paint, cols[1], x, y + s * 0.88, z, s * 1.04, s * 0.10, s * 1.04, { ry: rot });
  // 横向条带
  for (const yy of [0.24, 0.64]) bBox(paint, cols[2], x, y + s * yy, z, s * 1.02, s * 0.07, s * 1.02, { ry: rot });
  // 竖条
  bBox(paint, cols[2], x, y + s * 0.44, z, s * 0.10, s * 0.86, s * 1.02, { ry: rot });
  // 包角
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const c = Math.cos(rot), sn = Math.sin(rot);
    const lx = sx * s * 0.44, lz = sz * s * 0.44;
    bBox(metal, '#c9b483', x + lx * c + lz * sn, y + s * 0.42, z - lx * sn + lz * c, s * 0.11, s * 0.88, s * 0.11, { ry: rot });
  }
  // 橙星章（正面 +Z 面）
  const c = Math.cos(rot), sn = Math.sin(rot);
  const fx = x + sn * (s * 0.515), fz = z + c * (s * 0.515);
  paint.add(makeStarGeo(s * 0.14, s * 0.055, 0.012), style === 'orange' ? '#3a2b1c' : '#ff8a3d', { x: fx, y, z: fz });
  // 发光缝（顶部小灯带）
  bBox(glow, style === 'teal' ? '#8ef3ec' : '#ffd08a', x, y + s * 0.955, z, s * 0.45, 0.012, s * 0.12, { ry: rot, bright: 0.8 });
  if (hanging) {
    // 吊箱四角吊绳
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      bBox(metal, '#c7b586', x + sx * s * 0.4, y + s * 0.99 + 0.02, z + sz * s * 0.4, 0.016, 0.08, 0.016);
    }
  }
}

// ---------------------------------------------------------------------------
// 小锡：旧变压器上的磁绒猫（白底银灰虎斑、焊锡尾尖，呼吸 + 尾尖微动，旁边暖灯）
// 放在 (12,4) 货闸东南侧的平台外挂架上；不参与拾取。
// ---------------------------------------------------------------------------
function buildCat(env) {
  const group = new THREE.Group();
  group.name = 'xiaoxi';
  const HX = 7.02, HY = 0.34, HZ = 1.38; // 挂架顶面中心

  // 挂架 & 旧变压器
  const shelf = new Batch();
  const shelfGlow = new Batch();
  bBox(shelf, '#21464a', HX, HY - 0.045, HZ, 0.70, 0.075, 0.42);
  bBox(shelf, '#2f5a5d', HX, HY - 0.003, HZ, 0.62, 0.012, 0.34);
  for (const sx of [-1, 1]) {
    bBox(shelf, '#17363a', HX + sx * 0.29, HY - 0.16, HZ - 0.16, 0.065, 0.28, 0.065, { rx: 0.5 });
    bBox(shelf, '#17363a', HX + sx * 0.29, HY - 0.16, HZ + 0.16, 0.065, 0.28, 0.065, { rx: -0.5 });
  }
  // 变压器箱体（旧青绿 + 散热片 + 瓷瓶）
  bBox(shelf, '#1d3f43', HX - 0.02, HY + 0.14, HZ, 0.34, 0.27, 0.25);
  for (let i = 0; i < 4; i++) bBox(shelf, '#2e5a5d', HX - 0.15 + i * 0.09, HY + 0.13, HZ + 0.135, 0.035, 0.20, 0.02);
  bBox(shelf, '#d7b26c', HX - 0.02, HY + 0.20, HZ - 0.13, 0.20, 0.08, 0.02);
  bCyl(shelf, '#e8dcc0', HX - 0.13, HY + 0.33, HZ - 0.07, 0.03, 0.04, 0.10, { seg: 7 });
  bCyl(shelf, '#e8dcc0', HX + 0.10, HY + 0.33, HZ - 0.08, 0.03, 0.04, 0.10, { seg: 7 });
  bTor(shelf, '#c59a54', HX - 0.13, HY + 0.37, HZ - 0.07, 0.036, 0.012, { rx: Math.PI / 2, ts: 10, rs: 4 });
  bSph(shelf, '#ffcf8a', HX - 0.13, HY + 0.40, HZ - 0.07, 0.022, { ws: 6, hs: 4 });
  // 小暖灯（灯柱 + 罩 + 灯泡）
  bCyl(shelf, '#c9b483', HX + 0.27, HY + 0.14, HZ - 0.14, 0.022, 0.03, 0.30, { seg: 7 });
  bCone(shelf, '#2e5a5d', HX + 0.27, HY + 0.305, HZ - 0.14, 0.07, 0.07, { seg: 10, open: true });
  bSph(shelfGlow, '#ffe4b0', HX + 0.27, HY + 0.265, HZ - 0.14, 0.045, { ws: 10, hs: 8 });
  // 暖气管（拉到平台边）
  bCyl(shelf, '#a06f3d', HX + 0.41, HY - 0.10, HZ - 0.05, 0.035, 0.035, 0.42, { seg: 7, rx: Math.PI / 2 });
  bCyl(shelf, '#a06f3d', HX + 0.41, HY - 0.17, HZ - 0.24, 0.035, 0.035, 0.24, { seg: 7, rx: 0.6 });
  const shelfMesh = shelf.build(env.MAT.paint, { cast: true, receive: true, cull: true, name: 'cat-shelf' });
  const shelfGlowMesh = shelfGlow.build(env.MAT.glow, { cull: true, name: 'cat-lamp' });
  group.add(shelfMesh, shelfGlowMesh);

  // 暖灯 halo
  const lampHalo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: env.TEX.glow, color: 0xffc47a, transparent: true, opacity: 0.42, depthWrite: false,
    blending: THREE.AdditiveBlending, toneMapped: false, fog: false,
  }));
  lampHalo.position.set(HX + 0.27, HY + 0.27, HZ - 0.14);
  lampHalo.scale.set(0.85, 0.85, 1);
  group.add(lampHalo);

  // —— 小锡本体（蜷成一团）——
  const cat = new THREE.Group();
  cat.position.set(HX - 0.02, HY + 0.275, HZ + 0.01);
  cat.rotation.y = -0.34;
  cat.scale.setScalar(1.18);

  const body = new THREE.Group(); // 呼吸缩放用
  cat.add(body);
  const cp = new Batch();  // 白底 / 耳内 / 眼
  const cm = new Batch();  // 银灰虎斑
  const cg = new Batch();  // 尾尖焊锡 & 小亮光
  const white = '#f6f1e4';
  const silver = '#8a989c';
  const silverDark = '#6e7d81';

  // 身体（蜷起的椭圆）
  bSph(cp, white, 0.00, 0.075, 0.00, 0.105, { sx: 1.38, sy: 0.74, sz: 1.02, ws: 14, hs: 10 });
  // 后背虎斑（几道弧条）
  for (let i = 0; i < 5; i++) {
    bSph(cm, silver, -0.10 + i * 0.052, 0.149, -0.005, 0.040, { sx: 0.55, sy: 0.46, sz: 1.42, ws: 8, hs: 6 });
  }
  bSph(cm, silver, 0.10, 0.107, 0.092, 0.035, { sx: 0.86, sy: 0.5, sz: 0.5, ws: 8, hs: 5 });
  bSph(cm, silverDark, -0.01, 0.104, 0.10, 0.042, { sx: 1.25, sy: 0.46, sz: 0.46, ws: 8, hs: 5 });
  bSph(cm, silverDark, 0.075, 0.115, 0.035, 0.045, { sx: 0.7, sy: 0.45, sz: 1.0 });
  // 头（靠前）
  bSph(cp, white, -0.135, 0.098, 0.082, 0.074, { sx: 1.04, sy: 0.94, sz: 0.96, ws: 14, hs: 10 });
  // 耳朵
  for (const [ex, ez, er] of [[-0.172, 0.052, -0.32], [-0.105, 0.052, 0.32]]) {
    bCone(cp, white, ex, 0.172, ez + 0.035, 0.029, 0.052, { seg: 6, rz: er });
    bCone(cp, '#e4b3a2', ex, 0.170, ez + 0.041, 0.016, 0.033, { seg: 5, rz: er });
  }
  // 额头虎斑
  bBox(cm, silver, -0.138, 0.151, 0.105, 0.014, 0.012, 0.055, { ry: 0.2 });
  bBox(cm, silver, -0.158, 0.142, 0.11, 0.012, 0.012, 0.045, { ry: 0.6 });
  bBox(cm, silver, -0.118, 0.142, 0.11, 0.012, 0.012, 0.045, { ry: -0.6 });
  // 闭眼（两条小弧线）+ 小鼻头
  bBox(cp, '#3a3a38', -0.161, 0.101, 0.152, 0.028, 0.0045, 0.006, { rz: 0.16 });
  bBox(cp, '#3a3a38', -0.109, 0.101, 0.152, 0.028, 0.0045, 0.006, { rz: -0.16 });
  bSph(cp, '#e7a79b', -0.135, 0.082, 0.158, 0.012, { sx: 1.2, sy: 0.75, sz: 0.8, ws: 6, hs: 4 });
  // 前爪（收在脸边）
  bSph(cp, white, -0.185, 0.036, 0.12, 0.032, { sx: 1.2, sy: 0.66, sz: 1.05, ws: 8, hs: 6 });
  bSph(cp, white, -0.105, 0.03, 0.155, 0.028, { sx: 1.15, sy: 0.62, sz: 1.1, ws: 8, hs: 6 });
  // 后腿卷边
  bSph(cp, white, 0.115, 0.045, 0.07, 0.055, { sx: 0.9, sy: 0.68, sz: 1.0, ws: 10, hs: 6 });
  bSph(cm, silver, 0.13, 0.07, 0.081, 0.032, { sx: 0.8, sy: 0.5, sz: 1.0, ws: 8, hs: 5 });

  const bodyMesh = cp.build(env.MAT.cat, { cast: true, receive: true, cull: true, name: 'cat-body' });
  const stripeMesh = cm.build(env.MAT.cat, { cast: false, receive: true, cull: true, name: 'cat-stripes' });
  body.add(bodyMesh, stripeMesh);

  // 尾巴：从身后绕到前面，尾尖是亮焊锡色
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0.10, 0.055, -0.06);
  cat.add(tailPivot);
  const tCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.0, 0.0, 0.0),
    new THREE.Vector3(0.10, 0.012, -0.052),
    new THREE.Vector3(0.162, 0.015, 0.018),
    new THREE.Vector3(0.164, 0.018, 0.10),
    new THREE.Vector3(0.10, 0.022, 0.158),
    new THREE.Vector3(0.015, 0.026, 0.172),
  ]);
  const tailGeo = new THREE.TubeGeometry(tCurve, 20, 0.022, 6, false);
  const tailMesh = new THREE.Mesh(tailGeo, env.MAT.catPlain);
  tailMesh.castShadow = true;
  tailPivot.add(tailMesh);
  // 尾尖（焊锡）：亮银色小段 + 一点高光
  const tipPivot = new THREE.Group();
  tipPivot.position.set(0.015, 0.026, 0.172);
  tailPivot.add(tipPivot);
  const tipBatch = new Batch();
  bSph(tipBatch, '#f1e9d2', 0.0, 0.0, 0.0, 0.034, { sx: 1.0, sy: 0.9, sz: 1.25, ws: 8, hs: 6 });
  bSph(cg, '#fff6dc', 0.008, 0.02, 0.03, 0.018, { ws: 6, hs: 4 });
  const tipMesh = tipBatch.build(env.MAT.catTin, { cast: true, cull: true, name: 'cat-tail-tip' });
  tipPivot.add(tipMesh);
  // 尾根虎斑
  const tailStripe = new Batch();
  bSph(tailStripe, silver, 0.095, 0.008, -0.045, 0.027, { sx: 1.0, sy: 1.0, sz: 1.0, ws: 8, hs: 5 });
  bSph(tailStripe, silver, 0.158, 0.012, 0.07, 0.026, { sx: 1.0, sy: 1.0, sz: 1.0, ws: 8, hs: 5 });
  const tailStripeMesh = tailStripe.build(env.MAT.cat, { cast: false, cull: true, name: 'cat-tail-stripe' });
  tailPivot.add(tailStripeMesh);
  const tailGlow = cg.build(env.MAT.glow, { cull: true, name: 'cat-tin-glow' });
  cat.add(tailGlow);

  // 小锡身上的微弱暖色轮廓光晕（很小，不抢戏）
  const catHalo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: env.TEX.glow, color: 0xffd9a6, transparent: true, opacity: 0.16, depthWrite: false,
    blending: THREE.AdditiveBlending, toneMapped: false, fog: false,
  }));
  catHalo.position.set(-0.11, 0.11, 0.06);
  catHalo.scale.set(0.46, 0.46, 1);
  cat.add(catHalo);
  group.add(cat);

  return {
    group, cat, body, tailPivot, tipPivot, lampHalo, catHalo,
    update(t, reduced) {
      const sp = reduced ? 0.5 : 1;
      // 呼吸
      const br = Math.sin(t * 1.55 * sp);
      body.scale.y = 1 + 0.028 * br;
      body.scale.x = 1 + 0.010 * br;
      // 尾尖轻摆
      tailPivot.rotation.y = Math.sin(t * 0.82 * sp + 0.4) * 0.20;
      tailPivot.rotation.z = Math.sin(t * 0.61 * sp) * 0.06;
      tipPivot.rotation.x = Math.sin(t * 1.05 * sp + 1.2) * 0.16;
      // 偶发耳朵级小抖（用高频低幅）
      cat.position.y = HY + 0.275 + 0.002 * Math.sin(t * 1.55 * sp);
      lampHalo.material.opacity = 0.36 + 0.07 * Math.sin(t * 2.4 * sp);
      catHalo.material.opacity = 0.13 + 0.05 * (0.5 + 0.5 * Math.sin(t * 1.9 * sp));
    },
  };
}

// ---------------------------------------------------------------------------
// 9 种设备：程序化低多边形 + 搪瓷 / 黄铜 / 玻璃 / 自发光
// 每个 builder 返回 { group, height, tick(t, dt, m) }；m = { state, active, p, out }
// state: 'run' | 'wait' | 'blocked'；p = machine.progress；out = machine.out.count
// ---------------------------------------------------------------------------
function glowSprite(env, color, x, y, z, size, opacity, name = '') {
  const mat = new THREE.SpriteMaterial({
    map: env.TEX.glow, color, transparent: true, opacity, depthWrite: false,
    blending: THREE.AdditiveBlending, toneMapped: false, fog: false,
  });
  const sp = new THREE.Sprite(mat);
  sp.position.set(x, y, z);
  sp.scale.set(size, size, 1);
  sp.userData.baseOpacity = opacity;
  sp.userData.baseScale = size;
  sp.userData.baseColor = color;
  sp.name = name;
  return sp;
}

function makeNeedle(env, x, y, z, len = 0.075) {
  const geo = new THREE.BoxGeometry(0.013, len, 0.008);
  geo.translate(0, len * 0.42, 0);
  const m = new THREE.Mesh(geo, env.MAT.needle);
  m.position.set(x, y, z);
  m.rotation.z = -0.7;
  return m;
}

function addGauge(paint, metal, x, y, z, r = 0.062) {
  bCyl(paint, '#f2e8d2', x, y, z, r, r, 0.03, { rx: Math.PI / 2, seg: 14 });
  bTor(metal, '#b9a77f', x, y, z + 0.018, r * 0.86, 0.012, { ts: 16, rs: 4 });
  bSph(metal, '#c59a54', x, y, z + 0.022, r * 0.16, { ws: 6, hs: 4 });
  // 刻度小点
  for (let i = 0; i < 5; i++) {
    const a = Math.PI * 0.82 + (i / 4) * Math.PI * 1.36;
    bBox(paint, '#4a4a42', x + Math.cos(a) * r * 0.68, y + Math.sin(a) * r * 0.68, z + 0.019, 0.008, 0.008, 0.005);
  }
}

function makeStripeBar(paint, x, y, z, w, h, d, n = 6, colA = '#e6b23f', colB = '#172528', ry = 0) {
  for (let i = 0; i < n; i++) {
    bBox(paint, i % 2 ? colB : colA, x - w / 2 + (i + 0.5) * (w / n), y, z, w / n, h, d, { ry });
  }
}

function basePlinth(paint, metal, glow, accent = '#7ce8e1') {
  // 八边形深钢底座 + 黄铜压圈
  bCyl(paint, '#15363a', 0, 0.055, 0, 0.445, 0.46, 0.11, { seg: 8, ry: Math.PI / 8 });
  bCyl(metal, '#8d9c96', 0, 0.102, 0, 0.395, 0.405, 0.02, { seg: 8, ry: Math.PI / 8 });
  bCyl(paint, '#1b3e42', 0, 0.122, 0, 0.365, 0.375, 0.022, { seg: 8, ry: Math.PI / 8 });
  // 前方黄黑警示条
  for (let i = 0; i < 6; i++) {
    bBox(paint, i % 2 ? '#142427' : '#dfaa3a', -0.225 + i * 0.075, 0.062, 0.437, 0.075, 0.040, 0.022);
  }
  // 四角螺栓
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    bCyl(metal, '#c3b58f', sx * 0.345, 0.112, sz * 0.345, 0.027, 0.031, 0.024, { seg: 6 });
  }
  // 出料指示灯槽
  bBox(paint, '#0a1e22', 0, 0.116, 0.352, 0.29, 0.022, 0.08);
  bBox(metal, '#5d7a78', 0, 0.128, 0.388, 0.30, 0.012, 0.014);
  // 前脚小格栅
  for (const sx of [-1, 1]) bBox(paint, '#0e2a2e', sx * 0.335, 0.085, 0.385, 0.075, 0.03, 0.05);
  // 左前一点发光记号
  bBox(glow, accent, -0.24, 0.117, 0.332, 0.055, 0.012, 0.022, { bright: 0.9 });
}

// 1) 采冰井 —— 圆筒井口 + 青色玻璃罩 + 旋转刮冰盘 + 冰晶
function buildIcewell(env) {
  const group = new THREE.Group();
  const paint = new Batch(), metal = new Batch(), glass = new Batch(), glow = new Batch();
  basePlinth(paint, metal, glow, '#8ef3ec');

  // 井筒
  bCyl(paint, '#276a72', 0, 0.31, 0, 0.335, 0.36, 0.38, { seg: 16 });
  bCyl(paint, '#efe5cf', 0, 0.49, 0, 0.355, 0.355, 0.075, { seg: 16 });
  bCyl(metal, '#b9a77f', 0, 0.532, 0, 0.30, 0.30, 0.022, { seg: 16 });
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    bSph(metal, '#d8c9a6', Math.cos(a) * 0.352, 0.49, Math.sin(a) * 0.352, 0.022, { ws: 6, hs: 4 });
  }
  bCyl(paint, '#0c2327', 0, 0.545, 0, 0.27, 0.27, 0.03, { seg: 18 });
  // 青色玻璃罩
  glass.add(new THREE.SphereGeometry(0.265, 20, 10, 0, TAU, 0, Math.PI / 2), '#7fe9ea', { x: 0, y: 0.535, z: 0, sy: 0.86, bright: 0.92 });
  // 罩边发光圈
  bTor(glow, '#8ff6ef', 0, 0.545, 0, 0.262, 0.012, { rx: Math.PI / 2, ts: 24, rs: 4, bright: 1.0 });

  // 刮冰盘（旋转）
  const spin = new THREE.Group();
  spin.position.set(0, 0.62, 0);
  const sb = new Batch(), sg = new Batch();
  bTor(sb, '#efe5cf', 0, 0, 0, 0.17, 0.020, { rx: Math.PI / 2, ts: 20, rs: 5 });
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU;
    bBox(sb, '#d9d2bd', Math.cos(a) * 0.095, 0, Math.sin(a) * 0.095, 0.16, 0.032, 0.052, { ry: -a });
    bBox(sb, '#ff9b5c', Math.cos(a) * 0.165, 0.005, Math.sin(a) * 0.165, 0.05, 0.04, 0.05, { ry: -a });
    bOcta(sg, '#b7fbf5', Math.cos(a + 0.6) * 0.115, 0.055, Math.sin(a + 0.6) * 0.115, 0.042, { sy: 1.7, ry: a });
  }
  bCyl(sb, '#ffb35c', 0, 0.02, 0, 0.048, 0.062, 0.10, { seg: 8 });
  bSph(sg, '#e8fffb', 0, 0.09, 0, 0.04, { ws: 8, hs: 6 });
  spin.add(sb.build(env.MAT.paint, { cast: true, cull: true, name: 'icewell-spin' }));
  spin.add(sg.build(env.MAT.glow, { cull: true, name: 'icewell-spin-glow' }));
  group.add(spin);

  // 侧边导管 + 小冷阀
  bCyl(paint, '#cdbf9f', -0.29, 0.60, -0.06, 0.032, 0.042, 0.30, { seg: 8, rz: 0.34 });
  bCyl(paint, '#cdbf9f', -0.36, 0.74, -0.06, 0.032, 0.032, 0.16, { seg: 8, rz: Math.PI / 2 });
  bSph(metal, '#c59a54', -0.36, 0.74, -0.06, 0.048, { ws: 8, hs: 6 });
  bSph(glow, '#a8fff7', -0.445, 0.74, -0.06, 0.026, { ws: 6, hs: 4 });
  bTor(metal, '#d8b06a', 0.30, 0.34, 0.26, 0.06, 0.016, { ts: 12, rs: 4, rx: 0.4, rz: 0.5 });

  // 压力表 + 指针
  addGauge(paint, metal, 0.16, 0.345, 0.315, 0.062);
  const needle = makeNeedle(env, 0.16, 0.345, 0.334, 0.07);
  group.add(needle);
  // 小铭牌星章
  paint.add(makeStarGeo(0.055, 0.024, 0.012), '#ffd08a', { x: -0.15, y: 0.33, z: 0.33 });

  const halo = glowSprite(env, 0x74e9e4, 0, 0.76, 0.02, 1.25, 0.30);
  group.add(halo);

  group.add(paint.build(env.MAT.paint, { cast: true, receive: true, cull: true, name: 'icewell-paint' }));
  group.add(metal.build(env.MAT.metal, { cast: true, receive: true, cull: true, name: 'icewell-metal' }));
  group.add(glass.build(env.MAT.glass, { cull: true, name: 'icewell-glass' }));
  group.add(glow.build(env.MAT.glow, { cull: true, name: 'icewell-glow' }));

  return {
    group, height: 0.95,
    tick(t, dt, m) {
      const run = m.state === 'run';
      spin.rotation.y += dt * (0.35 + (run ? 1.9 : 0.25) + m.p * 0.9);
      needle.rotation.z = -1.0 + m.p * 1.8 + (run ? 0.08 * Math.sin(t * 2.3) : 0);
      halo.material.color.setHex(m.state === 'blocked' ? 0xffa05a : 0x74e9e4);
      halo.material.opacity = (run ? 0.28 : m.state === 'blocked' ? 0.16 : 0.18) + 0.07 * Math.sin(t * 2.5);
      halo.scale.setScalar(1.2 + 0.12 * Math.sin(t * 2.5));
    },
  };
}

// 2) 选砂井 —— 锈橙漏斗 + 磁选滚筒 + 马蹄磁铁
function buildSandwell(env) {
  const group = new THREE.Group();
  const paint = new Batch(), metal = new Batch(), glow = new Batch();
  basePlinth(paint, metal, glow, '#ffb36b');

  // 支撑脚
  for (const [lx, lz, rzz, rxx] of [[-0.25, 0, 0.18, 0], [0.25, 0, -0.18, 0], [0, -0.24, 0, -0.18], [0, 0.20, 0, 0.14]]) {
    bBox(metal, '#33565a', lx, 0.30, lz, 0.055, 0.38, 0.055, { rz: rzz, rx: rxx });
  }
  // 锈橙漏斗（上宽下窄）
  bCyl(paint, '#c05a32', 0, 0.40, -0.06, 0.35, 0.15, 0.34, { seg: 16 });
  bTor(paint, '#efe5cf', 0, 0.575, -0.06, 0.345, 0.028, { rx: Math.PI / 2, ts: 22, rs: 5 });
  bCyl(paint, '#3a211a', 0, 0.578, -0.06, 0.30, 0.30, 0.014, { seg: 16 });
  // 矿砂料面
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU + i * 0.4;
    bDodec(paint, i % 2 ? '#e3a066' : '#d17c46', Math.cos(a) * 0.13, 0.592 + (i % 3) * 0.012, -0.06 + Math.sin(a) * 0.13, 0.065, { sy: 0.58, ry: a });
  }
  bDodec(glow, '#ffb066', 0.05, 0.62, 0.0, 0.035, { sy: 0.6 });
  // 漏斗腰箍
  bCyl(metal, '#b9a77f', 0, 0.42, -0.06, 0.255, 0.265, 0.03, { seg: 16, open: true });
  // 料斗下溜槽
  bBox(metal, '#2d4a4d', 0, 0.515, 0.09, 0.20, 0.045, 0.24, { rx: 0.6 });

  // 磁选滚筒（旋转；轴沿 X）
  const drum = new THREE.Group();
  drum.position.set(0, 0.635, 0.215);
  const db = new Batch(), dg = new Batch();
  bCyl(db, '#435d60', 0, 0, 0, 0.135, 0.135, 0.46, { seg: 14, rz: Math.PI / 2 });
  for (const bx of [-0.185, 0.185]) bCyl(db, '#c59a54', bx, 0, 0, 0.145, 0.145, 0.045, { seg: 14, rz: Math.PI / 2 });
  // 磁极条（随滚筒转）
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU;
    bBox(db, '#e9dfc8', 0, Math.cos(a) * 0.137, Math.sin(a) * 0.137, 0.36, 0.03, 0.04);
    bBox(db, '#ff9b5c', 0, Math.cos(a + 0.4) * 0.137, Math.sin(a + 0.4) * 0.137, 0.12, 0.022, 0.022);
  }
  bCyl(dg, '#ffb36b', 0, 0, 0, 0.03, 0.03, 0.5, { seg: 8, rz: Math.PI / 2 });
  drum.add(db.build(env.MAT.paint, { cast: true, cull: true, name: 'sandwell-drum' }));
  drum.add(dg.build(env.MAT.glow, { cull: true, name: 'sandwell-drum-glow' }));
  group.add(drum);
  // 滚筒轴 + 奶油色侧支架
  bCyl(metal, '#c9b483', 0, 0.635, 0.215, 0.03, 0.03, 0.72, { seg: 8, rz: Math.PI / 2 });
  for (const sx of [-1, 1]) {
    bBox(paint, '#efe5cf', sx * 0.315, 0.56, 0.205, 0.07, 0.50, 0.20);
    bCyl(paint, '#efe5cf', sx * 0.315, 0.80, 0.205, 0.045, 0.07, 0.10, { seg: 8 });
    bSph(metal, '#ffb35c', sx * 0.315, 0.815, 0.205, 0.045, { ws: 8, hs: 6 });
  }
  // 前挡板（出料侧）
  bBox(metal, '#2c4a4d', 0.24, 0.36, 0.30, 0.14, 0.22, 0.12);
  for (let i = 0; i < 3; i++) bDodec(paint, i % 2 ? '#e3a066' : '#c8643a', 0.23 + i * 0.02, 0.49 + i * 0.012, 0.29, 0.045, { sy: 0.6 });

  // 马蹄磁铁徽记（正前方）
  bTor(paint, '#efe5cf', -0.22, 0.40, 0.33, 0.085, 0.026, { arc: Math.PI, ry: 0, rz: 0, ts: 16, rs: 5, rx: 0.0 });
  bBox(paint, '#ff9b5c', -0.305, 0.355, 0.33, 0.05, 0.11, 0.052);
  bBox(paint, '#ff9b5c', -0.135, 0.355, 0.33, 0.05, 0.11, 0.052);
  paint.add(makeStarGeo(0.05, 0.022, 0.012), '#ffb35c', { x: 0.02, y: 0.24, z: 0.352 });

  // 压力表 + 指针
  addGauge(paint, metal, -0.10, 0.27, 0.345, 0.058);
  const needle = makeNeedle(env, -0.10, 0.27, 0.364, 0.066);
  group.add(needle);

  const halo = glowSprite(env, 0xffa25c, 0, 0.64, 0.26, 1.35, 0.26);
  group.add(halo);

  group.add(paint.build(env.MAT.paint, { cast: true, receive: true, cull: true, name: 'sandwell-paint' }));
  group.add(metal.build(env.MAT.metal, { cast: true, receive: true, cull: true, name: 'sandwell-metal' }));
  group.add(glow.build(env.MAT.glow, { cull: true, name: 'sandwell-glow' }));

  return {
    group, height: 0.95,
    tick(t, dt, m) {
      const run = m.state === 'run';
      drum.rotation.x += dt * (0.6 + (run ? 3.2 : 0.2) + m.p * 1.4);
      needle.rotation.z = -0.9 + m.p * 1.7 + (run ? 0.06 * Math.sin(t * 2.1) : 0);
      halo.material.color.setHex(m.state === 'blocked' ? 0xff7a4a : 0xffa25c);
      halo.material.opacity = (run ? 0.22 : 0.12) + 0.06 * Math.sin(t * 2.8 + 0.6) + (m.state === 'blocked' ? 0.12 * (0.5 + 0.5 * Math.sin(t * 6)) : 0);
      halo.scale.setScalar(1.3 + 0.10 * Math.sin(t * 2.4));
    },
  };
}

// 3) 集气塔 —— 细塔 + 金色玻璃球 + 气瓶 + 风向袋
function buildGaswell(env) {
  const group = new THREE.Group();
  const paint = new Batch(), metal = new Batch(), glass = new Batch(), glow = new Batch();
  basePlinth(paint, metal, glow, '#ffe188');

  // 四脚细塔（底部外张 → 顶部收拢）
  for (const [bx, bz] of [[0.25, 0], [-0.25, 0], [0, 0.25], [0, -0.25]]) {
    const tx = bx * 0.28, tz = bz * 0.28;
    const mx = (bx + tx) / 2, mz = (bz + tz) / 2;
    const tilt = Math.atan2(Math.abs(bx - tx), 0.74);
    bCyl(paint, '#efe5cf', mx, 0.50, mz, 0.028, 0.038, 0.78, { seg: 6, rz: bx ? (bx > 0 ? tilt : -tilt) : 0, rx: bz ? (bz > 0 ? -tilt : tilt) : 0 });
  }
  // 横撑
  for (const yy of [0.36, 0.62]) {
    const rr = yy < 0.5 ? 0.185 : 0.11;
    for (const s of [-1, 1]) {
      bBox(metal, '#2e5a5d', 0, yy, s * rr, rr * 2, 0.03, 0.03);
      bBox(metal, '#2e5a5d', s * rr, yy, 0, 0.03, 0.03, rr * 2);
    }
  }
  // 塔顶承台
  bCyl(paint, '#efe5cf', 0, 0.905, 0, 0.14, 0.17, 0.07, { seg: 12 });
  bTor(metal, '#c59a54', 0, 0.94, 0, 0.135, 0.022, { rx: Math.PI / 2, ts: 18, rs: 4 });
  // 金色玻璃球
  glass.add(new THREE.SphereGeometry(0.17, 18, 12), '#ffe188', { x: 0, y: 1.08, z: 0, bright: 1.0 });
  // 球内亮芯
  bSph(glow, '#fff3bf', 0, 1.08, 0, 0.085, { ws: 12, hs: 8 });
  bSph(glow, '#ffffff', 0, 1.09, 0, 0.038, { ws: 8, hs: 6 });
  // 赤道铜箍 + 顶针
  bTor(metal, '#c59a54', 0, 1.08, 0, 0.172, 0.014, { rx: Math.PI / 2, ts: 22, rs: 4 });
  bCyl(metal, '#c59a54', 0, 1.285, 0, 0.018, 0.03, 0.22, { seg: 6 });
  bSph(glow, '#ffe9a8', 0, 1.405, 0, 0.032, { ws: 8, hs: 6 });
  // 球托小爪
  for (let i = 0; i < 4; i++) {
    const a = i / 4 * TAU + Math.PI / 4;
    bBox(metal, '#b9a77f', Math.cos(a) * 0.125, 0.985, Math.sin(a) * 0.125, 0.03, 0.09, 0.03, { rx: Math.sin(a) * 0.5, rz: -Math.cos(a) * 0.5 });
  }

  // 气瓶（3 只）
  const bottles = [[-0.26, 0.20, 0.22], [0.24, 0.20, 0.25], [0.30, 0.20, 0.0]];
  for (let i = 0; i < bottles.length; i++) {
    const [bx, by, bz] = bottles[i];
    bCyl(paint, i === 1 ? '#efe5cf' : '#d9cfb6', bx, by + 0.16, bz, 0.06, 0.07, 0.28, { seg: 10 });
    bSph(paint, '#e8dcc0', bx, by + 0.30, bz, 0.06, { ws: 10, hs: 5, thetaLength: Math.PI / 2 });
    bCyl(metal, '#ffcf6a', bx, by + 0.10, bz, 0.073, 0.074, 0.035, { seg: 10 });
    bCyl(metal, '#c59a54', bx, by + 0.34, bz, 0.022, 0.03, 0.05, { seg: 6 });
    bSph(glow, '#ffe9a8', bx, by + 0.36, bz, 0.018, { ws: 6, hs: 4 });
  }
  // 连接管
  bCyl(metal, '#b9a77f', -0.20, 0.25, 0.22, 0.02, 0.02, 0.22, { seg: 6, rz: 1.15 });
  bCyl(metal, '#b9a77f', 0.20, 0.25, 0.25, 0.02, 0.02, 0.20, { seg: 6, rz: -1.05 });

  // 风向袋（动）
  const sockPivot = new THREE.Group();
  sockPivot.position.set(0.27, 0.86, -0.14);
  const sb = new Batch();
  bCyl(metal, '#c9b483', 0, 0.02, 0, 0.02, 0.028, 0.62, { seg: 6 });
  bCyl(metal, '#c9b483', 0.07, 0.34, 0, 0.016, 0.016, 0.16, { seg: 5, rz: Math.PI / 2 });
  bSph(metal, '#c59a54', 0.02, 0.34, 0, 0.03, { ws: 6, hs: 4 });
  sockPivot.add(sb.build(env.MAT.metal, { cast: true, cull: true, name: 'gaswell-sock-pole' }));
  const sock = new THREE.Group();
  sock.position.set(0.08, 0.34, 0);
  const scb = new Batch();
  bCone(scb, '#ff9b5c', 0.075, 0, 0, 0.075, 0.15, { seg: 10, rz: -Math.PI / 2, open: true });
  bCone(scb, '#efe5cf', 0.20, 0, 0, 0.045, 0.13, { seg: 10, rz: -Math.PI / 2, open: true });
  bTor(scb, '#efe5cf', 0.005, 0, 0, 0.075, 0.012, { ts: 14, rs: 4 });
  sock.add(scb.build(env.MAT.paint, { cast: true, cull: true, name: 'gaswell-sock' }));
  sockPivot.add(sock);
  group.add(sockPivot);

  // 小仪表
  addGauge(paint, metal, -0.03, 0.72, 0.145, 0.052);

  const halo = glowSprite(env, 0xffe188, 0.02, 1.10, 0.02, 1.65, 0.36);
  group.add(halo);
  const haloTop = glowSprite(env, 0xfff0b5, 0, 1.40, 0, 0.6, 0.4);
  group.add(haloTop);

  group.add(paint.build(env.MAT.paint, { cast: true, receive: true, cull: true, name: 'gaswell-paint' }));
  group.add(metal.build(env.MAT.metal, { cast: true, receive: true, cull: true, name: 'gaswell-metal' }));
  group.add(glass.build(env.MAT.glass, { cull: true, name: 'gaswell-glass' }));
  group.add(glow.build(env.MAT.glow, { cull: true, name: 'gaswell-glow' }));

  return {
    group, height: 1.45,
    tick(t, dt, m) {
      const run = m.state === 'run';
      sock.rotation.y = Math.sin(t * 0.95 + 0.6) * 0.35 + 0.25;
      sock.rotation.z = Math.sin(t * 1.7) * 0.10;
      sock.scale.y = 0.86 + 0.14 * Math.sin(t * 2.3);
      halo.material.color.setHex(m.state === 'blocked' ? 0xffa05a : 0xffe188);
      halo.material.opacity = (run ? 0.34 : 0.18) + 0.07 * Math.sin(t * 2.2) + (m.state === 'blocked' ? 0.10 * (0.5 + 0.5 * Math.sin(t * 5)) : 0);
      halo.scale.setScalar(1.6 + 0.15 * Math.sin(t * 2.2));
      haloTop.material.opacity = 0.28 + 0.22 * Math.sin(t * 1.9);
    },
  };
}

// 4) 裂解塔 —— 高玻璃泡柱 + 侧罐 + 气泡 + 青绿光柱
function buildCracker(env) {
  const group = new THREE.Group();
  const paint = new Batch(), metal = new Batch(), glass = new Batch(), glow = new Batch();
  basePlinth(paint, metal, glow, '#69e6d3');

  // 后侧反应罐
  bCyl(paint, '#276a6e', -0.13, 0.37, -0.14, 0.20, 0.21, 0.44, { seg: 14 });
  bSph(paint, '#efe5cf', -0.13, 0.59, -0.14, 0.20, { ws: 14, hs: 6, thetaLength: Math.PI / 2 });
  bCyl(metal, '#b9a77f', -0.13, 0.23, -0.14, 0.215, 0.22, 0.04, { seg: 14 });
  bCyl(metal, '#b9a77f', -0.13, 0.50, -0.14, 0.212, 0.212, 0.03, { seg: 14 });
  for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; bSph(metal, '#d8c9a6', -0.13 + Math.cos(a) * 0.21, 0.37, -0.14 + Math.sin(a) * 0.21, 0.018, { ws: 6, hs: 4 }); }
  // 侧罐
  bCyl(paint, '#d9cfb6', -0.30, 0.335, 0.10, 0.09, 0.09, 0.28, { seg: 10 });
  bSph(paint, '#efe5cf', -0.30, 0.475, 0.10, 0.09, { ws: 10, hs: 5, thetaLength: Math.PI / 2 });
  bCyl(metal, '#69e6d3', -0.30, 0.40, 0.10, 0.094, 0.094, 0.035, { seg: 10 });

  // 主玻璃柱（塔心）
  const CX = 0.115, CZ = 0.135;
  bCyl(metal, '#b9a77f', CX, 0.17, CZ, 0.13, 0.145, 0.08, { seg: 14 });
  glass.add(new THREE.CylinderGeometry(0.108, 0.108, 0.84, 16, 1, false), '#63e6d5', { x: CX, y: 0.62, z: CZ, bright: 0.9 });
  bCyl(paint, '#efe5cf', CX, 1.06, CZ, 0.135, 0.12, 0.075, { seg: 14 });
  bCyl(metal, '#c59a54', CX, 1.105, CZ, 0.055, 0.075, 0.045, { seg: 10 });
  bTor(metal, '#c59a54', CX, 1.00, CZ, 0.115, 0.018, { rx: Math.PI / 2, ts: 20, rs: 4 });
  // 顶部导管 → 后罐
  bCyl(paint, '#cdbf9f', -0.03, 1.07, -0.02, 0.028, 0.032, 0.28, { seg: 7, rz: Math.PI / 2 - 0.35, ry: 0.6 });
  bSph(metal, '#c59a54', -0.03, 1.07, -0.02, 0.045, { ws: 8, hs: 6 });

  // 动态液柱（青绿 emissive）
  const liqMat = new THREE.MeshBasicMaterial({ color: 0x52f0cf, transparent: true, opacity: 0.88, toneMapped: false, fog: false });
  const liqGeo = new THREE.CylinderGeometry(0.070, 0.078, 1, 14);
  const liquid = new THREE.Mesh(liqGeo, liqMat);
  liquid.position.set(CX, 0.3, CZ);
  liquid.scale.y = 0.3;
  group.add(liquid);
  // 外发光柱
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0x5af5d8, transparent: true, opacity: 0.12, toneMapped: false, fog: false,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.125, 0.86, 16, 1, true), beamMat);
  beam.position.set(CX, 0.62, CZ);
  group.add(beam);

  // 气泡（6 个）
  const bubbles = [];
  const bubGeo = new THREE.SphereGeometry(1, 8, 6);
  const bubMat = new THREE.MeshBasicMaterial({ color: 0xd9fff6, transparent: true, opacity: 0.92, toneMapped: false, fog: false });
  for (let i = 0; i < 6; i++) {
    const b = new THREE.Mesh(bubGeo, bubMat);
    const s = 0.017 + (i % 3) * 0.008;
    b.scale.setScalar(s);
    group.add(b);
    bubbles.push({ mesh: b, ph: i / 6 + (i % 2) * 0.12, off: ((i * 37) % 10) / 10 - 0.5, sp: 0.55 + (i % 3) * 0.16 });
  }

  // 压力表 + 指针 + 阀轮
  addGauge(paint, metal, -0.10, 0.47, 0.055, 0.062);
  const needle = makeNeedle(env, -0.10, 0.47, 0.075, 0.068);
  group.add(needle);
  bTor(metal, '#ff9b5c', 0.32, 0.30, 0.22, 0.062, 0.016, { ts: 14, rs: 4 });
  bBox(metal, '#ff9b5c', 0.32, 0.30, 0.22, 0.11, 0.016, 0.016);
  bBox(metal, '#ff9b5c', 0.32, 0.30, 0.22, 0.016, 0.11, 0.016);
  bCyl(metal, '#b9a77f', 0.32, 0.30, 0.20, 0.025, 0.025, 0.10, { seg: 6, rx: Math.PI / 2 });

  const halo = glowSprite(env, 0x63f0d8, 0.02, 0.92, 0.16, 1.35, 0.24);
  group.add(halo);
  const haloLow = glowSprite(env, 0x63f0d8, 0.1, 0.35, 0.18, 0.9, 0.2);
  group.add(haloLow);

  group.add(paint.build(env.MAT.paint, { cast: true, receive: true, cull: true, name: 'cracker-paint' }));
  group.add(metal.build(env.MAT.metal, { cast: true, receive: true, cull: true, name: 'cracker-metal' }));
  group.add(glass.build(env.MAT.glass, { cull: true, name: 'cracker-glass' }));
  group.add(glow.build(env.MAT.glow, { cull: true, name: 'cracker-glow' }));

  return {
    group, height: 1.15,
    tick(t, dt, m) {
      const run = m.state === 'run';
      const p = clamp(m.p, 0, 1);
      const frac = m.state === 'blocked' ? 0.9 : (0.22 + 0.72 * p);
      const h = 0.16 + 0.70 * frac;
      liquid.scale.y = h;
      liquid.position.y = 0.2 + h / 2;
      liquid.material.opacity = run ? 0.86 : 0.55;
      liqMat.color.setHex(m.state === 'blocked' ? 0xffcf7a : 0x52f0cf);
      beamMat.opacity = (run ? 0.10 + 0.18 * p : 0.05) + 0.04 * Math.sin(t * 3.1);
      beam.scale.x = beam.scale.z = 1 + 0.06 * Math.sin(t * 2.2);
      for (let i = 0; i < bubbles.length; i++) {
        const b = bubbles[i];
        const sp = (run ? 1 : 0.25) * b.sp;
        const ph = fract(t * sp * 0.46 + b.ph);
        const topY = 0.22 + h;
        b.mesh.position.set(CX + b.off * 0.055 + Math.sin(t * 2 + i * 1.7) * 0.012, 0.25 + ph * Math.max(0.05, h - 0.06), CZ + Math.cos(t * 1.7 + i) * 0.02);
        const s = 0.015 + (i % 3) * 0.007;
        b.mesh.scale.setScalar(s * (0.7 + 0.5 * Math.sin(Math.PI * ph)));
        b.mesh.visible = ph < 0.93;
        b.mesh.material.opacity = 0.92;
      }
      needle.rotation.z = -0.95 + p * 1.9;
      halo.material.color.setHex(m.state === 'blocked' ? 0xffa05a : 0x63f0d8);
      halo.material.opacity = (run ? 0.26 : 0.12) + 0.07 * Math.sin(t * 2.7);
      haloLow.material.opacity = 0.12 + 0.16 * p + (run ? 0.05 : 0);
    },
  };
}

// 5) 电弧炉 —— 圆顶炉 + 电极 + 橙色炉门缝 + 烟囱
function buildArc(env) {
  const group = new THREE.Group();
  const paint = new Batch(), metal = new Batch(), glass = new Batch(), glow = new Batch();
  basePlinth(paint, metal, glow, '#ffb35c');

  // 炉体（奶油白搪瓷 + 青绿带 + 铆钉）
  bCyl(paint, '#eadfc6', 0, 0.315, 0, 0.335, 0.365, 0.42, { seg: 20 });
  bCyl(paint, '#245f63', 0, 0.175, 0, 0.37, 0.375, 0.07, { seg: 20 });
  bCyl(paint, '#c95132', 0, 0.125, 0, 0.375, 0.38, 0.045, { seg: 20 });
  bCyl(paint, '#245f63', 0, 0.49, 0, 0.34, 0.345, 0.06, { seg: 20 });
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * TAU;
    bSph(metal, '#b9a77f', Math.cos(a) * 0.342, 0.335, Math.sin(a) * 0.342, 0.023, { ws: 6, hs: 4 });
  }
  // 圆顶
  bSph(paint, '#e6d9be', 0, 0.52, 0, 0.34, { ws: 20, hs: 8, sy: 0.62, thetaLength: Math.PI / 2 });
  bTor(paint, '#245f63', 0, 0.52, 0, 0.335, 0.024, { rx: Math.PI / 2, ts: 24, rs: 5 });
  bCyl(metal, '#c59a54', 0, 0.72, 0, 0.075, 0.10, 0.05, { seg: 12 });
  // 烟囱
  bCyl(paint, '#cfc2a4', -0.13, 0.86, -0.11, 0.058, 0.08, 0.44, { seg: 10 });
  bCyl(paint, '#245f63', -0.13, 1.065, -0.11, 0.07, 0.072, 0.055, { seg: 10 });
  bCyl(metal, '#b9a77f', -0.13, 0.70, -0.11, 0.088, 0.095, 0.05, { seg: 10 });
  bCyl(glow, '#ffb35c', -0.13, 1.10, -0.11, 0.038, 0.038, 0.018, { seg: 8 });
  // 三根碳电极（斜插）
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + 0.5;
    const ex = Math.cos(a) * 0.17, ez = Math.sin(a) * 0.17;
    bCyl(paint, '#282f2e', ex, 0.94, ez - 0.03, 0.032, 0.042, 0.52, { seg: 7, rx: -ez * 0.55, rz: ex * 0.55 });
    bCyl(metal, '#c59a54', ex * 1.05, 1.17, ez * 1.05 - 0.03, 0.05, 0.05, 0.045, { seg: 8, rx: -ez * 0.55, rz: ex * 0.55 });
    bTor(metal, '#c59a54', ex * 0.9, 0.88, ez * 0.9 - 0.03, 0.055, 0.016, { rx: Math.PI / 2, ts: 12, rs: 4 });
  }
  // 电极间小弧光点
  bSph(glow, '#fff3cf', 0, 1.14, 0, 0.03, { ws: 8, hs: 6 });

  // 炉门（拱形黑框 + 动态橙光缝 + 栅条）
  bBox(paint, '#1c3437', 0, 0.30, 0.355, 0.30, 0.25, 0.05);
  bCyl(paint, '#1c3437', 0, 0.425, 0.355, 0.15, 0.15, 0.05, { seg: 16, rx: Math.PI / 2 });
  bTor(metal, '#c59a54', 0, 0.425, 0.382, 0.15, 0.018, { arc: Math.PI, ts: 18, rs: 4 });
  // 动态炉门光
  const doorMat = new THREE.MeshBasicMaterial({ color: 0xff9d4c, toneMapped: false, fog: false });
  const doorGlow = new THREE.Mesh(new THREE.PlaneGeometry(0.215, 0.215), doorMat);
  doorGlow.position.set(0, 0.325, 0.383);
  group.add(doorGlow);
  // 栅条（前景暗条，形成“门缝”）
  const bars = new Batch();
  for (const bx of [-0.05, 0.05]) bBox(bars, '#142a2d', bx, 0.325, 0.391, 0.022, 0.215, 0.01);
  bBox(bars, '#142a2d', 0, 0.385, 0.391, 0.21, 0.018, 0.01);
  bBox(bars, '#142a2d', 0, 0.265, 0.391, 0.21, 0.018, 0.01);
  group.add(bars.build(env.MAT.paint, { cast: false, cull: true, name: 'arc-door-bars' }));

  // 压力表 + 指针
  addGauge(paint, metal, -0.18, 0.49, 0.285, 0.06);
  const needle = makeNeedle(env, -0.18, 0.49, 0.31, 0.065);
  group.add(needle);
  // 侧面阀轮 + 进料管
  bCyl(paint, '#cdbf9f', 0.275, 0.33, 0.10, 0.036, 0.046, 0.34, { seg: 8, rz: 0.35 });
  bTor(metal, '#ff9b5c', 0.30, 0.25, 0.24, 0.06, 0.016, { ts: 14, rs: 4 });
  bBox(metal, '#ff9b5c', 0.30, 0.25, 0.24, 0.10, 0.016, 0.016);
  bBox(metal, '#ff9b5c', 0.30, 0.25, 0.24, 0.016, 0.10, 0.016);
  // 顶部星章
  paint.add(makeStarGeo(0.065, 0.028, 0.014), '#ffb35c', { x: 0.14, y: 0.56, z: 0.31, rx: -0.35 });
  // 炉脚小警示
  for (let i = 0; i < 5; i++) bBox(paint, i % 2 ? '#142427' : '#dfaa3a', -0.16 + i * 0.08, 0.15, 0.372, 0.08, 0.03, 0.02);
  bBox(glow, '#ff9b4c', 0, 0.018, 0.455, 0.30, 0.010, 0.085, { bright: 0.7 });

  const halo = glowSprite(env, 0xff9d4c, 0, 0.32, 0.5, 1.45, 0.32);
  group.add(halo);
  const haloTop = glowSprite(env, 0xffb35c, 0, 0.86, 0.0, 1.0, 0.18);
  group.add(haloTop);

  group.add(paint.build(env.MAT.paint, { cast: true, receive: true, cull: true, name: 'arc-paint' }));
  group.add(metal.build(env.MAT.metal, { cast: true, receive: true, cull: true, name: 'arc-metal' }));
  group.add(glow.build(env.MAT.glow, { cull: true, name: 'arc-glow' }));

  const tmpC = new THREE.Color();
  return {
    group, height: 1.25,
    tick(t, dt, m) {
      const run = m.state === 'run';
      const p = clamp(m.p, 0, 1);
      // 炉门呼吸式橙光：运行时随进度 + 细闪；待料低亮；堵料闪烁
      let l = run ? 0.55 + 0.45 * p + 0.08 * Math.sin(t * 9.0) * Math.sin(t * 3.3) : 0.2 + 0.04 * Math.sin(t * 1.8);
      if (m.state === 'blocked') l = 0.28 + 0.22 * (0.5 + 0.5 * Math.sin(t * 6.2));
      tmpC.setRGB(0.36 + 0.64 * l, 0.14 + 0.48 * l, 0.04 + 0.22 * l);
      doorMat.color.copy(tmpC);
      halo.material.color.setHex(m.state === 'blocked' ? 0xff7a45 : 0xff9d4c);
      halo.material.opacity = (run ? 0.28 + 0.18 * p : 0.12) + (m.state === 'blocked' ? 0.10 * (0.5 + 0.5 * Math.sin(t * 6.2)) : 0.05 * Math.sin(t * 5));
      halo.scale.setScalar(1.35 + 0.16 * l);
      haloTop.material.opacity = 0.10 + 0.14 * l;
      needle.rotation.z = -1.05 + p * 2.0 + (run ? 0.05 * Math.sin(t * 4.3) : 0);
    },
  };
}

// 6) 冲压台 —— 门型机架 + 可上下冲头 + 飞轮 + 黄黑警示条
function buildPress(env) {
  const group = new THREE.Group();
  const paint = new Batch(), metal = new Batch(), glow = new Batch();
  basePlinth(paint, metal, glow, '#ffcf8a');

  // 左右门柱
  for (const sx of [-1, 1]) {
    bBox(paint, '#efe5cf', sx * 0.30, 0.585, 0, 0.16, 0.93, 0.30);
    bBox(paint, '#245f63', sx * 0.30, 0.99, 0, 0.175, 0.09, 0.315);
    bBox(paint, '#245f63', sx * 0.30, 0.20, 0, 0.17, 0.06, 0.315);
    bCyl(paint, '#efe5cf', sx * 0.30, 1.055, 0, 0.10, 0.11, 0.10, { seg: 12, rx: Math.PI / 2 });
    // 内侧导轨
    bBox(metal, '#8d9c96', sx * 0.195, 0.60, 0.02, 0.032, 0.78, 0.065);
    bCyl(metal, '#c59a54', sx * 0.30, 0.13, 0.155, 0.03, 0.03, 0.02, { seg: 8, rx: Math.PI / 2 });
    // 柱身小铆钉
    for (let i = 0; i < 3; i++) bSph(metal, '#b9a77f', sx * 0.30 + (sx > 0 ? 0.06 : -0.06), 0.42 + i * 0.2, 0.152, 0.02, { ws: 6, hs: 4 });
    // 柱脚黄黑条
    for (let i = 0; i < 4; i++) bBox(paint, i % 2 ? '#172528' : '#dfaa3a', sx * 0.30 - 0.06 + i * 0.04, 0.155, 0.154, 0.04, 0.055, 0.015);
  }
  // 顶部横梁
  bBox(paint, '#efe5cf', 0, 1.12, 0, 0.86, 0.16, 0.36);
  bBox(paint, '#245f63', 0, 1.20, 0, 0.86, 0.035, 0.37);
  bBox(paint, '#ff8a3d', 0, 1.115, 0.182, 0.40, 0.05, 0.018);
  bCyl(paint, '#efe5cf', 0, 1.13, 0, 0.10, 0.10, 0.36, { seg: 12, rx: Math.PI / 2 });
  // 横梁星章
  paint.add(makeStarGeo(0.09, 0.038, 0.022), '#ffb35c', { x: 0, y: 1.12, z: 0.196 });
  // 顶部小信号灯
  bCyl(metal, '#c59a54', 0.34, 1.24, 0, 0.026, 0.034, 0.07, { seg: 6 });
  bSph(glow, '#ffcf8a', 0.34, 1.29, 0, 0.038, { ws: 8, hs: 6 });
  // 后挡板 + 导轨
  bBox(paint, '#1a4448', 0, 0.62, -0.155, 0.50, 0.62, 0.06);
  bBox(metal, '#7f938e', -0.115, 0.64, -0.095, 0.034, 0.74, 0.05);
  bBox(metal, '#7f938e', 0.115, 0.64, -0.095, 0.034, 0.74, 0.05);
  for (let i = 0; i < 3; i++) bBox(metal, '#2b5558', 0, 0.42 + i * 0.2, -0.155, 0.4, 0.03, 0.02);

  // 下模 / 砧座 + 压力壳坯
  bBox(metal, '#3a5658', 0, 0.165, 0.02, 0.44, 0.085, 0.34);
  bBox(paint, '#245f63', 0, 0.212, 0.02, 0.40, 0.035, 0.30);
  bBox(glow, '#ffb35c', 0, 0.235, 0.13, 0.20, 0.012, 0.03, { bright: 0.9 });
  bSph(paint, '#f5ead2', 0, 0.228, 0.02, 0.105, { ws: 14, hs: 6, thetaLength: Math.PI / 2, sy: 0.75 });
  bTor(paint, '#ff9b5c', 0, 0.232, 0.02, 0.103, 0.012, { rx: Math.PI / 2, ts: 16, rs: 4 });

  // 冲头（动态上下）
  const ram = new THREE.Group();
  ram.position.set(0, 0.82, 0);
  const rb = new Batch(), rm = new Batch(), rg = new Batch();
  bBox(rb, '#efe5cf', 0, 0.11, 0, 0.29, 0.055, 0.25);
  bBox(rm, '#aebbb6', 0, 0, 0, 0.26, 0.20, 0.22);
  bBox(rm, '#ff9b5c', 0, 0.02, 0.115, 0.20, 0.05, 0.016);
  bBox(rm, '#ff9b5c', 0, 0.02, -0.115, 0.20, 0.05, 0.016);
  bBox(rm, '#3a5658', 0, -0.125, 0, 0.22, 0.065, 0.20);
  bBox(rm, '#ffb35c', 0, -0.163, 0, 0.16, 0.018, 0.14);
  bCyl(rm, '#d7ded8', 0, 0.30, 0, 0.045, 0.045, 0.38, { seg: 10 });
  bCyl(rm, '#c59a54', 0, 0.14, 0, 0.062, 0.062, 0.03, { seg: 10 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) bSph(rg, '#fff3cf', sx * 0.10, -0.02, sz * 0.11, 0.014, { ws: 5, hs: 4 });
  bBox(rg, '#ffcf8a', 0, 0.085, 0.113, 0.15, 0.012, 0.008);
  ram.add(rb.build(env.MAT.paint, { cast: true, cull: true, name: 'press-ram-paint' }));
  ram.add(rm.build(env.MAT.metal, { cast: true, cull: true, name: 'press-ram-metal' }));
  ram.add(rg.build(env.MAT.glow, { cull: true, name: 'press-ram-glow' }));
  group.add(ram);

  // 飞轮（左侧，转轴 X）
  const wheel = new THREE.Group();
  wheel.position.set(-0.455, 0.80, -0.02);
  const wb = new Batch(), wg = new Batch();
  bCyl(wb, '#c59a54', 0, 0, 0, 0.165, 0.165, 0.07, { seg: 18, rz: Math.PI / 2 });
  bCyl(wb, '#8a6a36', 0, 0, 0, 0.105, 0.105, 0.10, { seg: 14, rz: Math.PI / 2 });
  for (let i = 0; i < 3; i++) {
    const a = i / 3 * TAU;
    bBox(wg, '#ffb35c', 0, Math.cos(a) * 0.115, Math.sin(a) * 0.115, 0.082, 0.035, 0.035, { rx: a });
  }
  bCyl(wg, '#fff0c8', 0, 0, 0, 0.038, 0.038, 0.085, { seg: 10, rz: Math.PI / 2 });
  wheel.add(wb.build(env.MAT.metal, { cast: true, cull: true, name: 'press-wheel' }));
  wheel.add(wg.build(env.MAT.glow, { cull: true, name: 'press-wheel-glow' }));
  group.add(wheel);
  bCyl(metal, '#7f938e', -0.40, 0.80, -0.02, 0.03, 0.03, 0.09, { seg: 8, rz: Math.PI / 2 });

  // 右侧管线 / 仪表
  bCyl(paint, '#cdbf9f', 0.415, 0.55, 0.0, 0.03, 0.038, 0.76, { seg: 7 });
  bCyl(paint, '#cdbf9f', 0.41, 0.93, 0.02, 0.03, 0.03, 0.14, { seg: 7, rz: Math.PI / 2 });
  bSph(metal, '#c59a54', 0.41, 0.93, 0.02, 0.04, { ws: 8, hs: 6 });
  addGauge(paint, metal, 0.30, 0.70, 0.155, 0.052);
  const needle = makeNeedle(env, 0.30, 0.70, 0.175, 0.058);
  group.add(needle);
  bTor(metal, '#ff9b5c', 0.41, 0.34, 0.05, 0.055, 0.014, { ts: 12, rs: 4 });

  const halo = glowSprite(env, 0xffb35c, 0, 0.56, 0.1, 1.1, 0.16);
  group.add(halo);

  group.add(paint.build(env.MAT.paint, { cast: true, receive: true, cull: true, name: 'press-paint' }));
  group.add(metal.build(env.MAT.metal, { cast: true, receive: true, cull: true, name: 'press-metal' }));
  group.add(glow.build(env.MAT.glow, { cull: true, name: 'press-glow' }));

  return {
    group, height: 1.35,
    tick(t, dt, m) {
      const run = m.state === 'run';
      const p = clamp(m.p, 0, 1);
      const press = run ? Math.pow(Math.sin(Math.PI * p), 0.9) : 0;
      ram.position.y = 0.82 - 0.35 * press;
      wheel.rotation.x += dt * (run ? 3.2 + p * 3.4 : 0.35);
      needle.rotation.z = -0.9 + press * 1.7;
      halo.material.color.setHex(m.state === 'blocked' ? 0xff8a5c : 0xffb35c);
      halo.material.opacity = (run ? 0.12 + 0.14 * press : 0.07) + (m.state === 'blocked' ? 0.10 * (0.5 + 0.5 * Math.sin(t * 6)) : 0);
      halo.scale.setScalar(1.0 + 0.25 * press);
    },
  };
}

// 7) 绕线机 —— 旋转线盘 + 铜色线圈 + 青蓝机架 + 导丝臂
function buildWinder(env) {
  const group = new THREE.Group();
  const paint = new Batch(), metal = new Batch(), glow = new Batch();
  basePlinth(paint, metal, glow, '#7ce8e1');

  // 青蓝门架
  for (const sx of [-1, 1]) {
    bBox(paint, '#276a6e', sx * 0.315, 0.48, -0.11, 0.105, 0.72, 0.18);
    bBox(paint, '#efe5cf', sx * 0.315, 0.50, 0.0, 0.07, 0.48, 0.03);
    bBox(paint, '#efe5cf', sx * 0.315, 0.845, -0.11, 0.135, 0.05, 0.20);
    bCyl(metal, '#c59a54', sx * 0.315, 0.14, -0.11, 0.065, 0.075, 0.05, { seg: 8 });
  }
  bBox(paint, '#efe5cf', 0, 0.895, -0.11, 0.74, 0.085, 0.18);
  bBox(paint, '#ff8a3d', 0, 0.895, -0.015, 0.56, 0.03, 0.02);
  bBox(paint, '#245f63', 0, 0.895, -0.11, 0.12, 0.10, 0.20);
  paint.add(makeStarGeo(0.055, 0.023, 0.014), '#ffb35c', { x: 0, y: 0.895, z: -0.012 });
  // 背板
  bBox(paint, '#1a4549', 0, 0.56, -0.20, 0.44, 0.60, 0.05);
  for (let i = 0; i < 3; i++) bBox(glow, '#63e0d9', 0, 0.40 + i * 0.13, -0.172, 0.30, 0.018, 0.012, { bright: 0.7 });

  // 大线盘（轴沿 Z；绕 Z 旋转）
  const spool = new THREE.Group();
  spool.position.set(0, 0.60, 0.10);
  const sb = new Batch(), sm = new Batch(), sg = new Batch();
  // 后盘
  bCyl(sb, '#efe5cf', 0, 0, -0.115, 0.215, 0.215, 0.035, { seg: 20, rx: Math.PI / 2 });
  // 线包（铜橙）
  bCyl(sm, '#ff9b5c', 0, 0, 0, 0.158, 0.158, 0.17, { seg: 20, rx: Math.PI / 2 });
  for (const zz of [-0.062, -0.021, 0.021, 0.062]) bTor(sm, '#c96732', 0, 0, zz, 0.160, 0.011, { ts: 22, rs: 4 });
  // 前盘
  bCyl(sb, '#efe5cf', 0, 0, 0.115, 0.215, 0.215, 0.035, { seg: 20, rx: Math.PI / 2 });
  bTor(sb, '#276a6e', 0, 0, 0.137, 0.165, 0.015, { ts: 24, rs: 4 });
  // 盘面辐条（能看出旋转）
  for (let i = 0; i < 3; i++) {
    const a = i / 3 * TAU;
    bBox(sb, '#226066', Math.cos(a) * 0.095, Math.sin(a) * 0.095, 0.138, 0.135, 0.035, 0.012, { rz: a });
    bBox(sg, '#ffcf8a', Math.cos(a) * 0.175, Math.sin(a) * 0.175, 0.14, 0.026, 0.026, 0.012, { rz: a });
  }
  bCyl(sm, '#c5d2ce', 0, 0, 0.14, 0.058, 0.058, 0.045, { seg: 12, rx: Math.PI / 2 });
  bSph(sg, '#b8fff8', 0, 0, 0.168, 0.03, { ws: 8, hs: 6 });
  spool.add(sb.build(env.MAT.paint, { cast: true, cull: true, name: 'winder-spool-paint' }));
  spool.add(sm.build(env.MAT.metal, { cast: true, cull: true, name: 'winder-spool-metal' }));
  spool.add(sg.build(env.MAT.glow, { cull: true, name: 'winder-spool-glow' }));
  group.add(spool);
  // 主轴
  bCyl(metal, '#c59a54', 0, 0.60, 0.08, 0.032, 0.032, 0.34, { seg: 8, rx: Math.PI / 2 });
  bCyl(metal, '#c59a54', -0.27, 0.60, 0.12, 0.05, 0.055, 0.07, { seg: 8, rx: Math.PI / 2 });

  // 副线轴（右前）
  bCyl(paint, '#c59a54', 0.25, 0.285, 0.27, 0.07, 0.07, 0.12, { seg: 12, rx: Math.PI / 2 });
  for (const zz of [0.218, 0.322]) bCyl(paint, '#efe5cf', 0.25, 0.285, zz, 0.088, 0.088, 0.018, { seg: 12, rx: Math.PI / 2 });
  bCyl(metal, '#c5d2ce', 0.25, 0.285, 0.34, 0.02, 0.02, 0.05, { seg: 6, rx: Math.PI / 2 });

  // 导丝轨 + 滑动导丝块
  bBox(metal, '#8d9c96', 0, 0.78, 0.24, 0.44, 0.028, 0.028);
  for (const sx of [-1, 1]) bBox(metal, '#8d9c96', sx * 0.22, 0.75, 0.24, 0.022, 0.085, 0.022);
  const guide = new THREE.Group();
  guide.position.set(0, 0.80, 0.24);
  const gb = new Batch();
  bBox(gb, '#c59a54', 0, 0, 0, 0.075, 0.085, 0.075);
  bTor(gb, '#fff3da', 0, -0.03, 0.045, 0.028, 0.009, { ts: 10, rs: 4 });
  bBox(gb, '#ff9b5c', 0, 0.05, 0, 0.085, 0.022, 0.085);
  guide.add(gb.build(env.MAT.metal, { cast: true, cull: true, name: 'winder-guide' }));
  group.add(guide);

  // 仪表 + 指针
  addGauge(paint, metal, -0.24, 0.30, 0.29, 0.056);
  const needle = makeNeedle(env, -0.24, 0.30, 0.31, 0.062);
  group.add(needle);
  // 侧边铜线卷
  bCyl(metal, '#ff9b5c', 0.34, 0.16, 0.30, 0.02, 0.02, 0.14, { seg: 6, rz: Math.PI / 2 });
  bSph(metal, '#ff9b5c', 0.40, 0.16, 0.30, 0.035, { ws: 8, hs: 6 });

  const halo = glowSprite(env, 0xffb46c, 0, 0.62, 0.30, 1.35, 0.22);
  group.add(halo);

  group.add(paint.build(env.MAT.paint, { cast: true, receive: true, cull: true, name: 'winder-paint' }));
  group.add(metal.build(env.MAT.metal, { cast: true, receive: true, cull: true, name: 'winder-metal' }));
  group.add(glow.build(env.MAT.glow, { cull: true, name: 'winder-glow' }));

  return {
    group, height: 1.0,
    tick(t, dt, m) {
      const run = m.state === 'run';
      const p = clamp(m.p, 0, 1);
      spool.rotation.z += dt * (0.45 + (run ? 2.3 + p * 1.8 : 0.2));
      guide.position.x = Math.sin(t * (run ? 2.8 : 0.45) + 0.5) * 0.13 * (run ? 1 : 0.5);
      needle.rotation.z = -0.95 + p * 1.8 + (run ? 0.06 * Math.sin(t * 3.1) : 0);
      halo.material.color.setHex(m.state === 'blocked' ? 0xff8a5c : 0xffb46c);
      halo.material.opacity = (run ? 0.20 : 0.10) + 0.06 * Math.sin(t * 2.9) + (m.state === 'blocked' ? 0.12 * (0.5 + 0.5 * Math.sin(t * 6)) : 0);
      halo.scale.setScalar(1.3 + 0.12 * Math.sin(t * 2.3));
    },
  };
}

// 8) 冷媒站 —— 球形霜罐 + 侧冷凝管 + 观察窗 + 雪徽
function buildMixer(env) {
  const group = new THREE.Group();
  const paint = new Batch(), metal = new Batch(), glow = new Batch();
  basePlinth(paint, metal, glow, '#8ff3f5');

  // 托座
  bCyl(paint, '#1c4448', 0, 0.225, 0, 0.30, 0.325, 0.13, { seg: 16 });
  bCyl(metal, '#b9a77f', 0, 0.295, 0, 0.285, 0.29, 0.03, { seg: 16 });
  for (let i = 0; i < 4; i++) {
    const a = i / 4 * TAU + 0.6;
    bBox(metal, '#385b5e', Math.cos(a) * 0.245, 0.17, Math.sin(a) * 0.245, 0.085, 0.08, 0.085, { ry: a });
  }
  // 球形霜罐
  bSph(paint, '#8fd3d8', 0, 0.565, 0, 0.268, { ws: 22, hs: 16 });
  // 赤道奶油箍
  bTor(paint, '#efe5cf', 0, 0.565, 0, 0.268, 0.032, { rx: Math.PI / 2, ts: 28, rs: 5 });
  bTor(metal, '#c59a54', 0, 0.565, 0, 0.30, 0.012, { rx: Math.PI / 2, ts: 28, rs: 4 });
  // 顶部白霜
  bSph(paint, '#f3f1e5', 0, 0.565, 0, 0.278, { ws: 18, hs: 10, thetaStart: 0, thetaLength: 0.62 });
  // 顶部阀 & 弯管 → 左侧冷凝管
  bCyl(metal, '#c59a54', 0, 0.855, 0, 0.048, 0.07, 0.08, { seg: 10 });
  bCyl(metal, '#c59a54', -0.10, 0.905, 0, 0.028, 0.028, 0.22, { seg: 7, rz: Math.PI / 2 });
  bSph(metal, '#d8b06a', -0.21, 0.905, 0, 0.04, { ws: 8, hs: 6 });
  bCyl(paint, '#cdbf9f', -0.21, 0.60, 0.05, 0.03, 0.03, 0.64, { seg: 7 });
  // 侧冷凝管盘（3 圈）
  for (let i = 0; i < 4; i++) {
    bTor(paint, i % 2 ? '#efe5cf' : '#d9cfb6', -0.30, 0.40 + i * 0.095, 0.045, 0.085, 0.024, { ts: 16, rs: 5, rx: Math.PI / 2 });
  }
  bCyl(paint, '#b9a77f', -0.30, 0.60, 0.045, 0.055, 0.06, 0.46, { seg: 8 });
  bCyl(paint, '#cdbf9f', -0.30, 0.36, 0.045, 0.03, 0.03, 0.18, { seg: 6, rz: 1.2 });
  // 顶部冰晶
  for (const [cx, cy, cz, r] of [[-0.11, 0.855, 0.06, 0.045], [0.06, 0.87, -0.03, 0.05], [0.13, 0.84, 0.08, 0.032]]) {
    bOcta(glow, '#d9fffb', cx, cy, cz, r, { sy: 1.7, ry: cx * 3 });
  }

  // 观察窗（动态发光圆片 + 铜环）
  bTor(metal, '#c59a54', 0, 0.555, 0.262, 0.082, 0.016, { ts: 20, rs: 4 });
  const sightMat = new THREE.MeshBasicMaterial({ color: 0x9df6ff, toneMapped: false, fog: false });
  const sight = new THREE.Mesh(new THREE.CircleGeometry(0.068, 20), sightMat);
  sight.position.set(0, 0.555, 0.272);
  group.add(sight);
  // 观察窗里的液面小线
  const sightLine = new THREE.Mesh(new THREE.PlaneGeometry(0.11, 0.012), new THREE.MeshBasicMaterial({ color: 0x2d7e8c, toneMapped: false, fog: false }));
  sightLine.position.set(0, 0.535, 0.274);
  group.add(sightLine);

  // 雪徽（六臂，压在球面上部）
  const snow = new Batch();
  for (let i = 0; i < 3; i++) bBox(snow, '#f3fffd', 0, 0.715, 0.232, 0.155, 0.013, 0.012, { rz: i * Math.PI / 3 });
  bSph(snow, '#ffffff', 0, 0.715, 0.238, 0.024, { ws: 8, hs: 6 });
  group.add(snow.build(env.MAT.glow, { cull: true, name: 'mixer-snow' }));

  // 右侧小气罐 + 管
  bCyl(paint, '#2a686c', 0.25, 0.27, 0.22, 0.065, 0.075, 0.22, { seg: 10 });
  bCyl(metal, '#ffcf6a', 0.25, 0.27, 0.22, 0.077, 0.078, 0.03, { seg: 10 });
  bCyl(metal, '#c59a54', 0.25, 0.40, 0.22, 0.022, 0.03, 0.055, { seg: 6 });
  bCyl(paint, '#cdbf9f', 0.20, 0.42, 0.18, 0.028, 0.028, 0.22, { seg: 6, rz: 0.75 });

  // 小压力表（右下）
  addGauge(paint, metal, 0.16, 0.35, 0.33, 0.052);
  const needle = makeNeedle(env, 0.16, 0.35, 0.349, 0.056);
  group.add(needle);

  const halo = glowSprite(env, 0x8ff3f5, 0.02, 0.62, 0.15, 1.45, 0.24);
  group.add(halo);

  group.add(paint.build(env.MAT.paint, { cast: true, receive: true, cull: true, name: 'mixer-paint' }));
  group.add(metal.build(env.MAT.metal, { cast: true, receive: true, cull: true, name: 'mixer-metal' }));
  group.add(glow.build(env.MAT.glow, { cull: true, name: 'mixer-glow' }));

  return {
    group, height: 1.05,
    tick(t, dt, m) {
      const run = m.state === 'run';
      const p = clamp(m.p, 0, 1);
      const pulse = 0.5 + 0.5 * Math.sin(t * 2.4);
      const vis = run ? 0.72 + 0.2 * pulse + 0.08 * p : (m.state === 'blocked' ? 0.42 + 0.3 * (0.5 + 0.5 * Math.sin(t * 6)) : 0.36);
      sightMat.color.setRGB(0.35 + 0.6 * vis, 0.7 + 0.28 * vis, 0.78 + 0.22 * vis);
      sight.scale.setScalar(1 + (run ? 0.04 * pulse : 0));
      sightLine.position.y = 0.515 + 0.045 * (run ? p : 0.3);
      sightLine.scale.x = 0.7 + 0.3 * (run ? p : 0.3);
      needle.rotation.z = -1.0 + (run ? p : 0.3) * 1.8 + (run ? 0.05 * Math.sin(t * 2.8) : 0);
      halo.material.color.setHex(m.state === 'blocked' ? 0xffa05a : 0x8ff3f5);
      halo.material.opacity = (run ? 0.24 : 0.13) + 0.06 * Math.sin(t * 2.2 + 0.5) + (m.state === 'blocked' ? 0.10 * (0.5 + 0.5 * Math.sin(t * 6)) : 0);
      halo.scale.setScalar(1.38 + 0.12 * pulse);
    },
  };
}

// 9) 总装台 —— 三环总装架 + 星核点火芯 + 橙火/青电 + 光柱（视觉焦点）
function buildAssembler(env) {
  const group = new THREE.Group();
  const paint = new Batch(), metal = new Batch(), glow = new Batch();
  const rnd = makeRng(10104);

  // 阶梯八边台座
  bCyl(paint, '#15363a', 0, 0.05, 0, 0.455, 0.47, 0.10, { seg: 8, ry: Math.PI / 8 });
  bCyl(paint, '#efe5cf', 0, 0.107, 0, 0.40, 0.42, 0.035, { seg: 8, ry: Math.PI / 8 });
  bCyl(paint, '#1d4c50', 0, 0.142, 0, 0.335, 0.35, 0.04, { seg: 8, ry: Math.PI / 8 });
  bTor(metal, '#c59a54', 0, 0.168, 0, 0.28, 0.018, { rx: Math.PI / 2, ts: 26, rs: 4 });
  for (let i = 0; i < 8; i++) bSph(metal, '#e2d5b8', Math.cos(i / 8 * TAU + 0.2) * 0.40, 0.132, Math.sin(i / 8 * TAU + 0.2) * 0.40, 0.023, { ws: 6, hs: 4 });
  for (let i = 0; i < 6; i++) bBox(paint, i % 2 ? '#142427' : '#dfaa3a', -0.18 + i * 0.072, 0.068, 0.462, 0.072, 0.04, 0.02);
  // 台座前星徽（斜放在台阶上）
  paint.add(makeStarGeo(0.062, 0.026, 0.015), '#ffb35c', { x: 0, y: 0.116, z: 0.432, rx: -1.05 });
  // 台阶青蓝导光条
  for (const a of [0.5, 1.5, 2.5, 3.5, 4.5, 5.5]) {
    bBox(glow, '#6fe8e1', Math.cos(a) * 0.415, 0.117, Math.sin(a) * 0.415, 0.095, 0.014, 0.03, { ry: -a + Math.PI / 2 });
  }

  // 三支总装臂（位于 30° / 150° / 270°），逐级内收
  const armAngles = [Math.PI / 6, Math.PI * 5 / 6, Math.PI * 3 / 2];
  for (let i = 0; i < 3; i++) {
    const a = armAngles[i];
    const bx = Math.cos(a), bz = Math.sin(a);
    // 底座
    bCyl(paint, '#245f63', bx * 0.355, 0.20, bz * 0.355, 0.095, 0.11, 0.14, { seg: 8 });
    bCyl(metal, '#c59a54', bx * 0.355, 0.28, bz * 0.355, 0.075, 0.085, 0.035, { seg: 8 });
    // 臂身三级
    bBox(paint, '#efe5cf', bx * 0.345, 0.44, bz * 0.345, 0.125, 0.34, 0.145);
    bBox(paint, '#efe5cf', bx * 0.30, 0.735, bz * 0.30, 0.11, 0.30, 0.13);
    bBox(paint, '#276a6e', bx * 0.245, 1.00, bz * 0.245, 0.095, 0.32, 0.11);
    bCyl(metal, '#c59a54', bx * 0.30, 0.60, bz * 0.30, 0.078, 0.085, 0.035, { seg: 8 });
    bCyl(metal, '#c59a54', bx * 0.245, 0.87, bz * 0.245, 0.07, 0.076, 0.03, { seg: 8 });
    // 橙色臂带
    bBox(paint, '#ff8a3d', bx * 0.345, 0.44, bz * 0.345, 0.132, 0.05, 0.152);
    bBox(paint, '#ff8a3d', bx * 0.245, 1.00, bz * 0.245, 0.102, 0.045, 0.118);
    // 青蓝电容条
    bBox(glow, '#7cf2ea', bx * 0.245, 1.02, bz * 0.245 + 0.0, 0.03, 0.20, 0.03, { bright: 0.9 });
    // 臂尖小爪（朝内）
    bBox(paint, '#efe5cf', bx * 0.17, 1.21, bz * 0.17, 0.10, 0.11, 0.11);
    bCyl(metal, '#c59a54', bx * 0.115, 1.29, bz * 0.115, 0.035, 0.05, 0.08, { seg: 7 });
    bSph(glow, '#9bf7ee', bx * 0.115, 1.34, bz * 0.115, 0.036, { ws: 8, hs: 6 });
    // 装饰线圈
    bTor(metal, '#ffb35c', bx * 0.345, 0.30, bz * 0.345, 0.075, 0.015, { rx: Math.PI / 2, ts: 14, rs: 4 });
  }
  // 顶部三叉环冠（把三臂连起来）
  bTor(paint, '#efe5cf', 0, 1.30, 0, 0.215, 0.032, { rx: Math.PI / 2, ts: 26, rs: 5 });
  bTor(metal, '#c59a54', 0, 1.335, 0, 0.215, 0.016, { rx: Math.PI / 2, ts: 26, rs: 4 });
  for (let i = 0; i < 3; i++) {
    const a = armAngles[i];
    bSph(glow, '#ffcf8a', Math.cos(a) * 0.215, 1.30, Math.sin(a) * 0.215, 0.032, { ws: 8, hs: 6 });
  }

  // 中央基座（托住星核）
  bCyl(paint, '#efe5cf', 0, 0.33, 0, 0.145, 0.185, 0.34, { seg: 16 });
  bCyl(metal, '#c59a54', 0, 0.50, 0, 0.11, 0.13, 0.05, { seg: 16 });
  bCyl(paint, '#245f63', 0, 0.55, 0, 0.09, 0.10, 0.07, { seg: 14 });
  // 三只托爪
  for (let i = 0; i < 3; i++) {
    const a = i / 3 * TAU + 0.3;
    bBox(metal, '#c59a54', Math.cos(a) * 0.105, 0.61, Math.sin(a) * 0.105, 0.032, 0.14, 0.05, { ry: -a });
    bSph(metal, '#ffcf8a', Math.cos(a) * 0.068, 0.68, Math.sin(a) * 0.068, 0.02, { ws: 6, hs: 4 });
  }

  // 中心星核（动态发光）
  const coreOuterMat = new THREE.MeshBasicMaterial({ color: 0xffbe5e, toneMapped: false, fog: false });
  const coreInnerMat = new THREE.MeshBasicMaterial({ color: 0xfff7d6, toneMapped: false, fog: false });
  const coreOuter = new THREE.Mesh(new THREE.SphereGeometry(0.105, 18, 14), coreOuterMat);
  coreOuter.position.set(0, 0.69, 0);
  const coreInner = new THREE.Mesh(new THREE.SphereGeometry(0.058, 14, 10), coreInnerMat);
  coreInner.position.set(0, 0.69, 0);
  group.add(coreOuter, coreInner);

  // 三环（动态旋转）——每个环有自己的倾斜与速度
  function makeRing(R, tube, col, mat, tiltX, tiltZ, speed, beadCol) {
    const g = new THREE.Group();
    g.position.set(0, 0.69, 0);
    const b = new Batch(), gg = new Batch();
    bTor(b, col, 0, 0, 0, R, tube, { rx: Math.PI / 2, ts: 34, rs: 5 });
    const n = R > 0.3 ? 5 : 4;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      if (i % 2 === 0) bSph(gg, beadCol, Math.cos(a) * R, 0, Math.sin(a) * R, 0.024, { ws: 8, hs: 6 });
      else bBox(b, '#c59a54', Math.cos(a) * R, 0, Math.sin(a) * R, 0.055, 0.04, 0.055, { ry: -a });
    }
    const mesh = b.build(mat, { cast: true, cull: true, name: 'assembler-ring' });
    g.add(mesh);
    if (!gg.empty) g.add(gg.build(env.MAT.glow, { cull: true, name: 'assembler-ring-glow' }));
    g.rotation.x = tiltX;
    g.rotation.z = tiltZ;
    g.userData.speed = speed;
    g.userData.phase = rnd() * TAU;
    group.add(g);
    return g;
  }
  const ring1 = makeRing(0.205, 0.017, '#c59a54', env.MAT.metal, 0.22, 0.16, 1.35, '#ffcf8a');
  const ring2 = makeRing(0.275, 0.015, '#efe5cf', env.MAT.paint, -0.34, 0.20, -0.95, '#8ef5ee');
  const ring3 = makeRing(0.335, 0.013, '#276a6e', env.MAT.paint, 0.16, -0.28, 0.62, '#ffcf8a');

  // 顶部星芒徽（朝前）
  bCyl(metal, '#c59a54', 0, 1.45, -0.02, 0.025, 0.04, 0.34, { seg: 6 });
  bCyl(metal, '#c59a54', 0, 1.40, 0, 0.055, 0.07, 0.05, { seg: 8 });
  const starTop = makeStarGeo(0.125, 0.052, 0.03);
  paint.add(starTop, '#ffcf8a', { x: 0, y: 1.74, z: 0.015 });
  bSph(glow, '#fff6d6', 0, 1.74, 0.05, 0.038, { ws: 10, hs: 6 });
  // 星芒两侧小轨道环
  bTor(metal, '#c59a54', 0, 1.74, 0.015, 0.17, 0.012, { ts: 24, rs: 4, rx: 0.32, rz: 0.5 });
  bTor(metal, '#ffe0a8', 0, 1.74, 0.015, 0.19, 0.008, { ts: 24, rs: 4, rx: -0.5, rz: -0.3 });

  // 两肩小真空管
  for (const sx of [-1, 1]) {
    bCyl(paint, '#efe5cf', sx * 0.36, 0.40, 0.16, 0.036, 0.05, 0.22, { seg: 8 });
    bSph(glow, '#9bf7ee', sx * 0.36, 0.53, 0.16, 0.045, { ws: 8, hs: 6 });
    bCyl(metal, '#c59a54', sx * 0.36, 0.30, 0.16, 0.055, 0.06, 0.05, { seg: 8 });
  }

  // 光柱（动态；柱底在 y=0.69）
  const beamMat = new THREE.MeshBasicMaterial({
    map: env.TEX.beam, color: 0xffcf88, transparent: true, opacity: 0, toneMapped: false, fog: false,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  });
  const beamGeo = new THREE.CylinderGeometry(0.24, 0.05, 1.30, 16, 1, true);
  beamGeo.translate(0, 0.65, 0);
  const beam = new THREE.Mesh(beamGeo, beamMat);
  beam.position.set(0, 0.69, 0);
  group.add(beam);

  const halo = glowSprite(env, 0xffc56a, 0, 0.70, 0.06, 2.1, 0.42);
  const haloCyan = glowSprite(env, 0x6feeea, 0, 0.92, 0.02, 2.3, 0.18);
  const haloTop = glowSprite(env, 0xffdf9e, 0, 1.74, 0.08, 1.15, 0.32);
  group.add(halo, haloCyan, haloTop);

  group.add(paint.build(env.MAT.paint, { cast: true, receive: true, cull: true, name: 'assembler-paint' }));
  group.add(metal.build(env.MAT.metal, { cast: true, receive: true, cull: true, name: 'assembler-metal' }));
  group.add(glow.build(env.MAT.glow, { cull: true, name: 'assembler-glow' }));

  return {
    group, height: 1.9,
    tick(t, dt, m) {
      const run = m.state === 'run';
      const p = clamp(m.p, 0, 1);
      const boost = run ? 1 : m.state === 'blocked' ? 0.55 : 0.28;
      ring1.rotation.y += dt * (0.25 + boost * (1.0 + p * 1.8));
      ring2.rotation.y -= dt * (0.20 + boost * (0.8 + p * 1.3));
      ring3.rotation.y += dt * (0.15 + boost * (0.5 + p * 0.8));
      const pulse = 0.5 + 0.5 * Math.sin(t * (run ? 5.2 : 2.0) + 0.6);
      const k = run ? 0.72 + 0.28 * p * 0.6 + 0.12 * pulse : m.state === 'blocked' ? 0.42 + 0.2 * pulse : 0.34 + 0.1 * pulse;
      coreOuter.scale.setScalar(0.86 + 0.30 * k + 0.05 * pulse);
      coreInner.scale.setScalar(0.85 + 0.32 * k + 0.08 * pulse);
      coreOuterMat.color.setRGB(0.90 + 0.1 * k, 0.62 + 0.24 * k, 0.28 + 0.22 * k);
      coreInnerMat.color.setRGB(1, 0.9 + 0.1 * k, 0.72 + 0.28 * k);
      beamMat.opacity = run ? 0.16 + 0.50 * p + 0.06 * pulse : (m.state === 'blocked' ? 0.12 + 0.08 * pulse : 0.05);
      beam.scale.y = 0.42 + 0.58 * (run ? 0.5 + 0.5 * p : 0.35) + 0.03 * pulse;
      beam.rotation.y += dt * 0.5;
      halo.material.opacity = 0.22 + 0.20 * k + 0.05 * pulse + (m.state === 'blocked' ? 0.08 * (0.5 + 0.5 * Math.sin(t * 6)) : 0);
      halo.material.color.setHex(m.state === 'blocked' ? 0xff9b6a : 0xffc56a);
      halo.scale.setScalar(1.8 + 0.3 * k + 0.12 * pulse);
      haloCyan.material.opacity = 0.08 + 0.12 * k + 0.04 * pulse;
      haloTop.material.opacity = 0.18 + 0.18 * k;
      haloTop.scale.setScalar(1.05 + 0.15 * pulse);
    },
  };
}

const MACHINE_BUILDERS = {
  icewell: buildIcewell, sandwell: buildSandwell, gaswell: buildGaswell, cracker: buildCracker,
  arc: buildArc, press: buildPress, winder: buildWinder, mixer: buildMixer, assembler: buildAssembler,
};

// ---------------------------------------------------------------------------
// 物料小模型（9 种；原型克隆 + 池）
// ---------------------------------------------------------------------------
function buildItemProtos(env) {
  const protos = {};

  // 冰晶：青蓝八面体晶簇
  {
    const g = new THREE.Group();
    const p = new Batch(), gl = new Batch(), m = new Batch();
    bOcta(p, '#a4f5ef', 0, 0.135, 0, 0.052, { sy: 2.4, ry: 0.4 });
    bOcta(p, '#78e2e5', 0.062, 0.09, 0.01, 0.040, { sy: 2.0, rz: -0.35 });
    bOcta(p, '#8cece9', -0.056, 0.085, 0.02, 0.036, { sy: 1.9, rz: 0.42 });
    bOcta(p, '#5bd6db', 0.0, 0.075, -0.062, 0.031, { sy: 1.6, rz: 0.2 });
    bOcta(gl, '#e6fffd', 0, 0.17, 0, 0.018, { sy: 2.2 });
    bCyl(m, '#2e5d61', 0, 0.012, 0, 0.062, 0.078, 0.024, { seg: 8 });
    g.add(p.build(env.MAT.paint, { cull: true, name: 'item-ice' }), m.build(env.MAT.metal, { cull: true }), gl.build(env.MAT.glow, { cull: true }));
    protos.ice = g;
  }
  // 铁砂：橙锈矿粒堆
  {
    const g = new THREE.Group();
    const p = new Batch(), gl = new Batch();
    bDodec(p, '#e3a066', 0, 0.062, 0, 0.065, { sy: 0.85, ry: 0.3 });
    bDodec(p, '#c9713e', 0.062, 0.048, 0.02, 0.046, { sy: 0.8, ry: 1.1 });
    bDodec(p, '#8a4f2d', -0.052, 0.042, -0.025, 0.042, { sy: 0.85, ry: 2.2 });
    bDodec(p, '#f0b27b', 0.012, 0.102, 0.012, 0.034, { sy: 0.8, ry: 0.8 });
    bSph(gl, '#ffb066', 0.035, 0.085, 0.04, 0.014, { ws: 6, hs: 4 });
    g.add(p.build(env.MAT.paint, { cull: true, name: 'item-sand' }), gl.build(env.MAT.glow, { cull: true }));
    protos.sand = g;
  }
  // 氦-3：金色小球 + 铜环 + 小气嘴
  {
    const g = new THREE.Group();
    const gl = new Batch(), m = new Batch();
    bSph(gl, '#ffe188', 0, 0.108, 0, 0.066, { ws: 14, hs: 10, bright: 0.92 });
    bSph(gl, '#fff8d2', 0, 0.112, 0.01, 0.032, { ws: 10, hs: 6 });
    bTor(m, '#c59a54', 0, 0.108, 0, 0.088, 0.012, { rx: Math.PI / 2 + 0.22, rz: 0.25, ts: 20, rs: 4 });
    bCyl(m, '#c59a54', 0, 0.188, 0, 0.018, 0.026, 0.04, { seg: 6 });
    bCyl(m, '#b99c62', 0, 0.022, 0, 0.045, 0.056, 0.035, { seg: 8 });
    g.add(gl.build(env.MAT.glow, { cull: true, name: 'item-he3' }), m.build(env.MAT.metal, { cull: true }));
    protos.he3 = g;
  }
  // 氘浆：青绿滴形小罐
  {
    const g = new THREE.Group();
    const p = new Batch(), gl = new Batch(), m = new Batch();
    bSph(p, '#4fd2d2', 0, 0.078, 0, 0.06, { sy: 1.15, ws: 14, hs: 10 });
    bCone(p, '#63d6d5', 0, 0.158, 0, 0.037, 0.062, { seg: 12 });
    bCyl(m, '#efe5cf', 0, 0.033, 0, 0.062, 0.068, 0.026, { seg: 12 });
    bTor(m, '#b9a77f', 0, 0.036, 0, 0.064, 0.011, { rx: Math.PI / 2, ts: 16, rs: 4 });
    bSph(gl, '#c9fffa', 0.022, 0.092, 0.04, 0.017, { ws: 8, hs: 6 });
    bSph(gl, '#8ff0ea', 0, 0.192, 0, 0.014, { ws: 6, hs: 4 });
    g.add(p.build(env.MAT.paint, { cull: true, name: 'item-deut' }), m.build(env.MAT.metal, { cull: true }), gl.build(env.MAT.glow, { cull: true }));
    protos.deut = g;
  }
  // 钢锭：银灰梯形块（还带炉温）
  {
    const g = new THREE.Group();
    const m = new Batch(), gl = new Batch(), p = new Batch();
    bBox(p, '#2a4b4e', 0, 0.016, 0, 0.235, 0.028, 0.14);
    bBox(m, '#c5d2ce', 0, 0.058, 0, 0.22, 0.068, 0.12);
    bBox(m, '#a9b8b4', 0, 0.107, 0, 0.168, 0.036, 0.094);
    bBox(m, '#e3ece8', 0, 0.128, 0, 0.10, 0.012, 0.058);
    bBox(gl, '#ffb066', 0.105, 0.058, 0, 0.014, 0.052, 0.10, { bright: 0.95 });
    bBox(gl, '#ff9b5c', -0.105, 0.058, 0, 0.012, 0.044, 0.086, { bright: 0.8 });
    g.add(p.build(env.MAT.paint, { cull: true }), m.build(env.MAT.metal, { cull: true, name: 'item-steel' }), gl.build(env.MAT.glow, { cull: true }));
    protos.steel = g;
  }
  // 压力壳：奶油白圆壳
  {
    const g = new THREE.Group();
    const p = new Batch(), m = new Batch(), gl = new Batch();
    bCyl(p, '#d8c9a6', 0, 0.024, 0, 0.088, 0.09, 0.028, { seg: 14 });
    bSph(p, '#f0e3c6', 0, 0.034, 0, 0.082, { ws: 16, hs: 9, thetaLength: Math.PI / 2, sy: 1.08 });
    bTor(m, '#b9a77f', 0, 0.032, 0, 0.084, 0.011, { rx: Math.PI / 2, ts: 18, rs: 4 });
    bTor(gl, '#8ff0ea', 0, 0.052, 0, 0.081, 0.006, { rx: Math.PI / 2, ts: 18, rs: 3, bright: 0.8 });
    bCyl(m, '#c59a54', 0, 0.126, 0, 0.016, 0.022, 0.028, { seg: 6 });
    g.add(p.build(env.MAT.paint, { cull: true, name: 'item-shell' }), m.build(env.MAT.metal, { cull: true }), gl.build(env.MAT.glow, { cull: true }));
    protos.shell = g;
  }
  // 超导线圈：铜橙环 + 中心冷光
  {
    const g = new THREE.Group();
    const m = new Batch(), gl = new Batch();
    bTor(m, '#ff9b5c', 0, 0.088, 0.0, 0.068, 0.026, { ts: 22, rs: 7 });
    bTor(m, '#d67a3e', 0, 0.088, -0.034, 0.069, 0.021, { ts: 22, rs: 6 });
    bCyl(m, '#c5d2ce', 0, 0.088, -0.02, 0.028, 0.028, 0.09, { seg: 10, rx: Math.PI / 2 });
    bSph(gl, '#9bfff5', 0, 0.088, 0.012, 0.03, { ws: 10, hs: 8 });
    bTor(gl, '#ffcf8a', 0, 0.088, 0.0, 0.068, 0.008, { ts: 22, rs: 4, bright: 0.55 });
    bBox(gl, '#ffb066', 0.07, 0.045, 0.0, 0.022, 0.022, 0.03);
    g.add(m.build(env.MAT.metal, { cull: true, name: 'item-coil' }), gl.build(env.MAT.glow, { cull: true }));
    protos.coil = g;
  }
  // 冷媒罐：青色小罐 + 奶油箍 + 冷光条
  {
    const g = new THREE.Group();
    const p = new Batch(), m = new Batch(), gl = new Batch();
    bCyl(p, '#8ce7f1', 0, 0.088, 0, 0.058, 0.066, 0.156, { seg: 14 });
    bCyl(p, '#efe5cf', 0, 0.026, 0, 0.068, 0.068, 0.028, { seg: 14 });
    bSph(p, '#efe5cf', 0, 0.166, 0, 0.058, { ws: 14, hs: 6, thetaLength: Math.PI / 2 });
    bTor(m, '#c59a54', 0, 0.112, 0, 0.062, 0.010, { rx: Math.PI / 2, ts: 18, rs: 4 });
    bCyl(m, '#c59a54', 0, 0.222, 0, 0.016, 0.022, 0.034, { seg: 6 });
    bBox(gl, '#d9fffb', 0, 0.09, 0.058, 0.028, 0.085, 0.008, { bright: 0.9 });
    bSph(gl, '#bdf7ff', 0, 0.246, 0, 0.018, { ws: 6, hs: 4 });
    g.add(p.build(env.MAT.paint, { cull: true, name: 'item-coolant' }), m.build(env.MAT.metal, { cull: true }), gl.build(env.MAT.glow, { cull: true }));
    protos.coolant = g;
  }
  // 星核点火芯：橙金核心 + 双环 + 光晕
  {
    const g = new THREE.Group();
    const gl = new Batch(), m = new Batch();
    bSph(gl, '#ffc266', 0, 0.118, 0, 0.066, { ws: 16, hs: 12, bright: 1.0 });
    bSph(gl, '#fff6d2', 0, 0.12, 0, 0.034, { ws: 12, hs: 8 });
    bTor(gl, '#ffd28a', 0, 0.118, 0, 0.088, 0.011, { rx: 1.02, rz: 0.4, ts: 22, rs: 5 });
    bTor(gl, '#8ff5ee', 0, 0.118, 0, 0.098, 0.007, { rx: -0.55, rz: -0.35, ts: 22, rs: 4, bright: 0.9 });
    bTor(m, '#c59a54', 0, 0.118, 0, 0.092, 0.012, { rx: Math.PI / 2 + 0.35, rz: 0.18, ts: 22, rs: 4 });
    bCyl(m, '#c59a54', 0, 0.036, 0, 0.014, 0.028, 0.07, { seg: 6 });
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: env.TEX.glow, color: 0xffc76a, transparent: true, opacity: 0.6, depthWrite: false,
      blending: THREE.AdditiveBlending, toneMapped: false, fog: false,
    }));
    halo.position.set(0, 0.118, 0);
    halo.scale.set(0.62, 0.62, 1);
    g.add(gl.build(env.MAT.glow, { cull: true, name: 'item-core' }), m.build(env.MAT.metal, { cull: true }), halo);
    protos.core = g;
  }
  return protos;
}

const ITEM_STYLE = {
  ice: { lift: 0.015, bob: 0.008, spin: 0.25 },
  sand: { lift: 0.012, bob: 0.006, spin: 0 },
  he3: { lift: 0.02, bob: 0.016, spin: 0.75 },
  deut: { lift: 0.015, bob: 0.01, spin: 0 },
  steel: { lift: 0.012, bob: 0.006, spin: 0 },
  shell: { lift: 0.012, bob: 0.008, spin: 0.25 },
  coil: { lift: 0.018, bob: 0.012, spin: 0.9 },
  coolant: { lift: 0.012, bob: 0.008, spin: 0.35 },
  core: { lift: 0.03, bob: 0.02, spin: 1.1 },
};

// ---------------------------------------------------------------------------
// 粒子（一个 Points 批处理：蒸汽 / 火星 / 气流 / 浮尘 / 霜雾）
// ---------------------------------------------------------------------------
const PARTICLE_VERT = /* glsl */`
  attribute vec3 aColor;
  attribute vec4 aParam;   // phase, speed, size, swirl
  attribute vec3 aDrift;   // x, z, rise
  attribute float aMode;   // 0 steam/mist, 1 spark, 2 gas wisp
  attribute float aPower;
  uniform float uTime;
  uniform float uPx;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    float phase = aParam.x, speed = aParam.y, size = aParam.z, swirl = aParam.w;
    float age = fract(uTime * speed + phase);
    vec3 p = position;
    float sz = size;
    float alpha;
    if (aMode < 0.5) {
      p.x += aDrift.x * age + sin(age * 6.283 + phase * 31.0) * swirl * age;
      p.z += aDrift.z * age + cos(age * 5.1 + phase * 17.0) * swirl * 0.6 * age;
      p.y += aDrift.y * age;
      sz = size * (0.55 + age * 1.1);
      alpha = smoothstep(0.0, 0.16, age) * (1.0 - age);
    } else if (aMode < 1.5) {
      p.x += aDrift.x * age;
      p.z += aDrift.z * age;
      p.y += aDrift.y * age - 0.9 * age * age;
      sz = size * (1.0 - 0.55 * age);
      alpha = pow(max(0.0, 1.0 - age), 2.2);
    } else {
      p.x += aDrift.x * age + sin(age * 7.5 + phase * 20.0) * swirl * age;
      p.z += aDrift.z * age + cos(age * 4.7 + phase * 12.0) * swirl * age;
      p.y += aDrift.y * age;
      sz = size * (0.7 + 0.7 * age);
      alpha = smoothstep(0.0, 0.2, age) * (1.0 - age);
    }
    alpha *= aPower;
    if (alpha < 0.004) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      gl_PointSize = 0.0;
    } else {
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      gl_Position = projectionMatrix * mv;
      gl_PointSize = clamp(sz * uPx, 1.0, 420.0);
    }
    vColor = aColor;
    vAlpha = alpha;
  }
`;
const PARTICLE_FRAG = /* glsl */`
  precision highp float;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float d = length(c);
    if (d > 0.5) discard;
    float a = smoothstep(0.5, 0.02, d);
    a = a * a;
    gl_FragColor = vec4(vColor * a * vAlpha, 1.0);
  }
`;

function hexSrgb(hex) {
  const n = typeof hex === 'number' ? hex : parseInt(String(hex).replace('#', ''), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function buildParticles(env, machines, reduced) {
  const origin = [], color = [], param = [], drift = [], mode = [], power = [];
  const refs = [];
  const rnd = makeRng(5577);
  const mk = (x, y, z, c, size, o = {}) => {
    origin.push(x, y, z);
    const cc = hexSrgb(c);
    const br = o.bright ?? 1;
    color.push(cc[0] * br, cc[1] * br, cc[2] * br);
    param.push(o.phase ?? rnd(), o.speed ?? 0.35, size, o.swirl ?? 0.05);
    drift.push(o.dx ?? 0, o.dz ?? 0, o.dy ?? 0.6);
    mode.push(o.mode ?? 0);
    power.push(o.power ?? 1);
    return origin.length / 3 - 1;
  };

  // —— 环境浮尘 ——
  const dustN = reduced ? 34 : 84;
  for (let i = 0; i < dustN; i++) {
    const x = -11 + rnd() * 22, z = -9 + rnd() * 18, y = 0.15 + rnd() * 3.6;
    mk(x, y, z, rnd() > 0.3 ? '#cfeee9' : '#ffd9a8', 0.03 + rnd() * 0.05, {
      phase: rnd(), speed: 0.018 + rnd() * 0.03, swirl: 0.25 + rnd() * 0.3, dx: (rnd() - 0.5) * 0.5, dz: (rnd() - 0.5) * 0.4,
      dy: 0.5 + rnd() * 0.9, power: 0.45 + rnd() * 0.35, bright: 0.9,
    });
  }
  // —— 霜雾团（平台四周）——
  const mists = [
    [-8.0, 0.3, -4.0, 2.8], [-8.8, 0.2, 2.4, 3.3], [-3.2, 0.0, 5.8, 3.0], [2.2, 0.2, 6.2, 3.4], [7.2, 0.1, 5.6, 2.8],
    [9.2, 0.2, 2.2, 3.0], [10.0, 0.3, -2.8, 3.2], [6.0, 0.4, -6.6, 3.0], [0.4, 0.3, -6.8, 3.2], [-5.0, 0.2, -6.4, 2.8],
    [-10.4, 0.1, 0.2, 2.8], [11.6, 0.0, 1.2, 2.4],
  ];
  const mistN = reduced ? 5 : mists.length;
  for (let i = 0; i < mistN; i++) {
    const [x, y, z, s] = mists[i];
    mk(x, y, z, i % 3 === 0 ? '#d5e9d8' : '#9fe7eb', s, {
      phase: rnd(), speed: 0.016 + rnd() * 0.012, swirl: 0.5 + rnd() * 0.4, dx: (rnd() - 0.5) * 1.2, dz: (rnd() - 0.5) * 0.8,
      dy: 0.7 + rnd() * 0.8, power: 0.085 + rnd() * 0.05, bright: 0.85,
    });
  }
  // —— 矿点气流（集气矿点：始终冒金气）——
  for (const n of (LAYOUT.nodes || [])) {
    if (n.kind !== 'gas') continue;
    const cx = wx(n.x), cz = wz(n.y);
    for (let i = 0; i < 5; i++) {
      mk(cx + (rnd() - 0.5) * 0.26, 0.18 + rnd() * 0.1, cz + (rnd() - 0.5) * 0.26, i % 2 ? '#ffe188' : '#fff0b0', 0.06 + rnd() * 0.06, {
        mode: 2, phase: rnd(), speed: 0.2 + rnd() * 0.14, swirl: 0.16 + rnd() * 0.1, dx: (rnd() - 0.5) * 0.22, dz: (rnd() - 0.5) * 0.22,
        dy: 0.75 + rnd() * 0.55, power: 0.7, bright: 1.0,
      });
    }
  }

  // —— 设备粒子 ——
  for (const m of machines) {
    const start = origin.length / 3;
    const cx = wx(m.x), cz = wz(m.y);
    const add = (lx, ly, lz, c, size, o) => mk(cx + lx, ly, cz + lz, c, size, o);
    if (m.type === 'icewell') {
      for (let i = 0; i < 4; i++) add((rnd() - 0.5) * 0.26, 0.72 + rnd() * 0.08, (rnd() - 0.5) * 0.26, i % 2 ? '#a8fbf6' : '#7fe8e4', 0.05 + rnd() * 0.05, { mode: 2, phase: rnd(), speed: 0.22 + rnd() * 0.15, swirl: 0.12, dy: 0.5 + rnd() * 0.3, power: 0.7 });
    } else if (m.type === 'sandwell') {
      for (let i = 0; i < 5; i++) add((rnd() - 0.5) * 0.44, 0.62 + rnd() * 0.2, 0.16 + rnd() * 0.18, i % 2 ? '#ffb066' : '#ffd09a', 0.045 + rnd() * 0.04, { phase: rnd(), speed: 0.3 + rnd() * 0.2, swirl: 0.08, dx: (rnd() - 0.5) * 0.3, dy: 0.35 + rnd() * 0.3, power: 0.65 });
    } else if (m.type === 'gaswell') {
      for (let i = 0; i < 7; i++) add((rnd() - 0.5) * 0.2, 0.9 + rnd() * 0.12, (rnd() - 0.5) * 0.2, i % 3 ? '#ffe188' : '#fff6cf', 0.06 + rnd() * 0.07, { mode: 2, phase: rnd(), speed: 0.24 + rnd() * 0.18, swirl: 0.15 + rnd() * 0.14, dx: (rnd() - 0.5) * 0.26, dz: (rnd() - 0.5) * 0.26, dy: 0.85 + rnd() * 0.7, power: 0.85 });
      for (let i = 0; i < 4; i++) add((rnd() - 0.5) * 0.5, 0.18 + rnd() * 0.1, 0.2 + rnd() * 0.14, '#ffd77a', 0.04 + rnd() * 0.03, { mode: 2, phase: rnd(), speed: 0.16, swirl: 0.08, dy: 0.5, power: 0.5 });
    } else if (m.type === 'cracker') {
      for (let i = 0; i < 4; i++) add(0.12 + (rnd() - 0.5) * 0.12, 0.98 + rnd() * 0.08, 0.14 + (rnd() - 0.5) * 0.1, i % 2 ? '#8ff5e0' : '#c9fff4', 0.04 + rnd() * 0.04, { mode: 2, phase: rnd(), speed: 0.3 + rnd() * 0.15, swirl: 0.1, dy: 0.45 + rnd() * 0.25, power: 0.7 });
    } else if (m.type === 'arc') {
      for (let i = 0; i < 5; i++) add(-0.13 + (rnd() - 0.5) * 0.1, 1.1 + rnd() * 0.06, -0.11 + (rnd() - 0.5) * 0.1, i % 2 ? '#dcebe7' : '#b9d2ce', 0.15 + rnd() * 0.14, { phase: rnd(), speed: 0.22 + rnd() * 0.12, swirl: 0.16, dx: -0.25 + (rnd() - 0.5) * 0.3, dz: 0.08, dy: 0.9 + rnd() * 0.5, power: 0.5, bright: 0.85 });
      for (let i = 0; i < 6; i++) add((rnd() - 0.5) * 0.26, 0.42 + rnd() * 0.15, 0.4 + rnd() * 0.08, i % 2 ? '#ffcf7a' : '#ff9b4a', 0.035 + rnd() * 0.03, { mode: 1, phase: rnd(), speed: 0.45 + rnd() * 0.3, dx: (rnd() - 0.5) * 0.4, dz: 0.2 + rnd() * 0.2, dy: 0.5 + rnd() * 0.45, power: 0.9 });
    } else if (m.type === 'press') {
      for (let i = 0; i < 3; i++) add((rnd() - 0.5) * 0.3, 0.3 + rnd() * 0.1, 0.04 + rnd() * 0.12, '#efe8d8', 0.10 + rnd() * 0.08, { phase: rnd(), speed: 0.34 + rnd() * 0.16, swirl: 0.12, dx: (rnd() - 0.5) * 0.3, dy: 0.35 + rnd() * 0.25, power: 0.35, bright: 0.9 });
      for (let i = 0; i < 3; i++) add((rnd() - 0.5) * 0.3, 0.32 + rnd() * 0.1, 0.2, '#ffc27a', 0.03 + rnd() * 0.02, { mode: 1, phase: rnd(), speed: 0.5, dx: (rnd() - 0.5) * 0.35, dz: 0.15, dy: 0.3, power: 0.75 });
    } else if (m.type === 'winder') {
      for (let i = 0; i < 3; i++) add((rnd() - 0.5) * 0.3, 0.72 + rnd() * 0.12, 0.28 + rnd() * 0.06, i % 2 ? '#ffcf8a' : '#9bf7ee', 0.032 + rnd() * 0.025, { mode: 1, phase: rnd(), speed: 0.45 + rnd() * 0.2, dx: (rnd() - 0.5) * 0.3, dz: 0.1, dy: 0.3 + rnd() * 0.25, power: 0.75 });
    } else if (m.type === 'mixer') {
      for (let i = 0; i < 5; i++) add((rnd() - 0.5) * 0.44, 0.32 + rnd() * 0.2, (rnd() - 0.5) * 0.36, i % 2 ? '#d2fbf7' : '#a9f3f5', 0.12 + rnd() * 0.1, { phase: rnd(), speed: 0.22 + rnd() * 0.12, swirl: 0.16, dx: (rnd() - 0.5) * 0.5, dz: (rnd() - 0.5) * 0.4, dy: 0.38 + rnd() * 0.35, power: 0.42, bright: 0.95 });
    } else if (m.type === 'assembler') {
      for (let i = 0; i < 8; i++) add((rnd() - 0.5) * 0.36, 0.68 + rnd() * 0.2, (rnd() - 0.5) * 0.36, i % 3 === 0 ? '#8ff5ee' : (i % 2 ? '#ffcf7a' : '#ffb35c'), 0.04 + rnd() * 0.035, { mode: 1, phase: rnd(), speed: 0.36 + rnd() * 0.3, swirl: 0.2, dx: (rnd() - 0.5) * 0.75, dz: (rnd() - 0.5) * 0.75, dy: 0.65 + rnd() * 0.8, power: 0.95 });
      for (let i = 0; i < 5; i++) add(0, 0.98 + rnd() * 0.4, 0, '#9bf7ee', 0.04 + rnd() * 0.04, { mode: 2, phase: rnd(), speed: 0.3, swirl: 0.3, dx: (rnd() - 0.5) * 0.4, dz: (rnd() - 0.5) * 0.4, dy: 0.8, power: 0.65 });
    }
    const end = origin.length / 3;
    if (end > start) refs.push({ cell: m.cellIndex, start, end, bases: power.slice(start, end) });
  }

  // 出货闸的暖光尘
  for (let i = 0; i < 4; i++) {
    mk(6.0 + (rnd() - 0.5) * 0.8, 1.2 + rnd() * 0.5, 0.36 + (rnd() - 0.5) * 0.3, i % 2 ? '#ffc47a' : '#ffe4b0', 0.035 + rnd() * 0.03, { mode: 2, phase: rnd(), speed: 0.14, swirl: 0.1, dy: 0.45, power: 0.5 });
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(origin, 3));
  geo.setAttribute('aColor', new THREE.Float32BufferAttribute(color, 3));
  geo.setAttribute('aParam', new THREE.Float32BufferAttribute(param, 4));
  geo.setAttribute('aDrift', new THREE.Float32BufferAttribute(drift, 3));
  geo.setAttribute('aMode', new THREE.Float32BufferAttribute(mode, 1));
  geo.setAttribute('aPower', new THREE.Float32BufferAttribute(power, 1));
  geo.computeBoundingSphere();

  const mat = new THREE.ShaderMaterial({
    vertexShader: PARTICLE_VERT, fragmentShader: PARTICLE_FRAG,
    uniforms: { uTime: { value: 0 }, uPx: { value: 52 } },
    transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, toneMapped: false,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 18;
  points.name = 'particles';
  return { points, mat, geo, refs, count: origin.length / 3 };
}

// ---------------------------------------------------------------------------
// 传送带静态件（合并）+ 实例化带面 / 箭头 / 流光
// ---------------------------------------------------------------------------
function beltTransform(dir, cx, cz, lx, lz) {
  const th = -dir * Math.PI / 2;
  const c = Math.cos(th), s = Math.sin(th);
  return [cx + lx * c + lz * s, cz - lx * s + lz * c, th];
}

function makeBeltArrowGeo() {
  const shapes = [];
  for (const x0 of [-0.15, 0.08]) {
    const s = new THREE.Shape();
    s.moveTo(x0 - 0.105, -0.20);
    s.lineTo(x0 + 0.015, 0.0);
    s.lineTo(x0 - 0.105, 0.20);
    s.lineTo(x0 - 0.04, 0.20);
    s.lineTo(x0 + 0.09, 0.0);
    s.lineTo(x0 - 0.04, -0.20);
    s.closePath();
    shapes.push(s);
  }
  const g = new THREE.ShapeGeometry(shapes, 2);
  g.rotateX(-Math.PI / 2);
  return g;
}

// 实例化对象：一套容量 117（最大格数）
function makeBeltInstances(env) {
  const MAX = COLS * ROWS;
  const topGeo = new THREE.PlaneGeometry(0.955, 0.82);
  topGeo.rotateX(-Math.PI / 2);
  const topMat = new THREE.MeshStandardMaterial({ map: env.TEX.belt, roughness: 0.72, metalness: 0.12, color: 0xffffff });
  const top = new THREE.InstancedMesh(topGeo, topMat, MAX);
  top.count = 0; top.frustumCulled = false; top.receiveShadow = true; top.name = 'belt-tops';

  const arrowMat = new THREE.MeshBasicMaterial({
    color: 0x83f2e8, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending,
    depthWrite: false, toneMapped: false, side: THREE.DoubleSide, fog: false,
  });
  const arrow = new THREE.InstancedMesh(makeBeltArrowGeo(), arrowMat, MAX);
  arrow.count = 0; arrow.frustumCulled = false; arrow.renderOrder = 6; arrow.name = 'belt-arrows';

  const glintGeo = new THREE.PlaneGeometry(0.20, 0.055);
  glintGeo.rotateX(-Math.PI / 2);
  const glintMat = new THREE.MeshBasicMaterial({
    map: env.TEX.glow, color: 0x9ffaf0, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending,
    depthWrite: false, toneMapped: false, side: THREE.DoubleSide, fog: false,
  });
  const glint = new THREE.InstancedMesh(glintGeo, glintMat, MAX * 2);
  glint.count = 0; glint.frustumCulled = false; glint.renderOrder = 7; glint.name = 'belt-glints';

  return { top, arrow, glint };
}

// ---------------------------------------------------------------------------
// 相机数学：正交斜俯视，内容包围盒自动适配安全区；tileAtClient 用真实 Raycaster
// ---------------------------------------------------------------------------
function cameraBasis(yaw, pitch) {
  const c = Math.cos(yaw), s = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  return {
    right: { x: c, y: 0, z: -s },
    up: { x: -s * sp, y: cp, z: -c * sp },
    dir: { x: s * cp, y: sp, z: c * cp },
  };
}

function fitMetrics(yaw, pitch, safeW, safeH) {
  const b = cameraBasis(yaw, pitch);
  let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
  let gMinX = 1e9, gMaxX = -1e9, gMinY = 1e9, gMaxY = -1e9;
  for (const box of FIT_BOXES) {
    for (const x of [box.x0, box.x1]) {
      for (const z of [box.z0, box.z1]) {
        for (const y of [box.y0, box.y1]) {
          const sx = b.right.x * x + b.right.z * z;
          const sy = b.up.x * x + b.up.y * y + b.up.z * z;
          if (sx < minX) minX = sx; if (sx > maxX) maxX = sx;
          if (sy < minY) minY = sy; if (sy > maxY) maxY = sy;
        }
        const gsx = b.right.x * x + b.right.z * z;
        const gsy = b.up.x * x + b.up.z * z;
        if (gsx < gMinX) gMinX = gsx; if (gsx > gMaxX) gMaxX = gsx;
        if (gsy < gMinY) gMinY = gsy; if (gsy > gMaxY) gMaxY = gsy;
      }
    }
  }
  // 视觉重心：以地面层包围盒为主（高设备让顶边留白，但别把甲板压得太低）
  const pad = Math.min(16, Math.min(safeW, safeH) * 0.04);
  const availW = Math.max(80, safeW - pad * 2);
  const availH = Math.max(80, safeH - pad * 2);
  const ppu = Math.min(availW / (maxX - minX), availH / (maxY - minY));
  const fMidY = (minY + maxY) / 2;
  const gMidY = (gMinY + gMaxY) / 2;
  return {
    ppu,
    midX: (gMinX + gMaxX) / 2,
    midY: gMidY + (fMidY - gMidY) * 0.33,
    w: maxX - minX, h: maxY - minY,
  };
}

// ---------------------------------------------------------------------------
// createFactoryScene
// ---------------------------------------------------------------------------
export function createFactoryScene(canvas, options = {}) {
  if (!canvas || typeof canvas.getContext !== 'function') {
    throw new Error('createFactoryScene: a <canvas> element is required');
  }
  if (canvas.__dingyueFactoryScene) {
    try { canvas.__dingyueFactoryScene.dispose(); } catch { /* ignore */ }
  }

  // —— WebGL ——
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas, antialias: true, alpha: false, depth: true, stencil: false,
      powerPreference: 'high-performance', preserveDrawingBuffer: false,
    });
  } catch (err) {
    throw new Error('createFactoryScene: WebGL 初始化失败 — ' + (err && err.message ? err.message : err));
  }
  if (!renderer || !renderer.getContext()) {
    try { renderer && renderer.dispose(); } catch { /* ignore */ }
    throw new Error('createFactoryScene: WebGL 上下文不可用');
  }
  renderer.setClearColor(0x061519, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.16;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-8, 8, 6, -6, 0.5, 140);
  camera.up.set(0, 1, 0);
  camera.position.set(0, 20, 20);
  camera.lookAt(0, 0, 0);

  // —— 灯光：暖橙主光（投影） + 青蓝冷补光 + 半球环境 ——
  const hemi = new THREE.HemisphereLight(0xa8ecea, 0x3c2c22, 0.82);
  scene.add(hemi);
  const key = new THREE.DirectionalLight(0xffcf9e, 2.95);
  key.position.set(-7.5, 14.5, 8.5);
  key.target.position.set(0.2, 0, 0.1);
  scene.add(key.target);
  key.castShadow = true;
  const initialShadow = (typeof window !== 'undefined' && window.innerWidth < 720) ? 1024 : 1536;
  key.shadow.mapSize.set(initialShadow, initialShadow);
  key.shadow.camera.left = -11.5;
  key.shadow.camera.right = 11.5;
  key.shadow.camera.top = 10.5;
  key.shadow.camera.bottom = -10.5;
  key.shadow.camera.near = 2;
  key.shadow.camera.far = 46;
  key.shadow.bias = -0.00055;
  key.shadow.normalBias = 0.028;
  key.shadow.camera.updateProjectionMatrix();
  scene.add(key);

  const fill = new THREE.DirectionalLight(0x62d5e2, 0.72);
  fill.position.set(9, 9, -8);
  scene.add(fill);
  const rim = new THREE.DirectionalLight(0xffb47e, 0.55);
  rim.position.set(5, 6, -11);
  scene.add(rim);

  const pAssembler = new THREE.PointLight(0xffb45c, 0.0, 5.0, 2.0);
  pAssembler.position.set(wx(10), 1.0, wz(4));
  const pDock = new THREE.PointLight(0xffa85a, 2.0, 4.8, 2.0);
  pDock.position.set(6.0, 1.25, 0.55);
  scene.add(pAssembler, pDock);

  // —— 纹理 ——
  const TEX = {};
  TEX.glow = texFromCanvas(makeGlowCanvas(), { aniso: 2 });
  TEX.hazard = texFromCanvas(makeHazardCanvas(), { repeat: true, aniso: 8 });
  TEX.belt = texFromCanvas(makeBeltCanvas(), { repeat: true, aniso: 8 });
  TEX.hover = texFromCanvas(makeHoverCanvas(), { aniso: 4 });
  TEX.selected = texFromCanvas(makeSelectedCanvas(), { aniso: 4 });
  TEX.hint = texFromCanvas(makeHintCanvas(), { aniso: 4 });
  TEX.arrow = texFromCanvas(makeArrowCanvas(), { aniso: 4 });
  TEX.beam = texFromCanvas(makeBeamCanvas(), { aniso: 2 });
  TEX.terrain = texFromCanvas(makeTerrainCanvas(), { aniso: 4 });
  TEX.softShadow = texFromCanvas(makeSoftShadowCanvas(), { aniso: 2 });
  TEX.names = {};
  const machineTypes = Object.keys(MACHINES).filter((k) => k !== 'belt');
  for (let i = 0; i < machineTypes.length; i++) {
    const t = machineTypes[i];
    TEX.names[t] = texFromCanvas(makeMachineNameCanvas(MACHINES[t], i), { aniso: 4 });
  }
  const signCanvas = mkCanvas(DOCK_SIGN_W, DOCK_SIGN_H);
  const signCtx = signCanvas.getContext('2d');
  drawDockSign(signCtx, 0, 0);
  TEX.sign = texFromCanvas(signCanvas, { aniso: 8 });
  TEX.signCtx = signCtx;

  // —— 共享材质 ——
  const MAT = {};
  MAT.paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.56, metalness: 0.16 });
  MAT.metal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.62 });
  MAT.glass = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.1, metalness: 0.05, transparent: true, opacity: 0.44,
    depthWrite: false, side: THREE.DoubleSide,
  });
  MAT.glow = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, fog: false });
  MAT.rock = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.06 });
  MAT.silhouette = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, fog: false });
  MAT.skyGlow = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, fog: false });
  MAT.hazard = new THREE.MeshStandardMaterial({ map: TEX.hazard, color: 0xffffff, roughness: 0.64, metalness: 0.12, side: THREE.DoubleSide });
  MAT.cat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, metalness: 0.0 });
  MAT.catPlain = new THREE.MeshStandardMaterial({ color: 0xf3eee2, roughness: 0.94, metalness: 0.0 });
  MAT.catTin = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.36, metalness: 0.62 });
  MAT.needle = new THREE.MeshBasicMaterial({ color: 0x1c2827, toneMapped: false, fog: false });
  MAT.signFrame = new THREE.MeshStandardMaterial({ color: 0x203f42, roughness: 0.5, metalness: 0.32 });
  MAT.pick = new THREE.MeshBasicMaterial({ visible: false });
  MAT.name = {};
  for (const t of machineTypes) {
    MAT.name[t] = new THREE.MeshBasicMaterial({ map: TEX.names[t], transparent: true, alphaTest: 0.06, toneMapped: false, fog: false });
  }
  const SHARED = new Set([...Object.values(MAT).filter((m) => m && m.isMaterial), ...Object.values(MAT.name)]);
  const env = { TEX, MAT };

  // —— 静态世界 ——
  const backdrop = buildBackdrop();
  scene.add(backdrop.mesh);
  scene.add(buildTerrain(env));
  scene.add(buildDeck(env));
  const nodes = buildNodes(env);
  scene.add(nodes.group);
  const dock = buildDock(env);
  scene.add(dock.group);
  const catView = buildCat(env);
  scene.add(catView.group);
  const sky = buildSkyline(env);
  scene.add(sky.group);
  const skyHaloBase = sky.halos.map((h) => h.material.opacity);

  // —— 拾取层（layer 1，不可见；Raycaster 仍可命中）——
  const pickGroup = new THREE.Group();
  pickGroup.name = 'pick';
  scene.add(pickGroup);
  const pickMat = MAT.pick;
  const pickListBase = [];
  const groundPick = new THREE.Mesh(new THREE.BoxGeometry(COLS, 0.02, ROWS), pickMat);
  groundPick.position.set(0, 0.01, 0);
  groundPick.userData.ground = true;
  groundPick.layers.set(PICK_LAYER);
  groundPick.visible = false;
  pickGroup.add(groundPick);
  pickListBase.push(groundPick);
  const dockPickMeshes = [];
  for (const [x0, y0, z0, x1, y1, z1] of DOCK_PICK_BOXES) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), pickMat);
    m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    m.userData.tile = { x: LAYOUT.dock.x, y: LAYOUT.dock.y };
    m.layers.set(PICK_LAYER);
    m.visible = false;
    pickGroup.add(m);
    dockPickMeshes.push(m);
  }
  const nodePickMeshes = [];
  for (const n of (LAYOUT.nodes || [])) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.4, 0.84), pickMat);
    m.position.set(wx(n.x), 0.2, wz(n.y));
    m.userData.tile = { x: n.x, y: n.y };
    m.layers.set(PICK_LAYER);
    m.visible = false;
    pickGroup.add(m);
    nodePickMeshes.push(m);
  }
  let machinePickMeshes = [];
  let pickList = pickListBase.slice();
  const raycaster = new THREE.Raycaster();
  raycaster.layers.set(PICK_LAYER);
  const ndcVec = new THREE.Vector2();

  // —— 交互覆盖层 ——
  const overlayGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  function makeOverlay(tex, colorHex, size, order) {
    const g = new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2);
    const m = new THREE.MeshBasicMaterial({
      map: tex, color: colorHex, transparent: true, opacity: 1, depthTest: false, depthWrite: false,
      toneMapped: false, side: THREE.DoubleSide, fog: false,
    });
    const mesh = new THREE.Mesh(g, m);
    mesh.renderOrder = order;
    mesh.frustumCulled = false;
    mesh.visible = false;
    scene.add(mesh);
    return mesh;
  }
  const hoverMesh = makeOverlay(TEX.hover, 0xefe5cf, 1.0, 42);
  const selectedMesh = makeOverlay(TEX.selected, 0xffb347, 1.08, 41);

  const MAX_CELLS = COLS * ROWS;
  const hintMat = new THREE.MeshBasicMaterial({
    map: TEX.hint, color: 0x8ff0e6, transparent: true, opacity: 0.34, depthTest: false, depthWrite: false,
    toneMapped: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
  });
  const hintInst = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.40, 0.40).rotateX(-Math.PI / 2), hintMat, MAX_CELLS);
  hintInst.count = 0; hintInst.frustumCulled = false; hintInst.renderOrder = 31; hintInst.visible = false; hintInst.name = 'build-hints';
  scene.add(hintInst);

  const pathMat = new THREE.MeshBasicMaterial({
    map: TEX.arrow, color: 0xffffff, transparent: true, opacity: 0.86, depthTest: false, depthWrite: false,
    toneMapped: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
  });
  const pathInst = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), pathMat, MAX_CELLS);
  pathInst.count = 0; pathInst.frustumCulled = false; pathInst.renderOrder = 38; pathInst.visible = false; pathInst.name = 'path-preview';
  pathInst.setColorAt(0, new THREE.Color(0xffffff));
  if (pathInst.instanceColor) pathInst.instanceColor.needsUpdate = true;
  scene.add(pathInst);

  // —— 传送带实例 & 静态框架 ——
  const beltInst = makeBeltInstances(env);
  scene.add(beltInst.top, beltInst.arrow, beltInst.glint);
  let beltFrameGroup = new THREE.Group();
  beltFrameGroup.name = 'belt-frames';
  scene.add(beltFrameGroup);
  let beltCells = [];

  // —— 设备 / 物料 / 指示灯 ——
  const machineRoot = new THREE.Group();
  machineRoot.name = 'machines';
  scene.add(machineRoot);
  const machineViews = new Map(); // cellIndex → view record
  let machineList = [];

  const lampGeo = new THREE.SphereGeometry(1, 8, 6);
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, fog: false });
  const outLamps = new THREE.InstancedMesh(lampGeo, lampMat, 64);
  outLamps.count = 0;
  outLamps.frustumCulled = false;
  outLamps.name = 'out-lamps';
  outLamps.setColorAt(0, new THREE.Color(0x234447));
  scene.add(outLamps);

  const itemProtos = buildItemProtos(env);
  const itemRoot = new THREE.Group();
  itemRoot.name = 'items';
  scene.add(itemRoot);
  const itemPool = {};
  for (const t of Object.keys(itemProtos)) itemPool[t] = [];
  const items = new Map(); // uid → entry

  const dummy = new THREE.Object3D();
  const tmpColor = new THREE.Color();
  const tmpColor2 = new THREE.Color();

  // —— 状态 ——
  const state = {
    factory: null, time: 0, anim: 0, frame: 0,
    running: false, disposed: false, reduced: !!options.reducedMotion,
    hover: null, selected: null, hintKeys: [], pathCells: [],
    ppu: 50, fitPpu: 50, dockFlash: 0, lastTotal: 0, lastCore: 0, deliveredKnown: false,
    particleCount: 0, signature: '',
  };
  if (typeof window !== 'undefined' && window.matchMedia) {
    try {
      const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
      if (mq.matches) state.reduced = true;
    } catch { /* ignore */ }
  }

  // —— 视口 / 相机 ——
  const view = { w: 1, h: 1, dpr: 1, mobile: false };
  const cam = { yaw: CAM_WIDE.yaw, pitch: CAM_WIDE.pitch, zoom: 1, tYaw: CAM_WIDE.yaw, tPitch: CAM_WIDE.pitch, tZoom: 1 };
  let preset = CAM_WIDE;
  let layoutMode = null;
  let safeOverride = null;
  if (options.safeArea && typeof options.safeArea === 'object') {
    safeOverride = { left: +options.safeArea.left || 0, right: +options.safeArea.right || 0, top: +options.safeArea.top || 0, bottom: +options.safeArea.bottom || 0 };
  }
  let safeRect = { left: 200, right: 300, top: 64, bottom: 8, x: 200, y: 64, w: 940, h: 828, cx: 670, cy: 478 };

  function computeSafeRect(w, h) {
    let ins;
    if (safeOverride) ins = safeOverride;
    else if (w < 720) ins = { left: 8, right: 8, top: 70, bottom: 220 };
    else if (w < 1100) ins = { left: Math.min(180, Math.round(w * 0.14)), right: Math.min(240, Math.round(w * 0.2)), top: 64, bottom: 8 };
    else ins = { left: 200, right: 300, top: 64, bottom: 8 };
    const left = clamp(ins.left || 0, 0, Math.max(0, w - 120));
    const right = clamp(ins.right || 0, 0, Math.max(0, w - left - 120));
    const top = clamp(ins.top || 0, 0, Math.max(0, h - 120));
    const bottom = clamp(ins.bottom || 0, 0, Math.max(0, h - top - 120));
    const rw = Math.max(100, w - left - right);
    const rh = Math.max(100, h - top - bottom);
    return { left, right, top, bottom, x: left, y: top, w: rw, h: rh, cx: left + rw / 2, cy: top + rh / 2 };
  }

  function applyCamera() {
    const w = Math.max(1, view.w), h = Math.max(1, view.h);
    const b = cameraBasis(cam.yaw, cam.pitch);
    const m = fitMetrics(cam.yaw, cam.pitch, safeRect.w, safeRect.h);
    const ppu = m.ppu * cam.zoom;
    const dxPx = safeRect.cx - w / 2;
    const dyPx = safeRect.cy - h / 2;
    const fr = m.midX - dxPx / ppu;
    const fu = m.midY + dyPx / ppu;
    const fx = b.right.x * fr + b.up.x * fu;
    const fy = b.right.y * fr + b.up.y * fu;
    const fz = b.right.z * fr + b.up.z * fu;
    camera.position.set(fx + b.dir.x * CAM_DIST, fy + b.dir.y * CAM_DIST, fz + b.dir.z * CAM_DIST);
    camera.up.set(0, 1, 0);
    camera.lookAt(fx, fy, fz);
    camera.left = -BASE_HALF_H * (w / h);
    camera.right = BASE_HALF_H * (w / h);
    camera.top = BASE_HALF_H;
    camera.bottom = -BASE_HALF_H;
    camera.zoom = (ppu * 2 * BASE_HALF_H) / h;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    state.ppu = ppu;
    state.fitPpu = m.ppu;
  }

  function measure() {
    let w = canvas.clientWidth || 0, h = canvas.clientHeight || 0;
    if (!w || !h) {
      const r = canvas.getBoundingClientRect();
      w = w || Math.round(r.width) || (typeof window !== 'undefined' ? window.innerWidth : 1280);
      h = h || Math.round(r.height) || (typeof window !== 'undefined' ? window.innerHeight : 800);
    }
    return { w: Math.max(1, Math.round(w)), h: Math.max(1, Math.round(h)) };
  }

  function resize() {
    if (state.disposed) return;
    const { w, h } = measure();
    const dpr = Math.min((typeof window !== 'undefined' && window.devicePixelRatio) || 1, 2);
    const mode = w < 720 ? 'phone' : 'wide';
    view.w = w; view.h = h; view.dpr = dpr; view.mobile = mode === 'phone';
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    safeRect = computeSafeRect(w, h);
    if (mode !== layoutMode) {
      layoutMode = mode;
      preset = mode === 'phone' ? CAM_PHONE : CAM_WIDE;
      cam.yaw = cam.tYaw = preset.yaw;
      cam.pitch = cam.tPitch = preset.pitch;
      cam.zoom = cam.tZoom = preset.zoom;
    }
    const wantShadow = mode === 'phone' ? 1024 : 1536;
    if (key.shadow.mapSize.x !== wantShadow) {
      key.shadow.mapSize.set(wantShadow, wantShadow);
      if (key.shadow.map) { key.shadow.map.dispose(); key.shadow.map = null; }
      key.shadow.camera.updateProjectionMatrix();
    }
    applyCamera();
    requestFrame();
  }

  // —— 工具：释放视图资源（不动共享材质）——
  function disposeView(root) {
    root.traverse((o) => {
      if (o.geometry) { try { o.geometry.dispose(); } catch { /* ignore */ } }
      if (o.material) {
        const ms = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of ms) { if (m && !SHARED.has(m)) { try { m.dispose(); } catch { /* ignore */ } } }
      }
    });
  }

  // 矩阵辅助
  function setInst(mesh, i, x, y, z, ry, s = 1) {
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, ry, 0);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  }

  // —— 清单 / 重建 ——
  let particleObj = null;
  let powerState = new Map();

  function makeSignature(f) {
    if (!f || !Array.isArray(f.cells)) return 'none';
    let s = '';
    for (const c of f.cells) {
      if (c.machine) s += `${c.x},${c.y}:M:${c.machine.id}:${c.machine.type};`;
      if (c.belt) s += `${c.x},${c.y}:B:${c.belt.dir};`;
    }
    return s;
  }

  function rebuildBelts(f) {
    if (beltFrameGroup.parent) beltFrameGroup.parent.remove(beltFrameGroup);
    disposeView(beltFrameGroup);
    while (beltFrameGroup.children.length) beltFrameGroup.remove(beltFrameGroup.children[0]);
    beltFrameGroup = new THREE.Group();
    beltFrameGroup.name = 'belt-frames';
    scene.add(beltFrameGroup);
    beltCells = [];
    const p = new Batch(), m = new Batch();
    const cells = f && Array.isArray(f.cells) ? f.cells : [];
    for (const c of cells) {
      if (!c.belt) continue;
      const dir = ((c.belt.dir | 0) + 4) % 4;
      const cx = wx(c.x), cz = wz(c.y);
      const d = DIRS[dir];
      beltCells.push({ x: c.x, y: c.y, cx, cz, dir, dx: d.x, dz: d.y });
    }
    const n = beltCells.length;
    const qx = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
    const qy = new THREE.Quaternion();
    const yAxis = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < n; i++) {
      const b = beltCells[i];
      const th = -b.dir * Math.PI / 2;
      const cos = Math.cos(th), sin = Math.sin(th);
      const put = (batch, col, lx, ly, lz, w, h, d, extra = {}) => {
        const X = b.cx + lx * cos + lz * sin;
        const Z = b.cz - lx * sin + lz * cos;
        bBox(batch, col, X, ly, Z, w, h, d, { ry: th, ...extra });
      };
      // 底槽
      put(p, '#10282b', 0, 0.066, 0, 0.975, 0.075, 0.84);
      // 两侧铆边
      for (const sz of [-1, 1]) {
        put(p, '#234649', 0, 0.086, sz * 0.438, 0.985, 0.13, 0.068);
        put(m, '#c2b28c', 0, 0.158, sz * 0.438, 0.985, 0.024, 0.052);
        put(p, '#ff8a3d', -0.45, 0.158, sz * 0.438, 0.065, 0.026, 0.058);
        put(p, '#ff8a3d', 0.45, 0.158, sz * 0.438, 0.065, 0.026, 0.058);
        for (const lx of [-0.26, 0.0, 0.26]) put(m, '#e0d2ab', lx, 0.17, sz * 0.438, 0.036, 0.012, 0.036);
      }
      // 端部滚筒（沿带面宽度方向 = 局部 Z）
      qy.setFromAxisAngle(yAxis, th);
      const qRoll = qy.clone().multiply(qx);
      for (const lx of [-0.462, 0.462]) {
        const X = b.cx + lx * cos, Z = b.cz - lx * sin;
        m.add(new THREE.CylinderGeometry(0.055, 0.055, 0.79, 10, 1, false), '#597372', { x: X, y: 0.098, z: Z, quat: qRoll });
      }
      // 四角小端片
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) put(p, '#d8c9a6', sx * 0.48, 0.075, sz * 0.42, 0.03, 0.10, 0.075);
    }
    if (!p.empty) beltFrameGroup.add(p.build(env.MAT.paint, { cast: true, receive: true, cull: true, name: 'belt-frame-paint' }));
    if (!m.empty) beltFrameGroup.add(m.build(env.MAT.metal, { cast: true, receive: true, cull: true, name: 'belt-frame-metal' }));

    beltInst.top.count = n;
    beltInst.arrow.count = n;
    beltInst.glint.count = n * 2;
    for (let i = 0; i < n; i++) {
      const b = beltCells[i];
      const th = -b.dir * Math.PI / 2;
      setInst(beltInst.top, i, b.cx, BELT_TOP, b.cz, th, 1);
      setInst(beltInst.arrow, i, b.cx, 0.129, b.cz, th, 1);
    }
    beltInst.top.instanceMatrix.needsUpdate = true;
    beltInst.arrow.instanceMatrix.needsUpdate = true;
    beltInst.arrow.visible = n > 0;
    beltInst.glint.visible = n > 0;
    beltInst.top.visible = n > 0;
  }

  function rebuild(factory) {
    // —— 清掉旧设备视图 & 拾取盒 ——
    for (const v of machineViews.values()) {
      machineRoot.remove(v.group);
      disposeView(v.group);
    }
    machineViews.clear();
    machineList = [];
    for (const m of machinePickMeshes) { pickGroup.remove(m); m.geometry.dispose(); }
    machinePickMeshes = [];

    const cells = factory && Array.isArray(factory.cells) ? factory.cells : [];
    let lampBase = 0;
    let machineIdx = 0;

    for (let ci = 0; ci < cells.length; ci++) {
      const cell = cells[ci];
      const m = cell && cell.machine;
      if (!m) continue;
      const def = MACHINES[m.type];
      const builder = MACHINE_BUILDERS[m.type];
      if (!def || !builder) continue;
      const cx = wx(cell.x), cz = wz(cell.y);
      const view = builder(env);
      view.group.position.set(cx, 0, cz);
      view.group.name = `machine-${m.type}-${cell.x}-${cell.y}`;
      // 名牌（共用材质；贴在底座前沿的斜面上）
      const ng = new THREE.PlaneGeometry(0.56, 0.14);
      const nm = new THREE.Mesh(ng, MAT.name[m.type]);
      nm.position.set(0, 0.245, 0.405);
      nm.rotation.x = -0.16;
      nm.renderOrder = 3;
      view.group.add(nm);
      machineRoot.add(view.group);

      // 出料指示灯（4 个）
      const lampArr = [];
      for (let k = 0; k < 4; k++) {
        const lx = -0.105 + k * 0.07;
        setInst(outLamps, lampBase + k, cx + lx, 0.138, cz + 0.362, 0, 0.030);
        outLamps.setColorAt(lampBase + k, tmpColor.setHex(0x234447));
        lampArr.push(lampBase + k);
      }

      // 拾取盒
      const pickM = new THREE.Mesh(new THREE.BoxGeometry(0.86, view.height, 0.86), pickMat);
      pickM.position.set(cx, view.height / 2, cz);
      pickM.userData.tile = { x: cell.x, y: cell.y };
      pickM.layers.set(PICK_LAYER);
      pickM.visible = false;
      pickGroup.add(pickM);
      machinePickMeshes.push(pickM);

      const rec = {
        cellIndex: ci, x: cell.x, y: cell.y, cx, cz, type: m.type, def,
        ...view, lampBase, prevState: '', info: null,
      };
      machineViews.set(ci, rec);
      machineList.push(rec);
      lampBase += 4;
      machineIdx++;
    }
    outLamps.count = lampBase;
    outLamps.instanceMatrix.needsUpdate = true;
    if (outLamps.instanceColor) outLamps.instanceColor.needsUpdate = true;

    // 矿点中心显隐：装采集器后隐藏中心矿脉，露出四角
    for (const [k, cg] of nodes.centers) {
      const [nx, ny] = k.split(',').map(Number);
      const c = cells[ny * COLS + nx];
      cg.visible = !(c && c.machine);
    }

    rebuildBelts(factory);

    pickList = [...pickListBase, ...dockPickMeshes, ...nodePickMeshes, ...machinePickMeshes];
    pickGroup.updateMatrixWorld(true);

    // 粒子重建
    if (particleObj) {
      scene.remove(particleObj.points);
      particleObj.geo.dispose();
      particleObj.mat.dispose();
      particleObj = null;
    }
    particleObj = buildParticles(env, machineList.map((r) => ({ x: r.x, y: r.y, type: r.type, cellIndex: r.cellIndex })), state.reduced);
    scene.add(particleObj.points);
    state.particleCount = particleObj.count;
    powerState = new Map();

    state.signature = makeSignature(factory);
  }

  function bind(factory) {
    if (state.disposed) return;
    state.factory = factory || null;
    const sig = makeSignature(state.factory);
    if (sig !== state.signature || (state.factory && machineViews.size === 0 && state.signature === '')) {
      rebuild(state.factory);
    }
    // 初始 / 切换状态时同步出货计数（不闪）
    syncDelivered(false);
    requestFrame();
  }

  function syncDelivered(allowFlash) {
    const d = state.factory && state.factory.delivered ? state.factory.delivered : null;
    let total = 0, core = 0;
    if (d) {
      for (const k in d) { const v = +d[k] || 0; total += v; }
      core = +d.core || 0;
    }
    if (!state.deliveredKnown || total !== state.lastTotal || core !== state.lastCore) {
      if (allowFlash && state.deliveredKnown && total > state.lastTotal) state.dockFlash = 1;
      state.lastTotal = total;
      state.lastCore = core;
      state.deliveredKnown = true;
      dock.redraw(total, core);
    }
  }

  // —— 物料池 ——
  function spawnItem(type, uid) {
    const proto = itemProtos[type];
    if (!proto) return null;
    let g = itemPool[type].pop();
    if (!g) {
      g = proto.clone(true);
      g.name = `item-${type}`;
      itemRoot.add(g);
    }
    g.visible = true;
    g.scale.setScalar(0.001);
    const st = ITEM_STYLE[type] || { lift: 0.012, bob: 0.008, spin: 0.2 };
    return {
      uid, type, group: g, age: 0, die: 0, seen: true,
      x: 0, z: 0, phase: (hashUid(uid) % 628) / 100,
    };
  }
  function hashUid(uid) {
    let h = 2166136261;
    const s = String(uid);
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function releaseItem(e) {
    e.group.visible = false;
    const pool = itemPool[e.type] || (itemPool[e.type] = []);
    if (pool.length < 32) pool.push(e.group);
  }

  function updateItems(dt) {
    const f = state.factory;
    if (f && Array.isArray(f.cells)) {
      for (const cell of f.cells) {
        const b = cell.belt;
        if (!b || !b.item) continue;
        const it = b.item;
        const uid = it.uid != null ? it.uid : `${cell.x},${cell.y},${it.type}`;
        let e = items.get(uid);
        if (!e) {
          e = spawnItem(it.type, uid);
          if (!e) continue;
          items.set(uid, e);
        }
        const d = DIRS[((b.dir | 0) + 4) % 4];
        const p = clamp(+it.p || 0, 0, 1.2);
        e.x = wx(cell.x) + d.x * p;
        e.z = wz(cell.y) + d.y * p;
        e.seen = true;
      }
    }
    const t = state.anim;
    for (const [uid, e] of items) {
      const st = ITEM_STYLE[e.type] || { lift: 0.012, bob: 0.008, spin: 0.2 };
      if (e.seen) {
        e.age = Math.min(1, e.age + dt);
        e.die = 0;
        const grow = smoothstep(0, 0.16, e.age);
        const s = (0.5 + 0.5 * grow) * 1.17;
        const bob = Math.sin(t * 2.4 + e.phase) * st.bob;
        e.group.position.set(e.x, BELT_TOP + st.lift + 0.01 + bob, e.z);
        e.group.scale.setScalar(s);
        if (st.spin) e.group.rotation.y = t * st.spin * (state.reduced ? 0.5 : 1) + e.phase;
        e.seen = false;
      } else {
        e.die += dt;
        if (e.die >= 0.17) {
          releaseItem(e);
          items.delete(uid);
          continue;
        }
        const k = 1 - e.die / 0.17;
        e.group.scale.setScalar(Math.max(0.001, k * 1.17));
        e.group.position.y += dt * 0.22;
      }
    }
    // 物品上限保护
    if (items.size > 90) { /* factory 最多 ~117 个带格，正常不会触发 */ }
  }

  // —— 设备每帧状态 + 灯 ——
  function updateMachines(dt) {
    const f = state.factory;
    const cells = f && Array.isArray(f.cells) ? f.cells : null;
    let asmInfo = null;
    let lampsDirty = false;
    if (cells) {
      for (const rec of machineList) {
        const m = cells[rec.cellIndex] && cells[rec.cellIndex].machine;
        if (!m) continue;
        const def = MACHINES[m.type] || rec.def;
        const outCount = m.out ? (m.out.count | 0) : 0;
        let missing = false;
        if (def && def.input) {
          for (const k in def.input) {
            if ((m.input && (m.input[k] | 0)) < def.input[k]) missing = true;
          }
        }
        const blocked = outCount >= OUTPUT_CAP;
        const st = blocked ? 'blocked' : missing ? 'wait' : 'run';
        const p = clamp(+m.progress || 0, 0, 1);
        const info = { state: st, active: st === 'run', p, out: outCount };
        rec.info = info;
        rec.tick(state.anim, dt, info);
        if (rec.type === 'assembler') asmInfo = info;

        if (rec.prevState !== st) {
          rec.prevState = st;
          // 更新该设备粒子活跃度
          const factor = st === 'run' ? 1 : st === 'blocked' ? 0.62 : 0.34;
          if (particleObj) {
            for (const ref of particleObj.refs) {
              if (ref.cell !== rec.cellIndex) continue;
              const arr = particleObj.geo.attributes.aPower.array;
              for (let i = ref.start; i < ref.end; i++) arr[i] = (ref.bases[i - ref.start] ?? 1) * factor;
            }
            particleObj.geo.attributes.aPower.needsUpdate = true;
          }
        }

        // 4 个出料灯颜色
        if (outCount !== rec.prevOut || rec.prevLampState !== st) {
          rec.prevOut = outCount;
          rec.prevLampState = st;
          for (let k = 0; k < 4; k++) {
            if (k < outCount) {
              tmpColor.setHex(st === 'blocked' ? 0xff6f3c : 0xffdfa6);
            } else {
              tmpColor.setHex(st === 'wait' ? 0x1a373a : 0x264649);
            }
            outLamps.setColorAt(rec.lampBase + k, tmpColor);
          }
          lampsDirty = true;
        }
      }
    }
    if (lampsDirty && outLamps.instanceColor) outLamps.instanceColor.needsUpdate = true;

    // 堵料时灯缓闪（即使状态未变也要闪）
    let anyBlocked = false;
    for (const rec of machineList) if (rec.info && rec.info.state === 'blocked') { anyBlocked = true; break; }
    if (anyBlocked && outLamps.instanceColor) {
      const ph = 0.5 + 0.5 * Math.sin(state.anim * 6.4);
      for (const rec of machineList) {
        const info = rec.info;
        if (!info || info.state !== 'blocked') continue;
        for (let k = 0; k < 4; k++) {
          tmpColor.setHex(ph > 0.45 ? 0xff8045 : 0xffc56a);
          outLamps.setColorAt(rec.lampBase + k, tmpColor);
        }
      }
      outLamps.instanceColor.needsUpdate = true;
    }

    // 总装台点光
    if (asmInfo) {
      const k = asmInfo.state === 'run' ? 0.7 + 0.3 * asmInfo.p : asmInfo.state === 'blocked' ? 0.45 : 0.25;
      pAssembler.intensity = 2.0 + 6.8 * k + 1.0 * Math.sin(state.anim * 4.2);
    } else {
      pAssembler.intensity = 0;
    }
  }

  // —— 传送带流光 / 纹理 ——
  const glintQ = new THREE.Quaternion();
  const yAxisVec = new THREE.Vector3(0, 1, 0);
  function updateBelts(dt) {
    TEX.belt.offset.x = (TEX.belt.offset.x - dt * (state.reduced ? 0.7 : 1.5)) % 1;
    const t = state.anim;
    beltInst.arrow.material.opacity = 0.42 + 0.12 * Math.sin(t * 1.7) + (beltCells.length ? 0.06 : 0);
    if (!beltCells.length) {
      if (beltInst.glint.count) beltInst.glint.count = 0;
      return;
    }
    beltInst.glint.count = beltCells.length * 2;
    for (let i = 0; i < beltCells.length; i++) {
      const b = beltCells[i];
      glintQ.setFromAxisAngle(yAxisVec, -b.dir * Math.PI / 2);
      for (let k = 0; k < 2; k++) {
        const s = fract(t * (state.reduced ? 0.2 : 0.42) + i * 0.37 + k * 0.5);
        const lx = -0.48 + s * 0.96;
        dummy.position.set(b.cx + b.dx * lx, 0.132, b.cz + b.dz * lx);
        dummy.quaternion.copy(glintQ);
        const sc = 0.55 + 0.45 * Math.sin(Math.PI * s);
        dummy.scale.set(sc, 1, sc);
        dummy.updateMatrix();
        beltInst.glint.setMatrixAt(i * 2 + k, dummy.matrix);
      }
    }
    beltInst.glint.instanceMatrix.needsUpdate = true;
  }

  // —— 覆盖层动画 ——
  function updateOverlays() {
    const t = state.anim;
    if (hoverMesh.visible) hoverMesh.material.opacity = 0.86 + 0.10 * Math.sin(t * 3.2);
    if (selectedMesh.visible) selectedMesh.material.opacity = 0.82 + 0.14 * Math.sin(t * 2.4);
    if (hintInst.visible) hintMat.opacity = 0.28 + 0.14 * (0.5 + 0.5 * Math.sin(t * 2.0));
    if (pathInst.visible) pathMat.opacity = 0.78 + 0.14 * Math.sin(t * 3.4);
  }

  // —— 每帧 ——
  function step(dt) {
    state.frame++;
    const realDt = clamp(dt, 0, 0.09);
    const animDt = realDt * (state.reduced ? 0.55 : 1);
    state.anim += animDt;

    // 相机阻尼
    const lam = 11;
    if (Math.abs(cam.yaw - cam.tYaw) > 0.0004) cam.yaw = damp(cam.yaw, cam.tYaw, lam, realDt); else cam.yaw = cam.tYaw;
    if (Math.abs(cam.pitch - cam.tPitch) > 0.0004) cam.pitch = damp(cam.pitch, cam.tPitch, lam, realDt); else cam.pitch = cam.tPitch;
    if (Math.abs(cam.zoom - cam.tZoom) > 0.0004) cam.zoom = damp(cam.zoom, cam.tZoom, 9, realDt); else cam.zoom = cam.tZoom;
    applyCamera();

    const t = state.anim;

    // 背景
    backdrop.uniforms.uTime.value = t;
    backdrop.uniforms.uAspect.value = view.w / Math.max(1, view.h);
    backdrop.uniforms.uPhone.value = view.mobile ? 1 : 0;

    // 出货 / 标牌
    syncDelivered(true);
    state.dockFlash = Math.max(0, state.dockFlash - realDt * 1.25);
    dock.update(t, state.dockFlash);
    pDock.intensity = 1.6 + 3.6 * state.dockFlash + 0.25 * Math.sin(t * 2.1);

    // 小锡 & 远景灯
    catView.update(t, state.reduced);
    for (let i = 0; i < sky.halos.length; i++) {
      sky.halos[i].material.opacity = skyHaloBase[i] * (0.86 + 0.14 * Math.sin(t * 0.7 + i * 1.7));
    }

    updateMachines(animDt);
    updateItems(animDt);
    updateBelts(animDt);
    updateOverlays();

    if (particleObj) {
      particleObj.mat.uniforms.uTime.value = t;
      particleObj.mat.uniforms.uPx.value = state.ppu * view.dpr;
    }
  }

  // —— 渲染循环 ——
  let raf = 0;
  let pendingRaf = 0;
  let lastTs = 0;

  function renderNow() {
    renderer.render(scene, camera);
  }

  function requestFrame() {
    if (state.running || state.disposed || pendingRaf) return;
    pendingRaf = requestAnimationFrame(() => {
      pendingRaf = 0;
      if (state.running || state.disposed) return;
      try { step(1 / 60); renderNow(); } catch (err) { console.error('[factoryScene] frame error', err); }
    });
  }

  function frame(ts) {
    raf = 0;
    if (!state.running || state.disposed) return;
    raf = requestAnimationFrame(frame);
    const sec = ts / 1000;
    let dt = lastTs ? sec - lastTs : 1 / 60;
    lastTs = sec;
    if (!(dt > 0)) dt = 1 / 60;
    dt = Math.min(dt, 0.09);
    try {
      step(dt);
      renderNow();
    } catch (err) {
      console.error('[factoryScene] frame error', err);
    }
  }

  function start() {
    if (state.disposed || state.running) return;
    if (pendingRaf) { cancelAnimationFrame(pendingRaf); pendingRaf = 0; }
    state.running = true;
    lastTs = 0;
    try { step(1 / 60); renderNow(); } catch (err) { console.error('[factoryScene] start error', err); }
    raf = requestAnimationFrame(frame);
  }

  function stop() {
    state.running = false;
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    lastTs = 0;
  }

  // —— 坐标换算 ——
  function projectClient(x, y, z) {
    applyCamera();
    const v = new THREE.Vector3(x, y, z).project(camera);
    const rect = canvas.getBoundingClientRect();
    return {
      x: rect.left + (v.x * 0.5 + 0.5) * rect.width,
      y: rect.top + (-v.y * 0.5 + 0.5) * rect.height,
    };
  }

  function tileToClient(x, y) {
    return projectClient(wx(x), 0.02, wz(y));
  }

  function tileAtClient(clientX, clientY) {
    if (state.disposed) return null;
    const rect = canvas.getBoundingClientRect();
    if (!(rect.width > 0) || !(rect.height > 0)) return null;
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -(((clientY - rect.top) / rect.height) * 2 - 1);
    if (nx < -1.05 || nx > 1.05 || ny < -1.05 || ny > 1.05) return null;
    applyCamera();
    // 新建/重建后的拾取盒可能还没进过渲染循环 → 手动刷新世界矩阵
    pickGroup.updateMatrixWorld(true);
    ndcVec.set(nx, ny);
    raycaster.setFromCamera(ndcVec, camera);

    // ① 解析求地面交点（与正交投影严格互逆）：
    //    若落点就在某格中心附近（< 0.14 格），优先返回该格 —— 保证 tileToClient↔tileAtClient 互逆，
    //    即使该格被前排高设备在画面上挡住；其余像素才交给 3D 拾取盒（对高物体落格准确）。
    let gTile = null;
    let nearCenter = false;
    const ray = raycaster.ray;
    if (Math.abs(ray.direction.y) > 1e-6) {
      const tG = (0.02 - ray.origin.y) / ray.direction.y;
      if (tG > 0) {
        const tx = ray.origin.x + ray.direction.x * tG + HALF_W;
        const ty = ray.origin.z + ray.direction.z * tG + HALF_D;
        if (tx >= 0 && ty >= 0 && tx < COLS && ty < ROWS) {
          const gx = Math.floor(tx), gy = Math.floor(ty);
          gTile = { x: gx, y: gy };
          const fx = tx - gx - 0.5, fz = ty - gy - 0.5;
          if (fx * fx + fz * fz <= 0.14 * 0.14) nearCenter = true;
        }
      }
    }
    const hits = raycaster.intersectObjects(pickList, false);
    let hitTile = null;
    for (let i = 0; i < hits.length; i++) {
      const ud = hits[i].object.userData;
      if (ud && ud.tile) { hitTile = { x: ud.tile.x, y: ud.tile.y }; break; }
    }
    if (nearCenter) return gTile;
    if (hitTile) return hitTile;
    if (gTile) return gTile;
    return null;
  }

  // —— 交互视觉反馈 ——
  function setHover(tile) {
    if (state.disposed) return;
    if (!tile || !Number.isInteger(tile.x) || !Number.isInteger(tile.y)) {
      state.hover = null;
      hoverMesh.visible = false;
      requestFrame();
      return;
    }
    state.hover = { x: tile.x, y: tile.y, valid: tile.valid };
    hoverMesh.position.set(wx(tile.x), 0.052, wz(tile.y));
    const col = tile.valid === false ? 0xff5a48 : tile.valid === true ? 0x4df0c4 : 0xefe5cf;
    hoverMesh.material.color.setHex(col);
    hoverMesh.visible = true;
    requestFrame();
  }

  function setSelected(tile) {
    if (state.disposed) return;
    if (!tile || !Number.isInteger(tile.x) || !Number.isInteger(tile.y)) {
      state.selected = null;
      selectedMesh.visible = false;
      requestFrame();
      return;
    }
    state.selected = { x: tile.x, y: tile.y };
    selectedMesh.position.set(wx(tile.x), 0.054, wz(tile.y));
    selectedMesh.visible = true;
    requestFrame();
  }

  function setBuildHint(keys) {
    if (state.disposed) return;
    const seen = new Set();
    const list = [];
    if (Array.isArray(keys)) {
      for (const k of keys) {
        let x, y;
        if (typeof k === 'string') { const p = k.split(','); x = parseInt(p[0], 10); y = parseInt(p[1], 10); }
        else if (k && typeof k === 'object') { x = k.x | 0; y = k.y | 0; }
        else continue;
        if (!Number.isInteger(x) || !Number.isInteger(y)) continue;
        if (x < 0 || y < 0 || x >= COLS || y >= ROWS) continue;
        const key = keyOf(x, y);
        if (seen.has(key)) continue;
        seen.add(key);
        list.push([x, y]);
      }
    }
    state.hintKeys = list;
    const n = Math.min(list.length, MAX_CELLS);
    hintInst.count = n;
    hintInst.visible = n > 0;
    for (let i = 0; i < n; i++) {
      setInst(hintInst, i, wx(list[i][0]), 0.045, wz(list[i][1]), 0, 1);
    }
    hintInst.instanceMatrix.needsUpdate = true;
    requestFrame();
  }

  function setPathPreview(cells) {
    if (state.disposed) return;
    const map = new Map();
    if (Array.isArray(cells)) {
      for (const c of cells) {
        if (!c) continue;
        const x = c.x | 0, y = c.y | 0;
        if (!Number.isInteger(x) || !Number.isInteger(y)) continue;
        if (x < 0 || y < 0 || x >= COLS || y >= ROWS) continue;
        const dir = ((c.dir | 0) % 4 + 4) % 4;
        map.set(keyOf(x, y), { x, y, dir, state: c.state === 'bad' ? 'bad' : 'ok' });
      }
    }
    const list = [...map.values()].slice(0, MAX_CELLS);
    state.pathCells = list;
    const n = list.length;
    pathInst.count = n;
    pathInst.visible = n > 0;
    for (let i = 0; i < n; i++) {
      const c = list[i];
      setInst(pathInst, i, wx(c.x), 0.072, wz(c.y), -c.dir * Math.PI / 2, 1);
      pathInst.setColorAt(i, tmpColor.setHex(c.state === 'bad' ? 0xff5448 : 0x5cf2e4));
    }
    pathInst.instanceMatrix.needsUpdate = true;
    if (pathInst.instanceColor) pathInst.instanceColor.needsUpdate = true;
    requestFrame();
  }

  // —— 相机操作 ——
  function orbitBy(dx, dy) {
    if (state.disposed) return getCameraInfo();
    const ddx = Number.isFinite(dx) ? dx : 0;
    const ddy = Number.isFinite(dy) ? dy : 0;
    cam.tYaw = clamp(cam.tYaw - ddx * 0.0042, preset.yaw - YAW_LIMIT, preset.yaw + YAW_LIMIT);
    cam.tPitch = clamp(cam.tPitch - ddy * 0.0032, PITCH_MIN, PITCH_MAX);
    requestFrame();
    return getCameraInfo();
  }

  function zoomBy(delta) {
    if (state.disposed) return getCameraInfo();
    let d = Number.isFinite(delta) ? delta : 0;
    if (Math.abs(d) > 0 && Math.abs(d) < 4) d = Math.sign(d) * 60; // 兼容滚轮“行”单位
    cam.tZoom = clamp(cam.tZoom * Math.exp(-d * 0.0015), ZOOM_MIN, ZOOM_MAX);
    requestFrame();
    return getCameraInfo();
  }

  function resetCamera() {
    if (state.disposed) return null;
    preset = layoutMode === 'phone' ? CAM_PHONE : CAM_WIDE;
    cam.yaw = cam.tYaw = preset.yaw;
    cam.pitch = cam.tPitch = preset.pitch;
    cam.zoom = cam.tZoom = preset.zoom;
    applyCamera();
    requestFrame();
    return getCameraInfo();
  }

  function setSafeArea(area) {
    if (state.disposed) return;
    if (area && typeof area === 'object') {
      safeOverride = { left: +area.left || 0, right: +area.right || 0, top: +area.top || 0, bottom: +area.bottom || 0 };
    } else {
      safeOverride = null;
    }
    safeRect = computeSafeRect(view.w, view.h);
    applyCamera();
    requestFrame();
  }

  function getCameraInfo() {
    applyCamera();
    const rect = canvas.getBoundingClientRect();
    const corners = [[-HALF_W, -HALF_D], [HALF_W, -HALF_D], [HALF_W, HALF_D], [-HALF_W, HALF_D]];
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const [gx, gy] of corners) {
      const v = new THREE.Vector3(gx, 0.02, gy).project(camera);
      const px = rect.left + (v.x * 0.5 + 0.5) * rect.width;
      const py = rect.top + (-v.y * 0.5 + 0.5) * rect.height;
      if (px < x0) x0 = px; if (px > x1) x1 = px;
      if (py < y0) y0 = py; if (py > y1) y1 = py;
    }
    return {
      type: 'orthographic',
      cameraType: 'orthographic',
      yaw: +cam.yaw.toFixed(4), pitch: +cam.pitch.toFixed(4), zoom: +cam.zoom.toFixed(4),
      tileSize: TILE_UNIT,
      pxPerTile: +state.ppu.toFixed(2), ppu: +state.ppu.toFixed(2),
      yawTarget: +cam.tYaw.toFixed(4), pitchTarget: +cam.tPitch.toFixed(4), zoomTarget: +cam.tZoom.toFixed(4),
      yawOffset: +(cam.yaw - preset.yaw).toFixed(4), yawLimit: YAW_LIMIT,
      defaultYaw: preset.yaw, defaultPitch: preset.pitch,
      pitchRange: [PITCH_MIN, PITCH_MAX], zoomRange: [ZOOM_MIN, ZOOM_MAX],
      elevationDeg: +(cam.pitch / DEG).toFixed(2), yawDeg: +(cam.yaw / DEG).toFixed(2),
      safeArea: { left: safeRect.left, right: safeRect.right, top: safeRect.top, bottom: safeRect.bottom, x: safeRect.x, y: safeRect.y, w: safeRect.w, h: safeRect.h, cx: safeRect.cx, cy: safeRect.cy },
      mobile: view.mobile,
      canvas: { w: view.w, h: view.h, dpr: view.dpr },
      gridClientRect: { x: Math.round(x0), y: Math.round(y0), right: Math.round(x1), bottom: Math.round(y1) },
      reducedMotion: state.reduced,
      running: state.running,
      disposed: state.disposed,
      cameraPos: camera.position.toArray().map((v) => +v.toFixed(3)),
      bound: !!state.factory,
      machines: machineViews.size, belts: beltCells.length,
      smoke: { particles: state.particleCount },
      drawCalls: renderer.info.render.calls, triangles: renderer.info.render.triangles,
      geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures,
    };
  }

  // —— dispose ——
  function dispose() {
    if (state.disposed) return;
    state.disposed = true;
    state.running = false;
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    if (pendingRaf) { cancelAnimationFrame(pendingRaf); pendingRaf = 0; }
    try { if (ro) ro.disconnect(); } catch { /* ignore */ }
    try { window.removeEventListener('resize', resize); } catch { /* ignore */ }
    try { window.removeEventListener('orientationchange', resize); } catch { /* ignore */ }
    try { if (mq) mq.removeEventListener && mq.removeEventListener('change', onMq); } catch { /* ignore */ }

    const geos = new Set(), mats = new Set();
    scene.traverse((o) => {
      if (o.geometry) geos.add(o.geometry);
      if (o.material) {
        const ms = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of ms) if (m) mats.add(m);
      }
    });
    for (const g of geos) { try { g.dispose(); } catch { /* ignore */ } }
    for (const m of mats) { try { m.dispose(); } catch { /* ignore */ } }
    for (const k in TEX) {
      const v = TEX[k];
      if (v && v.isTexture) { try { v.dispose(); } catch { /* ignore */ } }
      else if (k === 'names' && v) for (const t of Object.values(v)) { try { t.dispose(); } catch { /* ignore */ } }
    }
    state.hover = null; state.selected = null; state.factory = null;
    items.clear();
    machineViews.clear();
    try { renderer.renderLists.dispose(); } catch { /* ignore */ }
    try { renderer.dispose(); } catch { /* ignore */ }
    try { renderer.forceContextLoss(); } catch { /* ignore */ }
    if (canvas.__dingyueFactoryScene === api) canvas.__dingyueFactoryScene = null;
  }

  // —— resize 监听 ——
  let ro = null, mq = null;
  function onMq(e) { if (e && typeof e.matches === 'boolean') state.reduced = e.matches; }
  try {
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => { if (!state.disposed) resize(); });
      ro.observe(canvas);
    }
  } catch { /* ignore */ }
  try {
    window.addEventListener('resize', resize);
    window.addEventListener('orientationchange', resize);
    if (window.matchMedia) { mq = window.matchMedia('(prefers-reduced-motion: reduce)'); if (mq.addEventListener) mq.addEventListener('change', onMq); }
  } catch { /* ignore */ }

  // —— 初始布局 & 首帧 ——
  resize();
  state.signature = 'none';
  try { step(1 / 60); renderNow(); } catch (err) { console.error('[factoryScene] init render error', err); }

  const api = {
    bind, start, stop, resize, dispose,
    setHover, setSelected, setBuildHint, setPathPreview,
    orbitBy, zoomBy, resetCamera,
    tileAtClient, tileToClient, getCameraInfo,
    setSafeArea,
    // 供 QA / 调试（不属于必需接口）
    _debug: {
      state, cam, view, scene, camera, renderer, env, beltInst, outLamps, hintInst, pathInst,
      get machineViews() { return machineViews; },
      get machineList() { return machineList; },
      get beltCells() { return beltCells; },
      get items() { return items; },
      get particleObj() { return particleObj; },
      get safeRect() { return safeRect; },
      projectClient,
      applyCamera,
      rebuild,
    },
  };
  canvas.__dingyueFactoryScene = api;
  return api;
}

export default createFactoryScene;





