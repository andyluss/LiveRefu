// 赤蕤 · 野潮 —— 七潮日历与每日潮汛
export const DAYS = [
  {
    day: 1, name: '初汛', en: 'FIRST FLOOD', moon: '潮历四十一年 · 落潮月',
    weather: '金霞', light: '暖',
    line: '潮退得早，风里有熟透灯果的甜味。',
    omen: '落潮节前七潮。旧约将尽，黑脉吞林，赤潮入湾。',
    quote: '信不过夜，路不问旗。',
    by: '风驿旧誓',
  },
  {
    day: 2, name: '回潮', en: 'TURNING TIDE', moon: '落潮月 · 二潮',
    weather: '薄雾', light: '雾',
    line: '盐镜坂的卤池泛白，路上多湿滑的苔。',
    omen: '回潮的头水只够开一次闸。谁先浇田，谁就先在旧约上划一道口子。',
    quote: '借水还露。',
    by: '蕤民旧礼',
  },
  {
    day: 3, name: '赤雾', en: 'RED MIST', moon: '落潮月 · 三潮',
    weather: '赤雾', light: '赤',
    line: '晨雾带一点红；沉湾的血藻翻上来，呼吸发甜。',
    omen: '红痒的孩子多了。回苔台的药还差最后一味。',
    quote: '话要过三根。',
    by: '分潮议旧规',
  },
  {
    day: 4, name: '镜风', en: 'MIRROR WIND', moon: '落潮月 · 四潮',
    weather: '镜风', light: '金',
    line: '盐镜坂刮起干热的风，白盐面像一地碎镜。',
    omen: '断脊的鼓响了三夜。有人要把纸约换成刀。',
    quote: '先护住树，再讲道理。',
    by: '守枝队',
  },
  {
    day: 5, name: '黑露', en: 'BLACK DEW', moon: '落潮月 · 五潮',
    weather: '黑露', light: '暗',
    line: '露水发黑，黑脉在树冠上肉眼可见地蔓延。',
    omen: '母树大烛开始落叶。烧林、试菌，还是换粮——树等不了太久。',
    quote: '树经不起第二次折枝。',
    by: '枝朔',
  },
  {
    day: 6, name: '潮眼', en: 'THE WELL\'S EYE', moon: '落潮月 · 六潮',
    weather: '干风', light: '亮',
    line: '地下水最低的一潮，潮眼井短暂见底。',
    omen: '井底的旧账浮上来了。全湾的人都在盯着同一圈潮纹石。',
    quote: '井水不会自己流过来。',
    by: '断须·赫',
  },
  {
    day: 7, name: '落潮', en: 'EBBTIDE', moon: '落潮月 · 落潮节',
    weather: '将雨', light: '暮',
    line: '潮位降到一年最低，雨在夜里等着。',
    omen: '落潮台上的石阶露出来了。签，还是不签；今晚之后，潮水都会记得。',
    quote: '潮可好？还在退，还在来。',
    by: '九根湾问候',
  },
];

export const DAY_MAP = Object.fromEntries(DAYS.map((d) => [d.day, d]));

export function dayInfo(day) {
  return DAY_MAP[day] || DAYS[0];
}

/** 随潮势改变的每日「潮势签」短句（由 sim 层的小函数/界面调用）。 */
export function tideWhisper(metrics) {
  const bits = [];
  if (metrics.war >= 60) bits.push('断脊的火光比往日更亮');
  else if (metrics.war <= 32) bits.push('两岸的刀都收进了鞘里');
  if (metrics.canopy < 38) bits.push('树冠又薄了一层');
  else if (metrics.canopy >= 58) bits.push('新叶盖住了旧墨');
  if (metrics.tide < 34) bits.push('沉湾的潮贝带上了麻味');
  else if (metrics.tide >= 55) bits.push('沉湾的水重新照出云影');
  if (metrics.equity < 34) bits.push('泥脚滩有人在夜里敲锅');
  else if (metrics.equity >= 52) bits.push('树根底下的话，开始有人听了');
  if (metrics.water < 36) bits.push('潮眼井的铜链松了一圈');
  if (metrics.food < 36) bits.push('灯果干要数着吃了');
  if (!bits.length) bits.push('九根湾把今天咽了下去，等下一潮');
  return bits.slice(0, 3).join('；') + '。';
}
