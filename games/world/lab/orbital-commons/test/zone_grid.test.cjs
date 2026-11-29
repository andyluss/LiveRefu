const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { PreviewWorld } = require("../../../web/node-pkg/world_wasm.js");

const text = fs.readFileSync(path.join(__dirname, "..", "pack.data"), "utf8");
const world = new PreviewWorld(text);
world.tick(16666);
let state = JSON.parse(world.state());
assert.ok(state.state.zone_grids["zone.orbital"]);
assert.ok(state.state.zone_grids["zone.orbital.lower"]);
assert.ok(state.state.zone_grids["zone.orbital.lower"].water_m3 < 10);

world.interact("player", "lab.orbital.airlock");
world.tick(16666);
world.tick(16666);
state = JSON.parse(world.state());
assert.equal(state.state.zone_id, "zone.orbital.lower");
const before = state.state.zone_grids["zone.orbital.lower"];
for (let i = 0; i < 120; i++) world.tick(16666);
const after = JSON.parse(world.state()).state.zone_grids["zone.orbital.lower"];
assert.ok(after.load_kw > 0);
assert.ok(after.battery_kwh <= before.battery_kwh + 0.01);

world.command(JSON.stringify({ op: "set_zone_resources", zone: "zone.orbital.lower", battery_kwh: 12, water_m3: 8 }));
world.tick(16666);
assert.equal(JSON.parse(world.state()).state.zone_grids["zone.orbital.lower"].battery_kwh > 11, true);
const savedState = JSON.parse(world.state()).state.zone_grids;
const saved = world.save_state();
const restored = new PreviewWorld(text);
restored.load_state(saved);
const restoredGrids = JSON.parse(restored.state()).state.zone_grids;
assert.equal(restoredGrids["zone.orbital.lower"].water_m3, savedState["zone.orbital.lower"].water_m3);
console.log("orbital grid PASS: per-zone local battery/water, save/load");
