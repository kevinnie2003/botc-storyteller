// 站长后台的请求（relay/src/owner.ts）。只有站长能用，别人请求返回 403
import { accountAPI } from './account'
import type { FinalInfo, HostedGame, RoomInfo, Winner } from './protocol'
import type { GameSaveData } from '../game/types'

export interface OwnerStats {
  users: number; newUsers7d: number; activeSessions7d: number; plays: number; backup: boolean; backupUsage: { blocked?: string } | null;
  /** 今天的备份做到第几个账号、几个没成 */
  daily?: { day: string; done: number; total?: number; failed?: number } | null; hosting: number
  /** 录公聊转文字：最近几天每天用了几秒、几个说书人，和每天的上限（秒） */
  asr?: { day: string; seconds: number; people: number }[]; asrLimits?: { all: number }
  /** 网页出错的报告有几种 */
  errors?: number
}
export interface ClientError { key: string; page: string; msg: string; stack: string; ua: string; ver: string; firstAt: number; lastAt: number; count: number }
export interface OwnerHosted extends HostedGame { uid: string; host: string }
export interface OwnerPlay { gameId: string; playName: string; endedAt: number; winner: Winner; players: number; people: { uid: string; name: string; seat: number }[] }
export interface OwnerRoom { code: string; gameId: string; online: boolean; uid: string; host: string; phase: string; updatedAt: number; ended: { winner: Winner; recapBy?: unknown } | null; seats: { name: string }[][]; leavers: { seat: number; name: string }[] }
export interface Feedback { n: number; id: string; name: string; author: string; kind: string; text: string; contact: string; at: number }

/** 是不是站长：同一个账号只问一次 */
const known = new Map<string, boolean>()
export async function isOwner(userId: string): Promise<boolean> {
  if (known.has(userId)) return known.get(userId)!
  try { await accountAPI<OwnerStats>('/me/owner') } catch (e) {
    // 断网这类不记，下次再问
    if ((e as { status?: number }).status === 403) known.set(userId, false)
    return false
  }
  known.set(userId, true)
  return true
}

export const ownerStats = () => accountAPI<OwnerStats>('/me/owner')
export const ownerUsers = () => accountAPI<{ id: string; name: string }[]>('/me/owner/users')
export const ownerGames = () => accountAPI<{ hosted: OwnerHosted[]; plays: OwnerPlay[] }>('/me/owner/games')
const path = (uid: string, gameId: string) => `/me/owner/games/${encodeURIComponent(uid)}/${encodeURIComponent(gameId)}`
/** room：房间还在时说书人看到的房间（结算页的 MVP、赞踩、成就统计、昵称） */
export const ownerGame = (uid: string, gameId: string) => accountAPI<{ savedAt: number; game: GameSaveData; recap: unknown; room: RoomInfo | null }>(path(uid, gameId))
export const ownerRecap = (uid: string, gameId: string, recap: unknown) => accountAPI<{ ok: true; room?: string; plays?: number }>(`${path(uid, gameId)}/recap`, { body: { recap } })
export const ownerPlay = (gameId: string, uid: string) => accountAPI<FinalInfo>(`/me/owner/plays/${encodeURIComponent(gameId)}?uid=${encodeURIComponent(uid)}`)
export const ownerRooms = () => accountAPI<OwnerRoom[]>('/me/owner/rooms')
export const ownerFinal = (uid: string, gameId: string, final: FinalInfo) =>
  accountAPI<{ ok: true; room: string }>(`/me/owner/rooms/${encodeURIComponent(uid)}/${encodeURIComponent(gameId)}/final`, { body: final })
export const ownerFeedback = () => accountAPI<Feedback[]>('/me/owner/feedback')
export const ownerErrors = () => accountAPI<ClientError[]>('/me/owner/errors')
export const clearErrors = (key?: string) => accountAPI<{ ok: true }>(`/me/owner/errors${key ? `/${encodeURIComponent(key)}` : ''}`, { method: 'DELETE' })
export const removeFeedback = (n: number) => accountAPI<{ removed: boolean }>(`/me/owner/feedback/${n}`, { method: 'DELETE' })
