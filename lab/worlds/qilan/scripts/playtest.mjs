#!/usr/bin/env node
// 确定性策略玩家：用引擎跑完一整季，验证 8 个馆运结局全部可达。
// 运行：node scripts/playtest.mjs
import { pathToFileURL } from 'node:url';
import * as E from '../src/sim/engine.js';
import { resolveEnding } from '../src/sim/ending.js';
import { volumeCount, graduatedCount } from '../src/sim/selectors.js';
import { EDITIONS, PHASE_SECONDS } from '../src/content/index.js';

const COST = Object.fromEntries(EDITIONS.map((e) => [e.id, e.pages]));
const DEFAULT_PREFS = {
  'night-school': 'eight-chairs', 'instant-offer': 'decline', 'robot-boundary': 'ask-card',
  'grant-audit': 'argue', 'poem-ad': 'defend', 'flood': 'volunteers', 'union': 'charter',
  'cloud-answer': 'pull-back', 'grant-renewal': 'slow-metrics', 'tide-school': 'noscreen',
  'festival': 'swap', 'copyright': 'public', 'debt-warning': 'crowdfund', 'burnout': 'night-snack',
  'defense-tang': 'teacher', 'defense-li': 'curator', 'defense-man': 'jury',
};
const BAL = [
  ['nature-1', 'fine'], ['stars-1', 'fine'], ['poetry-3', 'shared'], ['craft-2', 'fine'], ['commons-1', 'shared'],
  ['words-1', 'fine'], ['poetry-1', 'flow'], ['stars-3', 'fine'], ['nature-2', 'flow'], ['craft-1', 'flow'], ['words-3', 'fine'], ['commons-2', 'shared'],
];

export const SCENARIOS = [
  {
    id: 'page-tide', target: 'page-tide', label: '万卷潮生 · 平衡经营',
    cfg: {
      prefs: { 'defense-man': 'scholar' }, curate: BAL, commission: true, crowd: true,
      commissionBelow: 60, crowdBelow: 45,
    },
  },
  {
    id: 'full-answers', target: 'full-answers', label: '答案很满 · 全面接入瞬答',
    cfg: {
      prefs: {
        'instant-offer': 'full-deal', 'robot-boundary': 'observe', 'grant-audit': 'perf', 'poem-ad': 'license',
        'flood': 'seal', 'cloud-answer': 'guarded', 'grant-renewal': 'performance', 'tide-school': 'ban',
        'festival': 'sponsor', 'copyright': 'coedition', 'defense-tang': 'envoy', 'defense-li': 'seed', 'defense-man': 'envoy',
      },
      slots: [{ track: 'poetry', mode: 'flow' }, { track: 'craft', mode: 'flow' }, { track: 'commons', mode: 'flow' }],
      policy: 'copilot', budget: 'ample', curate: [], lessons: false, defend: false, commission: false,
    },
  },
  {
    id: 'lights-out', target: 'lights-out', label: '灯熄了 · 免费开放 + 宽裕 + 借债',
    cfg: {
      access: 'free', budget: 'ample',
      prefs: {
        'night-school': 'open-night-school', 'robot-boundary': 'add-limiter', 'grant-audit': 'bare', 'poem-ad': 'defend',
        'flood': 'repair', 'union': 'keep-staff', 'grant-renewal': 'independent', 'tide-school': 'noscreen',
        'festival': 'swap', 'copyright': 'public', 'debt-warning': 'loan', 'burnout': 'night-snack',
      },
      curate: [], lessons: false, defend: false, commission: false, crowd: false, loan: true, loanBelow: 0,
    },
  },
  {
    id: 'lone-lamp', target: 'lone-lamp', label: '一盏灯 · 深藏不出门、无学徒',
    cfg: {
      access: 'card', budget: 'lean',
      prefs: {
        'night-school': 'degree-first', 'instant-offer': 'search-only', 'robot-boundary': 'add-limiter', 'grant-audit': 'bare',
        'poem-ad': 'hush', 'flood': 'seal', 'union': 'night-shift', 'grant-renewal': 'performance', 'tide-school': 'ban',
        'festival': 'sponsor', 'copyright': 'coedition', 'debt-warning': 'staff-forbearance', 'burnout': 'robot-cover',
      },
      slots: [{ track: 'nature', mode: 'close' }, { track: 'stars', mode: 'close' }, { track: 'words', mode: 'shared' }],
      curate: [
        ['nature-1', 'fine'], ['stars-1', 'fine'], ['words-1', 'fine'], ['nature-2', 'fine'], ['stars-2', 'fine'], ['words-2', 'fine'],
        ['nature-3', 'fine'], ['stars-3', 'fine'], ['words-3', 'fine'], ['commons-1', 'shared'],
      ],
      lessons: false, defend: false, commission: false, crowd: false,
    },
  },
  {
    id: 'half-open', target: 'half-open', label: '半开的窗 · 只搜答案、留一扇门',
    cfg: {
      prefs: { 'instant-offer': 'search-only', 'defense-tang': 'teacher', 'defense-li': 'curator', 'defense-man': 'envoy' },
      curate: [['nature-1', 'fine'], ['stars-1', 'fine'], ['poetry-3', 'shared'], ['craft-2', 'flow'], ['commons-1', 'shared'], ['words-1', 'fine']],
      lessonGate: (s, id, st) => (id === 'tang' ? st < 3 : false), defend: true,
    },
  },
  {
    id: 'broad-calm', target: 'broad-calm', label: '潮平岸阔 · 小而稳的一季',
    cfg: {
      prefs: {
        'instant-offer': 'decline', 'night-school': 'eight-chairs', 'festival': 'quiet', 'poem-ad': 'defend', 'flood': 'volunteers',
        'union': 'charter', 'grant-renewal': 'slow-metrics', 'tide-school': 'cojudge', 'copyright': 'paid',
        'robot-boundary': 'ask-card', 'grant-audit': 'argue', 'defense-tang': 'teacher',
      },
      curate: [['nature-1', 'shared'], ['stars-1', 'shared'], ['poetry-3', 'shared'], ['craft-2', 'shared'], ['commons-1', 'shared']],
      lessons: { tang: ['group', 'group', 'group'], li: [], man: [] }, lessonGate: (s, id) => id === 'tang',
    },
  },
  {
    id: 'shallow-roots', target: 'shallow-roots', label: '根还浅 · 紧缩与冷清的一季',
    cfg: {
      access: 'gift', budget: 'lean',
      prefs: {
        'night-school': 'degree-first', 'instant-offer': 'decline', 'robot-boundary': 'observe', 'grant-audit': 'bare',
        'poem-ad': 'hush', 'flood': 'seal', 'union': 'night-shift', 'grant-renewal': 'performance', 'tide-school': 'ban',
        'festival': 'sponsor', 'copyright': 'coedition', 'defense-tang': 'envoy', 'defense-li': 'seed', 'defense-man': 'envoy',
      },
      curate: [['nature-1', 'flow'], ['poetry-3', 'flow']], lessons: { tang: ['field', 'field', 'field'], li: [], man: [] }, defend: false,
    },
  },
  {
    id: 'warm-crowd', target: 'warm-crowd', label: '人来了，卷没留住 · 什么都不做的一季',
    cfg: {
      slots: [{ track: 'nature', mode: 'close' }, { track: 'poetry', mode: 'flow' }, null],
      curate: [], lessons: false, defend: false, commission: false, crowd: false,
    },
  },
];

export function runScenario(scenario) {
  const { cfg } = scenario;
  const prefs = { ...DEFAULT_PREFS, ...(cfg.prefs || {}) };
  let s = E.createRun(0);
  const slot0 = cfg.slots || [{ track: 'nature', mode: 'close' }, { track: 'poetry', mode: 'flow' }, { track: 'craft', mode: 'flow' }];
  for (let i = 0; i < 3; i++) s = E.setSlot(s, i, slot0[i]?.track || null, slot0[i]?.mode || 'close');
  if (cfg.access) s = E.setAccessPolicy(s, cfg.access);
  if (cfg.budget) s = E.setBudgetMode(s, cfg.budget);
  if (cfg.policy) s = E.setRobotPolicy(s, cfg.policy);

  const curate = cfg.curate || [];
  let ci = 0;
  const lessons = cfg.lessons === undefined ? { tang: ['field', 'field', 'field'], li: ['group', 'group', 'group'], man: ['close', 'close', 'close'] } : cfg.lessons;
  const act = () => {
    if (s.activeEvent) {
      const ev = E.getActiveEvent(s);
      let oid = prefs[ev.id] || ev.options[0].id;
      if (typeof oid === 'function') oid = oid(s, ev);
      s = E.resolveEvent(s, oid);
      return;
    }
    if (cfg.defend !== false) {
      for (const id of ['tang', 'li', 'man']) {
        const a = s.apprentices[id];
        if (a.stage >= 3 && !a.graduated) { s = E.startDefense(s, id); return; }
      }
    }
    if (cfg.lessons !== false) {
      for (const id of ['tang', 'li', 'man']) {
        const a = s.apprentices[id];
        if (a.graduated || a.task || a.stage >= 3) continue;
        const seq = lessons[id] || [];
        const method = seq[Math.min(a.stage, seq.length - 1)];
        if (method && E.canStartLesson(s, id, method)) {
          if (cfg.lessonGate && !cfg.lessonGate(s, id, a.stage)) continue;
          s = E.startLesson(s, id, method);
        }
      }
    }
    if (ci < curate.length) {
      const [vid, ed] = curate[ci];
      if (s.pages >= COST[ed] && !s.curated[vid]) { s = E.curateVolume(s, vid, ed); ci++; }
    }
    if (cfg.commission && s.commissions < 3 && s.cash < (cfg.commissionBelow ?? 80) && s.pages >= 6) s = E.takeCommission(s);
    if (cfg.crowd && s.crowdFunds < 2 && s.phase - s.lastCrowdPhase >= 2 && s.cash < (cfg.crowdBelow ?? 50)) s = E.crowdfund(s);
    if (cfg.loan && !s.loan && !s.flags.loanTaken && s.cash < (cfg.loanBelow ?? 10)) s = E.takeLoan(s);
    if (cfg.repay && s.loan && s.cash >= s.loan.dueAmount + 20) s = E.repayLoan(s);
  };

  let loops = 0;
  while (s.phase <= 12 && loops++ < 40000) {
    if (s.activeEvent) { act(); continue; }
    act();
    s = E.advance(s, 1);
  }
  let guard = 0;
  while (s.activeEvent && guard++ < 100) act();
  // let the finale check readiness at the moment of the 13th phase
  const ending = resolveEnding(s);
  const finalState = E.holdFinale(s);
  const summary = {
    id: scenario.id, target: scenario.target, ending, expected: scenario.target, ok: ending === scenario.target,
    phase: s.phase, pages: Math.round(s.pages), insight: Math.round(s.insight), readers: Math.round(s.readers),
    cash: Math.round(s.cash), trust: Math.round(s.trust), boundary: Math.round(s.boundary), morale: Math.round(s.morale),
    volumes: volumeCount(s), grads: graduatedCount(s), distress: s.distress, grant: s.grant,
    loanDefaulted: !!s.flags.loanDefaulted,
    events: s.eventHistory.map((h) => `${h.eventId}/${h.optionId}`),
    endingHeld: finalState.ended && finalState.endingId === ending,
  };
  return { state: finalState, summary };
}

export function runPlaythroughs() {
  return SCENARIOS.map((sc) => runScenario(sc));
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  console.log('栖澜 · 万卷潮 — 八馆运确定性通关（每潮 90s，一季 12 潮）\n');
  const results = runPlaythroughs();
  let failed = 0;
  for (const { summary: r } of results) {
    console.log(`${r.ok ? '✓' : '✗'} ${r.id.padEnd(13)} → ${r.ending.padEnd(13)}  [${r.phase}潮] 卷${r.volumes} 师${r.grads} 思${r.insight} 阅${r.readers} 信${r.trust} 界${r.boundary} 心${r.morale} 贝${r.cash} 危${r.distress}${r.loanDefaulted ? ' 违约' : ''}`);
    if (!r.ok) { failed++; console.log(`   expected ${r.expected}; events: ${r.events.join(', ')}`); }
    if (!r.endingHeld) { failed++; console.log('   holdFinale 未成功'); }
  }
  const missing = new Set(SCENARIOS.map((x) => x.target));
  for (const { summary } of results) missing.delete(summary.ending);
  console.log(`\n${results.length} 条策略 / ${new Set(results.map((r) => r.summary.ending)).size} 个不同结局 / 未覆盖: ${[...missing].join(', ') || '无'}`);
  if (failed || missing.size) process.exitCode = 1;
}
