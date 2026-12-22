// 新手教程用的演示房间：不连中转，房间、座位、消息都在本机模拟，几个演示玩家按脚本自动入座、已读、选人、回复。
// 和 RoomSocket 一样有 send / stop，说书人那边（host.ts）的代码照常用，界面和真开房间时一样。
// 规则照着中转（relay/src/index.ts）来：新的一晚收回上一晚没回的、魔典每个座位只留最新一份
import type { ClientMessage, PublicDeath, RoomInfo, RoomMessage, ScriptInfo, ServerMessage, Whisper, WhisperKind } from './protocol'
import type { SocketStatus } from './relay'
import { isEnglish, t } from '../i18n'

export const DEMO_CODE = 'DEMO'
// 演示玩家的名字：中文界面用中文名，英文界面用英文名
const NAMES = isEnglish
  ? ['Alex', 'Beth', 'Chris', 'Dana', 'Eli', 'Fay', 'Gus', 'Hana', 'Ivan', 'Jo', 'Kai', 'Lena', 'Max', 'Nia', 'Owen', 'Pia', 'Quinn', 'Ray', 'Sam', 'Tess']
  : ['阿明', '小红', '老王', '大刘', '小周', '阿杰', '小雨', '老陈', '阿芳', '小李', '老张', '小美', '阿强', '小新', '老赵', '阿伟', '小玲', '老孙', '阿乐', '小月'] // i18n-ignore 中文界面用的中文名

interface Seat { taken: boolean; name: string }

let current: DemoSocket | null = null

export class DemoSocket {
  private seats: Seat[] = []
  private messages: RoomMessage[] = []
  private whispers: Whisper[] = []
  private phase = ''
  private night = false
  private alive?: boolean[]
  private deadVote?: boolean[]
  private deaths?: PublicDeath[]
  private script?: ScriptInfo
  private timers: number[] = []
  private stopped = false
  private readonly onMessage: (msg: ServerMessage) => void

  constructor(onMessage: (msg: ServerMessage) => void, onStatus: (s: SocketStatus) => void) {
    this.onMessage = onMessage
    onStatus('connecting')
    this.later(400, () => {
      onStatus('online')
      this.pushRoom()
      this.pushHost()
    })
  }

  /** 新加的座位过一会儿有演示玩家一个一个入座（移除的座位不会再有人来） */
  private fillSeats(from: number, to: number) {
    for (let i = from; i < to; i++) {
      this.later(900 + (i - from) * 350, () => {
        if (!this.seats[i] || this.seats[i].taken) return
        this.seats[i] = { taken: true, name: NAMES[i % NAMES.length] }
        this.pushRoom()
      })
    }
  }

  private later(ms: number, fn: () => void) {
    this.timers.push(window.setTimeout(() => { if (!this.stopped) fn() }, ms))
  }

  private room(): RoomInfo {
    return {
      code: DEMO_CODE, seats: this.seats.map((s) => ({ ...s, online: s.taken })), phase: this.phase, night: this.night,
      hostOnline: true, alive: this.alive, deadVote: this.deadVote, deaths: this.deaths, serverTime: Date.now(),
    }
  }
  private pushRoom() { this.onMessage({ type: 'room', room: this.room() }) }
  private pushHost() { this.onMessage({ type: 'host', messages: this.messages.map((m) => ({ ...m })), whispers: this.whispers.map((w) => ({ ...w })) }) }

  /** 演示玩家看到一条消息后怎么反应：先显示已读，过一会儿选人、回复、看完 */
  private react(m: RoomMessage) {
    const n = this.seats.length
    const find = () => this.messages.find((x) => x.id === m.id && !x.cancelled)
    this.later(900 + (m.seat % 4) * 200, () => {
      const x = find(); if (!x) return
      x.seenAt = Date.now()
      this.pushHost()
    })
    this.later(m.kind === 'text' || m.kind === 'role' ? 2200 : 4200, () => {
      const x = find(); if (!x) return
      if (x.kind === 'choose' && !x.count && !x.roles) {
        // 只打字回答（以前的“要他发动”）
        x.picks = []
        x.reply = t('我选 {n}号', { n: ((x.seat + 2) % n) + 1 })
      } else if (x.kind === 'choose') {
        // 选别人，按点的顺序
        const picks: number[] = []
        for (let k = 2; picks.length < (x.count ?? 1) && k < n + 2; k += 3) {
          const p = (x.seat + k) % n
          if (p !== x.seat && !picks.includes(p) && !x.notSeats?.includes(p)) picks.push(p)
        }
        x.picks = picks
        // 选角色：从剧本里挑前几个
        if (x.roles) x.rolePicks = (this.script?.characters ?? []).slice(0, x.roles).map((c) => c.name)
      } else if (x.kind === 'ask') {
        x.reply = t('我选 {n}号', { n: ((x.seat + 2) % n) + 1 })
      }
      x.readAt = Date.now()
      this.pushHost()
    })
  }

  send(msg: ClientMessage): boolean {
    if (this.stopped) return false
    switch (msg.type) {
      case 'seats': {
        const before = this.seats.length
        this.seats = Array.from({ length: Math.max(0, Math.min(20, msg.count)) }, (_, i) => this.seats[i] ?? { taken: false, name: '' })
        this.fillSeats(before, this.seats.length)
        this.pushRoom()
        break
      }
      case 'phase': {
        const changed = this.phase !== msg.phase
        this.phase = msg.phase
        this.night = msg.night
        for (const m of this.messages) {
          // 天亮收回魔典；新的一晚收回之前没回的（角色、说书人发的文字除外）
          if (!this.night && m.kind === 'grimoire' && !m.readAt) { m.cancelled = true; m.readAt = Date.now() }
          if (this.night && changed && !m.readAt && !m.cancelled && m.kind !== 'role' && m.kind !== 'text' && m.phase !== this.phase) { m.cancelled = true; m.readAt = Date.now() }
        }
        this.pushRoom()
        this.pushHost()
        break
      }
      case 'send': {
        const now = Date.now()
        for (const m of msg.messages) {
          if (!(m.seat >= 0 && m.seat < this.seats.length)) continue
          if (m.kind === 'grimoire') for (const x of this.messages) if (x.seat === m.seat && x.kind === 'grimoire' && !x.readAt) { x.cancelled = true; x.readAt = now }
          const full: RoomMessage = { ...m, phase: this.phase, sentAt: now }
          this.messages.push(full)
          if (this.seats[m.seat]?.taken) this.react(full)
        }
        this.pushHost()
        break
      }
      case 'cancel': {
        const ids = new Set(msg.ids)
        for (const m of this.messages) if (ids.has(m.id) && !m.readAt) { m.cancelled = true; m.readAt = Date.now() }
        this.pushHost()
        break
      }
      case 'whisperRead': {
        const ids = new Set(msg.ids)
        for (const w of this.whispers) if (ids.has(w.id) && !w.readAt) w.readAt = Date.now()
        this.pushHost()
        break
      }
      case 'script':
        this.script = msg.script
        break
      case 'status':
        this.alive = msg.alive
        this.deadVote = msg.deadVote
        this.deaths = msg.deaths
        this.pushRoom()
        break
      case 'kick':
        if (this.seats[msg.seat]) this.seats[msg.seat] = { taken: false, name: '' }
        this.pushRoom()
        break
      case 'reset':
        this.messages = []
        this.whispers = []
        this.pushHost()
        break
      // 剧本、计时、推送订阅、在不在前台：演示里用不到
    }
    return true
  }

  /** 演示玩家主动发来一条私信 */
  whisper(seat: number, kind: WhisperKind, text: string) {
    if (!this.seats[seat]?.taken) return
    this.whispers.push({ id: `demo-${Date.now()}-${seat}`, seat, kind, text, phase: this.phase, sentAt: Date.now() })
    this.pushHost()
  }

  /** 教程点“帮我做”时：所有座位马上坐满 */
  seatAll() {
    let changed = false
    this.seats.forEach((s, i) => { if (!s.taken) { this.seats[i] = { taken: true, name: NAMES[i % NAMES.length] }; changed = true } })
    if (changed) this.pushRoom()
  }

  stop() {
    this.stopped = true
    this.timers.forEach((timer) => window.clearTimeout(timer))
    this.timers = []
    if (current === this) current = null
  }
}

/** 教程里让某个演示玩家发私信（没开演示房间就什么都不做） */
export function demoWhisper(seat: number, kind: WhisperKind, text: string) {
  current?.whisper(seat, kind, text)
}

export function demoSeatAll() {
  current?.seatAll()
}

/** 开一个演示房间（host.ts 的 connect 用） */
export function startDemoSocket(onMessage: (msg: ServerMessage) => void, onStatus: (s: SocketStatus) => void): DemoSocket {
  current?.stop()
  current = new DemoSocket(onMessage, onStatus)
  return current
}
