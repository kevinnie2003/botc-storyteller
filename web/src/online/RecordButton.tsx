// 提名投票面板上的“录公聊”（online/recorder.ts）：没在录是分段控件左边一个麦克风按钮，录着时下面一行红字写录了多久、转了几段，带“停止”
import { useEffect, useState } from 'react'
import { canRecord, startRecording, stopRecording, usesGPT, useRecorder } from './recorder'
import { showAlert } from '../ui/Alert'
import { SFIcon } from '../ui/SFIcon'
import { rounded } from '../ui/kit'
import { t } from '../i18n'

const RED = '#d23a3a'

function askStart() {
  showAlert({
    title: t('录公聊转文字？'),
    message: t('白天的公聊和提名会录下来，转成文字存在这一局里，给 AI 复盘参考。手机上不留录音，转完就删掉。入夜自动停。开着房间时旁观的人马上看得到，游戏结束后玩家也看得到。\n\n录之前请告诉在场的人。开着房间时，玩家手机上会一直写着“说书人正在录音”。录的时候这一页要开着，锁屏会断。') + (usesGPT() ? '\n\n' + t('AI 设置里选了用 GPT 转文字，按 OpenAI 的价格收费（大约每分钟 0.45 美分（约 3 分钱））。') : ''),
    buttons: [{ label: t('取消'), role: 'cancel' }, { label: t('开始录音'), action: () => { void startRecording() } }],
  })
}

/** 分段控件左边的麦克风：没在录时点了开始 */
export function RecordButton() {
  const on = useRecorder((s) => s.on)
  if (on || !canRecord()) return null
  return (
    <button
      aria-label={t('录公聊')}
      onClick={askStart}
      style={{ width: 40, height: 40, flexShrink: 0, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--panel2)', color: 'var(--ink)' }}
    ><SFIcon name="mic" size={18} /></button>
  )
}

const clock = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** 录着时的一行：红点、录了多久、转了几段，右边“停止” */
export function RecordingBar() {
  const { on, since, busy, done, left } = useRecorder()
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!on) return
    const id = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [on])
  if (!on) return null
  const status = [
    usesGPT() ? t('GPT 转文字') : '',
    busy ? t('正在转文字') : done ? t('转出 {n} 段', { n: done }) : t('还没有转出文字'),
    left !== null && left < 30 ? t('今天还能转 {n} 分钟', { n: left }) : '',
  ].filter(Boolean).join('，')
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '0 6px 6px', padding: '6px 6px 6px 12px', borderRadius: 12, background: `color-mix(in srgb, ${RED} 12%, var(--paper))` }}>
      <span className="rec-dot" style={{ width: 10, height: 10, borderRadius: '50%', background: RED, flexShrink: 0 }} />
      <div style={{ flex: 1, minWidth: 0, lineHeight: 1.25 }}>
        <div style={{ ...rounded(15, 800), color: RED }}>{t('正在录公聊')} {clock(now - since)}</div>
        <div style={{ ...rounded(12, 600), color: 'color-mix(in srgb, var(--ink) 60%, transparent)' }}>{status}</div>
      </div>
      <button onClick={stopRecording} style={{ ...rounded(15, 800), height: 34, padding: '0 14px', borderRadius: 17, background: 'var(--panel2)', color: RED }}>{t('停止')}</button>
    </div>
  )
}
