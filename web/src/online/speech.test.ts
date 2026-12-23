import { describe, expect, it } from 'vitest'
import { levelSpeech, RATE, wavOf } from './speech'

/** 一句一句的“人声”：响 0.6 秒停 0.4 秒，loud 是音量；底下一直有底噪 */
function talk(seconds: number, loud: number, noise = 0.0005): Float32Array {
  const out = new Float32Array(seconds * RATE)
  for (let i = 0; i < out.length; i++) {
    const on = (i / RATE) % 1 < 0.6
    out[i] = Math.sin(i * 0.12) * (on ? loud : 0) + Math.sin(i * 1.7) * noise
  }
  return out
}
const rms = (x: Float32Array) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length)

describe('录音交出去之前', () => {
  it('小声的放大，响的不动，不爆音', () => {
    const quiet = talk(10, 0.008)
    expect(rms(levelSpeech(quiet)) / rms(quiet)).toBeGreaterThan(6)
    const loud = talk(10, 0.5)
    expect(rms(levelSpeech(loud)) / rms(loud)).toBeCloseTo(1, 1)
    expect(Math.max(...levelSpeech(talk(4, 0.99)).map(Math.abs))).toBeLessThanOrEqual(1)
  })

  it('同一段里说书人响、玩家小声：玩家那半放大，说书人那半不动', () => {
    const mix = new Float32Array(RATE * 20)
    mix.set(talk(10, 0.3), 0)
    mix.set(talk(10, 0.01), RATE * 10)
    const out = levelSpeech(mix)
    const half = (x: Float32Array, k: number) => rms(x.slice(k ? RATE * 12 : 0, k ? RATE * 20 : RATE * 9))
    expect(half(out, 0) / half(mix, 0)).toBeCloseTo(1, 1)
    expect(half(out, 1) / half(mix, 1)).toBeGreaterThan(5)
  })

  it('完全没有声音的也照样处理，不出错', () => {
    expect(rms(levelSpeech(new Float32Array(RATE * 2)))).toBe(0)
    expect(levelSpeech(new Float32Array(0))).toHaveLength(0)
  })

  it('写成 WAV：16k 单声道，长度对得上', async () => {
    const b = wavOf(talk(2, 0.1))
    expect(b.type).toBe('audio/wav')
    const v = new DataView(await b.arrayBuffer())
    expect([v.getUint32(24, true), v.getUint16(22, true), v.getUint32(40, true)]).toEqual([16_000, 1, 2 * RATE * 2])
  })
})
