// 换账号登录时的同步：另一个账号的局先问，不直接传（2026-12-22）
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SyncPlan } from '../net/protocol'

const h = vi.hoisted(() => ({
  games: new Map<string, unknown>(), recaps: new Map<string, unknown>(), calls: [] as string[], alerts: [] as { title: string; buttons: { label: string; action?: () => void }[] }[],
  user: { id: '甲', username: '甲' } as { id: string; username: string } | null, plan: (() => ({})) as () => unknown, during: (() => {}) as () => void,
}))
vi.mock('idb-keyval', () => ({
  entries: async (db: Map<string, unknown>) => [...db.entries()], keys: async (db: Map<string, unknown>) => [...db.keys()],
  get: async (k: string, db: Map<string, unknown>) => db.get(k), set: async (k: string, v: unknown, db: Map<string, unknown>) => { db.set(k, v) },
}))
vi.mock('../ui/Alert', () => ({ showAlert: (a: typeof h.alerts[number]) => { h.alerts.push(a) } }))
vi.mock('./persistence', () => ({
  archiveDB: h.games, recapDB: h.recaps, archiveDeleteLocal: async () => {}, loadLastGame: () => null, noteSaved: () => {}, onArchiveEvent: () => () => {},
  recapPosterDelete: async () => {}, reloadIfStale: () => false, saveLastGame: () => {},
}))
vi.mock('../net/account', () => ({
  AccountError: class extends Error { status = 0 }, accountToken: () => (h.user ? 'token' : ''), useAccount: { getState: () => ({ user: h.user }), subscribe: () => {} },
  accountAPI: async (path: string, init: { method?: string; body?: { games: { id: string }[] } } = {}) => {
    if (path === '/me/sync') return h.plan()
    h.during()
    h.calls.push(`${h.user?.id} ${init.method ?? 'GET'} ${path}`)
    return {}
  },
}))
const { syncNow, uploadOthers, useSync } = await import('./cloudSync')

const plan = (p: Partial<SyncPlan>): SyncPlan => ({ push: [], pull: [], remove: [], recapPush: [], recapPull: [], ...p })
const wait = () => new Promise((r) => { setTimeout(r, 20) })

describe('换账号登录', () => {
  const data = new Map<string, string>()
  beforeEach(async () => {
    vi.stubGlobal('localStorage', { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => data.set(k, v), removeItem: (k: string) => data.delete(k) })
    data.clear(); h.games.clear(); h.recaps.clear(); h.during = () => {}
    h.user = { id: '甲', username: '甲' }
    h.games.set('g1', { savedAt: 1, data: { playName: '暗流涌动' } })
    h.recaps.set('g1', { mvp: 1 })
    h.plan = () => plan({ push: ['g1'], recapPush: ['g1'] })
    await syncNow()
    h.calls.length = 0; h.alerts.length = 0
    h.user = { id: '乙', username: '乙' }
  })
  it('甲的局不传进乙的账号，问一次；选不上传以后不再问', async () => {
    h.games.set('g2', { savedAt: 2, data: { playName: '黯月初升' } })
    h.plan = () => plan({ push: ['g1', 'g2'], recapPush: ['g1'] })
    await syncNow()
    expect(h.calls).toEqual(['乙 PUT /me/games/g2'])
    expect(useSync.getState().held).toBe(1)
    expect(h.alerts).toHaveLength(1)
    h.alerts[0].buttons[0].action?.()
    await syncNow()
    expect(h.alerts).toHaveLength(1)
    expect(h.calls.some((c) => c.includes('g1'))).toBe(false)
  })
  it('选了上传、或者在账号页点上传：连复盘一起传', async () => {
    await syncNow()
    h.alerts[0].buttons[1].action?.()
    await wait()
    expect(h.calls).toEqual(['乙 PUT /me/games/g1', '乙 PUT /me/recaps/g1'])
    expect(useSync.getState().held).toBe(0)
    h.user = { id: '丙', username: '丙' }
    await syncNow()
    uploadOthers()
    await wait()
    expect(h.calls.slice(2)).toEqual(['丙 PUT /me/games/g1', '丙 PUT /me/recaps/g1'])
  })
  it('同步到一半换了账号：后面的不再传', async () => {
    h.user = { id: '甲', username: '甲' }
    h.games.set('g2', { savedAt: 2, data: {} })
    h.games.set('g3', { savedAt: 3, data: {} })
    h.plan = () => plan({ push: ['g2', 'g3'] })
    h.during = () => { h.during = () => {}; queueMicrotask(() => { h.user = { id: '乙', username: '乙' } }) }
    await syncNow()
    expect(h.calls.filter((c) => c.startsWith('乙'))).toEqual([])
    expect(h.calls).toHaveLength(1)
  })
})
