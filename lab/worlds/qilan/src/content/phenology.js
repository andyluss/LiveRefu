// 潮心树四季 · 物候（v1.2 第一件）：12 潮分四候，每候三潮。
// 只提供「物候历 / 树语 / 3D 叶色」的叙事与气氛；不改任何产出数值，也不惩罚玩家。

export const PHENOLOGIES = [
  {
    id: 'bud', name: '回芽候', en: 'BUDDING TIDE', glyph: '芽', range: [1, 3], color: '#a8d479',
    label: '第 1–3 潮',
    line: '潮心树抽出第一层新芽。嫩绿里带一点黄，像一笔还没落稳的横。',
    detail: '新芽像刚从梦里伸出来的手，先摸一摸风，再慢慢把叶子打开。这一候，树把去年攒下的力气，都用来长三片新叶。',
    whisper: ['你听。根在伸懒腰。', '新芽像一笔还没落稳的横，先别催它。', '潮水一来，嫩叶先学会的不是站稳，是弯腰。'],
  },
  {
    id: 'leaf', name: '润叶候', en: 'LEAF TIDE', glyph: '叶', range: [4, 6], color: '#58b985',
    label: '第 4–6 潮',
    line: '叶子长满了，光从叶缝里漏下来，落在账本上也是一小块一小块的。',
    detail: '树冠像被潮水洗过一遍的绿玻璃。坐在树下的石阶上，能听见每一片叶子各自的心跳——它们并不齐，却刚好合在一起。',
    whisper: ['叶子把光筛成小块，落在你的账本上。', '风从南边来，整棵树往北边想了一会儿。', '听：叶脉里走着的，是去年的雨。'],
  },
  {
    id: 'dew', name: '垂露候', en: 'DEW TIDE', glyph: '露', range: [7, 9], color: '#e0b969',
    label: '第 7–9 潮',
    line: '树冠开始垂露，一粒一粒的光从叶尖滴下来。',
    detail: '露水在叶尖停很久才舍得落。落到土里，会把根上的旧泥洗掉一层；落到页灯上，灯就亮得比平日久一点。账本开始紧了，树也像在替谁省着光。',
    whisper: ['一滴露从叶尖落下来，正好接住你说了一半的话。', '别急着擦掉叶子上的水；那是树在看你。', '灯油贵了，叶子却还愿意把光分给过路的人。'],
  },
  {
    id: 'root', name: '眠根候', en: 'ROOT TIDE', glyph: '根', range: [10, 12], color: '#5f8f88',
    label: '第 10–12 潮',
    line: '叶子慢慢收声，树把光收进根里。不是凋零，是准备睡一场很长的觉。',
    detail: '树冠的颜色沉下来，像把一本读了一季的书合上。风过时，叶子不再喧闹，只把光一点点递回根里。眠根候不催谁；该收的账、该读的卷、该告别的人，都慢慢来。',
    whisper: ['叶子在收声。根在往下，安静地长。', '一棵树睡觉的时候，也在替整座岛醒着。', '别怕它掉叶子；它只是把光存进了明年。'],
  },
];

export const PHENO_BY_ID = Object.fromEntries(PHENOLOGIES.map((p) => [p.id, p]));

/** phase → 0..3 的候序；第 13 潮起的长潮停在「眠根候」。 */
export function phenoIndexForPhase(phase) {
  const p = Math.max(1, Math.floor(Number(phase) || 1));
  return Math.min(PHENOLOGIES.length - 1, Math.floor((p - 1) / 3));
}
export function phenoForPhase(phase) { return PHENOLOGIES[phenoIndexForPhase(phase)]; }

/** 显示用的「第 X 潮 · 某候」；长潮标注出来。 */
export function phenoLabel(phase) {
  const p = phenoForPhase(phase);
  return `第 ${Math.min(12, Math.max(1, Math.floor(Number(phase) || 1)))} 潮 · ${p.name}${Number(phase) > 12 ? '（长潮）' : ''}`;
}

/** 本候内的进度 0..1（与 phaseT 一起给 UI 用）。 */
export function phenoProgress(phase, phaseT = 0) {
  const p = Math.max(1, Number(phase) || 1);
  if (p > 12) return 1;
  const i = phenoIndexForPhase(p);
  const start = i * 3 + 1;
  return Math.max(0, Math.min(1, (p - start + Math.max(0, Math.min(1, Number(phaseT) || 0))) / 3));
}

/** 这一次「听树」会听见的话：当前候 3 句里按潮数取一句，再加一句本候的描写。 */
export function treeWhisper(state) {
  const phase = state?.phase || 1;
  const p = phenoForPhase(phase);
  const idx = ((Math.max(1, Math.floor(phase)) - 1) % p.whisper.length + p.whisper.length) % p.whisper.length;
  const lines = [p.whisper[idx], p.whisper[(idx + 1) % p.whisper.length]];
  const long = Number(phase) > 12;
  return {
    pheno: p,
    lines,
    detail: long ? '长潮里，树把耳朵贴在根上，听很久以前的水声。它不催你收灯；你想坐多久，就坐多久。' : p.detail,
    label: phenoLabel(phase),
  };
}

/** 四候平铺（案头物候历 / 听树弹层用）。 */
export function phenoCalendar(phase) {
  const cur = phenoForPhase(phase);
  return PHENOLOGIES.map((p) => ({ ...p, current: p.id === cur.id }));
}
