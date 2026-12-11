// 剧本的 logo（_meta.logo，一般是横着的艺术字）：裁掉四周透明的边、缩小，存进剧本库（relay/src/library.ts 收 MAX_LOGO 字以内的）。
// 上传剧本时用，tools/library/logos.mjs 整理剧本大全的 logo 也用它
import { MAX_LOGO } from './scriptLibrary'

const TRIES: [width: number, height: number, quality: number][] = [[560, 260, 0.86], [560, 260, 0.7], [420, 200, 0.75], [300, 140, 0.75]]

/** 图片（data: 网址）缩成小的；读不出来、缩不到够小的返回空字符串 */
export async function shrinkLogo(url: string): Promise<string> {
  const img = new Image()
  img.src = url
  try { await img.decode() } catch { return '' }
  const w = img.naturalWidth, h = img.naturalHeight
  if (!w || !h) return ''
  // 先缩到 800 以内再找有内容的范围，大图一个个像素看太慢
  const pre = Math.min(1, 800 / Math.max(w, h))
  const src = canvasOf(Math.round(w * pre), Math.round(h * pre))
  if (!src) return ''
  src.ctx.drawImage(img, 0, 0, src.canvas.width, src.canvas.height)
  const { data } = src.ctx.getImageData(0, 0, src.canvas.width, src.canvas.height)
  let x0 = src.canvas.width, y0 = src.canvas.height, x1 = -1, y1 = -1
  for (let y = 0, i = 3; y < src.canvas.height; y++) {
    for (let x = 0; x < src.canvas.width; x++, i += 4) {
      if (data[i] > 12) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y }
    }
  }
  // 全透明，或者只有一两个点（图床的占位图）
  if (x1 - x0 < 24 || y1 - y0 < 12) return ''
  const cw = x1 - x0 + 1, ch = y1 - y0 + 1
  for (const [mw, mh, q] of TRIES) {
    const k = Math.min(1 / pre, mw / cw, mh / ch)
    const out = canvasOf(Math.round(cw * k), Math.round(ch * k))
    if (!out) return ''
    out.ctx.drawImage(img, x0 / pre, y0 / pre, cw / pre, ch / pre, 0, 0, out.canvas.width, out.canvas.height)
    // Safari 存不了 webp，会给一张 png，一样按大小判断
    const small = out.canvas.toDataURL('image/webp', q)
    if (small.length <= MAX_LOGO) return small
  }
  return ''
}

function canvasOf(width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, width)
  canvas.height = Math.max(1, height)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return null
  ctx.imageSmoothingQuality = 'high'
  return { canvas, ctx }
}
