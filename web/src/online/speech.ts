// 录音交出去之前的处理（纯函数，测试在 speech.test.ts）：把离得远的人声放大、写成 WAV。
// 手机放在桌上时，说书人离得近、玩家离得远，声音能差十几倍
/** 交给转文字的采样率 */
export const RATE = 16_000
/** 按多长一小格看音量 */
const FRAME = RATE / 20
/** 比这还小的当没有声音（麦克风自己的底噪） */
const SILENT = 0.0012
/** 放大到大约这么响，最多放大几倍 */
const TARGET = 0.09
const MAX_GAIN = 16

function levels(pcm: Float32Array): Float32Array {
  const out = new Float32Array(Math.max(1, Math.ceil(pcm.length / FRAME)))
  for (let f = 0; f < out.length; f++) {
    const from = f * FRAME, to = Math.min(pcm.length, from + FRAME)
    let sum = 0
    for (let i = from; i < to; i++) sum += pcm[i] * pcm[i]
    out[f] = Math.sqrt(sum / Math.max(1, to - from))
  }
  return out
}

const at = (sorted: Float32Array, p: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))]

/** 小声的地方放大、响的地方不动：跟着这一秒左右的音量慢慢变，不把停顿时的底噪也放得一样响 */
export function levelSpeech(pcm: Float32Array): Float32Array {
  const lv = levels(pcm)
  const floor = Math.max(SILENT, at(lv.slice().sort(), 0.1))
  const n = lv.length
  // 前后各半秒里最响的那一格定放大几倍；比底噪响不了多少的地方少放大一些
  const gain = new Float32Array(n)
  for (let f = 0; f < n; f++) {
    let peak = 0
    for (let k = Math.max(0, f - 10); k <= Math.min(n - 1, f + 10); k++) peak = Math.max(peak, lv[k])
    gain[f] = Math.max(1, Math.min(MAX_GAIN, TARGET / Math.max(peak, floor * 1.5)))
  }
  const out = new Float32Array(pcm.length)
  let g = gain[0]
  for (let i = 0; i < pcm.length; i++) {
    const want = gain[Math.floor(i / FRAME)]
    // 突然变响时马上降下来，不爆音；变小声时慢慢升上去
    g += (want - g) * (want < g ? 0.01 : 0.0004)
    const v = pcm[i] * g
    out[i] = Math.abs(v) <= 0.8 ? v : Math.sign(v) * (0.8 + 0.2 * Math.tanh((Math.abs(v) - 0.8) / 0.2))
  }
  return out
}

/** 写成 16k 单声道 16 位 WAV：OpenAI 和 Cloudflare 都一定认得 */
export function wavOf(pcm: Float32Array): Blob {
  const n = pcm.length
  const out = new DataView(new ArrayBuffer(44 + n * 2))
  const str = (o: number, s: string) => { for (let i = 0; i < s.length; i++) out.setUint8(o + i, s.charCodeAt(i)) }
  str(0, 'RIFF'); out.setUint32(4, 36 + n * 2, true); str(8, 'WAVE'); str(12, 'fmt ')
  out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 1, true)
  out.setUint32(24, RATE, true); out.setUint32(28, RATE * 2, true); out.setUint16(32, 2, true); out.setUint16(34, 16, true)
  str(36, 'data'); out.setUint32(40, n * 2, true)
  for (let i = 0; i < n; i++) out.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i])) * 0x7fff, true)
  return new Blob([out.buffer], { type: 'audio/wav' })
}
