// 不在 Mac 上拍 README 图时，用开源字体模仿 iPhone、Mac 的系统字体（像，但不是一模一样）：
// 英文和数字用 Nunito（开源圆体，顶替 SF 圆体），中文用思源黑体（Noto Sans CJK SC，顶替苹方），
// 计时器这类等宽数字用 JetBrains Mono（顶替 SF Mono）。Mac 上不用，直接是真的系统字体。
// 用法：await useAppleLikeFonts(context)，之后这个 context 里打开的页面都换上这套字体
import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'

const require = createRequire(import.meta.url)
const dir = path.dirname(require.resolve('@fontsource-variable/nunito/package.json'))
const woff2 = (name) => `data:font/woff2;base64,${fs.readFileSync(path.join(dir, 'files', name)).toString('base64')}`

const CJK = 'U+2E80-2FDF, U+3000-303F, U+3400-4DBF, U+4E00-9FFF, U+F900-FAFF, U+FE30-FE4F, U+FF00-FFEF'
const QUOTES = 'U+2018-2019, U+201C-201D'
// 苹方最粗是中粗（Semibold），网页里写 800、900 的中文在 iPhone 上也只到中粗，这里一样封顶
const cjkFaces = (family, ranges, extra = '') => [
  ['NotoSansCJKsc-Regular', '100 450'],
  ['NotoSansCJKsc-Medium', '451 550'],
  ['NotoSansCJKsc-Bold', '551 1000'],
].map(([ps, w]) => `@font-face { font-family: "${family}"; src: local("${ps}"); font-weight: ${w}; unicode-range: ${ranges}; ${extra} }`).join('\n')

export function appleLikeCSS() {
  return `
@font-face { font-family: "Mock Rounded"; src: url(${woff2('nunito-latin-wght-normal.woff2')}) format("woff2"); font-weight: 200 1000; size-adjust: ${process.env.ROUND_ADJUST || '104%'};
  unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-2017, U+201A-201B, U+201E-206F, U+2074, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD; }
@font-face { font-family: "Mock Rounded"; src: url(${woff2('nunito-latin-ext-wght-normal.woff2')}) format("woff2"); font-weight: 200 1000; size-adjust: ${process.env.ROUND_ADJUST || '104%'};
  unicode-range: U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF; }
${cjkFaces('Mock Quotes', QUOTES)}
${cjkFaces('Mock CJK', CJK)}
${cjkFaces('Mock CJK Display', `${QUOTES}, ${CJK}`, 'size-adjust: 92%;')}
:root, :root[data-theme], html, body {
  --font-rounded: "Mock Quotes", "Mock Rounded", "Mock CJK", "Noto Sans CJK SC", sans-serif !important;
  --font-mono: "Mock Quotes", "JetBrains Mono", "Mock CJK", "Noto Sans CJK SC", monospace !important;
  --font-rounded-display: "Mock CJK Display", var(--font-rounded) !important;
  --font-mono-display: "Mock CJK Display", var(--font-mono) !important;
}
`
}

/** 这个 context 里的页面都换上模仿苹果的字体（Mac 上什么也不做） */
export async function useAppleLikeFonts(context) {
  if (process.platform === 'darwin' && !process.env.APPLE_LIKE_FONTS) return
  const css = appleLikeCSS()
  await context.addInitScript((css) => {
    const add = () => {
      if (document.getElementById('apple-like-fonts')) return
      const s = document.createElement('style')
      s.id = 'apple-like-fonts'
      s.textContent = css
      ;(document.head || document.documentElement).appendChild(s)
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', add)
    else add()
  }, css)
}
