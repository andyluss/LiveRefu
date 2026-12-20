// 《栖澜 · 万卷潮》馆运判定。纯函数：只读 state，返回结局 id。
// 判定顺序即优先级：先看是否熄灯，再看边界与公共性，再看藏卷与「孤岛」，再看热闹、真结局、半开窗、平稳与兜底。

import { ENDING_IDS } from '../content/world.js';

const has = (s, id) => Object.prototype.hasOwnProperty.call(s.curated || {}, id);

export const ENDING_CRITERIA = {
  'lights-out': {
    summary: '财务或人心撑不住，馆门合上；但书与种子还在。',
    hint: '当卷贝透支超过 100、连续入不敷出累计 3 潮、馆心跌到 20 以下，或一笔文脉银行借款违约时落定。',
    check: (s) => s.distress >= 3 || s.cash < -100 || s.morale <= 20 || !!s.flags?.loanDefaulted,
  },
  'full-answers': {
    summary: '馆还在，读者可能更多，但人不再自己想了。',
    hint: '人机边界低于 44，或公信低于 38，或签下「万卷云」后边界低于 56 时落定。',
    check: (s) => s.boundary < 44 || (!!s.flags?.dealFull && s.boundary < 56) || s.trust < 38,
  },
  'lone-lamp': {
    summary: '藏卷与边界很硬，公信或读者却疏远，像一座漂亮的孤岛。',
    hint: '藏卷 ≥ 7、烛思 ≥ 48、边界 ≥ 60，但公信 < 66 或阅众 < 58 时落定。',
    check: (s) => countVolumes(s) >= 7 && s.insight >= 48 && s.boundary >= 60 && (s.trust < 66 || s.readers < 58),
  },
  'warm-crowd': {
    summary: '热闹、温暖，却经不起下一季。',
    hint: '公信 ≥ 64、馆心 ≥ 62，但藏卷 < 5 或烛思 < 35 时落定。',
    check: (s) => s.trust >= 64 && s.morale >= 62 && (countVolumes(s) < 5 || s.insight < 35),
  },
  'page-tide': {
    summary: '真结局：藏卷、烛思、公信、边界、馆心、账本与学徒都长成了。',
    hint: '藏卷 ≥ 8、烛思 ≥ 55、公信 ≥ 68、边界 ≥ 64、馆心 ≥ 56、阅众 ≥ 60、卷贝 ≥ 40、未陷财务危机，且至少两位学徒出师。',
    check: (s) => countVolumes(s) >= 8 && s.insight >= 55 && s.trust >= 68 && s.boundary >= 64
      && s.morale >= 56 && s.readers >= 60 && s.cash >= 40 && s.distress === 0
      && countGraduates(s) >= 2,
  },
  'half-open': {
    summary: '有限合作下守住了边界与公共性；不是纯白，但清醒。',
    hint: '签过检索窗、或从「万卷云」收回授权之后：边界 ≥ 56、藏卷 ≥ 5、公信 ≥ 52、烛思 ≥ 35、卷贝 ≥ −20，且不满足更靠前的条件。',
    check: (s) => (!!s.flags?.dealSearch || !!s.flags?.dealRestructured) && s.boundary >= 56
      && countVolumes(s) >= 5 && s.trust >= 52 && s.insight >= 35 && s.cash >= -20,
  },
  'broad-calm': {
    summary: '没有奇迹也没有大错；账平、人和、书在。',
    hint: '卷贝 ≥ 0、公信 ≥ 52、边界 ≥ 50、藏卷 ≥ 4 时落定。',
    check: (s) => s.cash >= 0 && s.trust >= 52 && s.boundary >= 50 && countVolumes(s) >= 4,
  },
  'shallow-roots': {
    summary: '活下来了，但很多事还浅；不是失败，是还在长。',
    hint: '兜底：还没长到以上任何一种馆运时落定。',
    check: () => true,
  },
};

export const ENDING_PRIORITY = ENDING_IDS;

function countVolumes(s) {
  return Object.keys(s.curated || {}).length;
}
function countGraduates(s) {
  return Object.values(s.apprentices || {}).filter((a) => a.graduated).length;
}

export function resolveEnding(state) {
  for (const id of ENDING_PRIORITY) {
    if (ENDING_CRITERIA[id].check(state)) return id;
  }
  return 'shallow-roots';
}

export function endingChecklist(state) {
  return ENDING_PRIORITY.map((id) => ({
    id,
    summary: ENDING_CRITERIA[id].summary,
    hint: ENDING_CRITERIA[id].hint,
    satisfied: ENDING_CRITERIA[id].check(state),
  }));
}

export { has };
