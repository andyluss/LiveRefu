const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { PreviewWorld } = require("../../../web/node-pkg/world_wasm.js");

const packText = fs.readFileSync(path.join(__dirname, "..", "pack.data"), "utf8");
const pack = JSON.parse(packText);
assert.equal(pack.manifest.id, "lab.orbital");
assert.equal(Object.keys(pack.schedules).length, 4);
assert.equal(Object.keys(pack.actors).length, 5);
assert.ok(pack.world.social && pack.world.systems);
assert.ok(pack.quests["quest.orbital.dock_ledger"]);
assert.ok(pack.quests["quest.orbital.accords"]);
assert.ok(pack.zones["zone.orbital.lower"]);
assert.equal(Object.keys(pack.world.social.factions).length, 4);
const world = new PreviewWorld(packText);
world.tick(16666);
const first = JSON.parse(world.state());
assert.equal(first.state.quests["quest.orbital.long_night"].active, true);

for (const id of ["lab.orbital.mara", "lab.orbital.ivo", "lab.orbital.sana"]) {
  world.talk("player", id);
  world.tick(16666);
  const state = JSON.parse(world.state());
  const dialogue = state.events?.filter?.((e) => e.kind === "dialogue_started") ?? [];
}
world.talk("player", "lab.orbital.mara");
world.tick(16666);
let state = JSON.parse(world.state());
world.choose_dialogue("dialogue.mara", "intro", 0);
world.tick(16666);
world.interact("player", "lab.orbital.power");
world.tick(16666);
world.interact("player", "lab.orbital.water");
world.tick(16666);
world.set_system_policy("commons");
world.tick(16666);
world.tick(16666);
state = JSON.parse(world.state());
assert.equal(state.state.flags["flag.orbital.power"], true);
assert.equal(state.state.flags["flag.orbital.water"], true);
assert.equal(state.state.flags["flag.orbital.outcome.commons"], true);
assert.equal(state.state.flags["flag.orbital.resolved"], true);
assert.equal(state.state.quests["quest.orbital.long_night"].completed, true);
console.log("orbital wasm PASS");
