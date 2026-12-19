// 金稔纪 · 万穗长明 — 弹层、图志、人物志、年志、结局页
// 所有文案来自 content/*；这里只负责把它们排成可读、可点的纸页。

import {
  WORLD, PEOPLE, BOND_ORDER, CROPS, CROP_ORDER, FIELD_BY_ID, FIELDS, FACTIONS,
  FACTION_ORDER, GAME, TURN_META, TURN_BY_NO, SEASON_BY_ID, PLACES, HEART_BY_ID,
  ENDING_ORDER, ENDING_TEASERS, WHEAT_SEEDS, WEATHER,
} from '../content/world.js';
import { CODEX } from '../content/codex.js';
import { PEOPLE_DOSSIERS, FACTION_DOSSIERS, PLACE_DOSSIERS } from '../content/dossiers.js';
import { ENDINGS } from '../content/endings.js';
import {
  canSowCrop, forwardPriceOf, priceOf, buyPriceOf, totalGrain, avgBond,
  debtPressure, getBands,
} from '../sim/selectors.js';
import { seedLotsForField, round1 } from '../sim/rules.js';
import { resolveEnding, endingVerdicts, endingMetrics } from '../sim/ending.js';
import { renderFarmMap } from './map.js';
import { icon, weatherIcon } from './icons.js';
import { esc, num, scalePct, toneClass } from './format.js';

const CHOICE_NUM = ['甲', '乙', '丙', '丁'];

function paras(value) {
  if (!value) return '';
  const arr = Array.isArray(value) ? value : [value];
  return arr.map((p) => `<p>${esc(p)}</p>`).join('');
}

function nl2br(text) {
  return esc(text).replace(/\n/g, '<br>');
}

export function deltaChips(summary, { compact = false } = {}) {
  if (!summary || !summary.length) return '';
  return `<div class="delta-chips ${compact ? 'delta-chips--compact' : ''}">${summary.map((d) => `<span class="delta-chip ${toneClass(d.tone)}"><b>${esc(d.label)}</b> ${esc(d.text)}</span>`).join('')}</div>`;
}

function closeBtn({ dismissible = true } = {}) {
  return dismissible ? `<button class="modal-close" type="button" data-action="close-modal" aria-label="关闭">${icon('close')}</button>` : '';
}

function modalTop(kicker, seal = '') {
  return `<div class="modal-topline"><span class="eyebrow">${esc(kicker)}</span>${seal ? `<span class="seal seal-small">${esc(seal)}</span>` : ''}</div>`;
}

function quoteBlock(quote, cls = 'quote-block') {
  if (!quote || !quote.text) return '';
  return `<blockquote class="${cls}"><p>“${esc(quote.text)}”</p>${quote.by ? `<cite>— ${esc(quote.by)}</cite>` : ''}</blockquote>`;
}

function pickByMin(lines, value) {
  if (!Array.isArray(lines) || !lines.length) return '';
  const sorted = [...lines].sort((a, b) => (b.min ?? 0) - (a.min ?? 0));
  return sorted.find((l) => value >= (l.min ?? 0)) || sorted[sorted.length - 1];
}

// ———————————————————————— 序章 / 农事手册 ————————————————————————

export function renderIntroModal() {
  return `
    <div class="modal-paper intro-modal">
      ${modalTop('长明灶 · 开犁信', '值年')}
      <h2 class="modal-title">开犁前的一碗粥</h2>
      <p class="modal-lede">天还没亮，灶火先醒了。阿嬷把传了三代的百穗种罐推到你面前，桌角压着三张纸条：渠社的春水费、粜行的旧账、星垦署的试种邀请。谷生把守望骑的报名表压在碗底，假装在喝粥。</p>
      <blockquote class="quote-block"><p>“今年你当家。田怎么种、粮怎么卖、人怎么待，都由你落笔。只记着——灶火不能灭，留种不能断；肚子饿了，就先吃饭。”</p><cite>— 阿嬷 麦娘</cite></blockquote>
      <div class="intro-steps">
        <div class="intro-step"><span class="step-no">一</span><div><strong>三工一灯，过一候</strong><p>每候有 <b>3 工</b> 下田，<b>1 灯</b> 陪人或去乡里。用完了，就「落灯 · 入夜」。</p></div></div>
        <div class="intro-step"><span class="step-no">二</span><div><strong>把五块田种明白</strong><p>选种、开闸引水、巡田、追肥、开镰。别让田渴着，也别让熟了的穗子留在霜里。</p></div></div>
        <div class="intro-step"><span class="step-no">三</span><div><strong>粮价会变，雾岭会起火</strong><p>金潮风险到第 8 候前若 ≥ 62，粮价会变盘；边靖太低，守望骑就要上岭。卖粮、借还、留种、陪人——都在你一念之间。</p></div></div>
        <div class="intro-step"><span class="step-no">四</span><div><strong>把灯点起来</strong><p>每候家火自然 −3。灯下陪家人、事件里的暖选择，会让灶火重新旺回来。十二候过完，就是团年饭。</p></div></div>
      </div>
      <div class="modal-actions">
        <button class="btn btn-primary btn-lg" type="button" data-action="intro-done">收好灶印，去田里 ${icon('arrowRight')}</button>
        <button class="btn btn-text" type="button" data-action="open-help">看完整农事手册</button>
      </div>
    </div>`;
}

export function renderHelpModal() {
  return `
    <div class="modal-paper help-modal">
      ${closeBtn()}
      ${modalTop('长明灶 · 农事手册', '穗守')}
      <h2 class="modal-title">怎么把这一年过明白</h2>
      <p class="modal-lede">这不是一场比谁赚得多的游戏。田、仓、灶、乡、边，五本账互相牵着；怎么算，你自己定。</p>

      <div class="help-grid">
        <section class="help-card">
          <h3>${icon('grain')} 一候怎么过</h3>
          <ol class="help-list">
            <li>每候开头先有一件<b>旬首事</b>，三选一。没有标准答案，只有不同代价。</li>
            <li>接着有 <b>3 工</b>（田事：播种、开闸、补灌、巡田、追肥、开镰）和 <b>1 灯</b>（陪家人或去乡里）。</li>
            <li>随时可去<b>墟市</b>：卖粮、买粮、青穗契、青苗贷、农资、义仓——不花工。</li>
            <li>点「落灯 · 入夜」结算：禾苗生长、田土失墒、口粮、利息、家火、粮价与边务。</li>
            <li>第 12 候入夜，团年饭；九种年景之一落定。</li>
          </ol>
        </section>

        <section class="help-card">
          <h3>${icon('leaf')} 田的五本账</h3>
          <ul class="help-list">
            <li><b>地力</b>：0–100，决定收成基础。收一茬会耗地；豆青收后 +12；休耕每候 +3；「追肥」花 3 单位灶肥。</li>
            <li><b>墒情</b>：低于作物需水，禾苗这一候只长三成、计 1 点「旱」，收成每点 −5.5%。开闸全田 +24（上堰 +27，南坡每候多蒸发 4）。</li>
            <li><b>草情</b>：每候 −8；低于 35 长势打八四折。「巡田」+24。</li>
            <li><b>成熟</b>：进度到 100 便熟了。熟了不收会掉粒；<b>第 11 候入夜初霜，田里没收的庄稼全部留在田里。</b></li>
            <li><b>收成</b>：地力、草情、旱计数、种子、田块脾气与晚收，都会乘进那一把穗里。</li>
          </ul>
        </section>

        <section class="help-card">
          <h3>${icon('seed')} 五谷与种子</h3>
          <div class="help-table-wrap"><table class="help-table">
            <thead><tr><th>作物</th><th>播期</th><th>成熟</th><th>需水</th><th>地力</th><th>基准价</th></tr></thead>
            <tbody>${CROP_ORDER.map((id) => {
              const c = CROPS[id];
              return `<tr><td><i style="background:${c.color}"></i>${esc(c.name)}</td><td>第 ${c.sowTurns[0]}–${c.sowTurns[c.sowTurns.length - 1]} 候</td><td>约 ${Math.ceil(100 / c.baseGrowth)} 候</td><td>${c.waterNeed}</td><td>${c.soilCost > 0 ? `−${c.soilCost}` : `+${-c.soilCost}`}</td><td>${c.basePrice} 券/担</td></tr>`;
            }).join('')}</tbody>
          </table></div>
          <p class="help-note"><b>百穗老种</b>（不花券、可留种、收后还种、病少、祖屋田 +10%）／<b>金穗九号</b>（多收 12%、要水要肥、不能留种、祖屋田 −6%）。金穗麦才可选种；其余作物买种。豆青收后可接秋油葵；甜黍早熟，也能接一茬油葵。</p>
        </section>

        <section class="help-card">
          <h3>${icon('scales')} 粮价、青穗契与金潮</h3>
          <ul class="help-list">
            <li>市价 = 基准价 × 金穗指数 / 100；买入另加 8%。</li>
            <li><b>青穗契</b>：第 1–7 候可签，第 9 候入夜交割。锁价；先拿 20% 定金。到期不足部分按市价 ×1.08 补买。墟市每签 10 担，金潮风险 +2。</li>
            <li><b>金潮风险</b>：初始 38；第 1–7 候每候入夜 +3。<b>第 8 候前 ≥ 62 变盘</b>（≥74 为深变盘）：粮价分别 ×0.70 / ×0.55；否则软着陆 ×0.84。</li>
            <li>共仓、听会、义仓、少签契可降风险；签契、借宣传费会推高它。</li>
            <li><b>青苗贷</b>：每候利息 1.5%，债上限 140。债压 = 债 / 140 × 100；债 ≥ 100 会被金潮吞没。</li>
          </ul>
        </section>

        <section class="help-card">
          <h3>${icon('flame')} 家火、乡望与边靖</h3>
          <ul class="help-list">
            <li><b>家火</b>：每候自然 −3；陪家人、事件暖选择能添柴。<b>乡望</b>：别人愿不愿意听你的话。<b>乡暖</b>：长明庄的日子过得怎样。</li>
            <li><b>边靖</b>：初始 54；≤ 24 自动起战，事件也可触发。第 9 候「举火守界」在边靖跌破 40 时也会起战。</li>
            <li><b>战中</b>：每候只 2 工；入夜乡暖 −4、家火 −2、边靖 −1，征 3 担军粮；商路受阻，金穗指数每候 −4（原本 +2）。</li>
            <li>停火只能靠事件里的选择：让水、借种、抬伤者、亲自上岭。仗停了，路还能接着走。</li>
          </ul>
        </section>

        <section class="help-card">
          <h3>${icon('eye')} 操作与存档</h3>
          <ul class="help-list">
            <li>主屏 3D：拖动环绕，滚轮/双指缩放；点田块可选中；点地名钉（长明灶、五块田、云渠、金桥墟、雾岭、留种祠）会带你去看。</li>
            <li>点左上「长明庄 · 全景」回到全景。所有操作也都能在右侧纸卡完成，不依赖 3D。</li>
            <li>进度自动存在本机浏览器；标题页「继续上回」可恢复。Esc 关闭信息类弹层（事件与夜账要落笔）。</li>
            <li>每候不必用完工与灯：点「落灯 · 入夜」即可进入下一候。没用的工不会留到下一候。</li>
          </ul>
        </section>
      </div>
      <div class="modal-actions"><button class="btn btn-primary" type="button" data-action="close-modal">记下了，回田里</button></div>
    </div>`;
}

// ———————————————————————— 旬首事件 ————————————————————————

export function renderEventModal(event, result = null) {
  const meta = TURN_BY_NO[event.turn];
  const tag = event.tag || '乡事';
  if (!result) {
    return `
      <div class="modal-paper event-modal">
        <div class="event-head-row">
          <div class="event-when"><span class="seal seal-small">${String(event.turn).padStart(2, '0')}</span><div><span class="eyebrow">第 ${event.turn} 候 · ${esc(meta.name)}</span><span class="event-tag">${esc(tag)}</span></div></div>
          <span class="event-kicker">${esc(event.kicker || '')}</span>
        </div>
        <h2 class="event-title">${esc(event.title)}</h2>
        ${event.lede ? `<p class="event-lede">${esc(event.lede)}</p>` : ''}
        <div class="event-body">${paras(event.body)}</div>
        ${quoteBlock(event.quote, 'quote-block quote-block--event')}
        <div class="event-prompt"><span>${icon('edit')} 这件事，你打算怎么落笔？</span><small>没有标准答案。三选一，落子不悔。</small></div>
        <div class="event-choices">
          ${event.choices.map((c, i) => `
            <button class="choice-btn" type="button" data-action="event-choice" data-event="${event.id}" data-choice="${esc(c.id)}">
              <span class="choice-no">${CHOICE_NUM[i] || i + 1}</span>
              <span class="choice-copy"><strong>${esc(c.label)}</strong><span class="choice-hint">${esc(c.hint || '')}</span></span>
              <span class="choice-arrow">${icon('arrowRight')}</span>
            </button>`).join('')}
        </div>
      </div>`;
  }
  const choice = result.choice;
  const summary = result.summary || [];
  return `
    <div class="modal-paper event-modal event-modal--result">
      <div class="event-head-row">
        <div class="event-when"><span class="seal seal-small">${String(event.turn).padStart(2, '0')}</span><div><span class="eyebrow">第 ${event.turn} 候 · ${esc(meta.name)}</span><span class="event-tag">${esc(tag)}</span></div></div>
        <span class="event-kicker">落笔 · 余波</span>
      </div>
      <h2 class="event-title">${esc(event.title)}</h2>
      <div class="chosen-line"><span class="choice-no choice-no--sm">${CHOICE_NUM[event.choices.findIndex((c) => c.id === choice.id)] || '选'}</span><span>${esc(choice.label)}</span></div>
      <div class="event-result">${paras(choice.result)}</div>
      ${deltaChips(summary)}
      <div class="event-result-foot">${event.quote ? quoteBlock(event.quote, 'quote-block quote-block--event') : ''}</div>
      <div class="modal-actions">
        <button class="btn btn-primary btn-lg" type="button" data-action="close-modal">回到田里 ${icon('arrowRight')}</button>
      </div>
    </div>`;
}

// ———————————————————————— 夜账 ————————————————————————

export function renderLedgerModal(ledger, state) {
  const next = ledger.nextMeta;
  const nextWeather = next ? WEATHER[next.weather] : null;
  return `
    <div class="modal-paper ledger-modal">
      <div class="event-head-row">
        <div class="event-when"><span class="seal seal-small">${String(ledger.turn).padStart(2, '0')}</span><div><span class="eyebrow">第 ${ledger.turn} 候 · ${esc(ledger.title.split(' · ')[1] || '')} · 夜账</span><span class="event-tag">落灯</span></div></div>
        <span class="event-kicker">${ledger.ended ? '岁终将至' : '灯芯剪短，夜账摊开'}</span>
      </div>
      <h2 class="event-title">${ledger.ended ? '守岁灯下，一年的账' : '灯下算一算'}</h2>
      <p class="modal-lede">${ledger.ended ? '最后一页夜账。明天一早，团年饭的汤就该端上桌了。' : '你把灯芯剪短，把今天的事一样样记回心里。田垄、灶火、粮价与雾岭，都在这本账上。'}</p>
      <div class="ledger-lines">
        ${ledger.lines.map((l) => `<div class="ledger-line ledger-line--${esc(l.tone || 'neutral')}"><span class="ledger-tag">${esc(l.label)}</span><p>${esc(l.text)}</p></div>`).join('')}
      </div>
      ${deltaChips(ledger.summary || [])}
      ${ledger.bulletins?.length ? `<div class="bulletin-block"><h3>${icon('scroll')} 长明小报</h3>${ledger.bulletins.map((b) => `<p>${esc(b)}</p>`).join('')}</div>` : ''}
      ${next ? `<div class="next-weather"><span>下一候</span><strong>${esc(next.ord)} · ${esc(next.name)}</strong><span>${nextWeather ? `${weatherIcon(nextWeather.glyph)} ${esc(nextWeather.name)} ${nextWeather.temp}°C` : ''}</span></div>` : ''}
      <div class="modal-actions">
        <button class="btn btn-primary btn-lg" type="button" data-action="ledger-next">${ledger.ended ? '翻到岁终 · 团年饭' : `迎第 ${next.turn} 候 · ${esc(next.name)}`} ${icon('arrowRight')}</button>
      </div>
    </div>`;
}

// ———————————————————————— 播种选择 ————————————————————————

export function renderCropPickerModal(state, fieldId) {
  const def = FIELD_BY_ID[fieldId];
  const f = state.fields.find((x) => x.id === fieldId);
  if (!def || !f) return `<div class="modal-paper"><h2>这块田不见了。</h2></div>`;
  const lots = seedLotsForField(fieldId);
  const cards = CROP_ORDER.map((id) => {
    const c = CROPS[id];
    const inSeason = c.sowTurns.includes(state.turn);
    const growTurns = Math.ceil(100 / c.baseGrowth);
    let actions = '';
    if (c.seedKind === 'wheat') {
      const oldCan = canSowCrop(state, fieldId, id, 'old');
      const newCan = canSowCrop(state, fieldId, id, 'new');
      actions = `
        <button class="btn btn-sm ${oldCan.ok ? 'btn-primary' : 'btn-ghost'}" type="button" data-action="sow" data-field="${fieldId}" data-crop="wheat" data-seed="old" ${oldCan.ok ? '' : 'disabled'} title="${esc(oldCan.reason || '')}">百穗老种 · ${lots} 升${oldCan.ok ? '' : `（${esc(oldCan.reason || '不可')}）`}</button>
        <button class="btn btn-sm ${newCan.ok ? 'btn-gold' : 'btn-ghost'}" type="button" data-action="sow" data-field="${fieldId}" data-crop="wheat" data-seed="new" ${newCan.ok ? '' : 'disabled'} title="${esc(newCan.reason || '')}">金穗九号 · ${lots} 升${newCan.ok ? '' : `（${esc(newCan.reason || '不可')}）`}</button>`;
    } else {
      const can = canSowCrop(state, fieldId, id, 'bought');
      const cost = round1(c.seedCostPerMu * def.area);
      actions = `<button class="btn btn-sm ${can.ok ? 'btn-primary' : 'btn-ghost'}" type="button" data-action="sow" data-field="${fieldId}" data-crop="${id}" ${can.ok ? '' : 'disabled'} title="${esc(can.reason || '')}">播种 · 买种 ${cost} 券${can.ok ? '' : `（${esc(can.reason || '不可')}）`}</button>`;
    }
    return `
      <article class="crop-card ${inSeason ? '' : 'is-out'}">
        <div class="crop-card-head">
          <span class="crop-badge crop-badge--lg" style="background:${c.color}">${esc(c.glyph)}</span>
          <div><h3>${esc(c.name)} <small>${esc(c.en)}</small></h3><span class="crop-tag">${esc(c.tag)}</span></div>
        </div>
        <p class="crop-line">${esc(c.line)}</p>
        <div class="crop-facts">
          <span>播期 <b>第 ${c.sowTurns[0]}–${c.sowTurns[c.sowTurns.length - 1]} 候</b></span>
          <span>成熟 <b>约 ${growTurns} 候</b></span>
          <span>需水 <b>${c.waterNeed}</b></span>
          <span>地力 <b>${c.soilCost > 0 ? `−${c.soilCost}` : `+${-c.soilCost}`}</b></span>
          <span>亩产 <b>${c.yieldPerMu} 担</b></span>
          <span>基准价 <b>${c.basePrice} 券</b></span>
        </div>
        <p class="crop-fieldnote">${esc(c.fieldNote)}</p>
        <div class="crop-actions">${actions}</div>
      </article>`;
  }).join('');

  return `
    <div class="modal-paper crop-modal">
      ${closeBtn()}
      ${modalTop(`第 ${state.turn} 候 · 田事`, '播种')}
      <h2 class="modal-title">给${esc(def.name)}选一季种</h2>
      <p class="modal-lede">${esc(def.trait)}：${esc(def.traitDesc)}<br>这块田有 <b>${def.area} 亩</b>，地力 <b>${Math.round(f.fertility)}</b>，墒情 <b>${Math.round(f.moisture)}</b>。工筹还剩 <b>${state.ap.work}</b>。</p>
      <div class="seed-stock-row">
        <span>${icon('seed')} 百穗老种 <b>${state.oldSeed}</b> 升</span>
        <span>${icon('spark')} 金穗九号 <b>${state.newSeed}</b> 升</span>
        <span>${icon('coin')} 穗券 <b>${num(state.cash)}</b></span>
        <span>${icon('drop')} 墒情门槛 <b>${esc(CROPS.sorghum.waterNeed)}</b> 起</span>
      </div>
      <div class="crop-grid">${cards}</div>
    </div>`;
}

// ———————————————————————— 灯下 ————————————————————————

export function renderHeartModal(action, scene, summary = []) {
  const p = action.person ? PEOPLE[action.person] : null;
  const glyph = p ? p.name.slice(0, 1) : action.id === 'council' ? '议' : '灯';
  const color = p ? p.color : action.id === 'council' ? '#9b6a37' : '#59734d';
  return `
    <div class="modal-paper heart-modal">
      ${closeBtn()}
      ${modalTop('长明灶 · 灯下', '一灯')}
      <div class="heart-modal-head">
        <span class="person-avatar person-avatar--lg" style="--avatar-color:${color}">${glyph}</span>
        <div><p class="eyebrow">${esc(action.kicker)}</p><h2 class="modal-title">${esc(scene.title || action.title)}</h2></div>
      </div>
      <div class="scene-body">${paras(scene.paras)}</div>
      ${quoteBlock(scene.quote, 'quote-block')}
      ${deltaChips(summary)}
      <div class="modal-actions"><button class="btn btn-primary" type="button" data-action="close-modal">吹灯，回屋 ${icon('arrowRight')}</button></div>
    </div>`;
}

// ———————————————————————— 墟市交易 ————————————————————————

export function renderTradeModal(state, trade) {
  const crop = CROPS[trade.cropId];
  if (!crop) return `<div class="modal-paper"><h2>没有这种粮。</h2></div>`;
  const mode = trade.mode === 'buy' ? 'buy' : 'sell';
  const stock = state.inventory[crop.id] || 0;
  const unit = mode === 'sell' ? priceOf(state, crop.id) : buyPriceOf(state, crop.id);
  const maxQty = mode === 'sell' ? stock : Math.floor(state.cash / unit * 10) / 10;
  const qty = Math.max(0, Math.round((Number(trade.qty) || 0) * 10) / 10);
  const total = Math.round(qty * unit);
  const valid = qty > 0 && qty <= (mode === 'sell' ? stock : maxQty) && (mode === 'buy' ? total <= state.cash : true);
  const quick = mode === 'sell'
    ? [1, 2, 5].filter((q) => q <= stock)
    : [1, 2, 5].filter((q) => q * unit <= state.cash);
  return `
    <div class="modal-paper trade-modal">
      ${closeBtn()}
      ${modalTop('金桥墟 · 粜行大秤台', '秤')}
      <div class="trade-head">
        <span class="crop-badge crop-badge--lg" style="background:${crop.color}">${esc(crop.glyph)}</span>
        <div><h2 class="modal-title">${esc(crop.name)}</h2><p class="modal-lede">今日${mode === 'sell' ? '收购' : '买入'}价 <b>${unit}</b> 券/担 <span class="muted">（${mode === 'sell' ? '基准价 ' + crop.basePrice + ' × 金穗指数' : '收购价另加 8% 价差'}）</span></p></div>
      </div>
      <div class="trade-tabs">
        <button class="trade-tab ${mode === 'sell' ? 'is-active' : ''}" type="button" data-action="trade-mode" data-mode="sell">卖出</button>
        <button class="trade-tab ${mode === 'buy' ? 'is-active' : ''}" type="button" data-action="trade-mode" data-mode="buy">买入</button>
      </div>
      <div class="trade-meta"><span>仓里：<b>${num(stock)}</b> 担</span><span>穗券：<b>${num(state.cash)}</b> 券</span><span>${mode === 'sell' ? '最多可卖 ' + num(stock) : '最多可买 ' + num(maxQty)} 担</span></div>
      ${maxQty <= 0 ? `<p class="trade-warning">${icon('info')} ${mode === 'sell' ? '仓里没有这种粮了。' : '穗券不够买一担。'}</p>` : ''}
      <div class="trade-qty-box">
        <span class="micro-label">数量 · 担</span>
        <div class="qty-control">
          <button type="button" class="qty-step" data-action="trade-step" data-delta="-1" aria-label="减少">${icon('minus')}</button>
          <strong class="qty-value">${num(qty)}</strong>
          <button type="button" class="qty-step" data-action="trade-step" data-delta="1" aria-label="增加">${icon('plus')}</button>
        </div>
        <div class="qty-quick">
          ${quick.map((q) => `<button type="button" class="${Math.abs(q - qty) < 1e-9 ? 'is-active' : ''}" data-action="trade-qty" data-qty="${q}">${q} 担</button>`).join('')}
          <button type="button" class="${Math.abs(qty - maxQty) < 1e-9 && maxQty > 0 ? 'is-active' : ''}" data-action="trade-qty" data-qty="${maxQty}" ${maxQty <= 0 ? 'disabled' : ''}>全部</button>
        </div>
      </div>
      <div class="trade-total"><span>${mode === 'sell' ? '预计入账' : '预计花费'}</span><strong>${total} <small>券</small></strong></div>
      <div class="modal-actions">
        <button class="btn btn-ghost" type="button" data-action="close-modal">再想想</button>
        <button class="btn btn-primary" type="button" data-action="trade-confirm" ${valid ? '' : 'disabled'}>${mode === 'sell' ? `卖出 ${num(qty)} 担 · 入账 ${total} 券` : `买入 ${num(qty)} 担 · 花费 ${total} 券`}</button>
      </div>
    </div>`;
}

export function renderForwardConfirmModal(state, qty) {
  const price = forwardPriceOf(state);
  const advance = Math.round(qty * price * GAME.forwardAdvanceRate);
  const gross = Math.round(qty * price);
  const due = gross - advance;
  const riskAdd = Math.ceil(qty / 10) * 2;
  return `
    <div class="modal-paper forward-modal">
      ${closeBtn()}
      ${modalTop('金桥墟 · 青穗契', '立契')}
      <h2 class="modal-title">签 ${qty} 担青穗契？</h2>
      <p class="modal-lede">金穗粜行把价先锁住；秋后开镰，第 9 候入夜交割。</p>
      <div class="forward-terms">
        <div><span>锁价</span><strong>${price} <small>券/担</small></strong></div>
        <div><span>总量</span><strong>${qty} <small>担</small></strong></div>
        <div><span>今日定金</span><strong>${advance} <small>券</small></strong></div>
        <div><span>交割尾款</span><strong>${due} <small>券</small></strong></div>
        <div class="is-warn"><span>金潮风险</span><strong>+${riskAdd}</strong></div>
        <div><span>到期收入</span><strong>${gross} <small>券</small></strong></div>
      </div>
      <ul class="help-list forward-notes">
        <li>第 9 候入夜时，先交仓里的金穗麦；不足部分按当日市价 ×1.08 补买，现钱不够记入欠账。</li>
        <li>若金潮变盘、粮价大跌，锁价能护住你；若粮价上涨，你只能按约价交割。</li>
        <li>签契会推高金潮风险（每 10 担 +2）；风险 ≥ 62 时，第 8 候前会变盘。</li>
      </ul>
      <div class="modal-actions">
        <button class="btn btn-ghost" type="button" data-action="close-modal">不签了</button>
        <button class="btn btn-primary" type="button" data-action="confirm-forward" data-qty="${qty}">按下手印，签 ${qty} 担</button>
      </div>
    </div>`;
}

export function renderEndTurnConfirmModal(state) {
  const d = state;
  const work = d.ap.work; const heart = d.ap.heart;
  const ripe = d.fields.filter((f) => f.crop && f.progress >= 100).map((f) => FIELD_BY_ID[f.id].name);
  const standing = d.fields.filter((f) => f.crop && f.progress < 100).map((f) => FIELD_BY_ID[f.id].name);
  const reasons = [];
  if (work > 0) reasons.push(`还有 <b>${work} 工</b> 没用。没用的工不会留到下一候。`);
  if (heart > 0) reasons.push(`灯下还有 <b>1 盏灯</b> 没点。`);
  if (ripe.length) reasons.push(`已熟还没开镰：<b>${esc(ripe.join('、'))}</b>。`);
  if (state.turn === 11 && standing.length) reasons.push(`<b>初霜今夜落下</b>：${esc(standing.join('、'))} 会留在田里，收成归零。`);
  if (state.turn === 10 && standing.length) reasons.push(`初霜在下一候：${esc(standing.join('、'))} 还要再长一候，记得霜前收。`);
  return `
    <div class="modal-paper confirm-modal">
      ${closeBtn()}
      ${modalTop(`第 ${state.turn} 候 · 落灯`, '入夜')}
      <h2 class="modal-title">确定现在就落灯吗？</h2>
      <p class="modal-lede">落灯之后，这一候就过去了：禾苗生长、田土失墒、口粮与利息结算，然后迎来下一候。</p>
      ${reasons.length ? `<div class="confirm-list">${reasons.map((r) => `<p>${icon('info')} ${r}</p>`).join('')}</div>` : `<p class="confirm-ok">${icon('check')} 本候的工与灯都用完了，田里也没有等着你的急事。</p>`}
      <div class="modal-actions">
        <button class="btn btn-ghost" type="button" data-action="close-modal">再想想</button>
        <button class="btn btn-primary" type="button" data-action="confirm-end-turn">${icon('moon')} 落灯 · 入夜</button>
      </div>
    </div>`;
}

export function renderNewYearConfirmModal(peek = null) {
  return `
    <div class="modal-paper confirm-modal">
      ${closeBtn()}
      ${modalTop('长明灶 · 新一年', '开犁')}
      <h2 class="modal-title">${peek ? '重新开犁，重写这一年？' : '重新开犁？'}</h2>
      <p class="modal-lede">${peek ? `现在的年账停在 <b>第 ${peek.turn} 候</b>${peek.ended ? '（已收尾）' : ''}。重新开犁会把它盖住，长明灶重新回到第一候的清晨。` : '长明灶会回到第一候的清晨：新的五块田，新的一本账。'}</p>
      <div class="modal-actions">
        <button class="btn btn-ghost" type="button" data-action="close-modal">先不重开</button>
        <button class="btn btn-primary" type="button" data-action="confirm-new-year">${icon('restart')} 重新开犁</button>
      </div>
    </div>`;
}

// ———————————————————————— 图志 ————————————————————————

function renderCodexBlock(b) {
  if (!b || !b.type) return '';
  switch (b.type) {
    case 'p': return `<p class="codex-p">${esc(b.text)}</p>`;
    case 'h': return `<h3 class="codex-h">${esc(b.text)}</h3>`;
    case 'quote': return quoteBlock({ text: b.text, by: b.by }, 'quote-block quote-block--codex');
    case 'facts': return `<div class="codex-facts">${(b.items || []).map((it) => `<div class="codex-fact"><span>${esc(it.label)}</span><strong>${esc(it.value)}</strong>${it.note ? `<small>${esc(it.note)}</small>` : ''}</div>`).join('')}</div>`;
    case 'cards': return `<div class="codex-cards">${(b.items || []).map((it) => `<div class="codex-card">${it.tag ? `<span class="codex-card-tag">${esc(it.tag)}</span>` : ''}<h4>${esc(it.title)}</h4><p>${esc(it.text)}</p></div>`).join('')}</div>`;
    case 'timeline': return `<ol class="codex-timeline">${(b.items || []).map((it) => `<li><span>${esc(it.when)}</span><p>${esc(it.text)}</p></li>`).join('')}</ol>`;
    case 'list': return `<ul class="codex-list">${(b.items || []).map((it) => `<li>${esc(it)}</li>`).join('')}</ul>`;
    case 'note': return `<aside class="codex-note">${icon('info')}<p>${esc(b.text)}</p></aside>`;
    case 'map': return `<div class="codex-map">${renderFarmMap()}</div>`;
    default: return '';
  }
}

/** 图志正文（章节头 + blocks + 页脚翻章）。单测/切章局部更新共用。 */
export function renderCodexArticle(chapterId = 'star') {
  let idx = CODEX.findIndex((c) => c.id === chapterId);
  if (idx < 0) idx = 0;
  const ch = CODEX[idx];
  const prev = CODEX[(idx - 1 + CODEX.length) % CODEX.length];
  const next = CODEX[(idx + 1) % CODEX.length];
  return `
          <div class="codex-chapter-head">
            <span class="codex-no">${esc(ch.no || String(idx + 1).padStart(2, '0'))}</span>
            <div><p class="eyebrow">${esc(ch.en || '')}</p><h1>${esc(ch.title)}</h1>${ch.kicker ? `<p class="codex-kicker">${esc(ch.kicker)}</p>` : ''}</div>
          </div>
          <div class="codex-blocks">${(ch.blocks || []).map(renderCodexBlock).join('')}</div>
          <div class="codex-pager">
            <button type="button" class="codex-page-btn" data-action="codex-chapter" data-chapter="${prev.id}">${icon('arrowLeft')}<span><small>上一章</small><b>${esc(prev.title)}</b></span></button>
            <button type="button" class="codex-page-btn codex-page-btn--next" data-action="codex-chapter" data-chapter="${next.id}"><span><small>下一章</small><b>${esc(next.title)}</b></span>${icon('arrowRight')}</button>
          </div>`;
}

export function renderCodexModal(chapterId = 'star', opts = {}) {
  let idx = CODEX.findIndex((c) => c.id === chapterId);
  if (idx < 0) idx = 0;
  const ch = CODEX[idx];
  // 标题页还没有开犁 → 没有这一年的手记可翻。不要显示一个点了没用的按钮：
  // 换成一句说明；只有游戏内有 app.state 时才出现可点的手记入口。
  const hasJournal = opts.hasJournal !== false;
  return `
    <div class="codex-shell">
      <header class="codex-top">
        <div class="codex-brand"><span class="seal seal-round">志</span><div><p class="eyebrow">金稔风土志 · 游戏内图志</p><h2>金稔纪 <span>·</span> 万穗长明</h2></div></div>
        <button class="modal-close" type="button" data-action="close-modal" aria-label="关闭图志">${icon('close')}</button>
      </header>
      <div class="codex-layout">
        <nav class="codex-nav" aria-label="图志章节">
          <p class="eyebrow">八章</p>
          ${CODEX.map((c, i) => `<button class="codex-nav-btn ${c.id === ch.id ? 'is-active' : ''}" type="button" data-action="codex-chapter" data-chapter="${c.id}" aria-current="${c.id === ch.id ? 'page' : 'false'}"><span class="codex-nav-no">${esc(c.no || String(i + 1).padStart(2, '0'))}</span><span><b>${esc(c.title)}</b><small>${esc(c.en || '')}</small></span></button>`).join('')}
          <div class="codex-nav-foot"><span>归禾历 312 年</span><span>九穗原 · 长明庄</span>${hasJournal ? `<button class="text-link" type="button" data-action="open-journal">${icon('scroll')} 翻看这一年的手记</button>` : `<span class="codex-nav-foot-note">${icon('scroll')} 开犁之后，手记会写在这里</span>`}</div>
        </nav>
        <article class="codex-article" id="codex-article" tabindex="-1">
          ${renderCodexArticle(ch.id)}
        </article>
      </div>
    </div>`;
}

// ———————————————————————— 人物志 / 五席志 / 地点志 ————————————————————————

export function renderDossierModal(state, kind, id) {
  let body = '';
  let title = '';
  if (kind === 'person') {
    const p = PEOPLE[id]; const d = PEOPLE_DOSSIERS[id];
    if (!p || !d) return `<div class="modal-paper"><h2>这一页被灶烟熏掉了。</h2></div>`;
    const value = state?.bonds?.[id] ?? 50;
    const band = state ? getBands(state).bonds[id] : { label: '' };
    const line = pickByMin(d.bondLines, value);
    title = `人物志 · ${p.relation}`;
    body = `
      <div class="dossier-head">
        <span class="person-avatar person-avatar--xl" style="--avatar-color:${p.color}">${esc(p.name.slice(0, 1))}</span>
        <div><p class="eyebrow">${esc(p.relation)} · ${esc(p.role)} · ${d.age || p.age} 岁</p><h2 class="modal-title">${esc(p.name)}</h2><p class="dossier-tagline">“${esc(d.tagline || p.line)}”</p></div>
      </div>
      <div class="dossier-current">
        <div class="dossier-current-top"><span class="micro-label">此刻的羁绊</span><strong>${value} <small>· ${esc(band.label || '')}</small></strong></div>
        <div class="meter"><i class="${toneClass(band.tone || 'mid')}" style="width:${scalePct(value)}%"></i></div>
        <p>${esc(line?.text || '')}</p>
      </div>
      <p class="dossier-looks">${esc(d.looks || '')}</p>
      <div class="dossier-story">${paras(d.story)}</div>
      <h3 class="dossier-h">${icon('eye')} 你留意到的</h3>
      <ul class="dossier-notices">${(d.notices || []).map((n) => `<li>${esc(n)}</li>`).join('')}</ul>
      <div class="dossier-wish-grid">
        <div class="dossier-wish"><span>${icon('sun')} 盼着</span><p>${esc(d.wish)}</p></div>
        <div class="dossier-wish dossier-wish--fear"><span>${icon('cloud')} 怕着</span><p>${esc(d.fear)}</p></div>
      </div>`;
  } else if (kind === 'faction') {
    const f = FACTIONS[id]; const d = FACTION_DOSSIERS[id];
    if (!f || !d) return `<div class="modal-paper"><h2>这一页被灶烟熏掉了。</h2></div>`;
    const value = state?.factions?.[id] ?? 50;
    const band = state ? getBands(state).factions[id] : { label: '' };
    const line = pickByMin(d.trustLines, value);
    title = `五席志 · ${f.short}`;
    body = `
      <div class="dossier-head">
        <span class="faction-mark faction-mark--xl" style="--faction-color:${f.color}">${esc(f.short.slice(0, 1))}</span>
        <div><p class="eyebrow">五席志 · ${esc(f.seat)}</p><h2 class="modal-title">${esc(f.name)}</h2><p class="dossier-tagline">“${esc(d.tagline || f.creed)}”</p><p class="dossier-people-meta">领头 · ${esc(d.lead || f.lead)}　<span>${esc(f.creed)}</span></p></div>
      </div>
      <div class="dossier-current">
        <div class="dossier-current-top"><span class="micro-label">此刻的信任</span><strong>${value} <small>· ${esc(band.label || '')}</small></strong></div>
        <div class="meter"><i class="${toneClass(band.tone || 'mid')}" style="width:${scalePct(value)}%"></i></div>
        <p>${esc(line?.text || '')}</p>
      </div>
      <div class="dossier-story">${paras(d.story)}</div>
      <div class="dossier-shadow"><span>${icon('eye')} 席位背后的影子</span><p>${esc(d.shadow)}</p></div>`;
  } else if (kind === 'place') {
    const p = PLACES.find((x) => x.id === id); const d = PLACE_DOSSIERS[id];
    if (!p || !d) return `<div class="modal-paper"><h2>这一页被灶烟熏掉了。</h2></div>`;
    title = `地点志 · ${p.kicker}`;
    body = `
      <div class="dossier-head">
        <span class="place-mark">${esc(p.glyph)}</span>
        <div><p class="eyebrow">长明庄 · 地点志</p><h2 class="modal-title">${esc(d.name || p.name)}</h2><p class="dossier-tagline">“${esc(d.kicker || p.kicker)}”</p></div>
      </div>
      <div class="dossier-story">${paras(d.story)}</div>
      <div class="dossier-shadow"><span>${icon('pin')} 到那里去</span><p>${esc(d.detail || p.desc)}</p></div>`;
  } else {
    return `<div class="modal-paper"><h2>没有这一页。</h2></div>`;
  }
  return `<div class="modal-paper dossier-modal">${closeBtn()}${modalTop(title, kind === 'person' ? '人' : kind === 'faction' ? '席' : '地')}${body}<div class="modal-actions"><button class="btn btn-ghost" type="button" data-action="close-modal">合上这一页</button></div></div>`;
}

// ———————————————————————— 手记 / 年志 ————————————————————————

const JOURNAL_KIND = { note: '起笔', event: '旬首', farm: '田事', heart: '灯下', market: '墟市', ledger: '夜账', border: '边务' };

export function renderJournalModal(state) {
  // 防御：万一从无存档的路径打开手记，也给出可读的一页，而不是抛错把图志留在原地。
  if (!state) {
    return `
    <div class="modal-paper journal-modal">
      ${closeBtn()}
      ${modalTop('长明灶 · 手记', '岁记')}
      <div class="journal-head"><div><h2 class="modal-title">这一年的手记</h2><p class="modal-lede">还没有起笔。</p></div></div>
      <p class="muted">开犁之后，这一年的每一次落笔与夜账，都会写在这里。</p>
      <div class="modal-actions"><button class="btn btn-ghost" type="button" data-action="close-modal">合上手记</button></div>
    </div>`;
  }
  const history = [...(state.history || [])].reverse();
  return `
    <div class="modal-paper journal-modal">
      ${closeBtn()}
      ${modalTop('长明灶 · 手记', '岁记')}
      <div class="journal-head">
        <div><h2 class="modal-title">这一年的手记</h2><p class="modal-lede">归禾历 312 年 · 金潮之年 · 第 ${state.turn} 候${state.ended ? ' · 已收尾' : ''}</p></div>
      </div>
      <div class="journal-list">
        ${history.length ? history.map((h) => `<article class="journal-entry journal-entry--${esc(h.kind)}"><div class="journal-meta"><span>第 ${h.turn} 候</span><span class="journal-kind">${JOURNAL_KIND[h.kind] || '手记'}</span></div><h4>${esc(h.title)}</h4><p>${nl2br(h.text)}</p></article>`).join('') : '<p class="muted">手记还是空的。</p>'}
      </div>
      <div class="modal-actions journal-actions">
        <button class="btn btn-ghost" type="button" data-action="download-journal">${icon('download')} 抄下这一年</button>
        <button class="btn btn-ghost" type="button" data-action="close-modal">合上手记</button>
      </div>
    </div>`;
}

export function buildYearbookMarkdown(state) {
  const lines = [];
  lines.push('# 金稔纪 · 万穗长明 — 长明灶岁记');
  lines.push('');
  lines.push(`归禾历 312 年 · 金潮之年 · 第 ${state.turn} 候${state.ended ? ' · 岁终' : ''}`);
  lines.push('');
  if (state.ended && state.endingId && ENDINGS[state.endingId]) {
    const e = ENDINGS[state.endingId];
    lines.push(`## 岁终 · ${e.title}`);
    lines.push('');
    lines.push(`> ${e.lead}`);
    lines.push('');
    lines.push(...e.body.map((p) => p + '\n'));
    if (e.headline) { lines.push(`**岁终头版：** ${e.headline}`); lines.push(''); }
    if (e.hearth) { lines.push(`**灶边：** ${e.hearth}`); lines.push(''); }
    lines.push('### 灶边后来');
    lines.push('');
    for (const id of BOND_ORDER) {
      const p = PEOPLE[id];
      lines.push(`- **${p.relation} ${p.name}**：${e.epilogues?.[id] || ''}`);
    }
    lines.push('');
  }
  lines.push('## 这一年的五本账');
  lines.push('');
  lines.push(`- 仓廪：${num(totalGrain(state))} 担（金穗麦 ${num(state.inventory.wheat)}、甜黍 ${num(state.inventory.sorghum)}、油葵 ${num(state.inventory.oil)}、豆青 ${num(state.inventory.bean)}、蓝麻 ${num(state.inventory.flax)}）`);
  lines.push(`- 穗券：${num(state.cash)} 券；欠债：${num(state.debt)} 券；债压：${debtPressure(state)}/100`);
  lines.push(`- 家火：${state.family}；乡望：${state.reputation}；乡暖：${state.village}；六人均值：${num(avgBond(state))}`);
  lines.push(`- 边靖：${state.border.peace}${state.border.war ? '（年末仍在战事中）' : ''}；金潮：${state.macro.crisis ? (state.macro.crisis >= 2 ? '深变盘' : '轻变盘') : '未变盘'}；金穗指数：${state.macro.grainIndex}`);
  lines.push(`- 田：开镰 ${state.stats.harvestCount || 0} 次；新种面积占比 ${num(endingMetrics(state).newSeedShare)}%；义仓 ${num(state.macro.reserve)} 担`);
  lines.push('');
  lines.push('### 六人此刻');
  lines.push('');
  for (const id of BOND_ORDER) {
    const p = PEOPLE[id];
    lines.push(`- ${p.relation} ${p.name}：${state.bonds[id]}`);
  }
  lines.push('');
  lines.push('## 手记');
  lines.push('');
  for (const h of state.history || []) {
    lines.push(`### 第 ${h.turn} 候 · ${h.title}`);
    lines.push('');
    lines.push(h.text);
    lines.push('');
  }
  if (state.ended && state.endingId && ENDINGS[state.endingId]) {
    const e = ENDINGS[state.endingId];
    lines.push('---');
    lines.push('');
    lines.push(`*${e.next || ''}*`);
  }
  lines.push('');
  lines.push('—— 长明灶值年穗守，归禾历 312 年岁终');
  return lines.join('\n');
}

// ———————————————————————— 菜单 / 图鉴 ————————————————————————

export function renderMenuModal(app) {
  const soundOn = Boolean(app.soundOn);
  return `
    <div class="modal-paper menu-modal">
      ${closeBtn()}
      ${modalTop('长明灶 · 案头', '值年')}
      <h2 class="modal-title">把灯芯剪一剪</h2>
      <p class="modal-lede">第 ${app.state?.turn || 1} 候 · 进度自动存在这台设备上。</p>
      <div class="menu-list">
        <button class="menu-row" type="button" data-action="open-codex">${icon('book')}<span><b>风土图志</b><small>星与壤、禾裔与灶、五谷与金潮</small></span>${icon('chevronRight')}</button>
        <button class="menu-row" type="button" data-action="open-journal">${icon('scroll')}<span><b>这一年的手记</b><small>每一次落笔与夜账，都在里面</small></span>${icon('chevronRight')}</button>
        <button class="menu-row" type="button" data-action="open-help">${icon('help')}<span><b>农事手册</b><small>田的五本账、粮价与金潮、操作说明</small></span>${icon('chevronRight')}</button>
        <button class="menu-row" type="button" data-action="open-ending-gallery">${icon('seal')}<span><b>年景图鉴</b><small>九种年景，已识 ${app.unlocked?.length || 0} 种</small></span>${icon('chevronRight')}</button>
        <button class="menu-row" type="button" data-action="toggle-sound">${icon(soundOn ? 'volume' : 'mute')}<span><b>声景 · ${soundOn ? '开' : '关'}</b><small>程序化风声、雀鸣、木鱼与铜钟</small></span>${icon('chevronRight')}</button>
        <button class="menu-row" type="button" data-action="go-title">${icon('map')}<span><b>回到标题</b><small>进度会留着，随时可以继续上回</small></span>${icon('chevronRight')}</button>
        <button class="menu-row menu-row--danger" type="button" data-action="restart-year">${icon('restart')}<span><b>重新开犁</b><small>盖住现在的年账，从第一候重新开始</small></span>${icon('chevronRight')}</button>
      </div>
      <div class="menu-foot">归禾历 312 年 · 金潮之年 · 本地单机 · 无需联网</div>
    </div>`;
}

export function renderEndingGalleryModal(unlocked = []) {
  const set = new Set(unlocked);
  return `
    <div class="modal-paper gallery-modal">
      ${closeBtn()}
      ${modalTop('长明灶 · 年景图鉴', '九景')}
      <h2 class="modal-title">九种年景，走过几种？</h2>
      <p class="modal-lede">每一颗种子的落点都不一样。已识 <b>${set.size} / ${ENDING_ORDER.length}</b>。</p>
      <div class="gallery-grid">
        ${ENDING_ORDER.map((id, i) => {
          const e = ENDINGS[id];
          const on = set.has(id);
          return `<article class="gallery-card ${on ? 'is-unlocked' : 'is-locked'}">
            <div class="gallery-seal">${on ? esc((e.seal || e.title || '穗').slice(0, 1)) : '？'}</div>
            <span class="gallery-no">卷 ${String(i + 1).padStart(2, '0')}</span>
            <h3>${on ? esc(e.title) : '尚未走过'}</h3>
            <p>${on ? esc(e.lead) : esc(ENDING_TEASERS[id] || '')}</p>
            ${on ? `<span class="gallery-en">${esc(e.en || '')}</span>` : ''}
          </article>`;
        }).join('')}
      </div>
      <div class="modal-actions"><button class="btn btn-ghost" type="button" data-action="close-modal">合上图鉴</button></div>
    </div>`;
}

// ———————————————————————— 结局页 ————————————————————————

export function renderEnding(state, unlocked = []) {
  const id = state.endingId || resolveEnding(state);
  const e = ENDINGS[id] || ENDINGS.afterglow;
  const verdicts = endingVerdicts(state, id);
  const metrics = endingMetrics(state);
  const set = new Set(unlocked);
  set.add(id);
  const harvested = Object.values(state.stats?.harvested || {}).reduce((s, x) => s + (Number(x) || 0), 0);
  return `
    <div class="ending-wrap ending-tone-${esc(e.tone || 'gold')}">
      <div class="ending-bg" aria-hidden="true"><span class="ending-sun"></span><span class="ending-field"></span></div>
      <header class="ending-top">
        <div class="ending-brand"><span class="brand-seal">稔</span><span><b>金稔纪</b> <i>·</i> 万穗长明</span></div>
        <span class="ending-date">归禾历 312 年 · 岁终 · 团年饭</span>
        <button class="ending-top-btn" type="button" data-action="ending-gallery">${icon('book')} 年景图鉴 <b>${set.size}/${ENDING_ORDER.length}</b></button>
      </header>
      <main class="ending-main">
        <div class="ending-hero">
          <div class="ending-kicker">${esc(e.kicker || '岁终')} <span class="ending-no">第 ${String(ENDING_ORDER.indexOf(id) + 1).padStart(2, '0')} 景</span></div>
          <div class="ending-title-row"><div><h1 class="ending-title">${esc(e.title)}</h1><p class="ending-en">${esc(e.en || '')}</p></div><span class="ending-seal-big">${esc(e.seal || e.title)}</span></div>
          <p class="ending-lead">${esc(e.lead || '')}</p>
        </div>
        <div class="ending-body">
          ${(e.body || []).map((p) => `<p>${esc(p)}</p>`).join('')}
          ${quoteBlock(e.quote, 'quote-block quote-block--ending')}
        </div>
        ${e.hearth ? `<div class="ending-hearth">${icon('flame')}<p>${esc(e.hearth)}</p></div>` : ''}

        <section class="ending-section">
          <div class="ending-section-head"><span class="ending-section-no">一</span><h2>灶边后来</h2><small>六个人，各自带着这一年往前走</small></div>
          <div class="epilogue-grid">
            ${BOND_ORDER.map((pid) => {
              const p = PEOPLE[pid];
              return `<article class="epilogue-card" style="--avatar-color:${p.color}">
                <div class="epilogue-head"><span class="person-avatar person-avatar--sm">${esc(p.name.slice(0, 1))}</span><div><strong>${esc(p.relation)} ${esc(p.name)}</strong><small>${esc(p.role)}</small></div></div>
                <p>${esc(e.epilogues?.[pid] || '')}</p>
              </article>`;
            }).join('')}
          </div>
        </section>

        <section class="ending-section">
          <div class="ending-section-head"><span class="ending-section-no">二</span><h2>这一年的五本账</h2><small>不是分数，是这一年留下的痕迹</small></div>
          <div class="verdict-grid">
            ${verdicts.map((v) => `<div class="verdict"><span>${esc(v.label)}</span><p>${esc(v.text)}</p></div>`).join('')}
          </div>
          <div class="ending-numbers">
            <div><span>仓廪</span><strong>${num(totalGrain(state))}<small> 担</small></strong></div>
            <div><span>穗券</span><strong>${num(state.cash)}<small> 券</small></strong></div>
            <div><span>家火</span><strong>${state.family}<small> / 100</small></strong></div>
            <div><span>乡望</span><strong>${state.reputation}<small> / 100</small></strong></div>
            <div><span>边靖</span><strong>${state.border.peace}<small> / 100</small></strong></div>
            <div><span>开镰收成</span><strong>${num(harvested, 1)}<small> 担</small></strong></div>
            <div><span>新种面积</span><strong>${num(metrics.newSeedShare)}<small>%</small></strong></div>
            <div><span>欠债</span><strong>${num(state.debt)}<small> 券</small></strong></div>
          </div>
        </section>

        <div class="ending-headline">
          <span class="ending-headline-label">${icon('scroll')} 岁终头版</span>
          <p>${esc(e.headline || '')}</p>
        </div>
        ${e.next ? `<p class="ending-next">${esc(e.next)}</p>` : ''}

        <div class="ending-actions">
          <button class="btn btn-gold btn-lg" type="button" data-action="restart-year">${icon('restart')} 再种一年</button>
          <button class="btn btn-ghost-light" type="button" data-action="download-journal">${icon('download')} 抄下这一年</button>
          <button class="btn btn-ghost-light" type="button" data-action="ending-gallery">${icon('book')} 年景图鉴 <b>${set.size}/${ENDING_ORDER.length}</b></button>
          <button class="btn btn-text-light" type="button" data-action="go-title">回标题</button>
        </div>
        <footer class="ending-foot">长明灶的值年穗守 · 归禾历 312 年 · 金潮之年<br><span>把一年的光，收进灶火里。</span></footer>
      </main>
    </div>`;
}
