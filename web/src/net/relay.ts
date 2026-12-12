// 连联机中转（relay/）：开房间的 HTTP 请求，加上一条会自动重连的 WebSocket
import type { ClientMessage, RoomInfo, ServerMessage } from './protocol'
import { t } from '../i18n'
import { playIcon } from './playDetail'

/**
 * 中转服务的地址：构建时用 VITE_RELAY_URL；本机开发时用同一台电脑的 8787 端口（relay 的 npm run dev）
 */
export function relayURL(): string | null {
  const env = (import.meta.env.VITE_RELAY_URL as string | undefined)?.replace(/\/$/, '')
  if (env) return env
  const host = location.hostname
  if (host === 'localhost' || host === '127.0.0.1' || /^\d+\.\d+\.\d+\.\d+$/.test(host) || host.endsWith('.local')) {
    return `http://${host}:8787`
  }
  return null
}

export class RelayError extends Error {}

const need = () => {
  const url = relayURL()
  if (!url) throw new RelayError(t('联机服务还没有设置好'))
  return url
}

/** 说书人为下一局开了新房间：告诉上一局的房间（带那个房间的说书人口令），还停在那里的人点一下就过去。失败了就算了 */
export async function announceNextRoom(oldCode: string, oldToken: string, code: string): Promise<void> {
  try {
    await fetch(`${need()}/rooms/${encodeURIComponent(oldCode)}/next`, { method: 'POST', headers: { Authorization: `Bearer ${oldToken}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) })
  } catch { /* 上一局的房间没了、断网：不管 */ }
}

export async function createRoom(seats: number): Promise<{ code: string; hostToken: string }> {
  let res: Response
  try {
    res = await fetch(`${need()}/rooms`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ seats }) })
  } catch (e) {
    if (e instanceof RelayError) throw e
    throw new RelayError(t('连不上联机服务，请检查网络'))
  }
  const body = await res.json().catch(() => ({})) as { code?: string; hostToken?: string; error?: string }
  if (!res.ok || !body.code || !body.hostToken) throw new RelayError(body.error ? t(body.error) : t('开房间失败'))
  return { code: body.code, hostToken: body.hostToken }
}

export async function fetchRoom(code: string): Promise<RoomInfo | null> {
  let res: Response
  try {
    res = await fetch(`${need()}/rooms/${encodeURIComponent(code)}`)
  } catch (e) {
    if (e instanceof RelayError) throw e
    throw new RelayError(t('连不上联机服务，请检查网络'))
  }
  if (res.status === 404) return null
  if (!res.ok) throw new RelayError(t('读取房间失败'))
  return await res.json() as RoomInfo
}

export type SocketStatus = 'connecting' | 'online' | 'offline' | 'closed'

/**
 * 一条连到房间的 WebSocket。断了自动重连（1 秒起，最多隔 10 秒），每次连上都先发 hello 表明身份。
 * 手机锁屏回来、网络恢复时马上重连。
 * 网络不好时连接可能“假死”：看着还连着，其实收不到东西，浏览器也不报断开。所以每 15 秒 ping 一次，
 * 中转会回 pong；超过 35 秒什么都没收到就当断了重连。回到前台时也 ping 一次，4 秒没回就重连；
 * 一直连不上（8 秒还在连）也重来
 */
export const HEARTBEAT_MS = 15_000
export const SILENT_MS = 35_000
export const PROBE_MS = 4_000
/** 发了私信、回复后等中转回音多久 */
export const REPLY_MS = 6_000
export const CONNECT_TIMEOUT_MS = 8_000

export class RoomSocket {
  private ws: WebSocket | null = null
  private retry = 0
  private timer = 0
  private pinger = 0
  private probe = 0
  private openTimer = 0
  /** 最后一次收到中转的东西（任何消息，包括 pong） */
  private lastHeard = 0
  private stopped = false
  private readonly code: string
  private readonly hello: () => ClientMessage
  private readonly onMessage: (msg: ServerMessage) => void
  private readonly onStatus: (s: SocketStatus) => void
  /** 每次连之前问一下还能不能连（说书人页：这个房间被别的页面沿用到了另一局就不连） */
  private readonly canConnect: () => boolean

  constructor(code: string, hello: () => ClientMessage, onMessage: (msg: ServerMessage) => void, onStatus: (s: SocketStatus) => void, canConnect: () => boolean = () => true) {
    this.code = code
    this.hello = hello
    this.onMessage = onMessage
    this.onStatus = onStatus
    this.canConnect = canConnect
    document.addEventListener('visibilitychange', this.wake)
    window.addEventListener('online', this.wake)
    window.addEventListener('pageshow', this.wake)
    this.connect()
  }

  private wake = () => {
    if (this.stopped || document.visibilityState === 'hidden') return
    if (!this.ws || this.ws.readyState === WebSocket.CLOSED || this.ws.readyState === WebSocket.CLOSING) {
      this.retry = 0
      window.clearTimeout(this.timer)
      this.connect()
    } else if (this.ws.readyState === WebSocket.OPEN) {
      // 锁屏回来时连接可能已经是假的：发一次 ping，几秒内没回音就重连
      const ws = this.ws
      const sent = Date.now()
      this.raw({ type: 'ping' })
      window.clearTimeout(this.probe)
      this.probe = window.setTimeout(() => { if (this.lastHeard < sent) this.drop(ws) }, PROBE_MS)
    }
    // 还在连（CONNECTING）的交给 connect 里的超时
  }

  /** 这条连接不能用了：不等它慢慢关，马上换一条新的 */
  private drop(ws: WebSocket) {
    if (this.ws !== ws || this.stopped) return
    this.ws = null
    window.clearInterval(this.pinger)
    window.clearTimeout(this.probe)
    window.clearTimeout(this.openTimer)
    try { ws.close() } catch { /* 已经断了 */ }
    this.onStatus('offline')
    window.clearTimeout(this.timer)
    this.retry = 0
    this.timer = window.setTimeout(() => this.connect(), 300)
  }

  private heartbeat(ws: WebSocket) {
    if (this.ws !== ws) return
    if (Date.now() - this.lastHeard > SILENT_MS) { this.drop(ws); return }
    this.raw({ type: 'ping' })
  }

  private connect() {
    if (this.stopped || !this.canConnect()) return
    const base = relayURL()
    if (!base) { this.onStatus('offline'); return }
    this.onStatus('connecting')
    const ws = new WebSocket(`${base.replace(/^http/, 'ws')}/rooms/${encodeURIComponent(this.code)}/ws`)
    this.ws = ws
    window.clearTimeout(this.openTimer)
    this.openTimer = window.setTimeout(() => { if (ws.readyState === WebSocket.CONNECTING) this.drop(ws) }, CONNECT_TIMEOUT_MS)
    ws.onopen = () => {
      if (this.ws !== ws) return
      window.clearTimeout(this.openTimer)
      this.retry = 0
      this.lastHeard = Date.now()
      this.raw(this.hello())
      this.onStatus('online')
      window.clearInterval(this.pinger)
      this.pinger = window.setInterval(() => this.heartbeat(ws), HEARTBEAT_MS)
    }
    ws.onmessage = (e) => {
      if (this.ws !== ws) return
      this.lastHeard = Date.now()
      try {
        const msg = JSON.parse(String(e.data)) as ServerMessage
        if (msg.type === 'pong') return
        this.onMessage(msg)
      } catch { /* 不认识的消息 */ }
    }
    ws.onclose = () => {
      if (this.ws !== ws) return
      window.clearInterval(this.pinger)
      window.clearTimeout(this.openTimer)
      this.ws = null
      if (this.stopped) return
      this.onStatus('offline')
      const delay = Math.min(10_000, 1000 * 2 ** this.retry)
      this.retry++
      this.timer = window.setTimeout(() => this.connect(), delay)
    }
    ws.onerror = () => { try { ws.close() } catch { /* 已经断了 */ } }
  }

  private raw(msg: ClientMessage) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(encodeForRelay(msg))
  }

  /**
   * 发了要等中转回音的东西（私信、回复这些，中转都会回一份 inbox）：一会儿还什么都没收到，
   * 连接多半是假的（网不好时常见，页面以为连着），马上换一条新的
   */
  expectReply() {
    const ws = this.ws
    if (!ws || ws.readyState !== WebSocket.OPEN) return
    const sent = Date.now()
    window.clearTimeout(this.probe)
    this.probe = window.setTimeout(() => { if (this.lastHeard < sent) this.drop(ws) }, REPLY_MS)
  }

  /** 发出去；没连上就返回 false */
  send(msg: ClientMessage): boolean {
    if (this.ws?.readyState !== WebSocket.OPEN) return false
    const text = encodeForRelay(msg)
    // 中转收到太长的整条丢掉，发了也白发
    if (text.length > MAX_FRAME) { console.warn('message too large', msg.type, text.length); return false }
    this.ws.send(text)
    return true
  }

  stop() {
    this.stopped = true
    window.clearTimeout(this.timer)
    window.clearInterval(this.pinger)
    window.clearTimeout(this.probe)
    window.clearTimeout(this.openTimer)
    document.removeEventListener('visibilitychange', this.wake)
    window.removeEventListener('online', this.wake)
    window.removeEventListener('pageshow', this.wake)
    try { this.ws?.close() } catch { /* 已经断了 */ }
    this.ws = null
    this.onStatus('closed')
  }
}

/** 中转一条联机消息最多收这么多字（relay 的 webSocketMessage），再长整条丢掉 */
export const MAX_FRAME = 64_000

/**
 * 发给中转的 JSON：剧本里直接嵌着的角色图片（imageURL 是 data: 开头的，一张常有十万字）不发，
 * 不然发角色、剧本、魔典都超过中转的上限被整条丢掉。小图单独传（net/icons.ts），玩家手机按角色名补上；太大的显示问号图标。
 * keepSmall：留着小图（复盘走 HTTP，上限大得多）
 */
export function encodeForRelay(value: unknown, keepSmall = false): string {
  return JSON.stringify(value, (key, v) => (key === 'imageURL' && typeof v === 'string' && v.startsWith('data:') && !(keepSmall && playIcon(v)) ? '' : v))
}

/** 这条消息中转收不收得下 */
export const fitsRelay = (msg: ClientMessage) => encodeForRelay(msg).length <= MAX_FRAME
