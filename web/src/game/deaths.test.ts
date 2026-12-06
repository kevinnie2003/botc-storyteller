// 被处决、被流放的判断：npm test
import { describe, expect, it } from 'vitest'
import { deathKinds, executionOf } from './deaths'
import type { GameLogEntry } from './types'

let n = 0
const log = (type: number, messager = 0, playerNumbers: number[] = [], playerCharacters: string[] = []) =>
  ({ id: `d${n++}`, timestamp: n, type, messager, playerNumbers, playerCharacters, message: '', source: '', characterName: '', logText: '', audioURL: '', playerTeams: [] as number[] }) as GameLogEntry

describe('被处决', () => {
  it('当天得票最多的被提名者白天死了才算；别的人白天死、夜里死都不算', () => {
    const exec = log(6, 3, [3]), shot = log(6, 5, [5]), night = log(6, 4, [4])
    const kinds = deathKinds([log(9), log(10), log(4, 1, [1, 3]), log(5, 1, [1, 2, 4], ['a', 'b', 'c']), log(4, 2, [2, 4]), log(5, 2, [2], ['a']), exec, shot, log(11), night])
    expect(kinds.get(exec.id)).toBe('被处决')
    expect(kinds.has(shot.id)).toBe(false)
    expect(kinds.has(night.id)).toBe(false)
  })
  it('一天处决两次（屠夫）：第二次只和第一次处决之后的提名比', () => {
    const first = log(6, 3, [3]), second = log(6, 6, [6])
    const kinds = deathKinds([log(9), log(10), log(4, 1, [1, 3]), log(5, 1, [1, 2, 4, 5], ['a', 'b', 'c', 'd']), first, log(4, 2, [2, 6]), log(5, 2, [2, 4], ['a', 'b']), second])
    expect(kinds.get(first.id)).toBe('被处决')
    expect(kinds.get(second.id)).toBe('被处决')
  })
  it('executionOf：平票的都算得票最多，0 票不算', () => {
    const today = [{ nominee: 3, votes: 4 }, { nominee: 5, votes: 4 }, { nominee: 6, votes: 0 }]
    expect(executionOf(today, 0, 5)?.nominee).toBe(5)
    expect(executionOf(today, 2, 6)).toBeUndefined()
    expect(executionOf(today, 1, 3)).toBeUndefined()
  })
})
