// 旧页面认出自己手里的存档是旧的：npm test
import { describe, expect, it } from 'vitest'
import { isStale, recordSave, type SavedBy } from './savedBy'

describe('同一局开着两个页面', () => {
  it('别的页面后来存过，我手里的就是旧的；我自己存的、我载入之前存的不算', () => {
    let map: SavedBy = {}
    map = recordSave(map, 'ice', 100, 'old') // 旧页面第 3 天存了一次
    map = recordSave(map, 'ice', 500, 'new') // 新页面接着带到结束
    map = recordSave(map, 'horse', 600, 'new') // 新页面开了下一局
    expect(isStale(map, 'ice', 'old', 100)).toBe(true) // 旧页面醒来：冰与火之歌被别人存过
    expect(isStale(map, 'ice', 'new', 500)).toBe(false)
    expect(isStale(map, 'ice', 'other', 700)).toBe(false) // 载入时已经是最新的
    expect(isStale(map, 'horse', 'old', 100)).toBe(true)
    expect(isStale(map, 'unknown', 'old', 0)).toBe(false)
    // 云端同步换成了别的设备上的版本
    map = recordSave(map, 'horse', 900, 'cloud')
    expect(isStale(map, 'horse', 'new', 600)).toBe(true)
  })
  it('只记最近的几局', () => {
    let map: SavedBy = {}
    for (let i = 0; i < 40; i++) map = recordSave(map, `g${i}`, i, 'p')
    expect(Object.keys(map).length).toBe(30)
    expect(map.g0).toBeUndefined()
    expect(map.g39).toEqual([39, 'p'])
  })
})
