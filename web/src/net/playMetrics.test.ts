// 战绩里的个人表现、MVP、说书人带局摘要：npm test
import { describe, expect, it } from 'vitest'
import { hostedSummary, mvpOf, seatInText, seatPerf } from './playMetrics'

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
  it('占卜师：提名两次，三次投票都处决了人，其中一次是恶魔，活到最后', () => {
    expect(seatPerf(game, 1)).toEqual({ nominations: 2, nominated: 0, votes: 3, votedOut: 3, votedDemon: 1, days: 3, nights: 3, minutes: 16, v: 2 })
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
    const g = { playersAssignedCharacters: [{}, {}, {}], allLogs: [...start, log(8), log(9), log(10), log(6, 1, [1]), log(11), become, turn, swap, swap2, log(6, 3, [3]), log(12, 3, [3])] }
    expect(seatPerf(g, 0)).toMatchObject({ passedDemon: true })
    expect(seatPerf(g, 1)).toMatchObject({ roleChanges: 1, becameDemon: true })
    expect(seatPerf(g, 2)).toMatchObject({ roleChanges: 2, turned: 'evil', revived: 1 })
    expect(seatPerf(g, 2).becameDemon).toBeUndefined()
  })
  it('没有记录的旧存档：都是 0', () => {
    expect(seatPerf({}, 0)).toEqual({ nominations: 0, nominated: 0, votes: 0, votedOut: 0, votedDemon: 0, days: 0, nights: 0, v: 2 })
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
    expect(hostedSummary('g1', 5, game)).toEqual({ id: 'g1', savedAt: 5, playName: '暗流涌动', players: 8, winner: 'good', days: 3, nights: 3, minutes: 16, v: 2 })
    expect(hostedSummary('g4', 5, { ...game, playersIsAlive: [false, true, false, true, false, false, true, false] })?.aliveEnd).toBe(3)
    expect(hostedSummary('g2', 5, { ...game, winner: '' })?.winner).toBeUndefined()
    expect(hostedSummary('g3', 5, { playersAssignedCharacters: [] })).toBeNull()
  })
})
