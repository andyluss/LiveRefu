// v1.6 · 场景实体优先交互：标题场景实体、七窗全屏近景、听潮埠案头、设置小柜。
// 这里只负责“场景里有什么、长什么样”；所有动作仍由 main.js 的 ACTIONS 执行。
import { icon } from './icons.js';
import {
  LOCATIONS, LOCATION_BY_ID, LOOSE_PAGES, TRACKS, TRACK_BY_ID, MODES, MODE_BY_ID,
  ACCESS_POLICIES, BUDGET_MODES, ROBOTS, ROBOT_BY_ID, ROBOT_POLICIES, EDITIONS, EDITION_BY_ID,
  METHODS, METHOD_BY_ID,
} from '../content/world.js';
import { APPRENTICES } from '../content/apprentices.js';
import { VOLUMES } from '../content/volumes.js';
import { ORAL_HISTORIES } from '../content/codex.js';
import { computeEffects, stateWarnings, robotUpgradeInfo, apprenticeStatus, readyForFinale } from '../sim/selectors.js';
import { canStartLesson } from '../sim/engine.js';
import { robotAge, unlockedRobotLogs } from '../content/robotYears.js';
import { isLowTide, shorePart } from '../content/shore.js';
import { tidePoolHTML } from './tidePool.js';

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
const n0 = (v) => Math.round(Number(v) || 0);
const n1 = (v) => (Math.round((Number(v) || 0) * 10) / 10).toString();
const signed = (v) => `${v >= 0 ? '+' : '−'}${Math.abs(n1(v))}`;
const cm = (id, act, extra = '') => `data-entity="${esc(id)}" data-act="${act}" ${extra}`;
const exitBtn = (loc) => `<button class="sf-exit" type="button" data-entity="${loc}-exit" data-act="close-panel" data-key="sf-exit" aria-label="回到岛上">${icon('arrowLeft', 16)}<span>回到岛上</span></button>`;

/* ── 设置 ─────────────────────────────────────────────────────────────── */
export function settingsHTML(meta) {
  const on = !!meta?.settings?.uiButtons;
  return `<div class="settings-sheet">
    <header class="sf-head settings-head">
      <div><div class="sf-kicker">SETTINGS · 小柜</div><h2 id="sheet-title">听卷人的小柜</h2><p class="sf-lede">世界在眼前。这里只放几样“怎么碰它”的设置。</p></div>
      <button class="icon-btn sf-close" type="button" data-action="close-modal" aria-label="合上小柜">${icon('close', 20)}</button>
    </header>
    <section class="settings-block">
      <div class="settings-kicker">交互 · HOW YOU TOUCH</div>
      <div class="settings-now"><span class="settings-dot" aria-hidden="true"></span><div><b>场景实体（默认）</b><p>走到、点到、摸摸岛上的东西：铜环、书、灯、石头、学徒。操作在东西身上，不在按钮列表里。</p></div></div>
      <button class="scene-switch ${on ? 'is-on' : ''}" type="button" role="switch" aria-checked="${on}" data-action="toggle-ui-buttons" data-key="settings-uiButtons">
        <span class="scene-switch-main"><b>显示界面按钮（备选）</b><small>${on ? '已打开：原有的 HUD、底栏七窗、图钉与面板按钮都回来了；场景实体仍可使用。' : '默认关闭。想用原来的按钮时，把它打开；实体仍照常可用。'}</small></span>
        <span class="scene-switch-track" aria-hidden="true"><i></i></span>
      </button>
      <p class="settings-hint">${icon('info', 13)} 设置页是唯一保留常规界面的系统入口。切换后立刻生效；偏好保存在本机，跨季保留。</p>
    </section>
    <section class="settings-block">
      <div class="settings-kicker">当下 · THIS SEASON</div>
      <div class="settings-facts"><div><small>交互</small><b>${on ? '场景实体 + 界面按钮' : '场景实体'}</b></div><div><small>存档</small><b>${meta?.endings?.length ? `馆运簿 ${meta.endings.length} / 8` : '尚无落定馆运'}</b></div><div><small>版本</small><b>v1.6 · 场景实体优先</b></div></div>
    </section>
    <footer class="settings-foot"><span>把按钮收进抽屉，不代表把路收窄；需要的人随时可以打开。</span><button class="btn btn-primary btn-small" type="button" data-action="close-modal">合上小柜</button></footer>
  </div>`;
}

/* ── 标题场景实体 ───────────────────────────────────────────────────────── */
export function titleSceneHTML(state, meta, { soundWanted = false } = {}) {
  const label = !state ? '接住听卷铜环' : state.ended ? '续看上一季馆运' : '续守上一潮';
  const sub = !state ? '把铜环拿在手里，听一听这一季的潮' : state.ended ? '这一季的灯已经落定；翻看落下来的字' : '铜环还带着上一潮的体温';
  return `<div class="ts-entities">
    <button class="ts-ring" type="button" data-entity="title-ring" data-act="primary" aria-label="${label}">
      <span class="ts-ring-art" aria-hidden="true"><i>听</i></span>
      <span class="ts-ring-copy"><b>${label}</b><small>${sub}</small></span>
      <span class="ts-ring-arrow" aria-hidden="true">${icon('arrowRight', 18)}</span>
    </button>
    <div class="ts-meta">
      <button class="ts-obj ts-book" type="button" data-entity="title-book" data-act="open-codex"><i>志</i><b>翻开图志</b></button>
      <button class="ts-obj ts-ledger" type="button" data-entity="title-ledger" data-act="open-endings"><i>册</i><b>馆运簿</b><small>${meta?.endings?.length || 0} / 8</small></button>
      <button class="ts-obj ts-plank" type="button" data-entity="title-howto" data-act="open-howto"><i>示</i><b>读木牌</b></button>
      <button class="ts-obj ts-chime" type="button" data-entity="title-chime" data-act="toggle-sound"><i>铃</i><b>风铃 · ${soundWanted ? '响' : '静'}</b></button>
      ${state ? `<button class="ts-obj ts-new" type="button" data-entity="title-new" data-act="new-game"><i>芽</i><b>另开新季</b></button>` : ''}
    </div>
    <p class="ts-note">标题上的铜环、书、铜册、木牌与风铃，都是可以碰的东西。</p>
  </div>`;
}

/* ── 潮心馆 ─────────────────────────────────────────────────────────────── */
function heartSceneHTML(state, ui) {
  const fx = computeEffects(state);
  const sel = [0, 1, 2].includes(ui.slotEdit) ? ui.slotEdit : 0;
  const cur = state.slots[sel] || null;
  const curTrack = cur ? TRACK_BY_ID[cur.track] : null;
  const slots = [0, 1, 2].map((i) => {
    const slot = state.slots[i];
    const tr = slot ? TRACK_BY_ID[slot.track] : null;
    const md = slot ? MODE_BY_ID[slot.mode] : null;
    return `<button class="sf-orb ${slot ? 'is-filled' : 'is-empty'} ${i === sel ? 'is-sel' : ''}" type="button" ${cm(`heart-slot-${i}`, 'scene-pick-slot', `data-slot="${i}" data-key="heart-slot-${i}" aria-pressed="${i === sel}"`)} style="--tc:${tr?.color || '#72b8ab'}">
      <span class="sf-orb-num">0${i + 1}</span>
      <span class="sf-orb-glyph" aria-hidden="true">${slot ? esc(tr.glyph) : '空'}</span>
      <span class="sf-orb-name">${slot ? `${esc(tr.name)} · ${esc(md.name)}` : '一股空着的潮眼'}</span>
      <small>${slot ? '点一下，重新定这扇潮眼' : '点一下，放上卷种石与读法签'}</small>
    </button>`;
  }).join('');
  const trackStones = TRACKS.map((t) => `<button class="sf-stone ${cur?.track === t.id ? 'is-on' : ''}" type="button" ${cm(`heart-track-${t.id}`, 'slot-track', `data-slot="${sel}" data-track="${t.id}" data-key="heart-track-${sel}-${t.id}" aria-pressed="${cur?.track === t.id}"`)} style="--tc:${t.color}">
    <i>${esc(t.glyph)}</i><b>${esc(t.name)}</b><small>${esc(t.bonusText)}</small><em>${t.id === cur?.track ? '已放在石座上' : '放上石座'}</em>
  </button>`).join('');
  const modeSeals = MODES.map((m) => `<button class="sf-seal ${cur?.mode === m.id ? 'is-on' : ''}" type="button" ${cm(`heart-mode-${m.id}`, 'slot-mode', `data-slot="${sel}" data-mode="${m.id}" data-key="heart-mode-${sel}-${m.id}" aria-pressed="${cur?.mode === m.id}" ${!cur ? 'disabled' : ''}`)}>
    <i>${esc(m.glyph)}</i><b>${esc(m.name)}</b><small>${esc(m.long)}</small>
  </button>`).join('');
  const rates = [
    ['pages', '活页'], ['insight', '烛思'], ['readers', '阅众'], ['trust', '公信'], ['boundary', '边界'], ['morale', '馆心'],
  ].map(([k, label]) => `<span><small>${label}</small><b>${signed(fx.rates?.[k] || 0)}</b></span>`).join('');
  return `<div class="scene-focus sf-heart" data-scene-focus="heart">
    <header class="sf-head">${exitBtn('heart')}<div><div class="sf-kicker">${icon('spark', 13)} 潮心馆 · THE TIDAL HEART</div><h2>三股潮眼，映着三种读法</h2></div><span class="sf-badge">藏卷 ${n0(state.curated ? Object.values(state.curated).filter(Boolean).length : 0)} / 18</span></header>
    <p class="sf-lede">三股潮眼绕着树根缓缓转动。点一座潮眼石座，选一枚卷种石，再放一枚读法签——水镜里的潮水会立刻变向。</p>
    <div class="sf-orbs" role="group" aria-label="三股潮眼">${slots}</div>
    <div class="sf-bench">
      <div class="sf-bench-head"><span class="sf-bench-kicker">石台上的选择</span><b>第 ${sel + 1} 股潮眼</b><small>${cur ? `${esc(curTrack.name)} · ${esc(MODE_BY_ID[cur.mode]?.name || '')}` : '空着：先放一枚卷种石'}</small></div>
      <div class="sf-bench-row"><span class="sf-bench-label">卷种石</span><div class="sf-stones">${trackStones}</div></div>
      <div class="sf-bench-row"><span class="sf-bench-label">读法签</span><div class="sf-seals">${modeSeals}</div></div>
    </div>
    <div class="sf-readout"><div class="sf-readout-kicker">三股合流 · 本潮预计</div><div class="sf-rates">${rates}<span><small>卷贝 / 潮</small><b>${signed(fx.cash?.craft || 0)}</b></span></div><p>退潮时烛思 ×1.25，涨潮时活页 ×1.2；卷贝在每潮结束时结算。</p></div>
    <p class="sf-hint">${icon('info', 13)} 换卷种时保留读法；没定卷种的空潮眼，读法签还按不下去。</p>
  </div>`;
}

/* ── 育才院 ─────────────────────────────────────────────────────────────── */
function academySceneHTML(state, ui) {
  const pickedRaw = ui.scenePick?.startsWith('app:') ? ui.scenePick.slice(4) : null;
  const picked = APPRENTICES.find((a) => a.id === pickedRaw) || APPRENTICES.find((a) => !state.apprentices[a.id].graduated) || APPRENTICES[0];
  const info = picked; const a = state.apprentices[info.id];
  const st = apprenticeStatus(state, info.id);
  const people = APPRENTICES.map((p) => {
    const ap = state.apprentices[p.id];
    const mark = ap.graduated ? '已出师' : ap.task ? '在读' : ap.stage >= 3 ? '可答辩' : '在学';
    return `<button class="sf-person ${p.id === info.id ? 'is-sel' : ''} ${ap.graduated ? 'is-grad' : ''}" type="button" ${cm(`academy-person-${p.id}`, 'scene-pick', `data-pick="app:${p.id}" data-key="academy-person-${p.id}" aria-pressed="${p.id === info.id}"`)} style="--ac:${p.color}">
      <i>${esc(p.glyph || p.name[0])}</i><b>${esc(p.name)}</b><small>${esc(p.role)} · ${mark}</small>
    </button>`;
  }).join('');
  let detail = '';
  if (a.graduated) {
    detail = `<div class="sf-grad"><span class="sf-stamp">出师</span><div><b>${esc(info.name)} 已经出师</b><p>${esc(info.fate || '她带着自己的课业，去往了自己选的地方。')}</p></div></div>`;
  } else if (a.task) {
    const m = METHOD_BY_ID[a.task.methodId] || METHOD_BY_ID.close;
    const total = a.task.totalSec || 1; const remain = Math.max(0, a.task.remainingSec || 0); const pct = Math.min(100, Math.max(0, (1 - remain / total) * 100));
    detail = `<div class="sf-task"><div><b>${esc(m.name)} · 第 ${a.stage + 1} 程</b><small>还剩 ${Math.ceil(remain)} 秒 · 潮钟走过这一程，她会带回一段课记</small></div><div class="sf-bar"><i style="width:${pct}%"></i></div><p>${esc(m.blurb || m.detail || '')}</p></div>`;
  } else if (a.stage >= 3) {
    detail = `<div class="sf-defense"><div><b>三段课业已满</b><p>${esc(info.defenseReadyText || '她准备好了。把答辩铜铃摇响吧。')}</p></div><button class="sf-bell" type="button" ${cm(`academy-defense-${info.id}`, 'start-defense', `data-app="${info.id}" data-key="academy-defense-${info.id}"`)}><i>铃</i><span>摇响答辩铃</span></button></div>`;
  } else {
    const nextStage = info.stages?.[a.stage];
    const methods = METHODS.map((m) => {
      const can = canStartLesson(state, info.id, m.id);
      const liked = info.likedMethod === m.id;
      const cost = m.cost.pages ? `−${m.cost.pages} 活页` : m.cost.insight ? `−${m.cost.insight} 烛思` : '免费';
      return `<button class="sf-method ${liked ? 'is-liked' : ''}" type="button" ${cm(`academy-method-${info.id}-${m.id}`, 'start-lesson', `data-app="${info.id}" data-method="${m.id}" data-key="academy-method-${info.id}-${m.id}" ${can ? '' : 'disabled'}`)} aria-label="${esc(m.name)}：${esc(m.detail)}">
        <i>${esc(m.glyph || m.name[0])}</i><b>${esc(m.name)}${liked ? '<em>合拍</em>' : ''}</b><small>${m.phases} 潮 · ${cost}</small><span>${esc((m.detail || '').replace(/^.*?→ /, ''))}</span>
      </button>`;
    }).join('');
    detail = `<div class="sf-methods"><div class="sf-row-head"><b>下一程 · ${esc(nextStage?.name || '')} · ${esc(nextStage?.title || '')}</b><small>合拍教法：${esc(METHOD_BY_ID[info.likedMethod]?.name || '')}（${esc(info.likedNote || '')}）</small></div><div class="sf-method-grid">${methods}</div></div>`;
  }
  return `<div class="scene-focus sf-academy" data-scene-focus="academy">
    <header class="sf-head">${exitBtn('academy')}<div><div class="sf-kicker">${icon('quill', 13)} 育才院 · HOUSE OF CULTIVATION</div><h2>走到她们的课桌旁</h2></div><span class="sf-badge">学徒 3 位 · 出师 ${APPRENTICES.filter((p) => state.apprentices[p.id].graduated).length} / 3</span></header>
    <p class="sf-lede">半开的圆形讲堂，六盏风灯。点一个人，走到她的课桌旁；下一程的教法物就在桌上。带读一程要花时间，出师那天由她自己选去处。</p>
    <div class="sf-people">${people}</div>
    <div class="sf-person-detail" style="--ac:${info.color}">
      <div class="sf-person-head"><span class="sf-person-glyph">${esc(info.glyph || info.name[0])}</span><div><h3>${esc(info.name)} <small>${esc(info.age)} 岁 · ${esc(info.role)}</small></h3><p>“${esc(info.quote || '')}”</p></div><span class="sf-bond">羁绊 <b>${a.bond || 0}</b></span></div>
      <div class="sf-stage-pips">${(info.stages || []).map((s, i) => `<span class="${i < a.stage || a.graduated ? 'is-done' : i === a.stage ? 'is-now' : ''}"><i>${i < a.stage || a.graduated ? '✓' : i + 1}</i><b>${esc(s.name)}</b><small>${esc(s.title)}</small></span>`).join('')}</div>
      ${detail}
    </div>
    <p class="sf-hint">${icon('info', 13)} 课业在潮钟走过时完成；离开这扇窗，潮钟会重新走。若望潮夜已到，没出师的学徒会带着未完的课业进入后来。</p>
  </div>`;
}

/* ── 织卷坊 ─────────────────────────────────────────────────────────────── */
function atelierSceneHTML(state, ui) {
  const trackId = TRACK_BY_ID[ui.atelierTrack] ? ui.atelierTrack : 'nature';
  const track = TRACK_BY_ID[trackId];
  const vols = VOLUMES.filter((v) => v.track === trackId);
  let pickedId = ui.scenePick?.startsWith('vol:') ? ui.scenePick.slice(4) : null;
  if (!pickedId || !vols.some((v) => v.id === pickedId)) pickedId = (vols.find((v) => !state.curated[v.id]) || vols[0])?.id || null;
  const v = vols.find((x) => x.id === pickedId) || vols[0];
  const edId = state.curated[v.id];
  const ed = edId ? EDITION_BY_ID[edId] : null;
  const count = Object.values(state.curated || {}).filter(Boolean).length;
  const tcount = vols.filter((x) => state.curated[x.id]).length;
  const tracks = TRACKS.map((t) => {
    const n = VOLUMES.filter((x) => x.track === t.id && state.curated[x.id]).length;
    return `<button class="sf-bookmark ${t.id === trackId ? 'is-on' : ''}" type="button" ${cm(`atelier-track-${t.id}`, 'atelier-track', `data-track="${t.id}" data-key="atelier-track-${t.id}" aria-pressed="${t.id === trackId}"`)} style="--tc:${t.color}"><i>${esc(t.glyph)}</i><b>${esc(t.name)}</b><small>${n} / 3</small></button>`;
  }).join('');
  const spines = vols.map((x) => {
    const done = !!state.curated[x.id];
    return `<button class="sf-spine ${x.id === v.id ? 'is-sel' : ''} ${done ? 'is-done' : ''}" type="button" ${cm(`atelier-volume-${x.id}`, 'scene-pick', `data-pick="vol:${x.id}" data-key="atelier-volume-${x.id}" aria-pressed="${x.id === v.id}"`)} style="--tc:${track.color}"><span>《</span><b>${esc(x.title)}</b><span>》</span><small>${esc(x.author || '')}${done ? ' · 已入藏' : ''}</small></button>`;
  }).join('');
  let detail = '';
  if (ed) {
    detail = `<div class="sf-volume-detail is-curated" style="--tc:${track.color}"><div class="sf-row-head"><b>《${esc(v.title)}》 <small>已入藏 · ${esc(ed.name)}</small></b><span class="sf-stamp is-small">藏</span></div><blockquote>${esc(v.excerpt || '')}</blockquote><p>${esc(v.inscription || '')}</p></div>`;
  } else {
    const eds = EDITIONS.map((e) => {
      const can = state.pages + 1e-6 >= e.pages;
      return `<button class="sf-edition" type="button" ${cm(`atelier-edition-${v.id}-${e.id}`, 'curate', `data-volume="${v.id}" data-edition="${e.id}" data-key="atelier-edition-${v.id}-${e.id}" ${can ? '' : 'disabled'}`)} aria-label="以${esc(e.name)}入藏《${esc(v.title)}》"><i>${esc(e.glyph)}</i><b>${esc(e.name)}</b><small>${e.pages} 页 · ${esc(e.detail || e.desc || '')}</small></button>`;
    }).join('');
    detail = `<div class="sf-volume-detail" style="--tc:${track.color}"><div class="sf-row-head"><b>《${esc(v.title)}》 <small>${esc(v.author)} · ${esc(v.year)} · 未校勘</small></b><span class="sf-wait">等一双手</span></div><p>${esc(v.teaser || '')}</p><div class="sf-edition-row">${eds}</div></div>`;
  }
  const mm = state.mending || { books: 0, mendedBooks: 0 };
  const canMend = mm.books > 0 && state.pages >= 2 && state.insight >= 1;
  return `<div class="scene-focus sf-atelier" data-scene-focus="atelier">
    <header class="sf-head">${exitBtn('atelier')}<div><div class="sf-kicker">${icon('scroll', 13)} 织卷坊 · THE BINDERY</div><h2>抽下一卷，压进一种装帧</h2></div><span class="sf-badge">藏卷 ${count} / 18</span></header>
    <p class="sf-lede">把潮眼长出的散页校勘、穿线、压平，缝成藏卷。先翻书架上的书签，再抽下一本书；三种装帧样本就在手边。</p>
    <div class="sf-bookmarks">${tracks}</div>
    <div class="sf-atelier-stage">
      <div class="sf-shelf" style="--tc:${track.color}"><div class="sf-shelf-cap">${esc(track.name)} · ${tcount} / 3 已入藏</div>${spines}</div>
      ${detail}
    </div>
    <div class="sf-mending"><div><span class="sf-mending-ico" aria-hidden="true">修</span><div><b>窗边的受潮旧书 <small>${mm.books > 0 ? `还有 ${mm.books} 册等着` : '暂时没有受潮的旧书'}</small></b><p>掀开鼓起来的书页，垫上吸水纸。书没有变新；它只是又可以被借走了。</p></div></div><button class="sf-mend ${canMend ? '' : 'is-off'}" type="button" ${cm('atelier-mend-book', 'mend-book', `data-key="atelier-mend-book" ${canMend ? '' : 'disabled'}`)}>${canMend ? '铺纸 · 修回架上' : (mm.books <= 0 ? '等下一回潮水' : '活页 / 烛思还不够')}</button></div>
    <p class="sf-hint">${icon('info', 13)} 每卷一入藏，同卷种潮眼永久 +12%；入藏版本影响当刻烛思 / 阅众 / 卷贝 / 馆心，并写进图志「卷灵」。</p>
  </div>`;
}

/* ── 青芷账房 ───────────────────────────────────────────────────────────── */
function ledgerSceneHTML(state) {
  const fx = computeEffects(state);
  const c = fx.cash || {};
  const crowdNext = state.crowdFunds === 0 ? 55 : 35;
  const crowdLeft = 2 - state.crowdFunds;
  const crowdBlocked = state.crowdFunds >= 2 || state.phase - state.lastCrowdPhase < 2;
  const commissionLeft = 3 - state.commissions;
  const canCommission = state.commissions < 3 && state.pages >= 6;
  const access = ACCESS_POLICIES.map((p) => `<button class="sf-plaque ${state.accessPolicy === p.id ? 'is-on' : ''}" type="button" ${cm(`ledger-access-${p.id}`, 'set-access', `data-id="${p.id}" data-key="ledger-access-${p.id}" aria-pressed="${state.accessPolicy === p.id}"`)}><i>${esc(p.glyph)}</i><b>${esc(p.name)}</b><small>${esc(p.desc)}</small></button>`).join('');
  const budget = BUDGET_MODES.map((b) => `<button class="sf-plaque ${state.budgetMode === b.id ? 'is-on' : ''}" type="button" ${cm(`ledger-budget-${b.id}`, 'set-budget', `data-id="${b.id}" data-key="ledger-budget-${b.id}" aria-pressed="${state.budgetMode === b.id}"`)}><i>${esc(b.glyph)}</i><b>${esc(b.name)}</b><small>${esc(b.desc)}</small></button>`).join('');
  const ledgers = state.ledger.slice(-3).reverse().map((l) => `<div class="sf-ledger-row"><span><b>第 ${l.phase} 潮 · ${esc(l.dayLabel || '')} ${esc(l.partName || '')}</b><small>收 ${l.income} · 支 ${l.expenses}${l.loan ? ` · 借款${l.loan.status === 'repaid' ? '已还' : '违约'} ${l.loan.amount}` : ''}</small></span><b class="${l.net >= 0 ? 'pos' : 'neg'}">${signed(l.net)}</b><em>余 ${n0(l.cashAfter)}</em></div>`).join('');
  return `<div class="scene-focus sf-ledger" data-scene-focus="ledger">
    <header class="sf-head">${exitBtn('ledger')}<div><div class="sf-kicker">${icon('cash', 13)} 青芷账房 · THE QINGZHI LEDGER</div><h2>账是冷的，账后面的人得是热的</h2></div><span class="sf-badge">账上 ${n0(state.cash)} 贝</span></header>
    <div class="sf-ledger-top"><div class="sf-money"><small>账上卷贝</small><b class="${state.cash < 0 ? 'neg' : ''}">${n0(state.cash)}<i> 贝</i></b></div><div><small>本潮净额</small><b class="${(c.net || 0) >= 0 ? 'pos' : 'neg'}">${signed(c.net || 0)}</b></div><div><small>结算后预计</small><b>${n0(c.projectedCash ?? state.cash)} 贝</b></div></div>
    <div class="sf-ledger-grid">
      <section class="sf-ledger-block"><div class="sf-row-head"><b>共阅方案 <small>门开多大，灯怎么续</small></b><span>1 / 3</span></div><div class="sf-plaques">${access}</div></section>
      <section class="sf-ledger-block"><div class="sf-row-head"><b>用度 <small>多一勺灯油，还是多一分余粮</small></b><span>1 / 3</span></div><div class="sf-plaques">${budget}</div></section>
      <section class="sf-ledger-block"><div class="sf-row-head"><b>周转与借款 <small>能自己周转，就别轻易欠潮水</small></b></div>
        <div class="sf-ledger-acts">
          <button class="sf-ledger-act" type="button" ${cm('ledger-crowdfund', 'crowdfund', `data-key="ledger-crowdfund" ${crowdBlocked ? 'disabled' : ''}`)}><i>筹</i><span><b>发起共筹</b><small>${crowdBlocked ? (crowdLeft <= 0 ? '这一季已筹满' : '再等一潮') : `下一次可得 ${crowdNext} 贝 · 公信 −1 / 馆心 +1`}</small></span></button>
          <button class="sf-ledger-act" type="button" ${cm('ledger-commission', 'commission', `data-key="ledger-commission" ${canCommission ? '' : 'disabled'}`)}><i>工</i><span><b>接一单代工修裱</b><small>${state.commissions >= 3 ? '本季已接满' : '−6 活页 → +16 卷贝'} · 已接 ${state.commissions} / 3</small></span></button>
          ${state.loan ? `<button class="sf-ledger-act" type="button" ${cm('ledger-repay', 'repay-loan', `data-key="ledger-repay" ${state.cash >= state.loan.dueAmount ? '' : 'disabled'}`)}><i>还</i><span><b>提前还清借款</b><small>借据还在算盘下 · 到期 ${state.loan.dueAmount} 贝 / 第 ${state.loan.duePhase} 潮</small></span></button>` : `<button class="sf-ledger-act" type="button" ${cm('ledger-loan', 'take-loan', `data-key="ledger-loan" ${state.flags.loanTaken ? 'disabled' : ''}`)}><i>借</i><span><b>向文脉银行借 120 贝</b><small>${state.flags.loanTaken ? '本季已借过' : '4 潮后还 140 贝 · 每季一次'}</small></span></button>`}
        </div>
      </section>
    </div>
    <details class="sf-ledger-book"><summary>${icon('book', 14)} 翻开账本 · 这一潮的进出与上潮账册</summary><div class="sf-ledger-lines">${(c.lines || []).map((l) => `<div class="sf-ledger-row"><span>${esc(l.label)}${l.detail ? `<small>${esc(l.detail)}</small>` : ''}</span><b class="${l.amount >= 0 ? 'pos' : 'neg'}">${signed(l.amount)}</b></div>`).join('')}</div>${ledgers ? `<div class="sf-ledger-history">${ledgers}</div>` : '<p class="sf-empty">第一潮的账还在等入夜。</p>'}</details>
    <p class="sf-hint">${icon('info', 13)} 点桌上的阅览牌与用度壶，方案会立刻改；筹来的卷贝会送到这只匣子里。</p>
  </div>`;
}

/* ── 缄默库 ─────────────────────────────────────────────────────────────── */
function quietSceneHTML(state, ui) {
  const coPilot = state.robotPolicy === 'copilot';
  const sealed = state.robotPolicy === 'sealed';
  const restingId = state.robotRest && state.robotRest.phase === state.phase ? state.robotRest.id : null;
  const pickedRaw = ui.scenePick?.startsWith('robot:') ? ui.scenePick.slice(6) : null;
  const r = ROBOT_BY_ID[pickedRaw] || ROBOTS[0];
  const lv = state.robots[r.id] || 1;
  const up = robotUpgradeInfo(state, r.id);
  const isRest = restingId === r.id;
  const otherRest = !!restingId && !isRest;
  const logs = unlockedRobotLogs(state, r.id);
  const openLogs = logs.filter((l) => l.unlocked);
  const lockedN = logs.length - openLogs.length;
  const policies = ROBOT_POLICIES.map((p) => `<button class="sf-seal-policy ${state.robotPolicy === p.id ? 'is-on' : ''}" type="button" ${cm(`quiet-policy-${p.id}`, 'set-robot-policy', `data-id="${p.id}" data-key="quiet-policy-${p.id}" aria-pressed="${state.robotPolicy === p.id}"`)}><i>${esc(p.glyph)}</i><b>${esc(p.name)}</b><small>${esc(p.desc)}</small></button>`).join('');
  const robots = ROBOTS.map((x) => {
    const l = state.robots[x.id] || 1;
    return `<button class="sf-robot ${x.id === r.id ? 'is-sel' : ''} ${sealed ? 'is-sealed' : ''}" type="button" ${cm(`quiet-robot-${x.id}`, 'scene-pick', `data-pick="robot:${x.id}" data-key="quiet-robot-${x.id}" aria-pressed="${x.id === r.id}"`)} style="--rc:${x.color}"><i>${esc(x.glyph)}</i><b>${esc(x.name)}</b><small>限位 ${l} / 3${restingId === x.id ? ' · 轮休中' : ''}</small></button>`;
  }).join('');
  return `<div class="scene-focus sf-quiet" data-scene-focus="quiet">
    <header class="sf-head">${exitBtn('quiet')}<div><div class="sf-kicker">${icon('boundary', 13)} 缄默库 · THE QUIET VAULT</div><h2>三台机器，三枚政策印</h2></div><span class="sf-badge">人机边界 ${n0(state.boundary)}</span></header>
    <p class="sf-lede">三台受控的缄默机在这里充电、归架、补纸、检索。它们只做窄任务，每一条日志都要人复核。三缄不是捆住机器的绳，是递给人的扶手。</p>
    <div class="sf-policy-seals">${policies}</div>
    <div class="sf-robots">${robots}</div>
    <div class="sf-robot-detail" style="--rc:${r.color}">
      <div class="sf-robot-top"><span class="sf-robot-glyph">${esc(r.glyph)}</span><div><small class="sf-kicker">${esc(r.code)} · ${esc(r.en)}</small><h3>${esc(r.name)} <small>${esc(r.role)}</small></h3></div><span class="sf-lv">${[1, 2, 3].map((i) => `<i class="${i <= lv ? 'on' : ''}"></i>`).join('')}<small>限位 ${lv} / 3</small></span></div>
      <p>${esc(r.desc)}</p>
      <div class="sf-robot-effect"><span>${sealed ? '封存中，效果静默' : isRest ? '轮休中 · 这一潮只休息，不工作' : esc(r.effect(lv, coPilot))}</span><em>“${esc(r.limit)}”</em></div>
      ${openLogs.length ? `<div class="sf-robot-logs">${openLogs.map((l) => `<p><b>${esc(l.title)}</b> ${esc(l.text)}</p>`).join('')}</div>` : ''}
      ${lockedN ? `<p class="sf-locked">${icon('lock', 12)} 还有 ${lockedN} 页旧日志没翻出来：再守几潮，或让它轮休一潮。</p>` : ''}
      <div class="sf-robot-actions">
        <button class="sf-rbtn" type="button" ${cm(`quiet-rest-${r.id}`, 'rest-robot', `data-robot="${r.id}" data-key="quiet-rest-${r.id}" ${sealed || isRest || otherRest ? 'disabled' : ''}`)}>${isRest ? '轮休中 · 下一潮回岗' : otherRest ? '这潮已有一台在歇' : '让它轮休一潮'}</button>
        ${up.maxed ? `<span class="sf-maxed">限位器已到最高档</span>` : `<button class="sf-rbtn" type="button" ${cm(`quiet-upgrade-${r.id}`, 'upgrade-robot', `data-robot="${r.id}" data-key="quiet-upgrade-${r.id}" ${up.canAfford ? '' : 'disabled'}`)}>紧一格限位器 · ${up.cost.cash} 贝 + ${up.cost.insight} 烛思</button>`}
      </div>
      <p class="sf-hint">${icon('info', 13)} 机龄 ${robotAge(state)} 潮 · 三缄：不代答 · 不擅断 · 不越夜。</p>
    </div>
    <p class="sf-hint">${icon('info', 13)} 三缄：边界每潮 +0.5；共驾：机器效果 ×1.25、边界每潮 −1.8；封存：机器不生效、边界 +0.9、馆心 −0.4。</p>
  </div>`;
}

/* ── 浮根圃（含后园潮池 / 听风滩） ───────────────────────────────────────── */
function gardenSceneHTML(state, ui, worldFailed = false) {
  const low = isLowTide(state.phase);
  const part = shorePart(state.phase);
  const found = new Set(state.foundPages || []);
  const oralSel = ui.scenePick?.startsWith('oral:') ? Number(ui.scenePick.slice(5)) : 0;
  const oral = ORAL_HISTORIES[oralSel] || ORAL_HISTORIES[0];
  const stones = ORAL_HISTORIES.map((o, i) => `<button class="sf-oral-stone ${i === oralSel ? 'is-sel' : ''}" type="button" ${cm(`garden-oral-${i}`, 'scene-pick', `data-pick="oral:${i}" data-key="garden-oral-${i}" aria-pressed="${i === oralSel}"`)}><i>石</i><b>${esc(o.title)}</b><small>${esc(o.teller || '岛民')}</small></button>`).join('');
  const mm = state.mending || { scraps: 0, mendedScraps: 0 };
  const canScrap = (mm.scraps || 0) > 0 && state.insight >= 1;
  const loose = LOOSE_PAGES.map((p) => `<span class="sf-loose ${found.has(p.id) ? 'is-found' : ''}"><i>${found.has(p.id) ? '✓' : '页'}</i>${esc(p.title)}</span>`).join('');
  const n = Object.values(shoreLogOfSafe(state)).reduce((a, b) => a + (Number(b) || 0), 0);
  return `<div class="scene-focus sf-garden" data-scene-focus="garden">
    <header class="sf-head">${exitBtn('garden')}<div><div class="sf-kicker">${icon('sprout', 13)} 浮根圃 · THE ROOT GARDEN</div><h2>听根、石阶，与后园那一池潮水</h2></div><span class="sf-badge">游页 ${found.size} / ${LOOSE_PAGES.length}</span></header>
    <p class="sf-lede">万卷岛最老的一片园子。三块口述石收着岛民的口述、歌谣、菜谱与忌讳；西边石阶只在低潮时露出来；后园那一池潮水，等你每潮照料两次。</p>
    <div class="sf-garden-top">
      <section class="sf-oral"><div class="sf-row-head"><b>三块口述石 <small>坐下来，把耳朵借给风</small></b><span>${ORAL_HISTORIES.length} 块</span></div><div class="sf-oral-stones">${stones}</div><blockquote class="sf-oral-text"><small>${esc(oral?.teller || '岛民')} 说</small>“${esc(oral?.text || '')}”</blockquote></section>
      <section class="sf-garden-ways">
        <button class="sf-way ${low ? '' : 'is-off'}" type="button" ${cm('garden-shore', 'enter-shore', `data-key="garden-shore" ${low ? '' : 'disabled'}`)}><i>滩</i><span><b>下石阶 · 听风滩</b><small>${low ? `${esc(part.name)} · 潮水正退 · 手记 ${n} 页` : `${esc(part.name)} · 潮水未退，石阶还淹着`}</small></span></button>
        <button class="sf-way ${canScrap ? '' : 'is-off'}" type="button" ${cm('garden-scrap', 'mend-scrap', `data-key="garden-scrap" ${canScrap ? '' : 'disabled'}`)}><i>浆</i><span><b>石臼 · 残页回浆</b><small>${(mm.scraps || 0) > 0 ? `还有 ${mm.scraps} 页残页 · −1 烛思 → +2 活页 +1 馆心` : '潮水暂时没再送来残页'}</small></span></button>
        <div class="sf-loose-row"><b>风里的游页</b><div>${loose}</div></div>
      </section>
    </div>
    <div class="sf-pond-block">${tidePoolHTML(state, { scene: true })}</div>
    ${worldFailed ? `<p class="sf-hint">${icon('info', 13)} 3D 浮岛暂歇时，游页拾取可在设置里打开备选界面，用原来的方式拾取。</p>` : ''}
    <p class="sf-hint">${icon('info', 13)} 园子里没有账。口述、游页、潮池，都只是它们本来的样子。</p>
  </div>`;
}
function shoreLogOfSafe(state) { try { return state.shoreLog?.observed || {}; } catch { return {}; } }

/* ── 望潮台 ─────────────────────────────────────────────────────────────── */
function terraceSceneHTML(state, ui) {
  const ready = !!readyForFinale(state);
  const held = !!state.flags?.finaleHeld;
  const inLong = state.phase > 12;
  const remain = Math.max(1, 12 - state.phase + 1);
  const armed = ui.sceneArmed || null;
  return `<div class="scene-focus sf-terrace" data-scene-focus="terrace">
    <header class="sf-head">${exitBtn('terrace')}<div><div class="sf-kicker">${icon('moonStars', 13)} 望潮台 · THE TIDE-WATCH TERRACE</div><h2>灯、长椅、铜册，与一艘回头的船</h2></div><span class="sf-badge">${ready ? '十二潮已满' : `还差 ${remain} 潮`}</span></header>
    <p class="sf-lede">岛的最北端，半圈白栏伸向海面。十二潮满后，走近大灯，把灯举起来，就是望潮夜。灯还亮着的时候，长椅、夜灯石与渡船都在这里。</p>
    ${ready && held ? `<p class="sf-afterglow">${icon('moon', 14)} ${state.afterglow > 0 ? `余潮还剩 ${state.afterglow} 潮；慢慢收尾，不必着急。` : '余潮已尽。可以去望潮台「收灯过冬」，也可以继续留馆守夜。'}</p>` : ''}
    <div class="sf-terrace-stage ${ready ? 'is-ready' : ''}">
      <button class="sf-lamp ${ready ? 'is-ready' : 'is-dim'} ${armed === 'finale' ? 'is-armed' : ''}" type="button" ${cm('terrace-lamp', 'scene-hold-finale', `data-key="terrace-lamp" ${ready ? '' : 'disabled'}`)} aria-label="${ready ? '大灯：把灯举起来' : '大灯还没亮'}">
        <span class="sf-lamp-glow" aria-hidden="true"></span><i>${ready ? '灯' : '暗'}</i><b>${armed === 'finale' ? '再碰一下灯柄 —— 把灯举起来' : ready ? '大灯 · 举灯望潮' : '大灯 · 十二潮未满'}</b><small>${ready ? (armed === 'finale' ? '灯焰已经立起来了' : '先碰一下灯柄；再碰一下，才举灯') : `还差 ${remain} 潮，灯芯还没亮`}</small>
      </button>
      <div class="sf-terrace-others">
        <button class="sf-tobj" type="button" ${cm('terrace-book', 'open-endings', 'data-key="terrace-book"')}><i>册</i><b>馆运簿</b><small>翻翻留下的馆运</small></button>
        <button class="sf-tobj" type="button" ${cm('terrace-bench', 'enter-idle', 'data-key="terrace-bench"')}><i>椅</i><b>海边长椅</b><small>坐下，留馆听潮</small></button>
        <button class="sf-tobj" type="button" ${cm('terrace-night', 'enter-night-watch', 'data-key="terrace-night"')}><i>夜</i><b>夜灯石</b><small>守夜，只看不问</small></button>
        ${inLong && held ? `<button class="sf-tobj ${armed === 'close-season' ? 'is-armed' : ''}" type="button" ${cm('terrace-cover', 'scene-close-season', 'data-key="terrace-cover"')}><i>罩</i><b>${armed === 'close-season' ? '再碰一下 · 盖上灯罩' : '灯罩 · 收灯过冬'}</b><small>${armed === 'close-season' ? '灯焰会收起来，新一季开始' : '先拿走灯罩；再碰一下才盖下'}</small></button>` : ''}
        <button class="sf-tobj" type="button" ${cm('terrace-boat', 'back-title', 'data-key="terrace-boat"')}><i>船</i><b>码头渡船</b><small>回标题</small></button>
      </div>
    </div>
    <p class="sf-hint">${icon('info', 13)} 望潮夜落定后，还可以回馆中把余下三潮慢慢收尾。若想现在收灯，灯罩只在长潮里出现。</p>
  </div>`;
}
/* ── 听潮埠 · 案头（场景实体 -> 图志 / 馆运簿 / 须知 / 小柜 / 听树 / 留馆） ── */
function deskSceneHTML(state, ui) {
  return `<div class="scene-focus sf-desk" data-scene-focus="desk">
    <header class="sf-head">${exitBtn('desk')}<div><div class="sf-kicker">${icon('desk', 13)} 听潮埠 · 旧木案</div><h2>一张案头，摊着整座馆的纸与灯</h2></div><span class="sf-badge">听卷人 · 阿澄</span></header>
    <p class="sf-lede">听潮埠的旧木案靠着码头。大书、铜册、木牌、风铃、小柜都在手边；想读什么、听什么、翻什么，伸手就好。</p>
    <div class="sf-desk-stage">
      <button class="sf-dobj sf-dobj-book" type="button" ${cm('desk-book', 'open-codex', 'data-key="desk-book"')}><i>志</i><b>翻开《万卷图志》</b><small>8 条书签：八章 · 人物志 · 卷灵 · 年表 · 滩上 · 补页 · 校书 · 词条</small></button>
      <button class="sf-dobj" type="button" ${cm('desk-ledger', 'open-endings', 'data-key="desk-ledger"')}><i>册</i><b>馆运簿</b><small>8 种馆运与往季的潮池、校书录</small></button>
      <button class="sf-dobj" type="button" ${cm('desk-overview', 'open-overview', 'data-key="desk-overview"')}><i>势</i><b>馆势碑</b><small>数字、潮汐与这一季的走向</small></button>
      <button class="sf-dobj" type="button" ${cm('desk-notice', 'open-howto', 'data-key="desk-notice"')}><i>示</i><b>入馆须知木牌</b><small>怎么守馆，读一遍就够</small></button>
      <button class="sf-dobj" type="button" ${cm('desk-notes', 'open-desk', 'data-key="desk-notes"')}><i>笺</i><b>案头便笺</b><small>馆笺、回声与手记</small></button>
      <button class="sf-dobj" type="button" ${cm('desk-chime', 'toggle-sound', 'data-key="desk-chime"')}><i>铃</i><b>檐下风铃</b><small>开 / 关声景</small></button>
      <button class="sf-dobj" type="button" ${cm('desk-tree', 'listen-tree', 'data-key="desk-tree"')}><i>耳</i><b>听树 · 耳朵石</b><small>此刻的叶子在说什么</small></button>
      <button class="sf-dobj" type="button" ${cm('desk-idle', 'enter-idle', 'data-key="desk-idle"')}><i>椅</i><b>留馆长椅</b><small>把数字收起，让潮声看门</small></button>
      <button class="sf-dobj" type="button" ${cm('desk-settings', 'open-settings', 'data-key="desk-settings"')}><i>设</i><b>小柜 · 设置</b><small>交互方式 / 备选界面 / 声音</small></button>
      <button class="sf-dobj" type="button" ${cm('desk-back', 'back-title', 'data-key="desk-back"')}><i>船</i><b>回标题</b><small>把这一季先放在码头</small></button>
    </div>
    <p class="sf-hint">${icon('info', 13)} 案头上的每一件东西都可以伸手。想在耳边留一条界面按钮的旧路，去小柜里把「显示界面按钮（备选）」打开。</p>
  </div>`;
}

export function sceneFocusHTML(locId, state, ui = {}, worldFailed = false) {
  if (!state) return '';
  if (locId === 'desk') return deskSceneHTML(state, ui);
  if (locId === 'heart') return heartSceneHTML(state, ui);
  if (locId === 'academy') return academySceneHTML(state, ui);
  if (locId === 'atelier') return atelierSceneHTML(state, ui);
  if (locId === 'ledger') return ledgerSceneHTML(state, ui);
  if (locId === 'quiet') return quietSceneHTML(state, ui);
  if (locId === 'garden') return gardenSceneHTML(state, ui, worldFailed);
  if (locId === 'terrace') return terraceSceneHTML(state, ui);
  return '';
}

/** 世界层里的“场景提示”文字（帮助人找到东西）。 */
export function sceneWorldHintHTML(state) {
  if (!state) return '';
  return `<div class="scene-world-hint" aria-hidden="true"><b>岛上的东西，伸手就能碰</b><span>走到七扇窗前，或点图上的木牌；码头边那张旧木案，摊着图志与铜册。</span></div>`;
}
