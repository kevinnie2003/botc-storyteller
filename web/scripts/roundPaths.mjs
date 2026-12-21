// 徽章图标（react-icons 的 game-icons）的路径坐标带三位小数，512 的画布上一位小数就看不出差别：打包时四舍五入，文件小三成多
// 圆弧（a/A）那一段不动：标志位可能挤在一起写（“0 01.5”），按数字拆会拆坏
const NUM = /-?(?:\d+\.?\d*|\.\d+)/g

function roundSegment(seg) {
  let out = ''
  let last = 0
  let prev = ''
  for (const m of seg.matchAll(NUM)) {
    const raw = m[0]
    let sep = seg.slice(last, m.index)
    let s = raw
    // 以 0 开头又跟着数字的（“01.5”）多半是挤在一起的标志位，不动
    if (/\.\d{2,}/.test(raw) && !/^-?0\d/.test(raw)) {
      const v = Math.round(Number(raw) * 10) / 10
      s = String(Object.is(v, -0) ? 0 : v).replace(/^(-?)0\./, '$1.')
    }
    // 原来挨着写（这一个以“-”或“.”开头），四舍五入后变成了 0、整数，或者前一个没了小数点，就会连成一个数：中间加空格
    if (!sep && prev && (/^\d/.test(s) || (s.startsWith('.') && !prev.includes('.')))) sep = ' '
    out += sep + s
    prev = s
    last = m.index + raw.length
  }
  return out + seg.slice(last)
}

export function roundPath(d) {
  return d.replace(/[MmLlHhVvCcSsQqTtZz][^AaMmLlHhVvCcSsQqTtZz]*/g, (seg) => roundSegment(seg))
}

/** vite 插件：只改 react-icons/gi */
export function roundGameIcons() {
  return {
    name: 'round-game-icons',
    transform(code, id) {
      if (!/react-icons[\\/]gi[\\/]index\.mjs$/.test(id)) return null
      return { code: code.replace(/"d":"([^"]*)"/g, (_, d) => `"d":"${roundPath(d)}"`), map: null }
    },
  }
}
