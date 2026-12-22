import { beforeEach, describe, expect, it, vi } from 'vitest'
import { heldGames, holdGames, noteOwner, othersGames, pruneOwners } from './gameOwners'

describe('这台设备上的局是哪个账号的', () => {
  const data = new Map<string, string>()
  beforeEach(() => {
    data.clear()
    vi.stubGlobal('localStorage', { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => data.set(k, v), removeItem: (k: string) => data.delete(k) })
  })
  it('只属于别的账号的才算；没记过的、自己的、两个账号都有的不算', () => {
    noteOwner('甲', ['g1', 'g2'])
    noteOwner('乙', ['g2'])
    expect([...othersGames('乙', ['g1', 'g2', 'g3'])]).toEqual(['g1'])
    expect(othersGames('甲', ['g1', 'g2', 'g3']).size).toBe(0)
    expect(othersGames('', ['g1']).size).toBe(0)
  })
  it('存一局时只给没记过的记上，别的账号的局接着带也不会悄悄变成自己的', () => {
    noteOwner('甲', ['g1'])
    noteOwner('乙', ['g1', 'g2'], true)
    expect([...othersGames('乙', ['g1', 'g2'])]).toEqual(['g1'])
  })
  it('选了不上传的按账号记；本机没有了的局清掉', () => {
    noteOwner('甲', ['g1', 'g2'])
    holdGames('乙', ['g1'])
    holdGames('乙', ['g1', 'g2'])
    expect(heldGames('乙')).toEqual(['g1', 'g2'])
    expect(heldGames('甲')).toEqual([])
    pruneOwners(['g2'])
    expect(heldGames('乙')).toEqual(['g2'])
    expect([...othersGames('乙', ['g1', 'g2'])]).toEqual(['g2'])
  })
})
