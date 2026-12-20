#!/usr/bin/env node
// 单页截图 / 页面自检（Chrome Headless + CDP，无第三方依赖）。
// 用法：node scripts/shot.mjs --out screenshots/01-title.png [--url http://127.0.0.1:8804/] [--width 1440 --height 900] [--wait 5000] [--eval "js"] [--postwait 700]
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { tmpdir } from 'node:os';

const ROOT = resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
function arg(name, fallback) { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : fallback; }
const chromePath = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const url = arg('url', 'http://127.0.0.1:8804/');
let out = arg('out', '.tmp/shot.png');
if (!out.startsWith('/')) out = resolve(ROOT, out);
const width = Number(arg('width', 1440));
const height = Number(arg('height', 900));
const wait = Number(arg('wait', 5500));
const dsf = Number(arg('dsf', 1));
const evalJs = arg('eval', null);
const postwait = Number(arg('postwait', 700));
const mobile = width < 700;
const port = 9440 + Math.floor(Math.random() * 90);
const profile = resolve(tmpdir(), `qilan-shot-${process.pid}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(dirname(out), { recursive: true });
rmSync(profile, { recursive: true, force: true });

const proc = spawn(chromePath, [
  '--headless=new', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
  '--disable-background-networking', '--disable-component-update', '--disable-sync', '--disable-extensions',
  '--force-color-profile=srgb', '--enable-unsafe-swiftshader', '--allow-file-access-from-files',
  '--autoplay-policy=no-user-gesture-required', '--mute-audio',
  `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, `--window-size=${width},${height}`, 'about:blank',
], { stdio: ['ignore', 'ignore', 'pipe'] });
let errBuf = '';
proc.stderr.on('data', (d) => { errBuf += d.toString(); });

let ws; let seq = 0; const pending = new Map(); const errors = []; const logs = [];
function send(method, params = {}) {
  return new Promise((res, rej) => {
    const id = ++seq; pending.set(id, { res, rej });
    ws.send(JSON.stringify({ id, method, params }));
    setTimeout(() => { if (pending.has(id)) { pending.delete(id); rej(new Error('CDP timeout: ' + method)); } }, 60000);
  });
}
async function evaluate(expression) {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result?.value;
}
async function main() {
  let info = null;
  for (let i = 0; i < 100; i++) {
    try { info = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); break; } catch { await sleep(150); }
  }
  if (!info) throw new Error('Chrome 未能启动: ' + errBuf.slice(-800));
  const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) {
      const p = pending.get(m.id); pending.delete(m.id);
      if (m.error) p.rej(new Error(m.error.message)); else p.res(m.result);
    } else if (m.method === 'Runtime.consoleAPICalled') {
      const txt = (m.params.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
      logs.push(`${m.params.type}: ${txt}`);
      if (m.params.type === 'error') errors.push(txt);
    } else if (m.method === 'Runtime.exceptionThrown') {
      errors.push('EXC: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
    } else if (m.method === 'Log.entryAdded') {
      if (m.params.entry.level === 'error') errors.push('LOG: ' + m.params.entry.text);
    }
  };
  await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable');
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: dsf, mobile });
  if (mobile) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
  await send('Page.navigate', { url });
  await sleep(wait);
  if (evalJs) {
    try {
      const v = await evaluate(evalJs);
      console.log('EVAL:', typeof v === 'string' ? v : JSON.stringify(v));
    } catch (e) { console.log('EVAL ERROR:', e.message); }
    await sleep(postwait);
  }
  const title = await send('Runtime.evaluate', { expression: 'document.title', returnByValue: true });
  const dims = await send('Runtime.evaluate', { expression: 'JSON.stringify({ w: innerWidth, h: innerHeight, sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, screen: document.body.dataset.screen || null, qilan: !!window.__QILAN__ })', returnByValue: true });
  const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  writeFileSync(out, Buffer.from(shot.data, 'base64'));
  console.log(JSON.stringify({ out, title: title.result?.value, dims: JSON.parse(dims.result?.value || '{}'), errors, logs: logs.slice(-14) }, null, 2));
  proc.kill('SIGKILL');
  try { rmSync(profile, { recursive: true, force: true }); } catch { /* ignore */ }
  try { ws.close(); } catch { /* ignore */ }
  if (errors.length) process.exitCode = 2;
  setTimeout(() => process.exit(process.exitCode || 0), 80);
}
main().catch((e) => { console.error(e); proc.kill('SIGKILL'); process.exitCode = 1; setTimeout(() => process.exit(1), 80); });
