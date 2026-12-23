// 提名投票面板上的录音（online/recorder.ts）：没在录是分段控件左边一个麦克风按钮，点了选录公聊还是私聊；
// 录着时下面一行红字写录了多久、转了几段，带“录私聊”（录着私聊时是“录公聊”）和“停止”
import { useEffect, useState } from 'react'
import { useGame } from '../game/store'
import { talkWho, talkWhoAll } from '../game/talkWho'
import { useHost } from '../net/host'
import { SetSegments } from '../settings/SettingsKit'
import { canRecord, setRecordWith, startRecording, stopRecording, switchRecording, usesGPT, useRecorder } from './recorder'
import { showAlert } from '../ui/Alert'
import { SeatGrid } from '../ui/SeatGrid'
import { SFIcon } from '../ui/SFIcon'
import { rounded } from '../ui/kit'
import { t } from '../i18n'

const RED = '#d23a3a'

/** 选和几号私聊。只写昵称不写角色：来私聊的人就在旁边看着 */
function WhoWith() {
  const picked = useRecorder((s) => s.with)
  const count = useGame((s) => s.playersAssignedCharacters.length)
  const seats = useHost((s) => s.room?.seats)
  const tiles = Array.from({ length: count }, (_, i) => ({ id: i, label: talkWho(i), sub: seats?.[i]?.name }))
  return <SeatGrid tiles={tiles} picked={picked} onChange={setRecordWith} min={68} />
}

const Note = ({ children }: { children: React.ReactNode }) => (
  <div style={{ ...rounded(14), lineHeight: 1.45, color: 'color-mix(in srgb, currentColor 70%, transparent)', whiteSpace: 'pre-wrap' }}>{children}</div>
)

/** 开始录之前：选公聊还是私聊，私聊选和几号。说明只留一句（2026-12-22 用户嫌一大段像免责声明）：收费在 AI 设置里写着，谁能看玩家手机上写着 */
function StartForm() {
  const secret = useRecorder((s) => s.secret)
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, textAlign: 'left' }}>
      <SetSegments full options={[[0, t('公聊和提名')], [1, t('私聊')]]} value={secret ? 1 : 0} onChange={(v) => useRecorder.setState({ secret: v === 1 })} />
      {secret ? <><div style={rounded(16, 700)}>{t('谁来找你？可以多选，不选也能录')}</div><WhoWith /></> : null}
      <Note>{t('先跟在场的人说一声，录的时候别锁屏。')}</Note>
    </div>
  )
}

function askStart() {
  useRecorder.setState({ secret: false })
  setRecordWith([])
  showAlert({
    title: t('录音转文字'),
    content: <StartForm />,
    buttons: [{ label: t('取消'), role: 'cancel' }, { label: t('开始录音'), action: () => { void startRecording(useRecorder.getState().secret) } }],
  })
}

/** 录着公聊时有人来找：选好和几号就切过去 */
function askSecret() {
  setRecordWith([])
  showAlert({
    title: t('录私聊'),
    content: <div style={{ display: 'flex', flexDirection: 'column', gap: 12, textAlign: 'left' }}><div style={rounded(16, 700)}>{t('谁来找你？可以多选，不选也能录')}</div><WhoWith /><Note>{t('先告诉他正在录音。说完点“录公聊”切回来。')}</Note></div>,
    buttons: [{ label: t('取消'), role: 'cancel' }, { label: t('开始'), action: () => switchRecording(true) }],
  })
}

/** 分段控件左边的麦克风：没在录时点了开始 */
export function RecordButton() {
  const on = useRecorder((s) => s.on)
  if (on || !canRecord()) return null
  return (
    <button
      aria-label={t('录音转文字')}
      onClick={askStart}
      style={{ width: 40, height: 40, flexShrink: 0, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--panel2)', color: 'var(--ink)' }}
    ><SFIcon name="mic" size={18} /></button>
  )
}

const pill: React.CSSProperties = { ...rounded(15, 800), height: 34, padding: '0 12px', borderRadius: 17, background: 'var(--panel2)', whiteSpace: 'nowrap', flexShrink: 0 }

const clock = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** 录着时的一行：红点、录了多久、转了几段（录私聊时写和几号，点了能改），右边切换和“停止” */
export function RecordingBar() {
  const { on, since, busy, done, left, failed, unsent, fellBack, secret, with: withSeats } = useRecorder()
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!on) return
    const id = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [on])
  if (!on) return null
  const status = [
    usesGPT() ? (fellBack ? t('GPT 转不了，改用免费的') : t('GPT 转文字')) : '',
    busy ? t('正在转文字') : done ? t('转出 {n} 段', { n: done }) : t('还没有转出文字'),
    left !== null && left < 30 ? t('今天还能转 {n} 分钟', { n: left }) : '',
  ].filter(Boolean).join('，')
  // 丢了的段要写明，不然说书人以为都录下来了（2026-12-22 用户要的）
  const missed = [
    unsent ? t('连接失败，{n} 段没发出去', { n: unsent }) : '',
    failed ? t('{n} 段没转出来', { n: failed }) : '',
  ].filter(Boolean).join('，')
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '0 6px 6px', padding: '6px 6px 6px 12px', borderRadius: 12, background: `color-mix(in srgb, ${RED} 12%, var(--paper))` }}>
      <span className="rec-dot" style={{ width: 10, height: 10, borderRadius: '50%', background: RED, flexShrink: 0 }} />
      <div style={{ flex: 1, minWidth: 0, lineHeight: 1.25 }}>
        <div style={{ ...rounded(15, 800), color: RED }}>{secret ? t('正在录私聊') : t('正在录公聊')} {clock(now - since)}</div>
        {secret ? (
          <button onClick={() => showAlert({ title: t('和谁私聊'), content: <WhoWith /> })} style={{ ...rounded(13, 700), color: 'var(--ink)', display: 'flex', alignItems: 'center', gap: 4, maxWidth: '100%', padding: '2px 0' }}>
            <span style={{ minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{withSeats.length ? t('和 {who}', { who: talkWhoAll(withSeats) }) : t('选和谁私聊')}</span>
            <SFIcon name="pencil" size={12} />
          </button>
        ) : <div style={{ ...rounded(12, 600), color: 'color-mix(in srgb, var(--ink) 60%, transparent)' }}>{status}</div>}
        {missed ? <div style={{ ...rounded(12, 700), color: RED }}>{missed}</div> : null}
      </div>
      <button onClick={secret ? () => switchRecording(false) : askSecret} style={{ ...pill, color: 'var(--ink)' }}>{secret ? t('录公聊') : t('录私聊')}</button>
      <button onClick={stopRecording} style={{ ...pill, color: RED }}>{t('停止')}</button>
    </div>
  )
}
