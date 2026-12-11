// 把一张小图存成调色板 PNG（最多 N 种颜色）：图标颜色少，比 canvas 自己存的 PNG 小好几倍。
// iPhone 的 Safari 存不了 webp，靠它保住 128 的边长。测试在 palettePng.test.ts

type Box = number[]

/** 中位切分：颜色差得最远的一堆从中间分成两堆，直到够 N 堆，每堆取平均色。透明度也算一维 */
export function makePalette(rgba: Uint8ClampedArray, colors: number): { palette: number[][]; index: Uint8Array } {
  const count = rgba.length / 4
  // 全透明的像素颜色没有意义，归成一种
  const at = (i: number, c: number) => (rgba[i * 4 + 3] < 8 ? 0 : rgba[i * 4 + c])
  const boxes: Box[] = [Array.from({ length: count }, (_, i) => i)]
  const spread = (box: Box) => {
    let best = 0, channel = 0
    for (let c = 0; c < 4; c++) {
      let lo = 255, hi = 0
      for (const i of box) { const v = at(i, c); if (v < lo) lo = v; if (v > hi) hi = v }
      if (hi - lo > best) { best = hi - lo; channel = c }
    }
    return { range: best, channel }
  }
  const info = [spread(boxes[0])]
  while (boxes.length < colors) {
    let k = 0
    for (let i = 1; i < boxes.length; i++) if (info[i].range * Math.sqrt(boxes[i].length) > info[k].range * Math.sqrt(boxes[k].length)) k = i
    if (!info[k].range) break
    const c = info[k].channel
    const box = boxes[k]
    // 从平均值切开：大片纯色旁边的细线也能分到自己的颜色
    const mean = box.reduce((a, i) => a + at(i, c), 0) / box.length
    const low = box.filter((i) => at(i, c) <= mean), high = box.filter((i) => at(i, c) > mean)
    boxes[k] = low; info[k] = spread(low)
    boxes.push(high); info.push(spread(high))
  }
  const index = new Uint8Array(count)
  const palette = boxes.map((box, k) => {
    const sum = [0, 0, 0, 0]
    for (const i of box) { index[i] = k; for (let c = 0; c < 4; c++) sum[c] += at(i, c) }
    return sum.map((v) => Math.round(v / box.length))
  })
  return { palette, index }
}

let crcTable: Uint32Array | null = null
function crc32(bytes: Uint8Array): number {
  crcTable ??= Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0 })
  let c = 0xffffffff
  for (const b of bytes) c = crcTable[(c ^ b) & 255] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(data.length + 12)
  const view = new DataView(out.buffer)
  view.setUint32(0, data.length)
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i)
  out.set(data, 8)
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)))
  return out
}

/** 返回 data:image/png;base64,… 。浏览器太旧、没有 CompressionStream 时返回空字符串 */
export async function palettePng(rgba: Uint8ClampedArray, width: number, height: number, colors: number): Promise<string> {
  if (typeof CompressionStream === 'undefined') return ''
  const { palette, index } = makePalette(rgba, colors)
  const bits = palette.length <= 16 ? 4 : 8
  const rowBytes = Math.ceil((width * bits) / 8)
  // 每行开头一个 0：不做行滤波（调色板图滤波反而更大）
  const raw = new Uint8Array((rowBytes + 1) * height)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const v = index[y * width + x]
      const base = y * (rowBytes + 1) + 1
      if (bits === 8) raw[base + x] = v
      else raw[base + (x >> 1)] |= x & 1 ? v : v << 4
    }
  }
  const packed = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer())
  const head = new Uint8Array(13)
  const view = new DataView(head.buffer)
  view.setUint32(0, width)
  view.setUint32(4, height)
  head[8] = bits
  head[9] = 3
  const parts = [
    Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10), chunk('IHDR', head), chunk('PLTE', Uint8Array.from(palette.flatMap((c) => c.slice(0, 3)))),
    chunk('tRNS', Uint8Array.from(palette.map((c) => c[3]))), chunk('IDAT', packed), chunk('IEND', new Uint8Array()),
  ]
  let text = ''
  for (const p of parts) for (const b of p) text += String.fromCharCode(b)
  return `data:image/png;base64,${btoa(text)}`
}
