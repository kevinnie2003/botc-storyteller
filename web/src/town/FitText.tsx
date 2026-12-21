import { useLayoutEffect, useRef, useState } from 'react'

/**
 * 一行放不下就缩小字号（最小 minScale）。
 * 英文角色名带空格又太长（Fortune Teller），缩得太小不好认，在空格处分两行。
 * 一个长单词（Washerwoman、Undertaker）先缩小；缩到七成还放不下（iPad 卡片上名字那栏很窄），
 * 就在中间附近找一个自然的断点分两行，加连字符：Washer-woman、Under-taker（见 splitWord）
 */
export function FitText({ text, fontSize, minScale, style }: {
  text: string
  fontSize: number
  minScale: number
  style?: React.CSSProperties
}) {
  const ref = useRef<HTMLDivElement>(null)
  // rounded() 给的字距是按原字号算的像素值，缩小字号时字距也要一起缩，不然越缩越挤不下
  const letterSpacing = typeof style?.letterSpacing === 'number' ? style.letterSpacing : 0
  const scaleRef = useRef(1)
  const [scale, setScale] = useState(1)
  // 两行：空格处换行，或者长单词拆成 [前半, 后半]
  const [twoLines, setTwoLines] = useState<false | 'spaced' | [string, string]>(false)
  const twoLinesRef = useRef<string>('')

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const measure = () => {
      if (!el.firstElementChild) return
      // 拆成两行后里面带 <br>，量它只会得到半个词的宽度，又切回一行，来回跳。所以每次放一个完整文字的临时 span 来量
      const inner = document.createElement('span')
      inner.textContent = text
      el.appendChild(inner)
      const cs = getComputedStyle(el)
      // clientWidth 含左右内边距，要减掉
      const avail = el.clientWidth - parseFloat(cs.paddingLeft || '0') - parseFloat(cs.paddingRight || '0')
      // 按某个缩放量一行有多宽：临时改字号和字距、不换行，量完还原。按目标字号实际量，比按比例算准
      const prev = { white: el.style.whiteSpace, size: el.style.fontSize, display: el.style.display, ls: el.style.letterSpacing }
      const widthAt = (k: number) => {
        el.style.whiteSpace = 'nowrap'; el.style.display = 'block'; el.style.fontSize = `${fontSize * k}px`; el.style.letterSpacing = `${letterSpacing * k}px`
        return inner.offsetWidth
      }
      const need = widthAt(1)
      let one = 1
      if (need > avail) {
        // 先按比例猜，再按实际宽度修几次；留一点余量，免得差一两像素出省略号
        one = Math.max(minScale, (avail / need) * 0.97)
        for (let i = 0; i < 4 && one > minScale; i++) {
          const w = widthAt(one)
          // 两个数都取了整，差不到一像素也会出省略号（英文界面的 Investigator），所以要小一像素才算放下
          if (w < avail) break
          one = Math.max(minScale, one * (avail / w) * 0.98)
        }
      }
      el.style.whiteSpace = prev.white; el.style.fontSize = prev.size; el.style.display = prev.display; el.style.letterSpacing = prev.ls
      inner.remove()
      if (!(need > 0) || !(avail > 0)) return
      // 英文名一行要缩得太小：分两行
      const word = text.trim()
      const latin = /^[ -~À-ɏ]+$/.test(word)
      const spaced = word.includes(' ')
      const split = latin && !spaced && one < 0.72 ? splitWord(word) : null
      const wrap = latin && spaced && one < 0.8
      let next = one
      if (wrap) {
        // 在空格处分：两行加起来要放得下，最长的单词也要放得下
        const fitTwo = (avail * 2) / (need * 1.2)
        next = Math.max(minScale, Math.min(1, fitTwo, avail / widestWord(word, cs, fontSize, letterSpacing)))
      } else if (split) {
        // 拆开的单词：两半里长的那行（带连字符）要放得下
        next = Math.max(minScale, Math.min(1, (avail / widestWord(`${split[0]}- ${split[1]}`, cs, fontSize, letterSpacing)) * 0.97))
      }
      const mode = wrap ? 'spaced' : split ? split.join('|') : ''
      if (mode !== twoLinesRef.current) { twoLinesRef.current = mode; setTwoLines(wrap ? 'spaced' : split ?? false) }
      if (Math.abs(next - scaleRef.current) > 0.005) { scaleRef.current = next; setScale(next) }
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    // 字体晚加载完时文字宽度会变、外框不变，加载完再量一次
    let alive = true
    void document.fonts?.ready.then(() => { if (alive) measure() })
    return () => { alive = false; ro.disconnect() }
  }, [text, fontSize, minScale, letterSpacing])

  return (
    <div
      ref={ref}
      style={{
        minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', ...style, fontSize: fontSize * scale, letterSpacing: letterSpacing * scale,
        ...(twoLines === 'spaced'
          ? { whiteSpace: 'normal', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', lineHeight: 1.1 }
          : twoLines
            ? { whiteSpace: 'nowrap', lineHeight: 1.1 }
            : { whiteSpace: 'nowrap' }),
      }}
    >
      {Array.isArray(twoLines) ? <span>{twoLines[0]}-<br />{twoLines[1]}</span> : <span>{text}</span>}
    </div>
  )
}

const VOWELS = new Set('aeiouy')
/** 角色名里常见的复合词后半截 */
const COMPOUND_TAILS = ['heart', 'woman', 'keeper', 'mother', 'father', 'girl', 'maid', 'mind', 'taker', 'charmer',
  'slinger', 'collector', 'crier', 'goat', 'wizard', 'advocate', 'teller', 'master', 'smith', 'man', 'boy', 'witch']
/** 不能拆开的两个字母：sh、th 这类读一个音的，br、cl 这类连在一起读的 */
const KEEP = new Set(['sh', 'ch', 'th', 'ph', 'wh', 'gh', 'ck', 'qu', 'ng',
  'bl', 'br', 'cl', 'cr', 'dr', 'fl', 'fr', 'gl', 'gr', 'pl', 'pr', 'sl', 'tr', 'wr'])
/**
 * 把一个长单词拆成两半，断点尽量在中间、尽量自然：
 * 两个辅音中间最好（Washer-woman、Under-taker、Raven-keeper），
 * 其次是元音后面、连读辅音前面（Bureau-crat、Gam-bler），再次是元音和单个辅音中间（Mathema-tician）。
 * 两头各留至少 3 个字母；太短（不到 7 个字母）不拆
 */
export function splitWord(word: string): [string, string] | null {
  const w = word.toLowerCase()
  if (w.length < 7 || !/^[a-z]+$/.test(w)) return null
  // 两个词拼成的角色名，按后半个词断最自然（Sweet-heart、Chamber-maid、Bone-collector）
  const tail = COMPOUND_TAILS.find((t) => w.endsWith(t) && w.length - t.length >= 3)
  if (tail) return [word.slice(0, -tail.length), word.slice(-tail.length)]
  const isV = (i: number) => VOWELS.has(w[i])
  let best = -1
  let bestScore = Infinity
  for (let i = 3; i <= w.length - 3; i++) {
    const pair = w[i - 1] + w[i]
    let score: number
    if (!isV(i - 1) && !isV(i) && !KEEP.has(pair)) score = 0
    else if (isV(i - 1) && !isV(i) && KEEP.has(w[i] + (w[i + 1] ?? ''))) score = 0.5
    else if (isV(i - 1) && !isV(i) && isV(i + 1)) score = 1
    else score = 3
    score += Math.abs(i - w.length / 2) * 0.5
    if (score < bestScore) { bestScore = score; best = i }
  }
  return best < 0 ? null : [word.slice(0, best), word.slice(best)]
}

let canvas: HTMLCanvasElement | null = null
/** 按原始字号量最长的一个单词有多宽（字距也算上） */
function widestWord(text: string, cs: CSSStyleDeclaration, fontSize: number, letterSpacing = 0): number {
  canvas ??= document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  if (!ctx) return 1
  ctx.font = `${cs.fontWeight} ${fontSize}px ${cs.fontFamily}`
  return Math.max(1, ...text.split(/\s+/).map((w) => ctx.measureText(w).width + letterSpacing * w.length))
}
