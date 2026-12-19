// 小镇（主界面）：手机是 mobile/MobileTown.tsx，大屏是 town/BigTown.tsx，盖在上面的面板两边共用
import { lazy, Suspense, useEffect, useLayoutEffect } from 'react'
import { warmIcons } from '../ui/iconData'
import { preloadIcon } from '../ui/iconThumb'
import { useNav } from '../nav'
import { initialGameState, setGame, useGame } from '../game/store'
import { defaultCharacter } from '../game/types'
import { loadGameData } from '../game/loadScript'
import { DemoTour } from '../tutorial/DemoTour'
import { applySaveData, archiveLoad, loadLastGame, makeSaveData, markLoaded, saveGame, saveLastGame, shouldArchive } from '../game/persistence'
import { clearUndo } from '../game/undo'
import { settings, useSettings } from '../settings/store'
import { showAlert } from '../ui/Alert'
import { SubMenuView } from '../town/SubMenuView'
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
import { AIAdvisor } from '../ai/AIAdvisor'
import { AIPostDrawSheet } from '../ai/AIPostDrawSheet'
import { uuid } from '../game/uuid'
import { useCompact } from '../ui/compact'
import { MobileTown } from '../mobile/MobileTown'
import { BigTown } from '../town/BigTown'
import { RoomPanel } from '../online/RoomPanel'
import { ReviewView } from '../ai/ReviewView'
import { resendFinal, sendFinal } from '../online/endGame'
import { resumeHost, stopHost, useHost } from '../net/host'
import { t } from '../i18n'

// 结束游戏后的说书人结算（连着战绩、成就的代码）用到时才下载
const HostEndSummary = lazy(() => import('../online/HostEndSummary').then((m) => ({ default: m.HostEndSummary })))

/** iPad 横屏的状态栏和底部横条留出的位置，界面不顶到上下边 */
const SAFE_TOP = 32
const SAFE_BOTTOM = 25

const townCSS = `
@keyframes st-submenu-in { from { opacity: 0; transform: scale(.9) } to { opacity: 1; transform: none } }
@keyframes st-toast-in { from { opacity: 0; transform: translateY(30px) } to { opacity: 1; transform: none } }
@keyframes st-slide-in { from { transform: translateX(100%) } to { transform: none } }
`


/** ZStack 里盖在上面的一层，和 iPad 一样居中摆放，空白处不挡点击 */
function Layer({ z, children }: { z: number; children: React.ReactNode }) {
  return (
    <div style={{
      position: 'absolute', inset: 0, zIndex: z, display: 'flex', alignItems: 'center', justifyContent: 'center',
      pointerEvents: 'none', animation: 'st-fade .3s ease-in-out',
    }}>
      <div style={{ display: 'contents', pointerEvents: 'auto' }}>{children}</div>
    </div>
  )
}

const everyoneHasCharacter = (names: { name: string }[]) => names.length > 0 && names.every((c) => c.name !== '')
const nameKey = (s: { playersAssignedCharacters: { name: string }[] }) => s.playersAssignedCharacters.map((c) => c.name).join('\u0000') + `#${s.playersAssignedCharacters.length}`

const prefetched = new Set<string>()
function prefetchImages(urls: string[]) {
  for (const url of urls) {
    if (!url || prefetched.has(url)) continue
    prefetched.add(url)
    preloadIcon(url)
  }
}

const errorAlert = (message: string) => showAlert({ title: t('错误'), message, buttons: [{ label: t('确定') }] })

/** 载入另一局：先保存当前这一局，再重新打开小镇 */
async function loadArchive(id: string) {
  saveGame()
  const data = await archiveLoad(id)
  if (!data) {
    errorAlert(t('读取存档失败。'))
    return
  }
  useNav.setState({ loadLast: true, viewNumber: 0 })
  // 离开小镇时会再存一次当前这一局，等它存完再写入要载入的那一局
  window.setTimeout(() => {
    saveLastGame(data)
    useNav.setState({ viewNumber: 1 })
  }, 600)
}

function confirmExit() {
  showAlert({
    title: t('确定离开当前城镇吗？'),
    message: shouldArchive(makeSaveData()) ? t('这一局已经存进存档，可以在存档里载入') : t('还没分好角色，这个城镇不会保存'),
    buttons: [
      { label: t('取消'), role: 'cancel' },
      { label: t('确定'), role: 'destructive', action: () => { useSettings.getState().set('gameIsNight', false); useNav.setState({ viewNumber: 0, demo: false }) } },
    ],
  })
}

/** 进小镇：读新剧本，或者载入上一局 */
function initTown() {
  const nav = useNav.getState()
  const base = { ...initialGameState, predefinedTags: settings().notepadTags }
  if (!nav.loadLast) {
    const loaded = loadGameData(nav.playJSON)
    // 按设置预设玩家人数
    const count = settings().defaultPlayerCount
    const seats = count > 0 ? {
      playerCount: count,
      aliveCount: count,
      playersAssignedCharacters: Array.from({ length: count }, () => defaultCharacter),
      playersStates: Array.from({ length: count }, () => []),
      playersIsAlive: Array.from({ length: count }, () => true),
      playersHasDeathVote: Array.from({ length: count }, () => true),
    } : {}
    // 新手教程的演示小镇用固定的 gameID，saveGame 看到它就不存，不会盖掉你的上一局
    setGame({ ...base, ...loaded, ...seats, gameID: nav.demo ? 'demo' : uuid() })
    if (loaded.alertMessage) errorAlert(loaded.alertMessage)
  } else {
    setGame(base)
    const raw = (() => { try { return localStorage.getItem('SavedGameState') } catch { return null } })()
    const data = loadLastGame()
    if (data) { applySaveData(data); markLoaded() }
    else errorAlert(raw ? t('读取存档失败。') : t('没有找到存档。'))
  }
}

export function TownScreen() {
  const gameID = useGame((s) => s.gameID)
  const demo = useNav((s) => s.demo)
  const selectNewCharacter = useGame((s) => s.selectNewCharacter)
  const showMenu = useGame((s) => s.showMenu)
  const selectNewReminder = useGame((s) => s.selectNewReminder)
  const showNotepad = useGame((s) => s.showNotepad)
  const showConversation = useGame((s) => s.showConversation)
  const showAllCharacterInfos = useGame((s) => s.showAllCharacterInfos)
  const showFabledCharactersSelection = useGame((s) => s.showFabledCharactersSelection)
  const showSetup = useGame((s) => s.showSetup)
  const characters = useGame((s) => s.characters)
  // 生成长图、复盘图时要把图标画进去：进小镇就在后台把这个剧本的图标取好（ui/iconData.ts）
  useEffect(() => { warmIcons(characters.map((c) => c.imageURL)) }, [characters])
  const showSettings = useGame((s) => s.showSettings)
  const showArchive = useGame((s) => s.showArchive)
  const showAIAdvisor = useGame((s) => s.showAIAdvisor)
  const showAIPostDraw = useGame((s) => s.showAIPostDraw)
  const compact = useCompact()

  // onAppear / onDisappear，以及各种时候存档
  useLayoutEffect(() => {
    initTown()
    // 说书人联机：这一局开过房间就连回去
    resumeHost()
    const s0 = useGame.getState()
    settings().set('gameIsNight', s0.gameState === 1 || s0.gameState === 3)
    prefetchImages([...s0.characters.map((c) => c.imageURL), ...s0.selectedFabledCharacters.map((c) => c.imageURL)])

    const timers: number[] = []
    const unsub = useGame.subscribe((s, prev) => {
      if (s.gameState !== prev.gameState) {
        // 开始游戏、天亮、入夜时各存一次
        saveGame()
        settings().set('gameIsNight', s.gameState === 1 || s.gameState === 3)
      } else if (nameKey(s) !== nameKey(prev)) {
        // 发角色、换角色、加减人时存一次，保证配完版就有存档
        saveGame()
      } else if (s.allLogs !== prev.allLogs && s.allLogs.at(-1)?.type === 5) {
        // 记下一次投票就存，网页突然没了也不丢
        saveGame()
      }
      // 打开存档前先存一次，列表里就是最新的状态
      if (s.showArchive && !prev.showArchive) saveGame()
      if (s.characters.length !== prev.characters.length) prefetchImages(s.characters.map((c) => c.imageURL))
      // 记事本里新加的常用词也记到设置里
      if (s.predefinedTags !== prev.predefinedTags && JSON.stringify(s.predefinedTags) !== JSON.stringify(settings().notepadTags)) {
        settings().set('notepadTags', s.predefinedTags)
      }
      // 用 AI 配的版，玩家抽完卡回到主界面时，直接接上“AI 补完配版”
      if (!s.showSetup && prev.showSetup && s.gameState === 0 && s.aiSetupNotes !== '' && everyoneHasCharacter(s.playersAssignedCharacters)) {
        timers.push(window.setTimeout(() => setGame({ showAIPostDraw: true }), 600))
      }
    })
    const minute = window.setInterval(saveGame, 60_000)
    const onHide = () => { if (document.visibilityState === 'hidden') saveGame() }
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', saveGame)
    return () => {
      unsub()
      timers.forEach((id) => window.clearTimeout(id))
      window.clearInterval(minute)
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('pagehide', saveGame)
      settings().set('gameIsNight', false)
      saveGame()
      clearUndo()
      stopHost()
    }
  }, [])

  // 连上房间时，结束了的局玩家那边还没结算：补发
  const room = useHost((s) => s.room)
  useEffect(() => { void resendFinal(room) }, [room])

  return (
    <div className={demo ? undefined : 'dot-bg'} style={{ position: 'relative', width: '100%', height: '100%', background: demo ? 'var(--mainbg)' : undefined, color: 'var(--ink)', overflow: 'hidden' }}>
      <style>{townCSS}</style>
      <div style={{ position: 'relative', width: '100%', height: '100%' }}>
        {/* 手机版另有一套摆法（mobile/MobileTown.tsx），下面盖着的面板两边共用 */}
        {compact ? <MobileTown onExit={confirmExit} /> : null}
        {/* 大屏：顶栏、左边座位、右边一栏（town/BigTown.tsx） */}
        {compact ? null : <BigTown onExit={confirmExit} safeTop={SAFE_TOP} safeBottom={SAFE_BOTTOM} />}

        {/* 盖在上面的面板 */}
        {selectNewCharacter ? <Layer z={11}><CharacterSelection /></Layer> : null}
        {showMenu ? <Layer z={10}><SubMenuView /></Layer> : null}
        {selectNewReminder ? <Layer z={12}><TagPicker /></Layer> : null}
        {showNotepad ? <Layer z={13}><Notepad /></Layer> : null}
        {showConversation ? <Layer z={14}><Conversation /></Layer> : null}
        {showAllCharacterInfos ? <Layer z={15}><AllCharacterInfos /></Layer> : null}
        {showFabledCharactersSelection ? <Layer z={16}><FabledSelection /></Layer> : null}
        {showSetup ? <Layer z={17}><SetupView /></Layer> : null}

        {compact ? null : (
          <div style={{ position: 'absolute', left: 0, right: 0, bottom: 24, zIndex: 50, display: 'flex', justifyContent: 'center', pointerEvents: 'none' }}>
            <div style={{ pointerEvents: 'auto' }}><UndoToast /></div>
          </div>
        )}
      </div>

      <AIAdvisor open={showAIAdvisor} onClose={() => setGame({ showAIAdvisor: false })} />
      <AIPostDrawSheet open={showAIPostDraw} onClose={() => setGame({ showAIPostDraw: false })} />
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
  return (
    <ReviewView
      open={open}
      gameID={gameID}
      autoGenerate
      onClose={() => setGame({ showEndReview: false })}
      onRecap={(recap) => { void sendFinal(recap) }}
      summary={(g) => <Suspense fallback={null}><HostEndSummary game={g} /></Suspense>}
    />
  )
}
