// 夜港盆地 · 14×10 六边格战术地图
// 地形：p=紫褐 tholin 原野，b=盐霜盆地，c=撞击坑群，r=冰脊（不可通行），w=甲烷湖（不可通行），x=堇晶露头
// odd-r offset：奇数行向右半格。

export const MAP = {
  id: 'nightport',
  name: '夜港盆地',
  en: 'NIGHTPORT BASIN',
  cols: 14,
  rows: 10,
  hexSize: 1,
  // 0 行在最北（画面上方），9 行在南。
  terrain: [
    'rrpppwpppwrppp',
    'rpppppbbppppwp',
    'ppppwwpppppppp',
    'ppppwwppxppppp',
    'ppppbpppccpppw',
    'ppppbpppccppww',
    'pppbbppccccpww',
    'pppppccccppppp',
    'pppppcccppppbp',
    'ppppppbppppppp',
  ],
  // 玩家起始与资源点
  home: { c: 3, r: 6, id: 'homelamp', name: '归灯站' },
  start: {
    buildings: [
      { type: 'ice_rig', c: 3, r: 5 },
      { type: 'power', c: 4, r: 6 },
      { type: 'garrison', c: 2, r: 6 },
    ],
    units: [
      { type: 'patrol', c: 4, r: 7 },
      { type: 'patrol', c: 2, r: 7 },
      { type: 'patrol', c: 1, r: 6 },
      { type: 'drone', c: 4, r: 5 },
      { type: 'worker', c: 3, r: 7 },
      { type: 'worker', c: 2, r: 5 },
    ],
  },
  // 五个可争夺街区（归灯站另计，是玩家枢核）
  districts: {
    deepwell: { c: 1, r: 1, name: '深井塔', en: 'DEEPWELL SPIRE', faction: 'vein' },
    auditpost: { c: 7, r: 1, name: '六署稽核哨', en: 'AUDIT WATCH', faction: 'authority' },
    falconpost: { c: 11, r: 2, name: '灰隼营', en: 'FALCON BARRACKS', faction: 'falcon' },
    nightstreet: { c: 11, r: 7, name: '不夜街', en: 'NIGHTSTREET', faction: 'neon' },
    machineyard: { c: 8, r: 9, name: '机工坞', en: 'MACHINE YARD', faction: 'machine' },
  },
  nodes: [
    // 冰晶
    { c: 3, r: 5, kind: 'ice', yield: 1.0 },
    { c: 1, r: 7, kind: 'ice', yield: 0.9 },
    { c: 5, r: 4, kind: 'ice', yield: 0.9 },
    { c: 8, r: 3, kind: 'ice', yield: 1.0 },
    { c: 12, r: 4, kind: 'ice', yield: 0.9 },
    { c: 5, r: 9, kind: 'ice', yield: 1.0 },
    { c: 9, r: 9, kind: 'ice', yield: 0.9 },
    // 堇晶
    { c: 1, r: 4, kind: 'ore', yield: 0.9 },
    { c: 2, r: 8, kind: 'ore', yield: 1.0 },
    { c: 6, r: 4, kind: 'ore', yield: 0.9 },
    { c: 9, r: 2, kind: 'ore', yield: 1.0 },
    { c: 12, r: 8, kind: 'ore', yield: 1.0 },
    { c: 8, r: 6, kind: 'ore', yield: 0.85 },
    // 氦三
    { c: 3, r: 3, kind: 'he3', yield: 1.0 },
    { c: 11, r: 0, kind: 'he3', yield: 0.9 },
    { c: 10, r: 5, kind: 'he3', yield: 1.0 },
    { c: 6, r: 7, kind: 'he3', yield: 0.95 },
    { c: 1, r: 9, kind: 'he3', yield: 0.9 },
    { c: 12, r: 9, kind: 'he3', yield: 0.95 },
  ],
  // 纯装饰地标（不占格、不影响通行）
  landmarks: [
    { kind: 'crystal', c: 0, r: 5, size: 1.0 },
    { kind: 'crystal', c: 13, r: 6, size: 1.25 },
    { kind: 'crystal', c: 6, r: 9, size: 0.85 },
    { kind: 'crystal', c: 9, r: 4, size: 0.8 },
    { kind: 'vent', c: 1, r: 1, size: 0.9 },
    { kind: 'vent', c: 8, r: 8, size: 1.0 },
    { kind: 'vent', c: 0, r: 8, size: 0.8 },
    { kind: 'wreck', c: 3, r: 0, size: 0.8 },
    { kind: 'wreck', c: 10, r: 8, size: 0.75 },
    { kind: 'wreck', c: 5, r: 2, size: 0.65 },
    { kind: 'shrine', c: 12, r: 3, size: 0.75 },
    { kind: 'shrine', c: 4, r: 8, size: 0.7 },
  ],
  // 敌人巡逻/生成边缘
  edges: [
    { c: 0, r: 9 }, { c: 13, r: 7 }, { c: 12, r: 0 }, { c: 0, r: 3 },
  ],
};

export function tileAt(c, r) {
  if (c < 0 || r < 0 || c >= MAP.cols || r >= MAP.rows) return null;
  return MAP.terrain[r][c];
}

export function nodeAt(c, r) {
  return MAP.nodes.find((n) => n.c === c && n.r === r) || null;
}

export function landmarkAt(c, r) {
  return MAP.landmarks.find((n) => n.c === c && n.r === r) || null;
}
