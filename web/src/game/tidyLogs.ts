// 算战绩、画时间线之前先把整局记录整理一遍：说书人在魔典上的有些操作不是局里真的发生了的事。
// 纯函数，不用翻译、不改传进来的记录；网页和中转（playMetrics.ts、timeline.ts）都用，免得两边认法不一样
import type { GameLogEntry } from './types'
import { STORYTELLER_SEAT, isExile, voteCount } from './deathRules'
import { isRoleName, markedRoleName } from './roleNames'
import { sideOf, type Side } from './side'

const MINION = 2, DEMON = 3, TRAVELER = 4
const nums = (v: unknown): number[] => (Array.isArray(v) ? v.filter((n): n is number => typeof n === 'number') : [])
const cardOf = (e: GameLogEntry) => (Array.isArray(e.playerCharacters) ? String(e.playerCharacters[0] ?? '') : '')
const isPhase = (t: number) => t === 9 || t === 10 || t === 11

/**
 * 点错了死亡：点死、紧接着（中间没有别的记录）又点复活，当没发生过；反过来，点复活、紧接着又点死（误点了死人的号码）也一样，还是原来那次死亡。
 * 局里有能当晚救活人的角色时分不清，不动
 */
export function dropMisclicks(logs: GameLogEntry[]): GameLogEntry[] {
  if (logs.some((e) => e.type === 0 && ['教授', '沙巴洛斯'].some((r) => isRoleName(cardOf(e), r)))) return logs // i18n-ignore 角色名
  const out: GameLogEntry[] = []
  for (const e of logs) {
    const last = out.at(-1)
    if (last && last.messager === e.messager && ((e.type === 12 && last.type === 6) || (e.type === 6 && last.type === 12))) out.pop()
    else out.push(e)
  }
  return out
}

/** 一次发好几个人的记录，里面没写是哪几个座位 */
const isBatch = (e: GameLogEntry) => e.type === 3 && e.messager === STORYTELLER_SEAT && /^(?:把角色发到了|Dealt characters to )/.test(String(e.message ?? '')) // i18n-ignore 认记录里的文字
/** 说书人单独发给某个座位的一条：发给几号，发的是哪张牌（role），或者写了什么（text） */
function sentTo(e: GameLogEntry): { seat: number; role?: string; text: string } | null {
  if (e.type !== 3 || e.messager !== STORYTELLER_SEAT) return null
  const m = /^(?:发给(\d+)号：|To #(\d+): )([\s\S]*)$/.exec(String(e.message ?? '')) // i18n-ignore
  if (!m) return null
  const text = m[3].trim()
  // 另挑了一张发的写着“（真实是某某）”，手机上看到的是前面那张
  const role = /^(?:角色：|Character: )([\s\S]+?)(?:（真实是[\s\S]*| \(really [\s\S]*)?$/.exec(text)?.[1] // i18n-ignore
  return { seat: typeof e.sentTo === 'number' ? e.sentTo : Number(m[1] ?? m[2]), role, text }
}

/**
 * 换角色以说书人把新角色发给了那个人为准（2026-12-10 用户定的）：没发给他的是在魔典上临时改的（比如给间谍看假魔典）或者点错了，当没换过。
 * - 单独发过角色，或者写给他“你变成了某某”，就是换了；先发后改魔典的也算；
 * - 一次发给好几个人的记录里没写是谁，当时手上拿着新牌就算发了；夜里换掉、紧接着的白天又换回来的不算；
 * - 整局没用手机发过角色（举设备给玩家看）分不清，换了就算，夜里换掉、白天换回来的不算；
 * - 一个阶段里换来换去最后还是原来那张的，不算
 */
function dropUnsentRoles(logs: GameLogEntry[]): GameLogEntry[] {
  const start = logs.findIndex((e) => e.type === 8 || isPhase(e.type))
  if (start < 0) return logs
  const sent = logs.map(sentTo)
  const byPhone = logs.some((e, i) => isBatch(e) || !!sent[i]?.role)
  const drop = new Set<number>()
  let phase = 0
  const night: boolean[] = [true]
  const first = new Map<number, string>()
  /** 每个座位开局后的“获得角色”：按阶段分组（下标） */
  const gains = new Map<number, { phase: number; at: number[] }[]>()
  logs.forEach((e, i) => {
    if (isPhase(e.type)) night[++phase] = e.type !== 10
    if (e.type !== 0 || !cardOf(e)) return
    if (i < start) { first.set(e.messager, cardOf(e)); return }
    const groups = gains.get(e.messager) ?? []
    gains.set(e.messager, groups)
    if (groups.at(-1)?.phase === phase) groups.at(-1)!.at.push(i)
    else groups.push({ phase, at: [i] })
  })
  for (const [seat, groups] of gains) {
    let card = first.get(seat), since = start
    groups.forEach(({ phase: p, at }, k) => {
      const end = cardOf(logs[at.at(-1)!]), next = groups[k + 1]
      if (end === card) { at.forEach((i) => drop.add(i)); return }
      if (card !== undefined) {
        const until = next?.at[0] ?? logs.length
        const told = sent.some((s, i) => !!s && s.seat === seat && i > since && i < until
          && (s.role !== undefined ? s.role === end || (i > at[0] && s.role !== card) : i > at[0] && s.text.includes(end) && /变|become/i.test(s.text))) // i18n-ignore
        const back = night[p] && next?.phase === p + 1 && night[p + 1] === false && next.at.some((i) => cardOf(logs[i]) === card)
        const maybe = !back && (!byPhone || logs.some((e, i) => i > at.at(-1)! && i < until && isBatch(e)))
        if (!told && !maybe) { at.forEach((i) => drop.add(i)); return }
      }
      card = end
      since = at.at(-1)!
    })
  }
  return drop.size ? logs.filter((_, i) => !drop.has(i)) : logs
}

/**
 * “善良”“邪恶”标记被移除、倒置（暂不生效）了就不再算（2026-12-22 用户定的），恢复生效又算。算战绩、画时间线只看“加标记”那条，所以：
 * - 同一个阶段里加上又移除、倒置，当没加过；倒置又恢复，当没动过；
 * - 隔了阶段的，移除、倒置那一刻起变回他自己那边（补一条“善良”或“邪恶”），恢复那一刻再变过去。
 * 开局就倒置着的“是某某”、角色自己的同名标记也当没加过，开局阵营不按它算
 */
function undoSideTags(logs: GameLogEntry[]): GameLogEntry[] {
  if (!logs.some((e) => e.type === 14 || e.type === 15)) return logs
  /** evt：让它变成现在这样的那条记录在 out 里的位置（没写记录是 -1），phase：在哪个阶段 */
  interface Tag { effect: string; side: Side | null; on: boolean; evt: number; phase: number }
  const out: (GameLogEntry | null)[] = []
  const tags = new Map<number, Tag[]>(), cards = new Map<number, number>(), real = new Map<number, number>()
  let phase = 0, started = false
  const sideNow = (who: number): Side => {
    const team = real.get(who) ?? cards.get(who)
    const own: Side = team === MINION || team === DEMON ? 'evil' : 'good', other: Side = own === 'evil' ? 'good' : 'evil'
    return (tags.get(who) ?? []).some((x) => x.on && x.side === other) ? other : own
  }
  for (const e of logs) {
    const who = e.messager, effect = String(e.message ?? '')
    if (e.type === 8 || isPhase(e.type)) { started = true; phase += isPhase(e.type) ? 1 : 0 }
    if (e.type === 0) { const t = nums(e.playerTeams)[0]; if (t !== undefined) cards.set(who, t) }
    if (e.type === 1) {
      const side = sideOf(effect), from = String(e.playerCharacters?.[1] ?? e.source ?? '')
      const role = started ? null : markedRoleName(effect, from)
      if (side || role) {
        tags.set(who, [...(tags.get(who) ?? []), { effect, side, on: true, evt: out.length, phase }])
        const t = nums(e.playerTeams)[1]
        if (role && !side && role.name === from && t !== undefined && t < TRAVELER) real.set(who, t)
      }
    }
    const tag = e.type === 14 || e.type === 15 ? (tags.get(who) ?? []).filter((x) => x.effect === effect && (e.type === 15 || x.on)).at(-1) : undefined
    if (!tag) {
      // 移除的是已经倒置的：早就不算了
      if (e.type === 14) tags.set(who, (tags.get(who) ?? []).filter((x) => x.effect !== effect))
      out.push(e)
      continue
    }
    const before = sideNow(who)
    tag.on = e.type === 15 && !tag.on
    if (tag.side === null) {
      // “是某某”：只管开局前就倒置着的
      if (!started && !tag.on) { out[tag.evt] = null; real.delete(who) }
    } else {
      const now = sideNow(who)
      if (tag.phase === phase && tag.evt >= 0) { out[tag.evt] = null; tag.evt = -1 }
      else if (now !== before) {
        tag.evt = out.length
        out.push({ ...e, id: `${e.id}-side`, type: 1, message: now === 'good' ? '善良' : '邪恶', source: '说书人' }) // i18n-ignore 记录的字段是数据
      } else tag.evt = -1
      tag.phase = phase
    }
    if (e.type === 14) tags.set(who, tags.get(who)!.filter((x) => x !== tag))
    out.push(e)
  }
  return out.filter((e): e is GameLogEntry => !!e)
}

/**
 * 最后一天投票处决了人、游戏就此结束，说书人没点死亡就点了“结束游戏”：补上他的死亡。
 * 只认和胜负对得上的：得票最多的只有他、票数过半；他是恶魔、善良赢了，或者他不是恶魔、处决后只剩两个人、邪恶赢了
 */
function finalExecution(logs: GameLogEntry[], winner: unknown, seats: number, demonCard: (seat: number) => boolean): { logs: GameLogEntry[]; executed: number } {
  const none = { logs, executed: 0 }
  if (winner !== 'good' && winner !== 'evil') return none
  const dead = new Set<number>(), travelers = new Set<number>(), team = new Map<number, number>()
  let day = false, round: { who: number; votes: number; need: number; at: number }[] = []
  let open: { who: number; votes: number; need: number; at: number } | null = null
  logs.forEach((e, i) => {
    if (isPhase(e.type)) { day = e.type === 10; round = []; open = null }
    else if (e.type === 0) {
      const t = nums(e.playerTeams)[0]
      if (t !== undefined) team.set(e.messager, t)
      if (t === TRAVELER) travelers.add(e.messager)
      else travelers.delete(e.messager)
    } else if (e.type === 4) {
      const who = nums(e.playerNumbers)[1]
      open = who && !isExile(e) ? { who, votes: 0, need: Math.ceil((seats - dead.size) / 2), at: i } : null
      if (open) round.push(open)
    } else if (e.type === 5 && open) {
      open.votes = voteCount(e)
      if (typeof e.alive === 'number') open.need = Math.ceil(e.alive / 2)
      open.at = i
    }
    // 今天有人死了（处决了，或者别的死法）：只看之后的提名
    else if (e.type === 6) { dead.add(e.messager); round = []; open = null }
    else if (e.type === 12) dead.delete(e.messager)
  })
  if (!day || !round.length) return none
  const top = Math.max(...round.map((x) => x.votes))
  const tops = round.filter((x) => x.votes === top)
  const x = tops[0]
  if (tops.length !== 1 || x.need <= 0 || top < x.need || x.who < 1 || x.who > seats || dead.has(x.who) || travelers.has(x.who)) return none
  const demon = team.has(x.who) ? team.get(x.who) === DEMON : demonCard(x.who)
  const left = seats - new Set([...dead, ...travelers, x.who]).size
  if (demon ? winner !== 'good' : winner !== 'evil' || left > 2) return none
  // 记在最后一次投票后面
  const last = Math.max(...round.map((r) => r.at))
  const death = { ...logs[x.at], id: `${logs[x.at].id}-final`, type: 6, messager: x.who, message: '', playerNumbers: [x.who], playerCharacters: [], playerTeams: [], logText: '' } as GameLogEntry
  return { logs: [...logs.slice(0, last + 1), death, ...logs.slice(last + 1)], executed: x.who }
}

/** 整理好的记录，和结束时每个座位的死活（补上了最后一次处决的；存档里没写就是 undefined） */
export function tidyGame(game: unknown): { logs: GameLogEntry[]; alive: boolean[] | undefined } {
  const g = (game && typeof game === 'object' ? game : {}) as { allLogs?: unknown; winner?: unknown; playersAssignedCharacters?: unknown; playersIsAlive?: unknown }
  const raw = (Array.isArray(g.allLogs) ? g.allLogs : []).filter((e): e is GameLogEntry => !!e && typeof e === 'object' && typeof (e as GameLogEntry).type === 'number')
  const cards = (Array.isArray(g.playersAssignedCharacters) ? g.playersAssignedCharacters : []) as ({ team?: unknown } | null)[]
  const done = finalExecution(undoSideTags(dropUnsentRoles(dropMisclicks(raw))), g.winner, cards.length, (n) => cards[n - 1]?.team === 'demon')
  const alive = Array.isArray(g.playersIsAlive) && g.playersIsAlive.length ? g.playersIsAlive.map((a, i) => a === true && i !== done.executed - 1) : undefined
  return { logs: done.logs, alive }
}
