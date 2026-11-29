const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { PreviewWorld } = require("../../../web/node-pkg/world_wasm.js");

const text = fs.readFileSync(path.join(__dirname, "..", "pack.data"), "utf8");
const world = new PreviewWorld(text);
for (let i = 0; i < 1800; i++) world.tick(16666);
let state = JSON.parse(world.state());
const condition = state.state.zone_conditions?.["zone.orbital"];
assert.ok(condition, "brownout zone condition should exist");
assert.equal(condition.event, "brownout");
assert.equal(condition.facilities_offline, true);
const actor = state.state.entities.find((e) => e.persistent_id === "mara");
assert.equal(actor.behavior, "shelter");

const eventsBefore = JSON.parse(world.poll_events()).length;
world.interact("player", "lab.orbital.vent");
world.tick(16666);
state = JSON.parse(world.state());
const events = JSON.parse(world.poll_events());
assert.ok(events.some((e) => e.kind === "command_rejected"), "offline interaction should be rejected");
assert.ok(eventsBefore >= 0);
console.log("orbital condition PASS: brownout shelters NPCs and disables facilities");
