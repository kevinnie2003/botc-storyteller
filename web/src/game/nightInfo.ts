// AI 预先写好的夜晚信息（纯函数）：今晚谁可能要收信息、写好的话现在能不能用、情况变了没有。
// 什么时候让 AI 写在 ai/nightAuto.ts，怎么写在 ai/nightWrite.ts
import type { Character, GameLogEntry, OrderInfo, Reminder } from './types'
import type { RoomMessage } from '../net/protocol'
import { nightOrder, nightRowKey, skipsTonight, tonight, type NightTable } from './nightOrder'
import { isDeathTag } from './phasePrompts'

/** AI 给一个人写的：直接是 text；要先选人的，把每种选法的答案一次写好，选完马上能用 */
export interface NightInfo {
  /** 座位，从 0 开始 */
  seat: number
  /** 写的时候他是什么角色，换了角色就不能用了 */
  role: string
  text?: string
  /** 选一个人的：选了几号（从 0 开始）就告诉他什么 */
  picks?: Record<string, string>
  /** 选几个人问有没有的：选的人里有一个在 among 里就是 yes，否则 no */
  among?: number[]
  yes?: string
  no?: string
  /** 是不是假信息 */
  fake: boolean
  /** 给说书人看的原因，普通的真信息是空的 */
  why: string
}

/** 他今晚在手机上选了什么 */
export interface NightPick { seats: number[]; roles: string[]; skipped: boolean; reply: string }
export type NightPicks = Record<number, NightPick>

/** 今晚每个人最后一次“让他选”的结果；最后那次还没回应的不算选了 */
export function nightPicks(messages: readonly RoomMessage[], phase: string): NightPicks {
  const out: NightPicks = {}
  for (const m of messages) {
    if (m.kind !== 'choose' || m.cancelled || m.phase !== phase) continue
    if (m.picks) out[m.seat] = { seats: m.picks, roles: m.rolePicks ?? [], skipped: !!m.skipped, reply: m.reply ?? '' }
    else delete out[m.seat]
  }
  return out
}
export const pickKey = (p: NightPick | undefined) => (p ? JSON.stringify([p.seats, p.roles, p.skipped, p.reply]) : '')

/** 写好的话现在是哪一种：能发、等他选人、他说这次不发动、写的时候没料到他这样选 */
export type NightText = { state: 'ready'; text: string } | { state: 'wait' | 'none' | 'unknown' }
export function nightText(item: NightInfo, pick: NightPick | undefined): NightText {
  if (pick?.skipped) return { state: 'none' }
  if (item.text) return { state: 'ready', text: item.text }
  if (!pick) return { state: 'wait' }
  const one = pick.seats.length === 1 ? item.picks?.[pick.seats[0]] : undefined
  if (one) return { state: 'ready', text: one }
  if (item.among && item.yes && item.no && pick.seats.length) return { state: 'ready', text: pick.seats.some((p) => item.among!.includes(p)) ? item.yes : item.no }
  return { state: 'unknown' }
}

export interface NightGame {
  playersAssignedCharacters: Character[]
  playableCharacters: Character[]
  playersStates: Reminder[][]
  playersIsAlive: boolean[]
  notPresentedGoodCharacters: Character[]
  selectedFabledCharacters: Character[]
  globalStates: Reminder[]
  gameState: number
  allLogs: GameLogEntry[]
}

/** 今晚要叫的、坐着人的，按顺序。死了又没有死后能力的、今晚刚被杀的不在里面，不给他们准备信息 */
export function nightRows(s: NightGame): OrderInfo[] {
  const { died, today } = tonight(s.allLogs)
  const table: NightTable = { seats: s.playersAssignedCharacters, states: s.playersStates, alive: s.playersIsAlive, died, today }
  return nightOrder(s.playersAssignedCharacters, s.playableCharacters, s.gameState === 1).night
    .filter((r) => r.playerID >= 0 && !skipsTonight(r, table))
}

/** 会影响信息真假、内容的情况 */
export interface NightFacts { table: string; picks: Record<number, string> }

/**
 * 角色、标记、死活、今晚各人选了谁。按他选的人放上去的标记不算新情况（选人时已经算过了），
 * “死亡”要算：选了谁和谁会死是两回事
 */
export function nightFacts(s: NightGame, picks: NightPicks): NightFacts {
  const seats = s.playersAssignedCharacters
  const known = (r: Reminder, p: number) => !isDeathTag(r) && !r.isReversed && seats.some((c, q) => c.name === r.from && picks[q]?.seats.includes(p))
  const tag = (r: Reminder) => `${r.from}|${r.effect}${r.isReversed ? '|x' : ''}`
  return {
    table: JSON.stringify([
      seats.map((c) => c.name), s.playersStates.map((list, p) => list.filter((r) => !known(r, p)).map(tag).sort()), s.playersIsAlive,
      s.notPresentedGoodCharacters.map((c) => c.name), s.selectedFabledCharacters.map((c) => c.name), s.globalStates.map(tag).sort(),
    ]),
    picks: Object.fromEntries(Object.entries(picks).map(([seat, p]) => [seat, pickKey(p)])),
  }
}

/** 写完以后情况变了没有。要收信息的人自己选了人，答案早就写好了，不算变 */
export function nightStale(was: NightFacts, now: NightFacts, items: readonly NightInfo[], picks: NightPicks): boolean {
  if (was.table !== now.table) return true
  const seats = new Set([...Object.keys(was.picks), ...Object.keys(now.picks)].map(Number))
  return [...seats].some((seat) => {
    if (was.picks[seat] === now.picks[seat]) return false
    const item = items.find((x) => x.seat === seat)
    return !item || nightText(item, picks[seat]).state === 'unknown'
  })
}

const obj = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v)
const words = (v: unknown, max: number) => (typeof v === 'string' || typeof v === 'number' ? String(v).trim().slice(0, max) : '')

/** 把 AI 的回复整理成能用的：不是要写的人、座位号不对、一句话都没有的去掉。AI 那边座位从 1 开始 */
export function readNightInfo(reply: unknown, rows: readonly OrderInfo[], players: number): NightInfo[] {
  const list = obj(reply) && Array.isArray(reply.info) ? reply.info : []
  const seatOf = (v: unknown) => { const n = Number(String(v).replace(/[号#\s]/g, '')); return Number.isInteger(n) && n >= 1 && n <= players ? n - 1 : -1 } // i18n-ignore 认 AI 写的座位号
  const out: NightInfo[] = []
  for (const x of list) {
    if (!obj(x)) continue
    const row = rows.find((r) => r.playerID === seatOf(x.seat))
    if (!row || out.some((o) => o.seat === row.playerID)) continue
    const item: NightInfo = { seat: row.playerID, role: row.characterName, fake: x.fake === true, why: words(x.why, 60) }
    const text = words(x.text, 300), yes = words(x.yes, 100), no = words(x.no, 100)
    const picks = obj(x.picks) ? Object.entries(x.picks).flatMap(([k, v]) => (seatOf(k) >= 0 && words(v, 300) ? [[seatOf(k), words(v, 300)]] : [])) : []
    if (text) item.text = text
    else if (picks.length) item.picks = Object.fromEntries(picks)
    else if (Array.isArray(x.among) && yes && no) Object.assign(item, { among: x.among.map(seatOf).filter((n) => n >= 0), yes, no })
    else if (x.wait !== true) continue
    out.push(item)
  }
  return out
}

export const nightItemKey = (x: NightInfo) => nightRowKey({ playerID: x.seat, characterName: x.role })
