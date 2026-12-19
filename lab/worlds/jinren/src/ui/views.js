// 金稔纪 · 万穗长明 — 主屏 DOM 渲染（纯字符串；事件由 main.js 代理）
// 左侧：岁计；右侧：本候行止（田垄 / 灯下 / 墟市 / 乡情）；顶部、移动端 HUD、3D 地名钉。

import {
  WORLD, TURN_META, TURN_BY_NO, SEASON_BY_ID, SEASONS, CROPS, CROP_ORDER,
  FIELDS, FIELD_BY_ID, PEOPLE, BOND_ORDER, FACTIONS, FACTION_ORDER, PLACES, GAME,
  HEART_ACTIONS, HEART_BY_ID, WEATHER,
} from '../content/world.js';
import { icon, weatherIcon } from './icons.js';
import { esc, num, scalePct, toneClass, clampText } from './format.js';

const STATUS_LABEL = {
  fallow: '休耕', growing: '生长中', ripe: '待开镰',
};

const TAB_DEFS = [
  { id: 'fields', label: '田垄', icon: 'grain', hint: '耕种与收成' },
  { id: 'heart', label: '灯下', icon: 'lantern', hint: '陪人坐一会儿' },
  { id: 'market', label: '墟市', icon: 'scales', hint: '粮价、粮契与借还' },
  { id: 'society', label: '乡情', icon: 'users', hint: '家灶、五席与边务' },
];

export const TABS = TAB_DEFS;

export function currentPlaceName(placeId) {
  if (!placeId || placeId === 'overview') return '长明庄 · 全景';
  return PLACES.find((p) => p.id === placeId)?.name || '长明庄 · 全景';
}

export function renderScenePins() {
  return PLACES.map((p) => `
    <button class="scene-pin scene-pin--${p.id}" type="button" data-action="place" data-place="${p.id}" aria-label="去看看${esc(p.name)}">
      <span class="pin-dot">${esc(p.glyph)}</span>
      <span class="pin-label">${esc(p.short)}</span>
    </button>`).join('');
}

export function renderTopbar(app) {
  const soundOn = Boolean(app.soundOn);
  return `
    <div class="topbar-left">
      <div class="brand-mini">
        <span class="brand-seal" aria-hidden="true">稔</span>
        <span class="brand-mini-text"><strong>金稔纪</strong><small>万穗长明</small></span>
      </div>
      <span class="topbar-divider" aria-hidden="true"></span>
      <span class="topbar-place">长明庄 <i>·</i> ${esc(WORLD.calendar)}</span>
    </div>
    <div class="topbar-tools">
      <button class="tb-btn" type="button" data-action="open-codex" aria-label="打开图志">${icon('book')}<span>图志</span></button>
      <button class="tb-btn" type="button" data-action="open-journal" aria-label="打开手记">${icon('scroll')}<span>手记</span></button>
      <button class="tb-btn tb-sound ${soundOn ? 'is-on' : ''}" type="button" data-action="toggle-sound" aria-label="${soundOn ? '关闭声景' : '打开声景'}" aria-pressed="${soundOn}">${icon(soundOn ? 'volume' : 'mute')}<span>${soundOn ? '声景 开' : '声景 关'}</span></button>
      <button class="tb-btn tb-menu" type="button" data-action="open-menu" aria-label="打开菜单">${icon('menu')}<span>菜单</span></button>
    </div>`;
}

export function renderLeftRail(state, d) {
  const meta = d.meta;
  const season = SEASON_BY_ID[meta.seasonId];
  const weather = d.weather;
  const nextWeather = d.nextMeta ? WEATHER[d.nextMeta.weather] : null;
  const totalGrain = d.totalGrain;
  const b = d.bands;

  const pipHtml = TURN_META.map((t) => {
    const s = SEASON_BY_ID[t.seasonId];
    const cls = [
      t.turn === state.turn ? 'is-current' : '',
      t.turn < state.turn ? 'is-past' : '',
      `season-${s.id}`,
    ].filter(Boolean).join(' ');
    return `<li class="${cls}" title="${esc(t.ord)} · ${esc(t.name)}"><span>${t.turn === state.turn ? t.turn : ''}</span></li>`;
  }).join('');

  const mainMeters = [
    { key: 'house', label: '家火', icon: 'flame', value: state.family, band: b.house },
    { key: 'reputation', label: '乡望', icon: 'mountain', value: state.reputation, band: b.reputation },
    { key: 'border', label: '边靖', icon: 'shield', value: state.border.peace, band: b.border },
    { key: 'village', label: '乡暖', icon: 'heart', value: state.village, band: b.village },
  ];

  return `
    <div class="rail-head">
      <div>
        <p class="eyebrow">长明灶 · 岁计</p>
        <h2 class="rail-title">${esc(meta.ord)} <span>·</span> ${esc(meta.name)}</h2>
      </div>
      <div class="seal seal-round" title="值年穗守">穗<br>守</div>
    </div>
    <p class="rail-sub">${esc(WORLD.calendar)} · ${esc(season.name)}季 <span>·</span> ${esc(meta.sub)}</p>

    <div class="weather-row">
      <span class="weather-glyph">${weatherIcon(weather.glyph)}</span>
      <div class="weather-copy">
        <strong>${esc(weather.name)} <span>${weather.temp}°C</span></strong>
        <p>${esc(weather.desc)}</p>
      </div>
      <div class="weather-next">
        <span>下一候</span>
        <b>${nextWeather ? esc(nextWeather.name) : '岁终'}</b>
      </div>
    </div>

    <ol class="year-pips" aria-label="十二候进度：现在是${esc(meta.ord)}">${pipHtml}</ol>
    <div class="season-ticks" aria-hidden="true"><span>醒禾</span><span>长穗</span><span>金潮</span><span>藏雪</span></div>

    <div class="treasury-row">
      <div class="treasury-cell">
        <span class="micro-label">${icon('grain')} 仓廪</span>
        <strong>${num(totalGrain)}<small> 担</small></strong>
      </div>
      <div class="treasury-cell">
        <span class="micro-label">${icon('coin')} 穗券</span>
        <strong>${num(state.cash)}<small> 券</small></strong>
      </div>
      <div class="treasury-cell treasury-cell--debt">
        <span class="micro-label">${icon('scales')} 欠债</span>
        <strong>${num(state.debt)}<small> 券</small></strong>
      </div>
    </div>

    <div class="metric-grid">
      ${mainMeters.map((m) => `
        <div class="metric-tile">
          <div class="metric-top"><span class="micro-label">${icon(m.icon)} ${m.label}</span><span class="metric-band ${toneClass(m.band.tone)}">${esc(m.band.label)}</span></div>
          <div class="metric-value-row"><strong>${m.value}</strong><div class="meter"><i class="${toneClass(m.band.tone)}" style="width:${scalePct(m.value)}%"></i></div></div>
        </div>`).join('')}
    </div>

    <div class="slim-meters">
      <div class="slim-meter">
        <div class="slim-top"><span>${icon('scales')} 债压</span><span><b>${d.debtPressure}</b> · ${esc(b.debt.label)}</span></div>
        <div class="meter meter--slim"><i class="${toneClass(b.debt.tone)}" style="width:${scalePct(d.debtPressure)}%"></i></div>
      </div>
      <div class="slim-meter">
        <div class="slim-top"><span>${icon('spark')} 金潮风险</span><span><b>${state.macro.crisisRisk}</b> · ${esc(b.risk.label)}</span></div>
        <div class="meter meter--slim meter--threshold" style="--threshold:${GAME.crisisThreshold}%"><i class="${toneClass(b.risk.tone)}" style="width:${scalePct(state.macro.crisisRisk)}%"></i><em title="变盘线 ${GAME.crisisThreshold}"></em></div>
      </div>
    </div>

    <div class="rail-store">
      <div class="store-row store-row--crops">
        ${CROP_ORDER.map((id) => `<span class="store-chip" title="${esc(CROPS[id].name)}"><i style="background:${CROPS[id].color}">${esc(CROPS[id].glyph)}</i><b>${num(state.inventory[id])}</b></span>`).join('')}
      </div>
      <div class="store-row store-row--supplies">
        <span>${icon('drop')} 水筹 <b>${state.waterShares}</b></span>
        <span>${icon('leaf')} 灶肥 <b>${state.fertilizer}</b></span>
        <span>${icon('seed')} 百穗 <b>${state.oldSeed}</b> 升</span>
        <span>${icon('spark')} 九号 <b>${state.newSeed}</b> 升</span>
      </div>
    </div>

    <div class="rail-foot">
      <button class="text-link" type="button" data-action="tab" data-tab="society">${icon('users')} 家灶与五席</button>
      <button class="text-link" type="button" data-action="open-help">${icon('help')} 农事手册</button>
    </div>`;
}

export function renderMobileHud(state, d) {
  return `
    <span class="mh-item">${icon('grain')} 仓 <b>${num(d.totalGrain)}</b>担</span>
    <span class="mh-item">${icon('coin')} <b>${num(state.cash)}</b>券</span>
    <span class="mh-item">${icon('flame')} 家火 <b>${state.family}</b></span>
    <span class="mh-item">${icon('shield')} 边靖 <b>${state.border.peace}</b></span>
    <span class="mh-item">${icon('spark')} 金潮 <b>${state.macro.crisisRisk}</b></span>
    <span class="mh-item mh-weather">${weatherIcon(d.weather.glyph)} ${esc(d.meta.ord)} · ${esc(d.meta.name)}</span>`;
}

export function renderSceneBar(placeId, state) {
  const name = currentPlaceName(placeId);
  const hint = state?.border?.war
    ? '雾岭有火 · 拖动环绕 · 点田块'
    : '拖动环绕 · 滚轮缩放 · 点田块';
  const hasPlace = placeId && placeId !== 'overview';
  return `
    <button class="scene-place-btn" type="button" data-action="overview" title="回到长明庄全景">
      ${icon('map')} <span>${esc(name)}</span>
    </button>
    <button class="scene-info-btn" type="button" data-action="open-place" data-place="${esc(hasPlace ? placeId : '')}" title="${hasPlace ? '读一读这个地方' : '读长明庄舆图'}">${icon(hasPlace ? 'info' : 'book')}<span>${hasPlace ? '地点志' : '舆图'}</span></button>
    <span class="scene-hint">${esc(hint)}</span>`;
}

function renderNoticeStrip(d) {
  const warns = d.situations.warnings.slice(0, 2);
  if (!warns.length) return '';
  return `<div class="notice-strip" aria-live="polite">${warns.map((w) => `<span class="notice-chip ${toneClass(w.tone)}"><i></i>${esc(w.text)}</span>`).join('')}</div>`;
}

export function renderActionPanel(state, d, ui) {
  const tab = ui.tab || 'fields';
  const tabsHtml = TAB_DEFS.map((t) => `
    <button class="tab-btn ${tab === t.id ? 'is-active' : ''}" type="button" role="tab" aria-selected="${tab === t.id}" data-action="tab" data-tab="${t.id}" title="${esc(t.hint)}">
      ${icon(t.icon)}<span>${t.label}</span>${t.id === 'heart' && state.ap.heart > 0 ? '<i class="tab-dot"></i>' : ''}
    </button>`).join('');

  let body = '';
  if (tab === 'heart') body = renderHeartTab(state, d, ui);
  else if (tab === 'market') body = renderMarketTab(state, d, ui);
  else if (tab === 'society') body = renderSocietyTab(state, d, ui);
  else body = renderFieldsTab(state, d, ui);

  const left = state.ap.work + state.ap.heart;
  const meta = d.meta;
  return `
    <div class="panel-grip" aria-hidden="true"><span></span></div>
    <div class="panel-head">
      <div class="panel-head-copy">
        <p class="eyebrow">本候行止 <span class="dot">·</span> ${esc(meta.ord)}</p>
        <h2 class="panel-title">${esc(meta.name)}</h2>
      </div>
      <div class="ap-box" aria-label="本候工筹：${state.ap.work} 工，灯下 ${state.ap.heart} 灯">
        <div class="ap-line"><span class="ap-key">工</span>${[0, 1, 2].map((i) => `<i class="ap-pip ${i < state.ap.work ? 'is-on' : ''} ${state.border.war && i === 2 ? 'is-lost' : ''}"></i>`).join('')}<b>${state.ap.work}</b></div>
        <div class="ap-line"><span class="ap-key">灯</span><i class="ap-pip ap-pip--lamp ${state.ap.heart > 0 ? 'is-on' : ''}"></i><b>${state.ap.heart}</b></div>
      </div>
    </div>
    <div class="tabs" role="tablist" aria-label="本候行止分类">${tabsHtml}</div>
    ${renderNoticeStrip(d)}
    <div class="panel-body" id="panel-body" tabindex="-1">${body}</div>
    <div class="panel-foot">
      <div class="foot-copy">
        <strong>${left > 0 ? `还有 ${state.ap.work} 工 · ${state.ap.heart} 灯` : '本候安排妥当了'}</strong>
        <span>落灯后结算田垄、口粮与金潮</span>
      </div>
      <button class="btn btn-primary btn-end" type="button" data-action="end-turn">${icon('moon')} 落灯 · 入夜</button>
    </div>`;
}

// ———————————————————————— 田垄 ————————————————————————

function fieldStatusLabel(status) {
  return STATUS_LABEL[status] || status;
}

function seedLabel(field) {
  if (!field.crop) return '';
  if (field.crop === 'wheat') return field.seed === 'new' ? '金穗九号' : '百穗老种';
  return '买种';
}

function fieldActionsHtml(state, fv, work) {
  const { raw: f, def, crop, status, actions } = fv;
  const btns = [];
  const hasCrop = Boolean(f.crop);

  if (!hasCrop) {
    btns.push(`<button class="btn btn-primary btn-sm" type="button" data-action="open-sow" data-field="${def.id}" ${actions.sow.enabled ? '' : 'disabled'} title="${esc(actions.sow.reason || '')}">${icon('seed')} 选种播种</button>`);
  }
  if (status === 'ripe') {
    const y = num(fv.predictedYield);
    btns.push(`<button class="btn btn-primary btn-sm btn-harvest" type="button" data-action="harvest" data-field="${def.id}" ${actions.harvest.enabled ? '' : 'disabled'} title="${esc(actions.harvest.reason || '')}">${icon('grain')} 开镰 · 约 ${y} 担</button>`);
  }
  if (hasCrop && status === 'growing') {
    btns.push(`<button class="btn btn-ghost btn-sm" type="button" data-action="tend" data-field="${def.id}" ${actions.tend.enabled ? '' : 'disabled'} title="${esc(actions.tend.reason || '')}">${icon('leaf')} 巡田 +24</button>`);
  }
  if (hasCrop || status === 'fallow') {
    const fd = actions.fertilize;
    btns.push(`<button class="btn btn-ghost btn-sm" type="button" data-action="fertilize" data-field="${def.id}" ${fd.enabled ? '' : 'disabled'} title="${esc(fd.reason || '')}">${icon('spark')} 追肥</button>`);
  }
  const ir = actions.irrigateField;
  btns.push(`<button class="btn btn-ghost btn-sm" type="button" data-action="irrigateField" data-field="${def.id}" ${ir.enabled ? '' : 'disabled'} title="${esc(ir.reason || '')}">${icon('drop')} 单田补灌 · 3券</button>`);
  return btns.join('');
}

function fieldReasonLine(state, fv) {
  if (state.ended) return '这一年已经收尾了。';
  if (state.ap.work < 1) return '本候工筹用完了；落灯后进入下一候。';
  const a = fv.actions;
  const reasons = [];
  if (fv.raw.crop && fv.status === 'growing' && !a.tend.enabled && a.tend.reason) reasons.push(a.tend.reason);
  if (fv.status === 'ripe' && !a.harvest.enabled && a.harvest.reason) reasons.push(a.harvest.reason);
  if (fv.raw.crop && fv.status === 'growing' && !a.fertilize.enabled && a.fertilize.reason) reasons.push(a.fertilize.reason);
  if (!fv.raw.crop && !a.sow.enabled && a.sow.reason) reasons.push(a.sow.reason);
  return reasons[0] || '';
}

function renderFieldsTab(state, d, ui) {
  const gate = state._gate || null;
  // Gate action is derived in main and passed as state? We recompute cheaply from selectors via d? use exported helper instead.
  return `${renderGateCard(state)}${renderFieldList(state, d, ui)}`;
}

function renderGateCard(state) {
  const gate = getGateCard(state);
  return `
    <div class="gate-card ${gate.enabled ? '' : 'is-disabled'}">
      <div class="gate-icon">${icon('drop')}</div>
      <div class="gate-copy">
        <p class="eyebrow">云渠闸 · 全田轮灌</p>
        <strong>开闸放水 <span>全田墒情 +24 <i>（上堰 +27）</i></span></strong>
        <p>1 工 · 1 水筹 · ${GAME.canalFee} 券。还余 <b>${state.waterShares}</b> 筹水。</p>
      </div>
      <button class="btn btn-canal btn-sm" type="button" data-action="irrigateAll" ${gate.enabled ? '' : 'disabled'} title="${esc(gate.reason || '')}">${icon('drop')} 开闸</button>
    </div>`;
}

function getGateCard(state) {
  // 轻量重复判定（与 selectors.getGateAction 一致），避免 views 依赖可选参数。
  const work = state.ap?.work || 0;
  const dryish = state.fields.some((f) => f.moisture < 99);
  if (state.ended) return { enabled: false, reason: '这一年已经收尾了。' };
  if (work < 1) return { enabled: false, reason: '本候的工筹用完了。' };
  if (!dryish) return { enabled: false, reason: '全田墒情已足，不用开闸。' };
  if (state.waterShares < 1) return { enabled: false, reason: '水筹用完了，可在墟市买水，或单田补灌。' };
  if (state.cash < GAME.canalFee) return { enabled: false, reason: `开闸要 ${GAME.canalFee} 券，穗券不够。` };
  return { enabled: true, reason: null };
}

function renderFieldList(state, d, ui) {
  const selectedId = ui.selectedFieldId;
  const selected = d.fields.find((f) => f.raw.id === selectedId);
  return `
    <div class="field-intro">
      <span>${icon('grain')} 五块田 · 十七亩七分</span>
      <span>${state.turn >= 11 ? '霜已落下，收成在仓里了。' : state.turn === 10 ? '初霜在下一候 · 抓紧开镰' : '点田块或在 3D 里点田，展开田事'} </span>
    </div>
    <div class="field-list">
      ${d.fields.map((fv) => renderFieldCard(state, fv, selectedId === fv.raw.id)).join('')}
    </div>
    ${selected ? '' : `<p class="field-foot-hint">${icon('info')} 每块田有自己的脾气。选一块，看看土里缺什么。</p>`}
  `;
}

function renderFieldCard(state, fv, isSelected) {
  const { raw: f, def, crop, status } = fv;
  const progress = Math.round(f.progress);
  const waterGap = crop ? Math.max(0, crop.waterNeed - Math.min(100, f.moisture)) : 0;
  const dry = crop ? Math.min(100, f.moisture + d_weather_rain(state)) < crop.waterNeed : false;
  const mainLine = crop
    ? `${esc(crop.name)}${f.crop === 'wheat' ? ` · ${esc(seedLabel(f))}` : ''}`
    : '休耕 · 地力每候 +3';
  const subLine = crop
    ? (status === 'ripe'
      ? `已熟 · 预估 ${num(fv.predictedYield)} 担${f.ripeTurns > 0 ? `（晚收 ${Math.min(4, f.ripeTurns)} 候）` : ''}`
      : `本候约 +${num(fv.previewGrowth)}%${dry ? ' · 缺水' : ''}`)
    : `地力 ${Math.round(f.fertility)} · 墒情 ${Math.round(f.moisture)}`;

  return `
    <article class="field-card status-${status} ${isSelected ? 'is-selected' : ''}" data-field="${def.id}">
      <button class="field-head" type="button" data-action="select-field" data-field="${def.id}" aria-expanded="${isSelected}">
        <span class="field-glyph" style="--crop-color:${crop ? crop.color : def.accent}">${crop ? esc(crop.glyph) : '田'}</span>
        <span class="field-main">
          <span class="field-titleline">
            <strong>${esc(def.name)}</strong>
            <span class="field-area">${def.area} 亩</span>
            <span class="status-chip status-${status}">${fieldStatusLabel(status)}</span>
            ${f.fertility < 50 ? '<span class="status-chip status-thin">地薄</span>' : ''}
          </span>
          <span class="field-crop-line">${mainLine}<i>·</i>${subLine}</span>
          <span class="field-gauges">
            <span class="fg ${dry ? 'is-low' : ''}">${icon('drop')}墒 ${Math.round(f.moisture)}${crop ? `<i>/${crop.waterNeed}</i>` : ''}</span>
            <span class="fg">${icon('leaf')}肥 ${Math.round(f.fertility)}</span>
            <span class="fg ${f.care < 35 && crop ? 'is-low' : ''}">${icon('spark')}草 ${Math.round(f.care)}</span>
          </span>
          <span class="field-progress"><i style="width:${progress}%;background:${crop ? crop.color : '#c7b18a'}"></i></span>
        </span>
        <span class="field-chevron">${icon('chevronDown')}</span>
      </button>
      ${isSelected ? `
      <div class="field-detail">
        <p class="field-trait">${icon('spark')} <b>${esc(def.trait)}</b> ${esc(def.traitDesc)}</p>
        ${crop ? `
        <div class="yield-forecast">
          <span class="yf-label">${status === 'ripe' ? '现在开镰' : '按现在的地力预估'}</span>
          <strong>${num(fv.predictedYield)} <small>担</small></strong>
          <span class="yf-side">${status === 'ripe' ? `晚收会掉粒${f.ripeTurns ? `（已晚 ${Math.min(4, f.ripeTurns)} 候）` : ''}` : `进度 ${progress}% · ${waterGap > 0 ? `墒情差 ${Math.round(waterGap)}` : '墒情够'} · ${f.stress ? `旱计数 ${f.stress}` : '没受过旱'}`}</span>
        </div>` : `
        <div class="yield-forecast yield-forecast--empty">
          <span class="yf-label">种子在等一块田</span>
          <strong>${state.turn <= 3 ? '春播正当时' : state.turn <= 7 ? '还能赶一茬油葵 / 豆青' : '今年只能休耕养地'}</strong>
          <span class="yf-side">${crop ? '' : `地力 ${Math.round(f.fertility)} · 休耕每候 +3`}</span>
        </div>`}
        <div class="field-actions">${fieldActionsHtml(state, fv, state.ap.work)}</div>
        ${fieldReasonLine(state, fv) ? `<p class="field-reason">${esc(fieldReasonLine(state, fv))}</p>` : ''}
        ${status === 'ripe' && state.turn >= 10 ? `<p class="field-warning">${icon('info')} ${state.turn === 11 ? '初霜今夜落下：没收的庄稼会留在田里。' : '初霜在下一候：熟了的要赶紧收。'}</p>` : ''}
      </div>` : ''}
    </article>`;
}

function d_weather_rain(state) {
  const meta = TURN_BY_NO[state.turn];
  return WEATHER[meta.weather].rain;
}

// ———————————————————————— 灯下 ————————————————————————

export function bondInitial(name) {
  return (name || '?').slice(0, 1);
}

export function renderHeartTab(state, d, ui) {
  const avail = state.ap.heart > 0 && !state.ended;
  const familyActions = HEART_ACTIONS.filter((h) => h.kind === 'family');
  const publicActions = HEART_ACTIONS.filter((h) => h.kind === 'public');
  const card = (h) => {
    const p = h.person ? PEOPLE[h.person] : null;
    const glyph = p ? p.name.slice(0, 1) : h.id === 'council' ? '议' : '灯';
    const color = p ? p.color : h.id === 'council' ? '#9b6a37' : '#59734d';
    return `
      <button class="heart-card ${avail ? '' : 'is-disabled'}" type="button" data-action="heart" data-heart="${h.id}" ${avail ? '' : 'disabled'}>
        <span class="person-avatar" style="--avatar-color:${color}">${glyph}</span>
        <span class="heart-copy">
          <span class="heart-kicker">${esc(h.kicker)}</span>
          <strong>${esc(h.title)}</strong>
          <span class="heart-desc">${esc(h.desc)}</span>
          <span class="heart-hint">${esc(h.hint)}</span>
        </span>
        <span class="heart-go">${icon('chevronRight')}</span>
      </button>`;
  };
  return `
    <div class="heart-top">
      <p class="section-note">一候只有一盏灯。陪谁坐一会儿，或者去乡里听一场会。<b>家火每候自然 −3</b>，灯下能添柴。</p>
      <div class="bond-quick">
        ${BOND_ORDER.map((id) => `<span class="bq-item" title="${esc(PEOPLE[id].relation)} · ${esc(PEOPLE[id].name)}"><i style="background:${PEOPLE[id].color}"></i>${esc(PEOPLE[id].relation)} <b>${state.bonds[id]}</b></span>`).join('')}
      </div>
    </div>
    ${!avail ? `<div class="used-note">${icon('lantern')} 本候的灯已经点过了。灶火还在烧，下一候再坐坐。</div>` : ''}
    <h3 class="group-title"><span>灶边</span><i>陪家里人说说话</i></h3>
    <div class="heart-list">${familyActions.map(card).join('')}</div>
    <h3 class="group-title"><span>乡里</span><i>把耳朵借给长明庄</i></h3>
    <div class="heart-list">${publicActions.map(card).join('')}</div>
    <p class="tiny-foot">${icon('info')} 每候家火自然 −3；灯下陪家人、事件里的暖选择，会把火添回来。</p>`;
}

// ———————————————————————— 墟市 ————————————————————————

export function renderMarketTab(state, d, ui) {
  const b = d.bands;
  const risk = state.macro.crisisRisk;
  const riskPct = scalePct(risk);
  const crisis = state.macro.crisis;
  const atRisk = state.turn <= 7 && !crisis && !state.ended;
  const riskNote = crisis
    ? (crisis >= 2 ? '金潮已经深变盘；粮价跌到谷底，墟上还在收秤。' : '金潮已经轻轻变盘；粮价落了，日子还过得下去。')
    : state.turn > 7
      ? '第 8 候已经过去，金潮软着陆。'
      : `第 8 候前达到 ${GAME.crisisThreshold} 会变盘；现在 ${risk}，还差 ${Math.max(0, GAME.crisisThreshold - risk)} 点。第 1–7 候每候入夜 +3，共仓、听会、义仓、少签契都能降它。`;
  const forward = d.forwardPrice;
  const open = state.contracts.filter((c) => !c.settled);
  const openQty = open.reduce((s, c) => s + c.qty, 0);
  const marketQty = open.filter((c) => c.source === 'market').reduce((s, c) => s + c.qty, 0);
  const canSignTurn = state.turn <= 7 && !state.ended;

  return `
    <div class="market-hero">
      <div class="market-quote">
        <span class="micro-label">${icon('scales')} 金穗指数 · 今日</span>
        <strong>${num(state.macro.grainIndex, 1)}<small> / 100</small></strong>
        <span class="quote-sub">金穗麦 ${d.prices.wheat.sell} 券/担 <i>·</i> 买入 ${d.prices.wheat.buy}</span>
      </div>
      <div class="market-risk ${crisis ? 'is-crisis' : atRisk && risk >= 50 ? 'is-hot' : ''}">
        <div class="slim-top"><span>金潮风险</span><span><b>${risk}</b> · ${esc(b.risk.label)}</span></div>
        <div class="meter meter--threshold" style="--threshold:${GAME.crisisThreshold}%"><i class="${toneClass(b.risk.tone)}" style="width:${riskPct}%"></i><em></em></div>
        <p>${esc(riskNote)}</p>
      </div>
    </div>

    <section class="market-section">
      <div class="section-head"><h3>今日粮价</h3><span>仓里的粮 · 点一行买卖</span></div>
      <div class="price-table">
        ${CROP_ORDER.map((id) => {
          const c = CROPS[id];
          const stock = state.inventory[id] || 0;
          return `
            <button class="price-row" type="button" data-action="trade" data-crop="${id}" title="买卖${esc(c.name)}">
              <span class="crop-badge" style="background:${c.color}">${esc(c.glyph)}</span>
              <span class="price-name"><strong>${esc(c.name)}</strong><small>仓 ${num(stock)} 担</small></span>
              <span class="price-value"><strong>${d.prices[id].sell}</strong><small>券/担</small></span>
              <span class="price-buy">卖 / 买 ${icon('chevronRight')}</span>
            </button>`;
        }).join('')}
      </div>
    </section>

    <section class="market-section">
      <div class="section-head"><h3>青穗契 <span class="section-badge">第 9 候入夜交割</span></h3><span>先拿两成定金</span></div>
      <div class="contract-card">
        <div class="contract-info">
          <div><span class="micro-label">今日锁价（金穗麦）</span><strong>${forward != null ? `${forward} <small>券/担</small>` : '已封簿'}</strong></div>
          <div><span class="micro-label">定金</span><strong>20<small>%</small></strong></div>
          <div><span class="micro-label">已签</span><strong>${openQty}<small> 担</small></strong></div>
        </div>
        ${open.length ? `<div class="contract-list">${open.map((c) => `<div class="contract-item"><span>${c.qty} 担 @ ${c.price} 券</span><span>已领 ${c.advance} 券 · 第 ${c.dueTurn} 候</span></div>`).join('')}</div>` : ''}
        ${canSignTurn ? `
          <div class="contract-actions">
            ${[10, 20, 30].map((q) => {
              const remain = GAME.forwardMax - marketQty;
              const ok = q <= remain;
              return `<button class="btn btn-ghost btn-sm" type="button" data-action="open-forward-confirm" data-qty="${q}" ${ok ? '' : 'disabled'} title="${ok ? '' : `墟市最多签 ${GAME.forwardMax} 担；已签 ${marketQty} 担`}">签 ${q} 担</button>`;
            }).join('')}
          </div>
          <p class="tiny-note">${icon('info')} 每签 10 担，金潮风险 +2。到期不足部分按市价 ×1.08 补买；签契可能让你在变盘时保住价，也可能把风险推高。</p>` : `
          <p class="tiny-note">${state.turn === 9 ? '今日入夜交割。仓里的金穗麦先交；不足的按市价补。' : state.turn > 9 ? '青穗契已经交割完。' : '未到签契的时候。'}</p>`}
      </div>
    </section>

    <section class="market-section market-two-col">
      <div class="mini-card">
        <div class="section-head"><h3>青苗贷</h3><span>每候 1.5%</span></div>
        <div class="loan-top"><span>欠债 <b>${num(state.debt)}</b> 券</span><span>债压 <b>${d.debtPressure}</b> · ${esc(b.debt.label)}</span></div>
        <div class="meter meter--slim"><i class="${toneClass(b.debt.tone)}" style="width:${scalePct(d.debtPressure)}%"></i></div>
        <div class="loan-actions">
          <button class="btn btn-ghost btn-xs" type="button" data-action="borrow" data-amount="20" ${state.ended || state.debt + 20 > GAME.debtCap ? 'disabled' : ''}>借 20</button>
          <button class="btn btn-ghost btn-xs" type="button" data-action="borrow" data-amount="50" ${state.ended || state.debt + 50 > GAME.debtCap ? 'disabled' : ''}>借 50</button>
          <button class="btn btn-ghost btn-xs" type="button" data-action="repay" data-amount="10" ${state.cash < 10 || state.debt <= 0 ? 'disabled' : ''}>还 10</button>
          <button class="btn btn-ghost btn-xs" type="button" data-action="repay" data-amount="all" ${state.cash <= 0 || state.debt <= 0 ? 'disabled' : ''}>${state.cash < state.debt ? '还尽现钱' : '还清'}</button>
        </div>
        <p class="tiny-note">上限 ${GAME.debtCap} 券。债压 ≥ 72 会让人睡不着；≥ 100 会被金潮吞没。</p>
      </div>
      <div class="mini-card">
        <div class="section-head"><h3>农资铺</h3><span>现货</span></div>
        <div class="shop-lines">
          <span>百穗种 <b>${state.oldSeed}</b> 升</span><span>金穗九号 <b>${state.newSeed}</b> 升</span>
          <span>灶肥 <b>${state.fertilizer}</b></span><span>水筹 <b>${state.waterShares}</b></span>
        </div>
        <div class="loan-actions">
          <button class="btn btn-ghost btn-xs" type="button" data-action="buy-newseed" data-qty="4" ${state.cash < 7.2 ? 'disabled' : ''}>买 4 升新种 · 7.2券</button>
          <button class="btn btn-ghost btn-xs" type="button" data-action="buy-fert" data-qty="3" ${state.cash < 6 ? 'disabled' : ''}>买 3 灶肥 · 6券</button>
          <button class="btn btn-ghost btn-xs" type="button" data-action="buy-water" data-qty="1" ${state.cash < 8 ? 'disabled' : ''}>买 1 水筹 · 8券</button>
        </div>
        <p class="tiny-note">金穗九号 1.8 券/升；一块麦田约需 ceil(亩数) 升。百穗种只能靠留种与阿姐。</p>
      </div>
    </section>

    <section class="market-section">
      <div class="section-head"><h3>百灶义仓 <span class="section-badge">${num(state.macro.reserve)} 担</span></h3><span>给荒年留一口</span></div>
      <div class="reserve-card">
        <p>捐 <b>2 担金穗麦</b> 入义仓：乡望 +1 · 灶议 +1 · 乡暖 +1 · 金潮风险 −2。义仓 ≥ 16 担时，金潮变盘对乡暖的伤害减半。</p>
        <button class="btn btn-ghost btn-sm" type="button" data-action="donate" ${state.inventory.wheat < 2 || state.ended ? 'disabled' : ''}>${icon('heart')} 捐 2 担入义仓</button>
      </div>
    </section>
  `;
}

// ———————————————————————— 乡情 ————————————————————————

export function renderSocietyTab(state, d) {
  const b = d.bands;
  return `
    <section class="society-section">
      <div class="section-head"><h3>长明灶 · 六个人</h3><span>点一行看人物志</span></div>
      <div class="people-list">
        ${BOND_ORDER.map((id) => {
          const p = PEOPLE[id];
          return `
            <button class="people-row" type="button" data-action="open-dossier" data-kind="person" data-id="${id}">
              <span class="person-avatar person-avatar--sm" style="--avatar-color:${p.color}">${esc(p.name.slice(0, 1))}</span>
              <span class="people-copy"><strong>${esc(p.name)} <small>${esc(p.relation)} · ${esc(p.role)}</small></strong><span class="people-line">${esc(p.line)}</span></span>
              <span class="people-value"><b>${state.bonds[id]}</b><small>${esc(b.bonds[id].label)}</small><i class="bond-bar"><em class="${toneClass(b.bonds[id].tone)}" style="width:${scalePct(state.bonds[id])}%"></em></i></span>
            </button>`;
        }).join('')}
      </div>
    </section>

    <section class="society-section">
      <div class="section-head"><h3>五席 <span class="section-badge">百灶的长明庄</span></h3><span>点一行看席位志</span></div>
      <div class="factions-list">
        ${FACTION_ORDER.map((id) => {
          const f = FACTIONS[id];
          return `
            <button class="faction-row" type="button" data-action="open-dossier" data-kind="faction" data-id="${id}">
              <span class="faction-mark" style="--faction-color:${f.color}">${esc(f.short.slice(0, 1))}</span>
              <span class="faction-copy"><strong>${esc(f.name)} <small>${esc(f.lead)} · ${esc(f.seat)}</small></strong><span>${esc(f.creed)}</span></span>
              <span class="people-value"><b>${state.factions[id]}</b><small>${esc(b.factions[id].label)}</small><i class="bond-bar"><em class="${toneClass(b.factions[id].tone)}" style="width:${scalePct(state.factions[id])}%"></em></i></span>
            </button>`;
        }).join('')}
      </div>
    </section>

    <section class="society-section">
      <div class="section-head"><h3>边务与乡里</h3><span>这一年的风向</span></div>
      <div class="two-tiles">
        <div class="fact-tile ${state.border.war ? 'is-danger' : ''}">
          <span class="micro-label">${icon('shield')} 雾岭边靖</span>
          <div class="fact-value"><strong>${state.border.peace}</strong><span class="metric-band ${toneClass(b.border.tone)}">${esc(b.border.label)}</span></div>
          <p>${state.border.war
            ? '雾岭在打仗：本候只有 2 工，入夜征 3 担军粮。战事拖得越久，乡暖与家火越薄。'
            : state.border.peace <= 36
              ? '边靖很紧。再过几道火把，守望骑就要上岭了。陪谷生守夜、宴请北坡、送点麦秸，都能把边靖拉回来。'
              : '雾岭还静。守望骑轮值，牛铃偶尔从北坡传来。'}</p>
        </div>
        <div class="fact-tile">
          <span class="micro-label">${icon('heart')} 乡暖 · 乡望</span>
          <div class="fact-value"><strong>${state.village}</strong><span class="metric-band ${toneClass(b.village.tone)}">${esc(b.village.label)}</span><small>乡望 ${state.reputation} · ${esc(b.reputation.label)}</small></div>
          <p>乡暖是长明庄的灶火，乡望是别人愿不愿意听你的话。义仓、共仓、头镰宴和灯下讲古，都会留在这里。</p>
        </div>
      </div>
      <div class="society-links">
        <button class="text-link" type="button" data-action="open-codex" data-chapter="ridge">${icon('book')} 读《雾岭与守望》</button>
        <button class="text-link" type="button" data-action="open-codex" data-chapter="home">${icon('map')} 看长明庄舆图</button>
      </div>
    </section>
  `;
}
