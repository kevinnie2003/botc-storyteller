// 剧本图的标题：照 botc-script-sheet 经典风格的九种纸面标题（background.classic_titles），字体、颜色、错落各不相同，
// 不指定时按剧本名挑一种，同一个剧本每次一样、不同剧本不一样。
// 那边是用字形轮廓画的，这里用 SVG 的 <text> 一个字一个字摆：每个字一层浅色描边、一层上下渐变的字身，整体一道淡阴影，
// 毛笔、行书两种边缘加一点毛糙。字体跟着网页下载（sheetFonts.ts），只下载标题里用到的字
import { useId } from 'react'

/** 标题字体（CSS 里的 font-family 和字重） */
const FONTS: Record<string, { family: string; weight: number }> = {
  mashan: { family: '"Ma Shan Zheng", "Kaiti SC", "KaiTi", serif', weight: 400 },
  serif: { family: '"Noto Serif SC", "Songti SC", "SimSun", serif', weight: 900 },
  xiaowei: { family: '"ZCOOL XiaoWei", "Songti SC", serif', weight: 400 },
  zhimang: { family: '"Zhi Mang Xing", "Kaiti SC", "KaiTi", serif', weight: 400 },
  huangyou: { family: '"ZCOOL QingKe HuangYou", "PingFang SC", sans-serif', weight: 400 },
  longcang: { family: '"Long Cang", "Kaiti SC", "KaiTi", serif', weight: 400 },
  kuaile: { family: '"ZCOOL KuaiLe", "PingFang SC", sans-serif', weight: 400 },
}

interface Spec {
  font: keyof typeof FONTS
  /** 每个字的颜色：一个颜色，或按第几个字给（-1 是最后一个） */
  scheme: string
  schemes?: Record<string, string> | { half: string } | { blend: [string, string] }
  size?: number
  sizes?: Record<string, number>
  jitter?: number
  spacing?: number
  rough?: number
  bold?: number
  shadow?: boolean
}

const hex = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16))
export const mix = (a: string, b: string, k: number) => '#' + hex(a).map((x, i) => Math.round(x + (hex(b)[i] - x) * k).toString(16).padStart(2, '0')).join('')

/** 九种标题（名字给作者挑，颜色跟着配色走）。band 窄条色、line 红线色、a2 配色里的第二个装饰色 */
export const TITLE_STYLES: { name: string; spec: (c: { band: string; line: string; a2: string }) => Spec }[] = [
  { name: '毛笔', spec: (c) => ({ font: 'mashan', scheme: ink(c), schemes: { half: hot(c) }, size: 190, rough: 5, spacing: -6, bold: 0.035, shadow: false }) }, // i18n-ignore 标题样式名，界面上用 t() 翻
  { name: '粗宋错落', spec: (c) => ({ font: 'serif', scheme: ink(c), schemes: { 0: hot(c) }, sizes: { 0: 1.28 }, jitter: 0.8, spacing: -4 }) }, // i18n-ignore 同上
  { name: '小薇', spec: (c) => ({ font: 'xiaowei', scheme: mix(c.band, c.a2, 0.35), jitter: 0.7, sizes: { 0: 1.15, '-1': 1.15 }, bold: 0.02 }) }, // i18n-ignore 同上
  { name: '粗宋渐变', spec: (c) => ({ font: 'serif', scheme: ink(c), schemes: { blend: [mix(c.a2, '#000000', 0.25), hot(c)] }, jitter: 1, spacing: -2 }) }, // i18n-ignore 同上
  { name: '行书', spec: (c) => ({ font: 'zhimang', scheme: ink(c), schemes: { '-1': hot(c) }, size: 200, bold: 0.03, spacing: -10, rough: 3 }) }, // i18n-ignore 同上
  { name: '黄油体', spec: (c) => ({ font: 'huangyou', scheme: ink(c), schemes: { blend: [hot(c), mix(c.a2, '#000000', 0.3)] }, jitter: 1 }) }, // i18n-ignore 同上
  { name: '龙藏体', spec: (c) => ({ font: 'longcang', scheme: ink(c), schemes: { 0: hot(c), '-1': hot(c) }, size: 200, bold: 0.035, spacing: -8 }) }, // i18n-ignore 同上
  { name: '快乐体', spec: (c) => ({ font: 'kuaile', scheme: hot(c), schemes: { half: ink(c) }, jitter: 1 }) }, // i18n-ignore 同上
  { name: '粗宋整齐', spec: (c) => ({ font: 'serif', scheme: ink(c), jitter: 0, spacing: 10 }) }, // i18n-ignore 同上
]
/** 第 i 种标题用的字体（挑样式的按钮用它写名字） */
export const titleFont = (i: number) => FONTS[TITLE_STYLES[i].spec({ band: '#000000', line: '#000000', a2: '#000000' }).font]

/** 墨色：窄条色提亮一点 */
function ink(c: { band: string }) { return mix(c.band, '#5a5560', 0.28) }
/** 强调色：红线色压暗一点 */
function hot(c: { line: string }) { return mix(c.line, '#000000', 0.08) }

/** 这份剧本用哪一种：pick 是 1 起的编号，不给就按剧本名定（和 botc-script-sheet 一样用 crc32） */
export function titleStyleOf(name: string, pick?: number): number {
  if (pick && pick >= 1 && pick <= TITLE_STYLES.length) return pick - 1
  return crc32(name) % TITLE_STYLES.length
}

function crc32(s: string): number {
  let c = 0xffffffff
  for (const byte of new TextEncoder().encode(s)) {
    c ^= byte
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1))
  }
  return (c ^ 0xffffffff) >>> 0
}

/** 固定种子的随机数，每次画都一样 */
function seeded(seed: number) {
  let a = seed
  return (lo: number, hi: number) => {
    a = (a + 0x6d2b79f5) | 0
    let x = Math.imul(a ^ (a >>> 15), 1 | a)
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x
    return lo + (((x ^ (x >>> 14)) >>> 0) / 4294967296) * (hi - lo)
  }
}

function colorOf(spec: Spec, i: number, n: number): string {
  const s = spec.schemes
  if (!s) return spec.scheme
  if ('half' in s) return i >= Math.ceil(n / 2) ? (s as { half: string }).half : spec.scheme
  if ('blend' in s) { const [a, b] = (s as { blend: [string, string] }).blend; return mix(a, b, i / Math.max(1, n - 1)) }
  const m = s as Record<string, string>
  return m[String(i)] ?? m[String(i - n)] ?? spec.scheme
}

/** 一个字占多宽（em）：汉字差不多是满格，字母数字窄一些 */
const advance = (ch: string) => (/[\u2e80-\uffef]/.test(ch) ? 0.92 : /\s/.test(ch) ? 0.35 : 0.58)

/** 标题：放进 box（左上角和宽高）里，按比例缩到放得下、居中 */
export function SheetTitle({ text, style, colors, box }: {
  text: string
  /** TITLE_STYLES 的下标 */
  style: number
  colors: { band: string; line: string; a2: string }
  box: { x: number; y: number; w: number; h: number }
}) {
  const uid = 'tt' + useId().replace(/[^a-zA-Z0-9]/g, '')
  const spec = TITLE_STYLES[style].spec(colors)
  const font = FONTS[spec.font]
  const size = spec.size ?? 170, jitter = spec.jitter ?? 1, spacing = spec.spacing ?? 6
  const chars = [...text]
  const n = chars.length
  const rnd = seeded(7)
  let x = 0
  const glyphs = chars.map((ch, i) => {
    const k = spec.sizes?.[String(i)] ?? spec.sizes?.[String(i - n)] ?? 1 + jitter * (i === 0 ? 0.1 : rnd(-0.07, 0.05))
    const rot = jitter * rnd(-5, 5), dy = jitter * rnd(-7, 7)
    const w = size * k * advance(ch)
    const g = { ch, cx: x + w / 2, cy: dy, fs: size * k, rot, color: colorOf(spec, i, n) }
    x += w + spacing
    return g
  })
  const pad = size * 0.12
  const top = Math.min(...glyphs.map((g) => g.cy - g.fs / 2)) - pad
  const bottom = Math.max(...glyphs.map((g) => g.cy + g.fs / 2)) + pad * 1.6
  const left = -pad, right = x - spacing + pad
  const outline = size * 0.034, bold = size * (spec.bold ?? 0)
  const colors2 = [...new Set(glyphs.map((g) => g.color))]
  const gid = (c: string) => `${uid}g${colors2.indexOf(c)}`
  const textProps = (g: (typeof glyphs)[number]) => ({
    x: g.cx, y: g.cy, textAnchor: 'middle' as const, dominantBaseline: 'central' as const, fontSize: g.fs,
    transform: g.rot ? `rotate(${g.rot.toFixed(2)} ${g.cx.toFixed(1)} ${g.cy.toFixed(1)})` : undefined,
    style: { fontFamily: font.family, fontWeight: font.weight },
  })
  return (
    <svg viewBox={`${left} ${top} ${right - left} ${bottom - top}`} preserveAspectRatio="xMidYMid meet"
      style={{ position: 'absolute', left: box.x, top: box.y, width: box.w, height: box.h, overflow: 'visible' }}>
      <defs>
        <filter id={`${uid}sh`} x="-20%" y="-30%" width="140%" height="180%"><feDropShadow dx="0" dy="4" stdDeviation="3.5" floodColor="#000" floodOpacity="0.32" /></filter>
        {spec.rough ? (
          <filter id={`${uid}ro`} x="-10%" y="-10%" width="120%" height="130%">
            <feTurbulence type="fractalNoise" baseFrequency="0.04" numOctaves="3" seed="4" result="n" />
            <feDisplacementMap in="SourceGraphic" in2="n" scale={spec.rough} />
          </filter>
        ) : null}
        {colors2.map((c) => (
          <linearGradient key={c} id={gid(c)} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={mix(c, '#ffffff', 0.2)} /><stop offset="0.5" stopColor={c} /><stop offset="1" stopColor={mix(c, '#000000', 0.3)} />
          </linearGradient>
        ))}
      </defs>
      <g filter={spec.shadow === false ? undefined : `url(#${uid}sh)`}>
        <g filter={spec.rough ? `url(#${uid}ro)` : undefined}>
          {/* 先画所有字的浅色描边，免得相邻的字互相压住 */}
          {glyphs.map((g, i) => <text key={`o${i}`} {...textProps(g)} fill="#f1e9d8" stroke="#f1e9d8" strokeWidth={outline + bold} strokeLinejoin="round">{g.ch}</text>)}
          {glyphs.map((g, i) => <text key={`f${i}`} {...textProps(g)} fill={`url(#${gid(g.color)})`} stroke={bold ? `url(#${gid(g.color)})` : undefined} strokeWidth={bold || undefined} strokeLinejoin="round">{g.ch}</text>)}
        </g>
      </g>
    </svg>
  )
}
