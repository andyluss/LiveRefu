// 《栖澜 · 万卷潮》入口：屏幕状态机、潮钟、弹层、馆务动作、3D 舞台与存档。
// 逻辑分工：sim/ 纯模拟 → ui/views.js 纯视图 → 这里接起来 → three/ 与 audio/。

import * as E from './sim/engine.js';
import * as S from './sim/selectors.js';
import { catchUpOffline, OFFLINE_RATE, OFFLINE_MAX_EQUIV_PHASES } from './sim/offline.js';
import { resolveEnding } from './sim/ending.js';
import { createTitleStage } from './three/titleScene.js';
import { createWorldStage } from './three/worldStage.js';
import { createSoundscape } from './audio/soundscape.js';
import { createCodexView } from './ui/codex.js';
import * as V from './ui/views.js';
import { icon, mountIcons } from './ui/icons.js';
import {
  GAME, LOCATIONS, LOCATION_BY_ID, LOOSE_PAGES, LOOSE_PAGE_BY_ID, APPRENTICES, VOLUMES,
  ENDING_IDS, PHASE_SECONDS, SEASON_PHASES, DAY_PARTS,
  TRACK_BY_ID, MODE_BY_ID, ACCESS_BY_ID, BUDGET_BY_ID, ROBOT_BY_ID, ROBOT_POLICY_BY_ID,
  EDITION_BY_ID, METHOD_BY_ID, phaseInfo,
} from './content/index.js';
import { readyForFinale } from './sim/selectors.js';
import { ENDINGS } from './content/endings.js';

const SAVE_KEY = GAME.saveKey;
const META_KEY = GAME.metaKey;
const SOUND_KEY = GAME.soundKey;
const reduceMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const app = {
  screen: 'title',
  state: null,
  meta: { version: 1, endings: [], runCount: 0, introSeen: false },
  modal: null,
  panelLoc: null,
  panelReturn: null,
  idle: false,
  paused: false,
  soundWanted: false,
  titleStage: null,
  worldStage: null,
  worldFailed: false,
  nearby: null,
  pinAnchors: [],
  pinEls: new Map(),
  walkingTo: null,
  walkToken: 0,
  resolvingEvent: false,
  slotEdit: null,
  atelierTrack: 'nature',
  codexView: null,
  unread: 0,
  pendingReport: null,
  lastSaveAt: 0,
  lastTickAt: 0,
  lastSideHTML: '',
  lastIdleHTML: '',
  lastPromptKey: '',
  lastClockIcon: '',
  hiddenAt: 0,
  booted: false,
  sound: null,
  endingTimeout: 0,
};

const els = {};

// ── 小工具 ──────────────────────────────────────────────────────────────────
function readJSON(key) {
  try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : null; } catch { return null; }
}
function writeJSON(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
}
function clone(v) { return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); }
function setText(el, text) { if (el && el.textContent !== String(text)) el.textContent = String(text); }
function fmtMMSS(sec) {
  const s = Math.max(0, Math.ceil(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}
function esc(s) { return V.esc(s); }

function defaultMeta() { return { version: 1, endings: [], runCount: 0, introSeen: false }; }
function loadMeta() {
  const m = readJSON(META_KEY);
  const base = defaultMeta();
  if (!m || typeof m !== 'object') return base;
  base.endings = Array.isArray(m.endings) ? [...new Set(m.endings.filter((id) => ENDING_IDS.includes(id)))] : [];
  base.runCount = Number.isFinite(m.runCount) ? Math.max(0, Math.floor(m.runCount)) : 0;
  base.introSeen = !!m.introSeen;
  return base;
}
function saveMeta() { writeJSON(META_KEY, app.meta); }
function loadSaved() {
  const raw = readJSON(SAVE_KEY);
  if (!raw) return null;
  const s = E.hydrateRun(raw);
  if (!s) { console.warn('[qilan] 存档损坏或版本不符，已忽略。'); return null; }
  return s;
}
function saveState() {
  if (!app.state) return;
  app.state.lastSeen = Date.now();
  writeJSON(SAVE_KEY, app.state);
  app.lastSaveAt = Date.now();
  flashSaveDot();
}
function flashSaveDot() {
  const el = $('#save-flash');
  if (!el) return;
  el.classList.remove('show');
  void el.offsetWidth;
  el.classList.add('show');
}

// ── 声音 ────────────────────────────────────────────────────────────────────
function initSound() {
  try { app.sound = createSoundscape({ mood: 'title' }); } catch (err) { console.warn('[qilan] soundscape unavailable:', err); app.sound = null; }
  try { app.soundWanted = localStorage.getItem(SOUND_KEY) === '1'; } catch { app.soundWanted = false; }
  // 若上次开着声景，等第一次用户手势时恢复（浏览器自动播放策略）
  if (app.soundWanted && app.sound) {
    const wake = async () => {
      try {
        if (!app.sound?.isEnabled() && app.soundWanted) {
          const ok = await app.sound.enable();
          if (ok) { app.soundWanted = true; updateSoundUI(); updateSoundMood(); }
        }
      } catch { /* ignore */ }
    };
    document.addEventListener('pointerdown', wake, { capture: true, once: true });
    document.addEventListener('keydown', wake, { capture: true, once: true });
  }
}
function soundOn() { return !!app.sound?.isEnabled(); }
function updateSoundUI() {
  const on = soundOn();
  const pending = !on && app.soundWanted;
  const titleLabel = $('#title-sound-label');
  const hudLabel = $('#hud-sound-label');
  if (titleLabel) titleLabel.textContent = on ? '声景 · 开' : pending ? '声景 · 待启' : '声景 · 关';
  if (hudLabel) hudLabel.textContent = on ? '声景' : '声景';
  $$('.btn-sound, #btn-sound').forEach((b) => b.setAttribute('aria-pressed', on ? 'true' : 'false'));
  const btnIco = $('#btn-sound .hi-ico');
  if (btnIco) btnIco.innerHTML = icon(on ? 'sound' : 'soundOff', 18);
  document.body.classList.toggle('sound-on', on);
}
async function toggleSound() {
  if (!app.sound) return;
  if (app.sound.isEnabled()) {
    await app.sound.disable();
    app.soundWanted = false;
  } else {
    const ok = await app.sound.enable();
    app.soundWanted = ok;
    if (ok) { app.sound.click(); updateSoundMood(); }
  }
  try { localStorage.setItem(SOUND_KEY, app.soundWanted ? '1' : '0'); } catch { /* ignore */ }
  updateSoundUI();
  if (app.modal?.type === 'menu') openMenu();
}
function updateSoundMood() {
  if (!app.sound) return;
  try {
    if (app.screen === 'title') app.sound.setMood('title');
    else if (app.screen === 'ending') app.sound.setMood('ending');
    else if (app.idle) app.sound.setMood('idle');
    else {
      const part = DAY_PARTS[((Math.max(1, app.state?.phase || 1) - 1) % 4 + 4) % 4];
      app.sound.setMood(part.id === 'night' ? 'night' : 'roam');
      app.sound.setNight(part.id === 'night');
    }
  } catch { /* ignore */ }
}

// ── 屏幕与标题 ──────────────────────────────────────────────────────────────
function setScreen(next) {
  app.screen = next;
  document.body.dataset.screen = next;
  els.titleScreen.hidden = next !== 'title';
  els.gameScreen.hidden = next !== 'game';
  els.endingScreen.hidden = next !== 'ending';
  if (next !== 'game') {
    els.pinsLayer.classList.add('is-hidden');
    els.panelRoot.hidden = true;
    els.interactionPrompt.hidden = true;
  }
}
function updateTitle() {
  const s = app.state;
  const has = !!s;
  const ended = has && s.ended;
  const primaryLabel = $('#btn-primary-label');
  if (primaryLabel) primaryLabel.textContent = !has ? '接住听卷铜环' : ended ? '续看上一季馆运' : '续守上一潮';
  const secondary = $('#btn-secondary');
  if (secondary) secondary.hidden = !has;
  const hint = $('#title-save-hint');
  if (hint) {
    if (has) {
      const info = phaseInfo(s.phase, s.phaseT);
      hint.textContent = ended
        ? `存档：${ENDINGS.find((e) => e.id === s.endingId)?.title || '望潮夜'}已落定 · 馆运簿 ${app.meta.endings.length} / 8`
        : `存档：${info.fullName} · 第 ${Math.min(s.phase, 99)} 潮 · 馆运簿 ${app.meta.endings.length} / 8`;
    } else {
      hint.textContent = '自动存档于本机 · 单季约 20 分钟 · 可挂机、可长潮';
    }
  }
  const cnt = $('#title-ending-count');
  if (cnt) cnt.textContent = `${app.meta.endings.length} / 8`;
  updateSoundUI();
  updateTitleDebug();
}
function updateTitleDebug() {
  const right = $('#title-foot-right');
  if (right) right.textContent = app.state ? `馆历一一二年 · 大潮季 · ${app.state.ended ? '望潮夜已落定' : `第 ${app.state.phase} 潮`}` : '馆历一一二年 · 大潮季';
}

function initTitleStage() {
  if (!app.titleStage) {
    const canvas = $('#title-canvas');
    try {
      app.titleStage = createTitleStage(canvas, { reducedMotion: reduceMotion });
    } catch (err) {
      console.warn('[qilan] title stage failed:', err);
      app.titleStage = null;
    }
    if (app.titleStage?.ok) {
      document.body.classList.add('title-webgl');
      $('#title-fallback').hidden = true;
      app.titleStage.start?.();
      app.titleStage.ready?.then((ok) => { if (!ok) showTitleFallback(); }).catch(() => showTitleFallback());
    } else {
      showTitleFallback();
    }
  } else if (app.titleStage.ok) {
    app.titleStage.start?.();
  }
}
function showTitleFallback() {
  document.body.classList.add('no-title-webgl');
  const fb = $('#title-fallback');
  if (fb) fb.hidden = false;
  const c = $('#title-canvas');
  if (c) c.style.visibility = 'hidden';
}
function stopTitleStage() {
  try { app.titleStage?.stop?.(); } catch { /* ignore */ }
}
function goTitle() {
  if (app.state) saveState();
  closeAnyModal({ silent: true, skipAfter: true });
  cancelWalk();
  closePanel({ silent: true });
  exitIdle({ silent: true });
  app.walkingTo = null;
  setScreen('title');
  stopWorld();
  initTitleStage();
  updateTitle();
  updateSoundMood();
  try { document.body.classList.remove('modal-open', 'panel-open', 'idle-mode'); } catch { /* ignore */ }
  window.scrollTo(0, 0);
  setTimeout(() => { try { $('#btn-primary')?.focus({ preventScroll: true }); } catch { /* ignore */ } }, 60);
}

function primaryAction() {
  if (!app.state) { requestNewGame(); return; }
  continueSaved();
}
async function continueSaved() {
  if (!app.state) return;
  if (app.state.ended) {
    showEndingScreen(app.state);
    return;
  }
  // 回馆：把离馆的潮息收下；潮钟停驻，不跳事件。
  const res = catchUpOffline(app.state, Date.now());
  app.state = res.state;
  saveState();
  await enterGame({ fresh: false });
  if (!app.state.introSeen) {
    app.pendingReport = res.report || null;
    openIntro();
  } else if (res.report) {
    openReturn(res.report);
  } else {
    maybeOpenEvent();
  }
}
async function enterGame({ fresh = false } = {}) {
  if (app.modal) closeAnyModal({ silent: true, skipAfter: true });
  stopTitleStage();
  setScreen('game');
  app.paused = false;
  app.unread = 0;
  app.pendingReport = null;
  app.walkToken++;
  app.walkingTo = null;
  if (fresh) { app.panelLoc = null; app.idle = false; app.slotEdit = null; app.atelierTrack = 'nature'; }
  ensureWorldStage();
  if (app.worldStage?.ok) {
    if (fresh) app.worldStage.resetToSpawn?.();
    app.worldStage.setFoundPages?.(app.state.foundPages || []);
    app.worldStage.setClock?.(app.state.phase, app.state.phaseT || 0);
    app.worldStage.setIdleMode?.(false);
    app.worldStage.start?.();
    try { await Promise.race([app.worldStage.ready, sleep(1600)]); } catch { /* ignore */ }
  }
  document.body.classList.remove('idle-mode');
  app.idle = false;
  closePanel({ silent: true });
  setScreen('game');
  refreshAll();
  syncStageInput();
  updateSoundMood();
  hideBoot();
  app.lastTickAt = performance.now();
}
function ensureWorldStage() {
  if (app.worldStage) return app.worldStage;
  const canvas = $('#world-canvas');
  try {
    app.worldStage = createWorldStage(canvas, {
      reducedMotion: reduceMotion,
      onNearby: handleNearby,
      onPins: handlePins,
    });
  } catch (err) {
    console.warn('[qilan] world stage failed:', err);
    app.worldStage = null;
  }
  if (!app.worldStage || !app.worldStage.ok) {
    app.worldFailed = true;
    document.body.classList.add('world-fallback');
    els.worldFallback.hidden = false;
    els.pinsLayer.classList.add('is-hidden');
    if (canvas) canvas.style.visibility = 'hidden';
    app.worldStage = app.worldStage || { ok: false, setInputEnabled() {}, setIdleMode() {}, setClock() {}, setFoundPages() {}, start() {}, stop() {}, goToLocation: async () => true, teleportTo() { return false; }, getNearby: () => null, getDebug: () => ({ fallback: true }) };
  } else {
    app.worldFailed = false;
    document.body.classList.remove('world-fallback');
    els.worldFallback.hidden = true;
  }
  return app.worldStage;
}
function stopWorld() {
  try { app.worldStage?.stop?.(); } catch { /* ignore */ }
}
function resetWorldForNewRun() {
  app.walkingTo = null; app.walkToken++;
  if (app.worldStage?.ok) {
    app.worldStage.setIdleMode?.(false);
    app.worldStage.resetToSpawn?.();
    app.worldStage.setFoundPages?.([]);
    app.worldStage.setClock?.(1, 0);
    app.worldStage.start?.();
  }
}
async function requestNewGame() {
  if (app.screen === 'ending') { await startNewRun(); return; }
  if (app.state) { openConfirmNew(); return; }
  await startNewRun();
}
async function startNewRun() {
  closeAnyModal({ silent: true, skipAfter: true });
  closePanel({ silent: true });
  exitIdle({ silent: true });
  app.walkToken++;
  app.walkingTo = null;
  app.paused = false;
  app.idle = false;
  app.pendingReport = null;
  app.slotEdit = null;
  app.atelierTrack = 'nature';
  app.unread = 1;
  app.state = E.createRun(Date.now());
  app.meta.runCount = (app.meta.runCount || 0) + 1;
  saveMeta();
  saveState();
  await enterGame({ fresh: true });
  updateTitle();
  if (!app.meta.introSeen) {
    openIntro();
  } else {
    toastMsg('新的一季，潮水重新漫上来。', 'info');
    maybeOpenEvent();
  }
}
function showEndingScreen(state) {
  const id = state.endingId && ENDING_IDS.includes(state.endingId) ? state.endingId : resolveEnding(state);
  if (!state.ended) state.ended = true;
  state.endingId = id;
  const def = ENDINGS.find((e) => e.id === id) || ENDINGS[0];
  if (!app.meta.endings.includes(id)) { app.meta.endings.push(id); saveMeta(); }
  app.state = state;
  cancelWalk();
  closeAnyModal({ silent: true, skipAfter: true });
  closePanel({ silent: true });
  exitIdle({ silent: true });
  stopWorld();
  stopTitleStage();
  closeAnyModal({ silent: true, skipAfter: true });
  setScreen('ending');
  els.endingContent.innerHTML = V.endingHTML(def, state, app.meta);
  saveState();
  updateSoundMood();
  if (app.sound?.isEnabled()) app.sound.chime?.('finale');
  window.scrollTo(0, 0);
  els.endingScreen.scrollTop = 0;
  requestAnimationFrame(() => { try { $('#ending-title')?.focus({ preventScroll: true, preventScroll: true }); } catch { /* ignore */ } });
}
async function continueAfterEnding() {
  if (!app.state?.ended) return;
  const next = E.continueAfterEnding(app.state);
  app.state = next;
  saveState();
  await enterGame({ fresh: false });
  refreshAll();
  maybeOpenEvent();
  toastMsg('灯还亮着。长潮继续，望潮台也还在。', 'info');
}

// ── 弹层管理 ────────────────────────────────────────────────────────────────
function focusableIn(root) {
  if (!root) return [];
  return $$('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])', root)
    .filter((el) => !el.hidden && el.getClientRects().length > 0 && el.getAttribute('aria-hidden') !== 'true');
}
function openModal({ type, label = '', html = '', node = null, wide = false, dismissible = true, backdropClose = true, className = '' }) {
  const prevReturn = app.modal?.returnFocus || document.activeElement;
  if (app.modal) closeAnyModal({ silent: true, skipAfter: true });
  app.modal = { type, dismissible, backdropClose, returnFocus: prevReturn };
  els.modalRoot.innerHTML = '';
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.setAttribute('data-action', 'modal-backdrop');
  overlay.appendChild(backdrop);
  const shell = document.createElement('div');
  shell.className = `modal-shell ${wide ? 'is-wide' : ''} ${className}`.trim();
  shell.setAttribute('role', 'dialog');
  shell.setAttribute('aria-modal', 'true');
  shell.setAttribute('aria-label', label || '馆务弹层');
  const card = document.createElement('div');
  card.className = `modal-card modal-${type}`;
  if (node) card.appendChild(node); else card.innerHTML = html;
  shell.appendChild(card);
  overlay.appendChild(shell);
  els.modalRoot.appendChild(overlay);
  els.modalRoot.hidden = false;
  document.body.classList.add('modal-open');
  mountIcons(card);
  syncStageInput();
  updatePinsVisibility();
  updatePrompt();
  requestAnimationFrame(() => {
    const f = card.querySelector('[data-autofocus]') || focusableIn(card)[0] || card.querySelector('.modal-card, [tabindex]') || shell;
    try { f.focus({ preventScroll: true }); } catch { /* ignore */ }
  });
  return card;
}
function closeAnyModal({ silent = false, skipAfter = false } = {}) {
  if (!app.modal) return;
  const m = app.modal;
  app.modal = null;
  app.codexView = null;
  els.modalRoot.innerHTML = '';
  els.modalRoot.hidden = true;
  document.body.classList.remove('modal-open');
  updatePinsVisibility();
  updatePrompt();
  if (!silent) {
    const f = m.returnFocus;
    if (f && f.isConnected && f.getClientRects().length > 0) { try { f.focus({ preventScroll: true }); } catch { /* ignore */ } }
  }
  syncStageInput();
  if (!skipAfter) afterModalClosed();
}
function closeModal() {
  if (!app.modal) return;
  if (!app.modal.dismissible) { toastMsg('先把这封笺回应完，再合上。', 'info'); return; }
  closeAnyModal();
}
function afterModalClosed() {
  if (app.screen === 'game' && app.state) {
    if (app.pendingReport) {
      const r = app.pendingReport; app.pendingReport = null;
      openReturn(r);
      return;
    }
    if (app.state.activeEvent && !app.idle) { openEventModal(); return; }
    if (app.state.activeEvent && app.idle) { updateIdleHud(); }
  }
  syncStageInput();
}
function replaceModalContent(html, { type = 'event-result', dismissible = true, label = '' } = {}) {
  const card = els.modalRoot.querySelector('.modal-card');
  if (!card) return;
  card.innerHTML = html;
  mountIcons(card);
  if (app.modal) { app.modal.type = type; app.modal.dismissible = dismissible; }
  const shell = card.closest('.modal-shell');
  if (shell && label) shell.setAttribute('aria-label', label);
  els.modalRoot.hidden = false;
  requestAnimationFrame(() => {
    const f = card.querySelector('[data-autofocus]') || focusableIn(card)[0];
    try { f?.focus({ preventScroll: true }); } catch { /* ignore */ }
  });
}
function openCodex(initialTab = 'chapters', initialChapter = 'planet') {
  let st = app.state; // 标题页也可以使用已存在的归档（但不要改成续玩）
  const view = createCodexView({
    getState: () => app.state,
    meta: app.meta,
    initialTab, initialChapter,
    onClose: () => closeAnyModal(),
  });
  app.codexView = view;
  openModal({ type: 'codex', label: '万卷图志', node: view.el, wide: true, dismissible: true, className: 'modal-codex' });
}
function openHowto() { openModal({ type: 'howto', label: '入馆须知', html: V.howtoHTML(), dismissible: true, className: 'modal-howto' }); }
function openEndings() { openModal({ type: 'endings', label: '馆运簿', html: V.endingsGalleryHTML(app.meta), dismissible: true, className: 'modal-endings' }); }
function openOverview() { openModal({ type: 'overview', label: '馆势总览', html: V.overviewHTML(app.state), dismissible: true, wide: true, className: 'modal-overview' }); }
function openDesk() {
  if (!app.state) return;
  app.unread = 0; updateHud();
  openModal({ type: 'desk', label: '案头', html: V.deskHTML(app.state), dismissible: true, wide: true, className: 'modal-desk' });
}
function openMenu() {
  if (!app.state) return;
  openModal({ type: 'menu', label: '听卷人的小柜', html: V.menuHTML(app.state, { paused: app.paused, soundEnabled: soundOn(), meta: app.meta }), dismissible: true, className: 'modal-menu' });
}
function openIntro() {
  openModal({ type: 'intro', label: '到馆帖', html: V.introHTML(app.meta), dismissible: false, backdropClose: false, className: 'modal-intro' });
}
function openReturn(report) {
  openModal({ type: 'return', label: '归馆笺', html: V.returnHTML(report), dismissible: true, className: 'modal-return' });
}
function openConfirmNew() {
  openModal({ type: 'confirm-new', label: '重新开始本季', html: V.confirmNewHTML(app.state), dismissible: true, className: 'modal-confirm' });
}
function openConfirmFinale() {
  const hint = '';
  openModal({ type: 'confirm-finale', label: '主持望潮夜', html: V.confirmFinaleHTML(app.state, hint), dismissible: true, className: 'modal-confirm' });
}
function openEventModal() {
  if (!app.state?.activeEvent || app.modal) return;
  if (app.panelLoc) closePanel({ silent: true });
  const ev = E.getActiveEvent(app.state);
  if (!ev) { app.state.activeEvent = null; return; }
  openModal({
    type: 'event', label: `${ev.title} · 潮讯`, html: V.eventModalHTML(ev, app.state),
    dismissible: false, backdropClose: false, className: `modal-event ${ev.kind === 'defense' ? 'is-defense' : ''}`.trim(),
  });
  if (app.sound?.isEnabled()) app.sound.page?.();
}
function maybeOpenEvent() {
  if (app.screen !== 'game' || !app.state?.activeEvent) return;
  if (app.modal || app.idle || app.panelLoc) return;
  openEventModal();
}

// ── 3D 舞台：附近、图钉、面板、走路 ───────────────────────────────────────────
function handleNearby(nearby) {
  app.nearby = nearby;
  updatePrompt();
  updateDock();
}
function handlePins(anchors) {
  app.pinAnchors = anchors || [];
  applyPins();
}
function canShowPins() {
  return app.screen === 'game' && !app.modal && !app.panelLoc && !app.idle && !app.worldFailed;
}
function applyPins() {
  if (!app.pinEls.size) return;
  const show = canShowPins();
  els.pinsLayer.classList.toggle('is-hidden', !show);
  if (!show) return;
  for (const a of app.pinAnchors) {
    const el = app.pinEls.get(a.id);
    if (!el) continue;
    const visible = !!a.visible;
    el.hidden = !visible;
    if (visible) el.style.transform = `translate3d(${Math.round(a.x)}px, ${Math.round(a.y)}px, 0) translate(-50%, -100%)`;
  }
}
function ensurePins() {
  if (app.pinEls.size) return;
  els.pinsLayer.innerHTML = V.pinsHTML();
  app.pinEls = new Map($$('.world-pin', els.pinsLayer).map((b) => [b.dataset.location, b]));
  mountIcons(els.pinsLayer);
}
function syncStageInput() {
  if (!app.worldStage?.ok) return;
  const enabled = app.screen === 'game' && !app.modal && !app.panelLoc && !app.idle;
  app.worldStage.setInputEnabled?.(enabled);
}
function updatePrompt() {
  const show = app.screen === 'game' && app.nearby && !app.modal && !app.panelLoc && !app.idle && !app.walkingTo && !app.worldFailed;
  if (!show) {
    els.interactionPrompt.hidden = true;
    app.lastPromptKey = '';
    return;
  }
  const key = `${app.nearby.type}:${app.nearby.id}`;
  if (key !== app.lastPromptKey) {
    app.lastPromptKey = key;
    els.interactionPrompt.innerHTML = V.promptHTML(app.nearby, app.worldFailed);
    mountIcons(els.interactionPrompt);
  }
  els.interactionPrompt.hidden = false;
}
function handleInteract() {
  if (app.screen !== 'game' || app.modal || app.panelLoc || app.idle || !app.state) return;
  if (app.walkingTo) return;
  const n = app.nearby || app.worldStage?.getNearby?.();
  if (!n) return;
  if (n.type === 'page') { collectPageAction(n.id); return; }
  if (n.type === 'location') openPanel(n.id);
}
function collectPageAction(pageId) {
  if (!pageId || app.state.foundPages.includes(pageId)) return;
  try {
    const next = E.collectPage(app.state, pageId);
    app.state = next;
    saveState();
    app.worldStage?.setFoundPages?.(next.foundPages);
    const p = LOOSE_PAGE_BY_ID[pageId];
    toastMsg(`拾起游页「${p?.title || '风里的一页'}」 · 活页 +${p?.reward || 0}`, 'good');
    if (app.sound?.isEnabled()) app.sound.chime?.('success');
    refreshAll(true);
    updatePrompt();
  } catch (err) { toastMsg(err.message || '没能拾起这一页。', 'warn'); }
}

function updateDock() {
  if (!els.locationDock) return;
  $$('.dock-loc', els.locationDock).forEach((b) => {
    const id = b.dataset.location;
    const active = app.panelLoc === id;
    const walking = app.walkingTo === id;
    const near = app.nearby?.type === 'location' && app.nearby.id === id;
    b.classList.toggle('is-active', active);
    b.classList.toggle('is-walking', walking);
    b.classList.toggle('is-near', near && !active);
    b.setAttribute('aria-current', active ? 'true' : 'false');
    if (b.dataset.walking !== String(walking)) {
      b.dataset.walking = String(walking);
      const small = b.querySelector('small');
      if (small) small.textContent = walking ? '正走去…' : (near ? '就在眼前' : (LOCATION_BY_ID[id]?.en.split(' ')[0] || ''));
    }
    const p = app.pinEls.get(id);
    if (p) { p.classList.toggle('is-near', near && !active); p.classList.toggle('is-active', active); }
  });
  const terrace = els.locationDock.querySelector('[data-location="terrace"]');
  if (terrace && app.state) terrace.classList.toggle('is-ready', readyForFinale(app.state));
}
async function goLocation(id) {
  if (!LOCATION_BY_ID[id] || app.screen !== 'game' || app.modal || !app.state) return;
  if (app.idle) exitIdle({ silent: true });
  if (app.panelLoc === id) return;
  closePanel({ silent: true });
  const token = ++app.walkToken;
  if (app.state.activeEvent) { maybeOpenEvent(); return; }
  app.walkingTo = id;
  updateDock(); updatePrompt();
  let ok = true;
  if (app.worldStage?.ok) {
    try { ok = await app.worldStage.goToLocation(id); } catch { ok = false; }
  }
  if (token !== app.walkToken) return;
  app.walkingTo = null;
  updateDock(); updatePrompt();
  if (!ok) return;
  if (app.screen === 'game' && !app.modal && !app.state?.activeEvent) openPanel(id);
}
function cancelWalk() {
  app.walkToken++;
  app.walkingTo = null;
  try { app.worldStage?.setInputEnabled?.(false); } catch { /* ignore */ }
  try { app.worldStage?.setInputEnabled?.(false); } catch { /* ignore */ }
  syncStageInput();
  updateDock(); updatePrompt();
}
function openPanel(id) {
  if (!LOCATION_BY_ID[id] || !app.state || app.screen !== 'game' || app.modal || app.idle) return;
  if (app.state.activeEvent) { maybeOpenEvent(); return; }
  app.panelReturn = document.activeElement;
  app.panelLoc = id;
  if (id === 'heart') {
    const empty = app.state.slots.findIndex((s) => !s);
    app.slotEdit = empty >= 0 ? empty : null;
  }
  if (id === 'atelier' && !TRACK_BY_ID[app.atelierTrack]) app.atelierTrack = 'nature';
  els.panelRoot.hidden = false;
  document.body.classList.add('panel-open');
  renderPanel({ resetScroll: true, focusTitle: true });
  syncStageInput();
  updatePinsVisibility();
  updatePrompt();
  updateDock();
  if (app.sound?.isEnabled()) app.sound.page?.();
}
function closePanel({ silent = false } = {}) {
  if (!app.panelLoc) return;
  const was = app.panelLoc;
  app.panelLoc = null;
  els.panelRoot.hidden = true;
  document.body.classList.remove('panel-open');
  syncStageInput();
  updateDock(); updatePrompt(); updatePinsVisibility();
  if (!silent) {
    const ret = app.panelReturn;
    if (ret && ret.isConnected && ret.getClientRects().length > 0) { try { ret.focus({ preventScroll: true }); } catch { /* ignore */ } }
    else { try { $('#world-canvas')?.focus({ preventScroll: true }); } catch { /* ignore */ } }
  }
  app.panelReturn = null;
  updateHud();
  if (!app.state?.activeEvent) { /* 潮钟恢复由 tick 自动 */ }
  if (app.sound?.isEnabled()) app.sound.page?.();
  void was;
}
function updatePinsVisibility() {
  const hide = !canShowPins();
  els.pinsLayer.classList.toggle('is-hidden', hide);
  if (hide) return;
  applyPins();
  updatePinsDomClass();
}
function updatePinsDomClass() {
  for (const [id, p] of app.pinEls) {
    const near = app.nearby?.type === 'location' && app.nearby.id === id;
    p.classList.toggle('is-near', near && !app.panelLoc);
    p.classList.toggle('is-active', app.panelLoc === id);
  }
}
function renderPanel({ resetScroll = false, focusKey = null, focusTitle = false } = {}) {
  if (!app.panelLoc || !app.state) return;
  const scroller = els.panelContent;
  const prevScroll = resetScroll ? 0 : scroller.scrollTop;
  const activeKey = focusKey || (document.activeElement && scroller.contains(document.activeElement) ? document.activeElement.dataset?.key : null);
  scroller.innerHTML = V.panelHTML(app.panelLoc, app.state, { slotEdit: app.slotEdit, atelierTrack: app.atelierTrack }, app.worldFailed);
  mountIcons(scroller);
  scroller.scrollTop = prevScroll;
  if (focusKey && activeKey) {
    const next = scroller.querySelector(`[data-key="${cssEscape(activeKey)}"]`);
    if (next && !next.disabled && next.getClientRects().length) { try { next.focus({ preventScroll: true }); } catch { /* ignore */ } return; }
  }
  if (focusTitle) {
    requestAnimationFrame(() => { try { $('#panel-title')?.focus({ preventScroll: true }); } catch { /* ignore */ } });
  } else if (activeKey) {
    const next = scroller.querySelector(`[data-key="${cssEscape(activeKey)}"]`);
    if (next && !next.disabled && next.getClientRects().length) { try { next.focus({ preventScroll: true }); } catch { /* ignore */ } return; }
    requestAnimationFrame(() => { try { $('#panel-title')?.focus({ preventScroll: true }); } catch { /* ignore */ } });
  }
}
function cssEscape(s) {
  if (typeof CSS !== 'undefined' && CSS.escape) return CSS.escape(s);
  return String(s).replace(/["\\]/g, '\\$&');
}

// ── 弹层内容刷新 / 菜单 / 暂停 / 声景 ───────────────────────────────────────
function togglePause() {
  app.paused = !app.paused;
  if (app.state) saveState();
  updateHud();
  if (app.modal?.type === 'menu') { openMenu(); }
  else toastMsg(app.paused ? '潮钟暂歇。想继续时，再点一次潮钟。' : '潮钟又走起来了。', 'info');
  if (app.sound?.isEnabled()) app.sound.click?.();
}
function openIdleEvent() {
  if (!app.state?.activeEvent) return;
  if (app.idle) exitIdle({ silent: true });
  openEventModal();
}

// ── 动作处理器 ──────────────────────────────────────────────────────────────
function panelMutate(fn, { toast = '', focusKey = null, chime = null, sound = 'click', save = true } = {}) {
  try {
    const next = fn(app.state);
    app.state = next;
    if (save) saveState();
    refreshAll();
    if (app.panelLoc) renderPanel({ focusKey });
    if (toast) toastMsg(toast, chime === 'warning' ? 'warn' : 'good');
    if (app.sound?.isEnabled()) {
      if (chime) app.sound.chime?.(chime); else if (sound) app.sound[sound]?.();
    }
    if (app.state.activeEvent && !app.modal && !app.idle) openEventModal();
    return true;
  } catch (err) {
    toastMsg(err?.message || '这件事眼下做不成。', 'warn');
    if (app.sound?.isEnabled()) app.sound.chime?.('warning');
    return false;
  }
}
function panelKeyFromEvent(e) {
  const t = e.target.closest('[data-key]');
  return t ? t.dataset.key : null;
}

function doFinale() {
  try {
    const next = E.holdFinale(app.state);
    app.state = next;
    saveState();
    showEndingScreen(next);
  } catch (err) {
    toastMsg(err?.message || '望潮夜还差一点。', 'warn');
  }
}

async function resolveEventOption(optionId) {
  if (app.resolvingEvent || app.modal?.type !== 'event' || !app.state?.activeEvent) return;
  const ev = E.getActiveEvent(app.state);
  const opt = ev?.options?.find((o) => o.id === optionId);
  if (!ev || !opt) return;
  app.resolvingEvent = true;
  try {
    const next = E.resolveEvent(app.state, opt.id);
    app.state = next;
    saveState();
    refreshAll();
    if (app.sound?.isEnabled()) app.sound.chime?.(ev.kind === 'defense' ? 'success' : 'soft');
    replaceModalContent(V.eventResultHTML(ev, opt, next), { type: 'event-result', dismissible: true, label: `${ev.title} · 落笔` });
  } catch (err) {
    toastMsg(err?.message || '这一笔没能落下。', 'warn');
  } finally {
    app.resolvingEvent = false;
  }
}

const ACTIONS = {
  'primary': () => primaryAction(),
  'new-game': () => { requestNewGame(); },
  'confirm-new': () => { closeAnyModal({ silent: true, skipAfter: true }); startNewRun(); },
  'open-codex': () => openCodex(),
  'open-howto': () => openHowto(),
  'open-endings': () => openEndings(),
  'open-overview': () => openOverview(),
  'open-desk': () => openDesk(),
  'open-menu': () => openMenu(),
  'toggle-sound': () => { toggleSound(); },
  'toggle-pause': () => { togglePause(); },
  'close-modal': () => { closeModal(); },
  'modal-backdrop': () => { if (app.modal?.dismissible && app.modal.backdropClose !== false) closeAnyModal(); },
  'close-panel': () => { closePanel(); },
  'go-location': (el) => { goLocation(el.dataset.location); },
  'interact': () => handleInteract(),
  'intro-done': () => {
    app.state = E.markIntroSeen(app.state);
    app.meta.introSeen = true;
    saveMeta(); saveState();
    closeAnyModal({ skipAfter: true });
    if (app.pendingReport) { const r = app.pendingReport; app.pendingReport = null; openReturn(r); }
    else { afterModalClosed(); }
    updateHud();
  },
  'close-panel-nofocus': () => closePanel(),
  'slot-edit': (el) => {
    const i = Number(el.dataset.slot);
    app.slotEdit = app.slotEdit === i ? null : i;
    renderPanel({ focusKey: el.dataset.key });
    if (app.sound?.isEnabled()) app.sound.click?.();
  },
  'slot-track': (el) => {
    const i = Number(el.dataset.slot), trackId = el.dataset.track;
    const cur = app.state.slots[i];
    const modeId = cur?.mode || 'close';
    app.slotEdit = i;
    panelMutate((s) => E.setSlot(s, i, trackId, modeId), { focusKey: el.dataset.key, toast: `潮眼 ${i + 1} 已改为「${TRACK_BY_ID[trackId]?.name}」` });
  },
  'slot-mode': (el) => {
    const i = Number(el.dataset.slot), modeId = el.dataset.mode;
    const cur = app.state.slots[i];
    if (!cur) { toastMsg('先为这股潮眼选一个卷种，再定读法。', 'info'); return; }
    app.slotEdit = i;
    panelMutate((s) => E.setSlot(s, i, cur.track, modeId), { focusKey: el.dataset.key, toast: `潮眼 ${i + 1} 改为「${MODE_BY_ID[modeId]?.name}」` });
  },
  'start-lesson': (el) => {
    const appId = el.dataset.app, methodId = el.dataset.method;
    const a = APPRENTICES.find((x) => x.id === appId);
    panelMutate((s) => E.startLesson(s, appId, methodId), { focusKey: el.dataset.key, chime: 'success', toast: `已为${a?.name || '学徒'}安排「${METHOD_BY_ID[methodId]?.name}」` });
  },
  'start-defense': (el) => {
    try {
      const next = E.startDefense(app.state, el.dataset.app);
      app.state = next; saveState();
      closePanel({ silent: true });
      openEventModal();
    } catch (err) { toastMsg(err?.message || '还不能开始答辩。', 'warn'); }
  },
  'atelier-track': (el) => {
    app.atelierTrack = el.dataset.track || 'nature';
    renderPanel({ focusKey: el.dataset.key });
    if (app.sound?.isEnabled()) app.sound.page?.();
  },
  'curate': (el) => {
    const vid = el.dataset.volume, eid = el.dataset.edition;
    const vt = VOLUMES.find((v) => v.id === vid)?.title || '一卷';
    panelMutate((s) => E.curateVolume(s, vid, eid), { focusKey: el.dataset.key, chime: 'success', toast: `《${vt}》已以「${EDITION_BY_ID[eid]?.name || '藏本'}」入藏。` });
  },
  'set-access': (el) => panelMutate((s) => E.setAccessPolicy(s, el.dataset.id), { focusKey: el.dataset.key, toast: `共阅方案改为「${ACCESS_BY_ID[el.dataset.id]?.name}」` }),
  'set-budget': (el) => panelMutate((s) => E.setBudgetMode(s, el.dataset.id), { focusKey: el.dataset.key, toast: `用度改为「${BUDGET_BY_ID[el.dataset.id]?.name}」` }),
  'set-robot-policy': (el) => panelMutate((s) => E.setRobotPolicy(s, el.dataset.id), { focusKey: el.dataset.key, toast: `缄默机政策改为「${ROBOT_POLICY_BY_ID[el.dataset.id]?.name}」` }),
  'upgrade-robot': (el) => panelMutate((s) => E.upgradeRobot(s, el.dataset.robot), { focusKey: el.dataset.key, chime: 'success', toast: `${ROBOT_BY_ID[el.dataset.robot]?.name}的限位器紧了一扣。` }),
  'crowdfund': (el) => panelMutate((s) => E.crowdfund(s), { focusKey: el.dataset.key, chime: 'success', toast: '共筹的卷贝送到了账房。' }),
  'commission': (el) => panelMutate((s) => E.takeCommission(s), { focusKey: el.dataset.key, toast: '接下一单代工修裱。' }),
  'take-loan': (el) => panelMutate((s) => E.takeLoan(s), { focusKey: el.dataset.key, toast: '借据压在了算盘下：四潮后还 140 贝。', chime: 'warning' }),
  'repay-loan': (el) => panelMutate((s) => E.repayLoan(s), { focusKey: el.dataset.key, chime: 'success', toast: '提前还清了文脉银行的借款。' }),
  'hold-finale': () => { if (app.state && readyForFinale(app.state)) openConfirmFinale(); else toastMsg('十二潮还没走完，先让潮水再走一会儿。', 'info'); },
  'confirm-finale': () => { closeAnyModal({ silent: true, skipAfter: true }); closePanel({ silent: true }); doFinale(); },
  'enter-idle': () => enterIdle(),
  'exit-idle': () => exitIdle(),
  'open-idle-event': () => openIdleEvent(),
  'fallback-collect': (el) => {
    const p = LOOSE_PAGES.find((x) => !app.state.foundPages.includes(x.id));
    if (!p) { toastMsg('风里的六张游页都已经在你的手里了。', 'info'); return; }
    collectPageAction(p.id);
    if (app.panelLoc === 'garden') renderPanel({ focusKey: el.dataset.key });
  },
  'continue-after-ending': () => { continueAfterEnding(); },
  'back-title': () => { goTitle(); },
  'event-option': (el) => { resolveEventOption(el.dataset.option); },
  'menu-pause': () => togglePause(),
  'close-toast': () => {},
};

// ── 文档级事件 ──────────────────────────────────────────────────────────────
function onDocumentClick(e) {
  const actionEl = e.target.closest('[data-action]');
  if (!actionEl || actionEl.disabled) return;
  const action = actionEl.dataset.action;
  if (!action) return;
  if (actionEl.closest('.modal-card')) {
    // 弹层内的动作：先确认该弹层仍在；modal-backdrop 不属于这里
  }
  const handler = ACTIONS[action];
  if (!handler) return;
  if (app.sound?.isEnabled() && action !== 'toggle-sound' && action !== 'event-option' && action !== 'confirm-finale' && action !== 'intro-done' && action !== 'continue-after-ending') {
    // 轻反馈；特殊动作自己带更合适的声
    try { app.sound.click?.(); } catch { /* ignore */ }
  }
  try { handler(actionEl, e); } catch (err) { console.error('[qilan] action failed:', action, err); toastMsg('这一步没能走通，再试一次？', 'warn'); }
}
function onDocumentKeydown(e) {
  if (app.modal) {
    if (e.key === 'Escape') {
      e.preventDefault();
      if (app.modal.dismissible) closeModal();
      return;
    }
    if (e.key === 'Tab') {
      const card = els.modalRoot.querySelector('.modal-card');
      const focusables = focusableIn(card);
      if (!focusables.length) { e.preventDefault(); return; }
      const first = focusables[0], last = focusables[focusables.length - 1];
      const active = document.activeElement;
      if (e.shiftKey) {
        if (active === first || !card?.contains(active)) { e.preventDefault(); last.focus(); }
      } else if (active === last || !card?.contains(active)) {
        e.preventDefault(); first.focus();
      }
    }
    return;
  }
  if (app.screen !== 'game' || !app.state) return;
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const t = e.target;
  const typing = t && t.closest && t.closest('input, textarea, select, [contenteditable="true"]');
  if (typing) return;
  if (e.key === 'Escape') {
    if (app.panelLoc) { e.preventDefault(); closePanel(); return; }
    if (app.idle) { e.preventDefault(); exitIdle(); return; }
    e.preventDefault(); openMenu(); return;
  }
  if (app.idle) return;
  if (e.key === 'e' || e.key === 'E') {
    if (app.panelLoc) { return; }
    e.preventDefault(); handleInteract(); return;
  }
  if (/^[1-7]$/.test(e.key) && !e.repeat) {
    const loc = LOCATIONS[Number(e.key) - 1];
    if (loc) { e.preventDefault(); goLocation(loc.id); }
    return;
  }
  if (app.panelLoc && ['w', 'a', 's', 'd', 'W', 'A', 'S', 'D', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
    // 让 stage 的 keydown 在同一个事件里接管：先合上潮窗
    closePanel({ silent: true });
  }
}

// ── 留馆（沉浸挂机） ───────────────────────────────────────────────────────
function enterIdle() {
  if (app.screen !== 'game' || !app.state || app.modal) return;
  if (app.panelLoc) closePanel({ silent: true });
  app.idle = true;
  app.walkToken++;
  app.walkingTo = null;
  updateDock(); updatePrompt();
  els.idleHud.hidden = false;
  document.body.classList.add('idle-mode');
  app.worldStage?.setIdleMode?.(true);
  app.worldStage?.setInputEnabled?.(false);
  syncStageInput();
  updatePinsVisibility();
  updatePrompt();
  updateIdleHud();
  updateSoundMood();
  if (app.sound?.isEnabled()) app.sound.page?.();
  requestAnimationFrame(() => { try { els.idleHud.querySelector('[data-action="exit-idle"]')?.focus({ preventScroll: true }); } catch { /* ignore */ } });
}
function exitIdle({ silent = false } = {}) {
  if (!app.idle) return;
  app.idle = false;
  els.idleHud.hidden = true;
  document.body.classList.remove('idle-mode');
  app.worldStage?.setIdleMode?.(false);
  updateDock(); updatePrompt(); updateHud();
  updatePinsVisibility();
  updateSoundMood();
  syncStageInput();
  if (!silent) {
    if (app.state?.activeEvent) openEventModal();
    else { requestAnimationFrame(() => { try { $('#idle-btn')?.focus({ preventScroll: true }); } catch { /* ignore */ } }); }
  } else if (app.state?.activeEvent && !app.modal) {
    // 静默退出（例如从留馆里点开信）：由调用方或 afterModal 处理
  }
}
function updateIdleHud() {
  if (!app.state || !app.idle) return;
  const s = app.state;
  const info = phaseInfo(s.phase, s.phaseT);
  setText($('#idle-clock'), info.fullName);
  setText($('#idle-sub'), `${info.overtime ? '长潮 · 十二潮已满' : `第 ${Math.min(s.phase, SEASON_PHASES)} / ${SEASON_PHASES} 潮`} · ${info.tideName}（${info.tideHint}）· ${info.weather}。`);
  const res = `<span>${icon('pages', 15)} <b>${Math.floor(s.pages)}</b> 活页</span><span>${icon('insight', 15)} <b>${Math.floor(s.insight)}</b> 烛思</span><span>${icon('readers', 15)} <b>${Math.floor(s.readers)}</b> 阅众</span><span>${icon('cash', 15)} <b>${Math.round(s.cash)}</b> 卷贝</span><span>${icon('boundary', 15)} 边界 <b>${Math.round(s.boundary)}</b></span>`;
  if (res !== app.lastIdleHTML) { app.lastIdleHTML = res; $('#idle-resources').innerHTML = res; }
  const notes = s.notes.slice(-4).reverse();
  const ticker = notes.map((nt, i) => `<span class="ticker-item ${i === 0 ? 'is-new' : ''}">${icon(nt.kind === 'event' ? 'desk' : nt.kind === 'lesson' ? 'quill' : 'leaf', 12)} ${esc(nt.phaseLabel || '')} · <b>${esc(nt.title)}</b></span>`).join('');
  const tk = $('#idle-ticker');
  if (tk && tk.dataset.sig !== String(s.noteSeq)) { tk.dataset.sig = String(s.noteSeq); tk.innerHTML = ticker || `<span class="ticker-item">${esc(LOCATION_BY_ID.heart.quote)}</span>`; }
  const pending = (s.activeEvent ? 1 : 0) + (s.pendingEvents?.length || 0);
  const alert = $('#idle-alert');
  if (alert) {
    alert.hidden = !pending;
    if (pending) alert.innerHTML = `案头有 ${pending} 封笺在等你 <span aria-hidden="true">→</span>`;
  }
}

// ── HUD / 侧栏 / 全量刷新 ──────────────────────────────────────────────────
function updateClockHold() {
  if (!app.state) return '';
  if (app.modal) return '潮钟暂歇 · 读信/翻卷中';
  if (app.panelLoc) return '潮钟暂歇 · 读卷中';
  if (app.paused) return '潮钟已暂歇 · 点钟继续';
  if (app.state.activeEvent) return '有信在等你';
  return '';
}
function updateHud() {
  const s = app.state;
  if (!s) return;
  const info = phaseInfo(s.phase, s.phaseT);
  const hold = updateClockHold();
  setText(els.clockPhase, info.fullName);
  setText(els.clockTide, `${info.tideName} · ${info.tideHint}`);
  setText(els.clockRemain, fmtMMSS(info.remain));
  setText(els.clockSub, info.overtime ? `长潮 · 已满十二潮 · ${hold || '可去望潮台'}` : `第 ${info.phase} / ${SEASON_PHASES} 潮${hold ? ` · ${hold}` : ''}`);
  setText(els.clockWeather, hold ? hold : info.weather);
  const pct = Math.round(Math.min(100, Math.max(0, (1 - s.phaseT) * 100)));
  if (els.clockBarFill && els.clockBarFill.style.width !== `${pct}%`) els.clockBarFill.style.width = `${pct}%`;
  // 顶部进度用剩余时间，把 width 解释为“这一潮还剩多少”；也加 is-held 样式
  els.hudClock.classList.toggle('is-held', !!hold);
  els.hudClock.setAttribute('aria-label', `潮钟：${info.fullName}，${hold || info.weather}。点击可暂歇或继续。`);
  const iconName = info.slot === 3 ? 'moon' : info.slot === 2 ? 'dusk' : info.slot === 1 ? 'noon' : 'sun';
  if (iconName !== app.lastClockIcon) { app.lastClockIcon = iconName; els.clockIcon.innerHTML = icon(iconName, 20); }
  setText($('#res-pages'), Math.floor(s.pages));
  setText($('#res-insight'), Math.floor(s.insight));
  setText($('#res-readers'), Math.floor(s.readers));
  setText($('#res-cash'), Math.round(s.cash));
  const badge = $('#desk-badge');
  if (badge) { badge.hidden = app.unread <= 0; setText(badge, app.unread > 99 ? '99+' : app.unread); }
  if (app.worldStage?.ok) app.worldStage.setClock?.(s.phase, s.phaseT);
  updateSideStatus();
  updateDock();
  updateIdleHud();
  const titleHas = document.body.dataset.screen === 'title';
  if (titleHas) updateTitleDebug();
}
function updateSideStatus() {
  if (!app.state) return;
  const html = V.sideStatusHTML(app.state);
  if (html !== app.lastSideHTML) { app.lastSideHTML = html; els.sideStatus.innerHTML = html; }
}
function refreshAll(skipPanel = false) {
  updateHud();
  updateTitle();
  if (app.panelLoc && !skipPanel) renderPanel({});
  updatePrompt();
  updateDock();
  applyPins();
}
// ── 潮钟：每 180ms 推进一步；面板/弹层/暂停时停；留馆时继续 ───────────────────
function canAdvance() {
  return !!app.state && app.screen === 'game' && !app.state.ended && !app.paused && !app.modal && !app.state.activeEvent && (app.idle || !app.panelLoc);
}
function simTick() {
  const now = performance.now();
  const dt = Math.min(0.6, Math.max(0, (now - app.lastTickAt) / 1000));
  app.lastTickAt = now;
  if (!app.state || app.screen !== 'game') return;
  if (app.idle) updateIdleHud();
  if (!canAdvance()) {
    // 只更新时钟的“暂歇”标记，不推进生产
    updateHud();
    return;
  }
  const before = app.state;
  const beforePhase = before.phase;
  const beforeSlot = phaseInfo(before.phase, before.phaseT).slot;
  const beforeSeq = before.noteSeq || 0;
  let next;
  try { next = E.advance(before, dt); } catch (err) { console.error('[qilan] tick failed:', err); return; }
  app.state = next;
  const newNotes = next.notes.filter((n) => (n.seq || 0) > beforeSeq);
  if (newNotes.length) handleNewNotes(newNotes);
  const nowSlot = phaseInfo(next.phase, next.phaseT).slot;
  if (next.phase !== beforePhase) {
    app.lastSideHTML = '';
    if (!app.idle && !next.activeEvent) {
      toastMsg(`潮钟 · ${phaseInfo(next.phase, 0).fullName}`, 'info');
    }
    if (nowSlot !== beforeSlot) updateSoundMood();
    if (app.idle) updateIdleHud();
  }
  if (next.activeEvent && !before.activeEvent) {
    saveState();
    refreshAll();
    if (app.idle) { updateIdleHud(); return; }
    if (app.modal) return;
    openEventModal();
    return;
  }
  updateHud();
  if (now - app.lastSaveAt > 3200) saveState();
}
function handleNewNotes(newNotes) {
  app.unread += newNotes.length;
  if (app.idle) return;
  // 只对“课记 / 系统节点”做轻提示；信笺会以弹层出现；入藏/游页由动作自身提示
  for (const n of newNotes) {
    if (n.kind === 'lesson') { toastMsg(n.title, 'good'); if (app.sound?.isEnabled()) app.sound.chime?.('success'); }
    else if (n.kind === 'system' && (n.title === '十二潮已满' || n.title === '灯油调价')) {
      toastMsg(n.title === '十二潮已满' ? '十二潮已满：可去望潮台主持望潮夜。' : '灯油调价了：第 7 潮起每潮多支 8 贝。', n.title === '十二潮已满' ? 'good' : 'warn');
      if (app.sound?.isEnabled()) app.sound.chime?.(n.title === '十二潮已满' ? 'success' : 'warning');
    }
  }
  updateHud();
}

// ── 提示条 ──────────────────────────────────────────────────────────────────
let toastSeq = 0;
function toastMsg(text, tone = 'info') {
  if (!els.toastRoot || !text) return;
  const el = document.createElement('div');
  el.className = `toast toast-${tone}`;
  el.dataset.toastId = String(++toastSeq);
  el.innerHTML = `<span class="toast-ico">${icon(tone === 'warn' ? 'warn' : tone === 'good' ? 'check' : tone === 'gold' ? 'spark' : 'info', 16)}</span><span>${esc(text)}</span>`;
  els.toastRoot.appendChild(el);
  while (els.toastRoot.children.length > 4) els.toastRoot.firstElementChild.remove();
  setTimeout(() => { el.classList.add('is-out'); setTimeout(() => el.remove(), 320); }, 3200);
}

// ── 可见性 / 保存 / 读档 ────────────────────────────────────────────────────
function onVisibility() {
  if (document.hidden) {
    app.hiddenAt = Date.now();
    if (app.state) { app.state.lastSeen = Date.now(); writeJSON(SAVE_KEY, app.state); }
  } else {
    if (!app.state || app.screen !== 'game') return;
    if (app.state.ended) return;
    if (app.modal || app.panelLoc) { app.state.lastSeen = Date.now(); writeJSON(SAVE_KEY, app.state); return; }
    const res = catchUpOffline(app.state, Date.now());
    app.state = res.state;
    if (res.report) {
      if (app.idle) exitIdle({ silent: true });
      saveState();
      refreshAll();
      openReturn(res.report);
    } else {
      saveState(); refreshAll();
    }
  }
}
function onPageHide() {
  if (app.state) { app.state.lastSeen = Date.now(); writeJSON(SAVE_KEY, app.state); }
}
function hideBoot() {
  if (app.booted) return;
  app.booted = true;
  document.body.classList.add('is-booted');
  const veil = $('#boot-veil');
  if (veil) {
    veil.classList.add('is-leaving');
    setTimeout(() => { veil.hidden = true; }, 700);
  }
}

// ── 初始化 ──────────────────────────────────────────────────────────────────
function cacheEls() {
  const ids = [
    'title-screen', 'game-screen', 'ending-screen', 'ending-content', 'title-canvas', 'title-fallback', 'title-ending-count',
    'title-sound-label', 'btn-primary', 'btn-primary-label', 'btn-secondary', 'title-save-hint', 'title-foot-right',
    'world-canvas', 'world-fallback', 'pins-layer', 'hud-clock', 'clock-icon', 'clock-phase', 'clock-tide', 'clock-remain',
    'clock-bar-fill', 'clock-sub', 'clock-weather', 'hud-resources', 'res-pages', 'res-insight', 'res-readers', 'res-cash',
    'btn-desk', 'btn-sound', 'hud-sound-label', 'desk-badge', 'side-status', 'interaction-prompt', 'location-dock',
    'idle-btn', 'idle-hud', 'idle-clock', 'idle-sub', 'idle-resources', 'idle-ticker', 'idle-alert', 'toast-root',
    'panel-root', 'side-panel', 'panel-content', 'modal-root', 'boot-veil',
  ];
  for (const id of ids) els[toCamel(id)] = document.getElementById(id);
  els.pinsLayer = document.getElementById('pins-layer');
  els.panelRoot = document.getElementById('panel-root');
  els.sidePanel = document.getElementById('side-panel');
  els.panelContent = document.getElementById('panel-content');
  els.modalRoot = document.getElementById('modal-root');
  els.hudClock = document.getElementById('hud-clock');
  els.clockIcon = document.getElementById('clock-icon');
  els.locationDock = document.getElementById('location-dock');
  els.idleHud = document.getElementById('idle-hud');
  els.idleBtn = document.getElementById('idle-btn');
  els.pinsLayer = document.getElementById('pins-layer');
  els.endingScreen = document.getElementById('ending-screen');
  els.endingContent = document.getElementById('ending-content');
  els.titleScreen = document.getElementById('title-screen');
  els.gameScreen = document.getElementById('game-screen');
  els.interactionPrompt = document.getElementById('interaction-prompt');
  els.sideStatus = document.getElementById('side-status');
  els.toastRoot = document.getElementById('toast-root');
  els.worldFallback = document.getElementById('world-fallback');
}
function toCamel(id) { return id.replace(/-([a-z])/g, (_, c) => c.toUpperCase()); }

function init() {
  cacheEls();
  app.meta = loadMeta();
  app.state = loadSaved();
  mountIcons(document);
  // 动态骨架
  els.locationDock.innerHTML = V.dockHTML();
  ensurePins();
  els.hudClock.addEventListener('click', () => { if (app.screen === 'game' && !app.modal) togglePause(); });
  els.hudClock.setAttribute('role', 'button');
  els.hudClock.setAttribute('tabindex', '0');
  els.hudClock.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && app.screen === 'game' && !app.modal) { e.preventDefault(); togglePause(); } });
  // HUD 音频按钮在初始 HTML 里是 [data-icon=sound]；换成可切换图标
  const btnIco = $('#btn-sound .hi-ico');
  if (btnIco) btnIco.innerHTML = icon('soundOff', 18);

  document.addEventListener('click', onDocumentClick);
  document.addEventListener('keydown', onDocumentKeydown);
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pagehide', onPageHide);
  window.addEventListener('beforeunload', onPageHide);

  initSound();
  updateSoundUI();
  setScreen('title');
  initTitleStage();
  updateTitle();
  app.lastTickAt = performance.now();
  setInterval(simTick, 180);
  window.__QILAN__ = makeDebugHandle();
  // 开场遮罩：等标题首帧或 1.4s，再收
  Promise.race([Promise.resolve(app.titleStage?.ready).catch(() => false), sleep(1400)]).then(() => {
    setTimeout(hideBoot, 220);
  });
  // 若标题场景初始化很慢，也给一个兜底收口
  setTimeout(hideBoot, 2800);
  console.info('%c栖澜 · 万卷潮%c  潮水把答案推向岸边，我们负责把问题留下。', 'color:#147b7b;font-weight:700', 'color:inherit');
}

function makeDebugHandle() {
  return {
    get screen() { return app.screen; },
    get state() { return app.state ? clone(app.state) : null; },
    get modal() { return app.modal ? app.modal.type : null; },
    get panel() { return app.panelLoc; },
    get idle() { return app.idle; },
    get paused() { return app.paused; },
    get nearby() { return app.nearby ? { ...app.nearby } : null; },
    get walkingTo() { return app.walkingTo; },
    get meta() { return clone(app.meta); },
    get worldReady() { return !!app.worldStage?.ok; },
    get worldFailed() { return app.worldFailed; },
    get soundOn() { return !!app.sound?.isEnabled(); },
    get soundState() { try { return app.sound?.getState?.() || null; } catch { return null; } },
    get titleInfo() { try { return app.titleStage?.getInfo?.() || null; } catch { return null; } },
    get worldInfo() { try { return app.worldStage?.getDebug?.() || null; } catch { return null; } },
    engine: E, selectors: S,
    goLocation: (id) => goLocation(id),
    teleport: (id) => debugTeleport(id),
    teleportPoint: (x, z) => {
      closeAnyModal({ silent: true, skipAfter: true });
      closePanel({ silent: true });
      const r = app.worldStage?.teleportPoint?.(x, z) || null;
      updatePrompt(); updateDock(); updatePinsVisibility();
      return r;
    },
    interact: () => handleInteract(),
    advance: (seconds) => debugAdvance(seconds),
    setPhase: (phase, phaseT = 0) => debugSetPhase(phase, phaseT),
    closeModal: () => closeAnyModal({ silent: true, skipAfter: true }),
    openPanel: (id) => openPanel(id),
    closePanel: () => closePanel({ silent: true }),
    setPause: (v) => { if (!!v !== app.paused) togglePause(); },
    loadState: (raw) => {
      const s = E.hydrateRun(raw);
      if (!s) return false;
      closeAnyModal({ silent: true, skipAfter: true });
      closePanel({ silent: true });
      app.state = s;
      saveState();
      refreshAll();
      updateSoundMood();
      return true;
    },
  };
}
function debugSetPhase(phase, phaseT = 0) {
  if (!app.state) return false;
  const s = clone(app.state);
  s.phase = Math.max(1, Math.min(99, Math.floor(phase) || 1));
  s.phaseT = Math.max(0, Math.min(0.99, Number(phaseT) || 0));
  if (s.phase >= 7) s.energyHike = true;
  app.state = s;
  saveState();
  refreshAll();
  return true;
}
function debugAdvance(seconds) {
  if (!app.state || app.screen !== 'game') return { ok: false };
  let left = Math.max(0, Number(seconds) || 0);
  let guard = 0;
  while (left > 0 && guard++ < 100) {
    if (app.state.ended) break;
    const next = E.advance(app.state, left);
    app.state = next;
    left = 0;
    if (next.activeEvent) break;
  }
  saveState();
  refreshAll();
  if (app.state.activeEvent && !app.modal && !app.idle) openEventModal();
  return { ok: true, phase: app.state.phase, activeEvent: app.state.activeEvent };
}
function debugTeleport(id) {
  if (!app.state || app.screen !== 'game') return false;
  if (app.idle) exitIdle({ silent: true });
  closeAnyModal({ silent: true, skipAfter: true });
  closePanel({ silent: true });
  const ok = app.worldStage?.ok ? app.worldStage.teleportTo?.(id) : true;
  if (ok === false) return false;
  if (app.worldStage?.ok) {
    app.worldStage.setInputEnabled?.(true);
    // teleportTo 会计算 nearby 并触发 onNearby；再显式同步一次
    app.nearby = app.worldStage.getNearby?.() || app.nearby;
  }
  openPanel(id);
  return true;
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
else init();
