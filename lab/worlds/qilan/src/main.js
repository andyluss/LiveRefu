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
import { settingsHTML, titleSceneHTML, sceneFocusHTML } from './ui/sceneViews.js';
import { icon, mountIcons } from './ui/icons.js';
import {
  GAME, LOCATIONS, LOCATION_BY_ID, LOOSE_PAGES, LOOSE_PAGE_BY_ID, APPRENTICES, VOLUMES,
  ENDING_IDS, PHASE_SECONDS, SEASON_PHASES, DAY_PARTS,
  TRACK_BY_ID, MODE_BY_ID, ACCESS_BY_ID, BUDGET_BY_ID, ROBOT_BY_ID, ROBOT_POLICY_BY_ID,
  EDITION_BY_ID, METHOD_BY_ID, phaseInfo,
} from './content/index.js';
import { readyForFinale } from './sim/selectors.js';
import { ENDINGS } from './content/endings.js';
import { phenoForPhase } from './content/phenology.js';
import {
  SHORE_BY_ID, SHORE_NOTE_BY_ID, isLowTide, shorePart, shoreAvailable, shoreItemsAt,
  maxObserveStage, noteIdFor, shoreRewardFor, shoreLogOf,
} from './content/shore.js';
import { shoreScreenHTML } from './ui/shore.js';
import { withPageScrollEntry, normalizePageScrolls } from './content/pageScroll.js';
import { withCollationArchive, normalizeCollations } from './content/collation.js';
import { withTidePoolArchive, normalizeTidePools } from './content/tidePool.js';
import {
  buildTideReport, withTideReport, withChronicleEntry, findChronicle, getPrevChronicle,
  buildOldEchoes, returnNoteChoices, RETURN_NOTE_BY_ID, findReturnNote, chronicalOf,
} from './sim/chronicle.js';

const SAVE_KEY = GAME.saveKey;
const META_KEY = GAME.metaKey;
const SOUND_KEY = GAME.soundKey;
const LIGHT_KEY = 'qilan-light-tide-v1';
const reduceMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const app = {
  screen: 'title',
  state: null,
  meta: { version: 1, endings: [], runCount: 0, introSeen: false, chronicle: [], shore: { notes: [] }, returnNotes: [], pageScrolls: [], collations: [], tidePools: [], settings: { uiButtons: false } },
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
  scenePick: null,
  sceneArmed: null,
  forceUiButtons: false,
  lastEventLetterKey: '',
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
  lightTide: false,
  shoreOpen: false,
  shoreActive: null,
  shoreReturn: null,
  oldLetterShownFor: null,
  nightWatch: false,
  nightWatchReturn: null,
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

function defaultMeta() { return { version: 1, endings: [], runCount: 0, introSeen: false, chronicle: [], shore: { notes: [] }, returnNotes: [], pageScrolls: [], collations: [], tidePools: [], settings: { uiButtons: false } }; }
function loadMeta() {
  const m = readJSON(META_KEY);
  const base = defaultMeta();
  if (!m || typeof m !== 'object') return base;
  base.endings = Array.isArray(m.endings) ? [...new Set(m.endings.filter((id) => ENDING_IDS.includes(id)))] : [];
  base.runCount = Number.isFinite(m.runCount) ? Math.max(0, Math.floor(m.runCount)) : 0;
  base.introSeen = !!m.introSeen;
  // v1.1：跨季年轮 / 潮间带手记 / 归返簿；旧 meta 自动补空，不丢已有数据。
  base.chronicle = Array.isArray(m.chronicle) ? m.chronicle.filter((e) => e && typeof e === 'object' && e.start !== undefined).slice(-60) : [];
  base.shore = { notes: Array.isArray(m.shore?.notes) ? [...new Set(m.shore.notes.filter((id) => SHORE_NOTE_BY_ID[id]))] : [] };
  base.returnNotes = Array.isArray(m.returnNotes) ? m.returnNotes.filter((n) => n && typeof n.text === 'string').slice(-60) : [];
  base.pageScrolls = normalizePageScrolls(m.pageScrolls);
  base.collations = normalizeCollations(m.collations);
  base.tidePools = normalizeTidePools(m.tidePools);
  base.settings = { uiButtons: !!m.settings?.uiButtons };
  return base;
}
function readLightPref() { try { return localStorage.getItem(LIGHT_KEY) === '1'; } catch { return false; } }
function saveLightPref() { try { localStorage.setItem(LIGHT_KEY, app.lightTide ? '1' : '0'); } catch { /* ignore */ } }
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

// ── v1.1 新自然主义：轻潮 / 潮报 / 年轮与回声 / 归返笺 / 潮间带 ─────────────

function lightSummaryFor(s) {
  const warns = S.stateWarnings(s);
  if (warns.some((w) => w.tone === 'danger')) return { text: '灯下有些事，点开看一眼。', tone: 'warn' };
  const parts = [];
  if (s.cash < 0) parts.push('账上见了底'); else if (s.cash < 30) parts.push('灯油钱有点紧'); else parts.push('灯油还够');
  if (s.trust >= 64) parts.push('人心向暖'); else if (s.trust >= 50) parts.push('人心安稳'); else parts.push('人心有些散');
  if (s.boundary >= 60) parts.push('界线还清楚'); else if (s.boundary >= 48) parts.push('界线在变薄'); else parts.push('界线薄了');
  if (s.morale >= 62) parts.push('灯下很暖'); else if (s.morale >= 45) parts.push('灯下还好'); else parts.push('灯下有点凉');
  return { text: parts.join('，') + '。', tone: warns.length ? 'warn' : 'calm' };
}
function updateLightUI() {
  document.body.classList.toggle('light-tide', !!app.lightTide);
  const btn = $('#btn-light');
  if (btn) {
    btn.setAttribute('aria-pressed', app.lightTide ? 'true' : 'false');
    btn.setAttribute('aria-label', app.lightTide ? '看数字：退出轻潮模式' : '打开轻潮模式：收起仪表');
    btn.title = app.lightTide ? '看数字（退出轻潮）' : '轻潮：少看数字，多看看岛';
  }
  const lbl = $('#hud-light-label'); if (lbl) lbl.textContent = app.lightTide ? '看数字' : '轻潮';
  const line = els.lightTideLine;
  if (line && app.state) {
    const sum = lightSummaryFor(app.state);
    line.classList.toggle('is-warn', sum.tone === 'warn');
    setText(els.lightTideText, sum.text);
  }
}
function toggleLight() {
  app.lightTide = !app.lightTide;
  saveLightPref();
  updateLightUI();
  updateHud();
  if (app.modal?.type === 'menu') openMenu();
  toastMsg(app.lightTide ? '轻潮：仪表收进抽屉，岛放大一点。点「看数字」随时回来。' : '看数字：仪表回来了。', 'info');
  if (app.sound?.isEnabled()) app.sound.page?.();
}
function showTideReportToast(report) {
  if (!els.toastRoot || !report) return;
  const el = document.createElement('div');
  el.className = 'toast tide-toast';
  el.dataset.toastId = String(++toastSeq);
  el.innerHTML = `<div class="tt-head"><span><b>${esc(report.title)}</b><small>一页潮报</small></span><span class="tt-ico">${icon('sun', 16)}</span></div>${(report.lines || []).map((ln, i) => `<p class="${i === 2 ? 'tt-weather' : ''}">${esc(ln)}</p>`).join('')}`;
  els.toastRoot.appendChild(el);
  while (els.toastRoot.children.length > 4) els.toastRoot.firstElementChild.remove();
  setTimeout(() => { el.classList.add('is-out'); setTimeout(() => el.remove(), 320); }, 5200);
}
function rerenderEnding({ focusSel = null } = {}) {
  if (app.screen !== 'ending' || !app.state) return;
  const def = ENDINGS.find((e) => e.id === app.state.endingId) || ENDINGS[0];
  const winY = window.scrollY || 0;
  const sc = els.endingScreen?.scrollTop || 0;
  els.endingContent.innerHTML = V.endingHTML(def, app.state, app.meta);
  sceneifyLegacyActions(els.endingContent);
  mountIcons(els.endingContent);
  window.scrollTo(0, winY);
  if (els.endingScreen) els.endingScreen.scrollTop = sc;
  if (focusSel) requestAnimationFrame(() => { try { els.endingContent.querySelector(focusSel)?.focus({ preventScroll: true }); } catch { /* ignore */ } });
}
function maybeShowOldLetter() {
  if (app.screen !== 'game' || app.modal || app.idle || app.panelLoc || !app.state || app.state.ended) return;
  if (app.oldLetterShownFor === app.state.startedAt) return;
  const prev = getPrevChronicle(app.meta, app.state);
  if (!prev?.letter?.text) return;
  app.oldLetterShownFor = app.state.startedAt;
  openModal({ type: 'old-letter', label: '上一季的信', html: V.oldLetterHTML(prev), dismissible: true, className: 'modal-old-letter' });
}
function openReturnNoteModal() {
  openModal({ type: 'return-notes', label: '归返笺', html: V.returnNotesHTML(returnNoteChoices(app.meta)), dismissible: true, className: 'modal-return-notes' });
}
function openTreeWhisper() {
  if (!app.state) return;
  openModal({ type: 'tree-whisper', label: '听树', html: V.treeWhisperHTML(app.state), dismissible: true, className: 'modal-tree-whisper' });
}

function openConfirmCloseSeason() {
  if (!app.state) return;
  openModal({ type: 'confirm-close-season', label: '收灯过冬', html: V.confirmCloseSeasonHTML(app.state), dismissible: true, className: 'modal-confirm' });
}
function enterNightWatch() {
  if (!app.state || app.nightWatch) return;
  app.nightWatchReturn = app.modal?.returnFocus || document.activeElement;
  if (app.modal) closeAnyModal({ silent: true, skipAfter: true });
  if (app.panelLoc) closePanel({ silent: true });
  app.nightWatch = true;
  document.body.classList.add('night-watch-open');
  if (els.nightWatchScreen) {
    els.nightWatchScreen.hidden = false;
    els.nightWatchScreen.innerHTML = V.nightWatchHTML();
    sceneifyLegacyActions(els.nightWatchScreen);
    mountIcons(els.nightWatchScreen);
  }
  syncStageInput(); updatePrompt(); updatePinsVisibility(); updateDock();
  requestAnimationFrame(() => { try { els.nightWatchScreen?.querySelector('#night-watch-title')?.focus({ preventScroll: true }); } catch { /* ignore */ } });
}
function exitNightWatch({ silent = false } = {}) {
  if (!app.nightWatch) return;
  app.nightWatch = false;
  document.body.classList.remove('night-watch-open');
  if (els.nightWatchScreen) { els.nightWatchScreen.hidden = true; els.nightWatchScreen.innerHTML = ''; }
  syncStageInput(); updatePrompt(); updatePinsVisibility(); updateHud();
  const ret = app.nightWatchReturn; app.nightWatchReturn = null;
  if (!silent) {
    if (ret && ret.isConnected && ret.getClientRects().length > 0) { try { ret.focus({ preventScroll: true }); } catch { /* ignore */ } }
    else if (app.screen === 'ending') { try { document.querySelector('#ending-screen [data-action="enter-night-watch"]')?.focus({ preventScroll: true }); } catch { /* ignore */ } }
    else { try { $('#world-canvas')?.focus({ preventScroll: true }); } catch { /* ignore */ } }
  }
}
function syncReturnNoteToChronicle(note) {
  app.meta.chronicle = chronicalOf(app.meta).map((e) => e.start === app.state.startedAt ? { ...e, returnNote: note ? { ...note } : null } : e);
}
function pickReturnNote(id) {
  const def = RETURN_NOTE_BY_ID[id];
  if (!def || !app.state) return;
  const prev = findReturnNote(app.meta, app.state.startedAt);
  const note = { start: app.state.startedAt, endingId: app.state.endingId, cardId: def.id, text: def.text, note: prev?.note || '', at: Date.now() };
  app.meta.returnNotes = Array.isArray(app.meta.returnNotes) ? app.meta.returnNotes.filter((n) => n.start !== app.state.startedAt) : [];
  app.meta.returnNotes.push(note);
  syncReturnNoteToChronicle(note);
  saveMeta();
  closeAnyModal({ silent: true, skipAfter: true });
  rerenderEnding({ focusSel: '#return-back-input' });
  toastMsg('纸条带上了。做不做，都不必回来汇报。', 'good');
}
function saveReturnBack() {
  if (!app.state) return;
  const ta = $('#return-back-input');
  const noteTxt = (ta?.value || '').trim().replace(/\s+/g, ' ').slice(0, 80);
  const note = findReturnNote(app.meta, app.state.startedAt);
  if (!note) return;
  note.note = noteTxt;
  app.meta.returnNotes = (app.meta.returnNotes || []).map((n) => n.start === app.state.startedAt ? { ...n, note: noteTxt } : n);
  syncReturnNoteToChronicle({ ...note, note: noteTxt });
  saveMeta();
  rerenderEnding({ focusSel: '#return-back-input' });
  toastMsg(noteTxt ? '这一句留在归返簿里了。' : '空着也很好。', 'good');
}
function saveLetter() {
  if (!app.state) return;
  const ta = $('#letter-input');
  const text = (ta?.value || '').trim().replace(/\s+/g, ' ').slice(0, 120);
  let found = false;
  app.meta.chronicle = chronicalOf(app.meta).map((e) => {
    if (e.start !== app.state.startedAt) return e;
    found = true;
    return { ...e, letter: { text, prompt: '', at: Date.now() } };
  });
  if (!found) return;
  saveMeta();
  rerenderEnding({ focusSel: '#letter-input' });
  toastMsg(text ? '这句话夹进了年轮。下一季开头，它会出现在案头。' : '信纸留空了。也没关系。', text ? 'good' : 'info');
}

function renderShore({ focusKey = null } = {}) {
  if (!app.shoreOpen || !app.state || !els.shoreScreen) return;
  els.shoreScreen.innerHTML = shoreScreenHTML(app.state, app.meta, { activeId: app.shoreActive, scene: isSceneMode() });
  sceneifyLegacyActions(els.shoreScreen);
  mountIcons(els.shoreScreen);
  requestAnimationFrame(() => {
    let target = focusKey ? els.shoreScreen.querySelector(`[data-key="${focusKey}"]`) : null;
    if (!target && app.shoreActive) target = els.shoreScreen.querySelector(`[data-key="shore-spot-${app.shoreActive}"]`);
    if (!target) target = els.shoreScreen.querySelector('#shore-title');
    try { target?.focus({ preventScroll: true }); } catch { /* ignore */ }
  });
  updateShoreTide();
}
function updateShoreTide() {
  if (!app.shoreOpen || !app.state) return;
  const el = els.shoreScreen?.querySelector('#shore-remain');
  if (!el) return;
  const remain = Math.max(0, Math.ceil((1 - app.state.phaseT) * PHASE_SECONDS));
  setText(el, `${String(Math.floor(remain / 60)).padStart(2, '0')}:${String(remain % 60).padStart(2, '0')}`);
}
function openShore() {
  if (!app.state || app.screen !== 'game' || app.modal) return false;
  if (!isLowTide(app.state.phase)) { toastMsg('潮水还没退。等午潮或夜潮，石阶才会露出来。', 'info'); return false; }
  app.shoreReturn = app.panelReturn || document.activeElement;
  if (app.panelLoc) closePanel({ silent: true });
  if (app.idle) exitIdle({ silent: true });
  app.shoreOpen = true;
  app.shoreActive = null;
  if (els.shoreScreen) els.shoreScreen.hidden = false;
  document.body.classList.add('shore-open');
  renderShore();
  syncStageInput(); updatePinsVisibility(); updatePrompt(); updateDock();
  applySceneEventLetter();
  if (app.sound?.isEnabled()) app.sound.page?.();
  return true;
}
function closeShore({ silent = false } = {}) {
  if (!app.shoreOpen) return;
  app.shoreOpen = false;
  app.shoreActive = null;
  if (els.shoreScreen) { els.shoreScreen.hidden = true; els.shoreScreen.innerHTML = ''; }
  document.body.classList.remove('shore-open');
  syncStageInput(); updatePinsVisibility(); updatePrompt(); updateDock(); updateHud();
  applySceneEventLetter();
  const ret = app.shoreReturn;
  app.shoreReturn = null;
  if (!silent) {
    if (ret && ret.isConnected && ret.getClientRects().length > 0) { try { ret.focus({ preventScroll: true }); } catch { /* ignore */ } }
    else { try { $('#world-canvas')?.focus({ preventScroll: true }); } catch { /* ignore */ } }
  }
}
function observeShore(id, key = '') {
  if (!app.shoreOpen || !app.state) return;
  const it = SHORE_BY_ID[id];
  if (!it || !shoreAvailable(it, app.state.phase)) { renderShore(); return; }
  const log = shoreLogOf(app.state);
  const prev = Number(log.observed[id]) || 0;
  const stage = prev + 1;
  if (stage > maxObserveStage(it)) return;
  const next = clone(app.state);
  next.shoreLog = { observed: { ...(next.shoreLog?.observed || {}), [id]: stage }, cared: { ...(next.shoreLog?.cared || {}) } };
  const gained = shoreRewardFor(it) && stage === 1;
  if (gained) next.insight = Number(next.insight) + 1;
  app.state = next;
  const nid = noteIdFor(id, stage);
  app.meta.shore = app.meta.shore || { notes: [] };
  if (!app.meta.shore.notes.includes(nid)) app.meta.shore.notes.push(nid);
  saveMeta(); saveState();
  app.shoreActive = id;
  renderShore({ focusKey: key || `shore-spot-${id}` });
  updateHud();
  if (app.sound?.isEnabled()) app.sound.page?.();
  toastMsg(gained ? '记下了一页手记，也得了一点烛思。' : '手记又多了一页。', 'good');
}
function careShore(id, key = '') {
  if (!app.shoreOpen || !app.state) return;
  const it = SHORE_BY_ID[id];
  const log = shoreLogOf(app.state);
  if (!it?.care || (Number(log.observed[id]) || 0) < 1 || log.cared[id]) return;
  const next = clone(app.state);
  next.shoreLog = { observed: { ...(next.shoreLog?.observed || {}) }, cared: { ...(next.shoreLog?.cared || {}), [id]: true } };
  app.state = next;
  saveState();
  app.shoreActive = id;
  renderShore({ focusKey: key || `shore-spot-${id}` });
  if (app.sound?.isEnabled()) app.sound.chime?.('soft');
  toastMsg('你轻轻做过一件事。它不记在账上，只留在滩上。', 'info');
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
  if (app.screen === 'title') renderTitleScene();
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
  if (app.shoreOpen) closeShore({ silent: true });
  if (app.nightWatch) exitNightWatch({ silent: true });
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
  renderTitleScene();
}

function renderTitleScene() {
  if (!els.titleSceneLayer) return;
  els.titleSceneLayer.innerHTML = titleSceneHTML(app.state, app.meta, { soundWanted: !!app.soundWanted });
  mountIcons(els.titleSceneLayer);
}

function isSceneMode() { return !app.meta?.settings?.uiButtons && !app.forceUiButtons; }

function applySceneEventLetter() {
  const el = els.sceneEventLetter;
  if (!el) return;
  const ev = app.screen === 'game' && app.state?.activeEvent && isSceneMode() ? E.getActiveEvent(app.state) : null;
  const show = !!ev && !app.modal && !app.idle && !app.shoreOpen && !app.nightWatch;
  const key = show ? `${ev.id || ev.title || ''}` : '';
  if (app.lastEventLetterKey !== key) {
    app.lastEventLetterKey = key;
    if (show) setText(els.sceneEventLetterTitle, ev.title || '案头有一封信在等你');
  }
  if (el.hidden === show) el.hidden = !show;
}

function applyUiMode() {
  if (!app.meta) return;
  const scene = isSceneMode();
  document.body.dataset.uiMode = scene ? 'scene' : 'buttons';
  document.body.classList.toggle('scene-ui', scene);
  document.body.classList.toggle('buttons-ui', !scene);
  const deskPin = app.pinEls?.get('desk');
  if (deskPin && !scene) deskPin.hidden = true;
  if (app.screen === 'title') renderTitleScene();
  updatePinsVisibility();
}

function toggleUiButtons() {
  if (!app.meta) return;
  app.meta.settings = { ...(app.meta.settings || {}), uiButtons: !app.meta.settings?.uiButtons };
  saveMeta();
  applyUiMode();
  if (app.modal?.type === 'settings') openSettings();
  if (app.panelLoc) renderPanel({});
  updateTitle(); updateHud(); updatePrompt(); updatePinsVisibility(); applyPins(); syncStageInput();
  toastMsg(isSceneMode() ? '已回到场景实体模式：按钮收进小柜了。' : '已显示界面按钮（备选）；场景实体仍可使用。', 'info');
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
    // v1.6：3D 浮岛起不来时，不能让人困在没有按钮、也没有场景的世界里——临时打开备选界面。
    if (isSceneMode()) {
      app.forceUiButtons = true;
      applyUiMode();
      toastMsg('3D 浮岛暂歇：已临时显示界面按钮（备选）；仍可从七窗与案头照看万卷馆。', 'info');
    }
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
  const prevChronicle = chronicalOf(app.meta).slice(-1)[0] || null;
  app.state = E.createRun(Date.now());
  app.state.oldEchoes = buildOldEchoes(prevChronicle);
  app.oldLetterShownFor = null;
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
    maybeShowOldLetter();
  }
}
function showEndingScreen(state) {
  const id = state.endingId && ENDING_IDS.includes(state.endingId) ? state.endingId : resolveEnding(state);
  if (!state.ended) state.ended = true;
  state.endingId = id;
  const def = ENDINGS.find((e) => e.id === id) || ENDINGS[0];
  if (!app.meta.endings.includes(id)) { app.meta.endings.push(id); saveMeta(); }
  app.state = state;
  app.meta = withChronicleEntry(app.meta, state);
  app.meta = withPageScrollEntry(app.meta, state);
  app.meta = withCollationArchive(app.meta, state);
  app.meta = withTidePoolArchive(app.meta, state);
  saveMeta();
  cancelWalk();
  closeAnyModal({ silent: true, skipAfter: true });
  closePanel({ silent: true });
  exitIdle({ silent: true });
  stopWorld();
  stopTitleStage();
  closeAnyModal({ silent: true, skipAfter: true });
  setScreen('ending');
  els.endingContent.innerHTML = V.endingHTML(def, state, app.meta);
  sceneifyLegacyActions(els.endingContent);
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
  toastMsg('灯还亮着。余下三潮，慢慢收尾；之后可去望潮台收灯过冬。', 'info');
}

// ── 弹层管理 ────────────────────────────────────────────────────────────────
function focusableIn(root) {
  if (!root) return [];
  return $$('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])', root)
    .filter((el) => !el.hidden && el.getClientRects().length > 0 && el.getAttribute('aria-hidden') !== 'true');
}
// v1.6：scene 模式下，把阅读纸页 / 结局 / 听风滩等遗留的 .btn 变成“纸面动作”（不删 data-action；旧按钮路径不变）。
function sceneifyLegacyActions(root) {
  if (!root || !isSceneMode()) return;
  root.querySelectorAll('.btn').forEach((b, i) => {
    const tone = b.classList.contains('btn-primary') ? 'primary' : b.classList.contains('btn-quiet') ? 'quiet' : 'glass';
    const hero = b.classList.contains('btn-hero');
    const small = b.classList.contains('btn-small');
    const act = b.dataset.action || 'act';
    b.classList.remove('btn', 'btn-primary', 'btn-glass', 'btn-quiet', 'btn-wide', 'btn-hero', 'btn-small', 'btn-disabled', 'danger-text');
    b.classList.add('scene-paper-act');
    if (hero) b.classList.add('is-hero');
    if (small) b.classList.add('is-small');
    b.dataset.paperTone = tone;
    if (!b.dataset.entity) b.dataset.entity = `paper-${act}-${i}`;
    if (!b.dataset.act) b.dataset.act = act;
  });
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
  if (type !== 'settings') sceneifyLegacyActions(card);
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
  applySceneEventLetter();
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
  app.lastEventLetterKey = '';
  applySceneEventLetter();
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
    if (app.state.activeEvent && !app.idle && !isSceneMode()) { openEventModal(); return; }
    if (app.state.activeEvent && app.idle) { updateIdleHud(); }
    applySceneEventLetter();
  }
  syncStageInput();
}
function replaceModalContent(html, { type = 'event-result', dismissible = true, label = '' } = {}) {
  const card = els.modalRoot.querySelector('.modal-card');
  if (!card) return;
  card.innerHTML = html;
  mountIcons(card);
  if (type !== 'settings') sceneifyLegacyActions(card);
  if (app.modal) { app.modal.type = type; app.modal.dismissible = dismissible; }
  const shell = card.closest('.modal-shell');
  if (shell && label) shell.setAttribute('aria-label', label);
  els.modalRoot.hidden = false;
  requestAnimationFrame(() => {
    const f = card.querySelector('[data-autofocus]') || focusableIn(card)[0];
    try { f?.focus({ preventScroll: true }); } catch { /* ignore */ }
  });
}
function applyPageAction(action, payload = {}) {
  try {
    if (!app.state) return { ok: false, error: '这一季还没开始。' };
    if (action === 'place') app.state = E.pagePlace(app.state, payload.hand, payload.cell, payload.rotation || 0);
    else if (action === 'leave-blank') app.state = E.pageLeaveBlank(app.state);
    else return { ok: false, error: '未知的补页动作。' };
    saveState();
    updateHud();
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err?.message || '这一笔没落成。' };
  }
}
function applyCollationAction(action, payload = {}) {
  try {
    if (!app.state) return { ok: false, error: '这一季还没开始。' };
    if (action === 'path') app.state = E.chooseCollationPath(app.state, payload.path);
    else if (action === 'start') app.state = E.startCollation(app.state, payload.caseId, payload.companion || 'tang');
    else if (action === 'play') app.state = E.collationPlay(app.state, payload.hand, payload.target);
    else if (action === 'end-turn') app.state = E.collationEndTurn(app.state);
    else if (action === 'reward') app.state = E.collationChooseReward(app.state, payload.cardId || null);
    else return { ok: false, error: '未知的校书动作。' };
    app.meta = withCollationArchive(app.meta, app.state);
    saveMeta();
    saveState();
    updateHud();
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err?.message || '这一笔没落成。' };
  }
}
function openCodex(initialTab = 'chapters', initialChapter = 'planet') {
  let st = app.state; // 标题页也可以使用已存在的归档（但不要改成续玩）
  const view = createCodexView({
    getState: () => app.state,
    getMeta: () => app.meta,
    meta: app.meta,
    initialTab, initialChapter,
    onClose: () => closeAnyModal(),
    onPageAction: (action, payload) => applyPageAction(action, payload),
    onPageToast: (text, tone = 'info') => toastMsg(text, tone),
    onCollationAction: (action, payload) => applyCollationAction(action, payload),
    scene: isSceneMode(),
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
  openModal({ type: 'desk', label: '案头', html: V.deskHTML(app.state, app.meta), dismissible: true, wide: true, className: 'modal-desk' });
}
function openMenu() {
  if (!app.state) return;
  openModal({ type: 'menu', label: '听卷人的小柜', html: V.menuHTML(app.state, { paused: app.paused, soundEnabled: soundOn(), meta: app.meta, lightTide: app.lightTide }), dismissible: true, className: 'modal-menu' });
}
function openSettings() {
  openModal({ type: 'settings', label: '设置', html: settingsHTML(app.meta), dismissible: true, backdropClose: true, className: 'modal-settings' });
}
function openDeskScene() {
  if (!app.state || app.screen !== 'game' || app.modal || app.idle) return;
  openPanel('desk');
}
function openIntro() {
  openModal({ type: 'intro', label: '到馆帖', html: V.introHTML(app.meta, { scene: isSceneMode() }), dismissible: false, backdropClose: false, className: 'modal-intro' });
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
  if (isSceneMode()) { applySceneEventLetter(); return; }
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
  return app.screen === 'game' && !app.modal && !app.panelLoc && !app.idle && !app.shoreOpen && !app.nightWatch && !app.worldFailed;
}
function applyPins() {
  if (!app.pinEls.size) return;
  const show = canShowPins();
  els.pinsLayer.classList.toggle('is-hidden', !show);
  if (!show) return;
  for (const a of app.pinAnchors) {
    const el = app.pinEls.get(a.id);
    if (!el) continue;
    if (a.id === 'desk' && !isSceneMode()) { el.hidden = true; continue; }
    const visible = !!a.visible;
    el.hidden = !visible;
    if (visible) el.style.transform = `translate3d(${Math.round(a.x)}px, ${Math.round(a.y)}px, 0) translate(-50%, -100%)`;
  }
}
function ensurePins() {
  if (app.pinEls.size) return;
  els.pinsLayer.innerHTML = V.pinsHTML();
  app.pinEls = new Map($$('.world-pin', els.pinsLayer).map((b) => [b.dataset.anchor || b.dataset.location, b]));
  mountIcons(els.pinsLayer);
}
function syncStageInput() {
  if (!app.worldStage?.ok) return;
  const enabled = app.screen === 'game' && !app.modal && !app.panelLoc && !app.idle && !app.shoreOpen && !app.nightWatch;
  app.worldStage.setInputEnabled?.(enabled);
}
function updatePrompt() {
  const show = app.screen === 'game' && app.nearby && !app.modal && !app.panelLoc && !app.idle && !app.shoreOpen && !app.nightWatch && !app.walkingTo && !app.worldFailed;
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
  const pseudoDesk = id === 'desk' && isSceneMode();
  if ((!LOCATION_BY_ID[id] && !pseudoDesk) || !app.state || app.screen !== 'game' || app.modal || app.idle) return;
  if (app.state.activeEvent) { maybeOpenEvent(); return; }
  app.panelReturn = document.activeElement;
  app.panelLoc = id;
  app.scenePick = null;
  app.sceneArmed = null;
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
  app.scenePick = null;
  app.sceneArmed = null;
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
  if (isSceneMode()) {
    scroller.innerHTML = sceneFocusHTML(app.panelLoc, app.state, { slotEdit: app.slotEdit, atelierTrack: app.atelierTrack, scenePick: app.scenePick, sceneArmed: app.sceneArmed }, app.worldFailed);
    mountIcons(scroller);
    scroller.scrollTop = resetScroll ? 0 : prevScroll;
    requestAnimationFrame(() => {
      const head = scroller.querySelector('.sf-head h2');
      if (head) head.setAttribute('tabindex', '-1');
      if (activeKey) {
        const next = scroller.querySelector(`[data-key="${cssEscape(activeKey)}"]`);
        if (next && !next.disabled && next.getClientRects().length) { try { next.focus({ preventScroll: true }); } catch { /* ignore */ } return; }
      }
      if (focusTitle || activeKey) { try { head?.focus({ preventScroll: true }); } catch { /* ignore */ } }
    });
    return;
  }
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
  'open-codex-pages': () => openCodex('pages'),
  'open-codex-collation': () => openCodex('collation'),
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
    maybeShowOldLetter();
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
  'open-event-letter': () => { if (!app.state?.activeEvent) return; if (app.idle) exitIdle({ silent: true }); openEventModal(); },
  'open-settings': () => openSettings(),
  'toggle-ui-buttons': () => toggleUiButtons(),
  'open-desk-scene': () => openDeskScene(),
  'scene-pick': (el) => { app.scenePick = el.dataset.pick || null; renderPanel({ focusKey: el.dataset.key }); if (app.sound?.isEnabled()) app.sound.click?.(); },
  'scene-pick-slot': (el) => { app.slotEdit = Number(el.dataset.slot); app.scenePick = null; renderPanel({ focusKey: el.dataset.key }); if (app.sound?.isEnabled()) app.sound.click?.(); },
  'scene-hold-finale': () => {
    if (!app.state || !readyForFinale(app.state)) { toastMsg('十二潮还没走完，大灯还暗着。', 'info'); return; }
    if (app.sceneArmed !== 'finale') { app.sceneArmed = 'finale'; toastMsg('灯焰已经立起来了。再碰一下灯柄，把灯举起来。', 'info'); renderPanel({}); return; }
    app.sceneArmed = null; doFinale();
  },
  'scene-close-season': () => {
    if (!app.state || !(app.state.phase > SEASON_PHASES && app.state.flags?.finaleHeld)) { toastMsg('望潮夜还没落定；先去望潮台把这一季念给潮水听。', 'info'); return; }
    if (app.sceneArmed !== 'close-season') { app.sceneArmed = 'close-season'; toastMsg('灯罩已经拿在手里。再碰一下，就把灯罩盖上。', 'info'); renderPanel({}); return; }
    app.sceneArmed = null; closeAnyModal({ silent: true, skipAfter: true }); closePanel({ silent: true }); startNewRun();
  },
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
  'toggle-light': () => toggleLight(),
  'enter-shore': () => { if (openShore()) { renderShore(); } },
  'shore-back': () => closeShore(),
  'shore-item': (el) => { app.shoreActive = el.dataset.shore; renderShore({ focusKey: el.dataset.key }); },
  'shore-observe': (el) => observeShore(el.dataset.shore, `shore-spot-${el.dataset.shore}`),
  'shore-care': (el) => careShore(el.dataset.shore, `shore-spot-${el.dataset.shore}`),
  'save-letter': () => saveLetter(),
  'open-return-notes': () => openReturnNoteModal(),
  'pick-return-note': (el) => pickReturnNote(el.dataset.id),
  'save-return-back': () => saveReturnBack(),
  'listen-tree': () => openTreeWhisper(),
  'close-season': () => {
    if (!app.state || !(app.screen === 'ending' || (app.state.phase > SEASON_PHASES && app.state.flags?.finaleHeld))) { toastMsg('望潮夜还没落定；先去望潮台把这一季念给潮水听。', 'info'); return; }
    openConfirmCloseSeason();
  },
  'confirm-close-season': () => { closeAnyModal({ silent: true, skipAfter: true }); closePanel({ silent: true }); startNewRun(); },
  'enter-night-watch': () => enterNightWatch(),
  'exit-night-watch': () => exitNightWatch(),
  'rest-robot': (el) => { const r = ROBOT_BY_ID[el.dataset.robot]; panelMutate((s) => E.restRobot(s, el.dataset.robot), { focusKey: el.dataset.key, chime: 'soft', toast: `${r?.name || '缄默机'}轮休一潮；这一潮它不工作。` }); },
  'mend-scrap': (el) => panelMutate((s) => E.mendScrap(s), { focusKey: el.dataset.key, chime: 'success', toast: '残页回浆：+2 活页，+1 馆心。' }),
  'mend-book': (el) => panelMutate((s) => E.mendBook(s), { focusKey: el.dataset.key, chime: 'success', toast: '旧书修好了：+2 馆心，+1 公信。' }),
  'tide-pool': (el) => panelMutate((s) => E.tidePoolAct(s, el.dataset.poolAction), { focusKey: el.dataset.key, chime: 'soft', toast: '照料了一下潮池。' }),
  'close-toast': () => {},
};

// ── 文档级事件 ──────────────────────────────────────────────────────────────
function onDocumentClick(e) {
  const actionEl = e.target.closest('[data-action]');
  const entityEl = actionEl ? null : e.target.closest('[data-entity]');
  const el = actionEl || entityEl;
  if (!el || el.disabled) return;
  const action = actionEl ? actionEl.dataset.action : entityEl.dataset.act;
  if (!action) return;
  if (el.closest('.modal-card')) {
    // 弹层内的动作：先确认该弹层仍在；modal-backdrop 不属于这里
  }
  const handler = ACTIONS[action];
  if (!handler) return;
  if (app.sound?.isEnabled() && action !== 'toggle-sound' && action !== 'event-option' && action !== 'confirm-finale' && action !== 'intro-done' && action !== 'continue-after-ending') {
    // 轻反馈；特殊动作自己带更合适的声
    try { app.sound.click?.(); } catch { /* ignore */ }
  }
  try { handler(el, e); } catch (err) { console.error('[qilan] action failed:', action, err); toastMsg('这一步没能走通，再试一次？', 'warn'); }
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
  if (app.nightWatch) {
    if (e.key === 'Escape') { e.preventDefault(); exitNightWatch(); return; }
    if (e.key === 'Tab') {
      const focusables = focusableIn(els.nightWatchScreen);
      if (!focusables.length) { e.preventDefault(); return; }
      const first = focusables[0], last = focusables[focusables.length - 1];
      const active = document.activeElement;
      if (e.shiftKey) { if (active === first || !els.nightWatchScreen?.contains(active)) { e.preventDefault(); last.focus(); } }
      else if (active === last || !els.nightWatchScreen?.contains(active)) { e.preventDefault(); first.focus(); }
      return;
    }
    return;
  }
  if (app.shoreOpen) {
    if (e.key === 'Escape') { e.preventDefault(); closeShore(); return; }
    if (e.key === 'Tab') {
      const focusables = focusableIn(els.shoreScreen);
      if (!focusables.length) { e.preventDefault(); return; }
      const first = focusables[0], last = focusables[focusables.length - 1];
      const active = document.activeElement;
      if (e.shiftKey) { if (active === first || !els.shoreScreen?.contains(active)) { e.preventDefault(); last.focus(); } }
      else if (active === last || !els.shoreScreen?.contains(active)) { e.preventDefault(); first.focus(); }
      return;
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
    e.preventDefault(); if (isSceneMode()) openSettings(); else openMenu(); return;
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
  applySceneEventLetter();
  updateDock(); updatePrompt();
  sceneifyLegacyActions(els.idleHud);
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
    if (app.state?.activeEvent && !isSceneMode()) openEventModal();
    else if (!app.state?.activeEvent) { requestAnimationFrame(() => { try { $('#idle-btn')?.focus({ preventScroll: true }); } catch { /* ignore */ } }); }
  } else if (app.state?.activeEvent && !app.modal) {
    // 静默退出（例如从留馆里点开信）：由调用方或 afterModal 处理
  }
}
function updateIdleHud() {
  if (!app.state || !app.idle) return;
  const s = app.state;
  const info = phaseInfo(s.phase, s.phaseT);
  setText($('#idle-clock'), info.fullName);
  const idleStage = info.overtime ? (s.afterglow > 0 ? `长潮 · 余潮 ${s.afterglow} / 3` : s.flags?.finaleHeld ? '长潮 · 余潮已尽' : '长潮 · 十二潮已满') : `第 ${Math.min(s.phase, SEASON_PHASES)} / ${SEASON_PHASES} 潮`;
  setText($('#idle-sub'), `${idleStage} · ${info.tideName}（${info.tideHint}）· ${info.weather}。`);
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
  let clockSub = `第 ${info.phase} / ${SEASON_PHASES} 潮${hold ? ` · ${hold}` : ''}`;
  if (info.overtime) {
    if (s.afterglow > 0) clockSub = `长潮 · 余潮 ${s.afterglow} / 3${hold ? ` · ${hold}` : ''}`;
    else if (s.flags?.finaleHeld) clockSub = `长潮 · 余潮已尽 · ${hold || '可去望潮台收灯'}`;
    else clockSub = `长潮 · 已满十二潮 · ${hold || '可去望潮台'}`;
  }
  setText(els.clockSub, clockSub);
  setText(els.clockWeather, hold ? hold : `${phenoForPhase(s.phase).name} · ${info.weather}`);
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
  updateLightUI();
  updateShoreTide();
  updateSideStatus();
  updateDock();
  updateIdleHud();
  const titleHas = document.body.dataset.screen === 'title';
  if (titleHas) updateTitleDebug();
  applySceneEventLetter();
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
  return !!app.state && app.screen === 'game' && !app.state.ended && !app.paused && !app.modal && !app.state.activeEvent && !app.nightWatch && (app.idle || !app.panelLoc);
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
  let tideReport = null;
  if (next.phase !== beforePhase) {
    tideReport = buildTideReport(before, next);
    if (tideReport) next = withTideReport(next, tideReport);
  }
  app.state = next;
  if (app.shoreOpen && next.phase !== beforePhase && !isLowTide(next.phase)) {
    closeShore({ silent: true });
    toastMsg('潮水涨回来了。你把湿了的手记页夹进书里，回到岸上。', 'info');
  }
  const newNotes = next.notes.filter((n) => (n.seq || 0) > beforeSeq);
  if (newNotes.length) handleNewNotes(newNotes);
  const nowSlot = phaseInfo(next.phase, next.phaseT).slot;
  if (next.phase !== beforePhase) {
    app.lastSideHTML = '';
    if (!app.idle && !next.activeEvent) {
      if (app.lightTide && tideReport) showTideReportToast(tideReport);
      else toastMsg(`潮钟 · ${phaseInfo(next.phase, 0).fullName}`, 'info');
    }
    if (nowSlot !== beforeSlot) updateSoundMood();
    if (app.idle) updateIdleHud();
  }
  if (next.activeEvent && !before.activeEvent) {
    saveState();
    refreshAll();
    if (app.idle) { updateIdleHud(); return; }
    if (app.modal) return;
    if (isSceneMode()) { applySceneEventLetter(); return; }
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
    else if (n.kind === 'system' && n.title === '余潮已尽') { toastMsg('余潮已尽：去望潮台「收灯过冬」，或留馆守夜。', 'gold'); if (app.sound?.isEnabled()) app.sound.chime?.('soft'); }
    else if (n.kind === 'system' && n.title === '潮水送来一页残页') { toastMsg('潮水送来一页残页：去浮根圃可以回浆。', 'info'); }
    else if (n.kind === 'system' && n.title === '一册旧书受潮了') { toastMsg('一册旧书受潮了：去织卷坊可以修一修。', 'info'); }
    else if (n.kind === 'system' && n.title.startsWith('补页收卷')) { toastMsg(`${n.title}：去图志「补页」看看这一卷。`, 'gold'); if (app.sound?.isEnabled()) app.sound.chime?.('success'); }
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
    'title-sound-label', 'btn-primary', 'btn-primary-label', 'btn-secondary', 'title-save-hint', 'title-foot-right', 'title-scene-layer',
    'world-canvas', 'world-fallback', 'pins-layer', 'hud-clock', 'clock-icon', 'clock-phase', 'clock-tide', 'clock-remain',
    'clock-bar-fill', 'clock-sub', 'clock-weather', 'hud-resources', 'res-pages', 'res-insight', 'res-readers', 'res-cash',
    'btn-desk', 'btn-sound', 'hud-sound-label', 'desk-badge', 'side-status', 'interaction-prompt', 'location-dock',
    'idle-btn', 'idle-hud', 'idle-clock', 'idle-sub', 'idle-resources', 'idle-ticker', 'idle-alert', 'toast-root',
    'panel-root', 'side-panel', 'panel-content', 'modal-root', 'boot-veil',
    'shore-screen', 'light-tide-line', 'light-tide-text', 'btn-light', 'hud-light-label', 'night-watch-screen',
    'scene-event-letter', 'scene-event-letter-title',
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
  app.lightTide = readLightPref();
  document.body.classList.toggle('light-tide', app.lightTide);
  app.meta = loadMeta();
  try { if (new URLSearchParams(location.search).get('ui') === 'buttons') app.meta.settings.uiButtons = true; } catch { /* ignore */ }
  app.state = loadSaved();
  mountIcons(document);
  // 动态骨架
  els.locationDock.innerHTML = V.dockHTML();
  ensurePins();
  applyUiMode();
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
  updateLightUI();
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
    get lightTide() { return app.lightTide; },
    get nightWatch() { return app.nightWatch; },
    get shoreOpen() { return app.shoreOpen; },
    get shoreActive() { return app.shoreActive; },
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
    toggleLight: () => toggleLight(),
    openShore: () => openShore(),
    closeShore: () => closeShore({ silent: true }),
    enterNightWatch: () => enterNightWatch(),
    exitNightWatch: () => exitNightWatch({ silent: true }),
    observeShore: (id) => observeShore(id),
    careShore: (id) => careShore(id),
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
  if (app.shoreOpen && !isLowTide(s.phase)) closeShore({ silent: true });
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
    const before = app.state;
    let next = E.advance(app.state, left);
    if (next.phase !== before.phase) {
      const r = buildTideReport(before, next);
      if (r) next = withTideReport(next, r);
    }
    app.state = next;
    if (app.shoreOpen && next.phase !== before.phase && !isLowTide(next.phase)) closeShore({ silent: true });
    left = 0;
    if (next.activeEvent) break;
  }
  saveState();
  refreshAll();
  if (app.state.activeEvent && !app.modal && !app.idle && !isSceneMode()) openEventModal();
  applySceneEventLetter();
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
