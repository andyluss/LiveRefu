// 赤蕤 · 野潮 —— 3D 跑酷主循环：控制器、镜头、输入、粒子、场景与 UI 回调
import * as THREE from '../../vendor/three.module.js';
import { COURSES } from './routes.js';
import { PlayerController, PHYS } from './controller.js';
import { CourseWorld } from './world.js';
import { Avatar } from './avatar.js';
import { angleLerp, clamp, glowTexture, makeGlowSprite, lerp } from './util.js';

function nearestPath(path, x, z) {
  let best = { dist: Infinity, tx: 0, tz: -1, px: x, pz: z, seg: 0 };
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i], b = path[i + 1];
    const dx = b.x - a.x, dz = b.z - a.z;
    const l2 = dx * dx + dz * dz || 1;
    let t = ((x - a.x) * dx + (z - a.z) * dz) / l2;
    t = Math.max(0, Math.min(1, t));
    const px = a.x + dx * t, pz = a.z + dz * t;
    const d = Math.hypot(x - px, z - pz);
    if (d < best.dist) {
      const l = Math.sqrt(l2);
      best = { dist: d, tx: dx / l, tz: dz / l, px, pz, seg: i };
    }
  }
  return best;
}

function yawOfDir(tx, tz) { return Math.atan2(-tx, -tz); }

class Fx {
  constructor(scene) {
    this.scene = scene;
    this.pool = [];
    this.active = [];
    for (let i = 0; i < 42; i++) {
      const mat = new THREE.SpriteMaterial({ map: glowTexture(), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
      const s = new THREE.Sprite(mat);
      s.visible = false;
      scene.add(s);
      this.pool.push({ sprite: s, alive: false, life: 0, max: 1, vx: 0, vy: 0, vz: 0, grav: 0, baseSize: 1 });
    }
  }
  spawn({ x, y, z, vx = 0, vy = 0, vz = 0, life = 0.5, size = 0.5, color = '#ffd58a', gravity = 3, drag = 0.8 }) {
    let p = this.pool.find((q) => !q.alive);
    if (!p) p = this.pool[(Math.random() * this.pool.length) | 0];
    p.alive = true; p.life = life; p.max = life;
    p.sprite.visible = true;
    p.sprite.position.set(x, y, z);
    p.sprite.material.color.set(color);
    p.sprite.material.opacity = 0.95;
    p.sprite.scale.setScalar(size);
    p.vx = vx; p.vy = vy; p.vz = vz; p.grav = gravity; p.baseSize = size; p.drag = drag;
  }
  burst(x, y, z, color, n = 8, power = 3.2, life = 0.55, size = 0.55) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.4;
      const up = 0.7 + Math.random() * 1.6;
      this.spawn({ x, y, z, vx: Math.cos(a) * power * (0.6 + Math.random() * 0.7), vy: up * 1.7, vz: Math.sin(a) * power * (0.6 + Math.random() * 0.7), life: life * (0.7 + Math.random() * 0.5), size: size * (0.7 + Math.random() * 0.6), color });
    }
  }
  update(dt) {
    for (const p of this.pool) {
      if (!p.alive) continue;
      p.life -= dt;
      if (p.life <= 0) { p.alive = false; p.sprite.visible = false; continue; }
      const k = p.life / p.max;
      p.vy -= p.grav * dt;
      const drag = Math.exp(-p.drag * dt);
      p.vx *= drag; p.vz *= drag;
      p.sprite.position.x += p.vx * dt;
      p.sprite.position.y += p.vy * dt;
      p.sprite.position.z += p.vz * dt;
      p.sprite.material.opacity = Math.pow(k, 1.25) * 0.92;
      p.sprite.scale.setScalar(p.baseSize * (0.6 + 0.55 * k));
    }
  }
  clear() {
    for (const p of this.pool) { p.alive = false; p.sprite.visible = false; }
  }
}

export class ParkourGame {
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.auto = options.auto === true; // QA / 自动试玩模式（不做鼠标锁定）
    this.active = false;
    this.paused = false;
    this.started = false;
    this.finished = false;
    this.timedOut = false;
    this.routeId = 'canopy';
    this.course = COURSES.canopy;
    this.controller = new PlayerController(this.course);
    this.keys = { forward: false, back: false, left: false, right: false, jump: false };
    this.opts = {};
    this.dewCollected = new Set();
    this.echoIds = [];
    this.manualLook = 0;
    this.drag = null;
    this.hudTimer = 0;
    this.finishTimer = 0;
    this.finishYaw = 0;
    this.lastTime = 0;
    this.raf = 0;
    this.stepDust = 0;
    this.speedFx = 0;
    this.cam = { yaw: 0, pitch: 0.24, dist: 7.0, pos: new THREE.Vector3(), target: new THREE.Vector3(), shake: 0, fov: 64, init: false };
    this.debugMode = false;

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.65));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.2;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(64, 1, 0.12, 620);
    this.fx = new Fx(this.scene);
    this.avatar = new Avatar(this.scene);
    this.avatar.setVisible(false);
    this.world = null;
    this.clock = 0;

    this._bind();
    this.resize();
  }

  _bind() {
    this._onKeyDown = this._onKeyDown.bind(this);
    this._onKeyUp = this._onKeyUp.bind(this);
    this._onPointerDown = this._onPointerDown.bind(this);
    this._onPointerMove = this._onPointerMove.bind(this);
    this._onPointerUp = this._onPointerUp.bind(this);
    this._onResize = this._onResize.bind(this);
    this._loop = this._loop.bind(this);
    this._onBlur = this._onBlur.bind(this);
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('resize', this._onResize);
    window.addEventListener('blur', this._onBlur);
    this.canvas.addEventListener('pointerdown', this._onPointerDown);
    window.addEventListener('pointermove', this._onPointerMove);
    window.addEventListener('pointerup', this._onPointerUp);
    window.addEventListener('pointercancel', this._onPointerUp);
  }

  _onResize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    if (!w || !h) return;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.65));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  _onBlur() {
    if (this.active && !this.paused && !this.finished) this.opts.onPauseRequest?.('blur');
    this.keys.forward = this.keys.back = this.keys.left = this.keys.right = this.keys.jump = false;
  }

  _onKeyDown(e) {
    if (!this.active) return;
    const code = e.code;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) e.preventDefault();
    if (this.paused) return;
    if (this.finished || this.timedOut) return;
    // Esc / P 的统一处理在 main.js（它知道当前有没有弹层）；这里不重复响应。
    if (e.repeat) {
      if (code === 'Space') this.keys.jump = true;
      return;
    }
    switch (code) {
      case 'KeyW': case 'ArrowUp': this.keys.forward = true; this._maybeStart(); break;
      case 'KeyS': case 'ArrowDown': this.keys.back = true; this._maybeStart(); break;
      case 'KeyA': case 'ArrowLeft': this.keys.left = true; this._maybeStart(); break;
      case 'KeyD': case 'ArrowRight': this.keys.right = true; this._maybeStart(); break;
      case 'Space':
        this.keys.jump = true; this._maybeStart();
        this.controller.queueJump(); break;
      case 'ShiftLeft': case 'ShiftRight':
        this._maybeStart(); this.controller.queueDash(); break;
      case 'KeyE': case 'KeyF':
        this._maybeStart(); this.controller.queueGrapple(); break;
      case 'KeyR':
        if (this.started) {
          this.controller.manualRespawn();
          this._onRespawn({ manual: true });
        }
        break;
      default: break;
    }
  }

  _onKeyUp(e) {
    switch (e.code) {
      case 'KeyW': case 'ArrowUp': this.keys.forward = false; break;
      case 'KeyS': case 'ArrowDown': this.keys.back = false; break;
      case 'KeyA': case 'ArrowLeft': this.keys.left = false; break;
      case 'KeyD': case 'ArrowRight': this.keys.right = false; break;
      case 'Space': this.keys.jump = false; break;
      default: break;
    }
  }

  _onPointerDown(e) {
    if (!this.active || this.paused || this.finished || this.timedOut) return;
    if (e.button !== undefined && e.button !== 0) return;
    this.drag = { x: e.clientX, y: e.clientY, id: e.pointerId };
    this.manualLook = 2.6;
    try { this.canvas.setPointerCapture(e.pointerId); } catch {}
  }
  _onPointerMove(e) {
    if (!this.drag || !this.active || this.paused || this.finished) return;
    const dx = e.clientX - this.drag.x;
    const dy = e.clientY - this.drag.y;
    this.drag.x = e.clientX; this.drag.y = e.clientY;
    this.cam.yaw -= dx * 0.0031;
    this.cam.pitch = clamp(this.cam.pitch + dy * 0.0024, 0.02, 0.72);
    this.manualLook = 2.8;
  }
  _onPointerUp() {
    this.drag = null;
  }

  _maybeStart() {
    if (!this.started && this.active && !this.paused && !this.finished) {
      this.started = true;
      this.opts.onEvent?.({ type: 'start' });
    }
  }

  resize() { this._onResize(); }

  /** 开始一条潮路。options: {limit, onEvent, onFrame, onFinish, onTimeout, onPauseRequest, onSfx} */
  begin(routeId, options = {}) {
    this.stop();
    this.routeId = routeId;
    this.course = COURSES[routeId] || COURSES.canopy;
    this.opts = options;
    this.limit = options.limit || 240;
    this.finished = false; this.timedOut = false; this.started = false; this.paused = false;
    this.dewCollected = new Set();
    this.echoIds = [];
    this.finishTimer = 0;
    this.fx.clear();
    this.keys = { forward: false, back: false, left: false, right: false, jump: false };
    if (this.world) { this.world.dispose(); this.world = null; }
    this.scene.fog = null;
    this.scene.background = null;
    this.world = new CourseWorld(this.scene, this.course);
    this.controller = new PlayerController(this.course);
    this.avatar = this.avatar || new Avatar(this.scene);
    this.avatar.setVisible(true);
    this.avatar.root.position.set(this.course.spawn.x, this.course.spawn.y, this.course.spawn.z);
    this.avatar.root.rotation.y = 0;
    this.world.setCheckpointStates(0);
    this.world.setFinishActive(false);
    this.world.setNearAnchor(null);
    this.cam.init = false;
    this.manualLook = 0;
    this.drag = null;
    this.clock = 0;
    this.active = true;
    this.lastTime = performance.now();
    this.resize();
    this._resetCamera(true);
    this.avatar.update(0.016, this.controller);
    this._startLoop();
    return this;
  }

  _startLoop() {
    if (this.raf) return;
    this.lastTime = performance.now();
    this.raf = requestAnimationFrame(this._loop);
  }

  stop() {
    this.active = false;
    this.paused = false;
    if (this.raf) { cancelAnimationFrame(this.raf); this.raf = 0; }
    this.drag = null;
    this.keys = { forward: false, back: false, left: false, right: false, jump: false };
  }

  setPaused(p) {
    this.paused = !!p;
    if (this.paused) {
      this.keys = { forward: false, back: false, left: false, right: false, jump: false };
      this.drag = null;
      this.fx.clear();
    } else {
      this.lastTime = performance.now();
    }
  }

  restart() {
    this.fx.clear();
    this.controller.reset(this.course);
    this.dewCollected = new Set();
    this.echoIds = [];
    this.finished = false; this.timedOut = false; this.started = false; this.paused = false;
    this.finishTimer = 0;
    this.world.resetCollectibles();
    this.world.setCheckpointStates(0);
    this.world.setFinishActive(false);
    this.world.setNearAnchor(null);
    this.cam.init = false;
    this.manualLook = 0; this.drag = null;
    this.keys = { forward: false, back: false, left: false, right: false, jump: false };
    this.avatar.update(0.016, this.controller);
    this._resetCamera(true);
    this.lastTime = performance.now();
    this.opts.onEvent?.({ type: 'restart' });
  }

  _resetCamera(snap = false) {
    const c = this.controller;
    const p = nearestPath(this.course.centerline, c.pos.x, c.pos.z);
    this.cam.yaw = yawOfDir(p.tx, p.tz);
    this.cam.pitch = 0.23;
    this.cam.dist = 7.0;
    this.cam.fov = 64;
    this.cam.shake = 0;
    this.cam.init = false;
    this._updateCamera(1 / 60, true);
  }

  _getMoveInput(dt) {
    const k = this.keys;
    let f = (k.forward ? 1 : 0) - (k.back ? 1 : 0);
    let r = (k.right ? 1 : 0) - (k.left ? 1 : 0);
    const p = nearestPath(this.course.centerline, this.controller.pos.x, this.controller.pos.z);
    let wx = 0, wz = 0;
    if (f !== 0 || r !== 0) {
      if (f > 0 && Math.abs(r) < 0.34) {
        // 潮径引路：不按左右时，W 沿着路线切向前进；A/D 仍可偏离去拾回声
        wx = p.tx; wz = p.tz;
      } else {
        const fwdX = -Math.sin(this.cam.yaw), fwdZ = -Math.cos(this.cam.yaw);
        const rgtX = Math.cos(this.cam.yaw), rgtZ = -Math.sin(this.cam.yaw);
        wx = fwdX * f + rgtX * r;
        wz = fwdZ * f + rgtZ * r;
        const l = Math.hypot(wx, wz) || 1;
        wx /= l; wz /= l;
      }
    }
    return { wx, wz, forwardX: p.tx, forwardZ: p.tz, jumpHeld: !!k.jump, path: p };
  }

  _loop(now) {
    this.raf = 0;
    if (!this.active) return;
    const rawDt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;
    if (this.paused) {
      this.renderer.render(this.scene, this.camera);
      this.raf = requestAnimationFrame(this._loop);
      return;
    }
    const dt = rawDt;
    this.clock += dt;
    const c = this.controller;
    const p = nearestPath(this.course.centerline, c.pos.x, c.pos.z);
    if (!this.started) {
      // 等待启程：世界照常呼吸，人物待机
      this._updateCamera(dt, false);
      this.world.update(dt, this.camera, c.pos);
      this.avatar.update(dt, c);
      this.avatar.root.position.set(c.pos.x, c.pos.y, c.pos.z);
      this.avatar.root.rotation.y = c.facing = Math.atan2(-p.tx, -p.tz);
    } else if (!this.finished && !this.timedOut) {
      const inp = this._getMoveInput(dt);
      // ui-only pause callback handled outside; time limit check after stepping
      const sub = Math.max(1, Math.ceil(dt / (1 / 110)));
      const h = dt / sub;
      let events = [];
      for (let i = 0; i < sub; i++) {
        c.step(h, inp);
        events.push(...c.drainEvents());
        if (c.finished) break;
      }
      for (const ev of events) this._onCtrlEvent(ev);
      // 收集物
      if (!c.finished) this._checkPickups();
      if (!c.finished && c.time >= this.limit) {
        this.timedOut = true;
        this.opts.onTimeout?.({ time: c.time, dew: this.dewCollected.size, falls: c.falls, echoIds: [...this.echoIds] });
      }
      if (!c.finished && !this.timedOut) {
        // 附近藤环高亮与提示
        const a = c.canGrapple() ? c.nearestAnchor() : null;
        this.world.setNearAnchor(a ? a.id : null);
      }
      // 更新相机、世界、角色、粒子
      this._updateCamera(dt, false);
      this.world.update(dt, this.camera, c.pos);
      this.avatar.update(dt, c);
      this.fx.update(dt);
      this._speedTrail(dt, c);
      if (!c.finished) this._footDust(dt, c);
    } else {
      // 抵达 / 超时：镜头慢慢绕场，余韵
      this.finishTimer += dt;
      this.avatar.update(dt, c);
      this.world.update(dt, this.camera, c.pos);
      this.fx.update(dt);
      this._finishCamera(dt);
    }
    this.renderer.render(this.scene, this.camera);

    this.hudTimer += dt;
    if (this.hudTimer >= 0.07) {
      this.hudTimer = 0;
      this.opts.onFrame?.(this.getHudState());
    }
    this.raf = requestAnimationFrame(this._loop);
  }

  _footDust(dt, c) {
    if (!c.grounded) {
      this.stepDust = 0;
      return;
    }
    const sp = Math.hypot(c.vel.x, c.vel.z);
    if (sp < 4) return;
    this.stepDust -= dt;
    if (this.stepDust <= 0) {
      this.stepDust = 0.13;
      const col = this.course.id === 'salt' ? '#ffe1c2' : this.course.id === 'drowned' ? '#83e9de' : '#ffc28a';
      this.fx.spawn({ x: c.pos.x + (Math.random() - 0.5) * 0.3, y: c.pos.y + 0.12, z: c.pos.z + (Math.random() - 0.5) * 0.3, vx: (Math.random() - 0.5) * 0.8, vy: 0.7 + Math.random() * 0.5, vz: (Math.random() - 0.5) * 0.8, life: 0.38, size: 0.34 + Math.random() * 0.2, color: col, gravity: 0.4 });
    }
  }

  _speedTrail(dt, c) {
    this.speedFx = Math.max(0, this.speedFx - dt * 2.2);
    const fast = c.dashTimer > 0 || (c.gliding && Math.hypot(c.vel.x, c.vel.z) > 7) || (c.swing && Math.hypot(c.vel.x, c.vel.z) > 8.5);
    if (fast && Math.random() < 0.78) {
      const col = this.course.id === 'canopy' ? '#ffd18c' : this.course.id === 'salt' ? '#fff0c4' : '#8ef4e6';
      this.fx.spawn({ x: c.pos.x + (Math.random() - 0.5) * 0.4, y: c.pos.y + 0.5 + Math.random() * 0.8, z: c.pos.z + (Math.random() - 0.5) * 0.4, vx: -c.vel.x * 0.12, vy: 0.35, vz: -c.vel.z * 0.12, life: 0.35, size: 0.42 + Math.random() * 0.28, color: col, gravity: 0.2, drag: 2 });
    }
  }

  _checkPickups() {
    const c = this.controller;
    const cy = c.pos.y + 0.95;
    for (const d of this.course.dew) {
      if (this.dewCollected.has(d.id)) continue;
      if (Math.hypot(c.pos.x - d.x, cy - d.y, c.pos.z - d.z) < 2.05) {
        this.dewCollected.add(d.id);
        this.world.collectDew(d.id);
        this.fx.burst(d.x, d.y, d.z, '#b9fff4', 8, 2.4, 0.5, 0.5);
        this.opts.onSfx?.('dew');
        this.opts.onEvent?.({ type: 'dew', id: d.id, count: this.dewCollected.size, total: this.course.dew.length });
      }
    }
    const e = this.course.echo;
    if (e && !this.echoIds.includes(e.id)) {
      if (Math.hypot(c.pos.x - e.x, cy - e.y, c.pos.z - e.z) < 2.45) {
        this.echoIds.push(e.id);
        this.world.collectEcho();
        this.fx.burst(e.x, e.y, e.z, '#ffe29a', 16, 4.0, 0.8, 0.7);
        this.cam.shake = Math.max(this.cam.shake, 0.18);
        this.opts.onSfx?.('echo');
        this.opts.onEvent?.({ type: 'echo', id: e.id });
      }
    }
  }

  _onCtrlEvent(ev) {
    const c = this.controller;
    this.opts.onSfx?.(ev.type);
    switch (ev.type) {
      case 'jump':
        this.fx.spawn({ x: c.pos.x, y: c.pos.y + 0.08, z: c.pos.z, vx: 0, vy: 0.5, vz: 0, life: 0.3, size: 0.5, color: '#ffe2b1', gravity: 0.2 });
        break;
      case 'doubleJump':
        this.avatar.onEvent('doubleJump');
        this.cam.shake = Math.max(this.cam.shake, 0.1);
        this.fx.burst(c.pos.x, c.pos.y + 0.8, c.pos.z, '#a5f7e9', 7, 2.0, 0.45, 0.45);
        break;
      case 'dash':
        this.cam.shake = Math.max(this.cam.shake, 0.16);
        this.fx.burst(c.pos.x, c.pos.y + 0.7, c.pos.z, this.course.id === 'salt' ? '#ffe9c0' : '#a5f3e8', 8, 2.6, 0.4, 0.55);
        break;
      case 'land':
        this.avatar.onEvent('land');
        if (c.vel && ev.y !== undefined) { /* noop */ }
        this.fx.burst(c.pos.x, c.pos.y + 0.08, c.pos.z, this.course.id === 'salt' ? '#ffe8ca' : '#ffc68d', 5, 1.6, 0.36, 0.36);
        break;
      case 'wallStart':
        this.cam.shake = Math.max(this.cam.shake, 0.08);
        this.fx.burst(c.pos.x, c.pos.y + 1.0, c.pos.z, '#7ff0df', 8, 2.0, 0.42, 0.45);
        break;
      case 'wallJump':
        this.cam.shake = Math.max(this.cam.shake, 0.12);
        this.fx.burst(c.pos.x, c.pos.y + 1.0, c.pos.z, '#ffe0a2', 8, 2.4, 0.42, 0.5);
        break;
      case 'spring':
        this.cam.shake = Math.max(this.cam.shake, 0.2);
        this.fx.burst(c.pos.x, c.pos.y + 0.4, c.pos.z, '#ffd486', 12, 3.2, 0.55, 0.58);
        break;
      case 'swingStart':
        this.fx.burst(c.pos.x, c.pos.y + 1.6, c.pos.z, '#ffe0a2', 8, 2.4, 0.45, 0.45);
        break;
      case 'swingRelease':
        this.cam.shake = Math.max(this.cam.shake, 0.12);
        break;
      case 'checkpoint': {
        const idx = ev.index - 1;
        this.world.activateCheckpoint(idx);
        this.world.setCheckpointStates(c.nextCheckpoint);
        if (c.nextCheckpoint >= this.course.checkpoints.length) this.world.setFinishActive(true);
        const cp = this.course.checkpoints[idx];
        if (cp) this.fx.burst(cp.x, cp.y + 2.2, cp.z, '#ffdc8a', 16, 3.8, 0.7, 0.65);
        this.cam.shake = Math.max(this.cam.shake, 0.14);
        this.opts.onEvent?.({ type: 'checkpoint', index: c.nextCheckpoint, total: this.course.checkpoints.length, label: ev.label });
        break;
      }
      case 'respawn':
        if (ev.fromFall) this._onRespawn({ manual: false });
        break;
      case 'finish':
        this.finished = true;
        this.finishTimer = 0;
        this.finishYaw = this.cam.yaw;
        this.world.setCheckpointStates(c.nextCheckpoint);
        this.world.setFinishActive(true);
        this.fx.burst(c.pos.x, c.pos.y + 1.0, c.pos.z, '#ffe6a8', 22, 5.0, 0.9, 0.8);
        this.avatar.onEvent('finish');
        this.opts.onEvent?.({ type: 'finish' });
        this.opts.onFinish?.(this.getResult());
        break;
      case 'finishLocked':
        this.opts.onEvent?.({ type: 'finishLocked', need: ev.need });
        break;
      case 'fall':
        this.opts.onEvent?.({ type: 'fall' });
        break;
      case 'manualRespawn':
        break;
      default: break;
    }
  }

  _onRespawn({ manual = false } = {}) {
    const c = this.controller;
    this.avatar.root.position.set(c.pos.x, c.pos.y, c.pos.z);
    this.cam.init = false;
    this.cam.pitch = 0.23;
    const p = nearestPath(this.course.centerline, c.pos.x, c.pos.z);
    this.cam.yaw = yawOfDir(p.tx, p.tz);
    this.cam.shake = Math.max(this.cam.shake, 0.35);
    this.fx.burst(c.pos.x, c.pos.y + 0.8, c.pos.z, '#b9fff4', 12, 3.0, 0.6, 0.5);
    this.opts.onSfx?.('splash');
    this.opts.onEvent?.({ type: manual ? 'manualRespawn' : 'respawn', nextCheckpoint: c.nextCheckpoint });
  }

  _finishCamera(dt) {
    const c = this.controller;
    const ty = c.pos.y + 1.1;
    const targetX = c.pos.x, targetZ = c.pos.z;
    this.finishYaw += dt * 0.24;
    const dist = 8.4 + Math.min(2.5, this.finishTimer * 0.5);
    const px = targetX + Math.sin(this.finishYaw) * dist;
    const pz = targetZ + Math.cos(this.finishYaw) * dist;
    const py = ty + 3.4 + Math.min(1.2, this.finishTimer * 0.3);
    this.cam.pos.lerp(new THREE.Vector3(px, py, pz), 1 - Math.exp(-dt * 2.0));
    this.camera.position.copy(this.cam.pos);
    this.camera.lookAt(targetX, ty + 0.2, targetZ);
    this.camera.fov += (64 - this.camera.fov) * Math.min(1, dt * 2);
    this.camera.updateProjectionMatrix();
  }

  _updateCamera(dt, snap = false) {
    const c = this.controller;
    const p = nearestPath(this.course.centerline, c.pos.x, c.pos.z);
    if (this.manualLook > 0) this.manualLook = Math.max(0, this.manualLook - dt);
    if (this.manualLook <= 0 && !this.drag) {
      const ty = yawOfDir(p.tx, p.tz);
      this.cam.yaw = angleLerp(this.cam.yaw, ty, 1 - Math.exp(-dt * 2.4));
    }
    const sp = Math.hypot(c.vel.x, c.vel.z);
    const speedF = this.started ? Math.min(1, sp / 11) : 0;
    const targetX = c.pos.x + c.vel.x * 0.075;
    const targetZ = c.pos.z + c.vel.z * 0.075;
    const targetY = c.pos.y + 1.27 + (c.gliding ? 0.22 : 0);
    const dist = 7.0 + speedF * 0.55 + (c.gliding ? 1.15 : 0) - (c.wall ? 0.3 : 0);
    const cp = Math.cos(this.cam.pitch), sp2 = Math.sin(this.cam.pitch);
    const fwdX = -Math.sin(this.cam.yaw), fwdZ = -Math.cos(this.cam.yaw);
    const desired = new THREE.Vector3(
      targetX - fwdX * dist * cp,
      Math.max(this.course.waterY + 1.6, targetY + dist * sp2 + 0.45),
      targetZ - fwdZ * dist * cp,
    );
    // 壁走时把镜头往“空的一侧”挪一点，让人物与发光墙面同时入画，而不是贴满镜头
    if (c.wall) {
      desired.x += c.wall.nx * 2.5;
      desired.z += c.wall.nz * 2.5;
      desired.y += 0.45;
    }
    if (snap || !this.cam.init) {
      this.cam.pos.copy(desired);
      this.cam.target.set(targetX, targetY, targetZ);
      this.cam.init = true;
    } else {
      this.cam.pos.lerp(desired, 1 - Math.exp(-dt * 10));
      this.cam.target.lerp(new THREE.Vector3(targetX, targetY, targetZ), 1 - Math.exp(-dt * 12));
    }
    // 镜头震动
    this.cam.shake = Math.max(0, this.cam.shake - dt * 1.6);
    const sh = this.cam.shake * 0.14;
    this.camera.position.set(
      this.cam.pos.x + Math.sin(this.clock * 83) * sh,
      this.cam.pos.y + Math.sin(this.clock * 71 + 1.3) * sh,
      this.cam.pos.z + Math.cos(this.clock * 77) * sh,
    );
    this.camera.lookAt(this.cam.target);
    // 速度感 FOV
    const targetFov = 63 + (c.dashTimer > 0 ? 7.5 : 0) + (c.gliding ? 2.6 : 0) + (c.swing ? 2.0 : 0);
    this.cam.fov += (targetFov - this.cam.fov) * Math.min(1, dt * 7);
    if (Math.abs(this.camera.fov - this.cam.fov) > 0.01) {
      this.camera.fov = this.cam.fov;
      this.camera.updateProjectionMatrix();
    }
    // 让天空与补光跟随
    this.world.setNearAnchor(this.world.nearAnchorId);
  }

  getHudState() {
    const c = this.controller;
    const a = c.canGrapple() ? c.nearestAnchor() : null;
    let hint = 'W 沿潮径 · 空格 跃 · Shift 冲刺';
    if (!this.started) hint = '按 W 启程 · 或先拖动画面看看这棵树';
    else if (c.wall) hint = '壁走中 · 空格 蹬壁 · 松开方向落下';
    else if (c.swing) hint = '借藤摆荡 · 松开 E 或 空格 荡出';
    else if (a) hint = 'E · 借藤荡跃';
    else if (!c.grounded && c.gliding) hint = '滑翔中 · 松开空格收翼';
    else if (!c.grounded && c.airJumpsLeft > 0 && c.time > 1.4) hint = '空格 · 猫跃';
    else if (c.time < 1.6) hint = '空格 跃 · 空中再按 猫跃 · 按住滑翔';
    return {
      routeId: this.routeId,
      time: c.time, limit: this.limit,
      dew: this.dewCollected.size, dewTotal: this.course.dew.length,
      echoCount: this.echoIds.length, echoTotal: 1,
      echoIds: [...this.echoIds],
      nextCheckpoint: c.nextCheckpoint, totalCheckpoints: this.course.checkpoints.length,
      falls: c.falls, started: this.started, finished: this.finished, timedOut: this.timedOut,
      hint, nearAnchor: a ? a.id : null, canGrapple: !!a,
      dashReady: c.dashCooldown <= 0, dashCooldown: c.dashCooldown,
      wall: !!c.wall, swing: !!c.swing, gliding: !!c.gliding,
    };
  }

  getResult() {
    const c = this.controller;
    return {
      routeId: this.routeId,
      time: c.time,
      dew: this.dewCollected.size,
      falls: c.falls,
      echoIds: [...this.echoIds],
    };
  }

  // —— 调试 / 自动验收 API（不参与正常玩法）——
  debugTeleport(x, y, z, nextCheckpoint = null) {
    const c = this.controller;
    c.pos.x = x; c.pos.y = y; c.pos.z = z;
    c.vel.x = 0; c.vel.y = 0; c.vel.z = 0;
    c.grounded = true; c.wall = null; c.swing = null; c.gliding = false; c.fall = 0;
    if (nextCheckpoint != null) {
      c.nextCheckpoint = nextCheckpoint;
      this.world.setCheckpointStates(nextCheckpoint);
      this.world.setFinishActive(nextCheckpoint >= this.course.checkpoints.length);
    }
    this.cam.init = false;
    this._resetCamera(true);
    this.avatar.root.position.set(x, y, z);
  }

  debugComplete(time = 22) {
    const c = this.controller;
    c.nextCheckpoint = this.course.checkpoints.length;
    c.pos.x = this.course.finish.x; c.pos.z = this.course.finish.z; c.pos.y = this.course.finish.y;
    c.time = time;
    c.finished = true;
    this.world.setCheckpointStates(this.course.checkpoints.length);
    this.world.setFinishActive(true);
    if (!this.finished) {
      this.started = true;
      this.finished = true;
      this.finishTimer = 0;
      this.finishYaw = this.cam.yaw;
      this.opts.onFinish?.(this.getResult());
      this.opts.onEvent?.({ type: 'finish' });
    }
  }

  dispose() {
    this.stop();
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('resize', this._onResize);
    window.removeEventListener('blur', this._onBlur);
    window.removeEventListener('pointermove', this._onPointerMove);
    window.removeEventListener('pointerup', this._onPointerUp);
    window.removeEventListener('pointercancel', this._onPointerUp);
    if (this.world) this.world.dispose();
    try { this.renderer.dispose(); } catch {}
  }
}

export default ParkourGame;
