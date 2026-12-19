// 赤蕤 · 野潮 —— 线性图标（全部内联 SVG，无外部素材）
const P = {
  leaf: '<path d="M20 4C11 4 5 8 5 15c0 2 1 4 3 5 1-7 5-11 10-13-4 3-7 6-8 12 8 1 12-4 12-11 0-2-1-3-2-4Z"/><path d="M4 21c2-6 5-9 10-12"/>',
  wave: '<path d="M2 9c3-3 5-3 8 0s5 3 8 0 4-2 4-2"/><path d="M2 14c3-3 5-3 8 0s5 3 8 0 4-2 4-2"/><path d="M2 19c3-3 5-3 8 0s5 3 8 0 4-2 4-2"/>',
  drop: '<path d="M12 3c3 4 6 7 6 11a6 6 0 0 1-12 0c0-4 3-7 6-11Z"/><path d="M9 14c0 2 1 3 3 4"/>',
  grain: '<path d="M12 21V8"/><path d="M12 11c-3 0-5-2-5-5 3 0 5 2 5 5Zm0 0c3 0 5-2 5-5-3 0-5 2-5 5Z"/><path d="M12 16c-3 0-5-2-5-5 3 0 5 2 5 5Zm0 0c3 0 5-2 5-5-3 0-5 2-5 5Z"/>',
  scales: '<path d="M12 3v18M5 21h14M4 7l8-2 8 2"/><path d="M4 7l-2 6a4 4 0 0 0 8 0L8 7M16 7l-2 6a4 4 0 0 0 8 0l-2-6"/>',
  blade: '<path d="M19 3c-6 2-11 6-14 13l3 1 1 3c7-3 11-8 13-14l-3-3Z"/><path d="M5 20l5-5"/>',
  feather: '<path d="M20 4c-7 0-13 4-14 11 0 2 1 4 3 5 1-6 4-10 9-13-4 4-6 7-7 13 7-1 11-6 11-12 0-2-1-3-2-4Z"/><path d="M4 21c1-4 4-7 8-10"/>',
  root: '<path d="M12 3v9"/><path d="M12 12c-4 0-7 3-8 7m8-7c4 0 7 3 8 7m-8-7c-2 3-2 5 0 9 2-4 2-6 0-9Z"/><path d="M8 7c2 1 3 2 4 4 1-2 2-3 4-4"/>',
  fist: '<path d="M6 11V8a1.5 1.5 0 0 1 3 0v2m0-3a1.5 1.5 0 0 1 3 0v3m0-2a1.5 1.5 0 0 1 3 0v2m0-1a1.5 1.5 0 0 1 3 0v6c0 4-3 6-7 6-3 0-5-2-7-4l-2-3c-.7-1 .6-2.2 1.8-1.4L6 15V8"/>',
  ear: '<path d="M6 8 4 3l6 3c1-.5 3-.5 4 0l6-3-2 5c1 4 0 8-3 11-2 2-5 2-7 0-2-2-3-6-2-11Z"/><path d="M9 9c2-1 4-1 6 0M9 13c2 1 4 1 6 0"/>',
  claw: '<path d="M4 4c3 2 5 5 6 9M9 3c3 3 4 6 5 10M15 3c2 3 3 6 3 10M3 14c2 3 5 5 9 6 5-1 8-4 9-8"/>',
  book: '<path d="M4 5c3-1 5-1 8 1 3-2 5-2 8-1v14c-3-1-5-1-8 1-3-2-5-2-8-1V5Z"/><path d="M12 6v14M7 9h2M15 9h2M7 12h2M15 12h2"/>',
  wind: '<path d="M3 8h10a3 3 0 1 0-3-3"/><path d="M3 12h15a3 3 0 1 1-3 3"/><path d="M3 16h7a2.5 2.5 0 1 1-2.5 2.5"/>',
  arrowRight: '<path d="M4 12h15M13 6l6 6-6 6"/>',
  arrowLeft: '<path d="M20 12H5M11 6l-6 6 6 6"/>',
  soundOn: '<path d="M4 9h4l5-4v14l-5-4H4V9Z"/><path d="M16 8c2 2 2 6 0 8M19 5c4 4 4 10 0 14"/>',
  soundOff: '<path d="M4 9h4l5-4v14l-5-4H4V9Z"/><path d="m16 9 5 6m0-6-5 6"/>',
  close: '<path d="m5 5 14 14M19 5 5 19"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  play: '<path d="M7 4l12 8-12 8V4Z"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  star: '<path d="m12 3 2.7 5.7 6.3.8-4.6 4.3 1.2 6.1L12 17l-5.6 2.9 1.2-6.1L3 9.5l6.3-.8L12 3Z"/>',
  spark: '<path d="M12 2c0 5-2 8-9 10 7 2 9 5 9 10 0-5 2-8 9-10-7-2-9-5-9-10Z"/>',
  compass: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5 5-2Z"/>',
  scroll: '<path d="M6 4h11a1.5 1.5 0 0 1 0 3h-1v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z"/><path d="M8 9h5M8 12h5M8 15h3"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  map: '<path d="m3 6 6-2 6 2 6-2v14l-6 2-6-2-6 2V6Z"/><path d="M9 4v14M15 6v14"/>',
  paw: '<circle cx="7" cy="8" r="1.5"/><circle cx="12" cy="5.5" r="1.5"/><circle cx="17" cy="8" r="1.5"/><path d="M8 16c0-3 2-5 4-5s4 2 4 5c0 2-2 3-4 3s-4-1-4-3Z"/><circle cx="18" cy="13" r="1.3"/>',
  letter: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  eye: '<path d="M2 12c3-5 6-7 10-7s7 2 10 7c-3 5-6 7-10 7s-7-2-10-7Z"/><circle cx="12" cy="12" r="3"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8v.1"/>',
  restart: '<path d="M4 4v6h6"/><path d="M5 15a8 8 0 1 0 1-8"/>',
  home: '<path d="m3 11 9-8 9 8"/><path d="M5 10v10h14V10M9 20v-6h6v6"/>',
  mouse: '<rect x="6" y="3" width="12" height="18" rx="6"/><path d="M12 7v4"/>',
  jump: '<path d="M5 18h14"/><path d="M12 15V4M7 9l5-5 5 5"/>',
  sprint: '<path d="M5 6h9M3 11h11M6 16h9M17 8l4 3-4 3"/>',
  grapple: '<circle cx="17" cy="6" r="3"/><path d="M15 8c-4 2-7 5-9 11"/><path d="m6 19-2-1 1-3"/>',
  playCircle: '<circle cx="12" cy="12" r="9"/><path d="m10 8 5 4-5 4V8Z"/>',
  flag: '<path d="M5 21V4M5 5c5-3 8 3 14 0v9c-6 3-9-3-14 0"/>',
  sunrise: '<path d="M4 18h16M7 14a5 5 0 0 1 10 0M12 4v3M5 8l2 2M19 8l-2 2M2 14h2M20 14h2"/>',
  keyboard: '<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.1M10 10h.1M14 10h.1M18 10h.1M7 14h10"/>',
  share: '<circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="m8 11 8-5M8 13l8 5"/>',
};

export function icon(name, size = 18, cls = '') {
  const p = P[name] || P.spark;
  return `<svg class="ico ${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
}

export const FACTIONS_ICON = { root: 'root', mud: 'fist', nest: 'ear', claw: 'claw', archive: 'book', post: 'feather' };
export const METRIC_ICON = { canopy: 'leaf', tide: 'wave', water: 'drop', food: 'grain', equity: 'scales', war: 'blade', fame: 'feather' };
