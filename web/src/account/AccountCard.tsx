// 首页的账号（玩家页、说书人开始页都有）：登录了右上角一个小牌子写战绩概况；没登录时首页那一列多一行“登录”。点开都是账号页
import { lazy, Suspense, useEffect, useState } from 'react'
import { accountAvailable, counted, fetchHosted, fetchPlays, useAccount } from '../net/account'
import { SFIcon } from '../ui/SFIcon'
import { rounded } from '../ui/kit'
import { t } from '../i18n'

// 头像的图标不放进首屏，用到时才下载，没下载好先画人形图标
const AvatarLazy = lazy(() => import('./avatars').then((m) => ({ default: m.Avatar })))

/** 战绩概况：说书人写带过几局，玩家写打了几局、胜率。没登录、隐藏了战绩、还没取回来是 null */
function useStatsLine(storyteller: boolean): string | null {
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
    return () => { alive = false }
  }, [showStats, storyteller])
  return sub
}

/** 首页右上角：头像和战绩概况（没有战绩可写就写用户名）。没登录不显示，登录在首页那一列里（useLoginHint） */
export function AccountChip({ onOpen, storyteller = false }: { onOpen: () => void; storyteller?: boolean }) {
  const user = useAccount((s) => s.user)
  const sub = useStatsLine(storyteller)
  if (!accountAvailable() || !user) return null
  return (
    <button onClick={onOpen} aria-label={t('账号')} style={{
      ...rounded(13, 700), display: 'flex', alignItems: 'center', gap: 7, flexShrink: 1, minWidth: 0, maxWidth: '55%',
      padding: '4px 11px 4px 4px', borderRadius: 999, background: 'var(--paper)', color: 'var(--ink)',
    }}>
      {user?.avatar ? (
        <Suspense fallback={<SFIcon name="person.crop.circle" size={28} />}><AvatarLazy avatar={user.avatar} name={user.username} size={28} /></Suspense>
      ) : <SFIcon name="person.crop.circle" size={28} />}
      <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{sub ?? user.username}</span>
    </button>
  )
}

/** 没登录时首页那一列里的“登录”：写登录了有什么用 */
export function useLoginHint(storyteller: boolean): string {
  const user = useAccount((s) => s.user)
  if (!accountAvailable() || user) return ''
  return storyteller ? t('登录后存档自动同步') : t('登录账号，可以记下每局的角色和输赢')
}
