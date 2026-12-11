import { describe, expect, it } from 'vitest'
import { dealRest } from './dealRest'

const same = (cards: number[]) => cards
const none = new Map<number, number>()

describe('一键随机发', () => {
  it('每人一张，不重复', () => {
    const out = dealRest([-1, -1, -1, -1, -1], 5, none, same)
    expect([...out].sort()).toEqual([0, 1, 2, 3, 4])
  })
  it('抽过的座位不动', () => {
    const out = dealRest([-1, 3, -1, -1], 4, none, same)
    expect(out[1]).toBe(3)
    expect([...out].sort()).toEqual([0, 1, 2, 3])
  })
  it('提前定好的照给，定了又取消的算没定', () => {
    const out = dealRest([-1, -1, -1, -1], 4, new Map([[2, 0], [1, -1]]), same)
    expect(out[2]).toBe(0)
    expect([...out].sort()).toEqual([0, 1, 2, 3])
  })
  it('定好的那张已经被别人抽走，就随机给一张', () => {
    const out = dealRest([0, -1, -1], 3, new Map([[1, 0]]), same)
    expect(out[0]).toBe(0)
    expect([...out].sort()).toEqual([0, 1, 2])
  })
})
