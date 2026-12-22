// 群聊的文字存进这一局（GameSaveData.groupChats，2026-12-21 用户要的）：房间一天没人用就删了，不存的话复盘时看不到群里说过什么。
// 只给说书人自己（复盘页的“群聊”）和说书人的 AI 复盘看，整段的不发给玩家（太长，复盘里会写到、引一两句）：发给玩家、记进战绩的一律先去掉（withoutGroups，中转 setFinal 再挡一次）。
// 纯函数，中转、测试也能用。从房间收下来的地方是 online/groupKeep.ts
import type { GroupInfo, GroupMessage } from '../net/protocol'
import type { GameLogEntry } from './types'

/**
 * 房间发来的群并进已经存下的：按消息编号认，不重复；说书人解散了的群、房间里挤掉的旧消息都留着。
 * 成员只加不减（中途移出去的人也看过前面的话）。until 是结束游戏的时刻，之后闲聊的不要。没有新的就原样返回
 */
export function mergeGroups(kept: GroupInfo[], groups: readonly GroupInfo[], until = Infinity): GroupInfo[] {
  let out = kept
  for (const g of groups) {
    const had = out.find((x) => x.id === g.id)
    const ids = new Set(had?.messages.map((m) => m.id))
    const fresh = g.messages.filter((m) => m.at <= until && !ids.has(m.id))
    if (!fresh.length) continue
    const next: GroupInfo = {
      id: g.id, name: g.name,
      seats: [...new Set([...(had?.seats ?? []), ...g.seats])].sort((a, b) => a - b),
      messages: [...(had?.messages ?? []), ...fresh].sort((a, b) => a.at - b.at),
    }
    out = had ? out.map((x) => (x === had ? next : x)) : [...out, next]
  }
  return out
}

/** 某个时刻是第几夜、第几天（按整局记录里的时间）；开始游戏以前是空 */
export function phaseAt(logs: readonly GameLogEntry[], at: number): string {
  let night = 0, day = 0, now = ''
  for (const e of logs) {
    if (e.type !== 9 && e.type !== 10 && e.type !== 11) continue
    if (e.timestamp > at) break
    if (e.type === 10) now = `第${++day}天` // i18n-ignore 数据，界面用 phaseText
    else { night = e.type === 9 ? 1 : night + 1; now = `第${night}夜` } // i18n-ignore 数据
  }
  return now
}

export interface GroupLine extends GroupMessage { phase: string; seats: number[] }

/** 几个群的消息排成一条线，标上是第几夜、第几天 */
export const groupLines = (groups: readonly GroupInfo[], logs: readonly GameLogEntry[]): GroupLine[] =>
  groups.flatMap((g) => g.messages.map((m) => ({ ...m, phase: phaseAt(logs, m.at), seats: g.seats }))).sort((a, b) => a.at - b.at)

/** 发给玩家以前去掉群聊 */
export function withoutGroups<T>(game: T): T {
  if (!game || typeof game !== 'object' || !('groupChats' in game)) return game
  const { groupChats: _, ...rest } = game
  return rest as T
}
