// 整局记录里提名、投票的规则（纯函数，不用翻译），网页和中转（算战绩）都用。显示用的文字在 deaths.ts
import type { GameLogEntry } from './types'
import { isRoleName } from './roleNames'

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


/**
 * 流放要几票：全部玩家（死了的也算）的一半，看投票记录里当时一共几个人；以前的记录没写，用 players（不知道就是 1，有人投票就算）。
 * 票不够的流放不成立，那个人当天死了是别的原因
 */
export const exileNeed = (vote: GameLogEntry | undefined, players?: number): number =>
  Math.max(1, typeof vote?.players === 'number' ? Math.ceil(vote.players / 2) : players ? Math.ceil(players / 2) : 1)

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

/**
 * 白天死的人是不是提名了贞洁者、当场被处决：提名和投票要投完票才记下来，贞洁者触发了不用投票，说书人往往直接把提名的人点死，记录里就没有这次提名。
 * 往后看：下一次死亡、提名、换阶段之前，有一条来源是贞洁者、放在别人座位上的标记（贞洁者给自己挂“失去能力”），就当 who 提名了那个座位。
 * 返回贞洁者的座位号，认不出是 null
 */
export function virginAfter(logs: readonly GameLogEntry[], i: number, who: number): number | null {
  for (let k = i + 1; k < logs.length && k <= i + 6; k++) {
    const x = logs[k]
    if (x.type === 4 || x.type === 6 || x.type === 9 || x.type === 10 || x.type === 11 || x.type === 12) break
    if (x.type === 1 && x.messager > 0 && x.messager !== who && isRoleName(String(x.source ?? ''), '贞洁者')) return x.messager // i18n-ignore
  }
  return null
}
