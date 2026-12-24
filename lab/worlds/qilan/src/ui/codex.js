// 「万卷图志」：八章正典、人物志、卷灵、年表与词条。
// 自己持有页签/侧栏节点，切章只换正文与 aria 状态，不重建导航、不抢滚动与焦点。
// 由 main.js 的 modal manager 挂载；onClose 由 main 传入。

import {
  CODEX_CHAPTERS, DOSSIERS, GLOSSARY, ORAL_HISTORIES, PLANET_FACTS, TIMELINE, VOICES,
} from '../content/codex.js';
import { VOLUMES } from '../content/volumes.js';
import { TRACKS, TRACK_BY_ID, EDITION_BY_ID, EDITIONS } from '../content/world.js';
import { icon } from './icons.js';
import { codexShoreHTML } from './shore.js';
import { pageScrollHTML } from './pageScroll.js';
import { collationHTML } from './collation.js';
import { COLLATION_CARD_BY_ID } from '../content/collation.js';

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function attr(s) { return esc(s).replace(/\n/g, ' '); }

const TABS = [
  { id: 'chapters', label: '八章', hint: '正典' },
  { id: 'people', label: '人物志', hint: '岛上来客' },
  { id: 'volumes', label: '卷灵', hint: '藏卷' },
  { id: 'timeline', label: '年表', hint: '馆史与口述' },
  { id: 'shore', label: '滩上', hint: '潮间手记' },
  { id: 'pages', label: '补页', hint: '万卷图志' },
  { id: 'collation', label: '校书', hint: '校勘牌组' },
  { id: 'glossary', label: '词条', hint: '岛上的词' },
];
const PERSON_BY_ID = Object.fromEntries(DOSSIERS.map((d) => [d.id, d]));
const CHAPTER_BY_ID = Object.fromEntries(CODEX_CHAPTERS.map((c) => [c.id, c]));

function islandMapSvg() {
  return `<figure class="codex-map" aria-label="万卷岛手绘舆图：七窗环绕潮心馆，南有听潮埠">
    <svg viewBox="0 0 820 450" role="img" aria-label="万卷岛手绘地图，标注潮心馆、育才院、织卷坊、青芷账房、缄默库、浮根圃、望潮台与听潮埠">
      <defs>
        <radialGradient id="cm-sea" cx="50%" cy="42%" r="75%"><stop offset="0" stop-color="#bff6ee"/><stop offset=".55" stop-color="#71dfe0"/><stop offset="1" stop-color="#2ba8c4"/></radialGradient>
        <radialGradient id="cm-isle" cx="45%" cy="38%" r="65%"><stop offset="0" stop-color="#d9f5ba"/><stop offset=".55" stop-color="#8fd592"/><stop offset="1" stop-color="#4eae7e"/></radialGradient>
        <filter id="cm-soft"><feGaussianBlur stdDeviation="7"/></filter>
      </defs>
      <rect width="820" height="450" rx="28" fill="url(#cm-sea)"/>
      <g opacity=".35" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round">
        <path d="M40 80c20-14 36-14 56 0s36 14 56 0M630 60c18-12 32-12 50 0s32 12 50 0M40 390c22-14 40-14 62 0s40 14 62 0M640 404c20-13 38-13 58 0s38 13 58 0"/>
      </g>
      <text x="42" y="56" fill="#0f5d63" font-size="18" font-family="'Songti SC',serif" opacity=".7">青 潮 海</text>
      <text x="660" y="420" fill="#0f5d63" font-size="14" font-family="Avenir Next,sans-serif" letter-spacing="3" opacity=".55">QILAN · 万卷岛</text>
      <!-- 岛影 -->
      <ellipse cx="410" cy="250" rx="300" ry="164" fill="#146b6a" opacity=".25" filter="url(#cm-soft)"/>
      <ellipse cx="410" cy="240" rx="304" ry="162" fill="#e7dab0"/>
      <ellipse cx="410" cy="239" rx="282" ry="146" fill="url(#cm-isle)"/>
      <ellipse cx="410" cy="236" rx="200" ry="106" fill="#f7edcf" opacity=".7"/>
      <!-- 环形路与支路 -->
      <g fill="none" stroke="#fff4d4" stroke-width="8" stroke-linecap="round" opacity=".92">
        <ellipse cx="410" cy="226" rx="104" ry="78"/>
        <path d="M410 304v64M308 226c-44 10-72 32-92 57M512 226c44 10 72 30 96 53M514 195c38-14 65-36 82-62M306 195c-38-14-64-36-80-62M410 148l-1-58"/>
        <path d="M476 286c38 10 66 26 90 52"/>
      </g>
      <!-- 岛心 -->
      <circle cx="410" cy="226" r="48" fill="#fff8e7" stroke="#4bb9ad" stroke-width="3"/>
      <circle cx="410" cy="226" r="34" fill="#6ac9b9" opacity=".22"/>
      <path d="M410 246v-34M410 224c-16-12-30-10-38 0M410 224c16-12 30-10 38 0" fill="none" stroke="#1d7e78" stroke-width="4" stroke-linecap="round"/>
      <circle cx="410" cy="226" r="7" fill="#f4c866"/>
      <!-- 节点 -->
      ${[
        ['heart', 410, 226, '心', '潮心馆', 0, 0],
        ['academy', 221, 283, '育', '育才院', -8, 38],
        ['atelier', 606, 278, '织', '织卷坊', 4, 38],
        ['ledger', 596, 134, '账', '青芷账房', 8, -22],
        ['quiet', 226, 133, '缄', '缄默库', -12, -22],
        ['garden', 270, 359, '根', '浮根圃', -6, 34],
        ['terrace', 408, 90, '望', '望潮台', 0, -22],
        ['dock', 568, 345, '埠', '听潮埠', 6, 34],
      ].map(([id, x, y, glyph, name, dx, dy]) => `
        <g class="cm-node" data-cm-place="${id}">
          <circle cx="${x}" cy="${y}" r="18" fill="#fffdf3" stroke="#269a98" stroke-width="3"/>
          <text x="${x}" y="${y + 6}" text-anchor="middle" font-size="18" font-weight="700" fill="#0e6463" font-family="'Songti SC',serif">${glyph}</text>
          <text x="${x + dx}" y="${y + dy}" text-anchor="middle" font-size="16" font-weight="600" fill="#0f4f51" font-family="'Songti SC',serif" stroke="#fffdf4" stroke-width="5" paint-order="stroke">${name}</text>
        </g>`).join('')}
      <!-- 小装饰 -->
      <g opacity=".8">
        <path d="M704 170c9-8 18-8 27 0M720 188c7-6 14-6 21 0" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round"/>
        <path d="M50 228l12-8 12 8-12 8zM84 214l12-8 12 8-12 8z" fill="#fff" opacity=".75"/>
        <g transform="translate(690 292)"><path d="M0 12C14 0 30-5 44-1c4 10 0 24-10 34-13 2-26-3-34-13z" fill="#fff8e3" opacity=".8"/><path d="M6 14c12-6 23-8 34-6" stroke="#77c9c0" stroke-width="2" fill="none"/></g>
      </g>
    </svg>
    <figcaption>万卷岛 · 七窗与听潮埠 <span>手绘舆图 · 据馆历一一二年春版</span></figcaption>
  </figure>`;
}

function chapterHTML(ch, state) {
  const entries = ch.entries.map((en) => `
    <article class="codex-entry">
      <div class="ce-kicker">${esc(en.kicker || '')}</div>
      <h3>${esc(en.title)}</h3>
      ${en.body.map((p) => `<p>${esc(p)}</p>`).join('')}
      ${en.quote ? `<blockquote class="ce-quote"><p>“${esc(en.quote.text)}”</p><cite>${esc(en.quote.cite || '')}</cite></blockquote>` : ''}
    </article>`).join('');
  const facts = ch.id === 'planet' ? `<div class="planet-facts">${PLANET_FACTS.map((f) => `<div><b>${esc(f.value)}</b><small>${esc(f.unit || '')}</small><span>${esc(f.label)}</span></div>`).join('')}</div>` : '';
  const map = ch.id === 'island' ? islandMapSvg() : '';
  return `
    <div class="codex-chapter-head">
      <div class="cch-no">${esc(ch.no)} <i>/ 08</i></div>
      <div class="cch-titles"><h2>${esc(ch.title)}</h2><div class="cch-en">${esc(ch.en || '')}</div></div>
      <p class="cch-lede">${esc(ch.lede || '')}</p>
    </div>
    ${map}
    ${facts}
    <div class="codex-entries">${entries}</div>
    <div class="codex-endmark"><span>卷终</span><i></i><span>潮水会替我们记得</span></div>`;
}

function dossierHTML(d, idx) {
  return `
    <div class="dossier-head">
      <div class="dossier-seal" aria-hidden="true">${esc(d.name.slice(0, 1))}</div>
      <div class="dossier-title">
        <div class="d-kicker">人物志 · ${String(idx + 1).padStart(2, '0')} / ${String(DOSSIERS.length).padStart(2, '0')}</div>
        <h2>${esc(d.name)} <small>${esc(d.en || '')}</small></h2>
        <div class="d-role">${esc(d.role || '')}</div>
        <div class="d-meta">${esc(d.meta || '')}</div>
      </div>
    </div>
    <blockquote class="dossier-quote"><p>“${esc(d.quote)}”</p></blockquote>
    <p class="dossier-intro">${esc(d.intro)}</p>
    <div class="dossier-bio">${(d.bio || []).map((p) => `<p>${esc(p)}</p>`).join('')}</div>
    <div class="dossier-traits">${(d.traits || []).map((t) => `<span>${esc(t)}</span>`).join('')}</div>
    <div class="dossier-bond"><b>与万卷馆</b><p>${esc(d.bond || '')}</p></div>`;
}

function volumeHTML(v, state) {
  const track = TRACK_BY_ID[v.track];
  const edId = state?.curated?.[v.id];
  const curated = !!edId;
  const ed = edId ? EDITION_BY_ID[edId] : null;
  return `
    <article class="vol-card ${curated ? 'is-curated' : 'is-locked'}" style="--tc:${track?.color || '#3fae7c'}">
      <div class="vc-top"><span class="vc-glyph">${esc(track?.glyph || '卷')}</span><span class="vc-track">${esc(track?.name || '')}</span>${curated ? `<span class="vc-ed">${esc(ed?.name || '')}</span>` : `<span class="vc-lock">${icon('lock', 13)} 未入藏</span>`}</div>
      <h3>《${esc(v.title)}》</h3>
      <div class="vc-author">${esc(v.author)} · ${esc(v.year)}</div>
      ${curated
        ? `<p class="vc-excerpt">${esc(v.excerpt)}</p><div class="vc-inscription">${esc(v.inscription || '')}</div>`
        : `<p class="vc-teaser">${esc(v.teaser)}</p><p class="vc-locked-tip">去织卷坊校勘此卷，才能读到卷中摘录。</p>`}
      ${curated ? `<div class="vc-stamp">入藏</div>` : ''}
    </article>`;
}

function volumesHTML(state) {
  const count = Object.keys(state?.curated || {}).length;
  return `
    <div class="codex-plain-head">
      <div><div class="d-kicker">卷灵 · THE LIVING VOLUMES</div><h2>十八卷，等人把它们缝起来</h2><p>每一卷入藏，都会让同卷种的潮眼产出更有底气，也会让望潮夜多一盏可念的灯。</p></div>
      <div class="cv-count"><b>${count}</b><span>/ 18 入藏</span></div>
    </div>
    <div class="vol-legend">${EDITIONS.map((e) => `<span><i>${esc(e.glyph)}</i>${esc(e.name)} · ${esc(e.detail)}</span>`).join('')}</div>
    <div class="volume-groups">
      ${TRACKS.map((t) => {
        const vs = VOLUMES.filter((v) => v.track === t.id);
        const have = vs.filter((v) => !!state?.curated?.[v.id]).length;
        return `<section class="volume-group" style="--tc:${t.color}">
          <div class="vg-head"><div class="vg-title"><span class="vg-glyph">${esc(t.glyph)}</span><div><h3>${esc(t.name)} <small>${esc(t.en)}</small></h3><p>${esc(t.desc)}</p></div></div><div class="vg-count">${have} / ${vs.length}</div></div>
          <div class="vol-grid">${vs.map((v) => volumeHTML(v, state)).join('')}</div>
        </section>`;
      }).join('')}
    </div>`;
}

function timelineHTML() {
  return `
    <div class="codex-plain-head">
      <div><div class="d-kicker">馆史 · A SHORT CHRONICLE</div><h2>从旧岸的一艘书舟，到今天的潮</h2><p>时间用馆历记。馆历元年，青芷在潮心树下把第一箱书搬上岛。</p></div>
    </div>
    <div class="timeline-layout">
      <ol class="timeline-list">${TIMELINE.map((t) => `<li><time>${esc(t.when)}</time><div><h3>${esc(t.title)}</h3><p>${esc(t.text)}</p></div></li>`).join('')}</ol>
      <aside class="voices-col">
        <h3>岛民口述 <small>VOICES FROM THE ISLAND</small></h3>
        ${VOICES.map((v) => `<blockquote class="voice-card"><p>“${esc(v.text)}”</p><cite>${esc(v.name)} · ${esc(v.role || '')}</cite></blockquote>`).join('')}
        <div class="oral-mini"><h4>浮根圃里的三卷口述</h4>${ORAL_HISTORIES.map((o) => `<div><b>${esc(o.title)}</b><span>${esc(o.teller)}</span></div>`).join('')}<small>完整口述在岛上的浮根圃里，可以坐下来听。</small></div>
      </aside>
    </div>`;
}

function glossaryHTML() {
  return `
    <div class="codex-plain-head">
      <div><div class="d-kicker">词条 · A SMALL LEXICON</div><h2>岛上的词</h2><p>潮水有潮水的说法，万卷馆有万卷馆的说法。</p></div>
      <label class="glossary-search"><span>${icon('eye', 16)} 找词</span><input id="glossary-filter" type="search" placeholder="输入一个词，比如：三缄、活页、页鲼……" autocomplete="off" aria-label="在词条里查找"></label>
    </div>
    <div class="glossary-count" id="glossary-count">共 ${GLOSSARY.length} 条 · 听卷人案头抄本</div>
    <dl class="glossary-list" id="glossary-list">${GLOSSARY.map((g) => `<div class="glossary-item" data-term="${attr(g.term + ' ' + g.text)}"><dt>${esc(g.term)}</dt><dd>${esc(g.text)}</dd></div>`).join('')}</dl>`;
}

/**
 * 创建图志视图。返回 div 节点（含关闭按钮，onClose 由外面处理）。
 */
export function createCodexView({ getState = () => null, getMeta = null, meta: initialMeta = null, onClose = () => {}, onPageAction = null, onPageToast = null, onCollationAction = null, initialTab = 'chapters', initialChapter = 'planet', initialPerson = 'tang', scene = false } = {}) {
  const view = {
    tab: TABS.some((t) => t.id === initialTab) ? initialTab : 'chapters',
    chapter: CHAPTER_BY_ID[initialChapter] ? initialChapter : CODEX_CHAPTERS[0].id,
    person: PERSON_BY_ID[initialPerson] ? initialPerson : DOSSIERS[0].id,
    query: '',
  };
  let state = getState();
  let meta = initialMeta || {};
  let pageSel = null, pageRot = 0;
  let collationTarget = 0, collationCompanion = 'tang';
  const toastPage = (text, tone = 'info') => { if (text && onPageToast) onPageToast(text, tone); };
  function pageFocus(selector) {
    const f = selector ? mainEl.querySelector(selector) : null;
    if (f) { try { f.focus({ preventScroll: true }); } catch { /* ignore */ } }
  }

  const el = document.createElement('div');
  el.className = 'codex-view';
  el.innerHTML = `
    <header class="codex-head">
      <div class="codex-brand"><span class="codex-seal" aria-hidden="true">志</span><div><h2 id="codex-title">万卷图志</h2><p>THE MYRIAD CODEX <i>·</i> 栖澜万卷馆</p></div></div>
      <div class="codex-tabs" role="tablist" aria-label="图志栏目"></div>
      <button class="icon-btn codex-close" type="button" aria-label="合上图志" data-codex-close data-entity="codex-close">${icon('close', 20)}</button>
    </header>
    <div class="codex-body">
      <nav class="codex-side" aria-label="图志目录" hidden></nav>
      <div class="codex-main" role="tabpanel" tabindex="-1"></div>
    </div>
    <footer class="codex-foot"><span>万卷图志 · 馆历一一二年春版</span><span>“读到这里，潮水会替你留着。”</span></footer>`;

  const tabsEl = el.querySelector('.codex-tabs');
  const sideEl = el.querySelector('.codex-side');
  const mainEl = el.querySelector('.codex-main');
  const bodyEl = el.querySelector('.codex-body');
  const closeBtn = el.querySelector('[data-codex-close]');

  tabsEl.innerHTML = TABS.map((t) => `<button class="codex-tab" type="button" role="tab" data-codex-tab="${t.id}" data-entity="codex-bookmark-${t.id}" aria-selected="false"><span>${t.label}</span><small>${t.hint}</small></button>`).join('');

  function updateTabs() {
    tabsEl.querySelectorAll('[data-codex-tab]').forEach((b) => {
      const on = b.dataset.codexTab === view.tab;
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      b.classList.toggle('is-active', on);
      b.tabIndex = on ? 0 : -1;
    });
  }
  function renderSide() {
    if (view.tab === 'chapters') {
      sideEl.hidden = false;
      sideEl.innerHTML = `<div class="side-caption">八章 · 正典</div>${CODEX_CHAPTERS.map((c) => `<button class="side-link ${c.id === view.chapter ? 'is-active' : ''}" type="button" data-codex-chapter="${c.id}" ${c.id === view.chapter ? 'aria-current="true"' : ''}><span class="sl-no">${esc(c.no)}</span><span><b>${esc(c.title)}</b><small>${esc(c.en || '')}</small></span></button>`).join('')}`;
    } else if (view.tab === 'people') {
      sideEl.hidden = false;
      sideEl.innerHTML = `<div class="side-caption">人物志 · 岛上的人</div>${DOSSIERS.map((d) => `<button class="side-link person-link ${d.id === view.person ? 'is-active' : ''}" type="button" data-codex-person="${d.id}" ${d.id === view.person ? 'aria-current="true"' : ''}><span class="sl-seal">${esc(d.name.slice(0, 1))}</span><span><b>${esc(d.name)}</b><small>${esc(d.role || '')}</small></span></button>`).join('')}`;
    } else {
      sideEl.hidden = true;
      sideEl.innerHTML = '';
    }
  }
  function renderMain({ resetScroll = true } = {}) {
    state = getState();
    if (getMeta) meta = getMeta();
    if (view.tab === 'chapters') {
      const ch = CHAPTER_BY_ID[view.chapter];
      mainEl.innerHTML = chapterHTML(ch, state);
    } else if (view.tab === 'people') {
      const d = PERSON_BY_ID[view.person];
      mainEl.innerHTML = dossierHTML(d, DOSSIERS.indexOf(d));
    } else if (view.tab === 'volumes') {
      mainEl.innerHTML = volumesHTML(state);
    } else if (view.tab === 'timeline') {
      mainEl.innerHTML = timelineHTML();
    } else if (view.tab === 'shore') {
      mainEl.innerHTML = codexShoreHTML(meta, state);
    } else if (view.tab === 'pages') {
      if (pageSel !== null && !state?.pageScroll?.hand?.[pageSel]) pageSel = null;
      mainEl.innerHTML = pageScrollHTML(state, meta, { sel: pageSel, rot: pageRot, scene: !!scene });
    } else if (view.tab === 'collation') {
      syncCollationTarget();
      mainEl.innerHTML = collationHTML(state, meta, { target: collationTarget, companion: collationCompanion, scene: !!scene });
    } else {
      mainEl.innerHTML = glossaryHTML();
      bindGlossary();
    }
    if (resetScroll) mainEl.scrollTop = 0;
    if (view.tab !== 'chapters' && view.tab !== 'people') mainEl.classList.add('is-wide');
    else mainEl.classList.remove('is-wide');
    if (view.tab === 'chapters') mainEl.setAttribute('aria-label', '章节正文');
    else if (view.tab === 'people') mainEl.setAttribute('aria-label', '人物志正文');
    else mainEl.setAttribute('aria-label', TABS.find((t) => t.id === view.tab)?.label || '图志正文');
  }
  function bindGlossary() {
    const input = mainEl.querySelector('#glossary-filter');
    const list = mainEl.querySelector('#glossary-list');
    const count = mainEl.querySelector('#glossary-count');
    if (!input || !list) return;
    const apply = () => {
      const q = input.value.trim().toLowerCase();
      let n = 0;
      list.querySelectorAll('.glossary-item').forEach((it) => {
        const hit = !q || it.dataset.term.toLowerCase().includes(q);
        it.hidden = !hit; if (hit) n++;
      });
      count.textContent = q ? `匹配 ${n} 条 · “${input.value.trim()}”` : `共 ${GLOSSARY.length} 条 · 听卷人案头抄本`;
    };
    input.addEventListener('input', apply);
    apply();
  }
  function selectPageHand(i) {
    const ps = state?.pageScroll;
    if (!ps || ps.finished || !ps.hand?.[i]) return;
    pageSel = pageSel === i ? null : i;
    pageRot = 0;
    renderMain({ resetScroll: false });
    pageFocus(pageSel !== null ? '.ps-hand-tile.is-selected' : `[data-page-hand="${i}"]`);
  }
  function rotatePageSelection() {
    const ps = state?.pageScroll;
    if (!ps || ps.finished || pageSel === null) return;
    pageRot = (pageRot + 1) % 4;
    renderMain({ resetScroll: false });
    pageFocus('[data-page-action="rotate"]');
  }
  function pageOutcomeMessage(before, after, kind) {
    const bs = before?.pageScroll || {}, ps = after?.pageScroll || {};
    if (ps.finished) return `结卷：「${ps.grade?.name || '一页初生'}」· 卷面分 ${ps.score}。`;
    if (kind === 'blank') {
      const n = Math.max(0, (ps.blanks || 0) - (bs.blanks || 0));
      return `留白 ×${n}：余韵 +${n * 2}。空着也是图的一部分。`;
    }
    const matched = (ps.edgeHits || 0) - (bs.edgeHits || 0);
    const joint = (ps.joint || 0) - (bs.joint || 0);
    const rHits = (ps.recipeHits || 0) - (bs.recipeHits || 0);
    const fresh = (ps.recipeNames || []).filter((n) => !(bs.recipeNames || []).includes(n));
    return `落页：接上 ${matched} 条边${joint ? ` · 合页 +${joint * 2}` : ''}${rHits ? ` · 互文 +${rHits * 2}` : ''}${fresh.length ? `（新入录：${fresh.join('、')}）` : ''}。`;
  }
  function doPagePlace(cellIndex) {
    if (!state?.pageScroll || state.pageScroll.finished) return;
    if (pageSel === null) { toastPage('先点一张手牌，再选位置。', 'info'); return; }
    const before = state;
    if (!onPageAction) return;
    const res = onPageAction('place', { hand: pageSel, cell: cellIndex, rotation: pageRot });
    if (!res?.ok) { toastPage(res?.error || '这一笔没落成。', 'warn'); return; }
    state = getState(); if (getMeta) meta = getMeta();
    const after = state;
    pageSel = null; pageRot = 0;
    renderMain({ resetScroll: false });
    toastPage(pageOutcomeMessage(before, after, 'place'), after.pageScroll?.finished ? 'gold' : 'good');
    pageFocus('.ps-hand-tile');
  }
  function doPageLeaveBlank() {
    if (!state?.pageScroll || state.pageScroll.finished || state.pageScroll.ink <= 0) return;
    const before = state;
    if (!onPageAction) return;
    const res = onPageAction('leave-blank', {});
    if (!res?.ok) { toastPage(res?.error || '这一笔没留成。', 'warn'); return; }
    state = getState(); if (getMeta) meta = getMeta();
    pageSel = null; pageRot = 0;
    renderMain({ resetScroll: false });
    toastPage(pageOutcomeMessage(before, state, 'blank'), 'info');
    pageFocus('.ps-hand-tile');
  }

  function syncCollationTarget() {
    const cur = state?.collation?.current;
    if (cur?.status === 'playing' && Array.isArray(cur.doubts) && cur.doubts.length) {
      if (!Number.isInteger(collationTarget) || collationTarget < 0 || collationTarget >= cur.doubts.length || cur.doubts[collationTarget].done) {
        const first = cur.doubts.findIndex((d) => !d.done);
        collationTarget = first >= 0 ? first : 0;
      }
    } else collationTarget = 0;
  }
  function doCollationAction(action, payload = {}) {
    if (!onCollationAction) return;
    const before = state;
    const res = onCollationAction(action, payload);
    if (!res?.ok) { toastPage(res?.error || '这一笔没落成。', 'warn'); return; }
    state = getState(); if (getMeta) meta = getMeta();
    syncCollationTarget();
    renderMain({ resetScroll: false });
    const cur = state?.collation?.current;
    let msg = '';
    if (action === 'path') msg = '校书路已选；起手牌组已入案。';
    else if (action === 'start') msg = cur?.log?.[0]?.text || '开卷。';
    else if (action === 'play' || action === 'end-turn') msg = cur?.log?.[0]?.text || '';
    else if (action === 'reward') {
      const id = payload.cardId;
      msg = id ? `校勘牌「${COLLATION_CARD_BY_ID[id]?.name || ''}」已夹进牌组。` : '这一卷不取牌，合上。';
    }
    if (msg) toastPage(msg, action === 'reward' || (cur?.status === 'settled') ? 'gold' : 'info');
  }

  function setTab(id) {
    if (!TABS.some((t) => t.id === id)) return;
    if (view.tab !== id) { pageSel = null; pageRot = 0; }
    view.tab = id;
    updateTabs(); renderSide(); renderMain({ resetScroll: true });
    el.querySelector(`[data-codex-tab="${id}"]`)?.focus({ preventScroll: true });
  }
  function setChapter(id) {
    if (!CHAPTER_BY_ID[id]) return;
    view.chapter = id;
    renderSide(); renderMain({ resetScroll: true });
    el.querySelector(`[data-codex-chapter="${id}"]`)?.focus({ preventScroll: true });
  }
  function setPerson(id) {
    if (!PERSON_BY_ID[id]) return;
    view.person = id;
    renderSide(); renderMain({ resetScroll: true });
    el.querySelector(`[data-codex-person="${id}"]`)?.focus({ preventScroll: true });
  }

  el.addEventListener('click', (e) => {
    const close = e.target.closest('[data-codex-close]');
    if (close) { onClose(); return; }
    const tab = e.target.closest('[data-codex-tab]');
    if (tab) { setTab(tab.dataset.codexTab); return; }
    const ch = e.target.closest('[data-codex-chapter]');
    if (ch) { setChapter(ch.dataset.codexChapter); return; }
    const pp = e.target.closest('[data-codex-person]');
    if (pp) { setPerson(pp.dataset.codexPerson); return; }
    if (view.tab === 'pages') {
      const pa = e.target.closest('[data-page-action]');
      if (pa) { if (pa.dataset.pageAction === 'rotate') rotatePageSelection(); else if (pa.dataset.pageAction === 'leave-blank') doPageLeaveBlank(); return; }
      const ph = e.target.closest('[data-page-hand]');
      if (ph) { selectPageHand(Number(ph.dataset.pageHand)); return; }
      const pc = e.target.closest('[data-page-cell]');
      if (pc) { doPagePlace(Number(pc.dataset.pageCell)); return; }
    }
    if (view.tab === 'collation') {
      const compBtn = e.target.closest('[data-collation-companion]');
      if (compBtn) { collationCompanion = compBtn.dataset.collationCompanion; renderMain({ resetScroll: false }); pageFocus(`[data-collation-companion="${collationCompanion}"]`); return; }
      const targetBtn = e.target.closest('[data-collation-target]');
      if (targetBtn && !targetBtn.disabled) { collationTarget = Number(targetBtn.dataset.collationTarget); renderMain({ resetScroll: false }); pageFocus(`[data-collation-target="${collationTarget}"]`); return; }
      const pathBtn = e.target.closest('[data-collation-path]');
      if (pathBtn) { doCollationAction('path', { path: pathBtn.dataset.collationPath }); return; }
      const startBtn = e.target.closest('[data-collation-start]');
      if (startBtn) { doCollationAction('start', { caseId: startBtn.dataset.collationStart, companion: collationCompanion }); return; }
      const actBtn = e.target.closest('[data-collation-action]');
      if (actBtn) { if (actBtn.dataset.collationAction === 'end-turn') doCollationAction('end-turn', {}); return; }
      const rewardBtn = e.target.closest('[data-collation-reward]');
      if (rewardBtn) { doCollationAction('reward', { cardId: rewardBtn.dataset.collationReward }); return; }
      const skipBtn = e.target.closest('[data-collation-skip-reward]');
      if (skipBtn) { doCollationAction('reward', { cardId: null }); return; }
      const cardBtn = e.target.closest('[data-collation-card]');
      if (cardBtn && !cardBtn.disabled) { doCollationAction('play', { hand: Number(cardBtn.dataset.collationCard), target: collationTarget }); return; }
    }
    const place = e.target.closest('[data-cm-place]');
    if (place && view.tab === 'chapters') { /* 地图只是装饰；不抢正文焦点 */ }
  });
  tabsEl.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const idx = TABS.findIndex((t) => t.id === view.tab);
    const next = TABS[(idx + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length];
    setTab(next.id);
  });

  el.addEventListener('keydown', (e) => {
    if (view.tab !== 'pages') return;
    const tag = (e.target?.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'r' || e.key === 'R') { e.preventDefault(); rotatePageSelection(); return; }
    if (/^[1-3]$/.test(e.key)) { e.preventDefault(); selectPageHand(Number(e.key) - 1); }
  });

  updateTabs(); renderSide(); renderMain({ resetScroll: true });
  // 首次聚焦由 main 的 modal 管理器决定；给当前 tab 提供自动焦点候选
  const activeTab = tabsEl.querySelector('.codex-tab.is-active');
  if (activeTab) activeTab.setAttribute('data-autofocus', '');
  closeBtn.setAttribute('aria-label', '合上万卷图志');

  return {
    el,
    setTab, setChapter, setPerson,
    refresh() { state = getState(); renderMain({ resetScroll: false }); },
    focus() { activeTab?.focus({ preventScroll: true }); },
  };
}

export default createCodexView;
