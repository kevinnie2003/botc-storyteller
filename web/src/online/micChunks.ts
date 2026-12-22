// 用麦克风分段录音（说书人录公聊 online/recorder.ts、玩家录私聊 player/talkRecorder.ts 共用）：
// 每 chunkMs 一段，先开下一段再停这一段，中间不漏；一段里有声音的时间太少就不交出来（省额度，Whisper 听到安静时还会编话）。
// 安静的程度按最近的底噪算（各家手机麦克风、房间都不一样）。录着时屏幕常亮；锁屏、切到别的 app 回来，麦克风被系统收回了就重新拿，接着录。

/** 这个浏览器能不能录 */
export const canRecord = () => typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined'

const AUDIO: MediaTrackConstraints = { channelCount: 1, echoCancellation: false, noiseSuppression: true, autoGainControl: true }

function mimeType(): string {
  for (const m of ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/webm']) {
    if (MediaRecorder.isTypeSupported?.(m)) return m
  }
  return ''
}

export interface MicChunksOptions<T> {
  /** 一段多长 */
  chunkMs: number
  /** 一段里有声音的时间不到这个比例就扔掉 */
  minVoiced: number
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
  let meterTimer = 0
  let audioCtx: AudioContext | null = null
  let wake: WakeLockSentinel | null = null
  /** 这一段有声音的格数和总格数 */
  let chunk = { voiced: 0, ticks: 0 }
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
    startMeter()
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
    const info = { at: Date.now(), meta: o.meta(), voiced: 0, ticks: 0 }
    chunk = info
    rec.ondataavailable = (e) => { if (e.data.size) parts.push(e.data) }
    rec.onstop = () => {
      // 没人叫它停、自己停了（麦克风断了）：重新拿。在后台时等回到前台再拿
      if (recorder === rec && on && document.visibilityState === 'visible') void regain()
      const seconds = (Date.now() - info.at) / 1000
      const blob = new Blob(parts, { type: rec.mimeType || type })
      if (seconds < 2 || !blob.size || (info.ticks > 0 && info.voiced / info.ticks < o.minVoiced)) return
      o.onChunk(blob, info.at, seconds, info.meta)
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

  const startMeter = () => {
    if (!stream) return
    try {
      audioCtx = new AudioContext()
      const src = audioCtx.createMediaStreamSource(stream)
      const an = audioCtx.createAnalyser()
      an.fftSize = 1024
      src.connect(an)
      const buf = new Float32Array(an.fftSize)
      let floor = 0.01
      meterTimer = window.setInterval(() => {
        an.getFloatTimeDomainData(buf)
        let sum = 0
        for (const v of buf) sum += v * v
        const rms = Math.sqrt(sum / buf.length)
        // 底噪：比它小就降下来，平时慢慢往上浮（大约两分钟翻一倍），跟得上换了地方、开了空调
        floor = Math.max(0.002, rms < floor ? rms : floor * 1.001)
        chunk.ticks++
        if (rms > Math.max(0.01, floor * 3)) chunk.voiced++
      }, 200)
    } catch { /* 量不了音量就每段都交出来 */ }
  }

  const keepAwake = async () => {
    if (!('wakeLock' in navigator)) return
    try { wake = await navigator.wakeLock.request('screen') } catch { /* 不支持或者没允许 */ }
  }

  const stopParts = () => {
    window.clearTimeout(rotateTimer)
    window.clearInterval(meterTimer)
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

/** 换成 16k 单声道 WAV：Whisper 一定认得 */
export async function toWav(blob: Blob): Promise<Blob> {
  const rate = 16_000
  const decoded = await new OfflineAudioContext(1, 1, rate).decodeAudioData(await blob.arrayBuffer())
  const n = decoded.length
  const pcm = new Float32Array(n)
  for (let c = 0; c < decoded.numberOfChannels; c++) {
    const ch = decoded.getChannelData(c)
    for (let i = 0; i < n; i++) pcm[i] += ch[i] / decoded.numberOfChannels
  }
  const out = new DataView(new ArrayBuffer(44 + n * 2))
  const str = (o: number, s: string) => { for (let i = 0; i < s.length; i++) out.setUint8(o + i, s.charCodeAt(i)) }
  str(0, 'RIFF'); out.setUint32(4, 36 + n * 2, true); str(8, 'WAVE'); str(12, 'fmt ')
  out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 1, true)
  out.setUint32(24, rate, true); out.setUint32(28, rate * 2, true); out.setUint16(32, 2, true); out.setUint16(34, 16, true)
  str(36, 'data'); out.setUint32(40, n * 2, true)
  for (let i = 0; i < n; i++) out.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i])) * 0x7fff, true)
  return new Blob([out.buffer], { type: 'audio/wav' })
}
