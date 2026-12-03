// 玩家战绩的统计：npm test
import { describe, expect, it } from 'vitest'
import { playStats, winRate } from './stats'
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
  it('没有战绩时胜率是 0', () => {
    expect(winRate(playStats([]))).toBe(0)
  })
})
