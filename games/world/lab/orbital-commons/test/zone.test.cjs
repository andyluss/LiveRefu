const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { PreviewWorld } = require("../../../web/node-pkg/world_wasm.js");

const packText = fs.readFileSync(path.join(__dirname, "..", "pack.data"), "utf8");
const world = new PreviewWorld(packText);
world.tick(16666);
assert.equal(JSON.parse(world.state()).state.zone_id, "zone.orbital");

world.interact("player", "lab.orbital.airlock");
world.tick(16666);
world.tick(16666);
let state = JSON.parse(world.state());
assert.equal(state.state.zone_id, "zone.orbital.lower");
assert.ok(state.state.entities.some((e) => e.persistent_id === "toma"));
const saved = world.save_state();

const restored = new PreviewWorld(packText);
restored.load_state(saved);
let restoredState = JSON.parse(restored.state());
assert.equal(restoredState.state.zone_id, "zone.orbital.lower");
assert.equal(restoredState.final_hash, state.final_hash);

restored.talk("player", "lab.orbital.toma");
restored.tick(16666);
restored.pickup("player", "lab.orbital.relay_cell");
restored.tick(16666);
restored.interact("player", "lab.orbital.return_lift");
restored.tick(16666);
restoredState = JSON.parse(restored.state());
assert.equal(restoredState.state.zone_id, "zone.orbital");
assert.equal(restoredState.state.flags["flag.orbital.lower_returned"], true);
assert.equal(restoredState.state.quests["quest.orbital.lower_run"].completed, true);

// Re-enter the lower zone: the picked relay cell must stay despawned.
restored.interact("player", "lab.orbital.airlock");
restored.tick(16666);
restored.tick(16666);
restoredState = JSON.parse(restored.state());
assert.equal(restoredState.state.zone_id, "zone.orbital.lower");
assert.ok(!restoredState.state.entities.some((e) => e.persistent_id === "relay_cell"), "picked item must not respawn");
assert.ok(restoredState.state.entities.some((e) => e.persistent_id === "toma"), "lower NPC should be restored");
console.log("orbital zones PASS: travel, lower quest, save/load and zone entity persistence");
