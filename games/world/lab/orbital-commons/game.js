import init, { PreviewWorld } from "../../web/pkg/world_wasm.js";

const TICK_US = 16666;
const CYCLE_END = 24 * 60;
const canvas = document.getElementById("scene");
const stage = document.getElementById("stage");
const ctx = canvas.getContext("2d");
const el = {
  clock: document.getElementById("clock"), phase: document.getElementById("phase"),
  pause: document.getElementById("pause"), speed: document.getElementById("speed"),
  questTitle: document.getElementById("quest-title"), questState: document.getElementById("quest-state"),
  objectives: document.getElementById("objectives"), factions: document.getElementById("factions"),
  reputation: document.getElementById("reputation"), cityNote: document.getElementById("city-note"),
  batteryPct: document.getElementById("battery-pct"), batteryBar: document.getElementById("battery-bar"),
  zoneGridZone: document.getElementById("zone-grid-zone"), zoneGridBattery: document.getElementById("zone-grid-battery"),
  zoneGridWater: document.getElementById("zone-grid-water"), zoneGridLoad: document.getElementById("zone-grid-load"),
  zoneGridLine: document.getElementById("zone-grid-line"),
  dispatchPower: document.getElementById("dispatch-power"), dispatchWater: document.getElementById("dispatch-water"),
  repairLink: document.getElementById("repair-link"), network: document.getElementById("network"),
  batteryValue: document.getElementById("battery-value"), waterPct: document.getElementById("water-pct"),
  waterBar: document.getElementById("water-bar"), waterValue: document.getElementById("water-value"),
  load: document.getElementById("load"), net: document.getElementById("net"), ai: document.getElementById("ai"),
  policyLabel: document.getElementById("policy-label"), policies: document.getElementById("policies"),
  directiveLock: document.getElementById("directive-lock"), targetName: document.getElementById("target-name"),
  targetMeta: document.getElementById("target-meta"), actions: document.getElementById("actions"),
  actTalk: document.getElementById("act-talk"), actInspect: document.getElementById("act-inspect"),
  actPickup: document.getElementById("act-pickup"), actSupport: document.getElementById("act-support"),
  actInsult: document.getElementById("act-insult"), events: document.getElementById("events"),
  toast: document.getElementById("toast"), hint: document.getElementById("hint"), sector: document.getElementById("sector"),
  dialogue: document.getElementById("dialogue"), dialogueSpeaker: document.getElementById("dialogue-speaker"),
  dialogueText: document.getElementById("dialogue-text"), dialogueChoices: document.getElementById("dialogue-choices"),
  cycle: document.getElementById("cycle-label"), save: document.getElementById("save"),
  startScreen: document.getElementById("start-screen"), endScreen: document.getElementById("end-screen"),
  endTitle: document.getElementById("end-title"), endCopy: document.getElementById("end-copy"),
  endFactions: document.getElementById("end-factions"), start: document.getElementById("start"),
  sideQuests: document.getElementById("side-quests"), faults: document.getElementById("faults"),
  again: document.getElementById("again"), nextCycle: document.getElementById("next-cycle"),
  nextPolicySelect: document.getElementById("next-policy-select"),
  startPolicySelect: document.getElementById("start-policy-select"),
  continueButton: document.getElementById("continue"), review: document.getElementById("review"),
};

let world = null;
let pack = null;
let current = null;
let zone = null;
let started = false;
let paused = true;
let ended = false;
let speed = 1;
let acc = 0;
let last = performance.now();
let keys = new Set();
let lastMove = [0, 0];
let selected = null;
let activeDialogue = null;
let dialogueClosed = false;
let logs = [];
let toastTimer = 0;
let error = "";
let cycle = 1;
let saveAvailable = false;
let lastSaveTick = -1;
let lastSaveWall = 0;
let lastFlow = null;
const POLICY_LABELS = { balance: "均衡", commons: "公共", irrigate: "水培", compute: "算力", profit: "市场" };
const SAVE_KEY = "orbital-commons.save.v1";
const LEGACY_KEY = "orbital-commons.legacy.v1";
const NEXT_POLICY_KEY = "orbital-commons.next-policy.v1";
let W = 900;
let H = 700;
let S = 30;
let CX = 0;
let CY = 0;
let hits = [];
let stars = [];

const LOWER_SECTORS = [
  { id: "lower", name: "LOWER SPINE / 下层脊环", x1: -10, x2: 10, z1: -6, z2: 6, color: "rgba(198,167,255,.045)", line: "rgba(198,167,255,.35)" },
];
const SECTORS = [
  { id: "ringworks", name: "RINGWORKS / 机务环", x1: 2, x2: 13, z1: -9, z2: -2, color: "rgba(94,231,255,.055)", line: "rgba(94,231,255,.4)" },
  { id: "verdant", name: "VERDANT / 水培环", x1: -13, x2: -2, z1: -9, z2: -2, color: "rgba(131,237,172,.05)", line: "rgba(131,237,172,.4)" },
  { id: "commons", name: "COMMONS / 公共环", x1: -7, x2: 2, z1: 0, z2: 6, color: "rgba(255,195,106,.06)", line: "rgba(255,195,106,.42)" },
  { id: "control", name: "CONTROL / 核心环", x1: -3, x2: 3, z1: 4, z2: 8, color: "rgba(198,167,255,.06)", line: "rgba(198,167,255,.45)" },
  { id: "dock", name: "DOCK / 环闸", x1: -13, x2: -7, z1: 4, z2: 9, color: "rgba(143,168,189,.05)", line: "rgba(143,168,189,.35)" },
];

const ACTOR_COLORS = {
  "lab.orbital.mara": "#ffc36a",
  "lab.orbital.ivo": "#5ee7ff",
  "lab.orbital.sana": "#83edac",
};

function palette() {
  const dark = document.documentElement.dataset.theme !== "light";
  return dark ? {
    bg: "#03070c", floor: "#07111a", floor2: "#0a1821", line: "rgba(104,206,231,.13)",
    ink: "#e9f7ff", muted: "#8fa9b6", faint: "#5c7481", cyan: "#5ee7ff", amber: "#ffc36a",
    green: "#83edac", pink: "#ff6d9e", violet: "#c6a7ff", shadow: "rgba(0,0,0,.45)",
  } : {
    bg: "#dbe7e3", floor: "#c8d7cf", floor2: "#d6e2da", line: "rgba(24,64,74,.16)",
    ink: "#16242a", muted: "#526870", faint: "#7b8e93", cyan: "#087b91", amber: "#9a6500",
    green: "#1d7e4e", pink: "#b43362", violet: "#6a4c9e", shadow: "rgba(30,60,55,.2)",
  };
}
function translate(text) {
  if (typeof text !== "string") return text;
  if (!text.startsWith("loc:")) return text;
  return current?.loc?.[text.slice(4)] ?? text.slice(4);
}
function nameOf(contentId) {
  if (!contentId) return "?";
  if (contentId === "player") return "审计员";
  const name = current?.names?.[contentId];
  if (name) return translate(name);
  return translate(contentId);
}
function clockText(minutes) {
  const m = ((Number(minutes) || 0) % 1440 + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(Math.floor(m % 60)).padStart(2, "0")}`;
}
function entityByPersistent(id) { return current?.state?.entities?.find((e) => e.persistent_id === id) ?? null; }
function player() {
  if (!current) return null;
  const s = current.state;
  return s.entities.find((e) => e.id.index === s.player.index && e.id.generation === s.player.generation) ?? null;
}
function targetEntity() { return selected ? entityByPersistent(selected) : null; }
function distanceTo(entity) {
  const p = player();
  if (!p || !entity) return Infinity;
  const a = p.transform.position, b = entity.transform.position;
  return Math.hypot(a[0] - b[0], a[2] - b[2]);
}
function factionOf(entity) {
  const social = current?.state?.social;
  if (!social || !entity) return null;
  for (const [id, faction] of Object.entries(social.factions ?? {})) {
    if (faction.members.includes(entity.content_id)) return [id, faction];
  }
  return null;
}
function activeSectors() {
  return current?.state?.zone_id === "zone.orbital.lower" ? LOWER_SECTORS : SECTORS;
}
function sectorAt(x, z) {
  return activeSectors().find((s) => x >= s.x1 && x <= s.x2 && z >= s.z1 && z <= s.z2) ?? null;
}
function setThemeMode(mode) {
  document.querySelectorAll("[data-theme-choice]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.themeChoice === mode)));
}
function toast(text) {
  error = "";
  el.toast.textContent = text;
  el.toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.toast.classList.remove("show"), 3200);
}

const project = {
  midX: 0, midZ: 0,
  setBase(x, z) { this.midX = x; this.midZ = z; },
  to(x, z) { return [CX + ((x - this.midX) - (z - this.midZ)) * S, CY + ((x - this.midX) + (z - this.midZ)) * S * 0.5]; },
};

function resize() {
  const rect = stage.getBoundingClientRect();
  W = Math.max(320, rect.width);
  H = Math.max(360, rect.height);
  const dpr = Math.min(devicePixelRatio || 1, 2);
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  canvas.style.width = `${W}px`;
  canvas.style.height = `${H}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const b = zone?.bounds ?? { min: [-16, 0, -10], max: [16, 8, 10] };
  const spanX = b.max[0] - b.min[0], spanZ = b.max[2] - b.min[2];
  S = Math.max(16, Math.min((W - 90) / (spanX + spanZ), (H - 130) / ((spanX + spanZ) * 0.5)));
  S = Math.min(S, 52);
  project.setBase((b.min[0] + b.max[0]) / 2, (b.min[2] + b.max[2]) / 2);
  CX = W / 2;
  CY = H * 0.45;
  stars = Array.from({ length: 90 }, (_, i) => ({
    x: ((i * 73 + 17) % 1000) / 1000,
    y: ((i * 31 + 43) % 1000) / 1000,
    r: (i % 4 === 0 ? 1.3 : 0.7),
    a: 0.15 + ((i * 7) % 50) / 100,
  }));
}

function quad(x1, z1, x2, z2, fill, stroke, lineWidth = 1) {
  const a = project.to(x1, z1), b = project.to(x2, z1), c = project.to(x2, z2), d = project.to(x1, z2);
  ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.lineTo(...c); ctx.lineTo(...d); ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lineWidth; ctx.stroke(); }
}
function line(a, b, color, width = 1, dash = null) {
  ctx.strokeStyle = color; ctx.lineWidth = width; ctx.setLineDash(dash ?? []);
  ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.stroke(); ctx.setLineDash([]);
}
function circleAt(x, z, radius, color) {
  const pts = [];
  for (let i = 0; i < 36; i++) {
    const a = (Math.PI * 2 * i) / 36;
    pts.push(project.to(x + Math.cos(a) * radius, z + Math.sin(a) * radius));
  }
  ctx.strokeStyle = color; ctx.lineWidth = 1.2; ctx.setLineDash([4, 5]);
  ctx.beginPath(); pts.forEach(([sx, sy], i) => i ? ctx.lineTo(sx, sy) : ctx.moveTo(sx, sy)); ctx.closePath(); ctx.stroke(); ctx.setLineDash([]);
}

function drawBackground(c) {
  ctx.fillStyle = c.bg; ctx.fillRect(0, 0, W, H);
  for (const star of stars) {
    ctx.fillStyle = `rgba(180,230,255,${star.a})`;
    ctx.beginPath(); ctx.arc(star.x * W, star.y * H, star.r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.strokeStyle = "rgba(94,231,255,.1)"; ctx.lineWidth = 1;
  for (let r = 0.28; r < 0.9; r += 0.15) {
    ctx.beginPath(); ctx.ellipse(W * 0.52, H * 0.52, W * r, H * r * 0.42, -0.17, 0, Math.PI * 2); ctx.stroke();
  }
  const b = zone?.bounds ?? { min: [-16, 0, -10], max: [16, 0, 10] };
  quad(b.min[0], b.min[2], b.max[0], b.max[2], c.floor, "rgba(94,231,255,.2)", 1.5);
  for (const sector of activeSectors()) {
    quad(sector.x1, sector.z1, sector.x2, sector.z2, sector.color, sector.line, 1.2);
    const [sx, sy] = project.to((sector.x1 + sector.x2) / 2, (sector.z1 + sector.z2) / 2);
    ctx.fillStyle = sector.line; ctx.font = "7px ui-monospace, monospace"; ctx.textAlign = "center";
    ctx.fillText(sector.name, sx, sy + 3); ctx.textAlign = "left";
  }
  for (let x = b.min[0]; x <= b.max[0]; x += 2) {
    line(project.to(x, b.min[2]), project.to(x, b.max[2]), c.line, 1);
  }
  for (let z = b.min[2]; z <= b.max[2]; z += 2) {
    line(project.to(b.min[0], z), project.to(b.max[0], z), c.line, 1);
  }
  // ring habitat rim
  ctx.strokeStyle = "rgba(255,195,106,.28)"; ctx.lineWidth = 2;
  const corners = [project.to(b.min[0], b.min[2]), project.to(b.max[0], b.min[2]), project.to(b.max[0], b.max[2]), project.to(b.min[0], b.max[2])];
  ctx.beginPath(); corners.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath(); ctx.stroke();
}

function drawBox(entity, c) {
  const p = entity.transform.position;
  const half = entity.collider?.half ?? [0.8, 0.7];
  const h = 14;
  const [sx, sy] = project.to(p[0], p[2]);
  const w = half[0] * S * 1.45, d = half[1] * S * 1.0;
  const color = entity.content_id.includes("power") ? c.cyan : entity.content_id.includes("water") ? c.green : c.amber;
  // base
  ctx.fillStyle = "rgba(0,0,0,.28)"; ctx.beginPath(); ctx.ellipse(sx, sy + 3, w * 1.1, d * .9, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "rgba(10,24,32,.92)"; ctx.strokeStyle = color; ctx.lineWidth = 1.3;
  ctx.beginPath(); ctx.moveTo(sx - w, sy); ctx.lineTo(sx, sy - d); ctx.lineTo(sx + w, sy); ctx.lineTo(sx, sy + d); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = "rgba(255,255,255,.1)"; ctx.strokeStyle = color;
  ctx.beginPath(); ctx.moveTo(sx - w, sy); ctx.lineTo(sx - w, sy - h); ctx.lineTo(sx, sy - d - h); ctx.lineTo(sx, sy - d); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(sx + w, sy); ctx.lineTo(sx + w, sy - h); ctx.lineTo(sx, sy - d - h); ctx.lineTo(sx, sy - d); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(sx - w, sy - h); ctx.lineTo(sx, sy - d - h); ctx.lineTo(sx + w, sy - h); ctx.lineTo(sx, sy + d - h); ctx.closePath(); ctx.fillStyle = color; ctx.globalAlpha = .22; ctx.fill(); ctx.globalAlpha = 1; ctx.stroke();
  ctx.fillStyle = color; ctx.font = "8px ui-monospace, monospace";
  ctx.fillText(nameOf(entity.content_id), sx + w + 6, sy - h);
  hits.push({ x: sx, y: sy - h / 2, w: w * 1.3, h: d + h, persistent: entity.persistent_id, kind: "prop" });
}

function drawActor(entity, c, index) {
  const p = entity.transform.position;
  const [sx, sy] = project.to(p[0], p[2]);
  const faction = factionOf(entity);
  const color = faction?.[1].color ?? ACTOR_COLORS[entity.content_id] ?? c.cyan;
  const bob = Math.sin((current.state.tick + index * 17) * 0.06) * 1.2;
  ctx.fillStyle = c.shadow; ctx.beginPath(); ctx.ellipse(sx, sy + 2, 10, 4, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = color; ctx.globalAlpha = .32; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.arc(sx, sy - 13 + bob, 14, 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1;
  ctx.fillStyle = color; ctx.shadowColor = color; ctx.shadowBlur = 14;
  ctx.beginPath(); ctx.arc(sx, sy - 14 + bob, 6, 0, Math.PI * 2); ctx.fill(); ctx.shadowBlur = 0;
  ctx.fillStyle = c.ink; ctx.font = "8px ui-monospace, monospace";
  ctx.fillText(nameOf(entity.content_id), sx + 11, sy - 17 + bob);
  ctx.fillStyle = color; ctx.font = "7px ui-monospace, monospace";
  ctx.fillText(`${entity.behavior ?? "—"} · ${faction?.[0]?.replace("faction.", "F/") ?? "neutral"}`, sx + 11, sy - 7 + bob);
  hits.push({ x: sx, y: sy - 14, w: 32, h: 34, persistent: entity.persistent_id, kind: "actor" });
}

function drawItem(entity, c) {
  const p = entity.transform.position;
  const [sx, sy] = project.to(p[0], p[2]);
  ctx.fillStyle = c.amber; ctx.shadowColor = c.amber; ctx.shadowBlur = 15;
  ctx.beginPath(); ctx.moveTo(sx, sy - 7); ctx.lineTo(sx + 7, sy); ctx.lineTo(sx, sy + 7); ctx.lineTo(sx - 7, sy); ctx.closePath(); ctx.fill(); ctx.shadowBlur = 0;
  ctx.fillStyle = c.ink; ctx.font = "7px ui-monospace, monospace"; ctx.fillText(nameOf(entity.content_id), sx + 9, sy - 9);
  hits.push({ x: sx, y: sy, w: 22, h: 22, persistent: entity.persistent_id, kind: "item" });
}

function drawPlayer(c) {
  const p = player();
  if (!p) return;
  const pos = p.transform.position;
  const [sx, sy] = project.to(pos[0], pos[2]);
  circleAt(pos[0], pos[2], 6, "rgba(255,195,106,.26)");
  const path = current.state.path ?? [];
  if (path.length) {
    ctx.strokeStyle = c.cyan; ctx.lineWidth = 1.8; ctx.setLineDash([5, 5]);
    ctx.beginPath(); ctx.moveTo(sx, sy);
    for (const [wx, wz] of path.slice(current.state.path_index ?? 0)) { const [ax, az] = project.to(wx, wz); ctx.lineTo(ax, az); }
    ctx.stroke(); ctx.setLineDash([]);
  }
  ctx.fillStyle = c.shadow; ctx.beginPath(); ctx.ellipse(sx, sy + 2, 10, 4, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = c.amber; ctx.shadowColor = c.amber; ctx.shadowBlur = 18;
  ctx.beginPath(); ctx.arc(sx, sy - 12, 6, 0, Math.PI * 2); ctx.fill(); ctx.shadowBlur = 0;
  ctx.strokeStyle = c.ink; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(sx, sy - 12, 10, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = c.ink; ctx.font = "8px ui-monospace, monospace"; ctx.fillText("AUDITOR", sx + 13, sy - 15);
  hits.push({ x: sx, y: sy - 12, w: 28, h: 30, persistent: "player", kind: "player" });
}

function drawPaths(c) {
  for (const [key, path] of Object.entries(current?.state?.npc_paths ?? {})) {
    const entity = entityByPersistent(key);
    if (!entity) continue;
    const color = factionOf(entity)?.[1].color ?? c.cyan;
    const start = project.to(entity.transform.position[0], entity.transform.position[2]);
    ctx.strokeStyle = color; ctx.globalAlpha = .25; ctx.lineWidth = 1.3; ctx.setLineDash([4, 5]);
    ctx.beginPath(); ctx.moveTo(...start);
    for (const [wx, wz] of path.path.slice(path.index ?? 0)) { ctx.lineTo(...project.to(wx, wz)); }
    ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
  }
}

function draw() {
  const c = palette();
  hits = [];
  drawBackground(c);
  drawPaths(c);
  const drawables = [];
  for (const entity of current?.state?.entities ?? []) {
    if (entity.kind === "prop") drawables.push({ depth: entity.transform.position[0] + entity.transform.position[2], draw: () => drawBox(entity, c) });
    if (entity.kind === "item") drawables.push({ depth: entity.transform.position[0] + entity.transform.position[2], draw: () => drawItem(entity, c) });
    if (entity.kind === "actor") drawables.push({ depth: entity.transform.position[0] + entity.transform.position[2], draw: () => drawActor(entity, c, drawables.length) });
  }
  drawables.sort((a, b) => a.depth - b.depth).forEach((d) => d.draw());
  drawPlayer(c);
  if (selected) {
    const entity = entityByPersistent(selected);
    if (entity) {
      const [sx, sy] = project.to(entity.transform.position[0], entity.transform.position[2]);
      ctx.strokeStyle = c.ink; ctx.lineWidth = 1; ctx.setLineDash([2, 3]);
      ctx.beginPath(); ctx.arc(sx, sy - 14, 18, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
    }
  }
  ctx.fillStyle = c.faint; ctx.font = "8px ui-monospace, monospace";
  ctx.fillText(`HELIX-9 · ${clockText(current?.state?.clock_minutes ?? 0)} · TICK ${current?.state?.tick ?? 0}`, 14, H - 18);
}

function drainEvents() {
  if (!world) return;
  for (const event of JSON.parse(world.poll_events())) {
    if (["energy_updated", "weather_changed", "npc_avoided", "npc_retry", "npc_stuck"].includes(event.kind)) continue;
    if (event.data?.text) toast(event.data.text);
    if (event.kind === "dialogue_started" || event.kind === "dialogue_node") {
      activeDialogue = {
        dialogue: event.data.dialogue,
        node: event.data.node,
        speaker: event.data.speaker,
        text: event.data.text,
        choices: event.data.choices ?? [],
        ended: Boolean(event.data.end),
      };
      dialogueClosed = false;
      renderDialogue();
    }
    if (event.kind === "dialogue_ended") { if (activeDialogue) activeDialogue.ended = true; renderDialogue(); }
    if (event.kind === "command_rejected") toast(event.data?.error ?? "指令被拒绝");
    if (event.kind === "zone_pressure") toast(`区域压力 ${event.data?.pressure ?? "?"}%${event.data?.resolved ? " · 已缓解" : ""}`);
    if (event.kind === "zone_event") toast(`区域事件：${event.data?.kind ?? "unknown"} · 压力 ${event.data?.pressure ?? "?"}%`);
    if (event.kind === "grid_link_event") toast(event.data?.offline ? `联络线故障：${event.data?.link}` : event.data?.repaired ? `联络线已抢修：${event.data?.link}` : `联络线恢复：${event.data?.link}`);
    if (event.kind === "resource_transferred") {
      lastFlow = { from: event.data?.from, to: event.data?.to, amount: Number(event.data?.amount ?? 0), at: Date.now() };
      const bump = event.data?.factions?.length ? ` · 派系 +${event.data.factions.length}` : "";
      toast(`资源调度：${event.data?.resource} ${Number(event.data?.delivered ?? 0).toFixed(1)}${event.data?.automatic ? "（自动）" : ""}${bump}`);
    }
    if (event.kind === "quest_completed") toast(`任务完成：${event.data?.quest ?? ""}`);
    logs.push(`${String(current?.state?.tick ?? 0).padStart(5, "0")}  ${event.kind}${event.data?.text ? ` · ${event.data.text}` : ""}`);
    logs = logs.slice(-14);
  }
  el.events.textContent = logs.length ? logs.join("\n") : "—";
}

function advance(ticks) {
  if (!world) return;
  try {
    for (let i = 0; i < ticks; i++) {
      world.tick(TICK_US);
      if (i % 8 === 0 || i === ticks - 1) { current = JSON.parse(world.state()); drainEvents(); checkEnd(); }
      if (ended) break;
    }
    current = JSON.parse(world.state());
    drainEvents();
    checkEnd();
  } catch (e) { error = String(e); toast(error); }
}

function dispatchResource(resource) {
  if (!world || !started) return;
  if (current?.state?.zone_id !== "zone.orbital" && current?.state?.zone_id !== "zone.orbital.lower") return;
  const from = current.state.zone_id;
  const to = from === "zone.orbital" ? "zone.orbital.lower" : "zone.orbital";
  const amount = resource === "power" ? 5 : 2;
  try {
    world.command(JSON.stringify({ op: "transfer_resource", from_zone: from, to_zone: to, resource, amount }));
    advance(1);
    toast(`${from === "zone.orbital" ? "上层" : "下层"} → ${from === "zone.orbital" ? "下层" : "上层"}：调度 ${amount}${resource === "power" ? " kWh" : " m³"}`);
  } catch (e) { toast(`调度失败：${e}`); }
}

function repairLink() {
  if (!world || !started) return;
  const zoneId = current?.state?.zone_id;
  const fault = Object.entries(current?.state?.grid_links ?? {}).find(([key, value]) => value.offline && key.split(">").includes(zoneId));
  if (!fault) { toast("当前没有可抢修的联络线"); return; }
  world.command(JSON.stringify({ op: "repair_grid_link", link: fault[0] }));
  advance(1);
  toast(`联络线已抢修：${fault[0]}`);
}

function readSave() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw);
    if (value?.version !== 1 || typeof value.state !== "string" || !value.cycle) return null;
    return value;
  } catch { return null; }
}
function saveGame(manual = false) {
  if (!world || !started) return false;
  const now = Date.now();
  if (!manual && now - lastSaveWall < 1200) return false;
  try {
    const saved = world.save_state();
    const payload = {
      version: 1,
      pack: pack.manifest.id,
      cycle,
      savedAt: now,
      tick: current?.state?.tick ?? 0,
      state: saved,
      outcome: current?.state?.flags?.["flag.orbital.resolved"] ? outcome()[0] : null,
    };
    localStorage.setItem(SAVE_KEY, JSON.stringify(payload));
    lastSaveTick = current?.state?.tick ?? 0;
    lastSaveWall = now;
    if (manual) toast(`周期 ${cycle} 已保存 · tick ${payload.tick}`);
    return true;
  } catch (e) {
    if (manual) toast(`保存失败：${e}`);
    return false;
  }
}
function detectSave() {
  const saved = readSave();
  saveAvailable = Boolean(saved);
  el.continueButton.hidden = !saveAvailable;
  el.start.textContent = saveAvailable ? "开始新周期" : "开始新周期";
  if (saved) el.cityNote.textContent = `检测到周期 ${saved.cycle} 存档（tick ${saved.tick}）。可以继续，或开始新周期。`;
}
function clearSave() {
  try { localStorage.removeItem(SAVE_KEY); } catch {}
  saveAvailable = false;
  el.continueButton.hidden = true;
}
function continueGame() {
  const saved = readSave();
  if (!saved) { toast("没有可继续的存档"); return; }
  try {
    world.load_state(saved.state);
    current = JSON.parse(world.state());
    cycle = saved.cycle;
    started = true;
    paused = false;
    ended = false;
    activeDialogue = null;
    dialogueClosed = false;
    lastSaveTick = current.state.tick;
    lastSaveWall = Date.now();
    el.startScreen.hidden = true;
    el.endScreen.hidden = true;
    el.dialogue.hidden = true;
    logs = [];
    world.command(JSON.stringify({ op: "emit", event: "orbital.resume" }));
    advance(1);
    current = JSON.parse(world.state());
    if (ended) el.endScreen.hidden = false;
    toast(`继续周期 ${cycle} · tick ${current.state.tick}`);
  } catch (e) {
    toast(`读档失败：${e}`);
    clearSave();
  }
}
function readLegacy() {
  try {
    const raw = localStorage.getItem(LEGACY_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

function saveNextPolicy(policy) {
  if (!POLICY_LABELS[policy]) return;
  try { localStorage.setItem(NEXT_POLICY_KEY, policy); } catch {}
}

function populateStartPolicies() {
  if (!el.startPolicySelect) return;
  el.startPolicySelect.innerHTML = Object.entries(POLICY_LABELS)
    .map(([id, label]) => `<option value="${id}">${label}</option>`)
    .join("");
  let saved = null;
  try { saved = localStorage.getItem(NEXT_POLICY_KEY); } catch {}
  const legacy = readLegacy();
  const fallback = legacy?.grade ? recommendedPolicy(legacy.policy, legacy.grade) : "balance";
  el.startPolicySelect.value = POLICY_LABELS[saved] ? saved : fallback;
}

function startNewGame() {
  try { localStorage.removeItem(SAVE_KEY); } catch {}
  world.reset();
  current = JSON.parse(world.state());
  const startPolicy = el.startPolicySelect?.value;
  const initialPolicy = POLICY_LABELS[startPolicy] ? startPolicy : "balance";
  world.command(JSON.stringify({ op: "set_initial_policy", policy: initialPolicy }));
  saveNextPolicy(initialPolicy);
  advance(1);
  current = JSON.parse(world.state());
  cycle = 1;
  started = true;
  paused = false;
  ended = false;
  selected = null;
  activeDialogue = null;
  dialogueClosed = false;
  logs = [];
  lastSaveTick = -1;
  lastSaveWall = 0;
  el.startScreen.hidden = true;
  el.endScreen.hidden = true;
  el.dialogue.hidden = true;
  el.events.textContent = "—";
  el.cityNote.textContent = "长夜不是天灾，是分配问题。";
  toast("审计开始。先听三个人说话。");
  saveGame(true);
}
function nextCycle() {
  if (!current) return;
  const prior = current.state.social;
  const trust = Object.fromEntries(Object.entries(prior?.factions ?? {}).map(([id, f]) => [id, f.trust]));
  const previousGrids = current.state.zone_grids ?? {};
  const previousPressure = current.state.zone_pressure ?? {};
  const crisis = Boolean(current.state.flags["flag.orbital.crisis"]);
  const previousPolicy = current.state.systems?.policy ?? "balance";
  const grade = endingGrade();
  const selectedPolicy = el.nextPolicySelect?.value;
  const nextPolicy = POLICY_LABELS[selectedPolicy] ? selectedPolicy : recommendedPolicy(previousPolicy, grade.grade);
  saveNextPolicy(nextPolicy);
  const factionBonus = grade.grade === "典范" ? 2 : grade.grade === "稳定" ? 1 : grade.grade === "失衡" ? -2 : 0;
  const [title] = outcome();
  const legacyGrade = endingGrade();
  try {
    localStorage.setItem(LEGACY_KEY, JSON.stringify({ cycle, outcome: title, grade: legacyGrade.grade, score: endingScore(), trust, grids: previousGrids, pressure: previousPressure, at: Date.now() }));
  } catch {}
  cycle += 1;
  world.reset();
  current = JSON.parse(world.state());
  ended = false;
  started = true;
  paused = false;
  selected = null;
  activeDialogue = null;
  dialogueClosed = false;
  logs = [];
  world.command(JSON.stringify({ op: "set_initial_policy", policy: nextPolicy }));
  for (const [faction, value] of Object.entries(trust)) {
    const carried = Math.max(-100, Math.min(100, Number(value) + factionBonus));
    if (carried) world.command(JSON.stringify({ op: "adjust_faction_trust", faction, delta: carried }));
  }
  advance(1);
  const avgPressure = Object.values(previousPressure).reduce((sum, value) => sum + Number(value), 0) / Math.max(1, Object.values(previousPressure).length);
  const factor = crisis ? 0.5 : avgPressure >= 50 ? 0.65 : 0.75;
  for (const [zoneId, grid] of Object.entries(previousGrids)) {
    world.command(JSON.stringify({
      op: "set_zone_resources",
      zone: zoneId,
      battery_kwh: Number(grid.battery_kwh ?? 0) * factor,
      water_m3: Number(grid.water_m3 ?? 0) * factor,
    }));
  }
  advance(1);
  lastSaveTick = current.state.tick;
  lastSaveWall = 0;
  el.endScreen.hidden = true;
  el.startScreen.hidden = true;
  el.dialogue.hidden = true;
  el.cityNote.textContent = `上一周期：${title}。初始政策 ${nextPolicy}，派系 trust ${factionBonus >= 0 ? "+" : ""}${factionBonus}，局部资源 ×${factor.toFixed(2)}。`;
  toast(`周期 ${cycle} 开始 · 上一周期：${title}`);
  saveGame(true);
}

function checkEnd() {
  if (!current || ended) return;
  if (current.state.flags?.["flag.orbital.resolved"]) return showEnd("resolved");
  if ((current.state.clock_minutes ?? 0) >= CYCLE_END) return showEnd("timeout");
}

function civicScore() {
  const m = current?.state?.metrics ?? {};
  return Number(m["dispatch.transfers"] ?? 0) * 2 + Number(m["repair.links"] ?? 0) * 3;
}
function policyWeight(policy) {
  const m = current?.state?.metrics ?? {};
  const power = Number(m["dispatch.power"] ?? 0);
  const water = Number(m["dispatch.water"] ?? 0);
  const manual = Number(m["dispatch.manual"] ?? 0);
  const repairs = Number(m["repair.links"] ?? 0);
  const config = pack?.world?.ending?.policy_weights?.[policy];
  if (config) {
    return power * Number(config.power ?? 0) + water * Number(config.water ?? 0)
      + manual * Number(config.manual ?? 0) + repairs * Number(config.repair ?? 0);
  }
  return {
    commons: power * 2 + water * 2 + repairs * 2,
    irrigate: water * 3 + repairs,
    compute: power * 2,
    profit: manual * 2,
    balance: power + water,
  }[policy] ?? 0;
}

function endingScore() {
  const core = current?.state?.ending;
  if (core && Number.isFinite(Number(core.score_milli))) return Number(core.score_milli) / 1000;
  const m = current?.state?.metrics ?? {};
  const policy = current?.state?.systems?.policy ?? "balance";
  const social = current?.state?.social;
  const trusts = Object.values(social?.factions ?? {}).map((f) => Number(f.trust ?? 0));
  const avgTrust = trusts.length ? trusts.reduce((sum, value) => sum + value, 0) / trusts.length : 0;
  const pressures = Object.values(current?.state?.zone_pressure ?? {}).map(Number);
  const avgPressure = pressures.length ? pressures.reduce((sum, value) => sum + value, 0) / pressures.length : 0;
  const crisis = current?.state?.flags?.["flag.orbital.crisis"] ? 1 : 0;
  return policyWeight(policy) * 2 + civicScore() * 2 + avgTrust * 0.5 - avgPressure * 0.2 - crisis * 10;
}

function endingGrade() {
  const core = current?.state?.ending?.grade;
  const grade = core ?? (endingScore() >= 20 ? "典范" : endingScore() >= 6 ? "稳定" : endingScore() >= -5 ? "维持" : "失衡");
  const suffix = grade === "典范" ? " · 互助典范" : grade === "稳定" ? " · 互助环带" : grade === "失衡" ? " · 失衡" : "";
  const note = grade === "典范" ? "城市把跨区互助写进了下一周期预算。"
    : grade === "稳定" ? "城市在压力中保持了基本共识。"
    : grade === "维持" ? "城市勉强维持；下一周期仍有账要补。"
    : "城市账本失衡；下一周期会更冷、更慢。";
  return { grade, suffix, note };
}

function outcome() {
  const f = current?.state?.flags ?? {};
  const { suffix, note } = endingGrade();
  if (f["flag.orbital.outcome.commons"]) return [`公共公约${suffix}`, `居民优先，账本公开。食堂的灯亮到很晚；机务环保留了维修预算，但不再拥有配给权。${note}`];
  if (f["flag.orbital.outcome.irrigate"]) return [`绿洲协议${suffix}`, `水培层优先获得水与电。城市在下一个周期会有食物，但公共环要接受更严格的配给。${note}`];
  if (f["flag.orbital.outcome.compute"]) return [`冷光秩序${suffix}`, `AI 与机务环接管调度。效率最高，走廊里却少了人声。${note}`];
  if (f["flag.orbital.outcome.profit"]) return [`夜班市场${suffix}`, `配给被交给价格。城市没有停摆，但有些人开始用别的东西支付。${note}`];
  return [`环带共识${suffix}`, `折中方案。没有派系完全满意，但灯、水和人都还在。${note}`];
}

function recommendedPolicy(previousPolicy, grade) {
  if (grade === "失衡") return "profit";
  if (grade === "维持") return "balance";
  return previousPolicy || "balance";
}

function populateNextPolicies(grade) {
  if (!el.nextPolicySelect) return;
  const previous = current?.state?.systems?.policy ?? "balance";
  el.nextPolicySelect.innerHTML = Object.entries(POLICY_LABELS)
    .map(([id, label]) => `<option value="${id}">${label}</option>`)
    .join("");
  el.nextPolicySelect.value = recommendedPolicy(previous, grade);
  saveNextPolicy(el.nextPolicySelect.value);
}

function showEnd(kind) {
  if (ended) return;
  ended = true;
  paused = true;
  el.endScreen.hidden = false;
  let title, copy;
  if (kind === "timeout") {
    title = "长夜未尽";
    copy = "24:00。电力与水循环仍未完全恢复。环带进入低功耗休眠，审计报告只能写明：未完成。";
  } else {
    [title, copy] = outcome();
  }
  el.endTitle.textContent = title;
  const metrics = current?.state?.metrics ?? {};
  const weight = policyWeight(current?.state?.systems?.policy);
  const grade = endingGrade();
  const civicNote = ` 结局评分 ${endingScore().toFixed(1)} · ${grade.grade}${metrics["dispatch.transfers"] || metrics["repair.links"] ? `；跨区调度 ${metrics["dispatch.transfers"] ?? 0} 次，抢修 ${metrics["repair.links"] ?? 0} 次` : ""}；政策互助权重 ${weight}。`;
  el.endCopy.textContent = copy + civicNote + (current?.state?.flags?.["flag.orbital.crisis"] ? " 连锁故障让城市进入降级运行；下一周期将更冷、更慢。" : "");
  populateNextPolicies(endingGrade().grade);
  const social = current?.state?.social;
  el.endFactions.innerHTML = social ? Object.entries(social.factions).map(([id, f]) => `<span>${translate(f.name)} <b>${f.trust}</b></span>`).join("") + `<span>声望 <b>${social.reputation?.player ?? 0}</b></span>` : "";
  el.pause.textContent = "继续";
  saveGame(true);
}

function renderDialogue() {
  if (!activeDialogue || dialogueClosed) { el.dialogue.hidden = true; return; }
  el.dialogue.hidden = false;
  el.dialogueSpeaker.textContent = nameOf(activeDialogue.speaker);
  el.dialogueText.textContent = translate(activeDialogue.text);
  el.dialogueChoices.innerHTML = "";
  if (activeDialogue.choices.length) {
    activeDialogue.choices.forEach((choice, i) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = translate(choice.text);
      button.addEventListener("click", () => chooseDialogue(i));
      el.dialogueChoices.appendChild(button);
    });
  } else {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "结束对话";
    button.addEventListener("click", () => { dialogueClosed = true; renderDialogue(); });
    el.dialogueChoices.appendChild(button);
  }
}

function chooseDialogue(index) {
  if (!world || !activeDialogue) return;
  world.choose_dialogue(activeDialogue.dialogue, activeDialogue.node, index);
  advance(2);
}

function renderFactions() {
  const social = current?.state?.social;
  if (!social) return;
  el.factions.innerHTML = Object.entries(social.factions).map(([id, f]) => {
    const width = Math.round((f.trust + 100) / 2);
    const status = f.trust >= 10 ? "盟友" : f.trust <= -10 ? "敌对" : "未表态";
    return `<div class="faction-row"><div class="faction-head"><span>${translate(f.name)}</span><b>${f.trust}</b></div><div class="faction-bar"><i style="width:${width}%;background:${f.color}"></i></div><div class="faction-meta">${status} · ${f.members.length} member</div></div>`;
  }).join("");
  el.reputation.textContent = String(social.reputation?.player ?? 0);
}

function renderSideQuests() {
  if (!current || !pack) return;
  const mainId = "quest.orbital.long_night";
  const rows = Object.entries(pack.quests ?? {}).filter(([id]) => id !== mainId).map(([id, def]) => {
    const state = current.state.quests?.[id];
    const titleKey = String(def.title ?? "").replace(/^loc:/, "");
    const title = current.loc?.[titleKey] ?? def.title ?? id;
    const done = state?.completed;
    const objectives = def.objectives.map((obj) => {
      const key = obj.kind === "talk" ? `talk:${obj.target}` : obj.kind === "acquire" ? `acquire:${obj.item}` : `flag:${obj.flag}`;
      const label = obj.kind === "talk" ? `与${nameOf(obj.target)}交谈` : obj.kind === "acquire" ? `取得${nameOf(obj.item)}` : obj.flag.replace("flag.orbital.", "");
      return `<span>${done ? "✓" : "○"} ${label}</span>`;
    }).join("");
    return `<div class="side-q ${done ? "done" : ""}"><b>${title}</b>${objectives}</div>`;
  });
  el.sideQuests.innerHTML = rows.length ? rows.join("") : "—";
}
function renderFaults() {
  const flags = current?.state?.flags ?? {};
  const items = [
    ["冷却回路", "flag.orbital.fault.coolant", "flag.orbital.fault.coolant_fixed"],
    ["信号继电", "flag.orbital.fault.relay", "flag.orbital.fault.relay_fixed"],
  ];
  const rows = items.map(([label, active, fixed]) => {
    const isActive = Boolean(flags[active]);
    const isFixed = Boolean(flags[fixed]);
    return `<div class="fault ${isActive ? "active" : isFixed ? "fixed" : ""}"><span>${label}</span><b>${isActive ? "故障" : isFixed ? "已修复" : "待命"}</b></div>`;
  });
  if (flags["flag.orbital.conflict"] || flags["flag.orbital.conflict_resolved"]) {
    rows.push(`<div class="fault ${flags["flag.orbital.conflict_resolved"] ? "fixed" : "active"}"><span>议事环班次</span><b>${flags["flag.orbital.conflict_resolved"] ? "已调解" : "冲突"}</b></div>`);
  }
  if (flags["flag.orbital.assembly"]) {
    rows.push(`<div class="fault ${flags["flag.orbital.assembly_convened"] ? "fixed" : "active"}"><span>派系大会</span><b>${flags["flag.orbital.assembly_convened"] ? "已召开" : "待议事"}</b></div>`);
  }
  const pressure = current?.state?.zone_pressure?.[current.state.zone_id] ?? 0;
  rows.push(`<div class="fault ${pressure >= 50 ? "active" : pressure > 0 ? "crisis" : "fixed"}"><span>区域压力</span><b>${pressure}%</b></div>`);
  const condition = current?.state?.zone_conditions?.[current.state.zone_id];
  if (condition) {
    rows.push(`<div class="fault ${condition.facilities_offline ? "active" : "crisis"}"><span>区域状态</span><b>${condition.event} · ${condition.behavior}${condition.facilities_offline ? " · 设施离线" : ""}</b></div>`);
  }
  if (flags["flag.orbital.crisis"]) rows.push(`<div class="fault crisis"><span>连锁故障</span><b>降级运行</b></div>`);
  el.faults.innerHTML = rows.join("");
}

function renderQuest() {
  if (!current || !pack) return;
  const def = pack.quests?.["quest.orbital.long_night"];
  const state = current.state.quests?.["quest.orbital.long_night"];
  if (!def) return;
  const titleKey = String(def.title ?? "").replace(/^loc:/, "");
  el.questTitle.textContent = current.loc?.[titleKey] ?? def.title ?? "长夜协议";
  el.questState.textContent = state?.completed ? "已完成" : state?.active ? "进行中" : "未开始";
  const labels = {
    "talk:lab.orbital.mara": "与玛拉交谈",
    "talk:lab.orbital.ivo": "与伊沃交谈",
    "talk:lab.orbital.sana": "与萨娜交谈",
    "flag:flag.orbital.power": "恢复电力控制台",
    "flag:flag.orbital.water": "恢复水循环台",
    "flag:flag.orbital.resolved": "签署公民指令",
  };
  el.objectives.innerHTML = def.objectives.map((obj) => {
    const key = obj.kind === "talk" ? `talk:${obj.target}` : obj.kind === "acquire" ? `acquire:${obj.item}` : `flag:${obj.flag}`;
    const done = (state?.progress?.[key] ?? 0) >= 1;
    return `<div class="objective ${done ? "done" : ""}"><i></i><span>${labels[key] ?? key}</span></div>`;
  }).join("");
}

function heardAll() {
  const progress = current?.state?.quests?.["quest.orbital.long_night"]?.progress ?? {};
  return ["lab.orbital.mara", "lab.orbital.ivo", "lab.orbital.sana"].every((id) => (progress[`talk:${id}`] ?? 0) >= 1);
}
function directiveReady() {
  return Boolean(current?.state?.flags?.["flag.orbital.power"] && current?.state?.flags?.["flag.orbital.water"] && heardAll());
}

function renderSystems() {
  const s = current?.state?.systems;
  const def = pack?.world?.systems;
  if (!s || !def) return;
  const batteryPct = s.battery_kwh / Math.max(1, def.battery_kwh) * 100;
  const waterPct = s.water_m3 / Math.max(1, def.water_m3) * 100;
  const ai = def.ai_count * 1.8 + (s.policy === "compute" ? def.ai_count * 0.8 : 0);
  const net = s.solar_kw + s.wind_kw - s.load_kw;
  el.batteryPct.textContent = `${batteryPct.toFixed(0)}%`;
  el.waterPct.textContent = `${waterPct.toFixed(0)}%`;
  el.batteryBar.style.width = `${Math.max(0, Math.min(100, batteryPct))}%`;
  el.waterBar.style.width = `${Math.max(0, Math.min(100, waterPct))}%`;
  el.batteryValue.textContent = `${s.battery_kwh.toFixed(1)} / ${def.battery_kwh} kWh`;
  el.waterValue.textContent = `${s.water_m3.toFixed(1)} / ${def.water_m3} m³`;
  el.load.textContent = `${s.load_kw.toFixed(0)} kW`;
  el.net.textContent = `${net >= 0 ? "+" : ""}${net.toFixed(0)} kW`;
  el.net.style.color = net < 0 ? "var(--danger)" : "var(--green)";
  el.ai.textContent = `${ai.toFixed(1)} kW`;
  el.policyLabel.textContent = s.policy;
  const grid = current?.state?.zone_grids?.[current.state.zone_id];
  if (grid) {
    const zBattery = grid.battery_kwh / Math.max(1, grid.battery_capacity_kwh) * 100;
    const zWater = grid.water_m3 / Math.max(1, grid.water_capacity_m3) * 100;
    el.zoneGridZone.textContent = "LOCAL";
    el.zoneGridBattery.textContent = `${zBattery.toFixed(0)}%`;
    el.zoneGridWater.textContent = `${zWater.toFixed(0)}%`;
    el.zoneGridLoad.textContent = `${grid.load_kw.toFixed(0)} kW`;
    const to = current.state.zone_id === "zone.orbital" ? "zone.orbital.lower" : "zone.orbital";
    const used = Number(current.state.dispatch_usage?.[`${current.state.zone_id}>${to}:power`] ?? 0);
    const direct = current.state.grid_links?.[`${current.state.zone_id}>${to}`];
    const reverse = current.state.grid_links?.[`${to}>${current.state.zone_id}`];
    const link = direct ?? reverse;
    if (link?.offline) el.zoneGridLine.textContent = "OFFLINE";
    else el.zoneGridLine.textContent = `${Math.max(0, 10 - used).toFixed(1)} kWh${link && link.capacity_factor < 1 ? " · 降级" : ""}`;
    const fault = Object.entries(current.state.grid_links ?? {}).find(([key, value]) => value.offline && key.split(">").includes(current.state.zone_id));
    el.repairLink.hidden = !fault;
  } else {
    el.zoneGridZone.textContent = "—";
    el.zoneGridBattery.textContent = "—";
    el.zoneGridWater.textContent = "—";
    el.zoneGridLoad.textContent = "—";
    el.zoneGridLine.textContent = "—";
  }
  const ready = directiveReady();
  el.directiveLock.textContent = ready ? "可签署" : !heardAll() ? "需与三方交谈" : "需恢复电力/水";
  el.directiveLock.style.color = ready ? "var(--green)" : "var(--danger)";
  el.policies.querySelectorAll("button").forEach((button) => {
    button.disabled = !ready || ended;
    button.classList.toggle("active", button.dataset.policy === s.policy);
  });
}

function renderNetwork() {
  if (!el.network || !current) return;
  const zones = Object.entries(pack?.zones ?? {}).filter(([, zone]) => zone.local_grid);
  const active = current.state.zone_id;
  const state = current.state;
  el.network.innerHTML = zones.map(([id, zone], index) => {
    const grid = state.zone_grids?.[id];
    const battery = grid ? Math.round(grid.battery_kwh / Math.max(1, grid.battery_capacity_kwh) * 100) : 0;
    const water = grid ? Math.round(grid.water_m3 / Math.max(1, grid.water_capacity_m3) * 100) : 0;
    const pressure = state.zone_pressure?.[id] ?? 0;
    const isActive = id === active;
    const node = `<div class="network-node ${isActive ? "active" : ""}">
      <div class="network-head"><span>${translate(zone.name)}</span><b>${isActive ? "ACTIVE" : "REMOTE"}</b></div>
      <div class="network-bars"><i style="width:${battery}%;background:var(--green)"></i><i style="width:${water}%;background:var(--cyan)"></i></div>
      <div class="network-meta"><span>BAT ${battery}%</span><span>WATER ${water}%</span><span>PRESSURE ${pressure}%</span></div>
    </div>`;
    if (index === zones.length - 1) return node;
    const nextId = zones[index + 1][0];
    const link = state.grid_links?.[`${id}>${nextId}`] ?? state.grid_links?.[`${nextId}>${id}`];
    const recent = lastFlow && Date.now() - lastFlow.at < 5000
      && ((lastFlow.from === id && lastFlow.to === nextId) || (lastFlow.from === nextId && lastFlow.to === id));
    const reverse = recent && lastFlow.from === nextId;
    const usedDirect = Number(state.dispatch_usage?.[`${id}>${nextId}:power`] ?? 0);
    const usedReverse = Number(state.dispatch_usage?.[`${nextId}>${id}:power`] ?? 0);
    const measured = state.grid_flows?.[`${id}>${nextId}`] ?? state.grid_flows?.[`${nextId}>${id}`];
    const flowKw = link?.offline ? 0 : Math.max(Number(measured?.power_kw ?? 0), (usedDirect + usedReverse) * 6, recent ? lastFlow.amount * 6 : 0);
    const flowing = flowKw > 0;
    const congested = Boolean(measured?.congested);
    const duration = Math.max(0.35, 1.8 / Math.max(1, flowKw / 5)).toFixed(2);
    return node + `<div class="network-link ${link?.offline ? "offline" : ""} ${flowing ? "flowing" : ""} ${congested ? "congested" : ""}">
      <span>${link?.offline ? "LINE OFFLINE" : flowing ? `GRID LINK · ${flowKw.toFixed(0)} kW${congested ? " · CONGESTED" : ""}` : "GRID LINK"}</span>
      <span class="network-flow ${reverse ? "reverse" : ""}" style="--flow-duration:${duration}s"><i></i><i></i><i></i></span>
    </div>`;
  }).join("");
}

function renderTarget() {
  const entity = targetEntity();
  if (!entity) {
    el.targetName.textContent = "未选择";
    el.targetMeta.textContent = "点击一位人物或一座设施";
    [el.actTalk, el.actInspect, el.actPickup, el.actSupport, el.actInsult].forEach((b) => { b.hidden = true; });
    return;
  }
  const dist = distanceTo(entity);
  el.targetName.textContent = nameOf(entity.content_id);
  const faction = factionOf(entity);
  el.targetMeta.textContent = `${entity.kind} · ${faction ? translate(faction[1].name) : "设施"} · ${Number.isFinite(dist) ? `${dist.toFixed(1)}m / 6m` : ""}`;
  el.actTalk.hidden = entity.kind !== "actor";
  el.actInspect.hidden = entity.kind !== "prop";
  el.actPickup.hidden = entity.kind !== "item";
  el.actSupport.hidden = entity.kind !== "actor";
  el.actInsult.hidden = entity.kind !== "actor";
}

function updateHud() {
  if (!current) return;
  const s = current.state;
  const nextZone = pack?.zones?.[s.zone_id];
  if (nextZone && nextZone !== zone) {
    zone = nextZone;
    selected = null;
    resize();
  }
  el.clock.textContent = clockText(s.clock_minutes);
  el.cycle.textContent = `CYCLE ${String(cycle).padStart(2, "0")}`;
  el.phase.textContent = s.flags?.["flag.orbital.resolved"] ? "指令已签署" : s.clock_minutes >= CYCLE_END ? "周期结束" : started ? "长夜进行中" : "等待审计员";
  const p = player();
  const sector = p ? sectorAt(p.transform.position[0], p.transform.position[2]) : null;
  el.sector.textContent = sector?.name ?? "HELIX-9";
  el.pause.textContent = paused ? "继续" : "暂停";
  renderQuest(); renderSideQuests(); renderFaults(); renderFactions(); renderSystems(); renderNetwork(); renderTarget();
  el.hint.textContent = activeDialogue && !dialogueClosed ? "选择对话选项，或按 Esc 关闭" : "WASD 移动 · 点击设施/人物 · Space 暂停";
}

function syncMove() {
  if (!world) return;
  let x = 0, z = 0;
  if (keys.has("w") || keys.has("arrowup")) z -= 1;
  if (keys.has("s") || keys.has("arrowdown")) z += 1;
  if (keys.has("a") || keys.has("arrowleft")) x -= 1;
  if (keys.has("d") || keys.has("arrowright")) x += 1;
  if (x && z) { x *= .7071; z *= .7071; }
  if (x !== lastMove[0] || z !== lastMove[1]) { world.set_move(x, z); lastMove = [x, z]; }
}
function tickWorld() {
  if (!world || paused || ended) return;
  advance(speed);
  acc = 0;
}
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(now - last, 100); last = now;
  if (started && !paused && !ended && world) {
    acc += dt;
    let guard = 0;
    while (acc >= TICK_US / 1000 && guard < 6) { advance(speed); acc -= TICK_US / 1000; guard++; }
    if (guard >= 6) acc = 0;
  }
  if (started && !ended && current && current.state.tick - lastSaveTick >= 600) saveGame(false);
  draw(); updateHud();
}

function selectAt(sx, sy) {
  let best = null;
  let bestDist = 32;
  for (const hit of hits) {
    const dx = sx - hit.x, dy = sy - hit.y;
    const dist = Math.hypot(dx, dy);
    if (dist < bestDist) { best = hit; bestDist = dist; }
  }
  if (!best) return false;
  selected = best.persistent;
  renderTarget();
  return true;
}

function act(kind) {
  const entity = targetEntity();
  if (!entity || !world || ended) return;
  error = "";
  if (kind === "talk") world.talk("player", entity.content_id);
  else if (kind === "inspect") world.interact("player", entity.content_id);
  else if (kind === "pickup") world.pickup("player", entity.content_id);
  else if (kind === "support") world.social_action("player", entity.content_id, "support");
  else if (kind === "insult") world.social_action("player", entity.content_id, "insult");
  advance(2);
  if (current) renderTarget();
}

function setPolicy(policy) {
  if (!current || ended) return;
  const ready = directiveReady();
  if (!ready) { toast(!heardAll() ? "先听玛拉、伊沃和萨娜说完。" : "先恢复电力与水循环，才能签署公民指令。"); return; }
  world.set_system_policy(policy);
  advance(4);
  toast(`公民指令：${policy}`);
}

function startGame() {
  startNewGame();
  last = performance.now();
  acc = 0;
}
function resetGame() {
  startNewGame();
}
function bind() {
  window.addEventListener("resize", resize);
  window.addEventListener("keydown", (event) => {
    const k = event.key.toLowerCase();
    if (["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(k)) event.preventDefault();
    if (k === " ") { if (started && !ended) { paused = !paused; el.pause.textContent = paused ? "继续" : "暂停"; } return; }
    if (k === "r") { resetGame(); return; }
    if (k === "escape" && activeDialogue) { dialogueClosed = true; renderDialogue(); return; }
    if (k === "enter" && !started && !el.startScreen.hidden) { startGame(); return; }
    if (k === "enter" && ended && !el.endScreen.hidden) { nextCycle(); return; }
    if (["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(k)) { keys.add(k); syncMove(); }
  });
  window.addEventListener("keyup", (event) => { keys.delete(event.key.toLowerCase()); syncMove(); });
  window.addEventListener("blur", () => { keys.clear(); syncMove(); });
  canvas.addEventListener("click", (event) => {
    if (!world) return;
    const rect = canvas.getBoundingClientRect();
    const sx = (event.clientX - rect.left) * W / rect.width;
    const sy = (event.clientY - rect.top) * H / rect.height;
    if (selectAt(sx, sy)) return;
    const midX = project.midX, midZ = project.midZ;
    const a = (sx - CX) / S, b = (sy - CY) / (S * 0.5);
    const x = midX + (a + b) / 2, z = midZ + (b - a) / 2;
    const bnd = zone?.bounds;
    if (bnd && x >= bnd.min[0] && x <= bnd.max[0] && z >= bnd.min[2] && z <= bnd.max[2]) {
      world.move_to(x, z); advance(1);
    }
  });
  el.actTalk.addEventListener("click", () => act("talk"));
  el.actInspect.addEventListener("click", () => act("inspect"));
  el.actPickup.addEventListener("click", () => act("pickup"));
  el.actSupport.addEventListener("click", () => act("support"));
  el.actInsult.addEventListener("click", () => act("insult"));
  el.policies.querySelectorAll("button").forEach((button) => button.addEventListener("click", () => setPolicy(button.dataset.policy)));
  el.pause.addEventListener("click", () => { if (started && !ended) { paused = !paused; el.pause.textContent = paused ? "继续" : "暂停"; } });
  el.speed.addEventListener("click", () => { speed = speed === 1 ? 60 : speed === 60 ? 300 : 1; el.speed.textContent = `×${speed}`; });
  el.start.addEventListener("click", startGame);
  el.continueButton.addEventListener("click", continueGame);
  el.nextCycle.addEventListener("click", nextCycle);
  el.save.addEventListener("click", () => saveGame(true));
  el.dispatchPower.addEventListener("click", () => dispatchResource("power"));
  el.dispatchWater.addEventListener("click", () => dispatchResource("water"));
  el.repairLink.addEventListener("click", repairLink);
  el.nextPolicySelect.addEventListener("change", () => saveNextPolicy(el.nextPolicySelect.value));
  el.startPolicySelect.addEventListener("change", () => saveNextPolicy(el.startPolicySelect.value));
  el.again.addEventListener("click", resetGame);
  el.review.addEventListener("click", () => { el.endScreen.hidden = true; paused = true; });
  document.querySelectorAll("[data-theme-choice]").forEach((b) => b.addEventListener("click", () => draw()));
}

async function boot() {
  try {
    const response = await fetch("./pack.data");
    if (!response.ok) throw new Error(`pack HTTP ${response.status}`);
    const text = await response.text();
    pack = JSON.parse(text);
    zone = pack.zones[pack.manifest.entry.start_zone];
    await init();
    world = new PreviewWorld(text);
    current = JSON.parse(world.state());
    detectSave();
    populateStartPolicies();
    resize();
    bind();
    draw(); updateHud();
    if (new URLSearchParams(location.search).has("test")) {
      window.__ORBITAL_TEST__ = {
        state: () => current?.state,
        cycle: () => cycle,
        advance: (ticks = 1) => { advance(ticks); return current; },
        command: (command) => { world.command(JSON.stringify(command)); advance(1); return current; },
        finish: (policy = "commons") => {
          world.command(JSON.stringify({ op: "set_flag", flag: `flag.orbital.outcome.${policy}`, value: true }));
          advance(2);
          showEnd("resolved");
          return current;
        },
        save: () => saveGame(true),
      };
    }
    window.__ORBITAL_READY__ = true;
    requestAnimationFrame(frame);
  } catch (e) {
    error = String(e);
    el.startScreen.innerHTML = `<p class="eyebrow">BOOT FAILURE</p><h2>环带没有响应。</h2><p class="screen-copy">${escapeHtml(error)}</p>`;
    console.error(e);
  }
}
function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
}
boot();
