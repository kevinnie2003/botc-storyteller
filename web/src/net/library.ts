// 剧本库（relay/src/library.ts）：大家都能搜、都能用，登录了能上传。目录一次取回来，在网页里搜（game/scriptLibrary.ts）
import { accountAPI } from './account'
import { relayURL } from './relay'
import { favoriteChanges, favorites, favoritesSynced, recentScripts } from '../game/libraryShelf'
import { sortLibrary } from '../game/librarySets'
import { cleanScript, EMBEDDED, scriptKey, type LibraryEntry, type MyLibrary, type ScriptRating } from '../game/scriptLibrary'
import type { RoleCatalog } from '../game/roleCatalog'
import { HOME } from '../site'

export const fetchLibrary = () => accountAPI<{ list: LibraryEntry[] }>('/library').then((r) => r.list)
export const fetchLibraryScript = (id: string) => accountAPI<unknown[]>(`/library/${encodeURIComponent(id)}`)
/** 角色总表（剧本工坊挑角色用，几百 KB，没变过浏览器用存着的） */
export const fetchRoleCatalog = () => accountAPI<RoleCatalog>('/library/roles')
/** 只有常见角色的总表（角色大全先取这一份，game/roleCatalog.ts 的 commonCatalog） */
export const fetchCommonRoles = () => accountAPI<RoleCatalog>('/library/roles?common=1')
/** 角色总表里的图标：嵌在剧本里的（@剧本编号/第几项）换成中转的网址 */
export function catalogImage(image: string | undefined): string {
  const m = /^@([^/]+)\/(\d+)$/.exec(image ?? '')
  return m ? `${relayURL()}/library/${encodeURIComponent(m[1])}/item/${m[2]}` : image ?? ''
}
/** 直接嵌在剧本里的恶魔图标，第几个恶魔的。at 是上传时间，改版了就重新取 */
export const libraryIcon = (id: string, n: number, at: number) => `${relayURL()}/library/${encodeURIComponent(id)}/icon/${n}?v=${at}`
/** 剧本的 logo 的网址，没有就是空的 */
export const libraryLogo = (e: LibraryEntry) => (e.logo === EMBEDDED ? `${relayURL()}/library/${encodeURIComponent(e.id)}/logo?v=${e.at}` : e.logo ?? '')
/** 分享出去的链接：打开就是这份剧本（主网站的剧本库读 script） */
export const scriptLink = (id: string) => new URL(`${HOME}library/?script=${encodeURIComponent(id)}`, location.href).href
/** 别人发来的链接里的剧本编号，没有就是空的 */
export const linkedScript = () => new URLSearchParams(location.search).get('script') ?? ''
/** 看完、用了以后从网址里去掉，刷新不再打开 */
export function clearLinkedScript() {
  const url = new URL(location.href)
  if (!url.searchParams.has('script')) return
  url.searchParams.delete('script')
  history.replaceState(history.state, '', url.href)
}
/** 收藏和账号同步：把还没发的改动发上去，换回账号上的名单。连不上就照用本机的，改动留着下次发 */
export async function syncFavorites(): Promise<string[]> {
  const sent = favoriteChanges()
  try {
    const r = await accountAPI<{ ids: string[] }>('/me/favorites', sent.length ? { body: { changes: sent } } : {})
    return favoritesSynced(sent, r.ids)
  } catch { return favorites() }
}
/** 反馈这个剧本。只有网站的管理员看得到 */
export const sendFeedback = (id: string, body: { kind: string; text: string; contact: string }) =>
  accountAPI<{ ok: true }>(`/library/${encodeURIComponent(id)}/feedback`, { body })
/** 一份剧本的角色和能力的哈希，中转按它认是不是库里的那一份 */
async function scriptHash(characters: unknown[]): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(scriptKey(cleanScript(characters, '', ''))))
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('')
}
/**
 * 一局结束了：告诉中转这个剧本多玩了一局（剧本库的“最热”）。只发角色和能力的哈希，不带登录口令，库里没有的中转不记；
 * 从文件打开的、以前的存档，只要和库里的一模一样也算。没发出去就算了
 */
export async function reportPlay(characters: unknown[]) {
  try {
    const key = await scriptHash(characters)
    const base = relayURL()
    if (base) await fetch(`${base}/library/played`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key, ended: true }) })
  } catch { /* 断网了 */ }
}
/** 这一局用的是库里的哪一份，库里没有是空的 */
export const findScript = async (characters: unknown[]) => (await accountAPI<{ id: string }>(`/library/find/${await scriptHash(characters)}`)).id
/** 我上传的、打过的分、玩过能打分的 */
export const fetchMyLibrary = () => accountAPI<MyLibrary>('/me/library')
/** 给剧本打 1 到 5 星，再打一次就是改。玩过、结束了的才能打（中转管） */
export const rateScript = (id: string, stars: number) => accountAPI<{ rating: ScriptRating | null }>(`/me/library/${encodeURIComponent(id)}/rating`, { body: { stars } })
/** 上传一份。exists：库里已经有一模一样的，id 是那一份的 */
export const uploadScript = (script: { name: string; author: string; items: unknown[]; tags: string[]; logo: string }) =>
  accountAPI<{ id: string; exists?: boolean }>('/me/library', { body: script })
export const deleteMyScript = (id: string) => accountAPI<{ ok: true }>(`/me/library/${encodeURIComponent(id)}`, { method: 'DELETE' })

// ——— 首页的剧本封面（2026-12-19） ———
// 整个目录有十几万字，首页不每次都取：取过目录（打开剧本库、首页一天取一次）就把首页要用的几份记在本机
const SHELF_CACHE = 'LibraryShelfCache'
/** 隔多久首页自己再取一次目录（剧本数、官方剧本的封面会变） */
const SHELF_STALE = 86_400_000
export interface ShelfCache { at: number; count: number; entries: LibraryEntry[] }

export function cachedShelf(): ShelfCache | null {
  try {
    const v = JSON.parse(localStorage.getItem(SHELF_CACHE) ?? 'null') as ShelfCache | null
    return v && Array.isArray(v.entries) && typeof v.count === 'number' ? v : null
  } catch { return null }
}

/** 记下首页要用的：最近用过的、收藏的，再加排在最前面的几份（官方剧本，最热的不够时补）、最热的几份 */
export function rememberShelf(list: LibraryEntry[]): ShelfCache {
  const want = new Set([...recentScripts(), ...favorites()])
  const sorted = sortLibrary(list, 'default')
  const entries = [...sorted.slice(0, 6), ...sortLibrary(list, 'hot').slice(0, 6), ...list.filter((e) => want.has(e.id))]
  const cache: ShelfCache = { at: Date.now(), count: list.length, entries: [...new Map(entries.map((e) => [e.id, e])).values()] }
  try { localStorage.setItem(SHELF_CACHE, JSON.stringify(cache)) } catch { /* 存不了就下次再取 */ }
  return cache
}

/** 首页打开时：没记过、记得太久了才去取目录 */
export async function refreshShelf(): Promise<ShelfCache | null> {
  const old = cachedShelf()
  if (old && Date.now() - old.at < SHELF_STALE) return old
  try { return rememberShelf(await fetchLibrary()) } catch { return old }
}

type CoverLabel = 'recent' | 'star' | 'hot' | 'top'
/** 首页那一排封面：先放最近用过的，再放收藏的，不够就用开过最多局的、再用排在最前面的几份补 */
export function shelfCovers(cache: ShelfCache | null, n: number): { entry: LibraryEntry; label: CoverLabel }[] {
  if (!cache) return []
  const byId = new Map(cache.entries.map((e) => [e.id, e]))
  const stars = favorites()
  const out: { entry: LibraryEntry; label: CoverLabel }[] = []
  const add = (id: string, label: CoverLabel) => {
    const e = byId.get(id)
    if (e && out.length < n && !out.some((x) => x.entry.id === id)) out.push({ entry: e, label })
  }
  for (const id of recentScripts()) add(id, stars.includes(id) ? 'star' : 'recent')
  for (const id of stars) add(id, 'star')
  for (const e of sortLibrary(cache.entries, 'hot')) if (e.plays) add(e.id, 'hot')
  for (const e of sortLibrary(cache.entries, 'default')) add(e.id, 'top')
  return out
}
