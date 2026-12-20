// 玩家的演示房间（/online/?tutorial，新手教程用）：不连中转，本机模拟一个说书人和 7 个玩家。
// 和 RoomSocket 一样有 send / stop，玩家页（player.ts）照常用，界面和真进房间时一样。
// 说书人做什么由教程的步骤推着走（player/PlayerTour.tsx 调这里的 demoHost），玩家发来的东西照中转的规矩回：已读、选人、私信、投 MVP、打分。
// 页面的 localStorage 换成了内存里的一份（memoryStorage.ts），演示里写的笔记、入的座都不会留下
import type { ClientMessage, EndedInfo, PublicDeath, RoomInfo, RoomMessage, ScriptCharacter, ScriptInfo, SeatInfo, ServerMessage, TimerInfo, Whisper } from './protocol'
import type { SocketStatus } from './relay'
import { isEnglish, t } from '../i18n'
import { GRIMOIRE } from '../site'

export const PLAYER_DEMO_CODE = 'DEMO'
export const isPlayerDemo = () => new URLSearchParams(location.search).has('tutorial')

const NAMES = isEnglish
  ? ['Alex', 'Beth', 'Chris', 'Dana', 'Eli', 'Fay', 'Gus', 'Hana']
  : ['阿明', '小红', '老王', '大刘', '小周', '阿杰', '小雨', '老陈'] // i18n-ignore 中文界面用的中文名
/** 一开始空着的座位（从 0 开始），玩家挑一个坐 */
const OPEN = [1, 4, 6]
const SEATS = 8

let current: PlayerDemoSocket | null = null

export class PlayerDemoSocket {
  private seats: SeatInfo[] = NAMES.map((name, i) => (OPEN.includes(i) ? { taken: false, name: '', online: false } : { taken: true, name, online: true }))
  private me = -1
  private inbox: RoomMessage[] = []
  private sent: Whisper[] = []
  private phase = '配版' // i18n-ignore 阶段名是数据
  private night = false
  private alive: boolean[] = Array(SEATS).fill(true)
  private deadVote: boolean[] = Array(SEATS).fill(true)
  private deaths: PublicDeath[] = []
  private timer: TimerInfo | null = null
  private ended: EndedInfo | null = null
  private mvp: (number | null) = null
  private script: ScriptInfo | null = null
  private timers: number[] = []
  private stopped = false
  private seq = 0
  private readonly onMessage: (msg: ServerMessage) => void

  constructor(onMessage: (msg: ServerMessage) => void, onStatus: (s: SocketStatus) => void) {
    this.onMessage = onMessage
    onStatus('connecting')
    void loadScript().then((s) => { this.script = s; if (this.me >= 0) this.onMessage({ type: 'script', script: s }) })
    this.later(300, () => { onStatus('online'); this.pushRoom() })
  }

  stop() {
    this.stopped = true
    this.timers.forEach((id) => window.clearTimeout(id))
    if (current === this) current = null
  }

  private later(ms: number, fn: () => void) {
    this.timers.push(window.setTimeout(() => { if (!this.stopped) fn() }, ms))
  }

  private room(): RoomInfo {
    return {
      code: PLAYER_DEMO_CODE, seats: this.seats.map((s) => ({ ...s })), phase: this.phase, night: this.night, hostOnline: true,
      alive: [...this.alive], deadVote: [...this.deadVote], deaths: [...this.deaths], timer: this.timer, ended: this.ended, serverTime: Date.now(),
    }
  }
  private pushRoom() { this.onMessage({ type: 'room', room: this.room() }) }
  private pushInbox() { this.onMessage({ type: 'inbox', messages: this.inbox.map((m) => ({ ...m })), sent: this.sent.map((w) => ({ ...w })) }) }
  private find(id: string) { return this.inbox.find((m) => m.id === id) }

  /** 和 RoomSocket 一样，发出去了返回 true */
  send(msg: ClientMessage): boolean {
    if (this.stopped) return false
    this.handle(msg)
    return true
  }

  private handle(msg: ClientMessage) {
    switch (msg.type) {
      case 'claim': {
        const s = this.seats[msg.seat]
        if (!s || s.taken) { this.onMessage({ type: 'error', code: 'seat-taken', message: '这个座位已经有人了' }); return } // i18n-ignore 中转的错误文字，显示时翻
        this.me = msg.seat
        this.seats[msg.seat] = { taken: true, name: msg.name, online: true }
        this.onMessage({ type: 'seated', seat: msg.seat, name: msg.name, seatToken: 'demo' })
        this.pushRoom()
        if (this.script) this.onMessage({ type: 'script', script: this.script })
        this.pushInbox()
        return
      }
      case 'seen': { const m = this.find(msg.id); if (m && !m.seenAt) { m.seenAt = Date.now(); this.pushInbox() } return }
      case 'ack': { const m = this.find(msg.id); if (m && !m.readAt) { m.readAt = Date.now(); this.pushInbox() } return }
      case 'respond': {
        const m = this.find(msg.id)
        if (!m || m.readAt) return
        Object.assign(m, { readAt: Date.now(), picks: msg.picks, rolePicks: msg.roles, skipped: msg.skip, reply: msg.note })
        this.pushInbox()
        return
      }
      case 'reply': { const m = this.find(msg.id); if (m && !m.readAt) { m.readAt = Date.now(); m.reply = msg.text; this.pushInbox() } return }
      case 'whisper': {
        if (this.sent.some((w) => w.id === msg.id)) { this.pushInbox(); return }
        this.sent.push({ id: msg.id, seat: this.me, kind: msg.kind, text: msg.text, phase: this.phase, sentAt: Date.now() })
        this.pushInbox()
        // 说书人看到了，过一会儿回一句
        this.later(900, () => { this.sent.forEach((w) => { w.readAt ??= Date.now() }); this.pushInbox() })
        this.later(2200, () => this.say(t('收到！有不懂的规则、想发动能力，都可以这样私信我。')))
        return
      }
      case 'mvpVote': {
        if (!this.ended?.mvp || this.ended.mvp.winners || this.mvp !== null || msg.seat === null) return
        this.mvp = msg.seat
        this.ended.mvp = { ...this.ended.mvp, voted: this.ended.mvp.voted + 1 }
        this.onMessage({ type: 'mvpPick', seat: msg.seat })
        this.pushRoom()
        return
      }
      case 'rateHost': {
        if (!this.ended || this.ended.ratingClosed) return
        this.onMessage({ type: 'ratePick', up: msg.up })
        return
      }
      case 'ping': this.onMessage({ type: 'pong' }); return
      // 账号、通知、在不在前台、成就、群聊这些演示里用不着
      default: return
    }
  }

  // ——— 说书人那边（教程的步骤调用） ———
  private message(m: Omit<RoomMessage, 'id' | 'seat' | 'phase' | 'sentAt'>) {
    this.inbox.push({ ...m, id: `demo-${++this.seq}`, seat: this.me, phase: this.phase, sentAt: Date.now() })
    this.pushInbox()
  }
  say(text: string) { this.message({ kind: 'text', text }) }
  last(kind: RoomMessage['kind']) { return [...this.inbox].reverse().find((m) => m.kind === kind) }
  get seat() { return this.me }

  sendRole() {
    if (this.last('role')) return
    const c = this.script?.characters.find((x) => x.id === 'fortuneteller')
    this.message({ kind: 'role', text: '', role: c ? { name: c.name, ability: c.ability, imageURL: c.imageURL, team: c.team } : { name: t('占卜师'), ability: '', imageURL: '', team: 'townsfolk' } })
  }
  startNight() {
    if (this.phase !== '配版') return // i18n-ignore 阶段名是数据
    const now = Date.now()
    this.phase = '第一夜' // i18n-ignore 阶段名是数据
    this.night = true
    // 开始游戏时其他人也都坐齐了
    this.seats = this.seats.map((x, i) => (x.taken ? x : { taken: true, name: NAMES[i], online: true }))
    this.timer = { gameStart: now, phaseStart: now, night: true, timerAt: now, timerElapsed: 0, running: false, countdown: 0 }
    this.pushRoom()
  }
  sendChoose() {
    if (this.last('choose')) return
    this.message({ kind: 'choose', text: '', count: 2 })
  }
  /** 占卜师的回答：选的两个人里有没有恶魔（恶魔坐在玩家左手边隔两个的位置） */
  sendInfo() {
    const choose = this.last('choose')
    if (this.inbox.some((m) => m.kind === 'text' && m.sentAt >= (choose?.sentAt ?? 0) && m.phase === this.phase)) return
    const picks = choose?.picks?.length ? choose.picks : [(this.me + 1) % SEATS, (this.me + 2) % SEATS]
    const yes = picks.includes(this.demon)
    this.say(t('{a}号和{b}号之中：{answer}', { a: picks[0] + 1, b: picks[1] + 1, answer: yes ? t('有恶魔') : t('没有恶魔') }))
  }
  /** 恶魔：从我往后数第三个起、第一个有人坐的座位 */
  get demon() {
    for (let i = 3; i < SEATS + 3; i++) { const seat = (this.me + i) % SEATS; if (seat !== this.me && this.seats[seat]?.taken) return seat }
    return (this.me + 3) % SEATS
  }
  dawn() {
    if (!this.night) return
    const now = Date.now()
    this.phase = '第1天' // i18n-ignore 阶段名是数据
    this.night = false
    if (this.timer) this.timer = { ...this.timer, phaseStart: now, night: false, timerAt: now }
    this.pushRoom()
  }
  /** 第一天处决了一个人，入夜，第二夜恶魔杀一个人，天亮 */
  secondDay() {
    if (this.phase !== '第1天') return // i18n-ignore 阶段名是数据
    // 从我往后数，挑有人坐的、不是我也不是恶魔的两个座位
    const others = Array.from({ length: SEATS - 1 }, (_, i) => (this.me + 2 + i) % SEATS).filter((i) => i !== this.me && i !== this.demon && this.seats[i]?.taken)
    const killed = others[0], executed = others[2] ?? others[1]
    this.alive[executed] = false
    this.deaths.push({ seat: executed, cause: 'executed', n: 1 })
    this.alive[killed] = false
    this.deaths.push({ seat: killed, cause: 'died', night: true, n: 2 })
    const now = Date.now()
    this.phase = '第2天' // i18n-ignore 阶段名是数据
    if (this.timer) this.timer = { ...this.timer, phaseStart: now, night: false, timerAt: now }
    this.pushRoom()
  }
  /** 第二天处决了恶魔，善良获胜 */
  end() {
    if (this.ended) return
    this.alive[this.demon] = false
    this.deaths.push({ seat: this.demon, cause: 'executed', n: 2 })
    const results = Array.from({ length: SEATS }, (_, i) => i !== this.demon && i !== (this.me + 6) % SEATS)
    this.ended = { winner: 'good', results, version: 1, gameId: 'demo', playId: 'demo', mvp: { voted: 4, total: SEATS } }
    this.pushRoom()
  }
  /** 大家都投完了，公布 MVP：玩家投的那个人当选 */
  revealMvp() {
    if (!this.ended?.mvp || this.ended.mvp.winners) return
    const pick = this.mvp ?? this.demon
    const counts = Array(SEATS).fill(0)
    counts[pick] = 4
    counts[(pick + 1) % SEATS] = 2
    counts[(pick + 4) % SEATS] = 2
    this.ended = { ...this.ended, mvp: { voted: SEATS, total: SEATS, counts, winners: [pick] }, rating: { up: 7, down: 0 }, ratingClosed: true }
    this.pushRoom()
  }
}

export function startPlayerDemo(onMessage: (msg: ServerMessage) => void, onStatus: (s: SocketStatus) => void) {
  current?.stop()
  current = new PlayerDemoSocket(onMessage, onStatus)
  return current
}

/** 教程步骤推着说书人走 */
export const demoHost = () => current

/** 演示用的剧本《暗流涌动》（和魔典的新手教程同一份），玩家页“角色”里看全部能力 */
async function loadScript(): Promise<ScriptInfo | null> {
  try {
    const res = await fetch(`${GRIMOIRE}${isEnglish ? 'demo-trouble-brewing-en.json' : 'demo-trouble-brewing.json'}`)
    let items = (await res.json()) as Record<string, unknown>[]
    if (isEnglish) items = (await import('../game/officialRoles')).expandOfficialRoles(items).items
    const meta = items.find((x) => x.id === '_meta')
    const all: ScriptCharacter[] = items.filter((x) => x.id !== '_meta' && typeof x.name === 'string').map((x) => {
      const stem = /\/([a-z_]+)\.png/i.exec(String(x.image ?? ''))?.[1]
      return {
        id: (isEnglish ? String(x.id) : stem ?? String(x.id)).replace(/_/g, ''), name: String(x.name), ability: String(x.ability ?? ''),
        imageURL: String(x.image ?? ''), team: String(x.team ?? ''), firstNightOrder: Number(x.firstNight ?? 0), otherNightOrder: Number(x.otherNight ?? 0),
      }
    })
    return {
      name: String(meta?.name ?? t('暗流涌动')),
      characters: all.filter((c) => c.team !== 'traveler' && c.team !== 'traveller'),
      travelers: all.filter((c) => c.team === 'traveler' || c.team === 'traveller'),
    }
  } catch {
    return null
  }
}
