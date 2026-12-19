/* ============================================================================
   晞壤 · 心潮 — 标题页轨道星球舞台  (src/three/planet.js)
   ----------------------------------------------------------------------------
   原生 ES module，只依赖 vendor 的 three.module.js（无外部资源 / 图片 / CDN）。

   export function createPlanetStage(canvas, options = {}) → stage

   stage = {
     dispose(), resize(), setActive(bool), setReducedMotion(bool),
     // 附加（非契约、可忽略）：
     mode: 'webgl' | 'fallback',
     isFallback: boolean,
     ready: Promise<void>,        // 首帧已绘制
     error: Error | null,         // 初始化失败原因（fallback 时）
     getDiagnostics(): { ... },   // 尺寸 / dpr / fps / draw calls / 降级次数
   }

   options = {
     reducedMotion?: boolean,     // 省略则跟随 prefers-reduced-motion
     dprCap?: number,             // 默认 桌面 1.75 / 小屏 1.35
     pixelRatio?: number,         // 显式覆盖（测试用）
     adaptiveQuality?: boolean,   // 默认 true：持续掉帧时自动降采样（最多两次）
     parallax?: boolean,          // 默认 true：极轻微指针视差
     forceFallback?: boolean,     // 强制 2D fallback（测试 / 降级演示）
     onReady?: (stage) => void,
     onFallback?: (err) => void,
   }

   设计：
   · 三个全屏 pass：星空/星云背景 → 3D 星球（地表 / 云 / 大气壳 / 双月）→ 轨道弧与尘埃。
   · 行星表面完全程序化（3D fbm + ridged noise，域扭曲 + 屏幕空间 bump），
     水域约 30%，深青墨绿盐海 + 赭橙大陆 + 奶油盐地 + 浅金高原 + 薄云与旋涡云带。
   · 构图：桌面行星中心 (67%, 52%)，半径 38% 高；左侧 38% 留给标题。
     窄屏（aspect < ~0.72）自动切换为居中偏上的近景构图。
   · WebGL2 不可用 / 初始化失败 / 上下文丢失 → 自动绘制 2D 橙星 fallback（不抛异常）。
   ========================================================================== */

import * as THREE from '../../vendor/three.module.js';

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
const FOV = 30;
const TAN_HALF_FOV = Math.tan((FOV * DEG) / 2);

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep01 = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/* 太阳方向（世界 = 相机静止坐标系；来自左上偏前）。行星、云、双月共用。 */
const SUN = new THREE.Vector3(-0.625, 0.333, 0.706).normalize();

/* 一个"好看"的初始自转相位 + 时间相位：让首帧就有一块完整的大陆/盐海。 */
const SPIN_BASE = 4.9;
const SPIN_RATE = 0.0105; // rad/s → 约 10 分钟自转一周
const CLOUD_DRIFT_RATE = 0.0042;

/* 首页互动：按住星球左右拖动 → 绕**原有倾角轴**改自转相位（不碰 planetFrame 的倾角）；
   松手带一点惯性再回到缓缓自转；轻点给一个很小的推力。 */
const SPIN_DRAG_GAIN = 2.3;      // 拖动一个星球半径，约转 2.3 rad
const SPIN_INERTIA_MAX = 4.8;     // rad/s
const SPIN_INERTIA_DAMP = 1.75;   // 1/s
const SPIN_TAP_NUDGE = 0.85;      // rad/s 的轻推

/* ----------------------------------------------------------------------------
   构图
   -------------------------------------------------------------------------- */
function computeLayout(cssW, cssH) {
  const aspect = cssW / Math.max(1, cssH);
  const t = smoothstep01(0.72, 1.4, aspect);

  const cx = lerp(0.52, 0.67, t);
  const cy = lerp(0.50, 0.52, t);
  const rH = lerp(0.255, 0.38, t);
  const hero = [lerp(-0.2, -0.95, t), lerp(-0.39, -0.4, t)];

  // 两条轨道（盐月 / 小铃月）。角度用屏幕坐标（y 向下，atan2(sp.y, sp.x)）。
  const orbA = {
    rMul: lerp(1.26, 1.17, t),
    ang: lerp(239, 225, t) * DEG,
    a0: lerp(231, 203, t) * DEG,
    a1: lerp(286, 320, t) * DEG,
    z: 0.3,
    rRel: 0.099,
    sway: 0.045,
    speed: 0.052,
    phase: 0.4,
  };
  const orbB = {
    rMul: lerp(1.20, 1.113, t),
    ang: lerp(297, 324, t) * DEG,
    a0: lerp(288, 297, t) * DEG,
    a1: lerp(308, 354, t) * DEG,
    z: 0.14,
    rRel: 0.044,
    sway: 0.07,
    speed: 0.071,
    phase: 2.1,
  };

  return { cssW, cssH, aspect, t, cx, cy, rH, hero, orbA, orbB };
}

function cameraDistanceFor(rH) {
  // 让单位球在屏幕上的视半径 = rH（占画面高比例）
  return Math.sqrt(1 + 1 / Math.pow(2 * TAN_HALF_FOV * rH, 2));
}

/* ============================================================================
   GLSL
   ========================================================================== */

const GLSL_COMMON = /* glsl */ `
const float PI = 3.141592653589793;
const float TAU = 6.283185307179586;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yxz + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}
float hash13(vec3 p3) {
  p3 = fract(p3 * 0.1031);
  p3 += dot(p3, p3.zyx + 31.32);
  return fract((p3.x + p3.y) * p3.z);
}
vec3 hash33(vec3 p3) {
  p3 = fract(p3 * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yxz + 33.33);
  return fract((p3.xxy + p3.yxx) * p3.zyx);
}

float vnoise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);
  float a = hash13(i + vec3(0.0, 0.0, 0.0));
  float b = hash13(i + vec3(1.0, 0.0, 0.0));
  float c = hash13(i + vec3(0.0, 1.0, 0.0));
  float d = hash13(i + vec3(1.0, 1.0, 0.0));
  float e = hash13(i + vec3(0.0, 0.0, 1.0));
  float f1 = hash13(i + vec3(1.0, 0.0, 1.0));
  float g = hash13(i + vec3(0.0, 1.0, 1.0));
  float h = hash13(i + vec3(1.0, 1.0, 1.0));
  return mix(mix(mix(a, b, u.x), mix(c, d, u.x), u.y),
             mix(mix(e, f1, u.x), mix(g, h, u.x), u.y), u.z);
}
float vnoise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash12(i);
  float b = hash12(i + vec2(1.0, 0.0));
  float c = hash12(i + vec2(0.0, 1.0));
  float d = hash12(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm3(vec3 p) {
  float s = 0.0; float n = 0.0; float a = 0.5;
  for (int i = 0; i < 3; i++) {
    s += a * vnoise3(p); n += a;
    p = p * 2.02 + vec3(11.3, 7.9, 5.1); a *= 0.5;
  }
  return s / n;
}
float fbm4(vec3 p) {
  float s = 0.0; float n = 0.0; float a = 0.5;
  for (int i = 0; i < 4; i++) {
    s += a * vnoise3(p); n += a;
    p = p * 2.02 + vec3(11.3, 7.9, 5.1); a *= 0.5;
  }
  return s / n;
}
float fbm5(vec3 p) {
  float s = 0.0; float n = 0.0; float a = 0.5;
  for (int i = 0; i < 5; i++) {
    s += a * vnoise3(p); n += a;
    p = p * 2.02 + vec3(11.3, 7.9, 5.1); a *= 0.5;
  }
  return s / n;
}
float ridge3(vec3 p) {
  float s = 0.0; float n = 0.0; float a = 0.5;
  for (int i = 0; i < 3; i++) {
    float v = vnoise3(p);
    v = 1.0 - abs(v * 2.0 - 1.0);
    v *= v;
    s += a * v; n += a;
    p = p * 2.07 + vec3(13.7, 3.1, 9.3); a *= 0.5;
  }
  return s / n;
}
float fbm2d(vec2 p) {
  float s = 0.0; float n = 0.0; float a = 0.5;
  for (int i = 0; i < 4; i++) {
    s += a * vnoise2(p); n += a;
    p = p * 2.03 + vec2(17.1, 9.7); a *= 0.5;
  }
  return s / n;
}

vec3 srgb(float r, float g, float b) { return pow(vec3(r, g, b), vec3(2.2)); }
vec3 aces(vec3 x) {
  x = max(x, 0.0);
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}
vec3 rotX(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(p.x, c * p.y - s * p.z, s * p.y + c * p.z); }
vec3 rotY(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z); }
vec3 rotZ(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(c * p.x - s * p.y, s * p.x + c * p.y, p.z); }
`;


/* 行星采样坐标：自转 + 轴向倾斜（让云带与大陆斜着掠过视面） */
const GLSL_PLANET_FRAME = /* glsl */ `
vec3 planetFrame(vec3 n, float spin) {
  vec3 q = rotY(n, spin);
  q = rotZ(q, -0.32);
  q = rotX(q, 0.10);
  return q;
}
`;

/* 云场：三个涡旋扭转 + 纬向拉伸 fbm。地表投影与云层共用，保证云影对得上。 */
const GLSL_CLOUD_FIELD = /* glsl */ `
vec3 cloudSwirl(vec3 q) {
  vec3 c1 = normalize(vec3(0.42, 0.30, 0.86));
  vec3 c2 = normalize(vec3(-0.50, 0.06, 0.86));
  vec3 c3 = normalize(vec3(0.06, -0.42, 0.90));
  vec3 a; float cs, sn, d, k;

  d = acos(clamp(dot(q, c1), -1.0, 1.0));
  k = exp(-d * d * 4.6) * 1.8;
  a = cross(c1, q); cs = cos(k); sn = sin(k);
  q = q * cs + a * sn + c1 * dot(c1, q) * (1.0 - cs);

  d = acos(clamp(dot(q, c2), -1.0, 1.0));
  k = exp(-d * d * 5.0) * 2.0;
  a = cross(c2, q); cs = cos(k); sn = sin(k);
  q = q * cs + a * sn + c2 * dot(c2, q) * (1.0 - cs);

  d = acos(clamp(dot(q, c3), -1.0, 1.0));
  k = exp(-d * d * 5.4) * 1.7;
  a = cross(c3, q); cs = cos(k); sn = sin(k);
  q = q * cs + a * sn + c3 * dot(c3, q) * (1.0 - cs);

  return q;
}
float cloudNoise3(vec3 q) {
  float w1 = vnoise3(q * 3.4 + vec3(4.2, 1.7, 8.3));
  float w2 = vnoise3(q * 3.4 + vec3(9.4, 5.6, 2.1));
  vec3 p = vec3(q.x * 2.4, q.y * 5.0, q.z * 2.4) * 1.7;
  p += vec3(w1, w2, w1 * 0.4 + w2 * 0.6) * 2.0;
  return fbm3(p);
}
float cloudNoise4(vec3 q) {
  float w1 = vnoise3(q * 3.4 + vec3(4.2, 1.7, 8.3));
  float w2 = vnoise3(q * 3.4 + vec3(9.4, 5.6, 2.1));
  float w3 = vnoise3(q * 7.1 + vec3(1.3, 8.6, 5.5));
  vec3 p = vec3(q.x * 2.4, q.y * 5.0, q.z * 2.4) * 1.7;
  p += vec3(w1, w2, w1 * 0.4 + w2 * 0.6) * 2.0 + vec3(w3) * 0.5;
  return fbm4(p);
}
`;

/* ----------------------------------------------------------------------------
   背景：深靛/墨紫夜空 + 星云 + 星点 + 远处暖星 + 行星外圈辉光
   -------------------------------------------------------------------------- */
const BG_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const BG_FRAG = /* glsl */ `
precision highp float;
uniform float uTime;
uniform float uAspect;
uniform float uPx;
uniform float uPlanetR;
uniform vec2  uCenter;
uniform vec2  uHero;
uniform vec2  uDrift;
varying vec2 vUv;

${GLSL_COMMON}

vec3 starLayer(vec2 q, float g, float coverage, float seed, float t, float px, float brightMul) {
  vec2 cell = floor(q / g);
  vec2 f = fract(q / g);
  vec3 h = hash33(vec3(cell, seed));
  float present = step(1.0 - coverage, h.z);
  float mag = clamp((h.z - (1.0 - coverage)) / max(coverage, 1e-4), 0.0, 1.0);
  mag = pow(mag, 2.2);
  vec2 pos = 0.28 + 0.44 * h.xy;      // 留 0.28 格边距：光晕在格内自然衰减，不产生方形切边
  vec2 dv = f - pos;
  dv -= floor(dv + 0.5);
  float dpx = length(dv) * g / px;
  float rpx = 0.55 + 1.25 * mag;
  float core = exp(-dpx * dpx / (rpx * rpx));
  float glow = exp(-dpx * dpx / (rpx * rpx * 5.5)) * 0.42 * mag;
  float tw = 0.70 + 0.30 * sin(t * (0.6 + 2.2 * h.x) + h.y * 43.0 + seed * 7.0);
  vec3 tint = mix(srgb(0.78, 0.85, 1.0), srgb(1.0, 0.88, 0.72), step(0.62, fract(h.x * 7.3 + 0.17)));
  tint = mix(tint, srgb(0.70, 0.92, 0.90), step(0.92, h.y));
  return tint * (core + glow) * present * tw * brightMul * (0.35 + 0.65 * mag);
}

void main() {
  vec2 s = vec2(vUv.x, 1.0 - vUv.y);
  vec2 sp = vec2((s.x - uCenter.x) * uAspect, s.y - uCenter.y);
  vec2 q = sp + uDrift;

  // 底色：深靛 → 墨紫（更暗，托住左侧标题）
  vec3 col = mix(srgb(0.014, 0.018, 0.050), srgb(0.032, 0.030, 0.078), smoothstep(-0.70, 0.45, q.y));
  col = mix(col, srgb(0.016, 0.016, 0.040), smoothstep(0.05, 0.95, q.y));

  // 星云：域扭曲 fbm + 斜向银河带
  vec2 nq = q * vec2(1.0, 1.35);
  vec2 wv = vec2(fbm2d(nq * 1.6 + vec2(4.2, 1.3)), fbm2d(nq * 1.6 + vec2(9.1, 6.4)));
  float n1 = fbm2d(nq * 2.35 + wv * 1.1 + vec2(2.1, 7.7));
  float n2 = fbm2d(nq * 5.0 + wv * 1.6 + vec2(8.3, 3.1));
  float bc = dot(q, vec2(-0.548, 0.837)) + 0.02;
  float band = exp(-bc * bc / (0.235 * 0.235));
  float neb = smoothstep(0.40, 0.82, n1);
  float dust = smoothstep(0.52, 0.86, n2);
  vec3 nebCol = srgb(0.22, 0.18, 0.56) * neb * (0.10 + 0.50 * band);
  nebCol += srgb(0.62, 0.32, 0.30) * dust * band * 0.05;
  nebCol += srgb(0.08, 0.26, 0.38) * dust * (1.0 - band) * 0.15;
  col += nebCol * 0.32;
  col *= 1.0 - 0.24 * (1.0 - smoothstep(0.06, 0.34, abs(bc))) * smoothstep(0.50, 0.80, n2);

  // 远处恒星「余温」的暖光（克制，只留一点暖意）
  vec2 hd = q - uHero;
  float h2 = dot(hd, hd);
  float ember = exp(-h2 * 9.0) * 0.032 + exp(-h2 * 2.2) * 0.0035;
  col += srgb(1.0, 0.58, 0.36) * ember;
  col += vec3(1.0, 0.86, 0.70) * exp(-h2 * 11000.0) * 0.85;

  // 行星外圈的柔光（在行星背后，被行星本体盖住中心）
  float dP = length(sp);
  float dirDot = dot(sp / max(dP, 1e-4), vec2(-0.80, -0.60));
  float side = mix(0.10, 1.0, smoothstep(-0.8, 0.85, dirDot));
  float hp = max(dP - uPlanetR, 0.0);
  float halo = exp(-hp * 7.5) * 0.50 + exp(-hp * 2.6) * 0.09;
  col += srgb(1.0, 0.57, 0.34) * halo * side * 0.105;

  // 星点
  float lf = smoothstep(0.03, 0.46, s.x);
  vec3 stars = vec3(0.0);
  stars += starLayer(q, 0.030, 0.26, 1.1, uTime, uPx, 0.80);
  stars += starLayer(q, 0.052, 0.22, 5.3, uTime, uPx, 1.30);
  stars += starLayer(q, 0.096, 0.20, 9.7, uTime, uPx, 1.85);
  stars *= (0.55 + 0.75 * band) * mix(0.34, 1.0, lf);
  col += stars;

  // 左侧压暗 + 暗角 + 细抖动
  col *= 1.0 - 0.50 * (1.0 - lf);
  float vig = length((s - 0.5) * vec2(1.02, 0.96));
  col *= 1.0 - 0.50 * smoothstep(0.40, 0.86, vig);
  col += (hash12(gl_FragCoord.xy) - 0.5) * 0.005;

  gl_FragColor = vec4(max(col, 0.0), 1.0);
  #include <colorspace_fragment>
}
`;

/* ----------------------------------------------------------------------------
   行星表面
   -------------------------------------------------------------------------- */
const PLANET_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const PLANET_FRAG = /* glsl */ `
precision highp float;
uniform float uTime;
uniform float uSpin;
uniform float uCloudSpin;
uniform vec3  uSun;
uniform float uBump;
uniform float uGrad;
uniform float uExposure;
varying vec3 vDir;

${GLSL_COMMON}
${GLSL_PLANET_FRAME}
${GLSL_CLOUD_FIELD}

void main() {
  vec3 N0 = normalize(vDir);
  vec3 V = normalize(cameraPosition - vDir);
  vec3 L = normalize(uSun);
  vec3 q = planetFrame(N0, uSpin);

  // ---------- 地形场 ----------
  vec3 w = vec3(
    vnoise3(q * 1.35 + vec3(3.1, 7.4, 1.7)),
    vnoise3(q * 1.35 + vec3(8.7, 2.2, 5.1)),
    vnoise3(q * 1.35 + vec3(4.3, 9.6, 6.8))) - 0.5;
  float c = fbm5(q * 1.68 + w * 0.95);
  float d1 = fbm3(q * 5.3 + w * 1.25 + vec3(3.7, 1.3, 8.9));
  float saltN = fbm3(q * 2.7 + w * 0.85 + vec3(17.0, 5.0, 23.0));
  float ridge = ridge3(q * 3.3 + w * 0.62 + vec3(2.0, 6.0, 4.0));
  float tex = fbm3(q * 9.2 + w * 1.7 + vec3(5.3, 2.7, 8.1));
  float tex2 = vnoise3(q * 23.0 + w * 2.0 + vec3(1.9, 6.3, 3.4));

  float e = (c - 0.459) + (d1 - 0.5) * 0.05;   // 0 = 海平面；全表面水域 ≈ 30%
  float landMask = smoothstep(-0.005, 0.005, e);
  float water = 1.0 - landMask;
  float depth = clamp(-e * 5.2, 0.0, 1.0);
  float tEl = clamp(e / 0.22, 0.0, 1.0);

  // ---------- 反照率：深青墨绿盐海（低饱和、只作点缀） ----------
  vec3 seaShallow = srgb(0.24, 0.37, 0.33);
  vec3 seaMid = srgb(0.095, 0.20, 0.21);
  vec3 seaDeep = srgb(0.038, 0.09, 0.105);
  vec3 seaCol = mix(seaShallow, seaMid, smoothstep(0.02, 0.30, depth));
  seaCol = mix(seaCol, seaDeep, smoothstep(0.30, 0.90, depth));
  seaCol *= 0.90 + 0.18 * smoothstep(0.34, 0.74, d1);
  float shelf = 1.0 - smoothstep(0.0, 0.12, depth);
  seaCol = mix(seaCol, srgb(0.24, 0.36, 0.32), shelf * 0.40);
  float brine = smoothstep(0.0, 0.035, depth) * (1.0 - smoothstep(0.03, 0.10, depth));
  seaCol = mix(seaCol, srgb(0.42, 0.47, 0.38), brine * 0.16);

  // ---------- 反照率：赭橙 / 赤陶 / 奶油盐地 / 浅金高原 ----------
  vec3 cSand  = srgb(0.80, 0.60, 0.37);
  vec3 cOchre = srgb(0.82, 0.50, 0.26);
  vec3 cTerra = srgb(0.64, 0.33, 0.19);
  vec3 cRust  = srgb(0.50, 0.26, 0.17);
  vec3 cGold  = srgb(0.86, 0.68, 0.42);
  vec3 cSalt  = srgb(0.91, 0.82, 0.64);
  vec3 cRock  = srgb(0.42, 0.24, 0.17);

  vec3 landCol = mix(cOchre, cTerra, smoothstep(0.16, 0.62, tEl));
  landCol = mix(landCol, cRust, smoothstep(0.66, 1.0, tEl) * 0.36);
  landCol = mix(cSand, landCol, smoothstep(0.015, 0.10, e));
  float v1 = smoothstep(0.36, 0.72, d1);
  landCol = mix(landCol, cGold, v1 * 0.24);
  landCol = mix(landCol, cTerra, smoothstep(0.60, 0.86, 1.0 - d1) * 0.22);
  // 细碎色调纹理（中等尺度）
  landCol = mix(landCol, srgb(0.60, 0.31, 0.18), smoothstep(0.56, 0.78, tex) * 0.28);
  landCol = mix(landCol, cGold, smoothstep(0.32, 0.50, tex) * 0.14);
  landCol *= 0.92 + 0.16 * tex2;

  // 奶油盐地（低地盐盆）
  float saltMask = smoothstep(0.53, 0.68, saltN) * (1.0 - smoothstep(0.025, 0.10, e));
  landCol = mix(landCol, cSalt, saltMask * 0.78);
  // 浅金高原
  float plateau = smoothstep(0.07, 0.19, e) * smoothstep(0.40, 0.64, saltN);
  landCol = mix(landCol, cGold, plateau * 0.30);
  // 海岸盐壳
  float rimBand = smoothstep(0.004, 0.011, e) * (1.0 - smoothstep(0.012, 0.042, e));
  landCol = mix(landCol, srgb(0.92, 0.83, 0.65), rimBand * 0.46);
  float vein = 1.0 - abs(2.0 * tex2 - 1.0);
  float cracks = smoothstep(0.80, 0.96, vein) * (0.22 + 0.55 * saltMask + 0.35 * plateau + 0.15 * rimBand);
  landCol = mix(landCol, srgb(0.58, 0.38, 0.24), cracks * 0.28);
  // 山脉：锈色岩体 + 浅色脊线
  float mtn = smoothstep(0.55, 0.86, ridge) * smoothstep(0.04, 0.14, e);
  landCol = mix(landCol, cRock, mtn * 0.30);
  landCol = mix(landCol, srgb(0.88, 0.68, 0.45), smoothstep(0.66, 0.90, ridge) * smoothstep(0.06, 0.18, e) * 0.30);

  vec3 albedo = mix(landCol, seaCol, water);

  // ---------- 法线：屏幕空间 bump + 水面细波 ----------
  float hb = e * 0.30 + (ridge - 0.45) * 0.17 * smoothstep(0.01, 0.08, e) + (tex - 0.5) * 0.048 + (d1 - 0.5) * 0.028 + (tex2 - 0.5) * 0.012;
  vec2 g = vec2(dFdx(hb), dFdy(hb)) * uGrad;
  vec3 Nb = normalize(N0 + vec3(-g.x, g.y, 0.0) * uBump * smoothstep(0.0, 0.05, e));

  float wn = vnoise3(q * 13.0 + vec3(0.0, uTime * 0.06, 0.0));
  vec2 gw = vec2(dFdx(wn), dFdy(wn)) * uGrad;
  vec3 Nw = normalize(N0 + vec3(-gw.x, gw.y, 0.0) * 0.0022);

  vec3 N = normalize(mix(Nw, Nb, landMask));

  // ---------- 光照：柔和的暖阳 + 深褐紫环境光 ----------
  float ndl = dot(N, L);
  float ndl0 = dot(N0, L);
  float diff = clamp((ndl + 0.26) / 1.26, 0.0, 1.0);
  diff = diff * diff * (3.0 - 2.0 * diff);
  vec3 sunTint = mix(srgb(1.0, 0.66, 0.46), srgb(1.0, 0.93, 0.82), smoothstep(-0.12, 0.45, ndl));
  vec3 sunCol = sunTint * 1.04;
  vec3 ambCol = mix(srgb(0.56, 0.40, 0.40), srgb(0.40, 0.43, 0.62), 0.45) * 0.125;

  vec3 col = albedo * (ambCol + sunCol * diff);

  // 海面高光：窄镜面 + 宽天光；强度克制
  vec3 Hh = normalize(L + V);
  float nh = max(dot(N, Hh), 0.0);
  float spec = pow(nh, 110.0) * 0.75 + pow(nh, 18.0) * 0.035;
  col += sunCol * water * spec * smoothstep(-0.06, 0.25, ndl0);

  // 水面菲涅尔（很轻）
  float fres = pow(1.0 - clamp(dot(N0, V), 0.0, 1.0), 5.0);
  col += srgb(1.0, 0.73, 0.50) * fres * water * smoothstep(-0.12, 0.32, ndl0) * 0.18;

  // 盘面大气散射：暖金边 + 夜侧冷紫边（柔和，不爆白）
  float rim = pow(1.0 - clamp(dot(N0, V), 0.0, 1.0), 3.0);
  float daySide = smoothstep(-0.30, 0.42, ndl0);
  col += srgb(1.0, 0.67, 0.44) * rim * (0.05 + 0.40 * daySide) * 0.52;
  col += srgb(0.36, 0.42, 0.70) * pow(1.0 - clamp(dot(N0, V), 0.0, 1.0), 4.0) * (1.0 - daySide) * 0.18;
  // 夜侧的微弱大气散射：让暗部落在深赭 / 褐紫，而不是死黑
  col += srgb(0.30, 0.29, 0.48) * mix(0.022, 0.115, 1.0 - daySide);

  // 云影（与云层同源，保证受光侧大致对齐）
  vec3 qc = planetFrame(N0, uCloudSpin);
  float cs = smoothstep(0.50, 0.68, cloudNoise3(cloudSwirl(qc)));
  col *= 1.0 - 0.24 * cs * smoothstep(-0.05, 0.25, ndl0);

  col = aces(col * uExposure);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

/* ----------------------------------------------------------------------------
   云层（球壳，alpha）
   -------------------------------------------------------------------------- */
const CLOUD_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const CLOUD_FRAG = /* glsl */ `
precision highp float;
uniform float uTime;
uniform float uSpin;
uniform vec3  uSun;
varying vec3 vDir;

${GLSL_COMMON}
${GLSL_PLANET_FRAME}
${GLSL_CLOUD_FIELD}

void main() {
  vec3 N = normalize(vDir);
  vec3 V = normalize(cameraPosition - vDir);
  vec3 L = normalize(uSun);
  vec3 q = planetFrame(N, uSpin);

  float base = cloudNoise4(cloudSwirl(q));
  float fine = fbm3(vec3(q.x * 7.4, q.y * 13.5, q.z * 7.4) + vec3(21.3, 4.1, 9.7));
  float eq = exp(-q.y * q.y / 0.075);
  float d = base * 0.78 + fine * 0.22 + eq * 0.015;
  float mask = smoothstep(0.40, 0.62, vnoise3(q * 1.7 + vec3(3.3, 8.1, 1.4)));

  float a = smoothstep(0.505, 0.665, d);
  a *= 0.32 + 0.68 * smoothstep(0.40, 0.62, fine);
  a *= 0.60 * (0.50 + 0.50 * mask);

  // 临边淡出，避免云壳在行星轮廓外露边
  float ndv = max(dot(N, V), 0.0);
  a *= smoothstep(0.025, 0.16, ndv);

  float ndl = dot(N, L);
  float lit = smoothstep(-0.26, 0.32, ndl);
  vec3 cday = mix(srgb(0.96, 0.71, 0.50), srgb(0.98, 0.92, 0.82), smoothstep(0.0, 0.45, ndl));
  vec3 cnight = srgb(0.21, 0.22, 0.36) * 0.5;
  vec3 ccol = mix(cnight, cday * 0.86, lit);
  ccol += srgb(1.0, 0.60, 0.36) * pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.0) * 0.16 * (0.3 + 0.7 * lit);

  a *= mix(0.42, 1.0, lit);
  gl_FragColor = vec4(ccol, clamp(a, 0.0, 1.0));
  #include <colorspace_fragment>
}
`;

/* ----------------------------------------------------------------------------
   大气壳（BackSide，加色：贴着行星轮廓的一圈暖金辉光 + 冷紫夜侧）
   -------------------------------------------------------------------------- */
const ATMO_VERT = /* glsl */ `
varying vec3 vW;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vW = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const ATMO_FRAG = /* glsl */ `
precision highp float;
uniform vec3 uSun;
varying vec3 vW;

${GLSL_COMMON}

void main() {
  vec3 r = normalize(vW);
  vec3 V = normalize(cameraPosition - vW);
  float mu = clamp(-dot(r, V), 0.0, 1.0);
  float g = clamp(mu * 2.80, 0.0, 1.0);
  float glow = pow(g, 3.2) * 0.46 + pow(g, 1.5) * 0.040;
  float sd = dot(r, normalize(uSun));
  float lit = smoothstep(-0.55, 0.42, sd);
  vec3 warm = srgb(1.0, 0.64, 0.38);
  vec3 cool = srgb(0.42, 0.48, 0.80);
  vec3 col = mix(cool * 0.42, warm, lit);
  float inten = glow * (0.16 + 0.76 * lit);
  gl_FragColor = vec4(col * inten * 0.92, 1.0);
  #include <colorspace_fragment>
}
`;

/* ----------------------------------------------------------------------------
   双月（盐月 = 浅杏色高反照率；小铃月 = 青灰）
   -------------------------------------------------------------------------- */
const MOON_VERT = /* glsl */ `
varying vec3 vObj;
varying vec3 vW;
varying vec3 vN;
void main() {
  vObj = position;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vW = wp.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const MOON_FRAG = /* glsl */ `
precision highp float;
uniform vec3 uSun;
uniform vec3 uBase;
uniform vec3 uDark;
uniform vec3 uBright;
varying vec3 vObj;
varying vec3 vW;
varying vec3 vN;

${GLSL_COMMON}

void main() {
  vec3 n = normalize(vN);
  vec3 V = normalize(cameraPosition - vW);
  vec3 op = normalize(vObj);
  vec3 L = normalize(uSun);

  float m1 = fbm4(op * 2.1 + vec3(1.7, 4.2, 8.3));
  float m2 = fbm3(op * 5.3 + vec3(7.1, 2.2, 4.4));
  float maria = smoothstep(0.46, 0.61, m1);
  vec3 alb = mix(uBase, uDark, maria * 0.62);
  alb = mix(alb, uBright, smoothstep(0.56, 0.80, m2) * 0.35);
  alb *= 0.86 + 0.26 * m2;

  float ndl = dot(n, L);
  float diff = clamp((ndl + 0.05) / 1.05, 0.0, 1.0);
  diff = pow(diff, 1.1);
  vec3 sunTint = mix(srgb(1.0, 0.62, 0.4), srgb(1.0, 0.90, 0.78), smoothstep(0.0, 0.4, ndl));
  vec3 col = alb * (srgb(0.30, 0.34, 0.55) * 0.060 + sunTint * diff * 1.02);
  float rim = pow(1.0 - clamp(dot(n, V), 0.0, 1.0), 3.0);
  col += alb * rim * 0.12;

  col = aces(col);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

/* ----------------------------------------------------------------------------
   叠加层：轨道弧 + 刻度 + 月晕 + 尘埃粒子（加色）
   -------------------------------------------------------------------------- */
const OVERLAY_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const OVERLAY_FRAG = /* glsl */ `
precision highp float;
uniform float uTime;
uniform float uAspect;
uniform float uPx;
uniform float uPlanetR;
uniform vec2  uCenter;
uniform vec4  uArcA;     // x = 半径(H), y = a0, z = a1, w = seed
uniform vec4  uArcB;
uniform vec2  uMoonA;    // 盐月屏幕位置 (sp, H 单位)
uniform vec2  uMoonB;
uniform vec2  uMoonSize; // 月半径 (H 单位)
uniform vec2  uDrift;
varying vec2 vUv;

${GLSL_COMMON}

float arcLayer(vec2 sp, vec4 arc) {
  float r = length(sp);
  float ang = atan(sp.y, sp.x);
  if (ang < 0.0) ang += TAU;
  float a0 = arc.y;
  float a1 = arc.z;
  float inRange = smoothstep(a0, a0 + 0.09, ang) * (1.0 - smoothstep(a1 - 0.16, a1, ang));
  if (inRange <= 0.0) return 0.0;

  float d = abs(r - arc.x);
  float aa = max(fwidth(d), uPx * 0.55);
  float coreW = uPx * 0.70;
  float line = 1.0 - smoothstep(coreW, coreW + aa * 1.7, d);
  float halo = exp(-d / (uPx * 3.2)) * 0.26;

  // 每 6° 一根短刻度，朝外
  float period = 0.105;
  float ta = (ang - a0) / period;
  float tw = abs(fract(ta) - 0.5) * period * arc.x;
  float tickA = 1.0 - smoothstep(uPx * 0.42, uPx * 0.42 + aa, tw);
  float tickR = smoothstep(arc.x + uPx * 1.6, arc.x + uPx * 2.1, r)
              * (1.0 - smoothstep(arc.x + uPx * 4.4, arc.x + uPx * 5.0, r));
  float ticks = tickA * tickR * 0.70;

  return (line * 0.90 + halo + ticks) * inRange;
}

void main() {
  vec2 s = vec2(vUv.x, 1.0 - vUv.y);
  vec2 sp = vec2((s.x - uCenter.x) * uAspect, s.y - uCenter.y);
  vec3 col = vec3(0.0);

  // 轨道弧（在行星盘面内不画）
  float outside = smoothstep(uPlanetR * 0.99, uPlanetR * 1.03, length(sp));
  float aA = arcLayer(sp, uArcA) * outside;
  float aB = arcLayer(sp, uArcB) * outside;
  col += srgb(1.0, 0.85, 0.66) * aA * 0.58;
  col += srgb(0.72, 0.84, 1.0) * aB * 0.46;

  // 月晕
  vec2 dA = sp - uMoonA;
  float rA = length(dA) / max(uMoonSize.x, 1e-5);
  col += srgb(1.0, 0.82, 0.58) * (exp(-rA * rA * 0.28) * 0.11 + exp(-rA * 1.6) * 0.022);
  vec2 dB = sp - uMoonB;
  float rB = length(dB) / max(uMoonSize.y, 1e-5);
  col += srgb(0.78, 0.86, 1.0) * (exp(-rB * rB * 0.28) * 0.08 + exp(-rB * 1.6) * 0.018);

  // 尘埃 / 前景微尘（两层 + 大颗散景）
  vec2 dq = sp + uDrift * 0.6;
  float dustFade = smoothstep(0.02, 0.28, s.x);
  for (int i = 0; i < 2; i++) {
    float g = i == 0 ? 0.079 : 0.168;
    vec2 cell = floor(dq / g);
    vec2 f = fract(dq / g);
    vec3 h = hash33(vec3(cell, 31.0 + float(i) * 13.0));
    float present = step(i == 0 ? 0.80 : 0.86, h.z);
    vec2 cpos = vec2(0.2) + 0.6 * h.xy;
    cpos += 0.10 * vec2(sin(uTime * (0.11 + h.x * 0.10) + h.y * 31.0),
                        cos(uTime * (0.09 + h.y * 0.12) + h.x * 27.0));
    float dpx = length(f - cpos) * g / uPx;
    float rad = (i == 0 ? 0.7 + 2.2 * h.x : 2.4 + 4.0 * h.x);
    float mot = exp(-dpx * dpx / (rad * rad)) * present * (0.18 + 0.30 * h.y);
    mot *= 0.72 + 0.28 * sin(uTime * (0.5 + h.x) + h.y * 20.0);
    vec3 dcol = mix(srgb(1.0, 0.82, 0.60), srgb(0.82, 0.84, 1.0), step(0.62, h.x));
    col += dcol * mot * dustFade * (i == 0 ? 1.15 : 0.62);
  }

  gl_FragColor = vec4(max(col, 0.0), 1.0);
  #include <colorspace_fragment>
}
`;

/* ============================================================================
   WebGL 舞台
   ========================================================================== */

class PlanetGLStage {
  constructor(canvas, opts) {
    this.canvas = canvas;
    this.opts = opts;
    this.mode = 'webgl';
    this.isFallback = false;
    this.error = null;
    this.disposed = false;
    this.active = true;
    this.hidden = false;
    this.inView = true;
    this.reducedMotion = false;
    this.manualReduced = false;
    this.qualityScale = 1;
    this.downgrades = 0;
    this.layout = null;
    this.dpr = 1;
    this.width = 1;
    this.height = 1;
    this.elapsed = 0;
    this.lastTs = 0;
    this.rafId = 0;
    this.pointer = { x: 0, y: 0, tx: 0, ty: 0 };
    this.frameMs = 16.7;
    this.fps = 60;
    this.readyResolve = null;
    this.ready = new Promise((res) => { this.readyResolve = res; });
    this._listeners = [];
    this._geometries = [];
    this._materials = [];
    this._shaderError = null;
    this._perf = { n: 0, acc: 0 };
    this._firstFrame = true;
    this._fallbackAfterLoss = null;
    this.spinBase = Number.isFinite(opts.spinBase) ? opts.spinBase : SPIN_BASE;
    // 互动自转状态：自转相位 / 云层相对漂移 / 松手惯性 / 当前拖动
    this.spinAngle = this.spinBase;
    this.cloudDrift = 0;
    this.spinInertia = 0;
    this.spinDrag = null;
    this.userInteracted = false;

    this._init();
  }

  // ---------------------------------------------------------------- init
  _init() {
    const canvas = this.canvas;
    const opts = this.opts;

    // 自己拿 context，便于把「无 WebGL」与「初始化失败」精确区分并降级
    let gl = null;
    try {
      gl = canvas.getContext('webgl2', {
        antialias: true,
        alpha: false,
        depth: true,
        stencil: false,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: false,
      });
    } catch (e) {
      gl = null;
    }
    if (!gl) throw new Error('WebGL2 unavailable');

    const renderer = new THREE.WebGLRenderer({
      canvas,
      context: gl,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer = renderer;
    this.gl = gl;
    renderer.autoClear = false;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.setClearColor(0x07080f, 1);
    renderer.info.autoReset = false;
    renderer.debug.checkShaderErrors = true;
    renderer.debug.onShaderError = (glc, program, vs, fs) => {
      const vl = glc.getShaderInfoLog(vs) || '';
      const fl = glc.getShaderInfoLog(fs) || '';
      const pl = glc.getProgramInfoLog(program) || '';
      this._shaderError = `shader error\nVS:\n${vl}\nFS:\n${fl}\nPROGRAM:\n${pl}`;
      console.error('[xirang-planet] GLSL compile/link failed:', this._shaderError);
    };

    // ---- scenes / cameras
    this.camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 80);
    this.orthoCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.scene = new THREE.Scene();
    this.bgScene = new THREE.Scene();
    this.overlayScene = new THREE.Scene();

    // ---- uniforms
    const U = (this.u = {
      time: { value: 0 },
      spin: { value: this.spinBase },
      cloudSpin: { value: this.spinBase },
      sun: { value: SUN.clone() },
      bump: { value: 0.24 },
      grad: { value: 900 },
      exposure: { value: 0.90 },
      // bg
      bgPx: { value: 1 / 900 },
      bgAspect: { value: 1.6 },
      bgCenter: { value: new THREE.Vector2(0.67, 0.52) },
      bgPlanetR: { value: 0.38 },
      bgHero: { value: new THREE.Vector2(-0.95, -0.4) },
      bgDrift: { value: new THREE.Vector2(0, 0) },
      // overlay
      ovPx: { value: 1 / 900 },
      ovAspect: { value: 1.6 },
      ovCenter: { value: new THREE.Vector2(0.67, 0.52) },
      ovPlanetR: { value: 0.38 },
      arcA: { value: new THREE.Vector4(0.4446, 203 * DEG, 320 * DEG, 1) },
      arcB: { value: new THREE.Vector4(0.423, 297 * DEG, 354 * DEG, 2) },
      moonA: { value: new THREE.Vector2() },
      moonB: { value: new THREE.Vector2() },
      moonSize: { value: new THREE.Vector2(0.038, 0.017) },
      ovDrift: { value: new THREE.Vector2(0, 0) },
    });

    // ---- background quad
    const fsGeo = new THREE.PlaneGeometry(2, 2);
    this._geometries.push(fsGeo);
    this.bgMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: U.time,
        uAspect: U.bgAspect,
        uPx: U.bgPx,
        uCenter: U.bgCenter,
        uPlanetR: U.bgPlanetR,
        uHero: U.bgHero,
        uDrift: U.bgDrift,
      },
      vertexShader: BG_VERT,
      fragmentShader: BG_FRAG,
      depthTest: false,
      depthWrite: false,
    });
    this._materials.push(this.bgMat);
    const bgMesh = new THREE.Mesh(fsGeo, this.bgMat);
    bgMesh.frustumCulled = false;
    bgMesh.renderOrder = -100;
    this.bgScene.add(bgMesh);

    // ---- planet
    const planetGeo = new THREE.SphereGeometry(1, 160, 110);
    this._geometries.push(planetGeo);
    this.planetMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: U.time,
        uSpin: U.spin,
        uCloudSpin: U.cloudSpin,
        uSun: U.sun,
        uBump: U.bump,
        uGrad: U.grad,
        uExposure: U.exposure,
      },
      vertexShader: PLANET_VERT,
      fragmentShader: PLANET_FRAG,
    });
    this._materials.push(this.planetMat);
    const planet = new THREE.Mesh(planetGeo, this.planetMat);
    planet.frustumCulled = false;
    planet.renderOrder = 0;
    this.scene.add(planet);

    // ---- clouds
    const cloudGeo = new THREE.SphereGeometry(1.013, 112, 72);
    this._geometries.push(cloudGeo);
    this.cloudMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: U.time,
        uSpin: U.cloudSpin,
        uSun: U.sun,
      },
      vertexShader: CLOUD_VERT,
      fragmentShader: CLOUD_FRAG,
      transparent: true,
      depthTest: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });
    this._materials.push(this.cloudMat);
    const clouds = new THREE.Mesh(cloudGeo, this.cloudMat);
    clouds.frustumCulled = false;
    clouds.renderOrder = 2;
    this.scene.add(clouds);
    this.clouds = clouds;

    // ---- atmosphere shell
    const atmoGeo = new THREE.SphereGeometry(1.075, 96, 64);
    this._geometries.push(atmoGeo);
    this.atmoMat = new THREE.ShaderMaterial({
      uniforms: { uSun: U.sun },
      vertexShader: ATMO_VERT,
      fragmentShader: ATMO_FRAG,
      side: THREE.BackSide,
      transparent: true,
      depthTest: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this._materials.push(this.atmoMat);
    const atmo = new THREE.Mesh(atmoGeo, this.atmoMat);
    atmo.frustumCulled = false;
    atmo.renderOrder = 3;
    this.scene.add(atmo);
    this.atmo = atmo;
    if (opts.atmosphere === false) this.atmo.visible = false;

    // ---- moons
    const moonGeo = new THREE.SphereGeometry(1, 56, 40);
    this._geometries.push(moonGeo);
    const mkMoon = (base, dark, bright) => {
      const m = new THREE.ShaderMaterial({
        uniforms: {
          uSun: U.sun,
          uBase: { value: new THREE.Color(base) },
          uDark: { value: new THREE.Color(dark) },
          uBright: { value: new THREE.Color(bright) },
        },
        vertexShader: MOON_VERT,
        fragmentShader: MOON_FRAG,
      });
      this._materials.push(m);
      const mesh = new THREE.Mesh(moonGeo, m);
      mesh.frustumCulled = false;
      mesh.renderOrder = 1;
      this.scene.add(mesh);
      return mesh;
    };
    this.moonA = mkMoon('#edcfa2', '#b88b62', '#f8e8cd'); // 盐月：浅杏
    this.moonB = mkMoon('#9aa8b2', '#586673', '#cdd9de'); // 小铃月：青灰
    if (opts.clouds === false) this.clouds.visible = false;

    // ---- overlay quad
    const ovGeo = new THREE.PlaneGeometry(2, 2);
    this._geometries.push(ovGeo);
    this.ovMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: U.time,
        uAspect: U.ovAspect,
        uPx: U.ovPx,
        uPlanetR: U.ovPlanetR,
        uCenter: U.ovCenter,
        uArcA: U.arcA,
        uArcB: U.arcB,
        uMoonA: U.moonA,
        uMoonB: U.moonB,
        uMoonSize: U.moonSize,
        uDrift: U.ovDrift,
      },
      vertexShader: OVERLAY_VERT,
      fragmentShader: OVERLAY_FRAG,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this._materials.push(this.ovMat);
    const ovMesh = new THREE.Mesh(ovGeo, this.ovMat);
    ovMesh.frustumCulled = false;
    ovMesh.renderOrder = 50;
    this.overlayScene.add(ovMesh);

    // ---- reduced motion 初始化
    let mqMatches = false;
    try {
      this.mq = window.matchMedia('(prefers-reduced-motion: reduce)');
      mqMatches = this.mq.matches;
    } catch (e) {
      this.mq = null;
    }
    if (typeof opts.reducedMotion === 'boolean') {
      this.reducedMotion = opts.reducedMotion;
      this.manualReduced = true;
    } else {
      this.reducedMotion = mqMatches;
    }

    // ---- events
    this._bind();
    this.resize();

    // ---- first render (risky: shader compile)
    this._updateScene(0);
    this._render();
    if (this._shaderError) throw new Error(this._shaderError);

    // context lost → graceful 2D fallback
    this._listen(canvas, 'webglcontextlost', (e) => {
      e.preventDefault();
      this._onContextLost();
    });

    // start
    this._firstFrame = false;
    canvas.dataset.planetState = 'webgl';
    canvas.classList.add('xirang-planet--ready');
    this._startLoop();
    this._markReady();
  }

  _listen(target, type, fn, options) {
    target.addEventListener(type, fn, options);
    this._listeners.push([target, type, fn, options]);
  }

  // ---------------------------------------------------------------- 首页互动
  // 只改「自转相位 spinAngle / 云层相对漂移」；planetFrame() 里的倾角常量
  // （rotZ -0.32、rotX 0.10）与相机、网格姿态一律不动。
  _planetHit(clientX, clientY) {
    const L = this.layout;
    if (!L) return false;
    const dx = clientX - L.cx * this.width;
    const dy = clientY - L.cy * this.height;
    const r = L.rH * this.height + 12; // 多给 12px 的抓取余量
    return dx * dx + dy * dy <= r * r;
  }

  _beginSpinDrag(e) {
    if (this.disposed) return;
    const now = performance.now();
    this.spinDrag = {
      pointerId: e.pointerId, lastX: e.clientX, lastY: e.clientY, lastT: now,
      startX: e.clientX, startY: e.clientY, startT: now, startAngle: this.spinAngle,
      velocity: 0, moved: 0,
    };
    this.spinInertia = 0;
    this.userInteracted = true;
    try { this.canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    this.canvas.classList.remove('xirang-planet--grabbable');
    this.canvas.classList.add('xirang-planet--dragging');
    if (e.cancelable) e.preventDefault();
    if (typeof this.opts.onInteract === 'function') {
      try { this.opts.onInteract(this); } catch (err) { /* ignore */ }
    }
  }

  _moveSpinDrag(e) {
    const drag = this.spinDrag;
    if (!drag || e.pointerId !== drag.pointerId) return;
    if (e.cancelable) e.preventDefault();
    const now = performance.now();
    const dx = e.clientX - drag.lastX;
    const dy = e.clientY - drag.lastY;
    if (!dx && !dy) return;
    const L = this.layout;
    const radiusPx = Math.max(80, L ? L.rH * this.height : this.height * 0.3);
    const dt = Math.max(0.001, (now - drag.lastT) / 1000);
    // 横向拖动 → 画面里的地表跟手：向右拖，spin 减小（表面向右转）。
    const step = -(dx / radiusPx) * SPIN_DRAG_GAIN;
    this.spinAngle += step;
    drag.moved += Math.abs(dx) + Math.abs(dy);
    const inst = clamp(step / dt, -SPIN_INERTIA_MAX, SPIN_INERTIA_MAX);
    drag.velocity = drag.velocity * 0.68 + inst * 0.32;
    drag.lastX = e.clientX;
    drag.lastY = e.clientY;
    drag.lastT = now;
    // prefers-reduced-motion 时循环是停的，拖动时手动画一帧；松手即停在新角度。
    if (this.reducedMotion) this._renderNow();
  }

  _endSpinDrag(e, { cancel = false, release = true } = {}) {
    const drag = this.spinDrag;
    if (!drag) return;
    this.spinDrag = null;
    if (release) { try { this.canvas.releasePointerCapture(drag.pointerId); } catch (err) { /* ignore */ } }
    this.canvas.classList.remove('xirang-planet--dragging');
    const now = performance.now();
    if (!cancel) {
      const held = now - drag.startT;
      if (drag.moved < 6 && held < 450) {
        // 轻点：给一点很小的前向推力，让人确实感觉到它听懂了这一下。
        this.spinInertia = clamp(this.spinInertia + SPIN_TAP_NUDGE, -SPIN_INERTIA_MAX, SPIN_INERTIA_MAX);
      } else {
        // 松手时若已经停住一会儿，速度自然衰减；否则按拖动惯性甩出去。
        const idle = Math.max(0, (now - drag.lastT) / 1000);
        this.spinInertia = clamp(drag.velocity * Math.exp(-idle * 5.0), -SPIN_INERTIA_MAX, SPIN_INERTIA_MAX);
      }
      if (this.reducedMotion) this.spinInertia = 0;
    }
    if (e && Number.isFinite(e.clientX) && !this.reducedMotion && this._planetHit(e.clientX, e.clientY)) {
      this.canvas.classList.add('xirang-planet--grabbable');
    }
    if (this.reducedMotion) this._renderNow();
  }

  _cancelSpinDrag() {
    if (this.spinDrag) this._endSpinDrag(null, { cancel: true, release: true });
    if (this.canvas) this.canvas.classList.remove('xirang-planet--dragging', 'xirang-planet--grabbable');
  }

  _bind() {
    const canvas = this.canvas;
    const opts = this.opts;

    if (typeof ResizeObserver !== 'undefined') {
      this._ro = new ResizeObserver(() => this.resize());
      this._ro.observe(canvas);
    }
    this._listen(window, 'resize', () => this.resize());
    this._listen(document, 'visibilitychange', () => {
      this.hidden = !!document.hidden;
      if (this.hidden) this._stopLoop();
      else this._startLoop();
    });
    this.hidden = !!document.hidden;

    if (typeof IntersectionObserver !== 'undefined') {
      try {
        this._io = new IntersectionObserver((entries) => {
          const e = entries[entries.length - 1];
          this.inView = e ? e.isIntersecting : true;
          if (this.inView) this._startLoop();
          else this._stopLoop();
        }, { threshold: 0 });
        this._io.observe(canvas);
      } catch (e) { /* ignore */ }
    }

    if (opts.parallax !== false) {
      this._listen(window, 'pointermove', (e) => {
        if (e.pointerType === 'touch') return;
        const w = window.innerWidth || 1;
        const h = window.innerHeight || 1;
        this.pointer.tx = clamp((e.clientX / w - 0.5) * 2, -1, 1);
        this.pointer.ty = clamp((e.clientY / h - 0.5) * 2, -1, 1);
      }, { passive: true });
      this._listen(window, 'pointerleave', () => { this.pointer.tx = 0; this.pointer.ty = 0; });
      this._listen(window, 'blur', () => { this.pointer.tx = 0; this.pointer.ty = 0; });
    }

    if (this.mq) {
      const onMq = () => {
        if (this.manualReduced || this.disposed) return;
        this.reducedMotion = this.mq.matches;
        this._onReducedChanged();
      };
      if (typeof this.mq.addEventListener === 'function') {
        this.mq.addEventListener('change', onMq);
        this._listeners.push([this.mq, 'change', onMq, undefined]);
      } else if (typeof this.mq.addListener === 'function') {
        this.mq.addListener(onMq);
        this._listeners.push([this.mq, 'removeListener', null, null]);
        this._mqLegacy = onMq;
      }
    }

    // ---- 按住星球拖动（鼠标 / 触摸 / 笔）：只绕既有倾角轴改自转相位 ----
    this._listen(canvas, 'pointerdown', (e) => {
      if (!this.active || this.disposed) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (!this._planetHit(e.clientX, e.clientY)) return;
      this._beginSpinDrag(e);
    }, { passive: false });
    this._listen(canvas, 'pointermove', (e) => {
      if (this.spinDrag && e.pointerId === this.spinDrag.pointerId) this._moveSpinDrag(e);
    }, { passive: false });
    this._listen(canvas, 'pointerup', (e) => {
      if (this.spinDrag && e.pointerId === this.spinDrag.pointerId) this._endSpinDrag(e);
    });
    this._listen(canvas, 'pointercancel', (e) => {
      if (this.spinDrag && e.pointerId === this.spinDrag.pointerId) this._endSpinDrag(e, { cancel: true });
    });
    this._listen(canvas, 'lostpointercapture', (e) => {
      if (this.spinDrag && e.pointerId === this.spinDrag.pointerId) this._endSpinDrag(null, { cancel: true, release: false });
    });
    // hover：只有指针在星球圆盘内才显示 grab 光标。
    this._listen(window, 'pointermove', (e) => {
      if (!this.active || this.disposed || this.spinDrag) return;
      const over = e.pointerType !== 'touch' && this._planetHit(e.clientX, e.clientY);
      canvas.classList.toggle('xirang-planet--grabbable', over);
    }, { passive: true });
    this._listen(window, 'pointerleave', () => canvas.classList.remove('xirang-planet--grabbable'));
    this._listen(window, 'blur', () => {
      canvas.classList.remove('xirang-planet--grabbable');
      if (this.spinDrag) this._endSpinDrag(null, { cancel: true, release: true });
    });
  }

  // ---------------------------------------------------------------- sizing
  _currentDpr() {
    const opts = this.opts;
    if (opts.pixelRatio) return clamp(opts.pixelRatio, 0.5, 2.5);
    const device = window.devicePixelRatio || 1;
    const small = Math.min(this.width, this.height) < 620 ||
      (window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    const cap = opts.dprCap != null ? opts.dprCap : (small ? 1.35 : 1.75);
    return Math.min(device, cap);
  }

  resize() {
    if (this.disposed) return;
    const canvas = this.canvas;
    let w = canvas.clientWidth;
    let h = canvas.clientHeight;
    if (!w) w = (canvas.parentElement && canvas.parentElement.clientWidth) || window.innerWidth || 1;
    if (!h) h = (canvas.parentElement && canvas.parentElement.clientHeight) || window.innerHeight || 1;
    w = Math.max(1, Math.round(w));
    h = Math.max(1, Math.round(h));
    if (w === this.width && h === this.height && this._sized) return;

    this.width = w;
    this.height = h;
    this._sized = true;
    const L = computeLayout(w, h);
    this.layout = L;

    const d = cameraDistanceFor(L.rH);
    this.camDist = d;

    const baseDpr = this._currentDpr();
    this.baseDpr = baseDpr;
    const dpr = Math.max(0.6, baseDpr * this.qualityScale);
    this.dpr = dpr;

    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);

    const cam = this.camera;
    cam.aspect = w / h;
    cam.near = Math.max(0.1, d - 1.6);
    cam.far = d + 30;
    cam.setViewOffset(w, h, -(L.cx - 0.5) * w, -(L.cy - 0.5) * h, w, h);
    cam.updateProjectionMatrix();
    cam.position.set(0, 0, d);
    cam.lookAt(0, 0, 0);

    const U = this.u;
    U.bgAspect.value = L.aspect;
    U.bgCenter.value.set(L.cx, L.cy);
    U.bgPlanetR.value = L.rH;
    U.bgHero.value.set(L.hero[0], L.hero[1]);
    U.bgPx.value = 1 / h;
    U.ovAspect.value = L.aspect;
    U.ovCenter.value.set(L.cx, L.cy);
    U.ovPlanetR.value = L.rH;
    U.ovPx.value = 1 / h;
    U.arcA.value.set(L.orbA.rMul * L.rH, L.orbA.a0, L.orbA.a1, 1);
    U.arcB.value.set(L.orbB.rMul * L.rH, L.orbB.a0, L.orbB.a1, 2);
    U.moonSize.value.set(L.orbA.rRel * L.rH, L.orbB.rRel * L.rH);
    U.grad.value = Math.max(1, h * dpr);
    U.bump.value = 0.105;
    this._updateMoons();
    // 尺寸 / DPR 变化会重建 drawing buffer（内容被清空）；立刻补一帧，避免等下一个 RAF
    // 期间露出空画布（防缩放 / 自适应降质时的单帧空白）。
    this._renderNow();
  }

  _updateMoons() {
    const L = this.layout;
    if (!L) return;
    const t = this.elapsed;
    const d = this.camDist;
    const place = (orb, mesh, moonIdx) => {
      const ang = orb.ang + orb.sway * Math.sin(t * orb.speed + orb.phase);
      const rr = orb.rMul * L.rH;
      const spx = Math.cos(ang) * rr;
      const spy = Math.sin(ang) * rr;
      const wph = 2 * TAN_HALF_FOV * (d - orb.z);
      mesh.position.set(spx * wph, -spy * wph, orb.z);
      const rad = orb.rRel * L.rH * wph;
      mesh.scale.setScalar(rad);
      return [spx, spy];
    };
    const a = place(L.orbA, this.moonA, 0);
    const b = place(L.orbB, this.moonB, 1);
    this.u.moonA.value.set(a[0], a[1]);
    this.u.moonB.value.set(b[0], b[1]);
    this._moonSp = { a, b };
  }

  // ---------------------------------------------------------------- loop
  _wantRun() {
    return !this.disposed && this.active && !this.hidden && this.inView && !this.reducedMotion;
  }

  _startLoop() {
    if (this.rafId || !this._wantRun()) return;
    this.lastTs = 0;
    this._running = true;
    this.rafId = requestAnimationFrame(this._tick);
  }

  _stopLoop() {
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.rafId = 0;
    this._running = false;
  }

  _tick = (ts) => {
    this.rafId = 0;
    if (!this._wantRun()) { this._running = false; return; }
    this._running = true;
    if (!this.lastTs) this.lastTs = ts;
    let dt = (ts - this.lastTs) / 1000;
    this.lastTs = ts;
    if (!(dt > 0)) dt = 1 / 60;
    const rawDt = dt;
    dt = Math.min(dt, 0.05);
    this.elapsed += dt;

    this._updateScene(dt);
    this._render();

    // 帧时统计 + 自适应降采样（最多 2 次）
    if (rawDt < 0.5) {
      this.frameMs += (rawDt * 1000 - this.frameMs) * 0.06;
      this.fps = 1000 / Math.max(1, this.frameMs);
    }
    if (this.opts.adaptiveQuality !== false && this.elapsed > 2.0 && this.downgrades < 2) {
      const p = this._perf;
      p.n++;
      p.acc += Math.min(rawDt, 0.1);
      if (p.n >= 50) {
        const avg = p.acc / p.n;
        p.n = 0; p.acc = 0;
        if (avg > 0.029) {
          this.downgrades++;
          this.qualityScale = Math.max(0.55, this.qualityScale * 0.78);
          this._sized = false;
          this.resize();
        }
      }
    }

    this.rafId = requestAnimationFrame(this._tick);
  };

  _updateScene(dt) {
    const U = this.u;
    const t = this.elapsed;
    const L = this.layout;
    if (!L) return;

    // 指针视差平滑
    const k = 1 - Math.exp(-Math.min(dt, 0.05) * 3.0);
    this.pointer.x += (this.pointer.tx - this.pointer.x) * k;
    this.pointer.y += (this.pointer.ty - this.pointer.y) * k;

    // 相机缓慢漂移 + 极轻指针视差
    const driftX = Math.sin(t * 0.11) * 0.020 + this.pointer.x * 0.040;
    const driftY = Math.sin(t * 0.083 + 1.7) * 0.013 + this.pointer.y * 0.026;
    this.camera.position.set(driftX, driftY, this.camDist);
    this.camera.lookAt(0, 0, 0);

    U.time.value = t;
    // 自转：拖动时相位由指针直接驱动；松手后有惯性并指数衰减，最后回到 SPIN_RATE 的缓缓自转。
    if (!this.spinDrag) {
      this.spinAngle += (SPIN_RATE + this.spinInertia) * dt;
      this.spinInertia *= Math.exp(-dt * SPIN_INERTIA_DAMP);
      if (Math.abs(this.spinInertia) < 0.0015) this.spinInertia = 0;
    }
    this.cloudDrift += CLOUD_DRIFT_RATE * dt;
    U.spin.value = this.spinAngle;
    U.cloudSpin.value = this.spinAngle + this.cloudDrift;
    U.bgDrift.value.set(driftX * 0.8, -driftY * 0.8);
    U.ovDrift.value.set(driftX * 0.5, -driftY * 0.5);
    this._updateMoons();
  }

  _renderNow() {
    if (this.disposed) return;
    this._updateScene(0);
    this._render();
  }

  _render() {
    const r = this.renderer;
    if (!r) return;
    r.info.reset();
    r.clear(true, true, true);
    r.render(this.bgScene, this.orthoCam);
    r.render(this.scene, this.camera);
    r.render(this.overlayScene, this.orthoCam);
    if (this._firstFrame) {
      this._firstFrame = false;
      // 等一帧确认 shader 真的链接成功
    }
  }

  _markReady() {
    const c = this.canvas;
    c.dataset.planetReady = '1';
    try { this.opts.onReady && this.opts.onReady(this.api || this); } catch (e) { /* ignore */ }
    if (this.readyResolve) { this.readyResolve(); this.readyResolve = null; }
  }

  // ---------------------------------------------------------------- control
  spinBy(radians = 0) {
    if (this.disposed || !Number.isFinite(radians)) return this.spinAngle;
    this.spinAngle += Number(radians);
    this.userInteracted = true;
    if (this.reducedMotion || !this._running) this._renderNow();
    return this.spinAngle;
  }

  setActive(active) {
    if (this.disposed) return;
    this.active = !!active;
    if (!this.active) this._cancelSpinDrag();
    if (this.active) this._startLoop();
    else this._stopLoop();
  }

  setReducedMotion(flag) {
    if (this.disposed) return;
    this.manualReduced = true;
    const next = !!flag;
    if (next === this.reducedMotion) return;
    this.reducedMotion = next;
    this._onReducedChanged();
  }

  _onReducedChanged() {
    if (this.reducedMotion) {
      this._cancelSpinDrag();
      this.spinInertia = 0;
      this._stopLoop();
      this.elapsed = 12.0; // 静止构图：取一个好看的相位
      if (!this.userInteracted) {
        this.spinAngle = this.spinBase + 12.0 * SPIN_RATE;
        this.cloudDrift = 12.0 * CLOUD_DRIFT_RATE;
      }
      this.pointer.x = 0; this.pointer.y = 0; this.pointer.tx = 0; this.pointer.ty = 0;
      this._renderNow();
    } else {
      this.lastTs = 0;
      this._startLoop();
    }
  }

  getDiagnostics() {
    const r = this.renderer;
    const L = this.layout;
    return {
      mode: this.mode,
      width: this.width,
      height: this.height,
      dpr: +this.dpr.toFixed(3),
      baseDpr: this.baseDpr,
      qualityScale: this.qualityScale,
      downgrades: this.downgrades,
      fps: Math.round(this.fps),
      frameMs: +this.frameMs.toFixed(2),
      drawCalls: r ? r.info.render.calls : 0,
      triangles: r ? r.info.render.triangles : 0,
      elapsed: +this.elapsed.toFixed(2),
      reducedMotion: this.reducedMotion,
      active: this.active,
      running: !!this.rafId,
      shaderError: this._shaderError || null,
      interactive: true,
      spinAngle: +this.spinAngle.toFixed(4),
      spinInertia: +this.spinInertia.toFixed(3),
      dragging: !!this.spinDrag,
      planetCenterPx: L ? [Math.round(L.cx * this.width), Math.round(L.cy * this.height)] : null,
      planetRadiusPx: L ? Math.round(L.rH * this.height) : null,
    };
  }

  // ---------------------------------------------------------------- fallback on lost
  _onContextLost() {
    if (this.disposed) return;
    this._cancelSpinDrag();
    this._stopLoop();
    try {
      this._fallbackAfterLoss = createFallbackStage(this.canvas, {
        ...this.opts,
        reducedMotion: this.reducedMotion,
      }, new Error('webglcontextlost'), true);
      this.mode = 'fallback';
      this.isFallback = true;
    } catch (e) { /* ignore */ }
  }

  // ---------------------------------------------------------------- dispose
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this._stopLoop();
    try { this._ro && this._ro.disconnect(); } catch (e) {}
    try { this._io && this._io.disconnect(); } catch (e) {}
    for (const [target, type, fn, options] of this._listeners) {
      try {
        if (type === 'removeListener') target.removeListener(this._mqLegacy);
        else target.removeEventListener(type, fn, options);
      } catch (e) {}
    }
    this._listeners.length = 0;

    for (const g of this._geometries) { try { g.dispose(); } catch (e) {} }
    for (const m of this._materials) { try { m.dispose(); } catch (e) {} }
    this._geometries.length = 0;
    this._materials.length = 0;
    try { this.renderer.debug.onShaderError = null; } catch (e) {}
    try { this.renderer.dispose(); } catch (e) {}
    try { this.renderer.forceContextLoss(); } catch (e) {}
    try { this.canvas.classList.remove('xirang-planet--ready'); } catch (e) {}
    try { delete this.canvas.dataset.planetState; delete this.canvas.dataset.planetReady; } catch (e) {}
    if (this._fallbackAfterLoss && this._fallbackAfterLoss.dispose) {
      try { this._fallbackAfterLoss.dispose(); } catch (e) {}
    }
    this.renderer = null;
    this.spinDrag = null;
    try { this.canvas.classList.remove('xirang-planet--grabbable', 'xirang-planet--dragging'); } catch (e) {}
    if (this.readyResolve) { this.readyResolve(); this.readyResolve = null; }
  }
}

/* ============================================================================
   2D fallback（无 WebGL / 初始化失败 / 上下文丢失）：优雅的橙星构图
   ========================================================================== */

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function paintFallback(ctx, cssW, cssH) {
  const L = computeLayout(cssW, cssH);
  const cx = L.cx * cssW;
  const cy = L.cy * cssH;
  const R = L.rH * cssH;
  const W = cssW;
  const H = cssH;
  const rnd = mulberry32(0x51a9c3);

  // 软椭圆色斑（径向 alpha 衰减，没有硬边）
  const ell = (x, y, rx, ry, rot, stops) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(Math.max(0.01, rx), Math.max(0.01, ry));
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    for (const [t, c] of stops) g.addColorStop(t, c);
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(0, 0, 1, 0, TAU); ctx.fill();
    ctx.restore();
  };
  const rgba = (r, g, b, a) => `rgba(${r},${g},${b},${a})`;

  ctx.save();
  // 调用方已 setTransform(DPR, ...)，这里在 CSS 像素坐标系里作画
  ctx.clearRect(0, 0, W, H);

  /* ---------- 1. 深靛夜空 ---------- */
  let g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#070911');
  g.addColorStop(0.48, '#0e0c1b');
  g.addColorStop(1, '#080810');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // 星云（冷紫 / 靛蓝为主，暖色只留一点）
  ctx.globalCompositeOperation = 'lighter';
  const neb = [
    [0.74 * W, 0.14 * H, 0.42 * H, 'rgba(58,42,112,0.30)'],
    [0.82 * W, 0.72 * H, 0.34 * H, 'rgba(66,48,106,0.22)'],
    [0.38 * W, 0.12 * H, 0.30 * H, 'rgba(60,44,92,0.18)'],
    [0.58 * W, 0.90 * H, 0.30 * H, 'rgba(26,62,82,0.15)'],
    [0.10 * W, 0.72 * H, 0.28 * H, 'rgba(36,36,84,0.22)'],
  ];
  for (const [x, y, r, c] of neb) {
    const rg = ctx.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, c);
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // 远处暖星「余温」
  {
    const hx = (L.hero[0] / L.aspect + L.cx) * W;
    const hy = (L.hero[1] + L.cy) * H;
    const rg = ctx.createRadialGradient(hx, hy, 0, hx, hy, 0.24 * H);
    rg.addColorStop(0, 'rgba(255,196,140,0.40)');
    rg.addColorStop(0.12, 'rgba(255,160,100,0.16)');
    rg.addColorStop(0.5, 'rgba(150,90,70,0.04)');
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(hx - 0.24 * H, hy - 0.24 * H, 0.48 * H, 0.48 * H);
    ctx.fillStyle = '#fff0d6';
    ctx.beginPath(); ctx.arc(hx, hy, 1.7, 0, TAU); ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';

  /* ---------- 2. 星点 ---------- */
  const starCount = Math.round(360 + 300 * Math.min(1.2, L.aspect));
  for (let i = 0; i < starCount; i++) {
    const x = rnd() * W;
    const y = rnd() * H;
    const t = rnd();
    const rr = 0.45 + Math.pow(rnd(), 3.4) * 1.45;
    const a = (0.18 + 0.72 * Math.pow(t, 1.5)) * (x < 0.42 * W ? 0.42 : 1);
    const warm = rnd() > 0.72;
    ctx.fillStyle = warm ? rgba(255, 229, 200, a.toFixed(3))
      : (rnd() > 0.86 ? rgba(186, 226, 222, a.toFixed(3)) : rgba(212, 222, 255, a.toFixed(3)));
    ctx.beginPath(); ctx.arc(x, y, rr, 0, TAU); ctx.fill();
    if (rr > 1.45) {
      ctx.globalCompositeOperation = 'lighter';
      const rg = ctx.createRadialGradient(x, y, 0, x, y, rr * 6);
      rg.addColorStop(0, 'rgba(212,222,255,0.18)');
      rg.addColorStop(1, 'rgba(212,222,255,0)');
      ctx.fillStyle = rg;
      ctx.fillRect(x - rr * 6, y - rr * 6, rr * 12, rr * 12);
      ctx.globalCompositeOperation = 'source-over';
    }
  }

  /* ---------- 3. 行星外圈大气辉光 ---------- */
  ctx.globalCompositeOperation = 'lighter';
  {
    const rg = ctx.createRadialGradient(cx, cy, R * 0.88, cx, cy, R * 1.42);
    rg.addColorStop(0, 'rgba(255,170,100,0)');
    rg.addColorStop(0.3, 'rgba(255,162,94,0.24)');
    rg.addColorStop(0.58, 'rgba(190,104,72,0.10)');
    rg.addColorStop(1, 'rgba(80,50,60,0)');
    ctx.fillStyle = rg;
    ctx.beginPath(); ctx.arc(cx, cy, R * 1.42, 0, TAU); ctx.fill();
    const rg2 = ctx.createRadialGradient(cx, cy, R * 0.92, cx, cy, R * 2.1);
    rg2.addColorStop(0, 'rgba(255,150,88,0.075)');
    rg2.addColorStop(1, 'rgba(60,36,70,0)');
    ctx.fillStyle = rg2;
    ctx.beginPath(); ctx.arc(cx, cy, R * 2.1, 0, TAU); ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';

  /* ---------- 4. 行星本体 ---------- */
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.clip();

  // 底色：左上受光 → 右下入夜
  g = ctx.createRadialGradient(cx - 0.46 * R, cy - 0.44 * R, R * 0.05, cx - 0.12 * R, cy - 0.08 * R, R * 1.62);
  g.addColorStop(0, '#ffdba9');
  g.addColorStop(0.16, '#f9bd80');
  g.addColorStop(0.34, '#ec9b59');
  g.addColorStop(0.52, '#d87b41');
  g.addColorStop(0.70, '#b45d34');
  g.addColorStop(0.86, '#7b3e2b');
  g.addColorStop(1, '#3d2524');
  ctx.fillStyle = g;
  ctx.fillRect(cx - R, cy - R, R * 2, R * 2);

  // 大片色调：赭橙 / 赤陶 / 浅金 / 奶油盐地（全部软边）
  ell(cx - 0.28 * R, cy + 0.02 * R, 0.42 * R, 0.46 * R, -0.2,
    [[0, 'rgba(206,120,64,0.40)'], [0.65, 'rgba(206,120,64,0.18)'], [1, 'rgba(206,120,64,0)']]);
  ell(cx + 0.30 * R, cy - 0.04 * R, 0.36 * R, 0.42 * R, 0.25,
    [[0, 'rgba(150,78,44,0.44)'], [0.65, 'rgba(150,78,44,0.2)'], [1, 'rgba(150,78,44,0)']]);
  ell(cx + 0.02 * R, cy + 0.34 * R, 0.4 * R, 0.24 * R, 0.12,
    [[0, 'rgba(180,96,50,0.36)'], [1, 'rgba(180,96,50,0)']]);
  ell(cx - 0.14 * R, cy - 0.34 * R, 0.34 * R, 0.2 * R, -0.3,
    [[0, 'rgba(251,208,148,0.62)'], [0.55, 'rgba(247,196,132,0.34)'], [1, 'rgba(247,196,132,0)']]);
  ell(cx + 0.16 * R, cy - 0.2 * R, 0.22 * R, 0.16 * R, 0.35,
    [[0, 'rgba(244,190,124,0.46)'], [1, 'rgba(244,190,124,0)']]);
  // 奶油盐地
  ell(cx - 0.08 * R, cy - 0.32 * R, 0.15 * R, 0.075 * R, -0.28,
    [[0, 'rgba(252,236,206,0.86)'], [0.62, 'rgba(250,228,192,0.6)'], [1, 'rgba(250,228,192,0)']]);
  ell(cx + 0.10 * R, cy + 0.10 * R, 0.14 * R, 0.07 * R, 0.2,
    [[0, 'rgba(251,231,196,0.7)'], [1, 'rgba(251,231,196,0)']]);
  ell(cx - 0.20 * R, cy + 0.3 * R, 0.13 * R, 0.06 * R, 0.1,
    [[0, 'rgba(250,228,192,0.66)'], [1, 'rgba(250,228,192,0)']]);
  ell(cx - 0.32 * R, cy - 0.1 * R, 0.1 * R, 0.05 * R, 0.5,
    [[0, 'rgba(250,231,198,0.56)'], [1, 'rgba(250,231,198,0)']]);
  ell(cx + 0.32 * R, cy + 0.26 * R, 0.12 * R, 0.07 * R, -0.4,
    [[0, 'rgba(248,222,184,0.6)'], [1, 'rgba(248,222,184,0)']]);

  // 深青墨绿盐海：先铺一圈浅奶油盐壳，再压暗青绿 —— 软边，占比克制
  const sea = (ox, oy, rx, ry, rot) => {
    ell(cx + ox * R, cy + oy * R, rx * 1.22 * R, ry * 1.26 * R, rot,
      [[0, 'rgba(246,224,186,0.5)'], [0.6, 'rgba(244,216,176,0.34)'], [1, 'rgba(244,216,176,0)']]);
    ell(cx + ox * R, cy + oy * R, rx * R, ry * R, rot,
      [[0, 'rgba(28,78,74,0.96)'], [0.55, 'rgba(24,68,68,0.92)'], [0.82, 'rgba(34,84,78,0.6)'], [1, 'rgba(40,88,80,0)']]);
    ell(cx + (ox - 0.01) * R, cy + (oy + 0.01) * R, rx * 0.58 * R, ry * 0.58 * R, rot,
      [[0, 'rgba(11,40,45,0.85)'], [0.7, 'rgba(13,44,48,0.5)'], [1, 'rgba(13,44,48,0)']]);
  };
  sea(-0.33, 0.15, 0.115, 0.33, -0.12);
  sea(0.24, -0.36, 0.20, 0.11, 0.42);
  sea(0.02, 0.52, 0.17, 0.085, 0.16);
  sea(-0.36, -0.30, 0.07, 0.045, -0.3);
  sea(0.34, -0.10, 0.085, 0.065, 0.3);

  // 山脊 / 风蚀纹理（极轻的暗线与亮线）
  ctx.lineCap = 'round';
  for (let i = 0; i < 9; i++) {
    const ax = cx + (rnd() * 1.2 - 0.65) * R;
    const ay = cy + (rnd() * 1.1 - 0.55) * R;
    const len = (0.14 + rnd() * 0.28) * R;
    const rot = -0.55 + rnd() * 1.1;
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(255,220,170,0.14)' : 'rgba(92,46,28,0.14)';
    ctx.lineWidth = (1.4 + rnd() * 2.2) * (R / 342);
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.quadraticCurveTo(
      ax + Math.cos(rot + 0.5) * len * 0.5, ay + Math.sin(rot + 0.5) * len * 0.5,
      ax + Math.cos(rot) * len, ay + Math.sin(rot) * len);
    ctx.stroke();
  }
  // 细碎盐晶 / 砂粒
  for (let i = 0; i < 70; i++) {
    const a = rnd() * TAU;
    const rr = Math.sqrt(rnd()) * R * 0.92;
    const px = cx + Math.cos(a) * rr;
    const py = cy + Math.sin(a) * rr;
    ctx.fillStyle = rnd() > 0.5 ? 'rgba(255,232,196,0.16)' : 'rgba(90,46,30,0.12)';
    ctx.beginPath(); ctx.arc(px, py, 0.8 + rnd() * 1.5, 0, TAU); ctx.fill();
  }

  // 薄云带：沿两条缓弧排列的柔光云絮（低透明度，不要硬线）
  const cloud = (x, y, w, h, rot, a) => {
    ell(x, y, w, h, rot, [
      [0, `rgba(255,240,220,${a})`],
      [0.5, `rgba(255,232,206,${(a * 0.56).toFixed(3)})`],
      [1, 'rgba(255,228,200,0)'],
    ]);
  };
  const cloudArc = (ox, oy, rad, a0, a1, n, size, alpha) => {
    for (let i = 0; i < n; i++) {
      const t = i / Math.max(1, n - 1);
      const ang = a0 + (a1 - a0) * t;
      const rr = rad * (0.82 + 0.34 * Math.sin(t * Math.PI));
      const px = cx + ox * R + Math.cos(ang) * rr * R;
      const py = cy + oy * R + Math.sin(ang) * rr * R * 0.62;
      const w = (size * (0.65 + 0.55 * Math.sin(t * Math.PI))) * R;
      cloud(px, py, w, w * 0.26, ang + 0.35, alpha * (0.65 + 0.35 * Math.sin(t * Math.PI)));
    }
  };
  ctx.globalCompositeOperation = 'lighter';
  cloudArc(-0.02, 0.02, 0.6, 2.6, 4.9, 9, 0.2, 0.13);
  cloudArc(0.28, -0.16, 0.34, 0.5, 2.3, 6, 0.14, 0.10);
  cloudArc(-0.18, 0.42, 0.3, 3.5, 5.4, 5, 0.14, 0.085);
  ctx.globalCompositeOperation = 'source-over';

  // 明暗：晨昏线（左上受光 → 右下入夜）
  g = ctx.createLinearGradient(cx - 0.98 * R, cy - 0.86 * R, cx + 0.72 * R, cy + 0.78 * R);
  g.addColorStop(0, 'rgba(12,9,22,0)');
  g.addColorStop(0.44, 'rgba(12,9,22,0)');
  g.addColorStop(0.60, 'rgba(14,10,24,0.28)');
  g.addColorStop(0.78, 'rgba(12,9,24,0.74)');
  g.addColorStop(0.92, 'rgba(10,8,22,0.93)');
  g.addColorStop(1, 'rgba(8,7,18,0.97)');
  ctx.fillStyle = g;
  ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
  // 球体边缘压暗 + 夜侧一点冷紫
  g = ctx.createRadialGradient(cx - 0.16 * R, cy - 0.14 * R, R * 0.58, cx, cy, R * 1.02);
  g.addColorStop(0, 'rgba(7,7,18,0)');
  g.addColorStop(0.72, 'rgba(7,7,18,0.08)');
  g.addColorStop(1, 'rgba(7,7,18,0.55)');
  ctx.fillStyle = g;
  ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
  ell(cx + 0.52 * R, cy + 0.36 * R, 0.55 * R, 0.5 * R, 0.6,
    [[0, 'rgba(46,44,86,0.22)'], [1, 'rgba(46,44,86,0)']]);

  // 边缘受光高光（左上暖金）
  ctx.globalCompositeOperation = 'lighter';
  {
    const lg = ctx.createLinearGradient(cx - R, cy - R, cx + 0.45 * R, cy + 0.55 * R);
    lg.addColorStop(0, 'rgba(255,206,152,0.5)');
    lg.addColorStop(0.32, 'rgba(255,172,110,0.22)');
    lg.addColorStop(0.58, 'rgba(255,150,90,0)');
    ctx.strokeStyle = lg;
    ctx.lineWidth = Math.max(2, R * 0.02);
    ctx.beginPath(); ctx.arc(cx, cy, R * 0.988, 0, TAU); ctx.stroke();
    ctx.strokeStyle = 'rgba(120,134,206,0.2)';
    ctx.lineWidth = Math.max(1.5, R * 0.011);
    ctx.beginPath(); ctx.arc(cx, cy, R * 0.985, 0.25, 1.5); ctx.stroke();
  }
  ctx.restore(); // unclip

  /* ---------- 5. 轨道弧 + 刻度 ---------- */
  ctx.globalCompositeOperation = 'lighter';
  const drawOrbit = (orb, color) => {
    const rr = orb.rMul * R;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, rr, orb.a0, orb.a1);
    ctx.stroke();
    const step = 6 * DEG;
    for (let a = orb.a0 + step; a < orb.a1 - 3 * DEG; a += step) {
      ctx.globalAlpha = 0.7;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * (rr + 2), cy + Math.sin(a) * (rr + 2));
      ctx.lineTo(cx + Math.cos(a) * (rr + 5.5), cy + Math.sin(a) * (rr + 5.5));
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  };
  drawOrbit(L.orbA, 'rgba(255,220,176,0.27)');
  drawOrbit(L.orbB, 'rgba(184,212,240,0.23)');
  ctx.globalCompositeOperation = 'source-over';

  /* ---------- 6. 双月 ---------- */
  const drawMoon = (orb, isSalt) => {
    const rr = orb.rMul * R;
    const x = cx + Math.cos(orb.ang) * rr;
    const y = cy + Math.sin(orb.ang) * rr;
    const mrad = orb.rRel * R;

    // 月晕
    ctx.globalCompositeOperation = 'lighter';
    const hg = ctx.createRadialGradient(x, y, mrad * 0.5, x, y, mrad * 4.2);
    hg.addColorStop(0, isSalt ? 'rgba(255,222,176,0.32)' : 'rgba(180,205,235,0.22)');
    hg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = hg;
    ctx.fillRect(x - mrad * 4.2, y - mrad * 4.2, mrad * 8.4, mrad * 8.4);
    ctx.globalCompositeOperation = 'source-over';

    // 本体：左上受光
    let mg;
    if (isSalt) {
      mg = ctx.createRadialGradient(x - mrad * 0.36, y - mrad * 0.38, mrad * 0.06, x - mrad * 0.06, y - mrad * 0.04, mrad * 1.42);
      mg.addColorStop(0, '#fff6e6');
      mg.addColorStop(0.34, '#f4d9ad');
      mg.addColorStop(0.62, '#d8ae7f');
      mg.addColorStop(0.84, '#9a6e50');
      mg.addColorStop(1, '#3e2e2c');
    } else {
      mg = ctx.createRadialGradient(x - mrad * 0.36, y - mrad * 0.38, mrad * 0.06, x - mrad * 0.06, y - mrad * 0.04, mrad * 1.42);
      mg.addColorStop(0, '#eaf1f2');
      mg.addColorStop(0.36, '#aebac3');
      mg.addColorStop(0.66, '#74838f');
      mg.addColorStop(0.86, '#414b56');
      mg.addColorStop(1, '#20252d');
    }
    ctx.fillStyle = mg;
    ctx.beginPath(); ctx.arc(x, y, mrad, 0, TAU); ctx.fill();

    // 月面暗部：线性晨昏，避免非同心径向渐变在 Canvas 下的退化
    const sg = ctx.createLinearGradient(x - mrad * 0.78, y - mrad * 0.72, x + mrad * 0.85, y + mrad * 0.85);
    sg.addColorStop(0, 'rgba(12,9,22,0)');
    sg.addColorStop(0.45, 'rgba(12,9,22,0)');
    sg.addColorStop(0.7, 'rgba(12,9,22,0.34)');
    sg.addColorStop(1, 'rgba(10,8,20,0.86)');
    ctx.save();
    ctx.beginPath(); ctx.arc(x, y, mrad, 0, TAU); ctx.clip();
    ctx.fillStyle = sg;
    ctx.fillRect(x - mrad, y - mrad, mrad * 2, mrad * 2);
    // 一点盐斑纹理
    ctx.fillStyle = isSalt ? 'rgba(150,110,80,0.22)' : 'rgba(60,74,86,0.28)';
    for (let k = 0; k < 4; k++) {
      ctx.beginPath();
      ctx.ellipse(x + (rnd() - 0.6) * mrad * 0.9, y + (rnd() - 0.6) * mrad * 0.9,
        mrad * (0.12 + rnd() * 0.14), mrad * (0.08 + rnd() * 0.1), rnd() * 2, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  };
  drawMoon(L.orbA, true);
  drawMoon(L.orbB, false);

  /* ---------- 7. 左侧压暗 + 暗角 ---------- */
  g = ctx.createLinearGradient(0, 0, 0.46 * W, 0);
  g.addColorStop(0, 'rgba(5,6,12,0.56)');
  g.addColorStop(0.55, 'rgba(5,6,12,0.24)');
  g.addColorStop(1, 'rgba(5,6,12,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 0.46 * W, H);
  const vg = ctx.createRadialGradient(W * 0.5, H * 0.5, Math.min(W, H) * 0.36, W * 0.5, H * 0.5, Math.max(W, H) * 0.74);
  vg.addColorStop(0, 'rgba(4,5,10,0)');
  vg.addColorStop(1, 'rgba(4,5,10,0.6)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, W, H);

  ctx.restore();
}

class Planet2DStage {
  constructor(canvas, opts, error, fromLostContext) {
    this.canvas = canvas;
    this.opts = opts;
    this.mode = 'fallback';
    this.isFallback = true;
    this.error = error || null;
    this.disposed = false;
    this.active = true;
    this.reducedMotion = typeof opts.reducedMotion === 'boolean' ? opts.reducedMotion : false;
    this.width = 0;
    this.height = 0;
    this.dpr = 1;
    this._listeners = [];
    this._overlay = null;
    this._hiddenCanvas = false;
    this.ready = Promise.resolve();
    this._ctx = null;
    this._el = null;

    if (!fromLostContext) {
      // 常规降级：同一个 canvas 即可拿 2D 上下文
      try {
        this._ctx = canvas.getContext('2d');
        if (this._ctx) this._el = canvas;
      } catch (e) { this._ctx = null; }
    }
    if (!this._ctx) {
      // WebGL 上下文已占用 → 叠一张同尺寸 2D canvas（并隐藏原 canvas）
      this._el = document.createElement('canvas');
      this._el.className = 'xirang-planet-fallback';
      this._el.setAttribute('aria-hidden', 'true');
      const cs = window.getComputedStyle(canvas);
      const fixed = cs.position === 'fixed' || cs.position === 'absolute';
      this._el.style.cssText = fixed
        ? 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:0;'
        : 'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:0;';
      this._overlay = this._el;
      try {
        if (canvas.parentElement) canvas.parentElement.insertBefore(this._el, canvas.nextSibling);
        else document.body.appendChild(this._el);
      } catch (e) { this._overlay = null; }
      try {
        canvas.style.visibility = 'hidden';
        this._hiddenCanvas = true;
      } catch (e) {}
      try { this._ctx = this._el.getContext('2d'); } catch (e) { this._ctx = null; }
    }

    this._onResize = () => this.resize();
    window.addEventListener('resize', this._onResize);
    this._listeners.push([window, 'resize', this._onResize]);
    if (typeof ResizeObserver !== 'undefined') {
      try { this._ro = new ResizeObserver(() => this.resize()); this._ro.observe(canvas); } catch (e) {}
    }
    this.resize();
    try {
      canvas.dataset.planetState = 'fallback';
      canvas.classList.add('xirang-planet--fallback');
      // fallback 也遵守「首帧就绪后再淡入」的契约；若是叠层 canvas 同样加 class。
      if (this._el) this._el.classList.add('xirang-planet--ready');
    } catch (e) {}
    if (typeof opts.onFallback === 'function') {
      try { opts.onFallback(error || new Error('fallback')); } catch (e) {}
    }
    if (typeof opts.onReady === 'function') {
      try { opts.onReady(this); } catch (e) {}
    }
  }

  resize() {
    if (this.disposed || !this._ctx || !this._el) return;
    let w = this.canvas.clientWidth || (this.canvas.parentElement && this.canvas.parentElement.clientWidth) || window.innerWidth || 1;
    let h = this.canvas.clientHeight || (this.canvas.parentElement && this.canvas.parentElement.clientHeight) || window.innerHeight || 1;
    w = Math.max(1, Math.round(w));
    h = Math.max(1, Math.round(h));
    if (w === this.width && h === this.height) return;
    this.width = w;
    this.height = h;
    const DPR = Math.min(window.devicePixelRatio || 1, 1.75);
    this.dpr = DPR;
    this._el.width = Math.round(w * DPR);
    this._el.height = Math.round(h * DPR);
    const ctx = this._ctx;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    paintFallback(ctx, w, h);
    try { this._el.dataset.planetReady = '1'; this._el.classList.add('xirang-planet--ready'); } catch (e) {}
  }

  setActive(active) { this.active = !!active; }
  setReducedMotion(flag) { this.reducedMotion = !!flag; }
  getDiagnostics() {
    return {
      mode: 'fallback', width: this.width, height: this.height, dpr: this.dpr,
      fps: 0, frameMs: 0, drawCalls: 0, triangles: 0, reducedMotion: this.reducedMotion,
      active: this.active, running: false,
      error: this.error ? String(this.error.message || this.error) : null,
    };
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    for (const [target, type, fn] of this._listeners) {
      try { target.removeEventListener(type, fn); } catch (e) {}
    }
    this._listeners.length = 0;
    try { this._ro && this._ro.disconnect(); } catch (e) {}
    try {
      if (this._overlay && this._overlay.parentElement) this._overlay.parentElement.removeChild(this._overlay);
      if (this._hiddenCanvas) this.canvas.style.visibility = '';
      this.canvas.classList.remove('xirang-planet--fallback');
      delete this.canvas.dataset.planetState;
      delete this.canvas.dataset.planetReady;
    } catch (e) {}
    this._ctx = null;
    this._el = null;
    this._overlay = null;
  }
}

function createFallbackStage(canvas, opts, error, fromLostContext) {
  return new Planet2DStage(canvas, opts, error, fromLostContext);
}

/* ============================================================================
   入口
   ========================================================================== */

export function createPlanetStage(canvas, options = {}) {
  if (!canvas || typeof canvas.getContext !== 'function') {
    throw new TypeError('createPlanetStage(canvas, options): canvas element is required');
  }
  const opts = { ...options };
  const forceFallback = opts.forceFallback === true;
  if (!forceFallback) {
    try {
      const stage = new PlanetGLStage(canvas, opts);
      return stage;
    } catch (err) {
      // 初始化失败：清理可能残留的状态，退回 2D fallback（绝不把异常抛给页面）
      try { console.warn('[xirang-planet] WebGL 初始化失败，使用 2D 橙星 fallback：', err && err.message ? err.message : err); } catch (e) {}
      try { canvas.classList.remove('xirang-planet--ready'); } catch (e) {}
      try {
        const fb = createFallbackStage(canvas, opts, err, false);
        return fb;
      } catch (err2) {
        try { console.warn('[xirang-planet] 2D fallback 也失败了：', err2); } catch (e) {}
        // 最后兜底：返回一个不抛异常的哑对象
        return {
          mode: 'fallback', isFallback: true, error: err2 || err, ready: Promise.resolve(),
          dispose() {}, resize() {}, setActive() {}, setReducedMotion() {},
          getDiagnostics() { return { mode: 'fallback', error: String(err2 || err) }; },
        };
      }
    }
  }
  return createFallbackStage(canvas, opts, new Error('forceFallback'), false);
}

export default createPlanetStage;
