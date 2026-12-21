// 几个页面打开时该留在哪、去哪。只有主网站有首页：魔典、联机没有要接着的局、房间时都回主网站（2026-12-19 合并的）。
// 根目录：带参数的旧链接到对应的页面去；从主屏幕打开的（manifest 的 start_url 带 app=1）接上没结束的房间、没带完的局
import { phaseLabel } from '../game/phase'
import type { GameLogEntry } from '../game/types'
import { myRoom } from '../net/roomState'
import { GRIMOIRE, HOME, MAKER, ONLINE } from '../site'
import { appJustOpened } from '../native'

/** 说书人没带完的那一局：本机最近的存档，没有胜负。town：关掉时还在小镇里（没点“离开城镇”），再打开魔典直接回到那里 */
export function openGame(): { name: string; town: boolean; /** 中文阶段名，显示时用 phaseText */ phase: string; seats: number } | null {
  try {
    const raw = localStorage.getItem('SavedGameState')
    if (!raw) return null
    const save = JSON.parse(raw) as { winner?: string; playName?: string; gameState?: number; allLogs?: GameLogEntry[]; playersAssignedCharacters?: unknown[] }
    if (save.winner === 'good' || save.winner === 'evil') return null
    return { name: save.playName ?? '', town: localStorage.getItem('ResumeTown') === '1', phase: phaseLabel(save.gameState ?? 0, save.allLogs ?? []), seats: save.playersAssignedCharacters?.length ?? 0 }
  } catch { return null }
}

/** 要转到别的页面就是那个网址，留在主网站是空的 */
export function launchTarget(path: string, search: string): string {
  const q = new URLSearchParams(search)
  if (path !== HOME) return ''
  if (q.has('maker')) return MAKER
  if (q.has('script')) return `${HOME}library/${search}`
  if (q.has('room')) return ONLINE + search
  if (q.has('friend') || q.has('review')) return `${HOME}me/${search}`
  if (!q.has('app') && !appJustOpened()) return ''
  const room = myRoom()
  if (room && !room.ended && !room.old) return ONLINE
  return openGame()?.town ? GRIMOIRE : ''
}

/** 打开魔典：有要开的剧本（?play）、教程（?tutorial=）、没带完的局就留下（空的），别的去主网站。?stay 停在空白页，回归流程和拍图的脚本用 */
export function grimoireTarget(search: string): string {
  const q = new URLSearchParams(search)
  if (['script', 'friend', 'review', 'maker'].some((k) => q.has(k))) return launchTarget(HOME, search)
  if (['play', 'tutorial', 'stay'].some((k) => q.has(k))) return ''
  try { return localStorage.getItem('ResumeTown') === '1' && localStorage.getItem('SavedGameState') ? '' : HOME } catch { return HOME }
}

/** 打开玩家页：带房间号，或者还在哪个房间里就留下，别的去主网站 */
export function onlineTarget(search: string): string {
  const q = new URLSearchParams(search)
  if (q.has('room')) return ''
  if (q.has('friend') || q.has('review')) return launchTarget(HOME, search)
  return myRoom() ? '' : HOME
}

/** 回到本机最近存的那一局：魔典看到 ResumeTown 就直接进小镇（nav.ts） */
export function resumeGame() {
  try { localStorage.setItem('ResumeTown', '1') } catch { /* 存不了，存档本来也没有 */ }
  location.href = GRIMOIRE
}

/** 去玩家页进这个房间（还坐在别的房间里的，那边会问） */
export const joinOnline = (code: string) => { location.href = `${ONLINE}?room=${encodeURIComponent(code)}` }
