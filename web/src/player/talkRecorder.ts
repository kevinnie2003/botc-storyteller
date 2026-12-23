// 玩家录私聊（2026-12-21 用户要的）：说书人允许了（默认允许）、玩家自己点“录私聊”才录，每 30 秒一段传到房间（net/player.ts 的 uploadTalk），
// 和说书人录的公聊一样由中转转（有说书人的 GPT Key 用 GPT，没有用免费额度，这时先换成 WAV 再传），转完就删掉录音。手机上不留录音。
// 录之前可以选和几号聊（多选，不选也能录），录着时点红条能改，选的跟着这段文字一直带到复盘里。
// 转好的文字记进这一局：说书人允许看魔典的旁观马上看得到，玩家结束后在复盘的“录音”里看。
// 入夜、游戏结束、说书人关掉、离开座位自动停。页面要开着，锁屏会断（回来自动接上，见 online/micChunks.ts）
import { create } from 'zustand'
import { blobToBase64, canRecord, micChunks, toWav } from '../online/micChunks'
import { toastLost } from '../online/toastLost'
import { countTalk, gotTalk, type TalkCount } from '../online/talkCount'
import { setTalking, uploadTalk, usePlayer } from '../net/player'
import type { RoomInfo } from '../net/protocol'
import { showAlert } from '../ui/Alert'
import { uuid } from '../game/uuid'
import { t } from '../i18n'

interface TalkState {
  on: boolean
  /** 停了以后留一行结果（转好几段、失败几段），点了 ✕ 就收起，再录时又有 */
  closed: boolean
  /** 丢了几段是哪个房间的：换了房间从 0 数 */
  room: string
  since: number
  /** 正在传的段数 */
  busy: number
  /** 它们的编号 */
  ids: string[]
  /** 丢了几段（网络不通、试了几次都不行） */
  lost: number
  /** 和几号私聊（从 0 开始，录的人自己选，可以不选，录着时也能改） */
  with: number[]
}

export const useTalk = create<TalkState>(() => ({ on: false, closed: false, room: '', since: 0, busy: 0, ids: [], lost: 0, with: [] }))

/** 我这一局录了几段、转好几段、失败几段：传到房间的由中转数，还没传上去的这台手机数 */
export function useMyTalkCount(): TalkCount {
  const code = usePlayer((s) => s.code)
  const stat = usePlayer((s) => s.talkStat)
  const { room, busy, ids, lost: failed } = useTalk()
  return countTalk(stat, room === code ? { busy, ids, failed } : { busy: 0 })
}

/** 丢了一段：写在录音条上；已经停了的再弹通知条 */
function lost(offline: boolean) {
  useTalk.setState((s) => ({ lost: s.lost + 1 }))
  if (!useTalk.getState().on) toastLost(offline)
}

/** 这一次录音是和谁聊：一段录完时才看，录到一半改了，手上这一段也按改过的算；停了再录是另一份 */
let session: { with: number[] } = { with: [] }

export function setTalkWith(seats: number[]) {
  session.with = seats
  useTalk.setState({ with: seats })
}

/** 现在能不能录私聊：说书人开了、白天、游戏没结束、这个浏览器能录 */
export const talkAllowed = (room: RoomInfo | null | undefined) => !!room?.privateTalk && !room.night && !room.ended && canRecord()

const mic = micChunks<{ phase: string; session: { with: number[] } }>({
  chunkMs: 30_000, bitrate: 24_000,
  meta: () => ({ phase: usePlayer.getState().room?.phase ?? '', session }),
  onChunk: (blob, at, seconds, m) => { void send(blob, seconds, m.phase, at, m.session.with) },
  onLost: () => {
    if (!useTalk.getState().on) return
    stopTalk()
    showAlert({ title: t('私聊录音停了'), message: t('麦克风断开了，重新拿不到。检查麦克风后再点一次录音。') })
  },
})

export async function startTalk() {
  if (useTalk.getState().on) return
  const s = usePlayer.getState()
  if (s.seat < 0 || !talkAllowed(s.room)) return
  session = { with: useTalk.getState().with }
  if (!(await mic.start())) {
    showAlert({ title: t('不能录音'), message: t('没有麦克风权限。请在系统设置里允许这个网页使用麦克风，再点一次。') })
    return
  }
  useTalk.setState((r) => ({ on: true, closed: false, since: Date.now(), ...(r.room === s.code ? {} : { room: s.code, lost: 0 }) }))
  setTalking(true)
}

export function stopTalk() {
  if (!useTalk.getState().on) return
  useTalk.setState({ on: false })
  mic.stop()
  setTalking(false)
}

async function send(blob: Blob, seconds: number, phase: string, at: number, withSeats: number[]) {
  // 每段一个编号：中转收到了、回音没送到时会再传一次，中转按编号认出来，不会转两遍
  const id = uuid()
  useTalk.setState((s) => ({ busy: s.busy + 1, ids: [...s.ids, id] }))
  try {
    // 交出来的一般已经是 WAV（micChunks.ts）；是浏览器录的原样、又要用免费额度转时再换一次
    const file = usePlayer.getState().room?.talkWav && blob.type !== 'audio/wav' ? await toWav(blob).catch(() => blob) : blob
    const audio = await blobToBase64(file)
    let offline = false
    for (let attempt = 0; attempt < 4; attempt++) {
      const r = await uploadTalk(audio, file.type, Math.round(seconds), phase, at, withSeats, id)
      if (!r.error) return
      offline = r.status === 0
      // 断网、传得太快（刚停下时最后一小段）：过一会再传
      if (r.status === 0 || r.error === '传得太快了' || r.error.startsWith('还有很多')) { await new Promise((res) => setTimeout(res, [5000, 10_000, 20_000, 30_000][attempt])); if (gotTalk(usePlayer.getState().talkStat, id)) return; continue } // i18n-ignore 中转的错误文字
      // 说书人关掉了、游戏结束了、不在座位上了、今天的额度用完了：停下来说一声
      // （已经停了的是手上最后那一段，不用再说）
      if (r.status === 400 || r.status === 403 || r.status === 429) {
        useTalk.setState((s) => ({ lost: s.lost + 1 }))
        if (!useTalk.getState().on) return
        stopTalk()
        showAlert({ title: t('私聊录音停了'), message: t(r.error) })
        return
      }
      break
    }
    lost(offline)
  } finally {
    useTalk.setState((s) => ({ busy: Math.max(0, s.busy - 1), ids: s.ids.filter((x) => x !== id) }))
  }
}

// 入夜、游戏结束、说书人关掉、离开座位：自动停。每次连上、坐回座位后告诉中转这台没在录（刷新了页面、上次没来得及说）。
// 刚连上时座位和房间信息还没到，要等都到了再说，不然说书人那边一直写着“正在录”
let ready = false
usePlayer.subscribe((s) => {
  if (useTalk.getState().on && (s.seat < 0 || !talkAllowed(s.room))) stopTalk()
  const now = s.status === 'online' && s.seat >= 0 && !!s.room?.privateTalk
  if (now === ready) return
  ready = now
  if (now && !useTalk.getState().on) setTalking(false)
})
