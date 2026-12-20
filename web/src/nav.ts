// 开始页和小镇之间的切换。
// 单独放一个文件：改 App.tsx 时热更新不会把这里的状态清掉
import { create } from 'zustand'
import { hasHandoff } from './game/handoff'

export interface AppNav {
  /** 0 开始页，1 小镇 */
  viewNumber: number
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
 * 再打开直接回到这一局（和玩家页重进回到房间一样），不用再点“开始游戏”“继续上一局”。
 * 点“离开城镇”回到开始页时清掉。演示小镇不记。存档本身切到后台时就存好了（TownScreen 的 saveGame）
 */
const RESUME_KEY = 'ResumeTown'
function resumeTown(): boolean {
  // 点了别人分享的剧本链接（net/library.ts 的 scriptLink）：先看剧本。记着的留着，看完刷新或者点“继续上一局”还能回去
  if (new URLSearchParams(location.search).has('script')) return false
  // 剧本工坊做好了剧本来开局（game/handoff.ts）：到开始页取出来开新的一局
  if (hasHandoff()) return false
  try { return localStorage.getItem(RESUME_KEY) === '1' && !!localStorage.getItem('SavedGameState') } catch { return false }
}

const resume = resumeTown()
export const useNav = create<AppNav>(() => ({ viewNumber: resume ? 1 : 0, loadLast: resume, playJSON: [], demo: false, demoMode: 'hold' }))

useNav.subscribe((s) => {
  try {
    if (s.viewNumber === 1 && !s.demo) localStorage.setItem(RESUME_KEY, '1')
    else localStorage.removeItem(RESUME_KEY)
  } catch { /* 存不了就算了 */ }
})
