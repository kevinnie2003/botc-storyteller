import { describe, expect, it } from 'vitest'
import { roundPath } from './roundPaths.mjs'

describe('徽章图标路径四舍五入', () => {
  it('一位小数', () => {
    expect(roundPath('M256 23C127.424 23 23 127.424 23 256')).toBe('M256 23C127.4 23 23 127.4 23 256')
  })
  it('挨着写的数不会连在一起', () => {
    // -.017 变成 0、1.04 变成 1，都要和前后分开
    expect(roundPath('c.065-.017.068-.034')).toBe('c.1 0 .1 0')
    expect(roundPath('M1.04.5l2.25.75')).toBe('M1 .5l2.3.8')
  })
  it('圆弧那一段不动（标志位挤在一起写）', () => {
    expect(roundPath('a5.555 5 0 01.555 2.25l1.25 1')).toBe('a5.555 5 0 01.555 2.25l1.3 1')
  })
})
