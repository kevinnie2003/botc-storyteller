// 圆桌摆法的座位位置：座位排在椭圆上，相邻两个座位沿着椭圆走的距离一样，所以椭圆两头不会挤在一起。
// 1 号在正上方，顺时针往下数

export interface Point { x: number; y: number }

/** 椭圆上从正上方顺时针转 a 弧度的点 */
const at = (cx: number, cy: number, rx: number, ry: number, a: number): Point => ({ x: cx + rx * Math.sin(a), y: cy - ry * Math.cos(a) })

/** count 个座位在椭圆（圆心 cx、cy，横半径 rx，竖半径 ry）上的位置 */
export function ringSeats(count: number, cx: number, cy: number, rx: number, ry: number): Point[] {
  if (count <= 0) return []
  // 把椭圆切成很多小段量出周长，再按周长等分
  const steps = 1024
  const along: number[] = [0]
  let prev = at(cx, cy, rx, ry, 0)
  for (let i = 1; i <= steps; i++) {
    const p = at(cx, cy, rx, ry, (2 * Math.PI * i) / steps)
    along.push(along[i - 1] + Math.hypot(p.x - prev.x, p.y - prev.y))
    prev = p
  }
  const perimeter = along[steps]
  const seats: Point[] = []
  let i = 0
  for (let k = 0; k < count; k++) {
    const want = (perimeter * k) / count
    while (along[i + 1] < want) i++
    // 落在第 i 段里，按比例插值出角度
    const part = along[i + 1] === along[i] ? 0 : (want - along[i]) / (along[i + 1] - along[i])
    seats.push(at(cx, cy, rx, ry, (2 * Math.PI * (i + part)) / steps))
  }
  return seats
}

/** 一圈座位占的地方：图标直径 size，左右各宽出 17，上面留号码、下面留角色名和昵称 */
export function ringShape(count: number, w: number, h: number, size: number) {
  const seatW = size + 34
  const top = size / 2 + 12
  const bottom = size / 2 + 40
  const cx = w / 2
  const cy = (top + h - bottom) / 2
  const rx = Math.max(w / 2 - seatW / 2 - 2, 80)
  const ry = Math.max((h - bottom - top) / 2, 120)
  return { cx, cy, rx, ry, seats: ringSeats(count, cx, cy, rx, ry) }
}

/**
 * 大屏圆桌多高：按宽度算的高度，不超过屏幕上能用的高度（不然底下的座位要往下滑才看得到，中间却空着，2026-12-21）；
 * 人多、压扁了挨着的座位会叠在一起时，高到不叠为止
 */
export function wideRingHeight(count: number, w: number, room: number, size: number): number {
  const full = Math.round(Math.max(w * 0.85, 560))
  if (room <= 0 || room >= full) return full
  const overlap = (h: number) => {
    const { seats } = ringShape(count, w, h, size)
    return seats.length > 2 && seats.some((p, i) => {
      const q = seats[(i + 1) % seats.length]
      return Math.abs(p.x - q.x) < size + 20 && Math.abs(p.y - q.y) < size + 46
    })
  }
  let h = Math.max(Math.floor(room), 420)
  while (h < full && overlap(h)) h += 20
  return Math.min(h, full)
}
