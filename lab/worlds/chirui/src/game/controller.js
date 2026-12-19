// 赤蕤 · 野潮 —— 跑酷角色控制器（纯数学，不依赖 Three.js，可在 Node 里测试）
// 动作：跑 / 跃 / 二段猫跃 / 滑翔 / 冲刺 / 贴壁走 / 悬藤摆荡 / 烛苞弹跃。
// 碰撞：平台顶面 + 明确定义的「可壁走面」+ 锚点 + 弹簧；没有通用刚体物理，保证好调、可预测。
import { allSurfacesAt, checkpointSpawn, wallPoint } from './routes.js';

export const PHYS = {
  RUN_SPEED: 9.2,
  GROUND_ACCEL: 72,
  GROUND_FRICTION: 58,
  AIR_ACCEL: 30,
  AIR_DRAG: 1.5,
  GRAVITY: 26,
  JUMP_V: 10.4,
  DOUBLE_V: 9.8,
  COYOTE: 0.12,
  JUMP_BUFFER: 0.14,
  DASH_TIME: 0.17,
  DASH_SPEED: 24,
  DASH_CD: 0.86,
  GLIDE_GRAVITY: 4.6,
  GLIDE_FALL: 2.6,
  TERMINAL_V: 36,
  WALL_LATCH: 2.5,
  WALL_OFFSET: 0.56,
  WALL_SPEED: 11.0,
  WALL_CLIMB: 2.2,
  WALL_MAX_TIME: 1.6,
  WALL_JUMP_FWD: 7.2,
  WALL_JUMP_OUT: 8.4,
  WALL_JUMP_UP: 9.4,
  WALL_EXIT_FWD: 10.4,
  WALL_EXIT_OUT: 1.2,
  WALL_EXIT_UP: 1.8,
  GRAPPLE_RANGE: 13.2,
  GRAPPLE_MIN_LEN: 4.0,
  SWING_GRAVITY: 24,
  SWING_START: 8.6,
  SWING_PUMP: 7.0,
  SWING_MAX_TIME: 0.75,
  SWING_RELEASE_UP: 5.0,
  SWING_RELEASE_FWD: 2.4,
  SPRING_CD: 0.55,
  CENTER_Y: 1.0,
  PLAYER_H: 1.72,
};

export function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
export function lerp(a, b, t) { return a + (b - a) * t; }
function moveToward(cur, target, maxDelta) {
  if (cur < target) return Math.min(cur + maxDelta, target);
  if (cur > target) return Math.max(cur - maxDelta, target);
  return target;
}
function hyp(x, z) { return Math.hypot(x, z); }

export class PlayerController {
  constructor(route) {
    this.route = route;
    this.events = [];
    this.reset(route);
  }

  reset(route = this.route) {
    this.route = route;
    const sp = route.spawn;
    this.pos = { x: sp.x, y: sp.y, z: sp.z };
    this.vel = { x: 0, y: 0, z: 0 };
    this.facing = 0; // 0 = 朝 -Z
    this.grounded = true;
    this.coyote = 0;
    this.jumpsUsed = 0;
    this.airJumpsLeft = 0;
    this.jumpBuffer = 0;
    this.dashRequested = false;
    this.grappleRequested = false;
    this.dashTimer = 0;
    this.dashCooldown = 0;
    this.dashDir = { x: 0, z: -1 };
    this.gliding = false;
    this.airTime = 0;
    this.wall = null;
    this.wallCooldown = 0;
    this.swing = null;
    this.swingCooldown = 0;
    this.springCooldown = 0;
    this.nextCheckpoint = 0;
    this.finished = false;
    this.falls = 0;
    this.time = 0;
    this.finishLockedAt = -99;
    this.input = { wx: 0, wz: 0, jumpHeld: false, forwardX: 0, forwardZ: -1 };
    this.events = [];
    return this;
  }

  queueJump() { this.jumpBuffer = PHYS.JUMP_BUFFER; }
  queueDash() { this.dashRequested = true; }
  queueGrapple() { this.grappleRequested = true; }

  drainEvents() {
    const out = this.events;
    this.events = [];
    return out;
  }
  emit(type, data = {}) { this.events.push({ type, ...data }); }

  center() { return { x: this.pos.x, y: this.pos.y + PHYS.CENTER_Y, z: this.pos.z }; }

  nearestAnchor() {
    const c = this.center();
    let best = null;
    let bestScore = Infinity;
    for (const a of this.route.anchors || []) {
      const dx = a.x - c.x, dy = a.y - c.y, dz = a.z - c.z;
      const d = Math.hypot(dx, dy, dz);
      if (d > PHYS.GRAPPLE_RANGE) continue;
      // 更偏好「前方、上方」的藤环：用距离 + 与视线方向的偏差做轻权重
      const score = d + Math.max(0, 1.5 - dy) * 1.5;
      if (score < bestScore) { bestScore = score; best = a; }
    }
    return best;
  }

  canGrapple() {
    return !this.swing && this.swingCooldown <= 0 && !this.wall && this.nearestAnchor() != null;
  }

  /** 主循环。dt 建议 ≤ 1/60；内部可用固定步长调用。 */
  step(dt, input = {}) {
    if (this.finished) return;
    dt = Math.min(dt, 1 / 30);
    this.time += dt;

    const wx = Number(input.wx) || 0;
    const wz = Number(input.wz) || 0;
    const mag = Math.hypot(wx, wz);
    const norm = mag > 1 ? 1 / mag : 1;
    const fwx = Number(input.forwardX) || 0;
    const fwz = Number(input.forwardZ) || 0;
    const fwLen = Math.hypot(fwx, fwz) || 1;
    this.input = {
      wx: wx * norm, wz: wz * norm, mag: Math.min(1, mag),
      jumpHeld: !!input.jumpHeld,
      forwardX: fwx / fwLen, forwardZ: fwz / fwLen,
    };

    // —— 计时器 ——
    this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);
    this.coyote = Math.max(0, this.coyote - dt);
    this.dashCooldown = Math.max(0, this.dashCooldown - dt);
    this.wallCooldown = Math.max(0, this.wallCooldown - dt);
    this.swingCooldown = Math.max(0, this.swingCooldown - dt);
    this.springCooldown = Math.max(0, this.springCooldown - dt);
    if (!this.grounded && !this.wall && !this.swing) this.airTime += dt;
    if (this.grounded) this.airTime = 0;

    // —— 跳跃（地面 / 二段 / 壁跳 / 荡出） ——
    if (this.jumpBuffer > 0) {
      if (this.wall) this._wallJump();
      else if (this.swing) this._releaseSwing(true);
      else if (this.grounded || this.coyote > 0) this._doJump();
      else if (this.airJumpsLeft > 0) this._doDoubleJump();
    }

    // —— 冲刺请求 ——
    if (this.dashRequested) {
      this.dashRequested = false;
      if (this.dashCooldown <= 0) this._beginDash();
    }

    // —— 借藤请求：摆荡中再按一次 = 松藤 ——
    if (this.grappleRequested) {
      this.grappleRequested = false;
      if (this.swing) this._releaseSwing(false);
      else if (this.wallCooldown <= 0 && !this.wall) this._tryGrapple();
    }

    // —— 分状态推进 ——
    if (this.wall) {
      this._stepWall(dt);
      this._afterMove();
      return;
    }
    if (this.swing) {
      this._stepSwing(dt);
      this._afterMove();
      return;
    }
    if (this.grounded) this._stepGrounded(dt);
    else this._stepAir(dt);
    this._afterMove();
  }

  // ———————————————————— 跳跃族 ————————————————————
  _doJump() {
    this.jumpBuffer = 0;
    this.grounded = false;
    this.coyote = 0;
    this.vel.y = PHYS.JUMP_V;
    this.jumpsUsed = 1;
    this.airJumpsLeft = 1;
    this.gliding = false;
    this.dashTimer = 0;
    this.airTime = 0;
    this.pos.y += 0.02;
    this.emit('jump');
  }

  _doDoubleJump() {
    this.jumpBuffer = 0;
    this.jumpsUsed = 2;
    this.airJumpsLeft = 0;
    this.vel.y = PHYS.DOUBLE_V;
    this.gliding = false;
    this.dashTimer = 0;
    this.airTime = 0;
    this.emit('doubleJump');
  }

  _beginDash() {
    let dx = this.input.wx, dz = this.input.wz;
    if (Math.hypot(dx, dz) < 0.15) {
      dx = -Math.sin(this.facing);
      dz = -Math.cos(this.facing);
      if (Math.hypot(dx, dz) < 0.01) { dx = 0; dz = -1; }
    }
    const l = Math.hypot(dx, dz) || 1;
    this.dashDir = { x: dx / l, z: dz / l };
    this.dashTimer = PHYS.DASH_TIME;
    this.dashCooldown = PHYS.DASH_CD;
    this.gliding = false;
    this.dashRequested = false;
    if (this.wall) { this.wall = null; this.wallCooldown = 0.32; this.grounded = false; }
    this.vel.x = this.dashDir.x * PHYS.DASH_SPEED;
    this.vel.z = this.dashDir.z * PHYS.DASH_SPEED;
    if (!this.grounded) this.vel.y = 0;
    this.facing = Math.atan2(-this.dashDir.x, -this.dashDir.z);
    this.emit('dash', { dir: { ...this.dashDir } });
  }

  // ———————————————————— 地面 ————————————————————
  _stepGrounded(dt) {
    // 冲刺时强制高速直线；否则按输入加速
    if (this.dashTimer > 0) {
      this.dashTimer = Math.max(0, this.dashTimer - dt);
      this.vel.x = this.dashDir.x * PHYS.DASH_SPEED;
      this.vel.z = this.dashDir.z * PHYS.DASH_SPEED;
    } else {
      const tx = this.input.wx * PHYS.RUN_SPEED;
      const tz = this.input.wz * PHYS.RUN_SPEED;
      if (Math.hypot(tx, tz) > 0.1) {
        this.vel.x = moveToward(this.vel.x, tx, PHYS.GROUND_ACCEL * dt);
        this.vel.z = moveToward(this.vel.z, tz, PHYS.GROUND_ACCEL * dt);
      } else {
        this.vel.x = moveToward(this.vel.x, 0, PHYS.GROUND_FRICTION * dt);
        this.vel.z = moveToward(this.vel.z, 0, PHYS.GROUND_FRICTION * dt);
      }
    }
    this.vel.y = 0;
    const nx = this.pos.x + this.vel.x * dt;
    const nz = this.pos.z + this.vel.z * dt;

    // 支撑面：优先留在当前高度附近（可上 0.55 的小台阶 / 下台阶）
    const cands = allSurfacesAt(this.route, nx, nz, 0.26)
      .filter((s) => s.y <= this.pos.y + 0.62 && s.y >= this.pos.y - 0.9)
      .sort((a, b) => b.y - a.y);
    if (cands.length) {
      const support = cands[0];
      const stepUp = support.y - this.pos.y;
      this.pos.x = nx;
      this.pos.z = nz;
      this.pos.y = support.y;
      this.grounded = true;
      this.coyote = 0;
      this.jumpsUsed = 0;
      this.airJumpsLeft = 0;
      this.airTime = 0;
      this._maybeSpring();
      return;
    }

    // 走出平台边缘：进入空中，给 coyote
    this.pos.x = nx;
    this.pos.z = nz;
    this.grounded = false;
    this.coyote = PHYS.COYOTE;
    this.airTime = 0;
    this.jumpsUsed = Math.max(this.jumpsUsed, 1);
    this.airJumpsLeft = Math.max(this.airJumpsLeft, 1);
    this.emit('leaveGround');
  }

  _stepAir(dt) {
    // 冲刺（空中保持水平，不掉高）
    const dashing = this.dashTimer > 0;
    if (dashing) {
      this.dashTimer = Math.max(0, this.dashTimer - dt);
      this.vel.x = this.dashDir.x * PHYS.DASH_SPEED;
      this.vel.z = this.dashDir.z * PHYS.DASH_SPEED;
      this.vel.y = 0;
      this.gliding = false;
    } else {
      // 水平控制
      const tx = this.input.wx * PHYS.RUN_SPEED;
      const tz = this.input.wz * PHYS.RUN_SPEED;
      if (this.input.mag > 0.08) {
        const acc = this.gliding ? 17 : PHYS.AIR_ACCEL;
        this.vel.x = moveToward(this.vel.x, tx, acc * dt);
        this.vel.z = moveToward(this.vel.z, tz, acc * dt);
      } else {
        const drag = Math.exp(-(this.gliding ? 0.45 : PHYS.AIR_DRAG) * dt);
        this.vel.x *= drag;
        this.vel.z *= drag;
      }

      // 滑翔：按着跳、正在下落、离地稍久 → 张开叶翼
      const wantGlide = this.input.jumpHeld && this.vel.y < 0.9 && this.airTime > 0.1;
      this.gliding = wantGlide;
      const g = this.gliding ? PHYS.GLIDE_GRAVITY : PHYS.GRAVITY;
      this.vel.y -= g * dt;
      if (this.gliding) this.vel.y = Math.max(this.vel.y, -PHYS.GLIDE_FALL);
      if (this.vel.y < -PHYS.TERMINAL_V) this.vel.y = -PHYS.TERMINAL_V;
      if (this.jumpsUsed >= 2 && this.airJumpsLeft > 0) this.airJumpsLeft = 0;
    }

    const nx = this.pos.x + this.vel.x * dt;
    const nz = this.pos.z + this.vel.z * dt;

    // 壁走吸附（在水平移动之后、落地之前）
    if (!dashing && this.wallCooldown <= 0 && this._tryLatchWall(nx, nz, this.pos.y)) return;

    // 竖直积分 + 落地检测
    const prevY = this.pos.y;
    let ny = prevY + this.vel.y * dt;

    if (this.vel.y <= 0) {
      const cands = allSurfacesAt(this.route, nx, nz, 0.26)
        .filter((s) => s.y <= prevY + 0.06 && s.y >= ny - 0.06)
        .sort((a, b) => b.y - a.y);
      if (cands.length) {
        const land = cands[0];
        this.pos.x = nx;
        this.pos.z = nz;
        this.pos.y = land.y;
        this.vel.y = 0;
        this.grounded = true;
        this.gliding = false;
        this.coyote = 0;
        this.jumpsUsed = 0;
        this.airJumpsLeft = 0;
        this.airTime = 0;
        this.dashTimer = 0;
        this.emit('land', { y: land.y, platform: land.id });
        this._maybeSpring();
        return;
      }
    }

    this.pos.x = nx;
    this.pos.z = nz;
    this.pos.y = ny;
    if (Math.hypot(this.vel.x, this.vel.z) > 1.4) {
      this.facing = Math.atan2(-this.vel.x, -this.vel.z);
    }
  }

  _maybeSpring() {
    if (this.springCooldown > 0) return;
    for (const s of this.route.springs || []) {
      const dx = this.pos.x - s.x;
      const dz = this.pos.z - s.z;
      if (dx * dx + dz * dz <= (s.r + 0.25) * (s.r + 0.25) && Math.abs(this.pos.y - s.y) < 0.8) {
        this.springCooldown = PHYS.SPRING_CD;
        this.grounded = false;
        this.vel.y = s.power;
        this.jumpsUsed = 1;
        this.airJumpsLeft = 1;
        this.gliding = false;
        this.dashTimer = 0;
        this.airTime = 0;
        this.pos.y += 0.02;
        this.emit('spring', { id: s.id });
        return;
      }
    }
  }

  // ———————————————————— 壁走 ————————————————————
  _tryLatchWall(x, z, y) {
    for (const w of this.route.walls || []) {
      const dx = w.bx - w.ax, dz = w.bz - w.az;
      const len = Math.hypot(dx, dz) || 1;
      const tx = dx / len, tz = dz / len;
      const s = (x - w.ax) * tx + (z - w.az) * tz;
      if (s < 0 || s > len) continue;
      const cx = w.ax + tx * s, cz = w.az + tz * s;
      const off = (x - cx) * w.nx + (z - cz) * w.nz;
      if (off < 0.05 || off > PHYS.WALL_LATCH) continue;
      if (y < w.yMin || y > w.yMax) continue;
      const vAlong = this.vel.x * tx + this.vel.z * tz;
      let dir = vAlong >= 0 ? 1 : -1;
      if (Math.abs(vAlong) < 1.0) dir = (this.input.forwardX * tx + this.input.forwardZ * tz) >= 0 ? 1 : -1;
      this.wall = { id: w.id, ax: w.ax, az: w.az, bx: w.bx, bz: w.bz, nx: w.nx, nz: w.nz, tx, tz, len, t: clamp(s, 0.01, len - 0.01), dir, time: 0, yMin: w.yMin, yMax: w.yMax, kind: w.kind };
      const p = wallPoint(w, this.wall.t, PHYS.WALL_OFFSET);
      this.pos.x = p.x;
      this.pos.z = p.z;
      this.vel.x = 0;
      this.vel.z = 0;
      this.vel.y = 0;
      this.grounded = false;
      this.gliding = false;
      this.dashTimer = 0;
      this.jumpsUsed = 1;
      this.airJumpsLeft = 1;
      this.airTime = 0;
      this.coyote = 0;
      this.facing = Math.atan2(-(tx * dir), -(tz * dir));
      this.emit('wallStart', { id: w.id });
      return true;
    }
    return false;
  }

  _stepWall(dt) {
    const w = this.wall;
    w.time += dt;
    w.t += w.dir * PHYS.WALL_SPEED * dt;
    this.pos.y = Math.min(w.yMax - 1.5, this.pos.y + PHYS.WALL_CLIMB * dt);
    const tClamped = clamp(w.t, 0, w.len);
    const p = wallPoint(w, tClamped, PHYS.WALL_OFFSET);
    this.pos.x = p.x;
    this.pos.z = p.z;
    this.vel.x = w.tx * w.dir * PHYS.WALL_SPEED;
    this.vel.z = w.tz * w.dir * PHYS.WALL_SPEED;
    this.vel.y = PHYS.WALL_CLIMB;
    this.facing = Math.atan2(-(w.tx * w.dir), -(w.tz * w.dir));
    if (w.time >= PHYS.WALL_MAX_TIME || w.t <= 0 || w.t >= w.len) this._endWall(false);
  }

  _wallJump() {
    const w = this.wall;
    if (!w) return;
    this.wall = null;
    this.jumpBuffer = 0;
    this.vel.x = w.tx * w.dir * PHYS.WALL_JUMP_FWD + w.nx * PHYS.WALL_JUMP_OUT;
    this.vel.z = w.tz * w.dir * PHYS.WALL_JUMP_FWD + w.nz * PHYS.WALL_JUMP_OUT;
    this.vel.y = PHYS.WALL_JUMP_UP;
    this.pos.x += w.nx * 0.2;
    this.pos.z += w.nz * 0.2;
    this.grounded = false;
    this.wallCooldown = 0.38;
    this.jumpsUsed = 1;
    this.airJumpsLeft = 1;
    this.airTime = 0;
    this.dashTimer = 0;
    this.gliding = false;
    this.emit('wallJump', { id: w.id });
  }

  _endWall(byJump = false) {
    const w = this.wall;
    if (!w) return;
    const p = wallPoint(w, clamp(w.t, 0, w.len), PHYS.WALL_OFFSET);
    this.pos.x = p.x;
    this.pos.z = p.z;
    this.wall = null;
    this.wallCooldown = 0.32;
    this.vel.x = w.tx * w.dir * PHYS.WALL_EXIT_FWD + w.nx * PHYS.WALL_EXIT_OUT;
    this.vel.z = w.tz * w.dir * PHYS.WALL_EXIT_FWD + w.nz * PHYS.WALL_EXIT_OUT;
    this.vel.y = PHYS.WALL_EXIT_UP;
    this.grounded = false;
    this.jumpsUsed = 1;
    this.airJumpsLeft = 1;
    this.airTime = 0;
    this.gliding = false;
    this.dashTimer = 0;
    this.emit('wallEnd', { id: w.id });
  }

  // ———————————————————— 悬藤摆荡 ————————————————————
  _tryGrapple() {
    const a = this.nearestAnchor();
    if (!a) { this.emit('grappleMiss'); return false; }
    const c = this.center();
    let dx = c.x - a.x, dy = c.y - a.y, dz = c.z - a.z;
    const dist = Math.hypot(dx, dy, dz);
    const len = clamp(dist, PHYS.GRAPPLE_MIN_LEN, 12.6);
    const rx = dx / (dist || 1), ry = dy / (dist || 1), rz = dz / (dist || 1);
    const f = { x: this.input.forwardX, y: 0, z: this.input.forwardZ };
    const dot = f.x * rx + f.z * rz;
    let tx = f.x - dot * rx;
    let ty = -dot * ry;
    let tz = f.z - dot * rz;
    let tl = Math.hypot(tx, ty, tz);
    if (tl < 0.12) {
      // 视线几乎与绳同向：沿 x 方向切向给一点，避免零速度
      tx = -rz; ty = 0; tz = rx;
      tl = Math.hypot(tx, ty, tz) || 1;
    }
    tx /= tl; ty /= tl; tz /= tl;
    this.swing = { id: a.id, anchor: { ...a }, len, time: 0, tx, ty, tz };
    this.grounded = false;
    this.wall = null;
    this.gliding = false;
    this.dashTimer = 0;
    this.coyote = 0;
    this.jumpsUsed = 2;
    this.airJumpsLeft = 0;
    this.airTime = 0;
    this.vel.x = tx * PHYS.SWING_START + (this.vel.x || 0) * 0.2;
    this.vel.y = ty * PHYS.SWING_START;
    this.vel.z = tz * PHYS.SWING_START + (this.vel.z || 0) * 0.2;
    this.emit('swingStart', { id: a.id });
    return true;
  }

  _stepSwing(dt) {
    const s = this.swing;
    s.time += dt;
    // 沿前进方向的微小泵力，让摆荡更听使唤
    this.vel.x += this.input.wx * PHYS.SWING_PUMP * dt;
    this.vel.z += this.input.wz * PHYS.SWING_PUMP * dt;
    this.vel.y -= PHYS.SWING_GRAVITY * dt;

    const a = s.anchor;
    const c = this.center();
    let cx = c.x + this.vel.x * dt;
    let cy = c.y + this.vel.y * dt;
    let cz = c.z + this.vel.z * dt;
    let dx = cx - a.x, dy = cy - a.y, dz = cz - a.z;
    let dist = Math.hypot(dx, dy, dz) || 1;
    if (dist > s.len) {
      const nx = dx / dist, ny = dy / dist, nz = dz / dist;
      cx = a.x + nx * s.len;
      cy = a.y + ny * s.len;
      cz = a.z + nz * s.len;
      const radial = this.vel.x * nx + this.vel.y * ny + this.vel.z * nz;
      if (radial > 0) {
        this.vel.x -= nx * radial;
        this.vel.y -= ny * radial;
        this.vel.z -= nz * radial;
      }
    }
    this.pos.x = cx;
    this.pos.y = cy - PHYS.CENTER_Y;
    this.pos.z = cz;
    const sp = Math.hypot(this.vel.x, this.vel.z);
    if (sp > 1.0) this.facing = Math.atan2(-this.vel.x, -this.vel.z);
    if (s.time >= PHYS.SWING_MAX_TIME) this._releaseSwing(false);
  }

  _releaseSwing(byJump = false) {
    if (!this.swing) return;
    const s = this.swing;
    this.swing = null;
    this.swingCooldown = 0.35;
    this.jumpBuffer = 0;
    this.grounded = false;
    this.jumpsUsed = 1;
    this.airJumpsLeft = 1;
    this.airTime = 0;
    this.dashTimer = 0;
    this.vel.y = Math.max(this.vel.y, 0) + PHYS.SWING_RELEASE_UP;
    this.vel.x += this.input.forwardX * PHYS.SWING_RELEASE_FWD;
    this.vel.z += this.input.forwardZ * PHYS.SWING_RELEASE_FWD;
    this.emit('swingRelease', { id: s.id, byJump });
  }

  // ———————————————————— 信标 / 落水 / 终点 ————————————————————
  _afterMove() {
    if (this.finished) return;
    if (this.pos.y < this.route.killY) {
      this.falls += 1;
      this.emit('fall');
      this.backToCheckpoint({ fromFall: true });
      return;
    }
    const cp = this.route.checkpoints[this.nextCheckpoint];
    if (cp) {
      const dx = this.pos.x - cp.x, dz = this.pos.z - cp.z;
      // 信标是竖直的风铃光柱：只要从它上方/下方掠过，横向点亮即可（不要求贴地）。
      if (dx * dx + dz * dz <= cp.radius * cp.radius) {
        this.nextCheckpoint += 1;
        this.emit('checkpoint', { index: this.nextCheckpoint, id: cp.id, label: cp.label });
      }
    }
    const f = this.route.finish;
    const dx = this.pos.x - f.x, dz = this.pos.z - f.z;
    if (dx * dx + dz * dz <= f.radius * f.radius) {
      if (this.nextCheckpoint >= this.route.checkpoints.length) {
        if (!this.finished) {
          this.finished = true;
          this.vel.x = 0; this.vel.z = 0; this.vel.y = 0;
          this.gliding = false;
          this.wall = null;
          this.swing = null;
          this.emit('finish', { time: this.time, falls: this.falls, nextCheckpoint: this.nextCheckpoint });
        }
      } else if (this.time - this.finishLockedAt > 2.4) {
        this.finishLockedAt = this.time;
        this.emit('finishLocked', { need: this.route.checkpoints.length - this.nextCheckpoint });
      }
    }
  }

  backToCheckpoint({ fromFall = false } = {}) {
    const sp = checkpointSpawn(this.route, this.nextCheckpoint);
    this.pos = { x: sp.x, y: sp.y, z: sp.z };
    this.vel = { x: 0, y: 0, z: 0 };
    this.grounded = true;
    this.coyote = 0;
    this.jumpsUsed = 0;
    this.airJumpsLeft = 0;
    this.jumpBuffer = 0;
    this.dashRequested = false;
    this.grappleRequested = false;
    this.dashTimer = 0;
    this.dashCooldown = 0;
    this.gliding = false;
    this.airTime = 0;
    this.wall = null;
    this.wallCooldown = 0;
    this.swing = null;
    this.swingCooldown = 0;
    this.springCooldown = 0;
    this.emit('respawn', { fromFall, nextCheckpoint: this.nextCheckpoint });
  }

  manualRespawn() {
    if (this.finished) return;
    this.falls += 1;
    this.emit('manualRespawn');
    this.backToCheckpoint({ fromFall: false });
  }

  /** 当前速度、状态等（供 HUD / 测试）。 */
  snapshot() {
    return {
      x: this.pos.x, y: this.pos.y, z: this.pos.z,
      vx: this.vel.x, vy: this.vel.y, vz: this.vel.z,
      grounded: this.grounded, gliding: this.gliding,
      wall: this.wall ? this.wall.id : null,
      swing: this.swing ? this.swing.id : null,
      nextCheckpoint: this.nextCheckpoint,
      falls: this.falls, time: this.time, finished: this.finished,
      dashCooldown: this.dashCooldown,
      dashTimer: this.dashTimer,
      airJumpsLeft: this.airJumpsLeft,
      canGrapple: this.canGrapple(),
    };
  }
}

export default PlayerController;
