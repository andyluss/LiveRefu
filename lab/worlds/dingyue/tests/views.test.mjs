// 模板渲染冒烟测试：用真实 state 渲染所有界面，找未定义字段 / 空输出 / 结构缺口。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as views from '../src/ui/views.js';
import {
  startCampaign, selectChoice, beginFactory, finishShift, proceedFromReport, endingForState,
  PHASE, getShift, getShiftModifiers,
} from '../src/sim/economy.js';
import { CODEX } from '../src/content/codex.js';
import { ENDINGS, END_META, ENDING_ORDER } from '../src/content/endings.js';
import { SHIFTS } from '../src/content/shifts.js';
import { MACHINES } from '../src/sim/constants.js';

const BAD = /\bundefined\b|\bNaN\b|\[object Object\]/;

function fullReportFor(choiceId = 's01_rule') {
  const s = startCampaign();
  selectChoice(s, choiceId); beginFactory(s);
  for (const l of getShift(s).order) s.factory.delivered[l.item] = l.qty;
  s.factory.elapsed = 61;
  finishShift(s);
  return s;
}

test('briefView：完整班前简报、三选一与关键数据', () => {
  let s = startCampaign();
  let html = views.briefView(s, { soundOn: true });
  assert.match(html, /第 1 班/); assert.match(html, /试车班/); assert.match(html, /暖廊试车件/);
  assert.match(html, /第 1 班 <span/); assert.match(html, /时局读数|时局 \/ CONDITIONS/);
  assert.match(html, /先选一种做法/); assert.match(html, /aria-disabled="true"/);
  assert.match(html, /冰晶/); assert.match(html, /钢锭/); assert.match(html, /本班酬金/);
  for (const c of SHIFTS[0].choices) assert.ok(html.includes(c.id));
  assert.ok(!BAD.test(html), 'brief 初始不应有 undefined/NaN');
  selectChoice(s, 's01_rule');
  html = views.briefView(s, { soundOn: false });
  assert.match(html, /签字接班 · 进车间/);
  assert.match(html, /is-selected/);
  assert.match(html, /声景 关/);
  assert.match(html, /基础 52 × 景气/);
  // 第 6 班：战时/馈电提示的投影
  s = startCampaign(); s.shiftIndex = 5; s.choiceId = null; s.shiftStart = { ...s };
  selectChoice(s, 's06_buy_power');
  html = views.briefView(s, { soundOn: true });
  assert.match(html, /停堆班/); assert.match(html, /馈电 −6 kW|本班馈电 \+6 kW/);
  assert.ok(!BAD.test(html));
});

test('reportView：足额与短交回执字段、账目与按钮', () => {
  const s = fullReportFor('s01_rule');
  let html = views.reportView(s, { soundOn: true });
  assert.match(html, /本班足额交单/); assert.match(html, /交班回执/); assert.match(html, /工单交付/);
  assert.match(html, /现金账/); assert.match(html, /时局读数/); assert.match(html, /本班净额/);
  assert.match(html, /接下一班/); assert.match(html, /余栗/); assert.match(html, /班后手记/);
  assert.ok(html.includes('+33 焦'), '应显示净额 +33 焦');
  assert.ok(!BAD.test(html));
  // 短交
  const t = startCampaign(); selectChoice(t, 's01_rule'); beginFactory(t);
  t.factory.delivered.ice = 5; t.factory.delivered.steel = 2;
  finishShift(t);
  html = views.reportView(t, { soundOn: false });
  assert.match(html, /本班短交回执/); assert.match(html, /短交违约金/); assert.match(html, /已交 50%/);
  assert.match(html, /声景 关/);
  assert.ok(!BAD.test(html));
  // 破产
  const b = startCampaign(); selectChoice(b, 's01_rule'); b.cash = 1; beginFactory(b); finishShift(b);
  html = views.reportView(b, { soundOn: true });
  assert.match(html, /炉火熄在账上/); assert.match(html, /面对熄炉/);
  assert.ok(!BAD.test(html));
});

test('endingView：八种结局都能渲染，含账本、后日谈、结局簿与操作', () => {
  for (const id of ENDING_ORDER) {
    const s = fullReportFor('s01_rule');
    s.phase = PHASE.ENDING; s.endingId = id;
    const e = ENDINGS[id];
    const html = views.endingView(s, { endingId: id, seenEndings: [id], soundOn: true });
    assert.ok(html.includes(e.title), `${id} 标题没渲染`);
    assert.ok(html.includes(e.en));
    assert.ok(html.includes('长班账本'));
    assert.ok(html.includes('他们后来'));
    for (const ep of e.epilogues) assert.ok(html.includes(ep.who), `${id} 缺 ${ep.who}`);
    assert.match(html, /再签一季/);
    assert.match(html, /翻厂志|翻开厂志/);
    assert.ok(html.includes('已记入结局簿：1 / 8'));
    assert.ok(!BAD.test(html), `${id} 渲染包含未定义占位`);
  }
  // 未解锁的显示 ？？？
  const s = fullReportFor('s01_rule');
  const html = views.endingView(s, { endingId: 'longshift', seenEndings: ['longshift', 'broke'], soundOn: true });
  assert.ok(html.includes('？？？'));
});

test('codexModalView：八栏 + 结局栏、搜索、锁定态与全部条目可渲染', () => {
  const seen = ['longshift', 'dusk'];
  let html = views.codexModalView({ seenEndings: seen });
  assert.match(html, /厂志/); assert.match(html, /76 条词条/); assert.match(html, /交班结局/);
  for (const sec of CODEX) assert.ok(html.includes(`data-section="${sec.id}"`), `缺栏目 ${sec.id}`);
  assert.ok(html.includes('data-section="endings"'));
  assert.match(html, /第七码头厂志/);
  let rendered = 0;
  for (const sec of CODEX) {
    for (const entry of sec.entries) {
      const h = views.codexModalView({ codexSection: sec.id, codexEntryId: entry.id, seenEndings: seen });
      assert.ok(h.includes(entry.title), `${sec.id}/${entry.id} 标题未渲染`);
      assert.ok(!BAD.test(h), `${sec.id}/${entry.id} 有 undefined/NaN`);
      rendered++;
    }
  }
  assert.equal(rendered, 76);
  // 搜索：命中 / 未命中
  html = views.codexModalView({ codexSection: 'rules', codexQuery: '焦钞', seenEndings: seen });
  assert.ok(html.includes('焦钞'));
  html = views.codexModalView({ codexSection: 'rules', codexQuery: 'zzzz-not-found', seenEndings: seen });
  assert.ok(html.includes('没翻到'));
  // 结局栏：锁定与解锁
  html = views.codexModalView({ codexSection: 'endings', codexEntryId: 'longshift', seenEndings: seen });
  assert.ok(html.includes(ENDINGS.longshift.title)); assert.ok(html.includes('他们后来'));
  html = views.codexModalView({ codexSection: 'endings', codexEntryId: 'wartime', seenEndings: seen });
  assert.ok(html.includes('？？？')); assert.ok(html.includes(END_META.wartime.hint));
  assert.ok(!BAD.test(html));
});

test('howModalView：规则、配方、操作、公式与结局提示齐全', () => {
  const html = views.howModalView({});
  assert.match(html, /班前须知/); assert.match(html, /一班的节拍/); assert.match(html, /一张图看懂流水线/);
  assert.match(html, /传送带怎么接/); assert.match(html, /时局怎么影响车间/); assert.match(html, /八种交班结局/);
  assert.match(html, /0\.92 \+ 0\.0008/); assert.match(html, /三签约/);
  for (const m of Object.keys(MACHINES)) assert.ok(html.includes(MACHINES[m].name), `须知缺设备 ${m}`);
  for (const id of ENDING_ORDER) assert.ok(html.includes(END_META[id].title), `须知缺结局 ${id}`);
  assert.ok(!BAD.test(html));
});

test('确认弹层 / 顶栏 / 班务台与建造栏：状态切换与转义', () => {
  const c = views.confirmModalView({ title: '交班？', bodyHtml: '<p>已交 <strong>2 / 4</strong> 件。</p>', confirmLabel: '交班', cancelLabel: '继续' });
  assert.match(c, /交班？/); assert.match(c, /2 \/ 4/); assert.match(c, /aria-modal="true"/);
  const s = startCampaign();
  let html = views.buildRailHtml(s, { tool: null });
  for (const id of ['icewell', 'sandwell', 'gaswell', 'cracker', 'arc', 'press', 'winder', 'mixer', 'assembler', 'belt', 'demolish']) assert.ok(html.includes(`data-tool="${id}"`), `建造栏缺 ${id}`);
  assert.ok(html.includes('data-tool="demolish"'));
  html = views.buildRailHtml(s, { tool: 'cracker' });
  assert.ok(html.includes('class="tool-btn is-selected" data-action="select-tool" data-tool="cracker"'));
  // 空车间提示
  html = views.opsPanelHtml(s, { tool: null, selected: null });
  assert.match(html, /班务台/); assert.match(html, /当前工单/); assert.match(html, /先装采集器/); assert.match(html, /开工/);
  assert.ok(!BAD.test(html));
  // 设备检查器
  selectChoice(s, 's01_rule'); beginFactory(s);
  s.factory.delivered.ice = 3;
  s.factory.cells[1 * 13 + 0].machine = { id: 'm1', type: 'icewell', x: 0, y: 1, input: {}, out: { type: 'ice', count: 2 }, outCount: 2, progress: 0.5 };
  html = views.opsPanelHtml(s, { tool: null, selected: { x: 0, y: 1 } });
  assert.match(html, /采冰井/); assert.match(html, /机器档案/); assert.match(html, /运转中/); assert.match(html, /拆除 · 返 9 焦/);
  // 传送带检查器
  s.factory.cells[1 * 13 + 1].belt = { dir: 0, item: { uid: 'u1', type: 'ice', p: 0.5 } };
  html = views.opsPanelHtml(s, { tool: null, selected: { x: 1, y: 1 } });
  assert.match(html, /传送带/); assert.match(html, /→ 东/); assert.match(html, /顺时针转向/); assert.match(html, /冰晶/);
  // 工具检查器
  html = views.opsPanelHtml(s, { tool: 'belt', selected: null });
  assert.match(html, /当前工具/); assert.match(html, /拖动铺设/); assert.match(html, /从机器旁或空地按住/);
  html = views.opsPanelHtml(s, { tool: 'demolish', selected: null });
  assert.match(html, /点击拆除/); assert.match(html, /返 <b>50%<\/b>/);
  assert.ok(!BAD.test(html));
  // 转义：标题里刻意放尖括号不应穿透
  const h = views.esc('<script>alert(1)</script>');
  assert.ok(h.includes('&lt;script&gt;'));
});

test('tileLabel 与 ending 判定键一致；全流程状态都能走模板', () => {
  let s = startCampaign();
  assert.equal(views.tileLabel(s, 0, 1), '冰晶矿点');
  assert.equal(views.tileLabel(s, 12, 4), '出货闸');
  assert.equal(views.tileLabel(s, 5, 5), '空地');
  for (let i = 0; i < SHIFTS.length; i++) {
    const ch = getShift(s).choices[0];
    assert.equal(selectChoice(s, ch.id).ok, true);
    assert.equal(beginFactory(s).ok, true);
    assert.ok(!BAD.test(views.opsPanelHtml(s, { tool: null, selected: null })));
    for (const l of getShift(s).order) s.factory.delivered[l.item] = l.qty;
    s.factory.elapsed = 60;
    const rep = finishShift(s);
    assert.ok(rep.ok);
    assert.ok(!BAD.test(views.reportView(s, { soundOn: true })));
    const p = proceedFromReport(s);
    if (p.ending) break;
  }
  assert.equal(s.phase, PHASE.ENDING);
  assert.ok(ENDING_ORDER.includes(endingForState(s)));
});

test('codexPatch：原地换页所需数据与整页视图一致，搜索 / 结局锁定态正确', () => {
  const seen = ['longshift'];
  const p1 = views.codexPatch({ seenEndings: seen, codexSection: 'rules', codexEntryId: 'three_sign' });
  assert.equal(p1.sectionId, 'rules');
  assert.equal(p1.entryId, 'three_sign');
  assert.equal(p1.listCount, 12);
  assert.equal(p1.listHtml.includes('data-entry-id="three_sign"'), true);
  assert.match(p1.listHtml, /codex-index-item is-active[^>]*data-entry-id="three_sign"/);
  assert.match(p1.articleHtml, /三签约/);
  assert.equal(p1.headingSmall, '76 条词条 · 1 / 8 种交班');
  assert.ok(!BAD.test(p1.listHtml + p1.articleHtml + p1.headingSmall));
  // 整页视图与 patch 使用同一个模型：初始打开后直接用 patch 更新，应得到同一正文
  const full = views.codexModalView({ seenEndings: seen, codexSection: 'rules', codexEntryId: 'three_sign' });
  assert.ok(full.includes(p1.articleHtml));
  assert.ok(full.includes('id="codex-heading-small"'));

  // 搜索：区间收窄；当前条目仍匹配则保留，不匹配则落到第一条结果
  const p2 = views.codexPatch({ seenEndings: seen, codexSection: 'rules', codexQuery: '焦钞' });
  assert.equal(p2.hasResults, true);
  assert.equal(p2.listCount, 2);
  assert.equal(p2.entryId, 'jiao_note');
  assert.match(p2.articleHtml, /一张写着/);
  const p3 = views.codexPatch({ seenEndings: seen, codexSection: 'rules', codexQuery: '三签约', codexEntryId: 'three_sign' });
  assert.equal(p3.entryId, 'three_sign');
  assert.equal(p3.hasResults, true);
  // 无结果
  const p4 = views.codexPatch({ seenEndings: seen, codexSection: 'rules', codexQuery: 'zzzz-not-found' });
  assert.equal(p4.hasResults, false);
  assert.equal(p4.listCount, 0);
  assert.equal(p4.entryId, null);
  assert.match(p4.listHtml, /没翻到/);
  assert.match(p4.articleHtml, /空页/);
  // 结局栏默认选第一条已解锁；没有解锁记录时选中的条目显示锁定页
  const p5 = views.codexPatch({ seenEndings: ['dusk', 'longshift'], codexSection: 'endings' });
  assert.equal(p5.entryId, 'longshift');
  assert.ok(p5.articleHtml.includes(ENDINGS.longshift.title));
  const p6 = views.codexPatch({ seenEndings: [], codexSection: 'endings', codexEntryId: 'longshift' });
  assert.equal(p6.entryId, 'longshift');
  assert.match(p6.articleHtml, /？？？/);
  assert.ok(!BAD.test(p1.listHtml + p2.articleHtml + p4.articleHtml + p5.articleHtml + p6.articleHtml));
});
