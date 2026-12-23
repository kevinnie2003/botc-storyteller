import { describe, expect, it } from 'vitest'
import { followTo } from './followAwake'

describe('唤醒谁，小镇滑到谁', () => {
  const view = { top: 0, height: 200, full: 480 }
  it('整个看得见就不动', () => {
    expect(followTo({ top: 60, height: 50 }, view)).toBeNull()
  })
  it('在下面、只露出一点的，滑到中间', () => {
    expect(followTo({ top: 170, height: 50 }, view)).toBe(170 - (192 - 50) / 2)
  })
  it('滑过头了的往回滑，最上面的回到顶', () => {
    expect(followTo({ top: 4, height: 50 }, { ...view, top: 150 })).toBe(0)
  })
  it('最后一个不会滑出底', () => {
    expect(followTo({ top: 425, height: 50 }, view)).toBe(280)
  })
  it('标记很多、比一屏还高的，对齐卡片顶上', () => {
    expect(followTo({ top: 150, height: 260 }, view)).toBe(146)
  })
})
