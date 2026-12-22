// 年度总结页开没开（账号页的入口、推送通知点开的 ?review= 都用它）。页面本身点开了才下载（YearReview.tsx）
import { lazy, Suspense } from 'react'
import { create } from 'zustand'
import { useBackLayer } from '../ui/backLayer'
import { REVIEW_OPENS } from './yearReviewTime'

/** 开发时能提前看（只在本机开发服务器上，localStorage 的 YearReviewPreview 设成 1） */
export function reviewOpen(now = Date.now()): boolean {
  if (now >= REVIEW_OPENS) return true
  try { return import.meta.env.DEV && localStorage.getItem('YearReviewPreview') === '1' } catch { return false }
}

export const useYearReviewOpen = create<boolean>(() => false)
export const openYearReview = () => useYearReviewOpen.setState(true, true)

/** 页面打开时调一次：网址里带 review（推送通知点开的）就打开年度总结，用过从网址里去掉 */
export function takeReviewLink() {
  const url = new URL(location.href)
  if (!url.searchParams.has('review')) return
  url.searchParams.delete('review')
  history.replaceState(history.state, '', url.href)
  openYearReview()
}

const Page = lazy(() => import('./YearReviewPage'))

/** 放在两个页面的最外层：打开了才加载 */
export function YearReviewHost() {
  const open = useYearReviewOpen()
  const close = () => useYearReviewOpen.setState(false, true)
  useBackLayer(open, close)
  return open ? <Suspense fallback={null}><Page onClose={close} /></Suspense> : null
}
