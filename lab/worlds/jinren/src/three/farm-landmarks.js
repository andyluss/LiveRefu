// 《金稔纪 · 万穗长明》主屏 3D —— 六处地标
// 长明灶（合院+灶屋+磨坊水车）、留种祠（续灯院+灯穗树）、云渠（渠首/水闸/金桥/水车）、
// 金桥墟（牌楼/粜行/菜摊/布摊/秤台/灯笼/幌子）、雾岭守望台（望楼/烽火/界碑/三垛麦秸）。
// 全部程序化几何 + Canvas 贴图匾额；静态部分合批进 matteBag / glowBag。
import * as THREE from '../../vendor/three.module.js';
import {
  TAU, clamp, lerp, smoothstep, makeRng, rr, pick, fbm, valueNoise,
  GeoBag, addBox, addCyl, addCone, addSphere, addIco, addDodeca, addTorus, addBeam, addTube, addQuad,
  terrainHeight, rimBoundary, createWindMaterial, createWaterMaterial, makePlaqueTexture,
  makeBannerTexture, createRadialTexture, ribbonGeometry, patchGeometry, roundedFieldOutline, curveSamples,
} from './farm-utils.js';
import { CANAL_MAIN, CANAL_BRANCH, CANAL_SPRING } from './farm-world.js';

const C = (h) => new THREE.Color(h);

// ---------- 小工具 ----------
function texStripes(c1 = '#c98b47', c2 = '#f2e3c1', n = 8, w = 256, h = 64) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = c1; ctx.fillRect(0, 0, w, h);
  const sw = w / n;
  ctx.fillStyle = c2;
  for (let i = 0; i < n; i += 2) ctx.fillRect(i * sw, 0, sw, h);
  ctx.fillStyle = 'rgba(60,35,16,0.16)';
  ctx.fillRect(0, h - 7, w, 7); ctx.fillRect(0, 0, w, 5);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.needsUpdate = true;
  return t;
}

function makeSteleTexture() {
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 256;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#a59c89'; ctx.fillRect(0, 0, 128, 256);
  ctx.strokeStyle = 'rgba(60,50,40,0.3)'; ctx.lineWidth = 3; ctx.strokeRect(8, 8, 112, 240);
  ctx.fillStyle = '#a53725'; ctx.font = '700 92px "Songti SC", "STSong", serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('界', 64, 104);
  ctx.font = '600 24px "Songti SC", "STSong", serif';
  ctx.fillStyle = 'rgba(90,40,30,0.85)';
  ctx.fillText('雾岭', 64, 186);
  ctx.fillText('守望', 64, 220);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

function makeFlagTexture(bg = '#c14a2f', fg = '#f4d68c', ch = '守') {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 160;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, 256, 160);
  ctx.strokeStyle = fg; ctx.lineWidth = 7; ctx.strokeRect(7, 7, 242, 146);
  ctx.beginPath(); ctx.arc(128, 80, 44, 0, TAU); ctx.strokeStyle = 'rgba(244,214,140,0.8)'; ctx.lineWidth = 5; ctx.stroke();
  ctx.fillStyle = fg; ctx.font = '700 66px "Songti SC", "STSong", serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(ch, 128, 84);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

// 成批的随风布条（世界坐标；uv.y 0=挂点 → 1=下摆）
class ClothBatch {
  constructor() { this.p = []; this.c = []; this.uv = []; this.ix = []; this.n = 0; }
  add({ x, y, z, w, h, ry = 0, color = '#c6422c', segX = 2, segY = 4, curl = 0.1, phase = 0 }) {
    const base = this.n;
    const cs = Math.cos(ry), sn = Math.sin(ry);
    for (let iy = 0; iy <= segY; iy++) {
      const t = iy / segY;
      for (let ix = 0; ix <= segX; ix++) {
        const s = ix / segX - 0.5;
        const lx = s * w, ly = -h * t;
        const lz = curl * h * Math.sin(t * Math.PI * 1.25 + phase) * 0.6 + curl * 0.2 * Math.sin(s * 5 + phase + t * 3);
        this.p.push(x + lx * cs + lz * sn, y + ly, z - lx * sn + lz * cs);
        this.uv.push(ix / segX, t);
        const shade = 0.82 + 0.22 * t;
        this.c.push(shade, shade, shade);
      }
    }
    for (let iy = 0; iy < segY; iy++) {
      for (let ix = 0; ix < segX; ix++) {
        const a = base + iy * (segX + 1) + ix;
        const b = a + 1, c = a + segX + 1, d = c + 1;
        this.ix.push(a, c, b, b, c, d);
      }
    }
    // per-vertex colour: multiply with base colour
    // (上面写了灰度，真正着色在建 build 时统一乘)
    this.n += (segX + 1) * (segY + 1);
    this.colors = this.colors || [];
    for (let k = 0; k < (segX + 1) * (segY + 1); k++) this.colors.push(C(color));
  }
  build(material) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    const cols = [];
    for (let i = 0; i < this.colors.length; i++) {
      cols.push(this.colors[i].r, this.colors[i].g, this.colors[i].b);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    geo.setIndex(this.ix);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, material);
    mesh.name = 'cloths';
    mesh.frustumCulled = false;
    return mesh;
  }
}

// 匾额：木底（进合批）+ 贴图面片（独立 draw call，字迹清晰）
function addPlaque(ctx, { text, sub = '', seal = '', x, y, z, w = 1.9, h = 0.56 }) {
  const tex = makePlaqueTexture({ text, sub, seal, width: Math.round(w * 280), height: Math.round(h * 280) });
  const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: true });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  mesh.position.set(x, y, z);
  mesh.name = 'plaque-' + text;
  ctx.root.add(mesh);
  addBox(ctx.matteBag, C('#2c1b10'), w + 0.15, h + 0.13, 0.09, x, y, z - 0.07);
  addBox(ctx.matteBag, C('#c59a4a'), w + 0.19, 0.035, 0.1, x, y + h / 2 + 0.075, z - 0.07);
  addBox(ctx.matteBag, C('#c59a4a'), w + 0.19, 0.035, 0.1, x, y - h / 2 - 0.075, z - 0.07);
  ctx.handles.plaques.push(mesh);
  ctx.handles.textures.push(tex);
  return mesh;
}

// 竖幌子（带风摆）
function addBanner(ctx, { x, y, z, w = 0.6, h = 1.7, ch = '粜', sub = '', bg = '#9c3f2b', fg = '#f9e5b6', ry = 0, amp = 0.4, pole = true }) {
  const tex = makeBannerTexture(ch, bg, fg, sub);
  const geo = new THREE.PlaneGeometry(w, h, 2, 5);
  geo.translate(0, -h / 2, 0);
  const mat = createWindMaterial(ctx.windUniforms, { mode: 'hang', height: h, amp, vertexColors: false, map: tex, alphaTest: 0.22, freq: 1.7 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  mesh.rotation.y = ry;
  mesh.name = 'banner-' + ch;
  ctx.root.add(mesh);
  ctx.handles.textures.push(tex);
  if (pole) {
    addCyl(ctx.matteBag, C('#8b6a40'), 0.045, 0.06, y + 1.3, x - w * 0.5 - 0.06, (y + 1.3) / 2 + 0.04, z, { seg: 5 });
    addBeam(ctx.matteBag, C('#7a5a35'), [x - w * 0.5 - 0.06, y - 0.02, z], [x + w * 0.5, y - 0.02, z], 0.025, { seg: 4 });
  }
  return mesh;
}

// 山墙三角
function addGableEnd(bag, color, x, zc, yBase, yApex, halfD, thick = 0.12) {
  const p = [];
  const a = [x - thick / 2, yBase, zc - halfD], b = [x - thick / 2, yBase, zc + halfD], c = [x - thick / 2, yApex, zc];
  p.push(...a, ...b, ...c);
  const a2 = [x + thick / 2, yBase, zc - halfD], b2 = [x + thick / 2, yBase, zc + halfD], c2 = [x + thick / 2, yApex, zc];
  p.push(...a2, ...c2, ...b2);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.computeVertexNormals();
  bag.add(g, color, {});
  g.dispose();
}

// 硬山瓦顶（屋脊沿 x）
function gableRoof(ctx, {
  cx, cz, w, d, eaveY, rise, overhangX = 0.5, overhangD = 0.6,
  color = '#b7603c', ribColor = '#964d31', ridgeColor = '#7b4730',
  ribs = 7, gableColor = '#efe2c2', gableHalfD = null, gableBaseY = eaveY - 0.08,
  thick = 0.14, rows = true, ornament = true,
}) {
  const bag = ctx.matteBag;
  const halfD = d / 2 + overhangD;
  const slopeLen = Math.hypot(halfD, rise);
  const ang = Math.atan2(rise, halfD);
  const rw = w + overhangX * 2;
  const midY = eaveY + rise / 2;
  addBox(bag, C(color), rw, thick, slopeLen + 0.12, cx, midY, cz + halfD / 2, { rx: ang });
  addBox(bag, C(color), rw, thick, slopeLen + 0.12, cx, midY, cz - halfD / 2, { rx: -ang });
  // 瓦垄
  const ca = Math.cos(ang), sa = Math.sin(ang);
  for (let i = 0; i < ribs; i++) {
    const x = cx - rw / 2 + 0.32 + (i / Math.max(1, ribs - 1)) * (rw - 0.64);
    addBox(bag, C(ribColor).multiplyScalar(0.9 + (i % 2) * 0.08), 0.085, 0.07, slopeLen - 0.05, x, midY + ca * 0.095, cz + halfD / 2 + sa * 0.095, { rx: ang });
    addBox(bag, C(ribColor).multiplyScalar(0.86 + (i % 2) * 0.08), 0.085, 0.07, slopeLen - 0.05, x, midY + ca * 0.095, cz - halfD / 2 - sa * 0.095, { rx: -ang });
  }
  if (rows) {
    for (const t of [0.34, 0.66]) {
      const yy = eaveY + rise * t + ca * 0.1;
      const zf = cz + halfD * (1 - t) + sa * 0.09;
      addBox(bag, C(ribColor).multiplyScalar(0.82), rw - 0.2, 0.055, 0.09, cx, yy, zf, { rx: ang });
      addBox(bag, C(ribColor).multiplyScalar(0.82), rw - 0.2, 0.055, 0.09, cx, yy, cz - (halfD * (1 - t) + sa * 0.09), { rx: -ang });
    }
  }
  // 屋脊
  const ridgeY = eaveY + rise + 0.08;
  addCyl(bag, C(ridgeColor), 0.14, 0.14, rw + 0.22, cx, ridgeY, cz, { rz: Math.PI / 2, seg: 7 });
  if (ornament) {
    for (const side of [-1, 1]) {
      const ex = cx + side * (rw / 2 + 0.12);
      addBeam(bag, C(ridgeColor), [ex, ridgeY, cz], [ex + side * 0.3, ridgeY + 0.32, cz], 0.085, { seg: 5, rBot: 0.1, rTop: 0.045 });
      addSphere(bag, C(ridgeColor), 0.09, ex + side * 0.32, ridgeY + 0.34, cz, { ws: 5, hs: 4 });
    }
  }
  // 冬天屋顶的积雪（snowBag；冬天才显示）
  if (ctx.snowBag) {
    const sNow = ctx.snowBag;
    addBox(sNow, C('#eef2f7'), rw + 0.08, 0.1, slopeLen * 0.97, cx, midY + ca * 0.135, cz + halfD / 2 + sa * 0.115, { rx: ang });
    addBox(sNow, C('#eef2f7'), rw + 0.08, 0.1, slopeLen * 0.97, cx, midY + ca * 0.135, cz - halfD / 2 - sa * 0.115, { rx: -ang });
    addCyl(sNow, C('#f3f5f9'), 0.17, 0.17, rw + 0.2, cx, ridgeY + 0.1, cz, { rz: Math.PI / 2, seg: 7 });
  }
  // 山墙
  const gh = gableHalfD === null ? d / 2 : gableHalfD;
  addGableEnd(bag, C(gableColor), cx - w / 2 - 0.01, cz, gableBaseY, eaveY + rise - 0.05, gh, 0.14);
  addGableEnd(bag, C(gableColor), cx + w / 2 + 0.01, cz, gableBaseY, eaveY + rise - 0.05, gh, 0.14);
  return ridgeY;
}

// 草顶（小棚子）
function thatchRoof(ctx, { cx, cz, w, d, eaveY, rise = 0.9, color = '#c7a054', flip = false }) {
  const bag = ctx.matteBag;
  addBox(bag, C(color), w, 0.2, d, cx, eaveY + rise * 0.35, cz, { rx: 0.001 });
  const g = new THREE.ConeGeometry(Math.max(w, d) * 0.62, rise * 1.4, 4, 2);
  bag.add(g, C(color).multiplyScalar(0.94), { position: [cx, eaveY + rise * 0.9, cz], ry: Math.PI / 4, scale: [w / Math.max(w, d) * 1.35, 1, d / Math.max(w, d) * 1.35] });
  g.dispose();
  addBox(bag, C('#ac873f'), w * 0.9, 0.1, d * 0.9, cx, eaveY + rise * 1.55, cz, { ry: 0.001 });
  if (ctx.snowBag) {
    addBox(ctx.snowBag, C('#eef2f7'), w * 1.02, 0.1, d * 1.02, cx, eaveY + rise * 0.75, cz, {});
    addBox(ctx.snowBag, C('#f3f5f9'), w * 0.5, 0.14, d * 0.5, cx, eaveY + rise * 1.75, cz, {});
  }
  // 檐口垂草
  for (let i = 0; i < 8; i++) {
    const t = i / 7 - 0.5;
    addCone(bag, C(color).multiplyScalar(0.86 + (i % 2) * 0.1), 0.07, 0.3, cx + t * w * 0.9, eaveY + 0.03, cz + d / 2, { rx: Math.PI, seg: 4 });
  }
}

// 灯笼（glowBag 里的暖光球 + 木帽/流苏）
function addLantern(ctx, x, y, z, r = 0.15, glowBag = null, col = '#ffb24d') {
  const gb = glowBag || ctx.glowBag;
  const g = new THREE.SphereGeometry(r, 8, 6);
  gb.add(g, C(col), { position: [x, y, z], scale: [1, 1.12, 1] });
  g.dispose();
  addCyl(ctx.matteBag, C('#5b3a22'), r * 0.55, r * 0.62, 0.06, x, y + r * 1.2, z, { seg: 7 });
  addCyl(ctx.matteBag, C('#5b3a22'), r * 0.55, r * 0.5, 0.05, x, y - r * 1.15, z, { seg: 7 });
  addBox(ctx.matteBag, C('#a8452c'), 0.035, r * 1.2, 0.035, x, y - r * 1.75, z, {});
  addBeam(ctx.matteBag, C('#3d2c1c'), [x, y + r * 1.25, z], [x, y + r * 2.4, z], 0.012, { seg: 4 });
}

// 木栅一段
function fence(ctx, pts, h = 0.8, color = '#8a6741', rails = 2, postW = 0.1) {
  const bag = ctx.matteBag;
  for (let i = 0; i < pts.length; i++) {
    const [x, z] = pts[i];
    const y = terrainHeight(x, z);
    addBox(bag, C(color), postW, h, postW, x, y + h / 2, z, { ry: 0.12 });
    if (i < pts.length - 1) {
      const [x2, z2] = pts[i + 1], y2 = terrainHeight(x2, z2);
      for (let r = 0; r < rails; r++) {
        const hh = h * (0.42 + r * 0.36);
        addBeam(bag, C(color).multiplyScalar(0.93), [x, y + hh, z], [x2, y2 + hh, z2], 0.028, { seg: 4 });
      }
    }
  }
}

// ============================================================
// A. 长明灶（家）
// ============================================================
function buildHome(ctx, clothBatch, rng) {
  const bag = ctx.matteBag, glow = ctx.glowBag;
  const HX = -10.9, HZ = -8.3, HW = 4.5, HD = 2.9, WALL_H = 2.4;
  const WALL_TOP = 0.46 + WALL_H; // 2.86
  const FRONT = HZ + HD / 2;     // -6.85
  const CY = 0.17;

  // —— 院落地面 ——
  const yardOutline = roundedFieldOutline(6.3, 2.55, { nw: 0.35, ne: 0.3, se: 0.3, sw: 0.45 });
  const yardGeo = patchGeometry(yardOutline, CY, -0.06, '#b99a69', '#8c7048', '#8c7048');
  const yard = new THREE.Mesh(yardGeo, new THREE.MeshLambertMaterial({ vertexColors: true }));
  yard.position.set(-10.2, 0, -5.56);
  yard.receiveShadow = true;
  ctx.root.add(yard);
  // 门口石板
  for (const [sx, sz, sw, sd] of [[-10.35, -6.62, 1.25, 0.55], [-9.4, -4.15, 2.0, 0.42], [-10.5, -5.1, 0.8, 0.5]]) {
    addBox(bag, C('#b3a88f'), sw, 0.07, sd, sx, CY + 0.045, sz, { ry: 0.02 });
  }

  // —— 主屋 ——
  addBox(bag, C('#9b8f7a'), HW + 0.32, 0.32, HD + 0.32, HX, 0.32, HZ, {});          // 石基
  addBox(bag, C('#efe2c2'), HW, WALL_H, HD, HX, 0.46 + WALL_H / 2, HZ, {});        // 夯土墙
  // 木构：角柱 / 枋
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    addBox(bag, C('#6a4a2f'), 0.17, WALL_H + 0.05, 0.17, HX + sx * (HW / 2 - 0.04), 0.46 + WALL_H / 2, HZ + sz * (HD / 2 - 0.04), {});
  }
  addBox(bag, C('#6a4a2f'), HW + 0.12, 0.17, 0.14, HX, WALL_TOP - 0.06, FRONT + 0.02, {});
  addBox(bag, C('#6a4a2f'), HW + 0.12, 0.2, 0.14, HX, WALL_TOP + 0.06, HZ - HD / 2 - 0.02, {});
  addBox(bag, C('#7c5838'), 0.15, WALL_H, 0.12, HX - 2.26 + 0.32, 0.46 + WALL_H / 2, FRONT + 0.03, {});
  addBox(bag, C('#7c5838'), 0.15, WALL_H, 0.12, HX + 2.26 - 0.32, 0.46 + WALL_H / 2, FRONT + 0.03, {});
  // 腰线
  addBox(bag, C('#d9c8a5'), HW + 0.04, 0.1, 0.04, HX, 1.12, FRONT + 0.035, {});

  // —— 门 ——
  const doorX = HX + 0.55;
  addBox(bag, C('#4e3423'), 1.02, 1.72, 0.09, doorX, 0.46 + 0.88, FRONT + 0.055, {});
  addBox(bag, C('#7a5334'), 0.13, 1.86, 0.18, doorX - 0.57, 0.46 + 0.93, FRONT + 0.07, {});
  addBox(bag, C('#7a5334'), 0.13, 1.86, 0.18, doorX + 0.57, 0.46 + 0.93, FRONT + 0.07, {});
  addBox(bag, C('#7a5334'), 1.3, 0.15, 0.2, doorX, 0.46 + 1.84, FRONT + 0.07, {});
  // 门缝 + 门环
  addBox(bag, C('#2c1d14'), 0.035, 1.6, 0.05, doorX, 0.46 + 0.86, FRONT + 0.1, {});
  addTorus(bag, C('#d2ad63'), 0.055, 0.016, doorX - 0.14, 1.36, FRONT + 0.12, { rseg: 4, tseg: 10 });
  addTorus(bag, C('#d2ad63'), 0.055, 0.016, doorX + 0.14, 1.36, FRONT + 0.12, { rseg: 4, tseg: 10 });
  // 红纸春联 + 福
  addBox(bag, C('#c8412c').multiplyScalar(0.95), 0.16, 1.15, 0.03, doorX - 0.72, 1.28, FRONT + 0.09, {});
  addBox(bag, C('#c8412c').multiplyScalar(0.95), 0.16, 1.15, 0.03, doorX + 0.72, 1.28, FRONT + 0.09, {});
  addBox(bag, C('#c8412c'), 0.32, 0.32, 0.03, doorX, 1.62, FRONT + 0.115, { rz: Math.PI / 4 });
  addBox(bag, C('#f5d486'), 0.12, 0.12, 0.03, doorX, 1.62, FRONT + 0.13, { rz: Math.PI / 4 });
  // 门槛石
  addBox(bag, C('#b3a88f'), 1.35, 0.12, 0.5, doorX, 0.44, FRONT + 0.25, {});

  // —— 窗（暖光 + 木格） ——
  for (const wx of [HX - 1.25, HX + 1.55]) {
    addBox(bag, C('#6a4a2f'), 1.06, 0.96, 0.12, wx, 1.98, FRONT + 0.02, {});
    glow.add(new THREE.BoxGeometry(0.82, 0.72, 0.06), C('#ffc46a'), { position: [wx, 1.98, FRONT + 0.075] });
    addBox(bag, C('#5a3c27'), 0.055, 0.74, 0.05, wx - 0.2, 1.98, FRONT + 0.115, {});
    addBox(bag, C('#5a3c27'), 0.055, 0.74, 0.05, wx + 0.2, 1.98, FRONT + 0.115, {});
    addBox(bag, C('#5a3c27'), 0.76, 0.05, 0.05, wx, 2.12, FRONT + 0.115, {});
    addBox(bag, C('#5a3c27'), 0.76, 0.05, 0.05, wx, 1.84, FRONT + 0.115, {});
    // 窗台
    addBox(bag, C('#8b6740'), 1.16, 0.08, 0.24, wx, 1.47, FRONT + 0.12, {});
  }

  // —— 屋顶 ——
  const ridgeY = gableRoof(ctx, {
    cx: HX, cz: HZ, w: HW, d: HD, eaveY: WALL_TOP + 0.1, rise: 1.5, overhangX: 0.5, overhangD: 0.62,
    color: '#b7603c', ribColor: '#984f33', ridgeColor: '#7a4730', ribs: 8, gableColor: '#eadcbd', gableBaseY: WALL_TOP - 0.05,
  });
  // 檐下托木
  for (let i = 0; i < 5; i++) addBox(bag, C('#5b3d28'), 0.14, 0.16, 0.26, HX - 2.0 + i * 1.0, WALL_TOP + 0.02, FRONT + 0.14, {});
  // 烟囱
  addBox(bag, C('#a2937f'), 0.46, 1.75, 0.46, -12.25, 4.83, -8.62, {});
  addBox(bag, C('#7e725f'), 0.44, 0.22, 0.44, -12.25, 4.1, -8.62, {});
  addBox(bag, C('#b5a48c'), 0.6, 0.13, 0.6, -12.25, 5.77, -8.62, {});
  addBox(bag, C('#2c251e'), 0.36, 0.1, 0.36, -12.25, 5.85, -8.62, {});
  const smokeChimney = [-12.25, 5.95, -8.62];

  // —— 灶屋（右前的小偏房） ——
  const KX = -7.95, KZ = -7.75, KW = 1.7, KD = 1.9;
  const kTop = 0.36 + 1.78;
  addBox(bag, C('#958b78'), KW + 0.22, 0.32, KD + 0.22, KX, 0.28, KZ, {});
  addBox(bag, C('#e6d4ad'), KW, 1.78, KD, KX, 0.36 + 0.89, KZ, {});
  // 灶口（暖光）
  addBox(bag, C('#3a2a1c'), 0.78, 0.7, 0.08, KX - 0.05, 0.95, KZ + KD / 2 + 0.03, {});
  glow.add(new THREE.BoxGeometry(0.6, 0.5, 0.05), C('#ffa04a'), { position: [KX - 0.05, 0.94, KZ + KD / 2 + 0.075] });
  // 灶台 + 铁锅
  addBox(bag, C('#9a7450'), 0.95, 0.48, 0.55, KX - 0.05, 0.42, KZ + KD / 2 + 0.3, {});
  addCyl(bag, C('#3b3733'), 0.36, 0.3, 0.2, KX - 0.05, 0.76, KZ + KD / 2 + 0.33, { seg: 12 });
  addCyl(bag, C('#4c4741'), 0.3, 0.3, 0.03, KX - 0.05, 0.87, KZ + KD / 2 + 0.33, { seg: 12 });
  // 草顶
  thatchRoof(ctx, { cx: KX, cz: KZ, w: KW + 0.5, d: KD + 0.5, eaveY: kTop + 0.04, rise: 0.95, color: '#c9a153' });
  // 灶屋烟囱（小陶管）
  addCyl(bag, C('#8f7b64'), 0.13, 0.17, 0.9, KX + 0.55, kTop + 0.95, KZ - 0.5, { seg: 7 });
  addCyl(bag, C('#6f5f4e'), 0.2, 0.2, 0.09, KX + 0.55, kTop + 1.44, KZ - 0.5, { seg: 7 });
  const smokeKitchen = [KX + 0.55, kTop + 1.5, KZ - 0.5];

  // —— 院墙与门楼 ——
  const wallSeg = (x1, z1, x2, z2) => {
    const cx = (x1 + x2) / 2, cz = (z1 + z2) / 2;
    const len = Math.hypot(x2 - x1, z2 - z1) + 0.22;
    const alongX = Math.abs(x2 - x1) > Math.abs(z2 - z1);
    const w = alongX ? len : 0.3, d = alongX ? 0.3 : len;
    addBox(bag, C('#a2947d'), w, 0.36, d, cx, CY + 0.16, cz, {});
    addBox(bag, C('#d9c59d'), w * 0.88, 0.44, d * 0.88, cx, CY + 0.55, cz, {});
    addBox(bag, C('#8a5a3b'), (alongX ? len : 0.44), 0.08, (alongX ? 0.44 : len), cx, CY + 0.82, cz, {});
  };
  wallSeg(-13.38, -4.32, -10.0, -4.32);
  wallSeg(-8.8, -4.32, -7.1, -4.32);
  wallSeg(-13.38, -6.92, -13.38, -4.32);
  wallSeg(-7.1, -6.88, -7.1, -4.32);
  // 门楼
  for (const px of [-10.0, -8.8]) {
    addBox(bag, C('#9a8e79'), 0.38, 0.4, 0.38, px, CY + 0.2, -4.32, {});
    addBox(bag, C('#74492e'), 0.25, 2.35, 0.25, px, CY + 1.55, -4.32, {});
  }
  addBox(bag, C('#6a4229'), 2.4, 0.24, 0.32, -9.4, 2.62, -4.32, {});
  // 门楼小顶
  addBox(bag, C('#a8553a'), 2.85, 0.1, 0.86, -9.4, 2.96, -4.32, { rx: 0.0 });
  addBox(bag, C('#a8553a'), 2.95, 0.08, 0.62, -9.4, 3.06, -4.32, {});
  addBox(bag, C('#7a4730'), 3.0, 0.09, 0.12, -9.4, 3.14, -4.32, {});
  for (const side of [-1, 1]) {
    addBeam(bag, C('#7a4730'), [-9.4 + side * 1.46, 3.08, -4.32], [-9.4 + side * 1.66, 3.3, -4.32], 0.06, { seg: 5, rTop: 0.035 });
  }
  // 敞开的木门扇（贴着门柱）
  addBox(bag, C('#7d5635'), 0.08, 1.72, 0.72, -9.99, 1.35, -4.68, { ry: 0.5 });
  addBox(bag, C('#7d5635'), 0.08, 1.72, 0.72, -8.81, 1.35, -4.68, { ry: -0.5 });
  // 「长明灶」匾
  addPlaque(ctx, { text: '长明灶', seal: '灶', x: -9.4, y: 1.98, z: -4.1, w: 2.02, h: 0.62 });
  // 门楼灯笼
  addLantern(ctx, -10.2, 1.82, -4.12, 0.14, null, '#ffb352');
  addLantern(ctx, -8.6, 1.82, -4.12, 0.14, null, '#ffb352');

  // —— 院里：桌凳、石磨、陶罐、柴垛、晾晒 ——
  // 矮桌 + 长凳
  addBox(bag, C('#a57a48'), 1.45, 0.09, 0.74, -10.5, CY + 0.62, -5.42, {});
  for (const [lx, lz] of [[-11.12, -5.72], [-11.12, -5.12], [-9.88, -5.72], [-9.88, -5.12]]) addBox(bag, C('#7d5a35'), 0.1, 0.52, 0.1, lx, CY + 0.33, lz, {});
  for (const bz of [-5.92, -4.92]) {
    addBox(bag, C('#b58a55'), 1.25, 0.08, 0.3, -10.5, CY + 0.36, bz, {});
    for (const lx of [-11.02, -9.98]) addBox(bag, C('#7d5a35'), 0.09, 0.34, 0.22, lx, CY + 0.17, bz, {});
  }
  // 桌上碗盘茶壶
  for (const [bx, bz, cc] of [[-10.86, -5.36, '#f3ead2'], [-10.5, -5.2, '#f3ead2'], [-10.16, -5.48, '#f3ead2'], [-10.78, -5.62, '#dcaa55']]) {
    addCyl(bag, C(cc), 0.12, 0.085, 0.055, bx, CY + 0.69, bz, { seg: 10 });
  }
  addSphere(bag, C('#ecdfc0'), 0.1, -10.33, CY + 0.74, -5.55, { ws: 7, hs: 5, scale: [1, 0.72, 1] });
  addSphere(bag, C('#f1e5c8'), 0.075, -10.5, CY + 0.73, -5.58, { ws: 6, hs: 4, scale: [1, 0.68, 1] });
  addSphere(bag, C('#8b6247'), 0.115, -10.08, CY + 0.74, -5.24, { ws: 8, hs: 6 });
  addBeam(bag, C('#8b6247'), [-9.99, CY + 0.76, -5.24], [-9.85, CY + 0.83, -5.2], 0.022, { seg: 4 });
  addTorus(bag, C('#7b5638'), 0.075, 0.018, -10.19, CY + 0.77, -5.22, { rseg: 4, tseg: 9 });
  // 石磨（院西）
  addBox(bag, C('#8d806c'), 0.92, 0.34, 0.92, -12.5, CY + 0.17, -5.3, {});
  addCyl(bag, C('#9b978a'), 0.53, 0.56, 0.17, -12.5, CY + 0.43, -5.3, { seg: 14 });
  addCyl(bag, C('#a7a396'), 0.44, 0.46, 0.2, -12.5, CY + 0.61, -5.3, { seg: 14 });
  addCyl(bag, C('#4a443c'), 0.07, 0.07, 0.05, -12.5, CY + 0.72, -5.3, { seg: 8 });
  addBeam(bag, C('#7a5a36'), [-12.5, CY + 0.69, -5.3], [-12.0, CY + 0.69, -4.98], 0.035, { seg: 5 });
  addCyl(bag, C('#8a6a42'), 0.035, 0.035, 0.28, -11.98, CY + 0.69, -4.96, { seg: 5 });
  // 陶罐
  const jar = (x, y, z, r, h, c = '#a8683f') => {
    addSphere(bag, C(c), r, x, y + h * 0.48, z, { ws: 8, hs: 6, scale: [1, h / (r * 1.7), 1] });
    addCyl(bag, C(c).multiplyScalar(0.85), r * 0.52, r * 0.68, h * 0.2, x, y + h * 0.96, z, { seg: 8 });
    addCyl(bag, C('#d9b06a'), r * 0.58, r * 0.58, 0.045, x, y + h * 1.07, z, { seg: 8 });
  };
  jar(-13.02, CY, -6.3, 0.22, 0.55, '#a4663f');
  jar(-12.62, CY, -6.42, 0.17, 0.44, '#b47848');
  jar(-12.82, CY, -5.92, 0.14, 0.35, '#8f5b3c');
  // 柴垛
  for (let i = 0; i < 9; i++) {
    const row = i < 5 ? 0 : i < 8 ? 1 : 2;
    const k = i < 5 ? i : i < 8 ? i - 5 : i - 8;
    addCyl(bag, C(i % 2 ? '#8f6a3f' : '#7a5832'), 0.1, 0.11, 0.95, -8.15 + (row ? 0.17 : 0), CY + 0.13 + row * 0.19, -6.34 + k * 0.22, { rx: Math.PI / 2, seg: 6 });
    addCyl(bag, C('#b39163'), 0.075, 0.075, 0.02, -8.15 + (row ? 0.17 : 0), CY + 0.13 + row * 0.19, -5.855 + k * 0.22, { rx: Math.PI / 2, seg: 6 });
  }
  // 晾晒架（厨房前）：玉米 + 辣椒 + 一块布
  for (const px of [-8.55, -7.3]) addBox(bag, C('#7b5835'), 0.09, 1.95, 0.09, px, CY + 0.98, -6.38, {});
  addBeam(bag, C('#8a663c'), [-8.6, CY + 1.92, -6.38], [-7.25, CY + 1.92, -6.38], 0.035, { seg: 5 });
  for (let i = 0; i < 5; i++) {
    const x = -8.42 + i * 0.21;
    if (i < 3) {
      for (let k = 0; k < 4; k++) addSphere(bag, C('#e3b94f').multiplyScalar(0.9 + k * 0.04), 0.075, x, CY + 1.72 - k * 0.115, -6.36, { ws: 6, hs: 5, scale: [0.9, 1.15, 0.9] });
      addCyl(bag, C('#b9974c'), 0.045, 0.04, 0.45, x, CY + 1.48, -6.36, { seg: 5 });
    } else {
      for (let k = 0; k < 5; k++) addCone(bag, C('#c43c26'), 0.045, 0.16, x + (k % 2 ? 0.03 : -0.03), CY + 1.72 - k * 0.1, -6.35, { rx: 0.3, rz: 0.2, seg: 5 });
    }
  }
  // 门边灯笼
  addLantern(ctx, -11.18, 2.52, -6.66, 0.145, null, '#ffb352');
  addLantern(ctx, -9.55, 2.52, -6.66, 0.145, null, '#ffb352');
  // 檐下挂的玉米辣椒串
  for (let i = 0; i < 4; i++) {
    const x = -12.0 + i * 0.62;
    if (i % 2 === 0) {
      for (let k = 0; k < 4; k++) addSphere(bag, C('#e8bd50'), 0.07, x, 2.62 - k * 0.12, -6.6, { ws: 6, hs: 4, scale: [0.85, 1.2, 0.85] });
    } else {
      for (let k = 0; k < 5; k++) addCone(bag, C('#c73d28'), 0.04, 0.14, x + (k % 2 ? 0.02 : -0.02), 2.64 - k * 0.115, -6.58, { rx: 0.2, seg: 4 });
    }
    addBeam(bag, C('#5b4029'), [x, 2.86, -6.6], [x, 2.55, -6.6], 0.012, { seg: 3 });
  }
  // 晾衣绳（院子东侧）+ 布（会摆）
  addBox(bag, C('#7b5835'), 0.08, 2.05, 0.08, -7.42, CY + 1.02, -5.95, {});
  addBox(bag, C('#7b5835'), 0.08, 2.05, 0.08, -7.42, CY + 1.02, -4.62, {});
  addBeam(bag, C('#4c3a28'), [-7.42, CY + 2.0, -5.95], [-7.42, CY + 2.0, -4.62], 0.016, { seg: 4 });
  clothBatch.add({ x: -7.42, y: CY + 1.98, z: -5.62, w: 0.62, h: 0.8, ry: Math.PI / 2, color: '#cfe0d2', curl: 0.14, phase: 0.4 });
  clothBatch.add({ x: -7.42, y: CY + 1.98, z: -5.0, w: 0.5, h: 0.68, ry: Math.PI / 2, color: '#ead8b2', curl: 0.15, phase: 1.7 });
  clothBatch.add({ x: -7.42, y: CY + 1.98, z: -4.82, w: 0.2, h: 0.5, ry: Math.PI / 2, color: '#c56a45', curl: 0.16, phase: 2.6 });
  // 小凳 / 竹筐
  addBox(bag, C('#a67a47'), 0.42, 0.08, 0.34, -11.95, CY + 0.38, -4.75, { ry: 0.2 });
  addBox(bag, C('#7d5a35'), 0.07, 0.36, 0.07, -12.05, CY + 0.18, -4.8, {});
  addBox(bag, C('#7d5a35'), 0.07, 0.36, 0.07, -11.82, CY + 0.18, -4.7, {});
  addCyl(bag, C('#c39a58'), 0.24, 0.18, 0.34, -9.1, CY + 0.17, -6.55, { seg: 10 });
  addCyl(bag, C('#e4c576'), 0.2, 0.2, 0.05, -9.1, CY + 0.36, -6.55, { seg: 10 });
  // 晾着的玉米筐
  for (let i = 0; i < 4; i++) addSphere(bag, C('#e5bd55'), 0.075, -9.2 + i * 0.07, CY + 0.42, -6.55, { ws: 5, hs: 4 });

  return { homeAnchor: [-9.4, 3.2, -4.28], smokeChimney, smokeKitchen, gateX: -9.4, gateZ: -4.32 };
}

// ============================================================
// B. 留种祠（续灯院）
// ============================================================
function buildSeedhall(ctx, clothBatch, rng) {
  const bag = ctx.matteBag, glow = ctx.glowBag;
  const SX = -8.7, SZ = -11.4;
  const TY = terrainHeight(SX, SZ) + 0.24;
  // 台基
  addBox(bag, C('#958b78'), 4.0, 0.46, 2.7, SX, TY - 0.23, SZ, {});
  addBox(bag, C('#a99d87'), 3.7, 0.08, 2.4, SX, TY + 0.02, SZ, {});
  // 台阶
  addBox(bag, C('#a49a85'), 1.6, 0.2, 0.5, SX, TY - 0.34, SZ + 1.52, {});
  addBox(bag, C('#9a907c'), 1.9, 0.18, 0.5, SX, TY - 0.52, SZ + 1.84, {});
  // —— 祠堂主体 ——
  const W = 3.15, D = 1.85, wallH = 1.88;
  const y0 = TY + 0.06;
  addBox(bag, C('#8f8069'), W + 0.3, 0.28, D + 0.26, SX, y0 + 0.14, SZ, {});
  addBox(bag, C('#e9dfc5'), W, wallH, D, SX, y0 + 0.28 + wallH / 2, SZ, {});
  // 木柱
  for (const px of [SX - W / 2 + 0.12, SX - 1.12, SX + 1.12, SX + W / 2 - 0.12]) {
    addBox(bag, C('#6b422c'), 0.17, wallH + 0.3, 0.17, px, y0 + 0.28 + wallH / 2, SZ + D / 2 + 0.22, {});
  }
  // —— 门 ——
  addBox(bag, C('#3a2b1e'), 1.02, 1.56, 0.08, SX, y0 + 0.28 + 0.8, SZ + D / 2 + 0.045, {});
  glow.add(new THREE.BoxGeometry(0.82, 1.3, 0.05), C('#ffc66a'), { position: [SX, y0 + 0.28 + 0.78, SZ + D / 2 + 0.08] });
  addBox(bag, C('#5a3a26'), 0.07, 1.56, 0.1, SX - 0.1, y0 + 0.28 + 0.8, SZ + D / 2 + 0.1, {});
  addBox(bag, C('#5a3a26'), 0.07, 1.56, 0.1, SX + 0.1, y0 + 0.28 + 0.8, SZ + D / 2 + 0.1, {});
  // 门楣
  addBox(bag, C('#6b422c'), 2.4, 0.16, 0.18, SX, y0 + 1.93, SZ + D / 2 + 0.2, {});
  // 「留种祠」匾
  addPlaque(ctx, { text: '留种祠', seal: '种', x: SX, y: y0 + 2.02, z: SZ + D / 2 + 0.32, w: 1.78, h: 0.52 });
  // 屋顶（墨青瓦 + 金脊）
  gableRoof(ctx, {
    cx: SX, cz: SZ, w: W, d: D, eaveY: y0 + 2.34, rise: 1.22, overhangX: 0.52, overhangD: 0.68,
    color: '#435f58', ribColor: '#32494a', ridgeColor: '#b69150', ribs: 7, gableColor: '#e9dfc5', gableBaseY: y0 + 2.16, rows: true,
  });
  // 屋脊两端的翘角
  for (const side of [-1, 1]) {
    addBeam(bag, C('#b69150'), [SX + side * 2.05, y0 + 3.56, SZ], [SX + side * 2.4, y0 + 3.86, SZ], 0.07, { seg: 5, rTop: 0.03 });
  }
  // 门旁小窗（暖光）
  for (const wx of [SX - 1.35, SX + 1.35]) {
    addBox(bag, C('#59402c'), 0.62, 0.62, 0.1, wx, y0 + 1.62, SZ + D / 2 + 0.03, {});
    glow.add(new THREE.BoxGeometry(0.46, 0.46, 0.05), C('#ffbe62'), { position: [wx, y0 + 1.62, SZ + D / 2 + 0.07] });
    addBox(bag, C('#4b3524'), 0.04, 0.48, 0.04, wx, y0 + 1.62, SZ + D / 2 + 0.1, {});
    addBox(bag, C('#4b3524'), 0.48, 0.04, 0.04, wx, y0 + 1.62, SZ + D / 2 + 0.1, {});
  }
  // 檐下挂的种子罐 / 葫芦（细绳 + 小陶罐）
  for (let i = 0; i < 7; i++) {
    const x = SX - 1.35 + i * 0.45;
    const isGourd = i % 3 === 1;
    const yy = y0 + 2.0 - (i % 2) * 0.05;
    addBeam(bag, C('#4a3826'), [x, y0 + 2.3, SZ + D / 2 + 0.42], [x, yy - 0.02, SZ + D / 2 + 0.42], 0.011, { seg: 3 });
    if (isGourd) {
      addSphere(bag, C('#d6ae62'), 0.105, x, yy - 0.15, SZ + D / 2 + 0.42, { ws: 7, hs: 5, scale: [1, 0.82, 1] });
      addSphere(bag, C('#cba24f'), 0.065, x, yy - 0.28, SZ + D / 2 + 0.42, { ws: 7, hs: 5, scale: [1, 0.85, 1] });
      addCyl(bag, C('#7b5b35'), 0.02, 0.026, 0.07, x, yy - 0.05, SZ + D / 2 + 0.42, { seg: 4 });
    } else {
      addSphere(bag, C(i % 2 ? '#a96a41' : '#b97a4a'), 0.1, x, yy - 0.13, SZ + D / 2 + 0.42, { ws: 8, hs: 6, scale: [1, 1.15, 1] });
      addCyl(bag, C('#8a5632'), 0.055, 0.075, 0.07, x, yy - 0.035, SZ + D / 2 + 0.42, { seg: 6 });
      addBox(bag, C('#efe2b8'), 0.12, 0.075, 0.012, x, yy - 0.14, SZ + D / 2 + 0.52, {});
    }
  }
  // 风铃：4 根小铜管
  for (let i = 0; i < 4; i++) {
    const x = SX + 1.05 + i * 0.1;
    addBeam(bag, C('#5b4530'), [x, y0 + 2.3, SZ + D / 2 + 0.5], [x, y0 + 2.06, SZ + D / 2 + 0.5], 0.009, { seg: 3 });
    addCyl(bag, C(i % 2 ? '#c9b177' : '#b79d63'), 0.022, 0.022, 0.22 + i * 0.035, x, y0 + 1.93, SZ + D / 2 + 0.5, { seg: 6 });
  }
  addCyl(bag, C('#c7a85e'), 0.07, 0.07, 0.06, SX + 1.21, y0 + 2.33, SZ + D / 2 + 0.5, { seg: 8 });
  // —— 续灯台：一排放着的小油灯（暖光） ——
  addBox(bag, C('#7b5835'), 1.05, 0.06, 0.3, SX + 1.15, y0 + 0.89, SZ + D / 2 + 0.34, {});
  addBox(bag, C('#6a4a2e'), 0.07, 0.62, 0.07, SX + 0.66, y0 + 0.56, SZ + D / 2 + 0.34, {});
  addBox(bag, C('#6a4a2e'), 0.07, 0.62, 0.07, SX + 1.64, y0 + 0.56, SZ + D / 2 + 0.34, {});
  for (let i = 0; i < 4; i++) {
    const x = SX + 0.8 + i * 0.235;
    addCyl(bag, C('#c79a54'), 0.07, 0.055, 0.08, x, y0 + 0.96, SZ + D / 2 + 0.34, { seg: 8 });
    glow.add(new THREE.SphereGeometry(0.052, 6, 5), C('#ffd67f'), { position: [x, y0 + 1.03, SZ + D / 2 + 0.34], scale: [1, 1.35, 1] });
  }
  // 供桌 + 香炉（门前）
  addBox(bag, C('#8b6038'), 0.9, 0.08, 0.42, SX - 0.35, y0 + 0.48, SZ + D / 2 + 0.62, {});
  addBox(bag, C('#6f4c2d'), 0.07, 0.46, 0.07, SX - 0.74, y0 + 0.24, SZ + D / 2 + 0.62, {});
  addBox(bag, C('#6f4c2d'), 0.07, 0.46, 0.07, SX + 0.04, y0 + 0.24, SZ + D / 2 + 0.62, {});
  addSphere(bag, C('#8a7c63'), 0.11, SX - 0.35, y0 + 0.59, SZ + D / 2 + 0.62, { ws: 7, hs: 5, scale: [1.15, 0.85, 1.15] });
  glow.add(new THREE.SphereGeometry(0.028, 5, 4), C('#ff9d4c'), { position: [SX - 0.35, y0 + 0.7, SZ + D / 2 + 0.62] });

  // —— 种子罐木架（门左） ——
  const rx0 = SX - 2.05, rz0 = SZ + 1.42;
  addBox(bag, C('#7b5835'), 0.09, 1.0, 0.09, rx0, TY + 0.48, rz0 - 0.22, {});
  addBox(bag, C('#7b5835'), 0.09, 1.0, 0.09, rx0 + 1.2, TY + 0.48, rz0 - 0.22, {});
  addBox(bag, C('#a67a48'), 1.42, 0.07, 0.32, rx0 + 0.6, TY + 0.62, rz0 - 0.22, {});
  addBox(bag, C('#a67a48'), 1.42, 0.07, 0.32, rx0 + 0.6, TY + 0.95, rz0 - 0.28, {});
  for (let i = 0; i < 5; i++) {
    const jx = rx0 + 0.1 + i * 0.26;
    const h = 0.28 + (i % 2) * 0.08;
    addSphere(bag, C(i % 2 ? '#ad6d42' : '#b97a4a'), 0.105, jx, TY + 0.82 + h * 0.4, rz0 - 0.22, { ws: 8, hs: 6, scale: [1, h / 0.22, 1] });
    addCyl(bag, C('#8a5632'), 0.055, 0.075, 0.07, jx, TY + 0.82 + h * 0.85, rz0 - 0.22, { seg: 6 });
    addBox(bag, C('#efe2b8'), 0.13, 0.08, 0.012, jx, TY + 0.85 + h * 0.42, rz0 - 0.12, {});
  }
  for (let i = 0; i < 3; i++) {
    addSphere(bag, C('#b47848'), 0.11, rx0 + 0.3 + i * 0.34, TY + 1.13, rz0 - 0.28, { ws: 8, hs: 6, scale: [1, 1.1, 1] });
    addCyl(bag, C('#8a5632'), 0.055, 0.075, 0.06, rx0 + 0.3 + i * 0.34, TY + 1.23, rz0 - 0.28, { seg: 6 });
  }
  // 石灯笼（院前）
  {
    const lx = SX + 2.35, lz = SZ + 1.35, ly = terrainHeight(lx, lz);
    addBox(bag, C('#9a9585'), 0.52, 0.16, 0.52, lx, ly + 0.08, lz, {});
    addCyl(bag, C('#a29d8d'), 0.11, 0.16, 0.7, lx, ly + 0.5, lz, { seg: 6 });
    addBox(bag, C('#a29d8d'), 0.44, 0.36, 0.44, lx, ly + 0.96, lz, {});
    glow.add(new THREE.BoxGeometry(0.23, 0.22, 0.25), C('#ffc568'), { position: [lx, ly + 0.96, lz] });
    addCone(bag, C('#8c8878'), 0.42, 0.3, lx, ly + 1.28, lz, { seg: 4, ry: Math.PI / 4 });
    addSphere(bag, C('#8c8878'), 0.07, lx, ly + 1.48, lz, { ws: 5, hs: 4 });
  }
  // 红布条（门柱）与小旗
  clothBatch.add({ x: SX - 1.52, y: TY + 2.0, z: SZ + 1.3, w: 0.16, h: 0.72, color: '#c4412c', curl: 0.1, phase: 0.7 });
  clothBatch.add({ x: SX + 1.52, y: TY + 2.0, z: SZ + 1.3, w: 0.16, h: 0.82, color: '#c94a31', curl: 0.12, phase: 1.9 });
  // 干草捆 / 帚
  addCyl(bag, C('#c9a55b'), 0.2, 0.24, 0.62, SX - 2.35, TY + 0.32, SZ - 0.4, { seg: 8 });
  addBeam(bag, C('#9a7a45'), [SX + 2.6, TY + 0.05, SZ - 0.2], [SX + 2.72, TY + 1.5, SZ - 0.15], 0.03, { seg: 4 });
  for (let i = 0; i < 5; i++) addCone(bag, C('#cdac62'), 0.05, 0.36, SX + 2.72 + (i - 2) * 0.04, TY + 1.5, SZ - 0.15 + (i - 2) * 0.04, { rx: 0.1, rz: (i - 2) * 0.08, seg: 4 });

  return { seedAnchor: [SX, TY + 3.75, SZ], seedY: TY + 0.06 };
}

// ============================================================
// C. 云渠：水、渠岸、水闸、渠首、水车、磨坊、木桥、金桥
// ============================================================
function buildCanal(ctx, clothBatch, rng) {
  const bag = ctx.matteBag, glow = ctx.glowBag;
  const waterMat = createWaterMaterial({ deep: '#1d5960', shallow: '#5aa8a0', sky: '#ffe3aa', gloss: 1.0, speed: 1.0 });
  const waterMat2 = createWaterMaterial({ deep: '#1f5d63', shallow: '#62aea4', sky: '#ffe3aa', gloss: 0.9, speed: 0.82 });
  ctx.handles.waterMats = [waterMat, waterMat2];

  // —— 渠主槽 / 支渠 / 渠首山溪 ——
  const mainW = ribbonGeometry(CANAL_MAIN, {
    width: (u) => lerp(1.9, 1.55, smoothstep(0, 0.15, u)), segments: 150, y: 0.095, uvScale: 1.0,
  });
  const mainWater = new THREE.Mesh(mainW.geometry, waterMat);
  mainWater.name = 'canal-main-water'; mainWater.renderOrder = 2;
  ctx.root.add(mainWater);
  const brW = ribbonGeometry(CANAL_BRANCH, { width: 1.1, segments: 100, y: 0.095, uvScale: 1.0 });
  const brWater = new THREE.Mesh(brW.geometry, waterMat2);
  brWater.name = 'canal-branch-water'; brWater.renderOrder = 2;
  ctx.root.add(brWater);
  // 渠首山溪（顺坡而下）
  const spW = ribbonGeometry(CANAL_SPRING, {
    width: (u) => lerp(0.55, 0.8, u), segments: 36, uvScale: 1.0,
    yFn: (x, z) => Math.max(0.1, terrainHeight(x, z) + 0.07),
  });
  const spWater = new THREE.Mesh(spW.geometry, waterMat2);
  spWater.name = 'canal-spring'; spWater.renderOrder = 2;
  ctx.root.add(spWater);

  // 水槽底 + 石岸（三条 ribbon 各自成 mesh）
  const bankMat = new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -1 });
  const addStrip = (pts, { width, y = 0.1, color, offset = 0, segs = 80, yFn = null }) => {
    const { geometry } = ribbonGeometry(pts, { width, y, offset, segments: segs, color, yFn });
    const m = new THREE.Mesh(geometry, bankMat);
    m.receiveShadow = true;
    ctx.root.add(m);
    return m;
  };
  // 槽底（深色，压住草）
  addStrip(CANAL_MAIN, { width: (u) => lerp(2.5, 2.15, smoothstep(0, 0.15, u)), y: 0.03, color: '#5e5b45', segs: 120, width2: 1 });
  addStrip(CANAL_BRANCH, { width: 1.6, y: 0.03, color: '#5e5b45', segs: 90 });
  addStrip(CANAL_SPRING, { width: 1.0, y: 0.04, color: '#625f4b', segs: 30, yFn: (x, z) => Math.max(0.03, terrainHeight(x, z) + 0.03) });
  // 石岸（左右各一条）
  for (const side of [-1, 1]) {
    addStrip(CANAL_MAIN, { width: 0.5, y: 0.15, offset: side * 1.02, color: '#a58b62', segs: 120, yFn: (x, z) => Math.max(0.15, terrainHeight(x, z) + 0.13) });
    addStrip(CANAL_MAIN, { width: 0.22, y: 0.2, offset: side * 1.27, color: '#8f7c58', segs: 120, yFn: (x, z) => Math.max(0.18, terrainHeight(x, z) + 0.15) });
    addStrip(CANAL_BRANCH, { width: 0.34, y: 0.14, offset: side * 0.67, color: '#a58b62', segs: 90 });
    addStrip(CANAL_BRANCH, { width: 0.16, y: 0.19, offset: side * 0.84, color: '#8f7c58', segs: 90 });
  }

  // 沿渠石块
  const sm = curveSamples(CANAL_MAIN, 110);
  for (let i = 2; i < sm.samples.length - 2; i += 2) {
    const s = sm.samples[i];
    for (const side of [-1, 1]) {
      if (rng() > 0.72) continue;
      const off = 0.85 + rng() * 0.36;
      const x = s.x + s.nx * off * side + (rng() - 0.5) * 0.2;
      const z = s.z + s.nz * off * side + (rng() - 0.5) * 0.2;
      const r = 0.1 + rng() * 0.17;
      bag.add(new THREE.DodecahedronGeometry(r, 0), C(pick(rng, ['#b0a48d', '#9d917b', '#c0b49a', '#8f8672'])), { position: [x, Math.max(0.13, terrainHeight(x, z) + 0.1), z], ry: rng() * TAU, rx: rng() * 0.7, scale: [1.15, 0.65 + rng() * 0.3, 1] });
    }
  }
  // 渠首山溪两侧的石头
  for (const [rx, rz, rr2] of [[8.7, -9.0, 0.5], [8.0, -8.8, 0.4], [7.7, -7.9, 0.45], [8.4, -7.9, 0.36], [7.1, -6.6, 0.42], [7.9, -6.5, 0.4], [7.5, -6.0, 0.32], [6.5, -5.8, 0.36]]) {
    const y = terrainHeight(rx, rz);
    bag.add(new THREE.DodecahedronGeometry(rr2, 0), C(pick(rng, ['#8a8172', '#9b8f7e', '#7a7061'])), { position: [rx, y + rr2 * 0.2, rz], ry: rng() * TAU, rx: rng() * 0.5, scale: [1, 0.75, 1] });
  }
  // 渠首石碑
  addBox(bag, C('#9b9484'), 0.34, 0.72, 0.16, 6.55, 0.38, -5.55, { ry: 0.3 });
  addBox(bag, C('#8b8474'), 0.44, 0.16, 0.3, 6.55, 0.08, -5.55, { ry: 0.3 });

  // —— 水闸（后中，上堰田北） ——
  const GX = -1.6, GZ = -4.92;
  // 闸墩
  for (const z of [GZ - 0.96, GZ + 0.96]) {
    addBox(bag, C('#8f8a7b'), 0.42, 1.5, 0.46, GX, 0.75, z, {});
    addBox(bag, C('#a9a492'), 0.5, 0.14, 0.54, GX, 1.56, z, {});
  }
  // 横梁 + 小棚顶
  addBox(bag, C('#6a4a2f'), 0.32, 0.28, 2.55, GX, 1.74, GZ, {});
  addBox(bag, C('#7d5636'), 0.68, 0.1, 2.66, GX, 1.96, GZ, {});
  addBox(bag, C('#5d4129'), 0.9, 0.08, 2.45, GX, 2.07, GZ, { rz: 0.0 });
  for (const z of [GZ - 1.28, GZ + 1.28]) {
    addBeam(bag, C('#7d5636'), [GX, 1.5, z], [GX, 1.98, z], 0.055, { seg: 5 });
  }
  // 闸板
  for (let i = 0; i < 4; i++) {
    addBox(bag, C(i % 2 ? '#6b4a2e' : '#775335'), 0.085, 1.24, 0.38, GX - 0.27 + i * 0.18, 0.66, GZ, {});
    addBox(bag, C('#4b4841'), 0.1, 0.09, 0.4, GX - 0.27 + i * 0.18, 1.1, GZ, {});
  }
  addBox(bag, C('#59412b'), 0.15, 0.11, 1.6, GX, 1.3, GZ, {});
  // 绞盘（闸南侧）
  addBox(bag, C('#6f4c2f'), 0.12, 1.5, 0.12, GX + 0.22, 0.75, GZ + 1.22, {});
  addBox(bag, C('#6f4c2f'), 0.12, 1.5, 0.12, GX + 0.22, 0.75, GZ + 1.62, {});
  addCyl(bag, C('#8b653c'), 0.1, 0.1, 0.62, GX + 0.22, 1.38, GZ + 1.42, { rx: Math.PI / 2, seg: 7 });
  addCyl(bag, C('#9b7446'), 0.05, 0.05, 0.62, GX + 0.5, 1.38, GZ + 1.42, { rx: Math.PI / 2, seg: 6 });
  addTorus(bag, C('#a6804f'), 0.28, 0.035, GX + 0.22, 1.38, GZ + 1.76, { rseg: 4, tseg: 14 });
  for (let i = 0; i < 4; i++) addBox(bag, C('#8b653c'), 0.34, 0.03, 0.03, GX + 0.22, 1.38, GZ + 1.76, { rz: i * Math.PI / 4 });
  addBeam(bag, C('#c9b78a'), [GX + 0.22, 1.38, GZ + 1.42], [GX + 0.22, 1.55, GZ + 0.1], 0.016, { seg: 4 });
  // 「云渠」匾
  addPlaque(ctx, { text: '云渠', seal: '渠', x: GX, y: 2.26, z: GZ + 1.3, w: 1.24, h: 0.44 });
  // 闸下白沫
  for (let i = 0; i < 3; i++) {
    bag.add(new THREE.SphereGeometry(0.22 - i * 0.04, 6, 4), C('#e9f2ee'), { position: [GX - 0.2 + i * 0.16, 0.16, GZ + 0.62 + i * 0.13], scale: [1.4, 0.28, 0.8] });
  }
  // 闸边小石灯
  addBox(bag, C('#9b9483'), 0.26, 0.5, 0.26, GX + 0.95, 0.25, GZ + 0.96, {});
  glow.add(new THREE.BoxGeometry(0.16, 0.16, 0.18), C('#ffc568'), { position: [GX + 0.95, 0.58, GZ + 0.96] });

  // —— 渠首到水车之间的水车 + 磨坊 ——
  const WX = -8.95, WY = 1.0, WZ = 0.55;
  // 支架
  for (const sx of [-0.42, 0.42]) {
    addBeam(bag, C('#6d4d30'), [WX + sx, 0.05, WZ + 0.28], [WX + sx, 1.02, WZ], 0.065, { seg: 5 });
    addBeam(bag, C('#6d4d30'), [WX + sx, 0.05, WZ - 0.28], [WX + sx, 1.02, WZ], 0.065, { seg: 5 });
  }
  addCyl(bag, C('#5d422a'), 0.075, 0.075, 2.4, WX - 0.55, WY, WZ, { rz: Math.PI / 2, seg: 6 }); // 轴 → 磨坊
  // 水车本体（单独 mesh，可转）
  {
    const wbag = new GeoBag();
    for (const ax of [-0.2, 0.2]) wbag.add(new THREE.TorusGeometry(1.05, 0.055, 5, 22), C('#7d5a36'), { position: [ax, 0, 0], ry: Math.PI / 2 });
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * TAU;
      const cy = Math.cos(a), cz = Math.sin(a);
      wbag.add(new THREE.BoxGeometry(0.04, 1.0, 0.065), C('#8a6540'), { position: [0, cy * 0.52, cz * 0.52], rx: a });
      for (const ax of [-0.19, 0.19]) wbag.add(new THREE.BoxGeometry(0.44, 0.36, 0.07), C(k % 2 ? '#a37a4a' : '#8f6a3f'), { position: [ax, cy * 1.08, cz * 1.08], rx: a });
    }
    wbag.add(new THREE.CylinderGeometry(0.11, 0.11, 0.62, 8), C('#5f432b'), { rz: Math.PI / 2 });
    const wheel = wbag.build(ctx.matteMat, 'waterwheel');
    wheel.position.set(WX, WY, WZ);
    wheel.castShadow = true;
    ctx.root.add(wheel);
    ctx.handles.waterwheel = wheel;
    // 轴上挂的绿苔/水痕（略）
  }

  // 磨坊（水车西侧）
  {
    const MX = -11.2, MZ = 0.25, MW = 2.15, MD = 2.25;
    addBox(bag, C('#948a76'), MW + 0.3, 0.26, MD + 0.3, MX, 0.12, MZ, {});
    addBox(bag, C('#e3d3ac'), MW, 1.82, 0.16, MX, 0.25 + 0.91, MZ - MD / 2 + 0.08, {});
    addBox(bag, C('#d9c79f'), 0.16, 1.82, MD, MX - MW / 2 + 0.08, 0.25 + 0.91, MZ, {});
    addBox(bag, C('#d9c79f'), 0.16, 1.82, 1.3, MX + MW / 2 - 0.08, 0.25 + 0.91, MZ - 0.48, {});
    for (const px of [MX - MW / 2 + 0.08, MX + MW / 2 - 0.08]) for (const pz of [MZ - MD / 2 + 0.08, MZ + MD / 2 - 0.12]) {
      if (px > MX && pz > MZ) continue;
      addBox(bag, C('#6b4a2f'), 0.17, 1.9, 0.17, px, 0.25 + 0.95, pz, {});
    }
    addBox(bag, C('#6b4a2f'), MW + 0.1, 0.16, 0.16, MX, 2.11, MZ + MD / 2 - 0.12, {});
    addBox(bag, C('#6b4a2f'), 0.15, 1.9, 0.15, MX + 0.1, 1.2, MZ + MD / 2 - 0.12, {});
    // 草顶
    gableRoof(ctx, {
      cx: MX, cz: MZ, w: MW, d: MD, eaveY: 2.2, rise: 1.0, overhangX: 0.42, overhangD: 0.5,
      color: '#c7a054', ribColor: '#a8843f', ridgeColor: '#8f6f3a', ribs: 5, gableColor: '#e3d3ac', gableBaseY: 2.1, rows: false, ornament: false,
    });
    // 草檐垂边
    for (let i = 0; i < 7; i++) addCone(bag, C('#b89348'), 0.06, 0.28, MX - 1.15 + i * 0.38, 2.24, MZ + MD / 2 + 0.52, { rx: Math.PI, seg: 4 });
    // 磨盘
    addCyl(bag, C('#908b7d'), 0.68, 0.72, 0.3, MX, 0.52, MZ + 0.15, { seg: 16 });
    addCyl(bag, C('#a6a093'), 0.55, 0.58, 0.24, MX, 0.79, MZ + 0.15, { seg: 16 });
    addCyl(bag, C('#4e483e'), 0.075, 0.075, 0.05, MX, 0.93, MZ + 0.15, { seg: 8 });
    addBeam(bag, C('#7d5a35'), [MX, 0.9, MZ + 0.15], [MX + 0.62, 0.9, MZ + 0.42], 0.045, { seg: 5 });
    addCyl(bag, C('#8a6c44'), 0.04, 0.04, 0.3, MX + 0.64, 0.92, MZ + 0.43, { seg: 5 });
    // 漏斗 + 面粉袋
    addCone(bag, C('#8a6a42'), 0.32, 0.5, MX - 0.12, 1.55, MZ + 0.12, { seg: 8, rx: Math.PI });
    addCyl(bag, C('#6b4d30'), 0.04, 0.04, 0.7, MX - 0.12, 2.08, MZ + 0.12, { seg: 4 });
    addSphere(bag, C('#e7dcc0'), 0.26, MX + 0.72, 0.46, MZ + 0.62, { ws: 8, hs: 6, scale: [1.05, 1.1, 1.0] });
    addCyl(bag, C('#d5c6a4'), 0.08, 0.18, 0.16, MX + 0.72, 0.76, MZ + 0.62, { seg: 7 });
    addSphere(bag, C('#e3d6b8'), 0.23, MX + 1.02, 0.43, MZ + 0.34, { ws: 8, hs: 6 });
    addCyl(bag, C('#d5c6a4'), 0.07, 0.16, 0.14, MX + 1.02, 0.67, MZ + 0.34, { seg: 7 });
    // 「磨坊」小木牌
    addPlaque(ctx, { text: '磨坊', x: MX, y: 2.68, z: MZ + MD / 2 + 0.54, w: 0.86, h: 0.32 });
    // 门口挂的油灯
    addLantern(ctx, MX + 0.85, 1.95, MZ + MD / 2 + 0.28, 0.11, null, '#ffb04a');
  }

  // —— 长明灶门前的木桥 ——
  {
    const A = [-9.55, -2.64], B = [-7.05, -2.38];
    const cx = (A[0] + B[0]) / 2, cz = (A[1] + B[1]) / 2;
    const dx = B[0] - A[0], dz = B[1] - A[1];
    const len = Math.hypot(dx, dz);
    const ang = Math.atan2(dz, dx);
    const ryp = Math.PI / 2 - ang;
    // 桥板（微拱）
    const N = 7;
    for (let i = 0; i < N; i++) {
      const t = (i + 0.5) / N;
      const x = A[0] + dx * t, z = A[1] + dz * t;
      const y = 0.34 + Math.sin(t * Math.PI) * 0.2;
      addBox(bag, C(i % 2 ? '#b58a54' : '#a67b48'), 1.28, 0.09, len / N + 0.03, x, y, z, { ry: ryp });
    }
    // 桥头石 + 栏杆
    for (const [px, pz] of [A, B]) addBox(bag, C('#8f8776'), 1.45, 0.42, 0.4, px, 0.19, pz, { ry: ryp });
    for (const side of [-1, 1]) {
      const ox = -Math.sin(ang) * 0.62 * side, oz = Math.cos(ang) * 0.62 * side;
      for (const t of [0.06, 0.5, 0.94]) {
        const x = A[0] + dx * t + ox, z = A[1] + dz * t + oz;
        const y = 0.34 + Math.sin(t * Math.PI) * 0.2;
        addBox(bag, C('#7a5a36'), 0.09, 0.72, 0.09, x, y + 0.36, z, {});
      }
      for (const hh of [0.42, 0.68]) {
        addBeam(bag, C('#8f6a3f'), [A[0] + ox, 0.34 + hh, A[1] + oz], [B[0] + ox, 0.34 + hh, B[1] + oz], 0.035, { seg: 5 });
      }
    }
  }

  // —— 金桥（往金桥墟的石拱桥，红栏杆） ——
  {
    const A = [6.86, 4.62], B = [9.0, 4.86];
    const cx = (A[0] + B[0]) / 2, cz = (A[1] + B[1]) / 2;
    const dx = B[0] - A[0], dz = B[1] - A[1];
    const len = Math.hypot(dx, dz);
    const ang = Math.atan2(dz, dx);
    const ryp = Math.PI / 2 - ang;
    // 桥台
    for (const [px, pz] of [A, B]) addBox(bag, C('#98907f'), 1.75, 0.55, 0.62, px, 0.26, pz, { ry: ryp });
    // 桥面石板（拱）
    const N = 9;
    for (let i = 0; i < N; i++) {
      const t = (i + 0.5) / N;
      const x = A[0] + dx * t, z = A[1] + dz * t;
      const y = 0.42 + Math.sin(t * Math.PI) * 0.36;
      addBox(bag, C(i % 2 ? '#b3a98f' : '#a69c83'), 1.5, 0.1, len / N + 0.04, x, y, z, { ry: ryp });
    }
    // 拱洞侧墙（用弧度三角近似：一层层短块）
    for (const side of [-1, 1]) {
      const ox = -Math.sin(ang) * 0.78 * side, oz = Math.cos(ang) * 0.78 * side;
      for (let i = 0; i < N; i++) {
        const t = (i + 0.5) / N;
        const x = A[0] + dx * t + ox, z = A[1] + dz * t + oz;
        const y = 0.42 + Math.sin(t * Math.PI) * 0.36;
        addBox(bag, C('#928a79'), 0.1, 0.28, len / N + 0.02, x, y + 0.14, z, { ry: ryp });
        // 红栏杆柱（两端与中间）
        if (i === 1 || i === 4 || i === 7) {
          addBox(bag, C('#9c3f2b'), 0.16, 0.78, 0.16, x, y + 0.44, z, {});
          addSphere(bag, C('#d3ab5a'), 0.1, x, y + 0.87, z, { ws: 6, hs: 4 });
        }
        // 红栏横木
        addBeam(bag, C('#a8462e'), [x - dx / N * 0.5, y + 0.52, z - dz / N * 0.5], [x + dx / N * 0.5, y + 0.52, z + dz / N * 0.5], 0.04, { seg: 5 });
      }
    }
    // 桥头金字「金桥」小碑
    addBox(bag, C('#8c8575'), 0.26, 0.6, 0.16, 9.25, 0.32, 5.2, { ry: 0.1 });
    addPlaque(ctx, { text: '金桥', x: 9.28, y: 1.3, z: 5.3, w: 0.72, h: 0.3 });
  }

  // 渠边小石阶 & 洗衣石
  addBox(bag, C('#a39882'), 0.9, 0.12, 0.6, -5.6, 0.1, 2.15, { ry: 0.3 });
  addBox(bag, C('#a39882'), 0.6, 0.1, 0.44, -5.9, 0.19, 2.72, { ry: 0.3 });

  return { canalAnchor: [GX, 2.95, GZ], gateX: GX, gateZ: GZ };
}

// ============================================================
// D. 金桥墟
// ============================================================
function buildMarket(ctx, clothBatch, rng) {
  const bag = ctx.matteBag, glow = ctx.glowBag, mg = ctx.marketGlowBag;
  const MX = 11.35, MZ = 2.85;

  // —— 墟场地面 ——
  const groundOutline = roundedFieldOutline(4.7, 5.3, { nw: 0.6, ne: 0.5, se: 0.7, sw: 0.6 });
  const gg = patchGeometry(groundOutline, 0.075, -0.08, '#c3a16a', '#8d7047', '#8d7047');
  const gm = new THREE.Mesh(gg, new THREE.MeshLambertMaterial({ vertexColors: true }));
  gm.position.set(MX, 0, MZ);
  gm.receiveShadow = true;
  ctx.root.add(gm);
  // 几块石板
  for (const [sx, sz, sw, sd, sr] of [[10.6, 4.0, 1.1, 0.8, 0.1], [11.4, 3.6, 1.0, 0.7, -0.15], [11.0, 2.6, 1.2, 0.7, 0.05], [10.3, 3.2, 0.8, 0.7, 0.2]]) {
    addBox(bag, C('#b7aa8f'), sw, 0.055, sd, sx, 0.1, sz, { ry: sr });
  }

  // —— 牌楼：金桥墟 ——
  {
    const gx = 10.78, gz = 5.34;
    for (const px of [gx - 1.02, gx + 1.02]) {
      addBox(bag, C('#968b77'), 0.44, 0.36, 0.44, px, 0.19, gz, {});
      addBox(bag, C('#6b3f2a'), 0.26, 3.05, 0.26, px, 1.8, gz, {});
      addBox(bag, C('#b14a2f'), 0.32, 0.12, 0.32, px, 2.9, gz, {});
    }
    addBox(bag, C('#6b3f2a'), 2.7, 0.28, 0.34, gx, 3.0, gz, {});
    addBox(bag, C('#7a4930'), 2.3, 0.18, 0.3, gx, 3.3, gz, {});
    // 小瓦顶
    addBox(bag, C('#4a615a'), 3.25, 0.12, 0.86, gx, 3.44, gz, { rx: 0.0 });
    addBox(bag, C('#4a615a'), 3.25, 0.14, 0.6, gx, 3.56, gz, {});
    addBox(bag, C('#b69150'), 3.36, 0.1, 0.14, gx, 3.67, gz, {});
    for (const side of [-1, 1]) addBeam(bag, C('#b69150'), [gx + side * 1.64, 3.6, gz], [gx + side * 1.88, 3.84, gz], 0.065, { seg: 5, rTop: 0.03 });
    addPlaque(ctx, { text: '金桥墟', seal: '墟', x: gx, y: 2.62, z: gz + 0.2, w: 2.0, h: 0.6 });
    addLantern(ctx, gx - 0.82, 2.3, gz + 0.3, 0.15, mg, '#ffac4a');
    addLantern(ctx, gx + 0.82, 2.3, gz + 0.3, 0.15, mg, '#ffac4a');
    // 红绸带
    clothBatch.add({ x: gx - 1.02, y: 2.92, z: gz + 0.18, w: 0.2, h: 0.9, color: '#c3452d', curl: 0.12, phase: 0.5 });
    clothBatch.add({ x: gx + 1.02, y: 2.92, z: gz + 0.18, w: 0.2, h: 0.8, color: '#c3452d', curl: 0.12, phase: 2.1 });
  }

  // —— 金穗粜行（后排大摊） ——
  {
    const A = { x: 11.55, z: 1.5 };
    // 柜台
    addBox(bag, C('#96703f'), 2.5, 0.72, 0.5, A.x, 0.44, A.z + 0.62, {});
    addBox(bag, C('#c69a5f'), 2.66, 0.09, 0.64, A.x, 0.85, A.z + 0.62, {});
    for (let i = 0; i < 9; i++) addBox(bag, C(i % 2 ? '#7d5a35' : '#8a653c'), 0.07, 0.62, 0.06, A.x - 1.1 + i * 0.275, 0.45, A.z + 0.88, {});
    // 后架
    for (const px of [A.x - 1.2, A.x + 1.2]) addBox(bag, C('#6b4a2f'), 0.14, 2.5, 0.14, px, 1.3, A.z - 0.55, {});
    for (const sy of [0.72, 1.28, 1.84]) {
      addBox(bag, C('#8a653c'), 2.5, 0.08, 0.42, A.x, sy, A.z - 0.55, {});
      // 架上粮袋 / 罐
      for (let i = 0; i < 4; i++) {
        const x = A.x - 0.88 + i * 0.58;
        if ((i + Math.round(sy * 10)) % 2 === 0) {
          addSphere(bag, C(pick(rng, ['#dcc79a', '#cbb384', '#e5d2a6'])), 0.17, x, sy + 0.16, A.z - 0.5, { ws: 7, hs: 5, scale: [1.05, 0.9, 0.82] });
          addCyl(bag, C('#b9a47a'), 0.06, 0.11, 0.12, x, sy + 0.31, A.z - 0.5, { seg: 6 });
        } else {
          addSphere(bag, C(pick(rng, ['#a96a41', '#b97a4a', '#8f5c3b'])), 0.14, x, sy + 0.15, A.z - 0.5, { ws: 7, hs: 5, scale: [1, 1.15, 1] });
        }
      }
    }
    // 四柱 + 条纹棚
    for (const px of [A.x - 1.36, A.x + 1.36]) for (const pz of [A.z - 0.7, A.z + 1.02]) addBox(bag, C('#6d4b2e'), 0.13, 2.55, 0.13, px, 1.35, pz, {});
    const awnTex = texStripes('#c98f4c', '#f2e3c1', 8);
    awnTex.repeat.set(1, 1);
    const awnMat = new THREE.MeshLambertMaterial({ map: awnTex, side: THREE.DoubleSide });
    const awn = new THREE.Mesh(new THREE.PlaneGeometry(3.05, 1.98), awnMat);
    awn.position.set(A.x, 2.62, A.z + 0.16);
    awn.rotation.x = -Math.PI / 2 + 0.26;
    ctx.root.add(awn);
    ctx.handles.textures.push(awnTex);
    ctx.handles.marketAwnings = ctx.handles.marketAwnings || [];
    ctx.handles.marketAwnings.push(awn);
    // 棚沿垂布
    clothBatch.add({ x: A.x - 1.35, y: 2.42, z: A.z + 1.14, w: 0.32, h: 0.42, color: '#d9c18f', curl: 0.05, segX: 1, segY: 2 });
    clothBatch.add({ x: A.x + 1.35, y: 2.42, z: A.z + 1.14, w: 0.32, h: 0.42, color: '#c98f4c', curl: 0.05, segX: 1, segY: 2 });
    // 柜台前「金穗粜行」匾
    addPlaque(ctx, { text: '金穗粜行', seal: '粜', x: A.x, y: 0.47, z: A.z + 1.02, w: 1.55, h: 0.42 });
    // 秤 / 算盘 / 粮斗
    addBox(bag, C('#7b5b37'), 1.1, 0.05, 0.12, A.x - 0.55, 0.92, A.z + 0.62, {});
    addBeam(bag, C('#6a4a2c'), [A.x - 0.55, 1.04, A.z + 0.62], [A.x - 0.55, 0.94, A.z + 0.62], 0.03, { seg: 4 });
    addCyl(bag, C('#b48d4e'), 0.18, 0.2, 0.2, A.x - 0.55, 1.06, A.z + 0.62, { seg: 9 });
    addCyl(bag, C('#8a6a40'), 0.18, 0.2, 0.2, A.x + 0.72, 1.0, A.z + 0.62, { seg: 9 });
    addCyl(bag, C('#e2bf66'), 0.16, 0.16, 0.06, A.x + 0.72, 1.1, A.z + 0.62, { seg: 9 });
    addBox(bag, C('#6d4d2e'), 0.42, 0.04, 0.26, A.x + 0.05, 0.94, A.z + 0.58, { ry: 0.1 });
    // 麻袋（柜前）
    const sack = (x, z, s = 1, c = '#dcc79a') => {
      addSphere(bag, C(c), 0.28 * s, x, 0.3 * s, z, { ws: 8, hs: 6, scale: [1.0, 1.12, 0.95] });
      addCyl(bag, C('#c7b58a'), 0.09 * s, 0.16 * s, 0.16 * s, x, 0.62 * s, z, { seg: 6 });
      addBeam(bag, C('#8d6a3f'), [x - 0.1 * s, 0.68 * s, z], [x + 0.1 * s, 0.68 * s, z], 0.025, { seg: 4 });
      addBox(bag, C('#a63e2b'), 0.18 * s, 0.14 * s, 0.04, x, 0.38 * s, z + 0.27 * s, {});
    };
    sack(12.95, 2.02, 1.0); sack(12.55, 2.28, 0.85, '#cdb482'); sack(13.08, 2.42, 0.8, '#e3d0a4');
    sack(10.24, 2.32, 0.9); sack(10.52, 2.46, 0.75, '#d3bc8d');
    // 粮斗冒尖
    addCyl(bag, C('#b48d4e'), 0.36, 0.3, 0.34, 10.62, 0.4, 2.38, { seg: 11 });
    addCone(bag, C('#e7c36b'), 0.34, 0.36, 10.62, 0.72, 2.38, { seg: 11 });
    // 麻袋旁木牌价签
    addBox(bag, C('#5b3e28'), 0.05, 0.9, 0.05, 12.2, 0.48, 2.9, {});
    addBox(bag, C('#e6d5ac'), 0.48, 0.34, 0.04, 12.2, 1.0, 2.9, { ry: -0.15 });
  }

  // —— 菜摊（左） ——
  {
    const B = { x: 9.98, z: 2.92, ry: -0.3 };
    const c = Math.cos(B.ry), s = Math.sin(B.ry);
    const P = (lx, lz) => [B.x + lx * c + lz * s, B.z - lx * s + lz * c];
    // 桌面
    addBox(bag, C('#9c7545'), 1.9, 0.1, 0.82, B.x, 0.8, B.z, { ry: B.ry });
    for (const [lx, lz] of [[-0.8, -0.32], [0.8, -0.32], [-0.8, 0.32], [0.8, 0.32]]) {
      const [px, pz] = P(lx, lz);
      addBox(bag, C('#7b5a36'), 0.1, 0.76, 0.1, px, 0.4, pz, { ry: B.ry });
    }
    // 四柱 + 青绿棚
    for (const [lx, lz] of [[-0.98, -0.5], [0.98, -0.5], [-0.98, 0.85], [0.98, 0.85]]) {
      const [px, pz] = P(lx, lz);
      addBox(bag, C('#6d4b2e'), 0.1, 2.42, 0.1, px, 1.25, pz, { ry: B.ry });
    }
    const tex = texStripes('#3f7d78', '#f2e3c1', 7);
    const mat = new THREE.MeshLambertMaterial({ map: tex, side: THREE.DoubleSide });
    const awn = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 1.68), mat);
    awn.position.set(B.x + 0.06, 2.44, B.z + 0.18);
    awn.rotation.set(-Math.PI / 2 + 0.3, 0, B.ry);
    ctx.root.add(awn);
    ctx.handles.textures.push(tex);
    // 竹筐 + 菜
    const basket = (lx, lz, col, n = 5) => {
      const [px, pz] = P(lx, lz);
      addCyl(bag, C('#c59a58'), 0.23, 0.17, 0.24, px, 0.95, pz, { seg: 10 });
      addTorus(bag, C('#9c733d'), 0.23, 0.028, px, 1.07, pz, { rx: Math.PI / 2, rseg: 4, tseg: 12 });
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + 0.4;
        addSphere(bag, C(col).multiplyScalar(0.85 + (i % 3) * 0.1), 0.085, px + Math.cos(a) * 0.11, 1.12 + (i % 2) * 0.04, pz + Math.sin(a) * 0.11, { ws: 6, hs: 4 });
      }
    };
    basket(-0.62, 0.05, '#d98a3d'); basket(-0.05, 0.08, '#86a04c'); basket(0.52, 0.02, '#d6b44f');
    // 吊着的两串蒜 / 辣椒
    for (const [lx, lz, cc] of [[-0.9, 0.55, '#efe6cc'], [0.9, 0.55, '#c5412b']]) {
      const [px, pz] = P(lx, lz);
      for (let i = 0; i < 6; i++) addSphere(bag, C(cc), 0.07, px + (i % 2 ? 0.04 : -0.04), 2.0 - i * 0.11, pz, { ws: 5, hs: 4, scale: [1, 1.15, 1] });
    }
    // 小招牌：鲜
    addPlaque(ctx, { text: '鲜', x: B.x - 0.15, y: 2.28, z: B.z + 0.78, w: 0.62, h: 0.36 });
    addLantern(ctx, B.x + 0.86, 2.1, B.z + 0.74, 0.13, mg, '#ffad4a');
  }

  // —— 布 / 种摊（右） ——
  {
    const Bc = { x: 12.82, z: 3.15, ry: 0.42 };
    const c = Math.cos(Bc.ry), s = Math.sin(Bc.ry);
    const P = (lx, lz) => [Bc.x + lx * c + lz * s, Bc.z - lx * s + lz * c];
    addBox(bag, C('#9c7545'), 1.8, 0.1, 0.82, Bc.x, 0.78, Bc.z, { ry: Bc.ry });
    for (const [lx, lz] of [[-0.76, -0.32], [0.76, -0.32], [-0.76, 0.32], [0.76, 0.32]]) {
      const [px, pz] = P(lx, lz);
      addBox(bag, C('#7b5a36'), 0.1, 0.74, 0.1, px, 0.39, pz, { ry: Bc.ry });
    }
    for (const [lx, lz] of [[-0.96, -0.5], [0.96, -0.5], [-0.96, 0.85], [0.96, 0.85]]) {
      const [px, pz] = P(lx, lz);
      addBox(bag, C('#6d4b2e'), 0.1, 2.4, 0.1, px, 1.24, pz, { ry: Bc.ry });
    }
    const tex = texStripes('#6a5f9a', '#f0e2c6', 7);
    const mat = new THREE.MeshLambertMaterial({ map: tex, side: THREE.DoubleSide });
    const awn = new THREE.Mesh(new THREE.PlaneGeometry(2.24, 1.64), mat);
    awn.position.set(Bc.x + 0.05, 2.42, Bc.z + 0.15);
    awn.rotation.set(-Math.PI / 2 + 0.3, 0, Bc.ry);
    ctx.root.add(awn);
    ctx.handles.textures.push(tex);
    // 布匹（横叠的圆柱）
    const rolls = [['#4d7b86', -0.6], ['#c6a24e', -0.2], ['#a64b36', 0.2], ['#7f8f57', 0.6]];
    for (const [col, lx] of rolls) {
      const [px, pz] = P(lx, 0.06);
      addCyl(bag, C(col), 0.11, 0.11, 0.62, px, 0.96, pz, { rz: Math.PI / 2, ry: Bc.ry + 0.05, seg: 8 });
      addCyl(bag, C('#e7d7b3'), 0.075, 0.075, 0.03, px + 0.33 * c, 0.96, pz - 0.33 * s, { rz: Math.PI / 2, seg: 8 });
    }
    // 垂下来的布（布摊前挂）
    for (const [lx, col] of [[-0.72, '#4d7b86'], [-0.36, '#c6a24e'], [0.02, '#a64b36']]) {
      const [px, pz] = P(lx, 0.9);
      clothBatch.add({ x: px, y: 1.82, z: pz, w: 0.3, h: 0.75, ry: Bc.ry, color: col, curl: 0.1, segX: 1, segY: 3, phase: rng() * 2 });
    }
    // 种子小罐
    for (let i = 0; i < 3; i++) {
      const [px, pz] = P(0.56 + i * 0.01, -0.26 + i * 0.1);
      addSphere(bag, C(['#a96a41', '#b97a4a', '#8f5c3b'][i]), 0.1, px, 0.97, pz, { ws: 7, hs: 5 });
      addBox(bag, C('#efe2b8'), 0.11, 0.07, 0.012, px, 0.97, pz + 0.1, { ry: Bc.ry });
    }
    addPlaque(ctx, { text: '布种', x: Bc.x + 0.1, y: 2.24, z: Bc.z + 0.8, w: 0.72, h: 0.36 });
    addLantern(ctx, Bc.x - 0.82, 2.08, Bc.z + 0.72, 0.13, mg, '#ffad4a');
  }

  // —— 秤台（广场中前） ——
  {
    const sx = 11.42, sz = 4.25;
    addBox(bag, C('#a59a83'), 1.5, 0.24, 1.2, sx, 0.12, sz, {});
    addBox(bag, C('#b9ad94'), 1.34, 0.06, 1.04, sx, 0.27, sz, {});
    // 秤架
    addBox(bag, C('#6d4b2e'), 0.18, 2.35, 0.18, sx - 0.05, 1.46, sz, {});
    addBox(bag, C('#96703f'), 2.1, 0.11, 0.12, sx - 0.05, 2.62, sz, {});
    addSphere(bag, C('#d2aa5c'), 0.12, sx - 0.05, 2.75, sz, { ws: 6, hs: 5 });
    for (const side of [-1, 1]) {
      const ex = sx - 0.05 + side * 1.01;
      addBeam(bag, C('#4f3d2a'), [ex, 2.58, sz], [ex - 0.08, 1.92, sz], 0.012, { seg: 3 });
      addBeam(bag, C('#4f3d2a'), [ex, 2.58, sz], [ex + 0.08, 1.92, sz], 0.012, { seg: 3 });
      addCyl(bag, C('#b28a4a'), 0.32, 0.27, 0.1, ex, 1.86, sz, { seg: 12 });
      addCyl(bag, C('#8a6a3c'), 0.28, 0.28, 0.05, ex, 1.93, sz, { seg: 12 });
      if (side < 0) addCone(bag, C('#e5bf62'), 0.26, 0.26, ex, 2.02, sz, { seg: 12 });
      else addSphere(bag, C('#8a7d68'), 0.16, ex, 2.06, sz, { ws: 7, hs: 5, scale: [1.2, 0.8, 1.0] });
    }
    // 小价牌
    addBox(bag, C('#4d3b28'), 0.06, 1.3, 0.06, sx + 0.82, 0.65, sz + 0.42, {});
    addBox(bag, C('#3f4c3d'), 0.68, 0.52, 0.05, sx + 0.82, 1.14, sz + 0.44, { ry: -0.1 });
    addBox(bag, C('#e9ddb9'), 0.52, 0.045, 0.06, sx + 0.82, 1.26, sz + 0.47, { ry: -0.1 });
    addBox(bag, C('#e9ddb9'), 0.44, 0.04, 0.06, sx + 0.82, 1.16, sz + 0.47, { ry: -0.1 });
    addBox(bag, C('#d5ab5a'), 0.3, 0.035, 0.06, sx + 0.82, 1.07, sz + 0.47, { ry: -0.1 });
  }

  // —— 粮车（右前） ——
  {
    const cx = 12.7, cz = 4.72, ry = -0.35;
    addBox(bag, C('#8c663c'), 1.5, 0.12, 0.85, cx, 0.62, cz, { ry });
    addBox(bag, C('#6d4d2e'), 1.5, 0.36, 0.08, cx, 0.82, cz - 0.42, { ry });
    addBox(bag, C('#6d4d2e'), 1.5, 0.36, 0.08, cx, 0.82, cz + 0.42, { ry });
    for (const s of [-1, 1]) {
      addCyl(bag, C('#5a4029'), 0.44, 0.44, 0.09, cx + Math.cos(ry) * 0.52 + s * 0.02, 0.46, cz - Math.sin(ry) * 0.52 + s * 0.42, { rx: Math.PI / 2, rz: ry, seg: 12 });
      addCyl(bag, C('#b18a54'), 0.07, 0.07, 0.14, cx + Math.cos(ry) * 0.52, 0.46, cz - Math.sin(ry) * 0.52 + s * 0.48, { rx: Math.PI / 2, rz: ry, seg: 6 });
      addBeam(bag, C('#8a653c'), [cx - Math.cos(ry) * 0.8, 0.62, cz + Math.sin(ry) * 0.8 + s * 0.3], [cx - Math.cos(ry) * 1.6, 0.34, cz + Math.sin(ry) * 1.6 + s * 0.3], 0.04, { seg: 4 });
    }
    addSphere(bag, C('#ddc79b'), 0.3, cx - 0.25, 0.95, cz + 0.05, { ws: 8, hs: 6, scale: [1.1, 0.9, 0.95] });
    addSphere(bag, C('#cfb786'), 0.27, cx + 0.25, 0.96, cz - 0.08, { ws: 8, hs: 6, scale: [1.1, 0.9, 0.95] });
    addSphere(bag, C('#e2cfA6'), 0.24, cx + 0.02, 1.18, cz + 0.06, { ws: 8, hs: 6, scale: [1.05, 0.9, 0.95] });
  }

  // —— 灯笼串：从左边高杆到右边高杆 ——
  {
    const pA = [9.28, 3.22], pB = [13.42, 1.86];
    for (const [px, pz, ph] of [[pA[0], pA[1], 3.65], [pB[0], pB[1], 3.65]]) {
      addCyl(bag, C('#8b6a40'), 0.05, 0.07, ph, px, ph / 2 + 0.02, pz, { seg: 5 });
      addBox(bag, C('#6a4c2c'), 0.12, 0.12, 0.5, px, ph - 0.1, pz, { ry: 0.4 });
    }
    const N = 8;
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const x = lerp(pA[0], pB[0], t), z = lerp(pA[1], pB[1], t);
      const y = 3.5 - Math.sin(t * Math.PI) * 0.62;
      if (i > 0) {
        const tp = (i - 0.5) / N;
        const xp = lerp(pA[0], pB[0], tp), zp = lerp(pA[1], pB[1], tp);
        const yp = 3.5 - Math.sin(tp * Math.PI) * 0.62;
        addBeam(bag, C('#3d2e20'), [xp, yp, zp], [x, y, z], 0.012, { seg: 3 });
      }
      if (i > 0 && i < N) {
        addLantern(ctx, x, y - 0.28, z, 0.135, mg, i % 2 ? '#ffab4a' : '#ffbf5e');
      }
    }
  }

  // —— 幌子：粜 / 秤 / 种 ——
  addBanner(ctx, { x: 10.09, y: 3.42, z: 1.06, w: 0.62, h: 1.72, ch: '粜', sub: '金穗', bg: '#9c3f2b', fg: '#f9e5b6', ry: 0.06 });
  addBanner(ctx, { x: 12.2, y: 3.3, z: 5.02, w: 0.58, h: 1.6, ch: '秤', sub: '公平', bg: '#2f5d60', fg: '#f5e7bd', ry: -0.08 });
  addBanner(ctx, { x: 13.62, y: 3.2, z: 3.62, w: 0.56, h: 1.55, ch: '种', sub: '留根', bg: '#5b5130', fg: '#f5e7bd', ry: -0.3 });

  // 墟场边大水缸 + 木桶
  addSphere(bag, C('#8f6544'), 0.45, 9.3, 0.42, 4.35, { ws: 10, hs: 7, scale: [1, 1.05, 1] });
  addCyl(bag, C('#a06f47'), 0.44, 0.44, 0.08, 9.3, 0.86, 4.35, { seg: 14 });
  addCyl(bag, C('#7a5a36'), 0.26, 0.22, 0.42, 12.35, 0.24, 5.05, { seg: 10 });

  return { marketAnchor: [10.35, 4.5, 2.4] };
}

// ============================================================
// E. 雾岭守望台
// ============================================================
function buildWatch(ctx, clothBatch, rng) {
  const bag = ctx.matteBag, glow = ctx.glowBag;
  const WX = 10.6, WZ = -10.0;
  const gh = terrainHeight(WX, WZ);
  const baseTop = gh + 0.38;

  // 石砌台基
  addBox(bag, C('#8c8677'), 2.9, 0.42, 2.9, WX, gh + 0.17, WZ, {});
  addBox(bag, C('#a09987'), 2.6, 0.1, 2.6, WX, gh + 0.4, WZ, {});
  for (const a of [0.4, 1.23, 2.1, 2.9, 3.8, 4.6, 5.5]) {
    bag.add(new THREE.DodecahedronGeometry(0.34, 0), C('#8c8474'), { position: [WX + Math.cos(a) * 1.5, gh + 0.18, WZ + Math.sin(a) * 1.5], ry: a, scale: [1.2, 0.7, 1] });
  }

  // 望楼四柱
  const legH = 2.15;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    addBox(bag, C('#6a4a2e'), 0.2, legH, 0.2, WX + sx * 0.84, baseTop + legH / 2, WZ + sz * 0.84, {});
    addBox(bag, C('#8a8372'), 0.32, 0.16, 0.32, WX + sx * 0.84, baseTop + 0.06, WZ + sz * 0.84, {});
  }
  // 交叉撑
  for (const [a, b] of [[[-0.84, 0.84], [0.84, -0.84]], [[-0.84, -0.84], [0.84, 0.84]]]) {
    for (const sz of [-1, 1]) addBeam(bag, C('#7d5a37'), [WX + a[0], baseTop + 0.2, WZ + sz * 0.84], [WX + b[0], baseTop + legH - 0.2, WZ + sz * 0.84], 0.055, { seg: 5 });
    for (const sx of [-1, 1]) addBeam(bag, C('#7d5a37'), [WX + sx * 0.84, baseTop + 0.2, WZ + a[1]], [WX + sx * 0.84, baseTop + legH - 0.2, WZ + b[1]], 0.055, { seg: 5 });
  }
  // 平台
  const deckY = baseTop + legH + 0.1;
  addBox(bag, C('#8a653c'), 2.5, 0.16, 2.5, WX, deckY, WZ, {});
  addBox(bag, C('#6e4f2f'), 2.66, 0.1, 2.66, WX, deckY - 0.1, WZ, {});
  // 栏杆
  for (const [sx, sz, horiz] of [[0, 1.12, true], [0, -1.12, true], [1.12, 0, false], [-1.12, 0, false]]) {
    for (const off of [-0.95, -0.32, 0.32, 0.95]) {
      const px = WX + (horiz ? off : sx), pz = WZ + (horiz ? sz : off);
      addBox(bag, C('#7a5834'), 0.09, 0.62, 0.09, px, deckY + 0.36, pz, {});
    }
    addBeam(bag, C('#96703f'), horiz ? [WX - 1.02, deckY + 0.68, WZ + sz] : [WX + sx, deckY + 0.68, WZ - 1.02], horiz ? [WX + 1.02, deckY + 0.68, WZ + sz] : [WX + sx, deckY + 0.68, WZ + 1.02], 0.04, { seg: 5 });
    addBeam(bag, C('#8a653c'), horiz ? [WX - 1.0, deckY + 0.38, WZ + sz] : [WX + sx, deckY + 0.38, WZ - 1.0], horiz ? [WX + 1.0, deckY + 0.38, WZ + sz] : [WX + sx, deckY + 0.38, WZ + 1.0], 0.03, { seg: 4 });
  }
  // 楼柱 + 攒尖顶
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) addBox(bag, C('#5f4029'), 0.16, 1.0, 0.16, WX + sx * 0.78, deckY + 0.5, WZ + sz * 0.78, {});
  addBox(bag, C('#6e4f2f'), 1.9, 0.12, 1.9, WX, deckY + 1.06, WZ, {});
  const roofC = new THREE.ConeGeometry(2.0, 1.3, 4, 2);
  bag.add(roofC, C('#52605a'), { position: [WX, deckY + 1.78, WZ], ry: Math.PI / 4 });
  roofC.dispose();
  const roofC2 = new THREE.ConeGeometry(2.08, 0.5, 4, 1);
  bag.add(roofC2, C('#3d4b47'), { position: [WX, deckY + 1.36, WZ], ry: Math.PI / 4 });
  roofC2.dispose();
  addSphere(bag, C('#c19a52'), 0.16, WX, deckY + 2.5, WZ, { ws: 6, hs: 5 });
  for (const [sx, sz] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) {
    addBeam(bag, C('#c19a52'), [WX + sx * 1.22, deckY + 1.2, WZ + sz * 1.22], [WX + sx * 1.5, deckY + 1.42, WZ + sz * 1.5], 0.055, { seg: 5, rTop: 0.028 });
    addSphere(bag, C('#d4ad5a'), 0.06, WX + sx * 1.52, deckY + 1.44, WZ + sz * 1.52, { ws: 5, hs: 4 });
  }

  // 梯子
  {
    const ax = WX - 1.55, az = WZ + 0.82, bx = WX - 0.86, bz = WZ + 0.98;
    for (const off of [-0.22, 0.22]) {
      addBeam(bag, C('#8a653c'), [ax + off, gh + 0.04, az + 0.2], [bx + off, deckY + 0.12, bz], 0.04, { seg: 5 });
    }
    for (let i = 0; i < 6; i++) {
      const t = (i + 0.6) / 6.6;
      const x = lerp(ax, bx, t), z = lerp(az + 0.2, bz, t), y = lerp(gh + 0.3, deckY + 0.05, t);
      addBeam(bag, C('#a17a45'), [x - 0.24, y, z], [x + 0.24, y, z], 0.028, { seg: 4 });
    }
  }

  // 旗杆 + 旗（布会摆）
  const poleTopY = deckY + 2.75;
  addCyl(bag, C('#6d4d30'), 0.04, 0.055, poleTopY - deckY + 0.2, WX + 1.0, (poleTopY + deckY) / 2 + 0.05, WZ + 0.92, { seg: 5 });
  addSphere(bag, C('#d4ad5a'), 0.09, WX + 1.0, poleTopY + 0.06, WZ + 0.92, { ws: 5, hs: 4 });
  {
    const tex = makeFlagTexture('#c14a2f', '#f4d68c', '守');
    const geo = new THREE.PlaneGeometry(1.15, 0.7, 4, 2);
    geo.translate(0.575, -0.35, 0);
    const mat = createWindMaterial(ctx.windUniforms, { mode: 'hang', height: 0.7, amp: 0.36, vertexColors: false, map: tex, alphaTest: 0.2, freq: 2.4 });
    // 让旗面从杆子向右飘：用 plant 模式，高度因子按 y；这里几何 y ∈ [-0.7,0]
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(WX + 1.0, poleTopY - 0.06, WZ + 0.92);
    mesh.rotation.y = 0.12;
    mesh.name = 'watch-flag';
    ctx.root.add(mesh);
    ctx.handles.textures.push(tex);
  }
  // 小号火把旗（装饰）
  addCyl(bag, C('#6d4d30'), 0.03, 0.04, 1.3, WX - 1.0, deckY + 1.55, WZ + 0.94, { seg: 4 });
  clothBatch.add({ x: WX - 1.0, y: deckY + 2.2, z: WZ + 0.94, w: 0.5, h: 0.34, ry: 0.1, color: '#d38a35', curl: 0.16, segX: 2, segY: 2, phase: 0.3 });

  // 烽火盆（平台前右）
  const fireX = WX + 0.66, fireZ = WZ + 0.7, fireY = deckY + 0.36;
  for (let i = 0; i < 3; i++) {
    const a = i * 2.09 + 0.4;
    addBeam(bag, C('#3c3833'), [fireX + Math.cos(a) * 0.32, deckY + 0.06, fireZ + Math.sin(a) * 0.32], [fireX, deckY + 0.42, fireZ], 0.032, { seg: 4 });
  }
  addCyl(bag, C('#3a3632'), 0.34, 0.2, 0.28, fireX, deckY + 0.5, fireZ, { seg: 10 });
  addTorus(bag, C('#605a50'), 0.34, 0.035, fireX, deckY + 0.64, fireZ, { rx: Math.PI / 2, rseg: 4, tseg: 12 });
  glow.add(new THREE.SphereGeometry(0.27, 8, 5), C('#ff8c3a'), { position: [fireX, deckY + 0.63, fireZ], scale: [1, 0.45, 1] });
  // 火盆边柴
  for (let i = 0; i < 4; i++) addCyl(bag, C('#4c3b2b'), 0.035, 0.045, 0.55, fireX + (i - 1.5) * 0.12, deckY + 0.58, fireZ + (i % 2 ? 0.06 : -0.05), { rz: 1.2, ry: i * 0.7, seg: 4 });

  // 望楼前栅栏（弧）
  const fencePts = [[9.0, -8.5], [9.45, -8.28], [9.95, -8.16], [10.5, -8.12], [11.1, -8.17], [11.68, -8.32], [12.2, -8.58]];
  fence(ctx, fencePts, 0.95, '#7d5b38', 2, 0.12);
  // 三垛麦秸由 world 模块放置；这里加围绳与农具
  addCyl(bag, C('#8a6a42'), 0.04, 0.04, 1.85, 8.95, terrainHeight(8.95, -8.15) + 0.95, -8.15, { rz: 0.12, seg: 4 });
  addBox(bag, C('#9a9382'), 0.26, 0.5, 0.06, 9.08, terrainHeight(9.08, -8.15) + 1.92, -8.15, { rz: 0.12 });

  // 界碑
  {
    const bx = 12.55, bz = -8.95, by = terrainHeight(bx, bz);
    addBox(bag, C('#8e8879'), 0.5, 0.2, 0.5, bx, by + 0.1, bz, {});
    addBox(bag, C('#a49d8b'), 0.42, 1.35, 0.28, bx, by + 0.85, bz, {});
    addSphere(bag, C('#a49d8b'), 0.21, bx, by + 1.53, bz, { ws: 8, hs: 5, scale: [1, 0.55, 0.66] });
    const stTex = makeSteleTexture();
    const stMat = new THREE.MeshBasicMaterial({ map: stTex, toneMapped: true });
    const st = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.74), stMat);
    st.position.set(bx, by + 0.98, bz + 0.15);
    ctx.root.add(st);
    ctx.handles.textures.push(stTex);
    // 界碑红布
    clothBatch.add({ x: bx - 0.18, y: by + 1.4, z: bz + 0.2, w: 0.15, h: 0.52, color: '#c3452d', curl: 0.1, phase: 1.1 });
  }

  // 路牌：雾岭守望（坡脚）
  {
    const px = 12.56, pz = -6.98;
    const py = terrainHeight(px, pz);
    addBox(bag, C('#7a5835'), 0.11, 1.85, 0.11, px, py + 0.92, pz, {});
    addBox(bag, C('#8a653c'), 0.9, 0.1, 0.1, px, py + 1.76, pz, {});
    addPlaque(ctx, { text: '雾岭守望', x: px, y: py + 1.56, z: pz + 0.12, w: 1.36, h: 0.42 });
  }

  // —— 战时：巡骑剪影 + 红旗 + 余烬 ——
  const warGroup = new THREE.Group();
  warGroup.name = 'war-riders';
  warGroup.visible = false;
  ctx.root.add(warGroup);
  {
    const wb = new GeoBag();
    const makeRider = (x, z, sc, col, col2) => {
      const y = terrainHeight(x, z);
      // 马
      wb.add(new THREE.SphereGeometry(0.5, 8, 6), C(col), { position: [x, y + 0.9, z], scale: [1.5, 0.72, 0.62] });
      wb.add(new THREE.SphereGeometry(0.26, 7, 5), C(col), { position: [x + 0.72, y + 1.16, z], scale: [0.85, 1.35, 0.7], rz: -0.35 });
      wb.add(new THREE.SphereGeometry(0.26, 7, 5), C(col), { position: [x + 0.98, y + 1.4, z], scale: [1.2, 0.7, 0.62] });
      for (const [lx, lz] of [[-0.46, -0.2], [-0.46, 0.2], [0.46, -0.2], [0.46, 0.2]]) wb.add(new THREE.BoxGeometry(0.11, 0.62, 0.11), C(col), { position: [x + lx, y + 0.3, z + lz], rz: lx < 0 ? 0.22 : -0.14 });
      wb.add(new THREE.BoxGeometry(0.1, 0.62, 0.1), C(col), { position: [x - 0.86, y + 0.7, z], rz: 0.6 });
      // 骑手
      wb.add(new THREE.CylinderGeometry(0.17, 0.22, 0.62, 6), C(col2), { position: [x + 0.08, y + 1.44, z] });
      wb.add(new THREE.SphereGeometry(0.17, 7, 5), C(col2), { position: [x + 0.08, y + 1.86, z] });
      wb.add(new THREE.ConeGeometry(0.07, 0.2, 4), C(col2), { position: [x + 0.02, y + 2.05, z - 0.08], rz: 0.25 });
      wb.add(new THREE.BoxGeometry(0.035, 1.35, 0.035), C('#6b5335'), { position: [x + 0.28, y + 1.62, z], rz: -0.35 });
      wb.add(new THREE.ConeGeometry(0.06, 0.22, 4), C('#c8bfa7'), { position: [x + 0.52, y + 2.24, z], rz: -0.35 });
    };
    makeRider(12.8, -11.4, 1, '#3c2f28', '#473327');
    makeRider(14.0, -10.5, 0.95, '#46362c', '#503a2b');
    makeRider(13.5, -12.4, 0.9, '#3f322b', '#4d392c');
    const wm = wb.build(ctx.matteMat, 'war-riders-mesh');
    wm.castShadow = true;
    warGroup.add(wm);
    // 红旗（两杆）
    for (const [fx, fz] of [[12.35, -10.7], [13.5, -9.6]]) {
      const fy = terrainHeight(fx, fz);
      const gb = new GeoBag();
      gb.add(new THREE.CylinderGeometry(0.035, 0.05, 2.3, 5), C('#6d4d30'), { position: [fx, fy + 1.15, fz] });
      gb.add(new THREE.PlaneGeometry(0.8, 0.5), C('#c14a2f'), { position: [fx + 0.42, fy + 1.92, fz], ry: 0.12 });
      gb.add(new THREE.PlaneGeometry(0.66, 0.42), C('#d85a37'), { position: [fx + 0.36, fy + 1.9, fz + 0.03], ry: 0.2 });
      const gm = gb.build(ctx.matteMat, 'war-flags');
      warGroup.add(gm);
    }
    // 余烬火星（发光点，farm.js 控制闪烁）
    const embers = new GeoBag();
    for (let i = 0; i < 12; i++) {
      embers.add(new THREE.SphereGeometry(0.05 + rng() * 0.04, 5, 4), C(i % 2 ? '#ffb14e' : '#ff7d36'), { position: [fireX + rr(rng, -0.6, 0.5), fireY + rr(rng, 0.3, 1.6), fireZ + rr(rng, -0.4, 0.5)] });
    }
    const em = embers.build(new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, transparent: true, opacity: 0.95 }), 'war-embers');
    warGroup.add(em);
  }

  return {
    watchAnchor: [WX, deckY + 1.45, WZ], watchBaseY: gh,
    fire: { x: fireX, y: fireY + 0.15, z: fireZ, tipY: deckY + 1.3 },
    warGroup,
    watchDeckY: deckY,
  };
}

// ============================================================
// 对外入口
// ============================================================
export function buildLandmarks(ctx) {
  const rng = makeRng(4242);
  const clothBatch = new ClothBatch();
  ctx.handles = ctx.handles || {};
  ctx.handles.plaques = [];
  ctx.handles.textures = [];

  const home = buildHome(ctx, clothBatch, rng);
  const seed = buildSeedhall(ctx, clothBatch, rng);
  const canal = buildCanal(ctx, clothBatch, rng);
  const market = buildMarket(ctx, clothBatch, rng);
  const watch = buildWatch(ctx, clothBatch, rng);

  // 布条统一建一个 mesh（风摆）
  const clothMat = createWindMaterial(ctx.windUniforms, { mode: 'uv', height: 1, amp: 0.46, vertexColors: true, freq: 1.6 });
  const clothMesh = clothBatch.build(clothMat);
  ctx.root.add(clothMesh);
  ctx.handles.clothMesh = clothMesh;

  return {
    home, seed, canal, market, watch,
    anchors: {
      home: home.homeAnchor,
      fields: [0.4, 3.5, 2.9],
      canal: canal.canalAnchor,
      market: market.marketAnchor,
      watch: watch.watchAnchor,
      seedhall: seed.seedAnchor,
    },
    smokeChimney: home.smokeChimney,
    smokeKitchen: home.smokeKitchen,
    fire: watch.fire,
    warGroup: watch.warGroup,
    watchDeckY: watch.watchDeckY,
    seedY: seed.seedY,
  };
}
