// 整局记录里提名、投票的规则（纯函数，不用翻译），网页和中转（算战绩）都用。显示用的文字在 deaths.ts
import type { GameLogEntry } from './types'

/** 记录里说书人用的座位号（座位最多 20 个，所以用 21） */
export const STORYTELLER_SEAT = 21
/** 记录里阵营的数字：4 是旅行者 */
const TRAVELER_TEAM = 4

/** 这次提名（type 4）是不是流放旅行者：新记录看 exile（包括挂“是学徒”这类标记的），以前的记录只能看被提名者的牌是不是旅行者 */
export function isExile(e: GameLogEntry): boolean {
  return e.exile === true || (e.playerTeams ?? [])[1] === TRAVELER_TEAM
}

/** 一次投票的票数：负票减一，其余（玩家、说书人票、额外的票）每项加一 */
export function voteCount(e: GameLogEntry): number {
  const chars = e.playerCharacters ?? []
  return chars.filter((c) => c !== '负').length - chars.filter((c) => c === '负').length // i18n-ignore 票的标记是数据
}


/** 一天里的一次提名：被提名的人、得了几票 */
export interface DayNomination { nominee: number; votes: number }

/**
 * 白天死的人是不是被处决（流放也算）：在上一次处决之后的提名里（today 从 from 起），他是得票最多的被提名者，票数大于 0。
 * 一天处决第二个人（比如屠夫处决后再提名）时只和这之后的提名比。是的话返回那次提名，调用的人把 from 挪到 today.length
 */
export function executionOf<T extends DayNomination>(today: readonly T[], from: number, who: number): T | undefined {
  const round = today.slice(from)
  if (!round.length) return undefined
  const top = Math.max(...round.map((x) => x.votes))
  return top > 0 ? round.find((x) => x.nominee === who && x.votes === top) : undefined
}
