// 存档导出导入的文件格式和合并规则（纯函数，测试在 backupFile.test.ts；读写浏览器存储在 backup.ts）。
// 换网址（比如搬到自己的域名）时，浏览器里的存档不会跟过去，要在旧网址导出、新网址导入。
import type { GameSaveData } from './types'
import { t } from '../i18n'

export const BACKUP_APP = 'botc-storyteller'
export const BACKUP_VERSION = 1

/** 存档列表里的一条（和 persistence.ts 的 ArchiveRecord 一样） */
export interface BackupGame { data: GameSaveData; savedAt: number }

export interface BackupFile {
  app: typeof BACKUP_APP
  version: number
  exportedAt: number
  /** 存档列表：[gameID, 存档] */
  games: [string, BackupGame][]
  /** AI 复盘的内容：[gameID, 复盘]。复盘图不导出，打开复盘时会重新画 */
  recaps: [string, unknown][]
  /** “继续上一局”的那一局，和它的计时 */
  lastGame: GameSaveData | null
  timer: unknown
  /** 设置和 AI 设置（localStorage 里原样的字符串）。不含 API Key */
  prefs: Record<string, string>
}

/** 要导出的 localStorage 键：设置、AI 的提供商、模型、接口地址。API Key 不导出，换网址后要重新填 */
export function isExportedPref(key: string): boolean {
  if (key.startsWith('ai.apiKey.') || key === 'ai.lastBadReply') return false
  return key.startsWith('settings.') || key.startsWith('ai.model.') || key.startsWith('ai.baseURL.')
    || ['ai.providerID', 'hideTeamColors', 'tutorial.seen', 'timer.countdownSeconds'].includes(key)
}

/** 读导入的文件；不是说书人的存档文件就报错，错误信息直接给用户看 */
export function parseBackup(text: string): BackupFile {
  let v: unknown
  try { v = JSON.parse(text) } catch { throw new Error(t('这不是说书人导出的存档文件。')) }
  const b = v as Partial<BackupFile> | null
  if (!b || b.app !== BACKUP_APP || !Array.isArray(b.games)) throw new Error(t('这不是说书人导出的存档文件。'))
  if (typeof b.version !== 'number' || b.version > BACKUP_VERSION) throw new Error(t('这个存档文件是新版本导出的，请先刷新页面更新到最新版再导入。'))
  const games = b.games.filter((g): g is [string, BackupGame] =>
    Array.isArray(g) && typeof g[0] === 'string' && !!g[1] && typeof g[1].savedAt === 'number' && !!g[1].data && Array.isArray(g[1].data.playersAssignedCharacters))
  const recaps = (Array.isArray(b.recaps) ? b.recaps : []).filter((r): r is [string, unknown] => Array.isArray(r) && typeof r[0] === 'string')
  const prefs: Record<string, string> = {}
  for (const [k, val] of Object.entries(b.prefs ?? {})) if (isExportedPref(k) && typeof val === 'string') prefs[k] = val
  const lastGame = b.lastGame && Array.isArray(b.lastGame.playersAssignedCharacters) ? b.lastGame : null
  return { app: BACKUP_APP, version: b.version, exportedAt: Number(b.exportedAt) || 0, games, recaps, lastGame, timer: b.timer ?? null, prefs }
}

export interface MergePlan {
  /** 要写进存档列表的（本机没有的，或者文件里的更新） */
  games: [string, BackupGame][]
  /** 要写进去的复盘（本机没有的） */
  recaps: [string, unknown][]
  /** 本机没有“继续上一局”时，用文件里的 */
  lastGame: GameSaveData | null
  /** 文件里有、但本机的更新所以没导入的局数 */
  keptLocal: number
}

/**
 * 导入时怎么合并：同一局两边都有，保留保存时间更新的那份；复盘只补本机没有的；
 * 本机已经有“继续上一局”就不动它（免得盖掉正在进行的一局）
 */
export function planMerge(
  backup: Pick<BackupFile, 'games' | 'recaps' | 'lastGame'>,
  local: { savedAt: Map<string, number>; recapIDs: Set<string>; hasLastGame: boolean },
): MergePlan {
  const games = backup.games.filter(([id, g]) => !local.savedAt.has(id) || g.savedAt > (local.savedAt.get(id) ?? 0))
  return {
    games,
    recaps: backup.recaps.filter(([id]) => !local.recapIDs.has(id)),
    lastGame: local.hasLastGame ? null : backup.lastGame,
    keptLocal: backup.games.length - games.length,
  }
}

/** 导出的文件名：说书人存档-2026-12-02.json */
export function backupFileName(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return t('说书人存档-{date}.json', { date: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}` })
}
