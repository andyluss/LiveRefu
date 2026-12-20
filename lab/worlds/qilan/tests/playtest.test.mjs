import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runPlaythroughs, SCENARIOS } from '../scripts/playtest.mjs';

test('八条确定性策略全部抵达各自目标馆运，8 个结局都可达成', { timeout: 60000 }, () => {
  const results = runPlaythroughs();
  assert.equal(results.length, SCENARIOS.length);
  for (const { summary } of results) {
    assert.equal(summary.ok, true, `${summary.id}: 期望 ${summary.expected}，实得 ${summary.ending}`);
    assert.equal(summary.phase, 13, '十二潮结束后到望潮台');
    assert.equal(summary.endingHeld, true, `${summary.id}: holdFinale 成功`);
  }
  const endings = new Set(results.map((r) => r.summary.ending));
  assert.equal(endings.size, 8, '应覆盖全部 8 个不同结局');
  assert.deepEqual([...endings].sort(), ['broad-calm', 'full-answers', 'half-open', 'lights-out', 'lone-lamp', 'page-tide', 'shallow-roots', 'warm-crowd']);
});
