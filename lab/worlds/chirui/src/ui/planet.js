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

// 首页互动：按住星球左右拖动 → 改自转相位；松手带一点惯性。
const SPIN_AUTO = 0.075;       // rad/s（原自动自转）
const SPIN_DRAG_GAIN = 2.3;    // 拖动一个星球半径，约转 2.3 rad
const SPIN_INERTIA_MAX = 4.8;  // rad/s
const SPIN_INERTIA_DAMP = 1.75; // 1/s
const SPIN_TAP_NUDGE = 0.85;   // 轻点给一点前向推力
const MOON_POS = { x: 2.35, y: 1.35, z: 0.95 };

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
    this.planet.rotation.z = -0.24; // 轴线倾斜 17.8°
    this.planetGroup.add(this.planet);

    // 大气辉光（在星球背后）
    const glowTex = glowTexture();
    this.glowMat = new THREE.SpriteMaterial({ map: glowTex, color: '#ff8a6a', transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    this.glow = new THREE.Sprite(this.glowMat);
    this.glow.scale.set(6.8, 6.8, 1);
    this.glow.position.set(0.08, 0.04, -0.35);
    this.planetGroup.add(this.glow);

    // 蜕月
    this.moonGroup = new THREE.Group();
    this.planetGroup.add(this.moonGroup);
    const moonMat = new THREE.MeshBasicMaterial({ color: '#e9d2c5', fog: false });
    this.moon = new THREE.Mesh(new THREE.SphereGeometry(0.28, 24, 16), moonMat);
    this.moon.position.set(MOON_POS.x, MOON_POS.y, MOON_POS.z);
    this.moonGroup.add(this.moon);
    const craterMat = new THREE.MeshBasicMaterial({ color: '#c5b1b2', transparent: true, opacity: 0.55, depthWrite: false });
    for (const [dx, dy, s] of [[-0.09, 0.06, 0.09], [0.06, -0.04, 0.06], [0.03, 0.13, 0.045], [-0.14, -0.08, 0.04]]) {
      const cr = new THREE.Mesh(new THREE.CircleGeometry(s, 10), craterMat);
      cr.position.set(MOON_POS.x + dx, MOON_POS.y + dy, MOON_POS.z + 0.28);
      this.moonGroup.add(cr);
    }
    const moonGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: '#f3d7c8', transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    moonGlow.position.copy(this.moon.position); moonGlow.scale.setScalar(1.35);
    this.moonGroup.add(moonGlow);

    // 一条很淡的“信路”轨道弧
    const arcPts = [];
    for (let i = 0; i <= 80; i++) {
      const t = -0.35 + (i / 80) * 4.2;
      arcPts.push(new THREE.Vector3(Math.cos(t) * 3.35, Math.sin(t) * 0.9 + 0.14, Math.sin(t) * 1.2 - 0.55));
    }
    const arcGeo = new THREE.BufferGeometry().setFromPoints(arcPts);
    this.arc = new THREE.Line(arcGeo, new THREE.LineBasicMaterial({ color: '#ffd08b', transparent: true, opacity: 0.24, depthWrite: false, fog: false }));
    this.planetGroup.add(this.arc);
    // 轨道上的小信标
    this.beacon = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: '#ffe2a8', transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    this.beacon.scale.setScalar(0.45);
    this.planetGroup.add(this.beacon);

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
    this.moonGroup.rotation.y += dt * 0.028 * this.moodNow.speed;
    this.stars.rotation.y += dt * 0.0022;
    this.stars.material.opacity = 0.55 + 0.35 * this.moodNow.star;
    this.arc.rotation.y += dt * 0.012;
    const t = this.time * 0.14 * Math.max(0.4, this.moodNow.speed) + 0.7;
    this.beacon.position.set(Math.cos(t) * 3.35, Math.sin(t) * 0.9 + 0.14, Math.sin(t) * 1.2 - 0.55);
    this.beacon.material.opacity = 0.55 + 0.35 * Math.sin(this.time * 2.1);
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
