// 取数据时的“正在读取”和“读不出来”：主网站各处（剧本库、社区、好友、后台）用同一种样子，连不上网时都能点“再试一次”
import { t } from '../i18n'
import { rounded } from './kit'
import { SFIcon } from './SFIcon'

/** error 空着就是正在读取；compact 用在卡片里（一行，不占地方） */
export function LoadState({ error, onRetry, compact, style }: { error?: string; onRetry?: () => void; compact?: boolean; style?: React.CSSProperties }) {
  const muted: React.CSSProperties = { ...rounded(compact ? 14 : 15, 600), color: 'var(--muted)' }
  if (!error) return <div style={{ ...muted, textAlign: 'center', padding: compact ? '14px 0' : 40, ...style }}>{t('正在读取…')}</div>
  const retry = onRetry ? (
    <button onClick={onRetry} style={{ ...rounded(14.5, 800), height: 36, padding: '0 16px', borderRadius: 999, background: 'var(--panel2)', color: 'var(--ink)', flexShrink: 0 }}>{t('再试一次')}</button>
  ) : null
  if (compact) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 0', ...style }}>
        <SFIcon name="wifi.slash" size={18} style={{ color: 'var(--muted)', flexShrink: 0 }} />
        <span style={{ ...muted, flex: 1, minWidth: 0 }}>{error}</span>
        {retry}
      </div>
    )
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, textAlign: 'center', padding: '40px 20px', ...style }}>
      <SFIcon name="wifi.slash" size={30} style={{ color: 'var(--muted)' }} />
      <span style={{ ...muted, maxWidth: 300, lineHeight: 1.5 }}>{error}</span>
      {retry}
    </div>
  )
}
