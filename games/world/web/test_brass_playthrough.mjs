#!/usr/bin/env node
// Real-browser BRASS HOLLOW flow: 12 days, event choice, ending, save/reload/continue.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const ROOT = resolve(import.meta.dirname, "..");
const PORT = 8792;
const TAB_PORT = 9250;
const chromeBin = [process.env.CHROME_BIN, "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/usr/bin/google-chrome", "/usr/bin/chromium"].filter(Boolean).find((p) => existsSync(p));
if (!chromeBin) { console.error("brass playthrough: Chrome not found"); process.exit(2); }
const server = spawn("node", [join(ROOT, "tools/serve-web.mjs"), "--port", String(PORT)], { cwd: ROOT, stdio: "ignore" });
const profile = mkdtempSync(join(tmpdir(), "brass-play-"));
const chrome = spawn(chromeBin, ["--headless=new", "--no-sandbox", "--disable-dev-shm-usage", "--use-gl=angle", "--use-angle=swiftshader", `--remote-debugging-port=${TAB_PORT}`, `--user-data-dir=${profile}`, "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
let chromeErr = ""; chrome.stderr.on("data", (c) => { chromeErr += c; });
async function waitFor(url, attempts = 100) { for (let i = 0; i < attempts; i++) { try { const r = await fetch(url); if (r.ok) return; } catch {} await sleep(100); } throw new Error(`timeout ${url}`); }
let ws, nextId = 0; const pending = new Map(); const errors = [];
const send = (method, params = {}) => new Promise((resolvePromise, reject) => { const id = ++nextId; pending.set(id, { resolvePromise, reject }); ws.send(JSON.stringify({ id, method, params })); setTimeout(() => { if (pending.has(id)) { pending.delete(id); reject(new Error(`CDP timeout ${method}`)); } }, 15000); });
const evaluate = async (expression) => { const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.text ?? "evaluate failed"); return r.result?.value; };
const waitExpr = async (expression, attempts = 100) => { for (let i = 0; i < attempts; i++) { try { if (await evaluate(expression)) return; } catch {} await sleep(100); } throw new Error(`timeout ${expression}`); };
try {
  await waitFor(`http://127.0.0.1:${PORT}/lab/brass-hollow/index.html`);
  await waitFor(`http://127.0.0.1:${TAB_PORT}/json/version`);
  const pages = await (await fetch(`http://127.0.0.1:${TAB_PORT}/json/list`)).json();
  const page = pages.find((p) => p.type === "page");
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) { const p = pending.get(msg.id); pending.delete(msg.id); if (msg.error) p.reject(new Error(msg.error.message)); else p.resolvePromise(msg.result ?? {}); return; }
    if (msg.method === "Runtime.exceptionThrown") errors.push(msg.params.exceptionDetails?.exception?.description ?? msg.params.exceptionDetails?.text ?? "exception");
    if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error") errors.push(msg.params.args?.map((a) => a.value ?? a.description ?? "").join(" "));
  };
  await send("Runtime.enable"); await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await send("Page.navigate", { url: `http://127.0.0.1:${PORT}/lab/brass-hollow/index.html?test=1` });
  await sleep(1200);
  await evaluate("localStorage.clear(); location.reload();");
  await waitExpr("window.__BRASS_READY__ === true && !!window.__BRASS_TEST__");
  await evaluate("document.getElementById('start').click()");
  await sleep(500);
  if (!(await evaluate("window.__BRASS_TEST__.day() === 1"))) throw new Error("new game did not start at day 1");
  for (let d = 1; d <= 12; d++) {
    await evaluate("window.__BRASS_TEST__.runDay()");
    await sleep(160);
    const eventVisible = await evaluate("!document.getElementById('event-screen').hidden");
    if (eventVisible) {
      await evaluate("document.querySelector('[data-event-choice]')?.click()");
      await sleep(240);
    }
  }
  const end = await evaluate("({ hidden: document.getElementById('end-screen').hidden, title: document.getElementById('end-title').textContent, stats: document.getElementById('end-stats').textContent })");
  if (end.hidden || !end.title || end.title === "—") throw new Error(`ending missing: ${JSON.stringify(end)}`);
  await evaluate("window.__BRASS_TEST__.saveGame(false)");
  const before = await evaluate("window.__BRASS_TEST__.state()?.tick");
  await send("Page.reload");
  await waitExpr("window.__BRASS_READY__ === true && !document.getElementById('continue').hidden");
  await evaluate("document.getElementById('continue').click()");
  await sleep(700);
  const endAfter = await evaluate("({ hidden: document.getElementById('end-screen').hidden, day: window.__BRASS_TEST__.day(), tick: window.__BRASS_TEST__.state()?.tick })");
  if (endAfter.day !== 12 || endAfter.hidden) throw new Error(`continue did not restore final state: ${JSON.stringify(endAfter)}`);
  if (!(await evaluate("document.getElementById('end-screen').hidden === false"))) throw new Error("final ending not restored");
  if (endAfter.tick < before) throw new Error("tick regressed after load");
  if (errors.length) throw new Error(errors.slice(-3).join("\n"));
  console.log(`BRASS PLAYTHROUGH PASS: 12 days, ending="${end.title}", continue day=${endAfter.day}, tick=${endAfter.tick}`);
} catch (error) {
  console.error("BRASS PLAYTHROUGH FAIL:", error.message);
  if (chromeErr) console.error(chromeErr.slice(-400));
  process.exitCode = 1;
} finally {
  try { ws?.close(); } catch {}
  chrome.kill("SIGKILL"); server.kill("SIGKILL"); rmSync(profile, { recursive: true, force: true });
}
