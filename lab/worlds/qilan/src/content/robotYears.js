// 机器年轮 · 问题罐（v1.2）：三台缄默机的旧日志、轮休与听贝答不上来的问题。
// 只提供叙事与轻量选择；没有新货币、没有新的长线数值。轮休 = 让一台机器这一潮不工作，
// 换一段旧日志与 +1 馆心（每潮至多一台；下一潮自动回岗）。

export const ROBOT_LOGS = {
  yan: [
    { id: 'yan-1', robotId: 'yan', atPhase: 4, title: '旧日志 · 第一道划痕', text: '“T-01 第 214 潮。书斗第三格有旧划痕，比对书脊尺寸，疑似十年前被一枚铜扣磕到。已用蜡补平。没有告诉任何人。”' },
    { id: 'yan-2', robotId: 'yan', atPhase: 9, title: '旧日志 · 慢下来的那一趟', text: '“今天少运了一趟。在浮根圃门口停了一小会儿，看苔从石缝里长出来。归架没有迟到。风很轻。”' },
  ],
  ye: [
    { id: 'ye-1', robotId: 'ye', atPhase: 5, title: '旧日志 · 补纸不补句', text: '“M-02 第 302 潮。发现一页被前人补过三次的残页。每次补纸都避开旁边的手写字。今日仍按原样不动。”' },
    { id: 'ye-2', robotId: 'ye', atPhase: 10, title: '旧日志 · 怕火的地方', text: '“灯芯短了一截，我往后退了半寸。不是怕火——是怕把别人想说的话烤卷了边。隔着一寸，纸就还是纸。”' },
  ],
  ting: [
    { id: 'ting-1', robotId: 'ting', atPhase: 4, title: '旧日志 · 没有答案的那一句', text: '“Q-03 第 141 潮。今天有人问：如果把一件事写下来就能记住，那我们还剩多少东西是只能靠自己去想的？检索完毕，无对应架号。”' },
    { id: 'ting-2', robotId: 'ting', atPhase: 9, title: '旧日志 · 指路，不替人走', text: '“Q-03 第 388 潮。把一位读者指到了第七架，却没有替她抽出那本书。她后来自己找到了。我在门口听她翻页，比查中一条书目高兴。”' },
  ],
};

export const ROBOT_LOG_LIST = Object.values(ROBOT_LOGS).flat();
export const ROBOT_LOG_BY_ID = Object.fromEntries(ROBOT_LOG_LIST.map((l) => [l.id, l]));

/** 问题罐：听贝每季「答不上来」的 5 个问题，按潮次依次听见。 */
export const ROBOT_QUESTIONS = [
  { id: 'q-1', atPhase: 1, text: '一本书如果只被一个人读过，它算不算到过很多地方？' },
  { id: 'q-2', atPhase: 4, text: '把一句话记下来，和把一句话读懂，哪一个更像拥有它？' },
  { id: 'q-3', atPhase: 6, text: '如果答案变快了，问题会不会变浅？' },
  { id: 'q-4', atPhase: 9, text: '潮水退下去以后，留在沙滩上的，算不算海的一部分？' },
  { id: 'q-5', atPhase: 11, text: '机器替你记住的东西，还算不算你记得？' },
];

export function robotAge(state) { return Math.max(1, Math.floor(Number(state?.phase) || 1)); }

export function unlockedRobotLogs(state, robotId) {
  const byPhase = state?.phase || 1;
  const unlocked = new Set(Array.isArray(state?.robotLogs) ? state.robotLogs : []);
  return (ROBOT_LOGS[robotId] || []).map((l) => ({ ...l, unlocked: byPhase >= l.atPhase || unlocked.has(l.id) }));
}

export function questionJar(state) {
  const byPhase = state?.phase || 1;
  return ROBOT_QUESTIONS.map((q) => ({ ...q, collected: byPhase >= q.atPhase }));
}

export function nextRobotLog(state, robotId) {
  return unlockedRobotLogs(state, robotId).find((l) => !l.unlocked) || null;
}
