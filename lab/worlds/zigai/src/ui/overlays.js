// 弹层与整屏：七更事件、更账、终局、就任/菜单/确认、余垓天图。
// 纯 HTML 字符串；按钮通过 data-action 交给 main.js 的全局委托。

import {
  RESOURCES, RESOURCE_ORDER, WATCH_META, BALANCE, BUILDINGS, UNITS,
} from '../content/defs.js';
import {
  FACTIONS, FACTION_ORDER, PLAYER,
} from '../content/factions.js';
import { DISTRICTS, CONTESTED_DISTRICTS } from '../content/districts.js';
import { SITES, SITE_BY_ID, SITE_TIERS, SITE_KIND_GLYPH } from '../content/sites.js';
import { ENDINGS } from '../content/endings.js';
import { ORIGINS } from '../content/origins.js';
import {
  getDerived, getMods, isAlly, marketQuote,
} from '../sim/economy.js';
import {
  expeditionSlots, activeExpeditions, siteYieldTotals,
} from '../sim/starMap.js';
import {
  endingProgress, ENDING_RULES, endingScores,
} from '../sim/campaign.js';
import {
  esc, fmtNum, signed, clockStr, factionName, factionShort,
  factionColor, resourceName, resourceGlyph, effectsHtml, effectChipList,
  chipsHtml, costChips, siteName, siteOwnerLabel, siteYieldStr, trustTone,
} from './util.js';
import { starLegendHtml } from './hud.js';

const ENDING_COLOR = {
  common: '#7bf5df', vein: '#f0b35e', neon: '#ff5fa2', falcon: '#8fb4e6',
  machine: '#74efc0', hegemon: '#ffd37c', drift: '#c0aec9', dark: '#9b8297',
};
const ENDING_GLYPH = {
  common: '共', vein: '脉', neon: '夜', falcon: '隼', machine: '机',
  hegemon: '一', drift: '余', dark: '熄',
};
const ACTION_LABEL = { survey: '测绘探针在途中', claim: '设标队在途中', transfer: '让渡函正在送达' };
const MODE_LABEL = { full: '足额交割', inflate: '报损冲抵', subcontract: '转包灰隼' };

export function channelLabel(ch) { return { net: '镜域', street: '街面', wire: '电讯', system: '灯务' }[ch] || '电讯'; }

// ── 事件 ────────────────────────────────────────────────────────────────

export function eventModalHtml(ev, state) {
  if (!ev) return '';
  return `<div class="modal-backdrop event-backdrop" data-modal="event" id="event-modal">
    <article class="event-card" role="dialog" aria-modal="true" aria-label="第 ${ev.watch} 更事件：${esc(ev.title)}">
      <header class="event-head">
        <div class="event-rail"><span class="event-no">${String(ev.watch).padStart(2, '0')}</span><span class="event-of">/ 07</span><span class="event-rail-line"></span><span class="event-kicker">${esc(ev.kicker)}</span></div>
        <div class="event-title-wrap"><div class="event-source"><span class="ev-pulse"></span>${esc(ev.source || '夜港电波')}</div><h1>${esc(ev.title)}</h1></div>
      </header>
      <div class="event-body">
        <div class="event-prose">
          ${(ev.body || []).map((p) => `<p>${esc(p)}</p>`).join('')}
          ${ev.quote ? `<blockquote class="event-quote"><span>“</span><p>${esc(String(ev.quote.text || '').replace(/^[“”"]+|[“”"]+$/g, ''))}</p><cite>—— ${esc(ev.quote.by || '')}</cite></blockquote>` : ''}
        </div>
        <div class="event-side">
          <div class="ev-instruction"><span class="mini-kicker">DECISION / 执灯人的决断</span><p>每个选项都会立刻生效，并写进《夜账》。没有撤回键，也没有标准答案。</p></div>
          <div class="ev-legend"><span><i class="dot good"></i>加</span><span><i class="dot bad"></i>减</span><span><i class="dot flag"></i>记入灯志</span></div>
        </div>
      </div>
      <div class="event-choices">
        ${(ev.choices || []).map((c, i) => `<button class="choice-card" data-action="resolve-event" data-choice="${esc(c.id)}">
          <span class="choice-key">${'ABC'[i] || i + 1}</span>
          <span class="choice-main"><strong class="choice-label">${esc(c.label)}</strong><span class="choice-hint">${esc(c.hint || '')}</span><span class="choice-effects">${effectsHtml(c.effects)}</span></span>
          <span class="choice-arrow" aria-hidden="true">→</span>
        </button>`).join('')}
      </div>
      <footer class="event-foot"><span>更漏已停 · 整个夜港都在等你开口</span><span>决定之后，本更才起钟</span></footer>
    </article>
  </div>`;
}

// ── 更账 ────────────────────────────────────────────────────────────────

export function reportModalHtml(state, rep) {
  if (!rep) return '';
  const watch = state.watch;
  const next = watch >= WATCH_META.length;
  const resCells = RESOURCE_ORDER.map((k) => {
    const d = RESOURCES[k]; const dv = rep.resourceDelta?.[k] || 0;
    return `<div class="ledger-res ${Math.abs(dv) < 0.01 ? 'is-flat' : ''}" style="--c:${d.color}"><span class="lr-glyph">${d.glyph}</span><span class="lr-name">${d.name}</span><span class="lr-delta">${signed(dv, 1)}</span><small>现有 ${fmtNum(state.resources[k])}</small></div>`;
  }).join('');
  const trustCells = FACTION_ORDER.map((id) => {
    const dv = rep.trustDelta?.[id] || 0;
    return `<span class="delta-chip ${dv > 0 ? 'good' : dv < 0 ? 'bad' : 'flat'}" style="--fc:${FACTIONS[id].color}"><i>${FACTIONS[id].glyph}</i>${FACTIONS[id].short} <b>${signed(dv)}</b></span>`;
  }).join('');
  const meterCells = [
    ['net', '镜域舆情'], ['street', '街面灯势'], ['leverage', '暗账'],
  ].map(([k, label]) => {
    const dv = rep.meterDelta?.[k] || 0;
    return `<div class="ledger-meter"><span>${label}</span><b>${signed(dv)}</b><small>${fmtNum(state.meters[k], 1)}</small></div>`;
  }).join('');
  const stats = [
    ['建成', rep.stats?.builtDelta || 0], ['击杀', rep.stats?.killsDelta || 0], ['战损', rep.stats?.lossesDelta || 0],
    ['商约结清', rep.stats?.contractsDoneDelta || 0], ['街区接管', rep.stats?.districtsCapturedDelta || 0], ['灯网新增', rep.stats?.sitesClaimedDelta || 0],
  ];
  return `<div class="modal-backdrop report-backdrop" data-modal="report" id="report-modal">
    <article class="report-card" role="dialog" aria-modal="true" aria-label="更账：第 ${watch} 更">
      <header class="report-head">
        <div class="report-head-left"><div class="mini-kicker">NIGHT LEDGER / 夜账 · 第 ${watch} 更</div><h1>${esc(rep.watchName || WATCH_META[watch - 1].name)}</h1><p>${rep.early ? '你在更漏走完前主动落了更。' : '更漏走尽，夜港把这个更次的账摊在了灯下。'}</p></div>
        <div class="report-seal"><span>账</span><small>${watch} / 7</small></div>
      </header>
      <div class="report-body">
        ${rep.eventTitle ? `<div class="report-event"><span class="mini-kicker">本更决断 · ${esc(rep.eventTitle)}</span><p><b>${esc(rep.eventChoice || '')}</b>　${esc(rep.eventOutcome || '')}</p></div>` : ''}
        <section class="report-block"><div class="rb-head"><span>入账</span><small>较本更开场</small></div><div class="ledger-res-grid">${resCells}</div></section>
        <div class="report-cols">
          <section class="report-block"><div class="rb-head"><span>五方信任</span><small>${rep.popDelta >= 0 ? '人口 +' + rep.popDelta : '人口 ' + rep.popDelta} · 现 ${rep.pop}/${rep.popCap}</small></div><div class="delta-chips">${trustCells}</div></section>
          <section class="report-block"><div class="rb-head"><span>灯势</span><small>镜域 / 街面 / 暗账</small></div><div class="ledger-meters">${meterCells}</div></section>
        </div>
        <div class="report-cols">
          <section class="report-block"><div class="rb-head"><span>这一更记下的</span><small>${rep.highlights?.length || 0} 条电波</small></div>${rep.lines?.length ? `<ul class="report-lines">${rep.lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>` : '<p class="report-quiet">这一更没有审计、没有逾期，灯也没有灭。</p>'}
            ${rep.highlights?.length ? `<ul class="report-highlights">${rep.highlights.slice(0, 4).map((h) => `<li>${esc(h)}</li>`).join('')}</ul>` : ''}</section>
          <section class="report-block"><div class="rb-head"><span>灯下的动静</span><small>本更累计</small></div><div class="report-stat-grid">${stats.map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('')}<div><span>灯网站点</span><b>${rep.sites}</b></div><div><span>己方街区</span><b>${rep.districts}/5</b></div></div></section>
        </div>
      </div>
      <footer class="report-foot"><span>${next ? '这一夜走完了。长庚号已经抵轨——点灯，去听最后一声更漏。' : '更账已入《夜账》。下一更的难事，已经在门外等着。'}</span><button class="btn btn-primary" data-action="advance-watch">${next ? '迎接启明 · 看终局' : `进入 ${esc(WATCH_META[watch]?.name || '下一更')}`} <span aria-hidden="true">→</span></button></footer>
    </article>
  </div>`;
}

// ── 终局 ────────────────────────────────────────────────────────────────

export function endingScreenHtml(state, ending, ledger = []) {
  if (!ending) return '';
  const col = ENDING_COLOR[ending.id] || '#7bf5df';
  const glyph = ENDING_GLYPH[ending.id] || '灯';
  const got = new Set(ledger || []);
  got.add(ending.id);
  const prog = endingProgress(state);
  const avg = prog.avgTrust;
  const stats = [
    ['存活至', `第 ${state.ended?.watch || state.watch} 更`],
    ['五方均信', fmtNum(avg, 1)],
    ['镜域舆情', fmtNum(state.meters.net)],
    ['街面灯势', fmtNum(state.meters.street)],
    ['暗账', fmtNum(state.meters.leverage)],
    ['灯网站点', `${prog.sites} / 12`],
    ['街区控制', `${prog.captured} / 5`],
    ['常住人口', String(state.pop)],
    ['商约结清', String(state.stats.contractsDone || 0)],
    ['击杀 / 战损', `${state.stats.kills || 0} / ${state.stats.losses || 0}`],
    ['已研科技', String(state.tech.unlocked.length)],
    ['用时', `${Math.max(1, Math.round((state.elapsed || 0) / 60))} 分钟`],
  ];
  return `<div class="ending-inner" data-ending="${esc(ending.id)}" style="--ec:${col}">
    <header class="ending-top">
      <div class="ending-brand"><span class="brand-seal">灯</span><div><strong>紫垓 <i>·</i> 环外长夜</strong><small>ZIGAI / THE OUTER NIGHT · 终局</small></div></div>
      <div class="ending-top-meta"><span>灯历四十一年 · 长夜季终</span><span class="ledger-dot"></span><span>灯谱 ${got.size} / 8</span></div>
    </header>
    <main class="ending-main">
      <div class="ending-kicker"><span class="ek-line"></span><span>${esc(ending.kicker || '终局')} · ${esc(ending.en || '')}</span></div>
      <div class="ending-title-row">
        <div class="ending-stamp" aria-hidden="true"><span>${glyph}</span><i>${esc(ending.tone || '终')}</i></div>
        <div><h1>${esc(ending.title)}</h1><div class="ending-en">${esc(ending.en || '')}</div></div>
      </div>
      <p class="ending-summary">${esc(ending.summary || '')}</p>
      <div class="ending-grid">
        <div class="ending-epilogue">
          ${(ending.epilogue || []).map((p) => `<p>${esc(p)}</p>`).join('')}
          ${ending.quote ? `<blockquote class="ending-quote"><span>“</span><p>${esc(String(ending.quote.text || '').replace(/^[“”"]+|[“”"]+$/g, ''))}</p><cite>—— ${esc(ending.quote.by || '')}</cite></blockquote>` : ''}
        </div>
        <aside class="ending-aside">
          <div class="ending-verdict"><span class="mini-kicker">THE VERDICT / 长夜判词</span><h3>${esc(ending.tone || '')}</h3><p>${esc(state.ended?.reason || '')}</p></div>
          <div class="ending-stats">${stats.map(([k, v]) => `<div class="es-row"><span>${k}</span><b>${esc(v)}</b></div>`).join('')}</div>
          <div class="ending-ledger"><div class="mini-kicker">灯谱 · 八种终局</div><div class="ending-ledger-list">${ENDINGS.map((e) => `<span class="el-item ${got.has(e.id) ? 'is-got' : ''} ${e.id === ending.id ? 'is-now' : ''}" title="${esc(e.title)}"><i>${ENDING_GLYPH[e.id] || '灯'}</i>${esc(e.title)}</span>`).join('')}</div></div>
        </aside>
      </div>
    </main>
    <footer class="ending-actions">
      <div class="ending-actions-note"><span class="mini-kicker">THE NIGHT IS OVER — FOR NOW</span><p>灯谱已记下这一夜。换一种来处、换几条灯契，长夜会有另一种清晨。</p></div>
      <div class="ending-btns">
        <button class="btn btn-ghost" data-action="ending-title">回到标题</button>
        <button class="btn btn-ghost" data-action="ending-codex">翻开图志</button>
        <button class="btn btn-primary" data-action="ending-new">再掌一回灯 <span aria-hidden="true">→</span></button>
      </div>
    </footer>
  </div>`;
}

// ── 菜单 / 确认 ─────────────────────────────────────────────────────────

export function menuModalHtml(state, audioOn = false) {
  const watch = state ? WATCH_META[state.watch - 1] : null;
  return `<div class="modal-backdrop menu-backdrop" data-modal="menu" id="menu-modal">
    <article class="menu-card" role="dialog" aria-modal="true" aria-label="菜单">
      <header class="menu-head"><div><span class="mini-kicker">PAUSE / 夜港小憩</span><h2>长夜还在走</h2></div><button class="icon-btn modal-close" data-action="close-modal" aria-label="关闭菜单">✕</button></header>
      <div class="menu-now"><span class="menu-pulse"></span><div><strong>${state ? esc(watch?.name || '') : ''}</strong><small>${state ? `${clockStr(Math.max(0, state.watchDuration - state.watchTime))} 后落更 · 第 ${state.watch} / 7 更` : ''}</small></div></div>
      <div class="menu-grid">
        <button class="menu-item" data-action="close-modal"><span class="mi-glyph">灯</span><span><b>继续掌灯</b><small>回到夜港沙盘（Esc）</small></span><i>→</i></button>
        <button class="menu-item" data-action="menu-codex"><span class="mi-glyph">志</span><span><b>夜港图志</b><small>八卷、人物、词条与灯谱</small></span><i>→</i></button>
        <button class="menu-item" data-action="menu-how"><span class="mi-glyph">读</span><span><b>掌灯须知</b><small>操作、规则与头三更建议</small></span><i>→</i></button>
        <button class="menu-item" data-action="menu-sound"><span class="mi-glyph">声</span><span><b>声景 <span data-sound-label>${audioOn ? '开' : '关'}</span></b><small>程序化低频与夜港环境声</small></span><i>→</i></button>
        <button class="menu-item" data-action="menu-save-title"><span class="mi-glyph">存</span><span><b>保存并回标题</b><small>当前进度写入本机，可稍后续玩</small></span><i>→</i></button>
        <button class="menu-item is-danger" data-action="menu-new"><span class="mi-glyph">重</span><span><b>重开这一局</b><small>覆盖当前存档，另选一种来处</small></span><i>→</i></button>
      </div>
      <footer class="menu-foot"><span>进度自动保存在本机浏览器（localStorage）。</span><span>ZIGAI · 长夜季</span></footer>
    </article>
  </div>`;
}

export function confirmModalHtml(ui) {
  const c = ui.confirm || {};
  return `<div class="modal-backdrop confirm-backdrop" data-modal="confirm" id="confirm-modal">
    <article class="confirm-card" role="dialog" aria-modal="true" aria-label="${esc(c.title || '确认')}">
      <div class="confirm-glyph">${esc(c.glyph || '灯')}</div>
      <div class="mini-kicker">${esc(c.kicker || 'BEFORE YOU TURN THE KEY')}</div>
      <h2>${esc(c.title || '确认')}</h2>
      <p>${esc(c.body || '')}</p>
      <div class="confirm-actions"><button class="btn btn-ghost" data-action="confirm-no">${esc(c.cancel || '再想想')}</button><button class="btn btn-primary" data-action="confirm-yes">${esc(c.label || '确认')}</button></div>
    </article>
  </div>`;
}

// ── 余垓天图 ─────────────────────────────────────────────────────────────

export function starShellHtml() {
  return `<div class="modal-backdrop star-backdrop" data-modal="star" id="star-overlay">
    <article class="star-shell" role="dialog" aria-modal="true" aria-label="余垓天图">
      <header class="star-head">
        <div class="star-brand"><span class="star-seal">星</span><div><span class="mini-kicker">AFTERVERGE CHART / 4X</span><h2>余垓天图</h2></div></div>
        <div class="star-head-meta" id="star-head-meta"></div>
        <button class="icon-btn star-close" data-action="close-star" aria-label="关闭星图">✕</button>
      </header>
      <div class="star-main">
        <div class="star-map-wrap">
          <canvas id="star-canvas" tabindex="0" aria-label="余垓带 3D 星图：紫垓、弦月与十二处站点。点击光点选择站点"></canvas>
          <div class="star-map-fallback" id="star-map-fallback" hidden><span>星图信号弱</span><small>3D 星图未点亮；右侧站点列表仍可操作。</small></div>
          <div class="star-map-title"><span>余垓天图</span><small>AFTERVERGE BELT · 12 SIGNALS</small></div>
          <div class="star-map-legend">${starLegendHtml()}</div>
          <div class="star-map-hint"><span class="mouse-dot"></span>点击星点选择站点 · 详情与远征操作在右侧</div>
        </div>
        <aside class="star-side" id="star-side"></aside>
      </div>
      <footer class="star-foot"><span>灯网每接入一处，站点产出持续入库；对手也在抢标。</span><span>按 <kbd>M</kbd> / <kbd>Esc</kbd> 或点击窗外收起天图（沙盘不会暂停）</span></footer>
    </article>
  </div>`;
}

export function starMetaInner(state) {
  const active = activeExpeditions(state);
  const slots = expeditionSlots(state);
  const surveyed = Object.values(state.sites).filter((s) => s.surveyed).length;
  const owned = Object.values(state.sites).filter((s) => s.owner === 'player').length;
  const res = ['ice', 'ore', 'he3', 'lumen', 'compute'].map((k) => `<span class="star-res" title="${RESOURCES[k].name}"><i style="--c:${RESOURCES[k].color}">${RESOURCES[k].glyph}</i><b>${fmtNum(state.resources[k])}</b></span>`).join('');
  return `<div class="star-res-strip">${res}</div><div class="star-chips"><span class="star-chip">远征队 <b>${active}/${slots}</b></span><span class="star-chip">已测绘 <b>${surveyed}/12</b></span><span class="star-chip">灯网 <b>${owned}</b></span><span class="star-chip">第 ${state.watch}/7 更</span></div>`;
}

function siteStatusText(def, s) {
  if (s.owner === 'player') return '灯网';
  if (s.owner) return siteOwnerLabel(s.owner);
  if (!s.surveyed) return '未测绘';
  if (s.action) return s.action.type === 'survey' ? '测绘中' : s.action.type === 'claim' ? '设标中' : '让渡中';
  return '无主';
}

export function starListHtml(state, selectedId) {
  const rows = SITES.filter((d) => state.sites[d.id]?.revealed).map((d) => {
    const s = state.sites[d.id];
    const ownerCol = s.owner === 'player' ? '#7bf5df' : s.owner ? (FACTIONS[s.owner]?.color || '#b7a8c7') : '#8e7fa0';
    const prog = s.action ? (s.action.type === 'survey' ? 50 : 100 * (1 - s.action.remaining / s.action.total)) : null;
    return `<button class="star-site-btn ${selectedId === d.id ? 'is-active' : ''} ${s.owner === 'player' ? 'is-mine' : ''}" data-action="star-select" data-site="${d.id}" style="--oc:${ownerCol}">
      <span class="ss-glyph">${SITE_KIND_GLYPH[d.kind] || '点'}</span>
      <span class="ss-main"><strong>${esc(d.name)}</strong><small>${esc(d.kind)} · T${d.tier}</small></span>
      <span class="ss-right">${s.action ? `<span class="ss-prog"><i style="width:${Math.max(4, Math.min(100, prog || 0))}%"></i></span>` : ''}<span class="ss-owner" style="color:${ownerCol}">${esc(siteStatusText(d, s))}</span></span>
    </button>`;
  }).join('');
  const hidden = SITES.filter((d) => !state.sites[d.id]?.revealed).length;
  return `<div class="star-list-head"><span class="mini-kicker">SIGNALS / 站点</span><span>${SITES.length - hidden}/12 已探明</span></div>
    <div class="star-site-list">${rows}${hidden ? `<div class="star-fog-row"><span class="sf-glyph">?</span><span><b>尘影里还有 ${hidden} 处信号</b><small>继续测绘，或在三更后等尘影散开；深垓三站需「深空测绘」。</small></span></div>` : ''}</div>`;
}

export function starDetailHtml(state, siteId) {
  const def = SITE_BY_ID[siteId] || SITES[0];
  const s = state.sites[def.id];
  const slots = expeditionSlots(state);
  const active = activeExpeditions(state);
  const hasSlot = active < slots;
  const ownerF = s.owner && s.owner !== 'player' ? FACTIONS[s.owner] : null;
  const actionLabel = s.action ? (ACTION_LABEL[s.action.type] || '远征中') : '';
  const time = s.action ? Math.ceil(s.action.remaining) : 0;
  const pct = s.action ? Math.round(100 * (1 - s.action.remaining / s.action.total)) : 0;
  const needAttr = (cost) => esc(JSON.stringify(cost || {}));
  let actionBlock = '';
  if (s.owner === 'player') {
    actionBlock = `<div class="sd-owned"><span class="sd-owned-dot"></span><div><strong>已接入灯网</strong><p>${esc(def.yieldText)} 持续入库。这里是归灯席在余垓带的一盏灯。</p></div></div>`;
  } else if (s.action) {
    actionBlock = `<div class="sd-action">
      <div class="sd-action-head"><span class="sd-action-label">${esc(actionLabel)}</span><b data-star-live="action-text">${time} 秒</b></div>
      <div class="sd-progress"><i data-star-live="action-fill" style="width:${pct}%"></i></div>
      <p>远征队正在路上。${s.action.type !== 'survey' ? '对手的设标进度也在走——别让它先到 100%。' : '完成后才会知道这里的真实产出。'}</p>
      <button class="btn btn-sm btn-ghost" data-action="site-cancel" data-site="${def.id}">召回远征队（不退资源）</button>
    </div>`;
  } else if (!s.surveyed) {
    const can = hasSlot && Object.entries(def.surveyCost).every(([k, v]) => state.resources[k] >= v);
    actionBlock = `<div class="sd-action">
      <div class="sd-action-head"><span class="sd-action-label">先测绘，才知道往哪儿落钉</span><b>${def.surveyTime} 秒</b></div>
      <div class="sd-cost-row"><span>测绘成本</span>${costChips(def.surveyCost)}<span>占 1 支远征队</span></div>
      <button class="btn btn-primary btn-block" data-action="site-survey" data-site="${def.id}" data-star-need="${needAttr(def.surveyCost)}" data-star-slot="1" ${can ? '' : 'disabled'}>发射测绘探针 <span aria-hidden="true">→</span></button>
      ${!hasSlot ? `<p class="sd-warn">远征泊位已满（${active}/${slots}）。建一座远航埠可 +1 泊位。</p>` : ''}
    </div>`;
  } else if (!s.owner) {
    const can = hasSlot && Object.entries(def.claimCost).every(([k, v]) => state.resources[k] >= v);
    actionBlock = `<div class="sd-race">
      <div class="sd-race-head"><span class="mini-kicker">RACE / 设标竞速</span><span class="sd-race-who">${esc(FACTIONS[def.rival]?.name || '对手')} 也在抢这处</span></div>
      <div class="sd-prog-row"><span>归灯席设标</span><div class="sd-progress"><i data-star-live="claim-fill" style="width:${s.claim || 0}%"></i></div><b data-star-live="claim-text">${Math.round(s.claim || 0)}%</b></div>
      <div class="sd-prog-row rival"><span>${esc(FACTIONS[def.rival]?.short || '对手')}设标</span><div class="sd-progress"><i data-star-live="rival-fill" style="width:${Math.round(s.rivalClaim || 0)}%"></i></div><b data-star-live="rival-text">${Math.round(s.rivalClaim || 0)}%</b></div>
      <div class="sd-action-head"><span class="sd-action-label">抢先钉下信标</span><b>${Math.max(8, Math.round(def.claimTime * (state.tech.unlocked.includes('deep_survey') ? 0.8 : 1)))} 秒</b></div>
      <div class="sd-cost-row"><span>设标成本</span>${costChips(def.claimCost)}<span>占 1 支远征队</span></div>
      <button class="btn btn-primary btn-block" data-action="site-claim" data-site="${def.id}" data-star-need="${needAttr(def.claimCost)}" data-star-slot="1" ${can ? '' : 'disabled'}>设立信标 · 与${esc(FACTIONS[def.rival]?.short || '对手')}竞速 <span aria-hidden="true">→</span></button>
      ${!hasSlot ? `<p class="sd-warn">远征泊位已满（${active}/${slots}）。建一座远航埠可 +1 泊位。</p>` : ''}
      <p class="sd-hint">先到 100% 者得。若对手先满，这处站点会归它；之后仍可在信任足够时缔约接管。</p>
    </div>`;
  } else if (ownerF) {
    const trust = state.trust[def.owner] || 0;
    const canTrust = trust >= 55;
    const can = hasSlot && canTrust && Object.entries(def.transferCost).every(([k, v]) => state.resources[k] >= v);
    actionBlock = `<div class="sd-owner-box" style="--fc:${ownerF.color}">
      <div class="sd-owner-top"><span class="sdo-glyph">${ownerF.glyph}</span><div><strong>现属 ${esc(ownerF.name)}</strong><small>${esc(ownerF.leader)} · ${esc(ownerF.leaderTitle)}</small></div></div>
      <div class="sd-trust-row"><span>该方信任</span><b style="color:${ownerF.color}">${Math.round(trust)}</b><span>/ 55（缔约门槛）</span></div>
      <p>${canTrust ? '对方愿意坐下来谈。递交让渡函，把这处站点接进归灯席的灯网——会让该方信任 −4。' : `信任还不到 55。先通过商约、环务令或事件把这层关系养起来；也可以等以后再说。`}</p>
      <div class="sd-cost-row"><span>接管成本</span>${costChips(def.transferCost)}<span>${Math.max(10, Math.round(def.claimTime * 0.7))} 秒</span></div>
      <button class="btn btn-primary btn-block" data-action="site-transfer" data-site="${def.id}" data-star-need="${needAttr(def.transferCost)}" data-star-slot="1" data-star-locked="${canTrust ? '0' : '1'}" ${can ? '' : 'disabled'}>${canTrust ? `递交让渡函 · 缔约接管` : `信任 ${Math.round(trust)} / 55 · 尚不能缔约`} <span aria-hidden="true">→</span></button>
      ${!hasSlot ? `<p class="sd-warn">远征泊位已满（${active}/${slots}）。</p>` : ''}
    </div>`;
  }
  return `<div class="star-detail-head">
      <div class="sd-kicker"><span class="sd-kind">${esc(def.kind)}</span><span class="sd-tier">${esc(SITE_TIERS[def.tier]?.name || '')} · T${def.tier}</span><span class="sd-owner-chip" style="--oc:${s.owner === 'player' ? '#7bf5df' : s.owner ? FACTIONS[s.owner]?.color : '#8e7fa0'}">${esc(siteOwnerLabel(s.owner))}</span></div>
      <h2>${esc(def.name)}</h2><div class="sd-en">${esc(def.en)}</div>
      <p class="sd-tagline">${esc(def.tagline)}</p>
    </div>
    ${state.sites[def.id]?.surveyed ? `<div class="sd-body">
      <div class="sd-lore">${(def.lore || []).map((p) => `<p>${esc(p)}</p>`).join('')}</div>
      <div class="sd-yield"><span class="mini-kicker">LAMP YIELD / 入网后每秒钟</span><b>${esc(def.yieldText)}</b></div>
      <div class="sd-notes"><span>${esc(def.rival ? `主要竞争者：${FACTIONS[def.rival]?.name}` : '无人竞争')}</span><span>${esc(def.claimTime)} 秒可设标</span></div>
      ${actionBlock}
    </div>` : `<div class="sd-unscanned">
      <div class="sd-unscanned-art"><span>?</span></div>
      <h3>信号模糊</h3>
      <p>${esc(def.lore?.[0] || def.tagline)}</p>
      <p class="sd-hint">派一支测绘探针，才能确认资源、对手与设标条件。测绘完成后，竞争者也会立刻开始抢标。</p>
      ${actionBlock}
    </div>`}`;
}

export function starSideHtml(state, selectedId) {
  const id = selectedId && state.sites[selectedId]?.revealed ? selectedId : (SITES.find((d) => state.sites[d.id]?.revealed)?.id || 'shuangji');
  return starListHtml(state, id) + `<div class="star-detail" id="star-detail">${starDetailHtml(state, id)}</div>`;
}

export function endingById(id) { return ENDINGS.find((e) => e.id === id) || ENDINGS[0]; }
