// 轻量 SVG 图表：心潮折线。无依赖，跟随 currentColor / CSS 变量由调用方传色。

export const SERIES_COLORS = {
  water: '#73bdb0',
  trust: '#f2b16d',
  border: '#d98372',
  food: '#d9bd7a',
  livelihood: '#e6c99b',
  burnout: '#c38a92',
  standing: '#d8c7a4',
  prices: '#e6a779',
};

function smoothPath(pts) {
  if (pts.length < 2) return '';
  let d = `M${pts[0][0].toFixed(2)},${pts[0][1].toFixed(2)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    const c1x = p1[0] + (p2[0] - p0[0]) / 6;
    const c1y = p1[1] + (p2[1] - p0[1]) / 6;
    const c2x = p2[0] - (p3[0] - p1[0]) / 6;
    const c2y = p2[1] - (p3[1] - p1[1]) / 6;
    d += ` C${c1x.toFixed(2)},${c1y.toFixed(2)} ${c2x.toFixed(2)},${c2y.toFixed(2)} ${p2[0].toFixed(2)},${p2[1].toFixed(2)}`;
  }
  return d;
}

export function historySeries(state, keys = ['water', 'trust', 'border']) {
  const hist = [...(state.history || [])];
  // 当前未入夜的状态也画在最后
  const last = hist[hist.length - 1];
  if (!last || last.turn !== state.turn) {
    hist.push({ turn: state.turn, stats: state.stats, macro: state.macro });
  }
  return keys.map((k) => ({
    key: k,
    color: SERIES_COLORS[k] || '#e9b376',
    values: hist.map((h) => (h.stats ? h.stats[k] : h[k]) ?? 0),
  }));
}

export function sparklineSVG(state, { keys = ['water', 'trust', 'border'], width = 288, height = 76 } = {}) {
  const series = historySeries(state, keys);
  const padL = 7, padR = 9, padT = 10, padB = 8;
  const n = Math.max(1, series[0]?.values.length || 1);
  const xAt = (i) => padL + (n === 1 ? 0 : i * (width - padL - padR) / (n - 1));
  const yAt = (v) => padT + (1 - Math.max(0, Math.min(100, v)) / 100) * (height - padT - padB);

  let grid = '';
  for (const v of [25, 50, 75]) {
    const y = yAt(v);
    grid += `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${width - padR}" y2="${y.toFixed(1)}" class="spark-grid"/>`;
  }
  let lines = '';
  for (const s of series) {
    const pts = s.values.map((v, i) => [xAt(i), yAt(v)]);
    const d = smoothPath(pts);
    lines += `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" opacity=".92"/>`;
    const lastPt = pts[pts.length - 1];
    if (lastPt) lines += `<circle cx="${lastPt[0].toFixed(1)}" cy="${lastPt[1].toFixed(1)}" r="2.7" fill="${s.color}" stroke="var(--panel-solid)" stroke-width="1.4"/>`;
    // 起始点的小空心环
    const p0 = pts[0];
    if (p0) lines += `<circle cx="${p0[0].toFixed(1)}" cy="${p0[1].toFixed(1)}" r="1.8" fill="var(--panel-solid)" stroke="${s.color}" stroke-width="1.2" opacity=".6"/>`;
  }
  return `<svg class="sparkline" viewBox="0 0 ${width} ${height}" width="100%" height="${height}" role="img" aria-label="从开季到此刻的水位、心汐与界险折线">${grid}${lines}</svg>`;
}

/** 心潮折线的图例；值与当前 state 同步。 */
export function sparkLegend(state, keys = ['water', 'trust', 'border']) {
  const labels = { water: '水位', trust: '心汐', border: '界险', food: '食足', livelihood: '民生' };
  return keys.map((k) => `<span class="spark-legend-item"><i style="background:${SERIES_COLORS[k] || '#e9b376'}"></i>${labels[k] || k}<b>${state.stats[k]}</b></span>`).join('');
}

/** 无 SVG 库的小型趋势：返回 ↑ / ↓ / →。 */
export function trendOf(state, key) {
  const h = state.history || [];
  if (h.length < 2) return 'flat';
  const prev = h[h.length - 2].stats?.[key];
  const now = state.stats[key];
  if (prev === undefined) return 'flat';
  if (now > prev + 0.5) return 'up';
  if (now < prev - 0.5) return 'down';
  return 'flat';
}

/** 生成标题页/结局用的小星图装饰线。 */
export function starTrailSVG() {
  return `<svg class="trail-art" viewBox="0 0 320 120" aria-hidden="true">
    <path d="M4 92 C70 84 108 34 160 50 S252 94 316 22" fill="none" stroke="currentColor" stroke-width=".8" stroke-dasharray="1.5 5" opacity=".45"/>
    <circle cx="4" cy="92" r="2.2" fill="currentColor" opacity=".7"/>
    <circle cx="160" cy="50" r="3.4" fill="none" stroke="currentColor" stroke-width="1" opacity=".8"/>
    <circle cx="316" cy="22" r="2.2" fill="currentColor" opacity=".8"/>
    <path d="M160 43v14M153 50h14" stroke="currentColor" stroke-width=".7" opacity=".5"/>
  </svg>`;
}
