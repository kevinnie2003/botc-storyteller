// 小镇：手机是 mobile/MobileTown.tsx，大屏是 town/BigTown.tsx；点开的各种页面两边共用。
// 打开、存档、离开时做的事在 town/townLife.ts
import { lazy, Suspense, useEffect, useLayoutEffect } from 'react'
import { AI_ON } from '../ai/enabled'
import { useNav } from '../nav'
import { setGame, useGame } from '../game/store'
import { settings } from '../settings/store'
import { DemoTour } from '../tutorial/DemoTour'
import { MoreMenu } from '../town/MoreMenu'
import { UndoToast } from '../town/UndoToast'
import { CharacterSelection } from '../overlays/CharacterSelection'
import { TagPicker } from '../overlays/TagPicker'
import { Notepad } from '../overlays/Notepad'
import { Conversation } from '../overlays/Conversation'
import { AllCharacterInfos } from '../overlays/AllCharacterInfos'
import { FabledSelection } from '../overlays/FabledSelection'
import { SetupView } from '../setup/SetupView'
import { SettingsView } from '../settings/SettingsView'
import { ArchiveView } from '../settings/ArchiveView'
import { useCompact } from '../ui/compact'
import { MobileTown } from '../mobile/MobileTown'
import { BigTown } from '../town/BigTown'
import { RoomPanel } from '../online/RoomPanel'
import { useOpened } from '../ui/useOpened'
import { resendFinal, sendFinal } from '../online/endGame'
import { useHost } from '../net/host'
import { confirmExit, loadArchive, runTown } from '../town/townLife'

// 结束游戏后的说书人结算（连着战绩、成就的代码）用到时才下载
// AI 的页面带着很长的提示词，用到才下载
const AIAdvisor = lazy(() => import('../ai/AIAdvisor').then((m) => ({ default: m.AIAdvisor })))
const AIPostDrawSheet = lazy(() => import('../ai/AIPostDrawSheet').then((m) => ({ default: m.AIPostDrawSheet })))
const ReviewView = lazy(() => import('../ai/ReviewView').then((m) => ({ default: m.ReviewView })))
const HostEndSummary = lazy(() => import('../online/HostEndSummary').then((m) => ({ default: m.HostEndSummary })))

/** iPad 横屏的状态栏和底部横条留出的位置 */
const IPAD_SAFE = { top: 32, bottom: 25 }

const townCSS = `
@keyframes st-submenu-in { from { opacity: 0; transform: scale(.9) } to { opacity: 1; transform: none } }
@keyframes st-toast-in { from { opacity: 0; transform: translateY(30px) } to { opacity: 1; transform: none } }
`

export function TownScreen() {
  const gameID = useGame((s) => s.gameID)
  const demo = useNav((s) => s.demo)
  const showMenu = useGame((s) => s.showMenu)
  const showSettings = useGame((s) => s.showSettings)
  const showArchive = useGame((s) => s.showArchive)
  const showAIAdvisor = useGame((s) => s.showAIAdvisor)
  const showAIPostDraw = useGame((s) => s.showAIPostDraw)
  const compact = useCompact()
  const advisorUsed = useOpened(showAIAdvisor)
  const postDrawUsed = useOpened(showAIPostDraw)

  useLayoutEffect(() => runTown(), [])
  // 连上房间时，结束了的局玩家那边还没结算：补发
  const room = useHost((s) => s.room)
  useEffect(() => { void resendFinal(room) }, [room])

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%', background: 'var(--mainbg)', color: 'var(--ink)', overflow: 'hidden' }}>
      <style>{townCSS}</style>
      {compact
        ? <MobileTown onExit={confirmExit} />
        : <BigTown onExit={confirmExit} safeTop={IPAD_SAFE.top} safeBottom={IPAD_SAFE.bottom} />}

      {/* 点开的页面：各自决定画在哪（手机整页、大屏居中的面板），开着才挂上 */}
      <CharacterSelection />
      <TagPicker />
      <Notepad />
      <Conversation />
      <AllCharacterInfos />
      <FabledSelection />
      <SetupView />
      {showMenu ? <div style={{ position: 'absolute', inset: 0, zIndex: 10 }}><MoreMenu /></div> : null}

      {compact ? null : (
        <div style={{ position: 'absolute', left: 0, right: 0, bottom: 24, zIndex: 50, display: 'flex', justifyContent: 'center', pointerEvents: 'none' }}>
          <div style={{ pointerEvents: 'auto' }}><UndoToast /></div>
        </div>
      )}

      {AI_ON && advisorUsed ? <Suspense fallback={null}><AIAdvisor open={showAIAdvisor} onClose={() => setGame({ showAIAdvisor: false })} /></Suspense> : null}
      {AI_ON && postDrawUsed ? <Suspense fallback={null}><AIPostDrawSheet open={showAIPostDraw} onClose={() => setGame({ showAIPostDraw: false })} /></Suspense> : null}
      <SettingsView open={showSettings} onClose={() => setGame({ showSettings: false, predefinedTags: settings().notepadTags })} />
      {demo ? <DemoTour /> : null}
      <RoomPanel />
      <EndReview />
      <ArchiveView open={showArchive} onClose={() => setGame({ showArchive: false })} currentGameID={gameID} onLoad={(id) => { void loadArchive(id) }} />
    </div>
  )
}

/** 结束游戏后的复盘：刚结束时自动生成 AI 复盘，生成好了发到玩家手机上 */
function EndReview() {
  const open = useGame((s) => s.showEndReview)
  const gameID = useGame((s) => s.gameID)
  if (!useOpened(open)) return null
  return (
    <Suspense fallback={null}><ReviewView
      open={open}
      gameID={gameID}
      autoGenerate
      onClose={() => setGame({ showEndReview: false })}
      onRecap={(recap) => { void sendFinal(recap) }}
      summary={(g) => <Suspense fallback={null}><HostEndSummary game={g} /></Suspense>}
    /></Suspense>
  )
}
