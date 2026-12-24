// 一池一世界 · 浮根圃「后园潮池」面板 / 望潮夜潮池卡 / 馆运簿潮池录（v1.5）。
import { icon } from './icons.js';
import {
  TIDE_POOL_ENV_KEYS, TIDE_POOL_ENV_META, TIDE_POOL_NEIGHBORS, TIDE_POOL_NEIGHBOR_BY_ID,
  TIDE_POOL_ACTIONS, TIDE_POOL_CARE, tidePoolCanAct, tidePoolEnvLabel,
} from '../content/tidePool.js';

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function neighborName(id) { return TIDE_POOL_NEIGHBOR_BY_ID[id]?.name || id; }

function envGridHTML(tp) {
  return `<div class="tp-env-grid">${TIDE_POOL_ENV_KEYS.map((k) => {
    const meta = TIDE_POOL_ENV_META[k];
    const val = tp.env[k] ?? 0;
    const n = meta.max;
    return `<div class="tp-env-item" aria-label="${meta.label} ${val} / ${n}"><span class="tp-env-glyph">${esc(meta.glyph)}</span><div><small>${esc(meta.label)} <em>${esc(meta.hint)}</em></small><span class="tp-dots">${Array.from({ length: n }, (_, i) => `<i class="${i < val ? 'on' : ''}"></i>`).join('')}</span></div><b>${val}</b></div>`;
  }).join('')}</div>`;
}

function pondHTML(tp) {
  const present = TIDE_POOL_NEIGHBORS.filter((n) => tp.present?.includes(n.id));
  return `<div class="tp-pond ${tp.finished ? 'is-winter' : ''}" aria-label="潮池此刻在池边的邻居">
    <div class="tp-ripple r1" aria-hidden="true"></div><div class="tp-ripple r2" aria-hidden="true"></div>
    <div class="tp-stones" aria-hidden="true"><i></i><i></i><i></i></div>
    <div class="tp-grass" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
    ${present.map((n) => `<span class="tp-swimmer" style="left:${n.x}%;top:${n.y}%;--nc:${n.color}" title="${esc(n.name)} · ${esc(n.species)}"><i>${esc(n.glyph)}</i><b>${esc(n.name)}</b></span>`).join('')}
    ${present.length ? '' : '<span class="tp-pond-empty">池水很静，还没有邻居来。做一件小事，或者只是等一等。</span>'}
    <span class="tp-pond-count">${icon('waves', 12)} 此刻在池边 · ${present.length} 位${tp.finished ? ' · 潮池已入冬' : ''}</span>
  </div>`;
}

function neighborListHTML(tp) {
  const ever = new Set(tp.everMet || []);
  return `<div class="tp-neighbor-list">${TIDE_POOL_NEIGHBORS.map((n) => {
    const here = tp.present?.includes(n.id);
    const met = ever.has(n.id);
    return `<div class="tp-neighbor ${here ? 'is-here' : met ? 'is-gone' : 'is-unseen'}" title="${esc(n.tagline)}">
      <span class="tp-n-glyph" style="--nc:${n.color}">${esc(n.glyph)}</span>
      <div class="tp-n-main"><b>${esc(n.name)} <small>${esc(n.species)}</small></b><span class="tp-n-need">${esc(n.needText)}</span></div>
      <em class="tp-n-state">${here ? '在池边' : met ? '来过' : '还没来'}</em>
    </div>`;
  }).join('')}</div>`;
}

function neighborLogHTML(tp) {
  const log = (Array.isArray(tp.log) ? tp.log : []).slice(0, 5);
  return `<div class="tp-log">${log.map((l) => `<div class="tp-log-row kind-${esc(l.kind || 'info')}"><span class="tp-log-dot"></span><span>${esc(l.text)}</span></div>`).join('')}</div>`;
}

/** 浮根圃里的「后园潮池」section。 */
export function tidePoolHTML(state, opts = {}) {
  const scene = !!opts.scene;
  const tp = state?.tidePool;
  if (!tp) {
    return `<section class="panel-section tp-wrap tp-empty" aria-label="后园潮池">
      <div class="tp-head"><div><div class="tp-kicker">TIDE POOL · 后园潮池</div><h3>一池一世界</h3></div></div>
      <p class="tp-lede">${icon('leaf', 14)} 这一季的潮池还没醒来——可能是从旧档续守的长潮。下一季开季时，后园会重新积起一池潮水。</p>
    </section>`;
  }
  const everCount = (tp.everMet || []).length;
  return `<section class="panel-section tp-wrap" aria-label="后园潮池">
    <div class="tp-head">
      <div><div class="tp-kicker">TIDE POOL · 后园潮池</div><h3>一池一世界 <small>不捕捉 · 不投喂 · 不采集</small></h3></div>
      <span class="tp-tide">${icon('waves', 13)} 第 ${tp.tide} 潮 · 照料 ${tp.finished ? 0 : tp.care} / ${TIDE_POOL_CARE}</span>
    </div>
    <p class="tp-lede">浮根圃后头留了一汪潮水。每潮两次照料：添一块石、理一理草、遮一遮光、晾一张旧页……条件合适时，潮间带的邻居会自己来。不拥有它们，只是给它们留一块地方。</p>
    ${pondHTML(tp)}
    ${envGridHTML(tp)}
    <div class="tp-care-head"><span>这一潮的照料 ${tp.finished ? '· 潮池已入冬' : `· 还有 ${tp.care} 次`}</span><small>每潮照料回 2；做了什么，池水都会记得。</small></div>
    <div class="tp-actions ${scene ? 'is-scene' : ''}" role="group" aria-label="照料潮池">${TIDE_POOL_ACTIONS.map((a) => {
      const attrs = scene
        ? `data-entity="tide-pool-${a.id}" data-act="tide-pool" data-pool-action="${a.id}" data-key="tp-${a.id}"`
        : `data-action="tide-pool" data-pool-action="${a.id}" data-key="tp-${a.id}"`;
      const cls = scene ? 'tp-action tp-obj' : 'btn btn-glass btn-small tp-action';
      return `<button class="${cls}" type="button" ${attrs} title="${esc(a.hint)}" ${tidePoolCanAct(tp, a.id) ? '' : 'disabled'}><i>${esc(a.glyph)}</i><span>${esc(a.label)}</span></button>`;
    }).join('')}</div>
    <div class="tp-subhead"><div><b>潮池的邻居</b><span>来过 ${everCount} 位 · 此刻 ${tp.present?.length || 0} 位在池边</span></div><small>条件合适，它们会自己来</small></div>
    ${neighborListHTML(tp)}
    <div class="tp-subhead"><div><b>池边记事</b></div><small>最近的几件小事</small></div>
    ${neighborLogHTML(tp)}
    <details class="tp-rules"><summary>${icon('info', 13)} 怎么照料这片潮池</summary><p>每潮有 <b>2 次照料</b>，用完后等下一潮回满。每次照料会改一项环境：<b>水深、遮荫、礁石、海草、纸气</b>；环境对上了，邻居自己来；环境变了，它也可能走。走了不算失去——它只是回到潮水深处。整季结束时，这一池会进望潮夜的潮池卡与馆运簿《往季潮池》。</p><p><b>没有数值奖励</b>：不产活页 / 烛思 / 卷贝，也不影响 8 馆运；你得到的是一池自己的水，和几位愿意来的邻居。</p></details>
  </section>`;
}

/** 望潮夜结尾的潮池卡（这一季的潮池入冬后出现）。 */
export function tidePoolEndingHTML(state) {
  const tp = state?.tidePool;
  if (!tp || !tp.finished) return '';
  const met = (tp.everMet || []).slice();
  const here = (tp.present || []).slice();
  return `<section class="ending-tidepool" aria-label="这一季的潮池">
    <div class="ec-heading"><span class="ec-kicker">TIDE POOL · A POOL OF ONE’S OWN</span><h2>这一季，后园留了一池潮水</h2><p>不评分、不加馆运。只是有 ${met.length} 位邻居来过，${here.length} 位此刻还在这里。</p></div>
    <div class="etp-body">
      <div class="etp-top"><span class="etp-tide">第 ${tp.tide} 潮</span><span>来过 <b>${met.length}</b> 位</span><span>此刻在池边 <b>${here.length}</b> 位</span><span class="etp-env">${esc(tidePoolEnvLabel(tp.env))}</span></div>
      <div class="etp-chips">${met.length ? met.map((id) => `<span class="etp-chip ${here.includes(id) ? 'is-here' : ''}"><i>${esc(TIDE_POOL_NEIGHBOR_BY_ID[id]?.glyph || '·')}</i>${esc(neighborName(id))}</span>`).join('') : '<small>这一季潮池很安静，还没有邻居来过。</small>'}</div>
    </div>
  </section>`;
}

/** 馆运簿里的往季潮池录。 */
export function tidePoolGalleryHTML(meta) {
  const list = (Array.isArray(meta?.tidePools) ? meta.tidePools : []).slice().reverse();
  if (!list.length) return '';
  return `<section class="gallery-tidepools" aria-label="往季潮池">
    <div class="gcx-head"><h3>${icon('waves', 17)} 往季潮池</h3><span>${list.length} 池春水 · 收在馆运簿里</span></div>
    <p class="gcx-lede">有些季，后园留下了一池潮水。不评分，只是记得谁来过。</p>
    <div class="gallery-tp-list">${list.slice(0, 8).map((e) => `<details class="gallery-tp-item">
      <summary><span class="gtp-env">${esc(tidePoolEnvLabel(e.env || {}))}</span><span class="gtp-meta">来过 ${(e.everMet || []).length} 位 · 此刻 ${(e.present || []).length} 位</span>${icon('chevronDown', 15)}</summary>
      <div class="gtp-body">${(e.everMet || []).length ? e.everMet.map((id) => `<span class="etp-chip ${e.present?.includes(id) ? 'is-here' : ''}"><i>${esc(TIDE_POOL_NEIGHBOR_BY_ID[id]?.glyph || '·')}</i>${esc(neighborName(id))}</span>`).join('') : '<small>这一季没有邻居来过。</small>'}</div>
    </details>`).join('')}</div>
  </section>`;
}
