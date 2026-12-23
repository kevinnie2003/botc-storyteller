// 用麦克风分段录音（说书人录公聊 online/recorder.ts、玩家录私聊 player/talkRecorder.ts 共用）：
// 每 chunkMs 一段，先开下一段再停这一段，中间不漏。每一段都交出来，不看声音大小（2026-12-23 用户定的：没人说话他不会录；以前离得远的人整段被当成太安静扔掉）。
// 交出来的一律是 16k WAV（2026-12-22）：浏览器自己录的 webm、mp4 OpenAI 常说文件坏了，一段都转不出来。声音直接从麦克风记一份（tap），
// 记不全的（锁过屏、系统打断）再从浏览器录的那份解码；都不行才交浏览器录的原样。小声的先放大（speech.ts）。
// 录着时屏幕常亮；锁屏、切到别的 app 回来，麦克风被系统收回了就重新拿，接着录。
import { levelSpeech, RATE, wavOf } from './speech'

/** 这个浏览器能不能录 */
export const canRecord = () => typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined'

// 降噪不开：它把离得远的人当噪声压掉
const AUDIO: MediaTrackConstraints = { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: true }

function mimeType(): string {
  for (const m of ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/webm']) {
    if (MediaRecorder.isTypeSupported?.(m)) return m
  }
  return ''
}

export interface MicChunksOptions<T> {
  /** 一段多长 */
  chunkMs: number
  bitrate: number
  /** 一段开始时记下的东西（比如第几天），交出来时带着 */
  meta: () => T
  /** 交出一段：开始的时刻、多少秒 */
  onChunk: (blob: Blob, at: number, seconds: number, meta: T) => void
  /** 麦克风断了、拿不回来了：已经停了 */
  onLost: () => void
}

export interface MicChunks {
  /** 开始：拿不到麦克风返回 false */
  start: () => Promise<boolean>
  /** 停止：手上这一段照样交出来 */
  stop: () => void
  /** 从这一刻起另开一段（换了录的内容）：手上这一段照样交出来 */
  cut: () => void
}

export function micChunks<T>(o: MicChunksOptions<T>): MicChunks {
  let on = false
  let stream: MediaStream | null = null
  let recorder: MediaRecorder | null = null
  let rotateTimer = 0
  let audioCtx: AudioContext | null = null
  let wake: WakeLockSentinel | null = null
  /** 正在录的这一段，直接从麦克风记下的声音 */
  let heard: Heard = { parts: [], length: 0, rate: 0 }
  /** 正在等系统给麦克风（弹着权限框）：这时再点一次不再要一个，不然会多开一个关不掉的 */
  let starting: Promise<boolean> | null = null
  let getting = false
  /** 上一次重新拿麦克风的时刻：刚拿到又断了就不再试 */
  let lastGot = 0

  const release = (s: MediaStream | null) => s?.getTracks().forEach((tr) => tr.stop())

  /** 用这个麦克风录。录着时它断了（蓝牙耳机、外接麦克风拔掉）马上重新拿一个 */
  const attach = (s: MediaStream) => {
    release(stream)
    stream = s
    for (const tr of s.getAudioTracks()) tr.addEventListener('ended', () => { if (stream === s && document.visibilityState === 'visible') void regain() })
    startTap()
    startChunk()
  }

  /** 麦克风断了：重新拿，拿到了接着录；拿不到就停下、告诉外面 */
  const regain = async () => {
    if (!on || getting) return
    getting = true
    let s: MediaStream | null = null
    try { if (Date.now() - lastGot > 3000) s = await navigator.mediaDevices.getUserMedia({ audio: AUDIO }) } catch { /* 拿不到 */ }
    getting = false
    lastGot = Date.now()
    if (!on) { release(s); return }
    if (!s) { stop(); o.onLost(); return }
    stopParts()
    attach(s)
  }

  const startChunk = () => {
    if (!stream) return
    const type = mimeType()
    let rec: MediaRecorder
    try { rec = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: o.bitrate }) } catch { void regain(); return }
    const parts: Blob[] = []
    const info = { at: Date.now(), meta: o.meta() }
    const mine: Heard = { parts: [], length: 0, rate: 0 }
    heard = mine
    rec.ondataavailable = (e) => { if (e.data.size) parts.push(e.data) }
    rec.onstop = () => {
      // 没人叫它停、自己停了（麦克风断了）：重新拿。在后台时等回到前台再拿
      if (recorder === rec && on && document.visibilityState === 'visible') void regain()
      const seconds = (Date.now() - info.at) / 1000
      const blob = new Blob(parts, { type: rec.mimeType || type })
      if (seconds < 2 || (!blob.size && !mine.length)) return
      void readable(mine, blob, seconds).then((out) => {
        if (out) o.onChunk(out, info.at, seconds, info.meta)
      })
    }
    // 麦克风已经断了时这里会出错：重新拿，不然后面一段都不录了、界面还写着正在录
    try { rec.start() } catch { void regain(); return }
    recorder = rec
    rotateTimer = window.setTimeout(() => {
      if (!on || recorder !== rec) return
      startChunk()
      if (rec.state !== 'inactive') rec.stop()
    }, o.chunkMs)
  }

  /** 直接从麦克风记一份声音，记进正在录的那一段 */
  const startTap = () => {
    if (!stream) return
    try {
      const ctx = new AudioContext()
      audioCtx = ctx
      // iPhone 上不是点一下当场建的可能停着，要叫醒
      if (ctx.state !== 'running') void ctx.resume().catch(() => {})
      const node = ctx.createScriptProcessor(4096, 1, 1)
      node.onaudioprocess = (e) => {
        const x = e.inputBuffer.getChannelData(0)
        heard.rate = ctx.sampleRate
        heard.parts.push(new Float32Array(x))
        heard.length += x.length
      }
      ctx.createMediaStreamSource(stream).connect(node)
      // 要接到输出才会跑；没有往输出里写东西，不会放出声音
      node.connect(ctx.destination)
    } catch { /* 记不了就用浏览器录的那份 */ }
  }

  const keepAwake = async () => {
    if (!('wakeLock' in navigator)) return
    try { wake = await navigator.wakeLock.request('screen') } catch { /* 不支持或者没允许 */ }
  }

  const stopParts = () => {
    window.clearTimeout(rotateTimer)
    const last = recorder
    recorder = null
    if (last && last.state !== 'inactive') last.stop()
    void audioCtx?.close().catch(() => {})
    audioCtx = null
  }

  const onVisible = () => {
    if (document.visibilityState !== 'visible' || !on) return
    void keepAwake()
    if (stream?.getAudioTracks().some((tr) => tr.readyState === 'live') && recorder && recorder.state !== 'inactive') return
    void regain()
  }

  function stop() {
    if (!on) return
    on = false
    stopParts()
    release(stream)
    stream = null
    void wake?.release().catch(() => {})
    wake = null
    document.removeEventListener('visibilitychange', onVisible)
  }

  function cut() {
    const last = recorder
    if (!on || !last) return
    startChunk()
    if (recorder !== last && last.state !== 'inactive') last.stop()
  }

  return {
    cut,
    async start() {
      if (on) return true
      starting ??= (async () => {
        try {
          const s = await navigator.mediaDevices.getUserMedia({ audio: AUDIO })
          on = true
          attach(s)
          void keepAwake()
          document.addEventListener('visibilitychange', onVisible)
          return true
        } catch { return false } finally { starting = null }
      })()
      return starting
    },
    stop,
  }
}

export const blobToBase64 = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const r = new FileReader()
  r.onload = () => resolve(String(r.result).replace(/^data:[^,]*,/, ''))
  r.onerror = () => reject(r.error)
  r.readAsDataURL(blob)
})

export const base64ToBlob = (b64: string, type: string) => {
  const bin = atob(b64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return new Blob([bytes], { type })
}

/** 直接从麦克风记下的一段声音 */
interface Heard { parts: Float32Array[]; length: number; rate: number }

/** 换成 16k */
async function resample(pcm: Float32Array<ArrayBuffer>, rate: number): Promise<Float32Array> {
  if (rate === RATE) return pcm
  const ctx = new OfflineAudioContext(1, Math.max(1, Math.round(pcm.length * RATE / rate)), RATE)
  const buf = ctx.createBuffer(1, pcm.length, rate)
  buf.copyToChannel(pcm, 0)
  const src = ctx.createBufferSource()
  src.buffer = buf
  src.connect(ctx.destination)
  src.start()
  return (await ctx.startRendering()).getChannelData(0)
}

/** 浏览器录的（webm、mp4）解码成 16k 单声道 */
async function decode(blob: Blob): Promise<Float32Array> {
  const decoded = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await blob.arrayBuffer())
  const pcm = new Float32Array(decoded.length)
  for (let c = 0; c < decoded.numberOfChannels; c++) {
    const ch = decoded.getChannelData(c)
    for (let i = 0; i < pcm.length; i++) pcm[i] += ch[i] / decoded.numberOfChannels
  }
  return pcm
}

/** 一段录音换成放大过的 WAV；声音读不出来就交浏览器录的原样（什么都没录到才是 null） */
async function readable(heard: Heard, blob: Blob, seconds: number): Promise<Blob | null> {
  let pcm: Float32Array | null = null
  // 直接记的要够长（锁屏、来电话时会停）、不能全是 0（没叫醒）
  if (heard.rate && heard.length / heard.rate >= seconds * 0.8) {
    const all = new Float32Array(heard.length)
    let k = 0
    for (const p of heard.parts) { all.set(p, k); k += p.length }
    if (all.some((v) => v !== 0)) pcm = await resample(all, heard.rate).catch(() => null)
  }
  if (!pcm && blob.size) pcm = await decode(blob).catch(() => null)
  if (!pcm) return blob.size ? blob : null
  return wavOf(levelSpeech(pcm))
}

/** 浏览器录的换成 16k 单声道 WAV */
export const toWav = async (blob: Blob): Promise<Blob> => wavOf(levelSpeech(await decode(blob)))
