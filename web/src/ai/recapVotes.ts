// AI 复盘长图上的提名和票数：从整局记录里算，不用 AI 写的（会数错）。纯函数，测试在 recap.test.ts
import { executionOf, isExile, STORYTELLER_SEAT, virginAfter, voteCount } from '../game/deathRules'
import type { GameLogEntry } from '../game/types'

export interface RecapVote {
  /** 几号，说书人是 21 */
  from: number
  to: number
  exile: boolean
  votes: number
  /** 几票过半 */
  need: number
  /** 投了票的座位（几号） */
  voters: number[]
  /** 座位以外的票（说书人票、加票、减票）合起来几票 */
  extra: number
  /** 投票时已经死了的座位（几号） */
  dead: number[]
  /** 结果：被处决、被流放、票不够、票够了但没死（平票、被超过、有保护） */
  end: 'executed' | 'exiled' | 'short' | 'alive'
  /** 提名了贞洁者，提名的人当场被处决，没有投票 */
  virgin?: true
  /** 被提名的人当场死亡，没有投票（敲钟人这类） */
  instant?: true
  /** 票够了没死的原因：有人票更高、平票。都不是就是有保护这类，不写原因 */
  lost?: 'beaten' | 'tie'
}

/** 每个白天的提名（第 0 项是第 1 天）。logs 先用 tidyGame 整理过（点错的死亡、最后没点的处决），认法和战绩时间线（net/timeline.ts）一样。aliveNow 是整局结束时活着几个，players 是一共几个座位 */
export function votesByDay(logs: readonly GameLogEntry[], aliveNow: number, players: number): RecapVote[][] {
  const days: RecapVote[][] = []
  const dead = new Set<number>()
  // 以前的记录没写投票时活着几个：从结束时往回推
  const aliveAt = (i: number) => {
    let n = aliveNow
    for (let k = i + 1; k < logs.length; k++) n += logs[k].type === 6 ? 1 : logs[k].type === 12 ? -1 : 0
    return n
  }
  /** 上一次处决之后的提名从今天的第几个起 */
  let from = 0, isDay = false
  /** 同一轮（上一次处决之后）里票够了没死的：是票被超过，还是平票 */
  const settle = (round: readonly RecapVote[]) => {
    const enough = round.filter((x) => !x.exile && (x.end === 'alive' || x.end === 'executed') && !x.virgin && !x.instant)
    const top = Math.max(0, ...enough.map((x) => x.votes)), tie = enough.filter((x) => x.votes === top).length > 1
    for (const x of enough) if (x.end === 'alive' && (x.votes < top || tie)) x.lost = x.votes < top ? 'beaten' : 'tie'
  }
  /** 天黑、记录完：处决了已经死的人（比如涡流在场时交差）不会有死亡记录，得票最多的只有他、票数过半就算 */
  const closeDay = () => {
    const round = isDay ? days[days.length - 1].slice(from).filter((x) => !x.exile) : []
    const top = Math.max(0, ...round.map((x) => x.votes))
    const tops = round.filter((x) => x.votes === top)
    if (tops.length === 1 && tops[0].end === 'alive' && tops[0].dead.includes(tops[0].to)) tops[0].end = 'executed'
    settle(round)
  }
  logs.forEach((e, i) => {
    const today = days[days.length - 1]
    if (e.type === 10) { closeDay(); days.push([]); from = 0; isDay = true }
    else if (e.type === 9 || e.type === 11) { closeDay(); isDay = false }
    else if (e.type === 12) dead.delete(e.messager)
    else if (e.type === 4 && isDay && logs[i + 1]?.type === 5) {
      const v = logs[i + 1], exile = isExile(e), votes = voteCount(v)
      const voters = [...new Set((v.playerNumbers ?? []).filter((n) => n < STORYTELLER_SEAT))].sort((a, b) => a - b)
      const need = Math.ceil((exile ? v.players ?? players : v.alive ?? aliveAt(i + 1)) / 2)
      today.push({
        from: (e.playerNumbers ?? [])[0] ?? e.messager, to: (e.playerNumbers ?? [])[1] ?? STORYTELLER_SEAT, exile, votes, need,
        voters, extra: votes - voters.length, dead: [...dead].sort((a, b) => a - b), end: votes > 0 && votes >= need ? 'alive' : 'short',
      })
    } else if (e.type === 4 && isDay) {
      // 没有投票的提名：被提名的人接着就死了（敲钟人当场被处决）才画，别的没有结果可写
      const to = (e.playerNumbers ?? [])[1], next = logs.slice(i + 1).find((x) => x.type === 4 || x.type === 6 || x.type === 9 || x.type === 10 || x.type === 11)
      if (to && next?.type === 6 && next.messager === to) today.push({ from: (e.playerNumbers ?? [])[0] ?? e.messager, to, exile: false, votes: 0, need: 0, voters: [], extra: 0, dead: [...dead].sort((a, b) => a - b), end: 'alive', instant: true })
    } else if (e.type === 6) {
      if (isDay) {
        const gone = today.find((x) => x.exile && x.to === e.messager && x.end === 'alive')
        const hit = gone ?? executionOf(today.map((x, k) => ({ nominee: x.to, votes: x.exile ? 0 : x.votes, k })), from, e.messager)
        if (gone) gone.end = 'exiled'
        else if (hit) { today[(hit as { k: number }).k].end = 'executed'; settle(today.slice(from)); from = today.length }
        else {
          const virgin = virginAfter(logs, i, e.messager)
          if (virgin) { today.push({ from: e.messager, to: virgin, exile: false, votes: 0, need: 0, voters: [], extra: 0, dead: [...dead].sort((a, b) => a - b), end: 'executed', virgin: true }); from = today.length }
        }
      }
      dead.add(e.messager)
    }
  })
  closeDay()
  return days
}

/** 这一局有几夜（第一夜、之后的每一夜） */
export const nightsOf = (logs: readonly GameLogEntry[]): number => logs.filter((e) => e.type === 9 || e.type === 11).length
