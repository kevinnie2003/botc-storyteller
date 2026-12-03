// 从整局记录里看出谁是被处决、被流放死的，以及投票写成文字。整局记录、复盘时间线和给 AI 的记录文字共用
import type { GameLogEntry } from './types'
import { t } from '../i18n'

/** 记录里说书人用的座位号（座位最多 20 个，所以用 21） */
export const STORYTELLER_SEAT = 21
/** 记录里阵营的数字：4 是旅行者 */
const TRAVELER_TEAM = 4

// 这两个值是数据（拿来比较），显示时用 deathKindText 翻译
export type DeathKind = '被处决' | '被流放' // i18n-ignore 数据值

/** 显示用的文字 */
export const deathKindText = (k: DeathKind): string => t(k)

/** 这次提名（type 4）是不是流放旅行者：新记录看 exile（包括挂“是学徒”这类标记的），以前的记录只能看被提名者的牌是不是旅行者 */
export function isExile(e: GameLogEntry): boolean {
  return e.exile === true || (e.playerTeams ?? [])[1] === TRAVELER_TEAM
}

/** 一次投票的票数：负票减一，其余（玩家、说书人票、额外的票）每项加一 */
export function voteCount(e: GameLogEntry): number {
  const chars = e.playerCharacters ?? []
  return chars.filter((c) => c !== '负').length - chars.filter((c) => c === '负').length // i18n-ignore 票的标记是数据
}

/** 投票里的一项：座位号是投票的玩家；21 号是说书人那几种特殊票（“说”说书人票、“正”加票、“负”负票） */
function voterText(num: number, character: string): string {
  if (num < STORYTELLER_SEAT) return `${t('{n}号', { n: num })} ${character}`
  if (character === '负') return t('负票') // i18n-ignore 左边比较的是数据
  if (character === '正') return t('额外的一票') // i18n-ignore 同上
  return t('说书人')
}

/** 一次投票写成文字：“投票：3号 贵族、5号 公主（共 2 票）” */
export function voteText(e: GameLogEntry): string {
  const n = e.playerNumbers ?? []
  const c = e.playerCharacters ?? []
  const list = n.map((num, i) => voterText(num, c[i] ?? '')).join(t('、'))
  return t('投票：{list}（共 {n} 票）', { list: list || t('没有人投'), n: voteCount(e) })
}

/**
 * 哪些死亡记录是被处决、被流放（按记录 id）：白天死的人如果是当天得票最多的被提名者，就是被处决；
 * 被提名的是旅行者就是被流放。白天因为别的原因死的（比如被女巫诅咒后发起提名）、夜里死的都不算
 */
export function deathKinds(logs: GameLogEntry[]): Map<string, DeathKind> {
  const kinds = new Map<string, DeathKind>()
  let isDay = false
  let today: { nominee: number; votes: number; traveler: boolean }[] = []
  for (const e of logs) {
    switch (e.type) {
      case 9: case 11: isDay = false; today = []; break
      case 10: isDay = true; today = []; break
      case 4: today.push({ nominee: (e.playerNumbers ?? [])[1] ?? STORYTELLER_SEAT, votes: 0, traveler: isExile(e) }); break
      case 5: { const last = today.at(-1); if (last) last.votes = voteCount(e); break }
      case 6: {
        if (!isDay || !today.length) break
        const top = Math.max(...today.map((x) => x.votes))
        const hit = today.find((x) => x.nominee === e.messager && x.votes === top && top > 0)
        if (hit) kinds.set(e.id, hit.traveler ? '被流放' : '被处决') // i18n-ignore 数据值
        break
      }
    }
  }
  return kinds
}
