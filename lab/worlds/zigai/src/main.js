// 《紫垓 · 环外长夜》前端总控：屏幕切换、HUD、输入、弹层、星图、存档与主循环。
// 模拟逻辑全部在 src/sim/*；此文件只协调 DOM/3D/输入，不修改规则。

import {
  BALANCE, BUILDINGS, UNITS, RESOURCES, RESOURCE_ORDER, WATCH_META,
} from './content/defs.js';
import { FACTIONS, FACTION_ORDER, PLAYER, TRUST_THRESHOLDS } from './content/factions.js';
import { DISTRICTS, CONTESTED_DISTRICTS, DISTRICT_BONUS } from './content/districts.js';
import { SITES, SITE_BY_ID, SITE_KIND_GLYPH, SITE_TIERS } from './content/sites.js';
import { ORIGINS, ORIGIN_BY_ID } from './content/origins.js';
import { ORDERS, ORDER_BY_ID } from './content/orders.js';
import { TECHS, TECH_BY_ID, TECH_BRANCHES } from './content/techs.js';
import { ENDINGS } from './content/endings.js';
import { MAP, tileAt, nodeAt, hexToWorld, worldToHex, isPassable } from './sim/board.js';
import { hexDistance, hexesInRange } from './sim/hex.js';
import {
  getDerived, getMods, hasTech, marketQuote, orderCost, canResearch,
  getBuildingCost, getUnitCost, trade, blackSell, useOrder, startResearch,
} from './sim/economy.js';
import {
  canPlaceBuilding, placeBuilding, demolishBuilding, trainUnit, cancelTraining,
  orderMove, orderAttack, orderStop, getPlayerUnits, findUnit,
} from './sim/combat.js';
import {
  startSurvey, startClaim, startTransfer, cancelSiteAction,
  expeditionSlots, activeExpeditions,
} from './sim/starMap.js';
import { fulfillContract, procurementQuote, PROCUREMENT_MODES } from './sim/contracts.js';
import {
  currentEvent, resolveEvent, advanceWatch, requestFinishWatch, endingProgress,
} from './sim/campaign.js';
import { createGame, tick, serializeState, deserializeState } from './sim/game.js';
import { createAudio } from './game/audio.js';
import {
  topbarHtml, railHtml, defaultSideHtml, buildPanelHtml, trainPanelHtml, techPanelHtml,
  marketPanelHtml, councilPanelHtml, selectionHtml, feedItemsHtml, PANEL_META,
} from './ui/hud.js';
import {
  eventModalHtml, reportModalHtml, endingScreenHtml, endingById, menuModalHtml,
  confirmModalHtml, starShellHtml, starSideHtml, starMetaInner, starDetailHtml,
  starListHtml,
} from './ui/overlays.js';
import { codexModalHtml, codexPageHtml, howtoHtml, originHtml } from './ui/codex.js';
import {
  esc, fmtNum, clockStr, timeLeft, factionName, resourceName, costChips,
  effectChipList, chipsHtml, watchMeta,
} from './ui/util.js';

// ── 常量与状态 ───────────────────────────────────────────────────────────

const SAVE_KEY = 'zigai-save-v1';
const LEDGER_KEY = 'zigai-ledger-v1';
const PANEL_FNS = {
  build: buildPanelHtml, train: trainPanelHtml, tech: techPanelHtml,
  market: marketPanelHtml, council: councilPanelHtml,
};

let state = null;
let titleScene = null;
let worldScene = null;
let starScene = null;
let worldPromise = null;
let starPromise = null;
let worldFailed = false;
let starFailed = false;
let titleFailed = false;
let lastFrame = performance.now();
let audio = null;

const ui = {
  screen: 'title',
  paused: false,
  speed: 1,
  panel: null,
  placingType: null,
  selectedUnits: [],
  selectedBuilding: null,
  selectedDistrict: null,
  inspect: null,
  hoverHex: null,
  ghostReason: '',
  modal: null,
  confirm: null,
  starOpen: false,
  starSelected: 'shuangji',
  starSig: '',
  starMetaAt: 0,
  tradeQty: 10,
  drag: null,
  middleDrag: null,
  keys: new Set(),
  lastNewsId: null,
  lastMinimapAt: 0,
  lastSaveAt: 0,
  lastHoverClient: null,
  originSelected: 'well',
  booted: false,
  ledger: [],
};

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

// ── 小工具 ────────────────────────────────────────────────────────────────

function readSave() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const payload = JSON.parse(raw);
    if (!payload || !payload.state) return null;
    const s = deserializeState(payload.state);
    if (!s) return null;
    return { ...payload, state: s };
  } catch { return null; }
}

function readLedger() {
  try {
    const v = JSON.parse(localStorage.getItem(LEDGER_KEY) || '[]');
    return Array.isArray(v) ? v.filter((x) => ENDINGS.some((e) => e.id === x)) : [];
  } catch { return []; }
}

function addLedger(id) {
  const led = readLedger();
  if (!led.includes(id)) { led.push(id); try { localStorage.setItem(LEDGER_KEY, JSON.stringify(led)); } catch { /* ignore */ } }
  ui.ledger = led;
  return led;
}

function saveGame() {
  if (!state) return;
  if (ui.screen !== 'game' && ui.screen !== 'ending') return;
  try {
    const payload = { v: 1, savedAt: Date.now(), state: JSON.parse(serializeState(state)) };
    localStorage.setItem(SAVE_KEY, JSON.stringify(payload));
    ui.lastSaveAt = performance.now();
  } catch { /* quota / private mode */ }
}

function clearSave() {
  try { localStorage.removeItem(SAVE_KEY); } catch { /* ignore */ }
}

function fmtSavedAt(ts) {
  if (!ts) return '刚刚';
  try {
    const d = new Date(ts);
    const now = new Date();
    const sameDay = d.toDateString() === now.toDateString();
    const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    return sameDay ? `今日 ${hm}` : `${d.getMonth() + 1} 月 ${d.getDate()} 日 ${hm}`;
  } catch { return '刚刚'; }
}

function showToast(text, tone = 'info', ms = 3200) {
  const root = $('#toast-root');
  if (!root || !text) return;
  const el = document.createElement('div');
  el.className = `toast toast-${tone}`;
  el.textContent = text;
  root.appendChild(el);
  while (root.children.length > 4) root.firstElementChild?.remove();
  requestAnimationFrame(() => el.classList.add('is-in'));
  setTimeout(() => {
    el.classList.remove('is-in');
    el.classList.add('is-out');
    setTimeout(() => el.remove(), 360);
  }, ms);
}

function hideHoverTip() {
  const el = $('#hover-tip'); if (el) el.hidden = true;
  ui.lastHoverClient = null;
}

// ── 屏幕与标题页 ──────────────────────────────────────────────────────────

const SCREEN_IDS = ['title-screen', 'origin-screen', 'game-screen', 'ending-screen'];

function clearToasts() {
  const root = $('#toast-root');
  if (root) root.innerHTML = '';
}

function showScreen(name) {
  ui.screen = name;
  document.body.dataset.screen = name;
  clearToasts();
  for (const id of SCREEN_IDS) {
    const el = document.getElementById(id);
    if (el) el.hidden = (id !== `${name}-screen`);
  }
  if (name === 'title') {
    titleScene?.setPaused?.(!!ui.modal);
    worldScene?.setPaused?.(true);
  } else if (name === 'game') {
    titleScene?.setPaused?.(true);
    worldScene?.setPaused?.(ui.paused);
  } else {
    titleScene?.setPaused?.(true);
    worldScene?.setPaused?.(true);
  }
}

function updateTitleMeta() {
  const save = readSave();
  const ledger = readLedger();
  ui.ledger = ledger;
  const ledgerEl = $('#title-ledger'); if (ledgerEl) ledgerEl.textContent = `灯谱 ${ledger.length} / 8`;
  const label = $('#btn-primary-label');
  const btnNew = $('#btn-new');
  const hint = $('#title-save-hint');
  if (save) {
    const ended = save.state.phase === 'ended';
    if (label) label.textContent = ended ? '看上一回的终局' : '继续上回';
    if (btnNew) btnNew.hidden = false;
    if (hint) hint.textContent = `${ended ? '已终结' : '在途'}：第 ${save.state.watch} 更 · ${ORIGIN_BY_ID[save.state.origin]?.name || '执灯人'} · ${fmtSavedAt(save.savedAt)}`;
  } else {
    if (label) label.textContent = '接灯上任';
    if (btnNew) btnNew.hidden = true;
    if (hint) hint.textContent = '尚无在途的灯';
  }
  updateSoundUi();
}

function updateSoundUi() {
  const on = !!audio?.enabled;
  const titleLabel = $('#title-sound-label');
  if (titleLabel) titleLabel.textContent = on ? '声景 开' : '声景 关';
  $$('[data-sound-label]').forEach((el) => { el.textContent = on ? '开' : '关'; });
  $$('[data-action="toggle-sound"]').forEach((b) => b.setAttribute('aria-pressed', String(on)));
}

function showTitle() {
  closeModal({ silent: true });
  if (ui.starOpen) closeStarOverlay();
  clearSelection(false);
  ui.panel = null; ui.placingType = null; ui.paused = false;
  showScreen('title');
  updateTitleMeta();
  window.scrollTo(0, 0);
  audio?.setMood?.('title');
  hideHoverTip();
}

function openOrigin() {
  closeModal({ silent: true });
  if (ui.starOpen) closeStarOverlay();
  ui.originSelected = 'well';
  showScreen('origin');
  renderOrigin();
  audio?.setMood?.('title');
  const sc = $('#origin-screen'); if (sc) sc.scrollTop = 0;
}

function renderOrigin() {
  const inner = $('#origin-inner');
  if (!inner) return;
  const sc = $('#origin-screen');
  const top = sc?.scrollTop || 0;
  inner.innerHTML = originHtml(ui.originSelected);
  if (sc) sc.scrollTop = top;
}

async function startNewRun(originId) {
  closeModal({ silent: true });
  if (ui.starOpen) closeStarOverlay();
  state = createGame(originId);
  ui.ledger = readLedger();
  resetUiForRun();
  saveGame();
  await enterGameScreen();
}

function resetUiForRun() {
  ui.paused = false; ui.speed = 1; ui.panel = null; ui.placingType = null;
  ui.selectedUnits = []; ui.selectedBuilding = null; ui.selectedDistrict = null; ui.inspect = null;
  ui.hoverHex = null; ui.ghostReason = ''; ui.modal = null; ui.confirm = null;
  ui.starOpen = false; ui.starSelected = 'shuangji'; ui.starSig = ''; ui.starMetaAt = 0;
  ui.tradeQty = 10; ui.drag = null; ui.middleDrag = null; ui.keys.clear();
  ui.lastNewsId = null; ui.lastMinimapAt = 0; ui.lastSaveAt = 0;
  hideHoverTip();
  hideDragBox();
  const mr = $('#modal-root'); if (mr) mr.innerHTML = '';
}

async function enterGameScreen() {
  if (!state) return;
  showScreen('game');
  window.scrollTo(0, 0);
  initGameChrome();
  audio?.setMood?.('game');
  await ensureWorldScene();
  if (state.phase === 'ended') { showEndingScreen(); return; }
  if (worldScene) {
    try {
      worldScene.sync(state);
      if (typeof worldScene.resetCamera === 'function') worldScene.resetCamera();
      else worldScene.focusHex?.(MAP.home.c, MAP.home.r, true);
      applySceneView();
    } catch (err) { console.warn('[ZIGAI] world sync', err); }
  }
  if (state.phase === 'event') openEventModal();
  else if (state.phase === 'watchEnd') openReportModal();
  updateHudLive(performance.now());
  if (ui.lastNewsId === null) ui.lastNewsId = state.news[0]?.id || null;
}

async function loadSavedGame() {
  const save = readSave();
  if (!save) { showToast('没有找到可续的灯档。', 'error'); updateTitleMeta(); return; }
  state = save.state;
  ui.ledger = readLedger();
  resetUiForRun();
  if (state.phase === 'ended') {
    showEndingScreen();
  } else {
    await enterGameScreen();
    showToast(`已接回上回的长夜：第 ${state.watch} 更。`, 'info');
  }
}

function showEndingScreen() {
  if (!state?.ended) return;
  if (ui.starOpen) closeStarOverlay();
  closeModal({ silent: true });
  hideHoverTip();
  const ending = endingById(state.ended.endingId);
  const ledger = addLedger(ending.id);
  saveGame();
  const root = $('#ending-screen');
  if (root) root.innerHTML = endingScreenHtml(state, ending, ledger);
  showScreen('ending');
  window.scrollTo(0, 0);
  audio?.play?.('end');
  audio?.setMood?.('ending');
}

// ── 3D 场景加载（动态 import：标题页不必等沙盘/星图代码） ─────────────────

async function ensureTitleScene() {
  if (titleScene || titleFailed) return;
  const canvas = $('#title-canvas');
  if (!canvas) return;
  try {
    const mod = await import('./game/titleScene.js');
    titleScene = mod.createTitleScene(canvas);
    titleScene?.setPaused?.(ui.screen !== 'title' || !!ui.modal);
  } catch (err) {
    console.warn('[ZIGAI] title scene failed — using CSS fallback', err);
    titleFailed = true;
    const fb = $('#title-fallback'); if (fb) fb.hidden = false;
    canvas.style.display = 'none';
  }
}

async function ensureWorldScene() {
  if (worldScene) return worldScene;
  if (worldFailed) return null;
  if (worldPromise) return worldPromise;
  worldPromise = (async () => {
    try {
      const canvas = $('#world-canvas');
      if (!canvas) throw new Error('world-canvas missing');
      const mod = await import('./game/worldScene.js');
      const ws = mod.createWorldScene({ canvas, map: MAP });
      worldScene = ws;
      worldScene.resize?.();
      const fb = $('#world-fallback'); if (fb) fb.hidden = true;
      worldFailed = false;
      return ws;
    } catch (err) {
      console.warn('[ZIGAI] world scene failed — HUD only', err);
      worldFailed = true;
      const fb = $('#world-fallback'); if (fb) fb.hidden = false;
      return null;
    } finally { worldPromise = null; }
  })();
  return worldPromise;
}

async function ensureStarScene() {
  if (starScene) return starScene;
  if (starPromise) return starPromise;
  starPromise = (async () => {
    try {
      const canvas = $('#star-canvas');
      if (!canvas) throw new Error('star-canvas missing');
      const mod = await import('./game/starScene.js');
      const ss = mod.createStarScene(canvas, SITES);
      starScene = ss;
      const cb = (id) => {
        if (!state || !state.sites[id]?.revealed) return;
        ui.starSelected = id;
        renderStarSide();
        if (starScene) { try { starScene.sync(state, id); } catch { /* ignore */ } }
        updateStarLive();
      };
      if (typeof ss.setOnSelect === 'function') ss.setOnSelect(cb);
      else if ('onSelect' in ss) { try { ss.onSelect = cb; } catch { /* ignore */ } }
      ss.sync?.(state, ui.starSelected);
      starFailed = false;
      return ss;
    } catch (err) {
      console.warn('[ZIGAI] star scene failed — 2D/list fallback', err);
      starFailed = true;
      const fb = $('#star-map-fallback'); if (fb) fb.hidden = false;
      const c = $('#star-canvas'); if (c) c.style.display = 'none';
      return null;
    } finally { starPromise = null; }
  })();
  return starPromise;
}

// ── HUD：初始化、侧栏、选中、实时刷新 ───────────────────────────────────

function initGameChrome() {
  const tb = $('#topbar'); if (tb) tb.innerHTML = topbarHtml();
  renderRail();
  renderSelection();
  renderSidePanel();
  updatePlacementHint();
  updateHudLive(performance.now());
}

function renderRail() {
  const rail = $('#left-rail'); if (rail) rail.innerHTML = railHtml(ui);
}

function renderSidePanel({ keepScroll = false } = {}) {
  if (!state) return;
  const side = $('#side-panel'); if (!side) return;
  const oldBody = $('#sp-body');
  const scroll = keepScroll ? (oldBody?.scrollTop || 0) : 0;
  if (!ui.panel) side.innerHTML = defaultSideHtml(state);
  else {
    const fn = PANEL_FNS[ui.panel];
    side.innerHTML = fn ? fn(state, ui) : defaultSideHtml(state);
  }
  ui.lastNewsId = state.news[0]?.id || null;
  if (keepScroll) { const b = $('#sp-body'); if (b) b.scrollTop = scroll; }
  renderRail();
}

function togglePanel(panel) {
  if (!state) return;
  if (ui.panel === panel) { ui.panel = null; if (ui.placingType) cancelPlacement(); renderSidePanel(); applySceneView(); return; }
  ui.panel = panel;
  if (panel !== 'build' && ui.placingType) { ui.placingType = null; }
  renderSidePanel();
  applySceneView();
  updateHudLive(performance.now());
  audio?.play?.('click');
}

function closePanel() {
  if (ui.placingType) ui.placingType = null;
  ui.panel = null;
  renderSidePanel();
  renderSelection();
  applySceneView();
  updatePlacementHint();
  audio?.play?.('click');
}

function renderSelection() {
  const el = $('#selection-panel'); if (!el || !state) return;
  el.innerHTML = selectionHtml(state, ui);
  updatePlacementHint();
  applySceneView();
}

function clearSelection(render = true) {
  ui.selectedUnits = []; ui.selectedBuilding = null; ui.selectedDistrict = null; ui.inspect = null;
  if (render && state && ui.screen === 'game') { renderSelection(); }
}

function afterSelectionChange() {
  renderSelection();
  applySceneView();
  audio?.play?.('select');
}

function afterAction({ panel = true, save = true, selection = true } = {}) {
  if (!state) return;
  if (selection) renderSelection();
  applySceneView();
  if (panel) renderSidePanel({ keepScroll: true });
  updateHudLive(performance.now());
  if (save) saveGame();
}

function isBlockingModal() {
  return !!(ui.modal && ['codex', 'howto', 'menu', 'confirm'].includes(ui.modal.type));
}

// ── 实时 HUD 更新 ─────────────────────────────────────────────────────────

function updateHudLive(now = performance.now()) {
  if (!state || ui.screen !== 'game') return;
  const d = getDerived(state);
  for (const k of RESOURCE_ORDER) {
    const v = $('#res-val-' + k); if (v) v.textContent = fmtNum(state.resources[k]);
    const r = $('#res-rate-' + k); if (r) { const val = d.rates[k] || 0; r.textContent = `${val >= 0.005 ? '+' : ''}${val.toFixed(val >= 1 ? 1 : 2)}/s`; }
    const chip = $(`.res-chip[data-res="${k}"]`);
    if (chip) chip.title = `${RESOURCES[k].name} · 现 ${fmtNum(state.resources[k])} · ${valRate(d.rates[k])} · ${RESOURCES[k].desc}`;
  }
  const meta = watchMeta(state.watch);
  const wname = $('#watch-name'); if (wname) wname.textContent = meta.name;
  const wround = $('#watch-round'); if (wround) wround.textContent = `第 ${state.watch} / 7 更`;
  const left = timeLeft(state);
  const wtime = $('#watch-time'); if (wtime) wtime.textContent = clockStr(left);
  const wsub = $('#watch-sub'); if (wsub) wsub.textContent = state.phase === 'playing' ? '距落更' : (state.phase === 'watchEnd' ? '已落更' : state.phase === 'ended' ? '长夜终' : '待决断');
  const wfill = $('#watch-fill'); if (wfill) wfill.style.width = `${Math.max(0, Math.min(100, (state.watchTime / state.watchDuration) * 100))}%`;
  const pop = $('#aux-pop'); if (pop) pop.textContent = `${state.pop}/${state.popCap}`;
  const power = $('#aux-power'); if (power) power.textContent = `${d.powerDemand}/${d.powerCap}`;
  const jobs = $('#aux-jobs'); if (jobs) jobs.textContent = `${d.jobsDemand}/${state.pop}`;
  const sites = $('#aux-sites'); if (sites) sites.textContent = `${Object.values(state.sites).filter((s) => s.owner === 'player').length}/12`;
  // 控速与暂停
  const pbtn = $('#tb-pause'); const pg = $('#tb-pause-glyph');
  if (pbtn) pbtn.setAttribute('aria-pressed', String(ui.paused));
  if (pg) pg.textContent = ui.paused ? '▶' : 'Ⅱ';
  $$('.speed-btn').forEach((b) => b.classList.toggle('is-active', Number(b.dataset.speed) === ui.speed));
  const banner = $('#pause-banner');
  if (banner) banner.hidden = !(ui.paused && state.phase === 'playing' && !ui.modal && !ui.starOpen);
  // 默认面板上的小目标
  const home = state.districts.homelamp;
  const lh = $('#live-homelamp'); if (lh && home) lh.textContent = `${Math.round((home.hp / home.maxHp) * 100)}%`;
  const ld = $('#live-districts'); if (ld) ld.textContent = `${CONTESTED_DISTRICTS.filter((id) => state.districts[id]?.owner === 'player').length}/5`;
  const ls = $('#live-sites'); if (ls) ls.textContent = `${Object.values(state.sites).filter((s) => s.owner === 'player').length}/12`;
  const la = $('#live-allies'); if (la) la.textContent = `${FACTION_ORDER.filter((f) => state.trust[f] >= (hasTech(state, 'civic_compact') ? 60 : 65)).length}/5`;
  // 选中对象失效清理
  let selChanged = false;
  if (ui.selectedUnits.length) {
    const alive = new Set(state.units.filter((u) => u.hp > 0 && u.owner === 'player').map((u) => u.id));
    const next = ui.selectedUnits.filter((id) => alive.has(id));
    if (next.length !== ui.selectedUnits.length) { ui.selectedUnits = next; selChanged = true; }
  }
  if (ui.selectedBuilding && !state.buildings.some((b) => b.id === ui.selectedBuilding)) { ui.selectedBuilding = null; selChanged = true; }
  if (ui.inspect?.kind === 'unit' && !state.units.some((u) => u.id === ui.inspect.id && u.hp > 0)) { ui.inspect = null; selChanged = true; }
  if (selChanged) { renderSelection(); applySceneView(); }
  const head = state.news[0]?.id || null;
  if (head !== ui.lastNewsId && !ui.starOpen) {
    renderSidePanel({ keepScroll: true });
    if (!selChanged) renderSelection();
    if (state.phase === 'playing' && !ui.modal) {
      // 新电波到达时给一个很轻的提示音（节流）
      const n = state.news[0];
      if (n && ['capture', 'rogue', 'raid', 'audit'].includes(n.kind)) audio?.play?.(n.kind === 'capture' ? 'done' : 'alert');
    }
    ui.lastNewsId = head;
  }
  updatePanelLive(now);
  if (now - ui.lastMinimapAt > 180) { ui.lastMinimapAt = now; drawMinimap(); }
}

function valRate(v) { return `+${(Number(v) || 0).toFixed((Number(v) || 0) >= 1 ? 1 : 2)}/秒`; }

function updatePanelLive(now) {
  if (!state) return;
  // 研究
  const r = state.tech.researching;
  const rf = $('[data-live-research-fill]'); const rt = $('[data-live-research-text]');
  if (r && rf && rt) { rf.style.width = `${Math.round((1 - r.remaining / r.total) * 100)}%`; rt.textContent = `${Math.ceil(r.remaining)} 秒`; }
  // 训练
  const q = state.production?.[0];
  if (q) {
    const fill = document.querySelector(`[data-live-train-fill="${q.id}"]`); const txt = document.querySelector(`[data-live-train-text="${q.id}"]`);
    if (fill) fill.style.width = `${Math.max(0, Math.min(100, (1 - q.remaining / q.total) * 100))}%`;
    if (txt) txt.textContent = `${Math.ceil(q.remaining)} 秒`;
  }
  // 环务令冷却
  for (const el of $$('[data-live-order-cd]')) {
    const id = el.dataset.liveOrderCd; const cd = state.orders[id] || 0;
    el.textContent = cd > 0.05 ? `${Math.ceil(cd)} 秒` : '可发令';
    const card = el.closest('.order-card'); const btn = card?.querySelector('[data-action="order"]');
    if (btn) btn.disabled = cd > 0.05;
  }
  // 市场牌价
  if (ui.panel === 'market') {
    const q2 = marketQuote(state);
    for (const k of ['ice', 'ore', 'he3']) {
      const b = $('#pr-buy-' + k); const s = $('#pr-sell-' + k); const m = $('#pr-mid-' + k); const tr = $('#pr-trend-' + k);
      if (b) b.textContent = q2[k].buy.toFixed(2);
      if (s) s.textContent = q2[k].sell.toFixed(2);
      if (m) m.textContent = q2[k].mid.toFixed(2);
      if (tr) {
        const trend = q2[k].trend;
        tr.textContent = trend > 0.001 ? `▲ ${(trend * 100).toFixed(0)}%` : trend < -0.001 ? `▼ ${Math.abs(trend * 100).toFixed(0)}%` : '— 平';
        tr.className = `pr-trend ${trend > 0.001 ? 'up' : trend < -0.001 ? 'down' : 'flat'}`;
      }
    }
    // 可见建筑可负担性
    for (const el of $$('[data-afford-building]')) {
      const type = el.dataset.affordBuilding; const cost = getBuildingCostSafe(type);
      const ok = cost && Object.entries(cost).every(([k, v]) => state.resources[k] + 1e-6 >= v);
      el.classList.toggle('is-poor', !ok);
    }
  }
  if (ui.panel === 'build') {
    for (const el of $$('[data-afford-building]')) {
      const cost = getBuildingCostSafe(el.dataset.affordBuilding);
      const ok = cost && Object.entries(cost).every(([k, v]) => state.resources[k] + 1e-6 >= v);
      el.classList.toggle('is-poor', !ok);
    }
  }
}

function getBuildingCostSafe(type) { try { return getBuildingCost(state, type); } catch { return null; } }

// ── 小地图 ────────────────────────────────────────────────────────────────

const MINI = { W: 380, H: 260, k: 15.2 };

function drawMinimap() {
  const canvas = $('#minimap-canvas'); if (!canvas || !state) return;
  const ctx = canvas.getContext('2d'); if (!ctx) return;
  const { W, H, k } = MINI;
  ctx.clearRect(0, 0, W, H);
  // 底色
  ctx.fillStyle = 'rgba(10,7,18,.82)'; ctx.fillRect(0, 0, W, H);
  // 陆地/地形
  const tcol = { p: '#4d3648', b: '#5a4a62', c: '#3c2b42', r: '#8f7fa3', w: '#1d5562', x: '#704c7e' };
  for (let r = 0; r < MAP.rows; r++) {
    for (let c = 0; c < MAP.cols; c++) {
      const w = hexToWorld(c, r);
      const x = W / 2 + w.x * k; const y = H / 2 + w.z * k;
      const t = tileAt(c, r);
      ctx.fillStyle = tcol[t] || '#4d3648';
      drawMiniHex(ctx, x, y, k * 0.93, ctx.fillStyle);
      ctx.strokeStyle = 'rgba(10,7,18,.55)'; ctx.lineWidth = 1; ctx.stroke();
    }
  }
  // 节点
  for (const n of MAP.nodes) {
    const w = hexToWorld(n.c, n.r); const x = W / 2 + w.x * k; const y = H / 2 + w.z * k;
    if (state.buildings.some((b) => b.c === n.c && b.r === n.r)) continue;
    ctx.fillStyle = n.kind === 'ice' ? '#8bbff0' : n.kind === 'ore' ? '#d294ff' : '#ffd37c';
    ctx.beginPath(); ctx.arc(x, y, 2.6, 0, Math.PI * 2); ctx.fill();
  }
  // 街区
  const distPos = { homelamp: { c: MAP.home.c, r: MAP.home.r }, ...MAP.districts };
  for (const [id, pos] of Object.entries(distPos)) {
    const d = state.districts[id]; if (!d) continue;
    const w = hexToWorld(pos.c, pos.r); const x = W / 2 + w.x * k; const y = H / 2 + w.z * k;
    const col = d.owner === 'player' ? '#7bf5df' : (FACTIONS[d.owner]?.color || '#b7a8c7');
    ctx.save(); ctx.translate(x, y); ctx.rotate(Math.PI / 4);
    ctx.fillStyle = col; ctx.globalAlpha = 0.95; ctx.fillRect(-5.2, -5.2, 10.4, 10.4); ctx.restore();
    ctx.strokeStyle = 'rgba(7,5,13,.85)'; ctx.lineWidth = 1.6; ctx.strokeRect(x - 5.2, y - 5.2, 10.4, 10.4);
    if (id === 'homelamp') { ctx.strokeStyle = '#fff6d2'; ctx.lineWidth = 1.4; ctx.strokeRect(x - 7, y - 7, 14, 14); }
  }
  // 建筑
  for (const b of state.buildings) {
    if (b.hp <= 0) continue;
    const w = hexToWorld(b.c, b.r); const x = W / 2 + w.x * k; const y = H / 2 + w.z * k;
    ctx.fillStyle = b.complete ? '#bdfcf3' : 'rgba(189,252,243,.42)';
    ctx.fillRect(x - 2.8, y - 2.8, 5.6, 5.6);
  }
  // 单位
  for (const u of state.units) {
    if (u.hp <= 0) continue;
    const x = W / 2 + (u.px || 0) * k; const y = H / 2 + (u.pz || 0) * k;
    ctx.fillStyle = u.owner === 'player' ? '#7bf5df' : u.owner === 'rogue' ? '#ff8b76' : (FACTIONS[u.owner]?.color || '#ff9d7f');
    ctx.beginPath(); ctx.arc(x, y, u.owner === 'player' ? 2.3 : 2.0, 0, Math.PI * 2); ctx.fill();
  }
  // 镜头目标
  let target = null;
  try { target = worldScene?.getCameraInfo?.()?.target || null; } catch { /* ignore */ }
  if (target) {
    const x = W / 2 + target.x * k; const y = H / 2 + target.z * k;
    ctx.strokeStyle = 'rgba(255,247,213,.9)'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(x, y, 16, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x - 22, y); ctx.lineTo(x - 10, y); ctx.moveTo(x + 10, y); ctx.lineTo(x + 22, y); ctx.moveTo(x, y - 22); ctx.lineTo(x, y - 10); ctx.moveTo(x, y + 10); ctx.lineTo(x, y + 22); ctx.stroke();
  }
  // 边框
  ctx.strokeStyle = 'rgba(218,192,238,.16)'; ctx.lineWidth = 1; ctx.strokeRect(1, 1, W - 2, H - 2);
}

function drawMiniHex(ctx, x, y, r, fill) {
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = Math.PI / 6 + i * Math.PI / 3;
    const px = x + r * Math.cos(a); const py = y + r * Math.sin(a);
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
}

function onMinimapClick(e) {
  if (!state || ui.screen !== 'game' || ui.modal || ui.starOpen) return;
  const canvas = $('#minimap-canvas'); if (!canvas) return;
  const rect = canvas.getBoundingClientRect();
  const px = ((e.clientX - rect.left) / rect.width) * MINI.W;
  const py = ((e.clientY - rect.top) / rect.height) * MINI.H;
  const wx = (px - MINI.W / 2) / MINI.k; const wz = (py - MINI.H / 2) / MINI.k;
  const hex = worldToHex(wx, wz);
  if (hex && hex.c >= 0 && hex.c < MAP.cols && hex.r >= 0 && hex.r < MAP.rows) {
    worldScene?.focusHex?.(hex.c, hex.r, false);
    ui.hoverHex = hex; applySceneView();
    audio?.play?.('click');
  }
}

// ── 3D 视角联动与悬停 ─────────────────────────────────────────────────────

function applySceneView() {
  if (!worldScene || !state) return;
  let ghost = null;
  ui.ghostReason = '';
  if (ui.placingType && ui.hoverHex) {
    const chk = canPlaceBuilding(state, ui.placingType, ui.hoverHex.c, ui.hoverHex.r);
    ghost = { type: ui.placingType, c: ui.hoverHex.c, r: ui.hoverHex.r, valid: chk.ok };
    if (!chk.ok) ui.ghostReason = chk.reason || '';
  }
  const view = {
    selectedUnitIds: [...ui.selectedUnits], selectedIds: [...ui.selectedUnits],
    selectedBuildingId: ui.selectedBuilding, selectedDistrictId: ui.selectedDistrict,
    hover: ui.hoverHex, ghost, rangeHexes: [],
  };
  try { worldScene.setView?.(view); } catch (err) { /* ignore */ }
  updatePlacementHint();
}

function updatePlacementHint() {
  const el = $('#placement-hint'); if (!el) return;
  if (!ui.placingType || !state || ui.screen !== 'game') { el.hidden = true; return; }
  const def = BUILDINGS[ui.placingType];
  const bad = ui.hoverHex && ui.ghostReason ? `<span class="ph-bad">${esc(ui.ghostReason)}</span>` : '<span class="ph-dim">左键落子 · 右键 / Esc 取消</span>';
  el.hidden = false;
  el.innerHTML = `<span class="ph-glyph">${def.glyph}</span><b>正在布置：${esc(def.name)}</b>${bad}`;
}

function showHoverTip(e) {
  const tip = $('#hover-tip'); if (!tip || !state || ui.placingType) { hideHoverTip(); return; }
  const hex = ui.hoverHex; if (!hex) { hideHoverTip(); return; }
  const parts = [];
  const dist = (id) => { if (id === 'homelamp') return '归灯站'; const d = state.districts[id]; return `${DISTRICTS[id]?.name || id} · ${d?.owner === 'player' ? '归灯席' : (FACTIONS[d?.owner]?.short || '无主')} · ${Math.round((d?.hp / d?.maxHp) * 100)}%`; };
  const did = CONTESTED_DISTRICTS.find((id) => MAP.districts[id].c === hex.c && MAP.districts[id].r === hex.r);
  if (did) parts.push(`<b>${esc(dist(did))}</b>`);
  if (hex.c === MAP.home.c && hex.r === MAP.home.r) parts.push(`<b>${esc(dist('homelamp'))}</b>`);
  const b = state.buildings.find((x) => x.c === hex.c && x.r === hex.r);
  if (b) parts.push(`<b>${esc(BUILDINGS[b.type].name)}</b> · ${Math.round((b.hp / b.maxHp) * 100)}%${b.complete ? '' : ' · 施工中'}`);
  const us = state.units.filter((u) => u.hp > 0 && u.c === hex.c && u.r === hex.r);
  if (us.length) parts.push(us.slice(0, 3).map((u) => `<span class="ht-${u.owner === 'player' ? 'me' : 'foe'}">${esc(UNITS[u.type].name)} · ${u.owner === 'player' ? '己方' : factionName(u.owner)}</span>`).join(' '));
  const node = nodeAt(hex.c, hex.r);
  if (node && !b) parts.push(`${RESOURCES[node.kind].name}节点 · 可建${node.kind === 'ice' ? '挥冰井' : node.kind === 'ore' ? '堇晶井' : '氦三塔'}`);
  if (!parts.length) { hideHoverTip(); return; }
  tip.hidden = false;
  tip.innerHTML = parts.join('<span class="ht-sep">·</span>');
  const x = Math.min(window.innerWidth - 240, e.clientX + 16);
  const y = Math.min(window.innerHeight - 60, e.clientY + 16);
  tip.style.left = `${x}px`; tip.style.top = `${y}px`;
}

function hexFromEvent(e) {
  try { return worldScene?.screenToHex?.(e.clientX, e.clientY) || null; } catch { return null; }
}

function hideDragBox() {
  const el = $('#drag-box'); if (el) el.hidden = true;
}

function updateDragBox() {
  const d = ui.drag; const el = $('#drag-box'); if (!d || !el) return;
  const x = Math.min(d.x0, d.x); const y = Math.min(d.y0, d.y); const w = Math.abs(d.x - d.x0); const h = Math.abs(d.y - d.y0);
  el.hidden = false; el.style.left = `${x}px`; el.style.top = `${y}px`; el.style.width = `${w}px`; el.style.height = `${h}px`;
}

function onCanvasPointerDown(e) {
  if (!state || ui.screen !== 'game' || ui.modal || ui.starOpen) return;
  try { e.currentTarget.focus({ preventScroll: true }); } catch { /* ignore */ }
  if (e.button === 1) {
    ui.middleDrag = { x: e.clientX, y: e.clientY };
    e.preventDefault();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    return;
  }
  if (e.button === 0) {
    ui.drag = { x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, moved: false, pointerId: e.pointerId };
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
  }
}

function onCanvasPointerMove(e) {
  if (!state || ui.screen !== 'game' || ui.modal || ui.starOpen) return;
  if (ui.middleDrag && worldScene) {
    const dx = e.clientX - ui.middleDrag.x; const dy = e.clientY - ui.middleDrag.y;
    ui.middleDrag.x = e.clientX; ui.middleDrag.y = e.clientY;
    const k = 0.028;
    worldScene.panBy?.(-dx * k * 2.2, -dy * k * 3.0);
    return;
  }
  if (ui.drag) {
    ui.drag.x = e.clientX; ui.drag.y = e.clientY;
    if (Math.hypot(ui.drag.x - ui.drag.x0, ui.drag.y - ui.drag.y0) > 5) { ui.drag.moved = true; updateDragBox(); }
  }
  const hex = hexFromEvent(e);
  const changed = !hex || !ui.hoverHex || hex.c !== ui.hoverHex.c || hex.r !== ui.hoverHex.r;
  ui.hoverHex = hex;
  if (changed) applySceneView();
  if (!ui.drag?.moved) showHoverTip(e); else hideHoverTip();
}

function onCanvasPointerUp(e) {
  if (!state || ui.screen !== 'game') { ui.drag = null; ui.middleDrag = null; hideDragBox(); return; }
  if (ui.middleDrag) { ui.middleDrag = null; return; }
  const drag = ui.drag; ui.drag = null; hideDragBox();
  if (!drag || e.button !== 0) return;
  if (!drag.moved) { handleCanvasClick(e); }
  else {
    const rect = { x1: Math.min(drag.x0, drag.x), y1: Math.min(drag.y0, drag.y), x2: Math.max(drag.x0, drag.x), y2: Math.max(drag.y0, drag.y) };
    handleBoxSelect(rect, e.shiftKey);
  }
}

function onCanvasPointerCancel() { ui.drag = null; ui.middleDrag = null; hideDragBox(); }

function onCanvasWheel(e) {
  if (!state || ui.screen !== 'game' || ui.modal || ui.starOpen) return;
  e.preventDefault();
  // worldScene.zoomBy 乘的是相机距离：滚轮向下（常见为拉远）→ 距离 ×1.1。
  const factor = e.deltaY > 0 ? 1.1 : 0.9;
  worldScene?.zoomBy?.(factor);
}

function handleCanvasClick(e) {
  if (!state) return;
  const hex = hexFromEvent(e);
  if (ui.placingType) {
    if (hex) attemptPlace(ui.placingType, hex, e.shiftKey);
    return;
  }
  if (!hex) { clearSelection(); hideHoverTip(); return; }
  selectAtHex(hex, e.shiftKey || e.metaKey);
}

function selectAtHex(hex, additive = false) {
  const us = state.units.filter((u) => u.owner === 'player' && u.hp > 0 && u.c === hex.c && u.r === hex.r);
  if (us.length) {
    if (additive) {
      const set = new Set(ui.selectedUnits);
      for (const u of us) { if (set.has(u.id)) set.delete(u.id); else set.add(u.id); }
      ui.selectedUnits = [...set];
    } else ui.selectedUnits = us.map((u) => u.id);
    ui.selectedBuilding = null; ui.selectedDistrict = null; ui.inspect = null;
    afterSelectionChange(); return;
  }
  const b = state.buildings.find((x) => x.c === hex.c && x.r === hex.r && x.hp > 0);
  if (b && b.owner === 'player') {
    ui.selectedUnits = []; ui.selectedBuilding = b.id; ui.selectedDistrict = null; ui.inspect = null;
    afterSelectionChange(); return;
  }
  const did = (hex.c === MAP.home.c && hex.r === MAP.home.r) ? 'homelamp' : CONTESTED_DISTRICTS.find((id) => MAP.districts[id].c === hex.c && MAP.districts[id].r === hex.r);
  if (did) {
    ui.selectedUnits = []; ui.selectedBuilding = null; ui.selectedDistrict = did; ui.inspect = null;
    afterSelectionChange(); return;
  }
  const en = state.units.find((u) => u.owner !== 'player' && u.hp > 0 && u.c === hex.c && u.r === hex.r);
  if (en) {
    ui.selectedUnits = []; ui.selectedBuilding = null; ui.selectedDistrict = null; ui.inspect = { kind: 'unit', id: en.id };
    afterSelectionChange(); return;
  }
  clearSelection();
}

function handleBoxSelect(rect, additive) {
  if (!worldScene || !state) return;
  const picked = [];
  for (const u of state.units) {
    if (u.owner !== 'player' || u.hp <= 0) continue;
    let p = null;
    try { p = worldScene.worldToScreen?.(u.px, u.pz); } catch { /* ignore */ }
    if (p && p.x >= rect.x1 && p.x <= rect.x2 && p.y >= rect.y1 && p.y <= rect.y2) picked.push(u.id);
  }
  if (additive) {
    const set = new Set(ui.selectedUnits); picked.forEach((id) => set.add(id)); ui.selectedUnits = [...set];
  } else if (picked.length) ui.selectedUnits = picked;
  else { if (!additive) clearSelection(); return; }
  ui.selectedBuilding = null; ui.selectedDistrict = null; ui.inspect = null;
  if (ui.selectedUnits.length) afterSelectionChange(); else clearSelection();
}

function onCanvasContextMenu(e) {
  e.preventDefault();
  if (!state || ui.screen !== 'game' || ui.modal || ui.starOpen) return;
  if (ui.placingType) { cancelPlacement(); return; }
  if (!ui.selectedUnits.length) { showToast('先选中你的单位，再右键下令。', 'info', 1800); return; }
  const hex = hexFromEvent(e);
  if (!hex) return;
  const enemy = state.units.find((u) => u.owner !== 'player' && u.hp > 0 && u.c === hex.c && u.r === hex.r);
  const did = (hex.c === MAP.home.c && hex.r === MAP.home.r) ? 'homelamp' : CONTESTED_DISTRICTS.find((id) => MAP.districts[id].c === hex.c && MAP.districts[id].r === hex.r);
  let res;
  if (enemy) res = orderAttack(state, ui.selectedUnits, { kind: 'unit', id: enemy.id });
  else if (did && state.districts[did]?.owner !== 'player') res = orderAttack(state, ui.selectedUnits, { kind: 'district', id: did });
  else res = orderMove(state, ui.selectedUnits, hex);
  if (!res.ok) { showToast(res.message, 'error', 2600); audio?.play?.('deny'); return; }
  audio?.play?.('click');
  afterAction({ panel: false, save: false });
  updateHudLive(performance.now());
}

function attemptPlace(type, hex, keepPlacing = false) {
  const res = placeBuilding(state, type, hex.c, hex.r);
  if (!res.ok) { showToast(res.message || '这里不能落子。', 'error', 2600); audio?.play?.('deny'); return; }
  showToast(res.message, 'ok', 2000);
  audio?.play?.('build');
  if (!keepPlacing) { ui.placingType = null; }
  ui.hoverHex = hex;
  renderSelection();
  applySceneView();
  renderSidePanel({ keepScroll: true });
  updateHudLive(performance.now());
  saveGame();
}

function cancelPlacement() {
  ui.placingType = null; ui.hoverHex = null; ui.ghostReason = '';
  renderSelection(); renderSidePanel({ keepScroll: true }); applySceneView(); updatePlacementHint();
  audio?.play?.('click');
}

function selectArmy() {
  if (!state) return;
  ui.selectedUnits = getPlayerUnits(state).filter((u) => UNITS[u.type].dmg > 0).map((u) => u.id);
  ui.selectedBuilding = null; ui.selectedDistrict = null; ui.inspect = null;
  if (ui.selectedUnits.length) { afterSelectionChange(); showToast(`已选中 ${ui.selectedUnits.length} 个作战单位。`, 'info', 1600); }
  else showToast('还没有能作战的单位。去守备坞训练一队。', 'info', 2200);
}

// ── 弹层：事件 / 更账 / 图志 / 须知 / 菜单 / 确认 ─────────────────────────

function closeModal({ silent = false } = {}) {
  const wasTitle = ui.screen === 'title';
  const wasModal = ui.modal;
  ui.modal = null; ui.confirm = null;
  const root = $('#modal-root'); if (root) root.innerHTML = '';
  if (wasTitle && titleScene && !silent) titleScene.setPaused?.(false);
  if (!silent) { audio?.play?.('click'); updateHudLive(performance.now()); }
  return wasModal;
}

function openEventModal() {
  if (!state) return;
  const ev = currentEvent(state);
  if (!ev) { state.phase = 'playing'; return; }
  ui.modal = { type: 'event', eventId: ev.id };
  ui.paused = false;
  hideHoverTip();
  $('#modal-root').innerHTML = eventModalHtml(ev, state);
  updateHudLive(performance.now());
  audio?.play?.('event');
}

function openReportModal() {
  if (!state) return;
  ui.modal = { type: 'report' };
  hideHoverTip();
  $('#modal-root').innerHTML = reportModalHtml(state, state.lastReport);
  updateHudLive(performance.now());
}

function openCodex(tab = 'chapters', chapter = 'world') {
  if (ui.modal && !['codex', 'howto', 'menu'].includes(ui.modal.type)) return;
  if (ui.starOpen) closeStarOverlay();
  ui.modal = { type: 'codex', tab: tab || 'chapters', chapter: chapter || 'world' };
  $('#modal-root').innerHTML = codexModalHtml({ tab: ui.modal.tab, chapter: ui.modal.chapter, ledger: readLedger() });
  if (ui.screen === 'title') titleScene?.setPaused?.(true);
  audio?.play?.('click');
}

function openHowto() {
  if (ui.modal && !['codex', 'howto', 'menu'].includes(ui.modal.type)) return;
  if (ui.starOpen) closeStarOverlay();
  ui.modal = { type: 'howto' };
  $('#modal-root').innerHTML = howtoHtml();
  if (ui.screen === 'title') titleScene?.setPaused?.(true);
  audio?.play?.('click');
}

function openMenu() {
  if (!state || ui.modal) return;
  if (ui.starOpen) closeStarOverlay();
  ui.modal = { type: 'menu' };
  $('#modal-root').innerHTML = menuModalHtml(state, !!audio?.enabled);
  audio?.play?.('click');
}

function openConfirm(cfg) {
  ui.confirm = { ...cfg, onYes: cfg.onYes || null };
  ui.modal = { type: 'confirm' };
  $('#modal-root').innerHTML = confirmModalHtml(ui);
  if (ui.screen === 'title') titleScene?.setPaused?.(true);
  audio?.play?.('click');
}

function switchCodexTab(tab, chapter) {
  if (!ui.modal || ui.modal.type !== 'codex') return;
  const chapters = $$('.codex-nav-item');
  let nextChapter = chapter || ui.modal.chapter || 'world';
  if (tab === 'chapters' && !chapter) nextChapter = ui.modal.chapter || 'world';
  if (tab !== 'chapters') nextChapter = '';
  ui.modal.tab = tab; ui.modal.chapter = nextChapter;
  const content = $('#codex-content');
  if (content) {
    content.innerHTML = codexPageHtml(tab, nextChapter, readLedger());
    content.scrollTop = 0;
  }
  chapters.forEach((b) => {
    const on = b.dataset.tab === tab && (tab !== 'chapters' || b.dataset.chapter === nextChapter);
    b.classList.toggle('is-active', on);
    b.setAttribute('aria-current', on ? 'page' : 'false');
  });
  audio?.play?.('click');
}

// ── 余垓星图弹层 ──────────────────────────────────────────────────────────

function normalizeStarSelection() {
  const cur = ui.starSelected;
  if (cur && state?.sites[cur]?.revealed) return cur;
  const first = SITES.find((d) => state?.sites[d.id]?.revealed);
  ui.starSelected = first?.id || 'shuangji';
  return ui.starSelected;
}

function starSignature() {
  if (!state) return '';
  const parts = [ui.starSelected, state.watch, state.phase, state.news[0]?.id || ''];
  for (const d of SITES) {
    const s = state.sites[d.id];
    parts.push(`${d.id}:${s.revealed ? 1 : 0}${s.surveyed ? 1 : 0}:${s.owner || '-'}:${s.action?.type || '-'}`);
  }
  return parts.join('|');
}

function openStarOverlay() {
  if (!state || ui.modal || ui.starOpen || state.phase !== 'playing') return;
  ui.starOpen = true;
  normalizeStarSelection();
  $('#modal-root').innerHTML = starShellHtml();
  ui.starSig = '';
  ui.starMetaAt = 0;
  renderStarMeta();
  renderStarSide();
  renderRail();
  audio?.play?.('select');
  ensureStarScene().then((ss) => {
    if (ui.starOpen && ss && state) {
      try { ss.sync?.(state, ui.starSelected); } catch (err) { console.warn('[ZIGAI] star sync', err); }
      updateStarLive();
    }
  });
}

function closeStarOverlay() {
  ui.starOpen = false;
  try { starScene?.dispose?.(); } catch { /* ignore */ }
  starScene = null;
  const el = $('#star-overlay'); if (el) el.remove();
  renderRail();
}

function renderStarMeta() {
  const el = $('#star-head-meta'); if (el && state) el.innerHTML = starMetaInner(state);
}

function renderStarSide() {
  if (!state || !ui.starOpen) return;
  normalizeStarSelection();
  const side = $('#star-side'); if (!side) return;
  const oldDetail = $('#star-detail'); const scroll = oldDetail?.scrollTop || 0;
  side.innerHTML = starSideHtml(state, ui.starSelected);
  const nd = $('#star-detail'); if (nd && scroll) nd.scrollTop = scroll;
  ui.starSig = starSignature();
  renderStarMeta();
  if (starScene) {
    try { starScene.sync?.(state, ui.starSelected); } catch { /* ignore */ }
  }
  updateStarLive();
}

function updateStarLive() {
  if (!state || !ui.starOpen) return;
  const id = normalizeStarSelection();
  const s = state.sites[id];
  const def = SITE_BY_ID[id];
  if (!s || !def) return;
  const setText = (name, txt) => { const el = $(`[data-star-live="${name}"]`); if (el) el.textContent = txt; };
  const setW = (name, pct) => { const el = $(`[data-star-live="${name}"]`); if (el) el.style.width = `${Math.max(0, Math.min(100, pct))}%`; };
  setText('claim-text', `${Math.round(s.claim || 0)}%`); setW('claim-fill', s.claim || 0);
  setText('rival-text', `${Math.round(s.rivalClaim || 0)}%`); setW('rival-fill', s.rivalClaim || 0);
  if (s.action) {
    const pct = 100 * (1 - s.action.remaining / s.action.total);
    setText('action-text', `${Math.ceil(s.action.remaining)} 秒`); setW('action-fill', pct);
  }
  // 根据当前资源/泊位/信任更新星图按钮可用性
  const slotsAvail = activeExpeditions(state) < expeditionSlots(state);
  for (const el of $$('#star-detail [data-star-need]')) {
    let need = {}; try { need = JSON.parse(el.dataset.starNeed || '{}'); } catch { /* ignore */ }
    let ok = Object.entries(need).every(([k, v]) => (state.resources[k] || 0) + 1e-6 >= v);
    if (el.dataset.starSlot === '1') ok = ok && slotsAvail;
    if (el.dataset.starLocked === '1') ok = false;
    el.disabled = !ok;
  }
}

function updateStarFrame(now) {
  if (!state || !ui.starOpen) return;
  const sig = starSignature();
  if (sig !== ui.starSig) renderStarSide();
  if (now - ui.starMetaAt > 240) { ui.starMetaAt = now; renderStarMeta(); }
  updateStarLive();
  if (starScene) { try { starScene.sync?.(state, ui.starSelected); } catch { /* ignore */ } }
}

function onStarAction(action, el) {
  if (!state) return;
  const id = el.dataset.site; let res;
  if (action === 'site-survey') res = startSurvey(state, id);
  else if (action === 'site-claim') res = startClaim(state, id);
  else if (action === 'site-transfer') res = startTransfer(state, id);
  else if (action === 'site-cancel') res = cancelSiteAction(state, id);
  else return;
  if (!res.ok) { showToast(res.message || '远征队无法出发。', 'error', 3000); audio?.play?.('deny'); return; }
  showToast(res.message, 'ok', 2600);
  audio?.play?.(action === 'site-cancel' ? 'click' : 'build');
  ui.starSig = '';
  renderStarSide();
  renderStarMeta();
  updateHudLive(performance.now());
  saveGame();
}

// ── 行为处理（核心操作） ──────────────────────────────────────────────────

function togglePause() {
  if (!state || state.phase !== 'playing') return;
  ui.paused = !ui.paused;
  audio?.play?.('click');
  updateHudLive(performance.now());
}

function setSpeed(n) {
  if (![1, 2, 3].includes(n)) return;
  ui.speed = n;
  audio?.play?.('click');
  updateHudLive(performance.now());
}

function chooseBuild(type) {
  if (!state || !BUILDINGS[type]?.buildable) return;
  if (ui.placingType === type) { cancelPlacement(); return; }
  const cost = getBuildingCost(state, type);
  if (!Object.entries(cost).every(([k, v]) => state.resources[k] + 1e-6 >= v)) {
    showToast(`资源不足，还差一点才能布置${BUILDINGS[type].name}。`, 'error', 2400);
    audio?.play?.('deny'); return;
  }
  ui.placingType = type;
  ui.panel = 'build';
  audio?.play?.('select');
  renderSidePanel({ keepScroll: true });
  renderSelection();
  applySceneView();
  updateHudLive(performance.now());
}

function finishWatchNow() {
  if (!state) return;
  const res = requestFinishWatch(state);
  if (!res.ok) { showToast(res.message, 'info', 2200); audio?.play?.('deny'); return; }
  ui.paused = false;
  openReportModal();
  saveGame();
}

function handlePhaseChanged() {
  if (!state || ui.screen !== 'game') return;
  if (state.phase === 'watchEnd') {
    if (ui.starOpen) closeStarOverlay();
    if (ui.modal?.type !== 'report') openReportModal();
    saveGame();
  } else if (state.phase === 'ended') {
    if (ui.starOpen) closeStarOverlay();
    showEndingScreen();
  } else if (state.phase === 'event') {
    if (ui.starOpen) closeStarOverlay();
    if (ui.modal?.type !== 'event') openEventModal();
    saveGame();
  }
}

async function handleAdvanceWatch() {
  if (!state) return;
  const res = advanceWatch(state);
  if (!res.ok) { showToast(res.message || '现在不能进入下一更。', 'error'); return; }
  ui.modal = null;
  const mr = $('#modal-root'); if (mr) mr.innerHTML = '';
  ui.paused = false;
  ui.selectedUnits = []; ui.selectedBuilding = null; ui.selectedDistrict = null; ui.inspect = null;
  ui.hoverHex = null; ui.placingType = null;
  renderSelection(); applySceneView(); renderSidePanel();
  if (state.phase === 'ended') { showEndingScreen(); return; }
  openEventModal();
  updateHudLive(performance.now());
  saveGame();
}

function handleResolveEvent(choiceId) {
  if (!state) return;
  const res = resolveEvent(state, choiceId);
  if (!res.ok) { showToast(res.message || '这个选择现在不能生效。', 'error'); return; }
  ui.modal = null;
  const mr = $('#modal-root'); if (mr) mr.innerHTML = '';
  ui.paused = false;
  audio?.play?.('done');
  showToast('决断已记入《夜账》，本更起钟。', 'story', 2400);
  renderSelection(); renderSidePanel(); applySceneView();
  updateHudLive(performance.now());
  saveGame();
}

async function onConfirmYes() {
  const cb = ui.confirm?.onYes;
  ui.confirm = null; ui.modal = null;
  const mr = $('#modal-root'); if (mr) mr.innerHTML = '';
  if (typeof cb === 'function') {
    try { await cb(); } catch (err) { console.warn('[ZIGAI] confirm callback', err); }
  }
}

function openNewRunConfirm() {
  openConfirm({
    kicker: 'NEW RUN / 另起一炉',
    glyph: '灯',
    title: '重新接灯？',
    body: '旧的长夜会被新的灯档覆盖，已见过的终局仍留在灯谱里。',
    label: '覆盖并重新接灯',
    cancel: '再想想',
    onYes: () => { openOrigin(); },
  });
}

// ── 全局事件委托 ──────────────────────────────────────────────────────────

// 点击遮罩（弹窗外）关闭：按下与抬起都必须落在遮罩本身，避免在卡片里拖选文字时误关。
let backdropPressEl = null;

function handleBackdropClick(e) {
  const bd = e.target;
  if (!bd || !bd.classList || !bd.classList.contains('modal-backdrop')) return false;
  if (e.detail !== 0 && backdropPressEl !== bd) return false; // 只认真正从窗外起、在窗外落的点击
  backdropPressEl = null;
  const type = bd.dataset.modal;
  // 事件 / 更账是必须做出的决断：点窗外不关闭，只给一句提示。
  if (type === 'event') { showToast('先在灯契上做出决断，才能继续。', 'info', 2000); return true; }
  if (type === 'report') { showToast('先看过这一更的账，再继续掌灯。', 'info', 2000); return true; }
  if (type === 'confirm' || type === 'codex' || type === 'howto' || type === 'menu') { closeModal(); return true; }
  if (type === 'star' || bd.id === 'star-overlay') { closeStarOverlay(); return true; }
  return false;
}

async function onGlobalClick(e) {
  const el = e.target.closest?.('[data-action]');
  if (!el) { handleBackdropClick(e); return; }
  const act = el.dataset.action;
  // 自动恢复上次打开的声景（仅首次用户手势，且不是自己要关声景）
  if (audio && !audio.enabled && audio.preferred && act !== 'toggle-sound') {
    audio.enable().then(() => updateSoundUi()).catch(() => {});
  }
  switch (act) {
    case 'title-primary': {
      const save = readSave();
      if (save) await loadSavedGame(); else openOrigin();
      break;
    }
    case 'title-new': {
      if (readSave()) openNewRunConfirm(); else openOrigin();
      break;
    }
    case 'open-codex': {
      const tab = el.dataset.codexTab || 'chapters';
      openCodex(tab, 'world');
      break;
    }
    case 'open-how': openHowto(); break;
    case 'toggle-sound': {
      const on = await audio.toggle();
      updateSoundUi();
      if (on) audio.play('enable');
      break;
    }
    case 'close-modal': closeModal(); break;
    case 'codex-tab': switchCodexTab(el.dataset.tab || 'chapters', el.dataset.chapter || ''); break;
    case 'origin-select': {
      ui.originSelected = el.dataset.origin || 'well';
      renderOrigin();
      audio?.play?.('select');
      break;
    }
    case 'origin-back': showTitle(); break;
    case 'origin-confirm': await startNewRun(ui.originSelected); break;
    case 'open-panel': togglePanel(el.dataset.panel); break;
    case 'close-panel': closePanel(); break;
    case 'pick-build': chooseBuild(el.dataset.type); break;
    case 'cancel-placement': cancelPlacement(); break;
    case 'train': {
      const res = trainUnit(state, el.dataset.type);
      if (!res.ok) { showToast(res.message, 'error', 2600); audio?.play?.('deny'); break; }
      showToast(res.message, 'ok', 1800); audio?.play?.('click');
      afterAction(); break;
    }
    case 'cancel-train': {
      const res = cancelTraining(state, el.dataset.id);
      if (!res.ok) showToast(res.message, 'error'); else { showToast(res.message, 'info', 1800); audio?.play?.('click'); }
      afterAction(); break;
    }
    case 'research': {
      const res = startResearchSafe(el.dataset.tech);
      if (!res.ok) { showToast(res.message, 'error', 2600); audio?.play?.('deny'); break; }
      showToast(res.message, 'ok', 2000); audio?.play?.('click');
      afterAction(); break;
    }
    case 'trade-qty': ui.tradeQty = Number(el.dataset.qty) || 10; renderSidePanel({ keepScroll: true }); updateHudLive(performance.now()); audio?.play?.('click'); break;
    case 'trade': {
      const res = doTrade(el.dataset.resource, el.dataset.side);
      if (!res.ok) { showToast(res.message, 'error', 2400); audio?.play?.('deny'); break; }
      showToast(res.message, 'ok', 1800); audio?.play?.('coin');
      afterAction(); break;
    }
    case 'black-sell': {
      const res = blackSellSafe(el.dataset.resource);
      if (!res.ok) { showToast(res.message, 'error', 2600); audio?.play?.('deny'); break; }
      showToast(res.message, 'ok', 2400); audio?.play?.('coin');
      afterAction(); break;
    }
    case 'fulfill-contract': {
      const res = fulfillContract(state, el.dataset.id);
      if (!res.ok) { showToast(res.message, 'error', 2400); audio?.play?.('deny'); break; }
      showToast(res.message, 'ok', 2400); audio?.play?.('coin');
      afterAction(); break;
    }
    case 'procure-mode': {
      const res = fulfillContract(state, el.dataset.id, { mode: el.dataset.mode });
      if (!res.ok) { showToast(res.message, 'error', 2600); audio?.play?.('deny'); break; }
      showToast(res.message, 'ok', 2600); audio?.play?.('coin');
      afterAction(); break;
    }
    case 'order': {
      const res = useOrderSafe(el.dataset.order);
      if (!res.ok) { showToast(res.message, 'error', 2600); audio?.play?.('deny'); break; }
      showToast(res.message, 'ok', 2600); audio?.play?.('click');
      afterAction(); break;
    }
    case 'toggle-pause': togglePause(); break;
    case 'set-speed': setSpeed(Number(el.dataset.speed)); break;
    case 'open-menu': openMenu(); break;
    case 'menu-codex': { ui.modal = null; $('#modal-root').innerHTML = ''; openCodex('chapters', 'world'); break; }
    case 'menu-how': { ui.modal = null; $('#modal-root').innerHTML = ''; openHowto(); break; }
    case 'menu-sound': { await audio.toggle(); updateSoundUi(); if (audio.enabled) audio.play('enable'); break; }
    case 'menu-save-title': { saveGame(); ui.modal = null; $('#modal-root').innerHTML = ''; showTitle(); break; }
    case 'menu-new': {
      ui.modal = null; $('#modal-root').innerHTML = '';
      openConfirm({
        kicker: 'RESTART / 重开这一局', glyph: '重', title: '把这一夜从头再走一遍？',
        body: '当前这一局会被覆盖，已见过的终局仍留在灯谱里。', label: '重开这一局', cancel: '继续走完这一夜',
        onYes: () => { openOrigin(); },
      });
      break;
    }
    case 'confirm-yes': await onConfirmYes(); break;
    case 'confirm-no': closeModal(); break;
    case 'resolve-event': handleResolveEvent(el.dataset.choice); break;
    case 'advance-watch': await handleAdvanceWatch(); break;
    case 'ending-new': openOrigin(); break;
    case 'ending-title': showTitle(); break;
    case 'ending-codex': openCodex('chapters', 'world'); break;
    case 'open-star': openStarOverlay(); break;
    case 'close-star': closeStarOverlay(); break;
    case 'star-select': {
      if (!state) break;
      const id = el.dataset.site; if (!state.sites[id]?.revealed) break;
      ui.starSelected = id; renderStarSide(); updateStarLive(); audio?.play?.('select');
      break;
    }
    case 'site-survey': case 'site-claim': case 'site-transfer': case 'site-cancel': onStarAction(act, el); break;
    case 'stop-units': {
      if (!state || !ui.selectedUnits.length) break;
      const res = orderStop(state, ui.selectedUnits);
      showToast(res.message, res.ok ? 'info' : 'error', 1600); audio?.play?.('click');
      afterAction({ panel: false, save: false }); break;
    }
    case 'select-army': selectArmy(); break;
    case 'finish-watch': finishWatchNow(); break;
    case 'demolish': {
      const id = el.dataset.id; const b = state?.buildings.find((x) => x.id === id);
      if (!b) break;
      openConfirm({
        kicker: 'DEMOLISH / 拆解', glyph: BUILDINGS[b.type].glyph, title: `拆掉「${BUILDINGS[b.type].name}」？`,
        body: b.complete ? '会回收四成材料；它在岗位、供电与加成上的作用会立刻消失。' : '未完成的工程会直接被取消，已投入的材料不退。',
        label: '拆解', cancel: '留着', onYes: () => {
          const res = demolishBuilding(state, id);
          if (res.ok) { showToast(res.message, 'ok', 2200); audio?.play?.('click'); clearSelection(); afterAction(); }
          else showToast(res.message, 'error');
        },
      });
      break;
    }
    default: break;
  }
}

function startResearchSafe(techId) {
  const res = startResearch(state, techId);
  if (!res.ok) { showToast(res.message, 'error', 2600); audio?.play?.('deny'); return res; }
  showToast(res.message, 'ok', 2200); audio?.play?.('click');
  afterAction();
  return res;
}

function doTrade(resource, side) {
  return trade(state, resource, ui.tradeQty, side);
}
function blackSellSafe(resource) {
  return blackSell(state, resource, ui.tradeQty);
}
function useOrderSafe(id) {
  return useOrder(state, id);
}

// ── 键盘与全局输入 ────────────────────────────────────────────────────────

const MOVE_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

function isTypingTarget(t) {
  if (!t) return false;
  const tag = t.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || t.isContentEditable;
}

function onKeyDown(e) {
  if (isTypingTarget(e.target)) return;
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  // 弹层优先
  if (ui.modal) {
    if (e.code === 'Escape' && ['codex', 'howto', 'menu', 'confirm'].includes(ui.modal.type)) {
      e.preventDefault(); closeModal(); return;
    }
    return;
  }
  if (ui.starOpen) {
    if (e.code === 'Escape' || e.code === 'KeyM') { e.preventDefault(); closeStarOverlay(); }
    return;
  }
  if (ui.screen === 'origin') {
    if (e.code === 'Escape') { e.preventDefault(); showTitle(); }
    return;
  }
  if (ui.screen !== 'game' || !state) return;
  if (e.code === 'Escape') {
    e.preventDefault();
    if (ui.placingType) { cancelPlacement(); return; }
    if (ui.selectedUnits.length || ui.selectedBuilding || ui.selectedDistrict || ui.inspect) { clearSelection(); hideHoverTip(); return; }
    if (ui.panel) { closePanel(); return; }
    openMenu();
    return;
  }
  if (e.code === 'Space') {
    e.preventDefault();
    if (ui.placingType) return;
    togglePause(); return;
  }
  if (e.code === 'Digit1') { setSpeed(1); return; }
  if (e.code === 'Digit2') { setSpeed(2); return; }
  if (e.code === 'Digit3') { setSpeed(3); return; }
  if (e.code === 'KeyB') { e.preventDefault(); togglePanel('build'); return; }
  if (e.code === 'KeyT') { e.preventDefault(); togglePanel('train'); return; }
  if (e.code === 'KeyK') { e.preventDefault(); togglePanel('tech'); return; }
  if (e.code === 'KeyG') { e.preventDefault(); togglePanel('market'); return; }
  if (e.code === 'KeyP') { e.preventDefault(); togglePanel('council'); return; }
  if (e.code === 'KeyM') { e.preventDefault(); openStarOverlay(); return; }
  if (e.code === 'KeyC') { e.preventDefault(); openCodex('chapters', 'world'); return; }
  if (e.code === 'KeyF') { e.preventDefault(); worldScene?.focusHex?.(MAP.home.c, MAP.home.r, false); return; }
  if (e.code === 'KeyH') { e.preventDefault(); selectArmy(); return; }
  if (MOVE_KEYS.has(e.code)) {
    ui.keys.add(e.code);
    if (e.code.startsWith('Arrow')) e.preventDefault();
  }
}

function onKeyUp(e) {
  if (MOVE_KEYS.has(e.code)) ui.keys.delete(e.code);
}

function handleCameraKeys(dt) {
  if (!worldScene || !state || ui.screen !== 'game' || ui.modal || ui.starOpen) return;
  const K = ui.keys;
  let dx = 0; let dz = 0;
  if (K.has('KeyW') || K.has('ArrowUp')) dz -= 1;
  if (K.has('KeyS') || K.has('ArrowDown')) dz += 1;
  if (K.has('KeyA') || K.has('ArrowLeft')) dx -= 1;
  if (K.has('KeyD') || K.has('ArrowRight')) dx += 1;
  if (dx || dz) {
    const info = (() => { try { return worldScene.getCameraInfo?.() || {}; } catch { return {}; } })();
    const dist = Number(info.dist) || 22;
    const speed = 9.5 * Math.max(0.55, dist / 22) * dt;
    worldScene.panBy?.(dx * speed, dz * speed);
  }
  if (K.has('KeyQ')) worldScene.rotateBy?.(-1.15 * dt);
  if (K.has('KeyE')) worldScene.rotateBy?.(1.15 * dt);
}

function bindEvents() {
  // 遮罩点击判定：只记录在 `.modal-backdrop` 自身开始的按压；拖选文字到窗外不关闭弹窗。
  document.addEventListener('pointerdown', (e) => {
    const t = e.target;
    backdropPressEl = t && t.classList && t.classList.contains('modal-backdrop') ? t : null;
  }, true);
  document.addEventListener('pointerup', (e) => {
    if (backdropPressEl && e.target !== backdropPressEl) backdropPressEl = null;
  }, true);
  document.addEventListener('pointercancel', () => { backdropPressEl = null; }, true);
  document.addEventListener('click', (e) => { onGlobalClick(e).catch((err) => { console.warn('[ZIGAI] click handler', err); }); });
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', () => ui.keys.clear());
  window.addEventListener('resize', () => { try { worldScene?.resize?.(); starScene?.resize?.(); } catch { /* ignore */ } });
  window.addEventListener('beforeunload', () => { saveGame(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) saveGame(); });

  const wcanvas = $('#world-canvas');
  if (wcanvas) {
    wcanvas.addEventListener('pointerdown', onCanvasPointerDown);
    wcanvas.addEventListener('pointermove', onCanvasPointerMove);
    wcanvas.addEventListener('pointerup', onCanvasPointerUp);
    wcanvas.addEventListener('pointercancel', onCanvasPointerCancel);
    wcanvas.addEventListener('pointerleave', () => { if (!ui.drag && !ui.middleDrag) { ui.hoverHex = null; hideHoverTip(); applySceneView(); } });
    wcanvas.addEventListener('wheel', onCanvasWheel, { passive: false });
    wcanvas.addEventListener('contextmenu', onCanvasContextMenu);
  }
  const mini = $('#minimap-canvas');
  if (mini) mini.addEventListener('click', onMinimapClick);
  document.addEventListener('contextmenu', (e) => { if (ui.screen === 'game' && e.target.closest?.('#world-canvas')) e.preventDefault(); });
}

// ── 主循环 ────────────────────────────────────────────────────────────────

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, Math.max(0, (now - lastFrame) / 1000 || 0));
  lastFrame = now;
  if (ui.screen === 'game' && state) {
    const blocking = isBlockingModal();
    const running = state.phase === 'playing' && !ui.paused && !blocking;
    ui._debug = { frames: (ui._debug?.frames || 0) + 1, running, blocking, last: now };
    if (running) {
      tick(state, dt * ui.speed);
      handleCameraKeys(dt);
      if (state.phase !== 'playing') {
        handlePhaseChanged();
        if (ui.screen !== 'game') return;
      }
    }
    if (worldScene) {
      try {
        worldScene.sync?.(state);
        worldScene.setPaused?.(!running && !!ui.modal);
      } catch (err) { if (!frame._warned) { frame._warned = true; console.warn('[ZIGAI] world frame', err); } }
    }
    updateHudLive(now);
    if (ui.starOpen) {
      if (state.phase !== 'playing') { closeStarOverlay(); handlePhaseChanged(); }
      else updateStarFrame(now);
    }
    if (running && now - ui.lastSaveAt > 5000) saveGame();
  } else if (ui.screen === 'title') {
    if (!titleScene && !titleFailed) ensureTitleScene();
  }
}

// ── 启动 ──────────────────────────────────────────────────────────────────

function init() {
  audio = createAudio();
  ui.ledger = readLedger();
  bindEvents();
  updateTitleMeta();
  updateSoundUi();
  showScreen('title');
  ensureTitleScene();
  requestAnimationFrame((now) => { lastFrame = now; frame(now); });
  // 暴露只读调试/自动化钩子（QA 用；不参与正常玩法）
  window.__ZIGAI__ = {
    get state() { return state; },
    get ui() { return ui; },
    get worldScene() { return worldScene; },
    get titleScene() { return titleScene; },
    get starScene() { return starScene; },
    get audio() { return audio; },
    api: {
      openOrigin, showTitle, loadSavedGame, startNewRun, openStarOverlay, closeStarOverlay,
      openCodex, openHowto, openMenu, selectArmy, togglePause, saveGame,
      chooseBuild, cancelPlacement, finishWatchNow, handleResolveEvent, handleAdvanceWatch,
      afterAction, renderSidePanel, updateHudLive, applySceneView,
    },
  };
  document.body.classList.add('is-ready');
}

init();
