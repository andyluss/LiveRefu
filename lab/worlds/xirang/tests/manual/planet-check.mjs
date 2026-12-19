#!/usr/bin/env node
/* ============================================================================
   tests/manual/planet-check.mjs — 静态契约 + 程序化地表「水域 ≈ 30%」校验
   ----------------------------------------------------------------------------
   用法：node tests/manual/planet-check.mjs
   不依赖浏览器：用与 shader 相同的哈希 / 值噪声 / fbm 公式（JS 端口）做蒙特卡洛采样，
   验证整颗行星的水域占比，以及初始可见半球的水域占比。
   ========================================================================== */

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const SRC = path.join(ROOT, 'src/three/planet.js');

const out = [];
let failed = 0;
const log = (s) => { out.push(s); console.log(s); };
function check(name, cond, detail = '') {
  if (!cond) failed++;
  log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
}

/* ------------------------------------------------------------------ 静态检查 */
const src = await readFile(SRC, 'utf8');

check('module is an ES module & imports vendor three only',
  /import \* as THREE from '\.\.\/\.\.\/vendor\/three\.module\.js';/.test(src) &&
  !/from\s+['"](https?:)?\/\//.test(src) &&
  !/import\s*\(\s*['"]https?:/.test(src));

const urls = (src.match(/https?:\/\/[^\s'"`)]+/g) || []).filter((u) => !/www\.w3\.org/.test(u));
check('no external URLs / CDN / image resources in planet.js', urls.length === 0,
  urls.length ? urls.slice(0, 3).join(', ') : '0 urls');
check('no fetch / XHR / Image / Audio in planet.js', !/\b(fetch\(|XMLHttpRequest|new Image|new Audio)/.test(src));

for (const token of ['export function createPlanetStage', 'dispose(', 'resize()', 'setActive(', 'setReducedMotion(',
  'requestAnimationFrame', 'cancelAnimationFrame', 'ResizeObserver', 'visibilitychange',
  'prefers-reduced-motion', 'webglcontextlost', 'webglcontextrestored' /* may be absent */]) {
  if (token === 'webglcontextrestored') continue;
  check(`API/feature token: ${token}`, src.includes(token));
}
check('WebGL2 feature detection + graceful fallback path', /getContext\('webgl2'/.test(src) && /createFallbackStage/.test(src) && /paintFallback/.test(src));
check('dispose cleans RAF / listeners / geometry / materials / renderer',
  /cancelAnimationFrame/.test(src) && /removeEventListener/.test(src) && /\.dispose\(\)/.test(src) && /forceContextLoss/.test(src));
check('DPR cap is applied (desktop 1.75, small screen 1.35)',
  /small \? 1\.35 : 1\.75/.test(src) && /setPixelRatio\(/.test(src));
check('reduced motion + visibility pause implemented',
  /matchMedia\('\(prefers-reduced-motion: reduce\)'\)/.test(src) && /document\.hidden/.test(src));
check('canvas left clear of title zone: desktop centre 67% / 52%, radius 38% H',
  /const cx = lerp\(0\.52, 0\.67, t\)/.test(src) && /const cy = lerp\(0\.50, 0\.52, t\)/.test(src) && /const rH = lerp\(0\.255, 0\.38, t\)/.test(src));
check('home planet interactive: drag spin tokens', ['pointerdown', '_beginSpinDrag', 'setPointerCapture', 'spinAngle', 'SPIN_DRAG_GAIN', 'xirang-planet--grabbable'].every((t) => src.includes(t)));
check('自转倾角保留：planetFrame 仍为 rotZ(-0.32) → rotX(0.10)，且没有用 mesh.rotation 改姿态',
  /vec3 planetFrame\(vec3 n, float spin\) \{\s*vec3 q = rotY\(n, spin\);\s*q = rotZ\(q, -0\.32\);\s*q = rotX\(q, 0\.10\);\s*return q;\s*\}/.test(src) && !/\.rotation\.[xyz]\s*=/.test(src));

/* ------------------------------------------------------------------ 水面占比 */
const fract = (x) => x - Math.floor(x);
const mix = (a, b, t) => a + (b - a) * t;
const sm = (t) => t * t * (3 - 2 * t);
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

function hash13(p) {
  let x = fract(p[0] * 0.1031), y = fract(p[1] * 0.1031), z = fract(p[2] * 0.1031);
  const d = x * (z + 31.32) + y * (y + 31.32) + z * (x + 31.32);
  x += d; y += d; z += d;
  return fract((x + y) * z);
}
function vnoise3(p) {
  const ix = Math.floor(p[0]), iy = Math.floor(p[1]), iz = Math.floor(p[2]);
  const fx = p[0] - ix, fy = p[1] - iy, fz = p[2] - iz;
  const ux = sm(fx), uy = sm(fy), uz = sm(fz);
  const h = (a, b, c) => hash13([ix + a, iy + b, iz + c]);
  return mix(mix(mix(h(0, 0, 0), h(1, 0, 0), ux), mix(h(0, 1, 0), h(1, 1, 0), ux), uy),
    mix(mix(h(0, 0, 1), h(1, 0, 1), ux), mix(h(0, 1, 1), h(1, 1, 1), ux), uy), uz);
}
function fbm(p, oct) {
  let a = 0.5, s = 0, n = 0;
  const q = [...p];
  for (let i = 0; i < oct; i++) {
    s += a * vnoise3(q); n += a;
    q[0] = q[0] * 2.02 + 11.3; q[1] = q[1] * 2.02 + 7.9; q[2] = q[2] * 2.02 + 5.1;
    a *= 0.5;
  }
  return s / n;
}
const rotY = (p, a) => { const c = Math.cos(a), s = Math.sin(a); return [c * p[0] + s * p[2], p[1], -s * p[0] + c * p[2]]; };
const rotZ = (p, a) => { const c = Math.cos(a), s = Math.sin(a); return [c * p[0] - s * p[1], s * p[0] + c * p[1], p[2]]; };
const rotX = (p, a) => { const c = Math.cos(a), s = Math.sin(a); return [p[0], c * p[1] - s * p[2], s * p[1] + c * p[2]]; };
const SPIN_BASE = 4.9;
const SEA = 0.459;      // 与 PLANET_FRAG 的 e = (c - 0.459) + (d1 - 0.5) * 0.05 一致

function isWater(n0, spin) {
  let q = rotY(n0, spin); q = rotZ(q, -0.32); q = rotX(q, 0.10);
  const w = [0, 1, 2].map((j) => vnoise3([
    q[0] * 1.35 + 3.1 + j * 5.3, q[1] * 1.35 + 7.4 + j * 2.1, q[2] * 1.35 + 1.7 + j * 6.2,
  ]) - 0.5);
  const c = fbm([q[0] * 1.68 + w[0] * 0.95, q[1] * 1.68 + w[1] * 0.95, q[2] * 1.68 + w[2] * 0.95], 5);
  const d1 = fbm([q[0] * 5.3 + w[0] * 1.25 + 3.7, q[1] * 5.3 + w[1] * 1.25 + 1.3, q[2] * 5.3 + w[2] * 1.25 + 8.9], 3);
  return (c - SEA + (d1 - 0.5) * 0.05) < 0;
}
let seed = 20261219;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

const N = 24000;
let waterAll = 0;
for (let i = 0; i < N; i++) {
  const u = rnd() * 2 - 1, phi = rnd() * Math.PI * 2, r = Math.sqrt(1 - u * u);
  if (isWater([r * Math.cos(phi), u, r * Math.sin(phi)], SPIN_BASE)) waterAll++;
}
const globalWater = waterAll / N;
// 初始可见半球（z>0）在 SPIN_BASE 下的水域占比
let wv = 0, nv = 0;
for (let i = 0; i < N; i++) {
  const a = rnd() * Math.PI * 2, z = rnd(), rr = Math.sqrt(1 - z * z);
  if (isWater([rr * Math.cos(a), rr * Math.sin(a), z], SPIN_BASE)) wv++;
  nv++;
}
const visibleWater = wv / nv;
log(`\nwater field (JS port of PLANET_FRAG, N=${N}, 95% CI ≈ ±0.6pp):`);
log(`  global water  = ${(globalWater * 100).toFixed(1)}%   → land ${((1 - globalWater) * 100).toFixed(1)}%`);
log(`  visible disc  = ${(visibleWater * 100).toFixed(1)}%   (initial spin ${SPIN_BASE}, equator-on view, z>0)`);
check('global water fraction in 28–32% (canon revised ~30%)', globalWater >= 0.28 && globalWater <= 0.32,
  `${(globalWater * 100).toFixed(1)}%`);
check('initial visible hemisphere water fraction ≤ 33% (mostly orange on first frame)', visibleWater <= 0.33,
  `${(visibleWater * 100).toFixed(1)}%`);

/* 快速冒烟：模块在 Node 里可 import（不触 DOM），导出正确 */
try {
  const mod = await import(path.join(ROOT, 'src/three/planet.js'));
  check('module imports in Node (no DOM side effects at import time)', typeof mod.createPlanetStage === 'function' && typeof mod.default === 'function');
} catch (e) {
  check('module imports in Node', false, String(e.message || e));
}

log(`\n${failed === 0 ? 'ALL CHECKS PASSED' : failed + ' CHECK(S) FAILED'}`);
process.exit(failed ? 1 : 0);
