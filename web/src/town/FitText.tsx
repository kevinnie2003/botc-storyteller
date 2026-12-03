import { useLayoutEffect, useRef, useState } from 'react'

/**
 * 一行放不下就缩小字号（最小 minScale）。
 * 英文角色名带空格又太长（Fortune Teller），缩得太小不好认，改成两行
 */
export function FitText({ text, fontSize, minScale, style }: {
  text: string
  fontSize: number
  minScale: number
  style?: React.CSSProperties
}) {
  const ref = useRef<HTMLDivElement>(null)
  const scaleRef = useRef(1)
  const [scale, setScale] = useState(1)
  const [twoLines, setTwoLines] = useState<'one' | 'spaced' | 'hyphen'>('one')
  const twoLinesRef = useRef<'one' | 'spaced' | 'hyphen'>('one')

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const measure = () => {
      const inner = el.firstElementChild as HTMLElement | null
      if (!inner) return
      const cs = getComputedStyle(el)
      // clientWidth 含左右内边距，要减掉
      const avail = el.clientWidth - parseFloat(cs.paddingLeft || '0') - parseFloat(cs.paddingRight || '0')
      // 量一行时的宽度：两行模式下也临时按一行量
      const prevWhite = el.style.whiteSpace
      el.style.whiteSpace = 'nowrap'
      const need = inner.offsetWidth / scaleRef.current
      el.style.whiteSpace = prevWhite
      if (!(need > 0) || !(avail > 0)) return
      // 留一点余量，免得差一两像素出省略号
      const one = need > avail ? Math.max(minScale, (avail / need) * 0.97) : 1
      // 英文名一行要缩到八成以下：分两行。带空格的在空格处分，一个长单词（Washerwoman）用连字符分
      const latin = /^[ -~À-ɏ]+$/.test(text.trim())
      const spaced = text.trim().includes(' ')
      // 一个长单词缩到七成还算好认，再小才拆
      const wrap = latin && (spaced ? one < 0.8 : one < 0.72 && text.trim().length >= 8)
      // 两行时：两行加起来要放得下；在空格处分的，最长的单词也要放得下
      const fitTwo = (avail * 2) / (need * 1.2)
      const next = wrap ? Math.max(minScale, Math.min(1, fitTwo, spaced ? avail / widestWord(text, cs, fontSize) : 1)) : one
      const mode = wrap ? (spaced ? 'spaced' : 'hyphen') : 'one'
      if (mode !== twoLinesRef.current) { twoLinesRef.current = mode; setTwoLines(mode) }
      if (Math.abs(next - scaleRef.current) > 0.005) { scaleRef.current = next; setScale(next) }
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    // 字体晚加载完时文字宽度会变、外框不变，加载完再量一次
    let alive = true
    void document.fonts?.ready.then(() => { if (alive) measure() })
    return () => { alive = false; ro.disconnect() }
  }, [text, fontSize, minScale])

  return (
    <div
      ref={ref}
      // 连字符要知道是英文（中文界面里放英文剧本也一样）
      lang={twoLines === 'hyphen' ? 'en' : undefined}
      style={{
        minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', ...style, fontSize: fontSize * scale,
        ...(twoLines !== 'one'
          ? {
            whiteSpace: 'normal', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', lineHeight: 1.1,
            // 自己插软连字符：浏览器不一定有英文断词词典，这样一定会在行尾显示“-”
            ...(twoLines === 'hyphen' ? { hyphens: 'manual' } : null),
          }
          : { whiteSpace: 'nowrap' }),
      }}
    >
      <span>{twoLines === 'hyphen' ? softHyphens(text) : text}</span>
    </div>
  )
}

/** 在单词中间每个位置插软连字符，两头各留 3 个字母不拆 */
function softHyphens(word: string): string {
  const w = word.trim()
  if (w.length < 6) return w
  return w.slice(0, 3) + w.slice(3, -3).split('').map((c) => '­' + c).join('') + '­' + w.slice(-3)
}

let canvas: HTMLCanvasElement | null = null
/** 按原始字号量最长的一个单词有多宽 */
function widestWord(text: string, cs: CSSStyleDeclaration, fontSize: number): number {
  canvas ??= document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  if (!ctx) return 1
  ctx.font = `${cs.fontWeight} ${fontSize}px ${cs.fontFamily}`
  return Math.max(1, ...text.split(/\s+/).map((w) => ctx.measureText(w).width))
}
