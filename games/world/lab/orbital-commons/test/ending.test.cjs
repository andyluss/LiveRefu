const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { PreviewWorld } = require("../../../web/node-pkg/world_wasm.js");

const text = fs.readFileSync(path.join(__dirname, "..", "pack.data"), "utf8");
const world = new PreviewWorld(text);
world.tick(16666);
let state = JSON.parse(world.state());
assert.ok(state.state.ending);
assert.ok(["典范", "稳定", "维持", "失衡"].includes(state.state.ending.grade));
const score = state.state.ending.score_milli;
const saved = world.save_state();
const restored = new PreviewWorld(text);
restored.load_state(saved);
const restoredState = JSON.parse(restored.state());
assert.equal(restoredState.state.ending.score_milli, score);
console.log("orbital ending PASS: core ending score/grade snapshot");
