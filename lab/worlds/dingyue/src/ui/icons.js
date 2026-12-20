// 全套内联 SVG 图标：原子星芒、物料、设备与界面符号。
// 统一 24×24 视框、圆头描边；不依赖任何外部图片。

const ICONS = {
  atom: `<circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none"/><ellipse cx="12" cy="12" rx="9.1" ry="3.8" transform="rotate(28 12 12)"/><ellipse cx="12" cy="12" rx="9.1" ry="3.8" transform="rotate(88 12 12)"/><ellipse cx="12" cy="12" rx="9.1" ry="3.8" transform="rotate(148 12 12)"/>`,
  book: `<path d="M4 5.5c2.8-.9 5.2-.7 8 .9 2.8-1.6 5.2-1.8 8-.9v13c-2.8-.9-5.2-.7-8 .9-2.8-1.6-5.2-1.8-8-.9v-13Z"/><path d="M12 6.4v13M7 9.2h2.2M14.8 9.2H17M7 12.4h2.2M14.8 12.4H17"/>`,
  help: `<circle cx="12" cy="12" r="9"/><path d="M9.4 9.2a2.8 2.8 0 1 1 4.5 2.3c-1 .7-1.9 1.2-1.9 2.6"/><circle cx="12" cy="17.4" r=".8" fill="currentColor" stroke="none"/>`,
  soundOn: `<path d="M4 9.5h3.2L12 6v12l-4.8-3.5H4v-5Z"/><path d="M15.2 9a4.5 4.5 0 0 1 0 6M17.8 6.2a8 8 0 0 1 0 11.6"/>`,
  soundOff: `<path d="M4 9.5h3.2L12 6v12l-4.8-3.5H4v-5Z"/><path d="m16 9.5 5 5M21 9.5l-5 5"/>`,
  pause: `<path d="M8.2 5.5v13M15.8 5.5v13"/>`,
  play: `<path d="M8 5.4 18.5 12 8 18.6V5.4Z" fill="currentColor" stroke="none"/>`,
  arrow: `<path d="M4 12h15M13 6l6 6-6 6"/>`,
  arrowLeft: `<path d="M20 12H5M11 6l-6 6 6 6"/>`,
  close: `<path d="m6 6 12 12M18 6 6 18"/>`,
  check: `<path d="m4.5 12.5 5 5 10-11"/>`,
  lock: `<rect x="5.5" y="10.5" width="13" height="10" rx="2"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5M12 14.5v2.5"/>`,
  chevron: `<path d="m8 5 7 7-7 7"/>`,
  plus: `<path d="M12 5v14M5 12h14"/>`,
  minus: `<path d="M5 12h14"/>`,
  camLeft: `<path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4.5V10h5.5"/>`,
  camRight: `<path d="M20 12a8 8 0 1 1-2.4-5.7"/><path d="M20 4.5V10h-5.5"/>`,
  camReset: `<path d="M3.5 8.5V4h4.5M20.5 8.5V4H16M3.5 15.5V20h4.5M20.5 15.5V20H16"/><circle cx="12" cy="12" r="3.1"/>`,
  target: `<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>`,
  warn: `<path d="M12 3.8 21 19H3L12 3.8Z"/><path d="M12 9.5v4.6"/><circle cx="12" cy="16.5" r=".8" fill="currentColor" stroke="none"/>`,
  coin: `<circle cx="12" cy="12" r="8.5"/><path d="M12 7v10M9 9.2h6M9 12h6M9 14.8h6"/>`,
  clock: `<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5.4l3.5 2.2M12 3v1.5M21 12h-1.5M12 21v-1.5M3 12h1.5"/>`,
  bolt: `<path d="M13.4 2.5 5 13.4h6L9.7 21.5 19 10.3h-6.1l.5-7.8Z"/>`,
  stamp: `<path d="M8 4.5h8l-1 6h2.7a2 2 0 0 1 2 2v3H4.3v-3a2 2 0 0 1 2-2H9l-1-6Z"/><path d="M4 18.2h16"/>`,
  shift: `<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M8 3v4M16 3v4M3.5 10h17M8 14h3M14 14h2"/>`,
  sound: `<path d="M4 9.5h3.2L12 6v12l-4.8-3.5H4v-5Z"/><path d="M15.2 9a4.5 4.5 0 0 1 0 6"/>`,
  flame: `<path d="M12 3c.8 3.8 5 5.2 5 10a5 5 0 0 1-10 0c0-2 1-3.4 2.2-4.4.3 2 1 2.6 1.8 3.2C10.7 8.5 10.8 5.5 12 3Z"/>`,
  snow: `<path d="M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9M9 4.2l3 3 3-3M9 19.8l3-3 3 3"/>`,
  eye: `<path d="M2.8 12s3.4-5.8 9.2-5.8S21.2 12 21.2 12 17.8 17.8 12 17.8 2.8 12 2.8 12Z"/><circle cx="12" cy="12" r="2.6"/>`,
  ledger: `<path d="M5 4h13a2 2 0 0 1 2 2v14H7a2 2 0 0 1-2-2V4Z"/><path d="M5 17.5h15M9 8h7M9 11.5h7M9 15h4"/>`,
  trash: `<path d="M4 7h16M9 7V4.5h6V7M7 7l1 13h8l1-13M10 10.5v6M14 10.5v6"/>`,
  route: `<circle cx="5" cy="18" r="2"/><circle cx="19" cy="6" r="2"/><path d="M7 18h5a4 4 0 0 0 4-4V9a4 4 0 0 1 4-4" stroke-dasharray="2 2"/>`,
};

// 物料图标：与 ITEMS[id].color 一起使用；仍有独立形状，不靠颜色也分得清。
const ITEM_ICONS = {
  ice: `<path d="M12 2.7 17.4 8 12 21.2 6.6 8 12 2.7Z"/><path d="M6.6 8h10.8M12 2.7v18.5M8.8 12.7 12 21.2l3.2-8.5"/><path d="M19 4.5v3M17.5 6h3"/>`,
  sand: `<path d="M4.5 18.5h15l-2.3 2.8H6.8l-2.3-2.8Z"/><path d="m8.4 9.6 3.6-6 3.6 6-3.6 4.8-3.6-4.8Z"/><circle cx="5.6" cy="14.2" r="1.2"/><circle cx="18.4" cy="14.2" r="1.2"/><circle cx="18" cy="9.5" r=".8"/>`,
  he3: `<path d="M9 8.2h6v10a2.2 2.2 0 0 1-2.2 2.2h-1.6A2.2 2.2 0 0 1 9 18.2v-10Z"/><path d="M8.9 8.2V5.8A2.3 2.3 0 0 1 11.2 3h1.6a2.3 2.3 0 0 1 2.3 2.8v2.4"/><circle cx="12" cy="13.8" r="1.7"/><circle cx="18.5" cy="5.2" r="1"/><circle cx="21" cy="8.2" r=".7"/><circle cx="3.3" cy="7.3" r=".7"/>`,
  deut: `<path d="M12 2.8c3.6 4.7 6.2 7.8 6.2 11.2a6.2 6.2 0 0 1-12.4 0C5.8 10.6 8.4 7.5 12 2.8Z"/><path d="M9.2 13.8a2.9 2.9 0 0 0 2.8 3.4"/><circle cx="14.6" cy="15.2" r="1"/>`,
  steel: `<path d="M4 14.7 7.3 7.4h9.4L20 14.7 17.2 19H6.8L4 14.7Z"/><path d="m7.3 7.4 2.5 5h4.4l2.5-5M9.8 12.4V19M14.2 12.4V19M4.8 16.2h14.4"/>`,
  shell: `<path d="M5.2 15.3a6.8 6.8 0 0 1 13.6 0"/><path d="M4 15.2h16v3.2H4zM12 8.5v6.8M9.3 10.4h5.4"/><path d="M6.8 20.2h10.4"/>`,
  coil: `<ellipse cx="12" cy="12" rx="8.4" ry="4.4"/><ellipse cx="12" cy="12" rx="5.2" ry="2.6"/><path d="M12 7.6v8.8M4.6 10.6c1 1.7 3.8 2.8 7.4 2.8s6.4-1.1 7.4-2.8"/>`,
  coolant: `<rect x="7.2" y="5.2" width="9.6" height="15.2" rx="2.5"/><path d="M9.3 5.2V2.8h5.4v2.4M12 8.8v8M8.8 10.8l6.4 4M15.2 10.8l-6.4 4"/><path d="M4.5 12.8h1.8M17.7 12.8h1.8"/>`,
  core: `<circle cx="12" cy="12" r="2.5" fill="currentColor" stroke="none"/><ellipse cx="12" cy="12" rx="9" ry="3.6" transform="rotate(25 12 12)"/><ellipse cx="12" cy="12" rx="9" ry="3.6" transform="rotate(85 12 12)"/><ellipse cx="12" cy="12" rx="9" ry="3.6" transform="rotate(145 12 12)"/><path d="M19.5 3v3M18 4.5h3"/>`,
};

// 设备图标（24×24 线稿，尽量一眼辨形）。
const MACHINE_ICONS = {
  icewell: `<path d="M4.5 19.5h15M6 19.5v-5.2a6 6 0 0 1 12 0v5.2"/><path d="M12 4v4.4M9.5 6.2 12 3l2.5 3.2M9 14.8h6M12 11.8v5"/>`,
  sandwell: `<path d="M4.5 5h15l-4.2 7.2H8.7L4.5 5Z"/><circle cx="12" cy="16.3" r="3.4"/><path d="M12 12.9v6.8M8.9 16.3h6.2M6.2 20.3l-1.6 1M17.8 20.3l1.6 1"/>`,
  gaswell: `<path d="M8 21V9.5h8V21M6 21h12M12 9.5V5.8"/><circle cx="12" cy="4.3" r="2.3"/><path d="M4.8 13.2c1.8-.9 3.4-.9 4.4 0M14.8 15.2c1.5-.7 2.8-.7 4 0M5.2 18.3c1.5-.7 2.8-.7 4 0M15.2 18.6c1.6-.8 3-.8 4.2 0"/>`,
  cracker: `<path d="M8.5 21V4.8h7V21M6 21h12M10.4 7.2h3.2v8.2h-3.2z"/><circle cx="11.4" cy="17.3" r=".8"/><circle cx="12.6" cy="10" r=".8"/><path d="M15.5 9.3h2.2M15.5 16h2.2M4.3 9.2v3.4"/>`,
  arc: `<path d="M3.8 20.2h16.4M5.6 20.2v-5.6a6.4 6.4 0 0 1 12.8 0v5.6"/><path d="M12 6.2 8.8 12h3.5l-1.1 4.4 4.8-6.2h-3.5l.5-4Z"/><path d="M18.6 4.2v2.6M17.3 5.5h2.6"/>`,
  press: `<path d="M5 20.5V8h2.8v12.5M16.2 8H19v12.5M5 5.8h14v2.6H5zM9 8v3.2h6V8M12 5.8V3M9.2 17.4h5.6v3.1H9.2zM12 11.2v2.4"/>`,
  winder: `<ellipse cx="12" cy="11.5" rx="6.7" ry="5.8"/><ellipse cx="12" cy="11.5" rx="3.6" ry="2.9"/><circle cx="12" cy="11.5" r="1.1" fill="currentColor" stroke="none"/><path d="M12 17.3v4.2M8.2 21h7.6M17.4 8.2c1.7-2 3-2.8 3.6-2.5M20.5 6.5l.3 2.8-2.7-.6"/>`,
  mixer: `<circle cx="11.2" cy="11.4" r="6.6"/><path d="M11.2 4.8v3.2M8.6 10.8c1.5 1 3.7 1 5.2 0M7.2 14.4c2 1.2 6 1.2 8 0M17.8 9.8h3v6.4h-2.4M18.4 3v2.6M17.1 4.3h2.6"/>`,
  assembler: `<circle cx="12" cy="12" r="2.4" fill="currentColor" stroke="none"/><ellipse cx="12" cy="12" rx="9" ry="4.2" transform="rotate(-24 12 12)"/><ellipse cx="12" cy="12" rx="9" ry="4.2" transform="rotate(58 12 12)"/><path d="M5 20.8h14M6.8 20.8v-3.3M17.2 20.8v-3.3"/>`,
  belt: `<rect x="3" y="8" width="18" height="8" rx="4"/><path d="m7 10.5 3 1.5-3 1.5M12.2 10.5l3 1.5-3 1.5M17.2 10.5l2 1.5-2 1.5"/><path d="M5 19h14M7 19v2M17 19v2"/>`,
  dock: `<path d="M4 20V9.5L12 4l8 5.5V20M2.8 20.2h18.4"/><path d="M8 20v-6h8v6M12 4v4M9.5 9h5M10.2 14h3.6"/>`,
  demolish: `<path d="M4.5 20.5h15M6.8 20.5V9.2h3.4v11.3M6.8 9.2 12 4l5.2 5.2M9.4 13.4h1.5M9.4 16.8h1.5M15 3.2l3.8 3.8-3.2 3.2-2-2M14 7l-4.6 4.6"/>`,
};

export function ico(name, size = 18, className = '') {
  const body = ICONS[name] || ICONS.atom;
  return `<svg class="ico ${className}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

export function itemIcon(id, size = 22, className = '') {
  const body = ITEM_ICONS[id] || `<circle cx="12" cy="12" r="7"/>`;
  return `<svg class="ico item-glyph ${className}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

export function machineIcon(id, size = 24, className = '') {
  const body = MACHINE_ICONS[id] || MACHINE_ICONS.cracker;
  return `<svg class="ico machine-glyph ${className}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

export function atomSeal(size = 36, className = '') {
  return `<span class="atom-seal ${className}" style="--seal-size:${size}px" aria-hidden="true"><svg width="${size}" height="${size}" viewBox="0 0 48 48" fill="none" stroke="currentColor"><circle cx="24" cy="24" r="21" stroke-width="1.4" opacity=".55"/><circle cx="24" cy="24" r="2.4" fill="currentColor" stroke="none"/><ellipse cx="24" cy="24" rx="17" ry="7" transform="rotate(25 24 24)" stroke-width="1.5"/><ellipse cx="24" cy="24" rx="17" ry="7" transform="rotate(85 24 24)" stroke-width="1.5"/><ellipse cx="24" cy="24" rx="17" ry="7" transform="rotate(145 24 24)" stroke-width="1.5"/><circle cx="38" cy="18" r="1.7" fill="currentColor" stroke="none"/></svg></span>`;
}

export function itemStyle(id) {
  return '';
}
