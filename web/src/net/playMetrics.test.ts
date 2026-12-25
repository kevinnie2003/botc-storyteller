// 战绩里的个人表现、MVP、说书人带局摘要：npm test
import { describe, expect, it } from 'vitest'
import { HOSTED_VERSION, PERF_VERSION, hostedSummary, mvpOf, realRoles, seatInText, seatPerf } from './playMetrics'
import { gameTimeline, lastDeath } from './timeline'
import { slimFinal } from './playDetail'
import type { FinalInfo } from './protocol'
import { ROLE_FEATS } from './roleFeats'
import { ROLES } from '../game/roleNames'

const T0 = 1_700_000_000_000
let n = 0
const log = (type: number, messager = 0, playerNumbers: number[] = [], playerCharacters: string[] = []) =>
  ({ id: `l${n++}`, timestamp: T0 + n * 60000, type, messager, playerNumbers, playerCharacters, message: '', source: '', characterName: '', logText: '', audioURL: '', playerTeams: [] as number[] })
const board = ['洗衣妇', '占卜师', '共情者', '投毒者', '管家', '小恶魔', '送葬者', '僧侣']
const teams = ['townsfolk', 'townsfolk', 'townsfolk', 'minion', 'outsider', 'demon', 'townsfolk', 'townsfolk']
// 投票记录里每个投票的人带着角色名（票数按这个数）
const vote = (by: number, voters: number[]) => log(5, by, voters, voters.map((v) => board[v - 1]))
// 8 人局：第一天处决 8号，第二夜 1号死，第二天处决 5号，第三夜 3号死，第三天 2号提名 6号小恶魔，1、2、7号投票处决
const logs = [
  log(9), log(10),
  log(4, 3, [3, 8]), vote(3, [1, 2, 3, 4, 6]), log(6, 8, [8]),
  log(11), log(6, 1, [1]),
  log(10), log(4, 2, [2, 5]), vote(2, [2, 3, 4, 6, 7]), log(6, 5, [5]),
  log(11), log(6, 3, [3]),
  log(10), log(4, 2, [2, 6]), vote(2, [1, 2, 7]), log(6, 6, [6]),
]
const game = { playName: '暗流涌动', winner: 'good', playersAssignedCharacters: board.map((name, i) => ({ name, team: teams[i] })), allLogs: logs }

describe('个人表现', () => {
  it('角色表里的角色都在 ROLES 里（英文剧本才认得）', () => {
    expect(Object.keys(ROLE_FEATS).filter((k) => !(k in ROLES))).toEqual([])
  })
  it('占卜师：提名两次，三次投票都处决了人，其中一次是恶魔（自己提名的），活到最后', () => {
    expect(seatPerf(game, 1)).toEqual({ nominations: 2, nominated: 0, votes: 3, votedOut: 3, votedDemon: 1, days: 3, nights: 3, minutes: 16, calledDemon: 1, nomExecuted: 2, nomsTotal: 3, nomDays: 3, firstNoms: 2, clutchDemon: 1, demonExecuted: true, v: PERF_VERSION })
  })
  it('角色专属：猎手开枪、贞洁者、舞蛇人', () => {
    const card = (seat: number, name: string, team = 0) => { const e = log(0, seat, [], [name]); e.playerTeams = [team]; return e }
    // 2号猎手：白天 6号恶魔死了，没人提名
    expect(seatPerf({ ...game, allLogs: [card(2, '猎手'), log(8), log(9), log(10), log(6, 6, [6])] }, 1).slayerShot).toBe(true)
    // 英文剧本的 Slayer 也认
    expect(seatPerf({ ...game, allLogs: [card(2, 'Slayer'), log(8), log(9), log(10), log(6, 6, [6])] }, 1).slayerShot).toBe(true)
    // 恶魔是被处决的不算；不是猎手不算
    expect(seatPerf({ ...game, allLogs: [card(2, '猎手'), log(8), log(9), log(10), log(4, 1, [1, 6]), vote(1, [1, 2, 3, 4, 5]), log(6, 6, [6])] }, 1).slayerShot).toBeUndefined()
    expect(seatPerf({ ...game, allLogs: [card(2, '僧侣'), log(8), log(9), log(10), log(6, 6, [6])] }, 1).slayerShot).toBeUndefined()
    // 2号贞洁者：3号提名 2号，投票前 3号死了
    expect(seatPerf({ ...game, allLogs: [card(2, '贞洁者'), log(8), log(9), log(10), log(4, 3, [3, 2]), log(6, 3, [3])] }, 1).virginKill).toBe(true)
    // 投了票才死的不算
    expect(seatPerf({ ...game, allLogs: [card(2, '贞洁者'), log(8), log(9), log(10), log(4, 3, [3, 2]), vote(3, [3]), log(6, 3, [3])] }, 1).virginKill).toBeUndefined()
    // 2号舞蛇人开局，后来变成小恶魔
    expect(seatPerf({ ...game, allLogs: [card(2, '舞蛇人'), log(8), log(9), card(2, '小恶魔', 3)] }, 1).charmedDemon).toBe(true)
    expect(seatPerf({ ...game, allLogs: [card(2, '红唇女郎', 2), log(8), log(9), card(2, '小恶魔', 3)] }, 1).charmedDemon).toBeUndefined()
  })
  it('角色专属（第二批）：红唇女郎、舞蛇人反噬、方古、麻脸巫婆、女巫、魔像、教授、枪手、哲学家', () => {
    const card = (seat: number, name: string, team = 0) => { const e = log(0, seat, [], [name]); e.playerTeams = [team]; return e }
    const g = (...l: ReturnType<typeof log>[]) => ({ ...game, allLogs: l })
    expect(seatPerf(g(card(2, '红唇女郎', 2), log(8), log(9), card(2, '小恶魔', 3)), 1).scarletHeir).toBe(true)
    // 开局恶魔被舞蛇人换成舞蛇人
    expect(seatPerf(g(card(2, '小恶魔', 3), log(8), log(9), card(2, '舞蛇人', 0)), 1).charmedAway).toBe(true)
    // 外来者变成恶魔
    expect(seatPerf(g(card(2, '管家', 1), log(8), log(9), card(2, '方古', 3)), 1)).toMatchObject({ possessed: true, becameDemon: true })
    // 麻脸巫婆：夜里别人换了 3 次角色（白天换的不算）
    expect(seatPerf(g(card(2, '麻脸巫婆', 2), log(8), log(9), card(3, '僧侣'), log(10), card(4, '士兵'), log(11), card(5, '镇长'), card(6, '小恶魔', 3)), 1).hagChanges).toBe(3)
    // 女巫：3号提名后投票前死了
    expect(seatPerf(g(card(2, '女巫', 2), log(8), log(9), log(10), log(4, 3, [3, 5]), log(6, 3, [3])), 1).witchCurse).toBe(true)
    expect(seatPerf(g(card(2, '女巫', 2), log(8), log(9), log(10), log(4, 3, [3, 5]), vote(3, [3]), log(6, 3, [3])), 1).witchCurse).toBeUndefined()
    // 魔像：我提名的 5号当场死了
    expect(seatPerf(g(card(2, '魔像', 1), log(8), log(9), log(10), log(4, 2, [2, 5]), log(6, 5, [5])), 1).golemKill).toBe(true)
    // 教授：别人被救活
    expect(seatPerf(g(card(2, '教授'), log(8), log(9), log(6, 3, [3]), log(11), log(12, 3, [3])), 1).professorRevive).toBe(true)
    // 枪手：投完票，投票的 4号当场死了（没被处决）
    expect(seatPerf(g(card(2, '枪手'), log(8), log(9), log(10), log(4, 1, [1, 5]), vote(1, [1, 4]), log(6, 4, [4])), 1).gunKill).toBe(true)
    // 被处决的不算
    expect(seatPerf(g(card(2, '枪手'), log(8), log(9), log(10), log(4, 1, [1, 4]), vote(1, [1, 2, 3, 4, 5]), log(6, 4, [4])), 1).gunKill).toBeUndefined()
    expect(seatPerf(g(card(2, '哲学家'), log(8), log(9), card(2, '僧侣')), 1).philosopherGained).toBe(true)
  })
  it('角色专属（第三批）：小恶魔传位、方古跳、农夫、涡流、精神病患者、畸形秀演员、茶艺师', () => {
    const card = (seat: number, name: string, team = 0) => { const e = log(0, seat, [], [name]); e.playerTeams = [team]; return e }
    const g = (...l: ReturnType<typeof log>[]) => ({ ...game, allLogs: l })
    // 6号小恶魔夜里死了，同一晚 4号爪牙变成小恶魔（说书人第二天白天才记也算）
    expect(seatPerf(g(card(6, '小恶魔', 3), log(8), log(9), log(10), log(11), log(6, 6, [6]), card(4, '小恶魔', 3)), 5).starPass).toBe(true)
    expect(seatPerf(g(card(6, '小恶魔', 3), log(8), log(9), log(10), log(11), log(6, 6, [6]), log(10), card(4, '小恶魔', 3)), 5).starPass).toBe(true)
    // 白天被处决、或者别的晚上才换人的不算
    expect(seatPerf(g(card(6, '小恶魔', 3), log(8), log(9), log(10), log(4, 1, [1, 6]), vote(1, [1, 2, 3, 4, 5]), log(6, 6, [6]), log(11), card(4, '小恶魔', 3)), 5).starPass).toBeUndefined()
    // 方古跳到开局是外来者的 5号身上；跳到镇民身上的不算
    expect(seatPerf(g(card(6, '方古', 3), card(5, '管家', 1), log(8), log(9), log(10), log(11), log(6, 6, [6]), card(5, '方古', 3)), 5).fangJump).toBe(true)
    expect(seatPerf(g(card(6, '方古', 3), card(1, '洗衣妇', 0), log(8), log(9), log(10), log(11), log(6, 6, [6]), card(1, '方古', 3)), 5).fangJump).toBeUndefined()
    expect(seatPerf(g(card(2, '农夫'), log(8), log(9), log(10), log(11), log(6, 2, [2]), card(7, '农夫')), 1).farmerPass).toBe(true)
    // 涡流：最后一天没人被处决；最后一天处决了人、或者之后夜里又死了人的不算
    expect(seatPerf(g(log(8), log(9), log(10), log(4, 1, [1, 6]), vote(1, [1]), log(11)), 5).noExecEnd).toBe(true)
    expect(seatPerf(g(log(8), log(9), log(10), log(4, 1, [1, 7]), vote(1, [1, 2, 3, 4, 5]), log(6, 7, [7])), 5).noExecEnd).toBeUndefined()
    expect(seatPerf(g(log(8), log(9), log(10), log(11), log(6, 7, [7])), 5).noExecEnd).toBeUndefined()
    // 精神病患者（活着）：白天 3号死了，没人提名；被处决的、我死了以后的不算
    expect(seatPerf(g(card(4, '精神病患者', 2), log(8), log(9), log(10), log(6, 3, [3])), 3).psychoKill).toBe(true)
    expect(seatPerf(g(card(4, '精神病患者', 2), log(8), log(9), log(10), log(4, 1, [1, 3]), vote(1, [1, 2, 3, 4, 5]), log(6, 3, [3])), 3).psychoKill).toBeUndefined()
    // 畸形秀演员：白天没被投票就死了；投票处决的不算
    expect(seatPerf(g(card(5, '畸形秀演员', 1), log(8), log(9), log(10), log(6, 5, [5])), 4).mutantExecuted).toBe(true)
    expect(seatPerf(g(card(5, '畸形秀演员', 1), log(8), log(9), log(10), log(4, 1, [1, 5]), vote(1, [1, 2, 3, 4, 6]), log(6, 5, [5])), 4).mutantExecuted).toBeUndefined()
    // 茶艺师：我和两边邻座（1号的邻座是 8号、2号）都活着，邻座都是善良
    const alive = [true, true, false, true, true, true, false, true]
    const side = (evil: number[]) => alive.map((_, i) => ({ name: '', team: 'townsfolk', evil: evil.includes(i + 1) }))
    expect(seatPerf({ ...g(log(8)), playersIsAlive: alive }, 0, side([5])).neighborsAlive).toBe(true)
    expect(seatPerf({ ...g(log(8)), playersIsAlive: alive }, 1, side([5])).neighborsAlive).toBeUndefined()
    // 横行霸道v5：邻座是投毒者，茶艺师护不住，不算
    expect(seatPerf({ ...g(log(8)), playersIsAlive: alive }, 0, side([8])).neighborsAlive).toBeUndefined()
  })
  it('角色专属（第四批）：珀、屠夫、报丧女妖、公主、维齐尔、沙巴洛斯、吟游诗人、修补匠、理发师、巡山人、落难少女、召唤师', () => {
    const card = (seat: number, name: string, team = 0) => { const e = log(0, seat, [], [name]); e.playerTeams = [team]; return e }
    const g = (...l: ReturnType<typeof log>[]) => ({ ...game, allLogs: l })
    // 珀：一晚死了 3 个；两个不算
    expect(seatPerf(g(card(6, '珀', 3), log(8), log(9), log(10), log(11), log(6, 1, [1]), log(6, 2, [2]), log(6, 3, [3])), 5).poBurst).toBe(true)
    expect(seatPerf(g(card(6, '珀', 3), log(8), log(9), log(10), log(11), log(6, 1, [1]), log(6, 2, [2])), 5).poBurst).toBeUndefined()
    // 屠夫：处决 8号后又提名 7号，票少一些也处决了
    const two = [log(8), log(9), log(10), log(4, 1, [1, 8]), vote(1, [1, 2, 3, 4, 5]), log(6, 8, [8]), log(4, 2, [2, 7]), vote(2, [2, 3]), log(6, 7, [7])]
    expect(seatPerf(g(card(3, '屠夫'), ...two), 2).doubleExec).toBe(true)
    expect(seatPerf(g(card(3, '屠夫'), ...two.slice(0, 6)), 2).doubleExec).toBeUndefined()
    // 第二个被处决的人（票比第一个少）也算被处决
    expect(seatPerf(g(card(3, '屠夫'), ...two), 6).death).toBe('executed')
    // 报丧女妖：夜里死了，第二天提名两次
    expect(seatPerf(g(card(2, '报丧女妖'), log(8), log(9), log(10), log(11), log(6, 2, [2]), log(10), log(4, 2, [2, 5]), vote(2, [2]), log(4, 2, [2, 7])), 1).bansheeNoms).toBe(true)
    expect(seatPerf(g(card(2, '报丧女妖'), log(8), log(9), log(10), log(4, 2, [2, 5]), vote(2, [2]), log(4, 2, [2, 7])), 1).bansheeNoms).toBeUndefined()
    // 公主：第一天我提名的 4号被处决，第二晚没人死；第二晚死了人不算
    const princess = [card(2, '公主'), log(8), log(9), log(10), log(4, 2, [2, 4]), vote(2, [1, 2, 3, 5, 6]), log(6, 4, [4]), log(11)]
    expect(seatPerf(g(...princess, log(10)), 1).princessSave).toBe(true)
    expect(seatPerf(g(...princess, log(6, 7, [7]), log(10)), 1).princessSave).toBeUndefined()
    // 维齐尔：票数没过半（8 人要 4 票）也处决了
    expect(seatPerf(g(card(4, '维齐尔', 2), log(8), log(9), log(10), log(4, 1, [1, 2]), vote(1, [1, 3]), log(6, 2, [2])), 3).vizierExec).toBe(true)
    expect(seatPerf(g(card(4, '维齐尔', 2), log(8), log(9), log(10), log(4, 1, [1, 2]), vote(1, [1, 3, 5, 6]), log(6, 2, [2])), 3).vizierExec).toBeUndefined()
    expect(seatPerf(g(card(6, '沙巴洛斯', 3), log(8), log(9), log(6, 3, [3]), log(11), log(12, 3, [3])), 5).shabalothRevive).toBe(true)
    // 吟游诗人：4号投毒者（爪牙）被处决
    expect(seatPerf(g(card(2, '吟游诗人'), log(8), log(9), log(10), log(4, 1, [1, 4]), vote(1, [1, 2, 3, 5, 6]), log(6, 4, [4])), 1).minstrelHit).toBe(true)
    expect(seatPerf(g(card(2, '吟游诗人'), log(8), log(9), log(10), log(4, 1, [1, 7]), vote(1, [1, 2, 3, 5, 6]), log(6, 7, [7])), 1).minstrelHit).toBeUndefined()
    // 修补匠：白天莫名其妙死了；被处决的不算
    expect(seatPerf(g(card(2, '修补匠', 1), log(8), log(9), log(10), log(6, 2, [2])), 1).tinkerDeath).toBe(true)
    expect(seatPerf(g(card(2, '修补匠', 1), log(8), log(9), log(10), log(4, 1, [1, 2]), vote(1, [1, 3, 4, 5, 6]), log(6, 2, [2])), 1).tinkerDeath).toBeUndefined()
    // 理发师：白天被处决，当晚 3号、7号换了角色
    const barber = [card(5, '理发师', 1), log(8), log(9), log(10), log(4, 1, [1, 5]), vote(1, [1, 2, 3, 4, 6]), log(6, 5, [5]), log(11)]
    expect(seatPerf(g(...barber, card(3, '僧侣'), card(7, '共情者')), 4).barberSwap).toBe(true)
    expect(seatPerf(g(...barber, card(3, '僧侣')), 4).barberSwap).toBeUndefined()
    // 巡山人选中落难少女，落难少女变成镇民
    const damsel = [card(2, '巡山人'), card(5, '落难少女', 1), log(8), log(9), card(5, '士兵', 0)]
    expect(seatPerf(g(...damsel), 1).huntsmanSave).toBe(true)
    expect(seatPerf(g(...damsel), 4).damselSaved).toBe(true)
    expect(seatPerf(g(card(4, '召唤师', 2), log(8), log(9), log(11), log(11), card(7, '小恶魔', 3)), 3).summoned).toBe(true)
  })
  it('角色专属（第五批）：暴乱、唱诗男孩、教父、洗脑师、祖母、帽匠、替罪羊', () => {
    const card = (seat: number, name: string, team = 0) => { const e = log(0, seat, [], [name]); e.playerTeams = [team]; return e }
    const g = (...l: ReturnType<typeof log>[]) => ({ ...game, allLogs: l })
    // 暴乱：一天死了 3 个；第二天又死的不算同一天
    expect(seatPerf(g(card(6, '暴乱', 3), log(8), log(9), log(10), log(6, 1, [1]), log(6, 2, [2]), log(6, 3, [3])), 5).riotBurst).toBe(true)
    expect(seatPerf(g(card(6, '暴乱', 3), log(8), log(9), log(10), log(6, 1, [1]), log(6, 2, [2]), log(11), log(10), log(6, 3, [3])), 5).riotBurst).toBeUndefined()
    // 唱诗男孩：拿着国王牌的 7号夜里死了；白天死的不算
    expect(seatPerf(g(card(2, '唱诗男孩'), card(7, '国王'), log(8), log(9), log(10), log(11), log(6, 7, [7])), 1).choirKing).toBe(true)
    expect(seatPerf(g(card(2, '唱诗男孩'), card(7, '国王'), log(8), log(9), log(10), log(6, 7, [7])), 1).choirKing).toBeUndefined()
    // 教父：白天 5号管家（外来者）死了，当晚死了两个；只死一个不算
    const gf = [card(4, '教父', 2), log(8), log(9), log(10), log(6, 5, [5]), log(11), log(6, 1, [1])]
    expect(seatPerf(g(...gf, log(6, 2, [2])), 3).godfatherKill).toBe(true)
    expect(seatPerf(g(...gf), 3).godfatherKill).toBeUndefined()
    // 洗脑师：白天 3号没被投票就死了
    expect(seatPerf(g(card(4, '洗脑师', 2), log(8), log(9), log(10), log(6, 3, [3])), 3).cerenovusExec).toBe(true)
    expect(seatPerf(g(card(4, '洗脑师', 2), log(8), log(9), log(10), log(4, 1, [1, 3]), vote(1, [1, 2, 3, 5, 6]), log(6, 3, [3])), 3).cerenovusExec).toBeUndefined()
    // 祖母：和 7号同一晚死了；只有自己死的不算
    expect(seatPerf(g(card(2, '祖母'), log(8), log(9), log(10), log(11), log(6, 7, [7]), log(6, 2, [2])), 1).grandmaPair).toBe(true)
    expect(seatPerf(g(card(2, '祖母'), log(8), log(9), log(10), log(11), log(6, 2, [2])), 1).grandmaPair).toBeUndefined()
    // 帽匠：夜里死了，当晚 3号换了角色
    expect(seatPerf(g(card(5, '帽匠', 1), log(8), log(9), log(10), log(11), log(6, 5, [5]), card(3, '僧侣')), 4).hatterSwap).toBe(true)
    expect(seatPerf(g(card(5, '帽匠', 1), log(8), log(9), log(10), log(11), log(6, 5, [5])), 4).hatterSwap).toBeUndefined()
    // 替罪羊：今天没人提名我，白天死了；被提名过的不算
    expect(seatPerf(g(card(8, '替罪羊', 4), log(8), log(9), log(10), log(4, 1, [1, 3]), vote(1, [1, 2, 3, 4, 5]), log(6, 8, [8])), 7).scapegoatExec).toBe(true)
    expect(seatPerf(g(card(8, '替罪羊', 4), log(8), log(9), log(10), log(4, 1, [1, 8]), vote(1, [1]), log(6, 8, [8])), 7).scapegoatExec).toBeUndefined()
  })
  it('角色专属（第六批）：哈迪寂亚、工程师、亡骨魔、月之子、交际花、黑帮', () => {
    const card = (seat: number, name: string, team = 0) => { const e = log(0, seat, [], [name]); e.playerTeams = [team]; return e }
    const g = (...l: ReturnType<typeof log>[]) => ({ ...game, allLogs: l })
    expect(seatPerf(g(card(6, '哈迪寂亚', 3), log(8), log(9), log(10), log(11), log(6, 1, [1]), log(6, 2, [2]), log(6, 3, [3])), 5).hadikhiaBurst).toBe(true)
    // 工程师：6号小恶魔换成了珀；换成同一张牌、别人变成恶魔的不算
    expect(seatPerf(g(card(2, '工程师'), card(6, '小恶魔', 3), log(8), log(9), card(6, '珀', 3)), 1).engineerDemon).toBe(true)
    expect(seatPerf(g(card(2, '工程师'), card(6, '小恶魔', 3), log(8), log(9), card(6, '小恶魔', 3)), 1).engineerDemon).toBeUndefined()
    expect(seatPerf(g(card(2, '工程师'), card(6, '小恶魔', 3), log(8), log(9), card(4, '小恶魔', 3)), 1).engineerDemon).toBeUndefined()
    // 亡骨魔：4号投毒者（爪牙）夜里死了
    expect(seatPerf(g(card(6, '亡骨魔', 3), log(8), log(9), log(10), log(11), log(6, 4, [4])), 5).vigorMinion).toBe(true)
    expect(seatPerf(g(card(6, '亡骨魔', 3), log(8), log(9), log(10), log(11), log(6, 1, [1])), 5).vigorMinion).toBeUndefined()
    // 月之子：白天被处决，当晚 7号（善良）死了；第二晚才死的不算
    const roles = board.map((name, i) => ({ name, team: teams[i], evil: teams[i] === 'minion' || teams[i] === 'demon' }))
    const moon = [card(5, '月之子', 1), log(8), log(9), log(10), log(4, 1, [1, 5]), vote(1, [1, 2, 3, 4, 6]), log(6, 5, [5]), log(11)]
    expect(seatPerf(g(...moon, log(6, 7, [7])), 4, roles).moonchildCurse).toBe(true)
    expect(seatPerf(g(...moon, log(10), log(11), log(6, 7, [7])), 4, roles).moonchildCurse).toBeUndefined()
    expect(seatPerf(g(card(2, '交际花', 4), log(8), log(9), log(10), log(11), log(6, 7, [7]), log(6, 2, [2])), 1).harlotPair).toBe(true)
    // 黑帮（2号）：白天 1号（邻座）死了；3号死了以后 4号就是邻座；隔着活人的不算
    expect(seatPerf(g(card(2, '黑帮', 4), log(8), log(9), log(10), log(6, 1, [1])), 1).gangsterKill).toBe(true)
    expect(seatPerf(g(card(2, '黑帮', 4), log(8), log(9), log(6, 3, [3]), log(10), log(6, 4, [4])), 1).gangsterKill).toBe(true)
    expect(seatPerf(g(card(2, '黑帮', 4), log(8), log(9), log(10), log(6, 4, [4])), 1).gangsterKill).toBeUndefined()
  })
  it('角色专属（第七批）：票数过半却没死（和平主义者、魔鬼代言人、法官、痢蛭、弄臣、僵怖）、灵言师', () => {
    const card = (seat: number, name: string, team = 0) => { const e = log(0, seat, [], [name]); e.playerTeams = [team]; return e }
    const g = (...l: ReturnType<typeof log>[]) => ({ ...game, allLogs: l })
    const roles = board.map((name, i) => ({ name, team: teams[i], evil: teams[i] === 'minion' || teams[i] === 'demon' }))
    // 8 人要 4 票：1号提名 7号（善良），5 票，天黑了 7号也没死
    const saved = (who: string, seat: number, nominee = 7) => [card(seat, who), log(8), log(9), log(10), log(4, 1, [1, nominee]), vote(1, [1, 2, 3, 4, 5]), log(11)]
    expect(seatPerf(g(...saved('和平主义者', 2)), 1, roles).pacifistSave).toBe(true)
    // 上台的是邪恶的不算和平主义者
    expect(seatPerf(g(...saved('和平主义者', 2, 4)), 1, roles).pacifistSave).toBeUndefined()
    expect(seatPerf(g(...saved('魔鬼代言人', 4)), 3, roles).advocateSave).toBe(true)
    expect(seatPerf(g(...saved('法官', 8)), 7, roles).judgeCall).toBe(true)
    // 被处决了的不算
    expect(seatPerf(g(card(2, '和平主义者'), log(8), log(9), log(10), log(4, 1, [1, 7]), vote(1, [1, 2, 3, 4, 5]), log(6, 7, [7])), 1, roles).pacifistSave).toBeUndefined()
    // 票数没过半（平票、不够票）不算
    expect(seatPerf(g(card(4, '魔鬼代言人', 2), log(8), log(9), log(10), log(4, 1, [1, 7]), vote(1, [1, 2]), log(11)), 3, roles).advocateSave).toBeUndefined()
    // 法官：票数没过半也处决了
    expect(seatPerf(g(card(8, '法官', 4), log(8), log(9), log(10), log(4, 1, [1, 7]), vote(1, [1, 2]), log(6, 7, [7])), 7, roles).judgeCall).toBe(true)
    // 我票数过半却没死
    expect(seatPerf(g(...saved('痢蛭', 6, 6)), 5, roles).lleechSurvive).toBe(true)
    expect(seatPerf(g(...saved('弄臣', 7, 7)), 6, roles).foolSurvive).toBe(true)
    expect(seatPerf(g(...saved('僵怖', 6, 6)), 5, roles).zombuulSurvive).toBe(true)
    // 灵言师：别人挂上了邪恶标记；开局前挂的不算
    const evil = (seat: number) => ({ ...log(1, seat), message: '邪恶' })
    expect(seatPerf(g(card(4, '灵言师', 2), log(8), log(9), evil(3)), 3).mezTurn).toBe(true)
    expect(seatPerf(g(card(4, '灵言师', 2), evil(3), log(8), log(9)), 3).mezTurn).toBeUndefined()
  })
  it('角色专属（第八批）：无神论者、巫毒师、鹰身女妖、牙噶巴卜、侏儒', () => {
    const card = (seat: number, name: string, team = 0) => { const e = log(0, seat, [], [name]); e.playerTeams = [team]; return e }
    const g = (...l: ReturnType<typeof log>[]) => ({ ...game, allLogs: l })
    // 无神论者：1号提名说书人，5 票过半；票不够不算
    expect(seatPerf(g(card(2, '无神论者'), log(8), log(9), log(10), log(4, 1, [1]), vote(1, [1, 2, 3, 4, 5]), log(11)), 1).atheistExec).toBe(true)
    expect(seatPerf(g(card(2, '无神论者'), log(8), log(9), log(10), log(4, 1, [1]), vote(1, [1, 2]), log(11)), 1).atheistExec).toBeUndefined()
    // 4号投毒者被处决：2号间谍、6号小恶魔都投了（被队友卖了；6号投了队友，挥泪斩马谡）；只有一个邪恶投票不算
    // 阵营按结束时的真实身份（roles）认：2号间谍、4号投毒者、6号小恶魔是邪恶
    const roles = board.map((name, i) => ({ name: i === 1 ? '间谍' : name, team: i === 1 ? 'minion' : teams[i], evil: [1, 3, 5].includes(i) }))
    const sold = (voters: number[]) => ({ ...game, allLogs: [log(8), log(9), log(10), log(4, 1, [1, 4]), vote(1, voters), log(6, 4, [4])] })
    expect(seatPerf(sold([1, 2, 3, 6]), 3, roles).soldOut).toBe(true)
    expect(seatPerf(sold([1, 2, 3, 6]), 5, roles).votedMinion).toBe(true)
    expect(seatPerf(sold([1, 3, 5, 6]), 3, roles).soldOut).toBeUndefined()
    expect(seatPerf(sold([1, 2, 3, 6]), 0, roles).votedMinion).toBeUndefined()
    // 死后复仇：3号提名 1号处决了；第二天 1号用死人票投 3号，3号被处决；投的不是提名过他的人不算
    const revenge = (nominee: number) => g(log(8), log(9), log(10), log(4, 3, [3, 1]), vote(3, [2, 3, 4, 5, 6]), log(6, 1, [1]), log(11), log(10), log(4, 2, [2, nominee]), vote(2, [1, 2, 4, 5]), log(6, nominee, [nominee]))
    expect(seatPerf(revenge(3), 0).deadRevenge).toBe(true)
    expect(seatPerf(revenge(7), 0).deadRevenge).toBeUndefined()
    // 说书人票数过半（说书人成就“无辜的上帝”用）：没有无神论者的局记下；有无神论者在场、票不够都不算
    expect(seatPerf(g(card(2, '小恶魔', 3), log(8), log(9), log(10), log(4, 1, [1]), vote(1, [1, 2, 3, 4, 5]), log(11)), 2).godExec).toBe(true)
    expect(seatPerf(g(card(3, '无神论者'), card(2, '小恶魔', 3), log(8), log(9), log(10), log(4, 1, [1]), vote(1, [1, 2, 3, 4, 5]), log(11)), 2).godExec).toBeUndefined()
    expect(seatPerf(g(card(2, '小恶魔', 3), log(8), log(9), log(10), log(4, 1, [1]), vote(1, [1, 2]), log(11)), 2).godExec).toBeUndefined()
    // 巫毒师（8号）：1、3号死了，只有他们和我投票处决了 7号；有活人投票的不算
    const vd = [card(8, '巫毒师', 4), log(8), log(9), log(6, 1, [1]), log(6, 3, [3]), log(10), log(4, 2, [2, 7])]
    expect(seatPerf(g(...vd, vote(2, [1, 3, 8]), log(6, 7, [7])), 7).voudonExec).toBe(true)
    expect(seatPerf(g(...vd, vote(2, [1, 2, 3]), log(6, 7, [7])), 7).voudonExec).toBeUndefined()
    expect(seatPerf(g(card(4, '鹰身女妖', 2), log(8), log(9), log(10), log(6, 3, [3])), 3).harpyExec).toBe(true)
    expect(seatPerf(g(card(6, '牙噶巴卜', 3), log(8), log(9), log(10), log(11), log(6, 1, [1]), log(6, 2, [2]), log(6, 3, [3])), 5).yaggaBurst).toBe(true)
    // 侏儒：3号提名 5号，投票前 3号死了；投完票才死的不算
    expect(seatPerf(g(card(8, '侏儒', 4), log(8), log(9), log(10), log(4, 3, [3, 5]), log(6, 3, [3])), 7).gnomeKill).toBe(true)
    expect(seatPerf(g(card(8, '侏儒', 4), log(8), log(9), log(10), log(4, 3, [3, 5]), vote(3, [3]), log(6, 3, [3])), 7).gnomeKill).toBeUndefined()
  })
  it('被队友投死；只剩 4 人时提名恶魔；每天第一个提名', () => {
    const roles = board.map((name, i) => ({ name, evil: i === 3 || i === 5, team: teams[i] }))
    // 第一天 8号被 1、2、3（善良）和 4、6（邪恶）投死：善良的占多数
    expect(seatPerf(game, 7, roles).executedByTeam).toBe(true)
    // 6号是邪恶，不算
    expect(seatPerf(game, 5, roles).executedByTeam).toBeUndefined()
    // 全票打飞：8 个人都投了，包括 8号自己（1号死了，交了死人票）；有人没投不算
    const day1 = (voters: number[]) => ({ ...game, allLogs: [log(9), log(6, 1, [1]), log(10), log(4, 3, [3, 8]), vote(3, voters), log(6, 8, [8])] })
    expect(seatPerf(day1([1, 2, 3, 4, 5, 6, 7, 8]), 7).unanimousOut).toBe(true)
    expect(seatPerf(day1([1, 2, 3, 4, 5, 6, 7]), 7).unanimousOut).toBeUndefined()
    expect(seatPerf(game, 7).unanimousOut).toBeUndefined()
    // 第三天只剩 4 人，2号提名 6号小恶魔被处决
    expect(seatPerf(game, 1)).toMatchObject({ clutchDemon: 1, firstNoms: 2, nomDays: 3, nomsTotal: 3 })
    expect(seatPerf(game, 2)).toMatchObject({ firstNoms: 1 })
  })
  it('善良阵营只剩我活着；提名的人被处决几次', () => {
    const roles = board.map((name, i) => ({ name, evil: i === 3 || i === 5, team: teams[i] }))
    // 最后活着的：2号（善良）、4号投毒者、6号小恶魔
    const g = { ...game, playersIsAlive: [false, true, false, true, false, true, false, false] }
    expect(seatPerf(g, 1, roles).soleGood).toBe(true)
    expect(seatPerf(g, 3, roles).soleGood).toBeUndefined()
    // 3号也活着就不算
    expect(seatPerf({ ...g, playersIsAlive: [false, true, true, true, false, true, false, false] }, 1, roles).soleGood).toBeUndefined()
    // 没有阵营信息不算
    expect(seatPerf(g, 1).soleGood).toBeUndefined()
    // 3号提名 8号被处决
    expect(seatPerf(game, 2).nomExecuted).toBe(1)
  })
  it('第一天处决恶魔、提名自己被处决、上了处决台没被处决', () => {
    // 第一天：1号提名 6号小恶魔，5 票处决
    const day1 = { ...game, allLogs: [log(9), log(10), log(4, 1, [1, 6]), vote(1, [1, 2, 3, 4, 5]), log(6, 6, [6])] }
    expect(seatPerf(day1, 2)).toMatchObject({ demonDay1: true })
    expect(seatPerf(day1, 0)).toMatchObject({ demonDay1: true, calledDemon: 1 })
    // 第二天才处决恶魔不算
    expect(seatPerf(game, 2).demonDay1).toBeUndefined()
    // 3号提名自己，4 票处决
    const self = { ...game, allLogs: [log(9), log(10), log(4, 3, [3, 3]), vote(3, [1, 2, 3, 4]), log(6, 3, [3])] }
    expect(seatPerf(self, 2)).toMatchObject({ selfNomExecuted: 1, death: 'executed' })
    // 2号先 4 票上台，3号也 4 票平票（两个都下台），谁也没被处决：2号上过台算刀下留人，3号没单独上过台不算；1号 3 票不够
    const tie = { ...game, allLogs: [log(9), log(10), log(4, 1, [1, 2]), vote(1, [4, 5, 6, 7]), log(4, 1, [1, 3]), vote(1, [4, 5, 6, 8]), log(4, 2, [2, 1]), vote(2, [3, 4, 5]), log(11)] }
    expect(seatPerf(tie, 1)).toMatchObject({ blockSaved: 1 })
    expect(seatPerf(tie, 2).blockSaved).toBeUndefined()
    expect(seatPerf(tie, 0).blockSaved).toBeUndefined()
    // 2号 4 票、后面 3号 5 票被处决：2号刀下留人，3号不算；记录到白天结束也一样算
    const beaten = { ...game, allLogs: [log(9), log(10), log(4, 1, [1, 2]), vote(1, [4, 5, 6, 7]), log(4, 1, [1, 3]), vote(1, [4, 5, 6, 7, 8]), log(6, 3, [3])] }
    expect(seatPerf(beaten, 1)).toMatchObject({ blockSaved: 1 })
    expect(seatPerf(beaten, 2).blockSaved).toBeUndefined()
  })
  it('夜里死的、被处决的', () => {
    expect(seatPerf(game, 0)).toMatchObject({ votes: 2, votedOut: 2, votedDemon: 1, death: 'night', deathDay: 2 })
    expect(seatPerf(game, 7)).toMatchObject({ nominated: 1, death: 'executed', deathDay: 1 })
    expect(seatPerf(game, 5)).toMatchObject({ votes: 2, votedOut: 2, votedDemon: 0, death: 'executed', deathDay: 3 })
  })
  it('白天别的原因死（没人提名）不算处决；复活后不算死', () => {
    const g = { ...game, allLogs: [log(9), log(10), log(6, 4, [4]), log(11), log(6, 2, [2]), log(12, 2, [2])] }
    expect(seatPerf(g, 3)).toMatchObject({ death: 'day', deathDay: 1 })
    expect(seatPerf(g, 1).death).toBeUndefined()
  })
  it('恶魔看 roles 里的真实身份（拿着别的牌的也认）', () => {
    const roles = board.map((name, i) => ({ name, evil: i === 3 || i === 5, team: i === 7 ? 'demon' : teams[i] }))
    // 8号的牌是僧侣，但真实身份算恶魔：第一天投 8号 的 1、2、3、4、6 号都算投出了恶魔
    expect(seatPerf(game, 2, roles).votedDemon).toBe(1)
  })
  it('角色专属（第五批）：F4 酒鬼、共情者、送葬者、水手、男爵、奥赫、怪咖、乞丐、戏法师', () => {
    const card = (seat: number, name: string, team = 0) => { const e = log(0, seat, [], [name]); e.playerTeams = [team]; return e }
    const g = (...l: ReturnType<typeof log>[]) => ({ ...game, allLogs: l })
    // 1号拿着洗衣妇的牌，其实是酒鬼
    expect(seatPerf(g(card(1, '洗衣妇'), log(8), log(9)), 0, [{ name: '酒鬼', evil: false }]).f4Drunk).toBe(true)
    expect(seatPerf(g(card(1, '洗衣妇'), log(8), log(9)), 0, [{ name: '洗衣妇', evil: false }]).f4Drunk).toBeUndefined()
    expect(seatPerf(g(card(1, '共情者'), log(8), log(9)), 0, [{ name: '酒鬼', evil: false }]).f4Drunk).toBeUndefined()
    // 3号共情者，开局两边是爪牙、恶魔
    expect(seatPerf(g(card(2, '投毒者', 2), card(3, '共情者'), card(4, '小恶魔', 3), log(8), log(9)), 2).empathFlanked).toBe(true)
    expect(seatPerf(g(card(2, '洗衣妇'), card(3, '共情者'), card(4, '小恶魔', 3), log(8), log(9)), 2).empathFlanked).toBeUndefined()
    // 7号送葬者：6号恶魔被处决，送葬者还活着
    expect(seatPerf(g(card(7, '送葬者'), log(8), log(9), log(10), log(4, 1, [1, 6]), vote(1, [1, 2, 3, 4, 5]), log(6, 6, [6])), 6).undertakerDemon).toBe(true)
    // 2号水手：票数过半却没死
    expect(seatPerf(g(card(2, '水手'), log(8), log(9), log(10), log(4, 1, [1, 2]), vote(1, [1, 3, 4, 5, 6]), log(11)), 1).sailorSurvive).toBe(true)
    // 4号男爵：5号外来者被处决
    expect(seatPerf(g(card(4, '男爵', 2), log(8), log(9), log(10), log(4, 1, [1, 5]), vote(1, [1, 2, 3, 4, 6]), log(6, 5, [5])), 3).baronOutsider).toBe(true)
    // 6号奥赫第二晚猜“洗衣妇”1号死，第三晚猜“厨师”（3号共情者不是）说书人另杀了 3号；天亮后第一次提名前才点死的也算；只猜了一晚的不算
    const said3 = (seat: number, message: string) => { const e = log(3, seat); e.message = message; return e }
    const ojo = (...l: ReturnType<typeof log>[]) => seatPerf(g(card(6, '奥赫', 3), log(8), log(9), log(10), log(11), ...l), 5).ojoHit
    expect(ojo(said3(6, '选了 洗衣妇'), log(6, 1, [1]), log(10), log(11), said3(6, 'Chose Empath'), log(10), log(6, 3, [3]))).toBe(true)
    expect(ojo(said3(6, '选了 洗衣妇'), log(6, 1, [1]), log(10), log(11), said3(6, '选了 厨师'), log(6, 3, [3]))).toBeUndefined()
    expect(ojo(said3(6, '选了 洗衣妇'), log(6, 1, [1]), log(10), log(11), said3(6, '选了 共情者'), log(10), log(4, 2, [2, 5]), log(6, 3, [3]))).toBeUndefined()
    expect(ojo(said3(6, '选了 洗衣妇'), log(6, 1, [1]))).toBeUndefined()
    // 2号怪咖：被提名流放，当天没死；被流放了不算
    expect(seatPerf(g(card(2, '怪咖', 4), log(8), log(9), log(10), log(4, 1, [1, 2]), vote(1, [1]), log(11)), 1).deviantSafe).toBe(true)
    expect(seatPerf(g(card(2, '怪咖', 4), log(8), log(9), log(10), log(4, 1, [1, 2]), vote(1, [1, 3, 4, 5, 6]), log(6, 2, [2])), 1).deviantSafe).toBeUndefined()
    // 真的流放记录（exile）：被提名流放、当天没死也算
    const exileNom = (by: number, who: number) => Object.assign(log(4, by, [by, who]), { exile: true })
    expect(seatPerf(g(card(2, '怪咖', 4), log(8), log(9), log(10), exileNom(1, 2), vote(1, [1]), log(11)), 1).deviantSafe).toBe(true)
    // 2号乞丐投了票
    expect(seatPerf(g(card(2, '乞丐', 4), log(8), log(9), log(10), log(4, 1, [1, 5]), vote(1, [2])), 1).beggarVote).toBe(true)
    // 2号戏法师：白天结束游戏，那天没有处决，恶魔活着；那天处决了人、恶魔死了都不算
    expect(seatPerf(g(card(2, '戏法师'), log(8), log(9), log(10)), 1).alsaahirCall).toBe(true)
    expect(seatPerf(g(card(2, '戏法师'), log(8), log(9), log(10), log(4, 1, [1, 5]), vote(1, [1, 2, 3, 4, 6]), log(6, 5, [5])), 1).alsaahirCall).toBeUndefined()
    expect(seatPerf(g(card(2, '戏法师'), log(8), log(9), log(10), log(6, 6, [6])), 1).alsaahirCall).toBeUndefined()
    expect(seatPerf(g(card(2, '戏法师'), log(8), log(9), log(10), log(11)), 1).alsaahirCall).toBeUndefined()
  })
  it('角色专属（靠标记的）：僧侣、旅店老板、驱魔人、占卜师、侍臣、食人族、村夫、管家、恐惧之灵、镜像双子', () => {
    const card = (seat: number, name: string, team = 0) => { const e = log(0, seat, [], [name]); e.playerTeams = [team]; return e }
    const mark = (who: number, from: string, effect: string) => { const e = log(1, who); e.source = from; e.message = effect; return e }
    const g = (...l: ReturnType<typeof log>[]) => ({ ...game, allLogs: l })
    // 8号僧侣第二晚守护 1号，正好是 6号小恶魔那晚在手机上选的人，1号没死（正中下怀）
    const kill = (...seats: number[]) => log(3, 6, seats)
    const held = (text: string) => { const e = log(3, 6); e.message = text; return e }
    expect(seatPerf(g(card(8, '僧侣'), log(8), log(9), log(10), log(11), mark(1, '僧侣', '受保护'), kill(1), log(10)), 7).monkBlock).toBe(true)
    expect(seatPerf(g(card(8, 'Monk'), log(8), log(9), log(10), log(11), kill(1), mark(1, 'Monk', 'Safe'), log(10)), 7).monkBlock).toBe(true)
    // 恶魔选的是别人、没出手（珀憋刀）、第一晚、守护的人还是死了，都不算
    expect(seatPerf(g(card(8, '僧侣'), log(8), log(9), log(10), log(11), mark(1, '僧侣', '受保护'), kill(2), log(10)), 7).monkBlock).toBeUndefined()
    expect(seatPerf(g(card(8, '僧侣'), log(8), log(9), log(10), log(11), mark(1, '僧侣', '受保护'), held('这次不发动'), log(10)), 7).monkBlock).toBeUndefined()
    expect(seatPerf(g(card(8, '僧侣'), log(8), log(9), mark(1, '僧侣', '受保护'), kill(1), log(10)), 7).monkBlock).toBeUndefined()
    expect(seatPerf(g(card(8, '僧侣'), log(8), log(9), log(10), log(11), mark(1, '僧侣', '受保护'), kill(1), log(10), log(6, 1, [1])), 7).monkBlock).toBeUndefined()
    // 命不该绝：第二晚起恶魔选了 1号，1号没死；第一晚、死了、普卡选的都不算
    expect(seatPerf(g(log(8), log(9), log(10), log(11), kill(1), log(10)), 0).dodgedDemon).toBe(1)
    expect(seatPerf(g(log(8), log(9), kill(1), log(10)), 0).dodgedDemon).toBeUndefined()
    expect(seatPerf(g(log(8), log(9), log(10), log(11), kill(1), log(6, 1, [1]), log(10)), 0).dodgedDemon).toBeUndefined()
    expect(seatPerf(g(card(6, '普卡', 3), log(8), log(9), log(10), log(11), kill(1), log(10)), 0).dodgedDemon).toBeUndefined()
    expect(seatPerf(g(log(8), log(9), log(10), log(11), kill(1), log(10)), 1).dodgedDemon).toBeUndefined()
    // 九命猫：第二、三晚都被恶魔选中，都活了下来
    expect(seatPerf(g(log(8), log(9), log(10), log(11), kill(1), log(10), log(11), kill(1), log(10)), 0).dodgedDemon).toBe(2)
    // 一眼看穿：占卜师第一晚验到了 6号恶魔；第二晚才验到不算
    expect(seatPerf(g(card(2, '占卜师'), log(8), log(9), log(3, 2, [6, 3])), 1).ftFirstDemon).toBe(true)
    expect(seatPerf(g(card(2, '占卜师'), log(8), log(9), log(10), log(11), log(3, 2, [6, 3])), 1).ftFirstDemon).toBeUndefined()
    // 恶魔点了“这次不发动”（珀憋刀）的那晚是平安夜，不算旅店老板保护出来的（2026-12-13）
    expect(seatPerf(g(card(8, '旅店老板'), log(8), log(9), log(10), log(11), mark(1, '旅店老板', '受保护'), held('这次不发动'), log(10)), 7).innkeeperSave).toBeUndefined()
    expect(seatPerf(g(card(8, 'Innkeeper'), log(8), log(9), log(10), log(11), mark(1, 'Innkeeper', 'Safe'), held('Not this time'), log(10)), 7).innkeeperSave).toBeUndefined()
    // 别的晚上憋刀不影响
    expect(seatPerf(g(card(8, '旅店老板'), log(8), log(9), held('这次不发动'), log(10), log(11), mark(1, '旅店老板', '受保护'), log(10)), 7).innkeeperSave).toBe(true)
    // 旅店老板放的醉酒不算保护
    expect(seatPerf(g(card(8, '旅店老板'), log(8), log(9), log(10), log(11), mark(1, '旅店老板', '受保护'), log(10)), 7).innkeeperSave).toBe(true)
    expect(seatPerf(g(card(8, '旅店老板'), log(8), log(9), log(10), log(11), mark(1, '旅店老板', '醉酒'), log(10)), 7).innkeeperSave).toBeUndefined()
    // 驱魔人选中了 6号恶魔
    expect(seatPerf(g(card(8, '驱魔人'), log(8), log(9), log(10), log(11), mark(6, '驱魔人', '被选择'), log(10)), 7).exorcistSave).toBe(true)
    expect(seatPerf(g(card(8, '驱魔人'), log(8), log(9), log(10), log(11), mark(1, '驱魔人', '被选择'), log(10)), 7).exorcistSave).toBeUndefined()
    // 2号占卜师的红鲱鱼 5号被处决
    expect(seatPerf(g(card(2, '占卜师'), log(8), log(9), mark(5, '占卜师', '红鲱鱼'), log(10), log(4, 1, [1, 5]), vote(1, [1, 2, 3, 4, 6]), log(6, 5, [5])), 1).redHerringExec).toBe(true)
    expect(seatPerf(g(card(2, '占卜师'), log(8), log(9), mark(7, '占卜师', '红鲱鱼'), log(10), log(4, 1, [1, 5]), vote(1, [1, 2, 3, 4, 6]), log(6, 5, [5])), 1).redHerringExec).toBeUndefined()
    // 开局就放好的红鲱鱼也算
    expect(seatPerf(g(card(2, '占卜师'), mark(5, '占卜师', '红鲱鱼'), log(8), log(9), log(10), log(4, 1, [1, 5]), vote(1, [1, 2, 3, 4, 6]), log(6, 5, [5])), 1).redHerringExec).toBe(true)
    // 占卜师一晚同时验了 6号恶魔和 5号红鲱鱼：记录里存了选的座位；以前的记录只有文字（附言里的座位不算）
    const said = (seat: number, message: string, picks: number[] = []) => { const e = log(3, seat, picks); e.message = message; return e }
    const ft = (...l: ReturnType<typeof log>[]) => seatPerf(g(card(2, '占卜师'), mark(5, '占卜师', '红鲱鱼'), log(8), log(9), ...l), 1).ftDemonHerring
    expect(ft(said(2, '选了 6号（小明）、5号', [6, 5]))).toBe(true)
    expect(ft(said(2, '选了 6号、5号'))).toBe(true)
    expect(ft(said(2, 'Chose #5, #6'))).toBe(true)
    expect(ft(said(2, '选了 6号、3号', [6, 3]))).toBeUndefined()
    expect(ft(said(2, '选了 6号、3号，附言：5号是红鲱鱼吧'))).toBeUndefined()
    // 别人选的、白天发的不算
    expect(ft(said(3, '选了 6号、5号', [6, 5]))).toBeUndefined()
    expect(ft(log(10), said(2, '选了 6号、5号', [6, 5]))).toBeUndefined()
    // 侍臣灌醉 4号爪牙；食人族、村夫自己被放上中毒、醉酒
    expect(seatPerf(g(card(1, '侍臣'), log(8), log(9), mark(4, '侍臣', '醉酒 3')), 0).courtierEvil).toBe(true)
    expect(seatPerf(g(card(1, '侍臣'), log(8), log(9), mark(3, '侍臣', '醉酒 3')), 0).courtierEvil).toBeUndefined()
    expect(seatPerf(g(card(1, '食人族'), log(8), log(9), mark(1, '食人族', '中毒')), 0).cannibalPoisoned).toBe(true)
    expect(seatPerf(g(card(1, '村夫'), log(8), log(9), mark(1, '村夫', '醉酒')), 0).idiotDrunk).toBe(true)
    expect(seatPerf(g(card(1, '村夫'), log(8), log(9), mark(2, '村夫', '醉酒')), 0).idiotDrunk).toBeUndefined()
    // 5号管家，主人 1号：一起举手 3 次；主人有一次没举手就只有 2 次
    const noms = (voters3: number[]) => [log(4, 2, [2, 3]), vote(2, [1, 5]), log(4, 2, [2, 4]), vote(2, [1, 5]), log(4, 2, [2, 6]), vote(2, voters3)]
    expect(seatPerf(g(card(5, '管家', 1), log(8), log(9), mark(1, '管家', '主人'), log(10), ...noms([1, 5])), 4).butlerFollow).toBe(true)
    expect(seatPerf(g(card(5, '管家', 1), log(8), log(9), mark(1, '管家', '主人'), log(10), ...noms([5])), 4).butlerFollow).toBeUndefined()
    // 4号恐惧之灵最后选的是 3号：处决 3号算，处决先前选的 1号不算
    const fear = (dead: number) => g(card(4, '恐惧之灵', 2), log(8), log(9), mark(1, '恐惧之灵', '恐惧'), log(10), log(11), mark(dead === 1 ? 1 : 3, '恐惧之灵', '恐惧'), mark(3, '恐惧之灵', '恐惧'), log(10), log(4, 2, [2, dead]), vote(2, [1, 2, 5, 6, 7]), log(6, dead, [dead]))
    expect(seatPerf(fear(3), 3).fearExec).toBe(true)
    expect(seatPerf(fear(1), 3).fearExec).toBeUndefined()
    // 4号镜像双子，善良双子 1号被处决
    const twin = g(card(4, '镜像双子', 2), log(8), log(9), mark(1, '镜像双子', '双子'), log(10), log(4, 2, [2, 1]), vote(2, [2, 3, 5, 6, 7]), log(6, 1, [1]))
    expect(seatPerf(twin, 3, board.map((name, i) => ({ name, evil: i === 3 || i === 5 }))).twinExec).toBe(true)
    // 精简的复盘留着标记是哪个角色放的
    const slim = slimFinal({ winner: 'good', results: [], roles: [], game: twin } as unknown as FinalInfo)
    expect(seatPerf(slim.game, 3, board.map((name, i) => ({ name, evil: i === 3 || i === 5 }))).twinExec).toBe(true)
  })
  it('角色专属（第六批）：城镇公告员、卖花女孩、赏金猎人、造谣者、刺客、笑匠、普卡、传教士、投毒者、心上人、集骨者', () => {
    const card = (seat: number, name: string, team = 0) => { const e = log(0, seat, [], [name]); e.playerTeams = [team]; return e }
    const mark = (who: number, from: string, effect: string) => { const e = log(1, who); e.source = from; e.message = effect; return e }
    const g = (...l: ReturnType<typeof log>[]) => ({ ...game, allLogs: l })
    // 1号城镇公告员：4号爪牙提名
    expect(seatPerf(g(card(1, '城镇公告员'), log(8), log(9), log(10), log(4, 4, [4, 2])), 0).crierMinion).toBe(true)
    expect(seatPerf(g(card(1, '城镇公告员'), log(8), log(9), log(10), log(4, 3, [3, 2])), 0).crierMinion).toBeUndefined()
    // 公告员已经死了，夜里收不到
    expect(seatPerf(g(card(1, '城镇公告员'), log(8), log(9), log(6, 1, [1]), log(10), log(4, 4, [4, 2])), 0).crierMinion).toBeUndefined()
    // 1号卖花女孩：6号恶魔举手
    expect(seatPerf(g(card(1, '卖花女孩'), log(8), log(9), log(10), log(4, 3, [3, 2]), vote(3, [3, 6])), 0).flowergirlDemon).toBe(true)
    expect(seatPerf(g(card(1, '卖花女孩'), log(8), log(9), log(10), log(4, 3, [3, 2]), vote(3, [3])), 0).flowergirlDemon).toBeUndefined()
    // 1号赏金猎人：邪恶的镇民 3号被处决
    const bounty = g(card(1, '赏金猎人'), log(8), log(9), log(10), log(4, 2, [2, 3]), vote(2, [2, 4, 5, 6, 7]), log(6, 3, [3]))
    expect(seatPerf(bounty, 0, board.map((name, i) => ({ name, evil: i === 2 || i === 3 || i === 5, team: teams[i] }))).bountyEvil).toBe(true)
    expect(seatPerf(bounty, 0, board.map((name, i) => ({ name, evil: i === 3 || i === 5, team: teams[i] }))).bountyEvil).toBeUndefined()
    // 造谣者、刺客：一晚死了两个
    expect(seatPerf(g(card(1, '造谣者'), log(8), log(9), log(10), log(11), log(6, 2, [2]), log(6, 3, [3])), 0).gossipDouble).toBe(true)
    expect(seatPerf(g(card(4, '刺客', 2), log(8), log(9), log(10), log(11), log(6, 2, [2]), log(6, 3, [3])), 3).assassinDouble).toBe(true)
    // 笑匠：夜里有人换了角色，白天换的不算
    expect(seatPerf(g(card(1, '笑匠', 4), log(8), log(9), log(10), log(11), card(3, '僧侣')), 0).cacklejackSwap).toBe(true)
    expect(seatPerf(g(card(1, '笑匠', 4), log(8), log(9), log(10), card(3, '僧侣')), 0).cacklejackSwap).toBeUndefined()
    // 6号普卡：第二、三、四晚都有人死（第四晚是天亮后点的）；中间平安夜就不算
    const pukka = (mid: ReturnType<typeof log>[]) => g(card(6, '普卡', 3), log(8), log(9), log(10), log(11), log(6, 1, [1]), log(10), log(11), ...mid, log(10), log(11), log(10), log(6, 3, [3]))
    expect(seatPerf(pukka([log(6, 2, [2])]), 5).pukkaChain).toBe(true)
    expect(seatPerf(pukka([]), 5).pukkaChain).toBeUndefined()
    // 传教士选中 4号爪牙
    expect(seatPerf(g(card(1, '传教士'), log(8), log(9), mark(4, '传教士', '失去能力')), 0).preacherMinion).toBe(true)
    expect(seatPerf(g(card(1, '传教士'), log(8), log(9), mark(3, '传教士', '失去能力')), 0).preacherMinion).toBeUndefined()
    // 4号投毒者毒过 2号，2号被处决
    expect(seatPerf(g(card(4, '投毒者', 2), log(8), log(9), mark(2, '投毒者', '中毒'), log(10), log(4, 3, [3, 2]), vote(3, [1, 3, 5, 6, 7]), log(6, 2, [2])), 3, board.map((name, i) => ({ name, evil: i === 3 || i === 5 }))).poisonerExec).toBe(true)
    // 5号心上人死后，2号被放上心上人的醉酒；死前放的不算
    expect(seatPerf(g(card(5, '心上人', 1), log(8), log(9), log(10), log(11), log(6, 5, [5]), mark(2, '心上人', '醉酒')), 4).sweetheartDrunk).toBe(true)
    expect(seatPerf(g(card(5, '心上人', 1), log(8), log(9), mark(2, '心上人', '醉酒')), 4).sweetheartDrunk).toBeUndefined()
    // 集骨者给死了的 2号放标记
    expect(seatPerf(g(card(1, '集骨者', 4), log(8), log(9), log(10), log(11), log(6, 2, [2]), log(10), mark(2, '集骨者', '有能力')), 0).boneCollect).toBe(true)
    expect(seatPerf(g(card(1, '集骨者', 4), log(8), log(9), log(10), mark(2, '集骨者', '有能力')), 0).boneCollect).toBeUndefined()
  })
  it('角色专属（第七批）：半兽人、军团、主教、狂热者、士兵、守夜人、小精灵、瘟疫医生、诺-达鲺', () => {
    const card = (seat: number, name: string, team = 0) => { const e = log(0, seat, [], [name]); e.playerTeams = [team]; return e }
    const mark = (who: number, from: string, effect: string) => { const e = log(1, who); e.source = from; e.message = effect; return e }
    const g = (...l: ReturnType<typeof log>[]) => ({ ...game, allLogs: l })
    const evil = board.map((name, i) => ({ name, evil: i === 3 || i === 5 }))
    // 1号半兽人：夜里善良的 2号死了；死的是邪恶不算
    expect(seatPerf(g(card(1, '半兽人'), log(8), log(9), log(10), log(11), log(6, 2, [2])), 0, evil).lycanKill).toBe(true)
    expect(seatPerf(g(card(1, '半兽人'), log(8), log(9), log(10), log(11), log(6, 4, [4])), 0, evil).lycanKill).toBeUndefined()
    // 6号军团：2号票数过半，投票的全是邪恶（4、6号和挂了邪恶的 3、5号），当天没被处决
    const legionEvil = board.map((name, i) => ({ name, evil: [2, 3, 4, 5].includes(i) }))
    expect(seatPerf(g(card(6, '军团', 3), log(8), log(9), log(10), log(4, 3, [3, 2]), vote(3, [3, 4, 5, 6]), log(11)), 5, legionEvil).legionHold).toBe(true)
    expect(seatPerf(g(card(6, '军团', 3), log(8), log(9), log(10), log(4, 3, [3, 2]), vote(3, [1, 4, 5, 6]), log(11)), 5, legionEvil).legionHold).toBeUndefined()
    // 1号主教：说书人（21）提名 4号，4号被处决
    expect(seatPerf(g(card(1, '主教', 4), log(8), log(9), log(10), log(4, 21, [21, 4]), vote(21, [1, 2, 3, 5, 7]), log(6, 4, [4])), 0).bishopExec).toBe(true)
    expect(seatPerf(g(card(1, '主教', 4), log(8), log(9), log(10), log(4, 2, [2, 4]), vote(2, [1, 2, 3, 5, 7]), log(6, 4, [4])), 0).bishopExec).toBeUndefined()
    // 2号狂热者：投了 10 次票
    const many = Array.from({ length: 10 }, (_, i) => [log(4, 3, [3, (i % 6) + 4]), vote(3, [2, 3])]).flat()
    expect(seatPerf(g(card(2, '狂热者', 1), log(8), log(9), log(10), ...many), 1).zealotVotes).toBe(true)
    // 2号士兵：活到第 4 天；第 4 夜死了不算，第 4 天死了算
    const days = [log(8), log(9), log(10), log(11), log(10), log(11), log(10), log(11)]
    expect(seatPerf(g(card(2, '士兵'), ...days, log(10)), 1).soldierDay4).toBe(true)
    expect(seatPerf(g(card(2, '士兵'), ...days, log(6, 2, [2]), log(10)), 1).soldierDay4).toBeUndefined()
    expect(seatPerf(g(card(2, '士兵'), ...days, log(10), log(6, 2, [2])), 1).soldierDay4).toBe(true)
    // 守夜人用了能力；小精灵获得了能力
    expect(seatPerf(g(card(1, '守夜人'), log(8), log(9), log(10), log(11), mark(1, '守夜人', '失去能力')), 0).nightwatchUsed).toBe(true)
    expect(seatPerf(g(card(1, '小精灵'), log(8), log(9), mark(1, '小精灵', '获得能力')), 0).pixieGain).toBe(true)
    expect(seatPerf(g(card(1, '小精灵'), log(8), log(9), mark(3, '小精灵', '疯狂')), 0).pixieGain).toBeUndefined()
    // 5号瘟疫医生死后放了瘟疫医生的标记
    expect(seatPerf(g(card(5, '瘟疫医生', 1), log(8), log(9), log(10), log(11), log(6, 5, [5]), mark(4, '瘟疫医生', '说书人能力')), 4).plagueSpread).toBe(true)
    // 6号诺-达鲺：中毒的邻座 7号被处决
    expect(seatPerf(g(card(6, '诺-达鲺', 3), log(8), log(9), mark(7, '诺-达鲺', '中毒'), log(10), log(4, 2, [2, 7]), vote(2, [1, 2, 3, 5, 8]), log(6, 7, [7])), 5).nodashiiExec).toBe(true)
  })
  it('角色专属（第八批）：窃贼、官员、堤丰之首、神谕者、杂耍艺人、数学家、杂技演员、巫师、咖啡师', () => {
    const card = (seat: number, name: string, team = 0) => { const e = log(0, seat, [], [name]); e.playerTeams = [team]; return e }
    const mark = (who: number, from: string, effect: string) => { const e = log(1, who); e.source = from; e.message = effect; return e }
    const g = (...l: ReturnType<typeof log>[]) => ({ ...game, allLogs: l })
    const evil = board.map((name, i) => ({ name, evil: i === 3 || i === 5 }))
    // 1号窃贼：4 个人举手（够 8 人的一半），一张负票，只有 3 票
    const thief = (extra: string[]) => g(card(1, '窃贼', 4), log(8), log(9), log(10), log(4, 2, [2, 5]), log(5, 2, [2, 3, 4, 6, ...extra.map(() => 21)], ['占卜师', '共情者', '投毒者', '小恶魔', ...extra]))
    expect(seatPerf(thief(['负']), 0).thiefSteal).toBe(true)
    expect(seatPerf(thief([]), 0).thiefSteal).toBeUndefined()
    // 1号官员：2 个人举手加两张正票，5号被处决
    expect(seatPerf(g(card(1, '官员', 4), log(8), log(9), log(10), log(4, 2, [2, 5]), log(5, 2, [2, 3, 21, 21], ['占卜师', '共情者', '正', '正']), log(6, 5, [5])), 0).bureaucratExec).toBe(true)
    expect(seatPerf(g(card(1, '官员', 4), log(8), log(9), log(10), log(4, 2, [2, 5]), vote(2, [1, 2, 3, 4]), log(6, 5, [5])), 0).bureaucratExec).toBeUndefined()
    // 5号堤丰之首，两边 4、6号是爪牙，都被处决
    const typhon = (second: number) => g(card(4, '投毒者', 2), card(5, '堤丰之首', 3), card(6, '男爵', 2), log(8), log(9), log(10), log(4, 1, [1, 4]), vote(1, [1, 2, 3, 7, 8]), log(6, 4, [4]), log(11), log(10), log(4, 1, [1, second]), vote(1, [1, 2, 3, 7]), log(6, second, [second]))
    expect(seatPerf(typhon(6), 4).typhonSacrifice).toBe(true)
    expect(seatPerf(typhon(3), 4).typhonSacrifice).toBeUndefined()
    // 1号神谕者：4、6号邪恶都死了
    expect(seatPerf(g(card(1, '神谕者'), log(8), log(9), log(10), log(11), log(6, 4, [4]), log(10), log(11), log(6, 6, [6])), 0, evil).oracleDead).toBe(true)
    expect(seatPerf(g(card(1, '神谕者'), log(8), log(9), log(10), log(11), log(6, 4, [4]), log(6, 2, [2])), 0, evil).oracleDead).toBeUndefined()
    // 杂耍艺人 3 个“正确”；数学家同一晚 3 个“异常”，分两晚不算
    expect(seatPerf(g(card(1, '杂耍艺人'), log(8), log(9), log(10), log(11), mark(1, '杂耍艺人', '正确'), mark(1, '杂耍艺人', '正确'), mark(1, '杂耍艺人', '正确')), 0).jugglerThree).toBe(true)
    expect(seatPerf(g(card(1, '数学家'), log(8), log(9), mark(1, '数学家', '异常'), mark(1, '数学家', '异常'), log(10), mark(1, '数学家', '异常')), 0).mathChaos).toBe(true)
    expect(seatPerf(g(card(1, '数学家'), log(8), log(9), mark(1, '数学家', '异常'), mark(1, '数学家', '异常'), log(10), log(11), mark(1, '数学家', '异常')), 0).mathChaos).toBeUndefined()
    // 1号杂技演员第二晚选了 3号，3号中毒，1号死了；3号没中毒不算
    expect(seatPerf(g(card(1, '杂技演员'), log(8), log(9), log(10), log(11), mark(3, '杂技演员', '被选择'), mark(3, '投毒者', '中毒'), log(6, 1, [1])), 0).acrobatFall).toBe(true)
    expect(seatPerf(g(card(1, '杂技演员'), log(8), log(9), log(10), log(11), mark(3, '杂技演员', '被选择'), log(6, 1, [1])), 0).acrobatFall).toBeUndefined()
    // 巫师放了标记；咖啡师生效两次
    expect(seatPerf(g(card(4, '巫师', 2), log(8), log(9), mark(4, '巫师', '?')), 3).wizardWish).toBe(true)
    expect(seatPerf(g(card(1, '咖啡师', 4), log(8), log(9), mark(3, '咖啡师', '生效两次')), 0).baristaTwice).toBe(true)
    expect(seatPerf(g(card(1, '咖啡师', 4), log(8), log(9), mark(3, '咖啡师', '清醒健康')), 0).baristaTwice).toBeUndefined()
  })
  it('角色专属（第九批）：街头风琴手、小怪宝', () => {
    const card = (seat: number, name: string, team = 0) => { const e = log(0, seat, [], [name]); e.playerTeams = [team]; return e }
    const mark = (who: number, from: string, effect: string) => { const e = log(1, who); e.source = from; e.message = effect; return e }
    const g = (...l: ReturnType<typeof log>[]) => ({ ...game, allLogs: l })
    // 4号街头风琴手：整局没被放上自己的醉酒；放过就不算
    expect(seatPerf(g(card(4, '街头风琴手', 2), log(8), log(9), log(10), log(11)), 3).grinderSober).toBe(true)
    expect(seatPerf(g(card(4, '街头风琴手', 2), log(8), log(9), mark(4, '街头风琴手', '醉酒'), log(10), log(11)), 3).grinderSober).toBeUndefined()
    // 邪恶的 4、6号都照看过小怪宝（小怪宝的标记，或者写着小怪宝的标记）
    const evil = board.map((name, i) => ({ name, evil: i === 3 || i === 5 }))
    const monsta = (second: number) => g(log(8), log(9), mark(4, '小怪宝', '是恶魔'), log(10), log(11), mark(second, '说书人', '是小怪宝'))
    expect(seatPerf(monsta(6), 3, evil).monstaAll).toBe(true)
    expect(seatPerf(monsta(6), 0, evil).monstaAll).toBeUndefined()
    expect(seatPerf(monsta(4), 3, evil).monstaAll).toBeUndefined()
  })
  it('死人票、误伤自己人、刚好够票', () => {
    const roles = board.map((name, i) => ({ name, evil: i === 3 || i === 5, team: teams[i] }))
    // 1号第二夜死了，第三天用死人票投出了小恶魔
    expect(seatPerf(game, 0, roles)).toMatchObject({ deadVotes: 1, deadVoteDemon: 1 })
    // 2号占卜师投出了僧侣（第一天）、管家（第二天），都是善良
    expect(seatPerf(game, 1, roles).votedTeammate).toBe(2)
    // 投毒者投出僧侣不算误伤
    expect(seatPerf(game, 3, roles).votedTeammate).toBeUndefined()
    // 4 个人活着，2 票刚好够：投票的人都算关键一票；8号投自己
    const g = { ...game, playersAssignedCharacters: game.playersAssignedCharacters.slice(0, 4), allLogs: [log(9), log(10), log(4, 1, [1, 4]), log(5, 1, [3, 4], ['共情者', '投毒者']), log(6, 4, [4])] }
    expect(seatPerf(g, 2)).toMatchObject({ keyVote: 1 })
    expect(seatPerf(g, 3)).toMatchObject({ keyVote: 1, selfVote: 1, death: 'executed' })
  })
  it('游戏中途换角色、换阵营、恶魔换人、被救活', () => {
    const start = [log(0, 1, [], ['小恶魔']), log(0, 2, [], ['红唇女郎']), log(0, 3, [], ['洗衣妇'])]
    start[0].playerTeams = [3]; start[1].playerTeams = [2]; start[2].playerTeams = [0]
    const become = log(0, 2, [], ['小恶魔']); become.playerTeams = [3]
    const turn = log(1, 3); turn.message = '邪恶' // i18n-ignore 测试用的标记
    const swap = log(0, 3, [], ['猎手']); swap.playerTeams = [0]
    const swap2 = log(0, 3, [], ['僧侣']); swap2.playerTeams = [0]
    const g = { playersAssignedCharacters: [{}, {}, {}], allLogs: [...start, log(8), log(9), log(10), log(6, 1, [1]), log(11), become, turn, swap, log(10), swap2, log(6, 3, [3]), log(11), log(12, 3, [3])] }
    expect(seatPerf(g, 0)).toMatchObject({ passedDemon: true })
    // 恶魔被舞蛇人换成了善良：不算把恶魔传给了别人
    expect(seatPerf(g, 0, [{ name: '舞蛇人', evil: false }]).passedDemon).toBeUndefined()
    expect(seatPerf(g, 1)).toMatchObject({ roleChanges: 1, becameDemon: true })
    expect(seatPerf(g, 2)).toMatchObject({ roleChanges: 2, turned: 'evil', revived: 1 })
    expect(seatPerf(g, 2).becameDemon).toBeUndefined()
  })
  it('说书人点错角色再改：同一个阶段里改来改去只算换了一次，改回原样不算', () => {
    const start = log(0, 1, [], ['洗衣妇']); start.playerTeams = [0]
    const wrong = log(0, 1, [], ['小恶魔']); wrong.playerTeams = [3]
    const right = log(0, 1, [], ['猎手']); right.playerTeams = [0]
    const back = log(0, 1, [], ['洗衣妇']); back.playerTeams = [0]
    const once = { playersAssignedCharacters: [{}], allLogs: [start, log(8), log(9), log(10), log(11), wrong, right, log(10)] }
    expect(seatPerf(once, 0).roleChanges).toBe(1)
    expect(seatPerf(once, 0).becameDemon).toBeUndefined()
    const none = { playersAssignedCharacters: [{}], allLogs: [start, log(8), log(9), wrong, back, log(10)] }
    expect(seatPerf(none, 0).roleChanges).toBeUndefined()
  })
  it('没有记录的旧存档：都是 0', () => {
    expect(seatPerf({}, 0)).toEqual({ nominations: 0, nominated: 0, votes: 0, votedOut: 0, votedDemon: 0, days: 0, nights: 0, v: PERF_VERSION })
  })
})

describe('AI 复盘的 MVP', () => {
  it('认座位号的几种写法', () => {
    expect(seatInText('2号 小红')).toBe(2)
    expect(seatInText('#12 Fortune Teller')).toBe(12)
    expect(seatInText('Seat 3, the Empath')).toBe(3)
    expect(seatInText('3 Empath')).toBe(3)
    expect(seatInText('占卜师')).toBe(0)
  })
  it('胜方、败方 MVP；旧版只有一个 MVP', () => {
    expect(mvpOf({ mvpWinPlayer: '2号 占卜师', mvpLosePlayer: '6号 小恶魔' }, 1)).toEqual(['win'])
    expect(mvpOf({ mvpWinPlayer: '2号 占卜师', mvpLosePlayer: '6号 小恶魔' }, 5)).toEqual(['lose'])
    expect(mvpOf({ mvpPlayer: '4号 投毒者' }, 3)).toEqual(['mvp'])
    expect(mvpOf(null, 0)).toEqual([])
  })
})

describe('说书人带的局', () => {
  it('人数、胜方、几天几夜、多少分钟', () => {
    expect(hostedSummary('g1', 5, game)).toEqual({ id: 'g1', savedAt: 5, playName: '暗流涌动', players: 8, winner: 'good', days: 3, nights: 3, minutes: 16, bloodiest: 1, v: HOSTED_VERSION })
    expect(hostedSummary('g4', 5, { ...game, playersIsAlive: [false, true, false, true, false, false, true, false] })?.aliveEnd).toBe(3)
    expect(hostedSummary('g2', 5, { ...game, winner: '' })?.winner).toBeUndefined()
    // 结束了的按结束的时刻记，没结束的照旧用保存时间
    expect(hostedSummary('g7', 9000, { ...game, endedAt: 120 })?.savedAt).toBe(120)
    expect(hostedSummary('g7', 9000, { ...game, winner: '', endedAt: 120 })?.savedAt).toBe(9000)
    // 结束后又打开存档动过（多了几条记录）：时长只算到结束那一刻
    const late = [{ ...log(8), timestamp: 1_796_970_000_000 }, { ...log(9), timestamp: 1_796_975_000_000 }, { ...log(1), timestamp: 1_796_991_000_000 }]
    expect(hostedSummary('g7', 9000, { ...game, allLogs: late, endedAt: 1_796_975_400_000 })?.minutes).toBe(90)
    expect(hostedSummary('g7', 9000, { ...game, allLogs: late.slice(0, 2), endedAt: 1_796_975_400_000 })?.minutes).toBe(83)
    expect(hostedSummary('g3', 5, { playersAssignedCharacters: [] })).toBeNull()
    // 血流成河：死人最多的一晚死了几个（天亮后第一次提名前点死的算昨晚，之后白天死的不算）
    const blood = [log(8), log(9), log(10), log(11), log(6, 1, [1]), log(6, 2, [2]), log(6, 3, [3]), log(10), log(6, 4, [4]), log(4, 5, [5, 7]), vote(5, [5]), log(6, 8, [8])]
    expect(hostedSummary('g6', 5, { ...game, allLogs: blood })?.bloodiest).toBe(4)
    // 无辜的上帝：没有无神论者，说书人被处决了，邪恶赢了；善良赢了、有无神论者在场都不算
    const god = [log(8), log(9), log(10), log(4, 1, [1]), vote(1, [1, 2, 3, 4, 5]), log(11)]
    expect(hostedSummary('g5', 5, { ...game, winner: 'evil', allLogs: god })?.innocentGod).toBe(true)
    expect(hostedSummary('g5', 5, { ...game, winner: 'good', allLogs: god })?.innocentGod).toBeUndefined()
    const atheist = log(0, 3, [], ['无神论者']); atheist.playerTeams = [0]
    expect(hostedSummary('g5', 5, { ...game, winner: 'evil', allLogs: [atheist, ...god] })?.innocentGod).toBeUndefined()
  })
  it('玩家的赞、踩，挂了失败的上帝', () => {
    expect(hostedSummary('g5', 5, { ...game, endSummary: { rating: { up: 4, down: 1 } } })).toMatchObject({ up: 4, down: 1 })
    expect(hostedSummary('g6', 5, { ...game, endSummary: { rating: { up: 0, down: 0 } } })?.up).toBeUndefined()
    expect(hostedSummary('g7', 5, { ...game, selectedFabledCharacters: [{ id: 'deus_ex_fiasco', name: 'Deus ex Fiasco' }] })?.fiasco).toBe(true)
    expect(hostedSummary('g8', 5, { ...game, selectedFabledCharacters: [{ id: 'x', name: '失败的上帝' }] })?.fiasco).toBe(true) // i18n-ignore
    expect(hostedSummary('g9', 5, { ...game, selectedFabledCharacters: [{ id: 'doomsayer', name: '末日预言者' }] })?.fiasco).toBeUndefined() // i18n-ignore
  })
})

describe('流放和旅行者', () => {
  const card = (seat: number, name: string, team = 0) => { const e = log(0, seat, [], [name]); e.playerTeams = [team]; return e }
  const exileNom = (by: number, who: number) => Object.assign(log(4, by, [by, who]), { exile: true })
  const mark = (who: number, effect: string) => { const e = log(1, who); e.message = effect; return e }
  const g = (...l: ReturnType<typeof log>[]) => ({ ...game, allLogs: l })
  const roles = (evil: number[]) => board.map((name, i) => ({ name, evil: evil.includes(i + 1), team: teams[i] }))

  it('流放不算提名、投票，也不是处决；同一天流放后照样能处决', () => {
    // 白天 9号旅行者入场；1号提名流放 9号（2、3、4、5、6号投票），9号被流放；接着 3号提名 8号，处决
    const l = [log(8), log(9), log(10), card(9, '窃贼', 4), mark(9, '邪恶'), exileNom(1, 9), vote(1, [2, 3, 4, 5, 6]), log(6, 9, [9]), log(4, 3, [3, 8]), vote(3, [1, 2, 3, 4, 5]), log(6, 8, [8])] // i18n-ignore 测试用的标记
    const nine = seatPerf({ ...g(...l), playersAssignedCharacters: [...game.playersAssignedCharacters, { name: '窃贼', team: 'traveler' }] }, 8, [...roles([4, 6]), { name: '窃贼', evil: true, team: 'traveler' }])
    expect(nine).toMatchObject({ death: 'exiled', deathDay: 1, nominated: 0 })
    // 旅行者入场时挂的“邪恶”是定阵营，不是换阵营
    expect(nine.turned).toBeUndefined()
    expect(seatPerf(g(...l), 0)).toMatchObject({ nominations: 0, votes: 1, votedOut: 1, nomsTotal: 1 })
    expect(seatPerf(g(...l), 7)).toMatchObject({ death: 'executed', nominated: 1 })
    expect(seatPerf(g(...l), 2).nomExecuted).toBe(1)
  })

  it('死人投流放票不算用掉死人票；票数过半的流放没执行不算“上了处决台没死”', () => {
    const l = [log(8), log(9), log(6, 2, [2]), log(10), card(9, '窃贼', 4), exileNom(3, 9), vote(3, [1, 2, 3, 4, 5, 6]), log(11)]
    expect(seatPerf(g(...l), 1).deadVotes).toBeUndefined()
    expect(seatPerf(g(...l), 8).blockSaved).toBeUndefined()
  })

  it('舞蛇人和恶魔对换：两边都算换了阵营；小恶魔传给爪牙不算', () => {
    const l = [card(1, '舞蛇人'), card(6, '小恶魔', 3), log(8), log(9), card(1, '小恶魔', 3), card(6, '舞蛇人'), log(10)]
    expect(seatPerf(g(...l), 0, roles([1, 4])).turned).toBe('evil')
    expect(seatPerf(g(...l), 5, roles([1, 4])).turned).toBe('good')
    const imp = [card(4, '投毒者', 2), card(6, '小恶魔', 3), log(8), log(9), card(4, '小恶魔', 3), log(10)]
    expect(seatPerf(g(...imp), 3, roles([4, 6])).turned).toBeUndefined()
  })
})

describe('处决台、麻脸巫婆、保持阵营', () => {
  const card = (seat: number, name: string, team = 0) => { const e = log(0, seat, [], [name]); e.playerTeams = [team]; return e }
  const mark = (who: number, effect: string) => { const e = log(1, who); e.message = effect; return e }
  const said = (seat: number, message: string, seats: number[] = []) => { const e = log(3, seat, seats); e.message = message; return e }
  const g = (...l: ReturnType<typeof log>[]) => ({ ...game, allLogs: l })

  it('平票时两个人都不在处决台上；先上台、被平票挤下来的算上过台', () => {
    // 8 人都活着，要 4 票：1号提名 2号 4 票（上台），3号提名 5号也 4 票（平票，都下台），当天没处决
    const l = [log(8), log(9), log(10), log(4, 1, [1, 2]), vote(1, [1, 3, 4, 6]), log(4, 3, [3, 5]), vote(3, [1, 2, 3, 4]), log(11)]
    expect(seatPerf(g(...l), 1).blockSaved).toBe(1)
    expect(seatPerf(g(...l), 4).blockSaved).toBeUndefined()
  })

  it('麻脸巫婆死了以后别人换角色不算；手机上选过的局只算她选的那个', () => {
    const l = [card(8, '麻脸巫婆', 2), log(8), log(9), log(11), said(8, '选了 5号、灵言师', [5]), card(5, '灵言师', 2), card(3, '亡骨魔', 3), log(6, 8, [8]), log(10), log(11), card(2, '小恶魔', 3)]
    expect(seatPerf(g(...l), 7).hagChanges).toBe(1)
  })

  it('变成爪牙、挂“善良”保持阵营不算换阵营；之后挂“邪恶”才算', () => {
    const keep = [card(5, '博学者'), log(8), log(9), log(11), card(5, '灵言师', 2), mark(5, '善良')] // i18n-ignore 测试用的标记
    expect(seatPerf(g(...keep), 4).turned).toBeUndefined()
    expect(seatPerf(g(...keep, log(10), mark(5, '邪恶')), 4).turned).toBe('evil') // i18n-ignore
  })
})


describe('提名当场死（记录里死亡排在提名前面）', () => {
  const card = (seat: number, name: string, team = 0) => { const e = log(0, seat, [], [name]); e.playerTeams = [team]; return e }
  const mark = (who: number, effect: string, from: string) => Object.assign(log(1, who), { message: effect, source: from })
  const g = (...l: ReturnType<typeof log>[]) => ({ ...game, allLogs: l })

  it('女巫诅咒的人提名后死了：先记死亡、投完票才记提名，也认得；精神病患者不算杀人', () => {
    const l = [card(2, '女巫', 2), card(4, '精神病患者', 2), log(8), log(9), mark(3, '被诅咒', '女巫'), log(10), log(6, 3, [3]), log(4, 3, [3, 5]), vote(3, [3])] // i18n-ignore 测试用的标记
    expect(seatPerf(g(...l), 1).witchCurse).toBe(true)
    expect(seatPerf(g(...l), 3).psychoKill).toBeUndefined()
    // 死了以后算的是白天死的，不是昨晚死的
    expect(seatPerf(g(...l), 2).death).toBe('day')
  })

  it('没投票就放弃的提名不进记录：挂着女巫昨晚的标记白天死了也算', () => {
    const l = [card(2, '女巫', 2), log(8), log(9), mark(3, '被诅咒', '女巫'), log(10), log(6, 3, [3])] // i18n-ignore 测试用的标记
    expect(seatPerf(g(...l), 1).witchCurse).toBe(true)
    // 隔了一晚的标记不算
    expect(seatPerf(g(card(2, '女巫', 2), log(8), log(9), mark(3, '被诅咒', '女巫'), log(10), log(11), log(10), log(6, 3, [3])), 1).witchCurse).toBeUndefined() // i18n-ignore
  })

  it('贞洁者、魔像：死亡在提名前面也认得；别人的提名不算', () => {
    expect(seatPerf(g(card(2, '贞洁者'), log(8), log(9), log(10), log(6, 3, [3]), log(4, 3, [3, 2]), vote(3, [3])), 1).virginKill).toBe(true)
    expect(seatPerf(g(card(2, '魔像', 1), log(8), log(9), log(10), log(6, 5, [5]), log(4, 2, [2, 5]), vote(2, [2])), 1).golemKill).toBe(true)
    expect(seatPerf(g(card(2, '魔像', 1), log(8), log(9), log(10), log(6, 5, [5]), log(4, 3, [3, 4]), vote(3, [3])), 1).golemKill).toBeUndefined()
  })

  it('提名贞洁者当场处决、没投票就不进记录：按贞洁者紧接着给自己挂的标记认，算处决、补上提名', () => {
    const l = [card(2, '贞洁者'), log(8), log(9), log(10), log(6, 3, [3]), mark(2, '失去能力', '贞洁者')] // i18n-ignore 测试用的标记
    expect(seatPerf(g(...l), 1)).toMatchObject({ virginKill: true, nominated: 1 })
    expect(seatPerf(g(...l), 2)).toMatchObject({ death: 'executed', nominations: 1 })
    // 第二天才挂的不算
    const late = [card(2, '贞洁者'), log(8), log(9), log(10), log(6, 3, [3]), log(11), mark(2, '失去能力', '贞洁者')] // i18n-ignore
    expect(seatPerf(g(...late), 1).virginKill).toBeUndefined()
  })

  it('处决已经死了的人（涡流在场时交差）：他不算“上台没死”', () => {
    // 8 人，1号夜里死了；第二天提名 1号，7 人活着要 4 票
    const l = [log(8), log(9), log(11), log(6, 1, [1]), log(10), log(4, 2, [2, 1]), vote(2, [2, 3, 4, 5]), log(11)]
    expect(seatPerf(g(...l), 0).blockSaved).toBeUndefined()
  })
})

describe('鹰身女妖、洗脑师：白天死的得是她昨晚选的人', () => {
  const card = (seat: number, name: string, team = 0) => { const e = log(0, seat, [], [name]); e.playerTeams = [team]; return e }
  const said = (seat: number, message: string, seats: number[] = []) => Object.assign(log(3, seat, seats), { message })
  const g = (...l: ReturnType<typeof log>[]) => ({ ...game, allLogs: l })
  it('手机上选了 4号、5号，白天死的是 9号：不算；死的是 5号：算；没用手机选的照旧', () => {
    const start = [card(1, '鹰身女妖', 2), log(8), log(9), said(1, '选了 4号、5号', [4, 5]), log(10)]
    expect(seatPerf(g(...start, log(6, 9, [9])), 0).harpyExec).toBeUndefined()
    expect(seatPerf(g(...start, log(6, 5, [5])), 0).harpyExec).toBe(true)
    expect(seatPerf(g(card(1, '鹰身女妖', 2), log(8), log(9), log(10), log(6, 9, [9])), 0).harpyExec).toBe(true)
    expect(seatPerf(g(card(1, '洗脑师', 2), log(8), log(9), said(1, '选了 3号', [3]), log(10), log(6, 4, [4])), 0).cerenovusExec).toBeUndefined()
  })
})

describe('拿着镇民牌的双生花（花开两朵，2026-12-13）', () => {
  const card = (seat: number, name: string, team = 0) => { const e = log(0, seat, [], [name]); e.playerTeams = [team]; return e }
  const mark = (seat: number, effect: string, from: string, team: number) => { const e = log(1, seat, [-1], ['x', from]); e.message = effect; e.source = from; e.playerTeams = [0, team]; return e }
  const g = (...l: ReturnType<typeof log>[]) => ({ ...game, allLogs: l })
  it('开局前挂着双生花自己的“双生花”标记：开局就是邪恶，之后挂“邪恶”不算中途变红', () => {
    const l = [card(7, '送葬者'), mark(7, '双生花', '双生花', 2), log(8), log(9), mark(7, '邪恶', '邪恶', 3), log(10)]
    expect(seatPerf(g(...l), 6).turned).toBeUndefined()
  })
  it('魔典自带的“爪牙”标记、有人拿着那张牌的同名标记不算', () => {
    const l = [card(7, '送葬者'), mark(7, '爪牙', '爪牙', 3), log(8), log(9), mark(7, '邪恶', '邪恶', 3), log(10)]
    expect(seatPerf(g(...l), 6).turned).toBe('evil')
    const held = [card(4, '双生花', 2), card(7, '送葬者'), mark(7, '双生花', '双生花', 2), log(8), log(9), mark(7, '邪恶', '邪恶', 3), log(10)]
    expect(seatPerf(g(...held), 6).turned).toBe('evil')
  })
})

describe('2026-12-22 检查出来的', () => {
  const card = (seat: number, name: string, team = 0) => { const e = log(0, seat, [], [name]); e.playerTeams = [team]; return e }
  const pick = (seat: number, who: number) => ({ ...log(3, seat, [who]), message: `选了 ${who}号` })
  const mark = (who: number, source: string, message: string) => ({ ...log(1, who), source, message })
  const g = (l: object[], cards = game.playersAssignedCharacters) => ({ playName: '', playersAssignedCharacters: cards, allLogs: l })
  const deal = board.map((name, i) => card(i + 1, name, [0, 0, 0, 2, 1, 3, 0, 0][i]))

  it('后来才当上恶魔的，以前几晚选的人不算恶魔选的', () => {
    // 4号投毒者第二夜选了 2号，第三夜小恶魔死了、4号变成小恶魔
    const l = [...deal, log(8), log(9), log(10), log(11), pick(4, 2), log(10), log(11), log(6, 6, [6]), card(4, '小恶魔', 3)]
    const cards = board.map((name, i) => ({ name: i === 3 ? '小恶魔' : name, team: i === 3 ? 'demon' : teams[i] }))
    expect(seatPerf(g(l, cards), 1).dodgedDemon).toBeUndefined()
    // 真恶魔选的照旧算
    expect(seatPerf(g([...deal, log(8), log(9), log(10), log(11), pick(6, 2), log(10)]), 1).dodgedDemon).toBe(1)
  })
  it('换角色没进记录的（没发到手机上），按最后的身份认恶魔', () => {
    const cards = board.map((name, i) => ({ name: i === 3 ? '小恶魔' : name, team: i === 3 ? 'demon' : teams[i] }))
    const l = [...deal, log(8), log(9), log(10), log(4, 2, [2, 4]), vote(2, [1, 2, 3, 5]), log(6, 4, [4])]
    expect(seatPerf(g(l, cards), 1)).toMatchObject({ votedDemon: 1, calledDemon: 1 })
  })
  it('方古跳到我身上的那晚：不算躲过恶魔', () => {
    const start = [...deal.slice(0, 5), card(6, '方古', 3), ...deal.slice(6)]
    const cards = board.map((name, i) => (i === 4 ? { name: '方古', team: 'demon' } : i === 5 ? { name: '方古', team: 'demon' } : { name, team: teams[i] }))
    const l = [...start, log(8), log(9), log(10), log(11), pick(6, 5), log(6, 6, [6]), card(5, '方古', 3), log(10)]
    expect(seatPerf(g(l, cards), 4).dodgedDemon).toBeUndefined()
  })
  it('票数按投票时活着几个算：后来加进来的旅行者不算在里面', () => {
    // 8 个座位里 8 号是第二天才加的旅行者；第一天 7 人，4 票过半
    const l = [...deal.slice(0, 7), log(8), log(9), log(10), log(4, 2, [2, 5]), { ...vote(2, [1, 2, 3]), alive: 6, players: 7 }, log(6, 5, [5]), log(11), log(7, 8), card(8, '枪手', 4)]
    expect(seatPerf(g(l), 0).keyVote).toBe(1)
  })
  it('公主：处决后的那一晚，天亮后才点死的也算死了人', () => {
    const start = [card(1, '公主'), ...deal.slice(1)]
    const day1 = [...start, log(8), log(9), log(10), log(4, 1, [1, 5]), vote(1, [1, 2, 3, 4]), log(6, 5, [5]), log(11), log(10)]
    const cards = board.map((name, i) => ({ name: i ? name : '公主', team: teams[i] }))
    expect(seatPerf(g([...day1, log(4, 2, [2, 6])], cards), 0).princessSave).toBe(true)
    expect(seatPerf(g([...day1, log(6, 3, [3]), log(4, 2, [2, 6])], cards), 0).princessSave).toBeUndefined()
  })
  it('提名贞洁者被处决的那天不算“没有处决”', () => {
    const start = [...deal.slice(0, 6), card(7, '贞洁者'), deal[7]]
    const cards = board.map((name, i) => ({ name: i === 6 ? '贞洁者' : name, team: teams[i] }))
    const l = [...start, log(8), log(9), log(10), log(6, 2, [2]), mark(7, '贞洁者', '失去能力')]
    expect(seatPerf(g(l, cards), 1).death).toBe('executed')
    expect(seatPerf(g(l, cards), 0).noExecEnd).toBeUndefined()
  })
  it('挂“变成邪恶”也算换阵营', () => {
    expect(seatPerf(g([...deal, log(8), log(9), mark(2, '灵言师', '变成邪恶')]), 1).turned).toBe('evil')
  })
  it('流放的票不够，当天别的原因死了：不算被流放', () => {
    const cards = board.map((name, i) => ({ name: i === 7 ? '枪手' : name, team: i === 7 ? 'traveler' : teams[i] }))
    const l = (voters: number[]) => [...deal.slice(0, 7), card(8, '枪手', 4), log(8), log(9), log(10), { ...log(4, 1, [1, 8]), exile: true }, { ...vote(1, voters), alive: 8, players: 8 }, log(6, 8, [8])]
    expect(seatPerf(g(l([1, 2]), cards), 7).death).toBe('day')
    expect(seatPerf(g(l([1, 2, 3, 4]), cards), 7).death).toBe('exiled')
  })
  it('时间线也一样：票不够的流放不写“被流放”，后来加人不影响过半', () => {
    const l = [...deal.slice(0, 7), card(8, '枪手', 4), log(8), log(9), log(10), { ...log(4, 1, [1, 8]), exile: true }, { ...vote(1, [1, 2]), alive: 8, players: 8 }, log(6, 8, [8])]
    expect(lastDeath(gameTimeline(g(l)), 7)?.how).toBe('day')
  })
  it('真实身份写成“邪恶”的换回手上那张牌；没有要换的原样返回', () => {
    const roles = [{ name: '邪恶', evil: true, team: 'misc', icon: 'x' }, { name: '占卜师', evil: false, team: 'townsfolk' }]
    const cards = { playersAssignedCharacters: [{ name: '政客', team: 'outsider', imageURL: 'p.png' }, { name: '占卜师', team: 'townsfolk' }] }
    expect(realRoles(cards, roles)).toEqual([{ name: '政客', evil: true, team: 'outsider', icon: 'p.png' }, roles[1]])
    expect(realRoles(cards, [roles[1], roles[1]])).toEqual([roles[1], roles[1]])
  })
})
