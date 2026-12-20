// 魔典里是不是在小镇里。不在小镇就没有页面可看，回主网站（screens/LeaveTown.tsx）。
// 单独放一个文件：改 App.tsx 时热更新不会把这里的状态清掉
import { create } from 'zustand'
import { hasHandoff } from './game/handoff'
import { GRIMOIRE } from './site'

/** 从主网站点过来看新手教程的（?tutorial=hold 或 phone） */
export const wantsTutorial = () => new URLSearchParams(location.search).get('tutorial')

export interface AppNav {
  /** 0 不在小镇（正要进去，或者正要回主网站），1 小镇。主网站、剧本工坊里一直是 0 */
  viewNumber: number
  /** 先别回主网站：离开小镇只是为了换一局（town/townLife.ts 的 loadArchive），或者还有话要说、有存档要传（net/host.ts 的 movedAway） */
  stay: boolean
  /** 进小镇时载入上一局存档，而不是读新剧本 */
  loadLast: boolean
  /** 新开一局时的剧本 JSON */
  playJSON: Record<string, unknown>[]
  /** 新手教程的演示小镇：不存档，界面上盖一层教程 */
  demo: boolean
  /** 新手教程走哪条路线：hold 是入夜后一一唤醒、举设备给玩家看；phone 是玩家用手机接收信息 */
  demoMode: 'hold' | 'phone'
}

/**
 * 在小镇里时记一下（localStorage 的 ResumeTown）：说书人游戏中途关掉网页、划掉主屏幕 app，
 * 再打开直接回到这一局（和玩家页重进回到房间一样），不用再点“继续带局”。
 * 点“离开城镇”回主网站时清掉。演示小镇不记。存档本身切到后台时就存好了（TownScreen 的 saveGame）
 */
const RESUME_KEY = 'ResumeTown'
function resumeTown(): boolean {
  // 主网站、剧本工坊也用到这个文件（AI 选剧本这些看 viewNumber），它们不进小镇
  if (!location.pathname.startsWith(GRIMOIRE)) return false
  if (wantsTutorial() !== null) return false
  // 主网站、剧本工坊选好了剧本来开局（game/handoff.ts）
  if (hasHandoff()) return false
  try { return localStorage.getItem(RESUME_KEY) === '1' && !!localStorage.getItem('SavedGameState') } catch { return false }
}

const resume = resumeTown()
export const useNav = create<AppNav>(() => ({ viewNumber: resume ? 1 : 0, stay: false, loadLast: resume, playJSON: [], demo: false, demoMode: 'hold' }))

useNav.subscribe((s) => {
  try {
    if (s.viewNumber === 1 && !s.demo) localStorage.setItem(RESUME_KEY, '1')
    else localStorage.removeItem(RESUME_KEY)
  } catch { /* 存不了就算了 */ }
})
