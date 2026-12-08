// 游戏结束后计时停下（online/endGame.ts 调 stopTimersAtEnd）
import { beforeEach, describe, expect, it } from 'vitest'
import { restoreTimer, stopTimersAtEnd, timerClock, timerElapsedNow, timerState, timesFromSave } from './timer'

describe('游戏结束后停止计时', () => {
  beforeEach(() => {
    Object.assign(timerState, { gameID: 'g1', gameStartTime: 0, dayTimeStart: 0, nightTimeStart: 0, timerTimeStart: 0, previousTimerElapsed: 0, timerStopped: true, endedAt: 0 })
  })

  it('没结束时“现在”就是现在，结束后停在结束那一刻', () => {
    expect(timerClock(5000)).toBe(5000)
    stopTimersAtEnd(3000)
    expect(timerClock(5000)).toBe(3000)
    expect(timerClock(99_000)).toBe(3000)
  })

  it('计时器在走：结束时暂停，之后不再往上加', () => {
    Object.assign(timerState, { timerStopped: false, timerTimeStart: 1000, previousTimerElapsed: 10 })
    stopTimersAtEnd(6000)
    expect(timerState.timerStopped).toBe(true)
    expect(timerElapsedNow(60_000)).toBe(15)
  })

  it('倒计时不超过总时长；再点一次结束不改时间', () => {
    Object.assign(timerState, { timerStopped: false, timerTimeStart: 0 })
    stopTimersAtEnd(200_000, 60)
    expect(timerElapsedNow()).toBe(60)
    stopTimersAtEnd(400_000, 60)
    expect(timerState.endedAt).toBe(200_000)
  })

  it('读回没有 endedAt 的旧计时：不沿用上一局的结束时刻', () => {
    timerState.endedAt = 1234
    try { localStorage.setItem('TimerState', JSON.stringify({ gameID: 'g2', gameStartTime: 0 })) } catch { return }
    expect(restoreTimer('g2')).toBe(true)
    expect(timerState.endedAt).toBe(0)
  })

  it('以前打开旧存档存下的坏计时（开始比结束还晚）不读回来', () => {
    try { localStorage.setItem('TimerState', JSON.stringify({ gameID: 'g3', gameStartTime: 9000, endedAt: 5000 })) } catch { return }
    expect(restoreTimer('g3')).toBe(false)
  })
})

describe('打开本机没存过计时的一局', () => {
  const H = 3600_000
  const now = 1_800_000_000_000
  const log = (type: number, at: number) => ({ type, timestamp: at })

  it('结束了的局：游戏时长从开始游戏算到结束游戏，阶段从最后一次换白天黑夜算', () => {
    const start = now - 30 * 24 * H
    const s = { gameState: 2, startedAt: start, endedAt: start + 2 * H, gameWinner: 'good', allLogs: [log(9, start), log(10, start + H), log(3, start + 2 * H)] }
    expect(timesFromSave(s, now)).toEqual({ gameStart: start, phaseStart: start + H, end: start + 2 * H })
  })

  it('没结束、开始了很久（昨天没玩完的）从现在算；刚开始不久的接着算', () => {
    const old = { gameState: 2, startedAt: now - 20 * H, endedAt: 0, gameWinner: '', allLogs: [log(9, now - 20 * H)] }
    expect(timesFromSave(old, now)).toEqual({ gameStart: now, phaseStart: now, end: 0 })
    const recent = { ...old, startedAt: now - H, allLogs: [log(9, now - H), log(10, now - 600_000)] }
    expect(timesFromSave(recent, now)).toEqual({ gameStart: now - H, phaseStart: now - 600_000, end: 0 })
  })

  it('旧存档没记开始时间（或者是秒）：从现在算', () => {
    const s = { gameState: 1, startedAt: 0, endedAt: 1_700_000, gameWinner: 'evil', allLogs: [log(9, 1_600_000)] }
    expect(timesFromSave(s, now)).toEqual({ gameStart: now, phaseStart: now, end: 0 })
  })
})
