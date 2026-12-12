// 入夜、天亮的确认框里多给的一个选项：处决台上还活着的人、挂着“死亡”标签还活着的人。
// 只是提醒，点不点由说书人定（茶艺师、和平主义者、僧侣、士兵这类情况下不死）
import type { GameLogEntry, Reminder } from './types'
import { dayState } from './voting'
import { STORYTELLER_SEAT } from './deathRules'

/** 处决台上还活着、今天还没处决的座位（从 0 数），没有是 -1 */
export function waitingExecution(logs: readonly GameLogEntry[], alive: readonly boolean[], aliveCount: number): number {
  const d = dayState(logs, aliveCount, alive.length)
  if (d.block < 0) return -1
  const seat = d.votes[d.block].to
  if (seat === STORYTELLER_SEAT || seat >= alive.length || !alive[seat]) return -1
  return seat
}

/** 夜里放的“死亡”标签（恶魔杀人这类）：中文、英文剧本的写法 */
export const isDeathTag = (r: Reminder) => !r.isReversed && (r.effect === '死亡' || r.effect === 'Dead') // i18n-ignore 标签名是剧本数据

/** 挂着“死亡”标签、还活着的座位（从 0 数） */
export function markedDead(states: readonly Reminder[][], alive: readonly boolean[]): number[] {
  return alive.flatMap((a, i) => (a && (states[i] ?? []).some(isDeathTag) ? [i] : []))
}

/** 天亮时点死的座位，身上的“死亡”标签用完了，移除（倒置的、别的标签不动） */
export function withoutDeathTags(states: readonly Reminder[][], seats: readonly number[]): Reminder[][] {
  return states.map((list, i) => (seats.includes(i) ? list.filter((r) => !isDeathTag(r)) : list))
}
