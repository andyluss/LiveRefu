// 离馆「潮息」：离线时潮钟停驻、事件不跳过；三股卷流把产出凝成潮息，回来一次收下。
// 设计目的：保留沉浸式挂机的回报，又不让一次隔夜把十二潮的信笺与选择冲掉。
//   - 只结算活页、烛思、阅众（不结算卷贝/公信/边界/馆心，不走账、不推潮钟、不完成课业）
//   - 产出按当前卷流速率折算，上限 8 潮等量，折率 0.6；约离馆 20 分钟攒满。
//   - 还需真实时间 ≥ 45 秒才出《归馆笺》，短暂刷新不弹。

import {
  MAX_OFFLINE_SECONDS, OFFLINE_MIN_SECONDS, PHASE_SECONDS, phaseInfo,
} from '../content/world.js';
import { computeEffects, clamp } from './selectors.js';

export const OFFLINE_MAX_EQUIV_PHASES = 8;
export const OFFLINE_RATE = 0.6;

function pushIdleNote(s, text) {
  s.noteSeq = (s.noteSeq || 0) + 1;
  const info = phaseInfo(s.phase, s.phaseT);
  s.notes.push({
    id: `n${s.noteSeq}`, seq: s.noteSeq, phase: s.phase, phaseLabel: info.fullName,
    kind: 'idle', title: '归馆笺', text, tone: 'info',
  });
  if (s.notes.length > 90) s.notes.splice(0, s.notes.length - 90);
}

function clone(v) { return JSON.parse(JSON.stringify(v)); }

/**
 * 读档或重新回到页面时调用。返回 { state, report }；report 为 null 表示不弹归馆笺。
 * 不修改入参。now 为毫秒时间戳（便于测试注入）。
 */
export function catchUpOffline(state, now = Date.now(), options = {}) {
  const s = clone(state);
  const safeNow = Number.isFinite(now) ? now : Date.now();
  const lastSeen = Number.isFinite(state.lastSeen) ? state.lastSeen : safeNow;
  const rawElapsed = Math.max(0, (safeNow - lastSeen) / 1000);
  s.lastSeen = Math.max(safeNow, lastSeen); // 时钟回拨时不把 lastSeen 倒拨

  const minSeconds = options.minSeconds ?? OFFLINE_MIN_SECONDS;
  if (state.ended || state.activeEvent || rawElapsed < minSeconds) {
    return { state: s, report: null };
  }

  const cappedByTime = Math.min(rawElapsed, MAX_OFFLINE_SECONDS);
  const eqRaw = cappedByTime / PHASE_SECONDS;
  const eq = Math.min(eqRaw, OFFLINE_MAX_EQUIV_PHASES);
  const factor = eq * OFFLINE_RATE;

  const fx = computeEffects(s);
  const gain = {
    pages: Math.round(fx.rates.pages * factor),
    insight: Math.round(fx.rates.insight * factor),
    readers: Math.max(0, Math.round(fx.rates.readers * factor * 10) / 10),
  };
  // 保底：只要离馆够久，至少留下一点潮息（避免负成长时归馆笺空手）。
  if (gain.pages <= 0 && gain.insight <= 0 && gain.readers <= 0) {
    gain.pages = Math.max(1, Math.round(eq * 1.2));
  }

  const before = {
    pages: s.pages, insight: s.insight, readers: s.readers,
    cash: s.cash, trust: s.trust, boundary: s.boundary, morale: s.morale,
  };
  s.pages += gain.pages;
  s.insight += gain.insight;
  s.readers = Math.max(0, s.readers + gain.readers);
  s.stats = s.stats || {};
  s.stats.offlineCollections = (s.stats.offlineCollections || 0) + 1;

  const cappedByEquiv = eqRaw > OFFLINE_MAX_EQUIV_PHASES;
  const capped = rawElapsed > MAX_OFFLINE_SECONDS || cappedByEquiv;
  const info = phaseInfo(s.phase, s.phaseT);
  const parts = [];
  if (gain.pages) parts.push(`活页 +${gain.pages}`);
  if (gain.insight) parts.push(`烛思 +${gain.insight}`);
  if (gain.readers) parts.push(`阅众 +${gain.readers}`);
  const noteText = `你不在的时候，潮钟停在第 ${s.phase} 潮（${info.fullName}），三股卷流把光和水汽收进了一只潮息罐：${parts.join('、')}。${cappedByEquiv ? '潮息罐已经攒满八潮等量，再多的时间也只能等到你回来。' : '它们都在原处，信也一封没丢。'}`;
  pushIdleNote(s, noteText);

  const report = {
    elapsedSec: Math.round(rawElapsed),
    bankedSec: Math.round(eq * PHASE_SECONDS),
    capped,
    cappedByTime: rawElapsed > MAX_OFFLINE_SECONDS,
    cappedByEquiv,
    equivPhases: Math.round(eq * 10) / 10,
    rate: OFFLINE_RATE,
    gain: { ...gain },
    before,
    after: { pages: s.pages, insight: s.insight, readers: s.readers },
    phase: s.phase,
    noteText,
    readyForFinale: s.phase > 12,
  };
  return { state: s, report };
}

export { MAX_OFFLINE_SECONDS, OFFLINE_MIN_SECONDS, clamp };
