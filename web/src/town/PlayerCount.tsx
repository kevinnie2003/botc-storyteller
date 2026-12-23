// 玩家人数：− 数字 +。右上角“更多”里和配版按钮上面用同一个
import { useGame } from '../game/store'
import { addPlayer, canRemoveLastPlayer, removeLastPlayer } from '../game/actions'
import { SFIcon } from '../ui/SFIcon'
import { rounded } from '../ui/kit'
import { t } from '../i18n'

export function PlayerCount({ label, tour, style }: { label: string; tour?: string; style?: React.CSSProperties }) {
  const count = useGame((s) => s.playerCount)
  const canRemove = useGame((s) => canRemoveLastPlayer(s))
  const step = (off: boolean): React.CSSProperties => ({
    width: 56, height: 46, borderRadius: 12, color: 'var(--ink)', background: 'var(--panel2)',
    display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: off ? 0.3 : 1,
  })
  return (
    <div data-tour={tour} style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '8px 8px 8px 14px', ...style }}>
      <span style={{ ...rounded(18, 700), flex: 1 }}>{label}</span>
      <button aria-label={t('减少一人')} onClick={removeLastPlayer} disabled={!canRemove} style={step(!canRemove)}><SFIcon name="minus" size={22} weight="bold" /></button>
      <span style={{ ...rounded(24, 900), minWidth: 44, textAlign: 'center' }}>{count}</span>
      <button aria-label={t('增加一人')} onClick={addPlayer} disabled={count >= 20} style={step(count >= 20)}><SFIcon name="plus" size={22} weight="bold" /></button>
    </div>
  )
}
