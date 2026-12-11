import { describe, expect, it } from 'vitest'
import { nextToWake, restsWhenDead, tonight } from './nightOrder'
import type { GameLogEntry, OrderInfo } from './types'

const row = (playerID: number, characterName: string): OrderInfo => ({ order: 1, reminder: '', playerID, imageURL: '', characterName, team: 'townsfolk' })
const log = (type: number, messager = 0, characterName = '', playerNumbers?: number[]) => ({ type, messager, characterName, playerNumbers }) as GameLogEntry
const rows = [row(-2, '所有爪牙'), row(3, '投毒者'), row(0, '洗衣妇'), row(6, '守鸦人')]
const never = () => false

describe('夜晚顺序“下一个”', () => {
  it('只算最后一次入夜之后叫过的、死的', () => {
    const t = tonight([log(9), log(2, 4, '投毒者'), log(6, 0, '', [1]), log(10), log(11), log(2, 4, '投毒者'), log(6, 0, '', [7])])
    expect([...t.woken]).toEqual(['3|投毒者'])
    expect([...t.died]).toEqual([6])
    expect(tonight([log(11), log(2, 4, '投毒者'), log(10)]).woken.size).toBe(0)
  })
  it('从头开始、接着正在叫的往下、叫完了没有', () => {
    expect(nextToWake(rows, -666, new Set(), never)?.characterName).toBe('所有爪牙')
    expect(nextToWake(rows, 3, new Set(), never)?.characterName).toBe('洗衣妇')
    expect(nextToWake(rows, 6, new Set(), never)).toBeUndefined()
  })
  it('正在叫的不在列表里时，从今晚叫过的最后一个往后', () => {
    expect(nextToWake(rows, -666, new Set(['3|投毒者']), never)?.characterName).toBe('洗衣妇')
  })
  it('回头点了前面的人，叫过的不再叫', () => {
    expect(nextToWake(rows, -2, new Set(['-2|所有爪牙', '3|投毒者']), never)?.characterName).toBe('洗衣妇')
  })
  it('跳过不用叫的', () => {
    expect(nextToWake(rows, 3, new Set(), (r) => r.playerID === 0)?.characterName).toBe('守鸦人')
  })
  it('死人：能力死后才用的、保留能力的不跳', () => {
    expect(restsWhenDead('每个夜晚，你要选择一名玩家：他在当晚和明天白天中毒。', [])).toBe(true)
    expect(restsWhenDead('每个夜晚*，你要选择一名玩家：他死亡。如果你以这种方式自杀，一名爪牙会变成小恶魔。', [])).toBe(true)
    expect(restsWhenDead('当你首次死亡后，你仍存活，但会被当作死亡。', [])).toBe(false)
    expect(restsWhenDead('每个夜晚，你要选择一名玩家：他中毒。', ['保留能力'])).toBe(false)
    expect(restsWhenDead('每个夜晚，你要选择一名玩家：他中毒。', ['失去能力', '没有能力'])).toBe(true)
    expect(restsWhenDead('The 1st time you die, you live but register as dead.', [])).toBe(false)
    // 守鸦人只在死的那晚叫（那晚算今晚刚死的，本来就不跳）
    expect(restsWhenDead('If you die at night, you are woken to choose a player.', [])).toBe(true)
  })
})
