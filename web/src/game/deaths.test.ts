// 被处决、被流放的判断：npm test
import { describe, expect, it } from 'vitest'
import { deathKinds, executionOf, publicDeaths, voteText } from './deaths'
import type { GameLogEntry } from './types'

let n = 0
const log = (type: number, messager = 0, playerNumbers: number[] = [], playerCharacters: string[] = []) =>
  ({ id: `d${n++}`, timestamp: n, type, messager, playerNumbers, playerCharacters, message: '', source: '', characterName: '', logText: '', audioURL: '', playerTeams: [] as number[] }) as GameLogEntry

describe('投票写成文字', () => {
  it('加票、减票（一票一条）合成一项，票数是加减后的', () => {
    const marks = ['甲', '说', ...Array(12).fill('正'), '负']
    const text = voteText(log(5, 1, [2, 21, ...Array(13).fill(21)], marks))
    expect(text).toBe('投票：2号 甲、说书人、额外的 12 票、负票（共 13 票）')
    expect(voteText(log(5, 1, [2, 21], ['甲', '正']))).toBe('投票：2号 甲、额外的一票（共 2 票）')
  })
})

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
  it('流放的票不和处决的票比：流放没过、票数更高，3 票被处决的照样算；流放了也不影响后面的处决', () => {
    const exile = (from: number, to: number) => ({ ...log(4, from, [from, to]), exile: true }) as GameLogEntry
    const a = log(6, 3, [3])
    const failed = deathKinds([log(9), log(10), exile(1, 7), log(5, 1, [1, 2, 4, 5], ['a', 'b', 'c', 'd']), log(4, 1, [1, 3]), log(5, 1, [1, 2, 4], ['a', 'b', 'c']), a])
    expect(failed.get(a.id)).toBe('被处决')
    const b = log(6, 3, [3]), out = log(6, 7, [7])
    const passed = deathKinds([log(9), log(10), log(4, 1, [1, 3]), log(5, 1, [1, 2, 4], ['a', 'b', 'c']), exile(1, 7), log(5, 1, [1, 2, 4, 5], ['a', 'b', 'c', 'd']), out, b])
    expect(passed.get(out.id)).toBe('被流放')
    expect(passed.get(b.id)).toBe('被处决')
  })
  it('executionOf：平票的都算得票最多，0 票不算', () => {
    const today = [{ nominee: 3, votes: 4 }, { nominee: 5, votes: 4 }, { nominee: 6, votes: 0 }]
    expect(executionOf(today, 0, 5)?.nominee).toBe(5)
    expect(executionOf(today, 2, 6)).toBeUndefined()
    expect(executionOf(today, 1, 3)).toBeUndefined()
  })
})

describe('给玩家看的死亡', () => {
  const at = (e: GameLogEntry, ms: number) => ({ ...e, timestamp: ms })
  it('被处决、夜里死、天亮后马上点死的算昨晚，复活了的不算', () => {
    const logs = [
      at(log(9), 0), at(log(10), 1000),
      at(log(4, 1, [1, 3]), 2000), at(log(5, 1, [1, 2, 4], ['a', 'b', 'c']), 3000), at(log(6, 3, [3]), 4000),
      at(log(11), 5000), at(log(6, 5, [5]), 6000), at(log(6, 2, [2]), 6500),
      at(log(10), 10_000), at(log(6, 4, [4]), 20_000), at(log(12, 2, [2]), 21_000),
      // 有人提名之后白天死的（比如猎手开枪）是白天死的
      at(log(4, 6, [6, 1]), 30_000), at(log(6, 7, [7]), 40_000),
    ]
    const alive = [true, true, false, false, false, true, false, true]
    expect(publicDeaths(logs, alive)).toEqual([
      { seat: 2, cause: 'executed', night: false, n: 1 },
      { seat: 3, cause: 'died', night: true, n: 2 },
      { seat: 4, cause: 'died', night: true, n: 2 },
      { seat: 6, cause: 'died', night: false, n: 2 },
    ])
  })
  it('天亮 3 分钟后才点死的算白天；没有死亡记录的只写死了', () => {
    const logs = [at(log(9), 0), at(log(10), 1000), at(log(6, 1, [1]), 1000 + 4 * 60_000)]
    expect(publicDeaths(logs, [false, false])).toEqual([{ seat: 0, cause: 'died', night: false, n: 1 }, { seat: 1, cause: 'died' }])
  })
})

describe('2026-12-22 检查出来的', () => {
  const vote = (by: number, voters: number[], extra: Partial<GameLogEntry> = {}) => ({ ...log(5, by, voters, voters.map(() => 'x')), ...extra })
  const nominate = (by: number, who: number, exile = false) => ({ ...log(4, by, [by, who]), ...(exile ? { exile: true } : {}) })
  const mark = (who: number, source: string, message: string) => ({ ...log(1, who), source, message })

  it('提名贞洁者当场死的是被处决；之后别人的票只和这之后的比', () => {
    const virgin = log(6, 2, [2]), later = log(6, 5, [5])
    const kinds = deathKinds([log(9), log(10), nominate(1, 5), vote(1, [1, 2]), virgin, mark(4, '贞洁者', '失去能力'), later])
    expect(kinds.get(virgin.id)).toBe('被处决')
    expect(kinds.has(later.id)).toBe(false)
    expect(publicDeaths([log(9), log(10), virgin, mark(4, '贞洁者', '失去能力')], [true, false])).toMatchObject([{ seat: 1, cause: 'executed', night: false, n: 1 }])
  })
  it('流放的票不到全部玩家的一半：之后当天死了不算被流放；够了才算；以前的记录没写人数，有人投就算', () => {
    const death = log(6, 3, [3])
    const day = (v: GameLogEntry) => deathKinds([log(9), log(10), nominate(1, 3, true), v, death]).get(death.id)
    expect(day(vote(1, [1, 2], { players: 8 }))).toBeUndefined()
    expect(day(vote(1, [1, 2, 4, 5], { players: 8 }))).toBe('被流放')
    expect(day(vote(1, [1]))).toBe('被流放')
  })
  it('误点复活、马上又点死：还是原来那次死亡', () => {
    const night = log(6, 2, [2])
    expect(publicDeaths([log(9), log(10), log(11), night, log(10), log(12, 2), log(6, 2, [2])], [true, false])).toEqual([{ seat: 1, cause: 'died', night: true, n: 2 }])
  })
})
