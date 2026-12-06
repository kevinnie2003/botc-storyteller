// 从整局记录里看出谁是被处决、被流放死的，以及投票写成文字。整局记录、复盘时间线和给 AI 的记录文字共用
import type { GameLogEntry } from './types'
import { t } from '../i18n'

export { STORYTELLER_SEAT, executionOf, isExile, voteCount } from './deathRules'
import { STORYTELLER_SEAT, executionOf, isExile, voteCount } from './deathRules'

// 这两个值是数据（拿来比较），显示时用 deathKindText 翻译
export type DeathKind = '被处决' | '被流放' // i18n-ignore 数据值

/** 显示用的文字 */
export const deathKindText = (k: DeathKind): string => t(k)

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
 * 哪些死亡记录是被处决、被流放（按记录 id）：白天死的人如果是当天（上一次处决之后）得票最多的被提名者，就是被处决；
 * 被提名的是旅行者就是被流放。白天因为别的原因死的（比如被女巫诅咒后发起提名）、夜里死的都不算
 */
export function deathKinds(logs: GameLogEntry[]): Map<string, DeathKind> {
  const kinds = new Map<string, DeathKind>()
  let isDay = false
  let today: { nominee: number; votes: number; traveler: boolean }[] = []
  /** 上一次处决之后的提名从 today 的第几项起（屠夫一天处决两次） */
  let from = 0
  for (const e of logs) {
    switch (e.type) {
      case 9: case 11: isDay = false; today = []; from = 0; break
      case 10: isDay = true; today = []; from = 0; break
      case 4: today.push({ nominee: (e.playerNumbers ?? [])[1] ?? STORYTELLER_SEAT, votes: 0, traveler: isExile(e) }); break
      case 5: { const last = today.at(-1); if (last) last.votes = voteCount(e); break }
      case 6: {
        const hit = isDay ? executionOf(today, from, e.messager) : undefined
        if (!hit) break
        kinds.set(e.id, hit.traveler ? '被流放' : '被处决') // i18n-ignore 数据值
        from = today.length
        break
      }
    }
  }
  return kinds
}
