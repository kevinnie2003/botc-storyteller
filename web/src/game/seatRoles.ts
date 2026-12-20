// 结束时每个座位的真实身份、阵营和输赢：说书人结束游戏（online/endGame.ts）和站长替说书人结束（home/OwnerPage.tsx）共用，
// 按传进来的局面算，不碰正在带的这一局
import type { GameSaveData } from './types'
import type { SeatRole, Winner } from '../net/protocol'
import { isEvil, trueRoleName } from './rules'

type Seats = Pick<GameSaveData, 'playableCharacters' | 'travelers' | 'characters' | 'playersAssignedCharacters' | 'playersStates'>

export function rolesOf(s: Seats): SeatRole[] {
  const all = [...s.playableCharacters, ...s.travelers, ...s.characters]
  const names = new Set(all.map((c) => c.name).filter(Boolean))
  const held = new Set(s.playersAssignedCharacters.map((c) => c?.name).filter(Boolean))
  return s.playersAssignedCharacters.map((c, i) => {
    const name = trueRoleName(c, s.playersStates[i], names, held)
    // 挂着“是酒鬼”：类型和图标用剧本里酒鬼的，不用手上那张镇民牌的
    const real = name === c.name ? c : all.find((x) => x.name === name) ?? c
    return { name, evil: isEvil(c, s.playersStates[i], real.team), team: real.team, icon: real.imageURL }
  })
}

export const resultsOf = (roles: SeatRole[], winner: Winner): boolean[] => roles.map((r) => r.evil === (winner === 'evil'))
