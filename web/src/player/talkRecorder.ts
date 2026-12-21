// 玩家录私聊（2026-12-21 用户要的）：说书人允许了（默认允许）、玩家自己点“录私聊”才录，每 30 秒一段传到房间（net/player.ts 的 uploadTalk），
// 和说书人录的公聊一样由中转转（有说书人的 GPT Key 用 GPT，没有用免费额度，这时先换成 WAV 再传），转完就删掉录音。手机上不留录音。
// 转好的文字记进这一局：旁观的人马上看得到，玩家结束后在复盘的“录音”里看。
// 入夜、游戏结束、说书人关掉、离开座位自动停。页面要开着，锁屏会断（回来自动接上，见 online/micChunks.ts）
import { create } from 'zustand'
import { blobToBase64, canRecord, micChunks, toWav } from '../online/micChunks'
import { setTalking, uploadTalk, usePlayer } from '../net/player'
import type { RoomInfo } from '../net/protocol'
import { showAlert } from '../ui/Alert'
import { t } from '../i18n'

interface TalkState {
  on: boolean
  since: number
  /** 传上去了几段 */
  sent: number
  /** 正在传的段数 */
  busy: number
}

export const useTalk = create<TalkState>(() => ({ on: false, since: 0, sent: 0, busy: 0 }))

/** 现在能不能录私聊：说书人开了、白天、游戏没结束、这个浏览器能录 */
export const talkAllowed = (room: RoomInfo | null | undefined) => !!room?.privateTalk && !room.night && !room.ended && canRecord()

const mic = micChunks<string>({
  chunkMs: 30_000, minVoiced: 0.08, bitrate: 24_000,
  meta: () => usePlayer.getState().room?.phase ?? '',
  onChunk: (blob, at, seconds, phase) => { void send(blob, seconds, phase, at) },
  onLost: () => stopTalk(),
})

export async function startTalk() {
  if (useTalk.getState().on) return
  const s = usePlayer.getState()
  if (s.seat < 0 || !talkAllowed(s.room)) return
  if (!(await mic.start())) {
    showAlert({ title: t('不能录音'), message: t('没有麦克风权限。请在系统设置里允许这个网页使用麦克风，再点一次。') })
    return
  }
  useTalk.setState({ on: true, since: Date.now(), sent: 0 })
  setTalking(true)
}

export function stopTalk() {
  if (!useTalk.getState().on) return
  useTalk.setState({ on: false })
  mic.stop()
  setTalking(false)
}

async function send(blob: Blob, seconds: number, phase: string, at: number) {
  useTalk.setState((s) => ({ busy: s.busy + 1 }))
  try {
    // 用免费额度转（说书人没给 GPT Key）：Cloudflare 的 Whisper 只认得 WAV
    const file = usePlayer.getState().room?.talkWav && blob.type !== 'audio/wav' ? await toWav(blob).catch(() => blob) : blob
    const audio = await blobToBase64(file)
    for (let attempt = 0; attempt < 4; attempt++) {
      const r = await uploadTalk(audio, file.type, Math.round(seconds), phase, at)
      if (!r.error) { useTalk.setState((s) => ({ sent: s.sent + 1 })); return }
      // 断网、传得太快（刚停下时最后一小段）：过一会再传
      if (r.status === 0 || r.error === '传得太快了' || r.error.startsWith('还有很多')) { await new Promise((res) => setTimeout(res, [5000, 10_000, 20_000, 30_000][attempt])); continue } // i18n-ignore 中转的错误文字
      // 说书人关掉了、游戏结束了、不在座位上了、今天的额度用完了：停下来说一声
      // （已经停了的是手上最后那一段，不用再说）
      if ((r.status === 400 || r.status === 403 || r.status === 429) && useTalk.getState().on) {
        stopTalk()
        showAlert({ title: t('私聊录音停了'), message: t(r.error) })
      }
      return
    }
  } finally {
    useTalk.setState((s) => ({ busy: Math.max(0, s.busy - 1) }))
  }
}

// 入夜、游戏结束、说书人关掉、离开座位：自动停。重新连上时告诉中转这台没在录（刷新了页面、上次没来得及说）
let lastStatus = ''
usePlayer.subscribe((s) => {
  if (useTalk.getState().on && (s.seat < 0 || !talkAllowed(s.room))) stopTalk()
  if (s.status !== lastStatus) {
    lastStatus = s.status
    if (s.status === 'online' && s.seat >= 0 && s.room?.privateTalk && !useTalk.getState().on) setTalking(false)
  }
})
