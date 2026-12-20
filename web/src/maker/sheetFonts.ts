// 剧本图用的网页字体：标题的宋体、黑体、楷体，和角色名、分段标题用的宋体。
// iPhone 上没有宋体、楷体，只用系统字体的话三种标题字体都变成苹方，看不出区别。
// 字体包都按字拆成了一百来个小文件（unicode-range），网页只下载用到的字所在的那几个
import '@fontsource/noto-serif-sc/900.css'
import '@fontsource/noto-sans-sc/900.css'
import 'lxgw-wenkai-webfont/lxgwwenkai-bold.css'
import { localFontCSS } from '../ui/snapshot'

/** 跟着网页下载的字体（名字和 CSS 里的 font-family 一样） */
export const WEB_FONTS = ['Noto Serif SC', 'Noto Sans SC', 'LXGW WenKai'] as const

const firstFamily = (list: string) => list.split(',')[0].trim().replace(/^[\x22\x27]|[\x22\x27]$/g, '')

/** 这块界面里每种网页字体要写哪些字 */
function charsByFont(node: HTMLElement): Map<string, Set<number>> {
  const out = new Map<string, Set<number>>()
  const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT)
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const el = n.parentElement
    if (!el || !n.textContent) continue
    const family = firstFamily(getComputedStyle(el).fontFamily)
    if (!(WEB_FONTS as readonly string[]).includes(family)) continue
    const set = out.get(family) ?? new Set<number>()
    for (const ch of n.textContent) set.add(ch.codePointAt(0) ?? 0)
    out.set(family, set)
  }
  return out
}

/** unicode-range 里有没有这些字 */
function covers(range: string, chars: Set<number>): boolean {
  if (!range) return true
  return range.split(',').some((part) => {
    const [a, b] = part.trim().replace(/^U\+/i, '').split('-')
    const lo = parseInt(a.replace(/\?/g, '0'), 16), hi = b ? parseInt(b, 16) : parseInt(a.replace(/\?/g, 'f'), 16)
    for (const c of chars) if (c >= lo && c <= hi) return true
    return false
  })
}

const asDataURL = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const r = new FileReader()
  r.onload = () => resolve(String(r.result))
  r.onerror = () => reject(r.error)
  r.readAsDataURL(blob)
})

/** 先让浏览器把要用的字下载好（画图前调用，屏幕外的那份可能还没触发下载） */
export async function loadSheetFonts(node: HTMLElement): Promise<void> {
  if (!document.fonts) return
  await Promise.all([...charsByFont(node)].map(([family, chars]) =>
    document.fonts.load(`900 16px "${family}"`, String.fromCodePoint(...chars)).catch(() => [])))
}

/**
 * 画图用的字体 CSS：本机字体的那几条，加上这块界面用到的网页字体（只带用到的字所在的文件，转成 data URL）。
 * html-to-image 自己带字体的话会把一种字体的一百来个文件全下载一遍
 */
export async function sheetFontCSS(node: HTMLElement): Promise<string> {
  const need = charsByFont(node)
  const rules: Promise<string>[] = []
  for (const sheet of Array.from(document.styleSheets)) {
    let list: CSSRuleList
    try { list = sheet.cssRules } catch { continue }
    for (const rule of Array.from(list)) {
      if (!(rule instanceof CSSFontFaceRule)) continue
      const chars = need.get(firstFamily(rule.style.getPropertyValue('font-family')))
      if (!chars || !covers(rule.style.getPropertyValue('unicode-range'), chars)) continue
      const url = /url\(\s*[\x22\x27]?([^\x22\x27)]+?\.woff2)[\x22\x27]?\s*\)/.exec(rule.style.getPropertyValue('src'))?.[1]
      if (!url) continue
      const abs = new URL(url, sheet.href ?? location.href).href
      rules.push(fetch(abs).then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status))))).then(asDataURL).then((data) =>
        `@font-face { font-family: ${rule.style.getPropertyValue('font-family')}; font-weight: ${rule.style.getPropertyValue('font-weight') || 'normal'}; font-style: normal; src: url(${data}) format('woff2'); unicode-range: ${rule.style.getPropertyValue('unicode-range')}; }`,
      ).catch(() => ''))
    }
  }
  return [localFontCSS(), ...(await Promise.all(rules))].join('\n')
}
