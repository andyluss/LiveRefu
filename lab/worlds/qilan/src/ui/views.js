// 《栖澜 · 万卷潮》的 HTML 视图层：纯函数，返回字符串。
// main.js 负责状态、事件与弹层管理；这里只管“长什么样、写什么字”。

import { icon } from './icons.js';
import {
  GAME, LOCATIONS, LOCATION_BY_ID, LOOSE_PAGES, LOOSE_PAGE_BY_ID,
  TRACKS, TRACK_BY_ID, MODES, MODE_BY_ID, ACCESS_POLICIES, BUDGET_MODES,
  ROBOTS, ROBOT_BY_ID, ROBOT_POLICIES, ROBOT_LEVEL_COST, EDITIONS, EDITION_BY_ID,
  METHODS, METHOD_BY_ID, PHASE_SECONDS, SEASON_PHASES, phaseInfo,
} from '../content/world.js';
import { APPRENTICES } from '../content/apprentices.js';
import { VOLUMES } from '../content/volumes.js';
import { ORAL_HISTORIES } from '../content/codex.js';
import { ENDINGS, ENDING_FATES } from '../content/endings.js';
import {
  computeEffects, stateWarnings, guideTasks, eventOptionChips, optionForState,
  fmt1, fmtDelta, volumeCount, graduatedCount, trackVolumeCount, trackVolumeBonus,
  readyForFinale, endingSignals, apprenticeStatus, robotUpgradeInfo, isRobotResting,
} from '../sim/selectors.js';
import { canStartLesson } from '../sim/engine.js';
import { ENDING_CRITERIA } from '../sim/ending.js';
import { PHENOLOGIES, phenoForPhase, phenoLabel, treeWhisper } from '../content/phenology.js';
import { robotAge, unlockedRobotLogs, questionJar } from '../content/robotYears.js';
import { pageScrollEndingHTML, pageScrollGalleryHTML } from './pageScroll.js';
import { collationEndingHTML, collationGalleryHTML } from './collation.js';
import { tidePoolHTML, tidePoolEndingHTML, tidePoolGalleryHTML } from './tidePool.js';
import { shoreEntryHTML } from './shore.js';
import {
  chronicalOf, findChronicle, getPrevChronicle, returnNoteChoices, RETURN_NOTE_BY_ID,
  findReturnNote, buildLiveEchoes, buildYearRingLines, chronicleStats,
} from '../sim/chronicle.js';

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
const n0 = (v) => Math.round(Number(v) || 0);
const clampPct = (v) => Math.max(0, Math.min(100, Number(v) || 0));

const PATH_LABELS = {
  tang: { poet: '留馆 · 编《潮间诗选》', teacher: '驻岛诗教 · 夜校写诗', envoy: '瞬答内容顾问 · 驻外诗人' },
  li: { curator: '守浮根圃 · 做草木的守卷人', teacher: '带夜校孩子下潮间带', seed: '去外岛 · 建浮根分馆' },
  man: { scholar: '留馆 · 开「星图与潮汐」课题', envoy: '瞬答驻外观察员', 'jury-stay': '公开答辩后 · 留馆', 'jury-leave': '公开答辩后 · 去瞬答' },
};
export function pathLabel(appId, app) {
  if (!app?.path) return '已出师';
  return PATH_LABELS[appId]?.[app.path] || (app.stayed === false ? '去往岛外' : '留馆');
}

export function formatElapsed(sec) {
  const s = Math.max(0, Math.round(sec));
  if (s < 60) return `${s} 秒`;
  const m = Math.floor(s / 60), r = s % 60;
  if (m < 60) return r ? `${m} 分 ${r} 秒` : `${m} 分钟`;
  const h = Math.floor(m / 60), mm = m % 60;
  return mm ? `${h} 小时 ${mm} 分` : `${h} 小时`;
}

const GUIDE_ICONS = { slots: 'spark', lesson: 'quill', volume: 'scroll', loose: 'pages' };
const NOTE_LABELS = { system: '馆务', event: '来信', lesson: '课记', volume: '入藏', page: '游页', defense: '出师', finale: '望潮夜', idle: '归馆笺', robot: '缄默机' };
const NOTE_ICONS = { system: 'info', event: 'desk', lesson: 'quill', volume: 'scroll', page: 'pages', defense: 'flag', finale: 'moonStars', idle: 'waves', robot: 'boundary' };

// ── 小部件 ──────────────────────────────────────────────────────────────────
function pulseBar(label, value, tone) {
  return `<div class="pulse-row tone-${tone}"><div class="pulse-top"><span>${esc(label)}</span><b>${n0(value)}</b></div><div class="pulse-track"><i style="width:${clampPct(value)}%"></i></div></div>`;
}
function deltaChip(d) {
  const labels = { pages: '活页', insight: '烛思', readers: '阅众', cash: '卷贝', trust: '公信', boundary: '边界', morale: '馆心' };
  const out = [];
  for (const [k, v] of Object.entries(d || {})) {
    if (!v) continue;
    out.push(`<span class="chip ${v > 0 ? 'chip-good' : 'chip-bad'}">${labels[k] || k} ${fmtDelta(v)}</span>`);
  }
  return out.join('');
}
function optionChipsHTML(opt, state) {
  const chips = eventOptionChips(opt);
  return chips.map((c) => `<span class="chip chip-${c.tone}">${esc(c.text)}</span>`).join('');
}

// ── 浮岛 HUD 侧栏（桌面） ───────────────────────────────────────────────────
export function sideStatusHTML(state) {
  if (!state) return '';
  const fx = computeEffects(state);
  const guide = guideTasks(state);
  const next = guide.find((g) => !g.done);
  const warns = stateWarnings(state);
  return `
    <div class="ss-card">
      <div class="ss-head"><span class="ss-kicker">馆势</span><span class="ss-en">PULSE OF THE HALL</span></div>
      ${pulseBar('公信', state.trust, 'mint')}
      ${pulseBar('人机边界', state.boundary, 'sky')}
      ${pulseBar('馆心', state.morale, 'coral')}
      <div class="ss-divider"></div>
      <div class="ss-rate-head"><span>本潮在长</span><small>每潮 / 结算后到账</small></div>
      <div class="ss-rates">
        <span title="活页">${icon('pages', 14)} <b>${fmtDelta(fx.rates.pages)}</b></span>
        <span title="烛思">${icon('insight', 14)} <b>${fmtDelta(fx.rates.insight)}</b></span>
        <span title="阅众">${icon('readers', 14)} <b>${fmtDelta(fx.rates.readers)}</b></span>
        <span title="卷贝净额">${icon('cash', 14)} <b class="${fx.cash.net >= 0 ? 'pos' : 'neg'}">${fmtDelta(fx.cash.net)}</b></span>
      </div>
      ${warns.length ? `<div class="ss-warn">${warns.slice(0, 2).map((w) => `<p class="warn-${w.tone}">${icon(w.tone === 'info' ? 'info' : 'warn', 14)}<span>${esc(w.text)}</span></p>`).join('')}</div>` : `<p class="ss-calm">${icon('leaf', 14)} 潮面平稳，灯芯正好。</p>`}
      <div class="ss-guide">
        <div class="ss-guide-cap"><span>案头便笺</span><small>想做就做，不急</small></div>
        ${next ? `<p>${icon(GUIDE_ICONS[next.id] || 'spark', 15)} <span>${esc(next.label)}</span></p>` : `<p>${icon('check', 15)} <span>便笺上的事都做过了，喝茶去。</span></p>`}
      </div>
      <div class="ss-keys"><span><kbd>WASD</kbd> 走</span><span><kbd>E</kbd> 进窗</span><span><kbd>拖</kbd> 环视</span><span><kbd>1–7</kbd> 七窗</span></div>
    </div>`;
}

// ── 潮窗牌（地图钉）与底栏 ──────────────────────────────────────────────────
export function pinsHTML() {
  const locs = LOCATIONS.map((l) => `<button class="world-pin" type="button" data-entity="world-pin-${l.id}" data-act="go-location" data-anchor="${l.id}" data-location="${l.id}" data-key="pin-${l.id}" style="--lc:${l.color}" aria-label="前往${esc(l.name)}"><span class="wp-glyph">${esc(l.glyph)}</span><span class="wp-name">${esc(l.name)}</span><span class="wp-stem"></span></button>`).join('');
  const desk = `<button class="world-pin world-pin-desk" type="button" data-entity="world-pin-desk" data-act="open-desk-scene" data-anchor="desk" data-key="pin-desk" hidden aria-label="听潮埠的旧木案：图志、馆运簿、须知与小柜"><span class="wp-glyph">案</span><span class="wp-name">听潮埠案头</span><span class="wp-stem"></span></button>`;
  return locs + desk;
}
export function dockHTML() {
  return LOCATIONS.map((l) => `<button class="dock-loc" type="button" data-action="go-location" data-location="${l.id}" data-key="dock-${l.id}" style="--lc:${l.color}" aria-label="前往${esc(l.name)}：${esc(l.tagline)}"><span class="dock-glyph">${esc(l.glyph)}</span><span class="dock-text"><b>${esc(l.name)}</b><small>${esc(l.en.split(' ')[0])}</small></span></button>`).join('');
}
export function promptHTML(nearby, worldFailed = false) {
  if (!nearby) return '';
  if (nearby.type === 'page') {
    const p = LOOSE_PAGE_BY_ID[nearby.id];
    return `<button class="prompt-inner" type="button" data-action="interact" data-key="prompt"><span class="prompt-key">E</span><span class="prompt-ico">${icon('pages', 18)}</span><span class="prompt-text"><b>拾起游页</b><small>${esc(p?.title || '风里落下的一页')}</small></span><span class="prompt-go">${icon('arrowRight', 16)}</span></button>`;
  }
  const l = LOCATION_BY_ID[nearby.id];
  if (!l) return '';
  return `<button class="prompt-inner" type="button" data-action="interact" data-key="prompt"><span class="prompt-key">E</span><span class="prompt-ico loc-ico" style="--lc:${l.color}">${esc(l.glyph)}</span><span class="prompt-text"><b>走进${esc(l.name)}</b><small>${esc(l.residentLine.length > 28 ? l.residentLine.slice(0, 27) + '…' : l.residentLine)}</small></span><span class="prompt-go">${icon('arrowRight', 16)}</span></button>`;
}

// ── 潮心馆：三股潮眼 ────────────────────────────────────────────────────────
function slotCard(state, i, ui) {
  const slot = state.slots[i];
  const sp = slot ? computeEffects(state).slots[i] : null;
  const editing = ui.slotEdit === i;
  const track = slot ? TRACK_BY_ID[slot.track] : null;
  const mode = slot ? MODE_BY_ID[slot.mode] : null;
  const outputChips = sp ? [
    sp.pages > 0.05 ? `<span class="out-chip">${icon('pages', 13)} ${fmt1(sp.pages)} 页</span>` : '',
    sp.insight > 0.05 ? `<span class="out-chip">${icon('insight', 13)} ${fmt1(sp.insight)} 思</span>` : '',
    sp.readers > 0.05 ? `<span class="out-chip">${icon('readers', 13)} ${fmt1(sp.readers)} 阅</span>` : '',
    sp.trust > 0.05 ? `<span class="out-chip">${icon('trust', 13)} ${fmt1(sp.trust)} 信</span>` : '',
    sp.boundary > 0.05 ? `<span class="out-chip">${icon('boundary', 13)} ${fmt1(sp.boundary)} 界</span>` : '',
    sp.morale > 0.05 ? `<span class="out-chip">${icon('morale', 13)} ${fmt1(sp.morale)} 心</span>` : '',
    sp.cash > 0.05 ? `<span class="out-chip">${icon('cash', 13)} ${fmt1(sp.cash)} 贝</span>` : '',
  ].filter(Boolean).join('') : '';
  return `
    <section class="slot-card ${slot ? '' : 'is-empty'} ${editing ? 'is-editing' : ''}" style="--tc:${track?.color || '#6ac9c0'}">
      <div class="slot-top">
        <div class="slot-no">0${i + 1}</div>
        <div class="slot-current">
          ${slot ? `<div class="slot-name"><span class="slot-glyph">${esc(track.glyph)}</span><b>${esc(track.name)}</b><span class="slot-mode">· ${esc(mode.name)}</span></div><p>${esc(mode.desc)}</p>` : `<div class="slot-name"><b>一股空着的潮眼</b></div><p>还没定下卷种与读法。潮水会从这里空过去。</p>`}
        </div>
        <button class="slot-edit-btn" type="button" data-action="slot-edit" data-slot="${i}" data-key="slot-edit-${i}" aria-expanded="${editing ? 'true' : 'false'}">${editing ? '收起' : slot ? '调整' : '定下卷流'}</button>
      </div>
      ${slot ? `<div class="slot-output"><span class="so-cap">本潮每槽</span>${outputChips}<span class="so-vol">藏卷加成 +${Math.round((sp.volMul - 1) * 100)}%</span></div>` : ''}
      ${editing ? `<div class="slot-editor">
        <div class="editor-label"><b>卷种</b><span>这扇潮眼，照看哪一种知识？同卷种入藏越多，产出越高。</span></div>
        <div class="track-grid">${TRACKS.map((t) => {
          const on = slot?.track === t.id;
          const n = trackVolumeCount(state, t.id);
          return `<button class="track-choice ${on ? 'is-on' : ''}" type="button" data-action="slot-track" data-slot="${i}" data-track="${t.id}" data-key="slot-${i}-track-${t.id}" style="--tc:${t.color}" aria-pressed="${on}"><span class="tc-glyph">${esc(t.glyph)}</span><span class="tc-main"><b>${esc(t.name)}</b><small>${esc(t.bonusText)}</small></span><span class="tc-vol">${n ? `已藏 ${n}` : '未藏'}</span></button>`;
        }).join('')}</div>
        <div class="editor-label"><b>读法</b><span>同一卷书，读给谁听，怎么读？</span></div>
        <div class="mode-grid">${MODES.map((m) => {
          const on = slot?.mode === m.id;
          return `<button class="mode-choice ${on ? 'is-on' : ''}" type="button" data-action="slot-mode" data-slot="${i}" data-mode="${m.id}" data-key="slot-${i}-mode-${m.id}" aria-pressed="${on}" ${!slot ? 'disabled' : ''}><span class="mc-glyph">${esc(m.glyph)}</span><span class="mc-main"><b>${esc(m.name)}</b><small>${esc(m.long)}</small></span></button>`;
        }).join('')}</div>
        <p class="editor-tip">${icon('info', 14)} 换卷种时保留当前读法；想清空这一槽，先定下读法再收起。选好后潮眼立刻按新配置转动。</p>
      </div>` : ''}
    </section>`;
}
function heartPanel(state, ui) {
  const fx = computeEffects(state);
  const filled = state.slots.filter(Boolean).length;
  const info = fx.phaseInfo;
  const totals = [
    ['pages', '活页', fx.rates.pages], ['insight', '烛思', fx.rates.insight], ['readers', '阅众', fx.rates.readers],
    ['cash', '卷贝（须结算）', fx.cash.craft], ['trust', '公信', fx.rates.trust], ['boundary', '边界', fx.rates.boundary], ['morale', '馆心', fx.rates.morale],
  ];
  return `
    <div class="ph-intro">
      <p>三股潮眼绕着树根缓缓转动。你定下<strong>卷种</strong>与<strong>读法</strong>，活页、烛思、阅众与卷贝便顺着潮水长出来。</p>
      <span class="tide-badge tide-${info.tide}">${icon(info.tide === 'up' ? 'waves' : 'moon', 14)} ${esc(info.tideName)} · ${esc(info.tideHint)}</span>
    </div>
    ${filled < 3 ? `<div class="hint-banner">${icon('spark', 16)}<span>还有 <b>${3 - filled}</b> 股潮眼空着。定下卷种与读法，本潮的产出立刻会变。</span></div>` : ''}
    <div class="slot-list">${[0, 1, 2].map((i) => slotCard(state, i, ui)).join('')}</div>
    <section class="panel-section tide-total">
      <div class="ps-head"><h3>三股合流</h3><span>本潮预计，结算后到账</span></div>
      <div class="total-grid">${totals.map(([k, label, v]) => `<div class="total-cell"><span class="total-ico">${icon(k === 'cash' ? 'cash' : k, 16)}</span><span><small>${label}</small><b class="${k === 'cash' ? 'pos' : ''}">${fmtDelta(v)}</b></span></div>`).join('')}</div>
      <p class="panel-note">${icon('info', 13)} 活页与烛思随潮钟实时流入；卷贝、共阅收入与支出在每一潮结束时结算。退潮时烛思 ×1.25，涨潮时活页 ×1.2。</p>
    </section>
    <details class="panel-lore"><summary>${icon('leaf', 15)} 这扇窗的来历</summary><p>${esc(LOCATION_BY_ID.heart.desc)}</p><blockquote>“${esc(LOCATION_BY_ID.heart.quote)}”<cite>${esc(LOCATION_BY_ID.heart.quoteBy)}</cite></blockquote></details>`;
}

// ── 育才院 ──────────────────────────────────────────────────────────────────
function methodCost(m) {
  if (m.cost.pages) return `−${m.cost.pages} 活页`;
  if (m.cost.insight) return `−${m.cost.insight} 烛思`;
  return '免费';
}
function apprenticeCard(state, info) {
  const a = state.apprentices[info.id];
  const st = apprenticeStatus(state, info.id);
  const liked = info.likedMethod;
  const likedMethod = METHOD_BY_ID[liked];
  const noteMatch = [...state.notes].reverse().find((n) => n.kind === 'lesson' && String(n.title).startsWith(info.name));
  const stageTitles = (info.stages || []).map((s) => `${s.name} · ${s.title}`);
  let body = '';
  if (a.graduated) {
    const fate = ENDING_FATES[info.id]?.[a.path] || ENDING_FATES[info.id]?.none || '';
    body = `<div class="grad-box"><span class="grad-stamp">出师</span><div><b>${esc(pathLabel(info.id, a))}</b><p>${esc(fate)}</p></div></div>`;
  } else if (a.task) {
    const m = METHOD_BY_ID[a.task.methodId] || METHOD_BY_ID.close;
    const total = a.task.totalSec || 1;
    const remain = Math.max(0, a.task.remainingSec || 0);
    const pct = Math.min(100, Math.max(0, (1 - remain / total) * 100));
    body = `<div class="lesson-progress">
      <div class="lp-head"><span>${icon('quill', 15)} 正在 ${esc(m.name)} · 第 ${a.stage + 1} 程</span><b>还剩 ${Math.ceil(remain)} 秒</b></div>
      <div class="lp-bar"><i style="width:${pct}%"></i></div>
      <p>${esc(m.blurb || '')} 潮钟走过这一程，她就会带回一段课记。</p>
    </div>`;
  } else if (a.stage >= 3) {
    body = `<div class="defense-box"><div><b>三段课业已满</b><p>${esc(info.defenseReadyText || '她准备好了。该你为她主持出师答辩。')}</p></div><button class="btn btn-primary btn-small" type="button" data-action="start-defense" data-app="${info.id}" data-key="defense-${info.id}">主持出师答辩 ${icon('arrowRight', 15)}</button></div>`;
  } else {
    const nextStage = info.stages?.[a.stage];
    body = `<div class="teach-block">
      <div class="teach-head"><span>下一程 <b>${esc(nextStage?.name || '')}</b> · ${esc(nextStage?.title || '')}</span><small>合拍教法：${esc(likedMethod?.name || '')}（${esc(info.likedNote || '')}）</small></div>
      <div class="method-grid">${METHODS.map((m) => {
        const can = canStartLesson(state, info.id, m.id);
        const isLiked = m.id === liked;
        return `<button class="method-btn ${isLiked ? 'is-liked' : ''}" type="button" data-action="start-lesson" data-app="${info.id}" data-method="${m.id}" data-key="lesson-${info.id}-${m.id}" ${can ? '' : 'disabled'} aria-label="${esc(m.name)}：${esc(m.detail)}">
          <span class="mb-top"><span class="mb-name">${esc(m.name)}${isLiked ? '<i>合拍</i>' : ''}</span><span class="mb-cost">${methodCost(m)}</span></span>
          <span class="mb-time">${m.phases} 潮</span>
          <span class="mb-detail">${esc(m.detail.replace(/^.*?→ /, ''))}</span>
        </button>`;
      }).join('')}</div>
    </div>`;
  }
  return `
    <article class="app-card ${a.graduated ? 'is-graduated' : ''}" style="--ac:${info.color}">
      <div class="app-head">
        <div class="app-seal" aria-hidden="true">${esc(info.glyph || info.name.slice(0, 1))}</div>
        <div class="app-title"><h3>${esc(info.name)} <small>${esc(info.age)} 岁 · ${esc(info.role)}</small></h3><div class="app-ear">${esc(info.ears || '')}</div></div>
        <div class="app-bond" title="一起读过的书、熬过的夜"><span>羁绊</span><b>${a.bond || 0}</b></div>
      </div>
      <p class="app-quote">“${esc(info.quote || '')}”</p>
      <div class="stage-pips" aria-label="学段进度">${(info.stages || []).map((s, i) => `<div class="stage-pip ${i < a.stage || a.graduated ? 'is-done' : ''} ${i === a.stage && !a.graduated ? 'is-now' : ''}"><i>${i < a.stage || a.graduated ? icon('check', 11) : i + 1}</i><span><b>${esc(s.name)}</b><small>${esc(s.title)}</small></span></div>`).join('')}</div>
      ${body}
      ${noteMatch ? `<p class="app-lastnote">${icon('quill', 13)} <span>${esc(noteMatch.title.replace(/^.*?· /, ''))} —— ${esc(noteMatch.text.length > 64 ? noteMatch.text.slice(0, 62) + '…' : noteMatch.text)}</span></p>` : ''}
    </article>`;
}
function academyPanel(state) {
  const lastNotes = [...state.notes].filter((n) => n.kind === 'lesson').slice(-3).reverse();
  return `
    <div class="ph-intro"><p>半开的圆形讲堂，六盏风灯。三位学徒在这里跟读、下田、立卷。带读一程要花时间；出师那天，她们会自己决定要去哪里。</p><span class="tide-badge">${icon('quill', 14)} 三位学徒 · 三段课业 · 一场答辩</span></div>
    <div class="app-list">${APPRENTICES.map((a) => apprenticeCard(state, a)).join('')}</div>
    ${lastNotes.length ? `<section class="panel-section"><div class="ps-head"><h3>最近的课记</h3><span>从她们手里接过来的</span></div><ul class="lesson-note-list">${lastNotes.map((n) => `<li><b>${esc(n.title)}</b><p>${esc(n.text)}</p></li>`).join('')}</ul></section>` : ''}
    <div class="panel-note">${icon('info', 13)} 课业在潮钟走过时完成；打开馆务与图志时潮钟暂歇。若望潮夜已到，没出师的学徒也会带着未完的课业进入后来。</div>`;
}

// ── 织卷坊 ──────────────────────────────────────────────────────────────────
function atelierPanel(state, ui) {
  const trackId = TRACK_BY_ID[ui.atelierTrack] ? ui.atelierTrack : 'nature';
  const track = TRACK_BY_ID[trackId];
  const vols = VOLUMES.filter((v) => v.track === trackId);
  const count = volumeCount(state);
  const volMul = trackVolumeBonus(state, trackId);
  return `
    <div class="ph-intro"><p>把潮眼长出的散页，校勘、穿线、压平，缝成可以传下去的藏卷。十八卷，三种装帧；同卷种入藏越多，那扇潮眼越有底气。</p><span class="tide-badge">${icon('scroll', 14)} 藏卷 ${count} / 18</span></div>
    <div class="atelier-tabs" role="tablist" aria-label="卷种">${TRACKS.map((t) => {
      const n = VOLUMES.filter((v) => v.track === t.id && state.curated[v.id]).length;
      return `<button class="at-tab ${t.id === trackId ? 'is-on' : ''}" type="button" role="tab" aria-selected="${t.id === trackId}" data-action="atelier-track" data-track="${t.id}" data-key="at-tab-${t.id}" style="--tc:${t.color}"><span class="at-glyph">${esc(t.glyph)}</span><span>${esc(t.name)}</span><small>${n} / 3</small></button>`;
    }).join('')}</div>
    <div class="atelier-head" style="--tc:${track.color}">
      <div><h3>${esc(track.name)} <small>${esc(track.en)}</small></h3><p>${esc(track.long || track.desc)}</p></div>
      <div class="atelier-bonus"><small>藏卷加成</small><b>+${Math.round((volMul - 1) * 100)}%</b><span>${esc(track.bonusText)} · ×${volMul.toFixed(2)}</span></div>
    </div>
    <div class="volume-list">${vols.map((v) => {
      const edId = state.curated[v.id];
      const ed = edId ? EDITION_BY_ID[edId] : null;
      if (ed) {
        return `<article class="volume-card is-curated" style="--tc:${track.color}">
          <div class="v-head"><div><span class="v-kicker">已入藏 · ${esc(ed.name)}</span><h3>《${esc(v.title)}》</h3><div class="v-author">${esc(v.author)} · ${esc(v.year)}</div></div><span class="v-stamp">藏</span></div>
          <blockquote class="v-excerpt">${esc(v.excerpt)}</blockquote>
          <div class="v-inscription">${esc(v.inscription || '')}</div>
        </article>`;
      }
      return `<article class="volume-card" style="--tc:${track.color}">
        <div class="v-head"><div><span class="v-kicker">未校勘 · 等待一双手</span><h3>《${esc(v.title)}》</h3><div class="v-author">${esc(v.author)} · ${esc(v.year)}</div></div><span class="v-en">${esc(v.en || '')}</span></div>
        <p class="v-teaser">${esc(v.teaser)}</p>
        <div class="edition-row">${EDITIONS.map((e) => {
          const can = state.pages + 1e-6 >= e.pages;
          const chips = Object.entries(e.delta).map(([k, val]) => `<span>${k === 'insight' ? '烛思' : k === 'trust' ? '公信' : k === 'readers' ? '阅众' : k === 'cash' ? '卷贝' : '馆心'} +${val}</span>`).join('');
          return `<button class="edition-btn edition-${e.id}" type="button" data-action="curate" data-volume="${v.id}" data-edition="${e.id}" data-key="curate-${v.id}-${e.id}" ${can ? '' : 'disabled'} aria-label="以${esc(e.name)}入藏《${esc(v.title)}》：${esc(e.detail)}">
            <span class="eb-top"><i>${esc(e.glyph)}</i><b>${esc(e.name)}</b><em>${e.pages} 页</em></span>
            <span class="eb-delta">${chips}</span>
            <span class="eb-desc">${esc(e.desc)}</span>
          </button>`;
        }).join('')}</div>
      </article>`;
    }).join('')}</div>
    ${bookMendHTML(state)}
    ${state.pages < 11 ? `<div class="hint-banner">${icon('info', 16)}<span>活页还不太够。可以回潮心馆调一调读法，或等下一潮。</span></div>` : ''}
    <div class="panel-note">${icon('info', 13)} 每一卷入藏都会为同卷种提供永久 +12% 潮眼加成；入藏的版本会影响当刻的烛思、阅众、卷贝或馆心，也会被记进图志的「卷灵」。</div>`;
}

// ── 青芷账房 ────────────────────────────────────────────────────────────────
function ledgerPanel(state) {
  const fx = computeEffects(state);
  const c = fx.cash;
  const warns = stateWarnings(state).filter((w) => ['cash-negative', 'cash-projected', 'distress', 'loan', 'energy'].includes(w.id));
  const crowdMax = 2;
  const crowdLeft = crowdMax - state.crowdFunds;
  const crowdNext = state.crowdFunds === 0 ? 55 : 35;
  const crowdBlocked = state.crowdFunds >= crowdMax || state.phase - state.lastCrowdPhase < 2;
  const commissionLeft = 3 - state.commissions;
  const canCommission = state.commissions < 3 && state.pages >= 6;
  const ledgers = state.ledger.slice(-3).reverse();
  return `
    <div class="ledger-hero">
      <div class="lh-main"><small>账上卷贝</small><b class="${state.cash < 0 ? 'neg' : ''}">${n0(state.cash)}<i> 贝</i></b></div>
      <div class="lh-side"><div><small>本潮预计净额</small><b class="${c.net >= 0 ? 'pos' : 'neg'}">${fmtDelta(c.net)}</b></div><div><small>结算后预计</small><b class="${c.projectedCash < 0 ? 'neg' : ''}">${n0(c.projectedCash)} 贝</b></div></div>
    </div>
    ${warns.length ? `<div class="ledger-warns">${warns.map((w) => `<p class="warn-${w.tone}">${icon('warn', 14)}<span>${esc(w.text)}</span></p>`).join('')}</div>` : ''}
    <section class="panel-section cashflow">
      <div class="ps-head"><h3>这一潮的进出</h3><span>离结算约 ${Math.max(0, Math.ceil((1 - state.phaseT) * PHASE_SECONDS))} 秒</span></div>
      <div class="flow-list">${c.lines.map((l) => `<div class="flow-row ${l.kind}"><span class="fl-label">${esc(l.label)}${l.detail ? `<small>${esc(l.detail)}</small>` : ''}</span><b class="${l.amount >= 0 ? 'pos' : 'neg'}">${l.amount >= 0 ? '+' : '−'}${Math.abs(l.amount)}</b></div>`).join('')}</div>
      <div class="flow-total"><span>本潮净额</span><b class="${c.net >= 0 ? 'pos' : 'neg'}">${fmtDelta(c.net)} 贝</b></div>
    </section>
    <section class="panel-section">
      <div class="ps-head"><h3>共阅方案</h3><span>门开多大，灯怎么续</span></div>
      <div class="choice-grid three">${ACCESS_POLICIES.map((p) => `<button class="choice-card ${state.accessPolicy === p.id ? 'is-on' : ''}" type="button" data-action="set-access" data-id="${p.id}" data-key="access-${p.id}" aria-pressed="${state.accessPolicy === p.id}"><span class="cc-glyph">${esc(p.glyph)}</span><b>${esc(p.name)}</b><small>${esc(p.desc)}</small><em>${esc(p.detail)}</em></button>`).join('')}</div>
    </section>
    <section class="panel-section">
      <div class="ps-head"><h3>用度</h3><span>多一勺灯油，还是多一分余粮</span></div>
      <div class="choice-grid three compact">${BUDGET_MODES.map((b) => `<button class="choice-card ${state.budgetMode === b.id ? 'is-on' : ''}" type="button" data-action="set-budget" data-id="${b.id}" data-key="budget-${b.id}" aria-pressed="${state.budgetMode === b.id}"><span class="cc-glyph">${esc(b.glyph)}</span><b>${esc(b.name)}</b><small>${esc(b.desc)}</small><em>${esc(b.detail)}</em></button>`).join('')}</div>
    </section>
    <section class="panel-section">
      <div class="ps-head"><h3>周转与借款</h3><span>栗伯说：能自己周转，就别轻易欠潮水</span></div>
      <div class="action-rows">
        <div class="action-row"><div><b>发起共筹 <small>每季 ${crowdMax} 次 · 间隔 2 潮</small></b><p>向岛民与旧读者说明难处，认一份灯油钱。${crowdLeft > 0 ? `下一次可得 ${crowdNext} 贝。` : '这一季的共筹已经用完了。'}</p><span class="action-meta">公信 −1 · 馆心 +1 · 已用 ${state.crowdFunds}/${crowdMax}</span></div><button class="btn btn-glass btn-small" type="button" data-action="crowdfund" data-key="crowdfund" ${crowdBlocked ? 'disabled' : ''}>${crowdBlocked ? (crowdLeft <= 0 ? '已筹满' : '再等一潮') : `发起共筹 +${crowdNext} 贝`}</button></div>
        <div class="action-row"><div><b>接一单代工修裱 <small>每季 3 次</small></b><p>邻岛书肆送来的受潮账册。花 6 页底纸，换 16 枚卷贝。已接 ${state.commissions}/3。</p><span class="action-meta">−6 活页 → +16 卷贝</span></div><button class="btn btn-glass btn-small" type="button" data-action="commission" data-key="commission" ${canCommission ? '' : 'disabled'}>${state.commissions >= 3 ? '本季已接满' : '接一单代工'}</button></div>
        <div class="action-row"><div><b>文脉银行 · 短期借款</b>${state.loan ? `<p>借据还在算盘下：${state.loan.dueAmount} 贝将于第 ${state.loan.duePhase} 潮结算时自动扣还。若不提前还清，到期余额不足会记违约。</p><span class="action-meta">已借 ${state.loan.principal} 贝 · 到期还 ${state.loan.dueAmount} 贝</span>` : `<p>向文脉银行借一季的周转：此刻 +120 贝，4 潮后还 140 贝。每季只能借一次。</p><span class="action-meta">＋120 贝 · 4 潮后 −140 贝${state.flags.loanTaken ? ' · 本季已借过' : ''}</span>`}</div>
          ${state.loan ? `<button class="btn btn-glass btn-small" type="button" data-action="repay-loan" data-key="repay-loan" ${state.cash >= state.loan.dueAmount ? '' : 'disabled'}>提前还清 ${state.loan.dueAmount} 贝</button>` : `<button class="btn btn-glass btn-small" type="button" data-action="take-loan" data-key="take-loan" ${state.flags.loanTaken ? 'disabled' : ''}>借 120 贝</button>`}
        </div>
      </div>
    </section>
    <section class="panel-section">
      <div class="ps-head"><h3>上潮账册</h3><span>每一潮落灯时，账房都会记下</span></div>
      ${ledgers.length ? `<div class="ledger-list">${ledgers.map((l) => `<div class="ledger-row"><span><b>第 ${l.phase} 潮 · ${esc(l.dayLabel)} ${esc(l.partName)}</b><small>收 ${l.income} · 支 ${l.expenses}${l.loan ? ` · 借款${l.loan.status === 'repaid' ? '已还' : '违约'} ${l.loan.amount}` : ''}</small></span><b class="${l.net >= 0 ? 'pos' : 'neg'}">${fmtDelta(l.net)}</b><em>余 ${n0(l.cashAfter)}</em></div>`).join('')}</div>` : `<p class="empty-note">第一潮的账还在等入夜。潮钟走过这一潮，这里会多一行墨迹。</p>`}
    </section>
    <blockquote class="panel-quote">“账是冷的，账后面的人得是热的。”<cite>—— 栗伯</cite></blockquote>`;
}

// ── 缄默库 ──────────────────────────────────────────────────────────────────
function quietPanel(state) {
  const coPilot = state.robotPolicy === 'copilot';
  const sealed = state.robotPolicy === 'sealed';
  const restingId = state.robotRest && state.robotRest.phase === state.phase ? state.robotRest.id : null;
  const jar = questionJar(state);
  const jarCount = jar.filter((q) => q.collected).length;
  return `
    <div class="ph-intro"><p>三台受控的缄默机在这里充电、归架、补纸、检索。它们只做窄任务，每一条日志都要人复核。三缄不是捆住机器的绳，是递给人的扶手。</p><span class="tide-badge">${icon('boundary', 14)} 人机边界 ${n0(state.boundary)}</span></div>
    <section class="panel-section">
      <div class="ps-head"><h3>缄默机的规矩</h3><span>三缄 · 共驾 · 封存</span></div>
      <div class="choice-grid three">${ROBOT_POLICIES.map((p) => `<button class="choice-card ${state.robotPolicy === p.id ? 'is-on' : ''}" type="button" data-action="set-robot-policy" data-id="${p.id}" data-key="policy-${p.id}" aria-pressed="${state.robotPolicy === p.id}"><span class="cc-glyph">${esc(p.glyph)}</span><b>${esc(p.name)}</b><small>${esc(p.desc)}</small><em>${esc(p.detail)}</em></button>`).join('')}</div>
    </section>
    <section class="panel-section">
      <div class="ps-head"><h3>三台缄默机</h3><span>${sealed ? '现在都盖着防尘布' : '在值 · 限位器按等级生效'}</span></div>
      <div class="robot-list">${ROBOTS.map((r) => {
        const lv = state.robots[r.id] || 1;
        const up = robotUpgradeInfo(state, r.id);
        const isRest = restingId === r.id;
        const otherRest = !!restingId && !isRest;
        const logs = unlockedRobotLogs(state, r.id);
        const openLogs = logs.filter((l) => l.unlocked);
        const lockedN = logs.length - openLogs.length;
        return `<article class="robot-card ${sealed ? 'is-sealed' : ''} ${isRest ? 'is-resting' : ''}" style="--rc:${r.color}">
          <div class="robot-head"><div class="robot-badge">${esc(r.glyph)}</div><div class="robot-title"><span class="robot-code">${esc(r.code)}</span><h3>${esc(r.name)} <small>${esc(r.en)}</small></h3><div class="robot-role">${esc(r.role)}</div></div><div class="robot-lv" aria-label="限位等级 ${lv} / 3">${[1, 2, 3].map((i) => `<i class="${i <= lv ? 'on' : ''}"></i>`).join('')}<small>限位 ${lv} / 3</small></div></div>
          <p class="robot-desc">${esc(r.desc)}</p>
          <div class="robot-effect"><span>${sealed ? '封存中，效果静默' : isRest ? '轮休中 · 这一潮只休息，不工作' : esc(r.effect(lv, coPilot))}</span><em>“${esc(r.limit)}”</em></div>
          <div class="robot-years"><div class="ry-head"><span>机龄 ${robotAge(state)} 潮</span><small>旧日志 ${openLogs.length} / ${logs.length} 页${isRest ? ' · 轮休中' : ''}</small></div>${openLogs.map((l) => `<div class="ry-log"><b>${esc(l.title)}</b><p>${esc(l.text)}</p></div>`).join('')}${lockedN ? `<p class="ry-locked">${icon('lock', 12)} 还有 ${lockedN} 页旧日志没翻出来：再守几潮，或让它轮休一潮。</p>` : ''}</div>
          <div class="robot-foot"><span class="robot-usage">三缄：不代答 · 不擅断 · 不越夜</span><span class="robot-btns"><button class="btn btn-glass btn-small" type="button" data-action="rest-robot" data-robot="${r.id}" data-key="rest-${r.id}" ${sealed || isRest || otherRest ? 'disabled' : ''}>${isRest ? '轮休中 · 下一潮回岗' : otherRest ? '这潮已有一台在歇' : '让它轮休一潮'}</button>${up.maxed ? `<span class="maxed">限位器已到最高档</span>` : `<button class="btn btn-glass btn-small" type="button" data-action="upgrade-robot" data-robot="${r.id}" data-key="upgrade-${r.id}" ${up.canAfford ? '' : 'disabled'}>升级限位器 · ${up.cost.cash} 贝 + ${up.cost.insight} 烛思</button>`}</span></div>
        </article>`;
      }).join('')}</div>
    </section>
    <section class="panel-section robot-jar" aria-label="听贝的问题罐">
      <div class="ps-head"><h3>听贝的问题罐</h3><span>${jarCount} 个答不上来的问题 · 不代答，只收着</span></div>
      <div class="jar-list">${jar.filter((q) => q.collected).map((q, i) => `<blockquote class="jar-q"><span>${i + 1}</span><p>“${esc(q.text)}”</p></blockquote>`).join('') || '<p class="empty-note">问题罐还是空的。听贝要再听几潮，才敢把答不上来的问题留下来。</p>'}</div>
      <p class="panel-note">${icon('info', 13)} 它不替你答。答不上来的问题被留在罐里；问题比答案值得收着。</p>
    </section>
    <div class="panel-note">${icon('info', 13)} 三缄：边界每潮 +0.5；共驾：机器效果 ×1.25，边界每潮 −1.8；封存：机器不生效，边界 +0.9、馆心 −0.4。事件会因你如何用它们而改变走向。</div>
    <blockquote class="panel-quote">“界线不是墙，是扶手。”<cite>—— 闻砚，缄默库门楣</cite></blockquote>`;
}

// ── v1.2 代谢小循环：残页回浆 / 旧书修补 ──────────────────────────────────
function scrapMendHTML(state) {
  const m = state.mending || { scraps: 0, mendedScraps: 0 };
  const has = (m.scraps || 0) > 0;
  const can = has && state.insight >= 1;
  return `<section class="panel-section mending mending-scrap" aria-label="残页回浆">
    <div class="ps-head"><h3>残页回浆</h3><span>${has ? `潮水在石缝里留下 ${m.scraps} 页残页` : '潮水暂时没再送来残页'}</span></div>
    <p class="mending-line">被浪泡软的旧页，字迹还认得一半。泡软、抄清、重新抄进纸里——它又长出两页新活页。${m.mendedScraps ? `本季已回浆 ${m.mendedScraps} 页。` : ''}</p>
    <div class="mending-row"><span class="action-meta">−1 烛思 → +2 活页 · +1 馆心 · 案头多一笔手记</span><button class="btn btn-glass btn-small" type="button" data-action="mend-scrap" data-key="mend-scrap" ${can ? '' : 'disabled'}>${has ? (state.insight >= 1 ? '把残页抄回新纸' : '烛思不够 · 先去读一页') : '等下一回潮水'}</button></div>
  </section>`;
}
function bookMendHTML(state) {
  const m = state.mending || { books: 0, mendedBooks: 0 };
  const has = (m.books || 0) > 0;
  const can = has && state.pages >= 2 && state.insight >= 1;
  return `<section class="panel-section mending mending-book" aria-label="旧书修补">
    <div class="ps-head"><h3>旧书修补</h3><span>${has ? `窗边放着 ${m.books} 册受潮的旧书` : '暂时没有受潮的旧书'}</span></div>
    <p class="mending-line">掀开鼓起来的书页，一页页垫上吸水纸。书没有变新；它只是又可以被借走了。${m.mendedBooks ? `本季已修好 ${m.mendedBooks} 册。` : ''}</p>
    <div class="mending-row"><span class="action-meta">−2 活页 · −1 烛思 → +2 馆心 · +1 公信 · 案头多一笔手记</span><button class="btn btn-glass btn-small" type="button" data-action="mend-book" data-key="mend-book" ${can ? '' : 'disabled'}>${has ? (state.pages < 2 ? '活页不够 · 先留一页给它' : state.insight < 1 ? '烛思不够 · 先慢下来' : '把它修回架上') : '等下一回潮水'}</button></div>
  </section>`;
}

// ── 浮根圃 ──────────────────────────────────────────────────────────────────
function gardenPanel(state, worldFailed = false) {
  const found = new Set(state.foundPages || []);
  const looseRows = LOOSE_PAGES.map((p) => found.has(p.id)
    ? `<div class="loose-row is-found"><span class="loose-mark">${icon('check', 14)}</span><div><b>${esc(p.title)}</b><p>${esc(p.text)}</p></div></div>`
    : `<div class="loose-row"><span class="loose-mark">${icon('pages', 14)}</span><div><b>${esc(p.title)}</b><small>风把它落在岛上某处，走近发光的纸页，按 E 或点提示拾起。</small></div></div>`).join('');
  return `
    <div class="ph-intro"><p>万卷岛最老的一片园子。纸蕨、育字苔、会发光的大根在这里慢慢长；岛民的口述、歌谣、菜谱与忌讳也在这里被收下。</p><span class="tide-badge">${icon('sprout', 14)} 游页 ${found.size} / ${LOOSE_PAGES.length}</span></div>
    ${shoreEntryHTML(state)}
    ${tidePoolHTML(state)}
    <section class="panel-section">
      <div class="ps-head"><h3>听根 · 岛上的口述</h3><span>坐下来，把耳朵借给风</span></div>
      <div class="oral-list">${ORAL_HISTORIES.map((o, i) => `<details class="oral-card" ${i === 0 ? 'open' : ''}><summary><span class="oral-no">0${i + 1}</span><span><b>${esc(o.title)}</b><small>口述 · ${esc(o.teller || '岛民')}</small></span>${icon('chevronDown', 16)}</summary><div class="oral-body"><p>${esc(o.text)}</p></div></details>`).join('')}</div>
    </section>
    <section class="panel-section">
      <div class="ps-head"><h3>风里的游页</h3><span>找到后可以读一读，也会得到几页活页</span></div>
      <div class="loose-list">${looseRows}</div>
      ${worldFailed ? `<div class="hint-banner">${icon('info', 16)}<span>3D 浮岛暂时没有加载。若你愿意，可以先从风里拾一张：<button class="btn btn-glass btn-small" type="button" data-action="fallback-collect" data-key="fallback-collect" ${found.size >= LOOSE_PAGES.length ? 'disabled' : ''}>代拾一张游页</button></span></div>` : ''}
    </section>
    ${scrapMendHTML(state)}
    <blockquote class="panel-quote">“一棵草的名字被人叫对了，它就不算白长。”<cite>—— 苔婆</cite></blockquote>`;
}

// ── 望潮台 ──────────────────────────────────────────────────────────────────
function terracePanel(state) {
  const sig = endingSignals(state);
  const info = phaseInfo(state.phase, state.phaseT);
  const ready = sig.ready;
  const stats = [
    ['藏卷', sig.volumes, '/ 18'], ['烛思', n0(state.insight), ''], ['阅众', sig.readers, ''], ['公信', sig.trust, '/ 100'],
    ['边界', sig.boundary, '/ 100'], ['馆心', sig.morale, '/ 100'], ['卷贝', sig.cash, '贝'], ['出师', sig.graduates, '/ 3'],
  ];
  return `
    <div class="ph-intro"><p>岛的最北端，半圈白栏伸向海面。站在这里能看见潮水在岛下换气。十二潮满后，你要在这里主持望潮夜：把这一季的账、人和书，面向潮水念一遍，馆运便有了名字。</p><span class="tide-badge">${icon('moonStars', 14)} ${ready ? '十二潮已满 · 可主持望潮夜' : `还要走 ${Math.max(1, SEASON_PHASES - state.phase + 1)} 潮`}</span></div>
    ${ready && state.flags.finaleHeld ? `<p class="afterglow-line">${icon('moon', 14)} ${state.afterglow > 0 ? `余潮还剩 ${state.afterglow} 潮；慢慢收尾，不必着急。` : '余潮已尽。可以去望潮台「收灯过冬」，也可以继续留馆守夜。'}</p>` : ''}
    ${ready ? `<div class="finale-ready"><div class="fr-mark">${icon('moonStars', 30)}</div><div><h3>潮心树的叶子已经亮过了</h3><p>十二潮走完了。你可以现在上望潮台举灯，也可以继续在长潮里把没做完的事做完——望潮夜会一直等你。</p></div></div>`
      : `<div class="finale-progress"><div class="fp-row"><span>十二潮的进度</span><b>第 ${Math.min(state.phase, SEASON_PHASES)} / ${SEASON_PHASES} 潮</b></div><div class="fp-bar"><i style="width:${Math.min(100, ((Math.min(state.phase, SEASON_PHASES) - 1 + state.phaseT) / SEASON_PHASES) * 100)}%"></i></div><p>等最后一潮的灯落下，望潮台的铜铃会自己响。别急，潮水不催人。</p></div>`}
    <section class="panel-section">
      <div class="ps-head"><h3>望潮夜会读到的东西</h3><span>此刻的馆势 · 没有标准答案</span></div>
      <div class="terrace-stats">${stats.map(([label, val, unit]) => `<div class="ts-cell"><small>${label}</small><b>${val}<i>${unit}</i></b></div>`).join('')}</div>
      ${sig.distress > 0 ? `<p class="ledger-warn-inline">${icon('warn', 14)} 本季已有 ${sig.distress} 次入不敷出${sig.cash < 0 ? '；账上还在透支' : ''}。望潮夜会把它们一并念出来。</p>` : ''}
    </section>
    <div class="terrace-actions">
      <button class="btn ${ready ? 'btn-primary' : 'btn-disabled'} btn-wide" type="button" data-action="hold-finale" data-key="hold-finale" ${ready ? '' : 'disabled'}>${ready ? `主持望潮夜 ${icon('moonStars', 18)}` : `十二潮未满 · 还差 ${Math.max(1, SEASON_PHASES - state.phase + 1)} 潮`}</button>
      <button class="btn btn-glass" type="button" data-action="enter-idle" data-key="terrace-idle">${icon('moon', 16)} 留馆听一会儿潮</button>
      <button class="btn btn-quiet" type="button" data-action="open-endings" data-key="terrace-endings">翻翻馆运簿 ${icon('book', 15)}</button>
      ${ready && state.flags.finaleHeld ? `<button class="btn btn-glass" type="button" data-action="close-season" data-key="terrace-close">${icon('leaf', 16)} 收灯过冬</button>` : ''}
      ${ready ? `<button class="btn btn-glass" type="button" data-action="enter-night-watch" data-key="terrace-night-watch">${icon('moonStars', 16)} 守夜</button>` : ''}
    </div>
    <p class="panel-note">${icon('info', 13)} 落定馆运后可回到馆中，余下三潮慢慢收尾；之后可「收灯过冬」开新一季，或「守夜」静静看一会儿。馆运簿会留下你抵达过的每一岸。</p>
    <blockquote class="panel-quote">“潮水不催人，它只是按时回来。”<cite>—— 闻溪</cite></blockquote>`;
}

export function panelHTML(locId, state, ui = {}, worldFailed = false) {
  const loc = LOCATION_BY_ID[locId];
  if (!loc || !state) return '';
  const bodies = {
    heart: () => heartPanel(state, ui),
    academy: () => academyPanel(state),
    atelier: () => atelierPanel(state, ui),
    ledger: () => ledgerPanel(state),
    quiet: () => quietPanel(state),
    garden: () => gardenPanel(state, worldFailed),
    terrace: () => terracePanel(state),
  };
  return `
    <header class="panel-head">
      <div class="ph-left"><span class="ph-glyph" style="--lc:${loc.color}" aria-hidden="true">${esc(loc.glyph)}</span><div><div class="ph-eyebrow">第 ${loc.order} 扇潮窗 · ${esc(loc.en)}</div><h2 id="panel-title" tabindex="-1">${esc(loc.name)}</h2></div></div>
      <button class="icon-btn panel-close" type="button" data-action="close-panel" aria-label="合上这扇窗，回到岛上">${icon('close', 20)}</button>
    </header>
    <div class="panel-tagline"><span>${esc(loc.tagline)}</span><em>${esc(loc.resident)}</em></div>
    ${bodies[locId]?.() || ''}
    <footer class="panel-foot"><span>${esc(loc.quote)}</span><small>${esc(loc.quoteBy)}</small></footer>`;
}

// ── 通用弹层头 ──────────────────────────────────────────────────────────────
function sheetHead(kicker, title, sub = '', iconName = 'spark') {
  return `<header class="sheet-head"><div class="sh-main"><div class="sheet-kicker">${icon(iconName, 15)} ${esc(kicker)}</div><h2 id="sheet-title">${esc(title)}</h2>${sub ? `<p>${esc(sub)}</p>` : ''}</div><button class="icon-btn sheet-close" type="button" data-action="close-modal" data-autofocus aria-label="合上">${icon('close', 20)}</button></header>`;
}

// ── 馆势总览 ────────────────────────────────────────────────────────────────
export function overviewHTML(state) {
  if (!state) return '';
  const fx = computeEffects(state);
  const guide = guideTasks(state);
  const warns = stateWarnings(state);
  const vol = volumeCount(state);
  const access = ACCESS_POLICIES.find((p) => p.id === state.accessPolicy);
  const budget = BUDGET_MODES.find((b) => b.id === state.budgetMode);
  const policy = ROBOT_POLICIES.find((p) => p.id === state.robotPolicy);
  return `<div class="sheet overview-sheet">
    ${sheetHead('馆势 · THE HALL’S PULSE', '把这一季的灯、账与人，摊在一张桌上', '所有数字都会随你的选择与潮汐变化。', 'chart')}
    <div class="ov-pulses">
      <div class="ov-pulse tone-mint"><small>公信</small><b>${n0(state.trust)}</b><div class="pulse-track"><i style="width:${clampPct(state.trust)}%"></i></div><span>岛民还愿不愿意把「知识」交给你</span></div>
      <div class="ov-pulse tone-sky"><small>人机边界</small><b>${n0(state.boundary)}</b><div class="pulse-track"><i style="width:${clampPct(state.boundary)}%"></i></div><span>人还自己发问、自己判断的分寸</span></div>
      <div class="ov-pulse tone-coral"><small>馆心</small><b>${n0(state.morale)}</b><div class="pulse-track"><i style="width:${clampPct(state.morale)}%"></i></div><span>馆员、学徒与常来的人愿不愿留下</span></div>
    </div>
    ${warns.length ? `<div class="ov-warns">${warns.map((w) => `<p class="warn-${w.tone}">${icon(w.tone === 'info' ? 'info' : 'warn', 14)}<span>${esc(w.text)}</span></p>`).join('')}</div>` : `<p class="ov-calm">${icon('leaf', 15)} 潮面平稳：账上还有余粮，灯芯也正好。</p>`}
    <div class="ov-grid">
      <section class="ov-card">
        <h3>资源与藏卷</h3>
        <div class="ov-stats">
          <div><small>活页</small><b>${n0(state.pages)}</b></div><div><small>烛思</small><b>${n0(state.insight)}</b></div>
          <div><small>阅众</small><b>${n0(state.readers)}</b></div><div><small>卷贝</small><b class="${state.cash < 0 ? 'neg' : ''}">${n0(state.cash)}</b></div>
          <div><small>藏卷</small><b>${vol} <i>/ 18</i></b></div><div><small>出师</small><b>${graduatedCount(state)} <i>/ 3</i></b></div>
        </div>
      </section>
      <section class="ov-card">
        <h3>这一潮的进出</h3>
        <div class="ov-rate-grid">
          <div>${icon('pages', 15)}<span>活页</span><b>${fmtDelta(fx.rates.pages)}</b></div><div>${icon('insight', 15)}<span>烛思</span><b>${fmtDelta(fx.rates.insight)}</b></div>
          <div>${icon('readers', 15)}<span>阅众</span><b>${fmtDelta(fx.rates.readers)}</b></div><div>${icon('cash', 15)}<span>净额</span><b class="${fx.cash.net >= 0 ? 'pos' : 'neg'}">${fmtDelta(fx.cash.net)} 贝</b></div>
        </div>
        <p class="ov-mini">收入 ${fx.cash.income} 贝 · 支出 ${fx.cash.expenses} 贝 · 结算后约 ${n0(fx.cash.projectedCash)} 贝${state.loan ? ` · 借款 ${state.loan.dueAmount} 贝 @ 第 ${state.loan.duePhase} 潮` : ''}</p>
      </section>
      <section class="ov-card">
        <h3>此刻的馆策</h3>
        <ul class="ov-kv">
          <li><span>共阅方案</span><b>${esc(access?.name || '—')}</b></li>
          <li><span>用度</span><b>${esc(budget?.name || '—')}</b></li>
          <li><span>缄默机</span><b>${esc(policy?.name || '—')}</b></li>
          <li><span>文脉信托定补</span><b>${state.grant} 贝 / 潮</b></li>
          <li><span>瞬答合作</span><b>${state.flags.dealFull ? '万卷云全量授权' : state.flags.dealSearch ? '只读检索窗' : state.flags.dealRestructured ? '已收回授权' : state.flags.dealDeclined ? '已谢绝' : '未签'}</b></li>
          <li><span>财务危机</span><b>${state.distress} 次入不敷出${state.flags.loanDefaulted ? ' · 借款违约' : ''}</b></li>
        </ul>
      </section>
      <section class="ov-card">
        <h3>学徒与缄默机</h3>
        <ul class="ov-kv">
          ${APPRENTICES.map((a) => { const s = state.apprentices[a.id]; return `<li><span>${esc(a.name)}</span><b>${s.graduated ? `已出师 · ${esc(pathLabel(a.id, s))}` : s.stage >= 3 ? '待出师答辩' : s.task ? `第 ${s.stage + 1} 程进行中` : `第 ${s.stage + 1} 程未开`}</b></li>`; }).join('')}
          ${ROBOTS.map((r) => `<li><span>${esc(r.name)} ${esc(r.code)}</span><b>限位 ${state.robots[r.id] || 1} / 3${state.robotPolicy === 'sealed' ? ' · 封存' : ' · 在值'}</b></li>`).join('')}
        </ul>
      </section>
      <section class="ov-card ov-guide-card">
        <h3>案头便笺</h3>
        <ul class="ov-guide">${guide.map((g) => `<li class="${g.done ? 'is-done' : ''}"><span>${g.done ? icon('check', 14) : icon(GUIDE_ICONS[g.id] || 'spark', 14)}</span><div><b>${esc(g.label)}</b><small>${esc(g.detail)}</small></div></li>`).join('')}</ul>
      </section>
      <section class="ov-card">
        <h3>最近发生</h3>
        <ul class="ov-notes">${[...state.notes].slice(-4).reverse().map((nt) => `<li><small>${esc(nt.phaseLabel || '')} · ${esc(NOTE_LABELS[nt.kind] || '馆务')}</small><b>${esc(nt.title)}</b></li>`).join('') || '<li class="empty">还没有笔记。</li>'}</ul>
      </section>
    </div>
    ${islandPulseHTML(state)}
    <div class="sheet-foot"><button class="btn btn-primary" type="button" data-action="close-modal">合上总览</button></div>
  </div>`;
}

// ── 岛脉 · 代谢一页（v1.2）─────────────────────────────────────────────────
export function islandPulseHTML(state) {
  if (!state) return '';
  const fx = computeEffects(state);
  const access = ACCESS_POLICIES.find((p) => p.id === state.accessPolicy);
  return `<section class="island-pulse" aria-label="岛脉 · 代谢一页">
    <div class="ip-head"><div><div class="ip-kicker">岛脉 · THE ISLAND’S METABOLISM</div><h3>这一季，什么在流动</h3></div><span>每潮实际值 · 不含潮息</span></div>
    <div class="ip-flow">
      <div class="ip-node ip-node-tree"><span class="ip-glyph" aria-hidden="true">树</span><small>潮心树 · 三股潮眼</small><b>${fmtDelta(fx.rates.pages)} 活页</b><em>${fmtDelta(fx.rates.insight)} 烛思 · ${fmtDelta(fx.rates.readers)} 阅众 / 潮</em></div>
      <div class="ip-arrow" aria-hidden="true">→</div>
      <div class="ip-node ip-node-hall"><span class="ip-glyph" aria-hidden="true">育</span><small>育才院 · 织卷坊</small><b>${graduatedCount(state)} 人出师</b><em>${volumeCount(state)} 卷入藏 · ${state.apprentices ? Object.values(state.apprentices).filter((a) => a.task).length : 0} 程课业在读</em></div>
      <div class="ip-arrow" aria-hidden="true">→</div>
      <div class="ip-node ip-node-readers"><span class="ip-glyph" aria-hidden="true">阅</span><small>共阅 · ${esc(access?.name || '共阅')}</small><b>${Math.round(state.readers)} 位读者</b><em>公信 ${Math.round(state.trust)} · 馆心 ${Math.round(state.morale)}</em></div>
      <div class="ip-arrow" aria-hidden="true">→</div>
      <div class="ip-node ip-node-ledger"><span class="ip-glyph" aria-hidden="true">账</span><small>青芷账房 · 再回到灯与根</small><b>${fmtDelta(fx.cash.net)} 贝 / 潮</b><em>收入 ${fx.cash.income} · 支出 ${fx.cash.expenses} · 现 ${Math.round(state.cash)} 贝</em></div>
    </div>
    <div class="ip-foot"><p><b>落下来的</b>：纸屑、旧页与灯灰被页蛾、纸蕨与潮水带回土里；读过的书、离开的人与长过的枝，成为下一季的年轮。</p><p><b>眼下要紧的</b>：${esc(stateWarnings(state)[0]?.text || '潮面平稳，灯芯正好。')}</p></div>
  </section>`;
}

// ── 案头 ────────────────────────────────────────────────────────────────────
// ── 岛历 · 四候（v1.2）──────────────────────────────────────────────────────
export function phenologyHTML(state) {
  if (!state) return '';
  const cur = phenoForPhase(state.phase);
  const cells = PHENOLOGIES.map((p) => `<div class="pheno-cell ${p.id === cur.id ? 'is-now' : ''}" style="--pc:${p.color}"><span class="pheno-glyph" aria-hidden="true">${esc(p.glyph)}</span><b>${esc(p.name)}</b><small>${esc(p.label)}</small></div>`).join('');
  return `<section class="desk-phenology" aria-label="岛历 · 四候">
    <div class="ps-head"><h3>岛历 · 四候</h3><span>现在 · ${esc(phenoLabel(state.phase))}</span></div>
    <div class="pheno-strip">${cells}</div>
    <p class="pheno-line">${esc(cur.line)} <button class="btn btn-glass btn-small pheno-listen" type="button" data-action="listen-tree">${icon('leaf', 14)} 听树</button></p>
  </section>`;
}

export function deskHTML(state, meta = {}) {
  if (!state) return '';
  const guide = guideTasks(state);
  const notes = [...state.notes].slice(-30).reverse();
  const prev = getPrevChronicle(meta, state);
  const oldEchoes = Array.isArray(state.oldEchoes) ? state.oldEchoes : [];
  const live = buildLiveEchoes(state);
  const reports = [...(state.tideReports || [])].slice(-5).reverse();
  const hasLetter = !!(prev && prev.letter && prev.letter.text);
  const hasEchoes = hasLetter || oldEchoes.length || live.length;
  const ps = state.pageScroll;
  const psLine = ps?.finished
    ? `这一季的卷面已收：「${esc(ps.grade?.name || '一页初生')}」· 卷面分 ${ps.score} · 互文录 ${ps.recipeNames?.length || 0}/10`
    : ps
      ? `第 ${ps.tide} / 12 潮 · 墨 ${ps.ink} / 2 · 落页 ${ps.placed} / 24 · 互文录 ${ps.recipeNames?.length || 0} / 10 · 留白 ${ps.blanks}`
      : '这一季的卷面还没铺开；下一季开季时会在图志里等你。';
  return `<div class="sheet desk-sheet">
    ${sheetHead('案头 · THE LISTENER’S DESK', '信、课记，与还没做完的小事', '潮钟在翻开案头时暂歇。', 'desk')}
    <section class="desk-guide">
      <div class="ps-head"><h3>案头便笺</h3><span>想做的几件小事 · 不做完也没关系</span></div>
      <ul class="guide-list">${guide.map((g) => `<li class="${g.done ? 'is-done' : ''}"><span class="guide-check">${g.done ? icon('check', 15) : icon(GUIDE_ICONS[g.id] || 'spark', 15)}</span><div><b>${esc(g.label)}</b><small>${esc(g.detail)}</small></div></li>`).join('')}</ul>
    </section>
    <section class="desk-page-scroll" aria-label="万卷图志 · 补页">
      <div class="ps-head"><h3>${icon('scroll', 15)} 补页 · 万卷图志</h3><span>一季十二潮 · 两点墨 · 二十五格一卷图</span></div>
      <div class="dps-row"><p>${psLine}。边对边是接页，心对心是互文，留白也算数——不做也不影响结局。</p><button class="btn btn-glass btn-small" type="button" data-action="open-codex-pages">${icon('arrowRight', 14)} 去补一页</button></div>
    </section>
    ${phenologyHTML(state)}
    ${hasEchoes ? `<section class="desk-echoes" aria-label="回声">
      <div class="ps-head"><h3>回声</h3><span>上一季留下的，和这一季正在回响的</span></div>
      <div class="desk-echo-grid">
        ${hasLetter ? `<article class="desk-echo-card is-letter"><div class="dec-kicker">${icon('quill', 13)} 上一季的信${prev.endingTitle ? ` · ${esc(prev.endingTitle)}` : ''}</div><p>${esc(prev.letter.text)}</p></article>` : ''}
        ${oldEchoes.map((t) => `<article class="desk-echo-card is-old"><div class="dec-kicker">${icon('spark', 13)} 旧物回声</div><p>${esc(t)}</p></article>`).join('')}
        ${live.map((x) => `<article class="desk-echo-card"><div class="dec-kicker">${esc(x.kicker)}</div><b>${esc(x.title)}</b><p>${esc(x.text)}</p></article>`).join('')}
      </div>
    </section>` : `<section class="desk-echoes" aria-label="回声"><div class="ps-head"><h3>回声</h3><span>这一季还在写</span></div><p class="empty-note">等你做了选择、送了人，或去听风滩坐一会儿，回声会慢慢长出来。</p></section>`}
    ${reports.length ? `<section class="desk-reports" aria-label="潮报">
      <div class="ps-head"><h3>一页潮报</h3><span>每潮一张 · 最近 ${reports.length} 期</span></div>
      <div class="tide-report-list">${reports.map((r) => `<article class="tide-report-slip"><div class="trs-head"><b>${esc(r.title || '一潮')}</b><small>${icon('sun', 12)} 潮报</small></div>${(r.lines || []).map((ln, i) => `<p class="${i === 2 ? 'trs-weather' : ''}">${esc(ln)}</p>`).join('')}</article>`).join('')}</div>
    </section>` : ''}
    <section class="desk-notes">
      <div class="ps-head"><h3>馆务手记</h3><span>新的在上面 · 共 ${state.notes.length} 条</span></div>
      ${notes.length ? `<ol class="note-list">${notes.map((nt) => `<li class="note-row kind-${esc(nt.kind || 'system')}">
        <div class="note-rail"><span class="note-ico">${icon(NOTE_ICONS[nt.kind] || 'info', 15)}</span><i></i></div>
        <div class="note-main"><div class="note-meta"><span>${esc(nt.phaseLabel || '')}</span><em>${esc(NOTE_LABELS[nt.kind] || '馆务')}</em></div><b>${esc(nt.title)}</b>${nt.text ? `<p>${esc(nt.text)}</p>` : ''}</div>
      </li>`).join('')}</ol>` : `<p class="empty-note">案头还是空的。去潮心馆坐下，或给学徒排一程课罢。</p>`}
    </section>
    <div class="sheet-foot"><button class="btn btn-primary" type="button" data-action="close-modal">把案头合上</button></div>
  </div>`;
}

// ── 潮讯来信 / 出师答辩 ─────────────────────────────────────────────────────
export function eventModalHTML(ev, state) {
  if (!ev) return '';
  const isDef = ev.kind === 'defense';
  const app = ev.apprentice ? APPRENTICES.find((a) => a.id === ev.apprentice) : null;
  return `<div class="event-sheet ${isDef ? 'is-defense' : ''}">
    <div class="event-ribbon"><span>${icon(isDef ? 'flag' : 'desk', 14)} ${esc(ev.kicker || (isDef ? '育才院 · 出师答辩' : '潮讯'))}</span><span class="event-seal" aria-hidden="true">${esc(ev.seal || '笺')}</span></div>
    ${isDef && app ? `<div class="defense-strip"><span class="ds-seal" style="--ac:${app.color}">${esc(app.glyph)}</span><div><small>出师答辩 · 第 3 程已满</small><b>${esc(app.name)} <span>${esc(app.role)}</span></b></div></div>` : ''}
    <header class="event-head">
      <h2 id="event-title">${esc(ev.title)}</h2>
      <div class="event-from"><span>${icon('quill', 14)} ${esc(ev.sender || '万卷馆')}</span><small>${esc(ev.senderRole || '')}</small>${ev.place ? `<em>${esc(ev.place)}</em>` : ''}</div>
    </header>
    <div class="event-body">${(ev.body || []).map((p) => `<p>${esc(p)}</p>`).join('')}${ev.quote ? `<blockquote>“${esc(ev.quote.text)}”<cite>${esc(ev.quote.cite || '')}</cite></blockquote>` : ''}</div>
    <div class="event-options" role="group" aria-label="如何回应这封笺">${(ev.options || []).map((o, i) => {
      const auto = optionForState(o, state);
      return `<button class="event-opt" type="button" data-action="event-option" data-entity="event-opt-${esc(o.id)}" data-option="${esc(o.id)}" data-key="event-${ev.id}-${esc(o.id)}" ${i === 0 ? 'data-autofocus' : ''}>
        <span class="eo-no">0${i + 1}</span>
        <span class="eo-main"><span class="eo-label">${esc(o.label)}</span><span class="eo-detail">${esc(o.detail || '')}</span><span class="eo-chips">${optionChipsHTML(o, state)}${auto ? `<span class="chip chip-auto">${esc(auto.text)}</span>` : ''}</span></span>
        <span class="eo-arrow">${icon('arrowRight', 18)}</span>
      </button>`;
    }).join('')}</div>
    <div class="event-foot">${icon('clock', 14)} 潮钟暂歇。读完，落笔；潮水等你。</div>
  </div>`;
}

export function eventResultHTML(ev, opt, state) {
  const res = state.lastResolution || {};
  const auto = res.auto;
  const app = auto ? APPRENTICES.find((a) => a.id === auto.apprenticeId) : null;
  const autoLine = auto && app ? `<div class="result-auto">${icon(auto.stayed ? 'home' : 'arrowRight', 17)} <span><b>${esc(app.name)}</b>${auto.stayed ? '把行囊放回了育才院的窗下，留在了馆里。' : '收好行囊，去往岛外；她仍是万卷馆的驻外眼睛。'}</span></div>` : '';
  return `<div class="event-sheet event-result ${ev.kind === 'defense' ? 'is-defense' : ''}">
    <div class="event-ribbon"><span>${icon('quill', 14)} 落笔 · ${esc(ev.title)}</span><span class="event-seal" aria-hidden="true">${esc(ev.seal || '笺')}</span></div>
    <header class="event-result-head">
      <div class="er-mark">${icon('check', 26)}</div>
      <div><div class="er-kicker">你选择了</div><h2 id="event-title">${esc(opt.label)}</h2></div>
    </header>
    <div class="event-result-body"><p>${esc(res.text || opt.outcome || '')}</p></div>
    ${autoLine}
    <div class="result-chips">${optionChipsHTML(opt, state)}</div>
    <div class="event-result-credit">${icon('leaf', 14)} 这一笔已记进案头；此后的潮水会记得。</div>
    <div class="event-result-foot"><button class="btn btn-primary btn-wide" type="button" data-action="close-modal" data-autofocus>收好这封笺 ${icon('arrowRight', 16)}</button></div>
  </div>`;
}

// ── 馆运簿 ──────────────────────────────────────────────────────────────────
export function endingsGalleryHTML(meta) {
  const unlocked = new Set(meta?.endings || []);
  const chron = chronicalOf(meta).slice().reverse();
  const cs = chronicleStats(meta);
  return `<div class="sheet endings-sheet">
    ${sheetHead('馆运簿 · THE BOOK OF TIDES', '每一季的灯，都会留下一岸', `${unlocked.size} / ${ENDINGS.length} 种馆运已抵达。同一种潮，可以落成很不一样的岸。`, 'moonStars')}
    <div class="ending-gallery">${ENDINGS.map((e) => {
      const on = unlocked.has(e.id);
      const crit = ENDING_CRITERIA[e.id];
      return `<article class="gallery-card tone-${esc(e.tone || 'soft')} ${on ? 'is-unlocked' : 'is-locked'}">
        <div class="gc-top"><span class="gc-no">${esc(e.no || '')}</span><span class="gc-seal" aria-hidden="true">${on ? esc(e.seal || '潮') : '?'}</span></div>
        <h3>${on ? esc(e.title) : esc(e.title)}</h3>
        <div class="gc-en">${esc(e.en || '')}</div>
        <p class="gc-tagline">${on ? esc(e.tagline || '') : '尚未抵达'}</p>
        <p class="gc-body">${on ? esc(e.closing || e.tagline || '') : esc(crit?.hint || '')}</p>
        <div class="gc-foot">${on ? `${icon('check', 13)} 已收录` : `${icon('lock', 13)} 望潮夜可见分晓`}</div>
      </article>`;
    }).join('')}</div>
    ${chron.length ? `<section class="gallery-chronical" aria-label="年轮与回声">
      <div class="gcx-head"><h3>${icon('timeline', 17)} 年轮与回声</h3><span>${cs.seasons} 圈年轮 · ${cs.letters} 封留给下一季的信 · ${cs.returnNotes} 张归返笺</span></div>
      <p class="gcx-lede">馆运是横向的：这一季长成哪一种季相。年轮是纵向的：这些季相加起来，是你和这座岛一起活过的年头。</p>
      <div class="gallery-rings">
        ${chron.map((e) => `<details class="gallery-ring">
          <summary><span class="gr-no">第 ${e.ringIndex || '?'} 圈</span><b>${esc(e.endingTitle || '未落定的望潮夜')}</b><small>${e.letter?.text ? '有一封给下一季的信' : '没有留信'} · ${e.returnNote?.text ? '带走了一张归返笺' : '没有带走纸条'}</small>${icon('chevronDown', 16)}</summary>
          <div class="gr-body">
            <ul class="gr-lines">${(e.lines || []).map((l) => `<li>${esc(l)}</li>`).join('')}</ul>
            ${e.letter?.text ? `<blockquote class="gr-letter"><small>${icon('quill', 12)} 给下一季的信</small><p>${esc(e.letter.text)}</p></blockquote>` : ''}
            ${e.returnNote?.text ? `<blockquote class="gr-return"><small>${icon('leaf', 12)} 归返笺</small><p>${esc(e.returnNote.text)}</p>${e.returnNote.note ? `<em>「${esc(e.returnNote.note)}」</em>` : ''}</blockquote>` : ''}
          </div>
        </details>`).join('')}
      </div>
    </section>` : ''}
    ${pageScrollGalleryHTML(meta)}
    ${collationGalleryHTML(meta)}
    ${tidePoolGalleryHTML(meta)}
    <div class="sheet-foot"><button class="btn btn-primary" type="button" data-action="close-modal">合上馆运簿</button></div>
  </div>`;
}

// ── 望潮夜 · 馆运正文 ────────────────────────────────────────────────────────
export function endingHTML(def, state, meta) {
  const fates = APPRENTICES.map((info) => {
    const a = state.apprentices[info.id];
    const path = a.graduated ? a.path : 'none';
    const text = ENDING_FATES[info.id]?.[path] || ENDING_FATES[info.id]?.none || '';
    return { info, a, text, label: a.graduated ? pathLabel(info.id, a) : '还没出师' };
  });
  const unlocked = new Set(meta?.endings || []);
  const chron = findChronicle(meta, state.startedAt);
  const ringNo = chron?.ringIndex || chronicalOf(meta).length || 1;
  const ringLines = chron?.lines?.length ? chron.lines : buildYearRingLines(state);
  const letterText = chron?.letter?.text || '';
  const returnNote = findReturnNote(meta, state.startedAt);
  const returnBack = returnNote?.note || '';
  return `<div class="ending-paper tone-${esc(def.tone || 'soft')}">
    <header class="ending-top">
      <div class="ending-brand"><span class="hud-seal" aria-hidden="true">栖</span><div><strong>栖澜 <i>·</i> 万卷潮</strong><small>QILAN — THE PAGE TIDE</small></div></div>
      <div class="ending-top-actions"><button class="btn btn-glass btn-small" type="button" data-action="open-endings">${icon('book', 15)} 馆运簿 · ${unlocked.size}/8</button><button class="btn btn-glass btn-small" type="button" data-action="back-title">${icon('home', 15)} 回标题</button></div>
    </header>
    <main class="ending-main">
      <div class="ending-kicker"><span></span>望潮夜 · 馆历一一二年 · 大潮季<span></span></div>
      <div class="ending-seal" aria-hidden="true">${esc(def.seal || '潮')}</div>
      <div class="ending-no">馆运 ${esc(def.no || '')} <i>/ 08</i></div>
      <h1 id="ending-title" tabindex="-1">${esc(def.title)}</h1>
      <div class="ending-en">${esc(def.en || '')}</div>
      <p class="ending-tagline">${esc(def.tagline || '')}</p>
      ${def.quote ? `<blockquote class="ending-quote"><p>“${esc(def.quote.text)}”</p><cite>${esc(def.quote.cite || '')}</cite></blockquote>` : ''}
      <div class="ending-text">
        <p class="ending-opening">${esc(def.opening || '')}</p>
        ${(def.paragraphs || []).map((p) => `<p>${esc(p)}</p>`).join('')}
        <p class="ending-closing">${esc(def.closing || '')}</p>
      </div>
      <section class="ending-record" aria-label="这一季的馆运数字">
        <h2><span>这一季，留在账上的数字</span><small>WHAT THE TIDE CARRIED</small></h2>
        <div class="ending-stats">
          <div><small>藏卷</small><b>${volumeCount(state)}<i> / 18</i></b></div>
          <div><small>烛思</small><b>${n0(state.insight)}</b></div>
          <div><small>阅众</small><b>${n0(state.readers)}</b></div>
          <div><small>公信</small><b>${n0(state.trust)}</b></div>
          <div><small>人机边界</small><b>${n0(state.boundary)}</b></div>
          <div><small>馆心</small><b>${n0(state.morale)}</b></div>
          <div><small>卷贝</small><b>${n0(state.cash)}</b></div>
          <div><small>出师</small><b>${graduatedCount(state)}<i> / 3</i></b></div>
        </div>
      </section>
      ${pageScrollEndingHTML(state)}
      ${collationEndingHTML(state)}
      ${tidePoolEndingHTML(state)}
      <section class="ending-fates">
        <h2><span>他们后来</span><small>WHAT BECAME OF THEM</small></h2>
        <div class="fate-grid">${fates.map(({ info, a, text, label }) => `<article class="fate-card" style="--ac:${info.color}">
          <div class="fate-head"><span class="fate-seal">${esc(info.glyph)}</span><div><b>${esc(info.name)}</b><small>${esc(info.role)}</small></div><em>${a.graduated ? icon('check', 12) + ' 已出师' : '未完的课业'}</em></div>
          <div class="fate-path">${esc(label)}</div><p>${esc(text)}</p>
        </article>`).join('')}</div>
      </section>
      <section class="ending-chronicle" aria-label="年轮与回声">
        <div class="ec-block ec-ring">
          <div class="ec-heading"><span class="ec-kicker">年轮 · THE RING THAT REMAINS</span><h2>第 ${ringNo} 圈年轮</h2><p>这一季不评分。只有被潮水记住的几件真事。</p></div>
          <div class="ec-ring-paper">
            <div class="ec-rings" aria-hidden="true"><span></span><span></span><span></span><b>${ringNo}</b></div>
            <ul class="ec-ring-lines">${ringLines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>
          </div>
        </div>
        <div class="ec-block ec-letter">
          <div class="ec-heading"><span class="ec-kicker">给下一季的信 · A LETTER TO NEXT TIDE</span><h2>把一句话留给下一季</h2><p>下一季开头，这张旧信纸会出现在案头。可以读，也可以跳过——不读，不影响任何事。</p></div>
          <textarea id="letter-input" class="ec-letter-input" rows="3" maxlength="120" aria-label="给下一季的信" placeholder="这一季我最后悔的是…… / 下一季的我，请记得……">${esc(letterText)}</textarea>
          <div class="ec-letter-row"><small>最多 120 字 · 只存在这台设备上 · 下一季开头会读到</small><button class="btn btn-glass btn-small" type="button" data-action="save-letter">${letterText ? '改一改这封信' : '把这句话夹进年轮'}</button></div>
        </div>
        <div class="ec-block ec-return">
          <div class="ec-heading"><span class="ec-kicker">归返笺 · A NOTE TO TAKE HOME</span><h2>带回现实的一张纸条</h2><p>游戏可以在这里结束，但有些事可以带回去。它不改变结局，也不打卡、不追踪。</p></div>
          ${returnNote ? `<div class="ec-return-chosen">
            <div class="ec-return-tag">${icon('leaf', 13)} 你带走的字条</div>
            <p class="ec-return-text">${esc(returnNote.text)}</p>
            <label class="ec-return-back"><span>如果你做了，愿意的话留一句话（不验证，也不排行）：</span><textarea id="return-back-input" rows="2" maxlength="80" placeholder="比如：今天的云是淡紫色的。">${esc(returnBack)}</textarea></label>
            <div class="ec-return-row"><small>只存在本机的归返簿里，不发送给任何人。</small><span class="ec-return-btns"><button class="btn btn-glass btn-small" type="button" data-action="open-return-notes">换一张</button><button class="btn btn-primary btn-small" type="button" data-action="save-return-back">${returnBack ? '留在归返簿' : '把这一句留下'}</button></span></div>
          </div>` : `<div class="ec-return-empty"><button class="btn btn-glass btn-small" type="button" data-action="open-return-notes">${icon('leaf', 14)} 带走一张归返笺 ${icon('arrowRight', 14)}</button><small>一张小纸条，6 选 1。不打卡，不追踪，不回来汇报也没关系。</small></div>`}
        </div>
      </section>
      <div class="ending-next"><span class="en-seed-ico">${icon('sprout', 22)}</span><div><b>下一季的种子</b><p>${esc(def.nextSeed || '')}</p></div></div>
      <div class="ending-actions">
        <button class="btn btn-primary btn-hero" type="button" data-action="continue-after-ending">回到馆中 · 余下三潮 ${icon('arrowRight', 18)}</button>
        <button class="btn btn-glass btn-hero" type="button" data-action="close-season">${icon('leaf', 17)} 收灯过冬</button>
        <button class="btn btn-glass btn-hero" type="button" data-action="enter-night-watch">${icon('moonStars', 17)} 守夜</button>
        <button class="btn btn-quiet" type="button" data-action="back-title">回标题</button>
      </div>
      <p class="ending-footnote">${icon('info', 13)} 回到馆中后，余下三潮可以慢慢收尾；之后去望潮台「收灯过冬」，或留馆守夜——潮水不催你。年轮与信，会留在馆运簿里。</p>
    </main>
  </div>`;
}

// ── 到馆帖 / 归馆笺 / 菜单 / 确认 ────────────────────────────────────────────
export function introHTML(meta, opts = {}) {
  const scene = !!opts.scene;
  return `<div class="intro-sheet">
    <div class="intro-eyebrow"><span></span>到馆帖 · 馆历一一二年 · 大潮季 · 第 1 日<span></span></div>
    <div class="intro-seal" aria-hidden="true">听</div>
    <h2 id="sheet-title">把耳朵借给风，<br>把灯交给夜。</h2>
    <div class="intro-body">
      <p>你从弦霜观象台调来，船靠上听潮埠的时候，正逢晨潮。潮心树把影子铺在玻璃穹顶上，页鲼贴着他的耳朵飞过去，带来一页没写完的稿子。</p>
      <p>闻溪把听卷铜环放进你掌心，铜环还带着旧茶的温度。“书不是等的，是养的。”她说，“七扇窗，三股潮眼，三个学徒，一本账。别急着把每件事都做好——先听听她们要什么。”</p>
      <p>十二潮之后，你要去望潮台，把这一季的账、人和书念给潮水听。现在，先把铜环戴上。</p>
    </div>
    <div class="intro-three">
      <div><span>${icon('spark', 20)}</span><b>潮心馆</b><small>三股潮眼，定下卷种与读法</small></div>
      <div><span>${icon('quill', 20)}</span><b>育才院</b><small>三位学徒，带她们读完三段课业</small></div>
      <div><span>${icon('cash', 20)}</span><b>青芷账房</b><small>一本现实的账，别让灯熄了</small></div>
    </div>
    <div class="intro-tip">${icon('info', 15)} 不知道从哪儿开始时，点右上角的 <b>案头</b>，那里有「案头便笺」。低潮时，浮根圃西边的石阶会露出通往听风滩的路。也可以先按住星球拖一拖，看看这座岛。</div>
    <div class="intro-foot">${scene ? `<button class="scene-intro-ring" type="button" data-action="intro-done" data-entity="intro-ring" data-autofocus><span class="sir-ico" aria-hidden="true">听</span><span class="sir-copy"><b>接过听卷铜环</b><small>把这一季的潮水收进掌心 · 自动存档</small></span><span class="sir-arrow" aria-hidden="true">${icon('arrowRight', 18)}</span></button>` : `<button class="btn btn-primary btn-hero" type="button" data-action="intro-done" data-autofocus>接过听卷铜环 ${icon('arrowRight', 18)}</button>`}<small>自动存档 · 馆历一一二年 · 大潮季</small></div>
  </div>`;
}

export function returnHTML(report) {
  const g = report.gain || {};
  return `<div class="return-sheet">
    <div class="return-eyebrow"><span></span>归馆笺 · 潮息已替你收好<span></span></div>
    <div class="return-moon" aria-hidden="true">${icon('moon', 46)}</div>
    <h2 id="sheet-title">你不在的时候，潮水没有走远。</h2>
    <p class="return-lead">你离开了 <b>${esc(formatElapsed(report.elapsedSec))}</b>。潮钟停在第 ${report.phase} 潮，三股卷流把光和水汽收进了一只潮息罐。</p>
    <div class="return-gains">
      <div><span>${icon('pages', 20)}</span><small>活页</small><b>+${g.pages || 0}</b></div>
      <div><span>${icon('insight', 20)}</span><small>烛思</small><b>+${g.insight || 0}</b></div>
      <div><span>${icon('readers', 20)}</span><small>阅众</small><b>+${g.readers || 0}</b></div>
    </div>
    <p class="return-note">${esc(report.noteText || '')}</p>
    <div class="return-meta"><span>${icon('check', 14)} 没有错过一封信</span><span>${icon('check', 14)} 课业与账本停在原处</span><span>${icon('check', 14)} 攒满 8 潮等量 · 折率 0.6</span></div>
    <div class="return-foot"><button class="btn btn-primary btn-hero" type="button" data-action="close-modal" data-autofocus>收进潮息罐 · 回馆 ${icon('arrowRight', 18)}</button><small>下次离馆，潮水还会替你收着。</small></div>
  </div>`;
}

export function menuHTML(state, { paused = false, soundEnabled = false, meta = {}, lightTide = false } = {}) {
  const info = phaseInfo(state?.phase || 1, state?.phaseT || 0);
  return `<div class="sheet menu-sheet">
    ${sheetHead('听卷人的小柜 · THE LISTENER’S CABINET', '歇一会儿，或翻翻别的', '翻开小柜时，潮钟会暂歇。', 'desk')}
    <div class="menu-now"><span class="menu-now-seal">${icon('clock', 16)}</span><div><b>${esc(info.fullName)}</b><small>第 ${state?.phase || 1} 潮 · 馆历一一二年大潮季</small></div><span class="menu-now-state">${paused ? '潮钟已暂歇' : '潮水正走'}</span></div>
    <div class="menu-grid">
      <button class="menu-item" type="button" data-action="open-codex"><span>${icon('book', 20)}</span><div><b>万卷图志</b><small>八章正典、人物志、卷灵、年表、滩上、补页与词条</small></div>${icon('right', 15)}</button>
      <button class="menu-item" type="button" data-action="open-codex-pages"><span>${icon('scroll', 20)}</span><div><b>补页 · 万卷图志</b><small>一季十二潮 · 两点墨 · 二十五格一卷图</small></div>${icon('right', 15)}</button>
      <button class="menu-item" type="button" data-action="open-codex-collation"><span>${icon('quill', 20)}</span><div><b>校书 · 万卷图志</b><small>校勘牌组构筑 · 一季六卷 · 四回合</small></div>${icon('right', 15)}</button>
      <button class="menu-item" type="button" data-action="open-endings"><span>${icon('moonStars', 20)}</span><div><b>馆运簿</b><small>${(meta.endings || []).length} / 8 种馆运已抵达</small></div>${icon('right', 15)}</button>
      <button class="menu-item" type="button" data-action="enter-night-watch"><span>${icon('moon', 20)}</span><div><b>守夜</b><small>不推进潮钟、不产出；只是看一会儿海、树与灯</small></div>${icon('right', 15)}</button>
      <button class="menu-item" type="button" data-action="open-howto"><span>${icon('eye', 20)}</span><div><b>入馆须知</b><small>怎么走、怎么看、怎么把这一季过完</small></div>${icon('right', 15)}</button>
      <button class="menu-item" type="button" data-action="toggle-pause"><span>${icon(paused ? 'play' : 'pause', 20)}</span><div><b>${paused ? '继续潮钟' : '暂歇潮钟'}</b><small>${paused ? '让潮水重新走起来' : '把这一秒按住，慢慢想'}</small></div></button>
      <button class="menu-item" type="button" data-action="toggle-sound"><span>${icon(soundEnabled ? 'sound' : 'soundOff', 20)}</span><div><b>声景 · ${soundEnabled ? '开' : '关'}</b><small>水、风、风铃与远处的鸟</small></div></button>
      <button class="menu-item" type="button" data-action="toggle-light" aria-pressed="${lightTide}"><span>${icon(lightTide ? 'eye' : 'leaf', 20)}</span><div><b>轻潮模式 · ${lightTide ? '开' : '关'}</b><small>${lightTide ? '仪表收在抽屉里；点一下就看数字' : '少看一点数字，多看看岛'}</small></div>${lightTide ? '<span class="menu-on">使用中</span>' : icon('right', 15)}</button>
    </div>
    <div class="menu-danger">
      <button class="btn btn-glass btn-small" type="button" data-action="back-title">${icon('home', 15)} 回到标题</button>
      <button class="btn btn-glass btn-small danger-text" type="button" data-action="new-game">${icon('quill', 15)} 重新开始本季</button>
    </div>
    <div class="sheet-foot"><button class="btn btn-primary" type="button" data-action="close-modal" data-autofocus>合上小柜</button></div>
  </div>`;
}

export function confirmNewHTML(state) {
  const info = phaseInfo(state?.phase || 1, state?.phaseT || 0);
  return `<div class="confirm-sheet">
    <div class="confirm-seal" aria-hidden="true">${icon('quill', 32)}</div>
    <h2 id="sheet-title">把这一季，重新折回第一潮？</h2>
    <p>你现在走到 <b>${esc(info.fullName)}</b>（第 ${state?.phase || 1} 潮）。重新开季会清走这一季的潮钟、藏卷、学徒课业与账本。</p>
    <p class="confirm-keep">${icon('check', 14)} 馆运簿、图志与声景偏好会留下。${icon('check', 14)} 已经走过的岸，不会消失。</p>
    <div class="confirm-actions"><button class="btn btn-glass btn-hero" type="button" data-action="close-modal" data-autofocus>再想想</button><button class="btn btn-primary btn-hero" type="button" data-action="confirm-new">${icon('waves', 17)} 重新开一季</button></div>
  </div>`;
}

export function confirmCloseSeasonHTML(state) {
  return `<div class="confirm-sheet close-season-confirm">
    <div class="confirm-seal" aria-hidden="true">${icon('leaf', 32)}</div>
    <h2 id="sheet-title">把灯收起来，过冬？</h2>
    <p>这一季已经走完了。收灯不是结束，是把这一季折进年轮：账、人、书与潮水，都留在馆运簿里。</p>
    <p class="confirm-keep">${icon('check', 14)} 年轮、给下一季的信、归返笺与听风滩手记都会留下。${icon('check', 14)} 开季时会先读到上一季夹在案头的信。</p>
    <div class="confirm-actions"><button class="btn btn-glass btn-hero" type="button" data-action="close-modal" data-autofocus>再守一会儿</button><button class="btn btn-primary btn-hero" type="button" data-action="confirm-close-season">${icon('leaf', 17)} 收灯过冬 · 开新一季</button></div>
  </div>`;
}

export function confirmFinaleHTML(state, endingHint = '') {
  const sig = endingSignals(state);
  return `<div class="confirm-sheet finale-confirm">
    <div class="confirm-seal" aria-hidden="true">${icon('moonStars', 32)}</div>
    <h2 id="sheet-title">现在，把灯举起来吗？</h2>
    <p>望潮夜会把此刻的藏卷、烛思、账本、公信、边界、馆心与学徒的出师，一并念给潮水听。落定之后，你可以回到馆中继续长潮，也可以在下一季重新来一次。</p>
    <div class="confirm-stats"><span>藏卷 <b>${sig.volumes}</b></span><span>烛思 <b>${n0(sig.insight)}</b></span><span>公信 <b>${sig.trust}</b></span><span>边界 <b>${sig.boundary}</b></span><span>馆心 <b>${sig.morale}</b></span><span>卷贝 <b>${sig.cash}</b></span><span>出师 <b>${sig.graduates}</b></span></div>
    <p class="confirm-note">${icon('info', 14)} 没有标准答案；灯下的人生，也不止一种好。</p>
    <div class="confirm-actions"><button class="btn btn-glass btn-hero" type="button" data-action="close-modal" data-autofocus>再等一潮</button><button class="btn btn-primary btn-hero" type="button" data-action="confirm-finale">${icon('flag', 17)} 举灯 · 主持望潮夜</button></div>
  </div>`;
}

// ── 入馆须知 ────────────────────────────────────────────────────────────────
export function howtoHTML() {
  return `<div class="sheet howto-sheet">
    ${sheetHead('入馆须知 · HOW TO KEEP THE LIGHT', '怎么在万卷岛过完一季', '不用记住所有事。先听、先走，再慢慢算。', 'eye')}
    <div class="howto-grid">
      <section>
        <h3><span>01</span> 你在做什么</h3>
        <p>你是听卷人阿澄。一季有 <b>12 潮</b>，每潮 90 秒。每天四潮：晨、午、暮、夜；走完三轮，就可以上望潮台主持<b>望潮夜</b>，让这一季的「馆运」落定。落定后还能留在长潮里继续玩。</p>
        <p>没有唯一的正确路线。账要算平，书要入藏，学徒要带，边界要守，岛上的人也要有灯可坐。</p>
        <p><b>补页成图</b>：图志第七栏「补页」里有一张 5×5 卷面——每潮两点墨，把潮水送来的页片补进《万卷图志》。边对边是接页，心对心是互文，留白也算数；不做不影响结局，做了会多一页自己的图。</p>
        <p><b>校书有灵</b>：图志「校书」里是一副校勘牌组——选一条校书路，带一位同席，四回合一卷清理疑点。清完得定本（+1 烛思），没清完是存疑本（不扣分）；每卷三选一领走一张校勘牌，一季六卷。</p>
        <p><b>一池一世界</b>：浮根圃里还有一汪「后园潮池」。每潮两次照料（添石 / 理草 / 遮荫 / 让光 / 挖深 / 填浅 / 晾旧页），条件合适，七位潮间带邻居会自己来；不捕捉、不投喂，也没有数值奖励——只有一池自己的水。</p>
      </section>
      <section>
        <h3><span>02</span> 七扇潮窗</h3>
        <ul class="howto-windows">
          <li><i style="--lc:#2e9da8">心</i><b>潮心馆</b><span>定三股潮眼：卷种 × 读法，长出活页、烛思与阅众。</span></li>
          <li><i style="--lc:#ef8d76">育</i><b>育才院</b><span>给三位学徒排课、带读；三段课后主持出师答辩。</span></li>
          <li><i style="--lc:#d6a14d">织</i><b>织卷坊</b><span>花活页把散页校勘成藏卷：精校、流通、共读三种入藏法。</span></li>
          <li><i style="--lc:#b285c9">账</i><b>青芷账房</b><span>看收支、定共阅方案与用度、共筹、代工、借贷。</span></li>
          <li><i style="--lc:#5a8fd0">缄</i><b>缄默库</b><span>管三台缄默机与三缄政策；守人机边界，也省些力气。</span></li>
          <li><i style="--lc:#3fae7c">根</i><b>浮根圃</b><span>听岛民口述，收六张游页；园子也是岛的风与水。</span></li>
          <li><i style="--lc:#e1a25d">望</i><b>望潮台</b><span>十二潮满后主持望潮夜；也可只是坐着看潮。</span></li>
        </ul>
      </section>
      <section>
        <h3><span>03</span> 潮钟与潮汐</h3>
        <p><b>涨潮</b>（晨、暮）：活页 ×1.2；<b>退潮</b>（午、夜）：烛思 ×1.25。每潮结束结算卷贝：定补 + 共阅收入 + 工造委托 + 合作金 − 灯油、津贴、修缮与用度。</p>
        <p>打开一座潮窗、图志、案头、信笺或菜单时，<b>潮钟会暂歇</b>，可以慢慢读。回到岛上，潮水才继续走。点顶部潮钟，也能手动暂歇 / 继续。</p>
        <p>想挂机？按 <b>留馆</b>：界面收起，镜头绕岛慢转，潮钟与产出照常走；有信来时潮钟会先停一停，等你。<b>离线</b>时潮钟不走，三股卷流会把产出凝成「潮息」，最多 8 潮等量（约离馆 20 分钟攒满，折率 0.6），回来在归馆笺收下。</p>
      </section>
      <section>
        <h3><span>04</span> 七个数字</h3>
        <div class="howto-res"><span><b>活页</b>校勘、带读的底纸</span><span><b>烛思</b>带读与深思的烛火</span><span><b>阅众</b>来读书、听讲的人</span><span><b>卷贝</b>账面现银</span><span><b>公信</b>岛民与星系的放心</span><span><b>人机边界</b>人自己发问、判断的分寸</span><span><b>馆心</b>还愿为一盏灯留下的人气</span></div>
      </section>
      <section>
        <h3><span>05</span> 怎么走、怎么看</h3>
        <div class="key-grid">
          <span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> / 方向键 <em>在岛上走</em></span>
          <span><kbd>拖动</kbd> / 滚轮 <em>环视与远近</em></span>
          <span><kbd>点地面</kbd> <em>阿澄会寻路走过去</em></span>
          <span><kbd>点潮窗牌 / 底栏 / 1–7</kbd> <em>自动走去并开窗</em></span>
          <span><kbd>E</kbd> <em>走进附近的潮窗，或拾起游页</em></span>
          <span><kbd>Esc</kbd> <em>合上潮窗、退出留馆或收起弹层</em></span>
        </div>
        <p>手机与触屏：拖动画面环视；点底部七窗或地点牌，阿澄会自己走过去并开窗；点提示条可拾页或进窗。</p>
      </section>
      <section>
        <h3><span>06</span> 一些要紧的话</h3>
        <p><b>潮心馆</b>里三股潮眼可以随时改卷种与读法；同卷种入藏每一卷，该槽产出 +12%。<b>织卷坊</b>的入藏版本决定你换回什么：精校本偏烛思，流通本偏卷贝与阅众，共读本偏公信与馆心。</p>
        <p><b>学徒</b>每程 1–2 潮。亲授花烛思，共读不花钱但慢，田野花活页；合拍的教法有额外回响。第三程读完，回育才院主持答辩——她们的去留会影响后来，也会被写进望潮夜。</p>
        <p><b>缄默机</b>不是坏人，也不是万能。三缄最稳；共驾更高效但边界会薄；封存省心却会让馆心发凉。<b>账本</b>会真透支：卷贝为负、累计三次入不敷出、借款违约或馆心过低，都可能让望潮夜落进「灯熄了，书还在」。</p>
        <p>进度自动存入本机。刷新后可续守；重开新季会清空本季进度，但留下馆运簿、图志与声景偏好。<b>声景默认关闭</b>，点右上角声景可开。</p>
      </section>
      <section>
        <h3><span>07</span> 新自然主义的小事（v1.1）</h3>
        <p><b>潮间带 · 听风滩</b>：午潮 / 夜潮的低潮时，去浮根圃点「下滩」。只看不取——不捕捉、不投喂、不采集；手记会进图志「滩上」并跨季保留。潮水涨起会自动回岸。</p>
        <p><b>轻潮</b>：HUD 的「轻潮」收起资源与馆势，只留一行岛况；点「看数字」随时回来。每潮结束会有一张「一页潮报」在案头；「手边事」已改成不催分母的案头便笺。</p>
        <p><b>年轮与回声</b>：望潮夜后可留一封给下一季的信、带走一张归返笺；下一季开头，信与旧物回声会回到案头。馆运簿里留着每一圈年轮。</p>
      </section>
    </div>
    <div class="howto-foot"><button class="btn btn-glass" type="button" data-action="open-codex">${icon('book', 16)} 去翻图志</button><button class="btn btn-primary" type="button" data-action="close-modal">知道了，回岛上去 ${icon('arrowRight', 16)}</button></div>
  </div>`;
}

// ── v1.1 新自然主义：上一季的信 / 归返笺 ─────────────────────────────────────
export function oldLetterHTML(prev) {
  if (!prev || !prev.letter?.text) return '';
  return `<div class="old-letter-sheet">
    <div class="ol-eyebrow"><span></span>上一季的信 · A LETTER FROM THE LAST TIDE<span></span></div>
    <div class="ol-seal" aria-hidden="true">笺</div>
    <h2 id="sheet-title">上一季的你，<br>留了这一句。</h2>
    <p class="ol-meta">第 ${Number(prev.ringIndex) || 1} 圈年轮 · ${esc(prev.endingTitle || '未落定的望潮夜')}</p>
    <blockquote class="ol-letter">${esc(prev.letter.text)}</blockquote>
    <p class="ol-note">它夹在年轮里，被这一季的潮水带到了案头。可以读，也可以轻轻合上——不读，不影响任何事。</p>
    <div class="sheet-foot"><button class="btn btn-primary btn-hero" type="button" data-action="close-modal" data-autofocus>把信收进案头 ${icon('arrowRight', 16)}</button><small>想再看时，案头的「回声」里也留着。</small></div>
  </div>`;
}

export function returnNotesHTML(choices = []) {
  return `<div class="return-notes-sheet">
    <div class="rn-eyebrow"><span></span>归返笺 · A NOTE TO TAKE HOME<span></span></div>
    <h2 id="sheet-title">带走一张小纸条</h2>
    <p class="rn-lede">它不会改变结局，也不会被追踪。做了就做了，不做也没关系；不必回来汇报。</p>
    <div class="rn-grid">${choices.map((n, i) => `<button class="rn-card" type="button" data-action="pick-return-note" data-id="${esc(n.id)}" data-key="return-note-${esc(n.id)}" ${i === 0 ? 'data-autofocus' : ''}><span class="rn-no">0${i + 1}</span><p>${esc(n.text)}</p><span class="rn-arrow">${icon('arrowRight', 16)}</span></button>`).join('')}</div>
    <p class="rn-note">${icon('leaf', 14)} 纸条只是纸条，不必把它变成待办清单。</p>
    <div class="sheet-foot"><button class="btn btn-glass" type="button" data-action="close-modal">这次先不带</button></div>
  </div>`;
}


// ── 听树 · 树语（v1.2 潮心树四季）────────────────────────────────────────────
export function treeWhisperHTML(state) {
  const w = treeWhisper(state);
  const p = w.pheno;
  return `<div class="tree-whisper-sheet" style="--pc:${p.color}">
    <div class="tw-eyebrow"><span></span>听树 · LISTEN TO THE HEART TREE<span></span></div>
    <div class="tw-seal" aria-hidden="true">${esc(p.glyph)}</div>
    <div class="tw-kicker">${esc(w.label)}</div>
    <h2 id="sheet-title">${esc(p.name)}的潮心树</h2>
    <blockquote class="tw-lines"><p>“${esc(w.lines[0])}”</p><p>“${esc(w.lines[1])}”</p></blockquote>
    <p class="tw-detail">${esc(w.detail)}</p>
    <p class="tw-note">${icon('leaf', 14)} 树不评判你的账本，也不催你还未做的决定。它只是刚好长在这里。</p>
    <div class="sheet-foot"><button class="btn btn-primary btn-hero" type="button" data-action="close-modal" data-autofocus>把手放回口袋 ${icon('arrowRight', 16)}</button><small>想再听时，案头的「岛历 · 四候」里也留着「听树」。</small></div>
  </div>`;
}


// ── 守夜（v1.2）：不推进潮钟的纯观看模式 ─────────────────────────────────────
export function nightWatchHTML() {
  const stars = [[90, 100, 1.7], [186, 64, 1.0], [286, 122, 1.4], [390, 72, 1.1], [470, 152, 1.3], [560, 56, 1.6], [650, 106, 1.0], [746, 66, 1.4], [860, 118, 1.2], [936, 54, 1.8], [1010, 140, 1.1], [1110, 86, 1.4], [80, 210, 1.0], [240, 196, 1.2], [430, 226, 1.0], [590, 200, 1.4], [780, 234, 1.0], [950, 212, 1.1], [1080, 250, 1.3]];
  const fire = [[270, 610, 1.0], [520, 650, .8], [760, 594, 1.1], [900, 648, .8], [1120, 602, 1.0]];
  return `<div class="nw-sky" aria-hidden="true">
    <span class="nw-moon"></span>
    <svg class="nw-stars" viewBox="0 0 1200 800" preserveAspectRatio="xMidYMin slice">${stars.map(([x, y, r], i) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#f5ffdf" opacity="${.3 + (i % 4) * .15}"/>`).join('')}</svg>
    <svg class="nw-land" viewBox="0 0 1200 360" preserveAspectRatio="xMidYMax slice">
      <defs><radialGradient id="nw-glow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#fff2b8" stop-opacity=".62"/><stop offset="1" stop-color="#fff2b8" stop-opacity="0"/></radialGradient><linearGradient id="nw-hill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0b3944"/><stop offset="1" stop-color="#041f2d"/></linearGradient></defs>
      <path d="M0 292 C 170 252 300 286 450 304 C 606 324 730 286 900 302 C 1024 312 1112 296 1200 282 L1200 360 L0 360Z" fill="url(#nw-hill)"/>
      <path d="M549 300 C 552 242 562 206 586 182 L 588 118 C 590 94 604 82 624 80 C 648 80 664 96 666 122 L 668 182 C 696 210 706 250 708 300Z" fill="#062b35"/>
      <g fill="#0a3a3c"><circle cx="628" cy="104" r="52"/><circle cx="576" cy="132" r="36"/><circle cx="682" cy="134" r="34"/><circle cx="600" cy="72" r="30"/><circle cx="654" cy="62" r="27"/></g>
      <g fill="#ffe9a5"><circle cx="594" cy="182" r="3.3"/><circle cx="636" cy="198" r="2.6"/><circle cx="668" cy="172" r="2.4"/><circle cx="560" cy="224" r="2.2"/><circle cx="700" cy="238" r="2.4"/></g>
      <g fill="url(#nw-glow)"><circle cx="596" cy="180" r="22"/><circle cx="638" cy="196" r="18"/><circle cx="666" cy="170" r="16"/><circle cx="560" cy="222" r="15"/><circle cx="700" cy="236" r="16"/></g>
      <g fill="#ffe9a5" opacity=".9"><circle cx="300" cy="300" r="2.3"/><circle cx="380" cy="294" r="1.6"/><circle cx="880" cy="302" r="2"/><circle cx="960" cy="294" r="1.6"/><circle cx="1040" cy="302" r="1.8"/></g>
      <g opacity=".85">${fire.map(([x, y, r], i) => `<circle cx="${x}" cy="${y}" r="${18 * r}" fill="url(#nw-glow)" opacity=".55"/><circle cx="${x}" cy="${y}" r="${2.4 * r}" fill="#fff3ba"/>`).join('')}</g>
    </svg>
  </div>
  <div class="nw-copy">
    <div class="nw-eyebrow">守夜 · NIGHT WATCH</div>
    <h2 id="night-watch-title" tabindex="-1">潮钟停在这一页。</h2>
    <p>海还在，树还在，灯也还亮着。<br>什么都不用做；想坐多久就坐多久。</p>
    <button class="btn btn-glass btn-hero" type="button" data-action="exit-night-watch" data-autofocus>回到灯下 ${icon('arrowRight', 16)}</button>
  </div>`;
}
