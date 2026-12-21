// 说书人随时能加的旅行者、传奇角色，善良、邪恶这几个通用标记，人数配置和首夜的爪牙、恶魔信息。
// 角色名、能力、图标沿用集石的中文版（剧本里没写这些角色时补上）
import type { Character, OrderInfo, Reminder, Team } from './types'
import { makeReminder } from './types'

const ROLE_ICON = 'https://oss.gstonegames.com/data_file/clocktower/role_icon/'
const WIKI = 'https://clocktower-wiki.gstonegames.com/images/thumb/'

/** 名字、能力、图标（集石角色图标只写文件名），夜里要做事的再写首夜位置、提示、其他夜晚位置、提示 */
type Row = [name: string, ability: string, icon: string, first?: number, firstText?: string, other?: number, otherText?: string]

const character = (team: Team) => ([name, ability, icon, first = 0, firstText = '', other = 0, otherText = '']: Row): Character => ({
  id: name, name, ability,
  firstNightOrder: first, otherNightOrder: other, firstNightReminder: firstText, otherNightReminder: otherText,
  setup: false, team, imageURL: icon.startsWith('http') ? icon : `${ROLE_ICON}${icon}.png`,
})

const TRAVELERS: Row[] = [
  ["乞丐", "你只能使用投票标记投票。死亡的玩家可以将他的投票标记给你，如果他这么做，你会得知他的阵营。你不会中毒和醉酒。", "beggar"],
  ["替罪羊", "如果你的阵营的一名玩家被处决，你可能会代替他被处决。", "scapegoat"],
  ["枪手", "每个白天，当首次投票被统计后，你可以选择一名刚投过票的玩家：他死亡。", "gunslinger"],
  ["窃贼", "每个夜晚，你要选择除你以外的一名玩家：明天白天他的投票会被算作负数。", "thief", 1.1, "窃贼指向一名玩家。将负票标记放在那名玩家旁。", 1.1, "窃贼指向一名玩家。将负票标记放在那名玩家旁。"],
  ["官员", "每个夜晚，你要选择除你以外的一名玩家：明天白天，他的投票算作三票。", "bureaucrat", 1, "官员指向一名玩家。将三票标记放在那名玩家旁。", 1, "官员指向一名玩家。将三票标记放在那名玩家旁。"],
  ["巫毒师", "只有你和死亡的玩家可以投票，且投票不需要使用投票标记。忽略票数需要过半的要求。", "voudon"],
  ["主教", "只有说书人可以发起提名。每个白天说书人至少要提名一名你对立阵营的玩家。", "bishop"],
  ["法官", "每局游戏限一次，如果其他玩家发起了提名，你可以选择让本次提名直接执行处决或让投票无效。", "judge"],
  ["女舍监", "每个白天，你可以选择至多三对玩家交换座位。玩家不能离开座位私聊。", "matron"],
  ["学徒", "在你的首个夜晚，如果你是善良的，你会获得一个镇民角色的能力；如果你是邪恶的，你会获得一个爪牙角色的能力。", "apprentice", 1.2, "对学徒展示一个镇民或爪牙标记。在魔典中，用那个角色标记代替学徒标记，并在一旁标识该玩家是学徒。"],
  ["怪咖", "如果你表现得很有趣，当天你不能被流放。", "deviant"],
  ["集骨者", "每局游戏限一次，在夜晚时*，你可以选择一名死亡的玩家：他重新获得能力直到下个黄昏。", "bone_collector", 0, "", 1.4, "集骨者选择不使用能力，或指向一名死亡玩家。放置恢复能力标记提示，并且该玩家当晚可能会因此醒来并使用能力。"],
  ["屠夫", "每个白天，首次处决后，你可以再次发起提名。", "butcher"],
  ["流莺", "每个夜晚*，你要选择一名存活的玩家：如果他同意，你会得知他的角色，但是你们两个可能同时死亡。", "harlot", 0, "", 1.3, "流莺选择一名玩家，将其唤醒，那名玩家选择同意或拒绝。如果同意，将他的角色标记展示给流莺看。然后说书人可以决定两名玩家是否会一起死去。"],
  ["咖啡师", "每个夜晚，直至下个黄昏，由说书人二选一：1）一名玩家解除并免受醉酒和中毒影响，且会得知正确信息；2）一名玩家的能力可以生效两次。该玩家会得知是哪个效果。", "barista", 1.3, "说书人选择一名玩家唤醒，并告诉他触发了咖啡师的什么效果。", 1.2, "说书人选择一名玩家唤醒，并告诉他触发了咖啡师的什么效果。"],
  ["侏儒", "所有玩家得知一名与你阵营相同的玩家。你可以杀死提名他的玩家。", "https://oss.gstonegames.com/data_file/clocktower/upload/202411/c_2576281040371_3babe7fd.jpg"],
  ["黑帮", "每个白天限一次，你可以杀死与你邻近的两名存活的玩家中的一名，但需要另一边那个存活的玩家同意。", "gangster"],
  ["叫花子", "每个白天限一次，你可以公开选择一名其他玩家，让他选择一个非恶魔角色：你可能会获得这个角色的能力，直到下个黎明。", "https://oss.gstonegames.com/data_file/clocktower/upload/202310/c_4509255308961_63a95d5b.jpg"],
  ["刁民", "曾在白天粗暴地打断过你的发言的玩家之一会在当晚醉酒，即使你已死亡。", "https://oss.gstonegames.com/data_file/clocktower/upload/202404/c_8385231943171_9383f742.jpg"],
  ["笑匠", "每个白天，你要选择一名玩家：一名其他玩家会在当晚改变角色。", "https://www.bloodstar.xyz/p/SerraEvelyn/yueyeyueyouji/4_yueyeyueyouji.png", 0, "", 1.5, "用一个不同的角色标记替换任意一个玩家的角色标记。唤醒那名玩家，依次向他展示“你是”提示标记和新的角色标记，然后让他们重新入睡。"],
]

const FABLED: Row[] = [
  ["天使", "对新玩家的死亡负最大责任的人，可能会遭遇一些不好的事情。", "angel"],
  ["佛教徒", "每个白天的前两分钟老玩家不能发言。", "buddhist"],
  ["灯神", "使用灯神的相克规则。所有玩家都会知道其内容。", "djinn"],
  ["地狱藏书员", "当说书人宣布安静时，仍在说话的玩家可能会遭遇一些不好的事情。", "hells_librarian"],
  ["公爵夫人", "每个白天，三名玩家可以一起拜访你。当晚*，他们会得知他们之中有几个是邪恶的，但其中一人的信息是错的。", "duchess", 0, "", 1.5],
  ["骗人精", "每局游戏限一次，一名善良玩家可能会得知“有问题”的信息。", "fibbin"],
  ["小提琴手", "每局游戏限一次，恶魔可以秘密选择一名对立阵营的玩家，所有玩家要表决：这两名玩家中谁的阵营获胜。（平局邪恶阵营获胜）", "fiddler"],
  ["末日预言者", "如果大于等于四名玩家存活，每名当前存活的玩家可以公开要求你杀死一名与他阵营相同的玩家（每名玩家限一次）。", "doomsayer"],
  ["革命者", "公开声明一对邻座玩家本局游戏一直保持同一阵营。每局游戏限一次，他们中的一人可能被当作其他的角色/阵营。", "revolutionary"],
  ["哨兵", "在初始设置时，可能会额外增加或减少一个外来者。", "sentinel"],
  ["圣洁之魂", "游戏过程中邪恶玩家的总数最多能比初始设置多一名。", "spirit_of_ivory"],
  ["暴风捕手", "游戏开始时，你要宣布一个善良角色。如果该角色在场，他只能死于处决，但所有邪恶玩家会在首个夜晚得知他是哪一名玩家。", "stormcatcher", 2.05],
  ["玩具匠", "恶魔可以在夜晚选择放弃攻击（每局游戏至少一次）。邪恶玩家照常获取初始信息。", "toymaker", 1.9, "", 45],
  ["私货商人", "这个剧本包含有自制角色或自制规则。", "https://oss.gstonegames.com/data_file/clocktower/upload/1689518692_197011_1078.png"],
  ["失败的上帝", "每局游戏至少一次，说书人将会出现失误，但会纠正并公开承认自己曾处理有误。", "https://clocktower-wiki.gstonegames.com/images/thumb/4/4d/Deusexfiasco_new.png/200px-Deusexfiasco_new.png"],
  ["麒麟", "在游戏的最后一天，最幸运的玩家身上会发生一些好的事情。", "https://oss.gstonegames.com/data_file/clocktower/web/icons/qilin.png"],
  ["摆渡人", "在游戏的最后一天，所有已死亡玩家会重新获得投票标记。", "https://oss.gstonegames.com/data_file/clocktower/upload/202310/c_5466274308961_88a6d609.jpg"],
  ["赦令承旨", "解除所有角色能力在进行选择时的限制条件。", "https://oss.gstonegames.com/data_file/clocktower/upload/202403/c_4414831380171_0a601ac6.jpg"],
  ["印度教教徒", "最先死亡的四名玩家会立即以相同阵营的旅行者转世重生。", "https://patchwiki.biligame.com/images/jbzlbwgwjcygf/e/ef/kqlms0w8wp372gvh76lov0c08e6z8m3.png"],
  ["遗忘之门", "玩家不知道自己的角色和阵营。当他们死亡时才会得知这些信息。", "https://www.bloodstar.xyz/p/SerraEvelyn/jubushiyi/30_jubushiyi.png"],
  ["异术士", "一名或多名玩家各自拥有一个目标。当达成目标后，他会获得一条正确信息。", "https://www.bloodstar.xyz/p/SerraEvelyn/zhixianrenwu/_zhixianrenwu.png"],
  ["教皇", "会有重复的善良角色在场。他们也可能是恶魔的伪装。", "https://patchwiki.biligame.com/images/jbzlbwgwjcygf/b/bc/irnsk5kjolajz8gldu0kbdgmf95z9zp.png"],
  ["首席律师", "每个被提名者要选择一名玩家：在投票前，只有他可以发言，并且他要“疯狂”地证明被提名者是善良的，否则他可能死亡。", "https://clocktower-wiki.gstonegames.com/images/thumb/9/97/Bootlegger.png/200px-Bootlegger.png"],
  ["园丁", "由说书人来为所有玩家派发角色。", "https://clocktower-wiki.gstonegames.com/images/thumb/1/19/Gardener.png/200px-Gardener.png"],
  ["腹语师", "如果一名玩家在被提名时“疯狂”地证明自己是一个新的角色，他可能不会死于当天的处决。", "https://clocktower-wiki.gstonegames.com/images/thumb/3/35/Ventriloquist.png/200px-Ventriloquist.png"],
  ["诡诈杰克", "场上有两位说书人：一人说真话，一人说假话。每局游戏限一次，他们可能会在黄昏互换。", "https://clocktower-wiki.gstonegames.com/images/thumb/5/5d/Knaves.png/200px-Knaves.png"],
  ["讷神", "会有一顶讷帽。当玩家戴着讷帽的时候，只能说单音节词，但投票算作两票。如果违反规则，讷帽会被转移。", "https://clocktower-wiki.gstonegames.com/images/thumb/f/f7/Godofug.png/200px-Godofug.png"],
]

/** [角色, 标记] */
const TRAVELER_MARKS: [string, string][] = [
  ["窃贼", "负票"],
  ["官员", "3票"],
  ["主教", "提名善良方"],
  ["主教", "提名邪恶方"],
  ["法官", "失去能力"],
  ["学徒", "是学徒"],
  ["集骨者", "重获能力"],
  ["集骨者", "失去能力"],
  ["流莺", "死亡"],
  ["咖啡师", "清醒且健康"],
  ["咖啡师", "行动两次"],
  ["侏儒", "同伴"],
  ["刁民", "醉酒"],
  ["笑匠", "不是我"],
]

const FABLED_MARKS: [string, string][] = [
  ["腹语师", "疯狂"],
  ["失败的上帝", "哎呀"],
  ["天使", "庇护"],
  ["天使", "不好的事"],
  ["地狱藏书员", "不好的事"],
  ["公爵夫人", "访客"],
  ["公爵夫人", "错误信息"],
  ["骗人精", "失去能力"],
  ["革命者", "被当作其他"],
  ["圣洁之魂", "禁止邪恶"],
  ["暴风捕手", "仅死于处决"],
  ["印度教教徒", "转世重生"],
  ["异术士", "目标"],
]

export const travelerCharactersGlobal: Character[] = TRAVELERS.map(character('traveler'))
export const travelerRemindersGlobal: Reminder[] = TRAVELER_MARKS.map(([from, effect]) => makeReminder(from, effect, 4))
export const fabledCharactersGlobal: Character[] = FABLED.map(character('fabled'))
// 传奇角色的标记不放在座位上，playerId 写 -2
export const fabledRemindersGlobal: Reminder[] = FABLED_MARKS.map(([from, effect]) => makeReminder(from, effect, 5, false, -2))

const misc = (name: string, ability: string, imageURL: string, firstNightOrder = 0): Character => ({
  ...character('misc')([name, ability, imageURL]), firstNightOrder,
})
const GOOD_ICON = 'https://oss.gstonegames.com/data_file/clocktower/web/icons/good.png'
const EVIL_ICON = 'https://oss.gstonegames.com/data_file/clocktower/web/icons/evil.png'
const MINION_ICON = `${WIKI}8/85/Mi.png/180px-Mi.png`
const DEMON_ICON = `${WIKI}1/18/Di.png/180px-Di.png`

export const goodCharacter = misc('善良', '你是善良的。', GOOD_ICON)
export const evilCharacter = misc('邪恶', '你是邪恶的。', EVIL_ICON)
export const minionCharacter = misc('爪牙', '你是邪恶的。', MINION_ICON, 20)
export const demonCharacter = misc('恶魔', '你是邪恶的。', DEMON_ICON, 30)
export const goodReminder: Reminder = makeReminder('善良', '善良', 0, true)
export const evilReminder: Reminder = makeReminder('邪恶', '邪恶', 3, true)

/**
 * 人数 → [镇民, 外来者, 爪牙, 恶魔, 旅行者]（规则书上的配置表）。
 * 5、6 人单独定；7 到 15 人每多一人先加外来者，每三人加一个爪牙、外来者归零；16 人起多的都是旅行者
 */
export const teamCounts: Record<number, number[]> = {}
teamCounts[5] = [3, 0, 1, 1, 0]
teamCounts[6] = [3, 1, 1, 1, 0]
for (let n = 7; n <= 20; n++) {
  const k = Math.min(n, 15) - 7
  const minions = Math.floor(k / 3) + 1
  const outsiders = k % 3
  const travelers = n - Math.min(n, 15)
  teamCounts[n] = [Math.min(n, 15) - 1 - minions - outsiders, outsiders, minions, 1, travelers]
}

/** 夜晚顺序里的“所有爪牙”“恶魔”两项，order 会被剧本 _meta 的 minionInfo / demonInfo 改掉 */
export const minionInfo: OrderInfo = {
  order: 4.5, playerID: -2, imageURL: MINION_ICON, characterName: '所有爪牙', team: 'minion',
  reminder: "如果有七名或更多玩家，唤醒所有爪牙：展示“他是恶魔”信息标记。指向恶魔。",
}
export const demonInfo: OrderInfo = {
  order: 7.5, playerID: -3, imageURL: DEMON_ICON, characterName: '恶魔', team: 'demon',
  reminder: "如果有七名或更多玩家，唤醒恶魔：展示“他们是你的爪牙”信息标记。指向所有爪牙。 展示“这些角色不在场”信息标记。展示三个不在场的善良角色。",
}
