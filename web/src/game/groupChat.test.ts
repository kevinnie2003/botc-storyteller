import { describe, expect, it } from 'vitest'
import type { GroupInfo } from '../net/protocol'
import type { GameLogEntry } from './types'
import { groupLines, mergeGroups, phaseAt, withoutGroups } from './groupChat'

const T = 1_796_700_000_000
const log = (type: number, min: number) => ({ type, timestamp: T + min * 60_000 }) as GameLogEntry
const msg = (id: string, from: number, min: number, text = id) => ({ id, from, text, at: T + min * 60_000 })
const evil = (messages: GroupInfo['messages'], seats = [2, 7]): GroupInfo => ({ id: 'g1', name: '邪恶', seats, messages })

describe('群聊存进这一局', () => {
  it('同一条不重复记，房间里挤掉的、解散了的群都留着', () => {
    const a = mergeGroups([], [evil([msg('a', 2, 1)])])
    const b = mergeGroups(a, [evil([msg('b', 7, 2)], [2, 4])])
    expect(b[0].messages.map((m) => m.id)).toEqual(['a', 'b'])
    expect(b[0].seats).toEqual([2, 4, 7])
    expect(mergeGroups(b, [])).toBe(b)
    expect(mergeGroups(b, [evil([msg('a', 2, 1), msg('b', 7, 2)])])).toBe(b)
  })
  it('没人说话的群不记，结束游戏以后说的不记', () => {
    expect(mergeGroups([], [evil([])])).toEqual([])
    expect(mergeGroups([], [evil([msg('a', 2, 1), msg('late', 2, 90)])], T + 60 * 60_000)[0].messages.map((m) => m.id)).toEqual(['a'])
  })
  it('按记录的时间认是第几夜、第几天', () => {
    const logs = [log(1, 0), log(9, 5), log(10, 20), log(11, 40), log(10, 60)]
    expect([1, 6, 21, 41, 61].map((m) => phaseAt(logs, T + m * 60_000))).toEqual(['', '第1夜', '第1天', '第2夜', '第2天'])
    expect(groupLines([evil([msg('b', 7, 41), msg('a', 2, 6)])], logs).map((l) => [l.id, l.phase])).toEqual([['a', '第1夜'], ['b', '第2夜']])
  })
  it('发给玩家以前去掉', () => {
    expect(withoutGroups({ playName: 'x', groupChats: [evil([msg('a', 2, 1)])] })).toEqual({ playName: 'x' })
    expect(withoutGroups(null)).toBe(null)
  })
})
