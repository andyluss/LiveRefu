const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { PreviewWorld } = require("../../../web/node-pkg/world_wasm.js");

const text = fs.readFileSync(path.join(__dirname, "..", "pack.data"), "utf8");
const world = new PreviewWorld(text);
world.tick(16666);
const before = JSON.parse(world.state()).state.zone_grids;
world.command(JSON.stringify({ op: "transfer_resource", from_zone: "zone.orbital", to_zone: "zone.orbital.lower", resource: "power", amount: 5 }));
world.tick(16666);
let state = JSON.parse(world.state());
assert.ok(state.state.zone_grids["zone.orbital"].battery_kwh < before["zone.orbital"].battery_kwh);
assert.ok(state.state.zone_grids["zone.orbital.lower"].battery_kwh > before["zone.orbital.lower"].battery_kwh);
assert.ok(JSON.parse(world.poll_events()).some((e) => e.kind === "resource_transferred"));

const auto = new PreviewWorld(text);
auto.tick(16666);
auto.set_system_policy("commons");
for (let i = 0; i < 601; i++) auto.tick(16666);
const events = JSON.parse(auto.poll_events());
const autoEvent = events.find((e) => e.kind === "resource_transferred" && e.data.automatic);
assert.ok(autoEvent, "commons should auto-dispatch");
assert.ok(autoEvent.data.factions.length > 0, "auto dispatch should move faction trust");
const autoState = JSON.parse(auto.state());
assert.ok(autoState.state.social.factions["faction.commons"].trust > 0);
console.log("orbital transfer PASS: manual + commons auto dispatch + L4 trust");
