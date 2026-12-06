// 存档列表的顺序：结束了的局按结束时间排，重新打开旧存档不会跑到最上面。npm test
import { describe, expect, it } from 'vitest'
import { archiveOrder, gameEndedAt } from './persistence'
import type { GameLogEntry, GameSaveData } from './types'

const log = (p: Partial<GameLogEntry>) => ({ id: 'x', message: '', messager: 0, source: '', type: 0, characterName: '', logText: '', timestamp: 0, ...p }) as GameLogEntry
const game = (winner: string, allLogs: GameLogEntry[]) => ({ winner, allLogs }) as unknown as GameSaveData
const END = 1_796_543_406_612

describe('结束时间', () => {
  it('按最后一条“游戏结束”记录，之后的记录不算', () => {
    const g = game('good', [log({ timestamp: END - 5000 }), log({ source: 'end', messager: 21, type: 3, timestamp: END }), log({ timestamp: END + 9e6 })])
    expect(gameEndedAt(g)).toBe(END)
  })
  it('以前的记录没写 source，按说书人发的“游戏结束：”认', () => {
    expect(gameEndedAt(game('evil', [log({ messager: 21, type: 3, message: '游戏结束：邪恶阵营胜利', timestamp: END })]))).toBe(END)
    expect(gameEndedAt(game('evil', [log({ messager: 21, type: 3, message: 'Game over: Evil wins', timestamp: END })]))).toBe(END)
  })
  it('没结束、找不到结束记录是 0（按保存时间排）', () => {
    expect(gameEndedAt(game('', [log({ source: 'end', timestamp: END })]))).toBe(0)
    expect(gameEndedAt(game('good', [log({ timestamp: END })]))).toBe(0)
  })
  it('结束了的旧存档重新打开又存了一次，排在后来结束的局后面', () => {
    const old = { savedAt: END + 1e8, endedAt: END }
    const newer = { savedAt: END + 5e7, endedAt: END + 4e7 }
    const playing = { savedAt: END + 2e7, endedAt: 0 }
    expect([old, playing, newer].sort((a, b) => archiveOrder(b) - archiveOrder(a))).toEqual([newer, playing, old])
  })
})
