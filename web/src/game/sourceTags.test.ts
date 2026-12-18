import { describe, expect, it } from 'vitest'
import { disablingTag, placedBy } from './sourceTags'
import { makeReminder } from './types'

describe('disablingTag', () => {
  it('认得死亡、中毒、醉酒，中英文都认', () => {
    expect(disablingTag(makeReminder('小恶魔', '死亡'))).toBe('death')
    expect(disablingTag(makeReminder('Imp', 'Dead'))).toBe('death')
    expect(disablingTag(makeReminder('投毒者', '中毒'))).toBe('impaired')
    expect(disablingTag(makeReminder('旅店老板', '醉酒'))).toBe('impaired')
    expect(disablingTag(makeReminder('Poisoner', 'Poisoned'))).toBe('impaired')
    expect(disablingTag(makeReminder('Sailor', 'Drunk'))).toBe('impaired')
  })
  it('“是酒鬼”、倒置了的、别的标签不算', () => {
    expect(disablingTag(makeReminder('酒鬼', '是酒鬼'))).toBeNull()
    expect(disablingTag(makeReminder('Drunk', 'Is The Drunk'))).toBeNull()
    expect(disablingTag({ ...makeReminder('投毒者', '中毒'), isReversed: true })).toBeNull()
    expect(disablingTag(makeReminder('僧侣', '受保护'))).toBeNull()
  })
})

describe('placedBy', () => {
  const protect = makeReminder('僧侣', '受保护', 0, false, 2)
  const self = makeReminder('僧侣', '是酒鬼', 0, false, 2)
  const kill = makeReminder('僧侣', '死亡', 0, false, 2)
  const flipped = { ...makeReminder('僧侣', '中毒', 0, false, 2), isReversed: true }
  const other = makeReminder('投毒者', '中毒', 2, false, 4)
  const global = makeReminder('僧侣', '全场', 0, true, 2)
  const s = { playersStates: [[protect], [other, flipped], [self], [kill]], globalStates: [global] }

  it('只列这个座位放在别人身上、还生效的标签，加上全局的', () => {
    expect(placedBy(s, 2)).toEqual([{ place: 0, reminder: protect }, { place: 'global', reminder: global }])
  })
  it('刚放上去触发询问的那个不算', () => {
    const trigger = makeReminder('投毒者', '中毒', 2, false, 4)
    const t = { playersStates: [[trigger, protect]], globalStates: [] }
    expect(placedBy(t, 4, trigger)).toEqual([])
  })
  it('别人放的不列', () => {
    expect(placedBy(s, 0)).toEqual([])
  })
})
