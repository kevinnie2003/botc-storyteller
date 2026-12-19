// 配版时右栏的“设置调整”：剧本里会改配版的角色（男爵这类），场上有的亮着，没有的淡一点
import { useGame } from '../game/store'
import { CachedImage } from '../ui/CachedImage'
import { rounded } from '../ui/kit'
import { t } from '../i18n'

export function ExtraSetup() {
  const playable = useGame((s) => s.playableCharacters)
  const seats = useGame((s) => s.playersAssignedCharacters)
  const inPlay = new Set(seats.map((c) => c.name))
  return (
    <div className="scroll-hidden" style={{ height: '100%', width: '100%', overflowY: 'auto', overflowX: 'hidden', lineHeight: 1.2 }}>
      <div style={{ ...rounded(20, 900), padding: '10px 12px 4px' }}>{t('设置调整')}</div>
      {playable.filter((c) => c.setup).map((c) => (
        <div key={c.id} style={{ display: 'flex', alignItems: 'flex-start', gap: 10, padding: '8px 12px', opacity: inPlay.has(c.name) ? 1 : 0.45 }}>
          <CachedImage url={c.imageURL} size={44} />
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
            <div style={rounded(17, 800)}>{c.name}</div>
            <div style={{ ...rounded(14, 600), color: 'var(--muted)', lineHeight: 1.4 }}>{c.ability}</div>
          </div>
        </div>
      ))}
    </div>
  )
}
