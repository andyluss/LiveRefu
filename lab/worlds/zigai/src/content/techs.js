// 三支 × 四项。所有效果在 sim/economy.js 的 getMods() 中统一折算。

export const TECH_BRANCHES = {
  industry: { id: 'industry', name: '工业', en: 'INDUSTRY', color: '#f0b35e', glyph: '工' },
  security: { id: 'security', name: '守备', en: 'SECURITY', color: '#8fb4e6', glyph: '备' },
  society: { id: 'society', name: '社会', en: 'SOCIETY', color: '#74efc0', glyph: '社' },
};

export const TECHS = [
  {
    id: 'cryo_refine', name: '深冷提纯', en: 'CRYO REFINEMENT', branch: 'industry', tier: 1, glyph: '纯',
    cost: { compute: 26, lumen: 35 }, time: 22,
    desc: '在挥冰井旁加一组分馏盘，把甲烷、氨与冰里的杂音一并筛掉。',
    effectText: '冰晶、堇晶、氦三采集产出 +20%',
  },
  {
    id: 'fusion_loop', name: '聚变回环', en: 'FUSION LOOP', branch: 'industry', tier: 2, glyph: '环',
    cost: { compute: 34, lumen: 45 }, time: 26,
    desc: '让燃灯站的热回流次利用。氦三的每一缕火都多转一圈，灯就多亮一会儿。',
    effectText: '供电上限 +40% · 氦三采集 +20%',
  },
  {
    id: 'auto_fab', name: '自动母机', en: 'AUTO-FAB', branch: 'industry', tier: 2, glyph: '母',
    cost: { compute: 40, lumen: 55 }, time: 28,
    desc: '一台会自己打印下一台母机的旧机床。它不问工龄，只问材料够不够。',
    effectText: '建筑造价 −12% · 建造速度 +30% · 单位训练时间 −15%',
  },
  {
    id: 'deep_survey', name: '深空测绘', en: 'DEEP SURVEY', branch: 'industry', tier: 3, glyph: '测',
    cost: { compute: 42, lumen: 60 }, time: 30,
    desc: '把旧环防的引力波阵列借来听余垓带的心跳。三处被尘影遮住的坐标会自己浮出来。',
    effectText: '揭示三档深空站点（黑冰矿脉 / 赤镜阵 / 归航灯）· 设标速度 +20%',
  },
  {
    id: 'exoframe', name: '外骨骼框架', en: 'EXOFRAME', branch: 'security', tier: 1, glyph: '骨',
    cost: { compute: 28, lumen: 40 }, time: 22,
    desc: '灰隼营淘汰的旧型外骨骼，改一改还能扛起一扇防爆门。铆钉机兵由此上阵。',
    effectText: '解锁「铆钉机兵」· 我方单位生命 +10%',
  },
  {
    id: 'drone_link', name: '蜂群链路', en: 'DRONE LINK', branch: 'security', tier: 2, glyph: '蜂',
    cost: { compute: 32, lumen: 42 }, time: 24,
    desc: '让萤火机之间共享一只眼睛。它们很小，但九只一起看的时候，夜就没有死角。',
    effectText: '萤火造价 −25% · 萤火攻击 +50% · 萤火生命 +25%',
  },
  {
    id: 'signal_war', name: '信号战', en: 'SIGNAL WARFARE', branch: 'security', tier: 3, glyph: '噪',
    cost: { compute: 40, lumen: 48 }, time: 28,
    desc: '噪灵沿着旧网线爬进对方的瞄准镜里，把「开火」改成「稍等」。',
    effectText: '解锁「噪灵」· 环务令灯币花费 −10%',
  },
  {
    id: 'bulwark', name: '街垒网络', en: 'BULWARK NET', branch: 'security', tier: 2, glyph: '垒',
    cost: { compute: 36, lumen: 50 }, time: 26,
    desc: '把哨戒塔连成一张会互相补位的火网。街垒不是墙，是让来的人先算一算成本。',
    effectText: '哨戒塔伤害 +50% · 哨戒塔生命 +50% · 归灯站防御 +25%',
  },
  {
    id: 'night_charter', name: '夜港夜约', en: 'NIGHT CHARTER', branch: 'society', tier: 1, glyph: '约',
    cost: { compute: 26, lumen: 40 }, time: 22,
    desc: '和商会重签一份「夜里的事夜里了」的补充条款：税额公开，暗盘睁一只眼。',
    effectText: '商约与采办报酬 +15% · 交易手续费 −3%',
  },
  {
    id: 'net_dividend', name: '镜域分红', en: 'MIRROR DIVIDEND', branch: 'society', tier: 2, glyph: '息',
    cost: { compute: 32, lumen: 45 }, time: 26,
    desc: '把部分公共算力租给夜市摊主与小诊所，租金按灯头分。镜域第一次开始给街面发钱。',
    effectText: '算力 +0.15/秒 · 灯币 +0.35/秒 · 镜域舆情 +4 · 街面灯势 +2',
  },
  {
    id: 'synth_citizen', name: '机籍法案', en: 'SYNTH CITIZEN ACT', branch: 'society', tier: 2, glyph: '籍',
    cost: { compute: 38, lumen: 50 }, time: 28,
    desc: '承认合成工友的登记、维修与拒绝回收权。有人叫它进步，有人叫它给机器发身份证。',
    effectText: '机工信任 +10 · 岗位需求 −15% · 镜域舆情 +3 · 六署信任 −2',
  },
  {
    id: 'civic_compact', name: '共治宪章', en: 'CIVIC COMPACT', branch: 'society', tier: 3, glyph: '宪',
    cost: { compute: 50, lumen: 80 }, time: 34,
    desc: '把五方请到同一张灯下，签一份谁都能拿去监督谁的章程。它不会让所有人满意，但会让所有人有据可查。',
    effectText: '五方信任 +5 · 镜域舆情 +4 · 街面灯势 +4 · 暗账 −6 · 盟约线 −5',
  },
];

export const TECH_BY_ID = Object.fromEntries(TECHS.map((t) => [t.id, t]));
export const TECH_ORDER = TECHS.map((t) => t.id);
