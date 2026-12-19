// 《金稔纪 · 万穗长明》主屏 3D —— 禾裔人物
// 低多边形 / 胶囊风格：大头、短身、穗耳（猫耳）、绒尾。六位有名有姓的家人 + 散在田里、墟市、
// 云渠和雾岭的村人。每个人由 身体（合批）+ 双耳（可动）+ 尾巴（可动）三部分组成。
import * as THREE from '../../vendor/three.module.js';
import { TAU, clamp, lerp, makeRng, rr, GeoBag, addBox, addCyl, addCone, addSphere, addIco, addTorus, addBeam, addTube, terrainHeight, easeInOutCubic } from './farm-utils.js';

const C = (h) => new THREE.Color(h);

function makeActorGeometry(o) {
  const bag = new GeoBag();
  const skin = C(o.skin || '#f1c9a2');
  const skinD = skin.clone().multiplyScalar(0.86);
  const hair = C(o.hair || '#3c2e26');
  const top = C(o.top || '#8c6a45');
  const topD = top.clone().multiplyScalar(0.82);
  const bottom = C(o.bottom || '#4b4639');
  const bottomD = bottom.clone().multiplyScalar(0.8);
  const accent = C(o.accent || '#d2a35a');

  // 腿 / 鞋
  if (!o.longRobe) {
    addCyl(bag, bottomD, 0.1, 0.115, 0.44, -0.115, 0.25, 0, { seg: 6 });
    addCyl(bag, bottomD, 0.1, 0.115, 0.44, 0.115, 0.25, 0, { seg: 6 });
    addSphere(bag, C('#4a3526'), 0.115, -0.115, 0.06, 0.045, { ws: 6, hs: 4, scale: [1, 0.6, 1.35] });
    addSphere(bag, C('#4a3526'), 0.115, 0.115, 0.06, 0.045, { ws: 6, hs: 4, scale: [1, 0.6, 1.35] });
  } else {
    addSphere(bag, C('#4a3526'), 0.1, -0.1, 0.055, 0.07, { ws: 6, hs: 4, scale: [1, 0.55, 1.3] });
    addSphere(bag, C('#4a3526'), 0.1, 0.1, 0.055, 0.07, { ws: 6, hs: 4, scale: [1, 0.55, 1.3] });
  }

  // 下装 / 长裙
  const skirtTop = o.longRobe ? 0.95 : 0.62;
  const skirtBot = o.longRobe ? 0.07 : 0.42;
  addCyl(bag, bottom, o.longRobe ? 0.22 : 0.23, o.longRobe ? 0.42 : 0.36, skirtTop - skirtBot, 0, (skirtTop + skirtBot) / 2, 0, { seg: 9 });
  // 裙摆滚边
  addCyl(bag, accent, o.longRobe ? 0.425 : 0.365, o.longRobe ? 0.43 : 0.37, 0.055, 0, skirtBot + 0.02, 0, { seg: 9 });
  // 上身
  addCyl(bag, top, 0.215, 0.25, 0.55, 0, 1.02, 0, { seg: 8 });
  // 肩
  addSphere(bag, top, 0.27, 0, 1.27, 0, { ws: 8, hs: 5, scale: [1.08, 0.68, 0.9] });

  // 手臂（垂在身侧，略向外）
  for (const side of [-1, 1]) {
    const sx = side * 0.3;
    addBeam(bag, topD, [sx, 1.28, 0.02], [side * 0.4, 0.92, 0.1], 0.075, { seg: 5, rBot: 0.06 });
    addSphere(bag, skin, 0.068, side * 0.405, 0.86, 0.12, { ws: 6, hs: 5 });
    // 腕绒
    addTorus(bag, accent, 0.066, 0.018, side * 0.4, 0.93, 0.1, { rx: Math.PI / 2, rseg: 4, tseg: 8 });
  }

  // 围裙 / 披肩 / 围巾
  if (o.apron) {
    addBox(bag, C(o.apron), 0.36, 0.56, 0.045, 0, 0.76, 0.27, { rx: -0.06 });
    addBox(bag, C(o.apron).multiplyScalar(0.82), 0.34, 0.09, 0.05, 0, 0.5, 0.3, { rx: -0.06 });
  }
  if (o.shawl) {
    addCyl(bag, C(o.shawl), 0.24, 0.4, 0.36, 0, 1.26, 0, { seg: 9, thetaStart: 0 });
    addSphere(bag, C(o.shawl), 0.31, 0, 1.36, -0.02, { ws: 8, hs: 4, scale: [1.08, 0.5, 0.96] });
  }
  if (o.scarf) {
    addTorus(bag, C(o.scarf), 0.2, 0.062, 0, 1.4, 0.02, { rx: Math.PI / 2, rseg: 5, tseg: 12 });
    // 飘出来的一角
    addBox(bag, C(o.scarf), 0.12, 0.36, 0.035, 0.17, 1.18, 0.25, { rz: 0.22, rx: 0.12 });
  }

  // 头
  const hy = 1.66;
  addSphere(bag, skin, 0.275, 0, hy, 0.05, { ws: 12, hs: 9 });
  // 头发：后脑 + 顶
  addSphere(bag, hair, 0.3, 0, hy + 0.035, -0.045, { ws: 12, hs: 8 });
  // 刘海（三小撮）
  addSphere(bag, hair, 0.15, -0.1, hy + 0.18, 0.2, { ws: 7, hs: 5, scale: [1, 0.8, 0.7] });
  addSphere(bag, hair, 0.16, 0.08, hy + 0.2, 0.2, { ws: 7, hs: 5, scale: [1, 0.75, 0.7] });
  if (o.silver) {
    // 银发发髻
    addSphere(bag, hair, 0.16, 0, hy + 0.3, -0.16, { ws: 8, hs: 6 });
    addTorus(bag, accent, 0.09, 0.02, 0, hy + 0.3, -0.05, { rx: 0.4, rseg: 4, tseg: 10 });
  } else if (o.longHair) {
    // 长辫：垂到腰
    const pts = [];
    for (let i = 0; i <= 5; i++) pts.push([0.02 * Math.sin(i), hy - 0.05 - i * 0.16, -0.27 - i * 0.015]);
    addTube(bag, hair, pts, 0.085, { seg: 10, radial: 5 });
    addSphere(bag, accent, 0.065, 0, hy - 1.0, -0.34, { ws: 6, hs: 4 });
  } else if (o.bun) {
    addSphere(bag, hair, 0.15, 0, hy + 0.32, -0.1, { ws: 8, hs: 6 });
  }
  if (o.braid) {
    // 短辫
    addBeam(bag, hair, [0.26, hy + 0.02, -0.08], [0.36, hy - 0.35, -0.05], 0.07, { seg: 5, rBot: 0.045 });
    addSphere(bag, accent, 0.055, 0.37, hy - 0.4, -0.04, { ws: 5, hs: 4 });
  }

  // 头饰
  if (o.hat === 'straw') {
    addCyl(bag, C('#d8b362'), 0.5, 0.52, 0.05, 0, hy + 0.25, 0, { seg: 12 });
    addCone(bag, C('#d0aa55'), 0.35, 0.28, 0, hy + 0.4, 0, { seg: 12 });
    addCyl(bag, C('#8f4c31'), 0.32, 0.34, 0.04, 0, hy + 0.3, 0, { seg: 12 });
  } else if (o.hat === 'kerchief') {
    addSphere(bag, C(o.hatColor || '#c9a55c'), 0.31, 0, hy + 0.12, -0.02, { ws: 9, hs: 5, thetaLength: Math.PI * 0.55 });
  }
  if (o.ribbon) {
    // 红头绳蝴蝶结（穗团）
    const rc = C(o.ribbon);
    addSphere(bag, rc, 0.085, -0.24, hy + 0.27, 0.02, { ws: 6, hs: 5, scale: [1.15, 0.7, 0.6] });
    addSphere(bag, rc, 0.085, -0.1, hy + 0.3, 0.02, { ws: 6, hs: 5, scale: [1.15, 0.7, 0.6] });
    addSphere(bag, rc.clone().multiplyScalar(0.85), 0.05, -0.17, hy + 0.285, 0.02, { ws: 5, hs: 4 });
    addBox(bag, rc, 0.055, 0.28, 0.02, -0.3, hy + 0.06, -0.02, { rz: 0.2 });
  }
  if (o.beard) {
    addSphere(bag, C(o.beard), 0.16, 0, hy - 0.15, 0.19, { ws: 7, hs: 5, scale: [1.05, 0.9, 0.55] });
  }

  // 眼睛 + 眉（深色小点 + 一点高光）
  for (const side of [-1, 1]) {
    addSphere(bag, C('#2c2621'), 0.036, side * 0.1, hy + 0.015, 0.295, { ws: 6, hs: 5 });
    addSphere(bag, C('#fff6dd'), 0.013, side * 0.1 + 0.017, hy + 0.035, 0.325, { ws: 4, hs: 3 });
    addBox(bag, hair, 0.09, 0.017, 0.025, side * 0.1, hy + 0.1, 0.285, { rz: side * -0.12 });
    // 脸颊一点暖色
    addSphere(bag, C('#e39a7c'), 0.045, side * 0.175, hy - 0.065, 0.225, { ws: 5, hs: 4, scale: [1, 0.6, 0.4] });
  }

  // 手里的物件（挂在右手附近）
  const hand = [0.41, 0.84, 0.16];
  if (o.item === 'basket') {
    addCyl(bag, C('#c59a58'), 0.17, 0.12, 0.2, hand[0] + 0.02, 0.62, 0.2, { seg: 9 });
    addTorus(bag, C('#9c733d'), 0.17, 0.028, hand[0] + 0.02, 0.72, 0.2, { rx: Math.PI / 2, rseg: 4, tseg: 12 });
    for (let i = 0; i < 5; i++) addSphere(bag, C(i % 2 ? '#d9b25a' : '#b7a34c'), 0.055, hand[0] - 0.08 + i * 0.045, 0.735, 0.2 + (i % 2) * 0.04, { ws: 5, hs: 4 });
  } else if (o.item === 'jar') {
    addSphere(bag, C('#a8683f'), 0.15, hand[0] + 0.02, 0.78, 0.2, { ws: 9, hs: 7, scale: [1, 1.12, 1] });
    addCyl(bag, C('#8a5433'), 0.08, 0.1, 0.07, hand[0] + 0.02, 0.97, 0.2, { seg: 8 });
    addCyl(bag, C('#d2b06a'), 0.095, 0.095, 0.035, hand[0] + 0.02, 1.02, 0.2, { seg: 8 });
    addBox(bag, C('#efe2ba'), 0.15, 0.1, 0.012, hand[0] + 0.02, 0.8, 0.35, { rz: 0.06 });
  } else if (o.item === 'sickle') {
    addBeam(bag, C('#7a5632'), [hand[0], 0.64, 0.2], [hand[0] + 0.05, 1.1, 0.3], 0.035, { seg: 5 });
    const arc = new THREE.TorusGeometry(0.2, 0.028, 4, 10, Math.PI * 1.15);
    bag.add(arc, C('#c9c3ae'), { position: [hand[0] + 0.17, 1.19, 0.31], rotation: [0.2, 0.2, 1.9] });
    arc.dispose();
  } else if (o.item === 'teapot') {
    addSphere(bag, C('#8f6747'), 0.13, hand[0] + 0.02, 0.86, 0.2, { ws: 8, hs: 6 });
    addBeam(bag, C('#8f6747'), [hand[0] + 0.12, 0.9, 0.2], [hand[0] + 0.27, 0.98, 0.22], 0.025, { seg: 5 });
    addTorus(bag, C('#7b5638'), 0.09, 0.022, hand[0] - 0.12, 0.9, 0.2, { rseg: 4, tseg: 10 });
  } else if (o.item === 'hoe') {
    addBeam(bag, C('#856237'), [0.36, 0.05, 0.15], [0.42, 1.42, 0.15], 0.028, { seg: 5 });
    addBox(bag, C('#9a9382'), 0.2, 0.1, 0.05, 0.52, 0.12, 0.15, { rz: 0.15 });
  } else if (o.item === 'doll') {
    // 草人小玩偶
    addBeam(bag, C('#c8a55e'), [0.36, 0.8, 0.24], [0.4, 1.12, 0.28], 0.022, { seg: 4 });
    addSphere(bag, C('#d9b76b'), 0.1, 0.4, 1.16, 0.29, { ws: 6, hs: 5 });
    addCone(bag, C('#c29a4d'), 0.13, 0.15, 0.4, 1.28, 0.29, { seg: 6 });
    addBox(bag, C('#c6412c'), 0.14, 0.03, 0.03, 0.4, 1.1, 0.36);
  } else if (o.item === 'ledger') {
    addBox(bag, C('#d8c79a'), 0.26, 0.2, 0.035, 0.42, 0.92, 0.28, { rz: 0.22 });
    addBox(bag, C('#6b4a2c'), 0.26, 0.03, 0.04, 0.42, 1.03, 0.285, { rz: 0.22 });
  } else if (o.item === 'pole') {
    // 挑担：肩上一根竹竿，两端挂筐
    addBeam(bag, C('#b08b4f'), [-0.72, 1.5, 0.12], [0.78, 1.44, 0.12], 0.035, { seg: 5 });
    for (const side of [-1, 1]) {
      addBeam(bag, C('#7a5a33'), [side * 0.66, 1.48, 0.12], [side * 0.66, 0.95, 0.12], 0.014, { seg: 4 });
      addCyl(bag, C('#c59a58'), 0.21, 0.15, 0.24, side * 0.66, 0.82, 0.12, { seg: 9 });
      addTorus(bag, C('#9c733d'), 0.21, 0.026, side * 0.66, 0.94, 0.12, { rx: Math.PI / 2, rseg: 4, tseg: 12 });
      addSphere(bag, C(side < 0 ? '#dfbd67' : '#bb8a4d'), 0.15, side * 0.66, 0.93, 0.12, { ws: 6, hs: 4, scale: [1, 0.45, 1] });
    }
  } else if (o.item === 'spear') {
    addBeam(bag, C('#7b5b36'), [0.43, 0.02, 0.16], [0.43, 1.95, 0.16], 0.03, { seg: 5 });
    addCone(bag, C('#b9b6a4'), 0.06, 0.28, 0.43, 2.08, 0.16, { seg: 5 });
    addBox(bag, C('#b0402c'), 0.07, 0.22, 0.015, 0.47, 1.82, 0.17, { rz: 0.25 });
  }

  return bag;
}

function makeEarPart(o) {
  const bag = new GeoBag();
  const hair = C(o.hair || '#3c2e26');
  const inner = C(o.skin || '#f1c9a2').lerp(C('#d8917f'), 0.45);
  for (const side of [-1, 1]) {
    const ear = new THREE.ConeGeometry(0.115, 0.26, 4, 1);
    bag.add(ear, hair, { position: [side * 0.185, 0.15, 0.0], rz: side * -0.32, rx: -0.12, ry: side * 0.4 });
    ear.dispose();
    const inn = new THREE.ConeGeometry(0.065, 0.16, 3, 1);
    bag.add(inn, inner, { position: [side * 0.178, 0.13, 0.045], rz: side * -0.32, rx: -0.12, ry: side * 0.4 });
    inn.dispose();
  }
  return bag.build(null, 'actor-ears').geometry;
}

function makeTailPart(o) {
  const bag = new GeoBag();
  const tailC = C(o.tail || o.hair || '#6b4a32');
  const tipC = C(o.tailTip || '#f1e2c2');
  // 从尾根向后上方卷起
  const pts = [
    [0, 0, 0], [0.02, 0.03, -0.16], [0.08, 0.18, -0.32], [0.17, 0.4, -0.42], [0.29, 0.6, -0.4], [0.38, 0.72, -0.28],
  ];
  for (let i = 0; i < pts.length; i++) {
    const t = i / (pts.length - 1);
    addSphere(bag, tailC.clone().lerp(tipC, Math.max(0, t - 0.55) * 1.6), 0.105 - t * 0.045, pts[i][0], pts[i][1], pts[i][2], { ws: 7, hs: 5 });
  }
  addSphere(bag, tipC, 0.09, 0.43, 0.78, -0.25, { ws: 7, hs: 5 });
  return bag.build(null, 'actor-tail').geometry;
}

// 把 12 个禾裔放到长明庄的各处。
// y 不传则按地形高度落位；院子里的人用显式 y（院子有台基）。
export const ACTOR_PLACEMENTS = [
  // —— 六位有名有姓的家人 ——
  { key: 'ma', name: '麦娘', x: -11.85, z: -4.96, y: 0.2, yaw: 0.56, look: 0.0, kind: 'ma' },
  { key: 'tuan', name: '穗团', x: -9.45, z: -4.55, y: 0.2, yaw: 0.2, kind: 'tuan', scale: 0.62 },
  { key: 'jie', name: '禾姜', x: -7.95, z: -10.22, y: 1.08, yaw: 0.12, kind: 'jie' },
  { key: 'jiu', name: '石磨', x: -10.45, z: 1.85, y: 0.03, yaw: -0.35, kind: 'jiu' },
  { key: 'gu', name: '谷生', x: 2.72, z: 5.12, yaw: -0.34, kind: 'gu' },
  { key: 'shu', name: '阿黍', x: -1.25, z: -3.42, yaw: -0.12, kind: 'shu' },
  // —— 村人 ——
  { key: 'v1', name: '粜行掌柜', x: 11.45, z: 1.22, y: 0.06, yaw: 0.05, kind: 'v1' },
  { key: 'v2', name: '赶集人', x: 10.3, z: 3.8, y: 0.06, yaw: -0.55, kind: 'v2' },
  { key: 'v3', name: '挑担人', x: 9.5, z: 4.95, y: 0.04, yaw: -1.18, kind: 'v3' },
  { key: 'v4', name: '田里人', x: -0.82, z: -2.55, yaw: 0.5, kind: 'v4' },
  { key: 'v5', name: '菜农', x: 2.36, z: 10.1, yaw: 0.25, kind: 'v5' },
  { key: 'v6', name: '守望骑', x: 12.62, z: -6.4, yaw: 0.15, kind: 'v6' },
  { key: 'v7', name: '望楼哨', x: 10.15, z: -9.35, y: 6.62, yaw: 0.25, kind: 'v7' },
];

// 每个 kind 的配色和物件
const LOOKS = {
  ma: { skin: '#efc8a2', hair: '#d7d3c6', top: '#a4693e', bottom: '#6b4b36', accent: '#d8b165', shawl: '#8f5b34', longRobe: true, silver: true, item: 'teapot', tail: '#c9c1b1', tailTip: '#f5eedd' },
  tuan: { skin: '#f5cea7', hair: '#3d2c22', top: '#c88c46', bottom: '#7c5a3c', accent: '#e3bd6e', ribbon: '#cf412c', item: 'doll', tail: '#8a5e3b', tailTip: '#f3e4c3' },
  jie: { skin: '#f2cba3', hair: '#3a2b24', top: '#3f6b62', bottom: '#334a59', accent: '#d9b25a', longRobe: true, longHair: true, item: 'jar', tail: '#5a4433', tailTip: '#e9d4ad' },
  jiu: { skin: '#e9bd93', hair: '#4b3c30', top: '#8c6444', bottom: '#4f4638', accent: '#cba45c', apron: '#6d4a31', beard: '#4a3a2e', bun: true, item: 'ledger', tail: '#6b4c34', tailTip: '#e8d3aa' },
  gu: { skin: '#f0c49a', hair: '#2f2822', top: '#a35638', bottom: '#4c4a3a', accent: '#d8bd80', apron: null, item: 'sickle', braid: true, tail: '#6a4630', tailTip: '#efdcb6' },
  shu: { skin: '#eec59d', hair: '#45352b', top: '#3d747c', bottom: '#39463f', accent: '#8fc0b6', scarf: '#58a2a4', item: 'ledger', tail: '#5a4a3d', tailTip: '#e8dfc6' },
  v1: { skin: '#f0c69d', hair: '#3b2e26', top: '#8b5a3f', bottom: '#403f37', accent: '#d5b16e', apron: '#5f7b6a', bun: true, item: 'ledger', tail: '#72533a', tailTip: '#eddcb8' },
  v2: { skin: '#f3cba4', hair: '#4a352a', top: '#7f8b55', bottom: '#5a4e3c', accent: '#d1a45e', kerchiefColor: '#c7a15a', hat: 'kerchief', item: 'basket', longRobe: true, tail: '#6f5239', tailTip: '#f0e0bd' },
  v3: { skin: '#edc096', hair: '#3c2c23', top: '#8b5f3c', bottom: '#4b4639', accent: '#caa15b', hat: 'straw', item: 'pole', tail: '#6f4c32', tailTip: '#ecd8ae' },
  v4: { skin: '#efc69e', hair: '#342b25', top: '#6e7d58', bottom: '#48493a', accent: '#c9a35c', hat: 'straw', item: 'hoe', tail: '#6a4d35', tailTip: '#ecd7af' },
  v5: { skin: '#f2caa1', hair: '#42322a', top: '#b2794a', bottom: '#55503f', accent: '#d9b16a', apron: '#7a6c43', item: 'basket', tail: '#74543a', tailTip: '#eedcb6' },
  v6: { skin: '#e8bb90', hair: '#302720', top: '#8f4b36', bottom: '#3c3b33', accent: '#c9a054', scarf: '#b04a32', apron: '#58433a', item: 'spear', tail: '#5e4431', tailTip: '#e9d6b2' },
  v7: { skin: '#e9bc90', hair: '#2f2620', top: '#7a4632', bottom: '#36362f', accent: '#c99f56', scarf: '#a8442f', hat: 'straw', item: 'spear', tail: '#5c4230', tailTip: '#e9d3ae' },
};

export function createActors({ root, matteMat }) {
  const group = new THREE.Group();
  group.name = 'actors';
  root.add(group);
  const actors = [];
  let idx = 0;
  for (const p of ACTOR_PLACEMENTS) {
    const o = LOOKS[p.kind] || LOOKS.v1;
    const scale = p.scale || (p.key === 'v7' ? 0.96 : 1) * (0.94 + (idx % 3) * 0.035);
    const bag = makeActorGeometry(o);
    const body = bag.build(matteMat, 'actor-' + p.key);
    body.castShadow = true; body.receiveShadow = false;
    const earGeo = makeEarPart(o);
    const ears = new THREE.Mesh(earGeo, matteMat);
    ears.position.set(0, 1.86, 0.02);
    ears.castShadow = false;
    const tailGeo = makeTailPart(o);
    const tail = new THREE.Mesh(tailGeo, matteMat);
    tail.position.set(0.02, 0.72, -0.24);
    tail.castShadow = true;
    const g = new THREE.Group();
    g.add(body, ears, tail);
    const terrainY = terrainHeight(p.x, p.z);
    const gy = p.y !== undefined ? p.y : terrainY;
    g.position.set(p.x, gy, p.z);
    g.rotation.y = p.yaw ?? 0;
    g.scale.setScalar(scale);
    g.name = 'actor-' + p.key;
    group.add(g);
    actors.push({
      key: p.key, name: p.name, group: g, body, ears, tail,
      baseY: gy, baseYaw: p.yaw ?? 0, scale,
      phase: idx * 1.37 + 0.4, earPhase: idx * 0.83 + 0.2, tailPhase: idx * 1.11,
      speed: 0.65 + (idx % 4) * 0.06,
      kind: p.kind,
    });
    idx++;
  }

  let reduced = false;
  function update(t, dt) {
    for (const a of actors) {
      if (reduced) {
        a.group.position.y = a.baseY;
        a.ears.rotation.z = 0;
        a.tail.rotation.y = 0;
        continue;
      }
      const ph = t * a.speed + a.phase;
      a.group.position.y = a.baseY + Math.sin(ph * 1.25) * 0.018;
      a.group.rotation.z = Math.sin(ph * 0.7) * 0.012;
      // 耳朵：先动，偶尔抖一下
      const earTwitch = Math.sin(t * 2.3 + a.earPhase) * 0.06 + Math.sin(t * 5.1 + a.earPhase * 2) * 0.02;
      a.ears.rotation.z = earTwitch;
      a.ears.rotation.x = Math.sin(t * 1.7 + a.earPhase) * 0.045;
      // 尾巴：慢悠悠摆
      a.tail.rotation.y = Math.sin(t * 1.25 + a.tailPhase) * 0.42;
      a.tail.rotation.x = Math.sin(t * 0.9 + a.tailPhase * 1.6) * 0.1;
    }
  }
  function setReduced(v) { reduced = !!v; }
  return { group, actors, update, setReduced, byKey: Object.fromEntries(actors.map((a) => [a.key, a])) };
}
