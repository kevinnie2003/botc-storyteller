// 规则、战绩里要认的角色名（中文名、英文名、官方 id）。纯数据，不碰界面，中转也用（net/playMetrics.ts）
/**
 * 规则里要认的角色。中文剧本按中文名认（中文剧本的 id 是“1_22”这种），英文剧本按官方 id 或英文名认。
 * 调用时一律传中文名，比如 seatIs(c, states, '疯子')
 */
export const ROLES: Record<string, [id: string, english: string]> = {
  酒鬼: ['drunk', 'Drunk'], // i18n-ignore
  疯子: ['lunatic', 'Lunatic'], // i18n-ignore
  提线木偶: ['marionette', 'Marionette'], // i18n-ignore
  炼金术师: ['alchemist', 'Alchemist'], // i18n-ignore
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
  隐士: ['recluse', 'Recluse'], // i18n-ignore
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
  半兽人: ['ogre', 'Ogre'], // i18n-ignore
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
}

/** 这个角色的各种叫法：中文名，加上英文名 */
export const namesOf = (name: string) => (ROLES[name] ? [name, ROLES[name][1]] : [name])

/** 这个名字是不是这个角色（中文名或英文名） */
export const isRoleName = (name: string, role: string) => namesOf(role).includes(name)

const byEnglish = new Map(Object.entries(ROLES).map(([zh, [, en]]) => [en, zh]))
/** 角色名（中文名或英文名）对应的中文名，就是 ROLES 的键；不认识的原样返回 */
export const roleKey = (name: string): string => (Object.hasOwn(ROLES, name) ? name : byEnglish.get(name) ?? name)
