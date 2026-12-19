// 《晞壤 · 心潮》纯视图函数：输入 state / derived / 页面数据，返回 HTML 字符串。
// 交互由 main.js 的事件代理接管（data-action / data-*）。
import {
  GAME, TURN_META, TURN_BY_NUMBER, ACTS, LOCATIONS, LOCATION_BY_ID,
  FACTIONS, FACTION_BY_ID, PEOPLE, PEOPLE_BY_ID, NPC_IDS, NPC_NAMES,
  STAT_META, STAT_META_BY_KEY, MACRO_META, MACRO_META_BY_KEY,
  THREE_TRIALS, ENDING_LABELS, WORLD_WHISPERS, getTurnMeta, getActForTurn,
} from '../content/world.js';
import { ACTIONS, ACTION_BY_ID } from '../content/actions.js';
import { CODEX } from '../content/codex.js';
import { DOSSIERS } from '../content/dossiers.js';
import { LETTERS, getLetter } from '../content/letters.js';
import { icon } from './icons.js';
import { sparklineSVG, sparkLegend, trendOf, SERIES_COLORS } from './charts.js';

export const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const signed = (n) => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '±0');
const pad2 = (n) => String(n).padStart(2, '0');

const RISK_STATS = new Set(['burnout', 'border']);
const RISK_MACRO = new Set(['prices', 'debt']);

function paras(text, cls = '') {
  const arr = Array.isArray(text) ? text : String(text ?? '').split(/\n+/).filter((s) => s.trim());
  return arr.map((p) => `<p${cls ? ` class="${cls}"` : ''}>${esc(p)}</p>`).join('');
}

function deltaTone(kind, key, delta) {
  if (!delta) return 'flat';
  let positiveIsGood = true;
  if (kind === 'stat' && RISK_STATS.has(key)) positiveIsGood = false;
  if (kind === 'macro' && RISK_MACRO.has(key)) positiveIsGood = false;
  const good = positiveIsGood ? delta > 0 : delta < 0;
  return good ? 'pos' : 'neg';
}

export function deltaChips(changes, { quiet = false } = {}) {
  if (!changes) return '';
  const chips = [];
  const add = (label, delta, tone) => {
    if (!delta) return;
    chips.push(`<span class="delta-chip ${tone}"><i></i>${esc(label)} <b>${signed(delta)}</b></span>`);
  };
  for (const [k, v] of Object.entries(changes.stats || {})) {
    if (!v) continue;
    add(STAT_META_BY_KEY[k]?.label || k, v, deltaTone('stat', k, v));
  }
  for (const [k, v] of Object.entries(changes.macro || {})) {
    if (!v) continue;
    const m = MACRO_META_BY_KEY[k];
    add(m ? `${m.label}${m.unit === '%' ? '' : ''}` : k, v, deltaTone('macro', k, v));
  }
  for (const [k, v] of Object.entries(changes.factions || {})) {
    if (!v) continue;
    add(FACTION_BY_ID[k]?.name || k, v, deltaTone('faction', k, v));
  }
  for (const [k, v] of Object.entries(changes.bonds || {})) {
    if (!v) continue;
    add(`${PEOPLE_BY_ID[k]?.name || k}的羁绊`, v, deltaTone('bond', k, v));
  }
  if (!chips.length) return '';
  return `<div class="delta-wrap${quiet ? ' quiet' : ''}" aria-label="数值变化">${chips.join('')}</div>`;
}

// ─────────────────────────── 标题页的飘字 ───────────────────────────
export function whisperAt(i) { return WORLD_WHISPERS[((i % WORLD_WHISPERS.length) + WORLD_WHISPERS.length) % WORLD_WHISPERS.length]; }

// ─────────────────────────── 左栏 ───────────────────────────
export function renderLeftRail(state, d) {
  const t = getTurnMeta(state.turn);
  const act = getActForTurn(state.turn);
  const quotePerson = PEOPLE[(state.turn - 1) % PEOPLE.length];
  const dots = TURN_META.map((m) => `<i class="${m.turn < state.turn || state.phase === 'ended' ? 'done' : ''}${m.turn === state.turn ? ' now' : ''}"></i>`).join('');
  const actBits = act.name.split(' · ');
  const trials = d.trials.map((tr) => {
    const line = THREE_TRIALS.find((x) => x.id === tr.id)?.line || '';
    return `<div class="trial-row tone-${tr.tone}" title="${esc(tr.detail)}">
      <div class="trial-seal">${esc(tr.name)}</div>
      <div class="trial-body">
        <div class="trial-head"><span class="trial-label">${esc(tr.kicker)} <i>·</i> ${esc(tr.label)}</span><span class="trial-val"><b>${tr.value}</b><em>${esc(tr.text)}</em></span></div>
        <div class="thin-bar ${tr.tone}"><i style="width:${Math.max(3, Math.min(100, tr.value))}%"></i></div>
        <p class="trial-line">${esc(line)}</p>
      </div>
    </div>`;
  }).join('');

  return `
    <div class="rail-scroll">
      <div class="rail-head">
        <div class="rail-eyebrow"><span>第 ${pad2(state.turn)} 旬</span><span class="rail-of">/ 共 12 旬</span><span class="rail-act">${esc(actBits[0] || act.name)}</span></div>
        <div class="turn-dots" aria-hidden="true">${dots}</div>
        <h2 class="turn-title">${esc(t.name)}</h2>
        <div class="turn-epithet">${esc(t.epithet)}</div>
        <div class="weather-row"><span class="weather-dot"></span><span>${esc(t.weather)}</span><span class="weather-temp">${esc(t.temp)}</span></div>
      </div>
      <div class="act-block">
        <span class="act-kicker">${esc(actBits[0] || act.name)} · ${esc(actBits[1] || '')}</span>
        <p>${esc(act.line)}</p>
      </div>
      <div class="rail-section-head"><span>三件难事</span><span class="mini-rule"></span><span class="rail-role">听汐使 · 手记</span></div>
      <div class="trials">${trials}</div>
      <figure class="rail-quote">
        <span class="quote-mark">“</span>
        <blockquote>${esc(quotePerson.quote)}</blockquote>
        <figcaption><span class="q-line"></span>${esc(quotePerson.name)}，${esc(quotePerson.shortRole)}</figcaption>
      </figure>
    </div>
    <div class="rail-foot">
      <span class="autosave"><i></i> 草稿存于此机</span>
      <button class="rail-link" type="button" data-action="open-journal">手记全卷 ${icon('chevronRight', { size: 12 })}</button>
    </div>`;
}

// ─────────────────────────── 右栏 ───────────────────────────
function statCard(key, d) {
  const s = d.statuses[key];
  return `<div class="stat-card tone-${s.tone}" title="${esc(s.detail)}">
    <div class="stat-top"><span class="stat-glyph">${icon(s.glyph || STAT_META_BY_KEY[key]?.glyph, { size: 15 })}</span><span class="stat-label">${esc(s.label)}</span><span class="stat-band">${esc(s.text)}</span></div>
    <div class="stat-value">${s.value}</div>
    <div class="thin-bar ${s.tone}"><i style="width:${Math.max(3, Math.min(100, s.value))}%"></i></div>
  </div>`;
}

function miniStat(key, d) {
  const s = d.statuses[key];
  return `<div class="mini-stat tone-${s.tone}" title="${esc(s.detail)}">
    <span class="mini-glyph">${icon(s.glyph || STAT_META_BY_KEY[key]?.glyph, { size: 15 })}</span>
    <span class="mini-name">${esc(s.label)}<em>${esc(s.text)}</em></span>
    <div class="thin-bar ${s.tone}"><i style="width:${Math.max(3, Math.min(100, s.value))}%"></i></div>
    <b class="mini-val">${s.value}</b>
  </div>`;
}

function trialSummaryLine(d) {
  const s = d.statuses;
  return `水在<span class="tone-${s.water.tone}">${esc(s.water.text)}</span>，日子<span class="tone-${s.livelihood.tone}">${esc(s.livelihood.text)}</span>，人心<span class="tone-${s.trust.tone}">${esc(s.trust.text)}</span>，北线<span class="tone-${s.border.tone}">${esc(s.border.text)}</span>。`;
}

export function renderTideTab(state, d) {
  const s = d.statuses;
  const macros = ['prices', 'jobs', 'debt'].map((k) => {
    const m = MACRO_META_BY_KEY[k];
    const st = s[k];
    return `<div class="macro-cell tone-${st.tone}" title="${esc(st.detail || m.hint)}"><span class="macro-label">${esc(m.label)}</span><b>${st.value}${m.unit ? `<small>${m.unit}</small>` : ''}</b><em>${esc(st.text)}</em></div>`;
  }).join('');
  const factions = FACTIONS.map((f) => {
    const x = d.factions[f.id];
    return `<div class="fac-row" title="${esc(x.detail || f.blurb)}">
      <span class="fac-dot" style="background:${f.color}"></span>
      <span class="fac-name">${esc(f.name)}</span>
      <div class="thin-bar fac-bar"><i style="width:${Math.max(3, Math.min(100, x.value))}%;background:${f.color}"></i></div>
      <span class="fac-val">${x.value}</span>
    </div>`;
  }).join('');
  return `
    <div class="tab-pane tide-pane">
      <div class="tide-summary"><span class="summary-orb">${icon('tide', { size: 16 })}</span><p>${trialSummaryLine(d)}</p></div>
      <section class="spark-card" aria-label="心潮线">
        <div class="block-head"><span class="block-title">${icon('tide', { size: 15 })} 心潮线</span><span class="block-sub">开季 → 此刻</span></div>
        ${sparklineSVG(state, { keys: ['water', 'trust', 'border'], width: 288, height: 70 })}
        <div class="spark-legend">${sparkLegend(state, ['water', 'trust', 'border'])}</div>
      </section>

      <section class="tide-block">
        <div class="block-head"><span class="block-title">井与日子</span><span class="block-sub">此刻的盐垭</span></div>
        <div class="stat-grid">${['water', 'food', 'livelihood', 'trust'].map((k) => statCard(k, d)).join('')}</div>
        <div class="mini-stats">${['burnout', 'border', 'standing'].map((k) => miniStat(k, d)).join('')}</div>
      </section>

      <section class="tide-block">
        <div class="block-head"><span class="block-title">灯下的账</span><span class="block-sub">归历 199 = 100</span></div>
        <div class="macro-row">${macros}</div>
      </section>

      <section class="tide-block">
        <div class="block-head"><span class="block-title">五方心向</span><span class="block-sub">耳朵朝向哪里</span></div>
        <div class="factions-list">${factions}</div>
      </section>
    </div>`;
}

export function renderFolkTab(state, d) {
  const cards = PEOPLE.map((p) => {
    const b = d.bonds[p.id];
    const ds = DOSSIERS?.[p.id] || {};
    const bl = b.value;
    return `<button class="folk-card" type="button" data-action="open-dossier" data-npc="${p.id}" style="--npc:${p.accent}" aria-label="打开${esc(p.name)}的人物志">
      <span class="folk-seal">${esc(p.name[0])}</span>
      <span class="folk-copy">
        <span class="folk-line"><b>${esc(p.name)}</b><span class="folk-role">${esc(p.shortRole)}</span><span class="folk-bond-num">羁绊 ${esc(b.text)} · ${b.value}</span></span>
        <span class="folk-quote">“${esc(p.quote)}”</span>
        <span class="thin-bar bond-bar"><i style="width:${Math.max(4, b.value)}%;background:${p.accent}"></i></span>
      </span>
      <span class="folk-arrow">${icon('chevronRight', { size: 15 })}</span>
    </button>`;
  }).join('');
  return `
    <div class="tab-pane folk-pane">
      <div class="tab-intro"><p>五个人，五盏不一样的灯。去他们的地方坐坐，或者写一封信——羁绊会在不知不觉里长出来。</p></div>
      <div class="folk-list">${cards}</div>
      <div class="folk-foot"><span class="tiny-lamp"></span> 羁绊越高，季末的他们越会说出心里那一句。</div>
    </div>`;
}

function shortText(text, n = 96) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  return s.length > n ? s.slice(0, n) + '…' : s;
}

export function journalItem(entry, { compact = false } = {}) {
  const sign = entry.changes ? deltaChips(entry.changes, { quiet: true }) : '';
  const nightEntries = entry.kind === 'night' && Array.isArray(entry.entries)
    ? `<div class="j-chips">${entry.entries.map((e) => `<span class="j-chip ${deltaTone(e.kind, e.key, e.delta)}">${esc(e.label)} ${signed(e.delta)}</span>`).join('')}</div>`
    : '';
  return `<article class="journal-item kind-${entry.kind}">
    <span class="journal-ico">${icon(entry.icon || 'spark', { size: 15 })}</span>
    <div class="journal-copy">
      <div class="journal-meta"><span>${esc(entry.kicker || '')}</span>${entry.choice ? `<em>· ${esc(entry.choice)}</em>` : ''}</div>
      <h4>${esc(entry.title || '')}</h4>
      <p>${esc(compact ? shortText(entry.text, 70) : entry.text || '')}</p>
      ${nightEntries}${!nightEntries && entry.kind === 'night' ? '' : sign}
    </div>
  </article>`;
}

export function renderNotesTab(state, d) {
  const clues = (state.clues || []).slice().reverse();
  const clueHTML = clues.length
    ? clues.slice(0, 4).map((c) => `<div class="clue-line"><span class="clue-pin"></span><p>${esc(c.text)}</p></div>`).join('')
    : `<div class="empty-note">还没有新的线索。去井边、市集或北哨坐坐，总会听见些什么。</div>`;
  const recent = (state.journal || []).slice(-5).reverse();
  const entries = recent.length
    ? recent.map((e) => journalItem(e, { compact: true })).join('')
    : `<div class="empty-note">手记还是空白。第一件旬事之后，这里会留下你的笔迹。</div>`;
  return `
    <div class="tab-pane notes-pane">
      <section class="notes-block">
        <div class="block-head"><span class="block-title">${icon('eye', { size: 15 })} 听见的线索</span><span class="block-sub">${clues.length} 条</span></div>
        <div class="clue-list">${clueHTML}</div>
      </section>
      <section class="notes-block">
        <div class="block-head"><span class="block-title">${icon('note', { size: 15 })} 落笔</span><button class="text-link" type="button" data-action="open-journal">全卷 ${icon('chevronRight', { size: 11 })}</button></div>
        <div class="journal-list compact">${entries}</div>
      </section>
    </div>`;
}

export function renderRightPanel(state, d, tab) {
  const tabs = [['tide', '心潮'], ['folk', '街坊'], ['notes', '手记']];
  const head = tabs.map(([id, label]) => `<button class="panel-tab${tab === id ? ' active' : ''}" type="button" role="tab" aria-selected="${tab === id}" data-action="select-tab" data-tab="${id}">${label}</button>`).join('');
  const body = tab === 'folk' ? renderFolkTab(state, d) : tab === 'notes' ? renderNotesTab(state, d) : renderTideTab(state, d);
  return `<div class="panel-tabs" role="tablist" aria-label="右侧面板">${head}<span class="tab-ornament">${icon('moon', { size: 13 })}</span></div><div class="panel-body" id="panel-body">${body}</div>`;
}

// ─────────────────────────── 底部行动台 ───────────────────────────
export function renderDock(state, d, activeView, trayLocation) {
  const used = new Set(state.usedActions || []);
  const actionPhase = state.phase === 'action';
  const btns = LOCATIONS.map((loc) => {
    const action = ACTION_BY_ID[loc.actionId];
    const isUsed = used.has(action.id);
    const active = trayLocation === loc.id || activeView === loc.id;
    return `<button class="dock-btn${isUsed ? ' is-used' : ''}${active ? ' is-active' : ''}" type="button"
      data-action="go-location" data-location="${loc.id}" ${actionPhase ? '' : 'disabled'}
      aria-label="${esc(loc.name)} · ${esc(action.name)}${isUsed ? '（本旬已去过）' : ''}" title="${esc(loc.name)} · ${esc(action.name)}">
      <span class="dock-ico">${icon(loc.glyph, { size: 17 })}</span>
      <span class="dock-copy"><b>${esc(loc.name)}</b><small>${esc(action.name)}</small></span>
      ${isUsed ? `<span class="dock-check">${icon('check', { size: 10 })}</span>` : ''}
    </button>`;
  }).join('');
  const lamps = [0, 1].map((i) => `<span class="lamp-pip${i < state.actionsLeft ? ' lit' : ''}">${icon('lamp', { size: 17 })}</span>`).join('');
  const canSettle = actionPhase && state.actionsLeft === 0;
  const statusText = state.phase === 'event'
    ? '先听一件旬事'
    : state.actionsLeft === 0
      ? '心灯已尽，盐垭等你入夜'
      : `还可亲赴 <b>${state.actionsLeft}</b> 处。点一盏心灯，去听，去做。`;
  return `
    <div class="dock-head">
      <div class="dock-lamps" title="每旬两盏心灯，可亲赴两处；同一处一旬只去一次。">
        <span class="dock-lamps-label">心灯</span>
        <span class="lamp-pips">${lamps}</span>
        <span class="dock-lamp-count">${state.actionsLeft} / 2</span>
      </div>
      <div class="dock-status">${statusText}</div>
      <button class="btn btn-primary dock-night${canSettle ? ' is-ready' : ''}" type="button" data-action="settle" ${canSettle ? '' : 'disabled'}>
        <span>${canSettle ? '收拢心灯 · 入夜' : state.actionsLeft > 0 ? `再点 ${state.actionsLeft} 盏心灯` : '入夜'}</span>
        ${icon('arrowRight', { size: 15 })}
      </button>
    </div>
    <div class="dock-grid">${btns}</div>`;
}

export function renderTray(state, d, locId) {
  if (!locId) return '';
  const loc = LOCATION_BY_ID[locId];
  if (!loc) return '';
  const action = ACTION_BY_ID[loc.actionId];
  const used = (state.usedActions || []).includes(action.id);
  const can = state.phase === 'action' && state.actionsLeft > 0 && !used;
  let label = action.targeted ? '选一个人，写封信' : `点亮心灯 · ${action.name}`;
  let reason = '';
  if (used) { label = '这盏心灯，本旬已点过'; reason = '同一处一旬只去一次。'; }
  else if (state.actionsLeft <= 0) { label = '心灯已尽，先入夜吧'; reason = '这一旬的两盏心灯都用完了。'; }
  else if (state.phase !== 'action') { label = '先听旬事'; reason = '答完这一件旬事，才轮到你的心灯。'; }
  const lean = (action.lean || []).map((x) => `<span class="lean-chip">${esc(x)}</span>`).join('');
  const recipients = action.targeted ? `<div class="tray-targets"><span>可以写给</span>${PEOPLE.map((p) => `<span class="tray-target" style="--npc:${p.accent}">${esc(p.name)}</span>`).join('')}</div>` : '';
  return `<div class="tray-inner" role="dialog" aria-label="${esc(loc.name)} · ${esc(action.name)}">
    <button class="icon-btn tray-close" type="button" data-action="close-tray" aria-label="收起行动卡" title="收起">${icon('close', { size: 16 })}</button>
    <div class="tray-kicker"><span class="tray-glyph">${icon(loc.glyph, { size: 18 })}</span>${esc(loc.name)} <i>·</i> ${esc(loc.en)}</div>
    <h3 class="tray-title">${esc(action.name)}</h3>
    <p class="tray-blurb">${esc(loc.blurb)}</p>
    <p class="tray-lead">${esc(action.summary)}</p>
    <div class="tray-meta">${lean ? `<div class="lean-row"><span class="tray-label">这一盏，往哪里照</span>${lean}</div>` : ''}${recipients}</div>
    <div class="tray-actions">
      <button class="btn btn-primary" type="button" data-action="do-action" data-action-id="${action.id}" ${can ? '' : 'disabled'} ${can ? 'data-autofocus' : ''}>${esc(label)} ${icon('arrowRight', { size: 15 })}</button>
      <button class="btn btn-text" type="button" data-action="close-tray">先看看</button>
      ${reason ? `<span class="tray-reason">${esc(reason)}</span>` : ''}
    </div>
  </div>`;
}

export function renderSceneBar(state, d, activeView) {
  const loc = activeView && activeView !== 'overview' ? LOCATION_BY_ID[activeView] : null;
  const trials = `井 ${state.stats.water} <i></i> 灯 ${state.stats.livelihood} <i></i> 界 ${state.stats.border}`;
  return `<div class="scene-inner">
    ${loc ? `<button class="scene-back" type="button" data-action="go-overview" aria-label="回到盐垭全景">${icon('arrowLeft', { size: 15 })} 全景</button>` : `<span class="scene-compass">${icon('compass', { size: 15 })}</span>`}
    <span class="scene-kicker">${loc ? esc(loc.name) : '盐垭城 · 全景'}</span>
    <span class="scene-hint">${loc ? esc(loc.tagline) : '拖拽环绕 · 滚轮远近'}</span>
    <span class="scene-trials-m" aria-hidden="true">${trials}</span>
  </div>`;
}

export function renderPins(state, activeView) {
  // 全景时六处地标一起出现；走近某处后只留那处的人物与耳朵，别让标签盖住风景。
  const locs = activeView === 'overview' ? LOCATIONS.map((loc) => `<button class="map-pin${activeView === loc.id ? ' is-active' : ''}" type="button" data-action="go-location" data-location="${loc.id}" data-pin-loc="${loc.id}">
    <span class="pin-bubble">${icon(loc.glyph, { size: 16 })}</span><span class="pin-name">${esc(loc.name)}</span>
  </button>`).join('') : '';
  const npc = PEOPLE.find((p) => p.place === activeView);
  const npcPin = npc ? `<button class="npc-pin" type="button" data-action="open-dossier" data-npc="${npc.id}" data-pin-npc="${npc.id}" style="--npc:${npc.accent}">
    <span class="npc-pin-seal">${esc(npc.name[0])}</span><span class="npc-pin-text"><b>${esc(npc.name)}</b><small>${esc(npc.shortRole)} · 点击看人物志</small></span>
  </button>` : '';
  return `${locs}${npcPin}`;
}

// ─────────────────────────── 移动端 ───────────────────────────
export function renderMobileNav(state, d, sheet) {
  const items = [['tide', '心潮', 'tide'], ['folk', '街坊', 'users'], ['notes', '手记', 'note'], ['travel', '行旅', 'compass']];
  const btns = items.map(([id, label, ic]) => `<button class="m-nav-btn${sheet === id ? ' active' : ''}" type="button" data-action="mobile-tab" data-tab="${id}" aria-pressed="${sheet === id}">${icon(ic, { size: 19 })}<span>${label}</span></button>`).join('');
  const ready = d.canSettle;
  const last = ready
    ? `<button class="m-nav-btn m-nav-night ready" type="button" data-action="settle">${icon('moon', { size: 19 })}<span>入夜</span></button>`
    : `<button class="m-nav-btn m-nav-night" type="button" data-action="mobile-tab" data-tab="travel">${icon('lamp', { size: 19 })}<span>心灯 ${state.actionsLeft}</span></button>`;
  return `<div class="m-nav-inner">${btns}${last}</div>`;
}

export function renderMobileSheet(state, d, sheet) {
  if (!sheet) return '';
  const titles = { tide: '本旬 · 心潮', folk: '街坊 · 五盏灯', notes: '手记 · 听见的', travel: '行旅 · 两盏心灯' };
  let body = '';
  if (sheet === 'travel') {
    const used = new Set(state.usedActions || []);
    const rows = LOCATIONS.map((loc) => {
      const a = ACTION_BY_ID[loc.actionId];
      const u = used.has(a.id);
      return `<button class="m-place${u ? ' is-used' : ''}" type="button" data-action="mobile-location" data-location="${loc.id}">
        <span class="m-place-ico">${icon(loc.glyph, { size: 19 })}</span>
        <span class="m-place-copy"><b>${esc(loc.name)} <small>${esc(loc.tagline)}</small></b><span>${esc(a.name)} — ${esc(a.summary)}</span></span>
        <span class="m-place-side">${u ? icon('check', { size: 16 }) : icon('chevronRight', { size: 16 })}</span>
      </button>`;
    }).join('');
    body = `<p class="m-tip">${state.actionsLeft > 0 ? `还可亲赴 <b>${state.actionsLeft}</b> 处。同一处一旬只去一次；点开一处，灯就会亮。` : '这一旬的两盏心灯都已点亮。'}</p><div class="m-places">${rows}</div>`;
  } else if (sheet === 'tide') {
    const t = getTurnMeta(state.turn);
    const act = getActForTurn(state.turn);
    body = `<div class="m-turn"><span>${esc(act.name)}</span><h3>${esc(t.name)} <em>${esc(t.epithet)}</em></h3><p>${esc(t.weather)} · ${esc(t.temp)}</p></div>${renderTideTab(state, d)}`;
  } else if (sheet === 'folk') {
    body = renderFolkTab(state, d);
  } else {
    body = renderNotesTab(state, d);
  }
  return `<div class="m-sheet-inner"><div class="m-sheet-head"><span>${esc(titles[sheet] || '')}</span><button class="icon-btn" type="button" data-action="close-mobile-sheet" aria-label="收起面板">${icon('close', { size: 16 })}</button></div><div class="m-sheet-body">${body}</div></div>`;
}

// ─────────────────────────── 弹层：序章 / 旬事 / 余波 / 回音 / 夜账 ───────────────────────────
export function renderPrologueModal() {
  return `<div class="modal-card prologue-card" role="document">
    <div class="prologue-crest">${icon('tide', { size: 28 })}</div>
    <div class="modal-kicker">序 <i>·</i> 归历 213 年 <i>·</i> 枯橙季 <i>·</i> 初霜旬</div>
    <h2 class="modal-title prologue-title" id="modal-title">抵达盐垭</h2>
    <div class="prologue-body">${GAME.prologue.map((p, i) => `<p class="${i === 0 ? 'lead' : ''}">${esc(p)}</p>`).join('')}</div>
    <div class="prologue-role">
      <div><span>你的身份</span><b>听汐使</b><small>共感议会 · 盐垭季调人</small></div>
      <div><span>你带着</span><b>两盏心灯，一双耳朵，一支笔</b><small>一季，十二旬</small></div>
    </div>
    <div class="modal-actions"><button class="btn btn-primary btn-large" type="button" data-action="close-prologue" data-autofocus>听第一件旬事 ${icon('arrowRight', { size: 17 })}</button></div>
  </div>`;
}

export function renderEventModal(event, state) {
  const t = getTurnMeta(event.turn || state.turn);
  const opts = event.options.map((o, i) => `<button class="event-option" type="button" data-action="choose-option" data-option="${esc(o.id)}" data-autofocus="${i === 0 ? 'true' : 'false'}">
      <span class="option-num">${pad2(i + 1)}</span>
      <span class="option-copy"><b>${esc(o.label)}</b><small>${esc(o.hint)}</small></span>
      <span class="option-arrow">${icon('arrowRight', { size: 17 })}</span>
    </button>`).join('');
  return `<div class="modal-card event-card" role="document">
    <div class="event-ribbon"><span>${esc(event.chapter || '')}</span><i></i><span>第 ${pad2(event.turn || state.turn)} 旬 · ${esc(t.name)}</span></div>
    <header class="event-head">
      <div class="event-topline"><span class="modal-kicker">${esc(event.kicker || t.epithet)}</span><span class="event-place">${icon(event.glyph, { size: 15 })} ${esc(event.place || '盐垭')}</span></div>
      <h2 class="event-title" id="modal-title">${esc(event.title)}</h2>
      ${event.lede ? `<p class="event-lede">${esc(event.lede)}</p>` : ''}
    </header>
    <div class="event-body">${paras(event.body)}</div>
    ${event.quote ? `<figure class="event-quote"><blockquote>“${esc(event.quote.text)}”</blockquote><figcaption>— ${esc(event.quote.who)}</figcaption></figure>` : ''}
    <div class="event-options-head"><span>你会怎么答？</span><small>没有标准答案，只有不同的代价</small></div>
    <div class="event-options">${opts}</div>
    <p class="event-foot">${icon('ear', { size: 13 })} 先听，再答。选下之后，这一旬就落下了第一笔。</p>
  </div>`;
}

export function renderOutcomeModal({ event, option, outcome, changes, state }) {
  const news = outcome.news?.length ? `<div class="news-box"><div class="news-head"><span class="news-stamp">${icon('book', { size: 13 })} 盐垭旬报</span><small>第 ${state.turn} 旬 · 号外</small></div>${outcome.news.map((n) => `<p>${esc(n)}</p>`).join('')}</div>` : '';
  return `<div class="modal-card outcome-card" role="document">
    <div class="modal-kicker">${esc(event.kicker || '')} <i>·</i> 余波</div>
    <h2 class="outcome-title" id="modal-title">${esc(outcome.title || '回声落下')}</h2>
    <p class="chosen-line"><span>你选了</span>「${esc(option.label)}」</p>
    <div class="outcome-body">${paras(outcome.text)}</div>
    ${deltaChips(changes)}
    ${news}
    <div class="modal-actions"><button class="btn btn-primary btn-large" type="button" data-action="close-outcome" data-autofocus>带着这声回音，走进本旬 ${icon('arrowRight', { size: 16 })}</button></div>
  </div>`;
}

function letterBox(letter) {
  if (!letter) return '';
  return `<div class="letter-box">
    <div class="letter-head"><span class="letter-seal">${icon('letter', { size: 18 })}</span><div><span>你写下的信</span><h4>${esc(letter.title)}</h4><small>${esc(letter.role)} · ${esc(letter.name)}</small></div></div>
    <div class="letter-body">${(letter.body || []).map((p) => `<p>${esc(p)}</p>`).join('')}</div>
    <div class="letter-reply"><span>${esc(letter.name)} 的回音</span><p>“${esc(letter.reply)}”</p></div>
  </div>`;
}

export function renderReceiptModal({ action, receipt, changes, state, letter }) {
  const clue = receipt.clue ? `<div class="clue-box"><span class="clue-ico">${icon('eye', { size: 16 })}</span><div><span>记进手记的线索</span><p>${esc(receipt.clue.text)}</p></div></div>` : '';
  return `<div class="modal-card receipt-card" role="document">
    <div class="receipt-top"><span class="receipt-glyph">${icon(action.glyph, { size: 23 })}</span><div><div class="modal-kicker">第 ${pad2(state.turn)} 旬 <i>·</i> 心灯的回声</div><h2 class="outcome-title" id="modal-title">${esc(action.name)}</h2></div><span class="receipt-place">${esc(LOCATION_BY_ID[action.location]?.name || '')}</span></div>
    ${receipt.header ? `<p class="receipt-header">${esc(receipt.header)}</p>` : ''}
    <div class="outcome-body">${paras(receipt.text)}</div>
    ${letterBox(letter)}
    ${clue}
    ${deltaChips(changes)}
    <div class="modal-actions"><button class="btn btn-primary btn-large" type="button" data-action="close-receipt" data-autofocus>收下这回声 ${icon('arrowRight', { size: 16 })}</button></div>
  </div>`;
}

export function renderNightModal({ report, state, derived }) {
  const t = getTurnMeta(report.turn);
  const ended = state.phase === 'ended';
  const next = ended ? null : TURN_BY_NUMBER[state.turn];
  const entries = (report.entries || []).map((e) => `<div class="ledger-row">
      <span class="ledger-mark ${deltaTone(e.kind, e.key, e.delta)}"></span>
      <span class="ledger-label">${esc(e.label)}</span>
      <span class="ledger-dots"></span>
      <b class="ledger-delta ${deltaTone(e.kind, e.key, e.delta)}">${signed(e.delta)}</b>
    </div>`).join('');
  const news = (report.news || []).map((n) => `<p>${icon('tide', { size: 12 })} ${esc(n)}</p>`).join('');
  const trials = derived.trials.map((tr) => `<div class="night-trial tone-${tr.tone}"><span class="nt-name">${esc(tr.name)}</span><b>${tr.value}</b><em>${esc(tr.text)}</em></div>`).join('');
  const endLabel = state.endingId ? ENDING_LABELS[state.endingId]?.name : '';
  return `<div class="modal-card night-card" role="document">
    <div class="night-moon">${icon('moon', { size: 26 })}</div>
    <div class="modal-kicker">第 ${pad2(report.turn)} 旬 <i>·</i> 夜账</div>
    <h2 class="outcome-title night-title" id="modal-title">灯熄之后，盐垭自己算了一笔账</h2>
    <p class="night-lede">${esc(t.name)}过去了。风从台地上下来，有人关了窗，有人把心灯留到很晚。你把这一旬听见的、做过的事，摊在灯下。</p>
    <div class="night-trials">${trials}</div>
    <div class="ledger">${entries}</div>
    <div class="night-news"><span class="news-stamp">${icon('book', { size: 13 })} 盐垭旬报 · 旬末</span>${news || '<p>这一旬，盐垭没有上头条。</p>'}</div>
    <div class="modal-actions">
      <button class="btn btn-primary btn-large" type="button" data-action="next-turn" data-autofocus>${ended ? `走进季末评议会 · ${esc(endLabel || '终章')} ${icon('arrowRight', { size: 16 })}` : `迎接下一旬 · ${esc(next?.name || '')} ${icon('arrowRight', { size: 16 })}`}</button>
    </div>
    <p class="night-foot">${ended ? '潮生祭的锣声已经响过。' : `下一旬：${esc(next?.name || '')} · ${esc(next?.epithet || '')}`}</p>
  </div>`;
}

// ─────────────────────────── 弹层：回信对象 / 人物志 / 图志 / 玩法 / 菜单 / 确认 / 手记 ───────────────────────────
export function renderRecipientModal(state, d) {
  const cards = PEOPLE.map((p) => {
    const ds = DOSSIERS?.[p.id] || {};
    const b = d.bonds[p.id];
    return `<button class="recipient-card" type="button" data-action="pick-recipient" data-npc="${p.id}" style="--npc:${p.accent}" ${p.id === undefined ? 'disabled' : ''}>
      <span class="recipient-seal">${esc(p.name[0])}</span>
      <span class="recipient-copy"><b>${esc(p.name)} <small>${esc(p.shortRole)}</small></b><span class="recipient-line">${esc(shortText(ds.intro || p.card, 58))}</span><span class="recipient-bond">羁绊 ${b.value} · ${esc(b.text)}</span></span>
      <span class="option-arrow">${icon('arrowRight', { size: 16 })}</span>
    </button>`;
  }).join('');
  return `<div class="modal-card recipient-card-wrap" role="document">
    <div class="modal-kicker">栖沙小院 <i>·</i> 灯下铺开盐纸</div>
    <h2 class="outcome-title" id="modal-title">这封信，写给谁？</h2>
    <p class="modal-lede">信不必长。把这一旬没来得及说的话，写给一个人。写一封信会用掉一盏心灯。</p>
    <div class="recipient-list">${cards}</div>
    <div class="modal-actions between"><span class="hint-text">${icon('ear', { size: 13 })} 写出去的话，会有回音。</span><button class="btn btn-text" type="button" data-action="close-modal">先不写</button></div>
  </div>`;
}

function bondLine(ds, value) {
  const lines = ds.bondLines || [];
  let cur = null;
  for (const l of lines) if (value >= (l.min || 0)) cur = l;
  return cur?.text || '';
}

export function renderDossierModal(npcId, state, d, { canWrite = false } = {}) {
  const p = PEOPLE_BY_ID[npcId];
  if (!p) return '';
  const ds = DOSSIERS?.[npcId] || {};
  const b = d.bonds[npcId];
  const accent = ds.accent || p.accent;
  const tells = (ds.tells || []).map((x) => `<li>${esc(x)}</li>`).join('');
  const body = (ds.body || []).map((x) => `<p>${esc(x)}</p>`).join('');
  const line = bondLine(ds, b.value);
  const where = LOCATION_BY_ID[p.place];
  return `<div class="modal-card dossier-card" role="document" style="--npc:${accent}">
    <button class="icon-btn modal-close" type="button" data-action="close-modal" aria-label="关闭人物志">${icon('close', { size: 18 })}</button>
    <header class="dossier-head">
      <div class="dossier-seal"><span>${esc(p.name[0])}</span><i></i></div>
      <div class="dossier-id">
        <div class="modal-kicker">人物志 <i>·</i> ${esc(ds.shortRole || p.shortRole)}</div>
        <h2 id="modal-title">${esc(ds.name || p.name)}</h2>
        <p class="dossier-meta">${esc(ds.role || p.role)} <i>·</i> ${esc(ds.age || p.age)} 岁 <i>·</i> ${esc(ds.pronoun || p.pronoun)}</p>
      </div>
      <span class="dossier-place">${icon(where?.glyph || p.glyph, { size: 14 })} ${esc(where?.name || '')}</span>
    </header>
    <blockquote class="dossier-quote">“${esc(ds.quote || p.quote)}”</blockquote>
    <p class="dossier-intro">${esc(ds.intro || p.card)}</p>
    <div class="dossier-body">${body}</div>
    <div class="dossier-columns">
      <div class="dossier-col"><span class="dc-label">你留意到的</span><ul class="tells">${tells}</ul></div>
      <div class="dossier-col"><span class="dc-label">${esc(ds.pronoun || p.pronoun)}想要的</span><p>${esc(ds.wants || '')}</p><span class="dc-label second">${esc(ds.pronoun || p.pronoun)}过不去的</span><p>${esc(ds.girds || '')}</p></div>
    </div>
    <div class="dossier-bond">
      <div class="bond-head"><span>你与${esc(p.name)}的羁绊</span><b>${b.value} <em>${esc(b.text)}</em></b></div>
      <div class="thin-bar bond-bar"><i style="width:${Math.max(4, b.value)}%;background:${accent}"></i></div>
      <p class="bond-line">${esc(line)}</p>
    </div>
    <div class="modal-actions between">
      <div class="dossier-buttons">
        <button class="btn btn-outline" type="button" data-action="dossier-go-place" data-location="${p.place}">${icon('compass', { size: 14 })} 去${esc(where?.name || '那里')}看看</button>
        ${canWrite ? `<button class="btn btn-primary" type="button" data-action="write-to-npc" data-npc="${p.id}">${icon('letter', { size: 14 })} 写封信给${esc(p.name)}</button>` : ''}
      </div>
      <button class="btn btn-text" type="button" data-action="close-modal">合上人物志</button>
    </div>
  </div>`;
}

// 盐垭盆地手绘示意图（内嵌 SVG）
export function basinMapSVG() {
  return `<svg class="basin-map" viewBox="0 0 360 238" role="img" aria-label="盐垭盆地手绘示意图：北有界岭与砾洲，中有盐垭城，西有盐镜滩，西南向大盐海，东往回岸港。">
    <defs>
      <linearGradient id="mapSky" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="var(--map-bg-a)"/><stop offset="1" stop-color="var(--map-bg-b)"/></linearGradient>
      <radialGradient id="mapGlow" cx=".6" cy=".36" r=".5"><stop offset="0" stop-color="var(--map-accent)" stop-opacity=".28"/><stop offset="1" stop-color="var(--map-accent)" stop-opacity="0"/></radialGradient>
    </defs>
    <rect x="1" y="1" width="358" height="236" rx="14" fill="url(#mapSky)" stroke="var(--map-line)" stroke-width="1"/>
    <rect x="1" y="1" width="358" height="236" rx="14" fill="url(#mapGlow)"/>
    <g class="map-contours" fill="none" stroke="var(--map-contour)" stroke-width=".8" opacity=".55">
      <path d="M22 76 C60 38 128 44 162 62 S238 78 284 58 S330 64 342 86"/>
      <path d="M16 92 C58 60 118 62 154 82 S228 101 278 82 S322 88 343 108"/>
      <path d="M14 112 C57 86 108 86 142 103 S216 122 266 108 S312 116 343 132"/>
      <path d="M22 136 C64 116 108 116 140 130 S206 150 250 142 S298 150 330 166"/>
      <path d="M36 162 C74 145 110 148 142 160 S196 180 234 172"/>
      <path d="M52 190 C82 175 116 178 140 189 S182 206 214 200"/>
    </g>
    <g class="map-ridge" fill="var(--map-ridge)" opacity=".68">
      <path d="M28 36 L46 16 L60 33 L72 20 L86 38 L100 24 L116 40 L130 22 L146 40 L162 26 L176 42 L194 20 L212 38 L228 18 L246 40 L262 22 L278 39 L294 18 L310 40 L326 24 L340 40 L336 53 L304 48 L276 56 L246 50 L218 58 L188 52 L160 60 L132 52 L102 58 L72 50 L46 54 Z"/>
      <path d="M170 40 L193 26 L208 38 L225 25 L243 40 L260 28 L276 42 L262 49 L232 46 L206 51 L186 46 Z" fill="var(--map-ridge-dark)" opacity=".7"/>
    </g>
    <g class="map-water">
      <path d="M44 152 C66 136 102 136 116 152 C128 166 120 186 98 194 C74 202 42 194 30 178 C20 166 28 158 44 152 Z" fill="var(--map-water)" opacity=".82"/>
      <path d="M48 164 C66 154 88 154 102 164 M40 178 C58 170 84 170 104 180" fill="none" stroke="var(--map-water-ink)" stroke-width=".8" opacity=".65"/>
      <path d="M206 138 C228 130 250 134 265 146 C280 158 272 174 253 180 C233 186 210 178 201 164 C195 154 197 144 206 138 Z" fill="var(--map-water)" opacity=".3"/>
    </g>
    <g class="map-flow" fill="none" stroke="var(--map-water-ink)" stroke-width="1" stroke-dasharray="3 3" opacity=".8">
      <path d="M206 48 C196 64 184 78 168 90 C150 102 136 112 128 130"/>
      <path d="M128 130 C118 139 108 144 100 149"/>
      <path d="M78 92 C92 96 108 104 128 112"/>
    </g>
    <g class="map-route" fill="none" stroke="var(--map-route)" stroke-width="1.4" stroke-dasharray="1 4" stroke-linecap="round">
      <path d="M98 118 C126 108 150 104 174 112 S222 134 250 126"/>
      <path d="M176 112 C188 92 206 78 230 68"/>
      <path d="M250 126 C276 132 298 140 322 156"/>
    </g>
    <g class="map-places" font-family="Songti SC, serif">
      <g transform="translate(178 112)">
        <circle r="16" fill="none" stroke="var(--map-line-strong)" stroke-width=".8" opacity=".7"/>
        <circle r="10" fill="var(--map-accent)" opacity=".92"/>
        <circle r="4.2" fill="var(--map-bg-a)"/>
        <text y="-24" text-anchor="middle" class="map-label">盐垭城</text>
      </g>
      <g transform="translate(230 68)"><circle r="3" fill="var(--map-ink)"/><text y="-8" text-anchor="middle" class="map-label small">砾洲 · 界岭</text></g>
      <g transform="translate(98 118)"><circle r="2.7" fill="var(--map-water-ink)"/><text y="-9" text-anchor="middle" class="map-label small">滴井院</text></g>
      <g transform="translate(142 138)"><circle r="2.7" fill="var(--map-route)"/><text y="15" text-anchor="middle" class="map-label small">晒场</text></g>
      <g transform="translate(213 128)"><circle r="2.7" fill="var(--map-route)"/><text y="16" text-anchor="middle" class="map-label small">铃栈</text></g>
      <g transform="translate(119 86)"><circle r="2.5" fill="var(--map-ink)" opacity=".7"/><text x="-8" y="-5" text-anchor="end" class="map-label small">北哨</text></g>
      <text x="63" y="171" text-anchor="middle" class="map-label small muted">盐镜滩</text>
      <text x="244" y="160" text-anchor="middle" class="map-label small muted">盐镜海</text>
      <text x="36" y="224" class="map-label small muted">← 大盐海</text>
      <text x="324" y="224" text-anchor="end" class="map-label small muted">回岸港 →</text>
      <text x="16" y="18" class="map-label small muted">界 岭</text>
    </g>
    <g class="map-compass" transform="translate(334 28)">
      <circle r="11" fill="none" stroke="var(--map-line)" stroke-width=".8"/>
      <path d="M0 -8 L3 2 L0 0 L-3 2 Z" fill="var(--map-accent)"/>
      <text y="-14" text-anchor="middle" class="map-label small">N</text>
    </g>
    <text x="16" y="231" class="map-caption">盐垭盆地 · 手绘示意 · 不按比例</text>
  </svg>`;
}

function renderCodexBlock(b) {
  switch (b.type) {
    case 'paragraphs':
      return `<div class="cx-block cx-paras">${(b.items || []).map((p) => `<p>${esc(p)}</p>`).join('')}</div>`;
    case 'facts':
      return `<dl class="cx-block cx-facts">${(b.items || []).map((it) => `<div class="cx-fact"><dt>${esc(it.label)}</dt><dd><b>${esc(it.value)}</b>${it.note ? `<span>${esc(it.note)}</span>` : ''}</dd></div>`).join('')}</dl>`;
    case 'timeline':
      return `<ol class="cx-block cx-timeline">${(b.items || []).map((it) => `<li><span class="cx-tl-tag">${esc(it.tag)}</span><div><h4>${esc(it.title)}</h4><p>${esc(it.text)}</p></div></li>`).join('')}</ol>`;
    case 'cards':
      return `<div class="cx-block cx-cards">${(b.items || []).map((it) => `<article class="cx-card">${it.tag ? `<span class="cx-card-tag">${esc(it.tag)}</span>` : ''}<h4>${esc(it.title)}</h4><p>${esc(it.text)}</p></article>`).join('')}</div>`;
    case 'quote':
      return `<blockquote class="cx-block cx-quote"><p>“${esc(b.text)}”</p>${b.cite ? `<cite>— ${esc(b.cite)}</cite>` : ''}</blockquote>`;
    case 'note':
      return `<aside class="cx-block cx-note">${b.title ? `<h4>${esc(b.title)}</h4>` : ''}<p>${esc(b.text)}</p></aside>`;
    default:
      if (Array.isArray(b.items)) return renderCodexBlock({ type: 'paragraphs', items: b.items });
      return '';
  }
}

function codexContext(sectionId) {
  const sections = CODEX?.sections || [];
  const idx = Math.max(0, sections.findIndex((s) => s.id === sectionId));
  const sec = sections[idx] || { id: 'empty', nav: '图志', label: '图志', title: '图志尚在装订', lede: '', blocks: [] };
  return { sections, idx, sec, prev: sections[idx - 1], next: sections[idx + 1] };
}

// 左栏章节导航（可单独替换：切章时只更新 active 状态，不重建整个弹层，避免闪烁）。
export function renderCodexNav(sectionId) {
  const { sections, idx } = codexContext(sectionId);
  return sections.map((s, i) => `<button class="codex-nav-item${i === idx ? ' active' : ''}" type="button" data-action="codex-nav" data-section="${esc(s.id)}" aria-current="${i === idx ? 'page' : 'false'}">
      <span class="cx-num">${pad2(i + 1)}</span><span class="cx-nav-copy"><b>${esc(s.nav || s.label || s.title)}</b><small>${esc(s.kicker || s.title || '')}</small></span>${i === idx ? `<span class="cx-nav-mark">${icon('chevronRight', { size: 13 })}</span>` : ''}
    </button>`).join('');
}

// 右栏正文（切章时只替换这一块；外层 .codex-shell / .codex-backdrop 保持挂载，不重播入场动画）。
export function renderCodexArticle(sectionId) {
  const { idx, sec, prev, next } = codexContext(sectionId);
  return `<article class="codex-main" id="codex-main" tabindex="-1">
      <button class="icon-btn modal-close codex-close" type="button" data-action="close-modal" aria-label="合上图志" title="合上图志">${icon('close', { size: 19 })}</button>
      <header class="codex-head">
        <div class="modal-kicker">${esc(sec.label || `0${idx + 1} / 图志`)}</div>
        <h2 class="codex-title" id="modal-title">${esc(sec.title)}</h2>
        ${sec.lede ? `<p class="codex-lede">${esc(sec.lede)}</p>` : ''}
      </header>
      <div class="codex-blocks">${(sec.blocks || []).map(renderCodexBlock).join('')}</div>
      <div class="codex-pager">
        ${prev ? `<button class="btn btn-text" type="button" data-action="codex-nav" data-section="${esc(prev.id)}">${icon('arrowLeft', { size: 14 })} ${esc(prev.nav || prev.title)}</button>` : '<span></span>'}
        ${next ? `<button class="btn btn-outline" type="button" data-action="codex-nav" data-section="${esc(next.id)}">${esc(next.nav || next.title)} ${icon('arrowRight', { size: 14 })}</button>` : `<button class="btn btn-outline" type="button" data-action="close-modal">合上图志 ${icon('check', { size: 14 })}</button>`}
      </div>
    </article>`;
}

export function renderCodexModal(sectionId) {
  const { idx } = codexContext(sectionId);
  return `<div class="codex-shell">
    <aside class="codex-side">
      <div class="codex-brand"><span class="brand-seal small">晞</span><div><b>晞壤图志</b><small>${esc(CODEX?.lastUpdated || '归历 213 年 · 枯橙季')}</small></div></div>
      <div class="codex-map-wrap">${basinMapSVG()}</div>
      <nav class="codex-nav" aria-label="图志章节">${renderCodexNav(sectionId)}</nav>
      <p class="codex-side-note">${icon('ear', { size: 13 })} 图志可在任何时刻翻开。关掉它，盐垭还在原处等你。</p>
    </aside>
    ${renderCodexArticle(sectionId)}
  </div>`;
}

export function renderHowtoModal() {
  const steps = GAME.howTo.steps.map((s) => `<div class="howto-step"><span class="howto-n">${esc(s.n)}</span><div><h4>${esc(s.title)}</h4><p>${esc(s.text)}</p></div></div>`).join('');
  return `<div class="modal-card howto-card" role="document">
    <button class="icon-btn modal-close" type="button" data-action="close-modal" aria-label="关闭玩法说明">${icon('close', { size: 18 })}</button>
    <div class="modal-kicker">听汐使手册 <i>·</i> ${esc(GAME.motto)}</div>
    <h2 class="outcome-title" id="modal-title">${esc(GAME.howTo.title)}</h2>
    <p class="modal-lede">${esc(GAME.journey)}</p>
    <div class="howto-steps">${steps}</div>
    <div class="howto-notes">
      <div><span>${icon('compass', { size: 15 })} 看这片城</span><p>拖拽空白处环绕盐垭，滚轮或双指缩放；点地图上的地标，或底部行旅，镜头会带你过去。左侧三件难事与右侧心潮表会随你的选择而变。</p></div>
      <div><span>${icon('ear', { size: 15 })} 关于「赢」</span><p>这不是打怪升级的游戏。你没有军队，也不能命令谁。七种结局里，没有一种能让所有人满意；但有一些，能让更多人愿意把明年的灯点起来。</p></div>
      <div><span>${icon('book', { size: 15 })} 手记与存档</span><p>${esc(GAME.howTo.note)} 图志与人物志随时可读；手记页可下载整季的季志。</p></div>
    </div>
    <div class="modal-actions"><button class="btn btn-primary" type="button" data-action="close-modal" data-autofocus>知道了，去听 ${icon('arrowRight', { size: 15 })}</button></div>
  </div>`;
}

export function renderMenuModal(state, d) {
  const t = getTurnMeta(state.turn);
  return `<div class="modal-card menu-card" role="document">
    <button class="icon-btn modal-close" type="button" data-action="close-modal" aria-label="关闭菜单">${icon('close', { size: 18 })}</button>
    <div class="modal-kicker">季中 <i>·</i> 歇一歇耳朵</div>
    <h2 class="outcome-title" id="modal-title">把这一旬，先放在这里</h2>
    <p class="modal-lede">${esc(t.name)} · ${esc(t.epithet)}。进度会自动留在这台设备上；合上页面，下次还能接着听。</p>
    <div class="menu-list">
      <button type="button" class="menu-row" data-action="close-modal"><span>${icon('ear', { size: 18 })} 继续这一季</span>${icon('chevronRight', { size: 15 })}</button>
      <button type="button" class="menu-row" data-action="open-howto"><span>${icon('help', { size: 18 })} 玩法说明</span>${icon('chevronRight', { size: 15 })}</button>
      <button type="button" class="menu-row" data-action="open-codex" data-from="game"><span>${icon('book', { size: 18 })} 翻开图志</span>${icon('chevronRight', { size: 15 })}</button>
      <button type="button" class="menu-row" data-action="download-journal"><span>${icon('download', { size: 18 })} 抄下这一季的季志</span>${icon('chevronRight', { size: 15 })}</button>
      <button type="button" class="menu-row" data-action="to-title"><span>${icon('restart', { size: 18 })} 回到标题页 <small>自动保存</small></span>${icon('chevronRight', { size: 15 })}</button>
      <button type="button" class="menu-row danger" data-action="confirm-new" data-from="menu"><span>${icon('close', { size: 18 })} 重新开始这一季</span>${icon('chevronRight', { size: 15 })}</button>
    </div>
    <p class="menu-foot">${icon('spark', { size: 13 })} 这一季已经走到 ${pad2(state.turn)} / 12 旬。</p>
  </div>`;
}

export function renderConfirmNewModal() {
  return `<div class="modal-card confirm-card" role="alertdialog">
    <div class="prologue-crest">${icon('restart', { size: 25 })}</div>
    <div class="modal-kicker">重新开季</div>
    <h2 class="outcome-title" id="modal-title">把这一季翻回第一页？</h2>
    <p class="modal-lede">新的十二旬会从头开始，旧进度将被覆盖。若想把这一季留下来，先合上这一页，在菜单里「抄下季志」。</p>
    <div class="modal-actions between">
      <button class="btn btn-text" type="button" data-action="close-modal" data-autofocus>再想想</button>
      <button class="btn btn-primary" type="button" data-action="confirm-new">翻回第一页 ${icon('arrowRight', { size: 15 })}</button>
    </div>
  </div>`;
}

export function renderJournalModal(state) {
  const groups = new Map();
  for (const e of state.journal || []) {
    if (!groups.has(e.turn)) groups.set(e.turn, []);
    groups.get(e.turn).push(e);
  }
  let html = '';
  for (const [turn, entries] of [...groups.entries()].sort((a, b) => a[0] - b[0])) {
    const tm = getTurnMeta(turn);
    html += `<section class="journal-turn"><div class="jt-head"><span class="jt-num">第 ${pad2(turn)} 旬</span><h3>${esc(tm.name)} <em>${esc(tm.epithet)}</em></h3></div>${entries.map((e) => journalItem(e)).join('')}</section>`;
  }
  const clueHTML = (state.clues || []).length
    ? (state.clues || []).map((c) => `<div class="clue-line"><span class="clue-pin"></span><p>${esc(c.text)}</p></div>`).join('')
    : '<p class="empty-note">还没有线索。</p>';
  return `<div class="modal-card journal-card" role="document">
    <button class="icon-btn modal-close" type="button" data-action="close-modal" aria-label="合上手记">${icon('close', { size: 18 })}</button>
    <div class="modal-kicker">听汐使手记 <i>·</i> 归历 213 年 · 枯橙季</div>
    <h2 class="outcome-title" id="modal-title">这一季，你听见了什么</h2>
    <p class="modal-lede">${state.journal?.length ? `已落笔 ${state.journal.length} 条。` : '还没有落笔。'}每一次选择、每一盏心灯，和盐垭自己在夜里的账，都在这里。</p>
    <div class="journal-clues"><div class="block-head"><span class="block-title">${icon('eye', { size: 15 })} 线索</span></div>${clueHTML}</div>
    <div class="journal-full">${html || '<div class="empty-note">手记还是空白。听第一件旬事之后，这里会留下你的笔迹。</div>'}</div>
    <div class="modal-actions between"><button class="btn btn-outline" type="button" data-action="download-journal">${icon('download', { size: 15 })} 抄下这一季</button><button class="btn btn-primary" type="button" data-action="close-modal">合上手记</button></div>
  </div>`;
}

// ─────────────────────────── 结局页 ───────────────────────────
export function renderEndingPage(state, d, page) {
  const tone = page.tone || ['#f2a45c', '#ffd39a'];
  const epi = (page.epilogues || []).map((e) => {
    const p = PEOPLE_BY_ID[e.npcId] || {};
    return `<article class="epi-card" style="--npc:${p.accent || '#e8b676'}">
      <span class="epi-seal">${esc((e.name || p.name || '?')[0])}</span>
      <div class="epi-copy"><div class="epi-name"><b>${esc(e.name || p.name || '')}</b><small>${esc(p.shortRole || '')}</small></div><p>${esc(e.text)}</p></div>
    </article>`;
  }).join('');
  const verdicts = (page.verdicts || []).map((v, i) => `<div class="verdict-card"><span class="verdict-num">0${i + 1}</span><div><span class="verdict-label">${esc(v.label)}</span><h4>${esc(v.title)}</h4><p>${esc(v.text)}</p></div></div>`).join('');
  const statRows = ['water', 'food', 'livelihood', 'trust', 'burnout', 'border', 'standing'].map((k) => {
    const s = d.statuses[k];
    return `<div class="ending-stat-row tone-${s.tone}" title="${esc(s.detail)}"><span class="es-name">${esc(s.label)}</span><div class="thin-bar ${s.tone}"><i style="width:${Math.max(3, s.value)}%"></i></div><b>${s.value}</b><em>${esc(s.text)}</em></div>`;
  }).join('');
  const macro = ['prices', 'jobs', 'debt'].map((k) => {
    const m = MACRO_META_BY_KEY[k], s = d.statuses[k];
    return `<span class="end-macro tone-${s.tone}">${esc(m.label)} <b>${s.value}${m.unit || ''}</b> <em>${esc(s.text)}</em></span>`;
  }).join('');
  return `
  <header class="ending-top">
    <button class="brand" type="button" data-action="to-title" aria-label="回到标题页">
      <span class="brand-seal">晞</span><span class="brand-name">晞壤 <em>心潮</em></span>
    </button>
    <span class="ending-top-mid">季末评议会 <i>·</i> 归历 213 年 · 枯橙季</span>
    <div class="ending-top-actions">
      <button class="top-btn" type="button" data-action="open-codex" data-from="ending">${icon('book', { size: 16 })} 图志</button>
      <button class="top-btn" type="button" data-action="open-journal">${icon('note', { size: 16 })} 手记</button>
      <button class="top-btn icon-only" type="button" data-action="toggle-sound" aria-label="切换声音" aria-pressed="false" title="声音"><span class="ico" data-icon="soundOff" data-icon-size="17"></span></button>
    </div>
  </header>
  <div class="ending-wrap">
    <section class="ending-hero">
      <div class="ending-hero-mark">${icon(page.glyph || 'tide', { size: 30 })}</div>
      <div class="ending-kicker">${esc(page.kicker || '季末评语')}</div>
      <h1 class="ending-title">${esc(page.name)}</h1>
      <div class="ending-en">${esc(page.en || '')}</div>
      <p class="ending-lede">${esc(page.lede || '')}</p>
      <div class="ending-hero-meta"><span>${esc(getTurnMeta(12).name)} · 潮生祭</span><i></i><span>共 ${state.journal?.length || 0} 笔手记</span><i></i><span>${esc(page.name)}</span></div>
    </section>
    <div class="ending-columns">
      <article class="ending-narrative">
        ${paras(page.body)}
        <blockquote class="ending-closing">${esc(page.closing || '')}</blockquote>
      </article>
      <aside class="ending-aside">
        <div class="ending-paper"><span class="paper-kicker">${icon('book', { size: 13 })} 《盐垭旬报》季末头版</span><h3>${esc(page.headline || '')}</h3></div>
        <section class="ending-verdicts"><div class="block-head"><span class="block-title">三件难事的评语</span><span class="block-sub">季末评议会</span></div>${verdicts}</section>
        <section class="ending-stats"><div class="block-head"><span class="block-title">这一季的盐垭</span><span class="block-sub">最终读数</span></div>${statRows}<div class="end-macros">${macro}</div></section>
      </aside>
    </div>
    <section class="ending-epi-wrap">
      <div class="ending-section-head"><span class="modal-kicker">后来</span><h2>他们还在盐垭</h2><p>这一季没有把谁变成英雄。日子只是接着往前流。</p></div>
      <div class="epi-grid">${epi}</div>
    </section>
    <section class="ending-cta">
      <div class="ending-cta-copy"><span class="modal-kicker">余韵</span><h2>把耳朵，交给下一季？</h2><p>${esc(page.replayHint || '再走一季，会听见不一样的水声。')}</p></div>
      <div class="ending-buttons">
        <button class="btn btn-primary btn-large" type="button" data-action="ending-new">再走一季 ${icon('restart', { size: 16 })}</button>
        <button class="btn btn-outline" type="button" data-action="download-journal">${icon('download', { size: 15 })} 抄下这一季的季志</button>
        <button class="btn btn-text" type="button" data-action="open-journal">回望手记</button>
        <button class="btn btn-text" type="button" data-action="to-title">回到标题页</button>
      </div>
    </section>
    <footer class="ending-foot">
      <span>《晞壤 · 心潮》 <i>·</i> ${esc(GAME.edition)}</span>
      <span>这里没有海啸，只有心潮。 <i>·</i> 先听，再答。</span>
    </footer>
  </div>`;
}

export { pad2 };
