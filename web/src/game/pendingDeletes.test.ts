import { beforeEach, describe, expect, it, vi } from 'vitest'
import { addPendingDelete, dropPendingDelete, pendingDeletes } from './pendingDeletes'

describe('没网时删掉的存档，记着等联网后补删', () => {
  const data = new Map<string, string>()
  beforeEach(() => {
    data.clear()
    vi.stubGlobal('localStorage', { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => data.set(k, v), removeItem: (k: string) => data.delete(k) })
  })
  it('按账号记，换了账号不会删到别人的', () => {
    addPendingDelete('u1', 'g1', 100)
    addPendingDelete('u2', 'g2', 200)
    expect(pendingDeletes('u1')).toEqual({ g1: 100 })
    expect(pendingDeletes('u2')).toEqual({ g2: 200 })
  })
  it('没登录不记；补删完了就清掉', () => {
    addPendingDelete('', 'g1', 100)
    expect(data.size).toBe(0)
    addPendingDelete('u1', 'g1', 100)
    dropPendingDelete('u1', '没有这一局')
    expect(pendingDeletes('u1')).toEqual({ g1: 100 })
    dropPendingDelete('u1', 'g1')
    expect(pendingDeletes('u1')).toEqual({})
    expect(data.size).toBe(0)
  })
  it('存的东西坏了当没有', () => {
    data.set('PendingGameDeletes', '不是 JSON')
    expect(pendingDeletes('u1')).toEqual({})
  })
})
