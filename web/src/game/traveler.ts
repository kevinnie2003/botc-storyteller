// 旅行者：牌就是旅行者，或者拿着镇民、爪牙这类牌（有局内身份），但挂着“是某某”（某某是旅行者）的标记
import type { GameState } from './store'
import type { GameLogEntry } from './types'
import { inForce, isMarkerTarget } from './rules'

/** 这一局能出现的旅行者名字 */
function travelerNames(s: Pick<GameState, 'travelers' | 'characters' | 'playableCharacters'>): Set<string> {
  return new Set([...s.travelers, ...s.characters, ...s.playableCharacters].filter((c) => c.team === 'traveler').map((c) => c.name))
}

/** 第 index 个座位算不算旅行者 */
export function isTravelerSeat(s: Pick<GameState, 'travelers' | 'characters' | 'playableCharacters' | 'playersAssignedCharacters' | 'playersStates'>, index: number): boolean {
  const c = s.playersAssignedCharacters[index]
  if (!c) return false
  if (c.team === 'traveler') return true
  const names = travelerNames(s)
  // 英文剧本的标记大小写不一定和角色名一样（"Is the beggar"），按小写比
  const lower = new Set([...names].map((n) => n.toLowerCase()))
  return inForce(s.playersStates[index]).some((r) => lower.has((isMarkerTarget(r.effect) ?? r.effect).trim().toLowerCase()) || (names.has(r.from) && r.effect.includes(r.from)))
}

/**
 * 一次投票之后谁还有死人票：死人投了票就用掉死人票。
 * 流放旅行者时不消耗死人票（nomineeIsTraveler）。votes 是投票的座位，超出座位数的（说书人、正负票）不管
 */
export function deathVotesAfterVote(deathVotes: boolean[], alive: boolean[], votes: number[], nomineeIsTraveler: boolean): boolean[] {
  if (nomineeIsTraveler) return deathVotes
  const next = [...deathVotes]
  for (const vote of votes) {
    if (vote < alive.length && !alive[vote]) next[vote] = false
  }
  return next
}

/**
 * 这个座位现在死了会不会没有死人票：只有旅行者因为流放（投票过半）死的才没有死人票。
 * 夜里死的、白天因为别的原因死的（比如被女巫诅咒、发起提名就死），都还有死人票
 */
export function noDeathVoteOnDeath(s: Pick<GameState, 'gameState' | 'travelers' | 'characters' | 'playableCharacters' | 'playersAssignedCharacters' | 'playersStates' | 'allLogs'>, index: number): boolean {
  return isTravelerSeat(s, index) && exiledToday(s, index)
}

/** 一次投票记录（type 5）的票数：说书人票、正票各 +1，负票 -1 */
export function voteCount(log: GameLogEntry): number {
  const chars = log.playerCharacters ?? []
  return chars.filter((c) => c !== '负').length - chars.filter((c) => c === '负').length // i18n-ignore 票的标记是数据
}

/**
 * 今天白天被流放了：现在是白天，今天有人提名流放他（type 4 的被提名者），紧接着的投票（type 5）票数过半
 * （流放看全部玩家人数，不看存活人数）
 */
export function exiledToday(s: Pick<GameState, 'gameState' | 'playersAssignedCharacters' | 'allLogs'>, index: number): boolean {
  if (s.gameState !== 2) return false
  const logs = s.allLogs
  let start = -1
  for (let i = logs.length - 1; i >= 0; i--) if (logs[i].type === 10) { start = i; break }
  if (start < 0) return false
  const needed = Math.ceil(s.playersAssignedCharacters.length / 2)
  for (let i = start + 1; i < logs.length; i++) {
    const l = logs[i]
    if (l.type !== 4 || (l.playerNumbers ?? [])[1] !== index + 1) continue
    const vote = logs.slice(i + 1).find((x) => x.type === 5 || x.type === 4)
    if (vote?.type === 5 && voteCount(vote) >= needed) return true
  }
  return false
}
