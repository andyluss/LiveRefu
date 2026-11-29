#!/usr/bin/env node
// Real-browser ORBITAL COMMONS playthrough: start policy, ending, next cycle, reload/continue.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const ROOT = resolve(import.meta.dirname, "..");
const PORT = 8790;
const TAB_PORT = 9233;
const CANDIDATES = [
  process.env.CHROME_BIN,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
].filter(Boolean);
const chromeBin = CANDIDATES.find((p) => existsSync(p));
if (!chromeBin) { console.error("playthrough: Chrome not found; set CHROME_BIN"); process.exit(2); }

const server = spawn("node", [join(ROOT, "tools/serve-web.mjs"), "--port", String(PORT)], { cwd: ROOT, stdio: "ignore" });
const profile = mkdtempSync(join(tmpdir(), "refuworld-orbital-"));
const chrome = spawn(chromeBin, [
  "--headless=new", "--no-sandbox", "--disable-dev-shm-usage", "--use-gl=angle", "--use-angle=swiftshader",
  `--remote-debugging-port=${TAB_PORT}`, `--user-data-dir=${profile}`, "about:blank",
], { stdio: ["ignore", "ignore", "pipe"] });
let chromeErr = ""; chrome.stderr.on("data", (c) => { chromeErr += c; });

async function waitFor(url, attempts = 100) {
  for (let i = 0; i < attempts; i++) {
    try { const r = await fetch(url); if (r.ok) return; } catch {}
    await sleep(100);
  }
  throw new Error(`timeout waiting for ${url}`);
}
let ws; let nextId = 0; const pending = new Map(); const errors = [];
function send(method, params = {}) {
  return new Promise((resolvePromise, reject) => {
    const id = ++nextId; pending.set(id, { resolvePromise, reject });
    ws.send(JSON.stringify({ id, method, params }));
    setTimeout(() => { if (pending.has(id)) { pending.delete(id); reject(new Error(`CDP timeout ${method}`)); } }, 15000);
  });
}
async function evaluate(expression) {
  const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.text ?? "evaluate failed");
  return r.result?.value;
}
async function waitForExpr(expression, attempts = 100) {
  for (let i = 0; i < attempts; i++) {
    try { if (await evaluate(expression)) return; } catch {}
    await sleep(100);
  }
  throw new Error(`timeout waiting for ${expression}`);
}
try {
  await waitFor(`http://127.0.0.1:${PORT}/lab/orbital-commons/index.html`);
  await waitFor(`http://127.0.0.1:${TAB_PORT}/json/version`);
  const pages = await (await fetch(`http://127.0.0.1:${TAB_PORT}/json/list`)).json();
  const page = pages.find((p) => p.type === "page");
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      const p = pending.get(msg.id); pending.delete(msg.id);
      if (msg.error) p.reject(new Error(msg.error.message)); else p.resolvePromise(msg.result ?? {});
      return;
    }
    if (msg.method === "Runtime.exceptionThrown") errors.push(msg.params.exceptionDetails?.exception?.description ?? msg.params.exceptionDetails?.text ?? "exception");
    if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error") errors.push(msg.params.args?.map((a) => a.value ?? a.description ?? "").join(" "));
  };
  await send("Runtime.enable"); await send("Page.enable"); await send("Log.enable");

  await send("Page.navigate", { url: `http://127.0.0.1:${PORT}/lab/orbital-commons/index.html?test=1` });
  await sleep(1200);
  await evaluate("localStorage.clear(); location.reload();");
  await waitForExpr("window.__ORBITAL_READY__ === true && !!window.__ORBITAL_TEST__");
  await waitForExpr("document.getElementById('start-policy-select').options.length === 5");

  await evaluate("document.getElementById('start-policy-select').value='commons'; document.getElementById('start-policy-select').dispatchEvent(new Event('change')); document.getElementById('start').click()");
  await sleep(500);
  let state = await evaluate("window.__ORBITAL_TEST__.state()");
  const startBattery = state?.zone_grids?.["zone.orbital"]?.battery_kwh;
  if (!state || state.systems?.policy !== "commons") throw new Error(`start policy missing: ${JSON.stringify(state?.systems)}`);
  if (!(await evaluate("document.getElementById('start-screen').hidden"))) throw new Error("start screen still visible");

  await evaluate("window.__ORBITAL_TEST__.finish('commons')");
  await waitForExpr("!document.getElementById('end-screen').hidden");
  const title = await evaluate("document.getElementById('end-title').textContent");
  if (!title || title === "—") throw new Error("empty ending title");
  await evaluate("document.getElementById('next-policy-select').value='profit'; document.getElementById('next-policy-select').dispatchEvent(new Event('change'))");
  await evaluate("document.getElementById('next-cycle').click()");
  await sleep(700);
  state = await evaluate("window.__ORBITAL_TEST__.state()");
  const cycle = await evaluate("window.__ORBITAL_TEST__.cycle()");
  if (cycle !== 2) throw new Error(`cycle expected 2, got ${cycle}`);
  if (state?.systems?.policy !== "profit") throw new Error(`next policy expected profit, got ${state?.systems?.policy}`);
  if (!(state?.zone_grids?.["zone.orbital"]?.battery_kwh < startBattery)) throw new Error("cross-cycle resource pressure did not reduce local battery");
  if (!String(await evaluate("document.getElementById('network').textContent")).includes("GRID")) throw new Error("network panel missing");

  await evaluate("window.__ORBITAL_TEST__.save()");
  const tickBefore = state?.tick ?? 0;
  await send("Page.reload");
  await waitForExpr("window.__ORBITAL_READY__ === true && !document.getElementById('continue').hidden");
  await evaluate("document.getElementById('continue').click()");
  await sleep(700);
  state = await evaluate("window.__ORBITAL_TEST__.state()");
  if (!state || state.tick < tickBefore) throw new Error(`continue did not restore state: ${state?.tick} < ${tickBefore}`);
  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await sleep(500);
  const mobile = await evaluate("({ sw: document.documentElement.scrollWidth, iw: innerWidth, network: document.getElementById('network').textContent.includes('GRID') })");
  if (mobile.sw > mobile.iw + 2) throw new Error(`mobile horizontal overflow: ${mobile.sw} > ${mobile.iw}`);
  if (!mobile.network) throw new Error("mobile network panel missing");
  if (errors.length) throw new Error(errors.slice(-3).join("\n"));
  console.log(`ORBITAL PLAYTHROUGH PASS: start=commons end="${title}" cycle=${cycle} policy=profit reload tick=${state.tick}`);
} catch (error) {
  console.error("ORBITAL PLAYTHROUGH FAIL:", error.message);
  if (chromeErr) console.error(chromeErr.slice(-500));
  process.exitCode = 1;
} finally {
  try { ws?.close(); } catch {}
  chrome.kill("SIGKILL"); server.kill("SIGKILL");
  rmSync(profile, { recursive: true, force: true });
}
