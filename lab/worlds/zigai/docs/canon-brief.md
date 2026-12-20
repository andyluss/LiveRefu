# 《紫垓 · 环外长夜》Canon Brief · 一页速查（实现/QA 用）

> **ZIGAI: THE OUTER NIGHT** · 灯历四十一年 · 长夜季 · 七更
> 单一事实来源的优先级：`design-contract.md`（硬定名/系统）≥ 本文件（内容侧定稿）> `world-bible.md`（扩展与语气）。
> 本次内容落盘：`src/content/codex.js`、`events.js`、`endings.js`、`voices.js`，文档 `docs/world-bible.md`、`docs/canon-brief.md`。
> 若需改动 flag 或事件数值，请同时更新本文件与 lead 的 `src/sim/campaign.js`。

---

## 1. 定名与硬数字（不可改）

| 项 | 定名 / 数值 |
| --- | --- |
| 游戏名 | 《紫垓 · 环外长夜》 / **ZIGAI: THE OUTER NIGHT** |
| 恒星系 | **烬弧**（CINDER ARC），K 型橙矮星，六颗行星：翠垣、暖渚、潮畦、炽畿、赭鲸、紫垓 |
| 家园行星 | **紫垓**（ZIGAI-6），名义第六行星、行星学会灯历 4 年降格为矮行星；紫褐色 tholin 冰原 |
| 紫垓数值 | 半径 **1,460 km** · 重力 **0.34 g** · 均温 **−208°C** · 自转 **71 小时** · 公转 **311 地球年** · 日距约 **41 AU** · 薄氮甲烷大气 |
| 卫星 | **弦月**（半径约 310 km，潮汐锁定，永远同一面朝向紫垓；背面有灰隼旧靶场与导航灯） |
| 长夜季 | 每 **11** 年一次（灯历 8 / 19 / 30 / 41），太阳暗 **11** 天；正午照度不足平日 **千分之三** |
| 七更 | 一更·落钥 21:00–23:00 / 二更·矿灯 23:00–01:00 / 三更·假面 01:00–03:00 / 四更·军单 03:00–05:00 / 五更·停摆 05:00–07:00 / 六更·断线 07:00–09:00 / 七更·启明 09:00–11:00（长夜季最后一夜） |
| 年份 | **灯历 41 年**（= 第四次长夜季）；灯历元年 = 灰湾第一盏中继灯；现已过 41 年 |
| 主城 | **夜港**（NIGHTPORT），灰湾盆地；六块：归灯站 / 深井塔 / 六署稽核哨 / 灰隼营 / 不夜街 / 机工坞 |
| 玩家阵地 | **归灯站**（HOMELAMP STATION，`homelamp`） |
| 玩家头衔 | **执灯人**；玩家席名 **归灯席** / 夜港共治公约；主色 `#7bf5df` + `#ffd37c` |
| 前任 | **陆烬**，第十三任执灯人，灯历 38 年接灯，灯历 41 年长夜季前 9 天「断灯夜」后失踪（不出场）；玩家是第十四任（断灯夜后第九天接灯） |
| 居民 | **猫裔**（FELIN），九命号后代，五支：短耳工裔 / 长尾航裔 / 白斑医裔 / 夜眼哨裔 / 卷耳簿裔 |
| 内环 | 翠垣（主星）、暖渚（群岛）、潮畦（潮间农场）→「垣上人」；外环：紫垓、炽畿、赭鲸 →「垓民」 |
| 虚拟 / 线下 | **镜域**（THE MIRROR）↔ 指标 `net`；**街面**（THE STREET）↔ 指标 `street` |
| 灰色筹码 | **暗账**（THE DARK LEDGER）↔ 指标 `leverage` |
| 货币 / 资源 | **灯币** lumen；**冰晶** ice · **堇晶** ore · **氦三** he3 · **算力** compute |
| 关键数字 | 灰湾盆地直径 **41 km**；大穹顶 **9** 座；街面中继灯 **41** 座；可探索站点 **12** 个；《夜账》现存 **41 页**；断灯夜 **41 小时**；录音 **41 秒 / 41.7 MHz**；归航灯心跳 **11 秒**；白噪彗周期 **127 年** |
| 人口 | 夜港约 **4.6 万**（屏籍 **39,412**，暗户约 **7,000**）；紫垓总计约 **5.6 万**；镜域注册屏名约 **17.6 万** |
| 五方规模 | 矿盟在册矿工 **12,400**；商会挂灯铺面 **83** 家、摊位约 **300** 个；灰隼在册外协 **480**；机工社机籍 **1,900** + 人类学徒 **900**；六署驻垓 **62** 人 |
| 其他定值 | 六署采办单年额约 **2.6 亿灯币**；回扣惯例 **报损一成五**；审计组翠垣→紫垓 **11 天**；九两当铺 **13** 本当票簿；镜域延迟 公共 **0.8 s** / 付费 **0.2 s**；暖壳服滤芯 **60** 灯币；一碗面 **8** 灯币 |

---

## 2. 五方 · 颜色 · 领袖 · 据点 · 口号

| id | 名称（简称） | 领袖 | 据点（district id / 名） | 颜色 | 口号 | 诉求 / 软肋 |
| --- | --- | --- | --- | --- | --- | --- |
| `vein` | 深矿联合（矿盟） | **霍砚**「铁耳」（短耳工裔） | `deepwell` 深井塔 | `#f0b35e` 琥珀 | 井不下班，人不熄灯。 | 稳矿权·保产量；安全账不平、产量瞒报、暗盘尾矿 |
| `neon` | 霓虹商会（商会） | **娄绯**「七尾」（长尾航裔） | `nightstreet` 不夜街 | `#ff5fa2` 洋红 | 灯牌亮着，钱就还在路上。 | 松绑夜市·少查暗盘；梦盐掺假、义体租约高利、买热搜 |
| `falcon` | 灰隼安保（灰隼） | **岑隼**「独耳」（夜眼哨裔） | `falconpost` 灰隼营 | `#8fb4e6` 钢蓝 | 秩序不是免费的，今晚谁付账？ | 增聘外协·多亮街灯；两份钱、清街私怨、收件队 |
| `machine` | 机工社（机工） | **阿织**「织梭·零九」（合成人） | `machineyard` 机工坞 | `#74efc0` 薄荷 | 我们不是工具，也不是人；我们是工友。 | 承认机籍·维修权；停摆卡算力、内部两派、工头跑暗线 |
| `authority` | 六署环防（六署） | **白珩**「白督察」（卷耳簿裔） | `auditpost` 六署稽核哨 | `#e4e9ff` 冷白 | 审计不是刁难，是手续。 | 足额交军单·账面干净；合规协办费、托管令 |
| `player` | 归灯席 | 执灯人（你） | `homelamp` 归灯站 | `#7bf5df` + `#ffd37c` | 灯亮着，话就还能说下去。 | 敲更、掌钥、记《夜账》；六席里的第六把椅子 |

> 五方**不是**善恶阵营：每一方都有一句站得住脚的话，也有一笔见不得人的账。不要写成脸谱化的「坏公司／好人反抗军」。

### 六块街区（`districts.js`）
`homelamp` 归灯站（枢纽，毁则 dark） · `deepwell` 深井塔 · `auditpost` 六署稽核哨 · `falconpost` 灰隼营 · `nightstreet` 不夜街 · `machineyard` 机工坞。
五处可争夺街区（`CONTESTED_DISTRICTS`）：deepwell、auditpost、falconpost、nightstreet、machineyard。
归属 `owner ∈ player|vein|neon|falcon|machine|authority|neutral`；「全控五区」= hegemon。

---

## 3. 人物表（`CODEX.people`，共 17 位）

`faction` 只能取：`vein | neon | falcon | machine | authority | player | other`。

| id | 姓名（别名） | faction | 身份 | 一句话 / 剧情钩子 |
| --- | --- | --- | --- | --- |
| `player` | 新任执灯人（你） | player | 第十四任执灯人 | 四条出身路：井架/账房/机工坞/六署通信台；灯钥与半本夜账在你手里 |
| `lujin` | 陆烬（第十三任执灯人） | player | 前任执灯人，断灯夜后失踪 | 留下半本《夜账》、半枚灯钥、41 秒录音；不出场 |
| `huoyan` | 霍砚（铁耳） | vein | 深矿联合理事 | 深井塔八层；右耳铁壳拾音器；欠岑隼一条命；三号井/矿难 |
| `loufei` | 娄绯（七尾） | neon | 霓虹商会会长 | 七枚尾环=七本不写她名字的账；白露的老板 |
| `censun` | 岑隼（独耳） | falcon | 灰隼安保总队长 | 灯历 33 年二号井火灾丢左耳；替六署清街、替商会看场 |
| `azhi` | 阿织（织梭·零九） | machine | 机工社发言人，合成人 | 出厂编号 09；「机籍不是奖状，是户口」；停摆的发起人 |
| `baiheng` | 白珩（白督察） | authority | 六署环防督察专员 | 每天傍晚南窗前站十分钟；不贪，但会签「协办费」；揣着托管令 |
| `zhoulan` | 周岚 | player | 归灯站值守长，卷耳簿裔 | 在归灯站烧了 21 年灯；半本《夜账》的保管人；新账的守夜人 |
| `hanqing` | 韩青 | vein | 深井三号夜班班长，短耳工裔 | 下井点名两次；透水时带 23 人退进急救硐室；后为三号井井长 |
| `ayan` | 阿盐 | neon | 不夜街「咸梦」摊主，白斑医裔 | 梦盐调香师 + 醒酒汤；那批「甜得发苦」的货是她先掀的摊 |
| `xiaojiu` | 小九 | machine | 机工坞机籍少年，机龄 11 | 搬折叠桌去稽核哨门口帮工友填屏籍；排队号 1907 |
| `bailu` | 白露（露台歌姬） | machine | 不夜街 AI 偶像 | 第 1,000 场停了三秒：「我不是皮套。」 |
| `jiuliang` | 九两 | other | 九两当铺掌柜 / 暗账掮客 | 暗账记在当票背面；13 本当票簿；爱倒茶 |
| `xielinchuan` | 谢临川（长庚号特使） | other | 翠垣外环事务代表 | 旧公文包，锁扣用灯绳绑着；带《托管令》来 |
| `banyao` | 半钥（熄灯者） | other | 镜域地下组织「熄灯者」联络人 | 41.7 MHz；把录音和「灯的另一半在归航灯」递给你 |
| `luoshouzhuo` | 罗守拙 | authority | 六署稽核哨一等稽核员，白珩副手 | 回执日期栏从不出错；送单、盖章、先填日期 |
| `aheng` | 阿蘅（灯婆） | other | 灰湾灯龛守龛人 | 灯母信仰；还灯、灯墙；一更落钥端清汤到归灯站门口 |

**人物关系钉子**
- 霍砚 ↔ 岑隼：灯历 33 年二号井火灾，岑隼救出 11 人、丢了左耳；霍砚每年把二号井护井单给灰隼（从不言谢）。
- 娄绯 ↔ 白露：老板与最贵的灯牌；白露「我不是皮套」让娄绯摔了杯子，又把那三秒剪成新歌序曲。
- 阿织 ↔ 小九：机工社的现在与下一代；小九要一张写自己名字的屏籍。
- 白珩 ↔ 罗守拙：规矩与「规矩的手」。
- 半钥 ↔ 陆烬 / 熄灯者：半钥递来录音与灯钥线索，但**不是**陆烬本人。
- 周岚 ↔ 陆烬 ↔ 你：半本《夜账》和半枚灯钥的传递链。

---

## 4. 余垓带 12 站点（`sites.js`，id 固定）

| id | 名 | 类型 | tier | rival | 一句话 |
| --- | --- | --- | --- | --- | --- |
| `shuangji` | 霜畿 | 矮行星 | 1 | vein | 蓝白盐霜的冰原，矿盟前身灯历九年旧铜牌 |
| `yanjiu` | 盐臼 | 矮行星 | 1 | neon | 会喷盐的冰火山；梦盐载体与盐桶夹层 |
| `jinyu` | 烬屿 | 矮行星 | 1 | vein | 紫垓的「小影子」，堇晶露头像坏掉的霓虹灯管 |
| `huisheng` | 回声礁 | 旧中继残骸 | 1 | machine | 撞进冰环的旧镜域中继，还在用摩尔斯电码问好 |
| `yuangai` | 远垓站 | 环防哨站 | 1 | authority | 六署最外圈的白色图钉，3 名通信兵 + 旧咖啡机（初始归 authority） |
| `bainao` | 白噪彗 | 短周期彗星 | 1 | neon | 127 年一遇；走私船躲进彗发白噪 |
| `xianyue` | 弦月背站 | 卫星 · 弦月 | 2 | falcon | 灰隼旧靶场 + 导航灯（兼低轨镜域中继） |
| `hanzhi` | 寒垈 | 矮行星 | 2 | vein | 冰壳厚、堇晶多，「寒到连抱怨都冻住」 |
| `dunhuan` | 钝环遗骸 | 旧时代聚落船 | 2 | machine | 九命号姊妹船；船壳里还有半座没醒的城市 |
| `heibing` | 黑冰矿脉 | 柯伊伯带天体 | 3 | vein | 旧称「第七矿脉」；冰下每 11 秒亮一下 |
| `chijing` | 赤镜阵 | 废弃集光阵 | 3 | neon | 十一面赤红巨镜；商会拿它播 AI 偶像深夜频道 |
| `guihang` | 归航灯 | 先代灯塔 | 3 | machine | 比九命号还早的青铜灯罩；每 11 秒眨一次「心跳」；另半枚灯钥的线索 |

`tier` 名称：1 内环余垓 / 2 中环余垓 / 3 深垓。`SITE_TIERS` 的提示文案见 `sites.js`。

---

## 5. 七事件 · 21 个 flag（`events.js` 定稿）

> 事件顺序 = `watch` 1..7。每条 3 个 choice；**每个 choice 恰好带 1 个 flag**；`effects` 只含 `res / trust / meters / flags` 四类键。
> 数值都在设计契约范围内：trust ±2–8、meters ±3–8、资源 ±10–50。无严格占优项；七更三选一幅度最大。

### 5.1 事件与选择

| watch | id | 标题 | source（电波来源） | choice id → label | flag | effects 速记 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `evt_blackout` | 断灯之后 | 镜域热帖 #陆烬去哪了# · 夜航热搜第一 | `w1_open` 把半本《夜账》摊到镜域上 | `open_ledger` | compute−10；auth−5 neon+3 mach+2；net+7 street+3 lev−4 |
| 1 | | | | `w1_seal` 按规程封存，把夜账交给稽核哨 | `cover_ledger` | auth+5 falc+2；net−4 street−3 lev−3 |
| 1 | | | | `w1_hide` 先不交。抄一份，自己留着查 | `hidden_ledger` | compute−10；mach+2 auth−2；lev+5 net−3 |
| 2 | `evt_mine` | 深井三号，二十三个名字 | 镜域直播 · 三号井头灯 #23个名字# | `w2_rescue` 开备用泵，抽水救人 | `mine_rescue` | ore−20 lum−20；vein+5 auth−2；net+4 street+5 |
| 2 | | | | `w2_seal` 落防水闸，保住四号脉 | `mine_sealed` | ore+30；vein−5 auth+3；net−5 street−6 lev+3 |
| 2 | | | | `w2_stream` 把直播权交给商会，打赏抵抽水钱 | `mine_streamed` | lum+30；neon+4 vein−3；net+6 street+3 lev+3 |
| 3 | `evt_mask` | 白露没有笑 | 镜域热搜 #白露不是皮套# · 第 1,000 场直播 | `w3_lift` 给白露发一张机籍，替她作保 | `mask_lifted` | compute−10；mach+6 auth−4 neon+2；net+6 street+3 |
| 3 | | | | `w3_seal` 封露台、抄梦盐，把假面撕下来 | `mask_sealed` | lum+10；auth+4 falc+3 neon−5 mach−3；net−5 street−3 lev+3 |
| 3 | | | | `w3_bail` 拿共治的灯币，给义体租约垫息 | `mask_bailed` | lum−30；mach+3 falc−3 neon−2；street+7 net+3 lev−3 |
| 4 | `evt_procure` | 第四页 | 六署环防 · 灯历四十一年长夜季采办单 G-7/附 4 | `w4_honest` 照单足额交，回执签得干干净净 | `faithful_procurement` | lum−30；auth+6 falc+2；lev−4 net+3 |
| 4 | | | | `w4_inflate` 报损一成五，余货走暗盘 | `inflated_procurement` | lum+50；auth+3 neon+2 vein−3；lev+6 net−3 |
| 4 | | | | `w4_expose` 把第四页拍进镜域，让全城都看见 | `fourth_page_exposed` | compute−10；auth−8 falc−6 mach+4 neon+4；net+8 street+5 lev−5 |
| 5 | `evt_strike` | 机工坞不打烊，只是不转了 | 机工坞 · 停摆声明 第 1 号 | `w5_pact` 签《机籍临时约》，让机工坞先转起来 | `strike_pact` | lum−20 compute−10；mach+7 auth−5；net+4 street+4 lev−3 |
| 5 | | | | `w5_break` 让灰隼进坞“维持秩序”，先把灯修好 | `strike_broken` | auth+5 falc+5 mach−8 neon−2；net−5 street+4 lev+4 |
| 5 | | | | `w5_buy` 让商会垫账，把三个月的灯费先买下来 | `strike_bought` | lum+30；neon+5 mach−2 auth−2；lev+5 net+3 street+3 |
| 6 | `evt_blackout2` | 灯没有回来，人也没有 | 镜域 · 未登记中继 41.7 MHz（断续） | `w6_air` 把四十一秒录音放给全城，一个编号不剪 | `recording_aired` | compute−20；auth−6 falc−4 mach+3 neon+3；net+8 street+5 lev−4 |
| 6 | | | | `w6_trade` 和六署做交易：交录音源，换四十八小时不断线 | `recording_traded` | compute+20；auth+6 falc+3 mach−3；net−5 street−3 lev+4 |
| 6 | | | | `w6_key` 跟着信标走：去归航灯，取回另一半灯钥 | `key_found` | lum−20 compute−10；mach+4 auth−3 falc−2；net+3 street+4 lev−3 |
| 7 | `evt_dawn` | 长庚号抵轨 | 长庚号 · 对接频道 08 / 归灯站全城广播 | `w7_sign` 签托管令：把灯网交给长庚号与六署 | `trusteeship_signed` | lum+40 he3+20；auth+8 falc+4 vein+2 mach−4 neon−2；net−6 street−5 lev−3 |
| 7 | | | | `w7_vote` 不签。发起全城自治公投，一灯一票 | `referendum_called` | lum−30 compute−20；vein+3 neon+3 falc+3 mach+4 auth−4；net+8 street+8 lev−4 |
| 7 | | | | `w7_seize` 撕了托管令：灯网由归灯席自管 | `lamp_seized` | lum+20；auth−8 falc−5 vein+2 neon+2 mach+2；street+6 net−3 lev+6 |

**快速校验锚点**：`EVENTS.length === 7`；`watch` 依次 1..7；每事件 `choices.length === 3`；`flags` 去重后总数 **21**；choice id 全局唯一。
**事件 id 顺序**：`evt_blackout` → `evt_mine` → `evt_mask` → `evt_procure` → `evt_strike` → `evt_blackout2` → `evt_dawn`。

### 5.2 Flag 总表（21 · 唯一清单）

> flag 全部写入 `state.flags[flag] = true`（`applyEffects`）。**当前 `campaign.js` 不把 flag 当硬阈值**；它们用于留痕、文案引用、调试 / 灯谱与结局叙事的「风向」。下表「结局风向」是设计意图，不是判定条件。

| flag | 事件 · choice | 含义 | 结局风向（设计意图） |
| --- | --- | --- | --- |
| `open_ledger` | 1 · `w1_open` | 半本《夜账》公开 | common（透明、net↑、leverage↓；伤 authority） |
| `cover_ledger` | 1 · `w1_seal` | 夜账交六署封存 | falcon / 秩序（authority↑、net/street↓） |
| `hidden_ledger` | 1 · `w1_hide` | 私留抄本 | drift / 强人 / 暗线（leverage↑） |
| `mine_rescue` | 2 · `w2_rescue` | 停四号脉，抽水救人 | common / street（牺牲 ore、lumen） |
| `mine_sealed` | 2 · `w2_seal` | 落闸保四号脉 | vein / authority（产量与秩序；street 重挫） |
| `mine_streamed` | 2 · `w2_stream` | 直播众筹抽水 | neon（商会流量与好感；矿盟丢脸） |
| `mask_lifted` | 3 · `w3_lift` | 给白露发机籍 | machine / common |
| `mask_sealed` | 3 · `w3_seal` | 封露台、抄梦盐 | falcon / authority |
| `mask_bailed` | 3 · `w3_bail` | 共治垫息义体租约 | street / machine（lumen 代价） |
| `faithful_procurement` | 4 · `w4_honest` | 足额交军单 | common / authority（leverage↓） |
| `inflated_procurement` | 4 · `w4_inflate` | 报损一成五 | 暗线 / drift（leverage↑、lumen↑） |
| `fourth_page_exposed` | 4 · `w4_expose` | 公开第四页 | common / street（net↑↑；authority、falcon 重挫） |
| `strike_pact` | 5 · `w5_pact` | 签《机籍临时约》 | machine / common |
| `strike_broken` | 5 · `w5_break` | 灰隼清坞强制复工 | falcon / authority（machine 重挫） |
| `strike_bought` | 5 · `w5_buy` | 商会垫账买安静 | neon（leverage↑） |
| `recording_aired` | 6 · `w6_air` | 全城公放陆烬录音 | common / street（authority、falcon 重挫） |
| `recording_traded` | 6 · `w6_trade` | 交录音换不断线 | falcon / authority |
| `key_found` | 6 · `w6_key` | 取回另半枚灯钥 | common / machine（陆烬线收束；authority 起疑） |
| `trusteeship_signed` | 7 · `w7_sign` | 签托管令 | falcon（authority/falcon 大增；net/street 降），否则 drift |
| `referendum_called` | 7 · `w7_vote` | 发起自治公投 | common（需其余数值达标；authority 被绕过） |
| `lamp_seized` | 7 · `w7_seize` | 撕令，灯网由归灯席自管 | 强人 / hegemon 方向（若未全控五区，多落 drift）；street↑、leverage↑ |

**「灯谱」/ 电波引用示例**：`state.flags.open_ledger` →「那本摊在镜域上的夜账」；`trusteeship_signed` →「盖了章的那张第四页」；`key_found` →「两半灯钥终于对上了齿」；`lamp_seized` →「那晚的广播里只有一个声音」。以上仅作叙事用途。

---

## 6. 八结局（`endings.js` 定稿）

> 判定优先级（`campaign.js` · `computeEnding`）：**dark > hegemon > common > 四阵营结局 > drift**。
> 以下 `condition` 与 `campaign.js` 的 `ENDING_RULES` / `endingScores` **逐项对齐**；改阈值请同步改文案。

| 优先级 | id | 标题 / EN | kicker · tone | condition（与实现一致） | 气质 |
| --- | --- | --- | --- | --- | --- |
| 1 | `common` | 万灯共治 / THE TEN THOUSAND LIGHTS | 终局 · 共治 / 共治 | 七更结束时：五方平均信任 ≥56 且至少两方结盟（信任 ≥65；研发「共治宪章」后为 ≥60）；**五方每一方信任都 ≥38（没有任何一方翻脸）**；镜域舆情与街面灯势均 ≥58；暗账 ≤45；归灯席名下星图站点 ≥5；人口 ≥32；**归灯站灯芯 ≥50%**（`homelamp.hp / maxHp`）。 | 吵着过日子的共治，不是童话 |
| 2 | `vein` | 铁脉长明 / THE VEIN ENDURES | 终局 · 铁脉 / 铁脉 | 矿盟信任 ≥60，拥有深井塔或 ≥2 座堇晶井；倾向分最高且 ≥68：矿盟信任 + 深井塔 10 + 堇晶井×4 + 深冷提纯 4 + 聚变回环 3。 | 产量、工龄与班次；井下的人挺直腰 |
| 3 | `neon` | 不夜共荣 / NEON WITHOUT END | 终局 · 不夜 / 不夜 | 商会信任 ≥60，拥有不夜街或 ≥1 座不夜集市；倾向分最高且 ≥68：商会信任 + 不夜街 10 + 集市×5 + min(8, 交易总额/50) + 夜港夜约 4。 | 灯更亮、钱更活、夜更长 |
| 4 | `falcon` | 灰隼守夜 / THE FALCON KEEPS WATCH | 终局 · 守夜 / 守夜 | 灰隼或六署至少一方信任 ≥60；倾向分最高且 ≥68：max(灰隼, 六署) + 灰隼营 10 + 六署稽核哨 8 + 哨戒塔×3 + 暗账 ≥40 时 6 + 街面 ≥60 时 4。 | 安全、安静、有人站着 |
| 5 | `machine` | 机火新历 / A NEW CALENDAR OF FIRE | 终局 · 机火 / 机火 | 机工社信任 ≥60，且 ≥1 座镜域中继；倾向分最高且 ≥68：机工信任 + 机工坞 10 + 中继×5 + 机籍法案 8 + 共治宪章 4 + min(4, 算力产出×10)。 | 机籍有名、算力当家、人类换了班表 |
| 6 | `hegemon` | 一灯照彻 / ONE LAMP OVER ALL | 终局 · 一统 / 一统 | **提前终局**：五个可争夺街区（深井塔、六署稽核哨、灰隼营、不夜街、机工坞）全部由归灯席接管（武力或混合皆可）。 | 只剩一个声音；一盏灯都没灭 |
| 7 | `drift` | 余灯未熄 / THE LAMPS STILL BURN | 终局 · 余灯 / 余灯 | 撑到七更结束，以上均未触发（无全控、无共治、无阵营倾向分 ≥68）。 | 谁也没赢，灯还亮着 |
| 8 | `dark` | 长夜无灯 / THE LONG NIGHT | 终局 · 长夜 / 长夜 | 归灯站被毁 / 人口归零 / 街面灯势归零；或终局时五方平均信任 <22、街面灯势 <20。 | 熄灯有尊严，但灯确实灭了 |

**`campaign.js` 规则摘要（19:20 修订：common 新增 `minTrust ≥ 38`、`corePct ≥ 50`）**
- 立即判 `dark`：`homelamp.hp <= 0` ∨ `pop <= 0` ∨ `meters.street <= 0`。
- 立即判 `hegemon`：5 个 `CONTESTED_DISTRICTS` 的 `owner === 'player'`。
- 七更末：`avgTrust < 22` ∨ `street < 20` → `dark`。
- `common`：`avgTrust ≥ 56 ∧ allies ≥ 2 ∧ minTrust ≥ 38 ∧ net ≥ 58 ∧ street ≥ 58 ∧ leverage ≤ 45 ∧ player sites ≥ 5 ∧ pop ≥ 32 ∧ corePct ≥ 50`。
  - `minTrust = min(trust.vein, trust.neon, trust.falcon, trust.machine, trust.authority)`：五方最低信任，任何一方不得翻脸/掉线。
  - `corePct = districts.homelamp.hp / districts.homelamp.maxHp × 100`：归灯站灯芯百分比，未被打残。
- 否则 `endingScores`：`eligible` 门槛 + `score ≥ 68`，取最高（并列按 `FACTION_ORDER = vein, neon, falcon, machine, authority`）。
  - `vein` eligible：`trust.vein ≥ 60 ∧ (own deepwell ∨ oreRigs ≥ 2)`
  - `neon` eligible：`trust.neon ≥ 60 ∧ (own nightstreet ∨ markets ≥ 1)`
  - `falcon` eligible：`trust.falcon ≥ 60 ∨ trust.authority ≥ 60`
  - `machine` eligible：`trust.machine ≥ 60 ∧ relays ≥ 1`
- 都不满足 → `drift`。
- `endingIcon`：common 灯 / vein 矿 / neon 霓 / falcon 隼 / machine 机 / hegemon 冠 / drift 余 / dark 熄。

**结局文案的收束人物**（每条 epilogue 5 段，必须写到具体人 / 地点）：
- common：六席长桌、霍砚让份子、韩青守井口、娄绯明码摊位费、白露合约、阿织与小九排队、白珩被审计、周岚新账。
- vein：深井塔八层成调度中枢；韩青井长；不夜街缩成三巷；机工坞变检修大队；灰隼裁半；白珩窗前 5 分钟。
- neon：不夜街全天灯；夜市明码涨租；白珩调回翠垣；阿织「机工创业园」；小九成白露搭档；赤镜阵循环 15 秒。
- falcon：临时管理委员会；清街名单；机工坞岗哨；小九被「收容安置」；娄绯被带走 48 小时；「今晚回家的路上有人站着」。
- machine：机火新历元年；小九屏籍；霍砚四班倒；白珩的联络官签到；岑隼应急维修队；阿盐的机偶「半盏」。
- hegemon：五区同色；一盏灯都没灭；霍砚顾问室；娄绯没再出现；岑隼换臂章；阿织第五工区；白珩烧托管令；周岚的警告。
- drift：托管令没签没撕；长庚号等三天走人；五方各保一样；周岚「活页账」；半钥频率还响。
- dark：熄灯是一扇扇窗；最后一条镜域消息；谢临川与没签的托管令；阿织主板的六小时；周岚带账出城；白珩最后一页值班日志。

---

## 7. 时间线速记（19 条，`CODEX.timeline` 全量）

- 灯历前 63 年 九命号抵烬弧 → 前 23 年 钝环号失联 → 前 9 年 灰湾第一口冰井
- **灯历元年** 第一盏中继灯（何烛/灯母，灯历起算） → 4 年 紫垓被降格 → **8 年 第一次长夜季**（七更制，执灯人起设）
- 9 年 霜畿铜牌 → 14 年 六署设稽核哨 → 19 年 灰隼起家 → 22 年 不夜街开街 → 26 年 机工社占坞 → 28 年 机籍登记令 → 30 年 《夜港共治公约》
- 33 年 深井二号火灾（岑隼丢耳） → 35 年 深井三号投产 → 37 年 白露首演 → **38 年 陆烬接灯**（第十三任） → **41 年 长夜季前 9 天 断灯夜**（41 小时） → **41 年 长夜季**：你接灯（第十四任，断灯夜后第九天）· 长庚号抵轨

> 长夜季年份：**8 / 19 / 30 / 41**（每 11 年，41 年是第 4 次）。不要写成别的年份。

---

## 8. 数值与文本红线（QA 必查）

**A. 硬数字 / 定名（写错即 bug）**
- 紫垓：半径 1,460 km（不是 1,460 英里）、0.34 g、−208°C、自转 71 小时、公转 311 地球年；薄氮甲烷大气；卫星「弦月」（不叫「月弦」）。
- 长夜季 11 天 / 每 11 年；七更名目顺序不能错；更钟 21:00 → 次日 11:00；正午照度「不足平日千分之三」。
- 灯历 41 年；灯历元年=第一盏中继灯；长夜季 8/19/30/41；断灯夜 = 灯历 41 年长夜季前 9 天（41 小时），断灯夜后第九天长夜季一更你接灯；《夜账》41 页；录音 41 秒 / 41.7 MHz；归航灯 11 秒；灰湾直径 41 km；街面中继 41 座；大穹顶 9 座；站点 12 个。
- 五方 id / 名称 / 领袖 / 据点 / 颜色（§2 表）不得改动；玩家 `homelamp` / 归灯席 / `#7bf5df` + `#ffd37c`；「归灯席」不写「归灯会」。
- 头衔 / 别名：霍砚=铁耳、娄绯=七尾、岑隼=独耳、阿织=织梭·零九、白珩=白督察、陆烬=第十三任、玩家=第十四任。
- 八结局 id、七事件 id、21 flag 名不得改（改则同步契约与 campaign）。
- `common` 的额外两条：五方最低信任 ≥38（无一方翻脸）与归灯站灯芯 ≥50%；QA 回归 `condition` 时两条都不能漏（灯芯 = `homelamp.hp / maxHp`）。

**B. 常见写错（列表）**
- ✗ 把「六署环防」写成「六署环防局」「六局」；✗ 把「深矿联合」写成「深井联合」；✗ 把「机工社」写成「机工工会」；✗ 把「霓虹商会」写成「霓虹商行」；✗ 把「灰隼安保」写成「灰隼保安」。
- ✗ 「屏籍」写成「屏证 / 户屏」；✗ 「机籍」写成「机牌」；✗ 「暗账」写成「黑账」；✗ 「灯权」写成「灯权值」；✗ 「暗账」指标 `leverage` 写成 `darkLedger`。
- ✗ 把「义体租约」写成「义体租赁合同」；✗ 把「暖壳服」写成「保温服」；✗ 把「梦盐」写成「幻盐」；✗ 把「落更」写成「落班」（可用口语，但定名是「落更」）；✗ 把「镜域」写成「镜网」；✗ 把「长庚号」写成「长庚舰」。
- ✗ 把陆烬写活、写出场、写回夜港主持终局；✗ 把归航灯写成六署/机工社的资产；✗ 把弦月背站写成九命号母舰。
- ✗ 把猫裔写成只会「喵」的萌宠；✗ 把五方里的任何一方写成纯恶；✗ 写现实品牌 / 现实政治 / 真实宗教。

**C. 文本长度 / 结构（自检用）**
- `CODEX`：`chapters.length === 8` 且 id 顺序 `world, felin, nightport, five-lamps, mirror-street, ledger, afterverge, seven-watches`；每章 paragraphs 4–6、facts 2–5（现为 5）、quote 1 条、visual 属 `planet|spectrum|rings|grid|street|ledger|belt|watch`（各章用其一：planet/spectrum/grid/rings/street/ledger/belt/watch）。
- `CODEX.people.length === 17`（≥12）；`timeline.length === 19`（≥12）；`glossary.length === 43`（≥24）。
- `events`：7 条；每 3 choices；effects 键仅 `res|trust|meters|flags`；`res` 键仅 ice/ore/he3/lumen/compute；`trust` 键仅 vein/neon/falcon/machine/authority；`meters` 键仅 net/street/leverage；trust 幅度 2–8、meters 3–8、资源 10–50；无 0 值。
- `endings`：8 条、id 顺序 `common, vein, neon, falcon, machine, hegemon, drift, dark`；每条 epilogue 5 段；有 quote{text,by}、condition、tone（1–2 字）、en（全大写）、kicker（`终局 · X`）、summary。
- `voices`：net 18、street 18、wire 14；lowTrust/highTrust 各 5 方 × 3；watch 7 条（前缀 `一更·落钥：` … `七更·启明：`）；每条 **18–48 字**（含标点）；**不使用任何 `{占位符}`**；watch 不以 `{name}` 依赖。

**D. 文风红线**
- 不写设定说明书腔、不写中二口号、不写玩法教程（不出现「点击 / 按钮 / 先建再……」）。
- 不写现实热梗与品牌；不网文化；不堆形容词。
- 句子里要有职业细节、价钱、班次、气味、欠条、回执——「灯」要落到电表与租金上。

---

## 9. 内容间咬合速查（防矛盾）

| 线索 | 出现处 | 关键事实（必须一致） |
| --- | --- | --- |
| 半本《夜账》 | codex ledger / 事件 1 / 事件 4 / 结局 | 现存 41 页；夹着采办单复写底稿；「别让灯替人背账」；由周岚交给新任执灯人 |
| 断灯夜 | codex world / ledger / timeline / 事件 6 / 结局 dark | 灯历 41 年 · 长夜季前第 9 天；主中继从里面熄了 41 小时；陆烬失踪；官方称「线路老化事故」；断灯夜后第 9 天 = 长夜季一更，你接灯 |
| 第四页 | 事件 4 / codex ledger / 结局 | 采办单 G-7/附 4「附页·特别条款」；不签托管则六署可接管灯网，灰隼执行，费用自灯税抵扣；白珩：「前三页签了，第四页自然不生效」 |
| 陆烬录音 | 事件 6 / 结局 / 词条 | 41.7 MHz，41 秒；「别找我。去找那些还肯把灯举起来的人。」；末尾 11 秒一次脉冲；指向归航灯 |
| 另半枚灯钥 | 事件 6（`key_found`）/ codex 词条 / world-bible | 归航灯「心跳」里；取回后「控制台亮起两盏小灯」 |
| 归航灯 | codex afterverge / 事件 6 / 词条 / 未解之谜 | 余垓带最深处；比九命号还早；青铜灯罩；每 11 秒眨一次；机工社叫「心跳」 |
| 白露 | codex people / 事件 3 / 结局 | 露台 AI 偶像；第 1,000 场停三秒说「我不是皮套」；娄绯的台柱；机籍编号 1000-B（若 `mask_lifted`） |
| 深井三号透水 | 事件 2 / codex 人物 / timeline | 二更；古盐水囊；23 人困南三巷；韩青夜班班长；霍砚下井；娄绯要直播权 |
| 机籍 / 临时灯牌 | 事件 5 / codex felin、机工社 / 结局 | 六署要名单、换带定位「临时灯牌」；机工坞停摆；小九在稽核哨门口摆折叠桌；排队号 1907 |
| 托管令 | 事件 4 / 7 / 结局 / codex | 翠垣批下；长庚号特使谢临川带来；签→六署代管到下一个长夜季；公投→绕过六署；撕令→归灯席自管 |
| 五方之间的旧账 | codex people / world-bible | 霍砚↔岑隼：33 年二号井火灾；娄绯↔白露：老板与灯牌；白珩↔罗守拙：规矩与手；半钥↔陆烬：录音与灯钥线索（非同人） |
| 灯母 / 灯龛 / 还灯 | codex people 阿蘅 / seven-watches / 词条 | 何烛=灯母；阿蘅=灯婆；名刻灯座底下；灯亮名字就热 |
| 九命号 | codex world、felin、词条 | 播种船；九套生态舱；来灯历前 63 年；夜港最老穹顶用其龙骨 |
| 数字「11」 | 归航灯 / 黑冰 / 长夜季 / 白噪彗 | 归航灯 11 秒；黑冰 11 秒亮；长夜季 11 年 11 天；白噪彗 127 年（非 11）；留白，不下结论 |

---

## 10. 文案位置索引（给 UI）

- 图志：`CODEX.chapters[i]` → `kicker / no / title / lead / paragraphs[] / facts[] / quote{text,by} / visual`；`CODEX.people`、`CODEX.timeline`、`CODEX.glossary`。
- 事件卡片：`EVENTS[i]` → `kicker`（如 `一更 · 落钥`）、`title`、`source`、`body[]`、`quote{text,by}`、`choices[]`（`label` / `hint` / `effects` / `outcome`）。`outcome` 会被 `resolveEvent` 拼进 `〔夜港电波〕${ev.title}：${choice.outcome}`，已按 1–2 句写好。
- 结局：`ENDINGS[i]` → `title / en / kicker / tone / summary / condition / epilogue[] / quote{text,by}`；`endingIcon(id)` 用 `campaign.js` 的映射。
- 电波：`VOICES.net[]` / `street[]` / `wire[]`；`VOICES.lowTrust[faction]` / `highTrust[faction]`；`VOICES.watch[0..6]`。
- 文案里不要塞 HTML；都是纯文本字符串。ASCII 单引号未出现在文本中（中文引号用 “ ” 「 」）。

---

*本文件随内容定稿于 2026-12-20；改动请同步：`events.js` ↔ `canon-brief.md` §5 ↔ `campaign.js` 判定。*
