// 说书人这台：
// 1. 玩家录的私聊（player/talkRecorder.ts）由中转用说书人的 OpenAI Key 转（说书人关了网页也照样转），转好的文字中转先存着，
//    说书人这台连上就收到（talkDone），记进这一局的 transcript（标着是几号的手机录的），再告诉中转收下了（ackTalk）。
//    允许私聊录音时把 Key、角色名交给中转（allowPrivateTalk）；AI 设置里换了 Key 再交一次，换成不用 GPT 了就自动关掉。
//    默认允许（2026-12-21 用户定的）：选了 GPT 的说书人连上房间就自动打开，他在这个房间点过“不允许”的不再自动开（localStorage 的 PrivateTalkOff 记房间号）。
//    中转说 Key 不对就停着，改好 Key 接着转。
// 2. 公聊转出来的文字发给旁观的人（私聊的不发）：连上房间时整份发一次，之后只发新增的。
import { game, setGame, useGame } from '../game/store'
import { addLine, cleanTranscript, type TranscriptLine } from '../game/transcript'
import { ackTalk, hostRoomAuth, sendTalkLines, setPrivateTalk, useHost } from '../net/host'
import type { TalkLine } from '../net/protocol'
import { useAISettings, VoiceSettings } from '../ai/providers'
import { talkGPT } from './recorder'
import { showAlert } from '../ui/Alert'
import { t } from '../i18n'

// ——— 私聊录音 ———

/** 允许、不允许玩家录私聊：允许时带上 Key 和这局的角色名，没有 Key 就不能开 */
export function allowPrivateTalk(on: boolean): boolean {
  const code = hostRoomAuth()?.room ?? ''
  try {
    if (on) localStorage.removeItem(OFF_KEY)
    else if (code) localStorage.setItem(OFF_KEY, code)
  } catch { /* 存不了就算了 */ }
  if (!on) return setPrivateTalk(false)
  const gpt = VoiceSettings.usesGPT ? talkGPT() : null
  return gpt ? setPrivateTalk(true, gpt) : false
}

/** 说书人在哪个房间点过“不允许”（那个房间不再自动打开） */
const OFF_KEY = 'PrivateTalkOff'
const turnedOff = (code: string) => { try { return localStorage.getItem(OFF_KEY) === code } catch { return false } }

/** 上一次交给中转的 Key（换了才再交） */
let gaveKey = ''

/** 开着私聊录音时，把现在的 Key、角色名再交一次（连上房间、换了 Key） */
function refreshGPT(force: boolean) {
  const auth = hostRoomAuth()
  const room = useHost.getState().room
  if (!room || !auth || useHost.getState().status !== 'online' || room.ended) return
  const gpt = VoiceSettings.usesGPT ? talkGPT() : null
  // 默认允许：还没开、说书人没在这个房间关过、有 Key 就打开
  if (!room.privateTalk) {
    if (gpt && !turnedOff(auth.room) && setPrivateTalk(true, gpt)) gaveKey = gpt.key
    return
  }
  // 不用 GPT 转了：私聊录音关掉（联机服务的免费额度不够转私聊）
  if (!gpt) { setPrivateTalk(false); gaveKey = ''; return }
  if (!force && gpt.key === gaveKey) return
  if (setPrivateTalk(true, gpt)) gaveKey = gpt.key
}

/** 中转转好的记进这一局，再告诉中转收下了 */
function takeInbox() {
  const lines = useHost.getState().talkInbox
  if (!lines.length || !hostRoomAuth()) return
  setGame((g) => {
    let tr = g.transcript ?? []
    for (const l of lines) {
      const text = cleanTranscript(l.text)
      // 中转重发的（上次收下没送到）不重复记
      if (text && !tr.some((x) => x.private?.seat === l.seat && x.at === l.at && x.text === text)) tr = addLine(tr, { at: l.at, phase: l.phase, text, private: { seat: l.seat, name: l.name } })
    }
    return { transcript: tr }
  })
  useHost.setState({ talkInbox: [] })
  ackTalk(lines.map((l) => l.id))
}

// ——— 公聊文字发给旁观的人 ———

/** 已经发过的公聊（按房间、这一局认） */
let sent: TalkLine[] = []
let sentKey = ''
const strip = (l: TranscriptLine): TalkLine => ({ at: l.at, phase: l.phase, text: l.text })
const same = (a: TalkLine, b: TalkLine) => a.at === b.at && a.text === b.text

function syncTalk(force: boolean) {
  const auth = hostRoomAuth()
  if (!auth || useHost.getState().status !== 'online') return
  const pub = (game().transcript ?? []).filter((l) => !l.private).map(strip)
  const key = `${auth.room}|${game().gameID}`
  const prefix = !force && key === sentKey && sent.length <= pub.length && sent.every((l, i) => same(l, pub[i]))
  if (prefix && sent.length === pub.length) return
  const lines = prefix ? pub.slice(sent.length) : pub
  // 一条消息有长度上限：分几条发，整份重来的只有第一条带 reset
  let ok = true, cur: TalkLine[] = [], len = 0, first = !prefix
  const flush = () => {
    ok = sendTalkLines({ type: 'talkLines', lines: cur, ...(first ? { reset: true as const } : {}) }) && ok
    first = false; cur = []; len = 0
  }
  for (const l of lines) {
    const n = JSON.stringify(l).length + 1
    if (cur.length && len + n > 40_000) flush()
    cur.push(l); len += n
  }
  if (cur.length || first) flush()
  if (ok) { sent = pub; sentKey = key } else sentKey = ''
}

// ——— 什么时候做 ———

let lastStatus = ''
useHost.subscribe((s, prev) => {
  if (s.status !== lastStatus) {
    lastStatus = s.status
    if (s.status === 'online') { syncTalk(true); refreshGPT(true) }
  }
  if (s.room?.privateTalk && !prev.room?.privateTalk) gaveKey = talkGPT()?.key ?? ''
  // 房间信息刚到（连上、换了房间）：默认允许的在这里打开
  if (s.room && s.room.code !== prev.room?.code) refreshGPT(true)
  if (s.talkInbox !== prev.talkInbox) takeInbox()
  if (s.talkBadKey && !prev.talkBadKey) showAlert({ title: t('玩家录的私聊转不了'), message: t('OpenAI 的 Key 不对，请到 AI 设置的“录公聊转文字”里检查。录音先留在联机服务里，改好了接着转。') })
})
useGame.subscribe((s, prev) => {
  if (s.transcript !== prev.transcript) syncTalk(false)
})
useAISettings.subscribe(() => refreshGPT(false))
