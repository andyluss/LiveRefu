// 《栖澜 · 万卷潮》浮岛舞台：渲染、镜头、阿澄的行走、点地寻路、潮窗靠近检测与交互锚点。
// 美术在 worldArt.js；这里是「能走、能看、能摸到」的那一层。
// 对外接口（main.js 使用）：
//   createWorldStage(canvas, { reducedMotion, onNearby, onPins })
//   stage.ok / stage.ready
//   stage.start() / stop() / dispose()
//   stage.setInputEnabled(bool) / setIdleMode(bool) / setClock(phase, phaseT)
//   stage.setFoundPages(ids) / goToLocation(id) → Promise<boolean> / teleportTo(id)
//   stage.getNearby() / projectAnchors() / getAvatarPos() / getWalkingTo() / getDebug()

import * as THREE from '../../vendor/three.module.js';
import {
  LOCATIONS, LOOSE_PAGES, SPAWN, ISLAND_BOUNDS, DOCK, PHASE_SECONDS, LAYOUT_SCALE, phaseInfo,
} from '../content/world.js';
import { createWorldArt } from './worldArt.js';

const TAU = Math.PI * 2;
const SOLID_RADII = {
  heart: 4.1, academy: 1.9, atelier: 1.9, ledger: 1.65, quiet: 1.8, garden: 1.65, terrace: 1.1,
};
const GARDEN_LOC = LOCATIONS.find((l) => l.id === 'garden');
const EXTRA_SOLIDS = [
  { id: 'pond', x: GARDEN_LOC.x - 2.45, z: GARDEN_LOC.z + 1.05, r: 1.05 },
  { id: 'stall', x: 5.92 * LAYOUT_SCALE, z: 8.92 * LAYOUT_SCALE, r: 1.2 * LAYOUT_SCALE },
  { id: 'wind-tower', x: 7.2 * LAYOUT_SCALE, z: -9.3 * LAYOUT_SCALE, r: 0.95 },
];
const SOLIDS = [
  ...LOCATIONS.map((l) => ({ id: l.id, x: l.x, z: l.z, r: SOLID_RADII[l.id] ?? 1.8 })),
  ...EXTRA_SOLIDS,
];
const WALK_RADIUS = 0.935;
const NEAR_LOC = 2.75;
const NEAR_PAGE = 1.75;

function angLerp(a, b, t) {
  let d = b - a;
  while (d > Math.PI) d -= TAU;
  while (d < -Math.PI) d += TAU;
  return a + d * t;
}
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function smooth(t) { return t * t * (3 - 2 * t); }

class MinHeap {
  constructor() { this.a = []; }
  push(item) {
    const a = this.a; a.push(item); let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p].f <= a[i].f) break;
      [a[p], a[i]] = [a[i], a[p]]; i = p;
    }
  }
  pop() {
    const a = this.a;
    if (!a.length) return null;
    const top = a[0], last = a.pop();
    if (a.length) {
      a[0] = last; let i = 0;
      for (;;) {
        let l = i * 2 + 1, r = l + 1, m = i;
        if (l < a.length && a[l].f < a[m].f) m = l;
        if (r < a.length && a[r].f < a[m].f) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]]; i = m;
      }
    }
    return top;
  }
  get size() { return this.a.length; }
}

function makeFallback(error) {
  let start = null;
  return {
    ok: false, error, start: null,
    ready: Promise.resolve(false),
    start() {}, stop() {}, dispose() {}, resize() {},
    setInputEnabled() {}, setIdleMode() {}, setClock() {}, setFoundPages() {},
    goToLocation: () => Promise.resolve(true),
    teleportTo: () => false,
    getNearby: () => null,
    projectAnchors: () => [],
    getAvatarPos: () => ({ x: SPAWN.x, z: SPAWN.z }),
    getWalkingTo: () => null,
    getDebug: () => ({ fallback: true, error: String(error?.message || error || '') }),
  };
}

export function createWorldStage(canvas, options = {}) {
  const reducedMotion = !!options.reducedMotion || (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
  let renderer;
  // 先自取 WebGL2 上下文：不可用时安静降级，不让 Three 往控制台打 error。
  let gl = null;
  try { gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance', stencil: false }); } catch { gl = null; }
  if (!gl) return makeFallback(new Error('WebGL2 context unavailable'));
  try {
    renderer = new THREE.WebGLRenderer({ canvas, context: gl, antialias: true, alpha: false, powerPreference: 'high-performance', stencil: false });
  } catch (err) {
    return makeFallback(err);
  }
  if (!renderer || !renderer.getContext()) return makeFallback(new Error('WebGL context unavailable'));

  let art;
  try {
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.setClearColor('#8edfe4', 1);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(53, 1, 0.1, 520);
    art = createWorldArt(scene, { renderer, camera, reducedMotion });
    return initStage(renderer, scene, camera, art);
  } catch (err) {
    console.error('[qilan] world stage init failed:', err);
    try { renderer.dispose(); } catch { /* ignore */ }
    return makeFallback(err);
  }

  function initStage(renderer, scene, camera, art) {
    const isNarrow = typeof matchMedia === 'function' ? matchMedia('(max-width: 760px)').matches : false;
    const avatar = art.avatar;
    const pos = new THREE.Vector3(SPAWN.x, 0.085, SPAWN.z);
    const vel = new THREE.Vector2(0, 0);
    let avatarRot = Math.PI;
    let yaw = 0;
    // v1.8.0：默认镜头再退后、抬高一些，让建筑与树错开（更开阔的鸟瞰）
    const DEFAULT_ELEV = isNarrow ? 0.66 : 0.63;
    const DEFAULT_DIST = isNarrow ? 29.5 : 25.5;
    let elev = DEFAULT_ELEV;
    let dist = DEFAULT_DIST;
    const camPos = new THREE.Vector3();
    const camLook = new THREE.Vector3(0, 2, 0);
    let cameraInit = false;

    let inputEnabled = true;
    let idleMode = false;
    let idleYaw = 0.35;
    let idleBlend = 0;
    let clockPhase = 1;
    let clockT = 0;
    let foundPages = new Set();
    let nearby = null;
    let running = false;
    let raf = 0;
    let lastNow = 0;
    let elapsed = 0;
    let frameCount = 0;
    let pinAccum = 0;
    let stepAccum = 0;
    let walk = null;
    let teleportPulse = 0;

    // ── 输入状态 ───────────────────────────────────────────────────────────
    const keys = new Set();
    const pointer = { down: false, id: null, sx: 0, sy: 0, lx: 0, ly: 0, moved: false, baseYaw: 0, baseElev: 0 };
    const KEYMAP = { KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right' };
    function viewYawFor(loc) { return Math.atan2(loc.x, loc.z + 1); }

    function canvasSize() {
      const w = canvas.clientWidth || canvas.parentElement?.clientWidth || window.innerWidth || 1440;
      const h = canvas.clientHeight || canvas.parentElement?.clientHeight || window.innerHeight || 900;
      return { w: Math.max(1, w), h: Math.max(1, h) };
    }
    function resize() {
      const { w, h } = canvasSize();
      const dpr = Math.min(window.devicePixelRatio || 1, isNarrow ? 1.4 : 1.6);
      renderer.setPixelRatio(dpr);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }

    // ── 可行走区域 / 碰撞 ───────────────────────────────────────────────────
    function normRadius(x, z) {
      const nx = x / ISLAND_BOUNDS.rx, nz = (z - ISLAND_BOUNDS.centerZ) / ISLAND_BOUNDS.rz;
      return Math.hypot(nx, nz);
    }
    function constrain(x, z) {
      let px = x, pz = z;
      let nr = normRadius(px, pz);
      if (nr > WALK_RADIUS) {
        const k = WALK_RADIUS / nr;
        px *= k; pz = ISLAND_BOUNDS.centerZ + (pz - ISLAND_BOUNDS.centerZ) * k;
      }
      for (let it = 0; it < 2; it++) {
        for (const s of SOLIDS) {
          const dx = px - s.x, dz = pz - s.z;
          const d = Math.hypot(dx, dz) || 0.0001;
          const rr = s.r + 0.16;
          if (d < rr) {
            px = s.x + (dx / d) * rr;
            pz = s.z + (dz / d) * rr;
          }
        }
        nr = normRadius(px, pz);
        if (nr > WALK_RADIUS) {
          const k = WALK_RADIUS / nr;
          px *= k; pz = ISLAND_BOUNDS.centerZ + (pz - ISLAND_BOUNDS.centerZ) * k;
        }
      }
      return { x: px, z: pz };
    }
    function pointWalkable(x, z, clearance = 0.32, boundary = 0.925) {
      if (normRadius(x, z) > boundary) return false;
      for (const s of SOLIDS) {
        if (Math.hypot(x - s.x, z - s.z) < s.r + clearance) return false;
      }
      return true;
    }

    // ── A* 寻路（小网格） ───────────────────────────────────────────────────
    const STEP = 0.62;
    // v1.9：A* 网格随岛的实际占地自适应（原为 18.2 / 14.2 时写死的 -17.3 / -13.2 等）
    const GRID_PAD = 0.9;
    const GB = { minX: -(ISLAND_BOUNDS.rx - GRID_PAD), minZ: ISLAND_BOUNDS.centerZ - ISLAND_BOUNDS.rz + 0.8 };
    const GCOLS = Math.ceil((ISLAND_BOUNDS.rx - GRID_PAD - GB.minX) / STEP) + 1;
    const GROWS = Math.ceil((ISLAND_BOUNDS.centerZ + ISLAND_BOUNDS.rz - 1.5 - GB.minZ) / STEP) + 1;
    const NODES = GCOLS * GROWS;
    function cellCenter(ix, iz) { return { x: GB.minX + ix * STEP, z: GB.minZ + iz * STEP }; }
    function nearestWalkableCell(x, z, maxRadius = 6) {
      const gx = Math.round((x - GB.minX) / STEP), gz = Math.round((z - GB.minZ) / STEP);
      let best = null, bestD = Infinity;
      for (let r = 0; r <= maxRadius; r++) {
        for (let dz = -r; dz <= r; dz++) {
          for (let dx = -r; dx <= r; dx++) {
            if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
            const ix = gx + dx, iz = gz + dz;
            if (ix < 0 || iz < 0 || ix >= GCOLS || iz >= GROWS) continue;
            const c = cellCenter(ix, iz);
            if (!pointWalkable(c.x, c.z, 0.32, 0.925)) continue;
            const d = Math.hypot(c.x - x, c.z - z);
            if (d < bestD) { bestD = d; best = { ix, iz, ...c }; }
          }
        }
        if (best) break;
      }
      return best;
    }
    function lineClear(ax, az, bx, bz) {
      const d = Math.hypot(bx - ax, bz - az);
      const n = Math.max(2, Math.ceil(d / 0.28));
      for (let i = 1; i < n; i++) {
        const t = i / n;
        if (!pointWalkable(ax + (bx - ax) * t, az + (bz - az) * t, 0.28, 0.93)) return false;
      }
      return true;
    }
    function findPath(sx, sz, tx, tz) {
      const start = nearestWalkableCell(sx, sz, 8);
      const goal = nearestWalkableCell(tx, tz, 8);
      if (!start || !goal) return null;
      const startI = start.iz * GCOLS + start.ix, goalI = goal.iz * GCOLS + goal.ix;
      if (startI === goalI) return [{ x: tx, z: tz }];
      const gScore = new Float32Array(NODES).fill(Infinity);
      const came = new Int32Array(NODES).fill(-1);
      const closed = new Uint8Array(NODES);
      const heap = new MinHeap();
      gScore[startI] = 0;
      const h = (ix, iz) => { const dx = Math.abs(ix - goal.ix), dz = Math.abs(iz - goal.iz); return (dx + dz) + (Math.SQRT2 - 2) * Math.min(dx, dz); };
      heap.push({ i: startI, f: h(start.ix, start.iz), ix: start.ix, iz: start.iz });
      let found = false;
      const dirs = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];
      while (heap.size) {
        const cur = heap.pop();
        if (closed[cur.i]) continue;
        closed[cur.i] = 1;
        if (cur.i === goalI) { found = true; break; }
        for (const [dx, dz, cost] of dirs) {
          const nx = cur.ix + dx, nz = cur.iz + dz;
          if (nx < 0 || nz < 0 || nx >= GCOLS || nz >= GROWS) continue;
          const ni = nz * GCOLS + nx;
          if (closed[ni]) continue;
          const c = cellCenter(nx, nz);
          if (!pointWalkable(c.x, c.z, 0.32, 0.925)) continue;
          if (dx && dz) {
            const c1 = cellCenter(cur.ix + dx, cur.iz), c2 = cellCenter(cur.ix, cur.iz + dz);
            if (!pointWalkable(c1.x, c1.z, 0.27, 0.93) || !pointWalkable(c2.x, c2.z, 0.27, 0.93)) continue;
          }
          const ng = gScore[cur.i] + cost * STEP;
          if (ng < gScore[ni]) {
            gScore[ni] = ng; came[ni] = cur.i;
            heap.push({ i: ni, f: ng + h(nx, nz) * STEP, ix: nx, iz: nz });
          }
        }
      }
      if (!found) return null;
      const raw = [];
      let ci = goalI;
      while (ci !== -1) { const ix = ci % GCOLS, iz = Math.floor(ci / GCOLS); raw.push(cellCenter(ix, iz)); ci = came[ci]; }
      raw.reverse();
      raw[0] = { x: sx, z: sz };
      raw[raw.length - 1] = { x: tx, z: tz };
      // 视线平滑
      const pts = [];
      let i = 0;
      while (i < raw.length - 1) {
        let j = raw.length - 1;
        while (j > i + 1 && !lineClear(raw[i].x, raw[i].z, raw[j].x, raw[j].z)) j--;
        pts.push(raw[j]); i = j;
      }
      return pts.length ? pts : [{ x: tx, z: tz }];
    }

    // ── 附近可互动项 ───────────────────────────────────────────────────────
    function computeNearby(notify = true) {
      let best = null, bestScore = Infinity;
      for (const p of LOOSE_PAGES) {
        if (foundPages.has(p.id)) continue;
        const d = Math.hypot(pos.x - p.x, pos.z - p.z);
        if (d < NEAR_PAGE && d < bestScore) { bestScore = d; best = { type: 'page', id: p.id, distance: d }; }
      }
      for (const l of LOCATIONS) {
        const d = Math.hypot(pos.x - l.arrive.x, pos.z - l.arrive.z);
        if (d < NEAR_LOC) {
          const score = d + 0.9; // 游页优先一点
          if (score < bestScore) { bestScore = score; best = { type: 'location', id: l.id, distance: d }; }
        }
      }
      const prevKey = nearby ? `${nearby.type}:${nearby.id}` : '';
      const newKey = best ? `${best.type}:${best.id}` : '';
      nearby = best;
      if (notify && prevKey !== newKey) options.onNearby?.(nearby);
      return nearby;
    }

    // ── 自动行走 ───────────────────────────────────────────────────────────
    function cancelWalk(silent = false) {
      if (!walk) return;
      const w = walk; walk = null;
      if (w.resolve) w.resolve(false);
      if (!silent) options.onWalking?.(null);
    }
    function goToLocation(id) {
      const loc = LOCATIONS.find((l) => l.id === id);
      if (!loc) return Promise.resolve(false);
      cancelWalk(true);
      const dArr = Math.hypot(pos.x - loc.arrive.x, pos.z - loc.arrive.z);
      if (dArr < 2.2) return Promise.resolve(true);
      const pts = findPath(pos.x, pos.z, loc.arrive.x, loc.arrive.z);
      if (!pts || !pts.length) return Promise.resolve(false);
      keys.clear(); vel.set(0, 0);
      return new Promise((resolve) => {
        walk = { points: pts, index: 0, locId: id, resolve, viewYaw: viewYawFor(loc), autoYaw: true };
        options.onWalking?.(id);
      });
    }
    function walkToPoint(tx, tz) {
      const pts = findPath(pos.x, pos.z, tx, tz);
      if (!pts || !pts.length) return false;
      cancelWalk(true);
      keys.clear(); vel.set(0, 0);
      walk = { points: pts, index: 0, locId: null, resolve: null };
      options.onWalking?.(null);
      return true;
    }
    function finishWalk(arrived) {
      if (!walk) return;
      const w = walk; walk = null;
      options.onWalking?.(null);
      if (w.resolve) w.resolve(!!arrived);
      if (arrived && w.locId) computeNearby(true);
    }

    // ── 指针 / 键盘 ────────────────────────────────────────────────────────
    function onPointerDown(e) {
      if (!inputEnabled || idleMode) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      pointer.down = true; pointer.id = e.pointerId; pointer.sx = pointer.lx = e.clientX; pointer.sy = pointer.ly = e.clientY;
      pointer.moved = false; pointer.baseYaw = yaw; pointer.baseElev = elev;
      if (walk) walk.autoYaw = false;
      try { canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    }
    function onPointerMove(e) {
      if (!pointer.down || e.pointerId !== pointer.id) return;
      const dx = e.clientX - pointer.sx, dy = e.clientY - pointer.sy;
      if (!pointer.moved && Math.hypot(dx, dy) > 5) pointer.moved = true;
      if (pointer.moved) {
        yaw = pointer.baseYaw - dx * 0.0052;
        elev = clamp(pointer.baseElev + dy * 0.0030, 0.2, 1.04);
      }
    }
    function onPointerUp(e) {
      if (!pointer.down || e.pointerId !== pointer.id) return;
      pointer.down = false;
      try { canvas.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
      if (!pointer.moved && inputEnabled && !idleMode) handleCanvasClick(e.clientX, e.clientY);
      pointer.id = null;
    }
    function onPointerCancel() {
      pointer.down = false; pointer.id = null; pointer.moved = false;
    }
    function handleCanvasClick(clientX, clientY) {
      const rect = canvas.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1) return;
      const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
      const ny = -(((clientY - rect.top) / rect.height) * 2 - 1);
      const ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2(nx, ny), camera);
      const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.05);
      const hit = new THREE.Vector3();
      if (!ray.ray.intersectPlane(plane, hit)) return;
      if (normRadius(hit.x, hit.z) > 0.93) return;
      const near = nearestWalkableCell(hit.x, hit.z, 8);
      if (!near) return;
      const d = Math.hypot(near.x - hit.x, near.z - hit.z);
      if (d > 4.5) return;
      walkToPoint(near.x, near.z);
    }
    function onWheel(e) {
      if (!inputEnabled || idleMode) return;
      e.preventDefault();
      const d = clamp(e.deltaY, -80, 80);
      dist = clamp(dist + d * 0.012, 8.5, 32.0);
    }
    function onKeyDown(e) {
      if (!inputEnabled || idleMode) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target;
      if (t && t.closest && t.closest('input, textarea, select, [contenteditable="true"]')) return;
      const k = KEYMAP[e.code];
      if (!k) return;
      if (!keys.has(e.code)) {
        keys.add(e.code);
        if (walk) cancelWalk(false);
        el.focus?.({ preventScroll: true });
      }
      e.preventDefault();
    }
    function onKeyUp(e) {
      if (KEYMAP[e.code]) keys.delete(e.code);
    }
    function onBlur() { keys.clear(); pointer.down = false; pointer.id = null; }

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerCancel);
    canvas.addEventListener('lostpointercapture', onPointerCancel);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);

    // 用于聚焦可访问性（canvas 可 focus）
    const el = canvas;

    // ── 每帧更新 ───────────────────────────────────────────────────────────
    function updateMovement(dt) {
      let moving = false;
      let speedAnim = 0;
      if (walk) {
        if (walk.autoYaw && !pointer.down) yaw = angLerp(yaw, walk.viewYaw, Math.min(1, dt * 1.8));
        const wp = walk.points[walk.index] || walk.points[walk.points.length - 1];
        let dx = wp.x - pos.x, dz = wp.z - pos.z;
        let d = Math.hypot(dx, dz);
        if (d < 0.2) {
          walk.index++;
          if (walk.index >= walk.points.length) {
            pos.x = wp.x; pos.z = wp.z;
            const arrivedLoc = walk.locId;
            if (walk.autoYaw && !pointer.down) yaw = walk.viewYaw;
            finishWalk(true);
            if (arrivedLoc) computeNearby(true);
            return { moving: false, speed: 0 };
          }
          const wp2 = walk.points[walk.index];
          dx = wp2.x - pos.x; dz = wp2.z - pos.z; d = Math.hypot(dx, dz);
        }
        const sp = 7.1;
        const step = Math.min(d, sp * dt);
        if (d > 1e-5) {
          const nx = pos.x + (dx / d) * step, nz = pos.z + (dz / d) * step;
          const c = constrain(nx, nz);
          pos.x = c.x; pos.z = c.z;
          avatarRot = angLerp(avatarRot, Math.atan2(dx, dz), Math.min(1, dt * 12));
        }
        moving = true; speedAnim = 1;
        vel.set((dx / (d || 1)) * 5.7, (dz / (d || 1)) * 5.7);
      } else {
        let f = 0, r = 0;
        for (const code of keys) {
          const k = KEYMAP[code];
          if (k === 'up') f += 1; else if (k === 'down') f -= 1; else if (k === 'right') r += 1; else if (k === 'left') r -= 1;
        }
        let tx = 0, tz = 0;
        if ((f || r) && inputEnabled && !idleMode) {
          const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
          const rx = Math.cos(yaw), rz = -Math.sin(yaw);
          tx = fx * f + rx * r; tz = fz * f + rz * r;
          const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
          const SP = 5.6;
          tx *= SP; tz *= SP;
        }
        vel.x += (tx - vel.x) * Math.min(1, dt * 11);
        vel.y += (tz - vel.y) * Math.min(1, dt * 11);
        if (Math.hypot(vel.x, vel.y) > 0.15) {
          const nx = pos.x + vel.x * dt, nz = pos.z + vel.y * dt;
          const c = constrain(nx, nz);
          pos.x = c.x; pos.z = c.z;
          if (Math.hypot(vel.x, vel.y) > 0.5) avatarRot = angLerp(avatarRot, Math.atan2(vel.x, vel.y), Math.min(1, dt * 10));
          moving = true;
          speedAnim = clamp(Math.hypot(vel.x, vel.y) / 5.6, 0.25, 1);
        } else {
          vel.set(0, 0);
        }
      }
      avatar.group.position.set(pos.x, 0.085, pos.z);
      avatar.group.rotation.y = avatarRot;
      avatar.update(dt, { moving, speed: speedAnim });
      return { moving, speed: speedAnim };
    }

    function desiredCamera() {
      if (idleMode) {
        const target = new THREE.Vector3(0, 2.6, -1.2);
        const R = isNarrow ? 31 : 31.5;
        const elv = isNarrow ? 0.62 : 0.5;
        const p = new THREE.Vector3(
          target.x + Math.sin(idleYaw) * Math.cos(elv) * R,
          target.y + Math.sin(elv) * R,
          target.z + Math.cos(idleYaw) * Math.cos(elv) * R,
        );
        return { pos: p, look: target };
      }
      const ahead = isNarrow ? 2.4 : 2.8;
      const target = new THREE.Vector3(
        pos.x - Math.sin(yaw) * ahead,
        pos.y + (isNarrow ? 5.4 : 6.3),
        pos.z - Math.cos(yaw) * ahead,
      );
      const p = new THREE.Vector3(
        target.x + Math.sin(yaw) * Math.cos(elev) * dist,
        target.y + Math.sin(elev) * dist,
        target.z + Math.cos(yaw) * Math.cos(elev) * dist,
      );
      // 镜头不钻到岛下
      if (p.y < 1.2) p.y = 1.2;
      return { pos: p, look: target };
    }

    function updateCamera(dt) {
      const d = desiredCamera();
      if (!cameraInit) {
        camPos.copy(d.pos); camLook.copy(d.look); cameraInit = true;
      } else {
        const kp = idleMode ? 1 - Math.exp(-dt * 2.0) : 1 - Math.exp(-dt * 7.5);
        const kl = idleMode ? 1 - Math.exp(-dt * 2.2) : 1 - Math.exp(-dt * 9.0);
        camPos.lerp(d.pos, kp);
        camLook.lerp(d.look, kl);
      }
      camera.position.copy(camPos);
      camera.lookAt(camLook);
    }

    function projectAnchors() {
      const rect = canvas.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1 || !camera) return [];
      camera.updateMatrixWorld(true);
      const out = [];
      for (const a of art.pinAnchors) {
        const v = a.pos.clone().project(camera);
        const x = rect.left + (v.x * 0.5 + 0.5) * rect.width;
        const y = rect.top + (-v.y * 0.5 + 0.5) * rect.height;
        const visible = v.z < 1 && v.z > -1 && x > rect.left + 14 && x < rect.right - 14 && y > rect.top + 66 && y < rect.bottom - 90;
        out.push({ id: a.id, x, y, visible });
      }
      return out;
    }

    function frame(now) {
      if (!running) return;
      raf = requestAnimationFrame(frame);
      const rawDt = (now - lastNow) / 1000;
      lastNow = now;
      const dt = clamp(Number.isFinite(rawDt) ? rawDt : 0.016, 0.001, 0.05);
      elapsed += dt;
      frameCount++;
      if (idleMode && !reducedMotion) idleYaw += dt * 0.052;
      if (teleportPulse > 0) teleportPulse = Math.max(0, teleportPulse - dt);
      updateMovement(dt);
      updateCamera(dt);
      art.update(dt, elapsed, { phase: clockPhase, phaseT: clockT, avatarPos: pos });
      computeNearby(true);
      pinAccum += dt;
      if (pinAccum > 0.1) {
        pinAccum = 0;
        options.onPins?.(projectAnchors());
      }
      renderer.render(scene, camera);
      if (!readyResolve) { /* noop */ }
      if (firstFramePending) { firstFramePending = false; readyResolve?.(true); }
    }

    // ── 生命周期 ───────────────────────────────────────────────────────────
    let readyResolve = null;
    let firstFramePending = true;
    const ready = new Promise((res) => { readyResolve = res; });

    function start() {
      if (running) return;
      resize();
      running = true;
      lastNow = performance.now();
      id = requestAnimationFrame(frame);
    }
    let id = 0;
    function stop() {
      running = false;
      if (id) cancelAnimationFrame(id);
      id = 0;
      keys.clear(); pointer.down = false;
    }

    const resizeObs = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => resize()) : null;
    if (resizeObs) resizeObs.observe(canvas);

    // 初始摆位
    avatar.group.position.set(pos.x, 0.085, pos.z);
    avatar.group.rotation.y = avatarRot;
    resize();
    updateCamera(1);
    const initialNear = computeNearby(false);

    function setInputEnabled(v) {
      inputEnabled = !!v;
      if (!inputEnabled) {
        keys.clear();
        pointer.down = false; pointer.id = null;
        if (walk) cancelWalk(false);
      }
    }
    function setIdleMode(v) {
      const next = !!v;
      if (next === idleMode) return;
      idleMode = next;
      if (idleMode) {
        if (walk) cancelWalk(true);
        keys.clear(); vel.set(0, 0); pointer.down = false; pointer.id = null;
        idleYaw = yaw + 0.45;
        options.onIdle?.(true);
      } else {
        options.onIdle?.(false);
      }
    }
    function setClock(phase, phaseT) {
      clockPhase = Math.max(1, Number(phase) || 1);
      clockT = clamp(Number(phaseT) || 0, 0, 1);
    }
    function setFoundPages(ids) {
      const next = new Set(ids || []);
      let changed = next.size !== foundPages.size;
      if (!changed) for (const id of next) if (!foundPages.has(id)) { changed = true; break; }
      if (!changed) return;
      foundPages = next;
      art.setCollectedPages(ids || []);
      computeNearby(true);
    }
    function teleportTo(id) {
      const loc = LOCATIONS.find((l) => l.id === id);
      if (!loc) return false;
      cancelWalk(true);
      keys.clear(); vel.set(0, 0);
      pos.set(loc.arrive.x, 0.085, loc.arrive.z);
      avatarRot = Math.PI;
      yaw = viewYawFor(loc); elev = DEFAULT_ELEV;
      avatar.group.position.copy(pos);
      avatar.group.rotation.y = avatarRot;
      cameraInit = false;
      updateCamera(0.016);
      computeNearby(true);
      return true;
    }
    function resetToSpawn() {
      cancelWalk(true);
      keys.clear(); vel.set(0, 0); pointer.down = false; pointer.id = null;
      pos.set(SPAWN.x, 0.085, SPAWN.z);
      avatarRot = Math.PI;
      yaw = 0; elev = DEFAULT_ELEV; dist = DEFAULT_DIST;
      avatar.group.position.copy(pos);
      avatar.group.rotation.y = avatarRot;
      cameraInit = false;
      updateCamera(0.016);
      computeNearby(true);
      return true;
    }
    function teleportPoint(x, z) {
      cancelWalk(true);
      keys.clear(); vel.set(0, 0); pointer.down = false; pointer.id = null;
      const c = constrain(Number(x) || 0, Number(z) || 0);
      pos.set(c.x, 0.085, c.z);
      avatar.group.position.copy(pos);
      cameraInit = false;
      updateCamera(0.016);
      computeNearby(true);
      return { x: pos.x, z: pos.z };
    }
    function getDebug() {
      const info = renderer.info;
      return {
        fallback: false,
        avatar: { x: +pos.x.toFixed(2), z: +pos.z.toFixed(2) },
        yaw: +yaw.toFixed(2), elev: +elev.toFixed(2), dist: +dist.toFixed(2),
        idleMode, inputEnabled, nearby: nearby ? { type: nearby.type, id: nearby.id } : null,
        frames: frameCount, render: { calls: info.render.calls, triangles: info.render.triangles },
        phase: clockPhase, phaseT: +clockT.toFixed(2),
        bounds: { rx: ISLAND_BOUNDS.rx, rz: ISLAND_BOUNDS.rz, cz: ISLAND_BOUNDS.centerZ }, layoutScale: LAYOUT_SCALE,
        ground: { topAlpha: art.terrain?.top?.material?.opacity ?? 1, topTransparent: !!art.terrain?.top?.material?.transparent, leafBed: !!art.terrain?.leafBed, leafBedOpaque: art.terrain?.leafBed ? art.terrain.leafBed.material.transparent === false : false, pathLift: art.paths?.group?.position?.y ?? 0 },
        pheno: art.getPheno?.() ?? null,
        rays: art.getRays?.() ?? 0,
      };
    }

    return {
      ok: true, ready, start, stop, dispose() {
        stop();
        try { resizeObs?.disconnect(); } catch { /* ignore */ }
        canvas.removeEventListener('pointerdown', onPointerDown);
        canvas.removeEventListener('pointermove', onPointerMove);
        canvas.removeEventListener('pointerup', onPointerUp);
        canvas.removeEventListener('pointercancel', onPointerCancel);
        canvas.removeEventListener('lostpointercapture', onPointerCancel);
        canvas.removeEventListener('wheel', onWheel);
        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('keyup', onKeyUp);
        window.removeEventListener('blur', onBlur);
        try { renderer.dispose(); } catch { /* ignore */ }
      },
      resize, setInputEnabled, setIdleMode, setClock, setFoundPages, goToLocation, teleportTo, resetToSpawn, teleportPoint,
      getNearby: () => nearby,
      projectAnchors, getAvatarPos: () => ({ x: pos.x, z: pos.z }),
      getWalkingTo: () => (walk ? walk.locId || 'point' : null),
      getDebug,
      // 仅调试/验收用
      _art: art,
      _camera: camera,
      _renderer: renderer,
      _walkToPoint: walkToPoint,
    };
  }
}
