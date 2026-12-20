// 《锭月 · 长班》主程序：状态机、屏幕接线、3D 沙盘输入、存档与音效。
// 纯模拟在 sim/，内容在 content/，视觉在 game/ 与 ui/；本文件只负责把它们接起来。
import { createTitleScene } from './game/titleScene.js';
import { createFactoryScene } from './game/factoryScene.js';
import { createAudio } from './game/audio.js';
import {
  ITEMS, ITEM_ORDER, MACHINES, MACHINE_ORDER, DIRS, LAYOUT, WORLD,
} from './sim/constants.js';
import {
  createFactoryState, cellAt, placeMachine, placeBelt, removeAt, rotateBelt,
  canPlaceMachine, tickFactory, installedPower, previewEfficiency, resetShiftMetrics,
  validateFactoryState, factorySummary,
} from './sim/factory.js';
import {
  startCampaign, getShift, selectChoice, beginFactory, buyPowerUpgrade, finishShift,
  proceedFromReport, endingForState, getShiftModifiers, validateCampaignState,
  PHASE, markShiftStarted, remainingSeconds,
} from './sim/economy.js';
import { SHIFTS } from './content/shifts.js';
import { ENDINGS, END_META, ENDING_ORDER } from './content/endings.js';
import * as views from './ui/views.js';
import { ico } from './ui/icons.js';

// ── DOM 引用 ──────────────────────────────────────────────────────────────
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const els = {
  title: $('#title-screen'), brief: $('#brief-screen'), factory: $('#factory-screen'),
  report: $('#report-screen'), ending: $('#ending-screen'),
  titleCanvas: $('#title-canvas'), titleFallback: $('#title-fallback'),
  titleProgress: $('#title-progress'), titleSaveHint: $('#title-save-hint'),
  btnPrimary: $('#btn-primary'), btnPrimaryLabel: $('#btn-primary-label'), btnSecondary: $('#btn-secondary'),
  briefRoot: $('#brief-screen'), reportRoot: $('#report-screen'), endingRoot: $('#ending-screen'),
  modalRoot: $('#modal-root'), toastRoot: $('#toast-root'), boot: $('#boot-veil'),
  factoryCanvas: $('#factory-canvas'), factoryTop: $('#factory-top'), buildRail: $('#build-rail'),
  opsPanel: $('#ops-panel'), factoryViewTools: $('#factory-view-tools'), hoverTip: $('#hover-tip'),
  pauseChip: $('#pause-chip'), launchDock: $('#launch-dock'), factoryToast: $('#factory-toast'),
  factoryZoomVeil: $('#factory-zoom-veil'), grain: $('#grain'),
};
const screens = { title: els.title, brief: els.brief, factory: els.factory, report: els.report, ending: els.ending };
const screenForPhase = { [PHASE.BRIEF]: 'brief', [PHASE.FACTORY]: 'factory', [PHASE.REPORT]: 'report', [PHASE.ENDING]: 'ending' };

// ── 存档 / 元数据 ─────────────────────────────────────────────────────────
const SAVE_KEY = 'dingyue-save-v1';
const META_KEY = 'dingyue-meta-v1';
const SAVE_VERSION = 1;

function readJSON(key) {
  try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; }
}
function loadMeta() {
  const raw = readJSON(META_KEY);
  const out = { seenEndings: [], sound: true };
  if (raw && typeof raw === 'object') {
    if (Array.isArray(raw.seenEndings)) out.seenEndings = [...new Set(raw.seenEndings.filter((id) => ENDING_ORDER.includes(id)))];
    if (typeof raw.sound === 'boolean') out.sound = raw.sound;
  }
  return out;
}
function writeMeta() {
  try { localStorage.setItem(META_KEY, JSON.stringify({ seenEndings: meta.seenEndings, sound: meta.sound })); } catch { /* ignore */ }
}
function loadSave() {
  const raw = readJSON(SAVE_KEY);
  if (!raw || raw.version !== SAVE_VERSION || raw.phase === PHASE.ENDING) return null;
  try {
    const errs = validateCampaignState(raw);
    if (errs.length) return null;
    return raw;
  } catch { return null; }
}
function saveNow() {
  if (app.campaign && app.campaign.phase !== PHASE.ENDING) {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(app.campaign)); } catch { /* ignore */ }
  } else {
    try { localStorage.removeItem(SAVE_KEY); } catch { /* ignore */ }
  }
}

// ── 应用状态 ──────────────────────────────────────────────────────────────
const meta = loadMeta();
const audio = createAudio();
audio.setEnabled(meta.sound !== false);

const app = {
  screen: 'title',
  campaign: loadSave(),
  meta,
  ui: {
    tool: null, selected: null, hover: null, paused: false, timeScale: 1, opsOpen: false,
    soundOn: meta.sound !== false, codex: { section: 'system', entryId: null, query: '' },
  },
  titleScene: null, titleSceneFailed: false,
  factoryScene: null, factorySceneFailed: false,
  modal: null, confirmOpts: null, confirmAction: null, confirmCancel: null, modalReturnFocus: null, modalScroll: 0,
  drag: null, lastPointer: null,
  lastFrame: 0, lastHudAt: 0, lastSaveAt: 0,
  factoryToastTimer: 0, toastTimer: 0,
  settling: false, composing: false,
};

// ── 小工具 ────────────────────────────────────────────────────────────────
function prefersReduced() {
  try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
}
function fmtClock(sec) {
  sec = Math.max(0, Math.ceil(sec));
  return `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
}
function keyOf(t) { return `${t.x},${t.y}`; }
function sameTile(a, b) { return !!a && !!b && a.x === b.x && a.y === b.y; }
function adjacent(a, b) { return Math.abs(a.x - b.x) + Math.abs(a.y - b.y) === 1; }
function dirBetween(a, b) {
  for (let i = 0; i < DIRS.length; i++) if (a.x + DIRS[i].x === b.x && a.y + DIRS[i].y === b.y) return i;
  return -1;
}
function phaseLabel(phase) {
  return { brief: '班前简报', factory: '车间中', report: '回执待看', ending: '已终幕' }[phase] || '';
}
function orderStats(state) {
  const shift = getShift(state);
  const got = state.factory?.delivered || {};
  let need = 0, matched = 0, complete = true;
  for (const line of shift.order) {
    need += line.qty;
    matched += Math.min(got[line.item] || 0, line.qty);
    if ((got[line.item] || 0) < line.qty) complete = false;
  }
  return { need, matched, ratio: need ? matched / need : 1, complete };
}

// ── 屏幕切换 ──────────────────────────────────────────────────────────────
function stopFactoryVisuals() {
  app.factoryScene?.stop();
  audio.stopAmbient();
  hideHoverTip();
  hideFactoryToast();
  if (app.drag) { app.drag = null; app.factoryScene?.setPathPreview?.(null); }
}
function switchScreen(name) {
  for (const [key, el] of Object.entries(screens)) el.hidden = key !== name;
  document.body.dataset.screen = name;
  app.screen = name;
  if (name !== 'title') app.titleScene?.stop();
  if (name !== 'factory') stopFactoryVisuals();
  window.scrollTo(0, 0);
}

// ── 标题页 ────────────────────────────────────────────────────────────────
function ensureTitleScene() {
  if (app.titleScene || app.titleSceneFailed) return;
  try {
    app.titleScene = createTitleScene(els.titleCanvas, { reducedMotion: prefersReduced() });
  } catch (err) {
    app.titleSceneFailed = true;
    console.warn('[锭月] 标题 3D 场景不可用，改用 CSS 静态场景：', err?.message || err);
    els.titleCanvas.hidden = true;
    els.titleFallback.hidden = false;
  }
}
function startTitleScene() {
  ensureTitleScene();
  if (app.titleScene) {
    try { app.titleScene.resize?.(); app.titleScene.start(); } catch (err) { console.warn('[锭月] 标题 3D 启动失败：', err?.message || err); }
  }
}
function updateSoundUI() {
  const on = app.ui.soundOn !== false;
  for (const btn of $$('.btn-sound')) {
    btn.setAttribute('aria-pressed', String(on));
    const label = $('[data-sound-label]', btn);
    if (label) label.textContent = `声景 ${on ? '开' : '关'}`;
    const icon = $('.sound-ico', btn);
    if (icon) {
      if (icon.querySelector('.ico')) icon.innerHTML = ico(on ? 'soundOn' : 'soundOff', 17);
      else icon.textContent = on ? '◉' : '○';
    } else if (btn.classList.contains('f-icon-btn')) {
      btn.innerHTML = ico(on ? 'soundOn' : 'soundOff', 17);
    }
  }
}
function updateTitle() {
  const st = app.campaign;
  const resumable = !!st && st.phase !== PHASE.ENDING;
  if (resumable) {
    const sh = getShift(st);
    els.btnPrimaryLabel.textContent = `续签第 ${sh.no} 班 · ${sh.name}`;
    els.titleSaveHint.textContent = `存档 · 第 ${sh.no} 班 · ${phaseLabel(st.phase)} · ${st.cash} 焦`;
  } else {
    els.btnPrimaryLabel.textContent = '签下长班契';
    els.titleSaveHint.textContent = '班历七十三年 · 霜月';
  }
  els.btnSecondary.hidden = !resumable;
  els.titleProgress.textContent = `结局簿 ${meta.seenEndings.length} / 8`;
  updateSoundUI();
}
function showTitle({ keepCampaign = true } = {}) {
  if (!keepCampaign || app.campaign?.phase === PHASE.ENDING) app.campaign = null;
  if (app.modal) closeModal({ restoreFocus: false });
  switchScreen('title');
  updateTitle();
  startTitleScene();
}

function startNewCampaign() {
  app.campaign = startCampaign();
  app.ui.tool = null; app.ui.selected = null; app.ui.hover = null; app.ui.paused = false;
  app.ui.timeScale = 1; app.ui.opsOpen = false;
  app.ui.codex = { section: 'system', entryId: null, query: '' };
  app.drag = null; app.settling = false;
  saveNow();
  renderBrief(0);
}

// ── 班前简报 ──────────────────────────────────────────────────────────────
function renderBrief(scroll = 0) {
  const st = app.campaign;
  if (!st) return showTitle();
  switchScreen('brief');
  els.briefRoot.innerHTML = views.briefView(st, { soundOn: app.ui.soundOn });
  window.scrollTo(0, scroll);
  updateSoundUI();
}
function handleSelectChoice(choiceId) {
  const st = app.campaign;
  if (!st || st.phase !== PHASE.BRIEF) return;
  const r = selectChoice(st, choiceId);
  if (!r.ok) return toast(r.reason, 'warn');
  audio.unlock(); audio.select();
  saveNow();
  const sc = window.scrollY;
  renderBrief(sc);
  const btn = document.querySelector(`[data-choice-id="${CSS.escape(choiceId)}"]`);
  if (btn) btn.focus({ preventScroll: true });
}
function handleBeginShift() {
  const st = app.campaign;
  if (!st || st.phase !== PHASE.BRIEF) return;
  if (!st.choiceId) return toast('先在「班前抉择」里选一种做法。', 'warn');
  const r = beginFactory(st);
  if (!r.ok) return toast(r.reason, 'warn');
  saveNow();
  audio.unlock(); audio.click();
  mountFactory({ resume: false });
}

// ── 回执 ──────────────────────────────────────────────────────────────────
function renderReport() {
  const st = app.campaign;
  if (!st || !st.report) return showTitle();
  switchScreen('report');
  els.reportRoot.innerHTML = views.reportView(st, { soundOn: app.ui.soundOn });
  window.scrollTo(0, 0);
  updateSoundUI();
}
function handleNextShift() {
  const st = app.campaign;
  if (!st || st.phase !== PHASE.REPORT) return;
  audio.unlock(); audio.click();
  const p = proceedFromReport(st);
  if (!p.ok) return;
  if (p.ending) { saveNow(); renderEnding(p.endingId); return; }
  saveNow();
  app.ui.tool = null; app.ui.selected = null; app.ui.paused = false; app.ui.timeScale = 1; app.ui.opsOpen = false;
  renderBrief(0);
}

// ── 终幕 ──────────────────────────────────────────────────────────────────
function renderEnding(id = null) {
  const st = app.campaign;
  if (!st) return showTitle();
  const endingId = id && ENDINGS[id] ? id : endingForState(st);
  st.phase = PHASE.ENDING;
  st.endingId = endingId;
  if (!meta.seenEndings.includes(endingId)) {
    meta.seenEndings.push(endingId);
    meta.seenEndings = ENDING_ORDER.filter((x) => meta.seenEndings.includes(x));
    writeMeta();
  }
  saveNow(); // 清掉当前进行中的存档；结局簿在 meta 里
  switchScreen('ending');
  els.endingRoot.innerHTML = views.endingView(st, {
    endingId, seenEndings: meta.seenEndings, soundOn: app.ui.soundOn,
  });
  window.scrollTo(0, 0);
  updateSoundUI();
  audio.unlock(); audio.ending();
}

function handleReplay() {
  audio.unlock(); audio.click();
  if (app.modal) closeModal({ restoreFocus: false });
  startNewCampaign();
}

// ── 弹层 ──────────────────────────────────────────────────────────────────
function setScreensInert(v) {
  for (const el of Object.values(screens)) { try { el.inert = v; } catch { /* ignore */ } }
}
function openCodex(section = 'system', entryId = null) {
  if (!app.modal) {
    app.modalReturnFocus = document.activeElement;
    app.modalScroll = window.scrollY;
    document.body.classList.add('modal-open');
    setScreensInert(true);
  }
  app.modal = 'codex';
  app.ui.codex = { section, entryId, query: '' };
  renderModal({ focus: 'modal' });
  if (app.screen === 'factory') updateFactoryClockUI();
}
function openHow() {
  if (!app.modal) {
    app.modalReturnFocus = document.activeElement;
    app.modalScroll = window.scrollY;
    document.body.classList.add('modal-open');
    setScreensInert(true);
  }
  app.modal = 'how';
  renderModal({ focus: 'modal' });
  if (app.screen === 'factory') updateFactoryClockUI();
}
function openConfirm(opts) {
  if (!app.modal) {
    app.modalReturnFocus = document.activeElement;
    app.modalScroll = window.scrollY;
    document.body.classList.add('modal-open');
    setScreensInert(true);
  }
  app.modal = 'confirm';
  app.confirmOpts = opts;
  app.confirmAction = opts.onConfirm || null;
  app.confirmCancel = opts.onCancel || null;
  renderModal({ focus: opts.danger ? 'cancel' : 'ok' });
  if (app.screen === 'factory') updateFactoryClockUI();
}
function renderModal({ focus = 'modal', search = false } = {}) {
  const root = els.modalRoot;
  if (!app.modal) { root.innerHTML = ''; return; }
  if (app.modal === 'codex') {
    root.innerHTML = views.codexModalView({
      seenEndings: meta.seenEndings,
      codexSection: app.ui.codex.section,
      codexEntryId: app.ui.codex.entryId,
      codexQuery: app.ui.codex.query,
    });
    // 首次打开时 views 会解析默认词条（例如结局栏第一条已解锁）；把解析结果写回状态，后续原地换页才不会跳回首条
    const active = root.querySelector('.codex-index-item.is-active');
    const activeTab = root.querySelector('.codex-tab.is-active');
    if (activeTab) app.ui.codex.section = activeTab.dataset.section || app.ui.codex.section;
    if (active) app.ui.codex.entryId = active.dataset.entryId || null;
  } else if (app.modal === 'how') {
    root.innerHTML = views.howModalView({ soundOn: app.ui.soundOn });
  } else if (app.modal === 'confirm') {
    root.innerHTML = views.confirmModalView(app.confirmOpts || {});
  }
  requestAnimationFrame(() => {
    const modalEl = root.querySelector('.codex-modal, .how-modal, .confirm-modal');
    if (app.modal === 'codex' && search) {
      const inp = root.querySelector('#codex-search');
      if (inp) { inp.focus(); const n = inp.value.length; try { inp.setSelectionRange(n, n); } catch { /* ignore */ } return; }
    }
    if (app.modal === 'confirm' && focus === 'cancel') {
      const b = root.querySelector('[data-action="confirm-cancel"]'); if (b) { b.focus(); return; }
    }
    if (app.modal === 'confirm' && focus === 'ok') {
      const b = root.querySelector('[data-action="confirm-ok"]'); if (b) { b.focus(); return; }
    }
    if (modalEl) modalEl.focus({ preventScroll: true });
  });
}
/**
 * 厂志“原地换页”：只更新页签 / 左栏 / 正文与计数，不重建 .codex-modal。
 * 这样点击页签、词条、清空搜索时不会重播 modalIn 入场动画，也不丢列表滚动与搜索焦点。
 */
function refreshCodexModal({ source = 'entry', focusEntry = false, focusSearch = false } = {}) {
  if (app.modal !== 'codex') return false;
  const modal = els.modalRoot.querySelector('.codex-modal');
  if (!modal) { renderModal({ focus: 'modal' }); return false; }
  const ciScroll = modal.querySelector('.ci-scroll');
  const article = modal.querySelector('.codex-article');
  const input = modal.querySelector('#codex-search');
  const prevScroll = ciScroll ? ciScroll.scrollTop : 0;
  const parts = views.codexPatch({
    seenEndings: meta.seenEndings,
    codexSection: app.ui.codex.section,
    codexEntryId: app.ui.codex.entryId,
    codexQuery: app.ui.codex.query,
  });
  app.ui.codex.section = parts.sectionId;
  app.ui.codex.entryId = parts.entryId;

  for (const tab of modal.querySelectorAll('.codex-tab')) {
    const on = tab.dataset.section === parts.sectionId;
    tab.classList.toggle('is-active', on);
    tab.setAttribute('aria-selected', String(on));
  }
  const headingSmall = modal.querySelector('#codex-heading-small');
  if (headingSmall) headingSmall.textContent = parts.headingSmall;
  const index = modal.querySelector('.codex-index');
  if (index) index.setAttribute('aria-label', `${parts.sectionLabel}词条列表`);
  const ciLabel = modal.querySelector('.ci-label');
  if (ciLabel) ciLabel.textContent = parts.sectionLabel;
  const ciCount = modal.querySelector('.ci-count');
  if (ciCount) ciCount.textContent = `${parts.listCount} 条`;
  if (ciScroll) {
    ciScroll.innerHTML = parts.listHtml;
    ciScroll.scrollTop = source === 'entry' ? prevScroll : 0;
  }
  if (article) {
    article.innerHTML = parts.articleHtml;
    article.scrollTop = 0;
  }
  if (input && source !== 'search' && input.value !== parts.query) input.value = parts.query;

  if (focusEntry) {
    const active = modal.querySelector('.codex-index-item.is-active');
    if (active) { try { active.focus({ preventScroll: true }); } catch { /* ignore */ } }
  } else if (focusSearch && input) {
    try { input.focus(); const n = input.value.length; input.setSelectionRange(n, n); } catch { /* ignore */ }
  }
  return true;
}

function closeModal({ restoreFocus = true } = {}) {
  if (!app.modal) return;
  const modal = app.modal;
  app.modal = null; app.confirmOpts = null; app.confirmAction = null; app.confirmCancel = null;
  els.modalRoot.innerHTML = '';
  setScreensInert(false);
  document.body.classList.remove('modal-open');
  if (modal !== 'confirm') window.scrollTo(0, app.modalScroll || 0);
  else window.scrollTo(0, app.modalScroll || 0);
  const f = app.modalReturnFocus; app.modalReturnFocus = null;
  if (restoreFocus && f && f.isConnected) { try { f.focus({ preventScroll: true }); } catch { /* ignore */ } }
  if (app.screen === 'factory') updateFactoryClockUI();
}
function handleModalAction(action, el) {
  if (action === 'close-modal') { audio.click(); closeModal(); return true; }
  if (action === 'modal-backdrop') return true; // handled by click dispatcher only when target is the veil
  if (action === 'codex-section') {
    const section = el.dataset.section || 'system';
    if (app.ui.codex.section === section) { audio.click(); return true; }
    app.ui.codex.section = section;
    app.ui.codex.entryId = null;
    audio.click(); refreshCodexModal({ source: 'section' });
    return true;
  }
  if (action === 'codex-entry') {
    const entryId = el.dataset.entryId || null;
    if (app.ui.codex.entryId === entryId) { audio.click(); return true; }
    app.ui.codex.entryId = entryId;
    audio.click(); refreshCodexModal({ source: 'entry', focusEntry: true });
    return true;
  }
  if (action === 'codex-clear-search') {
    app.ui.codex.query = ''; app.ui.codex.entryId = null;
    refreshCodexModal({ source: 'clear', focusSearch: true });
    return true;
  }
  if (action === 'confirm-ok') {
    const fn = app.confirmAction;
    audio.unlock(); audio.click();
    closeModal({ restoreFocus: false });
    if (typeof fn === 'function') { try { fn(); } catch (err) { console.warn(err); } }
    return true;
  }
  if (action === 'confirm-cancel') {
    const fn = app.confirmCancel;
    audio.click(); closeModal({ restoreFocus: true });
    if (typeof fn === 'function') { try { fn(); } catch (err) { console.warn(err); } }
    return true;
  }
  if (action === 'open-codex') {
    // 从须知里翻到厂志
    app.ui.codex = { section: 'system', entryId: null, query: '' };
    app.modal = 'codex';
    renderModal({ focus: 'modal' });
    return true;
  }
  return false;
}

// ── 通知 / 工厂提示 ───────────────────────────────────────────────────────
function toast(msg, tone = '') {
  clearTimeout(app.toastTimer);
  els.toastRoot.innerHTML = '';
  const d = document.createElement('div');
  d.className = `toast ${tone ? `is-${tone}` : ''}`;
  d.textContent = msg;
  els.toastRoot.appendChild(d);
  app.toastTimer = setTimeout(() => { if (d.isConnected) d.remove(); }, 2600);
}
function factoryToast(msg, tone = '') {
  clearTimeout(app.factoryToastTimer);
  if (!els.factoryToast) return;
  els.factoryToast.textContent = msg;
  els.factoryToast.className = `factory-toast${tone ? ` is-${tone}` : ''}`;
  els.factoryToast.hidden = false;
  app.factoryToastTimer = setTimeout(() => { els.factoryToast.hidden = true; }, 2400);
}
function hideFactoryToast() {
  clearTimeout(app.factoryToastTimer);
  if (els.factoryToast) els.factoryToast.hidden = true;
}
function hideHoverTip() {
  if (els.hoverTip) els.hoverTip.hidden = true;
  app.ui.hover = null;
  app.factoryScene?.setHover?.(null);
}
function showHoverTip(clientX, clientY, text, tone = '') {
  if (!els.hoverTip) return;
  els.hoverTip.textContent = text;
  els.hoverTip.className = `hover-tip${tone ? ` is-${tone}` : ''}`;
  els.hoverTip.hidden = false;
  const w = 230;
  const left = Math.min(window.innerWidth - w, clientX + 14);
  const top = Math.min(window.innerHeight - 36, clientY + 16);
  els.hoverTip.style.left = `${Math.max(6, left)}px`;
  els.hoverTip.style.top = `${Math.max(6, top)}px`;
}

// ── 工厂场景 / 界面 ───────────────────────────────────────────────────────
function ensureFactoryScene() {
  if (app.factoryScene || app.factorySceneFailed) return;
  try {
    app.factoryScene = createFactoryScene(els.factoryCanvas, { reducedMotion: prefersReduced() });
  } catch (err) {
    app.factorySceneFailed = true;
    console.warn('[锭月] 3D 车间场景不可用：', err?.stack || err);
    factoryToast('3D 场景不可用：请使用支持 WebGL 的浏览器并刷新。', 'bad');
  }
}

function validPlacementKeys(tool) {
  const st = app.campaign; if (!st || !tool) return null;
  const f = st.factory; const keys = [];
  if (tool === 'demolish') {
    for (const c of f.cells) if (c.machine || c.belt) keys.push(keyOf(c));
    return keys;
  }
  if (tool === 'belt') {
    for (const c of f.cells) if (c.kind === 'ground' && !c.machine) keys.push(keyOf(c));
    return keys;
  }
  if (!MACHINES[tool]) return null;
  for (const c of f.cells) if (canPlaceMachine(f, tool, c.x, c.y).ok) keys.push(keyOf(c));
  return keys;
}
function syncSceneDecorations() {
  const s = app.factoryScene; if (!s) return;
  s.setSelected?.(app.ui.selected);
  s.setBuildHint?.(validPlacementKeys(app.ui.tool));
  s.setPathPreview?.(null);
  s.setHover?.(null);
}

function factoryTopHtml() {
  const st = app.campaign; const shift = getShift(st);
  const mods = getShiftModifiers(st); const installed = installedPower(st.factory);
  const complete = orderStats(st).complete;
  const clockState = !st.shiftStarted ? '待开工' : app.ui.paused ? '已暂停' : '走钟中';
  const stateCls = !st.shiftStarted ? '' : app.ui.paused ? ' is-paused' : ' is-running';
  const soundOn = app.ui.soundOn !== false;
  const rem = remainingSeconds(st);
  return `<div class="f-brand"><span class="brand-seal"><span class="brand-seal-glyph">锭</span></span><div><strong>三号车间</strong><small>第七码头 · 第 <b>${shift.no}</b> / 10 班</small></div></div>
    <div class="f-shift"><span class="eyebrow">SHIFT ${String(shift.no).padStart(2, '0')} / ${escSmall(shift.en)}</span><strong>${escSmall(shift.name)}</strong><small>${escSmall(shift.date)}</small></div>
    <div class="f-clock" id="f-clock"><div class="f-clock-top"><span>班钟 <small>SHIFT CLOCK</small></span><div><span class="f-clock-state${stateCls}" id="clock-state">${clockState}</span><button class="speed-btn" data-action="toggle-speed" id="speed-btn" title="切换班钟速度（1× / 2×）">${app.ui.timeScale === 1 ? '1×' : '2×'}</button></div></div><div class="f-clock-mid"><strong id="hud-time">${fmtClock(rem)}</strong><span>/ ${fmtClock(shift.duration)}</span></div><div class="f-clock-bar"><i id="hud-clock-fill" style="width:${Math.min(100, (st.factory.elapsed / shift.duration) * 100)}%"></i></div></div>
    <div class="f-econ"><div class="f-econ-item"><span>焦钞 / J</span><strong id="hud-cash">${st.cash}</strong></div><div class="f-econ-item${installed > mods.powerQuota ? ' is-over' : ''}" id="hud-power-wrap"><span>馈电 / kW</span><strong id="hud-power">${installed} / ${mods.powerQuota} <small>kW</small></strong></div></div>
    <div class="f-actions">
      <button class="f-icon-btn" data-action="go-title" title="回标题（自动保存）" aria-label="回标题（自动保存）">${ico('arrowLeft', 17)}</button>
      <button class="f-icon-btn" data-action="open-codex" title="厂志" aria-label="厂志">${ico('book', 17)}</button>
      <button class="f-icon-btn" data-action="open-how" title="班前须知" aria-label="班前须知">${ico('help', 17)}</button>
      <button class="f-icon-btn btn-sound" data-action="toggle-sound" aria-label="声景开关" aria-pressed="${soundOn}" title="声景开关">${ico(soundOn ? 'soundOn' : 'soundOff', 17)}</button>
      <button class="f-icon-btn" id="pause-btn" data-action="toggle-pause" title="开工 / 暂停（空格）" aria-label="开工或暂停">${ico(st.shiftStarted && !app.ui.paused ? 'pause' : 'play', 17)}</button>
      <button class="f-text-btn f-ops-toggle" data-action="toggle-ops" aria-expanded="${app.ui.opsOpen ? 'true' : 'false'}" aria-label="打开或收起班务台">${ico('ledger', 13)}<span>工单</span></button>
      <button class="f-text-btn f-finish-btn${complete ? ' is-ready' : ''}" data-action="request-finish">交班</button>
    </div>`;
}
function escSmall(v) { return String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

function renderViewTools() {
  if (!els.factoryViewTools) return;
  els.factoryViewTools.innerHTML = `<button class="f-icon-btn" data-action="camera-left" title="左转视角" aria-label="左转视角">${ico('camLeft', 16)}</button><button class="f-icon-btn" data-action="camera-reset" title="复位视角（R）" aria-label="复位视角">${ico('camReset', 16)}</button><button class="f-icon-btn" data-action="camera-right" title="右转视角" aria-label="右转视角">${ico('camRight', 16)}</button><button class="f-icon-btn" data-action="camera-in" title="放大" aria-label="放大">${ico('plus', 15)}</button><button class="f-icon-btn" data-action="camera-out" title="缩小" aria-label="缩小">${ico('minus', 15)}</button>`;
}
function renderLaunchDock() {
  const st = app.campaign; if (!st || !els.launchDock) return;
  if (st.shiftStarted) { els.launchDock.hidden = true; return; }
  els.launchDock.hidden = false;
  els.launchDock.innerHTML = `<div class="launch-copy"><span class="eyebrow">班钟未起 / CLOCK HELD</span><strong>先规划，再开工。</strong><span>班钟只在点下「开工」后走。现在可以装设备、铺传送带；交班前请先开工。</span></div><button class="btn btn-primary" data-action="start-shift">${ico('play', 16)} 开工 · 起钟</button>`;
}
function renderPauseChip() {
  const st = app.campaign; if (!st || !els.pauseChip) return;
  const show = st.shiftStarted && app.ui.paused;
  els.pauseChip.hidden = !show;
  if (show) els.pauseChip.innerHTML = `<span>班钟已停</span><button data-action="toggle-pause">继续开工</button><button data-action="open-how">速查</button>`;
}

function refreshFactoryUI() {
  const st = app.campaign;
  if (!st || st.phase !== PHASE.FACTORY || app.screen !== 'factory') return;
  els.factoryTop.innerHTML = factoryTopHtml();
  els.buildRail.innerHTML = views.buildRailHtml(st, app.ui);
  els.opsPanel.innerHTML = views.opsPanelHtml(st, app.ui);
  els.factory.classList.toggle('ops-open', !!app.ui.opsOpen);
  renderViewTools();
  renderLaunchDock();
  renderPauseChip();
  syncSceneDecorations();
  updateFactoryClockUI();
  updateFactoryHudLite();
  updateSoundUI();
  els.factoryCanvas.style.cursor = app.ui.tool === 'belt' ? 'crosshair' : app.ui.tool ? 'cell' : 'default';
}
function refreshOpsOnly() {
  const st = app.campaign;
  if (!st || st.phase !== PHASE.FACTORY || app.screen !== 'factory') return;
  els.opsPanel.innerHTML = views.opsPanelHtml(st, app.ui);
  const s = app.factoryScene; if (s) s.setSelected?.(app.ui.selected);
  updateFactoryHudLite();
}

function updateFactoryClockUI() {
  if (app.screen !== 'factory' || !app.campaign) return;
  const st = app.campaign; const shift = getShift(st);
  const elapsed = Math.min(shift.duration, st.factory.elapsed || 0);
  const remaining = Math.max(0, shift.duration - elapsed);
  const clock = $('#f-clock'); const timeEl = $('#hud-time'); const fill = $('#hud-clock-fill'); const label = $('#clock-state');
  if (clock) {
    let cls = 'f-clock';
    if (!st.shiftStarted) cls += '';
    else if (app.ui.paused) cls += ' is-paused';
    else if (remaining <= 30) cls += ' is-warning';
    clock.className = cls;
  }
  if (timeEl) timeEl.textContent = fmtClock(remaining);
  if (fill) fill.style.width = `${Math.min(100, (elapsed / shift.duration) * 100)}%`;
  if (label) {
    let text = '走钟中'; let cls = 'f-clock-state is-running';
    if (!st.shiftStarted) { text = '待开工'; cls = 'f-clock-state'; }
    else if (app.ui.paused) { text = '已暂停'; cls = 'f-clock-state is-paused'; }
    else if (app.modal) { text = '阅览中'; cls = 'f-clock-state is-paused'; }
    else if (remaining <= 0) { text = '已收班'; cls = 'f-clock-state is-over'; }
    label.textContent = text; label.className = cls;
  }
}

function updateFactoryHudLite() {
  if (app.screen !== 'factory' || !app.campaign) return;
  const st = app.campaign; const shift = getShift(st); const mods = getShiftModifiers(st);
  const installed = installedPower(st.factory);
  const got = st.factory.delivered || {};
  const cashEl = $('#hud-cash'); if (cashEl) cashEl.textContent = String(st.cash);
  const powerWrap = $('#hud-power-wrap'); const powerEl = $('#hud-power');
  if (powerEl) powerEl.innerHTML = `${installed} / ${mods.powerQuota} <small>kW</small>`;
  if (powerWrap) powerWrap.classList.toggle('is-over', installed > mods.powerQuota);
  if (els.opsPanel) {
    for (const line of shift.order) {
      const rows = $$('[data-order-item]', els.opsPanel).filter((r) => r.dataset.orderItem === line.item);
      for (const row of rows) {
        const g = got[line.item] || 0;
        const done = g >= line.qty;
        row.classList.toggle('is-done', done);
        const now = $('[data-order-now]', row); const fill = $('[data-order-fill]', row); const extraEl = $('[data-order-extra]', row);
        if (now) now.textContent = String(Math.min(g, line.qty));
        if (fill) fill.style.width = `${Math.min(100, Math.round(g / line.qty * 100))}%`;
        if (extraEl) { const ex = Math.max(0, g - line.qty); extraEl.hidden = ex <= 0; extraEl.textContent = ex > 0 ? `+${ex} 余货` : ''; }
      }
    }
    const tier = $('.ops-tier', els.opsPanel);
    if (tier) tier.textContent = orderStats(st).complete ? '已齐' : orderStats(st).matched > 0 ? '在交' : '待交';
  }
  const finishBtn = $('.f-finish-btn', els.factoryTop);
  if (finishBtn) finishBtn.classList.toggle('is-ready', orderStats(st).complete);
  if (app.factoryScene) {
    // 让场景知道已交付数量（出货闸标牌 / 闪光的计时由场景读 factory 自行处理）
  }
}

function mountFactory({ resume = false } = {}) {
  const st = app.campaign;
  if (!st) return showTitle();
  if (st.phase !== PHASE.FACTORY) {
    if (st.phase === PHASE.BRIEF) return renderBrief(0);
    if (st.phase === PHASE.REPORT) return renderReport();
    if (st.phase === PHASE.ENDING) return renderEnding(st.endingId);
  }
  app.ui.tool = null; app.ui.selected = null; app.ui.hover = null; app.ui.opsOpen = false;
  app.ui.timeScale = 1;
  app.ui.paused = resume && !!st.shiftStarted;
  app.drag = null; app.settling = false;
  if (app.modal) closeModal({ restoreFocus: false });
  switchScreen('factory');
  ensureFactoryScene();
  if (app.factoryScene) {
    try { app.factoryScene.bind(st.factory); app.factoryScene.resize?.(); app.factoryScene.start(); }
    catch (err) { console.warn('[锭月] 车间 3D 绑定失败：', err?.message || err); }
  }
  audio.startAmbient();
  refreshFactoryUI();
  requestAnimationFrame(() => { if (app.factoryScene) app.factoryScene.resize?.(); });
}
function leaveFactoryToTitle() {
  if (app.campaign) saveNow();
  app.ui.paused = false;
  app.ui.tool = null; app.ui.selected = null; app.ui.opsOpen = false;
  switchScreen('title');
  updateTitle();
  startTitleScene();
}

// ── 工具箱操作 ────────────────────────────────────────────────────────────
function selectTool(toolId) {
  const st = app.campaign; if (!st || st.phase !== PHASE.FACTORY) return;
  if (app.ui.tool === toolId) { cancelTool(); return; }
  app.ui.tool = toolId || null;
  app.ui.selected = null;
  app.ui.opsOpen = false;
  hideHoverTip();
  audio.unlock(); audio.click();
  refreshFactoryUI();
  if (app.lastPointer) updateHoverAt(app.lastPointer.x, app.lastPointer.y);
}
function cancelTool() {
  const st = app.campaign; if (!st) return;
  app.ui.tool = null; app.ui.selected = null;
  hideHoverTip();
  refreshFactoryUI();
}
function afterStructuralChange(msg = '', tone = '') {
  const st = app.campaign; if (!st) return;
  if (app.ui.selected) {
    const c = cellAt(st.factory, app.ui.selected.x, app.ui.selected.y);
    if (!c || (!c.machine && !c.belt && c.kind !== 'dock')) app.ui.selected = null;
  }
  app.factoryScene?.bind?.(st.factory);
  refreshFactoryUI();
  saveNow();
  if (msg) factoryToast(msg, tone);
}
function tryPlaceMachine(tile) {
  const st = app.campaign; const tool = app.ui.tool; const def = MACHINES[tool];
  if (!st || !def) return;
  const check = canPlaceMachine(st.factory, tool, tile.x, tile.y);
  if (!check.ok) { factoryToast(check.reason || '这里放不下', 'bad'); audio.unlock(); audio.error(); return; }
  if (st.cash < def.cost) { factoryToast(`焦钞不够：${def.name}要 ${def.cost} 焦，账上只有 ${st.cash}。`, 'bad'); audio.error(); return; }
  const r = placeMachine(st.factory, tool, tile.x, tile.y);
  if (!r.ok) { factoryToast(r.reason || '放不下', 'bad'); audio.error(); return; }
  st.cash -= r.cost;
  app.ui.selected = null;
  audio.unlock(); audio.place();
  afterStructuralChange(`已装 ${def.name} · −${r.cost} 焦`, 'ok');
}
function tryDemolish(tile) {
  const st = app.campaign; if (!st) return;
  const c = cellAt(st.factory, tile.x, tile.y);
  if (!c || (!c.machine && !c.belt)) { factoryToast('这里没有可拆的设备或传送带。', 'bad'); audio.error(); return; }
  const r = removeAt(st.factory, tile.x, tile.y);
  if (!r.ok) { factoryToast(r.reason || '拆不了', 'bad'); return; }
  st.cash += r.refund;
  app.ui.selected = null;
  audio.unlock(); audio.demolish();
  const lostNote = r.lost ? ` · 损失机内/带上 ${r.lost} 件料` : '';
  afterStructuralChange(`已拆 ${r.name || '设备'} · ${r.refund ? `返 ${r.refund} 焦` : '不返焦'}${lostNote}`, r.lost ? '' : 'ok');
}
function tryDemolishSelected() {
  if (app.ui.selected) tryDemolish({ ...app.ui.selected });
}
function rotateSelected() {
  if (!app.ui.selected) return;
  if (rotateBelt(app.campaign.factory, app.ui.selected.x, app.ui.selected.y, 1)) {
    audio.unlock(); audio.belt(1);
    afterStructuralChange('传送带已顺时针转向。', 'ok');
  }
}
function selectCell(tile) {
  const st = app.campaign; if (!st) return;
  const c = cellAt(st.factory, tile.x, tile.y);
  if (c && (c.machine || c.belt || c.kind === 'dock')) app.ui.selected = { x: tile.x, y: tile.y };
  else app.ui.selected = null;
  hideHoverTip();
  audio.unlock(); audio.click();
  refreshOpsOnly();
}

// ── 传送带路径规划 ────────────────────────────────────────────────────────
function extendPath(path, tile) {
  if (!path.length) return [tile];
  const last = path[path.length - 1];
  if (sameTile(tile, last)) return path;
  if (path.length > 1 && sameTile(tile, path[path.length - 2])) return path.slice(0, -1);
  if (adjacent(last, tile)) return [...path, { x: tile.x, y: tile.y }];
  // 快速拖动时在格子之间补一条 L 形（先横后纵；包含目标机器时也保留为终点）
  const out = path.map((p) => ({ x: p.x, y: p.y }));
  let cur = { x: last.x, y: last.y };
  let guard = 0;
  while ((cur.x !== tile.x || cur.y !== tile.y) && guard++ < 40) {
    let nx = cur.x, ny = cur.y;
    if (cur.x !== tile.x) nx += Math.sign(tile.x - cur.x); else ny += Math.sign(tile.y - cur.y);
    cur = { x: nx, y: ny };
    if (out.length > 1 && sameTile(cur, out[out.length - 2])) out.pop();
    else if (!sameTile(cur, out[out.length - 1])) out.push({ ...cur });
  }
  return out;
}
function failPlan(reason) { return { ok: false, reason, belts: [], cost: 0, newCount: 0, totalCells: 0 }; }
function planBeltPath(f, rawPath, cash) {
  if (!Array.isArray(rawPath) || !rawPath.length) return failPlan('从机器旁或空地按住，拖出一条带子。');
  const n = rawPath.length;
  const seen = new Set();
  const coords = [];
  for (let i = 0; i < n; i++) {
    const p = rawPath[i]; const c = cellAt(f, p.x, p.y);
    if (!c) return failPlan('超出车间主跨');
    const k = keyOf(p);
    if (seen.has(k)) return failPlan('带子不能绕回同一格。');
    seen.add(k);
    if (i > 0 && dirBetween(rawPath[i - 1], p) < 0) return failPlan('带子只能一格一格相连。');
    coords.push({ p, c });
  }
  if (n === 1) {
    const { p, c } = coords[0];
    if (c.machine || c.kind === 'dock') return failPlan('从机器或货闸上起手，请拖到下一格。');
    if (c.kind !== 'ground') return failPlan('矿点上不能铺传送带。');
    if (c.belt) return { ok: true, belts: [{ x: p.x, y: p.y, dir: (c.belt.dir + 1) % 4 }], cost: 0, newCount: 0, totalCells: 1, rotated: true, reason: '' };
    if (cash < 1) return failPlan('焦钞不够：铺一格带要 1 焦。');
    return { ok: true, belts: [{ x: p.x, y: p.y, dir: 0 }], cost: 1, newCount: 1, totalCells: 1, rotated: false, reason: '' };
  }
  for (let i = 0; i < n; i++) {
    const { c } = coords[i];
    const endpoint = i === 0 || i === n - 1;
    if (endpoint) {
      if (c.machine || c.kind === 'dock') continue;
      if (c.kind === 'ground') continue;
      return failPlan('矿点上不能铺传送带。');
    } else if (c.kind !== 'ground' || c.machine) {
      return failPlan(c.kind === 'dock' ? '带子不能从出货闸中间穿过。' : '带子不能从设备或矿点中间穿过。');
    }
  }
  const belts = [];
  let cost = 0, newCount = 0;
  for (let i = 0; i < n - 1; i++) {
    const { p, c } = coords[i];
    if (c.kind !== 'ground' || c.machine) continue; // 起点/终点机器跳过
    const dir = dirBetween(p, rawPath[i + 1]);
    if (dir < 0) return failPlan('路径不连续。');
    if (!c.belt) { cost++; newCount++; }
    belts.push({ x: p.x, y: p.y, dir });
  }
  const last = coords[n - 1];
  if (last.c.kind === 'ground' && !last.c.machine) {
    const dir = dirBetween(rawPath[n - 2], rawPath[n - 1]);
    if (dir < 0) return failPlan('路径不连续。');
    if (!last.c.belt) { cost++; newCount++; }
    belts.push({ x: last.p.x, y: last.p.y, dir });
  }
  if (!belts.length) return failPlan('需要至少一格传送带：机器不能直接贴着机器出料。');
  if (cash < cost) return failPlan(`焦钞不够：铺这段带要 ${cost} 焦，账上只有 ${cash}。`);
  return { ok: true, belts, cost, newCount, totalCells: belts.length, rotated: false, reason: '' };
}
function previewBeltPath(rawPath, plan) {
  if (plan.ok) return plan.belts.map((b) => ({ ...b, state: 'ok' }));
  const out = []; const seen = new Set();
  for (let i = 0; i < rawPath.length; i++) {
    const p = rawPath[i]; const c = cellAt(app.campaign.factory, p.x, p.y);
    if (!c || c.kind !== 'ground' || c.machine) continue;
    let dir = 0;
    if (i < rawPath.length - 1) dir = Math.max(0, dirBetween(p, rawPath[i + 1]));
    else if (i > 0) dir = Math.max(0, dirBetween(rawPath[i - 1], p));
    const k = keyOf(p); if (seen.has(k)) continue; seen.add(k);
    out.push({ x: p.x, y: p.y, dir, state: 'bad' });
  }
  return out;
}
function updateBeltPreview() {
  const drag = app.drag;
  if (!app.factoryScene) return;
  if (!drag || drag.mode !== 'belt') { app.factoryScene.setPathPreview(null); return; }
  const plan = planBeltPath(app.campaign.factory, drag.path, app.campaign.cash);
  app.factoryScene.setPathPreview(previewBeltPath(drag.path, plan));
}
function applyBeltPlan(plan) {
  const st = app.campaign;
  let actualCost = 0; let placed = 0; let updated = 0;
  for (const b of plan.belts) {
    const r = placeBelt(st.factory, b.x, b.y, b.dir);
    if (!r.ok) { factoryToast(r.reason || '这一段铺不了', 'bad'); audio.error(); break; }
    actualCost += r.cost; if (r.updated) updated++; else placed++;
  }
  if (actualCost > st.cash) actualCost = st.cash; // plan 已校验，这里只是防线
  st.cash -= actualCost;
  app.ui.selected = null;
  if (plan.rotated) {
    audio.belt(1); afterStructuralChange('传送带已转向（免费）。', 'ok');
  } else {
    audio.belt(plan.totalCells);
    afterStructuralChange(`已铺传送带 ${plan.totalCells} 格 · −${actualCost} 焦`, 'ok');
  }
}

// ── 画布输入 ──────────────────────────────────────────────────────────────
function tileAtEvent(e) {
  if (!app.factoryScene) return null;
  return app.factoryScene.tileAtClient(e.clientX, e.clientY);
}
function updateHoverAt(clientX, clientY) {
  if (!app.factoryScene || app.screen !== 'factory' || !app.campaign) return;
  app.lastPointer = { x: clientX, y: clientY };
  if (app.drag) return;
  const tile = app.factoryScene.tileAtClient(clientX, clientY);
  if (!tile) { hideHoverTip(); return; }
  const st = app.campaign; const c = cellAt(st.factory, tile.x, tile.y); const tool = app.ui.tool;
  let valid; let text = views.tileLabel(st, tile.x, tile.y);
  if (tool === 'demolish') {
    valid = !!(c?.machine || c?.belt);
    text = valid ? `拆除 ${c.machine ? MACHINES[c.machine.type].name : '传送带'}` : '这里没有可拆的结构';
  } else if (tool === 'belt') {
    valid = !!c && (c.kind === 'ground' || c.kind === 'dock' || !!c.machine);
    text = !c ? '' : c.kind === 'ice' || c.kind === 'sand' || c.kind === 'gas' ? '矿点上不能铺带' : c.machine ? '从这台机器拖出传送带' : c.kind === 'dock' ? '拖到出货闸上松手' : c.belt ? '拖过这里可改向 / 延伸' : '按住拖动铺带';
  } else if (tool && MACHINES[tool]) {
    const def = MACHINES[tool]; const chk = canPlaceMachine(st.factory, tool, tile.x, tile.y);
    valid = chk.ok && st.cash >= def.cost;
    text = chk.ok ? (st.cash >= def.cost ? `${def.name} · −${def.cost} 焦` : `焦钞不够：${def.name}要 ${def.cost} 焦`) : `${def.name}：${chk.reason}`;
  } else {
    valid = undefined;
    if (c?.machine) text = `${MACHINES[c.machine.type].name} · 点击查看`;
    else if (c?.belt) text = '传送带 · 点击查看';
    else if (c?.kind === 'dock') text = '出货闸 · 点击查看';
  }
  app.ui.hover = tile;
  app.factoryScene.setHover(tool ? { x: tile.x, y: tile.y, valid: !!valid } : { x: tile.x, y: tile.y });
  showHoverTip(clientX, clientY, text, tool ? (valid ? 'ok' : 'bad') : '');
}
function beginPointerCapture(e) {
  try { els.factoryCanvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
}
function onCanvasPointerDown(e) {
  if (!app.campaign || app.campaign.phase !== PHASE.FACTORY || app.modal) return;
  audio.unlock();
  try { els.factoryCanvas.focus({ preventScroll: true }); } catch { /* ignore */ }
  const tile = tileAtEvent(e);
  if (e.button === 2 || e.button === 1) {
    e.preventDefault(); beginPointerCapture(e);
    app.drag = { mode: 'orbit', pointerId: e.pointerId, lastX: e.clientX, lastY: e.clientY };
    hideHoverTip(); app.factoryScene?.setHover?.(null);
    return;
  }
  if (e.button !== 0) return;
  if (app.ui.tool === 'belt') {
    if (!tile) return;
    e.preventDefault(); beginPointerCapture(e);
    app.drag = { mode: 'belt', pointerId: e.pointerId, path: [{ x: tile.x, y: tile.y }] };
    hideHoverTip(); app.factoryScene?.setHover?.(null);
    updateBeltPreview();
    return;
  }
  if (!tile) { app.ui.selected = null; app.factoryScene?.setSelected?.(null); refreshOpsOnly(); return; }
  if (app.ui.tool === 'demolish') { e.preventDefault(); tryDemolish(tile); return; }
  if (app.ui.tool) { e.preventDefault(); tryPlaceMachine(tile); return; }
  e.preventDefault(); beginPointerCapture(e);
  app.drag = { mode: 'inspect', pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, lastX: e.clientX, lastY: e.clientY, tile };
  hideHoverTip(); app.factoryScene?.setHover?.(null);
}
function onCanvasPointerMove(e) {
  if (!app.campaign || app.campaign.phase !== PHASE.FACTORY) return;
  const drag = app.drag;
  if (!drag) { updateHoverAt(e.clientX, e.clientY); return; }
  if (drag.mode === 'belt') {
    e.preventDefault();
    const tile = tileAtEvent(e);
    if (tile) {
      const np = extendPath(drag.path, tile);
      if (np !== drag.path) { drag.path = np; updateBeltPreview(); }
    }
    return;
  }
  if (drag.mode === 'inspect') {
    const d = Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY);
    if (d < 5) return;
    drag.mode = 'orbit'; drag.lastX = e.clientX; drag.lastY = e.clientY;
    hideHoverTip(); app.factoryScene?.setHover?.(null);
    return;
  }
  if (drag.mode === 'orbit') {
    const dx = e.clientX - drag.lastX; const dy = e.clientY - drag.lastY;
    drag.lastX = e.clientX; drag.lastY = e.clientY;
    if (dx || dy) app.factoryScene?.orbitBy?.(dx, dy);
  }
}
function onCanvasPointerUp(e) {
  const drag = app.drag;
  if (!drag) { if (app.screen === 'factory') updateHoverAt(e.clientX, e.clientY); return; }
  try { els.factoryCanvas.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
  if (drag.mode === 'belt') {
    const tile = tileAtEvent(e);
    if (tile) drag.path = extendPath(drag.path, tile);
    const plan = planBeltPath(app.campaign.factory, drag.path, app.campaign.cash);
    app.drag = null; app.factoryScene?.setPathPreview?.(null);
    if (!plan.ok) { factoryToast(plan.reason || '这段带子铺不了。', 'bad'); audio.error(); }
    else applyBeltPlan(plan);
    return;
  }
  app.drag = null;
  if (drag.mode === 'inspect') selectCell(drag.tile);
}
function onCanvasPointerCancel() {
  if (app.drag) {
    app.drag = null;
    app.factoryScene?.setPathPreview?.(null);
    hideHoverTip();
  }
}
function onCanvasPointerLeave() {
  if (!app.drag) hideHoverTip();
}
function onCanvasWheel(e) {
  if (!app.campaign || app.campaign.phase !== PHASE.FACTORY) return;
  e.preventDefault();
  app.factoryScene?.zoomBy?.(e.deltaY);
  hideHoverTip();
}

// ── 开工 / 暂停 / 交班 ───────────────────────────────────────────────────
function startShift() {
  const st = app.campaign;
  if (!st || st.phase !== PHASE.FACTORY || st.shiftStarted) return;
  markShiftStarted(st);
  app.ui.paused = false;
  audio.unlock(); audio.start();
  saveNow();
  refreshFactoryUI();
  factoryToast('班钟起走。交齐工单，点「交班」落印。', 'ok');
}
function togglePause() {
  const st = app.campaign;
  if (!st || st.phase !== PHASE.FACTORY) return;
  if (!st.shiftStarted) { startShift(); return; }
  app.ui.paused = !app.ui.paused;
  audio.unlock(); audio.click();
  saveNow();
  refreshFactoryUI();
  if (app.ui.paused) factoryToast('班钟已停。可以继续规划；按空格或点「继续」恢复。', '');
  else factoryToast('班钟继续。', 'ok');
}
function requestFinish() {
  const st = app.campaign;
  if (!st || st.phase !== PHASE.FACTORY) return;
  audio.unlock(); audio.click();
  const os = orderStats(st); const shift = getShift(st);
  if (!st.shiftStarted) {
    openConfirm({
      kicker: '尚未开工', title: '还没起钟，就要交班？',
      bodyHtml: `<p>本班班钟还没开始走，货也没交，只会按<strong>严重短交</strong>结算：拿不到酬金，还会扣信约、班盟与景气。</p><p>想先做点货？选「再想想」，按<strong>开工 · 起钟</strong>再回来。</p>`,
      confirmLabel: '仍要交班', cancelLabel: '再想想', danger: true,
      onConfirm: () => finishShiftAndShowReport(),
    });
    return;
  }
  if (os.complete) {
    openConfirm({
      kicker: '本班工单已齐', title: '现在交班，落印？',
      bodyHtml: `<p>${shift.order.map((l) => `${ESC(ITEMS[l.item].name)} × ${l.qty}`).join('、')} 都已交进出货闸。现在交班按<strong>足额</strong>结算；设备、带子与机器内物料留到下一班。</p><p>也可以继续开机，多交的货会按当日牌价算余货。</p>`,
      confirmLabel: '交班 · 落印', cancelLabel: '继续当班',
      onConfirm: () => finishShiftAndShowReport(),
    });
  } else {
    const pct = Math.round(os.ratio * 100);
    openConfirm({
      kicker: '工单尚未交齐', title: `现在按短交结算？`,
      bodyHtml: `<p>本班已交 <strong>${os.matched} / ${os.need}</strong> 件（${pct}%）。现在交班，酬金按已交比例打八折结算，并按缺口扣一笔短交违约金；时局也会记下这次短交。</p><p>如果不急，选「继续当班」。班钟只剩 <strong>${fmtClock(remainingSeconds(st))}</strong>。</p>`,
      confirmLabel: '仍然交班', cancelLabel: '继续当班', danger: true,
      onConfirm: () => finishShiftAndShowReport(),
    });
  }
}
function ESC(s) { return String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function finishShiftAndShowReport(auto = false) {
  const st = app.campaign;
  if (!st || st.phase !== PHASE.FACTORY || app.settling) return;
  app.settling = true;
  const shift = getShift(st);
  if (st.factory.elapsed > shift.duration) st.factory.elapsed = shift.duration;
  app.ui.tool = null; app.ui.selected = null; app.ui.paused = false; app.ui.opsOpen = false; app.drag = null;
  try {
    finishShift(st);
  } catch (err) {
    console.error('[锭月] 交班结算异常：', err);
    app.settling = false; factoryToast('结算出现异常，请刷新页面重试。', 'bad');
    return;
  }
  app.settling = false;
  saveNow();
  const rep = st.report;
  audio.finish(!!rep?.fulfilled && !rep?.bankrupt);
  renderReport();
  if (auto) toast('班钟归零，已自动交班。', 'warn');
}
function autoFinishIfNeeded() {
  const st = app.campaign;
  if (!st || st.phase !== PHASE.FACTORY || app.settling) return;
  const shift = getShift(st);
  if (st.factory.elapsed >= shift.duration - 1e-9) {
    st.factory.elapsed = shift.duration;
    finishShiftAndShowReport(true);
  }
}

// ── 主循环 ────────────────────────────────────────────────────────────────
function frame(ts) {
  requestAnimationFrame(frame);
  const now = ts || performance.now();
  const dt = app.lastFrame ? Math.min(0.08, Math.max(0, (now - app.lastFrame) / 1000)) : 0;
  app.lastFrame = now;
  if (app.screen !== 'factory' || !app.campaign || app.modal) {
    if (app.screen === 'factory') updateFactoryClockUI();
    return;
  }
  const st = app.campaign;
  if (st.phase !== PHASE.FACTORY) return;
  if (st.shiftStarted && !app.ui.paused && !document.hidden) {
    const mods = getShiftModifiers(st);
    tickFactory(st.factory, dt * app.ui.timeScale, { speedMul: mods.speedMul, powerQuota: mods.powerQuota });
    updateFactoryClockUI();
    if (now - app.lastHudAt > 150) { app.lastHudAt = now; updateFactoryHudLite(); }
    if (now - app.lastSaveAt > 3200) { app.lastSaveAt = now; saveNow(); }
    autoFinishIfNeeded();
  } else {
    updateFactoryClockUI();
  }
}

// ── 主要动作分发 ──────────────────────────────────────────────────────────
function handleAction(action, el, e) {
  switch (action) {
    case 'start-or-continue': {
      audio.unlock(); audio.click();
      if (app.campaign && app.campaign.phase !== PHASE.ENDING) {
        const st = app.campaign;
        if (st.phase === PHASE.BRIEF) renderBrief(0);
        else if (st.phase === PHASE.FACTORY) mountFactory({ resume: true });
        else if (st.phase === PHASE.REPORT) renderReport();
        else if (st.phase === PHASE.ENDING) renderEnding(st.endingId);
      } else {
        startNewCampaign();
      }
      return true;
    }
    case 'new-game': {
      audio.unlock(); audio.click();
      if (app.campaign && app.campaign.phase !== PHASE.ENDING) {
        const sh = getShift(app.campaign);
        openConfirm({
          kicker: '重开一炉', title: '把这张长班契撕掉，重签一张？',
          bodyHtml: `<p>当前是<strong>第 ${sh.no} 班 · ${ESC(sh.name)}</strong>，现金 ${app.campaign.cash} 焦。重开会覆盖这份存档；已解锁的结局簿会保留。</p>`,
          confirmLabel: '重开一炉', cancelLabel: '继续这张长班契', danger: true,
          onConfirm: () => startNewCampaign(),
        });
      } else startNewCampaign();
      return true;
    }
    case 'go-title': {
      audio.click();
      if (app.campaign && app.campaign.phase === PHASE.FACTORY) { audio.click(); leaveFactoryToTitle(); }
      else showTitle({ keepCampaign: true });
      return true;
    }
    case 'open-codex': {
      audio.click();
      let section = 'system'; let entry = null;
      if (app.screen === 'ending') { section = 'endings'; entry = app.campaign?.endingId || null; }
      openCodex(section, entry);
      return true;
    }
    case 'open-how': audio.click(); openHow(); return true;
    case 'toggle-sound': toggleSound(); return true;
    case 'select-choice': if (el.dataset.choiceId) handleSelectChoice(el.dataset.choiceId); return true;
    case 'begin-shift': handleBeginShift(); return true;
    case 'buy-power': handleBuyPower(); return true;
    case 'next-shift': handleNextShift(); return true;
    case 'replay': handleReplay(); return true;
    case 'select-tool': if (el.dataset.tool) selectTool(el.dataset.tool); return true;
    case 'start-shift': audio.unlock(); startShift(); return true;
    case 'toggle-pause': togglePause(); return true;
    case 'toggle-speed': {
      app.ui.timeScale = app.ui.timeScale === 1 ? 2 : 1;
      audio.click();
      const b = $('#speed-btn'); if (b) b.textContent = `${app.ui.timeScale}×`;
      return true;
    }
    case 'request-finish': requestFinish(); return true;
    case 'toggle-ops': {
      app.ui.opsOpen = !app.ui.opsOpen;
      audio.click();
      els.factory.classList.toggle('ops-open', !!app.ui.opsOpen);
      const btn = $('.f-ops-toggle', els.factoryTop); if (btn) btn.setAttribute('aria-expanded', String(!!app.ui.opsOpen));
      if (app.ui.opsOpen) { const closeBtn = $('.ops-mobile-close', els.opsPanel); closeBtn?.focus({ preventScroll: true }); }
      return true;
    }
    case 'close-ops': {
      app.ui.opsOpen = false;
      els.factory.classList.remove('ops-open');
      const btn = $('.f-ops-toggle', els.factoryTop); if (btn) btn.setAttribute('aria-expanded', 'false');
      return true;
    }
    case 'cancel-tool': cancelTool(); return true;
    case 'inspect-clear': app.ui.selected = null; hideHoverTip(); refreshOpsOnly(); audio.click(); return true;
    case 'demolish-selected': tryDemolishSelected(); return true;
    case 'rotate-selected': rotateSelected(); return true;
    case 'camera-left': app.factoryScene?.orbitBy?.(70, 0); return true;
    case 'camera-right': app.factoryScene?.orbitBy?.(-70, 0); return true;
    case 'camera-reset': app.factoryScene?.resetCamera?.(); return true;
    case 'camera-in': app.factoryScene?.zoomBy?.(-160); return true;
    case 'camera-out': app.factoryScene?.zoomBy?.(160); return true;
    default: return false;
  }
}
function handleBuyPower() {
  const st = app.campaign; if (!st) return;
  if (![PHASE.BRIEF, PHASE.FACTORY].includes(st.phase)) return;
  const r = buyPowerUpgrade(st);
  if (!r.ok) { if (app.screen === 'factory') factoryToast(r.reason, 'bad'); else toast(r.reason, 'warn'); audio.error(); return; }
  audio.unlock(); audio.place();
  saveNow();
  if (app.screen === 'brief') {
    const sc = window.scrollY; renderBrief(sc);
    toast(`馈电增容 +${r.kw} kW · 已付 ${r.cost} 焦`, 'ok');
  } else if (app.screen === 'factory') {
    refreshFactoryUI();
    factoryToast(`馈电增容 +${r.kw} kW · 已付 ${r.cost} 焦；本班额度 ${getShiftModifiers(st).powerQuota} kW`, 'ok');
  }
}
function toggleSound() {
  app.ui.soundOn = !app.ui.soundOn;
  meta.sound = app.ui.soundOn;
  writeMeta();
  audio.setEnabled(app.ui.soundOn);
  if (app.ui.soundOn) {
    audio.unlock();
    if (app.screen === 'factory') audio.startAmbient();
    audio.select();
  }
  updateSoundUI();
}

// ── 事件接线 ──────────────────────────────────────────────────────────────
function onClick(e) {
  const el = e.target.closest?.('[data-action]');
  if (!el) return;
  const action = el.dataset.action;
  if (action === 'modal-backdrop') {
    if (e.target === el) { audio.click(); closeModal(); }
    return;
  }
  // 弹层内的动作单独走
  if (app.modal) {
    if (handleModalAction(action, el)) return;
    // 允许弹层中少数全局动作（例如从须知的页脚点开厂志已被上面处理；其它仍可走全局）
  }
  try { handleAction(action, el, e); } catch (err) { console.error('[锭月] 操作失败：', err); toast('操作出了点问题，请再试一次。', 'bad'); }
}
function onInput(e) {
  if (e.target?.id === 'codex-search' && app.modal === 'codex') {
    if (app.composing) return;
    app.ui.codex.query = e.target.value;
    refreshCodexModal({ source: 'search' });
  }
}
function onKeyDown(e) {
  if (e.key === 'Tab' && app.modal) { trapFocus(e); return; }
  if (e.key === 'Escape' || e.key === 'Esc') {
    if (app.modal) { e.preventDefault(); closeModal(); return; }
    if (app.screen === 'factory' && app.campaign?.phase === PHASE.FACTORY) {
      if (app.drag) { app.drag = null; app.factoryScene?.setPathPreview?.(null); return; }
      if (app.ui.tool) { e.preventDefault(); cancelTool(); return; }
      if (app.ui.opsOpen) { e.preventDefault(); handleAction('close-ops', null, e); return; }
      if (app.campaign.shiftStarted) { e.preventDefault(); togglePause(); return; }
    }
    return;
  }
  const tag = (e.target?.tagName || '').toLowerCase();
  const editable = tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable;
  if (editable) return;
  if (app.screen === 'factory' && app.campaign?.phase === PHASE.FACTORY && !app.modal) {
    if (e.code === 'Space') {
      const buttonish = e.target?.closest?.('button, a, [role="button"]');
      if (buttonish) return;
      e.preventDefault();
      if (!app.campaign.shiftStarted) startShift(); else togglePause();
      return;
    }
    if (e.key === 'r' || e.key === 'R') { app.factoryScene?.resetCamera?.(); return; }
  }
}
function trapFocus(e) {
  const root = els.modalRoot.querySelector('.codex-modal, .how-modal, .confirm-modal');
  if (!root) return;
  const items = $$('button:not([disabled]), input:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])', root).filter((el) => el.offsetParent !== null || el === document.activeElement);
  if (!items.length) return;
  const first = items[0], last = items[items.length - 1];
  if (e.shiftKey) {
    if (document.activeElement === first || !root.contains(document.activeElement)) { e.preventDefault(); last.focus(); }
  } else if (document.activeElement === last || !root.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
}

function onFirstGesture() {
  audio.unlock();
  if (app.screen === 'factory' && app.ui.soundOn) audio.startAmbient();
}
function onResize() {
  try { app.titleScene?.resize?.(); } catch { /* ignore */ }
  try { app.factoryScene?.resize?.(); } catch { /* ignore */ }
}
function bindEvents() {
  document.addEventListener('click', onClick);
  document.addEventListener('input', onInput);
  document.addEventListener('keydown', onKeyDown);
  document.addEventListener('compositionstart', () => { app.composing = true; });
  document.addEventListener('compositionend', (e) => {
    app.composing = false;
    if (e.target?.id === 'codex-search' && app.modal === 'codex') {
      app.ui.codex.query = e.target.value; refreshCodexModal({ source: 'search' });
    }
  });
  window.addEventListener('pointerdown', onFirstGesture, { capture: true, passive: true });
  window.addEventListener('keydown', onFirstGesture, { capture: true, passive: true });
  window.addEventListener('resize', onResize);
  window.addEventListener('pagehide', () => saveNow());
  window.addEventListener('beforeunload', () => saveNow());
  document.addEventListener('visibilitychange', () => { if (document.hidden) saveNow(); });
  const cv = els.factoryCanvas;
  cv.addEventListener('pointerdown', onCanvasPointerDown);
  cv.addEventListener('pointermove', onCanvasPointerMove);
  cv.addEventListener('pointerup', onCanvasPointerUp);
  cv.addEventListener('pointercancel', onCanvasPointerCancel);
  cv.addEventListener('pointerleave', onCanvasPointerLeave);
  cv.addEventListener('wheel', onCanvasWheel, { passive: false });
  cv.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (app.drag?.mode === 'belt') { app.drag = null; app.factoryScene?.setPathPreview?.(null); }
  });
  if (els.factoryZoomVeil) els.factoryZoomVeil.dataset.action = 'close-ops';
}

// ── 调试 / QA 钩子（只供验收与截屏，不是玩法依赖） ─────────────────────────
function exposeDebug() {
  window.__DINGYUE__ = {
    get screen() { return app.screen; },
    getState() { return app.campaign; },
    getUi() { return { ...app.ui, codex: { ...app.ui.codex } }; },
    getMeta() { return { ...meta, seenEndings: [...meta.seenEndings] }; },
    getTitleScene() { return app.titleScene; },
    getFactoryScene() { return app.factoryScene; },
    getApp() { return app; },
    getAudio() { return audio; },
    tileToClient(x, y) { return app.factoryScene?.tileToClient?.(x, y) || null; },
    tileAtClient(x, y) { return app.factoryScene?.tileAtClient?.(x, y) || null; },
    getCameraInfo() { return app.factoryScene?.getCameraInfo?.() || null; },
    orderStats() { return app.campaign ? orderStats(app.campaign) : null; },
    /** QA 快捷：把当前工单交到给定完成比例（默认 100%）。真实生产与结算仍走同一套 finishShift。 */
    debugFillOrder(ratio = 1) {
      const st = app.campaign; if (!st || st.phase !== PHASE.FACTORY) return false;
      const shift = getShift(st);
      for (const line of shift.order) st.factory.delivered[line.item] = Math.max(0, Math.min(line.qty, Math.floor(line.qty * ratio)));
      refreshFactoryUI(); saveNow(); return true;
    },
    /** QA / 截屏快捷：直接搭建参考单线（13 机 26 带、41 kW）。free=false 时按实际造价与增容扣款。 */
    debugBuildReferenceLine({ free = true, powerExtra = 2 } = {}) {
      const st = app.campaign; if (!st || st.phase !== PHASE.FACTORY) return false;
      const machines = [
        ['icewell', 0, 1], ['cracker', 2, 1], ['winder', 4, 1], ['arc', 4, 5], ['press', 7, 3],
        ['assembler', 10, 4], ['arc', 7, 5], ['sandwell', 4, 8], ['sandwell', 7, 8],
        ['icewell', 9, 8], ['cracker', 9, 6], ['mixer', 11, 6], ['gaswell', 11, 8],
      ];
      const belts = [
        [1, 1, 0], [3, 1, 0], [5, 1, 0], [6, 1, 0], [7, 1, 0], [8, 1, 0], [9, 1, 0], [10, 1, 1], [10, 2, 1], [10, 3, 1],
        [4, 7, 3], [4, 6, 3], [4, 4, 3], [4, 3, 3], [4, 2, 3], [7, 7, 3], [7, 6, 3], [7, 4, 3],
        [8, 3, 0], [9, 3, 1], [9, 4, 0], [11, 4, 0], [9, 7, 3], [10, 6, 0], [11, 7, 3], [11, 5, 3],
      ];
      let total = 0;
      for (const [type, x, y] of machines) { const r = placeMachine(st.factory, type, x, y); if (r.ok) total += r.cost; }
      for (const [x, y, dir] of belts) { const r = placeBelt(st.factory, x, y, dir); if (r.ok) total += r.cost; }
      if (free) { st.powerExtra = Math.min(6, Math.max(st.powerExtra, powerExtra)); }
      else { st.cash -= total; st.powerExtra = Math.min(6, Math.max(st.powerExtra, powerExtra)); }
      app.ui.selected = null;
      app.factoryScene?.bind?.(st.factory);
      refreshFactoryUI(); saveNow();
      return { total, machines: machines.length, belts: belts.length };
    },
    /** QA / 截屏快捷：直接推进指定秒数的车间物理（仍走同一 tickFactory；不跳过规则）。 */
    debugAdvance(seconds = 10) {
      const st = app.campaign; if (!st || st.phase !== PHASE.FACTORY) return null;
      let remain = Math.max(0, Math.min(60, Number(seconds) || 0));
      const mods = getShiftModifiers(st);
      while (remain > 1e-9) {
        const d = Math.min(0.05, remain);
        tickFactory(st.factory, d, { speedMul: mods.speedMul, powerQuota: mods.powerQuota });
        remain -= d;
      }
      refreshFactoryUI(); saveNow();
      return { elapsed: st.factory.elapsed, delivered: { ...st.factory.delivered } };
    },
    debugSetTool(tool) { selectTool(tool); },
    debugForceFinish() { if (app.campaign?.phase === PHASE.FACTORY) { finishShiftAndShowReport(false); return true; } return false; },
  };
}

// ── 启动 ──────────────────────────────────────────────────────────────────
function boot() {
  bindEvents();
  if (app.campaign) app.ui.paused = true;
  switchScreen('title');
  updateTitle();
  startTitleScene();
  requestAnimationFrame(frame);
  exposeDebug();
  setTimeout(() => { els.boot?.classList.add('is-done'); setTimeout(() => { if (els.boot?.parentNode === document.body) els.boot.remove(); }, 700); }, 260);
}

boot();
