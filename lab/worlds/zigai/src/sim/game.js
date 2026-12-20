// 模拟总入口：创建一局、固定步长推进。
// UI 每帧用真实 dt 调 tick（内部拆成 ≤0.08s 的小步，避免掉帧穿模/漏结算）；
// 测试可以直接 tick(state, 120) 快进，遇到事件/更账/终局会自动停下。

import { createInitialState, deserializeState, serializeState } from './state.js';
import { tickEconomy } from './economy.js';
import { tickStarMap } from './starMap.js';
import { tickCombat } from './combat.js';
import { finishWatch, checkOutcome, currentEvent } from './campaign.js';
import { pushNews } from './shared.js';
import { WATCH_META } from '../content/defs.js';

export const STEP = 0.08;

export function createGame(originId = 'well', opts = {}) {
  const state = createInitialState(originId, opts);
  pushNews(state, 'wire', `〔更漏〕${WATCH_META[0].name} · ${WATCH_META[0].time}。长夜季第一更，归灯站重新亮起了半边灯。`, { kind: 'watch' });
  pushNews(state, 'net', '#陆烬去哪了# 断灯夜第九天，归灯站的新执灯人上任。半本《夜账》还压在玻璃板下，没人知道第四页写了什么。', { tone: 'hot' });
  pushNews(state, 'street', '街面传：新执灯人今晚接灯。矿盟、商会、灰隼、机工坞都派了人来看——来的都不是管事的，管事的都在等价钱。');
  state.startedAt = null;
  return state;
}

function step(state, dt) {
  state.elapsed = Math.round((state.elapsed + dt) * 1000) / 1000;
  state.watchTime = Math.min(state.watchDuration, Math.round((state.watchTime + dt) * 1000) / 1000);
  tickEconomy(state, dt);
  tickStarMap(state, dt);
  tickCombat(state, dt);
  checkOutcome(state);
  if (state.phase === 'playing' && state.watchTime >= state.watchDuration - 1e-9) {
    finishWatch(state);
  }
}

/**
 * 推进模拟 dt 秒。只会在 phase==='playing' 时运行；
 * 内部按 ≤0.08s 切成小步；遇到 phase 改变立即停。
 */
export function tick(state, dt) {
  if (!state || state.phase !== 'playing') return state;
  let left = Math.max(0, Number(dt) || 0);
  // 防止调用方一次传极大值把浏览器卡死：单次最多推进 10 秒（测试可用 advance）。
  left = Math.min(left, 10);
  let guard = 0;
  while (left > 1e-7 && state.phase === 'playing' && guard < 600) {
    const s = Math.min(STEP, left);
    step(state, s);
    left -= s;
    guard += 1;
  }
  return state;
}

/** 测试/playtest 用：快进到 phase 改变（事件/更账/终局）为止。 */
export function advance(state, seconds) {
  if (!state || state.phase !== 'playing') return state;
  let left = Math.max(0, Number(seconds) || 0);
  let guard = 0;
  while (left > 1e-7 && state.phase === 'playing' && guard < 20000) {
    const s = Math.min(STEP, left);
    step(state, s);
    left -= s;
    guard += 1;
  }
  return state;
}

/** 把当前更直接推进到更账（不跳过实时产出；调用方负责先让玩家玩够）。 */
export function advanceToWatchEnd(state) {
  if (state.phase !== 'playing') return state;
  const remain = Math.max(0, state.watchDuration - state.watchTime);
  return advance(state, remain);
}

export { serializeState, deserializeState, currentEvent };
