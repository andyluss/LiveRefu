// 《晞壤 · 心潮》入口：屏幕状态机、事件代理、3D 舞台与存档。
import {
  GAME, TURN_BY_NUMBER, LOCATIONS, LOCATION_BY_ID, PEOPLE, PEOPLE_BY_ID,
  ENDING_LABELS, getTurnMeta,
} from './content/world.js';
import { ACTIONS, ACTION_BY_ID } from './content/actions.js';
import { buildEndingPage } from './content/endings.js';
import { getLetter } from './content/letters.js';
import { CODEX } from './content/codex.js';
import { DOSSIERS } from './content/dossiers.js';
import * as engine from './sim/engine.js';
import { createPlanetStage } from './three/planet.js';
import { createTownStage } from './three/town/index.js';
import { createSoundscape } from './audio/soundscape.js';
import { icon } from './ui/icons.js';
import * as V from './ui/views.js';

const SAVE_KEY = 'xirang-save-v1';
const THEME_KEY = 'xirang-theme';
const SOUND_KEY = 'xirang-sound';
const reduceMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

const ENDING_ATMOSPHERE = {
  'common-tide': 'dawn',
  'together-winter': 'doublemoon',
  'hard-shore': 'dusk',
  'salt-war': 'storm',
  'ochre-crash': 'wind',
  'silent-well': 'night',
  'warm-afterglow': 'golden',
};

const DISMISSIBLE = new Set(['codex', 'howto', 'menu', 'dossier', 'recipient', 'confirm-new', 'journal']);

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const els = {};
let state = null;
let savedState = null;
let screen = 'title';
let tab = 'tide';
let activeView = 'overview';
let trayLocation = null;
let modal = null;
let endingPage = null;
let mobileSheet = null;
let codexSection = null;
let soundOn = false;
let soundWanted = false;
let planetStage = null;
let townStage = null;
let sound = null;
let previousFocus = null;
let toastId = 0;
let saveFlashTimer = 0;
let whisperIndex = 0;
let whisperTimer = 0;
let townFallback = false;

// ─────────────────────────── 初始化 ───────────────────────────
function init() {
  [
    'planet-canvas', 'town-layer', 'town-canvas', 'pins-layer', 'screen-title', 'screen-game', 'screen-ending',
    'top-date', 'left-rail', 'right-panel', 'scene-bar', 'action-tray', 'action-dock', 'modal-root', 'toast-root',
    'fade-layer', 'whisper-text', 'btn-start', 'btn-start-label', 'btn-continue', 'btn-continue-label',
    'title-save-note', 'title-sound-btn', 'game-sound-btn', 'theme-btn', 'mobile-nav', 'mobile-sheet', 'save-indicator',
  ].forEach((id) => { els[toCamel(id)] = document.getElementById(id); });
  els.dock = els.actionDock;
  els.tray = els.actionTray;

  hydrateDataIcons(document);
  initThemeFromQuery();
  soundWanted = readPref(SOUND_KEY) === '1';

  try {
    planetStage = createPlanetStage(els.planetCanvas, { reducedMotion: reduceMotion });
  } catch (err) {
    console.warn('[xirang] planet stage failed:', err);
    planetStage = null;
    document.body.classList.add('no-planet-webgl');
  }
  if (planetStage?.ready) planetStage.ready.catch(() => {});
  if (planetStage && planetStage.isFallback) document.body.classList.add('planet-fallback');
  if (planetStage && !planetStage.isFallback) document.body.classList.add('planet-interactive');
  else els.planetCanvas.setAttribute('aria-label', '橙色行星晞壤的轨道视图：赭橙大陆、深青盐海、薄云与两颗小卫星');

  try { sound = createSoundscape(); } catch (err) { console.warn('[xirang] soundscape unavailable:', err); sound = null; }

  bindEvents();
  savedState = loadSave();
  goTitle({ initial: true });
  startWhisper();
  requestAnimationFrame(pinLoop);

  if (soundWanted && sound) {
    document.addEventListener('pointerdown', autoEnableSound, { capture: true, once: true });
  }

  // 暴露最小调试/验收面（只读优先，写入方法仅用于本地验收脚本）
  window.__xirang = {
    get state() { return state; },
    get screen() { return screen; },
    get modal() { return modal; },
    get activeView() { return activeView; },
    get tab() { return tab; },
    get soundOn() { return soundOn; },
    get endingPage() { return endingPage; },
    get townReady() { return !!townStage?.ok; },
    get planetReady() { return !!planetStage; },
    get planet() { return planetStage; },
    get town() { return townStage; },
    get tour() { return cityTour(); },
    getJournalMarkdown: () => buildJournalMarkdown(),
    startNewRun: () => beginNewRun(),
    chooseOption: (id) => chooseOption(id),
    settle: () => settleTurn(),
    engine,
  };
  console.info('%c晞壤 · 心潮%c  这里没有海啸，只有心潮。', 'color:#f2b16d;font-weight:bold', 'color:inherit');
}

function toCamel(s) { return s.replace(/-([a-z])/g, (_, c) => c.toUpperCase()); }

function readPref(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function writePref(key, val) {
  try { localStorage.setItem(key, val); } catch { /* private mode etc. */ }
}

function hydrateDataIcons(root) {
  $$('[data-icon]', root).forEach((el) => {
    if (el.dataset.iconHydrated === '1') return;
    el.innerHTML = icon(el.dataset.icon, { size: Number(el.dataset.iconSize || 18) });
    el.dataset.iconHydrated = '1';
  });
}

function initThemeFromQuery() {
  try {
    const q = new URLSearchParams(location.search).get('theme');
    if (q === 'light' || q === 'dark') { writePref(THEME_KEY, q); document.documentElement.setAttribute('data-theme', q); }
  } catch { /* ignore */ }
  const th = document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
  syncThemeUI(th);
  syncMetaTheme(th);
}

function applyTheme(next) {
  document.documentElement.setAttribute('data-theme', next);
  writePref(THEME_KEY, next);
  syncThemeUI(next);
  syncMetaTheme(next);
}

function syncThemeUI(th) {
  const cur = th || document.documentElement.getAttribute('data-theme') || 'dark';
  const btn = els.themeBtn;
  if (btn) {
    btn.innerHTML = icon(cur === 'light' ? 'sunMode' : 'moonMode', { size: 18 });
    btn.setAttribute('aria-label', cur === 'light' ? '切换到暮色' : '切换到晨光');
    btn.title = cur === 'light' ? '此刻是晨光 · 切到暮色' : '此刻是暮色 · 切到晨光';
  }
}
function syncMetaTheme(th) {
  const m = document.querySelector('meta[name="theme-color"]');
  if (m) m.setAttribute('content', th === 'light' ? '#f2e3ca' : '#110d0c');
}

// ─────────────────────────── 存档 ───────────────────────────
function loadSave() {
  try {
    const raw = readPref(SAVE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    const s = engine.hydrateRun(data?.state ?? data);
    return s ? { state: s, savedAt: data?.savedAt || null } : null;
  } catch { return null; }
}

function persist() {
  if (!state) return;
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({ version: 1, savedAt: Date.now(), state }));
    flashSaved();
  } catch { /* storage full / disabled */ }
}

function flashSaved() {
  if (!els.saveIndicator) return;
  els.saveIndicator.textContent = '已存';
  els.saveIndicator.classList.add('flash');
  clearTimeout(saveFlashTimer);
  saveFlashTimer = setTimeout(() => els.saveIndicator.classList.remove('flash'), 900);
}

// ─────────────────────────── 标题页 ───────────────────────────
function refreshTitleState() {
  const saved = savedState;
  const has = !!saved;
  if (els.btnContinue) els.btnContinue.hidden = !has;
  if (els.btnStartLabel) els.btnStartLabel.textContent = has ? '重新开一季' : '进入盐垭';
  if (els.btnContinueLabel && has) {
    if (saved.state.phase === 'ended') {
      const label = ENDING_LABELS[saved.state.endingId]?.name || '终章';
      els.btnContinueLabel.textContent = `回望上一季 · ${label}`;
    } else {
      const tm = getTurnMeta(saved.state.turn);
      const phaseText = saved.state.phase === 'event' ? '旬首' : saved.state.actionsLeft === 0 ? '待入夜' : '行旅中';
      els.btnContinueLabel.textContent = `继续上回 · 第 ${saved.state.turn} 旬 · ${tm.name}（${phaseText}）`;
    }
  }
  if (els.titleSaveNote) {
    if (has) {
      const s = saved.state;
      const tm = getTurnMeta(s.turn);
      const where = s.phase === 'ended' ? '这一季已经收卷，可回望结局。' : `上次听到：${tm.name} · ${tm.epithet}。`;
      els.titleSaveNote.innerHTML = `<span class="tiny-lamp"></span><span class="save-note-strong">本机有存档</span> ${V.esc(where)} <i>·</i> 自动存于此设备`;
    } else {
      els.titleSaveNote.innerHTML = `<span class="tiny-lamp"></span> 一季十二旬 <i>·</i> 约 20 分钟 <i>·</i> 七种结局 <i>·</i> 自动存于本机`;
    }
  }
  els.btnContinue?.setAttribute('aria-label', has ? '继续上回的进度' : '继续上回');
}

function startWhisper() {
  if (whisperTimer) clearInterval(whisperTimer);
  whisperTimer = setInterval(() => {
    if (screen !== 'title') return;
    whisperIndex += 1;
    const el = els.whisperText;
    if (!el) return;
    el.classList.remove('is-swap');
    // 强制重排以重启动画
    void el.offsetWidth;
    el.textContent = V.whisperAt(whisperIndex);
    el.classList.add('is-swap');
  }, 7200);
}

// ─────────────────────────── 屏幕切换 ───────────────────────────
function setBodyScreen(next) {
  screen = next;
  document.body.dataset.screen = next;
  els.screenTitle.hidden = next !== 'title';
  els.screenGame.hidden = next !== 'game';
  els.screenEnding.hidden = next !== 'ending';
  els.townLayer.setAttribute('aria-hidden', next === 'title' ? 'true' : 'false');
}

function goTitle({ initial = false } = {}) {
  modal = null;
  mobileSheet = null;
  trayLocation = null;
  activeView = 'overview';
  savedState = loadSave();
  setBodyScreen('title');
  renderModal();
  if (planetStage) planetStage.setActive(true);
  if (townStage) townStage.setActive(false);
  refreshTitleState();
  syncSoundUI();
  syncMood();
  document.title = '晞壤 · 心潮 — 余温星系 · 第二行星';
  if (!initial) window.scrollTo(0, 0);
  if (soundOn) playSfx('close');
}

function ensureTown() {
  if (townStage) return townStage;
  if (townFallback) return null;
  try {
    townStage = createTownStage(els.townCanvas, { reducedMotion: reduceMotion });
    if (!townStage.ok) {
      townFallback = true;
      els.townLayer.classList.add('town-fallback');
      return null;
    }
    townStage.setActive(true);
    townStage.setView('overview', true);
    townStage.setTurn(1, true);
    return townStage;
  } catch (err) {
    console.warn('[xirang] town stage failed:', err);
    townFallback = true;
    els.townLayer.classList.add('town-fallback');
    townStage = null;
    return null;
  }
}

function enterGame({ fresh = false } = {}) {
  setBodyScreen('game');
  if (planetStage) planetStage.setActive(false);
  const town = ensureTown();
  if (town) {
    town.setActive(true);
    town.setTurn(state.turn, true);
    town.setView('overview', true);
    if (fresh && !reduceMotion) town.intro();
  }
  activeView = 'overview';
  trayLocation = null;
  tab = 'tide';
  mobileSheet = null;
  renderGame();
  syncMood();
  document.title = `第 ${state.turn} 旬 · ${getTurnMeta(state.turn).name} — 晞壤 · 心潮`;
  window.scrollTo(0, 0);
}

function enterEnding() {
  modal = null;
  mobileSheet = null;
  trayLocation = null;
  activeView = 'overview';
  endingPage = buildEndingPage(state);
  setBodyScreen('ending');
  if (planetStage) planetStage.setActive(false);
  const town = ensureTown();
  if (town) {
    town.setActive(true);
    town.setView('overview', true);
    town.setAtmosphere?.(ENDING_ATMOSPHERE[state.endingId] || 'dawn', true);
  }
  const d = engine.getDerived(state);
  els.screenEnding.innerHTML = V.renderEndingPage(state, d, endingPage);
  hydrateDataIcons(els.screenEnding);
  els.screenEnding.scrollTop = 0;
  syncSoundUI();
  syncThemeUI();
  syncMood();
  document.title = `季末评语 · ${endingPage.name} — 晞壤 · 心潮`;
  playSfx('ending');
  if (endingPage && els.screenEnding) {
    const h = els.screenEnding.querySelector('.ending-title');
    if (h) { h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); }
  }
}

// ─────────────────────────── 标题按钮动作 ───────────────────────────
async function beginNewRun() {
  modal = null;
  mobileSheet = null;
  trayLocation = null;
  endingPage = null;
  state = engine.createRun();
  savedState = null;
  persist();
  enterGame({ fresh: true });
  modal = { type: 'prologue' };
  renderModal();
  syncMood();
  if (soundOn) playSfx('open');
}

function continueSaved() {
  const saved = loadSave();
  if (!saved) { showToast('没有找到上回的存档，开始新的一季吧。'); refreshTitleState(); return; }
  savedState = saved;
  state = saved.state;
  endingPage = null;
  modal = null;
  if (state.phase === 'ended') {
    enterEnding();
    return;
  }
  enterGame({ fresh: false });
  if (state.phase === 'event') {
    const ev = engine.getCurrentEvent(state);
    modal = ev ? { type: 'event', event: ev } : null;
    renderModal();
    syncMood();
  } else {
    const tm = getTurnMeta(state.turn);
    showToast(`接着上一回。${tm.name} · 还可亲赴 ${state.actionsLeft} 处。`, 'info');
  }
}

// ─────────────────────────── 游戏界面渲染 ───────────────────────────
function renderAllGame() {
  if (!state || screen !== 'game') return;
  const d = engine.getDerived(state);
  const tm = getTurnMeta(state.turn);
  if (els.topDate) els.topDate.innerHTML = `${V.esc(tm.name)} <span>第 ${state.turn} 旬 / 12</span>`;
  if (els.leftRail) els.leftRail.innerHTML = V.renderLeftRail(state, d);
  if (els.rightPanel) els.rightPanel.innerHTML = V.renderRightPanel(state, d, tab);
  renderView(d);
  syncSoundUI();
  syncThemeUI();
}

function renderView(dOpt) {
  if (!state || screen !== 'game') return;
  const d = dOpt || engine.getDerived(state);
  if (els.sceneBar) els.sceneBar.innerHTML = V.renderSceneBar(state, d, activeView);
  if (els.dock) els.dock.innerHTML = V.renderDock(state, d, activeView, trayLocation);
  if (els.tray) {
    const showTray = !!trayLocation && !modal && state.phase === 'action';
    els.tray.hidden = !showTray;
    els.tray.innerHTML = showTray ? V.renderTray(state, d, trayLocation) : '';
  }
  if (els.pinsLayer) els.pinsLayer.innerHTML = V.renderPins(state, activeView);
  renderMobile(d);
  if (modal) renderModal(); // pins hidden via CSS; modal stays on top
}

function renderGame() {
  renderAllGame();
  renderModal();
}

function renderMobile(d) {
  if (!els.mobileNav || !els.mobileSheet) return;
  els.mobileNav.innerHTML = V.renderMobileNav(state, d, mobileSheet);
  els.mobileSheet.hidden = !mobileSheet;
  els.mobileSheet.innerHTML = mobileSheet ? V.renderMobileSheet(state, d, mobileSheet) : '';
}

// ─────────────────────────── 弹层渲染 ───────────────────────────
function currentModalMarkup() {
  if (!modal) return '';
  const d = state ? engine.getDerived(state) : null;
  switch (modal.type) {
    case 'prologue':
      return { html: V.renderPrologueModal(), dismissible: false };
    case 'event':
      return { html: V.renderEventModal(modal.event || engine.getCurrentEvent(state), state), dismissible: false };
    case 'outcome':
      return { html: V.renderOutcomeModal({ ...modal, state }), dismissible: false };
    case 'receipt':
      return { html: V.renderReceiptModal({ ...modal, state }), dismissible: false };
    case 'night':
      return { html: V.renderNightModal({ report: modal.report, state, derived: d }), dismissible: false };
    case 'recipient':
      return { html: V.renderRecipientModal(state, d), dismissible: true };
    case 'dossier':
      return { html: V.renderDossierModal(modal.npcId, state, d, { canWrite: canWriteNow() }), dismissible: true };
    case 'codex': {
      if (!modal.sectionId) modal.sectionId = codexSection || CODEX?.sections?.[0]?.id || 'planet';
      codexSection = modal.sectionId;
      return { html: V.renderCodexModal(modal.sectionId), dismissible: true, codex: true };
    }
    case 'howto':
      return { html: V.renderHowtoModal(), dismissible: true };
    case 'menu':
      return { html: V.renderMenuModal(state, d), dismissible: true };
    case 'confirm-new':
      return { html: V.renderConfirmNewModal(), dismissible: true };
    case 'journal':
      return { html: V.renderJournalModal(state), dismissible: true };
    default:
      return { html: '', dismissible: false };
  }
}

function renderModal() {
  const root = els.modalRoot;
  if (!root) return;
  if (!modal) {
    if (document.body.classList.contains('modal-open')) {
      const active = document.activeElement;
      root.innerHTML = '';
      document.body.classList.remove('modal-open');
      root.dataset.type = '';
      if (previousFocus && previousFocus.isConnected && previousFocus !== document.body) {
        try { previousFocus.focus({ preventScroll: true }); } catch { /* ignore */ }
      }
      previousFocus = null;
      return;
    }
    root.innerHTML = '';
    root.dataset.type = '';
    return;
  }
  const wasOpen = document.body.classList.contains('modal-open');
  if (!wasOpen) previousFocus = document.activeElement;
  const { html, dismissible, codex } = currentModalMarkup();
  root.innerHTML = `<div class="modal-backdrop${codex ? ' codex-backdrop' : ''}" data-modal-backdrop data-modal="${V.esc(modal.type)}">
    ${codex ? '' : `<div class="modal-frame">${html}</div>`}${codex ? html : ''}
  </div>`;
  root.dataset.type = modal.type;
  root.dataset.dismissible = dismissible ? '1' : '0';
  document.body.classList.add('modal-open');
  const dialog = root.querySelector('.modal-card, .codex-shell');
  if (dialog) {
    if (dialog.classList.contains('confirm-card')) dialog.setAttribute('role', 'alertdialog');
    else if (dialog.classList.contains('modal-card')) dialog.setAttribute('role', 'dialog');
    else dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    if (root.querySelector('#modal-title') && !dialog.hasAttribute('aria-labelledby')) dialog.setAttribute('aria-labelledby', 'modal-title');
  }
  const type = modal.type;
  requestAnimationFrame(() => {
    if (!modal || modal.type !== type) return;
    const focusTarget = root.querySelector('[data-autofocus]') || root.querySelector('[data-action="close-modal"]') || root.querySelector('.modal-card button, .codex-main button');
    try { focusTarget?.focus({ preventScroll: true }); } catch { /* ignore */ }
  });
}

function closeModal() {
  if (!modal) return;
  if (!DISMISSIBLE.has(modal.type)) return;
  modal = null;
  renderModal();
  syncMood();
  if (screen === 'game' && state) {
    renderAllGame();
  }
  if (soundOn) playSfx('close');
}

function openModal(m) {
  modal = m;
  renderModal();
  syncMood();
  if (soundOn) playSfx('open');
}

// ─────────────────────────── 游戏动作 ───────────────────────────
function canWriteNow() {
  return !!state && state.phase === 'action' && state.actionsLeft > 0 && !(state.usedActions || []).includes('home');
}

function selectLocation(locId) {
  if (!state || screen !== 'game' || !LOCATION_BY_ID[locId]) return;
  if (state.phase === 'event' && modal) return;
  activeView = locId;
  trayLocation = state.phase === 'action' ? locId : null;
  mobileSheet = null;
  if (townStage?.ok) townStage.setView(locId);
  closeModalQuiet();
  renderView();
  if (soundOn) playSfx('click');
}

function closeModalQuiet() {
  if (modal && DISMISSIBLE.has(modal.type)) { modal = null; renderModal(); syncMood(); }
}

function goOverview() {
  activeView = 'overview';
  trayLocation = null;
  if (townStage?.ok) townStage.setView('overview');
  renderView();
  if (soundOn) playSfx('click');
}

function closeTray() {
  trayLocation = null;
  renderView();
  if (soundOn) playSfx('close');
}

function chooseOption(optionId) {
  if (!state || state.phase !== 'event' || !modal || modal.type !== 'event') return;
  let res;
  try {
    res = engine.chooseEventOption(state, optionId);
  } catch (err) {
    console.error(err);
    showToast('这句话没有落下去。请再试一次。', 'warn');
    return;
  }
  state = res.state;
  savedState = { state, savedAt: Date.now() };
  persist();
  modal = { type: 'outcome', event: res.event, option: res.option, outcome: res.outcome, changes: res.changes };
  renderModal();
  syncMood();
  if (soundOn) playSfx('choice');
}

function closeOutcome() {
  if (!modal || modal.type !== 'outcome') return;
  modal = null;
  renderModal();
  if (state.phase === 'action') {
    renderAllGame();
    if (soundOn) playSfx('close');
    if (state.actionsLeft === 2) showToast(`现在，点一盏心灯。本旬还可亲赴 ${state.actionsLeft} 处。`, 'info', 3200);
  }
  syncMood();
}

function doActionById(actionId) {
  if (!state || state.phase !== 'action') return;
  const action = ACTION_BY_ID[actionId];
  if (!action) return;
  if (state.actionsLeft <= 0) { showToast('这一旬的两盏心灯已经点完了。收拢心灯，入夜吧。', 'info'); return; }
  if ((state.usedActions || []).includes(actionId)) { showToast('这处本旬已经去过了。一旬一处，只点一次。', 'info'); return; }
  if (action.targeted) {
    openModal({ type: 'recipient' });
    return;
  }
  performAction(actionId);
}

function performAction(actionId, options = {}) {
  let res;
  try {
    res = engine.useAction(state, actionId, options);
  } catch (err) {
    console.error(err);
    showToast('这一步没能落下去，请再试一次。', 'warn');
    return;
  }
  state = res.state;
  savedState = { state, savedAt: Date.now() };
  persist();
  trayLocation = null;
  modal = {
    type: 'receipt',
    action: res.action,
    receipt: res.receipt,
    changes: res.changes,
    letter: actionId === 'home' && options.target ? getLetter(options.target, state) : null,
  };
  renderGame();
  syncMood();
  if (soundOn) playSfx('choice');
}

function pickRecipient(npcId) {
  if (!PEOPLE_BY_ID[npcId] || !canWriteNow()) return;
  performAction('home', { target: npcId });
}

function closeReceipt() {
  if (!modal || modal.type !== 'receipt') return;
  modal = null;
  renderModal();
  renderAllGame();
  syncMood();
  if (soundOn) playSfx('close');
  if (state.actionsLeft === 0) showToast('两盏心灯都点完了。现在可以收拢心灯，入夜。', 'info', 3400);
  else showToast(`还可亲赴 ${state.actionsLeft} 处。`, 'info', 2400);
}

function settleTurn() {
  if (!state || state.phase !== 'action') return;
  let res;
  try {
    res = engine.settleTurn(state);
  } catch (err) {
    console.error(err);
    showToast('心灯还没收拢。先做完这一旬的两件事，再入夜。', 'info');
    return;
  }
  state = res.state;
  savedState = { state, savedAt: Date.now() };
  persist();
  modal = { type: 'night', report: res.report };
  trayLocation = null;
  renderModal();
  syncMood();
  if (soundOn) playSfx('turn');
}

function nextTurn() {
  if (!modal || modal.type !== 'night') return;
  modal = null;
  if (state.phase === 'ended') {
    renderModal();
    enterEnding();
    return;
  }
  const town = ensureTown();
  activeView = 'overview';
  trayLocation = null;
  if (town) {
    town.setTurn(state.turn, false);
    town.setView('overview');
  }
  modal = { type: 'event', event: engine.getCurrentEvent(state) };
  renderGame();
  syncMood();
  if (soundOn) playSfx('chime');
}

function openDossier(npcId) {
  if (!PEOPLE_BY_ID[npcId]) return;
  openModal({ type: 'dossier', npcId });
}

function openCodex(from = 'game') {
  const section = codexSection || CODEX?.sections?.[0]?.id || 'planet';
  openModal({ type: 'codex', sectionId: section, from });
}

function openJournal() { openModal({ type: 'journal' }); }
function openHowto() { openModal({ type: 'howto' }); }
function openMenu() { openModal({ type: 'menu' }); }

function toTitle() {
  if (state) persist();
  modal = null;
  mobileSheet = null;
  trayLocation = null;
  activeView = 'overview';
  goTitle();
}

function requestNewRun(from) {
  openModal({ type: 'confirm-new', from });
}

function confirmNewRun() {
  modal = null;
  renderModal();
  beginNewRun();
}

// ─────────────────────────── 点击代理 ───────────────────────────
function bindEvents() {
  document.addEventListener('click', onClick);
  document.addEventListener('keydown', onKeyDown);
  window.addEventListener('resize', () => {
    if (window.innerWidth > 1120 && mobileSheet) { mobileSheet = null; if (state && screen === 'game') renderMobile(engine.getDerived(state)); }
  });
}

function onClick(e) {
  const el = e.target.closest?.('[data-action]');
  if (!el) {
    // 点击遮罩关闭可关闭弹层
    if (e.target?.matches?.('[data-modal-backdrop]') && modal && DISMISSIBLE.has(modal.type)) {
      closeModal();
    }
    return;
  }
  if (el.disabled) return;
  const action = el.dataset.action;
  switch (action) {
    case 'start-new':
      if (loadSave()) requestNewRun('title'); else beginNewRun();
      break;
    case 'continue-save': continueSaved(); break;
    case 'open-codex': openCodex(el.dataset.from || 'game'); break;
    case 'codex-nav': {
      if (!modal || modal.type !== 'codex') break;
      const nextSection = el.dataset.section;
      if (!nextSection || nextSection === modal.sectionId) { if (soundOn) playSfx('click'); break; }
      modal.sectionId = nextSection;
      codexSection = modal.sectionId;
      const root = els.modalRoot;
      const shell = root.querySelector('.codex-shell');
      const nav = shell?.querySelector('.codex-nav');
      const oldMain = shell?.querySelector('#codex-main');
      if (shell && nav && oldMain) {
        // 原地切章：不重建 .codex-backdrop / .codex-shell，不重播入场动画，因此不会「闪一下」。
        nav.querySelectorAll('.codex-nav-item').forEach((btn) => {
          const on = btn.dataset.section === nextSection;
          btn.classList.toggle('active', on);
          btn.setAttribute('aria-current', on ? 'page' : 'false');
          const mark = btn.querySelector('.cx-nav-mark');
          if (on && !mark) btn.insertAdjacentHTML('beforeend', `<span class="cx-nav-mark">${icon('chevronRight', { size: 13 })}</span>`);
          if (!on && mark) mark.remove();
        });
        oldMain.outerHTML = V.renderCodexArticle(nextSection);
        const newMain = shell.querySelector('#codex-main');
        if (newMain) newMain.scrollTop = 0;
        // 若点的是正文底部的上一章/下一章，原按钮已被替换；把焦点交给当前章节按钮，键盘/读屏不丢位。
        const activeBtn = nav.querySelector('.codex-nav-item.active');
        try { activeBtn?.focus({ preventScroll: false }); } catch { /* ignore */ }
      } else {
        renderModal();
        const main = $('#codex-main');
        if (main) main.scrollTop = 0;
      }
      if (soundOn) playSfx('click');
      break;
    }
    case 'open-howto': openHowto(); break;
    case 'open-menu': openMenu(); break;
    case 'open-journal': openJournal(); break;
    case 'close-modal': closeModal(); break;
    case 'close-prologue': {
      const ev = state && state.phase === 'event' ? engine.getCurrentEvent(state) : null;
      modal = ev ? { type: 'event', event: ev } : null;
      renderModal();
      renderAllGame();
      syncMood();
      if (soundOn) playSfx('open');
      break;
    }
    case 'close-outcome': closeOutcome(); break;
    case 'close-receipt': closeReceipt(); break;
    case 'next-turn': nextTurn(); break;
    case 'choose-option': chooseOption(el.dataset.option); break;
    case 'settle': settleTurn(); break;
    case 'select-tab': {
      tab = el.dataset.tab || 'tide';
      if (state) { els.rightPanel.innerHTML = V.renderRightPanel(state, engine.getDerived(state), tab); const body = $('#panel-body'); if (body) body.scrollTop = 0; }
      if (soundOn) playSfx('click');
      break;
    }
    case 'go-location': selectLocation(el.dataset.location); break;
    case 'go-overview': goOverview(); break;
    case 'close-tray': closeTray(); break;
    case 'do-action': doActionById(el.dataset.actionId); break;
    case 'pick-recipient': pickRecipient(el.dataset.npc); break;
    case 'open-dossier': openDossier(el.dataset.npc); break;
    case 'dossier-go-place': {
      const loc = el.dataset.location;
      modal = null; renderModal(); syncMood();
      if (screen === 'game') { selectLocation(loc); if (state.phase === 'action') showToast(`镜头带你到了${LOCATION_BY_ID[loc]?.name || '那里'}。`, 'info', 2400); }
      break;
    }
    case 'write-to-npc': {
      const npc = el.dataset.npc;
      if (!canWriteNow()) { showToast('心灯已经用完，或本旬已写过信了。', 'info'); break; }
      modal = null; renderModal(); syncMood();
      pickRecipient(npc);
      break;
    }
    case 'mobile-tab': {
      const next = el.dataset.tab;
      if (modal) break;
      mobileSheet = mobileSheet === next ? null : next;
      if (state) renderMobile(engine.getDerived(state));
      if (soundOn) playSfx('click');
      break;
    }
    case 'close-mobile-sheet': mobileSheet = null; if (state) renderMobile(engine.getDerived(state)); break;
    case 'mobile-location': {
      const loc = el.dataset.location;
      mobileSheet = null;
      selectLocation(loc);
      break;
    }
    case 'toggle-sound': toggleSound(); break;
    case 'cycle-theme': {
      const cur = document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
      applyTheme(cur === 'light' ? 'dark' : 'light');
      if (soundOn) playSfx('click');
      break;
    }
    case 'to-title': toTitle(); break;
    case 'ending-new': requestNewRun('ending'); break;
    case 'confirm-new': confirmNewRun(); break;
    case 'download-journal': downloadJournal(); break;
    case 'dossier-close': closeModal(); break;
    default: break;
  }
}

function onKeyDown(e) {
  if (e.key === 'Escape') {
    if (modal && DISMISSIBLE.has(modal.type)) { e.preventDefault(); closeModal(); return; }
    if (!modal && mobileSheet) { mobileSheet = null; if (state) renderMobile(engine.getDerived(state)); return; }
    if (!modal && trayLocation) { closeTray(); return; }
  }
  if (e.key === 'Tab' && modal) {
    const root = els.modalRoot;
    const focusables = $$('button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])', root).filter((x) => x.offsetParent !== null);
    if (!focusables.length) return;
    const first = focusables[0], last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
}

// ─────────────────────────── 声音 ───────────────────────────
function syncSoundUI() {
  $$('[data-action="toggle-sound"]').forEach((btn) => {
    btn.innerHTML = icon(soundOn ? 'soundOn' : 'soundOff', { size: 18 });
    btn.setAttribute('aria-label', soundOn ? '关闭声音' : '打开声音');
    btn.setAttribute('aria-pressed', soundOn ? 'true' : 'false');
    btn.title = soundOn ? '声音：开 · 点击静音' : '声音：关 · 点击开启';
    btn.classList.toggle('is-on', soundOn);
  });
}

async function autoEnableSound(e) {
  if (e.target?.closest?.('[data-action="toggle-sound"]')) return;
  if (!sound) return;
  try {
    const ok = await sound.enable();
    if (ok) { soundOn = true; syncSoundUI(); syncMood(); }
  } catch { /* ignore */ }
}

async function toggleSound() {
  if (!sound) { showToast('这台设备暂时听不见风。', 'info'); return; }
  if (soundOn) {
    try { await sound.disable(); } catch { /* ignore */ }
    soundOn = false;
    writePref(SOUND_KEY, '0');
    syncSoundUI();
    syncMood();
  } else {
    let ok = false;
    try { ok = await sound.enable(); } catch { ok = false; }
    soundOn = !!ok;
    writePref(SOUND_KEY, soundOn ? '1' : '0');
    syncSoundUI();
    syncMood();
    if (soundOn) { playSfx('chime'); showToast('风、铃声和低鸣，来了。', 'info', 2200); }
    else showToast('这台设备暂时听不见风。', 'info');
  }
}

function syncMood() {
  if (!sound) return;
  let mood = 'title';
  if (screen === 'ending') mood = 'ending';
  else if (screen === 'game') mood = (modal || mobileSheet === 'notes' && false) ? 'event' : 'town';
  if (screen === 'game' && modal && ['receipt', 'outcome'].includes(modal.type)) mood = 'event';
  try { sound.setMood(mood); } catch { /* ignore */ }
}

function playSfx(name) {
  if (!soundOn || !sound) return;
  try { sound.sfx(name); } catch { /* ignore */ }
}

// ─────────────────────────── 提示 / 导出 ───────────────────────────
function showToast(message, tone = 'info', ms = 2800) {
  const root = els.toastRoot;
  if (!root) return;
  const id = ++toastId;
  const el = document.createElement('div');
  el.className = `toast toast-${tone}`;
  el.dataset.toast = String(id);
  el.innerHTML = `${icon(tone === 'warn' ? 'eye' : 'lamp', { size: 15 })}<span>${V.esc(message)}</span>`;
  root.appendChild(el);
  requestAnimationFrame(() => el.classList.add('is-in'));
  setTimeout(() => {
    el.classList.remove('is-in');
    setTimeout(() => el.remove(), 360);
  }, ms);
}

function changesToLines(changes) {
  const out = [];
  for (const [k, v] of Object.entries(changes?.stats || {})) if (v) out.push(`${engine.STAT_META?.[k]?.label || k} ${V.signed(v)}`);
  for (const [k, v] of Object.entries(changes?.macro || {})) if (v) out.push(`${k === 'prices' ? '灯价' : k === 'jobs' ? '有工率' : '灯债压力'} ${V.signed(v)}`);
  for (const [k, v] of Object.entries(changes?.factions || {})) if (v) out.push(`${FACTION_NAME(k)} ${V.signed(v)}`);
  for (const [k, v] of Object.entries(changes?.bonds || {})) if (v) out.push(`${PEOPLE_BY_ID[k]?.name || k}的羁绊 ${V.signed(v)}`);
  return out.join('，');
}
function FACTION_NAME(id) {
  return { council: '泉议', workers: '晒场工盟', merchants: '回岸商团', wardens: '北哨', healers: '聆心院' }[id] || id;
}

function buildJournalMarkdown() {
  if (!state) return '';
  const page = endingPage || (state.endingId ? buildEndingPage(state) : null);
  const lines = [];
  lines.push(`# 《晞壤 · 心潮》盐垭季志`);
  lines.push('');
  lines.push(`> ${GAME.edition} · 盐垭 · 听汐使手记`);
  lines.push(`> 这里没有海啸，只有心潮。`);
  lines.push('');
  if (page) {
    lines.push(`## 季末评语 · ${page.name}（${page.en}）`);
    lines.push('');
    lines.push(`**${page.kicker}**`);
    lines.push('');
    lines.push(`*${page.lede}*`);
    lines.push('');
    lines.push(...page.body);
    lines.push('');
    lines.push(`> ${page.closing}`);
    lines.push('');
    lines.push(`**《盐垭旬报》季末头版：** ${page.headline}`);
    lines.push('');
    lines.push('### 三件难事的评语');
    for (const v of page.verdicts || []) lines.push(`- **${v.label}｜${v.title}**：${v.text}`);
    lines.push('');
    lines.push('### 这一季的盐垭');
    lines.push('| 指标 | 数值 | 状态 |');
    lines.push('| --- | --- | --- |');
    const names = { water: '水位', food: '食足', livelihood: '民生', trust: '心汐', burnout: '心疲', border: '界险', standing: '声望', prices: '灯价', jobs: '有工率', debt: '灯债压力' };
    const d = engine.getDerived(state);
    for (const k of ['water', 'food', 'livelihood', 'trust', 'burnout', 'border', 'standing']) lines.push(`| ${names[k]} | ${state.stats[k]} | ${d.statuses[k].text} |`);
    for (const k of ['prices', 'jobs', 'debt']) lines.push(`| ${names[k]} | ${state.macro[k]} | ${d.statuses[k].text} |`);
    lines.push('');
    lines.push('### 后来，他们……');
    for (const e of page.epilogues || []) lines.push(`- **${e.name}**：${e.text}`);
    lines.push('');
  }
  lines.push('## 听汐使手记');
  lines.push('');
  const byTurn = new Map();
  for (const e of state.journal || []) {
    if (!byTurn.has(e.turn)) byTurn.set(e.turn, []);
    byTurn.get(e.turn).push(e);
  }
  for (const [turn, entries] of [...byTurn.entries()].sort((a, b) => a[0] - b[0])) {
    const tm = getTurnMeta(turn);
    lines.push(`### 第 ${turn} 旬 · ${tm.name}（${tm.epithet}）`);
    lines.push('');
    for (const e of entries) {
      if (e.kind === 'night') {
        lines.push(`**夜账**：${e.text}`);
        if (Array.isArray(e.entries)) lines.push(e.entries.map((x) => `${x.label} ${V.signed(x.delta)}`).join(' · '));
      } else {
        lines.push(`- **${e.title}**${e.choice ? `｜${e.choice}` : ''}`);
        lines.push(`  ${String(e.text || '').replace(/\n+/g, ' ')}`);
        const ch = changesToLines(e.changes);
        if (ch) lines.push(`  *余波：${ch}*`);
      }
      lines.push('');
    }
  }
  lines.push('## 听见的线索');
  lines.push('');
  for (const c of state.clues || []) lines.push(`- ${c.text}`);
  lines.push('');
  lines.push('---');
  lines.push('*《晞壤 · 心潮》 · 余温星系 · 第二行星 · 盐垭*');
  lines.push('');
  return lines.join('\n');
}

function downloadJournal() {
  if (!state) return;
  const md = buildJournalMarkdown();
  const page = endingPage || (state.endingId ? buildEndingPage(state) : null);
  const name = page ? `盐垭季志_${page.name}.md` : `盐垭季志_第${state.turn}旬.md`;
  try {
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name; a.style.display = 'none';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    showToast(`已抄下：${name}`, 'info', 2800);
    if (soundOn) playSfx('chime');
  } catch (err) {
    console.error(err);
    showToast('下载没能完成。可以打开手记，手动复制。', 'warn');
  }
}

// ─────────────────────────── 地标 Pin 投影 ───────────────────────────
function pinLoop() {
  requestAnimationFrame(pinLoop);
  const layer = els.pinsLayer;
  if (!layer) return;
  const show = screen === 'game' && !modal && !!townStage?.ok;
  if (layer.dataset.show !== String(show)) layer.dataset.show = String(show);
  if (!show) return;
  const locPins = layer.querySelectorAll('[data-pin-loc]');
  locPins.forEach((pin) => {
    const id = pin.dataset.pinLoc;
    const p = townStage.getAnchorScreen('locations', id);
    placePin(pin, p);
  });
  layer.querySelectorAll('[data-pin-npc]').forEach((pin) => {
    const p = townStage.getAnchorScreen('people', pin.dataset.pinNpc);
    placePin(pin, p);
  });
}

function placePin(el, p) {
  const padX = 32, padTop = 86, padBottom = 108;
  if (!p || !p.visible || p.x < padX || p.x > window.innerWidth - padX || p.y < padTop || p.y > window.innerHeight - padBottom) {
    el.classList.remove('is-visible');
    return;
  }
  el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) translate(-50%, -100%)`;
  el.classList.add('is-visible');
}

// 调试用的城市导览数据（验收脚本用）
function cityTour() {
  return {
    views: ['overview', ...LOCATIONS.map((l) => l.id)],
    locations: LOCATIONS.map((l) => ({ id: l.id, name: l.name, action: ACTION_BY_ID[l.actionId]?.name })),
    people: PEOPLE.map((p) => ({ id: p.id, name: p.name, place: p.place })),
  };
}

// 启动
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
else init();
