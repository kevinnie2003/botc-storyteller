// 全局标签 + 座位（卡片、圆桌、名册三种摆法，设置里选）
import { useGame } from '../game/store'
import { useSettings } from '../settings/store'
import type { Reminder } from '../game/types'
import { teamIdColor } from '../game/teams'
import { getImageURL, openTagPicker } from '../game/actions'
import { SFIcon } from '../ui/SFIcon'
import { useChipPress } from './chipMenu'
import { rounded } from '../ui/kit'
import { PlayerCard } from './PlayerCard'
import { ReminderChipView } from './SeatCardView'
import { RingView } from './RingView'
import { LedgerView } from './LedgerView'
import { useCompact } from '../ui/compact'
import { t } from '../i18n'

function GlobalChip({ reminder, reminderIndex }: { reminder: Reminder; reminderIndex: number }) {
  const characters = useGame((s) => s.characters)
  const hide = useSettings((s) => s.hideTeamColors)
  const fontScale = useSettings((s) => s.cardFontScale)
  const press = useChipPress('global', reminderIndex)
  return (
    <ReminderChipView
      {...press}
      effect={reminder.effect} imageURL={getImageURL(reminder.from, characters)} color={hide ? 'var(--neutralTeam)' : teamIdColor(reminder.team)}
      number={reminder.playerId} reversed={reminder.isReversed} fontScale={fontScale} compact grayscale={hide}
    />
  )
}

/** 全局标签：一个都没放时只是一个小按钮（排在卡片下面），放了才在最上面一栏 */
function GlobalTags() {
  const globalStates = useGame((s) => s.globalStates)
  const compact = useCompact()
  if (globalStates.length === 0) {
    return (
      <button
        data-tour="globalTags"
        onClick={() => openTagPicker(-2)}
        style={{
          ...rounded(compact ? 14 : 15, 800), color: 'var(--muted)', background: 'var(--panel2)', alignSelf: 'center', display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0,
          height: compact ? 34 : 38, padding: '0 14px 0 10px', borderRadius: 19,
        }}
      >
        <SFIcon name="plus" size={16} weight="bold" />{t('全局标签')}
      </button>
    )
  }
  return (
    <div data-tour="globalTags" className="scroll-hidden" style={{ overflowX: 'auto', overflowY: 'hidden', background: 'var(--paper)', borderRadius: 16, flexShrink: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: compact ? '7px 10px' : '9px 12px', width: 'max-content', minWidth: '100%' }}>
        <div style={{ ...rounded(13, 800), color: 'var(--muted)', flexShrink: 0, marginRight: 4, whiteSpace: 'nowrap' }}>{t('全局标签')}</div>
        {globalStates.map((r, i) => (
          <GlobalChip key={`${i}-${r.from}-${r.effect}`} reminder={r} reminderIndex={i} />
        ))}
        <button
          aria-label={t('加标签')}
          onClick={() => openTagPicker(-2)}
          style={{
            width: 28, height: 28, borderRadius: '50%', color: 'var(--muted)', boxShadow: 'inset 0 0 0 1.5px var(--line)', flexShrink: 0,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}
        >
          <SFIcon name="plus" size={15} weight="bold" />
        </button>
      </div>
    </div>
  )
}

export function PlayersView({ numCols, forceGrid = false }: { numCols: number; forceGrid?: boolean }) {
  const count = useGame((s) => Math.min(s.playersAssignedCharacters.length, s.playersStates.length, s.playersIsAlive.length))
  const total = useGame((s) => s.playersAssignedCharacters.length)
  const chosen = useSettings((s) => s.seatLayout)
  // 新手教程的演示小镇一律用卡片（教程圈的是卡片上的地方）
  const layout = forceGrid ? 'cards' : chosen
  const compact = useCompact()
  const hasGlobal = useGame((s) => s.globalStates.length > 0)
  // 手机版：卡片固定两列，间距小一些；圆桌、名册见 RingView、LedgerView
  if (compact) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, width: '100%' }}>
        {hasGlobal ? <GlobalTags /> : null}
        {layout === 'ring' ? <RingView /> : layout === 'ledger' ? <LedgerView /> : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', alignItems: 'start', gap: 8 }}>
            {Array.from({ length: count }, (_, index) => (
              <div key={index} style={{ display: 'flex', minWidth: 0 }}><PlayerCard index={index} /></div>
            ))}
          </div>
        )}
        {hasGlobal ? null : <GlobalTags />}
      </div>
    )
  }
  const rows = Math.ceil(total / numCols)
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, width: '100%' }}>
      {hasGlobal ? <GlobalTags /> : null}
      {layout === 'ring' ? (
        <RingView />
      ) : layout === 'ledger' ? (
        <LedgerView wide />
      ) : (
        Array.from({ length: rows }, (_, rowIndex) => (
          <div key={rowIndex} style={{ display: 'flex', alignItems: 'stretch', gap: 10 }}>
            {Array.from({ length: numCols }, (_, colIndex) => {
              const index = rowIndex * numCols + colIndex
              return index < count ? (
                <div key={colIndex} style={{ flex: '1 1 0', minWidth: 0, display: 'flex' }}>
                  <PlayerCard index={index} />
                </div>
              ) : (
                <div key={colIndex} style={{ flex: '1 1 0', minWidth: 0 }} />
              )
            })}
          </div>
        ))
      )}
      {hasGlobal ? null : <GlobalTags />}
    </div>
  )
}
