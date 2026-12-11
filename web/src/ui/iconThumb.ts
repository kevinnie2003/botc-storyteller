// 角色图标的小图：集石的原图一张一两百 KB，一页几十个很慢。让它的服务器给缩好的（几 KB 到十几 KB），取不到再用原图
const WIKI = /^(https:\/\/clocktower-wiki\.gstonegames\.com\/images)\/(\w\/\w\w\/)([^/?]+\.(?:png|jpe?g))$/i
const WIKI_THUMB = /^(https:\/\/clocktower-wiki\.gstonegames\.com\/images)\/thumb\/(\w\/\w\w\/)([^/?]+)\/150px-[^/]+$/i
const OSS = /^https:\/\/oss\.gstonegames\.com\/[^?]+$/
const OSS_QUERY = '?x-oss-process=image/resize,w_160/format,webp'

/** 边长 150 左右的小图的网址；别的网站照原样 */
export function iconThumb(url: string): string {
  if (OSS.test(url)) return url + OSS_QUERY
  return url.replace(WIKI, '$1/thumb/$2$3/150px-$3')
}

/** 画这么大（CSS 像素）时用哪张：小图只有 150 像素，画大图标（发到手机上的角色牌这类）用原图 */
export const iconFor = (url: string, size: number): string => (size * (globalThis.devicePixelRatio || 1) > 240 ? iconFull(url) : iconThumb(url))

/** 小图取不到时用的原图；不是小图就照原样 */
export const iconFull = (url: string): string => (url.endsWith(OSS_QUERY) ? url.slice(0, -OSS_QUERY.length) : url.replace(WIKI_THUMB, '$1/$2$3'))

/** 先把图标下载好（和 CachedImage 画 size 这么大时取的是同一张），显示时不用等 */
export function preloadIcon(url: string, size = 50) {
  if (!url) return
  const img = new Image(), full = iconFull(url), first = iconFor(url, size)
  img.referrerPolicy = 'no-referrer'
  if (first !== full) img.onerror = () => { img.onerror = null; img.src = full }
  img.src = first
}
