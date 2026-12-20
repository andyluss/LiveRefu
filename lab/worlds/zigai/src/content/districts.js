// 夜港的六个据点：玩家归灯站 + 五个可争夺街区。位置在 map.js；归属/血量在 state.districts。

export const DISTRICTS = {
  homelamp: {
    id: 'homelamp',
    name: '归灯站',
    en: 'HOMELAMP STATION',
    faction: 'player',
    kicker: '夜港 · 灰湾',
    tagline: '所有灯都从这儿借火。',
    lore: '灰湾盆地边缘的一座旧中继塔，塔顶的灯在断灯夜之后只亮了半边。前执灯人陆烬留下的半本《夜账》还压在控制台的玻璃板下，纸边被灯油浸成了半透明。',
    effectText: '灯网中枢 · 失守即长夜',
  },
  deepwell: {
    id: 'deepwell',
    name: '深井塔',
    en: 'DEEPWELL SPIRE',
    faction: 'vein',
    kicker: '夜港北坡 · 矿盟',
    tagline: '夜港最老的井架，像一根钉子。',
    lore: '井架比夜港本身还老，塔身上有三十七道补丁，据说每一道都对应一次没能上来的班。霍砚的办公室在第八层，窗外永远能看见挥冰井的白汽。',
    effectText: '接管后：堇晶产出 +20% · 获得堇晶井图纸',
  },
  nightstreet: {
    id: 'nightstreet',
    name: '不夜街',
    en: 'NIGHTSTREET',
    faction: 'neon',
    kicker: '夜港东南 · 商会',
    tagline: '一条永远亮着的街，灯牌比屋顶多。',
    lore: '从「七尾」的梦盐吧到地下义体秀场，不夜街把长夜做成了一门生意。这里的摊主交两份租金：一份给商会，一份给巡逻队。两份都不写收据。',
    effectText: '接管后：夜市价差再减半 · 灯币 +0.35/秒',
  },
  falconpost: {
    id: 'falconpost',
    name: '灰隼营',
    en: 'FALCON BARRACKS',
    faction: 'falcon',
    kicker: '夜港东北 · 灰隼',
    tagline: '旧环防营房，铁门上的隼徽换了三次漆。',
    lore: '营房建在旧 shuttle 库上，门口那排铁凳常年坐着等活的外协队员。岑隼把最不听话的一队留在身边，也把最赚钱的清街单留给自己。',
    effectText: '接管后：作战单位攻击 +20%',
  },
  machineyard: {
    id: 'machineyard',
    name: '机工坞',
    en: 'MACHINE YARD',
    faction: 'machine',
    kicker: '夜港南沿 · 机工',
    tagline: '夜里听得见上万颗螺丝在哼歌。',
    lore: '这里原本是义体回收站，后来成了机工社的坞。墙上的编号早就被白漆盖掉，新写的名字是工友们自己起的：阿织、长庚、半盏、没电。',
    effectText: '接管后：算力产出 +25%',
  },
  auditpost: {
    id: 'auditpost',
    name: '六署稽核哨',
    en: 'AUDIT WATCH',
    faction: 'authority',
    kicker: '夜港北原 · 六署',
    tagline: '白塔俯瞰盆地；所有账本最后都要从这儿过一遍。',
    lore: '白塔上只有一扇朝南的窗，正对归灯站。督察专员白珩每天傍晚在窗前站十分钟，像是在确认夜港还亮着，也像是在数还有几盏灯没交费。',
    effectText: '接管后：商约与采办报酬 +20% · 审计伤害减半',
  },
};

export const CONTESTED_DISTRICTS = ['deepwell', 'auditpost', 'falconpost', 'nightstreet', 'machineyard'];

export const DISTRICT_OWNER_COLOR = {
  player: '#7bf5df',
  vein: '#f0b35e',
  neon: '#ff5fa2',
  falcon: '#8fb4e6',
  machine: '#74efc0',
  authority: '#e4e9ff',
  neutral: '#84788e',
};

export const DISTRICT_BONUS = {
  deepwell: { label: '深井余脉', effect: '堇晶产出 +20%' },
  nightstreet: { label: '长夜流水', effect: '夜市价差再减半 · 灯币 +0.35/秒' },
  falconpost: { label: '隼群操典', effect: '作战单位攻击 +20%' },
  machineyard: { label: '机工共享算力', effect: '算力产出 +25%' },
  auditpost: { label: '盖章的通行证', effect: '商约与采办报酬 +20% · 审计伤害减半' },
};

