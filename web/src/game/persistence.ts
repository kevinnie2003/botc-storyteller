// 存档：对应 iPad 版 StoryTellerView.saveGame / GameArchive.swift / ReviewStore
// “继续上一局”的最近存档放 localStorage（键名同 iPad 的 SavedGameState），存档列表和复盘放 IndexedDB
import { createStore, del, entries, get, set } from 'idb-keyval'
import type { GameSaveData } from './types'
import { useGame, type GameState } from './store'
import { uuid } from './uuid'
import { dayState, noDraft } from './voting'
import { defaultInfoOrder, setInfoOrder } from './nightOrder'
import { withNewFabled } from './loadScript'

export const archiveDB = createStore('storytellerplus', 'archive')
export const recapDB = createStore('storytellerplus-recap', 'recap')

/** 存档有变化（存了一局、删了一局、存了复盘）：登录了账号的话，云端同步要跟着动（见 cloudSync.ts） */
export type ArchiveEvent = { kind: 'saved' | 'deleted' | 'recap'; id: string }
const archiveListeners = new Set<(e: ArchiveEvent) => void>()
export function onArchiveEvent(fn: (e: ArchiveEvent) => void): () => void {
  archiveListeners.add(fn)
  return () => { archiveListeners.delete(fn) }
}
const emit = (e: ArchiveEvent) => archiveListeners.forEach((fn) => fn(e))

export function makeSaveData(s: GameState = useGame.getState()): GameSaveData {
  return {
    playName: s.playName,
    playAuthor: s.playAuthor,
    gameState: s.gameState,
    characters: s.characters,
    playersAssignedCharacters: s.playersAssignedCharacters,
    playersIsAlive: s.playersIsAlive,
    playersHasDeathVote: s.playersHasDeathVote,
    aliveCount: s.aliveCount,
    playableCharacters: s.playableCharacters,
    travelers: s.travelers,
    fabled: s.fabled,
    notPresentedGoodCharacters: s.notPresentedGoodCharacters,
    jinxList: s.jinxList,
    infoOrder: s.infoOrder,
    allReminders: s.allReminders,
    playersStates: s.playersStates,
    currentSelectedPlayerID: s.currentSelectedPlayerID,
    selectNewCharacter: s.selectNewCharacter,
    currentSelectedPlayerIDForReminder: s.currentSelectedPlayerIDForReminder,
    selectNewReminder: s.selectNewReminder,
    selectedReminderIndex: s.selectedReminderIndex,
    allLogs: s.allLogs,
    firstNightOrder: s.firstNightOrder,
    currentlyAwakePlayerIndex: s.currentlyAwakePlayerIndex,
    selectedFabledCharacters: s.selectedFabledCharacters,
    globalStates: s.globalStates,
    gameID: s.gameID,
    winner: s.gameWinner,
    ...(s.gameState === 2 && !s.gameWinner && s.voteDraft.from >= 0 ? { voteDraft: s.voteDraft } : {}),
    ...(s.startedAt ? { startedAt: s.startedAt } : {}),
    ...(s.endedAt && s.gameWinner ? { endedAt: s.endedAt } : {}),
    ...(s.endSummary ? { endSummary: s.endSummary } : {}),
  }
}

/** 把存档放回小镇 */
export function applySaveData(d: GameSaveData) {
  const draft = d.gameState === 2 ? d.voteDraft ?? noDraft : noDraft
  const voted = d.gameState === 2 && dayState(d.allLogs, d.aliveCount, d.playersAssignedCharacters.length).votes.length > 0
  const infoOrder = d.infoOrder ?? defaultInfoOrder(d.playableCharacters)
  setInfoOrder(infoOrder)
  const { characters, allReminders } = withNewFabled(d.characters, d.allReminders)
  useGame.getState().set({
    playName: d.playName,
    playAuthor: d.playAuthor,
    gameState: d.gameState,
    characters,
    playersAssignedCharacters: d.playersAssignedCharacters,
    playersIsAlive: d.playersIsAlive,
    playersHasDeathVote: d.playersHasDeathVote,
    playerCount: d.playersAssignedCharacters.length,
    aliveCount: d.aliveCount,
    playableCharacters: d.playableCharacters,
    travelers: d.travelers,
    fabled: d.fabled,
    notPresentedGoodCharacters: d.notPresentedGoodCharacters,
    jinxList: d.jinxList,
    infoOrder,
    allReminders,
    playersStates: d.playersStates,
    currentSelectedPlayerID: d.currentSelectedPlayerID,
    selectNewCharacter: false,
    currentSelectedPlayerIDForReminder: d.currentSelectedPlayerIDForReminder,
    selectNewReminder: false,
    selectedReminderIndex: d.selectedReminderIndex,
    allLogs: d.allLogs,
    firstNightOrder: d.firstNightOrder,
    currentlyAwakePlayerIndex: d.currentlyAwakePlayerIndex,
    selectedFabledCharacters: d.selectedFabledCharacters,
    globalStates: d.globalStates,
    gameID: d.gameID || uuid(),
    gameWinner: d.winner ?? '',
    // 白天的提名投票接着来：选到一半、投到一半的停在那一步，已经有人被提名过就停在“处决”
    voteDraft: draft,
    nominationPhase: draft.from >= 0 && draft.to < 0 ? 1 : 0,
    votingPhase: draft.to >= 0 ? 1 : draft.from >= 0 || !voted ? 0 : 2,
    startedAt: gameStartedAt(d),
    endedAt: gameEndedAt(d),
    endSummary: d.endSummary,
  })
}

/** 开始游戏之后，或者每个座位都分到了角色，就存进存档列表 */
export function shouldArchive(d: GameSaveData): boolean {
  if (d.gameState !== 0) return true
  const seats = d.playersAssignedCharacters
  return seats.length > 0 && seats.every((c) => c.name !== '')
}

export function loadLastGame(): GameSaveData | null {
  try {
    const raw = localStorage.getItem('SavedGameState')
    return raw ? (JSON.parse(raw) as GameSaveData) : null
  } catch {
    return null
  }
}

export function saveLastGame(d: GameSaveData) {
  try { localStorage.setItem('SavedGameState', JSON.stringify(d)) } catch { /* 空间满了就算了 */ }
}

export interface ArchiveRecord { data: GameSaveData; savedAt: number }

export interface ArchiveEntry {
  id: string
  playName: string
  playerCount: number
  aliveCount: number
  alive: boolean[]
  dayCount: number
  gameState: number
  savedAt: number
  /** 结束了的局是点“结束游戏”的时间，存档列表按它排（重新打开旧存档又存了一次，也不会跑到最上面）；没结束是 0 */
  endedAt: number
  /** 点过“结束游戏”的话是胜利方：good / evil */
  winner: string
}

/** 像个时刻的数字（毫秒）：iPad 版的旧存档有的记录时间是 0 或者秒 */
const isTime = (v: unknown): v is number => typeof v === 'number' && v > 1e12

/** 这一局点“开始游戏”的时刻：存档里记了就用；以前的存档按“游戏开始”“第一夜”那条记录的时间。还没开始是 0 */
export function gameStartedAt(d: GameSaveData): number {
  if (isTime(d.startedAt)) return d.startedAt
  if (d.gameState === 0) return 0
  const log = (d.allLogs ?? []).find((l) => l.type === 8 || l.type === 9)
  return log && isTime(log.timestamp) ? log.timestamp : 0
}

/** 点“结束游戏”的时间：找最后一条“游戏结束”记录（以前的记录没写 source，按说书人发的“游戏结束：”认）。没结束、找不到是 0 */
export function gameEndedAt(d: GameSaveData): number {
  if (d.winner !== 'good' && d.winner !== 'evil') return 0
  if (isTime(d.endedAt)) return d.endedAt
  const logs = d.allLogs ?? []
  for (let i = logs.length - 1; i >= 0; i--) {
    const l = logs[i]
    if (l.source === 'end' || (l.messager === 21 && l.type === 3 && /^(游戏结束：|Game over: )/.test(l.message))) { // i18n-ignore 认旧存档里的记录
      return l.timestamp > 1e12 ? l.timestamp : 0
    }
  }
  return 0
}

/** 存档列表的顺序：结束了的按结束时间，没结束的按最后保存的时间，新的在前 */
export const archiveOrder = (e: { savedAt: number; endedAt: number }) => e.endedAt || e.savedAt

export async function archiveSave(d: GameSaveData, unchanged = false) {
  if (!d.gameID || !shouldArchive(d)) return
  if (unchanged && await get(d.gameID, archiveDB)) return
  await set(d.gameID, { data: d, savedAt: Date.now() } satisfies ArchiveRecord, archiveDB)
  emit({ kind: 'saved', id: d.gameID })
}

export async function archiveLoad(id: string): Promise<GameSaveData | null> {
  const r = await get<ArchiveRecord>(id, archiveDB)
  return r?.data ?? null
}

export async function archiveDelete(id: string) {
  await archiveDeleteLocal(id)
  emit({ kind: 'deleted', id })
}

/** 只删这台设备上的（云端同步时，别的设备删掉的局用这个跟着删） */
export async function archiveDeleteLocal(id: string) {
  await del(id, archiveDB)
  await del(id, recapDB)
  await del(`${id}.png`, recapDB)
  await del(`${id}.v2.png`, recapDB)
  await del(`${id}.v3.png`, recapDB)
  await del(`${id}.v4.png`, recapDB)
}

export async function archiveList(): Promise<ArchiveEntry[]> {
  const all = await entries<string, ArchiveRecord>(archiveDB)
  return all
    .map(([id, r]) => ({
      id,
      playName: r.data.playName,
      playerCount: r.data.playersAssignedCharacters.length,
      aliveCount: r.data.aliveCount,
      alive: r.data.playersIsAlive,
      dayCount: r.data.allLogs.filter((l) => l.type === 10).length,
      gameState: r.data.gameState,
      savedAt: r.savedAt,
      endedAt: gameEndedAt(r.data),
      winner: r.data.winner ?? '',
    }))
    .sort((a, b) => archiveOrder(b) - archiveOrder(a))
}

/** 现在这一局：存“继续上一局”，够条件的再进存档列表。演示小镇不存 */
export async function saveGame(): Promise<void> {
  const s = useGame.getState()
  if (s.gameID === 'demo') return
  const d = makeSaveData(s)
  saveLastGame(d)
  const text = JSON.stringify(d)
  const unchanged = text === savedText
  savedText = text
  await archiveSave(d, unchanged)
}

/**
 * 上次存下、载入的内容：没变过就不重新存一遍，保存时间也不变。
 * 不然同一局在两台设备上开着时，放着没动的那台每分钟存一次，云端同步会当它是更新的，盖掉正在带的那台
 */
let savedText = ''
export function markLoaded() { savedText = JSON.stringify(makeSaveData()) }

// 复盘：AI 生成的复盘内容和画好的复盘图
export async function recapLoad<T>(id: string): Promise<T | null> { return (await get<T>(id, recapDB)) ?? null }
export async function recapSave(id: string, recap: unknown) { await set(id, recap, recapDB); emit({ kind: 'recap', id }) }
// 复盘图的键名带版本号：之前在 Safari 上存下的旧图可能没画上图标（v1 = `${id}.png`），换个键名让它们重画一次
// v3：座位上挂着“是酒鬼”的改成显示酒鬼，以前画的图重画一次；v4：联机局座位下面加了昵称
const posterKey = (id: string) => `${id}.v4.png`
export async function recapPosterLoad(id: string): Promise<Blob | null> { return (await get<Blob>(posterKey(id), recapDB)) ?? null }
export async function recapPosterSave(id: string, png: Blob) { await set(posterKey(id), png, recapDB); await del(`${id}.png`, recapDB); await del(`${id}.v2.png`, recapDB); await del(`${id}.v3.png`, recapDB) }
export async function recapPosterDelete(id: string) { await del(posterKey(id), recapDB); await del(`${id}.png`, recapDB); await del(`${id}.v2.png`, recapDB); await del(`${id}.v3.png`, recapDB) }
