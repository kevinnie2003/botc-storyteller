import { describe, expect, it } from 'vitest'
import { defaultCharacter, type Character, type Reminder } from './types'
import { aliveLog, deathVotesAfterToggle, tagLog } from './seatLogs'

const ch = (name: string, team: string): Character => ({ ...defaultCharacter, name, team })
const tag: Reminder = { from: '投毒者', effect: '中毒', team: 2, isGlobal: false, playerId: 4, isReversed: false }
const K = ['message', 'messager', 'source', 'type', 'characterName', 'playerNumbers', 'playerCharacters', 'playerTeams']
const pick = (l: object) => Object.fromEntries(K.map((k) => [k, (l as Record<string, unknown>)[k]]))

describe('座位的记录', () => {
  it('死亡、复活', () => {
    expect(pick(aliveLog(2, ch('圣徒', 'outsider'), false))).toEqual({
      message: '', messager: 3, source: '说书人', type: 6, characterName: '圣徒', playerNumbers: [3], playerCharacters: ['圣徒'], playerTeams: [1],
    })
    expect(aliveLog(2, ch('圣徒', 'outsider'), true).type).toBe(12)
  })
  it('座位上的标签移除、倒置', () => {
    expect(pick(tagLog('remove', 1, tag, ch('厨师', 'townsfolk')))).toEqual({
      message: '中毒', messager: 2, source: '投毒者', type: 14, characterName: '厨师',
      playerNumbers: [2], playerCharacters: ['厨师', '投毒者'], playerTeams: [0, 2],
    })
    expect(tagLog('reverse', 1, tag, ch('厨师', 'townsfolk')).type).toBe(15)
  })
  it('全局标签移除、倒置', () => {
    expect(pick(tagLog('remove', 'global', tag))).toEqual({
      message: '中毒', messager: -10, source: '投毒者', type: 17, characterName: '全局',
      playerNumbers: [4], playerCharacters: ['投毒者'], playerTeams: [2],
    })
    expect(tagLog('reverse', 'global', tag).type).toBe(18)
  })
  it('死人票', () => {
    expect(deathVotesAfterToggle([true, false], 1, true, false)).toEqual([true, true])
    expect(deathVotesAfterToggle([true, true], 1, false, true)).toEqual([true, false])
    expect(deathVotesAfterToggle([true, true], 1, false, false)).toEqual([true, true])
    expect(deathVotesAfterToggle([true], 3, false, true)).toEqual([true])
  })
})
