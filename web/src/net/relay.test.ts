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

describe('发给中转的消息', () => {
  it('剧本里直接嵌着的图片不发，网址照发；嵌了大图的角色也能一次全部发出去', async () => {
    const { encodeForRelay, fitsRelay } = await import('./relay')
    const big = `data:image/png;base64,${'A'.repeat(100_000)}`
    const role = (imageURL: string) => ({ name: '亚瑟', ability: '能力', imageURL, team: 'townsfolk' })
    const msg = {
      type: 'send' as const,
      messages: Array.from({ length: 15 }, (_, seat) => ({ id: `m${seat}`, seat, kind: 'role' as const, text: '', role: role(seat % 2 ? big : 'https://example.com/a.png') })),
    }
    const out = JSON.parse(encodeForRelay(msg)) as typeof msg
    expect(out.messages[1].role.imageURL).toBe('')
    expect(out.messages[0].role.imageURL).toBe('https://example.com/a.png')
    expect(fitsRelay(msg)).toBe(true)
    // 复盘（HTTP）留着小图，大的还是不带
    const small = `data:image/png;base64,${'A'.repeat(7000)}`
    expect(JSON.parse(encodeForRelay([role(small), role(big)], true)).map((r: { imageURL: string }) => r.imageURL)).toEqual([small, ''])
    // 别的字段里的 data: 文字不动（比如私信里贴的）
    expect(JSON.parse(encodeForRelay({ text: 'data:abc' })).text).toBe('data:abc')
  })

  it('还是太长的不发，返回 false（说书人那边提示发不出去，不会以为发了）', async () => {
    const { RoomSocket } = await import('./relay')
    const s = new RoomSocket('ABCD', () => ({ type: 'ping' }), () => {}, () => {})
    FakeSocket.all[0].open()
    const before = FakeSocket.all[0].sent.length
    expect(s.send({ type: 'whisper', id: 'x', text: 'a'.repeat(70_000) } as never)).toBe(false)
    expect(FakeSocket.all[0].sent.length).toBe(before)
    s.stop()
  })
})
