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
