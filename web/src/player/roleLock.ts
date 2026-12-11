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
