// 听风滩的插画层（v1.1.1 美术精修）：程序化手绘风 SVG，无外部图片。
// 场景用「退潮后的金色午后」为底；夜潮时用 CSS 夜色蒙版 + 月星/萤火覆盖层，不改素材。
// 每位邻居 / 潮水送来的东西都有一枚独立的小插画，在潮滩热点、手记卡与图志里复用。

const svgOpen = '<svg class="shore-portrait" viewBox="0 0 96 96" aria-hidden="true" focusable="false">';
const svgClose = () => '</svg>';

const CRAB = `${svgOpen}
  <ellipse cx="48" cy="82" rx="29" ry="5" fill="#123f42" opacity=".16"/>
  <g stroke="#b55d40" stroke-width="3" stroke-linecap="round" fill="none">
    <path d="M31 59 C 20 62 14 68 11 75"/><path d="M33 64 C 24 70 21 76 20 83"/>
    <path d="M65 59 C 76 62 82 68 85 75"/><path d="M63 64 C 72 70 75 76 76 83"/>
  </g>
  <path d="M25 60 C 27 44 37 36 48 36 C 59 36 69 44 71 60 C 63 68 33 68 25 60Z" fill="#e78d62"/>
  <ellipse cx="45" cy="50" rx="17" ry="8" fill="#f7b48c" opacity=".86"/>
  <path d="M35 50c3-4 8-6 13-6s10 2 13 5" fill="none" stroke="#ffd0ab" stroke-width="1.8" opacity=".75"/>
  <g stroke="#dc855d" stroke-width="3.2" stroke-linecap="round" fill="none"><path d="M35 42 Q 31 34 32 27"/><path d="M61 42 Q 65 34 64 27"/></g>
  <circle cx="32" cy="25" r="6.2" fill="#fffdf1"/><circle cx="64" cy="25" r="6.2" fill="#fffdf1"/>
  <circle cx="32" cy="26" r="2.6" fill="#20484a"/><circle cx="64" cy="26" r="2.6" fill="#20484a"/>
  <circle cx="30.6" cy="24.4" r="1" fill="#fff"/><circle cx="62.6" cy="24.4" r="1" fill="#fff"/>
  <g stroke="#b55d40" stroke-width="2.2" fill="#f19a6d" stroke-linejoin="round">
    <path d="M27 51 C 20 46 11 47 7 41 C 4 34 9 29 15 31 C 18 24 28 22 33 30 C 39 36 35 46 27 51Z"/>
    <path d="M28 40 C 23 37 18 37 14 40 C 18 43 23 43 28 40Z" fill="#ffd4ad" stroke="none"/>
    <path d="M70 49 C 76 45 83 45 87 40 C 90 34 86 30 81 32 C 78 26 70 25 66 32 C 61 37 64 45 70 49Z"/>
    <path d="M70 39 C 74 36 78 36 82 39 C 78 42 74 42 70 39Z" fill="#ffd4ad" stroke="none"/>
  </g>
  <path d="M40 58 Q 48 63 56 58" fill="none" stroke="#8f4934" stroke-width="1.8" stroke-linecap="round" opacity=".55"/>
${svgClose()}`;

const BARNACLE = `${svgOpen}
  <ellipse cx="48" cy="82" rx="30" ry="5.5" fill="#123f42" opacity=".16"/>
  <path d="M12 73 C 24 64 33 68 41 70 C 52 61 66 64 73 68 C 83 68 88 74 84 81 C 66 87 29 86 12 79Z" fill="#849d92"/>
  <g stroke="#9eafa2" stroke-width="2.2" stroke-linejoin="round">
    <path d="M22 70 C 17 54 23 42 32 38 C 42 35 48 47 46 66 C 38 73 28 73 22 70Z" fill="#f4ecd8"/>
    <path d="M46 66 C 41 51 48 34 58 31 C 68 29 74 43 70 61 C 64 68 53 69 46 66Z" fill="#eee5ce"/>
    <path d="M64 69 C 61 57 66 45 74 43 C 82 42 87 53 82 66 C 77 72 69 72 64 69Z" fill="#f7f0dd"/>
  </g>
  <g fill="#345b59">
    <ellipse cx="33" cy="48" rx="4.8" ry="3.1" transform="rotate(-18 33 48)"/>
    <ellipse cx="58" cy="41" rx="5" ry="3.2" transform="rotate(12 58 41)"/>
    <ellipse cx="74" cy="52" rx="4.2" ry="2.7" transform="rotate(16 74 52)"/>
  </g>
  <g fill="none" stroke="#c6bca3" stroke-width="1.1" opacity=".9">
    <path d="M24 64 C 28 52 30 45 33 41M28 68 C 33 55 37 45 39 41M49 60 C 54 48 55 40 58 35M55 65 C 59 52 61 44 62 36M69 65 C 72 56 74 50 75 46"/>
  </g>
  <g fill="#b9e4db" opacity=".85"><circle cx="30" cy="58" r="2"/><circle cx="60" cy="53" r="1.8"/><circle cx="78" cy="60" r="1.5"/></g>
  <path d="M26 68 C 34 72 45 72 52 68" fill="none" stroke="#6f8a80" stroke-width="1.4" opacity=".55"/>
${svgClose()}`;

function anemoneArt() {
  const rays = [-68, -50, -32, -16, 0, 16, 32, 50, 68];
  const bands = rays.map((deg, i) => `<g transform="rotate(${deg} 48 70)"><path d="M48 68 Q ${i % 2 ? 43 : 53} 51 48 ${i % 2 ? 24 : 28}" fill="none" stroke="${i % 2 ? '#f59aa2' : '#f7b0ac'}" stroke-width="5.6" stroke-linecap="round"/><circle cx="48" cy="${i % 2 ? 24 : 28}" r="3.4" fill="#ffd7cd"/></g>`).join('');
  return `${svgOpen}
    <ellipse cx="48" cy="84" rx="27" ry="5" fill="#123f42" opacity=".16"/>
    ${bands}
    <ellipse cx="48" cy="71" rx="20" ry="13" fill="#d9747e"/>
    <ellipse cx="46" cy="68" rx="14" ry="8.5" fill="#f6a4a5"/>
    <ellipse cx="48" cy="70" rx="7" ry="5" fill="#a95161"/>
    <circle cx="48" cy="70" r="2.2" fill="#ffe1d3"/>
    <g fill="#fff" opacity=".7"><circle cx="23" cy="60" r="2.1"/><circle cx="75" cy="53" r="1.6"/><circle cx="68" cy="78" r="1.8"/></g>
  ${svgClose()}`;
}

const BIRD = `${svgOpen}
  <ellipse cx="48" cy="84" rx="28" ry="5" fill="#0b3a40" opacity=".16"/>
  <g fill="none" stroke="#e9f8f0" stroke-width="2" opacity=".8"><path d="M12 80c9-4 16-4 25 0M62 82c9-3 15-3 22 0M22 86c8-3 14-3 22 0"/></g>
  <g stroke="#364f63" stroke-width="2.3" stroke-linecap="round" fill="none"><path d="M45 60 L43 78 M43 78 L37 82 M43 78 L48 82"/><path d="M56 59 L57 77 M57 77 L51 81 M57 77 L63 80"/></g>
  <path d="M70 40 C 80 44 84 56 77 66 C 69 72 55 67 50 57 C 53 48 61 40 70 40Z" fill="#7d95a8"/>
  <path d="M66 46 C 73 45 79 50 78 57 C 73 56 67 52 64 48Z" fill="#dbe9ee"/>
  <path d="M52 55 C 45 47 40 34 32 27 C 26 22 21 24 19 28 C 22 34 30 38 35 47 C 38 54 41 62 50 64Z" fill="#e9f1ef"/>
  <path d="M35 47 C 42 42 52 42 59 48 C 55 55 47 59 39 57Z" fill="#a9bdca"/>
  <circle cx="27" cy="26" r="7" fill="#f8fbf4"/>
  <path d="M34 25 C 44 25 52 27 61 30 C 51 30 43 30 34 28Z" fill="#d8a86b"/>
  <circle cx="28" cy="25" r="2.1" fill="#203c4a"/><circle cx="27.2" cy="24.2" r=".8" fill="#fff"/>
  <path d="M17 29 C 11 32 8 34 6 36 C 11 36 16 35 22 33Z" fill="#d8a86b"/>
  <path d="M60 49 C 64 50 68 53 70 57" fill="none" stroke="#557085" stroke-width="1.6" stroke-linecap="round"/>
  <g fill="#ffffff" opacity=".7"><circle cx="20" cy="56" r="2"/><circle cx="82" cy="68" r="1.5"/></g>
${svgClose()}`;

const RAY = `${svgOpen}
  <ellipse cx="48" cy="82" rx="30" ry="5" fill="#0c3c43" opacity=".14"/>
  <path d="M48 33 C 39 27 23 28 12 42 C 24 41 36 46 48 57 C 60 46 72 41 84 42 C 73 28 57 27 48 33Z" fill="#77d4ce"/>
  <path d="M48 36 C 40 32 28 32 18 39 C 28 39 38 43 48 53 C 58 43 68 39 78 39 C 68 32 56 32 48 36Z" fill="#b3ebe2" opacity=".88"/>
  <path d="M48 56 C 46 64 47 72 51 79 C 52 73 53 66 52 58Z" fill="#4cafb4"/>
  <g stroke="#f1fff9" stroke-width="1.4" stroke-linecap="round" opacity=".75"><path d="M27 36 C 31 39 34 43 36 47M22 38 C 27 41 31 45 33 49M69 36 C 65 39 62 43 60 47M74 38 C 69 41 65 45 63 49"/></g>
  <g fill="#1e5e63"><ellipse cx="40" cy="39" rx="1.8" ry="1.3"/><ellipse cx="56" cy="39" rx="1.8" ry="1.3"/></g>
  <g fill="#ffffff" opacity=".85"><circle cx="27" cy="59" r="1.8"/><circle cx="67" cy="61" r="1.3"/><circle cx="77" cy="52" r="1.1"/></g>
${svgClose()}`;

const WETPAGE = `${svgOpen}
  <ellipse cx="48" cy="82" rx="26" ry="5" fill="#0d3f42" opacity=".15"/>
  <g transform="rotate(-9 48 48)">
    <path d="M25 18 C 32 14 58 14 68 18 C 71 31 70 55 66 72 C 58 77 35 76 27 72 C 24 57 23 34 25 18Z" fill="#f3e5ba" stroke="#c5ab77" stroke-width="2"/>
    <path d="M56 18 C 60 12 68 13 72 19 L 68 28 C 63 28 60 24 56 18Z" fill="#e9d29e" stroke="#bda575" stroke-width="1.8"/>
    <path d="M31 32 C 39 29 47 29 55 32 M31 41 C 42 38 51 38 61 41 M31 50 C 39 47 48 47 58 50 M31 59 C 38 57 43 57 48 59" fill="none" stroke="#a88f63" stroke-width="2" stroke-linecap="round" opacity=".62"/>
    <path d="M29 65 C 33 61 37 62 39 66 C 41 71 37 74 31 73Z" fill="#a8d6c5" opacity=".62"/>
    <circle cx="58" cy="68" r="4" fill="#b8d9c8" opacity=".6"/><circle cx="63" cy="60" r="1.7" fill="#b8d9c8" opacity=".7"/>
    <path d="M70 38 C 77 49 76 63 67 72" fill="none" stroke="#7eb7ad" stroke-width="3" stroke-linecap="round" opacity=".5"/>
  </g>
  <g fill="#d4efff" opacity=".85"><circle cx="28" cy="67" r="2.2"/><circle cx="72" cy="75" r="1.8"/><circle cx="64" cy="82" r="1.4"/></g>
${svgClose()}`;

const SEAGLASS = `${svgOpen}
  <ellipse cx="48" cy="80" rx="24" ry="5" fill="#0c3f43" opacity=".14"/>
  <path d="M18 51 C 24 33 40 23 56 25 C 72 28 81 43 77 60 C 73 76 57 82 42 78 C 28 75 14 66 18 51Z" fill="#7cc7b5" stroke="#d8fff2" stroke-width="2"/>
  <path d="M25 50 C 31 37 43 30 54 30 C 64 31 70 40 69 50 C 67 62 55 68 43 67 C 33 66 22 61 25 50Z" fill="#b6f0dc" opacity=".75"/>
  <path d="M33 43 C 38 35 48 32 56 34" fill="none" stroke="#ffffff" stroke-width="3" stroke-linecap="round" opacity=".8"/>
  <g fill="#3d968b" opacity=".55"><circle cx="60" cy="58" r="2.6"/><circle cx="38" cy="60" r="1.8"/><circle cx="50" cy="47" r="1.4"/></g>
  <g fill="#fff" opacity=".8"><path d="M72 24 l2 5 5 2 -5 2 -2 5 -2 -5 -5 -2 5 -2Z"/><circle cx="21" cy="31" r="2"/><circle cx="84" cy="70" r="1.7"/></g>
${svgClose()}`;

const PORTRAITS = { crab: CRAB, barnacle: BARNACLE, anemone: anemoneArt(), bird: BIRD, ray: RAY, wetpage: WETPAGE, seaglass: SEAGLASS };

export function shorePortrait(id) {
  return PORTRAITS[id] || '';
}

/** 夜潮覆盖层：月、星、萤火与一点潮心树的远光。由 .shore-scene.is-night 控制显隐。 */
export function shoreNightOverlay() {
  const stars = [[80, 56, 1.6], [150, 96, 1.1], [236, 42, 1.5], [320, 80, 1.1], [410, 50, 1.7], [498, 104, 1.2], [588, 46, 1.4], [670, 88, 1.1], [744, 36, 1.5], [872, 42, 1.1], [938, 86, 1.5], [560, 140, 1.1], [132, 150, 1.2], [290, 122, 1.0], [900, 126, 1.2], [700, 154, .9], [466, 152, .9], [64, 118, 1.1]];
  const fireflies = [[152, 402, 1.2, 0], [218, 466, .8, 1.4], [286, 332, 1.0, 2.1], [368, 512, 1.3, .6], [520, 396, .8, 1.7], [650, 474, 1.0, 2.8], [708, 342, 1.2, .9], [866, 514, .9, 2.3], [924, 402, 1.3, 1.1], [390, 290, .8, 3.1], [780, 252, 1.0, 1.9], [584, 560, .8, .4]];
  return `<svg class="shore-night-sky" viewBox="0 0 1000 620" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs>
      <radialGradient id="sh-moon-glow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#e9fff3" stop-opacity=".75"/><stop offset=".42" stop-color="#bdeee0" stop-opacity=".28"/><stop offset="1" stop-color="#a9e4dc" stop-opacity="0"/></radialGradient>
      <radialGradient id="sh-moon" cx=".38" cy=".34" r=".7"><stop offset="0" stop-color="#fffff0"/><stop offset=".72" stop-color="#e0f4d9"/><stop offset="1" stop-color="#b0d9ce"/></radialGradient>
      <radialGradient id="sh-firefly" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#fff6b0" stop-opacity="1"/><stop offset=".35" stop-color="#c8f2a4" stop-opacity=".7"/><stop offset="1" stop-color="#8ee8b2" stop-opacity="0"/></radialGradient>
    </defs>
    <g class="sh-stars">${stars.map(([x, y, r], i) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#f4ffdc" opacity="${0.35 + (i % 4) * 0.13}"/>`).join('')}</g>
    <circle cx="814" cy="98" r="150" fill="url(#sh-moon-glow)"/>
    <circle cx="814" cy="98" r="35" fill="url(#sh-moon)"/>
    <path d="M796 82 C 806 74 812 76 818 80 C 806 84 802 92 804 102 C 792 98 788 88 796 82Z" fill="#bfd9c4" opacity=".42"/>
    <g class="sh-fireflies">${fireflies.map(([x, y, r, delay], i) => `<g transform="translate(${x} ${y})"><circle r="${20 * r}" fill="url(#sh-firefly)" opacity=".5"/><circle r="${2.8 * r}" fill="#fff8bd" opacity=".98"/>${i % 3 === 0 ? `<circle cx="${-8 * r}" cy="${-6 * r}" r="${1.1 * r}" fill="#eaffc5" opacity=".8"/>` : ''}</g>`).join('')}</g>
  </svg>`;
}

/** 主场景：退潮后的听风滩（金色午后底 + 可选夜色由 CSS 处理）。 */
export function shoreSceneArt() {
  return `<svg class="shore-art" viewBox="0 0 1000 620" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs>
      <linearGradient id="sh-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff4c8"/><stop offset=".45" stop-color="#d9f7e4"/><stop offset=".8" stop-color="#9feae5"/><stop offset="1" stop-color="#7edbd9"/></linearGradient>
      <radialGradient id="sh-sun" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#fffde8" stop-opacity=".98"/><stop offset=".36" stop-color="#ffeeb1" stop-opacity=".78"/><stop offset="1" stop-color="#ffedac" stop-opacity="0"/></radialGradient>
      <linearGradient id="sh-sea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8ce6d7"/><stop offset=".38" stop-color="#3bc6ca"/><stop offset=".78" stop-color="#159ab4"/><stop offset="1" stop-color="#0e7d9e"/></linearGradient>
      <linearGradient id="sh-wet" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c2ebd7" stop-opacity=".9"/><stop offset=".55" stop-color="#b5ddc5" stop-opacity=".8"/><stop offset="1" stop-color="#e6d7a9" stop-opacity="0"/></linearGradient>
      <linearGradient id="sh-sand" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f5e8bc"/><stop offset=".42" stop-color="#ecd9a8"/><stop offset="1" stop-color="#cfb681"/></linearGradient>
      <linearGradient id="sh-rock" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#c1d0bf"/><stop offset=".35" stop-color="#93b0a1"/><stop offset=".76" stop-color="#608780"/><stop offset="1" stop-color="#3d6666"/></linearGradient>
      <linearGradient id="sh-cliff" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#719b8b"/><stop offset=".55" stop-color="#4c776f"/><stop offset="1" stop-color="#2d5154"/></linearGradient>
      <linearGradient id="sh-pool" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d8fff4" stop-opacity=".96"/><stop offset=".45" stop-color="#7fe4dd" stop-opacity=".9"/><stop offset="1" stop-color="#30aeb9" stop-opacity=".88"/></linearGradient>
      <radialGradient id="sh-pool-glow" cx=".5" cy=".4" r=".65"><stop offset="0" stop-color="#ffffe7" stop-opacity=".65"/><stop offset=".5" stop-color="#c5fff4" stop-opacity=".25"/><stop offset="1" stop-color="#b0fff5" stop-opacity="0"/></radialGradient>
      <linearGradient id="sh-leaf" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#a7df9a"/><stop offset="1" stop-color="#368c6d"/></linearGradient>
      <linearGradient id="sh-reeds" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b5d68e"/><stop offset="1" stop-color="#32795f"/></linearGradient>
      <filter id="sh-blur-s"><feGaussianBlur stdDeviation="7"/></filter>
      <filter id="sh-blur-m"><feGaussianBlur stdDeviation="20"/></filter>
      <filter id="sh-blur-l"><feGaussianBlur stdDeviation="38"/></filter>
      <filter id="sh-paper"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" stitchTiles="stitch" result="n"/><feColorMatrix in="n" type="matrix" values="0 0 0 0 .55  0 0 0 0 .48  0 0 0 0 .3  0 0 0 .11 0"/><feComposite operator="in" in2="SourceGraphic"/></filter>
    </defs>

    <!-- 天光 -->
    <rect width="1000" height="620" fill="url(#sh-sky)"/>
    <circle cx="812" cy="92" r="210" fill="url(#sh-sun)" class="sh-sun-halo"/>
    <circle class="sh-sun-core" cx="814" cy="92" r="42" fill="#fffbe8" opacity=".96"/>
    <g class="sh-clouds" opacity=".62" fill="#ffffff">
      <ellipse cx="170" cy="110" rx="135" ry="25" filter="url(#sh-blur-m)"/>
      <ellipse cx="610" cy="70" rx="105" ry="18" filter="url(#sh-blur-m)"/>
      <ellipse cx="442" cy="148" rx="86" ry="12" filter="url(#sh-blur-m)"/>
      <ellipse cx="880" cy="176" rx="92" ry="13" filter="url(#sh-blur-m)"/>
    </g>
    <!-- 远处：万卷岛的一角 -->
    <g class="sh-far-island" opacity=".8">
      <ellipse cx="262" cy="196" rx="150" ry="14" fill="#2d8582" opacity=".3" filter="url(#sh-blur-s)"/>
      <path d="M128 197 C 164 168 208 152 250 152 C 294 148 334 164 374 192 C 342 200 300 205 254 205 C 204 205 162 203 128 197Z" fill="#4b9c89" opacity=".72"/>
      <path d="M240 152 C 244 118 268 96 300 94 C 332 96 352 118 358 148 C 332 156 274 157 240 152Z" fill="#3b8c7e" opacity=".66"/>
      <path d="M270 154 L 267 118 M294 154 L 293 104 M318 155 L 322 112" stroke="#3a7f73" stroke-width="3" opacity=".7"/>
      <path d="M208 172 C 232 154 290 148 326 168 C 336 176 326 186 300 190 C 262 195 214 188 208 172Z" fill="#9ce3cb" opacity=".45"/>
      <path d="M218 170 C 250 158 286 160 314 172" fill="none" stroke="#fff5cf" stroke-width="2.2" opacity=".6"/>
      <g fill="#fff3b3"><circle cx="236" cy="171" r="2"/><circle cx="258" cy="166" r="1.5"/><circle cx="284" cy="165" r="2"/><circle cx="306" cy="172" r="1.5"/><circle cx="328" cy="179" r="1.3"/></g>
      <g stroke="#38766e" stroke-width="2.4" fill="none" stroke-linecap="round"><path d="M192 194 C 184 284 156 344 120 392"/><path d="M220 199 C 208 274 190 336 174 390"/><path d="M340 198 C 346 242 360 276 384 302"/></g>
      <g fill="#6bb8a0"><circle cx="188" cy="232" r="4"/><circle cx="177" cy="282" r="3"/><circle cx="345" cy="240" r="3.4"/></g>
    </g>
    <!-- 海 -->
    <path d="M0 202 C 160 184 300 222 490 212 C 660 202 810 178 1000 200 L1000 480 L0 480Z" fill="url(#sh-sea)"/>
    <path d="M0 210 C 200 190 320 228 520 218 C 690 210 830 190 1000 208" fill="none" stroke="#d8fff5" stroke-width="2" opacity=".45"/>
    <g class="sh-wave-1" fill="none" stroke="#f3fff9" stroke-linecap="round" opacity=".42">
      <path d="M48 252 C 86 240 124 240 160 250 C 196 260 232 260 268 250 M590 240 C 634 224 686 224 728 240 C 770 256 812 254 850 240" stroke-width="3"/>
      <path d="M280 288 C 318 276 356 276 392 288 C 428 300 464 298 498 286 M720 292 C 756 282 790 282 824 292 C 858 302 892 302 926 290" stroke-width="2.4"/>
      <path d="M40 326 C 86 310 130 310 174 324 C 218 338 260 338 302 324 M522 320 C 566 304 616 304 660 318 C 704 332 746 332 788 316 M834 334 C 866 324 898 324 930 334" stroke-width="2.2"/>
      <path d="M110 366 C 150 352 190 352 230 364 M640 352 C 690 336 740 336 786 354 M820 370 C 854 358 884 358 916 370" stroke-width="2"/>
    </g>
    <g class="sh-sun-path" fill="none" stroke="#fff5c8" stroke-linecap="round" opacity=".6">
      <path d="M802 218 C 816 214 824 214 838 218 M792 244 C 812 238 828 238 850 244 M780 270 C 806 262 834 262 860 272 M768 298 C 800 288 842 288 878 300 M748 330 C 786 316 842 316 884 330 M732 362 C 774 348 836 348 884 362" stroke-width="4" filter="url(#sh-blur-s)"/>
    </g>
    <!-- 远舟 / 页鲼 -->
    <g class="sh-far-boat" opacity=".85">
      <path d="M466 232 C 480 238 506 240 530 234 L 522 241 C 502 245 480 242 468 237Z" fill="#2e7677"/>
      <path d="M492 232 C 492 218 494 208 498 198 C 504 210 507 222 508 233Z" fill="#fff5d7" opacity=".9"/>
      <path d="M500 198 C 512 204 520 214 524 226 C 514 222 506 218 500 214Z" fill="#f7e3b3" opacity=".8"/>
    </g>
    <g class="sh-far-rays" fill="#d8fbf1" opacity=".65">
      <path d="M604 170 C 590 156 570 158 552 168 C 574 170 590 176 604 186 C 618 176 634 170 656 168 C 638 158 618 156 604 170Z"/>
      <path d="M692 136 C 680 125 664 126 650 134 C 668 136 680 140 692 148 C 704 140 716 136 734 134 C 720 126 704 125 692 136Z" opacity=".8"/>
      <path d="M742 188 C 732 180 720 181 710 187 C 724 188 734 191 742 197 C 750 191 760 188 774 187 C 764 181 752 180 742 188Z" opacity=".6"/>
    </g>
    <!-- 沙滩 -->
    <path d="M0 372 C 138 348 230 380 350 396 C 486 416 610 396 756 416 C 862 430 942 426 1000 412 L1000 620 L0 620Z" fill="url(#sh-wet)"/>
    <path d="M0 406 C 140 378 262 400 398 426 C 544 454 664 428 820 446 C 902 456 960 452 1000 444 L1000 620 L0 620Z" fill="url(#sh-sand)"/>
    <path d="M0 432 C 142 404 270 430 400 454 C 540 480 660 454 820 472 C 902 482 958 478 1000 470 L1000 620 L0 620Z" fill="#e4d2a4" opacity=".52"/>
    <!-- 潮水线 / 白沫 -->
    <path d="M0 392 C 126 368 216 386 316 400 C 434 418 560 402 692 416 C 814 430 920 428 1000 416" fill="none" stroke="#f1fff6" stroke-width="8" opacity=".46" stroke-linecap="round" filter="url(#sh-blur-s)"/>
    <path d="M0 396 C 122 376 212 388 306 404 C 430 420 556 406 690 420 C 812 432 912 430 1000 421" fill="none" stroke="#ffffff" stroke-width="2.6" opacity=".74" stroke-linecap="round"/>
    <g class="sh-foam" fill="#ffffff" opacity=".8">
      <ellipse cx="102" cy="392" rx="22" ry="3"/><ellipse cx="310" cy="397" rx="34" ry="3.6"/><ellipse cx="480" cy="414" rx="26" ry="3"/><ellipse cx="612" cy="409" rx="24" ry="3.2"/><ellipse cx="742" cy="423" rx="30" ry="3"/><ellipse cx="930" cy="428" rx="22" ry="2.6"/>
    </g>
    <!-- 沙纹 / 脚印 / 贝壳 -->
    <g class="sh-sand-ripples" fill="none" stroke="#b29c6e" stroke-linecap="round" opacity=".46">
      <path d="M70 488 C 150 470 226 480 302 498 M84 504 C 154 490 224 496 282 512 M510 520 C 600 500 690 508 780 526 M540 540 C 620 524 706 530 784 546 M200 566 C 300 544 398 550 480 570 M590 584 C 676 566 760 570 840 586" stroke-width="2.2"/>
      <path d="M36 574 C 120 552 194 558 262 578 M702 604 C 772 588 836 592 900 604 M330 606 C 394 592 452 594 510 608" stroke-width="1.8"/>
    </g>
    <g class="sh-footprints" fill="#a88f63" opacity=".42">
      <ellipse cx="122" cy="590" rx="9" ry="4" transform="rotate(-16 122 590)"/><ellipse cx="146" cy="574" rx="9" ry="4" transform="rotate(-18 146 574)"/>
      <ellipse cx="172" cy="556" rx="8.6" ry="3.8" transform="rotate(-20 172 556)"/><ellipse cx="196" cy="538" rx="8.4" ry="3.6" transform="rotate(-18 196 538)"/>
      <ellipse cx="224" cy="526" rx="8" ry="3.4" transform="rotate(-14 224 526)"/><ellipse cx="248" cy="510" rx="7.8" ry="3.2" transform="rotate(-20 248 510)"/>
    </g>
    <g class="sh-shells">
      <g transform="translate(656 580) rotate(18)"><path d="M0 0 C 9 -12 24 -12 30 1 C 22 6 8 7 0 0Z" fill="#fff0d0" stroke="#caa97a" stroke-width="1.4"/><path d="M15 -9 L15 4 M8 -6 L11 3 M23 -6 L20 3" stroke="#d3b88c" stroke-width="1.2"/></g>
      <g transform="translate(500 560) rotate(-24)"><path d="M0 0 C 8 -10 20 -10 26 -1 C 20 6 7 6 0 0Z" fill="#ffe1c4" stroke="#c99f83" stroke-width="1.3"/></g>
      <g transform="translate(830 590) rotate(8)"><path d="M0 0 C 6 -8 16 -8 22 0 C 16 5 6 5 0 0Z" fill="#fff7de" stroke="#d3bc8e" stroke-width="1.2"/></g>
      <g transform="translate(370 592) rotate(-8)"><path d="M0 0 C 7 -10 19 -10 26 -1 C 18 5 7 5 0 0Z" fill="#d8f3e0" stroke="#93bcab" stroke-width="1.2"/><path d="M8 -3 L10 2 M14 -5 L15 2 M20 -3 L20 2" stroke="#a9c7b6" stroke-width="1"/></g>
      <g fill="#fff8e6" opacity=".75"><circle cx="608" cy="550" r="2.4"/><circle cx="444" cy="550" r="1.8"/><circle cx="892" cy="570" r="2.2"/><circle cx="294" cy="610" r="2"/></g>
    </g>
    <!-- 左：浮根圃的下滩石阶与灯 -->
    <g class="sh-stair" transform="translate(60 0)">
      <ellipse cx="68" cy="562" rx="116" ry="54" fill="#18494c" opacity=".3" filter="url(#sh-blur-s)"/>
      <path d="M0 270 C 50 256 98 280 124 330 C 142 368 146 424 126 478 C 108 526 66 570 0 620Z" fill="url(#sh-cliff)"/>
      <path d="M0 300 C 40 286 72 306 92 342 C 70 330 44 322 0 330Z" fill="#9fcdae" opacity=".45"/>
      <g stroke="#f8f3d7" stroke-width="1.7" opacity=".3" fill="none"><path d="M20 332 C 52 318 78 330 96 356 M12 372 C 40 358 64 364 86 384 M10 418 C 32 406 54 412 72 428"/></g>
      <g fill="#dce6cb" stroke="#92ac99" stroke-width="1.6">
        <path d="M10 300 L 56 288 L 84 308 L 38 322Z"/><path d="M26 328 L 78 314 L 104 334 L 54 350Z"/><path d="M40 358 L 96 342 L 120 362 L 66 380Z"/><path d="M54 390 L 110 372 L 132 392 L 80 410Z"/>
      </g>
      <g fill="#ffffff" opacity=".25"><path d="M10 300 L 56 288 L 54 293 L 12 306Z"/><path d="M26 328 L 78 314 L 76 319 L 28 334Z"/><path d="M40 358 L 96 342 L 94 348 L 42 364Z"/><path d="M54 390 L 110 372 L 108 378 L 56 396Z"/></g>
      <g stroke="#2f735d" stroke-width="2.5" fill="none" stroke-linecap="round"><path d="M84 302 C 96 284 110 274 126 266M96 318 C 112 306 122 294 130 280M64 382 C 58 400 62 414 74 426M76 406 C 84 426 98 438 112 444M30 442 C 46 458 54 480 48 506"/></g>
      <g fill="url(#sh-leaf)"><ellipse cx="106" cy="270" rx="8" ry="18" transform="rotate(22 106 270)"/><ellipse cx="126" cy="290" rx="6" ry="15" transform="rotate(40 126 290)"/><ellipse cx="70" cy="418" rx="6" ry="13" transform="rotate(-42 70 418)"/><ellipse cx="44" cy="486" rx="7" ry="16" transform="rotate(-24 44 486)"/></g>
      <g class="sh-lamp">
        <path d="M94 270 C 94 244 92 232 94 214" fill="none" stroke="#5e4a35" stroke-width="4" stroke-linecap="round"/>
        <path d="M94 214 C 104 220 118 224 130 224" fill="none" stroke="#5e4a35" stroke-width="3" stroke-linecap="round"/>
        <path d="M120 224 L 120 240" stroke="#5e4a35" stroke-width="2"/>
        <circle cx="120" cy="252" r="24" fill="#ffe5a0" opacity=".3" filter="url(#sh-blur-s)"/>
        <path d="M110 240 C 111 235 116 232 120 232 C 124 232 129 235 130 240 L 132 254 C 127 258 113 258 108 254Z" fill="#fff0b9" stroke="#b98b4e" stroke-width="1.5"/>
        <path d="M112 241 C 115 237 125 237 128 241" fill="none" stroke="#fffde5" stroke-width="1.5"/>
        <circle cx="120" cy="249" r="5" fill="#fffbe6"/>
        <path d="M108 254 L 132 254" stroke="#8f6c3e" stroke-width="1.5"/>
        <path d="M104 263 L 136 263" stroke="#b98b4e" stroke-width="1.2" opacity=".7"/>
      </g>
      <path d="M0 508 C 22 494 42 500 56 520 C 72 544 66 590 42 620 L0 620Z" fill="#345e5a" opacity=".85"/>
    </g>
    <!-- 中央：白扣的礁石 -->
    <g class="sh-rock-main">
      <ellipse cx="606" cy="402" rx="118" ry="27" fill="#0f4d52" opacity=".3" filter="url(#sh-blur-s)"/>
      <path d="M506 392 C 512 338 536 288 586 268 C 632 250 680 274 704 316 C 722 348 730 376 726 402 C 684 422 580 420 506 392Z" fill="url(#sh-rock)"/>
      <path d="M532 328 C 552 292 592 272 626 278 C 606 276 570 288 546 318Z" fill="#edf8e9" opacity=".5"/>
      <path d="M524 356 C 560 332 612 332 656 358 C 686 376 704 396 716 408 C 674 424 580 420 510 394Z" fill="#5d8a84" opacity=".55"/>
      <path d="M586 268 C 618 264 650 282 668 310 C 648 296 620 286 592 286Z" fill="#d4eedc" opacity=".5"/>
      <g stroke="#3c6a67" stroke-width="1.6" fill="none" opacity=".55"><path d="M552 358 C 580 342 612 342 642 356M574 388 C 606 378 648 382 680 396M610 300 C 630 292 652 298 668 312"/></g>
      <g class="sh-barnacles" fill="#f6efdc" stroke="#a7b3a1" stroke-width="1.3">
        <ellipse cx="578" cy="330" rx="9" ry="6"/><ellipse cx="596" cy="317" rx="6.4" ry="4.5"/><ellipse cx="612" cy="336" rx="7.6" ry="5.2"/><ellipse cx="562" cy="350" rx="6" ry="4.2"/><ellipse cx="602" cy="353" rx="5.2" ry="3.6"/><ellipse cx="634" cy="322" rx="5.5" ry="4"/><ellipse cx="590" cy="344" rx="4.4" ry="3.2"/>
      </g>
      <g fill="#3d6260"><ellipse cx="578" cy="328" rx="3.2" ry="1.7"/><ellipse cx="596" cy="315" rx="2.4" ry="1.3"/><ellipse cx="612" cy="334" rx="2.8" ry="1.5"/><ellipse cx="562" cy="348" rx="2.2" ry="1.2"/><ellipse cx="602" cy="351" rx="2" ry="1.1"/><ellipse cx="634" cy="320" rx="2" ry="1.1"/></g>
      <g stroke="#2e6860" stroke-width="2.6" stroke-linecap="round" fill="none"><path d="M524 398 C 536 386 540 374 538 360M698 408 C 712 394 718 380 714 364"/></g>
      <g fill="url(#sh-leaf)"><ellipse cx="526" cy="382" rx="6" ry="17" transform="rotate(-36 526 382)"/><ellipse cx="544" cy="394" rx="5" ry="13" transform="rotate(-18 544 394)"/><ellipse cx="708" cy="388" rx="6" ry="15" transform="rotate(34 708 388)"/></g>
    </g>
    <!-- 潮池 1：红碗 -->
    <g class="sh-pool-one">
      <ellipse cx="426" cy="468" rx="136" ry="58" fill="#1a7b86" opacity=".26" filter="url(#sh-blur-s)"/>
      <path d="M302 464 C 320 438 360 426 422 424 C 486 422 532 436 552 456 C 562 474 542 494 502 506 C 448 522 366 520 326 504 C 304 494 294 478 302 464Z" fill="#dbecd0" opacity=".6"/>
      <ellipse cx="426" cy="462" rx="124" ry="46" fill="url(#sh-pool)"/>
      <ellipse cx="426" cy="458" rx="106" ry="35" fill="url(#sh-pool-glow)"/>
      <g fill="#d9fff5" opacity=".5"><ellipse cx="386" cy="447" rx="35" ry="7"/><ellipse cx="468" cy="474" rx="44" ry="6"/></g>
      <g fill="none" stroke="#ffffff" stroke-linecap="round" opacity=".58"><ellipse cx="424" cy="460" rx="69" ry="20" stroke-width="1.6"/><ellipse cx="424" cy="460" rx="95" ry="30" stroke-width="1.1" opacity=".7"/><path d="M368 478 C 388 485 412 487 434 480M456 440 C 478 437 496 440 512 448" stroke-width="1.6"/></g>
      <g fill="#2f8d91" opacity=".45"><ellipse cx="468" cy="486" rx="7" ry="3"/><ellipse cx="367" cy="468" rx="5" ry="2.4"/><ellipse cx="493" cy="463" rx="4" ry="2"/><ellipse cx="402" cy="495" rx="5" ry="2.2"/></g>
      <g class="sh-pool-weed" fill="#5fb18c" opacity=".8"><path d="M338 482 C 342 462 352 450 368 442 C 360 458 356 472 358 488Z"/><path d="M344 486 C 354 470 366 464 380 462 C 370 472 362 482 360 492Z"/></g>
    </g>
    <!-- 潮池 2：小页 -->
    <g class="sh-pool-two">
      <ellipse cx="814" cy="458" rx="118" ry="48" fill="#0f6577" opacity=".25" filter="url(#sh-blur-s)"/>
      <path d="M696 452 C 720 430 764 420 814 420 C 868 420 912 432 930 450 C 942 466 918 486 878 498 C 832 510 750 510 714 494 C 692 484 686 466 696 452Z" fill="#d9e7cb" opacity=".55"/>
      <ellipse cx="814" cy="452" rx="108" ry="38" fill="url(#sh-pool)"/>
      <ellipse cx="810" cy="447" rx="82" ry="25" fill="url(#sh-pool-glow)"/>
      <g fill="none" stroke="#ffffff" stroke-linecap="round" opacity=".55"><ellipse cx="810" cy="450" rx="58" ry="17" stroke-width="1.5"/><ellipse cx="810" cy="450" rx="83" ry="26" stroke-width="1.1" opacity=".7"/><path d="M768 469 C 792 476 820 475 842 464M740 440 C 756 436 770 438 784 444" stroke-width="1.5"/></g>
      <g fill="#2f8d91" opacity=".4"><ellipse cx="866" cy="477" rx="6" ry="2.6"/><ellipse cx="766" cy="460" rx="4" ry="2"/><ellipse cx="840" cy="435" rx="4" ry="1.8"/></g>
      <g fill="#6dbb97" opacity=".8"><path d="M900 486 C 902 466 910 452 924 444 C 916 460 914 474 918 490Z"/><path d="M914 492 C 920 474 932 466 946 464 C 934 474 926 484 924 496Z"/></g>
    </g>
    <!-- 右侧：海草、芦苇与岸石 -->
    <g class="sh-right-bank">
      <ellipse cx="930" cy="548" rx="130" ry="72" fill="#0f4a4b" opacity=".24" filter="url(#sh-blur-m)"/>
      <path d="M858 620 C 878 548 922 506 1000 492 L1000 620Z" fill="#517b70"/>
      <path d="M880 620 C 902 566 944 534 1000 522 L1000 620Z" fill="#3e6861"/>
      <g stroke="url(#sh-reeds)" stroke-width="5" fill="none" stroke-linecap="round">
        <path d="M902 550 C 900 486 912 436 934 390"/><path d="M924 558 C 930 488 946 444 972 404"/><path d="M946 566 C 954 492 974 444 992 414"/><path d="M884 548 C 874 500 862 468 842 444"/><path d="M964 568 C 972 506 986 468 1000 446"/>
      </g>
      <g fill="#e1bd6f"><ellipse cx="936" cy="390" rx="5" ry="18" transform="rotate(8 936 390)"/><ellipse cx="974" cy="404" rx="4.4" ry="16" transform="rotate(16 974 404)"/><ellipse cx="842" cy="444" rx="4.4" ry="15" transform="rotate(-22 842 444)"/><ellipse cx="994" cy="414" rx="4.4" ry="15" transform="rotate(22 994 414)"/></g>
      <g fill="url(#sh-leaf)"><ellipse cx="914" cy="498" rx="9" ry="22" transform="rotate(-18 914 498)"/><ellipse cx="962" cy="518" rx="9" ry="24" transform="rotate(12 962 518)"/><ellipse cx="892" cy="524" rx="7" ry="16" transform="rotate(-34 892 524)"/></g>
      <g fill="#f6e8c1" opacity=".8"><circle cx="884" cy="596" r="2.2"/><circle cx="940" cy="586" r="1.8"/><circle cx="976" cy="602" r="2.4"/></g>
    </g>
    <!-- 左下：海玻璃所在的礁石 -->
    <g class="sh-left-rock">
      <path d="M0 486 C 34 468 86 474 122 500 C 158 526 178 564 170 620 L0 620Z" fill="#6f998a"/>
      <path d="M0 516 C 34 500 72 506 104 534 C 130 558 142 588 138 620 L0 620Z" fill="#517c74"/>
      <path d="M0 486 C 34 468 86 474 122 500 C 100 494 56 490 0 500Z" fill="#b2d2b9" opacity=".6"/>
      <g fill="none" stroke="#2e6b5d" stroke-width="3" stroke-linecap="round"><path d="M42 542 C 48 522 58 508 74 498M58 554 C 66 530 78 518 94 510M76 566 C 82 548 92 536 106 530"/></g>
      <g fill="url(#sh-leaf)"><ellipse cx="66" cy="508" rx="7" ry="16" transform="rotate(-26 66 508)"/><ellipse cx="92" cy="508" rx="6" ry="14" transform="rotate(-10 92 508)"/></g>
      <g fill="#fff" opacity=".5"><circle cx="118" cy="552" r="2"/><circle cx="34" cy="568" r="1.7"/><circle cx="84" cy="590" r="2.2"/></g>
    </g>
    <!-- 前景柔光 / 纸纹 -->
    <ellipse cx="520" cy="600" rx="280" ry="38" fill="#fff4c8" opacity=".16" filter="url(#sh-blur-l)"/>
    <g class="sh-motes" fill="#fffbe0" opacity=".8">
      <circle cx="190" cy="240" r="2"/><circle cx="250" cy="300" r="1.4"/><circle cx="346" cy="258" r="1.7"/><circle cx="470" cy="220" r="1.3"/><circle cx="566" cy="256" r="2"/><circle cx="720" cy="222" r="1.4"/><circle cx="860" cy="260" r="1.8"/><circle cx="860" cy="360" r="1.3"/><circle cx="378" cy="360" r="1.5"/><circle cx="684" cy="430" r="1.2"/><circle cx="152" cy="398" r="1.6"/><circle cx="818" cy="578" r="1.6"/>
    </g>
    <rect width="1000" height="620" fill="#fff4d0" opacity=".07" filter="url(#sh-paper)"/>
  </svg>`;
}
