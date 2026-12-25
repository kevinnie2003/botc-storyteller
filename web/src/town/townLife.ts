// 小镇这一页从打开到离开要做的事：读剧本或接着上一局、什么时候存档、离开时收尾。
// 界面在 screens/TownScreen.tsx
import { warmIcons } from '../ui/iconData'
import { preloadIcon } from '../ui/iconThumb'
import { useNav } from '../nav'
import { useSetupFlow } from '../setup/flowState'
import { initialGameState, setGame, useGame, type GameState } from '../game/store'
import { defaultCharacter } from '../game/types'
import { loadGameData } from '../game/loadScript'
import { applySaveData, archiveLoad, loadLastGame, makeSaveData, markLoaded, saveGame, saveLastGame, shouldArchive } from '../game/persistence'
import { clearUndo } from '../game/undo'
import { settings, useSettings } from '../settings/store'
import { showAlert } from '../ui/Alert'
import { uuid } from '../game/uuid'
import { resumeHost, stopHost } from '../net/host'
import { runNightAI } from '../ai/nightAuto'
import { prefetchParts } from '../ui/lazyPart'
import { t } from '../i18n'

/** n 个空座位：都活着、都有死人票 */
export function emptySeats(n: number) {
  const fill = <T,>(v: T) => Array.from({ length: n }, () => v)
  return {
    playerCount: n, aliveCount: n,
    playersAssignedCharacters: fill(defaultCharacter),
    playersStates: Array.from({ length: n }, () => []),
    playersIsAlive: fill(true),
    playersHasDeathVote: fill(true),
  }
}

const isNight = (gameState: number) => gameState === 1 || gameState === 3
const errorAlert = (message: string) => showAlert({ title: t('错误'), message, buttons: [{ label: t('确定') }] })

/** 进小镇：读选好的剧本开一局新的，或者接着上一局 */
export function openTown() {
  const nav = useNav.getState()
  const base = { ...initialGameState, predefinedTags: settings().notepadTags }
  if (nav.loadLast) {
    setGame(base)
    let raw: string | null = null
    try { raw = localStorage.getItem('SavedGameState') } catch { /* 读不了就当没有 */ }
    const data = loadLastGame()
    if (data) { applySaveData(data); markLoaded() }
    else errorAlert(raw ? t('读取存档失败。') : t('没有找到存档。'))
    return
  }
  const loaded = loadGameData(nav.playJSON)
  // 没在设置里定几人，就和上一局一样多（2026-12-22，以前是 0 人，每局都要从头加）
  const count = settings().defaultPlayerCount || (nav.demo ? 0 : Math.min(20, loadLastGame()?.playersAssignedCharacters?.length ?? 0))
  // 新手教程的演示小镇用固定的 gameID，saveGame 看到它就不存，不会盖掉上一局
  setGame({ ...base, ...loaded, ...(count > 0 ? emptySeats(count) : {}), gameID: nav.demo ? 'demo' : uuid() })
  if (loaded.alertMessage) errorAlert(loaded.alertMessage)
}

/** 座位上的角色名连成一串：发角色、换角色、加减人时会变 */
const seatKey = (s: GameState) => `${s.playersAssignedCharacters.length}#${s.playersAssignedCharacters.map((c) => c.name).join('\u0000')}`
const everyoneDealt = (s: GameState) => s.playersAssignedCharacters.length > 0 && s.playersAssignedCharacters.every((c) => c.name !== '')

const fetched = new Set<string>()
function prefetch(urls: string[]) {
  for (const url of urls) {
    if (url && !fetched.has(url)) { fetched.add(url); preloadIcon(url) }
  }
}

/**
 * 小镇开着的时候：该存档时存档（换白天黑夜、发角色、记下一次投票、打开说书记录前、每分钟、切到后台），
 * 联机房间连回去，记事本的常用词记进设置。返回离开小镇时要调用的收尾
 */
export function runTown(): () => void {
  openTown()
  prefetchParts()
  resumeHost()
  const first = useGame.getState()
  settings().set('gameIsNight', isNight(first.gameState))
  prefetch([...first.characters, ...first.selectedFabledCharacters].map((c) => c.imageURL))
  // 生成长图、复盘图时要把图标画进去：先在后台取好
  warmIcons(first.characters.map((c) => c.imageURL))

  const stopNightAI = runNightAI()
  const later: number[] = []
  const stop = useGame.subscribe((s, prev) => {
    const phase = s.gameState !== prev.gameState
    if (phase) settings().set('gameIsNight', isNight(s.gameState))
    const voted = s.allLogs !== prev.allLogs && s.allLogs.at(-1)?.type === 5
    if (phase || seatKey(s) !== seatKey(prev) || voted || (s.showArchive && !prev.showArchive)) saveGame()
    if (s.characters !== prev.characters) {
      prefetch(s.characters.map((c) => c.imageURL))
      warmIcons(s.characters.map((c) => c.imageURL))
    }
    if (s.predefinedTags !== prev.predefinedTags && JSON.stringify(s.predefinedTags) !== JSON.stringify(settings().notepadTags)) {
      settings().set('notepadTags', s.predefinedTags)
    }
    // 用 AI 配的版，玩家抽完卡回到小镇时直接接上“AI 补完配版”（只是打开配版看一眼又关掉的不弹）
    if (prev.showSetup && !s.showSetup && s.gameState === 0 && s.aiSetupNotes !== '' && useSetupFlow.getState().step === 'deal' && everyoneDealt(s)) {
      later.push(window.setTimeout(() => setGame({ showAIPostDraw: true }), 600))
    }
  })
  const everyMinute = window.setInterval(saveGame, 60_000)
  const onHide = () => { if (document.visibilityState === 'hidden') saveGame() }
  document.addEventListener('visibilitychange', onHide)
  window.addEventListener('pagehide', saveGame)

  return () => {
    stop()
    stopNightAI()
    later.forEach((id) => window.clearTimeout(id))
    window.clearInterval(everyMinute)
    document.removeEventListener('visibilitychange', onHide)
    window.removeEventListener('pagehide', saveGame)
    settings().set('gameIsNight', false)
    saveGame()
    clearUndo()
    stopHost()
  }
}

/** 点“离开城镇”：确认后回主网站（LeaveTown） */
export function confirmExit() {
  showAlert({
    title: t('离开小镇？'),
    message: shouldArchive(makeSaveData()) ? t('这一局已存好，可以在“说书记录”里载入') : t('还没分好角色，这一局不会保存'),
    buttons: [
      { label: t('取消'), role: 'cancel' },
      { label: t('确定'), role: 'destructive', action: () => { useSettings.getState().set('gameIsNight', false); useNav.setState({ viewNumber: 0, demo: false }) } },
    ],
  })
}

/** 在说书记录里载入另一局：先存好这一局，离开小镇再打开那一局 */
export async function loadArchive(id: string) {
  saveGame()
  const data = await archiveLoad(id)
  if (!data) { errorAlert(t('读取存档失败。')); return }
  useNav.setState({ loadLast: true, viewNumber: 0, stay: true })
  // 离开小镇时还会存一次这一局，等它存完再写入要载入的那一局
  window.setTimeout(() => {
    saveLastGame(data)
    useNav.setState({ viewNumber: 1, stay: false })
  }, 600)
}
