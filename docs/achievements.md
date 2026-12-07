# 成就一览

这个文件是自动生成的，不要手改。成就都写在 `web/src/account/achievements.ts`，改完在 `web` 目录跑 `npx vitest run -u` 更新这个文件，不更新的话测试（CI）会报错。

一共 181 个成就（分级的算一个），手挑的稀有成就 65 个。

- 一次：达成一次就算，进度写在成就上。
- 多次：能多次达成，徽章上写次数。
- 分级：同一个数到了更高的一级就升级换名字，到了最高一级（两级以上的）也算稀有。
- 稀有：说书人结算页的“成就统计”里标出来、排在前面。按经验挑的，一个人碰巧才做得到的才算，一桌人一起达成的不算。

## 局数和输赢

| 名字 | 怎么达成 | 类型 | 稀有 | 英文名 | id | 图标 |
| --- | --- | --- | --- | --- | --- | --- |
| 初次登场 | 玩完第一局 | 分级 1/4 |  | Debut | `games` | Footprints |
| 常客 | 玩满 10 局 | 分级 2/4 |  | Regular |  | CalendarDays |
| 老玩家 | 玩满 50 局 | 分级 3/4 |  | Veteran |  | Medal |
| 老戏骨 | 玩满 100 局 | 分级 4/4 | ★ | Old hand |  | Gem |
| 首胜 | 赢下第一局 | 分级 1/2 |  | First win | `wins` | Trophy |
| 常胜将军 | 赢满 25 局 | 分级 2/2 | ★ | Champion |  | Award |
| 三连胜 | 连赢 3 局 | 分级 1/3 |  | Hat trick | `streak` | Flame |
| 五连胜 | 连赢 5 局 | 分级 2/3 |  | On fire |  | Zap |
| 十连胜 | 连赢 10 局 | 分级 3/3 | ★ | Ten straight |  | Rocket |
| 正义之师 | 在善良阵营赢 10 局 | 一次 |  | Force for good | `goodWin10` | Shield |
| 黑暗势力 | 在邪恶阵营赢 10 局 | 一次 |  | Dark forces | `evilWin10` | Moon |
| 屡败屡战 | 连输 5 局还在玩 | 一次 |  | Never give up | `loseStreak` | CloudRain |
| 东山再起 | 连输至少 3 局之后赢了一局 | 多次 |  | Comeback | `comeback` | Sunset |
| 两面派 | 同一天里在善良、邪恶阵营都赢过 | 多次 |  | Two-faced | `twoFaced` | Contrast |

## 阵营和角色

| 名字 | 怎么达成 | 类型 | 稀有 | 英文名 | id | 图标 |
| --- | --- | --- | --- | --- | --- | --- |
| 恶魔得胜 | 当恶魔赢一局 | 分级 1/2 |  | Demon victory | `demonWin` | Skull |
| 恶魔领主 | 当恶魔赢 5 局 | 分级 2/2 | ★ | Demon lord |  | Swords |
| 爪牙得胜 | 当爪牙赢一局 | 多次 |  | Minion victory | `minionWin` | FlaskConical |
| 外来者得胜 | 当外来者赢一局 | 多次 |  | Outsider victory | `outsiderWin` | Ghost |
| 过客 | 当一次旅行者 | 多次 |  | Passing through | `traveler` | Backpack |
| 醉生梦死 | 当一次酒鬼 | 多次 |  | Bottoms up | `drunk` | Wine |
| 自封恶魔 | 当一次疯子 | 多次 |  | Self-made Demon | `lunatic` | Brain |
| 身不由己 | 当一次提线木偶 | 多次 |  | Pulled strings | `marionette` | Hand |
| 天选之魔 | 连着两局拿到恶魔 | 多次 | ★ | Born Demon | `demonTwice` | Repeat |
| 一枪毙命 | 当猎手，恶魔白天死了，而且不是被处决的 | 多次 | ★ | One shot, one kill | `slayerShot` | LocateFixed |
| 贞洁之剑 | 当贞洁者被提名，提名你的人当场死了 | 多次 | ★ | Pure of heart | `virginSword` | Flower |
| 引蛇出洞 | 当舞蛇人选中了恶魔，和他换了角色 | 多次 | ★ | Out of the Basket | `snakeCharmer` | Snail |
| 圣徒殉道 | 当圣徒被处决，善良因此输了 | 多次 | ★ | Saintly sacrifice | `saintMartyr` | Church |
| 不战而胜 | 当镇长，只剩 3 人那天没人被处决，善良赢了 | 多次 | ★ | Standoff | `mayorStandoff` | Building |
| 接班人 | 开局是红唇女郎，后来变成了恶魔 | 多次 | ★ | Heir apparent | `scarletHeir` | Gift |
| 反被蛇咬 | 当恶魔被舞蛇人选中，换成了舞蛇人 | 多次 | ★ | Bitten back | `charmedAway` | Repeat2 |
| 被附身 | 开局是外来者，后来变成了恶魔（比如方古跳到你身上） | 多次 | ★ | Possessed | `possessed` | Bug |
| 大锅乱炖 | 当麻脸巫婆，一局里别人夜里换了至少 3 次角色 | 多次 |  | Witches’ brew | `hagChef` | CookingPot |
| 诅咒应验 | 当女巫，有人发起提名后当场死了 | 多次 |  | Curse fulfilled | `witchCurse` | WandSparkles |
| 泥人一拳 | 当魔像，你提名的人当场死了 | 多次 | ★ | Golem smash | `golemPunch` | HandFist |
| 妙手回春 | 当教授，有人被救活了 | 多次 |  | Miracle cure | `professorRevive` | Stethoscope |
| 运筹帷幄 | 当主谋，恶魔被处决后邪恶还是赢了 | 多次 | ★ | Master plan | `mastermind` | Puzzle |
| 深海巨兽 | 当利维坦撑到第 5 天，邪恶赢了 | 多次 |  | From the deep | `leviathan` | Anchor |
| 枪下亡魂 | 当枪手，投完票后有投票的人当场死了 | 多次 |  | Quick draw | `gunKill` | Siren |
| 顿悟 | 开局是哲学家，后来获得了别的角色 | 多次 |  | Enlightened | `philosopher` | Lightbulb |
| 偷看魔典 | 当间谍或寡妇，在手机上看了说书人发的魔典 | 多次 |  | Peeking | `grimoirePeek` | ScanEye |
| 星火相传 | 当小恶魔在夜里死了，同一晚有爪牙变成了小恶魔 | 多次 | ★ | Passing the torch | `starPass` | Flashlight |
| 移魂换体 | 当方古在夜里死了，同一晚有外来者变成了方古 | 多次 | ★ | Body snatcher | `fangJump` | Replace |
| 见风使舵 | 当政客，结算时身上有邪恶标记，邪恶赢了 | 多次 | ★ | Weathervane | `politician` | Wind |
| 颠倒是非 | 当涡流，因为白天没有人被处决，邪恶赢了 | 多次 | ★ | Upside down | `vortox` | Tornado |
| 薪火相传 | 当农夫在夜里死了，同一晚有善良玩家变成了农夫 | 多次 |  | Sowing seeds | `farmerPass` | Wheat |
| 死不瞑目 | 当守鸦人在夜里死了 | 多次 |  | Eyes wide open | `ravenkeeper` | EyeClosed |
| 临终遗言 | 当贤者在夜里死了 | 多次 |  | Last words | `sage` | ScrollText |
| 白日行凶 | 当精神病患者，白天有人死了，不是被处决的 | 多次 |  | Broad daylight | `psychopath` | Slice |
| 背锅侠 | 当隐士被处决了 | 多次 |  | Fall guy | `recluse` | Tent |
| 祸从口出 | 当畸形秀演员，没被投票送上处决台，却在白天被处决了 | 多次 |  | Loose lips | `mutant` | Speech |
| 随波逐流 | 当莽夫，游戏中途换了阵营 | 多次 |  | Go with the flow | `goon` | Magnet |
| 茶香四溢 | 当茶艺师，你和两边邻座都活到了最后，善良赢了 | 多次 |  | Tea time | `teaLady` | Leaf |
| 偷师学艺 | 当一次炼金术师 | 多次 |  | Borrowed powers | `alchemist` | TestTube |
| 蓄力一击 | 当珀，一晚死了至少 3 个人 | 多次 | ★ | Charged up | `poBurst` | BicepsFlexed |
| 一日双斩 | 当屠夫，同一天处决了两个人 | 多次 | ★ | Double cut | `butcher` | Beef |
| 阴魂不散 | 当报丧女妖在夜里死了，之后同一天里提名了两次 | 多次 | ★ | Restless spirit | `banshee` | Volume2 |
| 金枝玉叶 | 当公主，第一天你提名的人被处决了，当晚没人死 | 多次 | ★ | Royal favor | `princess` | Flower2 |
| 舍身取义 | 当哥布林被处决，邪恶赢了 | 多次 | ★ | Taking the fall | `goblin` | Bone |
| 独断专行 | 当维齐尔，有人票数没过半就被处决了 | 多次 | ★ | By decree | `vizier` | Scroll |
| 一炸到底 | 当炸弹人被处决，最后只剩 3 人，邪恶赢了 | 多次 | ★ | Big bang | `boomdandy` | Radiation |
| 英雄救美 | 当巡山人，落难少女变成了别的镇民 | 多次 | ★ | To the rescue | `huntsman` | TreePine |
| 苦尽甘来 | 当落难少女，后来变成了镇民 | 多次 | ★ | Happy ending | `damsel` | Clover |
| 满城风雨 | 当暴乱，一天里死了至少 3 个人 | 多次 | ★ | Riot in the streets | `riot` | TrafficCone |
| 圣歌送别 | 当唱诗男孩，国王在夜里死了 | 多次 | ★ | Requiem | `choirboy` | Mic |
| 吞吐自如 | 当沙巴洛斯，有人被救活了 | 多次 |  | Spit it out | `shabaloth` | Utensils |
| 一曲醉人 | 当吟游诗人，有爪牙被处决了 | 多次 |  | Drinking song | `minstrel` | Guitar |
| 飞来横祸 | 当修补匠，白天死了，没人提名你，也不是被处决的 | 多次 |  | Out of nowhere | `tinker` | Cog |
| 傻人有傻福 | 当呆瓜死了，善良还是赢了 | 多次 |  | Fool's luck | `klutz` | Banana |
| 乾坤大挪移 | 当理发师死了，当晚有两个人换了角色 | 多次 |  | Grand shuffle | `barber` | Scissors |
| 开坛作法 | 当召唤师，有人变成了恶魔，邪恶赢了 | 多次 |  | The Ritual | `summoner` | Hexagon |
| 以牙还牙 | 当教父，白天有外来者死了，当晚死了至少两个人 | 多次 |  | An eye for an eye | `godfather` | Cigarette |
| 精神控制 | 当洗脑师，有人没被投票送上处决台，却在白天被处决了 | 多次 |  | Mind control | `cerenovus` | BrainCircuit |
| 祖孙情深 | 当祖母，和另一个人在同一晚死了 | 多次 |  | Family ties | `grandmother` | Glasses |
| 帽子戏法 | 当帽匠死了，当晚有人换了角色 | 多次 |  | Hats off | `hatter` | GraduationCap |
| 物以类聚 | 当半兽人，结算时身上有邪恶标记，邪恶赢了 | 多次 |  | Birds of a feather | `ogre` | Drumstick |
| 代人受过 | 当替罪羊（旅行者），没被提名却在白天被处决了 | 多次 |  | Taking the blame | `scapegoatTraveler` | HandHelping |
| 三人同命 | 当哈迪寂亚，一晚死了 3 个人 | 多次 | ★ | Three fates | `hadikhia` | Triangle |
| 偷梁换柱 | 当工程师，恶魔换成了别的恶魔角色 | 多次 | ★ | Switcheroo | `engineer` | Drill |
| 亡者大军 | 当亡骨魔，夜里死了一个爪牙 | 多次 |  | Army of the dead | `vigormortis` | Biohazard |
| 月下诅咒 | 当月之子死了，接下来那一晚有善良玩家死了 | 多次 |  | Moon curse | `moonchild` | Telescope |
| 改换门庭 | 当异教领袖，游戏中途换了阵营 | 多次 |  | New congregation | `cultLeader` | Orbit |
| 共赴黄泉 | 当交际花，和另一个人在同一晚死了 | 多次 |  | Together to the end | `harlot` | Martini |
| 清理门户 | 当黑帮，邻座在白天死了，不是被处决的 | 多次 |  | Taking care of business | `gangster` | Briefcase |
| 李代桃僵 | 当疯子被处决了 | 多次 |  | Stand-in | `lunaticExecuted` | UserRoundX |
| 以和为贵 | 当和平主义者，善良玩家票数过半上了处决台，当天却没死 | 多次 | ★ | Peacekeeper | `pacifist` | Rainbow |
| 不死之身 | 当痢蛭，票数过半上了处决台却没死 | 多次 | ★ | Undying | `lleech` | Worm |
| 巧舌如簧 | 当魔鬼代言人，有人票数过半上了处决台，当天却没死 | 多次 |  | Silver tongue | `devilsAdvocate` | MessageSquareQuote |
| 福大命大 | 当弄臣，票数过半上了处决台却没死 | 多次 |  | Lucky fool | `fool` | Dice5 |
| 装死 | 当僵怖，票数过半上了处决台却没死 | 多次 |  | Playing dead | `zombuul` | BedSingle |
| 金口玉言 | 当法官，有人票数没过半就被处决了，或者过半了却没被处决 | 多次 |  | Final ruling | `judge` | Landmark |
| 蛊惑人心 | 当灵言师，有善良玩家变成了邪恶 | 多次 |  | Silver words | `mezepheles` | MessageCircleHeart |
| 推翻神权 | 当无神论者，说书人票数过半被处决，善良赢了 | 多次 | ★ | No gods | `atheist` | CircleSlash |
| 亡灵审判 | 当巫毒师，有人被只有死人（和你）投的票处决了 | 多次 | ★ | Court of the dead | `voudon` | Cross |
| 挑拨离间 | 当鹰身女妖，有人没被投票送上处决台，却在白天被处决了 | 多次 |  | Sowing discord | `harpy` | Ear |
| 一语成谶 | 当牙噶巴卜，一晚死了至少 3 个人 | 多次 |  | Famous last words | `yaggababble` | MessageCircleMore |
| 护友心切 | 当侏儒，有人发起提名后，投票前当场死了 | 多次 |  | Protective friend | `gnome` | Shovel |
| 替罪羊 | 当爪牙被处决，邪恶最后还是赢了 | 多次 |  | Scapegoat | `scapegoat` | PawPrint |
| 逐客令 | 当旅行者被流放 | 多次 |  | Shown the door | `exiled` | DoorOpen |
| 百变 | 镇民、外来者、爪牙、恶魔都当过 | 一次 | ★ | Chameleon | `allTeams` | Shapes |
| 千面人 | 当过 20 个不同的角色 | 一次 | ★ | Many faces | `roles20` | Drama |
| 本命角色 | 同一个角色玩 10 次 | 一次 | ★ | Signature role | `mainRole` | Heart |
| 剧本通 | 玩过 3 个剧本 | 分级 1/2 |  | Well read | `scripts` | BookOpen |
| 剧本收藏家 | 玩过 10 个剧本 | 分级 2/2 | ★ | Collector |  | Library |
| 情有独钟 | 同一个剧本玩 20 局 | 一次 |  | Devoted | `oneScript` | Bookmark |

## 游戏中途换角色、换阵营

| 名字 | 怎么达成 | 类型 | 稀有 | 英文名 | id | 图标 |
| --- | --- | --- | --- | --- | --- | --- |
| 改头换面 | 游戏中途换了角色 | 多次 |  | New face | `reborn` | RefreshCw |
| 三生三世 | 一局里至少换了两次角色 | 多次 | ★ | Many lives | `thrice` | Layers |
| 变幻莫测 | 一局里至少换了三次角色 | 多次 | ★ | Shapeshifter | `shapeshifter` | Shuffle |
| 黄袍加身 | 游戏中途变成了恶魔 | 多次 |  | Crowned | `crowned` | Axe |
| 后继有人 | 当恶魔时恶魔换成了别人，邪恶最后还是赢了 | 多次 | ★ | Succession | `heir` | Baby |
| 弃暗投明 | 游戏中途变成了善良 | 多次 |  | Seeing the light | `redeemed` | Sun |
| 误入歧途 | 游戏中途变成了邪恶 | 多次 |  | Gone astray | `fallen` | CloudLightning |
| 反戈一击 | 游戏中途换了阵营，还赢了 | 多次 | ★ | Turncoat | `turncoat` | ArrowLeftRight |

## 表现

| 名字 | 怎么达成 | 类型 | 稀有 | 英文名 | id | 图标 |
| --- | --- | --- | --- | --- | --- | --- |
| 猎魔人 | 投票处决了恶魔 | 分级 1/2 |  | Demon hunter | `demonHunter` | Eye |
| 火眼金睛 | 投票处决恶魔 5 次 | 分级 2/2 | ★ | Eagle eye |  | Crosshair |
| 大义灭亲 | 自己是邪恶，却投票处决了恶魔 | 多次 | ★ | Betrayal | `betrayal` | HeartCrack |
| 亡灵之票 | 死了以后用死人票投出了恶魔 | 多次 | ★ | Ghost vote | `ghostVote` | Vote |
| 关键一票 | 你这一票刚好够处决 | 多次 |  | Deciding vote | `keyVote` | Key |
| 弹无虚发 | 一局里投了至少 3 次票，每一票都处决了人 | 多次 | ★ | Sharpshooter | `sharpshooter` | Focus |
| 自投罗网 | 投票处决了自己 | 多次 | ★ | Own goal | `selfVote` | UserX |
| 引颈就戮 | 提名了自己，并被处决 | 多次 | ★ | Offered up | `selfSacrifice` | PersonStanding |
| 一呼百应 | 你提名的人一共被处决了 10 次 | 一次 |  | Rallying cry | `nomExecuted` | Pointer |
| 不鸣则已 | 整局只提名了一次，就处决了恶魔 | 多次 | ★ | One and done | `oneShot` | Goal |
| 绝杀 | 只剩 4 人以内时，你提名的恶魔被处决了 | 多次 | ★ | Buzzer beater | `clutch` | AlarmClock |
| 一针见血 | 你提名的恶魔被处决了 | 多次 |  | Called it | `calledDemon` | Syringe |
| 首日斩首 | 你在善良阵营，第一天就处决了恶魔 | 多次 | ★ | Day one takedown | `swiftJustice` | CalendarCheck |
| 误伤友军 | 自己是善良，投票处决了善良的人 | 多次 |  | Friendly fire | `friendlyFire` | Bomb |
| 积极分子 | 一共发起 30 次提名 | 一次 |  | Outspoken | `nominator` | Megaphone |
| 急先锋 | 一局里每天第一个提名的都是你（至少 3 天） | 多次 |  | First to the block | `vanguard` | FlagTriangleRight |
| 提名狂魔 | 一局里发起至少 4 次提名 | 多次 |  | Gavel happy | `nomSpree` | Hammer |
| 举手狂人 | 一局里投了至少 8 次票 | 多次 |  | Hands up | `handRaiser` | HandMetal |
| 墙头草 | 一局里每次提名你都举了手（至少 5 次） | 多次 |  | Fence sitter | `fence` | Fence |
| 冷眼旁观 | 一整局一票都没投 | 多次 |  | Abstainer | `abstainer` | Ban |
| 众矢之的 | 一局里被提名至少 3 次 | 多次 |  | Prime suspect | `target` | Target |
| 死里逃生 | 一局里被提名过，还活到了最后 | 多次 |  | Close call | `dodge` | LifeBuoy |
| 铜墙铁壁 | 一局里被提名至少 3 次，还活到了最后 | 多次 | ★ | Iron wall | `ironWall` | BrickWall |
| 九死一生 | 一局里两次上了处决台都没死 | 多次 | ★ | Narrow escape | `closeCall` | ShieldExclamationPoint |
| 刀下留人 | 票数过半上了处决台，当天却没被处决 | 多次 |  | Stay of execution | `blockSaved` | ShieldCheck |
| 吃瓜群众 | 一整局没提名、没被提名，活到了最后 | 多次 | ★ | Popcorn eater | `bystander` | Popcorn |
| 队友祭天 | 你是善良，被处决时投你的大多是善良的人 | 多次 |  | Thrown under the bus | `teamSacrifice` | FlameKindling |
| 第一刀 | 第一天就被处决 | 多次 |  | First blood | `firstBlood` | Gavel |
| 出师未捷 | 当恶魔第一天就被处决 | 多次 | ★ | Early exit | `demonDown1` | Flag |
| 金蝉脱壳 | 当恶魔被处决了，邪恶还是赢了 | 多次 | ★ | Shed skin | `goldenCicada` | Shirt |
| 隐身大师 | 当恶魔赢，整局没被提名过 | 多次 | ★ | Invisible | `invisible` | EyeOff |
| 完美伪装 | 当爪牙赢，整局没被提名过 | 多次 | ★ | Perfect disguise | `disguise` | VenetianMask |
| 起死回生 | 死了又被救活 | 多次 | ★ | Back from the dead | `revive` | Sprout |
| 虽死犹荣 | 自己死了但阵营赢了，5 次 | 一次 |  | Died for the cause | `martyr` | Sunrise |
| 幸存者 | 活到最后 10 次 | 一次 |  | Survivor | `survivor` | HeartPulse |
| 孤胆英雄 | 游戏结束时善良阵营只剩你还活着，并且赢了 | 多次 | ★ | Lone hero | `loneHero` | UserCheck |
| 最后三人 | 活到只剩 3 人的决战，并且赢了 | 多次 |  | Final three | `finalThree` | Dice3 |

## 一局的长短、一天玩几局

| 名字 | 怎么达成 | 类型 | 稀有 | 英文名 | id | 图标 |
| --- | --- | --- | --- | --- | --- | --- |
| 速战速决 | 两天之内赢下一局 | 多次 |  | Swift victory | `quickWin` | Timer |
| 持久战 | 玩一局打到第 6 天的 | 多次 |  | Long haul | `longGame` | Hourglass |
| 闪电战 | 一局 30 分钟内打完 | 多次 |  | Blitz | `blitz` | Gauge |
| 史诗之战 | 一局打了至少 3 小时 | 多次 |  | Epic | `epic` | Mountain |
| 座无虚席 | 玩一局至少 15 人的 | 多次 |  | Full house | `bigTable` | Armchair |
| 守夜人 | 累计玩满 10 小时 | 分级 1/3 |  | Night watch | `hours` | Lamp |
| 通宵达旦 | 累计玩满 24 小时 | 分级 2/3 |  | All-nighter |  | Coffee |
| 钟楼常驻 | 累计玩满 100 小时 | 分级 3/3 | ★ | Clocktower resident |  | Bell |
| 连轴转 | 一天里玩 5 局 | 一次 |  | Back to back | `marathonDay` | CalendarClock |
| 钟楼打卡 | 连续 7 天每天都玩了 | 一次 |  | Daily regular | `dayStreak` | CalendarRange |
| 早鸟 | 一局在上午 6 点到 12 点之间结束 | 多次 |  | Early bird | `earlyBird` | SunMedium |
| 夜猫子 | 一局在凌晨 0 点到 5 点之间结束 | 多次 |  | Night owl | `nightOwl` | MoonStar |

## MVP

| 名字 | 怎么达成 | 类型 | 稀有 | 英文名 | id | 图标 |
| --- | --- | --- | --- | --- | --- | --- |
| 众望所归 | 被同桌玩家投票评为本局 MVP | 分级 1/4 |  | People's choice | `peerMvp` | ThumbsUp |
| 人气之星 | 被同桌玩家评为 MVP 5 次 | 分级 2/4 |  | Crowd favorite |  | PartyPopper |
| 万众瞩目 | 被同桌玩家评为 MVP 20 次 | 分级 3/4 |  | In the spotlight |  | Spotlight |
| 名人堂 | 被同桌玩家评为 MVP 50 次 | 分级 4/4 | ★ | Hall of Fame |  | Podium |
| 小有名气 | 累计得到 10 张 MVP 票 | 分级 1/3 |  | Getting Noticed | `peerVotes` | BadgePlus |
| 人见人爱 | 累计得到 50 张 MVP 票 | 分级 2/3 |  | Everyone's Darling |  | TrendingUp |
| 万人迷 | 累计得到 200 张 MVP 票 | 分级 3/3 | ★ | Heartthrob |  | UsersRound |
| 中流砥柱 | 在善良阵营被同桌玩家评为 MVP | 多次 |  | Pillar of the Town | `peerGoodMvp` | ChevronsUp |
| 八面玲珑 | 在善良、邪恶阵营都被同桌玩家评为过 MVP | 一次 |  | Both Sides Shine | `peerBothSides` | Infinity |
| 一致好评 | 投 MVP 的人全都投了你（至少 5 票） | 多次 | ★ | Unanimous | `unanimous` | Ribbon |
| 虽败犹荣 | 输了，但被同桌玩家评为 MVP | 多次 |  | Gracious loser | `peerLoseMvp` | BadgeCheck |
| 影帝 | 在邪恶阵营被同桌玩家评为 MVP | 多次 |  | Best Actor | `peerEvilMvp` | Clapperboard |
| 英魂不散 | 中途死了，还是被同桌玩家评为 MVP | 多次 |  | Spirit Lives On | `peerDeadMvp` | Sparkles |
| 蝉联 | 连着两局被同桌玩家评为 MVP | 多次 | ★ | Back to Back | `peerRepeat` | Repeat1 |
| 三连冠 | 连着三局被同桌玩家评为 MVP | 多次 | ★ | Three-peat | `peerThree` | MountainSnow |
| AI 钦点 | 被 AI 复盘评为 MVP | 分级 1/3 |  | AI's Pick | `mvp` | Bot |
| AI 偏爱 | 被 AI 复盘评为 MVP 5 次 | 分级 2/3 |  | AI's Favorite |  | Cpu |
| AI 御用 | 被 AI 复盘评为 MVP 20 次 | 分级 3/3 | ★ | AI Approved |  | CircuitBoard |
| 双料 MVP | 同一局里 AI 复盘和同桌玩家都评你为 MVP | 多次 |  | Double MVP | `doubleMvp` | Diamond |

## 一起玩的人

| 名字 | 怎么达成 | 类型 | 稀有 | 英文名 | id | 图标 |
| --- | --- | --- | --- | --- | --- | --- |
| 广交朋友 | 和 10 个不同的人一起玩过（要对方也登录） | 一次 |  | Social butterfly | `mates10` | Users |
| 老搭档 | 和同一个人一起玩 10 局 | 一次 | ★ | Old friends | `partner` | Handshake |
| 宿敌 | 和同一个人对立 10 局 | 一次 | ★ | Nemesis | `nemesis` | Sword |
| 相爱相杀 | 和同一个人连着 3 局在对立阵营（要对方也登录） | 一次 |  | Frenemies | `rivals` | FaceAngry |
| 生死之交 | 和同一个人连着 3 局同阵营，都赢了（要对方也登录） | 一次 |  | Ride or die | `allies` | HeartHandshake |
| 黑暗同盟 | 和同一个人一起当邪恶赢 3 局 | 一次 | ★ | Dark alliance | `evilPact` | Link2 |

## 说书人

| 名字 | 怎么达成 | 类型 | 稀有 | 英文名 | id | 图标 |
| --- | --- | --- | --- | --- | --- | --- |
| 说书人 | 带完一局 | 分级 1/3 |  | Storyteller | `host` | Feather |
| 资深说书人 | 带完 10 局 | 分级 2/3 |  | Seasoned Storyteller |  | Crown |
| 传奇说书人 | 带完 50 局 | 分级 3/3 | ★ | Legendary Storyteller |  | Castle |
| 大场面 | 带一局至少 15 人的 | 多次 |  | Big stage | `hostBig` | Theater |
| 漫漫长夜 | 带一局打到第 6 天的 | 多次 |  | Long night | `hostLong` | CloudMoon |
| 势均力敌 | 带的一局打到只剩 3 人才分胜负 | 多次 |  | Down to the wire | `hostClose` | Activity |
| 平衡大师 | 带的局里善良、邪恶各赢 5 局 | 一次 |  | Balanced | `hostBalance` | Scale |
| 熬鹰 | 带的一局打了至少 3 小时 | 多次 |  | Marathon session | `hostEpic` | Bird |
| 本命剧本 | 同一个剧本带 20 次 | 一次 |  | Signature script | `hostMainScript` | BookHeart |
| 百宝箱 | 带完 5 个不同的剧本 | 一次 |  | Treasure chest | `hostScripts` | Package |
| 小有口碑 | 带的局一共收到玩家 10 个赞 | 分级 1/3 |  | Well liked | `hostLikes` | FaceSlightlySmiling |
| 口碑说书人 | 带的局一共收到玩家 50 个赞 | 分级 2/3 |  | Fan favorite |  | FaceGrinning |
| 金牌说书人 | 带的局一共收到玩家 200 个赞 | 分级 3/3 | ★ | Gold Storyteller |  | Sparkle |
| 好评如潮 | 带的一局收到至少 5 个赞，一个踩都没有 | 多次 | ★ | Rave reviews | `hostPraised` | WavesHorizontal |
| 众星捧月 | 带的一局全桌都点了赞（至少 5 人） | 多次 | ★ | Standing ovation | `hostAllLikes` | HandHeart |
| 众口难调 | 带的一局赞和踩都至少有 2 个 | 多次 |  | Can’t please everyone | `hostMixed` | MessagesSquare |
| 失败的上帝 | 带的一局挂上了传奇角色“失败的上帝” | 多次 | ★ | Deus ex Fiasco | `hostFiasco` | Wrench |
