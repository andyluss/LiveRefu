const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { PreviewWorld } = require("../../../web/node-pkg/world_wasm.js");

const packText = fs.readFileSync(path.join(__dirname, "..", "pack.data"), "utf8");
const world = new PreviewWorld(packText);
world.tick(16666);
world.talk("player", "lab.orbital.mara");
world.tick(16666);
// Fault arm is scheduled from the first script event; advance to 18:45.
for (let i = 0; i < 2800; i++) world.tick(16666);
let state = JSON.parse(world.state());
assert.equal(state.state.flags["flag.orbital.fault.coolant"], true);
assert.ok(state.state.social.factions["faction.ringworks"].trust < 0, "ringworks should lose trust on coolant fault");
assert.ok(state.state.social.factions["faction.commons"].trust > 0, "commons should gain sympathy");

world.interact("player", "lab.orbital.coolant");
world.tick(16666);
world.tick(16666);
state = JSON.parse(world.state());
assert.equal(state.state.flags["flag.orbital.fault.coolant"], false);
assert.equal(state.state.flags["flag.orbital.fault.coolant_fixed"], true);
assert.ok(state.state.social.factions["faction.ringworks"].trust > 0, "repair should restore ringworks trust");
console.log("orbital factions PASS: fault/recovery changes L4 trust");
