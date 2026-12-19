import { describe, expect, it } from 'vitest'
import { ringSeats } from './ringLayout'

const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y)

describe('ringSeats', () => {
  it('没有座位时是空的', () => {
    expect(ringSeats(0, 100, 100, 80, 50)).toEqual([])
  })

  it('1 号在正上方，往右（顺时针）排', () => {
    const s = ringSeats(8, 200, 300, 150, 250)
    expect(s[0].x).toBeCloseTo(200)
    expect(s[0].y).toBeCloseTo(50)
    expect(s[1].x).toBeGreaterThan(200)
    expect(s[4].y).toBeGreaterThan(300)
  })

  it('每个座位都在椭圆上', () => {
    for (const p of ringSeats(13, 0, 0, 120, 300)) {
      expect((p.x / 120) ** 2 + (p.y / 300) ** 2).toBeCloseTo(1, 3)
    }
  })

  it('手机上那种竖长的椭圆，相邻座位的间距也差不多', () => {
    for (const n of [8, 12, 15, 20]) {
      const s = ringSeats(n, 0, 0, 150, 300)
      const gaps = s.map((p, i) => dist(p, s[(i + 1) % n]))
      expect(Math.max(...gaps) / Math.min(...gaps)).toBeLessThan(1.15)
    }
  })
})
