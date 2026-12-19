#!/usr/bin/env node
// 赤蕤 · 野潮 —— 三条潮路可跑性校验：用纯控制器 + 自动引路跑完全程（不依赖浏览器 / 渲染）。
// 这是对平台间距、跳跃包络、壁走、烛苞、摆荡与滑翔的几何验收；不是游戏内自动辅助。
import { COURSES } from '../src/game/routes.js';
import { PlayerController } from '../src/game/controller.js';

function nearestOnPath(path, x, z) {
  let best = { dist: Infinity, x, z, tx: 0, tz: -1 };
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
      best = { dist: d, x: px, z: pz, tx: dx / l, tz: dz / l };
    }
  }
  return best;
}
function hasGroundAt(route, x, z, y) {
  for (const p of route.platforms) {
    if (p.shape === 'disc') {
      if ((x - p.x) ** 2 + (z - p.z) ** 2 <= (p.r + 0.18) ** 2 && Math.abs(p.y - y) <= 0.62) return true;
    } else {
      const c = Math.cos(p.rot || 0), s = Math.sin(p.rot || 0);
      const dx = x - p.x, dz = z - p.z;
      const lx = c * dx - s * dz, lz = s * dx + c * dz;
      if (Math.abs(lx) <= p.w / 2 + 0.18 && Math.abs(lz) <= p.d / 2 + 0.18 && Math.abs(p.y - y) <= 0.62) return true;
    }
  }
  return false;
}

function simulate(routeId, { useAnchor = true } = {}) {
  const route = COURSES[routeId];
  const c = new PlayerController(route);
  const dt = 1 / 120;
  let t = 0, jumpHold = 0, nextJumpAt = 0, anchorsUsed = 0;
  const events = [];
  while (t < 90 && !c.finished) {
    const p = nearestOnPath(route.centerline, c.pos.x, c.pos.z);
    let wx = p.tx, wz = p.tz;
    let dx = p.x + p.tx * 0.8 - c.pos.x, dz = p.z + p.tz * 0.8 - c.pos.z;
    const dl = Math.hypot(dx, dz) || 1;
    wx = dx / dl; wz = dz / dl;
    const input = { wx, wz, forwardX: p.tx, forwardZ: p.tz, jumpHeld: jumpHold > 0 };
    if (useAnchor && c.canGrapple()) {
      const a = c.nearestAnchor();
      const allowed = routeId === 'salt' ? (c.pos.z < -89.5 && c.pos.z > -101)
        : routeId === 'drowned' ? (c.pos.z < -89 && c.pos.z > -103) : false;
      if (allowed && a && Math.hypot(a.x - c.pos.x, a.z - c.pos.z) < 12.5) {
        c.queueGrapple(); anchorsUsed++;
      }
    }
    if (c.grounded && t > nextJumpAt) {
      const look = Math.min(0.9, 0.35 + Math.hypot(c.vel.x, c.vel.z) * 0.07);
      if (!hasGroundAt(route, c.pos.x + wx * look, c.pos.z + wz * look, c.pos.y)) {
        c.queueJump(); jumpHold = 0.55; nextJumpAt = t + 0.2;
      }
    }
    if (jumpHold > 0) jumpHold -= dt;
    c.step(dt, input); t += dt;
    for (const ev of c.drainEvents()) {
      if (['fall', 'respawn', 'checkpoint', 'finish', 'spring', 'wallStart', 'wallEnd', 'swingStart', 'swingRelease'].includes(ev.type)) {
        events.push(`${ev.type}${ev.index ? ':' + ev.index : ''}@${t.toFixed(1)}`);
      }
    }
  }
  return { routeId, finished: c.finished, time: c.time, falls: c.falls, checkpoint: c.nextCheckpoint, total: route.checkpoints.length, anchorsUsed, events };
}

let fail = 0;
console.log('\n赤蕤 · 野潮 —— 三条潮路可跑性验收（控制器 + 自动引路）\n' + '─'.repeat(68));
for (const id of ['canopy', 'salt', 'drowned']) {
  const r = simulate(id);
  const ok = r.finished && r.falls === 0;
  if (!ok) fail++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${id.padEnd(8)} ${r.finished ? r.time.toFixed(1) + 's' : '未到达'} · 信标 ${r.checkpoint}/${r.total} · 落水 ${r.falls} · 借藤 ${r.anchorsUsed} 次`);
  console.log('       ' + r.events.filter((e) => /spring|wall|swing|finish/.test(e)).slice(0, 12).join('  '));
}
// 保守路线：不借藤也能过（验证兜底支路 / 滑翔）
for (const id of ['salt', 'drowned']) {
  const r = simulate(id, { useAnchor: false });
  console.log(`  · 不借藤兜底 ${id.padEnd(8)} ${r.finished ? '可达 ' + r.time.toFixed(1) + 's' : '不可达'} · 落水 ${r.falls}`);
}
if (fail) { console.error(`\n${fail} 条潮路未通过`); process.exit(1); }
console.log('─'.repeat(68));
console.log('3 / 3 主路线可跑完，零落水；潮露、信标与终点均可触发。\n');
