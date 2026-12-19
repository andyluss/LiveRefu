// 赤蕤 · 野潮 —— 九根湾手绘潮图（纯内联 SVG）
import { PLACES } from '../content/codex.js';

const LABEL_LAYOUT = {
  windpost: { dx: -12, dy: -18, anchor: 'end', title: '风驿·听树台' },
  candlehold: { dx: 0, dy: -26, anchor: 'middle', title: '烛冠砦' },
  canopywalk: { dx: 16, dy: 28, anchor: 'start', title: '绛冠廊' },
  nursery: { dx: -15, dy: -17, anchor: 'end', title: '育树台' },
  saltmirror: { dx: 15, dy: 24, anchor: 'start', title: '盐镜坂' },
  roost: { dx: 15, dy: 8, anchor: 'start', title: '渡巢' },
  tideeye: { dx: -14, dy: 6, anchor: 'end', title: '潮眼井' },
  brokenridge: { dx: 13, dy: -10, anchor: 'start', title: '断脊' },
  sunkenbay: { dx: 15, dy: 23, anchor: 'start', title: '沉湾' },
  homesick: { dx: -13, dy: 18, anchor: 'end', title: '望乡所' },
  mossterrace: { dx: -15, dy: -16, anchor: 'end', title: '回苔台' },
  mudflat: { dx: -12, dy: 26, anchor: 'end', title: '泥脚滩' },
  ebbstage: { dx: -16, dy: 30, anchor: 'end', title: '落潮台' },
};

function px(p) { return 70 + p.coords[0] * 6.4; }
function py(p) { return 56 + p.coords[1] * 4.5; }

function mulberry32(seed) {
  let a = seed;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function renderBayMap({ highlight = null, compact = false } = {}) {
  const rand = mulberry32(7021);
  const byId = Object.fromEntries(PLACES.map((p) => [p.id, p]));
  const trees = [];
  for (let i = 0; i < 110; i++) {
    const x = 70 + rand() * 620;
    const y = 66 + rand() * 184;
    // 避开湾心与盐地
    if (Math.hypot((x - 430) / 1.2, y - 320) < 160) continue;
    if (x > 470 && y > 220) continue;
    trees.push({ x: x.toFixed(1), y: y.toFixed(1), r: (2 + rand() * 4.4).toFixed(1), c: rand() < 0.5 ? '#d05861' : rand() < 0.5 ? '#a33e63' : '#7e3662', o: (0.35 + rand() * 0.45).toFixed(2) });
  }
  const stars = [];
  for (let i = 0; i < 34; i++) {
    const x = 600 + rand() * 110;
    const y = 60 + rand() * 160;
    stars.push({ x: x.toFixed(1), y: y.toFixed(1), r: (1 + rand() * 2.2).toFixed(1) });
  }
  const routeLine = (id) => highlight && highlight !== id ? 'opacity:.24' : '';
  const placesSvg = PLACES.map((p) => {
    const x = px(p); const y = py(p);
    const l = LABEL_LAYOUT[p.id] || { dx: 12, dy: -12, anchor: 'start', title: p.name };
    const isSpecial = p.id === 'windpost' || p.id === 'ebbrite';
    return `
      <g class="map-place ${highlight === p.id ? 'is-hot' : ''}" data-place="${p.id}" tabindex="0" role="button" aria-label="${p.name}">
        <circle class="map-place-halo" cx="${x}" cy="${y}" r="16"/>
        <circle class="map-place-dot" cx="${x}" cy="${y}" r="${p.kind === '中心' || p.id === 'ebb' ? 5 : 4.2}"/>
        <circle cx="${x}" cy="${y}" r="9.5" fill="none" stroke="currentColor" stroke-width=".8" opacity=".55"/>
        <line x1="${x}" y1="${y}" x2="${x + l.dx * 0.56}" y2="${y + l.dy * 0.56}" stroke="currentColor" stroke-width=".8" opacity=".45"/>
        <text x="${x + l.dx}" y="${y + l.dy + 4}" text-anchor="${l.anchor}" class="map-label">${l.title}</text>
      </g>`;
  }).join('');

  return `<svg class="bay-map${compact ? ' compact' : ''}" viewBox="0 0 760 560" role="img" aria-label="九根湾手绘潮图：湾北烛冠砦、湾东盐镜坂与渡巢、湾南沉湾与望乡所、湾西泥脚滩、湾心落潮台">
    <defs>
      <radialGradient id="seaG" cx="50%" cy="42%" r="72%">
        <stop offset="0%" stop-color="#144954"/>
        <stop offset="56%" stop-color="#103640"/>
        <stop offset="100%" stop-color="#0b202b"/>
      </radialGradient>
      <linearGradient id="landG" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#542a40"/>
        <stop offset="55%" stop-color="#432338"/>
        <stop offset="100%" stop-color="#311d32"/>
      </linearGradient>
      <radialGradient id="canopyG" cx="42%" cy="28%" r="70%">
        <stop offset="0%" stop-color="#a13e5e" stop-opacity=".42"/>
        <stop offset="80%" stop-color="#6a2946" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="saltG" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#ffd6c6" stop-opacity=".3"/>
        <stop offset="100%" stop-color="#ffb09e" stop-opacity=".04"/>
      </linearGradient>
      <radialGradient id="bayG" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="#4ad8c4" stop-opacity=".26"/>
        <stop offset="100%" stop-color="#2a9fa0" stop-opacity="0"/>
      </radialGradient>
      <pattern id="hatch" width="16" height="16" patternUnits="userSpaceOnUse" patternTransform="rotate(-24)">
        <path d="M0 8 Q4 4 8 8 T16 8" fill="none" stroke="#9fe9df" stroke-width=".8" opacity=".12"/>
      </pattern>
      <filter id="softGlow" x="-40%" y="-40%" width="180%" height="180%">
        <feGaussianBlur stdDeviation="2.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
      </filter>
    </defs>
    <rect width="760" height="560" fill="url(#seaG)"/>
    <rect width="760" height="560" fill="url(#hatch)"/>
    <!-- 潮线 -->
    <g fill="none" stroke="#9cdfd6" stroke-width="1" opacity=".16">
      <path d="M18 498 Q80 480 142 498 T268 498 T394 498 T520 498 T646 498 T760 494"/>
      <path d="M20 524 Q90 510 154 524 T286 524 T414 524 T542 524 T670 524 T760 520"/>
      <path d="M0 462 Q66 450 124 462 T244 462 T362 462 T480 462 T600 462 T724 466"/>
      <path d="M28 80 Q72 67 114 80 T196 80 T278 80"/>
    </g>
    <!-- 陆地 -->
    <path d="M30 92 C92 42 178 24 252 42 C318 18 400 12 468 32 C538 16 626 34 676 86 C718 130 738 190 715 236 C692 280 676 302 692 334 C722 388 708 440 648 452 C600 464 566 438 552 398 C540 364 563 332 524 320 C494 310 470 332 464 364 C454 412 436 466 390 488 C330 514 248 500 208 464 C172 432 180 384 210 350 C238 318 268 310 246 272 C224 234 162 242 116 210 C72 180 66 140 30 92 Z" fill="url(#landG)" stroke="#d8a488" stroke-width="1.5" opacity=".98"/>
    <path d="M30 92 C92 42 178 24 252 42 C318 18 400 12 468 32 C538 16 626 34 676 86 C718 130 738 190 715 236" fill="none" stroke="#f5c6a4" stroke-width=".7" opacity=".32"/>
    <path d="M204 332 C236 320 264 292 292 294 C330 298 348 326 392 330 C438 334 462 300 508 302 C552 306 584 342 564 380 C548 412 540 442 504 446 C462 452 440 420 420 388 C404 362 376 380 366 416 C350 468 286 486 236 460" fill="none" stroke="#e4af93" stroke-width=".8" opacity=".22"/>
    <rect x="504" y="242" width="218" height="214" rx="50" fill="url(#saltG)" transform="rotate(8 613 349)"/>
    <ellipse cx="430" cy="356" rx="138" ry="112" fill="url(#bayG)"/>
    <ellipse cx="540" cy="140" rx="160" ry="100" fill="url(#canopyG)"/>
    <!-- 森林点 -->
    <g>${trees.map((t) => `<circle cx="${t.x}" cy="${t.y}" r="${t.r}" fill="${t.c}" opacity="${t.o}"/>`).join('')}</g>
    <!-- 远山 / 断脊 -->
    <g fill="none" stroke="#e4b395" stroke-width="1.2" opacity=".35">
      <path d="m606 176 18-30 16 20 13-24 20 36"/><path d="m636 180 12-18 14 22"/>
    </g>
    <!-- 盐纹 -->
    <g stroke="#ffe6da" stroke-width=".8" opacity=".34" fill="none">
      <path d="m548 326 22 10m-16 15 26 9m-22 14 24 8m-44 8 20 9m62-56 20 8m40-20 20 8"/>
      <path d="m594 318 42 16m-72 8 36 14"/>
    </g>
    <!-- 沉湾里的船骨 -->
    <g transform="translate(404 384) rotate(-18)" stroke="#e7c3a4" stroke-width="1.4" fill="none" opacity=".65">
      <path d="M-34 0 Q0 22 34 0"/><path d="M-30 0v-12M-15 6v-15M2 10V-8M18 6v-13M30 0v-12"/><path d="M-22 0h44"/>
    </g>
    <!-- 潮眼井 -->
    <g transform="translate(478 289)" fill="none" stroke="#ffd88e" stroke-width="1.2" opacity=".8">
      <circle r="13"/><circle r="19" stroke-dasharray="2 4"/><circle r="6"/><path d="M0-24v6M0 18v6M-24 0h6M18 0h6"/>
    </g>
    <!-- 三路 -->
    <g fill="none" stroke-linecap="round">
      <path d="M322 170 Q356 152 367 199 Q342 250 236 192" stroke="#ff6b5d" stroke-width="2.4" stroke-dasharray="1 7" ${routeLine('canopy')} filter="url(#softGlow)"/>
      <path d="M336 184 Q430 196 485 280 Q505 330 533 337 Q566 328 588 271" stroke="#ffc56e" stroke-width="2.4" stroke-dasharray="1 7" ${routeLine('salt')} filter="url(#softGlow)"/>
      <path d="M326 186 Q312 262 396 292 Q428 330 380 380 Q338 416 302 397 Q268 378 250 352" stroke="#55d8c4" stroke-width="2.4" stroke-dasharray="1 7" ${routeLine('drowned')} filter="url(#softGlow)"/>
    </g>
    <g font-family="'Avenir Next','PingFang SC',sans-serif" font-size="11" font-weight="600" letter-spacing=".16em">
      <text x="280" y="134" fill="#ffb09e" transform="rotate(-14 280 134)">绛 冠 线</text>
      <text x="410" y="212" fill="#ffd58a" transform="rotate(34 410 212)">盐 镜 线</text>
      <text x="332" y="356" fill="#8ceadb" transform="rotate(20 332 356)">沉 湾 线</text>
    </g>
    <!-- 落潮台星标 -->
    <g class="map-place" data-place="ebb" tabindex="0" role="button" aria-label="落潮台">
      <circle cx="${px(byId.ebbstage)}" cy="${py(byId.ebbstage)}" r="15" fill="none" stroke="#ffd88e" stroke-width="1.2" opacity=".65"/>
      <path d="M${px(byId.ebbstage)} ${py(byId.ebbstage) - 8} l2.5 5.3 5.7.8-4.1 4 1 5.6-5.1-2.6-5.1 2.6 1-5.6-4.1-4 5.7-.8z" fill="#ffd88e"/>
    </g>
    <g>${placesSvg}</g>
    <!-- 标题与图例 -->
    <g font-family="'Songti SC','STSong',serif" fill="#f6e4cf">
      <text x="34" y="42" font-size="25" font-weight="700" letter-spacing=".18em">九根湾潮图</text>
      <text x="34" y="61" font-family="'Avenir Next','PingFang SC',sans-serif" font-size="9.5" letter-spacing=".28em" fill="#c4a9ae">NINE-ROOT BAY · TIDE CHART</text>
    </g>
    <!-- 指北与图例 -->
    <g transform="translate(706 520)" fill="none" stroke="#f2d7ba" stroke-width="1.1">
      <circle r="23" opacity=".45"/><path d="M0-17 5 2 0-2-5 2Z" fill="#ffc56e" stroke="none"/><text x="0" y="-27" text-anchor="middle" font-size="9" fill="#f3d6b8" stroke="none" font-family="'Avenir Next',sans-serif" letter-spacing=".12em">N</text>
    </g>
    <g transform="translate(36 520)" font-family="'Avenir Next','PingFang SC',sans-serif" font-size="10" fill="#d8c2c3">
      <line x1="0" y1="-4" x2="32" y2="-4" stroke="#ffc56e" stroke-width="2" stroke-dasharray="1 5" stroke-linecap="round"/><text x="39" y="0">潮路 · 三路各三潮里</text>
      <line x1="0" y1="14" x2="32" y2="14" stroke="#8deadd" stroke-width="1" opacity=".5"/><text x="39" y="18">浅滩与沉湾</text>
    </g>
    <text x="726" y="54" text-anchor="end" font-family="'Songti SC',serif" font-size="12" fill="#e8c9a9" opacity=".85">潮历四十一年 · 落潮月</text>
  </svg>`;
}

export default renderBayMap;
