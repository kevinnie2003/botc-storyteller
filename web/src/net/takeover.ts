// 说书人换一台设备接着带房间：新设备上没有原来那台记着的东西（哪些私信、回复已经记进记录，发过什么角色），
// 从存档的记录和房间里的消息对出来。纯函数，测试在 takeover.test.ts
import type { GameLogEntry } from '../game/types'
import type { RoomMessage, Whisper } from './protocol'

/** 一条记录只对一条消息：同一个人两晚都选了 4号，记录里只有一条，后面那条就是还没记的（以前两条都当成记过了） */
function matcher(logs: GameLogEntry[]) {
  const left = logs.filter((l) => l.type === 3)
  return (hit: (l: GameLogEntry) => boolean): boolean => {
    const i = left.findIndex(hit)
    if (i < 0) return false
    left.splice(i, 1)
    return true
  }
}

/** 存档里已经记过的私信的编号（这些不再弹、不再记一遍） */
export function loggedWhispers(logs: GameLogEntry[], whispers: Whisper[], text: (w: Whisper) => string): string[] {
  const logged = matcher(logs)
  return whispers.filter((w) => logged((l) => l.messager === w.seat + 1 && l.message === text(w))).map((w) => w.id)
}

/** 玩家已经回了、存档里也记过的消息；剩下回了没记的是原来那台设备最后没来得及存的，要补记 */
export function loggedResponses(logs: GameLogEntry[], messages: RoomMessage[], text: (m: RoomMessage) => string): RoomMessage[] {
  const logged = matcher(logs)
  return messages.filter((m) => {
    if (m.kind === 'ask' ? m.reply === undefined : !m.picks) return true
    // 选人的文字带昵称、会翻译，选的座位一样也算
    const picks = m.picks?.length && !m.skipped ? m.picks.map((p) => p + 1).join() : ''
    return logged((l) => l.messager === m.seat + 1 && (l.message === text(m) || (picks !== '' && l.playerNumbers?.join() === picks)))
  })
}

/**
 * 每个座位发角色时的真实角色（换了角色要提醒重新发）：发的就是现在这张牌，或者记录里写着另发了一张（wasOther），算没变；
 * 不然按发的那张算，会提醒说书人看一眼
 */
export function dealtFrom(messages: RoomMessage[], names: string[], wasOther: (seat: number, sent: string, actual: string) => boolean): Record<number, string> {
  const out: Record<number, string> = {}
  for (const m of messages) {
    const actual = names[m.seat]
    if (m.kind !== 'role' || m.cancelled || !m.role || !actual) continue
    out[m.seat] = m.role.name === actual || wasOther(m.seat, m.role.name, actual) ? actual : m.role.name
  }
  return out
}
