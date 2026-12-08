// 首页底下的账号卡片（玩家页、说书人开始页都有）：没登录是登录入口，登录了写战绩概况，点开是账号页
import { useEffect, useState } from 'react'
import { accountAvailable, counted, fetchHosted, fetchPlays, useAccount } from '../net/account'
import { SFIcon } from '../ui/SFIcon'
import { rounded } from '../ui/kit'
import { t } from '../i18n'

/** storyteller：说书人开始页，写带过几局；玩家页写打了几局、胜率 */
export function AccountCard({ onOpen, storyteller = false, style }: { onOpen: () => void; storyteller?: boolean; style?: React.CSSProperties }) {
  const user = useAccount((s) => s.user)
  const [sub, setSub] = useState<string | null>(null)
  const showStats = !!user && !user.hideStats
  useEffect(() => {
    setSub(null)
    if (!showStats) return
    let alive = true
    const load = storyteller
      ? fetchHosted().then((h) => {
        const n = counted(h).length
        return n ? t('带过 {n} 局', { n }) : t('还没有带过的局')
      })
      : fetchPlays().then((p) => {
        const wins = p.filter((x) => x.win).length
        return p.length ? t('{games} · 胜率 {rate}%', { games: t('{n} 局', { n: p.length }), rate: Math.round((wins * 100) / p.length) }) : t('还没有战绩')
      })
    load.then((s) => { if (alive) setSub(s) }).catch(() => { /* 取不到就只写用户名 */ })
    // 空闲时把最近几局新达成的成就按现在的规则重算、传给中转（说书人结算页的成就统计用，见 endNotes.ts）
    const idle = window.setTimeout(() => { void import('./endNotes').then((m) => m.syncEndNotes()).catch(() => {}) }, 4000)
    return () => { alive = false; window.clearTimeout(idle) }
  }, [showStats, storyteller])
  if (!accountAvailable()) return null
  const line = !user ? (storyteller ? t('登录后存档自动同步') : t('登录账号，可以记下每局的角色和输赢')) : sub ?? ''
  return (
    <button onClick={onOpen} style={{
      display: 'flex', alignItems: 'center', gap: 12, width: '100%', maxWidth: 420, padding: '12px 14px', textAlign: 'left', flexShrink: 0,
      background: 'var(--paper)', color: 'var(--ink)', borderRadius: 18, border: '3px solid var(--ink)', ...style,
    }}>
      <SFIcon name="person.crop.circle" size={30} />
      <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2, lineHeight: 1.25 }}>
        <span style={{ ...rounded(17, 900), whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{user ? user.username : t('登录')}</span>
        <span style={{ ...rounded(13, 600), opacity: 0.65, minHeight: '1.25em' }}>{line}</span>
      </span>
      <span style={{ ...rounded(14, 800), flexShrink: 0, opacity: 0.8 }}>{showStats ? t('我的战绩') : ''}</span>
      <SFIcon name="chevron.right" size={15} />
    </button>
  )
}
