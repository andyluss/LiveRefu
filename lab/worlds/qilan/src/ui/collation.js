// 校书有灵 · 图志「校书」页签 / 望潮夜校书录 / 馆运簿往季校书录（v1.4）。
import { icon } from './icons.js';
import {
  COLLATION_PATHS, COLLATION_PATH_BY_ID, COLLATION_CARD_BY_ID, COLLATION_CARDS,
  COLLATION_COMPANIONS, COLLATION_COMPANION_BY_ID, COLLATION_CASES, COLLATION_CASE_BY_ID,
  collationUnlockedCases, collationKindLabel, collationResultLabel, COLLATION_PASSAGES,
  COLLATION_MAX_TURNS, COLLATION_OIL,
} from '../content/collation.js';

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function deckSummary(deckObj) {
  return Object.entries(deckObj).map(([id, n]) => `${COLLATION_CARD_BY_ID[id]?.name || id}×${n}`).join(' · ');
}
function deckCounts(deck) {
  const m = {};
  for (const id of deck || []) m[id] = (m[id] || 0) + 1;
  return m;
}
function deckListHTML(deck) {
  const m = deckCounts(deck);
  return Object.entries(m).map(([id, n]) => { const c = COLLATION_CARD_BY_ID[id]; return c ? `<span class="cl-deck-chip">${esc(c.name)}${n > 1 ? ` ×${n}` : ''}</span>` : ''; }).join('');
}
function caseTitle(cs) { return `${cs.no}《${cs.title}》`; }

function cardFaceHTML(card, attrs = '', extraClass = '', disabled = false, hint = '') {
  return `<button class="cl-card ${extraClass}" type="button" ${attrs} ${disabled ? 'disabled' : ''} title="${esc(hint || card.text)}">
    <span class="cl-cost">${card.cost}</span>
    <span class="cl-seal" aria-hidden="true">${esc(card.seal)}</span>
    <span class="cl-card-name">${esc(card.name)}</span>
    <span class="cl-card-kind">${esc(card.kind)}</span>
    <span class="cl-card-text">${esc(card.text)}</span>
  </button>`;
}

function handCardPlayable(cur, card) {
  if (card.cost > cur.oil) return false;
  if (card.target === 'one' && !cur.doubts.some((d) => !d.done)) return false;
  if (card.effects?.spendDoubt && (cur.doubt || 0) <= 0) return false;
  return true;
}

function battleHTML(cur, ui, state) {
  const cs = COLLATION_CASE_BY_ID[cur.caseId];
  const target = Number.isInteger(ui.target) && cur.doubts[ui.target] && !cur.doubts[ui.target].done ? ui.target : Math.max(0, cur.doubts.findIndex((d) => !d.done));
  const comp = COLLATION_COMPANION_BY_ID[cur.companionId];
  const oilDots = Array.from({ length: Math.max(COLLATION_OIL, cur.oil) }, (_, i) => `<i class="${i < cur.oil ? 'on' : ''}"></i>`).join('');
  return `<div class="cl-battle">
    <div class="cl-battle-head">
      <div><div class="cl-kicker">${esc(cs.no)} · ${esc(cs.en)}</div><h3>${esc(cs.title)}</h3></div>
      <div class="cl-battle-stats">
        <span class="cl-stat is-turn">第 <b>${cur.turn}</b> / ${cur.maxTurns} 回合</span>
        <span class="cl-stat">灯油 <span class="cl-oil">${oilDots}</span><b>${cur.oil}</b></span>
        <span class="cl-stat">存疑 <b>${cur.doubt || 0}</b></span>
        <span class="cl-stat">已校定 <b>${cur.doubts.filter((d) => d.done).length}</b> / ${cur.doubts.length}</span>
      </div>
    </div>
    <p class="cl-case-intro">${esc(cs.intro)}</p>
    <div class="cl-doubts" role="group" aria-label="疑点 · 点一处设为目标">
      ${cur.doubts.map((d, i) => `<button class="cl-doubt ${d.done ? 'is-done' : ''} ${i === target && !d.done ? 'is-target' : ''}" type="button" data-collation-target="${i}" ${d.done ? 'disabled' : ''} aria-pressed="${i === target && !d.done}">
        <span class="cl-kind">${esc(collationKindLabel(d.kind))}</span>
        <span class="cl-doubt-label">${esc(d.label)}</span>
        <span class="cl-doubt-nums">${d.proof} / ${d.need}</span>
        <span class="cl-proofbar"><i style="width:${Math.round((d.proof / d.need) * 100)}%"></i></span>
        ${d.bonus > 0 ? `<em class="cl-mark">批注 +${d.bonus}</em>` : ''}
        ${d.done ? `<span class="cl-done-stamp">${icon('check', 12)} 校定</span>` : (i === target ? '<span class="cl-target-tag">目标</span>' : '')}
      </button>`).join('')}
    </div>
    <p class="cl-target-hint">${icon('quill', 13)} 目标：「${esc(cur.doubts[target]?.label || '—')}」 · 点上面的疑点可换目标；点一张手牌即打出。</p>
    <div class="cl-hand" aria-label="手牌">${cur.hand.map((id, i) => {
      const card = COLLATION_CARD_BY_ID[id];
      if (!card) return '';
      const can = handCardPlayable(cur, card);
      let why = card.text;
      if (card.cost > cur.oil) why = `灯油不够：要 ${card.cost} 点。`;
      else if (card.effects?.spendDoubt && (cur.doubt || 0) <= 0) why = '没有存疑可守。先打「阙疑」攒一点。';
      return cardFaceHTML(card, `data-collation-card="${i}"`, 'cl-hand-card', !can, why);
    }).join('')}</div>
    <div class="cl-battle-foot">
      ${ui.scene
        ? `<button class="cl-scene-ribbon" type="button" data-entity="collation-end-turn" data-collation-action="end-turn"><i>漏</i><span>${cur.turn >= cur.maxTurns ? '翻过最后一把沙' : '翻过沙漏 · 结束本回合'}</span></button>`
        : `<button class="btn btn-primary btn-small" type="button" data-collation-action="end-turn">${cur.turn >= cur.maxTurns ? '结束最后一回合' : '结束本回合'} ${icon('arrowRight', 14)}</button>`}
      ${comp ? `<span class="cl-companion-line">${icon('people', 13)} 同席：${esc(comp.name)} · ${esc(comp.line)}</span>` : ''}
      <span class="cl-turn-note">${cur.turn >= cur.maxTurns ? '这一回合结束就结卷：未清的疑点留作存疑。' : '回合结束会弃掉手牌，再抽 5 张、灯油回 3 点。'}</span>
    </div>
    <div class="cl-log">${(cur.log || []).slice(0, 6).map((l) => `<div class="cl-log-row"><span class="cl-log-dot"></span><span>${esc(l.text)}</span></div>`).join('')}</div>
  </div>`;
}

function resultHTML(cur, pending, state, scene = false) {
  const cs = COLLATION_CASE_BY_ID[pending.caseId];
  const ding = pending.result === 'dingben';
  const cleared = cur ? cur.doubts.filter((d) => d.done).length : 0;
  return `<div class="cl-result ${ding ? 'is-dingben' : 'is-cunyi'}">
    <div class="cl-result-head">
      <span class="cl-result-seal" aria-hidden="true">${ding ? '定' : '存'}</span>
      <div><div class="cl-kicker">A COLLATION CLOSED · 结卷</div><h3>${esc(cs.no)}《${esc(cs.title)}》· ${ding ? '定本' : '存疑本'}</h3></div>
      <div class="cl-result-score"><b>${cleared}</b> / ${cs.doubts.length}<small>疑点落定</small></div>
    </div>
    <p class="cl-result-line">${esc(COLLATION_PASSAGES[pending.result] || '')}</p>
    <div class="cl-result-stats">
      <span>回合 <b>${cur?.turn || '—'}</b> / ${COLLATION_MAX_TURNS}</span>
      <span>存疑道具 <b>${cur?.doubt || 0}</b></span>
      <span>本季定本 <b>${Object.values(state.collation.completed).filter((x) => x.result === 'dingben').length}</b></span>
      ${ding ? '<span class="is-reward">定本回响 <b>+1 烛思</b></span>' : '<span>存疑本 · 不扣分</span>'}
    </div>
    <div class="cl-reward-head"><h4>${icon('scroll', 15)} 挑一张校勘牌，夹进这一季的牌组</h4><small>三选一 · 也可以不取</small></div>
    <div class="cl-rewards">${pending.choices.map((id) => { const c = COLLATION_CARD_BY_ID[id]; return c ? cardFaceHTML(c, `data-collation-reward="${id}"`, 'cl-reward-card') : ''; }).join('')}</div>
    <div class="cl-result-foot"><button class="${scene ? 'cl-scene-link' : 'btn btn-quiet btn-small'}" type="button" data-entity="collation-skip-reward" data-collation-skip-reward>这一卷不取牌，合上这一卷</button></div>
  </div>`;
}

function caseListHTML(state, ui) {
  const scene = !!ui.scene;
  const c = state.collation;
  const unlocked = new Set(collationUnlockedCases(state.phase).map((cs) => cs.id));
  const compId = COLLATION_COMPANION_BY_ID[ui.companion] ? ui.companion : 'tang';
  const comp = COLLATION_COMPANION_BY_ID[compId];
  const avail = COLLATION_CASES.filter((cs) => unlocked.has(cs.id) && !c.completed[cs.id]);
  return `<div class="cl-cases-wrap">
    ${avail.length ? `<div class="cl-companions" role="group" aria-label="同席">
      <div class="cl-comp-head"><span class="cl-kicker">SIT WITH YOU · 同席</span><p>开卷前选一位同席：她的牌只在这一场加入，用后移出。</p></div>
      <div class="cl-comp-btns">${COLLATION_COMPANIONS.map((x) => `<button class="cl-comp-btn ${x.id === compId ? 'is-on' : ''}" type="button" data-collation-companion="${x.id}" aria-pressed="${x.id === compId}"><span class="cl-comp-seal">${esc(x.name[0])}</span><span><b>${esc(x.name)}</b><small>${esc(x.role)}</small></span></button>`).join('')}</div>
      <p class="cl-comp-line">${icon('people', 13)} ${esc(comp.name)}：${esc(comp.line)}</p>
    </div>` : ''}
    <div class="cl-case-list">${COLLATION_CASES.map((cs) => {
      const done = c.completed[cs.id];
      const open = unlocked.has(cs.id);
      return `<article class="cl-case ${done ? 'is-done' : ''} ${!open ? 'is-locked' : ''}">
        <div class="cl-case-head"><span class="cl-case-seal" aria-hidden="true">${esc(cs.seal)}</span><div><div class="cl-kicker">${esc(cs.no)} · ${esc(cs.en)}</div><h3>${esc(cs.title)}</h3></div>${done ? `<span class="cl-case-badge">${collationResultLabel(done.result)} · ${done.cleared}/${done.total}</span>` : (open ? '<span class="cl-case-badge is-open">可开卷</span>' : `<span class="cl-case-badge is-lock">${icon('lock', 12)} 第 ${cs.unlockPhase} 潮开卷</span>`)}</div>
        <p class="cl-case-intro">${esc(cs.intro)}</p>
        <div class="cl-case-doubts">${cs.doubts.map((d) => `<span class="cl-case-doubt"><i>${esc(collationKindLabel(d.kind))}</i>${esc(d.label)}<small>清样 ${d.need}</small></span>`).join('')}</div>
        ${done
          ? `<div class="cl-case-done-line">${icon('check', 13)} ${done.result === 'dingben' ? '定本已落；+1 烛思已记。' : '存疑本已收；不扣分。'}${done.rewardCard ? ` 取牌：${esc(COLLATION_CARD_BY_ID[done.rewardCard]?.name || '')}。` : ' 未取牌。'}</div>`
          : open
            ? `<div class="cl-case-foot"><span>${cs.doubts.length} 处疑点 · ${COLLATION_MAX_TURNS} 回合 · 每回合 ${COLLATION_OIL} 灯油</span><button class="${scene ? 'cl-scene-ribbon' : 'btn btn-primary btn-small'}" type="button" data-entity="collation-start-${cs.id}" data-collation-start="${cs.id}">${scene ? '<i>启</i><span>解开这一卷的系带</span>' : `开卷校书 ${icon('arrowRight', 14)}`}</button></div>`
            : `<div class="cl-case-foot"><span>${icon('lock', 13)} 到第 ${cs.unlockPhase} 潮，这一卷的校笺才会送到案头。</span></div>`}
      </article>`;
    }).join('')}</div>
  </div>`;
}

function rulesHTML() {
  return `<details class="cl-rules"><summary>${icon('info', 13)} 怎么玩 · 校书规则</summary>
    <p><b>一季六卷</b>：第 1 / 3 / 5 / 7 / 9 / 11 潮各开一卷（都在图志「校书」里）；一卷四回合、每回合 3 点灯油，初始抽 5 张，回合结束弃掉手牌再抽 5 张。</p>
    <p><b>清样</b>：点一处疑点设为目标，再点手牌打出。牌上写「清样 N」就是让目标疑点的清样 +N；清样到「需」即校定。对「异文 / 讹字 / 脱文 / 衍文」有加成的牌，会在牌面写明。</p>
    <p><b>批注</b>：<code>批注</code> 让目标下一次受到的清样额外加数；<code>阙疑</code> 攒「存疑」，<code>守阙</code> 可以把存疑变成对所有未定疑点的清样。<code>留白 / 续灯</code> 补灯油；标「本场移出」的牌用完就离场。</p>
    <p><b>结卷</b>：清完所有疑点即「定本」（+1 烛思），四回合用完还有疑点就是「存疑本」（不扣分）。两种都收进校书录，并各给 3 张校勘牌三选一。</p>
    <p><b>同席</b>：开卷前从阿棠 / 阿栎 / 小满 / 听贝中选一位；她的同席牌只加入这一场，用后移出。没有新货币；校书不影响 8 馆运。</p>
  </details>`;
}

function archiveHTML(meta, state) {
  const list = (Array.isArray(meta?.collations) ? meta.collations : []).filter((e) => e && e.start !== state?.startedAt).slice().reverse();
  if (!list.length) return '';
  return `<section class="cl-archive" aria-label="往季校书录">
    <div class="cl-subhead"><div><h3>往季校书录 <small>PAST COLLATIONS</small></h3><span>每一季的校笺都收在馆运簿里；旧卷可以再翻。</span></div><b>${list.length} 季</b></div>
    <div class="cl-archive-list">${list.slice(0, 3).map((e) => `<details class="cl-archive-item">
      <summary><span class="cl-archive-path">${esc(e.pathName || '校书')}</span><span>${e.cases?.length || 0} 卷 · 定本 ${e.dingben || 0} · 存疑 ${e.cunyi || 0}</span>${icon('chevronDown', 14)}</summary>
      <div class="cl-archive-body"><div>${(e.cases || []).map((x) => `<span class="cl-archive-case">${esc(x.no || '')}《${esc(x.title || '')}》· ${collationResultLabel(x.result)}</span>`).join('') || '<small>这一季没有校完一卷。</small>'}</div></div>
    </details>`).join('')}</div>
  </section>`;
}

/** 图志「校书」页签正文。 */
export function collationHTML(state, meta = {}, ui = {}) {
  const archive = archiveHTML(meta, state);
  const c = state?.collation;
  const head = `<div class="cl-head"><div><div class="cl-kicker">校书有灵 · THE COLLATION DESK</div><h2>校书有灵 <small>一季六卷 · 一副校勘牌 · 四回合一卷</small></h2><p>每一卷都有一点错字、脱页或被人改过的地方。选一条校书路，带上同席，把疑点一处一处校定——或者，留作存疑。</p></div></div>`;
  if (!c?.path) {
    return `<div class="cl-wrap">${head}
      <div class="cl-path-intro"><span class="cl-kicker">CHOOSE YOUR WAY · 选一条校书路</span><p>三条路只有初始牌组不同；选定后这一季不再更换。牌组会随着六卷校笺的奖励慢慢长起来。</p></div>
      <div class="cl-paths">${COLLATION_PATHS.map((p) => `<article class="cl-path" style="--pc:${p.color}">
        <div class="cl-path-top"><span class="cl-path-glyph">${esc(p.glyph)}</span><div><div class="cl-kicker">${esc(p.en)}</div><h3>${esc(p.name)}</h3></div><span class="cl-path-count">${Object.values(p.deck).reduce((a, b) => a + b, 0)} 张起手</span></div>
        <p class="cl-path-tag">${esc(p.tagline)}</p><p class="cl-path-desc">${esc(p.desc)}</p>
        <div class="cl-path-deck">${deckSummary(p.deck)}</div>
        ${state ? `<button class="${ui.scene ? 'cl-scene-ribbon cl-path-btn' : 'btn btn-primary btn-small cl-path-btn'}" type="button" data-entity="collation-path-${p.id}" data-collation-path="${p.id}">${ui.scene ? `<i>${esc(p.glyph)}</i><span>抱起这只书函 · ${esc(p.name)}</span>` : `以这条路起卷 ${icon('arrowRight', 14)}`}</button>` : '<small class="cl-path-lock">开季之后可选</small>'}
      </article>`).join('')}</div>
      ${rulesHTML()}
      ${archive}
    </div>`;
  }
  const path = COLLATION_PATH_BY_ID[c.path];
  const doneCount = Object.keys(c.completed || {}).length;
  const ding = Object.values(c.completed || {}).filter((x) => x.result === 'dingben').length;
  const cun = doneCount - ding;
  const statRow = `<div class="cl-stats" aria-label="校书进度">
    <span class="cl-stat is-path" style="--pc:${path.color}">${icon('quill', 12)} ${esc(path.name)}路</span>
    <span class="cl-stat">牌组 <b>${c.deck?.length || 0}</b> 张</span>
    <span class="cl-stat">已校 <b>${doneCount}</b> / 6 卷</span>
    <span class="cl-stat">定本 <b>${ding}</b></span>
    <span class="cl-stat">存疑 <b>${cun}</b></span>
    <span class="cl-stat">当前 <b>${c.current ? (c.current.status === 'settled' ? '待收牌' : `第 ${c.current.turn} 回合`) : '待开卷'}</b></span>
  </div>`;
  const deckDetail = `<details class="cl-deck"><summary>${icon('scroll', 13)} 本季牌组 · ${c.deck?.length || 0} 张 <small>点开看牌</small></summary><div class="cl-deck-chips">${deckListHTML(c.deck)}</div></details>`;
  if (c.pendingReward) {
    return `<div class="cl-wrap cl-wrap-battle">${head}${statRow}${resultHTML(c.current, c.pendingReward, state, !!ui.scene)}${deckDetail}${rulesHTML()}${archive}</div>`;
  }
  if (c.current?.status === 'playing') {
    return `<div class="cl-wrap cl-wrap-battle">${head}${statRow}${battleHTML(c.current, ui, state)}${deckDetail}${rulesHTML()}</div>`;
  }
  return `<div class="cl-wrap">${head}${statRow}${deckDetail}${caseListHTML(state, ui)}${rulesHTML()}${archive}</div>`;
}

/** 望潮夜结尾的校书录（本季校过至少一卷才出现）。 */
export function collationEndingHTML(state) {
  const c = state?.collation;
  if (!c?.path || !Object.keys(c.completed || {}).length) return '';
  const path = COLLATION_PATH_BY_ID[c.path];
  const list = COLLATION_CASES.filter((cs) => c.completed[cs.id]);
  const ding = list.filter((cs) => c.completed[cs.id].result === 'dingben').length;
  return `<section class="ending-collation" aria-label="这一季的校书录">
    <div class="ec-heading"><span class="ec-kicker">校书 · THE COLLATOR’S LEDGER</span><h2>这一季，你在灯下校了几卷</h2><p>不是账，不是分。只是几张被你和同席一起读软的纸。</p></div>
    <div class="ecl-body">
      <div class="ecl-top"><span class="ecl-path" style="--pc:${path.color}">${esc(path.name)}路</span><span>校过 <b>${list.length}</b> 卷</span><span>定本 <b>${ding}</b></span><span>存疑本 <b>${list.length - ding}</b></span><span>牌组 <b>${c.deck?.length || 0}</b> 张</span></div>
      <div class="ecl-list">${list.map((cs) => { const h = c.completed[cs.id]; return `<span class="ecl-case"><b>${esc(cs.no)}《${esc(cs.title)}》</b>${collationResultLabel(h.result)} · ${h.cleared}/${h.total}</span>`; }).join('')}</div>
    </div>
  </section>`;
}

/** 馆运簿里的往季校书录。 */
export function collationGalleryHTML(meta) {
  const list = (Array.isArray(meta?.collations) ? meta.collations : []).slice().reverse();
  if (!list.length) return '';
  return `<section class="gallery-collations" aria-label="往季校书录">
    <div class="gcx-head"><h3>${icon('quill', 17)} 往季校书录</h3><span>${list.length} 季校笺 · 收在馆运簿里</span></div>
    <p class="gcx-lede">有些季，你除了算账，还校完了几卷书。定本与存疑本都算读过。</p>
    <div class="gallery-collation-list">${list.slice(0, 8).map((e) => `<details class="gallery-collation-item">
      <summary><span class="gci-path">${esc(e.pathName || '校书')}路</span><span class="gci-meta">${e.cases?.length || 0} 卷 · 定本 ${e.dingben || 0} · 存疑 ${e.cunyi || 0}</span>${icon('chevronDown', 15)}</summary>
      <div class="gci-body">${(e.cases || []).map((x) => `<span class="ecl-case"><b>${esc(x.no || '')}《${esc(x.title || '')}》</b>${collationResultLabel(x.result)} · ${x.cleared}/${x.total}</span>`).join('') || '<small>这一季没有校完一卷。</small>'}</div>
    </details>`).join('')}</div>
  </section>`;
}
