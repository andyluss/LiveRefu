// 纯字符串模板：班前简报 / 回执 / 终幕 / 厂志 / 须知 / 确认弹层 / 班务台。
// 不在模板里绑事件；main.js 用 [data-action] 事件委托接线。
import {
  ITEMS, ITEM_ORDER, MACHINES, MACHINE_ORDER, MACHINE_GROUPS, WORLD,
} from '../sim/constants.js';
import {
  STAT_KEYS, STAT_META, STAT_TONE, getShift, getShiftModifiers, effectChips,
  stateBulletins,
} from '../sim/economy.js';
import {
  cellAt, installedPower, previewEfficiency, factorySummary,
} from '../sim/factory.js';
import { SHIFTS } from '../content/shifts.js';
import { CODEX, CODEX_TOTAL } from '../content/codex.js';
import { ENDINGS, END_META, ENDING_ORDER } from '../content/endings.js';
import { ico, itemIcon, machineIcon, atomSeal } from './icons.js';

// ── 小工具 ────────────────────────────────────────────────────────────────
export function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
const n = (v) => Number(v) || 0;
function signed(v, digits = 0) {
  if (!v) return '±0';
  const a = digits ? Math.abs(v).toFixed(digits) : Math.abs(Math.round(v));
  return `${v > 0 ? '+' : '−'}${a}`;
}
function deltaClass(v) { return v > 0 ? 'is-up' : v < 0 ? 'is-down' : 'is-flat'; }
function fmtClock(sec) {
  sec = Math.max(0, Math.ceil(sec));
  return `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
}
function paras(text) {
  if (Array.isArray(text)) return text.map((p) => `<p>${esc(p)}</p>`).join('');
  return String(text || '').split(/\n\s*\n/).filter(Boolean).map((p) => `<p>${esc(p.trim())}</p>`).join('');
}
function soundOnClass(on) { return on ? '' : 'is-muted'; }
function soundBtn(ui = {}) {
  const on = ui.soundOn !== false;
  return `<button class="nav-btn btn-sound" data-action="toggle-sound" aria-pressed="${on}" title="声景开关"><span class="sound-ico">${ico(on ? 'soundOn' : 'soundOff', 17)}</span><span data-sound-label>声景 ${on ? '开' : '关'}</span></button>`;
}
function brandMark(size = 34) {
  return `<span class="brand-seal" aria-hidden="true"><span class="brand-seal-glyph">锭</span>${atomSeal(size, 'brand-orbit')}</span>`;
}
export function topbar({ crumb = '', ui = {}, compact = false } = {}) {
  return `<header class="app-top${compact ? ' is-compact' : ''}">
    <button class="app-brand" data-action="go-title" aria-label="回到标题页" title="回到标题（进度自动保存）">
      ${brandMark(34)}
      <span class="app-brand-text"><strong>锭月 <i>·</i> 长班</strong><small>INGOT MOON / PIER 07</small></span>
    </button>
    <div class="app-crumb">${esc(crumb)}</div>
    <nav class="app-nav" aria-label="页面导航">
      <button class="nav-btn" data-action="open-codex">${ico('book', 17)} <span>厂志</span></button>
      <button class="nav-btn" data-action="open-how">${ico('help', 17)} <span>须知</span></button>
      ${soundBtn(ui)}
    </nav>
  </header>`;
}

function toneDot(tone) { return `<i class="tone-dot tone-${tone}" aria-hidden="true"></i>`; }

function statMeterHtml(state) {
  return `<div class="stat-meters" aria-label="时局读数">${STAT_KEYS.map((k) => {
    const meta = STAT_META[k]; const v = Math.round(state[k]);
    return `<div class="stat-meter tone-${STAT_TONE[k]}" title="${esc(meta.desc)}" aria-label="${esc(meta.name)}：${v}。${esc(meta.desc)}">
      <div class="stat-meter-top"><span>${esc(meta.name)}</span><b>${v}</b></div>
      <span class="stat-meter-bar"><i style="width:${Math.max(3, v)}%"></i></span>
    </div>`;
  }).join('')}</div>`;
}

function statMetersForFactory(state) {
  return `<div class="ops-stats" aria-label="时局读数">${STAT_KEYS.map((k) => {
    const meta = STAT_META[k]; const v = Math.round(state[k]);
    return `<div class="ops-stat tone-${STAT_TONE[k]}" title="${esc(meta.desc)}">
      <span class="ops-stat-name">${esc(meta.name)}</span><b>${v}</b>
      <span class="ops-stat-bar"><i style="width:${Math.max(3, v)}%"></i></span>
    </div>`;
  }).join('')}</div>`;
}

function orderRowHtml(line, got, spot) {
  const item = ITEMS[line.item];
  const g = got || 0;
  const pct = Math.min(100, Math.round(g / line.qty * 100));
  const done = g >= line.qty;
  const extra = Math.max(0, g - line.qty);
  return `<div class="order-line ${done ? 'is-done' : ''}" data-order-item="${line.item}">
    <span class="item-badge" style="--item:${item.color}">${itemIcon(line.item, 22)}</span>
    <span class="order-line-main"><span class="order-line-name">${esc(item.name)} <small>${esc(item.en)}</small></span>
      <span class="order-line-bar"><i data-order-fill style="width:${pct}%"></i></span>
    </span>
    <span class="order-line-num"><b data-order-now>${Math.min(g, line.qty)}</b><span data-order-need> / ${line.qty}</span><em data-order-extra${extra > 0 ? '' : ' hidden'}>${extra > 0 ? `+${extra} 余货` : ''}</em></span>
  </div>`;
}

// ── 班前简报 ──────────────────────────────────────────────────────────────
export function briefView(state, ui = {}) {
  const shift = getShift(state);
  const mods = getShiftModifiers(state);
  const selected = shift.choices.find((c) => c.id === state.choiceId) || null;
  const bulletins = stateBulletins(state).slice(0, 3);
  const tickers = [...bulletins.map((b) => ({ ...b, live: true })), ...shift.tickers].slice(0, 5);
  const got = state.factory?.delivered || {};
  const ctaClass = selected ? 'btn btn-primary btn-brief' : 'btn btn-primary btn-brief is-locked';
  const upgradeBlocked = !mods.canUpgrade || state.cash < mods.upgradeCost;

  return `${topbar({ crumb: `第 ${shift.no} / 10 班 · ${shift.name} · 班前简报`, ui })}<div class="brief-shell">
    <div class="brief-intro-row">
      <div>
        <p class="eyebrow"><span class="eyebrow-rule"></span>${esc(WORLD.year)} · ${esc(WORLD.month)} ${esc(shift.date)} · ${esc(shift.weekday)}</p>
        <h1 class="screen-title">第 ${shift.no} 班 <span class="title-dot">/</span> ${esc(shift.name)}</h1>
      </div>
      <div class="brief-steps" aria-label="一班的步骤">
        <span class="step is-current"><b>01</b>班前简报</span><i></i>
        <span class="step"><b>02</b>车间</span><i></i>
        <span class="step"><b>03</b>回执</span>
      </div>
    </div>
    <div class="brief-grid">
      <article class="newspaper" aria-label="锭月班报">
        <div class="paper-topline"><span>熔青星系 · 第七码头</span><span>班历七十三年 · 霜月</span><span>第 ${shift.no} 版</span></div>
        <div class="masthead">
          <span class="masthead-flank">晚报 · 第七码头</span>
          <h2 class="masthead-title">锭月班报</h2>
          <span class="masthead-flank is-en">THE INGOT SHIFT</span>
        </div>
        <div class="paper-rule"><i></i><span>霜月 ${esc(shift.date.replace('霜月 ', ''))} · ${esc(shift.weekday)} · 第 ${shift.no} 班</span><i></i></div>
        <p class="story-kicker">${esc(shift.en)} <span>/</span> 班前号</p>
        <h2 class="story-headline">${esc(shift.headline)}</h2>
        <p class="story-deck">${esc(shift.deck)}</p>
        <div class="story-body">${paras(shift.lead)}</div>
        <div class="paper-tickers">
          <div class="ticker-head"><span>码头电讯</span><i></i><small>WIRE / 73</small></div>
          ${tickers.map((t) => `<div class="ticker-item ${t.live ? 'is-live' : ''}"><span class="ticker-tag tone-${t.tone || 'teal'}">${esc(t.tag)}</span><p>${esc(t.text)}</p></div>`).join('')}
        </div>
        <div class="paper-cutline"><span>“炉子不怕旧，就怕账不清。”</span><small>—— 余灯留在三号车间黑板上的话</small></div>
        <div class="paper-seal" aria-hidden="true"><span>锭月</span><span>第七码头</span><b>${String(shift.no).padStart(2, '0')}</b></div>
      </article>

      <aside class="brief-side" aria-label="本班工单与班前抉择">
        <section class="side-stats">
          <div class="side-stats-head"><span class="eyebrow">时局 / CONDITIONS</span><span class="cash-chip">${ico('coin', 15)} 焦钞 <b>${state.cash}</b></span></div>
          ${statMeterHtml(state)}
        </section>

        <section class="order-ticket" aria-label="本班工单">
          <div class="ticket-top"><span>班前工单 / SHIFT ORDER</span><b>NO. ${esc(shift.id.toUpperCase())}</b></div>
          <div class="ticket-head">
            <div><p class="ticket-client">${esc(shift.client)}</p><h2>${esc(shift.orderTitle)}</h2></div>
            <span class="ticket-stamp">待交</span>
          </div>
          <div class="ticket-lines">${shift.order.map((l) => orderRowHtml(l, got[l.item], mods.spotPrices[l.item])).join('')}</div>
          <p class="ticket-note">${esc(shift.orderNote)}</p>
          <div class="ticket-rule"></div>
          <div class="ticket-meta">
            <div><span>本班酬金</span><strong>${mods.rewardEffective} 焦</strong><small>基础 ${shift.reward} × 景气 ${mods.payFactor.toFixed(2)}${mods.payMul !== 1 ? ` × 抉择 ${mods.payMul.toFixed(2)}` : ''}</small></div>
            <div><span>固定班务费</span><strong>${mods.overhead} 焦</strong><small>基础 ${mods.overheadBase} × 信约 ${mods.creditFactor.toFixed(2)}${mods.wartime ? ' · 含战时 +8' : ''}</small></div>
            <div><span>班钟时限</span><strong>${fmtClock(shift.duration)}</strong><small>开工后才起钟</small></div>
          </div>
        </section>

        <section class="brief-choices" aria-label="班前抉择">
          <div class="choices-head"><span class="eyebrow">班前抉择 / BEFORE THE BELL</span><span class="choices-req">必选其一</span></div>
          <h2 class="choices-q">${esc(shift.choicePrompt)}</h2>
          <p class="choices-hint">${esc(shift.choiceHint)}</p>
          <div class="choice-list" role="radiogroup" aria-label="${esc(shift.choicePrompt)}">
            ${shift.choices.map((ch, i) => {
              const on = state.choiceId === ch.id;
              return `<button class="choice-option${on ? ' is-selected' : ''}" role="radio" aria-checked="${on}" data-action="select-choice" data-choice-id="${esc(ch.id)}">
                <span class="choice-key">${'ABC'[i]}</span>
                <span class="choice-copy"><strong>${esc(ch.label)}</strong><span>${esc(ch.desc)}</span><span class="chips">${effectChips(ch).map((c) => `<i class="chip tone-${c.tone}">${esc(c.text)}</i>`).join('')}</span></span>
                <span class="choice-check" aria-hidden="true">${ico('check', 16)}</span>
              </button>`;
            }).join('')}
          </div>
        </section>

        <section class="brief-prep">
          <div class="prep-power">
            <div><span class="eyebrow">馈电 / POWER</span><strong>${mods.powerQuota} <small>kW</small></strong></div>
            <div class="prep-power-meta"><span>班效 ×${mods.speedMul.toFixed(2)}</span><span>装机超配额会降速</span></div>
            ${mods.wartime ? `<div class="prep-warning">${ico('warn', 14)} 战时管制：馈电 −4 kW、班务费 +8 焦</div>` : ''}
          </div>
          <button class="upgrade-btn" data-action="buy-power" ${upgradeBlocked ? 'disabled' : ''} title="${mods.canUpgrade ? '永久馈电增容：+6 kW / 28 焦' : '已到最高额度'}">
            ${ico('bolt', 15)} 增容 +6 kW <span>28 焦</span>${state.powerExtra > 0 ? `<small>已购 ${state.powerExtra}/${mods.maxUpgrades}</small>` : ''}
          </button>
        </section>

        <div class="brief-submit-row">
          <button class="${ctaClass}" data-action="begin-shift" ${!selected ? 'disabled aria-disabled="true"' : ''}>${selected ? '签字接班 · 进车间' : '先选一种做法'} ${ico('arrow', 18)}</button>
          <span class="brief-autosave">${ico('check', 13)} 自动存档 · 当前第 ${state.shiftIndex + 1} 班</span>
        </div>
        <p class="brief-footnote">班钟不会在进车间时立刻走。可以先把设备装好、带子铺顺，再按「开工」起钟。</p>
      </aside>
    </div>
  </div>`;
}

// ── 交班回执 ──────────────────────────────────────────────────────────────
function sourceChips(report, k) {
  const parts = [];
  const add = (label, v) => { if (v) parts.push(`<i class="src-chip ${v > 0 ? 'is-up' : 'is-down'}">${label} ${signed(v)}</i>`); };
  add('抉择', report.macro.choice?.[k] || 0);
  add('交单', report.macro.delivery?.[k] || 0);
  add('时局', report.macro.world?.[k] || 0);
  return parts.length ? parts.join('') : `<i class="src-chip is-flat">持平</i>`;
}

function cashRow(label, value, cls = '', note = '') {
  return `<div class="ledger-row ${cls}"><span>${esc(label)}${note ? `<small>${esc(note)}</small>` : ''}</span><b>${value}</b></div>`;
}

export function reportView(state, ui = {}) {
  const r = state.report;
  if (!r) return '';
  const shift = getShift(state);
  const last = state.shiftIndex >= SHIFTS.length - 1;
  const stampGlyph = r.bankrupt ? '熄' : r.fulfilled ? '讫' : '短';
  const stampCls = r.bankrupt ? 'is-void' : r.fulfilled ? 'is-done' : 'is-short';
  const headline = r.bankrupt ? '炉火熄在账上' : r.fulfilled ? '本班足额交单' : r.tier === 'partial' ? '本班短交回执' : '本班严重短交';
  const cf = r.cashFlow;
  const ctaLabel = r.bankrupt ? '收下回执 · 面对熄炉' : last ? '收下班回执 · 查看交班结局' : '接下一班 · 去班前简报';
  const cashLines = [
    cashRow('期初现金', `${cf.startCash} 焦`, 'is-open'),
    cf.choiceCash ? cashRow('班前抉择', `${signed(cf.choiceCash)} 焦`, deltaClass(cf.choiceCash)) : '',
    cf.upgradeSpend ? cashRow('馈电增容', `−${cf.upgradeSpend} 焦`, 'is-down') : '',
    cashRow('工单酬金', `${signed(r.earned)} 焦`, r.earned ? 'is-up' : '', r.fulfilled ? '足额' : `已交 ${Math.round(r.ratio * 100)}% · 按八成计`),
    r.penalty ? cashRow('短交违约金', `−${r.penalty} 焦`, 'is-down', '按缺口 15%') : '',
    r.extraIncome ? cashRow('余货收入', `+${r.extraIncome} 焦`, 'is-up', `${r.extraUnits} 件 · 按当期牌价`) : '',
    cashRow('固定班务费', `−${r.overhead} 焦`, 'is-down'),
    cashRow('本班净额', `${signed(r.net)} 焦`, `is-total ${deltaClass(r.net)}`),
    cashRow('期末现金', `${cf.endCash} 焦`, 'is-close'),
  ].filter(Boolean).join('');

  return `${topbar({ crumb: `第 ${r.shiftNo} 班 · ${r.shiftName} · 交班回执`, ui })}<div class="report-shell">
    <div class="report-heading-row">
      <div><p class="eyebrow"><span class="eyebrow-rule"></span>SHIFT ${String(r.shiftNo).padStart(2, '0')} / 10 · SETTLEMENT</p><h1 class="screen-title">${esc(headline)}</h1></div>
      <div class="report-clockmeta">${ico('clock', 15)} 班钟 ${fmtClock(r.elapsed)} / ${fmtClock(r.duration)} · ${esc(r.client)}</div>
    </div>
    <div class="receipt ${stampCls}">
      <div class="receipt-top">
        <div class="receipt-stamp ${stampCls}" aria-label="${esc(stampGlyph)}"><span>${stampGlyph}</span><small>第七码头 · 三号车间</small></div>
        <div class="receipt-titleblock">
          <p class="kicker">交班回执 / SHIFT RECEIPT</p>
          <h2>${esc(r.orderTitle)}</h2>
          <p class="receipt-sub">第 ${r.shiftNo} 班 · ${esc(r.shiftName)} · 工单 ${esc(r.shiftId.toUpperCase())} · ${r.fulfilled ? '足额足件' : `交付率 ${Math.round(r.ratio * 100)}%`}</p>
        </div>
        <div class="receipt-serial"><span>回执编号</span><b>DY-73-${String(r.shiftNo).padStart(2, '0')}-${r.fulfilled ? 'OK' : 'SHORT'}</b><small>班历七十三年 · 霜月</small></div>
      </div>
      <div class="receipt-notice ${r.bankrupt ? 'is-void' : r.fulfilled ? 'is-ok' : 'is-warn'}">${ico(r.fulfilled && !r.bankrupt ? 'check' : 'warn', 16)}<span>${esc(r.notice)}</span></div>
      <div class="receipt-grid">
        <div class="receipt-col receipt-col-left">
          <h3 class="block-title"><span>01</span> 工单交付</h3>
          <div class="receipt-table" role="table" aria-label="工单交付明细">
            <div class="rt-row rt-head" role="row"><span>物料</span><span>应交</span><span>实交</span><span>计入</span><span>余货</span></div>
            ${r.entries.map((e) => {
              const it = ITEMS[e.item];
              return `<div class="rt-row" role="row">
                <span class="rt-item"><span class="item-badge" style="--item:${it.color}">${itemIcon(e.item, 20)}</span><span>${esc(it.name)}<small>${esc(it.en)}</small></span></span>
                <span>${e.need}</span><span><b>${e.got}</b></span><span>${e.kept}</span><span>${e.extra ? `+${e.extra} <em>+${e.extraValue} 焦</em>` : '—'}</span>
              </div>`;
            }).join('')}
          </div>
          <div class="receipt-total-line"><span>交付率 <b>${Math.round(r.ratio * 100)}%</b></span><span class="tier-badge tier-${r.tier}">${esc(r.tierLabel)}</span></div>
          <h3 class="block-title"><span>02</span> 现金账</h3>
          <div class="cash-ledger">${cashLines}</div>
        </div>
        <div class="receipt-col receipt-col-right">
          <h3 class="block-title"><span>03</span> 时局读数</h3>
          <div class="macro-list">
            ${STAT_KEYS.map((k) => {
              const b = r.macro.before[k], a = r.macro.after[k]; const d = a - b;
              return `<div class="macro-item tone-${STAT_TONE[k]}">
                <div class="mi-top"><span class="mi-name">${toneDot(STAT_TONE[k])}${esc(STAT_META[k].name)}</span><span class="mi-move"><span>${b}</span>${ico('arrow', 12)}<strong>${a}</strong></span><span class="mi-delta ${deltaClass(d)}">${signed(d)}</span></div>
                <div class="mi-src">${sourceChips(r, k)}</div>
              </div>`;
            }).join('')}
          </div>
          <div class="receipt-choice">
            <span class="eyebrow">班前抉择 / YOUR CALL</span>
            <strong>${esc(r.choice?.label || '—')}</strong>
            <p>${esc(r.choice?.outcome || '')}</p>
          </div>
          <div class="receipt-afterword">
            <span class="eyebrow">班后手记 / AFTER THE BELL</span>
            <p>${esc(r.afterword || '')}</p>
          </div>
          <div class="receipt-mini">
            <span>已足额交班 <b>${r.fulfilledShifts}</b> / 10</span>
            <span>装机 <b>${installedPower(state.factory)} kW</b></span>
            <span>当班超载 <b>${Math.round(state.factory.overloadSeconds)} 秒</b></span>
          </div>
        </div>
      </div>
      <div class="receipt-foot">
        <div class="receipt-sign"><span>班务长签字</span><b>余栗</b><small>${r.bankrupt ? '此班未平' : r.fulfilled ? '已核讫' : '短交入档'}</small></div>
        <p class="receipt-disclaimer">本回执由第七码头三号车间原子钟自动生成。短交与余货均已按《长班契》第 3、4 条结算。</p>
        <button class="btn btn-primary btn-next" data-action="next-shift">${esc(ctaLabel)} ${ico('arrow', 18)}</button>
      </div>
    </div>
  </div>`;
}

// ── 交班结局 ──────────────────────────────────────────────────────────────
function endingGalleryHtml(seen = [], activeId = null) {
  const set = new Set(seen);
  return `<div class="ending-gallery" aria-label="八种交班结局">${ENDING_ORDER.map((id) => {
    const m = END_META[id]; const open = set.has(id); const active = id === activeId;
    return `<div class="ending-gallery-card tone-${m.tone}${open ? ' is-open' : ' is-locked'}${active ? ' is-current' : ''}" ${open ? '' : `title="${esc(m.hint)}"`}>
      <span class="eg-no">${esc(m.no)}</span>
      <span class="eg-main"><strong>${open ? esc(m.title) : '？？？'}</strong><small>${open ? esc(m.en) : '尚未解锁'}</small></span>
      ${active ? '<em>本次</em>' : open ? '<i class="eg-dot" aria-hidden="true"></i>' : ico('lock', 13)}
    </div>`;
  }).join('')}</div>`;
}

export function endingView(state, ui = {}) {
  const id = ui.endingId || state.endingId || 'dusk';
  const e = ENDINGS[id] || ENDINGS.dusk;
  const m = END_META[id] || END_META.dusk;
  const seen = new Set([...(ui.seenEndings || []), id]);
  const history = state.history || [];
  const flags = Object.entries(state.flags || {}).filter(([, v]) => v).map(([k]) => k);
  const flagText = { three_sign: '三签约已签', first_three_sign: '首件三签联署', open_books: '成本账公开', war_supply: '战时加单' };
  return `<div class="ending-screen-inner tone-${e.tone}">
    ${topbar({ crumb: `终幕 · 第 ${m.no} / 08 种交班`, ui })}
    <div class="ending-backdrop" aria-hidden="true"><span class="ending-orbit o1"></span><span class="ending-orbit o2"></span><span class="ending-orbit o3"></span><span class="ending-sun"></span></div>
    <main class="ending-main">
      <header class="ending-hero">
        <p class="eyebrow"><span class="eyebrow-rule"></span>交班结局 ${esc(m.no)} / 08 · ${esc(e.en)}</p>
        <h1 class="ending-title">${esc(e.title)}</h1>
        <p class="ending-kicker">${esc(e.kicker)}</p>
        <blockquote class="ending-epigraph">“${esc(e.epigraph)}”</blockquote>
      </header>
      <div class="ending-grid">
        <article class="ending-story" aria-label="结局正文">
          ${paras(e.paras)}
          <p class="ending-closing">${esc(e.closing)}</p>
        </article>
        <aside class="ending-ledger" aria-label="长班账本">
          <div class="el-head"><span class="eyebrow">长班账本 / THE LEDGER</span><span class="el-stamp ${e.tone}">${esc(m.no)}</span></div>
          <div class="el-big"><span>十班之后，账上还剩</span><strong>${state.cash} <small>焦</small></strong></div>
          <div class="el-stats">
            <div><span>足额交班</span><b>${state.fulfilledShifts}<small>/10</small></b></div>
            <div><span>累计交付率</span><b>${history.length ? Math.round((state.totalRatio / history.length) * 100) : 0}<small>%</small></b></div>
            ${STAT_KEYS.map((k) => `<div class="tone-${STAT_TONE[k]}"><span>${STAT_META[k].name}</span><b>${Math.round(state[k])}</b></div>`).join('')}
          </div>
          <div class="el-trail" aria-label="十班印迹">${Array.from({ length: 10 }, (_, i) => {
            const h = history[i];
            return `<span class="trail-dot ${h ? (h.fulfilled ? 'is-full' : h.tier === 'partial' ? 'is-part' : 'is-poor') : 'is-empty'}" title="${h ? `第 ${h.shiftNo} 班 · ${h.tier === 'full' ? '足额' : h.tier === 'partial' ? '短交' : '严重短交'}` : '未走到'}">${h ? h.shiftNo : '·'}</span>`;
          }).join('')}</div>
          ${flags.length ? `<div class="el-flags"><span class="eyebrow">已落印的抉择</span><div>${flags.map((f) => `<i class="chip tone-gold">${esc(flagText[f] || f)}</i>`).join('')}</div></div>` : `<div class="el-flags"><span class="eyebrow">已落印的抉择</span><div><i class="chip tone-teal">按章走完十班</i></div></div>`}
          <div class="el-gallery-wrap"><span class="eyebrow">结局簿 · ${seen.size} / 8</span>${endingGalleryHtml([...seen], id)}</div>
        </aside>
      </div>
      <section class="epilogues" aria-label="他们后来">
        <div class="epilogues-head"><span class="eyebrow">他们后来 / AFTERWARDS</span><i></i><span>第七码头，霜月之后</span></div>
        <div class="epilogue-grid">${e.epilogues.map((ep) => `<article class="epilogue-card">
          <div class="epi-who"><span class="epi-seal">${esc(ep.who.slice(0, 1))}</span><div><strong>${esc(ep.who)}</strong><small>${esc(ep.role)}</small></div></div>
          <p>${esc(ep.text)}</p>
        </article>`).join('')}</div>
      </section>
      <div class="ending-actions">
        <button class="btn btn-primary" data-action="replay">${ico('flame', 18)} 再签一季</button>
        <button class="btn btn-ghost" data-action="open-codex">${ico('book', 17)} 翻开厂志</button>
        <button class="btn btn-quiet" data-action="go-title">回到标题 ${ico('arrow', 16)}</button>
        <span class="ending-save">已记入结局簿：${seen.size} / 8 种交班</span>
      </div>
      <p class="ending-colophon">锭月 · 长班 / INGOT MOON: THE LONG SHIFT · 一台在原子时代加班的月亮</p>
    </main>
  </div>`;
}

// ── 厂志 ──────────────────────────────────────────────────────────────────
function codexEntryDetail(sectionId, entryId, query, seen) {
  if (sectionId === 'endings') {
    const meta = END_META[entryId] || END_META[ENDING_ORDER[0]];
    const open = seen.includes(entryId);
    if (!open) return `<div class="codex-article-inner codex-locked"><span class="lock-big">${ico('lock', 36)}</span><p class="kicker">交班结局 · 未解锁</p><h2>？？？</h2><p class="lock-hint">${esc(meta.hint)}</p><p class="lock-small">这一页要由你自己把十班走完，才会在结局簿里显影。</p></div>`;
    const e = ENDINGS[entryId];
    return `<div class="codex-article-inner">
      <p class="kicker">交班结局 ${esc(meta.no)} / 08 · ${esc(e.en)}</p>
      <h2 class="codex-entry-title">${esc(e.title)}</h2>
      <p class="codex-summary">${esc(e.kicker)}</p>
      <blockquote class="codex-quote">“${esc(e.epigraph)}”</blockquote>
      <div class="codex-paras">${paras(e.paras)}</div>
      <div class="codex-epi"><span class="eyebrow">他们后来</span>${e.epilogues.map((ep) => `<div class="codex-epi-row"><strong>${esc(ep.who)} <small>${esc(ep.role)}</small></strong><p>${esc(ep.text)}</p></div>`).join('')}</div>
      <p class="codex-closing">${esc(e.closing)}</p>
    </div>`;
  }
  const section = CODEX.find((s) => s.id === sectionId) || CODEX[0];
  const entry = section.entries.find((x) => x.id === entryId) || section.entries[0];
  if (!entry) return '';
  return `<div class="codex-article-inner">
    <p class="kicker">${esc(entry.kicker || section.label)}</p>
    <h2 class="codex-entry-title">${esc(entry.title)}</h2>
    <p class="codex-summary">${esc(entry.summary || '')}</p>
    ${entry.facts?.length ? `<div class="codex-facts">${entry.facts.map(([k, v]) => `<div><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('')}</div>` : ''}
    <div class="codex-paras">${paras(entry.paras)}</div>
    ${entry.quote ? `<blockquote class="codex-quote">“${esc(entry.quote)}”</blockquote>` : ''}
    <div class="codex-entry-foot"><span>第七码头厂志 · 活页 ${esc(section.label)}</span><span>${esc(entry.id)}</span></div>
  </div>`;
}

function buildCodexModel(ui = {}) {
  const seen = ui.seenEndings || [];
  const rawQuery = ui.codexQuery || '';
  const q = rawQuery.trim().toLowerCase();
  let sectionId = ui.codexSection || 'system';
  const validSections = [...CODEX.map((s) => s.id), 'endings'];
  if (!validSections.includes(sectionId)) sectionId = 'system';

  const tabs = [...CODEX.map((s) => ({ id: s.id, label: s.label, en: s.en, count: s.entries.length })), { id: 'endings', label: '交班结局', en: 'ENDINGS', count: ENDING_ORDER.length }];
  let list;
  if (sectionId === 'endings') {
    list = ENDING_ORDER.map((id) => {
      const m = END_META[id]; const open = seen.includes(id);
      const hay = `${m.title} ${m.en} ${m.hint} ${open ? ENDINGS[id]?.kicker || '' : ''}`.toLowerCase();
      return { id, title: open ? m.title : '？？？', en: open ? m.en : 'LOCKED', summary: open ? `交班结局 ${m.no} · ${ENDINGS[id].kicker}` : m.hint, open, no: m.no, hay };
    }).filter((x) => !q || x.hay.includes(q));
  } else {
    const section = CODEX.find((s) => s.id === sectionId) || CODEX[0];
    list = section.entries.map((e, i) => ({
      id: e.id, title: e.title, en: e.kicker || '', summary: e.summary || '',
      hay: `${e.title} ${e.kicker || ''} ${e.summary || ''} ${(e.paras || []).join(' ')} ${(e.facts || []).flat().join(' ')}`.toLowerCase(), no: String(i + 1).padStart(2, '0'),
    })).filter((x) => !q || x.hay.includes(q));
  }

  let entryId = ui.codexEntryId || null;
  let cur = list.find((x) => x.id === entryId);
  // 未选中、或当前条目不在筛选结果里：结局栏优先选第一条已解锁的；否则取第一条结果
  if (!cur) {
    if (!q && sectionId === 'endings') cur = list.find((x) => x.open) || list[0];
    else cur = list[0];
  }
  entryId = cur?.id || null;

  const section = tabs.find((s) => s.id === sectionId);
  const listHtml = list.length
    ? list.map((x) => `<button class="codex-index-item${x.id === entryId ? ' is-active' : ''}${x.open === false ? ' is-locked' : ''}" data-action="codex-entry" data-entry-id="${esc(x.id)}" ${x.id === entryId ? 'aria-current="true"' : ''}>
      <span class="ci-no">${esc(x.no)}</span><span class="ci-main"><strong>${esc(x.title)}</strong><small>${esc(x.en)}</small><span>${esc(x.summary)}</span></span>${x.open === false ? ico('lock', 13) : ''}
    </button>`).join('')
    : `<div class="codex-empty"><span>${ico('eye', 24)}</span><p>本栏里没翻到“${esc(rawQuery)}”。</p><button class="text-btn" data-action="codex-clear-search">清空翻查词</button></div>`;
  const detail = entryId
    ? codexEntryDetail(sectionId, entryId, q, seen)
    : `<div class="codex-article-inner codex-locked"><p class="kicker">空页</p><h2>这一栏还没有故事。</h2></div>`;

  return { seen, rawQuery, q, sectionId, entryId, tabs, list, listHtml, detail, section };
}

/**
 * 厂志局部更新数据。main.js 用它原地更新页签 / 左栏 / 正文，
 * 不重建 .modal-veil 与 .codex-modal，因此不会重播 modalIn、不会闪烁，也保住滚动位置与输入焦点。
 */
export function codexPatch(ui = {}) {
  const m = buildCodexModel(ui);
  return {
    sectionId: m.sectionId,
    entryId: m.entryId,
    headingSmall: `${CODEX_TOTAL} 条词条 · ${m.seen.length} / 8 种交班`,
    sectionLabel: m.section?.label || '',
    listCount: m.list.length,
    listHtml: m.listHtml,
    articleHtml: m.detail,
    query: m.rawQuery,
    hasResults: m.list.length > 0,
  };
}

export function codexModalView(ui = {}) {
  const m = buildCodexModel(ui);
  return `<div class="modal-veil codex-veil" data-action="modal-backdrop">
    <div class="codex-modal" role="dialog" aria-modal="true" aria-labelledby="codex-heading" tabindex="-1">
      <header class="codex-head">
        <div class="codex-title-wrap">${atomSeal(36, 'codex-atom')}<div><p class="eyebrow">第七码头 · 活页档案柜 / PIER 07 ARCHIVE</p><h2 id="codex-heading">厂志 <small id="codex-heading-small">${CODEX_TOTAL} 条词条 · ${m.seen.length} / 8 种交班</small></h2></div></div>
        <div class="codex-tools">
          <label class="codex-search">${ico('eye', 16)}<input id="codex-search" type="search" autocomplete="off" placeholder="翻查本栏…" value="${esc(ui.codexQuery || '')}" aria-label="翻查本栏词条"></label>
          <button class="modal-x" data-action="close-modal" aria-label="关闭厂志">${ico('close', 20)}</button>
        </div>
      </header>
      <nav class="codex-tabs" role="tablist" aria-label="厂志栏目">
        ${m.tabs.map((t) => `<button role="tab" aria-selected="${t.id === m.sectionId}" class="codex-tab${t.id === m.sectionId ? ' is-active' : ''}" data-action="codex-section" data-section="${esc(t.id)}"><span>${esc(t.label)}</span><small>${esc(t.en)} · ${t.count}</small></button>`).join('')}
      </nav>
      <div class="codex-layout">
        <aside class="codex-index" aria-label="${esc(m.section?.label || '')}词条列表"><div class="ci-head"><span class="ci-label">${esc(m.section?.label || '')}</span><small class="ci-count">${m.list.length} 条</small></div><div class="ci-scroll">${m.listHtml}</div></aside>
        <article class="codex-article" aria-live="polite">${m.detail}</article>
      </div>
      <footer class="codex-foot"><span>${ico('book', 13)} 第七码头厂志 · 第 07 号活页夹</span><span>按 <kbd>Esc</kbd> 合上档案 · 点击左栏换页</span></footer>
    </div>
  </div>`;
}

// ── 班前须知 ──────────────────────────────────────────────────────────────
function formulaHtml(m) {
  if (!m.output) return `<span class="formula-note">${esc(m.blurb || '物流设备')}</span>`;
  const parts = Object.entries(m.input || {}).map(([k, v]) => `<span class="formula-item">${itemIcon(k, 16)} ${esc(ITEMS[k].name)}${v > 1 ? ` ×${v}` : ''}</span>`);
  const out = `<span class="formula-item is-out">${itemIcon(m.output, 16)} ${esc(ITEMS[m.output].name)}</span>`;
  if (!parts.length) return `<span class="formula-arrow">→</span>${out}`;
  return `${parts.join('<span class="formula-plus">+</span>')}<span class="formula-arrow">→</span>${out}`;
}

export function howModalView(ui = {}) {
  const machineRows = MACHINE_ORDER.map((id) => {
    const m = MACHINES[id];
    return `<div class="how-recipe-row"><span class="how-machine-ico">${machineIcon(id, 22)}</span><span class="how-machine-name"><strong>${esc(m.name)}</strong><small>${m.cycle ? `${m.cycle}s · ${m.power} kW` : '物流 · 1 焦/格'}</small></span><span class="how-formula">${formulaHtml(m)}</span></div>`;
  }).join('');
  return `<div class="modal-veil how-veil" data-action="modal-backdrop">
    <div class="how-modal" role="dialog" aria-modal="true" aria-labelledby="how-heading" tabindex="-1">
      <header class="how-head">
        <div><p class="eyebrow">班前须知 · FIELD MANUAL / REV. 73</p><h2 id="how-heading">先把炉子点着，<br>再把账算清。</h2></div>
        <button class="modal-x" data-action="close-modal" aria-label="关闭班前须知">${ico('close', 20)}</button>
      </header>
      <div class="how-scroll">
        <section class="how-lead">
          <p>你是<strong>余栗</strong>，猫裔班务长，刚签下第七码头三号车间的<strong>十班长契</strong>。一季十班，每班先读《锭月班报》、接一张工单、做一次<strong>班前抉择</strong>；然后回到车间，用设备与传送带把矿点接成流水线，在班钟走完前把货交进出货闸。</p>
          <p>把货交齐、把时局守住、把该签的字签下去。十班之后，你交出的不是分数，而是第七码头的一种活法——<strong>八种交班结局</strong>之一。</p>
        </section>

        <section class="how-section">
          <h3><span class="how-num">01</span>一班的节拍</h3>
          <div class="how-beat-grid">
            <article><span class="beat-k">班前简报</span><b>读报 · 接单 · 抉择</b><p>看《锭月班报》、工单、三选一。抉择会改变现金、时局和本班修正；选好再点「签字接班」。</p></article>
            <article><span class="beat-k">3D 车间</span><b>装设备 · 铺传送带 · 开工</b><p>班钟在点「开工」前不走。可以先暂停思考、慢慢规划；开工后可以 1×/2× 加速，也可以随时交班。</p></article>
            <article><span class="beat-k">交班回执</span><b>核账 · 看回响</b><p>交到出货闸的才算。足额拿全酬金；短交按比例扣款并记入信约与班盟；多交的按牌价收购。</p></article>
            <article><span class="beat-k">下一班 / 终幕</span><b>十班之后，交班结局</b><p>设备、传送带、机器内物料与馈电增容跨班保留。十班结束或现金为负，进入终幕。</p></article>
          </div>
        </section>

        <section class="how-section">
          <h3><span class="how-num">02</span>一张图看懂流水线</h3>
          <div class="how-flow">
            <div class="flow-lane"><span class="flow-label">主产品</span><span class="flow-chip">冰晶 → 氘浆</span><span>+</span><span class="flow-chip">铁砂 → 钢锭 → 压力壳</span><span>+</span><span class="flow-chip">钢锭 + 氘浆 → 超导线圈</span><span>→</span><span class="flow-chip is-core">压力壳 + 超导线圈 → 星核点火芯</span><span>→</span><span class="flow-chip">出货闸</span></div>
            <div class="flow-lane"><span class="flow-label">冷媒支线</span><span class="flow-chip">冰晶 → 氘浆</span><span>+</span><span class="flow-chip">集气塔 → 氦-3</span><span>→</span><span class="flow-chip">冷媒罐</span><span>→</span><span class="flow-chip">出货闸</span></div>
            <div class="flow-lane"><span class="flow-label">采集</span><span class="flow-chip">冰晶矿 → 采冰井</span><span class="flow-chip">铁砂矿 → 选砂井</span><span class="flow-chip">氦气矿 → 集气塔</span><span class="flow-hint">矿点是固定的；采集器只能装在对应矿点上。</span></div>
          </div>
          <div class="how-recipe-list">${machineRows}</div>
        </section>

        <section class="how-section">
          <h3><span class="how-num">03</span>传送带怎么接</h3>
          <div class="how-two-col">
            <div>
              <ul class="how-list">
                <li><b>放设备：</b>选左侧设备，再点矿点或空地。绿色/抖动提示表示可放；红色为不可放。选「拆除」点设备或带子可拆，设备返一半造价。</li>
                <li><b>铺带：</b>选「传送带」，在机器/出货闸上按住，拖过空地，拖到下一台机器或出货闸上松手。每格箭头指向下一格；把带子拖到设备上，最后一格会自动指向它。</li>
                <li><b>接料规则：</b>箭头指进设备，料才进得去；机器旁的带子只要<strong>不指回机器</strong>，机器就能把产物放上去（可以拐弯）。</li>
                <li><b>改向：</b>用传送带再拖一遍同一格可改方向（免费）；选带子后可点「转向」。</li>
                <li><b>镜头：</b>滚轮缩放；空白处按住左键拖动或按住右键拖动可环视；<kbd>R</kbd> 复位；也可用沙盘右下角按钮。</li>
                <li><b>取消：</b>右键或 <kbd>Esc</kbd> 取消当前工具；<kbd>空格</kbd> 开工 / 暂停。</li>
              </ul>
            </div>
            <div class="how-tip-card">
              <span class="eyebrow">一个能跑通的参考起手</span>
              <p>不用一步铺满。第一班只需 <b>采冰井 + 选砂井 + 电弧炉 + 带子</b>，把冰晶与钢锭送进出货闸。</p>
              <p>试点产线后，再按配方添 <b>裂解塔、冷媒站、冲压台、绕线机、总装台</b>。每台机器的输入/输出/堵料情况，点它就能在右侧「班务台」里看到。</p>
              <p class="how-tip-strong">方向记法：带子从机器旁起手时，第一格箭头会先向着你拖的方向；只要它不指回机器，机器就能把料放上去。</p>
            </div>
          </div>
        </section>

        <section class="how-section">
          <h3><span class="how-num">04</span>时局怎么影响车间</h3>
          <div class="how-stats">
            ${STAT_KEYS.map((k) => `<article class="how-stat tone-${STAT_TONE[k]}"><span class="how-stat-ico">${toneDot(STAT_TONE[k])}</span><div><strong>${esc(STAT_META[k].name)} <small>${esc(STAT_META[k].en)}</small></strong><p>${esc(STAT_META[k].desc)}</p></div></article>`).join('')}
          </div>
          <p class="how-note">班效 = 0.92 + 0.0008 ×（班盟 + 机工），再乘本班抉择修正。装机功率超过馈电额度时所有机器按「额度 ÷ 装机」降速（最低 0.55×），带子不受影响。永久增容 +6 kW / 28 焦，最多 6 次。</p>
        </section>

        <section class="how-section">
          <h3><span class="how-num">05</span>八种交班结局</h3>
          <div class="how-endings">${ENDING_ORDER.map((id) => {
            const m = END_META[id];
            return `<div class="how-ending tone-${m.tone}"><span class="he-no">${esc(m.no)}</span><div><strong>${esc(m.title)} <small>${esc(m.en)}</small></strong><p>${esc(m.hint)}</p></div></div>`;
          }).join('')}</div>
          <p class="how-note">判定按 <b>熄炉 → 拆机清场 → 长班不熄 → 战时特供 → 三签工坊 → 无眠班 → 蓝星模范 → 带霜的余温</b> 的优先级依次检查。「长班不熄」还要求第七班已签下<strong>三签约</strong>。</p>
        </section>
      </div>
      <footer class="how-foot">
        <span>${ico('book', 14)} 还有问题？翻翻厂志里的「规矩」与「机器」两栏。</span>
        <div><button class="btn btn-ghost btn-small" data-action="open-codex">${ico('book', 16)} 翻开厂志</button><button class="btn btn-primary btn-small" data-action="close-modal">知道了，收起 ${ico('arrow', 15)}</button></div>
      </footer>
    </div>
  </div>`;
}

export function confirmModalView(opts = {}) {
  return `<div class="modal-veil confirm-veil" data-action="modal-backdrop">
    <div class="confirm-modal ${opts.tone ? `tone-${opts.tone}` : ''}" role="alertdialog" aria-modal="true" aria-labelledby="confirm-heading" aria-describedby="confirm-body" tabindex="-1">
      <span class="confirm-kicker eyebrow">${esc(opts.kicker || '班务长确认')}</span>
      <h2 id="confirm-heading">${esc(opts.title || '确定吗？')}</h2>
      <div id="confirm-body" class="confirm-body">${opts.bodyHtml || paras(opts.body || '')}</div>
      <div class="confirm-actions">
        <button class="btn btn-ghost" data-action="confirm-cancel">${esc(opts.cancelLabel || '再想想')}</button>
        <button class="btn ${opts.danger ? 'btn-danger' : 'btn-primary'}" data-action="confirm-ok">${esc(opts.confirmLabel || '确定')} ${ico('arrow', 16)}</button>
      </div>
    </div>
  </div>`;
}

// ── 车间：左侧建造栏 / 右侧班务台 ──────────────────────────────────────────
const TOOL_ORDER = MACHINE_ORDER;
const TOOL_NAMES = Object.fromEntries(TOOL_ORDER.map((id) => [id, MACHINES[id].name]));

function toolMeta(tool) {
  if (tool === 'demolish') return { id: 'demolish', name: '拆除', en: 'REMOVE', group: 'clear', cost: 0, power: 0, desc: '点设备或带子拆掉。设备返一半造价，带子不返焦；机器里未出的料会一并损失。' };
  if (tool === 'belt') return { ...MACHINES.belt, power: 0 };
  if (tool && MACHINES[tool]) return MACHINES[tool];
  return null;
}

function buildRailGroup(group, ids, state, tool) {
  return `<div class="rail-group">
    <div class="rail-group-head"><span>${esc(group.label)}</span><small>${esc(group.en)}</small></div>
    <div class="rail-grid">${ids.map((id) => {
      const m = MACHINES[id] || toolMeta(id);
      const on = tool === id;
      const poor = state.cash < (m.cost || 0);
      return `<button class="tool-btn${on ? ' is-selected' : ''}${poor ? ' is-poor' : ''}" data-action="select-tool" data-tool="${id}" aria-pressed="${on}" title="${esc(m.name)}：${esc(m.blurb || m.desc || '')}">
        <span class="tool-ico">${machineIcon(id, 24)}</span>
        <span class="tool-text"><strong>${esc(m.name)}</strong><small>${id === 'belt' ? '1 焦/格' : `${m.cost} 焦 · ${m.power ?? 0}kW`}</small></span>
        ${on ? `<span class="tool-on">${ico('check', 12)}</span>` : ''}
      </button>`;
    }).join('')}</div>
  </div>`;
}

export function buildRailHtml(state, ui = {}) {
  const tool = ui.tool || null;
  const groups = MACHINE_GROUPS.map((g) => buildRailGroup(g, TOOL_ORDER.filter((id) => MACHINES[id].group === g.id), state, tool)).join('');
  return `<div class="rail-head"><div><p class="eyebrow">建造台 / BUILD</p><strong>三号车间</strong></div><span class="rail-hint">${ico('eye', 13)} 点选后落格</span></div>
    ${groups}
    ${buildRailGroup({ id: 'clear', label: '整理', en: 'CLEAR' }, ['demolish'], state, tool)}
    <div class="rail-foot"><span>右键 / <kbd>Esc</kbd> 取消工具</span><span>选「查看」点机器看详情</span></div>`;
}

function machineStatus(m) {
  if (m.out && m.out.count >= 4) return { text: '出料口堵塞', cls: 'bad' };
  const def = MACHINES[m.type];
  const hasInputs = Object.entries(def.input || {}).every(([k, need]) => (m.input[k] || 0) >= need);
  if (m.progress > 0.001) return { text: '运转中', cls: 'ok' };
  if (hasInputs) return { text: '准备开动', cls: 'ok' };
  if (!Object.keys(def.input || {}).length) return { text: '待机（出料口空着）', cls: 'idle' };
  return { text: '等料', cls: 'idle' };
}

function inspectorMachine(state, cell) {
  const m = cell.machine; const def = MACHINES[m.type];
  const st = machineStatus(m);
  const refund = Math.floor(def.cost * 0.5);
  const inputs = Object.entries(def.input || {});
  const outputCount = m.out?.count || 0;
  return `<div class="inspector">
    <div class="insp-head"><span class="insp-ico">${machineIcon(m.type, 28)}</span><div><p class="eyebrow">机器档案 / ${esc(def.en)}</p><h3>${esc(def.name)}</h3></div><span class="status-pill ${st.cls}">${st.text}</span></div>
    <p class="insp-desc">${esc(def.detail || def.blurb)}</p>
    <div class="insp-formula">${formulaHtml(def)}</div>
    <div class="insp-progress"><div><span>本件进度</span><b>${Math.round((m.progress || 0) * 100)}%</b></div><span class="bar"><i style="width:${Math.round((m.progress || 0) * 100)}%"></i></span></div>
    <div class="insp-buffers">
      <div><span class="eyebrow">输入缓冲</span>${inputs.length ? inputs.map(([k, need]) => {
        const have = m.input[k] || 0;
        return `<div class="insp-buf-row"><span class="item-badge" style="--item:${ITEMS[k].color}">${itemIcon(k, 18)}</span><span>${esc(ITEMS[k].name)}</span><b>${have} <small>/ 8</small></b><em>需 ${need}</em></div>`;
      }).join('') : `<p class="insp-none">采集设备，无需输入。</p>`}</div>
      <div><span class="eyebrow">输出缓冲</span>${m.out ? `<div class="insp-buf-row"><span class="item-badge" style="--item:${ITEMS[m.out.type].color}">${itemIcon(m.out.type, 18)}</span><span>${esc(ITEMS[m.out.type].name)}</span><b>${m.out.count} <small>/ 4</small></b></div>` : `<p class="insp-none">空 · 尚无待出料</p>`}</div>
    </div>
    <div class="insp-meta"><span>${ico('bolt', 13)} ${def.power} kW</span><span>${ico('coin', 13)} 造价 ${def.cost} 焦</span><span>${ico('clock', 13)} ${def.cycle}s / 件</span></div>
    <div class="insp-actions"><button class="mini-btn" data-action="inspect-clear">取消选中</button><button class="mini-btn is-danger" data-action="demolish-selected">${ico('trash', 14)} 拆除 · 返 ${refund} 焦</button></div>
  </div>`;
}

function inspectorBelt(state, cell) {
  const b = cell.belt; const d = ['东', '南', '西', '北'][b.dir];
  const arrow = ['→', '↓', '←', '↑'][b.dir];
  const item = b.item ? ITEMS[b.item.type] : null;
  return `<div class="inspector">
    <div class="insp-head"><span class="insp-ico">${machineIcon('belt', 28)}</span><div><p class="eyebrow">物流 / CONVEYOR</p><h3>传送带 <span class="insp-dir">${arrow} ${d}</span></h3></div></div>
    <p class="insp-desc">箭头指进设备，料才进得去；机器旁只要带子不指回机器，机器就能把产物放上来。点「转向」可顺时针转 90°。</p>
    <div class="insp-buffers"><div><span class="eyebrow">带上物料</span>${item ? `<div class="insp-buf-row"><span class="item-badge" style="--item:${item.color}">${itemIcon(item.type, 18)}</span><span>${esc(item.name)}</span><b>${Math.round(b.item.p * 100)}%</b></div>` : `<p class="insp-none">空带。</p>`}</div></div>
    <div class="insp-actions"><button class="mini-btn" data-action="rotate-selected">${ico('camRight', 14)} 顺时针转向</button><button class="mini-btn" data-action="inspect-clear">取消</button><button class="mini-btn is-danger" data-action="demolish-selected">${ico('trash', 14)} 拆除</button></div>
  </div>`;
}

function inspectorDock(state) {
  const got = state.factory.delivered || {};
  const shift = getShift(state);
  return `<div class="inspector">
    <div class="insp-head"><span class="insp-ico">${machineIcon('dock', 28)}</span><div><p class="eyebrow">出货闸 / DOCK SEVEN</p><h3>第七码头出货闸</h3></div><span class="status-pill ok">收货中</span></div>
    <p class="insp-desc">带子箭头指进这里，物料就计入本班交付。目标之外的交付算余货，按当期牌价收购。闸口位于主跨最右（第 13 列）。</p>
    <div class="insp-dock-list">${shift.order.map((l) => `<div><span class="item-badge" style="--item:${ITEMS[l.item].color}">${itemIcon(l.item, 18)}</span><span>${esc(ITEMS[l.item].name)}</span><b>${Math.min(got[l.item] || 0, l.qty)} / ${l.qty}</b></div>`).join('')}</div>
    <div class="insp-actions"><button class="mini-btn" data-action="inspect-clear">取消选中</button></div>
  </div>`;
}

function toolInspector(state, ui) {
  const m = toolMeta(ui.tool);
  if (!m) return '';
  const special = ui.tool === 'belt' ? '拖动铺设' : ui.tool === 'demolish' ? '点击拆除' : '点击落格';
  return `<div class="inspector tool-inspector">
    <div class="insp-head"><span class="insp-ico">${machineIcon(ui.tool, 28)}</span><div><p class="eyebrow">当前工具 / ${esc(m.en || 'TOOL')}</p><h3>${esc(m.name)}</h3></div><span class="status-pill ${ui.tool === 'demolish' ? 'bad' : 'ok'}">${special}</span></div>
    <p class="insp-desc">${esc(m.blurb || m.desc || '')}</p>
    ${m.output ? `<div class="insp-formula">${formulaHtml(m)}</div>` : ''}
    ${m.output ? `<div class="insp-meta"><span>${ico('coin', 13)} ${m.cost} 焦</span><span>${ico('bolt', 13)} ${m.power} kW</span><span>${ico('clock', 13)} ${m.cycle}s / 件</span></div>` : ''}
    ${ui.tool === 'belt' ? `<div class="tool-steps"><span><b>1</b> 从机器旁或空地按住</span><span><b>2</b> 拖过空地画路径</span><span><b>3</b> 拖到下一台机器/货闸上松手</span></div>` : ''}
    ${ui.tool === 'demolish' ? `<p class="insp-warn">${ico('warn', 14)} 设备返 <b>50%</b> 造价；带子不返焦；机内物料会损失。</p>` : ''}
    <div class="insp-actions"><button class="mini-btn" data-action="cancel-tool">取消工具 · Esc</button></div>
  </div>`;
}

function factoryGuide(state, ui) {
  const shift = getShift(state);
  const q = shift.order;
  const got = state.factory.delivered || {};
  const first = shift.no === 1;
  const next =
    got[q[0].item] >= q[0].qty && q.every((l) => (got[l.item] || 0) >= l.qty)
      ? '本班工单已经交齐：可以点「交班」落印，或者继续备余货。'
      : (got[q[0].item] || 0) > 0 || q.some((l) => (got[l.item] || 0) > 0)
        ? '出货闸正在收货。点任意机器看输入、输出与堵料；带子箭头指进设备才会进料。'
        : first
          ? '第一班只需三样：采冰井、选砂井、电弧炉，再加几条带子。先从青色冰晶矿点开始。'
          : '先看本班工单，再决定哪条线先开。缺料/堵料时，点那台机器看「班务台」。';
  return `<div class="guide-card">
    <div class="guide-head"><span class="eyebrow">操作指引 / HOW TO</span><span class="guide-live">${ico('bolt', 12)} 实时</span></div>
    <div class="guide-order">
      <div class="go-head"><span>当前工单</span><b>${esc(shift.orderTitle)}</b></div>
      ${q.map((l) => `<div class="go-row"><span class="item-badge" style="--item:${ITEMS[l.item].color}">${itemIcon(l.item, 18)}</span><span>${esc(ITEMS[l.item].name)}</span><b>${Math.min(got[l.item] || 0, l.qty)} / ${l.qty}</b></div>`).join('')}
    </div>
    <div class="guide-steps">
      <div><span class="gs-num">01</span><div><strong>${first ? '先装采集器' : '接上料'}</strong><p>${first ? '在青色冰晶矿点装采冰井、在橙锈矿点装选砂井；采集器只能建在对应矿点上。' : '检查带子箭头：箭头指进机器，原料才会进去；机器旁箭头不指回它，产物才出得来。'}</p></div></div>
      <div><span class="gs-num">02</span><div><strong>${first ? '接一条带' : '看住堵点'}</strong><p>${first ? '选「传送带」，从采集器上按住拖到下一台机器，或直接拖到右侧出货闸上松手。' : '堵住的机器会亮橙灯；点它，看缺的是哪一路料，或者哪条带子指反了。'}</p></div></div>
      <div><span class="gs-num">03</span><div><strong>${state.shiftStarted ? '守住班钟' : '准备开工'}</strong><p>${state.shiftStarted ? '班钟正在走。出货闸收到足够的货就点「交班」；没交齐也可以交，只是会短交。' : '现在班钟还没走。可以慢慢装设备、铺带子；准备好了按「开工 · 起钟」。'}</p></div></div>
    </div>
    <p class="guide-tip">${ico('eye', 14)} ${esc(next)}</p>
    <details class="guide-legend"><summary>快捷操作</summary><p>滚轮缩放 · 空白处拖动或右键拖动转视角 · <kbd>R</kbd> 复位 · <kbd>Esc</kbd> 取消工具 · <kbd>空格</kbd> 开工/暂停 · 右键取消工具</p></details>
  </div>`;
}

export function opsPanelHtml(state, ui = {}) {
  const shift = getShift(state);
  const mods = getShiftModifiers(state);
  const installed = installedPower(state.factory);
  const eff = previewEfficiency(state.factory, mods.powerQuota);
  const got = state.factory.delivered || {};
  let contextHtml = '';
  if (ui.tool) contextHtml = toolInspector(state, ui);
  else if (ui.selected) {
    const c = cellAt(state.factory, ui.selected.x, ui.selected.y);
    if (c?.machine) contextHtml = inspectorMachine(state, c);
    else if (c?.belt) contextHtml = inspectorBelt(state, c);
    else if (c?.kind === 'dock') contextHtml = inspectorDock(state);
  }
  if (!contextHtml) contextHtml = factoryGuide(state, ui);
  return `<div class="ops-top">
      <div class="ops-top-head"><div><p class="eyebrow">班务台 / SHIFT DESK</p><h2>第 ${shift.no} 班 <span>${esc(shift.name)}</span></h2></div><button class="ops-mobile-close" data-action="toggle-ops" aria-label="收起班务台">${ico('close', 18)}</button></div>
      ${statMetersForFactory(state)}
    </div>
    <section class="ops-order">
      <div class="ops-order-head"><div><span class="eyebrow">本班工单</span><strong>${esc(shift.orderTitle)}</strong></div><span class="ops-tier ${shopTier(state)}">${esc(shopTier(state))}</span></div>
      ${shift.order.map((l) => orderRowHtml(l, got[l.item], mods.spotPrices[l.item])).join('')}
      <div class="ops-order-foot"><span>本班酬金 <b>${mods.rewardEffective}</b> 焦</span><span>班务费 <b>${mods.overhead}</b> 焦</span><span>时限 <b>${fmtClock(shift.duration)}</b></span></div>
    </section>
    <section class="ops-power ${eff.overloaded ? 'is-over' : ''}">
      <div class="ops-power-head"><span class="eyebrow">馈电 / POWER</span><span class="ops-power-val">${installed} / ${mods.powerQuota} kW</span></div>
      <div class="ops-power-bar"><i style="width:${Math.min(100, mods.powerQuota ? installed / mods.powerQuota * 100 : 0)}%"></i></div>
      <div class="ops-power-foot">${eff.overloaded ? `${ico('warn', 13)} 超载：机器降速 ×${eff.efficiency.toFixed(2)}（带子不受影响）` : `班效 ×${mods.speedMul.toFixed(2)} · 馈电尚余 ${Math.max(0, mods.powerQuota - installed)} kW`}<button class="ops-upgrade" data-action="buy-power" ${!mods.canUpgrade || state.cash < mods.upgradeCost ? 'disabled' : ''}>＋6 kW / 28 焦</button></div>
    </section>
    <div class="ops-context">${contextHtml}</div>
    <div class="ops-footnote"><span>${ico('eye', 12)} 点空白取消选中</span><span>${state.factory.overloadSeconds > 0 ? `本班已超载 ${Math.round(state.factory.overloadSeconds)}s` : `装机 ${factorySummary(state.factory).machines} 台 · 带 ${factorySummary(state.factory).belts} 格`}</span></div>`;
}

function shopTier(state) {
  const shift = getShift(state);
  const got = state.factory.delivered || {};
  const done = shift.order.every((l) => (got[l.item] || 0) >= l.qty);
  if (done) return '已齐';
  const some = shift.order.some((l) => (got[l.item] || 0) > 0);
  return some ? '在交' : '待交';
}

// ── 给 main 的少量纯文字工具 ─────────────────────────────────────────────
export function tileLabel(state, x, y) {
  const c = cellAt(state.factory, x, y);
  if (!c) return '';
  if (c.machine) return MACHINES[c.machine.type]?.name || '设备';
  if (c.belt) return '传送带';
  if (c.kind === 'dock') return '出货闸';
  if (c.kind === 'ice') return '冰晶矿点';
  if (c.kind === 'sand') return '铁砂矿点';
  if (c.kind === 'gas') return '氦气矿点';
  return '空地';
}

export function constantLabel(name) {
  if (name === 'world') return WORLD;
  return name;
}

export { itemIcon, machineIcon, ico, atomSeal };
