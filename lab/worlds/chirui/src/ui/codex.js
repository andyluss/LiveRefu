// 赤蕤 · 野潮 —— 图志：八章世界志、人物志、九根湾潮图、回声、风物词典与落潮图鉴
import { CODEX_CHAPTERS, CHARACTERS, PLACES, GLOSSARY } from '../content/codex.js';
import { ECHOES, ECHO_LIST } from '../content/echoes.js';
import { ENDINGS, ENDING_ORDER, endingFor } from '../sim/ending.js';
import { FACTIONS, FACTION_MAP } from '../sim/model.js';
import { icon } from './icons.js';
import { renderBayMap } from './map.js';

const TABS = [
  { id: 'chapters', label: '卷章', ico: 'book' },
  { id: 'people', label: '人物', ico: 'paw' },
  { id: 'places', label: '潮图', ico: 'map' },
  { id: 'echoes', label: '回声', ico: 'spark' },
  { id: 'glossary', label: '词典', ico: 'scroll' },
  { id: 'endings', label: '落潮', ico: 'sunrise' },
];

const ENDING_CLUES = {
  confluence: '让树、潮、粮、公义与停火，勉强同时站住。',
  afterglow: '把树与潮救回来，却没能把每个人都请到同一张案前。',
  embers: '七潮跑完，不完美，也没有全输。',
  ironbough: '止住了刀，却让树冠被哨卡与铁枝围住。',
  mudfoot: '把旧席掀翻，让泥脚坐上树；新根也扎疼旧土。',
  blacktide: '任由黑脉、赤潮与枯井彼此拖累。',
  war: '让裂痕跨过那条线，火把便过了桥。',
};

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export class Codex {
  constructor({ container, echoIds = [], seenEndings = [], onClose = () => {}, state = null }) {
    this.container = container;
    this.echoIds = new Set(echoIds || []);
    this.seenEndings = new Set(seenEndings || []);
    this.onClose = onClose;
    this.state = state;
    this.tab = 'chapters';
    this.chapterIdx = 0;
    this.charId = 'axi';
    this.placeId = 'windpost';
    this.echoId = ECHO_LIST.find((id) => this.echoIds.has(id)) || ECHO_LIST[0];
    this.endingId = ENDING_ORDER[0];
    this.query = '';
    this._onClick = this._onClick.bind(this);
    this._onInput = this._onInput.bind(this);
    this._onKey = this._onKey.bind(this);
    container.addEventListener('click', this._onClick);
    container.addEventListener('input', this._onInput);
    container.addEventListener('keydown', this._onKey);
    this.render();
  }

  open(tab = 'chapters', data = null) {
    if (TABS.some((t) => t.id === tab)) this.tab = tab;
    if (tab === 'chapters' && typeof data === 'number') this.chapterIdx = Math.max(0, Math.min(CODEX_CHAPTERS.length - 1, data));
    if (tab === 'people' && data) this.charId = data;
    if (tab === 'places' && data) this.placeId = data;
    if (tab === 'echoes' && data) this.echoId = data;
    if (tab === 'endings' && data && ENDING_ORDER.includes(data)) this.endingId = data;
    // 首次打开：构造函数已渲染外壳，这里只原地刷新，避免同一帧里重建整层 / 重播动画。
    if (this.container.querySelector('.codex-shell')) this._refresh({ tabChanged: true });
    else this.render();
  }

  close() { this.onClose?.(); }
  destroy() {
    this.container.removeEventListener('click', this._onClick);
    this.container.removeEventListener('input', this._onInput);
    this.container.removeEventListener('keydown', this._onKey);
  }

  _onKey(e) {
    if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); this.close(); }
  }

  _onInput(e) {
    if (e.target?.id === 'glossary-search') {
      this.query = e.target.value || '';
      // 只替换结果区，输入框本身留在 DOM 里：连续打字不会丢焦点。
      this._syncGlossaryResults();
    }
  }

  _activeSelector() {
    if (this.tab === 'chapters') return `.codex-item[data-codex-chapter="${this.chapterIdx}"]`;
    if (this.tab === 'people') return `.codex-item[data-codex-char="${this.charId}"]`;
    if (this.tab === 'places') return `.codex-item[data-place="${this.placeId}"]`;
    if (this.tab === 'echoes') return `.codex-item[data-codex-echo="${this.echoId}"]`;
    if (this.tab === 'endings') return `.codex-item[data-codex-ending="${this.endingId}"]`;
    return null;
  }

  _sideCount() {
    if (this.tab === 'chapters') return `${CODEX_CHAPTERS.length} 卷`;
    if (this.tab === 'people') return `${CHARACTERS.length} 人`;
    if (this.tab === 'places') return `${PLACES.length} 处`;
    if (this.tab === 'echoes') return `${this.echoIds.size} / ${ECHO_LIST.length} 枚回声`;
    if (this.tab === 'glossary') return `${GLOSSARY.length} 词`;
    return `${this.seenEndings.size} / 7 落潮`;
  }

  // 原地换页：只改左侧 active、左侧列表 / 计数与正文 innerHTML；
  // 不重建 .codex-overlay / .codex-shell，因此不重播入场动画，也不会闪一帧。
  _refresh({ tabChanged = false, focusActive = false } = {}) {
    const q = (sel) => this.container.querySelector(sel);
    this.container.querySelectorAll('.codex-tab').forEach((btn) => {
      const on = btn.dataset.codexTab === this.tab;
      btn.classList.toggle('is-active', on);
      if (on) btn.setAttribute('aria-current', 'page'); else btn.removeAttribute('aria-current');
    });
    const list = q('#codex-list');
    if (list) {
      const st = list.scrollTop, sl = list.scrollLeft;
      list.innerHTML = this._renderList();
      if (tabChanged) { list.scrollTop = 0; list.scrollLeft = 0; }
      else { list.scrollTop = st; list.scrollLeft = sl; }
    }
    const count = q('#codex-side-count');
    if (count) count.textContent = this._sideCount();
    const content = q('#codex-content');
    if (content) {
      content.innerHTML = this._renderContent();
      content.scrollTop = 0;
    }
    if (focusActive) {
      const sel = this._activeSelector();
      const el = sel ? q(sel) : null;
      if (el) { try { el.focus({ preventScroll: true }); } catch { /* ignore */ } }
    }
  }

  _onClick(e) {
    if (e.target.classList?.contains('codex-overlay')) { this.close(); return; }
    const tabEl = e.target.closest('[data-codex-tab]');
    if (tabEl) {
      const next = tabEl.dataset.codexTab;
      if (!TABS.some((t) => t.id === next) || this.tab === next) return;
      this.tab = next;
      this._refresh({ tabChanged: true });
      return;
    }
    const chapEl = e.target.closest('[data-codex-chapter]');
    if (chapEl) {
      const idx = Number(chapEl.dataset.codexChapter) || 0;
      if (this.tab === 'chapters' && this.chapterIdx === idx) return;
      this.chapterIdx = idx; this.tab = 'chapters';
      this._refresh({ focusActive: true });
      return;
    }
    const charEl = e.target.closest('[data-codex-char]');
    if (charEl) {
      const id = charEl.dataset.codexChar;
      if (this.tab === 'people' && this.charId === id) return;
      this.charId = id; this.tab = 'people';
      this._refresh({ focusActive: true });
      return;
    }
    const placeEl = e.target.closest('[data-place]');
    if (placeEl) {
      const pid = placeEl.dataset.place === 'ebb' ? 'ebbstage' : placeEl.dataset.place;
      if (this.tab === 'places' && this.placeId === pid) return;
      this.placeId = pid; this.tab = 'places';
      this._refresh({ focusActive: true });
      return;
    }
    const echoEl = e.target.closest('[data-codex-echo]');
    if (echoEl) {
      const id = echoEl.dataset.codexEcho;
      if (this.tab === 'echoes' && this.echoId === id) return;
      this.echoId = id; this.tab = 'echoes';
      this._refresh({ focusActive: true });
      return;
    }
    const endEl = e.target.closest('[data-codex-ending]');
    if (endEl) {
      const id = endEl.dataset.codexEnding;
      if (this.tab === 'endings' && this.endingId === id) return;
      this.endingId = id; this.tab = 'endings';
      this._refresh({ focusActive: true });
      return;
    }
    const actionEl = e.target.closest('[data-codex-action]');
    if (actionEl) {
      const a = actionEl.dataset.codexAction;
      if (a === 'close') this.close();
      else if (a === 'prev-chapter' || a === 'next-chapter') {
        const n = a === 'prev-chapter'
          ? Math.max(0, this.chapterIdx - 1)
          : Math.min(CODEX_CHAPTERS.length - 1, this.chapterIdx + 1);
        if (n === this.chapterIdx) return;
        this.chapterIdx = n; this.tab = 'chapters';
        this._refresh({ focusActive: true });
      } else if (a === 'open-map') {
        if (this.tab !== 'places') { this.tab = 'places'; this._refresh({ tabChanged: true }); }
      } else if (a === 'chapter') {
        const idx = Math.max(0, Math.min(CODEX_CHAPTERS.length - 1, Number(actionEl.dataset.idx) || 0));
        if (this.tab === 'chapters' && this.chapterIdx === idx) return;
        this.tab = 'chapters'; this.chapterIdx = idx;
        this._refresh({ focusActive: true });
      }
      return;
    }
  }

  _renderList() {
    const t = this.tab;
    if (t === 'chapters') {
      return CODEX_CHAPTERS.map((c, i) => `<button class="codex-item ${i === this.chapterIdx ? 'is-active' : ''}" data-codex-chapter="${i}"><span class="num">${c.num}</span><span><strong>${esc(c.title)}</strong><small>${esc((c.subtitle || '').slice(0, 18))}</small></span></button>`).join('');
    }
    if (t === 'people') {
      return CHARACTERS.map((c) => {
        const fc = FACTION_MAP[c.faction];
        return `<button class="codex-item person ${c.id === this.charId ? 'is-active' : ''}" data-codex-char="${c.id}"><span class="dot" style="--c:${c.color || fc?.color || '#ffc56e'}"></span><span><strong>${esc(c.name)}</strong><small>${esc(c.role)}</small></span></button>`;
      }).join('');
    }
    if (t === 'places') {
      return PLACES.map((p) => `<button class="codex-item place ${p.id === this.placeId ? 'is-active' : ''}" data-place="${p.id}"><span class="place-ico">${icon(this._placeIcon(p), 15)}</span><span><strong>${esc(p.name)}</strong><small>${esc(p.kind)} · ${esc(p.subtitle)}</small></span></button>`).join('');
    }
    if (t === 'echoes') {
      return ECHO_LIST.map((id, i) => {
        const e = ECHOES[id]; const got = this.echoIds.has(id);
        return `<button class="codex-item echo ${id === this.echoId ? 'is-active' : ''} ${got ? '' : 'is-locked'}" data-codex-echo="${id}"><span class="num">${e.index}</span><span><strong>${got ? esc(e.title) : '尚未听见'}</strong><small>${got ? esc(e.place) : '藏在潮路的某处'}</small></span></button>`;
      }).join('');
    }
    if (t === 'endings') {
      return ENDING_ORDER.map((id, i) => {
        const e = ENDINGS[id]; const got = this.seenEndings.has(id);
        return `<button class="codex-item ending ${id === this.endingId ? 'is-active' : ''} ${got ? '' : 'is-locked'}" data-codex-ending="${id}"><span class="num">${got ? e.no : '?'}</span><span><strong>${got ? esc(e.title) : '尚未抵达'}</strong><small>${got ? esc(e.en) : '七潮之后'}</small></span></button>`;
      }).join('');
    }
    return '';
  }

  _placeIcon(p) {
    if (p.id === 'windpost') return 'feather';
    if (p.id === 'nursery') return 'leaf';
    if (p.id === 'saltmirror' || p.id === 'tideeye') return 'drop';
    if (p.id === 'roost' || p.id === 'candlehold') return 'root';
    if (p.id === 'brokenridge') return 'blade';
    if (p.id === 'sunkenbay' || p.id === 'homesick' || p.id === 'mossterrace') return 'wave';
    if (p.id === 'mudflat') return 'fist';
    return 'compass';
  }

  _renderChapter() {
    const c = CODEX_CHAPTERS[this.chapterIdx];
    const blocks = c.blocks.map((b) => {
      if (b.type === 'p') return `<p>${esc(b.text).replace(/\n/g, '<br>')}</p>`;
      if (b.type === 'h3') return `<h3>${esc(b.text)}</h3>`;
      if (b.type === 'quote') return `<blockquote><p>${esc(b.text)}</p>${b.by ? `<cite>— ${esc(b.by)}</cite>` : ''}</blockquote>`;
      if (b.type === 'list') return `<ul class="codex-ul">${(b.items || []).map((it) => `<li>${esc(it)}</li>`).join('')}</ul>`;
      return '';
    }).join('');
    let map = '';
    if (c.id === 'bay') {
      map = `<div class="codex-map-inline">${renderBayMap({})}<button class="btn-inline" data-codex-action="open-map">打开完整潮图 ${icon('arrowRight', 14)}</button></div>`;
    }
    return `<article class="codex-chapter">
      <div class="codex-chapter-kicker"><span>卷 ${c.num}</span><i></i><span>潮历四十一年</span></div>
      <h2>${esc(c.title)}</h2>
      <p class="codex-chapter-sub">${esc(c.subtitle || '')}</p>
      <div class="codex-body">${blocks}${map}</div>
      <div class="codex-chapter-foot">
        <button class="btn-ghost" data-codex-action="prev-chapter" ${this.chapterIdx === 0 ? 'disabled' : ''}>${icon('arrowLeft', 15)} 上一卷</button>
        <span class="chapter-dots">${CODEX_CHAPTERS.map((_, i) => `<i class="${i === this.chapterIdx ? 'on' : ''}"></i>`).join('')}</span>
        <button class="btn-ghost" data-codex-action="next-chapter" ${this.chapterIdx === CODEX_CHAPTERS.length - 1 ? 'disabled' : ''}>下一卷 ${icon('arrowRight', 15)}</button>
      </div>
    </article>`;
  }

  _renderPerson() {
    const c = CHARACTERS.find((x) => x.id === this.charId) || CHARACTERS[0];
    const f = FACTION_MAP[c.faction];
    return `<article class="codex-person" style="--accent:${c.color || f?.color || '#ffc56e'}">
      <div class="person-head">
        <div class="person-glyph">${icon(c.faction === 'post' ? 'feather' : c.faction === 'mud' ? 'fist' : c.faction === 'nest' ? 'ear' : c.faction === 'claw' ? 'claw' : c.faction === 'archive' ? 'book' : 'root', 36)}</div>
        <div>
          <div class="codex-chapter-kicker"><span>${esc(f?.name || '九根湾')}</span><i></i><span>${esc(c.role)}</span></div>
          <h2>${esc(c.name)}</h2>
          <p class="person-tagline">“${esc(c.tagline)}”</p>
        </div>
      </div>
      <div class="codex-body">${(c.bio || []).map((p) => `<p>${esc(p)}</p>`).join('')}
        <div class="person-trio">
          <div><small>想要</small><p>${esc(c.want || '')}</p></div>
          <div><small>害怕</small><p>${esc(c.fear || '')}</p></div>
          <div><small>没说出口</small><p>${esc(c.secret || '')}</p></div>
        </div>
        <blockquote><p>“${esc(c.quote || '')}”</p><cite>— ${esc(c.name)}</cite></blockquote>
        ${(c.relation || []).length ? `<h3>与人</h3><ul class="codex-ul">${c.relation.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>` : ''}
      </div>
    </article>`;
  }

  _renderPlaces() {
    const p = PLACES.find((x) => x.id === this.placeId) || PLACES[0];
    return `<article class="codex-places">
      <div class="places-map">${renderBayMap({ highlight: p.id })}</div>
      <div class="place-detail">
        <div class="codex-chapter-kicker"><span>${esc(p.kind)}</span><i></i><span>九根湾</span></div>
        <h2>${esc(p.name)}</h2>
        <p class="place-sub">${esc(p.subtitle)}</p>
        <p>${esc(p.desc)}</p>
        <ul class="codex-ul">${(p.detail || []).map((d) => `<li>${esc(d)}</li>`).join('')}</ul>
        <div class="place-hint">${icon('compass', 14)} 点图上的地点，可以换着看。</div>
      </div>
    </article>`;
  }

  _renderEchoes() {
    const e = ECHOES[this.echoId] || ECHOES[ECHO_LIST[0]];
    const got = this.echoIds.has(e.id);
    if (!got) {
      return `<article class="codex-echo locked">
        <div class="echo-sigil">${icon('lock', 36)}</div>
        <div class="codex-chapter-kicker"><span>回声 ${e.index}</span><i></i><span>尚未听见</span></div>
        <h2>一枚还在潮水里的回声</h2>
        <p class="echo-locked-text">三条潮路各藏着一枚回声。它可能长在老根瘤里、压在盐板下，或者卡在长庚号的船骨旁。</p>
        <div class="echo-hint">${icon('compass', 15)} ${esc(e.place)} · 沿着偏开的支路找找看；听到后，它会一直留在这里。</div>
      </article>`;
    }
    return `<article class="codex-echo" style="--accent:${e.tone}">
      <div class="echo-sigil">${icon('spark', 33)}</div>
      <div class="codex-chapter-kicker"><span>回声 ${e.index}</span><i></i><span>${esc(e.place)}</span></div>
      <h2>${esc(e.title)}</h2>
      <p class="echo-sub">${esc(e.subtitle)}</p>
      <div class="echo-text">${e.text.map((t) => `<p>${esc(t)}</p>`).join('')}</div>
      <blockquote><p>${esc(e.whisper)}</p><cite>— 你把手从潮纹石上收回</cite></blockquote>
    </article>`;
  }

  _glossaryMatches() {
    const q = this.query.trim();
    return GLOSSARY.filter((g) => !q || g.term.includes(q) || g.desc.includes(q));
  }

  _glossaryResultsHTML(list) {
    return list.length
      ? `<div class="glossary-grid">${list.map((g) => `<div class="gloss-item"><h4>${esc(g.term)}</h4><p>${esc(g.desc)}</p></div>`).join('')}</div>`
      : `<div class="glossary-empty">词典里没有这个词。试试「潮」「根」「灯果」。</div>`;
  }

  _syncGlossaryResults() {
    const list = this._glossaryMatches();
    const count = this.container.querySelector('#glossary-count');
    if (count) count.textContent = `${list.length} 条`;
    const host = this.container.querySelector('#glossary-results');
    if (host) host.innerHTML = this._glossaryResultsHTML(list);
  }

  _renderGlossary() {
    const list = this._glossaryMatches();
    return `<article class="codex-glossary">
      <div class="codex-chapter-kicker"><span>风物词典</span><i></i><span>${GLOSSARY.length} 条</span></div>
      <h2>风物词典</h2>
      <p class="codex-chapter-sub">九根湾的人、物、礼与病。不知道哪个词，就来这里翻。</p>
      <div class="glossary-search"><span>${icon('eye', 16)}</span><input id="glossary-search" type="search" placeholder="搜一个词：潮眼、赤茴、贴颊礼…" value="${esc(this.query)}" autocomplete="off" /><small id="glossary-count">${list.length} 条</small></div>
      <div id="glossary-results">${this._glossaryResultsHTML(list)}</div>
    </article>`;
  }

  _renderEndings() {
    const id = ENDING_ORDER.includes(this.endingId) ? this.endingId : ENDING_ORDER[0];
    const e = ENDINGS[id]; const got = this.seenEndings.has(id);
    return `<article class="codex-endings">
      <div class="codex-chapter-kicker"><span>七种落潮</span><i></i><span>已见 ${this.seenEndings.size} / ${ENDING_ORDER.length}</span></div>
      <h2>落潮图鉴</h2>
      <p class="codex-chapter-sub">同一湾水，七种落潮。没有哪一种，是白跑的。</p>
      <div class="ending-cards">
        ${ENDING_ORDER.map((eid) => {
          const ed = ENDINGS[eid]; const ok = this.seenEndings.has(eid);
          return `<button class="ending-card ${eid === id ? 'is-active' : ''} ${ok ? '' : 'is-locked'}" data-codex-ending="${eid}" style="--accent:${ed.accent}">
            <span class="ending-no">${ok ? ed.no : '？'}</span>
            <strong>${ok ? esc(ed.title) : '尚未抵达'}</strong>
            <small>${ok ? esc(ed.tagline) : esc(ENDING_CLUES[eid] || '')}</small>
            <em>${ok ? esc(ed.en) : 'LOCKED'}</em>
          </button>`;
        }).join('')}
      </div>
      <div class="ending-detail ${got ? '' : 'is-locked'}">
        <div class="ending-detail-top"><span>${got ? `落潮 ${e.no}` : '未解锁'}</span><h3>${got ? esc(e.title) : '尚未抵达的落潮'}</h3><span class="ending-en">${got ? esc(e.en) : '—'}</span></div>
        <p>${got ? esc(e.tagline) : '这一种落潮会在你的七潮跑到尽头时出现。别急着查答案——先去跑一潮。'}</p>
        ${got ? `<p class="muted">${esc(e.intro)}</p>` : `<div class="ending-hint">${icon('compass', 15)} 线索：${esc(ENDING_CLUES[id] || '')}</div>`}
      </div>
    </article>`;
  }

  _renderContent() {
    if (this.tab === 'chapters') return this._renderChapter();
    if (this.tab === 'people') return this._renderPerson();
    if (this.tab === 'places') return this._renderPlaces();
    if (this.tab === 'echoes') return this._renderEchoes();
    if (this.tab === 'glossary') return this._renderGlossary();
    if (this.tab === 'endings') return this._renderEndings();
    return '';
  }

  render() {
    const list = this._renderList();
    this.container.innerHTML = `
      <div class="codex-overlay" role="dialog" aria-modal="true" aria-label="赤蕤图志">
        <div class="codex-shell">
          <aside class="codex-side">
            <div class="codex-brand">
              <span class="codex-seal">志</span>
              <div><strong>赤蕤图志</strong><small>CHIRUI · FIELD NOTES</small></div>
            </div>
            <nav class="codex-tabs" aria-label="图志分类">
              ${TABS.map((t) => `<button class="codex-tab ${t.id === this.tab ? 'is-active' : ''}" data-codex-tab="${t.id}"${t.id === this.tab ? ' aria-current="page"' : ''}>${icon(t.ico, 15)}<span>${t.label}</span></button>`).join('')}
            </nav>
            <div class="codex-list" id="codex-list">${list}</div>
            <div class="codex-side-foot">
              <span>${icon('feather', 13)} 信不过夜，路不问旗。</span>
              <span id="codex-side-count">${this._sideCount()}</span>
            </div>
          </aside>
          <section class="codex-main">
            <button class="codex-close" data-codex-action="close" aria-label="合上图志">${icon('close', 20)}<kbd>Esc</kbd></button>
            <div class="codex-content" id="codex-content">${this._renderContent()}</div>
          </section>
        </div>
      </div>`;
    const closeBtn = this.container.querySelector('.codex-close');
    if (closeBtn) setTimeout(() => { try { closeBtn.focus({ preventScroll: true }); } catch {} }, 30);
  }
}

export default Codex;
