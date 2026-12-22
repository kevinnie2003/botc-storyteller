// 从整局记录里看出谁是被处决、被流放死的，以及投票写成文字。整局记录、复盘时间线和给 AI 的记录文字共用
import type { GameLogEntry } from './types'
import type { PublicDeath } from '../net/protocol'
import { t } from '../i18n'

export { STORYTELLER_SEAT, executionOf, isExile, voteCount } from './deathRules'
import { STORYTELLER_SEAT, executionOf, exileNeed, isExile, virginAfter, voteCount } from './deathRules'
import { dropMisclicks } from './tidyLogs'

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
  // 加票、减票一票一条（海猫王一次十几票），合成一项
  const extra = (mark: string) => n.filter((num, i) => num >= STORYTELLER_SEAT && c[i] === mark).length
  const plus = extra('正'), minus = extra('负') // i18n-ignore 票的标记是数据
  const list = [
    ...n.flatMap((num, i) => (num >= STORYTELLER_SEAT && (c[i] === '正' || c[i] === '负') ? [] : [voterText(num, c[i] ?? '')])), // i18n-ignore 同上
    ...(plus === 1 ? [voterText(STORYTELLER_SEAT, '正')] : plus ? [t('额外的 {n} 票', { n: plus })] : []), // i18n-ignore 同上
    ...(minus === 1 ? [voterText(STORYTELLER_SEAT, '负')] : minus ? [t('{n} 张负票', { n: minus })] : []), // i18n-ignore 同上
  ].join(t('、'))
  return t('投票：{list}（共 {n} 票）', { list: list || t('没有人投'), n: voteCount(e) })
}

/**
 * 哪些死亡记录是被处决、被流放（按记录 id）：白天死的人如果是当天（上一次处决之后）得票最多的被提名者，就是被处决；
 * 被提名的是旅行者就是被流放（流放的票不和处决的票比，流放了也不影响后面的处决，和 voting.ts、战绩一样）。白天因为别的原因死的（比如被女巫诅咒后发起提名）、夜里死的都不算。
 * 提名贞洁者当场死的是被处决（记录里没有那次提名，见 deathRules 的 virginAfter）
 */
export function deathKinds(all: GameLogEntry[]): Map<string, DeathKind> {
  const logs = dropMisclicks(all)
  const kinds = new Map<string, DeathKind>()
  let isDay = false
  let today: { nominee: number; votes: number; traveler: boolean; need: number }[] = []
  /** 刚提名、还没记票 */
  let open = false
  /** 上一次处决之后的提名从 today 的第几项起（屠夫一天处决两次） */
  let from = 0
  for (const [i, e] of logs.entries()) {
    switch (e.type) {
      case 9: case 11: isDay = false; today = []; from = 0; open = false; break
      case 10: isDay = true; today = []; from = 0; open = false; break
      case 4: today.push({ nominee: (e.playerNumbers ?? [])[1] ?? STORYTELLER_SEAT, votes: 0, traveler: isExile(e), need: 1 }); open = true; break
      case 5: { const last = today.at(-1); if (last) { last.votes = voteCount(e); last.need = exileNeed(e) } open = false; break }
      case 6: {
        if (!isDay) break
        if (today.some((x) => x.traveler && x.nominee === e.messager && x.votes >= x.need)) { kinds.set(e.id, '被流放'); break } // i18n-ignore 数据值
        if (!executionOf(today.map((x) => (x.traveler ? { ...x, votes: 0 } : x)), from, e.messager) && (open || !virginAfter(logs, i, e.messager))) break
        kinds.set(e.id, '被处决') // i18n-ignore 数据值
        from = today.length
        break
      }
    }
  }
  return kinds
}

/** 天亮后多久之内（还没人提名）记下的死亡算前一晚的：说书人天亮后才在魔典上点死昨晚死的人 */
const DAWN_MS = 3 * 60_000

/**
 * 给玩家看的死亡（PublicDeath）：现在死着的每个座位，最后一次死是被处决、被流放还是别的，第几夜或第几天死的。
 * 处决的判断用 deathKinds；天亮后马上记下的（还没人提名、DAWN_MS 之内）算前一晚的
 */
export function publicDeaths(all: GameLogEntry[], alive: boolean[]): PublicDeath[] {
  const logs = dropMisclicks(all)
  const kinds = deathKinds(logs)
  const last = new Map<number, PublicDeath>()
  let night = 0, day = 0, isDay = false, dayStart = 0, nominated = false
  for (const e of logs) {
    switch (e.type) {
      case 9: case 11: night += 1; isDay = false; break
      case 10: day += 1; isDay = true; dayStart = e.timestamp; nominated = false; break
      case 4: nominated = true; break
      case 6: {
        const seat = e.messager - 1
        const kind = kinds.get(e.id)
        const cause = kind === '被处决' ? 'executed' : kind === '被流放' ? 'exiled' : 'died' // i18n-ignore 数据值
        const dawn = isDay && !kind && !nominated && e.timestamp - dayStart < DAWN_MS
        last.set(seat, isDay && !dawn ? { seat, cause, night: false, n: day } : { seat, cause, night: true, n: night })
        break
      }
      case 12: last.delete(e.messager - 1); break
    }
  }
  return alive.flatMap((a, i) => (a === false ? [last.get(i) ?? { seat: i, cause: 'died' as const }] : []))
}
