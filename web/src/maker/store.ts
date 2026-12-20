// 剧本工坊的状态：草稿存在本机的 IndexedDB（单独一个库 storyteller-maker，和存档分开，图标、logo 大一点也放得下），
// 改了以后半秒内存好。角色总表打开挑角色时才取
import { create } from 'zustand'
import { createStore, del, entries, set } from 'idb-keyval'
import { fetchRoleCatalog } from '../net/library'
import type { RoleCatalog } from '../game/roleCatalog'
import { newDraft, type Draft } from './draft'

const db = createStore('storyteller-maker', 'drafts')

interface MakerState {
  drafts: Draft[]
  loaded: boolean
  /** 正在改的那一份（去剧本库上传再回来还在这一份） */
  openId: string | null
}
export const useMaker = create<MakerState>(() => ({ drafts: [], loaded: false, openId: null }))
export const openDraft = (openId: string | null) => useMaker.setState({ openId })

export async function loadDrafts() {
  if (useMaker.getState().loaded) return
  try {
    const all = (await entries<string, Draft>(db)).map(([, d]) => d).filter((d) => d && typeof d.id === 'string')
    useMaker.setState({ drafts: all.sort((a, b) => b.updatedAt - a.updatedAt), loaded: true })
  } catch { useMaker.setState({ loaded: true }) }
}

const timers = new Map<string, number>()
function persist(d: Draft) {
  window.clearTimeout(timers.get(d.id))
  timers.set(d.id, window.setTimeout(() => { timers.delete(d.id); void set(d.id, d, db).catch(() => {}) }, 400))
}

/** 还没存的马上存好：要离开这一页时调用（去魔典开局、关掉网页） */
export async function flushDrafts() {
  const ids = [...timers.keys()]
  for (const id of ids) window.clearTimeout(timers.get(id))
  timers.clear()
  await Promise.all(useMaker.getState().drafts.filter((d) => ids.includes(d.id)).map((d) => set(d.id, d, db).catch(() => {})))
}

/** 新建一份，返回编号 */
export function addDraft(fill: (d: Draft) => Draft = (d) => d): string {
  const d = fill(newDraft())
  useMaker.setState((s) => ({ drafts: [d, ...s.drafts] }))
  persist(d)
  return d.id
}

export function updateDraft(id: string, change: (d: Draft) => Draft) {
  let saved: Draft | null = null
  useMaker.setState((s) => ({
    drafts: s.drafts.map((d) => {
      if (d.id !== id) return d
      saved = { ...change(d), updatedAt: Date.now() }
      return saved
    }),
  }))
  if (saved) persist(saved)
}

export function removeDraft(id: string) {
  window.clearTimeout(timers.get(id))
  timers.delete(id)
  useMaker.setState((s) => ({ drafts: s.drafts.filter((d) => d.id !== id) }))
  void del(id, db).catch(() => {})
}

interface CatalogState { catalog: RoleCatalog | null; loading: boolean; error: string }
export const useCatalog = create<CatalogState>(() => ({ catalog: null, loading: false, error: '' }))

export async function loadCatalog() {
  const s = useCatalog.getState()
  if (s.catalog || s.loading) return
  useCatalog.setState({ loading: true, error: '' })
  try { useCatalog.setState({ catalog: await fetchRoleCatalog(), loading: false }) }
  catch (e) { useCatalog.setState({ loading: false, error: (e as Error).message }) }
}
