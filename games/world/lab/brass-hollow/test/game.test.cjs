const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { PreviewWorld } = require("../../../web/node-pkg/world_wasm.js");

const text = fs.readFileSync(path.join(__dirname, "..", "pack.data"), "utf8");
const world = new PreviewWorld(text);
world.tick(16666);
let state = JSON.parse(world.state());
assert.equal(state.state.zone_id, "zone.brass");
assert.equal(state.state.stocks.coal, 42);
world.command(JSON.stringify({ op: "adjust_stock", key: "coal", delta: -4 }));
world.tick(16666);
state = JSON.parse(world.state());
assert.equal(state.state.stocks.coal, 38);
assert.equal(state.state.stocks["crew.ada.assigned"], 1);
assert.equal(state.state.stocks["crew.ada.skill"], 6);
world.command(JSON.stringify({ op: "emit", event: "brass.day.resolve" }));
world.tick(16666); world.tick(16666);
state = JSON.parse(world.state());
assert.ok(state.state.stocks["crew.ada.fatigue"] > 0);
assert.ok(state.state.stocks["crew.ada.skill"] > 6);
assert.equal(state.state.flags["brass.hall_seen"] ?? false, false);

world.command(JSON.stringify({ op: "set_system_policy", policy: "commons" }));
world.tick(16666);
state = JSON.parse(world.state());
assert.equal(state.state.systems.policy, "commons");

const saved = world.save_state();
const restored = new PreviewWorld(text);
restored.load_state(saved);
const restoredState = JSON.parse(restored.state());
assert.equal(restoredState.state.stocks.coal, state.state.stocks.coal);
assert.equal(restoredState.state.systems.policy, "commons");
assert.equal(restoredState.final_hash, state.final_hash);
console.log("brass hollow wasm PASS");
