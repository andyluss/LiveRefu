// 绒裔与驮砂兽：低多边形小人，耳朵和尾巴会动。
import * as THREE from '../../../vendor/three.module.js';
import { GeoBag, TAU, box, cyl, cone, sphere, torus, ico } from './util.js';

const figureMat = new THREE.MeshStandardMaterial({
  vertexColors: true, flatShading: true, roughness: 0.86, metalness: 0.0,
});
const heartMat = new THREE.MeshBasicMaterial({ color: '#ffd081', toneMapped: false });

let tailMatCache = new Map();
function getTailMat(color) {
  if (!tailMatCache.has(color)) tailMatCache.set(color, new THREE.MeshStandardMaterial({ color, roughness: 0.92, flatShading: true }));
  return tailMatCache.get(color);
}

/**
 * 一名绒裔。身高约 2.25（scale=1时），有风耳、绒尾、胸前的灯火。
 * 返回 { group, tail, heart, phase, baseY, update(t) }。
 */
export function createCatfolk({
  accent = '#c96f55', robe = '#9d5b43', top = '#e7c89f', fur = '#d7a47d',
  hair = '#4d332b', innerEar = '#e8a58f', scale = 1, phase = 0,
  facing = 0, props = [], headwear = null,
}) {
  const group = new THREE.Group();
  const bag = new GeoBag();
  const FUR = fur, FUR_LIGHT = '#f2cfae', DARK = '#392821';

  // 脚
  sphere(bag, DARK, 0.13, -0.14, 0.08, 0.06, { scale: [1.0, 0.55, 1.5] });
  sphere(bag, DARK, 0.13, 0.14, 0.08, 0.06, { scale: [1.0, 0.55, 1.5] });
  // 长袍 / 裙摆
  cyl(bag, robe, 0.25, 0.46, 0.8, 0, 0.47, 0, { seg: 7 });
  cyl(bag, accent, 0.3, 0.47, 0.12, 0, 0.17, 0, { seg: 7 });
  // 上身
  cyl(bag, top, 0.21, 0.3, 0.6, 0, 1.08, 0, { seg: 7 });
  // 肩披 / 围巾
  cyl(bag, accent, 0.33, 0.43, 0.2, 0, 1.3, 0, { seg: 7 });
  // 手臂
  for (const s of [-1, 1]) {
    bag.add(new THREE.CylinderGeometry(0.06, 0.085, 0.58, 5), top, {
      position: [s * 0.34, 1.06, 0.03], rotation: [0.1, 0, s * -0.28],
    });
    sphere(bag, FUR, 0.085, s * 0.42, 0.76, 0.06, { scale: [0.9, 1.1, 0.9] });
  }
  // 头：毛、脸、口鼻
  sphere(bag, hair, 0.265, 0, 1.83, -0.055, { ws: 8, hs: 6, scale: [1.02, 0.98, 1.0] });
  sphere(bag, FUR, 0.235, 0, 1.73, 0.06, { ws: 8, hs: 6, scale: [1.0, 1.0, 0.96] });
  sphere(bag, FUR_LIGHT, 0.13, 0, 1.66, 0.215, { ws: 6, hs: 5, scale: [1.0, 0.72, 0.72] });
  // 眼睛与鼻尖
  sphere(bag, '#2e2020', 0.03, -0.092, 1.77, 0.255, { ws: 5, hs: 4 });
  sphere(bag, '#2e2020', 0.03, 0.092, 1.77, 0.255, { ws: 5, hs: 4 });
  sphere(bag, '#b96960', 0.035, 0, 1.68, 0.315, { ws: 5, hs: 4, scale: [1.2, 0.75, 0.7] });
  // 额前碎发
  sphere(bag, hair, 0.11, -0.1, 1.92, 0.16, { scale: [1.15, 0.65, 0.75] });
  sphere(bag, hair, 0.1, 0.1, 1.93, 0.15, { scale: [1.0, 0.6, 0.75] });
  // 风耳
  for (const s of [-1, 1]) {
    cone(bag, FUR, 0.135, 0.48, s * 0.19, 2.13, -0.015, { seg: 4, rz: s * -0.23, rx: -0.05, ry: s * 0.2 });
    cone(bag, innerEar, 0.078, 0.32, s * 0.19, 2.1, 0.025, { seg: 4, rz: s * -0.23, rx: -0.05, ry: s * 0.2 });
  }
  // 头饰
  if (headwear === 'band') {
    torus(bag, accent, 0.24, 0.035, 0, 1.92, 0.02, { rx: Math.PI / 2, rseg: 4, tseg: 12 });
  } else if (headwear === 'pin') {
    box(bag, '#e8bf76', 0.05, 0.34, 0.05, 0.23, 1.98, 0.0, { rz: -0.45 });
    sphere(bag, '#e8bf76', 0.065, 0.34, 2.12, 0.0);
  } else if (headwear === 'scarf') {
    cyl(bag, accent, 0.25, 0.27, 0.16, 0, 1.95, -0.02, { seg: 7 });
  }

  // 随身物
  if (props.includes('staff')) {
    cyl(bag, '#6b452d', 0.035, 0.045, 2.9, 0.49, 1.48, -0.06, { seg: 5, rz: 0.07 });
    cone(bag, '#ddd0b0', 0.1, 0.35, 0.59, 2.85, -0.06, { seg: 4, rz: 0.08 });
    // 旧痕布条
    box(bag, accent, 0.12, 0.36, 0.03, 0.48, 2.25, 0.0, { rz: 0.05 });
  }
  if (props.includes('book')) {
    box(bag, '#e6d3ae', 0.38, 0.1, 0.28, 0.35, 0.93, 0.2, { rz: -0.12, ry: 0.2 });
    box(bag, '#7a4a34', 0.4, 0.035, 0.3, 0.35, 0.87, 0.2, { rz: -0.12, ry: 0.2 });
  }
  if (props.includes('rake')) {
    cyl(bag, '#7a5234', 0.03, 0.035, 2.3, 0.5, 1.22, -0.05, { seg: 5, rz: 0.05 });
    box(bag, '#8e613e', 0.72, 0.08, 0.1, 0.55, 2.37, -0.05, { rz: 0.05 });
    for (let i = -2; i <= 2; i++) box(bag, '#8e613e', 0.05, 0.26, 0.05, 0.55 + i * 0.13, 2.22, -0.05, { rz: 0.05 });
  }
  if (props.includes('bell')) {
    cyl(bag, '#7a5234', 0.025, 0.03, 0.42, 0.42, 0.88, 0.15, { rz: -0.1 });
    sphere(bag, '#ecc575', 0.09, 0.46, 0.66, 0.15);
    sphere(bag, accent, 0.045, 0.46, 0.56, 0.15);
  }
  if (props.includes('bucket')) {
    cyl(bag, '#b8885c', 0.16, 0.12, 0.28, -0.48, 0.33, 0.08, { seg: 7 });
    torus(bag, '#6f4a30', 0.145, 0.02, -0.48, 0.46, 0.08, { rx: Math.PI / 2, rseg: 4, tseg: 10 });
  }
  if (props.includes('ledger')) {
    box(bag, '#b85e48', 0.34, 0.06, 0.44, -0.28, 0.93, 0.22, { rz: 0.12, ry: 0.1 });
    box(bag, '#ead6b0', 0.29, 0.05, 0.39, -0.28, 0.975, 0.22, { rz: 0.12, ry: 0.1 });
  }
  if (props.includes('sling')) {
    box(bag, '#d7b078', 0.12, 0.5, 0.16, 0.0, 1.17, -0.29, { rx: 0.15 });
  }

  const body = bag.build(figureMat);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // 绒尾（独立摆动）
  const tailGroup = new THREE.Group();
  tailGroup.position.set(0, 0.98, -0.24);
  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(-0.06, 0.08, -0.25),
    new THREE.Vector3(-0.17, 0.16, -0.5),
    new THREE.Vector3(-0.3, 0.33, -0.64),
    new THREE.Vector3(-0.4, 0.5, -0.66),
  ]);
  const tailGeo = new THREE.TubeGeometry(tailCurve, 11, 0.062, 5, false);
  const tail = new THREE.Mesh(tailGeo, getTailMat(fur));
  tail.castShadow = true;
  tailGroup.add(tail);
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.085, 6, 5), new THREE.MeshStandardMaterial({ color: '#f0d5b0', roughness: 0.9, flatShading: true }));
  tip.position.set(-0.4, 0.5, -0.66);
  tip.castShadow = true;
  tailGroup.add(tip);
  group.add(tailGroup);

  // 胸口的一点「心灯」
  const heart = new THREE.Mesh(new THREE.SphereGeometry(0.04, 6, 5), heartMat);
  heart.position.set(0, 1.34, 0.29);
  group.add(heart);

  group.scale.setScalar(scale);
  group.rotation.y = facing;

  return {
    group, tail: tailGroup, heart, phase, baseY: 0,
    update(t) {
      group.position.y = this.baseY + Math.sin(t * 0.85 + phase) * 0.022 * scale;
      tailGroup.rotation.y = Math.sin(t * 1.15 + phase) * 0.32;
      tailGroup.rotation.x = Math.sin(t * 0.62 + phase * 1.7) * 0.09;
      tailGroup.rotation.z = Math.sin(t * 0.9 + phase * 0.6) * 0.06;
      const k = 0.85 + 0.25 * (0.5 + 0.5 * Math.sin(t * 2.2 + phase));
      heart.scale.setScalar(k);
    },
  };
}

/** 驮砂兽：沙脊上驮着行囊的长颈小兽。 */
export function createPackBeast({ fur = '#c99c70', cloth = '#b85e47', scale = 1, phase = 0 } = {}) {
  const group = new THREE.Group();
  const bag = new GeoBag();
  const DARK = '#5c4230';
  // 身子
  sphere(bag, fur, 0.58, 0, 1.05, 0, { ws: 8, hs: 6, scale: [1.65, 0.9, 0.78] });
  // 四条腿
  for (const x of [-0.66, 0.62]) for (const z of [-0.29, 0.29]) {
    cyl(bag, fur, 0.095, 0.07, 0.72, x, 0.42, z, { seg: 5 });
    box(bag, DARK, 0.18, 0.1, 0.22, x + 0.02, 0.07, z + 0.04);
  }
  // 长颈与头
  bag.add(new THREE.CylinderGeometry(0.16, 0.23, 0.82, 6), fur, { position: [1.0, 1.48, 0], rotation: [0, 0, -0.55] });
  sphere(bag, fur, 0.29, 1.38, 1.84, 0, { ws: 7, hs: 5, scale: [1.15, 0.88, 0.86] });
  sphere(bag, '#e8c8a5', 0.16, 1.61, 1.78, 0.03, { scale: [1.15, 0.75, 0.8] });
  // 耳 / 角
  cone(bag, fur, 0.09, 0.28, 1.27, 2.08, -0.16, { seg: 4, rz: 0.28 });
  cone(bag, fur, 0.09, 0.28, 1.27, 2.08, 0.16, { seg: 4, rz: 0.28 });
  // 眼睛
  sphere(bag, '#2d2120', 0.032, 1.53, 1.9, 0.235, { ws: 5, hs: 4 });
  sphere(bag, '#2d2120', 0.032, 1.53, 1.9, -0.235, { ws: 5, hs: 4 });
  // 驮包
  box(bag, '#8d6040', 0.66, 0.55, 0.3, -0.08, 1.5, 0.46, { ry: 0.03 });
  box(bag, '#d6b382', 0.58, 0.42, 0.26, -0.08, 1.52, -0.46, { ry: -0.03 });
  sphere(bag, cloth, 0.36, -0.52, 1.64, 0.0, { ws: 7, hs: 5, scale: [0.6, 0.56, 1.42] });
  box(bag, cloth, 0.82, 0.06, 0.86, 0.02, 1.35, 0, { ry: 0.02 });
  // 尾巴
  bag.add(new THREE.CylinderGeometry(0.045, 0.07, 0.62, 5), fur, { position: [-1.0, 1.05, 0.02], rotation: [0, 0, 0.95] });
  sphere(bag, '#f0d5b0', 0.09, -1.3, 1.23, 0.02);
  const body = bag.build(figureMat);
  body.castShadow = true; body.receiveShadow = true;
  group.add(body);
  group.scale.setScalar(scale);
  group.userData.phase = phase;
  return { group, phase, baseY: 0, update(t) { group.position.y = this.baseY + Math.sin(t * 0.9 + phase) * 0.018; group.rotation.z = Math.sin(t * 0.55 + phase) * 0.012; } };
}

export function disposeFigureAssets() {
  figureMat.dispose(); heartMat.dispose();
  for (const m of tailMatCache.values()) m.dispose();
  tailMatCache = new Map();
}
