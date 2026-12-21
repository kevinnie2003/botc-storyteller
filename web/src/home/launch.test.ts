import { beforeEach, describe, expect, it, vi } from 'vitest'
import { noteRoom } from '../net/roomState'
import { grimoireTarget, launchTarget, onlineTarget, openGame } from './launch'

const store = new Map<string, string>()
vi.stubGlobal('localStorage', {
  getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v) }, removeItem: (k: string) => { store.delete(k) },
})
beforeEach(() => store.clear())
const sit = (code = 'ABCD') => store.set('RoomPlayer', JSON.stringify({ code, seatToken: 't' }))
const host = (winner?: string, town = true) => { store.set('SavedGameState', JSON.stringify({ playName: '暗流涌动', winner })); if (town) store.set('ResumeTown', '1') }

describe('带参数打开根目录', () => {
  it('旧参数到对应的页面，参数照带', () => {
    expect(launchTarget('/', '?maker')).toBe('/maker/')
    expect(launchTarget('/', '?script=x1')).toBe('/library/?script=x1')
    expect(launchTarget('/', '?room=ABCD')).toBe('/online/?room=ABCD')
    expect(launchTarget('/', '?friend=abc234')).toBe('/me/?friend=abc234')
    expect(launchTarget('/', '?review=')).toBe('/me/?review=')
  })
  it('别的几块不跳', () => {
    sit()
    expect(launchTarget('/me/', '?app=1')).toBe('')
    expect(launchTarget('/community/', '?room=ABCD')).toBe('')
  })
})

describe('从主屏幕打开', () => {
  const launch = () => launchTarget('/', '?app=1')
  it('什么都没有：停在首页', () => expect(launch()).toBe(''))
  it('坐着没结束的房间：进联机，比没带完的局优先', () => { sit(); host(); expect(launch()).toBe('/online/') })
  it('旁观也算在房间里', () => { store.set('RoomWatch', JSON.stringify({ code: 'ABCD', watchToken: 't' })); expect(launch()).toBe('/online/') })
  it('房间那局结束了：不进', () => { sit(); noteRoom('ABCD', true); expect(launch()).toBe('') })
  it('记着的是另一个房间的结束：照样进', () => { sit(); noteRoom('WXYZ', true); expect(launch()).toBe('/online/') })
  it('一天没连过：房间多半没了，不进', () => { sit(); noteRoom('ABCD', false, Date.now() - 25 * 3600_000); expect(launch()).toBe('') })
  it('小镇里没带完：进魔典', () => { host(); expect(launch()).toBe('/grimoire/') })
  it('离开过城镇、或者结束了：停在首页', () => {
    host(undefined, false); expect(launch()).toBe('')
    expect(openGame()).toEqual({ name: '暗流涌动', town: false, phase: '配版', seats: 0 })
    host('good'); expect(launch()).toBe('')
    expect(openGame()).toBeNull()
  })
  it('不是从主屏幕打开的：不跳', () => { sit(); host(); expect(launchTarget('/', '')).toBe('') })
})

describe('直接打开魔典、联机：没有要接着的就回首页', () => {
  it('魔典', () => {
    expect(grimoireTarget('')).toBe('/')
    host(undefined, false); expect(grimoireTarget('')).toBe('/')
    host(); expect(grimoireTarget('')).toBe('')
    host('good'); expect(grimoireTarget('')).toBe('')
  })
  it('选好了剧本、看教程的留下，旧链接照样转', () => {
    expect(grimoireTarget('?play')).toBe('')
    expect(grimoireTarget('?tutorial=hold')).toBe('')
    expect(grimoireTarget('?script=x1')).toBe('/library/?script=x1')
    expect(grimoireTarget('?maker')).toBe('/maker/')
  })
  it('联机', () => {
    expect(onlineTarget('')).toBe('/')
    expect(onlineTarget('?room=ABCD')).toBe('')
    expect(onlineTarget('?friend=abc234')).toBe('/me/?friend=abc234')
    expect(onlineTarget('?review=2026')).toBe('/me/?review=2026')
    sit(); expect(onlineTarget('')).toBe('')
    noteRoom('ABCD', true); expect(onlineTarget('')).toBe('')
  })
})
