// 剧本工坊的状态：草稿存在本机的 IndexedDB（单独一个库 storyteller-maker，和存档分开，图标、logo 大一点也放得下），
// 改了以后半秒内存好。角色总表打开挑角色时才取
import { create } from 'zustand'
import { createStore, del, entries, set } from 'idb-keyval'
import { fetchRoleCatalog } from '../net/library'
import type { RoleCatalog } from '../game/roleCatalog'
import { showAlert } from '../ui/Alert'
import { t } from '../i18n'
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

/**
 * 别的标签页改过的草稿换成新的：每个标签页手里都是整份草稿，开着没动的旧页面再存一次就把别的页面改的盖掉了（草稿只在这台设备上，找不回来）。
 * 自己还有没存的改动就先不换
 */
async function refreshDrafts() {
  if (!useMaker.getState().loaded) return
  let stored: Draft[]
  try { stored = (await entries<string, Draft>(db)).map(([, d]) => d).filter((d) => d && typeof d.id === 'string') } catch { return }
  const byID = new Map(stored.map((d) => [d.id, d]))
  const mine = (id: string) => timers.has(id) || failed.has(id)
  const { drafts, openId } = useMaker.getState()
  const kept = drafts.flatMap((d) => {
    const other = byID.get(d.id)
    byID.delete(d.id)
    if (mine(d.id)) return [d]
    // 在别的页面删掉了
    if (!other) return []
    return [other.updatedAt > d.updatedAt ? other : d]
  })
  const next = [...kept, ...byID.values()].sort((a, b) => b.updatedAt - a.updatedAt)
  if (next.length === drafts.length && next.every((d) => drafts.includes(d))) return
  useMaker.setState({ drafts: next, ...(openId && !next.some((d) => d.id === openId) ? { openId: null } : {}) })
}
/** 存了、删了草稿就告诉别的标签页；旧浏览器没有就等回到前台时再看 */
const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('storyteller-maker')
if (channel) channel.onmessage = () => { void refreshDrafts() }
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void refreshDrafts() })
  window.addEventListener('pageshow', (e) => { if (e.persisted) void refreshDrafts() })
}

const timers = new Map<string, number>()
/** 没存上的（多半是这台设备的存储满了）。提醒过一次就不再弹，存上了以后再出错才重新提醒 */
const failed = new Set<string>()

async function write(d: Draft): Promise<boolean> {
  try {
    await set(d.id, d, db)
    failed.delete(d.id)
    channel?.postMessage(d.id)
    return true
  } catch {
    const told = failed.size > 0
    failed.add(d.id)
    if (!told) {
      showAlert({
        title: t('草稿保存失败'),
        message: t('这台设备的存储可能满了，关掉网页后刚才的改动会丢。请先点“存成剧本 JSON”留一份。'),
        buttons: [{ label: t('好') }],
      })
    }
    return false
  }
}

function persist(d: Draft) {
  window.clearTimeout(timers.get(d.id))
  timers.set(d.id, window.setTimeout(() => { timers.delete(d.id); void write(d) }, 400))
}

/** 还没存的马上存好：要离开这一页时调用（去魔典开局、关掉网页）。有没存上的返回 false */
export async function flushDrafts(): Promise<boolean> {
  const ids = [...new Set([...timers.keys(), ...failed])]
  for (const id of ids) window.clearTimeout(timers.get(id))
  timers.clear()
  const saved = await Promise.all(useMaker.getState().drafts.filter((d) => ids.includes(d.id)).map(write))
  return saved.every(Boolean)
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
  failed.delete(id)
  useMaker.setState((s) => ({ drafts: s.drafts.filter((d) => d.id !== id) }))
  void del(id, db).then(() => channel?.postMessage(id)).catch(() => {})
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
