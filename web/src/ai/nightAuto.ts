// 入夜后自动让 AI 写好今晚要发的信息，放进夜晚顺序的“发信息”里，说书人看过再自己点发送（2026-12-24 用户要的，
// 他有一局恶魔是涡流，给僧侣保护的人发了假信息）。这里只管什么时候写、存在哪，绝不自己发出去：该收信息的人可能刚被杀。
// - 一入夜写一次。之后有人选了人、标记变了，写好的就先不给用，等快轮到要收信息的人时再重写，不是每变一下就写一次（花的是说书人的额度）
// - 结果按这一局这一夜存在 localStorage，刷新网页不用重写
// 提示词、请求在 nightWrite.ts，用到才下载
import { create } from 'zustand'
import { useGame } from '../game/store'
import { isAwakeRow, nextToWake, nightRowKey, tonight } from '../game/nightOrder'
import { nightFacts, nightItemKey, nightPicks, nightRows, nightStale, nightText, pickKey, type NightFacts, type NightInfo } from '../game/nightInfo'
import { phaseLabel } from '../game/phase'
import { isNight } from '../game/rules'
import type { OrderInfo } from '../game/types'
import { useHost } from '../net/host'
import { useNav } from '../nav'
import { settings, useSettings } from '../settings/store'
import { AISettings, useAISettings } from './providers'
import { aiJobBusy, aiJobError, cancelAIJob, runAIJob } from './jobs'
import { t } from '../i18n'

const KEY = 'AINight'
/** 入夜后等一下再写：开始游戏时标记、角色是分几步放好的 */
const DUSK_MS = 1200
/** 下一个就是要收信息的人：等说书人把标记放完 */
const SOON_MS = 3000
const NOW_MS = 300

interface Saved {
  /** 哪一局的哪一夜 */
  night: string
  facts: NightFacts
  items: NightInfo[]
  /** 写的时候问过哪几行（没写的就是不用发信息的） */
  asked: string[]
  /** 已经发过的：哪一行、当时他选了谁（重新选了人就能再用） */
  sent: string[]
}

/** 夜晚顺序的一行现在怎么样。wait：等他选人；stale：情况变了，还没重写；busy：正在重写 */
export interface NightView { state: 'ready' | 'wait' | 'stale' | 'busy'; text: string; fake: boolean; why: string }

interface NightAI {
  saved: Saved | null
  /** 面板顶上：问开不开、正在写、写失败 */
  bar: '' | 'ask' | 'busy' | 'error'
  error: string
  rows: Record<string, NightView>
}

function load(): Saved | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Saved | null
    return v && typeof v.night === 'string' && Array.isArray(v.items) && Array.isArray(v.asked) && Array.isArray(v.sent) && v.facts ? v : null
  } catch { return null }
}
export const useNightAI = create<NightAI>(() => ({ saved: load(), bar: '', error: '', rows: {} }))

function save(saved: Saved) {
  useNightAI.setState({ saved })
  try { localStorage.setItem(KEY, JSON.stringify(saved)) } catch { /* 存不下就只在这次打开时有 */ }
}

/** 现在能不能写：真的一局、在夜里、开着房间、填了 Key、没结束 */
function now() {
  const s = useGame.getState(), { room, messages, chatRow, chatSeat } = useHost.getState()
  if (!room || !isNight(s.gameState) || s.gameWinner || useNav.getState().demo || !AISettings.isConfigured) return null
  const phase = phaseLabel(s.gameState, s.allLogs)
  const rows = nightRows(s)
  if (!rows.length) return null
  const picks = nightPicks(messages, phase)
  const { woken } = tonight(s.allLogs)
  return {
    night: `${s.gameID}|${phase}`, rows, picks, facts: nightFacts(s, picks),
    /** 正在叫的、打开着“发信息”的 */
    awake: rows.filter((r) => isAwakeRow(r, s.currentlyAwakePlayerIndex, woken) || (chatSeat === r.playerID && !!chatRow && nightRowKey(chatRow) === nightRowKey(r))),
    next: nextToWake(rows, s.currentlyAwakePlayerIndex, woken, () => false),
  }
}
type Now = NonNullable<ReturnType<typeof now>>

const sentKey = (r: OrderInfo, n: Now) => `${nightRowKey(r)}|${pickKey(n.picks[r.playerID])}`

let timer: ReturnType<typeof setTimeout> | undefined
/** 排着的是哪一次，同样的不重新计时 */
let planned = ''
let turn = 0
/** 正在写的那次按什么情况写的 */
let writing: { night: string; facts: NightFacts } | null = null
/** 按这样的情况写失败过：不自己重试，等说书人点或者情况变了 */
let failed = ''

function plan(key: string, ms: number) {
  if (planned === key) return
  clearTimeout(timer)
  planned = key
  timer = setTimeout(() => { planned = ''; void writeNow() }, ms)
}
function unplan() {
  clearTimeout(timer)
  planned = ''
}

/** 马上写一次（到点了，或者失败后点了重试） */
export async function writeNow() {
  const n = now()
  if (!n || settings().nightAI !== 'on') return
  unplan()
  cancelAIJob('night')
  const mine = ++turn
  const last = useNightAI.getState().saved
  const before = last?.night === n.night ? last : null
  const rows = n.rows.filter((r) => !before?.sent.includes(sentKey(r, n)))
  if (!rows.length) return
  writing = { night: n.night, facts: n.facts }
  failed = ''
  const done = runAIJob('night', n.night, { title: t('夜晚信息'), quiet: true }, async (io) => (await import('./nightWrite')).writeNight({ rows, picks: n.picks, before: before?.items ?? [] }, io))
  check()
  const items = await done
  if (mine !== turn) return
  writing = null
  if (items) save({ night: n.night, facts: n.facts, items, asked: rows.map(nightRowKey), sent: useNightAI.getState().saved?.night === n.night ? useNightAI.getState().saved!.sent : [] })
  else if (aiJobError('night')) failed = JSON.stringify(n.facts)
  check()
}

/** 从“发信息”里发出去了：这一行不再放写好的话 */
export function nightSent(info: OrderInfo) {
  const n = now(), { saved } = useNightAI.getState()
  if (!n || saved?.night !== n.night) return
  const key = sentKey(info, n)
  if (!saved.sent.includes(key)) save({ ...saved, sent: [...saved.sent, key] })
  check()
}

/** 情况变了就看一眼：要不要写、每一行现在显示什么 */
function check() {
  const n = now(), mode = settings().nightAI
  if (!n || mode !== 'on') {
    unplan()
    if (aiJobBusy('night')) { turn++; writing = null; cancelAIJob('night') }
    show(n && mode === 'ask' ? 'ask' : '', {})
    return
  }
  // 换了一夜、换了一局，上一次的还在写：不要了
  if (writing && writing.night !== n.night) { turn++; writing = null; cancelAIJob('night') }
  const stored = useNightAI.getState().saved
  const saved = stored?.night === n.night ? stored : null
  const facts = JSON.stringify(n.facts)
  const items = saved?.items ?? []
  const isStale = !saved || nightStale(saved.facts, n.facts, items, n.picks)
  const busy = !!writing
  const sent = (r: OrderInfo) => !!saved?.sent.includes(sentKey(r, n))
  const itemOf = (r: OrderInfo) => items.find((x) => nightItemKey(x) === nightRowKey(r))

  const rows: Record<string, NightView> = {}
  for (const r of n.rows) {
    const item = itemOf(r)
    if (!item || sent(r)) continue
    const text = nightText(item, n.picks[r.playerID])
    // 写失败了，顶上那一条说了，这里不写“会更新”
    if (text.state === 'none' || (isStale && failed === facts)) continue
    const state = isStale ? (busy ? 'busy' : 'stale') : text.state === 'unknown' ? 'stale' : text.state
    rows[nightRowKey(r)] = { state, text: state === 'ready' && text.state === 'ready' ? text.text : '', fake: item.fake, why: item.why }
  }
  show(busy ? 'busy' : failed === facts ? 'error' : '', rows)

  // 要收信息的：上次写了的；上次没问过的（换了角色、刚加进来）也算，得问了才知道
  const wants = (r: OrderInfo) => !sent(r) && (!!itemOf(r) || !saved!.asked.includes(nightRowKey(r)))
  if (failed === facts) { unplan(); return }
  if (busy) {
    // 正在写的那次已经过时、又马上要用：停下来按现在的重写
    if (nightStale(writing!.facts, n.facts, items, n.picks) && saved && n.awake.some(wants)) plan(`now|${facts}`, NOW_MS)
    return
  }
  if (!saved) plan(`dusk|${n.night}|${facts}`, DUSK_MS)
  else if (!isStale) unplan()
  else if (n.awake.some(wants)) plan(`now|${facts}`, NOW_MS)
  else if (n.next && wants(n.next)) plan(`soon|${facts}`, SOON_MS)
  else unplan()
}

function show(bar: NightAI['bar'], rows: NightAI['rows']) {
  const s = useNightAI.getState(), error = bar === 'error' ? aiJobError('night') : ''
  if (s.bar === bar && s.error === error && JSON.stringify(s.rows) === JSON.stringify(rows)) return
  useNightAI.setState({ bar, error, rows })
}

/** 小镇开着时跟着魔典、房间、设置走。返回离开小镇时要调用的收尾 */
export function runNightAI(): () => void {
  const stops = [useGame.subscribe(check), useHost.subscribe(check), useSettings.subscribe(check), useAISettings.subscribe(check)]
  check()
  return () => {
    stops.forEach((stop) => stop())
    unplan()
    turn++
    writing = null
    cancelAIJob('night')
    show('', {})
  }
}
