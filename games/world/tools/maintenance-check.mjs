#!/usr/bin/env node
// RefuWorld maintenance health check.
// fast: docs/links/changelog/layers. full: M1 + M2 + browser + ORBITAL playthrough.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
const REPO = resolve(ROOT, "../..");
const FULL = process.argv.includes("--full");
const OUT = join(ROOT, "dist/maintenance");
mkdirSync(OUT, { recursive: true });
const checks = [];
const started = Date.now();

function run(id, label, command, args, opts = {}) {
  const t0 = Date.now();
  const result = spawnSync(command, args, {
    cwd: opts.cwd ?? ROOT,
    encoding: "utf8",
    timeout: opts.timeout ?? 600000,
    env: { ...process.env, ...(opts.env ?? {}), NO_COLOR: "1" },
    maxBuffer: 32 * 1024 * 1024,
  });
  const duration_ms = Date.now() - t0;
  const output = `${result.stdout ?? ""}${result.stderr ?? ""}`.trim();
  const ok = result.status === 0;
  checks.push({
    id, label, ok, duration_ms,
    status: ok ? "PASS" : "FAIL",
    detail: ok ? "exit 0" : `exit ${result.status ?? "timeout"}${result.error ? ` · ${result.error.message}` : ""}`,
    tail: output.split("\n").slice(-12).join("\n"),
  });
  process.stderr.write(`${ok ? "PASS" : "FAIL"} ${label} (${duration_ms}ms)\n`);
  return ok;
}

function exists(id, label, path) {
  const ok = existsSync(path);
  checks.push({ id, label, ok, duration_ms: 0, status: ok ? "PASS" : "FAIL", detail: ok ? "exists" : "missing", tail: "" });
  process.stderr.write(`${ok ? "PASS" : "FAIL"} ${label}\n`);
  return ok;
}

// Environment
checks.push({
  id: "env", label: "Toolchain / repo", ok: true, duration_ms: 0, status: "INFO",
  detail: `${process.version} · ${spawnSync("cargo", ["--version"], { encoding: "utf8" }).stdout?.trim() ?? "cargo missing"}`,
  tail: "",
});

exists("doc_maintenance", "maintenance whitepaper", join(ROOT, "docs/20_全生命周期维保方案.md"));
exists("doc_baseline", "maintenance baseline", join(ROOT, "docs/maintenance/2026-11-30-baseline.md"));
exists("log_world", "world CHANGELOG", join(ROOT, "CHANGELOG.md"));
exists("log_orbital", "ORBITAL CHANGELOG", join(ROOT, "lab/orbital-commons/CHANGELOG.md"));
exists("log_tetris", "NEON DRIFT CHANGELOG", join(ROOT, "lab/tetris/CHANGELOG.md"));
exists("todo_world", "world TODO", join(ROOT, "TODO.md"));
exists("todo_orbital", "ORBITAL TODO", join(ROOT, "lab/orbital-commons/TODO.md"));

run("changelog_world", "CHANGELOG · world", process.execPath, [
  join(REPO, "tools/check_changelog.ts"), "--file", join(ROOT, "CHANGELOG.md"), "--tag-prefix", "world-v",
], { cwd: REPO });
run("changelog_orbital", "CHANGELOG · ORBITAL", process.execPath, [
  join(REPO, "tools/check_changelog.ts"), "--file", join(ROOT, "lab/orbital-commons/CHANGELOG.md"), "--tag-prefix", "world-v",
], { cwd: REPO });
run("changelog_tetris", "CHANGELOG · NEON DRIFT", process.execPath, [
  join(REPO, "tools/check_changelog.ts"), "--file", join(ROOT, "lab/tetris/CHANGELOG.md"), "--tag-prefix", "world-v",
], { cwd: REPO });

const mdFiles = spawnSync("git", ["ls-files", "*.md"], { cwd: REPO, encoding: "utf8" }).stdout
  .trim().split("\n").filter(Boolean);
run("links", "Markdown links", process.execPath, [join(REPO, "tools/check_links.ts"), "--files", ...mdFiles], { cwd: REPO });
run("layers", "L0–L5 import boundaries", process.execPath, [join(ROOT, "test/check_layers.mjs")]);

if (FULL) {
  run("m1", "M1 core/content/editor/5k", "bash", [join(ROOT, "test/run_m1.sh")], { timeout: 900000 });
  run("m2", "M2 Godot adapter/budget", "bash", [join(ROOT, "godot/test.sh")], { timeout: 900000 });
  run("browser", "Browser runtime (L0–L5/ORBITAL/2D/2.5D/3D)", process.execPath, [join(ROOT, "web/test_browser_runtime.mjs")], { timeout: 600000 });
  run("playthrough", "ORBITAL playthrough", process.execPath, [join(ROOT, "web/test_orbital_playthrough.mjs")], { timeout: 300000 });
}

const failed = checks.filter((c) => c.status === "FAIL");
const ran = checks.filter((c) => c.status !== "INFO");
// Lightweight health score: checks are equally weighted; full mode includes runtime gates.
const score = ran.length ? Math.round((ran.filter((c) => c.ok).length / ran.length) * 100) : 0;
const git = spawnSync("git", ["status", "--porcelain"], { cwd: REPO, encoding: "utf8" }).stdout.trim();
const head = spawnSync("git", ["rev-parse", "--short", "HEAD"], { cwd: REPO, encoding: "utf8" }).stdout.trim();
const mode = FULL ? "full" : "fast";
const generated = new Date().toISOString();
const report = {
  generated, mode, head, score, clean: git.length === 0, dirty_files: git ? git.split("\n").length : 0,
  duration_ms: Date.now() - started, checks,
};
writeFileSync(join(OUT, "latest.json"), JSON.stringify(report, null, 2) + "\n");

const rows = checks.map((c) => `| ${c.label} | ${c.status} | ${c.duration_ms} ms | ${c.detail.replace(/\|/g, "\\|")} |`).join("\n");
const md = `# RefuWorld maintenance report\n\n- generated: ${generated}\n- mode: ${mode}\n- HEAD: \`${head}\`\n- working tree: ${git ? `**dirty** (${git.split("\n").length} files)` : "clean"}\n- health score: **${score}/100**\n- duration: ${((Date.now() - started) / 1000).toFixed(1)}s\n\n| check | status | time | detail |\n| --- | --- | --- | --- |\n${rows}\n\n${failed.length ? `## Failures\n\n${failed.map((f) => `### ${f.label}\n\n\`\`\`\n${f.tail}\n\`\`\``).join("\n\n")}\n` : "## Failures\n\nNone.\n"}\n`;
writeFileSync(join(OUT, "latest.md"), md);
console.log(`maintenance ${mode}: ${failed.length ? "FAIL" : "PASS"} · score ${score}/100 · ${checks.length} checks · ${((Date.now() - started) / 1000).toFixed(1)}s`);
console.log(`report: ${join(OUT, "latest.md")}`);
if (failed.length) {
  for (const f of failed) console.error(`\n[${f.label}]\n${f.tail}`);
  process.exitCode = 1;
}
