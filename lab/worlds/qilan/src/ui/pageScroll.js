// 「补页成图」· 图志「补页」页签、望潮夜卷面卡与馆运簿季版。
// 只渲染 HTML；落页/留白等动作由 main 的 onPageAction 走 engine。

import { icon } from './icons.js';
import {
  PAGE_THEMES, PAGE_RECIPES, PAGE_RECIPE_BY_NAME, PAGE_SCROLL_CELLS, PAGE_SCROLL_CENTER_INDEX,
  PAGE_SCROLL_TIDES, PAGE_SCROLL_INKS, PAGE_SCROLL_HAND, rotatePageEdges,
} from '../content/pageScroll.js';

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const THEME_META = {
  '潮': { bg: '#e4f7f3', edge: '#3a9fa3', ink: '#175762', accent: '#a7e9de', shape: 'wave' },
  '根': { bg: '#eff6e2', edge: '#7eb575', ink: '#335d3e', accent: '#c7e3a6', shape: 'root' },
  '字': { bg: '#fbf2dc', edge: '#bf9e69', ink: '#6a4d2a', accent: '#e9d4aa', shape: 'word' },
  '灯': { bg: '#fff4d0', edge: '#dba74e', ink: '#7a571d', accent: '#f7d788', shape: 'lamp' },
};
const DIRS = [
  { dr: -1, dc: 0, e: 0, n: 2 }, { dr: 0, dc: 1, e: 1, n: 3 },
  { dr: 1, dc: 0, e: 2, n: 0 }, { dr: 0, dc: -1, e: 3, n: 1 },
];

export function pageTileSvg(tile, opts = {}) {
  if (!tile) return '';
  const th = THEME_META[tile.theme] || THEME_META['潮'];
  const edges = opts.preRotate ? rotatePageEdges(tile.edges, opts.preRotate) : (tile.edges || ['潮', '潮', '潮', '潮']);
  const edgeBadge = (idx, x, y) => {
    const t = edges[idx]; const d = THEME_META[t] || th;
    return `<g><circle cx="${x}" cy="${y}" r="8.7" fill="#fffdf4" stroke="${d.edge}" stroke-width="1.8"/><text x="${x}" y="${y + 3.3}" text-anchor="middle" font-size="9.5" font-weight="700" fill="${d.ink}" font-family="Songti SC, STSong, serif">${esc(t)}</text></g>`;
  };
  const mark = th.shape === 'wave' ? '<path d="M22 47c8-6 13-6 21 0s13 6 21 0 13-6 21 0" fill="none" stroke="#fff" stroke-width="2" opacity=".35"/><path d="M22 57c8-6 13-6 21 0s13 6 21 0 13-6 21 0" fill="none" stroke="#fff" stroke-width="2" opacity=".35"/>'
    : th.shape === 'root' ? '<path d="M50 29v27m0-13c-7 2-11 5-15 10m15-16c7 2 11 5 15 10m-15 2c-4 6-9 8-13 10m13-14c4 6 9 8 13 10" fill="none" stroke="#fff" stroke-width="2" opacity=".5" stroke-linecap="round"/>'
    : th.shape === 'word' ? '<g opacity=".42" fill="none" stroke="#fff" stroke-width="1.6"><path d="M32 37h36M32 46h36M32 55h36M32 64h36M40 32v37M51 32v37M62 32v37"/></g>'
    : '<circle cx="50" cy="50" r="29" fill="#fff" opacity=".24"/><g stroke="#fff" stroke-width="2" opacity=".5" stroke-linecap="round"><path d="M50 22v-7M50 78v7M22 50h-7M78 50h7M30 30l-5-5M70 30l5-5M30 70l-5 5M70 70l5 5"/></g>';
  return `<svg class="ps-tile-svg" viewBox="0 0 100 100" role="img" aria-label="${tile.center ? '卷心页' : `${esc(tile.theme)}页`}，四边 ${esc(edges.join('、'))}">
    <rect x="1.5" y="1.5" width="97" height="97" rx="15" fill="${th.bg}" stroke="${th.edge}" stroke-width="2"/>
    <rect x="4.5" y="4.5" width="91" height="91" rx="12" fill="none" stroke="#fff" stroke-width="1" opacity=".75"/>
    ${mark}
    <circle cx="50" cy="50" r="23.5" fill="${th.accent}" opacity=".93"/>
    <circle cx="50" cy="50" r="23.5" fill="none" stroke="${th.edge}" stroke-width="1.2" opacity=".65"/>
    <text x="50" y="59" text-anchor="middle" font-size="27" font-weight="700" fill="${th.ink}" font-family="Songti SC, STSong, serif">${esc(tile.theme)}</text>
    ${edgeBadge(0, 50, 11)}${edgeBadge(1, 89, 50)}${edgeBadge(2, 50, 89)}${edgeBadge(3, 11, 50)}
    ${tile.center ? '<path d="M76 4 L96 24 L76 24Z" fill="#fff7d8" opacity=".95"/>' : ''}
  </svg>`;
}

export function pageMiniBoardHTML(board, { label = '卷面缩略' } = {}) {
  if (!Array.isArray(board)) return '';
  return `<div class="ps-mini-board" role="img" aria-label="${esc(label)}">${Array.from({ length: PAGE_SCROLL_CELLS }, (_, i) => {
    const t = board[i];
    return t ? `<span class="ps-mini-cell">${pageTileSvg(t)}</span>` : '<span class="ps-mini-cell is-empty" aria-hidden="true">·</span>';
  }).join('')}</div>`;
}

function isOpen(board, i) {
  const r = Math.floor(i / 5), c = i % 5;
  return DIRS.some((d) => {
    const nr = r + d.dr, nc = c + d.dc;
    return nr >= 0 && nr < 5 && nc >= 0 && nc < 5 && !!board[nr * 5 + nc];
  });
}

function recipesHTML(recipeNames) {
  const got = new Set(recipeNames || []);
  return PAGE_RECIPES.map((r) => {
    const found = got.has(r.name);
    return `<div class="ps-recipe ${found ? 'is-found' : ''}"><span class="ps-rp">${esc(r.a)}×${esc(r.b)}</span><b>${esc(r.name)}</b>${found ? `<small>${esc(r.note)}</small>` : ''}</div>`;
  }).join('');
}

function archiveHTML(meta, currentStart) {
  const list = (Array.isArray(meta?.pageScrolls) ? meta.pageScrolls : []).filter((e) => e && e.start !== currentStart).slice().reverse();
  if (!list.length) return '';
  return `<section class="ps-archive" aria-label="往季卷面">
    <div class="ps-subhead"><div><h3>往季卷面 <small>PAST SCROLLS</small></h3><span>每一季的补页都收在馆运簿里，旧卷可以再翻。</span></div><b>${list.length} 卷</b></div>
    <div class="ps-archive-list">${list.slice(0, 3).map((e, i) => `<details class="ps-archive-item">
      <summary><span class="ps-archive-grade">「${esc(e.grade)}」</span><span class="ps-archive-meta">卷面分 ${Number(e.score) || 0} · 落页 ${Number(e.placed) || 0}/24 · 互文录 ${(e.recipeNames || []).length}/10 · 留白 ${Number(e.blanks) || 0}</span><span class="ps-archive-idx">第 ${list.length - i} 卷</span></summary>
      <div class="ps-archive-body">
        ${e.board ? pageMiniBoardHTML(e.board, { label: `往季卷面：${e.grade}` }) : ''}
        <div><p class="ps-archive-line">${esc(e.gradeLine || '')}</p><div class="ps-archive-tags">${(e.recipeNames || []).length ? e.recipeNames.map((n) => `<span>${esc(n)}</span>`).join('') : '<small>还没拼出互文。</small>'}</div></div>
      </div>
    </details>`).join('')}</div>
  </section>`;
}

function statsHTML(ps) {
  return `<div class="ps-stats" aria-label="补页卷面状态">
    <span class="ps-stat is-tide">${icon('clock', 12)} 第 <b>${ps.tide}</b> / ${PAGE_SCROLL_TIDES} 潮</span>
    <span class="ps-stat">本潮墨 <b>${ps.ink}</b> / ${PAGE_SCROLL_INKS}</span>
    <span class="ps-stat">落页 <b>${ps.placed}</b> / 24</span>
    <span class="ps-stat">接页 <b>${ps.edgeHits}</b></span>
    <span class="ps-stat">合页 <b>${ps.joint}</b></span>
    <span class="ps-stat">互文录 <b>${(ps.recipeNames || []).length}</b> / 10</span>
    <span class="ps-stat">留白 <b>${ps.blanks}</b></span>
    <span class="ps-stat is-score">卷面分 <b>${ps.score}</b></span>
  </div>`;
}

function boardHTML(ps) {
  return `<div class="ps-board-shell"><div class="ps-board" role="grid" aria-label="5×5 补页卷面">${Array.from({ length: PAGE_SCROLL_CELLS }, (_, i) => {
    const t = ps.board[i];
    const r = Math.floor(i / 5) + 1, c = (i % 5) + 1;
    if (t) return `<button class="ps-cell is-filled ${t.center ? 'is-center' : ''}" type="button" data-page-cell="${i}" disabled aria-label="第 ${r} 行第 ${c} 列：${t.center ? '卷心页' : `${t.theme}页`}"><span class="ps-tile-wrap">${pageTileSvg(t)}</span>${t.center ? '<span class="ps-center-flag">卷心页</span>' : ''}</button>`;
    const open = isOpen(ps.board, i);
    return `<button class="ps-cell ${open ? 'is-open' : ''}" type="button" data-page-cell="${i}" aria-label="第 ${r} 行第 ${c} 列空位${open ? '，可落页' : ''}"></button>`;
  }).join('')}</div></div>`;
}

function handHTML(ps, sel, rot) {
  if (!ps.hand.length) return '<div class="ps-hand-empty">手里的页片都落下了。等下一潮，潮水会再送来两页。</div>';
  return `<div class="ps-hand" role="group" aria-label="手中的页片">${ps.hand.map((t, i) => `<button class="ps-hand-tile ${i === sel ? 'is-selected' : ''}" type="button" data-page-hand="${i}" data-rot="${i === sel ? rot * 90 : 0}" aria-pressed="${i === sel}" aria-label="手牌 ${i + 1}：${t.theme}页，四边 ${t.edges.join('、')}${i === sel ? '，已选中' : ''}">${pageTileSvg(t, { preRotate: i === sel ? rot : 0 })}</button>`).join('')}</div>`;
}

function logHTML(ps) {
  const items = (Array.isArray(ps.log) ? ps.log : []).slice(0, 6);
  return `<div class="ps-log">${items.map((l) => `<div class="ps-log-item kind-${esc(l.kind || 'info')}"><span class="ps-log-dot"></span><span>${esc(l.text)}</span></div>`).join('')}</div>`;
}

function rulesHTML() {
  return `<details class="ps-rules"><summary>${icon('info', 13)} 怎么玩 · 规则速查</summary>
    <p><b>目标：</b>把 24 张散页补进 5×5 的《万卷图志》卷面。中心是预置的卷心页；每季十二潮，一潮两点墨。</p>
    <p><b>落页：</b>点一张手牌 → 按 <kbd>R</kbd> 或「旋转」→ 点一个亮起的相邻空格。边对边纹样相同 =「接页」+1；新页所有已填邻居的边都接上且 ≥2 个邻居 =「合页」+2。</p>
    <p><b>互文：</b>新页页心与邻居页心成套 = +2，并点亮互文录（同名只记一次，重复仍得分）。十套见右栏。</p>
    <p><b>留白：</b>不落页的墨会留在卷面上，每点墨 = 1 留白 + 2 余韵；留白 ≥4 且互文录 ≥5，可成「留白见月」。也可以直接按「留白 · 本潮不落页」。</p>
    <p><b>结卷：</b>十二潮走完（或 24 格补满）结卷，按卷面给卷评，并记进馆运簿与《万卷图志》。只有图志与卷评的回响，没有新货币，也不改馆运。</p>
  </details>`;
}

function finishHTML(ps) {
  const g = ps.grade || { name: '一页初生', line: '第一页长出来了；下一程，让它多几个邻居。' };
  const names = ps.recipeNames || [];
  return `<div class="ps-finish">
    <div class="ps-finish-top"><span class="ps-finish-seal" aria-hidden="true">卷</span><div><div class="ps-kicker">A SEASON CLOSED · 结卷</div><h3>这一卷，补成了。</h3></div></div>
    <div class="ps-finish-grade">「${esc(g.name)}」</div>
    <p class="ps-finish-line">${esc(g.line)}</p>
    <div class="ps-finish-stats"><span>卷面分 <b>${ps.score}</b></span><span>落页 <b>${ps.placed}/24</b></span><span>接页 <b>${ps.edgeHits}</b></span><span>合页 <b>${ps.joint}</b></span><span>互文录 <b>${names.length}/10</b></span><span>留白 <b>${ps.blanks}</b></span></div>
    <div class="ps-finish-tags">${names.length ? names.map((n) => `<span title="${esc(PAGE_RECIPE_BY_NAME[n]?.note || '')}">${esc(n)}</span>`).join('') : '<small>还没拼出互文。</small>'}</div>
    <p class="ps-finish-note">${icon('leaf', 13)} 这一卷已经收进馆运簿的「卷面」。下一季，潮水会再铺开一张新的空白页。</p>
  </div>`;
}

/** 图志「补页」页签正文。 */
export function pageScrollHTML(state, meta = {}, ui = {}) {
  const ps = state?.pageScroll || null;
  const archive = archiveHTML(meta, state?.startedAt);
  if (!ps) {
    return `<div class="ps-wrap ps-empty">
      <div class="ps-head"><div><div class="ps-kicker">补页 · THE PAGE SCROLL</div><h2>一张空白的《万卷图志》</h2><p>开季之后，潮水会送来一袋页片：一季十二潮，每潮两点墨，补一张 5×5 的卷面。</p></div></div>
      <div class="ps-empty-card"><span class="ps-empty-seal" aria-hidden="true">卷</span><p>${state ? '这一季的卷面还没铺开——可能是从旧档续守的长潮。下一季开季时，它会在图志里等你。' : '你还没有开季。先去听潮埠，把这一季的灯点起来；补页会随着新季一起铺开。'}</p>${icon('leaf', 15)}</div>
      ${rulesHTML()}
      ${archive}
    </div>`;
  }
  const sel = Number.isInteger(ui.sel) && ui.sel >= 0 && ui.sel < ps.hand.length ? ui.sel : null;
  const rot = sel === null ? 0 : ((Math.floor(Number(ui.rot) || 0) % 4) + 4) % 4;
  if (ps.finished) {
    return `<div class="ps-wrap ps-done">
      <div class="ps-head"><div><div class="ps-kicker">补页 · THE PAGE SCROLL</div><h2>补页成图 <small>一季十二潮 · 两点墨 · 二十五格一卷图</small></h2><p>卷面已收。${esc(ps.grade?.line || '')}</p></div></div>
      ${statsHTML(ps)}
      <div class="ps-grid"><div class="ps-board-col">${boardHTML(ps)}<p class="ps-foot-hint">${icon('leaf', 13)} 这卷已入册；下一季，新纸会再铺开。</p></div><div class="ps-side">${finishHTML(ps)}${rulesHTML()}</div></div>
      ${archive}
    </div>`;
  }
  const hint = sel === null ? '选一张手牌，再从卷面上找个邻居给它。' : `已选「${ps.hand[sel].theme}」页 · 旋转 ${rot * 90}° · 点亮的空格可以落页。`;
  return `<div class="ps-wrap">
    <div class="ps-head"><div><div class="ps-kicker">补页 · THE PAGE SCROLL</div><h2>补页成图 <small>一季十二潮 · 两点墨 · 二十五格一卷图</small></h2><p>把潮水送来的散页补回《万卷图志》的空白页。边对边是接页，心对心是互文；空着的地方，也是这张图的一部分。</p></div><div class="ps-ink-badge" aria-label="本潮剩余墨 ${ps.ink} 点"><small>本潮墨</small><span>${[0, 1].map((i) => `<i class="${i < ps.ink ? 'on' : ''}"></i>`).join('')}</span></div></div>
    ${statsHTML(ps)}
    <div class="ps-grid">
      <div class="ps-board-col">
        ${boardHTML(ps)}
        <p class="ps-foot-hint" id="ps-hint" aria-live="polite">${hint}</p>
      </div>
      <div class="ps-side">
        <section class="ps-panel ps-hand-panel" aria-label="手中的页片">
          <div class="ps-panel-head"><div><div class="ps-kicker">YOUR PAGES</div><h3>手中的页片</h3></div><small>点选 · <kbd>R</kbd> 旋转</small></div>
          ${handHTML(ps, sel, rot)}
          <div class="ps-actions">
            ${ui.scene
              ? `<button class="ps-entity-btn ps-entity-rotate" type="button" data-entity="page-rotate" data-page-action="rotate" ${sel === null ? 'disabled' : ''}><i>转</i><span>把页片转个面</span></button><button class="ps-entity-btn ps-entity-blank" type="button" data-entity="page-leave-blank" data-page-action="leave-blank" ${ps.ink <= 0 ? 'disabled' : ''}><i>白</i><span>放进留白匣</span></button>`
              : `<button class="btn btn-primary btn-small" type="button" data-page-action="rotate" ${sel === null ? 'disabled' : ''}>旋转 ↻</button><button class="btn btn-glass btn-small" type="button" data-page-action="leave-blank" ${ps.ink <= 0 ? 'disabled' : ''}>留白 · 本潮不落页</button>`}
          </div>
        </section>
        <section class="ps-panel" aria-label="互文录">
          <div class="ps-panel-head"><div><div class="ps-kicker">ECHOES</div><h3>互文录</h3></div><small>已点亮 ${(ps.recipeNames || []).length} / 10 · 共 ${ps.recipeHits} 次</small></div>
          <div class="ps-recipes">${recipesHTML(ps.recipeNames)}</div>
        </section>
        <section class="ps-panel" aria-label="补页手记">
          <div class="ps-panel-head"><div><div class="ps-kicker">TIDE NOTES</div><h3>这一潮</h3></div><small>第 ${ps.tide} 潮</small></div>
          ${logHTML(ps)}
        </section>
        ${rulesHTML()}
      </div>
    </div>
    ${archive}
  </div>`;
}

/** 望潮夜结尾的卷面卡（只在该季有已结卷的卷面时显示）。 */
export function pageScrollEndingHTML(state) {
  const ps = state?.pageScroll;
  if (!ps?.finished) return '';
  const g = ps.grade || { name: '一页初生', line: '' };
  const names = ps.recipeNames || [];
  return `<section class="ending-page-scroll" aria-label="这一季的补页卷面">
    <div class="ec-heading"><span class="ec-kicker">补页 · A PAGE MENDED</span><h2>这一季，你在《万卷图志》补了一页</h2><p>不是账，不是分。只是一张由你亲手接起来的图。</p></div>
    <div class="eps-body">
      <div class="eps-mini">${pageMiniBoardHTML(ps.board, { label: `这一季的补页卷面：${g.name}` })}</div>
      <div class="eps-copy">
        <div class="eps-grade">「${esc(g.name)}」</div>
        <p class="eps-line">${esc(g.line || '')}</p>
        <div class="eps-stats"><span>卷面分 <b>${ps.score}</b></span><span>落页 <b>${ps.placed}/24</b></span><span>接页 <b>${ps.edgeHits}</b></span><span>互文录 <b>${names.length}/10</b></span><span>留白 <b>${ps.blanks}</b></span></div>
        <div class="eps-tags">${names.length ? names.map((n) => `<span>${esc(n)}</span>`).join('') : '<small>这一卷没有互文，但每一页都在。</small>'}</div>
      </div>
    </div>
  </section>`;
}

/** 馆运簿里的「往季卷面」区。 */
export function pageScrollGalleryHTML(meta) {
  const list = (Array.isArray(meta?.pageScrolls) ? meta.pageScrolls : []).slice().reverse();
  if (!list.length) return '';
  return `<section class="gallery-page-scrolls" aria-label="往季卷面">
    <div class="gcx-head"><h3>${icon('scroll', 17)} 往季卷面</h3><span>${list.length} 卷补过的《万卷图志》· 收在馆运簿里</span></div>
    <p class="gcx-lede">有些季，你除了算账，还补完了一页图。它们不评分、不加馆运，只在灯下留着。</p>
    <div class="gallery-page-list">${list.slice(0, 8).map((e) => `<details class="gallery-page-item">
      <summary><span class="gpi-grade">「${esc(e.grade)}」</span><span class="gpi-meta">卷面分 ${Number(e.score) || 0} · 落页 ${Number(e.placed) || 0}/24 · 互文录 ${(e.recipeNames || []).length}/10 · 留白 ${Number(e.blanks) || 0}</span>${icon('chevronDown', 15)}</summary>
      <div class="gpi-body">${e.board ? pageMiniBoardHTML(e.board, { label: `往季卷面：${e.grade}` }) : ''}<div><p>${esc(e.gradeLine || '')}</p><div class="gpi-tags">${(e.recipeNames || []).length ? e.recipeNames.map((n) => `<span>${esc(n)}</span>`).join('') : '<small>还没拼出互文。</small>'}</div></div></div>
    </details>`).join('')}</div>
  </section>`;
}
