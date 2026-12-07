import init, { PreviewWorld } from "../../web/pkg/world_wasm.js";

const TICK_US = 16666;
const MAX_DAYS = 12;
const WORKFORCE = 6;
const SAVE_KEY = "brass-hollow.save.v1";
const canvas = document.getElementById("scene");
const stage = canvas.parentElement;
const ctx = canvas.getContext("2d");

const el = {
  day: document.getElementById("day-label"), weather: document.getElementById("weather-label"),
  zone: document.getElementById("zone-name"), shift: document.getElementById("shift-state"),
  stocks: document.getElementById("stocks"), town: document.getElementById("town"),
  factions: document.getElementById("factions"), quests: document.getElementById("quests"),
  targetName: document.getElementById("target-name"), targetMeta: document.getElementById("target-meta"),
  targetBody: document.getElementById("target-body"), policies: document.getElementById("policies"),
  run: document.getElementById("run-day"), workforce: document.getElementById("workforce"),
  events: document.getElementById("events"), crew: document.getElementById("crew"),
  save: document.getElementById("save"), reset: document.getElementById("reset"),
  startScreen: document.getElementById("start-screen"), continueButton: document.getElementById("continue"),
  start: document.getElementById("start"), eventScreen: document.getElementById("event-screen"),
  eventKicker: document.getElementById("event-kicker"), eventTitle: document.getElementById("event-title"),
  eventCopy: document.getElementById("event-copy"), eventActions: document.getElementById("event-actions"),
  endScreen: document.getElementById("end-screen"), endTitle: document.getElementById("end-title"),
  endCopy: document.getElementById("end-copy"), endStats: document.getElementById("end-stats"),
  again: document.getElementById("again"), review: document.getElementById("review"),
  dialogue: document.getElementById("dialogue"), speaker: document.getElementById("speaker"),
  line: document.getElementById("line"), choices: document.getElementById("choices"),
  toast: document.getElementById("toast"),
};

const STOCKS = [
  ["coal", "煤"], ["iron", "铁"], ["grain", "谷物"], ["flour", "面粉"],
  ["goods", "货箱"], ["tools", "工具"], ["parts", "零件"], ["medicine", "药品"],
  ["scrip", "票据"], ["water", "水"], ["steam", "蒸汽"], ["care", "照护"],
  ["wear", "磨损"],
];
const FACILITIES = [
  { id: "mine", prop: "lab.brass.mine", name: "北坑煤矿", color: "#d9a441", max: 4, desc: "把煤从地下挖出来。没有煤，山谷只是一座冷掉的铁盒子。", recipe: "每名工人 +3 煤", policy: "industry" },
  { id: "foundry", prop: "lab.brass.foundry", name: "铸铁厂", color: "#c96b4a", max: 4, desc: "煤与铁变成货箱。公司的账本只看这里，工坊看的是别处。", recipe: "每名工人 -2 煤 -1 铁 +2 货箱", policy: "industry" },
  { id: "farm", prop: "lab.brass.farm", name: "雾田", color: "#8fb66d", max: 4, desc: "山谷的雾能养活作物，也能毁掉收成。天气不是背景。", recipe: "每名工人 +3 谷物（受天气影响）", policy: "food" },
  { id: "mill", prop: "lab.brass.mill", name: "磨坊", color: "#b4a46b", max: 4, desc: "谷物磨成面粉。没有面粉，食堂只能烧水。", recipe: "每名工人 -2 谷物 +3 面粉", policy: "food" },
  { id: "boiler", prop: "lab.brass.boiler", name: "锅炉房", color: "#63d3c0", max: 4, desc: "蒸汽是山谷的第二条命。锅炉吃煤、喝水，也会磨损。", recipe: "每名工人 -2 煤 -1 水 +3 蒸汽，磨损 +1", policy: "utility" },
  { id: "workshop", prop: "lab.brass.workshop", name: "维修工坊", color: "#a8c4c0", max: 3, desc: "维修不是附属工作。它决定锅炉能撑到第几天。", recipe: "每名工人 -1 零件 +2 工具，磨损 -2", policy: "repair" },
  { id: "depot", prop: "lab.brass.depot", name: "铁道货场", color: "#c6a7ff", max: 4, desc: "货箱换成票据，票据再换煤、药和零件。铁路从不做慈善。", recipe: "每名工人 -2 货箱 +6 票据", policy: "trade" },
  { id: "hall", prop: "lab.brass.hall", name: "议事厅", color: "#e58b68", max: 3, desc: "照护、配给和争吵都在这里发生。它不是装饰，是基础设施。", recipe: "每名工人 +2 照护", policy: "care" },
];
const FACILITY_BY_ID = Object.fromEntries(FACILITIES.map((f) => [f.id, f]));
const TOWER_PROPS = [
  { id: "company_office", prop: "lab.brass.company_office", name: "公司合同室", color: "#d8a24a", desc: "合同不是纸，是一段未来的劳动。签下去，山谷会多三十票据，少八箱货。", recipe: "8 货箱 → 30 票据 + 公司信任" },
  { id: "return_lift", prop: "lab.brass.return_lift", name: "回程升降梯", color: "#c6a7ff", desc: "回到黄铜谷。公司塔的空气太干净，反而让人不安。", recipe: "返回山谷" },
];
const WORKER_DEFS = [
  { id: "ada", name: "Ada", role: "矿工", specialty: 1 },
  { id: "bo", name: "Bo", role: "铸铁工", specialty: 2 },
  { id: "cy", name: "Cy", role: "农工", specialty: 3 },
  { id: "dara", name: "Dara", role: "磨坊工", specialty: 4 },
  { id: "eli", name: "Eli", role: "锅炉工", specialty: 5 },
  { id: "fen", name: "Fen", role: "机修工", specialty: 6 },
];
const POLICY = {
  profit: { label: "公司合同", desc: "产量优先，照护让位。", industry: 1.2, food: 0.9, utility: 1.1, care: 0.8, trade: 1.2, repair: 0.9, morale: -3 },
  balance: { label: "行会协定", desc: "均衡，但没有奇迹。", industry: 1.0, food: 1.0, utility: 1.0, care: 1.0, trade: 1.0, repair: 1.0, morale: 0 },
  commons: { label: "公共食堂", desc: "先让人吃上饭，再谈产量。", industry: 0.85, food: 1.2, utility: 0.95, care: 1.25, trade: 0.85, repair: 1.0, morale: 1 },
};
const WEATHER_LABEL = { clear: "晴冷", cloudy: "阴霜", rain: "冻雨", breezy: "北风" };

let world = null, pack = null, zone = null, current = null;
let started = false, ended = false, day = 1, selected = null;
let logs = [], toastTimer = 0, activeEvent = null, activeDialogue = null, dialogueClosed = false;
let lastWeather = "clear", stormDay = false;
let W = 900, H = 700, S = 26, CX = 0, CY = 0, hits = [];

function policy() { return current?.state?.systems?.policy ?? "balance"; }
function stock(key) { return Number(current?.state?.stocks?.[key] ?? 0); }
function stockMap() { return { ...(current?.state?.stocks ?? {}) }; }
function workerValue(id, key) { return Number(current?.state?.stocks?.[`crew.${id}.${key}`] ?? 0); }
function assignedCode(id) { return workerValue(id, "assigned"); }
function workersFor(code) { return WORKER_DEFS.filter((w) => assignedCode(w.id) === code); }
function totalAssigned() { return WORKER_DEFS.filter((w) => assignedCode(w.id) !== 0).length; }
function facilityCode(id) { return FACILITIES.findIndex((f) => f.id === id) + 1; }
function workerName(id) { return WORKER_DEFS.find((w) => w.id === id)?.name ?? id; }
function translate(text) {
  if (typeof text !== "string" || !text.startsWith("loc:")) return text;
  return pack?.loc?.["zh-CN"]?.[text.slice(4)] ?? text.slice(4);
}
function nameOf(contentId) {
  for (const f of FACILITIES) if (f.prop === contentId) return f.name;
  const actor = Object.values(pack?.actors ?? {}).find((a) => a.id === contentId);
  if (actor) return translate(actor.name);
  const item = Object.values(pack?.items ?? {}).find((x) => x.id === contentId);
  return item ? translate(item.name) : contentId;
}
function toast(text) {
  el.toast.textContent = text;
  el.toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.toast.classList.remove("show"), 2400);
}
function advance(ticks) {
  if (!world) return;
  for (let i = 0; i < ticks; i++) {
    world.tick(TICK_US);
    if (i % 20 === 0 || i === ticks - 1) {
      current = JSON.parse(world.state());
      drainEvents();
    }
  }
  current = JSON.parse(world.state());
  drainEvents();
}

function log(text) {
  logs.unshift(text);
  logs = logs.slice(0, 16);
  el.events.textContent = logs.length ? logs.join("\n") : "—";
}
function dayFlag(n) { return `brass.day${n}`; }

function weatherFactor() {
  const w = stormDay ? "storm" : (current?.state?.systems?.weather ?? "clear");
  return { clear: 1.0, cloudy: 0.9, rain: 0.8, breezy: 1.05, storm: 0.45 }[w] ?? 1;
}
function policyFactor(kind) { return POLICY[policy()]?.[kind] ?? 1; }

function currentZone() { return pack?.zones?.[current?.state?.zone_id] ?? zone; }
function facilityPlacement(id) {
  return currentZone()?.placements?.find((p) => p.persistent_id === id);
}
function facilityAt(id) {
  const p = facilityPlacement(id);
  return p?.at ?? [0, 0, 0];
}

function applyEventEffects(s, event, choiceId) {
  const faction = { company: 0, guild: 0, commons: 0 };
  const choice = event.choices?.find((c) => c.id === choiceId);
  const fx = choice ?? event;
  if (fx?.stock) for (const [k, v] of Object.entries(fx.stock)) s[k] = Math.max(0, (s[k] ?? 0) + v);
  if (fx?.faction) for (const [k, v] of Object.entries(fx.faction)) faction[k] += v;
  if (fx?.health) s.health = Math.max(0, (s.health ?? 0) + fx.health);
  if (fx?.morale) s.morale = Math.max(0, (s.morale ?? 0) + fx.morale);
  if (fx?.wear) s.wear = Math.max(0, (s.wear ?? 0) + fx.wear);
  if (fx?.weather) stormDay = true;
  return faction;
}

function dayEvent(n) {
  if (n === 3) return {
    id: "storm", title: "冻雨压住了雾田", copy: "风从北岭灌进来，田里的作物被打伏。锅炉需要更多煤，磨坊需要更多耐心。",
    stock: { water: 8 }, health: -2, weather: true,
  };
  if (n === 5) return {
    id: "inspection", title: "公司巡检", copy: "公司派来的检查员要看锅炉、工具和账本。修得好，合同还在；修不好，铁路会重新估价。",
    apply: (s) => {
      if ((s.tools ?? 0) >= 2 && (s.wear ?? 0) <= 3) { s.tools -= 1; s.scrip += 6; return { company: 2, guild: 1 }; }
      s.scrip = Math.max(0, s.scrip - 5); return { company: -2, commons: -1 };
    },
  };
  if (n === 7) return {
    id: "strike", title: "夜班停了", copy: "连续两班没有热汤，机务行会的人把锅炉房的门关上了。你要让他们回到岗位，但用什么？",
    choices: [
      { id: "concede", label: "让步：补汤与休息", copy: "票据少了一截，但锅炉房重新点着了。", stock: { scrip: -8 }, morale: 12, faction: { company: -2, commons: 3, guild: 2 } },
      { id: "force", label: "强制：公司合同", copy: "锅炉转了，人的眼神冷了。", morale: -8, health: -4, faction: { company: 3, commons: -3, guild: -2 } },
    ],
  };
  if (n === 9) return {
    id: "rail", title: "铁路的报价", copy: "货场来了一列空车。装满它，公司会记住；装不满，铁路会记住。",
    apply: (s) => {
      if ((s.goods ?? 0) >= 10) { s.goods -= 10; s.scrip += 24; return { company: 3, guild: 1 }; }
      return { company: -3, commons: -1 };
    },
  };
  if (n === 11) return {
    id: "frost", title: "最后的霜", copy: "面粉见底，药品也不多。最后两天，山谷会先考验食堂，再考验账本。",
    stock: { flour: -2 }, health: -2, faction: { commons: -1 },
  };
  return null;
}

function diffCommit(s, factionDeltas, flags) {
  const before = current?.state?.stocks ?? {};
  for (const [key, value] of Object.entries(s)) {
    const old = Number(before[key] ?? 0);
    const target = Math.round(Number(value));
    if (target !== old) {
      try { world.command(JSON.stringify({ op: "adjust_stock", key, delta: target - old })); }
      catch (e) { log(`库存拒绝：${key} ${e}`); }
    }
  }
  for (const [faction, delta] of Object.entries(factionDeltas ?? {})) {
    if (!delta) continue;
    try { world.command(JSON.stringify({ op: "adjust_faction_trust", faction: `faction.${faction}`, delta })); }
    catch (e) { log(`派系拒绝：${faction} ${e}`); }
  }
  for (const flag of flags ?? []) {
    try { world.command(JSON.stringify({ op: "set_flag", flag, value: true })); }
    catch (e) { log(`flag 拒绝：${flag}`); }
  }
}

function runDay(choiceId = null) {
  if (!started || ended || !world) return;
  const ev = dayEvent(day);
  if (ev?.choices && !choiceId) {
    activeEvent = ev;
    el.eventKicker.textContent = `DAY ${String(day).padStart(2, "0")} · EVENT`;
    el.eventTitle.textContent = ev.title;
    el.eventCopy.textContent = ev.copy;
    el.eventActions.innerHTML = ev.choices.map((c) => `<button class="primary" data-event-choice="${c.id}" type="button">${c.label}</button>`).join("");
    el.eventScreen.hidden = false;
    return;
  }
  const before = stockMap();
  let faction = { company: 0, guild: 0, commons: 0 };
  const eventFlags = [];
  if (ev) {
    if (ev.apply) Object.assign(faction, ev.apply(before));
    faction = { ...faction, ...applyEventEffects(before, ev, choiceId) };
    if (stormDay) eventFlags.push("brass.event.storm");
    log(`${ev.title}：${choiceId ? (ev.choices.find((c) => c.id === choiceId)?.copy ?? "") : ev.copy}`);
  }
  diffCommit(before, faction, eventFlags);
  try { world.command(JSON.stringify({ op: "emit", event: "brass.day.resolve" })); }
  catch (e) { log(`生产结算失败：${e}`); }
  // Let the ScriptHost settle production/consumption, then let core apply commands.
  advance(3);
  current = JSON.parse(world.state());
  advance(120);
  current = JSON.parse(world.state());
  const after = current.state.stocks ?? {};
  const deltas = (k) => Math.round(Number(after[k] ?? 0) - Number(before[k] ?? 0));
  const flags = [];
  if ([3, 6, 9, 12].includes(day)) flags.push(dayFlag(day));
  if (Number(after.wear ?? 0) <= 3 && Number(after.tools ?? 0) >= 3) flags.push("brass.boiler_ok");
  if (Number(after.morale ?? 0) >= 40) flags.push("brass.fed");
  if (policy() === "commons" || policy() === "balance") flags.push("brass.accord");
  for (const flag of flags) {
    try { world.command(JSON.stringify({ op: "set_flag", flag, value: true })); } catch {}
  }
  advance(1);
  current = JSON.parse(world.state());
  const summary = [`DAY ${String(day).padStart(2, "0")} 结算：${deltas("goods") >= 0 ? "+" : ""}${deltas("goods")} 货箱 · ${deltas("scrip") >= 0 ? "+" : ""}${deltas("scrip")} 票据 · ${deltas("flour") >= 0 ? "+" : ""}${deltas("flour")} 面粉 · ${deltas("care") >= 0 ? "+" : ""}${deltas("care")} 照护`];
  if (Number(after.flour ?? 0) <= 0 || Number(after.steam ?? 0) <= 0 || Number(after.care ?? 0) <= 0) summary.push("存在配给缺口");
  if (ev) summary.push(ev.title);
  log(summary.join(" · "));
  toast(Number(after.flour ?? 0) <= 0 ? "面粉见底。明天先修食堂，还是先修锅炉？" : "一天过去了。账本又翻了一页。");
  if (day >= MAX_DAYS) { finish(); return; }
  day += 1;
  stormDay = false;
  saveGame(false);
  render();
}

function finish() {
  if (ended) return;
  ended = true;
  started = false;
  const s = current.state.stocks ?? {};
  const social = current.state.social?.factions ?? {};
  const avgTrust = Object.values(social).reduce((a, f) => a + Number(f.trust ?? 0), 0) / Math.max(1, Object.keys(social).length);
  const score = (Number(s.health ?? 0) + Number(s.morale ?? 0)) / 2 + avgTrust * 1.2 + Math.min(80, Number(s.scrip ?? 0)) * 0.5 + Math.min(60, Number(s.goods ?? 0)) * 0.5 - Number(s.wear ?? 0) * 4;
  const grade = score >= 110 ? "S" : score >= 85 ? "A" : score >= 55 ? "B" : "C";
  const title = grade === "S" ? "山谷自己点了灯" : grade === "A" ? "十二日之后仍有蒸汽" : grade === "B" ? "铁路留下了一条支线" : "冬天把账本合上了";
  el.endTitle.textContent = title;
  el.endCopy.textContent = grade === "C"
    ? "你保住了账本，却没有保住人。铁路会继续运行，山谷里的人会另找一条路。"
    : "十二天结束。铁路没有立刻离开，食堂还有汤，锅炉还在响。下一季仍要重算。";
  el.endStats.innerHTML = [["等级", grade], ["评分", score.toFixed(1)], ["健康", s.health], ["士气", s.morale], ["票据", s.scrip], ["磨损", s.wear], ["派系平均", avgTrust.toFixed(1)]].map(([k, v]) => `<span>${k} <b>${v}</b></span>`).join("");
  el.endScreen.hidden = false;
  try {
    world.command(JSON.stringify({ op: "set_flag", flag: "brass.day12", value: true }));
    if (grade !== "C") world.command(JSON.stringify({ op: "set_flag", flag: "brass.survived", value: true }));
    advance(2); current = JSON.parse(world.state());
  } catch {}
  saveGame(false);
}

function saveGame(manual = true) {
  if (!world || (!started && !ended)) return false;
  try {
    const payload = { version: 1, day, logs, state: world.save_state(), savedAt: Date.now() };
    localStorage.setItem(SAVE_KEY, JSON.stringify(payload));
    if (manual) toast(`第 ${day} 天已保存`);
    return true;
  } catch (e) { if (manual) toast(`保存失败：${e}`); return false; }
}
function readSave() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (data?.version !== 1 || typeof data.state !== "string") return null;
    return data;
  } catch { return null; }
}
function continueGame() {
  const saved = readSave();
  if (!saved) { toast("没有存档"); return; }
  try {
    world.load_state(saved.state);
    current = JSON.parse(world.state());
    day = Math.max(1, Math.min(MAX_DAYS, Number(saved.day ?? 1)));
    logs = Array.isArray(saved.logs) ? saved.logs : [];
    started = true; ended = false;
    el.startScreen.hidden = true; el.endScreen.hidden = true; el.eventScreen.hidden = true;
    toast(`继续第 ${day} 天`);
    if (day >= MAX_DAYS) finish(); else render();
  } catch (e) { toast(`读档失败：${e}`); try { localStorage.removeItem(SAVE_KEY); } catch {} }
}
function startNew() {
  try { localStorage.removeItem(SAVE_KEY); } catch {}
  world.reset();
  current = JSON.parse(world.state());
  day = 1; ended = false; started = true; stormDay = false;
  logs = [];
  el.startScreen.hidden = true; el.endScreen.hidden = true; el.eventScreen.hidden = true;
  log("第十二日冬约开始。铁路会看货，工会会看锅炉，食堂会看人。");
  toast("先安排工人，再运行一天。");
  saveGame(false);
  render();
}
function detectSave() {
  const saved = readSave();
  el.continueButton.hidden = !saved;
  if (saved) el.start.textContent = "开始新的十二日";
}

function travel(zoneId, x, z) {
  if (!started || ended) return;
  try {
    world.command(JSON.stringify({ op: "enter_zone", zone: zoneId, x, z }));
    advance(3);
    current = JSON.parse(world.state());
    selected = null;
    resize();
    render();
    toast(zoneId === "zone.brass.tower" ? "铁轨尽头。公司塔的空气很干净。" : "回到黄铜谷。煤烟和蒸汽都还在。");
  } catch (e) { toast(`无法通行：${e}`); }
}
function signContract() {
  if (current?.state?.zone_id !== "zone.brass.tower") return;
  if (current.state.flags?.["brass.contract_signed"]) { toast("合同已经签过了。"); return; }
  if (stock("goods") < 8) { toast("需要 8 箱货才能签保底合同。"); return; }
  adjustStock("goods", -8); adjustStock("scrip", 30);
  try {
    world.command(JSON.stringify({ op: "set_flag", flag: "brass.contract_signed", value: true }));
    world.command(JSON.stringify({ op: "adjust_faction_trust", faction: "faction.company", delta: 4 }));
    world.command(JSON.stringify({ op: "adjust_faction_trust", faction: "faction.commons", delta: -2 }));
  } catch {}
  advance(2); current = JSON.parse(world.state());
  log("公司与山谷签下保底合同：-8 货箱，+30 票据。食堂会记住这件事。");
  toast("合同签了。铁路会留下，但山谷欠了人情。");
  render();
}

function setPolicy(next) {
  if (!started || ended) return;
  try {
    world.set_system_policy(next);
    advance(2); current = JSON.parse(world.state());
    log(`政策改为：${POLICY[next]?.label ?? next}`);
    toast(POLICY[next]?.desc ?? next);
    render();
  } catch (e) { toast(`政策失败：${e}`); }
}

function adjustStock(key, delta) {
  try { world.command(JSON.stringify({ op: "adjust_stock", key, delta })); return true; }
  catch (e) { toast(e.toString().replace(/^.*?:\s*/, "")); return false; }
}
function trade(kind) {
  if (!started || ended) return;
  if (kind === "sell" && stock("goods") >= 2 && adjustStock("goods", -2)) { adjustStock("scrip", 6); toast("货箱换成了票据。"); }
  else if (kind === "coal" && stock("scrip") >= 6 && adjustStock("scrip", -6)) { adjustStock("coal", 6); toast("票据换成了煤。"); }
  else if (kind === "medicine" && stock("scrip") >= 8 && adjustStock("scrip", -8)) { adjustStock("medicine", 2); toast("票据换成了药。"); }
  else if (kind === "water" && stock("scrip") >= 4 && adjustStock("scrip", -4)) { adjustStock("water", 8); toast("票据换成了水。"); }
  else toast("交易条件不足。");
  advance(1); current = JSON.parse(world.state()); render();
}
function repairBoiler() {
  if (stock("wear") < 1) { toast("锅炉暂时不需要检修。"); return; }
  if (stock("parts") < 1 || stock("tools") < 1) { toast("需要 1 零件与 1 工具。"); return; }
  adjustStock("parts", -1); adjustStock("tools", -1); adjustStock("wear", -3);
  try { world.command(JSON.stringify({ op: "set_flag", flag: "brass.boiler_ok", value: true })); } catch {}
  toast("锅炉完成一次检修。"); advance(2); current = JSON.parse(world.state()); render();
}

function talkTo(contentId) {
  if (!world || !started || ended) return;
  try {
    world.talk("player", contentId);
    advance(1); current = JSON.parse(world.state()); drainEvents();
  } catch (e) { toast(e.toString().replace(/^.*?:\s*/, "")); }
}
function chooseDialogue(index) {
  if (!activeDialogue || !world) return;
  try { world.choose_dialogue(activeDialogue.dialogue, activeDialogue.node, index); advance(2); current = JSON.parse(world.state()); drainEvents(); }
  catch (e) { toast(`对话失败：${e}`); }
}
function closeDialogue() { dialogueClosed = true; el.dialogue.hidden = true; }

function drainEvents() {
  const events = JSON.parse(world.poll_events?.() ?? "[]");
  for (const event of events) {
    if (event.kind === "dialogue_started" || event.kind === "dialogue_node") {
      activeDialogue = { dialogue: event.data.dialogue, node: event.data.node, speaker: event.data.speaker, text: event.data.text, choices: event.data.choices ?? [], ended: Boolean(event.data.end) };
      dialogueClosed = false; renderDialogue();
    }
    if (event.kind === "dialogue_ended") { if (activeDialogue) activeDialogue.ended = true; renderDialogue(); }
    if (event.kind === "toast") toast(event.data.text);
    if (event.kind === "quest_completed") log(`合约更新：${event.data.quest}`);
    if (event.kind === "command_rejected") log(`拒绝：${event.data.error}`);
  }
}

function renderDialogue() {
  if (!activeDialogue || dialogueClosed) { el.dialogue.hidden = true; return; }
  el.dialogue.hidden = false;
  el.speaker.textContent = nameOf(activeDialogue.speaker);
  el.line.textContent = translate(activeDialogue.text);
  el.choices.innerHTML = "";
  if (activeDialogue.choices?.length) {
    activeDialogue.choices.forEach((choice, i) => {
      const b = document.createElement("button"); b.type = "button"; b.textContent = translate(choice.text);
      b.addEventListener("click", () => chooseDialogue(i)); el.choices.appendChild(b);
    });
  } else {
    const b = document.createElement("button"); b.type = "button"; b.textContent = "结束对话";
    b.addEventListener("click", closeDialogue); el.choices.appendChild(b);
  }
}

function assignWorker(fid, workerId) {
  if (!started || ended) return;
  const f = FACILITY_BY_ID[fid];
  const code = facilityCode(fid);
  const currentCode = assignedCode(workerId);
  let next = code;
  if (currentCode === code) next = 0;
  else if (workersFor(code).length >= f.max) { toast(`${f.name}最多 ${f.max} 人。`); return; }
  try {
    world.command(JSON.stringify({ op: "adjust_stock", key: `crew.${workerId}.assigned`, delta: next - currentCode }));
    advance(1);
    current = JSON.parse(world.state());
  } catch (e) { toast(`排班失败：${e}`); return; }
  render();
}

function renderCrew() {
  if (!el.crew) return;
  el.crew.innerHTML = WORKER_DEFS.map((w) => {
    const code = assignedCode(w.id);
    const f = code ? FACILITIES[code - 1] : null;
    const fatigue = workerValue(w.id, "fatigue");
    return `<div class="crew-row ${code ? "busy" : ""}"><div class="crew-head"><b>${w.name}</b><span>${w.role}</span></div><div class="crew-meta"><span>SKILL ${workerValue(w.id, "skill")}</span><span>FATIGUE ${fatigue}</span></div><div class="crew-role">${f ? f.name : "休息"}</div></div>`;
  }).join("");
}

function selectFacility(id) {
  selected = { kind: "facility", id };
  render();
}
function selectActor(contentId) { selected = { kind: "actor", id: contentId }; render(); }

function targetEntity() {
  if (!selected) return null;
  if (selected.kind === "facility") return { id: selected.id, kind: "facility", ...FACILITY_BY_ID[selected.id] };
  if (selected.kind === "tower") return { id: selected.id, kind: "tower", ...TOWER_PROPS.find((p) => p.id === selected.id) };
  return current?.state?.entities?.find((e) => e.content_id === selected.id);
}

function facilityInfoHtml(f) {
  const crew = workersFor(facilityCode(f.id));
  return `<div class="target-line"><span>配方</span><b>${f.recipe}</b></div>
    <div class="target-line"><span>工人</span><b>${crew.length} / ${f.max}</b></div>
    <div class="crew-pick">${WORKER_DEFS.map((w) => {
      const active = assignedCode(w.id) === facilityCode(f.id);
      return `<button type="button" data-worker="${w.id}" class="${active ? "active" : ""}">${w.name}<small>${workerValue(w.id, "skill")} / ${workerValue(w.id, "fatigue")}</small></button>`;
    }).join("")}</div>`;
}

function renderTarget() {
  const target = targetEntity();
  if (!target) {
    el.targetName.textContent = "未选择";
    el.targetMeta.textContent = "点击设施或人物。工人总数 12；先保证锅炉与食堂，再谈产量。";
    el.targetBody.innerHTML = "";
    return;
  }
  if (target.kind === "facility") {
    el.targetName.textContent = target.name;
    el.targetMeta.textContent = `设施 · 已分配 ${workersFor(facilityCode(target.id)).length} 人`;
    let extra = "";
    if (target.id === "depot") extra = `<div class="actions"><button type="button" data-trade="sell">卖 2 货箱 → 6 票据</button><button type="button" data-trade="coal">6 票据 → 6 煤</button><button type="button" data-trade="medicine">8 票据 → 2 药</button><button type="button" data-trade="water">4 票据 → 8 水</button><button type="button" data-travel="tower">乘铁轨去公司塔</button></div>`;
    if (target.id === "boiler") extra = `<div class="actions"><button type="button" data-repair="boiler">检修 · 1 零件 + 1 工具</button></div>`;
    if (target.id === "hall") extra = `<p class="micro">政策在右侧。照护与配给都由这里决定。</p>`;
    el.targetBody.innerHTML = `<p class="micro">${target.desc}</p>${facilityInfoHtml(target)}${extra}`;
  } else if (target.kind === "tower") {
    el.targetName.textContent = target.name;
    el.targetMeta.textContent = "公司塔 · 合同/回程";
    let actions = "";
    if (target.id === "company_office") actions = `<div class="actions"><button type="button" data-contract="sign">签保底合同</button></div>`;
    if (target.id === "return_lift") actions = `<div class="actions"><button type="button" data-travel="brass">返回黄铜谷</button></div>`;
    el.targetBody.innerHTML = `<p class="micro">${target.desc}</p><div class="target-line"><span>条件</span><b>${target.recipe}</b></div>${actions}`;
  } else {
    el.targetName.textContent = nameOf(target.content_id);
    el.targetMeta.textContent = `${target.kind === "actor" ? "人物" : target.kind} · 点击交谈`;
    el.targetBody.innerHTML = target.kind === "actor" ? `<div class="actions"><button type="button" data-talk="${target.content_id}">交谈</button></div>` : "";
  }
}

function render() {
  if (!current) return;
  const s = current.state;
  el.day.textContent = `DAY ${String(day).padStart(2, "0")} / ${MAX_DAYS}`;
  el.zone.textContent = translate(currentZone()?.name ?? "黄铜谷");
  el.weather.textContent = `${WEATHER_LABEL[stormDay ? "rain" : s.systems?.weather] ?? "霜雾"} · ${policy() === "profit" ? "公司合同" : policy() === "commons" ? "公共食堂" : "行会协定"}`;
  el.shift.textContent = workersFor(5).length > 0 ? "锅炉在线" : "锅炉停摆";
  el.workforce.textContent = `${totalAssigned()}/${WORKER_DEFS.length} 工人`;
  renderCrew();
  el.stocks.innerHTML = STOCKS.map(([k, label]) => {
    const critical = ["flour", "water", "steam", "medicine"].includes(k) && Number(s.stocks?.[k] ?? 0) <= 2;
    return `<div class="stock"><span>${label}</span><b style="${critical ? "color:var(--danger)" : ""}">${Math.round(Number(s.stocks?.[k] ?? 0))}</b></div>`;
  }).join("");
  const town = [["士气", s.stocks?.morale ?? 0, 100, "brass"], ["健康", s.stocks?.health ?? 0, 100, "teal"], ["照护", Math.min(100, (s.stocks?.care ?? 0) * 10), 100, "teal"], ["磨损", Math.min(100, (s.stocks?.wear ?? 0) * 10), 100, "rust"]];
  el.town.innerHTML = town.map(([label, val, max, cls]) => `<div class="town-row"><span>${label}</span><b>${Math.round(Number(val))}</b></div><div class="meter ${cls}"><i style="width:${Math.max(0, Math.min(100, Number(val) / max * 100))}%"></i></div>`).join("")
    + `<div class="town-row" style="margin-top:8px"><span>城镇电力</span><b>${Math.round(s.systems?.battery_kwh ?? 0)} kWh</b></div><div class="meter teal"><i style="width:${Math.min(100, (s.systems?.battery_kwh ?? 0) / 120 * 100)}%"></i></div>`
    + `<div class="town-row"><span>水塔</span><b>${Math.round(s.systems?.water_m3 ?? 0)} m³</b></div><div class="meter teal"><i style="width:${Math.min(100, (s.systems?.water_m3 ?? 0) / 180 * 100)}%"></i></div>`;
  const factions = s.social?.factions ?? {};
  el.factions.innerHTML = Object.entries(factions).map(([id, f]) => {
    const width = Math.round((Number(f.trust) + 100) / 2);
    const color = { "faction.company": "#d8a24a", "faction.guild": "#63d3c0", "faction.commons": "#e58b68" }[id] ?? "#b4a98d";
    return `<div class="faction-row"><div class="faction-head"><span>${translate(f.name)}</span><b>${f.trust}</b></div><div class="faction-bar"><i style="width:${width}%;background:${color}"></i></div></div>`;
  }).join("");
  const quests = s.quests ?? {};
  el.quests.innerHTML = Object.entries(quests).map(([id, q]) => {
    const def = pack.quests?.[id];
    const title = def ? translate(def.title) : id;
    return `<div class="quest ${q.completed ? "done" : ""}"><b>${title}</b><span>${q.completed ? "已完成" : "进行中 · " + Object.values(q.progress ?? {}).reduce((a, b) => a + b, 0) + " 项"}</span></div>`;
  }).join("");
  el.policies.querySelectorAll("button").forEach((b) => b.classList.toggle("active", b.dataset.policy === policy()));
  renderTarget();
  draw();
}

function resize() {
  const rect = stage.getBoundingClientRect();
  W = Math.max(480, Math.round(rect.width)); H = Math.max(480, Math.round(rect.height));
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = W * dpr; canvas.height = H * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  S = Math.max(18, Math.min(30, Math.min(W, H) / 28));
  CX = W / 2; CY = H * 0.54;
  draw();
}
function project(x, z) { return { x: CX + (x - z) * S, y: CY + (x + z) * S * 0.5 }; }
function drawDiamond(x, z, w, h, fill, stroke, line = 1) {
  const p = project(x, z); const rw = w * S, rh = h * S * 0.5;
  ctx.beginPath(); ctx.moveTo(p.x, p.y - rh); ctx.lineTo(p.x + rw, p.y); ctx.lineTo(p.x, p.y + rh); ctx.lineTo(p.x - rw, p.y); ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = line; ctx.stroke(); }
}
function draw() {
  if (!current) return;
  const dark = document.documentElement.dataset.theme !== "light";
  ctx.clearRect(0, 0, W, H);
  const bg = ctx.createRadialGradient(CX, CY * .7, 40, CX, CY, Math.max(W, H) * .7);
  bg.addColorStop(0, dark ? "#151912" : "#e7e0cc"); bg.addColorStop(1, dark ? "#050706" : "#d7cfb9");
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  // ground grid
  ctx.strokeStyle = dark ? "rgba(217,164,65,.13)" : "rgba(93,72,32,.16)";
  for (let i = -18; i <= 18; i += 2) {
    let a = project(i, -12), b = project(i, 12);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  }
  for (let i = -12; i <= 12; i += 2) {
    let a = project(-18, i), b = project(18, i);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  }
  // facilities
  hits = [];
  const tower = current.state.zone_id === "zone.brass.tower";
  const props = tower ? TOWER_PROPS : FACILITIES;
  for (const f of props) {
    const [x, , z] = facilityAt(f.id);
    const p = project(x, z);
    const selectedNow = selected?.id === f.id && (selected.kind === "facility" || selected.kind === "tower");
    const w = 2.2, h = 1.6;
    drawDiamond(x, z, w, h, dark ? "rgba(10,12,9,.45)" : "rgba(255,250,238,.6)", selectedNow ? f.color : (dark ? "rgba(217,164,65,.42)" : "rgba(93,72,32,.35)"), selectedNow ? 3 : 1);
    const top = project(x, z); const hh = 20;
    ctx.fillStyle = f.color; ctx.globalAlpha = 0.85;
    ctx.beginPath(); ctx.moveTo(top.x, top.y - hh - 8); ctx.lineTo(top.x + w * S, top.y - hh); ctx.lineTo(top.x, top.y - hh + 8); ctx.lineTo(top.x - w * S, top.y - hh); ctx.closePath(); ctx.fill(); ctx.globalAlpha = 1;
    ctx.fillStyle = dark ? "rgba(20,24,18,.85)" : "rgba(255,252,242,.9)";
    ctx.fillRect(top.x - 52, top.y + 8, 104, 20);
    ctx.fillStyle = dark ? "#efe6d0" : "#26251d";
    ctx.font = "9px monospace"; ctx.textAlign = "center";
    const suffix = tower ? "" : ` · ${workersFor(facilityCode(f.id)).length}人`;
    ctx.fillText(`${f.name}${suffix}`, top.x, top.y + 22);
    ctx.strokeStyle = f.color; ctx.globalAlpha = .35;
    ctx.beginPath(); ctx.moveTo(p.x, p.y - 8); ctx.lineTo(p.x, p.y - hh); ctx.stroke(); ctx.globalAlpha = 1;
    hits.push({ kind: tower ? "tower" : "facility", id: f.id, x: p.x, y: p.y - 10, r: 45 });
  }
  // actors/player
  for (const e of current.state.entities ?? []) {
    if (!["actor", "player"].includes(e.kind)) continue;
    const [x, , z] = e.transform.position;
    const p = project(x, z);
    const color = e.kind === "player" ? "#f2c76b" : e.content_id.includes("foreman") ? "#d8a24a" : e.content_id.includes("engineer") ? "#63d3c0" : "#e58b68";
    ctx.beginPath(); ctx.arc(p.x, p.y, e.kind === "player" ? 7 : 5, 0, Math.PI * 2);
    ctx.fillStyle = color; ctx.fill(); ctx.strokeStyle = dark ? "#050706" : "#fffaf0"; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = dark ? "#efe6d0" : "#26251d"; ctx.font = "8px monospace"; ctx.textAlign = "center";
    ctx.fillText(nameOf(e.content_id), p.x, p.y - 11);
    hits.push({ kind: "actor", id: e.content_id, x: p.x, y: p.y, r: 18 });
  }
  ctx.fillStyle = dark ? "rgba(239,230,208,.52)" : "rgba(38,37,29,.62)"; ctx.font = "8px monospace"; ctx.textAlign = "left";
  ctx.fillText(`WINTER ${day}/${MAX_DAYS} · ${WEATHER_LABEL[stormDay ? "rain" : current.state.systems?.weather] ?? "霜雾"}`, 14, H - 16);
}

function hitTest(sx, sy) {
  const hit = hits.slice().reverse().find((h) => Math.hypot(sx - h.x, sy - h.y) <= h.r);
  if (hit) return hit;
  return null;
}
function clickCanvas(event) {
  if (!started || ended) return;
  const rect = canvas.getBoundingClientRect();
  const sx = (event.clientX - rect.left) * W / rect.width;
  const sy = (event.clientY - rect.top) * H / rect.height;
  const hit = hitTest(sx, sy);
  if (hit) {
    if (hit.kind === "facility") selectFacility(hit.id);
    else if (hit.kind === "tower") { selected = { kind: "tower", id: hit.id }; render(); }
    else selectActor(hit.id);
    return;
  }
  // screen -> world (inverse isometric)
  const dx = (sx - CX) / S, dz = (sy - CY) / (S * 0.5);
  const x = (dx + dz) / 2, z = (dz - dx) / 2;
  const b = currentZone()?.bounds;
  if (b && x >= b.min[0] && x <= b.max[0] && z >= b.min[2] && z <= b.max[2]) {
    try { world.move_to(x, z); advance(3); current = JSON.parse(world.state()); render(); } catch {}
  }
}

function bind() {
  window.addEventListener("resize", resize);
  canvas.addEventListener("click", clickCanvas);
  el.start.addEventListener("click", startNew);
  el.continueButton.addEventListener("click", continueGame);
  el.save.addEventListener("click", () => saveGame(true));
  el.reset.addEventListener("click", () => { if (confirm("重开十二日？当前存档会被清除。")) startNew(); });
  el.run.addEventListener("click", () => runDay());
  el.again.addEventListener("click", startNew);
  el.review.addEventListener("click", () => { el.endScreen.hidden = true; });
  el.policies.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => setPolicy(b.dataset.policy)));
  el.eventActions.addEventListener("click", (e) => {
    const id = e.target?.dataset?.eventChoice;
    if (id) { el.eventScreen.hidden = true; const ev = activeEvent; activeEvent = null; runDay(id); }
  });
  el.targetBody.addEventListener("click", (e) => {
    const workerId = e.target?.dataset?.worker;
    if (workerId && selected?.kind === "facility") { assignWorker(selected.id, workerId); return; }
    const tradeId = e.target?.dataset?.trade;
    if (tradeId) { trade(tradeId); return; }
    const travelId = e.target?.dataset?.travel;
    if (travelId === "tower") { travel("zone.brass.tower", 0, 3); return; }
    if (travelId === "brass") { travel("zone.brass", 12, 7); return; }
    if (e.target?.dataset?.contract) { signContract(); return; }
    if (e.target?.dataset?.repair) { repairBoiler(); return; }
    const talkId = e.target?.dataset?.talk;
    if (talkId) talkTo(talkId);
  });
  window.addEventListener("keydown", (e) => {
    if (e.key.toLowerCase() === "n" && el.eventScreen.hidden && started && !ended) runDay();
    if (e.key === "Enter" && !el.startScreen.hidden) { e.preventDefault(); startNew(); }
    if (e.key.toLowerCase() === "s" && started && !ended) saveGame(true);
  });
  document.querySelectorAll("[data-theme-choice]").forEach((b) => b.addEventListener("click", () => {
    const mode = b.dataset.themeChoice;
    const dark = mode === "system" ? matchMedia("(prefers-color-scheme: dark)").matches : mode === "dark";
    document.documentElement.dataset.themeMode = mode;
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    try { localStorage.setItem("lrds-theme", mode); } catch {}
    document.querySelectorAll("[data-theme-choice]").forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.themeChoice === mode)));
    draw();
  }));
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
    resize();
    bind();
    render();
    draw();
    document.querySelectorAll("[data-theme-choice]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.themeChoice === document.documentElement.dataset.themeMode)));
    if (new URLSearchParams(location.search).has("test")) {
      window.__BRASS_TEST__ = {
        state: () => current?.state, day: () => day, runDay, startNew, saveGame,
        travel, assignWorker,
        finish: () => { finish(); return current?.state; },
      };
    }
    window.__BRASS_READY__ = true;
  } catch (e) {
    console.error(e);
    el.startScreen.innerHTML = `<p class="eyebrow">BOOT FAILURE</p><h1>黄铜谷没有响应</h1><p class="screen-copy">${e}</p>`;
  }
}

boot();
