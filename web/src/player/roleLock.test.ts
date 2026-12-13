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
  const before = T - 60_000
  it('新的一局开始时清，同一局不清，结束后不清', () => {
    expect(notesReset('', room('第一夜', T), SETUP, before)).toEqual({ mark: `ABCD ${T}`, clear: true })
    expect(notesReset(`ABCD ${T}`, room('第2夜', T + 8000), SETUP, before)).toEqual({ clear: false })
    expect(notesReset(`ABCD ${T}`, { ...room('第1天', T + 3_600_000), ended: { winner: 0 } as never }, SETUP, before)).toEqual({ clear: false })
    expect(notesReset(`ABCD ${T}`, room(SETUP), SETUP, before)).toEqual({ mark: '', clear: false })
    expect(notesReset(`ABCD ${T}`, room('第一夜', T + 3_600_000), SETUP, before).clear).toBe(true)
  })
  it('第一次记（以前就有的笔记）不清', () => {
    expect(notesReset(null, room('第2夜', T), SETUP, before)).toEqual({ mark: `ABCD ${T}`, clear: false })
    expect(notesReset(null, room(SETUP), SETUP, before)).toEqual({ mark: '', clear: false })
    expect(notesReset(null, room('第一夜'), SETUP, before)).toEqual({ clear: false })
    expect(notesReset(null, room(''), SETUP, before)).toEqual({ clear: false })
    expect(notesReset(`ABCD ${T}`, room(''), SETUP, before)).toEqual({ clear: false })
  })
  it('半路才认出新的一局（网页刚更新、开始时间被重置）：这一局写的笔记不清，只记下是哪一局', () => {
    // 上一局在同一个房间记下的标记，这一局开始一小时后网页才更新
    const old = T - 3 * 3_600_000
    expect(notesReset(`ABCD ${old}`, room('第2天', T), SETUP, T + 1_800_000)).toEqual({ mark: `ABCD ${T}`, clear: false })
    // 不知道什么时候写的（这个版本以前写的）也不清
    expect(notesReset(`ABCD ${old}`, room('第2天', T), SETUP, null)).toEqual({ mark: `ABCD ${T}`, clear: false })
    // 上一局写的照样清
    expect(notesReset(`ABCD ${old}`, room('第2天', T), SETUP, old + 600_000).clear).toBe(true)
  })
  it('笔记是在别的房间写的：不管开始时间、改动时刻，都是上一局的，清掉', () => {
    // 昨天在 WXYZ 写的、没记改动时刻（记改动时刻以前的版本写的），今天进了 ABCD
    expect(notesReset(`WXYZ ${T - 86_400_000}`, room('第1天', T), SETUP, null)).toEqual({ mark: `ABCD ${T}`, clear: true })
    // 记了是哪个房间写的：配版时进了新房间也清
    expect(notesReset('', room(SETUP), SETUP, null, 'WXYZ')).toEqual({ clear: true })
    // 说书人那边没发计时也清
    expect(notesReset(`WXYZ ${T}`, { ...room('第一夜'), timer: null }, SETUP, null).clear).toBe(true)
    // 同一个房间写的不因为这条清
    expect(notesReset(`ABCD ${T}`, room('第2夜', T + 8000), SETUP, null, 'ABCD')).toEqual({ clear: false })
    // 回到结束了的旧房间看结算：不清现在这局的笔记
    expect(notesReset(`ABCD ${T}`, { ...room('第3天', T - 86_400_000, 'WXYZ'), ended: { winner: 0 } as never }, SETUP, null, 'ABCD').clear).toBe(false)
    // 还不知道阶段时先不动
    expect(notesReset(`WXYZ ${T}`, room(''), SETUP, null, 'WXYZ')).toEqual({ clear: false })
  })
})
