// 存档导出导入：读写浏览器里的存档列表、AI 复盘、“继续上一局”和设置。文件格式和合并规则在 backupFile.ts
import { entries, setMany } from 'idb-keyval'
import { BACKUP_APP, BACKUP_VERSION, isExportedPref, planMerge, type BackupFile, type BackupGame } from './backupFile'
import { forgetDeleted } from './deletedGames'
import { archiveDB, loadLastGame, recapDB, saveLastGame, type ArchiveRecord } from './persistence'

const TIMER_KEY = 'TimerState'

function localKeys(): string[] {
  try { return Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) ?? '') } catch { return [] }
}

/** 把这台设备上的存档打包成一个文件的内容 */
export async function makeBackup(): Promise<BackupFile> {
  const games = (await entries<string, BackupGame>(archiveDB)).filter(([, g]) => g && g.data)
  // 复盘图是 Blob，不导出（打开复盘时会按复盘内容重新画）
  const recaps = (await entries<string, unknown>(recapDB)).filter(([id, v]) => !id.endsWith('.png') && !(v instanceof Blob))
  const prefs: Record<string, string> = {}
  for (const k of localKeys()) {
    if (!isExportedPref(k)) continue
    const v = localStorage.getItem(k)
    if (v !== null) prefs[k] = v
  }
  let timer: unknown = null
  try { timer = JSON.parse(localStorage.getItem(TIMER_KEY) ?? 'null') } catch { timer = null }
  return { app: BACKUP_APP, version: BACKUP_VERSION, exportedAt: Date.now(), games, recaps, lastGame: loadLastGame(), timer, prefs }
}

export interface RestoreResult {
  games: number
  recaps: number
  keptLocal: number
  lastGame: boolean
}

/** 导入：存档、复盘按 planMerge 合并，设置换成文件里的 */
export async function restoreBackup(b: BackupFile): Promise<RestoreResult> {
  const localGames = await entries<string, BackupGame>(archiveDB)
  const localRecaps = await entries<string, unknown>(recapDB)
  const plan = planMerge(b, {
    savedAt: new Map(localGames.map(([id, g]) => [id, g?.savedAt ?? 0])),
    recapIDs: new Set(localRecaps.map(([id]) => id)),
    hasLastGame: loadLastGame() !== null,
  })
  // 标上“刚导入”：删掉过的局从文件里找回来，云端还记着删掉了，不标的话下次同步又跟着删
  if (plan.games.length) await setMany(plan.games.map(([id, g]) => [id, { ...g, imported: true } satisfies ArchiveRecord] as [string, ArchiveRecord]), archiveDB)
  for (const [id] of plan.games) forgetDeleted(id)
  if (plan.recaps.length) await setMany(plan.recaps, recapDB)
  if (plan.lastGame) {
    saveLastGame(plan.lastGame)
    if (b.timer) try { localStorage.setItem(TIMER_KEY, JSON.stringify(b.timer)) } catch { /* 存不了就算了 */ }
  }
  for (const [k, v] of Object.entries(b.prefs)) {
    try { localStorage.setItem(k, v) } catch { /* 存不了就算了 */ }
  }
  return { games: plan.games.length, recaps: plan.recaps.length, keptLocal: plan.keptLocal, lastGame: !!plan.lastGame }
}
