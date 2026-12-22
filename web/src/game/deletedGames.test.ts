import { beforeEach, describe, expect, it, vi } from 'vitest'
import { forgetDeleted, noteDeleted, wasDeleted } from './deletedGames'
import { addPendingRecap, dropPendingRecap, noteRecapTimes, pendingRecaps, recapTimes } from './recapSync'

const data = new Map<string, string>()
beforeEach(() => {
  data.clear()
  vi.stubGlobal('localStorage', { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => data.set(k, v), removeItem: (k: string) => data.delete(k) })
})

describe('这台设备上删掉过的局', () => {
  it('记下、接着玩了就不算删了', () => {
    noteDeleted('g1')
    expect([wasDeleted('g1'), wasDeleted('g2')]).toEqual([true, false])
    forgetDeleted('g1')
    expect(wasDeleted('g1')).toBe(false)
    expect(data.size).toBe(0)
  })
  it('最多记 300 局，留最近删的', () => {
    for (let i = 0; i < 305; i++) noteDeleted(`g${i}`, i)
    expect([wasDeleted('g4'), wasDeleted('g5'), wasDeleted('g304')]).toEqual([false, true, true])
  })
  it('存的东西坏了当没有', () => {
    data.set('DeletedGames', '不是 JSON')
    expect(wasDeleted('g1')).toBe(false)
  })
})

describe('AI 复盘同步要记的', () => {
  it('没传成的按账号记，传成了清掉', () => {
    addPendingRecap('u1', 'g1')
    addPendingRecap('u1', 'g1')
    addPendingRecap('u2', 'g2')
    addPendingRecap('', 'g3')
    expect([pendingRecaps('u1'), pendingRecaps('u2'), pendingRecaps('')]).toEqual([['g1'], ['g2'], []])
    dropPendingRecap('u1', 'g1')
    expect([pendingRecaps('u1'), pendingRecaps('u2')]).toEqual([[], ['g2']])
  })
  it('本机的复盘是云端哪个时刻的', () => {
    noteRecapTimes('u1', { g1: 5 })
    noteRecapTimes('u1', { g2: 7 })
    noteRecapTimes('u1', { g1: 9 })
    expect(recapTimes('u1')).toEqual({ g1: 9, g2: 7 })
    expect(recapTimes('u2')).toEqual({})
  })
})
