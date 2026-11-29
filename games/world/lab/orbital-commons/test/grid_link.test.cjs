const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { PreviewWorld } = require("../../../web/node-pkg/world_wasm.js");

const text = fs.readFileSync(path.join(__dirname, "..", "pack.data"), "utf8");
const world = new PreviewWorld(text);
for (let i = 0; i < 1801; i++) world.tick(16666);
let state = JSON.parse(world.state());
assert.ok(state.state.grid_links["zone.orbital>zone.orbital.lower"].offline);
world.command(JSON.stringify({ op: "transfer_resource", from_zone: "zone.orbital", to_zone: "zone.orbital.lower", resource: "power", amount: 5 }));
world.tick(16666);
assert.ok(JSON.parse(world.poll_events()).some((e) => e.kind === "command_rejected"));
for (let i = 0; i < 301; i++) world.tick(16666);
world.command(JSON.stringify({ op: "transfer_resource", from_zone: "zone.orbital", to_zone: "zone.orbital.lower", resource: "power", amount: 5 }));
world.tick(16666);
state = JSON.parse(world.state());
assert.ok(state.state.zone_grids["zone.orbital.lower"].battery_kwh > 0);
console.log("orbital link PASS: fault blocks dispatch, recovery restores it");
