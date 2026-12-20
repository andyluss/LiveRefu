/**
 * 《紫垓 · 环外长夜》标题页 3D 场景 — titleScene.js
 * ---------------------------------------------------------------------------
 * 单文件、零外链：Three.js（vendored r187）+ 全程序化 GLSL / CanvasTexture。
 *
 * 画面：
 *   · 深空紫褐色 tholin 行星「紫垓」：程序化烘焙的等距柱状地表（tholin 带、
 *     冰原、环形山、极冠），云带漂移、夜面灯网/城市灯点、极光、大气散射边缘光；
 *   · 细薄尘埃环（径向带纹 + 角向尘缕 + 粒子闪点，带环影/行星影）；
 *   · 弦月「弦月」、余垓带碎冰与尘带、轨道灯带、空间站剪影（程序化 Canvas 剪影）；
 *   · 星野、银河尘带、前景浮尘。
 *
 * 接口（契约 §6.1）：
 *   const scene = createTitleScene(canvas);
 *   scene.setPaused(bool) / scene.start() / scene.stop() / scene.resize()
 *   scene.dispose()
 *   （附加：scene.renderOnce()、scene.getMetrics()、scene.spinBy(rad)，供 QA / 截图使用）
 *
 * 互动（参考 xirang 标题星球）：
 *   · 只有按住行星圆盘（+小抓取余量）才进入拖动；横向拖动让地表与云层跟手，
 *     绕既有极轴改自转相位，不转动整个行星系（尘埃环/弦月/空间站/相机视差保持稳定）；
 *   · 松手按拖动速度甩出惯性（1.75/s 阻尼），回落到约 0.0125 rad/s 的缓慢自转；
 *   · 轻点（<6px / <450ms）给 0.85 rad/s 的前向轻推；指针在盘面内显示 grab，拖动时 grabbing；
 *   · prefers-reduced-motion：不自动自转、无惯性，仍可手动拖动（与 xirang 对齐）。
 *
 * 组合：桌面 1440×900 行星主体位于约 (71.5%, 47%)、半径 ≈ 0.295h，左侧 ~53%
 * 留给标题文案；窄屏（390×844）行星沉到下半屏 (60%, 71.5%)、半径 ≈ 0.45w。
 * 场景自身不绘制任何文字，不触碰其它 DOM。
 */
import * as THREE from '../../vendor/three.module.js';

const TAU = Math.PI * 2;
const FOV = 30;
const TAN_HALF_FOV = Math.tan((FOV * Math.PI) / 360);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function gauss(rng) {
  // Box–Muller (clamped so a stray value never nukes a band)
  const u = Math.max(1e-6, rng());
  const v = Math.max(1e-6, rng());
  return clamp(Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * v), -2.6, 2.6);
}

// 行星表面烘焙分辨率（等距柱状 2:1）
const SURF_W = 1536;
const SURF_H = 768;

// 阳光方向（世界坐标，相机在 +Z 看向 -Z）：自右上前方照来 —— 亮面在右侧，
// 左侧（标题文案所在一侧）落在夜面/晨昏线，保留大面积暗部与灯点。
const SUN_DIR = new THREE.Vector3(0.86, 0.34, 0.20).normalize();
// 太阳颜色（线性 HDR，K 型橙矮星，偏暖）
const SUN_COLOR = new THREE.Vector3(1.90, 1.42, 1.02);
// 「弦月」的受光方向单独略偏后，使它在画面上呈细弦月（艺术处理）。
const MOON_SUN_DIR = new THREE.Vector3(0.93, 0.26, -0.38).normalize();

// 标题星球互动（参考 xirang 的 SPIN_DRAG_GAIN / SPIN_INERTIA / SPIN_TAP_NUDGE）。
// 只改 planetMesh 绕自身极轴的 rotation.y；云层与地表同在一个球上，一同旋转；
// 不碰 planetSystem 的倾角，也不碰尘埃环、弦月与空间站。
const SPIN_BASE = 2.1;          // 初始自转相位
const SPIN_RATE = 0.0125;       // rad/s → 约 8.4 分钟自转一周（原 0.0125 保持不变）
const SPIN_DRAG_GAIN = 2.3;     // 拖动一个星球半径 ≈ 转 2.3 rad
const SPIN_INERTIA_MAX = 4.8;   // rad/s
const SPIN_INERTIA_DAMP = 1.75; // 1/s
const SPIN_TAP_NUDGE = 0.85;    // 轻点给 0.85 rad/s 的前向推力

// ---------------------------------------------------------------------------
// Shared GLSL chunks
// ---------------------------------------------------------------------------

const GLSL_HASH = /* glsl */ `
float hash11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec2 hash22(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }
float hash13(vec3 p3) { p3 = fract(p3 * 0.1031); p3 += dot(p3, p3.zyx + 31.32); return fract((p3.x + p3.y) * p3.z); }
`;

const GLSL_NOISE = /* glsl */ `
float vnoise2(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash12(i), b = hash12(i + vec2(1.0, 0.0));
  float c = hash12(i + vec2(0.0, 1.0)), d = hash12(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float fbm2(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { s += a * vnoise2(p); p = p * 2.03 + vec2(19.1, 7.7); a *= 0.5; }
  return s;
}
float vnoise3(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash13(i + vec3(0.0, 0.0, 0.0)), hash13(i + vec3(1.0, 0.0, 0.0)), f.x),
        mix(hash13(i + vec3(0.0, 1.0, 0.0)), hash13(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
    mix(mix(hash13(i + vec3(0.0, 0.0, 1.0)), hash13(i + vec3(1.0, 0.0, 1.0)), f.x),
        mix(hash13(i + vec3(0.0, 1.0, 1.0)), hash13(i + vec3(1.0, 1.0, 1.0)), f.x), f.y),
    f.z);
}
float fbm3(vec3 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { s += a * vnoise3(p); p = p * 2.02 + vec3(13.7, 7.1, 5.3); a *= 0.5; }
  return s;
}
float fbm3lo(vec3 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 3; i++) { s += a * vnoise3(p); p = p * 2.03 + vec3(13.7, 7.1, 5.3); a *= 0.5; }
  return s;
}
`;

// 尘埃环径向密度（半径以行星半径 R=1 为单位）。行星 shader 做环影时共用同一剖面。
const GLSL_RING = /* glsl */ `
float ringDensity(float r) {
  float a = smoothstep(1.155, 1.195, r) * (1.0 - smoothstep(1.27, 1.335, r)) * 0.40;
  float b = smoothstep(1.33, 1.385, r) * (1.0 - smoothstep(1.50, 1.595, r)) * 0.95;
  float c = smoothstep(1.585, 1.635, r) * (1.0 - smoothstep(1.70, 1.79, r)) * 0.42;
  float d = (1.0 - smoothstep(1.74, 1.93, r)) * 0.12;
  return a + b + c + d;
}
float ringGaps(float r) {
  // 主环内几条细窄的缝（吸收带）
  float g = 1.0;
  g *= 1.0 - 0.78 * exp(-pow((r - 1.408) / 0.0065, 2.0));
  g *= 1.0 - 0.58 * exp(-pow((r - 1.482) / 0.0045, 2.0));
  g *= 1.0 - 0.42 * exp(-pow((r - 1.447) / 0.0040, 2.0));
  g *= 1.0 - 0.30 * exp(-pow((r - 1.365) / 0.0035, 2.0));
  return g;
}
`;

// ---------------------------------------------------------------------------
// Deep-space background: baked once per resize into a half-float RT (soft
// nebula bands, warm sun-side haze, planet halo, title-side darkness).
// ---------------------------------------------------------------------------
const BG_BAKE_VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const BG_BAKE_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform float uAspect;
uniform vec2 uPlanetUv;   // 行星中心（uv，y 向上）
uniform float uPlanetR;   // 行星半径（以画布高度为 1 的单位）
uniform float uMobile;    // 0 桌面 1 窄屏

${GLSL_HASH}
${GLSL_NOISE}

void main() {
  vec2 uv = vUv;
  float asp = uAspect;
  float mobile = smoothstep(0.25, 0.75, uMobile);

  // ---- base deep space gradient -----------------------------------------
  vec3 col = mix(vec3(0.0035, 0.0022, 0.0075), vec3(0.0110, 0.0056, 0.0200), smoothstep(0.0, 1.0, uv.y));
  col += vec3(0.0075, 0.0022, 0.0090) * smoothstep(0.25, 1.0, uv.y) * (0.35 + 0.65 * uv.x);

  // ---- warped nebula -------------------------------------------------------
  vec2 p = vec2((uv.x - 0.5) * asp, uv.y - 0.5) * 2.0;
  vec2 w = vec2(fbm2(p * 1.25 + vec2(4.2, 1.7)), fbm2(p * 1.25 + vec2(-7.1, 9.3))) - 0.5;
  float n1 = fbm2(p * 1.65 + w * 1.4 + vec2(12.0, 3.0));
  float n2 = fbm2(p * 3.30 - w * 0.9 + vec2(31.0, 17.0));
  float n3 = fbm2(p * 6.10 + w * 0.5 + vec2(3.0, 41.0));

  // diagonal dust / milky band: lower-left → upper-right, passes behind planet
  float bandY = 0.71 - 0.54 * uv.x + 0.085 * sin(uv.x * 3.1 + 0.6);
  float bandD = (uv.y - bandY) / (0.155 + 0.04 * uv.x);
  float band = exp(-bandD * bandD);
  float wisp = smoothstep(0.36, 0.74, n1 * 0.62 + n2 * 0.38 + 0.10 * band);
  float cloud = smoothstep(0.46, 0.80, n1) * (0.55 + 0.45 * n2);

  vec3 cViolet = vec3(0.070, 0.026, 0.100);
  vec3 cRose   = vec3(0.095, 0.030, 0.058);
  vec3 cTeal   = vec3(0.012, 0.046, 0.064);
  vec3 cAmber  = vec3(0.080, 0.040, 0.016);

  vec3 neb = cViolet * cloud * 0.48;
  neb += cRose * smoothstep(0.5, 0.86, n2) * smoothstep(0.42, 0.2, uv.y) * 0.30;
  neb += cTeal * smoothstep(0.52, 0.82, n3) * smoothstep(0.85, 0.35, uv.y) * 0.55;
  neb += cAmber * smoothstep(0.60, 0.92, n2 * 0.55 + n3 * 0.45) * smoothstep(0.55, 0.98, uv.x) * smoothstep(0.5, 0.95, uv.y) * 0.40;

  // extra structure inside the band
  neb += mix(cViolet, cRose, 0.4) * band * wisp * 0.30;
  neb += cTeal * band * smoothstep(0.58, 0.86, n3) * 0.22;

  col += neb;

  // ---- halo / atmospheric glow around the planet -------------------------
  vec2 pc = vec2((uv.x - uPlanetUv.x) * asp, uv.y - uPlanetUv.y);
  float pd = length(pc) / max(uPlanetR, 0.08);
  float sunSide = dot(normalize(pc + vec2(1e-5)), vec2(0.93, 0.38));
  float halo = exp(-pow(max(pd - 0.72, 0.0) / 0.78, 2.0));
  vec3 haloCol = mix(vec3(0.070, 0.028, 0.100), vec3(0.105, 0.050, 0.026), smoothstep(-0.35, 0.9, sunSide));
  col += haloCol * halo * (0.52 + 0.28 * smoothstep(-0.4, 0.7, sunSide));
  // faint cool counter-glow low on the night limb
  float nightHalo = exp(-pow(max(pd - 0.72, 0.0) / 0.60, 2.0)) * smoothstep(0.25, -0.95, sunSide);
  col += vec3(0.016, 0.050, 0.090) * nightHalo * 0.5;

  // ---- warm K-dwarf sun glow, off-screen upper right ----------------------
  vec2 tr = vec2((uv.x - 1.0) * asp, uv.y - 1.0);
  float sunGlow = exp(-length(tr * vec2(0.80, 1.0)) * 2.05);
  col += vec3(0.080, 0.040, 0.016) * sunGlow * sunGlow;
  col += vec3(0.040, 0.022, 0.011) * exp(-length(tr * vec2(0.9, 1.25)) * 4.6);

  // ---- calm down the title column -----------------------------------------
  float darkDesktop = mix(0.42, 1.0, smoothstep(0.18, 0.60, uv.x));
  float darkMobile  = mix(0.38, 1.0, smoothstep(0.72, 0.30, uv.y));
  col *= mix(darkDesktop, darkMobile, mobile);
  // overall gentle falloff toward the very bottom
  col *= 1.0 - 0.28 * smoothstep(0.80, 1.0, 1.0 - uv.y);

  gl_FragColor = vec4(max(col, 0.0), 1.0);
}
`;

const FULLSCREEN_VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const BG_SHOW_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tBg;
uniform float uTime;
${GLSL_HASH}
void main() {
  vec3 c = texture2D(tBg, vUv).rgb;
  c *= 0.975 + 0.025 * sin(uTime * 0.11);
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  // static dither against 8-bit banding in the dark gradients
  gl_FragColor.rgb += (hash12(gl_FragCoord.xy * 0.73) - 0.5) * (1.6 / 255.0);
}
`;

// ---------------------------------------------------------------------------
// Planet bakes (equirectangular).
//   tSurf: RGB = linear albedo, A = height (16F)
//   tAux : R = warm city lights, G = cloud cover, B = aurora, A = cyan lights
// ---------------------------------------------------------------------------
const PLANET_BAKE_VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const GLSL_SPHERE_UV = /* glsl */ `
vec3 dirFromUv(vec2 uv) {
  float lon = (uv.x - 0.5) * 6.2831853;
  float lat = (uv.y - 0.5) * 3.14159265;
  return vec3(cos(lat) * cos(lon), sin(lat), cos(lat) * sin(lon));
}
`;

const SURF_BAKE_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
${GLSL_HASH}
${GLSL_NOISE}
${GLSL_SPHERE_UV}

// 2D 周期（经度方向）陨石坑场：3x3 邻域，每格 0..1 个坑。
// gate 控制坑的数量密度；rmax 控制最大半径（单位：格）。
void craterLayer(vec2 uv, float N, float seed, float gate, float rmin, float rmax, inout float hOut, inout float rimOut) {
  vec2 q = vec2(uv.x * N, uv.y * N * 0.5);
  vec2 cell = floor(q);
  vec2 f = fract(q);
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 off = vec2(float(i), float(j));
      vec2 nb = cell + off;
      float wx = mod(nb.x, N);
      vec2 rnd = hash22(vec2(wx * 11.31 + seed * 3.7, nb.y * 7.77 + seed));
      float gateR = hash12(vec2(wx * 5.13 + seed, nb.y * 3.71 - seed));
      if (gateR < gate) {
        vec2 c = off + vec2(0.24) + rnd * 0.52;
        float d = length(f - c);
        float rr = mix(rmin, rmax, hash12(rnd * 73.1 + seed * 1.3));
        float t = d / rr;
        if (t < 1.45) {
          float bowl = t < 1.0 ? (t * t - 1.0) : 0.0;
          float rim = exp(-pow((t - 1.0) / 0.19, 2.0));
          float ej = t > 1.0 ? exp(-(t - 1.0) * 3.2) : 0.0;
          // 老坑浅、年轻坑深
          float age = 0.32 + 0.68 * hash12(rnd * 17.3 + 4.1);
          hOut += (bowl * 0.16 + rim * 0.060 + ej * 0.012) * age;
          rimOut = max(rimOut, (rim * 0.85 + ej * 0.20) * age);
        }
      }
    }
  }
}

void main() {
  vec2 uv = vUv;
  vec3 d = dirFromUv(uv);
  float lat = (uv.y - 0.5) * 3.14159265;
  float absLat = abs(lat);

  // ---- domain warp ---------------------------------------------------------
  vec3 wv = vec3(fbm3(d * 1.7 + 3.1), fbm3(d * 1.7 + 17.3), fbm3(d * 1.7 + 29.7)) - 0.5;
  vec3 pd = normalize(d + wv * 0.36);

  // ---- provinces -----------------------------------------------------------
  float prov  = fbm3(pd * 1.60 + 4.7);       // 大尺度低地 / 高地
  float provB = fbm3(pd * 2.90 + 19.1);
  float det   = fbm3(pd * 6.00 + 2.7);
  float fine  = fbm3(pd * 12.0 + 7.3);
  float ridge = 1.0 - abs(2.0 * fbm3(pd * 4.10 + 21.4) - 1.0);
  ridge = pow(clamp(ridge, 0.0, 1.0), 2.8);
  float band = 0.5 + 0.5 * sin(lat * 6.5 + 2.6 * (fbm3(d * 2.2 + 3.3) - 0.5) + 0.9 * sin(lat * 2.0));

  // ---- tholin palette (linear) ---------------------------------------------
  const vec3 C_DEEP   = vec3(0.028, 0.014, 0.034);
  const vec3 C_PLUM   = vec3(0.072, 0.034, 0.072);
  const vec3 C_THOLIN = vec3(0.155, 0.076, 0.106);
  const vec3 C_ROSE   = vec3(0.262, 0.136, 0.185);
  const vec3 C_OCHRE  = vec3(0.360, 0.235, 0.160);
  const vec3 C_RUST   = vec3(0.215, 0.090, 0.060);
  const vec3 C_ICE    = vec3(0.295, 0.360, 0.550);
  const vec3 C_FROST  = vec3(0.510, 0.545, 0.735);

  // 低反照 tholin 海（平滑暗区）
  float seas = smoothstep(0.475, 0.400, prov + 0.10 * (det - 0.5));
  float high = smoothstep(0.515, 0.690, provB + 0.25 * (prov - 0.5) + 0.14 * (det - 0.5));

  vec3 col = mix(C_THOLIN, C_PLUM, seas * 0.92);
  col = mix(col, C_DEEP, seas * smoothstep(0.40, 0.62, provB) * 0.55);
  col = mix(col, C_ROSE, high * 0.74);
  // 细碎尘被颗粒
  col *= 0.82 + 0.36 * smoothstep(0.30, 0.72, det * 0.6 + fine * 0.4);

  // 赤道风成尘带（铁锈 / 赭色）
  float dune = smoothstep(0.52, 0.82, band) * smoothstep(0.42, 0.60, provB + 0.18 * det) * (1.0 - high * 0.65);
  col = mix(col, mix(C_RUST, C_OCHRE, smoothstep(0.25, 0.8, det)), dune * 0.62);

  // 山脊亮边 + 暗色裂谷脉
  col += C_ROSE * ridge * 0.20 * (0.4 + 0.6 * high);
  float vein = 1.0 - smoothstep(0.0, 0.030, abs(fbm3(pd * 4.6 + 51.0) - 0.5));
  col = mix(col, C_DEEP, vein * 0.42);

  // ---- ice caps + frozen plains --------------------------------------------
  float iceNoise = fbm3(pd * 1.85 + 71.0);
  float iceNorth = smoothstep(0.62, 0.80, uv.y);
  float iceBasin = smoothstep(0.665, 0.770, iceNoise + iceNorth * 0.16);
  float capN = smoothstep(0.900, 0.960, uv.y + (fbm3(d * 6.0 + 13.0) - 0.5) * 0.09);
  float capS = smoothstep(0.100, 0.040, uv.y - (fbm3(d * 6.0 + 53.0) - 0.5) * 0.09);
  float ice = clamp(max(max(capN, capS), iceBasin * 0.92), 0.0, 1.0);
  ice *= 0.80 + 0.20 * smoothstep(0.35, 0.70, det);

  vec3 iceCol = mix(C_ICE, C_FROST, smoothstep(0.32, 0.80, det * 0.55 + fine * 0.45));
  float crack = 1.0 - smoothstep(0.0, 0.024, abs(fbm3(pd * 8.0 + 31.0) - 0.5));
  iceCol = mix(iceCol, C_THOLIN * 0.55, crack * 0.58);
  iceCol *= 0.92 + 0.16 * smoothstep(0.3, 0.7, fbm3(pd * 22.0 + 3.0));
  // 高纬薄霜
  float frost = smoothstep(0.76, 0.92, uv.y) * 0.22 + smoothstep(0.24, 0.08, uv.y) * 0.18;
  col = mix(col, iceCol, clamp(ice + frost * (1.0 - ice) * 0.42, 0.0, 1.0));

  // ---- craters（稀疏、大小混杂、域扰动）-------------------------------------
  vec2 cuv = uv + (vec2(fbm3(d * 4.0 + 1.3), fbm3(d * 4.0 + 8.7)) - 0.5) * 0.030;
  float cH = 0.0, cRim = 0.0;
  craterLayer(cuv, 11.0, 1.7, 0.34, 0.12, 0.40, cH, cRim);
  craterLayer(cuv, 25.0, 4.3, 0.24, 0.10, 0.27, cH, cRim);
  craterLayer(cuv, 57.0, 9.1, 0.15, 0.10, 0.21, cH, cRim);
  float cMask = (1.0 - smoothstep(0.68, 0.94, abs(uv.y - 0.5) * 2.0)) * (0.30 + 0.70 * smoothstep(0.40, 0.64, provB));
  cH *= cMask; cRim *= cMask;

  col *= 1.0 - clamp(-cH * 2.8, 0.0, 0.50) * 0.62;
  col = mix(col, col * 1.22 + C_ROSE * 0.075, clamp(cRim * 0.70, 0.0, 0.42));
  col = mix(col, col + C_FROST * 0.08, clamp(cRim * 0.16, 0.0, 0.20));

  // ---- height (for bump) ---------------------------------------------------
  float height = 0.5 + (prov - 0.5) * 0.50 + (provB - 0.5) * 0.16 + ridge * 0.22 + (det - 0.5) * 0.06 + cH * 1.35 + ice * 0.04;
  height = clamp(height, 0.0, 1.0);

  gl_FragColor = vec4(max(col, 0.0), height);
}
`;

const AUX_BAKE_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
${GLSL_HASH}
${GLSL_NOISE}
${GLSL_SPHERE_UV}

void main() {
  vec2 uv = vUv;
  vec3 d = dirFromUv(uv);
  float lat = (uv.y - 0.5) * 3.14159265;
  float absLat = abs(lat);

  // ===================== city lights =======================================
  float cfield = fbm3(d * 3.4 + vec3(4.1, 7.3, 2.9));
  float cluster = smoothstep(0.555, 0.72, cfield);
  float beltMask = smoothstep(0.04, 0.36, 0.55 - abs(lat - 0.08));
  float clust = clamp(cluster * beltMask, 0.0, 1.0);

  // a handful of explicit "nightport" hubs
  float hubs = 0.0;
  vec2 hu = uv;
  hubs += exp(-pow(length((hu - vec2(0.245, 0.505)) * vec2(1.0, 2.15)), 2.0) / 0.00095);
  hubs += exp(-pow(length((hu - vec2(0.375, 0.558)) * vec2(1.0, 2.15)), 2.0) / 0.00120);
  hubs += exp(-pow(length((hu - vec2(0.520, 0.462)) * vec2(1.0, 2.15)), 2.0) / 0.00145);
  hubs += exp(-pow(length((hu - vec2(0.655, 0.535)) * vec2(1.0, 2.15)), 2.0) / 0.00120);
  hubs += exp(-pow(length((hu - vec2(0.790, 0.470)) * vec2(1.0, 2.15)), 2.0) / 0.00150);
  hubs += exp(-pow(length((hu - vec2(0.905, 0.530)) * vec2(1.0, 2.15)), 2.0) / 0.00130);
  hubs += exp(-pow(length((hu - vec2(0.080, 0.470)) * vec2(1.0, 2.15)), 2.0) / 0.00120);
  hubs += exp(-pow(length((hu - vec2(0.470, 0.640)) * vec2(1.0, 2.15)), 2.0) / 0.00105);
  hubs += exp(-pow(length((hu - vec2(0.610, 0.345)) * vec2(1.0, 2.15)), 2.0) / 0.00105);
  hubs = clamp(hubs, 0.0, 1.0);

  float lm = clamp(clust * 0.72 + hubs * 1.02, 0.0, 1.0);

  // fine lamp dots (grid wraps in longitude because 520 is integral)
  vec2 g = vec2(uv.x * 520.0, uv.y * 260.0);
  vec2 gi = floor(g);
  vec2 gf = fract(g);
  vec2 giw = vec2(mod(gi.x, 520.0), gi.y);
  vec2 rr = hash22(giw + 3.7);
  float dsh = length(gf - (0.5 + (rr - 0.5) * 0.86));
  float dotR = 0.11 + 0.20 * hash12(giw + 11.3);
  float dotA = smoothstep(dotR, dotR * 0.18, dsh) * step(0.50, hash12(giw + 23.1));
  float warmDots = dotA;

  // bigger "town" dots in a coarser grid
  vec2 g2 = vec2(uv.x * 130.0, uv.y * 65.0);
  vec2 gi2 = floor(g2), gf2 = fract(g2);
  vec2 gi2w = vec2(mod(gi2.x, 130.0), gi2.y);
  vec2 r2 = hash22(gi2w + 31.1);
  float dsh2 = length(gf2 - (0.5 + (r2 - 0.5) * 0.8));
  float dotR2 = 0.16 + 0.24 * hash12(gi2w + 7.3);
  float bigA = smoothstep(dotR2, dotR2 * 0.15, dsh2) * step(0.76, hash12(gi2w + 41.7));
  // town dots only inside hubs / strong clusters
  float townMask = clamp(hubs * 1.3 + smoothstep(0.60, 0.82, cfield) * 0.8, 0.0, 1.0);

  float warm = clamp(lm * (warmDots * 0.95 + bigA * townMask * 0.85), 0.0, 1.0);
  // small cyan nodes (grid beacons / mirror-net relays)
  float coolSel = step(0.87, hash12(giw + 77.9));
  float cool = clamp(lm * warmDots * coolSel * 1.5 + hubs * bigA * 0.30 * step(0.45, hash12(gi2w + 5.3)), 0.0, 1.0);

  // ===================== clouds ============================================
  float swirl = fbm3(d * 2.6 + 17.0) - 0.5;
  vec3 cp = vec3(d.x * 2.3, d.y * 6.2, d.z * 2.3);
  float c1 = fbm3(cp + vec3(swirl * 1.2, 0.0, swirl * 1.2) + 41.0);
  float c2 = fbm3(vec3(d.x * 4.6, d.y * 12.0, d.z * 4.6) + 7.0);
  float cband = 0.5 + 0.5 * sin(lat * 11.0 + 2.6 * (fbm3(d * 2.1 + 7.0) - 0.5) + 0.9 * sin(lat * 2.0 + 0.4));
  float cover = smoothstep(0.530, 0.725, c1 * 0.70 + c2 * 0.15 + cband * 0.25);
  // thin polar haze hood
  float hood = smoothstep(1.02, 1.32, absLat) * (0.20 + 0.24 * fbm3(d * 5.0 + 2.0));
  cover = clamp(max(cover, hood), 0.0, 1.0);
  // wispy break-up (thin edges)
  cover *= 0.55 + 0.45 * smoothstep(0.30, 0.72, c2);

  // ===================== aurora ============================================
  float att = absLat - 1.04 + 0.055 * sin((uv.x - 0.5) * 40.0) + 0.05 * (fbm3(d * 3.0 + 5.0) - 0.5);
  float ring = exp(-pow(att / 0.085, 2.0));
  float curtain = pow(0.5 + 0.5 * sin(atan(d.z, d.x) * 19.0 + fbm3(d * 6.0 + 1.0) * 7.0), 2.0);
  float aur = ring * (0.30 + 0.70 * curtain) * (0.45 + 0.55 * fbm3(d * 7.0 + 3.0));
  // mostly on the northern oval (the south is mostly turned away)
  aur *= smoothstep(0.29, 0.355, abs(uv.y - 0.5));

  gl_FragColor = vec4(warm, cover, clamp(aur * 1.55, 0.0, 1.0), cool);
}
`;

// ---------------------------------------------------------------------------
// Planet surface shading
// ---------------------------------------------------------------------------
const PLANET_VERT = /* glsl */ `
varying vec2 vUv;
varying vec3 vNw;
varying vec3 vTw;
varying vec3 vBw;
varying vec3 vPw;
void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vPw = wp.xyz;
  vec3 n = normalize(normal);
  vec3 t = cross(vec3(0.0, 1.0, 0.0), n);
  float tl = length(t);
  t = tl > 0.001 ? t / tl : vec3(1.0, 0.0, 0.0);
  vNw = normalize(mat3(modelMatrix) * n);
  vTw = normalize(mat3(modelMatrix) * t);
  vBw = normalize(cross(vNw, vTw));
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const PLANET_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tSurf;
uniform sampler2D tAux;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform float uTime;
uniform float uBump;
uniform float uCloudDrift;
uniform vec2 uTexel;
uniform vec3 uRingCenter;
uniform vec3 uRingNormal;
uniform float uRingShadow;
uniform float uMobile;
varying vec2 vUv;
varying vec3 vNw;
varying vec3 vTw;
varying vec3 vBw;
varying vec3 vPw;

${GLSL_RING}

void main() {
  vec2 uv = vUv;
  vec3 N = normalize(vNw);
  vec3 T = normalize(vTw);
  vec3 B = normalize(vBw);
  vec3 V = normalize(cameraPosition - vPw);
  vec3 L = normalize(uSunDir);

  vec4 s0 = texture2D(tSurf, uv);
  vec3 albedo = s0.rgb;
  // 高度梯度固定取 mip0，保证中景的环形山/山脊起伏不被 mipmap 抹平；
  // 反照率则走自动 mip，半球边缘不闪。
  float hxp = textureLod(tSurf, uv + vec2(uTexel.x, 0.0), 0.0).a;
  float hxm = textureLod(tSurf, uv - vec2(uTexel.x, 0.0), 0.0).a;
  float hyp = textureLod(tSurf, uv + vec2(0.0, uTexel.y), 0.0).a;
  float hym = textureLod(tSurf, uv - vec2(0.0, uTexel.y), 0.0).a;
  vec2 hg = vec2(hxp - hxm, hyp - hym);
  vec3 Nb = normalize(N + T * hg.x * uBump + B * hg.y * uBump);

  // clouds drift slowly around the rotation axis
  vec2 cuv = uv + vec2(uTime * uCloudDrift, 0.0);
  vec4 aux = texture2D(tAux, cuv);
  vec4 auxS = texture2D(tAux, cuv - vec2(0.0016, 0.0004));
  vec4 aux0 = texture2D(tAux, uv);
  float cloud = aux.g;
  float cloudSh = auxS.g;
  float warmL = aux0.r;
  float aurora = aux0.b;
  float coolL = aux0.a;

  float ndl = dot(Nb, L);
  float ndlS = dot(N, L);
  float ndv = clamp(dot(N, V), 0.0, 1.0);

  // ---- dust-ring shadow on the lit face ------------------------------------
  float rsh = 1.0;
  {
    float sd = dot(vPw - uRingCenter, uRingNormal);
    float ld = dot(L, uRingNormal);
    float t = -sd / (abs(ld) > 1e-4 ? ld : 1e-4);
    if (t > 0.0) {
      vec3 Q = vPw + L * t;
      float rr = length(Q - uRingCenter);
      float dens = ringDensity(rr) * ringGaps(rr);
      rsh = 1.0 - clamp(dens * 1.15, 0.0, 0.86) * 0.72 * uRingShadow;
    }
  }

  float day = smoothstep(-0.10, 0.24, ndl);
  float dayS = smoothstep(-0.10, 0.24, ndlS);

  // ---- direct sun (warm K-dwarf), soft terminator --------------------------
  vec3 col = albedo * uSunColor * (0.038 + 1.02 * day * rsh);
  // cool night-side fill so the dark limb is not a void
  col += albedo * vec3(0.014, 0.020, 0.042) * (0.55 + 0.45 * dayS);
  // sunset scatter band just inside the terminator
  float belt = exp(-pow((ndlS + 0.02) / 0.135, 2.0));
  col += albedo * vec3(1.05, 0.42, 0.16) * belt * 0.24 * rsh;

  // ---- clouds --------------------------------------------------------------
  col *= 1.0 - 0.40 * cloudSh * dayS * rsh;
  float cloudShade = 0.52 + 0.48 * smoothstep(-0.10, 0.50, ndlS);
  vec3 cloudCol = vec3(0.46, 0.40, 0.54) * uSunColor * (0.075 + 0.95 * dayS * rsh) * cloudShade;
  cloudCol += vec3(0.018, 0.022, 0.042);
  float cmix = cloud * 0.78;
  col = mix(col, cloudCol, cmix);

  // ---- city lights (night side) --------------------------------------------
  float night = smoothstep(0.16, -0.16, ndlS);
  float cvis = night * (1.0 - cloud * 0.72);
  float hal = texture2D(tAux, uv + vec2(0.0024, 0.0)).r + texture2D(tAux, uv - vec2(0.0024, 0.0)).r
            + texture2D(tAux, uv + vec2(0.0, 0.0048)).r + texture2D(tAux, uv - vec2(0.0, 0.0048)).r;
  hal *= 0.25;
  vec3 warmCol = vec3(1.0, 0.56, 0.22);
  vec3 coolCol = vec3(0.26, 0.90, 0.82);
  col += (warmCol * (warmL * 2.7 + hal * 0.52) + coolCol * (coolL * 2.4 + hal * 0.10)) * cvis;

  // ---- aurora --------------------------------------------------------------
  float aurVis = night * (0.55 + 0.45 * pow(1.0 - ndv, 1.4)) + 0.30 * pow(1.0 - ndv, 2.6);
  float flick = 0.72 + 0.28 * sin(uTime * 0.5 + uv.x * 30.0);
  vec3 aurCol = mix(vec3(0.20, 0.95, 0.72), vec3(0.55, 0.38, 1.0), 0.42);
  col += aurCol * aurora * aurVis * 2.25 * flick;

  // ---- atmospheric limb scattering -----------------------------------------
  float fres = pow(1.0 - ndv, 3.0);
  float rimDay = smoothstep(-0.35, 0.55, ndlS);
  vec3 rimCol = mix(vec3(0.18, 0.52, 0.95), vec3(0.60, 0.40, 0.95), 0.45);
  col += rimCol * fres * (0.09 + 0.88 * rimDay);

  float sunset = exp(-pow((ndlS + 0.02) / 0.11, 2.0));
  col += vec3(1.0, 0.50, 0.22) * sunset * pow(1.0 - ndv, 2.4) * 0.6;
  col += vec3(0.09, 0.20, 0.40) * pow(1.0 - ndv, 2.0) * smoothstep(-0.4, 0.2, ndlS) * 0.35;

  // narrow the dynamic range on mobile so the planet never fights the copy
  col *= mix(1.0, 0.92, uMobile);

  gl_FragColor = vec4(max(col, 0.0), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

// ---------------------------------------------------------------------------
// Atmosphere: thin fresnel shell + soft halo billboard
// ---------------------------------------------------------------------------
const ATMO_VERT = /* glsl */ `
varying vec3 vNw;
varying vec3 vPw;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vPw = wp.xyz;
  vNw = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const ATMO_FRAG = /* glsl */ `
precision highp float;
uniform vec3 uSunDir;
uniform float uOpacity;
varying vec3 vNw;
varying vec3 vPw;
void main() {
  vec3 N = normalize(vNw);
  vec3 V = normalize(cameraPosition - vPw);
  float ndv = clamp(dot(N, V), 0.0, 1.0);
  float fres = pow(1.0 - ndv, 3.8);
  float ndl = dot(N, uSunDir);
  float sun = smoothstep(-0.55, 0.45, ndl);
  vec3 cool = vec3(0.08, 0.42, 0.85);
  vec3 violet = vec3(0.42, 0.24, 0.82);
  vec3 warm = vec3(0.95, 0.50, 0.22);
  vec3 c = mix(violet, cool, 0.58) * (0.20 + 1.10 * sun);
  c += warm * smoothstep(0.06, 0.72, ndl) * 0.48;
  float a = clamp(fres * (0.26 + 0.74 * sun) * uOpacity, 0.0, 1.0);
  gl_FragColor = vec4(c * 0.98, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const HALO_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const HALO_FRAG = /* glsl */ `
precision highp float;
uniform vec3 uSunDir;
uniform float uOpacity;
varying vec2 vUv;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float d = length(p) * 2.3;                 // R units (plane half-size is 2.3R)
  float a = exp(-pow(max(d - 0.80, 0.0) / 0.80, 2.0));
  a *= smoothstep(2.30, 1.75, d);
  vec2 s2 = normalize(uSunDir.xy + vec2(1e-5));
  float sd = dot(normalize(p + vec2(1e-5)), s2);
  float side = smoothstep(-0.45, 0.95, sd);
  vec3 cool = vec3(0.07, 0.20, 0.50);
  vec3 violet = vec3(0.26, 0.11, 0.36);
  vec3 warm = vec3(0.55, 0.29, 0.14);
  vec3 c = mix(mix(violet, cool, 0.55), warm, side * 0.66);
  gl_FragColor = vec4(c * a * (0.24 + 0.22 * side) * uOpacity, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

// ---------------------------------------------------------------------------
// Dust ring
// ---------------------------------------------------------------------------
const RING_VERT = /* glsl */ `
varying vec3 vPw;
varying float vR;
varying float vA;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vPw = wp.xyz;
  vR = length(position.xz);
  vA = atan(position.z, position.x);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const RING_FRAG = /* glsl */ `
precision highp float;
uniform vec3 uSunDir;
uniform vec3 uPlanetCenter;
uniform float uOpacity;
uniform float uMobile;
varying vec3 vPw;
varying float vR;
varying float vA;

${GLSL_HASH}
${GLSL_NOISE}
${GLSL_RING}

void main() {
  float r = vR;
  float dens = ringDensity(r) * ringGaps(r);
  if (dens < 0.002) discard;

  // soft radial banding (low frequency → no moiré)
  dens *= 0.68 + 0.32 * vnoise3(vec3(r * 43.0, 1.7, 4.2));

  // angular dust filaments (seamless: sampled on a circle)
  vec2 ac = vec2(cos(vA), sin(vA));
  float n1 = vnoise3(vec3(ac * 7.0, r * 3.0 + 1.0));
  float n2 = vnoise3(vec3(ac * 23.0, r * 9.0 + 5.0));
  float n3 = vnoise3(vec3(ac * 61.0, r * 23.0 + 9.0));
  float streak = 0.58 + 0.42 * (n1 * 0.52 + n2 * 0.32 + n3 * 0.16) * 1.85;
  dens *= clamp(streak, 0.22, 1.65);
  // dust clumps drifting around the ring
  float clump = fbm3lo(vec3(ac * 3.0, r * 5.0 + 8.0));
  dens *= 0.64 + 0.86 * clump;

  // planet's shadow across the ring
  vec3 pc = vPw - uPlanetCenter;
  vec3 L = normalize(uSunDir);
  float dt = dot(pc, L);
  float shadow = 1.0;
  if (dt < 0.0) {
    float d2 = dot(pc, pc) - dt * dt;
    shadow = smoothstep(0.93, 1.05, sqrt(max(d2, 0.0)));
    shadow = mix(0.08, 1.0, shadow);
  }

  // sun-side scatter
  vec3 rd = normalize(pc + vec3(1e-4));
  float sunSide = dot(rd, L);
  float lit = 0.48 + 0.72 * smoothstep(-0.45, 0.85, sunSide);

  vec3 cWarm  = vec3(0.62, 0.46, 0.36);
  vec3 cLilac = vec3(0.46, 0.40, 0.62);
  vec3 cViolet = vec3(0.22, 0.17, 0.42);
  vec3 col = mix(cLilac, cWarm, smoothstep(0.42, 0.72, n1 * 0.6 + n2 * 0.5));
  col = mix(col, cViolet, smoothstep(0.46, 0.82, n2) * 0.40);
  col *= lit;

  float alpha = clamp(dens * 0.92, 0.0, 0.86) * uOpacity;
  alpha *= mix(0.42, 1.0, shadow);
  col *= mix(0.22, 1.0, shadow);

  // fade the left arc (title column) a little so it stays quiet
  float sx = vPw.x - uPlanetCenter.x;   // world x, R units
  alpha *= mix(0.54, 1.0, smoothstep(-1.60, -0.25, sx));

  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

// ---------------------------------------------------------------------------
// Point sprites (stars, belt dust, ring dust, orbit lamps, foreground bokeh)
// ---------------------------------------------------------------------------
const POINT_VERT = /* glsl */ `
uniform float uTime;
uniform float uPx;
uniform float uMotion;
uniform float uDrift;
attribute vec3 aColor;
attribute float aSize;
attribute float aPhase;
attribute float aBig;
attribute float aDrift;
varying vec3 vColor;
varying float vTw;
varying float vBig;
varying float vPhase;
void main() {
  vec3 pos = position;
  if (uDrift > 0.0) {
    pos.xy += vec2(sin(uTime * 0.073 + aPhase * 27.0), cos(uTime * 0.061 + aPhase * 19.0)) * aDrift * uMotion;
  }
  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mv;
  float tw = 0.72 + 0.28 * sin(uTime * (0.35 + aPhase * 0.85) + aPhase * 38.0);
  tw = mix(1.0, tw, 0.85 * uMotion);
  gl_PointSize = aSize * uPx * (0.92 + 0.08 * tw);
  vColor = aColor;
  vTw = tw;
  vBig = aBig;
  vPhase = aPhase;
}
`;

const POINT_FRAG = /* glsl */ `
precision highp float;
uniform float uOpacity;
uniform float uSoft;
varying vec3 vColor;
varying float vTw;
varying float vBig;
varying float vPhase;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(p, p);
  if (r2 > 1.0) discard;
  float a;
  if (uSoft > 0.5) {
    a = exp(-r2 * 2.8) * smoothstep(1.0, 0.55, sqrt(r2)) * 0.62;
  } else {
    float core = exp(-r2 * 17.0);
    float halo = exp(-r2 * 3.4) * 0.20;
    a = core + halo;
    if (vBig > 0.5) {
      float sx = exp(-abs(p.y) * 20.0) * exp(-abs(p.x) * 1.9);
      float sy = exp(-abs(p.x) * 20.0) * exp(-abs(p.y) * 1.9);
      a += (sx + sy) * 1.05;
      a += exp(-r2 * 1.5) * 0.12;
    }
  }
  a *= vTw * uOpacity;
  gl_FragColor = vec4(vColor * a, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

// ---------------------------------------------------------------------------
// Crescent moon
// ---------------------------------------------------------------------------
const MOON_VERT = /* glsl */ `
varying vec3 vNw;
varying vec3 vPw;
varying vec3 vNo;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vPw = wp.xyz;
  vNw = normalize(mat3(modelMatrix) * normal);
  vNo = normalize(normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const MOON_FRAG = /* glsl */ `
precision highp float;
uniform vec3 uSunDir;
uniform float uMoonDim;
varying vec3 vNw;
varying vec3 vPw;
varying vec3 vNo;
${GLSL_HASH}
${GLSL_NOISE}
void main() {
  vec3 n = normalize(vNo);
  vec3 N = normalize(vNw);
  vec3 V = normalize(cameraPosition - vPw);
  float n1 = fbm3(n * 2.7 + 4.0);
  float n2 = fbm3(n * 6.8 + 11.0);
  float maria = smoothstep(0.40, 0.66, n1 * 0.72 + n2 * 0.28);
  vec3 alb = mix(vec3(0.46, 0.45, 0.55), vec3(0.74, 0.73, 0.82), 1.0 - maria * 0.62);
  alb *= 0.86 + 0.20 * n2;

  float ndl = dot(N, normalize(uSunDir));
  float lit = smoothstep(-0.03, 0.16, ndl);
  vec3 col = alb * vec3(1.55, 1.28, 0.98) * (0.03 + 1.18 * lit);
  // earthshine / planet-shine on the dark side
  col += alb * vec3(0.016, 0.024, 0.050);

  float ndv = clamp(dot(N, V), 0.0, 1.0);
  col += vec3(0.42, 0.52, 0.90) * pow(1.0 - ndv, 3.0) * (0.10 + 0.55 * lit) * 0.5;

  col *= uMoonDim;
  gl_FragColor = vec4(max(col, 0.0), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

// ---------------------------------------------------------------------------
// Afterverge ice shards (merged procedural rocks)
// ---------------------------------------------------------------------------
const SHARD_VERT = /* glsl */ `
attribute vec3 aTint;
varying vec3 vNw;
varying vec3 vPw;
varying vec3 vCol;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vPw = wp.xyz;
  vNw = normalize(mat3(modelMatrix) * normal);
  vCol = aTint;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const SHARD_FRAG = /* glsl */ `
precision highp float;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform float uOpacity;
varying vec3 vNw;
varying vec3 vPw;
varying vec3 vCol;
void main() {
  vec3 N = normalize(vNw);
  vec3 V = normalize(cameraPosition - vPw);
  vec3 L = normalize(uSunDir);
  float ndl = dot(N, L);
  float day = smoothstep(-0.06, 0.36, ndl);
  vec3 col = vCol * uSunColor * (0.025 + 0.88 * day);
  col += vCol * vec3(0.014, 0.020, 0.044);
  float rim = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.5);
  col += vec3(0.20, 0.34, 0.62) * rim * (0.12 + 0.50 * day) * 0.7;
  float spec = pow(max(dot(normalize(L + V), N), 0.0), 28.0);
  col += vec3(0.85, 0.90, 1.0) * spec * (0.16 + 0.64 * day) * 0.7;
  col *= uOpacity;
  gl_FragColor = vec4(max(col, 0.0), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

// ---------------------------------------------------------------------------
// Orbit lamp belt: faint luminous line segments + point beacons
// ---------------------------------------------------------------------------
const ORBIT_LINE_VERT = /* glsl */ `
attribute vec3 aCol;
attribute float aAlpha;
varying vec3 vCol;
varying float vA;
void main() {
  vCol = aCol;
  vA = aAlpha;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const ORBIT_LINE_FRAG = /* glsl */ `
precision highp float;
uniform float uOpacity;
varying vec3 vCol;
varying float vA;
void main() {
  gl_FragColor = vec4(vCol * vA * uOpacity, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

// ---------------------------------------------------------------------------
// Station silhouette (CanvasTexture, display-referred, no tone mapping)
// ---------------------------------------------------------------------------
const STATION_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const STATION_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tMap;
uniform float uOpacity;
varying vec2 vUv;
void main() {
  vec4 t = texture2D(tMap, vUv);
  if (t.a < 0.006) discard;
  gl_FragColor = vec4(t.rgb, t.a * uOpacity);
}
`;

// ---------------------------------------------------------------------------
// Final screen-space vignette / scrim / grain overlay
// ---------------------------------------------------------------------------
const OVERLAY_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform float uMobile;
uniform float uTime;
${GLSL_HASH}
void main() {
  vec2 uv = vUv;
  float t = 1.0 - uv.y;                          // 0 top → 1 bottom
  vec2 q = (uv - 0.5) * vec2(1.02, 1.15);
  float vig = smoothstep(0.40, 0.80, length(q)) * 0.62;

  float left = (1.0 - smoothstep(0.245, 0.555, uv.x)) * 0.36;
  float top  = (1.0 - smoothstep(0.05, 0.60, t)) * 0.46;
  float topM = (1.0 - smoothstep(0.50, 0.80, t)) * 0.28 + 0.06 * (1.0 - smoothstep(0.72, 0.95, t));
  float bot  = smoothstep(0.80, 1.0, t) * 0.34;
  float botM = smoothstep(0.88, 1.0, t) * 0.12;

  float aD = max(vig, max(left, bot * 0.55));
  float aM = max(vig * 0.85, max(topM, botM));
  float a = mix(aD, aM, step(0.5, uMobile));

  // film grain (dithers the dark gradients, breaks digital flatness)
  float g = hash12(gl_FragCoord.xy * 0.731 + 3.1) - 0.5;
  a = clamp(a + g * 0.020, 0.0, 0.84);

  gl_FragColor = vec4(vec3(0.020, 0.011, 0.032), a);
}
`;

// ===========================================================================
// Screen-anchored composition data (fractions of the canvas; d/m = desktop/mobile)
// ===========================================================================

// 4-point hero stars: [fx, fy, sizePx@900h, warm 0/1]
const HERO_STARS = [
  { d: [0.943, 0.078, 14.0, 1], m: [0.900, 0.044, 10.5, 0] },
  { d: [0.474, 0.060, 10.5, 0], m: [0.074, 0.068, 8.0, 0] },
  { d: [0.058, 0.158, 8.5, 0], m: [0.930, 0.340, 8.0, 1] },
  { d: [0.952, 0.640, 9.0, 0], m: [0.052, 0.615, 7.0, 0] },
  { d: [0.648, 0.934, 8.0, 1], m: [0.908, 0.885, 8.0, 0] },
  { d: [0.397, 0.955, 7.0, 0], m: [0.330, 0.955, 6.0, 1] },
  { d: [0.588, 0.238, 7.0, 1], m: [0.540, 0.492, 5.0, 0] },
  { d: [0.028, 0.548, 7.0, 0], m: [0.040, 0.505, 5.5, 0] },
  { d: [0.905, 0.345, 6.5, 0], m: [0.560, 0.440, 5.0, 0] },
];

// 余垓带碎冰（远处小行星/冰屑）：[fx, fy, z, sizePx, variant, tint]
const SHARDS_D = [
  [0.044, 0.170, -2.8, 5, 0, 0], [0.100, 0.092, -3.5, 9, 1, 1], [0.168, 0.208, -2.3, 4, 2, 0],
  [0.252, 0.090, -3.1, 6, 0, 1], [0.332, 0.158, -2.6, 3.5, 1, 2], [0.408, 0.050, -3.7, 5, 2, 0],
  [0.486, 0.118, -2.9, 4.5, 0, 1], [0.572, 0.072, -2.3, 4, 1, 0], [0.640, 0.128, -3.3, 5.5, 2, 1],
  [0.775, 0.060, -2.0, 4.5, 0, 0], [0.868, 0.048, -2.9, 5.5, 1, 1], [0.955, 0.150, -2.2, 7.5, 2, 0],
  [0.930, 0.320, -1.8, 4.5, 0, 1], [0.962, 0.818, -2.3, 6, 1, 2], [0.888, 0.900, -3.0, 5, 0, 1],
  [0.800, 0.958, -2.6, 3.5, 2, 0], [0.045, 0.842, -2.7, 4, 1, 0], [0.030, 0.710, -3.1, 4.5, 2, 1],
];
const SHARDS_M = [
  [0.058, 0.430, -2.6, 4, 0, 0], [0.870, 0.408, -2.7, 5, 1, 1], [0.945, 0.468, -1.9, 3.5, 2, 0],
  [0.090, 0.905, -2.5, 5, 1, 0], [0.165, 0.952, -3.1, 6.5, 2, 1], [0.900, 0.910, -2.3, 5, 0, 1],
  [0.815, 0.962, -2.9, 4, 1, 0], [0.300, 0.470, -2.7, 3, 2, 0], [0.505, 0.508, -3.3, 3, 0, 1],
  [0.060, 0.610, -2.2, 3, 1, 1],
];

// 前景虚焦浮尘：[fx, fy, z, sizePx, colorIdx(0 warm/1 cyan/2 violet), driftWorld]
const BOKEH = [
  [0.085, 0.335, 3.4, 9, 0, 0.05], [0.185, 0.60, 2.2, 6, 2, 0.04], [0.280, 0.14, 4.0, 7, 1, 0.06],
  [0.135, 0.79, 5.0, 12, 0, 0.05], [0.335, 0.69, 2.8, 5, 0, 0.035], [0.415, 0.315, 4.4, 8, 2, 0.05],
  [0.52, 0.865, 3.2, 8, 1, 0.045], [0.58, 0.115, 5.2, 10, 0, 0.06], [0.68, 0.80, 2.4, 6, 2, 0.04],
  [0.755, 0.06, 4.6, 7, 0, 0.05], [0.845, 0.905, 4.2, 9, 1, 0.055], [0.94, 0.455, 2.6, 6, 0, 0.04],
  [0.985, 0.74, 3.8, 10, 2, 0.055], [0.035, 0.085, 3.0, 7, 0, 0.04], [0.62, 0.605, 5.4, 11, 0, 0.06],
  [0.885, 0.225, 3.6, 5, 1, 0.04], [0.235, 0.94, 2.1, 5, 1, 0.035], [0.45, 0.53, 2.0, 4, 2, 0.03],
  [0.72, 0.30, 4.8, 9, 0, 0.05], [0.53, 0.235, 3.0, 5, 2, 0.035], [0.12, 0.49, 4.6, 8, 1, 0.05],
];

const LINEAR = (hex, mul) => {
  const c = new THREE.Color(hex);
  return [c.r * mul, c.g * mul, c.b * mul];
};

// ---------------------------------------------------------------------------
// Station silhouette: a small orbital dock drawn procedurally on a 2D canvas.
// Display-referred (no tone mapping); transparent PNG-like alpha.
// ---------------------------------------------------------------------------
function makeStationTexture() {
  const cv = document.createElement('canvas');
  cv.width = 512; cv.height = 256;
  const g = cv.getContext('2d');
  if (!g) return null;
  g.clearRect(0, 0, 512, 256);

  const roundRect = (x, y, w, h, r) => {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  };
  const glowDot = (x, y, r, core, glow, alpha = 1) => {
    const rg = g.createRadialGradient(x, y, 0, x, y, r * 4.2);
    rg.addColorStop(0, glow);
    rg.addColorStop(0.35, glow);
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    g.save();
    g.globalAlpha = alpha * 0.85;
    g.fillStyle = rg;
    g.beginPath(); g.arc(x, y, r * 4.2, 0, TAU); g.fill();
    g.restore();
    g.fillStyle = core;
    g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
  };

  g.save();
  g.translate(256, 132);
  g.rotate(-0.07);
  g.translate(-256, -132);

  // ---- solar arrays (behind the hub) --------------------------------------
  const panel = (x0, y0, x1, y1, skew) => {
    const grad = g.createLinearGradient(x0, y0, x1, y1);
    grad.addColorStop(0, '#221a3f');
    grad.addColorStop(0.5, '#0f0b22');
    grad.addColorStop(1, '#1c1536');
    g.fillStyle = grad;
    g.beginPath();
    g.moveTo(x0, y0);
    g.lineTo(x1, y0 - skew);
    g.lineTo(x1 + 4, y1 - skew);
    g.lineTo(x0 + 6, y1);
    g.closePath();
    g.fill();
    // cell grid
    g.save();
    g.beginPath();
    g.moveTo(x0, y0); g.lineTo(x1, y0 - skew); g.lineTo(x1 + 4, y1 - skew); g.lineTo(x0 + 6, y1); g.closePath();
    g.clip();
    g.strokeStyle = 'rgba(96, 86, 148, 0.55)';
    g.lineWidth = 1.2;
    for (let k = 1; k < 5; k++) {
      const xx = x0 + ((x1 - x0) * k) / 5;
      g.beginPath(); g.moveTo(xx, y0 - 2); g.lineTo(xx + 3, y1 + 2); g.stroke();
    }
    for (let k = 1; k < 3; k++) {
      const yy = y0 + ((y1 - y0) * k) / 3;
      g.beginPath(); g.moveTo(x0 - 2, yy); g.lineTo(x1 + 4, yy - skew); g.stroke();
    }
    g.restore();
    // warm rim light on the sun-facing top edge
    g.strokeStyle = 'rgba(222, 166, 116, 0.85)';
    g.lineWidth = 1.9;
    g.beginPath(); g.moveTo(x0 + 1, y0 + 0.5); g.lineTo(x1, y0 - skew); g.stroke();
    g.strokeStyle = 'rgba(160, 120, 205, 0.35)';
    g.lineWidth = 1;
    g.beginPath(); g.moveTo(x0 + 1, y1); g.lineTo(x1 + 4, y1 - skew); g.stroke();
    // glint
    g.strokeStyle = 'rgba(255, 232, 200, 0.30)';
    g.lineWidth = 1.3;
    g.beginPath(); g.moveTo(x0 + (x1 - x0) * 0.55, y0 - 2); g.lineTo(x0 + (x1 - x0) * 0.72, y1 - 3); g.stroke();
  };
  panel(40, 78, 158, 126, 9);
  panel(354, 72, 474, 120, 8);

  // ---- main truss ---------------------------------------------------------
  g.lineCap = 'round';
  g.strokeStyle = '#0d0819'; g.lineWidth = 8;
  g.beginPath(); g.moveTo(52, 138); g.lineTo(470, 126); g.stroke();
  g.strokeStyle = '#2c1d3d'; g.lineWidth = 2.6;
  g.beginPath(); g.moveTo(56, 133); g.lineTo(466, 121); g.stroke();
  g.strokeStyle = 'rgba(222, 170, 118, 0.62)'; g.lineWidth = 1.5;
  g.beginPath(); g.moveTo(60, 130); g.lineTo(462, 118); g.stroke();

  // secondary truss + struts
  g.strokeStyle = '#1c1230'; g.lineWidth = 3.4;
  g.beginPath(); g.moveTo(118, 154); g.lineTo(414, 146); g.stroke();
  g.strokeStyle = 'rgba(190, 150, 190, 0.32)'; g.lineWidth = 1;
  g.beginPath(); g.moveTo(120, 151); g.lineTo(412, 143); g.stroke();
  g.lineWidth = 1.6;
  for (const x of [96, 150, 322, 396, 436]) {
    g.beginPath(); g.moveTo(x, 134); g.lineTo(x - 8, 154); g.stroke();
  }

  // ---- hub ring (torus seen at an angle) ----------------------------------
  g.save();
  g.translate(256, 108);
  g.rotate(-0.05);
  g.strokeStyle = '#0e0819'; g.lineWidth = 8;
  g.beginPath(); g.ellipse(0, 0, 60, 22, 0, 0, TAU); g.stroke();
  g.strokeStyle = '#4b3350'; g.lineWidth = 2.8;
  g.beginPath(); g.ellipse(0, 0, 60, 22, 0, Math.PI * 1.03, Math.PI * 1.86); g.stroke();
  g.strokeStyle = 'rgba(233, 180, 126, 0.72)'; g.lineWidth = 1.5;
  g.beginPath(); g.ellipse(0, 0, 60, 22, 0, Math.PI * 1.05, Math.PI * 1.75); g.stroke();
  g.restore();

  // ---- central drum --------------------------------------------------------
  let dg = g.createLinearGradient(214, 78, 302, 132);
  dg.addColorStop(0, '#1c1229');
  dg.addColorStop(0.5, '#3a2847');
  dg.addColorStop(1, '#120c20');
  g.fillStyle = dg;
  roundRect(216, 84, 84, 48, 8); g.fill();
  g.strokeStyle = 'rgba(226, 176, 126, 0.55)'; g.lineWidth = 1.4;
  g.beginPath(); g.moveTo(223, 84.5); g.lineTo(293, 84.5); g.stroke();
  g.strokeStyle = 'rgba(0,0,0,0.6)'; g.lineWidth = 1.2;
  g.beginPath(); g.moveTo(216, 110); g.lineTo(300, 110); g.stroke();

  // upper module + dish
  dg = g.createLinearGradient(238, 56, 284, 88);
  dg.addColorStop(0, '#46334f'); dg.addColorStop(1, '#191128');
  g.fillStyle = dg;
  roundRect(238, 60, 36, 26, 5); g.fill();
  g.strokeStyle = 'rgba(238, 190, 140, 0.65)'; g.lineWidth = 1.4;
  g.beginPath(); g.moveTo(243, 60.5); g.lineTo(270, 60.5); g.stroke();

  // dish
  g.strokeStyle = '#1c1329'; g.lineWidth = 3;
  g.beginPath(); g.moveTo(300, 84); g.lineTo(306, 70); g.stroke();
  g.fillStyle = '#2b1e3d';
  g.beginPath(); g.ellipse(308, 64, 17, 9, -0.45, 0, TAU); g.fill();
  g.strokeStyle = 'rgba(240, 198, 150, 0.8)'; g.lineWidth = 1.7;
  g.beginPath(); g.ellipse(308, 64, 17, 9, -0.45, Math.PI * 0.96, Math.PI * 1.82); g.stroke();
  g.strokeStyle = '#2b1e3d'; g.lineWidth = 1.6;
  g.beginPath(); g.moveTo(308, 64); g.lineTo(318, 56); g.stroke();

  // lower pod + docked tender
  g.fillStyle = '#2b1e3d';
  roundRect(228, 132, 56, 16, 5); g.fill();
  g.strokeStyle = 'rgba(210, 162, 118, 0.5)'; g.lineWidth = 1.2;
  g.beginPath(); g.moveTo(232, 132.5); g.lineTo(280, 132.5); g.stroke();
  g.fillStyle = '#3a2946';
  roundRect(322, 140, 40, 11, 4); g.fill();
  g.fillStyle = '#171026';
  roundRect(356, 142, 14, 7, 3); g.fill();

  // mast + antenna
  g.strokeStyle = '#251a36'; g.lineWidth = 2;
  g.beginPath(); g.moveTo(248, 60); g.lineTo(244, 20); g.stroke();
  g.lineWidth = 1.2;
  g.beginPath(); g.moveTo(244, 20); g.lineTo(230, 8); g.stroke();
  g.beginPath(); g.moveTo(244, 20); g.lineTo(262, 12); g.stroke();
  g.strokeStyle = '#251a36'; g.lineWidth = 1.6;
  g.beginPath(); g.moveTo(468, 126); g.lineTo(482, 96); g.stroke();

  // ---- lights --------------------------------------------------------------
  const warmCore = '#fff0c8', warmGlow = 'rgba(255, 186, 96, 0.55)';
  const cyanCore = '#d8fff8', cyanGlow = 'rgba(96, 238, 218, 0.50)';
  const pinkCore = '#ffe2ef', pinkGlow = 'rgba(255, 110, 178, 0.50)';

  // hub windows (two rows)
  for (let i = 0; i < 5; i++) glowDot(230 + i * 11, 94, 2.2, warmCore, warmGlow, 0.95);
  for (let i = 0; i < 4; i++) glowDot(236 + i * 12, 102, 1.9, warmCore, warmGlow, 0.85);
  glowDot(282, 120, 2.4, warmCore, warmGlow, 0.9);
  glowDot(236, 140, 1.9, warmCore, warmGlow, 0.85);
  glowDot(276, 140, 1.9, warmCore, warmGlow, 0.85);

  // truss running lights
  glowDot(120, 136, 1.9, warmCore, warmGlow, 0.8);
  glowDot(186, 133, 1.7, warmCore, warmGlow, 0.75);
  glowDot(338, 128, 1.9, warmCore, warmGlow, 0.8);
  glowDot(408, 124, 1.9, warmCore, warmGlow, 0.8);

  // cyan navigation / relay
  glowDot(160, 70, 2.3, cyanCore, cyanGlow, 0.95);
  glowDot(470, 62, 2.3, cyanCore, cyanGlow, 0.95);
  glowDot(60, 84, 1.8, cyanCore, cyanGlow, 0.85);
  glowDot(368, 147, 2.4, cyanCore, cyanGlow, 1.0);
  glowDot(384, 144, 1.6, cyanCore, cyanGlow, 0.7);

  // pink beacon at mast top + hub
  glowDot(244, 16, 2.8, pinkCore, pinkGlow, 1.0);
  glowDot(306, 100, 2.4, pinkCore, pinkGlow, 0.85);
  glowDot(482, 94, 2.2, pinkCore, pinkGlow, 0.9);

  g.restore();

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

// ---------------------------------------------------------------------------
// Afterverge shard geometry: a few irregular base rocks (flat shaded).
// ---------------------------------------------------------------------------
function makeShardGeometry(variant) {
  const geo = new THREE.IcosahedronGeometry(1, variant === 1 ? 1 : 0);
  // PolyhedronGeometry 已经是非索引几何（逐面顶点）；直接使用。
  const src = geo.index ? geo.toNonIndexed() : geo;
  const pos = src.attributes.position.array;
  const rng = mulberry32(0x1ce + variant * 977);
  // per-vertex radial jitter, keyed on rounded coordinate so shared corners deform together
  const jitter = new Map();
  const jit = (x, y, z) => {
    const key = Math.round(x * 97) + ',' + Math.round(y * 97) + ',' + Math.round(z * 97);
    let v = jitter.get(key);
    if (v === undefined) { v = 0.68 + rng() * 0.64; jitter.set(key, v); }
    return v;
  };
  // squash into a shard-like slab
  const sx = 0.85 + rng() * 0.4, sy = 0.62 + rng() * 0.35, sz = 0.70 + rng() * 0.45;
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i], y = pos[i + 1], z = pos[i + 2];
    const j = jit(x, y, z);
    pos[i] = x * j * sx; pos[i + 1] = y * j * sy; pos[i + 2] = z * j * sz;
  }
  // recompute faceted normals
  const normals = new Float32Array(pos.length);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let f = 0; f < pos.length; f += 9) {
    a.set(pos[f], pos[f + 1], pos[f + 2]);
    b.set(pos[f + 3], pos[f + 4], pos[f + 5]);
    c.set(pos[f + 6], pos[f + 7], pos[f + 8]);
    b.sub(a); c.sub(a); b.cross(c).normalize();
    for (let k = 0; k < 3; k++) { normals[f + k * 3] = b.x; normals[f + k * 3 + 1] = b.y; normals[f + k * 3 + 2] = b.z; }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  // per-variant icy tint (linear)
  const tints = [
    LINEAR('#a4b0d6', 0.46),
    LINEAR('#c3b6d8', 0.43),
    LINEAR('#6e5c7c', 0.40),
    LINEAR('#b99a82', 0.40),
  ];
  const tint = tints[(variant + 1) % tints.length];
  const col = new Float32Array(pos.length);
  for (let i = 0; i < pos.length; i += 3) { col[i] = tint[0]; col[i + 1] = tint[1]; col[i + 2] = tint[2]; }
  out.setAttribute('aTint', new THREE.BufferAttribute(col, 3));
  src.dispose();
  geo.dispose();
  return out;
}

// ---------------------------------------------------------------------------
// Orbit lamp belt: local-circle data in the orbit plane (XZ), radius in R.
// ---------------------------------------------------------------------------
const ORBIT_R = 1.40;

// ===========================================================================
// createTitleScene
// ===========================================================================
export function createTitleScene(canvas) {
  const tStart = nowMs();
  const marks = {};
  if (!canvas || typeof canvas.getContext !== 'function') {
    throw new Error('createTitleScene: 需要一个 <canvas> 元素');
  }
  const prev = canvas.__zigaiTitleScene;
  if (prev && typeof prev.dispose === 'function') { try { prev.dispose(); } catch { /* ignore */ } }

  // ---- bookkeeping for dispose -------------------------------------------
  const gGeos = [], gMats = [], gTexs = [], gRTs = [];
  const trackGeo = (x) => { gGeos.push(x); return x; };
  const trackMat = (x) => { gMats.push(x); return x; };
  const trackTex = (x) => { gTexs.push(x); return x; };
  const trackRT = (x) => { gRTs.push(x); return x; };

  // ---- renderer ------------------------------------------------------------
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas, antialias: true, alpha: false, depth: true, stencil: false,
      powerPreference: 'high-performance', preserveDrawingBuffer: false,
    });
  } catch (err) {
    throw new Error('createTitleScene: WebGL 不可用 — ' + (err && err.message ? err.message : err));
  }
  renderer.autoClear = false;
  renderer.setClearColor(0x05030a, 1);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.04;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  marks.renderer = +(nowMs() - tStart).toFixed(1);

  // 软件光栅（SwiftShader / llvmpipe）下略降内部分辨率，避免持续掉帧；GPU 下 q=1。
  let isSoftwareGL = false;
  let glRendererName = '';
  try {
    const gl = renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    glRendererName = String(dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    isSoftwareGL = /swiftshader|llvmpipe|softpipe|software|basic render/i.test(glRendererName);
  } catch { /* ignore */ }
  const pxScale = isSoftwareGL ? 0.62 : 1;
  marks.gl = glRendererName.slice(0, 80);

  // ---- shared uniforms -----------------------------------------------------
  const uTime = { value: 0 };
  const uSunDir = { value: SUN_DIR };
  const uSunColor = { value: SUN_COLOR };
  const uMobile = { value: 0 };
  const uMotion = { value: 1 };
  const uStarPx = { value: 1 };
  const uPlanetPx = { value: 1 };
  const uRingCenter = { value: new THREE.Vector3() };
  const uRingNormal = { value: new THREE.Vector3(0, 1, 0) };

  // =========================================================================
  // Scene graph
  // =========================================================================
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 320);
  camera.position.set(0, 0, 6.3);

  const worldRoot = new THREE.Group();     // translated to planet centre
  scene.add(worldRoot);

  const planetSystem = new THREE.Group();  // axial tilt for equator + rings
  worldRoot.add(planetSystem);
  // 自转轴倾角：北极偏左上，环面向前下方打开
  const TILT_X = 0.30;
  const TILT_Z = 0.235;
  planetSystem.rotation.set(TILT_X, 0, TILT_Z);

  // =========================================================================
  // Bake targets: planet surface / aux + deep-space background
  // =========================================================================
  const hdrOK = !!(renderer.extensions && renderer.extensions.has && renderer.extensions.has('EXT_color_buffer_float'));
  const rtType = hdrOK ? THREE.HalfFloatType : THREE.UnsignedByteType;

  function createRT(w, h, opts = {}) {
    const rt = new THREE.WebGLRenderTarget(w, h, {
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
      wrapS: opts.repeatS ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping,
      wrapT: THREE.ClampToEdgeWrapping,
      format: THREE.RGBAFormat, type: opts.type || rtType,
      depthBuffer: false, stencilBuffer: false, generateMipmaps: false,
    });
    rt.texture.colorSpace = THREE.NoColorSpace;
    rt.texture.name = opts.name || 'rt';
    trackRT(rt);
    return rt;
  }

  const surfRT = createRT(SURF_W, SURF_H, { name: 'zigai-surf' });
  const auxRT = createRT(SURF_W, SURF_H, { repeatS: true, type: THREE.UnsignedByteType, name: 'zigai-aux' });
  const bgRT = createRT(512, 320, { name: 'zigai-bg' });
  // 行星贴图开 mipmap：半球边缘经度压缩处不闪烁（烘焙后 three 会自动生成 mip）。
  for (const rt of [surfRT, auxRT]) {
    rt.texture.generateMipmaps = true;
    rt.texture.minFilter = THREE.LinearMipmapLinearFilter;
  }

  // fullscreen ortographic bake rig
  const bakeCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const bakeScene = new THREE.Scene();
  const bakeQuadGeo = trackGeo(new THREE.PlaneGeometry(2, 2));
  const bakeQuad = new THREE.Mesh(bakeQuadGeo, trackMat(new THREE.MeshBasicMaterial()));
  bakeQuad.frustumCulled = false;
  bakeScene.add(bakeQuad);

  function runBake(rt, material, uniforms) {
    material.uniforms = uniforms;
    bakeQuad.material = material;
    renderer.setRenderTarget(rt);
    renderer.render(bakeScene, bakeCam);
    renderer.setRenderTarget(null);
  }

  // ---- planet surface bake ------------------------------------------------
  {
    const mat = new THREE.ShaderMaterial({
      uniforms: {}, vertexShader: PLANET_BAKE_VERT, fragmentShader: SURF_BAKE_FRAG,
      depthTest: false, depthWrite: false, toneMapped: false,
    });
    runBake(surfRT, mat, {});
    mat.dispose();
  }
  {
    const mat = new THREE.ShaderMaterial({
      uniforms: {}, vertexShader: PLANET_BAKE_VERT, fragmentShader: AUX_BAKE_FRAG,
      depthTest: false, depthWrite: false, toneMapped: false,
    });
    runBake(auxRT, mat, {});
    mat.dispose();
  }
  marks.bakes = +(nowMs() - tStart).toFixed(1);

  // =========================================================================
  // Planet
  // =========================================================================
  const planetGeo = trackGeo(new THREE.SphereGeometry(1, 160, 96));
  const planetMat = trackMat(new THREE.ShaderMaterial({
    uniforms: {
      tSurf: { value: surfRT.texture },
      tAux: { value: auxRT.texture },
      uSunDir, uSunColor, uTime, uMobile,
      uBump: { value: 26.0 },
      uCloudDrift: { value: 0.0023 },
      uTexel: { value: new THREE.Vector2(1 / SURF_W, 1 / SURF_H) },
      uRingCenter, uRingNormal,
      uRingShadow: { value: 1.0 },
    },
    vertexShader: PLANET_VERT,
    fragmentShader: PLANET_FRAG,
  }));
  const planetMesh = new THREE.Mesh(planetGeo, planetMat);
  planetMesh.frustumCulled = false;
  planetSystem.add(planetMesh);

  // ---- atmosphere: fresnel shell ------------------------------------------
  const atmoGeo = trackGeo(new THREE.SphereGeometry(1.048, 96, 64));
  const atmoMat = trackMat(new THREE.ShaderMaterial({
    uniforms: { uSunDir, uOpacity: { value: 1.0 } },
    vertexShader: ATMO_VERT, fragmentShader: ATMO_FRAG,
    transparent: true, depthWrite: false, depthTest: true,
    blending: THREE.AdditiveBlending, side: THREE.FrontSide,
  }));
  const atmoMesh = new THREE.Mesh(atmoGeo, atmoMat);
  atmoMesh.renderOrder = 6;
  atmoMesh.frustumCulled = false;
  planetSystem.add(atmoMesh);

  // ---- halo billboard behind the planet (screen-facing) --------------------
  const haloGeo = trackGeo(new THREE.PlaneGeometry(4.6, 4.6));
  const haloMat = trackMat(new THREE.ShaderMaterial({
    uniforms: { uSunDir, uOpacity: { value: 1.0 } },
    vertexShader: HALO_VERT, fragmentShader: HALO_FRAG,
    transparent: true, depthWrite: false, depthTest: true,
    blending: THREE.AdditiveBlending,
  }));
  const haloMesh = new THREE.Mesh(haloGeo, haloMat);
  haloMesh.position.set(0, 0, -0.9);
  haloMesh.renderOrder = 4;
  haloMesh.frustumCulled = false;
  worldRoot.add(haloMesh);

  // =========================================================================
  // Dust ring + ring dust particles
  // =========================================================================
  const ringGeo = trackGeo(new THREE.RingGeometry(1.14, 1.95, 256, 8));
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = trackMat(new THREE.ShaderMaterial({
    uniforms: {
      uSunDir, uPlanetCenter: uRingCenter, uOpacity: { value: 1.0 }, uMobile,
    },
    vertexShader: RING_VERT, fragmentShader: RING_FRAG,
    transparent: true, depthWrite: false, depthTest: true,
    side: THREE.DoubleSide, blending: THREE.NormalBlending,
  }));
  const ringMesh = new THREE.Mesh(ringGeo, ringMat);
  ringMesh.renderOrder = 8;
  ringMesh.frustumCulled = false;
  planetSystem.add(ringMesh);

  // ring dust: sample radius from the ring density profile (rejection)
  const RING_DUST_N = 1100;
  const ringDustGeo = trackGeo(new THREE.BufferGeometry());
  {
    const rng = mulberry32(0x91a7);
    const pos = new Float32Array(RING_DUST_N * 3);
    const colr = new Float32Array(RING_DUST_N * 3);
    const size = new Float32Array(RING_DUST_N);
    const phase = new Float32Array(RING_DUST_N);
    const big = new Float32Array(RING_DUST_N);
    const drift = new Float32Array(RING_DUST_N);
    const density = (r) =>
      (smoothstep(1.155, 1.195, r) * (1 - smoothstep(1.27, 1.335, r)) * 0.40 +
        smoothstep(1.33, 1.385, r) * (1 - smoothstep(1.50, 1.595, r)) * 0.95 +
        smoothstep(1.585, 1.635, r) * (1 - smoothstep(1.70, 1.79, r)) * 0.42 +
        (1 - smoothstep(1.74, 1.93, r)) * 0.12);
    let i = 0, guard = 0;
    while (i < RING_DUST_N && guard++ < 40000) {
      const r = 1.14 + rng() * 0.80;
      if (rng() > density(r) * 1.0) continue;
      const a = rng() * TAU;
      pos[i * 3] = Math.cos(a) * r;
      pos[i * 3 + 1] = (rng() - 0.5) * 0.014;
      pos[i * 3 + 2] = Math.sin(a) * r;
      const warmSel = rng();
      const c = warmSel < 0.55 ? LINEAR('#d9c8e8', 0.9 + rng() * 0.6) : warmSel < 0.82 ? LINEAR('#e6c7a4', 0.85 + rng() * 0.5) : LINEAR('#a998d0', 0.8 + rng() * 0.5);
      colr[i * 3] = c[0]; colr[i * 3 + 1] = c[1]; colr[i * 3 + 2] = c[2];
      const q = rng();
      size[i] = q < 0.72 ? 1.5 + rng() * 1.4 : q < 0.95 ? 2.8 + rng() * 1.6 : 4.4 + rng() * 2.3;
      phase[i] = rng();
      big[i] = 0;
      drift[i] = 0;
      i++;
    }
    ringDustGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    ringDustGeo.setAttribute('aColor', new THREE.BufferAttribute(colr, 3));
    ringDustGeo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    ringDustGeo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
    ringDustGeo.setAttribute('aBig', new THREE.BufferAttribute(big, 1));
    ringDustGeo.setAttribute('aDrift', new THREE.BufferAttribute(drift, 1));
  }
  const pointUniformsBase = () => ({ uTime, uMotion, uPx: { value: 1 }, uDrift: { value: 0 }, uOpacity: { value: 1 }, uSoft: { value: 0 } });
  const ringDustMat = trackMat(new THREE.ShaderMaterial({
    uniforms: { ...pointUniformsBase(), uPx: uPlanetPx, uOpacity: { value: 0.95 } },
    vertexShader: POINT_VERT, fragmentShader: POINT_FRAG,
    transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending,
  }));
  const ringDust = new THREE.Points(ringDustGeo, ringDustMat);
  ringDust.renderOrder = 9;
  ringDust.frustumCulled = false;
  planetSystem.add(ringDust);

  // =========================================================================
  // Moon (弦月)
  // =========================================================================
  const moonGeo = trackGeo(new THREE.SphereGeometry(1, 64, 48));
  const moonMat = trackMat(new THREE.ShaderMaterial({
    uniforms: { uSunDir: { value: MOON_SUN_DIR }, uMoonDim: { value: 1.0 } },
    vertexShader: MOON_VERT, fragmentShader: MOON_FRAG,
  }));
  const moonMesh = new THREE.Mesh(moonGeo, moonMat);
  moonMesh.frustumCulled = false;
  moonMesh.renderOrder = 5;
  worldRoot.add(moonMesh);

  // =========================================================================
  // Afterverge shards
  // =========================================================================
  const shardVariants = [makeShardGeometry(0), makeShardGeometry(1), makeShardGeometry(2)];
  for (const g of shardVariants) trackGeo(g);
  const shardMat = trackMat(new THREE.ShaderMaterial({
    uniforms: { uSunDir, uSunColor, uOpacity: { value: 1.0 } },
    vertexShader: SHARD_VERT, fragmentShader: SHARD_FRAG,
  }));
  // build desktop + mobile meshes; toggle visibility on layout switch
  const shardSets = [];
  function buildShardSet(list) {
    const rng = mulberry32(0x53a2);
    const meshes = [];
    for (const [fx, fy, z, s, v, tint] of list) {
      const m = new THREE.Mesh(shardVariants[v % 3], shardMat);
      m.frustumCulled = false;
      m.rotation.set((rng() - 0.5) * 2.4, rng() * TAU, (rng() - 0.5) * 2.4);
      m.userData = { fx, fy, z, s };
      m.renderOrder = 2;
      worldRoot.add(m);
      meshes.push(m);
    }
    return meshes;
  }
  shardSets.push(buildShardSet(SHARDS_D));
  shardSets.push(buildShardSet(SHARDS_M));

  // =========================================================================
  // Starfield + milky dust + hero stars (one Points draw)
  // =========================================================================
  const star = { count: 0, info: [] };
  {
    const rng = mulberry32(0x5ea1);
    const nStars = 1750;
    for (let i = 0; i < nStars; i++) {
      const fx = rng(), fy = rng(), z = -28 - rng() * 64;
      const q = rng();
      const sz = q < 0.68 ? 1.2 + rng() * 0.8 : q < 0.95 ? 1.9 + rng() * 1.0 : 2.6 + rng() * 1.1;
      const r = rng();
      let c;
      if (r < 0.58) c = LINEAR('#dfe6ff', 1.5 + rng() * 1.4);
      else if (r < 0.78) c = LINEAR('#f6e7d0', 1.4 + rng() * 1.2);
      else if (r < 0.89) c = LINEAR('#f2cfe4', 1.2 + rng() * 1.0);
      else if (r < 0.96) c = LINEAR('#b6f0e8', 1.2 + rng() * 0.9);
      else c = LINEAR('#fff6e6', 1.9 + rng() * 1.5);
      star.info.push({ fx, fy, z, sz, c, ph: rng(), big: 0 });
    }
    // milky-way dust band
    const nBand = 760;
    for (let i = 0; i < nBand; i++) {
      const fx = rng();
      const center = 0.71 - 0.55 * fx + 0.09 * Math.sin(fx * 3.1 + 0.6);
      const fy = center + gauss(rng) * (0.062 + 0.022 * Math.sin(fx * 2.3 + 0.4));
      const z = -72 + rng() * 36;
      const sz = 1.0 + rng() * 1.15;
      const palette = [['#c8c6ee', 1.05], ['#a8b9e4', 0.95], ['#e0c6d8', 0.95], ['#d9d6f5', 1.15]];
      const pk = palette[(rng() * palette.length) | 0];
      const c = LINEAR(pk[0], pk[1] * (0.55 + rng() * 0.65));
      star.info.push({ fx, fy, z, sz, c, ph: rng(), big: 0 });
    }
    // hero stars (screen anchored, lerped desktop↔mobile)
    for (const h of HERO_STARS) star.info.push({ hero: h, fx: h.d[0], fy: h.d[1], z: -26 - rng() * 10, sz: 1, c: [0, 0, 0], ph: rng(), big: 1 });
    star.count = star.info.length;
  }
  const starGeo = trackGeo(new THREE.BufferGeometry());
  {
    const n = star.count;
    starGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    starGeo.setAttribute('aColor', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    starGeo.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(n), 1));
    starGeo.setAttribute('aPhase', new THREE.BufferAttribute(new Float32Array(n), 1));
    starGeo.setAttribute('aBig', new THREE.BufferAttribute(new Float32Array(n), 1));
    starGeo.setAttribute('aDrift', new THREE.BufferAttribute(new Float32Array(n), 1));
    for (let i = 0; i < n; i++) {
      const info = star.info[i];
      if (info.hero) continue;
      starGeo.attributes.aColor.setXYZ(i, info.c[0], info.c[1], info.c[2]);
      starGeo.attributes.aSize.setX(i, info.sz);
      starGeo.attributes.aPhase.setX(i, info.ph);
      starGeo.attributes.aBig.setX(i, info.big);
    }
  }
  const starMat = trackMat(new THREE.ShaderMaterial({
    uniforms: { ...pointUniformsBase(), uPx: uStarPx, uOpacity: { value: 1.0 } },
    vertexShader: POINT_VERT, fragmentShader: POINT_FRAG,
    transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending,
  }));
  const starPoints = new THREE.Points(starGeo, starMat);
  starPoints.renderOrder = 1;
  starPoints.frustumCulled = false;
  scene.add(starPoints);

  // =========================================================================
  // Belt dust (余垓带尘带)
  // =========================================================================
  const BELT_N = 860;
  const beltInfo = [];
  {
    const rng = mulberry32(0xbe17);
    for (let i = 0; i < BELT_N; i++) {
      const fx = rng();
      const off = gauss(rng);
      const z = -1.4 - rng() * 5.2;
      const q = rng();
      const sz = q < 0.7 ? 1.0 + rng() * 0.9 : q < 0.94 ? 1.9 + rng() * 1.1 : 3.0 + rng() * 1.6;
      let c;
      if (q < 0.5) c = LINEAR('#c6d4f4', 0.7 + rng() * 0.9);
      else if (q < 0.78) c = LINEAR('#ddcceb', 0.7 + rng() * 0.8);
      else if (q < 0.92) c = LINEAR('#e8d5bd', 0.65 + rng() * 0.7);
      else c = LINEAR('#a6eee4', 0.7 + rng() * 0.7);
      beltInfo.push({ fx, off, z, sz, c, ph: rng() });
    }
  }
  const beltGeo = trackGeo(new THREE.BufferGeometry());
  {
    const n = BELT_N;
    beltGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    beltGeo.setAttribute('aColor', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    beltGeo.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(n), 1));
    beltGeo.setAttribute('aPhase', new THREE.BufferAttribute(new Float32Array(n), 1));
    beltGeo.setAttribute('aBig', new THREE.BufferAttribute(new Float32Array(n), 1));
    beltGeo.setAttribute('aDrift', new THREE.BufferAttribute(new Float32Array(n), 1));
    for (let i = 0; i < n; i++) {
      const b = beltInfo[i];
      beltGeo.attributes.aColor.setXYZ(i, b.c[0], b.c[1], b.c[2]);
      beltGeo.attributes.aPhase.setX(i, b.ph);
    }
  }
  const beltMat = trackMat(new THREE.ShaderMaterial({
    uniforms: { ...pointUniformsBase(), uPx: uStarPx, uOpacity: { value: 0.9 } },
    vertexShader: POINT_VERT, fragmentShader: POINT_FRAG,
    transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending,
  }));
  const beltPoints = new THREE.Points(beltGeo, beltMat);
  beltPoints.renderOrder = 2;
  beltPoints.frustumCulled = false;
  scene.add(beltPoints);

  // =========================================================================
  // Orbit lamp belt (轨道灯带) — points + dashed line, rotating slowly
  // =========================================================================
  const orbitTilt = new THREE.Group();
  orbitTilt.rotation.set(0.58, 0, 0.33);
  worldRoot.add(orbitTilt);
  const orbitSpin = new THREE.Group();
  orbitTilt.add(orbitSpin);

  const ORBIT_N = 210;
  {
    const rng = mulberry32(0x0b17);
    const n = ORBIT_N;
    const geo = trackGeo(new THREE.BufferGeometry());
    const pos = new Float32Array(n * 3);
    const colr = new Float32Array(n * 3);
    const size = new Float32Array(n);
    const phase = new Float32Array(n);
    const big = new Float32Array(n);
    const drift = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      const r = ORBIT_R + 0.012 * Math.sin(a * 5.0 + 0.7) + 0.006 * Math.sin(a * 11.0);
      pos[i * 3] = Math.cos(a) * r;
      pos[i * 3 + 1] = 0.008 * Math.sin(a * 3.0 + 1.2);
      pos[i * 3 + 2] = Math.sin(a) * r;
      // dash pattern: 8 on / 5 off
      const on = i % 13 < 8;
      const isBeacon = i % 37 === 0;
      const cyan = rng() < 0.24;
      let c;
      if (cyan) c = LINEAR('#8ff8e7', 1.5 + rng() * 1.2);
      else c = LINEAR('#ffd98f', 1.55 + rng() * 1.4);
      colr[i * 3] = c[0]; colr[i * 3 + 1] = c[1]; colr[i * 3 + 2] = c[2];
      size[i] = isBeacon ? 4.6 + rng() * 1.6 : on ? 1.7 + rng() * 1.5 : 1.1 + rng() * 0.7;
      if (!on) { colr[i * 3] *= 0.45; colr[i * 3 + 1] *= 0.45; colr[i * 3 + 2] *= 0.45; }
      phase[i] = rng();
      big[i] = isBeacon ? 1 : 0;
      drift[i] = 0;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(colr, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
    geo.setAttribute('aBig', new THREE.BufferAttribute(big, 1));
    geo.setAttribute('aDrift', new THREE.BufferAttribute(drift, 1));
    const mat = trackMat(new THREE.ShaderMaterial({
      uniforms: { ...pointUniformsBase(), uPx: uPlanetPx, uOpacity: { value: 0.95 } },
      vertexShader: POINT_VERT, fragmentShader: POINT_FRAG,
      transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending,
    }));
    const pts = new THREE.Points(geo, mat);
    pts.renderOrder = 12;
    pts.frustumCulled = false;
    orbitSpin.add(pts);

    // dashed line: 1px line segments, soft additive
    const lpos = [], lcol = [], lalpha = [];
    const segN = 260;
    for (let i = 0; i < segN; i++) {
      if (i % 13 >= 9) continue;
      const a0 = (i / segN) * TAU, a1 = ((i + 1) / segN) * TAU;
      const r0 = ORBIT_R + 0.012 * Math.sin(a0 * 5.0 + 0.7), r1 = ORBIT_R + 0.012 * Math.sin(a1 * 5.0 + 0.7);
      lpos.push(Math.cos(a0) * r0, 0, Math.sin(a0) * r0, Math.cos(a1) * r1, 0, Math.sin(a1) * r1);
      const aa = 0.22 + 0.22 * Math.sin(i * 0.7);
      lalpha.push(Math.max(0.06, aa), Math.max(0.06, aa));
      lcol.push(0.72, 0.52, 0.34, 0.72, 0.52, 0.34);
    }
    const lgeo = trackGeo(new THREE.BufferGeometry());
    lgeo.setAttribute('position', new THREE.Float32BufferAttribute(lpos, 3));
    lgeo.setAttribute('aCol', new THREE.Float32BufferAttribute(lcol, 3));
    lgeo.setAttribute('aAlpha', new THREE.Float32BufferAttribute(lalpha, 1));
    const lmat = trackMat(new THREE.ShaderMaterial({
      uniforms: { uOpacity: { value: 0.8 } },
      vertexShader: ORBIT_LINE_VERT, fragmentShader: ORBIT_LINE_FRAG,
      transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending,
    }));
    const line = new THREE.LineSegments(lgeo, lmat);
    line.renderOrder = 11;
    line.frustumCulled = false;
    orbitSpin.add(line);
  }

  // =========================================================================
  // Station silhouette (plane with canvas texture)
  // =========================================================================
  const stationTex = makeStationTexture();
  if (stationTex) trackTex(stationTex);
  const stationGeo = trackGeo(new THREE.PlaneGeometry(1, 1));
  const stationMat = trackMat(new THREE.ShaderMaterial({
    uniforms: { tMap: { value: stationTex }, uOpacity: { value: 1.0 } },
    vertexShader: STATION_VERT, fragmentShader: STATION_FRAG,
    transparent: true, depthWrite: false, depthTest: true, toneMapped: false,
    blending: THREE.NormalBlending, side: THREE.DoubleSide,
  }));
  const stationMesh = new THREE.Mesh(stationGeo, stationMat);
  stationMesh.renderOrder = 14;
  stationMesh.frustumCulled = false;
  worldRoot.add(stationMesh);

  // =========================================================================
  // Foreground bokeh dust
  // =========================================================================
  const bokehGeo = trackGeo(new THREE.BufferGeometry());
  {
    const n = BOKEH.length;
    const pos = new Float32Array(n * 3);
    const colr = new Float32Array(n * 3);
    const size = new Float32Array(n);
    const phase = new Float32Array(n);
    const big = new Float32Array(n);
    const drift = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const [fx, fy, z, sz, ci, dr] = BOKEH[i];
      const c = ci === 0 ? LINEAR('#ffd8a4', 0.55) : ci === 1 ? LINEAR('#8fe9de', 0.5) : LINEAR('#c0a6ff', 0.5);
      colr[i * 3] = c[0]; colr[i * 3 + 1] = c[1]; colr[i * 3 + 2] = c[2];
      size[i] = sz; phase[i] = (i * 0.618) % 1; big[i] = 0; drift[i] = dr;
      pos[i * 3] = 0; pos[i * 3 + 1] = 0; pos[i * 3 + 2] = z;
    }
    bokehGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    bokehGeo.setAttribute('aColor', new THREE.BufferAttribute(colr, 3));
    bokehGeo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    bokehGeo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
    bokehGeo.setAttribute('aBig', new THREE.BufferAttribute(big, 1));
    bokehGeo.setAttribute('aDrift', new THREE.BufferAttribute(drift, 1));
  }
  const bokehMat = trackMat(new THREE.ShaderMaterial({
    uniforms: { ...pointUniformsBase(), uPx: uStarPx, uDrift: { value: 1 }, uOpacity: { value: 0.85 }, uSoft: { value: 1 } },
    vertexShader: POINT_VERT, fragmentShader: POINT_FRAG,
    transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending,
  }));
  const bokehPoints = new THREE.Points(bokehGeo, bokehMat);
  bokehPoints.renderOrder = 30;
  bokehPoints.frustumCulled = false;
  scene.add(bokehPoints);

  // =========================================================================
  // Overlay: vignette, title-side scrim, film grain (screen-space quad)
  // =========================================================================
  const overlayGeo = trackGeo(new THREE.PlaneGeometry(2, 2));
  const overlayMat = trackMat(new THREE.ShaderMaterial({
    uniforms: { uMobile, uTime },
    vertexShader: FULLSCREEN_VERT, fragmentShader: OVERLAY_FRAG,
    transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
    blending: THREE.NormalBlending,
  }));
  const overlayMesh = new THREE.Mesh(overlayGeo, overlayMat);
  overlayMesh.frustumCulled = false;
  overlayMesh.renderOrder = 999;
  scene.add(overlayMesh);

  // =========================================================================
  // Background scenes: bake (procedural) + show (sample RT)
  // =========================================================================
  const bgCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const bgBakeScene = new THREE.Scene();
  const bgBakeMat = trackMat(new THREE.ShaderMaterial({
    uniforms: {
      uAspect: { value: 1.6 },
      uPlanetUv: { value: new THREE.Vector2(0.714, 0.528) },
      uPlanetR: { value: 0.295 },
      uMobile: { value: 0 },
    },
    vertexShader: FULLSCREEN_VERT, fragmentShader: BG_BAKE_FRAG,
    depthTest: false, depthWrite: false, toneMapped: false,
  }));
  const bgBakeQuad = new THREE.Mesh(bakeQuadGeo, bgBakeMat);
  bgBakeQuad.frustumCulled = false;
  bgBakeScene.add(bgBakeQuad);

  const bgShowScene = new THREE.Scene();
  const bgShowMat = trackMat(new THREE.ShaderMaterial({
    uniforms: { tBg: { value: bgRT.texture }, uTime },
    vertexShader: FULLSCREEN_VERT, fragmentShader: BG_SHOW_FRAG,
    depthTest: false, depthWrite: false,
  }));
  const bgShowQuad = new THREE.Mesh(bakeQuadGeo, bgShowMat);
  bgShowQuad.frustumCulled = false;
  bgShowScene.add(bgShowQuad);

  // =========================================================================
  // State + layout
  // =========================================================================
  const state = {
    w: 0, h: 0, dpr: 1, d: 6.3, t: 1, layout: null,
    time: 0, running: false, paused: false, enabled: true,
    raf: 0, last: 0,
    // 标题星球自转：按住行星横向拖动 → spin 跟手；松手后 spinInertia 带惯性衰减。
    spin: SPIN_BASE, spinInertia: 0, hoverPlanet: false,
    parX: 0, parY: 0, parTX: 0, parTY: 0,
    drag: null,
    reduced: false,
    firstFrameMs: 0,
    bgKey: '',
    frames: 0,
  };
  let disposed = false;

  function nowMs() { return typeof performance !== 'undefined' ? performance.now() : Date.now(); }

  // ---- helpers -------------------------------------------------------------
  function screenToWorld(fx, fy, z, out) {
    const depth = state.d - z;
    const halfH = depth * TAN_HALF_FOV;
    const halfW = halfH * (state.w / state.h);
    const v = out || new THREE.Vector3();
    v.set((fx - 0.5) * 2 * halfW, (0.5 - fy) * 2 * halfH, z);
    return v;
  }
  function pxWorld(z, px) {
    return (2 * (state.d - z) * TAN_HALF_FOV / state.h) * px;
  }
  // worldRoot 的子节点：屏幕锚点减去 worldRoot 的平移（世界原点=行星中心）
  function screenToLocal(fx, fy, z, out) {
    screenToWorld(fx, fy, z, out);
    out.x -= worldRoot.position.x;
    out.y -= worldRoot.position.y;
    return out;
  }
  const _v3 = new THREE.Vector3();
  const _q = new THREE.Quaternion();

  // lerp anchor helper
  function mixPair(d, m, t) { return lerp(m, d, t); }

  // ---- layout --------------------------------------------------------------
  // 宽屏：行星中心 (71.4%, 47.2%)，半径 = min(29.5%h, 34%w) → 左缘 ~53% 起
  // 竖屏：行星沉到下半屏，中心 (60%, 71.5%)，半径 = min(45.5%w, 31.5%h)
  function computeLayout(w, h) {
    const aspect = w / h;
    const t = smoothstep(0.90, 1.28, aspect);
    // 窄横屏（900–1150 宽、标题仍占左栏）：把行星再往右推一点、略缩，避免压住导语。
    const compact = smoothstep(1.56, 1.22, aspect) * t;
    const cxD = 0.714 * w, cyD = 0.472 * h, rD = Math.min(0.295 * h, 0.34 * w);
    const cxM = 0.615 * w, cyM = 0.755 * h, rM = Math.min(0.430 * w, 0.300 * h);
    return {
      w, h, aspect, t, mobile: t < 0.5,
      cx: lerp(cxM, cxD, t) + compact * 0.085 * w,
      cy: lerp(cyM, cyD, t) + compact * 0.018 * h,
      r: lerp(rM, rD, t) * (1 - 0.10 * compact),
    };
  }

  // ---- stars / belt / bokeh attr filling ----------------------------------
  function applyAnchors(L) {
    const w = state.w, h = state.h, t = L.t, dpr = state.dpr;

    // stars + band + hero
    {
      const n = star.count;
      const pos = starGeo.attributes.position;
      for (let i = 0; i < n; i++) {
        const info = star.info[i];
        let fx = info.fx, fy = info.fy, z = info.z;
        if (info.hero) {
          const hd = info.hero.d, hm = info.hero.m;
          fx = mixPair(hd[0], hm[0], t);
          fy = mixPair(hd[1], hm[1], t);
        }
        screenToWorld(fx, fy, z, _v3);
        pos.setXYZ(i, _v3.x, _v3.y, _v3.z);
        if (info.hero) {
          const hd = info.hero.d, hm = info.hero.m;
          const size = mixPair(hd[2], hm[2], t) * 1.14;
          const warm = mixPair(hd[3], hm[3], t);
          const cc = warm > 0.5 ? LINEAR('#ffe2b4', 1.65) : LINEAR('#d6e3ff', 1.65);
          starGeo.attributes.aColor.setXYZ(i, cc[0], cc[1], cc[2]);
          starGeo.attributes.aSize.setX(i, size);
          starGeo.attributes.aBig.setX(i, 1);
        }
      }
      pos.needsUpdate = true;
      starGeo.attributes.aColor.needsUpdate = true;
      starGeo.attributes.aSize.needsUpdate = true;
      starGeo.attributes.aBig.needsUpdate = true;
    }

    // belt dust
    {
      const pos = beltGeo.attributes.position;
      const siz = beltGeo.attributes.aSize;
      const n = BELT_N;
      const visN = Math.round(lerp(520, 860, t));
      const dband = (x) => 0.19 - 0.417 * x + 0.477 * x * x;
      const mband = (x) => 0.50 - 0.16 * x + 0.10 * x * x;
      for (let i = 0; i < n; i++) {
        const b = beltInfo[i];
        if (i >= visN) { siz.setX(i, 0); pos.setXYZ(i, 0, 0, -90); continue; }
        const cy = mixPair(dband(b.fx), mband(b.fx), t);
        const width = lerp(0.020 + 0.014 * b.fx, 0.026 + 0.020 * b.fx, t);
        const fy = cy + b.off * width;
        screenToWorld(b.fx, fy, b.z, _v3);
        pos.setXYZ(i, _v3.x, _v3.y, _v3.z);
        siz.setX(i, b.sz * lerp(0.82, 1.0, t));
      }
      pos.needsUpdate = true; siz.needsUpdate = true;
    }

    // bokeh
    {
      const pos = bokehGeo.attributes.position;
      for (let i = 0; i < BOKEH.length; i++) {
        const b = BOKEH[i];
        screenToWorld(b[0], b[1], b[2], _v3);
        pos.setXYZ(i, _v3.x, _v3.y, _v3.z);
      }
      pos.needsUpdate = true;
    }

    // shards: show one set
    const useMobile = t < 0.5;
    shardSets.forEach((set, si) => {
      const active = (si === 1) === useMobile;
      for (const m of set) {
        m.visible = active;
        if (!active) continue;
        const { fx, fy, z, s } = m.userData;
        screenToLocal(fx, fy, z, _v3);
        m.position.copy(_v3);
        m.scale.setScalar(pxWorld(z, s) * 1.02);
      }
    });

    // moon (lerped anchor)
    {
      const fx = lerp(0.885, 0.868, t);
      const fy = lerp(0.405, 0.128, t);
      screenToLocal(fx, fy, 0.45, _v3);
      moonMesh.position.copy(_v3);
      moonMesh.scale.setScalar(pxWorld(0.45, L.r * 0.118));
      moonMat.uniforms.uMoonDim.value = lerp(0.86, 1.0, t);
    }

    // station (screen anchored)
    {
      const fx = lerp(0.845, 0.585, t);
      const fy = lerp(0.600, 0.757, t);
      const z = 0.32;
      screenToLocal(fx, fy, z, _v3);
      stationMesh.position.copy(_v3);
      const wpx = L.r * lerp(0.34, 0.365, t);
      const hpx = wpx * (256 / 512);
      stationMesh.scale.set(pxWorld(z, wpx), pxWorld(z, hpx), 1);
      stationMat.uniforms.uOpacity.value = lerp(0.82, 1.0, t);
    }

    // point-size scales
    uStarPx.value = dpr * clamp(h / 900, 0.72, 1.35);
    uPlanetPx.value = dpr * (L.r / 265.5);
    beltMat.uniforms.uOpacity.value = lerp(0.6, 0.95, t);
    ringDustMat.uniforms.uOpacity.value = lerp(0.78, 0.95, t);
    bokehMat.uniforms.uOpacity.value = lerp(0.55, 0.85, t);
    moonMat.uniforms.uMoonDim.value = lerp(0.85, 1.0, t);
    ringMat.uniforms.uOpacity.value = lerp(0.68, 1.0, t);
    orbitTilt.scale.setScalar(lerp(0.86, 1.0, t));
  }

  // ---- background bake -----------------------------------------------------
  function bakeBackground(L) {
    const w = state.w, h = state.h;
    const s = Math.min(1, 880 / Math.max(w, h));
    const bw = Math.max(240, Math.round(w * s));
    const bh = Math.max(240, Math.round(h * s));
    if (bgRT.width !== bw || bgRT.height !== bh) bgRT.setSize(bw, bh);
    bgBakeMat.uniforms.uAspect.value = w / h;
    bgBakeMat.uniforms.uPlanetUv.value.set(L.cx / w, 1 - L.cy / h);
    bgBakeMat.uniforms.uPlanetR.value = L.r / h;
    bgBakeMat.uniforms.uMobile.value = 1 - L.t;
    bakeQuad.material = bgBakeMat;
    renderer.setRenderTarget(bgRT);
    renderer.render(bgBakeScene, bgCam);
    renderer.setRenderTarget(null);
    state.bgKey = w + 'x' + h;
  }

  // ---- camera --------------------------------------------------------------
  function updateCamera(dt) {
    const d = state.d;
    const t = state.time;
    const ms = state.reduced ? 0.25 : 1;
    const par = state.parX, parY = state.parY;
    const autoX = Math.sin(t * 0.047 + 0.6) * 0.018 * ms;
    const autoY = Math.sin(t * 0.039 + 2.1) * 0.012 * ms;
    camera.position.set(par * 0.38 + autoX, -parY * 0.22 + autoY, d * (1 + 0.004 * Math.sin(t * 0.041) * ms));
    camera.lookAt(par * 0.085, -parY * 0.055, 0);
    camera.updateMatrixWorld();
  }

  // ---- resize --------------------------------------------------------------
  let bgScheduled = 0;
  let ro = null;

  function applyLayout() {
    const w = state.w, h = state.h;
    const L = computeLayout(w, h);
    state.layout = L;
    state.t = L.t;
    state.d = h / (2 * L.r * TAN_HALF_FOV);

    camera.aspect = w / h;
    camera.fov = FOV;
    camera.near = 0.1;
    camera.far = 320;
    camera.updateProjectionMatrix();

    worldRoot.position.set((L.cx - w / 2) / L.r, (h / 2 - L.cy) / L.r, 0);
    worldRoot.updateMatrixWorld(true);

    uMobile.value = 1 - L.t;
    uSunDir.value.copy(SUN_DIR);

    applyAnchors(L);
    updateRingUniforms();
    updateCamera(0);
    bakeBackground(L);
  }

  function resize() {
    if (disposed) return;
    const cw = canvas.clientWidth || window.innerWidth || 1440;
    const ch = canvas.clientHeight || window.innerHeight || 900;
    const w = Math.max(280, Math.round(cw));
    const h = Math.max(280, Math.round(ch));
    const dpr = Math.min(window.devicePixelRatio || 1, 2) * pxScale;
    if (state.w === w && state.h === h && state.dpr === dpr && state.layout) return;
    state.w = w; state.h = h; state.dpr = dpr;
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    applyLayout();
    if (!state.running) renderFrame();
  }

  function requestResize() {
    if (disposed) return;
    if (bgScheduled) return;
    bgScheduled = requestAnimationFrame(() => {
      bgScheduled = 0;
      if (disposed) return;
      resize();
      if (!state.running) renderFrame();
    });
  }

  // ---- ring shadow uniforms (ring plane in world space) -------------------
  function updateRingUniforms() {
    uRingCenter.value.copy(worldRoot.position);
    planetSystem.getWorldQuaternion(_q);
    uRingNormal.value.set(0, 1, 0).applyQuaternion(_q).normalize();
  }

  // =========================================================================
  // Interaction: grab the planet disc → spin it around its tilted axis
  // 参考 xirang 的标题星球：按住盘面左右拖动，让地表与云层跟手旋转；松手带惯性，
  // 轻点轻推；不转动整个行星系（尘埃环 / 弦月 / 空间站 / 相机视差保持稳定）。
  // =========================================================================
  const canvasEl = canvas;
  // 页面 CSS 若已设置 touch-action（如 none）则尊重之；否则补一个 none 让触摸拖动可用。
  let touchedTouchAction = false;
  let prevTouchAction = '';
  try {
    if (canvasEl.style) {
      const ta = window.getComputedStyle ? window.getComputedStyle(canvasEl).touchAction : '';
      if (!ta || ta === 'auto') {
        prevTouchAction = canvasEl.style.touchAction;
        canvasEl.style.touchAction = 'none';
        touchedTouchAction = true;
      }
    }
  } catch { /* ignore */ }

  // 抓取判定：只在行星圆盘（+ 一点手指余量）内开始拖动；拖动一块空白不再误转星球。
  function planetHit(clientX, clientY) {
    const L = state.layout;
    if (!L) return false;
    let left = 0, top = 0;
    try { const r = canvasEl.getBoundingClientRect(); left = r.left; top = r.top; } catch { /* ignore */ }
    const dx = clientX - left - L.cx, dy = clientY - top - L.cy;
    const rad = L.r + Math.max(14, L.r * 0.045);
    return dx * dx + dy * dy <= rad * rad;
  }

  // 悬停光标只出现在盘面内：grab → dragging 由 CSS 的 title-canvas--* 类驱动。
  function setHoverClass(over) {
    state.hoverPlanet = !!over;
    try { canvasEl.classList.toggle('title-canvas--grabbable', !!over && !state.drag); } catch { /* ignore */ }
  }

  function onPointerDown(e) {
    if (disposed) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (state.drag) return;
    if (!planetHit(e.clientX, e.clientY)) return;
    const now = nowMs();
    state.drag = { id: e.pointerId, lastX: e.clientX, lastY: e.clientY, lastT: now, startX: e.clientX, startY: e.clientY, startT: now, moved: 0, velocity: 0 };
    state.spinInertia = 0;
    try { canvasEl.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    try { canvasEl.classList.remove('title-canvas--grabbable'); canvasEl.classList.add('title-canvas--dragging'); } catch { /* ignore */ }
    if (e.cancelable) e.preventDefault();
  }
  function onPointerMove(e) {
    if (disposed) return;
    const d = state.drag;
    if (!d || e.pointerId !== d.id) return;
    if (e.cancelable) e.preventDefault();
    const now = nowMs();
    const dx = e.clientX - d.lastX, dy = e.clientY - d.lastY;
    if (!dx && !dy) return;
    const dt = Math.max(0.001, (now - d.lastT) / 1000);
    const radiusPx = Math.max(80, state.layout ? state.layout.r : state.h * 0.3);
    // 横向拖动 → 地表跟手：相机在 +Z，planetMesh.rotation.y 为正时正面 (+Z) 朝屏幕右方移动；
    // 所以向右拖（dx>0）应让自转相位**增大**（xirang 的球体朝向相反，不能照抄符号）。
    const step = (dx / radiusPx) * SPIN_DRAG_GAIN;
    state.spin += step;
    d.moved += Math.abs(dx) + Math.abs(dy);
    const inst = clamp(step / dt, -SPIN_INERTIA_MAX, SPIN_INERTIA_MAX);
    d.velocity = d.velocity * 0.68 + inst * 0.32;
    d.lastX = e.clientX; d.lastY = e.clientY; d.lastT = now;
  }
  function endDrag(e, cancel) {
    const d = state.drag;
    if (!d) return;
    if (e && e.pointerId !== undefined && e.pointerId !== d.id) return;
    state.drag = null;
    try { canvasEl.releasePointerCapture(d.id); } catch { /* ignore */ }
    try { canvasEl.classList.remove('title-canvas--dragging'); } catch { /* ignore */ }
    const now = nowMs();
    if (cancel) {
      state.spinInertia = 0;
      setHoverClass(false);
    } else {
      const held = now - d.startT;
      if (d.moved < 6 && held < 450) {
        // 轻点：给一点很小的前向推力（与 xirang 的 0.85 rad/s 相同）。
        if (!state.reduced) state.spinInertia = clamp(state.spinInertia + SPIN_TAP_NUDGE, -SPIN_INERTIA_MAX, SPIN_INERTIA_MAX);
      } else {
        // 松手时若已经停住一会儿，速度自然衰减；否则按拖动惯性甩出去。
        const idle = Math.max(0, (now - d.lastT) / 1000);
        state.spinInertia = state.reduced ? 0 : clamp(d.velocity * Math.exp(-idle * 5.0), -SPIN_INERTIA_MAX, SPIN_INERTIA_MAX);
      }
      // 抬起后若指针还停在盘面上，恢复 grab 光标；触摸抬起不显示 hover 光标。
      const stillOver = !!(e && Number.isFinite(e.clientX) && e.pointerType !== 'touch' && planetHit(e.clientX, e.clientY));
      setHoverClass(stillOver);
    }
  }
  const onPointerUp = (e) => endDrag(e, false);
  const onPointerCancel = (e) => endDrag(e, true);
  const onLostCapture = (e) => endDrag(e, true);

  function onWindowPointerMove(e) {
    if (disposed) return;
    if (e.pointerType !== 'touch') setHoverClass(planetHit(e.clientX, e.clientY));
    if (state.drag || e.pointerType === 'touch') return;
    state.parTX = clamp((e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2, -1, 1);
    state.parTY = clamp((e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2, -1, 1);
  }
  function resetPointer() { state.parTX = 0; state.parTY = 0; setHoverClass(false); }
  function onWindowBlur() { resetPointer(); if (state.drag) endDrag(null, true); }

  canvasEl.addEventListener('pointerdown', onPointerDown, { passive: false });
  canvasEl.addEventListener('pointermove', onPointerMove, { passive: false });
  canvasEl.addEventListener('pointerup', onPointerUp);
  canvasEl.addEventListener('pointercancel', onPointerCancel);
  canvasEl.addEventListener('lostpointercapture', onLostCapture);
  window.addEventListener('pointermove', onWindowPointerMove, { passive: true });
  window.addEventListener('pointerleave', resetPointer);
  window.addEventListener('blur', onWindowBlur);

  // reduced motion
  let mq = null;
  function computeReduced() { return !!(mq && mq.matches); }
  function onMqChange() {
    state.reduced = computeReduced();
    uMotion.value = state.reduced ? 0.28 : 1;
  }
  try {
    mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    state.reduced = computeReduced();
    uMotion.value = state.reduced ? 0.28 : 1;
    if (mq.addEventListener) mq.addEventListener('change', onMqChange);
    else if (mq.addListener) mq.addListener(onMqChange);
  } catch { /* ignore */ }

  // =========================================================================
  // Update + render
  // =========================================================================
  function update(dt) {
    const ms = state.reduced ? 0.28 : 1;
    state.time += dt;
    uTime.value += dt * ms;

    // 自转：自动缓慢自转 + 拖动惯性（松手后 1.75/s 阻尼回落）。
    // reduced-motion：不自动自转、无惯性；仍可手动拖动（松手停在新角度）。
    if (!state.drag) {
      const auto = state.reduced ? 0 : SPIN_RATE;
      state.spin += (auto + state.spinInertia) * dt;
      if (!state.reduced) {
        state.spinInertia *= Math.exp(-dt * SPIN_INERTIA_DAMP);
        if (Math.abs(state.spinInertia) < 0.0015) state.spinInertia = 0;
      } else {
        state.spinInertia = 0;
      }
    }

    // parallax easing
    const lam = 1 - Math.exp(-3.0 * dt);
    state.parX += (state.parTX - state.parX) * lam;
    state.parY += (state.parTY - state.parY) * lam;

    // 只转星球本体（绕 planetSystem 的倾斜极轴）：地表与云层同球跟随；
    // 尘埃环、弦月、空间站不动。环影仍按 planetSystem 的世界四元数计算，所以始终正确。
    planetMesh.rotation.y = state.spin;
    ringDust.rotation.y = state.time * 0.017 * ms;
    orbitSpin.rotation.y = state.time * 0.021 * ms;

    // subtle breathing on additive glow
    atmoMat.uniforms.uOpacity.value = 0.92 + 0.06 * Math.sin(state.time * 0.37 * ms + 0.6);
    haloMat.uniforms.uOpacity.value = 0.92 + 0.05 * Math.sin(state.time * 0.29 * ms + 1.4);

    updateCamera(dt);
    updateRingUniforms();
    uRingCenter.value.copy(worldRoot.position);
  }

  function renderFrame() {
    if (disposed) return;
    renderer.setRenderTarget(null);
    renderer.clear(true, true, true);
    renderer.render(bgShowScene, bgCam);
    renderer.clearDepth();
    renderer.render(scene, camera);
    state.frames++;
  }

  function tick(now) {
    if (!state.running || disposed) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - (state.last || now)) / 1000));
    state.last = now;
    update(dt);
    renderFrame();
    state.raf = requestAnimationFrame(tick);
  }

  // ---- lifecycle ------------------------------------------------------------
  function start() {
    if (disposed || state.running) return;
    if (state.paused) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    state.running = true;
    state.last = nowMs();
    state.raf = requestAnimationFrame(tick);
  }
  function stop() {
    state.running = false;
    if (state.raf) cancelAnimationFrame(state.raf);
    state.raf = 0;
  }
  function setPaused(v) {
    state.paused = !!v;
    if (state.paused) stop();
    else { if (state.layout) { state.last = nowMs(); start(); } }
  }
  function onVisibility() {
    if (disposed) return;
    if (document.hidden) stop();
    else if (!state.paused) start();
  }

  function onWindowResize() { requestResize(); }
  window.addEventListener('resize', onWindowResize, { passive: true });
  window.addEventListener('orientationchange', onWindowResize, { passive: true });
  document.addEventListener('visibilitychange', onVisibility);
  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(() => { requestResize(); });
    try { ro.observe(canvasEl); } catch { /* ignore */ }
  }

  // =========================================================================
  // Boot: initial resize + first render, then start the loop
  // =========================================================================
  try {
    marks.beforeBoot = +(nowMs() - tStart).toFixed(1);
    state.w = 0; state.h = 0; state.dpr = 0;
    // force first resize
    const cw = canvas.clientWidth || window.innerWidth || 1440;
    const ch = canvas.clientHeight || window.innerHeight || 900;
    state.w = Math.max(280, Math.round(cw));
    state.h = Math.max(280, Math.round(ch));
    state.dpr = Math.min(window.devicePixelRatio || 1, 2) * pxScale;
    renderer.setPixelRatio(state.dpr);
    renderer.setSize(state.w, state.h, false);
    applyLayout();
    marks.layout = +(nowMs() - tStart).toFixed(1);
    update(0.016);
    renderFrame();
    marks.firstRender = +(nowMs() - tStart).toFixed(1);
    state.firstFrameMs = nowMs() - tStart;
    state.running = false;
    state.last = nowMs();
    if (typeof document === 'undefined' || !document.hidden) start();
  } catch (err) {
    try { dispose(); } catch { /* ignore */ }
    throw new Error('createTitleScene: 场景初始化失败 — ' + (err && err.message ? err.message : err));
  }

  // =========================================================================
  // Public API
  // =========================================================================
  function renderOnce() {
    if (disposed) return;
    applyLayout();
    update(0);
    renderFrame();
  }

  // 供测试 / 键盘扩展：直接拨动自转相位（弧度）。不影响惯性。
  function spinBy(radians = 0) {
    if (disposed || !Number.isFinite(radians)) return state.spin;
    state.spin += Number(radians);
    return state.spin;
  }

  function getMetrics() {
    const L = state.layout;
    return {
      ok: !disposed,
      w: state.w, h: state.h, dpr: state.dpr,
      layout: L ? { cx: Math.round(L.cx), cy: Math.round(L.cy), r: Math.round(L.r), t: +L.t.toFixed(3) } : null,
      time: +state.time.toFixed(2),
      frames: state.frames,
      firstFrameMs: +state.firstFrameMs.toFixed(1),
      timing: marks,
      softwareGL: isSoftwareGL,
      gl: glRendererName.slice(0, 96),
      reduced: state.reduced, paused: state.paused, running: state.running,
      spinAngle: +state.spin.toFixed(4), spinInertia: +state.spinInertia.toFixed(3),
      dragVelocity: state.drag ? +state.drag.velocity.toFixed(3) : 0,
      dragging: !!state.drag, hoverPlanet: !!state.hoverPlanet,
      drawCalls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      geometries: renderer.info.memory.geometries,
      textures: renderer.info.memory.textures,
      hdr: hdrOK,
    };
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    stop();
    if (bgScheduled) { cancelAnimationFrame(bgScheduled); bgScheduled = 0; }
    try { mq && mq.removeEventListener && mq.removeEventListener('change', onMqChange); } catch { /* ignore */ }
    try { if (ro) ro.disconnect(); } catch { /* ignore */ }
    window.removeEventListener('resize', onWindowResize);
    window.removeEventListener('orientationchange', onWindowResize);
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('pointermove', onWindowPointerMove);
    window.removeEventListener('pointerleave', resetPointer);
    window.removeEventListener('blur', onWindowBlur);
    canvasEl.removeEventListener('pointerdown', onPointerDown);
    canvasEl.removeEventListener('pointermove', onPointerMove);
    canvasEl.removeEventListener('pointerup', onPointerUp);
    canvasEl.removeEventListener('pointercancel', onPointerCancel);
    canvasEl.removeEventListener('lostpointercapture', onLostCapture);
    try {
      if (canvasEl.style) {
        if (touchedTouchAction) canvasEl.style.touchAction = prevTouchAction;
      }
      canvasEl.classList.remove('title-canvas--grabbable', 'title-canvas--dragging');
    } catch { /* ignore */ }
    for (const g of gGeos) { try { g.dispose(); } catch { /* ignore */ } }
    for (const m of gMats) { try { m.dispose(); } catch { /* ignore */ } }
    for (const t of gTexs) { try { t.dispose(); } catch { /* ignore */ } }
    for (const rt of gRTs) { try { rt.dispose(); } catch { /* ignore */ } }
    try { renderer.dispose(); } catch { /* ignore */ }
    // 不强制丢失 context：这样同一 canvas 上 dispose 后还能再次 createTitleScene
    // （例如从游戏返回标题页重建）；GL 资源已随 renderer.dispose() 释放。
    if (canvas.__zigaiTitleScene === api) canvas.__zigaiTitleScene = null;
  }

  const api = {
    resize, setPaused, dispose, start, stop, renderOnce, getMetrics, spinBy,
    _debug: {
      state,
      get camera() { return camera; },
      get renderer() { return renderer; },
      get scene() { return scene; },
      get layout() { return state.layout; },
      uniforms: { uTime, uSunDir, uMobile, uStarPx, uPlanetPx },
      planetMat, ringMat, atmoMat, haloMat,
    },
  };
  canvas.__zigaiTitleScene = api;
  return api;
}

export default createTitleScene;
