// 玩家战绩的统计：npm test
import { describe, expect, it } from 'vitest'
import { hostedStats, playStats, winRate } from './stats'
import { achievements, gameAchievements, hostGameAchievements, isRare } from './achievements'
import type { PlayRecord } from '../net/protocol'

const play = (role: string, evil: boolean, win: boolean, playName = '暗流涌动'): PlayRecord => ({
  gameId: `${role}-${Math.random()}`, roomCode: 'ABCD', playName, seat: 0, playerCount: 8, nickname: '我', role, evil, win, winner: win === evil ? 'evil' : 'good', endedAt: 1,
})

describe('战绩统计', () => {
  it('总场次、胜率、按阵营分开', () => {
    const s = playStats([play('洗衣妇', false, true), play('酒鬼', false, false), play('小恶魔', true, true), play('投毒者', true, true, '黯月初升')])
    expect(s.games).toBe(4)
    expect(s.wins).toBe(3)
    expect(winRate(s)).toBe(75)
    expect(s.good).toEqual({ games: 2, wins: 1 })
    expect(s.evil).toEqual({ games: 2, wins: 2 })
    expect(s.scripts).toBe(2)
  })
  it('角色按玩的次数排，一样多按赢的多', () => {
    const s = playStats([play('厨师', false, false), play('小恶魔', true, true), play('厨师', false, true), play('洗衣妇', false, true)])
    expect(s.roles.map((r) => `${r.role}${r.games}/${r.wins}`)).toEqual(['厨师2/1', '小恶魔1/1', '洗衣妇1/1'])
  })
  it('连胜连败、最长连胜、最近几局（plays 从新到旧）', () => {
    // 从新到旧：赢 赢 输 赢 赢 赢 输
    const s = playStats([true, true, false, true, true, true, false].map((w) => play('厨师', false, w)))
    expect(s.streak).toBe(2)
    expect(s.bestStreak).toBe(3)
    expect(s.recent).toEqual([false, true, true, true, false, true, true])
    expect(playStats([false, false, true].map((w) => play('厨师', false, w))).streak).toBe(-2)
    expect(playStats(Array.from({ length: 14 }, () => play('厨师', false, true))).recent).toHaveLength(10)
  })
  it('按剧本、角色类型、活到最后分开统计；以前没记类型和死活的不算进去', () => {
    const s = playStats([
      { ...play('酒鬼', false, false), team: 'outsider', alive: false, icon: 'https://x/drunk.png' },
      { ...play('小恶魔', true, true, '黯月初升'), team: 'demon', alive: true },
      { ...play('厨师', false, true), team: 'townsfolk', alive: true },
      play('厨师', false, true),
    ])
    expect(s.byScript.map((x) => `${x.name}${x.games}/${x.wins}`)).toEqual(['暗流涌动3/2', '黯月初升1/1'])
    expect(s.byTeam.outsider).toEqual({ games: 1, wins: 0 })
    expect(s.byTeam.demon).toEqual({ games: 1, wins: 1 })
    expect(s.byTeam.townsfolk).toEqual({ games: 1, wins: 1 })
    expect(s.survived).toEqual({ games: 3, wins: 2 })
    expect(s.roles.find((r) => r.role === '酒鬼')).toMatchObject({ team: 'outsider', icon: 'https://x/drunk.png' })
    expect(s.roles.find((r) => r.role === '厨师')).toMatchObject({ games: 2, team: 'townsfolk' })
  })
  it('个人表现合计、MVP、常一起玩的人（同阵营和对立分开，删了账号的不显示）', () => {
    const perf = (o: object) => ({ nominations: 1, nominated: 0, votes: 2, votedOut: 1, votedDemon: 0, days: 3, nights: 3, ...o })
    const s = playStats([
      { ...play('厨师', false, true), perf: perf({ votedDemon: 1, minutes: 60 }), mvp: ['win'], mates: [{ id: 'b', evil: false, name: '鲍勃' }, { id: 'c', evil: true, name: '卡罗' }] },
      { ...play('小恶魔', true, false), perf: perf({ death: 'executed', deathDay: 2 }), mvp: ['lose'], mates: [{ id: 'b', evil: false, name: '鲍勃' }, { id: 'x', evil: false }] },
      { ...play('僧侣', false, true), perf: perf({ death: 'night', minutes: 90 }), mates: [{ id: 'b', evil: false, name: '鲍勃二号' }] },
      play('厨师', false, true),
    ])
    expect(s.perf).toMatchObject({ games: 3, nominations: 3, votes: 6, votedOut: 3, votedDemon: 1, days: 9, timed: 2, minutes: 150 })
    expect(s.perf.death).toEqual({ night: 1, executed: 1, day: 0, alive: 1 })
    expect(s.mvp).toEqual({ win: 1, lose: 1, mvp: 0 })
    expect(s.mates).toEqual([
      { id: 'b', name: '鲍勃', games: 3, same: { games: 2, wins: 2 }, against: { games: 1, wins: 0 }, evilWins: 0 },
      { id: 'c', name: '卡罗', games: 1, same: { games: 0, wins: 0 }, against: { games: 1, wins: 1 }, evilWins: 0 },
    ])
  })
  it('说书人战绩：只算结束了的局', () => {
    const h = hostedStats([
      { id: '1', savedAt: 1, playName: '暗流涌动', players: 8, winner: 'good', days: 3, nights: 3, minutes: 80 },
      { id: '2', savedAt: 2, playName: '暗流涌动', players: 10, winner: 'evil', days: 4, nights: 4 },
      { id: '3', savedAt: 3, playName: '黯月初升', players: 12, days: 1, nights: 1 },
    ])
    expect(h).toEqual({ games: 3, finished: 2, goodWins: 1, evilWins: 1, avgPlayers: 9, avgDays: 3.5, avgMinutes: 80, totalMinutes: 80, scripts: [{ name: '暗流涌动', games: 2 }], maxPlayers: 10, bigGames: 0, closeGames: 0, likes: 0, dislikes: 0, praised: 0, mixed: 0, fiasco: 0, innocentGod: 0, maxDays: 4, longGames: 0, allLikes: 0, epicGames: 0, calmGames: 0, swapGames: 0, bloodGames: 0 })
  })
  it('成就：达成的、没达成的进度', () => {
    const s = playStats([{ ...play('小恶魔', true, true), team: 'demon' }, play('厨师', false, false)])
    const list = achievements(s, hostedStats([{ id: '1', savedAt: 1, playName: '', players: 7, winner: 'good', days: 2, nights: 2 }]))
    const get = (id: string) => list.find((a) => a.id === id)
    expect(get('games')).toMatchObject({ done: true, level: 1, levels: 4, have: 2, need: 10 })
    expect(get('demonWin')).toMatchObject({ done: true, level: 1 })
    expect(get('host')).toMatchObject({ done: true, level: 1, need: 10 })
  })
  it('成就：要看单局的（大义灭亲、死里逃生、第一刀、速战速决、大场面、夜猫子）', () => {
    const perf = { nominations: 0, nominated: 0, votes: 1, votedOut: 1, votedDemon: 0, days: 3, nights: 3 }
    const plays: PlayRecord[] = [
      { ...play('投毒者', true, false), perf: { ...perf, votedDemon: 1 } },
      { ...play('洗衣妇', false, true), perf: { ...perf, nominated: 2, days: 2 } },
      { ...play('厨师', false, false), playerCount: 15, perf: { ...perf, death: 'executed', deathDay: 1, days: 7 }, endedAt: new Date(2026, 10, 20, 2, 30).getTime() },
      { ...play('厨师', false, true), perf: { ...perf, death: 'night', deathDay: 2 }, endedAt: new Date(2026, 10, 20, 22, 0).getTime() },
    ]
    const list = achievements(playStats(plays), null, plays)
    const get = (id: string) => list.find((a) => a.id === id)
    expect(get('betrayal')).toMatchObject({ done: true, times: 1 })
    expect(get('dodge')?.done).toBe(true)
    expect(get('firstBlood')?.done).toBe(true)
    expect(get('quickWin')?.done).toBe(true)
    expect(get('longGame')?.done).toBe(true)
    expect(get('bigTable')?.done).toBe(true)
    expect(get('nightOwl')).toMatchObject({ done: true, have: 1 })
    expect(get('martyr')).toMatchObject({ done: false, have: 1, need: 5 })
    expect(get('demonHunter')).toMatchObject({ done: true, level: 1, times: 1 })
    expect(get('host')).toMatchObject({ done: false, level: 0, have: 0, need: 1 })
    // 能多次达成的记次数，没达成的没有次数；进度另算的（最多几人）按最多的算
    const more = [...plays, { ...plays[0], gameId: 'x' }, { ...plays[2], gameId: 'y', playerCount: 12 }]
    const again = achievements(playStats(more), null, more)
    const get2 = (id: string) => again.find((x) => x.id === id)
    expect(get2('betrayal')?.times).toBe(2)
    expect(get2('firstBlood')?.times).toBe(2)
    expect(get2('bigTable')).toMatchObject({ done: true, times: 1, have: 15 })
    expect(get2('games')?.times).toBeUndefined()
    expect(get2('host')?.times).toBeUndefined()
    expect(get2('peerLoseMvp')).toMatchObject({ done: false })
    expect(get2('peerLoseMvp')?.times).toBeUndefined()
    expect(new Set(list.map((x) => x.id)).size).toBe(list.length)
  })
  it('这一局达成的成就：新达成的、升级的，和能多次达成的又一次', () => {
    const perf = { nominations: 0, nominated: 0, votes: 1, votedOut: 1, votedDemon: 1, days: 3, nights: 3 }
    const old: PlayRecord = { ...play('投毒者', true, false), gameId: 'old', team: 'minion', perf }
    const now: PlayRecord = { ...play('小恶魔', true, true), gameId: 'now', team: 'demon', perf }
    const got = gameAchievements([now, old], [], 'now')
    const of = (id: string) => got.find((a) => a.id === id)
    // 第一次赢、第一次当恶魔赢：新达成；大义灭亲、猎魔人以前达成过，这局又一次
    expect(of('wins')).toMatchObject({ change: 'new', level: 1 })
    expect(of('demonWin')).toMatchObject({ change: 'new' })
    expect(of('betrayal')).toMatchObject({ change: 'again', times: 2 })
    expect(of('demonHunter')).toMatchObject({ change: 'again', times: 2, level: 1 })
    // 以前就达成、这局没有升级的不算
    expect(of('games')).toBeUndefined()
    expect(of('host')).toBeUndefined()
    // 战绩里还没有这一局（还没记好）：什么都不算
    expect(gameAchievements([old], [], 'now')).toEqual([])
  })
  it('分级成就：到了更高的数就升级', () => {
    const perf = { nominations: 0, nominated: 0, votes: 1, votedOut: 1, votedDemon: 1, days: 3, nights: 3 }
    const plays: PlayRecord[] = Array.from({ length: 10 }, (_, i) => ({ ...play('洗衣妇', false, true), gameId: `g${i}`, perf }))
    const got = gameAchievements(plays, [], 'g0')
    // 第 10 局：局数从初次登场升到常客，连胜 10 从七连胜升到十连胜，投出恶魔第 10 次从火眼金睛升到降妖除魔
    expect(got.find((a) => a.id === 'games')).toMatchObject({ change: 'up', level: 2, have: 10, need: 50 })
    expect(got.find((a) => a.id === 'demonHunter')).toMatchObject({ change: 'up', level: 3, levels: 4, times: 10, have: 10, need: 25 })
    // 第 9 局：还是火眼金睛，只多一次
    expect(gameAchievements(plays, [], 'g1').find((a) => a.id === 'demonHunter')).toMatchObject({ change: 'again', level: 2, times: 9, have: 9, need: 10 })
    // 第 5 局：投出恶魔第 5 次，从猎魔人升到火眼金睛
    const five = plays.slice(5)
    expect(gameAchievements(five, [], 'g5').find((a) => a.id === 'demonHunter')).toMatchObject({ change: 'up', level: 2, times: 5 })
    // 战绩里点开以前的一局：只看那局和更早的，第 5 局（g5）当时升到火眼金睛，第 1 局（g9）是第一次赢、第一次投出恶魔
    expect(gameAchievements(plays, [], 'g5').find((a) => a.id === 'demonHunter')).toMatchObject({ change: 'up', level: 2, times: 5 })
    expect(gameAchievements(plays, [], 'g9').find((a) => a.id === 'wins')).toMatchObject({ change: 'new', level: 1 })
    expect(gameAchievements(plays, [], 'g9').find((a) => a.id === 'demonHunter')).toMatchObject({ change: 'new', level: 1 })
    expect(got.find((a) => a.id === 'streak')).toMatchObject({ change: 'up', level: 4, levels: 4 })
  })
  it('新成就：角色、换角色换阵营、表现、一起玩的人、说书人', () => {
    const perf = { nominations: 0, nominated: 0, votes: 1, votedOut: 1, votedDemon: 0, days: 3, nights: 3 }
    const day = new Date(2026, 10, 20, 20).getTime()
    const plays: PlayRecord[] = [
      // 拿着镇民牌的酒鬼，被提名 3 次，活到最后 3 人赢了，死人票投出恶魔
      { ...play('酒鬼', false, true), team: 'outsider', endedAt: day, perf: { ...perf, nominated: 3, aliveEnd: 3, deadVoteDemon: 1, keyVote: 2, votedTeammate: 1 } },
      // 当恶魔被处决了还赢了；换过两次角色、变成邪恶
      { ...play('小恶魔', true, true), team: 'demon', endedAt: day + 1000, perf: { ...perf, nominated: 1, death: 'executed', deathDay: 2, roleChanges: 2, turned: 'evil', becameDemon: true } },
      // 当爪牙赢，没人提名过；邪恶时误伤队友不算误伤友军
      { ...play('Poisoner', true, true), team: 'minion', endedAt: day + 2000, perf: { ...perf, votedTeammate: 2, passedDemon: true, revived: 1 } },
      { ...play('Lunatic', false, false), team: 'demon', endedAt: day + 3000 },
      { ...play('厨师', false, false), endedAt: day + 4000 },
    ]
    const h = hostedStats([{ id: '1', savedAt: 1, playName: '', players: 7, winner: 'good', days: 2, nights: 2, aliveEnd: 3 }])
    const list = achievements(playStats(plays), h, plays)
    const get = (id: string) => list.find((a) => a.id === id)
    for (const id of ['drunk', 'lunatic', 'target', 'finalThree', 'ghostVote', 'goldenCicada', 'thrice', 'reborn', 'crowned', 'fallen', 'turncoat', 'disguise', 'heir', 'revive', 'marathonDay', 'hostClose']) {
      expect(get(id)?.done, id).toBe(true)
    }
    // 恶魔被舞蛇人换走、自己变成善良赢了，不算后继有人
    const charmed: PlayRecord[] = [{ ...play('舞蛇人', false, true), perf: { ...perf, passedDemon: true } }]
    expect(achievements(playStats(charmed), null, charmed).find((a) => a.id === 'heir')?.done).toBe(false)
    expect(get('keyVote')).toMatchObject({ done: true, times: 2 })
    expect(get('friendlyFire')).toMatchObject({ done: true, times: 1 })
    expect(get('marionette')?.done).toBe(false)
    expect(get('redeemed')?.done).toBe(false)
    expect(get('invisible')?.done).toBe(false)
    expect(get('hours')).toMatchObject({ level: 0, levels: 4, need: 10 })
    expect(new Set(list.map((x) => x.id)).size).toBe(list.length)
  })
  it('更多成就：吃瓜、冷眼旁观、首日斩首、引颈就戮、刀下留人、说书人的赞踩和失败的上帝', () => {
    const perf = { nominations: 1, nominated: 1, votes: 2, votedOut: 1, votedDemon: 0, days: 3, nights: 3 }
    const plays: PlayRecord[] = [
      // 没提名、没被提名、一票没投，活到最后
      { ...play('厨师', false, true), perf: { ...perf, nominations: 0, nominated: 0, votes: 0 } },
      { ...play('洗衣妇', false, true), perf: { ...perf, demonDay1: true, calledDemon: 1, roleChanges: 3 } },
      // 邪恶时第一天恶魔被处决不算首日斩首
      { ...play('投毒者', true, false), team: 'minion', perf: { ...perf, demonDay1: true, death: 'executed', deathDay: 1, selfNomExecuted: 1, blockSaved: 2 } },
    ]
    const hosted = [
      { id: '1', savedAt: 1, playName: '', players: 7, winner: 'good' as const, days: 2, nights: 2, up: 6, down: 0, fiasco: true },
      { id: '2', savedAt: 2, playName: '', players: 7, winner: 'evil' as const, days: 2, nights: 2, up: 3, down: 2 },
      { id: '3', savedAt: 3, playName: '', players: 7, winner: 'evil' as const, days: 2, nights: 2, up: 2, down: 1 },
    ]
    const h = hostedStats(hosted)
    expect(h).toMatchObject({ likes: 11, dislikes: 3, praised: 1, mixed: 1, fiasco: 1 })
    // 说书人结算页：第 3 局带完，口碑升到第一级（11 赞）、又一次众口难调；更晚的局不算
    const got = hostGameAchievements([...hosted.slice(0, 2), { ...hosted[1], id: 'later', savedAt: 9, up: 9 }], hosted[2])
    expect(got.find((a) => a.id === 'hostLikes')).toMatchObject({ change: 'new', level: 1 })
    expect(got.find((a) => a.id === 'host')).toBeUndefined()
    expect(hostGameAchievements([], hosted[0]).map((a) => a.id)).toEqual(expect.arrayContaining(['host', 'hostPraised', 'hostFiasco']))
    const list = achievements(playStats(plays), h, plays)
    const get = (id: string) => list.find((a) => a.id === id)
    for (const id of ['bystander', 'abstainer', 'swiftJustice', 'calledDemon', 'shapeshifter', 'selfSacrifice', 'hostPraised', 'hostMixed', 'hostFiasco']) expect(get(id)?.done, id).toBe(true)
    expect(get('swiftJustice')?.times).toBe(1)
    expect(get('blockSaved')).toMatchObject({ done: true, times: 2 })
    expect(get('hostLikes')).toMatchObject({ level: 1, levels: 4, have: 11, need: 25 })
    // 一天就结束的局不算吃瓜、冷眼旁观
    const short = [{ ...play('厨师', false, true), perf: { ...perf, nominations: 0, nominated: 0, votes: 0, days: 1 } }]
    const s = achievements(playStats(short), null, short)
    expect(s.find((a) => a.id === 'bystander')?.done).toBe(false)
    expect(s.find((a) => a.id === 'abstainer')?.done).toBe(false)
  })
  it('再多一批：连败、翻身、两面派、连着当恶魔、同一个剧本、投票提名、说书人的长局和剧本', () => {
    const perf = { nominations: 1, nominated: 1, votes: 2, votedOut: 1, votedDemon: 0, days: 3, nights: 3 }
    const day = new Date(2026, 10, 20, 20).getTime()
    // 从旧到新：连输 5 局，然后当恶魔赢、再当恶魔赢（同一天善良也赢过）
    const old: PlayRecord[] = [
      ...Array.from({ length: 5 }, (_, i) => ({ ...play('厨师', false, false), endedAt: day - 86400000 * (10 - i) })),
      { ...play('小恶魔', true, true), team: 'demon', endedAt: day, perf: { ...perf, nominated: 3, votes: 3, votedOut: 3 } },
      { ...play('小恶魔', true, false), team: 'demon', endedAt: day + 1000, perf: { ...perf, death: 'executed' as const, deathDay: 1 } },
      { ...play('洗衣妇', false, true), endedAt: day + 2000, perf: { ...perf, nominations: 4, votes: 8, votedOut: 2 } },
    ]
    const plays = old.reverse()
    const hosted = [
      ...['a', 'b', 'c', 'd', 'e'].map((n, i) => ({ id: n, savedAt: i, playName: n, players: 7, winner: 'good' as const, days: 2, nights: 2 })),
      { id: 'f', savedAt: 9, playName: 'a', players: 7, winner: 'evil' as const, days: 6, nights: 6 },
    ]
    const h = hostedStats(hosted)
    expect(h).toMatchObject({ maxDays: 6, longGames: 1 })
    const list = achievements(playStats(plays), h, plays)
    const get = (id: string) => list.find((a) => a.id === id)
    for (const id of ['loseStreak', 'comeback', 'twoFaced', 'demonTwice', 'sharpshooter', 'ironWall', 'demonDown1', 'nomSpree', 'handRaiser', 'hostLong', 'hostScripts']) {
      expect(get(id)?.done, id).toBe(true)
    }
    expect(get('oneScript')).toMatchObject({ done: false, have: 8, need: 20 })
    for (const id of ['loneHero', 'nomExecuted', 'unanimous']) expect(get(id)?.done, id).toBe(false)
    // 孤胆英雄要赢；一致好评要全票、至少 5 票；一呼百应累计 10 次
    const more: PlayRecord[] = [
      { ...play('厨师', false, true), perf: { ...perf, soleGood: true, nomExecuted: 6 }, peerMvp: true, peerVotes: 5, peerVoters: 5 },
      { ...play('厨师', false, false), perf: { ...perf, soleGood: true, nomExecuted: 4 }, peerMvp: true, peerVotes: 3, peerVoters: 3 },
      { ...play('厨师', false, true), peerMvp: true, peerVotes: 5, peerVoters: 6 },
    ]
    const l2 = achievements(playStats(more), null, more)
    expect(l2.find((a) => a.id === 'loneHero')).toMatchObject({ done: true, times: 1 })
    expect(l2.find((a) => a.id === 'unanimous')).toMatchObject({ done: true, times: 1 })
    expect(l2.find((a) => a.id === 'nomExecuted')).toMatchObject({ done: true, have: 10 })
    expect(get('comeback')?.times).toBe(1)
    // 每一票都处决了人才算弹无虚发
    expect(get('sharpshooter')?.times).toBe(1)
  })
  it('角色专属、提名投票、时长、一起玩的人、说书人（第三批）', () => {
    const perf = { nominations: 1, nominated: 1, votes: 2, votedOut: 1, votedDemon: 0, days: 3, nights: 3 }
    const day = new Date(2026, 10, 20, 9).getTime()
    const D = 86400000
    const mate = (evil: boolean) => [{ id: 'm', evil }]
    // 从旧到新，连着 7 天每天一局
    const old: PlayRecord[] = [
      { ...play('猎手', false, true), endedAt: day, perf: { ...perf, slayerShot: true, minutes: 25 }, mates: mate(true) },
      { ...play('Virgin', false, true), endedAt: day + D, perf: { ...perf, virginKill: true, minutes: 200 }, mates: mate(true) },
      { ...play('小恶魔', true, true), team: 'demon', endedAt: day + 2 * D, perf: { ...perf, charmedDemon: true }, mates: mate(false) },
      { ...play('圣徒', false, false), endedAt: day + 3 * D, perf: { ...perf, death: 'executed' as const, deathDay: 1 }, mates: mate(true) },
      { ...play('镇长', false, true), endedAt: day + 4 * D, perf: { ...perf, aliveEnd: 3 }, mates: mate(false) },
      { ...play('投毒者', true, true), team: 'minion', endedAt: day + 5 * D, perf: { ...perf, death: 'executed' as const, deathDay: 2, nominations: 1, calledDemon: 1, clutchDemon: 1, blockSaved: 2 }, mates: mate(true) },
      { ...play('乞丐', false, false), team: 'traveler', playName: 'Bad Moon Rising', endedAt: day + 6 * D, perf: { ...perf, death: 'executed' as const, deathDay: 2, firstNoms: 3, nomDays: 3, votes: 6, nomsTotal: 6, executedByTeam: true }, mates: mate(false) },
    ]
    const plays = old.reverse()
    const h = hostedStats([
      { id: 'a', savedAt: 1, playName: 'x', players: 6, winner: 'good', days: 3, nights: 3, up: 6, down: 0, minutes: 190 },
    ])
    expect(h).toMatchObject({ allLikes: 1, epicGames: 1 })
    const list = achievements(playStats(plays), h, plays)
    const get = (id: string) => list.find((a) => a.id === id)
    for (const id of ['slayerShot', 'virginSword', 'snakeCharmer', 'saintMartyr', 'scapegoat', 'exiled', 'oneShot', 'clutch', 'vanguard', 'fence', 'closeCall', 'teamSacrifice', 'blitz', 'epic', 'dayStreak', 'earlyBird', 'rivals', 'hostAllLikes', 'hostEpic']) {
      expect(get(id)?.done, id).toBe(true)
    }
    // 和 m 前三局都对立（相爱相杀）；同阵营都赢最长连着 2 局（镇长、投毒者），不够 3 局
    expect(get('allies')?.done).toBe(false)
    expect(get('hostMainScript')).toMatchObject({ done: false, have: 1 })
  })
  it('玩家评选 MVP 的成就；炸弹人邪恶没赢不算', () => {
    const perf = { nominations: 0, nominated: 0, votes: 1, votedOut: 1, votedDemon: 0, days: 3, nights: 3 }
    const mvp = (evil: boolean, win: boolean, extra: Partial<PlayRecord> = {}): PlayRecord => ({ ...play('洗衣妇', evil, win), peerMvp: true, peerVotes: 3, peerVoters: 6, ...extra })
    // 新的在前：最近两局都当选（蝉联）
    const plays = [mvp(true, false), mvp(false, true, { perf: { ...perf, death: 'night' } }), { ...play('洗衣妇', false, true), peerMvp: false }]
    const got = achievements(playStats(plays), null, plays)
    const get = (id: string) => got.find((x) => x.id === id)
    expect(get('peerLoseMvp')?.done).toBe(true)
    expect(get('peerEvilMvp')?.done).toBe(true)
    expect(get('peerDeadMvp')?.done).toBe(true)
    expect(get('peerRepeat')?.done).toBe(true)
    expect(get('mvp')?.done).toBe(false)
    const lost = [{ ...play('Boomdandy', true, false), team: 'minion' as const, perf: { ...perf, death: 'executed' as const, aliveEnd: 3 } }]
    expect(achievements(playStats(lost), null, lost).find((x) => x.id === 'boomdandy')?.done).toBe(false)
  })
  it('角色专属（第二批）', () => {
    const perf = { nominations: 1, nominated: 1, votes: 2, votedOut: 1, votedDemon: 0, days: 5, nights: 5 }
    const plays: PlayRecord[] = [
      { ...play('小恶魔', true, true), team: 'demon', perf: { ...perf, scarletHeir: true, possessed: true } },
      { ...play('舞蛇人', false, false), perf: { ...perf, charmedAway: true, hagChanges: 3, witchCurse: true, golemKill: true, professorRevive: true, gunKill: true, philosopherGained: true } },
      { ...play('Mastermind', true, true), team: 'minion', perf: { ...perf, demonExecuted: true }, sawGrimoire: true },
      { ...play('利维坦', true, true), team: 'demon', perf },
    ]
    const list = achievements(playStats(plays), null, plays)
    for (const id of ['scarletHeir', 'charmedAway', 'possessed', 'hagChef', 'witchCurse', 'golemPunch', 'professorRevive', 'mastermind', 'leviathan', 'gunKill', 'philosopher', 'grimoirePeek']) {
      expect(list.find((a) => a.id === id)?.done, id).toBe(true)
    }
    // 利维坦只撑到第 4 天不算
    const short = [{ ...play('利维坦', true, true), team: 'demon', perf: { ...perf, days: 4 } }]
    expect(achievements(playStats(short), null, short).find((a) => a.id === 'leviathan')?.done).toBe(false)
  })
  it('F4 成就和戏法师', () => {
    const perf = { nominations: 0, nominated: 0, votes: 0, votedOut: 0, votedDemon: 0, days: 3, nights: 3 }
    const f4 = (role: string) => ({ ...play(role, false, true), perf })
    const plays: PlayRecord[] = [
      { ...play('厨师', false, false), perf: { ...perf, death: 'executed', deathDay: 1 } },
      { ...play('酒鬼', false, true), team: 'outsider', perf: { ...perf, f4Drunk: true } },
      { ...play('戏法师', false, true), perf: { ...perf, alsaahirCall: true } },
      { ...play('King', false, false), perf: { ...perf, death: 'night' } },
      { ...play('罂粟种植者', false, false), perf },
      { ...play('异端分子', false, true), team: 'outsider', perf },
      { ...play('巫师', true, true), team: 'minion', perf: { ...perf, wizardWish: true } },
      ...['洗衣妇', 'Librarian', '调查员', '事务官', '骑士', '贵族', '钟表匠', '修行者'].map(f4),
    ]
    const list = achievements(playStats(plays), null, plays)
    for (const id of ['f4Day1', 'f4Drunk', 'alsaahir', 'king', 'wizard', 'poppyGrower', 'heretic']) expect(list.find((a) => a.id === id)?.done, id).toBe(true)
    // 9 局 F4（酒鬼那局不算）：情报员，还差 1 局到情报专家
    expect(list.find((a) => a.id === 'f4Plays')).toMatchObject({ done: true, level: 1, have: 9, need: 10 })
    // 第二天被处决、不是 F4 都不算；戏法师那局邪恶赢了不算
    const no: PlayRecord[] = [
      { ...play('厨师', false, false), perf: { ...perf, death: 'executed', deathDay: 2 } },
      { ...play('共情者', false, false), perf: { ...perf, death: 'executed', deathDay: 1 } },
      { ...play('戏法师', false, false), perf: { ...perf, alsaahirCall: true } },
      { ...play('巫师', true, false), team: 'minion', perf: { ...perf, wizardWish: true } },
      { ...play('罂粟种植者', false, true), perf: { ...perf, death: 'night' } },
      { ...play('异端分子', false, false), team: 'outsider', perf },
    ]
    const nope = achievements(playStats(no), null, no)
    for (const id of ['f4Day1', 'alsaahir', 'wizard', 'poppyGrower', 'heretic']) expect(nope.find((a) => a.id === id)?.done, id).toBe(false)
  })
  it('刀不出鞘：精神病患者活了至少 2 个白天，白天没杀人', () => {
    const base = { nominations: 0, nominated: 0, votes: 0, votedOut: 0, votedDemon: 0, days: 3, nights: 3 }
    const got = (perf: Partial<NonNullable<PlayRecord['perf']>>, role = '精神病患者') => {
      const plays: PlayRecord[] = [{ ...play(role, true, true), team: 'minion', perf: { ...base, ...perf } }]
      return achievements(playStats(plays), null, plays).find((a) => a.id === 'psychoCalm')?.done
    }
    expect(got({})).toBe(true)
    expect(got({ death: 'executed', deathDay: 2 })).toBe(true)
    expect(got({ death: 'night', deathDay: 3 })).toBe(true)
    // 杀过人、第一天就死了、第二夜就死了、中途才换成的都不算
    expect(got({ psychoKill: true })).toBe(false)
    expect(got({ death: 'executed', deathDay: 1 })).toBe(false)
    expect(got({ death: 'night', deathDay: 2 })).toBe(false)
    expect(got({ roleChanges: 1 })).toBe(false)
    expect(got({}, '刺客')).toBe(false)
  })
  it('角色专属（第四批）', () => {
    const perf = { nominations: 0, nominated: 0, votes: 0, votedOut: 0, votedDemon: 0, days: 3, nights: 3 }
    const plays: PlayRecord[] = [
      { ...play('小恶魔', true, false), team: 'demon', perf: { ...perf, starPass: true, death: 'night' } },
      { ...play('方古', true, true), team: 'demon', perf: { ...perf, fangJump: true } },
      { ...play('政客', true, true), team: 'outsider', perf },
      { ...play('涡流', true, true), team: 'demon', perf: { ...perf, noExecEnd: true } },
      { ...play('农夫', false, true), perf: { ...perf, farmerPass: true, death: 'night' } },
      { ...play('守鸦人', false, true), perf: { ...perf, death: 'night' } },
      { ...play('贤者', false, false), perf: { ...perf, death: 'night' } },
      { ...play('精神病患者', true, true), team: 'minion', perf: { ...perf, psychoKill: true } },
      { ...play('陌客', false, false), team: 'outsider', perf: { ...perf, death: 'executed' } },
      { ...play('畸形秀演员', false, true), team: 'outsider', perf: { ...perf, mutantExecuted: true, death: 'day' } },
      { ...play('莽夫', true, true), team: 'outsider', perf: { ...perf, turned: 'evil' } },
      { ...play('茶艺师', false, true), perf: { ...perf, neighborsAlive: true } },
      { ...play('炼金术士', false, true), perf },
    ]
    const list = achievements(playStats(plays), null, plays)
    for (const id of ['starPass', 'fangJump', 'politician', 'vortox', 'farmerPass', 'ravenkeeper', 'sage', 'psychopath', 'recluse', 'mutant', 'goon', 'teaLady', 'alchemist']) {
      expect(list.find((a) => a.id === id)?.done, id).toBe(true)
    }
    // 隐士是 Hermit，被处决不算陌客的背锅侠；以前写的“炼金术师”照样算炼金术士
    const old: PlayRecord[] = [{ ...play('隐士', false, false), team: 'outsider', perf: { ...perf, death: 'executed' } }, { ...play('炼金术师', false, true), perf }]
    const names = achievements(playStats(old), null, old)
    expect(names.find((a) => a.id === 'recluse')?.done).toBe(false)
    expect(names.find((a) => a.id === 'alchemist')?.done).toBe(true)
    // 半兽人是 Lycanthrope，不算食人魔（Ogre）的物以类聚
    const lyc: PlayRecord[] = [{ ...play('半兽人', true, true), perf }]
    expect(achievements(playStats(lyc), null, lyc).find((a) => a.id === 'ogre')?.done).toBe(false)
    // 政客没有邪恶标记（还是善良）不算；涡流赢了但最后一天处决了人不算
    const no: PlayRecord[] = [
      { ...play('政客', false, true), team: 'outsider', perf },
      { ...play('涡流', true, true), team: 'demon', perf },
    ]
    const none = achievements(playStats(no), null, no)
    for (const id of ['politician', 'vortox']) expect(none.find((a) => a.id === id)?.done, id).toBe(false)
  })
  it('角色专属（第五批）', () => {
    const perf = { nominations: 0, nominated: 0, votes: 0, votedOut: 0, votedDemon: 0, days: 3, nights: 3 }
    const flags = { atheistExec: true, voudonExec: true, harpyExec: true, yaggaBurst: true, gnomeKill: true, pacifistSave: true, lleechSurvive: true, advocateSave: true, foolSurvive: true, zombuulSurvive: true, judgeCall: true, mezTurn: true, hadikhiaBurst: true, engineerDemon: true, vigorMinion: true, moonchildCurse: true, harlotPair: true, gangsterKill: true, riotBurst: true, choirKing: true, godfatherKill: true, cerenovusExec: true, grandmaPair: true, hatterSwap: true, scapegoatExec: true, poBurst: true, doubleExec: true, bansheeNoms: true, princessSave: true, vizierExec: true, huntsmanSave: true, damselSaved: true, shabalothRevive: true, minstrelHit: true, tinkerDeath: true, barberSwap: true }
    const plays: PlayRecord[] = [
      { ...play('珀', false, false), perf: { ...perf, ...flags } },
      { ...play('无神论者', false, true), perf: { ...perf, atheistExec: true } },
      { ...play('哥布林', true, true), team: 'minion', perf: { ...perf, death: 'executed' } },
      { ...play('Boomdandy', true, true), team: 'minion', perf: { ...perf, death: 'executed', aliveEnd: 3 } },
      { ...play('呆瓜', false, true), team: 'outsider', perf: { ...perf, death: 'day' } },
      { ...play('召唤师', true, true), team: 'minion', perf: { ...perf, summoned: true } },
      { ...play('食人魔', true, true), team: 'outsider', perf },
      { ...play('镇长', false, true), perf: { ...perf, noExecEnd: true, aliveEnd: 3 } },
      { ...play('异教领袖', true, true), perf: { ...perf, turned: 'evil' } },
      { ...play('疯子', false, true), team: 'outsider', perf: { ...perf, death: 'executed' } },
    ]
    const list = achievements(playStats(plays), null, plays)
    for (const id of ['poBurst', 'butcher', 'banshee', 'princess', 'goblin', 'vizier', 'boomdandy', 'huntsman', 'damsel', 'shabaloth', 'minstrel', 'tinker', 'klutz', 'barber', 'summoner', 'riot', 'choirboy', 'godfather', 'cerenovus', 'grandmother', 'hatter', 'ogre', 'scapegoatTraveler', 'mayorStandoff', 'hadikhia', 'engineer', 'vigormortis', 'moonchild', 'cultLeader', 'harlot', 'gangster', 'lunaticExecuted', 'pacifist', 'lleech', 'devilsAdvocate', 'fool', 'zombuul', 'judge', 'mezepheles', 'atheist', 'voudon', 'harpy', 'yaggababble', 'gnome']) {
      expect(list.find((a) => a.id === id)?.done, id).toBe(true)
    }
    // 哥布林被处决但邪恶输了、呆瓜死了善良也输了不算
    const no: PlayRecord[] = [
      { ...play('哥布林', true, false), team: 'minion', perf: { ...perf, death: 'executed' } },
      { ...play('呆瓜', false, false), team: 'outsider', perf: { ...perf, death: 'day' } },
    ]
    const none = achievements(playStats(no), null, no)
    for (const id of ['goblin', 'klutz']) expect(none.find((a) => a.id === id)?.done, id).toBe(false)
  })
  it('稀有：手挑的；分级的到了最高一级', () => {
    expect(isRare('slayerShot', 0)).toBe(true)
    expect(isRare('hagChef', 1)).toBe(false)
    expect(isRare('games', 3)).toBe(false)
    expect(isRare('games', 4)).toBe(true)
  })
  it('玩家评选的 MVP 和 AI 的分开算：次数、得票、分级成就', () => {
    const plays: PlayRecord[] = [
      { ...play('厨师', false, true), gameId: 'p0', peerMvp: true, peerVotes: 4, mvp: ['win'] },
      { ...play('僧侣', false, false), gameId: 'p1', peerMvp: false, peerVotes: 1 },
      play('镇长', false, true),
      ...Array.from({ length: 4 }, (_, i) => ({ ...play('士兵', false, true), gameId: `p${i + 2}`, peerMvp: true, peerVotes: 2 })),
    ]
    const s = playStats(plays)
    expect(s.peerMvp).toEqual({ games: 6, mvp: 5, votes: 13 })
    expect(s.mvp.win).toBe(1)
    const all = achievements(s, null, plays)
    const get = (id: string) => all.find((a) => a.id === id)
    expect(get('peerMvp')).toMatchObject({ level: 3, levels: 4, times: 5, need: 10 })
    // 得票加起来 13 张：小有名气
    expect(get('peerVotes')).toMatchObject({ level: 1, have: 13, need: 25 })
    expect(get('peerGoodMvp')).toMatchObject({ done: true, times: 5 })
    expect(get('peerBothSides')?.done).toBe(false)
    // p2～p5 连着四局：连着三局的有两段
    expect(get('peerThree')).toMatchObject({ done: true, times: 2 })
    // AI 评的分级，p0 同一局两边都评了
    expect(get('mvp')).toMatchObject({ level: 1, levels: 4, times: 1, need: 3 })
    expect(get('doubleMvp')).toMatchObject({ done: true, times: 1 })
    // 最新一局（p0）是第 5 次当选，从人气之星升到众望所归
    expect(gameAchievements(plays, [], 'p0').find((a) => a.id === 'peerMvp')).toMatchObject({ change: 'up', level: 3 })
    expect(gameAchievements(plays, [], 'p1').find((a) => a.id === 'peerMvp')).toBeUndefined()
  })

  it('没有战绩时胜率是 0', () => {
    expect(winRate(playStats([]))).toBe(0)
  })
})
