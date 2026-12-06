// 战绩里的个人表现、MVP、说书人带局摘要：npm test
import { describe, expect, it } from 'vitest'
import { hostedSummary, mvpOf, seatInText, seatPerf } from './playMetrics'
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
    expect(seatPerf(game, 1)).toEqual({ nominations: 2, nominated: 0, votes: 3, votedOut: 3, votedDemon: 1, days: 3, nights: 3, minutes: 16, calledDemon: 1, nomExecuted: 2, nomsTotal: 3, nomDays: 3, firstNoms: 2, clutchDemon: 1, demonExecuted: true, v: 4 })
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
    // 茶艺师：我和两边邻座（1号的邻座是 8号、2号）都活着
    const alive = [true, true, false, true, true, true, false, true]
    expect(seatPerf({ ...g(log(8)), playersIsAlive: alive }, 0).neighborsAlive).toBe(true)
    expect(seatPerf({ ...g(log(8)), playersIsAlive: alive }, 1).neighborsAlive).toBeUndefined()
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
    // 2号、3号都是 4 票平票，谁也没被处决：两个人都算刀下留人；1号 3 票不够
    const tie = { ...game, allLogs: [log(9), log(10), log(4, 1, [1, 2]), vote(1, [4, 5, 6, 7]), log(4, 1, [1, 3]), vote(1, [4, 5, 6, 8]), log(4, 2, [2, 1]), vote(2, [3, 4, 5]), log(11)] }
    expect(seatPerf(tie, 1)).toMatchObject({ blockSaved: 1 })
    expect(seatPerf(tie, 2)).toMatchObject({ blockSaved: 1 })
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
    const g = { playersAssignedCharacters: [{}, {}, {}], allLogs: [...start, log(8), log(9), log(10), log(6, 1, [1]), log(11), become, turn, swap, log(10), swap2, log(6, 3, [3]), log(12, 3, [3])] }
    expect(seatPerf(g, 0)).toMatchObject({ passedDemon: true })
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
    expect(seatPerf({}, 0)).toEqual({ nominations: 0, nominated: 0, votes: 0, votedOut: 0, votedDemon: 0, days: 0, nights: 0, v: 4 })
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
    expect(hostedSummary('g1', 5, game)).toEqual({ id: 'g1', savedAt: 5, playName: '暗流涌动', players: 8, winner: 'good', days: 3, nights: 3, minutes: 16, v: 3 })
    expect(hostedSummary('g4', 5, { ...game, playersIsAlive: [false, true, false, true, false, false, true, false] })?.aliveEnd).toBe(3)
    expect(hostedSummary('g2', 5, { ...game, winner: '' })?.winner).toBeUndefined()
    expect(hostedSummary('g3', 5, { playersAssignedCharacters: [] })).toBeNull()
  })
  it('玩家的赞、踩，挂了失败的上帝', () => {
    expect(hostedSummary('g5', 5, { ...game, endSummary: { rating: { up: 4, down: 1 } } })).toMatchObject({ up: 4, down: 1 })
    expect(hostedSummary('g6', 5, { ...game, endSummary: { rating: { up: 0, down: 0 } } })?.up).toBeUndefined()
    expect(hostedSummary('g7', 5, { ...game, selectedFabledCharacters: [{ id: 'deus_ex_fiasco', name: 'Deus ex Fiasco' }] })?.fiasco).toBe(true)
    expect(hostedSummary('g8', 5, { ...game, selectedFabledCharacters: [{ id: 'x', name: '失败的上帝' }] })?.fiasco).toBe(true) // i18n-ignore
    expect(hostedSummary('g9', 5, { ...game, selectedFabledCharacters: [{ id: 'doomsayer', name: '末日预言者' }] })?.fiasco).toBeUndefined() // i18n-ignore
  })
})
