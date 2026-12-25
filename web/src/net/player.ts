// 玩家这边的联机：用房间号连上，选座位，收说书人的信息，回复已读和选择
import { lang, t } from '../i18n'
import { create } from 'zustand'
import { relayURL, RoomSocket, type SocketStatus } from './relay'
import { fillIcons, type IconMap } from './icons'
import type { AchievementNote, ClientMessage, FinalInfo, GrimoireInfo, GroupAsk, GroupInfo, LiveStory, RoomError, RoomInfo, RoomMessage, ScriptInfo, ServerMessage, TalkLine, TalkStat, WatchMessage, Whisper, WhisperKind } from './protocol'
import { uuid } from '../game/uuid'
import { getSubscription } from './push'
import { noteRoom } from './roomState'
import { loadOutbox, saveOutbox } from './outboxStore'
import { accountAPI, accountToken, useAccount } from './account'
import { newerStat } from '../online/talkCount'
import { isPlayerDemo, PLAYER_DEMO_CODE, startPlayerDemo } from './playerDemo'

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
  /** 发了还没确认送到的私信（网不好时），显示“发送中” */
  sending: { id: string; kind: WhisperKind; text: string }[]
  /** 群聊里（group 是群的编号）、旁观聊天里（group 是空的）发的，还没确认送到 */
  saying: { id: string; group: string; text: string }[]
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
  /** 结束时我坐几号（结束后换了座位的和现在不一样，-1 是没打这局、结束后才坐下的）；null 就是现在坐的 */
  endSeat: number | null
  /** 说书人开新的一局、让大家重新选座位时，上一局坐的座位（选座位页给个“坐回去”按钮），没有是 -1 */
  lastSeat: number
  /** 我在的群（说书人拉的） */
  groups: GroupInfo[]
  /** 我的拉群申请（等说书人同意，或者说书人没同意） */
  groupAsk: GroupAsk | null
  /** 在旁观（不入座）：昵称，和说书人允许时看到的魔典 */
  watching: boolean
  /** 旁观时我的 id（旁观聊天室里认哪句是我发的） */
  watchId: string
  /** 旁观聊天室（旁观的人和说书人） */
  watchChat: WatchMessage[]
  live: GrimoireInfo | null
  /** 说书人那边的夜晚顺序和记录（和魔典一起，说书人允许时才有） */
  story: LiveStory | null
  /** 录音转出来的文字（说书人允许看魔典的旁观、结束后大家看，中转转好就发过来） */
  talk: TalkLine[]
  /** 我录的几段私聊怎么样了（中转数的，online/talkCount.ts） */
  talkStat: TalkStat | null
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

/** 这个座位不是我的了：存着的口令也清掉。另一个标签页刚坐了别的座位、存了新的口令就不动它 */
function forgetSeat() {
  if (!seatToken || readSaved()?.seatToken === seatToken) writeSaved(null)
  seatToken = ''
}

/** 旁观的口令：刷新页面还是旁观 */
const WATCH_KEY = 'RoomWatch'
function watchSaved(): { code: string; watchToken: string } | null {
  try { return JSON.parse(localStorage.getItem(WATCH_KEY) ?? 'null') as { code: string; watchToken: string } | null } catch { return null }
}
function readWatch(code: string): string {
  const v = watchSaved()
  return v && v.code === code ? v.watchToken : ''
}
function writeWatch(v: { code: string; watchToken: string } | null) {
  try { if (v) localStorage.setItem(WATCH_KEY, JSON.stringify(v)); else localStorage.removeItem(WATCH_KEY) } catch { /* 存不了就算了 */ }
}

/** 这台设备旁观用的口令，一直不变：不旁观了、退出房间再回来还是同一个人，聊天里以前说的话认得出是自己的 */
const WATCH_ID_KEY = 'RoomWatchID'
let deviceWatch = ''
function deviceWatchToken(): string {
  if (deviceWatch) return deviceWatch
  try { deviceWatch = localStorage.getItem(WATCH_ID_KEY) ?? '' } catch { /* 读不了就每次新的 */ }
  if (!deviceWatch) {
    deviceWatch = uuid()
    try { localStorage.setItem(WATCH_ID_KEY, deviceWatch) } catch { /* 存不了就算了 */ }
  }
  return deviceWatch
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

export const usePlayer = create<PlayerState>(() => ({ code: '', status: 'off', room: null, seat: -1, name: '', inbox: [], sent: [], script: null, final: null, clockOffset: 0, accountName: null, mvpPick: null, endSeat: null, ratePick: null, lastSeat: -1, groups: [], groupAsk: null, watching: false, watchId: '', watchChat: [], live: null, story: null, talk: [], talkStat: null, error: '', sending: [], saying: [] }))
const set = (patch: Partial<PlayerState>) => usePlayer.setState(patch)

/** 真的房间连中转；新手教程的演示房间（playerDemo.ts）在本机模拟，有一样的 send / stop */
let socket: Pick<RoomSocket, 'send' | 'stop'> & { expectReply?: RoomSocket['expectReply'] } | null = null
let seatToken = ''
let watchToken = ''
/** 刚空出来的座位、刚才旁观用的口令：网不好时“离开”可能没送到，入座、旁观时再带给中转清一次 */
let leftSeat = ''
let leftWatch = ''

export const savedWatching = () => !!watchSaved()?.code

/** 上次在的房间：打开网页直接回去。在旁观的也算（入座时旁观的记录会清掉，所以有就是后来的） */
export const savedPlayerRoom = () => watchSaved()?.code || (readSaved()?.code ?? '')

/** 剧本里嵌着的小图（net/icons.ts）：编号变了取一次，取到后把已经收到的也补上 */
let icons: IconMap = {}
let iconsLoaded = ''
async function loadIcons(code: string, key: string) {
  if (key === iconsLoaded) return
  iconsLoaded = key
  try {
    const res = await fetch(`${relayURL()}/rooms/${code}/icons`)
    if (!res.ok) throw new Error()
    const map = await res.json() as IconMap
    if (usePlayer.getState().code !== code || iconsLoaded !== key) return
    icons = map
    const s = usePlayer.getState()
    set({ script: fillIcons(s.script, map), inbox: fillIcons(s.inbox, map), live: fillIcons(s.live, map), story: fillIcons(s.story, map) })
  } catch {
    // 下次房间信息更新时再取
    if (iconsLoaded === key) iconsLoaded = ''
  }
}
function forgetIcons() { icons = {}; iconsLoaded = '' }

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

/**
 * 说书人没生成 AI 复盘：用自己的 AI 生成好传给中转，大家手机上都会显示（中转只在还没有复盘时收）。
 * 不带复盘就是先问一下能不能传（生成之前问，免得 AI 白花钱）。
 * 成功返回 null，不成功返回中转的报错：error 是中文，显示时 t() 翻；要判断是哪种用 code
 */
export async function uploadRecap(recap?: unknown): Promise<RoomError | null> {
  const code = usePlayer.getState().code
  if (!code || !seatToken) return { error: '当前未入座此房间', code: 'not-seated' } // i18n-ignore 中转的错误文字，显示时翻
  try {
    const res = await fetch(`${relayURL()}/rooms/${code}/recap`, recap === undefined
      ? { headers: { Authorization: `Bearer ${seatToken}` } }
      : { method: 'POST', headers: { Authorization: `Bearer ${seatToken}`, 'Content-Type': 'text/plain' }, body: JSON.stringify(recap) })
    if (res.ok) return null
    const body = await res.json().catch(() => null) as Partial<RoomError> | null
    return { error: body?.error || '上传失败', code: body?.code } // i18n-ignore
  } catch {
    return { error: '网络连接失败' } // i18n-ignore
  }
}

function onMessage(msg: ServerMessage) {
  switch (msg.type) {
    case 'room':
      set({ room: msg.room, ...(msg.room.serverTime ? { clockOffset: msg.room.serverTime - Date.now() } : null), ...(msg.room.ended ? null : { endSeat: null }) })
      noteRoom(msg.room.code, !!msg.room.ended)
      if (msg.room.icons) void loadIcons(msg.room.code, msg.room.icons)
      // 演示房间没有复盘可取
      if (msg.room.ended && msg.room.code !== PLAYER_DEMO_CODE) void loadFinal(msg.room.code, msg.room.ended.version)
      else if (usePlayer.getState().final) {
        // 说书人开了新的一局（沿用这个房间）
        finalVersion = 0
        set({ final: null, mvpPick: null, ratePick: null })
      }
      return
    case 'seated':
      seatToken = msg.seatToken
      watchToken = ''
      leftSeat = ''
      leftWatch = ''
      writeWatch(null)
      writeSaved({ code: usePlayer.getState().code, seatToken })
      writeLastSeat('', -1)
      set({ seat: msg.seat, name: msg.name, error: '', accountName: null, mvpPick: null, endSeat: null, ratePick: null, lastSeat: -1, watching: false, watchId: '', watchChat: [], live: null, story: null, talk: [] })
      sendVisible()
      void syncPush()
      sendAccount()
      // 断线前没确认送到的再发一次
      for (const m of outbox.values()) socket?.send(m)
      return
    case 'account':
      set({ accountName: msg.username })
      return
    case 'mvpPick':
      set({ mvpPick: msg.seat, endSeat: msg.endSeat ?? null })
      return
    case 'ratePick':
      set({ ratePick: msg.up })
      return
    case 'groups':
      confirmGroups(msg.groups)
      set({ groups: msg.groups })
      return
    case 'groupAsks':
      set({ groupAsk: msg.asks[0] ?? null })
      return
    case 'watching':
      watchToken = msg.watchToken
      leftSeat = ''
      writeWatch({ code: usePlayer.getState().code, watchToken })
      set({ watching: true, watchId: msg.id, name: msg.name, error: '' })
      for (const m of outbox.values()) if (m.type === 'watchSay') socket?.send(m)
      return
    case 'watchChat':
      for (const [key, m] of outbox) if (m.type === 'watchSay' && msg.messages.some((x) => x.id === m.id)) outbox.delete(key)
      keepOutbox()
      set({ watchChat: msg.messages })
      syncSending()
      return
    case 'talk': {
      const have = msg.reset ? [] : usePlayer.getState().talk
      set({ talk: [...have, ...msg.lines] })
      return
    }
    case 'talkStat':
      set({ talkStat: msg.stat })
      return
    case 'live':
      set({ live: fillIcons(msg.grimoire, icons), story: msg.grimoire ? fillIcons(msg.story ?? null, icons) : null })
      return
    case 'script':
      set({ script: fillIcons(msg.script, icons) })
      return
    case 'inbox':
      confirmInbox(msg.messages, msg.sent ?? [])
      set({ inbox: fillIcons(msg.messages, icons), sent: msg.sent ?? [] })
      return
    case 'kicked': {
      if (msg.reason === 'unwatch') {
        watchToken = ''
        writeWatch(null)
        set({ watching: false, watchId: '', watchChat: [], live: null, story: null, talk: [], error: t('你已被说书人移出旁观') })
        return
      }
      forgetSeat()
      // 在这个浏览器的另一个标签页里离开、换了座位：这一页也回到选座位
      if (msg.reason === 'left') { clearOutbox(); set({ seat: -1, inbox: [], sent: [], groups: [], groupAsk: null, talkStat: null, error: t('你在另一个页面离开了座位') }); return }
      // 新的一局重新选座位：不给“坐回几号”，大家常换位置，要按现在坐的位置选（手机上的座位号和桌上不一样，结算、战绩就记错了）。
      // 上一局的复盘、评选、赞踩也清掉
      writeLastSeat(usePlayer.getState().code, -1)
      if (msg.reason === 'reset') { finalVersion = 0; set({ final: null, mvpPick: null, ratePick: null }) }
      clearOutbox()
      set({ lastSeat: -1, seat: -1, talkStat: null, inbox: [], sent: [], groups: [], groupAsk: null, error: msg.reason === 'reset' ? t('新的一局开始了，请按现在坐的位置重新选座位') : t('你已被说书人移出座位，请重新选择') })
      return
    }
    case 'error': {
      // 中转写的是中文，这里翻译；“几号已经有人了”带座位号，按 code 认
      const error = msg.code === 'seat-taken' && lastClaim >= 0 ? (lastShare ? t('{n}号座位已满', { n: lastClaim + 1 }) : t('{n}号座位已被占用', { n: lastClaim + 1 })) : t(msg.message)
      if (msg.code === 'bad-token') {
        forgetSeat()
        clearOutbox()
        set({ seat: -1, talkStat: null, inbox: [], sent: [], error })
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
  leftSeat = ''
  leftWatch = ''
  finalVersion = 0
  forgetIcons()
  // 刷新前还没确认送到的，回到同一个座位就接着发
  outbox.clear()
  if (!isPlayerDemo()) for (const [key, m] of loadOutbox(code, seatToken || watchToken)) outbox.set(key, m)
  syncSending()
  set({ code, room: null, seat: -1, talkStat: null, inbox: [], sent: [], script: null, final: null, lastSeat: readLastSeat(code), groups: [], groupAsk: null, watching: false, watchId: '', watchChat: [], live: null, story: null, talk: [], error: '' })
  socket = code === PLAYER_DEMO_CODE && isPlayerDemo() ? startPlayerDemo(onMessage, (status) => set({ status })) : new RoomSocket(
    code,
    () => (seatToken ? { type: 'hello', seatToken } : watchToken ? { type: 'hello', watchToken } : { type: 'hello' }),
    onMessage,
    (status) => set({ status }),
  )
}

/** 最后点的座位（中转说“几号已经有人了”时用） */
let lastClaim = -1
let lastShare = false

/** share：和已经坐在这里的人一起坐（说书人在设置里允许了两个人坐同一个座位） */
export function claimSeat(seat: number, name: string, share = false) {
  lastClaim = seat
  lastShare = share
  set({ error: '' })
  socket?.send({ type: 'claim', seat, name, ...(share ? { share: true } : {}), ...(leftSeat ? { left: leftSeat } : {}), ...(leftWatch ? { watchToken: leftWatch } : {}) })
}

/** 旁观：不入座，不能发言、投票；说书人允许了才看得到魔典 */
export function watchRoom(name: string) {
  set({ error: '' })
  socket?.send({ type: 'watch', name, token: deviceWatchToken(), ...(leftSeat ? { left: leftSeat } : {}) })
}

/** 不旁观了（回到选座位） */
export function stopWatching() {
  socket?.send({ type: 'unwatch' })
  leftWatch = watchToken
  watchToken = ''
  writeWatch(null)
  set({ watching: false, watchId: '', watchChat: [], live: null, story: null, talk: [] })
}

/** 在旁观聊天室发言 */
export function sayToWatchers(text: string): boolean {
  const id = uuid()
  return sendSure(`w:${id}`, { type: 'watchSay', id, text })
}

/** 在群里发言 */
export function sayInGroup(group: string, text: string): boolean {
  const id = uuid()
  return sendSure(`g:${id}`, { type: 'groupSay', group, id, text })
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
  sendSure(`m:${id}`, { type: 'ack', id })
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
    // 登录着的话也存到账号上：好友邀请进房间时推到这台手机
    if (accountToken()) void accountAPI('/me/push', { body: { sub: { ...sub, lang } } }).catch(() => {})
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
let lastAvatar = useAccount.getState().user?.avatar ?? ''
// 换了头像也再发一次：中转按账号取头像，玩家列表里跟着换
useAccount.subscribe((s) => {
  const name = s.user?.username ?? ''
  const avatar = s.user?.avatar ?? ''
  if (s.token === lastToken && name === lastName && avatar === lastAvatar) return
  lastToken = s.token
  lastName = name
  lastAvatar = avatar
  sendAccount()
  // 刚登录：通知开着就把这台手机的订阅存到账号上
  if (s.token) void syncAccountPush()
})

/** 没入座也存：开着通知、登录着，就把这台手机的推送订阅存到账号上（好友邀请用）。打开玩家页时、登录时调用 */
export async function syncAccountPush(): Promise<void> {
  if (!accountToken()) return
  try {
    const sub = await getSubscription()
    if (sub) await accountAPI('/me/push', { body: { sub: { ...sub, lang } } })
  } catch { /* 下次再存 */ }
}

/** 发给说书人：文字（申请发动能力、申请私聊是以前的版本发的，说书人那边还认） */
/** 游戏结束后投全场 MVP（公布前可以改） */
/** 游戏结束后给说书人点赞、点踩（null 撤回），匿名 */
export function rateHost(up: boolean | null): boolean {
  const ok = !!socket?.send({ type: 'rateHost', up })
  if (ok) socket?.expectReply?.()
  return ok
}

/** 申请拉群（seats 是要拉进来的其他座位），说书人同意了才建；再申请一次就换掉原来的 */
export function askGroup(name: string, seats: number[]): boolean {
  return !!socket?.send({ type: 'groupAsk', ask: { id: uuid(), name, seats } })
}

/** 撤回拉群申请，或者看过了“说书人没同意” */
export function clearGroupAsk(): boolean {
  return !!socket?.send({ type: 'groupAsk', ask: null })
}

/** 开始、停止录私聊（说书人那边看得到谁在录） */
export function setTalking(on: boolean): boolean {
  return !!socket?.send({ type: 'talking', on })
}

/**
 * 传一段私聊录音给中转，等说书人取走去转（player/talkRecorder.ts）。
 * phase、at 是开始录的那一刻（入夜、结束时手上那段算白天的），withSeats 是和几号私聊（可以空着）。成功返回空字符串，不成功返回中转的错误文字（中文，显示时 t() 翻）和状态码（0 是连不上）
 */
export async function uploadTalk(audio: string, type: string, seconds: number, phase: string, at: number, withSeats: number[], id: string): Promise<RoomError & { status: number }> {
  const code = usePlayer.getState().code
  if (!code || !seatToken || isPlayerDemo()) return { error: '当前未入座此房间', code: 'not-seated', status: 403 } // i18n-ignore 中转的错误文字，显示时翻
  try {
    const res = await fetch(`${relayURL()}/rooms/${code}/talk`, {
      method: 'POST', headers: { Authorization: `Bearer ${seatToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, audio, type, seconds, phase, ago: Date.now() - at, ...(withSeats.length ? { with: withSeats } : {}) }), signal: AbortSignal.timeout(60_000),
    })
    if (res.ok) {
      const { stat } = await res.json().catch(() => ({})) as { stat?: TalkStat }
      usePlayer.setState((s) => ({ talkStat: newerStat(s.talkStat, stat) }))
      return { error: '', status: 200 }
    }
    const body = await res.json().catch(() => null) as Partial<RoomError> | null
    return { error: body?.error || '上传失败', code: body?.code, status: res.status } // i18n-ignore
  } catch {
    return { error: '网络连接失败', status: 0 } // i18n-ignore
  }
}

export function voteMvp(seat: number): boolean {
  const ok = !!socket?.send({ type: 'mvpVote', seat })
  if (ok) socket?.expectReply?.()
  return ok
}

/** 发私信：返回 true 是已经发出去了，false 是现在没连上，记着等连上再发 */
export function sendWhisper(kind: WhisperKind, text: string): boolean {
  const id = uuid()
  return sendSure(`w:${id}`, { type: 'whisper', id, kind, text })
}

/** 回复说书人“请你发动能力”，空字符串就是这次不发动 */
export function replyMessage(id: string, text: string) {
  sendSure(`m:${id}`, { type: 'reply', id, text })
}

/** 回复“请你选”：选的座位、角色，附带的一句话；skip 是这次不发动 */
export function respondMessage(id: string, picks: number[], extra: { roles?: string[]; skip?: boolean; note?: string } = {}) {
  sendSure(`m:${id}`, { type: 'respond', id, picks, ...extra })
}

/**
 * 还没确认送到的私信、群聊、确认、回复、选人。网不好时连接可能是假的，发出去就丢了：
 * 先记着（标签页里也存一份，刷新了接着发，outboxStore.ts），中转回的 inbox / groups 里有了才删；重新连上入座后再发一次（中转按 id 去重，回复、选人重发也一样）。
 * 同一条信息的确认、回复、选人用同一个键，后发的替换先发的
 */
const outbox = new Map<string, ClientMessage>()
function syncSending() {
  const all = [...outbox.values()]
  set({
    sending: all.flatMap((m) => (m.type === 'whisper' ? [{ id: m.id, kind: m.kind, text: m.text }] : [])),
    saying: all.flatMap((m) => (m.type === 'groupSay' ? [{ id: m.id, group: m.group, text: m.text }] : m.type === 'watchSay' ? [{ id: m.id, group: '', text: m.text }] : [])),
  })
}
const keepOutbox = () => { if (!isPlayerDemo()) saveOutbox(usePlayer.getState().code, seatToken || watchToken, outbox) }
function sendSure(key: string, msg: ClientMessage): boolean {
  outbox.set(key, msg)
  keepOutbox()
  if (msg.type === 'whisper' || msg.type === 'groupSay' || msg.type === 'watchSay') syncSending()
  const ok = !!socket?.send(msg)
  if (ok) socket?.expectReply?.()
  return ok
}
function clearOutbox() {
  outbox.clear()
  keepOutbox()
  syncSending()
}
function confirmInbox(messages: RoomMessage[], sent: Whisper[]) {
  if (!outbox.size) return
  const sentIds = new Set(sent.map((w) => w.id))
  const byId = new Map(messages.map((m) => [m.id, m]))
  for (const [key, m] of outbox) {
    if (m.type === 'whisper' && sentIds.has(m.id)) outbox.delete(key)
    if (m.type === 'ack' || m.type === 'reply' || m.type === 'respond') {
      const x = byId.get(m.id)
      // 没有这条了、收回了，也不用再发
      if (!x || x.cancelled || (m.type === 'respond' ? x.picks !== undefined : !!x.readAt)) outbox.delete(key)
    }
  }
  keepOutbox()
  syncSending()
}
function confirmGroups(groups: GroupInfo[]) {
  for (const [key, m] of outbox) {
    if (m.type !== 'groupSay') continue
    const g = groups.find((x) => x.id === m.group)
    if (!g || g.messages.some((x) => x.id === m.id)) outbox.delete(key)
  }
  keepOutbox()
  syncSending()
}

/** 离开房间：让出座位、断开 */
/**
 * 换座位：空出现在的座位，留在房间里回到选座位（不用退出房间重新输房间号）。
 * 这个座位收到的信息、私信不跟过去，是按座位发的
 */
export function changeSeat() {
  if (!socket?.send({ type: 'leave' })) return false
  leftSeat = seatToken
  seatToken = ''
  writeSaved(null)
  writeLastSeat(usePlayer.getState().code, -1)
  clearOutbox()
  set({ seat: -1, lastSeat: -1, talkStat: null, inbox: [], sent: [], groups: [], groupAsk: null, mvpPick: null, ratePick: null, error: '' })
  return true
}

/**
 * 等连上上次的房间：in 回到座位（旁观）了，gone 那个房间、座位已经没了，slow 等了几秒还没连上
 */
export function whenBack(cb: (how: 'in' | 'gone' | 'slow') => void, wait = 4000) {
  const { code } = usePlayer.getState()
  const how = (s: ReturnType<typeof usePlayer.getState>) => (s.code !== code || (!seatToken && !watchToken) ? 'gone' : s.status === 'online' && (s.seat >= 0 || s.watching) ? 'in' : null)
  const now = how(usePlayer.getState())
  if (now) { cb(now); return }
  // 离开房间那一步还没做完就会通知到这里，等它做完再说
  const done = (x: 'in' | 'gone' | 'slow') => { stop(); window.clearTimeout(timer); window.setTimeout(() => cb(x), 50) }
  const stop = usePlayer.subscribe((s) => { const x = how(s); if (x) done(x) })
  const timer = window.setTimeout(() => done('slow'), wait)
}

/** 去别的房间（说书人开的新房间、好友在的房间、别人发的链接）：空出这里的座位，再进那个房间。正断线就等它连回来，不然座位空不出来 */
export function moveToRoom(code: string) {
  const go = () => {
    leaveRoom(true)
    window.setTimeout(() => joinRoom(code), 200)
  }
  if (!usePlayer.getState().code) { joinRoom(code); return }
  whenBack(go)
}

export function leaveRoom(freeSeat = false) {
  if (freeSeat) socket?.send({ type: usePlayer.getState().watching ? 'unwatch' : 'leave' })
  window.setTimeout(() => { socket?.stop(); socket = null }, freeSeat ? 150 : 0)
  seatToken = ''
  watchToken = ''
  writeSaved(null)
  writeWatch(null)
  writeLastSeat('', -1)
  clearOutbox()
  set({ code: '', error: '', status: 'off', room: null, seat: -1, talkStat: null, inbox: [], sent: [], script: null, final: null, accountName: null, lastSeat: -1, groups: [], groupAsk: null, watching: false, watchId: '', watchChat: [], live: null, story: null, talk: [] })
}
