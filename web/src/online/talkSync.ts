// 说书人这台和房间里的录音转文字（2026-12-21 统一的）：说书人录的公聊、私聊（recorder.ts）和玩家录的私聊（player/talkRecorder.ts）都传到房间，
// 由中转统一转（说书人关了网页也照样转）：有说书人的 GPT Key 用 GPT，没有用免费额度。这里做三件事：
// 1. 把转文字设置交给中转（连上房间、改了 AI 设置时；recorder.ts 的 talkSetup：选了 GPT 才带 Key，还有语言、这局的角色名）。
// 2. 中转转好的发回来（talkDone）就记进这一局的 transcript（私聊的标着是几号的手机录的），再告诉中转收下了（ackTalk）。
// 3. 私聊录音默认允许（2026-12-21 用户定的）：连上房间就打开，说书人在这个房间点过“不允许”的不再自动开（localStorage 的 PrivateTalkOff 记房间号）。
// 旁观的人、结束后的玩家看到的文字由中转直接发，不经过这里。
import { setGame } from '../game/store'
import { addLine, cleanTranscript } from '../game/transcript'
import { ackTalk, hostRoomAuth, sendTalkSetup, setPrivateTalk, useHost } from '../net/host'
import { useAISettings } from '../ai/providers'
import { talkSetup, useRecorder, stopRecording } from './recorder'
import { toastLost } from './toastLost'
import { showAlert } from '../ui/Alert'
import { showToast } from '../ui/Toasts'
import { t } from '../i18n'

/** 说书人在哪个房间点过“不允许”（那个房间不再自动打开） */
const OFF_KEY = 'PrivateTalkOff'
const turnedOff = (code: string) => { try { return localStorage.getItem(OFF_KEY) === code } catch { return false } }

/** 允许、不允许玩家录私聊（联机面板里点的） */
export function allowPrivateTalk(on: boolean): boolean {
  const code = hostRoomAuth()?.room ?? ''
  try {
    if (on) localStorage.removeItem(OFF_KEY)
    else if (code) localStorage.setItem(OFF_KEY, code)
  } catch { /* 存不了就算了 */ }
  return setPrivateTalk(on)
}

/** 上一次交给中转的设置（变了才再交） */
let gave = ''

/** 连上房间、改了 AI 设置：交转文字设置；私聊录音默认打开 */
function refresh(force: boolean) {
  const auth = hostRoomAuth()
  const room = useHost.getState().room
  if (!room || !auth || useHost.getState().status !== 'online') return
  const setup = talkSetup()
  const sig = JSON.stringify(setup)
  if ((force || sig !== gave) && sendTalkSetup(setup)) gave = sig
  if (!room.privateTalk && !room.ended && !turnedOff(auth.room)) setPrivateTalk(true)
}

/** 中转转好的记进这一局，再告诉中转收下了 */
function takeInbox() {
  const lines = useHost.getState().talkInbox
  if (!lines.length || !hostRoomAuth()) return
  let mine = 0
  setGame((g) => {
    let tr = g.transcript ?? []
    for (const l of lines) {
      const text = cleanTranscript(l.text)
      // 中转重发的（上次收下没送到）不重复记
      if (!text || tr.some((x) => x.at === l.at && x.text === text && x.private?.seat === l.private?.seat)) continue
      tr = addLine(tr, { at: l.at, phase: l.phase, text, ...(l.private ? { private: l.private } : {}) })
      if (!l.private || l.private.seat < 0) mine++
    }
    return { transcript: tr }
  })
  if (mine && useRecorder.getState().on) useRecorder.setState((s) => ({ done: s.done + mine }))
  useRecorder.setState({ fellBack: lines[lines.length - 1].by === 'free' })
  useHost.setState({ talkInbox: [] })
  ackTalk(lines.map((l) => l.id))
}

let lastStatus = ''
useHost.subscribe((s, prev) => {
  if (s.status !== lastStatus) {
    lastStatus = s.status
    if (s.status === 'online') refresh(true)
  }
  // 房间信息刚到（连上、换了房间）
  if (s.room && s.room.code !== prev.room?.code) refresh(true)
  if (s.talkInbox !== prev.talkInbox) takeInbox()
  // 又丢了一段、又转不了：同一种也要再说（Key 不对、没余额的每次连上都会发来，只说一次）
  const again = s.talkErrors !== prev.talkErrors && s.talkError !== 'badKey' && s.talkError !== 'noMoney'
  if (s.talkError && (s.talkError !== prev.talkError || again)) {
    if (s.talkError === 'badKey') showAlert({ title: t('录音转不了'), message: t('OpenAI 的 Key 不对，请到 AI 设置的“录音转文字”里检查，或者改成“免费（每天限量）”。录音先存着，改好了接着转。') })
    else if (s.talkError === 'noMoney') showAlert({ title: t('录音转不了'), message: t('OpenAI 账户的余额用完了，请到 OpenAI 充值，或者在 AI 设置的“录音转文字”里改成“免费（每天限量）”。录音先存着，改好了接着转。') })
    else if (s.talkError === 'down') showToast({ id: 'talk-down', title: t('暂时转不了文字'), message: t('录音先存着，过一会儿自动再试。') })
    else if (s.talkError === 'lost') toastLost(false)
    else {
      stopRecording()
      showAlert({ title: t('录音停了'), message: t('今天的转文字额度用完了，明天再试') })
    }
  }
})
useAISettings.subscribe(() => refresh(false))
