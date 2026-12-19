// 金稔纪 · 万穗长明 — 主控制器
// 核心流程：标题 → 开犁信 → 旬首事件 → 三工一灯 → 落灯夜账 → 下一候 → 团年饭/结局。
// 这里是唯一把 sim / 3D / 声音 / UI 接起来的地方；UI 渲染在 ui/views.js 与 ui/modals.js。

import {
  WORLD, PEOPLE, BOND_ORDER, CROPS, CROP_ORDER, FIELD_BY_ID, FIELDS, PLACES,
  TURN_BY_NO, SEASON_BY_ID, GAME, HEART_BY_ID, ENDING_ORDER,
} from './content/world.js';
import { CODEX } from './content/codex.js';
import { ENDINGS } from './content/endings.js';
import {
  createRun, sowField, irrigateAll, irrigateField, tendField, fertilizeField,
  harvestField, doHeart, endTurn, resolveEnding,
} from './sim/engine.js';
import { getPendingEvent, applyEventChoice } from './sim/events.js';
import * as market from './sim/market.js';
import {
  getDerived, forwardPriceOf, priceOf, buyPriceOf, debtPressure,
} from './sim/selectors.js';
import { round1 } from './sim/rules.js';
import { serializeRun, hydrateRun, peekSave, validateState } from './sim/save.js';
import * as views from './ui/views.js';
import * as modals from './ui/modals.js';
import { icon } from './ui/icons.js';

const $ = (sel, root = document) => root.querySelector(sel);
const SAVE_KEY = WORLD.saveKey;
const META_KEY = WORLD.metaKey;

const app = {
  screen: 'title',
  state: null,
  selectedFieldId: null,
  tab: 'fields',
  place: 'overview',
  modal: null,
  modalStack: [],
  lastFocused: null,
  codexChapter: 'star',
  trade: null,
  confirmPeek: null,
  ledger: null,
  expandedFieldHint: null,
  soundOn: false,
  unlocked: [],
  anchors: [],
  scene: null,
  planet: null,
  scenePromise: null,
  planetPromise: null,
  sound: null,
  soundInit: null,
  endingShown: false,
  toastTimer: null,
  reducedMotion: typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false,
  busy: false,
  booted: false,
};

// ———————————————————————— 小工具 ————————————————————————

function toast(message, tone = 'info') {
  const el = $('#toast');
  if (!el) return;
  el.textContent = message;
  el.className = `toast is-show toast--${tone}`;
  clearTimeout(app.toastTimer);
  app.toastTimer = setTimeout(() => {
    el.className = 'toast';
  }, 3000);
}

function playSound(name) {
  try { app.sound?.play?.(name); } catch { /* 声音是锦上添花，不打断游戏 */ }
}

function loadMeta() {
  try {
    const raw = localStorage.getItem(META_KEY);
    if (!raw) return { unlocked: [] };
    const obj = JSON.parse(raw);
    if (obj && Array.isArray(obj.unlocked)) {
      return { unlocked: obj.unlocked.filter((id) => ENDING_ORDER.includes(id)) };
    }
  } catch { /* 忽略损坏的图鉴 */ }
  return { unlocked: [] };
}

function saveMeta() {
  try { localStorage.setItem(META_KEY, JSON.stringify({ unlocked: app.unlocked, v: 1 })); } catch { /* ignore */ }
}

function saveNow() {
  if (!app.state) return;
  try { localStorage.setItem(SAVE_KEY, serializeRun(app.state)); } catch { /* 隐私模式等 */ }
}

function loadRawSave() {
  try { return localStorage.getItem(SAVE_KEY); } catch { return null; }
}

function currentWeatherKey() {
  if (!app.state || app.state.ended) return null;
  return TURN_BY_NO[app.state.turn]?.weather || null;
}

// ———————————————————————— 3D：标题星球与主场景（可选增强） ————————————————————————

async function initPlanet() {
  if (app.planetPromise) return app.planetPromise;
  app.planetPromise = (async () => {
    try {
      const mod = await import('./three/planet.js');
      const planet = mod.createPlanetScene({
        canvas: $('#planet-canvas'),
        reducedMotion: app.reducedMotion,
        onReady: () => {
          $('#screen-title')?.classList.add('is-planet-ready');
        },
      });
      app.planet = planet;
      if (!planet || planet.available === false) {
        $('#screen-title')?.classList.add('is-planet-fallback');
      } else if (planet.ready && typeof planet.ready.then === 'function') {
        await planet.ready.catch(() => {
          $('#screen-title')?.classList.add('is-planet-fallback');
        });
      }
    } catch (err) {
      console.warn('[金稔纪] 标题星球未能点亮：', err?.message || err);
      $('#screen-title')?.classList.add('is-planet-fallback');
    }
  })();
  return app.planetPromise;
}

function showFarmFallback() {
  const game = $('#screen-game');
  const fallback = $('#farm-fallback');
  const canvas = $('#farm-canvas');
  game?.classList.add('is-farm-fallback');
  if (fallback) fallback.hidden = false;
  if (canvas) canvas.style.display = 'none';
  const pins = $('#scene-pins');
  if (pins) pins.hidden = true;
}

async function ensureFarmScene() {
  if (app.scene) return app.scene;
  if (app.scenePromise) return app.scenePromise;
  app.scenePromise = (async () => {
    try {
      const mod = await import('./three/farm.js');
      const scene = mod.createFarmScene({
        canvas: $('#farm-canvas'),
        reducedMotion: app.reducedMotion,
        onSelectField: (fieldId) => {
          if (app.state && !app.state.ended && app.modal === null) selectField(fieldId);
        },
        onSelectPlace: (placeId) => {
          if (app.state && app.modal === null) goPlace(placeId);
        },
        onAnchors: (anchors) => applyAnchors(anchors),
        onError: (err) => {
          console.warn('[金稔纪] 长明庄 3D 未能点亮：', err?.stack || err?.message || err);
          showFarmFallback();
        },
      });
      if (!scene || scene.available === false) {
        app.scene = null;
        showFarmFallback();
        return null;
      }
      app.scene = scene;
      syncScene({ immediate: true });
      return scene;
    } catch (err) {
      console.warn('[金稔纪] 长明庄 3D 未能点亮：', err?.stack || err?.message || err);
      app.scene = null;
      showFarmFallback();
      return null;
    }
  })();
  return app.scenePromise;
}

function buildSceneView() {
  const state = app.state;
  if (!state) return null;
  const meta = TURN_BY_NO[state.turn];
  return {
    turn: state.turn,
    season: SEASON_BY_ID[meta.seasonId].id,
    weather: meta.weather,
    fields: state.fields.map((f) => ({
      id: f.id,
      crop: f.crop,
      progress: f.progress,
      status: !f.crop ? 'fallow' : f.progress >= 100 ? 'ripe' : 'growing',
      moisture: f.moisture,
      fertility: f.fertility,
      care: f.care,
      selected: app.selectedFieldId === f.id,
    })),
    selectedFieldId: app.selectedFieldId,
    war: state.border.war,
    crisis: state.macro.crisis,
  };
}

let syncScheduled = false;
function syncScene({ immediate = false } = {}) {
  const run = () => {
    syncScheduled = false;
    if (!app.scene || !app.state) return;
    try {
      app.scene.sync(buildSceneView(), { immediate });
      if (app.selectedFieldId && typeof app.scene.setSelectedField === 'function') {
        app.scene.setSelectedField(app.selectedFieldId);
      }
    } catch (err) {
      console.warn('[金稔纪] 3D 场景同步失败：', err?.message || err);
    }
  };
  if (immediate) { run(); return; }
  if (syncScheduled) return;
  syncScheduled = true;
  requestAnimationFrame(run);
}

function applyAnchors(anchors) {
  if (!Array.isArray(anchors)) return;
  app.anchors = anchors;
  const pinsRoot = $('#scene-pins');
  if (!pinsRoot) return;
  const map = new Map(anchors.map((a) => [a.id, a]));
  let visibleCount = 0;
  pinsRoot.querySelectorAll('.scene-pin').forEach((pin) => {
    const a = map.get(pin.dataset.place);
    if (!a || a.visible === false || !Number.isFinite(a.x) || !Number.isFinite(a.y)) {
      pin.classList.add('is-hidden');
      return;
    }
    pin.classList.remove('is-hidden');
    pin.style.transform = `translate3d(${Math.round(a.x)}px, ${Math.round(a.y)}px, 0) translate(-50%, calc(-100% - 8px))`;
    visibleCount += 1;
  });
  pinsRoot.classList.toggle('is-ready', visibleCount > 0);
}

function highlightPins() {
  const pinsRoot = $('#scene-pins');
  if (!pinsRoot) return;
  pinsRoot.querySelectorAll('.scene-pin').forEach((pin) => {
    const on = pin.dataset.place === app.place;
    pin.classList.toggle('is-active', on);
    if (on) pin.setAttribute('aria-current', 'true'); else pin.removeAttribute('aria-current');
  });
}

// ———————————————————————— 声音 ————————————————————————

async function initSound() {
  if (app.soundInit) return app.soundInit;
  app.soundInit = (async () => {
    try {
      const mod = await import('./audio/soundscape.js');
      app.sound = mod.createSoundscape();
    } catch (err) {
      console.warn('[金稔纪] 声景未能醒来：', err?.message || err);
      app.sound = null;
    }
  })();
  return app.soundInit;
}

function syncSoundContext() {
  if (!app.sound) return;
  try {
    let mood = 'farm';
    let weather = currentWeatherKey();
    if (app.screen === 'title') { mood = 'title'; weather = null; }
    else if (app.endingShown) { mood = 'ending'; weather = null; }
    else if (app.modal && ['event', 'ledger', 'intro'].includes(app.modal.type)) { mood = 'event'; }
    app.sound.setMood?.(mood);
    app.sound.setWeather?.(weather);
  } catch { /* ignore */ }
}

async function toggleSound() {
  await initSound();
  if (!app.sound) { toast('这台设备的声景没能醒来，仍可以安静地种田。', 'warn'); return; }
  try {
    const next = await app.sound.toggle();
    app.soundOn = typeof next === 'boolean' ? next : Boolean(app.sound.enabled);
  } catch {
    app.soundOn = false;
    toast('声景没能打开。check 一下浏览器是否允许声音。', 'warn');
  }
  renderSoundUI();
  syncSoundContext();
  if (app.soundOn) { playSound('click'); toast('声景已开：风、鸟、麦浪与木鱼。', 'info'); }
}

function renderSoundUI() {
  const titleBtn = document.querySelector('.title-nav-sound');
  if (titleBtn) {
    const label = titleBtn.querySelector('.sound-label');
    if (label) label.textContent = app.soundOn ? '开' : '关';
    titleBtn.classList.toggle('is-on', app.soundOn);
    titleBtn.setAttribute('aria-label', app.soundOn ? '关闭声景' : '打开声景');
    titleBtn.setAttribute('aria-pressed', app.soundOn ? 'true' : 'false');
  }
  const topbar = $('#topbar');
  if (topbar && app.state) topbar.innerHTML = views.renderTopbar(app);
}

// ———————————————————————— 页面渲染 ————————————————————————

function renderTitleState() {
  const peek = peekSave(loadRawSave());
  const btnNew = $('#btn-new-year');
  const btnContinue = $('#btn-continue');
  const meta = $('#continue-meta');
  renderSoundUI();
  if (!btnNew || !btnContinue) return;
  if (peek) {
    btnContinue.hidden = false;
    if (peek.ended) {
      const title = ENDINGS[peek.endingId]?.title || '上一年的年景';
      btnContinue.innerHTML = `翻看上一年 <span>· ${title}</span>`;
      btnContinue.className = 'btn btn-title-primary';
      btnNew.innerHTML = '再种一年 <span aria-hidden="true">→</span>';
      btnNew.className = 'btn btn-title-ghost';
    } else {
      btnContinue.innerHTML = `继续上回 <span>· 第 ${peek.turn} 候</span>`;
      btnContinue.className = 'btn btn-title-primary';
      btnNew.innerHTML = '重新开犁 <span aria-hidden="true">→</span>';
      btnNew.className = 'btn btn-title-ghost';
    }
  } else {
    btnContinue.hidden = true;
    btnNew.innerHTML = '接过穗印，开犁 <span aria-hidden="true">→</span>';
    btnNew.className = 'btn btn-title-primary';
  }
}

function renderAll({ resetPanelScroll = false } = {}) {
  if (!app.state) return;
  const state = app.state;
  const d = getDerived(state);
  const panelBody = $('#panel-body');
  const panelScroll = panelBody ? panelBody.scrollTop : 0;
  const rail = $('#left-rail');
  const railScroll = rail ? rail.scrollTop : 0;

  $('#topbar').innerHTML = views.renderTopbar(app);
  rail.innerHTML = views.renderLeftRail(state, d);
  $('#mobile-hud').innerHTML = views.renderMobileHud(state, d);
  $('#scene-bar').innerHTML = views.renderSceneBar(app.place, state);
  $('#action-panel').innerHTML = views.renderActionPanel(state, d, { tab: app.tab, selectedFieldId: app.selectedFieldId });
  rail.scrollTop = railScroll;
  const newBody = $('#panel-body');
  if (newBody) newBody.scrollTop = resetPanelScroll ? 0 : panelScroll;
  highlightPins();
  renderSoundUI();
}

// 同一个弹层再次渲染（切数量、开关声景等）时不重播整层入场动画，避免“闪一下”。
let renderedModalType = null;

function renderModal() {
  const root = $('#modal-root');
  if (!root) return;
  const m = app.modal;
  if (!m) {
    root.hidden = true;
    root.setAttribute('aria-hidden', 'true');
    root.innerHTML = '';
    root.classList.remove('is-modal-refresh');
    renderedModalType = null;
    document.body.classList.remove('modal-open');
    return;
  }
  const sameModal = !root.hidden && renderedModalType === m.type;
  const state = app.state;
  let content = '';
  let wide = false;
  let codex = false;
  let label = '长明庄';
  switch (m.type) {
    case 'intro': content = modals.renderIntroModal(); label = '开犁信'; break;
    case 'help': content = modals.renderHelpModal(); label = '农事手册'; wide = true; break;
    case 'event': content = modals.renderEventModal(m.event, m.result || null); label = m.event.title; break;
    case 'ledger': content = modals.renderLedgerModal(m.ledger, state); label = '夜账'; break;
    case 'crop-picker': content = modals.renderCropPickerModal(state, m.fieldId); label = '选种播种'; wide = true; break;
    case 'heart': content = modals.renderHeartModal(m.action, m.scene, m.summary); label = m.action.title; break;
    case 'trade': content = modals.renderTradeModal(state, app.trade); label = '金桥墟 · 买卖'; break;
    case 'forward-confirm': content = modals.renderForwardConfirmModal(state, m.qty); label = '青穗契'; break;
    case 'end-turn-confirm': content = modals.renderEndTurnConfirmModal(state); label = '落灯入夜'; break;
    case 'new-year-confirm': content = modals.renderNewYearConfirmModal(app.confirmPeek); label = '重新开犁'; break;
    case 'codex': content = modals.renderCodexModal(app.codexChapter, { hasJournal: !!app.state }); label = '金稔风土志'; codex = true; break;
    case 'dossier': content = modals.renderDossierModal(state, m.kind, m.id); label = '人物志'; break;
    case 'journal': content = modals.renderJournalModal(state); label = '手记'; break;
    case 'menu': content = modals.renderMenuModal(app); label = '案头'; break;
    case 'ending-gallery': content = modals.renderEndingGalleryModal(app.unlocked); label = '年景图鉴'; wide = true; break;
    default: content = '<div class="modal-paper"><p>这一页被风吹走了。</p></div>';
  }
  const cls = codex ? 'modal-panel modal-panel--codex' : `modal-panel modal-panel--paper ${wide ? 'modal-panel--wide' : ''}`;
  root.hidden = false;
  root.setAttribute('aria-hidden', 'false');
  root.classList.toggle('is-modal-refresh', sameModal);
  document.body.classList.add('modal-open');
  root.innerHTML = `<div class="modal-backdrop" data-action="modal-backdrop" aria-hidden="true"></div><div class="${cls}" role="dialog" aria-modal="true" aria-label="${escapeAttr(label)}" tabindex="-1">${content}</div>`;
  renderedModalType = m.type;
  const panel = root.querySelector('.modal-panel');
  requestAnimationFrame(() => {
    try { panel?.focus({ preventScroll: true }); } catch { /* ignore */ }
    if (codex) {
      const art = $('#codex-article');
      if (art) art.scrollTop = 0;
    }
  });
}

function escapeAttr(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// ———————————————————————— 弹层管理 ————————————————————————

function openModal(modal, { push = true } = {}) {
  if (!modal) return;
  if (push && app.modal) app.modalStack.push(app.modal);
  if (!app.modal) app.lastFocused = document.activeElement;
  app.modal = modal;
  renderModal();
  syncSoundContext();
}

function closeModal({ force = false } = {}) {
  const cur = app.modal;
  if (!cur) return;
  if (!force && cur.dismissible === false) return;
  app.modal = app.modalStack.pop() || null;
  renderModal();
  syncSoundContext();
  if (!app.modal) {
    try { if (app.lastFocused && app.lastFocused.isConnected) app.lastFocused.focus({ preventScroll: true }); } catch { /* ignore */ }
    app.lastFocused = null;
  }
}

function clearModals() {
  app.modal = null;
  app.modalStack = [];
  renderModal();
  syncSoundContext();
}

function rerenderModal() {
  renderModal();
}

// ———————————————————————— 标题 ↔ 主屏 ————————————————————————

function showTitle() {
  clearModals();
  app.screen = 'title';
  app.state = null;
  app.selectedFieldId = null;
  app.place = 'overview';
  app.tab = 'fields';
  app.endingShown = false;
  document.body.classList.remove('ending-open');
  const ending = $('#ending-root');
  if (ending) { ending.hidden = true; ending.innerHTML = ''; }
  const game = $('#screen-game');
  const title = $('#screen-title');
  if (game) { game.hidden = true; game.classList.remove('is-farm-fallback'); }
  if (title) title.hidden = false;
  document.body.dataset.screen = 'title';
  renderTitleState();
  syncSoundContext();
  requestAnimationFrame(() => { try { app.planet?.resize?.(); } catch { /* ignore */ } });
  window.scrollTo(0, 0);
}

function prepareGameScreen() {
  app.screen = 'game';
  document.body.dataset.screen = 'game';
  const title = $('#screen-title');
  const game = $('#screen-game');
  if (title) title.hidden = true;
  if (game) game.hidden = false;
}

function enterGame(state, { showEvent = true, resetScene = true } = {}) {
  clearModals();
  app.state = state;
  app.selectedFieldId = null;
  app.tab = 'fields';
  app.place = 'overview';
  app.endingShown = false;
  document.body.classList.remove('ending-open');
  const ending = $('#ending-root');
  if (ending) { ending.hidden = true; ending.innerHTML = ''; }
  prepareGameScreen();
  ensureFarmScene();
  if (resetScene) {
    try { app.scene?.focusPlace?.('overview', { immediate: true }); } catch { /* ignore */ }
  }
  renderAll({ resetPanelScroll: true });
  syncScene({ immediate: true });
  syncSoundContext();
  window.scrollTo(0, 0);
  if (state.ended) { showEnding(state); return; }
  if (showEvent) maybeShowPendingEvent();
}

function maybeShowPendingEvent() {
  if (!app.state || app.state.ended) return;
  const ev = getPendingEvent(app.state);
  if (ev) {
    openModal({ type: 'event', event: ev, dismissible: false });
    playSound('event');
  } else {
    syncSoundContext();
  }
}

function beginNewYear() {
  app.modalStack = [];
  const state = createRun();
  app.ledger = null;
  app.confirmPeek = null;
  enterGame(state, { showEvent: false });
  saveNow();
  app.modal = { type: 'intro', dismissible: false };
  renderModal();
  syncSoundContext();
  playSound('page');
}

function showEnding(state) {
  app.endingShown = true;
  app.state = state;
  const id = state.endingId || resolveEnding(state);
  state.endingId = id;
  state.ended = true;
  if (!app.unlocked.includes(id)) {
    app.unlocked.push(id);
    saveMeta();
  }
  saveNow();
  clearModals();
  const endingRoot = $('#ending-root');
  endingRoot.innerHTML = modals.renderEnding(state, app.unlocked);
  endingRoot.hidden = false;
  document.body.classList.add('ending-open');
  endingRoot.scrollTop = 0;
  ensureFarmScene();
  syncSoundContext();
  playSound('bell');
  try { app.sound?.setMood?.('ending'); } catch { /* ignore */ }
}

function leaveEndingToTitle() {
  document.body.classList.remove('ending-open');
  showTitle();
}

function continueSaved() {
  const saved = hydrateRun(loadRawSave());
  if (!saved) {
    toast('这份年账读不出来了。可以重新开犁。', 'warn');
    return;
  }
  clearModals();
  document.body.classList.remove('ending-open');
  enterGame(saved, { showEvent: true, resetScene: true });
  if (!saved.ended) toast(`接着上回：第 ${saved.turn} 候。`, 'info');
}

// ———————————————————————— 田事 / 灯下 / 市场 ————————————————————————

function commitState(nextState, { toastMsg = null, sound = null, resetPanelScroll = false } = {}) {
  app.state = nextState;
  saveNow();
  syncScene();
  renderAll({ resetPanelScroll });
  syncSoundContext();
  if (toastMsg) toast(toastMsg, 'good');
  if (sound) playSound(sound);
}

function selectField(fieldId) {
  if (!app.state || app.state.ended) return;
  if (!FIELD_BY_ID[fieldId]) return;
  app.selectedFieldId = fieldId;
  app.tab = 'fields';
  app.place = app.place === 'overview' ? 'fields' : app.place;
  renderAll();
  syncScene();
  if (app.scene?.setSelectedField) { try { app.scene.setSelectedField(fieldId); } catch { /* ignore */ } }
  requestAnimationFrame(() => {
    const card = document.querySelector('.field-card.is-selected');
    if (card) card.scrollIntoView({ block: 'nearest', behavior: app.reducedMotion ? 'auto' : 'smooth' });
  });
}

function goPlace(placeId) {
  if (!app.state || !PLACES.some((p) => p.id === placeId)) return;
  app.place = placeId;
  try { app.scene?.focusPlace?.(placeId); } catch { /* ignore */ }
  const mapTab = { home: 'heart', fields: 'fields', canal: 'fields', market: 'market', watch: 'society', seedhall: 'society' };
  const nextTab = mapTab[placeId] || 'fields';
  if (nextTab !== app.tab) { app.tab = nextTab; renderAll({ resetPanelScroll: true }); } else renderAll();
  highlightPins();
  playSound('page');
  const p = PLACES.find((x) => x.id === placeId);
  if (p) toast(`${p.name} · ${p.kicker}`, 'info');
}

function handleSow(fieldId, crop, seed) {
  const res = sowField(app.state, fieldId, { crop, seed });
  if (!res.ok) { toast(res.error || '这一把种子没能落下去。', 'warn'); playSound('error'); rerenderModal(); return; }
  app.modal = null; app.modalStack = [];
  app.selectedFieldId = fieldId; app.tab = 'fields';
  commitState(res.state, { toastMsg: res.message, sound: 'sow' });
  renderModal();
  requestAnimationFrame(() => {
    const card = document.querySelector('.field-card.is-selected');
    if (card) card.scrollIntoView({ block: 'nearest', behavior: app.reducedMotion ? 'auto' : 'smooth' });
  });
}

function handleFarmAction(type, fieldId) {
  if (!app.state) return;
  let res;
  if (type === 'irrigateAll') res = irrigateAll(app.state);
  else if (type === 'irrigateField') res = irrigateField(app.state, fieldId);
  else if (type === 'tend') res = tendField(app.state, fieldId);
  else if (type === 'fertilize') res = fertilizeField(app.state, fieldId);
  else if (type === 'harvest') res = harvestField(app.state, fieldId);
  else return;
  if (!res.ok) { toast(res.error || '这一步没走通。', 'warn'); playSound('error'); return; }
  app.selectedFieldId = fieldId || app.selectedFieldId;
  commitState(res.state, {
    toastMsg: res.message,
    sound: type === 'irrigateAll' || type === 'irrigateField' ? 'water' : type === 'harvest' ? 'harvest' : type === 'tend' ? 'tend' : type === 'fertilize' ? 'tend' : 'click',
  });
}

function handleHeart(actionId) {
  if (!app.state) return;
  const res = doHeart(app.state, actionId);
  if (!res.ok) { toast(res.error || '这盏灯今天点不起来了。', 'warn'); playSound('error'); return; }
  app.state = res.state;
  saveNow();
  syncScene();
  renderAll();
  openModal({ type: 'heart', action: res.action, scene: res.scene, summary: res.summary, dismissible: true }, { push: false });
  playSound('heart');
}

function openTrade(cropId) {
  if (!app.state || app.state.ended) return;
  const stock = app.state.inventory[cropId] || 0;
  const qty = stock >= 1 ? 1 : round1(stock);
  app.trade = { cropId, mode: 'sell', qty: qty > 0 ? qty : 1 };
  openModal({ type: 'trade', dismissible: true }, { push: false });
}

function updateTrade(next) {
  app.trade = { ...app.trade, ...next };
  rerenderModal();
}

function handleTradeConfirm() {
  if (!app.state || !app.trade) return;
  const { cropId, mode } = app.trade;
  const qty = Math.round((Number(app.trade.qty) || 0) * 10) / 10;
  let res;
  if (mode === 'buy') res = market.buyCrop(app.state, cropId, qty);
  else res = market.sellCrop(app.state, cropId, qty);
  if (!res.ok) { toast(res.error || '秤没有认这笔账。', 'warn'); playSound('error'); rerenderModal(); return; }
  app.modal = null; app.modalStack = [];
  commitState(res.state, { toastMsg: res.message, sound: 'coin' });
  renderModal();
}

function handleMarketAction(fn, ...args) {
  if (!app.state) return;
  const res = fn(app.state, ...args);
  if (!res.ok) { toast(res.error || '这笔账没算成。', 'warn'); playSound('error'); return; }
  if (app.modal && ['forward-confirm'].includes(app.modal.type)) { app.modal = null; app.modalStack = []; renderModal(); }
  commitState(res.state, { toastMsg: res.message, sound: fn === market.buyWaterShare ? 'water' : fn === market.donateGrain ? 'heart' : 'coin' });
}

// ———————————————————————— 事件 / 落灯 / 结局 ————————————————————————

function handleEventChoice(eventId, choiceId) {
  if (!app.state) return;
  const res = applyEventChoice(app.state, eventId, choiceId);
  if (!res.ok) { toast(res.error || '这一笔没有落下去。', 'warn'); playSound('error'); return; }
  app.state = res.state;
  saveNow();
  syncScene();
  renderAll();
  app.modal = {
    type: 'event', event: res.event, dismissible: true,
    result: { choice: res.choice, summary: res.summary },
  };
  renderModal();
  syncSoundContext();
  playSound(res.state.border.war ? 'bell' : 'event');
  highlightPins();
}

function needsEndTurnConfirm() {
  const s = app.state;
  if (!s) return false;
  const ripe = s.fields.some((f) => f.crop && f.progress >= 100);
  const standing = s.turn === 11 && s.fields.some((f) => f.crop);
  return s.ap.work > 0 || s.ap.heart > 0 || ripe || standing;
}

function performEndTurn() {
  if (!app.state) return;
  const res = endTurn(app.state);
  if (!res.ok) { toast(res.error || '灯没能落下去。', 'warn'); playSound('error'); return; }
  app.state = res.state;
  app.ledger = res.ledger;
  app.selectedFieldId = null;
  saveNow();
  syncScene({ immediate: true });
  renderAll({ resetPanelScroll: true });
  app.modal = { type: 'ledger', ledger: res.ledger, dismissible: false };
  app.modalStack = [];
  renderModal();
  syncSoundContext();
  playSound('bell');
}

function handleLedgerNext() {
  const ledger = app.ledger;
  clearModals();
  if (ledger?.ended) {
    showEnding(app.state);
    return;
  }
  playSound('page');
  maybeShowPendingEvent();
}

function unlockEndingIfNeeded(state) {
  const id = state.endingId || resolveEnding(state);
  if (id && !app.unlocked.includes(id)) { app.unlocked.push(id); saveMeta(); }
}

// ———————————————————————— 弹层动作 ————————————————————————

function openHelp() { openModal({ type: 'help', dismissible: true }); }
function openMenu() { openModal({ type: 'menu', dismissible: true }); }
function openJournal() {
  if (!app.state) {
    toast('这一年的手记要开犁之后才落笔；先去田里落一笔吧。', 'info');
    return;
  }
  openModal({ type: 'journal', dismissible: true });
}
function openGallery() { openModal({ type: 'ending-gallery', dismissible: true }); }
function openCodex(chapter = null) {
  if (chapter && CODEX.some((c) => c.id === chapter)) app.codexChapter = chapter;
  else if (!app.codexChapter) app.codexChapter = 'star';
  openModal({ type: 'codex', dismissible: true });
}

// 图志切章只换 active 状态和正文，不重建整层（旧实现会重播 paper-in/veil-in，看起来像闪屏）。
function showCodexChapter(chapterId) {
  const ch = CODEX.find((c) => c.id === chapterId);
  if (!ch) return;
  app.codexChapter = ch.id;
  if (app.modal?.type !== 'codex') {
    app.modal = { type: 'codex', dismissible: true };
    renderModal();
    return;
  }
  const root = $('#modal-root');
  const shell = root?.querySelector('.codex-shell');
  const article = root?.querySelector('#codex-article');
  if (!shell || !article) { renderModal(); return; }
  const fromArticle = article.contains(document.activeElement);
  const navButtons = [...shell.querySelectorAll('.codex-nav-btn')];
  for (const btn of navButtons) {
    const active = btn.dataset.chapter === ch.id;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-current', active ? 'page' : 'false');
  }
  article.innerHTML = modals.renderCodexArticle(ch.id);
  // 立刻回到新章开头（CSS 的 smooth 会让它看起来像从旧位置滑走）。
  article.style.scrollBehavior = 'auto';
  article.scrollTop = 0;
  article.style.scrollBehavior = '';
  const activeBtn = navButtons.find((btn) => btn.dataset.chapter === ch.id);
  if (activeBtn) activeBtn.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  // 用页脚「上一章/下一章」切换时，原按钮随正文一起换掉了，把焦点交给正文。
  if (fromArticle) {
    try { article.focus({ preventScroll: true }); } catch { /* ignore */ }
  }
  playSound('page');
}

function openDossier(kind, id) {
  app.lastDossier = { kind, id };
  openModal({ type: 'dossier', kind, id, dismissible: true });
}

function downloadJournal() {
  if (!app.state) return;
  try {
    const md = modals.buildYearbookMarkdown(app.state);
    const name = app.state.ended && app.state.endingId
      ? `金稔纪_${ENDINGS[app.state.endingId]?.title || '岁记'}.md`
      : `金稔纪_长明灶岁记_第${app.state.turn}候.md`;
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    toast('手记已抄好，落成一个 .md 文件。', 'good');
  } catch (err) {
    toast('手记没能抄出来，请再试一次。', 'warn');
  }
}

// ———————————————————————— 全局事件 ————————————————————————

function findTrigger(target) {
  return target && typeof target.closest === 'function' ? target.closest('[data-action]') : null;
}

function isModalPanelTarget(target) {
  return Boolean(target && target.closest && target.closest('.modal-panel'));
}

async function handleAction(el, ev) {
  const action = el.dataset.action;
  if (!action) return;
  const d = el.dataset;

  switch (action) {
    case 'modal-backdrop':
      if (app.modal && app.modal.dismissible !== false) closeModal();
      return;
    case 'close-modal':
      closeModal();
      return;
    case 'new-year': {
      const peek = peekSave(loadRawSave());
      if (peek) {
        app.confirmPeek = peek;
        openModal({ type: 'new-year-confirm', dismissible: true });
      } else {
        beginNewYear();
      }
      return;
    }
    case 'continue':
      continueSaved();
      return;
    case 'confirm-new-year':
      clearModals();
      app.confirmPeek = null;
      beginNewYear();
      return;
    case 'go-title':
      leaveEndingToTitle();
      return;
    case 'restart-year': {
      const peek = peekSave(loadRawSave());
      app.confirmPeek = peek;
      openModal({ type: 'new-year-confirm', dismissible: true });
      return;
    }
    case 'open-help':
      openHelp();
      return;
    case 'open-menu':
      openMenu();
      return;
    case 'open-journal':
      openJournal();
      return;
    case 'open-codex':
      openCodex(d.chapter || null);
      return;
    case 'open-ending-gallery':
    case 'ending-gallery':
      openGallery();
      return;
    case 'codex-chapter': {
      showCodexChapter(d.chapter);
      return;
    }
    case 'open-dossier':
      openDossier(d.kind, d.id);
      return;
    case 'open-place':
      if (d.place) openDossier('place', d.place);
      else openCodex('home');
      return;
    case 'toggle-sound':
      await toggleSound();
      if (app.modal?.type === 'menu') renderModal();
      return;
    case 'intro-done':
      clearModals();
      maybeShowPendingEvent();
      return;
    case 'event-choice':
      handleEventChoice(d.event, d.choice);
      return;
    case 'ledger-next':
      handleLedgerNext();
      return;
    case 'end-turn':
      if (!app.state || app.state.ended) return;
      if (needsEndTurnConfirm()) openModal({ type: 'end-turn-confirm', dismissible: true }, { push: false });
      else performEndTurn();
      return;
    case 'confirm-end-turn':
      clearModals();
      performEndTurn();
      return;
    case 'tab':
      if (d.tab && ['fields', 'heart', 'market', 'society'].includes(d.tab)) {
        app.tab = d.tab;
        renderAll({ resetPanelScroll: true });
        playSound('page');
      }
      return;
    case 'place':
      if (d.place) goPlace(d.place);
      return;
    case 'overview': {
      app.place = 'overview';
      try { app.scene?.focusPlace?.('overview'); } catch { /* ignore */ }
      renderAll();
      highlightPins();
      playSound('page');
      return;
    }
    case 'select-field':
      if (d.field) selectField(d.field);
      return;
    case 'open-sow': {
      if (!app.state || app.state.ended) return;
      if (d.field && !FIELD_BY_ID[d.field]) return;
      app.selectedFieldId = d.field;
      renderAll();
      syncScene();
      openModal({ type: 'crop-picker', fieldId: d.field, dismissible: true }, { push: false });
      return;
    }
    case 'sow':
      handleSow(d.field, d.crop, d.seed || 'old');
      return;
    case 'harvest':
    case 'irrigateAll':
    case 'irrigateField':
    case 'tend':
    case 'fertilize':
      handleFarmAction(action, d.field || null);
      return;
    case 'heart':
      if (d.heart) handleHeart(d.heart);
      return;
    case 'trade':
      openTrade(d.crop);
      return;
    case 'trade-mode':
      if (app.trade) {
        const mode = d.mode === 'buy' ? 'buy' : 'sell';
        const stock = app.state.inventory[app.trade.cropId] || 0;
        app.trade.mode = mode;
        app.trade.qty = mode === 'sell' ? (stock >= 1 ? 1 : round1(stock) || 0) : 1;
        rerenderModal();
      }
      return;
    case 'trade-step':
      if (app.trade && app.state) {
        const delta = Number(d.delta) || 0;
        const stock = app.state.inventory[app.trade.cropId] || 0;
        const unit = app.trade.mode === 'buy' ? buyPriceOf(app.state, app.trade.cropId) : priceOf(app.state, app.trade.cropId);
        const max = app.trade.mode === 'sell' ? stock : Math.floor(app.state.cash / unit * 10) / 10;
        let qty = round1((Number(app.trade.qty) || 0) + delta);
        qty = Math.max(0, Math.min(max, qty));
        app.trade.qty = qty;
        rerenderModal();
      }
      return;
    case 'trade-qty':
      if (app.trade) { app.trade.qty = Number(d.qty) || 0; rerenderModal(); }
      return;
    case 'trade-confirm':
      handleTradeConfirm();
      return;
    case 'open-forward-confirm':
      app.confirmQty = Number(d.qty) || 10;
      openModal({ type: 'forward-confirm', qty: app.confirmQty, dismissible: true }, { push: false });
      return;
    case 'confirm-forward':
      handleMarketAction(market.signForward, Number(d.qty) || app.confirmQty || 10);
      return;
    case 'borrow':
      handleMarketAction(market.borrow, Number(d.amount) || 20);
      return;
    case 'repay': {
      const amount = d.amount === 'all' ? app.state.cash : Number(d.amount) || 10;
      handleMarketAction(market.repay, amount);
      return;
    }
    case 'buy-newseed':
      handleMarketAction(market.buyNewSeed, Number(d.qty) || 4);
      return;
    case 'buy-fert':
      handleMarketAction(market.buyFertilizer, Number(d.qty) || 3);
      return;
    case 'buy-water':
      handleMarketAction(market.buyWaterShare, Number(d.qty) || 1);
      return;
    case 'donate':
      handleMarketAction(market.donateGrain, 2);
      return;
    case 'download-journal':
      downloadJournal();
      return;
    default:
      return;
  }
}

async function onClick(ev) {
  const el = findTrigger(ev.target);
  if (!el || el.disabled) return;
  if (el.closest('[data-no-action]')) return;
  ev.preventDefault();
  try {
    await handleAction(el, ev);
  } catch (err) {
    console.error('[金稔纪] 操作出错：', err);
    toast('这一步卡住了。再点一次试试；若还不行，刷新页面会接着上回。', 'warn');
  }
}

function onKeyDown(ev) {
  if (ev.key === 'Escape' && app.modal) {
    if (app.modal.dismissible !== false) closeModal();
    return;
  }
  if (ev.key === 'Tab' && app.modal) {
    const panel = document.querySelector('#modal-root .modal-panel');
    if (!panel) return;
    const f = [...panel.querySelectorAll('button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')]
      .filter((el) => el.offsetParent !== null || el === document.activeElement);
    if (!f.length) { ev.preventDefault(); panel.focus(); return; }
    const first = f[0], last = f[f.length - 1];
    if (!panel.contains(document.activeElement)) { ev.preventDefault(); first.focus(); }
    else if (ev.shiftKey && document.activeElement === first) { ev.preventDefault(); last.focus(); }
    else if (!ev.shiftKey && document.activeElement === last) { ev.preventDefault(); first.focus(); }
  }
}

// ———————————————————————— 启动 ————————————————————————

let resizeTimer = null;
function onResize() {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    try { app.scene?.resize?.(); } catch { /* ignore */ }
    try { app.planet?.resize?.(); } catch { /* ignore */ }
  }, 120);
}

async function boot() {
  app.unlocked = loadMeta().unlocked;
  document.body.dataset.screen = 'title';
  $('#scene-pins').innerHTML = views.renderScenePins();
  renderTitleState();
  document.addEventListener('click', onClick, false);
  document.addEventListener('keydown', onKeyDown);
  window.addEventListener('resize', onResize, { passive: true });
  initPlanet();
  initSound();
  app.booted = true;
  // 预取首屏之外的东西？不——3D 农庄在进田时才加载，避免拖慢标题。
}

boot().catch((err) => {
  console.error('[金稔纪] 页面启动失败：', err);
  const el = document.querySelector('.title-copy');
  if (el) el.textContent = '页面没有顺利醒来。请刷新一次；若仍不行，可阅读同目录的 README 与 docs/world-bible.md。';
});
