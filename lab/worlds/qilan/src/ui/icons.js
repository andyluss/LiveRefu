// 栖澜的线条图标：细、圆、像露水划过玻璃。全部手写 SVG，无外链。
// 用法：icon('leaf')；或给 DOM 放 <span data-icon="leaf"></span> 后 mountIcons(root)。

const P = {
  pages: '<path d="M6 3.5h8l4 4V20.5H6z"/><path d="M14 3.5v4h4"/><path d="M8.7 12h6.6M8.7 15.4h4.2"/><path d="M8.7 8.4c1.1-.7 2.2-.7 3.3 0" stroke-width="1.4"/>',
  insight: '<path d="M12 2.6c1.9 2.2 3 3.8 3 5.6a3 3 0 0 1-6 0c0-1.8 1.1-3.4 3-5.6z"/><path d="M12 11.2v3.6"/><path d="M8.6 20.4h6.8M10.1 14.8h3.8l1 5.6H9.1z"/>',
  readers: '<circle cx="9" cy="8" r="2.7"/><path d="M3.8 19.2c0-3 2.2-5 5.2-5s5.2 2 5.2 5"/><circle cx="17" cy="9.2" r="2"/><path d="M16.2 14.2c2.4 0 4 1.8 4 4.4"/>',
  cash: '<path d="M12 3.6c4.3 0 7.2 2.9 7.2 6.9 0 4.6-3.4 8.5-7.2 9.7-3.8-1.2-7.2-5.1-7.2-9.7 0-4 2.9-6.9 7.2-6.9z"/><path d="M12 6.8v9.5M8.6 10c1.1.8 2.2 1.2 3.4 1.2s2.3-.4 3.4-1.2M8.5 13.8c1.1.8 2.3 1.2 3.5 1.2s2.4-.4 3.5-1.2"/>',
  trust: '<path d="M12 3.2l7 2.8v5.1c0 4.3-2.8 7.7-7 9.7-4.2-2-7-5.4-7-9.7V6z"/><path d="M9 11.8l2.1 2.1 4.1-4.3"/>',
  boundary: '<path d="M4.5 20.5V8.8M9.5 20.5V4.5M14.5 20.5V8.8M19.5 20.5V4.5"/><path d="M3 20.5h18M6 11.2c1.2-.6 2.4-.6 3.5 0M11 12.2c1.2-.6 2.4-.6 3.5 0M16 10.5c1.2-.6 2.4-.6 3.5 0" stroke-width="1.5"/>',
  morale: '<path d="M12 20.4S4.4 16 4.4 10.4A4.5 4.5 0 0 1 12 7.2a4.5 4.5 0 0 1 7.6 3.2c0 5.6-7.6 10-7.6 10z"/><path d="M12 9.1v4.6M9.7 11.4h4.6" stroke-width="1.5"/>',
  desk: '<rect x="3" y="5.6" width="18" height="13.8" rx="3.4"/><path d="m4.4 8 7.6 5.8L19.6 8"/><path d="M17.4 13.7h1.4" stroke-width="1.5"/>',
  book: '<path d="M12 6.2C10 4.9 7.4 4.4 4.2 4.6v14.6c3.2-.2 5.8.3 7.8 1.5 2-1.2 4.6-1.7 7.8-1.5V4.6c-3.2-.2-5.8.3-7.8 1.6z"/><path d="M12 6.2v14.4M7 9.2c1-.3 2-.3 2.9 0M7 12.4c1-.3 2-.3 2.9 0M14.1 9.2c1-.3 2-.3 2.9 0M14.1 12.4c1-.3 2-.3 2.9 0" stroke-width="1.5"/>',
  chart: '<path d="M4.2 20V4.2M4.2 20h16"/><path d="M7 16.8l4-4.6 3.2 2.4 5-7.4"/><circle cx="7" cy="16.8" r="1.1" fill="currentColor" stroke="none"/><circle cx="11" cy="12.2" r="1.1" fill="currentColor" stroke="none"/><circle cx="14.2" cy="14.6" r="1.1" fill="currentColor" stroke="none"/><circle cx="19.2" cy="7.2" r="1.1" fill="currentColor" stroke="none"/>',
  sound: '<path d="M4 9.6v4.8h3.2L12 18V6L7.2 9.6z"/><path d="M15.2 9a4 4 0 0 1 0 6M17.8 6.5c2 1.4 3.1 3.3 3.1 5.5s-1.1 4.1-3.1 5.5"/>',
  soundOff: '<path d="M4 9.6v4.8h3.2L12 18V6L7.2 9.6z"/><path d="m16 9.5 4.5 5M20.5 9.5l-4.5 5"/>',
  menu: '<path d="M4.5 7.5h15M4.5 12h15M4.5 16.5h15"/><circle cx="8" cy="7.5" r="1.1" fill="currentColor" stroke="none"/><circle cx="16" cy="12" r="1.1" fill="currentColor" stroke="none"/><circle cx="10" cy="16.5" r="1.1" fill="currentColor" stroke="none"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  arrowRight: '<path d="M4.5 12h14.5M13 6l6 6-6 6"/>',
  arrowLeft: '<path d="M19.5 12H5M11 6l-6 6 6 6"/>',
  chevronDown: '<path d="m6 9.5 6 6 6-6"/>',
  sun: '<circle cx="12" cy="12" r="4.2"/><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M18.5 5.5l-1.7 1.7M7.2 16.8l-1.7 1.7"/>',
  moon: '<path d="M19.6 14.2A8 8 0 0 1 9.8 4.4a8.2 8.2 0 1 0 9.8 9.8z"/><path d="M16.6 5.8v2.8M15.2 7.2h2.8" stroke-width="1.5"/>',
  dusk: '<path d="M4 17.5h16M6.5 17.5a5.5 5.5 0 0 1 11 0"/><path d="M12 4.5v3M4.8 8.8l2 1.8M19.2 8.8l-2 1.8M2.5 14.2h2.6M18.9 14.2h2.6"/>',
  noon: '<circle cx="12" cy="12" r="4.6"/><path d="M12 2.5v2.6M12 18.9v2.6M2.5 12h2.6M18.9 12h2.6M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M18.7 5.3l-1.8 1.8M7.1 16.9l-1.8 1.8"/>',
  spark: '<path d="M12 2.8c.6 4.8 2.7 7.3 7.6 8.6-4.9 1.3-7 3.8-7.6 8.6-.6-4.8-2.7-7.3-7.6-8.6 4.9-1.3 7-3.8 7.6-8.6z"/><path d="M18.4 16.2c.2 1.4.8 2.1 2.2 2.5-1.4.4-2 1.1-2.2 2.5-.2-1.4-.8-2.1-2.2-2.5 1.4-.4 2-1.1 2.2-2.5z" stroke-width="1.2"/>',
  check: '<path d="m5 12.6 4.5 4.6L19.2 7"/>',
  warn: '<path d="M12 3.4 21 19.4H3z"/><path d="M12 9.2v4.6"/><circle cx="12" cy="16.5" r=".9" fill="currentColor" stroke="none"/>',
  info: '<circle cx="12" cy="12" r="8.6"/><path d="M12 11v5"/><circle cx="12" cy="7.9" r=".9" fill="currentColor" stroke="none"/>',
  clock: '<circle cx="12" cy="12" r="8.4"/><path d="M12 7.2v5l3.2 2"/>',
  leaf: '<path d="M20 4c-8.4.2-14 3.8-14 9.6 0 2.1.8 4.2 2.2 5.8C11 15.5 14.6 12 19 10.6 15 13.2 11.5 16.7 8.9 21"/><path d="M4.5 20c.7-4.2 2.6-7.4 5.6-9.5"/>',
  quill: '<path d="M20.4 3.6c-5.7.8-9.7 3.2-11.6 7.2-1 2.1-1 4.2-.4 6.4l2.4-2.4"/><path d="M8.4 14.8c2.6-3.8 5.6-6.1 9.6-7.2M4.5 20.5l4-4"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="3"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/><circle cx="12" cy="15.4" r="1.1" fill="currentColor" stroke="none"/>',
  play: '<path d="M8 5.5v13l10.5-6.5z"/>',
  pause: '<path d="M8 5.5v13M16 5.5v13" stroke-width="2.6"/>',
  home: '<path d="M4 11.5 12 4l8 7.5"/><path d="M6 10v10h12V10"/><path d="M10 20v-5h4v5"/>',
  people: '<circle cx="9" cy="8" r="3"/><path d="M3.5 20c0-3.2 2.4-5.4 5.5-5.4s5.5 2.2 5.5 5.4"/><path d="M16 5.7a3 3 0 0 1 0 5.8M17.4 14.8c1.9.5 3.1 2.2 3.1 5.2"/>',
  cup: '<path d="M5 8h11v6.5a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4z"/><path d="M16 9.4h1.6a2.4 2.4 0 0 1 0 4.8H16"/><path d="M7.5 4.4c.7-.8.7-1.3 0-2M11 4.4c.7-.8.7-1.3 0-2"/>',
  scroll: '<path d="M7 4h11.2a2.2 2.2 0 0 1 2.2 2.2V7H8.8V6.2A2.2 2.2 0 0 0 7 4z"/><path d="M5.3 6.2v12.4A2.2 2.2 0 0 0 7.5 20.8h11.2"/><path d="M8.8 20.8a2.2 2.2 0 0 1-2.2-2.2V7"/><path d="M8.8 11h8M8.8 14.4h5.4"/>',
  waves: '<path d="M3 8.5c2.2 0 2.2 2 4.5 2s2.3-2 4.5-2 2.2 2 4.5 2 2.3-2 4.5-2M3 13.5c2.2 0 2.2 2 4.5 2s2.3-2 4.5-2 2.2 2 4.5 2 2.3-2 4.5-2M3 18.5c2.2 0 2.2 2 4.5 2s2.3-2 4.5-2 2.2 2 4.5 2 2.3-2 4.5-2"/>',
  shell: '<path d="M12 4.2c4.6 0 7.6 3 7.6 7.1 0 4.2-3.2 7.8-7.6 9-4.4-1.2-7.6-4.8-7.6-9 0-4.1 3-7.1 7.6-7.1z"/><path d="M12 5v14M7.8 8.2c1.4 1.6 2.8 2.3 4.2 2.3s2.8-.7 4.2-2.3M6.3 12.8c1.8 1.3 3.7 1.9 5.7 1.9s3.9-.6 5.7-1.9"/>',
  flag: '<path d="M6 21V4M6 5h12l-2.8 4L18 13H6"/>',
  eye: '<path d="M2.8 12S6 5.8 12 5.8 21.2 12 21.2 12 18 18.2 12 18.2 2.8 12 2.8 12z"/><circle cx="12" cy="12" r="3"/>',
  hand: '<path d="M8 12V5.4a1.7 1.7 0 0 1 3.4 0V10M11.4 9.8V4.2a1.7 1.7 0 0 1 3.4 0V10M14.8 10V5.5a1.7 1.7 0 0 1 3.4 0V14c0 3.5-2.4 6.3-6.1 6.3-3 0-4.7-1.4-6.4-4.2l-2.2-3.8a1.8 1.8 0 0 1 3-2l1.5 1.7"/>',
  sprout: '<path d="M12 21v-8"/><path d="M12 14c0-3.2-2.4-5.6-5.8-5.6C6 12 8.6 14 12 14z"/><path d="M12 11.5c.1-3.3 2.4-5.8 5.9-5.8-.1 3.6-2.5 5.8-5.9 5.8z"/>',
  moonStars: '<path d="M18.5 14.8A7.4 7.4 0 0 1 9.2 5.5a7.6 7.6 0 1 0 9.3 9.3z"/><path d="M17 3.5v2.2M15.9 4.6h2.2M20.6 8.2v1.6M19.8 9h1.6" stroke-width="1.3"/>',
  right: '<path d="M9 5.5 15.5 12 9 18.5"/>',
};

export const ICONS = Object.keys(P);

export function icon(name, size = 18, className = 'ico') {
  const body = P[name] || P.spark;
  return `<svg class="${className}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`;
}

export function mountIcons(root = document) {
  root.querySelectorAll('[data-icon]').forEach((el) => {
    const name = el.getAttribute('data-icon');
    if (!P[name]) return;
    el.innerHTML = icon(name, Number(el.getAttribute('data-size') || 18));
  });
}

export default icon;
