// 结算页、结算图上写这局几点开始、几点结束、玩了多久（时刻来自存档的 startedAt / endedAt，见 game/persistence 的 gameStartedAt、gameEndedAt）
import { isEnglish, locale, t } from '../i18n'

/** 12月8日 */
export const dayText = (ms: number) => new Date(ms).toLocaleDateString(locale, { month: isEnglish ? 'short' : 'long', day: 'numeric' })

/** 20:05 */
export const clockText = (ms: number) => new Date(ms).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', hour12: false })

/** 玩了几小时几分钟（四舍五入到分钟） */
export function lengthParts(ms: number): { h: number; m: number } {
  const total = Math.max(0, Math.round(ms / 60000))
  return { h: Math.floor(total / 60), m: total % 60 }
}

/** 2 小时 26 分钟；不到一小时只写分钟 */
export function lengthText(ms: number): string {
  const { h, m } = lengthParts(ms)
  return h > 0 ? t('{h} 小时 {m} 分钟', { h, m }) : t('{n} 分钟', { n: m })
}

/** 两个时刻是不是同一天（跨了零点的局，结束时间也写上日期） */
export const sameDay = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString()

/** 聊天里像微信那样，隔了这么久的两条消息中间写一个时间 */
const CHAT_GAP = 5 * 60_000

/** 每条消息上面要不要写时间：第一条、和上一条隔了 5 分钟以上的写 */
export const chatStamps = (times: readonly number[]): boolean[] => times.map((at, i) => i === 0 || at - times[i - 1] >= CHAT_GAP)

/** 私信列表、群聊列表每行右边的时间：今天写“20:05”，昨天写“昨天”，更早的写日期（像微信的聊天列表） */
export function listTimeText(ms: number, now = Date.now()): string {
  if (sameDay(ms, now)) return clockText(ms)
  if (sameDay(ms, now - 86_400_000)) return t('昨天')
  return dayText(ms)
}

/** 聊天里的时间：今天写“20:05”，昨天写“昨天 20:05”，更早的写日期 */
export function chatTimeText(ms: number, now = Date.now()): string {
  if (sameDay(ms, now)) return clockText(ms)
  if (sameDay(ms, now - 86_400_000)) return t('昨天 {time}', { time: clockText(ms) })
  return `${dayText(ms)} ${clockText(ms)}`
}
