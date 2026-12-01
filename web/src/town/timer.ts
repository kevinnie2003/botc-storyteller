// 计时器的状态：游戏时长、白天/夜晚时长、计时器。放在组件外面，
// 1. 手机和大屏布局来回切换时不会清零
// 2. 说书人联机要把它同步到玩家手机上（net/host.ts）
import { create } from 'zustand'

export const timerState = {
  /** 这些时间属于哪一局；换了一局才重新开始算 */
  gameID: '',
  gameStartTime: Date.now(),
  dayTimeStart: Date.now(),
  nightTimeStart: Date.now(),
  timerTimeStart: Date.now(),
  previousTimerElapsed: 0,
  timerStopped: true,
  /** 白天/夜晚时长算的是哪个阶段（gameState）；刷新后读档时阶段没变，就不重新开始算 */
  phaseState: -1,
}

/**
 * 计时存在本机：说书人切到别的程序、页面被刷新后点“继续游戏”，接着原来的时间算，不从零开始。
 * 只认同一局（gameID 一样）
 */
const SAVE_KEY = 'TimerState'

function saveTimer() {
  if (!timerState.gameID) return
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(timerState)) } catch { /* 存不了就算了 */ }
}

/** 这一局之前存过计时：读回来，返回 true；没存过返回 false */
export function restoreTimer(gameID: string): boolean {
  try {
    const saved = JSON.parse(localStorage.getItem(SAVE_KEY) ?? 'null') as Partial<typeof timerState> | null
    if (!saved || saved.gameID !== gameID || !gameID) return false
    Object.assign(timerState, saved)
    return true
  } catch { return false }
}

/** 计时器有变化（开始、暂停、归零、换白天黑夜）时加一，用来通知别人；顺便存到本机 */
export const useTimerVersion = create(() => ({ v: 0 }))
export const bumpTimer = () => {
  saveTimer()
  useTimerVersion.setState((s) => ({ v: s.v + 1 }))
}

/** 计时器现在走了几秒 */
export function timerElapsedNow(at = Date.now()): number {
  const t = timerState
  return t.timerStopped ? t.previousTimerElapsed : t.previousTimerElapsed + Math.ceil((at - t.timerTimeStart) / 1000)
}
