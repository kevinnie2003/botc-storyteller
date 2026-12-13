// 私信里每一段的开头：第几夜、第几天写大一点，带月亮或太阳，两边一条线，后面小字写这一段第一条的时间（2026-12-12 用户要阶段更显眼）
import { phaseOrder, phaseText } from '../game/phase'
import { t } from '../i18n'
import { rounded } from '../ui/kit'
import { SFIcon } from '../ui/SFIcon'
import { chatTimeText } from './gameTime'

export function PhaseDivider({ phase, at }: { phase: string; at: number }) {
  const o = phaseOrder(phase)
  const line = <div style={{ flex: 1, height: 2, borderRadius: 1, background: 'color-mix(in srgb, var(--ink) 22%, transparent)' }} />
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 7, padding: '8px 0 2px', color: 'var(--ink)' }}>
      {line}
      {o ? <SFIcon name={o.night ? 'moon.fill' : 'sun.max.fill'} size={15} /> : null}
      <span style={{ ...rounded(17, 900), whiteSpace: 'nowrap' }}>{phase ? phaseText(phase) : t('开局前')}</span>
      <span style={{ ...rounded(12.5, 700), color: 'color-mix(in srgb, currentColor 55%, transparent)', whiteSpace: 'nowrap' }}>{chatTimeText(at)}</span>
      {line}
    </div>
  )
}
