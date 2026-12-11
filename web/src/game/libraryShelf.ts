// 剧本库里收藏的和最近用过的，只记编号。
// 收藏跟着账号走（net/library.ts 的 syncFavorites）：本机存一份，没登录、断网时也能用；
// 还没告诉中转的改动另外记着，登录、连上以后再发，这样在别的设备上取消的不会被这台的旧名单加回来。
// 最近用过的只存在这台设备上
const FAVORITES = 'LibraryFavorites', CHANGES = 'LibraryFavoriteChanges', RECENT = 'LibraryRecent'
/** 最近用过的记几份 */
const MAX_RECENT = 12

const load = (key: string): unknown => { try { return JSON.parse(localStorage.getItem(key) ?? 'null') } catch { return null } }
const save = <T>(key: string, v: T): T => {
  try { localStorage.setItem(key, JSON.stringify(v)) } catch { /* 存不了就只在这一次有用 */ }
  return v
}
const ids = (key: string): string[] => { const v = load(key); return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [] }

/** 新收藏的、最近用的排前面 */
export const favorites = () => ids(FAVORITES)
export const recentScripts = () => ids(RECENT)
export const usedScript = (id: string) => save(RECENT, [id, ...recentScripts().filter((x) => x !== id)].slice(0, MAX_RECENT))

/** 还没告诉中转的改动：[编号, 收藏还是取消]，先改的在前 */
export type FavoriteChange = [id: string, on: boolean]
export const favoriteChanges = (): FavoriteChange[] => {
  const v = load(CHANGES)
  return Array.isArray(v) ? v.filter((x): x is FavoriteChange => Array.isArray(x) && typeof x[0] === 'string' && typeof x[1] === 'boolean') : []
}
const apply = (list: string[], changes: FavoriteChange[]) => changes.reduce((l, [id, on]) => (on ? [id, ...l.filter((x) => x !== id)] : l.filter((x) => x !== id)), list)

export function toggleFavorite(id: string): string[] {
  const change: FavoriteChange = [id, !favorites().includes(id)]
  save(CHANGES, [...favoriteChanges().filter(([x]) => x !== id), change])
  return save(FAVORITES, apply(favorites(), [change]))
}

/** 中转收下了 sent，账号上现在是 server：换成它，等回音时又点的接着算 */
export function favoritesSynced(sent: FavoriteChange[], server: string[]): string[] {
  const left = save(CHANGES, favoriteChanges().filter(([id, on]) => !sent.some((s) => s[0] === id && s[1] === on)))
  return save(FAVORITES, apply(server, left))
}
