// 《栖澜 · 万卷潮》浮岛世界美术：天空、青潮海、万卷岛地形、七窗、植被、页鲼、气泡与灯火。
// 纯程序化场景（无外部模型/贴图）；由 worldStage 驱动相机、行走与交互。
// 视觉方向：太阳朋克 × Frutiger Aero——透明水光、圆润白弧、嫩叶与暖金、玻璃穹顶、气泡与柔云。

import * as THREE from '../../vendor/three.module.js';
import {
  LOCATIONS, LOOSE_PAGES, SPAWN, ISLAND_BOUNDS, DOCK, PHASE_SECONDS, LAYOUT_SCALE,
} from '../content/world.js';
import { createAvatar, createNpc, PALETTES } from './avatar.js';

const TAU = Math.PI * 2;
const UP = new THREE.Vector3(0, 1, 0);

// ── 确定性随机 ──────────────────────────────────────────────────────────────
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const RNG = seeded(11212026);
const rr = (a, b) => a + (b - a) * RNG();
const pick = (arr) => arr[Math.floor(RNG() * arr.length)];

// ── 调色板 ──────────────────────────────────────────────────────────────────
export const PAL = {
  cream: '#fff7e3', paper: '#fbf4df', sand: '#f0e3bd', white: '#fbfffa',
  aqua: '#58d7d2', aquaDeep: '#1b8c96', aquaPale: '#c8fbf3', mint: '#9df0c7',
  leaf: '#5fc57a', leafDeep: '#278c6c', lime: '#a6e187', moss: '#3c9d6e',
  gold: '#f5c86b', peach: '#ffc59d', coral: '#f1917c', pink: '#ffc1c0',
  wood: '#b88a5e', woodDark: '#7d5a42', rock: '#b9b096', rockDeep: '#628b77',
  sky: '#27a9d8', text: '#15534f', ink: '#0f4d4d',
};

function std(color, opts = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.72, metalness: 0.02, ...opts });
}
function phong(color, opts = {}) {
  return new THREE.MeshPhongMaterial({ color, specular: 0xffffff, shininess: 80, ...opts });
}
function basic(color, opts = {}) {
  return new THREE.MeshBasicMaterial({ color, ...opts });
}
function setShadow(obj, cast = true, receive = true) {
  obj.traverse((o) => {
    if (o.isMesh) { o.castShadow = cast; o.receiveShadow = receive; }
  });
  return obj;
}
function addMesh(parent, geo, mat, x = 0, y = 0, z = 0, cast = false) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = cast;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

// ── 画布贴图 ────────────────────────────────────────────────────────────────
function makeTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const TEX = {};
function ensureTextures() {
  if (TEX.ready) return TEX;
  TEX.ready = true;
  // 柔光
  TEX.glow = makeTex(128, 128, (g, w) => {
    const grd = g.createRadialGradient(64, 64, 2, 64, 64, 64);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.25, 'rgba(255,250,225,0.8)');
    grd.addColorStop(0.6, 'rgba(255,240,190,0.22)');
    grd.addColorStop(1, 'rgba(255,240,190,0)');
    g.fillStyle = grd; g.fillRect(0, 0, w, w);
  });
  TEX.glowCool = makeTex(128, 128, (g, w) => {
    const grd = g.createRadialGradient(64, 64, 2, 64, 64, 64);
    grd.addColorStop(0, 'rgba(235,255,255,1)');
    grd.addColorStop(0.3, 'rgba(160,245,255,0.75)');
    grd.addColorStop(0.65, 'rgba(80,210,240,0.2)');
    grd.addColorStop(1, 'rgba(80,210,240,0)');
    g.fillStyle = grd; g.fillRect(0, 0, w, w);
  });
  // 云：横向柔团
  TEX.cloud = makeTex(512, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const blobs = [
      [0.25, 0.6, 0.23, 0.22], [0.42, 0.45, 0.27, 0.28], [0.58, 0.48, 0.25, 0.25],
      [0.72, 0.6, 0.21, 0.19], [0.5, 0.64, 0.34, 0.2], [0.35, 0.68, 0.24, 0.16],
      [0.83, 0.68, 0.13, 0.12],
    ];
    for (const [bx, by, brx, bry] of blobs) {
      const grd = g.createRadialGradient(bx * w, by * h, 2, bx * w, by * h, brx * w);
      grd.addColorStop(0, 'rgba(255,255,255,0.88)');
      grd.addColorStop(0.55, 'rgba(255,255,255,0.62)');
      grd.addColorStop(0.85, 'rgba(255,255,255,0.16)');
      grd.addColorStop(1, 'rgba(255,255,255,0)');
      g.save(); g.translate(bx * w, by * h); g.scale(1, bry / brx); g.translate(-bx * w, -by * h);
      g.fillStyle = grd; g.beginPath(); g.arc(bx * w, by * h, brx * w, 0, TAU); g.fill(); g.restore();
    }
  });
  // 气泡
  TEX.bubble = makeTex(128, 128, (g, w) => {
    g.clearRect(0, 0, w, w);
    const grd = g.createRadialGradient(60, 56, 8, 64, 64, 58);
    grd.addColorStop(0, 'rgba(255,255,255,0.02)');
    grd.addColorStop(0.68, 'rgba(210,255,255,0.07)');
    grd.addColorStop(0.9, 'rgba(220,255,255,0.42)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.beginPath(); g.arc(64, 64, 58, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 2.2;
    g.beginPath(); g.arc(64, 64, 50, -2.6, -1.4); g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.8)';
    g.beginPath(); g.ellipse(43, 40, 8, 13, -0.7, 0, TAU); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.34)';
    g.beginPath(); g.ellipse(84, 88, 11, 5, 0.3, 0, TAU); g.fill();
  });
  // 月/柔光斑
  TEX.moon = makeTex(256, 256, (g, w) => {
    const grd = g.createRadialGradient(128, 128, 42, 128, 128, 128);
    grd.addColorStop(0, 'rgba(245,255,250,1)');
    grd.addColorStop(0.34, 'rgba(210,250,248,0.95)');
    grd.addColorStop(0.48, 'rgba(160,235,235,0.35)');
    grd.addColorStop(1, 'rgba(160,235,235,0)');
    g.fillStyle = grd; g.fillRect(0, 0, w, w);
    g.fillStyle = 'rgba(255,255,255,0.95)';
    g.beginPath(); g.arc(128, 128, 44, 0, TAU); g.fill();
    g.fillStyle = 'rgba(178,225,224,0.35)';
    g.beginPath(); g.arc(112, 118, 12, 0, TAU); g.fill();
    g.beginPath(); g.arc(146, 140, 9, 0, TAU); g.fill();
    g.beginPath(); g.arc(138, 110, 6, 0, TAU); g.fill();
  });
  return TEX;
}

function textPlaque(text, en, glyph, opts = {}) {
  const {
    w = 512, h = 148, bg = 'rgba(252,255,247,0.96)', ink = '#15534f', accent = '#59c7c0', seal = '#2b9a9a',
  } = opts;
  const tex = makeTex(w, h, (g) => {
    const r = 28;
    g.clearRect(0, 0, w, h);
    g.beginPath(); g.roundRect(6, 6, w - 12, h - 12, r);
    g.fillStyle = bg; g.fill();
    g.lineWidth = 5; g.strokeStyle = accent; g.stroke();
    g.beginPath(); g.roundRect(15, 15, w - 30, h - 30, r - 9);
    g.lineWidth = 2; g.strokeStyle = 'rgba(255,255,255,0.9)'; g.stroke();
    // 左侧小印
    g.fillStyle = seal; g.beginPath(); g.arc(74, h / 2, 37, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.75)'; g.lineWidth = 2; g.beginPath(); g.arc(74, h / 2, 31, 0, TAU); g.stroke();
    g.fillStyle = '#fffdf2'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '700 44px "Songti SC", "STSong", "Noto Serif SC", serif';
    g.fillText(glyph, 74, h / 2 + 2);
    // 标题
    g.fillStyle = ink; g.textAlign = 'left'; g.textBaseline = 'middle';
    g.font = '700 52px "Songti SC", "STSong", "Noto Serif SC", serif';
    g.fillText(text, 132, h / 2 - 10);
    g.font = '600 17px "Avenir Next", "Helvetica Neue", Arial, sans-serif';
    g.fillStyle = 'rgba(21,83,79,0.62)';
    g.fillText(en || '', 136, h / 2 + 36);
    // 右侧小叶子
    g.strokeStyle = 'rgba(89,199,192,0.8)'; g.lineWidth = 4; g.lineCap = 'round';
    g.beginPath(); g.moveTo(w - 70, h / 2 + 22); g.quadraticCurveTo(w - 48, h / 2 - 24, w - 40, h / 2 - 34); g.stroke();
    g.fillStyle = 'rgba(89,199,192,0.55)'; g.beginPath(); g.ellipse(w - 58, h / 2 - 8, 15, 7, -0.7, 0, TAU); g.fill();
  });
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, toneMapped: false, depthWrite: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2.75, 0.8), mat);
  mesh.renderOrder = 4;
  return mesh;
}

// ── 天光 / 海 / 云 / 灯 ─────────────────────────────────────────────────────
const MOOD_KEYS = [
  { // 0 晨潮：薄荷金粉的清晨
    skyTop: '#2d9ed0', skyMid: '#79dce2', skyHorizon: '#fff3c6',
    sunColor: '#fff0bb', sunIntensity: 2.7, sunPos: [0.58, 0.43, 0.4],
    hemiSky: '#d7fcff', hemiGround: '#4e9868', hemiIntensity: 1.3,
    exposure: 1.08, fogColor: '#bdeee4', fogNear: 36, fogFar: 120,
    oceanDeep: '#0f7996', oceanShallow: '#61e5db', oceanHorizon: '#c6f5e9', oceanSparkle: 0.85,
    cloudColor: '#ffffff', cloudOpacity: 0.92,
    starAlpha: 0, moonAlpha: 0, lamp: 0.36, firefly: 0.1, bubble: 0.55, rayGlow: 0.7,
    sunHalo: 0.62, pollen: 0.38,
  },
  { // 1 午潮：水光最亮
    skyTop: '#168fd4', skyMid: '#5fd7ef', skyHorizon: '#e9feff',
    sunColor: '#fffce6', sunIntensity: 3.1, sunPos: [0.12, 0.88, 0.24],
    hemiSky: '#d9fbff', hemiGround: '#519c64', hemiIntensity: 1.42,
    exposure: 1.07, fogColor: '#c8f8f2', fogNear: 38, fogFar: 125,
    oceanDeep: '#0e86a1', oceanShallow: '#6eede6', oceanHorizon: '#d1faf5', oceanSparkle: 1.0,
    cloudColor: '#ffffff', cloudOpacity: 0.9,
    starAlpha: 0, moonAlpha: 0, lamp: 0.18, firefly: 0.03, bubble: 0.5, rayGlow: 0.85,
    sunHalo: 0.5, pollen: 0.42,
  },
  { // 2 暮潮：蜜桃与松石
    skyTop: '#3d72b8', skyMid: '#87cdd8', skyHorizon: '#ffdfad',
    sunColor: '#ffc98e', sunIntensity: 2.35, sunPos: [-0.67, 0.25, 0.34],
    hemiSky: '#ffe8d4', hemiGround: '#7d806c', hemiIntensity: 1.12,
    exposure: 1.06, fogColor: '#f1d8c6', fogNear: 30, fogFar: 112,
    oceanDeep: '#1a6f91', oceanShallow: '#84dcd7', oceanHorizon: '#ffe1bf', oceanSparkle: 1.15,
    cloudColor: '#fff0db', cloudOpacity: 0.95,
    starAlpha: 0.16, moonAlpha: 0.28, lamp: 0.82, firefly: 0.64, bubble: 0.62, rayGlow: 1.02,
    sunHalo: 0.8, pollen: 0.3,
  },
  { // 3 夜潮：万灯入水
    skyTop: '#082650', skyMid: '#0d4d6d', skyHorizon: '#277d8e',
    sunColor: '#c4ebff', sunIntensity: 1.05, sunPos: [0.44, 0.68, 0.42],
    hemiSky: '#7abde8', hemiGround: '#173e45', hemiIntensity: 0.86,
    exposure: 1.0, fogColor: '#113d54', fogNear: 26, fogFar: 102,
    oceanDeep: '#062e44', oceanShallow: '#186e85', oceanHorizon: '#226778', oceanSparkle: 0.95,
    cloudColor: '#b5d9e7', cloudOpacity: 0.52,
    starAlpha: 1, moonAlpha: 1, lamp: 1.35, firefly: 1, bubble: 0.52, rayGlow: 1.55,
    sunHalo: 0.3, pollen: 0.14,
  },
];
const MOOD_COLOR_KEYS = ['skyTop', 'skyMid', 'skyHorizon', 'sunColor', 'hemiSky', 'hemiGround', 'fogColor', 'oceanDeep', 'oceanShallow', 'oceanHorizon', 'cloudColor'];
const MOOD_NUM_KEYS = ['sunIntensity', 'hemiIntensity', 'exposure', 'fogNear', 'fogFar', 'oceanSparkle', 'cloudOpacity', 'starAlpha', 'moonAlpha', 'lamp', 'firefly', 'bubble', 'rayGlow', 'sunHalo', 'pollen'];

function buildAtmosphere(scene, renderer) {
  ensureTextures();
  const root = new THREE.Group();
  root.name = 'atmosphere';
  scene.add(root);

  // 天空穹顶
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      uTop: { value: new THREE.Color('#168fd4') },
      uMid: { value: new THREE.Color('#5fd7ef') },
      uHorizon: { value: new THREE.Color('#e9feff') },
      uSunColor: { value: new THREE.Color('#fffce6') },
      uSunDir: { value: new THREE.Vector3(0.2, 0.8, 0.3) },
      uSunHalo: { value: 0.6 },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uTop; uniform vec3 uMid; uniform vec3 uHorizon;
      uniform vec3 uSunColor; uniform vec3 uSunDir; uniform float uSunHalo;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y, -0.25, 1.0);
        float t1 = smoothstep(-0.06, 0.32, h);
        float t2 = smoothstep(0.2, 0.82, h);
        vec3 col = mix(uHorizon, uMid, t1);
        col = mix(col, uTop, t2);
        float sd = max(dot(d, normalize(uSunDir)), 0.0);
        col += uSunColor * (pow(sd, 420.0) * 1.7 + pow(sd, 24.0) * 0.42 + pow(sd, 5.0) * 0.14) * uSunHalo;
        // 天边一抹暖光
        col += uHorizon * 0.07 * (1.0 - smoothstep(0.0, 0.35, abs(h - 0.03)));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(230, 40, 24), skyMat);
  sky.frustumCulled = false;
  sky.renderOrder = -20;
  root.add(sky);

  // 星
  const starCount = 420;
  const starPos = new Float32Array(starCount * 3);
  const sr = seeded(808);
  for (let i = 0; i < starCount; i++) {
    const az = sr() * TAU;
    const el = Math.asin(0.06 + sr() * 0.93);
    const rad = 200;
    starPos[i * 3] = Math.cos(el) * Math.cos(az) * rad;
    starPos[i * 3 + 1] = Math.sin(el) * rad;
    starPos[i * 3 + 2] = Math.cos(el) * Math.sin(az) * rad;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const starMat = new THREE.PointsMaterial({
    map: TEX.glowCool, size: 2.5, sizeAttenuation: true, transparent: true, opacity: 0,
    depthWrite: false, blending: THREE.AdditiveBlending, color: 0xd8f6ff, fog: false, toneMapped: false,
  });
  const stars = new THREE.Points(starGeo, starMat);
  stars.frustumCulled = false;
  stars.renderOrder = -15;
  root.add(stars);

  // 砚月
  const moonMat = new THREE.SpriteMaterial({ map: TEX.moon, transparent: true, opacity: 0, depthWrite: false, fog: false, color: 0xe7fff8, toneMapped: false });
  const moon = new THREE.Sprite(moonMat);
  moon.position.set(-62, 68, -120);
  moon.scale.set(34, 34, 1);
  moon.renderOrder = -12;
  root.add(moon);

  // 青潮海
  const oceanMat = new THREE.ShaderMaterial({
    fog: false, depthWrite: true,
    uniforms: {
      uTime: { value: 0 }, uDeep: { value: new THREE.Color() }, uShallow: { value: new THREE.Color() },
      uHorizon: { value: new THREE.Color() }, uSparkle: { value: new THREE.Color('#fff6d8') }, uSparkleAmt: { value: 0.8 },
    },
    vertexShader: `
      varying vec3 vWorld;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime; uniform vec3 uDeep; uniform vec3 uShallow; uniform vec3 uHorizon;
      uniform vec3 uSparkle; uniform float uSparkleAmt;
      varying vec3 vWorld;
      void main() {
        float x = vWorld.x, z = vWorld.z;
        float w1 = sin(x * 0.075 + z * 0.042 + uTime * 0.16);
        float w2 = sin(x * 0.034 - z * 0.061 - uTime * 0.11);
        float w3 = sin(x * 0.16 + z * 0.11 + uTime * 0.24);
        float bands = smoothstep(-0.15, 0.9, w1 * 0.5 + w2 * 0.38 + w3 * 0.14);
        vec3 col = mix(uDeep, uShallow, bands * 0.78 + 0.14);
        // 细碎波光
        float gl1 = pow(max(0.0, sin(x * 1.35 + w1 * 2.8 + uTime * 0.7) * sin(z * 1.08 - w2 * 2.5 + uTime * 0.5)), 18.0);
        float gl2 = pow(max(0.0, sin(x * 2.8 - z * 0.8 + w3 * 1.6 + uTime * 0.9)), 26.0);
        col = mix(col, uSparkle, (gl1 * 0.55 + gl2 * 0.35) * uSparkleAmt);
        float dist = length(vWorld.xz);
        col = mix(col, uHorizon, smoothstep(55.0, 235.0, dist));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const ocean = new THREE.Mesh(new THREE.PlaneGeometry(980, 980, 1, 1), oceanMat);
  ocean.rotation.x = -Math.PI / 2;
  ocean.position.y = -16.4;
  ocean.renderOrder = -8;
  root.add(ocean);

  // 云：高空云与岛下的雾
  const clouds = [];
  const cr = seeded(4411);
  const cloudMatBase = () => new THREE.SpriteMaterial({ map: TEX.cloud, transparent: true, depthWrite: false, opacity: 0.8, fog: false, color: 0xffffff, toneMapped: false });
  for (let i = 0; i < 11; i++) {
    const mat = cloudMatBase();
    const sp = new THREE.Sprite(mat);
    const ang = -2.7 + i * 0.62 + cr() * 0.4;
    const rad = 70 + cr() * 55;
    sp.position.set(Math.cos(ang) * rad, 18 + cr() * 28, Math.sin(ang) * rad - 30);
    const sc = 34 + cr() * 34;
    sp.scale.set(sc, sc * 0.5, 1);
    sp.userData = { baseX: sp.position.x, drift: 0.35 + cr() * 0.55, baseOpacity: 0.42 + cr() * 0.36, phase: cr() * 8 };
    sp.material.opacity = sp.userData.baseOpacity;
    sp.renderOrder = -10;
    root.add(sp); clouds.push(sp);
  }
  // 岛下的云海
  for (let i = 0; i < 15; i++) {
    const mat = cloudMatBase();
    const sp = new THREE.Sprite(mat);
    const ang = cr() * TAU;
    const rad = 10 + cr() * 28;
    sp.position.set(Math.cos(ang) * rad, -9 - cr() * 5.5, Math.sin(ang) * rad + 2);
    const sc = 20 + cr() * 22;
    sp.scale.set(sc, sc * 0.48, 1);
    sp.userData = { baseX: sp.position.x, drift: 0.25 + cr() * 0.4, baseOpacity: 0.34 + cr() * 0.26, phase: cr() * 8, low: true };
    sp.renderOrder = -6;
    root.add(sp); clouds.push(sp);
  }

  // 灯光
  const hemi = new THREE.HemisphereLight('#d9fbff', '#4f9a64', 1.3);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff0bb', 2.7);
  sun.position.set(34, 30, 22);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1536, 1536);
  sun.shadow.camera.near = 2;
  sun.shadow.camera.far = 110;
  sun.shadow.camera.left = -24;
  sun.shadow.camera.right = 24;
  sun.shadow.camera.top = 24;
  sun.shadow.camera.bottom = -24;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.035;
  scene.add(sun);
  scene.add(sun.target);
  sun.target.position.set(0, 0, 0);

  scene.fog = new THREE.Fog('#bdeee4', 36, 120);

  // 收集灯火 materials（由 landmarks 注册；这里先备好数组）
  const glowSprites = [];
  const pointLights = [];
  function addGlowSprite(parent, x, y, z, { scale = 2.4, color = '#ffe5a6', base = 0.65, cool = false } = {}) {
    const mat = new THREE.SpriteMaterial({ map: cool ? TEX.glowCool : TEX.glow, color, transparent: true, opacity: 0.65, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false });
    const sp = new THREE.Sprite(mat);
    sp.position.set(x, y, z);
    sp.scale.set(scale, scale, 1);
    sp.userData = { base, sprite: true };
    sp.renderOrder = 3;
    parent.add(sp);
    glowSprites.push(sp);
    return sp;
  }
  function addPointLight(parent, x, y, z, { color = '#ffd693', intensity = 1, distance = 12, base = 1 } = {}) {
    const l = new THREE.PointLight(color, intensity, distance, 2);
    l.position.set(x, y, z);
    l.userData = { base, baseIntensity: intensity };
    parent.add(l);
    pointLights.push(l);
    return l;
  }

  // 颜色缓存
  const cA = {}, cB = {}, cOut = {};
  for (const k of MOOD_COLOR_KEYS) { cA[k] = new THREE.Color(); cB[k] = new THREE.Color(); cOut[k] = new THREE.Color(); }
  MOOD_KEYS.forEach((k) => { for (const c of MOOD_COLOR_KEYS) { cA[c].set(k[c]); cB[c].set(k[c]); } });
  const sunDirA = new THREE.Vector3(), sunDirB = new THREE.Vector3(), sunDirOut = new THREE.Vector3();

  function keyframeColors(k, target) { for (const c of MOOD_COLOR_KEYS) target[c]?.set(moodKey[k][c]); }

  let moodKey = MOOD_KEYS.map((k) => ({ ...k, sunVec: new THREE.Vector3(...k.sunPos).normalize() }));
  let currentInfo = { slot: 0, f: 0 };

  function applyMood(phase, phaseT) {
    const p = Math.max(1, phase || 1);
    const slot = ((Math.round(p) - 1) % 4 + 4) % 4;
    const pos = slot + Math.max(0, Math.min(1, phaseT || 0));
    const i0 = Math.floor(pos) % 4;
    const i1 = (i0 + 1) % 4;
    let f = pos - Math.floor(pos);
    f = f * f * (3 - 2 * f);
    currentInfo = { slot, f, i0, i1 };
    const A = moodKey[i0], B = moodKey[i1];
    for (const c of MOOD_COLOR_KEYS) {
      cA[c].set(A[c]); cB[c].set(B[c]);
      cOut[c].copy(cA[c]).lerp(cB[c], f);
    }
    sunDirA.set(...A.sunPos).normalize(); sunDirB.set(...B.sunPos).normalize();
    sunDirOut.copy(sunDirA).lerp(sunDirB, f).normalize();
    const num = (k) => A[k] + (B[k] - A[k]) * f;
    skyMat.uniforms.uTop.value.copy(cOut.skyTop);
    skyMat.uniforms.uMid.value.copy(cOut.skyMid);
    skyMat.uniforms.uHorizon.value.copy(cOut.skyHorizon);
    skyMat.uniforms.uSunColor.value.copy(cOut.sunColor);
    skyMat.uniforms.uSunDir.value.copy(sunDirOut);
    skyMat.uniforms.uSunHalo.value = num('sunHalo');
    oceanMat.uniforms.uDeep.value.copy(cOut.oceanDeep);
    oceanMat.uniforms.uShallow.value.copy(cOut.oceanShallow);
    oceanMat.uniforms.uHorizon.value.copy(cOut.oceanHorizon);
    oceanMat.uniforms.uSparkleAmt.value = num('oceanSparkle');
    scene.fog.color.copy(cOut.fogColor);
    scene.fog.near = num('fogNear');
    scene.fog.far = num('fogFar');
    hemi.color.copy(cOut.hemiSky);
    hemi.groundColor.copy(cOut.hemiGround);
    hemi.intensity = num('hemiIntensity');
    sun.color.copy(cOut.sunColor);
    sun.intensity = num('sunIntensity');
    sun.position.copy(sunDirOut).multiplyScalar(62);
    if (renderer) renderer.toneMappingExposure = num('exposure');
    const ccol = cOut.cloudColor;
    for (const sp of clouds) {
      sp.material.color.copy(ccol);
      sp.material.opacity = sp.userData.baseOpacity * num('cloudOpacity');
    }
    starMat.opacity = num('starAlpha');
    moonMat.opacity = num('moonAlpha');
    for (const sp of glowSprites) sp.material.opacity = Math.min(1, sp.userData.base * (0.18 + num('lamp') * 0.85));
    for (const l of pointLights) l.intensity = l.userData.baseIntensity * num('lamp');
    return {
      lamp: num('lamp'), firefly: num('firefly'), bubble: num('bubble'), rayGlow: num('rayGlow'), pollen: num('pollen'),
      starAlpha: num('starAlpha'), exposure: num('exposure'),
    };
  }

  function update(dt, t, state) {
    oceanMat.uniforms.uTime.value = t;
    for (const sp of clouds) {
      sp.position.x = sp.userData.baseX + Math.sin(t * 0.012 * sp.userData.drift + sp.userData.phase) * 4 + t * 0.22 * sp.userData.drift;
      // 缓缓漂移，越过边缘就绕回
      if (sp.userData.baseX > 35 && sp.position.x > 80) sp.position.x -= 100;
      if (sp.userData.baseX < -35 && sp.position.x < -80) sp.position.x += 100;
    }
    return state;
  }

  return { root, sky, ocean, clouds, hemi, sun, glowSprites, pointLights, addGlowSprite, addPointLight, applyMood, update, currentInfo, getCurrentMoodNum: (k) => MOOD_NUM_KEYS.includes(k) ? null : null };
}

// ── 地形与海 / 浮根 ────────────────────────────────────────────────────────
const ISLAND = { rx: ISLAND_BOUNDS.rx, rz: ISLAND_BOUNDS.rz, cz: ISLAND_BOUNDS.centerZ };

function valueNoise2(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const h = (a, b) => {
    let n = Math.imul(a, 374761393) + Math.imul(b, 668265263);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  };
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = h(xi, yi), b = h(xi + 1, yi), c = h(xi, yi + 1), d = h(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function buildTerrain(root) {
  const segs = 72;
  const ringsTop = 17;
  const rx = ISLAND.rx, rz = ISLAND.rz, cz = ISLAND.cz;
  const pos = [], col = [], idx = [];
  const cDeep = new THREE.Color('#2f9c70'), cMid = new THREE.Color('#5ec783'), cLight = new THREE.Color('#98df8a'), cSun = new THREE.Color('#c8ea9b');
  const cSand = new THREE.Color('#f1e5bb'), cWet = new THREE.Color('#d7d5a4');
  const tmp = new THREE.Color();
  for (let i = 0; i <= ringsTop; i++) {
    const rn = i / ringsTop;
    for (let j = 0; j <= segs; j++) {
      const a = (j / segs) * TAU;
      const x = Math.cos(a) * rx * rn;
      const z = cz + Math.sin(a) * rz * rn;
      let y = 0;
      if (rn > 0.94) y = -0.28 * ((rn - 0.94) / 0.06) ** 1.5;
      if (rn < 0.94 && rn > 0.05) y += (valueNoise2(x * 0.22 + 3, z * 0.22) - 0.5) * 0.07;
      pos.push(x, y, z);
      // 颜色：草色起伏 + 近边缘的沙岸
      const n1 = valueNoise2(x * 0.11 + 10, z * 0.11 + 4);
      const n2 = valueNoise2(x * 0.38, z * 0.38 + 9);
      tmp.copy(cDeep).lerp(cMid, Math.min(1, n1 * 1.45 + 0.1));
      tmp.lerp(cLight, Math.max(0, n2 - 0.42) * 1.0);
      tmp.lerp(cSun, Math.pow(Math.max(0, n1 - 0.55) * 2.2, 2) * 0.72);
      const rim = Math.max(0, (rn - 0.82) / 0.18);
      tmp.lerp(cSand, Math.min(1, rim * rim * 1.25));
      if (rn > 0.985) tmp.lerp(cWet, 0.35);
      col.push(tmp.r, tmp.g, tmp.b);
    }
  }
  const row = segs + 1;
  for (let i = 0; i < ringsTop; i++) {
    for (let j = 0; j < segs; j++) {
      const a = i * row + j, b = a + 1, c = a + row, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const topGeo = new THREE.BufferGeometry();
  topGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  topGeo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  topGeo.setIndex(idx);
  topGeo.computeVertexNormals();
  // v1.10：岛顶草地 / 沙地半透明——透出下面这层「荷叶托底」的叶脉，不再像一块悬空实心板
  const topMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93, metalness: 0, transparent: true, opacity: 0.86, depthWrite: false });
  const top = new THREE.Mesh(topGeo, topMat);
  top.receiveShadow = true;
  top.renderOrder = -1;
  root.add(top);

  // 荷叶托底：一片比岛面略大的半透明叶盘（放射叶脉 + 同心叶脉 + 边缘 + 小缺口），铺在地面下 -0.155
  const leafBedTex = makeTex(1024, 1024, (c, w, h) => {
    c.fillStyle = '#8fce93'; c.fillRect(0, 0, w, h); // 整张不透明，贴合圆几何，避免 alpha 被忽略成黑边
    const cx = w / 2, cy = h / 2, R = w * 0.5;
    c.save();
    c.beginPath(); c.arc(cx, cy, R, 0, TAU); c.clip();
    const grad = c.createRadialGradient(cx, cy, R * 0.05, cx, cy, R);
    grad.addColorStop(0, '#13544a');
    grad.addColorStop(0.62, '#22785a');
    grad.addColorStop(0.93, '#58aa78');
    grad.addColorStop(1, '#9bd196');
    c.fillStyle = grad; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * TAU + 0.08;
      c.beginPath();
      c.moveTo(cx + Math.cos(a) * R * 0.08, cy + Math.sin(a) * R * 0.08);
      c.quadraticCurveTo(cx + Math.cos(a + 0.07) * R * 0.56, cy + Math.sin(a + 0.07) * R * 0.56, cx + Math.cos(a - 0.015) * R * 0.985, cy + Math.sin(a - 0.015) * R * 0.985);
      c.strokeStyle = i % 3 === 0 ? 'rgba(238,250,205,0.32)' : 'rgba(212,248,206,0.2)';
      c.lineWidth = i % 3 === 0 ? 5.5 : 3.2; c.lineCap = 'round'; c.stroke();
    }
    for (const rr of [0.26, 0.45, 0.64, 0.81]) {
      c.beginPath(); c.ellipse(cx, cy, R * rr, R * rr * 0.86, 0, 0, TAU);
      c.strokeStyle = 'rgba(230,250,214,0.15)'; c.lineWidth = 3; c.stroke();
    }
    c.beginPath(); c.arc(cx, cy, R - 3, 0, TAU); c.strokeStyle = 'rgba(225,250,200,0.45)'; c.lineWidth = 7; c.stroke();
    c.restore();
    // 荷叶的小缺口：朝一侧收一道深色窄缝（不透明纹理下用颜色而不是 alpha 挖空）
    c.save();
    c.beginPath(); c.moveTo(cx + Math.cos(0.55) * R * 0.25, cy + Math.sin(0.55) * R * 0.25);
    c.lineTo(cx + Math.cos(0.47) * R * 1.01, cy + Math.sin(0.47) * R * 1.01);
    c.lineTo(cx + Math.cos(0.63) * R * 1.01, cy + Math.sin(0.63) * R * 1.01);
    c.closePath(); c.fillStyle = 'rgba(16,68,56,0.92)'; c.fill(); c.restore();
  });
  leafBedTex.anisotropy = 8;
  const leafBedMat = new THREE.MeshStandardMaterial({ map: leafBedTex, roughness: 0.56, metalness: 0.02, side: THREE.DoubleSide, color: '#eafff2' });
  const leafBed = new THREE.Mesh(new THREE.CircleGeometry(1, 96), leafBedMat);
  leafBed.rotation.x = -Math.PI / 2;
  leafBed.scale.set(rx * 1.022, rz * 1.022, 1);
  leafBed.position.set(0, -0.155, cz);
  root.add(leafBed);

  // 岛的侧壁与浮根底座（倒锥形）
  const levels = [
    [1.0, -0.28, '#e8d8ad'], [1.0, -1.0, '#d6bf93'], [0.94, -2.3, '#b49c7b'],
    [0.84, -4.1, '#977f68'], [0.69, -6.2, '#6e7f6c'], [0.52, -8.3, '#3d8079'],
    [0.35, -10.2, '#266d73'], [0.17, -11.6, '#1a5864'], [0.0, -12.6, '#174c5a'],
  ];
  const posU = [], colU = [], idxU = [];
  const us = 48;
  for (let k = 0; k < levels.length; k++) {
    const [rf, yy, hex] = levels[k];
    const base = new THREE.Color(hex);
    for (let j = 0; j <= us; j++) {
      const a = (j / us) * TAU;
      const wob = 1 + (rf > 0.01 ? 0.08 * Math.sin(a * 5 + k * 1.2) + 0.045 * Math.sin(a * 9 - k * 0.7) : 0);
      const x = Math.cos(a) * rx * rf * wob;
      const z = cz + Math.sin(a) * rz * rf * wob;
      posU.push(x, yy + (rf > 0.01 ? 0.15 * Math.sin(a * 3 + k) : 0), z);
      const cc = base.clone().multiplyScalar(0.82 + 0.28 * valueNoise2(a * 4 + k * 2, k * 1.7));
      colU.push(cc.r, cc.g, cc.b);
    }
  }
  const urow = us + 1;
  for (let k = 0; k < levels.length - 1; k++) {
    for (let j = 0; j < us; j++) {
      const a = k * urow + j, b = a + 1, c = a + urow, d = c + 1;
      idxU.push(a, c, b, b, c, d);
    }
  }
  const underGeo = new THREE.BufferGeometry();
  underGeo.setAttribute('position', new THREE.Float32BufferAttribute(posU, 3));
  underGeo.setAttribute('color', new THREE.Float32BufferAttribute(colU, 3));
  underGeo.setIndex(idxU);
  underGeo.computeVertexNormals();
  const under = new THREE.Mesh(underGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, flatShading: true }));
  under.receiveShadow = true;
  root.add(under);

  // 浮根：从岛底伸出的粗根与水光根须
  const rootMat = std('#63855a', { roughness: 0.9 });
  const rootLight = std('#9ec689', { roughness: 0.85 });
  const rootGroup = new THREE.Group();
  root.add(rootGroup);
  const rRand = seeded(9902);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU + rRand() * 0.35;
    const r0 = (0.6 + rRand() * 0.24) * rx;
    const sx = Math.cos(a) * r0, sz = cz + Math.sin(a) * r0 * (rz / rx);
    const out = 1.2 + rRand() * 2.4, down = 2.6 + rRand() * 3.6;
    const pts = [
      new THREE.Vector3(sx, -1.3, sz),
      new THREE.Vector3(sx + Math.cos(a) * out * 0.45, -3.0, sz + Math.sin(a) * out * 0.45),
      new THREE.Vector3(sx + Math.cos(a) * out * 0.95 + (rRand() - 0.5) * 1.2, -2.4 - down * 0.55, sz + Math.sin(a) * out * 0.95),
      new THREE.Vector3(sx + Math.cos(a) * out * 1.25 + (rRand() - 0.5) * 1.8, -3.2 - down, sz + Math.sin(a) * out * 1.25),
    ];
    const curve = new THREE.CatmullRomCurve3(pts);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 20, 0.22 + rRand() * 0.2, 6), i % 3 === 0 ? rootLight : rootMat);
    tube.castShadow = false;
    rootGroup.add(tube);
    if (i % 2 === 0) {
      const tip = addMesh(rootGroup, new THREE.SphereGeometry(0.22 + rRand() * 0.12, 8, 6), basic('#b8fff1', { transparent: true, opacity: 0.85, toneMapped: false }), pts[3].x, pts[3].y - 0.25, pts[3].z);
      tip.userData.glowTip = true;
    }
  }
  // 岛缘的垂根
  const vineMat = std('#4f8362', { roughness: 0.9 });
  for (let i = 0; i < 20; i++) {
    const a = rRand() * TAU;
    const r = 0.93 + rRand() * 0.06;
    const sx = Math.cos(a) * rx * r, sz = cz + Math.sin(a) * rz * r;
    const len = 1.2 + rRand() * 3.2;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(sx, -0.2, sz), new THREE.Vector3(sx + (rRand() - 0.5) * 0.8, -len * 0.5, sz + Math.cos(a) * 0.4),
      new THREE.Vector3(sx + (rRand() - 0.5) * 1.2, -len, sz + Math.cos(a) * 0.7),
    ]);
    rootGroup.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 8, 0.055 + rRand() * 0.05, 5), vineMat));
  }

  // 浮空小石块
  const floaters = [];
  const fMat = std('#a79c85', { roughness: 0.95, flatShading: true });
  const fGrass = std('#6cc27e', { roughness: 0.95, flatShading: true });
  for (let i = 0; i < 7; i++) {
    const a = rRand() * TAU, rad = 13 + rRand() * 9;
    const g = new THREE.Group();
    g.position.set(Math.cos(a) * rad, -4.5 - rRand() * 5.5, cz + Math.sin(a) * rad * 0.8);
    const rk = addMesh(g, new THREE.IcosahedronGeometry(0.9 + rRand() * 1.3, 1), fMat, 0, 0, 0, false);
    rk.scale.set(1.15, 0.85, 1.0);
    const cap = addMesh(g, new THREE.IcosahedronGeometry(0.65 + rRand() * 0.7, 1), fGrass, 0.1, 0.65, 0.05);
    cap.scale.set(1.15, 0.35, 1.0);
    g.userData = { baseY: g.position.y, phase: rRand() * 8, speed: 0.5 + rRand() * 0.6, rot: (rRand() - 0.5) * 0.08 };
    root.add(g); floaters.push(g);
  }

  return { top, under, leafBed, floaters, rootGroup, tipMats: [] };
}

function ribbonGeometry(points, width, y = 0.04, closed = false) {
  const pts = points.map(([x, z]) => new THREE.Vector3(x, y, z));
  const curve = new THREE.CatmullRomCurve3(pts, closed, 'centripetal', 0.5);
  const len = curve.getLength();
  const segs = Math.max(12, Math.round(len * 2.6));
  const pos = [], idx = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const p = curve.getPointAt(t);
    const tan = curve.getTangentAt(t);
    const nx = -tan.z, nz = tan.x;
    const nl = Math.hypot(nx, nz) || 1;
    const off = width / 2;
    pos.push(p.x + (nx / nl) * off, y, p.z + (nz / nl) * off);
    pos.push(p.x - (nx / nl) * off, y, p.z - (nz / nl) * off);
  }
  for (let i = 0; i < segs; i++) {
    const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
    idx.push(a, b, c, c, b, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return { geo: g, curve };
}

function buildPaths(root) {
  const samples = [];
  const addSamples = (curve, n = 26) => { for (let i = 0; i <= n; i++) { const p = curve.getPointAt(i / n); samples.push([p.x, p.z]); } };
  const baseMat = std('#69cdc2', { roughness: 0.84 });
  const creamMat = std('#fff0cd', { roughness: 0.86, emissive: new THREE.Color('#fff2cc').multiplyScalar(0.035) });
  const accentMat = std('#f7d794', { roughness: 0.65, metalness: 0.12 });
  const group = new THREE.Group();
  group.name = 'paths';
  group.position.y = 0.04; // v1.10: 半透明岛面有 ±0.035 起伏，抬 4cm 让广场 / 步道仍稳稳盖住叶脉
  root.add(group);

  function addRibbon(points, width, { closed = false, base = true, accent = false } = {}) {
    if (base) {
      const { geo, curve } = ribbonGeometry(points, width + 0.36, 0.032, closed);
      const m = new THREE.Mesh(geo, baseMat); m.receiveShadow = true; group.add(m);
      if (!closed) addSamples(curve, Math.max(10, Math.round(curve.getLength() * 1.4)));
      else addSamples(curve, 80);
    }
    const { geo, curve } = ribbonGeometry(points, width, 0.045, closed);
    const m = new THREE.Mesh(geo, creamMat); m.receiveShadow = true; group.add(m);
    if (accent) {
      const { geo: g2 } = ribbonGeometry(points, 0.1, 0.052, closed);
      const m2 = new THREE.Mesh(g2, accentMat); m2.receiveShadow = false; group.add(m2);
    }
    return curve;
  }

  // 中央环形路
  const center = [0, -1];
  const ringPts = [];
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * TAU;
    ringPts.push([center[0] + Math.cos(a) * 6.4, center[1] + Math.sin(a) * 6.4]);
  }
  addRibbon(ringPts, 1.7, { closed: true, accent: false });

  // 南入口与码头岔路
  addRibbon([[0, 13.2], [0.3, 11.3], [0.05, 8.5], [0, 5.45]], 1.95);
  addRibbon([[2.2, 11.37], [5.1, 12.35], [8.4, 13.45]], 1.25);

  // 各潮窗支路：从环线上对应方位出发，弯到落脚点
  const locById = Object.fromEntries(LOCATIONS.map((l) => [l.id, l]));
  const branch = (id, bend = 0.8) => {
    const loc = locById[id]; const ex = loc.arrive.x, ez = loc.arrive.z;
    let dx = ex - center[0], dz = ez - center[1]; const l = Math.hypot(dx, dz); dx /= l; dz /= l;
    const sx = center[0] + dx * 6.4, sz = center[1] + dz * 6.4;
    const mx = (sx + ex) / 2 + (-dz) * bend, mz = (sz + ez) / 2 + dx * bend;
    addRibbon([[sx, sz], [mx, mz], [ex + dx * 0.2, ez + dz * 0.2]], 1.35);
    // 端头一小块圆形落脚石
    const endDisc = addMesh(group, new THREE.CylinderGeometry(1.02, 1.08, 0.055, 28), creamMat, ex, 0.052, ez, false);
    endDisc.receiveShadow = true;
    const rim = addMesh(group, new THREE.TorusGeometry(1.03, 0.045, 6, 28), baseMat, ex, 0.07, ez);
    rim.rotation.x = Math.PI / 2;
  };
  branch('academy', 0.7);
  branch('atelier', -0.65);
  branch('ledger', 0.6);
  branch('quiet', -0.7);
  branch('garden', 0.85);
  branch('terrace', 0.25);

  // 中央广场：暖石铺地 + 水纹嵌线
  const plaza = new THREE.Group();
  group.add(plaza);
  const disc = addMesh(plaza, new THREE.CircleGeometry(8.55, 72), std('#f7edd3', { roughness: 0.94 }), 0, 0.012, -1);
  disc.rotation.x = -Math.PI / 2;
  disc.receiveShadow = true;
  // 同心水纹
  for (const [r0, r1, c, y] of [[5.65, 6.05, '#7bd9cf', 0.064], [7.25, 7.42, '#e9cf91', 0.06], [8.1, 8.2, '#72cfc4', 0.058], [4.55, 4.74, '#e7cd90', 0.06]]) {
    const ring = addMesh(plaza, new THREE.RingGeometry(r0, r1, 72), std(c, { roughness: 0.64, metalness: c === '#7bd9cf' ? 0.18 : 0.05 }), 0, y, -1);
    ring.rotation.x = -Math.PI / 2;
    ring.receiveShadow = true;
  }
  // 一圈细小的嵌叶（不抢眼）
  const leafDotGeo = new THREE.CircleGeometry(0.085, 8);
  const leafDotMat = basic('#4fbfb4', { transparent: true, opacity: 0.75, toneMapped: false });
  const dots = new THREE.InstancedMesh(leafDotGeo, leafDotMat, 44);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 44; i++) {
    const a = (i / 44) * TAU; const rad = 6.75 + (i % 2) * 0.22;
    dummy.position.set(Math.cos(a) * rad, 0.066, -1 + Math.sin(a) * rad);
    dummy.rotation.set(-Math.PI / 2, 0, a);
    dummy.scale.set(1, 1.8, 1);
    dummy.updateMatrix(); dots.setMatrixAt(i, dummy.matrix);
  }
  plaza.add(dots);

  return { group, samples, center, ringRadius: 6.4 };
}

// ── 小构件 ──────────────────────────────────────────────────────────────────
function beamBetween(parent, a, b, radius, mat, segments = 7) {
  const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b);
  const dir = vb.clone().sub(va);
  const len = dir.length();
  const m = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, len, segments), mat);
  m.position.copy(va).add(vb).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(UP, dir.normalize());
  m.castShadow = false;
  m.receiveShadow = false;
  parent.add(m);
  return m;
}

function addSign(group, text, en, glyph, opts = {}) {
  const {
    x = 0, y = 2.75, z = 2.6, w = 2.75, h = 0.8, posts = true, accent = '#62cbc4', seal = '#2b9a9a', mount = null,
  } = opts;
  const sign = textPlaque(text, en, glyph, { accent, seal });
  sign.scale.set(w / 2.75, h / 0.8, 1);
  sign.position.set(x, y, z);
  group.add(sign);
  const white = std('#fbfffa', { roughness: 0.45 });
  if (mount) {
    for (const sx of [-w * 0.32, w * 0.32]) {
      beamBetween(group, [x + sx, mount, z - 0.06], [x + sx, y - h * 0.35, z - 0.04], 0.025, std('#e7bd67', { metalness: 0.55, roughness: 0.3 }), 5);
    }
  } else if (posts) {
    const top = y - h / 2 + 0.03;
    for (const sx of [-w * 0.35, w * 0.35]) {
      addMesh(group, new THREE.CylinderGeometry(0.032, 0.05, top, 6), white, x + sx, top / 2, z - 0.06, true);
      addMesh(group, new THREE.SphereGeometry(0.06, 8, 6), std('#f5c86b', { roughness: 0.35, metalness: 0.35 }), x + sx, top + 0.03, z - 0.06);
    }
  }
  return sign;
}

function addLampPost(group, atmo, x, z, { height = 2.1, color = '#ffe3a2', glow = 2.2, base = 0.6 } = {}) {
  const white = std('#fbfffa', { roughness: 0.42 });
  addMesh(group, new THREE.CylinderGeometry(0.04, 0.065, height, 8), white, x, height / 2, z, true);
  const arm = addMesh(group, new THREE.CylinderGeometry(0.028, 0.028, 0.48, 6), white, x + 0.17, height - 0.04, z);
  arm.rotation.z = Math.PI / 2;
  addMesh(group, new THREE.SphereGeometry(0.13, 10, 8), basic(color, { toneMapped: false }), x + 0.4, height - 0.18, z);
  addMesh(group, new THREE.ConeGeometry(0.17, 0.13, 8), std('#e7bd67', { roughness: 0.35, metalness: 0.45 }), x + 0.4, height - 0.02, z);
  atmo.addGlowSprite(group, x + 0.4, height - 0.18, z, { scale: glow, color, base });
  return { x: x + 0.4, y: height - 0.18, z };
}

function simpleTree(parent, x, z, opts = {}) {
  const {
    height = 3.3, r = 1.5, leaf = ['#f2b9b0', '#ffd3c4', '#88d39a'], trunk = '#b68a61', seed = 1,
  } = opts;
  const rng = seeded(seed * 7919 + 17);
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  parent.add(g);
  const trunkMat = std(trunk, { roughness: 0.86 });
  const t = addMesh(g, new THREE.CylinderGeometry(0.13, 0.23, height * 0.62, 7), trunkMat, 0, height * 0.31, 0, true);
  t.rotation.z = (rng() - 0.5) * 0.12;
  const mats = leaf.map((c) => std(c, { roughness: 0.88, flatShading: true }));
  const geo = new THREE.IcosahedronGeometry(1, 1);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + rng() * 0.5;
    const rad = i === 0 ? 0 : r * (0.36 + rng() * 0.36);
    const b = addMesh(g, geo, mats[i % mats.length], Math.cos(a) * rad, height * 0.68 + rng() * r * 0.75 + (i === 0 ? r * 0.42 : 0), Math.sin(a) * rad, true);
    const s = r * (i === 0 ? 0.62 : 0.32 + rng() * 0.24);
    b.scale.set(s, s * (0.68 + rng() * 0.25), s);
    b.rotation.set(rng(), rng() * 2, rng());
  }
  return g;
}

// ── 缄默机：三只小小的、被限位器管着的机器 ────────────────────────────────
function buildRobotYan(scale = 1) {
  const g = new THREE.Group();
  const shell = std('#4f9f8c', { roughness: 0.45, metalness: 0.18 });
  const shellLight = std('#8dd7b6', { roughness: 0.5 });
  const brass = std('#e4b85f', { roughness: 0.35, metalness: 0.6 });
  const dark = std('#274e4b', { roughness: 0.6 });
  const belly = addMesh(g, new THREE.CylinderGeometry(0.34, 0.38, 0.12, 14), shellLight, 0, 0.16, 0);
  const dome = addMesh(g, new THREE.SphereGeometry(0.4, 16, 10, 0, TAU, 0, Math.PI / 2), shell, 0, 0.2, 0, true);
  dome.scale.set(1.0, 0.72, 1.15);
  // 龟壳上的书
  for (let i = 0; i < 3; i++) {
    const b = addMesh(g, new THREE.BoxGeometry(0.36 - i * 0.03, 0.07, 0.27), std(['#f7e5ba', '#ffc3a6', '#b9e7d2'][i], { roughness: 0.8 }), 0, 0.52 + i * 0.072, -0.02, true);
    b.rotation.y = (i - 1) * 0.12;
    addMesh(g, new THREE.BoxGeometry(0.05, 0.076, 0.275), std('#e7bd67', { roughness: 0.5 }), 0.12, 0.52 + i * 0.072, -0.02);
  }
  const head = addMesh(g, new THREE.SphereGeometry(0.18, 12, 9), shellLight, 0, 0.33, 0.47, true);
  head.scale.set(1, 0.85, 1.1);
  for (const sx of [-0.08, 0.08]) addMesh(g, new THREE.SphereGeometry(0.032, 7, 6), dark, sx, 0.37, 0.63);
  addMesh(g, new THREE.CylinderGeometry(0.006, 0.006, 0.22, 5), brass, 0, 0.58, 0.38).rotation.x = 0.4;
  const beacon = addMesh(g, new THREE.SphereGeometry(0.055, 8, 6), basic('#a9fff4', { toneMapped: false }), 0, 0.71, 0.46);
  for (const [sx, sz] of [[-0.24, -0.22], [0.24, -0.22], [-0.24, 0.3], [0.24, 0.3]]) {
    const wheel = addMesh(g, new THREE.CylinderGeometry(0.09, 0.09, 0.08, 10), brass, sx, 0.1, sz);
    wheel.rotation.z = Math.PI / 2;
  }
  g.scale.setScalar(scale);
  g.userData = { beacon, head };
  return g;
}

function buildRobotYe(scale = 1) {
  const g = new THREE.Group();
  const body = addMesh(g, new THREE.CapsuleGeometry(0.095, 0.2, 4, 10), std('#f7edcf', { roughness: 0.5 }), 0, 0.55, 0);
  body.rotation.x = 0.25;
  addMesh(g, new THREE.SphereGeometry(0.085, 10, 8), std('#e4b85f', { roughness: 0.45 }), 0, 0.75, 0.06);
  const wingMat = phong('#fff1c4', { transparent: true, opacity: 0.8, side: THREE.DoubleSide, shininess: 55, emissive: new THREE.Color('#f6cb75'), emissiveIntensity: 0.25 });
  const wings = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(0.05 * side, 0.63, 0.0);
    const shape = new THREE.Shape();
    shape.moveTo(0, 0); shape.quadraticCurveTo(0.35, 0.28, 0.58, 0.12); shape.quadraticCurveTo(0.42, -0.14, 0.14, -0.18); shape.closePath();
    const wm = addMesh(pivot, new THREE.ShapeGeometry(shape, 8), wingMat, 0, 0, 0);
    if (side < 0) wm.scale.x = -1;
    wm.rotation.x = -0.35;
    pivot.rotation.z = 0.32 * side;
    g.add(pivot); wings.push(pivot);
  }
  for (const sx of [-0.04, 0.04]) {
    const ant = addMesh(g, new THREE.CylinderGeometry(0.006, 0.006, 0.24, 5), std('#d2a56a'), sx, 0.87, 0.05);
    ant.rotation.z = sx * 4;
  }
  addMesh(g, new THREE.SphereGeometry(0.036, 8, 6), basic('#ffd57a', { toneMapped: false }), 0, 0.56, 0.13);
  g.scale.setScalar(scale);
  g.userData = { wings };
  return g;
}

function buildRobotTing(scale = 1) {
  const g = new THREE.Group();
  addMesh(g, new THREE.CylinderGeometry(0.22, 0.3, 0.16, 12), std('#e4b85f', { roughness: 0.35, metalness: 0.55 }), 0, 0.08, 0);
  addMesh(g, new THREE.CylinderGeometry(0.085, 0.11, 0.5, 10), std('#325b66', { roughness: 0.45, metalness: 0.3 }), 0, 0.42, 0);
  const ear = addMesh(g, new THREE.SphereGeometry(0.36, 18, 12), std('#f6f0d8', { roughness: 0.35, metalness: 0.05 }), 0, 0.9, 0, true);
  ear.scale.set(0.88, 1.02, 0.6);
  const curl = addMesh(g, new THREE.TorusGeometry(0.2, 0.075, 8, 22, Math.PI * 1.45), std('#5a9cbd', { roughness: 0.35, metalness: 0.18 }), 0.03, 0.92, 0.16);
  curl.rotation.z = 0.6;
  const inner = addMesh(g, new THREE.SphereGeometry(0.16, 12, 9), std('#ffd9af', { roughness: 0.55 }), -0.04, 0.9, 0.21);
  inner.scale.set(0.75, 1.0, 0.45);
  const eye = addMesh(g, new THREE.SphereGeometry(0.045, 8, 6), basic('#b9fff5', { toneMapped: false }), 0.11, 1.02, 0.28);
  addMesh(g, new THREE.SphereGeometry(0.07, 8, 6), basic('#e4b85f', { toneMapped: false }), 0, 1.31, 0);
  atmoRing(g);
  g.scale.setScalar(scale);
  g.userData = { eye };
  return g;
  function atmoRing(parent) {
    const ring = addMesh(parent, new THREE.TorusGeometry(0.25, 0.025, 5, 18), std('#e4b85f', { roughness: 0.3, metalness: 0.65 }), 0, 1.16, 1.0);
    ring.visible = false;
  }
}

function addRobotPads(group, atmo) {
  // 三个充电位在缄默库前
  const pads = [['yan', -1.45, 1.9, '#a7f8ee'], ['ye', 0, 2.15, '#ffd88b'], ['ting', 1.45, 1.9, '#9edbff']];
  const robots = {};
  for (const [id, x, z, color] of pads) {
    addMesh(group, new THREE.CylinderGeometry(0.46, 0.52, 0.1, 16), std('#d8ebe3', { roughness: 0.5 }), x, 0.08, z);
    const ring = addMesh(group, new THREE.TorusGeometry(0.48, 0.035, 6, 20), std('#54bdb3', { roughness: 0.5 }), x, 0.135, z);
    ring.rotation.x = Math.PI / 2;
    atmo.addGlowSprite(group, x, 0.7, z, { scale: 1.8, color, base: 0.35, cool: true });
    let r;
    if (id === 'yan') r = buildRobotYan(1.0);
    else if (id === 'ye') r = buildRobotYe(1.0);
    else r = buildRobotTing(1.0);
    r.position.set(x, 0.16, z);
    r.rotation.y = id === 'yan' ? 0.45 : id === 'ye' ? -0.35 : 0;
    group.add(r);
    robots[id] = r;
  }
  return robots;
}

// ── 潮心馆 ──────────────────────────────────────────────────────────────────
function buildHeart(atmo, anims) {
  const g = new THREE.Group();
  g.name = 'window-heart';
  const loc = LOCATIONS[0];
  g.position.set(loc.x, 0, loc.z);

  const stone = std('#f2e9d0', { roughness: 0.88 });
  const stoneLight = std('#fff8e8', { roughness: 0.78 });
  const white = std('#fbfffa', { roughness: 0.32, metalness: 0.06 });
  const teal = std('#55bcb2', { roughness: 0.48, metalness: 0.08 });
  const gold = std('#e9bd67', { roughness: 0.32, metalness: 0.58 });
  const bark = std('#eadcc4', { roughness: 0.86 });
  const barkDark = std('#d8c4a8', { roughness: 0.9 });

  // 台阶与基座
  addMesh(g, new THREE.CylinderGeometry(4.55, 4.74, 0.14, 64), stone, 0, 0.08, 0).receiveShadow = true;
  addMesh(g, new THREE.CylinderGeometry(4.18, 4.3, 0.26, 64), stoneLight, 0, 0.265, 0).receiveShadow = true;
  for (const [r, tube, hex, yy] of [[4.13, 0.055, '#e8c06c', 0.405], [4.6, 0.07, '#74c9c0', 0.17], [3.0, 0.06, '#f5cf86', 0.408], [1.95, 0.07, '#71c9c0', 0.408]]) {
    const ring = addMesh(g, new THREE.TorusGeometry(r, tube, 7, 72), std(hex, { roughness: 0.42, metalness: hex.startsWith('#e') ? 0.4 : 0.1 }), 0, yy, 0);
    ring.rotation.x = Math.PI / 2;
  }
  // 通往穹顶的四级小台阶（朝南）
  for (let i = 0; i < 4; i++) {
    const w = 2.6 - i * 0.3;
    addMesh(g, new THREE.BoxGeometry(w, 0.1, 0.42), stoneLight, 0, 0.045 + i * 0.07, 4.85 - i * 0.34).receiveShadow = true;
  }

  // 玻璃穹顶
  const glassMat = phong('#c5fbff', { transparent: true, opacity: 0.23, shininess: 140, specular: 0xffffff, side: THREE.DoubleSide, depthWrite: false });
  const dome = addMesh(g, new THREE.SphereGeometry(3.5, 44, 26, 0, TAU, 0, Math.PI / 2), glassMat, 0, 0.4, 0);
  dome.renderOrder = 2;
  // 穹顶肋
  for (let k = 0; k < 8; k++) {
    const rib = addMesh(g, new THREE.TorusGeometry(3.5, 0.052, 7, 34, Math.PI), white, 0, 0.4, 0, true);
    rib.rotation.y = k * Math.PI / 8;
  }
  for (const [yy, rr] of [[1.42, 3.34], [2.2, 3.1], [2.98, 2.45]]) {
    const ring = addMesh(g, new THREE.TorusGeometry(rr, 0.04, 6, 44), white, 0, yy, 0);
    ring.rotation.x = Math.PI / 2;
  }
  // 穹顶尖饰
  addMesh(g, new THREE.SphereGeometry(0.24, 12, 10), gold, 0, 4.03, 0);
  addMesh(g, new THREE.ConeGeometry(0.12, 0.45, 8), white, 0, 4.3, 0);
  atmo.addGlowSprite(g, 0, 4.05, 0, { scale: 3.2, color: '#eaffff', base: 0.45, cool: true });

  // 南门：两根细柱、过梁与门楣
  for (const sx of [-1.0, 1.0]) {
    addMesh(g, new THREE.CylinderGeometry(0.09, 0.115, 2.0, 10), white, sx, 1.42, 3.43, true);
    addMesh(g, new THREE.SphereGeometry(0.12, 10, 8), gold, sx, 2.45, 3.43);
    atmo.addGlowSprite(g, sx * 0.86, 2.16, 3.58, { scale: 1.8, color: '#ffe2a0', base: 0.55 });
    addMesh(g, new THREE.SphereGeometry(0.1, 9, 7), basic('#ffe6ae', { toneMapped: false }), sx * 0.86, 2.16, 3.58);
  }
  const lintel = addMesh(g, new THREE.CylinderGeometry(0.075, 0.075, 2.32, 9), white, 0, 2.47, 3.43);
  lintel.rotation.z = Math.PI / 2;
  addSign(g, '万卷馆', 'THE MYRIAD LIBRARY', '卷', { y: 2.98, z: 3.72, w: 2.65, h: 0.78, posts: false, mount: 2.48 });

  // 潮眼池：树根下的水面与三圈光纹
  const pool = addMesh(g, new THREE.CylinderGeometry(2.3, 2.36, 0.08, 40), phong('#4ed4cc', { transparent: true, opacity: 0.78, shininess: 110, specular: 0xffffff }), 0, 0.43, 0);
  pool.renderOrder = 1;
  for (const [r, c] of [[1.95, '#bcfff5'], [1.35, '#92ffe9'], [0.72, '#dbfff7']]) {
    const ring = addMesh(g, new THREE.TorusGeometry(r, 0.025, 5, 36), basic(c, { transparent: true, opacity: 0.55, toneMapped: false }), 0, 0.48, 0);
    ring.rotation.x = Math.PI / 2;
  }

  // 潮心树：主干、浮根与枝
  const trunkCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.46, 0), new THREE.Vector3(0.15, 2.1, 0.05), new THREE.Vector3(-0.22, 4.2, -0.08),
    new THREE.Vector3(0.18, 6.4, 0.04), new THREE.Vector3(0.0, 8.4, 0),
  ]);
  const trunk = addMesh(g, new THREE.TubeGeometry(trunkCurve, 26, 0.58, 9), bark, 0, 0, 0, true);
  // 树液光脉
  const sapCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.16, 0.6, 0.52), new THREE.Vector3(0.32, 2.4, 0.45), new THREE.Vector3(0.0, 4.4, 0.54),
    new THREE.Vector3(0.35, 6.5, 0.38), new THREE.Vector3(0.22, 8.0, 0.28),
  ]);
  addMesh(g, new THREE.TubeGeometry(sapCurve, 20, 0.035, 5), basic('#aaffee', { transparent: true, opacity: 0.68, toneMapped: false })).renderOrder = 2;
  // 树根
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + 0.25;
    const rEnd = 2.5 + (i % 3) * 0.35;
    const c = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.58, 0), new THREE.Vector3(Math.cos(a) * 0.95, 0.55, Math.sin(a) * 0.95),
      new THREE.Vector3(Math.cos(a + 0.16) * 1.75, 0.5, Math.sin(a + 0.16) * 1.75),
      new THREE.Vector3(Math.cos(a + 0.05) * rEnd, 0.46, Math.sin(a + 0.05) * rEnd),
    ]);
    addMesh(g, new THREE.TubeGeometry(c, 14, 0.19, 7), barkDark, 0, 0, 0, true);
    const tip = addMesh(g, new THREE.SphereGeometry(0.12, 8, 6), basic('#b9fff1', { toneMapped: false }), Math.cos(a + 0.05) * rEnd, 0.5, Math.sin(a + 0.05) * rEnd);
    atmo.addGlowSprite(g, Math.cos(a + 0.05) * rEnd, 0.62, Math.sin(a + 0.05) * rEnd, { scale: 1.1, color: '#c4fff5', base: 0.3, cool: true });
  }
  // 枝
  for (const [side, ang, yy] of [[1, 0.3, 1.0], [-1, 0.6, 1.0], [1, -0.8, 0.76], [-1, -0.5, 0.85]]) {
    const c = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 5.6, 0), new THREE.Vector3(side * 1.0, 6.8, ang * 0.7),
      new THREE.Vector3(side * 2.4, 8.2, ang * 1.6), new THREE.Vector3(side * 3.4 * yy, 8.8, ang * 2.3),
    ]);
    addMesh(g, new THREE.TubeGeometry(c, 12, 0.23, 6), bark, 0, 0, 0, true);
  }

  // 树冠：一团团厚实而透亮的绿
  const sway = new THREE.Group();
  sway.position.set(0, 8.2, 0);
  g.add(sway);
  anims.sway.push({ obj: sway, axis: 'z', base: 0, amp: 0.012, speed: 0.62, phase: 0.4 });
  anims.sway.push({ obj: sway, axis: 'x', base: 0, amp: 0.008, speed: 0.47, phase: 1.1 });
  const canopyGeo = new THREE.IcosahedronGeometry(1, 2);
  const leafMats = {
    deep: std('#23886a', { roughness: 0.88, flatShading: true }),
    mid: std('#3cae79', { roughness: 0.86, flatShading: true }),
    bright: std('#65c982', { roughness: 0.84, flatShading: true }),
    lime: std('#9ade87', { roughness: 0.86, flatShading: true }),
    aqua: std('#45b497', { roughness: 0.82, flatShading: true }),
    sun: std('#c8e694', { roughness: 0.86, flatShading: true, emissive: new THREE.Color('#5a8a3a'), emissiveIntensity: 0.08 }),
  };
  const blobs = [
    [0, 2.7, 0, 3.0, 'mid'], [-2.7, 2.0, 0.7, 2.2, 'deep'], [2.6, 2.3, 0.4, 2.35, 'bright'],
    [0.8, 1.5, -2.1, 2.05, 'aqua'], [-1.3, 1.05, 2.15, 1.8, 'bright'], [3.05, 1.05, -1.2, 1.65, 'lime'],
    [-3.25, 0.85, -1.0, 1.55, 'mid'], [0.4, 3.85, -0.35, 1.95, 'lime'], [-1.95, 3.15, -1.4, 1.45, 'bright'],
    [2.2, 3.2, 1.1, 1.55, 'mid'], [0.25, 0.75, 2.6, 1.5, 'aqua'], [-0.8, 2.05, -2.85, 1.65, 'deep'],
    [1.9, 0.9, 2.75, 1.42, 'sun'], [-2.6, 2.65, 1.8, 1.35, 'lime'],
  ];
  for (const [x, y, z, s, k] of blobs) {
    const m = addMesh(sway, canopyGeo, leafMats[k], x, y, z, true);
    const ss = s * 0.84; // v1.7.1：潮心树冠收一点，让望潮台 / 潮心馆的轮廓透出来
    m.scale.set(ss, ss * (0.62 + (k === 'sun' ? 0.08 : 0.05)), ss);
    m.rotation.set((x + z) * 0.12, y * 0.7, x * 0.2);
  }
  // 叶尖高光与花
  const glintGeo = new THREE.IcosahedronGeometry(1, 1);
  const glints = [[-2.5, 3.25, 1.7, 0.6, '#d5f1a4'], [1.7, 3.9, 1.8, 0.5, '#f4dfa0'], [3.3, 2.2, 0.8, 0.54, '#c3f0b2'], [-1.2, 4.25, 0.4, 0.5, '#f4e3a3'], [2.2, 1.6, 2.7, 0.43, '#ffd5c5']];
  for (const [x, y, z, s, c] of glints) {
    const m = addMesh(sway, glintGeo, std(c, { roughness: 0.85, flatShading: true }), x, y, z, false);
    m.scale.setScalar(s);
    m.rotation.set(x, y, z);
  }
  // 垂下的光果（页灯）
  const podColors = ['#fff0b0', '#bafff1', '#ffd5aa', '#fff4c4', '#c4fff8'];
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * TAU + 0.4;
    const rad = 2.6 + (i % 3) * 0.7;
    const px = Math.cos(a) * rad, pz = Math.sin(a) * rad;
    const py = 7.7 + (i % 4) * 0.45;
    const col = podColors[i % podColors.length];
    addMesh(g, new THREE.SphereGeometry(0.1 + (i % 2) * 0.035, 10, 8), basic(col, { toneMapped: false }), px, py, pz);
    atmo.addGlowSprite(g, px, py, pz, { scale: 1.5 + (i % 3) * 0.3, color: col, base: 0.45, cool: i % 2 === 1 });
    beamBetween(g, [px, py + 2.2, pz], [px, py + 0.08, pz], 0.008, std('#8eaa76'), 4);
  }
  // 树下的浮游光珠（三股潮眼的具象）
  const orbs = [];
  const orbCols = ['#b8fff0', '#ffe9a8', '#ffc2ad'];
  for (let i = 0; i < 3; i++) {
    const o = new THREE.Group();
    const ball = addMesh(o, new THREE.SphereGeometry(0.16, 12, 10), basic(orbCols[i], { toneMapped: false }), 0, 0, 0);
    atmo.addGlowSprite(o, 0, 0, 0, { scale: 1.9, color: orbCols[i], base: 0.7, cool: i === 0 });
    g.add(o); orbs.push(o);
  }
  anims.orbs = orbs;

  // 檐下暖灯与小灯串
  atmo.addPointLight(g, 0, 2.0, 0.2, { color: '#ffe0a2', intensity: 5.5, distance: 13, base: 1 });
  atmo.addGlowSprite(g, 0, 2.0, 1.0, { scale: 5.4, color: '#ffe4a8', base: 0.3 });
  return { group: g, orbs, leafMats };
}

// ── 育才院 ──────────────────────────────────────────────────────────────────
function buildAcademy(atmo, anims) {
  const g = new THREE.Group();
  g.name = 'window-academy';
  const loc = LOCATIONS[1];
  g.position.set(loc.x, 0, loc.z);
  const white = std('#fbfffa', { roughness: 0.4 });
  const gold = std('#e9bd67', { roughness: 0.34, metalness: 0.5 });
  const teal = std('#53bdb3', { roughness: 0.5 });
  const cream = std('#fff1d1', { roughness: 0.86 });
  const coral = std('#ef9c82', { roughness: 0.76 });
  const ink = std('#1d5c5d', { roughness: 0.6 });

  addMesh(g, new THREE.CylinderGeometry(2.95, 3.1, 0.12, 48), cream, 0, 0.06, 0).receiveShadow = true;
  for (const [r, c, yy] of [[2.78, '#f0cc82', 0.13], [2.5, '#6fd0c5', 0.14], [1.2, '#eec480', 0.135]]) {
    const ring = addMesh(g, new THREE.TorusGeometry(r, 0.045, 6, 48), std(c, { roughness: 0.52, metalness: c === '#6fd0c5' ? 0.1 : 0.3 }), 0, yy, 0);
    ring.rotation.x = Math.PI / 2;
  }
  // 六根圆润的白柱
  for (let k = 0; k < 6; k++) {
    const a = k * TAU / 6 + 0.12;
    const px = Math.cos(a) * 2.2, pz = Math.sin(a) * 2.2;
    addMesh(g, new THREE.CylinderGeometry(0.055, 0.08, 2.45, 8), white, px, 1.25, pz, true);
    addMesh(g, new THREE.SphereGeometry(0.085, 8, 6), gold, px, 2.48, pz);
  }
  // 顶环与透光花瓣顶
  const topRing = addMesh(g, new THREE.TorusGeometry(2.3, 0.085, 8, 44), white, 0, 2.53, 0);
  topRing.rotation.x = Math.PI / 2;
  const roofMat = phong('#c6f9f1', { transparent: true, opacity: 0.62, side: THREE.DoubleSide, shininess: 105, specular: 0xffffff });
  const roof = addMesh(g, new THREE.ConeGeometry(3.12, 0.96, 12, 1, true), roofMat, 0, 3.01, 0, true);
  roof.renderOrder = 2;
  for (let k = 0; k < 6; k++) {
    const a = k * TAU / 6;
    beamBetween(g, [0, 3.5, 0], [Math.cos(a) * 3.1, 2.54, Math.sin(a) * 3.1], 0.028, white, 6);
  }
  const roofRim = addMesh(g, new THREE.TorusGeometry(3.12, 0.055, 7, 44), white, 0, 2.54, 0);
  roofRim.rotation.x = Math.PI / 2;
  addMesh(g, new THREE.SphereGeometry(0.17, 10, 8), gold, 0, 3.55, 0);
  atmo.addGlowSprite(g, 0, 3.56, 0, { scale: 2.4, color: '#eaffff', base: 0.3, cool: true });
  // 檐下灯与三面小旗
  const flagCols = ['#f29c82', '#76d8cb', '#f3cb79'];
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * TAU + 1.05;
    const px = Math.cos(a) * 2.55, pz = Math.sin(a) * 2.55;
    const flag = addMesh(g, new THREE.PlaneGeometry(0.36, 0.5, 1, 2), std(flagCols[k], { roughness: 0.8, side: THREE.DoubleSide }), px, 2.05, pz);
    flag.rotation.y = -a + Math.PI / 2;
    anims.sway.push({ obj: flag, axis: 'z', base: 0, amp: 0.1, speed: 1.7 + k * 0.2, phase: k * 1.7 });
    addMesh(g, new THREE.SphereGeometry(0.1, 8, 6), basic('#ffe7b1', { toneMapped: false }), px * 0.82, 2.32, pz * 0.82);
    atmo.addGlowSprite(g, px * 0.82, 2.32, pz * 0.82, { scale: 1.7, color: '#ffe4a9', base: 0.5 });
  }
  // 圆桌、书与三张小凳
  addMesh(g, new THREE.CylinderGeometry(0.72, 0.76, 0.1, 20), std('#f4e8cd', { roughness: 0.74 }), 0, 0.83, 0, true);
  addMesh(g, new THREE.CylinderGeometry(0.13, 0.24, 0.72, 10), std('#c69a68', { roughness: 0.8 }), 0, 0.42, 0);
  for (let k = 0; k < 3; k++) {
    const a = k * TAU / 3 + 0.5;
    const sx = Math.cos(a) * 1.22, sz = Math.sin(a) * 1.22;
    addMesh(g, new THREE.CylinderGeometry(0.28, 0.32, 0.34, 12), k === 0 ? coral : k === 1 ? teal : std('#f0c878', { roughness: 0.7 }), sx, 0.18, sz);
    addMesh(g, new THREE.CylinderGeometry(0.29, 0.29, 0.075, 14), std('#fff7e2', { roughness: 0.8 }), sx, 0.38, sz);
  }
  const bookCols = ['#ef9b80', '#f4d37a', '#70c7ba', '#b6a1d6', '#f8f1df'];
  for (let i = 0; i < 4; i++) {
    const b = addMesh(g, new THREE.BoxGeometry(0.44, 0.065, 0.32), std(bookCols[i], { roughness: 0.78 }), -0.22 + i * 0.02, 0.93 + i * 0.068, -0.08 + i * 0.02, true);
    b.rotation.y = 0.25 - i * 0.2;
  }
  const openBook = addMesh(g, new THREE.BoxGeometry(0.62, 0.035, 0.42), std('#fffdf1', { roughness: 0.8 }), 0.29, 0.91, 0.2);
  openBook.rotation.y = -0.3;
  const pageLine = addMesh(g, new THREE.BoxGeometry(0.018, 0.012, 0.36), ink, 0.29, 0.94, 0.2);
  pageLine.rotation.y = -0.3;
  addMesh(g, new THREE.CylinderGeometry(0.16, 0.2, 0.22, 12), std('#d6b184', { roughness: 0.72 }), -0.45, 1.0, 0.35).rotation.z = 0.15;
  // 左侧一块小黑板
  const board = new THREE.Group();
  board.position.set(-1.75, 0, 0.35); board.rotation.y = 0.55;
  addMesh(board, new THREE.BoxGeometry(1.05, 0.7, 0.07), std('#285f59', { roughness: 0.76 }), 0, 1.2, 0);
  addMesh(board, new THREE.BoxGeometry(1.13, 0.78, 0.05), std('#d6ad6c', { roughness: 0.6 }), 0, 1.2, -0.02);
  for (const sx of [-0.4, 0.4]) addMesh(board, new THREE.CylinderGeometry(0.04, 0.05, 1.0, 6), std('#d6ad6c'), sx, 0.5, 0);
  g.add(board);
  // 地上的书包
  const bag = addMesh(g, new THREE.CapsuleGeometry(0.16, 0.16, 4, 8), std('#e78d72', { roughness: 0.82 }), 1.6, 0.25, 1.25, true);
  bag.rotation.z = 0.3;
  // 风铃与灯
  atmo.addPointLight(g, 0, 2.1, 0, { color: '#ffe1aa', intensity: 3.0, distance: 10, base: 1 });
  addLampPost(g, atmo, 2.55, 1.75, { height: 1.95 });
  addSign(g, '育才院', 'HOUSE OF CULTIVATION', '育', { y: 2.58, z: 3.02, w: 2.55, h: 0.74 });
  // 院外一棵开花的树
  simpleTree(g, -3.35, 0.9, { height: 4.2, r: 1.65, leaf: ['#f2b6ac', '#ffd4c2', '#8bd098', '#ffc7b6'], seed: 3 });
  return { group: g };
}

// ── 织卷坊 ──────────────────────────────────────────────────────────────────
function buildAtelier(atmo, anims) {
  const g = new THREE.Group();
  g.name = 'window-atelier';
  const loc = LOCATIONS[2];
  g.position.set(loc.x, 0, loc.z);
  const white = std('#fbfffa', { roughness: 0.38 });
  const gold = std('#e9bd67', { roughness: 0.34, metalness: 0.5 });
  const teal = std('#56bdb3', { roughness: 0.48 });
  const wood = std('#c59664', { roughness: 0.78 });
  const woodDark = std('#8c6547', { roughness: 0.82 });
  const cream = std('#fff2d6', { roughness: 0.85 });

  addMesh(g, new THREE.CylinderGeometry(2.95, 3.1, 0.12, 44), cream, 0, 0.06, 0).receiveShadow = true;
  const baseRim = addMesh(g, new THREE.TorusGeometry(2.86, 0.055, 6, 44), teal, 0, 0.135, 0);
  baseRim.rotation.x = Math.PI / 2;
  // 四柱
  for (const [sx, sz] of [[-1.82, -1.22], [1.82, -1.22], [-1.82, 1.22], [1.82, 1.22]]) {
    addMesh(g, new THREE.CylinderGeometry(0.065, 0.085, 2.34, 8), white, sx, 1.2, sz, true);
  }
  // 拱顶：半圆桶形遮棚，奶油与浅青条纹
  const stripeTex = makeTex(256, 64, (c, w, h) => {
    for (let i = 0; i < 12; i++) {
      c.fillStyle = i % 2 ? '#c7f4ec' : '#fff2d9';
      c.fillRect((i / 12) * w, 0, w / 12 + 1, h);
    }
    c.fillStyle = 'rgba(255,255,255,0.35)'; c.fillRect(0, 0, w, 8);
  });
  stripeTex.wrapS = stripeTex.wrapT = THREE.RepeatWrapping;
  const roofMat = phong('#ffffff', { map: stripeTex, transparent: true, opacity: 0.95, side: THREE.DoubleSide, shininess: 38 });
  const roof = addMesh(g, new THREE.CylinderGeometry(1.98, 1.98, 4.22, 24, 1, true, 0, Math.PI), roofMat, 0, 2.32, 0, true);
  roof.rotation.z = Math.PI / 2;
  roof.renderOrder = 2;
  // 拱肋
  for (const xx of [-2.11, -0.7, 0.7, 2.11]) {
    const arch = addMesh(g, new THREE.TorusGeometry(1.98, 0.052, 6, 28, Math.PI), white, xx, 2.32, 0);
    arch.rotation.y = Math.PI / 2;
  }
  addMesh(g, new THREE.CylinderGeometry(0.055, 0.055, 4.3, 8), white, 0, 4.28, 0).rotation.z = Math.PI / 2;
  // 山墙小饰与旗
  for (const xx of [-2.12, 2.12]) {
    const disc = addMesh(g, new THREE.CircleGeometry(0.22, 16), std('#f6d38c', { roughness: 0.5 }), xx * 1.004, 3.02, 0);
    disc.rotation.y = xx > 0 ? Math.PI / 2 : -Math.PI / 2;
  }
  // 晾纸架（左右各一）
  const sheetCols = ['#fff8e5', '#d8faf3', '#ffe6d2', '#fff1c7', '#e7f7ef', '#ffd9c7'];
  const sheetMats = sheetCols.map((c) => std(c, { roughness: 0.86, side: THREE.DoubleSide, emissive: new THREE.Color(c).multiplyScalar(0.06) }));
  let sheetI = 0;
  for (const side of [-1, 1]) {
    const rx = side * 2.18, rz = 0.05;
    const rack = new THREE.Group();
    rack.position.set(rx, 0, rz);
    g.add(rack);
    for (const sz of [-0.62, 0.62]) addMesh(rack, new THREE.CylinderGeometry(0.035, 0.045, 1.9, 6), wood, 0, 0.95, sz);
    for (const yy of [1.62, 1.2]) {
      const bar = addMesh(rack, new THREE.CylinderGeometry(0.028, 0.028, 1.5, 6), woodDark, 0, yy, 0);
      bar.rotation.x = Math.PI / 2;
    }
    for (let k = 0; k < 3; k++) {
      const zz = -0.44 + k * 0.44;
      const sheet = addMesh(rack, new THREE.PlaneGeometry(0.4, 0.62, 1, 3), sheetMats[sheetI++ % sheetMats.length], 0.03 * side, 1.28, zz);
      sheet.rotation.y = side * -0.25;
      anims.sway.push({ obj: sheet, axis: 'x', base: -0.04, amp: 0.07, speed: 1.2 + k * 0.25, phase: k + (side > 0 ? 0.6 : 0) });
    }
  }
  // 织卷长桌与书册
  addMesh(g, new THREE.BoxGeometry(1.9, 0.12, 0.86), std('#f5e8cb', { roughness: 0.75 }), 0, 0.86, 0.2, true);
  for (const [sx, sz] of [[-0.78, -0.15], [0.78, -0.15], [-0.78, 0.55], [0.78, 0.55]]) addMesh(g, new THREE.CylinderGeometry(0.055, 0.07, 0.8, 6), woodDark, sx, 0.42, sz + 0.2);
  // 摊开的书、纸叠、墨水瓶与线轴
  const ob = addMesh(g, new THREE.BoxGeometry(0.7, 0.04, 0.48), std('#fffdf2', { roughness: 0.7 }), -0.25, 0.94, 0.25, true);
  ob.rotation.y = 0.18;
  addMesh(g, new THREE.BoxGeometry(0.035, 0.045, 0.46), std('#e38d77', { roughness: 0.7 }), -0.25, 0.955, 0.25).rotation.y = 0.18;
  for (let i = 0; i < 5; i++) {
    const p = addMesh(g, new THREE.BoxGeometry(0.55, 0.035, 0.4), sheetMats[i % sheetMats.length], 0.6, 0.93 + i * 0.037, 0.1, true);
    p.rotation.y = 0.12 * (i - 2);
  }
  const inkPot = addMesh(g, new THREE.CylinderGeometry(0.1, 0.13, 0.19, 10), std('#234f5e', { roughness: 0.4 }), 0.15, 1.0, 0.45);
  addMesh(g, new THREE.CylinderGeometry(0.012, 0.02, 0.3, 5), std('#f0d7a0'), 0.16, 1.2, 0.46).rotation.z = 0.35;
  for (let i = 0; i < 3; i++) {
    const spool = addMesh(g, new THREE.CylinderGeometry(0.075, 0.075, 0.19, 10), std(['#f0a087', '#7dd3c8', '#f1cf7e'][i], { roughness: 0.6 }), -0.65 + i * 0.16, 1.03, 0.38);
    addMesh(g, new THREE.CylinderGeometry(0.035, 0.035, 0.22, 8), woodDark, -0.65 + i * 0.16, 1.03, 0.38);
    spool.visible = true;
  }
  // 大卷轴筐与竖着的纸卷
  const basket = addMesh(g, new THREE.CylinderGeometry(0.5, 0.42, 0.55, 14), std('#d8ac6f', { roughness: 0.85 }), -1.25, 0.32, 1.35, true);
  for (let i = 0; i < 6; i++) {
    const roll = addMesh(g, new THREE.CylinderGeometry(0.085, 0.09, 0.9 + (i % 3) * 0.2, 9), i % 2 ? std('#fff5db', { roughness: 0.8 }) : std('#bfeee4', { roughness: 0.8 }), -1.45 + (i % 3) * 0.2, 0.84 + (i % 2) * 0.1, 1.32 + Math.floor(i / 3) * 0.15, true);
    roll.rotation.z = (i - 2) * 0.1;
  }
  // 挂起来的风干纸页与暖灯
  for (let i = 0; i < 5; i++) {
    const px = -1.5 + i * 0.75;
    addMesh(g, new THREE.SphereGeometry(0.095, 8, 6), basic(['#ffe9ad', '#baffef', '#ffd2ae'][i % 3], { toneMapped: false }), px, 2.28, 0.1);
    atmo.addGlowSprite(g, px, 2.28, 0.1, { scale: 1.5, color: ['#ffe4a8', '#c9fff6', '#ffd6b0'][i % 3], base: 0.42, cool: i % 3 === 1 });
  }
  atmo.addPointLight(g, 0, 2.0, 0.2, { color: '#ffe1a8', intensity: 3.4, distance: 11, base: 1 });
  addLampPost(g, atmo, 2.5, -1.45, { height: 1.95 });
  addSign(g, '织卷坊', 'THE BINDERY', '织', { y: 2.56, z: 2.46, w: 2.45, h: 0.72, accent: '#efb06b', seal: '#d39548' });
  // 屋旁一丛大叶植物
  simpleTree(g, 3.15, -0.7, { height: 3.0, r: 1.45, leaf: ['#74c985', '#9de08b', '#3b9f74'], seed: 7 });
  return { group: g };
}

// ── 青芷账房 ────────────────────────────────────────────────────────────────
function buildLedger(atmo, anims) {
  const g = new THREE.Group();
  g.name = 'window-ledger';
  const loc = LOCATIONS[3];
  g.position.set(loc.x, 0, loc.z);
  const white = std('#fbfffa', { roughness: 0.4 });
  const gold = std('#e9bd67', { roughness: 0.32, metalness: 0.58 });
  const teal = std('#57bdb3', { roughness: 0.5 });
  const cream = std('#fff1d3', { roughness: 0.84 });
  const wood = std('#c99a67', { roughness: 0.78 });
  const woodDark = std('#8f6849', { roughness: 0.82 });
  const lilac = std('#b9a6d6', { roughness: 0.7 });

  addMesh(g, new THREE.CylinderGeometry(2.86, 3.02, 0.12, 44), cream, 0, 0.06, 0).receiveShadow = true;
  for (const [r, c, yy] of [[2.7, '#efc87e', 0.13], [2.38, '#73d0c4', 0.14], [1.8, '#d6b8e4', 0.135]]) {
    const ring = addMesh(g, new THREE.TorusGeometry(r, 0.045, 6, 46), std(c, { roughness: 0.52, metalness: '#' === c[0] ? 0 : 0.15 }), 0, yy, 0);
    ring.rotation.x = Math.PI / 2;
  }
  // 五根细柱
  for (let k = 0; k < 5; k++) {
    const a = k * TAU / 5 + 0.3;
    addMesh(g, new THREE.CylinderGeometry(0.055, 0.078, 2.72, 8), white, Math.cos(a) * 2.2, 1.38, Math.sin(a) * 2.2, true);
  }
  const rim = addMesh(g, new THREE.TorusGeometry(2.28, 0.075, 8, 44), white, 0, 2.76, 0);
  rim.rotation.x = Math.PI / 2;
  // 圆伞顶：奶油底 + 珊瑚/青绿扇贝边
  const roof = addMesh(g, new THREE.ConeGeometry(2.98, 0.95, 12, 1, true), std('#fdf1d6', { roughness: 0.8, side: THREE.DoubleSide }), 0, 3.25, 0, true);
  roof.renderOrder = 1;
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * TAU;
    const c = k % 3 === 0 ? '#f09b83' : k % 3 === 1 ? '#fff7e5' : '#7bd4c8';
    const scallop = addMesh(g, new THREE.SphereGeometry(0.2, 10, 8), std(c, { roughness: 0.72 }), Math.cos(a) * 2.98, 2.77, Math.sin(a) * 2.98);
    scallop.scale.set(1, 0.7, 0.45);
    scallop.rotation.y = -a + Math.PI / 2;
  }
  addMesh(g, new THREE.TorusGeometry(2.9, 0.045, 6, 44), gold, 0, 2.79, 0).rotation.x = Math.PI / 2;
  addMesh(g, new THREE.SphereGeometry(0.16, 10, 8), gold, 0, 3.78, 0);
  addMesh(g, new THREE.ConeGeometry(0.09, 0.36, 8), white, 0, 4.0, 0);
  atmo.addGlowSprite(g, 0, 3.83, 0, { scale: 2.2, color: '#eaffff', base: 0.3, cool: true });

  // 账房柜台
  const counter = addMesh(g, new THREE.BoxGeometry(2.2, 0.12, 0.72), std('#f8ead0', { roughness: 0.74 }), 0, 0.94, 0.62, true);
  addMesh(g, new THREE.BoxGeometry(2.08, 0.8, 0.42), std('#8fb4a1', { roughness: 0.76 }), 0, 0.52, 0.58, true);
  for (const xx of [-0.7, 0, 0.7]) {
    addMesh(g, new THREE.BoxGeometry(0.45, 0.05, 0.03), gold, xx, 0.72, 0.8);
    addMesh(g, new THREE.SphereGeometry(0.036, 7, 6), gold, xx + 0.12, 0.72, 0.82);
  }
  addMesh(g, new THREE.BoxGeometry(0.72, 0.2, 0.36), std('#dfcfb0', { roughness: 0.6 }), 0, 1.12, 0.65);
  for (let i = 0; i < 5; i++) addMesh(g, new THREE.BoxGeometry(0.06, 0.05, 0.34), std(['#f1c56f', '#79c8bb', '#ef9a80', '#f8e2ad', '#b6a1d6'][i], { roughness: 0.7 }), -0.26 + i * 0.13, 1.25, 0.65, true);
  // 算盘
  const abacus = new THREE.Group();
  abacus.position.set(-0.62, 1.03, 0.78); abacus.rotation.x = -0.3;
  addMesh(abacus, new THREE.BoxGeometry(0.72, 0.04, 0.4), woodDark, 0, 0, 0);
  for (let i = 0; i < 6; i++) addMesh(abacus, new THREE.SphereGeometry(0.035, 7, 6), i % 2 ? gold : std('#f2f7e7', { roughness: 0.4 }), -0.28 + i * 0.11, 0.075, -0.1 + (i % 2) * 0.1);
  g.add(abacus);
  // 账本与笔
  const ledge = addMesh(g, new THREE.BoxGeometry(0.62, 0.06, 0.44), std('#fff8e7', { roughness: 0.74 }), 0.48, 1.04, 0.7);
  ledge.rotation.z = -0.08;
  addMesh(g, new THREE.BoxGeometry(0.64, 0.015, 0.46), std('#e6c17c', { roughness: 0.6 }), 0.48, 1.08, 0.7).rotation.z = -0.08;
  addMesh(g, new THREE.CylinderGeometry(0.01, 0.018, 0.33, 5), woodDark, 0.95, 1.17, 0.72).rotation.z = -0.55;
  // 贝壳罐
  for (let i = 0; i < 2; i++) {
    const jarMat = phong('#d5fbff', { transparent: true, opacity: 0.42, shininess: 120, side: THREE.DoubleSide });
    addMesh(g, new THREE.CylinderGeometry(0.16, 0.19, 0.3, 12), jarMat, 0.9 - i * 0.34, 1.2, 0.6);
    addMesh(g, new THREE.SphereGeometry(0.17, 10, 7), gold, 0.9 - i * 0.34, 1.18, 0.6).scale.set(1, 0.5, 1);
    addMesh(g, new THREE.CylinderGeometry(0.2, 0.2, 0.045, 12), std('#e9bd67', { roughness: 0.4, metalness: 0.4 }), 0.9 - i * 0.34, 1.37, 0.6);
  }
  // 背后的账册柜
  const cab = new THREE.Group();
  cab.position.set(0.3, 0, -1.25);
  addMesh(cab, new THREE.BoxGeometry(2.35, 2.2, 0.42), std('#e5d2ac', { roughness: 0.82 }), 0, 1.15, 0, true);
  for (let r = 0; r < 3; r++) {
    addMesh(cab, new THREE.BoxGeometry(2.15, 0.72, 0.5), std(['#d0b88a', '#c8b184', '#d7c094'][r], { roughness: 0.82 }), 0, 0.55 + r * 0.7, 0.07);
    for (let i = 0; i < 7; i++) {
      const bw = 0.16 + (i % 3) * 0.035;
      addMesh(cab, new THREE.BoxGeometry(bw, 0.36 + (i % 2) * 0.06, 0.24), std(['#ef9c81', '#72c8bb', '#f2ca76', '#b8a3d7', '#f7f0df', '#9ed6a2'][(i + r * 2) % 6], { roughness: 0.78 }), -0.86 + i * 0.29, 0.67 + r * 0.7, 0.24, true);
    }
  }
  g.add(cab);
  // 小挂牌（猜一个「贝」字圆徽）
  const badgeTex = makeTex(128, 128, (c, w) => {
    c.clearRect(0, 0, w, w);
    c.fillStyle = '#f1c566'; c.beginPath(); c.arc(64, 64, 55, 0, TAU); c.fill();
    c.lineWidth = 5; c.strokeStyle = '#a86d2f'; c.stroke();
    c.lineWidth = 2; c.strokeStyle = 'rgba(255,255,255,0.6)'; c.beginPath(); c.arc(64, 64, 46, 0, TAU); c.stroke();
    c.fillStyle = '#7a4c22'; c.font = '700 62px "Songti SC", "STSong", serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('贝', 64, 68);
  });
  const badge = new THREE.Mesh(new THREE.PlaneGeometry(0.64, 0.64), new THREE.MeshBasicMaterial({ map: badgeTex, transparent: true, toneMapped: false, side: THREE.DoubleSide }));
  badge.position.set(0, 3.38, 1.3); g.add(badge);
  // 风铃
  for (let i = 0; i < 3; i++) {
    const px = -1.5 + i * 0.3;
    const tube = addMesh(g, new THREE.CylinderGeometry(0.026, 0.026, 0.3 + i * 0.08, 6), std(['#f4d686', '#fff7dd', '#7acdc1'][i], { roughness: 0.4, metalness: 0.25 }), px, 2.35, 2.05);
    anims.sway.push({ obj: tube, axis: 'z', base: 0, amp: 0.12, speed: 1.9 + i * 0.3, phase: i * 1.7 });
    beamBetween(g, [px, 2.56, 2.05], [px, 2.52, 2.05], 0.006, std('#d8b889'), 4);
  }
  addLampPost(g, atmo, -2.45, 1.55, { height: 1.95 });
  atmo.addPointLight(g, 0, 1.9, 0.7, { color: '#ffe2a9', intensity: 2.6, distance: 10, base: 1 });
  addSign(g, '青芷账房', 'THE QINGZHI LEDGER', '账', { y: 2.46, z: 2.95, w: 2.62, h: 0.76, accent: '#d5ae71', seal: '#a47d3e' });
  simpleTree(g, 3.15, 0.6, { height: 3.3, r: 1.35, leaf: ['#b6a4d3', '#d9c7ee', '#77c79b'], seed: 11 });
  return { group: g };
}

// ── 缄默库 ──────────────────────────────────────────────────────────────────
function buildQuiet(atmo, anims) {
  const g = new THREE.Group();
  g.name = 'window-quiet';
  const loc = LOCATIONS[4];
  g.position.set(loc.x, 0, loc.z);
  const white = std('#fbfffa', { roughness: 0.38 });
  const shell = std('#e8f5ef', { roughness: 0.34, metalness: 0.2 });
  const teal = std('#3f8e95', { roughness: 0.42, metalness: 0.25 });
  const gold = std('#e4b960', { roughness: 0.34, metalness: 0.6 });
  const dark = std('#1e4a57', { roughness: 0.5 });
  const cream = std('#f4f0dd', { roughness: 0.84 });

  addMesh(g, new THREE.CylinderGeometry(3.0, 3.14, 0.14, 44), cream, 0, 0.07, 0).receiveShadow = true;
  const baseRim = addMesh(g, new THREE.TorusGeometry(2.9, 0.06, 6, 48), teal, 0, 0.15, 0);
  baseRim.rotation.x = Math.PI / 2;

  // 横卧的卵形舱体
  const capsule = addMesh(g, new THREE.CapsuleGeometry(1.8, 2.6, 12, 28), shell, 0, 1.56, -0.55, true);
  capsule.rotation.z = Math.PI / 2;
  capsule.scale.set(0.88, 1.0, 0.92);
  // 黄铜箍
  for (const xx of [-1.95, 0, 1.95]) {
    const band = addMesh(g, new THREE.TorusGeometry(1.75, 0.055, 7, 30), gold, xx, 1.56, -0.55);
    band.rotation.y = Math.PI / 2;
    band.scale.set(0.86, 1.0, 0.92);
  }
  // 正面观察窗（深色玻璃 + 三个机位光点）
  const bayMat = phong('#163f4e', { transparent: true, opacity: 0.92, shininess: 120, specular: 0x9ff5ff });
  const bay = addMesh(g, new THREE.BoxGeometry(4.4, 0.68, 0.16), bayMat, 0, 1.96, 1.0);
  bay.geometry.translate(0, 0, 0);
  for (const [xx, c] of [[-1.5, '#a9fff3'], [0, '#ffe2a0'], [1.5, '#a5d9ff']]) {
    addMesh(g, new THREE.CircleGeometry(0.16, 18), basic(c, { toneMapped: false }), xx, 1.96, 1.095);
    atmo.addGlowSprite(g, xx, 1.96, 1.15, { scale: 1.6, color: c, base: 0.45, cool: xx !== 0 });
  }
  // 门楣铜牌「三缄」
  const tri = makeTex(256, 84, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    c.fillStyle = 'rgba(27,83,87,0.95)'; c.beginPath(); c.roundRect(5, 5, w - 10, h - 10, 16); c.fill();
    c.strokeStyle = '#e8bf6a'; c.lineWidth = 3; c.stroke();
    c.fillStyle = '#fff4d7'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = '700 40px "Songti SC", "STSong", serif';
    c.fillText('三缄 · 不代答 · 不擅断 · 不越夜', w / 2, h / 2 + 2);
  });
  const triMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.55, 0.36), new THREE.MeshBasicMaterial({ map: tri, transparent: true, toneMapped: false, side: THREE.DoubleSide }));
  triMesh.position.set(0, 2.55, 1.02); g.add(triMesh);
  // 天线与信标
  addMesh(g, new THREE.CylinderGeometry(0.035, 0.05, 2.4, 8), white, 2.0, 3.1, -0.8);
  const beacon = addMesh(g, new THREE.SphereGeometry(0.12, 10, 8), basic('#b6fff5', { toneMapped: false }), 2.0, 4.34, -0.8);
  atmo.addGlowSprite(g, 2.0, 4.34, -0.8, { scale: 2.2, color: '#b9fff5', base: 0.55, cool: true });
  // 侧边小碟
  const dish = addMesh(g, new THREE.SphereGeometry(0.48, 16, 10, 0, TAU, 0, Math.PI / 2), std('#d6e8e2', { roughness: 0.3, metalness: 0.35, side: THREE.DoubleSide }), -2.15, 3.25, -0.45);
  dish.rotation.set(-0.7, 0.4, -0.5);
  addMesh(g, new THREE.CylinderGeometry(0.025, 0.035, 1.1, 6), white, -2.05, 3.3, -0.5);
  // 三台机器与充电位
  const robots = addRobotPads(g, atmo);
  // 铜线地纹（从门口导向三台机）
  for (const xx of [-1.45, 0, 1.45]) {
    const line = addMesh(g, new THREE.BoxGeometry(0.045, 0.02, 1.3), std('#e5b95f', { roughness: 0.38, metalness: 0.5 }), xx, 0.15, 1.35);
  }
  // 两盆耐阴植物与一只小水桶
  simpleTree(g, -3.0, 1.15, { height: 2.2, r: 1.05, leaf: ['#3e9b7c', '#6bc58c', '#9adf9a'], seed: 15 });
  addMesh(g, new THREE.CylinderGeometry(0.18, 0.22, 0.28, 10), std('#8ec2b1', { roughness: 0.6 }), 3.0, 0.25, 1.2);
  addLampPost(g, atmo, 2.7, 1.75, { height: 1.95, color: '#d6f8ff', glow: 1.9, base: 0.42 });
  atmo.addPointLight(g, 0, 2.0, 0.6, { color: '#d4f5ff', intensity: 2.2, distance: 10, base: 0.8 });
  addSign(g, '缄默库', 'THE QUIET VAULT', '缄', { y: 2.74, z: 2.55, w: 2.45, h: 0.72, accent: '#80bccb', seal: '#3e7e99' });
  return { group: g, robots, beacon };
}

// ── 浮根圃 ──────────────────────────────────────────────────────────────────
function buildGarden(atmo, anims) {
  const g = new THREE.Group();
  g.name = 'window-garden';
  const loc = LOCATIONS[5];
  g.position.set(loc.x, 0, loc.z);
  const white = std('#fbfffa', { roughness: 0.42 });
  const gold = std('#e9bd67', { roughness: 0.34, metalness: 0.58 });
  const bark = std('#e8d8bb', { roughness: 0.88 });
  const barkDark = std('#c9b28e', { roughness: 0.9 });
  const wood = std('#b98a5e', { roughness: 0.82 });
  const soil = std('#8e7552', { roughness: 0.96 });

  // 苔与土的花园台
  addMesh(g, new THREE.CylinderGeometry(3.12, 3.22, 0.12, 44), std('#62b889', { roughness: 0.95 }), 0, 0.055, 0).receiveShadow = true;
  const rim = addMesh(g, new THREE.TorusGeometry(3.06, 0.075, 6, 48), std('#d3c095', { roughness: 0.9 }), 0, 0.12, 0);
  rim.rotation.x = Math.PI / 2;
  // 螺旋踏石
  for (let i = 0; i < 9; i++) {
    const a = 0.3 + i * 0.68, r = 2.72 - i * 0.13;
    const st = addMesh(g, new THREE.CylinderGeometry(0.32 - i * 0.012, 0.36 - i * 0.012, 0.07, 12), std(i % 3 ? '#f3e6c7' : '#e8d5b0', { roughness: 0.9 }), Math.cos(a) * r, 0.15, Math.sin(a) * r);
    st.receiveShadow = true;
  }
  // 小水塘（世界坐标约 -11.9, 9.8）
  const pond = new THREE.Group();
  pond.position.set(-2.45, 0, 1.05);
  g.add(pond);
  const water = addMesh(pond, new THREE.CircleGeometry(0.88, 28), phong('#4fcfc9', { transparent: true, opacity: 0.82, shininess: 125, specular: 0xffffff }), 0, 0.145, 0);
  water.rotation.x = -Math.PI / 2;
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU;
    const rock = addMesh(pond, new THREE.IcosahedronGeometry(0.19 + (i % 2) * 0.06, 0), std(i % 2 ? '#d9cfb2' : '#b8c9a3', { roughness: 0.92, flatShading: true }), Math.cos(a) * 0.95, 0.17, Math.sin(a) * 0.95);
    rock.rotation.set(a, a * 2, 0);
  }
  for (const [x, z, s] of [[-0.28, 0.18, 1], [0.35, -0.22, 0.75], [0.12, 0.42, 0.55]]) {
    const pad = addMesh(pond, new THREE.CircleGeometry(0.28 * s, 12), std('#6cc888', { roughness: 0.72, side: THREE.DoubleSide }), x, 0.18, z);
    pad.rotation.x = -Math.PI / 2;
  }
  for (const [x, z] of [[-0.05, 0.1], [0.4, -0.05]]) {
    for (let p = 0; p < 5; p++) {
      const a = p * TAU / 5;
      const petal = addMesh(pond, new THREE.SphereGeometry(0.085, 8, 6), std(p % 2 ? '#ffe3da' : '#ffc2bd', { roughness: 0.75 }), x + Math.cos(a) * 0.08, 0.25, z + Math.sin(a) * 0.08);
      petal.scale.set(0.75, 0.9, 1.6); petal.rotation.y = -a;
    }
    addMesh(pond, new THREE.SphereGeometry(0.06, 7, 6), basic('#ffe78a', { toneMapped: false }), x, 0.26, z);
  }
  // 浮根老树
  const tree = new THREE.Group();
  tree.position.set(-1.05, 0, -0.6);
  g.add(tree);
  const tc = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.06, 0), new THREE.Vector3(0.18, 1.2, 0.08), new THREE.Vector3(-0.18, 2.7, -0.05),
    new THREE.Vector3(0.12, 4.1, 0.04), new THREE.Vector3(0, 4.9, 0),
  ]);
  addMesh(tree, new THREE.TubeGeometry(tc, 24, 0.42, 9), bark, 0, 0, 0, true);
  for (let i = 0; i < 5; i++) {
    const a = i * TAU / 5 + 0.2;
    const c = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.25, 0), new THREE.Vector3(Math.cos(a) * 0.7, 0.35, Math.sin(a) * 0.7),
      new THREE.Vector3(Math.cos(a) * 1.35, 0.7, Math.sin(a) * 1.35), new THREE.Vector3(Math.cos(a) * 1.7, 1.75, Math.sin(a) * 1.7),
      new THREE.Vector3(Math.cos(a) * 1.6 + (i % 2 ? 0.25 : -0.2), 2.65, Math.sin(a) * 1.6),
    ]);
    addMesh(tree, new THREE.TubeGeometry(c, 18, 0.22, 7), barkDark, 0, 0, 0, true);
    const tip = addMesh(tree, new THREE.SphereGeometry(0.2, 10, 8), std('#c8f0d3', { roughness: 0.72 }), Math.cos(a) * 1.6 + (i % 2 ? 0.25 : -0.2), 2.7, Math.sin(a) * 1.6);
    tip.scale.set(1, 0.8, 1);
    atmo.addGlowSprite(tree, tip.position.x, 2.8, tip.position.z, { scale: 1.6, color: '#c7ffe9', base: 0.35, cool: true });
  }
  // 树冠
  const sway = new THREE.Group();
  sway.position.set(0, 4.4, 0);
  tree.add(sway);
  anims.sway.push({ obj: sway, axis: 'z', base: 0, amp: 0.018, speed: 0.7, phase: 1.2 });
  const leafCols = ['#2f956c', '#49b37a', '#74cd81', '#a1df87', '#5fc09a', '#f1d583'];
  const leafMats = leafCols.map((c) => std(c, { roughness: 0.86, flatShading: true }));
  const blobGeo = new THREE.IcosahedronGeometry(1, 1);
  const gblobs = [[0, 1.55, 0, 2.1, 1], [-1.75, 1.15, 0.45, 1.45, 0], [1.65, 1.3, 0.3, 1.5, 2], [0.5, 0.8, -1.35, 1.35, 3], [-0.8, 0.6, 1.35, 1.3, 2], [2.25, 0.6, -0.8, 1.05, 4], [-2.2, 0.5, -0.55, 1.0, 0], [0.4, 2.65, -0.2, 1.15, 3], [-1.2, 2.2, -0.7, 0.95, 4], [1.45, 2.1, 1.0, 0.9, 5]];
  for (const [x, y, z, s, ci] of gblobs) {
    const m = addMesh(sway, blobGeo, leafMats[ci], x, y, z, true);
    const ss = s * 0.82; // v1.7.1：浮根老树冠收一点，别遮住育才院
    m.scale.set(ss, ss * 0.7, ss);
    m.rotation.set(x * 0.3, y, z * 0.2);
  }
  // 光种子果
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU + 0.2, rad = 1.65 + (i % 2) * 0.7;
    const px = Math.cos(a) * rad + 0.1, pz = Math.sin(a) * rad - 0.1, py = 3.75 + (i % 3) * 0.3;
    const col = i % 2 ? '#ffe79c' : '#c9fff0';
    addMesh(tree, new THREE.SphereGeometry(0.105, 9, 7), basic(col, { toneMapped: false }), px, py, pz);
    atmo.addGlowSprite(tree, px, py, pz, { scale: 1.55, color: col, base: 0.5, cool: i % 2 === 0 });
    beamBetween(tree, [px, py + 0.8, pz], [px, py + 0.06, pz], 0.007, std('#7da579'), 4);
  }
  // 玻璃种子柜
  const cab = new THREE.Group();
  cab.position.set(1.95, 0, 0.05); cab.rotation.y = -0.32;
  addMesh(cab, new THREE.BoxGeometry(1.0, 0.42, 0.62), wood, 0, 0.42, 0);
  const glassMat = phong('#c8fbf5', { transparent: true, opacity: 0.26, side: THREE.DoubleSide, shininess: 100 });
  addMesh(cab, new THREE.BoxGeometry(0.98, 1.05, 0.6), glassMat, 0, 1.16, 0);
  for (const [sx, sz] of [[-0.5, -0.3], [0.5, -0.3], [-0.5, 0.3], [0.5, 0.3]]) addMesh(cab, new THREE.CylinderGeometry(0.025, 0.03, 1.1, 6), white, sx, 1.15, sz);
  addMesh(cab, new THREE.BoxGeometry(1.08, 0.08, 0.68), white, 0, 1.72, 0);
  const seedCols = ['#ef9b80', '#f3cb78', '#79cdbb', '#b6a1d6', '#98d28f'];
  for (let r = 0; r < 2; r++) {
    addMesh(cab, new THREE.BoxGeometry(0.84, 0.045, 0.5), std('#e9d9b7', { roughness: 0.7 }), 0, 0.99 + r * 0.38, 0);
    for (let i = 0; i < 4; i++) {
      addMesh(cab, new THREE.SphereGeometry(0.09, 8, 6), std(seedCols[(i + r * 2) % 5], { roughness: 0.64 }), -0.3 + i * 0.2, 1.08 + r * 0.38, 0.1);
      addMesh(cab, new THREE.CylinderGeometry(0.055, 0.06, 0.11, 8), std('#f5ead5', { roughness: 0.5 }), -0.3 + i * 0.2, 0.97 + r * 0.38, 0.1);
    }
  }
  atmo.addGlowSprite(cab, 0, 1.2, 0.1, { scale: 2.0, color: '#ffe9ab', base: 0.32 });
  g.add(cab);
  // 三只种子床
  for (let i = 0; i < 3; i++) {
    const a = 0.85 + i * 1.0;
    const bx = Math.cos(a) * 1.75, bz = Math.sin(a) * 1.75 + 0.5;
    const bed = new THREE.Group();
    bed.position.set(bx, 0, bz); bed.rotation.y = -a + Math.PI / 2;
    addMesh(bed, new THREE.BoxGeometry(0.96, 0.3, 0.62), wood, 0, 0.26, 0, true);
    addMesh(bed, new THREE.BoxGeometry(0.84, 0.07, 0.5), soil, 0, 0.43, 0);
    for (let k = 0; k < 3; k++) {
      const c = [std('#6fcb80', { roughness: 0.76 }), std('#a7df87', { roughness: 0.76 }), std('#f2bfc2', { roughness: 0.76 })][(i + k) % 3];
      const sprout = addMesh(bed, new THREE.ConeGeometry(0.1, 0.36 + k * 0.07, 5), c, -0.26 + k * 0.26, 0.62 + k * 0.035, 0.04 * (k - 1));
      sprout.rotation.z = (k - 1) * 0.18;
      addMesh(bed, new THREE.SphereGeometry(0.08, 7, 6), c, -0.26 + k * 0.26, 0.81 + k * 0.035, 0.04 * (k - 1));
    }
    g.add(bed);
  }
  // 听根铜耳与小凳
  addMesh(g, new THREE.CylinderGeometry(0.13, 0.2, 0.72, 10), wood, 1.45, 0.46, 1.28);
  const earCup = addMesh(g, new THREE.TorusGeometry(0.23, 0.075, 8, 22, Math.PI * 1.4), std('#e4b960', { roughness: 0.35, metalness: 0.6 }), 1.45, 1.0, 1.28);
  earCup.rotation.set(0.4, 0.6, 0.3);
  const seat = addMesh(g, new THREE.CylinderGeometry(0.42, 0.46, 0.16, 14), std('#f7ecd2', { roughness: 0.78 }), 2.28, 0.28, 0.3, true);
  addMesh(g, new THREE.CylinderGeometry(0.1, 0.16, 0.24, 8), wood, 2.28, 0.12, 0.3);
  addMesh(g, new THREE.SphereGeometry(0.44, 12, 8), std('#b9dba6', { roughness: 0.85 }), 2.28, 0.39, 0.3).scale.set(1, 0.24, 1);
  // 矮灯、铜铃与风铃
  addLampPost(g, atmo, -2.25, -1.0, { height: 1.85, color: '#ffe2a2' });
  addLampPost(g, atmo, 2.6, 1.55, { height: 1.8, color: '#d8fff5', glow: 1.9, base: 0.46 });
  atmo.addPointLight(g, 0, 2.2, 0.5, { color: '#ffeba9', intensity: 2.4, distance: 10, base: 1 });
  for (let i = 0; i < 3; i++) {
    const px = 1.0 + i * 0.17, pz = 0.4 + i * 0.1;
    const bell = addMesh(g, new THREE.CylinderGeometry(0.05, 0.075, 0.22 + i * 0.04, 8), std(['#f1cb79', '#fff4dc', '#7fd4c6'][i], { roughness: 0.45, metalness: 0.25 }), px, 2.15, pz);
    anims.sway.push({ obj: bell, axis: 'z', base: 0, amp: 0.14, speed: 1.6 + i * 0.3, phase: i * 2 });
  }
  addSign(g, '浮根圃', 'THE ROOT GARDEN', '根', { x: 1.0, y: 2.46, z: 2.55, w: 2.42, h: 0.72, accent: '#8ed3a2', seal: '#3e9f78' });
  return { group: g, tree };
}

// ── 望潮台 ──────────────────────────────────────────────────────────────────
function buildTerrace(atmo, anims) {
  const g = new THREE.Group();
  g.name = 'window-terrace';
  const loc = LOCATIONS[6];
  g.position.set(loc.x, 0, loc.z);
  const white = std('#fbfffa', { roughness: 0.36 });
  const gold = std('#e9bd67', { roughness: 0.32, metalness: 0.58 });
  const teal = std('#53bdb3', { roughness: 0.5 });
  const cream = std('#fbf1d8', { roughness: 0.82 });
  const wood = std('#be9465', { roughness: 0.8 });

  // 半伸向海面的圆台
  addMesh(g, new THREE.CylinderGeometry(2.56, 2.7, 0.18, 48), cream, 0, 0.1, 0).receiveShadow = true;
  for (const [r, c, yy] of [[2.42, '#73d0c5', 0.2], [2.14, '#eac37d', 0.2], [1.55, '#9ad8ce', 0.205]]) {
    const ring = addMesh(g, new THREE.TorusGeometry(r, 0.042, 6, 48), std(c, { roughness: 0.5, metalness: c === '#eac37d' ? 0.3 : 0.1 }), 0, yy, 0);
    ring.rotation.x = Math.PI / 2;
  }
  // 罗盘星纹
  for (let i = 0; i < 8; i++) {
    const a = i * TAU / 8;
    beamBetween(g, [Math.cos(a) * 0.25, 0.215, Math.sin(a) * 0.25], [Math.cos(a) * 0.85, 0.215, Math.sin(a) * 0.85], 0.022, gold, 5);
  }
  addMesh(g, new THREE.CylinderGeometry(0.2, 0.23, 0.05, 16), gold, 0, 0.21, 0);
  // 通往圆台的几级木踏
  for (let i = 0; i < 3; i++) addMesh(g, new THREE.BoxGeometry(1.9 - i * 0.18, 0.08, 0.36), wood, 0, 0.055 + i * 0.045, 2.78 - i * 0.16).receiveShadow = true;

  // 白拱门
  for (const sx of [-1.15, 1.15]) {
    addMesh(g, new THREE.CylinderGeometry(0.065, 0.085, 2.55, 8), white, sx, 1.4, 1.72, true);
    addMesh(g, new THREE.SphereGeometry(0.1, 9, 7), gold, sx, 2.68, 1.72);
  }
  const arch = addMesh(g, new THREE.TorusGeometry(1.15, 0.065, 7, 32, Math.PI), white, 0, 2.68, 1.72);
  addSign(g, '望潮台', 'THE TIDE-WATCH TERRACE', '望', { y: 2.92, z: 1.76, w: 2.42, h: 0.73, posts: false, accent: '#e4b964', seal: '#c29145' });
  // 垂挂风铃
  const chimeCols = ['#f1c878', '#c4fff6', '#ffd9c2', '#fff4db'];
  for (let i = 0; i < 4; i++) {
    const px = -0.62 + i * 0.4;
    const len = 0.32 + (i % 2) * 0.14;
    const tube = addMesh(g, new THREE.CylinderGeometry(0.026, 0.035, len, 7), std(chimeCols[i], { roughness: 0.4, metalness: 0.35 }), px, 2.38 - len / 2, 1.95);
    anims.sway.push({ obj: tube, axis: 'z', base: 0, amp: 0.13, speed: 1.5 + i * 0.27, phase: i * 1.8 });
    beamBetween(g, [px, 2.52, 1.95], [px, 2.42, 1.95], 0.006, gold, 4);
  }
  // 北侧半圈栏杆
  const railPosts = [];
  for (let i = 0; i < 6; i++) {
    const a = 0.12 * Math.PI + i * (0.76 * Math.PI / 5);
    const px = Math.cos(a) * 2.3, pz = -Math.sin(a) * 2.3;
    addMesh(g, new THREE.CylinderGeometry(0.032, 0.045, 0.95, 7), white, px, 0.62, pz, true);
    addMesh(g, new THREE.SphereGeometry(0.062, 8, 6), gold, px, 1.12, pz);
    railPosts.push([px, pz]);
  }
  for (let i = 0; i < railPosts.length - 1; i++) {
    const [ax, az] = railPosts[i], [bx, bz] = railPosts[i + 1];
    beamBetween(g, [ax, 0.98, az], [bx, 0.98, bz], 0.035, white, 7);
    beamBetween(g, [ax, 0.58, az], [bx, 0.58, bz], 0.022, white, 6);
  }
  // 望潮筒
  const scope = new THREE.Group();
  scope.position.set(-1.45, 0, -0.5); scope.rotation.y = 0.45;
  addMesh(scope, new THREE.CylinderGeometry(0.06, 0.13, 0.95, 9), wood, 0, 0.48, 0);
  const tube = addMesh(scope, new THREE.CylinderGeometry(0.11, 0.17, 1.15, 12), gold, 0, 1.15, 0.2, true);
  tube.rotation.x = 1.12;
  addMesh(scope, new THREE.TorusGeometry(0.17, 0.035, 6, 16), teal, 0, 1.36, 0.64).rotation.x = 1.12;
  addMesh(scope, new THREE.SphereGeometry(0.07, 8, 6), basic('#d8fffb', { toneMapped: false }), 0, 1.42, 0.7);
  g.add(scope);
  // 长凳与一只靠垫
  addMesh(g, new THREE.BoxGeometry(1.25, 0.1, 0.44), std('#fff8e6', { roughness: 0.78 }), 1.42, 0.54, -0.38, true).rotation.y = -0.3;
  for (const sx of [-0.44, 0.44]) addMesh(g, new THREE.BoxGeometry(0.08, 0.42, 0.36), white, 1.42 + sx * 0.95, 0.32, -0.38 + sx * 0.3);
  addMesh(g, new THREE.BoxGeometry(1.25, 0.62, 0.08), std('#fff8e6', { roughness: 0.78 }), 1.42, 0.83, -0.58, true).rotation.y = -0.3;
  addMesh(g, new THREE.CapsuleGeometry(0.14, 0.26, 4, 8), std('#f3b79d', { roughness: 0.84 }), 1.6, 0.72, -0.32).rotation.z = 0.3;
  // 灯与光
  addLampPost(g, atmo, -2.12, 0.35, { height: 1.95, color: '#ffe4aa', glow: 2.3 });
  addLampPost(g, atmo, 2.12, 0.35, { height: 1.95, color: '#ffe4aa', glow: 2.3 });
  atmo.addPointLight(g, 0, 2.2, 0.3, { color: '#ffe1a4', intensity: 3.2, distance: 11, base: 1 });
  atmo.addGlowSprite(g, 0, 3.08, 1.78, { scale: 3.6, color: '#ffe6ad', base: 0.26 });
  return { group: g };
}

// ── 听潮埠 / 一勺潮 / 书舟 / 瀑布 ───────────────────────────────────────────
function buildDockAndWaterfall(atmo, anims) {
  const g = new THREE.Group();
  g.name = 'tide-landing';
  g.scale.setScalar(LAYOUT_SCALE); // v1.9: 岛占地铺开后，码头 / 书舟 / 潮瀑一起外移并放大 16%
  const white = std('#fbfffa', { roughness: 0.42 });
  const wood = std('#ca9c6d', { roughness: 0.78 });
  const woodDark = std('#946f50', { roughness: 0.82 });
  const gold = std('#e9bd67', { roughness: 0.34, metalness: 0.58 });
  const teal = std('#58c6bc', { roughness: 0.5 });
  const coral = std('#f0997f', { roughness: 0.76 });
  const cream = std('#fff3d9', { roughness: 0.82 });

  // 码头木板桥：从岛缘伸向书舟
  const p0 = new THREE.Vector3(8.05, 0.15, 11.45), p1 = new THREE.Vector3(11.25, 0.28, 12.68);
  const dx = p1.x - p0.x, dz = p1.z - p0.z, dl = Math.hypot(dx, dz), ang = Math.atan2(-dz, dx);
  for (let i = 0; i < 8; i++) {
    const t = (i + 0.5) / 8;
    const x = p0.x + dx * t, z = p0.z + dz * t, y = 0.14 + 0.12 * t;
    const plank = addMesh(g, new THREE.BoxGeometry(dl / 8 - 0.055, 0.075, 0.94 - (i % 2) * 0.04), i % 2 ? wood : std('#dab086', { roughness: 0.78 }), x, y, z, true);
    plank.rotation.y = ang;
  }
  for (const [px, pz] of [[8.25, 11.5], [9.8, 12.05], [11.2, 12.62]]) {
    addMesh(g, new THREE.CylinderGeometry(0.08, 0.11, 2.0, 8), woodDark, px, -0.4, pz);
    addMesh(g, new THREE.SphereGeometry(0.13, 9, 7), gold, px, 0.65, pz);
    atmo.addGlowSprite(g, px, 0.68, pz, { scale: 1.6, color: '#ffe2a0', base: 0.38 });
  }
  // 桥头小牌
  const signG = new THREE.Group();
  signG.position.set(7.95, 0, 11.35); signG.rotation.y = -0.42;
  addSign(signG, '听潮埠', 'THE TIDE LANDING', '埠', { y: 1.92, z: 0.05, w: 1.95, h: 0.58, accent: '#73cdc3', seal: '#2a9996' });
  g.add(signG);
  // 码头尽头的小暖灯
  addLampPost(g, atmo, 11.2, 12.72, { height: 1.75, color: '#ffe2a0', glow: 2.0 });

  // 一勺潮：夜宵小摊
  const stall = new THREE.Group();
  stall.position.set(5.92, 0, 8.92); stall.rotation.y = -0.35;
  g.add(stall);
  addMesh(stall, new THREE.CylinderGeometry(1.25, 1.35, 0.08, 22), std('#f7edd4', { roughness: 0.86 }), 0, 0.05, 0);
  addMesh(stall, new THREE.BoxGeometry(1.6, 0.7, 0.78), wood, 0, 0.58, 0, true);
  addMesh(stall, new THREE.BoxGeometry(1.72, 0.1, 0.9), cream, 0, 0.94, 0, true);
  for (const sx of [-0.52, 0.52]) {
    const wheel = addMesh(stall, new THREE.CylinderGeometry(0.22, 0.22, 0.09, 14), woodDark, sx, 0.27, -0.42);
    wheel.rotation.z = Math.PI / 2;
    addMesh(stall, new THREE.SphereGeometry(0.07, 7, 6), gold, sx, 0.27, -0.46);
  }
  for (const sx of [-0.7, 0.7]) addMesh(stall, new THREE.CylinderGeometry(0.035, 0.045, 2.15, 7), white, sx, 1.42, 0.28);
  // 斜棚
  const awning = addMesh(stall, new THREE.BoxGeometry(1.9, 0.07, 1.25), std('#f7b39a', { roughness: 0.8 }), 0, 2.28, 0.48);
  awning.rotation.x = 0.2;
  for (let i = 0; i < 5; i++) addMesh(stall, new THREE.BoxGeometry(0.19, 0.082, 1.27), std(i % 2 ? '#fff4d8' : '#f7b39a', { roughness: 0.8 }), -0.76 + i * 0.38, 2.28, 0.48).rotation.x = 0.2;
  // 汤锅与热气
  addMesh(stall, new THREE.CylinderGeometry(0.28, 0.24, 0.28, 16), std('#496f72', { roughness: 0.35, metalness: 0.35 }), -0.3, 1.09, 0.02);
  addMesh(stall, new THREE.CylinderGeometry(0.3, 0.3, 0.04, 18), std('#e8bf68', { roughness: 0.35, metalness: 0.45 }), -0.3, 1.24, 0.02);
  const steamMat = new THREE.SpriteMaterial({ map: TEX.cloud, transparent: true, opacity: 0.32, depthWrite: false, color: '#ffffff', toneMapped: false });
  for (let i = 0; i < 2; i++) {
    const st = new THREE.Sprite(steamMat.clone());
    st.position.set(-0.3 + i * 0.16, 1.6 + i * 0.25, 0.04); st.scale.set(0.72, 0.96, 1); stall.add(st);
    anims.floaters.push({ obj: st, baseY: st.position.y, amp: 0.15, speed: 0.9 + i * 0.2, phase: i * 2, rotAmp: 0 });
  }
  for (let i = 0; i < 3; i++) {
    addMesh(stall, new THREE.CylinderGeometry(0.13, 0.11, 0.1, 12), std('#fff8e9', { roughness: 0.5 }), 0.3 + i * 0.2, 1.03, 0.18 + (i % 2) * 0.12);
    addMesh(stall, new THREE.SphereGeometry(0.095, 8, 6), std(i ? '#f5d486' : '#f6b08d', { roughness: 0.7 }), 0.3 + i * 0.2, 1.11, 0.18 + (i % 2) * 0.12);
  }
  const stallSign = makeTex(256, 96, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    c.fillStyle = 'rgba(255,248,225,0.97)'; c.beginPath(); c.roundRect(4, 4, w - 8, h - 8, 16); c.fill();
    c.strokeStyle = '#ef9c82'; c.lineWidth = 5; c.stroke();
    c.fillStyle = '#7a4d38'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = '700 44px "Songti SC", "STSong", serif'; c.fillText('一勺潮', w / 2 - 26, h / 2 + 2);
    c.font = '600 18px "Avenir Next", sans-serif'; c.fillStyle = '#a07154'; c.fillText('夜宵 · 热汤', w / 2 + 48, h / 2 + 4);
  });
  const stallPlaque = new THREE.Mesh(new THREE.PlaneGeometry(1.25, 0.46), new THREE.MeshBasicMaterial({ map: stallSign, transparent: true, toneMapped: false, side: THREE.DoubleSide }));
  stallPlaque.position.set(0, 1.92, 0.86); stall.add(stallPlaque);
  addMesh(stall, new THREE.SphereGeometry(0.11, 8, 6), basic('#ffe8a8', { toneMapped: false }), 0.66, 1.72, 0.6);
  atmo.addGlowSprite(stall, 0.66, 1.72, 0.6, { scale: 2.0, color: '#ffe4a4', base: 0.58 });
  atmo.addPointLight(stall, 0, 1.9, 0.2, { color: '#ffdca0', intensity: 1.8, distance: 7, base: 1 });
  for (const [sx, sz] of [[-0.95, 0.75], [0.85, 0.82]]) {
    addMesh(stall, new THREE.CylinderGeometry(0.2, 0.23, 0.42, 12), wood, sx, 0.23, sz);
    addMesh(stall, new THREE.CylinderGeometry(0.25, 0.25, 0.07, 14), cream, sx, 0.46, sz);
  }

  // 书舟 · 听澜号：一只系在码头边的叶形小飞舟
  const boat = new THREE.Group();
  boat.position.set(12.8, 2.25, 12.95);
  boat.rotation.y = -0.36;
  g.add(boat);
  const hull = addMesh(boat, new THREE.SphereGeometry(1, 22, 14), std('#fbf2db', { roughness: 0.5 }), 0, 0, 0, true);
  hull.scale.set(2.25, 0.46, 0.78);
  const keel = addMesh(boat, new THREE.SphereGeometry(1, 20, 12), std('#58bfb7', { roughness: 0.45 }), 0, -0.18, 0);
  keel.scale.set(2.1, 0.44, 0.7);
  addMesh(boat, new THREE.BoxGeometry(1.3, 0.12, 0.95), std('#fff7e6', { roughness: 0.6 }), 0.65, 0.34, 0);
  // 玻璃篷
  const can = addMesh(boat, new THREE.SphereGeometry(0.78, 20, 12, 0, TAU, 0, Math.PI / 2), phong('#c8fbff', { transparent: true, opacity: 0.34, shininess: 120, side: THREE.DoubleSide, depthWrite: false }), -0.42, 0.36, 0);
  can.scale.set(1.28, 0.92, 0.86); can.renderOrder = 2;
  for (let k = 0; k < 3; k++) {
    const rr = addMesh(boat, new THREE.TorusGeometry(0.78, 0.028, 5, 22, Math.PI), white, -0.4, 0.34, 0);
    rr.rotation.y = k * Math.PI / 3;
    rr.scale.set(1.28, 0.92, 0.86);
  }
  // 桅杆与卷帆
  addMesh(boat, new THREE.CylinderGeometry(0.04, 0.055, 2.45, 8), gold, 0.42, 1.45, 0);
  const sailTex = makeTex(256, 256, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    c.fillStyle = '#fff7e5'; c.beginPath(); c.moveTo(10, 10); c.quadraticCurveTo(248, 30, 236, 238); c.quadraticCurveTo(90, 218, 10, 10); c.closePath(); c.fill();
    c.strokeStyle = '#64c6bd'; c.lineWidth = 8; c.stroke();
    c.strokeStyle = 'rgba(100,198,189,0.55)'; c.lineWidth = 4;
    for (let i = 0; i < 3; i++) { c.beginPath(); c.moveTo(55 + i * 15, 160 + i * 12); c.quadraticCurveTo(120, 122 + i * 22, 194 - i * 8, 172 + i * 8); c.stroke(); }
    c.fillStyle = '#195c5c'; c.font = '700 94px "Songti SC", "STSong", serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('卷', 120, 116);
    c.fillStyle = '#c89148'; c.font = '600 22px "Songti SC", "STSong", serif'; c.fillText('听澜号', 138, 204);
  });
  const sailMat = new THREE.MeshBasicMaterial({ map: sailTex, transparent: true, side: THREE.DoubleSide, toneMapped: false });
  const sail = addMesh(boat, new THREE.PlaneGeometry(1.55, 1.6, 4, 4), sailMat, 0.42, 1.72, 0.04);
  // 让帆有一点弧度
  const spos = sail.geometry.attributes.position;
  for (let i = 0; i < spos.count; i++) {
    const x = spos.getX(i);
    spos.setZ(i, Math.cos((x / 0.8) * 0.8) * 0.1);
  }
  sail.geometry.computeVertexNormals();
  // 船头灯与飘带
  addMesh(boat, new THREE.SphereGeometry(0.1, 8, 6), basic('#ffe6a6', { toneMapped: false }), 2.05, 0.35, 0.08);
  atmo.addGlowSprite(boat, 2.05, 0.4, 0.08, { scale: 1.9, color: '#ffe6a6', base: 0.62 });
  const ribbon = addMesh(boat, new THREE.PlaneGeometry(0.58, 0.16), std('#f1917c', { roughness: 0.8, side: THREE.DoubleSide }), 0.42, 2.55, 0);
  anims.sway.push({ obj: ribbon, axis: 'y', base: 0.35, amp: 0.25, speed: 1.4, phase: 0.3 });
  // 系泊缆
  const rope = new THREE.CatmullRomCurve3([new THREE.Vector3(11.15, 0.72, 12.68), new THREE.Vector3(11.8, 1.0, 12.95), new THREE.Vector3(12.2, 1.45, 12.88)]);
  g.add(new THREE.Mesh(new THREE.TubeGeometry(rope, 12, 0.018, 5), std('#b99a6d')));
  anims.floaters.push({ obj: boat, baseY: 2.25, amp: 0.2, speed: 0.62, phase: 0.7, baseRotY: -0.36, rotAmp: 0.035 });

  // 潮瀑：从望潮台下落进岛下云海
  const fallMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
    uniforms: { uTime: { value: 0 } },
    vertexShader: `
      uniform float uTime; varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 p = position;
        p.x += sin(uv.y * 9.0 + uTime * 1.0) * 0.1 * (1.0 - uv.y * 0.5);
        p.z += cos(uv.y * 6.0 + uTime * 0.7) * 0.16 * (1.0 - uv.y * 0.4);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime; varying vec2 vUv;
      void main() {
        float streak = smoothstep(0.36, 0.92, sin(vUv.x * 42.0 + sin(vUv.y * 9.0 + uTime * 2.0) * 2.5 + uTime * 1.3) * 0.5 + 0.5);
        float band = smoothstep(0.0, 0.82, 0.5 + 0.5 * sin(vUv.y * 21.0 - uTime * 2.2));
        float edge = smoothstep(0.0, 0.16, vUv.x) * smoothstep(0.0, 0.16, 1.0 - vUv.x);
        float topFade = smoothstep(0.99, 0.82, vUv.y);
        float bottomFade = smoothstep(0.0, 0.14, vUv.y);
        vec3 col = mix(vec3(0.57, 0.95, 0.93), vec3(1.0, 1.0, 0.96), 0.3 + 0.55 * streak + 0.2 * band);
        float alpha = (0.2 + 0.42 * streak + 0.14 * band) * edge * bottomFade * topFade;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  const fall = new THREE.Mesh(new THREE.PlaneGeometry(2.75, 12.2, 12, 26), fallMat);
  fall.position.set(0, -6.05, -13.28);
  fall.renderOrder = 3;
  g.add(fall);
  anims.shaders.push(fallMat);
  // 瀑口石沿
  addMesh(g, new THREE.BoxGeometry(3.2, 0.16, 0.62), std('#e7e5ca', { roughness: 0.85 }), 0, 0.12, -13.02);
  addMesh(g, new THREE.BoxGeometry(2.7, 0.12, 0.45), std('#5fc9c2', { roughness: 0.65 }), 0, 0.2, -12.95);
  // 水雾
  for (let i = 0; i < 4; i++) {
    const mat = new THREE.SpriteMaterial({ map: TEX.cloud, transparent: true, opacity: 0.34, depthWrite: false, color: '#e9fffd', toneMapped: false });
    const sp = new THREE.Sprite(mat);
    sp.position.set(-1.5 + i * 1.0, -10.8 - i * 0.5, -12.9 + i * 0.18);
    sp.scale.set(7 + i * 1.6, 2.8 + i * 0.4, 1); sp.renderOrder = 4;
    g.add(sp);
    anims.floaters.push({ obj: sp, baseY: sp.position.y, amp: 0.3, speed: 0.35 + i * 0.08, phase: i * 1.7, rotAmp: 0 });
  }
  atmo.addGlowSprite(g, 0, -9.4, -13.0, { scale: 8, color: '#c8fff7', base: 0.36, cool: true });
  return { group: g, boat, stall, fallMat };
}

function buildWindChimeTower(atmo, anims) {
  const g = new THREE.Group();
  g.name = 'wind-chime-tower';
  g.position.set(7.2 * LAYOUT_SCALE, 0, -9.3 * LAYOUT_SCALE);
  const white = std('#fbfffa', { roughness: 0.38 });
  const gold = std('#e9bd67', { roughness: 0.34, metalness: 0.58 });
  const teal = std('#55bdb3', { roughness: 0.5 });
  addMesh(g, new THREE.CylinderGeometry(0.7, 0.82, 0.1, 18), std('#f8eed7', { roughness: 0.9 }), 0, 0.06, 0);
  const baseRing = addMesh(g, new THREE.TorusGeometry(0.64, 0.045, 6, 24), teal, 0, 0.12, 0);
  baseRing.rotation.x = Math.PI / 2;
  addMesh(g, new THREE.CylinderGeometry(0.055, 0.095, 6.0, 8), white, 0, 3.05, 0, true);
  addMesh(g, new THREE.SphereGeometry(0.19, 12, 10), gold, 0, 6.12, 0);
  atmo.addGlowSprite(g, 0, 6.12, 0, { scale: 2.8, color: '#eaffff', base: 0.42, cool: true });
  // 三层小月牙臂
  for (let k = 0; k < 3; k++) {
    const yy = 4.6 + k * 0.55;
    const rad = 1.55 - k * 0.28;
    const arm = addMesh(g, new THREE.TorusGeometry(rad, 0.035, 6, 26, Math.PI), white, 0, yy, 0);
    arm.rotation.set(Math.PI / 2, k * 2.1, 0);
    for (let i = 0; i < 3; i++) {
      const a = i * TAU / 3 + k * 0.8;
      const px = Math.cos(a) * rad, pz = Math.sin(a) * rad;
      const len = 0.5 + (i % 2) * 0.24 + k * 0.08;
      const chime = addMesh(g, new THREE.CylinderGeometry(0.026, 0.045, len, 7), std(['#fff2c8', '#bafff4', '#ffd4b8'][(i + k) % 3], { roughness: 0.35, metalness: 0.35 }), px, yy - len / 2 - 0.08, pz);
      anims.sway.push({ obj: chime, axis: 'z', base: 0, amp: 0.16, speed: 1.5 + i * 0.3 + k * 0.2, phase: i * 2 + k });
      beamBetween(g, [px, yy, pz], [px, yy - 0.08, pz], 0.006, gold, 4);
    }
  }
  // 塔脚的小石灯
  for (let i = 0; i < 5; i++) {
    const a = i * TAU / 5 + 0.4;
    const st = addMesh(g, new THREE.CylinderGeometry(0.14, 0.19, 0.17, 7), std(i % 2 ? '#e9dcc0' : '#d9cfb4', { roughness: 0.92, flatShading: true }), Math.cos(a) * 0.65, 0.11, Math.sin(a) * 0.65);
    st.rotation.y = a;
  }
  return { group: g };
}

// ── 植被：实例化的树、草、花、灌木与岩石 ───────────────────────────────────
function buildVegetation(root, paths, atmo) {
  const group = new THREE.Group();
  group.name = 'vegetation';
  root.add(group);
  const gardenLoc = LOCATIONS.find((l) => l.id === 'garden');
  const obstacles = LOCATIONS.map((l) => ({ x: l.x, z: l.z, r: l.obstacle })).concat([{ x: gardenLoc.x - 2.45, z: gardenLoc.z + 1.05, r: 1.1 }]);
  const samples = paths.samples;
  const rng = seeded(20261220);
  const rand = (a, b) => a + (b - a) * rng();
  const distPath = (x, z) => {
    let m = Infinity;
    for (let i = 0; i < samples.length; i++) {
      const dx = x - samples[i][0], dz = z - samples[i][1];
      const d = dx * dx + dz * dz;
      if (d < m) m = d;
    }
    return Math.sqrt(m);
  };
  const allowed = (x, z, margin = 0.5, edge = 0.88) => {
    const nx = x / ISLAND.rx, nz = (z - ISLAND.cz) / ISLAND.rz;
    if (nx * nx + nz * nz > edge * edge) return false;
    if (Math.hypot(x, z + 1) < 8.9) return false;
    for (const o of obstacles) if (Math.hypot(x - o.x, z - o.z) < o.r + margin) return false;
    if (distPath(x, z) < 1.15 + margin) return false;
    return true;
  };
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  // 树：树冠用实例化的二十面体团，树干用实例化圆柱
  const canopyGeo = new THREE.IcosahedronGeometry(1, 1);
  const canopyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88, metalness: 0, flatShading: true });
  const trunkGeo = new THREE.CylinderGeometry(0.6, 0.92, 1, 7);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, flatShading: true });
  const canopyData = [], trunkData = [];
  const leafPalettes = [
    ['#2b936c', '#42b27a', '#70cd82', '#9ade87', '#5ab997'],
    ['#2e8f6d', '#4caf7c', '#7ccd80', '#b0e18c', '#53b09d'],
    ['#3f9c76', '#68c58d', '#8dda8e', '#c4e9a5', '#7bc9ad'],
    ['#2c8e68', '#48a77a', '#79c982', '#a6db84', '#62b895'],
  ];
  const blossomTree = new Set([3, 8, 13]);
  const treePositions = [];
  let tries = 0;
  while (treePositions.length < 13 && tries++ < 600) {
    const a = rand(0, TAU), rad = Math.sqrt(rand(0.22, 1)) * 0.89;
    const x = Math.cos(a) * ISLAND.rx * rad, z = ISLAND.cz + Math.sin(a) * ISLAND.rz * rad;
    if (!allowed(x, z, 1.75, 0.9)) continue;
    if (treePositions.some(([px, pz]) => Math.hypot(px - x, pz - z) < 4.2)) continue;
    treePositions.push([x, z]);
  }
  treePositions.forEach(([x, z], ti) => {
    const h = rand(2.3, 3.6), r = rand(0.95, 1.45);
    const isBlossom = blossomTree.has(ti);
    const pal = leafPalettes[ti % leafPalettes.length];
    // 树干
    dummy.position.set(x, h * 0.34, z);
    dummy.rotation.set(rand(-0.06, 0.06), rand(0, TAU), rand(-0.06, 0.06));
    dummy.scale.set(rand(0.22, 0.36), h * 0.68, rand(0.22, 0.36));
    dummy.updateMatrix();
    trunkData.push({ matrix: dummy.matrix.clone(), color: new THREE.Color(['#ae8a63', '#b9966c', '#9c805e', '#c3a176'][ti % 4]) });
    // 树冠团
    const n = 5 + (ti % 3);
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * TAU + rand(-0.3, 0.3);
      const rr = i === 0 ? 0 : r * rand(0.25, 0.62);
      const bx = x + Math.cos(ang) * rr, bz = z + Math.sin(ang) * rr;
      const by = h * 0.68 + (i === 0 ? r * 0.5 : rand(0.05, r * 0.62));
      const bs = r * (i === 0 ? 0.68 : rand(0.34, 0.52));
      dummy.position.set(bx, by, bz);
      dummy.rotation.set(rand(0, 1), rand(0, TAU), rand(0, 1));
      dummy.scale.set(bs, bs * rand(0.65, 0.85), bs);
      dummy.updateMatrix();
      let c;
      if (isBlossom) c = ['#f0b2aa', '#ffd2c3', '#f5c3b3', '#8ed39a', '#ffe1d1'][(i + ti) % 5];
      else c = pal[(i + ti) % pal.length];
      canopyData.push({ matrix: dummy.matrix.clone(), color: new THREE.Color(c) });
    }
  });
  const canopy = new THREE.InstancedMesh(canopyGeo, canopyMat, canopyData.length);
  canopyData.forEach((d, i) => { canopy.setMatrixAt(i, d.matrix); canopy.setColorAt(i, d.color); });
  canopy.instanceMatrix.needsUpdate = true; if (canopy.instanceColor) canopy.instanceColor.needsUpdate = true;
  canopy.castShadow = true; canopy.receiveShadow = false; canopy.frustumCulled = false;
  group.add(canopy);
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, trunkData.length);
  trunkData.forEach((d, i) => { trunks.setMatrixAt(i, d.matrix); trunks.setColorAt(i, d.color); });
  trunks.instanceMatrix.needsUpdate = true; if (trunks.instanceColor) trunks.instanceColor.needsUpdate = true;
  trunks.castShadow = true; trunks.frustumCulled = false;
  group.add(trunks);

  // 灌木
  const shrubData = [];
  tries = 0;
  while (shrubData.length < 28 && tries++ < 500) {
    const a = rand(0, TAU), rad = Math.sqrt(rand(0.1, 1)) * 0.88;
    const x = Math.cos(a) * ISLAND.rx * rad, z = ISLAND.cz + Math.sin(a) * ISLAND.rz * rad;
    if (!allowed(x, z, 0.3, 0.9)) continue;
    const s = rand(0.35, 0.82);
    dummy.position.set(x, s * 0.48, z);
    dummy.rotation.set(rand(0, 1), rand(0, TAU), rand(0, 1));
    dummy.scale.set(s, s * rand(0.6, 0.85), s);
    dummy.updateMatrix();
    shrubData.push({ matrix: dummy.matrix.clone(), color: new THREE.Color(['#3d9b70', '#55b57c', '#7dcb82', '#a0da8b', '#5bb596'][Math.floor(rand(0, 5))]) });
  }
  const shrubs = new THREE.InstancedMesh(canopyGeo, canopyMat, shrubData.length);
  shrubData.forEach((d, i) => { shrubs.setMatrixAt(i, d.matrix); shrubs.setColorAt(i, d.color); });
  shrubs.instanceMatrix.needsUpdate = true; if (shrubs.instanceColor) shrubs.instanceColor.needsUpdate = true;
  shrubs.castShadow = true; shrubs.frustumCulled = false;
  group.add(shrubs);

  // 草叶：小锥形簇
  const grassGeo = new THREE.ConeGeometry(0.1, 0.5, 3);
  grassGeo.translate(0, 0.25, 0);
  const grassMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, flatShading: true });
  const grassData = [];
  tries = 0;
  while (grassData.length < 470 && tries++ < 3000) {
    const a = rand(0, TAU), rad = Math.sqrt(rand(0.02, 1)) * 0.92;
    const x = Math.cos(a) * ISLAND.rx * rad, z = ISLAND.cz + Math.sin(a) * ISLAND.rz * rad;
    if (Math.hypot(x, z + 1) < 8.75) continue;
    if (!allowed(x, z, 0.12, 0.92)) continue;
    dummy.position.set(x, 0.01, z);
    dummy.rotation.set(rand(-0.15, 0.15), rand(0, TAU), rand(-0.18, 0.18));
    const sc = rand(0.55, 1.45);
    dummy.scale.set(rand(0.7, 1.3), sc, rand(0.7, 1.3));
    dummy.updateMatrix();
    grassData.push({ matrix: dummy.matrix.clone(), color: new THREE.Color(['#4aad72', '#67c57d', '#8ed684', '#a8df86', '#3e9f71', '#74c98d'][Math.floor(rand(0, 6))]) });
  }
  const grass = new THREE.InstancedMesh(grassGeo, grassMat, grassData.length);
  grassData.forEach((d, i) => { grass.setMatrixAt(i, d.matrix); grass.setColorAt(i, d.color); });
  grass.instanceMatrix.needsUpdate = true; if (grass.instanceColor) grass.instanceColor.needsUpdate = true;
  grass.frustumCulled = false;
  group.add(grass);

  // 小花：珊瑚、奶白、鹅黄、湖蓝
  const flowerGeo = new THREE.IcosahedronGeometry(0.085, 0);
  const flowerMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, flatShading: true });
  const flowerCols = ['#ff9e86', '#ffe7a0', '#fff8ea', '#ffc1c6', '#8fe4dc', '#d6b3ec'];
  const flowerData = [];
  tries = 0;
  while (flowerData.length < 120 && tries++ < 1700) {
    const a = rand(0, TAU), rad = Math.sqrt(rand(0.08, 1)) * 0.9;
    const x = Math.cos(a) * ISLAND.rx * rad, z = ISLAND.cz + Math.sin(a) * ISLAND.rz * rad;
    if (!allowed(x, z, 0.1, 0.91)) continue;
    dummy.position.set(x, rand(0.18, 0.32), z);
    dummy.rotation.set(0, rand(0, TAU), 0);
    dummy.scale.setScalar(rand(0.7, 1.25));
    dummy.updateMatrix();
    flowerData.push({ matrix: dummy.matrix.clone(), color: new THREE.Color(flowerCols[Math.floor(rand(0, flowerCols.length))]) });
  }
  const flowers = new THREE.InstancedMesh(flowerGeo, flowerMat, flowerData.length);
  flowerData.forEach((d, i) => { flowers.setMatrixAt(i, d.matrix); flowers.setColorAt(i, d.color); });
  flowers.instanceMatrix.needsUpdate = true; if (flowers.instanceColor) flowers.instanceColor.needsUpdate = true;
  flowers.frustumCulled = false;
  group.add(flowers);

  // 岩石：岛缘与草坡
  const rockGeo = new THREE.IcosahedronGeometry(1, 0);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: true });
  const rockCols = ['#bfb89f', '#d8ccad', '#9da993', '#82a18c', '#e6dcc0'];
  const rockData = [];
  tries = 0;
  while (rockData.length < 26 && tries++ < 400) {
    const a = rand(0, TAU), rad = rand(0.5, 0.96);
    const x = Math.cos(a) * ISLAND.rx * rad, z = ISLAND.cz + Math.sin(a) * ISLAND.rz * rad;
    const nearEdge = rad > 0.78;
    if (!nearEdge && !allowed(x, z, 0.25, 0.9)) continue;
    if (obstacles.some((o) => Math.hypot(x - o.x, z - o.z) < o.r + 0.35)) continue;
    if (distPath(x, z) < 1.25) continue;
    const s = rand(0.18, nearEdge ? 0.65 : 0.42);
    dummy.position.set(x, s * 0.28, z);
    dummy.rotation.set(rand(0, 2), rand(0, TAU), rand(0, 2));
    dummy.scale.set(s * rand(0.8, 1.5), s * rand(0.55, 0.95), s * rand(0.8, 1.4));
    dummy.updateMatrix();
    rockData.push({ matrix: dummy.matrix.clone(), color: new THREE.Color(rockCols[Math.floor(rand(0, rockCols.length))]) });
  }
  const rocks = new THREE.InstancedMesh(rockGeo, rockMat, rockData.length);
  rockData.forEach((d, i) => { rocks.setMatrixAt(i, d.matrix); rocks.setColorAt(i, d.color); });
  rocks.instanceMatrix.needsUpdate = true; if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;
  rocks.castShadow = true; rocks.frustumCulled = false;
  group.add(rocks);

  // 大叶植物：几丛蕉叶，给花园与边缘一点热带感
  const leafShape = new THREE.Shape();
  leafShape.moveTo(0, 0);
  leafShape.bezierCurveTo(0.22, 0.2, 0.34, 0.58, 0.22, 0.92);
  leafShape.bezierCurveTo(0.12, 1.05, 0.02, 1.08, 0, 1.1);
  leafShape.bezierCurveTo(-0.05, 1.02, -0.16, 0.96, -0.22, 0.76);
  leafShape.bezierCurveTo(-0.3, 0.46, -0.22, 0.18, 0, 0);
  const leafGeo = new THREE.ShapeGeometry(leafShape, 10);
  const bigLeafMat1 = std('#3e9e70', { roughness: 0.76, side: THREE.DoubleSide });
  const bigLeafMat2 = std('#6bcb86', { roughness: 0.76, side: THREE.DoubleSide });
  const bigLeafMat3 = std('#a1df87', { roughness: 0.8, side: THREE.DoubleSide });
  const bigLeaves = [
    [-12.65, 7.45, 1.25], [-5.75, 10.7, 0.9], [-12.9, 2.0, 1.15], [6.7, 8.25, 0.95],
    [12.9, 8.6, 1.2], [-5.15, -8.15, 1.15], [7.2, -7.9, 0.95],
    [14.0, -2.8, 1.05], [-14.35, -2.3, 1.05], [4.2, -8.9, 0.95],
  ].map(([x, z, sc]) => [x * LAYOUT_SCALE, 0.2 + (z - 0.2) * LAYOUT_SCALE, sc]);
  for (const [bx, bz, sc] of bigLeaves) {
    const p = new THREE.Group(); p.position.set(bx, 0, bz);
    const rng2 = seeded(Math.round(bx * 31 + bz * 17 + 99));
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU + rng2() * 0.4;
      const L = (0.7 + rng2() * 0.35) * sc;
      const leaf = addMesh(p, leafGeo, [bigLeafMat1, bigLeafMat2, bigLeafMat3][i % 3], Math.cos(a) * 0.12, 0.28 + i * 0.02, Math.sin(a) * 0.12);
      leaf.scale.set(0.92 * sc, L, 1);
      leaf.rotation.y = -a;
      leaf.rotation.x = -0.55 - rng2() * 0.28;
      leaf.castShadow = true;
    }
    addMesh(p, new THREE.CylinderGeometry(0.04, 0.075, 0.6, 6), std('#5b9a6e', { roughness: 0.86 }), 0, 0.3, 0).rotation.z = 0.08;
    group.add(p);
  }
  return { group, canopy, trunks, grass, flowers, shrubs, rocks };
}

// ── 页鲼、气泡、流萤与游页 ─────────────────────────────────────────────────
function makePageRayMat() {
  return new THREE.MeshStandardMaterial({
    color: '#f1fffc', emissive: new THREE.Color('#8cf5ff'), emissiveIntensity: 0.5,
    roughness: 0.32, metalness: 0.05, transparent: true, opacity: 0.92,
    side: THREE.DoubleSide, depthWrite: false,
  });
}

function buildPageRay(scale, variant) {
  const g = new THREE.Group();
  const mat = makePageRayMat();
  const accent = new THREE.MeshStandardMaterial({
    color: variant ? '#bff6ff' : '#fff3c8', emissive: new THREE.Color(variant ? '#7ae8ff' : '#ffd992'),
    emissiveIntensity: 0.55, roughness: 0.35, transparent: true, opacity: 0.82, side: THREE.DoubleSide, depthWrite: false,
  });
  const sh = new THREE.Shape();
  sh.moveTo(0, 0.33);
  sh.bezierCurveTo(0.24, 0.52, 0.58, 0.52, 0.92, 0.43);
  sh.bezierCurveTo(1.36, 0.34, 1.76, 0.1, 1.95, -0.1);
  sh.bezierCurveTo(1.48, -0.24, 0.96, -0.34, 0.5, -0.31);
  sh.bezierCurveTo(0.22, -0.28, 0.07, -0.18, 0, -0.12);
  sh.closePath();
  const wingGeo = new THREE.ShapeGeometry(sh, 12);
  const wl = addMesh(g, wingGeo, mat, 0, 0, 0);
  wl.rotation.x = -Math.PI / 2; wl.renderOrder = 3;
  const wr = addMesh(g, wingGeo, mat, 0, 0, 0);
  wr.rotation.x = -Math.PI / 2; wr.scale.x = -1; wr.renderOrder = 3;
  // 翼脉
  for (const side of [1, -1]) {
    const vein = addMesh(g, new THREE.BoxGeometry(1.45, 0.012, 0.025), accent, side * 0.78, 0.022, -0.05);
    vein.rotation.y = side * 0.2;
  }
  const body = addMesh(g, new THREE.SphereGeometry(0.24, 12, 8), std('#f7fffb', { roughness: 0.28, metalness: 0.05, emissive: new THREE.Color('#9df6ff'), emissiveIntensity: 0.4 }), 0, 0.02, 0.05);
  body.scale.set(0.62, 0.34, 1.35);
  // 尾
  const tail = addMesh(g, new THREE.CylinderGeometry(0.015, 0.06, 1.15, 6), accent, 0, 0.02, 0.9);
  tail.rotation.x = Math.PI / 2 - 0.12;
  // 两根小头须
  for (const sx of [-0.11, 0.11]) {
    const wh = addMesh(g, new THREE.CylinderGeometry(0.008, 0.014, 0.45, 5), accent, sx, 0.02, -0.36);
    wh.rotation.x = Math.PI / 2 + 0.28; wh.rotation.z = sx * 1.4;
  }
  g.scale.setScalar(scale);
  g.userData = { mat, accent };
  return g;
}

function buildLife(root, atmo, anims) {
  const group = new THREE.Group();
  group.name = 'air-life';
  root.add(group);
  const rng = seeded(5521);

  // 页鲼
  const raySpecs = [
    { rx: 15.5, rz: 10.8, cy: 7.2, speed: 0.16, phase: 0.2, scale: 1.15 },
    { rx: 13.2, rz: 10.2, cy: 9.6, speed: -0.2, phase: 2.3, scale: 0.95 },
    { rx: 17.0, rz: 11.5, cy: 11.8, speed: 0.13, phase: 4.0, scale: 1.0 },
    { rx: 11.8, rz: 9.2, cy: 12.6, speed: 0.23, phase: 1.1, scale: 0.82 },
    { rx: 16.2, rz: 9.8, cy: 5.6, speed: -0.15, phase: 3.3, scale: 0.9 },
    { rx: 12.6, rz: 11.8, cy: 14.1, speed: 0.18, phase: 5.2, scale: 1.05 },
    { rx: 18.5, rz: 12.2, cy: 8.5, speed: -0.12, phase: 1.9, scale: 0.78 },
  ];
  const rays = raySpecs.map((sp, i) => {
    const g = buildPageRay(sp.scale, i % 2 === 0);
    g.position.set(Math.cos(sp.phase) * sp.rx, sp.cy, -1 + Math.sin(sp.phase) * sp.rz);
    group.add(g);
    return { g, ...sp, baseScale: sp.scale };
  });

  // 气泡
  const bubbleMat = new THREE.SpriteMaterial({ map: TEX.bubble, transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false, color: 0xffffff, fog: false });
  const bubbles = [];
  for (let i = 0; i < 24; i++) {
    const sp = new THREE.Sprite(bubbleMat);
    const a = rng() * TAU, rad = 3 + rng() * 13;
    sp.position.set(Math.cos(a) * rad, 0.8 + rng() * 8.5, Math.sin(a) * rad - 2);
    const sc = 0.26 + rng() * 0.8;
    sp.scale.set(sc, sc, 1);
    sp.renderOrder = 5;
    group.add(sp);
    bubbles.push({ sp, baseX: sp.position.x, baseZ: sp.position.z, speed: 0.18 + rng() * 0.35, phase: rng() * TAU, baseY: sp.position.y, sway: 0.3 + rng() * 0.7 });
  }

  // 流萤（夜）与花粉（昼）
  const makeMotes = (count, color, size, area) => {
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const a = rng() * TAU, rad = Math.sqrt(rng()) * area.r;
      pos[i * 3] = Math.cos(a) * rad;
      pos[i * 3 + 1] = area.y0 + rng() * (area.y1 - area.y0);
      pos[i * 3 + 2] = area.z + Math.sin(a) * rad;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({ map: TEX.glow, color, size, sizeAttenuation: true, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    group.add(pts);
    return pts;
  };
  const fireflies = makeMotes(80, '#d6ffb0', 0.42, { r: 15, y0: 0.5, y1: 5.6, z: -2 });
  const pollen = makeMotes(100, '#fff4c6', 0.26, { r: 11, y0: 1.2, y1: 10.5, z: -2 });
  // 游页：可拾起的六张
  const noteTex = makeTex(128, 160, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    c.save(); c.translate(w / 2, h / 2); c.rotate(-0.08); c.translate(-w / 2, -h / 2);
    c.fillStyle = '#fffbe9'; c.beginPath(); c.roundRect(11, 10, w - 22, h - 20, 8); c.fill();
    c.strokeStyle = 'rgba(83,160,152,0.5)'; c.lineWidth = 2; c.stroke();
    c.strokeStyle = 'rgba(46,107,108,0.55)'; c.lineWidth = 3.5; c.lineCap = 'round';
    for (let i = 0; i < 5; i++) { c.beginPath(); c.moveTo(27, 42 + i * 18); c.lineTo(96 - (i % 2) * 16, 42 + i * 18); c.stroke(); }
    c.fillStyle = '#f1b75c'; c.beginPath(); c.arc(91, 122, 13, 0, TAU); c.fill();
    c.fillStyle = '#fffdf3'; c.font = '700 17px "Songti SC", "STSong", serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('页', 91, 123);
    c.restore();
  });
  const noteMat = new THREE.MeshBasicMaterial({ map: noteTex, transparent: true, side: THREE.DoubleSide, toneMapped: false, depthWrite: false });
  const loose = {};
  for (const p of LOOSE_PAGES) {
    const pg = new THREE.Group();
    pg.position.set(p.x, 0.04, p.z);
    pg.userData.pageId = p.id;
    const ring = addMesh(pg, new THREE.RingGeometry(0.36, 0.46, 26), basic('#c2fff6', { transparent: true, opacity: 0.62, side: THREE.DoubleSide, toneMapped: false }), 0, 0.06, 0);
    ring.rotation.x = -Math.PI / 2;
    const ring2 = addMesh(pg, new THREE.RingGeometry(0.6, 0.64, 26), basic('#ffeeaa', { transparent: true, opacity: 0.34, side: THREE.DoubleSide, toneMapped: false }), 0, 0.055, 0);
    ring2.rotation.x = -Math.PI / 2;
    const shaft = addMesh(pg, new THREE.CylinderGeometry(0.05, 0.22, 1.5, 10, 1, true), basic('#d8fff7', { transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending }), 0, 0.82, 0);
    shaft.renderOrder = 2;
    const note = addMesh(pg, new THREE.PlaneGeometry(0.46, 0.58), noteMat, 0, 1.02, 0);
    note.renderOrder = 4;
    atmo.addGlowSprite(pg, 0, 1.02, 0, { scale: 1.7, color: '#fff3bf', base: 0.55 });
    group.add(pg);
    loose[p.id] = { group: pg, note, ring, ring2, shaft };
  }

  function update(dt, t, tone) {
    for (const r of rays) {
      const a = t * r.speed + r.phase;
      const x = Math.cos(a) * r.rx, z = -1 + Math.sin(a) * r.rz;
      const dx = -Math.sin(a) * r.rx * r.speed, dz = Math.cos(a) * r.rz * r.speed;
      r.g.position.set(x, r.cy + Math.sin(a * 2 + r.phase) * 0.6, z);
      r.g.rotation.y = Math.atan2(-dx, -dz);
      r.g.rotation.z = Math.sin(a * 2 + r.phase) * 0.12;
      r.g.rotation.x = Math.sin(a * 1.5 + r.phase) * 0.04;
      r.g.scale.set(r.baseScale, r.baseScale * (0.88 + 0.12 * Math.sin(t * 2.4 + r.phase)), r.baseScale);
      const glow = 0.5 + (tone?.rayGlow ?? 0.7) * 0.7;
      r.g.userData.mat.emissiveIntensity = 0.28 + glow * 0.42;
      r.g.userData.accent.emissiveIntensity = 0.35 + glow * 0.5;
    }
    for (const b of bubbles) {
      b.sp.position.y += dt * b.speed * 0.5;
      if (b.sp.position.y > 10.5) b.sp.position.y = 0.6 + (b.baseY % 1.2);
      b.sp.position.x = b.baseX + Math.sin(t * 0.55 + b.phase) * b.sway;
      b.sp.position.z = b.baseZ + Math.cos(t * 0.37 + b.phase) * b.sway * 0.6;
    }
    bubbleMat.opacity = 0.16 + (tone?.bubble ?? 0.5) * 0.58;
    fireflies.material.opacity = (tone?.firefly ?? 0.1) * 0.95;
    fireflies.rotation.y = Math.sin(t * 0.05) * 0.15;
    pollen.material.opacity = 0.08 + (tone?.pollen ?? 0.35) * 0.7;
    pollen.position.y = Math.sin(t * 0.16) * 0.25;
    for (const [id, o] of Object.entries(loose)) {
      if (!o.group.visible) continue;
      o.note.position.y = 1.03 + Math.sin(t * 1.25 + id.length) * 0.08;
      o.note.rotation.y = t * 0.55 + id.length;
      o.note.rotation.z = Math.sin(t * 1.1) * 0.08;
      o.ring.scale.setScalar(1 + Math.sin(t * 1.4 + id.length) * 0.08);
      o.ring2.scale.setScalar(1 + Math.sin(t * 1.0 + id.length + 1) * 0.06);
    }
  }
  return { group, rays, bubbles, fireflies, pollen, loose, update };
}

// ── 组装整个世界 ────────────────────────────────────────────────────────────
export function createWorldArt(scene, { renderer = null, camera = null, reducedMotion = false } = {}) {
  ensureTextures();
  const root = new THREE.Group();
  root.name = 'qilan-world';
  scene.add(root);
  const atmo = buildAtmosphere(scene, renderer);
  const anims = { sway: [], orbs: [], shaders: [], floaters: [] };
  const terrain = buildTerrain(root);
  for (const fl of terrain.floaters) {
    anims.floaters.push({ obj: fl, baseY: fl.userData.baseY, amp: 0.38, speed: fl.userData.speed, phase: fl.userData.phase, baseRotY: 0, rotAmp: 0 });
  }
  const paths = buildPaths(root);
  const heart = buildHeart(atmo, anims);
  const academy = buildAcademy(atmo, anims);
  const atelier = buildAtelier(atmo, anims);
  const ledger = buildLedger(atmo, anims);
  const quiet = buildQuiet(atmo, anims);
  const garden = buildGarden(atmo, anims);
  const terrace = buildTerrace(atmo, anims);
  root.add(heart.group, academy.group, atelier.group, ledger.group, quiet.group, garden.group, terrace.group);
  const extras = buildDockAndWaterfall(atmo, anims);
  const windTower = buildWindChimeTower(atmo, anims);
  root.add(extras.group, windTower.group);
  const vegetation = buildVegetation(root, paths, atmo);
  const life = buildLife(root, atmo, anims);

  // 玩家
  const avatar = createAvatar({ palette: PALETTES.cheng });
  avatar.group.position.set(SPAWN.x, 0.085, SPAWN.z);
  avatar.group.rotation.y = Math.PI;
  root.add(avatar.group);

  // NPC：在各自潮窗前，见到阿澄会慢慢转过耳朵
  const npcDefs = [
    { id: 'tang', x: -9.72, z: 4.38, ry: 0.9 },
    { id: 'li', x: -8.0, z: 9.28, ry: 2.25 },
    { id: 'man', x: 0.88, z: -9.92, ry: 2.75 },
    { id: 'libo', x: 11.95, z: -4.45, ry: 0.45 },
    { id: 'wenyan', x: -9.52, z: -4.38, ry: 2.65 },
    { id: 'aguo', x: 5.35, z: 9.98, ry: 0.2 },
  ];
  const npcs = {};
  for (const d of npcDefs) {
    const a = createNpc(d.id);
    a.group.position.set(d.x, 0.08, d.z);
    a.group.rotation.y = d.ry;
    a.baseRy = d.ry; a.home = { x: d.x, z: d.z }; a.npcId = d.id; a.blend = 0;
    root.add(a.group);
    npcs[d.id] = a;
  }

  const pinAnchors = LOCATIONS.map((l) => ({ id: l.id, pos: new THREE.Vector3(l.x, l.pinY, l.z) }));
  // v1.6 场景实体：听潮埠旧木案（码头旁）也有一枚可走近/点击的锚点。
  pinAnchors.push({ id: 'desk', pos: new THREE.Vector3(DOCK.x - 1.3, 2.9, DOCK.z - 2.0) });
  const tempTarget = new THREE.Vector3();
  let moodTone = null;
  // 潮心树四季（v1.2）：只调树冠叶色与一点自发光，不动任何产出数值。
  const PHENO_LEAF_TINTS = [
    { deep: '#4a9c73', mid: '#6cc184', bright: '#95d98a', lime: '#cbe88f', aqua: '#70c7a3', sun: '#e5e690' },
    { deep: '#23886a', mid: '#3cae79', bright: '#65c982', lime: '#9ade87', aqua: '#45b497', sun: '#c8e694' },
    { deep: '#1e7c6c', mid: '#339a7c', bright: '#68b986', lime: '#c4d98c', aqua: '#3ba795', sun: '#e6d487' },
    { deep: '#416f73', mid: '#5b9188', bright: '#81ad9b', lime: '#b6c6a4', aqua: '#679c98', sun: '#c9c19f' },
  ];
  let phenoStage = -1;
  function applyPhenology(phase) {
    const stage = Math.min(3, Math.floor((Math.max(1, Number(phase) || 1) - 1) / 3));
    if (stage === phenoStage) return;
    phenoStage = stage;
    const tint = PHENO_LEAF_TINTS[stage];
    for (const k of Object.keys(heart.leafMats || {})) if (tint[k]) heart.leafMats[k].color.set(tint[k]);
    if (heart.leafMats?.sun) heart.leafMats.sun.emissiveIntensity = stage === 2 ? 0.14 : stage === 3 ? 0.04 : 0.08;
  }

  function update(dt, t, info = {}) {
    if (info.phase !== undefined) { moodTone = atmo.applyMood(info.phase, info.phaseT ?? 0); applyPhenology(info.phase); }
    else if (!moodTone) moodTone = atmo.applyMood(1, 0);
    atmo.update(dt, t, moodTone);
    for (const it of anims.sway) {
      if (it.obj.parent && it.obj.visible) it.obj.rotation[it.axis] = it.base + Math.sin(t * it.speed + it.phase) * it.amp;
    }
    // 潮眼三珠
    for (let i = 0; i < anims.orbs.length; i++) {
      const o = anims.orbs[i];
      const a = t * 0.32 + i * TAU / 3;
      o.position.set(Math.cos(a) * 2.25, 1.32 + Math.sin(t * 0.9 + i * 2.1) * 0.24, Math.sin(a) * 2.25);
    }
    for (const f of anims.floaters) {
      f.obj.position.y = f.baseY + Math.sin(t * f.speed + f.phase) * f.amp;
      if (f.baseRotY !== undefined) {
        f.obj.rotation.y = f.baseRotY + Math.sin(t * 0.4 + f.phase) * f.rotAmp;
        f.obj.rotation.z = Math.sin(t * 0.32 + f.phase) * 0.025;
      }
    }
    for (const mat of anims.shaders) mat.uniforms.uTime.value = t;
    // 机器人小动作
    for (const [id, r] of Object.entries(quiet.robots)) {
      if (id === 'ye') {
        const w = r.userData.wings || [];
        w.forEach((p, i) => { p.rotation.z = 0.32 * (i ? 1 : -1) + Math.sin(t * 8.0 + i) * 0.28; });
      } else if (id === 'yan') {
        r.position.y = 0.16 + Math.sin(t * 1.2 + 1) * 0.015;
        if (r.userData.head) r.userData.head.rotation.y = Math.sin(t * 0.7) * 0.16;
      } else if (id === 'ting') {
        r.rotation.y = Math.sin(t * 0.48) * 0.1;
      }
    }
    // NPC 轻呼吸与朝向
    for (const a of Object.values(npcs)) {
      let targetRy = a.baseRy;
      if (info.avatarPos) {
        const dx = info.avatarPos.x - a.home.x, dz = info.avatarPos.z - a.home.z;
        const d = Math.hypot(dx, dz);
        if (d < 6.5) targetRy = Math.atan2(dx, dz);
      }
      let diff = targetRy - a.group.rotation.y;
      while (diff > Math.PI) diff -= TAU;
      while (diff < -Math.PI) diff += TAU;
      a.group.rotation.y += diff * Math.min(1, dt * 2.2);
      a.update(dt, { moving: false });
    }
    life.update(dt, t, moodTone);
  }

  function setCollectedPages(ids) {
    const set = new Set(ids || []);
    for (const [id, o] of Object.entries(life.loose)) o.group.visible = !set.has(id);
  }

  return {
    root, atmo, anims, paths, avatar, npcs, life, vegetation, extras, terrain,
    landmarks: { heart, academy, atelier, ledger, quiet, garden, terrace, windTower },
    pinAnchors, update, setCollectedPages, applyMood: atmo.applyMood,
    getTone: () => moodTone,
    getPheno: () => phenoStage,
    getRays: () => life.rays.length,
  };
}

export { buildTerrain, buildPaths, buildAtmosphere, textPlaque, addMesh, std, phong, basic, setShadow, TEX, ensureTextures, seeded, rr, pick, TAU, ISLAND, DOCK };
