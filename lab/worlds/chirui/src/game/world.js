// 赤蕤 · 野潮 —— 三条潮路的三维场景（程序化低多边形：树冠、盐镜、船骨、信标与灯果）
import * as THREE from '../../vendor/three.module.js';
import { ROUTE_INFO } from './routes.js';
import {
  ROUTE_PALETTE, InstancePool, glowTexture, makeGlowSprite, mulberry32, pick, TAU, clamp, lerp,
} from './util.js';

const KINDS = {
  moss: { top: '#7b425b', edge: '#a95773', side: '#352737', trim: '#ffbb78', accent: '#e26a72' },
  root: { top: '#8a5740', edge: '#c17b58', side: '#3b2a32', trim: '#ffd18c', accent: '#d68d59' },
  leaf: { top: '#ad4168', edge: '#d3627e', side: '#5b2c50', trim: '#ffd082', accent: '#f1927d' },
  salt: { top: '#f0d8c8', edge: '#ffcdc2', side: '#b98984', trim: '#fff3dd', accent: '#ffb37b' },
  buoy: { top: '#5c4a4c', edge: '#bd7060', side: '#3b2d36', trim: '#55d8c4', accent: '#ffb05e' },
  ship: { top: '#4c5a61', edge: '#bd7560', side: '#2c343c', trim: '#60d8c8', accent: '#ffb46a' },
  gantry: { top: '#5a413d', edge: '#c28a60', side: '#33252c', trim: '#ffc56e', accent: '#f59065' },
  wreck: { top: '#4a3b4b', edge: '#af6a65', side: '#2a2232', trim: '#86e6d6', accent: '#e6a069' },
};

const FOLIAGE = {
  canopy: ['#8e2f55', '#b53f5f', '#6b2455', '#d15863', '#7b2f6c', '#a53a6f', '#c24c52', '#df6f67'],
  salt: ['#9c3a50', '#c25259', '#74304d', '#df7061', '#8e3d66', '#6b2948', '#e08b66'],
  drowned: ['#492a63', '#693c7a', '#382b5c', '#8b3e6f', '#2f3e68', '#513b80', '#7b3e86'],
};

function canvasTexture(draw, w = 512, h = 256) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeSky(pal) {
  const uniforms = {
    uTop: { value: new THREE.Color(pal.skyTop) },
    uMid: { value: new THREE.Color(pal.skyMid) },
    uHorizon: { value: new THREE.Color(pal.skyHorizon) },
    uSunColor: { value: new THREE.Color(pal.sunColor) },
    uSunDir: { value: new THREE.Vector3(...pal.sunDir).normalize() },
    uStars: { value: pal === ROUTE_PALETTE.drowned ? 1.0 : 0.35 },
    uTime: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      precision highp float;
      varying vec3 vDir;
      uniform vec3 uTop, uMid, uHorizon, uSunColor, uSunDir;
      uniform float uStars, uTime;
      float hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i), b = hash21(i + vec2(1.0, 0.0)), c = hash21(i + vec2(0.0, 1.0)), d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }
      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 col = mix(uHorizon, uMid, smoothstep(-0.03, 0.26, h));
        col = mix(col, uTop, smoothstep(0.2, 0.82, h));
        float sd = max(dot(d, normalize(uSunDir)), 0.0);
        col += uSunColor * (pow(sd, 460.0) * 2.8 + pow(sd, 36.0) * 0.36 + pow(sd, 5.0) * 0.13);
        // 地平线上一抹薄云与远雾
        float haze = smoothstep(0.22, -0.02, h) * (0.5 + 0.5 * noise(vec2(d.x * 5.0 + uTime * 0.006, d.z * 5.0)));
        col = mix(col, uHorizon, haze * 0.16);
        // 星星（高地平线以上，夜里最亮）
        vec2 uv = vec2(atan(d.z, d.x), asin(clamp(d.y, -1.0, 1.0)));
        vec2 gp = floor(uv * vec2(180.0, 110.0));
        float r = hash21(gp);
        float tw = 0.65 + 0.35 * sin(uTime * (1.0 + hash21(gp + 4.0) * 2.0) + r * 40.0);
        float st = step(0.9972, r) * smoothstep(0.04, 0.35, h) * uStars * tw;
        col += vec3(1.0, 0.9, 0.86) * st * 1.35;
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(400, 40, 24), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -20;
  return { mesh, uniforms };
}

function makeWater(pal, waterY, cz) {
  const uniforms = {
    uTime: { value: 0 },
    uDeep: { value: new THREE.Color(pal.waterDeep) },
    uShallow: { value: new THREE.Color(pal.waterShallow) },
    uHi: { value: new THREE.Color(pal.waterHi) },
    uFog: { value: new THREE.Color(pal.waterFog) },
    uSunDir: { value: new THREE.Vector3(...pal.sunDir).normalize() },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `
      varying vec3 vW;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }
    `,
    fragmentShader: `
      precision highp float;
      varying vec3 vW;
      uniform float uTime;
      uniform vec3 uDeep, uShallow, uHi, uFog, uSunDir;
      float hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      void main() {
        vec2 w = vW.xz;
        float t = uTime;
        float n = noise(w * 0.055 + vec2(t * 0.035, t * 0.018)) * 0.62 + noise(w * 0.16 - vec2(t * 0.05, -t * 0.04)) * 0.38;
        float rip = sin(w.x * 0.6 + w.y * 0.38 + n * 5.0 + t * 0.7) * 0.5 + 0.5;
        float rip2 = sin(w.x * 0.32 - w.y * 0.58 + n * 3.5 - t * 0.55) * 0.5 + 0.5;
        vec3 col = mix(uDeep, uShallow, 0.2 + 0.5 * n + 0.22 * rip);
        col = mix(col, uShallow * 1.12, pow(rip2, 5.0) * 0.2);
        float spark = pow(max(0.0, sin(w.x * 1.8 + t * 1.2) * sin(w.y * 1.45 - t * 0.9)), 26.0);
        col += uHi * spark * 0.55;
        // 朝向落日的一带碎金
        float sunBand = exp(-pow((w.y * 0.02 + w.x * 0.008 + 0.3), 2.0) * 9.0) * exp(-pow((w.x * 0.018 - 0.1), 2.0) * 16.0);
        col += uHi * sunBand * (0.08 + 0.16 * rip) * 0.6;
        float d = length(vW - cameraPosition);
        float fogF = smoothstep(48.0, 170.0, d);
        col = mix(col, uFog, fogF);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const geo = new THREE.PlaneGeometry(800, 800, 1, 1);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(0, waterY, cz);
  mesh.frustumCulled = false;
  return { mesh, uniforms };
}

const SIGN_FONT = '"Songti SC", "STSong", "Noto Serif SC", "SimSun", serif';
const SANS_FONT = '"Avenir Next", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';

function makeSignTexture(text, sub = '', accent = '#ffc56e', dark = true) {
  return canvasTexture((ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    // 木牌
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, dark ? 'rgba(29,18,30,0.95)' : 'rgba(245,232,213,0.96)');
    bg.addColorStop(1, dark ? 'rgba(20,13,23,0.96)' : 'rgba(235,216,193,0.96)');
    ctx.fillStyle = bg;
    roundRect(ctx, 14, 18, w - 28, h - 36, 16); ctx.fill();
    ctx.strokeStyle = accent; ctx.globalAlpha = 0.65; ctx.lineWidth = 3;
    roundRect(ctx, 24, 28, w - 48, h - 56, 11); ctx.stroke();
    ctx.globalAlpha = 1;
    // 小树芽符号
    ctx.fillStyle = accent;
    ctx.beginPath(); ctx.arc(62, h / 2, 8, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 0.55; ctx.fillRect(56, h / 2 - 30, 2, 22); ctx.fillRect(62, h / 2 - 30, 2, 22); ctx.globalAlpha = 1;
    ctx.fillStyle = dark ? '#f4e5d3' : '#281b2d';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    let fs = sub ? 62 : 70;
    const avail = w - 84 - 118; // 左侧芽标、右侧邮戳留白
    ctx.font = `600 ${fs}px ${SIGN_FONT}`;
    while (ctx.measureText(text).width > avail && fs > 34) { fs -= 3; ctx.font = `600 ${fs}px ${SIGN_FONT}`; }
    ctx.fillText(text, 84, sub ? h / 2 - 20 : h / 2 + 2);
    if (sub) {
      ctx.fillStyle = accent; ctx.font = `500 29px ${SANS_FONT}`;
      ctx.fillText(sub, 86, h / 2 + 46);
    }
    // 邮戳
    ctx.strokeStyle = accent; ctx.globalAlpha = 0.45; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(w - 66, h / 2, 32, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(w - 66, h / 2, 24, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = accent; ctx.font = `700 26px ${SIGN_FONT}`; ctx.textAlign = 'center';
    ctx.fillText('驿', w - 66, h / 2 + 1);
    ctx.globalAlpha = 1;
  }, 768, 256);
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function makeSignBoard(text, sub, accent, width = 4.0) {
  const g = new THREE.Group();
  const tex = makeSignTexture(text, sub, accent);
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, depthWrite: false });
  const board = new THREE.Mesh(new THREE.PlaneGeometry(width, width / 3), mat);
  board.position.y = 0;
  board.position.z = 0.1;
  g.add(board);
  // 木杆
  const postMat = new THREE.MeshStandardMaterial({ color: 0x3a2833, roughness: 1, flatShading: true });
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.11, 3.4, 6), postMat);
  post.position.y = -1.5; post.position.z = -0.07; post.castShadow = true; g.add(post);
  return g;
}

function makeLeafGeometry(r, lobes = 7) {
  const geo = new THREE.CircleGeometry(r, 56);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i);
    const a = Math.atan2(y, x);
    const l = Math.hypot(x, y);
    if (l > 0.05) {
      const f = 1 + 0.075 * Math.cos(a * lobes) - 0.02 * Math.cos(a * 2 + 0.5);
      pos.setXY(i, x * f, y * f);
    }
    pos.setZ(i, 0.06 * Math.sin(a * 3 + l * 0.7));
  }
  geo.computeVertexNormals();
  return geo;
}


function makeSealTexture(accent = '#ffc56e') {
  return canvasTexture((ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const cx = w / 2, cy = h / 2;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.strokeStyle = accent; ctx.globalAlpha = 0.48;
    for (const [r, lw] of [[236, 5], [214, 2], [116, 2], [100, 6]]) {
      ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.lineWidth = lw; ctx.stroke();
    }
    ctx.globalAlpha = 0.34;
    for (let i = 0; i < 24; i++) {
      const a = i / 24 * Math.PI * 2;
      ctx.beginPath(); ctx.moveTo(Math.cos(a) * 218, Math.sin(a) * 218); ctx.lineTo(Math.cos(a) * (i % 3 === 0 ? 184 : 200), Math.sin(a) * (i % 3 === 0 ? 184 : 200)); ctx.lineWidth = i % 3 === 0 ? 4 : 2; ctx.stroke();
    }
    ctx.globalAlpha = 0.8;
    ctx.fillStyle = accent;
    ctx.font = `700 136px ${SIGN_FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('驿', 0, 6);
    ctx.globalAlpha = 0.55;
    ctx.font = `500 26px ${SANS_FONT}`;
    ctx.fillText('风 不 过 夜 · 路 不 问 旗', 0, 118);
    ctx.font = `500 22px ${SANS_FONT}`;
    ctx.fillText('WIND POST · NINE ROOT BAY', 0, -116);
    ctx.restore();
  }, 512, 512);
}

export class CourseWorld {
  constructor(scene, course) {
    this.scene = scene;
    this.course = course;
    this.info = ROUTE_INFO[course.id];
    this.pal = ROUTE_PALETTE[course.id];
    this.root = new THREE.Group();
    this.root.name = `course-${course.id}`;
    scene.add(this.root);
    this.time = 0;
    this.disposables = [];
    this.mats = new Map();
    this.pools = {};
    this.tufts = [];
    this.lanternSpots = [];
    this.sporeSeeds = [];
    this.cpStates = [];
    this.dewStates = [];
    this.springStates = [];
    this.anchorStates = [];
    this.wallStates = [];
    this.echoState = null;
    this.finishState = null;
    this.nearAnchorId = null;

    this._setupFogLights();
    this._buildSky();
    this._buildWater();
    this._initPools();
    this._buildFarScenery();
    this._buildPlatforms();
    this._buildWalls();
    this._buildSprings();
    this._buildAnchors();
    this._buildCheckpoints();
    this._buildFinish();
    this._buildCollectibles();
    this._buildRouteProps();
    this._finalizePools();
    this._buildParticles();
    this._buildLightsProps();
  }

  mat(color, opts = {}) {
    const key = color + JSON.stringify(opts);
    if (this.mats.has(key)) return this.mats.get(key);
    const m = new THREE.MeshStandardMaterial({ color, roughness: 0.92, metalness: 0.02, flatShading: true, ...opts });
    this.mats.set(key, m);
    return m;
  }

  basic(color, opacity = 1, additive = false) {
    const key = `basic:${color}:${opacity}:${additive}`;
    if (this.mats.has(key)) return this.mats.get(key);
    const m = new THREE.MeshBasicMaterial({
      color, transparent: opacity < 1 || additive, opacity,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      depthWrite: !additive, side: THREE.DoubleSide, fog: false,
    });
    this.mats.set(key, m);
    return m;
  }

  _setupFogLights() {
    const p = this.pal;
    const scene = this.scene;
    scene.fog = new THREE.Fog(new THREE.Color(p.fog), p.fogNear, p.fogFar);
    scene.background = new THREE.Color(p.skyMid);
    this.hemi = new THREE.HemisphereLight(p.hemiSky, p.hemiGround, p.hemiIntensity);
    scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(p.sun, p.sunIntensity);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1536, 1536);
    this.sun.shadow.camera.left = -24; this.sun.shadow.camera.right = 24;
    this.sun.shadow.camera.top = 24; this.sun.shadow.camera.bottom = -24;
    this.sun.shadow.camera.near = 1; this.sun.shadow.camera.far = 95;
    this.sun.shadow.bias = -0.0007;
    this.sun.shadow.normalBias = 0.06;
    this.sunDir = new THREE.Vector3(...p.sunDir).normalize();
    this.sun.target = new THREE.Object3D();
    scene.add(this.sun);
    scene.add(this.sun.target);
    // 近身补光：让角色在逆光里也能看清
    this.rim = new THREE.PointLight(p.sunColor, 18, 16, 2.2);
    scene.add(this.rim);
    this.ambient = new THREE.AmbientLight(p.ambient, 0.5);
    scene.add(this.ambient);
  }

  _buildSky() {
    const sky = makeSky(this.pal);
    this.root.add(sky.mesh);
    this.sky = sky;
    // 蜕月：一枚小小的灰青月亮
    const moon = new THREE.Mesh(
      new THREE.SphereGeometry(11, 20, 14),
      new THREE.MeshBasicMaterial({ color: this.course.id === 'drowned' ? 0xc8d9dd : 0xf7d9cb, fog: false, transparent: true, opacity: 0.9 }),
    );
    moon.position.set(78, 102, -250);
    this.root.add(moon);
    this.moon = moon;
    // 远处一层淡淡的光环 / 霞带
    const halo = makeGlowSprite(this.pal.sunColor, 110, 0.2);
    halo.position.set(...this.pal.sunDir.map((v, i) => (i === 1 ? Math.max(24, v * 2.2) : i === 2 ? v * 4.4 : v * 3.6)));
    this.root.add(halo);
    this.sunHalo = halo;
  }

  _buildWater() {
    const w = makeWater(this.pal, this.course.waterY, -55);
    this.root.add(w.mesh);
    this.water = w;
  }

  _initPools() {
    const root = this.root;
    this.pools.trunk = new InstancePool(
      root,
      new THREE.CylinderGeometry(0.7, 1.0, 1, 7, 1),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.96, flatShading: true }),
      420, { shadow: true },
    );
    this.pools.foliage = new InstancePool(
      root,
      new THREE.IcosahedronGeometry(1, 1),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, flatShading: true }),
      1050, { shadow: true },
    );
    this.pools.tuft = new InstancePool(
      root,
      new THREE.ConeGeometry(0.085, 0.62, 3, 1),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: true }),
      1700,
    );
    this.pools.rock = new InstancePool(
      root,
      new THREE.ConeGeometry(1, 1, 6, 2),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true }),
      120,
    );
    this.pools.crystal = new InstancePool(
      root,
      new THREE.OctahedronGeometry(0.5, 0),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35, metalness: 0.05, flatShading: true, emissive: 0x3d2d3d, emissiveIntensity: 0.35 }),
      200,
    );
    this.pools.lanternMesh = new InstancePool(
      root,
      new THREE.SphereGeometry(0.22, 8, 6),
      new THREE.MeshStandardMaterial({ color: 0xffc56e, emissive: 0xff9f43, emissiveIntensity: 2.2, roughness: 0.4 }),
      160,
    );
  }

  _finalizePools() {
    for (const p of Object.values(this.pools)) p.finalize();
  }

  addTrunkSeg(x1, y1, z1, x2, y2, z2, r1, r2, color) {
    const dx = x2 - x1, dy = y2 - y1, dz = z2 - z1;
    const len = Math.hypot(dx, dy, dz) || 0.01;
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dx / len, dy / len, dz / len));
    const dummy = new THREE.Object3D();
    dummy.position.set((x1 + x2) / 2, (y1 + y2) / 2, (z1 + z2) / 2);
    dummy.quaternion.copy(q);
    const r = Math.max(r1, r2);
    dummy.scale.set(r * 1.05, len, r * 1.05);
    dummy.updateMatrix();
    const pool = this.pools.trunk;
    if (pool.n < pool.cap) {
      pool.mesh.setMatrixAt(pool.n, dummy.matrix);
      if (!pool._c) pool._c = new THREE.Color();
      pool.mesh.setColorAt(pool.n, pool._c.set(color));
      pool.n++; pool.mesh.count = pool.n;
    }
  }

  addFoliage(x, y, z, s, color, sy = 0.72) {
    const p = this.pools.foliage;
    if (p.n >= p.cap) return;
    p.add({ x, y, z, sx: s, sy: s * sy, sz: s * (0.82 + (Math.sin(x * 3.1 + z) * 0.16 + 0.16) * 0.4), ry: Math.sin(x + z) * 2, rz: Math.cos(x * 0.7) * 0.15, color });
  }

  addTuft(x, y, z, s = 1, color = '#c65872', lean = 0.18) {
    const p = this.pools.tuft;
    if (p.n >= p.cap) return;
    const a = (x * 13.7 + z * 7.3) % TAU;
    p.add({ x, y: y + 0.3, z, sx: s * 0.85, sy: s * (0.7 + ((x + z) % 1 + 1) * 0.35), sz: s * 0.85, rx: Math.cos(a) * lean, rz: Math.sin(a) * lean, color });
  }

  _buildFarScenery() {
    const rnd = mulberry32(this.course.id === 'canopy' ? 11 : this.course.id === 'salt' ? 23 : 37);
    const pal = this.pal;
    const colors = FOLIAGE[this.course.id];
    const rockColors = [this.course.id === 'drowned' ? '#2f2944' : '#4a2b3c', this.course.id === 'drowned' ? '#393257' : '#5c3446', '#3a2834'];
    // 远处的山脊 / 岛影
    for (let i = 0; i < 28; i++) {
      const side = i % 2 ? 1 : -1;
      const x = side * (46 + rnd() * 105);
      const z = 35 - rnd() * 225;
      const h = 12 + rnd() * 34;
      const r = 14 + rnd() * 24;
      this.pools.rock.add({ x, y: h / 2 - 8, z, sx: r, sy: h, sz: r * (0.7 + rnd() * 0.5), ry: rnd() * 6, color: pick(rockColors, rnd) });
    }
    // 近坡的石脊与礁岩
    for (let i = 0; i < 30; i++) {
      const side = i % 2 ? 1 : -1;
      const z = 22 - rnd() * 165;
      const x = side * (19 + rnd() * 17);
      const h = 4 + rnd() * 13;
      const r = 2.4 + rnd() * 4.5;
      this.pools.rock.add({ x, y: h / 2 - 6, z, sx: r, sy: h * 1.4, sz: r * (0.8 + rnd() * 0.4), ry: rnd() * 6, color: pick(rockColors, rnd) });
    }
    // 远景树冠团块：像一片烧红的林海
    for (let i = 0; i < 90; i++) {
      const side = i % 2 ? 1 : -1;
      const x = side * (24 + rnd() * 90);
      const z = 40 - rnd() * 220;
      const s = 4.5 + rnd() * 7.5;
      this.addFoliage(x, 2 + rnd() * 9 + (s * 0.45), z, s, pick(colors, rnd), 0.68);
      if (rnd() < 0.42) this.addFoliage(x + (rnd() - 0.5) * s, 3 + rnd() * 8 + s * 0.5, z + (rnd() - 0.5) * s, s * 0.72, pick(colors, rnd), 0.75);
    }
    // 远处用几根大干撑起林海
    for (let i = 0; i < 14; i++) {
      const side = i % 2 ? 1 : -1;
      const x = side * (30 + rnd() * 55);
      const z = 20 - rnd() * 190;
      const h = 14 + rnd() * 18;
      this.addTrunkSeg(x, -8, z, x + (rnd() - 0.5) * 4, h, z + (rnd() - 0.5) * 4, 1.5 + rnd(), 0.7, '#392332');
    }
  }

  _addTree(x, z, baseY, height, spread, seed = 1, { lit = 0.4, watery = false, colors } = {}) {
    const rnd = mulberry32(seed * 991 + 13);
    const cols = colors || FOLIAGE[this.course.id];
    const trunkCols = this.course.id === 'canopy' ? ['#5d3d47', '#6f4a50', '#4e3541', '#7b5152']
      : this.course.id === 'salt' ? ['#5f3f3c', '#714b42', '#4c3538', '#825444']
      : ['#302b40', '#3e354f', '#2a273b', '#483653'];
    let px = x, pz = z, py = baseY;
    const topX = x + (rnd() - 0.5) * spread * 0.6;
    const topZ = z + (rnd() - 0.5) * spread * 0.6;
    const segs = 5;
    for (let i = 0; i < segs; i++) {
      const k0 = i / segs, k1 = (i + 1) / segs;
      const nx = x + (topX - x) * k1 + Math.sin(i * 1.6 + seed) * spread * 0.15;
      const nz = z + (topZ - z) * k1 + Math.cos(i * 1.3 + seed) * spread * 0.14;
      const ny = baseY + height * k1;
      const r0 = spread * 0.11 * (1 - k0 * 0.5);
      const r1 = spread * 0.1 * (1 - k1 * 0.55);
      this.addTrunkSeg(px, py, pz, nx, ny, nz, r0, r1, pick(trunkCols, rnd));
      px = nx; py = ny; pz = nz;
    }
    // 板根
    const nRoots = 4 + Math.floor(rnd() * 3);
    for (let i = 0; i < nRoots; i++) {
      const a = (i / nRoots) * TAU + rnd() * 0.6;
      const len = spread * (0.45 + rnd() * 0.35);
      const ex = x + Math.cos(a) * len, ez = z + Math.sin(a) * len;
      this.addTrunkSeg(px, py, pz, ex, baseY - 1.2 - rnd() * 2.5, ez, spread * 0.07, spread * 0.02, pick(trunkCols, rnd));
    }
    // 枝与树冠团
    const crownY = baseY + height;
    const nClusters = 6 + Math.floor(rnd() * 4);
    for (let i = 0; i < nClusters; i++) {
      const a = (i / nClusters) * TAU + rnd() * 0.8;
      const rad = spread * (0.18 + rnd() * 0.55);
      const bx = topX + Math.cos(a) * rad;
      const bz = topZ + Math.sin(a) * rad;
      const by = crownY - rnd() * height * 0.18 + rad * 0.12;
      // 枝干
      this.addTrunkSeg(topX, crownY - height * 0.16 - rnd() * 1.2, topZ, bx, by - 0.5, bz, spread * 0.035, spread * 0.014, pick(trunkCols, rnd));
      const s = spread * (0.22 + rnd() * 0.16);
      this.addFoliage(bx, by, bz, s, pick(cols, rnd), 0.62 + rnd() * 0.18);
      this.addFoliage(bx + (rnd() - 0.5) * s * 1.1, by + s * 0.36, bz + (rnd() - 0.5) * s * 1.1, s * 0.78, pick(cols, rnd), 0.78);
      if (rnd() < 0.7) this.addFoliage(bx + (rnd() - 0.5) * s, by - s * 0.38, bz + (rnd() - 0.5) * s, s * 0.62, pick(cols, rnd), 0.7);
      // 灯果 / 垂藤
      if (rnd() < lit) {
        for (let j = 0; j < 2; j++) {
          const lx = bx + (rnd() - 0.5) * s * 1.3;
          const lz = bz + (rnd() - 0.5) * s * 1.3;
          const ly = by - s * (0.45 + rnd() * 0.8);
          this.lanternSpots.push({ x: lx, y: ly, z: lz, size: 0.7 + rnd() * 0.5, color: this.course.id === 'drowned' ? '#7debd8' : '#ffc06a' });
          if (rnd() < 0.55) {
            this.pools.lanternMesh.add({ x: lx, y: ly, z: lz, sx: 0.9, sy: 1.1, sz: 0.9 });
          }
          // 果柄细藤
          if (rnd() < 0.5) this.addTrunkSeg(lx, ly + 0.2, lz, lx + (rnd() - 0.5) * 0.6, by - 0.2, lz + (rnd() - 0.5) * 0.6, 0.035, 0.02, '#4d2e3c');
        }
      }
    }
    // 顶部主冠
    for (let i = 0; i < 7; i++) {
      const a = rnd() * TAU, rad = rnd() * spread * 0.42;
      const s = spread * (0.28 + rnd() * 0.2);
      this.addFoliage(topX + Math.cos(a) * rad, crownY + rnd() * spread * 0.32 + s * 0.1, topZ + Math.sin(a) * rad, s, pick(cols, rnd), 0.66);
    }
    return { x: topX, y: crownY, z: topZ };
  }

  _buildPlatforms() {
    const rnd = mulberry32(this.course.id.length * 1777 + 31);
    for (const p of this.course.platforms) this._buildPlatform(p, rnd);
  }

  _support(p, { color, color2, radius = 0.9, base = null, kind = 'pillar' } = {}) {
    const rnd = mulberry32(97 + (p.id || '').length * 31 + Math.round(Math.abs(p.x) * 13 + Math.abs(p.z) * 7));
    const bottomY = base ?? (this.course.waterY - 2.0);
    const topY = p.y - 0.2;
    const len = Math.max(2.4, topY - bottomY);
    if (p.shape === 'disc') {
      const r = radius * Math.min(1.2, Math.sqrt(p.r / 2));
      const m = new THREE.Mesh(
        new THREE.CylinderGeometry(r * 0.72, r * 1.1, len, 7, 1),
        this.mat(color2),
      );
      m.position.set(p.x, topY - len / 2, p.z);
      m.castShadow = true; m.receiveShadow = true;
      this.root.add(m);
      if (kind === 'leaf') {
        // 垂藤
        for (let i = 0; i < 3; i++) {
          const a = rndAngle(p.id, i);
          const sx = p.x + Math.cos(a) * p.r * 0.6, sz = p.z + Math.sin(a) * p.r * 0.6;
          const endY = Math.max(this.course.waterY + 1, p.y - 4 - i * 1.8);
          this.addTrunkSeg(sx, p.y - 0.3, sz, sx + Math.sin(a * 2) * 0.7, endY, sz + Math.cos(a * 2) * 0.7, 0.08, 0.02, '#4f2d45');
        }
      }
    } else {
      // 四角 / 两根大柱
      const pts = [[-0.3, -0.24], [0.3, 0.24]];
      for (const [sx, sz] of (p.w > p.d ? [[-0.34, 0], [0.34, 0]] : [[0, -0.32], [0, 0.32]])) {
        const len2 = Math.min(len, 26);
        const m = new THREE.Mesh(
          new THREE.CylinderGeometry(radius * 0.76, radius * 1.08, len2, 7, 1),
          this.mat(color2),
        );
        const wx = p.x + sx * p.w, wz = p.z + sz * p.d;
        m.position.set(wx, topY - len2 / 2, wz);
        m.rotation.z = (rnd() - 0.5) * 0.07;
        m.castShadow = true; m.receiveShadow = true;
        this.root.add(m);
      }
    }
  }

  _buildPlatform(p, rnd) {
    const kc = KINDS[p.kind] || KINDS.root;
    const g = new THREE.Group();
    g.position.set(p.x, p.y, p.z);
    g.name = `platform:${p.id}`;
    this.root.add(g);
    const topMat = this.mat(kc.top, { roughness: 0.95 });
    const edgeMat = this.mat(kc.edge);
    const sideMat = this.mat(kc.side);
    const trimMat = this.mat(kc.trim, { emissive: new THREE.Color(kc.trim).multiplyScalar(0.12), emissiveIntensity: 0.4 });

    if (p.shape === 'disc') {
      const r = p.r;
      if (p.kind === 'leaf') {
        // 大叶台：双层叶盘 + 叶脉
        const leafMat = this.mat(kc.top, { roughness: 0.86, side: THREE.DoubleSide });
        const geo = makeLeafGeometry(r * 1.02, 7);
        const leaf = new THREE.Mesh(geo, leafMat);
        leaf.rotation.x = -Math.PI / 2;
        leaf.position.y = 0.01;
        leaf.receiveShadow = true; leaf.castShadow = true;
        g.add(leaf);
        const under = new THREE.Mesh(makeLeafGeometry(r * 1.08, 7), this.mat(kc.side, { side: THREE.DoubleSide }));
        under.rotation.x = -Math.PI / 2; under.rotation.z = 0.3; under.position.y = -0.16;
        under.receiveShadow = true; g.add(under);
        // 叶脉
        const veinMat = this.mat(kc.trim, { emissive: new THREE.Color(kc.trim).multiplyScalar(0.25), emissiveIntensity: 0.55 });
        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * TAU + 0.35;
          const vein = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.03, r * 0.9), veinMat);
          vein.position.set(Math.sin(a) * r * 0.43, 0.075, Math.cos(a) * r * 0.43);
          vein.rotation.y = a;
          vein.receiveShadow = true; g.add(vein);
        }
        const center = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.36, 0.3, 7), this.mat(kc.side));
        center.position.y = -0.1; g.add(center);
        this._support(p, { color: kc.top, color2: kc.side, radius: 0.42, kind: 'leaf' });
      } else if (p.kind === 'salt') {
        // 六棱盐柱 / 盐花台
        const body = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.98, r * 0.8, 0.64, 6, 1), [edgeMat, topMat, sideMat]);
        body.position.y = -0.31; body.castShadow = true; body.receiveShadow = true; g.add(body);
        const rim = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.015, r * 1.01, 0.12, 6, 1), this.mat(kc.edge, { roughness: 0.35, metalness: 0.05 }));
        rim.position.y = 0.01; rim.receiveShadow = true; g.add(rim);
        const under = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.78, r * 0.5, 2.6, 6, 1), this.mat(kc.side));
        under.position.y = -1.7; under.castShadow = true; g.add(under);
        // 盐晶簇
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * TAU + rnd() * 0.7;
          const cr = 0.22 + rnd() * 0.3;
          const cg = new THREE.Mesh(new THREE.OctahedronGeometry(cr, 0), this.mat(kc.trim, { roughness: 0.28, emissive: new THREE.Color(kc.trim).multiplyScalar(0.2), emissiveIntensity: 0.45 }));
          cg.position.set(Math.cos(a) * r * 0.8, 0.12 + rnd() * 0.12, Math.sin(a) * r * 0.8);
          cg.scale.set(0.7, 1.2 + rnd() * 0.8, 0.7); cg.rotation.set(rnd(), rnd() * 3, rnd() * 0.5);
          cg.castShadow = true; g.add(cg);
        }
        this.pools.crystal.add({ x: p.x, y: p.y - 1.4, z: p.z, sx: r * 0.65, sy: r * 0.9, sz: r * 0.65, color: kc.trim });
        this._support(p, { color: kc.top, color2: kc.side, radius: r * 0.48 });
      } else if (p.kind === 'buoy') {
        const body = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.98, r * 0.86, 0.6, 12, 1), [edgeMat, topMat, sideMat]);
        body.position.y = -0.3; body.castShadow = true; body.receiveShadow = true; g.add(body);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(r * 0.96, 0.14, 6, 22), this.mat(kc.edge));
        ring.rotation.x = Math.PI / 2; ring.position.y = -0.08; ring.castShadow = true; g.add(ring);
        // 浮筒
        const float = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.76, r * 0.5, 1.5, 10, 1), this.mat(kc.side));
        float.position.y = -1.25; g.add(float);
        // 灯桩
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 2.3, 5), this.mat('#33252c'));
        post.position.set(r * 0.72, 1.05, r * 0.42); g.add(post);
        const lamp = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), this.mat(kc.trim, { emissive: new THREE.Color(kc.trim), emissiveIntensity: 1.2 }));
        lamp.position.set(r * 0.72, 2.25, r * 0.42); g.add(lamp);
        const glow = makeGlowSprite(kc.trim, 2.2, 0.6); glow.position.copy(lamp.position); g.add(glow);
        this.lanternSpots.push({ x: p.x + r * 0.72, y: p.y + 2.25, z: p.z + r * 0.42, size: 0.75, color: kc.trim });
        this._support(p, { color: kc.top, color2: kc.side, radius: r * 0.35 });
      } else {
        // moss / root / wreck：圆木台或苔石台
        const body = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.985, p.kind === 'moss' ? r * 0.82 : r * 0.9, p.kind === 'root' ? 0.85 : 0.7, 10, 1), [p.kind === 'root' ? edgeMat : sideMat, topMat, sideMat]);
        body.position.y = -0.35; body.castShadow = true; body.receiveShadow = true; g.add(body);
        if (p.kind === 'root') {
          for (let k = 1; k <= 3; k++) {
            const ring = new THREE.Mesh(new THREE.TorusGeometry(r * (0.25 + k * 0.22), 0.03, 5, 20), this.mat('#5b3742'));
            ring.rotation.x = Math.PI / 2; ring.position.y = 0.02; g.add(ring);
          }
          for (let i = 0; i < 4; i++) {
            const a = i / 4 * TAU + rnd() * 0.8;
            this.addTrunkSeg(p.x + Math.cos(a) * r * 0.6, p.y - 0.2, p.z + Math.sin(a) * r * 0.6, p.x + Math.cos(a) * r * 1.08, p.y - 0.4, p.z + Math.sin(a) * r * 1.08, 0.22, 0.09, kc.side);
          }
        } else if (p.kind === 'moss') {
          // 苔石
          for (let i = 0; i < 5; i++) {
            const a = rnd() * TAU, rad = r * (0.55 + rnd() * 0.35);
            this.addFoliage(p.x + Math.cos(a) * rad, p.y - 0.1, p.z + Math.sin(a) * rad, 0.35 + rnd() * 0.35, pick(['#6d3b55', '#8b4b64', '#553650'], rnd), 0.42);
          }
          this._support(p, { color: kc.top, color2: kc.side, radius: r * 0.45 });
        } else {
          // wreck 破船台
          for (let i = 0; i < 3; i++) {
            const a = rnd() * TAU;
            const beam = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.28, r * 0.9), this.mat(kc.side));
            beam.position.set(Math.cos(a) * r * 0.4, 0.14, Math.sin(a) * r * 0.4); beam.rotation.set(0.1, a, 0.15); g.add(beam);
          }
          this._support(p, { color: kc.top, color2: kc.side, radius: r * 0.42 });
        }
        // 边缘草簇
        const n = 6 + Math.floor(rnd() * 5);
        for (let i = 0; i < n; i++) {
          const a = rnd() * TAU, rad = r * (0.62 + rnd() * 0.34);
          this.tufts.push({ x: p.x + Math.cos(a) * rad, y: p.y, z: p.z + Math.sin(a) * rad, s: 0.65 + rnd() * 0.7, color: pick(['#d3607a', '#a9486b', '#e68a7b', '#7e4b7f', '#5dac99'], rnd) });
        }
      }
    } else {
      // ——— 方形平台 ———
      const { w, d } = p;
      const thickness = p.kind === 'moss' ? 1.1 : p.kind === 'ship' ? 0.55 : 0.72;
      // 顶面与侧体
      const top = new THREE.Mesh(new THREE.BoxGeometry(w, 0.16, d), topMat);
      top.position.y = -0.08; top.receiveShadow = true; top.castShadow = true; g.add(top);
      const body = new THREE.Mesh(new THREE.BoxGeometry(w * 0.97, thickness, d * 0.97), sideMat);
      body.position.y = -0.16 - thickness / 2; body.castShadow = true; body.receiveShadow = true; g.add(body);
      // 包边
      for (const [ax, az, lw, ld] of [[0, -d / 2, w, 0.14], [0, d / 2, w, 0.14], [-w / 2, 0, 0.14, d], [w / 2, 0, 0.14, d]]) {
        const rim = new THREE.Mesh(new THREE.BoxGeometry(lw + 0.03, 0.2, ld + 0.03), p.kind === 'moss' ? this.mat(kc.edge) : edgeMat);
        rim.position.set(ax, 0.005, az); rim.receiveShadow = true; g.add(rim);
      }
      if (p.kind === 'root') {
        // 木板与绳结
        const plankMat = this.mat('#9a6548');
        const n = Math.max(3, Math.round(w / 0.8));
        for (let i = 0; i < n; i++) {
          const x = -w / 2 + (i + 0.5) * (w / n);
          const plank = new THREE.Mesh(new THREE.BoxGeometry(w / n - 0.08, 0.045, d - 0.2), plankMat);
          plank.position.set(x, 0.025, 0); plank.receiveShadow = true; g.add(plank);
        }
        for (const sx of [-1, 1]) {
          const rope = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, d - 0.2), trimMat);
          rope.position.set(sx * (w / 2 - 0.22), 0.075, 0); g.add(rope);
        }
        // 四角木桩
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, 1.1, 5), this.mat('#3f2b2f'));
          post.position.set(sx * (w / 2 - 0.25), 0.45, sz * (d / 2 - 0.25)); post.castShadow = true; g.add(post);
        }
        this._support(p, { color: kc.top, color2: kc.side, radius: 0.55 });
      } else if (p.kind === 'ship') {
        const plateMat = this.mat('#657279');
        for (let i = 0; i < 4; i++) {
          const plank = new THREE.Mesh(new THREE.BoxGeometry(w * 0.86, 0.035, 0.28), i % 2 ? plateMat : this.mat('#3d484f'));
          plank.position.set((rnd() - 0.5) * 0.4, 0.03, -d * 0.33 + i * d * 0.22); plank.receiveShadow = true; g.add(plank);
        }
        // 锈斑与舷边
        for (let i = 0; i < 4; i++) {
          const a = rnd() * TAU;
          const rust = new THREE.Mesh(new THREE.BoxGeometry(0.5 + rnd() * 0.8, 0.035, 0.34 + rnd() * 0.5), this.mat(i % 2 ? '#8a4b3d' : '#b06a4d'));
          rust.position.set(Math.cos(a) * w * 0.3, 0.038, Math.sin(a) * d * 0.3); rust.rotation.y = a * 0.4; g.add(rust);
        }
        // 缆桩
        for (const sx of [-1, 1]) {
          const bollard = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.65, 7), this.mat('#3b444a'));
          bollard.position.set(sx * (w / 2 - 0.35), 0.33, -d / 2 + 0.4); bollard.castShadow = true; g.add(bollard);
        }
        this._support(p, { color: kc.top, color2: kc.side, radius: 0.7 });
      } else if (p.kind === 'gantry') {
        for (let i = 0; i < 4; i++) {
          const x = -w / 2 + 0.2 + i * ((w - 0.4) / 3);
          const beam = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, d - 0.2), trimMat);
          beam.position.set(x, 0.04, 0); g.add(beam);
        }
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 1.15, 5), this.mat('#3f2b2f'));
          post.position.set(sx * (w / 2 - 0.25), 0.47, sz * (d / 2 - 0.25)); post.castShadow = true; g.add(post);
          if (sz < 0) {
            const rail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, d * 0.72), this.mat('#6b4236'));
            rail.position.set(sx * (w / 2 - 0.25), 0.72, 0); g.add(rail);
          }
        }
        this._support(p, { color: kc.top, color2: kc.side, radius: 0.55 });
      } else if (p.kind === 'moss') {
        // 大石台：覆苔斑块与石块
        for (let i = 0; i < 8; i++) {
          const a = rnd() * TAU, rad = rnd() * 0.4;
          const moss = new THREE.Mesh(new THREE.CircleGeometry(0.5 + rnd() * 0.7, 8), this.mat(pick(['#6d3b55', '#854760', '#5e405c'], rnd), { roughness: 1 }));
          moss.rotation.x = -Math.PI / 2; moss.rotation.z = rnd() * 6;
          moss.position.set((rnd() - 0.5) * w * 0.7, 0.04, (rnd() - 0.5) * d * 0.7); moss.receiveShadow = true; g.add(moss);
        }
        this._support(p, { color: kc.top, color2: kc.side, radius: 0.95 });
      } else if (p.kind === 'salt') {
        const tileMat = this.mat('#f7e4d4', { roughness: 0.5 });
        for (let i = 0; i < 5; i++) {
          const slab = new THREE.Mesh(new THREE.BoxGeometry(w * 0.4 + rnd() * w * 0.4, 0.03, 0.3 + rnd() * 0.45), tileMat);
          slab.position.set((rnd() - 0.5) * w * 0.45, 0.025, (rnd() - 0.5) * d * 0.65); slab.rotation.y = (rnd() - 0.5) * 0.2; g.add(slab);
        }
        for (let i = 0; i < 4; i++) {
          const cg = new THREE.Mesh(new THREE.OctahedronGeometry(0.25 + rnd() * 0.25, 0), this.mat(kc.trim, { roughness: 0.3 }));
          cg.position.set((rnd() - 0.5) * w * 0.8, 0.2, (rnd() - 0.5) * d * 0.8); cg.scale.y = 1.5 + rnd(); cg.rotation.y = rnd() * 3; cg.castShadow = true; g.add(cg);
        }
        this._support(p, { color: kc.top, color2: kc.side, radius: 0.82 });
      } else {
        this._support(p, { color: kc.top, color2: kc.side, radius: 0.7 });
      }
      // 草簇
      const n = 7 + Math.floor(rnd() * 5);
      for (let i = 0; i < n; i++) {
        const side = rnd() < 0.67;
        let x, z;
        if (side) { x = (rnd() - 0.5) * (w - 0.6); z = (rnd() < 0.5 ? -1 : 1) * (d / 2 - 0.28 - rnd() * 0.25); }
        else { x = (rnd() < 0.5 ? -1 : 1) * (w / 2 - 0.28 - rnd() * 0.25); z = (rnd() - 0.5) * (d - 0.6); }
        const col = p.kind === 'salt' ? pick(['#eab39e', '#f2c6b3', '#cba5a2'], rnd) : pick(['#d3607a', '#a9486b', '#e68a7b', '#7e4b7f', '#5dac99'], rnd);
        this.tufts.push({ x: p.x + x, y: p.y, z: p.z + z, s: (p.kind === 'salt' ? 0.35 : 0.65) + rnd() * 0.55, color: col });
      }
    }
    // 可选支路：加一小圈暖色灯或叶标，让玩家看得出“可以走”
    if (p.optional && p.kind !== 'salt' && !p.safety) {
      const glow = makeGlowSprite('#ffd486', 1.8, 0.45);
      glow.position.set(0, 1.6, 0); g.add(glow);
    }
  }

  _buildWalls() {
    for (const w of this.course.walls) {
      const midX = (w.ax + w.bx) / 2, midZ = (w.az + w.bz) / 2;
      const len = Math.hypot(w.bx - w.ax, w.bz - w.az);
      const g = new THREE.Group();
      this.root.add(g);
      const thick = 4.8;
      const cx = w.ax - w.nx * (thick / 2 + 0.01);
      const cz = w.az - w.nz * (thick / 2 + 0.01);
      const height = w.yMax - Math.min(w.yMin - 2, 8) + 16;
      if (w.kind === 'trunk') {
        const bark = this.mat('#3d2836', { roughness: 1 });
        const trunk = new THREE.Mesh(new THREE.BoxGeometry(thick, height, len + 3), bark);
        trunk.position.set(cx, w.yMin + height / 2 - 8, midZ);
        trunk.castShadow = true; trunk.receiveShadow = true; g.add(trunk);
        // 纵向树皮沟
        for (let i = 0; i < 6; i++) {
          const z = w.az + (i + 0.5) * (len / 6);
          const ridge = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.5, height * 0.9, 6), this.mat(i % 2 ? '#4d3040' : '#583649'));
          ridge.position.set(w.ax - w.nx * 0.05 + w.nx * 0.18, w.yMin + height * 0.38, z);
          ridge.rotation.z = Math.PI / 2;
          ridge.scale.set(1, 0.2, 1);
          g.add(ridge);
        }
        // 树冠、藤与灯果
        for (let i = 0; i < 7; i++) {
          const z = w.az - 2 + i * (len + 4) / 6;
          this.addFoliage(cx + (i % 2 ? 1.8 : -0.1), w.yMax + 2 + (i % 3) * 1.3, z, 3.2 + (i % 2) * 0.8, pick(FOLIAGE.canopy, mulberry32(77 + i)), 0.7);
        }
        for (let i = 0; i < 4; i++) {
          const z = w.az + (i + 0.5) * (len / 4);
          this.lanternSpots.push({ x: w.ax - w.nx * 1.1, y: w.yMax - 3.2 - i * 0.5, z, size: 0.8, color: '#ffbf69' });
        }
      } else {
        // 旧船腹：锈铁与青苔
        const steel = this.mat('#39414a', { roughness: 0.7, metalness: 0.28 });
        const hull = new THREE.Mesh(new THREE.BoxGeometry(thick, height, len + 2), steel);
        hull.position.set(cx, w.yMin + height / 2 - 7, midZ);
        hull.castShadow = true; hull.receiveShadow = true; g.add(hull);
        const plate = this.mat('#72514a', { roughness: 0.8, metalness: 0.2 });
        for (let i = 0; i < 5; i++) {
          const z = w.az + (i + 0.5) * (len / 5);
          const seam = new THREE.Mesh(new THREE.BoxGeometry(0.16, height * 0.82, 0.22), plate);
          seam.position.set(w.ax + w.nx * 0.02, w.yMin + 2 + height * 0.3, z); g.add(seam);
        }
        const rib = this.mat('#7f4f43', { roughness: 0.72, metalness: 0.2 });
        for (let i = 0; i < 4; i++) {
          const z = w.az + (i + 0.5) * (len / 4);
          const r = new THREE.Mesh(new THREE.TorusGeometry(1.9, 0.16, 6, 12, Math.PI), rib);
          r.position.set(w.ax + w.nx * 0.2, w.yMin + 0.6 + i * 1.7, z);
          r.rotation.set(Math.PI / 2, Math.PI / 2, 0);
          g.add(r);
        }
        // 船腹上的青色苔带
        for (let i = 0; i < 3; i++) {
          const z = w.az + 1.5 + i * (len / 3.3);
          this.lanternSpots.push({ x: w.ax + w.nx * 0.4, y: w.yMin + 4 + i * 1.3, z, size: 0.8, color: '#65e2d1' });
        }
      }
      // 可壁走面的「潮苔」：一段段短光带 + 小灯，避免大面片在近景里糊住镜头
      const wallGlowColor = this.course.id === 'canopy' ? '#ffd380' : '#70eedf';
      const bandMat = new THREE.MeshBasicMaterial({ color: wallGlowColor, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
      const bands = Math.max(4, Math.round(len / 2.2));
      for (let i = 0; i < bands; i++) {
        const z = w.az + 1.1 + i * ((len - 2.2) / (bands - 1));
        const band = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.13, 1.1), bandMat);
        band.position.set(w.ax + w.nx * 0.06, (w.yMin + w.yMax) / 2 + 0.4 + Math.sin(i * 1.7) * 0.35, z);
        band.rotation.x = Math.sin(i * 0.9) * 0.14;
        g.add(band);
      }
      // 箭头小灯：提示往哪边走
      for (let i = 0; i < 5; i++) {
        const z = w.az + 0.8 + i * ((len - 1.6) / 4);
        const s = makeGlowSprite(wallGlowColor, 1.05, 0.5);
        s.position.set(w.ax + w.nx * 0.35, w.yMin + 1.3 + i * 1.25, z);
        g.add(s);
      }
      this.wallStates.push({ data: w, group: g, strip: null });
    }
  }

  _buildSprings() {
    for (const s of this.course.springs || []) {
      const g = new THREE.Group();
      g.position.set(s.x, s.y, s.z);
      this.root.add(g);
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.36, 0.5, 7), this.mat('#4b2e3b'));
      stem.position.y = 0.25; g.add(stem);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.95, 12, 8, 0, TAU, 0, Math.PI / 2), this.mat('#e05d6e', { emissive: 0x8b2438, emissiveIntensity: 0.55, roughness: 0.55 }));
      cap.scale.y = 0.55; cap.position.y = 0.38; cap.castShadow = true; g.add(cap);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.075, 6, 24), this.mat('#ffd17a', { emissive: 0xffa94d, emissiveIntensity: 1.1 }));
      rim.rotation.x = Math.PI / 2; rim.position.y = 0.45; g.add(rim);
      for (let i = 0; i < 7; i++) {
        const a = i / 7 * TAU;
        const dot = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 5), this.mat('#fff0c8', { emissive: 0xffc56e, emissiveIntensity: 2 }));
        dot.position.set(Math.cos(a) * 0.72, 0.65, Math.sin(a) * 0.72); g.add(dot);
      }
      const glow = makeGlowSprite('#ffb56c', 2.8, 0.48); glow.position.y = 0.7; g.add(glow);
      this.springStates.push({ data: s, group: g, cap, baseY: s.y });
    }
  }

  _buildAnchors() {
    for (const a of this.course.anchors || []) {
      const g = new THREE.Group();
      g.position.set(a.x, a.y, a.z);
      this.root.add(g);
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.68, 0.085, 7, 26),
        this.mat('#ffd17a', { emissive: 0xffb14f, emissiveIntensity: 1.5, roughness: 0.4 }),
      );
      ring.rotation.x = Math.PI / 2.45;
      g.add(ring);
      const knot = new THREE.Mesh(new THREE.IcosahedronGeometry(0.19, 0), this.mat('#f6e1c5'));
      knot.position.y = 0.38; g.add(knot);
      const glow = makeGlowSprite('#ffd382', 3.0, 0.7); g.add(glow);
      // 从藤环往上的藤索（指向最近的高处）
      const upX = a.x + (this.course.id === 'salt' ? 5.5 : -3.5);
      const upZ = a.z - 3.4;
      const pts = [];
      for (let i = 0; i <= 6; i++) {
        const t = i / 6;
        pts.push(new THREE.Vector3(a.x + (upX - a.x) * t + Math.sin(t * 3) * 0.4, a.y + t * 8.5, a.z + (upZ - a.z) * t));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const rope = new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.055, 5, false), this.mat('#3d2837'));
      g.add(rope);
      // 小旗
      const flag = new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.8, 3), this.basic('#ffc56e', 0.95));
      flag.rotation.z = Math.PI / 2; flag.position.set(a.x + 0.2, a.y + 1.5, a.z); g.add(flag);
      this.anchorStates.push({ data: a, group: g, ring, glow, baseY: a.y });
    }
  }

  _buildCheckpoints() {
    const colorDone = '#65e6d0', colorNow = '#ffd080', colorWait = '#9a82b9';
    for (const cp of this.course.checkpoints) {
      const g = new THREE.Group();
      g.position.set(cp.x, cp.y, cp.z);
      this.root.add(g);
      const ringMat = new THREE.MeshBasicMaterial({ color: colorWait, transparent: true, opacity: 0.8, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.065, 6, 40), ringMat);
      ring.rotation.x = Math.PI / 2; ring.position.y = 0.12; g.add(ring);
      const ring2 = new THREE.Mesh(new THREE.TorusGeometry(1.9, 0.025, 5, 36), ringMat);
      ring2.rotation.x = Math.PI / 2; ring2.position.y = 0.1; g.add(ring2);
      // 风铃灯：悬浮的八面体与细杆
      const lampMat = new THREE.MeshStandardMaterial({ color: colorWait, emissive: new THREE.Color(colorWait), emissiveIntensity: 0.9, roughness: 0.35 });
      const lamp = new THREE.Mesh(new THREE.OctahedronGeometry(0.38, 0), lampMat);
      lamp.position.y = 2.65; g.add(lamp);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.32, 6), this.mat('#f0d4a2'));
      cap.position.y = 3.18; g.add(cap);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 2.7, 5), this.mat('#4d3440'));
      pole.position.set(1.6, 1.35, 0.8); g.add(pole);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.07, 0.07), this.mat('#4d3440'));
      arm.position.set(1.22, 2.65, 0.8); g.add(arm);
      const glow = makeGlowSprite(colorWait, 3.8, 0.7); glow.position.y = 2.65; g.add(glow);
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.5, 7, 8, 1, true), new THREE.MeshBasicMaterial({ color: colorWait, transparent: true, opacity: 0.15, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
      beam.position.y = 3.5; g.add(beam);
      const sign = makeSignBoard(cp.label || '信标', `信标 ${cp.index + 1} / ${this.course.checkpoints.length}`, colorNow, 2.9);
      sign.position.set(-2.1, 2.55, 1.2); sign.rotation.y = 0.12; g.add(sign);
      this.cpStates.push({ data: cp, group: g, ringMat, lampMat, glow, beam, ring, ring2, lamp, done: false, flash: 0 });
    }
    this.setCheckpointStates(0);
  }

  _buildFinish() {
    const f = this.course.finish;
    const g = new THREE.Group();
    g.position.set(f.x, f.y, f.z);
    this.root.add(g);
    const accent = this.info.color;
    // 两根根门柱 + 拱梁
    const colMat = this.mat('#4a2f36');
    const archMat = this.mat('#6c433d');
    for (const sx of [-1, 1]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.55, 5.4, 7, 3), colMat);
      col.position.set(sx * 2.75, 2.6, 0.3); col.rotation.z = sx * -0.07; col.castShadow = true; g.add(col);
      const cap = new THREE.Mesh(new THREE.IcosahedronGeometry(0.48, 0), this.mat('#ffc56e', { emissive: 0xffb14f, emissiveIntensity: 0.5 }));
      cap.position.set(sx * 2.5, 5.35, 0.3); g.add(cap);
      // 挂灯
      const lp = new THREE.Vector3(sx * 2.1, 4.5, 0.3);
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), this.mat('#ffc56e', { emissive: 0xffa442, emissiveIntensity: 2.4 }));
      orb.position.copy(lp); g.add(orb);
      const gl = makeGlowSprite('#ffc56e', 2.6, 0.75); gl.position.copy(lp); g.add(gl);
      this.lanternSpots.push({ x: f.x + lp.x, y: f.y + lp.y, z: f.z + lp.z, size: 0.8, color: '#ffc56e' });
    }
    const arch = new THREE.Mesh(new THREE.TorusGeometry(2.95, 0.19, 7, 26, Math.PI), archMat);
    arch.position.set(0, 5.15, 0.3); arch.rotation.z = 0; arch.castShadow = true; g.add(arch);
    // 悬旗与风铃
    for (let i = 0; i < 5; i++) {
      const x = -1.9 + i * 0.95;
      const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.15, 0.3, 6), this.mat('#ffc56e', { emissive: 0xffb14f, emissiveIntensity: 1.0 }));
      bell.position.set(x, 4.95 - Math.abs(x) * 0.12, 0.3); g.add(bell);
      const str = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.52, 0.02), this.mat('#d5b078'));
      str.position.set(x, 5.25 - Math.abs(x) * 0.12, 0.3); g.add(str);
    }
    // 光门
    const ringMat = new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    const portal = new THREE.Mesh(new THREE.TorusGeometry(1.75, 0.1, 8, 40), ringMat);
    portal.position.set(0, 2.6, 0.35); g.add(portal);
    const portal2 = new THREE.Mesh(new THREE.TorusGeometry(1.35, 0.035, 6, 36), ringMat);
    portal2.position.set(0, 2.6, 0.35); g.add(portal2);
    const glow = makeGlowSprite(accent, 7.5, 0.36); glow.position.set(0, 2.6, 0.4); g.add(glow);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 1.5, 15, 12, 1, true), new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    beam.position.y = 6.6; g.add(beam);
    // 风铃串 / 纸签
    for (let i = 0; i < 6; i++) {
      const tag = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.5, 0.025), this.basic(i % 2 ? '#f6e4cf' : '#ffc56e', 0.92));
      tag.position.set(-2.0 + i * 0.8, 3.9 + Math.sin(i * 1.3) * 0.22, 0.1); tag.rotation.z = Math.sin(i * 2.1) * 0.12; g.add(tag);
    }
    const sign = makeSignBoard(f.label || '终点', '把信送到这里', accent, 4.4);
    sign.position.set(0, 6.55, 0.3); sign.rotation.y = 0; g.add(sign);
    // 门前的灯果与供皿
    for (const sx of [-1, 1]) {
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.34, 0.34, 10), this.mat('#6c4b3e'));
      bowl.position.set(sx * 2.3, 0.2, 1.6); g.add(bowl);
      for (let k = 0; k < 4; k++) {
        const fr = new THREE.Mesh(new THREE.SphereGeometry(0.13, 7, 5), this.mat('#ffc56e', { emissive: 0xffa442, emissiveIntensity: 1.4 }));
        fr.position.set(sx * 2.3 + (k - 1.5) * 0.16, 0.42 + Math.abs(k - 1.5) * 0.02, 1.6 + (k % 2) * 0.14); g.add(fr);
      }
    }
    this.finishState = { data: f, group: g, ringMat, beam, glow, portal, portal2, active: false };
    this.setFinishActive(false);
  }

  _buildCollectibles() {
    for (const d of this.course.dew) {
      const g = new THREE.Group();
      g.position.set(d.x, d.y, d.z);
      this.root.add(g);
      const drop = new THREE.Mesh(new THREE.OctahedronGeometry(0.25, 0), this.mat('#e9fff5', { emissive: 0x86ffe8, emissiveIntensity: 1.8, roughness: 0.2 }));
      drop.scale.set(0.78, 1.25, 0.78); g.add(drop);
      const halo = makeGlowSprite('#a8fff0', 1.8, 0.78); g.add(halo);
      const spark = new THREE.Mesh(new THREE.OctahedronGeometry(0.09, 0), this.mat('#fff2c8', { emissive: 0xffe6a0, emissiveIntensity: 2 }));
      spark.position.set(0.36, 0.18, 0.1); g.add(spark);
      this.dewStates.push({ data: d, group: g, drop, halo, picked: false, baseY: d.y });
    }
    const e = this.course.echo;
    if (e) {
      const g = new THREE.Group();
      g.position.set(e.x, e.y, e.z);
      this.root.add(g);
      const rock = new THREE.Mesh(new THREE.IcosahedronGeometry(0.62, 1), this.mat('#4a3c55', { roughness: 1 }));
      rock.scale.set(0.95, 1.12, 0.8); g.add(rock);
      const swirl = new THREE.Mesh(new THREE.TorusGeometry(0.74, 0.045, 6, 30), this.mat('#ffe1a1', { emissive: 0xffc56e, emissiveIntensity: 1.7 }));
      swirl.rotation.x = 1.15; swirl.rotation.y = 0.4; g.add(swirl);
      const swirl2 = new THREE.Mesh(new THREE.TorusGeometry(0.53, 0.03, 6, 26), this.mat('#83f1de', { emissive: 0x4fdac7, emissiveIntensity: 1.5 }));
      swirl2.rotation.x = -0.7; swirl2.rotation.y = 0.7; g.add(swirl2);
      for (let i = 0; i < 5; i++) {
        const a = i / 5 * TAU;
        const rune = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.22, 0.04), this.mat('#ffedc4', { emissive: 0xffc56e, emissiveIntensity: 1.8 }));
        rune.position.set(Math.cos(a) * 0.55, 0.14 + Math.sin(a * 2) * 0.16, Math.sin(a) * 0.42); rune.rotation.z = Math.sin(a * 3) * 0.7; g.add(rune);
      }
      const glow = makeGlowSprite('#ffe0a0', 3.8, 0.65); g.add(glow);
      this.echoState = { data: e, group: g, rock, swirl, swirl2, glow, picked: false, baseY: e.y };
    }
  }

  // ———————————————————— 路线专属布景 ————————————————————
  _buildRouteProps() {
    if (this.course.id === 'canopy') this._propsCanopy();
    else if (this.course.id === 'salt') this._propsSalt();
    else this._propsDrowned();
    // 起点 / 终点大牌
    const sp = this.course.spawn;
    const startSign = makeSignBoard(this.course.landmark.start, `第${this.info.index}条潮路 · ${this.info.name}`, this.info.color, 3.7);
    startSign.position.set(sp.x + 5.7, sp.y + 2.9, sp.z - 2.4); startSign.rotation.y = -0.58;
    this.root.add(startSign);
    // 起点的灯与叶
    for (const sx of [-1, 1]) {
      const a = sx * 3.9;
      this.addTrunkSeg(sp.x + a, sp.y - 1.4, sp.z + 0.8, sp.x + a * 0.86, sp.y + 3.8, sp.z + 0.5, 0.16, 0.08, '#4a3039');
      const glow = makeGlowSprite('#ffcb79', 1.65, 0.6);
      glow.position.set(sp.x + a * 0.86, sp.y + 3.9, sp.z + 0.5); this.root.add(glow);
      this.lanternSpots.push({ x: sp.x + a * 0.86, y: sp.y + 3.9, z: sp.z + 0.5, size: 0.75, color: '#ffcb79' });
    }
    // 风驿的罗盘印：刻在起点平台上的大圆徽
    const sealTex = makeSealTexture(this.info.color);
    const seal = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 4.4), new THREE.MeshBasicMaterial({ map: sealTex, transparent: true, depthWrite: false, opacity: 0.86, side: THREE.DoubleSide }));
    seal.rotation.x = -Math.PI / 2;
    seal.position.set(sp.x - 0.2, sp.y + 0.045, sp.z - 1.0);
    this.root.add(seal);
    // 风驿的木箱、信筒与散落的信封
    const boxMat = this.mat('#6e4a3d');
    const boxHi = this.mat('#9b6a4f');
    for (const [dx, dz, s, rot] of [[-4.1, 19.2, 0.58, 0.2], [-3.5, 19.8, 0.42, -0.3], [4.15, 19.6, 0.5, 0.45]]) {
      const crate = new THREE.Group();
      crate.position.set(sp.x + dx, sp.y + 0.02, sp.z + dz - 2.2);
      crate.rotation.y = rot;
      const bx = new THREE.Mesh(new THREE.BoxGeometry(s, s * 0.8, s * 0.8), boxMat); bx.position.y = s * 0.4; bx.castShadow = true; crate.add(bx);
      const lid = new THREE.Mesh(new THREE.BoxGeometry(s * 1.05, 0.08, s * 0.85), boxHi); lid.position.y = s * 0.83; crate.add(lid);
      this.root.add(crate);
    }
    const postbox = new THREE.Group();
    postbox.position.set(sp.x + 4.0, sp.y + 0.02, sp.z - 5.0);
    const pbBody = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.44, 1.15, 8), this.mat('#5b3e39')); pbBody.position.y = 0.58; pbBody.castShadow = true; postbox.add(pbBody);
    const pbTop = new THREE.Mesh(new THREE.ConeGeometry(0.52, 0.4, 8), this.mat('#c25f55')); pbTop.position.y = 1.35; postbox.add(pbTop);
    const pbSlot = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.17, 0.03), this.mat('#221921')); pbSlot.position.set(0, 0.9, -0.4); postbox.add(pbSlot);
    const pbLetter = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.18, 0.02), this.basic('#f8ead5', 0.95)); pbLetter.position.set(0.13, 1.0, -0.44); pbLetter.rotation.z = -0.32; postbox.add(pbLetter);
    this.root.add(postbox);
    // 平台上几只散落信封与叶
    for (const [dx, dz, rot] of [[-2.1, 20.0, 0.4], [2.4, 20.6, -0.5], [-2.8, 21.6, 0.2]]) {
      const env = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.025, 0.24), this.basic('#f5e4cd', 0.95));
      env.position.set(sp.x + dx, sp.y + 0.055, sp.z + dz - 2.2); env.rotation.y = rot; this.root.add(env);
    }
  }

  _propsCanopy() {
    const c = this.course;
    // 听树台：起点两侧的两棵巨树（把中间的潮径让出来）
    this._addTree(-13.2, 14.0, 0.0, 35, 11, 4, { lit: 0.9, colors: FOLIAGE.canopy });
    this._addTree(14.5, 10.5, 0.0, 38, 12, 7, { lit: 0.8 });
    // 沿线的巨树（近景，避开潮径的中央视野）
    const treeSpecs = [
      [-16, 3, 0, 31, 10, 12], [15, -3, 0, 34, 11, 21], [-15, -13, 0, 33, 12, 33], [14, -20, 0, 35, 11, 44],
      [-17, -29, 0, 32, 11, 55], [13, -34, 0, 34, 10, 66], [-18, -44, 0, 36, 12, 77], [14, -51, 0, 32, 10, 88],
      [-18, -60, 0, 33, 11, 99], [15, -67, 0, 37, 12, 111], [-15, -76, 0, 35, 11, 122], [18, -82, 0, 34, 11, 133],
      [-14, -91, 0, 34, 11, 144], [20, -99, 0, 39, 13, 155], [-13, -109, 0, 33, 11, 166], [-15, -123, 0, 32, 10, 177],
      [17, -131, 0, 35, 12, 188], [-12, -141, 0, 32, 11, 199], [16, -147, 0, 30, 12, 211],
    ];
    for (const [x, z, by, h, sp, seed] of treeSpecs) this._addTree(x, z, by, h, sp, seed, { lit: 0.65 });
    // 育树台：终点的苗圃棚与架
    const fx = c.finish.x, fy = c.finish.y, fz = c.finish.z;
    this._addTree(fx - 4.8, fz - 1.4, 0, 29, 10, 303, { lit: 0.8 });
    this._addTree(fx + 6.2, fz - 2.5, 0, 37, 12, 311, { lit: 0.8 });
    // 苗圃棚
    const nursery = new THREE.Group();
    nursery.position.set(fx + 5.2, fy, fz - 1.6);
    nursery.rotation.y = -0.32;
    const wood = this.mat('#5d3f3b');
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 2.3, 5), wood);
      post.position.set(sx * 1.2, 1.15, sz * 0.8); post.castShadow = true; nursery.add(post);
    }
    const roof = new THREE.Mesh(new THREE.ConeGeometry(2.0, 1.25, 4), this.mat('#8e3757'));
    roof.position.y = 2.75; roof.rotation.y = Math.PI / 4; roof.castShadow = true; nursery.add(roof);
    const table = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.12, 1.2), this.mat('#a67656'));
    table.position.y = 0.95; nursery.add(table);
    // 种灯陶罐
    const potMat = this.mat('#ba7d5d');
    for (let i = 0; i < 5; i++) {
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 0.36, 7), potMat);
      pot.position.set(-0.8 + i * 0.4, 1.2, -0.15 + (i % 2) * 0.3); nursery.add(pot);
      const seedling = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.38, 4), this.mat('#f18474', { emissive: 0x6a2a24, emissiveIntensity: 0.4 }));
      seedling.position.set(-0.8 + i * 0.4, 1.58, -0.15 + (i % 2) * 0.3); nursery.add(seedling);
      const gl = makeGlowSprite('#ffce7e', 1.2, 0.45); gl.position.set(-0.8 + i * 0.4, 1.66, -0.15 + (i % 2) * 0.3); nursery.add(gl);
    }
    this.root.add(nursery);
    // 悬灯串
    for (let i = 0; i < 7; i++) {
      const t = i / 6;
      const x = fx - 4.2 + t * 8.4;
      const y = fy + 4.3 - Math.sin(t * Math.PI) * 1.0;
      const z = fz + 1.9;
      this.lanternSpots.push({ x, y, z, size: 0.8, color: i % 3 === 0 ? '#ffd086' : '#ff9d6e' });
    }
    // 入口处：挂在根桥下的小灯
    for (let i = 0; i < 6; i++) {
      this.lanternSpots.push({ x: -7 - Math.sin(i) * 2.2, y: 10.5 + (i % 2) * 1.2, z: -10 - i * 11, size: 0.7, color: '#ffc56e' });
    }
  }

  _propsSalt() {
    const c = this.course;
    // 起点：盐镜坂的风帆架
    this._addTree(-8.6, 15.0, 6.5, 14, 6.5, 17, { lit: 0.5, colors: FOLIAGE.salt });
    this._addTree(9.4, 11.5, 5.5, 17, 7.0, 29, { lit: 0.5, colors: FOLIAGE.salt });
    const treeSpecs = [
      [-14, 3, 0, 15, 6.5, 51], [10, -4, 0, 14, 6, 62], [-15, -16, 0, 17, 7, 73], [11, -22, 0, 16, 7, 84],
      [-16, -35, 0, 17, 7, 95], [10, -41, 0, 15, 6.5, 106], [-16, -56, 0, 17, 7.5, 117], [13, -63, 0, 16, 7, 128],
      [-15, -77, 0, 17, 7, 139], [16, -88, 0, 18, 8, 150], [-18, -99, 0, 16, 7, 161], [19, -113, 0, 18, 8, 172],
      [-15, -126, 0, 16, 7, 183], [15, -137, 0, 15, 7, 194],
    ];
    for (const [x, z, by, h, sp, seed] of treeSpecs) this._addTree(x, z, by, h, sp, seed, { lit: 0.35, colors: FOLIAGE.salt });
    // 巨大盐晶簇与风帆
    for (const [x, z, s] of [[-17, -9, 2.4], [13, -31, 2.7], [-18, -49, 2.9], [15, -78, 2.5], [19, -101, 3.0], [-17, -112, 2.6]]) {
      for (let i = 0; i < 6; i++) {
        this.pools.crystal.add({ x: x + (i % 3 - 1) * 1.1, y: this.course.waterY + 2 + i * 0.7, z: z + (i % 2) * 1.3, sx: s * (0.7 + i * 0.06), sy: s * (1.6 + i * 0.1), sz: s * 0.8, ry: i * 0.8, rx: 0.22, color: i % 2 ? '#ffdfd4' : '#ffc9ce' });
      }
    }
    // 风帆塔（起点附近）
    const sail = new THREE.Group();
    sail.position.set(-7.5, 15.5, 12.5);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 8.1, 7), this.mat('#563a39'));
    mast.position.y = 4.05; mast.castShadow = true; sail.add(mast);
    const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 4.4, 6), this.mat('#563a39'));
    boom.rotation.z = 1.05; boom.position.set(-1.2, 6.5, 0); sail.add(boom);
    const sailMat = this.mat('#f1cfb1', { side: THREE.DoubleSide, roughness: 0.9 });
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 3.0, 4, 3), sailMat);
    cloth.position.set(-1.4, 5.8, 0.06); cloth.rotation.z = -0.32; cloth.castShadow = true; sail.add(cloth);
    for (let i = 0; i < 3; i++) {
      const stripe = new THREE.Mesh(new THREE.PlaneGeometry(3.5, 0.17), this.mat(i % 2 ? '#ff846b' : '#61d6c4', { side: THREE.DoubleSide }));
      stripe.position.set(-1.4, 5.0 + i * 0.72, 0.07); stripe.rotation.z = -0.32; sail.add(stripe);
    }
    this.root.add(sail);
    // 潮眼井（cp2 附近，路右侧）
    const well = new THREE.Group();
    well.position.set(13.5, 21.6, -91.0);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.8, 1.5, 12), this.mat('#c9a69a'));
    base.position.y = -0.7; base.castShadow = true; base.receiveShadow = true; well.add(base);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(1.9, 0.26, 7, 24), this.mat('#f2d6c5'));
    rim.rotation.x = Math.PI / 2; rim.position.y = 0.1; well.add(rim);
    const water = new THREE.Mesh(new THREE.CircleGeometry(1.72, 24), this.mat('#3ebbb2', { emissive: 0x1e726c, emissiveIntensity: 0.8, roughness: 0.15, metalness: 0.1 }));
    water.rotation.x = -Math.PI / 2; water.position.y = 0.02; well.add(water);
    for (let i = 0; i < 9; i++) {
      const a = i / 9 * TAU;
      const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.9, 4), this.mat('#d0a36a'));
      chain.position.set(Math.cos(a) * 2.05, 0.6, Math.sin(a) * 2.05); well.add(chain);
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.085, 1.2, 5), this.mat('#6d4c40'));
      post.position.set(Math.cos(a) * 2.2, 0.6, Math.sin(a) * 2.2); well.add(post);
    }
    const wellGlow = makeGlowSprite('#ffe0a0', 4.2, 0.32); wellGlow.position.y = 0.6; well.add(wellGlow);
    this.root.add(well);
    // 渡巢吊脚楼群（终点附近）
    const cluster = new THREE.Group();
    cluster.position.set(-2.5, c.finish.y, c.finish.z + 3.0);
    const addHut = (x, z, w, h, d, rot, wallCol, roofCol) => {
      const hg = new THREE.Group();
      hg.position.set(x, 0, z); hg.rotation.y = rot;
      const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), this.mat(wallCol));
      body.position.y = h / 2 + 1.35; body.castShadow = true; body.receiveShadow = true; hg.add(body);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.82, 1.5, 4), this.mat(roofCol));
      roof.position.y = h + 1.35 + 0.72; roof.rotation.y = Math.PI / 4; roof.castShadow = true; hg.add(roof);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 2.2, 5), this.mat('#4d3537'));
        leg.position.set(sx * w * 0.36, 0.7, sz * d * 0.34); hg.add(leg);
      }
      const win = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.28, h * 0.26), this.mat('#ffd58a', { emissive: 0xffb54f, emissiveIntensity: 1.45 }));
      win.position.set(0, h * 0.55 + 1.35, d / 2 + 0.02); hg.add(win);
      const gl = makeGlowSprite('#ffc574', 3.0, 0.42); gl.position.set(0, h * 0.55 + 1.35, d / 2 + 0.25); hg.add(gl);
      cluster.add(hg);
      return hg;
    };
    addHut(1.2, -1.0, 3.4, 2.3, 2.8, 0.15, '#6b6e61', '#99485b');
    addHut(5.2, -2.6, 2.8, 2.5, 3.0, -0.3, '#6a6660', '#a6515c');
    addHut(-2.2, -4.6, 3.0, 2.0, 2.6, 0.2, '#6a6660', '#8e4654');
    addHut(0.4, -7.8, 2.6, 2.4, 2.8, -0.1, '#67645d', '#a1535e');
    // 吊脚楼之间的灯串与旗
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * TAU;
      this.lanternSpots.push({ x: c.finish.x - 2.5 + Math.cos(a) * 4.4, y: c.finish.y + 3.2 + Math.sin(a * 2) * 1.2, z: c.finish.z + 3 + Math.sin(a) * 4.2, size: 0.7, color: i % 3 ? '#ffc56e' : '#65d8c7' });
    }
    this.root.add(cluster);
    // 断脊的红岩影
    for (let i = 0; i < 6; i++) {
      this.pools.rock.add({ x: 25 + (i % 3) * 4, y: 10 + i * 2, z: -48 - i * 11, sx: 7 + i * 0.6, sy: 24 + i * 3, sz: 8, ry: i, color: i % 2 ? '#6d3e43' : '#7e473e' });
    }
  }

  _propsDrowned() {
    const c = this.course;
    // 沉湾：长庚号的断骨与桅杆
    const shipMat = this.mat('#3b4852', { roughness: 0.72, metalness: 0.25 });
    const rustMat = this.mat('#8a4d40', { roughness: 0.86, metalness: 0.12 });
    const addHullRib = (x, z, yaw, s = 1, rot = 0) => {
      const g = new THREE.Group();
      g.position.set(x, this.course.waterY + 0.4, z); g.rotation.y = yaw; g.rotation.z = rot; g.scale.setScalar(s);
      const rib = new THREE.Mesh(new THREE.TorusGeometry(6.2, 0.55, 7, 20, Math.PI), shipMat);
      rib.position.y = 0.4; rib.castShadow = true; rib.receiveShadow = true; g.add(rib);
      const rib2 = new THREE.Mesh(new THREE.TorusGeometry(5.2, 0.3, 6, 18, Math.PI), rustMat);
      rib2.position.set(0, 0.5, 1.2); g.add(rib2);
      const brace = new THREE.Mesh(new THREE.BoxGeometry(13, 0.38, 0.5), shipMat);
      brace.position.y = 0.8; g.add(brace);
      for (let i = 0; i < 5; i++) {
        const x2 = -5 + i * 2.5;
        const plate = new THREE.Mesh(new THREE.BoxGeometry(1.1, 3.0, 0.18), i % 2 ? rustMat : shipMat);
        plate.position.set(x2, 2.0, -0.25); plate.rotation.z = (i - 2) * 0.05; g.add(plate);
      }
      this.root.add(g);
    };
    addHullRib(-15, -7, 0.5, 1.0, 0.08);
    addHullRib(15, -23, -0.35, 1.15, -0.06);
    addHullRib(-17, -48, 0.35, 1.1, 0.1);
    addHullRib(17, -78, -0.45, 1.25, -0.08);
    addHullRib(-15, -103, 0.4, 1.0, 0.12);
    addHullRib(16, -126, -0.25, 1.15, -0.04);
    // 巨大桅杆 / 吊臂
    const addMast = (x, z, h, yaw = 0) => {
      const g = new THREE.Group();
      g.position.set(x, this.course.waterY, z); g.rotation.y = yaw;
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.42, h, 7), this.mat('#3d4149', { metalness: 0.25 }));
      mast.position.y = h / 2; mast.rotation.z = 0.08; mast.castShadow = true; g.add(mast);
      const boom = new THREE.Mesh(new THREE.BoxGeometry(6.5, 0.22, 0.22), this.mat('#4b4d52'));
      boom.position.set(1.4, h * 0.72, 0); boom.rotation.z = 0.3; g.add(boom);
      // 缆绳与吊灯
      for (let i = 0; i < 3; i++) {
        const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 5 + i, 4), this.mat('#2f2b37'));
        rope.position.set(2.4 + i * 1.1, h * 0.46 - i * 0.5, 0); rope.rotation.z = -0.34 + i * 0.1; g.add(rope);
        this.lanternSpots.push({ x: x + 2.8 + i * 1.1, y: this.course.waterY + h * 0.37 - i * 0.5, z: z + 0.2, size: 0.75, color: i === 1 ? '#ffbb6d' : '#6be6d5' });
      }
      this.root.add(g);
    };
    addMast(-13, -22, 15, 0.5);
    addMast(14, -47, 17, -0.3);
    addMast(-14, -85, 16, 0.3);
    addMast(17, -118, 18, -0.4);
    // 高桅（cp4 附近），用缆绳撑着
    const mast = new THREE.Group();
    mast.position.set(6.8, 16.8, -90.0);
    for (let i = 0; i < 4; i++) {
      const a = i / 4 * TAU + 0.4;
      const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 8.5, 4), this.mat('#292936'));
      rope.position.set(Math.cos(a) * 3.4, -2.2, Math.sin(a) * 3.4); rope.rotation.z = Math.cos(a) * 0.6; rope.rotation.x = Math.sin(a) * 0.6; mast.add(rope);
    }
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.18, 9.0, 6), this.mat('#40414a'));
    pole.position.y = 4.4; mast.add(pole);
    const yard = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.14, 0.14), this.mat('#5b4d4e'));
    yard.position.y = 7.0; yard.rotation.z = 0.18; mast.add(yard);
    for (let i = 0; i < 3; i++) {
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 1.9), this.basic(i === 1 ? '#ffbd6d' : '#63dacb', 0.82));
      flag.position.set(-1.2 + i * 1.05, 6.0 - i * 0.25, 0.1); flag.rotation.y = 0.1; mast.add(flag);
    }
    const mGlow = makeGlowSprite('#ffc576', 5.0, 0.42); mGlow.position.y = 7.1; mast.add(mGlow);
    this.root.add(mast);
    // 望乡所：终点的档案舱、温室与电台
    const fx = c.finish.x, fy = c.finish.y, fz = c.finish.z;
    const HQ = new THREE.Group();
    HQ.position.set(fx - 1.5, fy, fz - 2.4);
    // 船首形状的档案舱
    const dome = new THREE.Mesh(new THREE.SphereGeometry(3.4, 14, 9, 0, TAU, 0, Math.PI / 2), this.mat('#48515d', { roughness: 0.65, metalness: 0.2 }));
    dome.scale.set(1.35, 0.8, 1.0); dome.position.set(0, -0.1, 0.4); dome.castShadow = true; dome.receiveShadow = true; HQ.add(dome);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 4.9, 1.2, 14), this.mat('#39434d'));
    base.position.y = 0.2; base.receiveShadow = true; HQ.add(base);
    const band = new THREE.Mesh(new THREE.TorusGeometry(4.5, 0.12, 6, 30), this.mat('#bd7d63'));
    band.rotation.x = Math.PI / 2; band.position.y = 0.46; HQ.add(band);
    // 温室：暖青色的玻璃窗格
    const green = new THREE.Group();
    green.position.set(5.0, 0.2, 0.8); green.rotation.y = -0.35;
    const gbase = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.7, 2.8), this.mat('#52675e'));
    gbase.position.y = 0.85; gbase.castShadow = true; green.add(gbase);
    const glass = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.1, 0.12), this.mat('#83e5c2', { emissive: 0x4fc7a0, emissiveIntensity: 1.2, roughness: 0.2 }));
    glass.position.set(0, 0.95, 1.42); green.add(glass);
    const groof = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.18, 3.0), this.mat('#3f4e4d'));
    groof.position.y = 1.8; green.add(groof);
    const gGlow = makeGlowSprite('#7bf4d0', 4.4, 0.45); gGlow.position.set(0, 1.2, 1.7); green.add(gGlow);
    HQ.add(green);
    // 主窗：暖色灯光与舷窗
    for (let i = 0; i < 3; i++) {
      const w = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.72), this.mat('#ffd488', { emissive: 0xffb24e, emissiveIntensity: 1.5 }));
      w.position.set(-2.3 + i * 1.55, 1.9 - Math.abs(i - 1) * 0.22, 3.35); w.rotation.x = -0.1; HQ.add(w);
    }
    // 旧电台天线塔
    const tower = new THREE.Group();
    tower.position.set(-4.8, 0.4, -1.2);
    for (const sx of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.13, 8.6, 5), this.mat('#4a4a55'));
      leg.position.set(sx * 0.55, 4.3, 0); leg.rotation.z = sx * -0.09; tower.add(leg);
    }
    for (let i = 0; i < 4; i++) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(1.5 - i * 0.22, 0.08, 0.08), this.mat('#5d5965'));
      bar.position.y = 2.0 + i * 1.75; tower.add(bar);
    }
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.18, 7, 5), this.mat('#ffc56e', { emissive: 0xffaa45, emissiveIntensity: 2.4 }));
    beacon.position.y = 8.75; tower.add(beacon);
    const beaconGlow = makeGlowSprite('#ffc56e', 3.2, 0.85); beaconGlow.position.y = 8.75; tower.add(beaconGlow);
    HQ.add(tower);
    this.root.add(HQ);
    // 门前栈桥上的灯串
    for (let i = 0; i < 10; i++) {
      const a = i / 10 * TAU;
      this.lanternSpots.push({ x: fx - 1.5 + Math.cos(a) * 5.2, y: fy + 4.0 + Math.sin(a * 2) * 1.0, z: fz + 0.5 + Math.sin(a) * 4.4, size: 0.72, color: i % 4 === 0 ? '#ffd08a' : '#71ead8' });
    }
    // 水中的荧光浮标与破船片
    for (const [x, z] of [[-9, 2], [11, -16], [-11, -38], [10, -58], [-12, -78], [12, -103], [-10, -128]]) {
      this.lanternSpots.push({ x, y: this.course.waterY + 0.5, z, size: 1.0, color: '#69ead9' });
      const buoy = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.4, 0.8, 7), this.mat('#614c4e'));
      buoy.position.set(x, this.course.waterY + 0.25, z); this.root.add(buoy);
    }
  }

  _buildLightsProps() {
    // 在关键地点放少量真实点光，让灯果与信标有光晕温度
    const pts = [];
    const f = this.course.finish;
    pts.push([f.x, f.y + 3.4, f.z + 1.0, this.info.color, 26, 14]);
    const cps = this.course.checkpoints;
    if (cps[0]) pts.push([cps[0].x + 1.5, cps[0].y + 3, cps[0].z + 1, '#ffc875', 18, 12]);
    if (cps[1]) pts.push([cps[1].x + 1.5, cps[1].y + 3, cps[1].z + 1, '#ffc875', 16, 11]);
    for (const [x, y, z, c, i, d] of pts) {
      const l = new THREE.PointLight(c, i, d, 2.0);
      l.position.set(x, y, z);
      this.root.add(l);
    }
  }

  _buildParticles() {
    // 发光孢子 / 种絮 / 流萤：沿路径飘着
    const rnd = mulberry32(909 + this.course.id.length * 71);
    const n = 190;
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const seeds = [];
    const palette = this.course.id === 'drowned'
      ? ['#7bf1df', '#a9e6ff', '#ffb586', '#cf9aff']
      : ['#ffd187', '#ffb06a', '#ff8d7f', '#f0b2ff', '#87ead8'];
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const seg = this.course.centerline[Math.floor(rnd() * this.course.centerline.length)];
      const x = seg.x + (rnd() - 0.5) * 24;
      const z = seg.z + (rnd() - 0.5) * 14;
      const y = 4 + rnd() * 20;
      pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
      c.set(pick(palette, rnd));
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
      seeds.push({ x, y, z, ph: rnd() * TAU, sp: 0.25 + rnd() * 0.6, amp: 0.4 + rnd() * 1.4 });
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const mat = new THREE.PointsMaterial({
      size: 0.27, map: glowTexture(), vertexColors: true, transparent: true, opacity: 0.8,
      depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true, alphaTest: 0.02,
    });
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    this.root.add(points);
    this.sporeSeeds = seeds;
    this.sporePoints = points;

    // 灯果光晕点：合并成一个 Points（暖色 / 青色）
    const lpos = [], lcol = [];
    const lc = new THREE.Color();
    for (const l of this.lanternSpots) {
      lpos.push(l.x, l.y, l.z);
      lc.set(l.color); lcol.push(lc.r, lc.g, lc.b);
    }
    const lgeo = new THREE.BufferGeometry();
    lgeo.setAttribute('position', new THREE.Float32BufferAttribute(lpos, 3));
    lgeo.setAttribute('color', new THREE.Float32BufferAttribute(lcol, 3));
    const lmat = new THREE.PointsMaterial({ size: 1.4, map: glowTexture(), vertexColors: true, transparent: true, opacity: 0.72, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true });
    const lp = new THREE.Points(lgeo, lmat);
    lp.frustumCulled = false;
    this.root.add(lp);
    this.lanternPoints = lp;
    // 把灯果小光球加进 pool；已经 add 过的 mesh 忽略重复
    for (const l of this.lanternSpots) {
      if (!l._meshAdded && this.pools.lanternMesh.n < this.pools.lanternMesh.cap && l.size > 0.7) {
        this.pools.lanternMesh.add({ x: l.x, y: l.y, z: l.z, sx: 0.8, sy: 1.0, sz: 0.8 });
        l._meshAdded = true;
      }
    }
    this.pools.lanternMesh.finalize();
  }

  // ———————————————————— 状态接口 ————————————————————
  setCheckpointStates(nextIndex) {
    const now = '#ffd080', done = '#65e6d0', wait = '#8d77ac';
    this.cpStates.forEach((cp, i) => {
      const col = i < nextIndex ? done : i === nextIndex ? now : wait;
      cp.done = i < nextIndex;
      cp.flash = i === nextIndex ? 1 : 0;
      cp.ringMat.color.set(col);
      cp.lampMat.color.set(col);
      cp.lampMat.emissive.set(col);
      cp.lampMat.emissiveIntensity = cp.done ? 0.8 : i === nextIndex ? 1.6 : 0.4;
      cp.glow.material.color.set(col);
      cp.glow.material.opacity = cp.done ? 0.3 : i === nextIndex ? 0.85 : 0.3;
      cp.beam.material.color.set(col);
      cp.beam.material.opacity = cp.done ? 0.05 : i === nextIndex ? 0.17 : 0.05;
      cp.ring.scale.setScalar(1);
      cp.ring2.scale.setScalar(1);
    });
  }

  activateCheckpoint(index) {
    const cp = this.cpStates[index];
    if (cp) { cp.done = true; cp.flash = 1.6; cp.ring.scale.setScalar(1.55); cp.ring2.scale.setScalar(1.7); }
  }

  setFinishActive(active) {
    const f = this.finishState;
    if (!f) return;
    f.active = active;
    f.ringMat.color.set(active ? '#7ff4dc' : '#9a82b9');
    f.ringMat.opacity = active ? 0.9 : 0.35;
    f.beam.material.color.set(active ? '#7ff4dc' : '#9a82b9');
    f.beam.material.opacity = active ? 0.17 : 0.05;
    f.glow.material.opacity = active ? 0.55 : 0.12;
  }

  collectDew(id) {
    const d = this.dewStates.find((x) => x.data.id === id);
    if (!d || d.picked) return false;
    d.picked = true;
    d.group.visible = false;
    return true;
  }

  collectEcho() {
    if (!this.echoState || this.echoState.picked) return false;
    this.echoState.picked = true;
    this.echoState.group.visible = false;
    return true;
  }

  resetCollectibles() {
    for (const d of this.dewStates) { d.picked = false; d.group.visible = true; }
    if (this.echoState) { this.echoState.picked = false; this.echoState.group.visible = true; }
  }

  setNearAnchor(id) { this.nearAnchorId = id; }

  setSunTarget(x, y, z) {
    const p = this.pal;
    this.sun.position.set(x + p.sunDir[0] * 1.1, y + p.sunDir[1] * 1.1, z + p.sunDir[2] * 1.1);
    this.sun.target.position.set(x, y, z);
    this.sun.target.updateMatrixWorld();
    this.rim.position.set(x, y + 3.2, z + 2.5);
  }

  update(dt, camera, playerPos = null) {
    this.time += dt;
    const t = this.time;
    this.sky.uniforms.uTime.value = t;
    this.water.uniforms.uTime.value = t;
    if (camera) {
      this.sky.mesh.position.set(camera.position.x, 0, camera.position.z);
      this.moon.position.set(camera.position.x + 78, 102, camera.position.z - 250);
      this.sunHalo.position.set(camera.position.x + this.pal.sunDir[0] * 3.6, Math.max(24, this.pal.sunDir[1] * 2.2), camera.position.z + this.pal.sunDir[2] * 4.4);
    }
    if (playerPos) this.setSunTarget(playerPos.x, playerPos.y, playerPos.z);
    // 信标呼吸
    for (const cp of this.cpStates) {
      cp.lamp.rotation.y = t * 0.9;
      cp.lamp.position.y = 2.65 + Math.sin(t * 2.1 + cp.data.index) * 0.08;
      cp.ring.rotation.z = t * (cp.done ? 0.3 : 0.7);
      cp.ring2.rotation.z = -t * 0.4;
      if (cp.flash > 0) {
        cp.flash = Math.max(0, cp.flash - dt * 1.2);
        const k = 1 + cp.flash * 0.28;
        cp.ring.scale.setScalar(k); cp.ring2.scale.setScalar(1 + cp.flash * 0.35);
      }
      cp.glow.material.opacity += ((cp.done ? 0.22 : cp.data.index === this.cpStates.findIndex((c) => !c.done) ? 0.78 + Math.sin(t * 3) * 0.12 : 0.22) - cp.glow.material.opacity) * Math.min(1, dt * 5);
    }
    // 终点门旋转
    if (this.finishState) {
      const f = this.finishState;
      f.portal.rotation.z = t * 0.28;
      f.portal2.rotation.z = -t * 0.44;
      f.glow.scale.setScalar(7.2 + Math.sin(t * 1.7) * 0.7);
      f.portal.scale.setScalar(1 + Math.sin(t * 2.2) * 0.025);
    }
    // 烛苞
    for (const s of this.springStates) {
      const k = 1 + Math.sin(t * 3.2 + s.data.x) * 0.06;
      s.group.scale.set(1, k, 1);
      s.cap.position.y = 0.38 + Math.sin(t * 3.2 + s.data.x) * 0.025;
    }
    // 藤环
    for (const a of this.anchorStates) {
      const hot = a.data.id === this.nearAnchorId;
      a.group.position.y = a.baseY + Math.sin(t * 1.9 + a.data.x) * 0.12;
      a.ring.rotation.z = t * 0.55;
      const target = hot ? 1.22 : 1;
      a.group.scale.x += (target - a.group.scale.x) * Math.min(1, dt * 8);
      a.group.scale.y = a.group.scale.z = a.group.scale.x;
      a.glow.material.opacity = hot ? 0.95 + Math.sin(t * 7) * 0.05 : 0.6;
    }
    // 潮露与回声
    for (const d of this.dewStates) {
      if (d.picked) continue;
      d.group.position.y = d.baseY + Math.sin(t * 2.2 + d.data.x * 0.7) * 0.16;
      d.drop.rotation.y = t * 1.8;
      d.halo.scale.setScalar(1.65 + Math.sin(t * 3.1 + d.data.z) * 0.22);
    }
    if (this.echoState && !this.echoState.picked) {
      const e = this.echoState;
      e.group.position.y = e.baseY + Math.sin(t * 1.5) * 0.16;
      e.swirl.rotation.z = t * 0.5; e.swirl2.rotation.z = -t * 0.7;
      e.rock.rotation.y = Math.sin(t * 0.5) * 0.16;
      e.glow.scale.setScalar(3.4 + Math.sin(t * 2.3) * 0.35);
    }
    // 孢子微动
    if (this.sporePoints) {
      const arr = this.sporePoints.geometry.attributes.position.array;
      for (let i = 0; i < this.sporeSeeds.length; i++) {
        const s = this.sporeSeeds[i];
        arr[i * 3] = s.x + Math.sin(t * s.sp + s.ph) * s.amp;
        arr[i * 3 + 1] = s.y + Math.sin(t * s.sp * 0.7 + s.ph * 2) * s.amp * 0.6 + (t * 0.12 * s.sp) % 2.0;
        arr[i * 3 + 2] = s.z + Math.cos(t * s.sp * 0.8 + s.ph) * s.amp * 0.7;
      }
      this.sporePoints.geometry.attributes.position.needsUpdate = true;
      this.sporePoints.material.opacity = 0.68 + Math.sin(t * 0.8) * 0.14;
    }
  }

  dispose() {
    // 共享材质缓存只清一次
    this.root.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
    });
    for (const m of this.mats.values()) m.dispose();
    if (this.water) this.water.mesh.material.dispose();
    if (this.sky) this.sky.mesh.material.dispose();
    this.scene.remove(this.root);
    this.scene.remove(this.hemi); this.scene.remove(this.sun); this.scene.remove(this.sun.target); this.scene.remove(this.rim); this.scene.remove(this.ambient);
    this.scene.fog = null;
  }
}

function rndAngle(id, i) {
  let h = 0;
  for (let k = 0; k < id.length; k++) h = (h * 31 + id.charCodeAt(k)) >>> 0;
  return ((h % 360) + i * 137) * Math.PI / 180;
}
