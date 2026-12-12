// 同一台设备上同一局开着两个页面（旧标签页、Safari 左滑返回恢复出来的旧页面、在后台冻了很久的页面），
// 或者云端同步换成了别的设备上更新的版本：这个页面手里的是旧的。它再存一次，保存时间最新，就盖掉了新的
// （2026-12-12：停在冰与火之歌第 3 天的旧页面醒来存了一次，结束了的那份没了）。
// 每次存档在 localStorage 的 GameSavedBy 记一笔“哪一局、什么时候、哪个页面存的”，页面存档前、回到前台时看一眼：
// 别的页面（或云端同步）在我载入、存过之后又存过这一局，我手里的就是旧的，重新加载
export type SavedBy = Record<string, [at: number, page: string]>

/** 最多记几局（只用来比最近开着的几局） */
const KEEP = 30

export function recordSave(map: SavedBy, id: string, at: number, page: string): SavedBy {
  const next: SavedBy = { ...map, [id]: [at, page] }
  const ids = Object.keys(next)
  if (ids.length <= KEEP) return next
  const keep = ids.sort((a, b) => next[b][0] - next[a][0]).slice(0, KEEP)
  return Object.fromEntries(keep.map((k) => [k, next[k]]))
}

/** 这一局在我（page）载入或存过之后（knownAt），有没有别人又存过 */
export function isStale(map: SavedBy, id: string, page: string, knownAt: number): boolean {
  const hit = map[id]
  return !!hit && hit[1] !== page && hit[0] > knownAt
}
