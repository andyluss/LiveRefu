// 《金稔纪 · 万穗长明》主屏 3D —— 天地与四野
// 浮空台地（地形 / 崖壁 / 云海）、层叠远山、田埂小路、麦浪之外的地被（草、野花、树、石、
// 草垛、稻草人、风车、菜圃、角蹄兽、晒谷场）。全部静态合批或 InstancedMesh。
import * as THREE from '../../vendor/three.module.js';
import {
  TAU, clamp, lerp, smoothstep, makeRng, rr, pick, fbm, valueNoise,
  GeoBag, addBox, addCyl, addCone, addSphere, addIco, addDodeca, addTorus, addBeam, addTube, addQuad,
  TERRAIN, rimBoundary, terrainHeight, ribbonGeometry, patchGeometry, roundedFieldOutline,
  createWindMaterial, createRadialTexture, makeCloudTexture,
} from './farm-utils.js';
import { FIELD_LAYOUT, FIELD_IDS, buildBladeTuft } from './farm-crops.js';

const C = (h) => new THREE.Color(h);

// ---------- 小路走向（世界 x,z）；草地撒点也用它避让 ----------
export const PATH_DEFS = [
  { name: 'home-back', width: 0.72, color: '#d5b279', pts: [[-9.42, -4.36], [-9.9, -3.55], [-9.7, -2.95], [-9.15, -2.62], [-8.35, -2.5], [-7.4, -2.42], [-6.6, -2.45], [-5.8, -2.95], [-5.1, -3.4], [-4.4, -3.74], [-2.2, -3.9], [-0.2, -3.88], [1.6, -3.78], [3.4, -3.86], [4.7, -3.55], [5.65, -2.66], [6.16, -1.33], [6.62, 0.2], [6.9, 1.9], [7.02, 3.3], [7.14, 4.02], [7.5, 4.52], [8.3, 4.78], [9.2, 4.74], [10.0, 4.55], [10.55, 4.05], [10.92, 3.4]] },
  { name: 'watch', width: 0.64, color: '#cdb07d', pts: [[12.62, 0.8], [13.0, -1.0], [13.32, -3.3], [13.28, -5.8], [12.68, -7.72], [11.76, -8.9], [10.98, -9.6]], climb: true },
  { name: 'seed', width: 0.68, color: '#d2b17c', pts: [[-13.35, -5.05], [-13.92, -6.9], [-13.72, -9.0], [-12.62, -10.22], [-11.3, -10.82], [-10.05, -10.78], [-9.15, -10.42], [-8.95, -9.92]], climb: true },
  { name: 'mill', width: 0.56, color: '#d0ad76', pts: [[-9.72, -4.51], [-10.25, -3.6], [-10.55, -2.4], [-10.6, -1.2], [-10.5, 0.2]], climb: false },
  { name: 'veg', width: 0.56, color: '#d4b27c', pts: [[5.0, 6.6], [4.78, 7.8], [4.5, 9.0], [4.25, 9.95], [4.1, 10.2]] },
  { name: 'bridge-east', width: 0.62, color: '#d5b279', pts: [[6.9, 4.55], [7.5, 4.52], [8.3, 4.78], [9.2, 4.74], [10.0, 4.55]] },
];
// 每段路的采样点（用于草地避让）
const pathPts = [];
for (const p of PATH_DEFS) {
  const { samples } = (() => {
    const curve = new THREE.CatmullRomCurve3(p.pts.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'catmullrom', 0.5);
    return { samples: curve.getSpacedPoints(Math.max(12, p.pts.length * 5)) };
  })();
  for (const s of samples) pathPts.push({ x: s.x, z: s.z, w: p.width });
}

// 水渠走向（与 farm-landmarks 共用；草地避让用）
export const CANAL_SPRING = [[8.35, -8.9], [8.1, -7.9], [7.55, -6.7], [7.05, -5.9]];
export const CANAL_MAIN = [[7.0, -5.98], [6.2, -5.6], [4.2, -4.95], [1.8, -4.78], [-0.9, -4.95], [-3.6, -5.2], [-5.8, -4.9], [-7.4, -4.0], [-8.4, -2.8], [-8.9, -1.0], [-9.0, 1.0], [-9.0, 3.0], [-9.0, 4.8], [-8.4, 7.2], [-7.0, 9.4], [-5.5, 11.6]];
export const CANAL_BRANCH = [[4.2, -4.95], [5.6, -4.62], [6.8, -3.8], [7.52, -2.3], [7.7, -0.4], [7.76, 1.6], [7.78, 3.6], [7.92, 5.4], [7.8, 7.2], [7.1, 9.2], [6.2, 11.1]];

function distToPolyline(x, z, pts, stride = 2) {
  let best = 1e9;
  for (let i = 0; i < pts.length - stride; i += stride) {
    const ax = pts[i][0], az = pts[i][1], bx = pts[i + stride][0], bz = pts[i + stride][1];
    const dx = bx - ax, dz = bz - az;
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
    const d = Math.hypot(x - (ax + dx * t), z - (az + dz * t));
    if (d < best) best = d;
  }
  return best;
}
function distToPathPts(x, z) {
  let best = 1e9;
  for (let i = 0; i < pathPts.length; i += 2) {
    const p = pathPts[i];
    const d = Math.hypot(x - p.x, z - p.z) - p.w * 0.5;
    if (d < best) best = d;
  }
  return best;
}

// 草地/花避让区
function blockedGrass(x, z) {
  // 五块田（外扩 0.3）
  for (const id of FIELD_IDS) {
    const L = FIELD_LAYOUT[id];
    const c = Math.cos(L.ry), s = Math.sin(L.ry);
    const lx = (x - L.x) * c - (z - L.z) * s;   // 反旋转
    const lz = (x - L.x) * s + (z - L.z) * c;
    if (Math.abs(lx) < L.w / 2 + 0.28 && Math.abs(lz) < L.d / 2 + 0.28) return true;
  }
  // 建筑与院落
  if (x > -14.2 && x < -7.0 && z > -10.2 && z < -3.9) return true;       // 长明灶
  if (x > -10.6 && x < -6.7 && z > -13.4 && z < -9.7) return true;       // 留种祠（新址）
  if (x > -14.8 && x < -10.6 && z > -13.5 && z < -10.4) return true;     // 灯穗树
  if (x > 8.3 && x < 13.9 && z > -0.6 && z < 5.8) return true;           // 金桥墟
  if (Math.hypot(x - 10.6, z + 10.0) < 2.9) return true;                  // 望楼顶
  if (Math.hypot(x - 4.3, z - 6.3) < 2.25) return true;                   // 晒场
  if (x > 2.0 && x < 5.9 && z > 8.9 && z < 11.7) return true;             // 菜圃
  if (x > 7.2 && x < 13.0 && z > 7.3 && z < 11.6) return true;            // 风车/前右草垛
  if (x > -14.6 && x < -9.8 && z > -2.2 && z < 1.8) return true;          // 磨坊
  // 水渠
  if (distToPolyline(x, z, CANAL_MAIN, 1) < 1.55) return true;
  if (distToPolyline(x, z, CANAL_SPRING, 1) < 1.1) return true;
  if (distToPolyline(x, z, CANAL_BRANCH, 1) < 1.25) return true;
  // 小路
  if (distToPathPts(x, z) < 0.1) return true;
  // 牧场
  if (Math.hypot((x - 1.6) / 1.9, (z + 10.6) / 1.25) < 1.0) return true;
  return false;
}

// ============================================================
// 1. 台地、崖壁、云海、远山
// ============================================================
export function buildEnvironment(ctx) {
  const { root, matteBag, snowBag } = ctx;

  // ---------- 地形网格（极坐标环） ----------
  const segA = 104, segR = 22;
  const pos = [], col = [], idx = [];
  const tmpC = new THREE.Color();
  const boundary = [];
  for (let j = 0; j < segA; j++) boundary.push(rimBoundary((j / segA) * TAU));
  for (let i = 0; i <= segR; i++) {
    const t = i / segR;
    const rr2 = Math.pow(t, 0.92);
    for (let j = 0; j < segA; j++) {
      const th = (j / segA) * TAU;
      const bs = boundary[j];
      const x = TERRAIN.cx + Math.cos(th) * TERRAIN.rx * bs * rr2;
      const z = TERRAIN.cz + Math.sin(th) * TERRAIN.rz * bs * rr2;
      const y = terrainHeight(x, z);
      pos.push(x, y, z);
      // 草地颜色
      const n1 = fbm(x * 0.24 + 2.1, z * 0.24 + 5.7, 3, 11);
      const n2 = fbm(x * 0.62 + 8.3, z * 0.62 + 3.1, 2, 21);
      tmpC.copy(C('#85924e')).lerp(C('#a79e58'), smoothstep(0.28, 0.72, n1));
      tmpC.lerp(C('#b79756'), smoothstep(0.56, 0.84, n2) * 0.58);
      // 雾岭高坡：草少石多
      const hillRock = smoothstep(1.7, 3.7, y);
      tmpC.lerp(C('#8a7c67'), hillRock * 0.74);
      tmpC.lerp(C('#a58a61'), smoothstep(0.9, 2.4, y) * 0.34);
      col.push(tmpC.r, tmpC.g, tmpC.b);
      if (i < segR) {
        const a = i * segA + j, b = i * segA + ((j + 1) % segA);
        const c = (i + 1) * segA + j, d = (i + 1) * segA + ((j + 1) % segA);
        idx.push(a, b, c, b, d, c);
      }
    }
  }
  const terrGeo = new THREE.BufferGeometry();
  terrGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  terrGeo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  terrGeo.setIndex(idx);
  terrGeo.computeVertexNormals();
  const terrainMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.97, metalness: 0, flatShading: true });
  const terrain = new THREE.Mesh(terrGeo, terrainMat);
  terrain.name = 'terrain';
  terrain.receiveShadow = true;
  root.add(terrain);

  // ---------- 崖壁（浮空台地的切面） ----------
  const nLev = 7;
  const lv = [
    { s: 1.0, t: 0.0 }, { s: 0.994, t: 0.1 }, { s: 0.98, t: 0.24 }, { s: 0.955, t: 0.43 },
    { s: 0.918, t: 0.63 }, { s: 0.872, t: 0.82 }, { s: 0.81, t: 1.0 },
  ];
  const bandCols = ['#8c6a43', '#9a7449', '#8d7860', '#746756', '#584e45', '#3e3732'];
  const cpos = [], ccol = [];
  const cb = [];
  for (let j = 0; j < segA; j++) {
    const th = (j / segA) * TAU;
    const bs = boundary[j];
    cb.push({ x: TERRAIN.cx + Math.cos(th) * TERRAIN.rx * bs, z: TERRAIN.cz + Math.sin(th) * TERRAIN.rz * bs, th });
  }
  const cliffPoint = (j, k) => {
    const b = cb[j % segA];
    const l = lv[k];
    const wob = 1 + 0.014 * Math.sin(j * 0.55 + k * 1.8) + 0.012 * Math.sin(j * 1.3 - k * 0.7);
    const x = TERRAIN.cx + (b.x - TERRAIN.cx) * l.s * wob;
    const z = TERRAIN.cz + (b.z - TERRAIN.cz) * l.s * wob;
    const yTop = terrainHeight(b.x, b.z) - 0.03;
    let y = lerp(yTop, -5.5 - 0.25 * Math.sin(j * 0.4), l.t);
    y += Math.sin(j * 0.9 + k * 2.4) * 0.1 * l.t;
    return [x, y, z];
  };
  const pushCliffTri = (a, b, c, shade) => {
    cpos.push(...a, ...b, ...c);
    ccol.push(shade.r, shade.g, shade.b, shade.r, shade.g, shade.b, shade.r, shade.g, shade.b);
  };
  for (let k = 0; k < nLev - 1; k++) {
    for (let j = 0; j < segA; j++) {
      const a = cliffPoint(j, k), b = cliffPoint(j + 1, k), c = cliffPoint(j, k + 1), d = cliffPoint(j + 1, k + 1);
      const band = C(bandCols[Math.min(bandCols.length - 1, k)]).multiplyScalar(0.86 + 0.28 * valueNoise(j * 0.33, k * 3.1, 5));
      const band2 = C(bandCols[Math.min(bandCols.length - 1, k)]).multiplyScalar(0.8 + 0.26 * valueNoise(j * 0.33 + 1, k * 3.1, 5));
      pushCliffTri(a, c, b, band);
      pushCliffTri(b, c, d, band2);
    }
  }
  const cliffGeo = new THREE.BufferGeometry();
  cliffGeo.setAttribute('position', new THREE.Float32BufferAttribute(cpos, 3));
  cliffGeo.setAttribute('color', new THREE.Float32BufferAttribute(ccol, 3));
  cliffGeo.computeVertexNormals();
  const cliffMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide });
  const cliff = new THREE.Mesh(cliffGeo, cliffMat);
  cliff.name = 'cliff';
  root.add(cliff);

  // 崖壁上挂的几块石头与根须
  const rngR = makeRng(771);
  for (let i = 0; i < 22; i++) {
    const j = Math.floor(rngR() * segA);
    const b = cb[j];
    const k = 2 + Math.floor(rngR() * 3);
    const p = cliffPoint(j, k);
    const r = 0.35 + rngR() * 0.7;
    const g = new THREE.DodecahedronGeometry(r, 0);
    matteBag.add(g, C(pick(rngR, ['#6f6558', '#7d7062', '#847665'])), { position: [p[0] * 1.005, p[1] + rr(rngR, -0.4, 0.4), p[2] * 1.005], ry: rngR() * TAU, rx: rngR() * TAU });
    g.dispose();
  }

  // ---------- 云海 ----------
  const seaTex = createRadialTexture(256, [[0, 0.96], [0.5, 0.88], [0.7, 0.56], [0.86, 0.2], [1, 0]]);
  const seaMat = new THREE.MeshBasicMaterial({ map: seaTex, color: '#ffe9c0', transparent: true, opacity: 0.92, depthWrite: false, fog: false, side: THREE.DoubleSide });
  const sea = new THREE.Mesh(new THREE.CircleGeometry(56, 56), seaMat);
  sea.rotation.x = -Math.PI / 2;
  sea.position.set(0, -6.0, 0.5);
  sea.renderOrder = -4;
  sea.name = 'cloud-sea';
  root.add(sea);
  // 云海上的几团大云（会慢慢飘）
  const cloudTex = makeCloudTexture(9);
  const cloudSeaSprites = [];
  const cloudSeaMat = new THREE.SpriteMaterial({ map: cloudTex, color: '#fff0d0', transparent: true, opacity: 0.42, depthWrite: false, fog: false });
  for (let i = 0; i < 9; i++) {
    const sp = new THREE.Sprite(cloudSeaMat.clone());
    const a = (i / 9) * TAU + 0.3;
    sp.position.set(Math.cos(a) * rr(rngR, 26, 40), rr(rngR, -5.6, -3.6), Math.sin(a) * rr(rngR, 20, 30) - 2);
    const sc = rr(rngR, 22, 36);
    sp.scale.set(sc, sc * 0.42, 1);
    sp.userData = { baseX: sp.position.x, baseZ: sp.position.z, ph: rngR() * TAU, sp: rr(rngR, 0.12, 0.35) };
    root.add(sp);
    cloudSeaSprites.push(sp);
  }

  // ---------- 远山 ----------
  const ridgeMat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: true, side: THREE.DoubleSide, depthWrite: true });
  const ridgeGroup = new THREE.Group();
  ridgeGroup.name = 'mountains';
  root.add(ridgeGroup);

  function makeRidge({ x0, x1, z, baseY = 0, peaks = [], noise = 0.8, seed = 1, step = 1.5, top, mid, bot, lift = 0.9 }) {
    const p = [], c = [], ix = [];
    const xs = [];
    for (let x = x0; x <= x1 + 1e-6; x += step) xs.push(x);
    const cT = C(top), cM = C(mid), cB = C(bot);
    for (let i = 0; i < xs.length; i++) {
      const x = xs[i];
      let h = 0;
      for (const pk of peaks) h += pk.h * Math.exp(-Math.pow((x - pk.x) / pk.w, 2));
      h += fbm(x * 0.2 + seed * 3.7, seed * 1.9, 3, seed) * noise - noise * 0.35;
      h = Math.max(0.6, h);
      // 两端收薄，免得山脊在画面里出现垂直断崖
      const taper = smoothstep(x0, x0 + 8, x) * (1 - smoothstep(x1 - 8, x1, x));
      h *= 0.16 + 0.84 * taper;
      const yT = baseY + h * lift;
      const yM = baseY + h * lift * 0.48;
      // 前后错一点，让山脊有厚度
      const zz = z + Math.sin(x * 0.17 + seed) * 1.8;
      p.push(x, yT, zz, x, yM, zz + 0.9, x, baseY - 20, zz + 0.6);
      c.push(cT.r, cT.g, cT.b, cM.r, cM.g, cM.b, cB.r, cB.g, cB.b);
      if (i < xs.length - 1) {
        const a = i * 3, b = (i + 1) * 3;
        ix.push(a, a + 1, b, b, a + 1, b + 1, a + 1, a + 2, b + 1, b + 1, a + 2, b + 2);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
    g.setIndex(ix);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, ridgeMat);
    m.frustumCulled = false;
    ridgeGroup.add(m);
    return m;
  }

  // 最远层：蓝灰大岭
  makeRidge({
    x0: -70, x1: 70, z: -68, baseY: 3, seed: 3, noise: 1.4, step: 2.2,
    peaks: [{ x: -36, h: 15, w: 12 }, { x: -10, h: 9, w: 9 }, { x: 16, h: 15, w: 11 }, { x: 42, h: 19, w: 12 }, { x: 63, h: 12, w: 10 }],
    top: '#5d7288', mid: '#7f92a3', bot: '#b7b5ab',
  });
  // 中远层
  makeRidge({
    x0: -62, x1: 62, z: -52, baseY: 2, seed: 8, noise: 1.1, step: 2.0,
    peaks: [{ x: -44, h: 9, w: 9 }, { x: -20, h: 10, w: 10 }, { x: 7, h: 8, w: 8 }, { x: 28, h: 13, w: 10 }, { x: 50, h: 14, w: 11 }],
    top: '#4d6570', mid: '#6a8188', bot: '#939d9a',
  });
  // 雾岭（右后近层）
  makeRidge({
    x0: 5, x1: 66, z: -33, baseY: 2.4, seed: 14, noise: 0.9, step: 1.6,
    peaks: [{ x: 12, h: 7.4, w: 5.5 }, { x: 21, h: 11.2, w: 6.2 }, { x: 31, h: 9.0, w: 5.6 }, { x: 41, h: 12.4, w: 6.5 }, { x: 53, h: 9.5, w: 6 }],
    top: '#3d555c', mid: '#587071', bot: '#848e88',
  });
  // 雾岭前麓（更贴近望楼的矮脊）
  makeRidge({
    x0: -16, x1: 46, z: -24, baseY: 1.8, seed: 21, noise: 0.55, step: 1.4,
    peaks: [{ x: 9, h: 3.6, w: 4.5 }, { x: 15, h: 5.4, w: 4.2 }, { x: 23, h: 4.6, w: 4.6 }, { x: 31, h: 5.0, w: 5 }],
    top: '#4a5d52', mid: '#6b7a66', bot: '#96957e',
  });
  // 左后：金赭丘陵
  makeRidge({
    x0: -68, x1: 8, z: -32, baseY: 2.1, seed: 31, noise: 0.8, step: 1.6,
    peaks: [{ x: -8, h: 4.2, w: 5.5 }, { x: -19, h: 6.4, w: 6.5 }, { x: -32, h: 5.4, w: 6.8 }, { x: -46, h: 7.6, w: 7 }, { x: -58, h: 5.2, w: 5 }],
    top: '#a17f45', mid: '#bb9b5b', bot: '#d2b77a',
  });
  // 中景左侧小丘（填缝）
  makeRidge({
    x0: -30, x1: 22, z: -40, baseY: 2, seed: 44, noise: 0.6, step: 1.8,
    peaks: [{ x: -18, h: 4.6, w: 5 }, { x: -4, h: 3.6, w: 4.4 }, { x: 8, h: 4.6, w: 4 }],
    top: '#8c8066', mid: '#aa9e81', bot: '#c3b594',
  });
  // 右后远端的赭色台地
  makeRidge({
    x0: 24, x1: 70, z: -44, baseY: 2, seed: 51, noise: 0.7, step: 2,
    peaks: [{ x: 36, h: 6, w: 7 }, { x: 52, h: 8, w: 8 }],
    top: '#917d5f', mid: '#ac9777', bot: '#c5ae8a',
  });

  // 远山上的小村剪影 + 金色梯田带（极简小点）
  const farBag = new GeoBag();
  const rngF = makeRng(310);
  // 几座小房子 / 风车剪影
  for (let i = 0; i < 6; i++) {
    const cx = 24 + i * 4.8, cz = -28.6 + (i % 2) * 1.6, cy = 4.6 + (i % 3) * 0.55;
    farBag.add(new THREE.BoxGeometry(1.5, 1.1, 1.1), C('#a5855e'), { position: [cx, cy + 0.9, cz] });
    farBag.add(new THREE.ConeGeometry(1.3, 1.0, 4), C('#7d5b45'), { position: [cx, cy + 1.95, cz], ry: Math.PI / 4 });
  }
  for (const [cx, cy, cz] of [[18, 5.6, -29.4], [41, 6.0, -31.0]]) {
    farBag.add(new THREE.CylinderGeometry(0.09, 0.14, 2.6, 5), C('#6d5c4a'), { position: [cx, cy + 1.3, cz] });
    for (let k = 0; k < 4; k++) farBag.add(new THREE.BoxGeometry(0.22, 1.7, 0.06), C('#8b7a63'), { position: [cx + Math.cos(k * 1.57) * 0.62, cy + 2.7 + Math.sin(k * 1.57) * 0.62, cz], rz: k * 1.57 + 0.5 });
  }
  const farMesh = farBag.build(new THREE.MeshBasicMaterial({ vertexColors: true, fog: true }), 'far-hamlets');
  farMesh.frustumCulled = false;
  ridgeGroup.add(farMesh);

  // ---------- 浮空碎岛 ----------
  const islets = [
    [-19.2, 0.9, 7.4, 1.6], [18.6, 1.5, 6.6, 1.4], [-21.6, 3.2, -2.4, 1.25],
    [19.8, 3.8, -4.2, 1.45], [-12.2, 4.8, -19.4, 1.1], [5.6, 4.4, -20.2, 1.25], [22.8, 0.2, 1.2, 0.9],
  ];
  for (const [ix, iy, iz, ir] of islets) {
    const b = new GeoBag();
    b.add(new THREE.ConeGeometry(ir, ir * 2.6, 7, 2), C('#756a5d'), { position: [0, -ir * 1.35, 0], rx: Math.PI });
    b.add(new THREE.DodecahedronGeometry(ir * 0.78, 0), C('#8b7b66'), { position: [ir * 0.35, -ir * 0.8, ir * 0.1], ry: 0.5 });
    b.add(new THREE.SphereGeometry(ir, 10, 5, 0, TAU, 0, Math.PI / 2), C('#8d9452'), { position: [0, 0.03, 0], scale: [1.04, 0.42, 1.04] });
    b.add(new THREE.ConeGeometry(ir * 0.55, ir * 0.6, 7), C('#a19a5c'), { position: [ir * 0.2, ir * 0.22, -ir * 0.1] });
    // 小树
    b.add(new THREE.CylinderGeometry(0.06, 0.1, 0.7, 5), C('#6b4f36'), { position: [-ir * 0.25, 0.45, ir * 0.15] });
    b.add(new THREE.IcosahedronGeometry(ir * 0.32, 0), C('#7f914c'), { position: [-ir * 0.25, 0.95, ir * 0.15] });
    const m = b.build(ctx.matteMat, 'islet');
    m.position.set(ix, iy, iz);
    root.add(m);
  }

  // ---------- 雪（冬天才显示；材质在 farm.js 里按 snowCover 调 opacity） ----------
  const srng = makeRng(202);
  // 地面雪斑
  let tries = 0;
  let placed = 0;
  while (placed < 44 && tries < 500) {
    tries++;
    const th = srng() * TAU, rad = Math.sqrt(srng()) * 0.9;
    const bs = rimBoundary(th);
    const x = TERRAIN.cx + Math.cos(th) * TERRAIN.rx * bs * rad;
    const z = TERRAIN.cz + Math.sin(th) * TERRAIN.rz * bs * rad;
    // 避开田面（雪可落在田埂与周边）
    let inField = false;
    for (const id of FIELD_IDS) {
      const L = FIELD_LAYOUT[id];
      if (Math.abs(x - L.x) < L.w / 2 + 0.1 && Math.abs(z - L.z) < L.d / 2 + 0.1) { inField = true; break; }
    }
    if (inField) continue;
    const y = terrainHeight(x, z);
    const r = rr(srng, 0.55, 1.55);
    const g = new THREE.SphereGeometry(r, 9, 5);
    snowBag.add(g, C('#eef1f6').multiplyScalar(0.9 + srng() * 0.12), { position: [x, y + 0.02, z], scale: [1.18, 0.075 + srng() * 0.035, 1.0], ry: srng() * TAU });
    g.dispose();
    placed++;
  }
  // 望楼山坡的雪（大块）
  for (let i = 0; i < 10; i++) {
    const a = srng() * TAU, rad = 1.2 + srng() * 3.5;
    const x = 10.6 + Math.cos(a) * rad, z = -10.0 + Math.sin(a) * rad * 0.8;
    const y = terrainHeight(x, z);
    const g = new THREE.SphereGeometry(0.7 + srng() * 0.9, 9, 5);
    snowBag.add(g, C('#e9eef6').multiplyScalar(0.9 + srng() * 0.1), { position: [x, y + 0.03, z], scale: [1.2, 0.1, 1.0], ry: srng() * TAU });
    g.dispose();
  }

  return { terrain, terrainMat, cliff, cliffMat, sea, seaMat, cloudSeaSprites, ridgeGroup };
}

// ============================================================
// 2. 小路、晒谷场、菜圃、草地野花
// ============================================================
export function buildPathsAndGround(ctx) {
  const { root, matteBag } = ctx;
  const rng = makeRng(553);
  // ---------- 小路 ----------
  const pathMat = new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  for (const def of PATH_DEFS) {
    const { geometry } = ribbonGeometry(def.pts, {
      width: def.width, segments: Math.max(24, def.pts.length * 6),
      yFn: (x, z) => (def.climb ? terrainHeight(x, z) : 0) + 0.075,
      color: def.color,
    });
    const m = new THREE.Mesh(geometry, pathMat);
    m.receiveShadow = true;
    m.name = 'path-' + def.name;
    root.add(m);
    // 路边小石子
    for (let i = 0; i < 10; i++) {
      const k = Math.floor(rng() * def.pts.length);
      const [px, pz] = def.pts[k];
      const ox = px + rr(rng, -1.1, 1.1), oz = pz + rr(rng, -1.1, 1.1);
      const g = new THREE.DodecahedronGeometry(0.06 + rng() * 0.08, 0);
      matteBag.add(g, C(pick(rng, ['#b7a78b', '#a6967c', '#c2b296'])), { position: [ox, (def.climb ? terrainHeight(ox, oz) : 0) + 0.06, oz], ry: rng() * TAU });
      g.dispose();
    }
  }

  // ---------- 晒谷场 ----------
  const thX = 4.3, thZ = 6.3;
  const thOutline = [];
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * TAU;
    const r = 1 + 0.06 * Math.sin(a * 4 + 1) + 0.04 * Math.sin(a * 7);
    thOutline.push([Math.cos(a) * 2.25 * r, Math.sin(a) * 1.75 * r]);
  }
  const thGeo = patchGeometry(thOutline, 0.075, -0.06, '#c9ad76', '#9d8352', '#9d8352');
  const thMesh = new THREE.Mesh(thGeo, new THREE.MeshLambertMaterial({ vertexColors: true }));
  thMesh.position.set(thX, 0, thZ);
  thMesh.receiveShadow = true;
  root.add(thMesh);
  // 晒场上的谷堆 / 耙 / 簸箕
  const gx = thX - 0.4, gz = thZ + 0.15;
  const heap = new THREE.ConeGeometry(1.0, 0.42, 14, 2);
  matteBag.add(heap, C('#e2bf66'), { position: [gx, 0.25, gz], scale: [1.2, 1, 0.86] });
  heap.dispose();
  matteBag.add(new THREE.ConeGeometry(0.62, 0.24, 12, 1), C('#f1d27c'), { position: [gx + 0.06, 0.46, gz], scale: [1.2, 1, 0.86] });
  // 谷堆边缘散粒
  for (let i = 0; i < 20; i++) {
    const a = rng() * TAU, r = 1.1 + rng() * 0.75;
    matteBag.add(new THREE.SphereGeometry(0.045 + rng() * 0.03, 4, 3), C('#e6c26a'), { position: [gx + Math.cos(a) * r * 1.1, 0.11, gz + Math.sin(a) * r * 0.85] });
  }
  // 木耙
  addBeam(matteBag, C('#8a663c'), [thX + 1.0, 0.12, thZ - 0.6], [thX + 1.65, 0.12, thZ + 0.1], 0.035);
  addBox(matteBag, C('#6e512f'), 0.12, 0.06, 0.55, thX + 1.72, 0.13, thZ + 0.13, { ry: 0.85 });
  // 竹筛
  addCyl(matteBag, C('#c8a465'), 0.42, 0.42, 0.05, thX - 1.2, 0.13, thZ - 0.45, { seg: 14 });
  addCyl(matteBag, C('#e2c06e'), 0.34, 0.34, 0.045, thX - 1.2, 0.155, thZ - 0.45, { seg: 14 });

  // ---------- 菜圃 ----------
  const vegX = 3.95, vegZ = 10.3;
  const vegOutline = roundedFieldOutline(3.25, 1.85, { nw: 0.5, ne: 0.4, se: 0.5, sw: 0.45 });
  const vegGeo = patchGeometry(vegOutline, 0.1, -0.08, '#8b673f', '#6c5030', '#6c5030');
  const vegMesh = new THREE.Mesh(vegGeo, new THREE.MeshLambertMaterial({ vertexColors: true }));
  vegMesh.position.set(vegX, 0, vegZ);
  vegMesh.receiveShadow = true;
  root.add(vegMesh);
  // 菜垄 + 卷心菜 / 南瓜
  const vrng = makeRng(77);
  for (let r = 0; r < 3; r++) {
    const z = -0.55 + r * 0.55;
    addBox(matteBag, C('#7b5b39'), 2.7, 0.09, 0.28, vegX, 0.15, vegZ + z, { ry: 0.02 });
    for (let i = 0; i < 5; i++) {
      const x = vegX - 1.05 + i * 0.52 + (vrng() - 0.5) * 0.08;
      if (rng() > 0.88) {
        // 南瓜
        addSphere(matteBag, C('#d88a3b'), 0.18, x, 0.29, vegZ + z, { ws: 8, hs: 6, scale: [1.15, 0.78, 1.15] });
        addCyl(matteBag, C('#5e7a3d'), 0.035, 0.045, 0.1, x, 0.44, vegZ + z, { seg: 5 });
      } else {
        const cc = pick(vrng, ['#7d9a4d', '#8ba656', '#6f8b46', '#9bb05a']);
        addIco(matteBag, C(cc), 0.16 + vrng() * 0.04, x, 0.28, vegZ + z, { ws: 7, hs: 5, scale: [1.1, 0.85, 1.1], detail: 0 });
        for (let k = 0; k < 4; k++) {
          const a = k * 1.57 + rng();
          matteBag.add(new THREE.SphereGeometry(0.095, 5, 3), C(cc).multiplyScalar(0.86 + rng() * 0.2), { position: [x + Math.cos(a) * 0.18, 0.27, vegZ + z + Math.sin(a) * 0.18], scale: [1, 0.45, 0.75], ry: a });
        }
      }
    }
  }
  // 菜圃矮篱（木桩 + 两道横杆）
  const fencePts = [[-1.78, -1.12], [-0.6, -1.15], [0.62, -1.12], [1.8, -1.12], [1.82, 0.0], [1.8, 1.1], [0.5, 1.14], [-0.8, 1.12], [-1.8, 1.1], [-1.8, 0.1]];
  for (const [fx, fz] of fencePts) {
    addBox(matteBag, C('#7b5a36'), 0.1, 0.72, 0.1, vegX + fx, 0.34, vegZ + fz, { ry: 0.1 });
  }
  for (let i = 0; i < fencePts.length - 1; i++) {
    if (i === 0 || i === 3 || i === 6) continue;
    const [ax, az] = fencePts[i], [bx, bz] = fencePts[i + 1];
    for (const h of [0.32, 0.58]) addBeam(matteBag, C('#9a7444'), [vegX + ax, h, vegZ + az], [vegX + bx, h, vegZ + bz], 0.026);
  }
  // 菜圃边几只陶罐/水桶
  addCyl(matteBag, C('#a86a42'), 0.2, 0.16, 0.36, vegX - 1.95, 0.24, vegZ + 0.6, { seg: 8 });
  addCyl(matteBag, C('#8a5433'), 0.17, 0.18, 0.05, vegX - 1.95, 0.44, vegZ + 0.6, { seg: 8 });
  addCyl(matteBag, C('#8a6a44'), 0.2, 0.17, 0.28, vegX + 2.05, 0.24, vegZ - 0.3, { seg: 8 });

  // ---------- 草与野花（InstancedMesh） ----------
  buildMeadow(ctx);

  return { pathMat };
}

function buildMeadow(ctx) {
  const { root, windUniforms } = ctx;
  const rng = makeRng(8802);
  const grassMat = createWindMaterial(windUniforms, { instanced: true, mode: 'plant', height: 0.34, amp: 0.18, vertexColors: true });
  const grassGeo = buildBladeTuft(rng, { blades: 4, hMin: 0.16, hMax: 0.46, w: 0.035, base: '#607637', tip: '#b9bb63', spread: 0.12 });

  const spots = [];
  let tries = 0;
  while (spots.length < 1500 && tries < 15000) {
    tries++;
    const th = rng() * TAU, rad = Math.sqrt(rng()) * 0.97;
    const bs = rimBoundary(th);
    const x = TERRAIN.cx + Math.cos(th) * TERRAIN.rx * bs * rad;
    const z = TERRAIN.cz + Math.sin(th) * TERRAIN.rz * bs * rad;
    if (blockedGrass(x, z)) continue;
    spots.push({ x, z, y: terrainHeight(x, z) });
  }
  // 渠边芦苇 / 水草（额外补一点）
  for (let i = 0; i < 36; i++) {
    const which = i % 2 ? CANAL_MAIN : CANAL_MAIN;
    const k = Math.floor(rng() * (which.length - 1));
    const [ax, az] = which[k], [bx, bz] = which[k + 1];
    const t = rng();
    const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz) || 1;
    const side = rng() > 0.5 ? 1 : -1;
    const off = 0.85 + rng() * 0.35;
    const x = ax + dx * t + (-dz / l) * off * side, z = az + dz * t + (dx / l) * off * side;
    spots.push({ x, z, y: terrainHeight(x, z), tall: true });
  }

  const grass = new THREE.InstancedMesh(grassGeo, grassMat, spots.length);
  grass.name = 'meadow-grass';
  grass.frustumCulled = false;
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  for (let i = 0; i < spots.length; i++) {
    const s = spots[i];
    const sc = (s.tall ? 1.8 : 0.75) + rng() * (s.tall ? 0.8 : 0.85);
    dummy.position.set(s.x, s.y + 0.01, s.z);
    dummy.rotation.set(0, rng() * TAU, 0);
    dummy.scale.set(sc * (s.tall ? 0.7 : 1), sc * (s.tall ? 1.7 : 1), sc * (s.tall ? 0.7 : 1));
    dummy.updateMatrix();
    grass.setMatrixAt(i, dummy.matrix);
    const t = rng();
    col.setRGB(0.82 + t * 0.28, 0.86 + t * 0.16, 0.72 + t * 0.1);
    // 秋色：偏金
    if (rng() > 0.62) col.setRGB(1.08, 0.98, 0.66);
    grass.setColorAt(i, col);
  }
  grass.instanceMatrix.needsUpdate = true;
  if (grass.instanceColor) grass.instanceColor.needsUpdate = true;
  root.add(grass);

  // 野花：小茎 + 四瓣
  const fbag = new TriBagLite();
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * TAU;
    const cx = Math.cos(a) * 0.06, cz = Math.sin(a) * 0.06;
    fbag.quad([cx, 0.3, cz], [cx + Math.cos(a) * 0.085 - Math.sin(a) * 0.05, 0.34, cz + Math.sin(a) * 0.085 + Math.cos(a) * 0.05],
      [cx + Math.cos(a) * 0.14, 0.31, cz + Math.sin(a) * 0.14], [cx + Math.cos(a) * 0.085 + Math.sin(a) * 0.05, 0.34, cz + Math.sin(a) * 0.085 - Math.cos(a) * 0.05],
      [1, 1, 1], [1, 1, 1], [1, 1, 1], [1, 1, 1]);
  }
  fbag.tri([-0.014, 0, 0], [0.014, 0, 0], [0.004, 0.31, 0.004], 0.45, 0.6, 0.3, 0.45, 0.6, 0.3, 0.45, 0.6, 0.3);
  const flowerGeo = fbag.build();
  const flowerMat = createWindMaterial(windUniforms, { instanced: true, mode: 'plant', height: 0.36, amp: 0.16, vertexColors: true });
  const fspots = [];
  tries = 0;
  while (fspots.length < 210 && tries < 8000) {
    tries++;
    const th = rng() * TAU, rad = Math.sqrt(rng()) * 0.92;
    const bs = rimBoundary(th);
    const x = TERRAIN.cx + Math.cos(th) * TERRAIN.rx * bs * rad;
    const z = TERRAIN.cz + Math.sin(th) * TERRAIN.rz * bs * rad;
    if (blockedGrass(x, z)) continue;
    fspots.push({ x, z, y: terrainHeight(x, z) });
  }
  const flowers = new THREE.InstancedMesh(flowerGeo, flowerMat, fspots.length);
  flowers.name = 'meadow-flowers';
  flowers.frustumCulled = false;
  const fpal = [[1.0, 0.94, 0.8], [1.0, 0.84, 0.36], [0.95, 0.66, 0.68], [0.72, 0.68, 0.92], [1.0, 0.78, 0.62]];
  for (let i = 0; i < fspots.length; i++) {
    const s = fspots[i];
    const sc = 0.75 + rng() * 0.85;
    dummy.position.set(s.x, s.y + 0.03, s.z);
    dummy.rotation.set(0, rng() * TAU, 0);
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    flowers.setMatrixAt(i, dummy.matrix);
    const p = fpal[Math.floor(rng() * fpal.length)];
    col.setRGB(p[0], p[1], p[2]);
    flowers.setColorAt(i, col);
  }
  flowers.instanceMatrix.needsUpdate = true;
  if (flowers.instanceColor) flowers.instanceColor.needsUpdate = true;
  root.add(flowers);
}

// 花朵小三角袋
class TriBagLite {
  constructor() { this.p = []; this.c = []; }
  tri(a, b, c, ar, ag, ab, br, bg, bb, cr, cg, cb) {
    this.p.push(...a, ...b, ...c); this.c.push(ar, ag, ab, br, bg, bb, cr, cg, cb);
  }
  quad(a, b, c, d, ca, cb, cc, cd) {
    this.tri(a, b, c, ...ca, ...cb, ...cc); this.tri(a, c, d, ...ca, ...cc, ...cd);
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.computeVertexNormals();
    return g;
  }
}

// ============================================================
// 3. 树、草垛、石头、风车、稻草人、角蹄兽、牧场、栅栏
// ============================================================
export function buildFloraAndProps(ctx) {
  const { root, matteBag, snowBag, windUniforms } = ctx;
  const rng = makeRng(1234);

  function roundTree(x, z, h = 3.8, r = 1.35, pal = ['#70894a', '#7f964f', '#96a45a'], trunk = '#6b4b32', detail = 1) {
    const y = terrainHeight(x, z);
    const th = h * 0.46;
    addCyl(matteBag, C(trunk), 0.16, 0.28, th, x, y + th / 2, z, { seg: 6 });
    addBeam(matteBag, C(trunk), [x, y + th * 0.8, z], [x + 0.5, y + th + 0.35, z + 0.2], 0.09, { seg: 5, rBot: 0.12 });
    addBeam(matteBag, C(trunk), [x, y + th * 0.8, z], [x - 0.48, y + th + 0.4, z - 0.12], 0.085, { seg: 5, rBot: 0.11 });
    const blobs = 5;
    for (let i = 0; i < blobs; i++) {
      const a = (i / blobs) * TAU + rng() * 0.7;
      const br = i === 0 ? r * 0.86 : r * (0.55 + rng() * 0.26);
      const bx = x + (i === 0 ? 0 : Math.cos(a) * r * 0.62);
      const bz = z + (i === 0 ? 0 : Math.sin(a) * r * 0.56);
      const by = y + th + (i === 0 ? r * 0.62 : r * (0.42 + rng() * 0.5));
      addIco(matteBag, C(pick(rng, pal)).multiplyScalar(0.88 + rng() * 0.24), br, bx, by, bz, { detail, ry: rng() * TAU, scale: [1, 0.82, 1] });
    }
    // 树下的草影/落叶
    for (let i = 0; i < 3; i++) {
      matteBag.add(new THREE.DodecahedronGeometry(0.16 + rng() * 0.12, 0), C(pick(rng, ['#8a7b4d', '#a48b4e', '#7e7444'])), { position: [x + rr(rng, -0.8, 0.8), y + 0.1, z + rr(rng, -0.6, 0.6)], ry: rng() * TAU, scale: [1, 0.5, 1] });
    }
    return { x, y, z, h: th + r * 1.4 };
  }

  function pine(x, z, h = 3.0, snow = true) {
    const y = terrainHeight(x, z);
    addCyl(matteBag, C('#5e4630'), 0.1, 0.18, h * 0.55, x, y + h * 0.27, z, { seg: 5 });
    const cols = ['#3f5a45', '#48654b', '#527052'];
    for (let i = 0; i < 3; i++) {
      const cr = h * (0.42 - i * 0.09), ch = h * 0.42;
      const cy = y + h * (0.42 + i * 0.24);
      addCone(matteBag, C(cols[i]).multiplyScalar(0.9 + rng() * 0.2), cr, ch, x, cy, z, { seg: 7, ry: rng() * TAU });
      if (snow) {
        addCone(snowBag, C('#eef3f8'), cr * 0.62, ch * 0.45, x, cy + ch * 0.36, z, { seg: 7, ry: rng() * TAU });
      }
    }
  }

  function haystack(x, z, r = 0.85, h = 1.7, tint = 0) {
    const y = terrainHeight(x, z);
    const base = C('#d2ac58').multiplyScalar(0.9 + tint * 0.08);
    addCyl(matteBag, base.clone().multiplyScalar(0.9), r * 0.94, r * 1.0, h * 0.4, x, y + h * 0.2, z, { seg: 11 });
    addCone(matteBag, base, r * 1.02, h * 0.72, x, y + h * 0.62, z, { seg: 11 });
    addCyl(matteBag, C('#b48a3e'), r * 0.52, r * 0.56, 0.09, x, y + h * 0.9, z, { seg: 9 });
    addCone(matteBag, base.clone().multiplyScalar(1.1), r * 0.22, h * 0.24, x, y + h * 1.07, z, { seg: 7, ry: 0.4 });
    // 底部散草
    for (let i = 0; i < 5; i++) {
      const a = rng() * TAU;
      addCone(matteBag, base.clone().multiplyScalar(0.85), 0.1, 0.32, x + Math.cos(a) * r * 0.96, y + 0.1, z + Math.sin(a) * r * 0.96, { rz: Math.cos(a) * 0.5, rx: Math.sin(a) * 0.5, seg: 4 });
    }
    addCone(snowBag, C('#f2f5f9'), r * 0.66, h * 0.26, x, y + h * 0.92, z, { seg: 9 });
    return { x, y, z, h: h * 1.1 };
  }

  function rock(x, z, r = 0.4, pal = ['#8a8172', '#9b8f7e', '#776e61']) {
    const y = terrainHeight(x, z);
    matteBag.add(new THREE.DodecahedronGeometry(r, 0), C(pick(rng, pal)).multiplyScalar(0.86 + rng() * 0.25), { position: [x, y + r * 0.36, z], ry: rng() * TAU, rx: rng() * 0.6, scale: [1, 0.72 + rng() * 0.3, 1] });
  }

  // ---------- 树 ----------
  // 长明灶周围的树
  roundTree(-14.6, -7.2, 3.6, 1.25);
  roundTree(-15.0, -5.0, 3.2, 1.1, ['#74884a', '#89964e', '#9aa35a']);
  roundTree(-5.4, -9.0, 3.8, 1.3, ['#8f9048', '#a99c4e', '#c0a355']);
  roundTree(5.4, -8.5, 3.4, 1.2, ['#b99a46', '#caa94e', '#9d8f45']);
  // 墟市边的树
  roundTree(13.9, 1.2, 3.7, 1.35, ['#c39a44', '#d2aa52', '#b28a3d']);
  roundTree(14.1, 5.9, 3.1, 1.1, ['#a89146', '#bfa14f', '#8f8a46']);
  roundTree(8.2, -2.3, 3.0, 1.05);
  // 田边与坡上的树
  roundTree(-0.9, 10.9, 3.4, 1.25, ['#7e8c4a', '#9a9c52', '#c3a557']);
  roundTree(-7.9, 9.9, 3.6, 1.3);
  roundTree(8.8, 9.9, 3.9, 1.3);
  roundTree(-3.2, -8.3, 3.0, 1.15);
  roundTree(15.2, -5.8, 3.6, 1.3, ['#6c8446', '#83954d', '#9ba45a']);
  roundTree(-16.4, -11.6, 3.5, 1.3, ['#c39a44', '#d2aa52', '#b28a3d']);
  roundTree(16.0, 8.0, 3.7, 1.35, ['#9b9648', '#b5a34e', '#c9a955']);
  roundTree(4.2, -12.0, 3.0, 1.05, ['#73884a', '#8b9852', '#a2a35a']);
  // 雾岭松
  for (const [px, pz, ph] of [[13.4, -8.8, 3.6], [8.2, -11.8, 3.4], [12.9, -12.8, 4.2], [7.3, -12.9, 3.2], [14.7, -11.1, 4.0], [9.6, -13.8, 3.6], [16.0, -9.3, 3.2], [5.9, -10.8, 2.8]]) {
    pine(px, pz, ph);
  }
  // 远处树影（左后坡）
  roundTree(-17.0, -1.0, 3.4, 1.25);
  roundTree(-18.6, -14.4, 3.8, 1.3);
  roundTree(17.4, -13.6, 4.0, 1.4);
  roundTree(-11.0, 12.3, 3.0, 1.1);

  // ---------- 灯穗树（留种祠右后的大金树，系红布条） ----------
  {
    const x = -12.35, z = -11.95, y = terrainHeight(x, z);
    addCyl(matteBag, C('#5d4029'), 0.42, 0.68, 3.3, x, y + 1.65, z, { seg: 8 });
    // 板根
    for (let i = 0; i < 5; i++) {
      const a = i * 1.26 + 0.4;
      addBeam(matteBag, C('#5d4029'), [x + Math.cos(a) * 0.32, y + 0.75, z + Math.sin(a) * 0.32], [x + Math.cos(a) * 1.0, y + 0.06, z + Math.sin(a) * 1.0], 0.16, { seg: 5, rTop: 0.14, rBot: 0.07 });
    }
    // 主枝
    const branches = [[1.9, 2.2, 0.5], [-1.8, 2.5, 0.3], [0.7, 2.6, -1.5], [-0.9, 2.0, -1.3], [0.2, 3.4, 0.3], [1.4, 1.5, 1.4]];
    for (const [bx, by, bz] of branches) {
      addBeam(matteBag, C('#60422b'), [x, y + 2.9, z], [x + bx, y + 3.0 + by, z + bz], 0.2, { seg: 6, rTop: 0.22, rBot: 0.09 });
    }
    // 树冠：金 + 橙 + 一点墨绿
    const pal = ['#d7a13f', '#e2b04e', '#c9923a', '#e9bd61', '#a98b3e', '#8f8b45'];
    const blobs = 13;
    for (let i = 0; i < blobs; i++) {
      const a = (i / blobs) * TAU + rng() * 0.6;
      const rad = 0.5 + rng() * 2.3;
      const bx = x + Math.cos(a) * rad, bz = z + Math.sin(a) * rad * 0.82;
      const by = y + 5.0 + rng() * 2.3 + (rad < 1.2 ? 0.9 : 0);
      const br = 1.05 + rng() * 0.8;
      addIco(matteBag, C(pick(rng, pal)).multiplyScalar(0.9 + rng() * 0.22), br, bx, by, bz, { detail: 1, ry: rng() * TAU, scale: [1, 0.85, 1] });
    }
    // 红布条（静态合批的四边形）
    for (let i = 0; i < 12; i++) {
      const a = rng() * TAU, rad = 0.7 + rng() * 1.9;
      const bx = x + Math.cos(a) * rad, bz = z + Math.sin(a) * rad * 0.8;
      const by = y + 3.9 + rng() * 1.6;
      const len = 0.7 + rng() * 0.8, w = 0.11 + rng() * 0.05;
      const sw = (rng() - 0.5) * 0.14;
      matteBag.add(new THREE.PlaneGeometry(w, len), C(pick(rng, ['#c6422c', '#d14c33', '#b53826'])), { position: [bx + sw, by - len / 2, bz + 0.08], ry: rng() * 0.8 - 0.4, rx: (rng() - 0.5) * 0.25 });
    }
    // 树上挂的小灯穗（暖光）
    ctx.glowBag.add(new THREE.SphereGeometry(0.12, 6, 5), C('#ffd27a'), { position: [x - 1.5, y + 5.6, z + 1.1] });
    ctx.glowBag.add(new THREE.SphereGeometry(0.1, 6, 5), C('#ffc96a'), { position: [x + 1.4, y + 6.3, z + 0.7] });
    ctx.glowBag.add(new THREE.SphereGeometry(0.11, 6, 5), C('#ffd27a'), { position: [x + 0.3, y + 7.0, z + 1.5] });
    addCyl(matteBag, C('#6b4c2d'), 0.022, 0.022, 0.5, x - 1.5, y + 5.85, z + 1.1, { seg: 4 });
    addCyl(matteBag, C('#6b4c2d'), 0.022, 0.022, 0.5, x + 1.4, y + 6.55, z + 0.7, { seg: 4 });
  }

  // ---------- 草垛 ----------
  const stacks = [
    [6.25, 6.15, 0.92, 1.85], [5.35, 7.95, 0.82, 1.55], [3.15, 8.75, 0.7, 1.3], [2.05, 8.35, 0.62, 1.15],
    [6.95, 8.35, 0.8, 1.6], [1.5, 9.4, 0.72, 1.35],
  ];
  for (const [x, z, r, h] of stacks) haystack(x, z, r, h, rng());
  // 望岭三垛麦秸（第 9 候「夜火」叙事呼应）
  haystack(8.75, -8.9, 0.82, 1.6, 1);
  haystack(7.95, -9.85, 0.72, 1.45, 0);
  haystack(9.1, -12.15, 0.78, 1.55, 1);

  // ---------- 风车（晒场边，会转） ----------
  {
    const x = 6.42, z = 8.55, y = terrainHeight(x, z);
    addCyl(matteBag, C('#8a6a46'), 0.16, 0.34, 2.55, x, y + 1.28, z, { seg: 6 });
    addCyl(matteBag, C('#6e5234'), 0.22, 0.26, 0.16, x, y + 2.58, z, { seg: 6 });
    addBox(matteBag, C('#6e5234'), 0.26, 0.24, 1.0, x, y + 2.7, z - 0.32, { rx: 0.08 });
    // 尾舵
    addBox(matteBag, C('#b05a3a'), 0.06, 0.5, 0.72, x, y + 2.82, z - 1.0, { rx: 0.1 });
    // 三个支腿
    for (const a of [0.5, 2.6, 4.7]) addBeam(matteBag, C('#7d5d3a'), [x, y + 1.9, z], [x + Math.cos(a) * 0.85, y + 0.05, z + Math.sin(a) * 0.85], 0.05, { seg: 5 });
    // 转子
    const rb = new GeoBag();
    rb.add(new THREE.SphereGeometry(0.17, 8, 6), C('#5d4329'), { position: [0, 0, 0] });
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * TAU;
      const cx = Math.cos(a), cy = Math.sin(a);
      // 叶片：一条斜杆 + 一片帆
      rb.add(new THREE.BoxGeometry(0.07, 1.42, 0.05), C('#7a5a37'), { position: [cx * 0.78, cy * 0.78, 0], rz: a - Math.PI / 2 });
      rb.add(new THREE.BoxGeometry(0.4, 0.95, 0.035), C(k % 2 ? '#e9deca' : '#d9c9a8'), { position: [cx * 0.95 + 0.12 * -cy, cy * 0.95 + 0.12 * cx, 0.03], rz: a - Math.PI / 2 + 0.06 });
    }
    const rotor = rb.build(ctx.matteMat, 'windmill-rotor');
    rotor.position.set(x, y + 2.72, z + 0.16);
    rotor.castShadow = true;
    root.add(rotor);
    ctx.handles.windmillRotor = rotor;
  }

  // ---------- 稻草人 ----------
  function scarecrow(x, z, yaw = 0, s = 1, red = '#c6422c') {
    const y = terrainHeight(x, z);
    const c = Math.cos(yaw), sn = Math.sin(yaw);
    const ox = (lx, lz) => [x + lx * c + lz * sn, z - lx * sn + lz * c];
    addCyl(matteBag, C('#8a663c'), 0.055, 0.07, 2.05 * s, x, y + 1.02 * s, z, { seg: 5 });
    addBox(matteBag, C('#8a663c'), 1.72 * s, 0.07, 0.07, x, y + 1.5 * s, z, { ry: yaw });
    // 草把身体
    addCyl(matteBag, C('#c8a352'), 0.16 * s, 0.34 * s, 0.82 * s, x, y + 1.07 * s, z, { seg: 8 });
    addCone(matteBag, C('#b99143'), 0.36 * s, 0.22 * s, x, y + 0.62 * s, z, { seg: 8, rx: Math.PI });
    // 袖口草
    for (const side of [-1, 1]) {
      const [hx, hz] = ox(side * 0.82 * s, 0);
      for (let i = 0; i < 3; i++) addCone(matteBag, C('#d0ab5a'), 0.05 * s, 0.26 * s, hx, y + 1.46 * s, hz + (i - 1) * 0.03, { rz: side * (0.8 + i * 0.25), seg: 4 });
    }
    // 布袋头 + 草帽
    addSphere(matteBag, C('#dcc79b'), 0.26 * s, x, y + 1.86 * s, z, { ws: 9, hs: 7 });
    addCyl(matteBag, C('#d8b362'), 0.45 * s, 0.46 * s, 0.05 * s, x, y + 2.07 * s, z, { seg: 12 });
    addCone(matteBag, C('#cfa855'), 0.31 * s, 0.26 * s, x, y + 2.2 * s, z, { seg: 10 });
    addCyl(matteBag, C('#a4442f'), 0.325 * s, 0.33 * s, 0.05 * s, x, y + 2.11 * s, z, { seg: 12 });
    // 红布条：手臂两条 + 领口一条
    for (const side of [-1, 1]) {
      const [hx, hz] = ox(side * 0.66 * s, 0.05);
      matteBag.add(new THREE.PlaneGeometry(0.14 * s, 0.55 * s), C(red), { position: [hx, y + 1.2 * s, hz + 0.05], ry: yaw, rz: side * 0.12 });
    }
    matteBag.add(new THREE.PlaneGeometry(0.17 * s, 0.42 * s), C(red), { position: [x, y + 1.55 * s, z + 0.2 * s], ry: yaw + 0.2, rz: 0.22 });
  }
  scarecrow(0.32, 5.0, 0.12, 1.0);
  scarecrow(2.45, 9.3, -0.25, 0.86, '#c9452e');
  scarecrow(-5.15, 9.55, 0.18, 0.9, '#b7412c');

  // ---------- 草木 / 石头 / 灌木 ----------
  for (let i = 0; i < 26; i++) {
    const a = rng() * TAU, rad = 8.5 + rng() * 10;
    const x = Math.cos(a) * rad * 1.1, z = Math.sin(a) * rad * 0.85 - 0.5;
    if (Math.abs(x) > 22 || z < -17 || z > 13) continue;
    if (x > 8 && x < 14 && z > -13 && z < 1) continue;
    rock(x, z, 0.25 + rng() * 0.6);
  }
  // 望楼山坡的岩石
  for (const [rx, rz, rr2] of [[8.2, -8.2, 0.55], [12.4, -8.7, 0.5], [13.2, -10.9, 0.7], [8.9, -11.8, 0.6], [13.9, -12.4, 0.8], [7.2, -10.4, 0.45], [10.8, -7.6, 0.4]]) rock(rx, rz, rr2, ['#7f7869', '#8c8272', '#6e675b']);
  // 灌木
  for (let i = 0; i < 22; i++) {
    const a = rng() * TAU, rad = 11.5 + rng() * 6;
    const x = Math.cos(a) * rad * 1.05 + 1, z = Math.sin(a) * rad * 0.82 - 1;
    if (Math.abs(x) > 22 || z < -16 || z > 12) continue;
    if (x > 7.5 && x < 14 && z > -13 && z < 1.2) continue;
    const y = terrainHeight(x, z);
    const n = 2 + Math.floor(rng() * 2);
    for (let k = 0; k < n; k++) {
      addIco(matteBag, C(pick(rng, ['#6e8846', '#7d944b', '#8f9a4c', '#a29a4c'])).multiplyScalar(0.88 + rng() * 0.2), 0.35 + rng() * 0.35, x + (rng() - 0.5) * 0.6, y + 0.25 + rng() * 0.2, z + (rng() - 0.5) * 0.5, { detail: 0, scale: [1, 0.8, 1] });
    }
  }

  // ---------- 角蹄兽（牧场，远处） ----------
  function beast(x, z, yaw = 0, s = 1, base = '#d5bd93', dark = '#8f6a45') {
    const y = terrainHeight(x, z);
    const b = new GeoBag();
    const bd = C(base), bk = C(dark);
    // 身体
    b.add(new THREE.SphereGeometry(0.62, 10, 7), bd, { position: [0, 0.78, 0], scale: [1.25, 0.85, 0.82] });
    // 背上的鞍/斑
    b.add(new THREE.SphereGeometry(0.42, 7, 5), bk, { position: [0.1, 1.04, 0], scale: [1.2, 0.35, 0.7] });
    // 头
    b.add(new THREE.SphereGeometry(0.35, 9, 6), bd, { position: [0.78, 1.06, 0], scale: [1.05, 0.95, 0.9] });
    b.add(new THREE.SphereGeometry(0.2, 7, 5), C('#e8d6b3'), { position: [1.08, 0.96, 0], scale: [1.1, 0.8, 0.8] });
    // 角
    for (const side of [-1, 1]) {
      b.add(new THREE.ConeGeometry(0.08, 0.42, 5), C('#e6d7b6'), { position: [0.7, 1.42, side * 0.22], rz: -0.55, rx: side * 0.65 });
      b.add(new THREE.ConeGeometry(0.1, 0.22, 4), bk, { position: [0.62, 1.3, side * 0.32], rz: 0.9, rx: side * 0.5 });
    }
    // 腿
    for (const [lx, lz] of [[-0.45, -0.3], [-0.45, 0.3], [0.45, -0.3], [0.45, 0.3]]) {
      b.add(new THREE.CylinderGeometry(0.09, 0.075, 0.55, 5), bk, { position: [lx, 0.3, lz] });
      b.add(new THREE.SphereGeometry(0.1, 5, 4), C('#5c4a37'), { position: [lx, 0.06, lz], scale: [1, 0.6, 1.2] });
    }
    // 尾巴
    b.add(new THREE.SphereGeometry(0.1, 6, 4), bk, { position: [-0.82, 0.84, 0], scale: [1.4, 0.7, 0.7] });
    const m = b.build(ctx.matteMat, 'hornbeast');
    m.position.set(x, y, z);
    m.rotation.y = yaw;
    m.scale.setScalar(s);
    m.castShadow = true;
    root.add(m);
  }
  beast(0.5, -10.0, 0.5, 1.0);
  beast(1.85, -10.75, 0.15, 0.9, '#c9a97c', '#7d5c3e');
  beast(3.25, -10.3, 0.72, 1.05, '#e0c8a0', '#9c7850');
  beast(-0.9, -10.85, 0.35, 0.82, '#cdb183', '#83613f');
  beast(2.25, -9.5, 2.3, 0.72, '#dcc7a2', '#957352');
  // 牧场围栏（前侧几段）
  const penPts = [[-1.0, -9.1], [0.2, -8.9], [1.5, -8.9], [2.8, -9.0], [4.0, -9.3], [4.6, -10.2]];
  for (let i = 0; i < penPts.length; i++) {
    addBox(matteBag, C('#7c5b38'), 0.1, 0.72, 0.1, penPts[i][0], terrainHeight(penPts[i][0], penPts[i][1]) + 0.33, penPts[i][1], { ry: 0.2 });
    if (i < penPts.length - 1) {
      for (const h of [0.3, 0.55]) {
        addBeam(matteBag, C('#997447'), [penPts[i][0], terrainHeight(penPts[i][0], penPts[i][1]) + h, penPts[i][1]], [penPts[i + 1][0], terrainHeight(penPts[i + 1][0], penPts[i + 1][1]) + h, penPts[i + 1][1]], 0.03);
      }
    }
  }

  // ---------- 小鸡（长明灶院里）+ 晒场边的鸡 ----------
  for (const [cx, cz, cy, cc, cr] of [[-11.2, -5.35, 0.2, '#d8b16a', 0.14], [-11.65, -5.05, 0.2, '#c99a54', 0.12], [-12.05, -5.35, 0.2, '#e4c386', 0.13], [5.15, 5.0, 0.1, '#d9b26c', 0.15]]) {
    addSphere(matteBag, C(cc), cr, cx, cy + 0.14, cz, { ws: 7, hs: 5, scale: [1, 0.9, 1.3] });
    addSphere(matteBag, C(cc).multiplyScalar(1.08), cr * 0.62, cx + 0.11, cy + 0.3, cz + 0.1, { ws: 6, hs: 4 });
    addCone(matteBag, C('#d64a2e'), 0.035, 0.07, cx + 0.19, cy + 0.31, cz + 0.16, { rz: -1.2, seg: 4 });
    addCone(matteBag, C('#d64a2e'), 0.03, 0.08, cx + 0.1, cy + 0.39, cz + 0.08, { seg: 4 });
    addBox(matteBag, C('#c09342'), 0.02, 0.1, 0.02, cx - 0.02, cy + 0.05, cz, {});
    addBox(matteBag, C('#c09342'), 0.02, 0.1, 0.02, cx + 0.05, cy + 0.05, cz, {});
  }

  // ---------- 木栅（路旁 / 暖棚 / 院子） ----------
  function fenceLine(pts, h = 0.78, rails = 2, color = '#8e6d45') {
    for (let i = 0; i < pts.length; i++) {
      const [x, z] = pts[i];
      const y = terrainHeight(x, z);
      addBox(matteBag, C(color), 0.1, h, 0.1, x, y + h / 2, z, { ry: 0.15 });
      if (i < pts.length - 1) {
        const [x2, z2] = pts[i + 1], y2 = terrainHeight(x2, z2);
        for (let r = 0; r < rails; r++) {
          const hh = h * (0.45 + r * 0.36);
          addBeam(matteBag, C(color).multiplyScalar(0.92), [x, y + hh, z], [x2, y2 + hh, z2], 0.03, { seg: 4 });
        }
      }
    }
  }
  fenceLine([[-1.4, 9.8], [-1.0, 11.0], [0.2, 11.35], [1.5, 11.3]], 0.7);
  fenceLine([[7.0, 9.6], [8.1, 9.3], [9.2, 9.4]], 0.72);
  fenceLine([[-15.6, -9.8], [-15.7, -11.8], [-14.6, -13.0]], 0.7);
  fenceLine([[9.1, 10.6], [10.4, 11.0], [11.5, 10.7]], 0.65);

  return { roundTree, pine, haystack, rock };
}
