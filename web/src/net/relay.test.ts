// 连接“假死”时自动重连（net/relay.ts 的 RoomSocket）：网络不好时看着连着、其实收不到东西
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

class FakeSocket {
  static CONNECTING = 0
  static OPEN = 1
  static CLOSING = 2
  static CLOSED = 3
  static all: FakeSocket[] = []
  readyState = FakeSocket.CONNECTING
  sent: string[] = []
  onopen: (() => void) | null = null
  onmessage: ((e: { data: string }) => void) | null = null
  onclose: (() => void) | null = null
  onerror: (() => void) | null = null
  url: string
  constructor(url: string) { this.url = url; FakeSocket.all.push(this) }
  send(s: string) { this.sent.push(s) }
  close() { this.readyState = FakeSocket.CLOSING }
  open() { this.readyState = FakeSocket.OPEN; this.onopen?.() }
  receive(msg: object) { this.onmessage?.({ data: JSON.stringify(msg) }) }
}

const listeners: Record<string, (() => void)[]> = {}
const on = (name: string, fn: () => void) => { (listeners[name] ??= []).push(fn) }
const fire = (name: string) => listeners[name]?.forEach((fn) => fn())

beforeEach(() => {
  vi.useFakeTimers()
  FakeSocket.all = []
  for (const k of Object.keys(listeners)) delete listeners[k]
  vi.stubGlobal('WebSocket', FakeSocket)
  vi.stubGlobal('location', { hostname: 'localhost' })
  vi.stubGlobal('document', { visibilityState: 'visible', documentElement: {}, addEventListener: on, removeEventListener: () => {} })
  vi.stubGlobal('window', { addEventListener: on, removeEventListener: () => {}, setTimeout, clearTimeout, setInterval, clearInterval })
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

async function socket() {
  const { RoomSocket, HEARTBEAT_MS, SILENT_MS, PROBE_MS, CONNECT_TIMEOUT_MS } = await import('./relay')
  const got: unknown[] = []
  const status: string[] = []
  const s = new RoomSocket('ABCD', () => ({ type: 'hello' }), (m) => got.push(m), (x) => status.push(x))
  return { s, got, status, HEARTBEAT_MS, SILENT_MS, PROBE_MS, CONNECT_TIMEOUT_MS }
}

describe('网络不好时自动重连', () => {
  it('一直有 pong 回来就不重连，pong 不交给页面', async () => {
    const { got, HEARTBEAT_MS } = await socket()
    const ws = FakeSocket.all[0]
    ws.open()
    for (let i = 0; i < 5; i++) {
      vi.advanceTimersByTime(HEARTBEAT_MS)
      ws.receive({ type: 'pong' })
    }
    expect(FakeSocket.all).toHaveLength(1)
    expect(got).toEqual([])
    expect(ws.sent.filter((x) => x.includes('ping'))).toHaveLength(5)
  })

  it('连着但很久什么都没收到：当成断了，换一条新连接并重新 hello', async () => {
    const { status, SILENT_MS, HEARTBEAT_MS } = await socket()
    FakeSocket.all[0].open()
    vi.advanceTimersByTime(SILENT_MS + HEARTBEAT_MS + 400)
    expect(FakeSocket.all).toHaveLength(2)
    expect(status).toContain('offline')
    FakeSocket.all[1].open()
    expect(FakeSocket.all[1].sent[0]).toContain('hello')
  })

  it('回到前台时 ping 没回音：几秒后重连；有回音就不动', async () => {
    const { PROBE_MS } = await socket()
    const ws = FakeSocket.all[0]
    ws.open()
    vi.advanceTimersByTime(1000)
    fire('visibilitychange')
    ws.receive({ type: 'pong' })
    vi.advanceTimersByTime(PROBE_MS + 400)
    expect(FakeSocket.all).toHaveLength(1)
    fire('visibilitychange')
    vi.advanceTimersByTime(PROBE_MS + 400)
    expect(FakeSocket.all).toHaveLength(2)
  })

  it('一直连不上（卡在连接中）：超时后重来', async () => {
    const { CONNECT_TIMEOUT_MS } = await socket()
    vi.advanceTimersByTime(CONNECT_TIMEOUT_MS + 400)
    expect(FakeSocket.all).toHaveLength(2)
  })

  it('旧连接后来才送到的消息不算', async () => {
    const { got, SILENT_MS, HEARTBEAT_MS } = await socket()
    const old = FakeSocket.all[0]
    old.open()
    vi.advanceTimersByTime(SILENT_MS + HEARTBEAT_MS + 400)
    old.receive({ type: 'inbox', messages: [] })
    expect(got).toEqual([])
  })
})
