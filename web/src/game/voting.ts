// 今天的提名和投票：从整局记录里现算（提名 type 4 后面紧跟着投票 type 5），不另外存，刷新、换设备接着带都还在。纯函数，测试在 voting.test.ts
import { executionOf, isExile, voteCount, STORYTELLER_SEAT } from './deathRules'
import type { GameLogEntry } from './types'

/**
 * 正在进行的一次提名：提名者、被提名者（从 0 开始，21 是说书人，-1 是还没选）、投了票的人（座位和 21 说书人票），
 * 额外加了几票、减了几票（海猫王这类一次能加十几票，2026-12-11 改成数字），at 是选好被提名者的时刻。以前的草稿把加票写成 22～24、减票 25～27，一个一票
 */
export interface VoteDraft { from: number; to: number; votes: number[]; plus?: number; minus?: number; at?: number }
export const noDraft: VoteDraft = { from: -1, to: -1, votes: [] }

/** 加了几票、减了几票（连同以前写在 votes 里的） */
export const draftExtra = (d: VoteDraft) => ({
  plus: (d.plus ?? 0) + d.votes.filter((v) => v >= 22 && v < 25).length,
  minus: (d.minus ?? 0) + d.votes.filter((v) => v >= 25).length,
})
/** 座位上举手的人和说书人票各一票，再加上加票、减去减票 */
export const draftCount = (d: VoteDraft) => {
  const { plus, minus } = draftExtra(d)
  return d.votes.filter((v) => v <= 21).length + plus - minus
}

export interface DayVote {
  /** 提名、投票两条记录的编号，撤销时删掉它们 */
  ids: string[]
  /** 座位从 0 开始，21 是说书人 */
  from: number
  to: number
  exile: boolean
  votes: number
  /** 几票过半：处决看投票时活着的人数，流放看全部玩家（死活都算） */
  need: number
  /** 投了票的：座位（从 0 开始），特殊票是 21，mark 是“说”“正”“负” */
  voters: { seat: number; mark: string }[]
  /** 这次投票用掉了死人票的座位，撤销时还回去 */
  ghosts: number[]
}

export interface DayState {
  votes: DayVote[]
  /** 现在谁在处决台上（votes 里的第几个），没有是 -1 */
  block: number
  /** 要上处决台得超过的票数：台上那个人的、平票时平的那个票数，没有是 0 */
  top: number
  /** 平票的（都不处决），votes 里的第几个 */
  tied: number[]
  /** 今天最后一次处决的座位，没有是 -1 */
  executed: number
}

const index = (n: number) => (n === STORYTELLER_SEAT ? STORYTELLER_SEAT : n - 1)

/** 最后一个白天里到现在为止的提名，和处决台上是谁。aliveNow 是现在活着几个，playerCount 是全部玩家 */
export function dayState(logs: readonly GameLogEntry[], aliveNow: number, playerCount: number): DayState {
  let start = logs.length
  while (start > 0 && logs[start - 1].type !== 10) start--
  const votes: DayVote[] = []
  /** 这一轮（上一次处决之后）的提名从第几个算起 */
  let round = 0
  const executions: { seat: number; round: number }[] = []
  // 以前的记录没写投票时活着几个：从现在往回推
  const aliveAfter = (i: number) => {
    let n = aliveNow
    for (let k = i + 1; k < logs.length; k++) n += logs[k].type === 6 ? 1 : logs[k].type === 12 ? -1 : 0
    return n
  }
  for (let i = start; i < logs.length; i++) {
    const e = logs[i]
    if (e.type === 4 && logs[i + 1]?.type === 5) {
      const v = logs[i + 1]
      const exile = isExile(e)
      votes.push({
        ids: [e.id, v.id],
        from: index(e.messager), to: index((e.playerNumbers ?? [])[1] ?? STORYTELLER_SEAT), exile,
        votes: voteCount(v),
        need: Math.ceil((exile ? v.players ?? playerCount : v.alive ?? aliveAfter(i + 1)) / 2),
        voters: (v.playerNumbers ?? []).map((n, k) => ({ seat: index(n), mark: (v.playerCharacters ?? [])[k] ?? '' })),
        ghosts: v.ghosts ?? [],
      })
      i++
    } else if (e.type === 6) {
      const seat = e.messager - 1
      const today = votes.map((x) => ({ nominee: x.to, votes: x.exile ? 0 : x.votes }))
      if (executionOf(today, round, seat)) { executions.push({ seat, round }); round = votes.length }
    } else if (e.type === 12 && executions.at(-1)?.seat === e.messager - 1) {
      // 点错了又点活：这次处决不算
      round = executions.pop()!.round
    }
  }
  const able = votes.map((_, i) => i).filter((i) => i >= round && !votes[i].exile && votes[i].votes > 0 && votes[i].votes >= votes[i].need)
  const top = Math.max(0, ...able.map((i) => votes[i].votes))
  const tops = able.filter((i) => votes[i].votes === top)
  return { votes, block: tops.length === 1 ? tops[0] : -1, top, tied: tops.length > 1 ? tops : [], executed: executions.at(-1)?.seat ?? -1 }
}
