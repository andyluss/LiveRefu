// 赤蕤 · 野潮 —— 应用控制器：界面状态机、存档、潮讯/潮议/落潮、跑酷接线
import { TitlePlanet } from './ui/planet.js';
import { ParkourGame } from './game/parkour.js';
import { Codex } from './ui/codex.js';
import { Soundscape } from './audio/soundscape.js';
import * as V from './ui/views.js';
import { icon } from './ui/icons.js';
import { courseFor } from './game/routes.js';
import {
  SAVE_KEY, ENDINGS_KEY, SETTINGS_KEY, createState,
  cloneState, metricStatus, METRIC_MAP, FACTION_MAP, formatSigned,
} from './sim/model.js';
import {
  JOBS, ROUTES, COUNCILS, getJob, jobsForDay, getCouncil, computeGrade,
  completeDelivery, abandonDelivery, resolveCouncil, startNewGame, validateState,
} from './sim/engine.js';
import { ENDING_ORDER, ENDINGS, endingFor, endingDetails, getEnding } from './sim/ending.js';
import { ECHOES } from './content/echoes.js';
import { DAYS, dayInfo } from './content/days.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const esc = V.esc;

const app = {
  screen: 'title',
  state: null,
  modal: null,
  currentJob: null,
  reportData: null,
  reportTimer: 0,
  finishHandled: false,
  timeoutHandled: false,
  councilBefore: null,
  councilResult: null,
  game: null,
  gameFailed: false,
  planet: null,
  audio: null,
  settings: { sound: true, seenIntro: false },
  seenEndings: new Set(),
  booted: false,
};

// ————————————————————————————————————————————————————————————
// 本地存档 / 设置
// ————————————————————————————————————————————————————————————
function readJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch { return fallback; }
}
function writeJSON(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
}
function loadState() {
  const raw = readJSON(SAVE_KEY, null);
  if (!raw || typeof raw !== 'object') return null;
  try {
    const base = createState();
    const s = {
      ...base, ...raw,
      metrics: { ...base.metrics, ...(raw.metrics || {}) },
      trust: { ...base.trust, ...(raw.trust || {}) },
      flags: Array.isArray(raw.flags) ? raw.flags : [],
      history: Array.isArray(raw.history) ? raw.history : [],
      councilLog: Array.isArray(raw.councilLog) ? raw.councilLog : [],
      echoes: Array.isArray(raw.echoes) ? raw.echoes : [],
      dew: Number.isFinite(raw.dew) ? raw.dew : 0,
    };
    if (!['dispatch', 'council', 'ending'].includes(s.phase)) return null;
    if (validateState(s).length) return null;
    return s;
  } catch { return null; }
}
function saveState() {
  if (!app.state) return;
  writeJSON(SAVE_KEY, app.state);
}
function clearSavedState() {
  try { localStorage.removeItem(SAVE_KEY); } catch {}
}
function loadSettings() {
  const raw = readJSON(SETTINGS_KEY, null);
  if (raw && typeof raw === 'object') {
    app.settings = { sound: raw.sound !== false, seenIntro: !!raw.seenIntro };
  }
}
function saveSettings() { writeJSON(SETTINGS_KEY, app.settings); }
function loadSeenEndings() {
  const raw = readJSON(ENDINGS_KEY, []);
  app.seenEndings = new Set(Array.isArray(raw) ? raw.filter((x) => ENDING_ORDER.includes(x)) : []);
}
function saveSeenEndings() { writeJSON(ENDINGS_KEY, [...app.seenEndings]); }

// ————————————————————————————————————————————————————————————
// Toasts / 屏幕切换 / 声音 UI
// ————————————————————————————————————————————————————————————
function toast(text, tone = '', ms = 2600) {
  const root = $('#toast-root');
  if (!root) return;
  const el = document.createElement('div');
  el.className = `toast ${tone}`;
  el.textContent = text;
  root.appendChild(el);
  while (root.children.length > 4) root.firstElementChild.remove();
  setTimeout(() => { try { el.remove(); } catch {} }, ms + 500);
}
function flashScreen(cls = 'flash-on') {
  const el = $('#game-flash');
  if (!el) return;
  el.classList.add(cls);
  setTimeout(() => el.classList.remove(cls), 130);
}
function updateSoundUI() {
  const on = app.settings.sound !== false;
  $$('.btn-sound').forEach((b) => b.setAttribute('aria-pressed', String(on)));
  $$('[data-sound-label]').forEach((el) => { el.textContent = on ? '声景 开' : '声景 关'; });
  $$('.btn-sound').forEach((b) => {
    const svg = b.querySelector('svg');
    if (svg) svg.outerHTML = icon(on ? 'soundOn' : 'soundOff', b.classList.contains('nav-btn') ? 16 : 18);
  });
}
function setScreen(name) {
  app.screen = name;
  document.body.dataset.screen = name;
  const showPlanet = name === 'title' || name === 'ending';
  if (app.planet?.ready) {
    if (showPlanet) app.planet.resize();
    app.planet.setActive(showPlanet);
    if (name === 'title') app.planet.setMood('default');
    $('#planet-fallback').hidden = true;
  } else {
    $('#planet-fallback').hidden = !showPlanet;
  }
  if (!showPlanet) {
    // 停掉标题星球的动画；game 的循环由 begin/stop 自己控制
  }
}

function updateTitle() {
  const btn = $('#btn-primary');
  const sec = $('#btn-secondary');
  if (!btn || !sec) return;
  if (app.state) {
    let label = '续跑';
    if (app.state.phase === 'ending') {
      const e = getEnding(app.state.endingId || endingFor(app.state));
      label = `回望落潮 · ${e.title}`;
    } else if (app.state.phase === 'council') {
      label = '续跑 · 入夜潮议';
    } else {
      label = `续跑 · 第${['一', '二', '三', '四', '五', '六', '七'][Math.min(6, Math.max(0, app.state.day - 1))]}潮`;
    }
    btn.innerHTML = `<span>${esc(label)}</span>${icon('arrowRight', 18)}`;
    sec.hidden = false;
    sec.innerHTML = `${icon('restart', 16)} 重新启程`;
  } else {
    btn.innerHTML = `<span>启程 · 第一潮</span>${icon('arrowRight', 18)}`;
    sec.hidden = true;
  }
  updateSoundUI();
}

// ————————————————————————————————————————————————————————————
// 弹层：普通弹层、暂停、潮议、图志
// ————————————————————————————————————————————————————————————
function setRawModal(html, meta) {
  const root = $('#modal-root');
  root.innerHTML = html;
  app.modal = meta;
  try { root.querySelector('.modal-x, .choice-card, .btn-primary')?.focus({ preventScroll: true }); } catch {}
}
function openModal(kind, data = {}) {
  const state = app.state;
  let html = '';
  let meta = { type: kind, closable: true, backdropClose: false };

  if (kind === 'intro') {
    html = `<div class="modal-layer" data-layer="1">${V.introHTML()}</div>`;
    meta = { type: 'intro', closable: true, backdropClose: true };
  } else if (kind === 'briefing') {
    const job = data.job || getJob(data.jobId);
    if (!job) return;
    html = `<div class="modal-layer" data-layer="1">${V.briefingHTML(job, ROUTES[job.route], state.day)}</div>`;
    meta = { type: 'briefing', closable: true, backdropClose: true, jobId: job.id };
  } else if (kind === 'how') {
    html = `<div class="modal-layer" data-layer="1">${V.howHTML()}</div>`;
    meta = { type: 'how', closable: true, backdropClose: true };
  } else if (kind === 'tides') {
    html = `<div class="modal-layer" data-layer="1">${V.tidesHTML(state)}</div>`;
    meta = { type: 'tides', closable: true, backdropClose: true };
  } else if (kind === 'menu') {
    html = `<div class="modal-layer" data-layer="1">${V.menuHTML(state)}</div>`;
    meta = { type: 'menu', closable: true, backdropClose: true };
  } else if (kind === 'touchNotice') {
    const job = data.job || app.currentJob;
    html = `<div class="modal-layer" data-layer="1">${V.touchNoticeHTML(job)}</div>`;
    meta = { type: 'touchNotice', closable: true, backdropClose: true, jobId: job.id };
  } else if (kind === 'confirmNewGame') {
    html = `<div class="modal-layer" data-layer="1">${V.confirmHTML({ title: '重新启程？', body: '这会清空当前这一季的七潮、潮势与选择，从第一潮重新开始。图志与已见过的落潮会留下。', yesLabel: '清空本季 · 从第一潮重来', action: 'confirm-new-game', tone: 'danger', cancelAction: 'close-modal' })}</div>`;
    meta = { type: 'confirm', closable: true };
  } else if (kind === 'confirmAbandon') {
    html = `<div class="modal-layer" data-layer="1">${V.confirmHTML({ title: '放弃这封信？', body: '信没送到，夜照样会来：风誉 −4，委托方信任 −2，裂痕 +1。信会留在邮囊里，不退回。', yesLabel: '弃信入夜 · 去听潮议', action: 'confirm-abandon', tone: 'danger', cancelAction: 'back-to-pause', jobId: app.currentJob?.id })}</div>`;
    meta = { type: 'confirm', closable: true, returnTo: 'pause' };
  } else if (kind === 'confirmQuit') {
    html = `<div class="modal-layer" data-layer="1">${V.confirmHTML({ title: '带着信回标题？', body: '这一潮还没送达，回去之后可以从清晨的潮讯重新挑信；跑了一半的潮钟不会保留。', yesLabel: '回标题 · 稍后再跑', action: 'confirm-quit-title', tone: 'info', cancelAction: 'back-to-pause' })}</div>`;
    meta = { type: 'confirm', closable: true, returnTo: 'pause' };
  } else if (kind === 'pause') {
    const job = app.currentJob;
    html = `<div class="modal-layer" data-layer="1">${V.pauseHTML(job, job ? ROUTES[job.route] : null)}</div>`;
    meta = { type: 'pause', closable: true };
  } else if (kind === 'fail') {
    const job = data.job || app.currentJob;
    html = `<div class="modal-layer" data-layer="1">${V.failHTML(job, ROUTES[job.route])}</div>`;
    meta = { type: 'fail', closable: false, jobId: job.id };
  } else if (kind === 'report') {
    html = `<div class="modal-layer" data-layer="1">${V.reportHTML(data)}</div>`;
    meta = { type: 'report', closable: false };
  } else if (kind === 'council') {
    const council = getCouncil(state.day);
    const job = state.chosenJobId ? getJob(state.chosenJobId) : app.currentJob;
    html = V.councilHTML(state, council, job);
    meta = { type: 'council', closable: false };
  } else if (kind === 'councilResult') {
    html = V.councilResultHTML(data.res, data.council, data.before);
    meta = { type: 'councilResult', closable: false };
  } else {
    return;
  }
  $('#modal-root').innerHTML = html;
  app.modal = meta;
  const root = $('#modal-root');
  try { root.querySelector('.modal-x, .choice-card, .btn-primary')?.focus({ preventScroll: true }); } catch {}
  const layer = root.querySelector('.modal-layer');
  if (layer) layer.scrollTop = 0;
  updateSoundUI();
}

function closeModal() {
  const m = app.modal;
  if (!m) return;
  if (m.type === 'codex') { m.instance?.close(); return; }
  if (['report', 'council', 'councilResult', 'fail'].includes(m.type)) return;
  const was = m.type;
  const returnTo = m.returnTo || null;
  app.modal = null;
  $('#modal-root').innerHTML = '';
  if (returnTo === 'pause' && app.screen === 'game' && app.game?.active) {
    app.audio.play('uiClose');
    openPauseAgain();
    return;
  }
  if (was === 'pause' && app.screen === 'game' && app.game?.active) {
    app.game.setPaused(false);
    app.audio.play('uiClose');
  } else if (['briefing', 'how', 'tides', 'menu', 'intro'].includes(was)) {
    app.audio.play('uiClose');
    if (was === 'intro') updateTitle();
  }
}

function closeCodex() {
  const m = app.modal;
  if (m?.type === 'codex') {
    try { m.instance?.destroy(); } catch {}
  }
  app.modal = null;
  $('#modal-root').innerHTML = '';
  app.audio.play('uiClose');
}

function openCodex(tab = 'chapters', data = null) {
  app.audio.play('uiOpen');
  app.modal = null;
  const instance = new Codex({
    container: $('#modal-root'),
    echoIds: app.state?.echoes || [],
    seenEndings: [...app.seenEndings],
    state: app.state,
    onClose: () => closeCodex(),
  });
  instance.open(tab, data);
  app.modal = { type: 'codex', instance, closable: true };
}

// ————————————————————————————————————————————————————————————
// 标题 / 开始 / 调度
// ————————————————————————————————————————————————————————————
function newSeason({ intro = false } = {}) {
  app.state = startNewGame();
  app.currentJob = null;
  app.reportData = null;
  app.councilBefore = null;
  app.councilResult = null;
  app.finishHandled = false;
  app.timeoutHandled = false;
  saveState();
  updateTitle();
  if (intro && !app.settings.seenIntro) {
    setScreen('title');
    updateTitle();
    app.audio.setMood('title');
    openModal('intro');
  } else {
    app.settings.seenIntro = true;
    saveSettings();
    goDispatch();
  }
}

function resumeSaved() {
  if (!app.state) return;
  const s = app.state;
  if (s.phase === 'ending') return goEnding();
  if (s.phase === 'council') {
    setScreen('dispatch');
    renderDispatch();
    openCouncil();
    return;
  }
  goDispatch();
}

function goDispatch() {
  if (!app.state) return;
  closeModalIfAny();
  if (app.screen === 'game' && app.game) app.game.stop();
  app.currentJob = null;
  app.finishHandled = false;
  app.timeoutHandled = false;
  setScreen('dispatch');
  renderDispatch();
  app.audio.setMood('dispatch');
  saveState();
  window.scrollTo(0, 0);
}

function closeModalIfAny() {
  if (!app.modal) return;
  if (app.modal.type === 'codex') { try { app.modal.instance?.destroy(); } catch {} }
  app.modal = null;
  $('#modal-root').innerHTML = '';
}

function renderDispatch() {
  const host = $('#dispatch-screen');
  if (!host || !app.state) return;
  const jobs = jobsForDay(app.state.day);
  host.innerHTML = V.dispatchHTML(app.state, { jobs, routeInfos: ROUTES });
  updateSoundUI();
}

function openBriefing(jobId) {
  const job = getJob(jobId);
  if (!job) return;
  app.audio.play('uiOpen');
  openModal('briefing', { job });
}

function openTides() { openModal('tides'); }
function openHow() { openModal('how'); }
function openMenu() { openModal('menu'); }

// ————————————————————————————————————————————————————————————
// 跑酷
// ————————————————————————————————————————————————————————————
function ensureGame() {
  if (app.game) return app.game;
  if (app.gameFailed) return null;
  try {
    app.game = new ParkourGame($('#game-canvas'), { auto: false });
    return app.game;
  } catch (err) {
    console.warn('WebGL game init failed:', err);
    app.gameFailed = true;
    return null;
  }
}

function prepareHud(job) {
  const info = ROUTES[job.route];
  const course = courseFor(job.route);
  const day = dayInfo(app.state.day);
  $('#hud-day').textContent = `第${['一', '二', '三', '四', '五', '六', '七'][app.state.day - 1]}潮 · ${day.name}`;
  $('#hud-job-title').textContent = job.title;
  $('#hud-job-route').textContent = `${info.name} → ${job.to}`;
  $('#hud-limit').textContent = V.fmtTime(job.limit, false);
  $('#hud-time').textContent = V.fmtTime(job.limit, false);
  $('#hud-time-fill').style.width = '100%';
  $('#hud-dew').textContent = '0';
  $('#hud-echo').textContent = '0';
  $('#hud-hint').textContent = '按 W 启程 · 或先拖动画面看看这棵树';
  $('#hud-ready').classList.remove('is-hidden');
  $('#echo-toast').hidden = true;
  $('#game-screen').classList.remove('is-fast');
  $('#hud-clock').classList.remove('is-warning', 'is-urgent');
  $('#hud-checkpoints').innerHTML = course.checkpoints.map((cp, i) => `<div class="cp-dot" data-i="${i}"><i></i><span>${i + 1} · ${esc(cp.label)}</span></div>`).join('');
  $('#hud-cp-text').textContent = `0 / ${course.checkpoints.length}`;
  updateSoundUI();
}

function isTouchLike() {
  try {
    const coarse = window.matchMedia?.('(pointer: coarse)')?.matches;
    return innerWidth <= 720 || (coarse && !window.matchMedia?.('(any-pointer: fine)')?.matches);
  } catch { return innerWidth <= 720; }
}

function runSurrogate(jobId) {
  const job = getJob(jobId);
  if (!job || !app.state) return;
  closeModalIfAny();
  app.currentJob = job;
  app.finishHandled = false;
  app.timeoutHandled = false;
  app.reportData = null;
  app.councilResult = null;
  app.councilBefore = null;
  setScreen('game');
  prepareHud(job);
  $('#hud-ready').classList.add('is-hidden');
  $('#hud-hint').textContent = '信鸥小铅叼着信，贴着树冠飞远了……';
  app.audio.setMood(job.route);
  toast('小铅替你跑这一趟：按 B 级结算，稍等它把信送到。', 'warn', 2600);
  setTimeout(() => {
    handleRunFinish({ time: Math.round(job.par * 1.2), dew: 0, falls: 0, echoIds: [] });
  }, 900);
}

function beginRun(jobId) {
  const job = getJob(jobId);
  if (!job || !app.state) return;
  app.currentJob = job;
  app.finishHandled = false;
  app.timeoutHandled = false;
  app.reportData = null;
  app.councilResult = null;
  app.councilBefore = null;
  app.audio.play('uiOpen');
  closeModalIfAny();
  setScreen('game');
  prepareHud(job);
  app.audio.setMood(job.route);
  let game = null;
  try { game = ensureGame(); } catch (e) { game = null; }
  if (!game) {
    simulateWithoutWebGL(job);
    return;
  }
  game.begin(job.route, {
    limit: job.limit,
    onEvent: handleGameEvent,
    onFrame: handleGameFrame,
    onFinish: handleRunFinish,
    onTimeout: handleRunTimeout,
    onPauseRequest: () => { if (!app.modal) pauseGame(); },
    onSfx: (name) => app.audio.play(name),
  });
  // 让 HUD 有一个即时值
  handleGameFrame(game.getHudState());
}

function simulateWithoutWebGL(job) {
  toast('这台设备没有开 WebGL：让信鸥小铅替你跑这一趟（按 B 级结算）。', 'warn', 5200);
  setTimeout(() => {
    const result = { time: Math.round(job.par * 1.1), dew: 0, falls: 0, echoIds: [] };
    handleRunFinish(result);
  }, 700);
}

function handleGameEvent(ev) {
  switch (ev.type) {
    case 'start':
      $('#hud-ready').classList.add('is-hidden');
      app.audio.play('start');
      break;
    case 'dew':
      $('#hud-dew').textContent = String(ev.count);
      break;
    case 'echo': {
      const e = ECHOES[ev.id];
      if (!e) break;
      $('#hud-echo').textContent = '1';
      showEchoToast(e);
      flashScreen();
      break;
    }
    case 'checkpoint':
      toast(`信标 · ${ev.label || ''} 已点亮（${ev.index}/${ev.total}）${ev.index >= ev.total ? ' · 终点之门亮了' : ''}`, 'good', 2500);
      break;
    case 'finishLocked':
      toast(`还差 ${ev.need} 座信标。沿潮径再往前，别让风铃空着。`, 'warn', 2300);
      break;
    case 'fall':
      flashScreen();
      toast('落水了——潮水把你送回上一座信标。', 'warn', 2200);
      break;
    case 'respawn':
      flashScreen();
      break;
    case 'manualRespawn':
      toast('已回到最近点亮的信标。', 'warn', 1800);
      break;
    case 'finish':
      break;
    default: break;
  }
}

function showEchoToast(e) {
  const el = $('#echo-toast');
  if (!el) return;
  el.innerHTML = `<div class="et-kicker">${icon('spark', 13)} 回声 ${e.index} · ${esc(e.place)}</div><h4>${esc(e.title)}</h4><p>${esc(e.text[0])}</p><small>${esc(e.subtitle)} · 已收进图志，跑完这一趟可读全文。</small>`;
  el.hidden = false;
  clearTimeout(showEchoToast.t);
  showEchoToast.t = setTimeout(() => { el.hidden = true; }, 6200);
}

function setText(el, text) {
  if (el && el.textContent !== text) el.textContent = text;
}

function handleGameFrame(h) {
  if (!h) return;
  const remaining = Math.max(0, h.limit - h.time);
  setText($('#hud-time'), V.fmtTime(remaining));
  const fill = $('#hud-time-fill');
  if (fill) fill.style.width = `${Math.max(0, Math.min(100, (remaining / h.limit) * 100))}%`;
  const clock = $('#hud-clock');
  if (clock) {
    clock.classList.toggle('is-warning', remaining <= 45 && remaining > 18);
    clock.classList.toggle('is-urgent', remaining <= 18);
  }
  setText($('#hud-hint'), h.hint || '');
  setText($('#hud-dew'), String(h.dew));
  setText($('#hud-echo'), String(h.echoCount));
  setText($('#hud-cp-text'), `${h.nextCheckpoint} / ${h.totalCheckpoints}`);
  const ready = $('#hud-ready');
  if (ready) ready.classList.toggle('is-hidden', !!h.started || !!h.finished || !!h.timedOut);
  const dots = $$('#hud-checkpoints .cp-dot');
  dots.forEach((d, i) => {
    d.classList.toggle('done', i < h.nextCheckpoint);
    d.classList.toggle('now', i === h.nextCheckpoint && !h.finished);
  });
  const dash = $('#hud-dash');
  if (dash) {
    dash.classList.toggle('cooling', !h.dashReady);
    const i = dash.querySelector('.dash-track i');
    if (i) i.style.width = `${h.dashReady ? 100 : Math.max(0, 100 - Math.min(1, h.dashCooldown / 0.86) * 100)}%`;
  }
  $('#game-screen')?.classList.toggle('is-fast', !!(h.gliding || h.swing));
  if (h.timedOut) $('#hud-ready')?.classList.add('is-hidden');
}

function handleRunFinish(result) {
  if (app.finishHandled || !app.currentJob || !app.state) return;
  app.finishHandled = true;
  const job = app.currentJob;
  const info = ROUTES[job.route];
  let delivery;
  try {
    delivery = completeDelivery(app.state, job, result);
  } catch (err) {
    console.error('completeDelivery failed', err);
    toast('结算时出了点小问题，先回潮讯。', 'bad');
    app.finishHandled = false;
    return;
  }
  app.state = delivery.state;
  saveState();
  app.reportData = {
    job, info, grade: delivery.grade,
    time: result.time, dew: result.dew, falls: result.falls,
    echoIds: result.echoIds || [], newEchoes: delivery.newEchoes,
    delivery, state: app.state,
  };
  app.audio.setMood('ending');
  app.audio.play('finish');
  $('#echo-toast').hidden = true;
  $('#hud-ready').classList.add('is-hidden');
  clearTimeout(app.reportTimer);
  app.reportTimer = setTimeout(() => {
    if (app.screen === 'game' && app.finishHandled && app.state?.phase === 'council') {
      openModal('report', app.reportData);
    }
  }, 900);
}

function handleRunTimeout(result) {
  if (app.timeoutHandled || app.finishHandled) return;
  app.timeoutHandled = true;
  app.audio.play('finishLocked');
  $('#hud-ready').classList.add('is-hidden');
  openModal('fail', { job: app.currentJob });
}

function pauseGame() {
  if (app.screen !== 'game' || !app.game?.active || app.game.paused) return;
  if (app.finishHandled || app.timeoutHandled) return;
  app.game.setPaused(true);
  app.audio.play('uiOpen');
  openModal('pause');
}

function openPauseAgain() {
  if (app.screen === 'game' && app.game?.active) {
    app.game.setPaused(true);
    openModal('pause');
  }
}

function resumeRun() {
  closeModal();
  app.audio.play('ui');
}

function respawnRun() {
  app.modal = null;
  $('#modal-root').innerHTML = '';
  app.game?.setPaused(false);
  if (app.game?.active && app.game.started) {
    app.game.controller.manualRespawn();
    app.game._onRespawn({ manual: true });
  }
  app.audio.play('ui');
}

function restartRun() {
  app.modal = null;
  $('#modal-root').innerHTML = '';
  const job = app.currentJob;
  if (!job || !app.game) return;
  app.finishHandled = false;
  app.timeoutHandled = false;
  app.reportData = null;
  clearTimeout(app.reportTimer);
  app.game.restart();
  prepareHud(job);
  app.audio.setMood(job.route);
  app.audio.play('start');
}

function retryRun() {
  restartRun();
}

function abandonCurrent({ fromFail = false } = {}) {
  const job = app.currentJob;
  if (!job || !app.state) return;
  clearTimeout(app.reportTimer);
  const pen = abandonDelivery(app.state, job, fromFail ? 'timeout' : 'abandon');
  app.state = pen.state;
  saveState();
  app.finishHandled = true;
  app.timeoutHandled = true;
  $('#modal-root').innerHTML = '';
  app.modal = null;
  if (app.game) { app.game.setPaused(false); app.game.stop(); }
  app.audio.setMood('ending');
  app.audio.play('fall');
  toast('信没送到，夜照样来了。风誉 −4，委托方信任 −2，裂痕 +1。', 'bad', 3600);
  openCouncil();
}

function quitToTitleFromRun() {
  clearTimeout(app.reportTimer);
  app.modal = null;
  $('#modal-root').innerHTML = '';
  if (app.game) app.game.stop();
  // 回标题时，清晨的潮讯进度还在：本潮尚未送达
  saveState();
  goTitle();
}

// ————————————————————————————————————————————————————————————
// 潮议 / 落潮
// ————————————————————————————————————————————————————————————
function openCouncil() {
  if (!app.state) return;
  const council = getCouncil(app.state.day);
  if (!council) return;
  app.councilBefore = cloneState(app.state);
  app.audio.play('uiOpen');
  openModal('council');
  const panel = $('#modal-root .council-panel');
  if (panel) panel.scrollTop = 0;
}

function chooseCouncil(choiceId) {
  if (!app.state || !app.councilBefore) return;
  const before = app.councilBefore;
  const council = getCouncil(before.day);
  let res;
  try { res = resolveCouncil(cloneState(before), council, choiceId); }
  catch (err) { console.error(err); toast('潮议出了岔子。', 'bad'); return; }
  app.state = res.state;
  app.councilResult = res;
  if (res.endingId) {
    app.seenEndings.add(res.endingId);
    saveSeenEndings();
  }
  saveState();
  app.audio.play('choice');
  openModal('councilResult', { res, council, before });
  const panel = $('#modal-root .result-panel');
  if (panel) panel.scrollTop = 0;
}

function councilContinue() {
  const res = app.councilResult;
  if (!res) return;
  app.modal = null;
  $('#modal-root').innerHTML = '';
  app.councilResult = null;
  app.councilBefore = null;
  if (app.state.phase === 'ending') {
    goEnding();
  } else {
    goDispatch();
  }
}

function goEnding() {
  if (!app.state) return;
  const endingId = app.state.endingId || endingFor(app.state);
  app.state.endingId = endingId;
  app.state.phase = 'ending';
  app.seenEndings.add(endingId);
  saveSeenEndings();
  saveState();
  const ending = getEnding(endingId);
  const details = endingDetails(app.state, endingId);
  const html = V.endingHTML({ ending, state: app.state, details, unlockedCount: app.seenEndings.size, seenEndings: [...app.seenEndings] });
  $('#ending-screen').innerHTML = html;
  closeModalIfAny();
  setScreen('ending');
  if (app.planet?.ready) { app.planet.setMood(ending.tone); app.planet.resize(); app.planet.setActive(true); }
  app.audio.setMood('ending');
  app.audio.play('dawn');
  window.scrollTo(0, 0);
}

function goTitle() {
  closeModalIfAny();
  if (app.screen === 'game' && app.game?.active) app.game.stop();
  setScreen('title');
  updateTitle();
  app.audio.setMood('title');
  window.scrollTo(0, 0);
}

// ————————————————————————————————————————————————————————————
// 全局事件
// ————————————————————————————————————————————————————————————
function handleClick(e) {
  const el = e.target.closest('[data-action]');
  if (!el) {
    if (e.target.classList?.contains('modal-layer') && app.modal && app.modal.backdropClose) closeModal();
    return;
  }
  const action = el.dataset.action;
  switch (action) {
    case 'start-or-continue':
      if (app.state) resumeSaved();
      else newSeason({ intro: true });
      break;
    case 'new-game':
      openModal('confirmNewGame');
      break;
    case 'confirm-new-game':
      closeModalIfAny();
      newSeason({ intro: false });
      break;
    case 'open-codex': {
      const fromMenu = app.modal?.type === 'menu';
      if (fromMenu) closeModalIfAny();
      const tab = el.dataset.tab || 'chapters';
      const data = tab === 'endings' ? app.state?.endingId : null;
      openCodex(tab, data);
      break;
    }
    case 'open-how':
      if (app.modal?.type !== 'how') { closeModalIfAny(); openHow(); }
      break;
    case 'open-tides':
      if (app.modal?.type !== 'tides') { closeModalIfAny(); openTides(); }
      break;
    case 'open-menu':
      if (!app.modal) openMenu();
      break;
    case 'open-pause':
      pauseGame();
      break;
    case 'toggle-sound':
      app.settings.sound = !app.settings.sound;
      saveSettings();
      app.audio.setEnabled(app.settings.sound);
      if (app.settings.sound) { app.audio.unlock(); app.audio.play('ui'); }
      updateSoundUI();
      break;
    case 'close-modal':
      closeModal();
      break;
    case 'backdrop-close':
      closeModal();
      break;
    case 'choose-job':
      openBriefing(el.dataset.job);
      break;
    case 'launch-run': {
      const jb = getJob(el.dataset.job);
      if (jb && isTouchLike() && el.dataset.force !== '1') { closeModalIfAny(); openModal('touchNotice', { job: jb }); }
      else beginRun(el.dataset.job);
      break;
    }
    case 'launch-run-force':
      beginRun(el.dataset.job);
      break;
    case 'surrogate-run':
      runSurrogate(el.dataset.job);
      break;
    case 'intro-go':
      app.settings.seenIntro = true;
      saveSettings();
      closeModal();
      goDispatch();
      break;
    case 'go-council':
      app.modal = null;
      $('#modal-root').innerHTML = '';
      openCouncil();
      break;
    case 'choose-council':
      chooseCouncil(el.dataset.choice);
      break;
    case 'council-continue':
      councilContinue();
      break;
    case 'resume-run':
      resumeRun();
      break;
    case 'respawn-run':
      respawnRun();
      break;
    case 'restart-run':
      restartRun();
      break;
    case 'ask-abandon':
      openModal('confirmAbandon');
      break;
    case 'back-to-pause':
      app.modal = null;
      $('#modal-root').innerHTML = '';
      openPauseAgain();
      break;
    case 'confirm-abandon':
      abandonCurrent({ fromFail: false });
      break;
    case 'confirm-abandon-fail':
      abandonCurrent({ fromFail: true });
      break;
    case 'ask-quit-title':
      openModal('confirmQuit');
      break;
    case 'confirm-quit-title':
      quitToTitleFromRun();
      break;
    case 'retry-run':
      retryRun();
      break;
    case 'menu-title':
      closeModalIfAny();
      goTitle();
      break;
    case 'menu-new-game':
      openModal('confirmNewGame');
      break;
    case 'title':
      goTitle();
      break;
    case 'ending-replay':
      newSeason({ intro: false });
      break;
    default:
      break;
  }
}

function handleKeydown(e) {
  const inField = !!e.target.closest?.('input, textarea, select');
  if (e.key === 'Escape') {
    if (app.modal?.type === 'codex') { e.preventDefault(); app.modal.instance?.close(); return; }
    if (app.modal) {
      e.preventDefault();
      if (app.modal.closable !== false) closeModal();
      return;
    }
    if (app.screen === 'game' && app.game?.active && !app.game.paused) {
      e.preventDefault();
      pauseGame();
    }
    return;
  }
  if (e.code === 'KeyP' && !inField) {
    if (app.modal?.type === 'pause') { e.preventDefault(); closeModal(); return; }
    if (!app.modal && app.screen === 'game' && app.game?.active && !app.game.paused) {
      e.preventDefault();
      pauseGame();
    }
  }
}

function boot() {
  loadSettings();
  loadSeenEndings();
  app.state = loadState();
  app.audio = new Soundscape(app.settings.sound);
  app.planet = new TitlePlanet($('#title-canvas'));
  if (!app.planet.ready) {
    $('#planet-fallback').hidden = false;
    $('#title-canvas').style.display = 'none';
  }
  updateSoundUI();
  updateTitle();
  setScreen('title');
  app.audio.setMood('title');
  updateTitle();
  document.addEventListener('click', handleClick);
  window.addEventListener('keydown', handleKeydown);
  window.addEventListener('pointerdown', () => { app.audio.unlock(); }, { once: true, capture: true });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && app.screen === 'game' && app.game?.active && !app.game.paused && !app.modal) pauseGame();
  });
  // 首页初次进入：短暂加载幕
  setTimeout(() => {
    $('#boot-veil')?.classList.add('is-done');
    app.booted = true;
  }, 180);

  // 自动展开 QA / debug
  window.__CHIRUI__ = {
    app,
    get state() { return app.state; },
    get screen() { return app.screen; },
    get game() { return app.game; },
    newSeason, goDispatch, goTitle, goEnding, resumeSaved,
    renderDispatch, openModal, closeModal, openCouncil, chooseCouncil, councilContinue,
    beginRun, pauseGame, resumeRun, restartRun, retryRun, abandonCurrent,
    handleRunFinish, handleRunTimeout, prepareHud, updateTitle,
    openCodex, closeCodex, getJob, getCouncil, jobsForDay,
    saveState, updateSoundUI, toast,
  };
}

boot();
