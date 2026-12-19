// 《晞壤 · 心潮》十二旬旬事
// 一季十二旬，每旬一件必须回应的旬事（EVENTS 按 turn 1..12 一一对应，id e01..e12）。
// 每事件恰好 3 个选项；每个选项的 outcome 都带：
//   title / text（2–4 句）/ effects（stats）/ macro（prices·jobs·debt）/ factions（五方）/
//   bonds（五人）/ flags / news（1–2 条盐垭短讯）。
// 选项没有标准答案：每个选项都有得有失，或者在不同人群之间再分配。
// 数值幅度约定：stats 关键项 ±3~8；prices ±3~8；debt ±5~12；jobs ±2~6；factions ±2~8；bonds ±2~7。
//
// ─────────────────────────────────────────────────────────────────────────────
// 旗标总表（本文件用到的全部 flags；每个选项恰好设置一个）
// ─────────────────────────────────────────────────────────────────────────────
// 【井】
//   well_night      初霜夜先蹲下来听开副闸的人说完——不封闸、不罚人，把夜闸的事留给公议
//   well_strict     初霜夜按《井约》办：封闸、记名、罚工，规矩一寸不让
//   well_borrow     把初霜夜用掉的水记成明账「夜借」，挂在南坡名下，限秋后还清
//   covenant_tiered 井约重审采纳「阶梯滴票」：第一格水不涨价，超量按阶梯累进
//   covenant_market 井约重审采纳「按亩竞水」：水价由出价决定，水往高价处流
//   covenant_assembly 井约重审交给全城公议：三百把椅子、三天共感席，排出一张配水表
//   rain_harvest    盐雨全城接进荒池，洗盐池、救盐藻
//   rain_sow        借盐雨的湿土补种最后两袋沙麦，赌霜前抽穗
//   rain_joy        先把桶放下，让孩子在盐雨里淋一会儿
// 【债】
//   debt_small_first 先兑街坊的小额灯签（二十光铢以下），大灯债宽限加息
//   debt_haircut    所有灯签不分大小，一律按四成二一刀切折兑
//   debt_takeover   回岸商团接管灯所、债转股——灯签照兑，灯所听回岸的
//   sunyard_saved   不裁人，把最后一锅盐当场分给街坊
//   sunyard_coop    晒场改街坊合股：留用三十人，工钱一半折盐与灯签，亏本共担
//   sunyard_sold    卖掉最后一锅盐、裁掉四十七人，工钱当旬结清
//   grain_pledge    签归雁大契：以明年盐与暖硼作抵，先支大粮
//   grain_limited   只签够吃到霜降的救命粮，现钱现结，不押明年
//   border_market   向砾洲开互市：界碑两侧摆摊，用盐换沙麦
// 【界】
//   north_shared    拎一壶盐茶过界和谈：听风台共用，夜里各退一里
//   north_firm      北哨加哨守台，一寸不让
//   north_water     七号潜流先让三成水，换对面撤下听风台
//   storm_shelter   盐尘暴里开风门，收留砾洲的驮队与驮夫
//   storm_home      先护南坡旧院的老人与心塔病房，风门不开
//   storm_grab      趁风沙抢修七号潜流三号闸
// 【心】
//   power_care      长昼限电先保心塔与母井：灯不灭、泵不停
//   power_economy   长昼限电先保冷库与晒场工钱：让机器先转
//   cool_night      把电摊给街坊，开一夜共享凉夜
//   little_lights   长夜节照常点「无名灯」，为没留下名字的人
//   festival_cash   灯会折成灯票，发给最缺灯的人
//   no_festival     今年不点灯，把灯油与灯布拨给井泵和病房
// 【账】
//   ledger_open     把匿名账本与义仓私粮摊到灯下：公开经手、当众追责
//   ledger_sealed   先封存账本、照原价开秤稳灯价，过了潮生祭再算
//   ledger_people   交给工盟与街坊共审，当众把账一页页念明
// 【终局】（e12 三选一，潮生祭上的分量；选后即入夜判定）
//   tide_covenant   签《共潮约》：七号潜流按水线共管、灯所账目公开、界碑两侧互市共哨，停火再续十二年
//   hold_home       拒签共约，先保盐垭：配额紧着自家、北哨加岗、余粮入仓；界险随之推高
//   tide_vote       把潮生祭的决定交给全城公投：一人一票，街坊自己选、自己担
//
// 说明：行动旗（heardWell / walkedSunyard / tendedMarket / heardNorth / satCircle / wroteLetter_<npc>）
// 由 actions.js 的行动设置，不在本文件中使用；结尾/书信可读取它们。

export const EVENTS = [
  // ───────────────────────────── 第一幕 · 旱（1–4） ─────────────────────────────
  {
    id: 'e01',
    turn: 1,
    chapter: '第一幕 · 旱',
    kicker: '初霜旬 · 井绳收紧',
    title: '井绳短了一指',
    place: '滴井院',
    glyph: 'well',
    lede: '初霜落在井栏上。井绳比昨天短了一指——不是水自己退的，是夜里有人抬了副闸。',
    body: [
      '天还没亮，阿澄就来敲栖沙小院的门。她说昨夜井绳放下去，比前日多等了两拍；井栏边的水痕高了一指，副闸的铁栓歪着，闸底还汪着一小片没渗干的泥。水浇了南坡旧院的三畦沙麦，也灌满了两只旧木桶。',
      '《井约》写得明白：私开副闸，封闸三日，记名罚工。可闸边有人留下半块盐藻饼，还有一只孩子的草鞋。抬闸的是南坡一位快七十岁的旧骨阿婆，屋里躺着发烧的孙子。泉议的人站在台阶下，等你说一句「照章办」。',
      '阿澄把听水绳绕成一个圈，没催你。「水不会自己短一指，」她说，「短的那一指，在人的手里。」',
    ],
    quote: { text: '井不会骗人，只是人常常不肯蹲下来听。', who: '阿澄' },
    options: [
      {
        id: 'listen',
        label: '先蹲下来，听她为什么抬闸',
        hint: '《井约》先放一放，把耳朵放低。',
        outcome: {
          title: '听见了夜里那半桶水',
          text: '你在井台边蹲下，听阿婆把话说完：孙子烧了一夜，药要水，脸也要擦。围着的打水人没人吭声，末了有人把自己的水票撕下半张，放进她的桶里。阿澄把副闸的封条贴回去，又在井簿上添了一行「夜借，待议」——字写得轻，规矩没有全断。',
          effects: { trust: 5, burnout: -2, standing: 1, water: -1 },
          macro: {},
          factions: { council: -2, workers: 2, healers: 2 },
          bonds: { cheng: 4, wenjin: 1 },
          flags: ['well_night'],
          news: [
            '《盐垭旬报》：初霜夜副闸被抬，泉议称「先听再议」',
            '南坡旧院三畦沙麦得水，井簿添「夜借」一行',
          ],
        },
      },
      {
        id: 'strict',
        label: '照《井约》办：封闸、记名、罚工',
        hint: '今天弯一次规矩，明天就直不回来。',
        outcome: {
          title: '闸封上了，名字也记下了',
          text: '泉议的人当场贴了封条，阿婆的名字被工整地记进井簿，三日的罚工折算成九桶水。打水的人默默排回长队，队伍比平日安静。阿澄把封条按平，低声说：「规矩是护井的，可护井的人今晚烧什么？」她没等你回答，先去给那孩子送了一碗灯藓茶。',
          effects: { water: 2, standing: 2, trust: -3, burnout: 1 },
          macro: {},
          factions: { council: 5, merchants: 2, workers: -3, healers: -1 },
          bonds: { cheng: -1 },
          flags: ['well_strict'],
          news: [
            '《盐垭旬报》：副闸按《井约》查封，南坡阿婆记名罚工',
            '井簿添新例：私开副闸，罚水九桶',
          ],
        },
      },
      {
        id: 'borrow',
        label: '把这一夜的水记成借账，明处还',
        hint: '水先救急，账上不许糊涂。',
        outcome: {
          title: '借出去的水，记在了明处',
          text: '你让阿澄把副闸重新打开，把这一夜用掉的水按桶记在井簿上，挂在南坡名下，限秋后还清。泉议的人皱着眉，终究没撕那页账。阿婆的儿子天不亮就去晒场找零工，说欠井的水，人来还。只是排队的街坊议论开了：听汐使的笔，原来也会给水开后门。',
          effects: { trust: 3, standing: 1, water: -1, burnout: -1 },
          macro: {},
          factions: { council: -2, workers: 4, healers: 3, merchants: -1 },
          bonds: { cheng: 3, wenjin: 2 },
          flags: ['well_borrow'],
          news: [
            '《盐垭旬报》：副闸改「夜借」，秋后还水',
            '晒场来了个找零工的南坡后生',
          ],
        },
      },
    ],
  },

  {
    id: 'e02',
    turn: 2,
    chapter: '第一幕 · 旱',
    kicker: '盐信旬 · 回岸来的信车',
    title: '灯债的到期日',
    place: '铃栈 · 灯所',
    glyph: 'coin',
    lede: '回岸的信车进了关。车辙里夹着盐，信封上只有一行字：大灯债六千光铢，今日到期。',
    body: [
      '灯所门口从辰时站到了午后。公账上能动的现钱是八百六十光铢；大灯债六千，街坊的小灯签加起来也有一千九百多。霍原把三张纸摊在柜台上，指节敲了敲：「我不逼你们今天全还。可今天得有个章法。」',
      '罗阑站在旁边打算盘，墨蹭在袖口。他低声补了一句：灯签是街坊攒了半辈子的东西，大灯债是商团从回岸带回来的账，两样都真，两样都疼。先兑街坊的小票，商团这边的到期日就要往后挪；按比例一刀切，谁也别说偏心，可谁也拿不回全数；让商团接管，账面立刻干净，只是灯所往后姓什么，就不好说了。',
      '窗外的信车还没卸完，车铃在风里响得人心里发空。',
    ],
    quote: { text: '三张纸，选哪张都得有人少拿钱。你们定，我来记。', who: '罗阑' },
    options: [
      {
        id: 'small_first',
        label: '先兑街坊的小额灯签',
        hint: '攥着几张票的人，先拿到现钱。',
        outcome: {
          title: '小票先兑，大票先等',
          text: '灯所门口支起三张长桌，按户先兑二十光铢以下的小灯签，铜板落进碗里的声音一直响到掌灯。有人当场买了两袋沙麦，有人把兑来的钱又塞回灯所，说先给更急的。霍原把那张到期函折好收进袖子，耳朵压得很低：宽限的利钱，他会照章加上去。',
          effects: { trust: 4, livelihood: 4, burnout: -1, standing: 2 },
          macro: { debt: 8, prices: 2 },
          factions: { workers: 4, healers: 2, council: 2, merchants: -5 },
          bonds: { luolan: 2 },
          flags: ['debt_small_first'],
          news: [
            '灯所开兑小额灯签，首日兑出 860 光铢',
            '霍原：宽限的利钱照章加计',
          ],
        },
      },
      {
        id: 'haircut',
        label: '按比例一刀切，所有灯签同折',
        hint: '公平得像尺，也冷得像尺。',
        outcome: {
          title: '一把尺子量到底',
          text: '灯所门口贴出告示：不分街坊与商团，每光铢灯签一律折兑四成二。没有长队，也没有吵闹，大家各自低头算自己的那几张纸。攒了半辈子灯签的阿婆把告示读了三遍，把纸折好，说：「至少公平。」霍原难得没有多话，只让账房把销账的印盖整齐。',
          effects: { trust: -2, livelihood: -3, burnout: 1, standing: 2 },
          macro: { debt: -12, prices: -3, jobs: -1 },
          factions: { council: 3, merchants: 2, workers: -4, healers: -2 },
          bonds: { luolan: 3, cheng: -1 },
          flags: ['debt_haircut'],
          news: [
            '灯所告示：灯签不分大小，一律四成二折兑',
            '灯债压力回落，小额储户叫苦',
          ],
        },
      },
      {
        id: 'takeover',
        label: '让商团接管灯所，债转股',
        hint: '兑付先稳住，账本从此姓回岸。',
        outcome: {
          title: '灯所换了掌柜',
          text: '霍原在接管书上落了印，商团的账房当天就搬进了灯所二楼。灯签照兑，柜台上再加一盆炭火，排队的人先松了口气。可新规矩也跟着贴出来：兑付要抽半成手续费，灯所往后放多少贷、收多少息，得回岸的分号点头。罗阑收算盘的时候没抬头，只把原来那本旧账收进了自己的抽屉。',
          effects: { trust: -4, livelihood: 3, standing: -1, burnout: 2 },
          macro: { debt: -12, prices: -1, jobs: 1 },
          factions: { merchants: 8, workers: -5, council: -3, healers: -1 },
          bonds: { luolan: 4 },
          flags: ['debt_takeover'],
          news: [
            '回岸商团接管灯所，灯签即日起照兑',
            '灯所新规：兑付抽半成，放贷须回岸点头',
          ],
        },
      },
    ],
  },

  {
    id: 'e03',
    turn: 3,
    chapter: '第一幕 · 旱',
    kicker: '灯市旬 · 市集灯亮得比往常早',
    title: '最后一锅盐',
    place: '晒场',
    glyph: 'sun',
    lede: '灯市还没开，晒场先暗了一半。选矿棚门口贴着四十七个名字，最后一锅盐已经被回岸的买家问了三回价。',
    body: [
      '闻烬领着四十多人坐在盐田里。没人喊，也没人走，耙子横在膝上，像一排沉默的栅栏。她说：「要裁就裁，先把账念给大伙听。」名单上四十七个人，从十九岁的学徒到五十六岁的选矿工，都是晒场的手。',
      '霍原那边给的价不低，够结清这旬的工钱；只一点——卖了这锅盐，晒场就真的空了，下一季的盐藻还种不种、谁来种，没人肯给准话。灯所的账上，也等着这笔进项。',
      '日头偏西，盐田泛着白光。闻烬把自己那只缺了一角的左耳朝你摊开，等你走过去。',
    ],
    quote: { text: '别替我们难过，替我们把账算清楚。', who: '闻烬' },
    options: [
      {
        id: 'saved',
        label: '不裁人，把最后一锅盐分给街坊',
        hint: '人保住了，账上要漏一个大洞。',
        outcome: {
          title: '锅盖一掀，围上来一圈人',
          text: '你让闻烬把最后一锅盐当场起锅，按户分给街坊，四十七个名字一个一个从名单上划掉。盐还烫手，分到的人拿碗、拿布、拿孩子的旧帽子接着。回岸的买家空了手回去，灯所少了那笔进项。闻烬把名单折好，夹进蓝布面小本塞回胸口，说：「今夜工盟的灶，管你一碗。」',
          effects: { food: 5, trust: 5, livelihood: 2, standing: 2 },
          macro: { debt: 8, prices: 3, jobs: 3 },
          factions: { workers: 8, council: -1, merchants: -6 },
          bonds: { wenjin: 7 },
          flags: ['sunyard_saved'],
          news: [
            '晒场最后一锅盐分给街坊，四十七人留场',
            '回岸买家空手离场，灯所进项落空',
          ],
        },
      },
      {
        id: 'coop',
        label: '晒场改街坊合股，工钱折成盐',
        hint: '人人有份，人人也要共担赔本。',
        outcome: {
          title: '晒场多了两百多个东家',
          text: '你请罗阑连夜写了一份合股契：晒场不关门，四十七人留下三十个，工钱一半折成盐和灯签，街坊按户入股、按股分盐。罗阑把算珠拨了三个来回，说这是笔「谁也占不到便宜」的账。闻烬第一个按了手印，又盯着契上那条「亏本共担」看了很久。',
          effects: { trust: 3, livelihood: 2, food: 2, burnout: 1 },
          macro: { jobs: 4, debt: 4, prices: -1 },
          factions: { workers: 5, merchants: 1, council: 2 },
          bonds: { wenjin: 5, luolan: 3 },
          flags: ['sunyard_coop'],
          news: [
            '晒场改街坊合股，留用三十人、工钱折盐',
            '合股契立：「亏本共担」四字无人敢笑',
          ],
        },
      },
      {
        id: 'sold',
        label: '卖锅、裁人，把工钱一旬结清',
        hint: '账能平，可那四十七双耳朵会记住。',
        outcome: {
          title: '工钱结清了，盐田空了',
          text: '最后一锅盐被回岸的驮车拉走，工钱一文不欠地发到每个人手里。四十七个人在晒场门口排了最后一次队，有人收好钱去问别的零工，有人把工牌放在田埂上就走了。闻烬没有闹，只把一张工盟的旧旗叠好，说：「你替账算了，也替我们记着。」晒场安静得能听见盐粒落地的声音。',
          effects: { livelihood: -3, trust: -3, food: 1, burnout: 1 },
          macro: { debt: -8, prices: -2, jobs: -4 },
          factions: { merchants: 6, council: 2, workers: -7 },
          bonds: { wenjin: -4, luolan: 2 },
          flags: ['sunyard_sold'],
          news: [
            '晒场卖锅裁四十七人，工钱当旬结清',
            '灯所进项到账，有工率再降',
          ],
        },
      },
    ],
  },

  {
    id: 'e04',
    turn: 4,
    chapter: '第一幕 · 旱',
    kicker: '风信旬 · 北风起，空炮三响',
    title: '北风里的三声空炮',
    place: '北哨 · 界碑',
    glyph: 'tower',
    lede: '北风把界碑上的浮灰吹干净了。三声空炮从界岭那边滚过来——不伤人，只提醒你：离潮生祭只剩八旬，停火约快到期了。',
    body: [
      '天刚亮，砾洲的守水人乌勒带着人上了界碑边那座废了三年的听风台。他们没带火器，只带了三面旧旗、两桶水，和一门朝天放空炮的蜂鸣机。三响过后，北哨的警铃响到一半，被祁岚亲手按住了。',
      '停火约是归历 201 年签的，每十二年一签，今年潮生祭到期。祁岚的左肩在阴天里还疼；她把望远镜搁下，说：「他们不是来打的。他们是在说——你们的水，也少了吧？」',
      '泉议里有人要「硬气一点」，晒场有人在问「凭什么让」；界岭那边的水线，确实一旬比一旬低。初霜旬夜闸那一指水，界碑这边竟也听说了。',
    ],
    quote: { text: '我们不是不怕，只是学会了不让害怕替我们扣扳机。', who: '祁岚' },
    options: [
      {
        id: 'shared',
        label: '拎一壶水过界，请对面下台来谈',
        hint: '先把炮口空着，把话放上桌。',
        outcome: {
          title: '听风台上，两壶茶并排放着',
          text: '你和祁岚拎着一壶盐茶上了界碑。乌勒把空炮的引线收好，先给你们回倒了一碗茶——倒得满到碗沿，溢出来一点；他问的第一句话是：「你们母井还剩几成？」谈了半日，两边约定听风台共用、夜里各退一里，把「三不」重新念了一遍。泉议里有人说你软；祁岚把空炮的弹壳捡回来，压在了哨簿底下。',
          effects: { border: -8, trust: 3, standing: -1 },
          macro: {},
          factions: { council: -3, wardens: 4, merchants: 2, healers: 2 },
          bonds: { qilan: 5 },
          flags: ['north_shared'],
          news: [
            '界碑两边共用听风台，空炮未再响',
            '泉议有人批评：这一壶茶端得太软',
          ],
        },
      },
      {
        id: 'firm',
        label: '加哨守台，一步也不让',
        hint: '空炮不伤人，可退一步就会有第二步。',
        outcome: {
          title: '界碑边的灯，多亮了两夜',
          text: '北哨当夜加了两班岗，听风台上重新插回了盐垭的旗。对面的灯也亮了起来，两边的炮口隔着界碑对望，谁都没有退回营地。空炮没再响，可巡夜的年轻人开始把耳朵贴在风里睡觉。祁岚按了按左肩，说：「守住了，只是这东西，离响又近了一步。」',
          effects: { border: 8, standing: 3, trust: -2, burnout: 1 },
          macro: {},
          factions: { council: 4, wardens: 3, merchants: -1, healers: -2, workers: -1 },
          bonds: { qilan: -2 },
          flags: ['north_firm'],
          news: [
            '北哨加哨，界碑两侧炮口对望',
            '泉议定调：界碑一步不让',
          ],
        },
      },
      {
        id: 'water',
        label: '先让三成水，把水线让回去',
        hint: '水退了，井也退了；也许能换来一季太平。',
        outcome: {
          title: '三成水，顺着暗河流向界岭',
          text: '你让灯所把七号潜流三号闸的配额让出三成。对面第二天就撤下了听风台，空炮的炮衣重新罩上。祁岚说这是这些年最容易的一次退让，也最难听。盐垭的滴票当天就紧了半格，晒场的人蹲在田埂上骂，骂完了还是得挑水。',
          effects: { water: -4, border: -8, trust: -2, standing: 1, livelihood: -1 },
          macro: { prices: 1 },
          factions: { wardens: 4, council: 1, workers: -3, merchants: -1, healers: 1 },
          bonds: { qilan: 4 },
          flags: ['north_water'],
          news: [
            '七号潜流让水三成，砾洲守水人撤下听风台',
            '滴票再紧半格，晒场怨声不小',
          ],
        },
      },
    ],
  },

  // ───────────────────────────── 第二幕 · 潮（5–8） ─────────────────────────────
  {
    id: 'e05',
    turn: 5,
    chapter: '第二幕 · 潮',
    kicker: '泉议旬 · 井约重审',
    title: '井约重审',
    place: '泉议厅',
    glyph: 'scale',
    lede: '《井约》立了一百五十二年了。墙上并排挂着两张纸：一张是发黄的旧约，一张是只剩四成水位的井图。',
    body: [
      '岑望把旧约摊开，宣读那一条从没改过的开头：「水是共有的，井是大家的孩子。」可今年的井图不好看：母井的水位线又落了一指，七号潜流在界岭两边被越抽越深，滴票已经印到了下一旬。',
      '争的是怎么分。晒场的人说，谁种粮谁活着；南坡旧院的人说，先让人喝上水，再谈买卖；商团把账本翻到暖硼那一页，说水价压着不走，谁还肯掏钱修泵。初霜旬那道夜闸的影子还在，没人提，可人人心里都记着那一指水。',
      '岑望请你先开口。议案三份，一字排开。',
    ],
    quote: { text: '慢一点，别让今天的火把明天的井烧干。', who: '岑望' },
    options: [
      {
        id: 'tiered',
        label: '阶梯滴票：人先喝够，田按量加价',
        hint: '第一格水不涨价，多用的人多掏钱。',
        outcome: {
          title: '第一格水，不涨价',
          text: '新约头一条写得朴素：每户前二十桶水按旧价，第二格加三成，第三格翻倍；田里的水滴票按量累进，账目贴在井口。南坡的阿婆数了数自家水票，第一次不用把洗菜水留到第二天。晒场与选矿棚的账上多了一笔开销，闻烬皱着眉，却没再拍桌子。',
          effects: { water: 1, trust: 4, standing: 2, burnout: -1, livelihood: -1 },
          macro: { prices: -1 },
          factions: { council: 5, healers: 4, workers: -1, merchants: -2 },
          bonds: { cheng: 3, lingzhou: 2 },
          flags: ['covenant_tiered'],
          news: [
            '泉议通过阶梯滴票：首格水不涨价',
            '阶梯水价落地，晒场与选矿棚成本上浮',
          ],
        },
      },
      {
        id: 'market',
        label: '按亩竞水：让水价去定谁先浇',
        hint: '水会流去出得起价的那块田。',
        outcome: {
          title: '水往出得起价的地方流',
          text: '竞水第一日，暖硼选矿棚和两家大田把价抬到了新高。灯所多了一笔进项，商团的账上松了半格；小田户蹲在告示前看了一晌午，把滴票收回袖子里。泉议说这是「让水去最值钱的地方」，可谁都看见，南坡那几畦沙麦头一回排在了最后。',
          effects: { water: 1, trust: -3, livelihood: -1, standing: 1 },
          macro: { prices: -2, debt: -5, jobs: 1 },
          factions: { merchants: 5, council: 3, workers: -5, healers: -2 },
          bonds: { luolan: 2, wenjin: -2 },
          flags: ['covenant_market'],
          news: [
            '泉议试水「按亩竞水」，暖硼棚首日夺标',
            '南坡小田户在告示前站了一晌午',
          ],
        },
      },
      {
        id: 'assembly',
        label: '全城公议：让街坊自己排这张水表',
        hint: '开三天共感席，慢，但每个人都得在场。',
        outcome: {
          title: '三天共感席，把水排成了一张表',
          text: '心塔前摆了三百把椅子，从辰时吵到掌灯。头一天有人说「凭什么听你们的」，第二天有人把自家的水票拍了上去，第三天，一张歪歪扭扭的配水表被全场点了头。岑望脸上不好看，还是把印盖了：程序是慢，可这回没人是被绕过去的。聆昼在末席一直没开口，等所有人说完了，才把铜铃摇了一下。',
          effects: { trust: 6, standing: 3, water: 1, burnout: 2 },
          macro: {},
          factions: { workers: 4, healers: 4, council: -2, merchants: -1 },
          bonds: { lingzhou: 4, wenjin: 2, cheng: 2 },
          flags: ['covenant_assembly'],
          news: [
            '全城公议三日，配水表上墙',
            '泉议盖章：程序被街坊推着走了一回',
          ],
        },
      },
    ],
  },

  {
    id: 'e06',
    turn: 6,
    chapter: '第二幕 · 潮',
    kicker: '长昼旬 · 最长的白昼',
    title: '最长的白昼',
    place: '风帆电站',
    glyph: 'sun',
    lede: '归历 213 年最长的白昼，四十六度。风帆转得发烫，配电房的铜片红了一角——电，只够送一半。',
    body: [
      '正午的太阳把风声晒得发脆。新井约的墨还没干，电先不够用了。风帆电站的读数一路飙到顶，老电工把闸把捏得手心出汗：白天的电只有一半能送出去。心塔的病房和长明灯等着，母井的泵等着，晒场的冷库等着，铃栈的灯也等着。',
      '阿澄说井泵不能停，停了这一夜水线就要落；闻烬说冷库里是这一季的盐藻和工钱，化了就真没了；心塔的走廊上还排着中暑的人。太阳要在天上挂足二十九个钟头，谁家先用电，就得谁家先捱热。',
      '配电房的小黑板写了又擦。你手里那支粉笔，就剩半截。',
    ],
    quote: { text: '电就这么多。谁家先停，谁家就先挨这一下午的晒。', who: '闻烬' },
    options: [
      {
        id: 'care',
        label: '先保心塔与母井：灯不能灭，泵不能停',
        hint: '最弱的地方先亮，别处热着等。',
        outcome: {
          title: '母井的泵没有停过',
          text: '水泵把井底的水一桶桶提上来，心塔的长明灯亮着，病房里的十一个孩子睡在湿布帘后面。晒场的冷库停了一下午，化了冰的盐藻只好当天分着吃掉，闻烬把损耗一笔笔记下来。天黑以后，阿澄提着一壶井水去配电房，给守了一天的老电工倒了一碗。',
          effects: { water: 3, trust: 4, burnout: -3, livelihood: -2 },
          macro: { prices: 1 },
          factions: { healers: 5, council: 3, workers: -3, merchants: -1 },
          bonds: { lingzhou: 4, cheng: 3 },
          flags: ['power_care'],
          news: [
            '风帆电站分区供电：心塔与母井优先',
            '冷库停转半日，晒场盐藻当夜分食',
          ],
        },
      },
      {
        id: 'economy',
        label: '保冷库与工钱：让机器先转',
        hint: '盐藻和工钱都在冷库里，化了就没了。',
        outcome: {
          title: '冷库的灯没灭，机器还在响',
          text: '冷库的压缩机重新响了起来，选矿棚的鼓风机跟上，晒场的人当天领到了工钱。心塔的病床摇了一下午蒲扇，聆昼把长明灯的灯芯拨短了一截，说「亮着就行」。阿澄在井台边守到半夜，用桶一点点把水提上来补泵——第二天的水线，终究还是落了一指。',
          effects: { food: 3, livelihood: 3, trust: -2, burnout: 2, water: -1 },
          macro: { jobs: 2, prices: -1 },
          factions: { workers: 5, merchants: 3, healers: -3, council: -1 },
          bonds: { wenjin: 4 },
          flags: ['power_economy'],
          news: [
            '冷库与选矿棚优先供电，晒场当日发薪',
            '心塔病房停电半日，长明灯拨短灯芯',
          ],
        },
      },
      {
        id: 'cool_night',
        label: '把电摊给街坊，开一夜共享凉夜',
        hint: '白天咬牙撑，夜里把风借给所有人。',
        outcome: {
          title: '凉棚里睡得着觉了',
          text: '天黑以后，你让电工把电分给街坊：铃栈口、晒场门、滴井院下各拉一排灯绳，水雾风扇转起来，凉席从各家门口一直铺到街心。孩子在风里睡熟了，大人低声说话，谁也没问明天。机器停了一夜，心塔的病房只剩下两盏小灯；第二天清晨，晒场的冷库化了一半。',
          effects: { trust: 5, burnout: -4, livelihood: 1, food: -2, water: -1 },
          macro: { prices: 1, jobs: -1 },
          factions: { healers: 3, workers: 2, merchants: -2, council: 1 },
          bonds: { lingzhou: 3, cheng: 2 },
          flags: ['cool_night'],
          news: [
            '全城共享凉夜：三处凉棚通宵开灯',
            '冷库与病房让电，损失待算',
          ],
        },
      },
    ],
  },

  {
    id: 'e07',
    turn: 7,
    chapter: '第二幕 · 潮',
    kicker: '双月旬 · 双月同辉，长夜节',
    title: '双月之下，灯为谁亮',
    place: '心塔',
    glyph: 'moon',
    lede: '盐月与铃月一同升起来，这一夜本该满城点灯。可灯油涨了价，心塔账上还记着上一回长夜节欠下的灯布钱。',
    body: [
      '长夜节跟着月亮走，今年落在第七旬：双月同辉，全城点「无名灯」——灯上不写名字，只写一句没来得及说出口的话。上一回双月同辉，灯从窗台、井台一路亮到界碑，旧战里没回来的人，都有一盏灯替他们亮着；祁岚把北哨抽屉里那本没封皮的「未归人」名册也带来了。这回灯油三倍价，灯布钱还欠着，泉议的账上只剩一笔紧巴巴的余数。',
      '街坊早早把旧灯罩擦了出来；孩子们在广场上追着月影跑。聆昼抱着铜铃站在台阶上，问你：「灯为谁亮，今年得有个说法。」',
      '灯所门口贴了张纸：灯会折成灯票，能换半个月的亮。有人看完，把灯罩又抱回了家。',
    ],
    quote: { text: '灯不是点给月亮看的。今年点给谁看，你得定。', who: '聆昼' },
    options: [
      {
        id: 'little_lights',
        label: '照常点无名灯，为没留下名字的人',
        hint: '灯油不便宜，可有些名字不能省。',
        outcome: {
          title: '长夜节的灯，从心塔亮到井边',
          text: '满城把灯点了。没有往年那么多鞭炮与彩绸，可每一盏无名灯上都有一行小字，不写名字：有人写「界碑第三哨」，有人写「南坡老盐匠」，有人只写「去年冬天」。聆昼摇着铜铃，从心塔走到井边，念到哪一句，人群里就有人轻轻应一声「在」。灯油烧掉了一笔不小的钱，灯所的人连夜去补了三次油。',
          effects: { trust: 5, burnout: -3, standing: 2, livelihood: -1 },
          macro: { prices: 2 },
          factions: { healers: 5, workers: 2, council: 2, merchants: -2 },
          bonds: { lingzhou: 4, qilan: 3, cheng: 2 },
          flags: ['little_lights'],
          news: [
            '长夜节无名灯点亮全城，灯油三度告急',
            '心塔至井边，无名灯不写名字，念到的人应「在」',
          ],
        },
      },
      {
        id: 'festival_cash',
        label: '把灯会折成灯票，发给最缺灯的人',
        hint: '把一夜的热闹，换炕头半个月的亮。',
        outcome: {
          title: '领灯票的队伍，从心塔排到铃栈',
          text: '灯会不办了，省下的灯油、灯布与彩绸折成灯票，按户发到最缺灯的人手里。长夜节这一晚，广场暗着，可家家灶上亮着：有人拿灯票换了半月灯油，有人换了药。几位老人把灯罩擦干净又收进柜子，说等明年。聆昼抱着铜铃站了很久，到底没摇。',
          effects: { livelihood: 4, standing: 1, trust: -2, burnout: 1 },
          macro: { prices: -2, debt: -2 },
          factions: { council: 3, workers: 3, merchants: 2, healers: -3 },
          bonds: { luolan: 2, cheng: 1 },
          flags: ['festival_cash'],
          news: [
            '长夜节灯会折灯票，按户发到灶头',
            '心塔广场无灯，领票队伍排到铃栈',
          ],
        },
      },
      {
        id: 'no_festival',
        label: '今年不点灯，灯油留给井和病房',
        hint: '长夜节年年有，今晚的灯要先照更急处。',
        outcome: {
          title: '长夜节的锣没有响',
          text: '你宣布长夜节从简：灯油和灯布的钱拨去买泵油、添病房的冰，广场上的灯绳一根都没拉。街上早早熄了灯，有孩子蹲在门口哭，大人把旧灯罩收进柜子，没说什么。泉议的人松了口气，心塔的病房当夜多了一台水雾扇；只是第二天，有人在你窗台下放了一只没点过的灯罩。',
          effects: { water: 1, livelihood: 1, trust: -3, burnout: 2 },
          macro: { prices: -1, debt: -3 },
          factions: { council: 3, healers: 2, workers: -2, merchants: -1 },
          bonds: { qilan: -1, cheng: 2, lingzhou: 1 },
          flags: ['no_festival'],
          news: [
            '潮生祭前长夜节从简，灯油改拨井泵',
            '广场无灯，有孩子蹲在门口哭',
          ],
        },
      },
    ],
  },

  {
    id: 'e08',
    turn: 8,
    chapter: '第二幕 · 潮',
    kicker: '枯信旬 · 盐尘暴提前',
    title: '盐尘暴来的那一天',
    place: '风门 · 北哨',
    glyph: 'storm',
    lede: '盐尘暴比历书早来了四天。天在午时暗成赤褐色，能见度不到十步；风门那头，传来砾洲驮队的驮铃。',
    body: [
      '风是忽然压过来的。晒场先被吞掉，接着是铃栈的灯；盐粒打在门板上，像有人撒了一夜铁砂。风门是界岭上两扇旧盐板钉成的大门，也是北面唯一能挡住沙的地方，此刻还闩着。门的外头，是砾洲的十二头沙脊羊和五个驮夫；他们从界岭那边来，说是给盐垭送过水线的旧邻，领头的老驮夫还捎来乌勒的一句话：「先对一遍数。」',
      '同一天，南坡旧院的屋顶才补了一半，四十多位旧骨老人缩在漏风的堂屋里；心塔病房的窗被风沙打破了角，病人往里挪。界岭脚下，七号潜流三号闸被盐尘埋到了顶——这夜不掏，下一旬的水就送不上来。',
      '你只有一双耳朵、一双手和一句能让人听的话。风里传来驮铃，一声比一声轻。该先开哪一扇门？',
    ],
    quote: { text: '我听得出风里有几个人。你先说，先救哪边。', who: '祁岚' },
    options: [
      {
        id: 'shelter',
        label: '开风门，把砾洲驮队接进来避风',
        hint: '门一开，风沙和猜忌都跟着进来。',
        outcome: {
          title: '风门开了，驮铃在城里响了一夜',
          text: '你和祁岚抬起风门的木闩，把五个驮夫和十二头羊让进了门洞。北哨的年轻人把声矢收进皮套，腾出半间哨房；乌勒的驮队里有个老驮夫解下水囊，先递给了南坡来的孩子。后半夜，风门还是漏了沙，南坡的屋顶没补完的那一角被掀开；心塔病房的窗，是驮夫们拿羊毡钉上的。',
          effects: { border: -8, trust: 4, standing: 2, food: -2, water: -1, burnout: 1 },
          macro: { prices: 1 },
          factions: { wardens: 4, healers: -2, council: -1, workers: -1, merchants: 1 },
          bonds: { qilan: 5, cheng: 1 },
          flags: ['storm_shelter'],
          news: [
            '风门开：砾洲驮队入城避风，驮铃响了一夜',
            '南坡屋顶被掀一角，病房窗由驮夫补上',
          ],
        },
      },
      {
        id: 'home',
        label: '先护南坡的老人与心塔病房',
        hint: '先救眼前最弱的人，风门留着别开。',
        outcome: {
          title: '南坡的屋顶压住了，病房的窗没碎',
          text: '你把大半人手调去南坡与心塔：旧骨老人的屋顶压上了沙袋，病房的破窗钉上了旧帆布，十一个病人一个没少。风门始终没开，驮铃在门外响到后半夜，渐渐听不见了。天亮清点，砾洲的驮队少了一头羊、添了三个冻伤的人；祁岚站在门里，把耳朵压得很低。',
          effects: { trust: 3, burnout: -2, standing: 1, border: 5, water: -1 },
          macro: {},
          factions: { healers: 5, council: 2, workers: 1, wardens: -3, merchants: 1 },
          bonds: { cheng: 3, lingzhou: 4, qilan: -2 },
          flags: ['storm_home'],
          news: [
            '南坡屋顶与心塔病房无一人走失',
            '风门未开，砾洲驮队三人冻伤',
          ],
        },
      },
      {
        id: 'grab',
        label: '趁风沙抢修七号潜流的三号闸',
        hint: '风沙掩人耳目，也掩着闸底的裂口。',
        outcome: {
          title: '沙里抢出了三号闸',
          text: '你带工盟和北哨的几个老手摸到界岭脚下，把三号闸从盐尘里一寸寸掏出来，拧紧了松脱的闸栓。水脉接上了，下一旬的配给总算有了着落。可你回城时，南坡的屋顶已被风掀去半边，心塔病房的窗碎了两扇；对面也看见有人趁风沙越了界，界碑边的灯又亮了一夜。',
          effects: { water: 5, border: 5, trust: -2, burnout: 2, livelihood: -1 },
          macro: {},
          factions: { workers: 4, council: 3, wardens: 2, healers: -3 },
          bonds: { wenjin: 4, qilan: -1, cheng: -1 },
          flags: ['storm_grab'],
          news: [
            '三号闸抢修成功，七号潜流水脉接上',
            '南坡屋顶被掀、病房碎窗；界碑灯又亮',
          ],
        },
      },
    ],
  },

  // ───────────────────────────── 第三幕 · 界（9–12） ─────────────────────────────
  {
    id: 'e09',
    turn: 9,
    chapter: '第三幕 · 界',
    kicker: '盐雨旬 · 第一场盐雨',
    title: '第一场盐雨',
    place: '晒场 · 荒池',
    glyph: 'rain',
    lede: '八十三天没下雨了。第一滴盐雨砸在盐池的裂缝里，整条街的人都抬起了头。',
    body: [
      '盐尘暴留下的沙还堆在窗台上。雨是午后落下来的，斜斜的，带着一点咸。孩子们先叫起来，大人们从棚里、从井边、从账桌前跑出来，伸手去接。老辈人说，盐雨不是甜雨，不能喝，可它能洗去盐壳、能喂耐盐的沙麦，能把荒了多年的老池子重新灌满。',
      '晒场的沙麦种还剩最后两袋，土正湿得刚好；荒池空了三年，池底的裂口不知道堵不堵得住；心塔的那群孩子，已经八十三天没在雨里疯过了。',
      '雨脚一斜，时间不等人。你站在池埂上，手边的桶和种袋都湿了。',
    ],
    quote: { text: '盐雨不能喝，可它知道哪块地渴。', who: '阿澄' },
    options: [
      {
        id: 'harvest',
        label: '把雨接进荒池，一滴都不让流走',
        hint: '盐雨能洗盐、能浇苗，就是不能喝。',
        outcome: {
          title: '荒池满了，盐池也松了口',
          text: '全城把桶、盆、旧帆布全搬了出来，在池埂上排成三道接水的长龙。荒池一夜涨了半人深，池底那道老裂口被泥糊住；晒场借水洗掉了盐池的厚壳，盐藻池也喝了一回透。孩子的雨衣还没穿好，雨就小了；水保住了，只是没人顾得上玩。',
          effects: { water: 4, food: 2, livelihood: 1, trust: 1, burnout: 1 },
          macro: { prices: -1 },
          factions: { council: 3, workers: 3, merchants: 1, healers: 1 },
          bonds: { cheng: 2, wenjin: 2 },
          flags: ['rain_harvest'],
          news: [
            '盐雨入荒池，一夜涨了半人深',
            '晒场借雨洗盐池，盐藻喝了一回透',
          ],
        },
      },
      {
        id: 'sow',
        label: '借雨补种，赶在霜前种一茬沙麦',
        hint: '种子押下去，赌这几天土不干。',
        outcome: {
          title: '补下的种子，赶在霜前出了芽',
          text: '晒场把最后两袋沙麦种翻下了地，湿土刚好够它们发芽。闻烬领着人连夜补种，连田埂边都点上了豆子；你跟着把最后一垄踩实，鞋里灌满了泥。雨若再撑三天，这一茬就能赶在霜前抽穗；雨要停了，种子就回不来了。荒池只接了半尺，可田里的绿，真的冒头了。',
          effects: { food: 5, water: 1, trust: 2, livelihood: 1, burnout: 1 },
          macro: { prices: -2, jobs: 2 },
          factions: { workers: 5, merchants: 1, council: 1, healers: -1 },
          bonds: { wenjin: 5 },
          flags: ['rain_sow'],
          news: [
            '借雨补种：晒场最后两袋沙麦下地',
            '荒池只接半尺，田埂边冒出绿芽',
          ],
        },
      },
      {
        id: 'joy',
        label: '先让孩子淋一会儿，把耳朵竖起来',
        hint: '八十三天的旱，人心也该湿一湿了。',
        outcome: {
          title: '孩子在盐雨里转圈，大人在檐下笑',
          text: '你朝晒场喊了一声：桶先放下，让孩子淋一会儿。光脚的小家伙们冲进雨里，踩着水洼转圈，大人靠在檐下笑，有人笑着笑着就把脸埋进袖子里。雨下了半个时辰，荒池只浅浅铺了个底，沙麦也误了一日的墒；可这一夜，全城的灯都比平时亮得早。',
          effects: { trust: 5, burnout: -4, water: 1, standing: 1, livelihood: -1 },
          macro: { prices: 1 },
          factions: { healers: 4, workers: 2, council: -1, merchants: -1 },
          bonds: { lingzhou: 3, cheng: 2 },
          flags: ['rain_joy'],
          news: [
            '盐雨里，盐垭的孩子光脚跑了半个时辰',
            '荒池只铺了薄底，晒场误了一日墒',
          ],
        },
      },
    ],
  },

  {
    id: 'e10',
    turn: 10,
    chapter: '第三幕 · 界',
    kicker: '归雁旬 · 回岸商队抵达',
    title: '归雁商队的三张契',
    place: '铃栈',
    glyph: 'caravan',
    lede: '归雁商队进了铃栈，驮铃从街头响到街尾。会首霍原在柜台上摆开三张契：一张厚，一张薄，一张要往界岭那头去。',
    body: [
      '盐雨过后，晒场的人还在补种。归雁商队一年只来一趟；这回他们带来了粮、灯油、药，还有回岸刚打出来的新秤。霍原把茶碗往你面前推了推：盐垭要过冬，总得有粮；商队要交差，总得有货。',
      '头一张契，是以明年的盐与暖硼作抵，先支一笔大粮；第二张薄，只签够吃到霜降的救命粮，现钱现结，不押来年；第三张要往界岭那头去——和砾洲开互市，用盐换他们的沙麦，商队抽一成行佣。罗阑把算盘压在第三张契上，没催，只把灯芯挑亮了些。',
      '窗外驮铃三响，晒场的人在等粮，北哨的人在等一个不打仗的冬天。',
    ],
    quote: { text: '我不催你们签。可粮在车上，车总要走的。', who: '霍原' },
    options: [
      {
        id: 'pledge',
        label: '签大契：以明年盐与暖硼作抵',
        hint: '先吃饱这一季，再说明年的事。',
        outcome: {
          title: '粮车卸空了，明年也押了出去',
          text: '大契一签，商队的粮车当天卸空了半条街。粮仓第一次堆到了门框，街坊领粮时耳朵都朝前摊着。霍原把印泥擦干净，提醒你：明年的盐与暖硼已记在回岸的账上，收成要先过商队的手。罗阑在账本上添了一行，笔尖顿了顿，说这一笔叫「借来的秋天」。',
          effects: { food: 8, trust: 1, standing: 1, burnout: -1 },
          macro: { prices: -3, jobs: 2, debt: 6 },
          factions: { merchants: 6, workers: 4, council: 2, healers: 1 },
          bonds: { luolan: 3 },
          flags: ['grain_pledge'],
          news: [
            '归雁大契落印：粮车卸空，明年盐与暖硼作抵',
            '粮仓堆到门框，街坊领粮耳朵朝前',
          ],
        },
      },
      {
        id: 'limited',
        label: '只签救命粮，不押明年的盐',
        hint: '够吃到霜降就好，欠的越少越好。',
        outcome: {
          title: '只买一季的口粮，不押明年的盐',
          text: '你只签了够吃到霜降的救命粮，现钱现结，没动明年的盐与暖硼。粮仓多了三成，街坊嘴上说「不多」，夜里排队时却没人再回头张望。霍原把厚契收进袖里，笑意淡了些；罗阑倒松了口气，小声说：「不押明年，明年才有得选。」',
          effects: { food: 4, trust: 2, standing: 2, burnout: -1 },
          macro: { prices: -1, debt: 3 },
          factions: { council: 4, workers: 2, healers: 2, merchants: -3 },
          bonds: { luolan: 1 },
          flags: ['grain_limited'],
          news: [
            '只签救命粮：现钱现结，不押来年',
            '粮仓添三成，霍原收契未再多言',
          ],
        },
      },
      {
        id: 'market',
        label: '向砾洲开互市：用盐换他们的麦',
        hint: '把界碑变成柜台，先把生意做起来。',
        outcome: {
          title: '界碑脚下摆开了第一张摊',
          text: '互市头一天，界碑两侧各摆了五张摊：盐垭的盐藻、盐布换砾洲的沙麦、风干羊和一小袋甜雨；乌勒在碑前摆了一壶倒得满满的茶，没带声矢，只带了一本水册。生意做得不算热，可驮夫和街坊蹲在一处挑货，谁也没先提炮口的事。商团少了一门独家的买卖，霍原的脸冷了一日；北哨却有人说，这比空炮好听。',
          effects: { food: 4, livelihood: 2, trust: 2, border: -7, standing: 1, burnout: 1 },
          macro: { prices: -2, jobs: 2, debt: -2 },
          factions: { workers: 3, wardens: 3, healers: 2, council: -2, merchants: -5 },
          bonds: { qilan: 2, luolan: -1 },
          flags: ['border_market'],
          news: [
            '界碑两侧开互市：盐换沙麦，驮夫蹲在一处挑货',
            '商团少了独家买卖，北哨称「比空炮好听」',
          ],
        },
      },
    ],
  },

  {
    id: 'e11',
    turn: 11,
    chapter: '第三幕 · 界',
    kicker: '熄灯旬 · 熄灯夜；匿名账本',
    title: '熄灯夜的那封匿名账',
    place: '栖沙小院',
    glyph: 'ledger',
    lede: '熄灯夜，全城只许点心灯。你推门回院，门缝里掉出一卷盐纸——是灯所旧账的抄件，字迹陌生，纸角还沾着灯油。',
    body: [
      '抄件上对得上的只有两行：去年冬天，灯所账上以「七号潜流维护费」为名转走九百光铢，进了回岸一家早已注销的「同舟行」；同月，南坡旧仓多了二百四十袋沙麦，签字的是义仓，没有印。底下另有一行小字，是罗阑的笔迹：粮是他经手买的，知情的是灯所的老账房；绕「同舟行」这道账，是怕回岸知道盐垭断粮、先把粮价抬上去。',
      '账做得不对，可仓里的麦是真的：四十袋已分给南坡的老人与心塔病房，剩下的压在仓底，等断粮那日再开。账上还夹着一笔六十光铢的「路耗」，是送粮驮夫半夜的脚钱，和老账房给病妻抓药的钱。',
      '匿名的人在末尾写：「你们要的真相，能喂饱谁？」灯油味还没散，这一卷纸，比那二百四十袋沙麦还沉。',
    ],
    quote: { text: '你们要的真相，能喂饱谁？', who: '匿名账本末页' },
    options: [
      {
        id: 'open',
        label: '把账本和私粮都摊到灯下',
        hint: '让全城看清每一袋麦从哪来、到哪去。',
        outcome: {
          title: '灯全熄着，账本摊在灯下',
          text: '你把抄件贴在灯所门口，又请聆昼把领粮的名册摆出来，罗阑当众认下经手买粮的来龙去脉。头一阵是骂声，后来有人算完账，发现这旬灯价没涨反落，声音就低了。泉议脸上挂不住，商团连夜把罗阑停了职；可南坡的粮袋，到底被街坊一袋袋数明白了。',
          effects: { trust: 5, standing: 3, livelihood: 1, burnout: 1 },
          macro: { prices: -3, debt: -4 },
          factions: { workers: 4, healers: 3, council: -4, merchants: -5 },
          bonds: { luolan: 3, lingzhou: 2 },
          flags: ['ledger_open'],
          news: [
            '灯所旧账摊上街：九百光铢「维护费」进空壳行',
            '罗阑当众认账被停职；义仓粮按名册发完',
          ],
        },
      },
      {
        id: 'sealed',
        label: '先封存账本，稳住灯价再说',
        hint: '粮先入仓，账等过了潮生祭再算。',
        outcome: {
          title: '账本压进了灯所的铁柜',
          text: '你把抄件封进灯所的铁柜，让灯所照原价开秤放粮，又派北哨巡了一夜市集。灯价没起，抢购也压了下去；可街上很快传开：听汐使把一本账锁了起来。罗阑来道谢时没敢看你的眼睛，匿名的人则又在门缝里留了半张纸，这回只有一个问号：「我们算不算人？」',
          effects: { livelihood: 3, standing: -1, trust: -4, burnout: 1 },
          macro: { prices: -4, debt: -3 },
          factions: { council: 4, merchants: 3, workers: -4, healers: -1 },
          bonds: { luolan: 3 },
          flags: ['ledger_sealed'],
          news: [
            '灯所照原价开秤，灯价回落',
            '听汐使封存匿名账入铁柜，街巷议论纷纷',
          ],
        },
      },
      {
        id: 'people',
        label: '交给工盟与街坊，一起把账审明白',
        hint: '吵一夜的架，换一个大家都认的结论。',
        outcome: {
          title: '铃栈的灯亮到后半夜，账一页页念完',
          text: '工盟与街坊各推三人，在铃栈支起一张共审桌，把九百光铢的来去一笔笔念到天亮。结论写在两张纸上：挪款是真，买粮也是真；义仓粮照发，罗阑记过留任，老账房补一份病历凭据。有人不满「罚得太轻」，也有人第一次听懂了灯所的账。散场时，天边已经泛白。',
          effects: { trust: 6, standing: 2, livelihood: 2, burnout: 2 },
          macro: { prices: -2, debt: -2 },
          factions: { workers: 4, healers: 2, council: 1, merchants: -2 },
          bonds: { wenjin: 3, lingzhou: 2, luolan: 1 },
          flags: ['ledger_people'],
          news: [
            '工盟街坊共审匿名账：挪款买粮属实，罗阑记过留任',
            '共审桌念账到天亮，义仓粮照发',
          ],
        },
      },
    ],
  },

  {
    id: 'e12',
    turn: 12,
    chapter: '第三幕 · 界',
    kicker: '潮生旬 · 潮生祭；停火约到期',
    title: '潮生祭',
    place: '井台 · 界碑',
    glyph: 'tide',
    lede: '潮生祭的锣响到第三声，该读约了。停火约今日到期，盐雾压着界碑；两边的人都站着，等盐垭先开口。',
    body: [
      '天还没亮，井台边已站满了人。按老例，先祭井、后祭界：井台摆一碗清水，界碑前摆两碗，一碗给盐垭，一碗给对面。泉议的岑望、工盟的闻烬、商团的霍原、北哨的祁岚、聆心院的聆昼都到了；界岭那头的守水人乌勒也来了，手里捧着没点火的火折，脚边放着一只茶壶。',
      '铜锣响过三声，该读约、换水样了。停火约十二年一签，今年该续。桌上的新约草案叫《共潮约》：七号潜流按水线共管，灯所账目公开，界碑两侧互市共哨。不签，就只剩「先保盐垭」四个字；签，又有人嫌让得太多。还有人从人堆里喊：「这事凭什么你们几家定？让街坊来投！」',
      '神案上摆着初霜那条井绳、灯所那本旧账的抄件，还有归雁商队留下的一只驮铃。你把手按在锣槌上。全城都在等这一下。',
    ],
    quote: { text: '潮生祭上不问对错，只问一句：明年谁还愿意坐在这张桌边。', who: '岑望' },
    options: [
      {
        id: 'covenant',
        label: '签《共潮约》：把井、灯、界写在一张纸上',
        hint: '停火再续十二年；盐垭让水、公开账、开互市。',
        outcome: {
          title: '《共潮约》上的墨还没干，锣就响了',
          text: '你请五方与砾洲的守水人乌勒逐一上前，行绒潮礼，把指印按在《共潮约》上：七号潜流按水位共管，灯所每旬张榜，界碑两侧互市共哨，停火再续十二年。泉议里有人嫌让得太多，有人嫌纸太薄；可当锣响第三声时，界碑边的空炮，一夜没有点火。',
          effects: { border: -8, trust: 5, standing: 4, livelihood: 2, water: -1, food: -1 },
          macro: { prices: -2, debt: -3 },
          factions: { council: -1, workers: 3, merchants: 1, wardens: 5, healers: 4 },
          bonds: { cheng: 2, wenjin: 2, luolan: 2, qilan: 3, lingzhou: 3 },
          flags: ['tide_covenant'],
          news: [
            '五方与砾洲共按指印，《共潮约》签订',
            '停火续签十二年，界碑两侧共设哨市',
          ],
        },
      },
      {
        id: 'hold_home',
        label: '先保盐垭：不签共约，守好自己的井',
        hint: '不签共约，关起门来过冬；界险会往上走。',
        outcome: {
          title: '锣响之后，盐垭把自己的门闩上了',
          text: '你在界碑前宣布：盐垭不签《共潮约》，七号潜流的配额先紧着自家，北哨加岗，余粮入仓。台下有人叫好，有人沉默；乌勒把手里的火折收进袖子，行了个礼，转身走下台。停火约成了没有续期的旧纸，界碑两边的炮口，这下连炮衣都没人收了。',
          effects: { water: 2, food: 2, trust: -2, standing: 2, border: 8, burnout: 1 },
          macro: { prices: -1, debt: -2 },
          factions: { council: 4, workers: 3, merchants: 2, wardens: -2, healers: -2 },
          bonds: { qilan: -3 },
          flags: ['hold_home'],
          news: [
            '盐垭拒签《共潮约》，七号潜流配额先紧自家',
            '停火约未续，界碑两侧炮口对望',
          ],
        },
      },
      {
        id: 'vote',
        label: '把决定交给街坊：全城公投',
        hint: '把三条路交给街坊；他们选什么，盐垭就担什么。',
        outcome: {
          title: '票箱摆在心塔前，队伍排到了井边',
          text: '你把三份方案印在盐纸上：共潮约、守城案、互市案，一人一票，从辰时投到午后。旧骨老人拄着拐来，工盟的人下了工来，商团的伙计也来了；票箱开出来，两条路只差了几十票。无论举起来的手属于哪一边，这一次跺脚的人，都是自己的街坊。',
          effects: { trust: 5, standing: 3, border: -3, burnout: 1 },
          macro: { prices: -1, debt: -2 },
          factions: { workers: 4, healers: 3, wardens: 1, council: -2, merchants: -1 },
          bonds: { wenjin: 3, lingzhou: 2, cheng: 1 },
          flags: ['tide_vote'],
          news: [
            '心塔前开公投：一人一票，投到午后',
            '票箱开出，街坊自己选了盐垭的下一旬',
          ],
        },
      },
    ],
  },
];

export const EVENT_IDS = EVENTS.map((e) => e.id);
export const EVENT_BY_ID = Object.fromEntries(EVENTS.map((e) => [e.id, e]));
export const EVENT_BY_TURN = Object.fromEntries(EVENTS.map((e) => [e.turn, e]));
