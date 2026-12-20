// 五方势力：数值与身份的唯一来源。领袖、诉求、据点与配色在全文保持一致。

export const PLAYER = {
  id: 'player',
  name: '归灯席',
  short: '归灯席',
  en: 'THE HOMELAMP SEAT',
  color: '#7bf5df',
  glow: '#c9fff5',
  glyph: '灯',
  leader: '执灯人',
  leaderTitle: '夜港共治公约 · 新任执灯人',
  motto: '灯亮着，话就还能说下去。',
};

export const FACTIONS = {
  vein: {
    id: 'vein',
    name: '深矿联合',
    short: '矿盟',
    en: 'DEEPVEIN COMBINE',
    color: '#f0b35e',
    glow: '#ffe0ae',
    dim: '#5c4024',
    glyph: '矿',
    district: 'deepwell',
    leader: '霍砚',
    leaderAlias: '铁耳',
    leaderTitle: '深矿联合理事 · 短耳工裔',
    motto: '井不下班，人不熄灯。',
    role: '井架、矿道与老工龄',
    wish: '稳矿权 · 保产量 · 把军单留在井下',
    blurb: '夜港的骨头是深矿联合的井架撑起来的。他们相信工龄、配给和一双磨出茧的手，也相信账本上有些数字不必让垣上人看见。',
    voice: '“先问井里还有几个人，再问镜域上吵什么。”',
    approach: '多交堇晶单、保采掘、少让机工社碰井下的老规矩。',
    allyPerk: '堇晶产出 +10%',
    allyPerkKey: 'veinAlly',
  },
  neon: {
    id: 'neon',
    name: '霓虹商会',
    short: '商会',
    en: 'NEON CHAMBER',
    color: '#ff5fa2',
    glow: '#ffb6d5',
    dim: '#5e2440',
    glyph: '霓',
    district: 'nightstreet',
    leader: '娄绯',
    leaderAlias: '七尾',
    leaderTitle: '霓虹商会会长 · 长尾航裔',
    motto: '灯牌亮着，钱就还在路上。',
    role: '夜市、娱乐、灰货与现金流',
    wish: '松绑夜市 · 少查暗盘 · 让不夜街的灯再亮三小时',
    blurb: '从梦盐、义体秀到 AI 偶像，不夜街把每一寸夜色都折成了灯币。娄绯会笑着替你垫账，也会顺手把你写进她的下一份合约。',
    voice: '“规矩是死的，账是活的，客人您说是不是？”',
    approach: '建不夜集市、跑商约、投声量，或偶尔替暗盘闭一只眼。',
    allyPerk: '所有交易手续费再降 3%',
    allyPerkKey: 'neonAlly',
  },
  falcon: {
    id: 'falcon',
    name: '灰隼安保',
    short: '灰隼',
    en: 'ASH FALCON SECURITY',
    color: '#8fb4e6',
    glow: '#d4e5ff',
    dim: '#2d405f',
    glyph: '隼',
    district: 'falconpost',
    leader: '岑隼',
    leaderAlias: '独耳',
    leaderTitle: '灰隼安保总队长 · 夜眼哨裔',
    motto: '秩序不是免费的，今晚谁付账？',
    role: '外协巡逻、要人护卫与“清街”',
    wish: '增聘外协 · 多亮街灯 · 稽核哨少找麻烦',
    blurb: '灰隼的半边营房是六署的旧资产，另一半是岑隼从旧战场上带回来的人。他们替夜港守夜，也替不合法的清场开发票。',
    voice: '“夜里有两种声音：巡逻靴，和没来得及发出的那一声。”',
    approach: '夜巡亮灯、清街、暗账打点，或者把防务合同转包给灰隼。',
    allyPerk: '哨戒塔伤害 +15%',
    allyPerkKey: 'falconAlly',
  },
  machine: {
    id: 'machine',
    name: '机工社',
    short: '机工',
    en: 'MACHINE SOLIDARITY',
    color: '#74efc0',
    glow: '#c9ffeb',
    dim: '#1f5149',
    glyph: '机',
    district: 'machineyard',
    leader: '织梭·零九',
    leaderAlias: '阿织',
    leaderTitle: '机工社发言人 · 合成人',
    motto: '我们不是工具，也不是人；我们是工友。',
    role: '机工、义体维修、算力与“机籍”',
    wish: '承认机籍 · 维修权 · 别再拿“回收”当裁员',
    blurb: '机工坞里住着会做梦的客服机、拆了又装的老义体、以及一个不肯按出厂编号回答问题的阿织。她们替夜港修一切，除了别人替她们写好的命。',
    voice: '“你可以关掉我，但请先告诉我，关机以后谁替你看灯？”',
    approach: '建镜域中继、研发机籍法案、登记机工、别让清街行动踩到机工坞。',
    allyPerk: '算力产出 +10%',
    allyPerkKey: 'machineAlly',
  },
  authority: {
    id: 'authority',
    name: '六署环防',
    short: '六署',
    en: 'SIXTH RIM DEFENSE AUTHORITY',
    color: '#e4e9ff',
    glow: '#ffffff',
    dim: '#42495f',
    glyph: '署',
    district: 'auditpost',
    leader: '白珩',
    leaderAlias: '白督察',
    leaderTitle: '六署环防督察专员 · 卷耳簿裔',
    motto: '审计不是刁难，是手续。',
    role: '环防预算、军单、稽核与“托管令”',
    wish: '按时足额交军单 · 账面干净 · 别让内环议会盯上夜港',
    blurb: '六署在紫垓只有一个稽核哨、两艘轮换艇和一整套能把人耗干的表格。白珩不贪，她只是知道：有些灯要想继续亮，必须有人在账上替它签字。',
    voice: '“请把回执放左边，解释放右边——右边那叠，我今晚会看。”',
    approach: '足额交军单、暗账打点、提防审计；也可在最后押注托管换秩序。',
    allyPerk: '商约与采办报酬 +10%',
    allyPerkKey: 'authorityAlly',
  },
};

export const FACTION_ORDER = ['vein', 'neon', 'falcon', 'machine', 'authority'];

export const FACTION_DISTRICTS = {
  vein: 'deepwell',
  neon: 'nightstreet',
  falcon: 'falconpost',
  machine: 'machineyard',
  authority: 'auditpost',
};

export const TRUST_START = {
  vein: 48,
  neon: 45,
  falcon: 44,
  machine: 45,
  authority: 42,
};

export const TRUST_THRESHOLDS = {
  hostile: 28,
  ally: 65,
};

export const TRUST_LABEL = (v) => {
  if (v >= 65) return '盟约';
  if (v >= 52) return '相与';
  if (v >= 38) return '观望';
  if (v >= 28) return '提防';
  return '翻脸';
};

