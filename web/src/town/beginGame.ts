// 点“开始游戏”（小镇上的大按钮、齿轮面板里的都走这里）
import { startGame } from '../game/actions'
import { game } from '../game/store'
import type { Character } from '../game/types'
import { reportPlay } from '../net/library'
import { useNav } from '../nav'

export function beginGame() {
  startGame()
  // 剧本库的“最热”按开过几局算，教程不算
  if (!useNav.getState().demo) void reportPlay(game().playableCharacters)
}

/** 配好了：五个人以上，每个座位都有角色 */
export const allDealt = (players: Character[]) => players.length >= 5 && players.every((c) => c.name !== '')
