import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const html = readFileSync(join(ROOT, "index.html"), "utf8");
const js = readFileSync(join(ROOT, "game.js"), "utf8");
const css = readFileSync(join(ROOT, "game.css"), "utf8");
for (const file of ["index.html", "game.js", "game.css", "pack.data", "docs/GAME_DESIGN.md", "build.sh", "content/pack.json"]) {
  assert.ok(existsSync(join(ROOT, file)), `${file} missing`);
}
assert.ok(html.includes("ORBITAL COMMONS"));
assert.ok(html.includes('data-theme-choice="system"'));
assert.ok(!/https?:\/\//.test(html), "no external runtime assets");
assert.ok(js.includes("world.set_system_policy") && js.includes("world.choose_dialogue"));
assert.ok(html.includes('id="save"') && html.includes('id="continue"') && html.includes('id="next-cycle"'));
assert.ok(js.includes("save_state") && js.includes("load_state") && js.includes("localStorage.setItem(SAVE_KEY"));
assert.ok(js.includes("world.social_action") && js.includes("world.talk"));
assert.ok(css.includes("@media print"));
console.log("orbital static PASS");
