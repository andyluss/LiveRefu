// 盐垭城 3D 舞台：相机、拖拽环绕、地点运镜、大气与渲染循环。
// 对外：createTownStage(canvas, opts) → { ok, setView, setTurn, setActive, intro, getAnchorScreen, resize, dispose }
import * as THREE from '../../../vendor/three.module.js';
import { GeoBag, clamp, easeInOutCubic } from './util.js';
import { createEnvironment, TURN_ATMOSPHERE } from './world.js';
import { buildCity } from './city.js';

export const VIEWS = {
  overview: { target: [0.6, 5.0, -1.2], pos: [19.9, 10.0, 29.7], fov: 36.5 },
  well: { target: [-5.6, 1.35, 0.9], pos: [4.8, 10.8, 16.5], fov: 36.0 },
  sunyard: { target: [-6.25, 0.3, 5.6], pos: [-5.8, 14.2, 17.0], fov: 36.5 },
  market: { target: [3.1, 0.95, 3.45], pos: [13.5, 9.8, 17.0], fov: 36.0 },
  north: { target: [-2.7, 3.0, -6.8], pos: [6.6, 12.2, 8.2], fov: 36.0 },
  heart: { target: [4.65, 4.0, -2.35], pos: [16.2, 12.6, 15.2], fov: 36.0 },
  home: { target: [7.95, 0.9, 3.0], pos: [13.4, 8.0, 14.6], fov: 36.0 },
};

function viewState(v) {
  const target = new THREE.Vector3(...v.target);
  const d = new THREE.Vector3(...v.pos).sub(target);
  return {
    target,
    theta: Math.atan2(d.x, d.z),
    phi: Math.acos(clamp(d.y / d.length(), -1, 1)),
    dist: d.length(),
    fov: v.fov || 35,
  };
}

export function createTownStage(canvas, { drift = true, reducedMotion = false } = {}) {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas, antialias: true, alpha: false, stencil: false,
      powerPreference: 'high-performance', preserveDrawingBuffer: false,
    });
  } catch (err) {
    canvas.classList.add('stage-unavailable');
    return {
      ok: false, error: err,
      setView() {}, setTurn() {}, setActive() {}, intro() {}, resize() {}, dispose() {},
      getAnchorScreen() { return { x: 0, y: 0, visible: false }; },
    };
  }

  renderer.setClearColor('#151222', 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#111122');
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 420);

  // 合批：环境（台地、地面、植被）与城市（建筑、道具）共用一个 matte 袋 + 一个 glow 袋。
  const matteBag = new GeoBag();
  const glowBag = new GeoBag();
  const env = createEnvironment(scene, { matteBag, glowBag });
  const city = buildCity({ scene, matteBag, glowBag, env });

  const matteMat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9, metalness: 0.02 });
  const matteMesh = matteBag.build(matteMat);
  matteMesh.castShadow = true;
  matteMesh.receiveShadow = true;
  matteMesh.name = 'xirang-town-matte';
  scene.add(matteMesh);

  const glowMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const glowMesh = glowBag.build(glowMat);
  glowMesh.castShadow = false;
  glowMesh.receiveShadow = false;
  glowMesh.name = 'xirang-town-glow';
  scene.add(glowMesh);

  // ---------- 相机状态 ----------
  const cur = viewState(VIEWS.overview);
  let tween = null;
  let active = true;
  let disposed = false;
  let raf = 0;
  let elapsed = 0;
  let lastNow = 0;
  let idle = 0;
  let pointer = null;
  let width = 1, height = 1;
  let introPending = false;

  function setCameraFromState() {
    const sinPhi = Math.sin(cur.phi);
    camera.position.set(
      cur.target.x + sinPhi * Math.sin(cur.theta) * cur.dist,
      cur.target.y + Math.cos(cur.phi) * cur.dist,
      cur.target.z + sinPhi * Math.cos(cur.theta) * cur.dist,
    );
    camera.fov = cur.fov;
    camera.updateProjectionMatrix();
    camera.lookAt(cur.target);
  }

  function goToView(name, { immediate = false, duration = 1.5 } = {}) {
    const v = VIEWS[name];
    if (!v) return false;
    const to = viewState(v);
    if (immediate || reducedMotion) {
      Object.assign(cur, { target: to.target.clone(), theta: to.theta, phi: to.phi, dist: to.dist, fov: to.fov });
      tween = null;
      setCameraFromState();
    } else {
      tween = {
        t: 0, dur: duration,
        from: { target: cur.target.clone(), theta: cur.theta, phi: cur.phi, dist: cur.dist, fov: cur.fov },
        to,
      };
    }
    cur.view = name;
    idle = 0;
    return true;
  }

  function intro() {
    // 从更高的盐月方向，缓慢落到盐垭全景。
    const to = viewState(VIEWS.overview);
    cur.target.copy(new THREE.Vector3(0.4, 1.8, 0.2));
    cur.theta = to.theta - 0.24;
    cur.phi = 0.98;
    cur.dist = to.dist + 7.5;
    cur.fov = 37;
    setCameraFromState();
    tween = { t: 0, dur: 2.9, from: { target: cur.target.clone(), theta: cur.theta, phi: cur.phi, dist: cur.dist, fov: cur.fov }, to };
    cur.view = 'overview';
    idle = 0;
    introPending = true;
  }

  function setActive(v) {
    active = !!v;
    idle = 0;
    if (active) { lastNow = 0; if (!raf) raf = requestAnimationFrame(frame); }
  }

  // ---------- 尺寸 ----------
  function resize() {
    const w = Math.max(1, canvas.clientWidth || window.innerWidth);
    const h = Math.max(1, canvas.clientHeight || window.innerHeight);
    width = w; height = h;
    const dpr = Math.min(window.devicePixelRatio || 1, w < 720 ? 1.5 : 1.75);
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(() => resize());
  ro.observe(canvas);
  window.addEventListener('resize', resize);
  resize();
  setCameraFromState();

  // ---------- 输入 ----------
  function onPointerDown(e) {
    if (e.button !== undefined && e.button !== 0) return;
    pointer = { id: e.pointerId, x: e.clientX, y: e.clientY, lastX: e.clientX, lastY: e.clientY, moved: 0 };
    idle = 0;
    try { canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    canvas.classList.add('is-dragging');
  }
  function onPointerMove(e) {
    if (!pointer || e.pointerId !== pointer.id) return;
    const dx = e.clientX - pointer.lastX;
    const dy = e.clientY - pointer.lastY;
    pointer.lastX = e.clientX; pointer.lastY = e.clientY;
    pointer.moved += Math.abs(dx) + Math.abs(dy);
    if (pointer.moved < 3) return;
    tween = null;
    introPending = false;
    cur.theta -= dx * 0.0040;
    cur.phi = clamp(cur.phi - dy * 0.0028, 0.36, 1.44);
    idle = 0;
    setCameraFromState();
  }
  function onPointerUp(e) {
    if (!pointer || (e.pointerId !== undefined && e.pointerId !== pointer.id)) return;
    pointer = null;
    idle = 0;
    canvas.classList.remove('is-dragging');
    try { canvas.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
  }
  function onWheel(e) {
    e.preventDefault();
    tween = null;
    introPending = false;
    const k = Math.exp(clamp(e.deltaY, -120, 120) * 0.0012);
    cur.dist = clamp(cur.dist * k, 5.2, 43);
    idle = 0;
    setCameraFromState();
  }
  function onContextLost(e) {
    e.preventDefault();
    canvas.classList.add('stage-unavailable');
  }
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('contextlost', onContextLost);

  // ---------- 帧循环 ----------
  function frame(now) {
    raf = 0;
    if (disposed) return;
    if (!active) return;
    if (document.hidden) { raf = requestAnimationFrame(frame); return; }
    const t = now / 1000;
    let dt = lastNow ? Math.min(0.06, Math.max(0.001, t - lastNow)) : 0.016;
    lastNow = t;
    elapsed += dt;

    if (tween) {
      tween.t = Math.min(1, tween.t + dt / tween.dur);
      const k = easeInOutCubic(tween.t);
      cur.target.lerpVectors(tween.from.target, tween.to.target, k);
      cur.theta = tween.from.theta + (tween.to.theta - tween.from.theta) * k;
      cur.phi = tween.from.phi + (tween.to.phi - tween.from.phi) * k;
      cur.dist = tween.from.dist + (tween.to.dist - tween.from.dist) * k;
      cur.fov = tween.from.fov + (tween.to.fov - tween.from.fov) * k;
      if (tween.t >= 1) { tween = null; idle = 0; introPending = false; }
      setCameraFromState();
    } else {
      idle += dt;
      if (drift && !reducedMotion && idle > 8) {
        cur.theta += dt * 0.0065;
        setCameraFromState();
      }
    }

    env.update(elapsed, dt);
    city.update(elapsed, dt, env.current);

    const lantern = clamp(env.current.numbers.lantern || 1, 0.75, 1.55);
    glowMat.color.setScalar(clamp(0.8 + 0.36 * lantern, 0.8, 1.25));
    renderer.toneMappingExposure = env.current.numbers.exposure || 1;

    renderer.render(scene, camera);
    raf = requestAnimationFrame(frame);
  }

  // 首帧先同步画一帧（便于截图/避免闪黑）
  setActive(false);
  setActive(true);
  renderer.render(scene, camera);
  raf = requestAnimationFrame(frame);

  // ---------- 对外查询 ----------
  const _v = new THREE.Vector3();
  function getAnchorScreen(kind, id) {
    const group = kind === 'people' ? city.anchors.people : city.anchors.locations;
    const a = group[id] || (city.anchors.locations[id]);
    if (!a) return { x: 0, y: 0, visible: false };
    const pos = a.marker || a;
    if (Array.isArray(pos)) _v.set(pos[0], pos[1], pos[2]);
    else _v.set(pos.x || 0, pos.y || 0, pos.z || 0);
    camera.updateMatrixWorld();
    _v.project(camera);
    const visible = _v.z > -1 && _v.z < 1 && Math.abs(_v.x) < 1.08 && Math.abs(_v.y) < 1.08;
    return { x: (0.5 + _v.x * 0.5) * width, y: (0.5 - _v.y * 0.5) * height, visible };
  }

  function setTurn(turn, immediate = false) {
    env.setAtmosphere(TURN_ATMOSPHERE[turn] || 'dusk', immediate);
  }

  function setAtmosphere(name, immediate = false) {
    env.setAtmosphere(name || 'dusk', immediate);
  }

  function dispose() {
    disposed = true;
    cancelAnimationFrame(raf);
    ro.disconnect();
    window.removeEventListener('resize', resize);
    canvas.removeEventListener('pointerdown', onPointerDown);
    canvas.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('pointerup', onPointerUp);
    canvas.removeEventListener('pointercancel', onPointerUp);
    canvas.removeEventListener('wheel', onWheel);
    canvas.removeEventListener('contextlost', onContextLost);
    scene.traverse((o) => {
      if (o.geometry) o.geometry.dispose?.();
      if (o.material) {
        const ms = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of ms) { m.dispose?.(); }
      }
    });
    renderer.dispose();
  }

  return {
    ok: true, setView: goToView, setTurn, setAtmosphere, setActive, intro, resize, dispose, getAnchorScreen,
    setReducedMotion(v) { reducedMotion = !!v; },
    get currentView() { return cur.view || 'overview'; },
    renderer, scene, camera, anchors: city.anchors,
  };
}
