// 复盘页的“群聊”：这一局各个群里说过的话（game/groupChat.ts），一个群一段，按第几夜、第几天分开。
// 只有说书人的存档里有，玩家的结算页、战绩里都没有
import type { GroupInfo } from '../net/protocol'
import type { Character, GameLogEntry } from '../game/types'
import { phaseAt } from '../game/groupChat'
import { teamInk } from '../game/teams'
import { PhaseDivider } from '../online/PhaseDivider'
import { rounded } from '../ui/kit'
import { t } from '../i18n'

const time = (at: number) => { const d = new Date(at); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` }

export function GroupChatView({ groups, logs, players, names }: { groups: GroupInfo[]; logs: GameLogEntry[]; players: Character[]; names?: string[] }) {
  const who = (seat: number) => (names?.[seat] ? t('{n}号 {name}', { n: seat + 1, name: names[seat] }) : t('{n}号', { n: seat + 1 }))
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div style={{ ...rounded(13, 600), color: 'color-mix(in srgb, var(--ink) 60%, transparent)', lineHeight: 1.4 }}>
        {t('完整群聊仅对说书人可见，不会发送给玩家。生成 AI 复盘时会酌情摘要。')}
      </div>
      {groups.map((g) => (
        <div key={g.id} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '2px 8px' }}>
            <span style={rounded(19, 900)}>{g.name || t('群聊')}</span>
            <span style={{ ...rounded(13.5, 600), color: 'color-mix(in srgb, var(--ink) 60%, transparent)' }}>{g.seats.map(who).join(t('、'))}</span>
          </div>
          {g.messages.map((m, i) => {
            const phase = phaseAt(logs, m.at), role = players[m.from]
            return (
              <div key={m.id} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {i === 0 || phaseAt(logs, g.messages[i - 1].at) !== phase ? <PhaseDivider phase={phase} at={m.at} /> : null}
                <div className="selectable-text" style={{ display: 'flex', gap: 10, padding: '8px 12px', borderRadius: 12, background: 'var(--paper)' }}>
                  <span style={{ ...rounded(13, 700), color: 'color-mix(in srgb, var(--ink) 55%, transparent)', flexShrink: 0, paddingTop: 1 }}>{time(m.at)}</span>
                  <span style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
                    <span style={{ ...rounded(13, 800), color: role ? teamInk(role.team) : 'color-mix(in srgb, var(--ink) 60%, transparent)' }}>
                      {m.from < 0 ? t('说书人') : [m.by ? t('{n}号 {name}', { n: m.from + 1, name: m.by }) : who(m.from), role?.name].filter(Boolean).join(' · ')}
                    </span>
                    <span style={{ ...rounded(15, 500), lineHeight: 1.5, overflowWrap: 'anywhere' }}>{m.text}</span>
                  </span>
                </div>
              </div>
            )
          })}
        </div>
      ))}
    </div>
  )
}
