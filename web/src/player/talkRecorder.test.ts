// 玩家录私聊传不上去时怎么办（player/talkRecorder.ts）：按中转给的代号决定过一会儿再传还是停下来，不看报错的文字
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RoomError } from '../net/protocol'

type Reply = Partial<RoomError> & { status: number }
const h = vi.hoisted(() => ({
  replies: [] as unknown[], sent: 0, alerts: [] as { title: string; message?: string }[], toasts: [] as boolean[],
  chunk: null as null | ((blob: Blob, at: number, seconds: number, m: unknown) => void),
}))
vi.mock('../net/player', async () => {
  const { create } = await import('zustand')
  return {
    usePlayer: create(() => ({ status: 'online', seat: 1, code: 'ABCD', room: { privateTalk: true }, talkStat: null })),
    setTalking: () => true,
    uploadTalk: () => { h.sent++; return Promise.resolve({ error: '', ...(h.replies.shift() as object ?? { status: 200 }) }) },
  }
})
vi.mock('../online/micChunks', () => ({
  canRecord: () => true, toWav: (b: Blob) => Promise.resolve(b), blobToBase64: () => Promise.resolve('0120'),
  micChunks: (o: { onChunk: typeof h.chunk }) => { h.chunk = o.onChunk; return { start: () => Promise.resolve(true), stop: () => {}, cut: () => {} } },
}))
vi.mock('../online/toastLost', () => ({ toastLost: (offline: boolean) => { h.toasts.push(offline) } }))
vi.mock('../ui/Alert', () => ({ showAlert: (a: { title: string; message?: string }) => { h.alerts.push(a) } }))

const { useTalk } = await import('./talkRecorder')
/** 录着时交出一段，中转依次这样回 */
async function hand(...replies: Reply[]) {
  h.replies = replies
  h.chunk!(new Blob(['0120']), Date.now(), 30, { phase: '第1天', session: { with: [] } })
  await vi.runAllTimersAsync()
}

beforeEach(() => {
  vi.useFakeTimers()
  h.sent = 0
  h.alerts.length = h.toasts.length = 0
  useTalk.setState({ on: true, busy: 0, ids: [], lost: 0 })
})
afterEach(() => { vi.useRealTimers() })

describe('私聊录音这一段没收下', () => {
  it('传得太快、等着转的太多：过一会儿再传，接着录；报错的字写成什么都一样', async () => {
    await hand({ status: 429, code: 'too-fast', error: '随便什么字' }, { status: 429, code: 'queue-full', error: '随便什么字' }, { status: 200 })
    expect(h.sent).toBe(3)
    expect(useTalk.getState()).toMatchObject({ on: true, busy: 0, lost: 0 })
    expect(h.alerts).toEqual([])
  })

  it('断网：过一会儿再传，一直不行算丢了一段，录音不停', async () => {
    await hand({ status: 0, error: '网络连接失败' }, { status: 200 })
    expect(h.sent).toBe(2)
    expect(useTalk.getState().lost).toBe(0)
    h.sent = 0
    await hand(...Array.from({ length: 4 }, () => ({ status: 0, error: '网络连接失败' })))
    expect(h.sent).toBe(4)
    expect(useTalk.getState()).toMatchObject({ on: true, lost: 1 })
  })

  it('额度用完、不在座位上、对局结束了：不再传，停下来写明原因', async () => {
    for (const r of [{ status: 429, code: 'quota', error: '甲' }, { status: 403, code: 'not-seated', error: '乙' }, { status: 400, error: '丙' }] as Reply[]) {
      h.sent = 0
      h.alerts.length = 0
      useTalk.setState({ on: true, lost: 0 })
      await hand(r)
      expect(h.sent).toBe(1)
      expect(useTalk.getState()).toMatchObject({ on: false, busy: 0, lost: 1 })
      expect(h.alerts).toMatchObject([{ message: r.error }])
    }
  })
})
