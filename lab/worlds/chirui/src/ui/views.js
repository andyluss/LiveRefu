// 赤蕤 · 野潮 —— 界面模板（纯字符串，无副作用；事件由 main.js / codex.js 绑定）
import { icon, METRIC_ICON, FACTIONS_ICON } from './icons.js';
import { METRICS, METRIC_MAP, FACTIONS, FACTION_MAP, TRUST_KEYS, effectChips, metricStatus, trustStatus, formatSigned, FLAG_LABELS } from '../sim/model.js';
import { DAYS, dayInfo, tideWhisper } from '../content/days.js';
import { ECHOES } from '../content/echoes.js';
import { GRADE_BONUS } from '../sim/engine.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const fmtTime = (t, tenth = true) => {
  const sec = Math.max(0, Number(t) || 0);
  const m = Math.floor(sec / 60), s = sec - m * 60;
  return `${String(m).padStart(2, '0')}:${tenth ? (s < 10 ? '0' : '') + s.toFixed(1) : String(Math.floor(s)).padStart(2, '0')}`;
};
export const fmtDuration = (t) => { const m = Math.floor(t / 60), s = Math.round(t % 60); return m ? `${m} 分 ${s} 秒` : `${s} 秒`; };
const toneWord = { soft: '向弱', hard: '向序', cunning: '问底' };

function chipHtml(c) {
  return `<span class="chip chip-${c.tone || 'neutral'}">${esc(c.label || '')} ${formatSigned(c.delta)}</span>`;
}
function effectChipsHtml(effects, limit = 8) {
  return effectChips(effects).slice(0, limit).map(chipHtml).join('');
}
function changeChipsHtml(changes) {
  return changes.map((c) => {
    if (c.kind === 'flag') return `<span class="chip chip-flag">${icon('spark', 10)} ${esc(c.label)}</span>`;
    const tone = c.kind === 'trust' ? (c.delta > 0 ? 'good' : 'bad') : c.key === 'war' ? (c.delta > 0 ? 'bad' : 'good') : (c.delta > 0 ? 'good' : 'bad');
    return `<span class="chip chip-${tone}">${esc(c.label)} ${formatSigned(c.delta)}</span>`;
  }).join('');
}

export function brandTopbar({ right = '', center = '' } = {}) {
  return `<header class="topbar">
    <button class="brand" data-action="title" aria-label="回到标题">
      <span class="brand-seal">蕤</span>
      <span class="brand-name">赤蕤 <i>·</i> 野潮</span>
      <span class="brand-sub">CHIRUI / WILD TIDE</span>
    </button>
    <div class="topbar-center">${center}</div>
    <nav class="topbar-nav">${right}</nav>
  </header>`;
}

export function soundButtonLabel(enabled) { return enabled ? '声景 开' : '声景 关'; }

export function dispatchHTML(state, { jobs, routeInfos, saveInfo }) {
  const d = dayInfo(state.day);
  const m = state.metrics;
  const coreKeys = ['canopy', 'tide', 'water', 'food', 'equity', 'war'];
  const dayTrack = DAYS.map((x) => `<div class="day-dot ${x.day < state.day ? 'past' : x.day === state.day ? 'now' : ''}" title="${esc(x.name)}">
      <span class="dd-idx">${x.day === state.day ? '今' : x.day < state.day ? '✓' : '·'}</span>
      <small>${esc(x.name)}</small>
      ${x.day === state.day ? '<em>当前</em>' : ''}
    </div>`).join('<i class="day-link"></i>');
  const metrics = coreKeys.map((k) => {
    const meta = METRIC_MAP[k];
    const v = m[k];
    const st = metricStatus(k, v);
    const pct = k === 'war' ? v : v;
    return `<div class="mini-metric tone-${st.tone}">
      <div class="mm-top"><span class="mm-name">${icon(METRIC_ICON[k], 13)} ${meta.label}</span><span class="mm-val">${v}<small>${st.label}</small></span></div>
      <div class="bar"><i style="width:${Math.max(4, pct)}%"></i></div>
    </div>`;
  }).join('');
  const trust = FACTIONS.map((f) => {
    const v = state.trust[f.id];
    // 铁爪营的信任在游戏里可以涨，但其立场更复杂；照常显示
    return `<div class="trust-mini" title="${esc(f.blurb)}"><span>${esc(f.short)}</span><div class="bar"><i style="width:${Math.max(3, v)}%;background:${f.color}"></i></div><small>${v}</small></div>`;
  }).join('');
  const jobsHtml = jobs.map((job) => jobCardHTML(job, routeInfos[job.route], state)).join('');

  return `<div class="dispatch-wrap">
    ${brandTopbar({
      center: `<span class="topbar-chip">${icon('clock', 14)} 落潮节前 <b>${8 - state.day}</b> 潮</span>`,
      right: `<button class="nav-btn" data-action="open-codex">${icon('book', 16)} 图志</button><button class="nav-btn" data-action="open-tides">${icon('compass', 16)} 潮势</button><button class="nav-btn" data-action="open-how">${icon('info', 16)} 操作</button><button class="nav-btn btn-sound" data-action="toggle-sound">${icon('soundOn', 16)} <span data-sound-label>${soundButtonLabel(true)}</span></button><button class="nav-btn" data-action="open-menu">${icon('menu', 16)} 菜单</button>`,
    })}
    <main class="dispatch-grid">
      <section class="dispatch-left">
        <div class="dispatch-day">
          <div class="eyebrow">${d.moon} · 落潮季</div>
          <div class="day-title-row"><span class="day-index">第${['一','二','三','四','五','六','七'][state.day - 1]}潮</span><h1>${esc(d.name)}</h1><span class="weather">${icon(state.day % 2 ? 'sunrise' : 'wind', 15)} ${esc(d.weather)} · ${esc(d.light)}</span></div>
          <p class="day-line">${esc(d.line)}</p>
          <p class="day-omen">${esc(d.omen)}</p>
          <div class="day-track">${dayTrack}</div>
          <blockquote class="day-quote"><p>“${esc(d.quote)}”</p><cite>— ${esc(d.by)}</cite></blockquote>
        </div>
        <div class="tides-panel">
          <div class="panel-head"><span class="eyebrow">此刻 · 九根湾潮势</span><button class="text-btn" data-action="open-tides">读潮势 ${icon('arrowRight', 13)}</button></div>
          <div class="mini-metrics">${metrics}</div>
          <div class="trust-strip"><div class="panel-head small"><span class="eyebrow">五方 · 还信你几分</span><span class="fame-mini">${icon('feather', 12)} 风誉 ${m.fame}</span></div>${trust}</div>
          <div class="whisper">${icon('wave', 14)} <span>${esc(tideWhisper(m))}</span></div>
        </div>
      </section>
      <section class="dispatch-right">
        <div class="dispatch-heading">
          <div>
            <div class="eyebrow">今日潮讯 · 只带一封</div>
            <h2>两封急信，等一个跑潮人</h2>
            <p>另一封，会压回苔生枕下。选哪封，就替哪个人说话。</p>
          </div>
          <div class="dispatch-meta">
            <span class="meta-pill">${icon('feather', 14)} 风驿 · 听树台</span>
            <span class="meta-pill">${icon('clock', 14)} 潮钟 · 每封 ${jobs[0]?.limit || 240} 秒</span>
          </div>
        </div>
        <div class="job-cards">${jobsHtml}</div>
        <div class="dispatch-foot">
          <span>${icon('info', 14)} 用时越短、潮露与回声越多，评级越高；S 级还能多挣一份风誉与委托方的信任。</span>
          <span>${icon('mouse', 14)} W 沿潮径 · 空格 跃 / 二段跃 / 按住滑翔 · Shift 冲刺 · E 借藤 · 拖动画面环视</span>
        </div>
      </section>
    </main>
  </div>`;
}

function jobCardHTML(job, info, state) {
  const letter = esc(job.letter).replace(/\n/g, '<br>');
  const tags = (job.tags || []).map((t) => `<span class="job-tag">${esc(t)}</span>`).join('');
  return `<article class="job-card" style="--route:${info.color}">
    <div class="job-top">
      <span class="route-badge">${icon(info.icon, 15)} <b>${esc(info.name)}</b><small>${esc(info.en)}</small></span>
      <span class="job-par">${icon('clock', 13)} A 级 ${job.par}s</span>
    </div>
    <div class="job-direction">
      <span class="dir-from"><small>发信</small>${esc(job.sender)}<em>${esc(job.from)}</em></span>
      <span class="dir-arrow">${icon('arrowRight', 17)}</span>
      <span class="dir-to"><small>收信</small>${esc(job.recipient)}<em>${esc(job.to)}</em></span>
    </div>
    <h3>${esc(job.title)}</h3>
    <p class="job-sub">${esc(job.subtitle)}</p>
    <p class="job-blurb">${esc(job.blurb)}</p>
    <div class="job-letter"><span class="wax">${icon('letter', 14)} 信笺</span><p>${letter}</p></div>
    <div class="job-meta-row"><span class="job-parcel">${icon('scroll', 13)} ${esc(job.parcel)}</span><span class="job-client">${esc(FACTION_MAP[job.client]?.name || '')} 托付</span></div>
    <p class="job-risk">${icon('blade', 13)} ${esc(job.risk)}</p>
    <div class="job-tags">${tags}</div>
    <button class="btn btn-job" data-action="choose-job" data-job="${job.id}"><span>接过这封信</span>${icon('arrowRight', 17)}</button>
  </article>`;
}

export function briefingHTML(job, info, day) {
  return `<div class="modal-panel briefing-panel" style="--route:${info.color}">
    <button class="modal-x" data-action="close-modal" aria-label="关闭">${icon('close', 18)}</button>
    <div class="eyebrow">${esc(dayInfo(day).name)} · 第${['一','二','三','四','五','六','七'][day - 1]}潮 · 出发前</div>
    <div class="briefing-head">
      <div class="route-orb">${icon(info.icon, 30)}</div>
      <div><h2>${esc(job.title)}</h2><p class="brief-sub">${esc(job.subtitle)} · 送往 ${esc(job.to)}</p></div>
      <div class="brief-time"><small>潮钟</small><strong>${fmtTime(job.limit, false)}</strong></div>
    </div>
    <div class="briefing-grid">
      <div>
        <div class="brief-letter"><span>苔生把信囊按了按：</span><p>“${esc(job.letter)}”</p></div>
        <div class="brief-route"><span class="route-badge">${icon(info.icon, 15)} ${esc(info.name)}</span><p>${esc(info.tagline)}</p><p class="muted">${esc(info.desc)}</p></div>
      </div>
      <div class="brief-controls">
        <h4>这一趟，只做三件事</h4>
        <ol class="brief-steps">
          <li><b>点亮信标</b><span>沿路有 ${job.route === 'canopy' ? 3 : job.route === 'salt' ? 4 : 5} 座风铃信标，依次点亮后才开门。</span></li>
          <li><b>拾潮露 · 听回声</b><span>潮露让风誉更亮；每条路藏着一枚回声，偏开主路才听得见。</span></li>
          <li><b>赶在潮钟走完前抵达</b><span>信送到了，再选怎么过这一夜。</span></li>
        </ol>
        <div class="ctrl-grid">
          <div><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd><span>跑 / 微调方向</span></div>
          <div><kbd>空格</kbd><span>跃 · 空中再按「猫跃」 · 下落时按住「滑翔」</span></div>
          <div><kbd>Shift</kbd><span>冲刺（可空中冲刺）</span></div>
          <div><kbd>E</kbd><span>藤环亮起时借藤摆荡</span></div>
          <div><kbd>拖动</kbd><span>环视 · 潮径会自动把镜头带回正路</span></div>
        </div>
        <p class="brief-note">${icon('mouse', 13)} 不用怕落水——潮水会把你送回上一座信标，只耽误一点潮钟。</p>
      </div>
    </div>
    <div class="modal-actions">
      <button class="btn btn-ghost" data-action="close-modal">再想想</button>
      <button class="btn btn-primary" data-action="launch-run" data-job="${job.id}">封好信 · 出发 ${icon('arrowRight', 17)}</button>
    </div>
  </div>`;
}

export function introHTML(hasSave = false) {
  return `<div class="modal-panel intro-panel">
    <div class="intro-crest">${icon('feather', 38)}</div>
    <div class="eyebrow">潮历四十一年 · 落潮月 · 落潮节前七潮</div>
    <h2>信，只有七潮的时间</h2>
    <p class="intro-lede">旧约将尽，黑脉吞林，赤潮入湾。九根湾的三方人都在等落潮台上的那枚印——也在等一个肯替他们把话带到的人。</p>
    <div class="intro-letter">
      <p>阿蹊：</p>
      <p>苔生把七封信交到你手里。风驿只剩我们两个了。信不过夜，路不问旗——你是跑潮人，不是哪一边的刀。</p>
      <p>可每封信都要经过一个人的手，替一个人说话。怎么跑，怎么选，你自己掂量。</p>
      <p class="sign">—— 苔生</p>
    </div>
    <div class="intro-pillars">
      <div><span>01</span><b>跑七潮</b><p>每日两封急信，只带一封。三条 3D 潮路：绛冠、盐镜、沉湾。</p></div>
      <div><span>02</span><b>认潮势</b><p>冠林、潮境、淡泉、粮火、公义、裂痕，与五方信任彼此牵动。</p></div>
      <div><span>03</span><b>落一潮</b><p>七夜潮议，七个落潮。没有标准答案，只有你愿替谁多走一步。</p></div>
    </div>
    <div class="modal-actions">
      <button class="btn btn-ghost" data-action="close-modal">先看看这颗星球</button>
      <button class="btn btn-primary" data-action="intro-go">收下信囊 · 去听潮讯 ${icon('arrowRight', 17)}</button>
    </div>
  </div>`;
}

export function tidesHTML(state) {
  const m = state.metrics;
  const rows = METRICS.map((meta) => {
    const v = m[meta.key]; const st = metricStatus(meta.key, v);
    return `<div class="tide-row tone-${st.tone}">
      <div class="tr-head"><span class="tr-name">${icon(METRIC_ICON[meta.key], 16)} ${meta.label}<small>${meta.en}</small></span><span class="tr-val"><b>${v}</b><em>${st.label}</em></span></div>
      <div class="bar thick"><i style="width:${Math.max(3, v)}%"></i></div>
      <p>${esc(meta.blurb)}</p>
    </div>`;
  }).join('');
  const trusts = FACTIONS.map((f) => {
    const v = state.trust[f.id]; const st = trustStatus(v);
    return `<div class="tide-trust" style="--c:${f.color}">
      <div class="tt-head"><span>${icon(FACTIONS_ICON[f.id], 15)} ${esc(f.name)} <small>${esc(f.leader)}</small></span><span>${v} · ${st.label}</span></div>
      <div class="bar"><i style="width:${Math.max(3, v)}%"></i></div>
      <p>${esc(f.blurb)}</p>
    </div>`;
  }).join('');
  const flags = (state.flags || []).map((f) => `<span class="flag-chip">${esc(FLAG_LABELS[f] || f)}</span>`).join('');
  return `<div class="modal-panel tides-panel">
    <button class="modal-x" data-action="close-modal" aria-label="关闭">${icon('close', 18)}</button>
    <div class="eyebrow">潮势详解 · ${esc(dayInfo(state.day).name)}</div>
    <h2>此刻的九根湾，六条命脉与五方人心</h2>
    <p class="modal-sub">所有读数都是因果的：树弱则果落，果落则粮紧，粮紧则裂痕长；裂痕越过高线，夜里就会有人动刀。</p>
    <div class="tides-grid">
      <div class="tides-metrics">${rows}</div>
      <div class="tides-side">
        <div class="tides-note">
          <h4>${icon('blade', 15)} 裂痕的线</h4>
          <div class="rift-scale"><span>潮平</span><i>30</i><span>暗涌</span><i>45</i><span>拔刃</span><i>60</i><span>临战</span><i>72</i><span>剪枝</span></div>
          <p>裂痕到 48 后，每晚额外 +3；到 72 直接进入「剪枝之夜」。主动去听、去劝、去送白羽信，才能把它按下来。</p>
        </div>
        <div class="tides-note">
          <h4>${icon('leaf', 15)} 生态的线</h4>
          <p>冠林 ≤ 31 或 潮境 ≤ 28，就是「黑潮没冠」。不治，黑脉与赤潮每夜都会自己走；治得够好，它们也会自己回青。</p>
        </div>
        <div class="tides-note">
          <h4>${icon('feather', 15)} 风誉与旗标</h4>
          <div class="flag-wrap">${flags || '<span class="muted">还没留下什么印记。</span>'}</div>
        </div>
      </div>
    </div>
    <div class="tides-trust"><h3>五方还信你几分</h3><div class="trust-grid">${trusts}</div></div>
    <div class="modal-actions"><button class="btn btn-primary" data-action="close-modal">把潮势记在心里</button></div>
  </div>`;
}

export function howHTML() {
  return `<div class="modal-panel how-panel">
    <button class="modal-x" data-action="close-modal" aria-label="关闭">${icon('close', 18)}</button>
    <div class="eyebrow">操作手册 · 跑潮人第一课</div>
    <h2>怎么跑，怎么活，怎么把一个湾端平</h2>
    <div class="how-grid">
      <div class="how-keys">
        <div class="key-row"><div><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd><span class="kbd-alt">方向键</span></div><p><b>沿潮径跑</b><span>不按左右时，W 会顺着潮径自动引路；用 A/D 偏离去拾回声。</span></p></div>
        <div class="key-row"><div><kbd>空格</kbd></div><p><b>跃 / 猫跃 / 滑翔</b><span>按一下跃；空中再按一次「猫跃」；下落时按住不放，张开叶翼滑翔。</span></p></div>
        <div class="key-row"><div><kbd>Shift</kbd></div><p><b>冲刺</b><span>地面或空中都能向当前方向猛冲一小段；冷却约 0.9 秒。</span></p></div>
        <div class="key-row"><div><kbd>E</kbd></div><p><b>借藤荡跃</b><span>靠近发光的藤环时按 E，自动借藤荡出去；松开 E 或按空格可提前荡出。</span></p></div>
        <div class="key-row"><div><kbd>鼠标拖动</kbd></div><p><b>环视</b><span>按住画面拖动可环视；两秒后镜头会慢慢回到潮径方向。</span></p></div>
        <div class="key-row"><div><kbd>R</kbd><kbd>Esc</kbd></div><p><b>回信标 / 暂停</b><span>R 回到上一座信标（算一次落水）；Esc 暂停，喝口水。</span></p></div>
      </div>
      <div class="how-rules">
        <h3>潮路三件事</h3>
        <ul>
          <li><b>信标</b>：沿路依次点亮所有风铃信标，终点门才会亮。落水会回到上一座已点亮的信标，不扣潮露。</li>
          <li><b>潮钟</b>：每封信有潮限。S ≥ 快、稳、拾够潮露；A 在约定用时内；B 赶在潮尾；C 迟到的信。</li>
          <li><b>潮露与回声</b>：潮露可换风誉；每路一枚回声，听见后永久收进图志，并在结尾多几句回声。</li>
          <li><b>墙走 / 烛苞</b>：贴着发光的「潮苔」树腹/船壁起跳会壁走，空格可蹬壁；踩到发光的烛苞会被弹上高处。</li>
        </ul>
        <h3>潮议七夜</h3>
        <ul>
          <li>每晚三选一。每个选项都明示代价与读数偏向，没有严格占优的答案。</li>
          <li>入夜后系统会按阈值自动结算：生态会自己变坏，也会在够好时回青；刀与火会自己找上门。</li>
          <li>七天结束，按冠林 / 潮境 / 公义 / 裂痕 / 信任与旗标，落入七种落潮之一。</li>
        </ul>
        <div class="how-tip">${icon('info', 14)} 不用记数字。看潮势、看人、看树，然后替你觉得更该被听见的那一边，多走一步。</div>
      </div>
    </div>
    <div class="modal-actions"><button class="btn btn-primary" data-action="close-modal">知道了，去跑</button></div>
  </div>`;
}

export function pauseHTML(job, info) {
  return `<div class="modal-panel pause-panel">
    <div class="eyebrow">潮钟暂歇 · 第${['一','二','三','四','五','六','七'][Math.max(1, job?.day || 1) - 1]}潮</div>
    <h2>先喘口气。</h2>
    <p class="modal-sub">${job ? `你正带着《${esc(job.title)}》跑在${esc(info?.name || '潮路')}上。` : ''} 潮水不会走，钟也停在这里。</p>
    <div class="pause-quick">
      <span><kbd>W</kbd> 逐潮径</span><span><kbd>空格</kbd> 跃 / 二段 / 滑翔</span><span><kbd>Shift</kbd> 冲刺</span><span><kbd>E</kbd> 借藤</span><span><kbd>R</kbd> 回信标</span><span><kbd>拖动</kbd> 环视</span>
    </div>
    <div class="pause-actions">
      <button class="btn btn-primary" data-action="resume-run">${icon('play', 16)} 继续跑</button>
      <button class="btn btn-ghost" data-action="respawn-run">${icon('flag', 16)} 回到上一处信标</button>
      <button class="btn btn-ghost" data-action="restart-run">${icon('restart', 16)} 重新起跑这封信</button>
    </div>
    <div class="pause-danger">
      <button class="text-btn danger" data-action="ask-abandon">放弃这封信，直接入夜</button>
      <span class="dot-sep">·</span>
      <button class="text-btn" data-action="ask-quit-title">带着信回标题</button>
    </div>
    <p class="pause-note">放弃会扣 4 风誉，委托方信任 −2，裂痕 +1；回标题则本潮尚未送达，进度还在清晨。</p>
  </div>`;
}

export function confirmHTML({ title, body, yesLabel, action, tone = 'warn', jobId = '', cancelAction = 'close-modal' }) {
  return `<div class="modal-panel confirm-panel">
    <div class="confirm-ico ${tone}">${icon(tone === 'danger' ? 'blade' : 'info', 26)}</div>
    <h2>${esc(title)}</h2>
    <p class="modal-sub">${esc(body)}</p>
    <div class="modal-actions">
      <button class="btn btn-ghost" data-action="${cancelAction}">再等等</button>
      <button class="btn ${tone === 'danger' ? 'btn-danger' : 'btn-primary'}" data-action="${action}" data-job="${esc(jobId)}">${esc(yesLabel)}</button>
    </div>
  </div>`;
}

export function failHTML(job, info) {
  return `<div class="modal-panel fail-panel">
    <div class="fail-sun">${icon('clock', 34)}</div>
    <div class="eyebrow">潮钟走完 · ${fmtTime(job.limit, false)}</div>
    <h2>潮水先到了路口。</h2>
    <p class="modal-sub">《${esc(job.title)}》还在你的邮囊里，${esc(info?.place || '信标')}的灯还没亮。潮水封了路，但信还没作废。</p>
    <div class="fail-options">
      <button class="btn btn-primary" data-action="retry-run">${icon('restart', 16)} 再跑一次</button>
      <button class="btn btn-ghost danger-outline" data-action="confirm-abandon-fail" data-job="${esc(job.id)}">弃信入夜 <small>风誉 −4 · 委托方 −2 · 裂痕 +1</small></button>
    </div>
    <p class="pause-note">只要信没送到，这一夜的潮议还在等你；时间不会倒流。</p>
  </div>`;
}

export function reportHTML(data) {
  const { job, info, grade, time, dew, falls, echoIds, newEchoes, delivery, state } = data;
  const gb = GRADE_BONUS[grade] || GRADE_BONUS.C;
  const chips = changeChipsHtml(delivery.changes || []);
  const echoNames = (newEchoes || []).map((id) => ECHOES[id]?.title).filter(Boolean);
  const routeMood = grade === 'S' ? '踏潮无痕' : grade === 'A' ? '信不过夜' : grade === 'B' ? '赶上了潮尾' : '迟来的信';
  return `<div class="modal-panel report-panel">
    <div class="report-top">
      <div>
        <div class="eyebrow">信已送达 · ${esc(job.to)} · ${esc(dayInfo(state.day).name)}</div>
        <h2>${esc(job.title)}</h2>
        <p class="report-sub">${esc(job.recipient)} 收下了信。${esc(job.letter.split('\n')[0].slice(0, 34))}…</p>
      </div>
      <div class="grade-seal grade-${grade}"><small>潮评</small><strong>${grade}</strong><span>${esc(routeMood)}</span><em>风誉 +${delivery.bonusInfo.fame} · 委托方 ${delivery.bonusInfo.client >= 0 ? '+' : '−'}${Math.abs(delivery.bonusInfo.client)}</em></div>
    </div>
    <div class="report-stats">
      <div><small>用时</small><strong>${fmtTime(time)}</strong><span>A 级基准 ${job.par}s</span></div>
      <div><small>潮露</small><strong>${dew}<i> / 5</i></strong><span>好脚程还替你多挣了 ${delivery.dewFame} 风誉</span></div>
      <div><small>回声</small><strong>${echoIds.length}<i> / 1</i></strong><span>${echoNames.length ? esc(echoNames.join('、')) : '这一趟没听见'}</span></div>
      <div><small>落水</small><strong>${falls}<i> 次</i></strong><span>${falls === 0 ? '衣角都没湿' : '潮水把你送回来了'}</span></div>
    </div>
    <div class="report-mood"><span class="grade-note">${icon('feather', 14)} ${esc(gb.note)}</span><span class="grade-note">${icon('spark', 14)} 新回声 +${delivery.echoFame} 风誉 · 潮露 +${delivery.dewFame} 风誉</span></div>
    <div class="report-section">
      <div class="panel-head"><span class="eyebrow">这一趟带回来的 · 潮势回响</span><span class="report-to">下一站：入夜潮议</span></div>
      <div class="change-row">${chips || '<span class="muted">潮势没有变化。</span>'}</div>
    </div>
    <div class="report-quote">“${esc(job.letter.split('\n')[0] || '信已送达。')}”</div>
    <div class="modal-actions"><button class="btn btn-primary btn-wide" data-action="go-council">入夜 · 去听潮议 ${icon('arrowRight', 17)}</button></div>
  </div>`;
}

export function councilHTML(state, council, job) {
  const d = dayInfo(state.day);
  const choices = council.choices.map((c, i) => `<button class="choice-card tone-${c.tone}" data-action="choose-council" data-choice="${c.id}">
      <div class="choice-top"><span class="choice-num">0${i + 1}</span><span class="choice-tone">${toneWord[c.tone] || '抉择'}</span></div>
      <h3>${esc(c.label)}</h3>
      <p class="choice-hint">${esc(c.hint)}</p>
      <p class="choice-cost">${icon('scales', 13)} ${esc(c.cost)}</p>
      <div class="choice-chips">${effectChipsHtml(c.effects, 6)}</div>
      <span class="choice-go">这样答 ${icon('arrowRight', 14)}</span>
    </button>`).join('');
  return `<div class="council-overlay" style="--daycolor:${job ? (job.route === 'canopy' ? '#ff6b5d' : job.route === 'salt' ? '#ffc56e' : '#55d8c4') : '#ffc56e'}">
    <div class="council-panel">
      <div class="council-head">
        <div class="council-crest">${icon('wave', 22)}</div>
        <div><div class="eyebrow">潮议 · ${esc(council.kicker || `${d.name} · 第${state.day}夜`)}</div><strong>天黑了。九根湾的声音都聚到这一处。</strong></div>
        <div class="council-progress">第 ${state.day} / 7 夜<i><b style="width:${(state.day / 7) * 100}%"></b></i></div>
      </div>
      <div class="council-grid">
        <div class="council-story">
          <div class="council-kicker-row"><span class="eyebrow">今夜潮议</span>${job ? `<span class="council-job">白日送信 · ${esc(job.title)}</span>` : ''}</div>
          <h2>${esc(council.title)}</h2>
          ${council.scene.map((p) => `<p class="council-p">${esc(p)}</p>`).join('')}
          <div class="voices">
            ${council.voices.map((v) => `<div class="voice"><span class="voice-name">${esc(v.who)}</span><p>“${esc(v.text)}”</p></div>`).join('')}
          </div>
          <div class="council-question"><span>${icon('feather', 15)} 要回答的一问</span><p>${esc(council.question)}</p></div>
        </div>
        <div class="council-choices">
          <div class="choices-head"><span class="eyebrow">你怎么答</span><span>三选一 · 没有标准答案</span></div>
          ${choices}
          <p class="council-hint">${icon('info', 13)} 每个选项都标了代价与读数偏向；选下去，就没有撤回的潮。</p>
        </div>
      </div>
    </div>
  </div>`;
}

export function councilResultHTML(res, council, stateBefore) {
  const d = dayInfo(stateBefore.day);
  const next = res.state;
  const isEnd = res.endingId != null || next.phase === 'ending';
  const nextDay = isEnd ? null : dayInfo(next.day);
  const notes = (res.tickNotes || []).map((n) => `<div class="night-note tone-${n.tone}">
      <span class="nn-dot"></span>
      <div><p>${esc(n.label)}</p>${n.changes?.length ? `<div class="change-row small">${changeChipsHtml(n.changes)}</div>` : ''}</div>
    </div>`).join('');
  const total = changeChipsHtml(res.allChanges || []);
  return `<div class="council-overlay result-overlay" style="--daycolor:#ffc56e">
    <div class="council-panel result-panel">
      <div class="council-head">
        <div class="council-crest">${icon('check', 22)}</div>
        <div><div class="eyebrow">潮议已定 · ${esc(d.name)}夜 · ${esc(council.title)}</div><strong>“${esc(res.choice.label)}”</strong></div>
        <div class="council-progress">第 ${stateBefore.day} / 7 夜<i><b style="width:${(stateBefore.day / 7) * 100}%"></b></i></div>
      </div>
      <div class="result-body">
        <div class="result-main">
          <p class="result-lead">${esc(res.choice.result)}</p>
          <div class="result-choice-chip tone-${res.choice.tone}"><span class="choice-tone">${toneWord[res.choice.tone] || '抉择'}</span><b>${esc(res.choice.label)}</b></div>
          <div class="result-change-block">
            <div class="panel-head"><span class="eyebrow">这一念带来的潮势</span><span>${res.choiceChanges?.length || 0} 项</span></div>
            <div class="change-row">${res.choiceChanges?.length ? changeChipsHtml(res.choiceChanges) : '<span class="muted">潮势未动，但人心记住了。</span>'}</div>
          </div>
          <div class="night-tick-block">
            <div class="panel-head"><span class="eyebrow">${icon('sunrise', 13)} 入夜 · 潮势自己也在走</span><span>${res.tickNotes?.length || 0} 条</span></div>
            <div class="night-notes">${notes || '<p class="muted">这一夜没有新的潮势变化。</p>'}</div>
          </div>
        </div>
        <aside class="result-side">
          <div class="result-next-card">
            <div class="eyebrow">${isEnd ? '七潮已尽' : '下一潮'}</div>
            ${isEnd ? `<h3>潮水会记得。</h3><p>落潮节的石阶露出来了。去看这一年的落潮。</p>` : `<h3>${esc(nextDay.name)}</h3><p>${esc(nextDay.line)}</p><span class="next-omen">${esc(nextDay.omen)}</span>`}
            <div class="result-total"><span>合起来，潮势这样变：</span><div class="change-row small">${total || '<span class="muted">潮势未动。</span>'}</div></div>
            <div class="result-metrics">
              ${['canopy', 'tide', 'equity', 'war'].map((k) => {
                const meta = METRIC_MAP[k]; const v = next.metrics[k]; const st = metricStatus(k, v);
                return `<div class="rm tone-${st.tone}"><small>${icon(METRIC_ICON[k], 12)} ${meta.label}</small><b>${v}</b><em>${st.label}</em></div>`;
              }).join('')}
            </div>
          </div>
        </aside>
      </div>
      <div class="modal-actions result-actions">
        <button class="btn btn-primary btn-wide" data-action="council-continue">${isEnd ? '落潮节至 · 看这一年的潮' : `迎接第${['一','二','三','四','五','六','七'][next.day - 1]}潮 · ${esc(nextDay.name)}`} ${icon('arrowRight', 17)}</button>
      </div>
    </div>
  </div>`;
}

export function endingHTML({ ending, state, details, unlockedCount, seenEndings, stateHistory }) {
  const m = state.metrics;
  const voices = ending.voices.map((v) => `<div class="epilogue-card"><span class="ep-who">${esc(v.who)}<small>${esc(v.role)}</small></span><p>${esc(v.text)}</p></div>`).join('');
  const metrics = ['canopy', 'tide', 'water', 'food', 'equity', 'war', 'fame'].map((k) => {
    const meta = METRIC_MAP[k]; const v = m[k]; const st = metricStatus(k, v);
    return `<div class="em tone-${st.tone}"><span>${icon(METRIC_ICON[k], 13)} ${meta.label}</span><b>${v}</b><small>${st.label}</small></div>`;
  }).join('');
  const trust = FACTIONS.map((f) => `<div class="et" style="--c:${f.color}"><span>${esc(f.short)}</span><div class="bar"><i style="width:${Math.max(3, state.trust[f.id])}%"></i></div><b>${state.trust[f.id]}</b></div>`).join('');
  const deliveryLog = (state.history || []).filter((h) => h.kind === 'delivery').map((h, i) => `<div class="log-row"><span class="log-day">${'一二三四五六七'[i] || i + 1}</span><span class="log-title">${esc(h.title)}</span><span class="log-grade grade-${h.grade}">${h.grade}</span><span class="log-time">${fmtTime(h.time)}</span><span class="log-route">${esc(ROUTE_NAMES[h.route] || h.route)}</span></div>`).join('');
  const councilLog = (state.councilLog || []).map((c, i) => `<div class="log-row council"><span class="log-day">${'一二三四五六七'[i] || i + 1}</span><span class="log-title">${esc(c.label)}</span><span class="council-tag">潮议</span></div>`).join('');
  return `<div class="ending-wrap" style="--accent:${ending.accent}">
    <header class="ending-top">
      <div class="ending-brand"><span class="brand-seal">蕤</span><span>赤蕤 · 野潮</span><small>落潮卷 · 潮历四十一年</small></div>
      <div class="ending-top-actions"><span class="ending-count">已见落潮 ${unlockedCount} / 7</span><button class="nav-btn" data-action="open-codex" data-tab="endings">${icon('sunrise', 15)} 落潮图鉴</button><button class="nav-btn" data-action="title">${icon('home', 15)} 回到标题</button></div>
    </header>
    <main class="ending-main">
      <section class="ending-hero">
        <div class="ending-hero-left">
          <div class="eyebrow">七潮已尽 · ${esc(ending.en)}</div>
          <div class="ending-no">落潮 ${ending.no} · <span>${esc(ending.seal)}</span></div>
          <h1>${esc(ending.title)}</h1>
          <p class="ending-tagline">${esc(ending.tagline)}</p>
          <p class="ending-intro">${esc(ending.intro)}</p>
          <div class="ending-hero-actions"><button class="btn btn-primary" data-action="ending-replay">${icon('restart', 16)} 再跑一季</button><button class="btn btn-ghost" data-action="title">${icon('home', 15)} 回到标题</button></div>
        </div>
        <aside class="ending-scorecard">
          <div class="eyebrow">七潮终盘 · 九根湾</div>
          <div class="ending-metrics">${metrics}</div>
          <div class="ending-trust">${trust}</div>
          <p class="ending-echo-note">${icon('spark', 13)} 回声 ${state.echoes?.length || 0} / 3 · 潮露 ${state.dew || 0} 滴 · 风驿这一季共送 ${deliveryLog ? (state.history || []).filter((h) => h.kind === 'delivery').length : 0} 封信</p>
        </aside>
      </section>
      <section class="ending-story">
        <div class="ending-story-main">
          ${ending.story.map((p) => `<p>${esc(p)}</p>`).join('')}
          ${details.length ? `<div class="ending-details"><h3>后来，潮水记得这些</h3>${details.map((d) => `<p>${esc(d)}</p>`).join('')}</div>` : ''}
          <blockquote class="ending-quote"><p>${esc(ending.echo)}</p><cite>${esc(ending.closing)}</cite></blockquote>
        </div>
        <aside class="ending-journal">
          <div class="eyebrow">七日跑信录</div>
          <div class="ending-log">${deliveryLog || '<span class="muted">这一季还没有送出的信。</span>'}${councilLog}</div>
        </aside>
      </section>
      <section class="ending-voices">
        <div class="section-head"><div class="eyebrow">他们后来</div><h2>潮水落了，人还在岸上</h2></div>
        <div class="epilogue-grid">${voices}</div>
      </section>
      <section class="ending-final">
        <div class="ending-seal"><span>${esc(ending.seal)}</span></div>
        <p>${esc(ending.closing)}</p>
        <div class="ending-final-actions"><button class="btn btn-primary" data-action="ending-replay">${icon('restart', 16)} 再跑一季</button><button class="btn btn-ghost" data-action="open-codex" data-tab="endings">${icon('book', 15)} 翻落潮图鉴</button><button class="btn btn-ghost" data-action="title">${icon('home', 15)} 回到标题</button></div>
        <small>七种落潮 · 你已见 ${unlockedCount} 种。没有哪一种，是白跑的。</small>
      </section>
    </main>
  </div>`;
}

export const ROUTE_NAMES = { canopy: '绛冠线', salt: '盐镜线', drowned: '沉湾线' };

export function galleryHTML(seenEndings) {
  const order = ['confluence', 'afterglow', 'embers', 'ironbough', 'mudfoot', 'blacktide', 'war'];
  return '';
}


export function menuHTML(state) {
  const d = dayInfo(state.day);
  return `<div class="modal-panel menu-panel">
    <button class="modal-x" data-action="close-modal" aria-label="关闭">${icon('close', 18)}</button>
    <div class="eyebrow">风驿手记 · ${esc(d.name)}</div>
    <h2>暂歇一会儿。</h2>
    <p class="modal-sub">${esc(tideWhisper(state.metrics))} 潮水还在往前，但你可以先把脚从路上拿开一会儿。</p>
    <div class="menu-grid">
      <button class="menu-card" data-action="close-modal"><span>${icon('play', 19)}</span><b>回到潮讯</b><small>继续挑今天的信</small></button>
      <button class="menu-card" data-action="open-codex"><span>${icon('book', 19)}</span><b>翻图志</b><small>八卷世界、人物与潮图</small></button>
      <button class="menu-card" data-action="open-tides"><span>${icon('compass', 19)}</span><b>看潮势</b><small>六条命脉与五方人心</small></button>
      <button class="menu-card" data-action="open-how"><span>${icon('info', 19)}</span><b>操作说明</b><small>跑、跃、借藤与潮议</small></button>
      <button class="menu-card btn-sound" data-action="toggle-sound"><span>${icon('soundOn', 19)}</span><b>声景</b><small><span data-sound-label>${soundButtonLabel(true)}</span> · 点击切换</small></button>
      <button class="menu-card" data-action="menu-title"><span>${icon('home', 19)}</span><b>回到标题</b><small>进度已自动存好</small></button>
      <button class="menu-card danger" data-action="menu-new-game"><span>${icon('restart', 19)}</span><b>重新启程</b><small>清空本季，从第一潮重跑</small></button>
    </div>
    <p class="pause-note">${icon('feather', 12)} 进度自动存在本机浏览器；换一季，不等于把图志里见过的落潮也清掉。</p>
  </div>`;
}


export function touchNoticeHTML(job) {
  return `<div class="modal-panel confirm-panel touch-panel">
    <div class="confirm-ico info">${icon('keyboard', 26)}</div>
    <div class="eyebrow">触屏设备 · 潮路提示</div>
    <h2>这段潮路，要用手来跑。</h2>
    <p class="modal-sub">跑酷需要键盘：<b>W A S D</b> 跑、<b>空格</b> 跃、<b>Shift</b> 冲、<b>E</b> 借藤。触屏上没法好好跑——可以让信鸥小铅替你送《${esc(job.title)}》（按 B 级结算，少一份脚程的风誉），图志、潮势与七夜潮议照常可玩。</p>
    <div class="touch-opts">
      <button class="btn btn-primary" data-action="surrogate-run" data-job="${esc(job.id)}">${icon('feather', 16)} 让小铅代跑 · 按 B 级</button>
      <button class="btn btn-ghost" data-action="launch-run-force" data-job="${esc(job.id)}">我接了键盘 · 照常出发</button>
    </div>
    <button class="text-btn" data-action="close-modal" style="margin-top:14px">再想想，先回潮讯</button>
  </div>`;
}
