// 剧本工坊做好的剧本交给魔典开局：两边是两个页面（同一个域名），剧本里嵌着图可能有好几 MB，
// 放不进网址和 localStorage，所以先存进一个单独的 IndexedDB，带着 ?play 打开魔典，魔典取出来就删掉
import { createStore, del, get, set } from 'idb-keyval'
import { GRIMOIRE } from '../site'

type Item = Record<string, unknown>
const db = () => createStore('storyteller-handoff', 'script')
const KEY = 'play'
const PARAM = 'play'

/** 剧本工坊：用这份剧本去魔典开一局 */
export async function playInGrimoire(items: Item[]) {
  await set(KEY, items, db())
  location.href = `${GRIMOIRE}?${PARAM}`
}

/** 魔典：是从剧本工坊过来开局的 */
export const hasHandoff = () => new URLSearchParams(location.search).has(PARAM)

/** 魔典：取出剧本，取过就没有了，刷新不会再开一局 */
export async function takeHandoff(): Promise<Item[] | null> {
  const url = new URL(location.href)
  url.searchParams.delete(PARAM)
  history.replaceState(history.state, '', url.href)
  try {
    const items = await get<Item[]>(KEY, db())
    await del(KEY, db())
    return Array.isArray(items) && items.length ? items : null
  } catch { return null }
}
