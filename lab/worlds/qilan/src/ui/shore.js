// 潮间带 · 听风滩（v1.1）：低潮时开放的纸面潮滩观察场 + 图志「滩上」页签 + 浮根圃下滩入口。
// 不新增货币、不采集、不设完成度；只观察、等、让路、轻轻帮一下。

import { icon } from './icons.js';
import { shorePortrait, shoreSceneArt, shoreNightOverlay } from './shoreArt.js';
import { phaseInfo, PHASE_SECONDS } from '../content/index.js';
import {
  SHORE_ITEMS, SHORE_BY_ID, SHORE_NOTES, SHORE_NOTE_BY_ID,
  isLowTide, shorePart, shoreItemsAt, shoreLogOf, unlockedShoreNoteIds,
  noteIdFor, maxObserveStage, shoreRewardFor, shorePartLabel,
} from '../content/shore.js';

function esc(s) { return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

/** 浮根圃侧栏里的「下滩」入口；低潮可进，高潮只看得到潮水。 */
export function shoreEntryHTML(state) {
  const low = isLowTide(state.phase);
  const part = shorePart(state.phase);
  const log = shoreLogOf(state);
  const n = Object.values(log.observed).reduce((a, b) => a + (Number(b) || 0), 0);
  const nowItems = shoreItemsAt(state.phase);
  return `<section class="panel-section shore-entry" aria-label="潮间带 · 听风滩">
    <div class="ps-head"><h3>潮间带 · 听风滩</h3><span>${low ? `${part.name} · 潮水正退` : `${part.name} · 潮水未退`}</span></div>
    <p class="shore-entry-lede">浮根圃西边的石阶往下，有一条只在低潮时露出来的滩。没有窗，也没有账——只有几位按自己的时间过日子的邻居。${low && nowItems.length ? `此刻滩上有 ${nowItems.length} 位/件愿意露面。` : '等午潮或夜潮退了，石阶才会露出来。'}</p>
    <div class="shore-entry-row">
      <button class="btn btn-primary btn-small" type="button" data-action="enter-shore" data-key="enter-shore" ${low ? '' : 'disabled'}>${low ? `下滩 · 听风滩 ${icon('arrowRight', 14)}` : '潮水未退 · 等一等'}</button>
      <span class="shore-entry-meta">${n > 0 ? `手记已成 ${n} 页 · 不赶时间` : '只看，不取。'}</span>
    </div>
  </section>`;
}

/** 主潮滩全屏视图。ui = { activeId }。 */
export function shoreScreenHTML(state, meta, ui = {}) {
  const scene = !!ui.scene;
  const info = phaseInfo(state.phase, state.phaseT);
  const low = isLowTide(state.phase);
  const items = shoreItemsAt(state.phase);
  const log = shoreLogOf(state);
  const unlocked = unlockedShoreNoteIds(meta, state);
  const activeId = ui.activeId && items.some((i) => i.id === ui.activeId) ? ui.activeId : (items[0]?.id || null);
  const active = activeId ? SHORE_BY_ID[activeId] : null;
  const remain = Math.max(0, Math.ceil((1 - state.phaseT) * PHASE_SECONDS));
  const mm = String(Math.floor(remain / 60)).padStart(2, '0'), ss = String(remain % 60).padStart(2, '0');
  const seenN = Object.values(log.observed).reduce((a, b) => a + (Number(b) || 0), 0);
  const night = shorePart(state.phase).id === 'night';
  const artClass = [...(night ? ['is-night'] : []), !items.some((i) => i.id === 'anemone') && 'hide-anemone', !items.some((i) => i.id === 'ray') && 'hide-ray', !items.some((i) => i.id === 'seaglass') && 'hide-glass'].filter(Boolean).join(' ');

  const spotHTML = items.map((it) => {
    const st = Number(log.observed[it.id]) || 0;
    const cared = !!log.cared[it.id];
    const act = scene ? `data-entity="shore-spot-${it.id}" data-act="shore-item"` : 'data-action="shore-item"';
    return `<button class="shore-spot ${it.id === activeId ? 'is-active' : ''} ${st > 0 ? 'is-seen' : ''}" type="button" ${act} data-shore="${it.id}" data-key="shore-spot-${it.id}" style="left:${it.x}%;top:${it.y}%;--sc:${it.color}" aria-label="${esc(it.name)}，${esc(it.species)}${st > 0 ? '（已见过）' : ''}">
      <span class="shore-spot-halo" aria-hidden="true"></span>
      <span class="shore-spot-glyph" aria-hidden="true">${shorePortrait(it.id)}</span>
      <span class="shore-spot-name">${esc(it.name)}</span>
      ${cared ? `<span class="shore-spot-care" title="轻轻帮过一下" aria-hidden="true">${icon('leaf', 11)}</span>` : st >= maxObserveStage(it) ? `<span class="shore-spot-done" title="已记下手记" aria-hidden="true">${icon('check', 11)}</span>` : ''}
    </button>`;
  }).join('');

  const listHTML = items.map((it) => {
    const st = Number(log.observed[it.id]) || 0;
    const act = scene ? `data-entity="shore-now-${it.id}" data-act="shore-item"` : 'data-action="shore-item"';
    return `<button class="shore-now-chip ${it.id === activeId ? 'is-on' : ''}" type="button" ${act} data-shore="${it.id}" data-key="shore-now-${it.id}" aria-pressed="${it.id === activeId}"><span style="--sc:${it.color}" class="shore-now-dot">${esc(it.glyph)}</span>${esc(it.name)}${st > 0 ? ` <small>${st >= maxObserveStage(it) ? '已记' : '见过'}</small>` : ''}</button>`;
  }).join('');

  let cardHTML = '';
  if (active) {
    const st = Number(log.observed[active.id]) || 0;
    const cared = !!log.cared[active.id];
    const maxStage = maxObserveStage(active);
    const notes = active.notes || [];
    const seenNotes = notes.slice(0, st);
    const nextStage = st < maxStage;
    cardHTML = `<article class="shore-card" style="--sc:${active.color}">
      <div class="shore-card-head">
        <span class="shore-card-glyph" aria-hidden="true">${shorePortrait(active.id)}</span>
        <div class="shore-card-title"><div class="shore-kicker">${active.kind === 'neighbor' ? '滩上的邻居' : '潮水送来的'} · ${esc(active.species)}</div><h2>${esc(active.name)}</h2><p class="shore-when">${esc(shorePartLabel(active, state.phase))}</p></div>
      </div>
      <p class="shore-tagline">${esc(active.tagline)}</p>
      ${seenNotes.map((nt, i) => `<div class="shore-note ${i === 1 ? 'is-deep' : ''}"><div class="shore-note-kicker">手记 · ${String(st === 2 && i === 1 ? 2 : (i + 1))} <small>${esc(nt.title)}</small></div><p>${esc(nt.body)}</p></div>`).join('')}
      ${st === 0 ? `<p class="shore-invite">${active.kind === 'neighbor' ? '它就在那里。你可以看一会儿——不用做任何事，也不用把它带走。' : '潮水把它留在石缝边。看一会儿，再决定要不要记下来。'}</p>` : ''}
      ${cared && active.care ? `<p class="shore-care"><span>${icon('leaf', 14)} 你轻轻做过一件事</span>${esc(active.care.after)}</p>` : ''}
      <div class="shore-actions">
        ${nextStage ? (scene
          ? `<button class="scene-paper-act shore-entity-observe" type="button" data-entity="shore-observe" data-act="shore-observe" data-shore="${active.id}" data-key="shore-look-${active.id}"><i>看</i><span>${st === 0 ? '看一会儿' : '再看一会儿'}</span> ${icon('eye', 14)}</button>`
          : `<button class="btn btn-primary btn-small" type="button" data-action="shore-observe" data-shore="${active.id}" data-key="shore-look-${active.id}">${st === 0 ? '看一会儿' : '再看一会儿'} ${icon('eye', 14)}</button>`) : `<span class="shore-done">${icon('check', 14)} 已经看够了</span>`}
        ${active.care && st >= 1 && !cared ? (scene
          ? `<button class="scene-paper-act is-small shore-entity-care" type="button" data-entity="shore-care" data-act="shore-care" data-shore="${active.id}" data-key="shore-care-${active.id}"><i>${icon('leaf', 12)}</i>${esc(active.care.label)}</button>`
          : `<button class="btn btn-glass btn-small" type="button" data-action="shore-care" data-shore="${active.id}" data-key="shore-care-${active.id}">${esc(active.care.label)}</button>`) : ''}
      </div>
      ${st === 0 ? `<p class="shore-tip">看一会儿，会记下一笔手记${active.kind === 'neighbor' ? '，第一眼还会得一点烛思' : ''}。不催你，也不给你打分。</p>` : ''}
      ${st > 0 ? `<p class="shore-tip">手记在《万卷图志》的「滩上」里会一直留着；这一潮看不完的，下一潮再来。</p>` : ''}
    </article>`;
  } else {
    cardHTML = `<div class="shore-empty"><p>潮水退到第三级石阶，但此刻滩上还没有谁露面。等下一个低潮再来看看。</p></div>`;
  }

  return `<div class="shore-inner">
    <header class="shore-top">
      ${scene ? `<button class="scene-paper-act is-small shore-back" type="button" data-entity="shore-back" data-act="shore-back" data-key="shore-back">${icon('arrowLeft', 15)} 回浮根圃</button>` : `<button class="btn btn-glass btn-small shore-back" type="button" data-action="shore-back" data-key="shore-back">${icon('arrowLeft', 15)} 回浮根圃</button>`}
      <div class="shore-heading"><div class="shore-eyebrow">THE INTERTIDAL · 潮间带</div><h2 id="shore-title" tabindex="-1">听风滩 <small>潮退时，来坐一会儿</small></h2></div>
      <div class="shore-tide"><span class="shore-tide-dot" aria-hidden="true"></span><div><b>${esc(info.partName)} · 低潮</b><small>潮水还有 <span id="shore-remain">${mm}:${ss}</span> 回来</small></div></div>
    </header>
    <div class="shore-layout">
      <section class="shore-scene ${artClass}" aria-label="听风滩：退潮后的沙、礁石、潮池与邻居们">
        ${shoreSceneArt()}
        ${shoreNightOverlay()}
        <div class="shore-scene-wash" aria-hidden="true"></div>
        ${spotHTML}
        <div class="shore-scene-note">${icon('leaf', 13)} 低潮时石阶才露出来；潮水一涨，滩就收回去。</div>
      </section>
      <aside class="shore-journal" aria-label="潮间手记">
        <div class="shore-journal-head"><span>潮间手记</span><small>只看，不取。</small></div>
        ${cardHTML}
        ${items.length ? `<div class="shore-now"><div class="shore-now-cap">此刻在滩上 <small>点一下换一位</small></div><div class="shore-now-list">${listHTML}</div></div>` : ''}
        <footer class="shore-journal-foot"><span>${seenN > 0 ? `手记已成 ${seenN} 页` : '滩上很安静，先看一会儿吧'}</span><small>${icon('lock', 11)} 潮水涨起时会自动送你回岸上</small></footer>
      </aside>
    </div>
  </div>`;
}

/** 《万卷图志》「滩上」页签：永久手记，不显示完成度分母。 */
export function codexShoreHTML(meta, state) {
  const unlocked = unlockedShoreNoteIds(meta, state);
  const items = SHORE_ITEMS;
  const count = unlocked.size;
  const blocks = items.map((it) => {
    const openNotes = (it.notes || []).map((nt, i) => ({ ...nt, id: noteIdFor(it.id, i + 1) })).filter((nt) => unlocked.has(nt.id));
    const locked = openNotes.length === 0;
    return `<article class="shore-codex-item ${locked ? 'is-locked' : 'is-open'}" style="--sc:${it.color}">
      <div class="shore-codex-head"><span class="shore-codex-glyph" aria-hidden="true">${shorePortrait(it.id)}</span><div><div class="sci-kicker">${it.kind === 'neighbor' ? '滩上的邻居' : '潮水送来的'} · ${esc(it.species)}</div><h3>${esc(it.name)}</h3><small>${esc(it.whenLabel || '')}</small></div>${locked ? `<span class="sci-lock">${icon('eye', 13)} 尚未见过</span>` : `<span class="sci-seen">${icon('check', 12)} 已入手记</span>`}</div>
      ${locked ? `<p class="sci-locked">还没有在滩上见过它。${it.kind === 'neighbor' ? '低潮的时候，去听风滩坐一会儿。' : '下次退潮，留意石缝与水线之间。'}</p>` : openNotes.map((nt) => `<div class="shore-codex-note"><div class="scon-kicker">手记 · ${esc(nt.title)}</div><p>${esc(nt.body)}</p></div>`).join('')}
      ${!locked && openNotes.length < (it.notes || []).length ? `<p class="sci-more">手记还有一页没写：下次在滩上多坐一会儿。</p>` : ''}
    </article>`;
  }).join('');
  return `<div class="codex-plain-head shore-codex-head">
      <div><div class="d-kicker">滩上 · TIDAL NOTES</div><h2>潮间手记</h2><p>涨潮时被海水收走，退潮时又露出来的几页。这里没有图鉴，也没有完成度——只有见过，与还没见过。</p></div>
      <div class="cv-count"><b>${count}</b><span>页手记已成</span></div>
    </div>
    <p class="shore-codex-lede">${icon('leaf', 14)} 不捕捉，不投喂，不采集。它们不是谁的收藏；你只是恰好来过，看见了一点它们自己的日子。</p>
    <div class="shore-codex-grid">${blocks}</div>
    <div class="shore-codex-link"><span>潮水退下去的时候，从浮根圃西边的石阶往下走，就能到听风滩。</span></div>`;
}

/** 潮间带的手记统计（供年轮等）。 */
export function shoreSeenCount(state) {
  const log = shoreLogOf(state);
  return Object.values(log.observed).reduce((a, b) => a + (Number(b) || 0), 0);
}
