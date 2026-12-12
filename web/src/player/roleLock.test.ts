import { describe, expect, it } from 'vitest'
import type { TimerInfo } from '../net/protocol'
import { nextLock, notesReset } from './roleLock'

const SETUP = '配版'
const T = 1_800_000_000_000
const room = (phase: string, gameStart?: number, code = 'ABCD') => ({
  code, phase, ended: null, timer: gameStart === undefined ? null : ({ gameStart } as TimerInfo),
})

describe('开始游戏时自动锁一次身份', () => {
  it('配版时不锁，开始游戏锁上', () => {
    expect(nextLock('', room(SETUP), SETUP)).toBeNull()
    expect(nextLock('', room('第一夜', T), SETUP)).toEqual({ mark: `ABCD ${T}`, lock: true })
  })
  it('锁过了就不再管：玩家解开、刷新、说书人重连差几秒都不会又锁上', () => {
    expect(nextLock(`ABCD ${T}`, room('第2夜', T), SETUP)).toBeNull()
    expect(nextLock(`ABCD ${T}`, room('第2夜', T + 8000), SETUP)).toBeNull()
  })
  it('回到配版清掉，下一局再锁', () => {
    expect(nextLock(`ABCD ${T}`, room(SETUP), SETUP)).toEqual({ mark: '', lock: false })
  })
  it('配版时手机没开着，下一局开始了也认得出；换了房间也锁', () => {
    expect(nextLock(`ABCD ${T}`, room('第一夜', T + 3_600_000), SETUP)?.lock).toBe(true)
    expect(nextLock(`ABCD ${T}`, room('第一夜', T, 'WXYZ'), SETUP)?.lock).toBe(true)
  })
  it('计时还没同步过来先等着，游戏结束了不锁', () => {
    expect(nextLock('', room('第一夜'), SETUP)).toBeNull()
    expect(nextLock('', { ...room('第1天', T), ended: { winner: 0 } as never }, SETUP)).toBeNull()
  })
})

describe('每局开始清空笔记', () => {
  it('新的一局开始时清，同一局不清，结束后不清', () => {
    expect(notesReset('', room('第一夜', T), SETUP)).toEqual({ mark: `ABCD ${T}`, clear: true })
    expect(notesReset(`ABCD ${T}`, room('第2夜', T + 8000), SETUP)).toEqual({ clear: false })
    expect(notesReset(`ABCD ${T}`, { ...room('第1天', T + 3_600_000), ended: { winner: 0 } as never }, SETUP)).toEqual({ clear: false })
    expect(notesReset(`ABCD ${T}`, room(SETUP), SETUP)).toEqual({ mark: '', clear: false })
    expect(notesReset(`ABCD ${T}`, room('第一夜', T + 3_600_000), SETUP).clear).toBe(true)
  })
  it('第一次记（以前就有的笔记）不清', () => {
    expect(notesReset(null, room('第2夜', T), SETUP)).toEqual({ mark: `ABCD ${T}`, clear: false })
    expect(notesReset(null, room(SETUP), SETUP)).toEqual({ mark: '', clear: false })
    expect(notesReset(null, room('第一夜'), SETUP)).toEqual({ clear: false })
    expect(notesReset(null, room(''), SETUP)).toEqual({ clear: false })
    expect(notesReset(`ABCD ${T}`, room(''), SETUP)).toEqual({ clear: false })
  })
})
