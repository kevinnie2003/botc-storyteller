// 调色板 PNG：解开来和原图比对
import { describe, expect, it } from 'vitest'
import { makePalette, palettePng } from './palettePng'

/** 解开自己写的 PNG，还原成 RGBA */
async function decode(url: string) {
  const buf = Uint8Array.from(atob(url.split(',')[1]), (c) => c.charCodeAt(0))
  const view = new DataView(buf.buffer)
  const text = (from: number, to: number) => String.fromCharCode(...buf.subarray(from, to))
  expect(text(1, 4)).toBe('PNG')
  const parts: Record<string, Uint8Array<ArrayBuffer>> = {}
  for (let p = 8; p < buf.length;) { const n = view.getUint32(p); parts[text(p + 4, p + 8)] = buf.slice(p + 8, p + 8 + n); p += n + 12 }
  const head = new DataView(parts.IHDR.buffer)
  const w = head.getUint32(0), h = head.getUint32(4), bits = parts.IHDR[8]
  const raw = new Uint8Array(await new Response(new Blob([parts.IDAT]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer())
  const row = Math.ceil((w * bits) / 8) + 1
  const out: number[][] = []
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const b = raw[y * row + 1 + (bits === 8 ? x : x >> 1)]
    const i = bits === 8 ? b : x & 1 ? b & 15 : b >> 4
    out.push([...parts.PLTE.subarray(i * 3, i * 3 + 3), parts.tRNS[i]])
  }
  return { w, h, bits, out }
}

describe('调色板 PNG', () => {
  it('颜色不超过上限时一模一样（宽是单数也对），透明照样透明', async () => {
    const colors = [[200, 10, 10, 255], [0, 0, 0, 0], [10, 10, 200, 255], [250, 250, 250, 128]]
    const px = Array.from({ length: 15 }, (_, i) => colors[(i * 7) % 4])
    const r = await decode(await palettePng(Uint8ClampedArray.from(px.flat()), 5, 3, 16))
    expect([r.w, r.h, r.bits]).toEqual([5, 3, 4])
    expect(r.out).toEqual(px)
  })
  it('颜色多时减到上限以内，差得不远', async () => {
    const px = Array.from({ length: 1024 }, (_, i) => [i % 256, (i * 3) % 256, 40, 255])
    const rgba = Uint8ClampedArray.from(px.flat())
    expect(makePalette(rgba, 48).palette.length).toBe(48)
    const r = await decode(await palettePng(rgba, 32, 32, 48))
    expect(r.bits).toBe(8)
    const off = r.out.reduce((a, c, i) => a + Math.abs(c[0] - px[i][0]) + Math.abs(c[1] - px[i][1]), 0) / px.length
    expect(off).toBeLessThan(40)
  })
})
