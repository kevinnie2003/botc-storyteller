// AI 复盘的内容：模型返回的 JSON 整理成 RecapData 存下来，长图照它画（ai/RecapStory.tsx，以前的复盘用 ai/RecapPoster.tsx 里的旧样子）。
// 2026-12-21 改成按夜晚、白天讲的新格式（phases 有内容就是新的）；以前存下的没有这些字段，照旧样子画。纯函数，测试在 recap.test.ts
import { STORYTELLER_SEAT } from '../game/deathRules'
import type { GroupLine } from '../game/groupChat'
import { wasSaid, type TranscriptLine } from '../game/transcript'
import { seatInText } from '../net/seatText'

export interface RecapTurningPoint { when: string; text: string }
export interface RecapKeyInfo { player: string; info: string; effect: string; inferred: boolean }

/** 夜里的一件事：几号做了什么、带来了什么 */
export interface RecapEvent { seat: number; did: string; note: string }
/**
 * 一次私聊或群聊：哪几号、聊出了什么。私聊是白天录的，只概括，不放原话。
 * group：手机上拉的群（2026-12-21 用户定的：复盘里可以写、可以引一句，只是不把整段群聊发给玩家，太长），quote 是群里的一句原话、by 是几号说的（0 是说书人）
 */
export interface RecapChat { seats: number[]; text: string; storyteller?: true; group?: true; quote?: string; by?: number }
export interface RecapPhase { night: boolean; n: number; title: string; text: string; events: RecapEvent[]; chats: RecapChat[] }
/**
 * 值得讲的一次提名：两个人的原话（录音里对得上的才有）和事后看这次提名怎么样。
 * speech：不是真想处决谁，提名（或者请人提名自己）只是要个单独说话的机会
 */
export interface RecapDuel { day: number; from: number; to: number; attack: string; defense: string; truth: string; speech?: true }
export interface RecapLiar { seat: number; said: string; caught: string }
export interface RecapAlmost { if: string; then: string }
export interface RecapPlayer { seat: number; line: string }

export interface RecapData {
  winner: string
  headline: string
  evil: string
  good: string
  /** 几号什么角色（战绩里的 MVP 也从这里认，net/playMetrics.ts 的 mvpOf） */
  mvpWinPlayer: string
  mvpWinReason: string
  mvpLosePlayer: string
  mvpLoseReason: string
  // 新格式
  opening: string
  phases: RecapPhase[]
  duels: RecapDuel[]
  liars: RecapLiar[]
  almost: RecapAlmost[]
  players: RecapPlayer[]
  // 旧格式
  turningPoints: RecapTurningPoint[]
  keyInfo: RecapKeyInfo[]
  /** 更早的只有一个本局最佳 */
  mvpPlayer: string
  mvpReason: string
}

type Obj = Record<string, unknown>
const s = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
const obj = (v: unknown): Obj | null => (v !== null && typeof v === 'object' && !Array.isArray(v) ? v as Obj : null)
const list = (v: unknown): Obj[] => (Array.isArray(v) ? v.map(obj).filter((x): x is Obj => x !== null) : [])
/** 几号：模型可能写成 4、"4"、"4号" */
const seatOf = (v: unknown): number => (typeof v === 'number' ? (Number.isInteger(v) && v > 0 ? v : 0) : seatInText(v))
const TEXTS = ['winner', 'headline', 'evil', 'good', 'opening', 'mvpWinPlayer', 'mvpWinReason', 'mvpLosePlayer', 'mvpLoseReason', 'mvpPlayer', 'mvpReason'] as const

export function emptyRecap(): RecapData {
  return {
    winner: '', headline: '', evil: '', good: '', mvpWinPlayer: '', mvpWinReason: '', mvpLosePlayer: '', mvpLoseReason: '',
    opening: '', phases: [], duels: [], liars: [], almost: [], players: [],
    turningPoints: [], keyInfo: [], mvpPlayer: '', mvpReason: '',
  }
}

const ZH = '一二三四五六七八九', EN = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'], EN_N = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'] // i18n-ignore 认模型写的数字
/** 第几：3、第三、十二、third、three。认不出是 0 */
function numberIn(text: string): number {
  const digits = /\d+/.exec(text)
  if (digits) return Number(digits[0])
  const zh = /[一二三四五六七八九]?十[一二三四五六七八九]?|[一二三四五六七八九]|首/.exec(text)?.[0] // i18n-ignore 同上
  if (zh === '首') return 1 // i18n-ignore 同上
  if (zh) {
    const [tens, ones] = zh.includes('十') ? zh.split('十') : ['', zh] // i18n-ignore 同上
    return (zh.includes('十') ? (tens ? ZH.indexOf(tens) + 1 : 1) * 10 : 0) + (ones ? ZH.indexOf(ones) + 1 : 0) // i18n-ignore 同上
  }
  const words = text.toLowerCase().match(/[a-z]+/g) ?? []
  return Math.max(0, ...words.map((w) => Math.max(EN.indexOf(w), EN_N.indexOf(w)) + 1))
}

/** “第1夜”“第2天”“第二天”，英文界面时模型可能写 Night 1、Day 2、First Night。认不出是 null */
export function parseWhen(when: string): { night: boolean; n: number } | null {
  const n = numberIn(when)
  if (!n) return null
  if (/夜|晚|night/i.test(when)) return { night: true, n } // i18n-ignore 同上
  if (/天|日|day/i.test(when)) return { night: false, n } // i18n-ignore 同上
  return null
}
/** duels 的 day：2、"2"、"第2天" */
const dayOf = (v: unknown): number => (typeof v === 'number' ? seatOf(v) : numberIn(s(v)))

const events = (v: unknown): RecapEvent[] => list(v).map((x) => ({ seat: seatOf(x.seat), did: s(x.did), note: s(x.note) })).filter((x) => x.seat && x.did)
const chats = (v: unknown): RecapChat[] => list(v)
  .map((x) => {
    const seats: unknown[] = Array.isArray(x.seats) ? x.seats : []
    const storyteller = x.storyteller === true || seats.some((n) => typeof n === 'string' && /说书人|storyteller/i.test(n)) // i18n-ignore 认 AI 写的字
    return { seats: [...new Set(seats.map(seatOf).filter((n) => n && n < STORYTELLER_SEAT))].sort((a, b) => a - b), text: s(x.text),
      ...(storyteller ? { storyteller: true as const } : {}), ...(x.group === true ? { group: true as const } : {}),
      ...(s(x.quote) ? { quote: s(x.quote) } : {}), ...(typeof x.by === 'number' ? { by: x.by } : {}) }
  })
  .filter((x) => x.seats.length && x.text)
const story = (o: Obj) => ({
  duels: list(o.duels).map((x) => ({ day: dayOf(x.day), from: seatOf(x.from), to: seatOf(x.to), attack: s(x.attack), defense: s(x.defense), truth: s(x.truth), ...(x.speech === true ? { speech: true as const } : {}) })).filter((x) => x.day && x.from && x.to),
  liars: list(o.liars).map((x) => ({ seat: seatOf(x.seat), said: s(x.said), caught: s(x.caught) })).filter((x) => x.seat && x.said),
  almost: list(o.almost).map((x) => ({ if: s(x.if), then: s(x.then) })).filter((x) => x.if && x.then),
  players: list(o.players).map((x) => ({ seat: seatOf(x.seat), line: s(x.line) })).filter((x, i, all) => x.seat && x.line && all.findIndex((y) => y.seat === x.seat) === i).sort((a, b) => a.seat - b.seat),
})
const inOrder = (p: RecapPhase[]) => p.sort((a, b) => a.n - b.n || Number(b.night) - Number(a.night))

/** 是不是按夜晚、白天讲的新格式。各段的时间都没认出来时 phases 是空的，也照新样子画 */
export const isStory = (r: RecapData): boolean => !!(r.phases.length || r.opening || r.players.length)

/** 读存好的复盘：缺的按空值读 */
export function normalizeRecap(v: unknown): RecapData | null {
  const o = obj(v)
  if (!o) return null
  const r: RecapData = { ...emptyRecap(), ...story(o) }
  for (const k of TEXTS) r[k] = s(o[k])
  r.phases = list(o.phases).flatMap((x) => (typeof x.n === 'number' && x.n > 0 ? [{ night: x.night === true, n: x.n, title: s(x.title), text: s(x.text), events: events(x.events), chats: chats(x.chats) }] : []))
  r.turningPoints = list(o.turningPoints).map((x) => ({ when: s(x.when), text: s(x.text) }))
  r.keyInfo = list(o.keyInfo).map((x) => ({ player: s(x.player), info: s(x.info), effect: s(x.effect), inferred: x.inferred === true }))
  return r
}

const bareText = (x: string) => x.replace(/[\s\p{P}]+/gu, '')

/** 群聊的一条：那一夜（天）真有这几个人的群在说话才留；引的那句对得上才留，是谁说的从群里查（0 是说书人），不靠 AI 认 */
function groupChat(c: RecapChat, said: readonly GroupLine[]): RecapChat[] {
  const shared = (m: GroupLine) => m.seats.filter((n) => c.seats.includes(n + 1)).length
  const most = Math.max(0, ...said.map(shared))
  if (!most) return []
  const mine = said.filter((m) => shared(m) === most)
  const q = bareText(c.quote ?? '')
  const from = q.length > 1 ? mine.find((m) => bareText(m.text).includes(q)) : undefined
  return [{ seats: c.seats.filter((n) => mine[0].seats.includes(n - 1)), text: c.text, group: true, ...(from ? { quote: c.quote!.replace(/^[“"]|[”"]$/g, ''), by: from.from + 1 } : {}) }]
}

/**
 * 私聊的一条：那天真有人录了才留。录的人选了和谁聊的，以他选的为准：AI 写了别人（或者只写了录的人）就换成那份名单，免得把话安到没参加的人头上。
 * 座位从 0 开始，-1 是说书人
 */
function privateChat(c: RecapChat, recorded: readonly TranscriptLine[]): RecapChat[] {
  const wrote = [...c.seats.map((n) => n - 1), ...(c.storyteller ? [-1] : [])]
  const make = (people: number[]): RecapChat => ({
    seats: people.filter((n) => n >= 0).map((n) => n + 1).sort((a, b) => a - b), text: c.text, ...(people.includes(-1) ? { storyteller: true as const } : {}),
  })
  const talks = recorded.map(({ private: p }) => ({ by: p!.seat, people: [...new Set([p!.seat, ...(p!.with ?? [])])] }))
    // 说书人录的，AI 常常忘了写上说书人：和他聊的人对得上也算
    .filter((x) => wrote.includes(x.by) || (x.by < 0 && x.people.some((n) => wrote.includes(n))))
  if (!talks.length) return []
  const known = talks.filter((x) => x.people.length > 1)
  if (wrote.length > 1 && known.some((x) => wrote.every((n) => x.people.includes(n)))) return [make(wrote)]
  const open = talks.find((x) => x.people.length === 1)
  if (open) return [make([...new Set([...wrote, open.by])])]
  const shared = (x: { people: number[] }) => x.people.filter((n) => wrote.includes(n)).length
  return [make(known.reduce((best, x) => (shared(x) > shared(best) ? x : best)).people)]
}

/**
 * 模型返回的 JSON → 复盘内容。transcript 是这一局的录音，groups 是群聊：
 * 提名时的原话只留公聊录音里真说过的，私聊、群聊只留那时真有的，免得把编出来的话安到别人头上
 */
export function recapFrom(o: Obj, transcript: readonly TranscriptLine[] = [], groups: readonly GroupLine[] = []): RecapData {
  const r: RecapData = { ...emptyRecap(), ...story(o), winner: s(o.winner), headline: s(o.headline), opening: s(o.opening), evil: s(o.evil), good: s(o.good) }
  const lines = (day: number, secret: boolean) => transcript.filter((l) => !!l.private === secret && parseWhen(l.phase)?.n === day)
  r.phases = inOrder(list(o.phases).flatMap((x) => {
    const when = parseWhen(s(x.when))
    if (!when) return []
    const recorded = when.night ? [] : lines(when.n, true)
    const grouped = groups.filter((m) => { const at = parseWhen(m.phase); return at?.n === when.n && at.night === when.night })
    return [{
      ...when, title: s(x.title), text: s(x.text), events: when.night ? events(x.events) : [],
      chats: chats(x.chats).flatMap((x): RecapChat[] => {
        // 白天的群聊 AI 可能忘了标 group：带着原话、或者对不上私聊录音的，再当群聊找一次
        const inGroup = groupChat(x, grouped)
        if (x.group || when.night || inGroup[0]?.quote) return inGroup
        const secret = privateChat(x, recorded)
        return secret.length ? secret : inGroup.filter((g) => g.seats.length > 1 && g.seats.length === x.seats.length)
      }),
    }]
  }).filter((x, i, all) => all.findIndex((y) => y.night === x.night && y.n === x.n) === i))
  r.duels = r.duels.map((d) => {
    const open = lines(d.day, false)
    const real = (q: string) => (wasSaid(q, open) ? q.replace(/^[“"]|[”"]$/g, '') : '')
    const { speech, ...duel } = { ...d, attack: real(d.attack), defense: real(d.defense) }
    // 是不是为了发言，只有听了录音才知道
    return { ...duel, ...(speech && (duel.attack || duel.defense) ? { speech } : {}) }
  })
  // 没录音就不知道谁在桌上说过什么
  if (!transcript.length) r.liars = []
  const win = obj(o.mvp_win), lose = obj(o.mvp_lose)
  if (win) { r.mvpWinPlayer = s(win.player); r.mvpWinReason = s(win.reason) }
  if (lose) { r.mvpLosePlayer = s(lose.player); r.mvpLoseReason = s(lose.reason) }
  return r
}

/**
 * 复盘里的胜利方是善良吗（null 是没定）。提示词要模型填“善良/邪恶/未知”，说书人判定的也存成中文；
 * 英文界面时模型可能写成 Good / Evil，两种都认
 */
export function recapWinnerIsGood(winner: string): boolean | null {
  if (winner.includes('善') || /good/i.test(winner)) return true // i18n-ignore 认存下的中文值
  if (winner.includes('邪') || winner.includes('恶') || /evil/i.test(winner)) return false // i18n-ignore 认存下的中文值
  return null
}
