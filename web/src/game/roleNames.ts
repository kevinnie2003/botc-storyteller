// 规则、战绩里要认的角色名（中文名、英文名、官方 id）。纯数据，不碰界面，中转也用（net/playMetrics.ts）
/**
 * 规则里要认的角色。中文剧本按中文名认（中文剧本的 id 是“1_22”这种），英文剧本按官方 id 或英文名认。
 * 调用时一律传中文名，比如 seatIs(c, states, '疯子')
 */
export const ROLES: Record<string, [id: string, english: string]> = {
  酒鬼: ['drunk', 'Drunk'], // i18n-ignore
  疯子: ['lunatic', 'Lunatic'], // i18n-ignore
  提线木偶: ['marionette', 'Marionette'], // i18n-ignore
  炼金术士: ['alchemist', 'Alchemist'], // i18n-ignore
  罂粟种植者: ['poppygrower', 'Poppy Grower'], // i18n-ignore
  魔术师: ['magician', 'Magician'], // i18n-ignore
  间谍: ['spy', 'Spy'], // i18n-ignore
  寡妇: ['widow', 'Widow'], // i18n-ignore
  僧侣: ['monk', 'Monk'], // i18n-ignore
  // 战绩里的角色专属成就
  猎手: ['slayer', 'Slayer'], // i18n-ignore
  圣徒: ['saint', 'Saint'], // i18n-ignore
  贞洁者: ['virgin', 'Virgin'], // i18n-ignore
  镇长: ['mayor', 'Mayor'], // i18n-ignore
  舞蛇人: ['snakecharmer', 'Snake Charmer'], // i18n-ignore
  红唇女郎: ['scarletwoman', 'Scarlet Woman'], // i18n-ignore
  麻脸巫婆: ['pithag', 'Pit-Hag'], // i18n-ignore
  女巫: ['witch', 'Witch'], // i18n-ignore
  魔像: ['golem', 'Golem'], // i18n-ignore
  教授: ['professor', 'Professor'], // i18n-ignore
  主谋: ['mastermind', 'Mastermind'], // i18n-ignore
  利维坦: ['leviathan', 'Leviathan'], // i18n-ignore
  枪手: ['gunslinger', 'Gunslinger'], // i18n-ignore
  哲学家: ['philosopher', 'Philosopher'], // i18n-ignore
  小恶魔: ['imp', 'Imp'], // i18n-ignore
  方古: ['fanggu', 'Fang Gu'], // i18n-ignore
  农夫: ['farmer', 'Farmer'], // i18n-ignore
  政客: ['politician', 'Politician'], // i18n-ignore
  涡流: ['vortox', 'Vortox'], // i18n-ignore
  守鸦人: ['ravenkeeper', 'Ravenkeeper'], // i18n-ignore
  贤者: ['sage', 'Sage'], // i18n-ignore
  精神病患者: ['psychopath', 'Psychopath'], // i18n-ignore
  陌客: ['recluse', 'Recluse'], // i18n-ignore
  畸形秀演员: ['mutant', 'Mutant'], // i18n-ignore
  莽夫: ['goon', 'Goon'], // i18n-ignore
  茶艺师: ['tealady', 'Tea Lady'], // i18n-ignore
  珀: ['po', 'Po'], // i18n-ignore
  屠夫: ['butcher', 'Butcher'], // i18n-ignore
  报丧女妖: ['banshee', 'Banshee'], // i18n-ignore
  公主: ['princess', 'Princess'], // i18n-ignore
  哥布林: ['goblin', 'Goblin'], // i18n-ignore
  维齐尔: ['vizier', 'Vizier'], // i18n-ignore
  炸弹人: ['boomdandy', 'Boomdandy'], // i18n-ignore
  沙巴洛斯: ['shabaloth', 'Shabaloth'], // i18n-ignore
  吟游诗人: ['minstrel', 'Minstrel'], // i18n-ignore
  修补匠: ['tinker', 'Tinker'], // i18n-ignore
  呆瓜: ['klutz', 'Klutz'], // i18n-ignore
  理发师: ['barber', 'Barber'], // i18n-ignore
  巡山人: ['huntsman', 'Huntsman'], // i18n-ignore
  落难少女: ['damsel', 'Damsel'], // i18n-ignore
  召唤师: ['summoner', 'Summoner'], // i18n-ignore
  暴乱: ['riot', 'Riot'], // i18n-ignore
  唱诗男孩: ['choirboy', 'Choirboy'], // i18n-ignore
  国王: ['king', 'King'], // i18n-ignore
  教父: ['godfather', 'Godfather'], // i18n-ignore
  洗脑师: ['cerenovus', 'Cerenovus'], // i18n-ignore
  祖母: ['grandmother', 'Grandmother'], // i18n-ignore
  帽匠: ['hatter', 'Hatter'], // i18n-ignore
  食人魔: ['ogre', 'Ogre'], // i18n-ignore
  半兽人: ['lycanthrope', 'Lycanthrope'], // i18n-ignore
  替罪羊: ['scapegoat', 'Scapegoat'], // i18n-ignore
  哈迪寂亚: ['alhadikhia', 'Al-Hadikhia'], // i18n-ignore
  工程师: ['engineer', 'Engineer'], // i18n-ignore
  亡骨魔: ['vigormortis', 'Vigormortis'], // i18n-ignore
  月之子: ['moonchild', 'Moonchild'], // i18n-ignore
  异教领袖: ['cultleader', 'Cult Leader'], // i18n-ignore
  交际花: ['harlot', 'Harlot'], // i18n-ignore
  黑帮: ['gangster', 'Gangster'], // i18n-ignore
  和平主义者: ['pacifist', 'Pacifist'], // i18n-ignore
  痢蛭: ['lleech', 'Lleech'], // i18n-ignore
  魔鬼代言人: ['devilsadvocate', "Devil's Advocate"], // i18n-ignore
  弄臣: ['fool', 'Fool'], // i18n-ignore
  僵怖: ['zombuul', 'Zombuul'], // i18n-ignore
  法官: ['judge', 'Judge'], // i18n-ignore
  灵言师: ['mezepheles', 'Mezepheles'], // i18n-ignore
  无神论者: ['atheist', 'Atheist'], // i18n-ignore
  巫毒师: ['voudon', 'Voudon'], // i18n-ignore
  鹰身女妖: ['harpy', 'Harpy'], // i18n-ignore
  牙噶巴卜: ['yaggababble', 'Yaggababble'], // i18n-ignore
  侏儒: ['gnome', 'Gnome'], // i18n-ignore
  // F4（只在首夜得到信息的镇民）
  洗衣妇: ['washerwoman', 'Washerwoman'], // i18n-ignore
  图书管理员: ['librarian', 'Librarian'], // i18n-ignore
  调查员: ['investigator', 'Investigator'], // i18n-ignore
  厨师: ['chef', 'Chef'], // i18n-ignore
  事务官: ['steward', 'Steward'], // i18n-ignore
  骑士: ['knight', 'Knight'], // i18n-ignore
  贵族: ['noble', 'Noble'], // i18n-ignore
  钟表匠: ['clockmaker', 'Clockmaker'], // i18n-ignore
  修行者: ['shugenja', 'Shugenja'], // i18n-ignore
  共情者: ['empath', 'Empath'], // i18n-ignore
  送葬者: ['undertaker', 'Undertaker'], // i18n-ignore
  水手: ['sailor', 'Sailor'], // i18n-ignore
  男爵: ['baron', 'Baron'], // i18n-ignore
  奥赫: ['ojo', 'Ojo'], // i18n-ignore
  怪咖: ['deviant', 'Deviant'], // i18n-ignore
  乞丐: ['beggar', 'Beggar'], // i18n-ignore
  戏法师: ['alsaahir', 'Alsaahir'], // i18n-ignore
  旅店老板: ['innkeeper', 'Innkeeper'], // i18n-ignore
  驱魔人: ['exorcist', 'Exorcist'], // i18n-ignore
  占卜师: ['fortuneteller', 'Fortune Teller'], // i18n-ignore
  侍臣: ['courtier', 'Courtier'], // i18n-ignore
  食人族: ['cannibal', 'Cannibal'], // i18n-ignore
  村夫: ['villageidiot', 'Village Idiot'], // i18n-ignore
  管家: ['butler', 'Butler'], // i18n-ignore
  恐惧之灵: ['fearmonger', 'Fearmonger'], // i18n-ignore
  镜像双子: ['eviltwin', 'Evil Twin'], // i18n-ignore
  城镇公告员: ['towncrier', 'Town Crier'], // i18n-ignore
  卖花女孩: ['flowergirl', 'Flowergirl'], // i18n-ignore
  赏金猎人: ['bountyhunter', 'Bounty Hunter'], // i18n-ignore
  造谣者: ['gossip', 'Gossip'], // i18n-ignore
  笑匠: ['cacklejack', 'Cacklejack'], // i18n-ignore
  普卡: ['pukka', 'Pukka'], // i18n-ignore
  刺客: ['assassin', 'Assassin'], // i18n-ignore
  传教士: ['preacher', 'Preacher'], // i18n-ignore
  投毒者: ['poisoner', 'Poisoner'], // i18n-ignore
  心上人: ['sweetheart', 'Sweetheart'], // i18n-ignore
  集骨者: ['bonecollector', 'Bone Collector'], // i18n-ignore
  军团: ['legion', 'Legion'], // i18n-ignore
  主教: ['bishop', 'Bishop'], // i18n-ignore
  狂热者: ['zealot', 'Zealot'], // i18n-ignore
  士兵: ['soldier', 'Soldier'], // i18n-ignore
  守夜人: ['nightwatchman', 'Nightwatchman'], // i18n-ignore
  小精灵: ['pixie', 'Pixie'], // i18n-ignore
  瘟疫医生: ['plaguedoctor', 'Plague Doctor'], // i18n-ignore
  '诺-达鲺': ['nodashii', 'No Dashii'], // i18n-ignore
  窃贼: ['thief', 'Thief'], // i18n-ignore
  官员: ['bureaucrat', 'Bureaucrat'], // i18n-ignore
  堤丰之首: ['lordoftyphon', 'Lord of Typhon'], // i18n-ignore
  神谕者: ['oracle', 'Oracle'], // i18n-ignore
  杂耍艺人: ['juggler', 'Juggler'], // i18n-ignore
  数学家: ['mathematician', 'Mathematician'], // i18n-ignore
  杂技演员: ['acrobat', 'Acrobat'], // i18n-ignore
  巫师: ['wizard', 'Wizard'], // i18n-ignore
  咖啡师: ['barista', 'Barista'], // i18n-ignore
  异端分子: ['heretic', 'Heretic'], // i18n-ignore
  街头风琴手: ['organgrinder', 'Organ Grinder'], // i18n-ignore
  小怪宝: ['lilmonsta', "Lil' Monsta"], // i18n-ignore
}

/** 有的剧本用的非官方中文译名（以前这里也这么写过），一样认。注意隐士是 Hermit，不是陌客（Recluse）；半兽人是 Lycanthrope，Ogre 是食人魔 */
const ALIASES: Record<string, string[]> = {
  炼金术士: ['炼金术师'], // i18n-ignore
  镜像双子: ['邪恶双子'], // i18n-ignore
  交际花: ['流莺'], // i18n-ignore
  '诺-达鲺': ['诺·达鲺'], // i18n-ignore
}

/** 这个角色的各种叫法：中文名，加上英文名和别的译名 */
export const namesOf = (name: string) => (ROLES[name] ? [name, ROLES[name][1], ...(ALIASES[name] ?? [])] : [name])

/** 这个名字是不是这个角色（中文名或英文名） */
export const isRoleName = (name: string, role: string) => namesOf(role).includes(name)

const byEnglish = new Map<string, string>([...Object.entries(ROLES).map(([zh, [, en]]): [string, string] => [en, zh]), ...Object.entries(ALIASES).flatMap(([zh, l]) => l.map((a): [string, string] => [a, zh]))])
/** 角色名（中文名、英文名或别的译名）对应的中文名，就是 ROLES 的键；不认识的原样返回 */
export const roleKey = (name: string): string => (Object.hasOwn(ROLES, name) ? name : byEnglish.get(name) ?? name)

/** 标记写的是不是“是某某”（中文“是酒鬼”，英文 "Is The Drunk" / "Is Drunk"），是的话返回某某 */
export function isMarkerTarget(effect: string): string | null {
  const zh = /^是(.+)$/.exec(effect.trim()) // i18n-ignore
  if (zh) return zh[1]
  const en = /^is (?:the |a |an )?(.+)$/i.exec(effect.trim())
  return en ? en[1] : null
}

/**
 * 这个标记说的是不是“他其实是某某”，是的话返回某某：“是某某”，或者角色给自己放的同名标记（“花开两朵”的双生花：
 * 拿着镇民牌，挂着双生花自己的“双生花”标记，2026-12-13）。同名标记要再看某某是不是有人直接拿着这张牌（那是放在别人身上的效果），调用的地方判断
 */
export function markedRoleName(effect: string, from?: string): { name: string; same: boolean } | null {
  const target = isMarkerTarget(effect)
  if (target) return { name: target, same: false }
  const e = effect.trim()
  return e && from && e === from.trim() ? { name: e, same: true } : null
}

/** 魔典自带的“善良”“邪恶”“爪牙”“恶魔”（builtins.ts，来源也写自己）：是标记，不是角色 */
export const PSEUDO = new Set(['善良', '邪恶', '爪牙', '恶魔', 'Good', 'Evil', 'Minion', 'Demon']) // i18n-ignore
export const isPseudoRole = (name: string) => PSEUDO.has(name)
