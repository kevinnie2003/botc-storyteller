// 整局记录只看一个座位：npm test
import { describe, expect, it } from 'vitest'
import { logsOfSeat } from './logSeat'
import type { GameLogEntry } from './types'

let n = 0
const L = (type: number, messager = 0, extra: Partial<GameLogEntry> = {}) =>
  ({ id: `s${n++}`, timestamp: n, type, messager, playerNumbers: [], playerCharacters: [], message: '', source: '', characterName: '', logText: '', audioURL: '', playerTeams: [], ...extra }) as GameLogEntry

describe('只看一个座位', () => {
  it('留下他的角色、被唤醒、标签、发言、发给他的、提名和那次投票、死亡；空着的分段标题去掉', () => {
    const logs = [
      L(0, 3), L(0, 4), L(8), L(9),
      L(2, 3), L(2, 4),
      L(1, 4, { playerNumbers: [2] }), // 3号（从 0 数是 2）的角色给 4号放的标签
      L(3, 21, { message: '发给3号：你得知 1', sentTo: 3 }), L(3, 21, { message: '发给4号：你得知 0', sentTo: 4 }),
      L(10),
      L(4, 1, { playerNumbers: [1, 3] }), L(5, 1, { playerNumbers: [1, 2] }),
      L(4, 2, { playerNumbers: [2, 5] }), L(5, 2, { playerNumbers: [2, 3, 5] }),
      L(4, 2, { playerNumbers: [2, 6] }), L(5, 2, { playerNumbers: [2] }),
      L(6, 3, { playerNumbers: [3] }),
      L(11), L(2, 4),
    ]
    const kept = [...logsOfSeat(logs, 2)].sort((a, b) => a - b)
    expect(kept).toEqual([0, 3, 4, 6, 7, 9, 10, 11, 12, 13, 16])
  })
})
