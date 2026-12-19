// 赤蕤 · 野潮 —— 标题 / 终幕的程序化星球：绛冠林染红的大陆、青绿浅海、云带与晨昏线
import * as THREE from '../../vendor/three.module.js';
import { glowTexture } from '../game/util.js';

const MOODS = {
  default: { tint: [1.0, 1.0, 1.0], glow: '#ff8a6a', speed: 1.0, star: 0.8 },
  dawn: { tint: [1.08, 1.04, 0.92], glow: '#ffd38b', speed: 0.8, star: 0.5 },
  sunset: { tint: [1.08, 0.9, 0.82], glow: '#ff9b72', speed: 0.75, star: 0.7 },
  ember: { tint: [1.1, 0.88, 0.8], glow: '#ff8460', speed: 0.8, star: 0.7 },
  dusk: { tint: [0.92, 0.86, 1.03], glow: '#b785ff', speed: 0.6, star: 1.0 },
  overcast: { tint: [0.8, 0.82, 0.92], glow: '#b3a1a8', speed: 0.45, star: 0.25 },
  eclipse: { tint: [0.64, 0.66, 0.88], glow: '#8f7ae6', speed: 0.38, star: 1.2 },
  fire: { tint: [1.12, 0.72, 0.63], glow: '#ff6548', speed: 1.05, star: 1.1 },
};

// ——— 天文基准：赤蕤 R=5180 km、M=0.52 M⊕、自转 23.7 h；蜕月半径 240 km ———
const PLANET_DAY_H = 23.7;
const PLANET_TILT = 17.8 * Math.PI / 180; // 赤蕤轴倾 17.8°（场景中自转轴向左倾）
const MOON_RADIUS_KM = 240;
const MOON_ORBIT_RP = 1.75;               // 轨道半长轴 = 1.75 个赤蕤半径（约 9,065 km）
const MOON_RADIUS = 2.05 * (MOON_RADIUS_KM / 5180) * 1.7; // 月面细节可读：屏幕显示取真实半径比的 1.7 倍（约 22.8px）
const MOON_ORBIT_R = 2.05 * MOON_ORBIT_RP;         // 场景单位（赤蕤球半径 2.05）
// 轨道面：过赤蕤球心，近圆、顺行；升交点/倾角由下面两个基向量给出（相对赤道面约 27°）。
const MOON_NODE = -40 * Math.PI / 180;
const MOON_OPEN = 16 * Math.PI / 180;
const MOON_E1 = new THREE.Vector3(Math.cos(MOON_NODE), Math.sin(MOON_NODE), 0);
const MOON_E2 = new THREE.Vector3(-Math.sin(MOON_OPEN) * Math.sin(MOON_NODE), Math.sin(MOON_OPEN) * Math.cos(MOON_NODE), -Math.cos(MOON_OPEN));
const MOON_FACE = new THREE.Vector3(0, 0, 1); // 月面“正面”（潮汐锁定朝向赤蕤）
const MOON_PHASE0 = Math.PI / 2;
const MOON_TRAIL = 28;
const MOON_TRAIL_SPAN = 0.62; // 拖尾角长（rad）
// 开普勒第三定律：T = 2π√(a³/GM)。场景把 23.7h 自转压缩为约 209s；公转共用同一时间压缩，
// 因此 23.7h : 3.31h 的周期比（及角速度比 7.16）在画面上严格保持。
const _G = 6.6743e-11;
const _M = 0.52 * 5.9722e24;
const MOON_A_M = MOON_ORBIT_RP * 5180e3;
const MOON_PERIOD_S = 2 * Math.PI * Math.sqrt(MOON_A_M ** 3 / (_G * _M));
const MOON_PERIOD_H = MOON_PERIOD_S / 3600;
const SPIN_AUTO = 0.03; // rad/s（自转；与公转共用时间压缩）

// 首页互动：按住星球左右拖动 → 改自转相位；松手带一点惯性。
const SPIN_DRAG_GAIN = 2.3;    // 拖动一个星球半径，约转 2.3 rad
const SPIN_INERTIA_MAX = 4.8;  // rad/s
const SPIN_INERTIA_DAMP = 1.75; // 1/s
const SPIN_TAP_NUDGE = 0.85;   // 轻点给一点前向推力
const MOON_ORBIT_RATE = SPIN_AUTO * (PLANET_DAY_H * 3600 / MOON_PERIOD_S); // rad/s：开普勒周期比 × 自转时间压缩

const VERT = `
  varying vec3 vObj;
  varying vec3 vWorldPos;
  varying vec3 vWNormal;
  void main() {
    vObj = position;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vWNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const FRAG = `
  precision highp float;
  varying vec3 vObj;
  varying vec3 vWorldPos;
  varying vec3 vWNormal;
  uniform float uTime;
  uniform vec3 uSunDir;
  uniform vec3 uTint;
  uniform float uMood;

  float hash31(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }
  float vnoise(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash31(i), b = hash31(i + vec3(1,0,0)), c = hash31(i + vec3(0,1,0)), d = hash31(i + vec3(1,1,0));
    float e = hash31(i + vec3(0,0,1)), g = hash31(i + vec3(1,0,1)), h = hash31(i + vec3(0,1,1)), k = hash31(i + vec3(1,1,1));
    return mix(mix(mix(a,b,f.x), mix(c,d,f.x), f.y), mix(mix(e,g,f.x), mix(h,k,f.x), f.y), f.z);
  }
  float fbm(vec3 p) {
    float a = 0.5, s = 0.0;
    for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = p * 2.03 + vec3(11.7, 4.3, 7.9); a *= 0.5; }
    return s;
  }
  void main() {
    vec3 p = normalize(vObj);
    // 自转由 mesh.rotation 负责；此处用物体坐标采样，纹理与大陆一起转
    float cont = fbm(p * 1.62 + vec3(2.7, 1.1, 0.4));
    float ridged = 1.0 - abs(vnoise(p * 4.3 + vec3(3.1, 7.7, 1.9)) * 2.0 - 1.0);
    float landVal = cont + (ridged - 0.5) * 0.13;
    float land = smoothstep(0.548, 0.606, landVal);
    float shore = smoothstep(0.512, 0.556, landVal) * (1.0 - smoothstep(0.556, 0.61, landVal));

    // 海：青绿深浅，有细的涡纹
    float deep = smoothstep(0.24, 0.53, cont);
    vec3 ocean = mix(vec3(0.014, 0.07, 0.115), vec3(0.05, 0.31, 0.34), deep * 0.86 + 0.12 * ridged);
    ocean += vec3(0.18, 0.55, 0.46) * pow(ridged, 4.0) * 0.2;
    ocean += vec3(0.18, 0.62, 0.56) * shore * 0.55;

    // 绛冠林：深朱、绛紫、珊瑚与灯果金
    float h = fbm(p * 4.6 + vec3(8.2, 2.3, 6.1));
    vec3 lc = mix(vec3(0.16, 0.035, 0.09), vec3(0.5, 0.09, 0.17), smoothstep(0.3, 0.66, h));
    lc = mix(lc, vec3(0.48, 0.15, 0.38), smoothstep(0.5, 0.84, fbm(p * 2.9 + vec3(5.1, 2.2, 8.7))));
    lc = mix(lc, vec3(0.86, 0.29, 0.23), smoothstep(0.64, 0.86, ridged) * 0.74);
    lc += vec3(0.16, 0.025, 0.035) * smoothstep(0.58, 0.72, fbm(p * 9.0 + 2.0));
    landVal = land;
    vec3 col = mix(ocean, lc, land);

    // 云带：拉成环带的粉白云，轻覆在树冠与海面上
    vec3 sw = vec3(p.x * 1.3 + sin(p.y * 5.0 + uTime * 0.018) * 0.35, p.y * 2.2, p.z * 1.3 + cos(p.x * 4.0) * 0.3);
    float cn = fbm(sw * 2.45 + vec3(uTime * 0.018, 0.0, 2.4));
    float cloud = smoothstep(0.62, 0.79, cn) * (0.35 + 0.5 * smoothstep(-0.4, 0.6, p.y + 0.2));
    float cloudBand = smoothstep(0.68, 0.84, fbm(vec3(p.x * 2.0, p.y * 4.5 + 0.4, p.z * 2.0) + vec3(1.2, 0.0, uTime * 0.025)));
    cloud = max(cloud, cloudBand * 0.45);

    // 光照
    vec3 nW = normalize(vWNormal);
    vec3 sun = normalize(uSunDir);
    float ndl = dot(nW, sun);
    float day = smoothstep(-0.24, 0.42, ndl);
    float diff = clamp(ndl * 1.12 + 0.1, 0.0, 1.0);
    vec3 lit = col * (0.2 + 0.98 * diff);
    lit += vec3(1.0, 0.34, 0.22) * smoothstep(-0.12, 0.12, ndl) * (1.0 - smoothstep(0.12, 0.38, ndl)) * 0.34;
    vec3 nightCol = col * vec3(0.24, 0.29, 0.52) * 0.5;
    col = mix(nightCol, lit, day);

    // 云
    vec3 ccol = mix(vec3(0.68, 0.55, 0.68), vec3(1.0, 0.86, 0.8), day);
    col = mix(col, ccol * (0.25 + 0.76 * diff), cloud * (0.45 + 0.3 * day));

    // 夜里的灯果与聚落
    float lights = land * (1.0 - day) * smoothstep(0.83, 0.94, vnoise(p * 36.0));
    col += vec3(1.0, 0.63, 0.28) * lights * 1.25;

    // 海面反光
    vec3 V = normalize(cameraPosition - vWorldPos);
    float spec = pow(max(dot(reflect(-sun, nW), V), 0.0), 48.0) * (1.0 - land) * (0.25 + day);
    col += vec3(1.0, 0.82, 0.58) * spec * 1.35;

    // 大气边缘：青绿到暖橙
    float fres = pow(1.0 - max(dot(nW, V), 0.0), 3.0);
    col += mix(vec3(0.22, 0.78, 0.82), vec3(1.0, 0.58, 0.39), day) * fres * (0.14 + 0.68 * day);

    col *= uTint;
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;


// ——— 蜕月：自定义月面 shader（月海 / 高地 / 多尺度环形山脊 / 晨昏线 / 地球反照）———
const MOON_VERT = `
  varying vec3 vObj;
  varying vec3 vWNormal;
  varying vec3 vWPos;
  void main() {
    vObj = position;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWPos = wp.xyz;
    vWNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;
const MOON_FRAG = `
  precision highp float;
  varying vec3 vObj;
  varying vec3 vWNormal;
  varying vec3 vWPos;
  uniform vec3 uSunDir;

  float hash31(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }
  float vnoise(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash31(i), b = hash31(i + vec3(1.0, 0.0, 0.0)), c = hash31(i + vec3(0.0, 1.0, 0.0)), d = hash31(i + vec3(1.0, 1.0, 0.0));
    float e = hash31(i + vec3(0.0, 0.0, 1.0)), g = hash31(i + vec3(1.0, 0.0, 1.0)), h = hash31(i + vec3(0.0, 1.0, 1.0)), k = hash31(i + vec3(1.0, 1.0, 1.0));
    return mix(mix(mix(a, b, f.x), mix(c, d, f.x), f.y), mix(mix(e, g, f.x), mix(h, k, f.x), f.y), f.z);
  }
  float fbm(vec3 p) {
    float a = 0.5, s = 0.0;
    for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + vec3(11.7, 4.3, 7.9); a *= 0.5; }
    return s;
  }
  float ridge(vec3 p) { return 1.0 - abs(vnoise(p) * 2.0 - 1.0); }

  void main() {
    vec3 p = normalize(vObj);
    // 月海（低反照玄武岩）与高地；高脊线 = 环形山的亮环 / 溅射纹
    float mareN = fbm(p * 1.5 + vec3(1.3, 4.1, 2.2));
    float mare = smoothstep(0.50, 0.67, mareN);
    float high = fbm(p * 4.8 + vec3(5.7, 2.1, 8.3));
    float grain = fbm(p * 13.0 + vec3(2.0));
    float r1 = pow(smoothstep(0.72, 0.985, ridge(p * 7.7 + 1.3)), 2.0);
    float r2 = pow(smoothstep(0.80, 0.99, ridge(p * 17.0 + 4.7)), 2.0);
    float r3 = pow(smoothstep(0.86, 0.995, ridge(p * 32.0 + 9.1)), 2.0);

    vec3 highland = mix(vec3(0.49, 0.565, 0.55), vec3(0.69, 0.74, 0.70), smoothstep(0.30, 0.68, high));
    vec3 basalt = mix(vec3(0.155, 0.215, 0.225), vec3(0.255, 0.315, 0.325), high);
    vec3 albedo = mix(highland, basalt, mare * 0.92);
    albedo *= 0.80 + 0.30 * grain;
    albedo += vec3(0.25, 0.275, 0.255) * (r1 * 0.55 + r2 * 0.30 + r3 * 0.16) * (1.0 - 0.5 * mare);
    albedo = mix(albedo, vec3(0.44, 0.52, 0.51), 0.10); // 灰青基调

    vec3 n = normalize(vWNormal);
    vec3 sun = normalize(uSunDir);
    float ndl = dot(n, sun);
    float day = smoothstep(-0.10, 0.46, ndl);
    float diff = clamp(ndl, 0.0, 1.0);
    // 暖白日光；夜面借赤蕤反照的青光（earthshine）
    vec3 col = albedo * (0.035 + 1.02 * pow(diff, 0.92) * day);
    col *= vec3(1.02, 0.95, 0.86);
    col += albedo * vec3(0.055, 0.13, 0.15) * (1.0 - day) * 0.9;
    // 边缘薄辉 + 临边昏暗
    vec3 V = normalize(cameraPosition - vWPos);
    float ndv = max(dot(n, V), 0.0);
    float fres = pow(1.0 - ndv, 3.2);
    col *= 0.82 + 0.18 * ndv;
    col += vec3(0.30, 0.42, 0.45) * fres * (0.10 + 0.55 * day);
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export class TitlePlanet {
  constructor(canvas) {
    this.canvas = canvas;
    this.active = false;
    this.mood = 'default';
    this.moodTarget = MOODS.default;
    this.moodNow = { tint: [1, 1, 1], glow: new THREE.Color('#ff8a6a'), speed: 1, star: 0.8 };
    this.time = 0;
    this.parallax = { x: 0, y: 0, tx: 0, ty: 0 };
    this.spinAngle = 0;
    this.spinInertia = 0;
    this.spinDrag = null;
    this.moonAngle = MOON_PHASE0;
    this.layout = { cx: 0, cy: 0, r: 0 };
    this.reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches || false;
    this.ready = false;
    try {
      this.init();
      this.ready = true;
    } catch (err) {
      console.warn('TitlePlanet init failed', err);
      this.ready = false;
    }
  }

  init() {
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.7));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.96;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(36, 1, 0.1, 120);
    this.camera.position.set(0, 0, 6.8);

    // 星野
    const rnd = (() => { let s = 991; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; })();
    const N = 620;
    const pos = new Float32Array(N * 3), cols = new Float32Array(N * 3);
    const c = new THREE.Color();
    for (let i = 0; i < N; i++) {
      const r = 18 + rnd() * 34;
      const a = rnd() * Math.PI * 2;
      const b = (rnd() - 0.5) * 1.1;
      pos[i * 3] = Math.cos(a) * Math.cos(b) * r;
      pos[i * 3 + 1] = Math.sin(b) * r;
      pos[i * 3 + 2] = -8 - Math.abs(Math.sin(a) * Math.cos(b)) * r;
      c.set(rnd() < 0.15 ? '#ffcf9b' : rnd() < 0.35 ? '#9bd9d1' : '#f1e2de');
      const k = 0.45 + rnd() * 0.55;
      cols[i * 3] = c.r * k; cols[i * 3 + 1] = c.g * k; cols[i * 3 + 2] = c.b * k;
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    sg.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    this.stars = new THREE.Points(sg, new THREE.PointsMaterial({ size: 0.14, map: glowTexture(), vertexColors: true, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true }));
    this.scene.add(this.stars);

    // 星球
    this.planetGroup = new THREE.Group();
    this.scene.add(this.planetGroup);
    const uniforms = {
      uTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(-0.78, 0.44, 0.4).normalize() },
      uTint: { value: new THREE.Vector3(1, 1, 1) },
      uMood: { value: 0 },
    };
    this.uniforms = uniforms;
    this.planetMat = new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: FRAG });
    this.planet = new THREE.Mesh(new THREE.SphereGeometry(2.05, 96, 64), this.planetMat);
    // 赤蕤自转轴：相对黄道 17.8°。tilt 组只负责轴倾，planet.rotation.y 才是沿轴自转。
    this.planetTilt = new THREE.Group();
    this.planetTilt.rotation.z = -PLANET_TILT;
    this.planetGroup.add(this.planetTilt);
    this.planetTilt.add(this.planet);

    // 大气辉光（在星球背后）
    const glowTex = glowTexture();
    this.glowMat = new THREE.SpriteMaterial({ map: glowTex, color: '#ff8a6a', transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    this.glow = new THREE.Sprite(this.glowMat);
    this.glow.scale.set(6.8, 6.8, 1);
    this.glow.position.set(0.08, 0.04, -0.35);
    this.planetGroup.add(this.glow);

    // ——— 蜕月：与赤蕤同比例（240 / 5180）的灰青小卫星；月面 shader、月海、环形山、潮汐锁定 ———
    this.moon = new THREE.Mesh(
      new THREE.SphereGeometry(MOON_RADIUS, 48, 32),
      new THREE.ShaderMaterial({ uniforms: { uSunDir: uniforms.uSunDir }, vertexShader: MOON_VERT, fragmentShader: MOON_FRAG }),
    );
    this.moonPivot = new THREE.Group();
    this.planetGroup.add(this.moonPivot);
    this.moonPivot.add(this.moon);
    const moonGlowMat = new THREE.SpriteMaterial({ map: glowTex, color: '#d3e0db', transparent: true, opacity: 0.26, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    this.moonGlow = new THREE.Sprite(moonGlowMat);
    this.moonGlow.scale.setScalar(0.62);
    this.moonPivot.add(this.moonGlow);

    // 蜕月轨道：过赤蕤球心、近圆、顺行、相对赤道面约 27°；拖尾显示公转方向
    const orbitPts = [];
    for (let i = 0; i < 192; i++) {
      const u = (i / 192) * Math.PI * 2;
      orbitPts.push(new THREE.Vector3().copy(MOON_E1).multiplyScalar(Math.cos(u) * MOON_ORBIT_R).addScaledVector(MOON_E2, Math.sin(u) * MOON_ORBIT_R));
    }
    this.moonOrbit = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(orbitPts), new THREE.LineBasicMaterial({ color: '#e8d3ad', transparent: true, opacity: 0.2, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    this.planetGroup.add(this.moonOrbit);
    this.moonTrailGeo = new THREE.BufferGeometry();
    this.moonTrailGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MOON_TRAIL * 3), 3));
    this.moonTrailGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(MOON_TRAIL * 3), 3));
    this.moonTrail = new THREE.Line(this.moonTrailGeo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.78, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    this.planetGroup.add(this.moonTrail);
    this.moonAngle = MOON_PHASE0;
    this._updateMoon(0);

    this._onResize = () => this.resize();
    this._onMove = (e) => {
      if (!this.active) return;
      this.parallax.tx = (e.clientX / window.innerWidth - 0.5) * 2;
      this.parallax.ty = (e.clientY / window.innerHeight - 0.5) * 2;
    };
    window.addEventListener('resize', this._onResize);
    window.addEventListener('pointermove', this._onMove, { passive: true });
    this._bindDrag();
    this.resize();
  }

  // ————— 首页星球互动：只在标题页、只在星球圆盘内起手 —————
  _canInteract() { return this.active && document.body.dataset.screen === 'title'; }

  _planetHit(clientX, clientY) {
    const L = this.layout;
    if (!L || !L.r) return false;
    const dx = clientX - L.cx, dy = clientY - L.cy;
    const r = L.r + 16;
    return dx * dx + dy * dy <= r * r;
  }

  _bindDrag() {
    const c = this.canvas;
    this._onDown = (e) => {
      if (!this._canInteract() || this.spinDrag) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (!this._planetHit(e.clientX, e.clientY)) return;
      const now = performance.now();
      this.spinDrag = { pointerId: e.pointerId, lastX: e.clientX, lastY: e.clientY, lastT: now, startX: e.clientX, startY: e.clientY, startT: now, velocity: 0, moved: 0 };
      this.spinInertia = 0;
      try { c.setPointerCapture(e.pointerId); } catch { /* synthetic pointer / unsupported */ }
      try { c.focus({ preventScroll: true }); } catch { /* ignore */ }
      c.classList.remove('is-grabbable');
      c.classList.add('is-dragging');
      if (e.cancelable) e.preventDefault();
    };
    this._onCanvasMove = (e) => {
      const drag = this.spinDrag;
      if (!drag || e.pointerId !== drag.pointerId) return;
      if (e.cancelable) e.preventDefault();
      const dx = e.clientX - drag.lastX, dy = e.clientY - drag.lastY;
      if (!dx && !dy) return;
      const now = performance.now();
      const radius = Math.max(80, this.layout.r || 280);
      const step = (dx / radius) * SPIN_DRAG_GAIN;
      this.spinAngle += step;
      drag.moved += Math.abs(dx) + Math.abs(dy);
      const dt = Math.max(0.001, (now - drag.lastT) / 1000);
      const inst = Math.max(-SPIN_INERTIA_MAX, Math.min(SPIN_INERTIA_MAX, step / dt));
      drag.velocity = drag.velocity * 0.68 + inst * 0.32;
      drag.lastX = e.clientX; drag.lastY = e.clientY; drag.lastT = now;
    };
    this._onUp = (e) => { if (this.spinDrag && e.pointerId === this.spinDrag.pointerId) this._endDrag(e); };
    this._onCancel = (e) => { if (this.spinDrag && e.pointerId === this.spinDrag.pointerId) this._endDrag(e, true); };
    this._onLost = (e) => { if (this.spinDrag && e.pointerId === this.spinDrag.pointerId) this._endDrag(null, true); };
    this._onHover = (e) => {
      if (!this._canInteract() || this.spinDrag) return;
      if (e.pointerType === 'touch') return;
      c.classList.toggle('is-grabbable', this._planetHit(e.clientX, e.clientY));
    };
    this._onLeave = () => { if (!this.spinDrag) c.classList.remove('is-grabbable'); };
    this._onWinBlur = () => { c.classList.remove('is-grabbable'); if (this.spinDrag) this._endDrag(null, true); };
    this._onKeyDown = (e) => {
      if (!this._canInteract() || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
      e.preventDefault();
      this.spinAngle += e.key === 'ArrowRight' ? 0.32 : -0.32;
      if (this.reduced) this.renderOnce();
    };
    c.addEventListener('pointerdown', this._onDown, { passive: false });
    c.addEventListener('pointermove', this._onCanvasMove, { passive: false });
    c.addEventListener('pointerup', this._onUp);
    c.addEventListener('pointercancel', this._onCancel);
    c.addEventListener('lostpointercapture', this._onLost);
    c.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('pointermove', this._onHover, { passive: true });
    window.addEventListener('pointerleave', this._onLeave);
    window.addEventListener('blur', this._onWinBlur);
  }

  _endDrag(e, cancel = false) {
    const drag = this.spinDrag;
    if (!drag) return;
    this.spinDrag = null;
    try { this.canvas.releasePointerCapture(drag.pointerId); } catch { /* ignore */ }
    this.canvas.classList.remove('is-dragging');
    if (!cancel) {
      const now = performance.now();
      const held = now - drag.startT;
      if (drag.moved < 6 && held < 450) {
        this.spinInertia = Math.max(-SPIN_INERTIA_MAX, Math.min(SPIN_INERTIA_MAX, this.spinInertia + SPIN_TAP_NUDGE));
      } else {
        const idle = Math.max(0, (now - drag.lastT) / 1000);
        this.spinInertia = Math.max(-SPIN_INERTIA_MAX, Math.min(SPIN_INERTIA_MAX, drag.velocity * Math.exp(-idle * 5.0)));
      }
      if (this.reduced) this.spinInertia = 0;
    }
    if (e && Number.isFinite(e.clientX) && this._canInteract() && e.pointerType !== 'touch' && this._planetHit(e.clientX, e.clientY)) {
      this.canvas.classList.add('is-grabbable');
    }
  }

  _cancelDrag() {
    if (this.spinDrag) this._endDrag(null, true);
    this.canvas.classList.remove('is-dragging', 'is-grabbable');
  }

  // 蜕月：圆轨道 p(u)=a·(e1 cos u + e2 sin u)，u 递增 = 顺行；月面 +Z 永远朝向赤蕤（潮汐锁定）。
  _updateMoon(dt) {
    this.moonAngle += MOON_ORBIT_RATE * this.moodNow.speed * dt;
    const u = this.moonAngle;
    const ca = Math.cos(u), sa = Math.sin(u);
    const p = this._moonPos || (this._moonPos = new THREE.Vector3());
    p.copy(MOON_E1).multiplyScalar(ca * MOON_ORBIT_R).addScaledVector(MOON_E2, sa * MOON_ORBIT_R);
    this.moonPivot.position.copy(p);
    const inward = this._moonInward || (this._moonInward = new THREE.Vector3());
    inward.copy(p).negate().normalize();
    this.moon.quaternion.setFromUnitVectors(MOON_FACE, inward);
    // 沿轨道向后拖一小段光尘，让公转方向可见
    const pa = this.moonTrailGeo.attributes.position.array;
    const ca2 = this.moonTrailGeo.attributes.color.array;
    for (let i = 0; i < MOON_TRAIL; i++) {
      const k = i / (MOON_TRAIL - 1);
      const a = u - MOON_TRAIL_SPAN * (1 - k);
      const cc = Math.cos(a), ss = Math.sin(a);
      pa[i * 3] = (MOON_E1.x * cc + MOON_E2.x * ss) * MOON_ORBIT_R;
      pa[i * 3 + 1] = (MOON_E1.y * cc + MOON_E2.y * ss) * MOON_ORBIT_R;
      pa[i * 3 + 2] = (MOON_E1.z * cc + MOON_E2.z * ss) * MOON_ORBIT_R;
      const f = Math.pow(k, 2.2) * 0.55;
      ca2[i * 3] = f; ca2[i * 3 + 1] = 0.77 * f; ca2[i * 3 + 2] = 0.48 * f;
    }
    this.moonTrailGeo.attributes.position.needsUpdate = true;
    this.moonTrailGeo.attributes.color.needsUpdate = true;
    this.moonTrailGeo.computeBoundingSphere();
  }

  // 供 QA / 天文自检：轨道不是装饰数字，而是可核对的几何量（中心、圆度、倾角、顺行、潮汐锁定、周期）
  getMoonMetrics() {
    const DEG = 180 / Math.PI;
    const n = new THREE.Vector3().crossVectors(MOON_E1, MOON_E2);
    const spinAxis = new THREE.Vector3(Math.sin(PLANET_TILT), Math.cos(PLANET_TILT), 0);
    const incl = Math.acos(Math.max(-1, Math.min(1, n.dot(spinAxis)))) * DEG;
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    const tmp = new THREE.Vector3();
    this.camera.updateMatrixWorld();
    this.planetGroup.updateMatrixWorld(true);
    const project = (v) => { tmp.copy(v).project(this.camera); return { x: (tmp.x * 0.5 + 0.5) * w, y: (-tmp.y * 0.5 + 0.5) * h }; };
    const centerW = new THREE.Vector3();
    this.planetGroup.getWorldPosition(centerW);
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, minR = Infinity, maxR = -Infinity;
    for (let i = 0; i < 180; i++) {
      const u = (i / 180) * Math.PI * 2;
      tmp.copy(MOON_E1).multiplyScalar(Math.cos(u) * MOON_ORBIT_R).addScaledVector(MOON_E2, Math.sin(u) * MOON_ORBIT_R);
      const rr = tmp.length(); minR = Math.min(minR, rr); maxR = Math.max(maxR, rr);
      const wp = this.planetGroup.localToWorld(tmp.clone());
      const s = project(wp);
      minX = Math.min(minX, s.x); maxX = Math.max(maxX, s.x); minY = Math.min(minY, s.y); maxY = Math.max(maxY, s.y);
    }
    const moonW = this.moon.getWorldPosition(new THREE.Vector3());
    const ms = project(moonW);
    const q = new THREE.Quaternion(); this.moon.getWorldQuaternion(q);
    const face = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
    const inward = new THREE.Vector3().subVectors(centerW, moonW).normalize();
    const lockErr = Math.acos(Math.max(-1, Math.min(1, face.dot(inward)))) * DEG;
    return {
      moonRadiusKm: MOON_RADIUS_KM,
      moonRadiusRatio: +(MOON_RADIUS_KM / 5180).toFixed(4),
      moonScreenRatio: +(MOON_RADIUS / 2.05).toFixed(4),
      displayExaggeration: +(MOON_RADIUS / (2.05 * MOON_RADIUS_KM / 5180)).toFixed(2),
      moonScreen: { x: +ms.x.toFixed(1), y: +ms.y.toFixed(1), r: +(this.layout.r * (MOON_RADIUS / 2.05)).toFixed(2) },
      moonGeometry: this.moon.geometry?.type || null,
      moonVertices: this.moon.geometry?.attributes?.position?.count || 0,
      moonShader: this.moon.material?.type === 'ShaderMaterial',
      orbitRing: !!this.moonOrbit,
      trail: !!this.moonTrail,
      orbitRadiusRp: MOON_ORBIT_RP,
      orbitRadiusKm: Math.round(MOON_ORBIT_RP * 5180),
      orbitRadiusLocal: +MOON_ORBIT_R.toFixed(4),
      moonDistanceLocal: +this.moonPivot.position.length().toFixed(4),
      orbitMinMaxLocal: { min: +minR.toFixed(4), max: +maxR.toFixed(4) },
      orbitCenter: { x: +this.layout.cx.toFixed(1), y: +this.layout.cy.toFixed(1) },
      orbitScreen: { minX: +minX.toFixed(1), minY: +minY.toFixed(1), maxX: +maxX.toFixed(1), maxY: +maxY.toFixed(1) },
      inclinationDeg: +incl.toFixed(1),
      prograde: n.dot(spinAxis) > 0,
      tidallyLocked: lockErr < 0.5,
      tidalLockErrorDeg: +lockErr.toFixed(2),
      eccentricity: 0,
      planetDayHours: PLANET_DAY_H,
      periodHours: +MOON_PERIOD_H.toFixed(3),
      angularRatio: +(PLANET_DAY_H / MOON_PERIOD_H).toFixed(2),
      orbitRate: +MOON_ORBIT_RATE.toFixed(4),
      spinRate: +SPIN_AUTO.toFixed(3),
      moonAngleRad: +this.moonAngle.toFixed(4),
    };
  }

  getViewMetrics() {
    const L = this.layout || { cx: 0, cy: 0, r: 0 };
    return {
      cx: +L.cx.toFixed(1), cy: +L.cy.toFixed(1), r: +L.r.toFixed(1),
      scale: +(this.planetGroup?.scale.x || 1).toFixed(3),
      spin: +this.spinAngle.toFixed(4), inertia: +this.spinInertia.toFixed(3),
      dragging: !!this.spinDrag, grabbable: this.canvas.classList.contains('is-grabbable'),
      screen: document.body.dataset.screen, active: this.active,
    };
  }

  resize() {
    if (!this.ready) return;
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    if (!w || !h) return;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.7));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    const a = w / h;
    // 星球比首版小一圈：桌面半径约 32% 屏高，右侧留白；手机约 23% 屏高，居右偏中。
    if (a > 1.45) { this.planetGroup.scale.setScalar(0.68); this.planetGroup.position.set(1.35, 0.03, 0); this.camera.position.z = 6.8; this.camera.fov = 36; }
    else if (a > 1.0) { this.planetGroup.scale.setScalar(0.64); this.planetGroup.position.set(1.32, 0.17, 0); this.camera.position.z = 7.2; this.camera.fov = 38; }
    else { this.planetGroup.scale.setScalar(0.78); this.planetGroup.position.set(0.38, 0.72, 0); this.camera.position.z = 9.2; this.camera.fov = 42; }
    this.camera.updateProjectionMatrix();
    // 供命中测试用的屏幕坐标（CSS px）：中心、视半径
    const tan = Math.tan(this.camera.fov * Math.PI / 360);
    const halfH = this.camera.position.z * tan;
    const halfW = halfH * a;
    const gx = this.planetGroup.position.x, gy = this.planetGroup.position.y;
    const R = 2.05 * this.planetGroup.scale.x;
    const z = this.camera.position.z;
    const ndcR = R / Math.sqrt(Math.max(0.01, z * z - R * R)) / tan;
    this.layout = { cx: (1 + gx / halfW) * w / 2, cy: (1 - gy / halfH) * h / 2, r: ndcR * h / 2 };
    if (!this.active) this.renderOnce();
  }

  setMood(name) {
    this.mood = MOODS[name] ? name : 'default';
    this.moodTarget = MOODS[this.mood] || MOODS.default;
    if (!this.active) this.renderOnce();
  }

  setActive(v) {
    if (!this.ready) return;
    const was = this.active;
    this.active = !!v;
    if (!this.active) { this._cancelDrag(); this.spinInertia = 0; }
    if (this.active && !was) {
      this.last = performance.now();
      this.loop = this.loop.bind(this);
      this.raf = requestAnimationFrame(this.loop);
    } else if (!this.active && this.raf) {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
    }
  }

  loop(now) {
    if (!this.active) return;
    const dt = Math.min(0.05, (now - (this.last || now)) / 1000);
    this.last = now;
    this.update(dt);
    this.renderOnce();
    this.raf = requestAnimationFrame(this.loop);
  }

  update(dt) {
    this.time += dt;
    this.uniforms.uTime.value = this.time;
    const target = this.moodTarget;
    const k = Math.min(1, dt * 1.35);
    this.moodNow.tint = this.moodNow.tint.map((v, i) => v + (target.tint[i] - v) * k);
    this.moodNow.glow.lerp(new THREE.Color(target.glow), k);
    this.moodNow.speed += (target.speed * (this.reduced ? 0 : 1) - this.moodNow.speed) * k;
    this.moodNow.star += (target.star - this.moodNow.star) * k;
    this.uniforms.uTint.value.set(...this.moodNow.tint);
    this.glowMat.color.copy(this.moodNow.glow);
    this.glowMat.opacity = 0.42 + 0.1 * Math.sin(this.time * 0.5);
    this.glow.scale.setScalar(6.7 + Math.sin(this.time * 0.42) * 0.16);
    // 自转：拖动时由指针直接驱动相位；松手后惯性衰减，并叠回自动自转
    if (!this.spinDrag) {
      this.spinAngle += (SPIN_AUTO * this.moodNow.speed + this.spinInertia) * dt;
      this.spinInertia *= Math.exp(-dt * SPIN_INERTIA_DAMP);
      if (Math.abs(this.spinInertia) < 0.0015) this.spinInertia = 0;
    }
    this.planet.rotation.y = this.spinAngle;
    this._updateMoon(dt);
    this.moonGlow.material.opacity = 0.22 + 0.06 * this.moodNow.star + 0.03 * Math.sin(this.time * 0.9 + 1.3);
    this.stars.rotation.y += dt * 0.0022;
    this.stars.material.opacity = 0.55 + 0.35 * this.moodNow.star;
    // 视差
    this.parallax.x += (this.parallax.tx - this.parallax.x) * Math.min(1, dt * 3.2);
    this.parallax.y += (this.parallax.ty - this.parallax.y) * Math.min(1, dt * 3.2);
    const pxAmt = this.reduced ? 0.03 : 0.13;
    this.camera.position.x = this.parallax.x * pxAmt;
    this.camera.position.y = -this.parallax.y * pxAmt * 0.65;
    this.camera.lookAt(0, 0, 0);
    this.planetGroup.rotation.x = -this.parallax.y * 0.035;
    this.planetGroup.rotation.y = this.parallax.x * 0.05;
  }

  renderOnce() {
    if (!this.ready) return;
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    if (!this.ready) return;
    this.setActive(false);
    window.removeEventListener('resize', this._onResize);
    window.removeEventListener('pointermove', this._onMove);
    window.removeEventListener('pointermove', this._onHover);
    window.removeEventListener('pointerleave', this._onLeave);
    window.removeEventListener('blur', this._onWinBlur);
    const c = this.canvas;
    c.removeEventListener('pointerdown', this._onDown);
    c.removeEventListener('pointermove', this._onCanvasMove);
    c.removeEventListener('pointerup', this._onUp);
    c.removeEventListener('pointercancel', this._onCancel);
    c.removeEventListener('lostpointercapture', this._onLost);
    c.removeEventListener('keydown', this._onKeyDown);
    this.renderer.dispose();
  }
}

export default TitlePlanet;
