import { describe, expect, it } from 'vitest'
import { ringSeats, ringShape, wideRingHeight } from './ringLayout'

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

describe('wideRingHeight（大屏圆桌的高度）', () => {
  it('不超过屏幕上能用的高度，所有座位都看得到', () => {
    // 1280×800、1440×900 的电脑，8 人局
    expect(wideRingHeight(8, 820, 640, 70)).toBe(640)
    expect(wideRingHeight(8, 960, 740, 70)).toBe(740)
  })

  it('能用的高度够时照旧按宽度算', () => {
    expect(wideRingHeight(8, 700, 900, 70)).toBe(595)
    expect(wideRingHeight(8, 700, 0, 70)).toBe(595)
  })

  it('人多、屏幕矮时高到座位不叠为止', () => {
    const h = wideRingHeight(20, 700, 420, 48)
    expect(h).toBeGreaterThan(420)
    const { seats } = ringShape(20, 700, h, 48)
    if (h < 595) for (let i = 0; i < 20; i++) {
      const a = seats[i], b = seats[(i + 1) % 20]
      expect(Math.abs(a.x - b.x) >= 68 || Math.abs(a.y - b.y) >= 94).toBe(true)
    }
  })
})
