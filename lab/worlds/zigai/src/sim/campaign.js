// 七更循环：开场事件 → 实时沙盘 → 更账 → 下一更 → 终局。
// 事件文案/结局文案来自 content/events.js、content/endings.js；判定逻辑在这里。

import {
  BALANCE, WATCH_META, BUILDINGS, UNITS,
} from '../content/defs.js';
import {
  FACTIONS, FACTION_ORDER,
} from '../content/factions.js';
import { CONTESTED_DISTRICTS, DISTRICTS } from '../content/districts.js';
import { EVENTS } from '../content/events.js';
import { ENDINGS } from '../content/endings.js';
import { generateContracts, expireContracts } from './contracts.js';
import {
  getDerived, getMods, isAlly, allyThreshold, hasTech, getBuildingCost, getUnitCost,
} from './economy.js';
import { spawnRogueWave, spawnHostileRaid } from './combat.js';
import { snapshot } from './shared.js';
import {
  clamp, pushNews, round1, round2, mean, applyEffects,
} from './shared.js';

export const ENDING_BY_ID = Object.fromEntries(ENDINGS.map((e) => [e.id, e]));
export const EVENT_BY_WATCH = Object.fromEntries(EVENTS.map((e) => [e.watch, e]));

export function getEventForWatch(watch) { return EVENT_BY_WATCH[watch] || null; }

export function currentEvent(state) {
  if (state.phase !== 'event') return null;
  return getEventForWatch(state.watch);
}

export function resolveEvent(state, choiceId) {
  if (state.phase !== 'event') return { ok: false, message: '现在没有等待决断的事件。' };
  const ev = getEventForWatch(state.watch);
  if (!ev) { state.phase = 'playing'; return { ok: false, message: '这一更没有待决事件。' }; }
  if (state.eventChoices[ev.id]) return { ok: false, message: '这件事已经决断过了。' };
  const choice = ev.choices.find((c) => c.id === choiceId);
  if (!choice) return { ok: false, message: '没有这个选项。' };
  applyEffects(state, choice.effects || {}, `事件：${ev.title} / ${choice.label}`);
  state.eventChoices[ev.id] = choice.id;
  state.stats.eventsResolved = (state.stats.eventsResolved || 0) + 1;
  state.stats.eventChoices = state.stats.eventChoices || {};
  state.stats.eventChoices[ev.id] = choice.id;
  pushNews(state, 'wire', `〔夜港电波〕${ev.title}：${choice.outcome}`, { kind: 'event' });
  state.phase = 'playing';
  state.watchTime = 0;
  return { ok: true, message: choice.outcome, choice };
}

function diffNum(a, b) { return round2((b || 0) - (a || 0)); }
function diffMap(a, b) {
  const out = {};
  for (const k of Object.keys(b || {})) out[k] = diffNum(a?.[k], b?.[k]);
  return out;
}
function nonZero(map) {
  const out = {};
  for (const [k, v] of Object.entries(map || {})) if (Math.abs(v) > 0.004) out[k] = v;
  return out;
}

function doAudit(state) {
  const shield = state.districts.auditpost?.owner === 'player';
  const lev = state.meters.leverage;
  const off = state.trust.authority < BALANCE.trustHostile;
  if (lev < 60 && !off) return null;
  const kind = lev >= 60 ? 'leverage' : 'hostile';
  const pct = kind === 'leverage' ? 0.12 : 0.1;
  const cap = kind === 'leverage' ? 120 : 80;
  const raw = Math.min(cap, state.resources.lumen * pct);
  const loss = Math.round(raw * (shield ? 0.5 : 1));
  state.resources.lumen = round2(Math.max(0, state.resources.lumen - loss));
  const trustLoss = kind === 'leverage' ? (shield ? 2 : 4) : (shield ? 1 : 3);
  const levLoss = kind === 'leverage' ? (shield ? 5 : 10) : 2;
  state.trust.authority = clamp(state.trust.authority - trustLoss, 0, 100);
  state.meters.leverage = clamp(state.meters.leverage - levLoss, 0, 100);
  const label = kind === 'leverage' ? '审计夜袭' : '六署封账';
  pushNews(state, 'wire',
    kind === 'leverage'
      ? `〔六署审计〕白珩的人翻走了暗账的复写纸：罚没 ${loss} 灯币，暗账 −${levLoss}。${shield ? '稽核哨盖了章，刀落得轻些。' : '“程序而已。”'}`
      : `〔六署封账〕稽核哨以“流程不合规”冻结了一笔灯币：−${loss}。白珩没有抬头。`,
    { tone: 'bad', kind: 'audit' });
  return { kind, label, loss, trustLoss, leverageLoss: levLoss, shielded: shield };
}

function buildReport(state, opts) {
  const start = state.watchSnapshot || snapshot(state);
  const end = snapshot(state);
  const evDef = getEventForWatch(state.watch);
  const chosen = evDef ? evDef.choices.find((c) => c.id === state.eventChoices[evDef.id]) : null;
  const lines = [];
  if (opts.expired?.expired) lines.push(`有 ${opts.expired.expired} 张商约过期未结。`);
  if (opts.expired?.procurementMissed) lines.push('六署采办单逾期：六署信任 −4，灰隼信任 −1。');
  if (opts.audit) lines.push(`${opts.audit.label}：罚没 ${opts.audit.loss} 灯币，暗账 −${opts.audit.leverageLoss}。${opts.audit.shielded ? '稽核哨减半了处罚。' : ''}`);
  if (opts.popDelta > 0) lines.push(`鸽笼居舱新添 ${opts.popDelta} 口人。`);
  if (opts.popDelta < 0) lines.push(`这个更次折了 ${-opts.popDelta} 口人。`);
  if (opts.powerShort) lines.push('供电不足，生产与街面都受到影响。');
  if (opts.jobsShort) lines.push('岗位缺口，夜班过劳。');
  if (opts.unemployment) lines.push('零工太多，街面多了些闲话。');
  if (opts.clinicCare) lines.push('义体诊所的灯还亮着：街面更稳了一些。');
  if (opts.leveragePressure) lines.push('暗账太重，镜域上开始有人拼凑你的影子。');
  if (opts.netDelta || opts.streetDelta) lines.push('情绪与灯势在夜里悄悄漂移（见左右指标）。');

  const resourceDelta = diffMap(start.resources, end.resources);
  const trustDelta = diffMap(start.trust, end.trust);
  const meterDelta = diffMap(start.meters, end.meters);
  return {
    watch: state.watch,
    watchName: WATCH_META[state.watch - 1]?.name || `第 ${state.watch} 更`,
    en: WATCH_META[state.watch - 1]?.en || '',
    early: !!opts.early,
    at: round1(state.elapsed),
    eventTitle: evDef?.title || '',
    eventChoice: chosen?.label || '',
    eventOutcome: chosen?.outcome || '',
    audit: opts.audit || null,
    expired: opts.expired || null,
    resourceDelta: nonZero(resourceDelta),
    trustDelta: nonZero(trustDelta),
    meterDelta: nonZero(meterDelta),
    popDelta: end.pop - start.pop,
    pop: end.pop,
    popCap: end.popCap,
    units: end.units,
    buildings: end.buildings,
    sites: end.sites,
    sitesDelta: end.sites - start.sites,
    districts: CONTESTED_DISTRICTS.filter((id) => state.districts[id]?.owner === 'player').length,
    stats: {
      builtDelta: end.stats.built - start.stats.built,
      killsDelta: end.stats.kills - start.stats.kills,
      lossesDelta: end.stats.losses - start.stats.losses,
      contractsDoneDelta: end.stats.contractsDone - start.stats.contractsDone,
      tradedDelta: round2(end.stats.tradedLumen - start.stats.tradedLumen),
      districtsCapturedDelta: end.stats.districtsCaptured - start.stats.districtsCaptured,
      sitesClaimedDelta: end.stats.sitesClaimed - start.stats.sitesClaimed,
    },
    lines,
    highlights: state.news.filter((n) => n.watch === state.watch).slice(0, 5).map((n) => n.text),
  };
}

/**
 * 结束当前更（时间到或玩家选择落更）：结算商约、审计、人口、舆情漂移，生成更账。
 */
export function finishWatch(state, opts = {}) {
  if (state.phase !== 'playing') return null;
  state.phase = 'watchEnd';
  const expired = expireContracts(state);
  const audit = doAudit(state);
  const d = getDerived(state);
  state.popCap = d.popCap;

  // 人口
  let popDelta = 0;
  if (state.pop < state.popCap && state.resources.ice >= 20 && state.meters.street >= 35) {
    popDelta = BALANCE.popGrowthBase + (d.counts.clinic > 0 ? BALANCE.popGrowthClinic : 0);
    popDelta = Math.min(popDelta, state.popCap - state.pop);
    state.pop += popDelta;
  } else if (state.resources.ice < 5) {
    popDelta = -Math.min(2, state.pop);
    state.pop = Math.max(0, state.pop + popDelta);
  }

  // 社会漂移
  const beforeNet = state.meters.net;
  const beforeStreet = state.meters.street;
  let netAdj = 0; let streetAdj = 0;
  const unemployment = d.unemployed / Math.max(1, state.pop) > 0.35;
  const jobsShort = d.jobsShort > state.pop * 0.05;
  const powerShort = d.powerEff < 0.995;
  if (unemployment) { streetAdj -= 2; netAdj -= 1; }
  if (jobsShort) { streetAdj -= 1; netAdj -= 1; }
  if (powerShort) { streetAdj -= 2; netAdj -= 1; }
  if (d.counts.clinic > 0) { streetAdj += 2; netAdj += 1; }
  if (d.counts.market > 0) netAdj += 1;
  if (d.counts.relay > 0) netAdj += 1;
  if (state.meters.leverage >= 35) netAdj -= 2;
  if (state.meters.leverage >= 60) streetAdj -= 1;
  // 回归中位
  netAdj += (50 - state.meters.net) * 0.05;
  streetAdj += (50 - state.meters.street) * 0.04;
  state.meters.net = round1(clamp(state.meters.net + netAdj, 0, 100));
  state.meters.street = round1(clamp(state.meters.street + streetAdj, 0, 100));
  const netDelta = round1(state.meters.net - beforeNet);
  const streetDelta = round1(state.meters.street - beforeStreet);

  const report = buildReport(state, {
    expired, audit, popDelta, early: opts.early,
    powerShort, jobsShort, unemployment,
    clinicCare: d.counts.clinic > 0,
    leveragePressure: state.meters.leverage >= 35,
    netDelta, streetDelta,
  });
  state.lastReport = report;
  return report;
}

/** 玩家主动落更；至少要守过 30 秒，避免误触。 */
export function requestFinishWatch(state) {
  if (state.phase !== 'playing') return { ok: false, message: '现在不能落更。' };
  if (state.watchTime < 30) return { ok: false, message: `再守一会儿：至少守过 30 秒（还有 ${Math.ceil(30 - state.watchTime)} 秒）。` };
  finishWatch(state, { early: true });
  return { ok: true, message: '已落更，正在结算更账。' };
}

/** 从更账进入下一更（或终局）。返回 { ok, ended }。 */
export function advanceWatch(state) {
  if (state.phase !== 'watchEnd') return { ok: false, message: '现在没有可进入的更次。' };
  if (state.watch >= BALANCE.watchCount) {
    evaluateEnding(state);
    return { ok: true, ended: state.ended };
  }
  state.watch += 1;
  state.watchTime = 0;
  state.lastReport = null;
  state.phase = 'event';
  generateContracts(state, state.watch);
  state.watchSnapshot = snapshot(state);
  // 黑潮机群（固定：二、四、六更）
  const rogue = spawnRogueWave(state, state.watch);
  if (rogue.length) {
    pushNews(state, 'street', `〔黑潮预警〕${rogue.length} 台失联机群从盆地边缘涌入。它们不认灯号，也不谈条件。`, { tone: 'bad', kind: 'rogue' });
  }
  // 翻脸势力施压（六署走审计，不派队）
  for (const fid of Object.keys(FACTIONS)) {
    if (fid === 'authority') continue;
    if (state.trust[fid] < BALANCE.trustHostile && state.districts[FACTIONS[fid].district]?.owner !== 'player') {
      const spawned = spawnHostileRaid(state, fid);
      if (spawned.length) {
        pushNews(state, 'street', `〔翻脸〕${FACTIONS[fid].name}的施压队从${DISTRICTS[FACTIONS[fid].district].name}出发了。${FACTIONS[fid].leader}不再接你的电话。`, { tone: 'bad', kind: 'raid' });
      }
    }
  }
  // 每更氛围
  const meta = WATCH_META[state.watch - 1];
  pushNews(state, 'wire', `〔更漏〕${meta.name}：${meta.time}。夜港仍在长夜里。`, { kind: 'watch' });
  return { ok: true, ended: null };
}

// ── 终局 ────────────────────────────────────────────────────────────────

export const ENDING_RULES = {
  common: { avgTrust: 56, minAllies: 2, minTrust: 38, net: 58, street: 58, leverageMax: 45, sites: 5, pop: 32, corePct: 50 },
  factionMinTrust: 60,
  factionScore: 68,
};

export function endingScores(state) {
  const d = getDerived(state);
  const own = (id) => state.districts[id]?.owner === 'player';
  const oreRigs = state.buildings.filter((b) => b.type === 'ore_rig' && b.complete && b.hp > 0).length;
  const markets = d.counts.market;
  const relays = d.counts.relay;
  const turrets = d.counts.turret;
  const scores = {
    vein: state.trust.vein + (own('deepwell') ? 10 : 0) + oreRigs * 4 + (hasTech(state, 'cryo_refine') ? 4 : 0) + (hasTech(state, 'fusion_loop') ? 3 : 0),
    neon: state.trust.neon + (own('nightstreet') ? 10 : 0) + markets * 5 + Math.min(8, state.stats.tradedLumen / 50) + (hasTech(state, 'night_charter') ? 4 : 0),
    falcon: Math.max(state.trust.falcon, state.trust.authority) + (own('falconpost') ? 10 : 0) + (own('auditpost') ? 8 : 0) + turrets * 3 + (state.meters.leverage >= 40 ? 6 : 0) + (state.meters.street >= 60 ? 4 : 0),
    machine: state.trust.machine + (own('machineyard') ? 10 : 0) + relays * 5 + (hasTech(state, 'synth_citizen') ? 8 : 0) + (hasTech(state, 'civic_compact') ? 4 : 0) + Math.min(4, d.rates.compute * 10),
  };
  const eligible = {
    vein: state.trust.vein >= ENDING_RULES.factionMinTrust && (own('deepwell') || oreRigs >= 2),
    neon: state.trust.neon >= ENDING_RULES.factionMinTrust && (own('nightstreet') || markets >= 1),
    falcon: (state.trust.falcon >= ENDING_RULES.factionMinTrust || state.trust.authority >= ENDING_RULES.factionMinTrust),
    machine: state.trust.machine >= ENDING_RULES.factionMinTrust && relays >= 1,
  };
  return { scores: Object.fromEntries(Object.entries(scores).map(([k, v]) => [k, round1(v)])), eligible };
}

/** 纯函数式判定（不修改 state），方便测试与图鉴。 */
export function computeEnding(state) {
  const home = state.districts.homelamp;
  if (!home || home.hp <= 0 || state.pop <= 0 || state.meters.street <= 0) {
    return { endingId: 'dark', reason: '归灯站失守，或夜港已经没有人能留在灯下。' };
  }
  const captured = CONTESTED_DISTRICTS.filter((id) => state.districts[id]?.owner === 'player');
  if (captured.length === CONTESTED_DISTRICTS.length) {
    return { endingId: 'hegemon', reason: '五个街区全部升起了归灯席的灯号。' };
  }
  const avgTrust = mean(FACTION_ORDER.map((f) => state.trust[f]));
  const allies = FACTION_ORDER.filter((f) => isAlly(state, f));
  const siteCount = Object.values(state.sites).filter((s) => s.owner === 'player').length;
  if (avgTrust < 22 || state.meters.street < 20) {
    return { endingId: 'dark', reason: '五方的灯都背了过去，街面先于归灯站熄灭了。' };
  }
  const r = ENDING_RULES.common;
  const minTrust = Math.min(...FACTION_ORDER.map((f) => state.trust[f]));
  const corePct = (home.hp / home.maxHp) * 100;
  if (avgTrust >= r.avgTrust && allies.length >= r.minAllies && state.meters.net >= r.net &&
      state.meters.street >= r.street && state.meters.leverage <= r.leverageMax &&
      siteCount >= r.sites && state.pop >= r.pop && minTrust >= r.minTrust && corePct >= r.corePct) {
    return { endingId: 'common', reason: '足够的灯同时亮着：五方、街面、镜域与余垓的站点都接进了同一张灯网。' };
  }
  const { scores, eligible } = endingScores(state);
  const rank = FACTION_ORDER.filter((f) => eligible[f] && scores[f] >= ENDING_RULES.factionScore)
    .sort((a, b) => scores[b] - scores[a] || FACTION_ORDER.indexOf(a) - FACTION_ORDER.indexOf(b));
  if (rank.length) {
    return { endingId: rank[0], reason: `${FACTIONS[rank[0]].name}的灯成了夜港最高的那一盏。`, scores, eligible };
  }
  return { endingId: 'drift', reason: '长夜过去了。没有哪一盏灯高过别的灯。', scores, eligible };
}

export function applyEnding(state, endingId, meta = {}) {
  state.phase = 'ended';
  const def = ENDING_BY_ID[endingId];
  state.ended = {
    endingId,
    title: def?.title || endingId,
    watch: state.watch,
    elapsed: round1(state.elapsed),
    reason: meta.reason || '',
    scores: meta.scores || null,
    at: round1(state.elapsed),
  };
  return state.ended;
}

export function evaluateEnding(state) {
  const res = computeEnding(state);
  return applyEnding(state, res.endingId, res);
}

/** 每 tick 结束前调用：立即失败/全控提前终局。 */
export function checkOutcome(state) {
  if (state.phase !== 'playing') return null;
  const home = state.districts.homelamp;
  if (!home || home.hp <= 0) return applyEnding(state, 'dark', { reason: '归灯站被摧毁了。' });
  if (state.pop <= 0) return applyEnding(state, 'dark', { reason: '夜港已经没有人口。' });
  if (state.meters.street <= 0) return applyEnding(state, 'dark', { reason: '街面灯势归零，夜港陷入失控。' });
  const captured = CONTESTED_DISTRICTS.filter((id) => state.districts[id]?.owner === 'player');
  if (captured.length === CONTESTED_DISTRICTS.length) {
    return applyEnding(state, 'hegemon', { reason: '五个街区全部被归灯席接管。' });
  }
  return null;
}

export function endingProgress(state) {
  const s = endingScores(state);
  const allies = FACTION_ORDER.filter((f) => isAlly(state, f));
  const siteCount = Object.values(state.sites).filter((s2) => s2.owner === 'player').length;
  const captured = CONTESTED_DISTRICTS.filter((id) => state.districts[id]?.owner === 'player').length;
  return {
    avgTrust: round1(mean(FACTION_ORDER.map((f) => state.trust[f]))),
    allies, allyThreshold: allyThreshold(state),
    sites: siteCount, captured,
    common: {
      avgTrust: round1(mean(FACTION_ORDER.map((f) => state.trust[f]))),
      minTrust: round1(Math.min(...FACTION_ORDER.map((f) => state.trust[f]))),
      allies: allies.length, net: state.meters.net, street: state.meters.street,
      leverage: state.meters.leverage, sites: siteCount, pop: state.pop,
      corePct: round1((state.districts.homelamp.hp / state.districts.homelamp.maxHp) * 100),
    },
    ...s,
  };
}

export function endingIcon(id) {
  return { common: '灯', vein: '矿', neon: '霓', falcon: '隼', machine: '机', hegemon: '冠', drift: '余', dark: '熄' }[id] || '灯';
}
