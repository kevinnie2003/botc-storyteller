// 这台手机坐着（或旁观）的房间：玩家页记，主网站的首页看，决定要不要显示“回到房间”、从主屏幕打开时直接进去。
// 单独一个文件，首页不用下载整个玩家端（net/player.ts）
const STATE_KEY = 'RoomState'
interface RoomState { code: string; ended: boolean; /** 上次收到这个房间的消息 */ at: number }

const read = (key: string): Record<string, unknown> | null => {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null') as Record<string, unknown> | null } catch { return null }
}

/** 玩家页收到房间信息时记：这局结束了没有。没变的话一分钟记一次就够 */
export function noteRoom(code: string, ended: boolean, now = Date.now()) {
  const old = read(STATE_KEY) as RoomState | null
  if (old && old.code === code && old.ended === ended && now - old.at < 60_000) return
  try { localStorage.setItem(STATE_KEY, JSON.stringify({ code, ended, at: now } satisfies RoomState)) } catch { /* 存不了就当没结束 */ }
}

/** 中转上的房间 24 小时没人用就删了 */
const ROOM_TTL = 24 * 3600_000

/** 现在在哪个房间（RoomWatch 是旁观，RoomPlayer 是座位，net/player.ts 存的），没有是 null。old：很久没连过，房间多半已经没了 */
export function myRoom(now = Date.now()): { code: string; ended: boolean; old: boolean } | null {
  const code = read('RoomWatch')?.code || read('RoomPlayer')?.code
  if (typeof code !== 'string' || !code) return null
  const s = read(STATE_KEY) as RoomState | null
  const known = s?.code === code ? s : null
  return { code, ended: !!known?.ended, old: !!known && now - known.at > ROOM_TTL }
}
