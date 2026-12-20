// 导入剧本时把直接嵌着的大图标（data: 开头，一张常有十万字）缩小到 playIcon 收的大小（1 万字以内）：
// 大图会把每一局存档撑到上百万字（浏览器存“上一局”、云端同步都有上限），玩家手机上也因为太大不传、显示问号。
// 已经够小的、写网址的不动；缩不了的（图坏了）原样留着。测试在 shrinkIcons.test.ts
import { playIcon } from '../net/playDetail'
import { imageURLString } from './loadScript'
import { palettePng } from './palettePng'

type Item = Record<string, unknown>
const tooBig = (url: string) => /^data:image\//i.test(url) && !playIcon(url)

/** 返回新的一份剧本；没有要缩的就是原来那份。shrink 返回空字符串表示缩不了 */
export async function shrinkIcons(items: Item[], shrink: (url: string) => Promise<string> = shrinkImage): Promise<Item[]> {
  if (!items.some((it) => tooBig(imageURLString(it.image)))) return items
  // 同一张图（比如相克规则和角色共用）只缩一次
  const done = new Map<string, string>()
  const out: Item[] = []
  for (const it of items) {
    const url = imageURLString(it.image)
    if (!tooBig(url)) { out.push(it); continue }
    if (!done.has(url)) done.set(url, await shrink(url).catch(() => ''))
    out.push({ ...it, image: done.get(url) || url })
  }
  return out
}

/** 依次试：边长、怎么存（数字是调色板 PNG 的颜色数）。先保住边长（图标最大显示 128 左右），实在不行再缩小 */
const TRIES: [size: number, how: 'png' | 'webp' | number][] = [
  [128, 'png'], [128, 'webp'], [128, 64], [128, 32], [128, 16], [96, 32], [96, 16], [80, 16], [64, 'png'], [64, 16], [48, 'png'], [32, 'png'],
]

export async function shrinkImage(url: string): Promise<string> {
  const img = new Image()
  img.src = url
  await img.decode()
  // 有的 SVG 没写尺寸
  const w = img.naturalWidth || 128, h = img.naturalHeight || 128
  for (const [size, how] of TRIES) {
    const ratio = Math.min(1, size / Math.max(w, h))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(w * ratio))
    canvas.height = Math.max(1, Math.round(h * ratio))
    const ctx = canvas.getContext('2d')
    if (!ctx) return ''
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    // Safari 的 canvas 存不了 webp，会给一张 png，一样按大小判断
    const small = typeof how === 'number'
      ? await palettePng(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, how)
      : canvas.toDataURL(`image/${how}`, 0.85)
    if (playIcon(small)) return small
  }
  return ''
}
