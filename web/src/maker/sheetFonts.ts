// 剧本图用的网页字体：角色名、分段标题、规则纸卷用的思源宋体，和九种标题样式的字体（sheetTitle.tsx）。
// iPhone 上没有宋体、楷体这些，只用系统字体的话标题都变成苹方。
// 字体包都按字拆成了一百来个小文件（unicode-range），网页只下载用到的字所在的那几个
import '@fontsource/noto-serif-sc/700.css'
import '@fontsource/noto-serif-sc/900.css'
import '@fontsource/ma-shan-zheng/400.css'
import '@fontsource/zcool-xiaowei/400.css'
import '@fontsource/zhi-mang-xing/400.css'
import '@fontsource/zcool-qingke-huangyou/400.css'
import '@fontsource/long-cang/400.css'
import '@fontsource/zcool-kuaile/400.css'
import { localFontCSS } from '../ui/snapshot'

/** 跟着网页下载的字体（名字和 CSS 里的 font-family 一样） */
export const WEB_FONTS = ['Noto Serif SC', 'Ma Shan Zheng', 'ZCOOL XiaoWei', 'Zhi Mang Xing', 'ZCOOL QingKe HuangYou', 'Long Cang', 'ZCOOL KuaiLe'] as const

const firstFamily = (list: string) => list.split(',')[0].trim().replace(/^[\x22\x27]|[\x22\x27]$/g, '')

/** 这块界面里每种网页字体（按字体和字重分开）要写哪些字 */
function charsByFont(node: HTMLElement): Map<string, { family: string; weight: string; chars: Set<number> }> {
  const out = new Map<string, { family: string; weight: string; chars: Set<number> }>()
  const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT)
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const el = n.parentElement
    if (!el || !n.textContent) continue
    const cs = getComputedStyle(el)
    const family = firstFamily(cs.fontFamily)
    if (!(WEB_FONTS as readonly string[]).includes(family)) continue
    const key = `${cs.fontWeight} ${family}`
    const entry = out.get(key) ?? { family, weight: cs.fontWeight, chars: new Set<number>() }
    for (const ch of n.textContent) entry.chars.add(ch.codePointAt(0) ?? 0)
    out.set(key, entry)
  }
  return out
}

/** 每种字体要写的字（不分字重） */
function charsByFamily(node: HTMLElement): Map<string, Set<number>> {
  const out = new Map<string, Set<number>>()
  for (const { family, chars } of charsByFont(node).values()) out.set(family, new Set([...(out.get(family) ?? []), ...chars]))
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
  await Promise.all([...charsByFont(node).values()].map(({ family, weight, chars }) =>
    document.fonts.load(`${weight} 16px "${family}"`, String.fromCodePoint(...chars)).catch(() => [])))
}

/**
 * 画图用的字体 CSS：本机字体的那几条，加上这块界面用到的网页字体（只带用到的字所在的文件，转成 data URL）。
 * html-to-image 自己带字体的话会把一种字体的一百来个文件全下载一遍
 */
export async function sheetFontCSS(node: HTMLElement): Promise<string> {
  const need = charsByFamily(node)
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
