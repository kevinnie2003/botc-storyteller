// 玩家页看身份的锁：锁上以后长按也看不到自己的角色。存在本机，刷新也还锁着。
// 每局开始游戏时自动锁一次（2026-12-11 用户定的，免得夜里误按被旁边的人看到），之后玩家自己解开就不再管
import { create } from 'zustand'
import type { RoomInfo } from '../net/protocol'

const LOCK_KEY = 'RoomRoleLocked'
/** 已经给哪一局自动锁过：房间号和那一局开始的时间 */
const LOCKED_GAME_KEY = 'RoomRoleLockedGame'
const read = (key: string) => { try { return localStorage.getItem(key) } catch { return null } }
const write = (key: string, value: string) => { try { localStorage.setItem(key, value) } catch { /* 存不了就算了 */ } }

export const useRoleLock = create<{ locked: boolean }>(() => ({ locked: read(LOCK_KEY) === '1' }))

export function setRoleLocked(locked: boolean) {
  write(LOCK_KEY, locked ? '1' : '0')
  useRoleLock.setState({ locked })
}

/** 开始时间是按说书人那边走了多久倒推的，重新连上会差一点；差这么多才算另一局 */
const SAME_GAME_MS = 10 * 60_000

/**
 * 房间信息变了，要不要自动锁。返回要记下的新标记（空字符串是回到配版，等下一局），和现在要不要锁；没变化是 null。
 * setupPhase 是“配版”那个阶段名
 */
export function nextLock(mark: string, room: Pick<RoomInfo, 'code' | 'phase' | 'timer' | 'ended'>, setupPhase: string): { mark: string; lock: boolean } | null {
  if (!room.phase || room.phase === setupPhase) return mark ? { mark: '', lock: false } : null
  if (room.ended || !room.timer) return null
  const [code, start] = mark.split(' ')
  if (code === room.code && Math.abs(Number(start) - room.timer.gameStart) < SAME_GAME_MS) return null
  return { mark: `${room.code} ${Math.round(room.timer.gameStart)}`, lock: true }
}

export function autoLock(room: RoomInfo, setupPhase: string) {
  const next = nextLock(read(LOCKED_GAME_KEY) ?? '', room, setupPhase)
  if (!next) return
  write(LOCKED_GAME_KEY, next.mark)
  if (next.lock) setRoleLocked(true)
}

// 笔记（文字、座位圆盘、圆盘转到哪）也是每局开始游戏时清空（2026-12-11 用户要的，以前文字一直留着，圆盘按房间号存，沿用房间时跨局）
const NOTES_GAME_KEY = 'RoomNotesGame'
const NOTE_KEYS = ['RoomPlayerNotes', 'RoomSeatNotes', 'RoomSeatNotesTurn']
/** 清空后加一，开着的笔记页按它重新读 */
export const useNotesEpoch = create<{ epoch: number }>(() => ({ epoch: 0 }))

/**
 * 笔记要不要清：返回要记下的标记（undefined 是不用改）和要不要清。
 * saved 是 null 时是这台手机第一次记（这个功能上线前就有的笔记）：只记下现在是哪一局，不清，免得正在玩的这局的笔记丢了
 */
export function notesReset(saved: string | null, room: Pick<RoomInfo, 'code' | 'phase' | 'timer' | 'ended'>, setupPhase: string): { mark?: string; clear: boolean } {
  // 还不知道在哪个阶段（刚连上、房间信息还没到齐）：先不动，免得把标记清成配版、阶段一到就把这局的笔记清了
  if (!room.phase) return { clear: false }
  const next = nextLock(saved ?? '', room, setupPhase)
  if (saved === null) {
    if (next) return { mark: next.mark, clear: false }
    return room.phase === setupPhase ? { mark: '', clear: false } : { clear: false }
  }
  return next ? { mark: next.mark, clear: next.lock } : { clear: false }
}

export function autoClearNotes(room: RoomInfo, setupPhase: string) {
  const r = notesReset(read(NOTES_GAME_KEY), room, setupPhase)
  if (r.mark !== undefined) write(NOTES_GAME_KEY, r.mark)
  if (!r.clear) return
  for (const k of NOTE_KEYS) { try { localStorage.removeItem(k) } catch { /* 删不了就算了 */ } }
  useNotesEpoch.setState((s) => ({ epoch: s.epoch + 1 }))
}
