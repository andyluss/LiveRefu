# 《金稔纪 · 万穗长明》正典简报（创作与实现的单一事实源）

> 版本：1.0 ｜ 2026-12-19 ｜ 适用于 `lab/worlds/jinren/`
> 所有 id、数值、事件效果、人物关系、结局条件以本文件 + `src/content/world.js` 为准。
> 叙事可以扩写、润色，但不要改变事件 id、选项数、效果 key、数值和结果逻辑；若发现矛盾，先记在 `docs/open-questions.md` 并告知 lead。

---

## 0. 一句话与气质

**《金稔纪 · 万穗长明》** 是一个可玩的 3D 农业社会模拟：你是丰垣星系第三行星「金稔」上，九穗原长明庄「长明灶」的值年穗守。你有 **五块田、三工一灯、六口人、十二候**。种出好收成只是开始——粮价会变，水会紧，雾岭会起火，而灶边的饭要有人一起吃。

- 散文气质：**温厚、具体、带土腥味和饭香**；不悬浮、不玩梗、不写成网文爽文或二次元萌系营业。
- 幽默来自生活：阿舅的账本、阿嬷的“不隔夜”、穗团的草人、谷生藏起来的报名表。
- 不把世界写成乌托邦：禾裔确实更和善、更重家庭，但「和」也会变成压力——怕扫兴、怕撕破脸、把真话留到夜里；家族有照应也有期待；宗族、水权、债务与边界的利益冲突都真实存在。
- 不把任何一方写成反派：谷九娘看秤，星垦署看产量，北麓牧盟要活路，守望骑要守田，留种会要留根。每条路都有代价与道理。
- 猫耳、绒尾、低鸣是日常身体语言（耳朵泄露情绪、尾巴替人道歉、低鸣安抚孩子），不是卖萌标签，不写性化、不写“喵”。
- 中文类型：尽量用世界中自己的词（候、穗、担、券、灶、席、留种），少用或不用游戏术语；系统层提示可以直白清楚。

**主标题**：金稔纪 ｜ **副题**：万穗长明 ｜ **英文**：JINREN CHRONICLE — THE EVERLIT HARVEST
**核心句**：把一年的光，收进灶火里。
**世界一句话**：一颗更干、更亮、更饿的行星，用四成的水，养活了半个星系；今年，长明灶的穗印交到了你手里。

---

## 1. 世界硬事实（必须与 `world.js` 一致）

- **恒星**：丰垣（Fengyuan），G8V 黄矮星，52 亿年。距地球约 8.7 光年。
- **星系**：丰垣星系，六颗行星：一 · 赤砺（矿与尘暴）、二 · 澄澜（多海、渔与航运）、**三 · 金稔**、四 · 风砧、五 · 长夜、六 · 远钟。约 5.6 亿人口。
- **金稔**：第三行星，0.96 R⊕，0.89 g，一昼夜 26.6 小时，一年 360 个本地日，十二农候（一候 30 日），四时三候：醒禾、长穗、金潮、藏雪。单卫星「镰月」。
- **水**：表面 40.8% 是水（地球约 71%），且多在内陆盐湖、深河与雾岭雪水；陆地 59.2%，大多是黄色、赭色、金色的壤土和麦带。土壤含铁高，雨少，晴天多。
- **金穗带与金潮**：九穗原与另外数片平原上种着成片的金穗麦、甜黍、油葵与蓝麻。每年金潮季，从轨道上看，金稔从一颗赭黄的行星变成一颗发光的金色谷粒。金稔出产丰垣星系 **54% 的口粮**（热量口径），故称「半星系的大灶」。
- **人口**：金稔约 1.9 亿禾裔；长明庄 63 灶、284 人，在九穗原西缘、雾岭南麓；距金桥墟八里。长明灶连你共六口（阿黍常来搭伙，算半个）。
- **禾裔**：三百一十二年前，地球「长夏计划」的三艘穗舟——长夏号、谷雨号、社稷号——在丰垣第三行星落穗。为了在低重力、强紫外、少水的风土里活下去，移民做了「禾化」适应：几代之后成为禾裔。外形与人类近似，多了可以转动的穗耳、灵活的绒尾、腕颈细绒与一双在暮色里会反光的眼睛；情绪上来时耳尖先动，尾巴比嘴诚实；低鸣（喉间 20–40Hz 的轻震）用来安抚孩子和紧张的人。不是魔法，不是兽人；有完整的生理、职业、阶级与烦恼。
  - 地域支系：穗耳支（九穗原主体）、山耳支（北麓牧盟等高地）、川耳支（沿河城镇）。彼此通婚数百年，语言相通，习俗与口音有差别。
  - 历史：归禾元年落穗；44 年三灶合土立长明灶；83–96 年修云渠；147 年金桥墟开市、穗券通行；241 年星垦署进驻；290 年「七夜边衅」；295 年签《雾岭霜约》；304 年「白穗案」——青穗契违约潮与粮价崩盘，百灶义仓救市；**312 年（今年）**：星垦署第一年推广金穗九号。
- **语言/量纲**：粮以 **担** 计（一担约五十公斤）；钱以 **穗券** 计；田以 **亩** 计；时间以 **候** 计；聚落以 **灶** 计（一户一灶）；百灶的议事机构叫 **百灶议事会**。
- **九穗原 · 长明庄**：六处要紧地方——长明灶（家）、五块田（上堰、河湾、南坡、祖屋、新垦）、云渠闸、金桥墟（市）、雾岭守望台（边）、留种祠/续灯院（种与学）。舆图见图志。
- **北麓牧盟**：雾岭北坡的山耳支牧户联盟，放角蹄兽与绒驼，逐水草；有牧首乌狄、年轻牧使霜纶。今春山北泉眼见底，与长明庄共争雾岭水窖与冬牧场。双方有《雾岭霜约》（归禾 295 年），旧约其实只有半页纸，很多条款靠默契。
- **星垦署**：丰垣环港的农垦派出机构，巡查使 **晏禾**；推金穗九号、丰年粮约与产量指标。不是坏人：星系要吃饭，金稔的土也要喘气。
- **「金穗九号」**：星垦署选育的高产麦种，比百穗老种多收约一成二；要水要肥；不能留种（须年年买），穗锈病更爱找它；在祖屋田这种老熟土上水土不服（−6%）。**百穗老种**：长明灶世代留的混系老种，稳、耐旱、病少；收成普通，但收后可留种（播多少留多少）；在祖屋田多收 10%。
- **云渠**：长明庄的命脉，从雾岭脚下引雪水，经堰口、南坡支渠、河湾入田。渠工社管闸首、水簿、轮灌；每灶一季三筹水。春水贵如油。
- **金穗粜行**：金桥墟的粮行与账房，行首 **谷九娘**；做现货、青穗契（秋后交割的远期合约，定金两成）、青苗贷（春借秋还，每候 1.5% 利息，复利按当前欠款算）、农资铺。也收义仓捐粮。
- **守望骑**：不是常备军，是长明庄轮值的农人骑队，队首 **岑砺**；每年农闲集训，战时守雾岭。谷生是预备队。
- **百灶议事会**：六十三灶各推代表，议首 **稔姑**，在三老槐下议事；铜钟一响，众人停秤。
- **留种会**：会首 **苔婆**，阿姐禾姜是种师；守留种祠陶罐与续灯院。信「有些东西不能买，只能留」。

### 1.1 五个「席」与六个人

| 席 id | 名称 | 短称 | 领头 | 信什么/担心什么 |
| --- | --- | --- | --- | --- |
| `council` | 百灶议事会 | 灶议 | 稔姑 | 有商有量，慢一点也算数；怕人心散、怕没有规矩 |
| `canal` | 云渠工社 | 渠社 | 堰生 | 水有先后、账在明处；怕渠坏、怕有人抢水 |
| `guild` | 金穗粜行 | 粜行 | 谷九娘 | 先看行情再谈人情；保信用、保现金、也保这行人的饭碗 |
| `watch` | 守望骑 | 守望 | 岑砺 | 手里有镰也守界碑；怕边界一软，家就没了 |
| `seed` | 留种会 | 留种 | 苔婆 | 有些东西不能买，只能留；怕老种断根、怕田只剩一种麦 |

| 羁绊 id | 名字 | 关系 | 身份 | 一句话 | 初值 |
| --- | --- | --- | --- | --- | --- |
| `ma` | 麦娘 | 阿嬷 | 长明灶老灶主，74 | 灶火不能灭，留种不能断。 | 68 |
| `jie` | 禾姜 | 阿姐 | 留种会种师，31；穗团的母亲 | 老种不是旧东西，是还没用完的明天。 | 62 |
| `jiu` | 石磨 | 阿舅 | 长明磨坊主，52 | 粮价像磨盘，转一圈，总有人被碾着。 | 56 |
| `gu` | 谷生 | 小弟 | 守望骑预备队，18 | 我不是想打仗。我只是想站在田的前面。 | 58 |
| `shu` | 阿黍 | 渠上发小 | 云渠闸首，27；常来长明灶搭伙 | 水不会听人讲道理。可人会。 | 66 |
| `tuan` | 穗团 | 小外甥女 | 续灯院一年级，7；禾姜的女儿 | 草人叔叔，你替我看住麻雀，我替你看住外婆。 | 74 |

「你」：约 25 岁，长明灶最小的孩子，今年接过灶印、做 **值年穗守**。名字不写死，叙事用「你」。

### 1.2 风物词典（写作用）

- **同灶不隔夜**：一灶人再大的气，也要在熄灯前说开；长辈会留一碗热汤在锅边。
- **留一口**：盛饭、分饼时自觉留一口给可能来的人；也是长明庄对过路人的规矩。
- **不空手进门**：去别家、去北坡，都要带点什么：一篮豆、一束麦秸、一罐酱。
- **头镰礼**：金潮季第一把新麦割下，先敬灶火，再敬邻人，最后才自己尝。头镰面做成小饼，叫「头镰饼」。
- **留种**：收麦时选最壮、最不落粒的穗，单收单打，装进写名字的陶罐，存在留种祠或自家灶柜。
- **守岁灯**：守岁夜，用新麦秆捻灯芯，点一盏灯给祖先、给没回来的人、给来年。灯要留到天亮，叫「长明」。
- **三合粉**：阿舅磨坊的招牌，新麦、甜黍与炒豆三合；冲糊、烙饼都香。
- **低鸣**：喉间轻震的安抚声；阿嬷哄穗团睡觉时像一只旧风箱。
- **尾巴的礼性**：尾尖轻绕对方手腕＝「我在」；低垂贴腿＝「抱歉/我有点怕」；炸毛＝真的生气（少见）。
- **温顺的代价**：禾裔习惯先问「饿不饿」再问「对不对」，把冲突包在饭桌的热气里；因此也有人把不满憋成「闷耳」，或者在背后用软话扎人。家族照应人，也容易替人做决定。
- **灶印**：一枚刻着灶纹的小木印，每年传给值年穗守，压账本、压契、压头镰。

---

## 2. 游戏循环与数值（叙事需以此为常识）

- **12 候**：每候玩家有 **3 工**（田事）和 **1 灯**（灯下：陪家人或去乡里）。每候开始有一件事件（2–3 个选择），选完可自由行动，点「落灯 · 入夜」结算并进入下一候。第 12 候入夜后进入结局。
- **田事**（每项 1 工）：播种（选作物；金穗麦可选百穗老种或金穗九号）、开闸轮灌（1 水筹 + 2 券；全田墒情约 +24）、单田补灌（3 券；一块 +20）、巡田（草情 +24）、追肥（3 单位灶肥；地力 +12，新垦田 +17）、开镰（成熟后收获得粮）。
- **五谷**：金穗麦、甜黍、油葵、豆青、蓝麻（详细数值以 `world.js` 为准）。豆青收后地力 +12；蓝麻喜水；甜黍耐旱；油葵夏播价高；金穗麦主粮、稳、可用老种。
- **田的五本账**：地力 0–100（收成基础）、墒情 0–100（每候天气蒸发/降雨，低于作物需水就掉速并记「旱」）、草情 0–100（每候 −6；低于 35 掉速；「巡田」+24）、旱计数（每次缺水 +1，收成每点 −5.5%）、成熟后晚收会掉粒（熟后每候 ×0.86 / ×0.68 / ×0.45，再往后按 ×0.30 计）。**第 11 候入夜初霜，田里没收的庄稼全部留在田里，不再有收成。**
- **天气**：固定年景，每候依次为：晴暖、细雨、薄晴、旱风、浮云、夜雨、金阳、金阳、金阳、凉雨、初霜、薄雪。界面会预告下一候。
- **吃粮**：每候吃 0.5 担，依次吃金穗麦、甜黍、豆青；不够就按市价 1.08 倍赊买，再不够记到欠账里。**每候家火自然 −3**（日子会磨人，要添柴）；灯下陪家人、事件里的暖选择会把火添回来。欠债每候 1.5% 利息。初始：穗券 78，债 48，百穗种 20 升，灶肥 10，水筹 3，金穗麦 5 担、豆 1.8 担、油 0.6 担；初始家火 64、乡望 50、乡暖 55、边靖 54，金潮风险 38，金穗指数 108，义仓 8 担；五席 52 / 50 / 48 / 52 / 52；六人羁绊 68 / 62 / 56 / 58 / 66 / 74。
- **粮价**：`市价 = 基准价 × 金穗指数 / 100`，保留两位小数。金穗麦基准 6.0 券/担，甜黍 4.6，油葵 8.4，豆青 4.9，蓝麻 8.8。买入价另加 8% 价差（两位小数）。
- **青穗契**：第 1–7 候可签，第 9 候入夜交割；锁价 = `6.0 × (金穗指数 + 期限溢价) / 100`，溢价逐候为 10、9、8、7、6、6、4。签时先拿两成定金；交割时不足部分按当日市价 1.08 倍补买。**在墟市每签 10 担，金潮风险 +2**；事件里签契的风险变化写在选项里。
- **青苗贷**：可借（债上限 140，每候利息 1.5%），可随时还。**债压** = 欠债 / 140×100。
- **金潮风险与变盘**：初始 38，第 1–7 候每候入夜 +3（到第 8 候前为 59）。**第 8 候前若金潮风险 ≥ 62，金潮变盘**：≥74 为「深变盘」，否则「轻变盘」；否则软着陆。第 8 候起金穗指数：软着陆 ×0.84，轻变盘 ×0.70，深变盘 ×0.55；之后每候 +2。第 8 候事件随之不同。变盘时乡暖 −8（轻）/ −14（深），义仓 ≥16 担时减半。捐赠义仓（2 担麦，乡望 +1、灶议 +1、金潮风险 −2、义仓 +2）是可行的预防手段之一。
- **边靖**：初始 54。≤24 自动起战；事件也可触发。起战后：每候工筹从 3 降为 2；每候入夜乡暖 −4、家火 −2、边靖 −1、征 3 担麦作军粮；金穗指数每候少 4（可理解为商路受阻，`endTurn` 在战事期间额外下调）。战事可经事件停火；停火后进入「归犁」或其它结局路径。
- **五席/六人**：0–100。事件与「灯下」行动改变。乡望是乡里对你的整体看法；乡暖是长明庄的日子过得怎么样；家火是长明灶的温度。

> 以上系统口径只供写作时保持一致；最终以 `sim/` 实现与 `docs/balance-notes.md` 为准。剧情里不要直接报「金潮风险 59」这类系统数字，改成「金潮暗涌」「墟上人心浮动」等自然说法。选择按钮的 `hint` 可以直白写数值。

---

## 3. 事件（`src/content/events.js`）

**结构**（必须严格返回这个形状）：

```js
export const EVENTS = [
  {
    id: 't1_open',
    turn: 1,                 // 1..12
    when: (s) => true,       // 可省略；必须能安全读取 state
    priority: 10,            // 同一候多个满足时取 priority 大者
    tag: '家事',             // 家事 / 乡事 / 边事 / 市事 / 农事
    kicker: '开犁之前',       // 小引题，2–6 字
    title: '开犁前的一碗粥',
    lede: '……',              // 一句题记（可选）
    body: ['第一段……', '第二段……'], // 2–3 段，每段 50–120 字
    quote: { text: '……', by: '阿嬷 麦娘' }, // 可选
    choices: [
      {
        id: 'oldway',        // 事件内唯一
        label: '先按老礼，点一炷香，开犁', // 动作，18–30 字
        hint: '家火 ↑ · 留种 ↑', // 6–18 字，带一点数值/方向
        result: ['选择了以后发生什么，2 段左右'], // 选后的即时余波；可 string 或 array
        effects: { family: 3, bonds: { ma: 3 }, factions: { seed: 3 }, flags: { openedOldWay: true } },
      },
      // … 共 3 个
    ],
  },
  // …
];
export function getEventById(id) { ... } // 可选
```

**效果 DSL（`effects`）**——只能使用这些 key：

- 数值（自动 clamp）：`cash`、`debt`、`family`、`reputation`、`village`、`borderPeace`、`crisisRisk`、`waterShares`、`fertilizer`、`oldSeed`、`newSeed`、`reserve`、`grainIndex`
- 嵌套：`inventory: { wheat: -2, ... }`、`bonds: { ma: 3 }`、`factions: { council: 3 }`
- `flags: { name: true }`（布尔；不要传字符串）
- `forward: { qty: 20 }`：按当前远期价立即签一份 20 担青穗契，并付两成定金。**选择本身还要单独写 `crisisRisk: 8`，并写 `flags.forward`。**
- `autoSell: { wheat: 2.5 }`：按当前市价自动卖粮；不要同时写现金变化。
- `startWarIfPeaceBelow: 40`：先应用 `borderPeace` 变化，若结果 `< 40` 则起战。
- `startWar: true`：直接起战（本作事件里基本不用）。
- `ceasefire: true`：若正在战事中则停火并置 `flags.ceasefire = true`。
- 请**不要**写 `bonds` / `factions` 中未在 `world.js` 出现的 key。

**15 个事件（按候）**。下列“效果”必须逐项落实；文案可以自由扩写，注意保留引号里的名字、物件和温度。

### 第 1 候 · 惊穗 — `t1_open`（家事；priority 10；无条件）

**开犁前的一碗粥**：天未亮，灶火先醒。阿嬷把传了三代的百穗种罐推到你面前；桌角压着三张纸条：渠社的春水费、粜行的旧账、星垦署的试种邀请。阿舅嘀咕环港粮价，谷生把守望骑的报名表压在碗底。你是今年的值年穗守。

1. `oldway` **先按老礼，点一炷香，开犁** — hint 家火 ↑ · 留种 ↑。effects：`{ family: 3, bonds: { ma: 3, jie: 2 }, factions: { seed: 3 }, reputation: 1, flags: { openedOldWay: true } }`。
2. `ledger` **先摊开账本，把今年的数算清** — hint 穗券 +4 · 金潮风险 −3 · 阿嬷有点失落。effects：`{ cash: 4, family: -1, bonds: { jiu: 3, ma: -1 }, crisisRisk: -3, reputation: 1, flags: { openedLedger: true } }`。结果：从旧账里理出一笔重复记的磨账，省下 4 券。
3. `field` **先去看一眼田，脚踩进土里才算数** — hint 乡望 ↑ · 阿黍 / 谷生 ↑。effects：`{ family: 1, reputation: 1, bonds: { shu: 2, gu: 1 }, factions: { canal: 1 }, flags: { openedField: true } }`。

### 第 2 候 · 分雨 — `t2_water`（乡事；priority 10；无条件）

**水簿上的名字**：云渠放春水。渠首堰生摊开《分水簿》：今年上游融雪少，每灶三筹；南坡几家想多要，渠社说按老水簿轮，粜行愿出钱换水种蓝麻。阿黍把闸钥匙挂在腰上，望你一句话。

1. `respectBook` **按老水簿来，三筹就三筹** — hint 渠社 ↑ · 灶议 ↑。effects：`{ factions: { canal: 3, council: 2 }, bonds: { shu: 2 }, flags: { waterBookRespected: true } }`。
2. `giveShare` **把自家的一筹水让给南坡** — hint 水筹 −1 · 乡望 / 乡暖 ↑。effects：`{ waterShares: -1, reputation: 4, village: 3, factions: { council: 2 }, bonds: { shu: 1 }, flags: { gaveWater: true } }`。
3. `canalPlan` **联名提议修南坡支渠，按地亩重分水** — hint 花 6 券 · 水筹 +1 · 渠社 ↑。effects：`{ cash: -6, waterShares: 1, reputation: 2, bonds: { shu: 3 }, factions: { canal: 3, council: 2 }, flags: { canalPlan: true } }`。结果：大家凑钱修支渠，春水省下，多出一筹。

### 第 3 候 · 秧信 — `t3_seed`（农事/乡事；priority 10；无条件）

**金穗九号**：星垦署巡查使晏禾带一袋新种到田头：多收一成二，只要水肥跟得上；留种会那边，阿姐禾姜抱着老种罐冷着脸。晏禾笑说，试不试由你，星垦署只想看看九穗原还愿不愿意往前走。

1. `trial` **收下试种包，划一块田试试新种** — hint 金穗九号 +8 升 · 留种会有点冷。effects：`{ newSeed: 8, factions: { guild: 2, seed: -3 }, bonds: { jie: -2 }, flags: { triedNew: true } }`。
2. `oldOnly` **谢过好意，今年只种百穗老种** — hint 百穗种 +2 升 · 留种 / 家火 ↑。effects：`{ oldSeed: 2, factions: { seed: 4, guild: -2 }, bonds: { jie: 3 }, family: 2, flags: { keptOld: true } }`。
3. `both` **请她留下吃碗饭，老种新种各试一块田** — hint 新种 +5 升 · 老种 +1 升 · 两边都不得罪。effects：`{ newSeed: 5, oldSeed: 1, family: 1, reputation: 2, factions: { seed: 1, guild: 1 }, bonds: { jie: 1 }, flags: { bothSeeds: true } }`。

### 第 4 候 · 薰风 — `t4_debt`（家事/市事；priority 10；无条件）

**磨坊的旧借条**：阿舅石磨去岁替磨坊签的尾款到期。谷九娘拿着借条来，不是逼债，像来谈生意：可以展期；可以先把到期的 12 券还上；也可以——把借条摊到灶边，让阿舅自己说清。阿舅眼神躲闪，阿嬷把茶碗轻轻搁下。

1. `pay` **替阿舅把到期的 12 券先还上** — hint 穗券 −12 · 债 −12 · 阿舅 / 家火 ↑。effects：`{ cash: -12, debt: -12, family: 2, bonds: { jiu: 4, ma: 1 }, factions: { guild: 1 }, crisisRisk: -2, flags: { paidJiu: true } }`。
2. `roll` **让粜行展期，秋后连本带利一起还** — hint 债 +8 · 粜行 ↑ · 金潮风险 +2。effects：`{ debt: 8, family: 1, bonds: { jiu: 2, ma: -1 }, factions: { guild: 2 }, crisisRisk: 2, flags: { rolledJiu: true } }`。
3. `truth` **把借条摊到灶边，让阿舅自己说清楚** — hint 债 −4 · 家火 ↑ · 粜行有点不痛快。effects：`{ debt: -4, family: 3, bonds: { jiu: 1, ma: 2 }, factions: { guild: -2 }, crisisRisk: -3, flags: { hearthTruth: true } }`。结果：账里果然有一笔重复计息；谷九娘笑笑抹了 4 券，阿舅红着耳朵，却把心放回了肚子里。

### 第 5 候 · 灌浆 — `t5_fleet`（市事；priority 10；无条件）

**环港的粮船**：赤砺矿区一场尘暴，环港粮船改道。金穗指数一日三跳，墟上说「金潮要来了」。谷九娘在秤台边摆茶：可以同百灶共仓把粮拢在一起；也可以同粜行签青穗契，把秋后的价先锁住；过路船也在收陈粮。

1. `coop` **同百灶共仓，秋后一起开仓** — hint 灶议 / 乡望 ↑ · 金潮风险 −12。effects：`{ factions: { council: 4, guild: -1 }, reputation: 3, village: 2, crisisRisk: -12, flags: { coop: true } }`。
2. `forward` **同粜行签一份青穗契，先锁住价** — hint 签 20 担 @ 远期价 · 定金入账 · 金潮风险 +8。effects：`{ crisisRisk: 8, factions: { guild: 3 }, bonds: { jiu: 2 }, forward: { qty: 20 }, flags: { forward: true } }`。结果要写明：谷九娘按手印，二十担，秋后开镰交割，两成定金已入你账（具体券数不必写死）。
3. `spot` **趁高价先卖 2.5 担陈麦，落袋为安** — hint 按现价卖 2.5 担金穗麦 · 金潮风险 −4。effects：`{ autoSell: { wheat: 2.5 }, crisisRisk: -4, factions: { guild: 1 }, flags: { spotSeller: true } }`。

### 第 6 候 · 芒信 — `t6_herd`（边事；priority 10；无条件）

**雾岭的牛**：北麓牧盟的角蹄兽群越过雾岭旧界，啃了南坡外沿的麦青。守望骑岑砺带人把牛拦在界碑旁；牧盟的年轻牧使霜纶赶来，说山北泉眼见底，牛只是要喝水。围观的灶民越来越多，有人已经去取柴刀。

1. `kind` **按霜约赔草料，把牛请回去** — hint 穗券 −8 · 边靖 +8 · 守望有点憋气。effects：`{ cash: -8, borderPeace: 8, factions: { council: 2, watch: -2 }, village: 1, crisisRisk: -2, flags: { herdKind: true } }`。
2. `hard` **扣下头牛，等牧盟拿水来换** — hint 边靖 −14 · 守望 ↑ · 金潮风险 +4。effects：`{ borderPeace: -14, factions: { watch: 4 }, reputation: -1, crisisRisk: 4, flags: { herdHard: true, cattleHeld: true } }`。
3. `talk` **请霜纶到灶边坐下，谈谈雾岭水窖** — hint 边靖 +6 · 家火 ↑ · 谷生有点不解。effects：`{ borderPeace: 6, family: 1, bonds: { ma: 2, gu: -1 }, factions: { council: 1, watch: -1, seed: 1 }, crisisRisk: -3, flags: { herdTalk: true, waterTalk: true } }`。

### 第 7 候 · 初金 — `t7_firstcut`（农事/乡事；priority 10；无条件）

**第一镰**：第一块金穗麦熟了。按老礼，头镰由值年穗守割下第一把，供在灶前，再分给帮过忙的人。星垦署想借金潮节拍丰年片；共仓想办百家宴；阿嬷已把新麦磨成面端了出来。你想起这一年的第一把种子，是从谁手里接过的。

1. `oldRite` **按老礼祭灶，头镰留给自家人** — hint 家火 / 留种 ↑ · 金潮风险 −3。effects：`{ family: 4, bonds: { ma: 4, jie: 2, tuan: 2 }, factions: { seed: 4 }, oldSeed: 2, reputation: 1, crisisRisk: -3, flags: { firstCutOld: true } }`。
2. `feast` **办一场百家头镰宴，请南北邻都来** — hint 花 8 券 · 乡暖 / 乡望 / 边靖 ↑。effects：`{ cash: -8, village: 7, reputation: 5, borderPeace: 4, factions: { council: 3, seed: 1, guild: 1 }, bonds: { shu: 2, ma: 1 }, crisisRisk: -5, flags: { firstCutFeast: true } }`。结果：北坡也来了人，霜纶带来一罐野蜜。
3. `ad` **让星垦署拍成丰年片，收一笔宣传费** — hint 穗券 +16 · 粜行 ↑ · 留种 / 阿姐不太高兴 · 金潮风险 +5。effects：`{ cash: 16, reputation: 2, factions: { guild: 3, seed: -3 }, bonds: { jie: -2 }, crisisRisk: 5, flags: { firstCutAd: true } }`。

### 第 8 候 · 开镰 — `t8_crack`（市事；`when: (s) => s.macro.crisis > 0`；priority 20）／`t8_calm`（市事；`when: (s) => !s.macro.crisis`；priority 10）

**（变盘）金潮变盘**：环港四行同时停单，青穗契像被抽了穗的麦秆，一夜跌去三成。金桥墟挤满人：有人要退契，有人要卖粮换现钱；谷九娘站在秤台上嗓子都哑了，稔姑敲响百灶的铜钟。库里还有粮，账上还有数，可谁也不知道明天。

1. `stand` **同共仓一起扛价：仓门只开一半，粮不贱卖** — hint 灶议 / 乡望 / 乡暖 ↑ · 金潮风险 −3。effects：`{ factions: { council: 4, guild: -1 }, reputation: 3, village: 3, crisisRisk: -3, flags: { stoodTogether: true, coop: true } }`。
2. `loan` **请星垦署按保护价收粮，先换一笔应急钱** — hint 穗券 +28 · 债 +12 · 金潮风险 −2。effects：`{ cash: 28, debt: 12, factions: { guild: 2 }, reputation: -1, crisisRisk: -2, flags: { reliefLoan: true } }`。
3. `porridge` **把家里那口大灶支到墟口，熬粥给守秤的人** — hint 用 2 担麦 · 乡暖 / 乡望 ↑ · 家火 ↑。effects：`{ inventory: { wheat: -2 }, village: 7, reputation: 4, family: 2, bonds: { ma: 2 }, crisisRisk: -1, flags: { crisisPorridge: true } }`。

**（软着陆）金潮好价**：金潮来得稳。环港粮船如约靠港，虽然价比春上低了半成，粜行照单收；共仓的粮车排到桥头。田里金浪正好，头茬已进了仓。可你去墟上转了一圈，听见另一种声音：有人趁高点卖谷，有人等再涨；九娘说，越是好年景，越要留好后手。

1. `coop` **把余粮存进共仓，等冬前一起卖** — hint 灶议 / 乡望 ↑ · 金潮风险 −5。effects：`{ factions: { council: 3, guild: 1 }, reputation: 2, village: 2, crisisRisk: -5, flags: { coop: true, storedInCoop: true } }`。
2. `winter` **签一份冬粮合约，把明春口粮也锁住** — hint 穗券 +10 · 粜行 ↑ · 金潮风险 −3。effects：`{ cash: 10, factions: { guild: 2 }, crisisRisk: -3, flags: { winterContract: true } }`。
3. `seedReserve` **按老规矩，留出一成种子粮不入市** — hint 留种 / 灶议 ↑ · 百穗种 +2 升 · 金潮风险 −4。effects：`{ oldSeed: 2, factions: { seed: 3, council: 2 }, reputation: 1, crisisRisk: -4, flags: { seedReserve: true } }`。

### 第 9 候 · 金潮 — `t9_spark`（边事；priority 10；无条件）

**雾岭夜火**：夜里有火把从雾岭北坡上来——北麓的牧骑把界碑旁三垛麦秸点着了。守望骑披甲上马，谷生也在队里，回头看了你一眼。牧使霜纶的羊皮信同时送到：他们只想要一条活路，和雾岭水窖的一季水。整座长明庄都在等值年穗守的一句话。

1. `watch` **举火守界：让守望骑上岭，把人赶回去** — hint 边靖 −16 · 守望 ↑ · 边靖跌破 40 则烽火起。effects：`{ borderPeace: -16, factions: { watch: 6, council: -1 }, bonds: { gu: 2 }, reputation: 1, crisisRisk: 2, startWarIfPeaceBelow: 40, flags: { sidedWatch: true } }`。**必须在 effects 里保留 `startWarIfPeaceBelow: 40`。**
2. `talk` **提灯先过岭，同牧使把话说完** — hint 边靖 +10 · 乡望 ↑ · 守望觉得你太软。effects：`{ borderPeace: 10, factions: { watch: -2, council: 2, seed: 1 }, reputation: 2, family: 1, bonds: { gu: -1, ma: 2 }, crisisRisk: -2, flags: { crossedRidge: true } }`。
3. `gift` **敲钟开仓：送 8 担麦去北坡，换他们退火** — hint 用 8 担麦 · 边靖 +12 · 乡望 / 乡暖 ↑ · 守望不痛快。effects：`{ inventory: { wheat: -8 }, borderPeace: 12, village: 3, reputation: 4, factions: { watch: -4, council: 2, seed: 1 }, bonds: { ma: 2 }, crisisRisk: -2, flags: { grainGift: true } }`。

### 第 10 候 · 归仓 — `t10_war`（边事；`when: (s) => s.border.war`；priority 20）／`t10_harvest`（农事/市事；`when: (s) => !s.border.war`；priority 10）

**（战中）雾岭的第七夜**：已经是第七夜。界碑两边都有人挂彩。牧盟托人带来一封信：泉眼彻底干了，他们愿意坐下来谈，只要百灶肯把雾岭水窖的一成冬水让出来，再借三担麦种。守望骑的兄弟红着眼，等你拍案。

1. `cease` **停火。让出一成冬水，借 3 担麦种，把火把带回去** — hint 停火 · 边靖 +18 · 水筹 −1 · 用 3 担麦。effects：`{ ceasefire: true, borderPeace: 18, waterShares: -1, inventory: { wheat: -3 }, factions: { watch: -3, council: 2, seed: 1 }, village: 3, reputation: 3, crisisRisk: -2, flags: { waterPact: true } }`。
2. `hold` **把信压在碗底，先把人守到天亮** — hint 边靖 −4 · 守望 ↑ · 战事继续。effects：`{ borderPeace: -4, factions: { watch: 2 }, bonds: { gu: 1 }, flags: { heldLine: true } }`。
3. `healers` **请两家的母亲一起上岭，先抬伤者下来，再谈条件** — hint 花 8 券 · 停火 · 家火 / 乡望 ↑。effects：`{ cash: -8, ceasefire: true, borderPeace: 12, family: 2, village: 2, reputation: 3, bonds: { gu: 2, ma: 2 }, factions: { watch: 1, council: 2 }, flags: { healersUp: true } }`。

**（无战）归仓**：金潮退去，场院上堆着新麦，该把一年的收成归仓了。粜行想趁价再收一批；共仓要留足冬春口粮和来年种子；星垦署派车来问，今年九穗原能交多少「丰年粮」。

1. `storedWell` **先把口粮、种子和义仓留足，再谈卖粮** — hint 用 2 担麦入义仓 · 留种 / 家火 ↑ · 金潮风险 −3。effects：`{ inventory: { wheat: -2 }, reserve: 2, oldSeed: 2, family: 2, factions: { seed: 2, council: 2 }, crisisRisk: -3, flags: { storedWell: true } }`。
2. `winterTrade` **同粜行做一笔冬藏生意：存粮换券，开春再赎** — hint 穗券 +18 · 粜行 ↑ · 金潮风险 +2。effects：`{ cash: 18, inventory: { wheat: -2.5 }, factions: { guild: 3 }, reputation: 1, crisisRisk: 2, flags: { winterTrade: true } }`。
3. `millShare` **把新麦磨成「长明三合粉」，给各家分一袋** — hint 花 6 券 · 用 2 担麦 · 乡暖 / 家火 / 乡望 ↑。effects：`{ cash: -6, inventory: { wheat: -2 }, family: 3, village: 5, reputation: 3, bonds: { jiu: 2, ma: 1 }, factions: { council: 1, guild: 1 }, crisisRisk: -2, flags: { milledShare: true } }`。

### 第 11 候 · 霜信 — `t11_war`（边事；`when: (s) => s.border.war`；priority 20）／`t11_frost`（家事；`when: (s) => !s.border.war`；priority 10）

**（战中）初霜前的战报**：霜就要落下来。守望骑守了十夜，牧盟的牛群也死了两头。岑砺把刀放在你脚边：队里有人说，再打下去，明年连种子都不剩。谷生写了一封没寄出的信，只有一行：「姐，我想回家吃一碗热的。」

1. `truce` **停火：放 5 担粮，换牧盟退出冬牧场** — hint 停火 · 边靖 +14 · 用 5 担麦 · 战事至此收束。effects：`{ ceasefire: true, borderPeace: 14, inventory: { wheat: -5 }, village: 2, reputation: 2, factions: { watch: -1, council: 2 }, flags: { winterTruce: true } }`。
2. `lastNight` **再守一夜，等星垦署的调停队** — hint 边靖 −4 · 战事继续 · 守望 ↑。effects：`{ borderPeace: -4, factions: { watch: 3 }, bonds: { gu: 1 }, flags: { lastNight: true } }`。结果：战事继续，结局会是「雾岭烽穗」。
3. `bringHome` **亲自上岭，把谷生带回来，也把刀放下** — hint 停火 · 家火 / 谷生 ↑ · 边靖 +10。effects：`{ ceasefire: true, borderPeace: 10, family: 3, bonds: { gu: 4, ma: 2 }, reputation: 2, factions: { watch: -1, council: 1 }, flags: { broughtGuHome: true } }`。

**（无战）霜前一晚**：霜就要落下来。仓里有粮，地里还有没收完的穗；阿嬷坐在门槛上补麻袋，阿姐在灯下写留种册，阿舅把最后一车麦秸拉回院。你忽然想起，这一年里有些账，不只是写在纸上的。

1. `seedBook` **把最后一袋新面送到留种会，请阿姐记进「百穗册」** — hint 留种 / 家火 ↑ · 百穗种 +3 升。effects：`{ oldSeed: 3, factions: { seed: 4 }, family: 2, bonds: { jie: 3, ma: 1 }, reputation: 2, flags: { seedBook: true } }`。
2. `winterGift` **给北麓捎一车麦秸和一袋种，算是过冬的人情** — hint 用 2 担麦 · 边靖 +10 · 乡望 ↑。effects：`{ inventory: { wheat: -2 }, borderPeace: 10, reputation: 3, village: 2, factions: { watch: -1, council: 2 }, flags: { winterGift: true } }`。
3. `feast` **把灶火烧旺，请今年帮过忙的人都来吃一顿「谢镰饭」** — hint 花 5 券 · 家火 / 乡暖 / 乡望 ↑。effects：`{ cash: -5, family: 4, village: 4, reputation: 3, bonds: { ma: 2, jie: 1, jiu: 1, gu: 1, shu: 2, tuan: 2 }, factions: { council: 2 }, flags: { gratitudeFeast: true } }`。

### 第 12 候 · 守岁 — `t12_newyear`（家事；priority 10；无条件）

**守岁灯**：守岁灯点起来了。灶上炖着一年里最厚的一锅汤，桌上摆着新麦饼、甜黍酒、阿舅的磨坊豆腐；阿嬷把第一双筷子递给你。窗外下着薄雪，雾岭只剩一个模糊的轮廓。这一年，你留下了什么？明年，又想把什么种下去？

1. `tradition` **把百穗种和头镰供在一起：明年还按老规矩来** — hint 留种 / 家火 ↑ · 百穗种 +2 升。effects：`{ factions: { seed: 4 }, family: 3, oldSeed: 2, bonds: { ma: 3, jie: 2, tuan: 2 }, crisisRisk: -2, flags: { vowTradition: true } }`。
2. `common` **在灯下写一张新契：百灶共仓，老种新种都留一条路** — hint 灶议 / 乡暖 / 乡望 ↑。effects：`{ factions: { council: 4, seed: 2 }, village: 4, reputation: 3, family: 1, crisisRisk: -3, flags: { vowCommon: true, coop: true } }`。
3. `peace` **把第一杯酒洒在门槛外，敬没回来的人；明年把雾岭的路走成亲戚** — hint 边靖 +8 · 乡望 / 家火 ↑。effects：`{ borderPeace: 8, reputation: 2, village: 2, family: 2, bonds: { gu: 2, ma: 1 }, factions: { council: 1 }, flags: { vowPeace: true } }`。

**写作注意**：
- 第 8 候 `t8_crack` / `t8_calm` 二选一；第 10、11 候的战时/非战二选一；其余每候必须至少有一个无条件事件。
- 文案中不要把固定数值写得太死（比如「还 12 券」可以，但不要写「你现在有 78 券」）；系统提示会显示数值。
- 事件结果是「选择以后即时发生的事」，要回应选择、有细节、有余味；不要总结人生道理或写「这告诉我们……」。
- 第 9 候 `watch` 的结果要写「火把对上火把，守望骑上岭」；是否起战由系统判断，结果文字不要断言「战争就此爆发」，但可以写「雾岭上的火一夜没有灭」。
- 第 10 候 `t10_war` 的 `cease` result 中要写「停火，水窖让出一成冬水，三担麦种送过岭」；`hold` 写「你把信压在碗底，战事继续」；`healers` 写「两家的母亲上了岭，伤者先抬下来，双方愿意坐下来」。
- 第 11 候 `t11_war` `lastNight` 结果要明确战事继续（结局是雾岭烽穗）；另外两个停火。

---

## 4. 年终结局（`src/content/endings.js`）

`sim/ending.js` 按下列**判定顺序**给出 id（最先满足者）：

1. `war` — 年终时仍处于战事（`border.war === true`）。题：**雾岭烽穗**。
2. `bubble` — `debt >= 100`，或（`macro.crisis >= 1 && cash < 20 && totalGrain < 10`），或（`macro.crisis >= 2 && debt >= 72`）。题：**金潮泡沫**。
3. `emptyhearth` — `family < 38` 或 `avgBond < 36`。题：**空灶**。
4. `homeward` — 打过仗且已停火（`stats.warTurns > 0 && !border.war && flags.ceasefire`）。题：**归犁**。
5. `fullgranary` — `totalGrain >= 20 && family < 56`。题：**满仓不暖**。
6. `sharedbowl` — `!flags.warStarted`，`(macro.crisis >= 1 || totalGrain < 10)`，`family >= 56`，`village >= 55`，`avgBond >= 52`。题：**荒年有义**。
7. `everlight` — 无战事（`!flags.warStarted`）、金潮未变盘（`macro.crisis === 0`），`family >= 60`，`avgBond >= 58`，`village >= 60`，`reputation >= 55`，`border.peace >= 42`，`debt <= 64`，`totalGrain >= 12`，`cash >= 30`，且有「留根」之一：`oldSeed >= 10 || oldSeedArea >= 5 || flags.seedBook || flags.keptOld || flags.seedReserve || flags.vowTradition`。题：**万穗长明**。
8. `newseed` — 无战事（`!flags.warStarted`）、金潮未变盘（`macro.crisis === 0`），`newSeedArea / max(1, oldSeedArea + newSeedArea) >= 0.55`，`totalGrain >= 16`，`family >= 50`，`village >= 48`，`reputation >= 48`，`border.peace >= 36`，`debt <= 80`。题：**新种之年**。
9. `afterglow` — 其余。题：**余穗**。

> 判定阈值可能随平衡测试微调，最终以 `src/sim/ending.js` 为准；请按上面的“味道”写九篇结局，不要写死数值条件。
> `totalGrain` = 五种库存之和；`avgBond` = 六人羁绊均值；`oldSeedArea/newSeedArea` = 播过金穗麦老种/新种的亩数累计。

`ENDINGS` 形状：

```js
export const ENDINGS = {
  everlight: {
    id: 'everlight', no: 1, title: '万穗长明', en: 'THE EVERLIT HARVEST',
    seal: '万穗长明', tone: 'gold',        // gold / green / amber / blue / rust / red / snow / ash
    kicker: '年终 · 第一名景',              // 可自拟，4–10 字
    lead: '一句话，像碑铭，也像灶边的话。',
    body: ['300–450 字之间，3–4 段；写这一年的长明庄与长明灶，具体到器物、饭、田、水、人。'],
    quote: { text: '……', by: '阿嬷 麦娘' }, // 可选
    headline: '《九穗原岁报》头版标题与一句副题',
    hearth: '一句写长明灶这一夜的话（团圆饭 / 灶火 / 守岁灯）。',
    epilogues: { ma: '……', jie: '……', jiu: '……', gu: '……', shu: '……', tuan: '……' },
    next: '一句重玩提示或余韵，不要训导。',
  },
  // newseed, fullgranary, sharedbowl, homeward, bubble, war, emptyhearth, afterglow
};
export const ENDING_ORDER = [...]; // 与 world.js 一致，或直接 re-export
```

九篇总要求：
- 每篇标题固定用上面的题；`no` 按 `ENDING_ORDER`：everlight 1, newseed 2, fullgranary 3, sharedbowl 4, homeward 5, bubble 6, war 7, emptyhearth 8, afterglow 9。
- `tone`：everlight `gold`；newseed `green`；fullgranary `amber`；sharedbowl `amber`；homeward `blue`；bubble `rust`；war `red`；emptyhearth `snow`；afterglow `gold`（可自定更贴切的）。
- 每篇 3–4 段 `body`；每篇 6 条 `epilogues`（`ma/jie/jiu/gu/shu/tuan`），每条 1–2 句，随结局变化，不能六个结局都用同一套。`epilogues` 要允许角色死亡/离开吗？不要写死；可以写「不在灶边」「去了环港」「把信留在桌上」等开放但可信的后果。
- `war` 与 `homeward` 要明确提到雾岭、守望骑、谷生；`bubble` 要提到青穗契、谷九娘、欠账；`emptyhearth` 要写出冷清但不是惩罚口吻；`fullgranary` 要写出丰与孤单的对照；`newseed` 要写出新种与老田的张力及可能；`sharedbowl` 要写灾年里的互助与代价；`everlight` 是「善良且会算账 + 留住根」的明亮结局，但不要完美无缺（可以还有小遗憾，如一场没办成的宴、一封信晚到）；`afterglow` 是不完美但过完了的余温。
- 每篇不要提「系统」「数值」「触发条件」。可在字里行间体现判定：如 bubble 有债务、war 有战事、homeward 有停火、emptyhearth 有灶冷。
- `everlight`/`newseed` 不要出现「你赢了」；`afterglow` 不要写成失败。

---

## 5. 人物志、五席志、图志、灯下场景（`codex.js` / `dossiers.js` / `heart.js` / `docs/world-bible.md`）

### 5.1 `dossiers.js`

```js
export const PEOPLE_DOSSIERS = {
  ma: { id:'ma', name:'麦娘', relation:'阿嬷', role:'长明灶老灶主', age:74, 
        tagline:'…', looks:'…', story:['…','…','…'], notices:['…','…','…'], 
        wish:'…', fear:'…', bondLines:[{min:80,text:'…'},{min:65,text:'…'},{min:50,text:'…'},{min:35,text:'…'},{min:0,text:'…'}] },
  jie, jiu, gu, shu, tuan
};
export const FACTION_DOSSIERS = {
  council: { id, name, short, lead, tagline, story:['…','…'], trustLines:[{min:70,text:'…'}, {min:55,text:'…'}, {min:40,text:'…'}, {min:0,text:'…'}], shadow:'…' },
  canal, guild, watch, seed
};
export const PLACE_DOSSIERS = {
  home: { id, name, kicker, story:['…','…'], detail:'…' },
  fields, canal, market, watch, seedhall
};
```

- `story` 2–4 段，具体、有来历、有缺点；`notices` 是「你留意到的」三条小细节；`wish`/`fear` 各一句。
- `bondLines` 五档（80/65/50/35/0 起），写「此刻你与这个人」，不要只写「你对他很好」。
- 五席 `shadow` 写这个席位的私心/盲点/难处，避免脸谱化。`trustLines` 四档。
- 地点志 2–3 段短文，写可看可闻的细节。

### 5.2 `codex.js`（游戏内图志，8 章）

```js
export const CODEX = [
  { id:'star', no:'01', title:'星与壤', en:'THE THIRD PLANET', kicker:'…', 
    blocks:[ {type:'p', text:'…'}, {type:'facts', items:[{label:'…', value:'…'}]}, {type:'quote', text:'…', by:'…'}, ... ] },
  ...
];
```

支持的 block：`p`（段落）、`h`（小标题）、`quote`（text/by）、`facts`（items:[{label,value,note?}]）、`cards`（items:[{title,text,tag?}]）、`timeline`（items:[{when,text}]）、`list`（items:[string]）、`note`（text）、`map`（无内容，UI 画长明庄舆图，放在第 3 章开篇）。
**章节固定如下**（标题可保留原样，kicker/en 自拟）：
1. `star` **星与壤** — 丰垣、金稔、六星、镰月、水与黄土、金穗带、54% 口粮、九穗原；从轨道上看金潮。
2. `kin` **禾裔与灶** — 长夏计划、禾化、穗耳绒尾低鸣、灶与家族、家礼（同灶不隔夜、留一口、不空手、头镰、留种、守岁灯）、温顺的代价（别只唱赞歌）。
3. `home` **长明庄** — 舆图 `map`；长明灶与六处地点；63 灶 284 人；六人各一句；五席 cards；日常一天。
4. `land` **五谷与农时** — 五块田、五谷、百穗老种与金穗九号、天气与十二候、田的五本账、收成与霜；用散文+小标题，不写成说明书（玩法规则在界面与帮助里另有）。
5. `water` **云渠与水簿** — 云渠 history、水筹、轮灌、渠工社、旱风、与雾岭水窖的牵连、阿黍/堰生。
6. `market` **青穗契与金潮** — 金穗粜行、金桥墟、穗券、青穗契、青苗贷、义仓、白穗案（304）、星垦署与丰年粮约、金潮怎么涨怎么落、五席的立场。
7. `ridge` **雾岭与守望** — 北麓牧盟、山耳支、霜约、七夜边衅、守望骑、雾岭水窖、轻战到底轻在哪（夜火、麦秸、牛群、商路、征粮、劳役，不是宏大战争）、归犁。
8. `year` **十二候与年景** — 十二候名字与气息、长明灶的日历、九种年景的题签（不剧透正文；可写「什么样的选择把人带到什么样的年景」）、给新穗守的三句话。

要求：至少 8 章、每章 4–8 blocks、全篇约 4500–6500 汉字。信息要新，不重复说明书；细节要有用、可引用。`map` block 放在 `home` 章最前面。

### 5.3 `heart.js`（灯下场景）

8 个 action id（`ma, jie, jiu, gu, shu, tuan, council, hall`），每个给 **3 段** 可轮换的小场景，共 24 段；每段 80–160 字，含一个具体动作/物件/对白，能独立成立。

```js
export const HEART_SCENES = {
  ma: [
    { title:'…', paras:['…','…'], quote:{ text:'…', by:'阿嬷 麦娘' } },
    { ... }, { ... }
  ], ...
};
export function getHeartScene(actionId, state) {
  // 以 state.heartCounts[actionId]（已含本次）与前次选择/状态选一段，越界时回环/取最后。
  // 可依据 state.flags 做小变化；必须总能返回一个有效场景。
}
```

- 场景要贴合 `world.js` 的 `HEART_ACTIONS`：`ma` 灶边理穗、`jie` 灯下拣种、`jiu` 盘账、`gu` 守夜、`shu` 渠上、`tuan` 草人、`council` 听会、`hall` 讲古。
- 避免和事件正文重复；不写系统数值（效果在界面显示）。
- 三次可以是时间推进（春/夏/秋或第一次/熟了以后/入冬），也可以因状态微调。

### 5.4 `docs/world-bible.md`

约 9,000–13,000 汉字，10 章左右：星与壤；禾裔与灶（生理、历史、礼俗、社会性格与代价）；九穗原与长明庄（地理、地点、六人、五席）；五谷与农时（五块田、作物、种子、天气、十二候）；云渠与水簿；金穗粜行与白穗案（经济、穗券、青穗契、青苗贷、义仓、304 年危机、星垦署）；雾岭、北麓与守望（边衅史、霜约、轻战机制）；金潮之年（312 年开局、你的一年、事件背后的地缘经济）；九种年景（可含判定思路但不露骨剧透）；风物志/词典/时间线/致谢。世界志是供创作者和维护者读的主设定源，可以比图志更系统、更冷静；请与 `world.js` 数值一致。用 Markdown，允许表格。

---

## 6. 文案验收清单

- 没有占位符、没有 TODO、没有「（此处补…）」；每段都是成稿。
- 不出现系统 id 当作世界名词（如「你的 family 很高」）；不出现现实品牌、现代网络梗、英文缩写堆砌（英文只作小标题装饰）。
- 所有人物名、地名、作物名、机构名与 `world.js` 及本文一致。
- 不写性化内容；不写幼态恋爱；不丑化北麓牧盟/粜行/星垦署；不把「更和善」写成完美无缺。
- 文本中避免直接把“猫娘”当自称；可用“穗耳”“绒尾”“禾裔”“耳朵”“尾巴”。
- 结局与事件里不要写现实政治隐喻；保持这个架空世界的自洽。
- 每写完一文件，用 `node --check`/`node -e "import(...)"` 验证模块可加载。
