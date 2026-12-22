// 潮间带 · 听风滩：低潮时才露出来的滩地，五位非人邻居与两件潮水送来的小东西。
// 玩法原则：不捕捉、不投喂、不采集、不设完成度。只看、等、让路、轻轻帮一下。
// 手记存在 meta.shore.notes（跨季永久），本季观察/照护记录在 state.shoreLog。

import { DAY_PARTS } from './world.js';

export const SHORE_NAME = '听风滩';

/** 低潮 = 午潮、夜潮（与 DAY_PARTS 的 tide 同步；不新增时间系统）。 */
export function shorePart(phase) {
  const n = Math.max(1, Math.floor(Number(phase) || 1));
  return DAY_PARTS[((n - 1) % 4 + 4) % 4];
}
export function isLowTide(phase) {
  return shorePart(phase).tide === 'low';
}
export function shoreAvailable(item, phase) {
  if (!item || !isLowTide(phase)) return false;
  return (item.parts || ['noon', 'night']).includes(shorePart(phase).id);
}
export function shoreItemsAt(phase) {
  return SHORE_ITEMS.filter((it) => shoreAvailable(it, phase));
}
export function shorePartLabel(item, phase) {
  const part = shorePart(phase);
  if (item && (item.parts || []).length === 1 && item.parts[0] !== part.id) {
    return item.parts[0] === 'noon' ? '午潮低潮时常见' : '夜潮低潮时常见';
  }
  return item?.whenLabel || `${part.name} · 低潮`;
}

/**
 * 每个邻居 / 潮水送来的东西：
 *  - kind: 'neighbor' | 'find'（find 只有一页手记）
 *  - parts: 会在哪些低潮时段出现（'noon' | 'night'）
 *  - x / y: 在潮间带场景里的百分比位置（供纸面潮滩用）
 *  - notes: 1–2 页手记；第 1 页 = 第一眼，第 2 页 = 再看一会儿
 *  - care: 可选的「轻轻帮一下」；无奖励，只留一段回音
 */
export const SHORE_ITEMS = [
  {
    id: 'crab', kind: 'neighbor', name: '小钳', species: '招潮蟹', glyph: '钳', color: '#e58b64',
    parts: ['noon'], whenLabel: '午潮低潮 · 沙洞口', x: 27, y: 65,
    tagline: '住在沙洞口。一只螯特别大，走路横着，像在量这片滩有多宽。',
    notes: [
      {
        title: '把沙子堆成塔的先生',
        body: '你把脚步放轻。沙洞边的沙团动了动，一只小螯先举起来，像在朝潮水打招呼——然后它才探出半个身子，横着走了两步，又回去把沙团堆高了一点。它没有看你。它只是按自己的办法，把家修好。',
      },
      {
        title: '一只螯的认真',
        body: '它把一颗小卵石拨到洞口，用那只大螯推了推，推不动，就换了个方向；再推不动，又换回来。你忽然明白，它不是在等你帮忙；它只是在做一个很长的下午该做的事。潮水涨起来之前，它大概能把这截沙墙修到刚好挡住风。',
      },
    ],
    care: {
      label: '把挡在洞口的那片枯叶挪开',
      after: '枯叶被挪到了礁石背后。小钳从洞里探出半个身子，抖了抖大螯，又缩回去，继续堆它的沙塔。它没有道谢，但洞口现在亮了些。',
    },
  },
  {
    id: 'barnacle', kind: 'neighbor', name: '白扣', species: '藤壶', glyph: '扣', color: '#8ba9a3',
    parts: ['noon', 'night'], whenLabel: '低潮 · 礁石背阴面', x: 58, y: 46,
    tagline: '一小簇贴在礁石背阴面。壳上有一圈一圈的纹，像被潮水数过很多遍。',
    notes: [
      {
        title: '只在有浪的时候开口',
        body: '它们紧闭着，像几枚小小的白扣子，把一整片海缝在礁石上。你蹲了很久，潮水才漫到它们脚下；第一道浪扑上来时，壳缝里探出细细的羽状触须，在光里轻轻一颤，又收回去。原来它们不是不动，只是在等一个值得张开的时刻。',
      },
      {
        title: '把浪数过很多遍的人',
        body: '浪退回去，它们又合上了。潮水一天来两回，它们就一天开两回；潮水不来，它们就关着门，把海含在壳里。你忽然觉得，「等」也不是空白——等本身，是把日子过下去的一种本事。你没有碰它们。它们把壳缝留给了下一道浪。',
      },
    ],
  },
  {
    id: 'anemone', kind: 'neighbor', name: '红碗', species: '海葵', glyph: '碗', color: '#e69398',
    parts: ['noon'], whenLabel: '午潮低潮 · 潮池边', x: 42, y: 78,
    tagline: '潮池边的一只海葵。触手一开一合，像一只盛着海水的小碗。',
    notes: [
      {
        title: '一开一合，像在数潮',
        body: '午后斜过来的光落在潮池上，红碗把触手慢慢张开，像一把撑在水里的小伞。一只小虾游过，触手轻轻一卷，又松开。你看不出它是在吃饭还是在发呆。潮池很小，却也够放下一整个下午的耐心。',
      },
      {
        title: '盛过一小片海的碗',
        body: '风把一片旧瓶片吹进潮池，阳光被它折成一块刺眼的白，正落在红碗身上。它缩了一下，触手都收了。你忽然更愿意承认：它也会不舒服。海葵不会告诉你它的感受，但你看见了那一下收缩——于是你决定做点什么，或者只是下次来的时候，记得把瓶片带走。',
      },
    ],
    care: {
      label: '把旧瓶片挪开，替它挡一挡斜光',
      after: '你把旧瓶片挪到礁石背后。过了一会儿，红碗的触手又慢慢打开了，先是一根，再是三五根，像有人把一扇小窗重新推开。',
    },
  },
  {
    id: 'bird', kind: 'neighbor', name: '灰弦', species: '迁徙的候鸟', glyph: '弦', color: '#7d96a9',
    parts: ['night'], whenLabel: '夜潮低潮 · 浅水滩', x: 73, y: 30,
    tagline: '迁徙途中停下来的候鸟。细长的腿，灰白的羽，叫起来像一根被风拨动的弦。',
    notes: [
      {
        title: '夜里的第二位听众',
        body: '它站在浅水里，很久才低头啄一下，又抬头听一会儿风。你走近一步，它没有飞，只是把脖子伸长了，警觉地看你。你停下，它才继续在滩上慢慢走，留下一串很浅的三趾印。夜里很安静，安静得能听见它踩水的轻响。',
      },
      {
        title: '借一片滩，歇一程',
        body: '它不属于听风滩：只是路过，歇一歇脚，明天或者后天，等风对了就会继续往南。你忽然舍不得，又觉得这样最好——它不是谁的，它只是经过。你能做的，是站远一点，让这片滩今晚别被踩乱。',
      },
    ],
  },
  {
    id: 'ray', kind: 'neighbor', name: '小页', species: '幼年页鲼', glyph: '页', color: '#65c6c2',
    parts: ['night'], whenLabel: '夜潮低潮 · 潮池的浅水边', x: 82, y: 69,
    tagline: '一只被退潮留在浅水里的幼年页鲼。两片鳍像翻开的书页，薄得透光。',
    notes: [
      {
        title: '翻回下一页的那一声',
        body: '它躺在潮池的浅水里，一侧的鳍露在水面外，轻轻扑了一下。你想起岛上的老人说过：页鲼的鳍晒久了会发脆，像纸。它大概是在等潮水自己回来，或者是迷了路。你蹲下来，影子落在它身上，它的鳍不扑了，只是轻轻颤着。',
      },
      {
        title: '它滑回水里的时候',
        body: '你用一片阔叶铺了一道浅浅的水路，它顺着叶脉滑回浅水，鳍尖划开水面，发出很轻的一声，像有人翻过了一页。它没有回头。你却在原地站了一会儿，听见潮水在很远的地方慢慢地、慢慢地靠近。',
      },
    ],
    care: {
      label: '把阔叶铺成一条浅水的小路，引它回潮',
      after: '小页顺着叶脉滑进了浅水。水面上荡开一圈很轻的纹，像有人翻过了一页。过了一会儿，它已经游到你看不太清的暗处去了。',
    },
  },
  {
    id: 'wetpage', kind: 'find', name: '潮水送来的湿页', species: '被泡皱的旧活页', glyph: '笺', color: '#d3b678',
    parts: ['noon', 'night'], whenLabel: '低潮 · 石缝与水线之间', x: 52, y: 84,
    tagline: '一张被潮水泡皱的旧活页，字迹洇开了一半。',
    notes: [
      {
        title: '没写完的一页',
        body: '纸页吸饱了水，边角卷起来，像一只合拢的贝壳。你把它托在掌心，能认出几行褪色的字：「……潮退后第一个时辰……石缝里会有小东西醒来。」后半页被水洇开了，只留下一个句号。你没有把它带走；你把它压在一块干净的石头下，等它晾干。',
      },
    ],
  },
  {
    id: 'seaglass', kind: 'find', name: '磨圆的海玻璃', species: '有人遗落、被海磨圆的旧物', glyph: '璃', color: '#9ed6c6',
    parts: ['noon'], whenLabel: '午潮低潮 · 沙与细砾之间', x: 14, y: 83,
    tagline: '一小块被浪磨得温润的旧玻璃，青绿色，像一颗还没熟透的果子。',
    notes: [
      {
        title: '海替谁收好了棱角',
        body: '它原本大概是一只瓶子、一块灯罩，或者别的东西。碎掉以后，海把它卷走，磨了很久，把每一道扎手的边都磨圆了，才放回滩上。你把它对着光举起来：里面有一小片青绿的天。你又把它放回原处——这大概是海替谁收好的一件旧东西。',
      },
    ],
  },
];

export const SHORE_BY_ID = Object.fromEntries(SHORE_ITEMS.map((it) => [it.id, it]));

/** 把每页手记展开为带 id / itemId 的列表（供图志、跨季记录、测试使用）。 */
export const SHORE_NOTES = SHORE_ITEMS.flatMap((it) => (it.notes || []).map((nt, i) => ({
  id: `${it.id}-${i + 1}`, itemId: it.id, order: i + 1, kind: it.kind,
  itemName: it.name, species: it.species, glyph: it.glyph, color: it.color,
  title: nt.title, body: nt.body,
})));
export const SHORE_NOTE_BY_ID = Object.fromEntries(SHORE_NOTES.map((n) => [n.id, n]));
export const SHORE_NOTE_IDS = SHORE_NOTES.map((n) => n.id);

export function noteIdFor(itemId, stage) { return `${itemId}-${stage}`; }
export function maxObserveStage(item) { return item ? Math.max(1, (item.notes || []).length) : 1; }

/** 本季已观察 / 照护记录（只读，不修改）。 */
export function shoreLogOf(state) {
  const l = state?.shoreLog;
  return {
    observed: (l && typeof l.observed === 'object' && l.observed) || {},
    cared: (l && typeof l.cared === 'object' && l.cared) || {},
  };
}
/** 已解锁手记 id 集合 = meta.shore.notes ∪ 本季观察进度。 */
export function unlockedShoreNoteIds(meta, state) {
  const out = new Set();
  const all = meta?.shore?.notes;
  if (Array.isArray(all)) for (const id of all) if (SHORE_NOTE_BY_ID[id]) out.add(id);
  const log = shoreLogOf(state);
  for (const [itemId, stage] of Object.entries(log.observed)) {
    const it = SHORE_BY_ID[itemId];
    if (!it) continue;
    for (let i = 1; i <= Math.min(Number(stage) || 0, (it.notes || []).length); i++) out.add(noteIdFor(itemId, i));
  }
  return out;
}

/** 每个邻居第一眼会得的烛思（每季最多 5 位，无其它货币）。 */
export function shoreRewardFor(item) { return item && item.kind === 'neighbor' ? 1 : 0; }
