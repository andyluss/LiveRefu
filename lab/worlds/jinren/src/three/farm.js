// 《金稔纪 · 万穗长明》主屏 3D —— 长明庄
// createFarmScene({ canvas, reducedMotion, onSelectField, onSelectPlace, onAnchors, onError })
// 返回 { sync, focusPlace, setSelectedField, resize, dispose, getStats, available }
//
// 结构：
//   farm-utils.js      数学 / 合批几何袋 / 地形函数 / Canvas 贴图 / 风摆与水面材质
//   farm-world.js      浮空台地、云海、远山、小路、草与野花、树石草垛、风车、角蹄兽
//   farm-landmarks.js  长明灶 / 留种祠 / 云渠（水闸·水车·磨坊·金桥）/ 金桥墟 / 雾岭守望台
//   farm-crops.js      五块可点击的田 + 五谷 InstancedMesh（进度/成熟/选中/田面湿度）
//   farm-actors.js     禾裔人物（猫耳 · 绒尾 · 待机小动作）
//   farm-effects.js    天穹、镰月、云、飞鸟、雨雪、光尘、炊烟、灶火/烽火
//   farm.js（本文件）  相机/轨道/点选/锚点/季节天光/生命周期/统计
import * as THREE from '../../vendor/three.module.js';
import {
  GeoBag, makeWindUniforms, clamp, lerp, smoothstep, easeInOutCubic, createRadialTexture,
} from './farm-utils.js';
import { buildEnvironment, buildPathsAndGround, buildFloraAndProps } from './farm-world.js';
import { buildLandmarks } from './farm-landmarks.js';
import { createFieldUnits, FIELD_LAYOUT, FIELD_IDS } from './farm-crops.js';
import { createActors } from './farm-actors.js';
import {
  createSky, createSkyProps, createRain, createSnow, createMotes, createBirds,
  createPuffPool, createFire,
} from './farm-effects.js';

export { FIELD_LAYOUT, FIELD_IDS };

export const ANCHOR_DEFS = [
  { id: 'home', label: '长明灶' },
  { id: 'fields', label: '五块田' },
  { id: 'canal', label: '云渠' },
  { id: 'market', label: '金桥墟' },
  { id: 'watch', label: '雾岭' },
  { id: 'seedhall', label: '留种祠' },
];

const VIEW_DEFS = {
  // 桌面 overview：让 长明灶—五块田—金桥墟—雾岭 都落在 1440 宽中央可见区 [325,1042] 里
  overview: { target: [2.4, 1.8, -1.0], pos: [2.4, 33.5, 56.2], fov: 32 },
  home: { target: [-10.3, 2.8, -5.9], pos: [-4.6, 9.4, 12.4], fov: 33 },
  fields: { target: [0.5, 1.2, 2.9], pos: [0.9, 14.8, 22.6], fov: 33 },
  canal: { target: [-3.4, 1.5, -2.7], pos: [-0.6, 8.6, 12.8], fov: 36 },
  market: { target: [10.75, 2.5, 2.9], pos: [5.0, 12.8, 16.0], fov: 33 },
  watch: { target: [10.6, 6.0, -9.9], pos: [6.0, 12.6, 3.6], fov: 33 },
  seedhall: { target: [-8.85, 3.1, -10.9], pos: [-7.4, 12.2, 0.2], fov: 33 },
};
export const VIEW_IDS = ['overview', 'home', 'fields', 'canal', 'market', 'watch', 'seedhall'];

// ---------------- 天光/季节/天气 ----------------
const ATMO_BASE = {
  skyTop: '#5d7f9f', skyMid: '#d7a878', skyHorizon: '#ffd88c',
  sunColor: '#ffd07a', sunIntensity: 2.4, sunPos: [-20, 16, -14],
  hemiSky: '#ffe2ae', hemiGround: '#90703c', hemiIntensity: 0.95,
  fillColor: '#bcd3e4', fillIntensity: 0.42,
  fogColor: '#f1cc90', fogDensity: 0.0068,
  exposure: 1.05, glow: 0.95, wind: 0.85, rain: 0, snow: 0, motes: 0.8,
  stars: 0, night: 0, cloud: 0.34, cloudColor: '#ffe4b2', mist: 0.8, mistColor: '#ffe7bd',
  moonOpacity: 0.42, sunGlow: 0.7, moonDir: [0.297, -0.247, -0.92], skySunDir: [-0.279, -0.248, -0.928], snowCover: 0,
  waterGloss: 0.62,
  waterDeep: '#1e565d', waterShallow: '#61a89a', waterSky: '#ffda8e',
  terrainTint: [1.15, 1.02, 0.82],
};
const SEASON_ATMO = {
  spring: {
    skyTop: '#6b9cbc', skyMid: '#c3dcd0', skyHorizon: '#f6e6b6',
    sunColor: '#ffe4ae', sunIntensity: 2.15, sunPos: [-18, 18, -12],
    hemiSky: '#d7ecf2', hemiGround: '#8f7f4c', hemiIntensity: 1.0,
    fogColor: '#dfe3c6', fogDensity: 0.0062, exposure: 1.0, glow: 0.72,
    wind: 0.7, motes: 0.45, cloud: 0.38, cloudColor: '#fff1d8', mist: 0.7, mistColor: '#e9edcf',
    moonOpacity: 0.4, sunGlow: 0.36, terrainTint: [1.0, 1.05, 0.92],
    waterDeep: '#245c63', waterShallow: '#69b0a2', waterSky: '#fff2c6', waterGloss: 0.55,
  },
  summer: {
    skyTop: '#3f7fb2', skyMid: '#a8d2d2', skyHorizon: '#e6edc6',
    sunColor: '#fff3c8', sunIntensity: 2.5, sunPos: [-8, 28, -14],
    hemiSky: '#cfe8f2', hemiGround: '#7d7a45', hemiIntensity: 1.05,
    fogColor: '#cfe0cf', fogDensity: 0.0054, exposure: 1.04, glow: 0.55,
    wind: 0.62, motes: 0.3, cloud: 0.45, cloudColor: '#fff6e0', mist: 0.5, mistColor: '#e3ebd6',
    moonOpacity: 0.32, sunGlow: 0.45, terrainTint: [0.96, 1.03, 0.86],
    waterDeep: '#1f5d67', waterShallow: '#57b0a9', waterSky: '#f2f6dd', waterGloss: 0.58,
  },
  autumn: {
    skyTop: '#5b7da0', skyMid: '#e8b978', skyHorizon: '#ffd88c',
    sunColor: '#ffd07a', sunIntensity: 2.55, sunPos: [-22, 17, -13],
    hemiSky: '#ffe2ae', hemiGround: '#90703c', hemiIntensity: 0.95,
    fogColor: '#f1cc90', fogDensity: 0.0068, exposure: 1.06, glow: 0.95,
    wind: 0.88, motes: 0.95, cloud: 0.34, cloudColor: '#ffe4b2', mist: 0.8, mistColor: '#ffe7bd',
    moonOpacity: 0.42, sunGlow: 0.7, terrainTint: [1.15, 1.02, 0.82],
    waterDeep: '#1b4c52', waterShallow: '#4f968a', waterSky: '#ffd88a', waterGloss: 0.62,
  },
  winter: {
    skyTop: '#4d5f7e', skyMid: '#9aa9bb', skyHorizon: '#d5d2cf',
    sunColor: '#e6ecf5', sunIntensity: 1.7, sunPos: [-16, 14, -10],
    hemiSky: '#c3cfde', hemiGround: '#85827c', hemiIntensity: 1.0,
    fogColor: '#c2c8d4', fogDensity: 0.0078, exposure: 0.99, glow: 1.7,
    wind: 0.38, motes: 0.28, stars: 0.28, night: 0.26, cloud: 0.55, cloudColor: '#e8e8ea',
    mist: 0.8, mistColor: '#d6dae2', moonOpacity: 0.7, sunGlow: 0.26, terrainTint: [0.95, 0.97, 1.04],
    waterDeep: '#274856', waterShallow: '#5e808d', waterSky: '#e9e9e2', waterGloss: 0.42, snowCover: 1,
  },
};
const WEATHER_ATMO = {
  warmSun: {
    sunIntensity: 2.25, sunColor: '#fff0c4', sunPos: [-15, 19, -12], skyTop: '#6fa3c1', skyMid: '#c9e2d0',
    skyHorizon: '#f8e8b7', cloud: 0.32, cloudColor: '#fff3dd', fogColor: '#e2e4c6', fogDensity: 0.0058, exposure: 1.02,
    glow: 0.72, motes: 0.55, wind: 0.65, sunGlow: 0.42, fogDensity: 0.0068, mist: 0.65, mistColor: '#eaedcf',
  },
  drizzle: {
    sunIntensity: 1.0, sunColor: '#e3e8de', sunPos: [-11, 22, -8], skyTop: '#758a94', skyMid: '#9aa9a8',
    skyHorizon: '#c9cabb', hemiSky: '#c3d0cf', hemiGround: '#7f7a5c', hemiIntensity: 0.9,
    fogColor: '#b9c2bc', fogDensity: 0.0102, exposure: 0.96, glow: 0.9, rain: 0.55, cloud: 0.86,
    cloudColor: '#d6d8d2', motes: 0.12, wind: 0.55, sunGlow: 0.12, mist: 1.0, mistColor: '#c6cdc6',
    terrainTint: [0.92, 1.0, 0.9], waterDeep: '#274f53', waterShallow: '#578884', waterSky: '#dfe5dc', moonOpacity: 0.25, waterGloss: 0.34,
  },
  softSun: {
    sunIntensity: 2.0, sunPos: [-15, 20, -12], sunColor: '#ffefc8', cloud: 0.42, motes: 0.5,
    glow: 0.65, sunGlow: 0.42, fogDensity: 0.0070, cloudColor: '#fff4de',
  },
  dryWind: {
    sunIntensity: 2.3, sunColor: '#ffe0a0', sunPos: [-16, 18, -13], skyTop: '#88a1b2', skyMid: '#dcc99d',
    skyHorizon: '#f0d29a', fogColor: '#e3c998', fogDensity: 0.0082, cloud: 0.3, cloudColor: '#f4ddb4',
    wind: 1.55, motes: 1.0, exposure: 1.03, glow: 0.7, terrainTint: [1.08, 1.0, 0.84], hemiSky: '#f2e2bd',
    mist: 0.9, mistColor: '#e8d3a8', sunGlow: 0.42,
  },
  cloudy: {
    sunIntensity: 1.35, sunColor: '#eef0e2', sunPos: [-10, 24, -10], skyTop: '#7a96a8', skyMid: '#a8b6b6',
    skyHorizon: '#dcd5bd', hemiSky: '#c8d6da', hemiIntensity: 1.05, fogColor: '#c7c8b9', fogDensity: 0.0072,
    exposure: 0.99, cloud: 0.92, cloudColor: '#e3e0d4', glow: 0.85, motes: 0.25, wind: 0.7,
    sunGlow: 0.16, mist: 1.0, mistColor: '#d3d2c4',
  },
  nightRain: {
    sunIntensity: 0.32, sunColor: '#9eb0d0', sunPos: [-18, 16, -8], skyTop: '#1f2b40', skyMid: '#33405a',
    skyHorizon: '#5a6076', hemiSky: '#576a86', hemiGround: '#3c3f40', hemiIntensity: 0.66,
    fogColor: '#3c465a', fogDensity: 0.0098, exposure: 0.98, glow: 1.9, rain: 0.95, cloud: 0.88,
    cloudColor: '#5b6478', motes: 0.35, wind: 0.85, stars: 0.55, night: 0.7, sunGlow: 0.08,
    mist: 0.8, mistColor: '#3f4a5e', terrainTint: [0.72, 0.78, 0.9], waterDeep: '#1d3444',
    waterShallow: '#3b566e', waterSky: '#aabdd2', moonOpacity: 0.62, fillIntensity: 0.22,
    hemiGround: '#3c3f40', waterGloss: 0.3,
  },
  golden: {
    skyTop: '#5b7da0', skyMid: '#eab172', skyHorizon: '#ffd47f', sunColor: '#ffc96a', sunIntensity: 2.75,
    sunPos: [-24, 14, -15], hemiSky: '#ffe0a4', hemiGround: '#936e38', hemiIntensity: 0.92,
    fogColor: '#f3c57f', fogDensity: 0.0068, exposure: 1.08, glow: 1.0, wind: 0.85, motes: 1.15,
    cloud: 0.3, cloudColor: '#ffdfa4', mist: 0.85, mistColor: '#ffe2ad', moonOpacity: 0.36,
    sunGlow: 0.95, terrainTint: [1.2, 1.04, 0.8], waterDeep: '#1e565d', waterShallow: '#63aa98',
    waterSky: '#ffda8e', stars: 0, night: 0, waterGloss: 0.72,
  },
  coolRain: {
    sunIntensity: 0.6, sunColor: '#c9d2dc', sunPos: [-15, 17, -9], skyTop: '#566a82', skyMid: '#7f8d9d',
    skyHorizon: '#a9aaa8', hemiSky: '#9dafbe', hemiGround: '#696a63', hemiIntensity: 0.82,
    fogColor: '#9ba5ae', fogDensity: 0.0104, exposure: 0.95, glow: 1.35, rain: 0.72, cloud: 0.9,
    cloudColor: '#c3c7cc', motes: 0.1, wind: 0.72, sunGlow: 0.1, mist: 1.0, mistColor: '#aab2ba',
    terrainTint: [0.95, 0.92, 0.88], waterDeep: '#274350', waterShallow: '#4f7079', waterSky: '#c5c9c8',
    moonOpacity: 0.5, fillIntensity: 0.28, waterGloss: 0.32,
  },
  firstFrost: {
    sunIntensity: 1.55, sunColor: '#eef2fa', sunPos: [-17, 14, -11], skyTop: '#7e9ab0', skyMid: '#bcc9d0',
    skyHorizon: '#e6e9e4', hemiSky: '#d2dce5', hemiGround: '#8a8a84', hemiIntensity: 1.02,
    fogColor: '#d3dbe0', fogDensity: 0.0082, exposure: 1.0, glow: 1.45, wind: 0.32, motes: 0.45,
    cloud: 0.55, cloudColor: '#eceeec', mist: 0.95, mistColor: '#dde4e8', moonOpacity: 0.5,
    sunGlow: 0.25, terrainTint: [0.96, 0.99, 1.02], waterDeep: '#2e5666', waterShallow: '#7da4ad',
    waterSky: '#e9eef0', snowCover: 0.42, snow: 0.22, stars: 0.2, night: 0.15, waterGloss: 0.42,
  },
  lightSnow: {
    sunIntensity: 1.28, sunColor: '#eef0f8', sunPos: [-17, 13, -10], skyTop: '#4b5b78', skyMid: '#7d8ba1',
    skyHorizon: '#bfc2cc', hemiSky: '#bfc9d8', hemiGround: '#807f7e', hemiIntensity: 0.98,
    fogColor: '#b9c0cd', fogDensity: 0.0094, exposure: 0.98, glow: 1.85, wind: 0.32, motes: 0.3,
    cloud: 0.72, cloudColor: '#dfe0e5', mist: 0.9, mistColor: '#c3cad6', moonOpacity: 0.75,
    sunGlow: 0.2, terrainTint: [0.92, 0.94, 1.02], waterDeep: '#2b4355', waterShallow: '#6a8798',
    waterSky: '#e2e5e8', snowCover: 1, snow: 0.9, stars: 0.35, night: 0.3, waterGloss: 0.4,
  },
};
const COLOR_KEYS = ['skyTop', 'skyMid', 'skyHorizon', 'sunColor', 'hemiSky', 'hemiGround', 'fogColor', 'cloudColor', 'mistColor', 'waterDeep', 'waterShallow', 'waterSky', 'fillColor'];
const NUM_KEYS = ['sunIntensity', 'hemiIntensity', 'fillIntensity', 'fogDensity', 'exposure', 'glow', 'wind', 'rain', 'snow', 'motes', 'stars', 'night', 'cloud', 'mist', 'moonOpacity', 'sunGlow', 'snowCover', 'waterGloss'];
const VEC_KEYS = ['sunPos', 'moonDir', 'skySunDir'];
const SEASON_FALLBACK = (turn) => (turn <= 3 ? 'spring' : turn <= 6 ? 'summer' : turn <= 9 ? 'autumn' : 'winter');
const WEATHER_FALLBACK = ['warmSun', 'drizzle', 'softSun', 'dryWind', 'cloudy', 'nightRain', 'golden', 'golden', 'golden', 'coolRain', 'firstFrost', 'lightSnow'];
const DEFAULT_VIEW = {
  turn: 8, season: 'autumn', weather: 'golden', war: false, crisis: 0,
  fields: [
    { id: 'upper', crop: 'wheat', progress: 26, status: 'growing', moisture: 55, fertility: 74, care: 50 },
    { id: 'bend', crop: 'wheat', progress: 34, status: 'growing', moisture: 60, fertility: 82, care: 55 },
    { id: 'old', crop: 'bean', progress: 30, status: 'growing', moisture: 50, fertility: 68, care: 50 },
    { id: 'south', crop: 'sorghum', progress: 22, status: 'growing', moisture: 38, fertility: 58, care: 45 },
    { id: 'new', crop: null, progress: 0, status: 'fallow', moisture: 46, fertility: 46, care: 40 },
  ],
  selectedFieldId: null,
};

function makeAtmo(def) {
  const a = { colors: {}, nums: {}, sunPos: new THREE.Vector3(), moonDir: new THREE.Vector3(), skySunDir: new THREE.Vector3(), tint: new THREE.Vector3() };
  for (const k of COLOR_KEYS) a.colors[k] = new THREE.Color(def[k] || ATMO_BASE[k] || '#ffffff');
  for (const k of NUM_KEYS) a.nums[k] = Number.isFinite(def[k]) ? def[k] : (ATMO_BASE[k] ?? 0);
  a.sunPos.set(...(def.sunPos || ATMO_BASE.sunPos));
  a.moonDir.set(...(def.moonDir || ATMO_BASE.moonDir));
  a.skySunDir.set(...(def.skySunDir || ATMO_BASE.skySunDir));
  a.tint.set(...(def.terrainTint || ATMO_BASE.terrainTint));
  return a;
}
function copyAtmo(dst, src) {
  for (const k of COLOR_KEYS) dst.colors[k].copy(src.colors[k]);
  for (const k of NUM_KEYS) dst.nums[k] = src.nums[k];
  dst.sunPos.copy(src.sunPos); dst.moonDir.copy(src.moonDir); dst.skySunDir.copy(src.skySunDir); dst.tint.copy(src.tint);
}
function lerpAtmo(dst, a, b, t) {
  for (const k of COLOR_KEYS) dst.colors[k].copy(a.colors[k]).lerp(b.colors[k], t);
  for (const k of NUM_KEYS) dst.nums[k] = lerp(a.nums[k], b.nums[k], t);
  dst.sunPos.lerpVectors(a.sunPos, b.sunPos, t);
  dst.moonDir.lerpVectors(a.moonDir, b.moonDir, t);
  dst.skySunDir.lerpVectors(a.skySunDir, b.skySunDir, t);
  dst.tint.lerpVectors(a.tint, b.tint, t);
}
function resolveAtmo(view) {
  const season = view.season || SEASON_FALLBACK(view.turn || 8);
  const weather = view.weather || WEATHER_FALLBACK[clamp((view.turn || 8) - 1, 0, 11)];
  const def = { ...ATMO_BASE, ...(SEASON_ATMO[season] || {}), ...(WEATHER_ATMO[weather] || {}) };
  return makeAtmo(def);
}

function makeStub(onError) {
  const api = {
    available: false,
    sync() {}, focusPlace() { return false; }, setSelectedField() {}, resize() {}, dispose() {},
    getStats() { return { drawCalls: 0, triangles: 0, objects: 0, ready: false, fps: 0 }; },
  };
  return api;
}

export function createFarmScene(params = {}) {
  const {
    canvas, reducedMotion: reducedInit = false,
    onSelectField = null, onSelectPlace = null, onAnchors = null, onError = null,
  } = params;

  const safeCall = (fn, ...args) => {
    if (typeof fn !== 'function') return;
    try { fn(...args); } catch (e) { /* 回调方的错误不能拖垮场景 */ }
  };
  const reportError = (err) => safeCall(onError, err);

  if (!canvas || typeof canvas.getContext !== 'function') {
    const e = new Error('farm: canvas is missing');
    reportError(e);
    return makeStub(onError);
  }

  // ---------- 渲染器（失败降级） ----------
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas, antialias: true, alpha: false, stencil: false,
      powerPreference: 'high-performance', preserveDrawingBuffer: false,
    });
  } catch (err) {
    reportError(err instanceof Error ? err : new Error(String(err)));
    try { canvas.classList.add('stage-unavailable'); } catch { /* ignore */ }
    return makeStub(onError);
  }
  renderer.setClearColor('#6f86a0', 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.info.autoReset = true;

  let reducedMotion = !!reducedInit;
  let disposed = false;
  let contextLost = false;
  let available = true;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#6f86a0');
  scene.fog = new THREE.FogExp2('#f1cc90', 0.0084);

  const camera = new THREE.PerspectiveCamera(32, 1.6, 0.1, 600);
  camera.position.set(0.8, 26, 45);

  // ---------- 灯 ----------
  const hemi = new THREE.HemisphereLight('#ffe2ae', '#90703c', 0.95);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight('#ffd07a', 2.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -27; sun.shadow.camera.right = 27;
  sun.shadow.camera.top = 26; sun.shadow.camera.bottom = -24;
  sun.shadow.camera.near = 2; sun.shadow.camera.far = 95;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.045;
  sun.target.position.set(0.6, 0.6, -1.2);
  scene.add(sun); scene.add(sun.target);
  const fill = new THREE.DirectionalLight('#bcd3e4', 0.42);
  fill.position.set(16, 11, 22);
  scene.add(fill);

  // ---------- 根与合批袋 ----------
  const windUniforms = makeWindUniforms();
  const glowTex = createRadialTexture(128, [[0, 1], [0.28, 0.62], [0.65, 0.16], [1, 0]]);
  const matteMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const glowMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const marketGlowMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const root = new THREE.Group();
  root.name = 'changming-village';
  scene.add(root);
  const matteBag = new GeoBag();
  const glowBag = new GeoBag();
  const marketGlowBag = new GeoBag();
  const snowBag = new GeoBag();
  const handles = {};
  const ctx = {
    root, scene, matteBag, glowBag, marketGlowBag, snowBag, handles,
    windUniforms, glowTex, matteMat,
  };

  // ---------- 搭建世界 ----------
  const env = buildEnvironment(ctx);
  buildPathsAndGround(ctx);
  buildFloraAndProps(ctx);
  const landmarks = buildLandmarks(ctx);

  // 静态合批 → 4 个 draw call（哑光 / 暖光 / 墟市灯 / 积雪）
  const matteMesh = matteBag.build(matteMat, 'jinren-matte');
  matteMesh.castShadow = true;
  matteMesh.receiveShadow = true;
  root.add(matteMesh);
  const glowMesh = glowBag.build(glowMat, 'jinren-glow');
  root.add(glowMesh);
  const marketGlowMesh = marketGlowBag.build(marketGlowMat, 'jinren-market-glow');
  root.add(marketGlowMesh);
  const snowMat = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0 });
  const snowMesh = snowBag.build(snowMat, 'jinren-snow');
  snowMesh.visible = false;
  root.add(snowMesh);

  // 田 + 人 + 天 + 粒子
  const fields = createFieldUnits({ root, windUniforms, glowTex });
  const actors = createActors({ root, matteMat });
  actors.setReduced(reducedMotion);
  const sky = createSky();
  scene.add(sky.mesh);
  const skyProps = createSkyProps({ root, camera, glowTex });
  const rain = createRain({ root });
  const snow = createSnow({ root });
  const motes = createMotes({ root, pxScale: 1 });
  const birds = createBirds({ root });

  // 炊烟 / 水汽 / 烽火
  const smokeChimney = createPuffPool({ root, origin: landmarks.smokeChimney, count: 28, life: 8.5, rise: 7.0, spread: 0.65, wind: 1.0, size0: 1.7, size1: 8.6, alpha: 0.5, color: '#f4e7d3', seed: 11 });
  const smokeKitchen = createPuffPool({ root, origin: landmarks.smokeKitchen, count: 12, life: 4.2, rise: 2.9, spread: 0.36, wind: 0.7, size0: 0.9, size1: 4.0, alpha: 0.34, color: '#fdf1dc', seed: 12 });
  const smokeMarket = createPuffPool({ root, origin: [11.2, 2.1, 1.3], count: 10, life: 3.8, rise: 2.8, spread: 0.3, wind: 0.6, size0: 0.7, size1: 3.0, alpha: 0.22, color: '#f2e4ce', seed: 13 });
  const smokeWatch = createPuffPool({ root, origin: [landmarks.fire.x, landmarks.fire.y + 0.5, landmarks.fire.z], count: 30, life: 6.5, rise: 7.2, spread: 0.7, wind: 1.3, size0: 1.6, size1: 8.4, alpha: 0.56, color: '#6f655c', seed: 14 });
  const embers = createPuffPool({ root, origin: [landmarks.fire.x, landmarks.fire.y + 0.55, landmarks.fire.z], count: 26, life: 3.2, rise: 6.8, spread: 0.5, wind: 1.0, size0: 0.85, size1: 0.2, alpha: 0.95, color: '#ffb055', additive: true, seed: 15 });
  const fireFx = createFire({ root, fire: landmarks.fire, glowTex });

  // ---------- 天光状态 ----------
  const curAtmo = makeAtmo({ ...ATMO_BASE, ...SEASON_ATMO.autumn, ...WEATHER_ATMO.golden });
  const skyCtx = {
    sunDir: [0, 0, 0], moonDir: [0, 0, 0],
    sunColor: new THREE.Color(), cloudColor: new THREE.Color(), fogColor: new THREE.Color(), mistColor: new THREE.Color(),
    cloud: 0.3, mist: 0.8, stars: 0, sunGlow: 0.6, moonOpacity: 0.4, wind: 0.8,
  };
  function syncSkyCtx(a) {
    skyCtx.sunDir[0] = a.skySunDir.x; skyCtx.sunDir[1] = a.skySunDir.y; skyCtx.sunDir[2] = a.skySunDir.z;
    skyCtx.moonDir[0] = a.moonDir.x; skyCtx.moonDir[1] = a.moonDir.y; skyCtx.moonDir[2] = a.moonDir.z;
    skyCtx.sunColor.copy(a.colors.sunColor);
    skyCtx.cloudColor.copy(a.colors.cloudColor);
    skyCtx.fogColor.copy(a.colors.fogColor);
    skyCtx.mistColor.copy(a.colors.mistColor);
    skyCtx.cloud = a.nums.cloud; skyCtx.mist = a.nums.mist; skyCtx.stars = a.nums.stars;
    skyCtx.sunGlow = a.nums.sunGlow; skyCtx.moonOpacity = a.nums.moonOpacity; skyCtx.wind = a.nums.wind;
  }

  let atmoTween = null;
  let war = false, crisis = 0;
  let selectedId = null;
  let lastView = null;

  function applyAtmo(a) {
    const c = a.colors, n = a.nums;
    const u = sky.uniforms;
    u.uTop.value.copy(c.skyTop);
    u.uMid.value.copy(c.skyMid);
    u.uHorizon.value.copy(c.skyHorizon);
    u.uSunColor.value.copy(c.sunColor);
    u.uSunDir.value.copy(a.skySunDir).normalize();
    u.uCloud.value = n.cloud;
    u.uCloudColor.value.copy(c.cloudColor);
    u.uNight.value = n.night;
    sun.color.copy(c.sunColor); sun.intensity = n.sunIntensity; sun.position.copy(a.sunPos);
    hemi.color.copy(c.hemiSky); hemi.groundColor.copy(c.hemiGround); hemi.intensity = n.hemiIntensity;
    fill.color.copy(c.fillColor); fill.intensity = n.fillIntensity;
    scene.fog.color.copy(c.fogColor); scene.fog.density = n.fogDensity;
    renderer.toneMappingExposure = n.exposure;
    const gl = clamp(n.glow, 0.5, 2.4);
    glowMat.color.setScalar(gl);
    marketGlowMat.color.setScalar(gl * (crisis > 0 ? 0.36 : 1));
    env.terrainMat.color.setRGB(a.tint.x, a.tint.y, a.tint.z);
    if (handles.waterMats) {
      for (const wm of handles.waterMats) {
        wm.uniforms.uDeep.value.copy(c.waterDeep);
        wm.uniforms.uShallow.value.copy(c.waterShallow);
        wm.uniforms.uSky.value.copy(c.waterSky);
        wm.uniforms.uGloss.value = n.waterGloss;
      }
    }
    snowMat.opacity = clamp(n.snowCover, 0, 1) * 0.95;
    snowMesh.visible = n.snowCover > 0.03;
    if (env.seaMat) env.seaMat.color.copy(c.mistColor).lerp(c.cloudColor, 0.35);
    if (env.cloudSeaSprites) {
      for (const sp of env.cloudSeaSprites) {
        sp.material.color.copy(c.cloudColor);
        sp.material.opacity = 0.16 + n.cloud * 0.34 + n.mist * 0.12;
      }
    }
    syncSkyCtx(a);
  }
  applyAtmo(curAtmo);

  // ---------- 相机 / 轨道 ----------
  let width = 1, height = 1, dpr = 1;
  const cur = { target: new THREE.Vector3(0.8, 1.8, -1.0), theta: 0, phi: 1.085, dist: 52, fov: 32 };
  let baseView = null;
  let tween = null;
  let currentView = 'overview';
  let dirtyView = false;

  function viewFromDef(def) {
    const target = new THREE.Vector3(...def.target);
    const pos = new THREE.Vector3(...def.pos);
    const d = pos.clone().sub(target);
    return {
      target, theta: Math.atan2(d.x, d.z), phi: Math.acos(clamp(d.y / d.length(), -1, 1)),
      dist: d.length(), fov: def.fov || 32,
    };
  }
  // 窄屏（手机竖屏，宽高比 < 0.9）：主屏 3D 只有顶部一条可见带（约 125–364px），
  // 所以用更远、更高的俯视机位，并把画面整体上移，让长明庄落在可见带里。
  const NARROW_OVERVIEW = { target: [0.55, 2.0, -0.6], theta: 0, phi: 0.977, dist: 105, fov: 40 };
  function isNarrow() { return width / Math.max(1, height) < 0.9; }
  function getView(name) {
    const def = VIEW_DEFS[name] || VIEW_DEFS.overview;
    const aspect = width / Math.max(1, height);
    if (aspect < 0.9) {
      if (!VIEW_DEFS[name] || name === 'overview') {
        const n = NARROW_OVERVIEW;
        return { target: new THREE.Vector3(...n.target), theta: n.theta, phi: n.phi, dist: n.dist, fov: n.fov };
      }
      const v = viewFromDef(def);
      v.dist *= (name === 'fields' ? 1.9 : 1.62);
      v.fov = 40;
      v.target.y += 0.2;
      return v;
    }
    const v = viewFromDef(def);
    if (aspect < 1.32) {
      const k = lerp(1.1, 1.45, clamp((1.32 - aspect) / 0.8, 0, 1));
      v.dist *= k;
      v.target.y += 0.15;
    }
    return v;
  }
  function cloneCur() {
    return { target: cur.target.clone(), theta: cur.theta, phi: cur.phi, dist: cur.dist, fov: cur.fov };
  }
  function setCur(v) {
    cur.target.copy(v.target); cur.theta = v.theta; cur.phi = v.phi; cur.dist = v.dist; cur.fov = v.fov;
  }
  function setCameraFromState() {
    const sinPhi = Math.sin(cur.phi);
    camera.position.set(
      cur.target.x + sinPhi * Math.sin(cur.theta) * cur.dist,
      cur.target.y + Math.cos(cur.phi) * cur.dist,
      cur.target.z + sinPhi * Math.cos(cur.theta) * cur.dist,
    );
    camera.fov = cur.fov;
    camera.aspect = width / Math.max(1, height);
    // 窄屏：把整幅画面上移，让主体落在屏幕上部可见带（约 130–360px）
    if (isNarrow()) camera.setViewOffset(width, height, 0, Math.round(height * 0.178), width, height);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    camera.lookAt(cur.target);
    camera.updateMatrixWorld();
  }
  function snapToView(name) {
    currentView = VIEW_DEFS[name] ? name : 'overview';
    baseView = getView(currentView);
    setCur(baseView);
    tween = null;
    dirtyView = false;
    setCameraFromState();
  }
  function clampOrbit() {
    const b = baseView || getView(currentView);
    cur.theta = clamp(cur.theta, b.theta - 0.72, b.theta + 0.72);
    cur.phi = clamp(cur.phi, 0.5, 1.34);
    cur.dist = clamp(cur.dist, b.dist * 0.5, b.dist * 1.22);
  }

  function focusPlace(placeId, { immediate = false } = {}) {
    if (disposed) return false;
    if (!VIEW_DEFS[placeId]) return false;
    currentView = placeId;
    dirtyView = false;
    const to = getView(placeId);
    baseView = to;
    if (immediate || reducedMotion) {
      setCur(to); tween = null; setCameraFromState();
    } else {
      tween = { t: 0, dur: 1.45, from: cloneCur(), to: { target: to.target.clone(), theta: to.theta, phi: to.phi, dist: to.dist, fov: to.fov } };
    }
    return true;
  }

  // ---------- 输入：拖拽环绕 / 滚轮与双指缩放 / 点击田块 ----------
  const pointers = new Map();
  let drag = null;
  let hoverField = null;
  let hoverPlace = false;
  let lastHoverAt = 0;
  let hoverTimer = 0;

  const raycaster = new THREE.Raycaster();
  const _ndc = new THREE.Vector2();
  const _proj = new THREE.Vector3();
  const ANCHOR_WORLD = landmarks.anchors;

  function localPoint(clientX, clientY) {
    const r = canvas.getBoundingClientRect();
    return { x: clientX - r.left, y: clientY - r.top, w: r.width || width, h: r.height || height };
  }
  function pickFieldAt(clientX, clientY) {
    if (!fields.pickables.length) return null;
    const p = localPoint(clientX, clientY);
    _ndc.set((p.x / p.w) * 2 - 1, -(p.y / p.h) * 2 + 1);
    raycaster.setFromCamera(_ndc, camera);
    const hits = raycaster.intersectObjects(fields.pickables, false);
    if (hits.length) return hits[0].object.userData.fieldId || null;
    // 宽容兜底：离田心 34px 内也算点到（手机上田块较小）
    let best = null, bd = 34;
    for (const id of FIELD_IDS) {
      const L = FIELD_LAYOUT[id];
      _proj.set(L.x, 0.6, L.z).project(camera);
      if (_proj.z < -1 || _proj.z > 1) continue;
      const sx = (_proj.x * 0.5 + 0.5) * width, sy = (0.5 - _proj.y * 0.5) * height;
      const d = Math.hypot(sx - p.x, sy - p.y);
      if (d < bd) { bd = d; best = id; }
    }
    return best;
  }
  function pickPlaceAt(clientX, clientY) {
    const p = localPoint(clientX, clientY);
    let best = null, bd = 46;
    for (const { id } of ANCHOR_DEFS) {
      const w = ANCHOR_WORLD[id];
      if (!w) continue;
      _proj.set(w[0], w[1], w[2]).project(camera);
      if (_proj.z < -1 || _proj.z > 1) continue;
      const sx = (_proj.x * 0.5 + 0.5) * width, sy = (0.5 - _proj.y * 0.5) * height;
      const d = Math.hypot(sx - p.x, sy - p.y);
      if (d < bd) { bd = d; best = id; }
    }
    return best;
  }
  function updateCursor() {
    try {
      canvas.style.cursor = drag && drag.dragging ? 'grabbing' : (hoverField || hoverPlace ? 'pointer' : 'grab');
    } catch { /* ignore */ }
  }
  function setHoverField(id) {
    if (hoverField === id) return;
    hoverField = id;
    fields.setHover(id);
    updateCursor();
  }
  function handleClick(cx, cy) {
    const fid = pickFieldAt(cx, cy);
    if (fid) { safeCall(onSelectField, fid); return; }
    const pid = pickPlaceAt(cx, cy);
    if (pid) safeCall(onSelectPlace, pid);
  }
  function pointerDist() {
    const arr = [...pointers.values()];
    if (arr.length < 2) return 0;
    return Math.hypot(arr[0].x - arr[1].x, arr[0].y - arr[1].y);
  }
  function onPointerDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (disposed) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    if (pointers.size === 1) {
      drag = { downX: e.clientX, downY: e.clientY, lastX: e.clientX, lastY: e.clientY, moved: 0, t0: performance.now(), pinching: false, dragging: false };
    } else if (pointers.size === 2 && drag) {
      drag.pinching = true;
      drag.pinchD = pointerDist() || 1;
      drag.pinchDist0 = cur.dist;
      drag.moved = 99;
      drag.dragging = true;
      tween = null;
    }
    updateCursor();
  }
  function onPointerMove(e) {
    if (disposed) return;
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size >= 2 && drag && drag.pinching) {
      const d = pointerDist() || 1;
      cur.dist = clamp(drag.pinchDist0 * (drag.pinchD / d), baseView.dist * 0.5, baseView.dist * 1.22);
      dirtyView = true;
      setCameraFromState();
      return;
    }
    if (drag && pointers.has(e.pointerId)) {
      const dx = e.clientX - drag.lastX, dy = e.clientY - drag.lastY;
      drag.lastX = e.clientX; drag.lastY = e.clientY;
      drag.moved += Math.abs(dx) + Math.abs(dy);
      if (drag.moved > 6 && !drag.dragging) {
        drag.dragging = true;
        tween = null;
        updateCursor();
      }
      if (drag.dragging) {
        cur.theta -= dx * 0.0042;
        cur.phi = clamp(cur.phi - dy * 0.0029, 0.5, 1.34);
        clampOrbit();
        dirtyView = true;
        setCameraFromState();
      }
      return;
    }
    // 悬停
    if (e.pointerType === 'mouse') {
      const now = performance.now();
      if (now - lastHoverAt > 45) {
        lastHoverAt = now;
        const f = pickFieldAt(e.clientX, e.clientY);
        const pl = f ? false : !!pickPlaceAt(e.clientX, e.clientY);
        hoverPlace = pl;
        setHoverField(f);
        updateCursor();
      }
    }
  }
  function endPointer(e, allowClick) {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    try { canvas.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    if (pointers.size === 0) {
      const d = drag;
      drag = null;
      if (allowClick && d && !d.pinching && d.moved < 6 && performance.now() - d.t0 < 750) {
        handleClick(e.clientX, e.clientY);
      }
      updateCursor();
    } else if (pointers.size === 1 && drag) {
      // 双指松开一指 → 继续单指拖（不触发点击）
      const rest = [...pointers.values()][0];
      drag.lastX = rest.x; drag.lastY = rest.y; drag.moved = 99; drag.pinching = false; drag.dragging = true;
    }
  }
  function onPointerUp(e) { endPointer(e, true); }
  function onPointerCancel(e) { endPointer(e, false); }
  function onPointerLeave() {
    if (pointers.size === 0) { hoverPlace = false; setHoverField(null); updateCursor(); }
  }
  function onWheel(e) {
    e.preventDefault();
    if (disposed) return;
    tween = null;
    const k = Math.exp(clamp(e.deltaY, -120, 120) * 0.0011);
    cur.dist = clamp(cur.dist * k, baseView.dist * 0.5, baseView.dist * 1.22);
    dirtyView = true;
    setCameraFromState();
  }
  function onContextLost(e) {
    e.preventDefault();
    contextLost = true;
    available = false;
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    reportError(new Error('WebGL context lost'));
  }
  function onContextRestored() {
    if (disposed) return;
    contextLost = false;
    available = true;
    lastNow = 0;
    try { renderer.resetState(); } catch { /* ignore */ }
    if (!raf) raf = requestAnimationFrame(frame);
  }
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerCancel);
  canvas.addEventListener('pointerleave', onPointerLeave);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('webglcontextlost', onContextLost, false);
  canvas.addEventListener('webglcontextrestored', onContextRestored, false);

  // ---------- 尺寸 ----------
  function resize() {
    if (disposed) return;
    const w = Math.max(1, Math.round(canvas.clientWidth || window.innerWidth || 1));
    const h = Math.max(1, Math.round(canvas.clientHeight || window.innerHeight || 1));
    width = w; height = h;
    dpr = Math.min(window.devicePixelRatio || 1, 1.75);
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (!dirtyView) {
      snapToView(currentView);
    } else {
      baseView = getView(currentView);
      clampOrbit();
      setCameraFromState();
    }
    if (motes) motes.mat.uniforms.uPx.value = dpr * Math.max(0.8, Math.min(1.6, h / 700));
  }
  const ro = new ResizeObserver(() => resize());
  ro.observe(canvas);
  window.addEventListener('resize', resize);
  try { canvas.style.touchAction = 'none'; } catch { /* ignore */ }

  // ---------- 锚点 ----------
  let lastAnchors = [];
  let lastAnchorsAt = -1;
  function computeAnchors() {
    const out = [];
    for (const { id, label } of ANCHOR_DEFS) {
      const w = ANCHOR_WORLD[id] || [0, 0, 0];
      _proj.set(w[0], w[1], w[2]).project(camera);
      const x = (_proj.x * 0.5 + 0.5) * width;
      const y = (0.5 - _proj.y * 0.5) * height;
      const visible = _proj.z > -1 && _proj.z < 1 && x > 6 && x < width - 6 && y > 6 && y < height - 6;
      out.push({
        id, label,
        x: Math.round((Number.isFinite(x) ? x : 0) * 10) / 10,
        y: Math.round((Number.isFinite(y) ? y : 0) * 10) / 10,
        visible,
      });
    }
    return out;
  }
  function emitAnchors() {
    lastAnchors = computeAnchors();
    safeCall(onAnchors, lastAnchors);
  }

  // ---------- 字段选中 ----------
  function applySelection(id) {
    const valid = FIELD_IDS.includes(id) ? id : null;
    selectedId = valid;
    fields.setSelected(valid);
    if (valid) setHoverField(null);
  }
  function setSelectedField(fieldId) {
    if (disposed) return;
    applySelection(fieldId || null);
  }

  // ---------- sync ----------
  let atmoSeeded = false;
  function sync(view, { immediate = false } = {}) {
    if (disposed || !view || typeof view !== 'object') return;
    lastView = view;
    const atmoTo = resolveAtmo(view);
    if (immediate || reducedMotion || !atmoSeeded) {
      atmoTween = null;
      copyAtmo(curAtmo, atmoTo);
      applyAtmo(curAtmo);
    } else {
      atmoTween = { t: 0, dur: 1.25, from: (() => { const a = makeAtmo(ATMO_BASE); copyAtmo(a, curAtmo); return a; })(), to: atmoTo };
    }
    atmoSeeded = true;

    const fmap = new Map();
    if (Array.isArray(view.fields)) for (const f of view.fields) if (f && f.id) fmap.set(f.id, f);
    for (const id of FIELD_IDS) {
      const f = fmap.get(id);
      const st = f ? {
        id, crop: f.crop || null, progress: Number.isFinite(f.progress) ? f.progress : 0,
        status: f.status || (f.crop ? 'growing' : 'fallow'),
        moisture: Number.isFinite(f.moisture) ? f.moisture : 50,
        fertility: Number.isFinite(f.fertility) ? f.fertility : 60,
        care: Number.isFinite(f.care) ? f.care : 50,
      } : { id, crop: null, progress: 0, status: 'fallow', moisture: 50, fertility: 60, care: 50 };
      fields.setState(id, st);
    }

    let sel;
    if (view.selectedFieldId !== undefined) sel = view.selectedFieldId;
    else if (Array.isArray(view.fields) && view.fields.some((f) => f && f.selected)) sel = view.fields.find((f) => f && f.selected).id;
    else sel = selectedId;
    applySelection(sel);

    const newWar = !!view.war;
    if (newWar !== war) {
      war = newWar;
      if (landmarks.warGroup) landmarks.warGroup.visible = war;
    }
    crisis = Number(view.crisis) || 0;
    applyAtmo(curAtmo); // 危机：让墟市灯暗一点（也覆盖 atmo 未变的情况）
    lastAnchorsAt = -1; // 下一帧立刻重新算锚点
  }

  // ---------- 状态 / 首帧 ----------
  let ready = false;
  let raf = 0;
  let lastNow = 0;
  let elapsed = 0;
  let fps = 0, fpsAcc = 0, fpsN = 0;
  let stats = { drawCalls: 0, triangles: 0 };
  let objectCount = 0;
  scene.traverse((o) => {
    if (o.isMesh || o.isPoints || o.isLine || o.isLineSegments || o.isSprite || o.isInstancedMesh) objectCount++;
  });

  function syncVisibility() {
    if (disposed) return;
    if (document.hidden) {
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
    } else if (!raf && !contextLost) {
      lastNow = 0;
      raf = requestAnimationFrame(frame);
    }
  }
  document.addEventListener('visibilitychange', syncVisibility);

  function renderOnce() {
    renderer.render(scene, camera);
    stats.drawCalls = renderer.info.render.calls;
    stats.triangles = renderer.info.render.triangles;
    if (!ready) {
      ready = true;
      emitAnchors();
      lastAnchorsAt = performance.now();
    }
  }

  function step(t, dt) {
    // 相机补间
    if (tween) {
      tween.t = Math.min(1, tween.t + dt / tween.dur);
      const k = easeInOutCubic(tween.t);
      cur.target.lerpVectors(tween.from.target, tween.to.target, k);
      cur.theta = lerp(tween.from.theta, tween.to.theta, k);
      cur.phi = lerp(tween.from.phi, tween.to.phi, k);
      cur.dist = lerp(tween.from.dist, tween.to.dist, k);
      cur.fov = lerp(tween.from.fov, tween.to.fov, k);
      setCameraFromState();
      if (tween.t >= 1) { tween = null; baseView = getView(currentView); }
    }
    // 天光补间
    if (atmoTween) {
      atmoTween.t = Math.min(1, atmoTween.t + dt / atmoTween.dur);
      lerpAtmo(curAtmo, atmoTween.from, atmoTween.to, easeInOutCubic(atmoTween.t));
      applyAtmo(curAtmo);
      if (atmoTween.t >= 1) atmoTween = null;
    }
    syncSkyCtx(curAtmo);

    // 风、水、轮子
    windUniforms.uTime.value = elapsed * (reducedMotion ? 0.25 : 1);
    windUniforms.uWind.value = curAtmo.nums.wind * (reducedMotion ? 0.3 : 1);
    if (handles.waterMats) for (const wm of handles.waterMats) wm.uniforms.uTime.value = elapsed * (reducedMotion ? 0.35 : 1);
    const slow = reducedMotion ? 0.25 : 1;
    if (handles.waterwheel) handles.waterwheel.rotation.x += dt * (0.5 + curAtmo.nums.wind * 0.5) * slow;
    if (handles.windmillRotor) handles.windmillRotor.rotation.z -= dt * (0.5 + curAtmo.nums.wind * 0.85) * slow;

    if (env.cloudSeaSprites) {
      for (const sp of env.cloudSeaSprites) {
        const u = sp.userData;
        if (!u) continue;
        sp.position.x = u.baseX + Math.sin(t * 0.04 + u.ph) * 2.6;
        sp.position.z = u.baseZ + Math.cos(t * 0.03 + u.ph * 1.3) * 1.8;
      }
    }
    fields.update(t, dt);
    actors.update(t, dt);
    skyProps.update(t, dt, skyCtx);
    birds.update(t, dt, reducedMotion);
    rain.update(dt, curAtmo.nums.rain, curAtmo.nums.wind, reducedMotion);
    snow.update(dt, curAtmo.nums.snow, curAtmo.nums.wind, reducedMotion);
    motes.update(dt, curAtmo.nums.motes, reducedMotion);
    smokeChimney.update(t, dt, 1, curAtmo.nums.wind, reducedMotion);
    smokeKitchen.update(t, dt, 0.9, curAtmo.nums.wind, reducedMotion);
    smokeMarket.update(t, dt, 0.75, curAtmo.nums.wind, reducedMotion);
    smokeWatch.update(t, dt, war ? 1 : 0.12, curAtmo.nums.wind, reducedMotion);
    embers.update(t, dt, war ? 1 : 0, curAtmo.nums.wind, reducedMotion);
    fireFx.update(t, dt, war);
  }

  function frame(now) {
    raf = 0;
    if (disposed || contextLost) return;
    if (document.hidden) return;
    let dt;
    if (!lastNow) dt = 0.016;
    else dt = clamp((now - lastNow) / 1000, 0.001, 0.06);
    lastNow = now;
    elapsed += dt;
    fpsAcc += dt; fpsN++;
    if (fpsAcc >= 0.65) { fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0; }

    step(now / 1000, dt);

    if (lastAnchorsAt < 0 || now - lastAnchorsAt >= 100) {
      lastAnchorsAt = now;
      emitAnchors();
    }
    renderOnce();
    raf = requestAnimationFrame(frame);
  }

  // 初始：默认金色傍晚景观 + 全景机位（不等外部 sync）
  sync(DEFAULT_VIEW, { immediate: true });
  resize();
  snapToView('overview');
  renderOnce();
  lastNow = 0;
  raf = requestAnimationFrame(frame);

  // ---------- 统计 / 生命周期 ----------
  function getStats() {
    return {
      drawCalls: stats.drawCalls,
      triangles: stats.triangles,
      objects: objectCount,
      ready,
      fps: Math.round(fps * 10) / 10,
      width, height, dpr,
      view: currentView,
      selectedFieldId: selectedId,
      war, crisis,
      reducedMotion,
      available,
    };
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    available = false;
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    ro.disconnect();
    window.removeEventListener('resize', resize);
    document.removeEventListener('visibilitychange', syncVisibility);
    canvas.removeEventListener('pointerdown', onPointerDown);
    canvas.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('pointerup', onPointerUp);
    canvas.removeEventListener('pointercancel', onPointerCancel);
    canvas.removeEventListener('pointerleave', onPointerLeave);
    canvas.removeEventListener('wheel', onWheel);
    canvas.removeEventListener('webglcontextlost', onContextLost);
    canvas.removeEventListener('webglcontextrestored', onContextRestored);
    const disposedTex = new Set();
    const killTex = (t) => { if (t && t.isTexture && !disposedTex.has(t)) { disposedTex.add(t); try { t.dispose(); } catch { /* ignore */ } } };
    scene.traverse((o) => {
      try { o.geometry?.dispose?.(); } catch { /* ignore */ }
      const mats = Array.isArray(o.material) ? o.material : (o.material ? [o.material] : []);
      for (const m of mats) {
        try {
          for (const k in m) { const v = m[k]; if (v && v.isTexture) killTex(v); }
          if (m.uniforms) for (const u of Object.values(m.uniforms)) { if (u && u.value && u.value.isTexture) killTex(u.value); }
          m.dispose?.();
        } catch { /* ignore */ }
      }
    });
    if (handles.textures) for (const t of handles.textures) killTex(t);
    killTex(glowTex);
    try { renderer.dispose(); } catch { /* ignore */ }
    // 不调用 forceContextLoss：preview 的 dispose/重建会复用同一张 canvas；强制丢 context 后无法重建。
    try { scene.clear(); } catch { /* ignore */ }
  }

  // 额外的只读调试/预览便利方法（非契约，但 QA / 预览页用）
  function getFieldScreen(fieldId) {
    const L = FIELD_LAYOUT[fieldId];
    if (!L) return null;
    _proj.set(L.x, 0.7, L.z).project(camera);
    return { x: (_proj.x * 0.5 + 0.5) * width, y: (0.5 - _proj.y * 0.5) * height, visible: _proj.z > -1 && _proj.z < 1 };
  }
  function getAnchorScreen(id) {
    const w = ANCHOR_WORLD[id];
    if (!w) return null;
    _proj.set(w[0], w[1], w[2]).project(camera);
    return { x: (_proj.x * 0.5 + 0.5) * width, y: (0.5 - _proj.y * 0.5) * height, visible: _proj.z > -1 && _proj.z < 1 };
  }
  function getCameraState() {
    return { view: currentView, theta: cur.theta, phi: cur.phi, dist: cur.dist, fov: cur.fov, target: cur.target.toArray(), dirty: dirtyView };
  }

  const api = {
    sync, focusPlace, setSelectedField, resize, dispose, getStats,
    // 额外便利方法（不改变契约）
    getFieldScreen, getAnchorScreen, getCameraState,
    getAnchors() { return lastAnchors; },
  };
  Object.defineProperty(api, 'available', { get() { return available; }, enumerable: true });
  // 仅供预览 / QA 调试（非契约）
  api._debug = { scene, camera, renderer, root, env, landmarks, sky, skyProps, rain, snow, motes, birds, fields, actors, windUniforms };
  return api;
}
