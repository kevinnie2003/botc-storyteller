// 说书人的联机中转。
// 每个房间是一个 Durable Object：存座位、说书人发的信息、玩家的已读和选择，
// 用 WebSocket 推给说书人和玩家。消息格式见 web/src/net/protocol.ts
import { DurableObject } from 'cloudflare:workers'
import {
  CODE_CHARS, CODE_LENGTH, normalizeCode,
  type ClientMessage, type EndedInfo, type FinalInfo, type MvpInfo, type GrimoireInfo, type GrimoireReminder, type GrimoireSeat, type MessageKind, type PushSub, type TimerInfo, type RoomInfo, type RoomMessage, type ScriptCharacter, type ScriptInfo, type ServerMessage, type Whisper,
} from '../../web/src/net/protocol'
import { pushAllowed, sendPush } from './push'
import { Accounts, UserData } from './accounts'
import { handleAccount } from './accountRoutes'
import { slimFinal } from '../../web/src/net/playDetail'
import { mvpOf, seatPerf } from '../../web/src/net/playMetrics'

export { Accounts, UserData }

export interface Env {
  ROOM: DurableObjectNamespace<Room>
  /** 账号（全站一个）和每个用户的数据（存档、复盘、战绩） */
  ACCOUNTS: DurableObjectNamespace<Accounts>
  USERDATA: DurableObjectNamespace<UserData>
  /** 推送用的 VAPID 公钥（base64url），私钥是 secret VAPID_PRIVATE_JWK */
  VAPID_PUBLIC?: string
  VAPID_PRIVATE_JWK?: string
  /** “用 Google 账号登录”的客户端 ID（公开的，写在 wrangler.jsonc 的 vars 里） */
  GOOGLE_CLIENT_ID?: string
  /** 测试用：Google 公钥换成这里的（JSON 格式的 JWKS），见 vitest.config.ts */
  GOOGLE_TEST_JWKS?: string
}

const MAX_SEATS = 20
const MAX_MESSAGES = 500
/** 一天没人动的房间就删掉 */
const EXPIRE_MS = 24 * 60 * 60 * 1000

export const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...cors } })

/** 说书人发来的魔典：只留认识的字段，限制长度和条数；不像样就不收（返回 undefined） */
function cleanGrimoire(g: unknown): GrimoireInfo | undefined {
  if (!g || typeof g !== 'object') return undefined
  const src = g as Partial<GrimoireInfo>
  const role = (r: unknown) => {
    const x = (r ?? {}) as Partial<GrimoireSeat['role']>
    return { name: String(x.name ?? '').slice(0, 30), imageURL: String(x.imageURL ?? '').slice(0, 300), team: String(x.team ?? '').slice(0, 20) }
  }
  const reminders = (list: unknown): GrimoireReminder[] => (Array.isArray(list) ? list : []).slice(0, 30).map((r) => ({
    from: String(r?.from ?? '').slice(0, 30), effect: String(r?.effect ?? '').slice(0, 40), ...(r?.reversed ? { reversed: true } : {}),
  }))
  if (!Array.isArray(src.seats)) return undefined
  return {
    seats: src.seats.slice(0, MAX_SEATS).map((s) => ({
      role: role(s?.role), alive: s?.alive !== false, deadVote: s?.deadVote !== false, reminders: reminders(s?.reminders),
    })),
    bluffs: (Array.isArray(src.bluffs) ? src.bluffs : []).slice(0, 6).map(role),
    globals: reminders(src.globals),
  }
}

function randomCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH))
  return Array.from(bytes, (b) => CODE_CHARS[b % CODE_CHARS.length]).join('')
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)
    if (request.method === 'OPTIONS') return new Response(null, { headers: cors })
    const parts = url.pathname.split('/').filter(Boolean)

    // 开房间：随机一个没人用的房间号
    if (request.method === 'POST' && parts.length === 1 && parts[0] === 'rooms') {
      const body = (await request.json().catch(() => ({}))) as { seats?: number }
      const seats = Math.max(0, Math.min(MAX_SEATS, Math.floor(body.seats ?? 0)))
      for (let i = 0; i < 30; i++) {
        const code = randomCode()
        const stub = env.ROOM.get(env.ROOM.idFromName(code))
        const res = await stub.init(code, seats)
        if (res) return json({ code, hostToken: res })
      }
      return json({ error: '房间号用完了，请稍后再试' }, 503)
    }

    // /rooms/<房间号> 看房间在不在；/rooms/<房间号>/ws 连上房间
    if (parts[0] === 'rooms' && parts.length >= 2) {
      const code = normalizeCode(parts[1])
      if (code.length !== CODE_LENGTH) return json({ error: '房间号不对' }, 404)
      const stub = env.ROOM.get(env.ROOM.idFromName(code))
      // 结束游戏后的复盘：说书人上传（带说书人口令），玩家读取
      if (parts[2] === 'final') {
        if (request.method === 'POST') {
          const token = (request.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
          const res = await stub.setFinal(token, await request.text())
          return res === 'ok' ? json({ ok: true }) : json({ error: res }, res === '不是这个房间的说书人' ? 403 : 400)
        }
        const final = await stub.getFinal()
        return final ? new Response(final, { headers: { 'Content-Type': 'application/json', ...cors } }) : json({ error: '还没有复盘' }, 404)
      }
      if (parts[2] === 'ws') {
        if (request.headers.get('Upgrade') !== 'websocket') return new Response('需要 WebSocket', { status: 426 })
        return stub.fetch(request)
      }
      const info = await stub.info()
      return info ? json(info) : json({ error: '没有这个房间' }, 404)
    }

    // 账号：/auth/... 登录注册，/me/... 自己的存档和战绩
    if (parts[0] === 'auth' || parts[0] === 'me') return handleAccount(request, env, parts)

    // 玩家开通知时要用的公钥
    if (url.pathname === '/push-key') return env.VAPID_PUBLIC ? json({ key: env.VAPID_PUBLIC }) : json({ error: '没有设置推送' }, 404)

    if (url.pathname === '/') return new Response('storyteller relay ok', { headers: cors })
    return json({ error: 'not found' }, 404)
  },
} satisfies ExportedHandler<Env>

/** userId：这个座位的玩家登录了账号，战绩记到这个账号 */
interface SeatData { token: string | null; name: string; push?: PushSub; userId?: string }
interface RoomData {
  code: string
  hostToken: string
  seats: SeatData[]
  phase: string
  night: boolean
  script?: ScriptInfo
  /** 说书人的推送订阅：玩家私信、回复时提醒说书人 */
  hostPush?: PushSub
  ended?: EndedInfo
  /** 玩家评选 MVP：votes 是座位口令 → 投给哪个座位（换了人的座位那票就不算了）；公布后存下结果，不能再改 */
  mvp?: { votes: Record<string, number>; result?: { counts: number[]; winners: number[] } }
  timer?: TimerInfo | null
  alive?: boolean[]
  deadVote?: boolean[]
  messages: RoomMessage[]
  whispers?: Whisper[]
  updatedAt: number
}

/** 每条连接自己记着是谁 */
type Who = { role: 'guest' } | { role: 'host'; hidden?: boolean } | { role: 'player'; seat: number; hidden?: boolean }

/** 通知的标题统一是这一句，没有正文，不说是什么事（锁屏上旁边的人也看得到） */
/** 推送只写这几句，不写内容；按订阅时那台设备的语言写 */
const PUSH_TEXT = {
  nudge: { zh: '说书人拍了拍你', en: 'The Storyteller nudged you' },
  reply: { zh: '有玩家回复了你', en: 'A player replied' },
  call: { zh: '有玩家在找你', en: 'A player is looking for you' },
} as const
const pushText = (key: keyof typeof PUSH_TEXT, sub: PushSub) => PUSH_TEXT[key][sub.lang === 'en' ? 'en' : 'zh']
/** 存订阅时只留需要的字段 */
const keepSub = (sub: PushSub): PushSub => ({ endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth }, ...(sub.lang === 'en' ? { lang: 'en' as const } : {}) })

export class Room extends DurableObject<Env> {
  private data: RoomData | null | undefined

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    // 心跳不用叫醒房间
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('{"type":"ping"}', '{"type":"pong"}'))
  }

  private async load(): Promise<RoomData | null> {
    if (this.data === undefined) this.data = (await this.ctx.storage.get<RoomData>('room')) ?? null
    return this.data
  }

  private async save() {
    if (!this.data) return
    this.data.updatedAt = Date.now()
    await this.ctx.storage.put('room', this.data)
    await this.ctx.storage.setAlarm(Date.now() + EXPIRE_MS)
  }

  /** 新开房间：已经有人用这个房间号就返回 null */
  async init(code: string, seats: number): Promise<string | null> {
    if (await this.load()) return null
    const hostToken = crypto.randomUUID()
    this.data = {
      code, hostToken, phase: '', night: false, messages: [], updatedAt: Date.now(),
      seats: Array.from({ length: seats }, () => ({ token: null, name: '' })),
    }
    await this.save()
    return hostToken
  }

  async info(): Promise<RoomInfo | null> {
    const data = await this.load()
    return data ? this.roomInfo(data) : null
  }

  /** 说书人结束游戏、或者 AI 复盘好了：存下复盘，告诉所有人。第一次结束时给每个人推送提醒 */
  async setFinal(token: string, body: string): Promise<string> {
    const data = await this.load()
    if (!data) return '没有这个房间'
    if (!token || token !== data.hostToken) return '不是这个房间的说书人'
    if (body.length > 1_800_000) return '复盘太大了'
    let final: FinalInfo
    try { final = JSON.parse(body) as FinalInfo } catch { return '格式不对' }
    if (final.winner !== 'good' && final.winner !== 'evil') return '没有胜利方'
    const first = !data.ended
    const results = Array.from({ length: data.seats.length }, (_, i) => !!final.results?.[i])
    data.ended = { winner: final.winner, results, version: (data.ended?.version ?? 0) + 1 }
    await this.ctx.storage.put('final', JSON.stringify({ ...final, results }))
    await this.save()
    this.broadcastRoom(data)
    if (first) data.seats.forEach((_, seat) => this.notify(data, seat))
    await this.recordPlays(data, final, results)
    return 'ok'
  }

  /** 登录了账号的玩家：把这一局记进他的战绩（同一局再传一次就更新） */
  /** only：只记这一个座位（游戏结束后才登录的人），同桌的人还是按整桌算 */
  private async recordPlays(data: RoomData, final: FinalInfo, results: boolean[], only?: number) {
    const game = (final.game ?? {}) as { gameID?: unknown; playName?: unknown }
    const gameId = typeof game.gameID === 'string' && game.gameID ? game.gameID.slice(0, 64) : `${data.code}-${data.ended?.version ?? 0}`
    const playName = typeof game.playName === 'string' ? game.playName.slice(0, 60) : ''
    const now = Date.now()
    // 复盘也精简一份存到玩家账号里：房间一天后就删了，战绩里还能点开看（画出来和结算页一样）
    const detail = JSON.stringify(slimFinal({ ...final, results }))
    const alive = (final.game as { playersIsAlive?: unknown } | null)?.playersIsAlive
    const mvpResult = data.mvp?.result
    await Promise.all(data.seats.map(async (s, seat) => {
      if (!s.userId || (only !== undefined && seat !== only)) return
      const role = final.roles?.[seat]
      const icon = typeof role?.icon === 'string' && /^https?:\/\//.test(role.icon) && role.icon.length <= 500 ? role.icon : undefined
      try {
        await this.env.USERDATA.get(this.env.USERDATA.idFromName(s.userId)).recordPlay({
          gameId, roomCode: data.code, playName, seat, playerCount: data.seats.length, nickname: s.name,
          role: String(role?.name ?? '').slice(0, 30), evil: !!role?.evil, win: results[seat], winner: final.winner as 'good' | 'evil', endedAt: now,
          ...(typeof role?.team === 'string' && role.team ? { team: role.team.slice(0, 20) } : {}),
          ...(icon ? { icon } : {}),
          ...(Array.isArray(alive) && typeof alive[seat] === 'boolean' ? { alive: alive[seat] as boolean } : {}),
          perf: seatPerf(final.game, seat, final.roles),
          mvp: mvpOf(final.recap, seat),
          // 评选公布了才有：没当选也记 false，好算 MVP 率
          ...(mvpResult ? { peerMvp: mvpResult.winners.includes(seat) } : {}),
          ...(mvpResult?.counts[seat] ? { peerVotes: mvpResult.counts[seat] } : {}),
          // 同桌也登录了账号的人（显示名字时按编号查，见 accountRoutes）
          mates: data.seats.flatMap((o, i) => (i !== seat && o.userId ? [{ id: o.userId, evil: !!final.roles?.[i]?.evil }] : [])),
        }, detail)
      } catch (e) { console.log('record play failed', String(e)) }
    }))
  }

  async getFinal(): Promise<string | null> {
    if (!(await this.load())) return null
    return (await this.ctx.storage.get<string>('final')) ?? null
  }

  async alarm() {
    const data = await this.load()
    if (data && Date.now() - data.updatedAt < EXPIRE_MS) {
      await this.ctx.storage.setAlarm(data.updatedAt + EXPIRE_MS)
      return
    }
    this.closeAll()
    await this.ctx.storage.deleteAll()
    this.data = null
  }

  async fetch(): Promise<Response> {
    const pair = new WebSocketPair()
    const [client, server] = Object.values(pair)
    this.ctx.acceptWebSocket(server)
    server.serializeAttachment({ role: 'guest' } satisfies Who)
    return new Response(null, { status: 101, webSocket: client })
  }

  // ——— 连接 ———
  private who(ws: WebSocket): Who {
    return (ws.deserializeAttachment() as Who | null) ?? { role: 'guest' }
  }

  private sockets(except?: WebSocket) {
    return this.ctx.getWebSockets().filter((ws) => ws !== except && ws.readyState === WebSocket.OPEN)
  }

  private send(ws: WebSocket, msg: ServerMessage) {
    try { ws.send(JSON.stringify(msg)) } catch { /* 已经断了 */ }
  }

  private roomInfo(data: RoomData, except?: WebSocket): RoomInfo {
    const online = new Set<number>()
    let hostOnline = false
    for (const ws of this.sockets(except)) {
      const w = this.who(ws)
      if (w.role === 'player') online.add(w.seat)
      if (w.role === 'host') hostOnline = true
    }
    return {
      code: data.code,
      phase: data.phase,
      night: data.night,
      alive: data.alive ?? [],
      deadVote: data.deadVote ?? [],
      ended: data.ended ? { ...data.ended, mvp: this.mvpInfo(data) } : null,
      timer: data.timer ?? null,
      serverTime: Date.now(),
      hostOnline,
      seats: data.seats.map((s, i) => ({ taken: s.token !== null, name: s.name, online: online.has(i) })),
    }
  }

  /** 现在入座的人投的票（座位口令换了的不算） */
  private mvpVotes(data: RoomData): number[] {
    const votes = data.mvp?.votes ?? {}
    return data.seats.flatMap((s) => (s.token && votes[s.token] !== undefined ? [votes[s.token]] : []))
  }

  private mvpInfo(data: RoomData): MvpInfo {
    const result = data.mvp?.result
    const total = data.seats.filter((s) => s.token).length
    if (result) return { voted: result.counts.reduce((a, b) => a + b, 0), total, counts: result.counts, winners: result.winners }
    return { voted: this.mvpVotes(data).length, total }
  }

  /** 公布 MVP：数票，票最多的当选（平票并列），然后记进登录了的玩家的战绩 */
  private async revealMvp(data: RoomData) {
    const counts = data.seats.map(() => 0)
    for (const v of this.mvpVotes(data)) if (v >= 0 && v < counts.length) counts[v] += 1
    const top = Math.max(0, ...counts)
    const winners = top > 0 ? counts.flatMap((c, i) => (c === top ? [i] : [])) : []
    data.mvp = { votes: data.mvp?.votes ?? {}, result: { counts, winners } }
    await this.save()
    this.broadcastRoom(data)
    const raw = await this.ctx.storage.get<string>('final')
    if (raw && data.ended) {
      try { await this.recordPlays(data, JSON.parse(raw) as FinalInfo, data.ended.results) } catch { /* 复盘坏了就不记 */ }
    }
  }

  private broadcastRoom(data: RoomData, except?: WebSocket) {
    const room = this.roomInfo(data, except)
    // 入座的玩家看不到别人在不在线：夜里谁的手机亮着、谁掉线，会让人猜出谁被唤醒了。
    // 说书人照常看；还没入座的人要靠它坐回自己的座位（原来那台手机不在线才能坐回去）
    const hidden: RoomInfo = { ...room, seats: room.seats.map((s) => ({ ...s, online: s.taken })) }
    for (const ws of this.sockets(except)) this.send(ws, { type: 'room', room: this.who(ws).role === 'player' ? hidden : room })
  }

  /**
   * 收回魔典：删掉内容（只留下“看过魔典”这条记录），还没看的标成收回、不再显示。
   * 给了 seat 只收这个座位的（发新的一份之前），不给就全部收回（天亮）。返回动过的座位
   */
  private revokeGrimoires(data: RoomData, seat?: number): Set<number> {
    const seats = new Set<number>()
    for (const m of data.messages) {
      if (m.kind !== 'grimoire' || !m.grimoire || (seat !== undefined && m.seat !== seat)) continue
      delete m.grimoire
      if (!m.readAt) { m.cancelled = true; m.readAt = Date.now() }
      seats.add(m.seat)
    }
    return seats
  }

  private inbox(data: RoomData, seat: number): RoomMessage[] {
    return data.messages.filter((m) => m.seat === seat)
  }

  private inboxMsg(data: RoomData, seat: number): ServerMessage {
    return { type: 'inbox', messages: this.inbox(data, seat), sent: (data.whispers ?? []).filter((w) => w.seat === seat) }
  }

  private hostMsg(data: RoomData): ServerMessage {
    return { type: 'host', messages: data.messages, whispers: data.whispers ?? [] }
  }

  private pushInbox(data: RoomData, seat: number) {
    const msg = this.inboxMsg(data, seat)
    for (const ws of this.sockets()) {
      const w = this.who(ws)
      if (w.role === 'player' && w.seat === seat) this.send(ws, msg)
    }
  }

  private pushHost(data: RoomData) {
    const msg = this.hostMsg(data)
    for (const ws of this.sockets()) {
      if (this.who(ws).role === 'host') this.send(ws, msg)
    }
  }

  /** 把坐在某个座位上的人请下去（变回没入座） */
  private unseat(seat: number, reason?: 'reset') {
    for (const ws of this.sockets()) {
      const w = this.who(ws)
      if (w.role === 'player' && w.seat === seat) {
        ws.serializeAttachment({ role: 'guest' } satisfies Who)
        this.send(ws, reason ? { type: 'kicked', reason } : { type: 'kicked' })
      }
    }
  }

  /** 这个座位的人现在有没有在看页面（在看就不用推送） */
  private watching(seat: number): boolean {
    return this.sockets().some((ws) => {
      const w = this.who(ws)
      return w.role === 'player' && w.seat === seat && !w.hidden
    })
  }

  /** 给不在看页面的人推送一条提醒；订阅失效了就删掉 */
  private notify(data: RoomData, seat: number) {
    const sub = data.seats[seat]?.push
    if (!sub || this.watching(seat) || !this.env.VAPID_PUBLIC || !this.env.VAPID_PRIVATE_JWK) return
    const task = sendPush(sub, { title: pushText('nudge', sub), body: '' }, this.env.VAPID_PUBLIC, this.env.VAPID_PRIVATE_JWK)
      .then(async (gone) => {
        if (gone && data.seats[seat]?.push?.endpoint === sub.endpoint) {
          delete data.seats[seat].push
          await this.save()
        }
      })
      .catch((e) => console.log('push failed', String(e)))
    this.ctx.waitUntil(task)
  }

  /** 玩家找说书人：说书人没在看页面时推送提醒；订阅失效了就删掉 */
  private notifyHost(data: RoomData, kind: 'reply' | 'call') {
    const sub = data.hostPush
    if (!sub || !this.env.VAPID_PUBLIC || !this.env.VAPID_PRIVATE_JWK) return
    const watching = this.sockets().some((ws) => {
      const w = this.who(ws)
      return w.role === 'host' && !w.hidden
    })
    if (watching) return
    const task = sendPush(sub, { title: pushText(kind, sub), body: '' }, this.env.VAPID_PUBLIC, this.env.VAPID_PRIVATE_JWK)
      .then(async (gone) => {
        if (gone && data.hostPush?.endpoint === sub.endpoint) {
          delete data.hostPush
          await this.save()
        }
      })
      .catch((e) => console.log('push failed', String(e)))
    this.ctx.waitUntil(task)
  }

  private closeAll() {
    for (const ws of this.sockets()) {
      this.send(ws, { type: 'error', code: 'closed', message: '说书人关掉了房间' })
      try { ws.close(1000, 'closed') } catch { /* 已经断了 */ }
    }
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    if (typeof raw !== 'string' || raw.length > 64_000) return
    let msg: ClientMessage
    try { msg = JSON.parse(raw) as ClientMessage } catch { return }
    const data = await this.load()
    if (!data) {
      this.send(ws, { type: 'error', code: 'no-room', message: '没有这个房间，可能已经关掉或者过期了' })
      ws.close(1000, 'no room')
      return
    }
    const who = this.who(ws)

    switch (msg.type) {
      case 'ping':
        this.send(ws, { type: 'pong' })
        return

      case 'hello': {
        if (msg.hostToken) {
          if (msg.hostToken !== data.hostToken) {
            this.send(ws, { type: 'error', code: 'bad-token', message: '不是这个房间的说书人' })
            return
          }
          ws.serializeAttachment({ role: 'host' } satisfies Who)
          this.send(ws, this.hostMsg(data))
          this.broadcastRoom(data)
          return
        }
        if (msg.seatToken) {
          const seat = data.seats.findIndex((s) => s.token === msg.seatToken)
          if (seat < 0) {
            this.send(ws, { type: 'error', code: 'bad-token', message: '说书人把你移出了座位，请重新选座位' })
            this.send(ws, { type: 'room', room: this.roomInfo(data) })
            return
          }
          ws.serializeAttachment({ role: 'player', seat } satisfies Who)
          this.send(ws, { type: 'seated', seat, name: data.seats[seat].name, seatToken: msg.seatToken })
          this.send(ws, this.inboxMsg(data, seat))
          this.send(ws, { type: 'script', script: data.script ?? null })
          this.send(ws, { type: 'mvpPick', seat: data.mvp?.votes[msg.seatToken] ?? null })
          this.broadcastRoom(data)
          return
        }
        this.send(ws, { type: 'room', room: this.roomInfo(data) })
        return
      }

      case 'claim': {
        if (who.role === 'host') return
        const seat = Math.floor(msg.seat)
        if (!(seat >= 0 && seat < data.seats.length)) {
          this.send(ws, { type: 'error', code: 'bad-seat', message: '没有这个座位' })
          return
        }
        // 坐回自己的座位：昵称一样、原来那台手机已经不在线（比如 iPhone 从 Safari 换到主屏幕）
        const name = String(msg.name ?? '').trim().slice(0, 20)
        const seatOnline = this.sockets(ws).some((x) => { const w = this.who(x); return w.role === 'player' && w.seat === seat })
        const reclaim = data.seats[seat].token !== null && name !== '' && data.seats[seat].name.trim() === name && !seatOnline
        if (data.seats[seat].token !== null && !reclaim) {
          this.send(ws, { type: 'error', code: 'seat-taken', message: `${seat + 1}号已经有人了` })
          this.send(ws, { type: 'room', room: this.roomInfo(data) })
          return
        }
        // 换座位：先让出原来的
        if (who.role === 'player') data.seats[who.seat] = { token: null, name: '' }
        const seatToken = crypto.randomUUID()
        data.seats[seat] = { token: seatToken, name: String(msg.name ?? '').slice(0, 20) }
        await this.save()
        ws.serializeAttachment({ role: 'player', seat } satisfies Who)
        this.send(ws, { type: 'seated', seat, name: data.seats[seat].name, seatToken })
        this.send(ws, this.inboxMsg(data, seat))
        this.send(ws, { type: 'script', script: data.script ?? null })
        this.broadcastRoom(data)
        return
      }

      case 'seen': {
        if (who.role !== 'player') return
        const m = data.messages.find((x) => x.id === msg.id && x.seat === who.seat)
        if (!m || m.cancelled || m.seenAt || m.readAt) return
        m.seenAt = Date.now()
        await this.save()
        this.pushHost(data)
        return
      }

      case 'ack':
      case 'respond':
      case 'reply': {
        if (who.role !== 'player') return
        const m = data.messages.find((x) => x.id === msg.id && x.seat === who.seat)
        if (!m || m.cancelled) return
        if (!m.readAt) m.readAt = Date.now()
        // 魔典只能看一次：看完就删掉内容，刷新页面也看不到了
        if (m.kind === 'grimoire') delete m.grimoire
        if (msg.type === 'respond') {
          m.picks = msg.picks.map((p) => Math.floor(p)).filter((p) => p >= 0 && p < data.seats.length).slice(0, MAX_SEATS)
        }
        if (msg.type === 'reply' && m.kind === 'ask') m.reply = String(msg.text ?? '').slice(0, 500)
        await this.save()
        this.pushInbox(data, who.seat)
        this.pushHost(data)
        if (msg.type !== 'ack') this.notifyHost(data, 'reply')
        return
      }

      case 'whisper': {
        if (who.role !== 'player') return
        const list = data.whispers ?? (data.whispers = [])
        if (list.some((w) => w.id === msg.id)) return
        const kind = msg.kind === 'ability' || msg.kind === 'talk' ? msg.kind : 'text'
        list.push({ id: String(msg.id).slice(0, 64), seat: who.seat, kind, text: String(msg.text ?? '').slice(0, 500), phase: data.phase, sentAt: Date.now() })
        if (list.length > MAX_MESSAGES) data.whispers = list.slice(-MAX_MESSAGES)
        await this.save()
        this.pushInbox(data, who.seat)
        this.pushHost(data)
        this.notifyHost(data, 'call')
        return
      }

      case 'push': {
        const sub = msg.sub
        if (who.role === 'host') {
          if (sub && pushAllowed(sub)) data.hostPush = keepSub(sub)
          else delete data.hostPush
          await this.save()
          return
        }
        if (who.role !== 'player') return
        if (sub && pushAllowed(sub)) {
          data.seats[who.seat].push = keepSub(sub)
        } else {
          delete data.seats[who.seat].push
        }
        await this.save()
        return
      }

      case 'visible': {
        if (who.role === 'guest') return
        ws.serializeAttachment({ ...who, hidden: !msg.visible } satisfies Who)
        return
      }

      case 'account': {
        if (who.role !== 'player') return
        const seat = who.seat
        const user = msg.token ? await this.env.ACCOUNTS.get(this.env.ACCOUNTS.idFromName('global')).verify(String(msg.token)) : null
        // 等账号查完，座位可能已经换人了
        if (this.who(ws).role !== 'player' || !data.seats[seat]?.token) return
        if (user) data.seats[seat].userId = user.id
        else delete data.seats[seat].userId
        await this.save()
        this.send(ws, { type: 'account', username: user?.username ?? null })
        // 游戏结束以后才登录：这一局也记进去
        if (user && data.ended) {
          const raw = await this.ctx.storage.get<string>('final')
          if (raw) {
            try {
              const final = JSON.parse(raw) as FinalInfo
              await this.recordPlays(data, final, data.ended.results, seat)
            } catch { /* 复盘坏了就不记 */ }
          }
        }
        return
      }

      case 'mvpVote': {
        if (who.role !== 'player' || !data.ended || data.mvp?.result) return
        const token = data.seats[who.seat]?.token
        if (!token) return
        const votes = { ...(data.mvp?.votes ?? {}) }
        const pick = msg.seat === null ? null : Math.floor(Number(msg.seat))
        if (pick === null) delete votes[token]
        else if (pick >= 0 && pick < data.seats.length) votes[token] = pick
        else return
        data.mvp = { votes }
        this.send(ws, { type: 'mvpPick', seat: pick })
        // 入座的人都投了就公布
        const total = data.seats.filter((s) => s.token).length
        if (total > 0 && this.mvpVotes(data).length >= total) { await this.revealMvp(data); return }
        await this.save()
        this.broadcastRoom(data)
        return
      }

      case 'mvpReveal': {
        if (who.role !== 'host' || !data.ended || data.mvp?.result) return
        await this.revealMvp(data)
        return
      }

      case 'leave': {
        if (who.role !== 'player') return
        data.seats[who.seat] = { token: null, name: '' }
        await this.save()
        ws.serializeAttachment({ role: 'guest' } satisfies Who)
        this.broadcastRoom(data)
        return
      }

      // ——— 说书人 ———
      case 'seats': {
        if (who.role !== 'host') return
        const count = Math.max(0, Math.min(MAX_SEATS, Math.floor(msg.count)))
        for (let i = count; i < data.seats.length; i++) if (data.seats[i].token) this.unseat(i)
        data.seats = Array.from({ length: count }, (_, i) => data.seats[i] ?? { token: null, name: '' })
        await this.save()
        this.broadcastRoom(data)
        return
      }

      case 'phase': {
        if (who.role !== 'host') return
        const changed = data.phase !== String(msg.phase).slice(0, 20)
        data.phase = String(msg.phase).slice(0, 20)
        data.night = !!msg.night
        // 天亮了：间谍、寡妇看的魔典收回（删掉内容，还没看的也不再显示）
        const revoked = data.night ? new Set<number>() : this.revokeGrimoires(data)
        // 新的一晚：之前没回的（上一晚没选的人、没回的发动能力这些）不再显示，免得和今晚的混在一起。角色不算
        if (data.night && changed) {
          for (const m of data.messages) {
            if (m.readAt || m.cancelled || m.kind === 'role' || m.phase === data.phase) continue
            m.cancelled = true
            m.readAt = Date.now()
            revoked.add(m.seat)
          }
        }
        await this.save()
        this.broadcastRoom(data)
        for (const seat of revoked) this.pushInbox(data, seat)
        if (revoked.size) this.pushHost(data)
        return
      }

      case 'send': {
        if (who.role !== 'host') return
        const now = Date.now()
        const seats = new Map<number, MessageKind>()
        for (const m of msg.messages.slice(0, MAX_SEATS * 2)) {
          if (!(m.seat >= 0 && m.seat < data.seats.length)) continue
          let grimoire: GrimoireInfo | undefined
          if (m.kind === 'grimoire') {
            grimoire = cleanGrimoire(m.grimoire)
            if (!grimoire) continue
            // 每个座位只留最新的一份魔典：旧的删掉内容，还没看的也不再显示
            this.revokeGrimoires(data, m.seat)
          }
          data.messages.push({
            id: String(m.id).slice(0, 64), seat: m.seat, kind: m.kind, text: String(m.text ?? '').slice(0, 2000),
            count: m.count, role: m.role, step: m.step, phase: data.phase, sentAt: now, ...(grimoire ? { grimoire } : {}),
          })
          seats.set(m.seat, m.kind)
        }
        if (data.messages.length > MAX_MESSAGES) data.messages = data.messages.slice(-MAX_MESSAGES)
        await this.save()
        for (const seat of seats.keys()) this.pushInbox(data, seat)
        this.pushHost(data)
        for (const seat of seats.keys()) this.notify(data, seat)
        return
      }

      case 'script': {
        if (who.role !== 'host') return
        const s = msg.script
        const clean = (list: ScriptCharacter[] | undefined): ScriptCharacter[] => (Array.isArray(list) ? list : []).slice(0, 120).map((c) => ({
          id: String(c.id ?? '').slice(0, 60), name: String(c.name ?? '').slice(0, 30), ability: String(c.ability ?? '').slice(0, 400),
          imageURL: String(c.imageURL ?? '').slice(0, 300), team: String(c.team ?? '').slice(0, 20),
          firstNightOrder: Number(c.firstNightOrder) || 0, otherNightOrder: Number(c.otherNightOrder) || 0,
        }))
        data.script = { name: String(s?.name ?? '').slice(0, 60), characters: clean(s?.characters), travelers: clean(s?.travelers), fabled: clean(s?.fabled) }
        await this.save()
        for (const ws of this.sockets()) {
          if (this.who(ws).role === 'player') this.send(ws, { type: 'script', script: data.script })
        }
        return
      }

      case 'cancel': {
        if (who.role !== 'host') return
        const ids = new Set(msg.ids)
        const seats = new Set<number>()
        for (const m of data.messages) {
          if (ids.has(m.id) && !m.readAt) { m.cancelled = true; m.readAt = Date.now(); seats.add(m.seat) }
        }
        await this.save()
        for (const seat of seats) this.pushInbox(data, seat)
        this.pushHost(data)
        return
      }

      case 'whisperRead': {
        if (who.role !== 'host') return
        const ids = new Set(msg.ids)
        const seats = new Set<number>()
        for (const w of data.whispers ?? []) {
          if (ids.has(w.id) && !w.readAt) { w.readAt = Date.now(); seats.add(w.seat) }
        }
        await this.save()
        for (const seat of seats) this.pushInbox(data, seat)
        this.pushHost(data)
        return
      }

      case 'status': {
        if (who.role !== 'host') return
        const n = data.seats.length
        data.alive = Array.from({ length: n }, (_, i) => msg.alive?.[i] !== false)
        data.deadVote = Array.from({ length: n }, (_, i) => msg.deadVote?.[i] !== false)
        await this.save()
        this.broadcastRoom(data)
        return
      }

      case 'timer': {
        if (who.role !== 'host') return
        const t = msg.timer
        const now = Date.now()
        const num = (v: unknown) => Math.max(0, Number(v) || 0)
        data.timer = t ? {
          gameStart: now - num(t.gameElapsed), phaseStart: now - num(t.phaseElapsed), night: !!t.night,
          timerAt: now, timerElapsed: num(t.timerElapsed), running: !!t.running, countdown: num(t.countdown),
        } : null
        await this.save()
        this.broadcastRoom(data)
        return
      }

      case 'reset': {
        if (who.role !== 'host') return
        // 新的一局：清掉信息、私信、结果和复盘；座位和昵称留着（reseat 时大家重新选座位）
        data.messages = []
        data.whispers = []
        delete data.ended
        delete data.mvp
        delete data.alive
        delete data.deadVote
        data.timer = null
        await this.ctx.storage.delete('final')
        if (msg.reseat) {
          data.seats.forEach((s, i) => { if (s.token) this.unseat(i, 'reset') })
          data.seats = data.seats.map(() => ({ token: null, name: '' }))
        }
        await this.save()
        this.broadcastRoom(data)
        data.seats.forEach((_, i) => this.pushInbox(data, i))
        this.pushHost(data)
        return
      }

      case 'kick': {
        if (who.role !== 'host') return
        const seat = Math.floor(msg.seat)
        if (!(seat >= 0 && seat < data.seats.length)) return
        this.unseat(seat)
        data.seats[seat] = { token: null, name: '' }
        await this.save()
        this.broadcastRoom(data)
        return
      }

      case 'close': {
        if (who.role !== 'host') return
        this.closeAll()
        await this.ctx.storage.deleteAll()
        this.data = null
        return
      }
    }
  }

  async webSocketClose(ws: WebSocket) {
    const data = await this.load()
    if (data) this.broadcastRoom(data, ws)
  }

  async webSocketError(ws: WebSocket) {
    const data = await this.load()
    if (data) this.broadcastRoom(data, ws)
  }
}
