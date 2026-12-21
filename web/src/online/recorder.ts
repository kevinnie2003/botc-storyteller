// 白天录公聊、转成文字（2026-12-20 用户要的）：说书人在提名投票面板上点“录公聊”，入夜、结束游戏自动停。
// 手机上不留录音：每 30 秒一段传给中转（relay/src/transcribe.ts，用 Cloudflare 的 Whisper 转），转好的文字存进这一局（game/transcript.ts），音频扔掉。
// 太安静的段不传（省额度，Whisper 听到安静时还会编话）。认不出浏览器录的格式时换成 16k 的 WAV 再传一次，之后都用 WAV。
// 页面要开着：锁屏、切到别的 app 时录音会断，回来自动接上；开着时屏幕常亮。
// 说书人在 AI 设置里填了 OpenAI 的 Key 时，改用 GPT（gpt-transcribe，OpenAI 现在推荐的转文字模型）在手机上直接转，不经过中转、不占全站的额度（2026-12-21 用户要的）；
// 连不上 OpenAI、额度用完这类转不了的，这一段退回中转用 Cloudflare 转。Key 不对就停下来说一声。
import { create } from 'zustand'
import { game, setGame, useGame } from '../game/store'
import { phaseLabel } from '../game/phase'
import { addLine, cleanTranscript } from '../game/transcript'
import { hostRoomAuth, setRoomRecording, useHost } from '../net/host'
import { accountToken } from '../net/account'
import { relayURL } from '../net/relay'
import { lang, t } from '../i18n'
import { showAlert } from '../ui/Alert'
import { aiProviders, AISettings } from '../ai/providers'

/** 一段多长 */
const CHUNK_MS = 30_000
/** 一段里有声音的时间不到这么多就不传 */
const MIN_VOICED = 0.08
/** 认不出格式、换成 WAV 以后记着，下次直接用 WAV */
const WAV_KEY = 'RecorderWav'
/** OpenAI 的转文字模型 */
const GPT_MODEL = 'gpt-transcribe'

const openAI = () => aiProviders.find((p) => p.id === 'openai')!
/** 填了 OpenAI 的 Key 就用 GPT 转 */
export const usesGPT = () => AISettings.apiKey(openAI()) !== ''

interface RecorderState {
  on: boolean
  /** 开始录的时刻 */
  since: number
  /** 正在传、正在转的段数 */
  busy: number
  /** 这次转出了几段文字 */
  done: number
  /** 全站今天还能转几分钟（中转回的） */
  left: number | null
  /** 刚才有一段没转出来 */
  failed: number
}

export const useRecorder = create<RecorderState>(() => ({ on: false, since: 0, busy: 0, done: 0, left: null, failed: 0 }))
const setRec = (p: Partial<RecorderState> | ((s: RecorderState) => Partial<RecorderState>)) => useRecorder.setState(p)

/** 这个浏览器能不能录 */
export const canRecord = () => typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined'

let stream: MediaStream | null = null
let recorder: MediaRecorder | null = null
let rotateTimer = 0
let meterTimer = 0
let audioCtx: AudioContext | null = null
let wake: WakeLockSentinel | null = null
let gameID = ''
/** 这一段的开始时刻、阶段名、有声音的格数和总格数 */
let chunk = { at: 0, phase: '', voiced: 0, ticks: 0 }

function mimeType(): string {
  for (const m of ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/webm']) {
    if (MediaRecorder.isTypeSupported?.(m)) return m
  }
  return ''
}

/** 认谁：开着房间用房间号和说书人口令，没开用登录口令 */
function auth(): { room?: string; token: string } | null {
  const host = hostRoomAuth()
  if (host) return host
  const token = accountToken()
  return token ? { token } : null
}

/** 开始录（白天，在提名投票面板上点）。不能录的弹框说原因 */
export async function startRecording(): Promise<void> {
  if (useRecorder.getState().on) return
  const s = game()
  if (s.gameState !== 2 || s.gameWinner) return
  if (!canRecord()) { showAlert({ title: t('不能录音'), message: t('这个浏览器不支持录音，请换 Safari 或 Chrome 打开。') }); return }
  if (!usesGPT() && !relayURL()) { showAlert({ title: t('不能录音'), message: t('联机服务还没有设置好') }); return }
  if (!usesGPT() && !auth()) { showAlert({ title: t('先开房间或登录'), message: t('录音转文字要先开联机房间，或者登录账号。') }); return }
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: false, noiseSuppression: true, autoGainControl: true } })
  } catch {
    showAlert({ title: t('不能录音'), message: t('没有麦克风权限。请在系统设置里允许这个网页使用麦克风，再点一次。') })
    return
  }
  gameID = s.gameID
  setRec({ on: true, since: Date.now(), done: 0, failed: 0 })
  setRoomRecording(true)
  startMeter()
  startChunk()
  void keepAwake()
}

/** 停止：手上这一段照样传完 */
export function stopRecording() {
  if (!useRecorder.getState().on) return
  setRec({ on: false })
  window.clearTimeout(rotateTimer)
  window.clearInterval(meterTimer)
  const last = recorder
  recorder = null
  if (last && last.state !== 'inactive') last.stop()
  stream?.getTracks().forEach((tr) => tr.stop())
  stream = null
  void audioCtx?.close().catch(() => {})
  audioCtx = null
  void wake?.release().catch(() => {})
  wake = null
  setRoomRecording(false)
}

function startChunk() {
  if (!stream) return
  const type = mimeType()
  let rec: MediaRecorder
  try { rec = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 32_000 }) } catch { stopRecording(); return }
  const parts: Blob[] = []
  const info = { at: Date.now(), phase: phaseLabel(game().gameState, game().allLogs), voiced: 0, ticks: 0 }
  chunk = info
  rec.ondataavailable = (e) => { if (e.data.size) parts.push(e.data) }
  rec.onstop = () => {
    const seconds = (Date.now() - info.at) / 1000
    const blob = new Blob(parts, { type: rec.mimeType || type })
    if (seconds < 2 || !blob.size || (info.ticks > 0 && info.voiced / info.ticks < MIN_VOICED)) return
    void upload(blob, info.at, info.phase, seconds)
  }
  rec.start()
  recorder = rec
  // 到 30 秒先开下一段再停这一段，中间不漏
  rotateTimer = window.setTimeout(() => {
    if (!useRecorder.getState().on || recorder !== rec) return
    startChunk()
    if (rec.state !== 'inactive') rec.stop()
  }, CHUNK_MS)
}

/** 听着音量：一段里大部分时间都很安静就不传。安静的程度按最近的底噪算（各家手机麦克风、房间都不一样） */
function startMeter() {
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
  } catch { /* 量不了音量就每段都传 */ }
}

async function keepAwake() {
  if (!('wakeLock' in navigator)) return
  try { wake = await navigator.wakeLock.request('screen') } catch { /* 不支持或者没允许 */ }
}

const toBase64 = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const r = new FileReader()
  r.onload = () => resolve(String(r.result).replace(/^data:[^,]*,/, ''))
  r.onerror = () => reject(r.error)
  r.readAsDataURL(blob)
})

/** 换成 16k 单声道 WAV：Whisper 一定认得 */
async function toWav(blob: Blob): Promise<Blob> {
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

const wavOnly = () => { try { return localStorage.getItem(WAV_KEY) === '1' } catch { return false } }

/** 给 Whisper 的提示：这局的角色名，认得准一些 */
function promptWords(): string {
  return roleNames().join('、').slice(0, 400)
}

/** 这局的角色名，去掉 GPT 不收的字符 */
function roleNames(): string[] {
  const s = game()
  return [...new Set([...s.playableCharacters, ...s.travelers].map((c) => c.name.replace(/[<>\r\n]/g, ' ').trim()).filter(Boolean))]
}

type Sent = { text: string; left?: number } | { error: string; code?: string; status: number }

const extOf = (type: string) => type.includes('wav') ? 'wav' : type.includes('mp4') ? 'mp4' : type.includes('ogg') ? 'ogg' : 'webm'

/** 用说书人自己的 OpenAI Key 转（不经过中转）。code 'format' 是认不出格式，'key' 是 Key 不对 */
async function sendGPT(blob: Blob): Promise<Sent> {
  const p = openAI()
  const form = new FormData()
  form.append('file', blob, `talk.${extOf(blob.type)}`)
  form.append('model', GPT_MODEL)
  form.append('response_format', 'json')
  form.append('languages[]', lang === 'en' ? 'en' : 'zh')
  // 这局的角色名当关键词，认得准一些（不能带尖括号、换行，不然整个请求被拒）
  for (const w of roleNames()) form.append('keywords[]', w)
  if (lang !== 'en') form.append('prompt', '这是一局《血染钟楼》桌游的白天公聊，大家在讨论身份、提名和投票。') // i18n-ignore 给 GPT 的提示，要和录音同一种语言
  try {
    const res = await fetch(`${AISettings.baseURL(p).replace(/\/+$/, '')}/audio/transcriptions`, {
      method: 'POST', headers: { Authorization: `Bearer ${AISettings.apiKey(p)}` }, body: form, signal: AbortSignal.timeout(90_000),
    })
    const b = await res.json().catch(() => ({})) as { text?: string; error?: { message?: string; code?: string } }
    if (res.ok) return { text: b.text ?? '' }
    const message = b.error?.message ?? ''
    const code = res.status === 401 ? 'key' : res.status === 400 && /format|decode|corrupt|invalid file/i.test(message) ? 'format' : undefined
    return { error: message, code, status: res.status }
  } catch {
    return { error: t('连不上 OpenAI，请检查网络'), status: 0 }
  }
}

/** 先用 GPT 转；认不出格式换成 WAV 再来一次；Key 不对原样返回（停下来）；别的转不了的退回中转 */
async function viaGPT(blob: Blob, seconds: number): Promise<Sent> {
  let r = await sendGPT(blob)
  if ('error' in r && r.code === 'format' && blob.type !== 'audio/wav') {
    const wav = await toWav(blob).catch(() => null)
    if (wav) r = await sendGPT(wav)
  }
  if (!('error' in r) || r.code === 'key' || !auth() || !relayURL()) return r
  return viaRelay(blob, seconds)
}

/** 交给中转用 Cloudflare 转 */
async function viaRelay(blob: Blob, seconds: number): Promise<Sent> {
  let audio = blob
  if (wavOnly() && blob.type !== 'audio/wav') audio = await toWav(blob).catch(() => blob)
  let r = await send(audio, seconds)
  // 认不出这个格式：换成 WAV 再来一次，成了以后都用 WAV
  if ('error' in r && r.code === 'ai' && audio.type !== 'audio/wav') {
    const wav = await toWav(blob).catch(() => null)
    if (wav) {
      r = await send(wav, seconds)
      if (!('error' in r)) { try { localStorage.setItem(WAV_KEY, '1') } catch { /* 存不了就下次再试 */ } }
    }
  }
  return r
}

async function send(blob: Blob, seconds: number): Promise<Sent> {
  const who = auth()
  if (!who) return { error: t('录音转文字要先开联机房间，或者登录账号。'), status: 401 }
  const body = JSON.stringify({ room: who.room, audio: await toBase64(blob), seconds, lang: lang === 'en' ? 'en' : 'zh', prompt: promptWords() })
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(`${relayURL()}/transcribe`, {
        method: 'POST', headers: { Authorization: `Bearer ${who.token}`, 'Content-Type': 'application/json' }, body, signal: AbortSignal.timeout(60_000),
      })
      const b = await res.json().catch(() => ({})) as { text?: string; left?: number; error?: string; code?: string }
      if (res.ok) return { text: b.text ?? '', left: b.left }
      return { error: b.error ?? '', code: b.code, status: res.status }
    } catch {
      // 断网、超时：过一会再试，三次都不行就算了
      if (attempt >= 2) return { error: t('连不上联机服务，请检查网络'), status: 0 }
      await new Promise((r) => setTimeout(r, [3000, 10_000][attempt]))
    }
  }
}

async function upload(blob: Blob, at: number, phase: string, seconds: number) {
  const id = gameID
  setRec((s) => ({ busy: s.busy + 1 }))
  try {
    const r = usesGPT() ? await viaGPT(blob, seconds) : await viaRelay(blob, seconds)
    if ('error' in r) {
      setRec((s) => ({ failed: s.failed + 1 }))
      if (r.code === 'key') {
        stopRecording()
        showAlert({ title: t('录音停了'), message: t('OpenAI 的 Key 不对，请到 AI 设置里检查。没填 OpenAI 的 Key 时用联机服务转文字。') })
        return
      }
      // 额度用完、认不出人：录下去也转不了，停下来说一声
      if (r.status === 429 || r.status === 401) {
        stopRecording()
        showAlert({ title: t('录音停了'), message: r.error ? t(r.error) : t('这一段没转出来') })
      }
      return
    }
    const text = cleanTranscript(r.text)
    setRec((s) => ({ left: r.left ?? s.left, ...(text ? { done: s.done + 1 } : {}) }))
    if (!text || game().gameID !== id) return
    setGame((s) => ({ transcript: addLine(s.transcript, { at, phase, text }) }))
  } finally {
    setRec((s) => ({ busy: Math.max(0, s.busy - 1) }))
  }
}

// 入夜、结束游戏、换了一局：自动停
useGame.subscribe((s) => {
  if (useRecorder.getState().on && (s.gameState !== 2 || !!s.gameWinner || s.gameID !== gameID)) stopRecording()
})

// 房间里还写着在录（刷新了页面、上次没来得及告诉房间）：这台没在录就改回来
useHost.subscribe((s) => {
  if (s.status === 'online' && s.room?.recording && !useRecorder.getState().on) setRoomRecording(false)
})

// 锁屏、切到别的 app 回来：麦克风被系统收回了就重新拿，接着录；屏幕常亮也要重新要
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || !useRecorder.getState().on) return
    void keepAwake()
    if (stream && stream.getAudioTracks().some((tr) => tr.readyState === 'live')) return
    void (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: false, noiseSuppression: true, autoGainControl: true } })
      } catch { stopRecording(); return }
      window.clearTimeout(rotateTimer)
      const old = recorder
      recorder = null
      if (old && old.state !== 'inactive') old.stop()
      window.clearInterval(meterTimer)
      void audioCtx?.close().catch(() => {})
      startMeter()
      startChunk()
    })()
  })
}
