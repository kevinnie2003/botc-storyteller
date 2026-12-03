// 游戏结束后计时停下（online/endGame.ts 调 stopTimersAtEnd）
import { beforeEach, describe, expect, it } from 'vitest'
import { restoreTimer, stopTimersAtEnd, timerClock, timerElapsedNow, timerState } from './timer'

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
})
