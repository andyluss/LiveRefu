// 潮心树四季 · 物候（v1.2）：12 潮分四候，长潮停在眠根候；树语只说不评分的句子。
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PHENOLOGIES, phenoIndexForPhase, phenoForPhase, phenoLabel, phenoProgress, treeWhisper, phenoCalendar,
} from '../src/content/phenology.js';

test('四候各三潮、无空档：回芽 1–3 / 润叶 4–6 / 垂露 7–9 / 眠根 10–12；长潮停在眠根', () => {
  assert.equal(PHENOLOGIES.length, 4);
  assert.deepEqual(PHENOLOGIES.map((p) => p.name), ['回芽候', '润叶候', '垂露候', '眠根候']);
  for (const p of PHENOLOGIES) {
    assert.equal(p.range[1] - p.range[0], 2);
    assert.ok(p.line && p.detail && p.whisper.length === 3 && p.color && p.glyph);
  }
  const expected = ['bud', 'bud', 'bud', 'leaf', 'leaf', 'leaf', 'dew', 'dew', 'dew', 'root', 'root', 'root'];
  for (let ph = 1; ph <= 12; ph++) assert.equal(phenoForPhase(ph).id, expected[ph - 1], `phase ${ph}`);
  assert.equal(phenoIndexForPhase(13), 3);
  assert.equal(phenoForPhase(13).id, 'root');
  assert.equal(phenoForPhase(24).id, 'root');
});

test('物候历与进度：current 唯一；第 13 潮后进度满', () => {
  for (let ph = 1; ph <= 13; ph++) {
    const cal = phenoCalendar(ph);
    assert.equal(cal.filter((p) => p.current).length, 1);
    assert.equal(cal.find((p) => p.current).id, phenoForPhase(ph).id);
  }
  assert.equal(phenoProgress(1, 0), 0);
  assert.ok(Math.abs(phenoProgress(2, 0) - 1 / 3) < 1e-9);
  assert.ok(Math.abs(phenoProgress(3, 0.5) - 5 / 6) < 1e-9);
  assert.equal(phenoProgress(13, 0.2), 1);
  assert.ok(phenoLabel(4).includes('润叶候'));
  assert.ok(phenoLabel(13).includes('长潮'));
});

test('听树：每候一句树语 + 下一句；不出现「奖励 / 数值 / 惩罚」；长潮有单独的一句', () => {
  for (let ph = 1; ph <= 12; ph++) {
    const w = treeWhisper({ phase: ph });
    assert.equal(w.pheno.id, phenoForPhase(ph).id);
    assert.equal(w.lines.length, 2);
    assert.ok(w.lines[0] && w.lines[1]);
    assert.ok(w.detail.length > 20);
    assert.ok(!/[+−]?\d+\s*(烛思|活页|卷贝|馆心|公信)/.test(w.lines.join('')), '树语不应承诺数值');
    assert.ok(!/(惩罚|扣|罚你)/.test(w.lines.join('')));
  }
  const long = treeWhisper({ phase: 14 });
  assert.ok(long.detail.includes('长潮'));
  assert.equal(long.pheno.id, 'root');
});
