// 年度总结页开没开（账号页的入口、推送通知点开的 ?review= 都用它）。页面本身点开了才下载（YearReview.tsx）
import { lazy, Suspense } from 'react'
import { create } from 'zustand'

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
  return open ? <Suspense fallback={null}><Page onClose={() => useYearReviewOpen.setState(false, true)} /></Suspense> : null
}
