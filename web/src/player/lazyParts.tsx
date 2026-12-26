// 玩家页用到时才下载的部分：账号页和战绩、结算、复盘、旁观、全部角色、笔记、教程、规则；入座后空闲时先下载结算要用的（prefetchEnd）

// 用到时才下载的部分（玩家页打开时只下载入座、收信息要用的）：账号页和战绩、结算页的复盘、全部角色能力。

import { lazy, useState, useEffect, Suspense } from 'react'
import { joinFriendRoom } from './PlayerApp'
import { PushSettings } from './bars'
import { usePlayer } from '../net/player'
import { opened, quietly } from '../errorReport'

// 入座后趁手机闲着先把结算要用的下载好（prefetchEnd），游戏结束时不用等
export const loadAccount = () => import('../account/AccountView')
export const loadStats = () => import('../account/StatsView')
export const loadFinal = () => import('../ai/FinalReview')
export const loadCharacterInfos = () => import('../overlays/AllCharacterInfos')
export const loadPerf = () => import('../online/PerfCard')
export const loadRate = () => import('../online/RateScript')
export const loadSpectator = () => import('./SpectatorStory')
export const AccountViewLazy = lazy(() => opened(loadAccount).then((m) => ({ default: m.AccountView })))
export const EndAchievements = lazy(() => opened(loadStats).then((m) => ({ default: m.EndAchievements })))
export const FinalReview = lazy(() => opened(loadFinal).then((m) => ({ default: m.FinalReview })))
/** 说书人没生成 AI 复盘时玩家用自己的 AI 生成：点开“AI 复盘”那一页才下载 */
export const PlayerRecapMaker = lazy(() => opened(() => import('../ai/PlayerRecap')).then((m) => ({ default: m.PlayerRecapMaker })))
export const PerfFromFinal = lazy(() => opened(loadPerf).then((m) => ({ default: m.PerfFromFinal })))
export const PerfCard = lazy(() => opened(loadPerf).then((m) => ({ default: m.PerfCard })))
export const RateScript = lazy(() => opened(loadRate).then((m) => ({ default: m.RateScript })))
export const SpectatorOrder = lazy(() => opened(loadSpectator).then((m) => ({ default: m.SpectatorOrder })))
export const SpectatorLog = lazy(() => opened(loadSpectator).then((m) => ({ default: m.SpectatorLog })))
export const CharacterInfosPage = lazy(() => opened(loadCharacterInfos).then((m) => ({ default: m.CharacterInfosPage })))
export const SeatNotes = lazy(() => opened(() => import('./SeatNotes')).then((m) => ({ default: m.SeatNotes })))
export const PlayerTour = lazy(() => opened(() => import('./PlayerTour')).then((m) => ({ default: m.PlayerTour })))
export const RulesPage = lazy(() => opened(() => import('../learn/RulesPage')).then((m) => ({ default: m.RulesPage })))
let prefetched = false
export function prefetchEnd() {
  if (prefetched) return
  prefetched = true
  // 没下载下来的（网断了一下）不刷新页面，过一分钟再试
  const run = () => {
    void Promise.all([quietly(loadFinal), quietly(loadStats), quietly(loadPerf), quietly(loadRate)])
      .catch(() => { window.setTimeout(() => { prefetched = false; prefetchEnd() }, 60_000) })
  }
  // 等几秒，别和刚入座时的连接、收件箱抢网速
  setTimeout(() => {
    if ('requestIdleCallback' in window) window.requestIdleCallback(run, { timeout: 8000 })
    else run()
  }, 5000)
}
/** 账号页：第一次打开时才下载，下载好以后一直挂着（关上时有动画） */
export function AccountView(props: React.ComponentProps<typeof AccountViewLazy>) {
  const [used, setUsed] = useState(props.open)
  useEffect(() => { if (props.open) setUsed(true) }, [props.open])
  // 坐在房间里（或在旁观）：好友列表里能邀请不在房间的好友进来
  const inviteCode = usePlayer((s) => (s.code && (s.seat >= 0 || s.watching) ? s.code : undefined))
  if (!used && !props.open) return null
  return <Suspense fallback={null}><AccountViewLazy {...props} settings={<PushSettings />} inviteCode={inviteCode} onJoin={(code) => { props.onClose(); joinFriendRoom(code) }} /></Suspense>
}
