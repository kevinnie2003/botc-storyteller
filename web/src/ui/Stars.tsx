// 五颗星：给剧本打分用（剧本详情页、结算页）
import { SFIcon } from './SFIcon'
import { t } from '../i18n'

/** value 是现在几星，0 是还没打；gap 是每颗左右留多宽，点得准 */
export function Stars({ value, onPick, size = 26, gap = 4 }: { value: number; onPick: (stars: number) => void; size?: number; gap?: number }) {
  return (
    <div role="group" aria-label={t('我的评分')} style={{ display: 'flex', margin: `0 -${gap}px` }}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} aria-label={t('{n} 星', { n })} aria-pressed={value === n} onClick={() => onPick(n)} style={{
          display: 'flex', padding: `8px ${gap}px`, color: n <= value ? 'var(--ink)' : 'color-mix(in srgb, var(--ink) 38%, transparent)',
        }}><SFIcon name={n <= value ? 'star.fill' : 'star'} size={size} /></button>
      ))}
    </div>
  )
}
