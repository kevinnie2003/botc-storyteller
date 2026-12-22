// 复盘页的“公聊”（有私聊时叫“录音”）：录下来转成的文字（game/transcript.ts），按天分开，每段写几点几分；私聊的标着是谁的手机录的
import type { TranscriptLine } from '../game/transcript'
import { phaseText } from '../game/phase'
import { talkWho, talkWhoAll } from '../game/talkWho'
import { rounded } from '../ui/kit'
import { SFIcon } from '../ui/SFIcon'
import { t } from '../i18n'

const time = (at: number) => { const d = new Date(at); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` }

/** “3号 小明”“说书人” */
const recorder = (p: { seat: number; name: string }) => [talkWho(p.seat), p.name].filter(Boolean).join(' ')

/** note：顶上的说明（旁观页用自己的，不提 AI 复盘；空的就不写，说书人在“记录”里看用） */
export function TranscriptView({ lines, note }: { lines: TranscriptLine[]; note?: string }) {
  const days: { phase: string; lines: TranscriptLine[] }[] = []
  for (const l of lines) {
    const last = days[days.length - 1]
    if (last && last.phase === l.phase) last.lines.push(l)
    else days.push({ phase: l.phase, lines: [l] })
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {note === '' ? null : <div style={{ ...rounded(13, 600), color: 'color-mix(in srgb, var(--ink) 60%, transparent)', lineHeight: 1.4 }}>
        {note ?? t('白天录下的公聊，机器自动转成文字，分不出是谁说的，会有错字。AI 复盘会拿来参考。')}
        {lines.some((l) => l.private) ? ' ' + t('标着“私聊”的写着是谁的手机录的、和谁聊。') : ''}
      </div>}
      {days.map((d, i) => (
        <div key={i} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ ...rounded(17, 900), display: 'flex', alignItems: 'center', gap: 6 }}>
            <SFIcon name="sun.max.fill" size={17} weight="black" />{phaseText(d.phase)}
          </div>
          {d.lines.map((l) => (
            <div key={`${l.at}-${l.private?.seat ?? ''}`} className="selectable-text" style={{ display: 'flex', gap: 10, padding: '8px 12px', borderRadius: 12, background: l.private ? 'color-mix(in srgb, #7a5cc0 10%, var(--paper))' : 'var(--paper)' }}>
              <span style={{ ...rounded(13, 700), color: 'color-mix(in srgb, var(--ink) 55%, transparent)', flexShrink: 0, paddingTop: 2 }}>{time(l.at)}</span>
              <span style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
                {l.private ? <span style={{ ...rounded(12, 800), color: '#7a5cc0' }}>{l.private.with?.length
                  ? t('私聊 · {name} 和 {who}', { name: recorder(l.private), who: talkWhoAll(l.private.with) })
                  : t('私聊 · {name} 的手机', { name: recorder(l.private) })}</span> : null}
                <span style={{ ...rounded(15, 500), lineHeight: 1.5 }}>{l.text}</span>
              </span>
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}
