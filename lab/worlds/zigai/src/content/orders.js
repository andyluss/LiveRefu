// 「环务令」：不靠建造与战斗的六种政治/舆论手段。cooldown 为实时秒。
// 效果键与事件一致：res / trust / meters / flags。

export const ORDER_CHANNELS = {
  net: { id: 'net', name: '镜域', glyph: '镜', color: '#ff7bb5' },
  street: { id: 'street', name: '街面', glyph: '街', color: '#ffd37c' },
  shadow: { id: 'shadow', name: '暗账', glyph: '暗', color: '#ab9ae0' },
};

export const ORDERS = [
  {
    id: 'feed_net',
    name: '投放声量',
    en: 'SIGNAL BUY',
    channel: 'net',
    glyph: '声',
    cost: { lumen: 28 },
    cooldown: 24,
    desc: '买下三页夜航热搜，把今晚的坏消息埋到灯牌后面。别买太狠，镜域闻得出铜味。',
    effectText: '镜域舆情 +6 · 霓虹信任 +2 · 六署信任 −1',
    effects: { meters: { net: 6 }, trust: { neon: 2, authority: -1 } },
  },
  {
    id: 'night_show',
    name: '夜市义演',
    en: 'NIGHT BENEFIT',
    channel: 'net',
    glyph: '演',
    cost: { lumen: 22 },
    cooldown: 28,
    desc: '在不夜街搭一台露天义演：灯牌免费亮到后半夜，摊主、机工、下夜班的巡逻队都能来站一会儿。',
    effectText: '镜域舆情 +4 · 街面灯势 +4 · 霓虹信任 +3 · 机工信任 +1',
    effects: { meters: { net: 4, street: 4 }, trust: { neon: 3, machine: 1 } },
  },
  {
    id: 'night_patrol',
    name: '夜巡亮灯',
    en: 'KEEP THE LAMPS ON',
    channel: 'street',
    glyph: '巡',
    cost: { lumen: 24 },
    cooldown: 24,
    desc: '给街面巡逻队加派一班岗：灯多亮一刻，巷子里就少一桩说不清的事。灰隼喜欢这种单子。',
    effectText: '街面灯势 +7 · 灰隼信任 +2 · 六署信任 +1 · 机工信任 −1',
    effects: { meters: { street: 7 }, trust: { falcon: 2, authority: 1, machine: -1 } },
  },
  {
    id: 'register_synth',
    name: '机籍登记',
    en: 'SYNTH REGISTRY',
    channel: 'net',
    glyph: '籍',
    cost: { lumen: 28, compute: 8 },
    cooldown: 30,
    desc: '给一批没有名字的机工补上「机籍」：一张证，换一份不被拆走的明天。六署会说这不合规程。',
    effectText: '机工信任 +5 · 六署信任 −2 · 镜域舆情 +3 · 街面灯势 +1',
    effects: { meters: { net: 3, street: 1 }, trust: { machine: 5, authority: -2 } },
  },
  {
    id: 'kickback',
    name: '暗账打点',
    en: 'ENVELOPE PROTOCOL',
    channel: 'shadow',
    glyph: '暗',
    cost: { lumen: 45 },
    cooldown: 30,
    desc: '把一只信封塞进稽核哨的门缝，换一张写着「已阅」的回执。暗账记下的不是钱，是以后有人替你说话的理由。',
    effectText: '暗账 +9 · 六署信任 +4 · 灰隼信任 +2 · 街面灯势 +1',
    effects: { meters: { leverage: 9, street: 1 }, trust: { authority: 4, falcon: 2 } },
  },
  {
    id: 'clear_street',
    name: '清街行动',
    en: 'SWEEP THE STREET',
    channel: 'street',
    glyph: '清',
    cost: { lumen: 36 },
    cooldown: 34,
    desc: '让灰隼把宵禁线推过夜市口。街面会安静，镜域会炸锅，机工坞会记你一笔。',
    effectText: '街面灯势 +9 · 暗账 +5 · 灰隼信任 +4 · 六署信任 +2 · 镜域舆情 −5 · 机工信任 −6 · 霓虹信任 −3',
    effects: {
      meters: { street: 9, net: -5, leverage: 5 },
      trust: { falcon: 4, authority: 2, machine: -6, neon: -3 },
    },
  },
];

export const ORDER_BY_ID = Object.fromEntries(ORDERS.map((o) => [o.id, o]));
