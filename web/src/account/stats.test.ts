// 玩家战绩的统计：npm test
import { describe, expect, it } from 'vitest'
import { achievements, gameAchievements, hostedStats, playStats, winRate } from './stats'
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
    expect(h).toEqual({ games: 3, finished: 2, goodWins: 1, evilWins: 1, avgPlayers: 9, avgDays: 3.5, avgMinutes: 80, totalMinutes: 80, scripts: [{ name: '暗流涌动', games: 2 }], maxPlayers: 10, bigGames: 0, closeGames: 0 })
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
    expect(get2('loseMvp')).toMatchObject({ done: false })
    expect(get2('loseMvp')?.times).toBeUndefined()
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
    // 第 10 局：局数从初次登场升到常客，连胜 10 从五连胜升到十连胜；投出恶魔已经是最高一级（火眼金睛），只多一次
    expect(got.find((a) => a.id === 'games')).toMatchObject({ change: 'up', level: 2, have: 10, need: 50 })
    expect(got.find((a) => a.id === 'demonHunter')).toMatchObject({ change: 'again', level: 2, levels: 2, times: 10, have: 5, need: 5 })
    // 第 5 局：投出恶魔第 5 次，从猎魔人升到火眼金睛
    const five = plays.slice(5)
    expect(gameAchievements(five, [], 'g5').find((a) => a.id === 'demonHunter')).toMatchObject({ change: 'up', level: 2, times: 5 })
    // 战绩里点开以前的一局：只看那局和更早的，第 5 局（g5）当时升到火眼金睛，第 1 局（g9）是第一次赢、第一次投出恶魔
    expect(gameAchievements(plays, [], 'g5').find((a) => a.id === 'demonHunter')).toMatchObject({ change: 'up', level: 2, times: 5 })
    expect(gameAchievements(plays, [], 'g9').find((a) => a.id === 'wins')).toMatchObject({ change: 'new', level: 1 })
    expect(gameAchievements(plays, [], 'g9').find((a) => a.id === 'demonHunter')).toMatchObject({ change: 'new', level: 1 })
    expect(got.find((a) => a.id === 'streak')).toMatchObject({ change: 'up', level: 3, levels: 3 })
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
    expect(get('keyVote')).toMatchObject({ done: true, times: 2 })
    expect(get('friendlyFire')).toMatchObject({ done: true, times: 1 })
    expect(get('marionette')?.done).toBe(false)
    expect(get('redeemed')?.done).toBe(false)
    expect(get('invisible')?.done).toBe(false)
    expect(get('hours')).toMatchObject({ level: 0, levels: 3, need: 10 })
    expect(new Set(list.map((x) => x.id)).size).toBe(list.length)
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
    expect(achievements(s, null, plays).find((a) => a.id === 'peerMvp')).toMatchObject({ level: 2, levels: 3, times: 5, need: 20 })
    // 最新一局（p0）当选，从众望所归升到人气之星
    expect(gameAchievements(plays, [], 'p0').find((a) => a.id === 'peerMvp')).toMatchObject({ change: 'up', level: 2 })
    expect(gameAchievements(plays, [], 'p1').find((a) => a.id === 'peerMvp')).toBeUndefined()
  })

  it('没有战绩时胜率是 0', () => {
    expect(winRate(playStats([]))).toBe(0)
  })
})
