// 复盘页的“公聊”：白天录下来转成的文字（game/transcript.ts），按天分开，每段写几点几分
import type { TranscriptLine } from '../game/transcript'
import { phaseText } from '../game/phase'
import { rounded } from '../ui/kit'
import { SFIcon } from '../ui/SFIcon'
import { t } from '../i18n'

const time = (at: number) => { const d = new Date(at); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` }

export function TranscriptView({ lines }: { lines: TranscriptLine[] }) {
  const days: { phase: string; lines: TranscriptLine[] }[] = []
  for (const l of lines) {
    const last = days[days.length - 1]
    if (last && last.phase === l.phase) last.lines.push(l)
    else days.push({ phase: l.phase, lines: [l] })
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ ...rounded(13, 600), color: 'color-mix(in srgb, var(--ink) 60%, transparent)', lineHeight: 1.4 }}>
        {t('白天录下的公聊，机器自动转成文字，分不出是谁说的，会有错字。AI 复盘会拿来参考。')}
      </div>
      {days.map((d, i) => (
        <div key={i} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ ...rounded(17, 900), display: 'flex', alignItems: 'center', gap: 6 }}>
            <SFIcon name="sun.max.fill" size={17} weight="black" />{phaseText(d.phase)}
          </div>
          {d.lines.map((l) => (
            <div key={l.at} className="selectable-text" style={{ display: 'flex', gap: 10, padding: '8px 12px', borderRadius: 12, background: 'var(--paper)' }}>
              <span style={{ ...rounded(13, 700), color: 'color-mix(in srgb, var(--ink) 55%, transparent)', flexShrink: 0, paddingTop: 2 }}>{time(l.at)}</span>
              <span style={{ ...rounded(15, 500), lineHeight: 1.5, minWidth: 0 }}>{l.text}</span>
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}
