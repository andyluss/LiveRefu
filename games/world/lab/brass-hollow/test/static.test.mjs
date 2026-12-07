import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";

const here = path.dirname(new URL(import.meta.url).pathname);
const html = fs.readFileSync(path.join(here, "..", "index.html"), "utf8");
const js = fs.readFileSync(path.join(here, "..", "game.js"), "utf8");
const pack = JSON.parse(fs.readFileSync(path.join(here, "..", "pack.data"), "utf8"));

assert.match(html, /BRASS HOLLOW/);
assert.match(html, /id="scene"/);
assert.match(html, /id="run-day"/);
assert.match(html, /data-policy="profit"/);
assert.match(js, /MAX_DAYS = 12/);
assert.match(js, /adjust_stock/);
assert.match(js, /save_state|load_state/);
assert.equal(Object.keys(pack.actors).length, 4);
assert.equal(Object.keys(pack.zones).length, 2);
assert.equal(Object.keys(pack.scripts).length, 1);
assert.ok(pack.zones["zone.brass"]);
assert.ok(pack.world.stocks.coal >= 30);
assert.equal(Object.keys(pack.quests).length, 5);
assert.equal(Object.keys(pack.dialogues).length, 4);
console.log("brass hollow static PASS");
