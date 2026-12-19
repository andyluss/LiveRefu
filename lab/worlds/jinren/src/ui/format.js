// 界面小工具：转义、数字、档位 class、标题更新
export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[ch]));
}

export function num(n, digits = 1) {
  const v = Number(n);
  if (!Number.isFinite(v)) return '0';
  const rounded = Math.round(v * 10 ** digits) / 10 ** digits;
  if (Number.isInteger(rounded)) return String(rounded);
  return rounded.toFixed(digits).replace(/\.?0+$/, '');
}

export function scalePct(value, max = 100) {
  const n = Number(value) || 0;
  return Math.max(0, Math.min(100, Math.round((n / max) * 100)));
}

export function toneClass(tone) {
  return { good: 'is-good', bad: 'is-bad', warn: 'is-warn', mid: 'is-mid', neutral: 'is-neutral' }[tone] || 'is-neutral';
}

export function signed(n, digits = 1) {
  const s = num(n, digits);
  return Number(n) > 0 ? `+${s}` : s;
}

export function pct(n) {
  return `${Math.round(Number(n) || 0)}%`;
}

export function clampText(s, len = 36) {
  const str = String(s || '');
  return str.length > len ? `${str.slice(0, len)}…` : str;
}

export function relationshipShort(relation) {
  return relation === '渠上发小' ? '阿黍' : relation;
}
