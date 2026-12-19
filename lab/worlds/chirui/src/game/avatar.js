// 赤蕤 · 野潮 —— 跑潮人「阿蹊」的程序化低多边形角色与动作
import * as THREE from '../../vendor/three.module.js';

const C = {
  skin: 0xf1b08a,
  skinShade: 0xd88f72,
  hair: 0x3a1f3b,
  hairHi: 0x79365c,
  jacket: 0x175b58,
  jacketHi: 0x2c8378,
  jacketDark: 0x0e3b3e,
  shirt: 0xf0dcc4,
  pants: 0x2a2638,
  boot: 0x2b1d2c,
  bootHi: 0x6a3c48,
  scarf: 0xff5f4e,
  scarfDark: 0xd9443d,
  gold: 0xffc56e,
  bag: 0x7e4d3d,
  bagDark: 0x502f2c,
  letter: 0xf7e6ce,
  eye: 0x1a1222,
  iris: 0xffc56e,
  innerEar: 0xd7778b,
  leaf: 0xd75470,
  leafDark: 0x8f315e,
};

function flatMat(color, extra = {}) {
  return new THREE.MeshStandardMaterial({
    color, roughness: 0.88, metalness: 0.0, flatShading: true, ...extra,
  });
}
function add(parent, geo, mat, pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1], cast = true) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(...pos);
  m.rotation.set(...rot);
  m.scale.set(...scale);
  m.castShadow = cast;
  m.receiveShadow = false;
  parent.add(m);
  return m;
}

class ScarfRibbon {
  constructor() {
    this.segs = 9;
    this.width0 = 0.15;
    this.width1 = 0.07;
    this.geo = new THREE.BufferGeometry();
    this.positions = new Float32Array((this.segs + 1) * 2 * 3);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    const idx = [];
    for (let i = 0; i < this.segs; i++) {
      const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
      idx.push(a, b, c, b, d, c);
    }
    this.geo.setIndex(idx);
    this.mat = new THREE.MeshBasicMaterial({ color: C.scarf, side: THREE.DoubleSide });
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
  }
  update(t, speed, gliding, swinging) {
    const p = this.positions;
    const len = gliding ? 1.35 : swinging ? 1.0 : 0.82 + Math.min(0.4, speed * 0.035);
    for (let i = 0; i <= this.segs; i++) {
      const k = i / this.segs;
      const wave = Math.sin(t * (6 + speed * 0.35) - k * 4.2) * (0.045 + 0.03 * k);
      const wave2 = Math.cos(t * 4.6 - k * 3.4) * 0.03;
      const x = -0.11 + 0.07 * k + wave * k;
      const y = 1.43 - k * 0.26 + Math.sin(t * 5.3 - k * 5) * 0.055 * k + (gliding ? 0.22 * k : 0);
      const z = 0.08 + len * k + wave2 * k;
      const w = this.width0 + (this.width1 - this.width0) * k;
      p[i * 6 + 0] = x - w * 0.5; p[i * 6 + 1] = y; p[i * 6 + 2] = z;
      p[i * 6 + 3] = x + w * 0.5; p[i * 6 + 4] = y - 0.02; p[i * 6 + 5] = z;
    }
    this.geo.attributes.position.needsUpdate = true;
  }
}

export class Avatar {
  constructor(scene) {
    this.scene = scene;
    this.root = new THREE.Group();
    this.root.name = 'axi';
    this.rig = new THREE.Group();
    this.root.add(this.rig);
    scene.add(this.root);
    this.materials = {};
    this.build();
    this.time = 0;
    this.runPhase = 0;
    this.flipTime = 0;
    this.flipDur = 0.42;
    this.prevGround = true;
    this.landTime = 0;
    this.wingShow = 0;
    this.trail = [];
    this.buildScarf();
  }

  build() {
    const M = this.materials;
    M.skin = flatMat(C.skin);
    M.skinShade = flatMat(C.skinShade);
    M.hair = flatMat(C.hair);
    M.hairHi = flatMat(C.hairHi);
    M.jacket = flatMat(C.jacket);
    M.jacketHi = flatMat(C.jacketHi);
    M.jacketDark = flatMat(C.jacketDark);
    M.shirt = flatMat(C.shirt);
    M.pants = flatMat(C.pants);
    M.boot = flatMat(C.boot);
    M.bootHi = flatMat(C.bootHi);
    M.gold = flatMat(C.gold, { emissive: 0x6b3d16, emissiveIntensity: 0.35 });
    M.bag = flatMat(C.bag);
    M.bagDark = flatMat(C.bagDark);
    M.letter = flatMat(C.letter);
    M.eye = flatMat(C.eye);
    M.iris = flatMat(C.iris, { emissive: 0x8a5517, emissiveIntensity: 0.6 });
    M.innerEar = flatMat(C.innerEar);
    M.leaf = flatMat(C.leaf, { side: THREE.DoubleSide });
    M.leafDark = flatMat(C.leafDark, { side: THREE.DoubleSide });
    M.scarf = flatMat(C.scarf, { emissive: 0x5a1710, emissiveIntensity: 0.35 });

    const R = this.rig;

    // —— 腿 ——
    const legGeo = new THREE.BoxGeometry(0.17, 0.4, 0.18);
    const shinGeo = new THREE.BoxGeometry(0.145, 0.36, 0.155);
    const bootGeo = new THREE.BoxGeometry(0.19, 0.17, 0.32);
    this.legs = [];
    for (const side of [-1, 1]) {
      const hip = new THREE.Group();
      hip.position.set(side * 0.125, 0.84, 0.01);
      add(hip, legGeo, M.pants, [0, -0.19, 0], [0.02, 0, 0]);
      // 绑腿布条
      add(hip, new THREE.BoxGeometry(0.19, 0.07, 0.2), M.scarfDark, [0, -0.06, 0], [0, 0, 0]);
      const knee = new THREE.Group();
      knee.position.set(0, -0.39, 0);
      add(knee, shinGeo, M.pants, [0, -0.17, 0]);
      add(knee, new THREE.BoxGeometry(0.16, 0.1, 0.17), M.gold, [0, -0.08, 0]);
      add(knee, bootGeo, M.boot, [0, -0.34, -0.055], [0.04, 0, 0]);
      add(knee, new THREE.BoxGeometry(0.2, 0.07, 0.27), M.bootHi, [0, -0.4, -0.075]);
      hip.add(knee);
      R.add(hip);
      this.legs.push({ hip, knee, side });
    }

    // —— 躯干 ——
    const torso = new THREE.Group();
    torso.position.set(0, 0.86, 0);
    R.add(torso);
    this.torso = torso;
    add(torso, new THREE.BoxGeometry(0.42, 0.46, 0.27), M.shirt, [0, 0.22, 0], [0, 0, 0]);
    add(torso, new THREE.BoxGeometry(0.46, 0.33, 0.31), M.jacket, [0, 0.29, 0.015]);
    // 斜襟与短披肩
    add(torso, new THREE.BoxGeometry(0.3, 0.07, 0.33), M.jacketHi, [0.05, 0.43, 0.015], [0, 0, -0.14]);
    add(torso, new THREE.BoxGeometry(0.09, 0.35, 0.33), M.jacketHi, [-0.18, 0.27, 0.02], [0, 0, 0.12]);
    add(torso, new THREE.BoxGeometry(0.085, 0.26, 0.32), M.jacketDark, [0.2, 0.22, 0.015], [0, 0, 0.04]);
    add(torso, new THREE.BoxGeometry(0.385, 0.075, 0.3), M.jacketDark, [0, 0.04, 0]);
    // 邮差腰带
    add(torso, new THREE.BoxGeometry(0.44, 0.08, 0.32), M.bagDark, [0, 0.37, 0.015]);
    add(torso, new THREE.BoxGeometry(0.09, 0.09, 0.07), M.gold, [0.04, 0.37, -0.15]);
    // 邮囊（右后胯）
    const bag = new THREE.Group();
    bag.position.set(0.27, 0.18, 0.14);
    bag.rotation.z = -0.12;
    add(bag, new THREE.BoxGeometry(0.25, 0.3, 0.12), M.bag, [0, 0, 0]);
    add(bag, new THREE.BoxGeometry(0.27, 0.11, 0.13), M.bagDark, [0, 0.12, 0]);
    add(bag, new THREE.BoxGeometry(0.055, 0.06, 0.13), M.gold, [0, 0.05, -0.005]);
    add(bag, new THREE.BoxGeometry(0.17, 0.09, 0.012), M.letter, [0.02, 0.0, 0.068], [0, 0, -0.1]);
    add(bag, new THREE.BoxGeometry(0.055, 0.055, 0.014), M.scarfDark, [-0.02, 0.02, 0.076]);
    torso.add(bag);
    // 胸前的信笺与斜挎带
    add(torso, new THREE.BoxGeometry(0.07, 0.48, 0.04), M.bagDark, [0.14, 0.28, -0.15], [0, 0, -0.62]);
    add(torso, new THREE.BoxGeometry(0.07, 0.48, 0.04), M.bagDark, [0.14, 0.28, 0.16], [0, 0, -0.62]);
    add(torso, new THREE.BoxGeometry(0.18, 0.13, 0.03), M.letter, [-0.04, 0.25, -0.155], [0, 0, 0.07]);
    add(torso, new THREE.BoxGeometry(0.03, 0.08, 0.035), M.scarfDark, [-0.04, 0.25, -0.162], [0, 0, 0.07]);

    // —— 手臂 ——
    this.arms = [];
    for (const side of [-1, 1]) {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * 0.27, 0.47, 0.0);
      add(shoulder, new THREE.BoxGeometry(0.155, 0.3, 0.155), M.jacket, [0, -0.14, 0]);
      add(shoulder, new THREE.BoxGeometry(0.16, 0.07, 0.18), M.jacketHi, [0, 0.01, 0]);
      const elbow = new THREE.Group();
      elbow.position.set(0, -0.29, 0);
      add(elbow, new THREE.BoxGeometry(0.12, 0.25, 0.13), M.skin, [0, -0.12, 0]);
      add(elbow, new THREE.BoxGeometry(0.145, 0.12, 0.15), M.bootHi, [0, -0.2, 0]);
      add(elbow, new THREE.BoxGeometry(0.1, 0.08, 0.14), M.boot, [0, -0.28, -0.02]);
      // 腕带
      add(elbow, new THREE.BoxGeometry(0.135, 0.04, 0.15), M.gold, [0, -0.23, 0]);
      shoulder.add(elbow);
      torso.add(shoulder);
      this.arms.push({ shoulder, elbow, side });
    }

    // —— 头 ——
    const head = new THREE.Group();
    head.position.set(0, 0.57, 0.0);
    torso.add(head);
    this.head = head;
    const skull = add(head, new THREE.IcosahedronGeometry(0.235, 1), M.skin, [0, 0.16, 0], [0, 0, 0], [1, 0.96, 0.94]);
    // 头发：后脑、刘海与侧发
    add(head, new THREE.IcosahedronGeometry(0.25, 1), M.hair, [0, 0.21, 0.055], [0, 0, 0], [1.02, 0.95, 0.96]);
    add(head, new THREE.IcosahedronGeometry(0.19, 1), M.hair, [0, 0.335, 0.02], [0, 0, 0], [1.05, 0.6, 1.0]);
    add(head, new THREE.BoxGeometry(0.26, 0.11, 0.11), M.hair, [0, 0.275, -0.185], [-0.26, 0, 0]);
    add(head, new THREE.BoxGeometry(0.1, 0.24, 0.1), M.hairHi, [-0.21, 0.18, -0.07], [0.1, 0.15, 0.2]);
    add(head, new THREE.BoxGeometry(0.1, 0.26, 0.1), M.hairHi, [0.215, 0.17, -0.06], [0.1, -0.15, -0.2]);
    // 脸（正面朝 -Z）
    for (const side of [-1, 1]) {
      add(head, new THREE.SphereGeometry(0.044, 8, 6), M.eye, [side * 0.083, 0.17, -0.195], [0, 0, 0], [1, 1.25, 0.5]);
      add(head, new THREE.SphereGeometry(0.026, 8, 6), M.iris, [side * 0.083, 0.166, -0.215], [0, 0, 0], [0.7, 1.2, 0.5]);
      add(head, new THREE.SphereGeometry(0.012, 6, 4), flatMat(0xfff6e8), [side * 0.083 - 0.012, 0.19, -0.23]);
      // 腮边颊纹
      add(head, new THREE.BoxGeometry(0.055, 0.016, 0.02), M.innerEar, [side * 0.15, 0.1, -0.17], [0, 0, side * 0.5]);
      // 胡须（细）
      add(head, new THREE.BoxGeometry(0.16, 0.008, 0.008), flatMat(0xf7e8d8), [side * 0.21, 0.08, -0.15], [0, 0, side * 0.25], [1, 1, 1], false);
    }
    add(head, new THREE.BoxGeometry(0.05, 0.028, 0.035), M.skinShade, [0, 0.115, -0.225]);
    // 猫耳
    this.ears = [];
    for (const side of [-1, 1]) {
      const ear = new THREE.Group();
      ear.position.set(side * 0.155, 0.37, 0.01);
      ear.rotation.z = side * -0.3;
      ear.rotation.x = -0.08;
      add(ear, new THREE.ConeGeometry(0.14, 0.34, 4), M.hair, [0, 0.15, 0], [0, Math.PI / 4, 0], [1, 1, 0.75]);
      add(ear, new THREE.ConeGeometry(0.09, 0.24, 4), M.innerEar, [0, 0.135, -0.045], [0, Math.PI / 4, 0], [1, 1, 0.5]);
      add(ear, new THREE.ConeGeometry(0.045, 0.12, 4), M.hairHi, [side * 0.02, 0.31, 0], [0, Math.PI / 4, side * 0.2]);
      head.add(ear);
      this.ears.push(ear);
    }
    // 小枝发饰
    add(head, new THREE.CylinderGeometry(0.018, 0.018, 0.24, 5), M.gold, [0.19, 0.33, 0.07], [0.4, 0, -0.55]);
    add(head, new THREE.SphereGeometry(0.045, 8, 6), M.scarf, [0.25, 0.42, 0.02]);
    add(head, new THREE.BoxGeometry(0.14, 0.09, 0.03), flatMat(0xf2e3d0), [0.19, 0.32, 0.11], [0, 0.3, -0.55], [1, 1, 1], false);

    // —— 尾巴（链式球节）——
    this.tail = [];
    const tailRoot = new THREE.Group();
    tailRoot.position.set(0, 0.06, 0.17);
    R.add(tailRoot);
    this.tailRoot = tailRoot;
    for (let i = 0; i < 7; i++) {
      const s = 0.12 - i * 0.009;
      const m = add(tailRoot, new THREE.IcosahedronGeometry(s, 1), i >= 5 ? M.hairHi : M.hair, [0, 0, 0]);
      this.tail.push(m);
    }

    // —— 滑翔叶翼（平时隐藏）——
    this.wings = new THREE.Group();
    this.wings.visible = false;
    R.add(this.wings);
    for (const side of [-1, 1]) {
      const wg = new THREE.BufferGeometry();
      const verts = new Float32Array([
        0, 0, 0, side * 0.75, 0.28, 0.25, side * 0.52, -0.34, 0.36,
        0, 0, 0, side * 0.52, -0.34, 0.36, side * 0.22, -0.18, 0.45,
      ]);
      wg.setAttribute('position', new THREE.BufferAttribute(verts, 3));
      wg.computeVertexNormals();
      const wing = new THREE.Mesh(wg, M.leaf);
      wing.position.set(side * 0.08, 0.45, 0.2);
      wing.castShadow = false;
      const vein = new THREE.Mesh(wg, M.leafDark);
      vein.scale.set(0.72, 0.72, 0.72); vein.position.z = -0.012; vein.castShadow = false;
      wing.add(vein);
      this.wings.add(wing);
    }
  }

  buildScarf() {
    this.scarf = new ScarfRibbon();
    this.rig.add(this.scarf.mesh);
    // 围巾本体的颈圈
    const neckMat = this.materials.scarf;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.07, 6, 10), neckMat);
    ring.position.set(0, 1.44, 0.01);
    ring.rotation.x = Math.PI / 2;
    ring.castShadow = true;
    this.rig.add(ring);
    const knot = new THREE.Mesh(new THREE.IcosahedronGeometry(0.085, 0), neckMat);
    knot.position.set(-0.14, 1.43, 0.14);
    knot.castShadow = true;
    this.rig.add(knot);
  }

  setVisible(v) { this.root.visible = v; }

  onEvent(type) {
    if (type === 'doubleJump') { this.flipTime = this.flipDur; }
    if (type === 'land') { this.landTime = 0.18; }
  }

  update(dt, ctrl) {
    this.time += dt;
    const t = this.time;
    const speed = Math.hypot(ctrl.vel.x, ctrl.vel.z);
    const grounded = ctrl.grounded;
    const wall = !!ctrl.wall;
    const swing = !!ctrl.swing;
    const gliding = ctrl.gliding;
    const dashing = ctrl.dashTimer > 0;
    const running = grounded && speed > 0.6;
    if (running) this.runPhase += dt * (5.2 + speed * 1.15);
    if (this.flipTime > 0) this.flipTime = Math.max(0, this.flipTime - dt);
    if (this.landTime > 0) this.landTime = Math.max(0, this.landTime - dt);

    // 根位置：脚底对齐 controller
    this.root.position.set(ctrl.pos.x, ctrl.pos.y, ctrl.pos.z);
    this.root.rotation.y = ctrl.facing;

    // 落地压缩 / 起跳伸展
    const bounce = this.landTime > 0 ? Math.sin((this.landTime / 0.18) * Math.PI) * 0.11 : 0;
    const bob = running ? Math.abs(Math.sin(this.runPhase)) * 0.045 : Math.sin(t * 1.8) * 0.015;
    this.rig.position.y = -bounce + bob;

    // 翻转
    if (this.flipTime > 0) {
      const k = 1 - this.flipTime / this.flipDur;
      this.rig.rotation.x = -Math.PI * 2 * (k * k * (3 - 2 * k));
      this.rig.position.y += Math.sin(k * Math.PI) * 0.42;
    } else {
      this.rig.rotation.x = 0;
    }

    // 整体倾斜
    let lean = 0, roll = 0;
    if (dashing) lean = 0.42;
    else if (running) lean = 0.13 + Math.min(0.1, speed * 0.008);
    else if (wall) lean = 0.28;
    else if (swing) lean = -0.12;
    else if (gliding) lean = 0.3;
    else if (!grounded) lean = Math.max(-0.12, Math.min(0.16, -ctrl.vel.y * 0.012));
    if (wall) roll = ctrl.wall.nx * 0.44;
    if (swing) roll = Math.sin(t * 5) * 0.05;
    this.rig.rotation.z += (roll - this.rig.rotation.z) * Math.min(1, dt * 9);
    this.rig.rotation.x += ((this.flipTime > 0 ? this.rig.rotation.x : lean) - this.rig.rotation.x) * (this.flipTime > 0 ? 1 : Math.min(1, dt * 10));

    // 腿与手臂
    let swingA = running ? Math.sin(this.runPhase) * 0.92 : 0;
    let kneeA = running ? Math.max(0, Math.sin(this.runPhase + 0.6)) * 1.05 : 0.08;
    const airborne = !grounded && !wall && !swing;
    if (wall) {
      swingA = Math.sin(this.runPhase * 1.3) * 0.7;
      kneeA = 0.68 + Math.sin(this.runPhase * 1.3) * 0.3;
    } else if (gliding) {
      swingA = 0.24; kneeA = 0.25;
    } else if (swing) {
      swingA = 0.42; kneeA = 0.76;
    } else if (airborne) {
      const up = ctrl.vel.y > 0;
      swingA = up ? 0.6 : 0.25;
      kneeA = up ? 1.05 : 0.46;
    }
    for (const leg of this.legs) {
      const s = leg.side;
      const targetHip = airborne ? swingA : swingA * s;
      leg.hip.rotation.x += (targetHip - leg.hip.rotation.x) * Math.min(1, dt * (airborne ? 14 : 22));
      const targetKnee = airborne ? -kneeA : -Math.max(0, kneeA * (s * Math.sin(this.runPhase) > 0 ? 1.0 : 0.55));
      leg.knee.rotation.x += (targetKnee - leg.knee.rotation.x) * Math.min(1, dt * 20);
    }
    for (const arm of this.arms) {
      const s = arm.side;
      let target = running ? -Math.sin(this.runPhase) * 0.72 * s : Math.sin(t * 1.8) * 0.035;
      let elbow = running ? 0.55 + Math.abs(Math.sin(this.runPhase)) * 0.28 : 0.3;
      if (wall) { target = -0.95 + s * 0.15; elbow = 0.95; }
      else if (swing) { target = -2.55 + s * 0.14; elbow = 0.45; }
      else if (gliding) { target = -1.55 + s * 0.12; elbow = 0.18; }
      else if (airborne) { target = ctrl.vel.y > 0 ? -1.05 - s * 0.12 : -0.55; elbow = 0.72; }
      else if (dashing) { target = 0.6; elbow = 0.32; }
      arm.shoulder.rotation.x += (target - arm.shoulder.rotation.x) * Math.min(1, dt * 14);
      arm.shoulder.rotation.z += ((s * 0.11) - arm.shoulder.rotation.z) * Math.min(1, dt * 8);
      arm.elbow.rotation.x += (elbow - arm.elbow.rotation.x) * Math.min(1, dt * 14);
    }

    // 躯干与头
    this.torso.rotation.y = running ? Math.sin(this.runPhase) * 0.11 : 0;
    this.torso.rotation.x = swing ? 0.12 : 0;
    this.head.rotation.x = gliding ? 0.22 : swing ? -0.2 : running ? -0.05 : Math.sin(t * 1.5) * 0.025;
    this.head.rotation.y = running ? Math.sin(this.runPhase * 0.5) * 0.08 : Math.sin(t * 0.7) * 0.06;

    // 耳朵：随速度与状态轻弹
    for (const ear of this.ears) {
      const side = Math.sign(ear.position.x);
      const base = ear.userData.baseZ ?? (ear.userData.baseZ = ear.rotation.z);
      ear.rotation.z = base + Math.sin(t * 2.1 + side) * 0.035 + (dashing ? -side * 0.16 : 0) + (gliding ? side * 0.08 : 0);
    }

    // 尾巴：向后拖曳的弧线
    const tailAmp = gliding ? 0.15 : wall ? 0.5 : Math.min(0.7, 0.25 + speed * 0.035);
    for (let i = 0; i < this.tail.length; i++) {
      const m = this.tail[i];
      const k = i / (this.tail.length - 1);
      const wag = Math.sin(t * (3.4 + speed * 0.18) - k * 2.6) * tailAmp * (0.25 + k);
      m.position.set(wag * 0.19, 0.08 + Math.sin(k * 1.9 - t * 2.6) * 0.11 * k + k * 0.22, 0.16 + k * 0.47);
      m.rotation.z = wag * 0.45;
      m.scale.setScalar(1 - k * 0.25);
    }

    // 围巾与滑翔叶翼
    this.scarf.update(t, speed, gliding, swing);
    this.wingShow += ((gliding ? 1 : 0) - this.wingShow) * Math.min(1, dt * 10);
    this.wings.visible = this.wingShow > 0.03;
    this.wings.scale.setScalar(0.55 + this.wingShow * 0.55);
    this.wings.rotation.z = (1 - this.wingShow) * -0.4;
    this.wings.position.y = 0.02 * Math.sin(t * 8) * this.wingShow;

    // 残影简化：记录位置供外部粒子/轨迹使用
    this.trail.unshift({ x: ctrl.pos.x, y: ctrl.pos.y + 0.95, z: ctrl.pos.z, life: 1 });
    if (this.trail.length > 16) this.trail.pop();
    for (const p of this.trail) p.life -= dt * 2.4;
  }
}

export function createAvatar(scene) {
  return new Avatar(scene);
}
