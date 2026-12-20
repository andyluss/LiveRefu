// UI 纯函数：转义、数值、效果标签、通用小片段。不直接读写 DOM。

import { RESOURCES, RESOURCE_ORDER, WATCH_META, BUILDINGS, UNITS } from '../content/defs.js';
import { FACTIONS, FACTION_ORDER, TRUST_LABEL } from '../content/factions.js';
import { DISTRICTS, DISTRICT_OWNER_COLOR } from '../content/districts.js';
import { SITE_BY_ID, SITES } from '../content/sites.js';
import { ORDER_BY_ID, ORDERS } from '../content/orders.js';
import { TECHS, TECH_BY_ID, TECH_BRANCHES } from '../content/techs.js';

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

export function fmtNum(v, digits = 0) {
  if (v === undefined || v === null || Number.isNaN(Number(v))) return '—';
  const n = Number(v);
  if (Math.abs(n - Math.round(n)) < 0.05) return String(Math.round(n));
  return n.toFixed(digits || (Math.abs(n) < 10 ? 1 : 0));
}

export function signed(v, digits = 0) {
  const n = Number(v);
  if (Math.abs(n) < 0.05) return '±0';
  const s = Math.abs(n - Math.round(n)) < 0.05 ? String(Math.abs(Math.round(n))) : Math.abs(n).toFixed(digits || 1);
  return `${n > 0 ? '+' : '−'}${s}`;
}

export function timeLeft(state) {
  return Math.max(0, Math.ceil(state.watchDuration - state.watchTime));
}

export function clockStr(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export function watchMeta(n) { return WATCH_META[n - 1] || WATCH_META[0]; }
export function faction(id) { return FACTIONS[id] || null; }
export function factionName(id) {
  if (id === 'player') return '归灯席';
  if (id === 'rogue') return '失联机群';
  if (id === 'independent') return '过境行商';
  return FACTIONS[id]?.name || id || '—';
}
export function factionShort(id) {
  if (id === 'player') return '归灯席';
  if (id === 'rogue') return '黑潮';
  if (id === 'independent') return '行商';
  return FACTIONS[id]?.short || id || '—';
}
export function factionColor(id) {
  if (id === 'player') return '#7bf5df';
  if (id === 'rogue') return '#ff8b76';
  if (id === 'independent') return '#b7a8c7';
  return FACTIONS[id]?.color || '#b7a8c7';
}
export function districtName(id) { return DISTRICTS[id]?.name || id; }
export function districtColor(owner) { return DISTRICT_OWNER_COLOR[owner] || '#84788e'; }
export function resourceName(k) { return RESOURCES[k]?.name || k; }
export function resourceGlyph(k) { return RESOURCES[k]?.glyph || '·'; }

export function effectChipList(effects, { includeFlags = true } = {}) {
  const chips = [];
  if (!effects) return chips;
  for (const [k, v] of Object.entries(effects.res || {})) {
    chips.push({ kind: 'res', tone: v >= 0 ? 'good' : 'bad', text: `${resourceName(k)} ${signed(v)}` });
  }
  for (const [k, v] of Object.entries(effects.trust || {})) {
    chips.push({ kind: 'trust', tone: v >= 0 ? 'good' : 'bad', text: `${factionShort(k)} ${signed(v)}`, color: factionColor(k) });
  }
  for (const [k, v] of Object.entries(effects.meters || {})) {
    const label = { net: '镜域舆情', street: '街面灯势', leverage: '暗账' }[k] || k;
    chips.push({ kind: 'meter', tone: k === 'leverage' ? (v >= 0 ? 'warn' : 'good') : (v >= 0 ? 'good' : 'bad'), text: `${label} ${signed(v)}` });
  }
  if (includeFlags && effects.flags?.length) chips.push({ kind: 'flag', tone: 'flag', text: '记入灯志' });
  return chips;
}

export function chipsHtml(chips, cls = '') {
  if (!chips.length) return '';
  return `<span class="chips ${cls}">${chips.map((c) => `<span class="chip chip-${c.tone} chip-${c.kind}"${c.color ? ` style="--chip-accent:${c.color}"` : ''}>${esc(c.text)}</span>`).join('')}</span>`;
}

export function effectsHtml(effects, opts) {
  return chipsHtml(effectChipList(effects, opts), 'effect-chips');
}

export function costChips(cost) {
  return Object.entries(cost || {}).map(([k, v]) => `<span class="cost-chip"><i class="cglyph" style="--c:${RESOURCES[k]?.color || '#ccc'}">${resourceGlyph(k)}</i>${resourceName(k)} <b>${v}</b></span>`).join('');
}

export function trustTone(v) {
  if (v >= 65) return 'ally';
  if (v >= 52) return 'warm';
  if (v >= 38) return 'watch';
  if (v >= 28) return 'cool';
  return 'hostile';
}

export function trustText(v) { return TRUST_LABEL(v); }

export function statusTags({ phase, watch }) { return ''; }

export function siteName(id) { return SITE_BY_ID[id]?.name || id; }

export const SITE_OWNER_LABEL = {
  player: '归灯席', vein: '矿盟', neon: '商会', falcon: '灰隼', machine: '机工', authority: '六署',
};

export function siteOwnerLabel(owner) {
  if (owner === 'player') return '归灯席';
  if (!owner) return '无主';
  return FACTIONS[owner]?.short || owner;
}

export function siteYieldStr(yields) {
  return Object.entries(yields || {}).map(([k, v]) => `${RESOURCES[k]?.name || k} +${v}/秒`).join(' · ');
}

export function mkPct(v, max = 100) { return Math.max(0, Math.min(100, (v / max) * 100)); }

export function barHtml(value, max, cls = '', label = '') {
  const pct = Math.max(0, Math.min(100, (Number(value) / Math.max(1, Number(max))) * 100));
  return `<span class="meter ${cls}" role="presentation"><span class="meter-fill" style="width:${pct}%"></span>${label ? `<span class="meter-label">${esc(label)}</span>` : ''}</span>`;
}

export const DATA = {
  RESOURCES, RESOURCE_ORDER, BUILDINGS, UNITS, FACTIONS, FACTION_ORDER,
  DISTRICTS, SITES, SITE_BY_ID, ORDERS, ORDER_BY_ID, TECHS, TECH_BY_ID, TECH_BRANCHES, WATCH_META,
};
