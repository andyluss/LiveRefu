// 盐垭城 3D：天穹、双月、台地、盐镜滩、植被与「天时」大气系统。
// 十二旬有各自的颜色：初霜的暮蓝、长昼的白热、双月夜、盐尘暴、盐雨、熄灯夜与潮生祭的鱼白。
import * as THREE from '../../../vendor/three.module.js';
import {
  TAU, makeRng, rr, lerp, clamp, smoothstep, fbm, tint,
  GeoBag, box, cyl, cone, sphere, ico, dodeca,
  createRadialTexture, createCloudTexture, createMoonTexture,
  createWaterMaterial, makeSpriteMaterial,
} from './util.js';

export const SUN_DIR = new THREE.Vector3(-0.72, 0.115, -0.56).normalize();

export const ATMOSPHERES = {
  dusk: {
    top: '#0e1028', mid: '#352b4d', horizon: '#f0a05e', fog: '#b77952', fogDensity: 0.0087,
    sun: '#ffb570', sunIntensity: 3.45, hemiSky: '#f3b486', hemiGround: '#241c35', hemi: 0.74,
    ambient: '#53384a', ambientIntensity: 0.34, star: 0.36, moon: 0.72, cloud: 0.52,
    dust: 0.36, rain: 0, wind: 0.7, exposure: 1.03, lantern: 1.0,
  },
  golden: {
    top: '#19162d', mid: '#563a43', horizon: '#ffae64', fog: '#c58556', fogDensity: 0.0105,
    sun: '#ffc687', sunIntensity: 3.35, hemiSky: '#ffc08a', hemiGround: '#332638', hemi: 1.02,
    ambient: '#5f3e45', ambientIntensity: 0.42, star: 0.2, moon: 0.42, cloud: 0.56,
    dust: 0.3, rain: 0, wind: 0.6, exposure: 1.02, lantern: 1.06,
  },
  wind: {
    top: '#1e1b29', mid: '#5e443f', horizon: '#e7a069', fog: '#bd8c63', fogDensity: 0.0145,
    sun: '#ffc38a', sunIntensity: 2.55, hemiSky: '#ffc08b', hemiGround: '#3a2b34', hemi: 0.96,
    ambient: '#684a48', ambientIntensity: 0.44, star: 0.18, moon: 0.4, cloud: 0.62,
    dust: 0.8, rain: 0, wind: 2.4, exposure: 0.97, lantern: 1.08,
  },
  hot: {
    top: '#28202a', mid: '#6c4c3c', horizon: '#ffd18a', fog: '#d5a36e', fogDensity: 0.0115,
    sun: '#ffe3ad', sunIntensity: 3.6, hemiSky: '#ffe0b2', hemiGround: '#4b3831', hemi: 1.28,
    ambient: '#7b5a46', ambientIntensity: 0.5, star: 0.05, moon: 0.16, cloud: 0.28,
    dust: 0.55, rain: 0, wind: 0.65, exposure: 1.03, lantern: 0.86,
  },
  doublemoon: {
    top: '#080b1d', mid: '#1a2144', horizon: '#5e4d68', fog: '#333149', fogDensity: 0.0115,
    sun: '#a4b7dd', sunIntensity: 1.2, hemiSky: '#8e9ed0', hemiGround: '#1a1829', hemi: 0.82,
    ambient: '#3e3e60', ambientIntensity: 0.46, star: 1.0, moon: 1.0, cloud: 0.3,
    dust: 0.14, rain: 0, wind: 0.45, exposure: 1.13, lantern: 1.3,
  },
  storm: {
    top: '#2b1d19', mid: '#6c3c2b', horizon: '#d88b4f', fog: '#a96844', fogDensity: 0.032,
    sun: '#e9a66d', sunIntensity: 1.45, hemiSky: '#dfaa7c', hemiGround: '#402a25', hemi: 0.93,
    ambient: '#785040', ambientIntensity: 0.5, star: 0, moon: 0, cloud: 0.82,
    dust: 1.0, rain: 0, wind: 3.0, exposure: 0.92, lantern: 1.16,
  },
  rain: {
    top: '#18212c', mid: '#3b4a55', horizon: '#aa8d77', fog: '#847b72', fogDensity: 0.0165,
    sun: '#d7c2a0', sunIntensity: 1.85, hemiSky: '#c4c2b9', hemiGround: '#3b3332', hemi: 0.95,
    ambient: '#5f5c59', ambientIntensity: 0.46, star: 0.08, moon: 0.16, cloud: 0.78,
    dust: 0.04, rain: 0.9, wind: 1.2, exposure: 0.97, lantern: 1.22,
  },
  night: {
    top: '#050712', mid: '#0f132c', horizon: '#2e2c52', fog: '#25233b', fogDensity: 0.0155,
    sun: '#8798c4', sunIntensity: 0.82, hemiSky: '#7c8bb8', hemiGround: '#171627', hemi: 0.68,
    ambient: '#323556', ambientIntensity: 0.42, star: 1.0, moon: 0.28, cloud: 0.22,
    dust: 0.08, rain: 0, wind: 0.5, exposure: 1.18, lantern: 1.5,
  },
  dawn: {
    top: '#101b30', mid: '#4b435f', horizon: '#f0ba86', fog: '#b29384', fogDensity: 0.0115,
    sun: '#ffd3a1', sunIntensity: 2.6, hemiSky: '#ffd1a9', hemiGround: '#342b38', hemi: 0.94,
    ambient: '#5e4d5a', ambientIntensity: 0.44, star: 0.16, moon: 0.3, cloud: 0.48,
    dust: 0.2, rain: 0, wind: 0.55, exposure: 1.0, lantern: 0.9,
  },
};

const COLOR_KEYS = ['top', 'mid', 'horizon', 'fog', 'sun', 'hemiSky', 'hemiGround', 'ambient'];
const NUM_KEYS = ['fogDensity', 'sunIntensity', 'hemi', 'ambientIntensity', 'star', 'moon', 'cloud', 'dust', 'rain', 'wind', 'exposure', 'lantern'];

export const TURN_ATMOSPHERE = {
  1: 'dusk', 2: 'dusk', 3: 'golden', 4: 'wind', 5: 'hot', 6: 'hot',
  7: 'doublemoon', 8: 'storm', 9: 'rain', 10: 'golden', 11: 'night', 12: 'dawn',
};

export function terrainHeight(x, z) {
  const r = Math.hypot(x, z);
  const rim = smoothstep(21, 37, r);
  const rolling = (fbm(x * 0.075 + 3.1, z * 0.075 + 8.4, 4, 51) - 0.5) * 2;
  let h = 0.015;
  if (r > 12.5) {
    const t = smoothstep(12.5, 21, r);
    h += t * (0.5 + 1.3 * rolling) + rim * (1.1 + 3.4 * (0.55 + 0.45 * fbm(x * 0.045, z * 0.045, 3, 83)));
  }
  // 西北角压平一片「盐镜滩」
  const lakeD = Math.hypot((x + 19) / 10.5, (z + 12.5) / 6.2);
  const lakeMask = 1 - smoothstep(0.82, 1.08, lakeD);
  h = lerp(h, 0.025, lakeMask * 0.94);
  return h;
}

function buildTerrainGeometry() {
  const size = 86, seg = 104;
  const step = size / seg;
  const half = size / 2;
  const positions = [], colors = [];
  const cA = new THREE.Color('#c87a47'); // 赭橙
  const cB = new THREE.Color('#da9560'); // 浅赭
  const cC = new THREE.Color('#a65b39'); // 赤陶暗部
  const cD = new THREE.Color('#e9bb83'); // 奶油沙
  const cE = new THREE.Color('#b7653d');
  const tmp = new THREE.Color();

  const hAt = (x, z) => terrainHeight(x, z);
  const faceColor = (x, z, y) => {
    const n1 = fbm(x * 0.13 + 2, z * 0.13 + 9, 3, 101);
    const n2 = fbm(x * 0.34 + 4, z * 0.34 + 2, 2, 23);
    tmp.copy(cA).lerp(cB, clamp(n1 * 1.3 - 0.1, 0, 1));
    if (n2 > 0.63) tmp.lerp(cD, (n2 - 0.63) * 1.8);
    if (n2 < 0.35) tmp.lerp(cC, (0.35 - n2) * 1.6);
    if (y > 2.2) tmp.lerp(cE, clamp((y - 2.2) / 9, 0, 0.65));
    const r = Math.hypot(x, z);
    if (r > 25) tmp.lerp(cD, clamp((r - 25) / 30, 0, 0.35));
    // 盐镜滩的边缘泛白
    const lakeD = Math.hypot((x + 19) / 10.5, (z + 12.5) / 6.2);
    if (lakeD < 1.2) tmp.lerp(new THREE.Color('#efd4ae'), clamp((1.2 - lakeD) * 1.2, 0, 0.75));
    return tmp;
  };

  for (let j = 0; j < seg; j++) {
    for (let i = 0; i < seg; i++) {
      const x0 = -half + i * step, x1 = x0 + step;
      const z0 = -half + j * step, z1 = z0 + step;
      const h00 = hAt(x0, z0), h10 = hAt(x1, z0), h01 = hAt(x0, z1), h11 = hAt(x1, z1);
      // 三角 1
      const tri1 = [[x0, h00, z0], [x0, h01, z1], [x1, h10, z0]];
      const tri2 = [[x1, h10, z0], [x0, h01, z1], [x1, h11, z1]];
      for (const tri of [tri1, tri2]) {
        const cx = (tri[0][0] + tri[1][0] + tri[2][0]) / 3;
        const cz = (tri[0][2] + tri[1][2] + tri[2][2]) / 3;
        const cy = (tri[0][1] + tri[1][1] + tri[2][1]) / 3;
        const col = faceColor(cx, cz, cy).clone();
        // 每个面一点手工色差
        const jit = 0.94 + 0.12 * fbm(cx * 1.9 + 11, cz * 1.9 + 4, 1, 5);
        col.multiplyScalar(jit);
        for (const v of tri) {
          positions.push(v[0], v[1], v[2]);
          colors.push(col.r, col.g, col.b);
        }
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

function addMesa(bag, rng, x, z, w, h, opts = {}) {
  // 风蚀台地：几层不规则收分的岩体 + 山脚碎石，避免「蛋糕叠层」感。
  const base = terrainHeight(x, z) - 2.2;
  const levels = opts.levels || 3;
  const seg = opts.seg || 7;
  const palette = ['#8e5038', '#a45a3d', '#b96a45', '#cb7f51', '#dd9a65', '#ecc18d'];
  const ry = rng() * TAU;
  const widths = levels >= 4 ? [1, 0.77, 0.53, 0.31] : [1, 0.66, 0.38];
  const heights = levels >= 4 ? [0.6, 0.22, 0.115, 0.06] : [0.68, 0.24, 0.08];
  let y = base;
  for (let l = 0; l < levels; l++) {
    const rw = w * widths[l];
    const rh = h * heights[l];
    const ox = rr(rng, -0.34, 0.34) * (l ? 1.2 : 0.3);
    const oz = rr(rng, -0.3, 0.3) * (l ? 1.0 : 0.2);
    const ryy = ry + l * 0.55;
    cyl(bag, palette[l + 1], rw * rr(rng, 0.86, 0.97), rw * rr(rng, 1.05, 1.19), rh, x + ox, y + rh / 2, z + oz, {
      seg, ry: ryy, scale: [1, 1, rr(rng, 0.68, 0.96)],
    });
    // 一条较亮的岩层
    cyl(bag, palette[Math.min(l + 3, palette.length - 1)], rw * 0.9, rw * 1.02, Math.min(0.26, rh * 0.16), x + ox, y + rh * 0.86, z + oz, {
      seg, ry: ryy, scale: [1, 1, rr(rng, 0.68, 0.96)],
    });
    y += rh * 0.9;
  }
  // 平顶（浅色盐壳）
  const topW = w * (levels >= 4 ? 0.27 : 0.34);
  cyl(bag, '#e7b681', topW, topW * 1.25, 0.42, x + rr(rng, -0.4, 0.4), y + 0.04, z + rr(rng, -0.3, 0.3), { seg: 6, ry: ry, scale: [1, 1, 0.78] });
  if (opts.spire) {
    cone(bag, '#cf8657', topW * 0.5, 1.5 + rng() * 1.5, x + rr(rng, -0.5, 0.5), y + 0.95, z + rr(rng, -0.4, 0.4), { seg: 5, ry: rng() * TAU });
  }
  // 山脚崩落的石块
  for (let k = 0; k < 4; k++) {
    const a = rng() * TAU, rad = w * rr(rng, 0.85, 1.25);
    const s = rr(rng, 0.5, 1.15);
    dodeca(bag, tint(palette[2 + (k % 2)], rng, 0.08), s, x + Math.cos(a) * rad, terrainHeight(x + Math.cos(a) * rad, z + Math.sin(a) * rad) + s * 0.35, z + Math.sin(a) * rad, {
      rx: rng() * 2, ry: rng() * 3, scale: [1.1, 0.75, 1.0],
    });
  }
}

function addTuft(bag, rng, x, z, scale = 1) {
  const y = terrainHeight(x, z);
  const n = 4 + Math.floor(rng() * 4);
  const colors = ['#c2a163', '#a89056', '#d9bb7a', '#9c814c', '#b89b5d'];
  for (let i = 0; i < n; i++) {
    const a = rng() * TAU;
    const r = rng() * 0.22 * scale;
    const h = rr(rng, 0.36, 0.9) * scale;
    cone(bag, colors[i % colors.length], rr(rng, 0.035, 0.07) * scale, h, x + Math.cos(a) * r, y + h / 2, z + Math.sin(a) * r, {
      seg: 3, rx: rr(rng, -0.22, 0.22), rz: rr(rng, -0.22, 0.22), ry: rng() * TAU,
    });
  }
}

function addBush(bag, rng, x, z, scale = 1) {
  const y = terrainHeight(x, z);
  for (let i = 0; i < 4; i++) {
    ico(bag, tint(i % 2 ? '#8c8652' : '#a0945e', rng, 0.12), rr(rng, 0.35, 0.62) * scale,
      x + rr(rng, -0.4, 0.4) * scale, y + rr(rng, 0.2, 0.45) * scale, z + rr(rng, -0.4, 0.4) * scale, {
        detail: 0, rx: rng() * 3, ry: rng() * 3, scale: [1.15, 0.75, 1.0],
      });
  }
}

export function createEnvironment(scene, { matteBag, glowBag }) {
  const rng = makeRng(21301);
  const root = new THREE.Group();
  root.name = 'xirang-environment';
  scene.add(root);

  // ---- 天穹 ----
  const skyUniforms = {
    uTop: { value: new THREE.Color(ATMOSPHERES.dusk.top) },
    uMid: { value: new THREE.Color(ATMOSPHERES.dusk.mid) },
    uHorizon: { value: new THREE.Color(ATMOSPHERES.dusk.horizon) },
    uSunColor: { value: new THREE.Color(ATMOSPHERES.dusk.sun) },
    uSunDir: { value: SUN_DIR.clone() },
    uTime: { value: 0 },
    uSunPow: { value: 320.0 },
  };
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: skyUniforms,
    vertexShader: /* glsl */`
      varying vec3 vDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vDir = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
        gl_Position.z = gl_Position.w;
      }
    `,
    fragmentShader: /* glsl */`
      uniform vec3 uTop, uMid, uHorizon, uSunColor, uSunDir;
      uniform float uTime, uSunPow;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y, -0.08, 1.0);
        vec3 col = mix(uHorizon, uMid, smoothstep(-0.025, 0.115, h));
        col = mix(col, uTop, smoothstep(0.065, 0.33, h));
        // 高空的一点冷色过渡，让天有层次
        col = mix(col, uTop * 1.12 + vec3(0.012, 0.010, 0.030), smoothstep(0.62, 1.0, h) * 0.6);
        vec3 sd = normalize(uSunDir);
        float s = max(dot(d, sd), 0.0);
        col += uSunColor * pow(s, uSunPow) * 4.0;
        col += uSunColor * pow(s, 96.0) * 0.34;
        col += uSunColor * pow(s, 14.0) * 0.11;
        // 贴近地平线的暖霾
        col += uHorizon * 0.15 * exp(-max(h, 0.0) * 13.0);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(165, 48, 24), skyMat);
  sky.frustumCulled = false;
  sky.renderOrder = -20;
  root.add(sky);

  // ---- 星星 ----
  const starTex = createRadialTexture(64, [[0, 1], [0.24, 0.82], [0.58, 0.22], [1, 0]]);
  function makeStars(count, size, seed) {
    const r = makeRng(seed);
    const pos = [];
    for (let i = 0; i < count; i++) {
      const az = r() * TAU;
      const y = 0.06 + Math.pow(r(), 0.72) * 0.94;
      const rad = Math.sqrt(Math.max(0, 1 - y * y));
      pos.push(Math.cos(az) * rad * 138, y * 138 + 5, Math.sin(az) * rad * 138);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const m = new THREE.PointsMaterial({
      map: starTex, size, sizeAttenuation: false, transparent: true, opacity: 0.5,
      depthWrite: false, blending: THREE.AdditiveBlending, color: '#ffe9cf', fog: false,
      alphaTest: 0.02,
    });
    const p = new THREE.Points(g, m);
    p.frustumCulled = false;
    p.renderOrder = -18;
    return p;
  }
  const starsNear = makeStars(210, 2.1, 901);
  const starsFar = makeStars(480, 1.15, 902);
  root.add(starsNear, starsFar);

  // ---- 双月 ----
  const moonGroup = new THREE.Group();
  root.add(moonGroup);
  const saltMoonMat = new THREE.MeshBasicMaterial({ map: createMoonTexture('#f6d9a8', '#bd8a5d', 3), transparent: true, opacity: 0.72, fog: false, toneMapped: false, depthWrite: false });
  const bellMoonMat = new THREE.MeshBasicMaterial({ map: createMoonTexture('#b8c6bc', '#6f837f', 8), transparent: true, opacity: 0.72, fog: false, toneMapped: false, depthWrite: false });
  const saltMoon = new THREE.Mesh(new THREE.SphereGeometry(7.4, 40, 24), saltMoonMat);
  saltMoon.position.set(-69, 22, -57);
  saltMoon.renderOrder = -17;
  const bellMoon = new THREE.Mesh(new THREE.SphereGeometry(3.0, 28, 18), bellMoonMat);
  bellMoon.position.set(-24, 23.6, -86);
  bellMoon.renderOrder = -17;
  saltMoon.frustumCulled = false; bellMoon.frustumCulled = false;
  moonGroup.add(saltMoon, bellMoon);

  const moonGlowTex = createRadialTexture(128, [[0, 0.9], [0.22, 0.42], [0.58, 0.12], [1, 0]]);
  const saltHalo = new THREE.Sprite(new THREE.SpriteMaterial({ map: moonGlowTex, color: '#ffd9a0', transparent: true, opacity: 0.28, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, fog: false }));
  saltHalo.scale.set(42, 42, 1); saltHalo.position.copy(saltMoon.position); saltHalo.renderOrder = -19;
  const bellHalo = new THREE.Sprite(new THREE.SpriteMaterial({ map: moonGlowTex, color: '#9fd0cd', transparent: true, opacity: 0.18, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, fog: false }));
  bellHalo.scale.set(19, 19, 1); bellHalo.position.copy(bellMoon.position); bellHalo.renderOrder = -19;
  moonGroup.add(saltHalo, bellHalo);

  // ---- 云 ----
  const cloudTextures = [createCloudTexture(5), createCloudTexture(14), createCloudTexture(27)];
  const cloudDefs = [
    [-58, 37, -66, 62, 0.42, 0], [-20, 30, -90, 82, 0.34, 1], [28, 34, -94, 76, 0.36, 2],
    [72, 31, -52, 58, 0.3, 0], [-82, 26, -22, 52, 0.26, 1], [64, 25, 4, 46, 0.18, 2],
    [-6, 48, -108, 98, 0.3, 1], [38, 52, -114, 66, 0.22, 0],
  ];
  const clouds = cloudDefs.map(([x, y, z, s, o, k], i) => {
    const mat = new THREE.SpriteMaterial({
      map: cloudTextures[k], color: '#ffc492', transparent: true, opacity: 0.0001,
      depthWrite: false, depthTest: true, fog: false, blending: THREE.NormalBlending, rotation: rr(rng, -0.08, 0.08),
    });
    const sp = new THREE.Sprite(mat);
    sp.position.set(x, y, z);
    sp.scale.set(s, s * 0.36, 1);
    sp.userData = { baseX: x, baseO: o, phase: i * 1.7, speed: 0.22 + rng() * 0.22 };
    sp.renderOrder = -16;
    root.add(sp);
    return sp;
  });

  // 太阳的屏幕辉光（在天空中叠一层柔光）
  const sunPos = SUN_DIR.clone().multiplyScalar(128).add(new THREE.Vector3(0, 4, 0));
  const sunGlow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: createRadialTexture(128, [[0, 1], [0.16, 0.7], [0.42, 0.24], [1, 0]]),
    color: '#ffc07a', transparent: true, opacity: 0.75, depthWrite: false, depthTest: false,
    blending: THREE.AdditiveBlending, fog: false, toneMapped: false,
  }));
  sunGlow.position.copy(sunPos);
  sunGlow.scale.set(13, 13, 1);
  sunGlow.renderOrder = -19;
  root.add(sunGlow);

  // ---- 地形 ----
  const terrain = new THREE.Mesh(
    buildTerrainGeometry(),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.97, metalness: 0, flatShading: true }),
  );
  terrain.receiveShadow = true;
  terrain.castShadow = false;
  terrain.name = 'xirang-terrain';
  root.add(terrain);

  // ---- 盐镜滩（薄薄的一层卤水，反射天色） ----
  const saltFlatMat = createWaterMaterial({
    deep: '#b98a62', shallow: '#f6dcb0', sky: '#ffe2a8', gloss: 0.62, scale: 2.2, flow: 0.12, opacity: 1.0,
  });
  saltFlatMat.depthWrite = false;
  saltFlatMat.polygonOffsetFactor = -1;
  const saltFlat = new THREE.Mesh(new THREE.CircleGeometry(1, 48), saltFlatMat);
  saltFlat.rotation.x = -Math.PI / 2;
  saltFlat.scale.set(10.0, 6.1, 1);
  saltFlat.position.set(-19, 0.065, -12.5);
  saltFlat.renderOrder = 1;
  root.add(saltFlat);
  // 白色盐壳边
  const saltCrust = new THREE.Mesh(
    new THREE.RingGeometry(0.92, 1.07, 48),
    new THREE.MeshStandardMaterial({ color: '#f1d5aa', roughness: 0.92, metalness: 0 }),
  );
  saltCrust.rotation.x = -Math.PI / 2;
  saltCrust.scale.set(10.3, 6.35, 1);
  saltCrust.position.set(-19, 0.075, -12.5);
  saltCrust.receiveShadow = true;
  root.add(saltCrust);

  // ---- 台地与远山 ----
  addMesa(matteBag, rng, -29, -21, 7.0, 10.8, { levels: 4, seg: 7, spire: true });
  addMesa(matteBag, rng, -18, -32, 5.6, 7.8, { levels: 3, seg: 6 });
  addMesa(matteBag, rng, -1, -38, 8.2, 10.8, { levels: 4, seg: 8, spire: true });
  addMesa(matteBag, rng, 17, -34, 5.8, 7.5, { levels: 3, seg: 6 });
  addMesa(matteBag, rng, 32, -25, 7.6, 11.2, { levels: 4, seg: 7, spire: true });
  addMesa(matteBag, rng, 42, -8, 5.4, 7.0, { levels: 3, seg: 6 });
  addMesa(matteBag, rng, 38, 17, 5.0, 6.3, { levels: 3, seg: 6 });
  addMesa(matteBag, rng, -38, 3, 5.5, 7.4, { levels: 3, seg: 6 });
  addMesa(matteBag, rng, -26, 24, 5.0, 6.0, { levels: 2, seg: 5 });
  // 近处的小岩脊，丰富层次
  addMesa(matteBag, rng, 16, 15, 2.2, 2.7, { levels: 2, seg: 5 });
  addMesa(matteBag, rng, -12, 13.5, 1.6, 2.0, { levels: 2, seg: 5 });

  // 零散的岩石
  for (let i = 0; i < 58; i++) {
    const a = rng() * TAU;
    const r = rr(rng, 11.5, 33);
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (Math.hypot((x + 19) / 10.5, (z + 12.5) / 6.2) < 1.05) continue;
    const y = terrainHeight(x, z);
    const s = rr(rng, 0.28, 1.25);
    dodeca(matteBag, tint(rng() > 0.5 ? '#b36c48' : '#cb8558', rng, 0.1), s, x, y + s * 0.35, z, {
      rx: rng() * 2, ry: rng() * 3, rz: rng() * 2, scale: [rr(rng, 0.8, 1.7), rr(rng, 0.55, 1.0), rr(rng, 0.8, 1.6)],
    });
  }
  // 耐盐的草丛与灌丛（暖金与灰绿，不抢眼）
  for (let i = 0; i < 105; i++) {
    const a = rng() * TAU;
    const r = rr(rng, 10.8, 29);
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (Math.hypot((x + 19) / 10.5, (z + 12.5) / 6.2) < 1.1) continue;
    if (rng() > 0.72) addBush(matteBag, rng, x, z, rr(rng, 0.65, 1.15));
    else addTuft(matteBag, rng, x, z, rr(rng, 0.78, 1.35));
  }

  // ---- 光 ----
  const hemi = new THREE.HemisphereLight(ATMOSPHERES.dusk.hemiSky, ATMOSPHERES.dusk.hemiGround, ATMOSPHERES.dusk.hemi);
  scene.add(hemi);
  const ambient = new THREE.AmbientLight(ATMOSPHERES.dusk.ambient, ATMOSPHERES.dusk.ambientIntensity);
  scene.add(ambient);

  const sunLight = new THREE.DirectionalLight(ATMOSPHERES.dusk.sun, ATMOSPHERES.dusk.sunIntensity);
  sunLight.position.copy(SUN_DIR).multiplyScalar(46).add(new THREE.Vector3(0, 2.0, 0));
  sunLight.target.position.set(0, 0.8, 0);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.left = -22;
  sunLight.shadow.camera.right = 22;
  sunLight.shadow.camera.top = 22;
  sunLight.shadow.camera.bottom = -22;
  sunLight.shadow.camera.near = 8;
  sunLight.shadow.camera.far = 96;
  sunLight.shadow.bias = -0.0004;
  sunLight.shadow.normalBias = 0.035;
  sunLight.shadow.radius = 3.5;
  scene.add(sunLight, sunLight.target);

  // 背光面的冷色补光，让橙色里有一点青
  const fill = new THREE.DirectionalLight('#6e86b5', 0.38);
  fill.position.set(22, 12, 26);
  scene.add(fill);

  scene.fog = new THREE.FogExp2(ATMOSPHERES.dusk.fog, ATMOSPHERES.dusk.fogDensity);

  // ---- 盐尘粒子 ----
  const dustCount = 260;
  const dustGeo = new THREE.BufferGeometry();
  const dustPos = new Float32Array(dustCount * 3);
  const dustMeta = [];
  const dr = makeRng(771);
  for (let i = 0; i < dustCount; i++) {
    const a = dr() * TAU, r = 2 + Math.pow(dr(), 0.7) * 22;
    dustPos[i * 3] = Math.cos(a) * r;
    dustPos[i * 3 + 1] = 0.25 + dr() * 10.5;
    dustPos[i * 3 + 2] = Math.sin(a) * r;
    dustMeta.push({ phase: dr() * TAU, speed: 0.3 + dr() * 0.8, amp: 0.4 + dr() * 1.4 });
  }
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dustMat = new THREE.PointsMaterial({
    map: starTex, size: 0.34, sizeAttenuation: true, transparent: true, opacity: 0.0,
    depthWrite: false, blending: THREE.AdditiveBlending, color: '#ffd5a3', fog: false, alphaTest: 0.01,
  });
  const dust = new THREE.Points(dustGeo, dustMat);
  dust.frustumCulled = false;
  dust.renderOrder = 5;
  root.add(dust);

  // ---- 盐雨 ----
  const rainCount = 420;
  const rainGeo = new THREE.BufferGeometry();
  const rainPos = new Float32Array(rainCount * 6);
  const rainSeed = [];
  const rn = makeRng(912);
  for (let i = 0; i < rainCount; i++) {
    const x = rr(rn, -17, 19), z = rr(rn, -15, 17), y = rr(rn, 1.0, 22);
    const len = rr(rn, 0.5, 1.15);
    rainPos[i * 6] = x; rainPos[i * 6 + 1] = y; rainPos[i * 6 + 2] = z;
    rainPos[i * 6 + 3] = x - 0.18; rainPos[i * 6 + 4] = y + len; rainPos[i * 6 + 5] = z + 0.07;
    rainSeed.push({ speed: rr(rn, 12, 21), len, x, z, y });
  }
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
  const rainMat = new THREE.LineBasicMaterial({ color: '#dceceb', transparent: true, opacity: 0, depthWrite: false, fog: false });
  const rain = new THREE.LineSegments(rainGeo, rainMat);
  rain.frustumCulled = false;
  rain.visible = false;
  rain.renderOrder = 8;
  root.add(rain);

  // ---- 大气状态（平滑过渡） ----
  const current = {
    colors: {}, numbers: {}, target: null,
  };
  function setAtmosphere(name, immediate = false) {
    const a = ATMOSPHERES[name] || ATMOSPHERES.dusk;
    if (!current.target) {
      for (const k of COLOR_KEYS) current.colors[k] = new THREE.Color(a[k]);
      for (const k of NUM_KEYS) current.numbers[k] = a[k];
    }
    current.targetName = name;
    current.target = a;
    if (immediate) {
      for (const k of COLOR_KEYS) current.colors[k].set(a[k]);
      for (const k of NUM_KEYS) current.numbers[k] = a[k];
      applyAtmosphere();
    }
  }
  function applyAtmosphere() {
    const c = current.colors, n = current.numbers;
    skyUniforms.uTop.value.copy(c.top);
    skyUniforms.uMid.value.copy(c.mid);
    skyUniforms.uHorizon.value.copy(c.horizon);
    skyUniforms.uSunColor.value.copy(c.sun);
    scene.fog.color.copy(c.fog);
    scene.fog.density = n.fogDensity;
    sunLight.color.copy(c.sun);
    sunLight.intensity = n.sunIntensity;
    hemi.color.copy(c.hemiSky);
    hemi.groundColor.copy(c.hemiGround);
    hemi.intensity = n.hemi;
    ambient.color.copy(c.ambient);
    ambient.intensity = n.ambientIntensity;
    starsNear.material.opacity = 0.6 * n.star;
    starsFar.material.opacity = 0.5 * n.star;
    saltMoonMat.opacity = n.moon; bellMoonMat.opacity = n.moon;
    saltHalo.material.opacity = 0.3 * n.moon; bellHalo.material.opacity = 0.2 * n.moon;
    sunGlow.material.opacity = 0.5 * clamp(n.sunIntensity / 3.1, 0, 1.3);
    sunGlow.material.color.copy(c.sun);
    dustMat.opacity = 0.55 * n.dust;
    dust.visible = n.dust > 0.02;
    rainMat.opacity = 0.42 * n.rain;
    rain.visible = n.rain > 0.02;
    for (const cl of clouds) cl.material.opacity = cl.userData.baseO * n.cloud;
  }
  setAtmosphere('dusk', true);

  let clock = 0;
  function update(time, dt) {
    clock = time;
    skyUniforms.uTime.value = time;
    saltFlatMat.uniforms.uTime.value = time;
    // 缓慢过渡到目标氛围
    if (current.target) {
      const a = current.target;
      const k = 1 - Math.exp(-dt * 0.9);
      for (const key of COLOR_KEYS) current.colors[key].lerp(new THREE.Color(a[key]), k);
      for (const key of NUM_KEYS) current.numbers[key] += (a[key] - current.numbers[key]) * k;
      applyAtmosphere();
    }
    // 星点呼吸
    starsNear.material.opacity = 0.6 * current.numbers.star * (0.9 + 0.1 * Math.sin(time * 0.8));
    // 月亮极缓漂移
    saltMoon.position.x = -69 + Math.sin(time * 0.035) * 1.1;
    saltMoon.position.y = 22 + Math.cos(time * 0.03) * 0.6;
    saltHalo.position.copy(saltMoon.position);
    bellMoon.position.x = -24 + Math.sin(time * 0.05 + 1) * 0.8;
    bellHalo.position.copy(bellMoon.position);
    // 云漂
    for (const cl of clouds) {
      const u = cl.userData;
      cl.position.x = u.baseX + Math.sin(time * u.speed * 0.12 + u.phase) * 4.5 + time * 0.045;
    }
    // 盐尘
    if (dust.visible) {
      const arr = dustGeo.getAttribute('position');
      const wind = current.numbers.wind;
      for (let i = 0; i < dustCount; i++) {
        const m = dustMeta[i];
        let x = arr.getX(i) + dt * (0.25 + wind * 0.85) * (0.4 + m.speed * 0.5);
        let y = arr.getY(i) + Math.sin(time * m.speed + m.phase) * dt * 0.38;
        if (x > 24) x -= 46;
        arr.setX(i, x); arr.setY(i, y);
      }
      arr.needsUpdate = true;
    }
    // 盐雨
    if (rain.visible) {
      const arr = rainGeo.getAttribute('position');
      const wind = current.numbers.wind;
      for (let i = 0; i < rainCount; i++) {
        const m = rainSeed[i];
        m.y -= dt * m.speed * (0.7 + current.numbers.rain * 0.6);
        m.x += dt * wind * 0.65;
        if (m.y < 0.3) { m.y = 15 + (i % 7); m.x = -17 + ((i * 37) % 360) / 10; m.z = -15 + ((i * 53) % 320) / 10; }
        arr.setXYZ(i * 2, m.x, m.y, m.z);
        arr.setXYZ(i * 2 + 1, m.x - 0.16 - wind * 0.05, m.y + m.len, m.z + 0.05);
      }
      arr.needsUpdate = true;
    }
  }

  return {
    root, terrain, saltFlatMat, sunLight, hemi, ambient,
    setAtmosphere, update, current,
    get atmosphere() { return current.targetName; },
  };
}
