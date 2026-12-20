// 《紫垓 · 环外长夜》— 夜港盆地 3D 战术沙盘（worldScene）
// ---------------------------------------------------------------------------
// 对外契约（见 docs/design-contract.md §6.2）：
//   export function createWorldScene({ canvas, map, defs, hex })
//     → { sync(state), setView(view), resize(), dispose(), setPaused(bool),
//         screenToHex(clientX, clientY), worldToScreen(x, z),
//         focusHex(c, r, immediate?), panBy(dx, dz), rotateBy(rad), zoomBy(factor),
//         resetCamera(), getCameraInfo(), renderOnce() }
// 场景只读 state；不直接改 state。坐标换算统一走 sim/hex.js 的 makeProjection。
// ---------------------------------------------------------------------------
// setView 兼容两种形状（字段缺失均稳健）：
//   A. { selectedUnitIds:[], selectedBuildingId, selectedDistrictId, hover:{c,r}|null,
//        ghost:{type,c,r,valid}|null, rangeHexes:[{c,r}], buildHexes:[{c,r}] }
//   B. { selectedIds:[], hover, placement:{type,c,r,valid}, showRanges, rangeHexes, buildHexes }
//   另兼容 selectedId / selectedType / ghost.placement / range / buildableHexes 等别名。
// ---------------------------------------------------------------------------

import * as THREE from '../../vendor/three.module.js';
import {
  buildTerrain, buildRidges, buildScatter, buildOuterProps, buildNodeModel, buildLandmarkModel,
  buildBuildingModel, buildDistrictModel, buildUnitModel, makeGhostFromMeta, applyOwner,
  ownerColor, ownerGlyph, OWNER_COLORS, surfaceY, tileElev, WATER_Y, HEX_CORNERS, MAT, Builder,
} from './models.js';
import {
  createBackdropTexture, createGroundTextures, createWaterMaterial, GlowField, SmokeSystem, createSnow, createFx,
} from './worldFx.js';
import { MAP as DEFAULT_MAP } from '../content/map.js';
import { makeProjection, hexNeighbors, key as hexKey } from '../sim/hex.js';

// ────────────────────────────────────────────────────────────────────────────
// 文案 / 常量
// ────────────────────────────────────────────────────────────────────────────
const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
const FONT_CN = '"PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif';
const FONT_EN = '"SF Mono","Menlo","JetBrains Mono",monospace';

const BUILDING_NAMES = {
  core: '归灯枢核', stronghold: '街区核心', ice_rig: '挥冰井', ore_rig: '堇晶井', he3_rig: '氦三塔',
  hab: '鸽笼居舱', power: '燃灯站', garrison: '守备坞', relay: '镜域中继', market: '不夜集市',
  turret: '哨戒塔', clinic: '义体诊所', dock: '远航埠',
};
const UNIT_NAMES = { worker: '工蜂', patrol: '夜巡队', drone: '萤火', mech: '铆钉机兵', ghost: '噪灵' };
const DISTRICT_INFO = {
  homelamp: { name: '归灯站', en: 'HOMELAMP STATION' },
  deepwell: { name: '深井塔', en: 'DEEPWELL SPIRE' },
  auditpost: { name: '六署稽核哨', en: 'AUDIT WATCH' },
  falconpost: { name: '灰隼营', en: 'FALCON BARRACKS' },
  nightstreet: { name: '不夜街', en: 'NIGHTSTREET' },
  machineyard: { name: '机工坞', en: 'MACHINE YARD' },
};
const NODE_META = {
  ice: { color: '#9bdcff', glyph: '冰', name: '冰晶节点' },
  ore: { color: '#d3a6ff', glyph: '堇', name: '堇晶节点' },
  he3: { color: '#ffd88c', glyph: '氦', name: '氦三节点' },
};
const UNIT_SCALE = { worker: 1.55, patrol: 1.75, drone: 1.65, mech: 1.42, ghost: 1.7 };
const OWNER_NAMES = { player: '归灯席', vein: '深矿联合', neon: '霓虹商会', falcon: '灰隼安保', machine: '机工社', authority: '六署环防', rogue: '黑潮机群', neutral: '无主' };

// 初始构图：目标点略偏归灯站一侧，整盘可见（宽 1440 时约 38 px/格高）
const INITIAL_CAM = { x: -0.15, z: -0.35, yaw: 0, dist: 32 };
const CAM_LIMIT = { minX: -10.6, maxX: 10.6, minZ: -5.6, maxZ: 5.6, minDist: 9.5, maxDist: 48 };
const CAM_PITCH = 54 * DEG;
const CAM_FOV = 40;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const wrapAngle = (a) => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };
function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return ((h >>> 0) % 100000) / 100000;
}
function hexA(hex, a = 1) {
  const s = hex.length === 4 ? '#' + hex[1] + hex[1] + hex[2] + hex[2] + hex[3] + hex[3] : hex;
  const n = parseInt(s.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
function roundRect(g, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + rr, y); g.lineTo(x + w - rr, y); g.quadraticCurveTo(x + w, y, x + w, y + rr);
  g.lineTo(x + w, y + h - rr); g.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  g.lineTo(x + rr, y + h); g.quadraticCurveTo(x, y + h, x, y + h - rr);
  g.lineTo(x, y + rr); g.quadraticCurveTo(x, y, x + rr, y);
  g.closePath();
}
function isSoftwareGL() {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return false;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const name = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    const lose = gl.getExtension('WEBGL_lose_context');
    if (lose) lose.loseContext();
    return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
  } catch { return false; }
}
function normalizeMap(m) {
  if (!m) return DEFAULT_MAP;
  if (m.MAP && m.MAP.terrain) return m.MAP;
  if (Array.isArray(m.terrain) && m.cols && m.rows) return m;
  return DEFAULT_MAP;
}

// ────────────────────────────────────────────────────────────────────────────
export function createWorldScene(params = {}) {
  const canvas = params.canvas || (typeof document !== 'undefined' ? document.getElementById('world-canvas') : null);
  if (!canvas) throw new Error('createWorldScene: 缺少 canvas');
  const map = normalizeMap(params.map);
  const defs = params.defs || {};
  const hexMod = params.hex;
  const proj = (hexMod && typeof hexMod.makeProjection === 'function') ? hexMod.makeProjection(map) : makeProjection(map);
  const toWorld = (c, r) => proj.toWorld(c, r);
  const cols = map.cols, rows = map.rows;
  const HOME = map.home || { c: 3, r: 6, id: 'homelamp', name: '归灯站' };
  const DEF_BUILDINGS = defs.BUILDINGS || defs.buildings || null;
  const DEF_UNITS = defs.UNITS || defs.units || null;
  const bName = (type) => (DEF_BUILDINGS && DEF_BUILDINGS[type] && DEF_BUILDINGS[type].name) || BUILDING_NAMES[type] || type;
  const uName = (type) => (DEF_UNITS && DEF_UNITS[type] && DEF_UNITS[type].name) || UNIT_NAMES[type] || type;

  // ── WebGL ────────────────────────────────────────────────────────────────
  // 软件渲染（SwiftShader）下关闭 MSAA、缩小阴影贴图，保证首帧与交互可用；正常 GPU 走全质量。
  const SOFTWARE = isSoftwareGL();
  const renderer = new THREE.WebGLRenderer({
    canvas, antialias: !SOFTWARE, alpha: false, stencil: false, depth: true, powerPreference: 'high-performance',
  });
  renderer.setClearColor(0x07050d, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.21;
  renderer.shadowMap.enabled = !SOFTWARE;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  const backdrop = createBackdropTexture(1600, 1000);
  scene.background = backdrop;
  scene.fog = new THREE.FogExp2(0x0b0817, 0.0102);

  const camera = new THREE.PerspectiveCamera(CAM_FOV, 1, 0.25, 240);
  const overlayScene = new THREE.Scene();
  const overlayCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 40);
  overlayCam.position.z = 10;

  // ── 相机状态 ─────────────────────────────────────────────────────────────
  const CAM = {
    x: INITIAL_CAM.x, z: INITIAL_CAM.z, yaw: INITIAL_CAM.yaw, dist: INITIAL_CAM.dist,
    goalX: INITIAL_CAM.x, goalZ: INITIAL_CAM.z, goalYaw: INITIAL_CAM.yaw, goalDist: INITIAL_CAM.dist,
    pitch: CAM_PITCH, fov: CAM_FOV,
  };
  let W = 1440, H = 900, DPR = 1;

  // ── 光照（1 平行月光 + 半球环境 + 3 个灯源）──────────────────────────────
  const hemi = new THREE.HemisphereLight(0x928ad4, 0x1b1226, 0.9);
  scene.add(hemi);
  const moon = new THREE.DirectionalLight(0xc9c8ff, 2.5);
  moon.position.set(-15, 27, 11);
  moon.target.position.set(-1, 0, 0);
  moon.castShadow = true;
  moon.shadow.mapSize.set(SOFTWARE ? 512 : 1024, SOFTWARE ? 512 : 1024);
  moon.shadow.camera.left = -20; moon.shadow.camera.right = 20;
  moon.shadow.camera.top = 18; moon.shadow.camera.bottom = -18;
  moon.shadow.camera.near = 2; moon.shadow.camera.far = 65;
  moon.shadow.bias = -0.0007;
  moon.shadow.normalBias = 0.035;
  scene.add(moon, moon.target);

  const homeW = toWorld(HOME.c, HOME.r);
  const homeLight = new THREE.PointLight(0xffbe72, 13, 24, 1.8);
  homeLight.position.set(homeW.x, 2.6, homeW.z);
  scene.add(homeLight);
  const nsPos = map.districts?.nightstreet || { c: 11, r: 7 };
  const nsW = toWorld(nsPos.c, nsPos.r);
  const neonLight = new THREE.PointLight(0xff5fa2, 7.5, 17, 1.8);
  neonLight.position.set(nsW.x, 2.1, nsW.z);
  scene.add(neonLight);
  const lakeLight = new THREE.PointLight(0x5fe6e0, 7.5, 17, 1.8);
  lakeLight.position.set(-3.6, 1.5, -2.9);
  scene.add(lakeLight);

  // ── 共享贴图 / 光照场 / 粒子 ──────────────────────────────────────────────
  const groundTex = createGroundTextures();
  const waterMat = createWaterMaterial();
  const glowField = new GlowField({ max: 900 });
  scene.add(glowField.mesh);
  const smoke = new SmokeSystem({ max: 380 });
  if (!SOFTWARE) scene.add(smoke.points); // 软件渲染省掉两套粒子 shader 程序，保证首帧
  const snow = createSnow({ count: 520 });
  if (!SOFTWARE) scene.add(snow.points);
  const fx = createFx({
    scene,
    heightAt: (x, z) => {
      const h = proj.toHex(x, z);
      return h ? surfaceY(map, h.c, h.r) : 0.2;
    },
  });

  // ── 地形 ─────────────────────────────────────────────────────────────────
  const terrain = buildTerrain({ map, toWorld, waterMat, groundTex: groundTex.map, groundBump: SOFTWARE ? null : groundTex.bump });
  scene.add(terrain.group);
  terrain.craterPools.forEach((p, i) => glowField.add(`pool:${i}`, { x: p.x, y: p.y + 0.12, z: p.z, size: 0.95, color: '#62efe0', phase: i * 1.7, speed: 0.9, pulse: 0.25, alpha: 0.55 }));
  const ridges = buildRidges({ map, toWorld, surfaceAt: (c, r) => surfaceY(map, c, r) });
  scene.add(ridges.group);
  ridges.glows.forEach((g, i) => glowField.add(`ridge:${i}`, { x: g.x, y: g.y, z: g.z, size: g.size, color: g.color, phase: g.phase, speed: g.speed, pulse: g.pulse, alpha: g.alpha }));
  const scatter = buildScatter({ map, toWorld, surfaceAt: (c, r) => surfaceY(map, c, r) });
  scene.add(scatter);
  const outer = buildOuterProps({ edgeRadius: terrain.edgeRadius });
  scene.add(outer.group);
  outer.glows.forEach((g, i) => glowField.add(`outer:${i}`, { x: g.x, y: g.y, z: g.z, size: g.size, color: g.color, phase: g.phase, speed: g.speed, pulse: g.pulse, alpha: g.alpha }));
  // 湖区光点 & 湖面薄雾
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    if (map.terrain[r][c] !== 'w') continue;
    const w = toWorld(c, r);
    const sd = hashStr(`${c},${r}`);
    glowField.add(`lake:${c},${r}`, { x: w.x + (sd - 0.5) * 0.8, y: WATER_Y + 0.35 + sd * 0.3, z: w.z + (hashStr(`z${c},${r}`) - 0.5) * 0.9, size: 1.3 + sd * 0.6, color: '#6ff6df', phase: sd * 6.28, speed: 0.8, pulse: 0.28, alpha: 0.5 });
    glowField.add(`lakebase:${c},${r}`, { x: w.x, y: WATER_Y + 0.12, z: w.z, size: 2.6, color: '#2ad7cf', phase: sd * 3.1, speed: 0.5, pulse: 0.12, alpha: 0.34 });
    smoke.setEmitter(`lake:${c},${r}`, { x: w.x, y: WATER_Y + 0.12, z: w.z, rate: 0.8, size: 0.42, life: 4.2, rise: 0.14, spread: 0.6, color: '#9feee6', alpha: 0.11, sway: 0.4 });
  }

  // ── 节点 / 地标 ───────────────────────────────────────────────────────────
  const nodes = new Map();
  for (const n of map.nodes || []) {
    const meta = buildNodeModel(n.kind);
    const w = toWorld(n.c, n.r);
    const y = surfaceY(map, n.c, n.r);
    meta.group.position.set(w.x, y, w.z);
    scene.add(meta.group);
    const rec = { c: n.c, r: n.r, kind: n.kind, x: w.x, z: w.z, y, meta, group: meta.group, icon: null };
    nodes.set(hexKey(n.c, n.r), rec);
    meta.glows.forEach((g, i) => glowField.add(`node:${n.c},${n.r}:g${i}`, { x: w.x + g.x, y: y + g.y, z: w.z + g.z, size: g.size, color: g.color, phase: g.phase, speed: g.speed, pulse: g.pulse, alpha: g.alpha }));
    meta.emitters.forEach((e, i) => smoke.setEmitter(`node:${n.c},${n.r}:e${i}`, { x: w.x + e.x, y: y + e.y, z: w.z + e.z, rate: e.rate * 0.8, size: e.size, life: e.life, rise: e.rise, spread: e.spread, color: e.color, alpha: e.alpha, sway: e.sway }));
  }
  const landmarks = [];
  for (let i = 0; i < (map.landmarks || []).length; i++) {
    const lm = map.landmarks[i];
    const meta = buildLandmarkModel(lm.kind, i + 1);
    const w = toWorld(lm.c, lm.r);
    const ang = hashStr(`lm${i}`) * TAU;
    const off = 0.32;
    const x = w.x + Math.cos(ang) * off, z = w.z + Math.sin(ang) * off;
    const y = surfaceY(map, lm.c, lm.r);
    const sc = 0.78 + 0.34 * (lm.size ?? 0.8);
    meta.group.scale.setScalar(sc);
    meta.group.position.set(x, y, z);
    meta.group.rotation.y = ang * 0.8;
    scene.add(meta.group);
    landmarks.push({ ...lm, x, z, y, meta, scale: sc });
    meta.glows.forEach((g, gi) => glowField.add(`lm:${i}:g${gi}`, { x: x + g.x * sc, y: y + g.y * sc, z: z + g.z * sc, size: g.size * sc, color: g.color, phase: g.phase, speed: g.speed, pulse: g.pulse, alpha: g.alpha }));
    meta.emitters.forEach((e, ei) => smoke.setEmitter(`lm:${i}:e${ei}`, { x: x + e.x * sc, y: y + e.y * sc, z: z + e.z * sc, rate: e.rate, size: e.size * sc, life: e.life, rise: e.rise, spread: e.spread, color: e.color, alpha: e.alpha, sway: e.sway }));
  }

  // ──────────────────────────────────────────────────────────────────────────
  // 叠层（屏幕空间的标签 / 血条 / 节点图标）：清晰中文、固定像素大小
  // ──────────────────────────────────────────────────────────────────────────
  function makeSprite(tex, w, h, order = 30) {
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false });
    const sp = new THREE.Sprite(mat);
    sp.scale.set(w, h, 1); sp.renderOrder = order;
    overlayScene.add(sp);
    return sp;
  }
  function newCanvasTex(w, h) {
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace; tex.minFilter = THREE.LinearFilter; tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = false;
    return { cv, tex };
  }

  // —— 街区名牌 ——
  function makeDistrictLabel(id) {
    const info = DISTRICT_INFO[id] || { name: id, en: id.toUpperCase() };
    const md = id === 'homelamp' ? null : map.districts?.[id];
    const name = md?.name || info.name;
    const en = md?.en || info.en;
    const chars = [...name].length;
    const lw = Math.round(48 + chars * 17.5 + 16), lh = 42;
    const { cv, tex } = newCanvasTex(lw * 2, lh * 2);
    const sp = makeSprite(tex, lw, lh, 31);
    const rec = { id, name, en, cv, tex, sprite: sp, w: lw, h: lh, owner: null };
    drawDistrictLabel(rec, 'neutral');
    return rec;
  }
  function drawDistrictLabel(rec, owner) {
    const { cv, w: lw, h: lh, name, en } = rec;
    const g = cv.getContext('2d');
    g.setTransform(2, 0, 0, 2, 0, 0); g.clearRect(0, 0, lw, lh);
    const oc = ownerColor(owner);
    roundRect(g, 1, 1, lw - 2, lh - 2, 10);
    g.fillStyle = 'rgba(7,5,13,0.84)'; g.fill();
    g.strokeStyle = hexA(oc, 0.52); g.lineWidth = 1; g.stroke();
    // 左侧一道势力色亮条
    g.save(); roundRect(g, 1, 1, lw - 2, lh - 2, 10); g.clip();
    g.fillStyle = hexA(oc, 0.85); g.fillRect(0, 6, 2.5, lh - 12); g.restore();
    // 徽记
    g.beginPath(); g.arc(24, lh / 2, 13.5, 0, TAU); g.fillStyle = hexA(oc, 0.14); g.fill();
    g.strokeStyle = hexA(oc, 0.92); g.lineWidth = 1.2; g.stroke();
    g.fillStyle = '#f8f4ff'; g.font = `700 15px ${FONT_CN}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(ownerGlyph(owner), 24, lh / 2 + 0.5);
    // 名称 + 英文
    g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    g.fillStyle = '#f4eeff'; g.font = `700 15.5px ${FONT_CN}`;
    g.fillText(name, 44, 18.5);
    g.fillStyle = hexA(oc, 0.86); g.font = `600 7px ${FONT_EN}`;
    try { g.letterSpacing = '1.1px'; } catch { /* ignore */ }
    g.fillText(en, 44.5, 32.5);
    try { g.letterSpacing = '0px'; } catch { /* ignore */ }
    rec.tex.needsUpdate = true;
    rec.owner = owner;
  }

  // —— 资源节点小图标 ——
  const NODE_ICON_SIZE = 25;
  function makeNodeIcon(kind) {
    const m = NODE_META[kind] || NODE_META.ice;
    const S = 32, cw = S * 2;
    const { cv, tex } = newCanvasTex(cw, cw);
    const g = cv.getContext('2d');
    g.setTransform(2, 0, 0, 2, 0, 0);
    g.beginPath(); g.arc(S / 2, S / 2, 12.6, 0, TAU);
    g.fillStyle = 'rgba(7,5,13,0.88)'; g.fill();
    g.strokeStyle = hexA(m.color, 0.92); g.lineWidth = 1.6; g.stroke();
    g.beginPath(); g.arc(S / 2, S / 2, 9.6, 0, TAU); g.strokeStyle = hexA(m.color, 0.24); g.lineWidth = 1; g.stroke();
    g.fillStyle = m.color; g.font = `700 12px ${FONT_CN}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(m.glyph, S / 2, S / 2 + 0.6);
    const sp = makeSprite(tex, NODE_ICON_SIZE, NODE_ICON_SIZE, 29);
    return sp;
  }
  for (const rec of nodes.values()) rec.icon = makeNodeIcon(rec.kind);

  // —— 动态小标签（选中 / 悬停 / 幽灵）——
  const _tagProbe = document.createElement('canvas').getContext('2d');
  function makeTag(order = 33) {
    const { cv, tex } = newCanvasTex(8, 4);
    const sp = makeSprite(tex, 4, 4, order);
    sp.visible = false;
    return { cv, tex, sprite: sp, sig: '', w: 0, h: 0 };
  }
  function setTag(tag, text, color, sub = '') {
    const sig = `${text}|${color}|${sub}`;
    if (tag.sig === sig) return;
    tag.sig = sig;
    const fs = 12.5, subFs = 10;
    _tagProbe.font = `600 ${fs}px ${FONT_CN}`;
    const tw = _tagProbe.measureText(text).width;
    let sw = 0;
    if (sub) { _tagProbe.font = `500 ${subFs}px ${FONT_CN}`; sw = _tagProbe.measureText(sub).width + 7; }
    const padX = 10, dotR = 4;
    const lw = Math.ceil(padX * 2 + dotR * 2 + 6 + tw + sw + 6), lh = 27;
    if (tag.w !== lw || tag.h !== lh) {
      // 尺寸变化时换一张新 CanvasTexture（不原地 resize 已上传的画布，避免 Chrome 的 copy-subtexture 警告）
      const oldTex = tag.tex;
      const nct = newCanvasTex(lw * 2, lh * 2);
      tag.cv = nct.cv; tag.tex = nct.tex; tag.w = lw; tag.h = lh;
      tag.sprite.material.map = nct.tex;
      tag.sprite.scale.set(lw, lh, 1);
      try { oldTex.dispose(); } catch { /* ignore */ }
    }
    const g = tag.cv.getContext('2d');
    g.setTransform(2, 0, 0, 2, 0, 0); g.clearRect(0, 0, lw, lh);
    roundRect(g, 0.75, 0.75, lw - 1.5, lh - 1.5, 8);
    g.fillStyle = 'rgba(7,5,13,0.9)'; g.fill();
    g.strokeStyle = hexA(color, 0.75); g.lineWidth = 1; g.stroke();
    g.beginPath(); g.arc(padX + dotR, lh / 2, dotR, 0, TAU); g.fillStyle = color; g.fill();
    g.fillStyle = '#f7f2ff'; g.font = `600 ${fs}px ${FONT_CN}`; g.textAlign = 'left'; g.textBaseline = 'middle';
    g.fillText(text, padX + dotR * 2 + 6, lh / 2 + 0.5);
    if (sub) {
      g.fillStyle = hexA(color, 0.9); g.font = `500 ${subFs}px ${FONT_CN}`;
      g.fillText(sub, padX + dotR * 2 + 6 + tw + 7, lh / 2 + 0.8);
    }
    tag.tex.needsUpdate = true;
  }
  const selTag = makeTag(34), hoverTag = makeTag(33), ghostTag = makeTag(35);

  // —— 血条 / 进度条（InstancedMesh 2 draw calls）——
  const BAR_MAX = 140;
  const barGeo = new THREE.PlaneGeometry(1, 1);
  const barBgMat = new THREE.MeshBasicMaterial({ color: 0x06040c, transparent: true, opacity: 0.84, depthTest: false, depthWrite: false, toneMapped: false });
  const barFgMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthTest: false, depthWrite: false, toneMapped: false });
  const barBg = new THREE.InstancedMesh(barGeo, barBgMat, BAR_MAX);
  const barFg = new THREE.InstancedMesh(barGeo, barFgMat, BAR_MAX);
  barBg.frustumCulled = false; barFg.frustumCulled = false;
  barBg.renderOrder = 20; barFg.renderOrder = 21;
  const _white = new THREE.Color(1, 1, 1);
  for (let i = 0; i < BAR_MAX; i++) barFg.setColorAt(i, _white);
  barBg.count = 0; barFg.count = 0;
  overlayScene.add(barBg, barFg);
  const _bm = new THREE.Matrix4(), _bq = new THREE.Quaternion(), _bv = new THREE.Vector3(), _bs = new THREE.Vector3();
  const _bc = new THREE.Color();

  // ──────────────────────────────────────────────────────────────────────────
  // 三维高亮：选中环 / 悬停 / 射程 / 可建范围 / 幽灵
  // ──────────────────────────────────────────────────────────────────────────
  const hlRoot = new THREE.Group();
  scene.add(hlRoot);

  function makeHexFillGeo(r = 0.975, yScale = 1) {
    const pos = []; const nor = [];
    for (let k = 0; k < 6; k++) {
      const a = HEX_CORNERS[k], b = HEX_CORNERS[(k + 1) % 6];
      pos.push(0, 0, 0, a[0] * r, 0, a[1] * r, b[0] * r, 0, b[1] * r);
      for (let i = 0; i < 3; i++) nor.push(0, 1, 0);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    return g;
  }
  function makeHexBandGeo(inner = 0.86, outer = 0.985) {
    const pos = [];
    for (let k = 0; k < 6; k++) {
      const a = HEX_CORNERS[k], b = HEX_CORNERS[(k + 1) % 6];
      const ai = [a[0] * inner, 0, a[1] * inner], ao = [a[0] * outer, 0, a[1] * outer];
      const bi = [b[0] * inner, 0, b[1] * inner], bo = [b[0] * outer, 0, b[1] * outer];
      pos.push(...ai, ...ao, ...bo, ...ai, ...bo, ...bi);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    return g;
  }
  const unitHexFillGeo = makeHexFillGeo(0.975);
  const hexBandGeo = makeHexBandGeo(0.865, 0.985);
  const circleRingGeo = new THREE.RingGeometry(0.33, 0.43, 30).rotateX(-Math.PI / 2);

  const addMat = (color, opacity) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false });
  const selMat = addMat('#ffdf9e', 0.92);
  const selFillMat = addMat('#ffd37c', 0.085);
  const hoverMat = addMat('#8ff8ec', 0.62);
  const hoverFillMat = addMat('#6ff6df', 0.10);
  const selHexPool = [], selFillPool = [], selUnitPool = [];
  for (let i = 0; i < 14; i++) {
    const m = new THREE.Mesh(hexBandGeo, selMat); m.renderOrder = 12; m.visible = false; hlRoot.add(m); selHexPool.push(m);
    const f = new THREE.Mesh(unitHexFillGeo, selFillMat); f.renderOrder = 11; f.visible = false; hlRoot.add(f); selFillPool.push(f);
  }
  for (let i = 0; i < 18; i++) {
    const m = new THREE.Mesh(circleRingGeo, selMat); m.renderOrder = 12; m.visible = false; hlRoot.add(m); selUnitPool.push(m);
  }
  const hoverFill = new THREE.Mesh(unitHexFillGeo, hoverFillMat); hoverFill.renderOrder = 11; hoverFill.visible = false; hlRoot.add(hoverFill);
  const hoverBand = new THREE.Mesh(hexBandGeo, hoverMat); hoverBand.renderOrder = 12; hoverBand.visible = false; hlRoot.add(hoverBand);

  // 射程 / 可建范围：按列表重建合并几何
  const rangeMat = addMat('#65f5e1', 0.16);
  const rangeLineMat = new THREE.LineBasicMaterial({ color: '#a5fff3', transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false });
  const buildMat = addMat('#ffd37c', 0.16);
  const buildLineMat = new THREE.LineBasicMaterial({ color: '#ffe2a8', transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false });
  let rangeMesh = null, rangeLine = null, buildMesh = null, buildLine = null;
  let rangeSig = '', buildSig = '';

  function fillYAt(c, r) {
    const t = map.terrain?.[r]?.[c] || 'p';
    if (t === 'w') return WATER_Y + 0.035;
    if (t === 'c') return tileElev(map, c, r) + 0.085;
    if (t === 'r') return tileElev(map, c, r) + 0.1;
    return tileElev(map, c, r) + 0.05;
  }
  function buildFillGeometry(list, yOff = 0.012) {
    const pos = [];
    for (const h of list) {
      if (!h || h.c < 0 || h.r < 0 || h.c >= cols || h.r >= rows) continue;
      const w = toWorld(h.c, h.r); const y = fillYAt(h.c, h.r) + yOff;
      for (let k = 0; k < 6; k++) {
        const a = HEX_CORNERS[k], b = HEX_CORNERS[(k + 1) % 6];
        pos.push(w.x, y, w.z, w.x + a[0] * 0.955, y, w.z + a[1] * 0.955, w.x + b[0] * 0.955, y, w.z + b[1] * 0.955);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    return g;
  }
  function buildEdgeGeometry(list, yOff = 0.03) {
    const set = new Set(list.filter((h) => h && h.c >= 0 && h.r >= 0 && h.c < cols && h.r < rows).map((h) => hexKey(h.c, h.r)));
    const pos = [];
    for (const h of list) {
      if (!h || !set.has(hexKey(h.c, h.r))) continue;
      const w = toWorld(h.c, h.r); const y = fillYAt(h.c, h.r) + yOff;
      for (let k = 0; k < 6; k++) {
        const ang = -60 * DEG + 60 * k * DEG;
        const nb = proj.toHex(w.x + Math.cos(ang) * 1.6, w.z + Math.sin(ang) * 1.6);
        if (nb && set.has(hexKey(nb.c, nb.r))) continue;
        const a = HEX_CORNERS[k], b = HEX_CORNERS[(k + 1) % 6];
        pos.push(w.x + a[0] * 0.972, y, w.z + a[1] * 0.972, w.x + b[0] * 0.972, y, w.z + b[1] * 0.972);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    return g;
  }
  function rebuildRange(list) {
    if (rangeMesh) { hlRoot.remove(rangeMesh); rangeMesh.geometry.dispose(); rangeMesh = null; }
    if (rangeLine) { hlRoot.remove(rangeLine); rangeLine.geometry.dispose(); rangeLine = null; }
    if (!list || !list.length) return;
    rangeMesh = new THREE.Mesh(buildFillGeometry(list), rangeMat); rangeMesh.renderOrder = 9; rangeMesh.frustumCulled = false; hlRoot.add(rangeMesh);
    rangeLine = new THREE.LineSegments(buildEdgeGeometry(list), rangeLineMat); rangeLine.renderOrder = 10; rangeLine.frustumCulled = false; hlRoot.add(rangeLine);
  }
  function rebuildBuild(list) {
    if (buildMesh) { hlRoot.remove(buildMesh); buildMesh.geometry.dispose(); buildMesh = null; }
    if (buildLine) { hlRoot.remove(buildLine); buildLine.geometry.dispose(); buildLine = null; }
    if (!list || !list.length) return;
    buildMesh = new THREE.Mesh(buildFillGeometry(list, 0.016), buildMat); buildMesh.renderOrder = 8; buildMesh.frustumCulled = false; hlRoot.add(buildMesh);
    buildLine = new THREE.LineSegments(buildEdgeGeometry(list, 0.036), buildLineMat); buildLine.renderOrder = 10; buildLine.frustumCulled = false; hlRoot.add(buildLine);
  }

  // 幽灵：半透明全息模型 + 地格高亮
  const ghostRoot = new THREE.Group();
  scene.add(ghostRoot);
  const ghostFillMat = addMat('#6ff6df', 0.2);
  const ghostLineMat = addMat('#9ffff3', 0.85);
  const ghostHexFill = new THREE.Mesh(unitHexFillGeo, ghostFillMat); ghostHexFill.renderOrder = 13; ghostHexFill.visible = false; hlRoot.add(ghostHexFill);
  const ghostHexBand = new THREE.Mesh(hexBandGeo, ghostLineMat); ghostHexBand.renderOrder = 14; ghostHexBand.visible = false; hlRoot.add(ghostHexBand);
  const ghostCache = new Map();
  let ghostCur = null, ghostSig = '';

  // ──────────────────────────────────────────────────────────────────────────
  // 实体表 & 构建辅助
  // ──────────────────────────────────────────────────────────────────────────
  const districts = new Map();
  const buildings = new Map();
  const units = new Map();
  let stateRef = null;
  let simTime = 0;

  // 光晕登记
  function registerGlows(prefix, meta, owner, baseY = 0, baseX = 0, baseZ = 0, sc = 1) {
    const keys = [];
    (meta.glows || []).forEach((g, i) => {
      const k = `${prefix}:g${i}`;
      const big = g.size > 1.8;
      glowField.add(k, {
        x: baseX + g.x * sc, y: baseY + g.y * sc, z: baseZ + g.z * sc,
        size: g.size * sc * (big ? 0.62 : 0.84),
        color: g.color === 'owner' ? ownerColor(owner) : g.color,
        phase: g.phase, speed: g.speed, pulse: g.pulse, alpha: g.alpha * (big ? 0.7 : 0.88),
      });
      keys.push({ key: k, gx: g.x * sc, gy: g.y * sc, gz: g.z * sc, baseColor: g.color });
    });
    return keys;
  }
  function registerEmitters(prefix, meta, baseY = 0, baseX = 0, baseZ = 0, sc = 1) {
    (meta.emitters || []).forEach((e, i) => {
      smoke.setEmitter(`${prefix}:e${i}`, { x: baseX + e.x * sc, y: baseY + e.y * sc, z: baseZ + e.z * sc, rate: e.rate, size: e.size * sc, life: e.life, rise: e.rise, spread: e.spread, color: e.color, alpha: e.alpha, sway: e.sway });
    });
  }
  function unregisterGlows(keys) { for (const g of keys || []) glowField.remove(g.key); }
  function bindSpins(meta) {
    const out = [];
    for (const sp of meta.spinners || []) {
      if (!sp || !sp.obj) continue;
      const ax = sp.axis || 'y';
      const init = { x: sp.obj.rotation.x, y: sp.obj.rotation.y, z: sp.obj.rotation.z };
      out.push({ obj: sp.obj, mode: sp.mode || 'spin', axis: ax, speed: sp.speed ?? 1, amp: sp.amp ?? 0.6, phase: sp.phase ?? 0, base: sp.base ?? init[ax], init });
    }
    return out;
  }
  function updateSpins(spins, t) {
    for (const sp of spins) {
      if (sp.mode === 'sweep') sp.obj.rotation[sp.axis] = sp.base + Math.sin(t * sp.speed + sp.phase) * sp.amp;
      else sp.obj.rotation[sp.axis] = sp.init[sp.axis] + t * sp.speed + sp.phase;
    }
  }
  function collectFlashMeshes(group) {
    const arr = [];
    group.traverse((o) => { if (o.isMesh && o.material === MAT.lit) arr.push(o); });
    return arr;
  }

  // —— 街区 ——
  const poolTex = (() => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 128;
    const g = cv.getContext('2d');
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,0.62)'); gr.addColorStop(0.38, 'rgba(255,255,255,0.26)'); gr.addColorStop(0.72, 'rgba(255,255,255,0.07)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const poolGeo = new THREE.PlaneGeometry(1, 1);
  function addPool(x, y, z, color, size, opacity) {
    const mat = new THREE.MeshBasicMaterial({ map: poolTex, color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false });
    const m = new THREE.Mesh(poolGeo, mat);
    m.rotation.x = -Math.PI / 2; m.scale.set(size, size, 1); m.position.set(x, y, z); m.renderOrder = 2;
    scene.add(m);
    return m;
  }
  function districtPos(id) {
    if (id === 'homelamp') return { c: HOME.c, r: HOME.r };
    const d = map.districts?.[id]; return d ? { c: d.c, r: d.r } : null;
  }
  function addDistrict(id, d, pos) {
    const owner = d.owner || (id === 'homelamp' ? 'player' : 'neutral');
    const meta = buildDistrictModel(id, owner);
    const w = toWorld(pos.c, pos.r);
    const y = surfaceY(map, pos.c, pos.r);
    meta.group.position.set(w.x, y, w.z);
    scene.add(meta.group);
    const label = makeDistrictLabel(id);
    drawDistrictLabel(label, owner);
    const glowKeys = registerGlows(`dst:${id}`, meta, owner, y, w.x, w.z, 1);
    registerEmitters(`dst:${id}`, meta, y, w.x, w.z, 1);
    const pool = addPool(w.x, y + 0.055, w.z, ownerColor(owner), id === 'homelamp' ? 6.2 : 5.2, id === 'homelamp' ? 0.62 : id === 'nightstreet' ? 0.3 : 0.42);
    let warmPool = null;
    if (id === 'homelamp') warmPool = addPool(w.x, y + 0.06, w.z, '#ffc06e', 4.4, 0.5);
    const rec = {
      id, ...pos, x: w.x, z: w.z, y, meta, group: meta.group, owner, hp: d.hp, maxHp: d.maxHp,
      label, pool, warmPool, glowKeys, spins: bindSpins(meta), flashMeshes: collectFlashMeshes(meta.group),
      hitFlash: 0, flashOn: false,
    };
    districts.set(id, rec);
    return rec;
  }
  function updateDistrictData(rec, d) {
    const owner = d.owner || 'neutral';
    if (rec.owner !== owner) {
      rec.owner = owner;
      applyOwner(rec.meta, owner);
      drawDistrictLabel(rec.label, owner);
      rec.label.owner = owner;
      rec.pool.material.color.set(ownerColor(owner));
      for (const g of rec.glowKeys) if (g.baseColor === 'owner') glowField.setColor(g.key, ownerColor(owner));
    }
    if (typeof d.hp === 'number' && d.hp < rec.hp - 0.05) rec.hitFlash = 0.16;
    if (typeof d.hp === 'number') rec.hp = d.hp;
    if (typeof d.maxHp === 'number') rec.maxHp = d.maxHp;
  }

  // —— 建筑 ——
  function makeScaffold(meta) {
    const h = Math.max(1.15, Math.min(meta.top * 0.86, 3.5));
    const sb = new Builder('player');
    const c = '#8ff6e8';
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      sb.box(0.05, h, 0.05, c, sx * 0.56, h / 2, sz * 0.56, { mat: 'emit', shade: 0.9 });
      sb.box(0.06, 0.06, 0.06, c, sx * 0.56, h, sz * 0.56, { mat: 'emit' });
    }
    for (const fy of [0.34, 0.67, 1.0]) {
      const yy = h * fy;
      for (const s of [-1, 1]) {
        sb.box(1.12, 0.035, 0.035, c, 0, yy, s * 0.56, { mat: 'emit', shade: 0.72 });
        sb.box(0.035, 0.035, 1.12, c, s * 0.56, yy, 0, { mat: 'emit', shade: 0.72 });
      }
    }
    for (const s of [-1, 1]) {
      sb.bar(s * 0.56, 0.3, 0.56, s * 0.56, h * 0.95, -0.56, 0.026, c, { mat: 'emit', shade: 0.5 });
      sb.bar(-0.56, 0.3, s * 0.56, 0.56, h * 0.95, s * 0.56, 0.026, c, { mat: 'emit', shade: 0.5 });
    }
    const m = sb.build({ kind: 'scaffold' });
    return m.group;
  }
  function addBuilding(b) {
    const meta = buildBuildingModel(b.type, b.owner || 'player');
    const w = toWorld(b.c, b.r);
    const y = surfaceY(map, b.c, b.r);
    meta.group.position.set(w.x, y, w.z);
    scene.add(meta.group);
    const glowKeys = registerGlows(`bld:${b.id}`, meta, b.owner || 'player', y, w.x, w.z, 1);
    registerEmitters(`bld:${b.id}`, meta, y, w.x, w.z, 1);
    const rec = {
      id: b.id, type: b.type, owner: b.owner || 'player', c: b.c, r: b.r, x: w.x, z: w.z, y,
      meta, group: meta.group, hp: b.hp, maxHp: b.maxHp, progress: b.progress ?? 1,
      complete: b.complete !== false, spins: bindSpins(meta), glowKeys, flashMeshes: collectFlashMeshes(meta.group),
      hitFlash: 0, flashOn: false, holo: null, siteGroup: null, siteGlowKey: null, appear: 1,
    };
    if (!rec.complete) startConstruction(rec);
    buildings.set(b.id, rec);
    return rec;
  }
  function startConstruction(rec) {
    if (rec.holo) return;
    const holo = makeGhostFromMeta(rec.meta, true);
    const scaf = makeScaffold(rec.meta);
    const sg = new THREE.Group();
    sg.position.set(rec.x, rec.y, rec.z);
    holo.group.position.set(0, 0.02, 0);
    holo.group.rotation.set(0, 0, 0);
    sg.add(holo.group, scaf);
    const k = `bld:${rec.id}:site`;
    glowField.add(k, { x: rec.x, y: rec.y + Math.min(rec.meta.top, 3) * 0.9, z: rec.z, size: 1.5, color: '#9ffbf0', phase: 0.4, speed: 2.0, pulse: 0.4, alpha: 0.8 });
    scene.add(sg);
    rec.holo = holo; rec.siteGroup = sg; rec.siteGlowKey = k;
    rec.group.visible = false;
    rec.appear = 1;
  }
  function endConstruction(rec) {
    if (rec.siteGroup) { scene.remove(rec.siteGroup); rec.siteGroup = null; }
    if (rec.siteGlowKey) { glowField.remove(rec.siteGlowKey); rec.siteGlowKey = null; }
    rec.holo = null;
    rec.group.visible = true;
    rec.group.scale.setScalar(0.7);
    rec.appear = 0.001;
    fx.spawnSpark({ x: rec.x, z: rec.z }, null, '#9ffbf0');
    fx.burstDust(rec.x, rec.z, '#cfc9e8', 8);
  }
  function removeBuilding(rec) {
    scene.remove(rec.group);
    if (rec.siteGroup) scene.remove(rec.siteGroup);
    unregisterGlows(rec.glowKeys);
    if (rec.siteGlowKey) glowField.remove(rec.siteGlowKey);
    smoke.clearEmitters(`bld:${rec.id}:`);
    fx.burstDust(rec.x, rec.z, '#e2c9ae', 5);
    buildings.delete(rec.id);
  }
  function updateBuildingData(rec, b) {
    if (rec.owner !== (b.owner || 'player')) {
      rec.owner = b.owner || 'player';
      applyOwner(rec.meta, rec.owner);
      for (const g of rec.glowKeys) if (g.baseColor === 'owner') glowField.setColor(g.key, ownerColor(rec.owner));
    }
    if (typeof b.hp === 'number' && b.hp < rec.hp - 0.05) rec.hitFlash = 0.16;
    rec.hp = b.hp; rec.maxHp = b.maxHp || rec.maxHp;
    rec.progress = clamp(b.progress ?? rec.progress ?? 1, 0, 1);
    const complete = b.complete !== false;
    if (complete !== rec.complete) {
      rec.complete = complete;
      if (complete) endConstruction(rec); else startConstruction(rec);
    }
    if (b.c !== rec.c || b.r !== rec.r) {
      rec.c = b.c; rec.r = b.r;
      const w = toWorld(b.c, b.r); const y = surfaceY(map, b.c, b.r);
      rec.x = w.x; rec.z = w.z; rec.y = y;
      rec.group.position.set(w.x, y, w.z);
      if (rec.siteGroup) rec.siteGroup.position.set(w.x, y, w.z);
    }
  }

  // —— 单位 ——
  function addUnit(u) {
    const meta = buildUnitModel(u.type, u.owner || 'player');
    const scale = UNIT_SCALE[u.type] || 1.35;
    meta.group.scale.setScalar(scale);
    scene.add(meta.group);
    const w = toWorld(u.c, u.r);
    const hsh = hashStr(String(u.id));
    const ang = hsh * TAU;
    const rad = 0.20 + 0.1 * hashStr(`r${u.id}`);
    const tx = Number.isFinite(u.px) ? u.px : w.x;
    const tz = Number.isFinite(u.pz) ? u.pz : w.z;
    let yaw0;
    if ((u.owner || 'player') === 'player') yaw0 = Math.atan2(-tx * 0.25, -tz * 0.25 + 0.6);
    else yaw0 = Math.atan2(homeW.x - tx, homeW.z - tz);
    const rec = {
      id: u.id, type: u.type, owner: u.owner || 'player', meta, group: meta.group, scale,
      offX: Math.cos(ang) * rad, offZ: Math.sin(ang) * rad,
      x: tx, z: tz, visX: tx, visZ: tz, visY: surfaceY(map, u.c, u.r), c: u.c, r: u.r,
      hp: u.hp, maxHp: u.maxHp, yaw: yaw0, yawTarget: yaw0,
      hitFlash: 0, recoil: 0, flashOn: false, prevAttackFlash: u.attackFlash || 0,
      flashMeshes: collectFlashMeshes(meta.group), spins: bindSpins(meta), glowKeys: [], phase: hsh * TAU,
    };
    meta.glows.forEach((g, i) => {
      const k = `unit:${u.id}:g${i}`;
      glowField.add(k, {
        x: tx, y: rec.visY + g.y * scale, z: tz, size: g.size * scale * 0.9,
        color: g.color === 'owner' ? ownerColor(rec.owner) : g.color,
        phase: g.phase, speed: g.speed, pulse: g.pulse, alpha: g.alpha,
      });
      rec.glowKeys.push({ key: k, gx: g.x * scale, gy: g.y * scale, gz: g.z * scale, baseColor: g.color });
    });
    units.set(u.id, rec);
    return rec;
  }
  function removeUnit(rec) {
    scene.remove(rec.group);
    unregisterGlows(rec.glowKeys);
    fx.burstDust(rec.group.position.x, rec.group.position.z, '#d9d2ec', 4);
    units.delete(rec.id);
  }
  function updateUnitData(rec, u) {
    if (rec.owner !== (u.owner || 'player')) {
      rec.owner = u.owner || 'player';
      applyOwner(rec.meta, rec.owner);
      for (const g of rec.glowKeys) if (g.baseColor === 'owner') glowField.setColor(g.key, ownerColor(rec.owner));
    }
    const w = toWorld(u.c, u.r);
    const nx = Number.isFinite(u.px) ? u.px : w.x;
    const nz = Number.isFinite(u.pz) ? u.pz : w.z;
    const dx = nx - rec.x, dz = nz - rec.z;
    if (Math.hypot(dx, dz) > 0.002) rec.yawTarget = Math.atan2(dx, dz);
    rec.x = nx; rec.z = nz; rec.c = u.c; rec.r = u.r;
    if (typeof u.hp === 'number' && u.hp < rec.hp - 0.05) rec.hitFlash = 0.16;
    rec.hp = u.hp; rec.maxHp = u.maxHp || rec.maxHp;
    const af = u.attackFlash || 0;
    if (af > 0.01 && rec.prevAttackFlash <= 0.01) rec.recoil = 0.16;
    rec.prevAttackFlash = af;
  }

  // ──────────────────────────────────────────────────────────────────────────
  // setView / 状态
  // ──────────────────────────────────────────────────────────────────────────
  const viewState = {
    unitIds: new Set(), buildingId: null, districtId: null,
    hover: null, ghost: null, rangeHexes: null, buildHexes: null,
  };
  function setView(view) {
    if (!view || typeof view !== 'object') view = {};
    const v = view;
    // 选中：契约形状 + 宽松别名
    const unitIds = new Set();
    let buildingId = v.selectedBuildingId ?? null;
    let districtId = v.selectedDistrictId ?? null;
    const rawIds = [];
    if (Array.isArray(v.selectedUnitIds)) rawIds.push(...v.selectedUnitIds);
    if (Array.isArray(v.selectedIds)) rawIds.push(...v.selectedIds);
    if (v.selectedUnitId != null) rawIds.push(v.selectedUnitId);
    if (v.selectedId != null) rawIds.push(v.selectedId);
    for (const id of rawIds) {
      if (id == null) continue;
      if (units.has(id)) unitIds.add(id);
      else if (buildings.has(id)) buildingId = id;
      else if (districts.has(id)) districtId = id;
      else {
        // 还没 sync 到 / 未知：先当单位，等 sync 后再匹配
        unitIds.add(id);
      }
    }
    viewState.unitIds = unitIds;
    viewState.buildingId = buildingId;
    viewState.districtId = districtId;
    // hover
    let hv = v.hover ?? v.hoverHex ?? null;
    if (hv && typeof hv === 'object' && Number.isFinite(hv.c) && Number.isFinite(hv.r)) viewState.hover = { c: hv.c, r: hv.r };
    else viewState.hover = null;
    // ghost / placement
    let gh = v.ghost ?? v.placement ?? null;
    if (gh && typeof gh === 'object' && Number.isFinite(gh.c) && Number.isFinite(gh.r) && (gh.type || gh.buildingType)) {
      viewState.ghost = { type: gh.type || gh.buildingType, c: gh.c, r: gh.r, valid: gh.valid !== false };
    } else viewState.ghost = null;
    // range / build hexes
    const rh = v.rangeHexes ?? v.range ?? (Array.isArray(v.showRanges) ? v.showRanges : null);
    viewState.rangeHexes = Array.isArray(rh) ? rh : null;
    const bh = v.buildHexes ?? v.buildableHexes ?? null;
    viewState.buildHexes = Array.isArray(bh) ? bh : null;

    // 射程 / 可建范围（签名变了才重建）
    const rSig = viewState.rangeHexes ? viewState.rangeHexes.map((h) => `${h.c},${h.r}`).join(';') : '';
    if (rSig !== rangeSig) { rangeSig = rSig; rebuildRange(viewState.rangeHexes); }
    const bSig = viewState.buildHexes ? viewState.buildHexes.map((h) => `${h.c},${h.r}`).join(';') : '';
    if (bSig !== buildSig) { buildSig = bSig; rebuildBuild(viewState.buildHexes); }

    // 幽灵（类型 / 位置 / 合法性）
    const gSig = viewState.ghost ? `${viewState.ghost.type}|${viewState.ghost.c}|${viewState.ghost.r}|${viewState.ghost.valid ? 1 : 0}` : '';
    if (gSig !== ghostSig) { ghostSig = gSig; refreshGhost(); }

    invalidate();
  }
  function refreshGhost() {
    const g = viewState.ghost;
    if (!g) {
      ghostRoot.visible = false; ghostHexFill.visible = false; ghostHexBand.visible = false;
      ghostCur = null; return;
    }
    let ent = ghostCache.get(g.type);
    if (!ent) {
      const src = buildBuildingModel(g.type, 'player');
      const holo = makeGhostFromMeta(src, g.valid);
      ent = { src, holo };
      ghostCache.set(g.type, ent);
    }
    const holo = ent.holo;
    const col = g.valid ? '#7ff5e4' : '#ff5a6e';
    holo.matFill.color.set(col);
    holo.matWire.color.set(col);
    if (ghostCur !== g.type || ghostRoot.children[0] !== holo.group) {
      ghostRoot.clear(); ghostRoot.add(holo.group);
      ghostCur = g.type;
    }
    ghostRoot.visible = true;
    const w = toWorld(g.c, g.r);
    const y = surfaceY(map, g.c, g.r);
    ghostRoot.position.set(w.x, y, w.z);
    ghostHexFill.material.color.set(col);
    ghostHexBand.material.color.set(g.valid ? '#a5fff4' : '#ff9aa6');
    ghostHexFill.position.set(w.x, fillYAt(g.c, g.r) + 0.02, w.z);
    ghostHexBand.position.set(w.x, fillYAt(g.c, g.r) + 0.025, w.z);
    ghostHexFill.visible = true; ghostHexBand.visible = true;
  }

  // ──────────────────────────────────────────────────────────────────────────
  // sync(state)
  // ──────────────────────────────────────────────────────────────────────────
  const seenFx = new Set();
  function consumeFx(list) {
    if (!Array.isArray(list) || !list.length) return;
    for (const f of list) {
      if (!f || f.id == null || seenFx.has(f.id)) continue;
      seenFx.add(f.id);
      const color = f.color || '#9ffcf0';
      const ttl = f.maxTtl ?? f.ttl ?? 0.3;
      if (f.type === 'shot') fx.spawnShot(f.from, f.to, color, ttl);
      else if (f.type === 'hit') fx.spawnHit(f.from, f.to, color);
      else if (f.type === 'boom') fx.spawnBoom(f.from, f.to, color);
      else if (f.type === 'spark') fx.spawnSpark(f.from, f.to, color);
      else fx.spawnSpark(f.from, f.to, '#9ffcf0');
    }
    if (seenFx.size > 350) {
      const cur = new Set(list.map((f) => f && f.id));
      for (const id of [...seenFx]) if (!cur.has(id)) seenFx.delete(id);
    }
  }
  function updateNodesVisibility() {
    // 有建筑压在节点格上时隐藏节点模型与小图标
    const covered = new Set();
    for (const rec of buildings.values()) covered.add(hexKey(rec.c, rec.r));
    for (const [k, rec] of nodes) {
      const hide = covered.has(k);
      if (rec.group.visible === hide) rec.group.visible = !hide;
      if (rec.icon) rec.icon.visible = !hide;
    }
  }
  function sync(state) {
    if (!state || typeof state !== 'object') return;
    stateRef = state;
    // 街区
    if (state.districts) {
      for (const id of Object.keys(state.districts)) {
        const d = state.districts[id]; const pos = districtPos(id);
        if (!d || !pos) continue;
        const rec = districts.get(id);
        if (!rec) addDistrict(id, d, pos); else updateDistrictData(rec, d);
      }
    }
    // 建筑
    if (Array.isArray(state.buildings)) {
      const seen = new Set();
      for (const b of state.buildings) {
        if (!b || b.id == null) continue;
        seen.add(b.id);
        const rec = buildings.get(b.id);
        if (!rec) addBuilding(b); else updateBuildingData(rec, b);
      }
      for (const [id, rec] of [...buildings]) if (!seen.has(id)) removeBuilding(rec);
    }
    // 单位
    if (Array.isArray(state.units)) {
      const seen = new Set();
      for (const u of state.units) {
        if (!u || u.id == null) continue;
        if (typeof u.hp === 'number' && u.hp <= 0) continue;
        seen.add(u.id);
        const rec = units.get(u.id);
        if (!rec) addUnit(u); else updateUnitData(rec, u);
      }
      for (const [id, rec] of [...units]) if (!seen.has(id)) removeUnit(rec);
    }
    consumeFx(state.fx);
    updateNodesVisibility();
    invalidate();
  }

  // ──────────────────────────────────────────────────────────────────────────
  // 每帧动态
  // ──────────────────────────────────────────────────────────────────────────
  let paused = false, running = true, rafId = 0, dirty = true, lastNow = 0;
  const flashMat = new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false });

  function updateCamera(dt) {
    const k = dt > 0 ? 1 - Math.exp(-dt * 6.4) : 0;
    let moving = false;
    const dx = CAM.goalX - CAM.x, dz = CAM.goalZ - CAM.z, dy = wrapAngle(CAM.goalYaw - CAM.yaw), dd = CAM.goalDist - CAM.dist;
    if (Math.abs(dx) > 0.002 || Math.abs(dz) > 0.002 || Math.abs(dy) > 0.0008 || Math.abs(dd) > 0.005) moving = true;
    if (dt > 0) {
      CAM.x += dx * k; CAM.z += dz * k; CAM.yaw = wrapAngle(CAM.yaw + dy * k); CAM.dist += dd * k;
    }
    CAM.x = clamp(CAM.x, CAM_LIMIT.minX, CAM_LIMIT.maxX);
    CAM.z = clamp(CAM.z, CAM_LIMIT.minZ, CAM_LIMIT.maxZ);
    CAM.dist = clamp(CAM.dist, CAM_LIMIT.minDist, CAM_LIMIT.maxDist);
    const cp = Math.cos(CAM.pitch), sp = Math.sin(CAM.pitch);
    camera.position.set(CAM.x + Math.sin(CAM.yaw) * cp * CAM.dist, 0.2 + sp * CAM.dist, CAM.z + Math.cos(CAM.yaw) * cp * CAM.dist);
    camera.lookAt(CAM.x, 0.2, CAM.z);
    camera.updateMatrixWorld();
    return moving;
  }
  function applyCameraNow() {
    CAM.x = CAM.goalX; CAM.z = CAM.goalZ; CAM.yaw = CAM.goalYaw; CAM.dist = CAM.goalDist;
    updateCamera(0);
  }
  const _pv = new THREE.Vector3();
  function projectOverlay(x, y, z) {
    _pv.set(x, y, z).project(camera);
    if (_pv.z < -1 || _pv.z > 1) return null;
    return { x: _pv.x * 0.5 * W, y: _pv.y * 0.5 * H };
  }

  function updateUnits(dt, t) {
    for (const rec of units.values()) {
      const k = 1 - Math.exp(-dt * 16);
      if (dt > 0) { rec.visX += (rec.x - rec.visX) * k; rec.visZ += (rec.z - rec.visZ) * k; }
      // 朝向
      let dyaw = wrapAngle(rec.yawTarget - rec.yaw);
      if (dt > 0) rec.yaw = wrapAngle(rec.yaw + dyaw * (1 - Math.exp(-dt * 10)));
      // 地面高度
      const hx = proj.toHex(rec.visX, rec.visZ);
      const ty = hx ? surfaceY(map, hx.c, hx.r) : rec.visY;
      rec.visY += (ty - rec.visY) * (dt > 0 ? 1 - Math.exp(-dt * 8) : 1);
      // 悬浮 / 待机起伏
      let hover = 0, bob = 0;
      if (rec.type === 'drone') { hover = 0.46; bob = Math.sin(t * 1.9 + rec.phase) * 0.10; }
      else if (rec.type === 'worker') bob = Math.sin(t * 5.2 + rec.phase) * 0.018;
      else if (rec.type === 'patrol') bob = Math.sin(t * 3.1 + rec.phase) * 0.012;
      else if (rec.type === 'mech') bob = Math.abs(Math.sin(t * 2.4 + rec.phase)) * 0.028;
      else if (rec.type === 'ghost') bob = Math.sin(t * 2.6 + rec.phase) * 0.022;
      // 后坐
      if (dt > 0) rec.recoil = Math.max(0, rec.recoil - dt);
      const recAmt = rec.recoil > 0 ? (rec.recoil / 0.16) * 0.12 : 0;
      const rx = -Math.sin(rec.yaw) * recAmt, rz = -Math.cos(rec.yaw) * recAmt;
      // 受击闪白 / 弹跳
      if (dt > 0) rec.hitFlash = Math.max(0, rec.hitFlash - dt);
      const flashOn = rec.hitFlash > 0;
      if (rec.flashOn !== flashOn) {
        rec.flashOn = flashOn;
        for (const m of rec.flashMeshes) m.material = flashOn ? flashMat : MAT.lit;
      }
      const hitPunch = rec.hitFlash > 0 ? 1 + 0.22 * (rec.hitFlash / 0.16) : 1;
      const sc = rec.scale * hitPunch;
      rec.group.scale.set(sc, rec.scale * (2 - hitPunch), sc);
      rec.group.position.set(rec.visX + rec.offX + rx, rec.visY + hover + bob, rec.visZ + rec.offZ + rz);
      rec.group.rotation.y = rec.yaw;
      updateSpins(rec.spins, t);
      // 光晕跟随
      if (rec.glowKeys.length) {
        const cs = Math.cos(rec.yaw), sn = Math.sin(rec.yaw);
        for (const g of rec.glowKeys) {
          const gx = g.gx, gz = g.gz;
          glowField.move(g.key, rec.group.position.x + gx * cs + gz * sn, rec.group.position.y + g.gy, rec.group.position.z - gx * sn + gz * cs);
        }
      }
    }
  }

  function updateEntityAnims(dt, t) {
    const lists = [districts, buildings];
    for (const m of lists) for (const rec of m.values()) {
      updateSpins(rec.spins, t);
      if (dt > 0) rec.hitFlash = Math.max(0, rec.hitFlash - dt);
      const flashOn = rec.hitFlash > 0 && !(rec.kindIsBuilding && !rec.complete);
      if (rec.flashOn !== flashOn) {
        rec.flashOn = flashOn;
        for (const mesh of rec.flashMeshes) mesh.material = flashOn ? flashMat : MAT.lit;
      }
      if (rec.id && buildings.has(rec.id)) {
        // 在建建筑：全息上下浮动
        if (!rec.complete && rec.siteGroup) {
          rec.siteGroup.position.y = rec.y + 0.035 * Math.sin(t * 1.7 + rec.x);
        } else if (rec.appear < 1) {
          rec.appear = Math.min(1, rec.appear + dt * 2.2);
          const e = 1 + 2.2 * Math.pow(rec.appear - 1, 3) + 1.2 * Math.pow(rec.appear - 1, 2);
          const s = Math.max(0.5, e);
          rec.group.scale.setScalar(s);
          if (rec.appear >= 1) rec.group.scale.setScalar(1);
        }
      }
    }
  }

  // 选中 / 悬停 / 幽灵 的 3D 高亮位置
  function updateHighlights(t) {
    let hb = 0, sf = 0, ur = 0;
    const pushHex = (c, r) => {
      if (hb >= selHexPool.length) return;
      const w = toWorld(c, r); const y = fillYAt(c, r) + 0.04;
      const band = selHexPool[hb]; band.position.set(w.x, y, w.z); band.visible = true;
      band.scale.setScalar(1 + 0.018 * Math.sin(t * 2.6));
      const fill = selFillPool[sf]; fill.position.set(w.x, y - 0.01, w.z); fill.visible = true; fill.scale.setScalar(1 + 0.018 * Math.sin(t * 2.6));
      hb++; sf++;
    };
    // 选中建筑 / 街区
    const selB = viewState.buildingId ? buildings.get(viewState.buildingId) : null;
    if (selB) pushHex(selB.c, selB.r);
    const selD = viewState.districtId ? districts.get(viewState.districtId) : null;
    if (selD) pushHex(selD.c, selD.r);
    // 选中单位
    let anySel = false;
    for (const id of viewState.unitIds) {
      const rec = units.get(id); if (!rec) continue;
      anySel = true;
      if (ur < selUnitPool.length) {
        const ring = selUnitPool[ur++];
        ring.position.set(rec.group.position.x, rec.visY + 0.075, rec.group.position.z);
        ring.visible = true;
        const s = 1 + 0.05 * Math.sin(t * 4 + rec.phase);
        ring.scale.setScalar(s);
        ring.rotation.y = t * 0.7;
      }
    }
    for (let i = hb; i < selHexPool.length; i++) if (selHexPool[i].visible) selHexPool[i].visible = false;
    for (let i = sf; i < selFillPool.length; i++) if (selFillPool[i].visible) selFillPool[i].visible = false;
    for (let i = ur; i < selUnitPool.length; i++) if (selUnitPool[i].visible) selUnitPool[i].visible = false;
    // 悬停
    const hv = viewState.hover;
    if (hv) {
      const w = toWorld(hv.c, hv.r); const y = fillYAt(hv.c, hv.r) + 0.035;
      hoverFill.position.set(w.x, y, w.z); hoverBand.position.set(w.x, y + 0.005, w.z);
      hoverFill.visible = true; hoverBand.visible = true;
      hoverFill.scale.setScalar(1 + 0.012 * Math.sin(t * 3.4));
    } else { hoverFill.visible = false; hoverBand.visible = false; }
    // 幽灵：轻微呼吸
    if (viewState.ghost) {
      const w = toWorld(viewState.ghost.c, viewState.ghost.r);
      ghostRoot.position.y = surfaceY(map, viewState.ghost.c, viewState.ghost.r) + 0.035 * Math.sin(t * 2.2);
    }
  }

  // 血条 + 标签（overlay）
  let barCount = 0;
  function pushBar(p, w, h, frac, color, opts = {}) {
    if (!p || barCount >= BAR_MAX) return;
    const i = barCount++;
    const bgW = w + 4, bgH = h + 4;
    _bv.set(p.x, p.y, 2.2); _bs.set(bgW, bgH, 1); _bm.compose(_bv, _bq, _bs); barBg.setMatrixAt(i, _bm);
    const fw = Math.max(0.01, w * clamp(frac, 0, 1));
    _bv.set(p.x - w / 2 + fw / 2, p.y, 2.4); _bs.set(fw, h, 1); _bm.compose(_bv, _bq, _bs); barFg.setMatrixAt(i, _bm);
    _bc.set(opts.color || color);
    barFg.setColorAt(i, _bc);
    if (opts.alpha !== undefined) { /* instanced material shared; no per-instance alpha */ }
  }
  function hpColor(rec) {
    const f = rec.maxHp > 0 ? rec.hp / rec.maxHp : 1;
    if (f < 0.3) return '#ff726c';
    return ownerColor(rec.owner || 'neutral');
  }

  function updateOverlay(t) {
    barCount = 0;
    const hv = viewState.hover;
    const hk = hv ? hexKey(hv.c, hv.r) : '';
    const selB = viewState.buildingId ? buildings.get(viewState.buildingId) : null;
    const selD = viewState.districtId ? districts.get(viewState.districtId) : null;

    // —— 街区名牌（始终显示）——
    for (const rec of districts.values()) {
      const p = projectOverlay(rec.x, rec.y + rec.meta.labelY, rec.z);
      const sp = rec.label.sprite;
      if (!p) { sp.visible = false; continue; }
      sp.visible = true;
      sp.position.set(p.x, p.y + rec.label.h / 2 + 8, 1);
    }
    // —— 节点图标 ——
    const covered = new Set();
    for (const rec of buildings.values()) covered.add(hexKey(rec.c, rec.r));
    for (const [k, rec] of nodes) {
      const icon = rec.icon; if (!icon) continue;
      if (covered.has(k)) { icon.visible = false; continue; }
      const p = projectOverlay(rec.x, rec.y + 1.22, rec.z);
      if (!p) { icon.visible = false; continue; }
      icon.visible = true;
      icon.position.set(p.x, p.y, 1);
      const hov = hv && hv.c === rec.c && hv.r === rec.r;
      const s = hov ? 1.22 : 1;
      icon.scale.set(NODE_ICON_SIZE * s, NODE_ICON_SIZE * s, 1);
    }

    // —— 血条 / 进度条 ——
    for (const rec of units.values()) {
      const sel = viewState.unitIds.has(rec.id);
      const hov = hk && hexKey(rec.c, rec.r) === hk;
      const damaged = rec.hp < rec.maxHp - 0.3;
      if (!(sel || hov || damaged)) continue;
      const p = projectOverlay(rec.group.position.x, rec.group.position.y + rec.meta.barY * rec.scale + 0.1, rec.group.position.z);
      if (!p) continue;
      const multi = viewState.unitIds.size > 3;
      const w = sel ? (multi ? 23 : 32) : (multi ? 20 : 28), h = multi ? 3.4 : 4;
      pushBar(p, w, h, rec.maxHp > 0 ? rec.hp / rec.maxHp : 0, hpColor(rec));
    }
    for (const rec of buildings.values()) {
      const sel = rec.id === viewState.buildingId;
      const hov = hk && hexKey(rec.c, rec.r) === hk;
      if (!rec.complete) {
        // 在建：进度条（青色）
        const p = projectOverlay(rec.x, rec.y + Math.min(rec.meta.barY, rec.meta.top * 0.8 + 0.8), rec.z);
        if (!p) continue;
        pushBar({ x: p.x, y: p.y }, 42, 4.5, rec.progress, '#8ff6e8');
        if (sel) pushBar({ x: p.x, y: p.y - 8 }, 34, 2, clamp(rec.hp / Math.max(1, rec.maxHp), 0, 1), '#ffb57a');
        continue;
      }
      const damaged = rec.hp < rec.maxHp - 0.5;
      if (!(sel || hov || damaged)) continue;
      const p = projectOverlay(rec.x, rec.y + rec.meta.barY, rec.z);
      if (!p) continue;
      const w = sel ? 46 : 38, h = 4.5;
      pushBar(p, w, h, rec.hp / Math.max(1, rec.maxHp), hpColor(rec));
      if (sel) pushBar({ x: p.x, y: p.y - 7 }, w, 2, rec.hp / Math.max(1, rec.maxHp), hpColor(rec));
    }
    for (const rec of districts.values()) {
      const sel = rec.id === viewState.districtId;
      const hov = hk && hexKey(rec.c, rec.r) === hk;
      const damaged = rec.hp < rec.maxHp - 1;
      if (!(sel || hov || damaged)) continue;
      const p = projectOverlay(rec.x, rec.y + rec.meta.barY, rec.z);
      if (!p) continue;
      const w = sel ? 62 : 50, h = 5;
      pushBar(p, w, h, rec.hp / Math.max(1, rec.maxHp), hpColor(rec));
      if (sel) pushBar({ x: p.x, y: p.y - 7.5 }, w, 2, rec.hp / Math.max(1, rec.maxHp), hpColor(rec));
    }
    barBg.count = barCount; barFg.count = barCount;
    barBg.visible = barFg.visible = barCount > 0;
    barBg.instanceMatrix.needsUpdate = true;
    barFg.instanceMatrix.needsUpdate = true;
    if (barFg.instanceColor) barFg.instanceColor.needsUpdate = true;

    // —— 选中标签 ——
    let selText = '', selColor = '#ffe1a0', selSub = '', selAnchor = null;
    if (selB) { selText = bName(selB.type); selColor = ownerColor(selB.owner); selSub = OWNER_NAMES[selB.owner] || ''; selAnchor = projectOverlay(selB.x, selB.y + selB.meta.barY + 0.55, selB.z); }
    else if (viewState.unitIds.size === 1) {
      const [uid] = viewState.unitIds; const rec = units.get(uid);
      if (rec) {
        selText = uName(rec.type); selColor = ownerColor(rec.owner); selSub = OWNER_NAMES[rec.owner] || '';
        selAnchor = projectOverlay(rec.group.position.x, rec.group.position.y + rec.meta.barY * rec.scale + 1.05, rec.group.position.z);
      }
    } else if (viewState.unitIds.size > 1) {
      let sx = 0, sy = 0, sz = 0, n = 0;
      for (const id of viewState.unitIds) { const r = units.get(id); if (r) { sx += r.group.position.x; sy += r.group.position.y; sz += r.group.position.z; n++; } }
      if (n) { selText = `已选 ${n} 支单位`; selColor = '#ffe1a0'; selAnchor = projectOverlay(sx / n, sy / n + 1.9, sz / n); }
    }
    if (selText && selAnchor) {
      setTag(selTag, selText, selColor, selSub);
      selTag.sprite.visible = true;
      selTag.sprite.position.set(selAnchor.x, selAnchor.y + selTag.h / 2, 2);
    } else selTag.sprite.visible = false;

    // —— 悬停标签（街区已有常驻名牌，不再重复）——
    let hText = '', hColor = '#8ff8ec', hSub = '', hAnchor = null;
    if (hv) {
      const w = toWorld(hv.c, hv.r);
      const foundD = [...districts.values()].some((d) => d.c === hv.c && d.r === hv.r);
      const foundB = [...buildings.values()].filter((b) => b.c === hv.c && b.r === hv.r && b.complete);
      const foundU = [...units.values()].filter((u) => u.c === hv.c && u.r === hv.r);
      if (foundD) { /* 常驻街区名牌已显示名称 */ }
      else if (foundB.length) {
        hText = bName(foundB[0].type); hColor = ownerColor(foundB[0].owner); hSub = OWNER_NAMES[foundB[0].owner] || '';
        hAnchor = projectOverlay(w.x, foundB[0].y + foundB[0].meta.top + 0.95, w.z);
      } else if (foundU.length) {
        const counts = new Map();
        for (const u of foundU) counts.set(u.type, (counts.get(u.type) || 0) + 1);
        const [ut, cnt] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
        hText = uName(ut) + (cnt > 1 ? ` ×${cnt}` : ''); hColor = ownerColor(foundU[0].owner); hSub = OWNER_NAMES[foundU[0].owner] || '';
        const top = Math.max(...foundU.map((u) => u.group.position.y + u.meta.top * u.scale));
        hAnchor = projectOverlay(w.x, top + 0.9, w.z);
      } else {
        const nodeRec = nodes.get(hexKey(hv.c, hv.r));
        if (nodeRec) { const m = NODE_META[nodeRec.kind]; hText = m ? m.name : '资源节点'; hColor = m ? m.color : '#c9b8e0'; hSub = ''; hAnchor = projectOverlay(w.x, unitBumpY(hv.c, hv.r) + 1.55, w.z); }
      }
    }
    // 选中时不再重复悬停标签
    const selContainsHover = hv && ((selB && selB.c === hv.c && selB.r === hv.r) || (selD && selD.c === hv.c && selD.r === hv.r) || [...viewState.unitIds].some((id) => { const r = units.get(id); return r && r.c === hv.c && r.r === hv.r; }));
    if (hText && hAnchor && !selContainsHover) {
      setTag(hoverTag, hText, hColor, hSub);
      hoverTag.sprite.visible = true;
      hoverTag.sprite.position.set(hAnchor.x, hAnchor.y + hoverTag.h / 2, 2.1);
    } else hoverTag.sprite.visible = false;

    // —— 幽灵标签 ——
    if (viewState.ghost) {
      const g = viewState.ghost;
      const w = toWorld(g.c, g.r);
      const name = bName(g.type);
      const ent = ghostCache.get(g.type);
      const top = ent ? ent.src.top : 2;
      const p = projectOverlay(w.x, surfaceY(map, g.c, g.r) + top + 0.55, w.z);
      if (p) {
        setTag(ghostTag, name, g.valid ? '#7ff5e4' : '#ff6b7c', g.valid ? '可建造' : '无法在此建造');
        ghostTag.sprite.visible = true;
        ghostTag.sprite.position.set(p.x, p.y + ghostTag.h / 2, 2.2);
      } else ghostTag.sprite.visible = false;
    } else ghostTag.sprite.visible = false;
  }
  function unitBumpY(c, r) { const t = map.terrain?.[r]?.[c]; return t === 'w' ? WATER_Y : surfaceY(map, c, r); }

  function updateDynamic(dt, t) {
    waterMat.uniforms.uTime.value = t;
    glowField.update(t);
    smoke.update(dt, t);
    fx.update(dt, t);
    snow.update(t, { x: CAM.x, z: CAM.z });
    // 灯源呼吸
    homeLight.intensity = 12 + Math.sin(t * 1.25) * 1.3 + Math.sin(t * 3.7) * 0.6;
    neonLight.intensity = 7 + Math.sin(t * 1.1 + 1.4) * 1.2 + Math.sin(t * 4.3) * 0.5;
    lakeLight.intensity = 7 + Math.sin(t * 0.8 + 2.1) * 1.1;
    updateEntityAnims(dt, t);
    updateUnits(dt, t);
    updateHighlights(t);
    updateOverlay(t);
  }

  function renderFrame() {
    renderer.autoClear = true;
    renderer.render(scene, camera);
    renderer.autoClear = false;
    renderer.clearDepth();
    renderer.render(overlayScene, overlayCam);
    renderer.autoClear = true;
  }

  function frame(now) {
    rafId = 0;
    if (!running) return;
    const rawDt = Math.min(0.06, Math.max(0, (now - lastNow) / 1000));
    lastNow = now;
    // 自动跟随布局变化（例如游戏屏从 hidden 变 visible）
    const cw = canvas.clientWidth || 0, ch = canvas.clientHeight || 0;
    if (cw && ch && (Math.abs(cw - W) > 1 || Math.abs(ch - H) > 1)) resize();
    const camMoving = updateCamera(rawDt);
    if (!paused) {
      simTime += rawDt;
      updateDynamic(rawDt, simTime);
      renderFrame();
    } else if (dirty || camMoving) {
      updateDynamic(0, simTime);
      renderFrame();
    }
    dirty = false;
    if (!paused || camMoving) schedule();
  }
  function schedule() {
    if (!rafId && running) rafId = requestAnimationFrame(frame);
  }
  function invalidate() {
    dirty = true;
    if (!rafId && running) { lastNow = performance.now(); schedule(); }
  }

  // ──────────────────────────────────────────────────────────────────────────
  // 尺寸 / 相机 API / 换算
  // ──────────────────────────────────────────────────────────────────────────
  function resize() {
    if (!running) return;
    const rect = typeof canvas.getBoundingClientRect === 'function' ? canvas.getBoundingClientRect() : { width: 0, height: 0 };
    let cw = canvas.clientWidth || rect.width || 0;
    let ch = canvas.clientHeight || rect.height || 0;
    if (!cw || !ch) { cw = (typeof window !== 'undefined' && window.innerWidth) || 1440; ch = (typeof window !== 'undefined' && window.innerHeight) || 900; }
    W = Math.max(1, Math.round(cw)); H = Math.max(1, Math.round(ch));
    DPR = Math.min((typeof window !== 'undefined' && window.devicePixelRatio) || 1, 1.75);
    renderer.setPixelRatio(DPR);
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    // 构图让位给 HUD：右侧约 320 面板、顶部 64、底部约 110
    const sx = Math.min(112, W * 0.078);
    const sy = Math.min(16, H * 0.008);
    camera.setViewOffset(W, H, sx, sy, W, H);
    camera.updateProjectionMatrix();
    overlayCam.left = -W / 2; overlayCam.right = W / 2; overlayCam.top = H / 2; overlayCam.bottom = -H / 2;
    overlayCam.updateProjectionMatrix();
    const scale = (H * DPR) / (2 * Math.tan((CAM_FOV * DEG) / 2));
    glowField.setScale(scale); smoke.setScale(scale); fx.setScale(scale); snow.setScale(scale);
    dirty = true;
    if (paused) invalidate();
  }

  const raycaster = new THREE.Raycaster();
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.2);
  const _hit = new THREE.Vector3();
  const _ndc = new THREE.Vector2();
  function screenToHex(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const px = (clientX - rect.left) / rect.width;
    const py = (clientY - rect.top) / rect.height;
    _ndc.set(px * 2 - 1, -(py * 2 - 1));
    camera.updateMatrixWorld();
    raycaster.setFromCamera(_ndc, camera);
    const hit = raycaster.ray.intersectPlane(groundPlane, _hit);
    if (!hit) return null;
    const h = proj.toHex(hit.x, hit.z);
    if (!h || h.c < 0 || h.r < 0 || h.c >= cols || h.r >= rows) return null;
    return { c: h.c, r: h.r };
  }
  function worldToScreen(x, z) {
    camera.updateMatrixWorld();
    const rect = canvas.getBoundingClientRect();
    const rw = rect.width || W, rh = rect.height || H;
    _pv.set(x, 0.25, z).project(camera);
    if (_pv.z < -1 || _pv.z > 1) return null;
    return { x: (_pv.x * 0.5 + 0.5) * rw, y: (-_pv.y * 0.5 + 0.5) * rh };
  }
  function clampGoal() {
    CAM.goalX = clamp(CAM.goalX, CAM_LIMIT.minX, CAM_LIMIT.maxX);
    CAM.goalZ = clamp(CAM.goalZ, CAM_LIMIT.minZ, CAM_LIMIT.maxZ);
    CAM.goalDist = clamp(CAM.goalDist, CAM_LIMIT.minDist, CAM_LIMIT.maxDist);
    CAM.goalYaw = wrapAngle(CAM.goalYaw);
  }
  function focusHex(c, r, immediate = false) {
    if (!Number.isFinite(c) || !Number.isFinite(r)) return;
    const w = toWorld(Math.round(c), Math.round(r));
    CAM.goalX = w.x; CAM.goalZ = w.z; clampGoal();
    if (immediate) { CAM.x = CAM.goalX; CAM.z = CAM.goalZ; updateCamera(0); }
    invalidate();
  }
  function panBy(dx, dz) {
    if (!Number.isFinite(dx) || !Number.isFinite(dz)) return;
    CAM.goalX += dx; CAM.goalZ += dz; clampGoal(); invalidate();
  }
  function rotateBy(rad) {
    if (!Number.isFinite(rad)) return;
    CAM.goalYaw = wrapAngle(CAM.goalYaw + rad); invalidate();
  }
  function zoomBy(factor) {
    if (!Number.isFinite(factor) || factor <= 0) return;
    CAM.goalDist = clamp(CAM.goalDist * factor, CAM_LIMIT.minDist, CAM_LIMIT.maxDist); invalidate();
  }
  function resetCamera() {
    CAM.goalX = INITIAL_CAM.x; CAM.goalZ = INITIAL_CAM.z; CAM.goalYaw = INITIAL_CAM.yaw; CAM.goalDist = INITIAL_CAM.dist;
    clampGoal(); invalidate();
  }
  function getCameraInfo() {
    return {
      target: { x: CAM.x, z: CAM.z }, yaw: CAM.yaw, dist: CAM.dist, pitch: CAM.pitch, fov: CAM.fov,
      goal: { target: { x: CAM.goalX, z: CAM.goalZ }, yaw: CAM.goalYaw, dist: CAM.goalDist },
      viewport: { width: W, height: H, dpr: DPR },
    };
  }
  function setPaused(p) {
    p = !!p;
    if (paused === p) return;
    paused = p;
    lastNow = performance.now();
    dirty = true;
    if (!paused) schedule(); else invalidate();
  }
  function renderOnce() {
    // 截图 / 暂停重绘：把待处理的相机运动直接落位，保证画面与目标一致
    CAM.x = CAM.goalX; CAM.z = CAM.goalZ; CAM.yaw = CAM.goalYaw; CAM.dist = CAM.goalDist;
    updateCamera(0);
    updateDynamic(0, simTime);
    renderFrame();
    dirty = false;
  }

  // ── 监听 & 启动 ───────────────────────────────────────────────────────────
  const onWinResize = () => { resize(); };
  window.addEventListener('resize', onWinResize);
  let ro = null;
  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(() => { resize(); });
    ro.observe(canvas);
  }
  resize();
  applyCameraNow();
  lastNow = performance.now();
  running = true;
  dirty = true;
  schedule();

  // ── dispose ───────────────────────────────────────────────────────────────
  function dispose() {
    running = false;
    if (rafId) cancelAnimationFrame(rafId); rafId = 0;
    window.removeEventListener('resize', onWinResize);
    if (ro) { try { ro.disconnect(); } catch { /* ignore */ } ro = null; }
    // 释放几何 / 材质 / 贴图
    const disposed = new Set();
    const release = (obj) => {
      obj.traverse((o) => {
        if (o.geometry && !disposed.has(o.geometry)) { disposed.add(o.geometry); try { o.geometry.dispose(); } catch { /* ignore */ } }
        const mats = Array.isArray(o.material) ? o.material : (o.material ? [o.material] : []);
        for (const m of mats) {
          if (!m) continue;
          if (m.map && !disposed.has(m.map)) { disposed.add(m.map); try { m.map.dispose(); } catch { /* ignore */ } }
          if (!disposed.has(m)) { disposed.add(m); try { m.dispose(); } catch { /* ignore */ } }
        }
      });
    };
    try { release(scene); release(overlayScene); } catch { /* ignore */ }
    try { glowField.dispose(); smoke.dispose(); snow.dispose(); fx.dispose(); } catch { /* ignore */ }
    try { waterMat.dispose(); backdrop.dispose(); groundTex.map.dispose(); groundTex.bump.dispose(); } catch { /* ignore */ }
    try { renderer.dispose(); } catch { /* ignore */ }
    if (renderer.forceContextLoss) { try { renderer.forceContextLoss(); } catch { /* ignore */ } }
    districts.clear(); buildings.clear(); units.clear(); nodes.clear(); ghostCache.clear(); seenFx.clear();
  }

  // 对外 API
  return {
    sync, setView, resize, dispose,
    setPaused,
    screenToHex, worldToScreen,
    focusHex, panBy, rotateBy, zoomBy, resetCamera,
    getCameraInfo, renderOnce,
    // 调试 / 可选扩展
    __debug: { scene, camera, renderer, CAM, viewState, districts, buildings, units, glowField, terrain, SOFTWARE },
  };
}
