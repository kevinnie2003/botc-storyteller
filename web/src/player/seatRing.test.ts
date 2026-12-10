import { describe, expect, it } from 'vitest'
import { LABEL_H, ringClear, ringPoint, seatRing } from './seatRing'

describe('笔记圆盘的排法', () => {
  // 圆盘那一块的大小：大手机、普通手机、矮手机
  const screens: [string, number, number, number][] = [['大手机', 361, 570, 20], ['普通手机', 343, 500, 18], ['矮手机', 343, 400, 15]]
  for (const [name, w, h, most] of screens) {
    it(`${name}：5 到 ${most} 人，名字都不被旁边的座位盖住，也不伸出屏幕`, () => {
      for (let n = 5; n <= most; n++) {
        const ring = seatRing(w, h, n)
        expect(ringClear(ring, n), `${n} 人`).toBe(true)
        const at = ringPoint(ring)
        for (let i = 0; i < n; i++) {
          const p = at(i / n)
          expect(ring.cx + p.x - ring.label / 2).toBeGreaterThanOrEqual(-0.5)
          expect(ring.cx + p.x + ring.label / 2).toBeLessThanOrEqual(w + 0.5)
          expect(ring.cy + p.y - ring.token / 2).toBeGreaterThanOrEqual(-0.5)
          expect(ring.cy + p.y + ring.token / 2 + LABEL_H - 2).toBeLessThanOrEqual(h + 0.5)
        }
      }
    })
  }

  it('人少放得下时还是正圆', () => {
    const ring = seatRing(361, 570, 5)
    expect(ring.rx).toBeCloseTo(ring.ry)
  })

  it('1号在正上方，顺时针', () => {
    const at = ringPoint({ token: 50, label: 75, cx: 0, cy: 0, rx: 100, ry: 150 })
    expect(at(0).y).toBeCloseTo(-150)
    expect(at(0.25).x).toBeCloseTo(100)
    expect(at(0.5).y).toBeCloseTo(150)
  })
})
