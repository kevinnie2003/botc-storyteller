// 把一局变成社区里分享的样子：只有座位号、角色、输赢和最后活没活着，不带昵称、记录和私信
import type { GameCard } from '../game/community'
import type { GameSaveData } from '../game/types'
import type { FinalInfo, PlayRecord } from '../net/protocol'
import { archiveLoad } from '../game/persistence'
import { isEvil, withTrueRoles } from '../game/rules'
import { accountAPI, counted, fetchHosted, fetchPlayDetail, fetchPlays } from '../net/account'
import { hostedSummary } from '../net/playMetrics'

export interface MyGame { id: string; hosted: boolean; playName: string; at: number; winner: 'good' | 'evil'; players: number; play?: PlayRecord }

/** 我玩过、带过的局，新的在前 */
export async function myGames(): Promise<MyGame[]> {
  const [plays, hosted] = await Promise.all([fetchPlays(), fetchHosted()])
  return [
    ...plays.filter((p) => p.detail).map((p): MyGame => ({ id: p.gameId, hosted: false, playName: p.playName, at: p.endedAt, winner: p.winner, players: p.playerCount, play: p })),
    ...counted(hosted).flatMap((h): MyGame[] => (h.winner ? [{ id: h.id, hosted: true, playName: h.playName, at: h.savedAt, winner: h.winner, players: h.players }] : [])),
  ].sort((a, b) => b.at - a.at)
}

export function gameCard(game: GameSaveData, winner: 'good' | 'evil', roles?: FinalInfo['roles']): GameCard {
  const shown = withTrueRoles(game, roles).playersAssignedCharacters
  return {
    playName: game.playName ?? '', winner, days: hostedSummary('', 0, game)?.days ?? 0,
    seats: (game.playersAssignedCharacters ?? []).map((c, i) => ({
      role: shown[i]?.name ?? '', team: shown[i]?.team ?? '', alive: game.playersIsAlive?.[i] !== false,
      evil: roles?.[i]?.evil ?? isEvil(c, game.playersStates?.[i], shown[i]?.team),
    })),
  }
}

export async function loadGameCard(id: string, hosted: boolean): Promise<GameCard> {
  if (!hosted) {
    const f = await fetchPlayDetail(id)
    return gameCard(f.game as GameSaveData, f.winner, f.roles)
  }
  // 说书人的存档：这台设备上有就用，没有再取云端的
  const game = await archiveLoad(id) ?? JSON.parse((await accountAPI<{ data: string }>(`/me/games/${encodeURIComponent(id)}`)).data) as GameSaveData
  return gameCard(game, game.winner === 'evil' ? 'evil' : 'good')
}
