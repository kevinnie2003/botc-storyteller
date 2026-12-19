import { describe, expect, it } from 'vitest'
import type { Character, Reminder } from './types'
import { defaultCharacter } from './types'
import { addSeat, canDropLastSeat, dropLastSeat, openingLogs, randomDeal, restoreLastSeat, shuffle, type SeatColumns } from './seats'

const ch = (name: string, team: string): Character => ({ ...defaultCharacter, name, team })
const tf = (n: number) => Array.from({ length: n }, (_, i) => ch(`镇民${i}`, 'townsfolk'))
const script = [...tf(13), ch('外A', 'outsider'), ch('外B', 'outsider'), ch('外C', 'outsider'), ch('外D', 'outsider'),
  ch('爪A', 'minion'), ch('爪B', 'minion'), ch('爪C', 'minion'), ch('爪D', 'minion'), ch('小恶魔', 'demon')]

function seeded(seed: number) {
  let x = seed
  return () => { x = (x * 1103515245 + 12345) % 2147483648; return x / 2147483648 }
}

function cols(n: number, gameState = 0): SeatColumns {
  return {
    playerCount: n, aliveCount: n, gameState,
    playersAssignedCharacters: Array.from({ length: n }, (_, i) => ch(`镇民${i}`, 'townsfolk')),
    playersStates: Array.from({ length: n }, () => []),
    playersIsAlive: Array.from({ length: n }, () => true),
    playersHasDeathVote: Array.from({ length: n }, () => true),
    allLogs: [],
  }
}

describe('加减座位', () => {
  it('配版时加座位不记记录', () => {
    const r = addSeat(cols(5))
    expect(r.playerCount).toBe(6)
    expect(r.aliveCount).toBe(6)
    expect(r.playersAssignedCharacters?.at(-1)).toEqual(defaultCharacter)
    expect(r.allLogs).toEqual([])
    expect(r.joinLog).toBeUndefined()
  })
  it('游戏开始后加座位记一条“进入游戏”', () => {
    const r = addSeat(cols(7, 2))
    expect(r.joinLog).toMatchObject({ type: 7, messager: 8, playerNumbers: [8], source: '说书人' })
    expect(r.allLogs).toHaveLength(1)
  })
  it('开始后只能去掉没发角色的最后一位', () => {
    const s = cols(7, 2)
    expect(canDropLastSeat(s)).toBe(false)
    expect(canDropLastSeat({ ...s, gameState: 0 })).toBe(true)
    const added = { ...s, ...addSeat(s) } as SeatColumns
    expect(canDropLastSeat(added)).toBe(true)
    expect(canDropLastSeat(cols(0))).toBe(false)
  })
  it('去掉再放回，和原来一样（连同那条记录的位置）', () => {
    const s0 = cols(7, 2)
    const s1 = { ...s0, ...addSeat(s0) } as SeatColumns
    s1.allLogs = [{ ...s1.allLogs[0] }, { ...s1.allLogs[0], id: 'x', type: 10 }]
    s1.playersIsAlive = [...s1.playersIsAlive.slice(0, -1), false]
    s1.aliveCount = 7
    const { next, removed } = dropLastSeat(s1)
    expect(next.playerCount).toBe(7)
    expect(next.aliveCount).toBe(7)
    expect(next.allLogs).toHaveLength(1)
    expect(removed.log?.[0]).toBe(0)
    const back = { ...s1, ...next, ...restoreLastSeat({ ...s1, ...next } as SeatColumns, removed) }
    expect(back).toEqual(s1)
  })
})

describe('随机发角色', () => {
  it('按人数的默认配置发，伪装是没发出去的善良角色', () => {
    for (const n of [5, 7, 10, 15]) {
      const { seats, bluffs } = randomDeal(script, n, seeded(n))
      expect(seats).toHaveLength(n)
      const count = (team: string) => seats.filter((c) => c.team === team).length
      expect(count('demon')).toBe(1)
      expect(count('minion')).toBe(n >= 13 ? 3 : n >= 10 ? 2 : 1)
      expect(new Set(seats.map((c) => c.name)).size).toBe(n)
      expect(bluffs).toHaveLength(3)
      for (const b of bluffs) {
        expect(['townsfolk', 'outsider']).toContain(b.team)
        expect(seats.some((c) => c.name === b.name)).toBe(false)
      }
    }
  })
  it('剧本里某类不够时重复，没有时发空牌', () => {
    const small = [...tf(3), ch('小恶魔', 'demon')]
    const { seats } = randomDeal(small, 7, seeded(1))
    expect(seats.filter((c) => c.team === 'townsfolk')).toHaveLength(5)
    expect(seats.filter((c) => c.name === '')).toHaveLength(1) // 没有爪牙
  })
  it('打乱不丢不重', () => {
    const a = [1, 2, 3, 4, 5, 6, 7, 8]
    expect(shuffle(a, seeded(3)).sort()).toEqual(a)
  })
})

describe('开始游戏的记录', () => {
  it('每个座位的角色和标签，伪装，游戏开始、第一夜', () => {
    const poisoned: Reminder = { from: '投毒者', effect: '中毒', team: 2, isGlobal: false, playerId: 2, isReversed: false }
    const logs = openingLogs([ch('洗衣妇', 'townsfolk'), ch('投毒者', 'minion')], [[poisoned], []],
      [ch('厨师', 'townsfolk'), defaultCharacter, ch('圣徒', 'outsider')])
    expect(logs.map((l) => [l.type, l.messager, l.message])).toEqual([
      [0, 1, '获得角色：洗衣妇'], [1, 1, '中毒'], [0, 2, '获得角色：投毒者'],
      [13, 0, ''], [13, 0, ''], [8, 0, '游戏开始'], [9, 0, '第一夜'],
    ])
    expect(logs[0]).toMatchObject({ playerCharacters: ['洗衣妇'], playerTeams: [0], source: '说书人' })
    expect(logs[1]).toMatchObject({ source: '投毒者', characterName: '洗衣妇', playerNumbers: [2], playerCharacters: ['洗衣妇', '投毒者'], playerTeams: [0, 2] })
    expect(logs[4]).toMatchObject({ playerCharacters: ['圣徒'], playerTeams: [1] })
  })
})
