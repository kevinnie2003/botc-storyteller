// 剧本图的 logo、角色图标先裁掉四周的透明边：剧本库里的 logo 常带一大圈空白，等比缩进标题那块地方后，看得见的部分只剩一小块；
// 角色图标各人留的空白不一样，不裁就偏小、大小不齐（botc-script-sheet 也是先裁）。
// 跨域取不到像素（图床不让）的照原图用
import { useEffect, useState } from 'react'
import { iconDataURL } from '../ui/iconData'

const cache = new Map<string, Promise<string>>()

function load(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    if (!url.startsWith('data:')) img.crossOrigin = 'anonymous'
    img.referrerPolicy = 'no-referrer'
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('load'))
    img.src = url
  })
}

/** square：裁好后放到正方形正中，四周留 4%（角色图标，和 botc-script-sheet 的 icons.trim 一样） */
async function trim(url: string, square = false): Promise<string> {
  try {
    const img = await load(url)
    const w = img.naturalWidth, h = img.naturalHeight
    if (!w || !h) return url
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) return url
    ctx.drawImage(img, 0, 0)
    const { data } = ctx.getImageData(0, 0, w, h)
    let top = h, left = w, right = -1, bottom = -1
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (data[(y * w + x) * 4 + 3] <= 12) continue
        if (y < top) top = y
        if (y > bottom) bottom = y
        if (x < left) left = x
        if (x > right) right = x
      }
    }
    if (right < 0) return url
    if (square) {
      const cw = right - left + 1, ch = bottom - top + 1
      const side = Math.round(Math.max(cw, ch) * 1.08)
      const out = document.createElement('canvas')
      out.width = out.height = side
      out.getContext('2d')?.drawImage(canvas, left, top, cw, ch, Math.round((side - cw) / 2), Math.round((side - ch) / 2), cw, ch)
      return out.toDataURL('image/png')
    }
    // 留一点边，免得描边、阴影贴着裁掉
    const pad = Math.round(Math.max(right - left, bottom - top) * 0.01)
    left = Math.max(0, left - pad); top = Math.max(0, top - pad)
    right = Math.min(w - 1, right + pad); bottom = Math.min(h - 1, bottom + pad)
    const cw = right - left + 1, ch = bottom - top + 1
    if (cw >= w * 0.97 && ch >= h * 0.97) return url
    const out = document.createElement('canvas')
    out.width = cw
    out.height = ch
    out.getContext('2d')?.drawImage(canvas, left, top, cw, ch, 0, 0, cw, ch)
    return out.toDataURL('image/png')
  } catch {
    return url
  }
}

/** 裁好透明边的 logo（data URL）；裁不了的返回原地址 */
export function trimLogo(url: string): Promise<string> {
  if (!url) return Promise.resolve('')
  let p = cache.get(url)
  if (!p) { p = trim(url); cache.set(url, p) }
  return p
}

/** 界面里用：先显示原图，裁好了换成裁过的 */
export function useTrimmedLogo(url: string): string {
  const [done, setDone] = useState<{ from: string; to: string }>({ from: '', to: '' })
  useEffect(() => {
    let alive = true
    if (url) void trimLogo(url).then((to) => { if (alive) setDone({ from: url, to }) })
    return () => { alive = false }
  }, [url])
  return done.from === url ? done.to : url
}

const iconMemo = new Map<string, Promise<string>>()

/** 裁好透明边的角色图标：data 是下载好的 data URL */
export function trimIcon(data: string): Promise<string> {
  let p = iconMemo.get(data)
  if (!p) { p = trim(data, true); iconMemo.set(data, p) }
  return p
}

/** 预览里用：图标网址 → 裁好的图。还没下载好、取不到的没有，先显示原图；off 时不下载（存图时已经裁好了） */
export function useTrimmedIcons(urls: string[], off = false): Record<string, string> {
  const [done, setDone] = useState<Record<string, string>>({})
  const key = off ? '' : [...new Set(urls.filter(Boolean))].join('\n')
  useEffect(() => {
    if (!key) return
    let alive = true
    for (const url of key.split('\n')) {
      void iconDataURL(url).then((data) => (data ? trimIcon(data) : null)).then((to) => {
        if (alive && to) setDone((d) => (d[url] === to ? d : { ...d, [url]: to }))
      })
    }
    return () => { alive = false }
  }, [key])
  return done
}
