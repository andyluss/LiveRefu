// 余垓带星图逻辑：三档迷雾、远征队泊位、测绘、设标竞速、缔约接管与站点产出归属。
// 不 import economy.js（economy.js 会 import 本文件）；科技判断直接读 state.tech.unlocked。

import { SITES, SITE_BY_ID } from '../content/sites.js';
import { FACTIONS, FACTION_ORDER } from '../content/factions.js';
import {
  applyEffects, clamp, pushNews, round1, round2, countBuilt,
} from './shared.js';

const TIER2_COUNT = 3;
const TIER3_WATCH = 3;

export function expeditionSlots(state) {
  return 1 + countBuilt(state, 'dock');
}

export function activeExpeditions(state) {
  return Object.values(state.sites).filter((s) => s.action).length;
}

export function hasDeepSurvey(state) {
  return state.tech.unlocked.includes('deep_survey');
}

export function surveyCount(state) {
  return Object.values(state.sites).filter((s) => s.surveyed).length;
}

/** 依据测绘数量/更次/科技，刷新二档、三档迷雾；announce 时写电波。 */
export function refreshSiteVisibility(state, { announce = false } = {}) {
  const surveyed = surveyCount(state);
  const deep = hasDeepSurvey(state);
  const tier2Open = surveyed >= TIER2_COUNT || state.watch >= TIER3_WATCH || deep;
  const tier3Open = deep;
  const newly = [];
  for (const def of SITES) {
    const s = state.sites[def.id];
    if (!s) continue;
    let reveal = false;
    if (def.tier === 1) reveal = true;
    if (def.tier === 2) reveal = tier2Open;
    if (def.tier === 3) reveal = tier3Open;
    if (reveal && !s.revealed) {
      s.revealed = true;
      newly.push(def);
    }
  }
  if (newly.length) {
    if (announce) {
      const tier = newly[0].tier;
      const names = newly.map((d) => `「${d.name}」`).join('、');
      pushNews(state, 'wire',
        tier === 3
          ? `〔星图 · 深垓解锁〕深空测绘阵列听清了尘影后的回波：${names}坐标浮现。`
          : `〔星图 · 中环解锁〕尘影散开，${names}的信号进入航图。`,
        { kind: 'site' });
    }
  }
  return newly.map((d) => d.id);
}

function assertSite(state, siteId) {
  const def = SITE_BY_ID[siteId];
  const s = state.sites[siteId];
  if (!def || !s) return { error: '星图上没有这处站点。' };
  return { def, s };
}

function missingResources(state, cost) {
  const out = [];
  for (const [k, v] of Object.entries(cost || {})) {
    const have = state.resources[k] || 0;
    if (have + 1e-6 < v) out.push(`${k === 'lumen' ? '灯币' : k === 'ice' ? '冰晶' : k === 'ore' ? '堇晶' : k === 'he3' ? '氦三' : '算力'}差 ${Math.ceil(v - have)}`);
  }
  return out;
}

function pay(state, cost) {
  for (const [k, v] of Object.entries(cost || {})) state.resources[k] = round2((state.resources[k] || 0) - v);
}

function startAction(state, siteId, action, cost) {
  pay(state, cost);
  const s = state.sites[siteId];
  s.action = action;
  s.claim = 0;
  return { ok: true };
}

export function startSurvey(state, siteId) {
  const { def, s, error } = assertSite(state, siteId);
  if (error) return { ok: false, message: error };
  if (!s.revealed) return { ok: false, message: '这处坐标还埋在尘影里。' };
  if (s.surveyed) return { ok: false, message: '这处站点已经测绘过了。' };
  if (s.action) return { ok: false, message: '这处站点已有远征队在行动。' };
  if (activeExpeditions(state) >= expeditionSlots(state)) {
    return { ok: false, message: `远征泊位已满（${activeExpeditions(state)}/${expeditionSlots(state)}）。建一座远航埠可增加泊位。` };
  }
  const miss = missingResources(state, def.surveyCost);
  if (miss.length) return { ok: false, message: `资源不足：${miss.join('、')}。` };
  const speed = hasDeepSurvey(state) ? 0.85 : 1;
  const time = Math.max(3, Math.round(def.surveyTime * speed));
  startAction(state, siteId, { type: 'survey', remaining: time, total: time }, def.surveyCost);
  return { ok: true, message: `测绘探针已出发：${def.name}（${time} 秒）。` };
}

export function startClaim(state, siteId) {
  const { def, s, error } = assertSite(state, siteId);
  if (error) return { ok: false, message: error };
  if (!s.revealed) return { ok: false, message: '这处坐标还埋在尘影里。' };
  if (!s.surveyed) return { ok: false, message: '先派探针测绘，才知道在哪儿落脚。' };
  if (s.owner === 'player') return { ok: false, message: '这里已经亮着归灯席的信标。' };
  if (s.owner) {
    const f = FACTIONS[s.owner];
    return { ok: false, message: `这里已在${f?.name || '别人'}名下。可以尝试「缔约接管」。` };
  }
  if (s.action) return { ok: false, message: '这处站点已有远征队在行动。' };
  if (activeExpeditions(state) >= expeditionSlots(state)) {
    return { ok: false, message: `远征泊位已满（${activeExpeditions(state)}/${expeditionSlots(state)}）。建一座远航埠可增加泊位。` };
  }
  const miss = missingResources(state, def.claimCost);
  if (miss.length) return { ok: false, message: `资源不足：${miss.join('、')}。` };
  const time = Math.max(8, Math.round(def.claimTime * (hasDeepSurvey(state) ? 0.8 : 1)));
  startAction(state, siteId, { type: 'claim', remaining: time, total: time }, def.claimCost);
  return { ok: true, message: `设标队已出发：${def.name}（${time} 秒）。对方也在抢时间。` };
}

/** 缔约接管：对已属他方的站点，需该方信任 ≥55，花灯币/资源换一纸让渡。 */
export function startTransfer(state, siteId) {
  const { def, s, error } = assertSite(state, siteId);
  if (error) return { ok: false, message: error };
  if (!s.revealed) return { ok: false, message: '这处坐标还埋在尘影里。' };
  if (!s.surveyed) return { ok: false, message: '先派探针测绘。' };
  if (s.owner === 'player') return { ok: false, message: '这里已经是归灯席的灯网节点。' };
  if (!s.owner || !FACTION_ORDER.includes(s.owner)) return { ok: false, message: '这处站点尚无主，直接设标即可。' };
  if (state.trust[s.owner] < 55) {
    return { ok: false, message: `${FACTIONS[s.owner].name}的信任不足 55，对方不肯让渡。` };
  }
  if (s.action) return { ok: false, message: '这处站点已有远征队在行动。' };
  if (activeExpeditions(state) >= expeditionSlots(state)) {
    return { ok: false, message: `远征泊位已满（${activeExpeditions(state)}/${expeditionSlots(state)}）。` };
  }
  const miss = missingResources(state, def.transferCost);
  if (miss.length) return { ok: false, message: `资源不足：${miss.join('、')}。` };
  const time = Math.max(10, Math.round(def.claimTime * 0.7));
  startAction(state, siteId, { type: 'transfer', remaining: time, total: time }, def.transferCost);
  return { ok: true, message: `已向${FACTIONS[s.owner].name}递交让渡函：${def.name}（${time} 秒）。` };
}

export function cancelSiteAction(state, siteId) {
  const { def, s, error } = assertSite(state, siteId);
  if (error) return { ok: false, message: error };
  if (!s.action) return { ok: false, message: '这里没有进行中的远征。' };
  const type = s.action.type;
  s.action = null; s.claim = 0;
  return { ok: true, message: `已召回${def.name}的远征队（预付资源不退）。` };
}

function finishSiteAction(state, def, s) {
  const act = s.action;
  if (!act) return;
  if (act.type === 'survey') {
    s.action = null;
    s.surveyed = true;
    s.discoveredAt = round1(state.elapsed);
    // 测绘顺手捡到的旧时代零碎：既有收获感，也不破坏平衡。
    applyEffects(state, { res: { lumen: 15, compute: 4 } }, `测绘：${def.name}`);
    pushNews(state, 'wire', `〔测绘完成〕${def.name}（${def.kind}）的坐标、资源与旧信号已收入夜港图志。探针带回一点旧时代的零碎。`, { kind: 'site' });
    if (state.worldFirstSurvey !== true) state.worldFirstSurvey = true;
    refreshSiteVisibility(state, { announce: true });
  } else if (act.type === 'claim') {
    s.action = null;
    s.claim = 100;
    s.rivalClaim = 0;
    s.owner = 'player';
    state.stats.sitesClaimed += 1;
    pushNews(state, 'wire', `〔灯网接入〕${def.name}的信标已亮起：${def.yieldText}。`, { kind: 'site' });
    refreshSiteVisibility(state, { announce: true });
  } else if (act.type === 'transfer') {
    const prevOwner = s.owner;
    s.action = null;
    s.claim = 100;
    s.rivalClaim = 0;
    s.owner = 'player';
    state.stats.sitesClaimed += 1;
    if (FACTION_ORDER.includes(prevOwner)) {
      state.trust[prevOwner] = clamp(state.trust[prevOwner] - 4, 0, 100);
    }
    pushNews(state, 'wire', `〔缔约让渡〕${def.name}的旧灯徽被取下，换上归灯席的灯号。${FACTIONS[prevOwner]?.name || '对方'}的账房记下了这一笔。`, { kind: 'site' });
    refreshSiteVisibility(state, { announce: true });
  }
}

export function tickStarMap(state, dt) {
  refreshSiteVisibility(state, { announce: true });
  // 1) 先推进玩家远征，完成者先落钉（与对手同一 tick 到达时，玩家先手）。
  for (const def of SITES) {
    const s = state.sites[def.id];
    if (!s || !s.action) continue;
    const act = s.action;
    act.remaining = Math.max(0, act.remaining - dt);
    if (act.type !== 'survey') {
      s.claim = act.total > 0 ? round1(100 * (1 - act.remaining / act.total)) : 100;
      if (s.claim < 0) s.claim = 0;
      if (s.claim > 100) s.claim = 100;
    }
    if (act.remaining <= 1e-9) finishSiteAction(state, def, s);
  }
  // 2) 对手的设标进度：只在站点已测绘、无主时推进。
  for (const def of SITES) {
    const s = state.sites[def.id];
    if (!s || !s.surveyed || s.owner !== null || !s.rival) continue;
    if (s.rivalClaim >= 100) continue;
    const pace = def.rivalRate * (1 + 0.14 * (state.watch - 1));
    s.rivalClaim = clamp(s.rivalClaim + pace * dt, 0, 100);
    if (s.rivalClaim >= 100 - 1e-9) {
      s.rivalClaim = 100;
      s.owner = s.rival;
      s.claim = 0;
      if (s.action) { s.action = null; }
      const f = FACTIONS[s.rival];
      pushNews(state, 'wire', `〔竞标失败〕${f?.name || '对手'}先把信标钉在了${def.name}。这处坐标暂时不再向归灯席开放——除非你能让对方愿意让渡。`, { tone: 'bad', kind: 'site' });
    }
  }
}

/** 给 UI 用：`rival` 一方当前是否在追同一处站点，以及速度提示。 */
export function rivalPace(state, siteId) {
  const def = SITE_BY_ID[siteId];
  if (!def) return 0;
  return round2(def.rivalRate * (1 + 0.14 * (state.watch - 1)));
}

export function siteYieldTotals(state) {
  const out = { ice: 0, ore: 0, he3: 0, lumen: 0, compute: 0 };
  for (const def of SITES) {
    if (state.sites[def.id]?.owner === 'player') {
      for (const [k, v] of Object.entries(def.yields || {})) out[k] += v;
    }
  }
  return out;
}
