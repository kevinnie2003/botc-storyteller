# 成就一览

这个文件是自动生成的，不要手改。成就都写在 `web/src/account/achievements.ts`，改完在 `web` 目录跑 `npx vitest run -u` 更新这个文件，不更新的话测试（CI）会报错。

一共 263 个成就（分级的算一个），手挑的稀有成就 65 个。

- 一次：达成一次就算，进度写在成就上。
- 多次：能多次达成，徽章上写次数。
- 分级：同一个数到了更高的一级就升级换名字，到了最高一级（两级以上的）也算稀有。
- 稀有：说书人结算页的“成就统计”里标出来、排在前面。按经验挑的，一个人碰巧才做得到的才算，一桌人一起达成的不算。

## 局数和输赢

| 名字 | 怎么达成 | 类型 | 稀有 | 英文名 | id | 图标 |
| --- | --- | --- | --- | --- | --- | --- |
| 初次登场 | 玩完第一局 | 分级 1/4 |  | Debut | `games` | GiFootprint |
| 常客 | 玩满 10 局 | 分级 2/4 |  | Regular |  | GiTicket |
| 老玩家 | 玩满 50 局 | 分级 3/4 |  | Veteran |  | GiMedal |
| 老戏骨 | 玩满 100 局 | 分级 4/4 | ★ | Old hand |  | GiDramaMasks |
| 首胜 | 赢下第一局 | 分级 1/4 |  | First win | `wins` | GiTrophyCup |
| 小有斩获 | 赢满 10 局 | 分级 2/4 |  | On the board |  | GiPodium |
| 常胜将军 | 赢满 25 局 | 分级 3/4 |  | Champion |  | GiLaurelsTrophy |
| 战无不胜 | 赢满 50 局 | 分级 4/4 | ★ | Unstoppable |  | GiChampions |
| 三连胜 | 连赢 3 局 | 分级 1/4 |  | Hat trick | `streak` | GiFlame |
| 五连胜 | 连赢 5 局 | 分级 2/4 |  | On fire |  | GiHeavyLightning |
| 七连胜 | 连赢 7 局 | 分级 3/4 |  | Seven straight |  | GiFireRing |
| 十连胜 | 连赢 10 局 | 分级 4/4 | ★ | Ten straight |  | GiRocket |
| 正义之师 | 在善良阵营赢 10 局 | 一次 |  | Force for good | `goodWin10` | GiCheckedShield |
| 黑暗势力 | 在邪恶阵营赢 10 局 | 一次 |  | Dark forces | `evilWin10` | GiMoonBats |
| 屡败屡战 | 连输 5 局还在玩 | 一次 |  | Never give up | `loseStreak` | GiMailedFist |
| 东山再起 | 连输至少 3 局之后赢了一局 | 多次 |  | Comeback | `comeback` | GiSunrise |
| 两面派 | 同一天里在善良、邪恶阵营都赢过 | 多次 |  | Two-faced | `twoFaced` | GiDoubleFaceMask |

## 阵营和角色

| 名字 | 怎么达成 | 类型 | 稀有 | 英文名 | id | 图标 |
| --- | --- | --- | --- | --- | --- | --- |
| 百变 | 镇民、外来者、爪牙、恶魔都当过 | 一次 |  | Chameleon | `allTeams` | GiCardRandom |
| 千面人 | 当过 20 个不同的角色 | 一次 |  | Many faces | `roles20` | GiCarnivalMask |
| 本命角色 | 同一个角色玩 10 次 | 一次 | ★ | Signature role | `mainRole` | GiHeartKey |
| 再续前缘 | 连着两局拿到同一个角色 | 多次 | ★ | Déjà vu | `sameRole` | GiRecycle |
| 换换口味 | 玩过 3 个剧本 | 分级 1/4 |  | Change of pace | `scripts` | GiOpenBook |
| 剧本通 | 玩过 10 个剧本 | 分级 2/4 |  | Well read |  | GiBookPile |
| 剧本收藏家 | 玩过 20 个剧本 | 分级 3/4 |  | Collector |  | GiBookshelf |
| 博览群书 | 玩过 30 个剧本 | 分级 4/4 | ★ | Bookworm |  | GiSpellBook |
| 情有独钟 | 同一个剧本玩 20 局 | 一次 |  | Devoted | `oneScript` | GiBookmark |
| 一枪毙命 | 当猎手，白天开枪打死了恶魔 | 多次 | ★ | One shot, one kill | `slayerShot` | GiCrossbow |
| 贞洁之剑 | 当贞洁者被提名，提名你的人当场死了 | 多次 |  | Pure of heart | `virginSword` | GiLotusFlower |
| 引蛇出洞 | 当舞蛇人选中了恶魔，和他换了角色 | 多次 | ★ | Out of the Basket | `snakeCharmer` | GiSnake |
| 不战而胜 | 当镇长，只剩 3 人那天没人被处决，善良赢了 | 多次 | ★ | Standoff | `mayorStandoff` | GiThroneKing |
| 妙手回春 | 当教授，救活了一名玩家 | 多次 |  | Miracle cure | `professorRevive` | GiHealing |
| 顿悟 | 开局是哲学家，后来获得了别的角色 | 多次 |  | Enlightened | `philosopher` | GiIdea |
| 薪火相传 | 当农夫在夜里死了，同一晚有善良玩家变成了农夫 | 多次 |  | Sowing seeds | `farmerPass` | GiWheat |
| 死不瞑目 | 当守鸦人在夜里死了 | 多次 |  | Eyes wide open | `ravenkeeper` | GiRaven |
| 临终遗言 | 当贤者在夜里死了 | 多次 |  | Last words | `sage` | GiScrollUnfurled |
| 茶香四溢 | 当茶艺师，两边邻座都是善良，你们三个都活到了最后，善良赢了 | 多次 |  | Tea time | `teaLady` | GiTeapotLeaves |
| 偷师学艺 | 当一次炼金术士 | 多次 |  | Borrowed powers | `alchemist` | GiFizzingFlask |
| 阴魂不散 | 当报丧女妖在夜里死了，之后同一天里提名了两次 | 多次 | ★ | Restless spirit | `banshee` | GiFloatingGhost |
| 金枝玉叶 | 当公主，第一天你提名的人被处决了，当晚没人死 | 多次 | ★ | Royal favor | `princess` | GiTiara |
| 英雄救美 | 当巡山人，落难少女变成了别的镇民 | 多次 | ★ | To the rescue | `huntsman` | GiHuntingHorn |
| 圣歌送别 | 当唱诗男孩，国王在夜里死了 | 多次 |  | Requiem | `choirboy` | GiMusicalNotes |
| 一曲醉人 | 当吟游诗人，有爪牙被处决了 | 多次 |  | Drinking song | `minstrel` | GiLyre |
| 祖孙情深 | 当祖母，和孙子同一晚死了 | 多次 |  | Family ties | `grandmother` | GiRockingChair |
| 偷梁换柱 | 当工程师，恶魔换成了别的恶魔角色 | 多次 | ★ | Switcheroo | `engineer` | GiMonkeyWrench |
| 改换门庭 | 当异教领袖，游戏中途换了阵营 | 多次 |  | New congregation | `cultLeader` | GiCultist |
| 以和为贵 | 当和平主义者，有善良玩家上了处决台却没死 | 多次 | ★ | Peacekeeper | `pacifist` | GiPeaceDove |
| 福大命大 | 当弄臣，上了处决台却没死 | 多次 |  | Lucky fool | `fool` | GiJesterHat |
| 推翻神权 | 当无神论者，说书人票数过半被处决，善良赢了 | 多次 | ★ | No gods | `atheist` | GiBrokenTablet |
| 护友心切 | 当侏儒，当场杀了提名你朋友的人 | 多次 |  | Protective friend | `gnome` | GiBadGnome |
| 功成身退 | 当 F4（只在首夜得到信息的镇民），第一天被处决了 | 多次 |  | Job done | `f4Day1` | GiCoffin |
| 情报员 | 当 F4（洗衣妇、厨师这类只在首夜得到信息的镇民）玩满 5 局 | 分级 1/4 |  | Informant | `f4Plays` | GiMagnifyingGlass |
| 情报专家 | 当 F4 玩满 10 局 | 分级 2/4 |  | Intelligence expert |  | GiSpyglass |
| 情报头子 | 当 F4 玩满 20 局 | 分级 3/4 |  | Spymaster |  | GiSpy |
| 情报之王 | 当 F4 玩满 30 局 | 分级 4/4 | ★ | Master of secrets |  | GiSpiderWeb |
| 腹背受敌 | 当共情者，开局两边邻座都是邪恶 | 多次 |  | Surrounded | `empathFlanked` | GiTwoShadows |
| 验明正身 | 当送葬者，恶魔被处决了 | 多次 |  | Positive ID | `undertaker` | GiTombstone |
| 正中下怀 | 当僧侣，守护的正好是恶魔那晚要杀的人 | 多次 | ★ | Right on Target | `monk` | GiPrayer |
| 宾至如归 | 当旅店老板，你保护人的那晚是平安夜 | 多次 |  | Safe lodging | `innkeeper` | GiTavernSign |
| 驱邪 | 当驱魔人选中了恶魔，那晚是平安夜 | 多次 | ★ | Cast out | `exorcist` | GiHolyWater |
| 咬钩了 | 当占卜师，红鲱鱼被处决了 | 多次 |  | Took the bait | `redHerring` | GiFishingHook |
| 一眼看穿 | 当占卜师，第一晚就验到了恶魔 | 多次 | ★ | Seen Through | `ftFirstDemon` | GiCrystalEye |
| 真假难辨 | 当占卜师，一晚同时验了恶魔和红鲱鱼 | 多次 | ★ | Double yes | `ftBoth` | GiThirdEye |
| 灌醉 | 当侍臣，灌醉了爪牙或恶魔 | 多次 |  | One for the road | `courtier` | GiWineBottle |
| 食物中毒 | 当食人族，吃到了邪恶，中毒了 | 多次 |  | Food poisoning | `cannibal` | GiRoastChicken |
| 糊涂虫 | 当村夫，几个村夫里醉的是你 | 多次 |  | Muddlehead | `villageIdiot` | GiDunceCap |
| 千杯不醉 | 当水手，上了处决台却没死 | 多次 |  | Iron stomach | `sailor` | GiAnchor |
| 一言定乾坤 | 当戏法师，公开猜中了爪牙和恶魔，善良直接获胜 | 多次 | ★ | Grand reveal | `alsaahir` | GiMagicPalm |
| 听见风声 | 当城镇公告员，有爪牙发起了提名 | 多次 |  | Word on the street | `townCrier` | GiBugleCall |
| 花语 | 当卖花女孩，恶魔举手投了票 | 多次 |  | Language of flowers | `flowergirl` | GiRose |
| 赏金到手 | 当赏金猎人，有邪恶的镇民被处决了 | 多次 |  | Bounty collected | `bountyHunter` | GiWantedReward |
| 弑君 | 当国王在夜里死了 | 多次 |  | Regicide | `king` | GiCrownOfThorns |
| 一语成真 | 当造谣者，有一晚死了至少 2 个人 | 多次 |  | Prophetic words | `gossip` | GiSpeaker |
| 布道 | 当传教士，选中了爪牙 | 多次 |  | Sermon | `preacher` | GiChurch |
| 月圆之夜 | 当半兽人，夜里咬死了一名善良玩家 | 多次 |  | Full moon | `lycanthrope` | GiWolfHead |
| 铜皮铁骨 | 当士兵，活到了第 4 天 | 多次 |  | Battle hardened | `soldier` | GiVisoredHelm |
| 现身 | 当守夜人，把身份告诉了一名玩家 | 多次 |  | Revealed | `nightwatchman` | GiLantern |
| 有样学样 | 当小精灵，获得了那个镇民的能力 | 多次 |  | Copycat | `pixie` | GiFairy |
| 亡者之声 | 当神谕者，你还活着，邪恶玩家已经死了至少 2 个 | 多次 |  | Voices of the dead | `oracle` | GiCrystalBall |
| 眼疾手快 | 当杂耍艺人，猜中了至少 3 个角色 | 多次 |  | Sharp eyes | `juggler` | GiJuggler |
| 乱成一锅粥 | 当数学家，一晚有至少 3 个能力出了异常 | 多次 |  | Total chaos | `mathematician` | GiAbacus |
| 失足 | 当杂技演员在夜里死了，你选的人那晚中毒或醉酒 | 多次 |  | Missed step | `acrobat` | GiTightrope |
| 花开不败 | 当罂粟种植者活到了最后 | 多次 |  | Everbloom | `poppyGrower` | GiPoppy |
| 外来者得胜 | 当外来者赢一局 | 多次 |  | Outsider victory | `outsiderWin` | GiGhost |
| 醉生梦死 | 当一次酒鬼 | 多次 |  | Bottoms up | `drunk` | GiBeerStein |
| 自封恶魔 | 当一次疯子 | 多次 |  | Self-made Demon | `lunatic` | GiDevilMask |
| 圣徒殉道 | 当圣徒被处决，善良因此输了 | 多次 | ★ | Saintly sacrifice | `saintMartyr` | GiSpikedHalo |
| 泥人一拳 | 当魔像，你提名的人当场死了 | 多次 |  | Golem smash | `golemPunch` | GiRockGolem |
| 见风使舵 | 当政客，变成邪恶，邪恶赢了 | 多次 |  | Weathervane | `politician` | GiWindsock |
| 背锅侠 | 当陌客被处决了 | 多次 |  | Fall guy | `recluse` | GiHoodedFigure |
| 祸从口出 | 当畸形秀演员，说漏了嘴，被说书人处决了 | 多次 |  | Loose lips | `mutant` | GiShouting |
| 随波逐流 | 当莽夫，游戏中途换了阵营 | 多次 |  | Go with the flow | `goon` | GiMagnet |
| 苦尽甘来 | 当落难少女，后来变成了镇民 | 多次 | ★ | Happy ending | `damsel` | GiClover |
| 飞来横祸 | 当修补匠，白天突然死了 | 多次 |  | Out of nowhere | `tinker` | GiGears |
| 傻人有傻福 | 当呆瓜死了，善良还是赢了 | 多次 |  | Fool's luck | `klutz` | GiBanana |
| 乾坤大挪移 | 当理发师死了，当晚有两个人换了角色 | 多次 |  | Grand shuffle | `barber` | GiRazor |
| 帽子戏法 | 当帽匠死了，当晚有人换了角色 | 多次 |  | Hats off | `hatter` | GiTopHat |
| 物以类聚 | 当食人魔，选了邪恶的朋友，邪恶赢了 | 多次 |  | Birds of a feather | `ogre` | GiOgre |
| 月下诅咒 | 当月之子死了，当晚带走了一名善良玩家 | 多次 |  | Moon curse | `moonchild` | GiMoon |
| 李代桃僵 | 当疯子被处决了 | 多次 |  | Stand-in | `lunaticExecuted` | GiCardJoker |
| 假情报 | 拿着 F4（只在首夜得到信息的镇民）的牌，其实是酒鬼 | 多次 |  | Fake news | `f4Drunk` | GiNewspaper |
| 忠心耿耿 | 当管家，一局里跟着主人投了至少 3 次票 | 多次 |  | Loyal servant | `butler` | GiBowTie |
| 情深不寿 | 当心上人死了，之后有人因你醉酒 | 多次 |  | Lovesick | `sweetheart` | GiBrokenHeart |
| 狂热信徒 | 当狂热者，一局里投了至少 10 次票 | 多次 |  | True believer | `zealot` | GiKneeling |
| 瘟疫蔓延 | 当瘟疫医生死了，说书人获得了爪牙能力 | 多次 |  | Contagion | `plagueDoctor` | GiPlagueDoctorProfile |
| 瞒天过海 | 当异端分子，骗过了邪恶，善良赢了 | 多次 |  | Fooled them all | `heretic` | GiBurningBook |
| 爪牙得胜 | 当爪牙赢一局 | 多次 |  | Minion victory | `minionWin` | GiPoisonBottle |
| 身不由己 | 当一次提线木偶 | 多次 |  | Pulled strings | `marionette` | GiPuppet |
| 接班人 | 开局是红唇女郎，后来变成了恶魔 | 多次 |  | Heir apparent | `scarletHeir` | GiLips |
| 大锅乱炖 | 当麻脸巫婆，一局里至少 3 次把人换成别的角色 | 多次 |  | Witches’ brew | `hagChef` | GiCauldron |
| 诅咒应验 | 当女巫，被你诅咒的人一提名就死了 | 多次 |  | Curse fulfilled | `witchCurse` | GiWitchFlight |
| 运筹帷幄 | 当主谋，恶魔被处决后邪恶还是赢了 | 多次 | ★ | Master plan | `mastermind` | GiChessKnight |
| 偷看魔典 | 当间谍或寡妇，看了魔典 | 多次 |  | Peeking | `grimoirePeek` | GiEvilBook |
| 白日行凶 | 当精神病患者，白天杀了一个人 | 多次 |  | Broad daylight | `psychopath` | GiDrippingKnife |
| 刀不出鞘 | 当精神病患者，活了至少 2 个白天，一刀没开 | 多次 | ★ | Sheathed | `psychoCalm` | GiScabbard |
| 舍身取义 | 当哥布林被处决，邪恶赢了 | 多次 | ★ | Taking the fall | `goblin` | GiGoblinHead |
| 独断专行 | 当维齐尔，票数没过半也强行处决了一个人 | 多次 |  | By decree | `vizier` | GiTurban |
| 一炸到底 | 当炸弹人被处决，最后只剩 3 人，邪恶赢了 | 多次 | ★ | Big bang | `boomdandy` | GiUnlitBomb |
| 开坛作法 | 当召唤师，有人变成了恶魔，邪恶赢了 | 多次 |  | The Ritual | `summoner` | GiPentagramRose |
| 以牙还牙 | 当教父，白天死了外来者，当晚你多杀了一个人 | 多次 |  | An eye for an eye | `godfather` | GiCigar |
| 精神控制 | 当洗脑师，被你洗脑的人没照做，被说书人处决了 | 多次 |  | Mind control | `cerenovus` | GiBrain |
| 巧舌如簧 | 当魔鬼代言人，有人上了处决台却没死 | 多次 |  | Silver tongue | `devilsAdvocate` | GiEvilFork |
| 蛊惑人心 | 当灵言师，有善良玩家变成了邪恶 | 多次 |  | Silver words | `mezepheles` | GiLoveMystery |
| 挑拨离间 | 当鹰身女妖，你选的人没照做，白天死了 | 多次 |  | Sowing discord | `harpy` | GiHarpy |
| 替罪羊 | 当爪牙被处决，邪恶最后还是赢了 | 多次 |  | Scapegoat | `scapegoat` | GiSacrificialDagger |
| 借刀杀人 | 当男爵，有外来者被处决了 | 多次 |  | Borrowed knife | `baron` | GiSwordman |
| 恐惧成真 | 当恐惧之灵，你选中的人被处决了 | 多次 | ★ | Worst fears | `fearmonger` | GiScreaming |
| 以假乱真 | 当镜像双子，善良的那个双子被处决了 | 多次 | ★ | Spitting image | `evilTwin` | GiGemini |
| 毒计 | 当投毒者，你下过毒的善良玩家被处决了 | 多次 |  | Poison plot | `poisoner` | GiChemicalDrop |
| 一击必杀 | 当刺客，一晚死了至少 2 个人 | 多次 |  | Clean kill | `assassin` | GiPlainDagger |
| 心想事成 | 当巫师许愿成功，邪恶赢了 | 多次 |  | Wish granted | `wizard` | GiMagicLamp |
| 琴声悠扬 | 当街头风琴手，一整局没让自己醉酒过 | 多次 |  | The music plays on | `organGrinder` | GiPianoKeys |
| 轮流带娃 | 小怪宝局里，所有邪恶玩家都照看过小怪宝，你是其中之一 | 多次 | ★ | Shared babysitting | `lilMonsta` | GiBabyBottle |
| 恶魔得胜 | 当恶魔赢一局 | 分级 1/4 |  | Demon victory | `demonWin` | GiHornedSkull |
| 恶魔领主 | 当恶魔赢 3 局 | 分级 2/4 |  | Demon lord |  | GiCrownedSkull |
| 魔王 | 当恶魔赢 5 局 | 分级 3/4 |  | Archfiend |  | GiImpLaugh |
| 万魔之主 | 当恶魔赢 10 局 | 分级 4/4 | ★ | Lord of all demons |  | GiBatwingEmblem |
| 天选之魔 | 连着两局拿到恶魔 | 多次 | ★ | Born Demon | `demonTwice` | GiDiceFire |
| 邪恶体质 | 连着 3 局都在邪恶阵营 | 多次 | ★ | Born evil | `evilRun` | GiBullHorns |
| 反被蛇咬 | 当恶魔被舞蛇人选中，换成了舞蛇人 | 多次 | ★ | Bitten back | `charmedAway` | GiSnakeBite |
| 被附身 | 开局是外来者，后来变成了恶魔（比如方古跳到你身上） | 多次 | ★ | Possessed | `possessed` | GiBrainTentacle |
| 深海巨兽 | 当利维坦撑到第 5 天，邪恶赢了 | 多次 |  | From the deep | `leviathan` | GiGiantSquid |
| 星火相传 | 当小恶魔在夜里死了，同一晚有爪牙变成了小恶魔 | 多次 | ★ | Passing the torch | `starPass` | GiStarSwirl |
| 移魂换体 | 当方古在夜里死了，同一晚有外来者变成了方古 | 多次 | ★ | Body snatcher | `fangJump` | GiBodySwapping |
| 颠倒是非 | 当涡流，因为白天没有人被处决，邪恶赢了 | 多次 | ★ | Upside down | `vortox` | GiVortex |
| 蓄力一击 | 当珀，一晚死了至少 3 个人 | 多次 |  | Charged up | `poBurst` | GiMuscleUp |
| 满城风雨 | 当暴乱，一天里死了至少 3 个人 | 多次 |  | Riot in the streets | `riot` | GiRiotShield |
| 吞吐自如 | 当沙巴洛斯，你吐出来的人复活了 | 多次 |  | Spit it out | `shabaloth` | GiSharpSmile |
| 三人同命 | 当哈迪寂亚，一晚死了 3 个人 | 多次 | ★ | Three fates | `hadikhia` | GiMoebiusTriangle |
| 亡者大军 | 当亡骨魔，夜里杀了一个爪牙 | 多次 |  | Army of the dead | `vigormortis` | GiRaiseZombie |
| 不死之身 | 当痢蛭，上了处决台却没死 | 多次 |  | Undying | `lleech` | GiLeechingWorm |
| 装死 | 当僵怖，上了处决台却没死 | 多次 |  | Playing dead | `zombuul` | GiShamblingZombie |
| 一语成谶 | 当牙噶巴卜，一晚死了至少 3 个人 | 多次 | ★ | Famous last words | `yaggababble` | GiTalk |
| 指名道姓 | 当奥赫，至少猜了两晚，每次都猜中在场的角色 | 多次 | ★ | Named and claimed | `ojo` | GiEyeball |
| 慢性毒药 | 当普卡，连着 3 晚都有人死 | 多次 |  | Slow poison | `pukka` | GiPoisonGas |
| 众志成城 | 当军团，有人票数过半，但投票的全是邪恶，当天没被处决 | 多次 | ★ | Strength in numbers | `legion` | GiSpartanHelmet |
| 毒邻 | 当诺-达鲺，被你毒到的邻座被处决了 | 多次 |  | Toxic neighbor | `noDashii` | GiCentipede |
| 弃车保帅 | 当堤丰之首，两边的爪牙都被处决了，邪恶还是赢了 | 多次 | ★ | Sacrifice the rooks | `lordOfTyphon` | GiChessKing |
| 过客 | 当一次旅行者 | 多次 |  | Passing through | `traveler` | GiBackpack |
| 枪下亡魂 | 当枪手，投票后杀了一个投票的人 | 多次 |  | Quick draw | `gunKill` | GiRevolver |
| 一日双斩 | 当屠夫，同一天处决了两个人 | 多次 | ★ | Double cut | `butcher` | GiMeatCleaver |
| 代人受过 | 当替罪羊（旅行者），没被提名却在白天被处决了 | 多次 |  | Taking the blame | `scapegoatTraveler` | GiGoat |
| 共赴黄泉 | 当交际花，和另一个人在同一晚死了 | 多次 |  | Together to the end | `harlot` | GiMartini |
| 清理门户 | 当黑帮，白天杀了邻座 | 多次 |  | Taking care of business | `gangster` | GiBrassKnuckles |
| 金口玉言 | 当法官，用能力改了一次处决的结果 | 多次 |  | Final ruling | `judge` | GiGavel |
| 亡灵审判 | 当巫毒师，全靠死人的票处决了一个人 | 多次 | ★ | Court of the dead | `voudon` | GiVoodooDoll |
| 逐客令 | 当旅行者被流放 | 多次 |  | Shown the door | `exiled` | GiExitDoor |
| 逗你玩 | 当怪咖被提名流放，当天却没死 | 多次 |  | Just kidding | `deviant` | GiClown |
| 化缘 | 当乞丐投了票 | 多次 |  | Alms | `beggar` | GiBowlOfRice |
| 恶作剧 | 当笑匠，有人在夜里换了角色 | 多次 |  | Prank | `cacklejack` | GiPartyHat |
| 唤醒亡魂 | 当集骨者，让一名死了的玩家重获能力 | 多次 |  | Raise the dead | `boneCollector` | GiSkeleton |
| 代天行罚 | 当主教，说书人提名的人被处决了 | 多次 |  | Divine judgment | `bishop` | GiHolySymbol |
| 釜底抽薪 | 当窃贼，一次提名因为你偷的票没过半 | 多次 |  | Stolen vote | `thief` | GiRobber |
| 一锤定音 | 当官员，靠你多给的票处决了一个人 | 多次 |  | Rubber stamp | `bureaucrat` | GiStamper |
| 双倍浓缩 | 当咖啡师，让一名玩家的能力生效两次 | 多次 |  | Double shot | `barista` | GiCoffeeBeans |

## 游戏中途换角色、换阵营

| 名字 | 怎么达成 | 类型 | 稀有 | 英文名 | id | 图标 |
| --- | --- | --- | --- | --- | --- | --- |
| 改头换面 | 游戏中途换了角色 | 多次 |  | New face | `reborn` | GiTransform |
| 三生三世 | 一局里至少换了两次角色 | 多次 | ★ | Many lives | `thrice` | GiCycle |
| 变幻莫测 | 一局里至少换了三次角色 | 多次 | ★ | Shapeshifter | `shapeshifter` | GiMirrorMirror |
| 黄袍加身 | 游戏中途变成了恶魔 | 多次 |  | Crowned | `crowned` | GiCrown |
| 后继有人 | 当恶魔时恶魔换成了别人，邪恶最后还是赢了 | 多次 | ★ | Succession | `heir` | GiFamilyTree |
| 弃暗投明 | 游戏中途变成了善良 | 多次 |  | Seeing the light | `redeemed` | GiSun |
| 误入歧途 | 游戏中途变成了邪恶 | 多次 |  | Gone astray | `fallen` | GiBatWing |
| 反戈一击 | 游戏中途换了阵营，还赢了 | 多次 |  | Turncoat | `turncoat` | GiSwitchWeapon |

## 表现

| 名字 | 怎么达成 | 类型 | 稀有 | 英文名 | id | 图标 |
| --- | --- | --- | --- | --- | --- | --- |
| 猎魔人 | 投票处决了恶魔 | 分级 1/4 |  | Demon hunter | `demonHunter` | GiBowArrow |
| 火眼金睛 | 投票处决恶魔 5 次 | 分级 2/4 |  | Eagle eye |  | GiAllSeeingEye |
| 降妖除魔 | 投票处决恶魔 10 次 | 分级 3/4 |  | Exorcist of the town |  | GiWingedSword |
| 屠魔英雄 | 投票处决恶魔 25 次 | 分级 4/4 | ★ | Demonslayer |  | GiHolyGrail |
| 大义灭亲 | 自己是邪恶，却投票处决了恶魔 | 多次 | ★ | Betrayal | `betrayal` | GiBackstab |
| 亡灵之票 | 死了以后用死人票投出了恶魔 | 多次 |  | Ghost vote | `ghostVote` | GiGhostAlly |
| 关键一票 | 你这一票刚好够处决 | 多次 |  | Deciding vote | `keyVote` | GiKey |
| 毒奶 | 一局里投了至少 5 次票，一次都没处决成 | 多次 |  | Jinx | `jinx` | GiMilkCarton |
| 死后复仇 | 死了以后用死人票，处决了以前提名过你的人 | 多次 | ★ | Revenge from the Grave | `deadRevenge` | GiDrippingBlade |
| 弹无虚发 | 一局里投了至少 3 次票，每一票都处决了人 | 多次 |  | Sharpshooter | `sharpshooter` | GiBullseye |
| 明察秋毫 | 你是善良，一局里投了至少 3 次票，投的全是邪恶 | 多次 |  | Clear-sighted | `evilOnlyVotes` | GiBinoculars |
| 自投罗网 | 投票处决了自己 | 多次 |  | Own goal | `selfVote` | GiWolfTrap |
| 引颈就戮 | 提名了自己，并被处决 | 多次 |  | Offered up | `selfSacrifice` | GiGuillotine |
| 一呼百应 | 你提名的人一共被处决了 10 次 | 一次 |  | Rallying cry | `nomExecuted` | GiPointing |
| 不鸣则已 | 整局只提名了一次，就处决了恶魔 | 多次 | ★ | One and done | `oneShot` | GiTargetArrows |
| 绝杀 | 只剩 4 人以内时，你提名的恶魔被处决了 | 多次 |  | Buzzer beater | `clutch` | GiAlarmClock |
| 一针见血 | 你提名的恶魔被处决了 | 多次 |  | Called it | `calledDemon` | GiSyringe |
| 慧眼识人 | 你是善良，一局里你提名的人有至少 2 个邪恶被处决 | 多次 | ★ | Good judge of character | `insight` | GiEyeTarget |
| 颠倒黑白 | 你是邪恶，一局里你提名的人有至少 2 个善良被处决 | 多次 | ★ | Black is white | `framer` | GiDualityMask |
| 孤掌难鸣 | 你提名了人，结果只有你自己投了票 | 多次 |  | One hand clapping | `soloNom` | GiOpenPalm |
| 针锋相对 | 同一天里你提名了他，他也提名了你 | 多次 |  | Tit for tat | `faceOff` | GiCrossedPistols |
| 首日斩首 | 你在善良阵营，第一天就处决了恶魔 | 多次 | ★ | Day one takedown | `swiftJustice` | GiExecutionerHood |
| 误伤友军 | 自己是善良，投票处决了善良的人 | 多次 |  | Friendly fire | `friendlyFire` | GiUnfriendlyFire |
| 积极分子 | 一共发起 30 次提名 | 一次 |  | Outspoken | `nominator` | GiMegaphone |
| 急先锋 | 一局里每天第一个提名的都是你（至少 3 天） | 多次 |  | First to the block | `vanguard` | GiFlyingFlag |
| 提名狂魔 | 一局里提名至少 4 次 | 多次 |  | Gavel happy | `nomSpree` | GiHammerDrop |
| 举手狂人 | 一局里投了至少 8 次票 | 多次 |  | Hands up | `handRaiser` | GiHand |
| 墙头草 | 一局里每次提名你都举了手（至少 5 次） | 多次 |  | Fence sitter | `fence` | GiWoodenFence |
| 冷眼旁观 | 一整局一票都没投 | 多次 |  | Abstainer | `abstainer` | GiCancel |
| 众矢之的 | 一局里被提名至少 3 次 | 多次 |  | Prime suspect | `target` | GiHumanTarget |
| 死里逃生 | 一局里被提名过，还活到了最后 | 多次 |  | Close call | `dodge` | GiLifeBuoy |
| 铜墙铁壁 | 一局里被提名至少 3 次，还活到了最后 | 多次 | ★ | Iron wall | `ironWall` | GiStoneWall |
| 九死一生 | 一局里上了两次处决台，都没死 | 多次 | ★ | Narrow escape | `closeCall` | GiCrackedShield |
| 刀下留人 | 上了处决台，却没被处决 | 多次 |  | Stay of execution | `blockSaved` | GiHealingShield |
| 一票之差 | 差一票就够处决你，你没被处决 | 多次 |  | One vote short | `oneShort` | GiRazorBlade |
| 人畜无害 | 被人提名，结果一票都没有 | 多次 |  | Harmless | `zeroNom` | GiSheep |
| 万众瞩目 | 同一晚被至少 3 个人选中 | 多次 | ★ | Centre of attention | `spotlight` | GiSurroundedEye |
| 心有灵犀 | 夜里你选了一个人，同一晚他也选了你 | 多次 |  | Telepathy | `mutualPick` | GiTelepathy |
| 带进棺材 | 死后又有至少 3 次提名，你的死人票却一直没用 | 多次 |  | Took it to the grave | `ticketKept` | GiHastyGrave |
| 吃瓜群众 | 一整局没提名、没被提名，活到了最后 | 多次 |  | Popcorn eater | `bystander` | GiPopcorn |
| 被队友卖了 | 你是邪恶，投票处决你的人里有至少 2 个邪恶队友 | 多次 |  | Thrown Under the Bus | `soldOut` | GiPayMoney |
| 挥泪斩马谡 | 你是邪恶，投票处决了自己的队友，邪恶最后赢了 | 多次 |  | Tearful Sacrifice | `tearfulCut` | GiSwordBreak |
| 队友祭天 | 你是善良，被处决时投你的大多是善良的人 | 多次 |  | Thrown under the bus | `teamSacrifice` | GiCampfire |
| 全票打飞 | 被全票处决，连你自己和有死人票的人都投了 | 多次 | ★ | Landslide | `unanimousOut` | GiBootKick |
| 第一刀 | 第一天就被处决 | 多次 |  | First blood | `firstBlood` | GiBattleAxe |
| 出师未捷 | 当恶魔第一天就被处决 | 多次 | ★ | Early exit | `demonDown1` | GiBrokenSkull |
| 金蝉脱壳 | 当恶魔被处决了，邪恶还是赢了 | 多次 | ★ | Shed skin | `goldenCicada` | GiCloak |
| 隐身大师 | 当恶魔赢，整局没被提名过 | 多次 |  | Invisible | `invisible` | GiInvisible |
| 完美伪装 | 当爪牙赢，整局没被提名过 | 多次 |  | Perfect disguise | `disguise` | GiDominoMask |
| 命不该绝 | 夜里被恶魔选中，却活过了这一晚 | 多次 | ★ | Not My Time | `dodgedDemon` | GiDodging |
| 九命猫 | 一局里被恶魔选中两次，两次都活了下来 | 多次 | ★ | Nine Lives | `nineLives` | GiCat |
| 起死回生 | 死了又被救活 | 多次 | ★ | Back from the dead | `revive` | GiSprout |
| 虽死犹荣 | 自己死了，但阵营赢了，一共 5 次 | 一次 |  | Died for the cause | `martyr` | GiAngelWings |
| 幸存者 | 活到最后 10 次 | 一次 |  | Survivor | `survivor` | GiHeartBeats |
| 孤胆英雄 | 游戏结束时善良阵营只剩你还活着，并且赢了 | 多次 |  | Lone hero | `loneHero` | GiKnightBanner |
| 最后三人 | 活到只剩 3 人的决战，并且赢了 | 多次 |  | Final three | `finalThree` | GiDiceSixFacesThree |

## 一局的长短、一天玩几局

| 名字 | 怎么达成 | 类型 | 稀有 | 英文名 | id | 图标 |
| --- | --- | --- | --- | --- | --- | --- |
| 速战速决 | 只打了两天就赢了一局 | 多次 |  | Swift victory | `quickWin` | GiStopwatch |
| 持久战 | 有一局打到了第 6 天 | 多次 |  | Long haul | `longGame` | GiHourglass |
| 闪电战 | 一局 30 分钟内打完 | 多次 |  | Blitz | `blitz` | GiFastArrow |
| 史诗之战 | 一局打了至少 3 小时 | 多次 |  | Epic | `epic` | GiMountains |
| 座无虚席 | 玩一局 15 人以上的大局 | 多次 |  | Full house | `bigTable` | GiRoundTable |
| 挑灯夜战 | 累计玩满 10 小时 | 分级 1/4 |  | Midnight oil | `hours` | GiCandleLight |
| 通宵达旦 | 累计玩满 24 小时 | 分级 2/4 |  | All-nighter |  | GiCoffeeCup |
| 钟楼常驻 | 累计玩满 50 小时 | 分级 3/4 |  | Clocktower resident |  | GiRingingBell |
| 钟楼之魂 | 累计玩满 100 小时 | 分级 4/4 | ★ | Soul of the clocktower |  | GiSandsOfTime |
| 连轴转 | 一天里玩 5 局 | 一次 |  | Back to back | `marathonDay` | GiClockwork |
| 钟楼打卡 | 连续 7 天每天都玩了 | 一次 |  | Daily regular | `dayStreak` | GiCalendar |
| 早鸟 | 一局在上午 6 点到 12 点之间结束 | 多次 |  | Early bird | `earlyBird` | GiRooster |
| 夜猫子 | 一局在凌晨 0 点到 5 点之间结束 | 多次 |  | Night owl | `nightOwl` | GiBat |

## MVP

| 名字 | 怎么达成 | 类型 | 稀有 | 英文名 | id | 图标 |
| --- | --- | --- | --- | --- | --- | --- |
| 脱颖而出 | 被同桌玩家投票评为本局 MVP | 分级 1/4 |  | Standout | `peerMvp` | GiThumbUp |
| 人气之星 | 被同桌玩家评为 MVP 3 次 | 分级 2/4 |  | Crowd favorite |  | GiPartyPopper |
| 众望所归 | 被同桌玩家评为 MVP 5 次 | 分级 3/4 |  | People's choice |  | GiStarStruck |
| 名人堂 | 被同桌玩家评为 MVP 10 次 | 分级 4/4 | ★ | Hall of Fame |  | GiAncientColumns |
| 小有名气 | 累计得到 10 张 MVP 票 | 分级 1/4 |  | Getting Noticed | `peerVotes` | GiVote |
| 人见人爱 | 累计得到 25 张 MVP 票 | 分级 2/4 |  | Everyone's Darling |  | GiLoveLetter |
| 人气爆棚 | 累计得到 50 张 MVP 票 | 分级 3/4 |  | Crowd favourite |  | GiStarsStack |
| 万人迷 | 累计得到 100 张 MVP 票 | 分级 4/4 | ★ | Heartthrob |  | GiCrownedHeart |
| 中流砥柱 | 在善良阵营被同桌玩家评为 MVP | 多次 |  | Pillar of the Town | `peerGoodMvp` | GiGuardedTower |
| 八面玲珑 | 在善良、邪恶阵营都被同桌玩家评为过 MVP | 一次 |  | Both Sides Shine | `peerBothSides` | GiYinYang |
| 一致好评 | 投 MVP 的人全都投了你（至少 5 票） | 多次 | ★ | Unanimous | `unanimous` | GiLaurelCrown |
| 虽败犹荣 | 输了，但被同桌玩家评为 MVP | 多次 |  | Gracious loser | `peerLoseMvp` | GiBrokenRibbon |
| 影帝 | 在邪恶阵营被同桌玩家评为 MVP | 多次 |  | Best Actor | `peerEvilMvp` | GiClapperboard |
| 英魂不散 | 中途死了，还是被同桌玩家评为 MVP | 多次 |  | Spirit Lives On | `peerDeadMvp` | GiSparkSpirit |
| 蝉联 | 连着两局被同桌玩家评为 MVP | 多次 |  | Back to Back | `peerRepeat` | GiLaurels |
| 三连冠 | 连着三局被同桌玩家评为 MVP | 多次 | ★ | Three-peat | `peerThree` | GiPodiumWinner |
| AI 点赞 | 被 AI 复盘评为 MVP | 分级 1/4 |  | AI Thumbs Up | `mvp` | GiRobotAntennas |
| AI 偏爱 | 被 AI 复盘评为 MVP 3 次 | 分级 2/4 |  | AI's Favorite |  | GiMicrochip |
| AI 钦点 | 被 AI 复盘评为 MVP 5 次 | 分级 3/4 |  | AI's Pick |  | GiCircuitry |
| AI 封神 | 被 AI 复盘评为 MVP 10 次 | 分级 4/4 | ★ | AI Legend |  | GiArtificialIntelligence |
| 双料 MVP | 同一局里 AI 复盘和同桌玩家都评你为 MVP | 多次 |  | Double MVP | `doubleMvp` | GiGems |

## 一起玩的人

| 名字 | 怎么达成 | 类型 | 稀有 | 英文名 | id | 图标 |
| --- | --- | --- | --- | --- | --- | --- |
| 广交朋友 | 和 10 个不同的人一起玩过（要对方也登录） | 一次 |  | Social butterfly | `mates10` | GiThreeFriends |
| 老搭档 | 和同一个人一起玩 10 局 | 一次 |  | Old friends | `partner` | GiShakingHands |
| 宿敌 | 和同一个人对立 10 局 | 一次 | ★ | Nemesis | `nemesis` | GiCrossedSwords |
| 相爱相杀 | 和同一个人连着 3 局在对立阵营（要对方也登录） | 一次 |  | Frenemies | `rivals` | GiAngryEyes |
| 生死之交 | 和同一个人连着 3 局同阵营，都赢了（要对方也登录） | 一次 |  | Ride or die | `allies` | GiChainedHeart |
| 同舟共济 | 和另一个人坐同一个座位，赢了一局 | 多次 |  | Same Boat | `sharedWin` | GiCanoe |
| 黑暗同盟 | 和同一个人一起当邪恶赢 3 局 | 一次 | ★ | Dark alliance | `evilPact` | GiLinkedRings |

## 说书人

| 名字 | 怎么达成 | 类型 | 稀有 | 英文名 | id | 图标 |
| --- | --- | --- | --- | --- | --- | --- |
| 说书人 | 带完一局 | 分级 1/4 |  | Storyteller | `host` | GiQuill |
| 资深说书人 | 带完 10 局 | 分级 2/4 |  | Seasoned Storyteller |  | GiCrystalWand |
| 说书宗师 | 带完 50 局 | 分级 3/4 |  | Grandmaster Storyteller |  | GiWizardStaff |
| 传奇说书人 | 带完 100 局 | 分级 4/4 | ★ | Legendary Storyteller |  | GiCastle |
| 大场面 | 带一局 15 人以上的大局 | 多次 |  | Big stage | `hostBig` | GiTheater |
| 漫漫长夜 | 带的一局打到了第 6 天 | 多次 |  | Long night | `hostLong` | GiNightSleep |
| 势均力敌 | 带的一局打到只剩 3 人才分胜负 | 多次 |  | Down to the wire | `hostClose` | GiScales |
| 平衡大师 | 带的局里善良、邪恶各赢 5 局 | 一次 |  | Balanced | `hostBalance` | GiLifeInTheBalance |
| 熬鹰 | 带的一局打了至少 3 小时 | 多次 |  | Marathon session | `hostEpic` | GiEagleHead |
| 血流成河 | 带的一局有一晚死了至少 4 个人 | 多次 |  | Bloodbath | `hostBlood` | GiBlood |
| 平安无事 | 带的一局有至少两个平安夜 | 多次 |  | All is well | `hostCalm` | GiDove |
| 百变魔典 | 带的一局至少有 5 个人中途换了角色 | 多次 |  | Ever-changing Grimoire | `hostSwaps` | GiChameleonGlyph |
| 本命剧本 | 同一个剧本带 20 次 | 一次 |  | Signature script | `hostMainScript` | GiBlackBook |
| 百宝箱 | 带完 5 个不同的剧本 | 一次 |  | Treasure chest | `hostScripts` | GiOpenTreasureChest |
| 小有口碑 | 带的局一共收到玩家 10 个赞 | 分级 1/4 |  | Well liked | `hostLikes` | GiCheerful |
| 有口皆碑 | 带的局一共收到玩家 25 个赞 | 分级 2/4 |  | Universally praised |  | GiStarMedal |
| 金牌说书人 | 带的局一共收到玩家 50 个赞 | 分级 3/4 |  | Gold Storyteller |  | GiDiamondTrophy |
| 金字招牌 | 带的局一共收到玩家 100 个赞 | 分级 4/4 | ★ | Household name |  | GiFireworkRocket |
| 好评如潮 | 带的一局收到至少 5 个赞，一个踩都没有 | 多次 | ★ | Rave reviews | `hostPraised` | GiWaves |
| 众星捧月 | 带的一局全桌都点了赞（至少 5 人） | 多次 | ★ | Standing ovation | `hostAllLikes` | GiStarFormation |
| 众口难调 | 带的一局赞和踩都至少有 2 个 | 多次 |  | Can’t please everyone | `hostMixed` | GiConversation |
| 无辜的上帝 | 带的一局没有无神论者，你被处决了，邪恶赢了 | 多次 | ★ | Innocent God | `innocentGod` | GiAngelOutfit |
| 失败的上帝 | 带的一局挂上了传奇角色“失败的上帝” | 多次 | ★ | Deus ex Fiasco | `hostFiasco` | GiThunderStruck |
