/* ============================================================================
   金稔纪 · 万穗长明 — 标题页 3D 星球舞台  (src/three/planet.js)
   ----------------------------------------------------------------------------
   丰垣星系 · 第三行星「金稔」：深墨绿星空里一颗明亮的金色粮仓行星。
   四成（40.8%）深青孔雀蓝盐海 / 深河，六成赭黄 · 麦金 · 陶土 · 奶油色陆地，
   几片极大规模的金穗带（发光的金色河谷 / 麦海）、云带与气旋、晨昏线、
   金橙大气辉光、单颗杏白「镰月」、环垣九港的轨道弧与九点微光、小小穗舟剪影。

   接口（严格按 docs/build-contract.md §2）：
     export function createPlanetScene({ canvas, reducedMotion, onReady } = {}) -> {
       available, ready: Promise, dispose(), resize(), setSpin?(rad),
       // 附加（可选、不破坏契约）：
       setReducedMotion(bool), getSpin(), getStats()
     }
   - canvas 由外部 CSS 固定铺满视口（fixed inset:0）；本模块只写 canvas 的像素、
     正常渲染路径不创建任何 DOM、不写标题 / 按钮 / 滚轮监听。
   - 附加（可选、不破坏契约；lead 可忽略）：setReducedMotion(bool)、getSpin()、
     getStats()（dpr / fps / waterFraction / layout / spin 等 QA 数据）、
     debugMap(kind)（把烘焙贴图读回成 PNG dataURL，仅调试用，会临时建离屏 canvas）。
     options 另支持：onError(err)、onLost()、dprCap（默认 1.75）。
   - WebGL2 不可用 / 初始化失败：不抛异常，返回 available:false 的空实现。
   - 自测：`node tests/manual/planet-check.mjs`（静态服务 8802 / Chrome CDP 9343 /
     profile /tmp/jinren-planet-profile；截图 tests/manual/planet-*.png）。
   - 只有行星圆盘附近响应拖动（鼠标 / 触摸），悬停 grab / grabbing；横向拖动时
     地表跟手；松手带惯性（1.75/s 衰减）回到慢自转；轻点星球给 0.85 rad/s 前向轻推；
     拖动中忽略第二根手指，窗口失焦自动取消；鼠标移动带很轻的星野视差。
     reducedMotion：不自动转、无惯性/轻推、仍可手动拖（拖动时手动出帧）。
   - document.hidden 暂停；DPR 上限 1.75；context lost 暂停并尝试恢复。
   - 不依赖任何外部资源；只 import 本地 vendored three.module.js。

   实现思路（与 xirang 的「球体网格 + 3D 噪声」路线不同）：
     整幅画面是**一个全屏解析式 shader pass**（ray–sphere 求交 + 高精度等距柱状
     烘培贴图 + 解析抗锯齿的轨道 / 港口 / 镰月 / 大气 / 星空）。
     · 地表在启动时用 GPU 烘成三张等距柱状贴图（反照率+穗光 / 法线扰动+水掩码 /
       云密度），水面占比用加权直方图量化到正典的 40.8%（球面面积口径）。
     · 运行时只有一个 draw call：读背景烘焙 + 三张地表贴图，逐像素做线性空间光照、
       晨昏线暖散射、海面高光、云影、夜侧穗火、Fresnel 金橙辉光与外圈 halo。
     · 星空 / 星云 / 谷尘带在 resize 时按设备分辨率烘一次（星点 4 层 + 亮星十字芒）。
     · 环垣九港、外轨道弧、镰月与穗舟由 JS 只算位置，shader 里按解析距离绘制，
       所以任何 DPR 下都是矢量级清晰。
   ========================================================================== */

import * as THREE from '../../vendor/three.module.js';

/* ============================================================================
   0. 常量 & 小工具
   ========================================================================== */
const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
const DPR_CAP = 1.75;
const FIXED_REDUCED_TIME = 8.0;      // reducedMotion 的首帧时间（构图定格在一个好看的位置）
const SPIN_BASE = 0.8;               // 初始自转相位：新倾角下的暖金面 / 金穗带主视面
const SPIN_RATE = 0.0082;            // 自动慢自转 rad/s（约 12.8 分钟一圈）
const SPIN_DRAG_GAIN = 2.35;         // 拖过一个行星半径 ≈ 转 2.35 rad
const SPIN_INERTIA_MAX = 4.8;        // rad/s（参考 xirang 甩动上限）
const SPIN_INERTIA_DAMP = 1.75;      // 1/s（松手后更顺滑地滑一会儿）
const SPIN_TAP_NUDGE = 0.85;         // rad/s：轻点星球给一点前向推力（参考 xirang）
const SPIN_INERTIA_EPS = 0.0015;     // 低于此值归零，避免永远转
const PARALLAX = 0.007;              // 鼠标视差：星空相对行星的位移（非常轻）
/* 云层相对地表的漂移。旧值 0.0046 rad/s 是自转速度的 56%，云层实际只以 44% 的角速度
   前进，看上去像“不跟着星球转”。改成自转的 10%：云主体随星体一起转，只留很淡的
   相对漂移（约 2.4°/分钟）。 */
const CLOUD_DRIFT_RATE = SPIN_RATE * 0.10;
const SHIP_RATE = 2.15;              // 穗舟沿外轨道 °/s
const SHIP_PHASE = 290;              // t=0 时穗舟的角度（在行星右下方海面上）
const PORT_DEG = [190, 208, 228, 249, 271, 293, 314, 334, 353];   // 环垣九港（内环）
const PORT_SIZE = [1.8, 2.1, 1.9, 2.5, 3.05, 2.35, 1.95, 2.15, 1.75]; // CSS px（核心半径）
const PORT_PHASE = [0.3, 2.1, 4.4, 1.2, 3.3, 5.0, 0.8, 2.9, 4.0];

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep01 = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/* 世界坐标约定（相机静止）：x 右、y 上、z 朝向观察者；太阳在左上前方。 */
const LIGHT_WORLD = new THREE.Vector3(-0.62, 0.47, 0.55).normalize();

/* 星环 / 轨道与自转轴共用一套倾角（原实现北轴右倾 -0.30，与上翘 16° 的星环长轴同向，
   视觉上像轴“躺”在环上）。正确关系有两条：
     ① 北轴在屏幕上的投影 ⟂ 星环长轴（北轴左倾 = 环长轴右上仰角 ORBIT_TILT）；
     ② 轴朝观察者的倾角 = asin(内环短长轴比)。桌面内环 a=1.38r、b=0.30r ⇒ b/a=0.217
        ⇒ TILT_OPEN = asin(0.30/1.38) ≈ 12.56°（与旧 z 倾角 0.22 几乎相同，只把左右倾翻过来）。
   world = Q_TILT * RY(spin) * obj。画面里的星环用同一 ORBIT_TILT 绘制，切章/改 spin 不破坏关系。 */
const ORBIT_TILT = 15.5 * DEG;                 // 星环长轴在屏幕上的仰角（右上）
const TILT_OPEN = Math.asin(0.30 / 1.38);      // 北极朝观察者倾角：= asin(桌面内环 b/a≈0.217)
const Q_TILT = new THREE.Quaternion()
  .setFromAxisAngle(new THREE.Vector3(0, 0, 1), ORBIT_TILT)      // 北轴向左倾：⊥ 星环长轴
  .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), TILT_OPEN));
const Y_AXIS = new THREE.Vector3(0, 1, 0);

/* ============================================================================
   1. 构图：桌面 → 右半；窄屏 → 上方
   ========================================================================== */
function orbitPoint(L, orb, ang) {
  const ex = orb.a * Math.cos(ang);
  const ey = orb.b * Math.sin(ang);              // y-up
  const c = Math.cos(orb.tilt), s = Math.sin(orb.tilt);
  const dx = ex * c - ey * s;
  const dyUp = ex * s + ey * c;
  return { x: L.cx + dx, y: L.cy - dyUp, up: dyUp, dist: Math.hypot(dx, dyUp) };
}

function computeLayout(w, h) {
  const aspect = w / Math.max(1, h);
  const t = smoothstep01(0.72, 1.38, aspect);      // 0 = 竖屏, 1 = 桌面横屏

  const cx = lerp(0.575, 0.68, t) * w;
  const cy = lerp(0.245, 0.515, t) * h;
  const r = lerp(Math.min(0.335 * w, 0.158 * h), Math.min(0.34 * h, 0.36 * w), t);

  // 内环：环垣九港的轨道弧（前弧从行星下缘绕过，上半弧没入行星背后）
  const ring = {
    a: lerp(1.25, 1.38, t) * r,
    b: lerp(0.30, 0.30, t) * r,
    tilt: ORBIT_TILT,
  };
  // 外轨道弧：镰月挂在其上，小穗舟沿它缓缓绕行。与内环共用长轴方向（同一升交点线），
  // 但更张开一些，像一条倾斜的卫星轨道；不再使用另一套倾角。
  const outer = {
    a: lerp(1.38, 1.56, t) * r,
    b: lerp(0.72, 0.92, t) * r,
    tilt: ORBIT_TILT,
  };

  const L0 = { cx, cy };
  const moonAng = lerp(40, 35, t) * DEG;
  const mp = orbitPoint(L0, outer, moonAng);
  const moon = { x: mp.x, y: mp.y, r: lerp(0.084, 0.073, t) * r };

  const ports = PORT_DEG.map((deg, i) => {
    const p = orbitPoint(L0, ring, deg * DEG);
    const hidden = p.up > 0 && p.dist < r * 1.01;
    const sz = PORT_SIZE[i] * lerp(0.72, 1.0, t);
    return {
      x: p.x, y: p.y, phase: PORT_PHASE[i],
      size: hidden ? 0 : sz,
      glow: hidden ? 0 : sz * 4.8 + 3.0,
    };
  });

  return {
    w, h, aspect, t, cx, cy, r, moon, ring, outer, ports,
    // 压暗遮罩：左侧（桌面留给标题）/ 下方（窄屏留给标题）
    scrimLeft: 0.62 * t,
    scrimBottom: lerp(0.60, 0.14, t),
    scrimBottomStart: lerp(0.40, 0.74, t),
  };
}

function shipAt(L, timeSec) {
  const ang = (SHIP_PHASE + SHIP_RATE * timeSec) * DEG;
  const p = orbitPoint(L, L.outer, ang);
  const ex = -L.outer.a * Math.sin(ang), ey = L.outer.b * Math.cos(ang);
  const c = Math.cos(L.outer.tilt), s = Math.sin(L.outer.tilt);
  const dx = ex * c - ey * s;
  const dyUp = ex * s + ey * c;
  const angleScreen = Math.atan2(-dyUp, dx);       // y 向下坐标系里的航向角
  const hidden = p.up > 0 && p.dist < L.r * 1.015;
  return { x: p.x, y: p.y, angle: angleScreen, visible: hidden ? 0 : 1, scale: lerp(0.95, 1.22, L.t) };
}

/* ============================================================================
   2. GLSL 公共片段
   ========================================================================== */
const VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

/* 3D simplex noise（Ashima / Ian McEwan，MIT）+ fbm / ridged / 旋转助手 */
const GLSL_NOISE = /* glsl */ `
#define PI 3.141592653589793
#define TAU 6.283185307179586

vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 permute(vec4 x) { return mod289(((x * 34.0) + 1.0) * x); }
vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }

float snoise(vec3 v) {
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;
  i = mod289(i);
  vec4 p = permute(permute(permute(
            i.z + vec4(0.0, i1.z, i2.z, 1.0))
          + i.y + vec4(0.0, i1.y, i2.y, 1.0))
          + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 0.142857142857;
  vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  m = m * m;
  return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}

float fbm4(vec3 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) {
    s += a * snoise(p);
    p = p * 2.03 + vec3(11.3, 7.7, 3.1);
    a *= 0.5;
  }
  return s;
}

float fbm5(vec3 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) {
    s += a * snoise(p);
    p = p * 2.03 + vec3(11.3, 7.7, 3.1);
    a *= 0.5;
  }
  return s;
}

float ridge3(vec3 p) {
  float s = 0.0, a = 0.5, n = 0.0;
  for (int i = 0; i < 3; i++) {
    float v = 1.0 - abs(snoise(p));
    s += a * v * v;
    n += a;
    p = p * 2.07 + vec3(4.3, 1.9, 7.1);
    a *= 0.5;
  }
  return s / n;
}

float ridge4(vec3 p) {
  float s = 0.0, a = 0.5, n = 0.0;
  for (int i = 0; i < 4; i++) {
    float v = 1.0 - abs(snoise(p));
    s += a * v * v;
    n += a;
    p = p * 2.07 + vec3(4.3, 1.9, 7.1);
    a *= 0.5;
  }
  return s / n;
}

vec3 rotAxis(vec3 v, vec3 axis, float ang) {
  float c = cos(ang), s = sin(ang);
  return v * c + cross(axis, v) * s + axis * dot(axis, v) * (1.0 - c);
}

vec3 rotYv(vec3 v, float a) {
  float c = cos(a), s = sin(a);
  return vec3(v.x * c + v.z * s, v.y, -v.x * s + v.z * c);
}
`;

/* ----------------------------------------------------------------------------
   地表公共场：大陆 / 金穗带 / 世界河 / 高程。
   （烘培 albedo、data 两次共用，保证颜色与法线完全对齐。）
   -------------------------------------------------------------------------- */
const GLSL_SURFACE = /* glsl */ `
uniform float uSea;

vec3 dirFromUv(vec2 uv) {
  float lon = (uv.x - 0.5) * TAU;
  float lat = (uv.y - 0.5) * PI;
  return vec3(cos(lat) * cos(lon), sin(lat), cos(lat) * sin(lon));
}

float capShape(vec3 p, vec3 c, float rad) {
  float d = acos(clamp(dot(p, c), -1.0, 1.0));
  return 1.0 - smoothstep(rad * 0.28, rad, d);
}

/* 手摆的大陆与群岛（object space，z+ 朝向初始镜头）。
   先定大陆位置，再让域扭曲 fbm 决定海岸细节；海平面由 40.8% 加权分位数量化。 */
float caps(vec3 p) {
  float f = 0.0;
  f = max(f, capShape(p, normalize(vec3(-0.42, 0.28, 0.86)), 0.60));   // 万穗原（主大陆）
  f = max(f, capShape(p, normalize(vec3(-0.18, -0.44, 0.88)), 0.46));  // 南岸
  f = max(f, capShape(p, normalize(vec3(-0.80, 0.42, 0.42)), 0.42));   // 西北高地
  f = max(f, capShape(p, normalize(vec3(-0.06, 0.74, 0.67)), 0.36));   // 北陆
  f = max(f, capShape(p, normalize(vec3(0.42, -0.52, 0.74)), 0.28));   // 东南岛
  f = max(f, capShape(p, normalize(vec3(0.74, 0.14, 0.65)), 0.19));    // 东海小岛
  f = max(f, capShape(p, normalize(vec3(-0.25, 0.10, -0.96)), 0.64));  // 背面大陆
  f = max(f, capShape(p, normalize(vec3(0.52, -0.38, -0.76)), 0.48));
  f = max(f, capShape(p, normalize(vec3(0.74, 0.48, -0.46)), 0.42));
  f = max(f, capShape(p, normalize(vec3(-0.72, -0.52, -0.45)), 0.44));
  f = max(f, capShape(p, normalize(vec3(0.10, 0.82, -0.56)), 0.34));
  f = max(f, capShape(p, normalize(vec3(0.10, -0.90, 0.10)), 0.40));   // 南极陆
  f = max(f, capShape(p, normalize(vec3(0.00, 0.95, -0.10)), 0.36));   // 北极陆
  return f;
}

vec3 warpP(vec3 p) {
  return p + 0.24 * vec3(
    snoise(p * 1.55 + vec3(4.1, 1.3, 8.2)),
    snoise(p * 1.55 + vec3(-2.7, 6.4, 0.5)),
    snoise(p * 1.55 + vec3(9.3, -4.8, 2.6)));
}

float fieldAt(vec3 p) {
  vec3 w = warpP(p);
  float c = caps(normalize(w));
  float big = fbm4(w * 1.9 + vec3(2.3, 7.1, 4.6));
  float mid = fbm4(p * 4.6 + vec3(8.8, 1.2, 5.5));
  float rid = ridge3(w * 2.6 + vec3(3.0, 6.0, 1.0));
  return c * 1.06 + (big - 0.06) * 0.62 + mid * 0.20 + rid * 0.12;
}

vec2 beltCoords(vec3 p, vec3 n0) {
  vec3 e1 = normalize(cross(n0, vec3(0.31, 1.0, 0.17)));
  vec3 e2 = cross(n0, e1);
  return vec2(atan(dot(p, e2), dot(p, e1)), dot(p, n0));
}

/* 斜贯行星的金穗带（蜿蜒的发光金色河谷）。dn: 0=带心, 1=带缘 */
float diagBelt(vec3 p, vec3 n0, vec3 mid, float phase, float width, float arc0, float arc1, out float dn) {
  vec2 bc = beltCoords(p, n0);
  float a = bc.x, s = bc.y;
  float m = 0.16 * sin(a * 2.1 + phase) + 0.065 * sin(a * 5.2 + phase * 1.9 + 0.7) + 0.05 * snoise(p * 2.4 + vec3(phase));
  float d = abs(s - m);
  float w = width * (0.74 + 0.36 * (0.5 + 0.5 * snoise(p * 3.3 + vec3(phase + 5.0))) + 0.16 * sin(a * 2.7 + 1.1));
  dn = clamp(d / max(w, 1e-4), 0.0, 1.0);
  float mask = 1.0 - smoothstep(0.30, 1.0, dn);
  float arc = smoothstep(arc0, arc1, dot(p, mid));
  return mask * arc;
}

/* 沿纬圈的金穗带（南 / 北黑土大平原） */
float latBelt(vec3 p, float lat0, float width, float phase, out float dn) {
  float lon = atan(p.z, p.x);
  float lat = asin(clamp(p.y, -1.0, 1.0));
  float wv = 0.11 * sin(lon * 2.0 + phase) + 0.07 * snoise(p * 2.1 + vec3(phase, 2.0, 4.0));
  float c = lat - lat0 + wv;
  float w = width * (0.8 + 0.35 * sin(lon * 3.0 + phase * 1.7));
  dn = clamp(abs(c) / max(w, 1e-4), 0.0, 1.0);
  float m = 1.0 - smoothstep(0.30, 1.0, dn);
  float patchy = smoothstep(-0.30, 0.22, fbm4(p * 2.2 + vec3(phase * 3.0, 8.0, 1.0)));
  return m * patchy;
}

/* 蜿蜒的大河（沿大圆路径 + 正弦 / 噪声曲流） */
float riverMask(vec3 p, vec3 n0, float offset, float phase, float amp, float halfW) {
  vec2 bc = beltCoords(p, n0);
  float a = bc.x, s = bc.y;
  float m = amp * sin(a * 1.9 + phase) + amp * 0.45 * sin(a * 4.6 + phase * 2.3 + 0.5) + amp * 0.35 * snoise(p * 2.9 + vec3(phase));
  float d = abs(s - offset - m);
  return 1.0 - smoothstep(halfW * 0.42, halfW, d);
}

float heightAt(vec3 p, float f) {
  vec3 w = warpP(p);
  float landH = clamp((f - uSea) * 2.2, 0.0, 1.0);
  float ridge = ridge4(w * 3.4 + vec3(9.0, 2.0, 5.0));
  float plateau = 0.5 + 0.5 * fbm4(w * 7.0 + vec3(1.0, 6.0, 11.0));
  float elev = landH * (0.25 + 0.5 * plateau) + smoothstep(0.12, 0.55, landH) * ridge * 0.62;
  return clamp(elev, 0.0, 1.35);
}

const vec3 N_BELT1 = vec3(0.7046, 0.6268, 0.3300);   // 主金穗带（左上 → 下中）
const vec3 M_BELT1 = vec3(-0.4240, 0.0000, 0.9057);
const vec3 N_BELT2 = vec3(-0.6200, 0.6600, -0.4400); // 背面第二条
const vec3 M_BELT2 = vec3(0.4050, -0.2250, -0.8850);
`;

/* ============================================================================
   3. 烘培 pass：海平面场 / 反照率 / 法线数据 / 云 / 背景
   ========================================================================== */

/* 3.1 场：输出 enc = 0.5 + 0.5 * field，供 JS 算 40.8% 加权海平面 */
const FIELD_FRAG = /* glsl */ `
varying vec2 vUv;
${GLSL_NOISE}
${GLSL_SURFACE}
void main() {
  vec3 p = dirFromUv(vUv);
  float f = fieldAt(p);
  // 1/255 抖动：让 8-bit 场在分位数阈值附近不产生量化偏斜（水面占比因此贴近 40.8%）
  float dith = (fract(sin(dot(vUv * 4096.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * (2.0 / 255.0);
  gl_FragColor = vec4(clamp(f * 0.5 + 0.5 + dith, 0.0, 1.0), 0.0, 0.0, 1.0);
}`;

/* 3.2 反照率（sRGB 直写），A = 穗区/聚落发光掩码（夜侧穗火 & 城市微光用） */
const SURFACE_FRAG = /* glsl */ `
varying vec2 vUv;
${GLSL_NOISE}
${GLSL_SURFACE}

void main() {
  vec3 p = dirFromUv(vUv);
  float f = fieldAt(p);
  vec3 w = warpP(p);
  float land = smoothstep(uSea - 0.005, uSea + 0.008, f);
  float depth = clamp((uSea - f) / 0.30, 0.0, 1.0);
  float landH = clamp((f - uSea) * 2.2, 0.0, 1.0);
  float elev = heightAt(p, f);

  // ---- 世界河 & 支流（在颜色里先算，后面与海底合并）
  float rvA = riverMask(p, N_BELT1, 0.058, 2.1, 0.13, 0.0115);
  float rvB = riverMask(p, normalize(N_BELT1 + vec3(-0.38, 0.10, 0.06)), -0.012, 4.4, 0.11, 0.0062);
  float rvC = riverMask(p, N_BELT2, -0.045, 1.2, 0.12, 0.0068);
  float river = max(rvA, max(rvB, rvC));
  float riverCore = smoothstep(0.30, 0.92, river);
  float riverSoft = smoothstep(0.0, 0.65, river);

  // ---- 金穗带
  float dn1, dn2, dn3, dn4;
  float b1 = diagBelt(p, N_BELT1, M_BELT1, 0.6, 0.118, 0.10, 0.48, dn1);
  float b2 = diagBelt(p, N_BELT2, M_BELT2, 2.2, 0.100, 0.14, 0.52, dn2);
  float b3 = latBelt(p, -0.58, 0.125, 0.8, dn3);
  float b4 = latBelt(p, 0.40, 0.062, 3.4, dn4);
  float wheat = max(max(b1, b2 * 0.86), max(b3 * 0.88, b4 * 0.72));
  wheat *= land;
  float wbreak = 0.72 + 0.28 * (0.5 + 0.5 * snoise(p * 6.3 + vec3(4.0)));
  wheat = clamp(wheat * wbreak, 0.0, 1.0);

  // ---- 水
  float cur = fbm4(w * 4.2 + vec3(21.0, 8.0, 3.0));
  vec3 waterCol = mix(vec3(0.115, 0.545, 0.520), vec3(0.060, 0.345, 0.385), smoothstep(0.02, 0.30, depth));
  waterCol = mix(waterCol, vec3(0.038, 0.180, 0.225), smoothstep(0.30, 0.95, depth));
  waterCol *= 0.88 + 0.26 * cur;
  float swl = smoothstep(0.16, 0.55, fbm4(w * 6.0 + vec3(7.0, 31.0, 12.0)));
  waterCol += vec3(0.030, 0.070, 0.058) * swl * (1.0 - smoothstep(0.08, 0.60, depth));
  // 近岸浅绿松石 + 白浪细边
  waterCol = mix(waterCol, vec3(0.58, 0.84, 0.76), exp(-depth * 34.0) * 0.62);
  // 盐海 / 盐霜：浅水区的薄荷奶油色斑
  float salt = fbm4(p * 5.0 + vec3(44.0, 8.0, 2.0));
  waterCol = mix(waterCol, vec3(0.66, 0.79, 0.70),
    smoothstep(0.30, 0.60, salt) * smoothstep(0.10, 0.28, depth) * (1.0 - smoothstep(0.32, 0.54, depth)) * 0.52);

  // ---- 陆地
  float m1 = fbm4(p * 2.35 + vec3(14.0, 5.0, 9.0));     // 大区湿 / 燥
  float m2 = fbm4(p * 4.6 + vec3(3.0, 17.0, 6.0));       // 土色斑块
  float m3 = fbm4(p * 10.0 + vec3(8.0, 2.0, 5.0));       // 细粒
  float m4 = fbm4(p * 1.65 + vec3(22.0, 11.0, 3.0));     // 大区色相
  float h1 = m4 * 0.86 + m2 * 0.34 + m1 * 0.20;
  vec3 lc = mix(vec3(0.665, 0.465, 0.245), vec3(0.845, 0.66, 0.37), smoothstep(-0.28, 0.18, h1));
  // 奶油色 / 浅砂大平原
  lc = mix(lc, vec3(0.92, 0.815, 0.59), smoothstep(0.02, 0.38, h1) * 0.62);
  // 赭红陶土（成片，低饱和）
  lc = mix(lc, vec3(0.655, 0.37, 0.20), smoothstep(0.16, 0.50, -h1 * 0.9 + m2 * 0.22) * 0.52);
  // 金绿 / 橄榄河谷湿斑
  lc = mix(lc, vec3(0.50, 0.47, 0.225), smoothstep(0.22, 0.56, m1 * 0.75 - m2 * 0.35) * 0.40);
  // 高程：只让高地和山脊变暖赭 / 奶油，平原保持麦金（别整颗变红）
  float hh = clamp((elev - 0.52) / 0.52, 0.0, 1.0);
  lc = mix(lc, vec3(0.68, 0.42, 0.225), smoothstep(0.30, 0.84, hh) * 0.48);
  lc = mix(lc, vec3(0.93, 0.85, 0.665), smoothstep(0.80, 1.0, hh) * 0.72);
  // 海岸砂带
  lc = mix(lc, vec3(0.885, 0.765, 0.52), (1.0 - smoothstep(0.0, 0.085, landH)) * 0.60);
  lc *= 0.935 + 0.12 * (m3 * 0.5 + 0.5);

  // ---- 金穗带：大片发光的麦海 / 梯田纹理
  float wg = 0.5 + 0.5 * fbm4(w * 8.0 + vec3(5.0, 9.0, 13.0));
  float rows1 = 0.91 + 0.09 * sin(dn1 * 34.0 + 1.8 * snoise(p * 11.0 + vec3(2.0)));
  float rows3 = 0.91 + 0.09 * sin(dn3 * 26.0 + 1.7 * snoise(p * 11.0 + vec3(6.0)));
  float rows = mix(rows3, rows1, b1 / max(b1 + b3, 1e-3));
  vec3 wcol = mix(vec3(0.90, 0.635, 0.23), vec3(1.0, 0.845, 0.43), wg);
  wcol = mix(wcol, vec3(1.0, 0.945, 0.68), smoothstep(0.55, 0.95, wg) * 0.60);
  wcol *= rows;
  wcol *= 0.92 + 0.16 * (0.5 + 0.5 * snoise(p * 17.0 + vec3(9.0)));
  // 带缘暖赭过渡
  lc = mix(lc, vec3(0.91, 0.70, 0.345), smoothstep(0.20, 0.92, wheat) * 0.50);
  lc = mix(lc, wcol, smoothstep(0.14, 0.78, wheat) * 0.95);
  // 河岸沃土（金绿）
  lc = mix(lc, vec3(0.50, 0.49, 0.24), riverSoft * (1.0 - riverCore) * 0.42);

  // ---- 河面
  vec3 rcol = mix(vec3(0.055, 0.315, 0.35), vec3(0.10, 0.46, 0.46), 0.5 + 0.5 * cur);
  rcol = mix(rcol, vec3(0.62, 0.82, 0.72), exp(-riverCore * 6.0) * 0.0);   // 保留
  vec3 col = mix(waterCol, lc, land);
  col = mix(col, rcol, riverCore * 0.95);

  float grain = clamp(wheat * 0.95 + riverSoft * 0.25 + 0.06, 0.0, 1.0);
  col = clamp(col, 0.0, 1.0);

  // 细颗粒抖动，避免渐变色带
  float dith = (fract(sin(dot(vUv * 8192.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * (1.5 / 255.0);
  gl_FragColor = vec4(col + dith, grain);
}`;

/* 3.3 法线扰动数据：RG = 高度梯度（编码 0.5±0.5），B = 水掩码，A = 高程 */
const DATA_FRAG = /* glsl */ `
varying vec2 vUv;
${GLSL_NOISE}
${GLSL_SURFACE}

void main() {
  vec3 p = dirFromUv(vUv);
  float f = fieldAt(p);
  float land = smoothstep(uSea - 0.005, uSea + 0.008, f);

  float rvA = riverMask(p, N_BELT1, 0.058, 2.1, 0.13, 0.0115);
  float rvB = riverMask(p, normalize(N_BELT1 + vec3(-0.38, 0.10, 0.06)), -0.012, 4.4, 0.11, 0.0062);
  float rvC = riverMask(p, N_BELT2, -0.045, 1.2, 0.12, 0.0068);
  float riverCore = smoothstep(0.30, 0.92, max(rvA, max(rvB, rvC)));
  float water = max(1.0 - land, riverCore);

  // 切向基：T = ∂/∂lon, B = ∂/∂lat
  vec3 T = normalize(vec3(-p.z, 0.0, p.x) + vec3(1e-5));
  vec3 B = normalize(vec3(-p.y * p.x, 1.0 - p.y * p.y, -p.y * p.z) + vec3(0.0, 1e-5, 0.0));
  float e = 0.0022;

  float hC = heightAt(p, f);
  float hR = heightAt(normalize(p + T * e), fieldAt(normalize(p + T * e)));
  float hL = heightAt(normalize(p - T * e), fieldAt(normalize(p - T * e)));
  float hU = heightAt(normalize(p + B * e), fieldAt(normalize(p + B * e)));
  float hD = heightAt(normalize(p - B * e), fieldAt(normalize(p - B * e)));
  float gx = clamp((hR - hL) * 3.6, -1.0, 1.0);
  float gy = clamp((hU - hD) * 3.6, -1.0, 1.0);

  // 海面细浪（给高光一点碎闪）
  float ew = 0.0015;
  vec3 pR = normalize(p + T * ew), pL = normalize(p - T * ew);
  vec3 pU = normalize(p + B * ew), pD = normalize(p - B * ew);
  float wvR = snoise(pR * 30.0 + vec3(0.0, 4.0, 9.0)) * 0.6 + snoise(pR * 57.0 + vec3(3.0)) * 0.34;
  float wvL = snoise(pL * 30.0 + vec3(0.0, 4.0, 9.0)) * 0.6 + snoise(pL * 57.0 + vec3(3.0)) * 0.34;
  float wvU = snoise(pU * 30.0 + vec3(0.0, 4.0, 9.0)) * 0.6 + snoise(pU * 57.0 + vec3(3.0)) * 0.34;
  float wvD = snoise(pD * 30.0 + vec3(0.0, 4.0, 9.0)) * 0.6 + snoise(pD * 57.0 + vec3(3.0)) * 0.34;
  float wgx = clamp((wvR - wvL) * 1.1, -1.0, 1.0);
  float wgy = clamp((wvU - wvD) * 1.1, -1.0, 1.0);

  gx = mix(gx, wgx, water);
  gy = mix(gy, wgy, water);

  gl_FragColor = vec4(gx * 0.5 + 0.5, gy * 0.5 + 0.5, water, clamp(hC, 0.0, 1.0));
}`;

/* 3.4 云：R = 主云带 / 气旋，G = 高空卷云丝 */
const CLOUD_FRAG = /* glsl */ `
varying vec2 vUv;
${GLSL_NOISE}

vec3 dirFromUv(vec2 uv) {
  float lon = (uv.x - 0.5) * TAU;
  float lat = (uv.y - 0.5) * PI;
  return vec3(cos(lat) * cos(lon), sin(lat), cos(lat) * sin(lon));
}

vec3 cCyclone(vec3 p, vec3 axis, float strength, float rad) {
  float d = acos(clamp(dot(p, axis), -1.0, 1.0));
  float k = strength * exp(-pow(d / rad, 2.0));
  return rotAxis(p, axis, k);
}

void main() {
  vec3 p = dirFromUv(vUv);
  vec3 c1 = normalize(vec3(0.62, 0.15, 0.77));
  vec3 c2 = normalize(vec3(-0.44, -0.47, 0.76));
  vec3 c3 = normalize(vec3(-0.24, 0.18, -0.95));
  vec3 c4 = normalize(vec3(0.52, -0.48, -0.71));

  vec3 q = p;
  q = cCyclone(q, c1, 2.2, 0.185);
  q = cCyclone(q, c2, -1.7, 0.150);
  q = cCyclone(q, c3, 1.9, 0.200);
  q = cCyclone(q, c4, -1.5, 0.170);

  vec3 w = q + 0.12 * vec3(
    snoise(q * 2.8 + vec3(1.0, 5.0, 2.0)),
    snoise(q * 2.8 + vec3(5.0, 1.0, 8.0)),
    snoise(q * 2.8 + vec3(9.0, 3.0, 4.0)));

  float lat = asin(clamp(p.y, -1.0, 1.0));
  float lon = atan(p.z, p.x);

  // 纬向云带权重：几条窄带；带外稀薄
  float band = 0.5 + 0.5 * sin(lat * 6.0 + 0.55 + 0.58 * sin(lon * 2.1 + 0.6));
  float bands = smoothstep(0.30, 0.86, band);

  // 大尺度云团（稀疏） + 中尺度破碎 + 细尺度撕边
  float low = 0.5 + 0.5 * fbm4(vec3(w.x * 1.75, w.y * 3.25, w.z * 1.75) * 1.15 + vec3(21.0, 3.0, 7.0));
  float mid = 0.5 + 0.5 * fbm5(vec3(w.x * 4.2, w.y * 8.2, w.z * 4.2) * 1.25 + vec3(2.0, 8.0, 1.0));
  float fine = 0.5 + 0.5 * fbm4(vec3(w.x * 9.5, w.y * 14.0, w.z * 9.5) + vec3(12.0, 4.0, 9.0));

  float field = low * 0.58 + mid * 0.32 + fine * 0.10;
  float thr = 0.585 - 0.125 * bands;
  float d = smoothstep(thr, thr + 0.138, field);
  d *= (0.52 + 0.48 * bands);
  d *= 0.74 + 0.26 * smoothstep(0.32, 0.72, mid);
  d = clamp(d * 0.95, 0.0, 0.92);

  // 气旋：眼壁环 + 风眼清空（可见面两个）
  float dc1 = acos(clamp(dot(p, c1), -1.0, 1.0));
  float dc2 = acos(clamp(dot(p, c2), -1.0, 1.0));
  float ring1 = exp(-pow((dc1 - 0.135) / 0.070, 2.0)) * (0.42 + 0.58 * mid);
  float ring2 = exp(-pow((dc2 - 0.105) / 0.055, 2.0)) * (0.34 + 0.56 * mid);
  d = max(d, max(ring1 * 0.80, ring2 * 0.62));
  d *= 1.0 - 0.85 * exp(-pow(dc1 / 0.035, 2.0));
  d *= 1.0 - 0.75 * exp(-pow(dc2 / 0.030, 2.0));

  // 高空卷云丝（稀薄长丝）
  vec3 w2 = q * 1.6 + 0.14 * vec3(snoise(q * 3.1 + vec3(7.0)), snoise(q * 3.1 + vec3(2.0)), snoise(q * 3.1 + vec3(5.0)));
  float ci = 0.5 + 0.5 * fbm4(vec3(w2.x * 2.4, w2.y * 9.0, w2.z * 2.4) + vec3(31.0, 4.0, 12.0));
  ci = smoothstep(0.60, 0.84, ci) * (0.30 + 0.70 * bands);

  gl_FragColor = vec4(clamp(d, 0.0, 1.0), clamp(ci, 0.0, 1.0), 0.0, 1.0);
}`;

/* 3.5 背景：深墨绿星空 + 暖金 / 青绿星云 + 谷尘带 + 4 层星点
   uCenterUV / uRadiusUV 让星云与暖辉围绕行星位置（随布局适配） */
const BG_FRAG = /* glsl */ `
varying vec2 vUv;
uniform vec2 uRes;
uniform float uDpr;
uniform vec2 uCenterUV;
uniform float uRadiusUV;

float hash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i), b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0)), d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float fbm2(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) {
    s += a * vnoise(p);
    p = p * 2.03 + vec2(17.3, 9.1);
    a *= 0.5;
  }
  return s;
}

vec3 starLayer(vec2 P, float cell, float density, float seed, float sizepx, float bright, float glint) {
  vec2 g = floor(P / cell);
  vec2 f = fract(P / cell);
  float h = hash21(g + seed);
  if (h > density) return vec3(0.0);
  vec2 pos = vec2(hash21(g + seed + 4.7), hash21(g + seed + 17.3));
  vec2 dv = (f - pos) * cell;
  float dd = dot(dv, dv);
  float hs = hash21(g + seed + 31.1);
  float sz = sizepx * mix(0.72, 1.28, hs);
  float core = exp(-dd / (sz * sz));
  float glow = exp(-sqrt(dd) / (sz * 2.3)) * 0.20;
  float b = mix(0.42, 1.0, hash21(g + seed + 53.7));
  vec3 tint = mix(vec3(0.70, 0.87, 0.85), vec3(1.0, 0.84, 0.62), hash21(g + seed + 77.7));
  tint = mix(tint, vec3(1.0, 0.96, 0.86), hash21(g + seed + 91.3) * 0.68);
  float gl = 0.0;
  if (glint > 0.0) {
    float ax = abs(dv.x), ay = abs(dv.y);
    gl = glint * (exp(-ax / (sz * 3.2) - ay * ay / (sz * sz * 0.22)) + exp(-ay / (sz * 3.2) - ax * ax / (sz * sz * 0.22)));
  }
  return tint * (core * 1.35 + glow + gl) * bright * b;
}

void main() {
  vec2 uv = vUv;
  float aspect = uRes.x / uRes.y;
  vec2 q = vec2((uv.x - uCenterUV.x) * aspect, uv.y - uCenterUV.y) / uRadiusUV;  // 行星半径 = 1
  vec2 fc = vec2(uv.x * aspect, uv.y);

  // 深墨绿底
  vec3 col = mix(vec3(0.0056, 0.0145, 0.0140), vec3(0.0115, 0.0300, 0.0262), smoothstep(0.0, 1.0, uv.y * 0.72 + 0.14));
  col += vec3(0.010, 0.020, 0.016) * smoothstep(0.3, 1.0, fc.x / aspect);
  float d = length(q);
  // 行星后的暖金雾辉
  float halo = exp(-d * 0.58) * 0.55 + exp(-d * 0.25) * 0.16;
  col += vec3(0.44, 0.22, 0.075) * halo * 0.38;

  // 星云（域扭曲 fbm）：青绿大幕 + 暖金云团
  vec2 nq = q * vec2(0.60, 0.82) + vec2(2.7, 4.1);
  vec2 wv = vec2(fbm2(nq * 0.9 + 1.7), fbm2(nq * 0.9 + 8.3)) - 0.5;
  float n1 = fbm2(nq + 1.5 * wv + vec2(3.1, 0.4));
  float n2 = fbm2(nq * 1.7 + 0.8 * wv + vec2(11.0, 5.0));
  float n3 = fbm2(nq * 0.55 + vec2(21.0, 3.0));
  float tealMask = smoothstep(0.44, 0.78, n1) * (0.35 + 0.65 * smoothstep(0.9, -0.6, q.x * 0.7 - q.y * 0.3));
  col += vec3(0.020, 0.098, 0.082) * pow(tealMask, 1.35) * 0.95;
  float amberMask = smoothstep(0.50, 0.84, n2) * (0.35 + 0.65 * smoothstep(-0.5, 0.8, q.x * 0.5 + q.y * 0.6));
  col += vec3(0.255, 0.135, 0.048) * pow(amberMask, 1.45) * 0.62;
  float dust = smoothstep(0.50, 0.82, n3);
  col *= 1.0 - 0.30 * dust;

  // 谷尘带（斜穿画面的星带 + 薄暖雾）
  float bc = dot(q, normalize(vec2(0.46, 0.89))) - 0.12;
  float band = exp(-bc * bc / 0.16);
  col += vec3(0.042, 0.064, 0.052) * band * 0.58;
  col += vec3(0.055, 0.034, 0.014) * exp(-bc * bc / 0.05) * 0.5;

  // 星点（按设备像素铺，4 层 + 亮星十字芒）；谷尘带里更密
  vec2 sp = uv * uRes;
  float S = uDpr;
  float dens = 0.55 + 0.95 * band;
  vec3 st = vec3(0.0);
  st += starLayer(sp, 12.0 * S, 0.16 * dens, 3.7, 0.52 * S, 0.62, 0.0);
  st += starLayer(sp, 37.0 * S, 0.22 * dens, 17.3, 0.82 * S, 0.98, 0.0);
  st += starLayer(sp, 91.0 * S, 0.26 * dens, 41.1, 1.30 * S, 1.12, 0.14);
  st += starLayer(sp, 215.0 * S, 0.34 * dens, 73.9, 1.95 * S, 1.22, 0.52);
  // 右下角略稀疏一点，让行星成为主角
  float starBal = 0.72 + 0.28 * smoothstep(1.1, 0.15, d);
  col += st * starBal;

  // 轻微抖动防色带
  col += (hash21(gl_FragCoord.xy + 3.0) - 0.5) * (2.0 / 255.0);
  gl_FragColor = vec4(max(col, 0.0), 1.0);
}`;

/* ============================================================================
   4. 合成 pass（唯一每帧 draw call）
   ========================================================================== */
const COMP_FRAG = /* glsl */ `
varying vec2 vUv;

uniform sampler2D uBg;
uniform sampler2D uAlbedo;
uniform sampler2D uData;
uniform sampler2D uCloud;

uniform vec2 uCss;
uniform float uDpr;
uniform vec3 uPlanet;        // cx, cy, r (css px)
uniform vec3 uMoon;          // cx, cy, r (css px)
uniform vec2 uRingAB;        // 内环 a,b (css px)
uniform float uRingTilt;
uniform vec2 uOuterAB;       // 外轨道 a,b (css px)
uniform float uOuterTilt;
uniform float uScrimLeft;
uniform float uScrimBottom;
uniform float uScrimBottomStart;

uniform vec2 uPorts[9];      // css px
uniform vec3 uPortMeta[9];   // size css, glow css, phase
uniform vec3 uShip;          // css x, y, angle(y-down)
uniform float uShipVis;

uniform mat3 uInvRot;        // world -> object
uniform vec3 uLight;         // world (x right, y up, z to viewer)
uniform vec3 uLightObj;
uniform vec3 uViewObj;
uniform float uTime;
uniform float uCloudDrift;
uniform vec2 uParallax;      // 鼠标视差 (-1..1)：只轻轻移星野，不动行星/星环

const float PI = 3.141592653589793;
const float TAU = 6.283185307179586;

float hash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

vec3 rotY(vec3 v, float a) {
  float c = cos(a), s = sin(a);
  return vec3(v.x * c + v.z * s, v.y, -v.x * s + v.z * c);
}

vec2 dirUv(vec3 d) {
  return vec2(atan(d.z, d.x) / TAU + 0.5, asin(clamp(d.y, -1.0, 1.0)) / PI + 0.5);
}

/* 椭圆轨道：返回 (到椭圆线的近似距离 px, 参数角 t, 是否在行星背后) */
vec3 ellipseInfo(vec2 P, vec3 planet, vec2 ab, float tilt) {
  vec2 du = vec2(P.x - planet.x, -(P.y - planet.y));
  float c = cos(tilt), s = sin(tilt);
  vec2 e = vec2(du.x * c + du.y * s, -du.x * s + du.y * c);
  vec2 se = e / max(ab, vec2(1.0));
  float t = atan(se.y, se.x);
  vec2 pw = ab * se;                                     // 椭圆上同参数角的点
  float pwlen = length(pw);
  float f = dot(se, se);
  float g = length(e / max(ab * ab, vec2(1.0)));
  float dist = abs(f - 1.0) / (2.0 * g + 1e-5);
  float behind = step(0.0, pw.y);
  float rr = length(vec2(du.x * c + du.y * s, -du.x * s + du.y * c));
  return vec3(dist, t, behind * step(rr, planet.z * 1.01));
}

void main() {
  vec2 P = vec2(vUv.x * uCss.x, (1.0 - vUv.y) * uCss.y);   // css px，y 向下
  float yDown = 1.0 - vUv.y;
  // 星野比行星略深一层：鼠标视差 + 极慢的呼吸漂移，给静态全屏 shader 一点“镜头在呼吸”的感觉。
  vec2 bgUv = vUv + vec2(sin(uTime * 0.07) * 0.0018, cos(uTime * 0.055) * 0.0013)
            + uParallax * vec2(0.007, 0.004);
  vec3 col = texture2D(uBg, bgUv).rgb;

  vec2 sun2 = normalize(vec2(uLight.x, -uLight.y));
  vec2 q = (P - uPlanet.xy) / uPlanet.z;
  float r2 = dot(q, q);
  float r = sqrt(r2);
  float R = uPlanet.z;
  float aa = 0.8 / R;               // 抗锯齿宽度：约 0.8 css px（r 是归一化到半径的坐标）

  // ----- 行星外圈金橙大气 halo（先加；行星盘面稍后覆盖内部）
  float dpx = r * R - R;
  float dn = max(dpx, 0.0) / R;
  float sd = dot(q / max(r, 1e-5), sun2);
  float sunHalo = 0.22 + 0.78 * smoothstep(-0.80, 0.85, sd);
  float haloN = exp(-dn / 0.038) * 0.44 + exp(-dn / 0.105) * 0.25 + exp(-dn / 0.30) * 0.12;
  // 丰垣方向的晨昏辉光（太阳侧的亮斑 / 大气前向散射）
  vec2 sunLimb = q - sun2;
  float sunSpot = exp(-dot(sunLimb, sunLimb) / 0.032) * smoothstep(-0.02, 0.03, dpx / R);
  haloN *= 1.0 + 1.25 * sunSpot;
  col += vec3(1.0, 0.84, 0.55) * sunSpot * 0.22;
  col += vec3(1.0, 0.61, 0.30) * haloN * sunHalo;
  // 一点点更冷的青绿外晕，让金橙不脏
  col += vec3(0.12, 0.30, 0.25) * exp(-dn / 0.42) * 0.075 * (1.0 - sunHalo * 0.5);

  // ----- 行星盘面
  if (r2 < 1.16) {
    vec3 nW = vec3(q.x, -q.y, sqrt(max(0.0, 1.0 - r2)));   // y up
    vec3 nObj = uInvRot * nW;

    vec4 alb4 = texture2D(uAlbedo, dirUv(nObj));
    vec4 dat = texture2D(uData, dirUv(nObj));
    vec3 albS = alb4.rgb;
    float grain = alb4.a;
    vec2 g = dat.rg * 2.0 - 1.0;
    float water = dat.b;
    float elev = dat.a;

    // 法线扰动（地表高度梯度 / 海面细浪）
    vec3 T = normalize(vec3(-nObj.z, 0.0, nObj.x) + vec3(1e-5));
    vec3 B = normalize(vec3(-nObj.y * nObj.x, 1.0 - nObj.y * nObj.y, -nObj.y * nObj.z) + vec3(0.0, 1e-5, 0.0));
    float bumpK = mix(0.95, 0.30, water);
    vec3 nP = normalize(nObj - bumpK * (g.x * T + g.y * B));

    float ndl = dot(nP, uLightObj);
    float ndlS = dot(nObj, uLightObj);
    float dayMix = smoothstep(-0.16, 0.06, ndlS);

    vec3 alb = pow(max(albS, 0.0), vec3(2.2));             // 线性空间

    // 直射 + 大气漫射：暖金晨昏线
    float sunTerm = 0.026 + 2.02 * pow(clamp(ndl + 0.012, 0.0, 1.0), 1.42);
    vec3 lit = alb * sunTerm;
    float tb = smoothstep(-0.05, 0.10, ndl) * (1.0 - smoothstep(0.10, 0.40, ndl));
    lit += alb * vec3(1.0, 0.32, 0.085) * tb * 1.12;
    lit += alb * vec3(0.020, 0.034, 0.040) * (0.45 + 0.55 * clamp(ndlS, 0.0, 1.0));

    // 海面高光（Blinn）
    vec3 H = normalize(uLightObj + uViewObj);
    float nh = max(dot(nP, H), 0.0);
    float spec = pow(nh, 150.0) * 2.1 + pow(nh, 22.0) * 0.10;
    lit += vec3(1.0, 0.86, 0.62) * spec * water * smoothstep(-0.06, 0.22, ndlS);

    // 胶片曲线 → sRGB
    vec3 disp = pow(clamp(lit * 1.04 / (1.0 + lit * 0.31), 0.0, 1.0), vec3(0.4545));

    // 夜侧：深青底 + 穗带夜火（微光）
    vec3 nightDisp = albS * vec3(0.046, 0.076, 0.094) + vec3(0.0022, 0.0052, 0.0072);
    disp = mix(nightDisp, disp, dayMix);

    // ---- 云（相对地表慢慢漂移；投影到地表上）
    vec3 cObj = rotY(nObj, uCloudDrift);
    vec4 cl = texture2D(uCloud, dirUv(cObj));
    float dens = cl.r;
    float cirrus = cl.g;
    vec3 cSh = normalize(cObj + 0.05 * uLightObj);
    float shadow = texture2D(uCloud, dirUv(cSh)).r;
    disp *= 1.0 - 0.34 * shadow * smoothstep(0.04, 0.5, dens);

    float cd = smoothstep(-0.18, 0.42, ndlS);
    vec3 cloudLit = mix(vec3(0.045, 0.072, 0.086), vec3(0.955, 0.885, 0.75), cd);
    cloudLit += vec3(1.0, 0.46, 0.17) * tb * 0.55;
    cloudLit *= 0.80 + 0.26 * smoothstep(0.2, 0.9, dens);
    float ca = smoothstep(0.04, 0.66, dens) * mix(0.28, 0.77, cd);
    disp = mix(disp, cloudLit, ca);
    disp = mix(disp, vec3(1.0, 0.91, 0.78), cirrus * 0.18 * (0.20 + 0.80 * cd));

    // 穗带在受光面的微微 "发光" 感
    disp += vec3(1.0, 0.78, 0.40) * grain * dayMix * 0.075;

    // ---- 夜侧穗火 / 港口微光（沿金穗带散落的暖点）
    float lightMask = 1.0 - smoothstep(-0.22, 0.01, ndlS);
    vec3 gp = nObj * 74.0;
    vec3 gi = floor(gp);
    vec3 gf = fract(gp) - 0.5;
    float hh = hash31(gi);
    vec3 jit = vec3(hash31(gi + 1.3), hash31(gi + 7.1), hash31(gi + 3.7)) - 0.5;
    float dotv = smoothstep(0.24, 0.0, length(gf - jit * 0.55)) * step(0.68, hh);
    float coastM = (1.0 - smoothstep(0.10, 0.42, elev)) * (1.0 - water);
    float settle = max(smoothstep(0.18, 0.62, grain) * 0.92 + 0.28, coastM * 0.70);
    disp += vec3(1.0, 0.63, 0.28) * dotv * settle * lightMask * 1.65;
    disp += albS * grain * lightMask * 0.15 * vec3(1.0, 0.76, 0.42);

    // ---- 盘内大气：Fresnel 金橙边 + 细亮线
    float rim = pow(1.0 - clamp(nW.z, 0.0, 1.0), 3.2);
    float rimSun = 0.30 + 0.70 * smoothstep(-0.45, 0.45, ndlS);
    disp += vec3(1.0, 0.57, 0.26) * rim * rimSun * 0.70;
    float rimTight = pow(1.0 - clamp(nW.z, 0.0, 1.0), 9.0);
    disp += vec3(1.0, 0.76, 0.45) * rimTight * rimSun * 0.46;

    float diskA = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, r);
    col = mix(col, disp, diskA);
  }

  // ----- 内环（环垣九港轨道弧）：前半弧压在行星前，后半弧没入行星背后
  {
    vec3 ei = ellipseInfo(P, uPlanet, uRingAB, uRingTilt);
    float dist = ei.x, tt = ei.y, hidden = ei.z;
    float w = 0.85 * 1.0;
    float line = exp(-dist * dist / (w * w * 1.8)) * 0.32 + exp(-dist * dist / (w * w * 16.0)) * 0.11;
    // 沿弧微亮（港口附近略亮）
    float stripe = 0.72 + 0.28 * pow(max(0.0, cos(tt * 3.0 + 0.4)), 6.0);
    col += vec3(1.0, 0.78, 0.46) * line * (1.0 - hidden) * stripe;

    // 九港：九点微光（带缓慢呼吸）
    for (int i = 0; i < 9; i++) {
      vec2 dp = P - uPorts[i];
      float d2 = dot(dp, dp);
      float sz = uPortMeta[i].x;
      float gl = uPortMeta[i].y;
      float ph = uPortMeta[i].z;
      float tw = 0.74 + 0.26 * sin(uTime * 0.82 + ph);
      float core = exp(-d2 / max(sz * sz, 1e-4));
      float glow = exp(-d2 / max(gl * gl, 1e-4));
      float ring = exp(-pow((sqrt(d2) - sz * 2.4) / max(sz * 0.64, 0.4), 2.0)) * 0.16;
      col += vec3(1.0, 0.70, 0.36) * (glow * 0.46 + ring) * tw * step(0.01, sz);
      col += vec3(1.0, 0.94, 0.80) * core * 1.5 * tw * step(0.01, sz);
      // 十字星芒（给最大的两三个港口）
      if (i == 3 || i == 4 || i == 6) {
        vec2 adp = abs(dp);
        float spike = exp(-adp.x / (sz * 2.6) - adp.y * adp.y / (sz * sz * 0.28))
                    + exp(-adp.y / (sz * 2.6) - adp.x * adp.x / (sz * sz * 0.28));
        col += vec3(1.0, 0.86, 0.62) * spike * 0.42 * tw * step(0.01, sz);
      }
    }
  }

  // ----- 外轨道弧（细、淡；镰月与穗舟挂在上面）
  {
    vec3 ei = ellipseInfo(P, uPlanet, uOuterAB, uOuterTilt);
    float dist = ei.x, tt = ei.y, hidden = ei.z;
    float w = 0.78;
    float line = exp(-dist * dist / (w * w * 1.6)) * 0.155;
    // 虚线段
    float dash = smoothstep(0.42, 0.50, abs(fract(tt / TAU * 44.0) - 0.5) * 2.0);
    col += vec3(1.0, 0.80, 0.50) * line * (1.0 - hidden) * (0.35 + 0.65 * dash);
  }

  // ----- 穗舟剪影（沿外轨道缓缓绕行）
  if (uShipVis > 0.05) {
    vec2 sp = P - uShip.xy;
    float ca = cos(uShip.z), sa = sin(uShip.z);
    vec2 lp = vec2(sp.x * ca + sp.y * sa, -sp.x * sa + sp.y * ca) / uShipVis;
    // 船身：细长梭形（约 20×3.4 css px）
    float hull = pow(abs(lp.x) / 9.5, 1.9) + pow(abs(lp.y) / 1.75, 2.15);
    float hm = 1.0 - smoothstep(0.78, 1.04, hull);
    // 桅与帆
    float mast = (1.0 - smoothstep(0.30, 0.75, abs(lp.x + 1.1))) * smoothstep(-6.2, -5.2, lp.y) * (1.0 - smoothstep(-1.3, -0.7, lp.y));
    float sail = 1.0 - smoothstep(0.78, 1.05, length(vec2(lp.x - 0.2, lp.y + 3.1) / vec2(3.6, 3.1)));
    sail *= 1.0 - smoothstep(-1.55, -0.85, lp.y);
    float sm = clamp(hm + mast * 0.9 + sail, 0.0, 1.0);
    // 剪影 + 金边
    vec3 shipCol = mix(vec3(0.024, 0.042, 0.044), vec3(0.96, 0.74, 0.44), clamp(hm * 0.16 + sail * 0.34 + mast * 0.2, 0.0, 1.0));
    col = mix(col, shipCol, sm * 0.96);
    // 帆缘暖光 & 舷窗
    float rimS = abs(hull - 1.0);
    col += vec3(1.0, 0.72, 0.34) * exp(-rimS * rimS / 0.018) * hm * 0.55;
    float lights = exp(-pow((lp.x - 2.0) / 0.75, 2.0) - pow(lp.y / 0.65, 2.0))
                 + exp(-pow((lp.x - 4.2) / 0.65, 2.0) - pow(lp.y / 0.6, 2.0)) * 0.8
                 + exp(-pow((lp.x + 3.0) / 0.65, 2.0) - pow(lp.y / 0.6, 2.0)) * 0.7;
    col += vec3(1.0, 0.78, 0.44) * lights * hm * 1.15;
    col += vec3(1.0, 0.62, 0.28) * exp(-dot(sp, sp) / 140.0) * 0.15;
  }

  // ----- 镰月（单卫星；杏白月牙，亮面朝丰垣 = 左上）
  {
    vec2 mm = (P - uMoon.xy) / uMoon.z;
    float mr = length(mm);
    if (mr < 3.2) {
      float aam = 1.4 / uMoon.z;
      float disc = 1.0 - smoothstep(1.0 - aam, 1.0 + aam, mr);
      vec2 sc = mm - (-sun2) * 0.425;
      float srr = length(sc);
      float shade = 1.0 - smoothstep(0.982 - aam, 0.982 + aam, srr);
      float cres = clamp(disc - shade, 0.0, 1.0);
      // 月面：杏白 + 淡淡的月海斑
      float mare = 0.5 + 0.5 * (snoiseish(mm * 2.4 + vec2(3.0, 7.0)));
      vec3 moonCol = mix(vec3(0.86, 0.70, 0.46), vec3(1.0, 0.94, 0.80), 0.35 + 0.65 * mare);
      moonCol *= 0.84 + 0.16 * sqrt(max(0.0, 1.0 - mr * mr));
      moonCol = mix(moonCol, vec3(1.0, 0.80, 0.48), smoothstep(0.66, 1.0, mr) * 0.40);
      // 月晕
      col += vec3(1.0, 0.72, 0.42) * (exp(-max(mr - 1.0, 0.0) * 2.4) * 0.26 + exp(-mr * 0.85) * 0.055);
      // 暗面：极淡的地照
      col += vec3(0.10, 0.11, 0.095) * disc * (1.0 - cres) * 0.22;
      col = mix(col, moonCol, cres);
    }
  }

  // ----- 压暗遮罩（桌面左 / 窄屏下）与四角暗角
  float scrimL = 1.0 - uScrimLeft * smoothstep(0.56, 0.02, vUv.x);
  float scrimB = 1.0 - uScrimBottom * smoothstep(uScrimBottomStart, 1.0, yDown);
  float aspect = uCss.x / uCss.y;
  vec2 cv = (vUv - 0.5) * vec2(max(aspect, 1.0), 1.0);
  float vig = 0.80 + 0.20 * smoothstep(1.10, 0.32, length(cv));
  col *= scrimL * scrimB * vig;
  // 桌面右下角轻收一点
  col *= 1.0 - 0.14 * smoothstep(0.72, 1.0, vUv.x) * smoothstep(0.72, 1.0, yDown);

  // 轻微胶片颗粒（极淡，遮渐变色带）
  col += (hash21(gl_FragCoord.xy * 0.71 + fract(uTime) * 3.1) - 0.5) * (2.2 / 255.0);
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

/* snoiseish: 只在月面用的小 2D 值噪声（避免把整段 3D simplex 塞进合成 shader） */
const COMP_FRAG_FULL = COMP_FRAG.replace(
  'float hash31(vec3 p) {',
  `float snoiseish(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i), b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0)), d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float hash31(vec3 p) {`
);

/* ============================================================================
   5. 舞台
   ========================================================================== */
const RT_W = 2048, RT_H = 1024;
const FIELD_W = 1024, FIELD_H = 512;
const TARGET_WATER = 0.408;          // 正典：表面 40.8% 是水

class PlanetStage {
  constructor(opts) {
    this.opts = opts || {};
    this.canvas = opts.canvas;
    this.disposed = false;
    this.ready = false;
    this.contextLost = false;
    this._listeners = [];
    this._raf = 0;
    this._lastT = 0;
    this._time = 0;
    this._spin = SPIN_BASE;
    this._inertia = 0;
    this._drag = null;
    this._pointer = { x: 0, y: 0, tx: 0, ty: 0 };
    this._hover = false;
    this._frames = 0;
    this._fps = 0;
    this._frameMs = 0;
    this._bakeMs = 0;
    this._waterFraction = 0;
    this._litWaterFraction = 0;
    this._dprCap = clamp(typeof opts.dprCap === 'number' ? opts.dprCap : DPR_CAP, 0.5, 2);
    this._dpr = 1;
    this._cssW = 0;
    this._cssH = 0;
    this._layout = null;
    this._resizeQueued = false;
    this._bgW = 0;
    this._bgH = 0;
    this._saved = {};
    this._manualReduced = typeof opts.reducedMotion === 'boolean';
    this._reduced = this._manualReduced ? !!opts.reducedMotion : false;
    this._mql = null;

    this._qSpin = new THREE.Quaternion();
    this._qWorld = new THREE.Quaternion();
    this._m4 = new THREE.Matrix4();
    this._m3 = new THREE.Matrix3();
    this._tmpV = new THREE.Vector3();

    this._initRenderer();
    this._initPipeline();
    this._attachEvents();
    this._bakeSurface();          // 分位数海平面 → albedo / data / cloud
    this.resize(true);            // 布局 → 背景烘焙 → 首帧
    this._renderNow();
    if (!this._reduced && !document.hidden) this._start();

    this.ready = true;
    this.canvas.dataset.planet = 'webgl';
  }

  /* ------------------------------------------------------------------ GL 初始化 */
  _initRenderer() {
    const canvas = this.canvas;
    if (!canvas || typeof canvas.getContext !== 'function') throw new Error('planet: canvas missing');
    const attrs = {
      alpha: false, antialias: false, depth: false, stencil: false,
      premultipliedAlpha: false, preserveDrawingBuffer: false,
      powerPreference: 'high-performance', failIfMajorPerformanceCaveat: false,
    };
    const gl = canvas.getContext('webgl2', attrs);
    if (!gl || gl.isContextLost()) throw new Error('planet: WebGL2 unavailable');
    this._gl = gl;
    const renderer = new THREE.WebGLRenderer({ canvas, context: gl, antialias: false, alpha: false, depth: false, stencil: false });
    renderer.autoClear = true;
    renderer.setClearColor(0x030908, 1);
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.debug.checkShaderErrors = true;
    this._renderer = renderer;
  }

  _rtOpts(repeat) {
    return {
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
      wrapS: repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping,
      wrapT: THREE.ClampToEdgeWrapping,
      format: THREE.RGBAFormat, type: THREE.UnsignedByteType,
      depthBuffer: false, stencilBuffer: false, generateMipmaps: false,
    };
  }

  _initPipeline() {
    this._quadGeo = new THREE.PlaneGeometry(2, 2);
    this._cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this._bakeScene = new THREE.Scene();
    this._bakeMesh = new THREE.Mesh(this._quadGeo, null);
    this._bakeMesh.frustumCulled = false;
    this._bakeScene.add(this._bakeMesh);
    this._compScene = new THREE.Scene();
    this._compMesh = new THREE.Mesh(this._quadGeo, null);
    this._compMesh.frustumCulled = false;
    this._compScene.add(this._compMesh);

    const sm = (frag, uniforms) => new THREE.ShaderMaterial({
      uniforms: uniforms || {}, vertexShader: VERT, fragmentShader: frag,
      depthTest: false, depthWrite: false, toneMapped: false,
    });

    this._matField = sm(FIELD_FRAG, { uSea: { value: 0 } });
    this._matSurface = sm(SURFACE_FRAG, { uSea: { value: 0 } });
    this._matData = sm(DATA_FRAG, { uSea: { value: 0 } });
    this._matCloud = sm(CLOUD_FRAG, {});
    this._matBg = sm(BG_FRAG, {
      uRes: { value: new THREE.Vector2(1, 1) },
      uDpr: { value: 1 },
      uCenterUV: { value: new THREE.Vector2(0.68, 0.5) },
      uRadiusUV: { value: 0.34 },
    });

    const portArr = [], metaArr = [];
    for (let i = 0; i < 9; i++) {
      portArr.push(new THREE.Vector2());
      metaArr.push(new THREE.Vector3());
    }
    this._matComp = sm(COMP_FRAG_FULL, {
      uBg: { value: null },
      uAlbedo: { value: null },
      uData: { value: null },
      uCloud: { value: null },
      uCss: { value: new THREE.Vector2(1, 1) },
      uDpr: { value: 1 },
      uPlanet: { value: new THREE.Vector3() },
      uMoon: { value: new THREE.Vector3() },
      uRingAB: { value: new THREE.Vector2() },
      uRingTilt: { value: 0 },
      uOuterAB: { value: new THREE.Vector2() },
      uOuterTilt: { value: 0 },
      uScrimLeft: { value: 0 },
      uScrimBottom: { value: 0 },
      uScrimBottomStart: { value: 0.4 },
      uPorts: { value: portArr },
      uPortMeta: { value: metaArr },
      uShip: { value: new THREE.Vector3() },
      uShipVis: { value: 0 },
      uInvRot: { value: new THREE.Matrix3() },
      uLight: { value: LIGHT_WORLD.clone() },
      uLightObj: { value: new THREE.Vector3() },
      uViewObj: { value: new THREE.Vector3() },
      uTime: { value: 0 },
      uCloudDrift: { value: 0 },
      uParallax: { value: new THREE.Vector2() },
    });
    this._compMesh.material = this._matComp;

    this._rtField = new THREE.WebGLRenderTarget(FIELD_W, FIELD_H, this._rtOpts(false));
    this._rtAlbedo = new THREE.WebGLRenderTarget(RT_W, RT_H, this._rtOpts(true));
    this._rtData = new THREE.WebGLRenderTarget(RT_W, RT_H, this._rtOpts(true));
    this._rtCloud = new THREE.WebGLRenderTarget(RT_W, RT_H, this._rtOpts(true));
    this._rtBg = null;
    // 刚建好时给合成 shader 绑上占位纹理，避免首次编译时采样未绑定
    const U = this._matComp.uniforms;
    U.uAlbedo.value = this._rtAlbedo.texture;
    U.uData.value = this._rtData.texture;
    U.uCloud.value = this._rtCloud.texture;
  }

  _renderPass(mat, rt) {
    this._bakeMesh.material = mat;
    this._renderer.setRenderTarget(rt);
    this._renderer.clear();
    this._renderer.render(this._bakeScene, this._cam);
    this._renderer.setRenderTarget(null);
  }

  /* ------------------------------------------------------------------ 地表烘焙 */
  _bakeSurface() {
    const t0 = performance.now();
    const renderer = this._renderer;

    // (1) 场 → 直方图求 40.8% 加权海平面（按球面面积 cos(lat) 加权）
    this._renderPass(this._matField, this._rtField);
    const buf = new Uint8Array(FIELD_W * FIELD_H * 4);
    try { renderer.readRenderTargetPixels(this._rtField, 0, 0, FIELD_W, FIELD_H, buf); } catch (e) { /* 读回失败则退回阈值 */ }

    // 8-bit 场 → 256 级加权直方图；在 256 个切点里挑最接近 40.8% 的那个
    const LEVELS = 256;
    const hist = new Float64Array(LEVELS);
    let total = 0;
    for (let y = 0; y < FIELD_H; y++) {
      const lat = ((y + 0.5) / FIELD_H - 0.5) * Math.PI;
      const wgt = Math.cos(lat);
      for (let x = 0; x < FIELD_W; x++) {
        hist[buf[(y * FIELD_W + x) * 4]] += wgt;
      }
      total += wgt * FIELD_W;
    }
    let cutAcc = 0, bestCut = 128, bestErr = 1e9, bestCov = TARGET_WATER;
    for (let cut = 0; cut <= LEVELS; cut++) {
      const cov = total > 0 ? cutAcc / total : 0;
      const err = Math.abs(cov - TARGET_WATER);
      if (err < bestErr) { bestErr = err; bestCut = cut; bestCov = cov; }
      if (cut < LEVELS) cutAcc += hist[cut];
    }
    const seaEnc = (bestCut - 0.5) / LEVELS;        // 阈值落在 level bestCut-1 与 bestCut 之间
    const sea = (seaEnc - 0.5) * 2.0;
    this._matSurface.uniforms.uSea.value = sea;
    this._matData.uniforms.uSea.value = sea;
    this._sea = sea;

    // 统计：全星球水域 / 初始朝向可见半球（受光侧偏多）水域
    this._qSpin.setFromAxisAngle(Y_AXIS, SPIN_BASE);
    this._qWorld.copy(Q_TILT).multiply(this._qSpin);
    this._m4.makeRotationFromQuaternion(this._qWorld);
    const e = this._m4.elements;
    let wWater = 0, wAll = 0, lWater = 0, lAll = 0;
    const invW = 1 / FIELD_W;
    for (let y = 0; y < FIELD_H; y++) {
      const lat = ((y + 0.5) / FIELD_H - 0.5) * Math.PI;
      const cl = Math.cos(lat);
      for (let x = 0; x < FIELD_W; x++) {
        const enc = buf[(y * FIELD_W + x) * 4] / 255;
        const isW = enc < seaEnc;
        const lon = ((x + 0.5) / FIELD_W - 0.5) * Math.PI * 2;
        const dx = cl * Math.cos(lon), dy = Math.sin(lat), dz = cl * Math.sin(lon);
        // world = R * obj（只看 z 分量：e[2], e[6], e[10] 为第三行）
        const wz = e[2] * dx + e[6] * dy + e[10] * dz;
        // 面积权重再乘球面像素的面积（等距柱状像素面积 ∝ cos lat）
        const wgt = cl;
        wAll += wgt; if (isW) wWater += wgt;
        if (wz > 0.18) { lAll += wgt; if (isW) lWater += wgt; }
      }
    }
    this._waterFraction = wAll > 0 ? wWater / wAll : bestCov;
    this._litWaterFraction = lAll > 0 ? lWater / lAll : TARGET_WATER;
    void invW;

    // (2) 三张地表贴图
    this._renderPass(this._matSurface, this._rtAlbedo);
    this._renderPass(this._matData, this._rtData);
    this._renderPass(this._matCloud, this._rtCloud);

    this._bakeMs = performance.now() - t0;
  }

  /* ------------------------------------------------------------------ 布局 / 尺寸 */
  resize(force) {
    if (this.disposed || this.contextLost) return;
    const canvas = this.canvas;
    let w = canvas.clientWidth || 0, h = canvas.clientHeight || 0;
    if (!w || !h) { w = window.innerWidth || 1; h = window.innerHeight || 1; }
    w = Math.max(1, Math.round(w));
    h = Math.max(1, Math.round(h));
    const dpr = Math.min(window.devicePixelRatio || 1, this._dprCap);
    if (!force && w === this._cssW && h === this._cssH && Math.abs(dpr - this._dpr) < 0.001) return;

    this._cssW = w; this._cssH = h; this._dpr = dpr;
    const L = computeLayout(w, h);
    this._layout = L;

    const renderer = this._renderer;
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);

    // 背景烘培 RT（按设备像素，宽 ≤ 2560）
    const bgW = Math.min(Math.max(1, Math.round(w * dpr)), 2560);
    const bgH = Math.max(1, Math.round(bgW * h / w));
    if (this._bgW !== bgW || this._bgH !== bgH || !this._rtBg) {
      if (this._rtBg) this._rtBg.dispose();
      this._rtBg = new THREE.WebGLRenderTarget(bgW, bgH, this._rtOpts(false));
      this._bgW = bgW; this._bgH = bgH;
    }
    const bu = this._matBg.uniforms;
    bu.uRes.value.set(bgW, bgH);
    bu.uDpr.value = bgW / w;
    bu.uCenterUV.value.set(L.cx / w, 1 - L.cy / h);
    bu.uRadiusUV.value = L.r / h;
    this._renderPass(this._matBg, this._rtBg);

    // 合成 uniforms（布局相关）
    const U = this._matComp.uniforms;
    U.uBg.value = this._rtBg.texture;
    U.uCss.value.set(w, h);
    U.uDpr.value = dpr;
    U.uPlanet.value.set(L.cx, L.cy, L.r);
    U.uMoon.value.set(L.moon.x, L.moon.y, L.moon.r);
    U.uRingAB.value.set(L.ring.a, L.ring.b);
    U.uRingTilt.value = L.ring.tilt;
    U.uOuterAB.value.set(L.outer.a, L.outer.b);
    U.uOuterTilt.value = L.outer.tilt;
    U.uScrimLeft.value = L.scrimLeft;
    U.uScrimBottom.value = L.scrimBottom;
    U.uScrimBottomStart.value = L.scrimBottomStart;
    for (let i = 0; i < 9; i++) {
      const p = L.ports[i];
      U.uPorts.value[i].set(p.x, p.y);
      U.uPortMeta.value[i].set(p.size, p.glow, p.phase);
    }
    this._updateFrameUniforms();
    this._renderNow();
  }

  /* ------------------------------------------------------------------ 每帧 uniforms */
  _updateFrameUniforms() {
    const L = this._layout;
    if (!L) return;
    const U = this._matComp.uniforms;

    this._qSpin.setFromAxisAngle(Y_AXIS, this._spin);
    this._qWorld.copy(Q_TILT).multiply(this._qSpin);
    this._m4.makeRotationFromQuaternion(this._qWorld);
    this._m3.setFromMatrix4(this._m4).transpose();     // world → object
    U.uInvRot.value.copy(this._m3);
    U.uLightObj.value.copy(LIGHT_WORLD).applyMatrix3(this._m3);
    U.uViewObj.value.set(0, 0, 1).applyMatrix3(this._m3);

    U.uTime.value = this._time;
    U.uCloudDrift.value = CLOUD_DRIFT_RATE * this._time;
    U.uParallax.value.set(this._pointer.x, this._pointer.y);

    const sh = shipAt(L, this._time);
    U.uShip.value.set(sh.x, sh.y, sh.angle);
    U.uShipVis.value = sh.visible ? sh.scale : 0;
  }

  _renderNow() {
    if (this.disposed || this.contextLost) return;
    this._updateFrameUniforms();
    const renderer = this._renderer;
    renderer.setRenderTarget(null);
    this._compMesh.material = this._matComp;
    renderer.render(this._compScene, this._cam);
    this._frames++;
  }

  /* ------------------------------------------------------------------ 循环 */
  _loop(now) {
    if (this.disposed || this._reduced || this.contextLost) { this._raf = 0; return; }
    if (document.hidden) { this._raf = 0; return; }
    this._raf = requestAnimationFrame(this._loopBound);
    const t = now / 1000;
    let dt = this._lastT ? t - this._lastT : 0.016;
    this._lastT = t;
    if (!(dt > 0)) dt = 0.016;
    if (dt > 0.1) dt = 0.1;                    // 从后台回来时不跳
    this._frameMs = dt * 1000;
    this._fps = this._fps ? this._fps * 0.92 + (1 / dt) * 0.08 : 1 / dt;

    // 设备像素比变化（浏览器缩放 / 拖窗到别的屏）→ 重排
    const ndpr = Math.min(window.devicePixelRatio || 1, this._dprCap);
    if (Math.abs(ndpr - this._dpr) > 0.001 || this.canvas.clientWidth !== this._cssW || this.canvas.clientHeight !== this._cssH) {
      this.resize();
    }

    this._advance(dt);
    this._renderNow();
  }

  _advance(dt) {
    this._time += dt;
    const k = 1 - Math.exp(-Math.min(dt, 0.05) * 3.0);
    this._pointer.x += (this._pointer.tx - this._pointer.x) * k;
    this._pointer.y += (this._pointer.ty - this._pointer.y) * k;
    if (this._drag) return;                    // 拖动期间相位由指针直接驱动，不再叠自动自转
    this._spin += SPIN_RATE * dt;
    if (this._inertia !== 0) {
      this._spin += this._inertia * dt;
      this._inertia *= Math.exp(-SPIN_INERTIA_DAMP * dt);
      if (Math.abs(this._inertia) < SPIN_INERTIA_EPS) this._inertia = 0;
    }
  }

  _start() {
    if (this.disposed || this._reduced || document.hidden || this._raf) return;
    this._lastT = 0;
    this._raf = requestAnimationFrame(this._loopBound);
  }

  _stop() {
    if (this._raf) cancelAnimationFrame(this._raf);
    this._raf = 0;
  }

  /* ------------------------------------------------------------------ 事件 */
  _on(target, type, fn, options) {
    target.addEventListener(type, fn, options);
    this._listeners.push([target, type, fn, options]);
  }

  _attachEvents() {
    this._loopBound = (now) => this._loop(now);
    const canvas = this.canvas;

    // 保存并设置 cursor / touch-action（dispose 时还原）
    this._saved.cursor = canvas.style.cursor;
    this._saved.touchAction = canvas.style.touchAction;
    canvas.style.touchAction = 'pan-y';

    const hit = (x, y) => {
      const L = this._layout;
      if (!L) return false;
      const dx = x - L.cx, dy = y - L.cy;
      const rr = L.r + 14;
      return dx * dx + dy * dy <= rr * rr;
    };
    this._hitTest = hit;

    // 指针：只在行星附近起手
    this._on(canvas, 'pointerdown', (e) => {
      if (this.disposed || this.contextLost) return;
      if (this._drag) return;                    // 已有一根手指在转：忽略第二根
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (!hit(e.clientX, e.clientY)) return;
      const now = performance.now();
      this._drag = {
        id: e.pointerId, lastX: e.clientX, lastY: e.clientY, lastT: now, startT: now,
        vel: 0, moved: 0, startX: e.clientX, startY: e.clientY,
      };
      this._inertia = 0;
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      canvas.style.cursor = 'grabbing';
      if (e.cancelable) e.preventDefault();
    }, { passive: false });

    this._on(canvas, 'pointermove', (e) => {
      const d = this._drag;
      if (!d || d.id !== e.pointerId) return;
      const now = performance.now();
      const dt = Math.max(1, now - d.lastT) / 1000;
      const dx = e.clientX - d.lastX;
      const L = this._layout;
      const g = SPIN_DRAG_GAIN / L.r;
      const dSpin = dx * g;
      this._spin += dSpin;
      d.moved += Math.abs(dx) + Math.abs(e.clientY - d.lastY);
      const inst = dSpin / Math.min(dt, 0.05);
      d.vel = d.vel * 0.72 + inst * 0.28;
      d.lastX = e.clientX;
      d.lastY = e.clientY;
      d.lastT = now;
      if (e.cancelable) e.preventDefault();
      if (this._reduced) this._renderNow();     // 不跑 RAF 时手动出帧
    }, { passive: false });

    const endDrag = (e, cancelled) => {
      const d = this._drag;
      if (!d || (e && e.pointerId !== undefined && e.pointerId !== d.id)) return;
      const now = performance.now();
      this._inertia = 0;
      if (!cancelled && !this._reduced) {
        const held = now - d.startT;
        if (d.moved < 6 && held < 450) {
          // 轻点：给一点很小的前向推力 —— 让人确实感觉到它听懂了这一下。
          this._inertia = SPIN_TAP_NUDGE;
        } else {
          // 松手时若已停住一会儿，速度按 exp(-idle*5) 自然衰减；否则按拖动惯性甩出去。
          const idle = Math.max(0, (now - d.lastT) / 1000);
          let v = clamp(d.vel * Math.exp(-idle * 5.0), -SPIN_INERTIA_MAX, SPIN_INERTIA_MAX);
          if (Math.abs(v) < 0.10) v = 0;
          this._inertia = v;
        }
      }
      this._drag = null;
      try { canvas.releasePointerCapture(d.id); } catch (err) { /* ignore */ }
      canvas.style.cursor = hit(e ? e.clientX : -9999, e ? e.clientY : -9999) ? 'grab' : '';
      if (this._reduced) this._renderNow();
    };
    this._on(canvas, 'pointerup', (e) => endDrag(e, false));
    this._on(canvas, 'pointercancel', (e) => endDrag(e, true));
    this._on(canvas, 'lostpointercapture', (e) => endDrag(e, true));

    // 悬停 cursor：只对行星附近
    this._on(window, 'pointermove', (e) => {
      if (this._drag || e.pointerType === 'touch') return;
      const w = window.innerWidth || 1, h = window.innerHeight || 1;
      this._pointer.tx = clamp((e.clientX / w - 0.5) * 2, -1, 1);
      this._pointer.ty = clamp((e.clientY / h - 0.5) * 2, -1, 1);
      const over = hit(e.clientX, e.clientY);
      if (over !== this._hover) {
        this._hover = over;
        if (!this._drag) canvas.style.cursor = over ? 'grab' : '';
      }
    }, { passive: true });
    this._on(window, 'pointerleave', () => {
      this._pointer.tx = 0; this._pointer.ty = 0;
    });
    this._on(window, 'blur', () => {
      this._hover = false;
      this._pointer.tx = 0; this._pointer.ty = 0;
      if (this._drag) endDrag(null, true);
      else canvas.style.cursor = '';
    });

    // 尺寸：ResizeObserver + window resize
    const queueResize = () => {
      if (this.disposed || this.contextLost) return;
      if (this._reduced || document.hidden) { this.resize(); return; }
      if (this._resizeQueued) return;
      this._resizeQueued = true;
      requestAnimationFrame(() => {
        this._resizeQueued = false;
        if (!this.disposed && !this.contextLost) this.resize();
      });
    };
    this._queueResize = queueResize;
    this._on(window, 'resize', queueResize);
    if (typeof ResizeObserver !== 'undefined') {
      this._ro = new ResizeObserver(queueResize);
      this._ro.observe(canvas);
    }

    // 页面隐藏：暂停
    this._on(document, 'visibilitychange', () => {
      if (this.disposed || this._reduced) return;
      if (document.hidden) this._stop();
      else this._start();
    });

    // 跟随系统 reduced-motion（仅当调用方没显式传 boolean 时）
    if (!this._manualReduced && typeof window.matchMedia === 'function') {
      try {
        this._mql = window.matchMedia('(prefers-reduced-motion: reduce)');
        if (this._mql.matches) { this._reduced = true; }
        const onMq = (ev) => { if (!this.disposed && !this._manualReduced) this.setReducedMotion(!!ev.matches); };
        if (typeof this._mql.addEventListener === 'function') this._on(this._mql, 'change', onMq);
      } catch (err) { /* ignore */ }
    }

    // WebGL 上下文丢失 / 恢复
    this._on(canvas, 'webglcontextlost', (e) => {
      e.preventDefault();
      this._onContextLost();
    });
    this._on(canvas, 'webglcontextrestored', () => this._onContextRestored());
  }

  _onContextLost() {
    if (this.disposed) return;
    this.contextLost = true;
    this._stop();
    this.canvas.dataset.planet = 'lost';
    // 纯 CSS 兜底：深墨绿 + 暖金辉光（无需 2D context）
    try {
      this.canvas.style.background = 'radial-gradient(circle at 68% 52%, #6f431d 0%, #2c2415 22%, #0a1a16 46%, #040b0a 76%)';
    } catch (err) { /* ignore */ }
    if (typeof this.opts.onLost === 'function') { try { this.opts.onLost(); } catch (err) { /* ignore */ } }
  }

  _onContextRestored() {
    if (this.disposed) return;
    try {
      this.canvas.style.background = '';
      this.contextLost = false;
      this._bakeSurface();
      this.resize(true);
      this._renderNow();
      this.canvas.dataset.planet = 'webgl';
      this._start();
    } catch (err) {
      this.contextLost = true;
      this.canvas.dataset.planet = 'lost';
    }
  }

  /* ------------------------------------------------------------------ 对外操作 */
  setSpin(rad) {
    if (this.disposed || !Number.isFinite(rad)) return this._spin;
    this._spin = rad;
    this._inertia = 0;
    if (this._reduced || document.hidden || this.contextLost) this._renderNow();
    return this._spin;
  }

  getSpin() { return this._spin; }

  setReducedMotion(flag) {
    const on = !!flag;
    if (this.disposed || on === this._reduced) return;
    this._reduced = on;
    if (on) {
      this._stop();
      this._inertia = 0;
      this._drag = null;
      this._time = FIXED_REDUCED_TIME;
      this._renderNow();
    } else {
      this._lastT = 0;
      this._start();
    }
  }

  getStats() {
    const L = this._layout;
    return {
      mode: 'webgl', ready: this.ready,
      width: this._cssW, height: this._cssH,
      deviceWidth: this._bgW, deviceHeight: this._bgH,
      dpr: +this._dpr.toFixed(3),
      fps: +this._fps.toFixed(1),
      frameMs: +this._frameMs.toFixed(2),
      frames: this._frames,
      running: !!this._raf,
      reducedMotion: this._reduced,
      hidden: typeof document !== 'undefined' ? !!document.hidden : false,
      contextLost: this.contextLost,
      spin: +this._spin.toFixed(4),
      spinRate: SPIN_RATE,
      cloudDriftRate: +CLOUD_DRIFT_RATE.toFixed(5),
      inertia: +this._inertia.toFixed(3),
      dragging: !!this._drag,
      time: +this._time.toFixed(3),
      waterFraction: +this._waterFraction.toFixed(4),
      litWaterFraction: +this._litWaterFraction.toFixed(4),
      bakeMs: +this._bakeMs.toFixed(1),
      drawCalls: 1, triangles: 2,
      ports: 9,
      moon: L ? { x: +L.moon.x.toFixed(1), y: +L.moon.y.toFixed(1), r: +L.moon.r.toFixed(1) } : null,
      planet: L ? { cx: +L.cx.toFixed(1), cy: +L.cy.toFixed(1), r: +L.r.toFixed(1) } : null,
      ring: L ? { a: +L.ring.a.toFixed(1), b: +L.ring.b.toFixed(1), tiltDeg: +(L.ring.tilt * 180 / Math.PI).toFixed(2) } : null,
      outer: L ? { a: +L.outer.a.toFixed(1), b: +L.outer.b.toFixed(1), tiltDeg: +(L.outer.tilt * 180 / Math.PI).toFixed(2) } : null,
      axis: (() => {
        const a = Y_AXIS.clone().applyQuaternion(Q_TILT);
        return { x: +a.x.toFixed(4), y: +a.y.toFixed(4), z: +a.z.toFixed(4) };
      })(),
      layoutT: L ? +L.t.toFixed(3) : 0,
      aspect: L ? +L.aspect.toFixed(3) : 0,
    };
  }

  /* 开发 / QA 辅助：把一张烘焙贴图读回成 PNG dataURL（不参与正常渲染） */
  debugMap(kind) {
    try {
      if (this.disposed || this.contextLost) return null;
      const pick = (k) => {
        if (k === 'albedo') return this._rtAlbedo;
        if (k === 'data') return this._rtData;
        if (k === 'cloud') return this._rtCloud;
        if (k === 'bg') return this._rtBg;
        if (k === 'field') return this._rtField;
        return this._rtAlbedo;
      };
      const rt = pick(kind);
      if (!rt) return null;
      const w = rt.width, h = rt.height;
      const buf = new Uint8Array(w * h * 4);
      this._renderer.readRenderTargetPixels(rt, 0, 0, w, h, buf);
      const cv = document.createElement('canvas');
      cv.width = w; cv.height = h;
      const ctx = cv.getContext('2d');
      const img = ctx.createImageData(w, h);
      if (kind === 'data') {
        // R/G=梯度, B=水掩码, A=高程 → 合成一张可读的调试图：B 当蓝、A 当亮度
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const si = ((h - 1 - y) * w + x) * 4, di = (y * w + x) * 4;
            const r = buf[si], g = buf[si + 1], b = buf[si + 2], a = buf[si + 3];
            img.data[di] = b > 127 ? 20 : Math.round(a * 0.75 + 60);
            img.data[di + 1] = b > 127 ? 150 : Math.round(a * 0.8);
            img.data[di + 2] = b > 127 ? 170 : Math.round(r * 0.5 + g * 0.2);
            img.data[di + 3] = 255;
          }
        }
      } else if (kind === 'cloud') {
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const si = ((h - 1 - y) * w + x) * 4, di = (y * w + x) * 4;
            const d = buf[si], ci = buf[si + 1];
            img.data[di] = Math.min(255, d + ci * 0.5);
            img.data[di + 1] = Math.min(255, d + ci * 0.8);
            img.data[di + 2] = Math.min(255, d * 0.9 + ci);
            img.data[di + 3] = 255;
          }
        }
      } else if (kind === 'field') {
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const si = ((h - 1 - y) * w + x) * 4, di = (y * w + x) * 4;
            const v = buf[si];
            img.data[di] = v; img.data[di + 1] = v; img.data[di + 2] = v; img.data[di + 3] = 255;
          }
        }
      } else {
        for (let y = 0; y < h; y++) {
          img.data.set(buf.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
        }
        for (let i = 3; i < img.data.length; i += 4) img.data[i] = 255;
      }
      ctx.putImageData(img, 0, 0);
      return cv.toDataURL('image/png');
    } catch (err) { return null; }
  }

  /* ------------------------------------------------------------------ 清理 */
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this._stop();
    if (this._resizeQueued) this._resizeQueued = false;
    try { if (this._ro) this._ro.disconnect(); } catch (err) { /* ignore */ }
    for (const [target, type, fn, options] of this._listeners) {
      try { target.removeEventListener(type, fn, options); } catch (err) { /* ignore */ }
    }
    this._listeners = [];
    try {
      if (this.canvas) {
        this.canvas.style.cursor = this._saved.cursor || '';
        this.canvas.style.touchAction = this._saved.touchAction || '';
        this.canvas.style.background = '';
        try { delete this.canvas.dataset.planet; } catch (err) { this.canvas.removeAttribute('data-planet'); }
      }
    } catch (err) { /* ignore */ }
    const disposeObj = (o) => { try { if (o && o.dispose) o.dispose(); } catch (err) { /* ignore */ } };
    disposeObj(this._rtField); disposeObj(this._rtAlbedo); disposeObj(this._rtData); disposeObj(this._rtCloud); disposeObj(this._rtBg);
    disposeObj(this._quadGeo);
    for (const m of [this._matField, this._matSurface, this._matData, this._matCloud, this._matBg, this._matComp]) disposeObj(m);
    try {
      if (this._renderer) {
        this._renderer.dispose();
        const gl = this._gl;
        if (gl) { try { const ext = gl.getExtension('WEBGL_lose_context'); if (ext) ext.loseContext(); } catch (err) { /* ignore */ } }
      }
    } catch (err) { /* ignore */ }
    this._renderer = null;
    this._gl = null;
    this.ready = false;
  }
}

/* ============================================================================
   6. 对外工厂
   ========================================================================== */
function unavailableApi(canvas, err, opts) {
  const api = {
    available: false,
    ready: Promise.resolve(),
    error: err || null,
    dispose() {},
    resize() {},
    setSpin(rad) { return rad; },
    getSpin() { return 0; },
    setReducedMotion() {},
    getStats() { return { mode: 'unavailable', ready: false, available: false, drawCalls: 0, triangles: 0 }; },
  };
  try {
    if (canvas && canvas.dataset) canvas.dataset.planet = 'unavailable';
  } catch (e) { /* ignore */ }
  if (opts && typeof opts.onError === 'function') { try { opts.onError(err || new Error('planet unavailable')); } catch (e) { /* ignore */ } }
  return api;
}

export function createPlanetScene(opts = {}) {
  const options = opts || {};
  const canvas = options.canvas;
  let stage = null;
  try {
    if (!canvas) throw new Error('createPlanetScene: { canvas } is required');
    stage = new PlanetStage(options);
  } catch (err) {
    try { if (stage) stage.dispose(); } catch (e) { /* ignore */ }
    return unavailableApi(canvas, err, options);
  }

  let resolveReady;
  const ready = new Promise((res) => { resolveReady = res; });

  const api = {
    available: true,
    ready,
    dispose() {
      try { stage.dispose(); } catch (err) { /* ignore */ }
      try { resolveReady(); } catch (err) { /* ignore */ }
    },
    resize() {
      try { stage.resize(); } catch (err) { /* ignore */ }
    },
    setSpin(rad) { return stage.setSpin(rad); },
    getSpin() { return stage.getSpin(); },
    setReducedMotion(flag) { try { stage.setReducedMotion(flag); } catch (err) { /* ignore */ } },
    getStats() {
      try { return stage.getStats(); } catch (err) { return { mode: 'webgl', ready: false, error: String(err && err.message || err) }; }
    },
    debugMap(kind) { try { return stage.debugMap(kind); } catch (err) { return null; } },
    get canvas() { return canvas; },
  };

  // 首帧已在构造里画完；onReady 异步通知（避免调用方还没拿到返回值）
  try {
    queueMicrotask(() => {
      try { if (typeof options.onReady === 'function' && !stage.disposed) options.onReady(api); } catch (err) { /* ignore */ }
      try { resolveReady(api); } catch (err) { /* ignore */ }
    });
  } catch (err) {
    try { resolveReady(api); } catch (e) { /* ignore */ }
  }

  return api;
}

export default createPlanetScene;
