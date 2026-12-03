// 战绩里的“个人表现”、AI 复盘里的 MVP、说书人带的局的摘要（纯函数，不用翻译）。
// 中转记战绩、同步存档时用它算好存下（relay/src/index.ts、accounts.ts），网页只负责显示。测试在 relay/test/account.test.ts 和 playMetrics.test.ts
import type { GameLogEntry } from '../game/types'
import { STORYTELLER_SEAT, voteCount } from '../game/deathRules'
import type { HostedGame, SeatPerf, SeatRole } from './protocol'

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : {})
const logsOf = (game: unknown): GameLogEntry[] => {
  const l = obj(game).allLogs
  return Array.isArray(l) ? l.filter((e): e is GameLogEntry => !!e && typeof e === 'object' && typeof (e as Obj).type === 'number') : []
}
const nums = (v: unknown): number[] => (Array.isArray(v) ? v.filter((n): n is number => typeof n === 'number') : [])

/** 记录的时间戳：现在是毫秒，iPad 版导进来的可能是秒 */
const ms = (ts: unknown) => (typeof ts === 'number' && ts > 0 ? (ts < 1e11 ? ts * 1000 : ts) : 0)

/** 一局多少分钟：第一条到最后一条记录（精简过的复盘没有时间戳，就没有） */
export function gameMinutes(game: unknown): number | undefined {
  const logs = logsOf(game)
  const first = ms(logs[0]?.timestamp), last = ms(logs.at(-1)?.timestamp)
  const m = Math.round((last - first) / 60000)
  return first && last && m > 0 && m < 24 * 60 ? m : undefined
}

/** 几天、几夜 */
function dayNight(logs: GameLogEntry[]) {
  return { days: logs.filter((e) => e.type === 10).length, nights: logs.filter((e) => e.type === 9 || e.type === 11).length }
}

/** 个人表现算法的版本：加了新的项就加一，以前记的战绩读的时候从存下的复盘重算（relay/src/accounts.ts 的 plays） */
export const PERF_VERSION = 2
/** 说书人带局摘要的版本，同上（accounts.ts 的 hosted） */
export const HOSTED_VERSION = 2

/** 记录里的角色类型编号（loadScript.ts 的 team2Int）：3 是恶魔 */
const DEMON = 3
/** 挂上的标记是不是“善良”“邪恶”（英文 Good / Evil） */
const alignment = (text: unknown): 'good' | 'evil' | null => {
  const s = typeof text === 'string' ? text.trim().toLowerCase() : ''
  return s === '善良' || s === 'good' ? 'good' : s === '邪恶' || s === 'evil' ? 'evil' : null // i18n-ignore
}

/** 游戏结束时还活着几个人（存档里的 playersIsAlive） */
function aliveAtEnd(game: unknown): number | undefined {
  const alive = obj(game).playersIsAlive
  return Array.isArray(alive) && alive.length ? alive.filter((x) => x === true).length : undefined
}

/**
 * 一个座位（seat 从 0 开始）这一局的表现。记录里的座位号从 1 开始。
 * 处决的判断和 game/deathRules、deaths.ts 的 deathKinds 一样：白天死的人是当天得票最多的被提名者就是被处决（流放也算）。
 * 阵营按游戏结束时算（roles 的 evil）；角色变化看开局以后的“获得角色”记录，阵营变化看开局以后挂上的“善良”“邪恶”标记
 */
export function seatPerf(game: unknown, seat: number, roles?: SeatRole[]): SeatPerf {
  const logs = logsOf(game)
  const me = seat + 1
  const cards = obj(game).playersAssignedCharacters
  const seats = Math.max(Array.isArray(cards) ? cards.length : 0, roles?.length ?? 0)
  const isDemon = (n: number) => {
    const team = roles?.[n - 1]?.team ?? (Array.isArray(cards) ? obj(cards[n - 1]).team : undefined)
    return team === 'demon'
  }
  const evilOf = (n: number) => roles?.[n - 1]?.evil
  const p: SeatPerf = { nominations: 0, nominated: 0, votes: 0, votedOut: 0, votedDemon: 0, ...dayNight(logs), v: PERF_VERSION }
  const bump = (k: 'revived' | 'deadVotes' | 'deadVoteDemon' | 'selfVote' | 'keyVote' | 'votedTeammate' | 'roleChanges') => { p[k] = (p[k] ?? 0) + 1 }
  let isDay = false, day = 0, night = 0, started = false
  let today: { nominee: number; votes: number; voters: number[]; dead: number[]; need: number }[] = []
  const dead = new Set<number>()
  // 开局时每个座位的角色类型（记录里开局前的“获得角色”）
  const startTeam = new Map<number, number>()
  let othersBecameDemon = false
  for (const e of logs) {
    switch (e.type) {
      case 8: started = true; break
      case 9: case 11: started = true; isDay = false; night += 1; today = []; break
      case 10: started = true; isDay = true; day += 1; today = []; break
      case 0: {
        const team = nums(e.playerTeams)[0]
        if (!started) { startTeam.set(e.messager, team); break }
        if (e.messager === me) {
          bump('roleChanges')
          if (team === DEMON && startTeam.get(me) !== DEMON) p.becameDemon = true
        } else if (team === DEMON) othersBecameDemon = true
        break
      }
      case 1: {
        const side = started && e.messager === me ? alignment(e.message) : null
        if (side) p.turned = side
        break
      }
      case 4: {
        const [by, nominee] = nums(e.playerNumbers)
        if (by === me) p.nominations += 1
        if (nominee === me) p.nominated += 1
        // 处决要的票数：活人的一半（向上取整）
        today.push({ nominee: nominee ?? STORYTELLER_SEAT, votes: 0, voters: [], dead: [], need: Math.ceil(Math.max(0, seats - dead.size) / 2) })
        break
      }
      case 5: {
        const last = today.at(-1)
        if (!last) break
        last.votes = voteCount(e)
        last.voters = nums(e.playerNumbers).filter((n) => n < STORYTELLER_SEAT)
        last.dead = last.voters.filter((n) => dead.has(n))
        if (last.voters.includes(me)) {
          p.votes += 1
          if (dead.has(me)) bump('deadVotes')
        }
        break
      }
      case 6: {
        const who = e.messager
        let executed = false
        if (isDay && today.length) {
          const top = Math.max(...today.map((x) => x.votes))
          const hit = today.find((x) => x.nominee === who && x.votes === top && top > 0)
          if (hit) {
            executed = true
            if (hit.voters.includes(me)) {
              p.votedOut += 1
              if (isDemon(who)) {
                p.votedDemon += 1
                if (hit.dead.includes(me)) bump('deadVoteDemon')
              }
              if (who === me) bump('selfVote')
              if (seats && hit.votes === hit.need) bump('keyVote')
              const mine = evilOf(me), theirs = evilOf(who)
              if (who !== me && mine !== undefined && mine === theirs) bump('votedTeammate')
            }
          }
        }
        if (who === me) {
          p.death = executed ? 'executed' : isDay ? 'day' : 'night'
          p.deathDay = isDay ? day : night
        }
        dead.add(who)
        break
      }
      case 12:
        dead.delete(e.messager)
        if (e.messager === me) { delete p.death; delete p.deathDay; bump('revived') }
        break
    }
  }
  if (startTeam.get(me) === DEMON && othersBecameDemon) p.passedDemon = true
  const end = aliveAtEnd(game)
  if (end !== undefined) p.aliveEnd = end
  const minutes = gameMinutes(game)
  if (minutes) p.minutes = minutes
  return p
}

/** “2号 占卜师”“#2 Fortune Teller”“Seat 2” 里的座位号（从 1 开始），认不出是 0 */
export function seatInText(text: unknown): number {
  if (typeof text !== 'string') return 0
  const m = /(\d{1,2})\s*号/.exec(text) ?? /#\s*(\d{1,2})/.exec(text) ?? /\b(?:seat|player)\s*(\d{1,2})\b/i.exec(text) ?? /^\s*(\d{1,2})\b/.exec(text) // i18n-ignore
  return m ? Number(m[1]) : 0
}

/** AI 复盘里这个座位（从 0 开始）当了什么 MVP：win 胜方、lose 败方、mvp 旧版只有一个 MVP */
export function mvpOf(recap: unknown, seat: number): ('win' | 'lose' | 'mvp')[] {
  const r = obj(recap)
  const out: ('win' | 'lose' | 'mvp')[] = []
  if (seatInText(r.mvpWinPlayer) === seat + 1) out.push('win')
  if (seatInText(r.mvpLosePlayer) === seat + 1) out.push('lose')
  if (!out.length && seatInText(r.mvpPlayer) === seat + 1) out.push('mvp')
  return out
}

/** 说书人带的一局的摘要：存档同步上来时算好存下，账号页的“说书人战绩”用 */
export function hostedSummary(id: string, savedAt: number, game: unknown): HostedGame | null {
  const g = obj(game)
  const seats = Array.isArray(g.playersAssignedCharacters) ? g.playersAssignedCharacters.length : 0
  if (!seats) return null
  const logs = logsOf(g)
  const winner = g.winner === 'good' || g.winner === 'evil' ? g.winner : undefined
  return {
    id, savedAt, playName: typeof g.playName === 'string' ? g.playName.slice(0, 60) : '', players: seats,
    ...(winner ? { winner } : {}), ...dayNight(logs), ...(gameMinutes(g) ? { minutes: gameMinutes(g) } : {}),
    ...(aliveAtEnd(g) !== undefined ? { aliveEnd: aliveAtEnd(g) } : {}), v: HOSTED_VERSION,
  }
}
