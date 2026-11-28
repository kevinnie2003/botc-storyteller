// 旅行者：牌就是旅行者，或者拿着镇民、爪牙这类牌（有局内身份），但挂着“是某某”（某某是旅行者）的标记
import type { GameState } from './store'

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
  return (s.playersStates[index] ?? []).some((r) => names.has(r.effect.replace(/^是/, '')) || (names.has(r.from) && r.effect.includes(r.from)))
}

/** 今天白天被流放过（今天的提名记录里被提名的是他） */
export function exiledToday(s: Pick<GameState, 'allLogs'>, index: number): boolean {
  let start = 0
  for (let i = s.allLogs.length - 1; i >= 0; i--) if (s.allLogs[i].type === 10) { start = i; break }
  return s.allLogs.slice(start).some((l) => l.type === 4 && (l.playerNumbers ?? [])[1] === index + 1)
}
