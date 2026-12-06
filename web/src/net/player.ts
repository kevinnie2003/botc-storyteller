// 玩家这边的联机：用房间号连上，选座位，收说书人的信息，回复已读和选择
import { lang, t } from '../i18n'
import { create } from 'zustand'
import { relayURL, RoomSocket, type SocketStatus } from './relay'
import type { AchievementNote, FinalInfo, GrimoireInfo, GroupInfo, LiveStory, RoomInfo, RoomMessage, ScriptInfo, ServerMessage, Whisper, WhisperKind } from './protocol'
import { uuid } from '../game/uuid'
import { getSubscription } from './push'
import { accountToken, useAccount } from './account'

interface PlayerState {
  code: string
  status: SocketStatus | 'off'
  room: RoomInfo | null
  /** 入座了就是座位号（从 0 开始），没有就是 -1 */
  seat: number
  name: string
  inbox: RoomMessage[]
  /** 自己发给说书人的 */
  sent: Whisper[]
  /** 这一局的剧本（看全部角色能力） */
  script: ScriptInfo | null
  /** 游戏结束后的复盘（整局记录和 AI 复盘） */
  final: FinalInfo | null
  /** 中转的时钟比本机快多少毫秒（计时用） */
  clockOffset: number
  /** 这个座位的战绩记到哪个账号（中转确认过的用户名），没登录是 null */
  accountName: string | null
  /** MVP 评选我投了谁（座位从 0 开始），没投是 null */
  mvpPick: number | null
  /** 说书人开新的一局、让大家重新选座位时，上一局坐的座位（选座位页给个“坐回去”按钮），没有是 -1 */
  lastSeat: number
  /** 我在的群（说书人拉的） */
  groups: GroupInfo[]
  /** 在旁观（不入座）：昵称，和说书人允许时看到的魔典 */
  watching: boolean
  live: GrimoireInfo | null
  /** 说书人那边的夜晚顺序和记录（和魔典一起，说书人允许时才有） */
  story: LiveStory | null
  /** 我给说书人点的赞（true）、踩（false），没点是 null */
  ratePick: boolean | null
  error: string
}

const SAVE_KEY = 'RoomPlayer'
interface Saved { code: string; seatToken: string }
function readSaved(): Saved | null {
  try { return JSON.parse(localStorage.getItem(SAVE_KEY) ?? 'null') as Saved | null } catch { return null }
}
function writeSaved(v: Saved | null) {
  try { if (v) localStorage.setItem(SAVE_KEY, JSON.stringify(v)); else localStorage.removeItem(SAVE_KEY) } catch { /* 存不了就算了 */ }
}

/** 旁观的口令：刷新页面还是旁观 */
const WATCH_KEY = 'RoomWatch'
function readWatch(code: string): string {
  try {
    const v = JSON.parse(localStorage.getItem(WATCH_KEY) ?? 'null') as { code: string; watchToken: string } | null
    return v && v.code === code ? v.watchToken : ''
  } catch { return '' }
}
function writeWatch(v: { code: string; watchToken: string } | null) {
  try { if (v) localStorage.setItem(WATCH_KEY, JSON.stringify(v)); else localStorage.removeItem(WATCH_KEY) } catch { /* 存不了就算了 */ }
}

/** 上一局的座位存一份，刷新了页面重新进房间也还在 */
const LAST_SEAT_KEY = 'RoomLastSeat'
function readLastSeat(code: string): number {
  try {
    const v = JSON.parse(localStorage.getItem(LAST_SEAT_KEY) ?? 'null') as { code: string; seat: number } | null
    return v && v.code === code && Number.isInteger(v.seat) ? v.seat : -1
  } catch { return -1 }
}
function writeLastSeat(code: string, seat: number) {
  try { if (seat >= 0) localStorage.setItem(LAST_SEAT_KEY, JSON.stringify({ code, seat })); else localStorage.removeItem(LAST_SEAT_KEY) } catch { /* 存不了就算了 */ }
}

export const usePlayer = create<PlayerState>(() => ({ code: '', status: 'off', room: null, seat: -1, name: '', inbox: [], sent: [], script: null, final: null, clockOffset: 0, accountName: null, mvpPick: null, ratePick: null, lastSeat: -1, groups: [], watching: false, live: null, story: null, error: '' }))
const set = (patch: Partial<PlayerState>) => usePlayer.setState(patch)

let socket: RoomSocket | null = null
let seatToken = ''
let watchToken = ''

/** 上次加入的房间（开始页上显示“回到房间”） */
export const savedPlayerRoom = () => readSaved()?.code ?? ''

/** 游戏结束了：取复盘。AI 复盘好了说书人会再传一次（version 变了），再取一次 */
let finalVersion = 0
async function loadFinal(code: string, version: number) {
  if (version === finalVersion) return
  finalVersion = version
  try {
    const res = await fetch(`${relayURL()}/rooms/${code}/final`)
    if (!res.ok) return
    const final = await res.json() as FinalInfo
    if (usePlayer.getState().code === code) set({ final })
  } catch {
    finalVersion = 0
  }
}

function onMessage(msg: ServerMessage) {
  switch (msg.type) {
    case 'room':
      set({ room: msg.room, ...(msg.room.serverTime ? { clockOffset: msg.room.serverTime - Date.now() } : null) })
      if (msg.room.ended) void loadFinal(msg.room.code, msg.room.ended.version)
      else if (usePlayer.getState().final) {
        // 说书人开了新的一局（沿用这个房间）
        finalVersion = 0
        set({ final: null, mvpPick: null, ratePick: null })
      }
      return
    case 'seated':
      seatToken = msg.seatToken
      watchToken = ''
      writeWatch(null)
      writeSaved({ code: usePlayer.getState().code, seatToken })
      writeLastSeat('', -1)
      set({ seat: msg.seat, name: msg.name, error: '', accountName: null, mvpPick: null, ratePick: null, lastSeat: -1, watching: false, live: null, story: null })
      sendVisible()
      void syncPush()
      sendAccount()
      return
    case 'account':
      set({ accountName: msg.username })
      return
    case 'mvpPick':
      set({ mvpPick: msg.seat })
      return
    case 'ratePick':
      set({ ratePick: msg.up })
      return
    case 'groups':
      set({ groups: msg.groups })
      return
    case 'watching':
      watchToken = msg.watchToken
      writeWatch({ code: usePlayer.getState().code, watchToken })
      set({ watching: true, name: msg.name, error: '' })
      return
    case 'live':
      set({ live: msg.grimoire, story: msg.grimoire ? msg.story ?? null : null })
      return
    case 'script':
      set({ script: msg.script })
      return
    case 'inbox':
      set({ inbox: msg.messages, sent: msg.sent ?? [] })
      return
    case 'kicked': {
      if (msg.reason === 'unwatch') {
        watchToken = ''
        writeWatch(null)
        set({ watching: false, live: null, story: null, error: t('说书人请你离开了旁观') })
        return
      }
      seatToken = ''
      writeSaved(null)
      // 新的一局重新选座位：记下原来的座位，好一键坐回去；被说书人移出座位就不给
      const { seat, code } = usePlayer.getState()
      const lastSeat = msg.reason === 'reset' ? seat : -1
      writeLastSeat(code, lastSeat)
      set({ lastSeat, seat: -1, inbox: [], sent: [], groups: [], error: msg.reason === 'reset' ? t('新的一局开始了，请重新选座位') : t('说书人把你移出了座位，请重新选座位') })
      return
    }
    case 'error': {
      // 中转写的是中文，这里翻译；“几号已经有人了”带座位号，按 code 认
      const error = msg.code === 'seat-taken' && lastClaim >= 0 ? t('{n}号已经有人了', { n: lastClaim + 1 }) : t(msg.message)
      if (msg.code === 'bad-token') {
        seatToken = ''
        writeSaved(null)
        set({ seat: -1, inbox: [], sent: [], error })
      } else if (msg.code === 'no-room' || msg.code === 'closed') {
        leaveRoom()
        set({ error })
      } else {
        set({ error })
      }
    }
  }
}

/** 连上房间：带着上次的座位口令就直接回到原座位 */
export function joinRoom(code: string) {
  socket?.stop()
  const saved = readSaved()
  seatToken = saved && saved.code === code ? saved.seatToken : ''
  watchToken = seatToken ? '' : readWatch(code)
  finalVersion = 0
  set({ code, room: null, seat: -1, inbox: [], sent: [], script: null, final: null, lastSeat: readLastSeat(code), groups: [], watching: false, live: null, story: null, error: '' })
  socket = new RoomSocket(
    code,
    () => (seatToken ? { type: 'hello', seatToken } : watchToken ? { type: 'hello', watchToken } : { type: 'hello' }),
    onMessage,
    (status) => set({ status }),
  )
}

/** 最后点的座位（中转说“几号已经有人了”时用） */
let lastClaim = -1

export function claimSeat(seat: number, name: string) {
  lastClaim = seat
  set({ error: '' })
  socket?.send({ type: 'claim', seat, name })
}

/** 旁观：不入座，不能发言、投票；说书人允许了才看得到魔典 */
export function watchRoom(name: string) {
  set({ error: '' })
  socket?.send({ type: 'watch', name })
}

/** 不旁观了（回到选座位） */
export function stopWatching() {
  socket?.send({ type: 'unwatch' })
  watchToken = ''
  writeWatch(null)
  set({ watching: false, live: null, story: null })
}

/** 在群里发言 */
export function sayInGroup(group: string, text: string): boolean {
  return !!socket?.send({ type: 'groupSay', group, id: uuid(), text })
}

/** 游戏结束后，把这局新达成的成就告诉说书人（他那边做成就统计） */
export function sendAchievements(list: AchievementNote[]) {
  if (usePlayer.getState().seat >= 0) socket?.send({ type: 'achievements', list })
}

/** 这条已经显示在手机上、玩家在看 */
export function seenMessage(id: string) {
  socket?.send({ type: 'seen', id })
}

export function ackMessage(id: string) {
  socket?.send({ type: 'ack', id })
}

/**
 * 玩家在看这个页面就不用推送；切到别的 app 时告诉中转。
 * 电脑上切到别的程序时标签页还算“显示着”，所以还要看窗口有没有焦点
 */
function sendVisible() {
  socket?.send({ type: 'visible', visible: document.visibilityState === 'visible' && document.hasFocus() })
}
const onVisibility = () => { if (usePlayer.getState().seat >= 0) sendVisible() }
document.addEventListener('visibilitychange', onVisibility)
window.addEventListener('focus', onVisibility)
window.addEventListener('blur', onVisibility)

/** 开了通知的话，把推送订阅交给中转（每次入座都交一次，换座位也跟着走） */
export async function syncPush(): Promise<boolean> {
  try {
    const sub = await getSubscription()
    if (!sub) return false
    return !!socket?.send({ type: 'push', sub: { ...sub, lang } })
  } catch (e) {
    console.warn('push', e)
    return false
  }
}

/** 登录了账号就告诉中转，这个座位的战绩记到这个账号（每次入座、登录、退出登录都发一次） */
function sendAccount() {
  if (usePlayer.getState().seat < 0) return
  const token = accountToken()
  if (!token && usePlayer.getState().accountName === null) return
  socket?.send({ type: 'account', token: token || null })
}
let lastToken = accountToken()
let lastName = useAccount.getState().user?.username ?? ''
useAccount.subscribe((s) => {
  const name = s.user?.username ?? ''
  if (s.token === lastToken && name === lastName) return
  lastToken = s.token
  lastName = name
  sendAccount()
})

/** 发给说书人：文字（申请发动能力、申请私聊是以前的版本发的，说书人那边还认） */
/** 游戏结束后投全场 MVP（公布前可以改） */
/** 游戏结束后给说书人点赞、点踩（null 撤回），匿名 */
export function rateHost(up: boolean | null): boolean {
  return !!socket?.send({ type: 'rateHost', up })
}

export function voteMvp(seat: number): boolean {
  return !!socket?.send({ type: 'mvpVote', seat })
}

export function sendWhisper(kind: WhisperKind, text: string): boolean {
  return !!socket?.send({ type: 'whisper', id: uuid(), kind, text })
}

/** 回复说书人“请你发动能力”，空字符串就是这次不发动 */
export function replyMessage(id: string, text: string) {
  socket?.send({ type: 'reply', id, text })
}

export function respondMessage(id: string, picks: number[]) {
  socket?.send({ type: 'respond', id, picks })
}

/** 离开房间：让出座位、断开 */
export function leaveRoom(freeSeat = false) {
  if (freeSeat) socket?.send({ type: usePlayer.getState().watching ? 'unwatch' : 'leave' })
  window.setTimeout(() => { socket?.stop(); socket = null }, freeSeat ? 150 : 0)
  seatToken = ''
  watchToken = ''
  writeSaved(null)
  writeWatch(null)
  writeLastSeat('', -1)
  set({ code: '', status: 'off', room: null, seat: -1, inbox: [], sent: [], script: null, final: null, accountName: null, lastSeat: -1, groups: [], watching: false, live: null, story: null })
}
