// 《晞壤 · 心潮》七结局文本与 buildEndingPage(state)
// 结局 id 固定：common-tide / together-winter / hard-shore / salt-war / ochre-crash / silent-well / warm-afterglow
// （判定在 src/sim/ending.js；本文件只负责 view-model 文案）。
//
// buildEndingPage(state) 读取：state.endingId（缺省/非法时用 warm-afterglow）、
// state.stats / state.macro / state.flags / state.bonds。任何合法 state 都有完整内容，不抛错、无随机。
// 返回字段：id, name, en, kicker, glyph, tone, lede, body[2–4 段], closing, headline,
//           verdicts[3]（井 / 灯 / 界，title 与 text 随数值与旗标变化）,
//           epilogues[5]（按 NPC_IDS 顺序；随结局、羁绊高低、旗标变化）, replayHint。
//
// 文案原则：不写「从此幸福」；每个结局有自己具体的一天、一处画面、一种温度。
// 羁绊不到 50 不称熟络，不到 70 不称交心；绝不凭空写「挚友」。

import { PEOPLE, ENDING_LABELS } from './world.js';

export const ENDING_IDS = [
  'common-tide',
  'together-winter',
  'hard-shore',
  'salt-war',
  'ochre-crash',
  'silent-well',
  'warm-afterglow',
];

const FALLBACK_STATS = { water: 41, food: 55, livelihood: 47, trust: 61, burnout: 36, border: 43, standing: 50 };
const FALLBACK_MACRO = { prices: 124, jobs: 57, debt: 68 };
const FALLBACK_BONDS = { cheng: 24, wenjin: 22, luolan: 18, qilan: 20, lingzhou: 26 };

function isObj(v) {
  return v !== null && typeof v === 'object';
}

function num(v, fallback) {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function normalize(state) {
  const s = isObj(state) ? state : {};
  const st = isObj(s.stats) ? s.stats : {};
  const mc = isObj(s.macro) ? s.macro : {};
  const fl = isObj(s.flags) ? s.flags : {};
  const bd = isObj(s.bonds) ? s.bonds : {};
  const stats = {};
  for (const k of Object.keys(FALLBACK_STATS)) stats[k] = num(st[k], FALLBACK_STATS[k]);
  const macro = {};
  for (const k of Object.keys(FALLBACK_MACRO)) macro[k] = num(mc[k], FALLBACK_MACRO[k]);
  const bonds = {};
  for (const k of Object.keys(FALLBACK_BONDS)) bonds[k] = num(bd[k], FALLBACK_BONDS[k]);
  return { stats, macro, flags: fl, bonds };
}

function has(flags, key) {
  return Boolean(flags && flags[key]);
}

// ─────────────────────────────────────────────────────────────────────────────
// 一、七结局的骨架文案（静态部分）
// ─────────────────────────────────────────────────────────────────────────────

const ENDING_BASE = {
  'common-tide': {
    kicker: '季末评语 · 潮起时，大家都在',
    glyph: 'tide',
    tone: ['#e9a45b', '#5b9a91'],
    lede: '不是每一口井都涨了水；是这一回，水位是大家一起看的。',
    body: [
      '潮生祭的锣响过三声，盐雾从盐镜海那边漫上来，又慢慢退下去。母井的水线停在够用的地方，灯所门口贴出了这一季的账，收入与支出一笔一笔按了手印。界碑边的听风台上，盐垭与砾洲的守水人轮着值守，炮衣一季没揭开过。',
      '你记得初霜那一夜井栏边的水痕，记得晒场最后一锅盐的热气，也记得盐尘暴里那些没有把门关上的人。不是每一次都选得漂亮：有人让了水，有人多担了账，有人把耳朵压下去没再争。可这一回，大家是坐下来把井、把账、把界一起算完的。',
      '季末评议会那天，心塔的长明灯换了一根新灯芯。聆昼说，今年共感席上最常听见的一句话不是「我没事」，是「你先说」。风从界岭吹下来，带着一点盐，也带着一点潮气——盐垭人都知道，那不是海，是心潮。散场时没人急着走，有人把剩下的茶分完，有人蹲下来，把井台边一只空桶扶正，把地上的灯纸一张张捡起。',
    ],
    closing: '潮水没有偏向谁；它只是记得，谁在夜里替谁留过门。',
    headline: '《盐垭旬报》季末头版：共潮——井稳灯明，界碑无炮',
    replayHint: '再走一季，试试另一条路：把水让给对岸、把账交给街坊，或者守住自己的井——看看哪一种代价你更愿意付。',
    echo(flags) {
      const out = [];
      if (has(flags, 'tide_covenant')) out.push('潮生祭那纸《共潮约》如今压在井台边的木匣里，五方与乌勒的指印挨在一起。');
      else if (has(flags, 'tide_vote')) out.push('公投那天排到井边的长队，后来被街坊说了很久；票箱一合，谁也没再翻旧账。');
      if (has(flags, 'border_market')) out.push('界碑脚下那几张互市的摊，如今逢五开一回，驮铃响得像邻居串门。');
      else if (has(flags, 'north_shared')) out.push('听风台上并排放过的那两壶茶，如今换成了两个轮值的位子。');
      else if (has(flags, 'storm_shelter')) out.push('盐尘暴里开过的那扇风门，如今天天有人进出，驮铃响得像邻居串门。');
      else if (has(flags, 'covenant_assembly')) out.push('那三天共感席排出来的配水表，还贴在井口，被盐雾濡湿了一角。');
      else if (has(flags, 'rain_harvest')) out.push('荒池的水还没用尽，下一次盐雨来的时候，池埂上的桶已经排好了。');
      return out;
    },
  },

  'together-winter': {
    kicker: '季末评语 · 抱紧了，还是冷',
    glyph: 'flame',
    tone: ['#efb1b7', '#e9a45b'],
    lede: '这一季，盐垭人学会了在冷里挨着彼此；只是井水，不会因为谁抱得紧就涨上来。',
    body: [
      '季末评议会那天，盐垭已经很难说「这一季过得好」。总有一处是没接住的：或是井台边的水线，或是晒场的锅，或是灯所那本没还清的账。可当你在井台边念完这一季的旬事，台下没有一个人先走。',
      '这一冬，盐垭人做得最多的一件事，是把自己的那一份分出去：一锅盐、一盏灯、一扇风门，能分的都分了。米缸没有满，心却被人接住过——这是能带进明年春天的一点点东西。',
      '盐尘落下来，把房檐染成白的。有人把两盏心灯并在一起，说：「先把今晚过完。」你知道这话不够豪迈，也不够公平；可在这个冬天，它让许多人真的等到了明天。',
      '季末评议会给盐垭的评语只有四个字：相拥过冬。井或灯没有真的接住你们，可你们接住了彼此。明年开春，还要把井再挖深一点。散场时，有人把自家门口的灯挪到巷口，照那些走夜路回家的人——灯不多，路却看得见了；有人回头，把自己那盏也提了出来。',
    ],
    closing: '抱得紧，不等于暖；可没有彼此，这个冬天过不去。',
    headline: '《盐垭旬报》季末头版：相拥过冬——日子紧，人没散',
    replayHint: '下一季把「接住人」的劲分一半去接住井和灯：阶梯滴票、荒池接雨、只签救命粮，都是慢一点却管用的办法。',
    echo(flags) {
      const out = [];
      if (has(flags, 'little_lights')) out.push('长夜节那些无名灯，是这一冬最亮的一夜。');
      else if (has(flags, 'rain_joy')) out.push('盐雨里孩子光脚跑过的水洼，开春时还留着印。');
      else if (has(flags, 'cool_night')) out.push('共享凉夜铺到街心的凉席，后来被收进了谁家的柜子。');
      if (has(flags, 'storm_shelter')) out.push('风门开过的那一夜，驮铃和风声一起挤在门洞里。');
      else if (has(flags, 'sunyard_saved')) out.push('最后一锅盐的香气，撑着人过了好几旬。');
      else if (has(flags, 'ledger_people')) out.push('共审桌上念过的账，后来成了街坊们过冬时的话头。');
      else if (has(flags, 'festival_cash')) out.push('灯会折成的灯票，让许多人家的灶头多亮了半个月。');
      else if (has(flags, 'rain_sow')) out.push('补下的那茬沙麦，是开春时最先绿起来的一片。');
      return out;
    },
  },

  'hard-shore': {
    kicker: '季末评语 · 岸硬了，风也静了',
    glyph: 'seal',
    tone: ['#8fa3ad', '#e5b76f'],
    lede: '账平了，界稳了，井也守住了。只是街上的耳朵，一季比一季闭得紧。',
    body: [
      '潮生祭的锣敲得很准时。灯所的账目摊开，每一笔都平；北哨的哨位一个没少，界碑那边没有传来空炮。盐垭的秩序守住了——季末评议会把它写进评语，只有一个字：稳。',
      '只是这一季，共感席的空椅子一旬比一旬多。人们不再在井台边吵，也不再在铃栈里骂；灯语里「想静一静」的青白灯，亮得比往年都久。你在巷口听见两个街坊打招呼，客气，周全，谁也没有把耳朵朝对方摊开。',
      '有些事，当时是对的：账要平，界要守，滴票要算清楚。可账平了之后，剩下的并不是安心，而是安静。这一季你把盐垭的岸垒硬了；潮水拍上来，不至于决口，却也没有人再弯下腰，听一听水里的声音。',
      '季末评议会散了以后，你在井栏边坐了一会儿。阿澄没有出来，只把井台的灯往你这边拨了拨。灯还亮着，暖意没有传到很远。街上不是没有灯，只是每一盏都亮在自己家里，照着自家的桌子、自家碗里的饭。',
    ],
    closing: '岸是硬了。可岸上的人，也不再互相倚靠了。',
    headline: '《盐垭旬报》季末头版：硬岸——账平，界安，城静',
    replayHint: '下一季在守稳账与界的同时，留一点给共感席、长夜节和一句软话；硬岸能挡潮，却留不住人。',
    echo(flags) {
      const out = [];
      if (has(flags, 'debt_haircut')) out.push('那把「一刀切」的尺子，后来被泉议收进了柜子，谁也没再提。');
      else if (has(flags, 'debt_takeover')) out.push('灯所二楼回岸的招牌，一直挂到了开春。');
      else if (has(flags, 'grain_pledge')) out.push('「借来的秋天」到期那天，仓里连种子都没剩下。');
      else if (has(flags, 'sunyard_sold')) out.push('晒场空下来的那半块盐田，长出了没人管的盐草。');
      if (has(flags, 'north_firm')) out.push('加哨的那两夜，被北哨的年轻人叫作「第一步」。');
      else if (has(flags, 'covenant_market')) out.push('按亩竞水的价牌还挂在井口，风一吹就响。');
      else if (has(flags, 'ledger_sealed')) out.push('灯所铁柜里的那本账，再没有人去翻。');
      else if (has(flags, 'no_festival')) out.push('长夜节没点的那些灯，街坊后来自己补上了。');
      else if (has(flags, 'power_economy')) out.push('最长的那个白昼，机器转了一整日；病房的窗，那天到夜里才打开。');
      return out;
    },
  },

  'salt-war': {
    kicker: '季末评语 · 空炮终于落了地',
    glyph: 'storm',
    tone: ['#6b6f7a', '#d8755e'],
    lede: '没有人喊打。只是界碑两边的灯，都只顾着照自己脚下那一步。',
    body: [
      '潮生祭的锣声还没散，界碑两边先是对峙，接着是空炮——这一次，空炮后面跟着蜂鸣机和声矢。老规矩还守着：不伤幼老医护，不毁水脉，不动心塔。可「三不」没说过，不会有人在水泵房边上倒下。',
      '头一旬，界碑东头的水泵房塌了半间；第二旬，北哨的旧兵开始分不清铃声和蜂鸣机。城里的井还在出水，可去井边打水的人少了，夜夜要轮班守在自家门前。',
      '没有人赢。砾洲那边也少了羊、少了驮夫；盐垭的灯所把最后一点现钱挪去修哨。停火约的纸还钉在界碑上，被盐风一片片带走。你听见两种声音：一种是炮，一种是从前共感席上那句「你先说」。第二种，越听越远。',
      '季末评议会没有评语，只有沉默。硝烟没有，盐尘有；血腥味没有，铁锈味有。人们常说盐垭人更和善；这一季，和善变成了要说出口才有人听见的东西，而人人在忙着听炮声。耳朵都朝着界碑，没人再朝旁边的人。',
    ],
    closing: '没有人赢。只是每个人回家的路上，都多背了一点别人的重量。',
    headline: '《盐垭旬报》季末头版：盐风裂境——停火约断，空炮落地',
    replayHint: '边界不是非得用命去试的：共哨、互市、过界的一壶茶，或者在潮生祭上先伸出的那只手。',
    echo(flags) {
      const out = [];
      if (has(flags, 'north_firm')) out.push('加哨的那一夜，后来被北哨的年轻人叫作「第一步」。');
      else if (has(flags, 'hold_home')) out.push('潮生祭上那句「先保盐垭」，后来被界碑两边的人反复学舌。');
      else if (has(flags, 'north_water')) out.push('让出去的三成水，没能换来那一季的太平。');
      else if (has(flags, 'storm_home')) out.push('风门没开的那一夜，铃声响到后半夜才断。');
      else if (has(flags, 'storm_shelter')) out.push('风门开过的那一夜，驮铃响了一整晚；后来两边都记得这回事。');
      else if (has(flags, 'north_shared')) out.push('听风台上并排放过的那两壶茶，如今只剩一只碗。');
      else if (has(flags, 'border_market')) out.push('界碑脚下那几张互市的摊，后来被两边的人各自收起。');
      if (has(flags, 'storm_grab')) out.push('三号闸修好时，谁也没想到这一季的配给是靠它撑到最后的。');
      else if (has(flags, 'sunyard_sold')) out.push('晒场裁掉的四十七个人，后来被北哨叫去搬了沙袋。');
      else if (has(flags, 'power_economy')) out.push('最长的那个白昼过去了；北哨夜里的灯，却再没有熄过。');
      return out;
    },
  },

  'ochre-crash': {
    kicker: '季末评语 · 账算完了，城也空了',
    glyph: 'ledger',
    tone: ['#b26a3f', '#6f4a33'],
    lede: '灯价涨到没人敢问；灯所的铁门一关，盐垭的灯就一盏一盏地暗了。',
    body: [
      '灯价是什么时候失控的，事后谁都说不清。大约是灯所贴出「暂停兑付」那张告示的清晨，灯价牌一天里换了七次；一袋沙麦的价，够换去年半季的灯油。再后来，灯所的铁门一关，回岸分号也撤了招牌——不是谁使坏，是账上的洞真的补不上了。',
      '晒场先停，接着是选矿棚，然后连盐藻棚的泵都没人再去摇。街上开始有人把家里的门板卸下来当柴烧，也有人把灯签叠得整整齐齐，压在枕头底下——大家都知道那不过是几张纸了。',
      '归雁商队走的那天，车杆上挂着一盏没点的灯。有人跟着驮铃走了，去回岸港做搬运，或者在更远的盐场找一口饭。留下的街坊站在街口，没说挽留的话——他们自己的锅里也没有米。',
      '灯所在某一天悄悄关了门。这座城不是被谁推倒的，只是账一页页合上，人一车车走了。到了潮生祭，锣还是敲了，声音落在空了一半的街上，没传多远。',
    ],
    closing: '账算完了，城也空了。数字背后那一页页的人，后来只写进了商队的路引。',
    headline: '《盐垭旬报》季末头版：赭潮卷城——灯所关门，驮铃向西',
    replayHint: '灯价和灯债不是一步涨上天的：早一点挑破账、压住价、保住工，就不必走到关门这一步。',
    echo(flags) {
      const out = [];
      if (has(flags, 'grain_pledge')) out.push('「借来的秋天」到期那天，收成先过商队的手——仓里连种子都没留下。');
      else if (has(flags, 'debt_takeover')) out.push('灯所二楼那块回岸的招牌，最后是连钉子一起被撬走的。');
      else if (has(flags, 'debt_small_first')) out.push('先兑出去的那批小灯签，后来成了最后一笔落到街坊手里的现钱。');
      else if (has(flags, 'debt_haircut')) out.push('那把量到底的尺子，最后量空了灯所的钱柜。');
      if (has(flags, 'sunyard_sold') || has(flags, 'sunyard_saved')) out.push('晒场关门时，那张四十七人的旧名单还挂在门后的钉子上。');
      else if (has(flags, 'ledger_sealed')) out.push('铁柜里那本账，最后被谁撬开，已经没人关心了。');
      else if (has(flags, 'rain_harvest')) out.push('荒池里的水早就见了底，池底沉着几只没人收的桶。');
      else if (has(flags, 'storm_grab')) out.push('三号闸到底没能救回配给；那几天的水，是最后一批按票领的。');
      return out;
    },
  },

  'silent-well': {
    kicker: '季末评语 · 井还在，话没了',
    glyph: 'ear',
    tone: ['#b7c3c6', '#4c6470'],
    lede: '没有人吵，也没有人哭。共感席上第一个开口的人说「我没事」，然后便一直安静到散席。',
    body: [
      '这一季的后半段，盐垭忽然变得很有礼貌。排队的人不插队，也不聊天；谁家缺了盐，邻居把盐放在门口就走。心塔的共感席还是照常开着，只是椅子空了一圈，开口的人说来说去都是那句「我没事，你忙你的」。',
      '心疲不是一下子压下来的。是初霜夜里那句「先别问了」，是晒场名单上那四十七个名字，是长夜节上一盏一盏省下来的灯，是每一句咽回去的「其实我也累」。到潮生祭那天，聆昼摇了三下铜铃，没有人接话；她把「缄默症」这三个字写进了季报，笔尖很轻。',
      '灯还是亮的。井也还有水。盐垭的灯语里，青白色（想静一静）亮得最久；夜里走过街巷，很少再看见哪家的心绒发着光。人们不是恨谁，也不是不信谁了——只是再也没有力气，把自己的那点难处说出口。',
      '你在井台边站了很久。从前那句话是「先听，再答」；现在你在心里改了改：先有人肯开口，才有得听。可这句话，这一季你没能教会任何人，包括你自己。',
    ],
    closing: '井里还有水。只是围在井边的人，都不再说话了。',
    headline: '《盐垭旬报》季末头版：静默的井——共感席空了一半',
    replayHint: '心疲是可以提前松一松的：共感席、共享凉夜、让孩子淋一会儿雨，这些不是浪费。',
    echo(flags) {
      const out = [];
      if (has(flags, 'no_festival')) out.push('长夜节省下来的那点灯油，后来谁也没舍得点。');
      else if (has(flags, 'festival_cash')) out.push('灯会折成的灯票，换来了半个月的亮，却没换回一句话。');
      else if (has(flags, 'little_lights')) out.push('无名灯上那些没写出口的话，后来没有人再念。');
      if (has(flags, 'power_economy')) out.push('最长的那个白昼过后，大家学会了把累说成「还行」。');
      else if (has(flags, 'cool_night')) out.push('共享凉夜那一晚，大家躺在一起，谁也没说话。');
      else if (has(flags, 'ledger_sealed')) out.push('那本被锁进铁柜的账，后来再没有人提起。');
      else if (has(flags, 'sunyard_sold')) out.push('裁人的名单贴在晒场门口，谁路过都低着头走得很快。');
      else if (has(flags, 'debt_takeover')) out.push('灯所的灯一张张调暗，大家只说省着点，挺好。');
      return out;
    },
  },

  'warm-afterglow': {
    kicker: '季末评语 · 不圆满，但过完了',
    glyph: 'lantern',
    tone: ['#f2a45c', '#ffd39a'],
    lede: '没有奇迹，也没有垮掉。井里还有水，灯还亮着；这一季，就这样被一群人一天一天捱过来了。',
    body: [
      '这一季没有什么值得写进大字的奇迹。水没有多到让人放心，灯也没有亮到让人忘记账本；晒场照旧要算计着翻盐，账上照旧有几笔没结清的数目。可潮生祭的锣还是敲响了，盐垭还是把这一季过完了。',
      '潮生祭那日，街坊照旧在井边排了队，照旧在铃栈口为半文钱讲价，照旧把不亮的灯罩收进柜子，说「明年再点」。你听见有人骂了一句天气，紧跟着又有人笑；那是很平常的一天，平常得让心里暖了一下。',
      '季末评议会没能给出漂亮的评语。井不算稳，灯不算亮，界上也不算太平——可也不算坏到底。撑住这座城的，从来不是哪一个决定，而是很多人在很多个不起眼的时刻，多走了一趟井台，多留了半锅盐，多把耳朵朝别人转了一点。',
      '你在滴井院坐到天暗。阿澄把最后一碗温茶推过来，说：「水没多，日子还得过。明年，咱把井绳再放长一点。」窗外盐雾低低的，灯一盏一盏亮起来，不亮，可都还在。余温尚在。',
    ],
    closing: '这一季没有奇迹。可有些人，还是愿意把明年的灯点起来。',
    headline: '《盐垭旬报》季末头版：余温——不圆满，也过完了',
    replayHint: '若想走得更远，可在同一条路上再往前一步：让街坊自己排一次水表，或让潮生祭的新约把井、灯、界一并写下来。',
    echo(flags) {
      const out = [];
      if (has(flags, 'tide_vote')) out.push('公投那天的票箱在广场上放了一夜，第二日清早才有人想起搬走。');
      else if (has(flags, 'tide_covenant')) out.push('《共潮约》的墨迹被盐雾洇开了一点，字还认得出来。');
      else if (has(flags, 'hold_home')) out.push('潮生祭上关上的那扇门，后来每天还要有人去上闩。');
      if (has(flags, 'north_shared')) out.push('听风台上并排放过的那两壶茶，后来有人又续过一回。');
      else if (has(flags, 'border_market')) out.push('界碑脚下摆过的那几张摊，逢五开一回，赶集的人渐渐多了。');
      else if (has(flags, 'little_lights')) out.push('长夜节的无名灯没有往年多，可到底没有熄。');
      else if (has(flags, 'rain_joy')) out.push('盐雨里孩子踩过的水洼，后来被谁写进了日记。');
      else if (has(flags, 'sunyard_coop')) out.push('晒场合股的契还贴在棚门口，字迹被盐风磨淡了一点。');
      else if (has(flags, 'ledger_people')) out.push('那本共审过的账，如今谁路过铃栈都能翻一翻。');
      else if (has(flags, 'storm_shelter')) out.push('风门开过的那一夜，后来成了一件不用再解释的事。');
      else if (has(flags, 'covenant_tiered')) out.push('阶梯滴票的第一格水，还照着旧价卖。');
      return out;
    },
  },
};

// ─────────────────────────────────────────────────────────────────────────────
// 二、verdicts：井 / 灯 / 界（随数值与旗标变化）
// ─────────────────────────────────────────────────────────────────────────────

function verdictsFor(endingId, stats, macro, flags) {
  const { water: w, livelihood: l, border: b } = stats;
  const { prices: p, jobs: j, debt: d } = macro;
  const F = flags || {};

  switch (endingId) {
    case 'common-tide': {
      const borderLine = has(F, 'tide_covenant')
        ? '《共潮约》把七号潜流按水线共管，把互市与共哨写进了一张纸'
        : '公投那天，街坊把盐垭的路选了出来';
      const tierNote = has(F, 'covenant_tiered')
        ? '滴票的第一格没有涨价；'
        : has(F, 'covenant_assembly')
          ? '配水表是街坊自己排出来的；'
          : has(F, 'covenant_market')
            ? '竞水的价牌还挂在井口；'
            : '滴票照旧一旬一旬地发；';
      const rainNote = has(F, 'rain_harvest')
        ? '荒池接住了那场盐雨。'
        : has(F, 'rain_sow')
          ? '那场盐雨被种进了地里。'
          : has(F, 'rain_joy')
            ? '那场盐雨让满城的孩子笑了一回。'
            : '';
      return [
        {
          key: 'well', label: '井',
          title: w >= 36 ? '水线稳住，够过开春' : '水线偏低，省着也够',
          text: `母井的水位停在 ${w}。${tierNote}${rainNote}这一季不是水多了，是每一桶水都有人看着。`,
        },
        {
          key: 'lamp', label: '灯',
          title: l >= 50 ? '灯亮着，账也亮着' : '灯不算亮，可没灭',
          text: `灯价 ${p}，有工率 ${j}%，灯债压力压到 ${d}。灯所的兑付没有断，晒场的锅还留着热气；街上的灯不算多亮，可每一户的窗上，都还点得起一盏。`,
        },
        {
          key: 'border', label: '界',
          title: b <= 40 ? '界碑安静，风也软了' : '界碑两边，都没先开口',
          text: `${borderLine}。界险 ${b}，停火再续十二年，听风台上两边的守水人轮着值守——炮衣一直没有揭开。`,
        },
      ];
    }

    case 'together-winter': {
      const waterShort = w < 30;
      const lampShort = l < 44 || d >= 75 || p >= 140;
      const borderThin = b > 52;
      let borderText;
      if (has(F, 'tide_covenant')) borderText = `《共潮约》的指印是按下去了，可这个冬天，纸没能马上变成锅里的粮、井里的水。界险 ${b}。`;
      else if (borderThin) borderText = `界险 ${b}。停火约的事没能真正了结，可这一冬谁也没先开第一炮。`;
      else borderText = `界险 ${b}。没有签成的新约，也没有响过的空炮；两边都先顾着过冬。`;
      return [
        {
          key: 'well', label: '井',
          title: waterShort ? '井：没接住' : '井：还够喝',
          text: waterShort
            ? `母井的水位只剩 ${w}，开春前还要靠滴票一勺一勺地省。`
            : `母井的水位停在 ${w}，不算宽裕，好歹没有见底。`,
        },
        {
          key: 'lamp', label: '灯',
          title: lampShort ? '灯：没接住' : '灯：省着亮',
          text: `灯价 ${p}，有工率 ${j}%，灯债压力 ${d}。账没有全平，灯所的灯还省着点；可街坊的窗上没黑。`,
        },
        { key: 'border', label: '界', title: borderThin ? '界：还悬着' : '界：空着', text: borderText },
      ];
    }

    case 'hard-shore': {
      let borderText;
      if (has(F, 'tide_covenant')) borderText = `界险 ${b}。《共潮约》签了，停火续了十二年；只是纸上的约定，还没让界碑边的人真正松口气。`;
      else if (has(F, 'hold_home')) borderText = `界险 ${b}。盐垭把门关紧、把水留住，界碑边没人先动；停火约成了没有续期的旧纸。`;
      else if (has(F, 'north_firm')) borderText = `界险 ${b}。加哨守下的界碑没有丢，空炮也还空着；只是两边的炮口一直没撤，巡夜的人耳朵都竖着。`;
      else if (has(F, 'north_water')) borderText = `界险 ${b}。让出去的三成水换回了安静；界碑边没有炮声，只是井台上少了半格水。`;
      else borderText = `界险 ${b}。哨位没有少，空炮没有响；界碑边的灯照着界碑，也照着没人说话的岗哨。`;
      return [
        {
          key: 'well', label: '井',
          title: w >= 36 ? '井：守住了' : '井：守得紧',
          text: `母井水位 ${w}，滴票一旬一旬算得清清楚楚。有人嫌分得苛刻，可账上每一滴都在明处。`,
        },
        {
          key: 'lamp', label: '灯',
          title: '灯：账平了',
          text: `灯价 ${p}，有工率 ${j}%，灯债压力 ${d}。灯所的账一旬一查，一分不差；街上不再有人为半文钱吵到脸红。`,
        },
        { key: 'border', label: '界', title: b <= 45 ? '界：安静了' : '界：安静得发紧', text: borderText },
      ];
    }

    case 'salt-war': {
      let borderText = `界险 ${b}。停火约没有续成，空炮后面跟上了声矢与蜂鸣机；「三不」还守着，可没人敢说下一枚空炮会落在哪里。`;
      if (has(F, 'tide_covenant')) borderText = `界险 ${b}。《共潮约》的墨迹还没干，界碑两边先响的不是锣；空炮后面跟上了声矢与蜂鸣机。`;
      else if (has(F, 'hold_home')) borderText = `界险 ${b}。盐垭没签共约，先关上了自己的门；停火约到期那天，界碑边的炮口没有收。`;
      else if (has(F, 'north_firm')) borderText = `界险 ${b}。北哨的加哨成了第一声回响；停火约到期后，空炮后面跟上了声矢与蜂鸣机。`;
      return [
        {
          key: 'well', label: '井',
          title: '井：水还在，桶要结伴',
          text: `母井的水位 ${w}。三号闸还出水，可夜里去井边的人要结伴走——泵房和界碑之间，不过两百步。`,
        },
        {
          key: 'lamp', label: '灯',
          title: '灯：钱去了哨上',
          text: `灯价 ${p}，有工率 ${j}%。灯所的现钱挪去修哨，灯签兑付停在半路；晒场停了工，灯也省着点。`,
        },
        { key: 'border', label: '界', title: '界：约破了', text: borderText },
      ];
    }

    case 'ochre-crash': {
      return [
        {
          key: 'well', label: '井',
          title: '井：水还在，人走了',
          text: `母井水位 ${w}。水还够喝，可井边打水的人少了；有人把滴票换成了路上的干粮。`,
        },
        {
          key: 'lamp', label: '灯',
          title: '灯：灯所关了门',
          text: `灯价 ${p}，有工率 ${j}%，灯债压力 ${d}。灯所铁门一关，灯签成了压在枕头下的几张纸；晒场与选矿棚的机器都停了。`,
        },
        {
          key: 'border', label: '界',
          title: '界：谁也顾不上谁了',
          text: `界险 ${b}。北哨的哨费拖了三个月；界碑还立着，只是已经没有多少人去望它了。`,
        },
      ];
    }

    case 'silent-well': {
      let borderText = `界险 ${b}。界碑边的事，这一季没人再多说一句；不是谈成了，是大家连吵都懒得吵了。`;
      if (has(F, 'tide_covenant')) borderText = `界险 ${b}。《共潮约》签了，停火续了十二年；只是签完以后，没有人有力气为它高兴。`;
      else if (has(F, 'north_firm')) borderText = `界险 ${b}。北哨的哨位没撤，界碑边没有炮声；只是守夜的人换班时，谁也不再对话。`;
      else if (has(F, 'hold_home')) borderText = `界险 ${b}。盐垭把门闩上了，界碑边只剩风声；没有人吵，也没有人再提对面。`;
      return [
        {
          key: 'well', label: '井',
          title: '井：还出水',
          text: `母井水位 ${w}，井绳照旧放下去。打水的人排着队，谁也不说话——水还在，围在井边的人不在了。`,
        },
        {
          key: 'lamp', label: '灯',
          title: '灯：还亮着',
          text: `灯价 ${p}，有工率 ${j}%，灯债压力 ${d}。账还在算，灯也还亮；只是灯语里亮得最久的，是那句「想静一静」。`,
        },
        { key: 'border', label: '界', title: '界：没吵，也没谈', text: borderText },
      ];
    }

    case 'warm-afterglow':
    default: {
      let borderText;
      if (has(F, 'tide_covenant')) borderText = `界险 ${b}。《共潮约》的墨迹被盐雾洇开了一点，字还认得出来；停火续了十二年，往后的日子还得一旬一旬地算。`;
      else if (has(F, 'tide_vote')) borderText = `界险 ${b}。公投给了盐垭一个说法，可新约的墨还没落到纸上；两边都先收了声。`;
      else if (has(F, 'hold_home')) borderText = `界险 ${b}。盐垭把自己的门闩上了，界碑边没人先动；停火约成了旧纸，空炮还空着。`;
      else borderText = `界险 ${b}。停火约没有续成，空炮也没有再响；两边都在等——等一个更好的春天，或者一个更坏的借口。`;
      return [
        {
          key: 'well', label: '井',
          title: w >= 36 ? '井：不丰，够喝' : '井：紧巴，还撑着',
          text: `母井的水位停在 ${w}，说不上从容。滴票照发，井绳照放；这一季就这么一口一口地熬过来了。`,
        },
        {
          key: 'lamp', label: '灯',
          title: '灯：不亮，没灭',
          text: `灯价 ${p}，有工率 ${j}%，灯债压力 ${d}。账没有全平，灯也没有全亮；可灯所的窗口还开着，街坊的灯还点得起。`,
        },
        { key: 'border', label: '界', title: '界：没破，也没签牢', text: borderText },
      ];
    }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// 三、epilogues：五人 × 七结局；再叠加「羁绊档位」与「旗标回响」
// ─────────────────────────────────────────────────────────────────────────────

const EPILOGUE_BASE = {
  'common-tide': {
    cheng: '阿澄还守着她的井。潮生祭后，井台上多了一块新木牌，写着每旬的水线与看井人的名字。',
    wenjin: '闻烬把晒场的新工牌挂在选矿棚门口，字是她自己写的，歪了一点。她逢人就说，这一季的工钱总算算清楚了。',
    luolan: '罗阑还在灯所的柜台后面拨算盘。墨照旧沾在袖口，只是如今他拨得没那么急了。',
    qilan: '祁岚把北哨的巡线改成了两班：一班看界碑，一班看水线。她说，空炮终于只剩下空。',
    lingzhou: '聆昼还在心塔摇她的铜铃。共感席的椅子不够用了，有人干脆坐在台阶上，把话听完再走。',
  },
  'together-winter': {
    cheng: '阿澄还是每天去井边看水线。这一季没有丰年，她就带着大家把每一桶水记清楚，谁也没有多打一瓢。',
    wenjin: '闻烬把晒场的锅守到了最后一旬。年成不好，她挨家挨户送了半包沙麦，说欠的记在心上。',
    luolan: '罗阑把灯所的账翻到最后一页，轻轻合上。他说：「先过冬。账明年再算，人别散。」',
    qilan: '祁岚照旧上望风台。界碑边没有炮声，这一冬谁也没先点火。她说，撑到开春，就还有得谈。',
    lingzhou: '聆昼的共感席从没断过。人来了就坐，坐了就听；她说，等年成好了，第一件事是让大家好好睡一觉。',
  },
  'hard-shore': {
    cheng: '阿澄还是守着她的井。井簿上的每一笔都记得工整，井台边少了聊天的人，水桶仍旧排得整整齐齐。',
    wenjin: '闻烬还在晒场，带着人按新规矩上工。她话不多，账算得比从前更细，一粒盐也不肯再漏。',
    luolan: '罗阑把账做得平了。每一旬对一次账，再没出过一笔差错；他也再没在柜台后多说一句话。',
    qilan: '祁岚把望风台的哨排得密不透风。界碑安静得很，她的旧伤在阴天里照旧疼；只是再没人问她昨夜睡没睡着。',
    lingzhou: '聆昼还守着心塔的长明灯。共感席的铜铃她仍会摇，只是椅子上的人越来越少，大家说，忙，顾不上。',
  },
  'salt-war': {
    cheng: '阿澄把井台边的话都收了回去。水桶还是每旬来打，只是夜里不再留人说话，井绳收得比从前更早。',
    wenjin: '闻烬带着工盟的人去补水泵房，左耳那道缺口又添了新痕。她的话更少了，可晒场夜里要是谁家没回来，她总是最后一个走。',
    luolan: '罗阑被抽去算军需的账。他发现空炮一响，纸上的数字就跟着变——而每一笔后面，还是有人在哭。',
    qilan: '祁岚的哨簿上密密麻麻都是名字。她左肩的旧伤没好过，夜里醒来，总要伸手摸一摸界碑还在不在。',
    lingzhou: '聆昼把共感席搬进了地窖里。铜铃不敢摇得太响；她最怕的不是没人说话，是听见空炮之后，满桌的人都低着头假装没听见。',
  },
  'ochre-crash': {
    cheng: '阿澄还守着井。来打水的人不多了，她把井绳一圈圈收好，说井在、水在，人心还能慢慢聚回来。',
    wenjin: '闻烬走了。晒场门口那张空名单被风揭走，有人看到她在归雁商队的车杆边回头望了一眼。',
    luolan: '罗阑跟着回岸分号一起撤了。他把那本旧账留在灯所的柜台里，最后一页写着一行小字：「地要种，人要留。」',
    qilan: '祁岚带着北哨的年轻人守到了最后。城门空了一半，界碑倒还立着；她的哨费已经三个月没发了。',
    lingzhou: '聆昼没有走。她把共感席的灯芯省着点，每晚只点一小截；来人不多，可她说，只要还有一个，席就开着。',
  },
  'silent-well': {
    cheng: '阿澄还在井边，话更少了。打水的人把桶放下、提起、走开，井绳一天一天地磨，谁也再没在井台边坐一会儿。',
    wenjin: '闻烬把工盟的旧旗收进了箱子。有人来问晒场的事，她只说：「没什么可说的，都在这儿了。」',
    luolan: '罗阑照旧算他的账，算盘拨得很轻。他不再说「每一页后面都有人在哭」了；这话，他咽回去了。',
    qilan: '祁岚在界碑边守夜，不再讲从前的事。她说这样也好，夜里安静，没人再被铃声惊醒。',
    lingzhou: '聆昼把「缄默症」三个字写进季报，又把自己主持的共感席停了。铜铃挂回墙上，她说，等有人想说话的时候，再摇。',
  },
  'warm-afterglow': {
    cheng: '阿澄还坐在井边，见你去打水，照旧给你留半碗温茶。她说今年水线虽低，井绳没断。',
    wenjin: '闻烬把晒场的新名单钉在选矿棚门口，字还是歪的。她说，这一季不算赢，可总算没把场子散了。',
    luolan: '罗阑把灯所的旧账一页页理好。账还没平，可他把算盘往旁边挪了挪，给来访的人腾出一块放茶碗的地方。',
    qilan: '祁岚把望风台上的旧旗收了起来，换了一盏灯。她说风还得听，可先让耳朵歇一歇。',
    lingzhou: '聆昼在共感席的末席坐了下来。这一季她说的话比往年多，说完之后，自己也有点不好意思地笑了。',
  },
};

// 羁绊档位：<30 疏远 / 30–49 相识 / 50–69 熟络 / >=70 交心（不轻易用「挚友」）
const EPILOGUE_TIER = {
  cheng: {
    far: '你路过井边时，她只点点头，把桶递过去，没多问一句。',
    known: '你偶尔去井边坐一坐，阿澄会给你留半碗温茶，不多说什么。',
    warm: '阿澄学会了在你面前叹一口气；她说，听汐使也是人，也会累。',
    close: '阿澄把「井不会骗人」那句话又说给你听，末了添了一句：「你也不许什么都自己扛。」',
  },
  wenjin: {
    far: '闻烬待你客气，遇上时抬一抬下巴，算是打过招呼。',
    known: '闻烬把工盟的账摊开给你看过一回，说：「你至少肯算，不只肯难过。」',
    warm: '闻烬会当着你骂几句天气，骂完了把最后一块盐藻饼塞给你。',
    close: '闻烬把蓝布面小本翻给你看过一页，上面记着你的名字，旁边画了个歪歪的勾。',
  },
  luolan: {
    far: '罗阑待你客气而疏远；账本上的墨，不许你沾。',
    known: '罗阑待你比待旁人松些，偶尔把账本往你这边推一推。',
    warm: '罗阑肯把账本翻给你看，指着一笔一笔说这是谁家的灯钱。',
    close: '罗阑给你留了一页空白的账纸，说：「你哪天要是也算不清，就写在这儿，别一个人扛。」',
  },
  qilan: {
    far: '祁岚把哨位上的事讲给你听，只讲规矩，不讲旧伤。',
    known: '祁岚递水囊的时候，会顺手拍一下你的肩，力道不轻。',
    warm: '祁岚肯在你面前把左肩的旧伤按一按，说是老毛病，不碍事。',
    close: '祁岚把哨簿里夹着的那片盐草给了你，说这是留给能一起听风的人的。',
  },
  lingzhou: {
    far: '聆昼见你，会温声问一句「这一旬睡得好吗」，然后放你去忙。',
    known: '聆昼记得你爱坐靠窗的位置，说那里听得见风，也听得见人。',
    warm: '聆昼曾把主持的铜铃交到你手里，自己坐到末席去听。',
    close: '聆昼把最后一句没说完的话留给了你：「在你面前，我也能说『我累了』。」',
  },
};

// 旗标回响：按优先级取第一条命中的。全部是「发生过的事」，放在哪个结局里都不矛盾。
const EPILOGUE_FLAGS = {
  cheng: [
    ['well_night', '初霜夜那半桶水的事，她后来提过两回，说你是先蹲下去才开口的。'],
    ['well_strict', '井簿里那页按手印的罚记，她还留着；提起来时只说：「规矩我守了，心里那本没合上。」'],
    ['well_borrow', '井簿上「夜借」两个字还在；阿澄说，等秋后水还清了，就把那页撕下来收着。'],
    ['storm_home', '盐尘暴那夜你护住了南坡的屋顶，她一直记着。'],
    ['covenant_tiered', '阶梯滴票的第一格水，她逢人就说：「这是给人留的那一口。」'],
    ['power_care', '最长的那个白昼，井泵没有停；阿澄说，那句话她记了一整季。'],
    ['rain_harvest', '荒池里的水，她一桶桶看过，说够洗掉半城的盐壳。'],
    ['heardWell', '你坐过的那级井台，如今被她擦得更亮了一点。'],
  ],
  wenjin: [
    ['sunyard_saved', '晒场最后一锅盐的香味，闻烬一提起眼睛就亮，哪怕账上还缺着口。'],
    ['sunyard_coop', '合股契她压在枕头底下，说这是晒场头一回是「我们自己的」。'],
    ['sunyard_sold', '裁人的名单她还留着，没扔；见你时，话也少了。'],
    ['storm_grab', '三号闸从沙里掏出来的那夜，她递给你一把沾了泥的扳手。'],
    ['rain_sow', '补下的沙麦出芽那天，她拉着你去田埂上看了半天。'],
    ['north_water', '让水三成的账，她在工盟会上拍过桌子，可事后还是把滴票算给了你听。'],
    ['walkedSunyard', '你脱鞋下过的那片盐田，她后来一直给你留着一垄。'],
  ],
  luolan: [
    ['ledger_open', '账本摊在灯下的那一夜，罗阑的手一直在抖，可他没有把话咽回去。'],
    ['ledger_sealed', '封存账本时，罗阑说了声谢谢；那声谢谢，后来一直有点沉。'],
    ['ledger_people', '共审桌旁，罗阑一页页念完了账；他说，这是他头一回不用一个人扛着账。'],
    ['debt_small_first', '小额灯签先兑的那张长桌，是罗阑亲手支起来的。'],
    ['debt_haircut', '一刀切的告示贴出去那天，罗阑把算珠拨得比平时轻。'],
    ['debt_takeover', '商团搬进灯所二楼那天，罗阑把旧账本收进了抽屉最底下。'],
    ['grain_pledge', '「借来的秋天」那行字，是罗阑亲手添上去的。'],
    ['grain_limited', '罗阑说，不押明年的盐，明年才有得选。'],
    ['border_market', '界碑边第一张摊的账，是罗阑蹲在地上替两边记的。'],
    ['tendedMarket', '你在铃栈摆的那张听息桌，罗阑路过时总会停一停。'],
  ],
  qilan: [
    ['north_shared', '听风台上并排放着的那两壶茶，祁岚说，那是这一季最轻的一天。'],
    ['north_firm', '加哨那两夜，祁岚的哨簿上多写了两页，一句抱怨也没有。'],
    ['north_water', '让水三成的决定，祁岚替你挡了不少骂，也从没说过后悔。'],
    ['storm_shelter', '风门打开的那个夜里，是祁岚先抬的木闩。'],
    ['storm_home', '风门没开的那个夜里，祁岚守在门里，把耳朵压得很低。'],
    ['storm_grab', '三号闸修好之后，祁岚在界碑边多站了一班岗。'],
    ['border_market', '互市开张那天，祁岚在界碑边站得笔直，腰上没挂声矢。'],
    ['heardNorth', '你在望风台上坐过的那半天，祁岚说，风都替你记着。'],
  ],
  lingzhou: [
    ['little_lights', '无名灯那一夜，聆昼摇着铜铃念完了名字，嗓子哑了也没停。'],
    ['festival_cash', '灯会折成灯票那天，聆昼抱着铜铃站了很久，到底没摇。'],
    ['no_festival', '长夜节没点的那些灯，聆昼说，她都悄悄记在了心里。'],
    ['cool_night', '共享凉夜那一晚，聆昼把病房的帘子掀开一条缝，让风声和笑声都进来了一点。'],
    ['covenant_assembly', '三天共感席把水表排出来的时候，聆昼在末席低声哭了一下，又笑了。'],
    ['rain_joy', '孩子在盐雨里跑的那半个时辰，聆昼说，那是这一季心塔最亮的一刻。'],
    ['power_care', '最长的白昼里，心塔的十一个孩子睡着的时候，聆昼一直摇着蒲扇。'],
    ['satCircle', '你开过的那几席共感席，聆昼把铜铃挂在了最顺手的地方。'],
  ],
};

function bondTier(value) {
  if (value >= 70) return 'close';
  if (value >= 50) return 'warm';
  if (value >= 30) return 'known';
  return 'far';
}

function epilogueFor(npcId, endingId, state) {
  const base = (EPILOGUE_BASE[endingId] && EPILOGUE_BASE[endingId][npcId]) || '';
  const bondValue = num(state.bonds[npcId], FALLBACK_BONDS[npcId] || 0);
  const tierLine = (EPILOGUE_TIER[npcId] && EPILOGUE_TIER[npcId][bondTier(bondValue)]) || '';
  let flagLine = '';
  const list = EPILOGUE_FLAGS[npcId] || [];
  for (let i = 0; i < list.length; i += 1) {
    if (has(state.flags, list[i][0])) {
      flagLine = list[i][1];
      break;
    }
  }
  return base + flagLine + tierLine;
}

// ─────────────────────────────────────────────────────────────────────────────
// 四、buildEndingPage
// ─────────────────────────────────────────────────────────────────────────────

export function buildEndingPage(state) {
  const s = isObj(state) ? state : {};
  const id = ENDING_IDS.includes(s.endingId) ? s.endingId : 'warm-afterglow';
  const base = ENDING_BASE[id];
  const labels = ENDING_LABELS[id] || { name: base && base.kicker, en: '' };
  const n = normalize(s);

  let body;
  if (base && typeof base.echo === 'function') {
    const echo = base.echo(n.flags) || [];
    body = base.body.slice();
    if (echo.length) body[body.length - 1] += echo.join('');
  } else {
    body = base ? base.body.slice() : [];
  }

  return {
    id,
    name: labels.name,
    en: labels.en,
    kicker: base.kicker,
    glyph: base.glyph,
    tone: base.tone.slice(),
    lede: base.lede,
    body,
    closing: base.closing,
    headline: base.headline,
    verdicts: verdictsFor(id, n.stats, n.macro, n.flags),
    epilogues: PEOPLE.map((p) => ({
      npcId: p.id,
      name: p.name,
      text: epilogueFor(p.id, id, n),
    })),
    replayHint: base.replayHint,
  };
}
