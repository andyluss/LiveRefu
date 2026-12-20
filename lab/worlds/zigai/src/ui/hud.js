// 游戏内 HUD 的纯 HTML 渲染：顶栏、左轨、侧栏各面板、选中栏。交互全部走 data-action。

import {
  BUILDINGS, BUILD_ORDER, UNITS, UNIT_ORDER, RESOURCES, RESOURCE_ORDER,
  WATCH_META, BALANCE,
} from '../content/defs.js';
import {
  FACTIONS, FACTION_ORDER, TRUST_THRESHOLDS,
} from '../content/factions.js';
import {
  DISTRICTS, CONTESTED_DISTRICTS, DISTRICT_BONUS,
} from '../content/districts.js';
import {
  ORDERS, ORDER_BY_ID, ORDER_CHANNELS,
} from '../content/orders.js';
import {
  TECHS, TECH_BY_ID, TECH_BRANCHES,
} from '../content/techs.js';
import { SITES, SITE_BY_ID } from '../content/sites.js';
import {
  getBuildingCost, getUnitCost, getDerived, marketQuote, orderCost,
  canResearch, hasTech, isAlly, getUnitMaxHp,
} from '../sim/economy.js';
import {
  canPlaceBuilding, canTrainUnit,
} from '../sim/combat.js';
import { procurementQuote, PROCUREMENT_MODES } from '../sim/contracts.js';
import { endingProgress, endingScores, ENDING_RULES } from '../sim/campaign.js';
import {
  esc, fmtNum, signed, clockStr, timeLeft, watchMeta, faction, factionName,
  factionShort, factionColor, districtName, resourceName, resourceGlyph,
  effectChipList, chipsHtml, costChips, trustTone, trustText, siteName,
  siteOwnerLabel, siteYieldStr, barHtml,
} from './util.js';

export const PANEL_META = {
  build: { label: '环务建造台', en: 'CONSTRUCTION', glyph: '建' },
  train: { label: '守备坞', en: 'GARRISON QUEUE', glyph: '备' },
  tech: { label: '镜域推演', en: 'MIRROR R&D', glyph: '研' },
  market: { label: '夜市与商约', en: 'NIGHT MARKET', glyph: '市' },
  council: { label: '议事与环务令', en: 'THE COUNCIL', glyph: '议' },
};

export const RAIL_ITEMS = [
  { id: 'build', glyph: '建', label: '建造', key: 'B' },
  { id: 'train', glyph: '备', label: '守备', key: 'T' },
  { id: 'tech', glyph: '研', label: '科技', key: 'K' },
  { id: 'market', glyph: '市', label: '夜市', key: 'G' },
  { id: 'council', glyph: '议', label: '议事', key: 'P' },
  { id: 'star', glyph: '星', label: '星图', key: 'M' },
  { id: 'codex', glyph: '志', label: '图志', key: 'C' },
];

const CHANNEL_LABEL = { net: '镜域', street: '街面', wire: '电讯', system: '灯务' };

export const CHANNEL_COLOR = { net: '#ff5fa2', street: '#ffd37c', wire: '#b9a8cf', system: '#7bf5df' };

export function feedItemsHtml(state, limit = 24) {
  const items = state.news.slice(0, limit);
  if (!items.length) return '<div class="feed-empty">电波里只有雪声。</div>';
  return items.map((n) => `<article class="feed-item ch-${esc(n.channel)}">
    <div class="fi-meta"><span class="fi-ch">${CHANNEL_LABEL[n.channel] || '电讯'}</span><span class="fi-watch">更 ${n.watch}</span></div>
    <p>${esc(n.text)}</p>
  </article>`).join('');
}

export function topbarHtml() {
  const res = RESOURCE_ORDER.map((k) => {
    const d = RESOURCES[k];
    return `<div class="res-chip" data-res="${k}" title="${esc(d.name)} · ${esc(d.desc)}">
      <span class="res-glyph" style="--c:${d.color}">${d.glyph}</span>
      <span class="res-txt"><b id="res-val-${k}">0</b><small id="res-rate-${k}">+0</small></span>
    </div>`;
  }).join('');
  return `<div class="tb-brand">
      <span class="tb-seal" aria-hidden="true">灯</span>
      <div class="tb-brand-word"><strong>紫垓 <i>·</i> 环外长夜</strong><small>ZIGAI / OUTER NIGHT</small></div>
    </div>
    <div class="tb-watch">
      <div class="tb-watch-top"><span id="watch-name">一更 · 落钥</span><span id="watch-round">第 1 / 7 更</span></div>
      <div class="watch-bar"><span id="watch-fill"></span></div>
      <div class="tb-watch-bottom"><span id="watch-time">02:30</span><span id="watch-sub">距落更</span></div>
    </div>
    <div class="tb-res" aria-label="资源">${res}</div>
    <div class="tb-aux" aria-label="城市状态">
      <span class="aux-chip" title="人口 / 人口上限"><i>民</i><b id="aux-pop">32/32</b></span>
      <span class="aux-chip" title="供电需求 / 供电上限（电不够会拖慢生产）"><i>电</i><b id="aux-power">8/26</b></span>
      <span class="aux-chip" title="岗位需求 / 现有人口"><i>岗</i><b id="aux-jobs">24/32</b></span>
      <span class="aux-chip aux-net" title="已接入灯网的星图站点"><i>网</i><b id="aux-sites">1/12</b></span>
    </div>
    <div class="tb-controls">
      <button class="tb-btn tb-pause" id="tb-pause" data-action="toggle-pause" aria-label="暂停或继续" title="暂停 / 继续（空格）"><span id="tb-pause-glyph">Ⅱ</span></button>
      <div class="speed-group" role="group" aria-label="时间速度">
        <button class="speed-btn" data-action="set-speed" data-speed="1" title="1× 速度（1）">1×</button>
        <button class="speed-btn" data-action="set-speed" data-speed="2" title="2× 速度（2）">2×</button>
        <button class="speed-btn" data-action="set-speed" data-speed="3" title="3× 速度（3）">3×</button>
      </div>
      <button class="tb-btn" data-action="open-menu" aria-label="菜单" title="菜单 / 存档">☰</button>
    </div>`;
}

export function railHtml(ui) {
  return RAIL_ITEMS.map((it) => {
    const active = (it.id === 'star' && ui.starOpen) || (it.id === 'codex' ? false : ui.panel === it.id);
    return `<button class="rail-btn ${active ? 'is-active' : ''}" data-action="${it.id === 'star' ? 'open-star' : it.id === 'codex' ? 'open-codex' : 'open-panel'}"${it.id === 'codex' ? '' : ` data-panel="${it.id}"`} aria-pressed="${active}" title="${it.label}（${it.key}）">
      <span class="rb-glyph" aria-hidden="true">${it.glyph}</span><span class="rb-label">${it.label}</span><span class="rb-key">${it.key}</span>
    </button>`;
  }).join('');
}

function spHead(meta) {
  return `<div class="sp-head">
    <div class="sp-title"><span class="sp-glyph">${meta.glyph}</span><div><span class="mini-kicker">${meta.en}</span><h2>${meta.label}</h2></div></div>
    <button class="icon-btn sp-close" data-action="close-panel" aria-label="收起面板">✕</button>
  </div>`;
}

export function defaultSideHtml(state) {
  const d = getDerived(state);
  const home = state.districts.homelamp;
  const homePct = home ? Math.round((home.hp / home.maxHp) * 100) : 0;
  const owned = CONTESTED_DISTRICTS.filter((id) => state.districts[id]?.owner === 'player').length;
  const sites = Object.values(state.sites).filter((s) => s.owner === 'player').length;
  const allies = FACTION_ORDER.filter((f) => isAlly(state, f)).length;
  const meta = watchMeta(state.watch);
  return `<div class="sp-head"><div class="sp-title"><span class="sp-glyph live">波</span><div><span class="mini-kicker">THE NIGHT WIRE</span><h2>夜港电波</h2></div></div>
    <button class="icon-btn sp-close" data-action="close-panel" aria-label="收起面板">✕</button></div>
    <div class="sp-body" id="sp-body">
      <section class="objectives">
        <div class="obj-head"><span class="mini-kicker">LONG NIGHT / 长夜目标</span><span class="obj-watch">${esc(meta.name)}</span><button class="obj-end" data-action="finish-watch" title="守满 30 秒后可提前落更结算">落更</button></div>
        <div class="obj-grid">
          <div class="obj-cell"><span>归灯站灯芯</span><b id="live-homelamp">${homePct}%</b></div>
          <div class="obj-cell"><span>可控街区</span><b id="live-districts">${owned}/5</b></div>
          <div class="obj-cell"><span>灯网节点</span><b id="live-sites">${sites}/12</b></div>
          <div class="obj-cell"><span>五方盟约</span><b id="live-allies">${allies}/5</b></div>
        </div>
        <p class="obj-note">先补一口堇晶井，再建镜域中继；星图里正在倒计时的「霜畿」别忘了抢。</p>
      </section>
      <div class="feed-head"><span class="pulse-dot" aria-hidden="true"></span><span>最新电波</span><span class="feed-count">${state.news.length} 条</span></div>
      <div class="feed" id="feed-list">${feedItemsHtml(state)}</div>
    </div>`;
}

export function buildPanelHtml(state, ui) {
  const d = getDerived(state);
  const meta = PANEL_META.build;
  let cards = '';
  for (const type of BUILD_ORDER) {
    const def = BUILDINGS[type];
    const cost = getBuildingCost(state, type);
    const afford = Object.entries(cost).every(([k, v]) => (state.resources[k] || 0) + 1e-6 >= v);
    const picked = ui.placingType === type;
    cards += `<button class="build-card ${picked ? 'is-picked' : ''} ${afford ? '' : 'is-poor'}" data-action="pick-build" data-type="${type}" data-afford-building="${type}" title="${esc(def.desc)}">
      <span class="bc-glyph">${def.glyph}</span>
      <span class="bc-main"><span class="bc-top"><strong>${esc(def.name)}</strong><em>${esc(def.role)}</em></span>
      <span class="bc-desc">${esc(def.desc)}</span>
      <span class="bc-foot">${costChips(cost)}${def.node ? `<span class="bc-need">需${def.node === 'ice' ? '冰晶' : def.node === 'ore' ? '堇晶' : '氦三'}节点</span>` : ''}</span></span>
    </button>`;
  }
  return spHead(meta) + `<div class="sp-body" id="sp-body">
    ${ui.placingType ? `<div class="panel-callout"><span class="pc-dot"></span>正在布置 <b>${esc(BUILDINGS[ui.placingType]?.name || '')}</b> · 在沙盘上点合法六边格落子，<kbd>右键</kbd>/<kbd>Esc</kbd> 取消</div>` : `<div class="panel-note">选一项，在沙盘上落子。采集井只能落在对应资源节点；其余建筑须在己方建筑/据点 <b>${BALANCE.buildRadius}</b> 格内。工蜂靠近工地可加速施工。</div>`}
    <div class="build-status-line"><span>供电 <b>${d.powerDemand}/${d.powerCap}</b></span><span>岗位 <b>${d.jobsDemand}/${state.pop}</b></span><span>人口上限 <b>${state.popCap}</b></span></div>
    <div class="build-grid">${cards}</div>
  </div>`;
}

export function trainPanelHtml(state, ui) {
  const meta = PANEL_META.train;
  const garrisons = state.buildings.filter((b) => b.type === 'garrison' && b.complete && b.hp > 0).length;
  const d = getDerived(state);
  const queue = state.production || [];
  const first = queue[0];
  let cards = '';
  for (const type of UNIT_ORDER) {
    const def = UNITS[type];
    const check = canTrainUnit(state, type);
    const cost = getUnitCost(state, type);
    const locked = def.reqTech && !hasTech(state, def.reqTech);
    const noGarrison = def.source === 'garrison' && garrisons < 1;
    cards += `<div class="unit-card ${locked || noGarrison ? 'is-locked' : ''}" data-unit-card="${type}">
      <span class="uc-glyph">${def.glyph}</span>
      <div class="uc-main">
        <div class="uc-top"><strong>${esc(def.name)}</strong><em>${esc(def.role)}</em></div>
        <p class="uc-desc">${esc(def.desc)}</p>
        <div class="uc-stats"><span>HP <b>${getUnitMaxHp(state, type)}</b></span>${def.dmg ? `<span>攻 <b>${def.dmg}</b></span><span>程 <b>${def.range}</b></span>` : '<span>不参战</span>'}<span>速 <b>${def.speed}</b></span></div>
        <div class="uc-foot">${costChips(cost)}${locked ? `<span class="uc-lock">需研发「${esc(TECH_BY_ID[def.reqTech]?.name || def.reqTech)}」</span>` : noGarrison ? '<span class="uc-lock">需先建守备坞</span>' : !check.ok ? `<span class="uc-lock">${esc(check.reason || '暂时不能训练')}</span>` : ''}</div>
      </div>
      <button class="btn btn-sm btn-outline uc-btn" data-action="train" data-type="${type}" data-afford-unit="${type}" ${!check.ok ? 'disabled' : ''}>训练</button>
    </div>`;
  }
  let queueHtml = '';
  if (queue.length) {
    queueHtml = `<div class="prod-queue"><div class="pq-head"><span class="mini-kicker">TRAINING QUEUE / 训练队列</span><span class="pq-count">${queue.length} / 8</span></div>
      ${queue.map((q, i) => `<div class="pq-item ${i === 0 ? 'is-first' : ''}">
        <span class="pq-glyph">${UNITS[q.type].glyph}</span><div class="pq-main"><div class="pq-top"><b>${esc(UNITS[q.type].name)}</b><span data-live-train-text="${q.id}">${i === 0 ? `${Math.ceil(q.remaining)} 秒` : '等待中'}</span></div>${i === 0 ? `<div class="pq-bar"><span data-live-train-fill="${q.id}" style="width:${Math.round((1 - q.remaining / q.total) * 100)}%"></span></div>` : ''}</div>
        <button class="icon-btn pq-cancel" data-action="cancel-train" data-id="${q.id}" aria-label="取消训练" title="取消并返还一半资源">✕</button>
      </div>`).join('')}
    </div>`;
  } else {
    queueHtml = `<div class="prod-queue is-empty"><div class="pq-empty-line"><span class="mini-kicker">TRAINING QUEUE</span><span>队列空着。守备坞的灯还亮着。</span></div></div>`;
  }
  return spHead(meta) + `<div class="sp-body" id="sp-body">
    <div class="panel-note">守备坞 <b>${garrisons}</b> 座 · 队列串联，最多 8 项。工蜂在归灯站旁训练，其余在守备坞旁编成。新单位会出现在最近的守备坞周围。</div>
    ${queueHtml}
    <div class="unit-list">${cards}</div>
    <div class="panel-footnote">单位会自动迎击 2 格内的敌人；右键指定攻击目标可以拉得更远。守军只在 2 格内反制，但攻击街区会拉响 9 格警报。</div>
  </div>`;
}

export function techPanelHtml(state) {
  const meta = PANEL_META.tech;
  const r = state.tech.researching;
  let rHtml = '';
  if (r) {
    const def = TECH_BY_ID[r.id];
    rHtml = `<div class="research-now">
      <div class="rn-top"><span class="rg-glyph">${def.glyph}</span><div><span class="mini-kicker">RESEARCHING / 镜域推演中</span><strong>${esc(def.name)}</strong></div><span class="rn-time" data-live-research-text>${Math.ceil(r.remaining)} 秒</span></div>
      <div class="rn-bar"><span data-live-research-fill style="width:${Math.round((1 - r.remaining / r.total) * 100)}%"></span></div>
      <p>${esc(def.effectText)}</p>
    </div>`;
  } else {
    rHtml = `<div class="research-now is-idle"><div class="rn-top"><span class="rg-glyph">息</span><div><span class="mini-kicker">MIRROR IDLE</span><strong>镜域没有在推演</strong></div></div><p>选一项立项。科技花算力与灯币，推演期间不能并行；完成后立刻生效。</p></div>`;
  }
  const branches = Object.keys(TECH_BRANCHES).map((bid) => {
    const b = TECH_BRANCHES[bid];
    const list = TECHS.filter((t) => t.branch === bid);
    return `<section class="tech-branch" data-branch="${bid}" style="--branch:${b.color}">
      <div class="tb-head"><span class="tb-glyph">${b.glyph}</span><div><strong>${esc(b.name)}</strong><small>${esc(b.en)}</small></div></div>
      ${list.map((t) => {
        const unlocked = hasTech(state, t.id);
        const current = r && r.id === t.id;
        const chk = canResearch(state, t.id);
        return `<article class="tech-card ${unlocked ? 'is-done' : ''} ${current ? 'is-current' : ''}">
          <div class="tc-top"><span class="tc-glyph">${t.glyph}</span><div class="tc-name"><strong>${esc(t.name)}</strong><em>${esc(t.en)}</em></div><span class="tc-tier">T${t.tier}</span></div>
          <p class="tc-desc">${esc(t.desc)}</p>
          <div class="tc-effect">${esc(t.effectText)}</div>
          <div class="tc-foot">${costChips(t.cost)}<span class="tc-time">${t.time} 秒</span>
            ${unlocked ? '<span class="tc-state done">已研发</span>' : current ? '<span class="tc-state current">推演中</span>' : `<button class="btn btn-sm btn-outline" data-action="research" data-tech="${t.id}" ${!chk.ok ? 'disabled' : ''}>立项</button>`}
          </div>
        </article>`;
      }).join('')}
    </section>`;
  }).join('');
  return spHead(meta) + `<div class="sp-body" id="sp-body">${rHtml}${branches}
    <div class="panel-footnote">算力来自镜域中继、归灯站与站点点位。研究不占岗位，但会一直跑完当前项目。</div></div>`;
}

export function marketPanelHtml(state, ui) {
  const meta = PANEL_META.market;
  const quote = marketQuote(state);
  const qty = ui.tradeQty || 10;
  const blackOpen = hasTech(state, 'night_charter') || state.buildings.some((b) => b.type === 'market' && b.complete && b.hp > 0);
  const priceRows = ['ice', 'ore', 'he3'].map((k) => {
    const d = RESOURCES[k]; const q = quote[k]; const trend = q.trend;
    const trendTxt = trend > 0.001 ? `▲ ${(trend * 100).toFixed(0)}%` : trend < -0.001 ? `▼ ${Math.abs(trend * 100).toFixed(0)}%` : '— 平';
    const trendCls = trend > 0.001 ? 'up' : trend < -0.001 ? 'down' : 'flat';
    const canBuy = state.resources.lumen >= Math.ceil(q.buy * qty);
    const canSell = state.resources[k] >= qty;
    return `<div class="price-row">
      <div class="pr-name"><span class="pr-glyph" style="--c:${d.color}">${d.glyph}</span><div><strong>${esc(d.name)}</strong><small>牌价 <span id="pr-mid-${k}">${q.mid.toFixed(2)}</span> · <span id="pr-trend-${k}" class="pr-trend ${trendCls}">${trendTxt}</span></small></div></div>
      <div class="pr-quotes"><span>买 <b id="pr-buy-${k}">${q.buy.toFixed(2)}</b></span><span>卖 <b id="pr-sell-${k}">${q.sell.toFixed(2)}</b></span></div>
      <div class="pr-btns">
        <button class="btn btn-sm btn-outline" data-action="trade" data-resource="${k}" data-side="buy" ${canBuy ? '' : 'disabled'}>买入 ${qty}</button>
        <button class="btn btn-sm btn-outline" data-action="trade" data-resource="${k}" data-side="sell" ${canSell ? '' : 'disabled'}>卖出 ${qty}</button>
        ${blackOpen ? `<button class="btn btn-sm btn-dusk" data-action="black-sell" data-resource="${k}" ${canSell ? '' : 'disabled'} title="不记账的出货：比正常卖出多约 15%，涨暗账">暗盘 ${qty}</button>` : ''}
      </div>
    </div>`;
  }).join('');

  const contracts = state.contracts || [];
  const contractHtml = contracts.map((c) => {
    const f = c.from === 'independent' ? null : FACTIONS[c.from];
    const color = c.kind === 'procure' ? '#e4e9ff' : (f?.color || '#b7a8c7');
    const need = c.need; const resDef = RESOURCES[need.resource];
    const isOpen = c.status === 'open';
    let actions = '';
    if (c.kind === 'trade') {
      const can = state.resources[need.resource] + 1e-6 >= need.qty && isOpen;
      actions = isOpen ? `<button class="btn btn-sm btn-primary" data-action="fulfill-contract" data-id="${c.id}" ${can ? '' : 'disabled'}>交付 · 入账 ${c.reward.lumen}</button>${!can ? `<span class="contract-short">还差 ${Math.ceil(need.qty - (state.resources[need.resource] || 0))} ${esc(resDef.name)}</span>` : ''}` : '';
    } else if (isOpen) {
      const modeNames = { full: '足额交割', inflate: '报损冲抵', subcontract: '转包灰隼' };
      actions = `<div class="procure-modes">${PROCUREMENT_MODES.map((m) => {
        const q = procurementQuote(c, m.id);
        const trustChips = chipsHtml(effectChipList({ trust: q.reward.trust || {}, meters: q.meters || {}, res: {} }, { includeFlags: false }), 'pc-effect');
        const can = q.consume === 0 || state.resources[need.resource] + 1e-6 >= q.consume;
        return `<button class="procure-mode" data-action="procure-mode" data-id="${c.id}" data-mode="${m.id}" ${can ? '' : 'disabled'} title="${esc(m.hint)}">
          <strong>${m.name}</strong><span>${q.consume > 0 ? `交 ${q.consume}${resDef.name}` : '不交材料'} · 得 <b>${q.reward.lumen}</b> 灯币</span>${trustChips}
        </button>`;
      }).join('')}</div>`;
    }
    const status = c.status === 'done' ? '<span class="c-stamp done">已结清</span>' : c.status === 'expired' ? '<span class="c-stamp expired">已过期</span>' : '<span class="c-stamp open">本更有效</span>';
    const rewardChips = chipsHtml(effectChipList({ res: { lumen: c.reward.lumen }, trust: c.reward.trust || {} }, { includeFlags: false }));
    return `<article class="contract-card ${c.kind} ${c.status !== 'open' ? 'is-closed' : ''}" style="--fc:${color}">
      <div class="cc-head"><span class="cc-kind">${c.kind === 'procure' ? '六署采办' : '时令商约'}</span><span class="cc-from">${esc(c.kind === 'procure' ? '六署环防' : (f?.name || '过境行商'))}</span>${status}</div>
      <h3>${esc(c.title)}</h3>
      <p class="cc-desc">${esc(c.desc)}</p>
      <div class="cc-need"><span class="cc-need-chip" style="--c:${resDef.color}">需 ${need.qty} ${esc(resDef.name)}</span>${rewardChips}</div>
      ${c.kind === 'procure' && c.status === 'done' ? `<div class="cc-chosen">签收方式：${({ full: '足额交割', inflate: '报损冲抵', subcontract: '转包灰隼' }[c.chosenMode] || '已签收')}</div>` : actions}
    </article>`;
  }).join('');

  return spHead(meta) + `<div class="sp-body" id="sp-body">
    <div class="market-top">
      <div class="panel-note">夜港旧市随时开张。牌价每 8 秒波动；手续费随信任、集市与夜约变化。${blackOpen ? '暗盘已开：高价出货，但暗账会记住。' : '建成「不夜集市」后开放暗盘出货。'}</div>
      <div class="qty-row"><span>交易数量</span><div class="qty-btns">${[5, 10, 25, 50].map((n) => `<button class="qty-btn ${n === qty ? 'is-active' : ''}" data-action="trade-qty" data-qty="${n}">${n}</button>`).join('')}</div></div>
      <div class="price-board">${priceRows}</div>
    </div>
    <div class="section-title"><span>本更商约</span><span class="mini-kicker">CONTRACTS · 3+1</span></div>
    <div class="contract-list">${contractHtml || '<div class="feed-empty">本更没有挂出的商约。</div>'}</div>
    <div class="panel-footnote">商约与采办在更末过期。采办单的「报损 / 转包」会留下暗账；暗账到 60 会被六署审计。算力与灯币不足时，按钮会灰掉。</div>
  </div>`;
}

export function councilPanelHtml(state) {
  const meta = PANEL_META.council;
  const prog = endingProgress(state);
  const c = prog.common;
  const r = ENDING_RULES.common;
  const checks = [
    { ok: c.avgTrust >= r.avgTrust, label: `均信 ${fmtNum(c.avgTrust, 1)} / ${r.avgTrust}` },
    { ok: c.allies >= r.minAllies, label: `盟约 ${c.allies} / ${r.minAllies}` },
    { ok: c.minTrust >= r.minTrust, label: `最低信任 ${fmtNum(c.minTrust)} / ${r.minTrust}` },
    { ok: c.corePct >= r.corePct, label: `灯芯 ${fmtNum(c.corePct)}% / ${r.corePct}%` },
    { ok: c.net >= r.net, label: `镜域 ${fmtNum(c.net)} / ${r.net}` },
    { ok: c.street >= r.street, label: `街面 ${fmtNum(c.street)} / ${r.street}` },
    { ok: c.leverage <= r.leverageMax, label: `暗账 ${fmtNum(c.leverage)} ≤ ${r.leverageMax}` },
    { ok: c.sites >= r.sites, label: `灯网 ${c.sites} / ${r.sites}` },
    { ok: c.pop >= r.pop, label: `人口 ${c.pop} / ${r.pop}` },
  ];
  const factionsHtml = FACTION_ORDER.map((id) => {
    const f = FACTIONS[id]; const t = state.trust[id]; const tone = trustTone(t);
    const ally = isAlly(state, id);
    return `<div class="faction-row tone-${tone}" style="--fc:${f.color}">
      <div class="fr-head"><span class="fr-glyph">${f.glyph}</span><div class="fr-name"><strong>${esc(f.name)}</strong><small>${esc(f.leader)} · ${esc(f.leaderAlias)}</small></div><span class="fr-state">${ally ? '盟约' : t < TRUST_THRESHOLDS.hostile ? '翻脸' : trustText(t)}</span><b class="fr-num">${Math.round(t)}</b></div>
      <div class="trust-meter" role="img" aria-label="${esc(f.name)}信任 ${Math.round(t)} / 100"><span style="width:${Math.max(0, Math.min(100, t))}%"></span><i style="left:${TRUST_THRESHOLDS.hostile}%"></i><i style="left:${prog.allyThreshold}%"></i></div>
      <div class="fr-wish"><span>诉求</span>${esc(f.wish)}<em>${ally ? `盟约加成：${esc(f.allyPerk)}` : '盟约线 ' + prog.allyThreshold}</em></div>
    </div>`;
  }).join('');
  const ordersHtml = ORDERS.map((o) => {
    const cd = state.orders[o.id] || 0;
    const cost = orderCost(state, o.id);
    const afford = Object.entries(cost).every(([k, v]) => (state.resources[k] || 0) + 1e-6 >= v);
    const channel = ORDER_CHANNELS[o.channel] || ORDER_CHANNELS.net;
    const ready = cd <= 0.01;
    return `<article class="order-card" style="--oc:${channel.color}" data-order-card="${o.id}">
      <div class="oc-head"><span class="oc-glyph">${o.glyph}</span><div class="oc-name"><strong>${esc(o.name)}</strong><small>${esc(channel.name)} · ${esc(o.en)}</small></div><span class="oc-cd" data-live-order-cd="${o.id}">${ready ? '可发令' : `${Math.ceil(cd)} 秒`}</span></div>
      <p>${esc(o.desc)}</p>
      <div class="oc-effect">${esc(o.effectText)}</div>
      <div class="oc-foot">${costChips(cost)}<button class="btn btn-sm ${ready && afford ? 'btn-primary' : 'btn-outline'}" data-action="order" data-order="${o.id}" data-afford-order="${o.id}" ${!ready ? 'disabled' : ''}>发令</button></div>
    </article>`;
  }).join('');
  const avg = c.avgTrust;
  return spHead(meta) + `<div class="sp-body" id="sp-body">
    <section class="compass">
      <div class="compass-head"><div><span class="mini-kicker">ENDGAME COMPASS / 终局罗盘</span><h3>通往「万灯共治」</h3></div><span class="compass-tag">共治线</span></div>
      <div class="compass-checks">${checks.map((x) => `<span class="cc-check ${x.ok ? 'is-ok' : ''}"><i>${x.ok ? '✓' : '·'}</i>${esc(x.label)}</span>`).join('')}</div>
      <p>七更末若未达共治线：五方中「倾向分」最高且 ≥${ENDING_RULES.factionScore} 的一方将主导终局；五区全占则提前「一灯照彻」。均信 <b>${fmtNum(avg, 1)}</b>，当前盟约 <b>${prog.allies.length}</b> 方。</p>
      <div class="compass-note">当前街区 <b>${prog.captured}/5</b> · 灯网 <b>${prog.sites}/12</b> · 暗账 <b>${fmtNum(c.leverage)}</b></div>
    </section>
    <div class="section-title"><span>五方灯契</span><span class="mini-kicker">TRUST · 28 翻脸 / ${prog.allyThreshold} 盟约</span></div>
    <div class="faction-list">${factionsHtml}</div>
    <div class="section-title"><span>环务令</span><span class="mini-kicker">SIX ORDERS · 冷却以秒计</span></div>
    <div class="order-list">${ordersHtml}</div>
    <div class="panel-footnote">信任 ≥ ${prog.allyThreshold} 即结盟并获对应加成；低于 28 会在下一更派施压队（六署改为审计）。「清街」会迅速抬高街面，但机工、商会与镜域都会记仇。</div>
  </div>`;
}

function unitGroupHtml(state, units) {
  const count = units.length;
  const groups = new Map();
  for (const u of units) groups.set(u.type, (groups.get(u.type) || 0) + 1);
  const totalHp = units.reduce((a, u) => a + Math.max(0, u.hp), 0);
  const maxHp = units.reduce((a, u) => a + u.maxHp, 0);
  const first = units[0];
  const def = UNITS[first.type];
  const sameType = groups.size === 1;
  const orderTxt = units.map((u) => {
    if (u.order === 'attack' && u.target) return '交战中';
    if (u.order === 'move') return '行进中';
    return '待命';
  }).filter((v, i, a) => a.indexOf(v) === i).join(' / ');
  return `<div class="sel-glyph">${def.glyph}</div>
    <div class="sel-main">
      <div class="sel-title"><h3>${esc(sameType ? def.name : '混编守备队')}${count > 1 ? ` <i>× ${count}</i>` : ''}</h3><span class="sel-sub">${esc(sameType ? def.role : '多兵种混编')} · ${esc(orderTxt)}</span></div>
      <div class="sel-subline">${Array.from(groups.entries()).map(([t, n]) => `${esc(UNITS[t].name)} ×${n}`).join(' · ')}</div>
      <div class="sel-hp"><span class="hp-bar"><span style="width:${Math.max(0, Math.min(100, (totalHp / Math.max(1, maxHp)) * 100))}%"></span></span><span>${Math.ceil(totalHp)} / ${maxHp}</span></div>
    </div>
    <div class="sel-actions">
      <button class="btn btn-sm btn-outline" data-action="stop-units">原地待命</button>
      <button class="btn btn-sm btn-ghost" data-action="select-army" title="选中全部作战单位（H）">全选守备队</button>
      <span class="sel-hint">右键地面移动 · 右键敌人/街区攻击</span>
    </div>`;
}

export function selectionHtml(state, ui) {
  if (!state) return '';
  if (ui.placingType) {
    const def = BUILDINGS[ui.placingType];
    return `<div class="sel-glyph accent">${def.glyph}</div><div class="sel-main"><div class="sel-title"><h3>正在布置：${esc(def.name)}</h3><span class="sel-sub">${esc(def.role)}</span></div><div class="sel-subline">在沙盘上选择合法六边格落子 · 右键 / Esc 取消 · 预算 ${costChips(getBuildingCost(state, ui.placingType))}</div></div><div class="sel-actions"><button class="btn btn-sm btn-outline" data-action="cancel-placement">取消布置</button></div>`;
  }
  const units = (ui.selectedUnits || []).map((id) => state.units.find((u) => u.id === id && u.hp > 0)).filter(Boolean);
  if (units.length) return unitGroupHtml(state, units);
  if (ui.selectedBuilding) {
    const b = state.buildings.find((x) => x.id === ui.selectedBuilding);
    if (b) {
      const def = BUILDINGS[b.type];
      const hpPct = Math.round((b.hp / b.maxHp) * 100);
      const status = b.complete ? '运转中' : `施工中 ${Math.round((b.progress || 0) * 100)}%`;
      const extras = [];
      if (def.node) extras.push(`采集 ${def.extract === 'ice' ? '冰晶' : def.extract === 'ore' ? '堇晶' : '氦三'}`);
      if (def.powerCap) extras.push(`供电 +${def.powerCap}`);
      if (def.popCap) extras.push(`人口上限 +${def.popCap}`);
      if (def.defense) extras.push(`炮击 ${def.defense.dmg} · 射程 ${def.defense.range}`);
      if (def.dock) extras.push('远征泊位 +1');
      return `<div class="sel-glyph">${def.glyph}</div><div class="sel-main"><div class="sel-title"><h3>${esc(def.name)}</h3><span class="sel-sub">${esc(def.role)} · ${status}</span></div><div class="sel-subline">${esc(def.desc)}</div><div class="sel-hp"><span class="hp-bar"><span style="width:${hpPct}%"></span></span><span>${Math.ceil(b.hp)} / ${b.maxHp}${extras.length ? ' · ' + extras.join(' · ') : ''}</span></div></div><div class="sel-actions"><button class="btn btn-sm btn-outline" data-action="demolish" data-id="${b.id}">拆除</button><span class="sel-hint">工蜂会自动修补受损建筑；靠近在建建筑可加速施工。</span></div>`;
    }
  }
  if (ui.selectedDistrict) {
    const id = ui.selectedDistrict; const d = state.districts[id]; const def = DISTRICTS[id];
    if (d && def) {
      const own = d.owner;
      const isPlayer = own === 'player';
      const ownerTxt = isPlayer ? '归灯席' : (FACTIONS[own]?.name || '无主');
      const bonus = DISTRICTS[id]?.effectText || '';
      return `<div class="sel-glyph" style="--sg:${isPlayer ? '#7bf5df' : (FACTIONS[own]?.color || '#b7a8c7')}">${id === 'homelamp' ? '灯' : (FACTIONS[own]?.glyph || '街')}</div><div class="sel-main"><div class="sel-title"><h3>${esc(def.name)} <i>· ${esc(ownerTxt)}</i></h3><span class="sel-sub">${esc(def.kicker)} · ${isPlayer ? '己方据点' : '可争夺街区'}</span></div><div class="sel-subline">${esc(def.lore)} ${bonus ? `<b>${esc(bonus)}</b>` : ''}</div><div class="sel-hp"><span class="hp-bar"><span style="width:${Math.round((d.hp / d.maxHp) * 100)}%"></span></span><span>${Math.ceil(d.hp)} / ${d.maxHp}${!isPlayer ? ' · 攻占后原主信任 −25' : ''}</span></div></div><div class="sel-actions"><span class="sel-hint">${isPlayer ? (id === 'homelamp' ? '失守即长夜无灯。守住它。' : '已并入灯网，自动防御 3 格内的敌人。') : '右键点击它，命令选中的作战单位强攻。'}</span></div>`;
    }
  }
  if (ui.inspect?.kind === 'unit') {
    const u = state.units.find((x) => x.id === ui.inspect.id && x.hp > 0);
    if (u) {
      const def = UNITS[u.type];
      return `<div class="sel-glyph" style="--sg:${factionColor(u.owner)}">${def.glyph}</div><div class="sel-main"><div class="sel-title"><h3>${esc(def.name)} <i>· ${esc(factionName(u.owner))}</i></h3><span class="sel-sub">${esc(def.role)}${u.guardOf ? ' · 街区守军' : u.raid ? ' · 突袭中' : ''}</span></div><div class="sel-subline">${esc(def.desc)}</div><div class="sel-hp"><span class="hp-bar enemy"><span style="width:${Math.round((u.hp / u.maxHp) * 100)}%"></span></span><span>${Math.ceil(u.hp)} / ${u.maxHp} · 攻 ${def.dmg || 0} · 程 ${def.range || 0}</span></div></div><div class="sel-actions"><span class="sel-hint">右键点击它，命令选中的作战单位攻击。</span></div>`;
    }
  }
  return `<div class="sel-glyph muted">灯</div><div class="sel-main"><div class="sel-title"><h3>等你的下一道灯令</h3><span class="sel-sub">左键点选 · 拖拽框选 · Shift 加选</span></div><div class="sel-subline"><kbd>右键</kbd> 地面移动 / 敌人或街区攻击 · <kbd>H</kbd> 全选作战单位 · <kbd>空格</kbd> 暂停 · <kbd>F</kbd> 回到归灯站</div></div><div class="sel-actions"><button class="btn btn-sm btn-outline" data-action="select-army">全选守备队</button></div>`;
}

export function starLegendHtml() {
  return `<span><i style="background:#7bf5df"></i>归灯席</span><span><i style="background:#f0b35e"></i>矿盟</span><span><i style="background:#ff5fa2"></i>商会</span><span><i style="background:#8fb4e6"></i>灰隼</span><span><i style="background:#74efc0"></i>机工</span><span><i style="background:#e4e9ff"></i>六署</span><span><i class="dim"></i>尘影</span>`;
}

export function costHtml(cost) { return costChips(cost); }
