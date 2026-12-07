const WORKERS = ["ada", "bo", "cy", "dara", "eli", "fen"];
const FACILITY = { mine: 1, foundry: 2, farm: 3, mill: 4, boiler: 5, workshop: 6, depot: 7, hall: 8 };
const NAME = { 1: "mine", 2: "foundry", 3: "farm", 4: "mill", 5: "boiler", 6: "workshop", 7: "depot", 8: "hall" };

function onEvent(ctx) {
  if (ctx.event.kind !== "brass.day.resolve") return [];
  const s = Object.assign({}, ctx.stocks || {});
  const systems = ctx.systems || {};
  const policy = systems.policy || "balance";
  const weather = systems.weather || "clear";
  const storm = Boolean(ctx.flags && ctx.flags["brass.event.storm"]);
  const before = Object.assign({}, s);
  const add = (k, n) => { s[k] = Math.max(0, Math.round((s[k] || 0) + n)); };
  const take = (k, n) => { if ((s[k] || 0) < n) return false; s[k] = Math.round((s[k] || 0) - n); return true; };
  const policyMul = {
    profit: { industry: 1.2, food: 0.9, utility: 1.1, care: 0.8, trade: 1.2, repair: 0.9 },
    balance: { industry: 1, food: 1, utility: 1, care: 1, trade: 1, repair: 1 },
    commons: { industry: 0.85, food: 1.2, utility: 0.95, care: 1.25, trade: 0.85, repair: 1 },
  }[policy] || { industry: 1, food: 1, utility: 1, care: 1, trade: 1, repair: 1 };
  const weatherMul = storm ? 0.45 : ({ clear: 1, cloudy: 0.9, rain: 1.15, breezy: 1.05 }[weather] || 1);
  const counts = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0, 8: 0 };
  const workers = [];
  for (const id of WORKERS) {
    const code = Number(s[`crew.${id}.assigned`] || 0);
    const specialty = Number(s[`crew.${id}.specialty`] || 0);
    const skill = Math.max(0, Math.min(10, Number(s[`crew.${id}.skill`] || 0)));
    const fatigue = Math.max(0, Math.min(10, Number(s[`crew.${id}.fatigue`] || 0)));
    workers.push({ id, code, specialty, skill, fatigue });
    if (code && counts[code] !== undefined) counts[code] += 1;
  }
  const efficiency = (code) => {
    const crew = workers.filter((w) => w.code === code);
    if (!crew.length) return 0;
    const total = crew.reduce((sum, w) => {
      const base = 0.65 + w.skill * 0.035 - w.fatigue * 0.04;
      return sum + Math.max(0.35, base) * (w.specialty === code ? 1.2 : 0.9);
    }, 0);
    return total;
  };
  const work = (code, per, kind) => Math.round(efficiency(code) * per * (policyMul[kind] || 1));

  // Primary production. Inputs are checked per abstract unit; this is a settlement, not a tick loop.
  if (counts[1]) add("coal", work(1, 2, "industry"));
  if (counts[2]) {
    const units = Math.min(counts[2], Math.floor(Math.min((s.coal || 0) / 2, s.iron || 0)));
    for (let i = 0; i < units; i++) { take("coal", 2); take("iron", 1); add("goods", Math.max(1, work(2, 1, "industry") / Math.max(1, counts[2]))); }
  }
  if (counts[3]) add("grain", Math.round(work(3, 2, "food") * weatherMul));
  if (counts[4]) {
    const units = Math.min(counts[4], Math.floor((s.grain || 0) / 2));
    for (let i = 0; i < units; i++) { take("grain", 2); add("flour", Math.max(1, work(4, 2, "food") / Math.max(1, counts[4]))); }
  }
  if (counts[5]) {
    const units = Math.min(counts[5], Math.floor(Math.min((s.coal || 0) / 2, s.water || 0)));
    for (let i = 0; i < units; i++) { take("coal", 2); take("water", 1); add("steam", Math.max(1, work(5, 2, "utility") / Math.max(1, counts[5]))); add("wear", 1); }
  }
  if (counts[6]) {
    const units = Math.min(counts[6], Math.floor(s.parts || 0));
    for (let i = 0; i < units; i++) { take("parts", 1); add("tools", Math.max(1, work(6, 1, "repair") / Math.max(1, counts[6]))); add("wear", -1); }
  }
  if (counts[7]) {
    const units = Math.min(counts[7], Math.floor((s.goods || 0) / 2));
    for (let i = 0; i < units; i++) { take("goods", 2); add("scrip", Math.max(1, work(7, 5, "trade") / Math.max(1, counts[7]))); }
  }
  if (counts[8]) { add("care", work(8, 2, "care")); add("morale", Math.round(counts[8] * 0.25)); }

  // Town consumption + care + wear.
  let shortages = 0;
  if (!take("coal", 2)) { add("morale", -3); shortages++; }
  if (!take("flour", 5)) { add("morale", -8); add("health", -4); shortages++; }
  if (!take("water", 4)) { add("health", -5); shortages++; }
  if (!take("steam", 4)) { add("morale", -5); shortages++; }
  if (!take("care", 4)) { add("morale", -3); shortages++; }
  if ((s.wear || 0) >= 8) { add("health", -3); shortages++; }
  if (policy === "profit") add("morale", -3);
  if (policy === "commons") add("morale", 1);
  s.morale = Math.max(0, Math.min(100, s.morale || 0));
  s.health = Math.max(0, Math.min(100, s.health || 0));

  // Worker fatigue/skill. Rest heals 2; assigned costs 2. Specialty work grows skill.
  for (const w of workers) {
    const key = `crew.${w.id}`;
    if (w.code) {
      add(`${key}.fatigue`, 2);
      if (w.specialty === w.code) add(`${key}.skill`, 1);
    } else {
      add(`${key}.fatigue`, -2);
    }
    s[`${key}.skill`] = Math.max(0, Math.min(10, s[`${key}.skill`] || 0));
    s[`${key}.fatigue`] = Math.max(0, Math.min(10, s[`${key}.fatigue`] || 0));
  }

  const commands = [];
  for (const key of Object.keys(s)) {
    const delta = Math.round((s[key] || 0) - (before[key] || 0));
    if (delta !== 0) commands.push({ op: "adjust_stock", key, delta });
  }
  const goodsGain = Math.round((s.goods || 0) - (before.goods || 0));
  const scripGain = Math.round((s.scrip || 0) - (before.scrip || 0));
  const careGain = Math.round((s.care || 0) - (before.care || 0));
  const repairGain = Math.round((s.wear || 0) - (before.wear || 0)) < 0 ? 1 : 0;
  if (goodsGain > 0) commands.push({ op: "adjust_faction_trust", faction: "faction.company", delta: 1 });
  if (scripGain > 0) commands.push({ op: "adjust_faction_trust", faction: "faction.company", delta: 1 });
  if (careGain > 0) commands.push({ op: "adjust_faction_trust", faction: "faction.commons", delta: 1 });
  if (repairGain) commands.push({ op: "adjust_faction_trust", faction: "faction.guild", delta: 1 });
  if (shortages > 0) {
    commands.push({ op: "adjust_faction_trust", faction: "faction.commons", delta: -1 });
    commands.push({ op: "adjust_faction_trust", faction: "faction.company", delta: -1 });
  }
  if ((s.morale || 0) < 30) commands.push({ op: "adjust_faction_trust", faction: "faction.commons", delta: -1 });
  if ((s.wear || 0) > 6) commands.push({ op: "adjust_faction_trust", faction: "faction.guild", delta: -1 });
  return commands;
}
