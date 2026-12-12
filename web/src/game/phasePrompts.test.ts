// 入夜、天亮时的提醒：npm test
import { describe, expect, it } from 'vitest'
import { markedDead, waitingExecution, withoutDeathTags } from './phasePrompts'
import type { GameLogEntry, Reminder } from './types'

let n = 0
const L = (type: number, messager = 0, extra: Partial<GameLogEntry> = {}) =>
  ({ id: `p${n++}`, timestamp: n, type, messager, playerNumbers: [], playerCharacters: [], message: '', source: '', characterName: '', logText: '', audioURL: '', playerTeams: [], ...extra }) as GameLogEntry
const tag = (effect: string, isReversed = false) => ({ from: '小恶魔', effect, team: 3, isGlobal: false, playerId: 5, isReversed }) as Reminder

describe('入夜时处决台上的人', () => {
  const alive = Array(7).fill(true)
  const day = [L(10), L(4, 1, { playerNumbers: [1, 3] }), L(5, 1, { playerNumbers: [1, 2, 4, 5], playerCharacters: ['a', 'b', 'c', 'd'] })]
  it('过半上了处决台、还活着的就提醒', () => {
    expect(waitingExecution(day, alive, 7)).toBe(2)
  })
  it('已经处决了、平票、没过半的不提醒', () => {
    const dead = [...alive]; dead[2] = false
    expect(waitingExecution([...day, L(6, 3, { playerNumbers: [3] })], dead, 6)).toBe(-1)
    expect(waitingExecution([...day, L(4, 2, { playerNumbers: [2, 6] }), L(5, 2, { playerNumbers: [1, 2, 4, 5], playerCharacters: ['a', 'b', 'c', 'd'] })], alive, 7)).toBe(-1)
    expect(waitingExecution([L(10), L(4, 1, { playerNumbers: [1, 3] }), L(5, 1, { playerNumbers: [1], playerCharacters: ['a'] })], alive, 7)).toBe(-1)
  })
})

describe('天亮时挂着死亡标签的人', () => {
  it('活着、挂着没倒置的“死亡”才算；“死于今日”这类不算', () => {
    const states = [[tag('死亡')], [tag('Dead')], [tag('死亡', true)], [tag('死于今日')], [tag('死亡')]]
    expect(markedDead(states, [true, true, true, true, false])).toEqual([0, 1])
  })
})

describe('天亮点死后移除“死亡”标签', () => {
  it('只移除点死的座位上没倒置的“死亡”，别的标签、别的座位不动', () => {
    const states = [[tag('死亡'), tag('中毒')], [tag('死亡')], [tag('死亡', true)]]
    expect(withoutDeathTags(states, [0, 2])).toEqual([[tag('中毒')], [tag('死亡')], [tag('死亡', true)]])
  })
})
