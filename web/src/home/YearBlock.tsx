// 帖子里分享的年度总结。和 PostParts 分开放：首页也用 PostParts，不该为它下载成就表
import { lazy, Suspense } from 'react'
import { fromYearCard } from '../account/yearCard'
import { NIGHT_SKY } from '../account/yearReviewSky'
import type { PostAuthor, YearCard } from '../game/community'
import { rounded } from '../ui/kit'
import { t } from '../i18n'

const Poster = lazy(() => import('../account/YearPoster').then((m) => ({ default: m.YearPosterView })))

/** 年度总结：列表里是一条夜空横幅（称号和几个数），帖子页里是整张图 */
export function YearBlock({ card, author, full = false }: { card: YearCard; author: PostAuthor; full?: boolean }) {
  const r = fromYearCard(card)
  const wait = <span style={{ ...rounded(14, 700), display: 'block', padding: 40, textAlign: 'center', borderRadius: 14, background: NIGHT_SKY, color: '#f6f1e2' }}>{t('正在读取…')}</span>
  if (full) return <div style={{ borderRadius: 14, overflow: 'hidden' }}><Suspense fallback={wait}><Poster user={{ username: author.name, avatar: author.avatar }} r={r} /></Suspense></div>
  const facts = [
    r.games ? t('玩了 {n} 局', { n: r.games }) : '', r.games ? t('胜率 {p}%', { p: Math.round((r.wins / r.games) * 100) }) : '',
    r.host ? t('带了 {n} 局', { n: r.host.games }) : '', r.topRole && r.topRole.games >= 2 ? t('本命 {role}', { role: r.topRole.role }) : '',
  ].filter(Boolean)
  return (
    <span style={{ display: 'flex', flexDirection: 'column', gap: 5, padding: '15px 16px', borderRadius: 14, background: NIGHT_SKY, color: '#f6f1e2' }}>
      <span style={{ ...rounded(13, 800), color: '#f0c98a' }}>{t('{year} 年度称号', { year: r.year })}</span>
      <span style={{ ...rounded(22, 900), lineHeight: 1.2 }}>{r.title.name}</span>
      <span style={{ ...rounded(14, 600), lineHeight: 1.5, color: 'rgba(246,241,226,0.8)' }}>{r.title.ability}</span>
      <span style={{ ...rounded(13.5, 800), marginTop: 4, display: 'flex', flexWrap: 'wrap', gap: '2px 14px' }}>{facts.map((f) => <span key={f}>{f}</span>)}</span>
    </span>
  )
}
