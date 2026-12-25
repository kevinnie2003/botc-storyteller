// 说书人这边的联机房间：开房间、自动重连、跟着小镇同步座位数和昼夜、发信息、把玩家的回复记进整局记录
import { lang, t } from '../i18n'
import { create } from 'zustand'
import { game, setGame, useGame } from '../game/store'
import { applySaveData, archiveLoad, makeSaveData, markLoaded, recapLoad, recapPosterDelete, recapSave, reloadIfStale, saveGame, saveLastGame } from '../game/persistence'
import { syncNow, useSync } from '../game/cloudSync'
import { makeLog } from '../game/log'
import { phaseLabel } from '../game/phase'
import { publicDeaths } from '../game/deaths'
import { isNight, shareableStatus } from '../game/rules'
import { isTravelerSeat } from '../game/traveler'
import { grimoireSnapshot } from './grimoire'
import { liveFrames } from './live'
import { chooseStatus, chooseWhat, isTextChoose, type ChooseSettings } from './choose'
import { awakeSeat, nightOrder, tonight } from '../game/nightOrder'
import { team2Int } from '../game/loadScript'
import { withoutGroups } from '../game/groupChat'
import type { Character, EndSummary, GameLogEntry, OrderInfo, SentKind } from '../game/types'
import { uuid } from '../game/uuid'
import { embeddedIcons, iconsKey, type IconMap } from './icons'
import { announceNextRoom, createRoom, encodeForRelay, fitsRelay, relayURL, RoomSocket, type SocketStatus } from './relay'
import type { ClientMessage, FinalInfo, TalkDone, TalkErrorCode, TalkSetup, TalkStat, GroupAsk, GroupInfo, LiveStory, RoleInfo, RoomInfo, RoomMessage, ScriptCharacter, ScriptInfo, ServerMessage, HostRoom, TakenRoom, TimerReport, WatchMessage, Whisper } from './protocol'
import { dealtFrom, loggedResponses, loggedWhispers } from './takeover'
import { settings } from '../settings/store'
import { timerClock, timerElapsedNow, timerState, useTimerVersion } from '../town/timer'
import { showToast } from '../ui/Toasts'
import { showAlert } from '../ui/Alert'
import { useNav } from '../nav'
import { getSubscription } from './push'
import { accountAPI, accountToken, useAccount } from './account'
import { DEMO_CODE, startDemoSocket } from './demoRoom'

interface HostState {
  code: string
  status: SocketStatus | 'off'
  room: RoomInfo | null
  messages: RoomMessage[]
  /** 玩家主动发来的 */
  whispers: Whisper[]
  error: string
  /** 发角色时每个座位的真实角色（座位号 → 角色名）。真实角色变了，说书人要重新发 */
  dealt: Record<number, string>
  /** 说书人的联机面板开着没有 */
  showPanel: boolean
  /** 打开联机面板时直接到“发角色”那一页（小镇上的按钮） */
  openDeal?: boolean
  /** 联机面板里打开着和哪个座位的私信（-1 是没打开） */
  chatSeat: number
  /** 私信是在联机面板里点开的：关掉私信回到面板。从别处（通知条、夜晚顺序、记录）点开的，关掉私信连面板一起关 */
  chatInPanel: boolean
  /** 从夜晚顺序的哪一行点开的私信：这时发出去的一句算唤醒了这一行 */
  chatRow?: OrderInfo
  /** 私信列表开着（底栏、左边菜单的“私信”）：每个座位一行，点进去私信 */
  chatList: boolean
  /** 拉的群（全部） */
  groups: GroupInfo[]
  /** 联机面板里打开着哪个群的聊天（空是没打开） */
  openGroup: string
  /** 玩家的拉群申请（还没回的） */
  groupAsks: GroupAsk[]
  /** 旁观聊天室（旁观的人和说书人） */
  watchChat: WatchMessage[]
  /** 联机面板里开着旁观聊天室 */
  openWatch: boolean
  /** 录音（公聊、私聊）还有几段等着中转转 */
  talkQueue: number
  /** 我录的几段怎么样了（中转数的，online/talkCount.ts） */
  talkStat: TalkStat | null
  /** 中转转好、还没记进这一局的（online/talkSync.ts 记进去再告诉中转收下了） */
  talkInbox: TalkDone[]
  /** 中转转不了：badKey 说书人给的 GPT Key 不对（停着等换），quota 今天的免费额度用完了 */
  talkError: '' | TalkErrorCode
  /** 收到过几次“转不了”：同一种错又来一次也看得出来（online/talkSync.ts） */
  talkErrors: number
  /** 发给座位的文字里还没等到中转回音的（私信里显示“发送中”） */
  sending: { id: string; seat: number; text: string }[]
  /** 在群里（group 是群的编号）、旁观聊天室（group 是空的）发的，还没等到回音 */
  saying: { id: string; group: string; text: string }[]
}

const SAVE_KEY = 'RoomHost'
const DEALT_KEY = 'RoomHostDealt'

export const useHost = create<HostState>(() => ({
  code: '', status: 'off', room: null, messages: [], whispers: [], error: '', dealt: {}, showPanel: false, chatSeat: -1, chatInPanel: false, chatList: false, groups: [], openGroup: '', groupAsks: [], watchChat: [], openWatch: false, talkQueue: 0, talkStat: null, talkInbox: [], talkError: '', talkErrors: 0, sending: [], saying: [],
}))

function readDealt(code: string): Record<number, string> {
  try {
    const v = JSON.parse(localStorage.getItem(DEALT_KEY) ?? 'null') as { code: string; dealt: Record<number, string> } | null
    return v && v.code === code ? v.dealt : {}
  } catch { return {} }
}
function writeDealt(code: string, dealt: Record<number, string>) {
  // 新手教程的演示房间不存，免得盖掉真房间发过的角色
  if (code === DEMO_CODE) return
  try { localStorage.setItem(DEALT_KEY, JSON.stringify({ code, dealt })) } catch { /* 存不了就算了 */ }
}
const set = (patch: Partial<HostState>) => useHost.setState(patch)

interface Saved { code: string; hostToken: string; gameID: string }
function readSaved(): Saved | null {
  try { return JSON.parse(localStorage.getItem(SAVE_KEY) ?? 'null') as Saved | null } catch { return null }
}
const savedRaw = () => { try { return localStorage.getItem(SAVE_KEY) } catch { return null } }

/**
 * 同一个浏览器里，这个房间已经被别的页面沿用到了另一局（别的标签页，或者 Safari 左滑返回时从缓存里恢复的旧页面，里面还是上一局）：
 * 这一页不能再连，不然重新连上会把上一局的死活、剧本、计时发给玩家（2026-12-12）。
 * seen 是这一页连房间时本机记下的；本机存不进去（空间满了）时一直没变，不算
 */
function superseded(code: string, seen: string | null): boolean {
  const raw = savedRaw()
  if (!raw || raw === seen) return false
  try {
    const now = JSON.parse(raw) as Saved
    return now.code === code && now.gameID !== game().gameID
  } catch { return false }
}

function writeSaved(v: Saved | null) {
  try { if (v) localStorage.setItem(SAVE_KEY, JSON.stringify(v)); else localStorage.removeItem(SAVE_KEY) } catch { /* 存不了就算了 */ }
}

/** 连中转的 RoomSocket，或者新手教程里本机模拟的 DemoSocket */
let socket: Pick<RoomSocket, 'send' | 'stop'> & { expectReply?: RoomSocket['expectReply'] } | null = null

/** 说书人登录了账号就告诉房间：一局结束时和登录了的玩家互相加好友，好友列表里能看到他开着这个房间、直接进来 */
let sentHostToken = ''
function sendHostAccount() {
  const token = accountToken()
  if (!token && !sentHostToken) return
  if (socket?.send({ type: 'account', token: token || null, gameId: game().gameID })) sentHostToken = token
}
useAccount.subscribe((s) => { if (s.token !== sentHostToken) sendHostAccount() })
let unsubGame: (() => void) | null = null
/** 第一次收到消息列表时不记日志（那些是以前的） */
let primed = false

function seatName(seat: number): string {
  return game().playersAssignedCharacters[seat]?.name ?? ''
}

/** 通知里怎么称呼这个座位：“3号 小红 · 占卜师”；同座位时 by 是发消息的那个人 */
function who(seat: number, by?: string): string {
  const nick = by || (useHost.getState().room?.seats[seat]?.name ?? '')
  const role = seatName(seat)
  return `${t('{n}号', { n: seat + 1 })}${nick ? ` ${nick}` : ''}${role ? ` · ${role}` : ''}`
}


/** 玩家的回复记进记录的那句话 */
function responseText(m: RoomMessage): string {
  if (m.kind === 'ask') return m.reply ? t('发动能力：{reply}', { reply: m.reply }) : t('这次不发动能力')
  return isTextChoose(m) && !m.skipped ? t('发动能力：{reply}', { reply: m.reply ?? '' }) : chooseStatus(m)
}

/** 玩家已读、选了人：记进整局记录 */
function logResponses(prev: RoomMessage[], next: RoomMessage[]) {
  const before = new Map(prev.map((m) => [m.id, m]))
  const logs: GameLogEntry[] = []
  for (const m of next) {
    const old = before.get(m.id)
    if (m.kind === 'ask' && m.reply !== undefined && old?.reply === undefined) {
      const players = game().playersAssignedCharacters
      const name = seatName(m.seat)
      logs.push(makeLog({
        message: responseText(m),
        messager: m.seat + 1, type: 3, characterName: name, playerCharacters: [name],
        playerTeams: [team2Int(players[m.seat]?.team ?? '')],
      }))
      // 顶上的通知条，不挡说书人操作；夜晚顺序那一行也会显示回复
      const reply = m.reply
      showToast({
        id: `reply-${m.id}`,
        title: reply ? t('{who} 回复了', { who: who(m.seat, m.by) }) : t('{who} 这次不发动', { who: who(m.seat, m.by) }),
        message: reply || t('他选择这次不发动能力'),
        onReply: () => openWhisper(m.seat),
      })
    }
    if (m.kind === 'choose' && m.picks && !old?.picks) {
      const players = game().playersAssignedCharacters
      const name = seatName(m.seat)
      // 只打字回答的（以前的“要他发动”）：和以前一样在顶上弹通知条
      if (isTextChoose(m)) {
        showToast({
          id: `reply-${m.id}`,
          title: m.skipped ? t('{who} 这次不发动', { who: who(m.seat, m.by) }) : t('{who} 回复了', { who: who(m.seat, m.by) }),
          message: m.skipped ? t('他选择这次不发动能力') : m.reply ?? '',
          onReply: () => openWhisper(m.seat),
        })
      }
      logs.push(makeLog({
        message: responseText(m),
        messager: m.seat + 1, type: 3, characterName: name, playerCharacters: [name],
        playerTeams: [team2Int(players[m.seat]?.team ?? '')],
        // 选了哪几个座位（从 1 开始，按点的顺序）：战绩里认占卜师验了谁这类要用，文字会翻译、带昵称，不好认
        ...(m.picks?.length && !m.skipped ? { playerNumbers: m.picks.map((p) => p + 1) } : {}),
      }))
    }
  }
  if (logs.length) setGame((s) => ({ allLogs: [...s.allLogs, ...logs] }))
}

export const whisperLabel: Record<Whisper['kind'], string> = { ability: t('申请发动能力'), talk: t('申请私聊'), text: t('私信') }

/** 一条私信写成一行：“申请发动能力：……” */
export const whisperText = (w: Whisper) => (w.text ? t('{label}：{text}', { label: whisperLabel[w.kind], text: w.text }) : whisperLabel[w.kind])

/**
 * 打开和某个座位的私信：上面是这一局的往来，下面直接写、直接发。
 * 给玩家手机发文字只走这里（记事本只是给玩家看的大字板，不发东西）；inPanel 是在联机面板里点开的，row 是从夜晚顺序的哪一行点开的
 */
export function openWhisper(seat: number, inPanel = false, row?: OrderInfo) {
  if (seat < 0) { openWhisperList(); return }
  useHost.setState({ showPanel: true, chatSeat: seat, chatInPanel: inPanel, chatRow: row, openGroup: '', openWatch: false })
}

/** 关掉私信：从面板或私信列表点开的回到那里，从别处点开的连面板一起关 */
export function closeWhisper() {
  const { chatInPanel, chatList } = useHost.getState()
  useHost.setState(chatInPanel || chatList ? { chatSeat: -1 } : { chatSeat: -1, showPanel: false })
}

/** 私信列表：每个座位一行（最后一句、几条未读），点进去和他私信 */
export function openWhisperList() {
  useHost.setState({ showPanel: true, chatList: true, chatSeat: -1, openGroup: '', openWatch: false })
}

export function closeWhisperList() {
  useHost.setState({ showPanel: false, chatList: false, chatSeat: -1 })
}

export function markWhispersRead(ids: string[]) {
  if (ids.length) socket?.send({ type: 'whisperRead', ids })
}

/** 已经弹过、记过的私信（存在本机，刷新也不重复） */
const ANNOUNCED_KEY = 'RoomHostAnnounced'
function announced(): Set<string> {
  try { return new Set(JSON.parse(localStorage.getItem(ANNOUNCED_KEY) ?? '[]') as string[]) } catch { return new Set() }
}

/** 玩家发来新私信：弹出来，记进整局记录 */
function announceWhispers(next: Whisper[], logged: string[] = []) {
  const done = new Set([...announced(), ...logged])
  const fresh = next.filter((w) => !done.has(w.id))
  if (!fresh.length) return
  try { localStorage.setItem(ANNOUNCED_KEY, JSON.stringify([...done, ...fresh.map((w) => w.id)].slice(-500))) } catch { /* 存不了就算了 */ }
  const players = game().playersAssignedCharacters
  setGame((s) => ({
    allLogs: [...s.allLogs, ...fresh.map((w) => {
      const name = players[w.seat]?.name ?? ''
      return makeLog({
        message: whisperText(w),
        messager: w.seat + 1, type: 3, characterName: name, playerCharacters: [name],
        playerTeams: [team2Int(players[w.seat]?.team ?? '')],
      })
    })],
  }))
  // 顶上的通知条，不挡说书人夜里的操作，可以晚点回：自己收起后还是未读，在私信列表里找得到
  const { showPanel, chatSeat } = useHost.getState()
  const looking = showPanel && document.visibilityState === 'visible'
  for (const w of fresh) {
    if (w.readAt) continue
    // 正开着和他的私信窗口：直接算看过，不弹（以前会盖住窗口的标题和“完成”）
    if (looking && chatSeat === w.seat) { markWhispersRead([w.id]); continue }
    // 同一个人连发的合并成一条：显示最新一句，标题写几条；点“回复”或 × 时这几条一起标成已读
    showToast({
      id: `whisper-${w.id}`,
      group: `whisper-seat-${w.seat}`,
      title: t('{label}：{text}', { label: who(w.seat, w.by), text: whisperLabel[w.kind] }),
      titleFor: (n) => t('{who}：{n} 条私信', { who: who(w.seat), n }),
      message: w.text || (w.kind === 'talk' ? t('他想单独和你说话') : w.kind === 'ability' ? t('他想发动能力') : ''),
      onReply: () => openWhisper(w.seat),
      markRead: () => markWhispersRead([w.id]),
      onSeen: () => markWhispersRead([w.id]),
    })
  }
}

/** 群里玩家发的新消息：顶上弹通知条（同一个群合并成一条），点“回复”打开那个群。第一次收到的是以前的，不弹 */
let groupsPrimed = false
const groupSeen = new Set<string>()
function announceGroups(groups: GroupInfo[]) {
  const fresh: { g: GroupInfo; m: GroupInfo['messages'][number] }[] = []
  for (const g of groups) {
    for (const m of g.messages) {
      if (groupSeen.has(m.id)) continue
      groupSeen.add(m.id)
      if (groupsPrimed && m.from >= 0) fresh.push({ g, m })
    }
  }
  groupsPrimed = true
  const { openGroup, showPanel } = useHost.getState()
  for (const { g, m } of fresh) {
    // 正开着这个群的聊天就不弹
    if (showPanel && openGroup === g.id) continue
    const name = g.name || t('群聊')
    showToast({
      id: `group-${m.id}`,
      group: `group-${g.id}`,
      title: t('{group}：{who}', { group: name, who: who(m.from) }),
      titleFor: (n) => t('{group}：{n} 条新消息', { group: name, n }),
      message: m.text,
      onReply: () => openGroupChat(g.id),
    })
  }
}

/** 玩家申请拉群：顶上弹通知条，点“去看看”打开私信列表（申请列在群聊上面）。第一次收到的是以前的，不弹 */
let asksPrimed = false
const askSeen = new Set<string>()
function announceAsks(asks: GroupAsk[]) {
  for (const a of asks) {
    if (askSeen.has(a.id)) continue
    askSeen.add(a.id)
    if (!asksPrimed) continue
    showToast({
      id: `ask-${a.id}`,
      title: t('{who} 想拉群', { who: who(a.from) }),
      message: t('拉 {seats} 进群', { seats: a.seats.map((s) => t('{n}号', { n: s + 1 })).join(t('、')) }),
      onReply: openWhisperList,
      replyLabel: t('去看看'),
    })
  }
  asksPrimed = true
}

/** 旁观的人在旁观聊天室说话：顶上弹通知条，点“回复”打开聊天室。第一次收到的是以前的，不弹 */
let watchPrimed = false
const watchSeen = new Set<string>()
function announceWatch(chat: WatchMessage[]) {
  const { openWatch, showPanel } = useHost.getState()
  for (const m of chat) {
    if (watchSeen.has(m.id)) continue
    watchSeen.add(m.id)
    if (!watchPrimed || m.from === 'host' || (showPanel && openWatch)) continue
    showToast({
      id: `watch-${m.id}`,
      group: 'watch',
      title: t('旁观聊天：{who}', { who: m.name || t('旁观的人') }),
      titleFor: (n) => t('旁观聊天：{n} 条新消息', { n }),
      message: m.text,
      onReply: openWatchChat,
    })
  }
  watchPrimed = true
}

/** 打开联机面板里的旁观聊天室 */
export function openWatchChat() {
  // 同一时间只开一个聊天：盖在下面的私信还开着的话，玩家新发来的会被当成看过了
  set({ showPanel: true, openWatch: true, chatSeat: -1, openGroup: '' })
}

/** 在旁观聊天室发言 */
export function sayToWatchers(text: string): boolean {
  return say({ type: 'watchSay', id: uuid(), text })
}

/**
 * 群聊、旁观聊天里发的：先显示成“发送中”，中转发回来的聊天里有了才算送到。网络假死时发出去其实丢了，
 * 重新连上后还没有的自动再发一次（中转按编号认，不会多出一条）
 */
type Say = Extract<ClientMessage, { type: 'groupSay' | 'watchSay' }>
let said: { msg: Say; connection: number }[] = []
const setSaid = (list: typeof said) => {
  said = list
  set({ saying: list.map(({ msg }) => ({ id: msg.id, group: msg.type === 'groupSay' ? msg.group : '', text: msg.text })) })
}
function say(msg: Say): boolean {
  setSaid([...said, { msg, connection }])
  if (!userSend(msg)) { setSaid(said.filter((x) => x.msg !== msg)); return false }
  socket?.expectReply?.()
  return true
}
/** 收到群聊（type 是 groupSay）或旁观聊天的全部消息：送到了的去掉，上次连接里发的、没送到的再发一次 */
function settleSaid(type: Say['type'], arrived: (msg: Say) => boolean) {
  if (!said.some((x) => x.msg.type === type)) return
  const left = said.filter((x) => x.msg.type !== type || !arrived(x.msg))
  const lost = left.filter((x) => x.msg.type === type && x.connection < connection)
  for (const x of lost) x.connection = connection
  setSaid(left)
  for (const x of lost) socket?.send(x.msg)
}

/** 同意（建群）或不同意玩家的拉群申请 */
export function answerGroupAsk(id: string, ok: boolean): boolean {
  return userSend({ type: 'groupAnswer', id, ok })
}

/** 打开联机面板里某个群的聊天 */
export function openGroupChat(id: string) {
  set({ showPanel: true, openGroup: id, chatSeat: -1, openWatch: false })
}

/**
 * 允许旁观的人看魔典时，魔典一变就把此刻的数据发过去（停下来一会儿再发，免得拖标记时发一大串）。
 * 不允许时不发；中转也会把旧的删掉
 */
let liveTimer = 0
let lastLive = ''
/** 中转已经有的记录，只发后面新增的；重新连上、重新允许时整份重发（lastLive 清空时一起作废） */
let liveLogs: string[] = []
function scheduleLive(now = false) {
  if (!useHost.getState().room?.watchGrimoire) { lastLive = ''; return }
  // 已经排着一次了就等它（魔典一直在变也最多 0.8 秒发一次）
  if (liveTimer && !now) return
  window.clearTimeout(liveTimer)
  liveTimer = window.setTimeout(() => {
    liveTimer = 0
    if (!useHost.getState().room?.watchGrimoire) return
    const s = game()
    const grimoire = grimoireSnapshot(s)
    const story = liveStory(s)
    const key = JSON.stringify([grimoire, story])
    if (key === lastLive) return
    const { frames, logs } = liveFrames(grimoire, story, lastLive ? liveLogs : [])
    const ok = frames.every((f) => socket?.send(f))
    lastLive = ok ? key : ''
    liveLogs = ok ? logs : []
  }, now ? 50 : 800)
}

/** 旁观的人看的夜晚顺序（和说书人现在看的那一晚一样）和记录（去掉录音） */
function liveStory(s: ReturnType<typeof game>): LiveStory {
  const order = nightOrder(s.playersAssignedCharacters, s.playableCharacters, s.firstNightOrder, s)
  return {
    firstNight: s.firstNightOrder, awake: awakeSeat(s.currentlyAwakePlayerIndex, s.playersAssignedCharacters[s.currentlyAwakePlayerIndex], tonight(s.allLogs).woken),
    night: order.night, idle: order.idle, unassigned: [...order.unassigned],
    alive: s.playersIsAlive,
    logs: s.allLogs.map((e) => { const { audioURL, ...rest } = e; void audioURL; return rest }),
  }
}

function onMessage(msg: ServerMessage) {
  switch (msg.type) {
    case 'room': {
      const before = useHost.getState().room?.watchGrimoire
      set({ room: msg.room, error: '' })
      syncIcons()
      if (msg.room.watchGrimoire && !before) { lastLive = ''; scheduleLive(true) }
      return
    }
    case 'groups':
      announceGroups(msg.groups)
      set({ groups: msg.groups })
      settleSaid('groupSay', (m) => {
        const g = msg.groups.find((x) => m.type === 'groupSay' && x.id === m.group)
        return !g || g.messages.some((x) => x.id === m.id)
      })
      return
    case 'groupAsks':
      announceAsks(msg.asks)
      set({ groupAsks: msg.asks })
      return
    case 'talkQueue':
      set({ talkQueue: msg.n })
      return
    case 'talkStat':
      set({ talkStat: msg.stat })
      return
    case 'talkDone':
      useHost.setState((s) => ({ talkInbox: [...s.talkInbox.filter((l) => !msg.lines.some((m) => m.id === l.id)), ...msg.lines] }))
      return
    case 'talkError':
      useHost.setState((s) => ({ talkError: msg.code, talkErrors: s.talkErrors + 1 }))
      return
    case 'watchChat':
      announceWatch(msg.messages)
      set({ watchChat: msg.messages })
      settleSaid('watchSay', (m) => msg.messages.some((x) => x.id === m.id))
      return
    case 'host': {
      sendHostAccount()
      const whispers = msg.whispers ?? []
      settlePending(msg.messages)
      // 刚打开页面：说书人不在的时候玩家选了人、回了话，补记进记录（记过的不重复记，2026-12-21）
      if (primed) logResponses(useHost.getState().messages, msg.messages)
      else if (!tookOver) logResponses(loggedResponses(game().allLogs, msg.messages, responseText), msg.messages)
      // 私信：说书人掉线时发来的，重新连上也要弹出来、记进记录（记过的不重复记）
      if (tookOver) {
        tookOver = false
        catchUp(msg.messages, whispers)
      } else announceWhispers(whispers)
      primed = true
      set({ messages: msg.messages, whispers })
      return
    }
    case 'error':
      if (msg.moved) { movedAway(msg.message); return }
      if (msg.code === 'reused') {
        // 这个房间已经沿用到新的一局（多半是别的标签页、别的设备），这一局不能再连
        stopHost()
        if (readSaved()?.gameID === game().gameID) writeSaved(null)
        set({ error: t(msg.message) })
        return
      }
      if (msg.code === 'closed' || msg.code === 'no-room' || msg.code === 'bad-token') {
        stopHost()
        writeSaved(null)
        set({ code: '', room: null, messages: [], whispers: [], error: msg.code === 'closed' ? '' : t('房间已过期，请重新开一个') })
      } else {
        set({ error: t(msg.message) })
      }
  }
}

/** 这一局的剧本（玩家手机上看全部角色能力） */
function scriptInfo(): ScriptInfo {
  const s = game()
  const list = (cs: Character[]): ScriptCharacter[] => cs.filter((c) => c.name).map((c) => ({
    ...roleInfo(c), id: c.id, firstNightOrder: c.firstNightOrder, otherNightOrder: c.otherNightOrder,
  }))
  const travelerSeats = s.playersAssignedCharacters.filter((_, i) => isTravelerSeat(s, i)).length
  const jinxes = s.jinxList.map((j) => ({ name: j.name, description: j.description, imageURL: j.imageURL, type: j.type }))
  return { name: s.playName, characters: list(s.playableCharacters), travelers: list(s.travelers), fabled: list(s.fabled), travelerSeats, jinxes, infoOrder: s.infoOrder }
}

/** 剧本里嵌着的小图传给中转（net/icons.ts）：房间里的编号和这个剧本的对不上就传，没传成过一会儿再试 */
let iconRoles: unknown[] = []
let icons: { map: IconMap; key: string } = { map: {}, key: '' }
let iconsTriedAt = 0
let iconsTried = ''
function syncIcons() {
  const { room, code } = useHost.getState()
  const s = game()
  const roles = [s.playableCharacters, s.travelers, s.fabled]
  if (roles.some((r, i) => r !== iconRoles[i])) {
    iconRoles = roles
    const map = embeddedIcons(roles.flat())
    icons = { map, key: iconsKey(map) }
  }
  const saved = readSaved()
  if (!icons.key || !room || room.icons === icons.key || !saved || saved.code !== code || s.gameID === 'demo') return
  const want = `${code}|${icons.key}`
  if (iconsTried === want && Date.now() - iconsTriedAt < 10_000) return
  iconsTried = want
  iconsTriedAt = Date.now()
  void fetch(`${relayURL()}/rooms/${code}/icons`, {
    method: 'POST', headers: { Authorization: `Bearer ${saved.hostToken}`, 'Content-Type': 'text/plain' }, body: JSON.stringify({ key: icons.key, icons: icons.map }),
  }).catch(() => { /* 下次房间信息更新时再试 */ })
}

/** 计时：本局、白天/夜晚各走了多久，计时器的状态。还没开始游戏是 null */
function timerReport(): TimerReport | null {
  const s = game()
  if (s.gameState === 0) return null
  const night = isNight(s.gameState)
  // 游戏结束后停在结束那一刻
  const now = timerClock()
  return {
    gameElapsed: now - timerState.gameStartTime,
    phaseElapsed: now - (night ? timerState.nightTimeStart : timerState.dayTimeStart),
    night,
    timerElapsed: timerElapsedNow(now),
    running: !timerState.timerStopped,
    countdown: settings().countdownSeconds,
  }
}
const sendTimer = () => { socket?.send({ type: 'timer', timer: timerReport() }) }

/** 跟着小镇：座位数、第几天第几夜、剧本、计时 */
function watchGame() {
  unsubGame?.()
  let lastScript = ''
  const pushScript = (force = false) => {
    const script = scriptInfo()
    const key = JSON.stringify(script)
    if (!force && key === lastScript) return
    if (socket?.send({ type: 'script', script })) lastScript = key
    syncIcons()
  }
  const push = () => {
    const s = game()
    pushScript(true)
    socket?.send({ type: 'seats', count: s.playersAssignedCharacters.length })
    socket?.send({ type: 'phase', phase: phaseLabel(s.gameState, s.allLogs), night: isNight(s.gameState) })
    // 谁死了、谁还有死人票是公开的，玩家的座位列表里要显示。
    // 但夜里的死亡要等天亮说书人宣布：夜里不同步，天亮时再一起同步
    const status = shareableStatus(s.gameState, s.playersIsAlive, s.playersHasDeathVote)
    if (status) socket?.send({ type: 'status', ...status, deaths: publicDeaths(s.allLogs, s.playersIsAlive) })
    sendTimer()
  }
  let last = ''
  let lastChars: unknown[] = []
  // 计时器开始、暂停、归零、换白天黑夜时同步一次（平时玩家手机自己走秒）
  const unsubTimer = useTimerVersion.subscribe(() => window.setTimeout(sendTimer, 0))
  const unsubGameOnly = useGame.subscribe((s) => {
    scheduleLive()
    const phase = phaseLabel(s.gameState, s.allLogs)
    const key = `${s.playersAssignedCharacters.length}|${phase}|${s.playersIsAlive.join()}|${s.playersHasDeathVote.join()}`
    if (key !== last) { last = key; push() }
    // 发角色、挂标记会改变旅行者座位数（travelerSeats）；pushScript 里内容没变就不发
    const chars = [s.playableCharacters, s.travelers, s.fabled, s.playName, s.playersAssignedCharacters, s.playersStates, s.jinxList]
    if (chars.some((c, i) => c !== lastChars[i])) { lastChars = chars; pushScript() }
  })
  unsubGame = () => { unsubGameOnly(); unsubTimer() }
  return push
}

/**
 * 结束游戏后玩家评选的 MVP、这局的成就统计、座位昵称存进这一局的存档：房间一天后就删了，开了新的一局也会清掉，
 * 以后从存档打开复盘页还要看。只存房间里结束的那一局（ended.gameId 对得上；以前的中转没写，就看这一局结束了没有）
 */
function keepEndSummary(room: RoomInfo | null) {
  const ended = room?.ended
  const s = game()
  if (!room || !ended || !s.gameWinner || (ended.gameId && ended.gameId !== s.gameID)) return
  const mvp = ended.mvp?.winners ? { counts: ended.mvp.counts ?? [], winners: ended.mvp.winners } : s.endSummary?.mvp
  const achievements = ended.achievements?.some((l) => l !== null) ? ended.achievements : s.endSummary?.achievements
  const rating = ended.rating && ended.rating.up + ended.rating.down > 0 ? ended.rating : s.endSummary?.rating
  // 昵称按结束那一刻的；以前的中转没有就看现在坐着谁，离座空出来的不盖掉已经存下的
  const names = ended.names ?? room.seats.map((x, i) => (x.taken ? x.name : s.endSummary?.names[i] ?? ''))
  const summary: EndSummary = {
    names, ...(mvp ? { mvp } : {}), ...(achievements ? { achievements } : {}), ...(rating ? { rating } : {}),
    ...(ended.playId ? { playId: ended.playId } : {}),
  }
  if (JSON.stringify(summary) === JSON.stringify(s.endSummary ?? null)) return
  setGame({ endSummary: summary })
  saveGame()
}
useHost.subscribe((s, prev) => { if (s.room !== prev.room) { keepEndSummary(s.room); void keepPlayerRecap(s.room) } })

/**
 * 玩家代替说书人生成了 AI 复盘（说书人没设 AI）：取来存进这一局，复盘页、存档、同步都有。
 * 说书人自己已经有了就不动（以说书人的为准）
 */
let keptRecap = ''
async function keepPlayerRecap(room: RoomInfo | null) {
  const ended = room?.ended
  const s = game()
  if (!room || !ended?.recapBy || !s.gameWinner || (ended.gameId && ended.gameId !== s.gameID)) return
  const key = `${room.code}|${s.gameID}|${ended.version}`
  if (keptRecap === key) return
  keptRecap = key
  try {
    if (await recapLoad(s.gameID)) return
    const res = await fetch(`${relayURL()}/rooms/${room.code}/final`)
    if (!res.ok) return
    const final = await res.json() as FinalInfo
    if (!final.recap || game().gameID !== s.gameID) return
    await recapSave(s.gameID, final.recap)
    await recapPosterDelete(s.gameID)
  } catch {
    keptRecap = ''
  }
}

function connect(code: string, hostToken: string, demo = false) {
  socket?.stop()
  primed = false
  groupsPrimed = false
  asksPrimed = false
  lastLive = ''
  setPending([])
  setSaid([])
  set({ code, error: '', dealt: readDealt(code) })
  const push = watchGame()
  const onStatus = (status: SocketStatus) => {
    set({ status })
    if (status === 'online') {
      connection += 1
      window.setTimeout(push, 50)
      lastLive = ''
      scheduleLive(true)
      sendVisible()
      if (!demo) void syncHostPush()
    }
  }
  const seen = savedRaw()
  let mine: typeof socket = null
  const canConnect = () => {
    // 手里这一局是旧的（别的页面后来又存过）：不连，重新加载，免得把旧的死活、阶段发给玩家
    if (reloadIfStale()) return false
    if (!superseded(code, seen)) return true
    window.setTimeout(() => { if (socket === mine) { stopHost(); set({ error: t('这个房间已经用来开新的一局了') }) } }, 0)
    return false
  }
  socket = demo ? startDemoSocket(onMessage, onStatus) : new RoomSocket(code, () => ({ type: 'hello', hostToken, gameId: game().gameID }), onMessage, onStatus, canConnect)
  mine = socket
}

/** 说书人在不在看魔典：不在看时玩家私信、回复才推送。电脑上切到别的程序也算不在看 */
function sendVisible() {
  socket?.send({ type: 'visible', visible: document.visibilityState === 'visible' && document.hasFocus() })
}
const onVisibility = () => { if (useHost.getState().status === 'online') sendVisible() }
document.addEventListener('visibilitychange', onVisibility)
window.addEventListener('focus', onVisibility)
window.addEventListener('blur', onVisibility)

/** 开了通知的话，把推送订阅交给中转（每次连上都交一次） */
export async function syncHostPush(): Promise<boolean> {
  try {
    const sub = await getSubscription()
    if (!sub) return false
    return !!socket?.send({ type: 'push', sub: { ...sub, lang } })
  } catch (e) {
    console.warn('push', e)
    return false
  }
}

// 沿用上一局的房间（“接着用这个房间”）2026-12-12 删掉了：旧页面连回来会把上一局的状态发给玩家，好友列表里点一下就能进新房间，不值得。
// 中转那边的 reset 还留着，给没更新的旧版网页用

/** 开一个新房间 */
export async function openRoom() {
  const s = game()
  // 新手教程：开一个本机模拟的演示房间，不连中转、不存
  if (s.gameID === 'demo') { connect(DEMO_CODE, '', true); return }
  set({ error: '', status: 'connecting' })
  try {
    const { code, hostToken } = await createRoom(s.playersAssignedCharacters.length)
    // 上一局开过房间：告诉那个房间，还停在结算页的玩家点一下就进这个新房间
    const prev = readSaved()
    if (prev && prev.gameID !== s.gameID && prev.code !== code) void announceNextRoom(prev.code, prev.hostToken, code)
    writeSaved({ code, hostToken, gameID: s.gameID })
    connect(code, hostToken)
  } catch (e) {
    set({ status: 'off', error: (e as Error).message })
  }
}

/** 进小镇时：这一局开过房间就连回去 */
export function resumeHost() {
  const saved = readSaved()
  const gameID = game().gameID
  if (saved && saved.gameID === gameID && gameID !== 'demo') connect(saved.code, saved.hostToken)
  else void offerTake()
}

// ——— 换一台设备接着带 ———

/** 这一局的房间正开在另一台设备上（登录着同一个账号）：可以接过来 */
export async function roomElsewhere(): Promise<HostRoom | null> {
  const { gameID } = game()
  const here = () => game().gameID === gameID && !useHost.getState().code
  if (!accountToken() || !gameID || gameID === 'demo' || !here()) return null
  try {
    const room = await accountAPI<HostRoom | null>('/me/room')
    return room && room.gameId === gameID && here() ? room : null
  } catch { return null }
}

/** 打开一局没结束的存档，它的房间开在另一台设备上：问要不要接过来 */
let offering = false
async function offerTake() {
  if (game().gameWinner || offering) return
  offering = true
  const room = await roomElsewhere()
  offering = false
  // 查的时候已经在联机面板里点了“接过来”，或者离开了小镇，就不问了
  if (!room || taking || useNav.getState().viewNumber !== 1) return
  showAlert({
    title: t('在这台设备上接着带吗？'),
    message: t('这一局的房间 {code} 是在另一台设备上开的。接管后那台会断开，玩家不用重新进。', { code: room.code }),
    buttons: [{ label: t('先不用'), role: 'cancel' }, { label: t('接管'), action: () => { void takeRoom() } }],
  })
}

let taking = false
/** 刚接过来：第一次收到消息时把原来那台没来得及存的补上 */
let tookOver = false
export async function takeRoom() {
  const { gameID } = game()
  const inTown = () => useNav.getState().viewNumber === 1 && game().gameID === gameID
  if (taking || !inTown()) return
  taking = true
  set({ status: 'connecting', error: '' })
  try {
    const room = await accountAPI<TakenRoom>('/me/room/take', { body: { gameId: gameID } })
    writeSaved({ code: room.code, hostToken: room.hostToken, gameID })
    // 那台还连着的话，它断开时会把最后的魔典存好、传上去，等它一下
    if (room.online) await new Promise((r) => window.setTimeout(r, 3000))
    await saveGame()
    if (useSync.getState().syncing) await syncNow()
    await syncNow()
    const data = await archiveLoad(gameID)
    // 中途离开了小镇：口令已经存下，再打开这一局会自己连上
    if (!inTown()) { set({ status: 'off' }); return }
    if (data && JSON.stringify(data) !== JSON.stringify(makeSaveData())) {
      applySaveData(data)
      markLoaded()
      saveLastGame(data)
    }
    tookOver = true
    connect(room.code, room.hostToken)
  } catch (e) {
    set({ status: 'off', error: (e as Error).message })
  } finally {
    taking = false
  }
}

/** 接过来以后：记过的私信、回复不再记一遍，没记的补上；发过的角色对出来 */
function catchUp(messages: RoomMessage[], whispers: Whisper[]) {
  const s = game()
  const told = s.allLogs.filter((l) => l.type === 3 && l.messager === 21).map((l) => l.message)
  const dealt = dealtFrom(messages, s.playersAssignedCharacters.map((c) => c.name), (seat, name, actual) => {
    const one = t('发给{n}号：{text}', { n: seat + 1, text: t('角色：{name}（真实是{actual}）', { name, actual }) })
    const many = t('，{n}号看到的是{name}（真实是{actual}）', { n: seat + 1, name, actual })
    return told.some((m) => m === one || m.includes(many))
  })
  const { code } = useHost.getState()
  writeDealt(code, dealt)
  set({ dealt })
  logResponses(loggedResponses(s.allLogs, messages, responseText), messages)
  announceWhispers(whispers, loggedWhispers(s.allLogs, whispers, whisperText))
}

/** 房间被另一台设备接过去了：这台存好、传上去，回主网站（留在小镇里接着点，会和那台的存档打架） */
function movedAway(title: string) {
  const { gameID } = game()
  stopHost()
  writeSaved(null)
  useNav.setState({ viewNumber: 0, stay: true })
  const saved = (async () => {
    await saveGame()
    await syncNow()
    // “继续上一局”也换成那台带到的地方
    const data = await archiveLoad(gameID)
    if (data && useNav.getState().viewNumber === 0) saveLastGame(data)
  })().catch(() => { /* 没传上去：存档在这台上，主网站会接着同步 */ })
  // 看完提示再走；没网时同步要等很久，最多等 5 秒
  const go = () => { void Promise.race([saved, new Promise((r) => setTimeout(r, 5000))]).then(() => useNav.setState({ stay: false })) }
  showAlert({ title: t(title), message: t('这台设备已经断开。想换回来，在这台上打开这一局，点“接管”。'), buttons: [{ label: t('好'), action: go }] })
}

/** 离开小镇：断开，但房间留着（一天内回来还能接着用） */
export function stopHost() {
  // 刚发出去、还没等到回音就离开了小镇：多半送到了，记上
  for (const p of pending) if (p.connection === connection && p.gameID === game().gameID) p.confirm()
  setPending([])
  setSaid([])
  socket?.stop()
  socket = null
  unsubGame?.()
  unsubGame = null
  window.clearTimeout(liveTimer)
  liveTimer = 0
  set({ status: 'off', room: null, messages: [], whispers: [], code: '', groups: [], groupAsks: [], openGroup: '', watchChat: [], openWatch: false, chatSeat: -1, chatList: false, talkQueue: 0, talkStat: null, talkInbox: [], talkError: '' })
}

/** 关掉房间：所有玩家都会被请出去 */
export function closeRoom() {
  // 没连上就没关成：口令留着，不然房间还开着、自己再也进不去了
  if (socket && !socket.send({ type: 'close' })) {
    showToast({ id: `close-failed-${Date.now()}`, group: 'send-failed', title: t('网络连接失败，房间没有关闭'), message: t('连上以后请再关一次。') })
    return
  }
  writeSaved(null)
  window.setTimeout(stopHost, 200)
}

/** 公布玩家评选的 MVP（还有人没投也公布） */
export function revealRating() {
  userSend({ type: 'ratingReveal' })
}

export function revealMvp() {
  userSend({ type: 'mvpReveal' })
}

export function kickSeat(seat: number) {
  userSend({ type: 'kick', seat })
}

/** 拉群、改群（成员是座位号） */
export function saveGroup(id: string, name: string, seats: number[]): boolean {
  return userSend({ type: 'group', id, name, seats })
}

export function deleteGroup(id: string) {
  userSend({ type: 'groupDelete', id })
}

export function sayInGroup(group: string, text: string): boolean {
  return say({ type: 'groupSay', group, id: uuid(), text })
}

/** 允许两个人坐同一个座位（存在房间里） */
export function setShareSeats(on: boolean) {
  userSend({ type: 'shareSeats', on })
}

/** 开始、停止录公聊：房间里记着，玩家手机上一直写着“说书人正在录音”（online/recorder.ts） */
export function setRoomRecording(on: boolean): boolean {
  return !!socket?.send({ type: 'recording', on })
}

/** 允许、不允许玩家录私聊（online/talkSync.ts 的 allowPrivateTalk） */
export function setPrivateTalk(on: boolean): boolean {
  return userSend({ type: 'privateTalk', on })
}

/** 把转文字设置交给中转（有 Key 用 GPT，没有用免费额度） */
export function sendTalkSetup(setup: TalkSetup): boolean {
  useHost.setState((s) => (s.talkError === 'badKey' || s.talkError === 'noMoney' ? { talkError: '' } : {}))
  return !!socket?.send({ type: 'talkSetup', setup })
}

/** 转好的记进这一局了，中转可以删了 */
export function ackTalk(ids: string[]): boolean {
  return !!socket?.send({ type: 'talkAck', ids })
}

/** 录音转文字认人用：开着这一局的房间就是房间号和说书人口令 */
export function hostRoomAuth(): { room: string; token: string } | null {
  const saved = readSaved()
  return saved && saved.gameID === game().gameID && useHost.getState().status !== 'off' && saved.code !== DEMO_CODE ? { room: saved.code, token: saved.hostToken } : null
}

/** 允许旁观的人看魔典（允许了魔典一变就发过去） */
export function setWatchGrimoire(allow: boolean) {
  userSend({ type: 'watchGrimoire', allow })
}

export function kickSpectator(id: string) {
  userSend({ type: 'unwatchKick', id })
}

/**
 * 说书人点按钮发出去的东西（发信息、选人、发角色、移除……）：
 * 联机断了（比如 Wi-Fi 跳了一下）就发不出去，在顶上提示，免得以为发了、玩家那边干等。
 * 不自动补发：重连后时机可能已经过了，由说书人决定要不要再发
 */
function userSend(msg: ClientMessage): boolean {
  if (socket?.send(msg)) return true
  if (!fitsRelay(msg)) {
    showToast({ id: `send-too-big-${Date.now()}`, title: t('内容太多，发不出去'), message: t('分成几条再发。') })
    return false
  }
  showToast({
    id: `send-failed-${Date.now()}`,
    group: 'send-failed',
    title: t('网络连接失败，消息未发出'),
    titleFor: (n) => t('网络连接失败，{n} 条消息未发出', { n }),
    message: t('正在重新连接，恢复后请重新发送。'),
  })
  return false
}

/** none：这一局没开房间；refused：中转不收（房间没了、口令换了），再发也没用；failed：没送到，可以重试 */
export type FinalSent = 'ok' | 'none' | 'refused' | 'failed'

/** 结束游戏、AI 复盘好了：把结果和复盘交给中转，玩家手机上显示。没送到的由 online/endGame.ts 重试 */
export async function uploadFinal(final: FinalInfo): Promise<FinalSent> {
  const saved = readSaved()
  if (!saved || saved.gameID !== game().gameID) return 'none'
  // 群聊只有说书人和他的 AI 能看，不发给玩家
  final = { ...final, game: withoutGroups(final.game) }
  // 嵌着的小图也带上（战绩里点开、复盘长图要画）；加起来太长就都不带
  const text = encodeForRelay(final, true)
  try {
    const res = await fetch(`${relayURL()}/rooms/${saved.code}/final`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${saved.hostToken}`, 'Content-Type': 'text/plain' },
      body: text.length <= 1_700_000 ? text : encodeForRelay(final),
      // 手机刚从后台回来时连接可能是假的，一直没有回音：到时间当没送到，换一次新的
      signal: AbortSignal.timeout(FINAL_TIMEOUT_MS),
    })
    return res.ok ? 'ok' : res.status >= 400 && res.status < 500 && res.status !== 429 ? 'refused' : 'failed'
  } catch {
    return 'failed'
  }
}

const FINAL_TIMEOUT_MS = 30_000

export const hostOnline = () => useHost.getState().status === 'online'

/** 某个座位玩家的昵称：开着联机房间、这个座位有人才有，否则是空字符串。断线重连的时候照样显示 */
export const useSeatNickname = (seat: number) =>
  useHost((s) => (s.status !== 'off' && s.room?.seats[seat]?.taken ? s.room.seats[seat].name : ''))

/** 房间开着、但现在断线了，正在重连（刚打开页面、第一次连的时候不算） */
export const useHostOffline = () => useHost((s) => !!s.room && (s.status === 'offline' || s.status === 'connecting'))

type Outgoing = Omit<RoomMessage, 'sentAt' | 'readAt' | 'picks' | 'rolePicks' | 'skipped' | 'phase'>

/**
 * 发出去了、还没等到中转回音的：网络假死时页面以为连着，发出去其实丢了（最长要 35 秒才发现）。
 * 中转收到后会把带这条的消息列表发回来，那时才写进记录；断线重连以后列表里没有的就是没送到，弹通知条让说书人重发
 */
interface Pending { ids: string[]; seats: number[]; texts: HostState['sending']; connection: number; gameID: string; confirm: () => void; resend: () => void }
let pending: Pending[] = []
/** 改等着回音的这些，私信里的“发送中”跟着变 */
function setPending(list: Pending[]) {
  pending = list
  const texts = list.flatMap((p) => p.texts)
  if (texts.length || useHost.getState().sending.length) set({ sending: texts })
}
/** 第几次连上（重连一次加一） */
let connection = 0

function settlePending(messages: RoomMessage[]) {
  if (!pending.length) return
  const have = new Set(messages.map((m) => m.id))
  const list = pending
  const left: Pending[] = [], lost: Pending[] = []
  const arrived = list.filter((p) => p.gameID === game().gameID && p.ids.some((id) => have.has(id)))
  for (const p of list) {
    if (p.gameID !== game().gameID || arrived.includes(p)) continue
    if (p.connection < connection) lost.push(p)
    else left.push(p)
  }
  setPending(left)
  for (const p of arrived) p.confirm()
  if (!lost.length) return
  const seats = [...new Set(lost.flatMap((p) => p.seats))].sort((a, b) => a - b)
  showToast({
    id: `send-lost-${Date.now()}`,
    title: t('发给 {who} 的消息未送达', { who: seats.map((s) => t('{n}号', { n: s + 1 })).join(t('、')) }),
    message: t('发送时网络已断开。'),
    replyLabel: t('重发'),
    onReply: () => lost.forEach((p) => p.resend()),
  })
}

/** 发给一个或几个人（算一步）。送到了（中转回音里有）才调用 confirm 写记录；resend 是没送到时再发一次。tag 写在这一步的编号前面 */
function sendStep(targets: Outgoing | Outgoing[], confirm: () => void, resend: () => void, tag = ''): boolean {
  const step = `${tag}${uuid()}`
  const list: Outgoing[] = (Array.isArray(targets) ? targets : [targets]).map((x) => ({ ...x, step }))
  const p: Pending = {
    ids: list.map((x) => x.id), seats: list.map((x) => x.seat), texts: list.filter((x) => x.kind === 'text').map((x) => ({ id: x.id, seat: x.seat, text: x.text })),
    connection, gameID: game().gameID, confirm, resend,
  }
  // 先记着再发：演示房间一发就回
  setPending([...pending, p])
  if (!userSend({ type: 'send', messages: list })) { setPending(pending.filter((x) => x !== p)); return false }
  socket?.expectReply?.()
  return true
}

/** 首夜的爪牙信息、恶魔信息：这一步的编号带上是哪一种，夜晚顺序那一行认得出发过没有、谁读了 */
export type InfoKind = 'minion' | 'demon'
export const infoMessages = (messages: RoomMessage[], kind: InfoKind, phase: string) =>
  messages.filter((m) => !m.cancelled && m.phase === phase && !!m.step?.startsWith(`${kind}-`))

/** 一步里给几个人各发一句（比如首夜给每个爪牙发“恶魔是几号”） */
export function sendTexts(items: { seat: number; text: string }[], info?: InfoKind): boolean {
  if (!items.length) return false
  const logs = items.map(({ seat, text }) => sentLog(seat, text, 'text'))
  return sendStep(items.map(({ seat, text }) => ({ id: uuid(), seat, kind: 'text' as const, text })), () => addLogs(logs), () => sendTexts(items, info), info ? `${info}-` : '')
}

/** 记下发给了谁、发的是什么（结算页时间线列出每个人收到的信息，认 sentTo / sentKind，不认翻译过的文字）。时刻是点发送的时候 */
const sentLog = (seat: number, text: string, kind: SentKind): GameLogEntry => makeLog({
  message: t('发给{n}号：{text}', { n: seat + 1, text }), messager: 21, type: 3, characterName: t('说书人'),
  playerCharacters: [t('说书人')], playerTeams: [5], sentTo: seat + 1, sentKind: kind,
})
const addLogs = (logs: GameLogEntry[]) => setGame((s) => ({ allLogs: [...s.allLogs, ...logs] }))

export function sendText(seat: number, text: string): boolean {
  const log = sentLog(seat, text, 'text')
  return sendStep({ id: uuid(), seat, kind: 'text', text }, () => addLogs([log]), () => sendText(seat, text))
}

/** 让他在手机上选：几个人、几个角色（从剧本里选），能不能选自己、死人，能不能不发动、附带一句话 */
export type ChooseOptions = ChooseSettings

/**
 * 这个座位上一次（之前的阶段，一般就是上一晚）让他选时选了哪些座位：驱魔人、魔鬼代言人不能选上一晚选过的。
 * 上一次点了不发动或者没让他选过就是空的。all 是这一局之前选过的全部座位（“与之前不同”的角色）
 */
export function lastPicks(seat: number, all = false): number[] {
  const { messages, room } = useHost.getState()
  const phase = room?.phase ?? ''
  if (all) return [...new Set(messages.flatMap((m) => (m.seat === seat && m.kind === 'choose' && !m.cancelled && m.phase !== phase ? m.picks ?? [] : [])))].sort((a, b) => a - b)
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i]
    if (m.seat !== seat || m.kind !== 'choose' || m.cancelled || m.phase === phase) continue
    return m.skipped ? [] : m.picks ?? []
  }
  return []
}

/** 这个阶段让他选了、还没回应（没选、没点不发动、没收回）的座位，天亮前提醒说书人。没开房间是空的 */
export function unansweredChoose(): number[] {
  const { code, messages, room } = useHost.getState()
  if (!code || !room) return []
  const seats = messages.filter((m) => m.kind === 'choose' && !m.readAt && !m.cancelled && m.phase === room.phase).map((m) => m.seat)
  return [...new Set(seats)].sort((a, b) => a - b)
}

export function sendChoose(seat: number, settings: ChooseOptions, prompt: string): boolean {
  // “不能选上一晚选过的”“不能选以前选过的”在这里换成具体的座位
  const { notLast, notUsed, ...opts } = settings
  const notSeats = (notLast || notUsed) && opts.count ? lastPicks(seat, notUsed) : []
  const out = { ...opts, ...(notSeats.length ? { notSeats } : {}) }
  // 这个阶段已经让他选过、他还没回：多半是没看到发出去又点了一次，或者设置错了改好重发（比如漏了选角色）。
  // 先收回旧的，不管设置一不一样：他手机上先显示最早的那条，不收回就一直停在错的那页
  const { messages, room } = useHost.getState()
  const old = messages.filter((m) => m.seat === seat && m.kind === 'choose' && !m.readAt && !m.cancelled && m.phase === (room?.phase ?? ''))
  if (old.length) userSend({ type: 'cancel', ids: old.map((m) => m.id) })
  const log = sentLog(seat, isTextChoose(opts) ? (prompt ? t('请发动能力：{prompt}', { prompt }) : t('请发动能力')) : t('请选 {what}', { what: chooseWhat(opts) }), 'choose')
  return sendStep({ id: uuid(), seat, kind: 'choose', text: prompt, ...out }, () => addLogs([log]), () => sendChoose(seat, settings, prompt))
}

/** 给间谍、寡妇看魔典：发的是此刻魔典的数据。只能看一次：玩家看完、发了新的一份或者天亮，中转都会收回 */
export function sendGrimoire(seat: number): boolean {
  const log = sentLog(seat, t('魔典'), 'grimoire')
  return sendStep({ id: uuid(), seat, kind: 'grimoire', text: '', grimoire: grimoireSnapshot(game()) }, () => addLogs([log]), () => sendGrimoire(seat))
}

export const roleInfo = (c: Character): RoleInfo => ({ name: c.name, ability: c.ability, imageURL: c.imageURL, team: c.team })

/**
 * 把角色发到玩家手机上：可以只发给一个人（比如舞蛇人换了恶魔）。
 * actual 是这个座位现在的真实角色，记下来，之后真实角色变了就提醒说书人重新发
 */
export function sendRoles(roles: { seat: number; role: RoleInfo; actual: string }[]): boolean {
  if (!roles.length) return false
  // 一次发给好几个人只记一条，免得整局记录里一长串
  const one = roles[0]
  const log = roles.length === 1
    ? sentLog(one.seat, one.role.name === one.actual ? t('角色：{name}', { name: one.role.name }) : t('角色：{name}（真实是{actual}）', { name: one.role.name, actual: one.actual }), 'role')
    : makeLog({
      message: t('把角色发到了 {n} 名玩家的手机', { n: roles.length }) + roles.filter((r) => r.role.name !== r.actual).map((r) => t('，{n}号看到的是{name}（真实是{actual}）', { n: r.seat + 1, name: r.role.name, actual: r.actual })).join(''),
      messager: 21, type: 3, characterName: t('说书人'), playerCharacters: [t('说书人')], playerTeams: [5],
    })
  return sendStep(roles.map(({ seat, role }) => ({ id: uuid(), seat, kind: 'role' as const, text: '', role })), () => {
    const { code, dealt } = useHost.getState()
    const next = { ...dealt }
    for (const r of roles) next[r.seat] = r.actual
    writeDealt(code, next)
    set({ dealt: next })
    addLogs([log])
  }, () => sendRoles(roles))
}

/** 某个座位最近发过的角色（手机上显示的那个） */
export function lastRoleFor(messages: RoomMessage[], seat: number): RoleInfo | undefined {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i]
    if (m.seat === seat && m.kind === 'role' && !m.cancelled) return m.role
  }
  return undefined
}

/** 真实角色和发角色时不一样的座位（已入座的才算） */
export function changedRoleSeats(dealt: Record<number, string>, players: Character[], room: RoomInfo | null): number[] {
  return players.map((c, i) => (room?.seats[i]?.taken && dealt[i] !== undefined && dealt[i] !== c.name ? i : -1)).filter((i) => i >= 0)
}

/** 说书人这边看到的一条的状态：未读、已读（正在选/正在写）、选了谁、回复了什么 */
export function messageStatus(m: RoomMessage): string {
  // 玩家手机上一显示出来就算已读，不用他点什么
  if (m.kind === 'choose') return m.picks ? chooseStatus(m) : m.seenAt ? (isTextChoose(m) ? t('已读，正在写') : t('已读，正在选')) : t('未读')
  if (m.kind === 'ask') return m.reply !== undefined ? (m.reply ? t('回复：{reply}', { reply: m.reply }) : t('这次不发动')) : m.seenAt ? t('已读，正在写') : t('未读')
  if (m.kind === 'grimoire') return m.readAt ? t('看完魔典了') : m.seenAt ? t('已读，正在看魔典') : t('未读')
  return m.readAt || m.seenAt ? t('已读') : t('未读')
}

/**
 * 某个座位最近一条说书人发的。给了 phase（比如“第2夜”）就只看这个阶段发的：
 * 新的一晚不显示上一晚的“已读”“选了谁”，免得和今晚的行动搞混。发角色那条不算：刚发完角色就入夜，每行都写着“已读”，像是信息发过了；
 * 首夜的爪牙信息、恶魔信息也不算，它们写在自己那两行上（投毒者那一行写着“已读”，像是问过他毒谁了，2026-12-22）
 */
export function lastMessageFor(messages: RoomMessage[], seat: number, phase?: string): RoomMessage | undefined {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i]
    if (phase !== undefined && (m.phase !== phase || m.kind === 'role' || /^(minion|demon)-/.test(m.step ?? ''))) continue
    if (m.seat === seat && !m.cancelled) return m
  }
  return undefined
}
