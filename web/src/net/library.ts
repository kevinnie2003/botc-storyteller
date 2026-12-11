// 剧本库（relay/src/library.ts）：大家都能搜、都能用，登录了能上传。目录一次取回来，在网页里搜（game/scriptLibrary.ts）
import { accountAPI } from './account'
import { relayURL } from './relay'
import { favoriteChanges, favorites, favoritesSynced } from '../game/libraryShelf'
import { cleanScript, EMBEDDED, scriptKey, type LibraryEntry } from '../game/scriptLibrary'

export const fetchLibrary = () => accountAPI<{ list: LibraryEntry[] }>('/library').then((r) => r.list)
export const fetchLibraryScript = (id: string) => accountAPI<unknown[]>(`/library/${encodeURIComponent(id)}`)
/** 直接嵌在剧本里的恶魔图标，第几个恶魔的。at 是上传时间，改版了就重新取 */
export const libraryIcon = (id: string, n: number, at: number) => `${relayURL()}/library/${encodeURIComponent(id)}/icon/${n}?v=${at}`
/** 剧本的 logo 的网址，没有就是空的 */
export const libraryLogo = (e: LibraryEntry) => (e.logo === EMBEDDED ? `${relayURL()}/library/${encodeURIComponent(e.id)}/logo?v=${e.at}` : e.logo ?? '')
/** 分享出去的链接：打开就是这份剧本（StartScreen 读 script） */
export const scriptLink = (id: string) => new URL(`${import.meta.env.BASE_URL}?script=${encodeURIComponent(id)}`, location.href).href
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
/**
 * 开了一局：告诉中转这个剧本多开了一次（剧本库的“最热”）。只发角色和能力的哈希，不带登录口令，库里没有的中转不记；
 * 从文件打开的、以前的存档，只要和库里的一模一样也算。没发出去就算了
 */
export async function reportPlay(characters: unknown[]) {
  try {
    const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(scriptKey(cleanScript(characters, '', ''))))
    const key = Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('')
    const base = relayURL()
    if (base) await fetch(`${base}/library/played`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key }) })
  } catch { /* 断网了 */ }
}
/** 我上传的编号 */
export const fetchMyScripts = () => accountAPI<{ ids: string[] }>('/me/library').then((r) => r.ids)
/** 上传一份。exists：库里已经有一模一样的，id 是那一份的 */
export const uploadScript = (script: { name: string; author: string; items: unknown[]; tags: string[]; logo: string }) =>
  accountAPI<{ id: string; exists?: boolean }>('/me/library', { body: script })
export const deleteMyScript = (id: string) => accountAPI<{ ok: true }>(`/me/library/${encodeURIComponent(id)}`, { method: 'DELETE' })
