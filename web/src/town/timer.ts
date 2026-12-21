// 计时器的状态：游戏时长、白天/夜晚时长、计时器。放在组件外面，
// 1. 手机和大屏布局来回切换时不会清零
// 2. 三叉戟联机要把它同步到玩家手机上（net/host.ts）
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
  /** 说书人点了结束游戏的时刻（0 是还没结束）：之后游戏时长、白天/夜晚时长、计时器都停在这一刻 */
  endedAt: 0,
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

type SavedGame = Parameters<typeof timesFromSave>[0] & { gameID: string }

/**
 * 本机存的计时是不是旧的：中途换到别的设备带过，再换回来时，存档里已经换过白天黑夜，本机还停在离开时的那个阶段。
 * 阶段对不上，或者存档里最后一次入夜、天亮比本机记的晚（差几秒是写记录和换计时的先后），就不能接着用
 */
function outdated(saved: Partial<typeof timerState>, s: SavedGame): boolean {
  if (s.gameState < 1 || s.gameWinner) return false
  if (saved.phaseState !== s.gameState) return true
  const start = (s.gameState === 2 ? saved.dayTimeStart : saved.nightTimeStart) ?? 0
  const last = s.allLogs.reduce((m, l) => (l.type === 9 || l.type === 10 || l.type === 11 ? Math.max(m, l.timestamp || 0) : m), 0)
  return last > start + 5000
}

/** 这一局之前存过计时：读回来，返回 true；没存过、存的是旧的返回 false */
export function restoreTimer(game: SavedGame): boolean {
  const { gameID } = game
  try {
    const saved = JSON.parse(localStorage.getItem(SAVE_KEY) ?? 'null') as Partial<typeof timerState> | null
    if (!saved || saved.gameID !== gameID || !gameID) return false
    // 以前打开结束了的旧存档时，开始时间记成了打开的那一刻、比结束还晚（时长全是 0）：不要这份，按存档里的时间重算
    if (saved.endedAt && (saved.gameStartTime ?? 0) > saved.endedAt) return false
    if (outdated(saved, game)) return false
    Object.assign(timerState, { endedAt: 0 }, saved)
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

/** 算时长用的“现在”：游戏结束了就是结束那一刻，不再往上走 */
export const timerClock = (now = Date.now()) => timerState.endedAt || now

/**
 * 读进来的一局本机没存过计时（换了设备、打开以前的存档）：按存档里开始游戏的时刻、最后一次换白天黑夜的记录接着算。
 * 没结束、开始了超过 12 小时的（比如昨天没玩完的）就从现在算，免得时长写着几十个小时
 */
export function timesFromSave(s: { gameState: number; startedAt: number; endedAt: number; gameWinner: string; allLogs: { type: number; timestamp: number }[] }, now = Date.now()) {
  const ok = (v: number) => v > 1e12 && v <= now
  const end = s.gameWinner && ok(s.endedAt) ? s.endedAt : 0
  const start = ok(s.startedAt) && (end || now - s.startedAt < 12 * 3600_000) ? s.startedAt : 0
  if (!start) return { gameStart: now, phaseStart: now, end }
  const phase = s.allLogs.reduce((m, l) => ((l.type === 9 || l.type === 10 || l.type === 11) && ok(l.timestamp) && l.timestamp >= start ? Math.max(m, l.timestamp) : m), 0)
  return { gameStart: start, phaseStart: phase || start, end }
}

/** 游戏结束：所有计时停在这一刻（计时器在走就暂停，倒计时不超过总时长） */
export function stopTimersAtEnd(at = Date.now(), countdown = 0) {
  if (timerState.endedAt) return
  const elapsed = timerElapsedNow(at)
  timerState.previousTimerElapsed = countdown > 0 ? Math.min(elapsed, countdown) : elapsed
  timerState.timerStopped = true
  timerState.endedAt = at
  bumpTimer()
}

/** 开始、暂停计时器 */
export function toggleTimer(at = Date.now()) {
  if (timerState.timerStopped) {
    timerState.timerTimeStart = at
    timerState.timerStopped = false
  } else {
    timerState.previousTimerElapsed = timerElapsedNow(at)
    timerState.timerStopped = true
  }
  bumpTimer()
}

/** 计时器归零。run：归零后马上开始走（选了倒计时就直接开始） */
export function resetTimer(run = false, at = Date.now()) {
  timerState.previousTimerElapsed = 0
  timerState.timerTimeStart = at
  timerState.timerStopped = !run
  bumpTimer()
}

/** 入夜、天亮：这个阶段的时长从现在算，计时器停下归零。刷新后读档时阶段没变就什么都不做，返回 false */
export function phaseChanged(gameState: number, at = Date.now()): boolean {
  if (timerState.phaseState === gameState) return false
  timerState.phaseState = gameState
  if (gameState === 1) timerState.gameStartTime = at
  if (gameState === 1 || gameState === 3) timerState.nightTimeStart = at
  if (gameState === 2) timerState.dayTimeStart = at
  timerState.timerStopped = true
  timerState.previousTimerElapsed = 0
  bumpTimer()
  return true
}

/**
 * 打开一局（或者页面刷新后接着这一局）：同一局什么都不做；本机存过这一局的计时就读回来；
 * 都没有就按存档里开始、结束的时刻算。读进来的已经结束了的局，计时停在结束那一刻
 */
export function adoptGame(s: SavedGame, countdown: number, now = Date.now()) {
  if (timerState.gameID === s.gameID) return
  if (!restoreTimer(s)) {
    const { gameStart, phaseStart } = timesFromSave(s, now)
    Object.assign(timerState, {
      gameID: s.gameID, endedAt: 0, phaseState: s.gameState, timerStopped: true, previousTimerElapsed: 0,
      gameStartTime: s.gameState !== 0 ? gameStart : timerState.gameStartTime,
    })
    if (s.gameState === 1 || s.gameState === 3) timerState.nightTimeStart = phaseStart
    if (s.gameState === 2) timerState.dayTimeStart = phaseStart
  }
  if (s.gameWinner && !timerState.endedAt) {
    const last = s.endedAt || s.allLogs.reduce((m, l) => Math.max(m, l.timestamp || 0), 0)
    stopTimersAtEnd(last || now, countdown)
  }
  bumpTimer()
}
