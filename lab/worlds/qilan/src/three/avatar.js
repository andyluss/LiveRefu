// 《栖澜 · 万卷潮》人物模型：听卷人阿澄与岛上的猫耳听风裔。
// 纯程序化低多边形角色：听风耳、潮尾、围巾/挎包、走路摆臂、呼吸与尾巴摆动。
// 由 worldArt 放置 NPC，由 worldStage 驱动玩家；不需要外部模型/贴图。

import * as THREE from '../../vendor/three.module.js';

const TAU = Math.PI * 2;

export const PALETTES = {
  cheng: {
    name: '阿澄', hair: '#1f6668', hairLight: '#58b8ae', skin: '#ffe1c7', earInner: '#ffc6b8',
    outfit: '#f7fbf1', outfit2: '#2d989d', accent: '#ffb17d', boots: '#6c4a3b', satchel: '#c58b55',
  },
  tang: {
    name: '阿棠', hair: '#b75c43', hairLight: '#f3a27d', skin: '#ffe3ca', earInner: '#ffc4b5',
    outfit: '#fff3de', outfit2: '#e77f67', accent: '#ffd06a', boots: '#7b513d', satchel: '#d5a15e',
  },
  li: {
    name: '阿栎', hair: '#5e6b3e', hairLight: '#a7b774', skin: '#f7d7b9', earInner: '#ffc7b0',
    outfit: '#f2f8e7', outfit2: '#5b9c72', accent: '#b6d978', boots: '#5a4735', satchel: '#9a7a4d',
  },
  man: {
    name: '小满', hair: '#33486e', hairLight: '#829dc9', skin: '#ffe5cf', earInner: '#ffc7b8',
    outfit: '#f3f8ff', outfit2: '#4c78ac', accent: '#ffd275', boots: '#4f4a60', satchel: '#c89463',
  },
  libo: {
    name: '栗伯', hair: '#8b887d', hairLight: '#c8c3b0', skin: '#f2d2b8', earInner: '#e7b3a0',
    outfit: '#f5edda', outfit2: '#a9855f', accent: '#d8a657', boots: '#5d4737', satchel: '#ad7d4e',
  },
  wenyan: {
    name: '闻砚', hair: '#28484e', hairLight: '#5d8e91', skin: '#f2d5be', earInner: '#e9b9aa',
    outfit: '#eef6f1', outfit2: '#336f7c', accent: '#d9aa59', boots: '#4e4a43', satchel: '#8a7855',
  },
  aguo: {
    name: '阿锅', hair: '#b9893d', hairLight: '#f0c877', skin: '#f3cfa9', earInner: '#f0b5a0',
    outfit: '#fbf0d6', outfit2: '#c66f4e', accent: '#f5c95a', boots: '#6a4938', satchel: '#b78b5a',
  },
};

let shadowTex = null;
function getShadowTexture() {
  if (shadowTex) return shadowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 4, 64, 64, 62);
  grd.addColorStop(0, 'rgba(10,50,45,0.52)');
  grd.addColorStop(0.55, 'rgba(10,50,45,0.24)');
  grd.addColorStop(1, 'rgba(10,50,45,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  shadowTex = new THREE.CanvasTexture(c);
  shadowTex.colorSpace = THREE.SRGBColorSpace;
  return shadowTex;
}

function std(color, opts = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.72, metalness: 0.02, ...opts });
}

function mesh(geo, mat, x = 0, y = 0, z = 0, cast = false) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = cast;
  m.receiveShadow = true;
  return m;
}

/**
 * 创建一位听风裔。
 * @param {{palette?: object, scale?: number, npc?: boolean}} opts
 * @returns {{group: THREE.Group, update: Function, parts: object}}
 */
export function createAvatar({ palette = PALETTES.cheng, scale = 1, npc = false, name = '' } = {}) {
  const P = palette;
  const root = new THREE.Group();
  root.name = `avatar-${name || P.name || 'cheng'}`;
  root.scale.setScalar(scale);

  const mHair = std(P.hair, { roughness: 0.62 });
  const mHairLight = std(P.hairLight, { roughness: 0.65 });
  const mSkin = std(P.skin, { roughness: 0.78 });
  const mOutfit = std(P.outfit, { roughness: 0.8 });
  const mOutfit2 = std(P.outfit2, { roughness: 0.7 });
  const mAccent = std(P.accent, { roughness: 0.62, emissive: new THREE.Color(P.accent).multiplyScalar(0.08) });
  const mBoots = std(P.boots, { roughness: 0.6 });
  const mDark = std('#213836', { roughness: 0.5 });
  const mPink = std(P.earInner, { roughness: 0.8 });
  const mBlush = new THREE.MeshBasicMaterial({ color: '#ff9f93', transparent: true, opacity: 0.42, depthWrite: false });
  const mWhite = new THREE.MeshBasicMaterial({ color: '#ffffff' });

  const body = new THREE.Group();
  root.add(body);

  // 脚下的柔和接触影（不依赖 shadowMap，软件渲染时也稳住）
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.35, 1.25),
    new THREE.MeshBasicMaterial({ map: getShadowTexture(), transparent: true, opacity: 0.72, depthWrite: false, toneMapped: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  shadow.renderOrder = 2;
  root.add(shadow);

  // ── 腿与靴子 ──────────────────────────────────────────────────────────────
  const legs = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(0.125 * side, 0.7, 0);
    body.add(pivot);
    const leg = mesh(new THREE.CapsuleGeometry(0.075, 0.38, 4, 8), mSkin, 0, -0.27, 0, true);
    pivot.add(leg);
    const sock = mesh(new THREE.CylinderGeometry(0.086, 0.09, 0.14, 8), mOutfit, 0, -0.46, 0);
    pivot.add(sock);
    const boot = mesh(new THREE.CapsuleGeometry(0.105, 0.11, 4, 10), mBoots, 0, -0.57, 0.04, true);
    boot.scale.set(1, 0.86, 1.4);
    pivot.add(boot);
    const cuff = mesh(new THREE.TorusGeometry(0.101, 0.022, 6, 12), mAccent, 0, -0.495, 0);
    cuff.rotation.x = Math.PI / 2;
    pivot.add(cuff);
    legs.push(pivot);
  }

  // ── 身体 ──────────────────────────────────────────────────────────────────
  const torso = mesh(new THREE.CylinderGeometry(0.205, 0.285, 0.56, 12), mOutfit, 0, 1.03, 0, true);
  body.add(torso);
  const skirt = mesh(new THREE.CylinderGeometry(0.285, 0.39, 0.3, 12, 1, true), mOutfit2, 0, 0.78, 0, true);
  skirt.material = std(P.outfit2, { roughness: 0.72, side: THREE.DoubleSide });
  body.add(skirt);
  const hem = mesh(new THREE.TorusGeometry(0.375, 0.025, 6, 20), mAccent, 0, 0.635, 0);
  hem.rotation.x = Math.PI / 2;
  body.add(hem);
  const belt = mesh(new THREE.TorusGeometry(0.252, 0.032, 6, 16), mAccent, 0, 0.86, 0);
  belt.rotation.x = Math.PI / 2;
  body.add(belt);
  // 斜挎的小册子与听卷铜环
  const satchel = mesh(new THREE.BoxGeometry(0.26, 0.3, 0.13), std(P.satchel, { roughness: 0.82 }), 0.3, 0.8, 0.06, true);
  satchel.rotation.z = -0.12;
  satchel.rotation.y = 0.28;
  body.add(satchel);
  const flap = mesh(new THREE.BoxGeometry(0.27, 0.13, 0.145), std(P.accent, { roughness: 0.7 }), 0.3, 0.915, 0.06);
  flap.rotation.z = -0.12;
  flap.rotation.y = 0.28;
  body.add(flap);
  const strap = mesh(new THREE.TorusGeometry(0.32, 0.02, 6, 22, Math.PI * 0.95), std(P.satchel, { roughness: 0.8 }), 0.05, 1.05, 0.02);
  strap.rotation.set(0.2, 0.15, 0.48);
  body.add(strap);
  // 领巾
  const scarf = mesh(new THREE.TorusGeometry(0.18, 0.052, 8, 16), mAccent, 0, 1.35, 0.02);
  scarf.rotation.x = Math.PI / 2;
  body.add(scarf);
  const scarfTail = mesh(new THREE.CapsuleGeometry(0.045, 0.22, 4, 8), mAccent, 0.16, 1.23, -0.14);
  scarfTail.rotation.set(0.25, 0, 0.5);
  body.add(scarfTail);

  // ── 手臂 ──────────────────────────────────────────────────────────────────
  const arms = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(0.3 * side, 1.27, 0);
    pivot.rotation.z = 0.16 * side;
    body.add(pivot);
    const sleeve = mesh(new THREE.CapsuleGeometry(0.078, 0.28, 4, 8), mOutfit, 0, -0.17, 0, true);
    pivot.add(sleeve);
    const cuff = mesh(new THREE.TorusGeometry(0.078, 0.022, 6, 10), mAccent, 0, -0.31, 0);
    cuff.rotation.x = Math.PI / 2;
    pivot.add(cuff);
    const forearm = mesh(new THREE.CapsuleGeometry(0.062, 0.18, 4, 8), mSkin, 0, -0.42, 0.01, true);
    pivot.add(forearm);
    const hand = mesh(new THREE.SphereGeometry(0.085, 10, 8), mSkin, 0, -0.585, 0.025);
    pivot.add(hand);
    arms.push(pivot);
  }
  // 听卷铜环：挂在胸前的小铜环
  if (!npc) {
    const ring = mesh(new THREE.TorusGeometry(0.062, 0.014, 8, 20), std('#e7bd67', { metalness: 0.65, roughness: 0.28 }), 0, 1.23, 0.215);
    body.add(ring);
    const ringCord = mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.17, 5), std('#6a5442'), 0, 1.33, 0.2);
    ringCord.rotation.x = 0.3;
    body.add(ringCord);
  }

  // ── 头 ────────────────────────────────────────────────────────────────────
  const head = new THREE.Group();
  head.position.set(0, 1.64, 0.02);
  body.add(head);

  const skull = mesh(new THREE.SphereGeometry(0.33, 20, 16), mSkin, 0, 0, 0, true);
  skull.scale.set(1.0, 0.98, 0.94);
  head.add(skull);

  // 头发：后脑勺 + 顶盖 + 刘海 + 鬓发
  const hairBack = mesh(new THREE.SphereGeometry(0.36, 18, 14), mHair, 0, 0.045, -0.075, true);
  hairBack.scale.set(1.03, 0.98, 0.95);
  head.add(hairBack);
  const hairCap = mesh(new THREE.SphereGeometry(0.345, 18, 12, 0, TAU, 0, Math.PI * 0.56), mHair, 0, 0.085, 0.005, true);
  hairCap.rotation.x = -0.05;
  head.add(hairCap);
  // 刘海
  const bangGeo = new THREE.SphereGeometry(0.12, 10, 8);
  const bangs = [
    [-0.19, 0.17, 0.24, 0.95, 1.15, 0.6],
    [-0.04, 0.21, 0.285, 1.05, 1.25, 0.62],
    [0.13, 0.2, 0.275, 0.95, 1.12, 0.58],
    [0.25, 0.14, 0.21, 0.72, 1.05, 0.55],
  ];
  for (const [x, y, z, sx, sy, sz] of bangs) {
    const b = mesh(bangGeo, mHair, x, y, z);
    b.scale.set(sx, sy, sz);
    b.rotation.z = -x * 0.9;
    head.add(b);
  }
  // 鬓发
  for (const side of [-1, 1]) {
    const lock = mesh(new THREE.CapsuleGeometry(0.06, 0.23, 4, 8), mHair, 0.3 * side, -0.05, 0.06);
    lock.rotation.z = 0.16 * side;
    head.add(lock);
    const lockTip = mesh(new THREE.SphereGeometry(0.075, 8, 8), mHairLight, 0.33 * side, -0.21, 0.07);
    head.add(lockTip);
  }
  // 耳朵（听风耳）：可转动的三角耳
  const ears = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(0.2 * side, 0.24, 0.0);
    pivot.rotation.z = -0.32 * side;
    pivot.rotation.x = -0.12;
    head.add(pivot);
    const outer = mesh(new THREE.ConeGeometry(0.135, 0.33, 4), mHair, 0, 0.14, 0, true);
    outer.rotation.y = Math.PI / 4;
    pivot.add(outer);
    const inner = mesh(new THREE.ConeGeometry(0.078, 0.21, 4), mPink, 0, 0.115, 0.055);
    inner.rotation.y = Math.PI / 4;
    inner.scale.z = 0.45;
    pivot.add(inner);
    const tuft = mesh(new THREE.SphereGeometry(0.065, 8, 6), mHairLight, 0, 0.28, 0);
    pivot.add(tuft);
    ears.push(pivot);
  }
  // 耳尖（狸花/重点色的小色块，由 palette 决定）
  // 呆毛
  const ahoge = mesh(new THREE.ConeGeometry(0.045, 0.2, 5), mHairLight, -0.04, 0.42, -0.02);
  ahoge.rotation.z = 0.25;
  head.add(ahoge);

  // 脸：眼睛、腮红、小嘴、鼻尖
  const eyes = [];
  for (const side of [-1, 1]) {
    const eye = mesh(new THREE.SphereGeometry(0.045, 10, 8), mDark, 0.125 * side, 0.005, 0.297);
    eye.scale.set(0.82, 1.24, 0.5);
    head.add(eye);
    const glint = mesh(new THREE.SphereGeometry(0.015, 6, 5), mWhite, 0.11 * side, 0.035, 0.33);
    head.add(glint);
    eyes.push(eye);
    const blush = mesh(new THREE.SphereGeometry(0.055, 8, 6), mBlush, 0.205 * side, -0.07, 0.265);
    blush.scale.set(1.2, 0.64, 0.25);
    blush.renderOrder = 3;
    head.add(blush);
  }
  const nose = mesh(new THREE.SphereGeometry(0.023, 8, 6), std('#e18f83', { roughness: 0.8 }), 0, -0.05, 0.325);
  nose.scale.set(1, 0.7, 0.6);
  head.add(nose);
  // 小小的「w」嘴：两段短弧
  for (const side of [-1, 1]) {
    const mouth = mesh(new THREE.TorusGeometry(0.038, 0.0065, 5, 10, Math.PI * 0.82), std('#7a4a45'), 0.033 * side, -0.108, 0.315);
    mouth.rotation.z = side > 0 ? -0.15 : Math.PI + 0.15;
    mouth.rotation.x = 0.15;
    head.add(mouth);
  }
  // 猫须（细线）
  const whiskerMat = new THREE.LineBasicMaterial({ color: '#84675e', transparent: true, opacity: 0.55 });
  for (const side of [-1, 1]) {
    for (const k of [0, 1]) {
      const pts = [new THREE.Vector3(0.2 * side, -0.055 - k * 0.03, 0.29), new THREE.Vector3(0.38 * side, -0.025 - k * 0.065, 0.265)];
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), whiskerMat);
      head.add(line);
    }
  }

  // ── 尾巴 ──────────────────────────────────────────────────────────────────
  const tailRoot = new THREE.Group();
  tailRoot.position.set(0, 0.86, -0.2);
  body.add(tailRoot);
  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.02, 0.05, -0.24),
    new THREE.Vector3(0.08, 0.27, -0.46),
    new THREE.Vector3(0.2, 0.5, -0.5),
    new THREE.Vector3(0.34, 0.61, -0.36),
    new THREE.Vector3(0.39, 0.68, -0.2),
  ]);
  const tail = mesh(new THREE.TubeGeometry(tailCurve, 24, 0.062, 7), mHair, 0, 0, 0, true);
  tailRoot.add(tail);
  const tailTip = mesh(new THREE.SphereGeometry(0.105, 10, 8), mHairLight, 0.39, 0.68, -0.2, true);
  tailTip.scale.set(1.0, 1.05, 1.15);
  tailRoot.add(tailTip);
  // 尾巴上一圈浅色环
  for (let i = 0; i < 3; i++) {
    const t = 0.35 + i * 0.16;
    const p = tailCurve.getPointAt(t);
    const band = mesh(new THREE.TorusGeometry(0.066, 0.017, 5, 10), mHairLight, p.x, p.y, p.z);
    band.rotation.x = Math.PI / 2;
    tailRoot.add(band);
  }

  // ── 状态数据 ──────────────────────────────────────────────────────────────
  const state = { blink: 0, blinkAt: 1.5 + Math.random() * 2.2, phase: Math.random() * TAU, speed: 0, idleT: Math.random() * 10 };
  root.userData.avatar = { update, parts: { head, tailRoot, ears, arms, legs, body } };

  function update(dt, motion = {}) {
    dt = Math.min(0.06, Math.max(0, dt));
    state.idleT += dt;
    const moving = !!motion.moving;
    const speed = motion.speed ?? (moving ? 1 : 0);
    state.speed += (speed - state.speed) * Math.min(1, dt * 8);
    const strideSpeed = 8.6;
    state.phase += dt * (moving ? strideSpeed : 1.1);
    const swing = Math.sin(state.phase) * 0.62 * state.speed;
    legs[0].rotation.x = swing;
    legs[1].rotation.x = -swing;
    arms[0].rotation.x = -swing * 0.78;
    arms[1].rotation.x = swing * 0.78;
    arms[0].rotation.z = 0.16 + Math.sin(state.idleT * 1.6) * 0.025;
    arms[1].rotation.z = -0.16 - Math.sin(state.idleT * 1.6) * 0.025;
    const bob = Math.abs(Math.sin(state.phase)) * 0.04 * state.speed + Math.sin(state.idleT * 2.0) * 0.007;
    body.position.y = bob;
    body.rotation.x = -0.02 - state.speed * 0.055;
    head.rotation.z = Math.sin(state.idleT * 1.3) * 0.025 + Math.sin(state.phase * 0.5) * 0.025 * state.speed;
    head.rotation.y = (motion.lookYaw || 0) * 0.25;
    tailRoot.rotation.y = Math.sin(state.idleT * 1.7 + 0.5) * 0.33 + Math.sin(state.phase * 0.5) * 0.12 * state.speed;
    tailRoot.rotation.x = Math.sin(state.idleT * 1.2) * 0.08 - state.speed * 0.1;
    // 耳朵轻转与偶尔抖动
    const earWave = Math.sin(state.idleT * 1.1 + 0.7) * 0.045;
    ears[0].rotation.z = 0.32 + earWave;
    ears[1].rotation.z = -0.32 - earWave;
    if (state.idleT > state.blinkAt) {
      state.blink = 0.12;
      state.blinkAt = state.idleT + 2.2 + Math.random() * 2.8;
    }
    if (state.blink > 0) {
      state.blink = Math.max(0, state.blink - dt);
      const k = Math.sin((state.blink / 0.12) * Math.PI) * 0.88;
      for (const e of eyes) e.scale.y = 1.24 * (1 - k);
    } else {
      for (const e of eyes) e.scale.y = 1.24;
    }
    shadow.material.opacity = 0.72 - bob * 1.2;
    root.userData.avatar.moving = moving;
  }

  return { group: root, update, parts: { head, tailRoot, ears, arms, legs, body }, palette: P };
}

export function createNpc(id, opts = {}) {
  const palette = PALETTES[id] || PALETTES.tang;
  return createAvatar({ palette, npc: true, scale: 0.94, name: id, ...opts });
}

export default createAvatar;
