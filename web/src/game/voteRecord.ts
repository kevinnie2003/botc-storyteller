// 投完票记下这次提名：一条提名（type 4）、一条投票（type 5），和投票后谁还有死人票。
// 记录的格式是存档、复盘、战绩都在读的数据，不能改：
// 座位号从 1 开始，说书人记 21；加票、减票一票一个，号码 21，角色写“正”“负”；说书人自己投的那票写“说”
import type { Character, GameLogEntry } from './types'
import { team2Int } from './loadScript'
import { makeLog } from './log'
import { deathVotesAfterVote } from './traveler'
import { draftExtra, type VoteDraft } from './voting'

const ST = 21

export interface VoteInput {
  draft: VoteDraft
  characters: Character[]
  playerCount: number
  aliveCount: number
  alive: boolean[]
  deathVotes: boolean[]
  /** 被提名的是旅行者：记成流放，死人投票不用掉死人票 */
  exile: boolean
  /** 记录里说书人的名字（照写记录时的界面语言） */
  storytellerName: string
}

export function recordVote(v: VoteInput): { logs: GameLogEntry[]; deathVotes: boolean[] } {
  const { draft, characters: chars, playerCount: pc } = v
  const { plus, minus } = draftExtra(draft)
  // 22、25 是加票、减票在记录里的号码（数的时候都当 21）
  const votes = [...draft.votes.filter((x) => x <= ST), ...Array<number>(plus).fill(22), ...Array<number>(minus).fill(25)]
  const seat = (i: number) => (i < pc ? i + 1 : ST)
  const team = (i: number) => (i < pc ? team2Int(chars[i]?.team ?? '') : 5)
  const name = (i: number) => (i < pc ? chars[i]?.name ?? '' : v.storytellerName)
  const mark = (i: number) => (i < pc ? name(i) : i === ST ? '说' : i < 25 ? '正' : '负') // i18n-ignore 票的标记是数据
  const deathVotes = deathVotesAfterVote(v.deathVotes, v.alive, votes, v.exile)
  const { from, to } = draft
  const nominate = makeLog({
    message: '', messager: seat(from), source: '', type: 4, characterName: name(from),
    playerNumbers: [seat(from), seat(to)], playerCharacters: [name(from), name(to)], playerTeams: [team(from), team(to)], exile: v.exile, at: draft.at,
  })
  const ballot = makeLog({
    message: '', messager: seat(from), source: '', type: 5, characterName: name(from),
    playerNumbers: votes.map(seat), playerCharacters: votes.map(mark), playerTeams: votes.map(team),
    alive: v.aliveCount, players: pc,
    ghosts: deathVotes.flatMap((has, i) => (v.deathVotes[i] && !has ? [i] : [])),
  })
  return { logs: [nominate, ballot], deathVotes }
}
