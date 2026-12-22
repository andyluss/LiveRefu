// 潮间带 · 听风滩（v1.1）：低潮时开放的纸面潮滩观察场 + 图志「滩上」页签 + 浮根圃下滩入口。
// 不新增货币、不采集、不设完成度；只观察、等、让路、轻轻帮一下。

import { icon } from './icons.js';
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

/** 手绘风潮滩 SVG（只用当前页面色板；无外部素材）。 */
function shoreArt() {
  return `<svg class="shore-art" viewBox="0 0 1000 620" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs>
      <linearGradient id="sh-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff5d1"/><stop offset=".5" stop-color="#d2f5e6"/><stop offset="1" stop-color="#9fe9e7"/></linearGradient>
      <radialGradient id="sh-sun" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#fffce8" stop-opacity=".98"/><stop offset=".45" stop-color="#ffeeb1" stop-opacity=".7"/><stop offset="1" stop-color="#fff0b5" stop-opacity="0"/></radialGradient>
      <linearGradient id="sh-sea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7adfd9"/><stop offset=".5" stop-color="#35becb"/><stop offset="1" stop-color="#1b99af"/></linearGradient>
      <linearGradient id="sh-sand" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f2e8c2"/><stop offset=".55" stop-color="#e3d3a8"/><stop offset="1" stop-color="#cbb987"/></linearGradient>
      <linearGradient id="sh-wet" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b8e6d2" stop-opacity=".65"/><stop offset="1" stop-color="#d6e4b8" stop-opacity=".1"/></linearGradient>
      <radialGradient id="sh-pool" cx=".42" cy=".35" r=".7"><stop offset="0" stop-color="#d1fff4" stop-opacity=".92"/><stop offset=".5" stop-color="#6bdfe0" stop-opacity=".8"/><stop offset="1" stop-color="#2ba9b6" stop-opacity=".72"/></radialGradient>
      <linearGradient id="sh-rock" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#b8c9bb"/><stop offset=".55" stop-color="#8ba9a0"/><stop offset="1" stop-color="#5b7f7b"/></linearGradient>
      <linearGradient id="sh-leaf" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#9ddda0"/><stop offset="1" stop-color="#3b9e77"/></linearGradient>
      <filter id="sh-soft"><feGaussianBlur stdDeviation="16"/></filter>
    </defs>
    <rect width="1000" height="620" fill="url(#sh-sky)"/>
    <circle cx="815" cy="96" r="172" fill="url(#sh-sun)"/>
    <circle cx="818" cy="96" r="38" fill="#fffbe9" opacity=".92"/>
    <g opacity=".5" fill="#ffffff">
      <ellipse cx="180" cy="108" rx="110" ry="22" filter="url(#sh-soft)"/><ellipse cx="640" cy="70" rx="90" ry="16" filter="url(#sh-soft)"/>
      <ellipse cx="440" cy="140" rx="70" ry="12" filter="url(#sh-soft)"/>
    </g>
    <!-- 远处：青潮海与一条很淡的岛影 -->
    <path d="M0 196 C180 168 300 214 480 205 S 800 170 1000 198 L1000 420 L0 420Z" fill="url(#sh-sea)"/>
    <path d="M0 197 C 120 184 180 185 250 192 C 210 176 140 174 0 184Z" fill="#4ca99c" opacity=".3"/>
    <g fill="none" stroke="#f4fff9" stroke-linecap="round" opacity=".34">
      <path d="M40 250c26-12 48-12 74 0s48 12 74 0M610 242c30-14 56-14 86 0s56 14 86 0M280 280c22-10 40-10 62 0s40 10 62 0M780 286c24-11 44-11 68 0s44 11 68 0" stroke-width="3"/>
      <path d="M0 324c34-13 60-13 94 0s60 13 94 0M560 334c36-14 64-14 100 0s64 14 100 0M850 330c20-8 38-8 58 0" stroke-width="2.4"/>
    </g>
    <!-- 湿沙与干沙 -->
    <path d="M0 356 C 120 330 200 362 330 388 C 470 416 600 398 760 420 C 864 434 946 432 1000 420 L1000 620 L0 620Z" fill="url(#sh-wet)"/>
    <path d="M0 398 C 150 366 260 400 400 426 C 550 454 660 426 820 448 C 900 458 956 454 1000 446 L1000 620 L0 620Z" fill="url(#sh-sand)"/>
    <path d="M0 436 C 150 406 260 440 400 466 C 550 494 660 466 820 488 C 900 498 956 494 1000 486 L1000 620 L0 620Z" fill="#dccb9f" opacity=".6"/>
    <!-- 细沙与贝壳斑点 -->
    <g fill="#fff8e2" opacity=".55">
      <circle cx="120" cy="500" r="3"/><circle cx="208" cy="548" r="2.3"/><circle cx="332" cy="522" r="2.8"/><circle cx="456" cy="568" r="2.4"/><circle cx="622" cy="532" r="3"/><circle cx="704" cy="582" r="2.2"/><circle cx="884" cy="552" r="2.8"/><circle cx="942" cy="510" r="2"/>
    </g>
    <g fill="#b7a57c" opacity=".4"><circle cx="160" cy="576" r="2"/><circle cx="520" cy="606" r="2.6"/><circle cx="770" cy="600" r="2.2"/><circle cx="900" cy="592" r="2.8"/></g>
    <!-- 礁石（白扣所在） -->
    <g>
      <ellipse cx="598" cy="392" rx="105" ry="25" fill="#155d61" opacity=".18" filter="url(#sh-soft)"/>
      <path d="M512 386 C 516 330 544 286 590 272 C 636 258 674 288 692 330 C 704 356 712 382 706 398 C 660 412 570 410 512 386Z" fill="url(#sh-rock)"/>
      <path d="M540 334 C 560 296 610 284 640 302 C 626 292 588 290 560 310Z" fill="#e6f4dd" opacity=".45"/>
      <g fill="#f5f1dd" stroke="#96aca5" stroke-width="1.2"><circle cx="588" cy="332" r="7"/><circle cx="606" cy="345" r="5.4"/><circle cx="578" cy="350" r="4.6"/><circle cx="598" cy="320" r="4.2"/><circle cx="618" cy="333" r="3.8"/></g>
    </g>
    <!-- 潮池 1：红碗 -->
    <g>
      <ellipse cx="425" cy="470" rx="128" ry="52" fill="#1b7f8e" opacity=".28" filter="url(#sh-soft)"/>
      <ellipse cx="425" cy="462" rx="118" ry="44" fill="url(#sh-pool)"/>
      <ellipse cx="425" cy="460" rx="96" ry="32" fill="#c7fff6" opacity=".25"/>
      <g class="shore-art-anemone" opacity=".8"><ellipse cx="398" cy="464" rx="20" ry="16" fill="#ef9299"/><ellipse cx="398" cy="462" rx="12" ry="9" fill="#ffc6bd"/><path d="M378 464c-7-6-12-10-16-10M386 454c-4-8-5-13-4-17M408 450c2-7 5-11 9-14M418 461c8-4 13-5 18-4M410 472c4 6 5 10 5 15M386 475c-6 5-10 8-15 9" stroke="#ffd7c9" stroke-width="2.4" fill="none" stroke-linecap="round"/></g>
      <g fill="#ffffff" opacity=".5"><circle cx="486" cy="444" r="2.2"/><circle cx="370" cy="442" r="1.8"/><circle cx="455" cy="482" r="1.6"/></g>
    </g>
    <!-- 潮池 2：小页 -->
    <g class="shore-art-ray">
      <ellipse cx="812" cy="452" rx="110" ry="42" fill="#126d7c" opacity=".25" filter="url(#sh-soft)"/>
      <ellipse cx="812" cy="446" rx="100" ry="36" fill="url(#sh-pool)"/>
      <ellipse cx="800" cy="446" rx="54" ry="16" fill="#d4fff8" opacity=".5" transform="rotate(-8 800 446)"/>
      <path d="M774 446 C 790 432 832 430 854 442 C 836 450 800 454 774 446Z" fill="#e9fff7" opacity=".82"/>
      <path d="M810 448 C 824 438 846 438 858 444 C 842 452 824 454 810 448Z" fill="#8be2dc" opacity=".8"/>
      <circle cx="836" cy="442" r="2" fill="#266d77"/><path d="M762 448c-8 2-13 4-18 8" stroke="#d8fff8" stroke-width="2" fill="none" stroke-linecap="round" opacity=".8"/>
    </g>
    <!-- 左前景礁石 / 海玻璃 -->
    <g>
      <path d="M0 472 C 46 448 118 462 162 492 C 206 522 228 560 220 620 L0 620Z" fill="#7c9f94"/>
      <path d="M0 498 C 54 478 108 494 144 526 C 170 550 184 586 182 620 L0 620Z" fill="#5d837c"/>
      <g class="shore-art-glass"><ellipse cx="118" cy="506" rx="55" ry="20" fill="#9ed6c6" opacity=".9"/>
      <ellipse cx="108" cy="500" rx="18" ry="9" fill="#e9fff4" opacity=".7"/></g>
      <path d="M38 520c12-22 26-34 42-44M58 528c6-28 18-44 34-58M84 532c4-22 12-36 24-48" stroke="#2d7a62" stroke-width="3.4" fill="none" stroke-linecap="round"/>
      <g fill="#6fc98c"><ellipse cx="56" cy="474" rx="7" ry="17" transform="rotate(-28 56 474)"/><ellipse cx="80" cy="468" rx="6" ry="15" transform="rotate(-18 80 468)"/><ellipse cx="102" cy="480" rx="5" ry="13" transform="rotate(-8 102 480)"/></g>
    </g>
    <!-- 右侧海草和石头 -->
    <g opacity=".9">
      <path d="M906 512c8-38 18-64 34-86M928 526c2-34 10-58 24-82M952 532c8-30 20-48 36-62" stroke="#2f8b70" stroke-width="4" fill="none" stroke-linecap="round"/>
      <g fill="url(#sh-leaf)"><ellipse cx="940" cy="440" rx="8" ry="21" transform="rotate(20 940 440)"/><ellipse cx="962" cy="452" rx="7" ry="18" transform="rotate(30 962 452)"/><ellipse cx="916" cy="456" rx="7" ry="18" transform="rotate(7 916 456)"/></g>
      <path d="M872 548 C 902 522 962 522 1000 548 L1000 620 L862 620Z" fill="#6f9185"/>
    </g>
    <!-- 白鹭 / 水线 / 柔光 -->
    <g opacity=".8" fill="none" stroke="#f6fff9" stroke-linecap="round"><path d="M240 360c36-8 68-8 102 0M500 384c28-7 52-7 80 0M870 392c24-6 50-6 76 0" stroke-width="2.4"/></g>
    <ellipse cx="492" cy="604" rx="140" ry="14" fill="#f6edcd" opacity=".22" filter="url(#sh-soft)"/>
    <g fill="#ffffff"><circle cx="330" cy="296" r="2.2" opacity=".55"/><circle cx="700" cy="212" r="1.8" opacity=".5"/><circle cx="482" cy="330" r="1.6" opacity=".5"/></g>
  </svg>`;
}

/** 主潮滩全屏视图。ui = { activeId }。 */
export function shoreScreenHTML(state, meta, ui = {}) {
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
  const artClass = [!items.some((i) => i.id === 'anemone') && 'hide-anemone', !items.some((i) => i.id === 'ray') && 'hide-ray', !items.some((i) => i.id === 'seaglass') && 'hide-glass'].filter(Boolean).join(' ');

  const spotHTML = items.map((it) => {
    const st = Number(log.observed[it.id]) || 0;
    const cared = !!log.cared[it.id];
    return `<button class="shore-spot ${it.id === activeId ? 'is-active' : ''} ${st > 0 ? 'is-seen' : ''}" type="button" data-action="shore-item" data-shore="${it.id}" data-key="shore-spot-${it.id}" style="left:${it.x}%;top:${it.y}%;--sc:${it.color}" aria-label="${esc(it.name)}，${esc(it.species)}${st > 0 ? '（已见过）' : ''}">
      <span class="shore-spot-halo" aria-hidden="true"></span>
      <span class="shore-spot-glyph" aria-hidden="true">${esc(it.glyph)}</span>
      <span class="shore-spot-name">${esc(it.name)}</span>
      ${cared ? `<span class="shore-spot-care" title="轻轻帮过一下" aria-hidden="true">${icon('leaf', 11)}</span>` : st >= maxObserveStage(it) ? `<span class="shore-spot-done" title="已记下手记" aria-hidden="true">${icon('check', 11)}</span>` : ''}
    </button>`;
  }).join('');

  const listHTML = items.map((it) => {
    const st = Number(log.observed[it.id]) || 0;
    return `<button class="shore-now-chip ${it.id === activeId ? 'is-on' : ''}" type="button" data-action="shore-item" data-shore="${it.id}" data-key="shore-now-${it.id}" aria-pressed="${it.id === activeId}"><span style="--sc:${it.color}" class="shore-now-dot">${esc(it.glyph)}</span>${esc(it.name)}${st > 0 ? ` <small>${st >= maxObserveStage(it) ? '已记' : '见过'}</small>` : ''}</button>`;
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
        <span class="shore-card-glyph" aria-hidden="true">${esc(active.glyph)}</span>
        <div class="shore-card-title"><div class="shore-kicker">${active.kind === 'neighbor' ? '滩上的邻居' : '潮水送来的'} · ${esc(active.species)}</div><h2>${esc(active.name)}</h2><p class="shore-when">${esc(shorePartLabel(active, state.phase))}</p></div>
      </div>
      <p class="shore-tagline">${esc(active.tagline)}</p>
      ${seenNotes.map((nt, i) => `<div class="shore-note ${i === 1 ? 'is-deep' : ''}"><div class="shore-note-kicker">手记 · ${String(st === 2 && i === 1 ? 2 : (i + 1))} <small>${esc(nt.title)}</small></div><p>${esc(nt.body)}</p></div>`).join('')}
      ${st === 0 ? `<p class="shore-invite">${active.kind === 'neighbor' ? '它就在那里。你可以看一会儿——不用做任何事，也不用把它带走。' : '潮水把它留在石缝边。看一会儿，再决定要不要记下来。'}</p>` : ''}
      ${cared && active.care ? `<p class="shore-care"><span>${icon('leaf', 14)} 你轻轻做过一件事</span>${esc(active.care.after)}</p>` : ''}
      <div class="shore-actions">
        ${nextStage ? `<button class="btn btn-primary btn-small" type="button" data-action="shore-observe" data-shore="${active.id}" data-key="shore-look-${active.id}">${st === 0 ? '看一会儿' : '再看一会儿'} ${icon('eye', 14)}</button>` : `<span class="shore-done">${icon('check', 14)} 已经看够了</span>`}
        ${active.care && st >= 1 && !cared ? `<button class="btn btn-glass btn-small" type="button" data-action="shore-care" data-shore="${active.id}" data-key="shore-care-${active.id}">${esc(active.care.label)}</button>` : ''}
      </div>
      ${st === 0 ? `<p class="shore-tip">看一会儿，会记下一笔手记${active.kind === 'neighbor' ? '，第一眼还会得一点烛思' : ''}。不催你，也不给你打分。</p>` : ''}
      ${st > 0 ? `<p class="shore-tip">手记在《万卷图志》的「滩上」里会一直留着；这一潮看不完的，下一潮再来。</p>` : ''}
    </article>`;
  } else {
    cardHTML = `<div class="shore-empty"><p>潮水退到第三级石阶，但此刻滩上还没有谁露面。等下一个低潮再来看看。</p></div>`;
  }

  return `<div class="shore-inner">
    <header class="shore-top">
      <button class="btn btn-glass btn-small shore-back" type="button" data-action="shore-back" data-key="shore-back">${icon('arrowLeft', 15)} 回浮根圃</button>
      <div class="shore-heading"><div class="shore-eyebrow">THE INTERTIDAL · 潮间带</div><h2 id="shore-title" tabindex="-1">听风滩 <small>潮退时，来坐一会儿</small></h2></div>
      <div class="shore-tide"><span class="shore-tide-dot" aria-hidden="true"></span><div><b>${esc(info.partName)} · 低潮</b><small>潮水还有 <span id="shore-remain">${mm}:${ss}</span> 回来</small></div></div>
    </header>
    <div class="shore-layout">
      <section class="shore-scene ${artClass}" aria-label="听风滩：退潮后的沙、礁石、潮池与邻居们">
        ${shoreArt()}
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
      <div class="shore-codex-head"><span class="shore-codex-glyph" aria-hidden="true">${esc(it.glyph)}</span><div><div class="sci-kicker">${it.kind === 'neighbor' ? '滩上的邻居' : '潮水送来的'} · ${esc(it.species)}</div><h3>${esc(it.name)}</h3><small>${esc(it.whenLabel || '')}</small></div>${locked ? `<span class="sci-lock">${icon('eye', 13)} 尚未见过</span>` : `<span class="sci-seen">${icon('check', 12)} 已入手记</span>`}</div>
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
