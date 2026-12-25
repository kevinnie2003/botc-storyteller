// 白天录公聊、转成文字（2026-12-20 用户要的）：说书人在提名投票面板上点麦克风，入夜、结束游戏自动停。
// 有人来找说书人单独说话时（2026-12-21 用户要的，比如来用能力）切到“录私聊”，选和几号，说完切回公聊；一台手机同时只录一种。
// 开着房间时（2026-12-21 统一的）：每 30 秒一段传到房间（POST /rooms/<房间号>/talk），和玩家录的私聊一样由中转转（有 GPT Key 用 GPT，
// 没有用免费额度，这时先换成 WAV），转好的发回来（online/talkSync.ts 记进这一局），允许看魔典的旁观也马上看得到。下面说的是没开房间时：
// 手机上不留录音：每 30 秒一段传给中转（relay/src/transcribe.ts，用 Cloudflare 的 Whisper 转），转好的文字存进这一局（game/transcript.ts），音频扔掉。
// 每一段都传，不看声音大小。交出去的都是放大过的 16k WAV（micChunks.ts）；手机读不出声音时才是浏览器录的原样，认不出再换 WAV 试一次。
// 页面要开着：锁屏、切到别的 app 时录音会断，回来自动接上；开着时屏幕常亮（分段录音在 micChunks.ts，玩家录私聊也用它）。
// 说书人在 AI 设置的“录公聊转文字”里选了 GPT、填了 OpenAI 的 Key 时，改用 GPT（gpt-transcribe，OpenAI 现在推荐的转文字模型）在手机上直接转，不经过中转、不占全站的额度（2026-12-21 用户要的）；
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
import { toastLost } from './toastLost'
import { countTalk, gotTalk, newerStat, type TalkCount } from './talkCount'
import { uuid } from '../game/uuid'
import { AISettings, openAIProvider, VoiceSettings } from '../ai/providers'
import { blobToBase64, canRecord, micChunks, toWav } from './micChunks'
import { talkRetryLater, type RoomError, type RoomErrorCode, type TalkSetup, type TalkStat } from '../net/protocol'

export { canRecord }

/** 一段多长 */
const CHUNK_MS = 30_000
/** 认不出格式、换成 WAV 以后记着，下次直接用 WAV */
const WAV_KEY = 'RecorderWav'
/** OpenAI 的转文字模型 */
const GPT_MODEL = 'gpt-transcribe'

const openAI = openAIProvider
/** 选了 GPT、填了 OpenAI 的 Key 就用 GPT 转 */
export const usesGPT = () => VoiceSettings.usesGPT

interface RecorderState {
  on: boolean
  /** 停了以后录音条留一行结果（转好几段、失败几段），说书人点了 ✕ 就收起，再录时又有（RecordButton.tsx） */
  closed: boolean
  /** 从录音条点“看文字”打开的“记录”：直接翻到“录音”那一页（overlays/Conversation.tsx） */
  read: boolean
  /** 下面几个数是哪一局的：换了一局从 0 数 */
  game: string
  /** 开始录的时刻 */
  since: number
  /** 还在这台手机上的段数：正在传，没开房间时是正在转 */
  busy: number
  /** 其中正在往房间传的几段的编号 */
  ids: string[]
  /** 这一局这台手机转出了几段文字（开着房间的由中转数，useHost 的 talkStat；两边合起来看 useTalkCount） */
  done: number
  /** 这一局转过了、没听到说话的段数 */
  empty: number
  /** 全站今天还能转几分钟（中转回的） */
  left: number | null
  /** 这一局有几段没转出来 */
  failed: number
  /** 这一局有几段因为网络没发出去（试了几次都不行，丢了） */
  unsent: number
  /** 选了 GPT，但上一段 GPT 没转出来、是免费的转的 */
  fellBack: boolean
  /** 录的是私聊（不是公聊） */
  secret: boolean
  /** 和几号私聊（从 0 开始，可以不选，录着时也能改） */
  with: number[]
}

export const useRecorder = create<RecorderState>(() => ({ on: false, closed: false, read: false, game: '', since: 0, busy: 0, ids: [], done: 0, empty: 0, left: null, failed: 0, unsent: 0, fellBack: false, secret: false, with: [] }))
const setRec = (p: Partial<RecorderState> | ((s: RecorderState) => Partial<RecorderState>)) => useRecorder.setState(p)

/** 丢了一段：录着时写在录音条上；已经停了（手上最后那一段）录音条没了，弹通知条 */
function lost(offline: boolean, id: string) {
  add(offline ? 'unsent' : 'failed', id)
  if (!useRecorder.getState().on) toastLost(offline)
}

/** 记一段；转的时候换了一局的不算进新的一局 */
const add = (key: 'done' | 'empty' | 'failed' | 'unsent', id: string) => setRec((s) => (s.game === id ? { [key]: s[key] + 1 } : {}))

let gameID = ''

/** 这一局录了几段、转好几段、失败几段；stuck 是说书人的 Key 不对、没余额，中转停着等 */
export function useTalkCount(): { count: TalkCount; stuck: boolean } {
  const id = useGame((s) => s.gameID)
  const r = useRecorder()
  const stat = useHost((s) => s.talkStat)
  const stuck = useHost((s) => s.talkError === 'badKey' || s.talkError === 'noMoney')
  const mine = r.game === id ? { busy: r.busy, ids: r.ids, done: r.done, empty: r.empty, failed: r.failed + r.unsent } : { busy: 0 }
  return { count: countTalk(stat, mine), stuck }
}

/** 这一次私聊是和谁：一段录完时才看，录到一半改了，手上这一段也按改过的算；录公聊时是 null */
type Secret = { with: number[] } | null
let session: Secret = null

/** 选和几号私聊 */
export function setRecordWith(seats: number[]) {
  if (session) session.with = seats
  setRec({ with: seats })
}

const mic = micChunks<{ phase: string; secret: Secret }>({
  chunkMs: CHUNK_MS, bitrate: 32_000,
  meta: () => ({ phase: phaseLabel(game().gameState, game().allLogs), secret: session }),
  onChunk: (blob, at, seconds, m) => { void upload(blob, at, m.phase, seconds, m.secret?.with ?? null) },
  onLost: () => {
    if (!useRecorder.getState().on) return
    stopRecording()
    showAlert({ title: t('录音已停止'), message: t('麦克风连接已断开，请检查设备权限后重新开始录音。') })
  },
})

/** 认谁：开着房间用房间号和说书人口令，没开用登录口令 */
function auth(): { room?: string; token: string } | null {
  const host = hostRoomAuth()
  if (host) return host
  const token = accountToken()
  return token ? { token } : null
}

/** 开始录（白天，在提名投票面板上点）。secret 是录私聊，和几号先用 setRecordWith 选好。不能录的弹框说原因 */
export async function startRecording(secret = false): Promise<void> {
  if (useRecorder.getState().on) return
  const s = game()
  if (s.gameState !== 2 || s.gameWinner) return
  if (!canRecord()) { showAlert({ title: t('无法录音'), message: t('当前浏览器不支持录音，请使用 Safari 或 Chrome 打开。') }); return }
  if (!hostRoomAuth() && !usesGPT() && !relayURL()) { showAlert({ title: t('无法录音'), message: t('联机功能暂不可用') }); return }
  if (!hostRoomAuth() && !usesGPT() && !auth()) { showAlert({ title: t('请先开房间或登录'), message: t('使用录音转写前，请先开启联机房间或登录账号。') }); return }
  session = secret ? { with: useRecorder.getState().with } : null
  if (!(await mic.start())) {
    showAlert({ title: t('无法录音'), message: t('未获得麦克风权限，请在系统设置中授权后重试。') })
    return
  }
  gameID = s.gameID
  setRec((r) => ({ on: true, closed: false, since: Date.now(), secret, ...(r.game === s.gameID ? {} : { game: s.gameID, done: 0, empty: 0, failed: 0, unsent: 0, fellBack: false }) }))
  setRoomRecording(true)
}

/** 录着时在公聊、私聊之间切换：手上这一段按原来的交出去，从现在起另算 */
export function switchRecording(secret: boolean) {
  const s = useRecorder.getState()
  if (!s.on || s.secret === secret) return
  session = secret ? { with: s.with } : null
  setRec({ secret, since: Date.now() })
  mic.cut()
}

/** 停止：手上这一段照样传完 */
export function stopRecording() {
  if (!useRecorder.getState().on) return
  setRec({ on: false })
  mic.stop()
  setRoomRecording(false)
}

const wavOnly = () => { try { return localStorage.getItem(WAV_KEY) === '1' } catch { return false } }

/** 桌上常说的词，不给的话会听成同音字（“提名”听成“弃名”、“跳身份”听成“想过身份”） */
const TERMS = ['提名', '处决', '投票', '弃票', '死人票', '过半', '平票', '上处决台', '跳身份', '对跳', '镇民', '外来者', '爪牙', '恶魔', '旅行者', '中毒', '醉酒', '首夜', '刀口', '平安夜', '好人', '邪恶', '说书人', '信息', '私聊'] // i18n-ignore 给转文字的提示，要和录音同一种语言
/** 给转文字的提示词：常说的词、这局的角色名，最多 100 个 */
const words = () => [...new Set([...(lang === 'en' ? [] : TERMS), ...roleNames()])].slice(0, 100)

/** 给 Whisper 的提示：角色名和常说的词，认得准一些 */
function promptWords(): string {
  return words().join('、').slice(0, 400)
}

/** 这局的角色名，去掉 GPT 不收的字符 */
function roleNames(): string[] {
  const s = game()
  return [...new Set([...s.playableCharacters, ...s.travelers].map((c) => c.name.replace(/[<>\r\n]/g, ' ').trim()).filter(Boolean))]
}

/** 交给中转的转文字设置（online/talkSync.ts）：选了 GPT 才带 Key；语言、角色名、提示 */
export function talkSetup(): TalkSetup {
  const key = VoiceSettings.usesGPT ? AISettings.apiKey(openAI()).trim() : ''
  return {
    ...(key ? { key } : {}), languages: [lang === 'en' ? 'en' : 'zh'], keywords: words(),
    prompt: lang === 'en' ? '' : '这是一局《血染钟楼》桌游的发言，玩家在讨论身份、交换信息、商量提名和投票。', // i18n-ignore 给 GPT 的提示，要和录音同一种语言
  }
}

export type Sent = { text: string; left?: number } | { error: string; code?: string; status: number }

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
  for (const w of words()) form.append('keywords[]', w)
  if (lang !== 'en') form.append('prompt', '这是一局《血染钟楼》桌游白天的发言，玩家在讨论身份、提名和投票。') // i18n-ignore 给 GPT 的提示，要和录音同一种语言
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
    return { error: t('连接 OpenAI 失败，请检查网络'), status: 0 }
  }
}

/** 用 GPT 转一段；认不出格式换成 WAV 再来一次 */
async function gptTranscribe(blob: Blob): Promise<Sent> {
  const r = await sendGPT(blob)
  if (!('error' in r) || r.code !== 'format' || blob.type === 'audio/wav') return r
  const wav = await toWav(blob).catch(() => null)
  return wav ? sendGPT(wav) : r
}

/** 先用 GPT 转；Key 不对原样返回（停下来）；别的转不了的退回中转 */
async function viaGPT(blob: Blob, seconds: number): Promise<Sent> {
  const r = await gptTranscribe(blob)
  if (!('error' in r)) setRec({ fellBack: false })
  if (!('error' in r) || r.code === 'key' || !auth() || !relayURL()) return r
  const free = await viaRelay(blob, seconds)
  if (!('error' in free)) setRec({ fellBack: true })
  return free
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
  if (!who) return { error: t('使用录音转写前，请先开启联机房间或登录账号。'), status: 401 }
  const body = JSON.stringify({ room: who.room, audio: await blobToBase64(blob), seconds, lang: lang === 'en' ? 'en' : 'zh', prompt: promptWords() })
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
      if (attempt >= 2) return { error: t('无法连接服务器，请检查网络连接。'), status: 0 }
      await new Promise((r) => setTimeout(r, [3000, 10_000][attempt]))
    }
  }
}

/** 开着房间：传到房间，中转转好了发回来（talkSync.ts 记进这一局、数“转出几段”） */
async function toRoom(id: string, game: string, room: string, token: string, blob: Blob, seconds: number, phase: string, at: number, secret: number[] | null) {
  const file = useHost.getState().room?.talkWav && blob.type !== 'audio/wav' ? await toWav(blob).catch(() => blob) : blob
  const audio = await blobToBase64(file)
  let offline = false
  for (let attempt = 0; attempt < 4; attempt++) {
    let status = 0, error = '', code: RoomErrorCode | undefined
    try {
      const res = await fetch(`${relayURL()}/rooms/${room}/talk`, {
        method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(60_000),
        // 开始录的那一刻是第几天：入夜、结束时手上那段是之后才传上去的
        body: JSON.stringify({ id, audio, type: file.type, seconds: Math.round(seconds), phase, ago: Date.now() - at, ...(secret ? { private: true, with: secret } : {}) }),
      })
      if (res.ok) {
        const { stat } = (await res.json().catch(() => ({}))) as { stat?: TalkStat }
        useHost.setState((s) => ({ talkStat: newerStat(s.talkStat, stat) }))
        return
      }
      status = res.status;
      ({ error = '', code } = (await res.json().catch(() => ({}))) as Partial<RoomError>)
    } catch { /* 断网 */ }
    offline = status === 0
    // 断网、传得太快、还有很多没转完：过一会再传
    if (status === 0 || talkRetryLater(code)) { await new Promise((r) => setTimeout(r, [5000, 10_000, 20_000, 30_000][attempt])); if (gotTalk(useHost.getState().talkStat, id)) return; continue }
    // 额度用完、不是说书人、结束了：停下来说一声（已经停了的是手上最后那一段，不用再说）
    add('failed', game)
    if (!useRecorder.getState().on) return
    stopRecording()
    showAlert({ title: t('录音已停止'), message: error ? t(error) : t('该段转写失败') })
    return
  }
  lost(offline, game)
}

/** secret：私聊的和几号（没选是空的），公聊是 null */
async function upload(blob: Blob, at: number, phase: string, seconds: number, secret: number[] | null) {
  const id = gameID
  setRec((s) => ({ busy: s.busy + 1 }))
  try {
    const room = hostRoomAuth()
    if (room) {
      // 每段一个编号：中转收到了、回音没送到时会再传一次，中转按编号认出来，不会转两遍
      const chunk = uuid()
      setRec((s) => ({ ids: [...s.ids, chunk] }))
      try { await toRoom(chunk, id, room.room, room.token, blob, seconds, phase, at, secret) } finally { setRec((s) => ({ ids: s.ids.filter((x) => x !== chunk) })) }
      return
    }
    const r = usesGPT() ? await viaGPT(blob, seconds) : await viaRelay(blob, seconds)
    if ('error' in r) {
      if (r.code === 'key') {
        add('failed', id)
        stopRecording()
        showAlert({ title: t('录音已停止'), message: t('OpenAI Key 无效，请在 AI 设置“录音转文字”中检查，或切换至“免费（每天限量）”。') })
        return
      }
      // 额度用完、认不出人：录下去也转不了，停下来说一声
      if (r.status === 429 || r.status === 401) {
        add('failed', id)
        stopRecording()
        showAlert({ title: t('录音已停止'), message: r.error ? t(r.error) : t('该段转写失败') })
        return
      }
      lost(r.status === 0, id)
      return
    }
    const text = cleanTranscript(r.text)
    setRec((s) => ({ left: r.left ?? s.left }))
    add(text ? 'done' : 'empty', id)
    if (!text || game().gameID !== id) return
    setGame((s) => ({ transcript: addLine(s.transcript, { at, phase, text, ...(secret ? { private: { seat: -1, name: '', ...(secret.length ? { with: secret } : {}) } } : {}) }) }))
  } finally {
    setRec((s) => ({ busy: Math.max(0, s.busy - 1) }))
  }
}

// 入夜、结束游戏、换了一局：自动停
useGame.subscribe((s) => {
  if (useRecorder.getState().on && (s.gameState !== 2 || !!s.gameWinner || s.gameID !== gameID)) stopRecording()
})

/** 已经按这份房间信息说过“正在录” */
let told: unknown = null
/** 这次连上以后看过房间里写没写着在录 */
let checked = false
/** 断线前的房间信息：刚连上时还是它，等新的到了再看，不然看到的是断线前的 */
let stale: unknown = null
// 房间里还写着在录（刷新了页面、上次没来得及告诉房间）：这台没在录就改回来。每次连上只看一次：
// 同一局开了两个页面、另一页真的在录时，两页一个说没录、一个说在录，会来回改个不停，玩家手机一直收
useHost.subscribe((s) => {
  if (s.status !== 'online' || !s.room) { checked = false; stale = s.room; return }
  if (s.room === stale) return
  const on = useRecorder.getState().on
  if (!checked) {
    checked = true
    if (s.room.recording && !on) setRoomRecording(false)
  }
  // 先开始录、后开的房间，或者断线时开始录的：告诉房间，玩家手机上要一直写着“说书人正在录音”
  if (on && !s.room.recording && !s.room.ended && s.room !== told) { told = s.room; setRoomRecording(true) }
})
