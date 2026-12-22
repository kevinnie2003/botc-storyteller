// AI 说书的回答里要给玩家看的那一行（【给3号】……，advice.ts 认）：做成一张卡片，开着房间的直接发到他手机，
// 没开的写进记事本。发之前问一句：夜里点错一下，假信息就发出去收不回来了
import { setGame, useGame } from '../game/store'
import { messageStatus, sendText, useHost } from '../net/host'
import { writeTo } from '../online/drafts'
import { openNotepadWith } from '../overlays/Notepad'
import { showAlert } from '../ui/Alert'
import { rounded, STChoice } from '../ui/kit'
import { faint, teamInk } from './common'
import { t } from '../i18n'

/** live：还在往外写，先不给按钮 */
export function SayCard({ seat, text, live }: { seat: number; text: string; live?: boolean }) {
  const role = useGame((s) => s.playersAssignedCharacters[seat])
  const online = useHost((s) => s.status === 'online')
  const taken = useHost((s) => !!s.room?.seats[seat]?.taken)
  const sent = useHost((s) => s.messages.filter((m) => m.seat === seat && m.kind === 'text' && !m.cancelled && m.text === text).at(-1))
  const who = t('{n}号', { n: seat + 1 })
  const send = () => showAlert({
    title: t('发给 {n}号？', { n: seat + 1 }), message: text,
    buttons: [{ label: t('取消'), role: 'cancel' }, { label: t('发送'), action: () => { sendText(seat, text) } }],
  })
  const leave = () => setGame({ showAIAdvisor: false })
  const button = (label: string, run: () => void, main = false, off = false) => (
    <STChoice selected={main} disabled={off} onClick={run} style={{ padding: '8px 14px' }}><span style={rounded(15, 800)}>{label}</span></STChoice>
  )
  return (
    <div style={{ background: 'var(--paper)', borderRadius: 14, padding: '11px 13px', display: 'flex', flexDirection: 'column', gap: 9 }}>
      <div style={{ ...rounded(14, 800), color: faint(64) }}>{t('给 {n}号', { n: seat + 1 })} <span style={{ color: teamInk(role?.team ?? '') }}>{role?.name}</span></div>
      <div style={{ ...rounded(18, 800), lineHeight: 1.45 }}>{text}</div>
      {live ? null : (
        <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          {sent ? <span style={{ ...rounded(15, 800), color: faint(64) }}>{t('已发给 {who}，{status}', { who, status: messageStatus(sent) })}</span>
            : taken ? <>
              {button(t('发给 {n}号', { n: seat + 1 }), send, true, !online)}
              {button(t('修改'), () => { leave(); writeTo(seat, text) }, false, !online)}
            </> : button(t('写进记事本'), () => { leave(); openNotepadWith(text) })}
        </div>
      )}
    </div>
  )
}
