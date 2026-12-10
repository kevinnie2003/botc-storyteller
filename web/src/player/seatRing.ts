// 笔记圆盘的排法：手机屏幕是竖长的，座位排成椭圆（放得下就还是正圆），
// 每个座位下面的昵称和猜的角色不能被旁边座位的圈、号码盖住，也不能伸出屏幕。

/** 座位下面两行字（昵称、猜的角色）的高度，从圈的底边往上 2 像素开始 */
export const LABEL_H = 29
/** 座位圈左上角的号码 */
const BADGE = 20
const GAP = 2

export interface Ring { token: number; label: number; cx: number; cy: number; rx: number; ry: number }
export interface Point { x: number; y: number }

/**
 * 椭圆上取点：u 是走了一圈的几分之几，0 在正上方，顺时针。
 * 不按弧长平均分：左右挨着的要隔开一个名字的宽度，上下挨着的要隔开一个圈加两行字，按这两个距离里用得多的那个分，斜着的地方不浪费
 */
export function ringPoint({ rx, ry, token, label }: Ring): (u: number) => Point {
  const N = 360
  const acc = [0]
  for (let i = 1; i <= N; i++) {
    const a = ((i - 1) / N) * 2 * Math.PI, b = (i / N) * 2 * Math.PI
    acc.push(acc[i - 1] + Math.max(Math.abs(rx * (Math.sin(b) - Math.sin(a))) / label, Math.abs(ry * (Math.cos(b) - Math.cos(a))) / (token + LABEL_H)))
  }
  return (u) => {
    const d = (((u % 1) + 1) % 1) * acc[N]
    let lo = 0, hi = N
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (acc[m] <= d) lo = m; else hi = m }
    const a = ((lo + (d - acc[lo]) / (acc[hi] - acc[lo] || 1)) / N) * 2 * Math.PI
    return { x: rx * Math.sin(a), y: -ry * Math.cos(a) }
  }
}

/** 这样排有没有谁的字被别人盖住（转半格也要放得下：人数是单数时“我在最下面”会停在半格上） */
export function ringClear(ring: Ring, n: number): boolean {
  const at = ringPoint(ring)
  const r = ring.token / 2, half = ring.label / 2
  for (const turn of [0, 0.5]) {
    const p = Array.from({ length: n }, (_, i) => at((i + turn) / n))
    for (let i = 0; i < n; i++) {
      const left = p[i].x - half - GAP, right = p[i].x + half + GAP
      const top = p[i].y + r - 2, bottom = top + LABEL_H + GAP
      for (let j = 0; j < n; j++) {
        if (i === j) continue
        const q = p[j]
        if (Math.hypot(q.x - p[i].x, q.y - p[i].y) < ring.token + GAP) return false
        // 字和字
        if (Math.abs(q.x - p[i].x) < ring.label + GAP && Math.abs(q.y - p[i].y) < LABEL_H + GAP) return false
        // 字和别人的圈
        const nx = Math.max(left, Math.min(q.x, right)), ny = Math.max(top, Math.min(q.y, bottom))
        if (Math.hypot(q.x - nx, q.y - ny) < r) return false
        // 字和别人左上角的号码
        const bx = q.x - r - 2, by = q.y - r - 2
        if (bx < right && bx + BADGE > left && by < bottom && by + BADGE > top) return false
      }
    }
  }
  return true
}

/** 圈尽量大，差不多大时尽量圆。人太多、屏幕太小怎么都放不下时，用最小的圈排满（字画在圈的上面，还是看得到） */
export function seatRing(w: number, h: number, n: number): Ring {
  const make = (token: number, wide: number, ratio: number): Ring => {
    const label = token * wide
    const maxX = Math.max(1, (w - label) / 2), maxY = Math.max(1, (h - token - LABEL_H) / 2)
    return { token, label, rx: Math.min(maxX, maxY * ratio), ry: Math.min(maxY, maxX * ratio), cx: w / 2, cy: (h - LABEL_H) / 2 }
  }
  const most = Math.round(Math.min(Math.min(w, h) * 0.2, 96)), least = Math.min(32, most)
  // 名字宽一点好认；圈小到 42 还放不下，才把名字收窄
  for (const [wide, floor] of [[1.5, 42], [1.25, least]]) {
    let best: Ring | null = null
    for (let ratio = 1; ratio <= 1.8; ratio += 0.1) {
      // 更长的椭圆要大出一点才换
      const need = best ? Math.ceil(best.token * 1.04) : floor
      for (let token = most; token >= need; token--) {
        const ring = make(token, wide, ratio)
        if (ringClear(ring, n)) { best = ring; break }
      }
    }
    if (best) return best
  }
  return make(least, 1.25, 1.8)
}
