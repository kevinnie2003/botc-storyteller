// 年度总结页（2026-12-18 用户要的）：到点以前是大字倒计时，到点以后按战绩画一张图（YearPoster.tsx），能保存、分享。
// 账号页的入口和推送通知（?review=）都打开这一页；要登录才有战绩
import { useEffect, useState } from 'react'
import { useAccount, fetchHosted, fetchPlays } from '../net/account'
import { LoginOptions } from './EmailLogin'
import { Sheet } from '../ui/Sheet'
import { LoadState } from '../ui/LoadState'
import { rounded, STPageHeader } from '../ui/kit'
import { useCompact } from '../ui/compact'
import { locale, t } from '../i18n'
import { ImagePreview } from './ShareStats'
import { yearReview } from './yearReview'
import { reviewOpen } from './yearReviewOpen'
import { REVIEW_OPENS, REVIEW_YEAR } from './yearReviewTime'
import { renderYearPoster, Stars } from './YearPoster'
import { NIGHT_SKY } from './yearReviewSky'

export default function YearReviewPage({ onClose }: { onClose: () => void }) {
  return (
    <Sheet open onClose={onClose} width="min(calc(100vw - 48px), 560px)">
      <Content onClose={onClose} />
    </Sheet>
  )
}

function Content({ onClose }: { onClose: () => void }) {
  const compact = useCompact()
  const [now, setNow] = useState(Date.now())
  const open = reviewOpen(now)
  useEffect(() => {
    if (open) return
    const id = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [open])
  const title = t('{year} 年度总结', { year: REVIEW_YEAR })
  if (open) return <Review title={title} onClose={onClose} />
  return (
    <div style={{ flex: 1, minHeight: 0, padding: compact ? '12px 16px 16px' : '28px 28px 24px', display: 'flex', flexDirection: 'column', gap: 16 }}>
      <STPageHeader title={title} onClose={onClose} />
      <Countdown now={now} />
    </div>
  )
}

const two = (n: number) => String(n).padStart(2, '0')

/** 还没到点：夜空里的大字倒计时 */
function Countdown({ now }: { now: number }) {
  const signedIn = useAccount((s) => !!s.user)
  const left = Math.max(0, REVIEW_OPENS - now)
  const days = Math.floor(left / 86400000)
  const h = Math.floor(left / 3600000) % 24
  const m = Math.floor(left / 60000) % 60
  const s = Math.floor(left / 1000) % 60
  const when = new Date(REVIEW_OPENS).toLocaleString(locale, { month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' })
  const light = '#f6f1e2'
  const soft = 'rgba(246,241,226,0.72)'
  return (
    <div style={{
      flex: 1, minHeight: 360, position: 'relative', overflow: 'hidden', borderRadius: 24, border: '1px solid var(--line)',
      background: NIGHT_SKY, color: light, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 18, padding: 24, textAlign: 'center',
    }}>
      <Stars count={46} seed={7} />
      <div style={{ position: 'relative', ...rounded(64, 900), lineHeight: 1, letterSpacing: 2 }}>{REVIEW_YEAR}</div>
      <div style={{ position: 'relative', ...rounded(18, 800), color: soft }}>{t('你在钟楼里的这一年，马上揭晓')}</div>
      <div style={{ position: 'relative', display: 'flex', alignItems: 'flex-end', gap: 14, marginTop: 8 }}>
        {days > 0 ? <Unit n={String(days)} label={t('天')} /> : null}
        <Unit n={two(h)} label={t('时')} />
        <Unit n={two(m)} label={t('分')} />
        <Unit n={two(s)} label={t('秒')} />
      </div>
      <div style={{ position: 'relative', ...rounded(15, 700), color: soft, lineHeight: 1.5 }}>
        {t('{when} 揭晓', { when })}
        <br />
        {signedIn ? t('到时会推送通知（要开着通知）') : t('登录后才有你的年度总结')}
      </div>
    </div>
  )
}

function Unit({ n, label }: { n: string; label: string }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
      <span style={{ ...rounded(44, 900), lineHeight: 1, fontVariantNumeric: 'tabular-nums' }}>{n}</span>
      <span style={{ ...rounded(14, 800), color: 'rgba(246,241,226,0.72)' }}>{label}</span>
    </div>
  )
}

/** 到点了：取战绩、画图；没登录的先登录 */
function Review({ title, onClose }: { title: string; onClose: () => void }) {
  const compact = useCompact()
  const user = useAccount((s) => s.user)
  const [image, setImage] = useState<Blob | null>(null)
  const [error, setError] = useState('')
  const [tries, setTries] = useState(0)
  // 只看是不是换了账号：账号信息刷新一次（换头像、同步存档）不用重画
  const userId = user?.id
  useEffect(() => {
    const me = useAccount.getState().user
    if (!userId || !me) return
    let alive = true
    setError('')
    // 带的局没取到也算没取到：以前当成没带过，说书人的图就少了一半
    Promise.all([fetchPlays(), fetchHosted()])
      .then(async ([plays, hosted]) => {
        const r = yearReview(plays, hosted)
        const blob = await renderYearPoster(me, r)
        if (!alive) return
        if (blob) setImage(blob)
        else setError(t('没有画出来，请再试一次。'))
      })
      .catch((e: Error) => { if (alive) setError(e.message) })
    return () => { alive = false }
  }, [userId, tries])
  if (user && image) {
    return <ImagePreview image={image} name={t('{name}的{year}年度总结.png', { name: user.username, year: REVIEW_YEAR })} title={title} shareTitle={title} onClose={onClose} />
  }
  return (
    <div style={{ flex: 1, minHeight: 0, padding: compact ? '12px 16px 16px' : '28px 28px 24px', display: 'flex', flexDirection: 'column', gap: 16 }}>
      <STPageHeader title={title} onClose={onClose} />
      {user && error ? <LoadState error={error} onRetry={() => setTries((n) => n + 1)} /> : (
        <div style={{ ...rounded(17, 700), lineHeight: 1.5 }}>{!user ? t('登录后才有你的年度总结') : t('正在生成你的年度总结…')}</div>
      )}
      {user ? null : <LoginOptions />}
    </div>
  )
}
