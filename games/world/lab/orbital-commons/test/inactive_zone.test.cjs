const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { PreviewWorld } = require("../../../web/node-pkg/world_wasm.js");

const text = fs.readFileSync(path.join(__dirname, "..", "pack.data"), "utf8");
const world = new PreviewWorld(text);
world.tick(16666);
world.interact("player", "lab.orbital.airlock");
world.tick(16666);
world.interact("player", "lab.orbital.return_lift");
world.tick(16666);
assert.equal(JSON.parse(world.state()).state.zone_id, "zone.orbital");

for (let i = 0; i < 7600; i++) world.tick(16666);
world.interact("player", "lab.orbital.airlock");
world.tick(16666);
const state = JSON.parse(world.state());
const toma = state.state.entities.find((e) => e.persistent_id === "toma");
assert.ok(toma, "cached lower actor should return");
assert.equal(toma.behavior, "relay", "inactive zone schedule should advance to 20:00 behavior");
assert.ok(Math.abs(toma.transform.position[0] - 3) < 1.5, "inactive actor should move toward target");
console.log("orbital inactive zone PASS: schedule/behavior advances off-screen");
