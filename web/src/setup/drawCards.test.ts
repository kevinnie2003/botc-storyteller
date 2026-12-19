import { describe, expect, it } from 'vitest'
import { drawCard, toggleReserve } from './drawCards'

// 固定种子的随机数，一局一局地模拟
function rng(seed: number) { return () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648) }

describe('提前定角色', () => {
  it('点一张定下，再点取消；被抽走、被别人定了的点不了', () => {
    let r = toggleReserve(new Map(), 0, 2, new Set())
    expect([...r]).toEqual([[0, 2]])
    expect([...toggleReserve(r, 1, 2, new Set())]).toEqual([[0, 2]])
    expect([...toggleReserve(r, 1, 3, new Set([3]))]).toEqual([[0, 2]])
    r = toggleReserve(r, 0, 4, new Set())
    expect([...r]).toEqual([[0, 4]])
    expect([...toggleReserve(r, 0, 4, new Set())]).toEqual([[0, -1]])
  })
})

describe('抽牌', () => {
  it('定好的座位点哪张都拿到定好的角色', () => {
    const { cards, reserved } = drawCard(['a', 'b', 'c', 'd'], new Map([[0, 3]]), new Set(), 0, 1)
    expect(cards[1]).toBe('d')
    expect(reserved.get(0)).toBe(1)
  })

  it('点到别人定好的牌换一张没人定的，别人的预定跟着那张牌走', () => {
    const { cards, reserved } = drawCard(['a', 'b', 'c', 'd'], new Map([[2, 1]]), new Set([2]), 0, 1)
    expect(cards[1]).toBe('d')
    expect(cards[reserved.get(2)!]).toBe('b')
  })

  it('定好的座位点到别人定好的牌，两个人都还拿到自己的', () => {
    const { cards, reserved } = drawCard(['a', 'b', 'c', 'd'], new Map([[0, 3], [1, 0]]), new Set(), 0, 0)
    expect(cards[0]).toBe('d')
    expect(cards[reserved.get(1)!]).toBe('a')
  })

  it('随便怎么点：牌不多不少，抽过的不变，定好的人都拿到自己的', () => {
    const random = rng(7)
    for (let round = 0; round < 400; round++) {
      const n = 5 + Math.floor(random() * 11)
      let cards = Array.from({ length: n }, (_, i) => `r${i}`)
      let reserved = new Map<number, number>()
      const want = new Map<number, string>()
      for (let seat = 0; seat < n; seat++) {
        if (random() < 0.3) {
          const card = Math.floor(random() * n)
          reserved = toggleReserve(reserved, seat, card, new Set())
          if (reserved.get(seat) === card) want.set(seat, cards[card])
        }
      }
      const taken = new Set<number>()
      const got = new Map<number, string>()
      for (const seat of [...Array(n).keys()].sort(() => random() - 0.5)) {
        const free = [...Array(n).keys()].filter((i) => !taken.has(i))
        const at = free[Math.floor(random() * free.length)]
        const before = [...taken].map((i) => cards[i])
        ;({ cards, reserved } = drawCard(cards, reserved, taken, seat, at))
        expect([...taken].map((i) => cards[i])).toEqual(before)
        for (const [s, c] of reserved) if (c >= 0 && !got.has(s)) expect(cards[c]).toBe(want.get(s))
        taken.add(at)
        got.set(seat, cards[at])
      }
      expect([...cards].sort()).toEqual(Array.from({ length: n }, (_, i) => `r${i}`).sort())
      for (const [s, c] of want) expect(got.get(s)).toBe(c)
    }
  })
})
