// 赤蕤 · 野潮 —— 3D 小工具：随机、插值、发光贴图、临时对象
import * as THREE from '../../vendor/three.module.js';

export const TAU = Math.PI * 2;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => t * t * (3 - 2 * t);

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hash2(x, z) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

export function angleLerp(a, b, t) {
  let d = ((b - a + Math.PI) % TAU + TAU) % TAU - Math.PI;
  return a + d * t;
}

let _glowTex = null;
export function glowTexture() {
  if (_glowTex) return _glowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.18, 'rgba(255,255,255,0.92)');
  g.addColorStop(0.42, 'rgba(255,255,255,0.32)');
  g.addColorStop(0.75, 'rgba(255,255,255,0.07)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  _glowTex = new THREE.CanvasTexture(c);
  _glowTex.colorSpace = THREE.SRGBColorSpace;
  return _glowTex;
}

export function makeGlowSprite(color = '#ffd58a', size = 2.4, opacity = 0.75) {
  const mat = new THREE.SpriteMaterial({
    map: glowTexture(), color, transparent: true, opacity,
    depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  });
  const s = new THREE.Sprite(mat);
  s.scale.setScalar(size);
  return s;
}

let _circleTex = null;
export function softDiscTexture() {
  if (_circleTex) return _circleTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(0,0,0,0.55)');
  g.addColorStop(0.55, 'rgba(0,0,0,0.28)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  _circleTex = new THREE.CanvasTexture(c);
  return _circleTex;
}

export function makeShadowBlob(radius = 1.2) {
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(radius * 2, radius * 2),
    new THREE.MeshBasicMaterial({ map: softDiscTexture(), transparent: true, depthWrite: false, opacity: 0.55 }),
  );
  m.rotation.x = -Math.PI / 2;
  m.renderOrder = 1;
  return m;
}

/** 简单实例池：同一个几何/材质批量放很多小物件 */
export class InstancePool {
  constructor(scene, geometry, material, capacity, { shadow = false, receive = false } = {}) {
    this.mesh = new THREE.InstancedMesh(geometry, material, capacity);
    this.mesh.castShadow = shadow;
    this.mesh.receiveShadow = receive;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0;
    this.cap = capacity;
    this.n = 0;
    this.dummy = new THREE.Object3D();
    this.hasColor = false;
    scene.add(this.mesh);
  }
  add({ x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0, color = null }) {
    if (this.n >= this.cap) return -1;
    const d = this.dummy;
    d.position.set(x, y, z);
    d.rotation.set(rx, ry, rz);
    d.scale.set(sx, sy, sz);
    d.updateMatrix();
    this.mesh.setMatrixAt(this.n, d.matrix);
    if (color != null) {
      this.mesh.setColorAt(this.n, this._c ?? (this._c = new THREE.Color()));
      this.mesh.setColorAt(this.n, this._c.set(color));
      this.hasColor = true;
    }
    this.n++;
    this.mesh.count = this.n;
    return this.n;
  }
  finalize() {
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.mesh.computeBoundingSphere();
  }
}

/** 从一个点在 XZ 平面的距离 / 方向。 */
export function flatDist(ax, az, bx, bz) {
  return Math.hypot(ax - bx, az - bz);
}

export function pick(arr, rand) {
  return arr[Math.floor(rand() * arr.length) % arr.length];
}

export const ROUTE_PALETTE = {
  canopy: {
    skyTop: '#29162f', skyMid: '#bb4f6b', skyHorizon: '#ffd597', sunColor: '#ffe3b1',
    fog: '#c46d7b', fogNear: 38, fogFar: 165,
    hemiSky: '#ffd0ae', hemiGround: '#4a2442', hemiIntensity: 1.75,
    sun: '#ffd9a6', sunIntensity: 2.9, sunDir: [-38, 34, 28],
    waterDeep: '#082c3d', waterShallow: '#1d7f84', waterHi: '#ffcf9d', waterFog: '#b86a79',
    ambient: '#6e3d67',
  },
  salt: {
    skyTop: '#3a2147', skyMid: '#eb7565', skyHorizon: '#ffe2a6', sunColor: '#fff0c6',
    fog: '#d5907a', fogNear: 40, fogFar: 175,
    hemiSky: '#ffe0b5', hemiGround: '#522b3c', hemiIntensity: 1.8,
    sun: '#ffd8a1', sunIntensity: 3.1, sunDir: [-52, 26, 14],
    waterDeep: '#0a3f4b', waterShallow: '#32b4a5', waterHi: '#ffe1a4', waterFog: '#d08f79',
    ambient: '#7b4b63',
  },
  drowned: {
    skyTop: '#0d1027', skyMid: '#3b2559', skyHorizon: '#c65278', sunColor: '#ffd1b3',
    fog: '#3d2a58', fogNear: 30, fogFar: 150,
    hemiSky: '#9b83da', hemiGround: '#1d233c', hemiIntensity: 1.55,
    sun: '#ffc2a4', sunIntensity: 1.75, sunDir: [-30, 30, -45],
    waterDeep: '#061a31', waterShallow: '#176276', waterHi: '#9df7e5', waterFog: '#3c2c58',
    ambient: '#4c3f80',
  },
};
