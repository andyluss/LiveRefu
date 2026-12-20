// 夜港图志、掌灯须知、就任简报（纯 HTML 字符串；交互由 main.js 的事件委托处理）。

import { CODEX } from '../content/codex.js';
import { ENDINGS } from '../content/endings.js';
import { ORIGINS } from '../content/origins.js';
import { FACTIONS, FACTION_ORDER, PLAYER } from '../content/factions.js';
import { esc, factionColor, factionName } from './util.js';

const CODEX_TABS = [
  { id: 'chapters', label: '八卷 · 夜港图志', glyph: '卷' },
  { id: 'people', label: '人物志', glyph: '人' },
  { id: 'timeline', label: '灯历年表', glyph: '历' },
  { id: 'glossary', label: '夜港词典', glyph: '词' },
  { id: 'endings', label: '灯谱 · 八种终局', glyph: '谱' },
];

function chapterArt(visual) {
  return `<div class="codex-art ca-scene-${esc(visual || 'planet')}" aria-hidden="true">
    <span class="ca-orb"></span><span class="ca-orb ca-orb-b"></span>
    <span class="ca-ring ca-ring-a"></span><span class="ca-ring ca-ring-b"></span>
    <span class="ca-grid"></span><span class="ca-line ca-line-a"></span><span class="ca-line ca-line-b"></span>
    <span class="ca-ticks"></span>
  </div>`;
}

function chapterPage(ch) {
  return `<article class="codex-page codex-chapter" data-chapter="${esc(ch.id)}">
    <header class="chapter-head">
      <div class="chapter-kicker"><span class="chapter-no">${esc(ch.no)}</span><span>${esc(ch.kicker)}</span></div>
      <h2>${esc(ch.title)}</h2>
      <p class="chapter-lead">${esc(ch.lead)}</p>
    </header>
    ${chapterArt(ch.visual)}
    <div class="chapter-body">
      <div class="chapter-prose">${(ch.paragraphs || []).map((p) => `<p>${esc(p)}</p>`).join('')}</div>
      <aside class="chapter-side">
        <div class="chapter-facts"><div class="mini-kicker">速记 / FACTS</div>${(ch.facts || []).map((f) => `<div class="fact-row"><span>${esc(f.label)}</span><strong>${esc(f.value)}</strong></div>`).join('')}</div>
        ${ch.quote ? `<blockquote class="chapter-quote"><span>“</span><p>${esc(String(ch.quote.text || '').replace(/^[“”"]+|[“”"]+$/g, ''))}</p><cite>—— ${esc(ch.quote.by || '')}</cite></blockquote>` : ''}
      </aside>
    </div>
  </article>`;
}

function peoplePage() {
  return `<article class="codex-page">
    <header class="chapter-head"><div class="chapter-kicker"><span class="chapter-no">人</span><span>WHO HOLDS THE LAMPS</span></div>
      <h2>灯下的人</h2><p class="chapter-lead">夜港不是一座城，是一群在长夜里互相借火的人。图志里的每一位，都有可能在你最需要的时候，选择不接你的电话。</p></header>
    <div class="people-grid">${CODEX.people.map((p) => {
      const col = p.faction === 'other' ? '#b7a8c7' : factionColor(p.faction);
      return `<article class="person-card" style="--fc:${col}">
        <div class="person-top"><span class="person-seal">${esc((p.name || '?').slice(0, 1))}</span><div><h3>${esc(p.name)}</h3><span class="person-alias">${esc(p.alias || '')}</span></div><span class="person-faction">${esc(p.faction === 'other' ? '局外人' : p.faction === 'player' ? '归灯席' : (FACTIONS[p.faction]?.short || ''))}</span></div>
        <div class="person-role">${esc(p.role || '')}</div>
        <p class="person-tag">${esc(p.tagline || '')}</p>
        <div class="person-bio">${(p.bio || []).map((b) => `<p>${esc(b)}</p>`).join('')}</div>
        ${p.quote ? `<blockquote>${esc(p.quote)}</blockquote>` : ''}
      </article>`;
    }).join('')}</div>
  </article>`;
}

function timelinePage() {
  return `<article class="codex-page">
    <header class="chapter-head"><div class="chapter-kicker"><span class="chapter-no">历</span><span>LAMP CALENDAR</span></div>
      <h2>灯历年表</h2><p class="chapter-lead">从「九命号」落下的第一颗种子，到断灯夜后的第九天。所有年份都以那盏第一次在灰湾亮起的中继灯为原点。</p></header>
    <div class="timeline">${CODEX.timeline.map((t) => `<div class="tl-row"><div class="tl-year">${esc(t.year)}</div><div class="tl-dot"><i></i></div><div class="tl-body"><h3>${esc(t.title)}</h3><p>${esc(t.text)}</p></div></div>`).join('')}</div>
  </article>`;
}

function glossaryPage() {
  return `<article class="codex-page">
    <header class="chapter-head"><div class="chapter-kicker"><span class="chapter-no">词</span><span>NIGHTPORT LEXICON</span></div>
      <h2>夜港词典</h2><p class="chapter-lead">在夜港，词是有重量的。灯权、屏籍、机籍、梦盐、暗账——每个词背后都压着一张账单。</p></header>
    <div class="glossary-tools"><span class="mini-kicker">共 ${CODEX.glossary.length} 条 · 按图志原序</span><span class="glossary-hint">“灯是借来的，话要说得准。”</span></div>
    <div class="glossary-grid">${CODEX.glossary.map((g, i) => `<div class="gloss-item"><div class="gloss-top"><span class="gloss-index">${String(i + 1).padStart(2, '0')}</span><h3>${esc(g.term)}</h3><span class="gloss-en">${esc(g.en || '')}</span></div><p>${esc(g.def)}</p></div>`).join('')}</div>
  </article>`;
}

function endingsPage(ledger) {
  const got = new Set(ledger || []);
  return `<article class="codex-page">
    <header class="chapter-head"><div class="chapter-kicker"><span class="chapter-no">谱</span><span>THE EIGHT ENDINGS</span></div>
      <h2>灯谱 · 八种终局</h2><p class="chapter-lead">长夜季不会替你选。七更之后，谁在掌灯、谁在算账、谁还愿意留下来，会把夜港带向八种不同的清晨。已见过的终局会盖上一枚灯印。</p></header>
    <div class="ending-ledger">${ENDINGS.map((e, i) => {
      const unlocked = got.has(e.id);
      return `<article class="ledger-card ${unlocked ? 'is-unlocked' : 'is-locked'}" data-ending="${esc(e.id)}">
        <div class="ledger-stamp">${unlocked ? '已见' : String(i + 1).padStart(2, '0')}</div>
        <div class="ledger-kicker">${esc(e.kicker || '')}</div>
        <h3>${esc(e.title)}</h3><div class="ledger-en">${esc(e.en || '')}</div>
        <p class="ledger-summary">${esc(unlocked ? e.summary : '尚未抵达。长夜还长，灯还没有落定。')}</p>
        <div class="ledger-cond"><span>走向</span>${esc(e.condition || '')}</div>
      </article>`;
    }).join('')}</div>
  </article>`;
}

export function codexPageHtml(tab = 'chapters', key = 'world', ledger = []) {
  if (tab === 'people') return peoplePage();
  if (tab === 'timeline') return timelinePage();
  if (tab === 'glossary') return glossaryPage();
  if (tab === 'endings') return endingsPage(ledger);
  const ch = CODEX.chapters.find((c) => c.id === key) || CODEX.chapters[0];
  return chapterPage(ch);
}

export function codexModalHtml({ tab = 'chapters', chapter = 'world', ledger = [] } = {}) {
  const req = tab === 'endings' ? 'ledger' : (tab === 'chapters' ? 'codex' : tab);
  return `<div class="modal-backdrop codex-backdrop" id="codex-modal" data-modal="codex">
    <article class="codex-book" role="dialog" aria-modal="true" aria-label="夜港图志">
      <header class="codex-top">
        <div class="codex-brand"><span class="codex-seal">志</span><div><strong>夜港图志</strong><small>${esc(CODEX.subtitle || 'NIGHTPORT FIELD NOTES')}</small></div></div>
        <div class="codex-top-meta"><span>灯历四十一年 · 长夜季</span><span class="codex-dot"></span><span>${CODEX.chapters.length} 卷 · ${CODEX.people.length} 人 · ${CODEX.glossary.length} 词</span></div>
        <button class="icon-btn modal-close" data-action="close-modal" aria-label="关闭图志">✕</button>
      </header>
      <div class="codex-layout">
        <nav class="codex-nav" aria-label="图志目录">
          <div class="codex-nav-label">卷 章</div>
          ${CODEX.chapters.map((ch, i) => `<button class="codex-nav-item ${tab === 'chapters' && chapter === ch.id ? 'is-active' : ''}" data-action="codex-tab" data-tab="chapters" data-chapter="${esc(ch.id)}"><span class="cn-no">${String(i + 1).padStart(2, '0')}</span><span class="cn-title">${esc(ch.title)}</span></button>`).join('')}
          <div class="codex-nav-sep"></div>
          <div class="codex-nav-label">附 录</div>
          ${CODEX_TABS.filter((t) => t.id !== 'chapters').map((t) => `<button class="codex-nav-item codex-nav-app ${tab === t.id ? 'is-active' : ''}" data-action="codex-tab" data-tab="${t.id}" data-chapter=""><span class="cn-no">${esc(t.glyph)}</span><span class="cn-title">${esc(t.label)}</span></button>`).join('')}
          <div class="codex-nav-foot"><span>“太阳可以迟到，灯费不能。”</span><small>夜港旧灯柱</small></div>
        </nav>
        <main class="codex-content" id="codex-content" tabindex="-1">${codexPageHtml(tab, chapter, ledger)}</main>
      </div>
      <footer class="codex-foot"><span>${esc(req === 'ledger' ? '灯谱会随着每一局终局点亮；已见结局跨周目保留' : '夜港图志 · 可在标题页与游戏中随时翻阅')}</span><span>ESC / 点击窗外关闭 · 点击目录换卷</span></footer>
    </article>
  </div>`;
}

// ── 掌灯须知 ─────────────────────────────────────────────────────────────

export function howtoHtml() {
  const b = [
    ['01', '你要守的是什么', `七更（每更 150 秒，可暂停/加速）之内，守住<b>归灯站</b>，把夜港撑到启明。归灯站被毁、人口归零、街面灯势跌到 0，都会立刻落入「长夜无灯」。<br>你也可以用武力接管五个街区；全部到手会提前进入「一灯照彻」。七更末，则按五方信任、镜域、街面、暗账、灯网与人口，评定八种终局之一。`],
    ['02', '鼠标与镜头', `<b>左键</b>点选单位 / 建筑 / 街区；<b>左键拖拽</b>框选自己的单位；<b>右键</b>点空地移动、点敌人或街区攻击；<b>Shift</b>加选。<br><b>W A S D / 方向键</b>平移镜头，<b>Q / E</b>旋转，<b>滚轮</b>缩放，<b>中键拖动</b>平移，<b>F</b>把镜头拉回归灯站。`],
    ['03', '键盘快捷键', `<b>空格</b>暂停/继续；<b>1 / 2 / 3</b>切换 1× / 2× / 3× 速度；<b>B</b>建造、<b>T</b>守备、<b>K</b>科技、<b>G</b>夜市、<b>P</b>议事、<b>M</b>星图、<b>C</b>图志；<b>Esc</b>取消布置 / 关闭面板。`],
    ['04', '资源与建造', `冰晶用于生命维持与土建，堇晶用于建材与军备，氦三用于点灯与高科，灯币用于一切结算，算力用于科技与星图。<br>采集井只能落在对应颜色的资源节点上；其余建筑须落在己方建筑/据点 5 格内。建筑自动施工，<b>工蜂</b>靠近可加速 45%/只（最多 +100%），并会自动修补附近受损建筑。`],
    ['05', '供电、岗位与人口', `燃灯站提供供电上限，建筑耗电；电不够时生产效率下降、街面变差。每座建筑要人当班，人口不够会拖慢生产，人太多没岗位会街面不满。<b>鸽笼居舱</b> +18 人口上限、<b>义体诊所</b> +4 并改善更账时的街面与镜域。更末若冰晶 ≥20 且街面 ≥35，人口会增长。`],
    ['06', '训练与战斗', `守备坞建成后可训练夜巡队、萤火与（研发后）铆钉机兵、噪灵；工蜂在归灯站旁训练。训练队列串联，最多 8 项，可取消返半。<br>守军平时只在 2 格内反应；攻击街区会触发 <b>9 格警报</b>，附近守军和街区炮台会一起开火。把街区核心打空即可接管，但原主信任会 <b>−25</b>，其残部会转为突袭队。`],
    ['07', '黑潮与翻脸', `二、四、六更开场会有「失联机群」从地图边缘涌入；击毁可得灯币赏金。任何一方信任跌破 28，之后的更次会从它的据点派出施压队（六署不派队，改为审计封账）。留意几方的信任条，不要把所有路都走成敌对。`],
    ['08', '余垓星图', `按 M 打开「余垓天图」。先花算力/灯币派探针<b>测绘</b>，再派设标队<b>设标</b>——对手也会同时抢进度，谁先到 100 谁拿走。初始 1 支远征队，每座<b>远航埠</b> +1；已测绘 ≥3 处或到三更会揭开中环三站；研发「深空测绘」揭开深垓三站。<br>对已属他方的站点，若该方信任 ≥55，可<b>缔约接管</b>（花更多灯币并令对方信任 −4）。`],
    ['09', '贸易与军单', `夜市（G）可随时按牌价买卖三类资源；建「不夜集市」后开放<b>暗盘出货</b>：价格高于正常卖出，但涨暗账。每更三张商约可交单换灯币与信任。<br><b>六署采办单</b>每更一张，三选一：<b>足额交割</b>（信任高、拿钱稳）、<b>报损冲抵</b>（少交 35%、少拿钱、暗账 +7）、<b>转包灰隼</b>（不交材料、拿一半钱、灰隼 +4、六署 −2、暗账 +5）。逾期会掉六署与灰隼信任。`],
    ['10', '镜域、街面与暗账', `镜域舆情与街面灯势是两条独立的民意线；<b>暗账</b>是你攒下的把柄与回扣。暗账 ≥60 会触发六署审计（罚灯币、掉信任、清一部分暗账）；暗账 ≥35 起镜域会开始嘀咕你；但必要时它也能换六署的「已阅」。<br>「议事」（P）里的六条<b>环务令</b>和五方信任，是比刀更慢、也更长的武器。信任 ≥65 即结盟（研发「共治宪章」后 60）；盟约会带来实打实的加成。`],
    ['11', '每更事件与落更', `每更开场有一件必须回应的难事，三选一，没有标准答案；选项的数值增减都明示在按钮上。每更计时结束（或守满 30 秒后主动「落更」）会结算《更账》：商约、审计、人口、街面/镜域漂移都会列出。`],
    ['12', '给新执灯人的头三更', `先补一口 <b>堇晶井</b>（最近的堇晶节点在归灯站西侧），再补 <b>镜域中继</b> 开研究；有余力就建 <b>鸽笼居舱</b> 与 <b>哨戒塔</b>。<br>星图第一件事是抢下已测绘的「霜畿」；第一个军单尽量足额；二更前至少凑出 4–5 个战斗单位，黑潮来时不要用工人硬顶。别同时得罪三方——除非你已经准备好靠拳头把五个街区全拿下来。`],
  ];
  return `<div class="modal-backdrop howto-backdrop" id="howto-modal" data-modal="howto">
    <article class="howto-card" role="dialog" aria-modal="true" aria-label="掌灯须知">
      <header class="howto-head">
        <div><div class="mini-kicker">FIELD MANUAL / 夜港共治公约 · 内部抄本</div><h2>掌灯须知</h2><p>你不是来当英雄的。你是来让灯继续亮着、并且尽量让更多人活到启明的人。</p></div>
        <button class="icon-btn modal-close" data-action="close-modal" aria-label="关闭掌灯须知">✕</button>
      </header>
      <div class="howto-grid">${b.map(([no, title, body]) => `<section class="howto-item"><div class="howto-no">${no}</div><div><h3>${title}</h3><p>${body}</p></div></section>`).join('')}</div>
      <footer class="howto-foot"><span>更完整的世界设定、五方来历与旧事，见「夜港图志」。Esc 或点击窗外关闭。</span><button class="btn btn-primary btn-sm" data-action="close-modal">知道了，点灯去</button></footer>
    </article>
  </div>`;
}

// ── 就任简报 ─────────────────────────────────────────────────────────────

export function originHtml(selected = 'well') {
  const sel = ORIGINS.find((o) => o.id === selected) || ORIGINS[0];
  return `<div class="origin-top">
      <div class="origin-brand"><span class="brand-seal">灯</span><div><strong>长夜季 · 就任简报</strong><small>THE LAMPS ARE HANDED OVER</small></div></div>
      <button class="btn btn-quiet" data-action="origin-back">← 回标题页</button>
    </div>
    <div class="origin-copy">
      <div class="hero-eyebrow"><span class="eyebrow-line"></span><span>归灯站 · 控制台 · 更漏已合</span></div>
      <h1>上一任执灯人，<br>没有回来过这个长夜。</h1>
      <div class="origin-prose">
        <p>断灯夜第九天，你在灰湾的归灯站里接过半枚灯钥。另一半灯钥的下落，钉在一页被撕去编号的采办单上——它指向余垓带最深处那盏没人认领的「归航灯」。</p>
        <p>七更之后，长庚号会抵达轨道。七更之内，夜港要自己决定它是谁：矿盟的井架、商会的灯牌、灰隼的枪、机工的算力、六署的章，都在等你先开口。你带来的旧关系，会成为别人愿意先听你把话说完的理由。</p>
      </div>
    </div>
    <div class="origin-picker-head"><span class="mini-kicker">选择你的来处 / CHOOSE WHERE YOU COME FROM</span><span>不同出身只改初始信任与少量系数，不锁结局</span></div>
    <div class="origin-grid" role="radiogroup" aria-label="就任底色">
      ${ORIGINS.map((o) => `<button class="origin-card ${o.id === sel.id ? 'is-active' : ''}" role="radio" aria-checked="${o.id === sel.id}" data-action="origin-select" data-origin="${o.id}">
        <span class="oc-glyph">${esc(o.glyph)}</span>
        <span class="oc-kicker">${esc(o.kicker)}</span>
        <strong class="oc-name">${esc(o.name)}</strong>
        <span class="oc-en">${esc(o.en)}</span>
        <span class="oc-desc">${esc(o.desc)}</span>
        <span class="oc-perk">${esc(o.perk)}</span>
      </button>`).join('')}
    </div>
    <div class="origin-confirm">
      <div class="oc-quote"><span>“</span><p>${esc(sel.quote)}</p></div>
      <div class="oc-cta"><span class="oc-selected">你的来处：<b>${esc(sel.name)}</b></span><button class="btn btn-primary" data-action="origin-confirm">以此身份接灯 <span aria-hidden="true">→</span></button></div>
    </div>
    <p class="origin-note">接灯后自动覆盖上一次未完成的存档。进度会在每个更次自动保存到本机浏览器。</p>`;
}

export function howtoOpenFromCodexFooter() { return ''; }
