import { describe, expect, it } from 'vitest'
import { bluffChoices, bluffTrio, namesInPlay } from './bluffs'
import { defaultCharacter, type Character, type Reminder } from './types'

const ch = (name: string, team = 'townsfolk'): Character => ({ ...defaultCharacter, id: name, name, team })
const mark = (from: string, effect: string): Reminder => ({ from, effect, team: 1, isGlobal: true, playerId: -1, isReversed: false })

describe('恶魔伪装', () => {
  it('存下来的一定是三个：少了、中间空着的补空牌，多了的不要', () => {
    const a = ch('厨师'), b = ch('士兵')
    expect(bluffTrio([a])).toEqual([a, defaultCharacter, defaultCharacter])
    expect(bluffTrio([a, undefined, b])).toEqual([a, defaultCharacter, b])
    // 存成 JSON 再读回来，空着的变成 null
    expect(bluffTrio([null, b, null])).toEqual([defaultCharacter, b, defaultCharacter])
    expect(bluffTrio(undefined)).toHaveLength(3)
    expect(bluffTrio([a, b, a, b])).toEqual([a, b, a])
  })
  it('在场的单独一组，挂着“是酒鬼”的酒鬼也算在场', () => {
    const all = [ch('厨师'), ch('士兵'), ch('洗衣妇'), ch('猎手'), ch('镇长'), ch('酒鬼', 'outsider'), ch('圣徒', 'outsider'), ch('投毒者', 'minion'), ch('小恶魔', 'demon')]
    const seats = [ch('厨师'), ch('士兵'), ch('小恶魔', 'demon')]
    const c = bluffChoices(all, namesInPlay(seats, [[mark('酒鬼', '是酒鬼')], [], []], all))
    expect(c.townsfolk.map((x) => x.name)).toEqual(['洗衣妇', '猎手', '镇长'])
    expect(c.outsider.map((x) => x.name)).toEqual(['圣徒'])
    expect(c.inPlay.map((x) => x.name)).toEqual(['厨师', '士兵', '酒鬼'])
    expect(c.need).toBe(3)
  })
  it('不在场的善良角色不够三个时，有几个选几个就能确定', () => {
    const all = [ch('厨师'), ch('士兵'), ch('洗衣妇'), ch('小恶魔', 'demon')]
    expect(bluffChoices(all, new Set(['厨师', '小恶魔'])).need).toBe(2)
    expect(bluffChoices(all, new Set(['厨师', '士兵', '洗衣妇'])).need).toBe(0)
  })
})
