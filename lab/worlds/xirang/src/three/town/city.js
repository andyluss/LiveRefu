// 盐垭城：滴井院、晒场、铃栈、北哨、心塔与栖沙小院。
// 静态建筑进入合批几何袋（1 个 matte draw call + 1 个 glow draw call）；
// 人物、布幡、风车、水面、光晕、烟与灯线各自小幅动态。
import * as THREE from '../../../vendor/three.module.js';
import {
  TAU, makeRng, rr, pick, clamp, lerp, tint,
  box, cyl, cone, sphere, torus, ico, dodeca,
  createRadialTexture, createCloudTexture, createWaterMaterial,
  makeRibbonGeometry, makeSpriteMaterial, easeInOutCubic,
} from './util.js';
import { terrainHeight } from './world.js';
import { createCatfolk, createPackBeast } from './figures.js';

const COL = {
  adobe: '#cb8251', adobeLight: '#d99a63', adobeDark: '#b26b42', rust: '#a4553a',
  cream: '#edcf9f', creamDim: '#d8b47e', stone: '#b88b66', stoneDark: '#87614b',
  wood: '#68432c', woodDark: '#443022', woodLight: '#95633d',
  roof: '#b4633e', gold: '#e9b76e', brass: '#ecc47c',
  coral: '#d66e52', rose: '#d98a7a', teal: '#3f817a', tealLight: '#69a79b',
  sage: '#7d8a65', cloth: '#e7c696', charcoal: '#3c2c26',
  glowWarm: '#ffc57a', glowAmber: '#ffb15d', glowPale: '#ffe1b4',
};

function frameXY(x, z, ry = 0) {
  const c = Math.cos(ry), s = Math.sin(ry);
  return { x, z, ry, p(lx, lz) { return [x + lx * c + lz * s, z - lx * s + lz * c]; } };
}

function addHouse(ctx, o) {
  const { x, z, ry = 0, w = 2.2, d = 1.8, h = 1.55, baseY = 0.06, wall = COL.adobe, roof = COL.roof,
    trim = COL.creamDim, awning = COL.coral, upper = false, quiet = false, windows = 2, doorSide = 0,
    chimney = false, sideWindow = true, plant = true, step = true } = o;
  const { bag, glowBag } = ctx;
  const fr = frameXY(x, z, ry);
  const B = (color, bw, bh, bd, lx, ly, lz, extra = {}) => {
    const [wx, wz] = fr.p(lx, lz);
    box(bag, color, bw, bh, bd, wx, ly, wz, { ...extra, ry: (extra.ry || 0) + ry });
  };
  const G = (color, bw, bh, bd, lx, ly, lz, extra = {}) => {
    const [wx, wz] = fr.p(lx, lz);
    box(glowBag, color, bw, bh, bd, wx, ly, wz, { ...extra, ry: (extra.ry || 0) + ry });
  };
  const H = baseY + 0.22;
  B(COL.stoneDark, w + 0.46, 0.22, d + 0.46, 0, baseY + 0.11, 0);
  B(wall, w, h, d, 0, H + h / 2, 0);
  // 角柱
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    B(COL.adobeDark, 0.15, h + 0.1, 0.15, sx * (w / 2 - 0.06), H + h / 2, sz * (d / 2 - 0.06));
  }
  // 奶油腰线 & 檐口
  B(trim, w + 0.08, 0.1, d + 0.08, 0, H + h - 0.06, 0);
  B(roof, w + 0.34, 0.14, d + 0.34, 0, H + h + 0.09, 0);
  B(COL.adobeDark, w + 0.3, 0.12, 0.13, 0, H + h + 0.23, -d / 2 - 0.1);
  B(COL.adobeDark, 0.13, 0.12, d + 0.3, -w / 2 - 0.1, H + h + 0.23, 0);
  B(COL.adobeDark, 0.13, 0.12, d + 0.3, w / 2 + 0.1, H + h + 0.23, 0);
  B(COL.creamDim, w - 0.3, 0.07, d - 0.3, 0, H + h + 0.2, 0);

  // 面包房的小二层 / 阁楼
  if (upper) {
    const uw = w * 0.62, ud = d * 0.6, uh = h * 0.64;
    const ux = -w * 0.08, uy = H + h + 0.32 + uh / 2;
    B(wall, uw, uh, ud, ux, uy, -0.02);
    B(trim, uw + 0.07, 0.09, ud + 0.07, ux, uy + uh / 2 - 0.02, -0.02);
    B(roof, uw + 0.3, 0.12, ud + 0.3, ux, uy + uh / 2 + 0.11, -0.02);
    if (!quiet) {
      G('#ffc67c', 0.34, 0.4, 0.045, ux, uy + 0.06, -0.02 + ud / 2 + 0.03);
      B('#5a3b2c', 0.44, 0.5, 0.03, ux, uy + 0.06, -0.02 + ud / 2 + 0.012);
      B(COL.woodDark, 0.03, 0.42, 0.045, ux, uy + 0.06, -0.02 + ud / 2 + 0.058);
    }
  }

  // 窗与门
  if (!quiet) {
    const wy = H + h * 0.58;
    const xs = windows >= 2 ? [-w * 0.27, w * 0.27] : [0];
    for (const wx of xs) {
      if (doorSide !== 0 && Math.abs(wx - doorSide * w * 0.27) < 0.05) continue;
      B('#5a3a2b', 0.45, 0.53, 0.045, wx, wy, d / 2 + 0.022);
      G(wx < 0 ? '#ffd08a' : '#ffc57c', 0.35, 0.42, 0.05, wx, wy, d / 2 + 0.05);
      B(COL.woodDark, 0.035, 0.44, 0.06, wx, wy, d / 2 + 0.075);
      B(COL.woodDark, 0.37, 0.035, 0.06, wx, wy, d / 2 + 0.075);
    }
    if (sideWindow) {
      B('#5a3a2b', 0.045, 0.49, 0.44, w / 2 + 0.022, H + h * 0.6, -d * 0.08);
      G('#ffc67c', 0.05, 0.38, 0.34, w / 2 + 0.045, H + h * 0.6, -d * 0.08);
    }
    const dx = doorSide * w * 0.27;
    B(COL.woodDark, 0.63, 1.04, 0.06, dx, H + 0.54, d / 2 + 0.03);
    B(COL.wood, 0.5, 0.92, 0.055, dx, H + 0.5, d / 2 + 0.055);
    B(COL.creamDim, 0.7, 0.09, 0.1, dx, H + 1.1, d / 2 + 0.04);
    B(COL.brass, 0.055, 0.055, 0.04, dx + 0.15, H + 0.57, d / 2 + 0.09);
    G('#ffcd8b', 0.28, 0.07, 0.04, dx, H + 1.18, d / 2 + 0.05);
    if (step) B(COL.stone, 0.86, 0.12, 0.42, dx, baseY + 0.1, d / 2 + 0.36);
    ctx.addGlow(...(() => { const [ax, az] = fr.p(dx, d / 2 + 0.7); return [ax, H + 0.9, az]; })(), 2.8, '#ffb972', 0.2, 0.18);
    if (awning) {
      const ay = H + h * 0.87;
      B(awning, 1.22, 0.06, 0.82, dx, ay, d / 2 + 0.42, { rx: 0.33 });
      B(COL.cream, 1.24, 0.025, 0.15, dx, ay + 0.07, d / 2 + 0.34, { rx: 0.33 });
      for (let i = -2; i <= 2; i++) B(awning, 0.08, 0.22, 0.06, dx + i * 0.25, ay - 0.18, d / 2 + 0.76);
      for (const sd of [-1, 1]) B(COL.wood, 0.06, H + h * 0.88, 0.06, dx + sd * 0.58, baseY + (H + h * 0.87) / 2, d / 2 + 0.72);
    }
  }

  // 屋顶的小物：陶罐、晒着的盐袋、小灯
  if (plant) {
    const rx = w * 0.26, rz = -d * 0.16;
    B(COL.creamDim, 0.58, 0.25, 0.42, rx, H + h + 0.34, rz);
    sphere(bag, COL.sage, 0.24, ...(() => { const [ax, az] = fr.p(rx, rz); return [ax, H + h + 0.52, az]; })(), { ws: 6, hs: 4, scale: [1.3, 0.8, 1.0] });
    const [jx, jz] = fr.p(-w * 0.26, -d * 0.18);
    cyl(bag, COL.rust, 0.18, 0.25, 0.42, jx, H + h + 0.42, jz, { seg: 7 });
  }
  if (chimney) {
    const [cx, cz] = fr.p(w * 0.18, -d * 0.2);
    cyl(bag, COL.adobeDark, 0.13, 0.17, 0.85, cx, H + h + 0.6, cz, { seg: 6 });
    ctx.smokeDefs.push({ x: cx, y: H + h + 1.15, z: cz, phase: rngPhase(ctx, x + z) });
  }
  // 门口挂牌
  if (o.sign) {
    const [sx, sz] = fr.p(w * 0.38, d / 2 + 0.12);
    box(bag, COL.woodDark, 0.08, 0.54, 0.08, sx, H + h * 0.72, sz + 0.05);
    box(bag, COL.cream, 0.08, 0.46, 0.36, sx + 0.04, H + h * 0.79, sz + 0.38);
    box(bag, COL.rust, 0.055, 0.09, 0.22, sx + 0.08, H + h * 0.79, sz + 0.38);
  }
}

function rngPhase(ctx, seed) {
  return ((Math.abs(seed) * 13.37) % TAU);
}

function addLampPost(ctx, x, z, h = 2.15, color = COL.glowWarm, baseY = 0.06) {
  const { bag, glowBag } = ctx;
  cyl(bag, COL.woodDark, 0.055, 0.09, h, x, baseY + h / 2, z, { seg: 5 });
  box(bag, COL.wood, 0.42, 0.055, 0.055, x + 0.16, baseY + h - 0.06, z, { rz: 0.05 });
  cyl(bag, COL.woodDark, 0.045, 0.05, 0.18, x + 0.36, baseY + h - 0.16, z, { seg: 4 });
  sphere(glowBag, color, 0.14, x + 0.36, baseY + h - 0.31, z, { ws: 6, hs: 5, scale: [1, 1.28, 1] });
  ctx.addGlow(x + 0.36, baseY + h - 0.31, z, 2.4, '#ffb369', 0.34, 0.2);
}

function addLampTree(ctx, x, z, s = 1, baseY = 0.04, glowColor = '#ffb365') {
  const { bag, glowBag } = ctx;
  const r = makeRng(Math.floor((x * 100 + z * 13) * 73 + 4321));
  // 弯曲的树干，分三段
  let px = x, pz = z, py = baseY;
  for (let i = 0; i < 4; i++) {
    const h = 0.72 * s;
    const off = (i === 0 ? 0 : rr(r, -0.22, 0.22) * s);
    cyl(bag, i % 2 ? '#5e3e2e' : '#6e4a34', 0.13 * s * (1 - i * 0.13), 0.18 * s * (1 - i * 0.12), h, px, py + h / 2, pz, { seg: 6, rz: off * 0.6, rx: rr(r, -0.14, 0.14) });
    px += off; py += h * 0.86; pz += rr(r, -0.12, 0.12) * s;
  }
  const topY = py; // ~3.1*s
  // 枝
  for (let i = 0; i < 4; i++) {
    const a = i * 1.65 + r() * 0.5;
    const len = rr(r, 0.75, 1.15) * s;
    const bx = px + Math.cos(a) * len * 0.6;
    const bz = pz + Math.sin(a) * len * 0.6;
    bag.add(new THREE.CylinderGeometry(0.035 * s, 0.08 * s, len, 5), '#64432f', {
      position: [bx, topY + 0.18 * s, bz], rotation: [Math.sin(a) * 0.8, 0, Math.cos(a) * -0.8],
    });
  }
  // 叶团与灯簇
  const leafCols = ['#7a7250', '#8d8257', '#62705a', '#9a8556', '#6b6b4a'];
  const clusters = [
    [0, 0, 0.95], [-0.65, -0.2, 0.6], [0.6, 0.22, 0.58], [0.12, -0.62, 0.5], [-0.18, 0.56, 0.52],
  ];
  clusters.forEach(([ox, oz, cr], i) => {
    const cy = topY + 0.35 * s + rr(r, -0.1, 0.35) * s;
    for (let k = 0; k < 3; k++) {
      ico(bag, leafCols[(i + k) % leafCols.length], cr * s * rr(r, 0.45, 0.7), px + ox * s + rr(r, -0.28, 0.28) * s, cy + rr(r, -0.2, 0.35) * s, pz + oz * s + rr(r, -0.28, 0.28) * s, {
        detail: 0, rx: r() * 3, ry: r() * 3, rz: r() * 2, scale: [1.15, 0.86, 1.1],
      });
    }
    const n = 3 + Math.floor(r() * 3);
    for (let k = 0; k < n; k++) {
      const gx = px + (ox + rr(r, -0.45, 0.45)) * s;
      const gy = cy + rr(r, -0.2, 0.4) * s;
      const gz = pz + (oz + rr(r, -0.45, 0.45)) * s;
      sphere(glowBag, k % 3 === 0 ? '#ffd08a' : glowColor, rr(r, 0.09, 0.19) * s, gx, gy, gz, { ws: 6, hs: 5 });
    }
  });
  // 垂下来的灯串
  for (let i = 0; i < 4; i++) {
    const a = r() * TAU, rad = rr(r, 0.45, 0.95) * s;
    const sx = px + Math.cos(a) * rad, sz = pz + Math.sin(a) * rad;
    for (let k = 0; k < 3; k++) {
      sphere(glowBag, k === 2 ? '#ffe0a1' : '#ffba70', 0.055 * s, sx + k * 0.03, topY + 0.18 * s - k * 0.21 * s, sz + k * 0.02, { ws: 5, hs: 4 });
    }
  }
  ctx.addGlow(px, topY + 0.45 * s, pz, 5.6 * s, '#ffad62', 0.27, 0.16);
}

function addLanternString(ctx, p0, p1, count = 7, sag = 0.7, color = '#ffc47c') {
  const { glowBag } = ctx;
  let prev = null;
  for (let i = 0; i <= count; i++) {
    const t = i / count;
    const x = lerp(p0[0], p1[0], t);
    const y = lerp(p0[1], p1[1], t) - 4 * sag * t * (1 - t);
    const z = lerp(p0[2], p1[2], t);
    if (prev) ctx.wires.push([prev[0], prev[1], prev[2], x, y, z]);
    prev = [x, y, z];
    if (i > 0 && i < count) {
      const r = i % 2 === 0 ? 0.105 : 0.08;
      sphere(glowBag, i % 3 === 0 ? '#ffe1a8' : color, r, x, y - 0.13, z, { ws: 6, hs: 5 });
      if (i % 2 === 0) ctx.addGlow(x, y - 0.13, z, 1.45, '#ffbd74', 0.34, 0.24);
    }
  }
}

function addStall(ctx, x, z, ry, cloth = COL.coral, name = '', w = 1.75, d = 1.1) {
  const { bag, glowBag } = ctx;
  const fr = frameXY(x, z, ry);
  const B = (c, bw, bh, bd, lx, ly, lz, e = {}) => { const [wx, wz] = fr.p(lx, lz); box(bag, c, bw, bh, bd, wx, ly, wz, { ...e, ry: (e.ry || 0) + ry }); };
  const G = (c, bw, bh, bd, lx, ly, lz, e = {}) => { const [wx, wz] = fr.p(lx, lz); box(glowBag, c, bw, bh, bd, wx, ly, wz, { ...e, ry: (e.ry || 0) + ry }); };
  // 地台
  B(COL.woodLight, w + 0.15, 0.16, d + 0.1, 0, 0.14, 0);
  // 四根柱子
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    B(COL.woodDark, 0.075, 1.95, 0.075, sx * w * 0.43, 1.12, sz * d * 0.4);
  }
  // 棚顶：两片斜布 + 边沿
  B(cloth, w * 0.97, 0.07, d * 0.64, 0, 2.13, -d * 0.2, { rx: -0.27 });
  B(cloth, w * 0.97, 0.07, d * 0.64, 0, 2.13, d * 0.2, { rx: 0.27 });
  B(COL.cream, w * 0.99, 0.025, 0.12, 0, 2.27, -d * 0.02);
  // 布帘边
  for (let i = -2; i <= 2; i++) B(cloth, 0.11, 0.29, 0.045, i * w * 0.2, 2.05, d * 0.53);
  // 柜台与货
  B(COL.wood, w * 0.82, 0.62, 0.56, 0, 0.57, d * 0.2);
  B(COL.creamDim, w * 0.86, 0.08, 0.64, 0, 0.91, d * 0.2);
  // 货物：陶罐 / 饼 / 布卷
  const r = makeRng(Math.floor(x * 97 + z * 31 + 7));
  for (let i = 0; i < 6; i++) {
    const gx = -w * 0.33 + i * w * 0.13;
    if (i % 3 === 0) cyl(bag, i % 2 ? '#b76a43' : '#e0b67e', 0.07, 0.1, 0.22, ...(() => { const [wx, wz] = fr.p(gx, d * 0.2 + rr(r, -0.09, 0.09)); return [wx, 1.03, wz]; })(), { seg: 6 });
    else sphere(bag, i % 2 ? '#e7c48a' : '#cf8557', 0.09, ...(() => { const [wx, wz] = fr.p(gx, d * 0.2 + rr(r, -0.11, 0.11)); return [wx, 1.02, wz]; })(), { ws: 6, hs: 4, scale: [1.1, 0.8, 1.0] });
  }
  // 悬挂小灯
  const [lx0, lz0] = fr.p(0, d * 0.18);
  G('#ffd08b', 0.13, 0.19, 0.13, 0, 1.8, d * 0.18);
  ctx.addGlow(lx0, 1.8, lz0, 2.5, '#ffb86f', 0.33, 0.22);
  // 招牌小旗
  B(cloth, 0.36, 0.28, 0.03, w * 0.37, 1.88, d * 0.46, { rz: 0.08 });
  // 货筐
  for (let i = 0; i < 2; i++) {
    const [bx, bz] = fr.p(-w * 0.55 - i * 0.28, d * 0.42 + i * 0.15);
    cyl(bag, i ? '#9d6e49' : '#b18358', 0.2, 0.16, 0.32, bx, 0.28, bz, { seg: 7 });
    sphere(bag, i ? '#d8ac6e' : '#b8a05e', 0.15, bx, 0.46, bz, { ws: 6, hs: 4, scale: [1.1, 0.55, 1.1] });
  }
  return { x, z };
}

function addRack(ctx, x, z, ry = 0.15, bars = 5, w = 2.0) {
  const { bag } = ctx;
  const fr = frameXY(x, z, ry);
  const B = (c, bw, bh, bd, lx, ly, lz, e = {}) => { const [wx, wz] = fr.p(lx, lz); box(bag, c, bw, bh, bd, wx, ly, wz, { ...e, ry: (e.ry || 0) + ry }); };
  for (const sx of [-1, 1]) {
    B(COL.woodDark, 0.09, 1.8, 0.09, sx * w * 0.47, 0.9, 0);
    B(COL.wood, 0.065, 1.3, 0.065, sx * w * 0.47, 0.68, 0.54, { rx: 0.44 });
  }
  B(COL.woodDark, w, 0.075, 0.075, 0, 1.65, 0);
  B(COL.wood, w * 0.96, 0.055, 0.055, 0, 1.35, 0.42);
  const cols = [COL.coral, COL.gold, COL.teal, '#e3d0aa', '#b96248'];
  for (let i = 0; i < bars; i++) {
    const lx = -w * 0.4 + i * (w * 0.8 / (bars - 1));
    B(cols[i % cols.length], 0.26, 0.95, 0.035, lx, 1.14, 0.08, { rz: (i % 2 ? 1 : -1) * 0.045 });
    B(cols[(i + 2) % cols.length], 0.26, 0.48, 0.03, lx + 0.02, 0.68, 0.47, { rx: 0.42 });
  }
}

function addWindmill(ctx, x, z, s = 1, baseY = 0.06) {
  const { bag } = ctx;
  const topY = baseY + 4.25 * s;
  cyl(bag, COL.woodDark, 0.09 * s, 0.16 * s, 4.2 * s, x, baseY + 2.1 * s, z, { seg: 6 });
  // 支撑
  for (let i = 0; i < 3; i++) {
    const a = i * TAU / 3 + 0.5;
    bag.add(new THREE.CylinderGeometry(0.035 * s, 0.055 * s, 2.0 * s, 5), COL.wood, {
      position: [x + Math.cos(a) * 0.55 * s, baseY + 1.0 * s, z + Math.sin(a) * 0.55 * s],
      rotation: [Math.sin(a) * 0.35, 0, Math.cos(a) * 0.35],
    });
  }
  box(bag, COL.woodDark, 0.55 * s, 0.3 * s, 0.55 * s, x, topY - 0.2 * s, z);
  const wheel = new THREE.Group();
  wheel.position.set(x + 0.34 * s, topY, z + 0.04 * s);
  wheel.rotation.y = 0.3;
  const bladeMat = new THREE.MeshStandardMaterial({ color: '#e8c99a', roughness: 0.9, side: THREE.DoubleSide });
  const bladeDark = new THREE.MeshStandardMaterial({ color: '#8d5b3b', roughness: 0.9 });
  for (let i = 0; i < 4; i++) {
    const g = new THREE.Group();
    const sail = new THREE.Mesh(new THREE.BoxGeometry(0.3 * s, 1.25 * s, 0.035), bladeMat);
    sail.position.set(0, 0.85 * s, 0);
    sail.castShadow = true;
    const spar = new THREE.Mesh(new THREE.BoxGeometry(0.055, 1.82 * s, 0.055), bladeDark);
    spar.position.set(0, 0.82 * s, 0);
    spar.castShadow = true;
    g.add(spar, sail);
    g.rotation.z = i * Math.PI / 2 + 0.25;
    wheel.add(g);
  }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.17 * s, 0.17 * s, 0.18, 8), bladeDark);
  hub.rotation.x = Math.PI / 2;
  wheel.add(hub);
  ctx.scene.add(wheel);
  ctx.anim.push((t, dt) => { wheel.rotation.z += dt * (0.42 + 0.11 * Math.sin(t * 0.3)); });
}

function addBanners(ctx) {
  const { cloths, scene } = ctx;
  const defs = [
    { x: 7.6, y: 6.5, z: -2.2, w: 0.58, h: 2.5, color: COL.teal, ry: 0.45, amp: 0.22 },
    { x: 4.55, y: 6.5, z: -2.42, w: 0.52, h: 2.1, color: COL.coral, ry: 0.2, amp: 0.18 },
    { x: 5.9, y: 6.55, z: -4.75, w: 0.5, h: 2.0, color: COL.gold, ry: -0.65, amp: 0.16 },
    { x: -1.05, y: 4.5, z: -5.38, w: 0.62, h: 2.1, color: COL.coral, ry: 0.12, amp: 0.24 },
    { x: -4.35, y: 4.45, z: -5.42, w: 0.5, h: 1.8, color: '#8da6b2', ry: -0.12, amp: 0.2 },
    { x: -4.14, y: 7.26, z: -8.48, w: 0.5, h: 1.35, color: '#7d9eac', ry: 0.55, amp: 0.28 },
    { x: 6.8, y: 2.85, z: 2.24, w: 0.42, h: 1.25, color: COL.gold, ry: -0.26, amp: 0.14 },
    { x: 9.06, y: 2.75, z: 3.0, w: 0.4, h: 1.1, color: COL.rose, ry: -0.45, amp: 0.13 },
  ];
  for (const d of defs) {
    const geo = new THREE.PlaneGeometry(d.w, d.h, 2, 7);
    geo.translate(0, -d.h / 2, 0);
    const base = geo.getAttribute('position').array.slice();
    const mat = new THREE.MeshStandardMaterial({ color: d.color, roughness: 0.92, side: THREE.DoubleSide, emissive: new THREE.Color(d.color).multiplyScalar(0.12) });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(d.x, d.y, d.z);
    mesh.rotation.y = d.ry;
    mesh.castShadow = false;
    scene.add(mesh);
    cloths.push({ mesh, base, amp: d.amp, phase: d.x * 0.7 + d.z, h: d.h, w: d.w });
  }
}

export function buildCity({ scene, matteBag, glowBag, env }) {
  const ctx = {
    scene, bag: matteBag, glowBag,
    glowDefs: [], wires: [], cloths: [], anim: [], waterMats: [], smokeDefs: [],
    figures: [], npcPos: {},
    addGlow(x, y, z, size = 2.5, color = '#ffbd78', opacity = 0.3, pulse = 0.18) {
      this.glowDefs.push({ x, y, z, size, color, opacity, pulse, phase: this.glowDefs.length * 1.73 });
    },
  };
  const rng = makeRng(21303);
  const bag = matteBag;

  // ============================================================
  // 0. 道路、广场与赤苇渠
  // ============================================================
  const roadMat = new THREE.MeshStandardMaterial({ color: '#dea97a', roughness: 0.97, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const roadEdgeMat = new THREE.MeshStandardMaterial({ color: '#a96847', roughness: 1, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  function addRoad(pts, width = 1.05, y0 = 0.038) {
    const edge = new THREE.Mesh(makeRibbonGeometry(pts, width + 0.34, y0, 44), roadEdgeMat);
    edge.receiveShadow = true;
    scene.add(edge);
    const road = new THREE.Mesh(makeRibbonGeometry(pts, width, y0 + 0.015, 44), roadMat);
    road.receiveShadow = true;
    scene.add(road);
  }
  addRoad([[-1.1, -5.35], [-1.55, -4.2], [-1.05, -2.9], [-0.5, -1.6], [0.25, 0.3], [0.9, 1.35], [1.6, 2.0], [3.0, 2.75], [4.7, 3.25], [6.25, 3.4], [7.35, 3.05]], 1.15);
  addRoad([[-0.25, 0.9], [-1.6, 0.8], [-3.2, 0.62], [-4.75, 0.86]], 0.93);
  addRoad([[0.95, 1.75], [0.05, 2.45], [-1.55, 2.95], [-3.0, 3.55], [-4.15, 4.35]], 0.88);
  addRoad([[0.25, 0.25], [1.55, -0.4], [2.6, -1.3], [3.55, -2.15]], 0.86);
  addRoad([[-1.9, -3.8], [-2.2, -4.6], [-2.55, -5.25]], 0.92);
  addRoad([[5.2, 3.25], [6.2, 3.35], [7.1, 3.15]], 0.9);

  // 广场铺地
  // 滴井院
  cyl(bag, '#b07a57', 3.2, 3.42, 0.1, -6.0, 0.075, 0.85, { seg: 24 });
  cyl(bag, '#d9aa7c', 2.92, 3.08, 0.08, -6.0, 0.125, 0.85, { seg: 24 });
  cyl(bag, '#c38e65', 1.9, 1.96, 0.035, -6.0, 0.168, 0.85, { seg: 24 });
  // 心塔前庭
  cyl(bag, '#b07a57', 2.45, 2.66, 0.09, 3.02, 0.075, -1.5, { seg: 20 });
  cyl(bag, '#d3a175', 2.2, 2.34, 0.075, 3.02, 0.12, -1.5, { seg: 20 });
  // 晒场夯土
  cyl(bag, '#c99568', 1, 1, 0.07, -6.25, 0.045, 5.7, { seg: 24, scale: [4.9, 1, 3.8] });
  // 市集街
  cyl(bag, '#ba815e', 1, 1, 0.06, 3.2, 0.05, 3.65, { seg: 20, scale: [3.2, 1, 1.75] });
  // 栖沙小院
  cyl(bag, '#cc9a70', 2.05, 2.2, 0.07, 8.0, 0.055, 3.15, { seg: 22 });
  // 北哨岩台
  const PLATEAU_Y = 2.32;
  cyl(bag, '#8e563b', 3.24, 4.02, 1.4, -3.05, 0.62, -8.15, { seg: 12 });
  cyl(bag, '#a96545', 2.82, 3.28, 1.04, -3.05, 1.76, -8.15, { seg: 12 });
  cyl(bag, '#bd7b53', 2.72, 3.02, 0.22, -3.05, 2.24, -8.15, { seg: 12 });
  // 台地边的碎石
  for (let i = 0; i < 16; i++) {
    const a = rng() * TAU, rad = rr(rng, 2.9, 4.1);
    const x = -3.05 + Math.cos(a) * rad, z = -8.15 + Math.sin(a) * rad * 0.92;
    dodeca(bag, tint(pick(rng, ['#9d5e40', '#b36d49', '#c58459']), rng, 0.08), rr(rng, 0.24, 0.62), x, rr(rng, 0.35, 1.4), z, { rx: rng() * 2, ry: rng() * 3, scale: [1.3, 0.9, 1.1] });
  }

  // 赤苇渠（从母井流向晒场）
  const channelMat = createWaterMaterial({ deep: '#1a4c50', shallow: '#4ba596', sky: '#ffd09a', gloss: 0.7, scale: 5.4, flow: 0.55, opacity: 0.97 });
  ctx.waterMats.push(channelMat);
  const channelPts = [[-6.05, 1.95], [-5.2, 2.25], [-4.42, 2.72], [-3.92, 3.4], [-4.02, 4.15], [-4.6, 4.55]];
  const chEdge = new THREE.Mesh(makeRibbonGeometry(channelPts, 1.04, 0.042, 40), new THREE.MeshStandardMaterial({ color: '#8d644b', roughness: 1 }));
  chEdge.receiveShadow = true; scene.add(chEdge);
  const chWater = new THREE.Mesh(makeRibbonGeometry(channelPts, 0.62, 0.06, 40), channelMat);
  chWater.renderOrder = 2; scene.add(chWater);
  // 小木桥：晒场支路跨渠
  {
    const bx = -3.86, bz = 3.56, bry = -0.66;
    const fr = frameXY(bx, bz, bry);
    for (let i = -2; i <= 2; i++) box(bag, i % 2 ? '#9c6d46' : '#aa7a50', 0.19, 0.06, 0.88, ...(() => { const [x0, z0] = fr.p(i * 0.19, 0); return [x0, 0.115, z0]; })(), { ry: bry });
    for (const sd of [-1, 1]) {
      const [px, pz] = fr.p(sd * 0.52, 0);
      cyl(bag, COL.woodDark, 0.04, 0.05, 0.52, px, 0.36, pz, { seg: 4 });
      const [rx, rz] = fr.p(sd * 0.52, 0);
      box(bag, COL.wood, 0.045, 0.05, 0.92, rx, 0.62, rz, { ry: bry });
    }
  }

  // ============================================================
  // 1. 滴井院
  // ============================================================
  {
    const wx = -6.05, wz = 0.85;
    // 井台
    cyl(bag, '#9f7559', 1.72, 1.92, 0.2, wx, 0.245, wz, { seg: 16 });
    cyl(bag, '#c79b77', 1.5, 1.68, 0.16, wx, 0.4, wz, { seg: 16 });
    // 井圈（叠石）
    cyl(bag, '#a67b5b', 1.02, 1.14, 0.78, wx, 0.82, wz, { seg: 14 });
    torus(bag, '#d7b992', 0.98, 0.13, wx, 1.22, wz, { rx: Math.PI / 2, rseg: 6, tseg: 18 });
    torus(bag, '#b38a67', 1.06, 0.09, wx, 0.56, wz, { rx: Math.PI / 2, rseg: 5, tseg: 16 });
    cyl(bag, '#2e2422', 0.82, 0.82, 0.18, wx, 1.22, wz, { seg: 18 });
    const wellWater = createWaterMaterial({ deep: '#123c44', shallow: '#5cb3a0', sky: '#ffd095', gloss: 0.95, scale: 1.35, flow: 0.65, opacity: 1 });
    ctx.waterMats.push(wellWater);
    const wdisc = new THREE.Mesh(new THREE.CircleGeometry(0.78, 30), wellWater);
    wdisc.rotation.x = -Math.PI / 2;
    wdisc.position.set(wx, 1.275, wz);
    wdisc.renderOrder = 3;
    scene.add(wdisc);
    // 井架与听风檐
    for (const sx of [-1, 1]) {
      box(bag, COL.woodDark, 0.17, 3.25, 0.17, wx + sx * 1.46, 1.92, wz - 0.22);
      box(bag, COL.wood, 0.24, 0.14, 0.24, wx + sx * 1.46, 3.56, wz - 0.22);
      cone(bag, COL.woodDark, 0.12, 0.34, wx + sx * 1.46, 3.76, wz - 0.22, { seg: 4 });
    }
    box(bag, COL.woodDark, 3.28, 0.15, 0.15, wx, 3.34, wz - 0.22);
    // 风檐布
    box(bag, COL.teal, 3.5, 0.07, 1.15, wx, 3.5, wz - 0.02, { rx: 0.2 });
    box(bag, COL.cream, 3.52, 0.03, 0.17, wx, 3.56, wz + 0.22, { rx: 0.2 });
    for (let i = -3; i <= 3; i++) box(bag, i % 2 ? COL.coral : COL.gold, 0.12, 0.27, 0.04, wx + i * 0.47, 3.29, wz + 0.41);
    // 辘轳
    cyl(bag, COL.woodLight, 0.15, 0.15, 1.45, wx, 2.58, wz - 0.22, { seg: 8, rz: Math.PI / 2 });
    cyl(bag, COL.woodDark, 0.08, 0.08, 0.42, wx + 0.9, 2.58, wz - 0.22, { seg: 6, rz: Math.PI / 2 });
    box(bag, '#cbb188', 0.03, 1.3, 0.03, wx - 0.86, 2.06, wz - 0.06);
    cyl(bag, '#b07d50', 0.19, 0.23, 0.36, wx - 0.86, 0.78, wz - 0.04, { seg: 7 });
    torus(bag, '#6c4a32', 0.2, 0.025, wx - 0.86, 0.98, wz - 0.04, { rx: Math.PI / 2, rseg: 4, tseg: 10 });
    // 挂灯
    sphere(glowBag, '#ffd18c', 0.16, wx, 2.94, wz + 0.1, { ws: 7, hs: 6, scale: [1, 1.25, 1] });
    ctx.addGlow(wx, 2.95, wz + 0.15, 4.5, '#ffb46b', 0.36, 0.22);
    // 木桶、扁担、石凳
    for (const [bx, bz] of [[-7.35, 1.75], [-7.15, 1.4], [-4.6, 1.7]]) {
      cyl(bag, '#b5875a', 0.21, 0.16, 0.36, bx, 0.4, bz, { seg: 7 });
      torus(bag, '#6c4a32', 0.19, 0.022, bx, 0.49, bz, { rx: Math.PI / 2, rseg: 4, tseg: 10 });
    }
    box(bag, COL.stone, 1.2, 0.18, 0.42, -4.25, 0.29, 0.28, { ry: 0.25 });
    for (const sx of [-1, 1]) box(bag, COL.stoneDark, 0.24, 0.28, 0.36, -4.25 + sx * 0.45, 0.17, 0.28 + sx * 0.02, { ry: 0.25 });
    // 井边围石
    for (let i = 0; i < 7; i++) {
      const a = -0.5 + i * 0.54;
      if (a > 0.2 && a < 1.2) continue;
      dodeca(bag, '#b78a66', rr(rng, 0.15, 0.26), wx + Math.cos(a) * 2.55, 0.25, wz + Math.sin(a) * 2.55, { ry: rng() * 3, scale: [1.1, 0.8, 1.1] });
    }
    addLampPost(ctx, -3.85, 1.35);
    addLampPost(ctx, -7.58, 2.2, 2.05);
    addLanternString(ctx, [-7.5, 3.36, 0.1], [-4.6, 3.36, 0.1], 6, 0.34);
    // 井边石碑
    box(bag, COL.stone, 0.58, 0.85, 0.22, -4.05, 0.63, 0.8, { ry: 0.22 });
    box(bag, COL.stoneDark, 0.68, 0.14, 0.32, -4.05, 0.2, 0.8, { ry: 0.22 });
    for (let i = 0; i < 3; i++) box(bag, '#4a3328', 0.3, 0.045, 0.025, -4.04 + i * 0.02, 0.84 - i * 0.15, 0.905, { ry: 0.22 });
  }

  // ============================================================
  // 2. 心塔与聆心院
  // ============================================================
  const TX = 5.12, TZ = -3.58;
  {
    // 台基与台阶
    cyl(bag, '#a26548', 2.72, 3.02, 0.26, TX, 0.23, TZ, { seg: 12 });
    cyl(bag, '#c98b5e', 2.38, 2.65, 0.22, TX, 0.46, TZ, { seg: 12 });
    cyl(bag, '#e1b785', 2.3, 2.38, 0.08, TX, 0.61, TZ, { seg: 12 });
    for (let i = 0; i < 5; i++) {
      const [sx, sz] = [TX - 2.05 - i * 0.14, TZ + 2.1 + i * 0.23];
      box(bag, '#c18a60', 1.15, 0.14 + i * 0.095, 0.48, sx, 0.12 + i * 0.05, sz, { ry: -0.78 });
    }
    // 塔基
    cyl(bag, '#b36c47', 1.64, 2.02, 2.15, TX, 1.72, TZ, { seg: 10 });
    cyl(bag, '#d09a6c', 1.55, 1.7, 0.16, TX, 2.82, TZ, { seg: 10 });
    // 门：朝向广场的一侧（西南）
    {
      const fr = frameXY(TX - 0.42, TZ + 1.55, -0.47);
      const [gx, gz] = fr.p(0, 0);
      box(bag, '#4e3328', 0.78, 1.42, 0.16, gx, 1.21, gz, { ry: fr.ry });
      box(glowBag, '#ffd495', 0.56, 1.22, 0.06, gx + 0.06, 1.19, gz + 0.09, { ry: fr.ry });
      box(bag, COL.gold, 0.87, 0.11, 0.2, gx, 1.97, gz, { ry: fr.ry });
      box(bag, COL.creamDim, 1.02, 0.17, 0.52, gx + 0.03, 0.45, gz + 0.06, { ry: fr.ry });
    }
    // 塔身
    cyl(bag, '#cf8557', 1.03, 1.34, 3.45, TX, 4.52, TZ, { seg: 10 });
    // 腰部环带与浮雕
    torus(bag, '#e8c18d', 1.07, 0.1, TX, 4.08, TZ, { rx: Math.PI / 2, rseg: 5, tseg: 18 });
    torus(bag, '#e8c18d', 0.99, 0.085, TX, 5.5, TZ, { rx: Math.PI / 2, rseg: 5, tseg: 18 });
    // 竖窗（朝东南）
    for (const [wy, a] of [[3.55, 0.34], [4.72, 0.42], [5.82, 0.3]]) {
      const rr = 1.26 - (wy - 3.5) * 0.09;
      const x = TX + Math.sin(a) * rr, z = TZ + Math.cos(a) * rr;
      box(glowBag, '#ffcf88', 0.16, 0.62, 0.07, x, wy, z, { ry: a });
      box(bag, '#6a4532', 0.24, 0.72, 0.05, x - Math.sin(a) * 0.03, wy, z - Math.cos(a) * 0.03, { ry: a });
    }
    // 上檐
    cyl(bag, '#356f6a', 1.56, 1.2, 0.2, TX, 6.24, TZ, { seg: 10, ry: 0.2 });
    cyl(bag, '#a65f40', 1.65, 1.12, 0.62, TX, 6.35, TZ, { seg: 10, ry: 0.2 });
    cyl(bag, '#e8bc87', 1.78, 1.64, 0.14, TX, 6.71, TZ, { seg: 10 });
    // 回廊柱与栏杆
    for (let i = 0; i < 8; i++) {
      const a = i * TAU / 8 + 0.25;
      const x = TX + Math.cos(a) * 1.68, z = TZ + Math.sin(a) * 1.68;
      box(bag, COL.woodDark, 0.12, 0.64, 0.12, x, 7.08, z);
      if (i % 2 === 0) box(bag, COL.wood, 0.08, 0.09, 0.42, TX + Math.cos(a + 0.39) * 1.68, 7.12, TZ + Math.sin(a + 0.39) * 1.68, { ry: -(a + 0.39) + Math.PI / 2 });
    }
    // 顶层灯座
    cyl(bag, '#e2b27c', 1.34, 1.5, 0.14, TX, 7.38, TZ, { seg: 10 });
    cyl(bag, '#8d5a3c', 0.68, 0.86, 0.42, TX, 7.64, TZ, { seg: 8 });
    // 听风耳：两道弯月形的耳翼
    for (const s of [-1, 1]) {
      const arc = new THREE.TorusGeometry(0.94, 0.115, 6, 20, Math.PI * 1.1);
      matteAddGeo(glowBag, arc, '#f0c384', [TX + s * 0.62, 8.36, TZ], [0.05, 0, s * (Math.PI * 0.98)], [1, 1.25, 1]);
    }
    // 长明灯
    sphere(glowBag, '#ffe2a5', 0.47, TX, 8.38, TZ, { ws: 10, hs: 8 });
    sphere(glowBag, '#fff2cf', 0.26, TX, 8.4, TZ, { ws: 8, hs: 6 });
    ctx.addGlow(TX, 8.42, TZ, 14.5, '#ffc47b', 0.5, 0.12);
    ctx.addGlow(TX, 8.42, TZ, 6.2, '#ffe6b8', 0.6, 0.24);
    // 塔身缀灯
    for (const a of [0.02, 1.3, 2.4, 3.5, 4.6, 5.8]) {
      sphere(glowBag, '#ffca80', 0.075, TX + Math.cos(a) * 1.9, 6.22, TZ + Math.sin(a) * 1.9, { ws: 5, hs: 4 });
    }
    // 塔顶金杆
    cyl(bag, COL.gold, 0.025, 0.045, 1.0, TX, 9.1, TZ, { seg: 5 });
    sphere(glowBag, '#ffe2a5', 0.085, TX, 9.62, TZ);
    // 共感席
    const SX = 3.0, SZ = -1.53;
    cyl(bag, '#a25e48', 1.62, 1.74, 0.07, SX, 0.265, SZ, { seg: 22 });
    cyl(bag, '#d7a77e', 1.42, 1.56, 0.065, SX, 0.315, SZ, { seg: 22 });
    cyl(bag, '#c17858', 0.94, 1.02, 0.055, SX, 0.35, SZ, { seg: 20 });
    const cushionCols = [COL.coral, COL.teal, COL.gold, '#eed3ad', '#b96f58', '#6c8c82', COL.rose, '#d2a05f', '#9eab7f'];
    for (let i = 0; i < 9; i++) {
      const a = i * TAU / 9 + 0.2;
      const x = SX + Math.cos(a) * 1.24, z = SZ + Math.sin(a) * 1.24;
      cyl(bag, cushionCols[i], 0.28, 0.32, 0.15, x, 0.42, z, { seg: 8 });
      sphere(bag, cushionCols[i], 0.16, x, 0.53, z, { ws: 6, hs: 4, scale: [1.2, 0.5, 1.0] });
    }
    // 席心小灯
    cyl(bag, '#8f5f42', 0.24, 0.34, 0.34, SX, 0.5, SZ, { seg: 8 });
    sphere(glowBag, '#ffd28d', 0.15, SX, 0.78, SZ, { ws: 7, hs: 6 });
    ctx.addGlow(SX, 0.84, SZ, 3.8, '#ffb76f', 0.36, 0.22);
    // 附近的低灯
    for (let i = 0; i < 4; i++) {
      const a = 0.7 + i * 1.4;
      const x = SX + Math.cos(a) * 2.1, z = SZ + Math.sin(a) * 2.1;
      if (Math.hypot(x - TX, z - TZ) < 2.7) continue;
      addLampPost(ctx, x, z, 1.5 + (i % 2) * 0.25);
    }
    // 聆心院附楼
    addHouse(ctx, { x: 2.05, z: -4.7, ry: 0.22, w: 3.05, d: 1.7, h: 1.62, wall: '#c47d50', roof: '#3a6f6a', awning: COL.teal, upper: false, windows: 2, doorSide: 0, sign: false, chimney: true });
    addHouse(ctx, { x: 7.35, z: -5.15, ry: -0.2, w: 2.15, d: 1.65, h: 1.45, wall: '#b97146', awning: COL.gold, quiet: false, windows: 2, doorSide: 0, chimney: false });
    addLampPost(ctx, 4.45, -1.0, 2.15);
    addLampPost(ctx, 6.65, -2.55, 2.0);
    addLanternString(ctx, [TX - 1.72, 6.75, TZ + 0.5], [2.05, 3.15, -4.7], 8, 0.8);
  }

  // ============================================================
  // 3. 铃栈市集
  // ============================================================
  {
    addHouse(ctx, { x: 1.62, z: 1.05, ry: 0.18, w: 2.35, d: 1.72, h: 1.72, wall: '#c97f50', awning: COL.teal, upper: false, windows: 2, doorSide: -1, sign: true, chimney: false });
    addHouse(ctx, { x: 3.84, z: 1.0, ry: 0.06, w: 2.3, d: 1.86, h: 1.86, wall: '#d18e5b', roof: '#386d69', awning: COL.gold, upper: true, windows: 2, doorSide: 0, sign: true, chimney: true });
    addHouse(ctx, { x: 5.94, z: 1.82, ry: -0.26, w: 2.05, d: 1.78, h: 1.52, wall: '#bd7448', awning: COL.coral, windows: 2, doorSide: 0, sign: true, chimney: false });
    addStall(ctx, 1.68, 4.42, 0.06, COL.coral, '盐藻饼');
    addStall(ctx, 3.35, 4.98, -0.04, COL.teal, '灯藓茶');
    addStall(ctx, 5.04, 4.56, -0.18, COL.gold, '日盐与风干果');
    // 集市小广场的灯棚
    addLampPost(ctx, 0.3, 3.5, 2.3);
    addLampPost(ctx, 6.55, 3.68, 2.1);
    addLanternString(ctx, [0.34, 2.42, 3.42], [2.26, 2.2, 4.62], 6, 0.42);
    addLanternString(ctx, [2.3, 2.15, 4.2], [4.9, 2.2, 4.3], 7, 0.35);
    addLanternString(ctx, [4.95, 2.22, 4.3], [6.47, 2.38, 3.72], 5, 0.35);
    addLanternString(ctx, [2.1, 2.2, 2.0], [5.6, 2.3, 2.45], 8, 0.55);
    // 铃柱
    {
      const bx = 6.42, bz = 5.0;
      cyl(bag, COL.woodDark, 0.1, 0.15, 3.85, bx, 1.98, bz, { seg: 6 });
      box(bag, COL.wood, 1.0, 0.09, 0.09, bx - 0.41, 3.5, bz, { rz: 0.06 });
      for (let i = 0; i < 4; i++) {
        const x = bx - 0.85 + i * 0.22;
        const y = 3.36 - (i % 2) * 0.12;
        sphere(glowBag, i % 2 ? '#ffd18d' : '#f2bd72', 0.1, x, y, bz, { ws: 6, hs: 5 });
        cone(bag, i % 2 ? COL.coral : COL.teal, 0.11, 0.26, x, y - 0.2, bz, { seg: 4, rx: Math.PI });
      }
      sphere(glowBag, '#ffd796', 0.12, bx, 4.02, bz);
      ctx.addGlow(bx, 3.7, bz, 3.6, '#ffb66b', 0.34, 0.2);
    }
    // 货箱、酒坛、秤桌
    for (let i = 0; i < 10; i++) {
      const x = rr(rng, 0.4, 6.4), z = rr(rng, 2.2, 5.1);
      if (Math.hypot(x - 3.3, z - 4.94) < 0.95 || Math.hypot(x - 1.7, z - 4.46) < 0.95 || Math.hypot(x - 5.04, z - 4.56) < 0.95) continue;
      if (i % 3 === 0) {
        cyl(bag, pick(rng, ['#aa704b', '#c48d5e', '#9d6546']), rr(rng, 0.13, 0.2), rr(rng, 0.16, 0.23), rr(rng, 0.3, 0.5), x, 0.28, z, { seg: 6 });
      } else box(bag, pick(rng, ['#a7734c', '#bb8558', '#c99b67']), rr(rng, 0.3, 0.5), rr(rng, 0.24, 0.42), rr(rng, 0.28, 0.45), x, 0.24, z, { ry: rng() * 0.7, rz: rr(rng, -0.05, 0.05) });
    }
    // 市集边的茶摊长凳
    for (let i = 0; i < 3; i++) {
      box(bag, COL.wood, 1.2, 0.1, 0.34, 0.8 + i * 1.9, 0.32, 5.4 + (i % 2) * 0.06, { ry: 0.04 + i * 0.06 });
      for (const sx of [-0.42, 0.42]) box(bag, COL.woodDark, 0.09, 0.26, 0.3, 0.8 + i * 1.9 + sx, 0.15, 5.4, { ry: 0.04 });
    }
    // 驿站帐篷（回岸商队）
    {
      const tx = 10.2, tz = 1.25;
      cyl(bag, '#b65f47', 1.55, 1.9, 1.6, tx, 0.82, tz, { seg: 7, ry: 0.4 });
      cone(bag, '#d79166', 1.75, 1.3, tx, 2.24, tz, { seg: 7, ry: 0.4 });
      cyl(bag, '#e7c797', 0.29, 0.29, 0.04, tx - 0.4, 1.9, tz + 0.72, { seg: 7, ry: 0.4, rx: 0.8 });
      box(bag, COL.woodDark, 0.08, 0.68, 0.08, tx, 2.9, tz);
      box(bag, COL.coral, 0.5, 0.32, 0.03, tx + 0.27, 3.05, tz, { rz: -0.06 });
      ctx.addGlow(tx - 0.4, 1.85, tz + 0.8, 2.4, '#ffbf77', 0.3, 0.18);
    }
  }

  // ============================================================
  // 4. 晒场
  // ============================================================
  {
    const panMatA = createWaterMaterial({ deep: '#a9764f', shallow: '#ffe2b1', sky: '#ffe4b5', gloss: 0.85, scale: 2.5, flow: 0.22, opacity: 0.93 });
    const panMatB = createWaterMaterial({ deep: '#b28055', shallow: '#ffdca6', sky: '#ffedc0', gloss: 0.82, scale: 3.1, flow: 0.19, opacity: 0.93 });
    ctx.waterMats.push(panMatA, panMatB);
    const panW = 1.62, panD = 1.14;
    const rows = [5.24, 7.12], cols = [-8.72, -6.88, -5.04];
    rows.forEach((pz, ri) => cols.forEach((px, ci) => {
      // 边框
      box(bag, '#a67655', panW + 0.32, 0.16, 0.19, px, 0.12, pz - panD / 2 - 0.09);
      box(bag, '#a67655', panW + 0.32, 0.16, 0.19, px, 0.12, pz + panD / 2 + 0.09);
      box(bag, '#a67655', 0.19, 0.16, panD + 0.22, px - panW / 2 - 0.09, 0.12, pz);
      box(bag, '#a67655', 0.19, 0.16, panD + 0.22, px + panW / 2 + 0.09, 0.12, pz);
      box(bag, '#d2a276', panW + 0.1, 0.05, 0.07, px, 0.19, pz - panD / 2 - 0.07);
      const geo = new THREE.PlaneGeometry(panW, panD, 1, 1);
      geo.rotateX(-Math.PI / 2);
      const mesh = new THREE.Mesh(geo, (ri + ci) % 2 ? panMatA : panMatB);
      mesh.position.set(px, 0.205, pz);
      mesh.renderOrder = 2;
      scene.add(mesh);
      // 盐堆（靠池边）
      if ((ri + ci) % 2 === 0) {
        cone(bag, '#f0d9b5', rr(rng, 0.27, 0.4), rr(rng, 0.34, 0.52), px + panW * 0.28, 0.35, pz - panD * 0.31, { seg: 6, ry: rng() * 2 });
        cone(bag, '#f7e7cc', 0.12, 0.18, px + panW * 0.28 + 0.12, 0.38, pz - panD * 0.31 + 0.1, { seg: 5 });
      }
    }));
    // 晒盐架
    addRack(ctx, -8.4, 4.02, 0.12, 5, 2.2);
    addRack(ctx, -6.05, 8.62, 0.02, 5, 2.25);
    addRack(ctx, -4.2, 4.06, -0.08, 4, 1.8);
    // 盐仓
    addHouse(ctx, { x: -10.2, z: 6.3, ry: 0.26, w: 1.95, d: 2.05, h: 1.6, wall: '#bd774a', awning: COL.teal, windows: 2, doorSide: 0, chimney: false, sign: true });
    // 盐堆与小推车
    for (const [mx, mz, ms] of [[-9.9, 8.55, 0.8], [-8.45, 8.96, 0.6], [-4.02, 7.86, 0.55], [-5.5, 4.2, 0.45]]) {
      cone(bag, '#f6e5ca', 0.62 * ms, 0.78 * ms, mx, 0.02 + 0.39 * ms, mz, { seg: 7, ry: 0.4 });
      cone(bag, '#e7c79d', 0.72 * ms, 0.18 * ms, mx, 0.06 + 0.07 * ms, mz, { seg: 7, ry: 0.4 });
    }
    // 风车
    addWindmill(ctx, -10.05, 4.1, 0.95);
    // 晒场告示牌与灯
    {
      box(bag, COL.woodDark, 0.1, 1.65, 0.1, -4.15, 0.85, 5.02);
      box(bag, COL.cream, 0.72, 0.62, 0.08, -4.15, 1.58, 5.06);
      for (let i = 0; i < 3; i++) box(bag, '#7d5337', 0.45 - i * 0.1, 0.04, 0.03, -4.17, 1.75 - i * 0.16, 5.115);
      ctx.addGlow(-4.15, 1.62, 5.2, 1.8, '#ffbd75', 0.2, 0.1);
    }
    addLampPost(ctx, -4.72, 4.45, 2.15);
    addLanternString(ctx, [-7.2, 2.85, 4.16], [-4.88, 2.7, 4.2], 6, 0.42);
    addLampPost(ctx, -9.15, 7.95, 2.05);
  }

  // ============================================================
  // 5. 北哨
  // ============================================================
  {
    const Y = PLATEAU_Y;
    // 台阶
    for (let i = 0; i < 5; i++) {
      box(bag, '#b27a55', 1.36, 0.42, 0.42, -2.48, 0.24 + i * 0.42, -4.5 - i * 0.38, { ry: 0.04 });
    }
    // 门柱与横梁
    for (const sx of [-1, 1]) {
      box(bag, '#9e6445', 0.54, 2.0, 0.54, -2.68 + sx * 0.95, Y + 1.0, -5.82);
      box(bag, COL.creamDim, 0.68, 0.16, 0.68, -2.68 + sx * 0.95, Y + 2.06, -5.82);
      box(bag, '#a76c4b', 0.37, 0.52, 0.37, -2.68 + sx * 0.95, Y + 2.34, -5.82);
      cone(bag, COL.roof, 0.37, 0.46, -2.68 + sx * 0.95, Y + 2.72, -5.82, { seg: 5, ry: Math.PI / 4 });
      sphere(glowBag, '#ffc77e', 0.11, -2.68 + sx * 0.95, Y + 2.12, -5.52, { ws: 6, hs: 5 });
    }
    box(bag, COL.woodDark, 2.46, 0.22, 0.3, -2.68, Y + 2.46, -5.82);
    box(bag, COL.creamDim, 2.66, 0.09, 0.4, -2.68, Y + 2.6, -5.82);
    ctx.addGlow(-2.68, Y + 2.55, -5.55, 4.0, '#ffb770', 0.3, 0.2);
    // 望风塔
    const wx = -3.95, wz = -8.72;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      box(bag, COL.woodDark, 0.17, 3.3, 0.17, wx + sx * 0.62, Y + 1.65, wz + sz * 0.62);
    }
    for (const h of [0.7, 1.7, 2.7]) {
      box(bag, COL.wood, 1.34, 0.1, 0.1, wx, Y + h, wz + 0.62);
      box(bag, COL.wood, 1.34, 0.1, 0.1, wx, Y + h, wz - 0.62);
      box(bag, COL.wood, 0.1, 0.1, 1.34, wx + 0.62, Y + h, wz);
      box(bag, COL.wood, 0.1, 0.1, 1.34, wx - 0.62, Y + h, wz);
    }
    // 斜撑
    for (const s of [-1, 1]) {
      bag.add(new THREE.CylinderGeometry(0.045, 0.055, 1.45, 5), COL.wood, { position: [wx + s * 0.62, Y + 0.8, wz - 0.62], rotation: [0.62, 0, s * -0.28] });
      bag.add(new THREE.CylinderGeometry(0.045, 0.055, 1.45, 5), COL.wood, { position: [wx + s * 0.62, Y + 0.8, wz + 0.62], rotation: [-0.62, 0, s * 0.28] });
    }
    // 平台
    box(bag, COL.woodDark, 2.15, 0.17, 2.15, wx, Y + 3.4, wz);
    box(bag, COL.woodLight, 2.3, 0.07, 2.3, wx, Y + 3.33, wz);
    // 栏杆
    for (let i = 0; i < 4; i++) {
      for (const s of [-1, 1]) {
        box(bag, COL.woodDark, 0.07, 0.56, 0.07, wx + s * 1.0, Y + 3.74, wz - 1.0 + i * 0.66);
        box(bag, COL.woodDark, 0.07, 0.56, 0.07, wx - 1.0 + i * 0.66, Y + 3.74, wz + s * 1.0);
      }
      box(bag, COL.wood, 0.07, 0.07, 2.05, wx + (i % 2 ? 1 : -1) * 1.02, Y + 4.0, wz);
    }
    box(bag, COL.wood, 2.05, 0.08, 0.08, wx, Y + 4.0, wz - 1.0);
    box(bag, COL.wood, 2.05, 0.08, 0.08, wx, Y + 4.0, wz + 1.0);
    // 顶棚四柱与小屋顶
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(bag, COL.woodDark, 0.11, 1.2, 0.11, wx + sx * 0.92, Y + 4.52, wz + sz * 0.92);
    cone(bag, '#8e4b37', 1.72, 1.05, wx, Y + 5.42, wz, { seg: 4, ry: Math.PI / 4 });
    cone(bag, '#b66348', 1.36, 0.64, wx, Y + 5.9, wz, { seg: 4, ry: Math.PI / 4 });
    cyl(bag, COL.gold, 0.03, 0.045, 1.2, wx, Y + 6.9, wz, { seg: 5 });
    sphere(glowBag, '#ffd28c', 0.1, wx, Y + 7.52, wz);
    // 塔灯
    sphere(glowBag, '#ffce85', 0.16, wx + 0.72, Y + 4.3, wz - 0.72, { ws: 6, hs: 5 });
    ctx.addGlow(wx + 0.72, Y + 4.3, wz - 0.72, 3.6, '#ffb56c', 0.34, 0.2);
    // 梯子
    for (const s of [-1, 1]) box(bag, COL.wood, 0.06, 3.1, 0.06, wx + 1.13 + s * 0.17, Y + 1.7, wz + 0.32, { rz: s * 0.05 });
    for (let i = 0; i < 7; i++) box(bag, COL.wood, 0.4, 0.055, 0.06, wx + 1.13, Y + 0.4 + i * 0.44, wz + 0.32);
    // 哨所小屋
    addHouse(ctx, { x: -1.35, z: -8.5, ry: 0.08, w: 1.9, d: 1.5, h: 1.35, baseY: Y, wall: '#a86948', awning: COL.teal, windows: 1, doorSide: 0, quiet: false, chimney: true });
    // 界碑
    {
      const bx = -0.35, bz = -5.1;
      box(bag, '#9e755b', 0.72, 1.5, 0.28, bx, 0.78, bz, { ry: 0.24 });
      box(bag, '#d5b48f', 0.84, 0.14, 0.4, bx, 0.14, bz, { ry: 0.24 });
      cone(bag, '#9e755b', 0.42, 0.34, bx, 1.67, bz, { seg: 4, ry: 0.24 + Math.PI / 4, scale: [1.0, 1, 0.4] });
      for (let i = 0; i < 4; i++) box(bag, '#5b4133', 0.09, 0.14, 0.025, bx - 0.16 + i * 0.11, 1.17 - (i % 2) * 0.06, bz + 0.15 + i * 0.03, { ry: 0.24 });
      ctx.addGlow(bx, 1.25, bz + 0.3, 1.6, '#ffd08a', 0.2, 0.1);
    }
    // 火盆
    {
      const bx = -2.25, bz = -6.35;
      cyl(bag, '#7d5c48', 0.32, 0.42, 0.32, bx, Y + 0.25, bz, { seg: 8 });
      cyl(bag, '#3d2d25', 0.27, 0.32, 0.12, bx, Y + 0.44, bz, { seg: 8 });
      cone(bag, '#ffbd6b', 0.22, 0.52, bx, Y + 0.72, bz, { seg: 5 });
      ctx.addGlow(bx, Y + 0.75, bz, 4.0, '#ff9e54', 0.5, 0.3);
    }
    // 旧战旗杆与沙袋
    cyl(bag, COL.woodDark, 0.06, 0.09, 2.9, -1.0, Y + 1.45, -6.55, { seg: 5 });
    for (let i = 0; i < 5; i++) {
      box(bag, '#b58f67', 0.48, 0.26, 0.32, -1.55 - (i % 2) * 0.38, Y + 0.14 + Math.floor(i / 2) * 0.23, -5.98 - Math.floor(i / 2) * 0.12, { ry: 0.1 + i * 0.07 });
    }
    addLampPost(ctx, -1.55, -5.1, 2.25);
    addLanternString(ctx, [-3.9, Y + 4.26, -7.9], [-1.72, Y + 2.2, -5.82], 7, 0.64);
  }

  // ============================================================
  // 6. 栖沙小院
  // ============================================================
  {
    addHouse(ctx, {
      x: 8.1, z: 3.32, ry: -0.28, w: 2.52, d: 1.86, h: 1.9, wall: '#cf8b59', awning: COL.gold,
      upper: false, windows: 2, doorSide: -1, chimney: true, sign: false,
    });
    // 小院矮墙
    const fr = frameXY(8.05, 3.08, -0.28);
    for (const [lx0, lz0, len, ry0] of [[0, 1.72, 2.8, 0], [-1.55, 0.5, 2.1, 1.15], [1.55, 0.6, 1.6, -0.95]]) {
      for (let i = 0; i < Math.round(len / 0.55); i++) {
        const [x0, z0] = fr.p(lx0 + (ry0 === 0 ? -len / 2 + i * 0.55 : 0), lz0 + (ry0 === 0 ? 0 : -len / 2 + i * 0.55));
        const [x1, z1] = fr.p(lx0 + (ry0 === 0 ? -len / 2 + i * 0.55 : 0), lz0 + (ry0 === 0 ? 0 : -len / 2 + i * 0.55));
        box(bag, i % 2 ? '#ba8a62' : '#c89a70', 0.48, 0.44, 0.24, x1, 0.28, z1, { ry: fr.ry + (ry0 === 0 ? 0 : Math.PI / 2) });
      }
    }
    // 门口小径 & 花圃
    for (let i = 0; i < 6; i++) {
      const [x0, z0] = fr.p(-0.85, 1.75 + i * 0.42);
      dodeca(bag, '#c7a17b', 0.24, x0, 0.09, z0, { ry: i, scale: [1.5, 0.25, 1.1] });
    }
    // 灯绒花圃
    const flowerSpots = [[-1.55, 1.22], [-1.76, 0.97], [-1.33, 0.96], [-1.62, 0.72], [-1.31, 1.36], [-1.9, 1.28]];
    for (const [fx, fz] of flowerSpots) {
      const [x0, z0] = fr.p(fx, fz);
      cyl(bag, '#5d4a33', 0.025, 0.035, 0.38, x0, 0.22, z0, { seg: 4 });
      sphere(glowBag, pick(rng, ['#ffb677', '#ffd08b', '#ff9c7b']), 0.085, x0, 0.46, z0, { ws: 6, hs: 5, scale: [1.15, 0.85, 1.15] });
      ico(bag, '#72805b', 0.12, x0 - 0.08, 0.28, z0 + 0.03, { detail: 0, scale: [1.2, 0.45, 0.9] });
    }
    ctx.addGlow(...fr.p(-1.52, 1.05).flatMap((v, i) => i === 0 ? [v, 0.48, fr.p(-1.52, 1.05)[1]] : []), 2.4, '#ffb371', 0.25, 0.22);
    // 茶桌与矮凳
    {
      const [tx, tz] = fr.p(-0.55, 1.9);
      cyl(bag, COL.wood, 0.46, 0.52, 0.1, tx, 0.58, tz, { seg: 8 });
      cyl(bag, COL.woodDark, 0.12, 0.2, 0.52, tx, 0.31, tz, { seg: 6 });
      for (const [dx, dz] of [[-0.95, 0.1], [0.86, -0.12]]) {
        const [sx, sz] = fr.p(-0.55 + dx, 1.9 + dz);
        cyl(bag, COL.coral, 0.2, 0.24, 0.28, sx, 0.25, sz, { seg: 7 });
      }
      const [px, pz] = fr.p(-0.55, 1.9);
      cyl(bag, COL.teal, 0.09, 0.11, 0.18, px + 0.12, 0.72, pz, { seg: 7 });
      cyl(bag, COL.cream, 0.05, 0.04, 0.11, px - 0.16, 0.69, pz + 0.08, { seg: 6 });
    }
    // 晾衣绳
    {
      const [ax, az] = fr.p(0.9, 1.65);
      const [bx, bz] = fr.p(2.22, 1.28);
      cyl(bag, COL.woodDark, 0.045, 0.06, 1.7, ax, 0.9, az, { seg: 4 });
      cyl(bag, COL.woodDark, 0.045, 0.06, 1.7, bx, 0.9, bz, { seg: 4 });
      ctx.wires.push([ax, 1.7, az, bx, 1.7, bz]);
      for (let i = 1; i <= 4; i++) {
        const t = i / 5;
        const x = lerp(ax, bx, t), z = lerp(az, bz, t);
        box(bag, [COL.teal, COL.cream, COL.coral, COL.gold][i - 1], 0.3, 0.43 + (i % 2) * 0.11, 0.035, x, 1.42, z, { ry: -0.3 + i * 0.05, rz: (i % 2 ? 1 : -1) * 0.04 });
      }
    }
    // 门边回音灯
    {
      const [lx, lz] = fr.p(-1.62, 1.75);
      cyl(bag, COL.woodDark, 0.04, 0.055, 1.9, lx, 1.06, lz, { seg: 5 });
      box(bag, COL.wood, 0.34, 0.05, 0.05, lx + 0.14, 1.97, lz);
      sphere(glowBag, '#ffd795', 0.16, lx + 0.31, 1.77, lz, { ws: 6, hs: 5, scale: [1, 1.3, 1] });
      ctx.addGlow(lx + 0.31, 1.77, lz, 3.6, '#ffc27c', 0.38, 0.24);
    }
    addLampPost(ctx, 6.78, 3.35, 2.1);
  }

  // ============================================================
  // 7. 零散人家、树与灯
  // ============================================================
  addHouse(ctx, { x: 0.22, z: -4.15, ry: 0.15, w: 2.15, d: 1.68, h: 1.42, wall: '#bd7548', awning: COL.teal, windows: 2, doorSide: 0, chimney: false });
  addHouse(ctx, { x: -8.05, z: -2.55, ry: 0.3, w: 2.45, d: 1.95, h: 1.66, wall: '#c98657', awning: COL.gold, windows: 2, doorSide: 0, upper: true, chimney: true });
  addHouse(ctx, { x: -9.55, z: -4.95, ry: -0.2, w: 1.95, d: 1.72, h: 1.42, wall: '#b66d43', awning: COL.coral, windows: 1, doorSide: 0, chimney: false });
  addHouse(ctx, { x: 6.95, z: -6.25, ry: 0.3, w: 2.15, d: 1.75, h: 1.42, wall: '#c68355', roof: '#3b716c', awning: COL.rose, windows: 2, doorSide: 0, chimney: false });
  addHouse(ctx, { x: -1.15, z: 7.75, ry: 0.16, w: 2.2, d: 1.72, h: 1.44, wall: '#b96f44', awning: COL.coral, windows: 2, doorSide: 0, chimney: true });
  addHouse(ctx, { x: 1.75, z: 7.65, ry: -0.18, w: 1.95, d: 1.64, h: 1.36, wall: '#cf8c5a', roof: '#3b716c', awning: COL.teal, windows: 2, doorSide: 0, chimney: false });
  addHouse(ctx, { x: 4.92, z: 6.95, ry: 0.22, w: 2.1, d: 1.65, h: 1.48, wall: '#ba7147', awning: COL.gold, windows: 2, doorSide: 0, upper: false, chimney: false });
  addHouse(ctx, { x: 7.45, z: 6.05, ry: -0.32, w: 1.86, d: 1.6, h: 1.38, wall: '#c98a59', awning: COL.rose, windows: 1, doorSide: 0, chimney: false });
  addHouse(ctx, { x: -5.72, z: -5.0, ry: 0.45, w: 1.9, d: 1.58, h: 1.35, wall: '#b77047', awning: null, quiet: true, windows: 1, doorSide: 0, chimney: false });

  const treeDefs = [
    [-8.72, 1.72, 1.12], [-4.72, -1.62, 0.8], [7.72, -0.85, 1.16], [6.82, -5.05, 0.86],
    [-0.35, 5.05, 0.94], [-10.1, 8.05, 0.92], [9.72, 4.32, 1.18], [-5.78, -8.2, 0.82],
    [2.6, 8.8, 0.78], [-8.2, 8.7, 0.86], [9.2, 6.7, 0.7], [-3.3, 6.9, 0.62],
  ];
  const treeBase = (x, z) => Math.max(0.06, terrainHeight(x, z) + 0.03);
  for (const [x, z, s] of treeDefs) addLampTree(ctx, x, z, s, treeBase(x, z));

  // 公共灯柱
  addLampPost(ctx, 0.2, 1.25, 2.2);
  addLampPost(ctx, 5.25, 3.18, 2.0);
  addLampPost(ctx, 2.2, 6.24, 2.15);
  addLampPost(ctx, 7.45, 3.78, 1.95, COL.glowPale, 0.12);
  addLampPost(ctx, -2.05, 0.4, 2.1);
  addLampPost(ctx, -6.85, 6.55, 2.2);
  addLampPost(ctx, 4.5, 6.1, 2.0);
  addLampPost(ctx, -7.35, -3.1, 2.05);
  addLampPost(ctx, 1.05, -6.25, 2.1);

  addBanners(ctx);

  // ============================================================
  // 8. 绒裔、驮砂兽与灯下的人
  // ============================================================
  const figureMatSpecs = {
    cheng: { accent: '#3e807a', robe: '#8e5f49', top: '#ead3ac', fur: '#d9aa82', hair: '#cec2ad', innerEar: '#e5b09c', props: ['bucket'], facing: 0.55 },
    wenjin: { accent: '#d56e51', robe: '#935740', top: '#e8c395', fur: '#d1966b', hair: '#4a2e25', innerEar: '#e59d84', props: ['rake'], facing: 0.3, headwear: 'band' },
    luolan: { accent: '#e4bd6c', robe: '#735848', top: '#e9d8b7', fur: '#d8a67f', hair: '#3c2b25', innerEar: '#e4a991', props: ['book', 'ledger'], facing: -0.55, headwear: 'pin' },
    qilan: { accent: '#7f9eac', robe: '#59656c', top: '#d7d1bd', fur: '#c9a07e', hair: '#44332e', innerEar: '#dca58e', props: ['staff'], facing: 0.35, headwear: 'pin' },
    lingzhou: { accent: '#e8a8a4', robe: '#b36e5d', top: '#f0dcc0', fur: '#e3b594', hair: '#5b3d36', innerEar: '#efb6a7', props: ['bell'], facing: 0.4, headwear: 'scarf' },
  };
  const npcPlace = {
    cheng: { x: -5.0, z: 1.35, y: 0.19, scale: 1.16 },
    wenjin: { x: -5.52, z: 4.48, y: 0.07, scale: 1.15 },
    luolan: { x: 1.18, z: 3.62, y: 0.07, scale: 1.12 },
    qilan: { x: -2.05, z: -6.45, y: PLATEAU_Y + 0.01, scale: 1.12 },
    lingzhou: { x: 2.38, z: -1.46, y: 0.15, scale: 1.14 },
  };
  const npcAnchors = {};
  for (const [id, pos] of Object.entries(npcPlace)) {
    const f = createCatfolk({ ...figureMatSpecs[id], scale: pos.scale, phase: id.length * 1.4 + pos.x, facing: figureMatSpecs[id].facing });
    f.baseY = pos.y;
    f.group.position.set(pos.x, pos.y, pos.z);
    scene.add(f.group);
    ctx.figures.push(f);
    ctx.npcPos[id] = pos;
    npcAnchors[id] = { x: pos.x, y: pos.y + 2.75 * pos.scale, z: pos.z };
  }
  // 街坊（无名，增加城的体温）
  const extras = [
    { x: 4.35, z: 4.48, y: 0.07, s: 0.94, accent: '#b9855c', robe: '#7a5a44', top: '#d7bd96', fur: '#cfa27c', hair: '#45332a', facing: -0.7, props: ['sling'] },
    { x: -7.25, z: 5.95, y: 0.1, s: 0.92, accent: '#6f8c7c', robe: '#91604a', top: '#e3c9a0', fur: '#d4a37d', hair: '#4c3229', facing: 0.5, props: ['rake'] },
    { x: -8.1, z: 4.2, y: 0.07, s: 0.9, accent: '#c99958', robe: '#805a44', top: '#dcc099', fur: '#c99b75', hair: '#3f2e27', facing: 0.2, props: [] },
    { x: -3.16, z: -6.55, y: PLATEAU_Y + 0.01, s: 0.96, accent: '#788d98', robe: '#5f6464', top: '#d2c6af', fur: '#c69a76', hair: '#3b2d29', facing: 0.15, props: ['staff'] },
    { x: 0.58, z: 1.12, y: 0.07, s: 0.92, accent: '#d08a72', robe: '#9c6147', top: '#e5cb9e', fur: '#d5a57d', hair: '#53362c', facing: 1.85, props: [] },
    { x: 5.58, z: 2.05, y: 0.07, s: 0.9, accent: '#d2ad6d', robe: '#7a5a43', top: '#e7d2a8', fur: '#d2a27b', hair: '#423028', facing: -2.1, props: ['ledger'] },
  ];
  for (const ex of extras) {
    const f = createCatfolk({ accent: ex.accent, robe: ex.robe, top: ex.top, fur: ex.fur, hair: ex.hair, scale: ex.s, phase: ex.x * 1.3 + ex.z, facing: ex.facing, props: ex.props });
    f.baseY = ex.y;
    f.group.position.set(ex.x, ex.y, ex.z);
    scene.add(f.group);
    ctx.figures.push(f);
  }
  // 驮砂兽
  const beasts = [{ x: 9.52, z: 0.62, s: 0.92, f: 0.85, cloth: '#bc6049' }, { x: 10.9, z: 0.75, s: 0.86, f: 0.58, cloth: '#c39052' }];
  const beastRefs = [];
  for (const b of beasts) {
    const beast = createPackBeast({ scale: b.s, phase: b.x, cloth: b.cloth });
    beast.baseY = terrainHeight(b.x, b.z) + 0.03;
    beast.group.position.set(b.x, beast.baseY, b.z);
    beast.group.rotation.y = b.f;
    scene.add(beast.group);
    beastRefs.push(beast);
  }
  // 灯下的微光飞絮
  const fireflyCount = 58;
  const ffGeo = new THREE.BufferGeometry();
  const ffPos = new Float32Array(fireflyCount * 3);
  const ffMeta = [];
  const ffRng = makeRng(769);
  for (let i = 0; i < fireflyCount; i++) {
    const a = ffRng() * TAU, r = 2.5 + ffRng() * 13;
    ffPos[i * 3] = Math.cos(a) * r;
    ffPos[i * 3 + 1] = 0.5 + ffRng() * 4.2;
    ffPos[i * 3 + 2] = Math.sin(a) * r - 1.3;
    ffMeta.push({ phase: ffRng() * TAU, sp: 0.3 + ffRng() * 0.8, r });
  }
  ffGeo.setAttribute('position', new THREE.BufferAttribute(ffPos, 3));
  const dotTex = createRadialTexture(48, [[0, 1], [0.3, 0.8], [0.65, 0.18], [1, 0]]);
  const ffMat = new THREE.PointsMaterial({
    map: dotTex, size: 0.22, sizeAttenuation: true, color: '#ffd392', transparent: true, opacity: 0.55,
    depthWrite: false, blending: THREE.AdditiveBlending, fog: false, alphaTest: 0.01,
  });
  const fireflies = new THREE.Points(ffGeo, ffMat);
  fireflies.frustumCulled = false;
  scene.add(fireflies);

  // ---- 灯线 ----
  if (ctx.wires.length) {
    const arr = new Float32Array(ctx.wires.length * 6);
    ctx.wires.forEach((w, i) => { arr.set(w, i * 6); });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    const line = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: '#3e2b22', transparent: true, opacity: 0.9 }));
    line.renderOrder = 3;
    scene.add(line);
  }

  // ---- 光晕 Sprite ----
  const glowTexBig = createRadialTexture(128, [[0, 0.95], [0.2, 0.58], [0.52, 0.18], [1, 0]]);
  const glowSprites = ctx.glowDefs.map((d) => {
    const mat = new THREE.SpriteMaterial({
      map: glowTexBig, color: d.color, transparent: true, opacity: d.opacity,
      depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, fog: false, toneMapped: false,
    });
    const sp = new THREE.Sprite(mat);
    sp.position.set(d.x, d.y, d.z);
    sp.scale.set(d.size, d.size, 1);
    sp.userData.baseOpacity = d.opacity;
    sp.userData.phase = d.phase;
    sp.userData.pulse = d.pulse;
    sp.renderOrder = 4;
    scene.add(sp);
    return sp;
  });

  // ---- 炊烟 ----
  const smokeTex = createCloudTexture(51);
  const smokeSprites = [];
  ctx.smokeDefs.slice(0, 7).forEach((sd, si) => {
    for (let k = 0; k < 3; k++) {
      const mat = new THREE.SpriteMaterial({ map: smokeTex, color: '#d9bca3', transparent: true, opacity: 0, depthWrite: false, depthTest: true, fog: false });
      const sp = new THREE.Sprite(mat);
      sp.position.set(sd.x, sd.y, sd.z);
      const sc = 1.2 + k * 0.55;
      sp.scale.set(sc, sc * 0.62, 1);
      sp.renderOrder = 3;
      scene.add(sp);
      smokeSprites.push({ sp, baseX: sd.x, baseY: sd.y, baseZ: sd.z, phase: sd.phase + k * 0.4, off: k / 3 });
    }
  });

  // ---- 更新 ----
  let firstFrame = true;
  function update(t, dt, envCurrent) {
    const lantern = clamp((envCurrent?.numbers?.lantern || 1), 0.75, 1.55);
    for (const m of ctx.waterMats) m.uniforms.uTime.value = t;
    for (const f of ctx.figures) f.update(t);
    for (const b of beastRefs) b.update(t);
    for (const c of ctx.cloths) {
      const pos = c.mesh.geometry.getAttribute('position');
      const arr = pos.array;
      const base = c.base;
      for (let i = 0; i < arr.length; i += 3) {
        const yy = base[i + 1]; // 0..-h
        const f = clamp(-yy / c.h, 0, 1);
        const wave = Math.sin(t * 1.7 + c.phase + f * 4.2 + base[i] * 5.0) * c.amp * (0.2 + f * 1.15)
          + Math.sin(t * 0.8 + c.phase * 0.5 + f * 2.0) * c.amp * 0.35;
        arr[i + 2] = wave;
        arr[i] = base[i] + Math.sin(t * 1.1 + c.phase + f * 2.2) * 0.04 * f;
      }
      pos.needsUpdate = true;
    }
    for (const fn of ctx.anim) fn(t, dt);
    for (const sp of glowSprites) {
      const d = sp.userData;
      sp.material.opacity = clamp(d.baseOpacity * (0.82 + d.pulse * Math.sin(t * 0.9 + d.phase)) * Math.min(lantern, 1.3), 0, 1);
    }
    for (const sm of smokeSprites) {
      const cyc = ((t * 0.055 + sm.off + sm.phase) % 1 + 1) % 1;
      sm.sp.position.set(sm.baseX + Math.sin(t * 0.3 + sm.phase) * 0.25 + cyc * 0.7, sm.baseY + cyc * 3.2, sm.baseZ + cyc * 0.25);
      const sc = 1.0 + cyc * 1.9;
      sm.sp.scale.set(sc, sc * 0.58, 1);
      sm.sp.material.opacity = Math.sin(Math.min(1, cyc * 4) * Math.PI / 2) * Math.pow(1 - cyc, 1.4) * 0.4;
    }
    const ffa = ffGeo.getAttribute('position');
    for (let i = 0; i < fireflyCount; i++) {
      const m = ffMeta[i];
      ffa.setXYZ(i, Math.cos(m.phase + t * 0.09 * m.sp) * m.r + Math.sin(t * 0.5 + m.phase) * 0.6, 0.5 + (ffMeta[i].r % 3.2) + Math.sin(t * 0.8 + m.phase) * 0.4, Math.sin(m.phase + t * 0.07 * m.sp) * m.r - 1.3 + Math.cos(t * 0.4 + m.phase) * 0.6);
    }
    ffa.needsUpdate = true;
    ffMat.opacity = 0.38 * lantern * (0.85 + 0.15 * Math.sin(t * 0.7));
  }

  const anchors = {
    locations: {
      well: { marker: [-5.42, 3.92, 0.85], focus: [-5.85, 1.65, 0.9] },
      sunyard: { marker: [-5.8, 2.9, 5.2], focus: [-6.45, 1.15, 5.55] },
      market: { marker: [3.15, 3.62, 3.98], focus: [3.05, 1.65, 3.45] },
      north: { marker: [-2.55, 7.7, -7.05], focus: [-2.8, 4.3, -6.65] },
      heart: { marker: [5.12, 9.55, -3.58], focus: [4.7, 4.65, -2.5] },
      home: { marker: [8.08, 3.48, 3.1], focus: [7.95, 1.65, 3.05] },
    },
    people: npcAnchors,
  };

  return { update, anchors, glowSprites, smokeSprites, fireflies };
}

// 便捷：把任意几何体直接放进合批袋（用于耳翼等）。
function matteAddGeo(bag, geo, color, pos, rot = [0, 0, 0], scale = [1, 1, 1]) {
  bag.add(geo, color, { position: pos, rotation: rot, scale });
  geo.dispose();
}
