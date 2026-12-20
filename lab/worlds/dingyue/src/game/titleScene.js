// 《锭月 · 长班》标题页 3D 场景
// 钴穹（赤道环厂带的冰巨星） + 锭月七码头 · 三号车间（原子朋克冰原台地）
// 仅依赖 Three.js core（r187）与离屏 canvas 生成的程序化纹理；无外部图片 / 模型。
//
// 用法：
//   import { createTitleScene } from './game/titleScene.js';
//   const scene = createTitleScene(canvas, { reducedMotion: false });
//   scene.start(); scene.stop(); scene.resize(); scene.dispose();
//
// 只写 canvas 上的 pointer 拖拽与指针视差；不创建 DOM，不监听按钮。

import * as THREE from '../../vendor/three.module.js';

const TAU = Math.PI * 2;
const FOV = 30;
const CAM_DIST = 10;
const TAN_HALF_FOV = Math.tan((FOV * Math.PI) / 360);
const DEG = Math.PI / 180;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));
const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// ---------------------------------------------------------------------------
// 调色板（sRGB 十六进制；自定义 shader 直接用显示空间数值）
// ---------------------------------------------------------------------------
const C = {
  ink: 0x071416,
  deep: 0x0b2022,
  teal: 0x16464a,
  tealMid: 0x1e6667,
  cobalt: 0x1a5d78,
  cyan: 0x57d6d0,
  cyanBright: 0x9af4ea,
  orange: 0xff8a3d,
  amber: 0xffb35c,
  ember: 0xd95f27,
  yellow: 0xf2c14e,
  cream: 0xefe5cf,
  rust: 0xc95132,
};

// ---------------------------------------------------------------------------
// 全屏背景 shader：深青太空、薄雾、细星、暗角与底光
// ---------------------------------------------------------------------------
const BG_VERT = /* glsl */`
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const BG_FRAG = /* glsl */`
  precision highp float;
  varying vec2 vUv;
  uniform float uTime;
  uniform float uAspect;
  uniform vec2  uPlanet;
  uniform float uPlanetR;
  uniform float uMobile;

  float hash21(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 34.23);
    return fract(p.x * p.y);
  }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i), b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0)), d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }
  float fbm3(vec2 p) {
    float s = 0.0, a = 0.5;
    for (int i = 0; i < 3; i++) { s += a * vnoise(p); p = p * 2.03 + vec2(17.1, 9.2); a *= 0.5; }
    return s;
  }
  float starLayer(vec2 uv, float aspect, float grid, float seed, float thresh, float gain) {
    vec2 sp = vec2(uv.x * aspect, uv.y) * grid;
    vec2 id = floor(sp);
    vec2 f = fract(sp) - 0.5;
    float h = hash21(id + seed);
    float h2 = hash21(id + seed + vec2(7.13, 2.91));
    vec2 c = (vec2(hash21(id + seed + vec2(1.7, 4.4)), hash21(id + seed + vec2(4.2, 8.1))) - 0.5) * 0.72;
    float d = length(f - c);
    float rad = mix(0.045, 0.10, h2);
    float core = smoothstep(rad, 0.0, d);
    float glow = pow(max(0.0, 1.0 - d / (rad * 4.6)), 3.0);
    float present = step(thresh, h);
    float tw = 0.74 + 0.26 * sin(uTime * (0.5 + h2 * 2.1) + h * 71.0);
    float mag = 0.35 + 0.65 * h2;
    return present * (core * core * 1.6 + glow * 0.30) * gain * tw * mag;
  }

  void main() {
    vec2 uv = vUv;
    float aspect = uAspect;
    float t = uTime;
    vec2 q = vec2((uv.x - 0.5) * aspect, uv.y - 0.5);

    // 深青近黑的底：上暗、近地平线略亮
    vec3 col = mix(vec3(0.026, 0.076, 0.084), vec3(0.009, 0.027, 0.033), smoothstep(0.20, 0.96, uv.y));
    col = mix(col, vec3(0.034, 0.098, 0.100), smoothstep(0.42, 0.0, uv.y) * 0.78);

    // 薄雾：域扭曲的两层 fbm，近地平线 / 右侧更浓
    vec2 nuv = vec2(uv.x * aspect, uv.y * 0.80);
    float n1 = fbm3(nuv * 1.55 + vec2(11.0, 3.0) + vec2(t * 0.004, 0.0));
    float n2 = fbm3(nuv * 3.35 + vec2(2.7, 7.9) - vec2(0.0, t * 0.003) + n1 * 0.85);
    float n3 = fbm3(nuv * 7.4 + vec2(4.1, 1.3));
    float cloud = smoothstep(0.47, 0.83, n1 * 0.58 + n2 * 0.40 + n3 * 0.10);
    float lowMask = smoothstep(0.86, 0.18, uv.y);
    float rightMask = smoothstep(0.26, 0.92, uv.x);
    col += vec3(0.030, 0.125, 0.146) * cloud * (0.30 + 0.70 * lowMask) * (0.52 + 0.48 * rightMask);
    col += vec3(0.018, 0.064, 0.088) * smoothstep(0.48, 0.86, n2) * 0.85;

    // 炉橙薄雾：低处右侧，像远处码头的灯被霜雾散开
    float ember = fbm3(nuv * vec2(2.1, 3.6) + vec2(31.0, 13.0) + vec2(0.0, t * 0.002));
    float emberMask = smoothstep(0.55, 1.04, uv.x) * smoothstep(0.36, 0.02, uv.y);
    col += vec3(0.255, 0.098, 0.034) * smoothstep(0.43, 0.84, ember) * emberMask * 0.52;

    // 钴穹在摄影棚背景上打出的冷光
    vec2 pv = (uv - uPlanet) * vec2(aspect, 1.0);
    float pd = length(pv);
    float halo = exp(-max(pd - uPlanetR, 0.0) * (3.1 - 0.7 * uMobile));
    col += vec3(0.036, 0.130, 0.150) * halo * 0.62;
    vec2 lightv = pv - vec2(-0.10, 0.13) * uPlanetR * (1.0 - 1.5 * uMobile);
    col += vec3(0.070, 0.205, 0.215) * exp(-length(lightv) * 4.0) * 0.50;

    // 细星：三层（细 / 更细 / 稀疏亮星）
    float st = 0.0;
    st += starLayer(uv, aspect, 33.0, 3.0, 0.775, 1.00);
    st += starLayer(uv, aspect, 67.0, 17.0, 0.70, 0.62);
    st += starLayer(uv, aspect, 14.0, 51.0, 0.895, 1.80);
    vec3 starCol = mix(vec3(0.70, 0.90, 0.96), vec3(1.0, 0.83, 0.62), clamp(ember * 0.0 + 0.18, 0.0, 1.0));
    col += starCol * st * 0.92;

    // 暗角；左文区自然更暗（CSS scrim 之外再压一层）
    float vig = smoothstep(1.18, 0.26, length(q * vec2(0.92, 1.0)));
    col *= 0.42 + 0.66 * vig;
    col *= 1.0 - 0.26 * smoothstep(0.22, 0.0, uv.y);
    col *= 1.0 - 0.22 * smoothstep(0.30, 0.0, uv.x) * (1.0 - 0.7 * uMobile);

    // 抖动，消除色带
    float g = hash21(gl_FragCoord.xy + 0.37) - 0.5;
    col += g * 0.018;
    gl_FragColor = vec4(max(col, 0.0), 1.0);
  }
`;

// ---------------------------------------------------------------------------
// 钴穹 shader：横向云带 + fbm 扰动 + 流动 + 赤道环厂带 + 青蓝大气边缘
// 屏幕空间（显示空间）直接输出；被“白炉”从左上方照亮，夜面留青色反照。
// ---------------------------------------------------------------------------
const PLANET_VERT = /* glsl */`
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

const PLANET_FRAG = /* glsl */`
  precision highp float;
  varying vec3 vObj;
  varying vec3 vWNormal;
  varying vec3 vWPos;
  uniform float uTime;
  uniform vec3  uSunDir;
  uniform float uBeltPower;

  float hash21(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 34.23);
    return fract(p.x * p.y);
  }
  float hash31(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }
  float vnoise3(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash31(i), b = hash31(i + vec3(1.0, 0.0, 0.0));
    float c = hash31(i + vec3(0.0, 1.0, 0.0)), d = hash31(i + vec3(1.0, 1.0, 0.0));
    float e = hash31(i + vec3(0.0, 0.0, 1.0)), g = hash31(i + vec3(1.0, 0.0, 1.0));
    float h = hash31(i + vec3(0.0, 1.0, 1.0)), k = hash31(i + vec3(1.0, 1.0, 1.0));
    return mix(mix(mix(a, b, f.x), mix(c, d, f.x), f.y), mix(mix(e, g, f.x), mix(h, k, f.x), f.y), f.z);
  }
  float fbm3(vec3 p) {
    float s = 0.0, a = 0.5;
    for (int i = 0; i < 4; i++) { s += a * vnoise3(p); p = p * 2.02 + vec3(11.7, 4.3, 7.9); a *= 0.5; }
    return s;
  }

  void main() {
    vec3 p = normalize(vObj);
    vec3 N = normalize(vWNormal);
    vec3 V = normalize(cameraPosition - vWPos);
    vec3 sun = normalize(uSunDir);
    float t = uTime;

    float lat = p.y;

    // —— 云带：域扭曲 + 多重频率；沿纬向拉长，缓慢向一侧流动 ——
    float w1 = fbm3(vec3(p.x * 1.65 + t * 0.014, p.y * 3.1, p.z * 1.65 + 2.0));
    float w2 = fbm3(vec3(p.x * 4.4 - t * 0.020, p.y * 7.6 + 3.1, p.z * 4.4 + 5.0));
    float w3 = fbm3(vec3(p.x * 11.0 + t * 0.026, p.y * 19.0, p.z * 11.0 + 1.0));
    float yy = lat + (w1 - 0.5) * 0.21 + (w2 - 0.5) * 0.065;

    float band = 0.5
      + 0.245 * sin(yy * 14.0 + 0.85 + w1 * 2.6)
      + 0.135 * sin(yy * 29.0 + 2.0 - w1 * 3.4 + w2 * 1.6)
      + 0.085 * sin(yy * 52.0 + 4.0 + w3 * 2.0)
      + 0.20 * (w1 - 0.5);
    band = clamp(band, 0.0, 1.0);

    vec3 c0 = vec3(0.012, 0.058, 0.110);   // 深钴
    vec3 c1 = vec3(0.026, 0.140, 0.240);   // 钴蓝
    vec3 c2 = vec3(0.052, 0.300, 0.385);   // 青蓝
    vec3 c3 = vec3(0.155, 0.520, 0.575);   // 孔雀青
    vec3 c4 = vec3(0.400, 0.745, 0.735);   // 亮青 / 霜白

    vec3 cloud = mix(c0, c1, smoothstep(0.16, 0.34, band));
    cloud = mix(cloud, c2, smoothstep(0.36, 0.55, band));
    cloud = mix(cloud, c3, smoothstep(0.56, 0.74, band));
    cloud = mix(cloud, c4, smoothstep(0.78, 0.97, band));
    // 细丝状亮云与暗流
    cloud += vec3(0.10, 0.22, 0.22) * smoothstep(0.58, 0.90, w2 * 0.62 + w3 * 0.38) * 0.45;
    cloud *= 0.80 + 0.42 * w3;

    // 大旋风：青蓝椭圆风暴（不是大陆）
    vec3 sdir = normalize(vec3(-0.40, -0.30, 0.86));
    vec3 e1 = normalize(cross(sdir, vec3(0.0, 0.0, 1.0)));
    vec3 e2 = cross(sdir, e1);
    vec2 sq = vec2(dot(p, e1), dot(p, e2) * 2.1);
    float sr = length(sq);
    float swirl = sin(atan(sq.y, sq.x) * 2.0 + sr * 34.0 - t * 0.10 + w1 * 4.0);
    float storm = smoothstep(0.34, 0.08, sr);
    vec3 stormCol = mix(vec3(0.018, 0.085, 0.140), vec3(0.30, 0.72, 0.71), 0.5 + 0.5 * swirl);
    cloud = mix(cloud, stormCol, storm * 0.58);
    cloud += vec3(0.30, 0.62, 0.60) * storm * pow(max(0.0, swirl), 3.0) * 0.28;

    // —— 光照：白炉从左上方打来；夜面保留青色反照 ——
    float ndl = dot(N, sun);
    float day = smoothstep(-0.22, 0.34, ndl);
    float diff = clamp(ndl * 0.92 + 0.06, 0.0, 1.0);
    vec3 lit = cloud * (0.31 + 1.16 * diff);
    // 云顶柔和高光
    vec3 H = normalize(sun + V);
    float spec = pow(max(dot(N, H), 0.0), 26.0);
    lit += vec3(0.42, 0.70, 0.74) * spec * 0.26 * (0.4 + 0.6 * smoothstep(0.45, 0.8, band));
    vec3 night = cloud * vec3(0.30, 0.56, 0.68) * 0.62 + vec3(0.006, 0.020, 0.028);
    vec3 col = mix(night, lit, day);

    // —— 赤道人工环厂带（赤道附近，随球体自转）——
    float wob = (fbm3(vec3(p.x * 5.0, 2.0, p.z * 5.0 + 3.0)) - 0.5) * 0.005;
    float ay = abs(lat + wob);
    float belt = 1.0 - smoothstep(0.062, 0.081, ay);
    float beltOuter = smoothstep(0.070, 0.084, ay) * (1.0 - smoothstep(0.084, 0.104, ay));

    float u = atan(p.z, p.x) * 0.15915494 + 0.5;   // 0..1 经度
    float cols = 46.0, rows = 4.0;
    vec2 g = vec2(fract(u * cols), clamp((lat / 0.084 + 1.0) * 0.5, 0.0, 1.0) * rows);
    vec2 gi = floor(g), gf = fract(g);
    float sr1 = hash21(gi + vec2(3.1, 8.7));
    float sr2 = hash21(gi + vec2(11.9, 2.3));
    float cellAA = 1.0 - smoothstep(0.22, 0.62, max(fwidth(g.x), fwidth(g.y)));
    float cellFade = 0.45 + 0.55 * cellAA;

    vec3 gun = mix(vec3(0.020, 0.062, 0.074), vec3(0.075, 0.160, 0.172), sr1);
    // 面板接缝与格栅
    float seamX = smoothstep(0.43, 0.50, abs(gf.x - 0.5));
    float seamY = smoothstep(0.40, 0.50, abs(gf.y - 0.5));
    gun *= 1.0 - 0.55 * max(seamX, seamY);
    gun += vec3(0.025, 0.055, 0.058) * (1.0 - smoothstep(0.05, 0.16, min(gf.x, 1.0 - gf.x)));
    // 带内小窗 / 格栅
    float win = smoothstep(0.30, 0.17, abs(gf.x - 0.5)) * smoothstep(0.28, 0.15, abs(gf.y - 0.5));
    float litCell = step(0.76, sr2);
    float warmCell = step(0.34, sr1);
    vec3 cellCol = mix(vec3(0.55, 0.98, 0.90), vec3(1.0, 0.58, 0.24), warmCell);
    cellCol *= 0.55 + 1.15 * hash21(gi + vec2(5.2, 9.9));
    float beltLights = win * litCell * cellFade;

    // 亮轨 / 输运细线
    float trimA = smoothstep(0.0040, 0.0006, abs(ay - 0.059));
    float trimB = smoothstep(0.0028, 0.0004, abs(ay - 0.079));
    float centerLine = smoothstep(0.0022, 0.0003, ay);
    vec3 beltCol = gun * (0.62 + 0.55 * sr1);
    beltCol += vec3(0.32, 0.72, 0.72) * trimA * 0.85;
    beltCol += vec3(0.24, 0.54, 0.58) * trimB * 0.55;
    beltCol += vec3(0.32, 0.70, 0.68) * centerLine * 0.55;
    float beltSheen = pow(max(dot(N, H), 0.0), 34.0);
    beltCol += vec3(0.40, 0.62, 0.66) * beltSheen * 0.55;

    float beltDay = 0.30 + 0.90 * diff;
    col = mix(col, beltCol * beltDay, belt);
    float nightK = 1.0 - smoothstep(-0.22, 0.31, ndl);
    col += belt * beltLights * cellCol * (0.32 + 0.95 * nightK) * 1.45;
    // 带外一圈压暗的阴影与贴地尘雾
    col *= 1.0 - 0.36 * beltOuter * (0.35 + 0.65 * day);

    // 极区柔暗（球体感）
    col *= 1.0 - 0.25 * smoothstep(0.62, 1.0, abs(lat));

    // —— 大气边缘：青蓝 fresnel，亮面更亮，夜面留一圈薄青 ——
    float fres = pow(1.0 - max(dot(N, V), 0.0), 3.2);
    col += mix(vec3(0.10, 0.42, 0.52), vec3(0.52, 0.92, 0.94), day) * fres * (0.30 + 0.72 * day);
    float limb = pow(1.0 - max(dot(N, V), 0.0), 8.0);
    col += vec3(0.45, 0.88, 0.90) * limb * 0.32 * day;

    // 抖动
    col += (hash21(gl_FragCoord.xy * 0.73 + 1.3) - 0.5) * 0.012;
    gl_FragColor = vec4(max(col, 0.0), 1.0);
  }
`;

const ATMO_VERT = /* glsl */`
  varying vec3 vWNormal;
  varying vec3 vWPos;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWPos = wp.xyz;
    vWNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const ATMO_FRAG = /* glsl */`
  precision highp float;
  varying vec3 vWNormal;
  varying vec3 vWPos;
  uniform vec3 uSunDir;
  uniform float uOpacity;
  void main() {
    vec3 N = normalize(vWNormal);
    vec3 V = normalize(cameraPosition - vWPos);
    float ndv = clamp(dot(N, V), 0.0, 1.0);
    float ndl = dot(N, normalize(uSunDir));
    float day = smoothstep(-0.38, 0.42, ndl);
    float a = pow(ndv, 1.7) * 0.62 + pow(ndv, 4.5) * 0.55;
    vec3 c = mix(vec3(0.10, 0.44, 0.56), vec3(0.52, 0.94, 0.96), day);
    gl_FragColor = vec4(c * (0.45 + 0.55 * day), a * uOpacity);
  }
`;

// ---------------------------------------------------------------------------
// 光点 / 蒸汽 / 雪尘 shader
// ---------------------------------------------------------------------------
const GLOW_POINT_VERT = /* glsl */`
  uniform float uTime;
  uniform float uProj;
  uniform float uTwinkle;
  uniform float uSizeMul;
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aPhase;
  varying vec3 vColor;
  varying float vTw;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp(aSize * uSizeMul * uProj / max(0.6, -mv.z), 1.0, 110.0);
    float tw = 1.0 + uTwinkle * sin(uTime * (0.55 + fract(aPhase) * 1.6) + aPhase * 31.7);
    vTw = tw;
    vColor = aColor;
  }
`;

const GLOW_POINT_FRAG = /* glsl */`
  precision highp float;
  varying vec3 vColor;
  varying float vTw;
  uniform float uOpacity;
  void main() {
    float r = length(gl_PointCoord - 0.5) * 2.0;
    if (r > 1.0) discard;
    float halo = pow(max(0.0, 1.0 - r), 2.6);
    float core = smoothstep(0.40, 0.0, r);
    float a = clamp((halo * 0.72 + core) * vTw, 0.0, 1.0);
    gl_FragColor = vec4(vColor * (0.72 + 1.05 * core) * vTw, a * uOpacity);
  }
`;

const STEAM_VERT = /* glsl */`
  uniform float uProj;
  uniform float uSizeMul;
  attribute float aSize;
  attribute float aAlpha;
  attribute vec3 aColor;
  varying float vAlpha;
  varying vec3 vColor;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp(aSize * uSizeMul * uProj / max(0.6, -mv.z), 2.0, 220.0);
    vAlpha = aAlpha;
    vColor = aColor;
  }
`;

const STEAM_FRAG = /* glsl */`
  precision highp float;
  uniform sampler2D uMap;
  varying float vAlpha;
  varying vec3 vColor;
  void main() {
    vec4 tex = texture2D(uMap, gl_PointCoord);
    float a = tex.a * vAlpha;
    if (a < 0.004) discard;
    gl_FragColor = vec4(mix(vColor, vec3(1.0), tex.r * 0.5) * (0.70 + 0.42 * tex.r), a);
  }
`;

// ---------------------------------------------------------------------------
// 冰晶 / 霜雪 shader（顶点色 + 冷青 fresnel + 星点反光）
// ---------------------------------------------------------------------------
const ICE_VERT = /* glsl */`
  varying vec3 vWP;
  varying vec3 vWN;
  varying vec3 vCol;
  void main() {
    vCol = color;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWP = wp.xyz;
    vWN = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const ICE_FRAG = /* glsl */`
  precision highp float;
  varying vec3 vWP;
  varying vec3 vWN;
  varying vec3 vCol;
  uniform vec3 uSunDir;
  float hash31(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
  void main() {
    vec3 N = normalize(vWN);
    vec3 V = normalize(cameraPosition - vWP);
    vec3 S = normalize(uSunDir);
    float ndl = max(dot(N, S), 0.0);
    float fres = pow(1.0 - max(dot(N, V), 0.0), 2.6);
    vec3 col = vCol * (0.40 + 0.72 * ndl);
    col += vec3(0.32, 0.74, 0.84) * fres * 0.95;
    col += vec3(0.55, 0.86, 0.90) * pow(max(dot(reflect(-S, N), V), 0.0), 16.0) * 0.55;
    float g = hash31(floor(vWP * vec3(11.0, 11.0, 11.0)));
    col += vec3(0.8, 1.0, 1.0) * step(0.965, g) * 0.45 * ndl;
    gl_FragColor = vec4(pow(max(col, 0.0), vec3(0.4545)), 1.0);
  }
`;

// ---------------------------------------------------------------------------
// 月面地平线：两条山脊剪影 + 冷光 / 炉光薄雾
// ---------------------------------------------------------------------------
const RIDGE_VERT = /* glsl */`
  attribute float aH;
  varying float vH;
  varying vec2 vP;
  void main() {
    vH = aH;
    vP = vec2(position.x, aH);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const RIDGE_FRAG = /* glsl */`
  precision highp float;
  varying float vH;
  varying vec2 vP;
  uniform vec3 uLow;
  uniform vec3 uHigh;
  uniform vec3 uRim;
  uniform float uTime;
  float hash21(vec2 p) { p = fract(p * vec2(127.1, 311.7)); p += dot(p, p + 34.23); return fract(p.x * p.y); }
  float vn(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  void main() {
    float h = clamp(vH, 0.0, 1.0);
    vec3 c = mix(uLow, uHigh, smoothstep(0.0, 0.95, h));
    // 冷光勾边：脊线最亮，往下渐隐
    c += uRim * smoothstep(0.78, 0.985, h) * 0.82;
    // 脊线内侧一道很淡的霜带
    float bandC = exp(-pow((h - 0.62) / 0.06, 2.0));
    c += uRim * bandC * 0.10;
    // 岩脊纹理：极轻的纵向条纹
    float st = vn(vec2(vP.x * 90.0, h * 5.0 + 2.0));
    c *= 0.93 + 0.10 * st;
    gl_FragColor = vec4(pow(max(c, 0.0), vec3(0.4545)), 1.0);
  }
`;

function makeRidgeGeometry(seed, o = {}) {
  const N = 170;
  const pos = [], h = [], idx = [];
  const envStart = o.envStart ?? -0.32, envEnd = o.envEnd ?? 0.46, minEnv = o.minEnv ?? 0;
  for (let i = 0; i <= N; i++) {
    const t = -1 + (2 * i) / N;
    const n1 = 0.5 + 0.5 * Math.sin(t * 5.3 + seed * 0.31);
    const n2 = 0.5 + 0.5 * Math.sin(t * 11.7 + seed * 0.77);
    const n3 = 0.5 + 0.5 * Math.sin(t * 23.1 + seed * 1.13);
    const env = minEnv + (1 - minEnv) * smoothstep(envStart, envEnd, t);
    let v = 0.48 + 0.26 * n1 + 0.18 * n2 + 0.10 * n3;
    let hh = 0.09 + env * (0.16 + 0.74 * v);
    hh += env * 0.16 * Math.pow(Math.max(0, Math.sin(t * 7.1 + seed)), 7);
    hh = clamp(hh, 0.02, 1);
    h.push(hh);
    pos.push(t, hh, 0, t, 0, 0);
  }
  for (let i = 0; i < N; i++) {
    const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
    idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const ah = new Float32Array((N + 1) * 2);
  for (let i = 0; i <= N; i++) { ah[i * 2] = h[i]; ah[i * 2 + 1] = 0; }
  g.setAttribute('aH', new THREE.BufferAttribute(ah, 1));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

function texStarFlare() {
  const s = 128;
  const c = document.createElement('canvas'); c.width = c.height = s;
  const g = c.getContext('2d');
  g.translate(s / 2, s / 2);
  const grd = g.createRadialGradient(0, 0, 0, 0, 0, s * 0.5);
  grd.addColorStop(0, 'rgba(244,255,255,0.95)');
  grd.addColorStop(0.10, 'rgba(190,244,248,0.55)');
  grd.addColorStop(0.36, 'rgba(96,196,206,0.14)');
  grd.addColorStop(1, 'rgba(60,140,160,0)');
  g.fillStyle = grd; g.beginPath(); g.arc(0, 0, s * 0.5, 0, TAU); g.fill();
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 4; i++) {
    g.save(); g.rotate((i * Math.PI) / 2);
    const lg = g.createLinearGradient(0, 0, 0, -s * 0.5);
    lg.addColorStop(0, 'rgba(255,255,255,0.9)');
    lg.addColorStop(0.42, 'rgba(190,242,246,0.34)');
    lg.addColorStop(1, 'rgba(120,210,220,0)');
    g.fillStyle = lg; g.beginPath(); g.moveTo(-2.0, 0); g.lineTo(0, -s * 0.5); g.lineTo(2.0, 0); g.closePath(); g.fill();
    g.restore();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function createHorizon(shared) {
  const { uTime, track } = shared;
  const group = new THREE.Group();

  function ridge(seed, opt, colors) {
    const mat = new THREE.ShaderMaterial({
      vertexShader: RIDGE_VERT, fragmentShader: RIDGE_FRAG, toneMapped: false, fog: false, side: THREE.DoubleSide,
      uniforms: {
        uLow: { value: new THREE.Color(colors[0]) },
        uHigh: { value: new THREE.Color(colors[1]) },
        uRim: { value: new THREE.Color(colors[2]) },
        uTime,
      },
    });
    const m = new THREE.Mesh(makeRidgeGeometry(seed, opt), mat);
    m.frustumCulled = false;
    group.add(m);
    return m;
  }
  const far = ridge(7.3, { envStart: -0.5, envEnd: 0.62, minEnv: 0.5 }, ['#091f28', '#173e49', '#5fc5cb']);
  const near = ridge(21.7, { envStart: -0.5, envEnd: 0.56, minEnv: 0.42 }, ['#06161b', '#0e2f39', '#72d8d3']);
  far.renderOrder = -49; near.renderOrder = -48;

  const softTex = track(texRadialSoft());
  const coolMat = new THREE.SpriteMaterial({ map: softTex, color: 0x46b8c0, transparent: true, opacity: 0.34, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false });
  const warmMat = new THREE.SpriteMaterial({ map: softTex, color: 0xff8a3d, transparent: true, opacity: 0.26, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false });
  const coolGlow = new THREE.Sprite(coolMat);
  const warmGlow = new THREE.Sprite(warmMat);
  coolGlow.renderOrder = -47; warmGlow.renderOrder = -47;
  group.add(coolGlow, warmGlow);

  function placeAtScreen(obj, sx, sy, z, w, h) {
    const Hd = 2 * (CAM_DIST - z) * TAN_HALF_FOV;
    const Wd = Hd * (w / h);
    obj.position.set(((sx / w) - 0.5) * Wd, (0.5 - sy / h) * Hd, z);
  }

  function applyLayout(L) {
    const w = L.w, h = L.h, mobile = L.mobile;
    // near ridge: 底边固定到屏幕下方，山脊高度占屏高约 27%
    {
      const z = -2.4;
      const Hd = 2 * (CAM_DIST - z) * TAN_HALF_FOV;
      const ppu = h / Hd;
      near.position.set(0, (0.5 - 1.045) * Hd, z);
      near.scale.set((w / 2 / ppu) * 1.55, (h * (mobile ? 0.30 : 0.34)) / ppu, 1);
    }
    {
      const z = -3.8;
      const Hd = 2 * (CAM_DIST - z) * TAN_HALF_FOV;
      const ppu = h / Hd;
      far.position.set(0, (0.5 - 1.03) * Hd, z);
      far.scale.set((w / 2 / ppu) * 1.7, (h * (mobile ? 0.35 : 0.34)) / ppu, 1);
    }
    // 冷光薄雾（在山脊后）
    if (mobile) {
      placeAtScreen(coolGlow, w * 0.62, h * 0.79, -2.2, w, h);
      coolGlow.scale.set(3.2, 1.1, 1);
      placeAtScreen(warmGlow, w * 0.80, h * 0.83, -2.15, w, h);
      warmGlow.scale.set(1.7, 0.7, 1);
      coolMat.opacity = 0.26; warmMat.opacity = 0.18;
    } else {
      placeAtScreen(coolGlow, w * 0.70, h * 0.83, -2.2, w, h);
      coolGlow.scale.set(9.5, 2.5, 1);
      placeAtScreen(warmGlow, w * 0.80, h * 0.86, -2.15, w, h);
      warmGlow.scale.set(4.8, 1.4, 1);
      coolMat.opacity = 0.34; warmMat.opacity = 0.23;
    }
  }

  return { group, applyLayout, dispose() {} };
}

// ---------------------------------------------------------------------------
// 离屏 canvas 纹理
// ---------------------------------------------------------------------------
function texHalo() {
  const s = 256;
  const c = document.createElement('canvas'); c.width = c.height = s;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  grd.addColorStop(0.00, 'rgba(80,205,215,0.00)');
  grd.addColorStop(0.54, 'rgba(80,205,215,0.00)');
  grd.addColorStop(0.635, 'rgba(128,236,238,0.50)');
  grd.addColorStop(0.70, 'rgba(80,200,215,0.30)');
  grd.addColorStop(0.82, 'rgba(36,118,142,0.11)');
  grd.addColorStop(1.00, 'rgba(16,50,66,0.0)');
  g.fillStyle = grd; g.fillRect(0, 0, s, s);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function texRadialSoft() {
  const s = 128;
  const c = document.createElement('canvas'); c.width = c.height = s;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  grd.addColorStop(0.0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.28, 'rgba(255,255,255,0.55)');
  grd.addColorStop(0.62, 'rgba(255,255,255,0.14)');
  grd.addColorStop(1.0, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, s, s);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function texPuff() {
  const s = 96;
  const c = document.createElement('canvas'); c.width = c.height = s;
  const g = c.getContext('2d');
  const rnd = makeRng(4242);
  g.clearRect(0, 0, s, s);
  for (let i = 0; i < 16; i++) {
    const a = rnd() * TAU, rr = rnd() * s * 0.22;
    const x = s / 2 + Math.cos(a) * rr, y = s / 2 + Math.sin(a) * rr * 0.85;
    const rad = s * (0.16 + rnd() * 0.20);
    const grd = g.createRadialGradient(x, y, 0, x, y, rad);
    grd.addColorStop(0, 'rgba(255,255,255,0.34)');
    grd.addColorStop(0.5, 'rgba(255,255,255,0.16)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.beginPath(); g.arc(x, y, rad, 0, TAU); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function texCloudSoft() {
  const s = 128;
  const c = document.createElement('canvas'); c.width = c.height = s;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  grd.addColorStop(0.0, 'rgba(215,250,246,0.6)');
  grd.addColorStop(0.45, 'rgba(160,225,225,0.24)');
  grd.addColorStop(1.0, 'rgba(120,200,210,0)');
  g.fillStyle = grd; g.fillRect(0, 0, s, s);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------------------------------------------------------------------------
// 通用的“合并几何 + 顶点色”小工具：把大量低模零件压成少量 draw call
// ---------------------------------------------------------------------------
class GeoBatch {
  constructor() { this.pos = []; this.nor = []; this.col = []; }
  add(geo, color, o = {}) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (o.flat) g.computeVertexNormals();
    const q = o.q ? o.q.clone() : new THREE.Quaternion().setFromEuler(new THREE.Euler(o.rx || 0, o.ry || 0, o.rz || 0, 'XYZ'));
    const sc = new THREE.Vector3(o.sx ?? 1, o.sy ?? 1, o.sz ?? 1);
    const m = new THREE.Matrix4().compose(new THREE.Vector3(o.x || 0, o.y || 0, o.z || 0), q, sc);
    g.applyMatrix4(m);
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    const c = color instanceof THREE.Color ? color : new THREE.Color(color);
    const r = c.r, gg = c.g, b = c.b;
    for (let i = 0; i < p.count; i++) {
      this.pos.push(p.getX(i), p.getY(i), p.getZ(i));
      if (n) this.nor.push(n.getX(i), n.getY(i), n.getZ(i)); else this.nor.push(0, 1, 0);
      this.col.push(r, gg, b);
    }
    g.dispose();
  }
  addRaw(positions, normals, colors) {
    for (let i = 0; i < positions.length; i++) this.pos.push(positions[i]);
    for (let i = 0; i < normals.length; i++) this.nor.push(normals[i]);
    for (let i = 0; i < colors.length; i++) this.col.push(colors[i]);
  }
  build(mat) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    return mesh;
  }
}

// 发光点集合（Points；size 为世界单位，由 uProj 换算像素）
function makeGlowPoints(positions, colors, sizes, phases) {
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array(positions.length * 3);
  const col = new Float32Array(colors.length * 3);
  const sz = new Float32Array(sizes.length);
  const ph = new Float32Array(phases.length);
  for (let i = 0; i < positions.length; i++) {
    pos[i * 3] = positions[i].x; pos[i * 3 + 1] = positions[i].y; pos[i * 3 + 2] = positions[i].z;
    col[i * 3] = colors[i][0]; col[i * 3 + 1] = colors[i][1]; col[i * 3 + 2] = colors[i][2];
    sz[i] = sizes[i]; ph[i] = phases[i];
  }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aSize', new THREE.BufferAttribute(sz, 1));
  g.setAttribute('aPhase', new THREE.BufferAttribute(ph, 1));
  return g;
}

// ---------------------------------------------------------------------------
// 三号车间：离屏 canvas 小纹理（搪瓷招牌 / 仪表盘 / 传送带）
// ---------------------------------------------------------------------------
function makeSignTex() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 288;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 288);
  grad.addColorStop(0, '#f0e6d0'); grad.addColorStop(0.55, '#e1d4b8'); grad.addColorStop(1, '#c3b493');
  g.fillStyle = grad; g.fillRect(0, 0, 1024, 288);
  const sheen = g.createLinearGradient(0, 0, 1024, 288);
  sheen.addColorStop(0, 'rgba(255,255,255,0.26)'); sheen.addColorStop(0.45, 'rgba(255,255,255,0)'); sheen.addColorStop(1, 'rgba(0,0,0,0.12)');
  g.fillStyle = sheen; g.fillRect(0, 0, 1024, 288);
  g.fillStyle = '#0f3539'; g.fillRect(0, 0, 1024, 288); g.strokeStyle = '#efe4cb'; g.lineWidth = 7; g.strokeRect(10, 10, 1004, 268); g.strokeStyle = '#123d41'; g.lineWidth = 15; g.strokeRect(24, 24, 976, 240);
  g.strokeStyle = '#c95f2a'; g.lineWidth = 5; g.strokeRect(46, 46, 932, 196);
  g.save(); g.translate(108, 144);
  g.strokeStyle = '#c95f2a'; g.lineWidth = 8;
  for (let i = 0; i < 3; i++) { g.save(); g.rotate((i * Math.PI) / 3); g.beginPath(); g.ellipse(0, 0, 56, 20, 0, 0, TAU); g.stroke(); g.restore(); }
  g.fillStyle = '#123d41'; g.beginPath(); g.arc(0, 0, 11, 0, TAU); g.fill();
  g.restore();
  g.textBaseline = 'middle';
  g.fillStyle = '#f2e8d2';
  g.font = '700 122px "Songti SC","STSong","Noto Serif SC",serif';
  const label = '三号车间';
  g.fillText(label, 196, 128);
  const wLabel = g.measureText(label).width;
  g.fillStyle = '#c95f2a'; g.fillRect(196 + wLabel + 26, 78, 5, 112);
  g.fillStyle = '#c95f2a';
  g.font = '800 148px "Arial Narrow","Helvetica Neue",Arial,sans-serif';
  g.textAlign = 'right';
  g.fillText('03', 962, 130);
  g.textAlign = 'left';
  g.fillStyle = 'rgba(242,232,210,0.72)';
  g.font = '600 24px "Helvetica Neue",Arial,sans-serif';
  g.fillText('INGOT MOON  ·  WORKSHOP NO.03  ·  第七码头', 198, 230);
  for (const [rx, ry] of [[30, 30], [994, 30], [30, 258], [994, 258]]) { g.fillStyle = '#8e846e'; g.beginPath(); g.arc(rx, ry, 7, 0, TAU); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

function makeSign07Tex() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#e5d9bf'; g.fillRect(0, 0, 256, 256);
  g.strokeStyle = '#123d41'; g.lineWidth = 16; g.strokeRect(8, 8, 240, 240);
  g.strokeStyle = '#c95f2a'; g.lineWidth = 4; g.strokeRect(26, 26, 204, 204);
  g.fillStyle = '#c95f2a'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = '800 126px "Arial Narrow","Helvetica Neue",Arial,sans-serif';
  g.fillText('07', 128, 108);
  g.fillStyle = '#123d41'; g.font = '700 25px "Songti SC","STSong",serif';
  g.fillText('第七码头', 128, 194);
  g.fillStyle = 'rgba(18,61,65,.7)'; g.font = '600 15px "Helvetica Neue",Arial,sans-serif';
  g.fillText('DOCK 07', 128, 222);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

function makeGaugeTex() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 256, 256);
  const grd = g.createRadialGradient(110, 100, 10, 128, 128, 120);
  grd.addColorStop(0, '#f6eedb'); grd.addColorStop(0.7, '#e4d7bb'); grd.addColorStop(1, '#b8aa8c');
  g.fillStyle = grd; g.beginPath(); g.arc(128, 128, 118, 0, TAU); g.fill();
  g.strokeStyle = '#173c40'; g.lineWidth = 14; g.beginPath(); g.arc(128, 128, 112, 0, TAU); g.stroke();
  g.strokeStyle = '#c95f2a'; g.lineWidth = 8; g.beginPath(); g.arc(128, 128, 92, -1.9, -0.55); g.stroke();
  g.strokeStyle = '#1a3e42';
  for (let i = 0; i <= 12; i++) {
    const a = Math.PI * 0.78 + (i / 12) * Math.PI * 1.44;
    const r0 = i % 3 === 0 ? 72 : 84, r1 = 98;
    g.lineWidth = i % 3 === 0 ? 7 : 4;
    g.beginPath(); g.moveTo(128 + Math.cos(a) * r0, 128 + Math.sin(a) * r0); g.lineTo(128 + Math.cos(a) * r1, 128 + Math.sin(a) * r1); g.stroke();
  }
  g.fillStyle = '#173c40'; g.font = '700 24px "Arial Narrow",Arial,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('kW', 128, 184);
  g.fillStyle = '#f5ecd8'; g.font = '600 20px "Helvetica Neue",Arial,sans-serif';
  g.fillText('PRESSURE', 128, 66);
  g.fillStyle = '#173c40'; g.beginPath(); g.arc(128, 128, 13, 0, TAU); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

function makeBeltTex() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#0b2326'; g.fillRect(0, 0, 128, 64);
  for (let x = 0; x < 128; x += 16) {
    g.fillStyle = '#1f4b4e'; g.fillRect(x, 0, 5, 64);
    g.fillStyle = '#0f2d30'; g.fillRect(x + 5, 0, 2, 64);
    g.fillStyle = '#3c6b6a'; g.fillRect(x + 8, 14, 4, 4); g.fillRect(x + 8, 46, 4, 4);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping; t.repeat.set(6, 1);
  return t;
}

// ---------------------------------------------------------------------------
// 三号车间：原子朋克冰原工厂台地
// ---------------------------------------------------------------------------
function createDiorama(shared) {
  const { uTime, uProj, track } = shared;
  const group = new THREE.Group();
  const root = new THREE.Group();
  group.add(root);
  root.rotation.x = 0.135;

  const texRadial = track(texRadialSoft());
  const texPuffMap = track(texPuff());
  const texCloud = track(texCloudSoft());

  // 材质桶（静态几何最终合并为个位数 draw call）
  const mMatte = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0.03 });
  const mEnamel = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.33, metalness: 0.16 });
  const mMetal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.36, metalness: 0.72 });
  const mDouble = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.14, side: THREE.DoubleSide });
  const mEmit = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const mGlow = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const mIce = new THREE.ShaderMaterial({ vertexShader: ICE_VERT, fragmentShader: ICE_FRAG, vertexColors: true, toneMapped: false, uniforms: { uSunDir: shared.uSun } });

  const B = {
    matte: new GeoBatch(), enamel: new GeoBatch(), metal: new GeoBatch(), double: new GeoBatch(),
    emit: new GeoBatch(), glow: new GeoBatch(), ice: new GeoBatch(),
  };
  const add = (b, geo, color, o = {}) => B[b].add(geo, color, o);
  const col = (h) => new THREE.Color(h);

  // —— 几何小工具 ——
  const box = (b, w, h, d, x, yb, z, c, o = {}) => add(b, new THREE.BoxGeometry(w, h, d), c, { x, y: yb + h / 2, z, ...o });
  const cyl = (b, rt, rb, h, x, yb, z, c, seg = 14, o = {}) => add(b, new THREE.CylinderGeometry(rt, rb, h, seg), c, { x, y: yb + h / 2, z, ...o });
  const cylX = (b, r, len, x, y, z, c, seg = 12, o = {}) => add(b, new THREE.CylinderGeometry(r, r, len, seg), c, { x, y, z, rz: Math.PI / 2, ...o });
  const cylZ = (b, r, len, x, y, z, c, seg = 12, o = {}) => add(b, new THREE.CylinderGeometry(r, r, len, seg), c, { x, y, z, rx: Math.PI / 2, ...o });
  const sph = (b, r, x, y, z, c, o = {}) => add(b, new THREE.SphereGeometry(r, 14, 10), c, { x, y, z, ...o });
  const tor = (b, r, tube, x, y, z, c, o = {}, tubular = 32) => add(b, new THREE.TorusGeometry(r, tube, 6, tubular), c, { x, y, z, ...o });
  const _upV = new THREE.Vector3(0, 1, 0);
  function pipe(b, a, c2, r, color, seg = 8) {
    const A = new THREE.Vector3(a[0], a[1], a[2]), C2 = new THREE.Vector3(c2[0], c2[1], c2[2]);
    const dv = C2.clone().sub(A); const len = dv.length();
    const q = new THREE.Quaternion().setFromUnitVectors(_upV, dv.normalize());
    add(b, new THREE.CylinderGeometry(r, r, len, seg), color, { x: (a[0] + c2[0]) / 2, y: (a[1] + c2[1]) / 2, z: (a[2] + c2[2]) / 2, q });
  }
  function hazardBand(x0, x1, y0, y1, z, n = 12) {
    const w = (x1 - x0) / n;
    for (let i = 0; i < n; i++) add('matte', new THREE.BoxGeometry(w * 0.96, y1 - y0, 0.016), col(i % 2 ? '#081718' : '#e2b33e'), { x: x0 + w * (i + 0.5), y: (y0 + y1) / 2, z });
  }
  function hazardRing(cx, cz, r, y, n, h = 0.08, depth = 0.03) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      add('matte', new THREE.BoxGeometry((r * TAU) / n * 0.84, h, depth), col(i % 2 ? '#081718' : '#e2b33e'), { x: cx + Math.cos(a) * r, y, z: cz + Math.sin(a) * r, ry: Math.PI / 2 - a });
    }
  }
  function windowAt(x, yc, w, h, z, warmHex = '#ffb055', o = {}) {
    add('matte', new THREE.BoxGeometry(w + 0.06, h + 0.06, 0.028), col('#0d292c'), { x, y: yc, z: z + 0.004 });
    add('emit', new THREE.BoxGeometry(w, h, 0.014), col(warmHex), { x, y: yc, z: z + 0.018 });
    add('emit', new THREE.BoxGeometry(w * 0.46, h * 0.5, 0.016), col('#ffd28c'), { x: x - w * 0.12, y: yc + h * 0.12, z: z + 0.022 });
    add('matte', new THREE.BoxGeometry(0.014, h, 0.02), col('#0d292c'), { x, y: yc, z: z + 0.028 });
    add('matte', new THREE.BoxGeometry(w, 0.014, 0.02), col('#0d292c'), { x, y: yc + h * 0.14, z: z + 0.028 });
    if (o.sill !== false) add('matte', new THREE.BoxGeometry(w + 0.12, 0.03, 0.07), col('#b7ab92'), { x, y: yc - h / 2 - 0.042, z: z + 0.035 });
  }

  // —— 原始顶点缓冲（冰台面 / 冰壁 / 地板砖）——
  const rawIce = { p: [], n: [], c: [] };
  const rawMatte = { p: [], n: [], c: [] };
  const asCol = (c) => (c && c.isColor ? c : new THREE.Color(c));
  function rawTri(store, a, b, c, ca, cb, cc, hint) {
    let ax = a[0], ay = a[1], az = a[2], bx = b[0], by = b[1], bz = b[2], cx = c[0], cy = c[1], cz = c[2];
    let e1x = bx - ax, e1y = by - ay, e1z = bz - az, e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
    let nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
    if (hint && nx * hint[0] + ny * hint[1] + nz * hint[2] < 0) {
      bx = c[0]; by = c[1]; bz = c[2]; cx = b[0]; cy = b[1]; cz = b[2];
      const tc = cb; cb = cc; cc = tc;
      e1x = bx - ax; e1y = by - ay; e1z = bz - az; e2x = cx - ax; e2y = cy - ay; e2z = cz - az;
      nx = e1y * e2z - e1z * e2y; ny = e1z * e2x - e1x * e2z; nz = e1x * e2y - e1y * e2x;
    }
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    store.p.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    store.n.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
    const A = asCol(ca), Bc = asCol(cb), Cc = asCol(cc);
    store.c.push(A.r, A.g, A.b, Bc.r, Bc.g, Bc.b, Cc.r, Cc.g, Cc.b);
  }
  function rawQuad(store, a, b, c, d, color, hint) {
    const cc = asCol(color);
    rawTri(store, a, b, c, cc, cc, cc, hint);
    rawTri(store, a, c, d, cc, cc, cc, hint);
  }

  // —— 台地轮廓（x,z）：不规则冰原台座 ——
  const OUT = [
    [-2.60, 0.42], [-2.35, 0.95], [-1.72, 1.28], [-0.62, 1.42], [0.45, 1.42], [1.55, 1.36],
    [2.34, 1.10], [2.76, 0.52], [2.84, -0.22], [2.62, -0.82], [1.95, -1.18], [0.95, -1.33],
    [-0.25, -1.34], [-1.35, -1.30], [-2.15, -1.10], [-2.68, -0.62], [-2.82, -0.05],
  ];
  {
    // 台面（冰壳）：径向渐变顶点色 + 边缘霜白
    const cC = col('#0d2f33'), cE = col('#1d4b4d'), cR = col('#5a9696');
    const topCols = OUT.map((_, i) => cE.clone().lerp(cR, 0.14 + 0.14 * Math.sin(i * 2.1 + 0.6)));
    for (let i = 0; i < OUT.length; i++) {
      const [x1, z1] = OUT[i], [x2, z2] = OUT[(i + 1) % OUT.length];
      rawTri(rawIce, [0, 0, 0.05], [x1, 0, z1], [x2, 0, z2], cC, topCols[i], topCols[(i + 1) % OUT.length], [0, 1, 0]);
    }
    // 侧缘霜边（亮线）
    const rimCol = col('#b7ece6');
    for (let i = 0; i < OUT.length; i++) {
      const [x1, z1] = OUT[i], [x2, z2] = OUT[(i + 1) % OUT.length];
      const hint = [(x1 + x2) / 2, 0, (z1 + z2) / 2];
      rawQuad(rawIce, [x1, 0.006, z1], [x2, 0.006, z2], [x2, -0.038, z2], [x1, -0.038, z1], rimCol, hint);
    }
    // 侧壁：冰层截面（亮霜边 → 深青，层层叠压）
    const bands = [
      [-0.038, -0.105, '#67a2a2'],
      [-0.105, -0.185, '#407b7e'],
      [-0.185, -0.285, '#2a5c63'],
      [-0.285, -0.385, '#1c444c'],
      [-0.385, -0.48, '#13343c'],
    ];
    for (let i = 0; i < OUT.length; i++) {
      const [x1, z1] = OUT[i], [x2, z2] = OUT[(i + 1) % OUT.length];
      const mx = (x1 + x2) / 2, mz = (z1 + z2) / 2;
      const hint = [mx, 0, mz];
      for (let bi = 0; bi < bands.length; bi++) {
        const [yt, yb, ca] = bands[bi];
        const t = 0.5 + 0.5 * Math.sin(i * 2.3 + bi * 1.1);
        const c = col(ca).multiplyScalar(0.86 + 0.26 * t);
        rawQuad(rawIce, [x1, yt, z1], [x2, yt, z2], [x2, yb, z2], [x1, yb, z1], c, hint);
      }
      // 底部内收斜边，隐入黑暗
      const k = 0.9;
      rawQuad(rawIce, [x1, -0.48, z1], [x2, -0.48, z2], [x2 * k, -0.58, z2 * k], [x1 * k, -0.58, z1 * k], col('#08222a'), hint);
    }
    // 台地阴影底（朝下的暗面，防露底）
    rawQuad(rawMatte, [-2.8, -0.6, -1.2], [2.8, -0.6, -1.2], [2.8, -0.6, 1.4], [-2.8, -0.6, 1.4], col('#06171a'), [0, -1, 0]);
  }
  {
    // 场地钢板砖（叠在冰面之上，仅铺在厂区范围内）
    const X0 = -1.66, X1 = 2.28, Z0 = -0.82, Z1 = 1.10;
    const nC = 8, nR = 5;
    const cLo = col('#0d2e32'), cHi = col('#194548');
    for (let r = 0; r < nR; r++) {
      for (let c = 0; c < nC; c++) {
        const x0 = X0 + ((X1 - X0) * c) / nC + 0.012, x1 = X0 + ((X1 - X0) * (c + 1)) / nC - 0.012;
        const z0 = Z0 + ((Z1 - Z0) * r) / nR + 0.012, z1 = Z0 + ((Z1 - Z0) * (r + 1)) / nR - 0.012;
        const t = 0.5 + 0.5 * Math.sin(c * 5.1 + r * 3.3 + 0.7);
        const cc = cLo.clone().lerp(cHi, 0.25 + 0.65 * t);
        rawQuad(rawMatte, [x0, 0.014, z0], [x0, 0.014, z1], [x1, 0.014, z1], [x1, 0.014, z0], cc, [0, 1, 0]);
      }
    }
    // 地台前沿的黑黄警示带
    const n = 30;
    for (let i = 0; i < n; i++) {
      const x0 = -2.32 + (4.6 * i) / n, x1 = x0 + 4.6 / n;
      rawQuad(rawMatte, [x0, 0.016, 1.115], [x0, 0.016, 1.205], [x1, 0.016, 1.205], [x1, 0.016, 1.115], col(i % 2 ? '#e2b33e' : '#0a1819'), [0, 1, 0]);
    }
    // 前沿一条奶油色细线
    rawQuad(rawMatte, [-2.3, 0.016, 1.235], [-2.3, 0.016, 1.26], [2.28, 0.016, 1.26], [2.28, 0.016, 1.235], col('#b9ad92'), [0, 1, 0]);
  }

  // =========================================================================
  // 原子塔（左）+ 旋转原子徽记
  // =========================================================================
  const TX = -2.28, TZ = -0.06;
  cyl('matte', 0.55, 0.61, 0.16, TX, 0.03, TZ, col('#164246'), 20);
  hazardRing(TX, TZ, 0.565, 0.132, 18, 0.085, 0.035);
  box('matte', 0.36, 0.055, 0.2, TX + 0.06, 0.035, TZ + 0.68, col('#17474b'));
  box('matte', 0.5, 0.05, 0.12, TX + 0.06, 0.085, TZ + 0.62, col('#1b4e52'));
  // 塔身分段
  cyl('enamel', 0.365, 0.44, 0.5, TX, 0.19, TZ, col('#1c5b5f'), 20);
  cyl('enamel', 0.36, 0.372, 0.085, TX, 0.69, TZ, col('#d8cbb0'), 20);
  cyl('enamel', 0.335, 0.36, 0.42, TX, 0.775, TZ, col('#1a5559'), 20);
  cyl('enamel', 0.30, 0.338, 0.07, TX, 1.195, TZ, col('#c95f2a'), 20);
  cyl('enamel', 0.285, 0.30, 0.15, TX, 1.265, TZ, col('#d8cbb0'), 20);
  // 外扩奶白喇叭口 + 橙环 + 穹顶
  cyl('enamel', 0.50, 0.285, 0.19, TX, 1.415, TZ, col('#dccfb4'), 22);
  tor('enamel', 0.505, 0.028, TX, 1.605, TZ, col('#c95f2a'), { rx: Math.PI / 2 }, 36);
  add('enamel', new THREE.SphereGeometry(0.36, 22, 12, 0, TAU, 0, Math.PI / 2), col('#1a5c60'), { x: TX, y: 1.605, z: TZ });
  tor('enamel', 0.362, 0.022, TX, 1.612, TZ, col('#d8cbb0'), { rx: Math.PI / 2 }, 32);
  // 穹顶小窗
  for (let i = 0; i < 4; i++) {
    const a = -1.1 + i * 0.72;
    add('emit', new THREE.BoxGeometry(0.06, 0.085, 0.02), col('#ffc87a'), { x: TX + Math.sin(a) * 0.225, y: 1.79, z: TZ + Math.cos(a) * 0.225, ry: a });
  }
  // 灯笼 + 尖塔
  cyl('metal', 0.075, 0.06, 0.14, TX, 1.965, TZ, col('#3a5356'), 12);
  sph('emit', 0.058, TX, 2.115, TZ, col('#ffcd8a'));
  cyl('metal', 0.016, 0.022, 0.30, TX, 2.13, TZ, col('#54696b'), 8);
  box('metal', 0.34, 0.018, 0.018, TX, 2.30, TZ, col('#54696b'));
  // 阳台环 + 栏杆
  tor('enamel', 0.415, 0.024, TX, 1.035, TZ, col('#d8cbb0'), { rx: Math.PI / 2 }, 32);
  tor('metal', 0.415, 0.011, TX, 1.15, TZ, col('#9a9c88'), { rx: Math.PI / 2 }, 32);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    cyl('metal', 0.008, 0.008, 0.115, TX + Math.cos(a) * 0.415, 1.045, TZ + Math.sin(a) * 0.415, col('#9a9c88'), 5);
  }
  // 塔身竖窗与舷窗
  add('matte', new THREE.BoxGeometry(0.105, 0.36, 0.016), col('#0c292c'), { x: TX, y: 0.76, z: TZ + 0.332 });
  add('emit', new THREE.BoxGeometry(0.06, 0.305, 0.016), col('#ffb45a'), { x: TX, y: 0.745, z: TZ + 0.342 });
  add('matte', new THREE.BoxGeometry(0.07, 0.018, 0.018), col('#0c292c'), { x: TX, y: 0.745, z: TZ + 0.35 });
  add('matte', new THREE.BoxGeometry(0.07, 0.018, 0.018), col('#0c292c'), { x: TX, y: 0.845, z: TZ + 0.35 });
  for (const sx of [-1, 1]) {
    add('matte', new THREE.CircleGeometry(0.056, 16), col('#0c292c'), { x: TX + sx * 0.105, y: 1.085, z: TZ + 0.328 });
    add('emit', new THREE.CircleGeometry(0.038, 16), col('#ffd28c'), { x: TX + sx * 0.105, y: 1.085, z: TZ + 0.334 });
  }
  // 塔侧爬梯
  for (const sx of [-0.065, 0.065]) box('metal', 0.012, 1.04, 0.018, TX + 0.26 + sx, 0.32, TZ + 0.275, col('#96a091'));
  for (let i = 0; i < 9; i++) box('metal', 0.13, 0.012, 0.016, TX + 0.26, 0.37 + i * 0.105, TZ + 0.278, col('#96a091'));
  // 塔基出管
  pipe('metal', [TX + 0.5, 0.22, TZ + 0.08], [TX + 0.86, 0.22, TZ + 0.08], 0.036, col('#b06a3c'));
  tor('metal', 0.045, 0.016, TX + 0.72, 0.22, TZ + 0.08, col('#3a5356'), { ry: Math.PI / 2 }, 16);

  // —— 原子徽记（动态）——
  const atomGroup = new THREE.Group();
  atomGroup.position.set(TX, 2.58, TZ + 0.70);
  atomGroup.rotation.x = 0.10;
  root.add(atomGroup);
  const atomRingMat = new THREE.MeshBasicMaterial({ color: 0xc9fbf1, toneMapped: false });
  const atomElecMat = new THREE.MeshBasicMaterial({ color: 0xffd08a, toneMapped: false });
  const atomNucMat = new THREE.MeshBasicMaterial({ color: 0xffd28f, toneMapped: false });
  const atomNucleus = new THREE.Mesh(new THREE.SphereGeometry(0.072, 16, 12), atomNucMat);
  atomGroup.add(atomNucleus);
  const atomRings = [];
  const atomElectrons = [];
  for (let i = 0; i < 3; i++) {
    const rg = new THREE.Mesh(new THREE.TorusGeometry(0.47, 0.0145, 5, 56), atomRingMat);
    rg.rotation.z = (i * Math.PI) / 3;
    rg.scale.set(1, 0.40, 1);
    rg.userData.base = (i * Math.PI) / 3;
    atomGroup.add(rg);
    const el = new THREE.Mesh(new THREE.SphereGeometry(0.041, 10, 8), atomElecMat);
    rg.add(el);
    atomElectrons.push(el);
    atomRings.push(rg);
  }
  // 前伸悬臂：把原子徽记托到钴穹之前（避免被球体深度遮挡）
  pipe('metal', [TX, 2.04, TZ + 0.1], [TX, 2.38, TZ + 0.42], 0.018, col('#54696b'));
  pipe('metal', [TX, 2.38, TZ + 0.42], [TX, 2.55, TZ + 0.7], 0.018, col('#54696b'));
  sph('metal', 0.032, TX, 2.38, TZ + 0.42, col('#54696b'));
  // 原子核光晕
  const atomGlowMat = new THREE.SpriteMaterial({ map: texRadial, color: 0xffb066, transparent: true, opacity: 0.62, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false });
  const atomGlow = new THREE.Sprite(atomGlowMat);
  atomGlow.scale.set(0.95, 0.95, 1);
  atomGroup.add(atomGlow);

  // =========================================================================
  // 主车间：搪瓷青机身 + 奶油桶拱顶 + 暖窗 + 站牌
  // =========================================================================
  const HX = -0.42, HZ = -0.10;
  box('matte', 2.10, 0.13, 1.12, HX, 0.015, HZ, col('#123a3e'));
  hazardBand(-1.38, 0.54, 0.024, 0.142, 0.452, 22);
  box('enamel', 2.0, 0.48, 1.04, HX, 0.135, HZ, col('#1c5b5f'));
  box('enamel', 2.06, 0.075, 1.08, HX, 0.56, HZ, col('#d8cbb0'));
  for (const sx of [-1, 1]) box('enamel', 0.075, 0.5, 0.06, HX + sx * 0.975, 0.135, HZ + 0.5, col('#b9ad92'));
  // 桶拱屋顶（轴向 X）
  add('enamel', new THREE.CylinderGeometry(0.46, 0.46, 2.06, 24), col('#d0c2a6'), { x: HX, y: 0.635, z: HZ, rz: Math.PI / 2 });
  for (const rx of [-1.26, -0.82, -0.38, 0.06, 0.5]) tor('matte', 0.468, 0.022, rx, 0.635, HZ, col('#1e5458'), { ry: Math.PI / 2 }, 28);
  // 桶拱上的圆舷窗 + 一道青色腰带
  for (const px of [-0.98, 0.30]) {
    const th = 0.88;
    const ny = Math.cos(th), nz = Math.sin(th);
    add('matte', new THREE.CircleGeometry(0.098, 20), col('#0e2f32'), { x: px, y: 0.635 + 0.46 * ny + 0.004 * ny, z: HZ + 0.46 * nz + 0.004 * nz, rx: -th });
    add('emit', new THREE.CircleGeometry(0.072, 20), col('#ffcf86'), { x: px, y: 0.635 + 0.46 * ny + 0.009 * ny, z: HZ + 0.46 * nz + 0.009 * nz, rx: -th });
  }
  {
    // 贴在桶拱前坡的青色饰带（一段扁弧）
    const stripe = new THREE.CylinderGeometry(0.464, 0.464, 0.16, 24, 1, true, -0.55, 1.1);
    stripe.rotateZ(Math.PI / 2);
    add('enamel', stripe, col('#1c5b5f'), { x: 0.0, y: 0.635, z: HZ });
  }
  // 屋顶通风器
  cyl('metal', 0.06, 0.075, 0.24, HX + 0.42, 1.05, HZ - 0.1, col('#42595c'), 10);
  cyl('enamel', 0.115, 0.075, 0.06, HX + 0.42, 1.29, HZ - 0.1, col('#c95f2a'), 12);
  cyl('matte', 0.055, 0.06, 0.2, HX - 0.5, 1.06, HZ + 0.12, col('#42595c'), 8);

  // 正面：暖窗 + 门 + 雨棚
  windowAt(-1.16, 0.37, 0.27, 0.29, 0.42, '#ffae52');
  windowAt(-0.83, 0.37, 0.27, 0.29, 0.42, '#ff9a45');
  windowAt(0.12, 0.37, 0.30, 0.29, 0.42, '#ffb45a');
  windowAt(0.42, 0.37, 0.10, 0.29, 0.42, '#ffc06a', { sill: false });
  // 门
  add('matte', new THREE.BoxGeometry(0.47, 0.52, 0.03), col('#0d2b2e'), { x: -0.30, y: 0.305, z: 0.438 });
  add('emit', new THREE.BoxGeometry(0.35, 0.43, 0.014), col('#ffab55'), { x: -0.30, y: 0.292, z: 0.452 });
  add('emit', new THREE.BoxGeometry(0.17, 0.2, 0.016), col('#ffd28c'), { x: -0.30, y: 0.35, z: 0.457 });
  for (let i = 0; i < 4; i++) add('matte', new THREE.BoxGeometry(0.35, 0.02, 0.02), col('#122f31'), { x: -0.30, y: 0.46 + i * 0.035, z: 0.462 });
  add('matte', new THREE.BoxGeometry(0.36, 0.035, 0.02), col('#122f31'), { x: -0.30, y: 0.09, z: 0.462 });
  // 台阶
  box('matte', 0.52, 0.055, 0.16, -0.30, 0.035, 0.55, col('#205155'));
  box('matte', 0.64, 0.05, 0.2, -0.30, 0.02, 0.66, col('#194649'));
  // 雨棚 + 警示边
  box('enamel', 0.62, 0.05, 0.18, -0.30, 0.575, 0.51, col('#c95f2a'));
  for (let i = 0; i < 8; i++) box('matte', 0.068, 0.032, 0.012, -0.57 + i * 0.077, 0.6, 0.606, col(i % 2 ? '#081718' : '#e2b33e'));
  // 门两侧壁灯
  for (const wx of [-0.60, 0.02]) {
    pipe('metal', [wx, 0.69, 0.43], [wx, 0.69, 0.53], 0.014, col('#4a6164'), 6);
    cyl('enamel', 0.02, 0.085, 0.07, wx, 0.625, 0.55, col('#1c5b5f'), 12);
    sph('emit', 0.032, wx, 0.618, 0.55, col('#ffd697'));
  }
  // 墙脚落水管
  cyl('metal', 0.026, 0.03, 0.6, 0.55, 0.06, 0.455, col('#3d5456'), 8);
  sph('metal', 0.04, 0.55, 0.06, 0.47, col('#3d5456'));

  // 站牌（屋顶搪瓷广告牌，抬高到桶拱屋顶轮廓之上）
  box('matte', 1.50, 0.49, 0.06, -0.42, 1.42, -0.155, col('#0e3235'));
  box('enamel', 1.56, 0.032, 0.09, -0.42, 1.90, -0.155, col('#c95f2a'));
  for (const px of [-1.0, 0.16]) {
    box('matte', 0.06, 0.63, 0.06, px, 0.98, -0.16, col('#3d5456'));
    box('enamel', 0.09, 0.05, 0.09, px, 1.4, -0.16, col('#c95f2a'));
  }
  pipe('metal', [-1.16, 1.12, -0.08], [-1.0, 1.42, -0.16], 0.016, col('#3d5456'), 6);
  pipe('metal', [0.32, 1.12, -0.08], [0.16, 1.42, -0.16], 0.016, col('#3d5456'), 6);
  const signMat = new THREE.MeshBasicMaterial({ map: track(makeSignTex()), toneMapped: false });
  const signMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.40, 0.394), signMat);
  signMesh.position.set(-0.42, 1.665, -0.082);
  root.add(signMesh);

  // =========================================================================
  // 右侧附楼
  // =========================================================================
  box('enamel', 0.36, 0.9, 0.62, 0.79, 0.02, -0.02, col('#d8cbb0'));
  box('enamel', 0.38, 0.14, 0.64, 0.79, 0.02, -0.02, col('#1c5b5f'));
  box('enamel', 0.38, 0.09, 0.64, 0.79, 0.59, -0.02, col('#c95f2a'));
  box('matte', 0.42, 0.055, 0.68, 0.79, 0.9, -0.02, col('#123a3e'));
  windowAt(0.79, 0.40, 0.17, 0.19, 0.29, '#ffb458', { sill: false });
  cyl('metal', 0.05, 0.055, 0.22, 0.86, 0.95, -0.08, col('#42595c'), 10);
  cyl('enamel', 0.09, 0.06, 0.05, 0.86, 1.17, -0.08, col('#c95f2a'), 12);
  for (let i = 0; i < 3; i++) box('metal', 0.09, 0.012, 0.016, 0.79 + 0.13, 0.24 + i * 0.14, -0.02, col('#96a091'));

  // =========================================================================
  // 冷却塔 / 烟囱 / 小排气管（蒸汽源）
  // =========================================================================
  const CTX = 0.78, CTZ = -0.66;
  {
    const pts = [[0.40, 0], [0.372, 0.12], [0.315, 0.38], [0.27, 0.62], [0.28, 0.88], [0.315, 1.08], [0.36, 1.30]];
    add('matte', new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 24), col('#d4c7ad'), { x: CTX, y: 0.03, z: CTZ });
    cyl('matte', 0.49, 0.53, 0.13, CTX, 0.01, CTZ, col('#174247'), 20);
    hazardRing(CTX, CTZ, 0.505, 0.075, 16, 0.075, 0.03);
    tor('enamel', 0.345, 0.03, CTX, 1.345, CTZ, col('#c95f2a'), { rx: Math.PI / 2 }, 36);
    tor('enamel', 0.272, 0.018, CTX, 0.64, CTZ, col('#1c5b5f'), { rx: Math.PI / 2 }, 30);
    add('matte', new THREE.CircleGeometry(0.305, 22), col('#0a2326'), { x: CTX, y: 1.36, z: CTZ, rx: -Math.PI / 2 });
    // 塔口的风机护栅（十字 + 内环）
    tor('metal', 0.27, 0.014, CTX, 1.375, CTZ, col('#597072'), { rx: Math.PI / 2 }, 26);
    box('metal', 0.56, 0.024, 0.03, CTX, 1.365, CTZ, col('#597072'));
    box('metal', 0.03, 0.024, 0.56, CTX, 1.365, CTZ, col('#597072'));
    tor('metal', 0.13, 0.016, CTX, 1.39, CTZ, col('#8a9585'), { rx: Math.PI / 2 }, 18);
    // 前侧爬梯
    for (const sx of [-0.06, 0.06]) box('metal', 0.012, 0.86, 0.018, CTX + sx, 0.36, CTZ + 0.315, col('#96a091'));
    for (let i = 0; i < 7; i++) box('metal', 0.13, 0.012, 0.016, CTX, 0.42 + i * 0.12, CTZ + 0.318, col('#96a091'));
  }
  const CHX = 1.38, CHZ = -0.94;
  {
    box('matte', 0.32, 0.11, 0.32, CHX, 0.02, CHZ, col('#123a3e'));
    hazardRing(CHX, CHZ, 0.175, 0.16, 8, 0.09, 0.03);
    cyl('enamel', 0.115, 0.17, 1.62, CHX, 0.11, CHZ, col('#d8cbb0'), 16);
    cyl('enamel', 0.142, 0.15, 0.1, CHX, 1.16, CHZ, col('#c95f2a'), 16);
    cyl('enamel', 0.155, 0.125, 0.08, CHX, 1.72, CHZ, col('#1c5b5f'), 16);
    add('matte', new THREE.CircleGeometry(0.108, 16), col('#0a2326'), { x: CHX, y: 1.805, z: CHZ, rx: -Math.PI / 2 });
    for (const sx of [-0.06, 0.06]) box('metal', 0.011, 1.4, 0.016, CHX + sx, 0.2, CHZ + 0.16, col('#96a091'));
    for (let i = 0; i < 10; i++) box('metal', 0.125, 0.01, 0.014, CHX, 0.28 + i * 0.13, CHZ + 0.165, col('#96a091'));
  }
  {
    cyl('enamel', 0.07, 0.095, 0.74, 1.68, 0.06, -0.72, col('#1c5b5f'), 12);
    cyl('enamel', 0.088, 0.07, 0.05, 1.68, 0.8, -0.72, col('#c95f2a'), 12);
    add('matte', new THREE.CircleGeometry(0.06, 12), col('#0a2326'), { x: 1.68, y: 0.852, z: -0.72, rx: -Math.PI / 2 });
  }

  // =========================================================================
  // 雷达碟（动态摆动）
  // =========================================================================
  const RDX = 2.40, RDZ = -0.66;
  {
    box('matte', 0.32, 0.16, 0.32, RDX, 0.02, RDZ, col('#123c40'));
    for (let i = 0; i < 4; i++) add('matte', new THREE.BoxGeometry(0.07, 0.075, 0.012), col(i % 2 ? '#081718' : '#e2b33e'), { x: RDX - 0.105 + i * 0.07, y: 0.11, z: RDZ + 0.166 });
    cyl('metal', 0.032, 0.05, 1.3, RDX, 0.12, RDZ, col('#42595c'), 10);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU + 0.5;
      pipe('metal', [RDX + Math.cos(a) * 0.18, 0.08, RDZ + Math.sin(a) * 0.18], [RDX, 0.8, RDZ], 0.011, col('#3d5456'), 6);
    }
    cyl('enamel', 0.18, 0.13, 0.05, RDX, 1.4, RDZ, col('#d8cbb0'), 14);
    for (let i = 0; i < 6; i++) box('metal', 0.15, 0.014, 0.016, RDX + 0.01, 0.32 + i * 0.18, RDZ + 0.045, col('#96a091'));
  }
  const dishGroup = new THREE.Group();
  dishGroup.position.set(RDX, 1.54, RDZ);
  root.add(dishGroup);
  {
    const dg = new GeoBatch();
    const DRX = 0.72, DRZ = 0.34;
    const qd = new THREE.Quaternion().setFromEuler(new THREE.Euler(DRX, 0, DRZ));
    const bowl = new THREE.LatheGeometry([[0.02, 0], [0.10, 0.025], [0.20, 0.07], [0.30, 0.135], [0.39, 0.22]].map(([r, y]) => new THREE.Vector2(r, y)), 24);
    dg.add(bowl, col('#d8cbb0'), { rx: DRX, rz: DRZ });
    const rimG = new THREE.TorusGeometry(0.395, 0.019, 6, 30); rimG.rotateX(Math.PI / 2); rimG.translate(0, 0.22, 0);
    dg.add(rimG, col('#c95f2a'), { rx: DRX, rz: DRZ });
    const feedG = new THREE.CylinderGeometry(0.012, 0.016, 0.42, 8); feedG.translate(0, 0.42, 0);
    dg.add(feedG, col('#3d5456'), { rx: DRX, rz: DRZ });
    const tipG = new THREE.SphereGeometry(0.036, 10, 8); tipG.translate(0, 0.64, 0);
    dg.add(tipG, col('#ffb35c'), { rx: DRX, rz: DRZ });
    // 三根馈源支杆（先按碟面局部坐标建，再一起旋转）
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU + 0.4;
      const A = new THREE.Vector3(Math.cos(a) * 0.31, 0.15, Math.sin(a) * 0.31);
      const B = new THREE.Vector3(0, 0.54, 0);
      const dv = B.clone().sub(A);
      const ql = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dv.clone().normalize());
      const mid = A.clone().add(B).multiplyScalar(0.5).applyQuaternion(qd);
      dg.add(new THREE.CylinderGeometry(0.009, 0.009, dv.length(), 5), col('#3d5456'), {
        q: qd.clone().multiply(ql), x: mid.x, y: mid.y, z: mid.z,
      });
    }
    const dishMesh = dg.build(mDouble);
    dishGroup.add(dishMesh);
  }

  // =========================================================================
  // 管线 / 卧罐 / 阀门 / 散热片
  // =========================================================================
  {
    // 卧罐（奶油色 + 橙箍）
    const TKX = 1.17, TKZ = 0.10;
    add('enamel', new THREE.CylinderGeometry(0.21, 0.21, 0.62, 18), col('#d8cbb0'), { x: TKX, y: 0.35, z: TKZ, rz: Math.PI / 2 });
    for (const bx of [1.02, 1.35]) tor('enamel', 0.218, 0.022, bx, 0.35, TKZ, col('#c95f2a'), { ry: Math.PI / 2 }, 28);
    sph('enamel', 0.21, TKX - 0.31, 0.35, TKZ, col('#d8cbb0'), { sx: 0.42 });
    sph('enamel', 0.21, TKX + 0.31, 0.35, TKZ, col('#d8cbb0'), { sx: 0.42 });
    for (const sx of [1.0, 1.34]) box('matte', 0.09, 0.23, 0.42, sx, 0.02, TKZ, col('#143c40'));
    cyl('metal', 0.055, 0.065, 0.085, TKX + 0.02, 0.54, TKZ, col('#42595c'), 12);
    hazardBand(0.95, 1.38, 0.255, 0.33, 0.322, 6);
    // 立式小罐（右侧）
    cyl('enamel', 0.145, 0.16, 0.6, 2.42, 0.08, 0.02, col('#d8cbb0'), 16);
    cyl('enamel', 0.148, 0.148, 0.07, 2.42, 0.38, 0.02, col('#c95f2a'), 16);
    cyl('enamel', 0.12, 0.16, 0.07, 2.42, 0.68, 0.02, col('#1c5b5f'), 16);
    for (let i = 0; i < 3; i++) box('matte', 0.06, 0.08, 0.06, 2.42 + (i - 1) * 0.11, 0.01, 0.02 + (i - 1) * 0.06, col('#123a3e'));
    // 散热片（右后）
    box('matte', 0.52, 0.42, 0.08, 1.82, 0.08, -0.10, col('#123a3e'));
    for (let i = 0; i < 8; i++) box('metal', 0.022, 0.36, 0.2, 1.6 + i * 0.065, 0.11, -0.05, col('#2a4d50'));
    add('emit', new THREE.BoxGeometry(0.42, 0.28, 0.012), col('#c45f26'), { x: 1.82, y: 0.29, z: -0.035 });
    // 细烟道管：冷却塔 → 主车间
    pipe('metal', [0.78, 1.02, -0.66], [0.5, 1.02, -0.46], 0.048, col('#1c5b5f'));
    pipe('metal', [0.5, 1.02, -0.46], [0.44, 1.02, -0.3], 0.048, col('#1c5b5f'));
    sph('metal', 0.062, 0.78, 1.02, -0.66, col('#1c5b5f'));
    sph('metal', 0.062, 0.5, 1.02, -0.46, col('#1c5b5f'));
    // 主车间 → 罐
    pipe('metal', [0.94, 0.34, 0.26], [1.02, 0.34, 0.16], 0.04, col('#b06a3c'));
    // 地脚主管 + 阀轮
    pipe('metal', [-1.34, 0.10, 0.72], [-0.58, 0.10, 0.72], 0.036, col('#3d5456'));
    cyl('metal', 0.028, 0.032, 0.26, -1.18, 0.1, 0.72, col('#3d5456'), 8);
    tor('enamel', 0.076, 0.017, -1.18, 0.39, 0.72, col('#c95f2a'), {}, 24);
    for (let i = 0; i < 3; i++) add('enamel', new THREE.BoxGeometry(0.14, 0.014, 0.014), col('#c95f2a'), { x: -1.18, y: 0.39, z: 0.72, rz: (i * Math.PI) / 3 });
    sph('metal', 0.024, -1.18, 0.39, 0.72, col('#d8cbb0'));
    // 第二个阀轮（罐旁）
    pipe('metal', [1.22, 0.34, 0.24], [1.22, 0.62, 0.24], 0.032, col('#3d5456'));
    tor('enamel', 0.06, 0.015, 1.22, 0.66, 0.24, col('#c95f2a'), { rx: Math.PI / 2 }, 20);
    for (let i = 0; i < 3; i++) add('enamel', new THREE.BoxGeometry(0.11, 0.012, 0.012), col('#c95f2a'), { x: 1.22, y: 0.66, z: 0.24, rz: (i * Math.PI) / 3 });
    // 车间接管
    pipe('metal', [-0.62, 0.34, 0.72], [-0.52, 0.34, 0.44], 0.04, col('#b06a3c'));
    sph('metal', 0.05, -0.62, 0.34, 0.72, col('#b06a3c'));
  }

  // =========================================================================
  // 玻璃管 + 线圈机器（裂解/绕线机）
  // =========================================================================
  const GMX = -0.84, GMZ = 0.99;
  {
    box('matte', 0.66, 0.07, 0.42, GMX, 0.015, GMZ, col('#0f3336'));
    box('enamel', 0.62, 0.34, 0.36, GMX, 0.07, GMZ, col('#1c5b5f'));
    box('enamel', 0.65, 0.055, 0.39, GMX, 0.40, GMZ, col('#d8cbb0'));
    box('matte', 0.56, 0.27, 0.02, GMX, 0.095, GMZ + 0.185, col('#0e3236'));
    // 旋钮 + 指示灯
    for (let i = 0; i < 3; i++) {
      cylZ('enamel', 0.027, 0.032, GMX + 0.16 + i * 0.055, 0.135, GMZ + 0.2, col(i === 0 ? '#c95f2a' : '#d8cbb0'), 10);
      sph('emit', 0.012, GMX + 0.16 + i * 0.055, 0.2, GMZ + 0.2, col(i === 0 ? '#ffb35c' : i === 1 ? '#8df4ea' : '#ffd28c'));
    }
    hazardBand(GMX - 0.3, GMX + 0.3, 0.025, 0.07, GMZ + 0.198, 8);
    // 三根玻璃管（外层为 additive 玻璃，内芯发光）
    const tubeX = [GMX - 0.185, GMX, GMX + 0.185];
    const tubeCols = ['#a9fff2', '#ffb35c', '#b9fff5'];
    for (let i = 0; i < 3; i++) {
      const tx = tubeX[i];
      add('glow', new THREE.CylinderGeometry(0.052, 0.052, 0.43, 14, 1, true), col(i === 1 ? '#ffb35c' : '#7de6e0'), { x: tx, y: 0.665, z: GMZ - 0.01 });
      add('emit', new THREE.CylinderGeometry(0.013, 0.017, 0.335, 7), col(tubeCols[i]), { x: tx, y: 0.655, z: GMZ - 0.01 });
      add('emit', new THREE.SphereGeometry(0.022, 8, 6), col(tubeCols[i]), { x: tx, y: 0.47 + i * 0.03, z: GMZ - 0.01 });
      cyl('metal', 0.058, 0.062, 0.05, tx, 0.455, GMZ - 0.01, col('#2c4548'), 12);
      cyl('metal', 0.056, 0.06, 0.045, tx, 0.875, GMZ - 0.01, col('#2c4548'), 12);
      sph('metal', 0.03, tx, 0.93, GMZ - 0.01, col(i === 1 ? '#c95f2a' : '#d8cbb0'));
      pipe('metal', [tx, 0.94, GMZ - 0.01], [tx + (i - 1) * 0.05, 1.0, GMZ - 0.08], 0.012, col('#54696b'), 6);
    }
    // 铜线圈（右侧）
    cylX('metal', 0.024, 0.26, GMX + 0.42, 0.52, GMZ + 0.02, col('#b06a3c'), 10);
    for (let i = 0; i < 4; i++) tor('enamel', 0.072, 0.021, GMX + 0.36 + i * 0.045, 0.52, GMZ + 0.02, col('#b06235'), { ry: Math.PI / 2 }, 24);
    box('metal', 0.035, 0.2, 0.09, GMX + 0.32, 0.42, GMZ + 0.02, col('#3d5456'));
    pipe('metal', [GMX + 0.42, 0.52, GMZ + 0.02], [GMX + 0.3, 0.64, GMZ - 0.12], 0.016, col('#b06a3c'), 6);
  }
  // 仪表盘面 + 动态指针
  const gaugeMat = new THREE.MeshBasicMaterial({ map: track(makeGaugeTex()), transparent: true, toneMapped: false });
  const gauges = [
    { x: GMX - 0.185, y: 0.265, z: GMZ + 0.202, r: 0.093, ph: 0.3, amp: 0.42, sp: 0.85 },
    { x: GMX - 0.015, y: 0.245, z: GMZ + 0.202, r: 0.066, ph: 1.7, amp: 0.55, sp: 1.25 },
    { x: 1.17, y: 0.455, z: 0.325, r: 0.085, ph: 2.6, amp: 0.36, sp: 0.62 },
  ];
  const needleMat = new THREE.MeshBasicMaterial({ color: 0x1a2625, toneMapped: false });
  const needleGeo = new THREE.BoxGeometry(0.012, 0.105, 0.008);
  needleGeo.translate(0, 0.038, 0);
  const needles = [];
  for (const G of gauges) {
    const gm = new THREE.Mesh(new THREE.CircleGeometry(G.r, 28), gaugeMat);
    gm.position.set(G.x, G.y, G.z);
    root.add(gm);
    const nd = new THREE.Mesh(needleGeo, needleMat);
    nd.position.set(G.x, G.y, G.z + 0.008);
    nd.scale.setScalar(G.r / 0.11);
    root.add(nd);
    needles.push({ mesh: nd, ph: G.ph, amp: G.amp, sp: G.sp });
  }

  // =========================================================================
  // 变压器 + 小锡（睡猫）+ 散热器
  // =========================================================================
  const TRX = -1.56, TRZ = 1.0;
  {
    box('matte', 0.58, 0.06, 0.48, TRX, 0.015, TRZ, col('#173f43'));
    box('enamel', 0.40, 0.38, 0.28, TRX, 0.07, TRZ, col('#1e4f53'));
    box('matte', 0.45, 0.05, 0.32, TRX, 0.44, TRZ, col('#0f3033'));
    for (let i = 0; i < 5; i++) {
      box('metal', 0.055, 0.27, 0.022, TRX - 0.235, 0.115, TRZ - 0.11 + i * 0.055, col('#2a4d50'));
      box('metal', 0.055, 0.27, 0.022, TRX + 0.235, 0.115, TRZ - 0.11 + i * 0.055, col('#2a4d50'));
    }
    // 警示菱形
    add('enamel', new THREE.CircleGeometry(0.078, 4), col('#e2b33e'), { x: TRX - 0.09, y: 0.27, z: TRZ + 0.146, rz: Math.PI / 4 });
    add('matte', new THREE.BoxGeometry(0.022, 0.075, 0.01), col('#0d2426'), { x: TRX - 0.09, y: 0.27, z: TRZ + 0.154, rz: -0.28 });
    add('matte', new THREE.BoxGeometry(0.022, 0.026, 0.01), col('#0d2426'), { x: TRX - 0.09, y: 0.232, z: TRZ + 0.154 });
    // 绝缘瓷瓶 ×3
    for (let i = 0; i < 3; i++) {
      const ix = TRX - 0.12 + i * 0.12;
      for (let k = 0; k < 2; k++) cyl('enamel', 0.03, 0.036, 0.032, ix, 0.49 + k * 0.038, TRZ - 0.045, col('#d8cbb0'), 10);
      sph('metal', 0.025, ix, 0.60, TRZ - 0.045, col('#b06a3c'));
      pipe('metal', [ix, 0.61, TRZ - 0.045], [ix + 0.02, 0.75, TRZ - 0.14], 0.01, col('#6d7b74'), 5);
    }
    // 变压器顶的暖色小垫 / 指示
    box('matte', 0.3, 0.024, 0.2, TRX + 0.02, 0.485, TRZ + 0.03, col('#b65529'));
    // —— 小锡：睡在变压器顶上的磁绒猫（彩蛋，暗色剪影 + 炉光勾边）——
    const CXc = TRX + 0.02, CYc = 0.53, CZc = TRZ + 0.03;
    const catBody = col('#122322'), catPatch = col('#c9bfa8'), catStripe = col('#344844');
    sph('matte', 1, CXc + 0.03, CYc + 0.085, CZc, catBody, { sx: 0.145, sy: 0.098, sz: 0.115 });
    sph('matte', 1, CXc - 0.10, CYc + 0.11, CZc + 0.035, catBody, { sx: 0.075, sy: 0.068, sz: 0.07 });
    // 耳朵
    add('matte', new THREE.ConeGeometry(0.028, 0.07, 4), catBody, { x: CXc - 0.135, y: CYc + 0.185, z: CZc + 0.035, rz: 0.2 });
    add('matte', new THREE.ConeGeometry(0.028, 0.07, 4), catBody, { x: CXc - 0.063, y: CYc + 0.19, z: CZc + 0.035, rz: -0.18 });
    // 脸颊 / 胸口白
    sph('matte', 1, CXc - 0.138, CYc + 0.092, CZc + 0.08, catPatch, { sx: 0.038, sy: 0.03, sz: 0.028 });
    sph('matte', 1, CXc - 0.045, CYc + 0.065, CZc + 0.1, catPatch, { sx: 0.05, sy: 0.045, sz: 0.03 });
    // 尾巴：从身后绕到前面
    const tailCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(CXc + 0.13, CYc + 0.09, CZc - 0.02),
      new THREE.Vector3(CXc + 0.2, CYc + 0.10, CZc + 0.06),
      new THREE.Vector3(CXc + 0.22, CYc + 0.05, CZc + 0.14),
      new THREE.Vector3(CXc + 0.14, CYc + 0.035, CZc + 0.15),
    ]);
    add('matte', new THREE.TubeGeometry(tailCurve, 16, 0.017, 5, false), catBody);
    // 前爪
    sph('matte', 1, CXc - 0.135, CYc + 0.045, CZc + 0.115, catBody, { sx: 0.045, sy: 0.025, sz: 0.03 });
    sph('matte', 1, CXc - 0.06, CYc + 0.035, CZc + 0.13, catBody, { sx: 0.05, sy: 0.024, sz: 0.03 });
    // 背上的银灰虎斑（几道浅纹）
    for (let i = 0; i < 3; i++) sph('matte', 1, CXc - 0.02 + i * 0.052, CYc + 0.17, CZc - 0.01, catStripe, { sx: 0.018, sy: 0.012, sz: 0.06 });
    // 暖气管：横在猫后面，喷一点橙光
    add('enamel', new THREE.CylinderGeometry(0.045, 0.045, 0.96, 12), col('#9a4a26'), { x: TRX + 0.04, y: 0.42, z: TRZ - 0.26, rz: Math.PI / 2 });
    for (const bx of [TRX - 0.28, TRX + 0.3]) tor('metal', 0.05, 0.014, bx, 0.42, TRZ - 0.26, col('#41575a'), { ry: Math.PI / 2 }, 16);
    box('emit', 0.5, 0.012, 0.016, TRX + 0.04, 0.462, TRZ - 0.215, col('#ff9443'));
  }
  // 散热器（左前，与变压器错开半格）
  {
    box('matte', 0.46, 0.36, 0.1, -2.12, 0.08, 0.83, col('#103538'));
    for (let i = 0; i < 7; i++) box('metal', 0.025, 0.3, 0.15, -2.33 + i * 0.068, 0.11, 0.88, col('#2a4d50'));
    add('emit', new THREE.BoxGeometry(0.34, 0.2, 0.012), col('#a94a20'), { x: -2.12, y: 0.27, z: 0.8 });
    for (let i = 0; i < 2; i++) pipe('metal', [-2.12 + (i ? 0.12 : -0.12), 0.44, 0.83], [-2.12 + (i ? 0.12 : -0.12), 0.56, 0.75], 0.026, col('#3d5456'), 7);
  }

  // =========================================================================
  // 传送带 + 发光物料 + 出货斗
  // =========================================================================
  const CVZ = 0.98;
  {
    box('matte', 1.34, 0.055, 0.32, 0.80, 0.36, CVZ, col('#143a3e'));
    box('enamel', 1.38, 0.075, 0.038, 0.80, 0.39, CVZ + 0.165, col('#1c5b5f'));
    box('enamel', 1.38, 0.075, 0.038, 0.80, 0.39, CVZ - 0.165, col('#1c5b5f'));
    for (let i = 0; i < 7; i++) box('matte', 0.1, 0.045, 0.014, 0.22 + i * 0.19, 0.405, CVZ + 0.188, col(i % 2 ? '#e2b33e' : '#081718'));
    for (const lx of [0.2, 0.59, 0.99, 1.4]) for (const lz of [-0.11, 0.11]) box('metal', 0.045, 0.34, 0.045, lx, 0.025, CVZ + lz, col('#2a4d50'));
    for (const lx of [0.2, 1.4]) { cylZ('metal', 0.068, 0.3, lx, 0.385, CVZ, col('#3d5456'), 12); cylZ('enamel', 0.032, 0.31, lx, 0.385, CVZ, col('#c95f2a'), 10); }
    // 挡边
    box('enamel', 0.05, 0.06, 0.26, 1.445, 0.37, CVZ, col('#d8cbb0'));
    // 进料斗
    add('enamel', new THREE.CylinderGeometry(0.155, 0.095, 0.19, 12, 1, false), col('#c95f2a'), { x: 0.235, y: 0.59, z: CVZ });
    tor('enamel', 0.16, 0.02, 0.235, 0.685, CVZ, col('#d8cbb0'), { rx: Math.PI / 2 }, 24);
    add('matte', new THREE.CircleGeometry(0.135, 16), col('#2b1c12'), { x: 0.235, y: 0.69, z: CVZ, rx: -Math.PI / 2 });
    for (const lx of [0.18, 0.29]) box('metal', 0.03, 0.5, 0.03, lx, 0.06, CVZ + 0.02, col('#2a4d50'));
    // 出货斗（右侧）
    box('enamel', 0.3, 0.34, 0.36, 1.62, 0.03, CVZ, col('#1c5b5f'));
    box('enamel', 0.34, 0.05, 0.4, 1.62, 0.37, CVZ, col('#d8cbb0'));
    hazardBand(1.48, 1.76, 0.08, 0.16, CVZ + 0.185, 6);
    add('emit', new THREE.BoxGeometry(0.2, 0.02, 0.24), col('#ff9c45'), { x: 1.62, y: 0.33, z: CVZ });
    box('matte', 0.07, 0.36, 0.07, 1.48, 0.02, CVZ - 0.17, col('#123a3e'));
    for (const lx of [1.52, 1.64]) for (const lz of [-0.15, 0.15]) box('metal', 0.03, 0.16, 0.03, lx, 0.05, CVZ + lz, col('#2a4d50'));
  }
  // 皮带（动态纹理）
  const beltTex = track(makeBeltTex());
  {
    const beltMat = new THREE.MeshStandardMaterial({ map: beltTex, roughness: 0.82, metalness: 0.04 });
    const bm = new THREE.Mesh(new THREE.PlaneGeometry(1.22, 0.25), beltMat);
    bm.rotation.x = -Math.PI / 2;
    bm.position.set(0.8, 0.434, CVZ);
    root.add(bm);
  }
  // 传送带上的星核物料（InstancedMesh 5 件）
  const ITEM_N = 5;
  const itemGeo = new THREE.OctahedronGeometry(0.064, 0);
  const itemMat = new THREE.MeshBasicMaterial({ toneMapped: false });
  const itemMesh = new THREE.InstancedMesh(itemGeo, itemMat, ITEM_N);
  itemMesh.frustumCulled = false;
  {
    const ic = [new THREE.Color('#b9fff5'), new THREE.Color('#ffb45c'), new THREE.Color('#d8fff6'), new THREE.Color('#ffe0a0'), new THREE.Color('#ff9c45')];
    for (let i = 0; i < ITEM_N; i++) itemMesh.setColorAt(i, ic[i]);
    itemMesh.instanceColor.needsUpdate = true;
  }
  root.add(itemMesh);
  const _im = new THREE.Matrix4(), _iq = new THREE.Quaternion(), _ie = new THREE.Euler(), _ip = new THREE.Vector3(), _is = new THREE.Vector3(1, 1.25, 1);

  // =========================================================================
  // 货箱 / 小吊臂 / 07 号牌 / 油桶
  // =========================================================================
  {
    // 主货柜（橙）
    box('enamel', 0.62, 0.32, 0.42, 1.98, 0.05, 0.93, col('#bd5a2a'), { ry: 0.04 });
    for (let i = 0; i < 3; i++) box('enamel', 0.035, 0.31, 0.42, 1.8 + i * 0.18, 0.055, 0.935, col('#d8cbb0'), { ry: 0.04 });
    box('enamel', 0.64, 0.045, 0.44, 1.98, 0.375, 0.93, col('#1c5b5f'), { ry: 0.04 });
    box('matte', 0.12, 0.06, 0.012, 1.72, 0.13, 1.148, col('#e2b33e'));
    // 上层货柜（奶油）
    box('enamel', 0.5, 0.26, 0.36, 2.0, 0.42, 0.93, col('#d8cbb0'), { ry: -0.07 });
    box('enamel', 0.52, 0.055, 0.38, 2.0, 0.66, 0.93, col('#1c5b5f'), { ry: -0.07 });
    for (let i = 0; i < 2; i++) box('enamel', 0.04, 0.25, 0.36, 1.88 + i * 0.22, 0.42, 0.94, col('#bd5a2a'), { ry: -0.07 });
    // 侧边青货柜
    box('enamel', 0.56, 0.3, 0.38, 2.4, 0.05, 0.52, col('#1c5b5f'), { ry: -0.42 });
    for (let i = 0; i < 3; i++) box('enamel', 0.035, 0.29, 0.38, 2.22 + i * 0.17, 0.055, 0.56 - (i - 1) * 0.07, col('#d8cbb0'), { ry: -0.42 });
    box('enamel', 0.58, 0.045, 0.4, 2.4, 0.345, 0.52, col('#bd5a2a'), { ry: -0.42 });
    // 小木箱
    box('matte', 0.3, 0.24, 0.3, 2.48, 0.04, 1.2, col('#b8a47f'), { ry: 0.22 });
    box('enamel', 0.32, 0.035, 0.06, 2.48, 0.2, 1.22, col('#6c5b3e'), { ry: 0.22 });
    // 油桶
    for (const [bx, bz, cc] of [[1.5, 1.26, '#c95f2a'], [1.61, 1.33, '#d8cbb0']]) {
      cyl('enamel', 0.085, 0.085, 0.21, bx, 0.02, bz, col(cc), 14);
      tor('metal', 0.088, 0.012, bx, 0.14, bz, col('#3d5456'), { rx: Math.PI / 2 }, 18);
    }
    // 小吊臂（立在传送带与货柜之间，吊臂伸向货柜上方）
    box('matte', 0.26, 0.06, 0.26, 1.62, 0.015, 0.62, col('#143a3e'));
    box('enamel', 0.085, 1.5, 0.085, 1.62, 0.04, 0.62, col('#1c5b5f'));
    for (let i = 0; i < 5; i++) box('matte', 0.11, 0.035, 0.11, 1.62, 0.3 + i * 0.25, 0.62, col('#c95f2a'));
    box('enamel', 0.68, 0.06, 0.07, 1.96, 1.44, 0.62, col('#d8cbb0'));
    pipe('metal', [1.62, 1.55, 0.62], [1.94, 1.47, 0.62], 0.015, col('#3d5456'), 6);
    pipe('metal', [1.62, 1.6, 0.62], [1.7, 1.5, 0.62], 0.03, col('#3d5456'), 6);
    box('enamel', 0.11, 0.07, 0.13, 1.98, 1.38, 0.62, col('#c95f2a'));
  }
  // 吊着的货箱（动态，轻摆）
  const craneLoad = new THREE.Group();
  craneLoad.position.set(1.98, 1.40, 0.62);
  root.add(craneLoad);
  {
    const cg = new GeoBatch();
    cg.add(new THREE.CylinderGeometry(0.008, 0.008, 0.34, 5), col('#75827a'), { y: -0.17 });
    cg.add(new THREE.BoxGeometry(0.27, 0.22, 0.24), col('#d8cbb0'), { y: -0.45 });
    cg.add(new THREE.BoxGeometry(0.29, 0.045, 0.26), col('#1c5b5f'), { y: -0.34 });
    cg.add(new THREE.BoxGeometry(0.05, 0.2, 0.25), col('#bd5a2a'), { x: -0.08, y: -0.45 });
    cg.add(new THREE.BoxGeometry(0.05, 0.2, 0.25), col('#bd5a2a'), { x: 0.08, y: -0.45 });
    cg.add(new THREE.BoxGeometry(0.1, 0.04, 0.01), col('#e2b33e'), { y: -0.41, z: 0.125 });
    craneLoad.add(cg.build(mEnamel));
  }
  // 07 号码头牌（挂在小吊臂立柱上）
  {
    box('matte', 0.3, 0.3, 0.04, 1.62, 0.86, 0.678, col('#103538'));
    const sm = new THREE.Mesh(new THREE.PlaneGeometry(0.27, 0.27), new THREE.MeshBasicMaterial({ map: track(makeSign07Tex()), toneMapped: false }));
    sm.position.set(1.62, 1.01, 0.702);
    root.add(sm);
  }

  // =========================================================================
  // 冰晶 / 雪堆 / 冰凌 / 霜雾
  // =========================================================================
  function iceCluster(cx, cz, n, maxH, spread, seed) {
    const r = makeRng(seed);
    for (let i = 0; i < n; i++) {
      const a = r() * TAU, rr = r() * spread;
      const h = maxH * (0.35 + 0.65 * r());
      const rad = h * (0.16 + 0.12 * r());
      const cc = col('#3f8f9c').lerp(col('#b9e9e5'), 0.25 + 0.65 * r());
      add('ice', new THREE.ConeGeometry(rad, h, r() < 0.4 ? 6 : 5, 1), cc, {
        x: cx + Math.cos(a) * rr, y: h * 0.44 + 0.01, z: cz + Math.sin(a) * rr,
        rx: (r() - 0.5) * 0.5, rz: (r() - 0.5) * 0.5, ry: r() * TAU, flat: true,
      });
    }
  }
  iceCluster(-2.42, 1.12, 7, 0.66, 0.26, 11);
  iceCluster(-1.55, 1.38, 5, 0.34, 0.22, 12);
  iceCluster(2.62, 0.12, 6, 0.56, 0.24, 13);
  iceCluster(2.2, -1.08, 6, 0.5, 0.25, 14);
  iceCluster(0.55, 1.48, 4, 0.24, 0.18, 15);
  iceCluster(-2.66, -0.3, 5, 0.66, 0.24, 16);
  iceCluster(1.2, -1.3, 4, 0.3, 0.2, 17);
  // 台缘的碎雪岩块（低模多面体，小而克制）
  function snowRock(cx, cz, r, seed) {
    const rr = makeRng(seed);
    for (let i = 0; i < 2; i++) {
      const cc = col('#b8e2dd').lerp(col('#7fb7ba'), rr() * 0.8);
      add('ice', new THREE.DodecahedronGeometry(r * (0.6 + 0.55 * rr()), 0), cc, {
        x: cx + (rr() - 0.5) * r * 1.3, y: r * 0.25, z: cz + (rr() - 0.5) * r * 1.6,
        sy: 0.55, ry: rr() * 6.28, rx: (rr() - 0.5) * 0.4, rz: (rr() - 0.5) * 0.4, flat: true,
      });
    }
  }
  snowRock(-2.42, 1.02, 0.14, 31);
  snowRock(-1.6, 1.35, 0.10, 32);
  snowRock(-0.6, 1.40, 0.10, 33);
  snowRock(0.7, 1.42, 0.09, 34);
  snowRock(1.9, 1.31, 0.11, 35);
  snowRock(2.7, 0.38, 0.12, 36);
  snowRock(-2.68, -0.42, 0.13, 37);
  snowRock(1.15, -1.3, 0.10, 38);
  // 前缘冰凌
  {
    const r = makeRng(919);
    for (let i = 0; i < 10; i++) {
      const x = -1.75 + i * 0.19 + (r() - 0.5) * 0.08;
      const z = 1.37 - Math.abs(x + 0.3) * 0.06 + 0.04;
      const h = 0.09 + r() * 0.14;
      add('ice', new THREE.ConeGeometry(0.02 + r() * 0.014, h, 5, 1), col('#8acbd0'), { x, y: -h * 0.42, z, rx: Math.PI, flat: true });
    }
  }
  // 霜雾（柔光 sprite，贴地）
  const fogMat = new THREE.SpriteMaterial({ map: texCloud, color: 0xa8e1df, transparent: true, opacity: 0.20, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false });
  for (const [fx, fy, fz, fw, fh] of [[-2.1, 0.28, 1.05, 1.5, 0.62], [-0.6, 0.2, 1.42, 1.7, 0.55], [1.5, 0.25, 1.3, 1.5, 0.6], [2.55, 0.3, 0.6, 1.0, 0.6]]) {
    const sp = new THREE.Sprite(fogMat);
    sp.position.set(fx, fy, fz);
    sp.scale.set(fw, fh, 1);
    root.add(sp);
  }

  // =========================================================================
  // 灯串 / 壁灯 / 信标（发光点，合并为一个 Points）
  // =========================================================================
  const glowPts = [];   // { x,y,z, c:[r,g,b], s, ph }
  const warm = [1.0, 0.70, 0.36], warmPale = [1.0, 0.84, 0.58], warmHot = [1.0, 0.55, 0.24], cool = [0.55, 0.95, 0.90];
  const pushGlow = (x, y, z, c, s, ph = 0) => glowPts.push({ x, y, z, c, s, ph });

  function sagPts(p0, p1, sag, n) {
    const out = [];
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      out.push([lerp(p0[0], p1[0], u), lerp(p0[1], p1[1], u) - sag * 4 * u * (1 - u), lerp(p0[2], p1[2], u)]);
    }
    return out;
  }
  function wire(pts) {
    const g = new THREE.BufferGeometry().setFromPoints(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
    const m = new THREE.LineBasicMaterial({ color: 0xc6cfb9, transparent: true, opacity: 0.30, depthWrite: false, toneMapped: false, fog: false });
    const l = new THREE.Line(g, m);
    l.frustumCulled = false;
    root.add(l);
  }
  {
    const s1 = sagPts([-1.95, 2.32, 0.24], [-1.16, 1.92, -0.02], 0.15, 26);
    wire(s1);
    for (let i = 0; i < 5; i++) {
      const p = s1[Math.round(3 + i * 4.4)];
      if (!p) continue;
      pushGlow(p[0], p[1] - 0.022, p[2], i % 3 === 1 ? warmPale : warm, 0.052, i * 1.7);
    }
    const s2 = sagPts([0.60, 1.13, 0.32], [2.36, 1.48, -0.44], 0.30, 36);
    wire(s2);
    for (let i = 0; i < 10; i++) {
      const p = s2[Math.round(3 + i * 3.2)];
      if (!p) continue;
      pushGlow(p[0], p[1] - 0.022, p[2], i % 2 ? warm : warmPale, 0.05, i * 2.3 + 0.4);
    }
  }
  // 原子塔顶灯 / 十字星 / 吊臂顶灯 / 配电箱指示灯
  pushGlow(TX, 2.125, TZ, [1.0, 0.78, 0.5], 0.10, 0.3);
  pushGlow(TX, 2.37, TZ, [0.72, 1.0, 0.94], 0.055, 2.2);
  pushGlow(1.62, 1.64, 0.62, [1.0, 0.55, 0.26], 0.085, 1.1);
  pushGlow(RDX, 1.46, RDZ, [0.7, 1.0, 0.95], 0.055, 0.7);
  pushGlow(TRX - 0.09, 0.34, TRZ + 0.17, [1.0, 0.58, 0.25], 0.05, 1.8);
  pushGlow(1.62, 0.4, CVZ + 0.06, [1.0, 0.62, 0.3], 0.07, 0.9);
  // 门两侧壁灯 / 灯柱灯泡
  pushGlow(-0.60, 0.615, 0.56, warmHot, 0.11, 0.2);
  pushGlow(0.02, 0.615, 0.56, warmHot, 0.11, 1.4);
  pushGlow(-0.36, 1.285, 1.03, warmHot, 0.17, 0.6);
  pushGlow(1.5, 0.9, 1.02, warmHot, 0.15, 1.9);
  pushGlow(0.30, 1.93, -0.09, warm, 0.06, 0.5);
  pushGlow(-1.14, 1.93, -0.09, warm, 0.06, 1.4);
  // 塔窗边的漏光点
  pushGlow(-0.95, 0.78, 0.55, warm, 0.1, 1.2);
  pushGlow(-1.85, 0.53, 0.46, warm, 0.07, 2.1);
  // 玻璃管冷光
  pushGlow(GMX - 0.185, 0.7, GMZ + 0.06, cool, 0.14, 0.2);
  pushGlow(GMX + 0.185, 0.72, GMZ + 0.06, cool, 0.12, 1.6);
  pushGlow(GMX, 0.66, GMZ + 0.06, warm, 0.1, 2.7);

  // 灯柱 A / B（几何）
  function lampPost(x, z, poleH, armZ, bulbY) {
    cyl('matte', 0.07, 0.1, 0.09, x, 0.02, z, col('#123a3e'), 12);
    cyl('metal', 0.018, 0.026, poleH, x, 0.09, z, col('#3e5558'), 8);
    pipe('metal', [x, 0.09 + poleH, z], [x, 0.09 + poleH + 0.11, z - 0.16], 0.017, col('#3e5558'));
    pipe('metal', [x, 0.09 + poleH + 0.11, z - 0.16], [x, 0.09 + poleH + 0.06, armZ], 0.017, col('#3e5558'));
    add('enamel', new THREE.CylinderGeometry(0.022, 0.10, 0.085, 14, 1, true), col('#1c5b5f'), { x, y: 0.09 + poleH + 0.035, z: armZ });
    sph('emit', 0.036, x, bulbY, armZ, col('#ffd697'));
  }
  lampPost(-0.36, 1.34, 1.27, 1.03, 1.29);
  lampPost(1.5, 1.28, 0.9, 1.02, 0.9);

  // —— 发光点对象 ——
  const diaGlowMat = new THREE.ShaderMaterial({
    vertexShader: GLOW_POINT_VERT, fragmentShader: GLOW_POINT_FRAG,
    transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, toneMapped: false,
    uniforms: { uTime, uProj, uTwinkle: { value: 0.5 }, uOpacity: { value: 1 }, uSizeMul: { value: 0.7 } },
  });
  {
    const g = makeGlowPoints(glowPts.map((p) => new THREE.Vector3(p.x, p.y, p.z)), glowPts.map((p) => p.c), glowPts.map((p) => p.s), glowPts.map((p) => p.ph));
    const pts = new THREE.Points(g, diaGlowMat);
    pts.frustumCulled = false;
    pts.renderOrder = 6;
    root.add(pts);
  }

  // —— 灯罩 / 灯柱的柔光晕（sprite）——
  const haloSpriteMat = new THREE.SpriteMaterial({ map: texRadial, color: 0xffa85c, transparent: true, opacity: 0.42, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false });
  for (const [hx, hy, hz, hs] of [[-0.36, 1.28, 1.04, 0.95], [1.5, 0.9, 1.03, 0.8], [-0.30, 0.47, 0.62, 1.0], [TX, 2.58, TZ + 0.02, 1.2]]) {
    const sp = new THREE.Sprite(haloSpriteMat);
    sp.position.set(hx, hy, hz);
    sp.scale.set(hs, hs, 1);
    sp.renderOrder = 5;
    root.add(sp);
  }
  const coolHaloMat = new THREE.SpriteMaterial({ map: texRadial, color: 0x7fe9e2, transparent: true, opacity: 0.30, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false });
  for (const [hx, hy, hz, hs] of [[GMX, 0.7, GMZ + 0.03, 0.7], [RDX, 1.36, RDZ, 0.5]]) {
    const sp = new THREE.Sprite(coolHaloMat);
    sp.position.set(hx, hy, hz);
    sp.scale.set(hs, hs, 1);
    sp.renderOrder = 5;
    root.add(sp);
  }

  // —— 地面暖光 / 冷光池（additive plane，贴在地台上）——
  function lightPool(x, z, sx, sz, color, opacity) {
    const mat = new THREE.MeshBasicMaterial({ map: texRadial, color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.03, z);
    m.scale.set(sx, sz, 1);
    m.renderOrder = 2;
    root.add(m);
  }
  lightPool(-0.30, 0.92, 1.25, 0.72, 0xff9a4d, 0.5);
  lightPool(-1.0, 0.86, 1.25, 0.55, 0xff9a4d, 0.42);
  lightPool(-0.36, 1.12, 1.15, 0.78, 0xffa95a, 0.5);
  lightPool(1.5, 1.02, 1.05, 0.68, 0xff9a4d, 0.42);
  lightPool(1.95, 1.0, 0.9, 0.62, 0xff9a4d, 0.28);
  lightPool(-1.56, 1.06, 0.7, 0.48, 0xff9a4d, 0.36);
  lightPool(GMX, 0.98, 0.78, 0.5, 0x6fe3dd, 0.30);
  lightPool(0.8, 1.06, 1.3, 0.42, 0xffb066, 0.16);

  // —— 点光源（挂在 root 下，随台地缩放；强度在 applyLayout 里按尺度重算）——
  const pointLightsSpec = [
    { color: 0xff9b52, x: -0.32, y: 0.95, z: 1.18, i: 11.0, d: 3.2 },
    { color: 0xffa95c, x: 1.42, y: 0.76, z: 1.12, i: 7.5, d: 2.6 },
    { color: 0xff8f47, x: -1.5, y: 0.68, z: 1.12, i: 4.6, d: 1.9 },
    { color: 0x79eee6, x: GMX, y: 0.68, z: 1.12, i: 5.5, d: 2.0 },
  ];
  const pointLights = pointLightsSpec.map((sp) => {
    const l = new THREE.PointLight(sp.color, sp.i, sp.d, 2);
    l.position.set(sp.x, sp.y, sp.z);
    root.add(l);
    return { light: l, spec: sp };
  });

  // =========================================================================
  // 蒸汽粒子（冷却塔 / 烟囱 / 小排气管）
  // =========================================================================
  const STEAM_N = 84;
  const steamGeo = new THREE.BufferGeometry();
  {
    const pos = new Float32Array(STEAM_N * 3), sz = new Float32Array(STEAM_N), al = new Float32Array(STEAM_N), cc = new Float32Array(STEAM_N * 3);
    steamGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    steamGeo.setAttribute('aSize', new THREE.BufferAttribute(sz, 1));
    steamGeo.setAttribute('aAlpha', new THREE.BufferAttribute(al, 1));
    steamGeo.setAttribute('aColor', new THREE.BufferAttribute(cc, 3));
  }
  const steamMat = new THREE.ShaderMaterial({
    vertexShader: STEAM_VERT, fragmentShader: STEAM_FRAG, transparent: true, depthWrite: false, depthTest: true,
    blending: THREE.NormalBlending, toneMapped: false,
    uniforms: { uProj, uMap: { value: texPuffMap }, uSizeMul: { value: 0.7 } },
  });
  const steamPts = new THREE.Points(steamGeo, steamMat);
  steamPts.frustumCulled = false;
  steamPts.renderOrder = 4;
  root.add(steamPts);
  const steamState = [];
  {
    const r = makeRng(313);
    const emitters = [
      { x: 0.78, y: 1.45, z: -0.66, n: 38, s: 1.0, drift: 0.055 },
      { x: 1.38, y: 1.86, z: -0.94, n: 30, s: 0.94, drift: 0.075 },
      { x: 1.68, y: 0.88, z: -0.72, n: 12, s: 0.55, drift: 0.03 },
      { x: 0.36, y: 1.38, z: -0.2, n: 10, s: 0.5, drift: 0.02 },
    ];
    let k = 0;
    for (const e of emitters) {
      for (let i = 0; i < e.n; i++) {
        const life = 2.4 + r() * 2.8;
        steamState.push({
          ex: e.x + (r() - 0.5) * 0.12, ey: e.y + (r() - 0.5) * 0.04, ez: e.z + (r() - 0.5) * 0.12,
          vy: 0.15 + r() * 0.16, drift: e.drift + (r() - 0.5) * 0.04, ph: r() * TAU,
          life, age: r() * life, s0: (0.26 + r() * 0.22) * e.s, spin: (r() - 0.5) * 0.7, k: k,
        });
        k++;
      }
    }
    const cc = steamGeo.getAttribute('aColor');
    for (let i = 0; i < STEAM_N; i++) {
      const warmish = i >= 62;
      cc.setXYZ(i, warmish ? 0.98 : 0.9, warmish ? 0.94 : 0.97, warmish ? 0.9 : 0.95);
    }
  }

  // =========================================================================
  // 飘雪 / 光尘（局部空间，JS 更新）
  // =========================================================================
  const MOTE_N = 46;
  const motesGeo = makeGlowPoints(
    Array.from({ length: MOTE_N }, () => new THREE.Vector3(0, 0, 0)),
    Array.from({ length: MOTE_N }, (_, i) => (i % 5 === 0 ? [1.0, 0.78, 0.5] : [0.62, 0.9, 0.92])),
    Array.from({ length: MOTE_N }, (_, i) => 0.018 + (i % 4) * 0.008),
    Array.from({ length: MOTE_N }, (_, i) => i * 1.31),
  );
  const motesPts = new THREE.Points(motesGeo, diaGlowMat);
  motesPts.frustumCulled = false;
  motesPts.renderOrder = 6;
  root.add(motesPts);
  const moteState = [];
  {
    const r = makeRng(505);
    for (let i = 0; i < MOTE_N; i++) {
      moteState.push({ x: -2.9 + r() * 5.9, y: 0.15 + r() * 2.7, z: -1.2 + r() * 2.8, sp: 0.035 + r() * 0.045, ph: r() * TAU, sw: 0.05 + r() * 0.1 });
    }
  }

  // =========================================================================
  // 管中气泡（玻璃管机）
  // =========================================================================
  const BUB_N = 9;
  const bubGeo = makeGlowPoints(
    Array.from({ length: BUB_N }, () => new THREE.Vector3(0, 0, 0)),
    Array.from({ length: BUB_N }, (_, i) => (i % 3 === 1 ? [1.0, 0.72, 0.4] : [0.68, 0.96, 0.92])),
    Array.from({ length: BUB_N }, () => 0.045),
    Array.from({ length: BUB_N }, (_, i) => i * 2.1),
  );
  const bubPts = new THREE.Points(bubGeo, diaGlowMat);
  bubPts.frustumCulled = false;
  bubPts.renderOrder = 6;
  root.add(bubPts);

  // =========================================================================
  // 合批并建 mesh
  // =========================================================================
  B.ice.addRaw(rawIce.p, rawIce.n, rawIce.c);
  B.matte.addRaw(rawMatte.p, rawMatte.n, rawMatte.c);
  const builtMeshes = [];
  function buildMesh(batch, mat, order = 0) {
    const m = batch.build(mat);
    m.renderOrder = order;
    root.add(m);
    builtMeshes.push(m);
    return m;
  }
  buildMesh(B.matte, mMatte);
  buildMesh(B.enamel, mEnamel);
  buildMesh(B.metal, mMetal);
  buildMesh(B.double, mDouble);
  buildMesh(B.emit, mEmit);
  buildMesh(B.glow, mGlow, 3);
  buildMesh(B.ice, mIce);

  // =========================================================================
  // 每帧更新
  // =========================================================================
  function update(dt, t, ms) {
    const at = t * ms;              // 自动运动时间（低运动模式减速）
    const dta = dt * ms;

    // 原子徽记
    atomGroup.rotation.y = Math.sin(at * 0.21) * 0.22;
    atomGroup.rotation.z = Math.sin(at * 0.16 + 0.4) * 0.03;
    for (let i = 0; i < 3; i++) {
      atomRings[i].rotation.z = atomRings[i].userData.base + Math.sin(at * 0.30 + i * 1.3) * 0.05;
      const a = at * 0.62 + i * 2.1;
      atomElectrons[i].position.set(Math.cos(a) * 0.46, Math.sin(a) * 0.46, 0);
    }
    atomNucleus.scale.setScalar(1 + 0.09 * Math.sin(at * 2.1));
    atomGlow.material.opacity = 0.56 + 0.1 * Math.sin(at * 2.1 + 0.6);
    atomGlow.scale.setScalar(0.95 + 0.08 * Math.sin(at * 1.6));

    // 雷达
    dishGroup.rotation.y = Math.sin(at * 0.23) * 0.55;
    dishGroup.rotation.x = Math.sin(at * 0.17 + 1.0) * 0.06;

    // 吊载轻摆
    craneLoad.rotation.z = Math.sin(at * 0.55 + 0.3) * 0.026;
    craneLoad.rotation.x = Math.sin(at * 0.42) * 0.012;

    // 传送带纹理 & 物料
    beltTex.offset.x = (at * 0.075) % 1;
    for (let i = 0; i < ITEM_N; i++) {
      const u = (at * 0.085 + i / ITEM_N) % 1;
      const x = 0.25 + u * 1.17;
      const y = 0.472 + 0.012 * Math.sin(at * 2.6 + i * 1.9);
      _ip.set(x, y, CVZ - 0.02 + Math.sin(i * 2.3) * 0.05);
      _ie.set(0.25, at * 0.5 + i, 0.18 + Math.sin(at * 1.7 + i) * 0.15);
      _iq.setFromEuler(_ie);
      _im.compose(_ip, _iq, _is);
      itemMesh.setMatrixAt(i, _im);
    }
    itemMesh.instanceMatrix.needsUpdate = true;

    // 仪表指针
    for (const n of needles) {
      n.mesh.rotation.z = -0.7 + Math.sin(at * n.sp + n.ph) * n.amp + Math.sin(at * n.sp * 2.7 + n.ph * 2) * 0.06;
    }

    // 玻璃管：呼吸 / 闪烁
    mGlow.opacity = 0.38 + 0.07 * Math.sin(at * 2.2) + 0.03 * Math.sin(at * 5.7 + 1.1);

    // 点光源轻微摇曳
    for (const p of pointLights) {
      const f = 1 + 0.045 * Math.sin(at * 2.1 + p.spec.x * 3.1) + 0.025 * Math.sin(at * 6.3 + p.spec.z * 2.0);
      p.light.intensity = p.baseI * f;
    }

    // 蒸汽
    {
      const pos = steamGeo.getAttribute('position'), sz = steamGeo.getAttribute('aSize'), al = steamGeo.getAttribute('aAlpha');
      for (let i = 0; i < STEAM_N; i++) {
        const s = steamState[i];
        s.age += dta * 0.62;
        if (s.age >= s.life) { s.age -= s.life; s.ph += 1.7; }
        const u = s.age / s.life;
        const wob = Math.sin(s.age * 1.6 + s.ph) * 0.07 * (0.3 + u);
        pos.setXYZ(i,
          s.ex + s.drift * s.age * 1.8 + wob,
          s.ey + s.vy * s.age * (0.75 + 0.35 * u),
          s.ez + Math.cos(s.age * 1.1 + s.ph) * 0.05 * (0.3 + u) + s.drift * s.age * 0.6);
        sz.setX(i, s.s0 * (0.55 + 2.1 * u));
        const fadeIn = smoothstep(0.0, 0.10, u);
        const fadeOut = Math.pow(1 - u, 1.6);
        al.setX(i, 0.58 * fadeIn * fadeOut);
      }
      pos.needsUpdate = true; sz.needsUpdate = true; al.needsUpdate = true;
    }

    // 飘雪 / 光尘
    {
      const pos = motesGeo.getAttribute('position');
      for (let i = 0; i < MOTE_N; i++) {
        const s = moteState[i];
        s.y -= s.sp * dt * 0.85 * ms;
        if (s.y < 0.05) { s.y += 2.75; s.x = -2.9 + ((s.x + 3.3 + i * 0.37) % 5.9); }
        pos.setXYZ(i, s.x + Math.sin(at * 0.5 + s.ph) * s.sw, s.y, s.z + Math.cos(at * 0.37 + s.ph) * s.sw);
      }
      pos.needsUpdate = true;
    }

    // 气泡
    {
      const pos = bubGeo.getAttribute('position');
      const xs = [GMX - 0.185, GMX, GMX + 0.185];
      for (let i = 0; i < BUB_N; i++) {
        const col = i % 3;
        const u = (at * 0.22 + i * 0.173) % 1;
        pos.setXYZ(i, xs[col] + Math.sin(at * 2.0 + i * 2.2) * 0.018, 0.49 + u * 0.34, GMZ + 0.005 + Math.cos(i * 2.1) * 0.012);
      }
      pos.needsUpdate = true;
    }
  }

  // =========================================================================
  // 布局：把本地台地投影到屏幕上的指定区域（自动适应桌面 / 手机）
  // =========================================================================
  const _atomTop = [-2.28, 2.98, 0.64];
  function projectXY(lx, ly, lz, s, wx, wy, wz, rx, w, h) {
    const cy = Math.cos(rx), sy = Math.sin(rx);
    const y1 = ly * cy - lz * sy, z1 = ly * sy + lz * cy;
    const X = wx + lx * s, Y = wy + y1 * s, Z = wz + z1 * s;
    return [w / 2 + (X / ((CAM_DIST - Z) * TAN_HALF_FOV)) * (h / 2), h / 2 - (Y / ((CAM_DIST - Z) * TAN_HALF_FOV)) * (h / 2)];
  }
  function applyLayout(L) {
    const w = L.w, h = L.h, mobile = L.mobile;
    const k = h / (mobile ? 844 : 900);
    const s = (mobile ? 0.300 : 0.520) * k;
    const wz = mobile ? 0.35 : 2.60;
    const rx = mobile ? 0.12 : 0.135;

    // 1) 竖向：桌面让原子徽记顶端落在大约 43% 屏高（压在钴穹左缘之前）；手机落在略低于标题区处
    const targetTop = (mobile ? 0.715 : 0.433) * h;
    let wy = mobile ? -1.90 : -1.50;
    for (let it = 0; it < 12; it++) {
      const py = projectXY(_atomTop[0], _atomTop[1], _atomTop[2], s, 0, wy, wz, rx, w, h)[1];
      wy += (py - targetTop) * (((CAM_DIST - wz) * TAN_HALF_FOV) / (h / 2));
    }
    // 2) 横向：桌面让最左缘落在 45% 安全线内 24px；手机让最右缘贴住屏幕右侧 2px
    let wx = mobile ? 0.34 : 1.7;
    for (let it = 0; it < 12; it++) {
      let ex = mobile ? -1e9 : 1e9;
      let ez = 0;
      for (const [lx, lz] of OUT) {
        const pp = projectXY(lx, 0, lz, s, wx, wy, wz, rx, w, h);
        if (mobile ? pp[0] > ex : pp[0] < ex) { ex = pp[0]; ez = wz + lz * Math.cos(rx) * s; }
      }
      const target = mobile ? w - 2 : L.leftSafe + 24;
      wx += ((target - ex) * ((CAM_DIST - ez) * TAN_HALF_FOV)) / (h / 2);
    }
    root.position.set(wx, wy, wz);
    root.scale.setScalar(s);
    root.rotation.x = rx;

    // 光点 / 蒸汽 的 world size 随台地缩放
    diaGlowMat.uniforms.uSizeMul.value = s;
    steamMat.uniforms.uSizeMul.value = s;

    // 点光源：台地缩小时同步缩小光照半径与强度（以桌面设计尺度为基准）
    const lk = s / 0.60;
    for (const p of pointLights) {
      p.baseI = p.spec.i * lk * lk;
      p.light.intensity = p.baseI;
      p.light.distance = p.spec.d * lk;
    }

    const ppc = projectXY(0, 0, 0, s, wx, wy, wz, rx, w, h);
    const ppx = projectXY(1, 0, 0, s, wx, wy, wz, rx, w, h);
    L.dia = {
      s: +s.toFixed(3), wx: +wx.toFixed(2), wy: +wy.toFixed(2), wz,
      cx: Math.round(ppc[0]), cy: Math.round(ppc[1]),
      ppl: +(Math.abs(ppx[0] - ppc[0])).toFixed(1),
    };
  }

  function dispose() {}

  return { group, applyLayout, update, dispose, root };
}


export function createTitleScene(canvas, options = {}) {
  if (!canvas || typeof canvas.getContext !== 'function') throw new Error('createTitleScene: a <canvas> element is required');
  if (canvas.__dingyueTitleScene) { try { canvas.__dingyueTitleScene.dispose(); } catch { /* ignore */ } }

  // —— WebGL 创建（失败时抛出 Error，由主程序显示 CSS fallback）——
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas, antialias: true, alpha: false, depth: true, stencil: false, powerPreference: 'high-performance',
    });
  } catch (err) {
    throw new Error('createTitleScene: WebGL 初始化失败 — ' + (err && err.message ? err.message : err));
  }
  if (!renderer || !renderer.getContext()) {
    try { renderer && renderer.dispose(); } catch { /* ignore */ }
    throw new Error('createTitleScene: WebGL 上下文不可用');
  }
  renderer.setClearColor(0x040d0f, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.04;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x081b1e, 0.028);
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 90);
  camera.position.set(0, 0, CAM_DIST);
  camera.lookAt(0, 0, 0);

  // —— 共享 uniforms ——
  const uTime = { value: 0 };
  const uProj = { value: 1000 };
  const uSun = { value: new THREE.Vector3(-0.66, 0.5, 0.56).normalize() };
  const uMobile = { value: 0 };
  const uAspect = { value: 1.6 };
  const uPlanetUv = { value: new THREE.Vector2(0.7, 0.53) };
  const uPlanetR = { value: 0.3 };
  const uBeltPower = { value: 1 };

  const textures = [];
  const track = (t) => { textures.push(t); return t; };

  // —— 背景 ——
  const bgVert = BG_VERT;
  const bgMat = new THREE.ShaderMaterial({
    vertexShader: bgVert, fragmentShader: BG_FRAG, depthTest: false, depthWrite: false, toneMapped: false,
    uniforms: { uTime, uAspect, uPlanet: uPlanetUv, uPlanetR, uMobile },
  });
  const bgMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), bgMat);
  bgMesh.frustumCulled = false;
  bgMesh.renderOrder = -1000;
  scene.add(bgMesh);

  // —— 钴穹系统：球体 + 大气壳 + 光晕 + 赤道环厂带 + 原子轨道 ——
  const planetRoot = new THREE.Group();
  scene.add(planetRoot);
  const eqGroup = new THREE.Group();          // 轴倾：极轴朝右上并略朝观众 → 赤道环呈扁椭圆
  eqGroup.rotation.set(0.305, 0, -0.205);
  planetRoot.add(eqGroup);

  const sphereGeo = new THREE.SphereGeometry(1, 72, 48);
  const planetMat = new THREE.ShaderMaterial({
    vertexShader: PLANET_VERT, fragmentShader: PLANET_FRAG, toneMapped: false,
    uniforms: { uTime, uSunDir: uSun, uBeltPower },
  });
  const planetMesh = new THREE.Mesh(sphereGeo, planetMat);
  planetMesh.frustumCulled = false;
  eqGroup.add(planetMesh);

  const atmoGeo = new THREE.SphereGeometry(1.062, 48, 32);
  const atmoMat = new THREE.ShaderMaterial({
    vertexShader: ATMO_VERT, fragmentShader: ATMO_FRAG, transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, side: THREE.FrontSide, toneMapped: false,
    uniforms: { uSunDir: uSun, uOpacity: { value: 0.9 } },
  });
  const atmoMesh = new THREE.Mesh(atmoGeo, atmoMat);
  atmoMesh.frustumCulled = false;
  atmoMesh.renderOrder = 2;
  eqGroup.add(atmoMesh);

  const haloTex = track(texHalo());
  const haloMat = new THREE.SpriteMaterial({
    map: haloTex, color: 0x9fe9e8, transparent: true, opacity: 0.92, depthWrite: false, depthTest: true,
    blending: THREE.AdditiveBlending, toneMapped: false, fog: false,
  });
  const haloSprite = new THREE.Sprite(haloMat);
  haloSprite.position.set(0, 0, -0.55);
  haloSprite.scale.set(3.15, 3.15, 1);
  planetRoot.add(haloSprite);
  // 左上受光侧略微偏亮的一团冷光
  const sunHazeMat = new THREE.SpriteMaterial({
    map: track(texRadialSoft()), color: 0x7bdfdf, transparent: true, opacity: 0.20, depthWrite: false,
    blending: THREE.AdditiveBlending, toneMapped: false, fog: false,
  });
  const sunHaze = new THREE.Sprite(sunHazeMat);
  sunHaze.position.set(-0.55, 0.6, -0.4);
  sunHaze.scale.set(2.1, 2.1, 1);
  planetRoot.add(sunHaze);

  // 赤道环厂带：半径 1.235R；扁椭圆；有细亮线、工厂小格、暖橙信标与缓慢移动的驮工货舱
  const RING_R = 1.235;
  const ringGroup = new THREE.Group();
  eqGroup.add(ringGroup);

  // 柔光带（极薄的环面）
  {
    const bandGeo = new THREE.RingGeometry(RING_R - 0.052, RING_R + 0.036, 180, 1);
    bandGeo.rotateX(-Math.PI / 2);
    const bandMat = new THREE.MeshBasicMaterial({
      color: 0x4fc5c9, transparent: true, opacity: 0.085, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending, toneMapped: false, fog: false,
    });
    const band = new THREE.Mesh(bandGeo, bandMat);
    band.renderOrder = 1;
    band.frustumCulled = false;
    ringGroup.add(band);
  }

  // 几条细亮线（LineLoop / LineSegments）
  function ringLoop(radius, color, opacity, y = 0) {
    const pts = [];
    const N = 220;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * TAU;
      pts.push(new THREE.Vector3(Math.cos(a) * radius, y, Math.sin(a) * radius));
    }
    const g = new THREE.BufferGeometry().setFromPoints(pts);
    const m = new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false });
    const l = new THREE.LineLoop(g, m);
    l.frustumCulled = false;
    ringGroup.add(l);
    return l;
  }
  ringLoop(RING_R - 0.042, 0xb6f7ee, 0.50, 0.004);
  ringLoop(RING_R + 0.044, 0x79d7d4, 0.26, -0.003);
  ringLoop(RING_R + 0.088, 0x69c3c5, 0.20, 0.0);
  ringLoop(RING_R - 0.086, 0xffb066, 0.16, 0.0);

  // 虚线轨道（细碎短划）
  {
    const segs = [];
    const N = 96;
    for (let i = 0; i < N; i++) {
      if (i % 2) continue;
      const a0 = (i / N) * TAU, a1 = ((i + 0.72) / N) * TAU;
      const rr = RING_R + 0.068;
      segs.push(new THREE.Vector3(Math.cos(a0) * rr, 0.002, Math.sin(a0) * rr));
      segs.push(new THREE.Vector3(Math.cos(a1) * rr, 0.002, Math.sin(a1) * rr));
    }
    const g = new THREE.BufferGeometry().setFromPoints(segs);
    const m = new THREE.LineBasicMaterial({ color: 0x8ce4df, transparent: true, opacity: 0.36, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false });
    const ls = new THREE.LineSegments(g, m);
    ls.frustumCulled = false;
    ringGroup.add(ls);
  }

  // 环上的微型工厂格 / 格栅（合并成一个 mesh）
  {
    const rb = new GeoBatch();
    const rnd = makeRng(20261220);
    const N = 92;
    const cDark = new THREE.Color('#0b2c33');
    const cMid = new THREE.Color('#154248');
    const cWarm = new THREE.Color('#6b3f25');
    const cCream = new THREE.Color('#7f7a6a');
    for (let i = 0; i < N; i++) {
      const a = (i / N) * TAU + (rnd() - 0.5) * 0.036;
      const rr = RING_R + (rnd() - 0.5) * 0.04;
      const tang = 0.012 + rnd() * 0.038;
      const rad = 0.012 + rnd() * 0.024;
      const hh = 0.008 + rnd() * 0.024;
      const r = rnd();
      const col = r < 0.66 ? cDark.clone().lerp(cMid, rnd()) : r < 0.86 ? cWarm.clone().lerp(cDark, rnd() * 0.5) : cCream.clone();
      if (rnd() < 0.4) col.multiplyScalar(0.65 + rnd() * 0.6);
      rb.add(new THREE.BoxGeometry(tang, hh, rad), col, {
        x: Math.cos(a) * rr, y: hh * 0.5, z: Math.sin(a) * rr, ry: a + Math.PI / 2,
      });
      // 偶尔再叠一个细塔 / 桁架
      if (rnd() < 0.2) {
        const h2 = 0.03 + rnd() * 0.045;
        rb.add(new THREE.BoxGeometry(0.007, h2, 0.007), cMid, {
          x: Math.cos(a) * (rr + rad * 0.3), y: hh + h2 * 0.5, z: Math.sin(a) * (rr + rad * 0.3),
        });
      }
    }
    const ringMesh = rb.build(new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, fog: false }));
    ringMesh.frustumCulled = false;
    ringMesh.renderOrder = 1;
    ringGroup.add(ringMesh);
  }

  // 共用发光点材质
  const glowMat = new THREE.ShaderMaterial({
    vertexShader: GLOW_POINT_VERT, fragmentShader: GLOW_POINT_FRAG,
    transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, toneMapped: false,
    uniforms: { uTime, uProj, uTwinkle: { value: 0.35 }, uOpacity: { value: 1 }, uSizeMul: { value: 1 } },
  });

  // 环上的灯点：暖橙信标 + 冷青窗点
  {
    const pos = [], cols = [], sizes = [], phases = [];
    const rnd = makeRng(771);
    for (let i = 0; i < 120; i++) {
      const a = rnd() * TAU;
      const rr = RING_R + (rnd() - 0.5) * 0.075;
      pos.push(new THREE.Vector3(Math.cos(a) * rr, 0.012 + rnd() * 0.03, Math.sin(a) * rr));
      const warm = rnd() < 0.42;
      if (warm) cols.push([1.0, 0.56 + rnd() * 0.18, 0.26]);
      else cols.push([0.55 + rnd() * 0.25, 0.95, 0.88]);
      sizes.push(warm ? 0.045 + rnd() * 0.055 : 0.020 + rnd() * 0.024);
      phases.push(rnd() * TAU);
    }
    const g = makeGlowPoints(pos, cols, sizes, phases);
    const pts = new THREE.Points(g, glowMat);
    pts.frustumCulled = false;
    pts.renderOrder = 3;
    ringGroup.add(pts);
  }

  // 驮工货舱：沿环缓慢移动的暖橙 / 冷青光点（带短尾）
  const POD_COUNT = 5;
  const PODS_PER = 3;
  const podGeo = new THREE.BufferGeometry();
  {
    const n = POD_COUNT * PODS_PER;
    podGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    podGeo.setAttribute('aColor', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    podGeo.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(n), 1));
    podGeo.setAttribute('aPhase', new THREE.BufferAttribute(new Float32Array(n), 1));
    const pal = [
      [1.0, 0.62, 0.30], [0.62, 1.0, 0.94], [1.0, 0.74, 0.42], [0.58, 0.95, 0.92], [1.0, 0.66, 0.34],
    ];
    const sizes = [0.075, 0.042, 0.026];
    for (let i = 0; i < n; i++) {
      const c = pal[Math.floor(i / PODS_PER) % pal.length];
      podGeo.getAttribute('aColor').setXYZ(i, c[0], c[1], c[2]);
      podGeo.getAttribute('aSize').setX(i, sizes[i % PODS_PER]);
      podGeo.getAttribute('aPhase').setX(i, i * 1.37);
    }
  }
  const podPts = new THREE.Points(podGeo, glowMat);
  podPts.frustumCulled = false;
  podPts.renderOrder = 3;
  ringGroup.add(podPts);
  const podParams = [];
  {
    const rnd = makeRng(99);
    for (let i = 0; i < POD_COUNT; i++) podParams.push({ a0: rnd() * TAU, w: 0.020 + rnd() * 0.018, rr: RING_R + (rnd() - 0.5) * 0.03 });
  }

  // 原子轨道线（两条，倾角不同）与电子光点
  const orbitDefs = [
    { rot: [1.12, 0.35, 0.52], radius: 1.20, op: 0.30, color: 0x9bece6 },
    { rot: [-0.72, 0.62, -0.48], radius: 1.27, op: 0.19, color: 0x86d9d7 },
  ];
  const orbitGroups = [];
  for (const od of orbitDefs) {
    const grp = new THREE.Group();
    grp.rotation.set(od.rot[0], od.rot[1], od.rot[2]);
    const pts = [];
    for (let i = 0; i < 180; i++) {
      const a = (i / 180) * TAU;
      pts.push(new THREE.Vector3(Math.cos(a) * od.radius, 0, Math.sin(a) * od.radius));
    }
    const g = new THREE.BufferGeometry().setFromPoints(pts);
    const m = new THREE.LineBasicMaterial({ color: od.color, transparent: true, opacity: od.op, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false });
    const line = new THREE.LineLoop(g, m);
    line.frustumCulled = false;
    grp.add(line);
    orbitGroups.push(grp);
    eqGroup.add(grp);
  }
  // 轨道上的电子（小光点，沿椭圆缓慢滚转）
  const electronGeo = new THREE.BufferGeometry();
  {
    electronGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(2 * 3), 3));
    electronGeo.setAttribute('aColor', new THREE.BufferAttribute(new Float32Array([0.85, 1.0, 0.95, 1.0, 0.70, 0.40]), 3));
    electronGeo.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array([0.058, 0.05]), 1));
    electronGeo.setAttribute('aPhase', new THREE.BufferAttribute(new Float32Array([0.4, 2.1]), 1));
  }
  const electronPts = new THREE.Points(electronGeo, glowMat);
  electronPts.frustumCulled = false;
  electronPts.renderOrder = 3;
  eqGroup.add(electronPts);

  // 星点挂饰（顺着画面右侧对角线的一枚十字星芒）
  const sparkleMat = new THREE.SpriteMaterial({
    map: track(texStarFlare()), color: 0xd8f4f2, transparent: true, opacity: 0.72, depthWrite: false,
    blending: THREE.AdditiveBlending, toneMapped: false, fog: false,
  });
  const sparkle = new THREE.Sprite(sparkleMat);
  sparkle.position.set(2.7, 1.55, -1.2);
  sparkle.scale.set(0.62, 0.62, 1);
  scene.add(sparkle);
  const sparkle2Mat = new THREE.SpriteMaterial({
    map: sparkleMat.map, color: 0xc9e6e8, transparent: true, opacity: 0.42, depthWrite: false,
    blending: THREE.AdditiveBlending, toneMapped: false, fog: false,
  });
  const sparkle2 = new THREE.Sprite(sparkle2Mat);
  scene.add(sparkle2);

  // —— 舞台灯（只照亮标准材质的台地；钴穹与背景走自写 shader）——
  const hemiLight = new THREE.HemisphereLight(0x9bd3dc, 0x0b1d1f, 0.85);
  scene.add(hemiLight);
  const keyLight = new THREE.DirectionalLight(0xd8eef2, 2.35);
  keyLight.position.set(-4.5, 5.5, 7.5);
  scene.add(keyLight);
  const rimLight = new THREE.DirectionalLight(0x4c9fa9, 1.15);
  rimLight.position.set(5.2, 1.4, -2.6);
  scene.add(rimLight);

  // —— 月面地平线 & 三号车间台地 ——
  const horizon = createHorizon({ uTime, track });
  scene.add(horizon.group);
  const diorama = createDiorama({ uTime, uProj, track, uSun });
  scene.add(diorama.group);

  const layout = {};

  // -------------------------------------------------------------------------
  // 布局
  // -------------------------------------------------------------------------
  function computeLayout(w, h) {
    const mobile = w < 720 || w / h < 0.85;
    const leftSafe = w * 0.45;
    let pcx, pcy, prpx;
    let dia;
    if (!mobile) {
      prpx = Math.min(0.316 * h, (w - leftSafe - 44) / 2.62);
      pcx = clamp(0.702 * w, leftSafe + 1.26 * prpx + 10, w - 1.27 * prpx - 12);
      pcy = 0.466 * h;
      const ppl = Math.min((w - leftSafe - 46) / 5.6, 0.158 * h);
      dia = { ppl, cx: leftSafe + 46 + 2.76 * ppl, cy: 0.858 * h, cz: 0.35, rotX: 0.135 };
    } else {
      prpx = clamp(0.31 * w, 104, 134);
      pcx = w * 0.749;
      pcy = h * 0.270;
      const ppl = 0.131 * w;
      dia = { ppl, cx: w - 2 - 2.76 * ppl, cy: 0.888 * h, cz: 0.35, rotX: 0.12 };
    }
    return { w, h, mobile, leftSafe, pcx, pcy, prpx, dia };
  }

  function screenToWorld(px, py, w, h, z = 0) {
    const dist = CAM_DIST - z;
    const halfH = dist * TAN_HALF_FOV;
    const halfW = halfH * (w / h);
    return [((px / w) * 2 - 1) * halfW, (1 - (py / h) * 2) * halfH, z];
  }

  function applyLayout() {
    const w = state.w, h = state.h;
    if (!w || !h) return;
    const L = computeLayout(w, h);
    Object.assign(layout, L);
    uAspect.value = w / h;
    uMobile.value = L.mobile ? 1 : 0;

    // DPR：桌面 ≤2，手机 ≤1.5
    const dpr = Math.min(window.devicePixelRatio || 1, L.mobile ? 1.5 : 2);
    state.dpr = dpr;
    if (renderer.getPixelRatio() !== dpr) renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    uProj.value = (h * dpr) / (2 * Math.tan((FOV * Math.PI) / 360));

    // 星球
    const [pwx, pwy] = screenToWorld(L.pcx, L.pcy, w, h, 0);
    const s = (2 * L.prpx / h) * TAN_HALF_FOV;
    const Rw = CAM_DIST * s / Math.sqrt(1 + s * s);
    planetRoot.position.set(pwx, pwy, 0);
    planetRoot.scale.setScalar(Rw);
    layout.Rw = Rw;

    // 背景里的星球倒影位置
    uPlanetUv.value.set(L.pcx / w, 1 - L.pcy / h);
    uPlanetR.value = L.prpx / h;

    // 光照：桌面左上；手机改成右上，让最亮的高光避开左侧标题字
    if (L.mobile) uSun.value.set(0.42, 0.56, 0.72).normalize();
    else uSun.value.set(-0.66, 0.5, 0.56).normalize();

    // 星芒位置：移动到画面右缘上部的星空（在 z=-1.2 的远景上）
    const [spx, spy] = screenToWorld(L.mobile ? w * 0.90 : w * 0.918, L.mobile ? h * 0.078 : h * 0.12, w, h, -1.2);
    sparkle.position.set(spx, spy, -1.2);
    sparkle.scale.setScalar(L.mobile ? 0.34 : 0.62);
    const [sp2x, sp2y] = screenToWorld(L.mobile ? w * 0.10 : w * 0.47, L.mobile ? h * 0.70 : h * 0.085, w, h, -1.2);
    sparkle2.position.set(sp2x, sp2y, -1.2);
    sparkle2.scale.setScalar(L.mobile ? 0.28 : 0.42);
    sparkle2Mat.opacity = L.mobile ? 0.0 : 0.40;

    // 环上光点尺寸随星球缩放
    glowMat.uniforms.uSizeMul.value = Rw / 1.67;

    if (horizon) horizon.applyLayout(L);
    if (diorama) { diorama.applyLayout(L); if (L.dia) layout.dia = L.dia; }
  }

  // -------------------------------------------------------------------------
  // 状态 / 动画
  // -------------------------------------------------------------------------
  const state = {
    running: false, disposed: false, raf: 0, last: 0, time: 0,
    w: 0, h: 0, dpr: 1, mobile: false,
    reduced: false, explicitReduced: options.reducedMotion,
    yaw: 0, pitch: 0, yawVel: 0, pitchVel: 0,
    drag: null,
    parX: 0, parY: 0, parTX: 0, parTY: 0,
    pointerSeen: false,
  };

  function motionScale() { return state.reduced ? 0.34 : 1; }

  // 指针（canvas 上拖拽环绕 + 指针视差）
  const canvasEl = canvas;
  const prevTouchAction = canvasEl.style.touchAction;
  const prevCursor = canvasEl.style.cursor;
  canvasEl.style.touchAction = 'pan-y';

  function onPointerDown(e) {
    if (state.disposed) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (state.drag) return;
    state.drag = { id: e.pointerId, lastX: e.clientX, lastY: e.clientY, lastT: performance.now(), moved: 0 };
    state.yawVel = 0; state.pitchVel = 0;
    try { canvasEl.setPointerCapture(e.pointerId); } catch { /* synthetic / unsupported */ }
    canvasEl.style.cursor = 'grabbing';
    if (e.cancelable) e.preventDefault();
  }
  function onPointerMove(e) {
    if (state.disposed) return;
    const d = state.drag;
    if (!d || e.pointerId !== d.id) return;
    const now = performance.now();
    const dx = e.clientX - d.lastX, dy = e.clientY - d.lastY;
    const dt = Math.max(0.004, (now - d.lastT) / 1000);
    d.lastX = e.clientX; d.lastY = e.clientY; d.lastT = now;
    d.moved += Math.abs(dx) + Math.abs(dy);
    // 屏幕像素 → 弧度：拖过约 1/3 屏宽 ≈ 0.18 rad
    const gainX = 0.18 / Math.max(200, state.w * 0.28);
    const gainY = 0.18 / Math.max(260, state.h * 0.62);
    const ny = clamp(state.yaw - dx * gainX, -0.18, 0.18);
    const np = clamp(state.pitch - dy * gainY, -0.12, 0.12);
    state.yawVel = lerp(state.yawVel, (ny - state.yaw) / dt, 0.55);
    state.pitchVel = lerp(state.pitchVel, (np - state.pitch) / dt, 0.55);
    state.yaw = ny; state.pitch = np;
    if (e.cancelable) e.preventDefault();
  }
  function endDrag(e, cancel = false) {
    const d = state.drag;
    if (!d || (e && e.pointerId !== d.id)) return;
    state.drag = null;
    try { canvasEl.releasePointerCapture(d.id); } catch { /* ignore */ }
    canvasEl.style.cursor = prevCursor || '';
    if (cancel) { state.yawVel = 0; state.pitchVel = 0; }
    else {
      state.yawVel = clamp(state.yawVel, -1.6, 1.6);
      state.pitchVel = clamp(state.pitchVel, -1.2, 1.2);
    }
  }
  function onPointerUp(e) { endDrag(e, false); }
  function onPointerCancel(e) { endDrag(e, true); }
  function onLostCapture(e) { if (state.drag && e.pointerId === state.drag.id) endDrag(e, true); }

  function onWindowPointerMove(e) {
    if (state.disposed || state.drag || e.pointerType === 'touch') return;
    state.parTX = clamp((e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2, -1, 1);
    state.parTY = clamp((e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2, -1, 1);
    state.pointerSeen = true;
  }
  function onWindowLeave() { state.parTX = 0; state.parTY = 0; }
  function onWindowBlur() { state.parTX = 0; state.parTY = 0; if (state.drag) endDrag(null, true); }

  canvasEl.addEventListener('pointerdown', onPointerDown, { passive: false });
  canvasEl.addEventListener('pointermove', onPointerMove, { passive: false });
  canvasEl.addEventListener('pointerup', onPointerUp);
  canvasEl.addEventListener('pointercancel', onPointerCancel);
  canvasEl.addEventListener('lostpointercapture', onLostCapture);
  window.addEventListener('pointermove', onWindowPointerMove, { passive: true });
  window.addEventListener('pointerleave', onWindowLeave);
  window.addEventListener('blur', onWindowBlur);

  // reduced motion
  let mq = null;
  function computeReduced() { return !!state.explicitReduced || !!(mq && mq.matches); }
  function onMqChange() {
    state.reduced = computeReduced();
  }
  try {
    mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    state.reduced = computeReduced();
    if (mq.addEventListener) mq.addEventListener('change', onMqChange);
    else if (mq.addListener) mq.addListener(onMqChange);
  } catch { state.reduced = !!state.explicitReduced; }

  // -------------------------------------------------------------------------
  // 每帧更新
  // -------------------------------------------------------------------------
  const _camTarget = new THREE.Vector3(0, 0, 0);

  function update(dt) {
    state.time += dt;
    const t = state.time;
    const ms = motionScale();
    uTime.value += dt * ms;

    // 拖拽惯性 + 回缓弹簧
    if (!state.drag) {
      const spring = 5.2, dampK = 3.1;
      state.yawVel += (-state.yaw * spring - state.yawVel * dampK) * dt;
      state.pitchVel += (-state.pitch * spring * 1.15 - state.pitchVel * (dampK + 0.3)) * dt;
      state.yaw = clamp(state.yaw + state.yawVel * dt, -0.18, 0.18);
      state.pitch = clamp(state.pitch + state.pitchVel * dt, -0.12, 0.12);
      if (Math.abs(state.yaw) < 0.0004 && Math.abs(state.yawVel) < 0.0006) { state.yaw = 0; state.yawVel = 0; }
      if (Math.abs(state.pitch) < 0.0004 && Math.abs(state.pitchVel) < 0.0006) { state.pitch = 0; state.pitchVel = 0; }
    }

    // 视差
    const lam = 1 - Math.exp(-3.1 * dt);
    state.parX += (state.parTX - state.parX) * lam;
    state.parY += (state.parTY - state.parY) * lam;

    // 镜头：极慢的自动呼吸 + 拖拽环绕（围绕场景中心的小角度轨道）
    const autoYaw = 0.012 * Math.sin(t * 0.052) * ms;
    const autoPitch = 0.005 * Math.sin(t * 0.041 + 0.7) * ms;
    const zoom = 1 + 0.014 * Math.sin(t * 0.047 + 0.4) * ms;
    const yaw = state.yaw + autoYaw + state.parX * 0.045;
    const pitch = state.pitch + autoPitch + state.parY * 0.024;
    const dist = CAM_DIST * zoom;
    const cp = Math.cos(pitch);
    camera.position.set(
      Math.sin(yaw) * dist * cp + state.parX * 0.17,
      Math.sin(pitch) * dist + state.parY * 0.10,
      Math.cos(yaw) * dist * cp,
    );
    camera.lookAt(_camTarget);
    camera.updateMatrixWorld();

    // 钴穹自转与环系
    planetMesh.rotation.y = t * 0.0105 * ms + state.yaw * 0.55;
    haloSprite.material.opacity = 0.86 + 0.06 * Math.sin(t * 0.36 * ms);
    atmoMat.uniforms.uOpacity.value = 0.88 + 0.05 * Math.sin(t * 0.29 * ms + 1.2);

    // 驮工货舱沿环移动
    {
      const pp = podGeo.getAttribute('position');
      let k = 0;
      for (let i = 0; i < POD_COUNT; i++) {
        const P = podParams[i];
        const ang = P.a0 + t * P.w * 0.55 * (state.reduced ? 0.5 : 1);
        for (let j = 0; j < PODS_PER; j++) {
          const a = ang - j * 0.012;
          const rr = P.rr - j * 0.006;
          pp.setXYZ(k++, Math.cos(a) * rr, 0.018 + j * 0.002, Math.sin(a) * rr);
        }
      }
      pp.needsUpdate = true;
    }
    // 电子沿原子轨道运行
    {
      const ep = electronGeo.getAttribute('position');
      for (let i = 0; i < 2; i++) {
        const od = orbitDefs[i];
        const a = t * (0.19 + i * 0.05) * (state.reduced ? 0.5 : 1) + i * 2.4;
        const r = od.radius;
        const v = new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r);
        v.applyQuaternion(orbitGroups[i].quaternion);   // 轨道局部 → eqGroup 局部
        ep.setXYZ(i, v.x, v.y, v.z);
      }
      ep.needsUpdate = true;
    }

    if (diorama) diorama.update(dt, t, ms, state);
  }

  function render() {
    renderer.render(scene, camera);
  }

  // -------------------------------------------------------------------------
  // 生命周期
  // -------------------------------------------------------------------------
  function tick(now) {
    if (!state.running) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - (state.last || now)) / 1000));
    state.last = now;
    update(dt);
    render();
    state.raf = requestAnimationFrame(tick);
  }

  function start() {
    if (state.disposed || state.running) return;
    state.running = true;
    state.last = performance.now();
    state.raf = requestAnimationFrame(tick);
  }
  function stop() {
    state.running = false;
    if (state.raf) cancelAnimationFrame(state.raf);
    state.raf = 0;
  }

  let resizeScheduled = 0;
  function resize() {
    if (state.disposed) return;
    const w = canvasEl.clientWidth || window.innerWidth || 1440;
    const h = canvasEl.clientHeight || window.innerHeight || 900;
    if (!w || !h) return;
    state.w = w; state.h = h;
    applyLayout();
    if (!state.running) render();
  }
  function onWindowResize() {
    if (resizeScheduled) return;
    resizeScheduled = requestAnimationFrame(() => { resizeScheduled = 0; resize(); });
  }
  window.addEventListener('resize', onWindowResize, { passive: true });
  window.addEventListener('orientationchange', onWindowResize, { passive: true });

  function dispose() {
    if (state.disposed) return;
    state.disposed = true;
    stop();
    if (resizeScheduled) { cancelAnimationFrame(resizeScheduled); resizeScheduled = 0; }
    try { mq && mq.removeEventListener && mq.removeEventListener('change', onMqChange); } catch { /* ignore */ }
    window.removeEventListener('resize', onWindowResize);
    window.removeEventListener('orientationchange', onWindowResize);
    window.removeEventListener('pointermove', onWindowPointerMove);
    window.removeEventListener('pointerleave', onWindowLeave);
    window.removeEventListener('blur', onWindowBlur);
    canvasEl.removeEventListener('pointerdown', onPointerDown);
    canvasEl.removeEventListener('pointermove', onPointerMove);
    canvasEl.removeEventListener('pointerup', onPointerUp);
    canvasEl.removeEventListener('pointercancel', onPointerCancel);
    canvasEl.removeEventListener('lostpointercapture', onLostCapture);
    canvasEl.style.touchAction = prevTouchAction;
    canvasEl.style.cursor = prevCursor;
    try { if (diorama) diorama.dispose(); } catch { /* ignore */ }
    try { if (horizon) horizon.dispose(); } catch { /* ignore */ }
    scene.traverse((o) => {
      if (o.geometry) { try { o.geometry.dispose(); } catch { /* ignore */ } }
      if (o.material) {
        const m = o.material;
        if (m.uniforms && m.uniforms.uMap && m.uniforms.uMap.value) { try { m.uniforms.uMap.value.dispose(); } catch { /* ignore */ } }
        try { m.dispose(); } catch { /* ignore */ }
      }
    });
    for (const t of textures) { try { t.dispose(); } catch { /* ignore */ } }
    try { renderer.dispose(); } catch { /* ignore */ }
    try { renderer.forceContextLoss(); } catch { /* ignore */ }
    if (canvasEl.__dingyueTitleScene === api) canvasEl.__dingyueTitleScene = null;
  }

  const api = {
    start, stop, resize, dispose,
    getMetrics() {
      return {
        ok: true,
        time: +state.time.toFixed(2),
        w: state.w, h: state.h, dpr: state.dpr, mobile: layout.mobile,
        planet: { cx: Math.round(layout.pcx || 0), cy: Math.round(layout.pcy || 0), r: Math.round(layout.prpx || 0) },
        diorama: layout.dia ? { cx: Math.round(layout.dia.cx), cy: Math.round(layout.dia.cy), ppl: +layout.dia.ppl.toFixed(1) } : null,
        yaw: +state.yaw.toFixed(3), pitch: +state.pitch.toFixed(3),
        reduced: state.reduced, running: state.running,
        drawCalls: renderer.info.render.calls, triangles: renderer.info.render.triangles,
        geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures,
        quality: state.quality || null,
      };
    },
    _debug: { state, layout, scene, camera, renderer, uSun },
  };

  try {
    resize();
    render();
  } catch (err) {
    try { dispose(); } catch { /* ignore */ }
    throw new Error('createTitleScene: 场景初始化失败 — ' + (err && err.message ? err.message : err));
  }
  canvasEl.__dingyueTitleScene = api;
  return api;
}

export default createTitleScene;
