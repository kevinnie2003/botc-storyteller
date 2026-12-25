// 账号页里的年度总结入口：一条夜空横幅，到点前写什么时候揭晓、还有几天，到点后写“点开看看”
import { ChevronRight } from 'lucide-react'
import { rounded } from '../ui/kit'
import { locale, t } from '../i18n'
import { openYearReview, reviewOpen } from './yearReviewOpen'
import { REVIEW_OPENS, REVIEW_YEAR } from './yearReviewTime'
import { NIGHT_SKY } from './yearReviewSky'

export function YearReviewEntry() {
  const now = Date.now()
  const open = reviewOpen(now)
  const days = Math.ceil((REVIEW_OPENS - now) / 86400000)
  // 只写哪天，几点在点开的倒计时页里：手机上旁边还有“还有 {n} 天”，写全了会折行
  const when = new Date(REVIEW_OPENS).toLocaleDateString(locale, { month: 'short', day: 'numeric' })
  return (
    <button onClick={openYearReview} style={{
      display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px', borderRadius: 18, border: '1px solid var(--line)',
      background: NIGHT_SKY, color: '#f6f1e2', textAlign: 'left',
    }}>
      <span style={{ ...rounded(30, 900), color: '#f0c98a', lineHeight: 1 }}>{REVIEW_YEAR}</span>
      <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
        <span style={rounded(18, 900)}>{t('年度总结')}</span>
        <span style={{ ...rounded(13, 700), color: 'rgba(246,241,226,0.75)' }}>
          {open ? t('点开看看你在钟楼里的这一年') : t('{when} 揭晓', { when })}
        </span>
      </span>
      {!open && days > 1 ? <span style={{ ...rounded(14, 900), whiteSpace: 'nowrap', padding: '4px 10px', borderRadius: 999, border: '2px solid rgba(246,241,226,0.6)' }}>{t('还有 {n} 天', { n: days })}</span> : null}
      <ChevronRight size={20} strokeWidth={2.6} />
    </button>
  )
}
