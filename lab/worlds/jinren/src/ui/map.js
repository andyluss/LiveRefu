// 长明庄舆图 —— 图志第三章「长明庄」里的手绘风 SVG 地图（全部内联，无图片）
// 方位：上为北。五块田居中，长明灶在西，金桥墟在东，雾岭与守望台在北。

export function renderFarmMap() {
  return `
<svg class="jin-map" viewBox="0 0 800 510" role="img" aria-label="长明庄舆图：雾岭在北，云渠从岭脚流向西南，五块田居中，长明灶在西，金桥墟在东。">
  <defs>
    <filter id="map-paper" x="-10%" y="-10%" width="120%" height="120%">
      <feTurbulence type="fractalNoise" baseFrequency=".7" numOctaves="2" seed="8" result="n"/>
      <feColorMatrix in="n" type="saturate" values="0" result="g"/>
      <feComponentTransfer in="g" result="a"><feFuncA type="table" tableValues="0 .05"/></feComponentTransfer>
      <feBlend in="SourceGraphic" in2="a" mode="multiply"/>
    </filter>
    <pattern id="map-dots" width="10" height="10" patternUnits="userSpaceOnUse">
      <circle cx="2" cy="2" r=".7" fill="#6b5330" opacity=".16"/>
      <circle cx="7" cy="6" r=".5" fill="#6b5330" opacity=".1"/>
    </pattern>
    <linearGradient id="map-field-gold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ecd28a"/><stop offset="1" stop-color="#d7ae58"/>
    </linearGradient>
    <linearGradient id="map-water" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#6aa2a1"/><stop offset="1" stop-color="#397b7d"/>
    </linearGradient>
  </defs>

  <rect x="8" y="8" width="784" height="494" rx="16" fill="#f2e8d0" stroke="#b79d6d" stroke-width="1.2"/>
  <rect x="19" y="19" width="762" height="472" rx="11" fill="url(#map-dots)" stroke="#c6af82" stroke-width=".8"/>
  <rect x="19" y="19" width="762" height="472" rx="11" fill="none" stroke="#c6af82" stroke-width=".8" stroke-dasharray="1 6" stroke-linecap="round"/>

  <!-- 远山与雾岭 -->
  <g opacity=".92">
    <path d="M0 0h800v150c-90-12-140-58-224-64-70-5-114 29-196 17C286 91 228 44 140 56 82 64 38 96 0 110Z" fill="#d8c7a1"/>
    <path d="M245 40c58-30 94-28 140-4 36 18 78 11 110-8 58-34 118-26 174 4 34 18 76 28 131 24v94c-99 8-146-28-218-36-80-8-118 32-206 18-56-9-84-38-140-34-42 3-69 24-106 22-47-3-92-24-130-28V88c68 0 152-23 245-48Z" fill="#c4b28c"/>
    <path d="M425 35c45-12 73 2 101 14 36 15 72 12 104 2 42-13 82-9 122 10 31 15 65 21 99 19v62c-75 4-131-26-194-30-76-5-129 23-196 8-46-11-77-27-112-21-62 10-107 40-163 38-52-1-101-18-139-29V74c77-4 131-34 199-32 47 1 83 11 119 9 45-3 84-9 160-16Z" fill="#b5a17a" opacity=".8"/>
    <path d="M492 84c22-32 40-43 66-42 27 1 53 17 73 48 16 25 38 34 66 39l-137 28c-39-20-55-43-68-73Z" fill="#a89168"/>
    <path d="M562 63c12-13 26-18 43-12 12 5 22 13 33 26l-35 18c-17-9-29-18-41-32Z" fill="#e3d5b5" opacity=".5"/>
  </g>
  <g fill="none" stroke="#8e7c5f" stroke-width="1" opacity=".5">
    <path d="M568 72c14 12 30 18 52 20M584 88c11 10 28 16 48 18M515 94c18 8 38 10 56 8"/>
    <path d="M188 88c18-13 40-19 62-14M204 100c17-11 34-14 52-11"/>
  </g>

  <!-- 雾岭旧界 -->
  <path d="M436 127c85 27 139 67 200 94 56 24 98 38 136 48" fill="none" stroke="#9a5d3f" stroke-width="2.4" stroke-dasharray="8 8" stroke-linecap="round" opacity=".7"/>
  <g transform="translate(654 212) rotate(13)">
    <rect x="-64" y="-13" width="128" height="24" rx="12" fill="#f2e8d0" stroke="#b08a5c" stroke-width=".8"/>
    <text x="0" y="4" text-anchor="middle" font-size="12.5" fill="#855536" letter-spacing="1.5">雾岭霜约旧界</text>
  </g>

  <!-- 雾岭守望台 -->
  <g transform="translate(644 92)">
    <path d="M-30 40 0 2l28 38Z" fill="#9f8966"/>
    <path d="M-33 42h68l-8 10h-52Z" fill="#7d6a4c"/>
    <path d="M-10 2h20v19h-20z" fill="#c5a06a" stroke="#6e5738" stroke-width="1.3"/>
    <path d="M-13 0h26l-8-13h-10Z" fill="#8d573a"/>
    <path d="M11 5h20M31 5v8" stroke="#5e4a31" stroke-width="1.5"/>
    <path d="M30 13c5 0 9 4 9 8s-6 7-13 6c4-2 5-6 4-14Z" fill="#c05a37"/>
    <circle cx="0" cy="24" r="5.5" fill="#e8b65a" stroke="#a4662c" stroke-width="1.2"/>
    <path d="M0 19c-2-5 1-8 4-9" fill="none" stroke="#d4d0c5" stroke-width="1.6" stroke-linecap="round" opacity=".7"/>
    <text x="0" y="68" text-anchor="middle" class="map-label map-label--strong">雾岭守望台</text>
    <text x="0" y="84" text-anchor="middle" class="map-label map-label--small">北麓牧盟 · 旧界碑</text>
  </g>

  <!-- 云渠：从雾岭脚下一路蜿蜒到田里 -->
  <g>
    <path d="M574 160c-38 10-56 30-89 39-43 13-70 27-93 48-26 24-49 41-89 42-44 1-68 26-79 55-13 35-27 54-55 67-26 13-49 38-62 70"
      fill="none" stroke="#826f4f" stroke-width="17" stroke-linecap="round" opacity=".22"/>
    <path d="M574 160c-38 10-56 30-89 39-43 13-70 27-93 48-26 24-49 41-89 42-44 1-68 26-79 55-13 35-27 54-55 67-26 13-49 38-62 70"
      fill="none" stroke="url(#map-water)" stroke-width="10" stroke-linecap="round"/>
    <path d="M574 160c-38 10-56 30-89 39-43 13-70 27-93 48-26 24-49 41-89 42-44 1-68 26-79 55-13 35-27 54-55 67-26 13-49 38-62 70"
      fill="none" stroke="#d6ece5" stroke-width="2.2" stroke-linecap="round" stroke-dasharray="3 13" opacity=".8"/>
    <!-- 分水支渠 -->
    <path d="M318 288c26 5 42 17 63 26 31 14 68 12 105 16 47 6 68 25 84 47" fill="none" stroke="#7c9f9c" stroke-width="4" stroke-linecap="round" opacity=".75"/>
    <path d="M250 364c20 11 22 31 46 39 28 9 54-2 85 5" fill="none" stroke="#7c9f9c" stroke-width="3.4" stroke-linecap="round" opacity=".65"/>
    <!-- 水闸、水车 -->
    <g transform="translate(394 201) rotate(24)">
      <rect x="-9" y="-14" width="18" height="28" rx="3" fill="#8e5b37" stroke="#5d3b24" stroke-width="1.2"/>
      <path d="M-16-9h32M-16 9h32M0-14v28" stroke="#d8b478" stroke-width="2"/>
    </g>
    <text x="461" y="183" class="map-label map-label--water" transform="rotate(-19 461 183)">云渠 · 春水闸</text>
    <g transform="translate(238 318)">
      <circle cx="0" cy="0" r="15" fill="#c7a56b" stroke="#7b5a36" stroke-width="1.6"/>
      <path d="M0-15v30M-15 0h30M-10-10l20 20M10-10l-20 20" stroke="#7b5a36" stroke-width="1.5"/>
      <circle cx="0" cy="0" r="3" fill="#7b5a36"/>
      <path d="M16 4c15 1 22 10 26 22" fill="none" stroke="#e1c184" stroke-width="5" stroke-linecap="round" opacity=".6"/>
    </g>
  </g>

  <!-- 路：长明灶 — 田 — 金桥墟；上岭的小路 -->
  <g fill="none" stroke="#967a52" stroke-width="2.2" stroke-linecap="round" stroke-dasharray="2 8" opacity=".8">
    <path d="M168 264c46 8 68 28 110 39M485 313c35-1 65-3 90 0M527 195c44-29 73-52 103-78"/>
    <path d="M525 300c46 16 69 25 91 31"/>
  </g>

  <!-- 五块田 -->
  <g stroke="#8d6d3c" stroke-width="1.6" stroke-linejoin="round">
    <g>
      <path d="M300 264c31-11 69-14 98-5 11 20 17 39 22 62-33 10-67 19-101 20-15-24-21-50-19-77Z" fill="url(#map-field-gold)"/>
      <g stroke="#b48b44" stroke-width="1" opacity=".65" fill="none">
        <path d="M320 275c22 2 44 0 66-6M315 286c27 3 55 0 82-8M312 298c30 4 61 0 91-9M311 311c31 5 63 0 95-10M312 324c28 4 56 1 84-7"/>
      </g>
      <text x="352" y="300" text-anchor="middle" class="map-label map-label--field">上堰田</text>
      <text x="352" y="318" text-anchor="middle" class="map-label map-label--small">4.2 亩 · 水头田</text>
    </g>
    <g>
      <path d="M405 276c33-11 67-15 99-13 13 19 24 43 27 73-32 12-69 17-106 18-13-23-19-49-20-78Z" fill="#dcc58e"/>
      <g stroke="#ab8c4e" stroke-width="1" opacity=".6" fill="none">
        <path d="M421 286c25 1 49-2 71-8M419 298c31 2 61-2 93-10M419 312c32 3 65-2 97-10M423 326c30 2 61-2 91-9"/>
      </g>
      <text x="468" y="309" text-anchor="middle" class="map-label map-label--field">河湾田</text>
      <text x="468" y="327" text-anchor="middle" class="map-label map-label--small">4.0 亩 · 老淤土</text>
    </g>
    <g>
      <path d="M300 344c34-11 73-8 111 1 13 25 17 48 13 75-37 10-80 13-115 2-9-24-12-52-9-78Z" fill="#d3b16b"/>
      <g stroke="#9d7b41" stroke-width="1" opacity=".55" fill="none">
        <path d="M316 356c28 2 58 4 83 8M315 371c28 3 58 4 86 8M320 387c25 4 52 5 79 5M324 402c21 4 44 4 66 2"/>
      </g>
      <text x="358" y="386" text-anchor="middle" class="map-label map-label--field">南坡田</text>
      <text x="358" y="404" text-anchor="middle" class="map-label map-label--small">3.6 亩 · 坡上风</text>
    </g>
    <g>
      <path d="M239 321c24-9 50-9 75-4 9 20 11 43 7 66-24 9-52 9-78 4-7-21-8-43-4-66Z" fill="#e3cb8e"/>
      <g stroke="#ad8d4e" stroke-width="1" opacity=".55" fill="none">
        <path d="M250 336c15 1 31 1 47-2M249 350c17 2 34 1 52-2M252 364c16 2 31 1 45-2"/>
      </g>
      <text x="278" y="359" text-anchor="middle" class="map-label map-label--field">祖屋田</text>
      <text x="278" y="376" text-anchor="middle" class="map-label map-label--small">3.3 亩 · 祖田</text>
    </g>
    <g>
      <path d="M481 376c30-9 54-10 79-5 11 20 13 42 11 65-24 10-57 13-86 7-10-21-11-44-4-67Z" fill="#d5ad72"/>
      <g stroke="#a77e4d" stroke-width="1" opacity=".55" fill="none">
        <path d="M492 389c18-1 35 0 51 4M493 403c18-1 37 1 55 4M493 417c18-1 37 1 54 3"/>
      </g>
      <text x="521" y="406" text-anchor="middle" class="map-label map-label--field">新垦田</text>
      <text x="521" y="423" text-anchor="middle" class="map-label map-label--small">2.6 亩 · 红土</text>
    </g>
  </g>

  <!-- 长明灶 -->
  <g transform="translate(142 244)">
    <path d="M-15 8 0-3l16 11v23h-31z" fill="#f8f0dd" stroke="#614a30" stroke-width="1.6"/>
    <path d="M-19 9 0-5l19 14" fill="none" stroke="#a8492d" stroke-width="4.5" stroke-linejoin="round"/>
    <rect x="-4" y="15" width="9" height="16" fill="#92522f"/>
    <rect x="9" y="12" width="7" height="7" fill="#e8b75a" stroke="#8c6d43" stroke-width="1"/>
    <path d="M7-1c0-7 3-11 6-14 1 5 4 7 5 11 2 5-1 8-5 8-4 0-6-2-6-5Z" fill="#d6c5a0" opacity=".75"/>
    <rect x="-62" y="40" width="124" height="27" rx="13" fill="#f4ead4" stroke="#b4935e" stroke-width=".9"/>
    <text x="0" y="58" text-anchor="middle" class="map-label map-label--strong">长明灶 · 家</text>
    <text x="-80" y="12" text-anchor="middle" class="map-label map-label--small">← 西 · 八里到墟</text>
  </g>

  <!-- 留种祠 -->
  <g transform="translate(124 398)">
    <path d="M-24 3 0-9l24 12v23h-48z" fill="#efe3c9" stroke="#6e5739" stroke-width="1.4"/>
    <path d="M-28 4 0-12l28 16" fill="none" stroke="#7b8c66" stroke-width="4" stroke-linejoin="round"/>
    <path d="M-9 26V13h7v13M4 26V13h7v13" fill="#8a7049"/>
    <path d="M-19 12h11M10 12h11" stroke="#8a7049" stroke-width="1.2"/>
    <text x="0" y="47" text-anchor="middle" class="map-label map-label--strong">留种祠</text>
    <text x="0" y="62" text-anchor="middle" class="map-label map-label--small">百穗种 · 续灯院</text>
  </g>

  <!-- 金桥墟 -->
  <g transform="translate(635 330)">
    <rect x="-37" y="1" width="74" height="30" rx="5" fill="#f0dfbd" stroke="#85623e" stroke-width="1.5"/>
    <path d="M-48 3c7-15 21-20 37-20 13 0 24 3 34 10l13 11Z" fill="#bd6a42"/>
    <path d="M-38 16h76M-31 16v15M-13 16v15M8 16v15M28 16v15" stroke="#85623e" stroke-width="1.4"/>
    <path d="M-9-9v-11M9-9v-11" stroke="#6c5134" stroke-width="1.8"/>
    <path d="M-9-17h18l-8 7h-10Z" fill="#d9aa4f"/>
    <text x="0" y="49" text-anchor="middle" class="map-label map-label--strong">金桥墟</text>
    <text x="0" y="64" text-anchor="middle" class="map-label map-label--small">金穗粜行 · 大秤台</text>
  </g>

  <!-- 桥 -->
  <g transform="translate(552 304) rotate(12)">
    <path d="M-24 5c8-16 40-16 48 0" fill="none" stroke="#9b7647" stroke-width="5" stroke-linecap="round"/>
    <path d="M-25 6h50" stroke="#7c5d3b" stroke-width="2"/>
  </g>

  <!-- 指北针、图例 -->
  <g transform="translate(729 74)">
    <circle r="25" fill="#f5ecd8" stroke="#b29a6b" stroke-width="1"/>
    <path d="M0-17 6 5 0 0-6 5Z" fill="#9a4c30"/>
    <path d="M0 0 6 5 0 17-6 5Z" fill="#b8a27a"/>
    <text x="0" y="-30" text-anchor="middle" class="map-label map-label--small">北</text>
  </g>
  <g transform="translate(45 451)">
    <path d="M0 0h34" stroke="#3c797c" stroke-width="7" stroke-linecap="round"/>
    <text x="43" y="4" class="map-label map-label--small">云渠</text>
    <path d="M92 0h34" stroke="#d6b36a" stroke-width="7" stroke-linecap="round"/>
    <text x="135" y="4" class="map-label map-label--small">田亩</text>
    <path d="M184 0h34" stroke="#967a52" stroke-width="2.5" stroke-dasharray="2 7" stroke-linecap="round"/>
    <text x="227" y="4" class="map-label map-label--small">田埂小路</text>
  </g>
  <g transform="translate(732 464)" opacity=".72">
    <path d="M0 0c-6-24 2-43 17-50M10 2c2-18 12-28 29-30M-6 5c-15-6-26-17-28-31" fill="none" stroke="#a17b3d" stroke-width="1.6" stroke-linecap="round"/>
    <path d="M17-50c7 2 11 8 11 16M39-28c2 9-2 15-8 18M-34-26c9 4 15 11 15 22" fill="none" stroke="#a17b3d" stroke-width="1.3" stroke-linecap="round"/>
  </g>
</svg>`;
}
