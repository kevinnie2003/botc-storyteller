// 存档导出导入的文件格式和合并规则：npm test
import { describe, expect, it } from 'vitest'
import { backupFileName, isExportedPref, parseBackup, planMerge, type BackupFile, type BackupGame } from './backupFile'
import type { GameSaveData } from './types'

const game = (id: string, playName = '暗流涌动') => ({ gameID: id, playName, playersAssignedCharacters: [], allLogs: [] }) as unknown as GameSaveData
const rec = (id: string, savedAt: number): [string, BackupGame] => [id, { data: game(id), savedAt }]
const file = (patch: Partial<BackupFile> = {}): BackupFile => ({
  app: 'botc-storyteller', version: 1, exportedAt: 1, games: [], recaps: [], lastGame: null, timer: null, prefs: {}, ...patch,
})

describe('导出哪些设置', () => {
  it('设置、AI 提供商和模型导出，API Key 不导出', () => {
    expect(isExportedPref('settings.cardsPerRow')).toBe(true)
    expect(isExportedPref('ai.providerID')).toBe(true)
    expect(isExportedPref('ai.model.deepseek')).toBe(true)
    expect(isExportedPref('ai.baseURL.openai')).toBe(true)
    expect(isExportedPref('hideTeamColors')).toBe(true)
    expect(isExportedPref('ai.apiKey.deepseek')).toBe(false)
    expect(isExportedPref('ai.lastBadReply')).toBe(false)
  })
  it('联机房间这类临时的不导出', () => {
    expect(isExportedPref('RoomHost')).toBe(false)
    expect(isExportedPref('RoomPlayer')).toBe(false)
    expect(isExportedPref('SavedGameState')).toBe(false)
  })
})

describe('读导入的文件', () => {
  it('读出存档、复盘、上一局和设置', () => {
    const b = parseBackup(JSON.stringify(file({ games: [rec('a', 5)], recaps: [['a', { title: '复盘' }]], lastGame: game('a'), prefs: { 'settings.cardsPerRow': '4' } })))
    expect(b.games.map(([id]) => id)).toEqual(['a'])
    expect(b.recaps.length).toBe(1)
    expect(b.lastGame?.gameID).toBe('a')
    expect(b.prefs).toEqual({ 'settings.cardsPerRow': '4' })
  })
  it('文件里混进 API Key 也不导入', () => {
    const b = parseBackup(JSON.stringify(file({ prefs: { 'ai.apiKey.openai': 'sk-x', 'ai.providerID': 'deepseek' } })))
    expect(b.prefs).toEqual({ 'ai.providerID': 'deepseek' })
  })
  it('不是存档文件就报错', () => {
    expect(() => parseBackup('不是 JSON')).toThrow('不是说书人导出的存档文件')
    expect(() => parseBackup(JSON.stringify({ app: 'other', games: [] }))).toThrow('不是说书人导出的存档文件')
  })
  it('新版本导出的文件要先更新', () => {
    expect(() => parseBackup(JSON.stringify(file({ version: 99 })))).toThrow('新版本')
  })
  it('坏掉的存档条目跳过', () => {
    const b = parseBackup(JSON.stringify(file({ games: [rec('a', 1), ['b', { savedAt: 1 }] as unknown as [string, BackupGame], ['c'] as unknown as [string, BackupGame]] })))
    expect(b.games.map(([id]) => id)).toEqual(['a'])
  })
})

describe('导入时怎么合并', () => {
  const local = (savedAt: [string, number][], recapIDs: string[] = [], hasLastGame = false) => ({ savedAt: new Map(savedAt), recapIDs: new Set(recapIDs), hasLastGame })

  it('本机没有的局都导入', () => {
    const plan = planMerge(file({ games: [rec('a', 1), rec('b', 2)] }), local([]))
    expect(plan.games.map(([id]) => id)).toEqual(['a', 'b'])
    expect(plan.keptLocal).toBe(0)
  })
  it('同一局两边都有，保留更新的那份', () => {
    const plan = planMerge(file({ games: [rec('a', 10), rec('b', 3)] }), local([['a', 5], ['b', 8]]))
    expect(plan.games.map(([id]) => id)).toEqual(['a'])
    expect(plan.keptLocal).toBe(1)
  })
  it('复盘只补本机没有的', () => {
    const plan = planMerge(file({ recaps: [['a', 1], ['b', 2]] }), local([], ['a']))
    expect(plan.recaps.map(([id]) => id)).toEqual(['b'])
  })
  it('本机已经有“继续上一局”就不动它', () => {
    expect(planMerge(file({ lastGame: game('x') }), local([], [], true)).lastGame).toBeNull()
    expect(planMerge(file({ lastGame: game('x') }), local([], [], false)).lastGame?.gameID).toBe('x')
  })
})

it('文件名带日期', () => {
  expect(backupFileName(new Date(2026, 11, 2))).toBe('说书人存档-2026-12-02.json')
})
