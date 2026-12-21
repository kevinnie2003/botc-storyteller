// 说书人存档的云端同步：登录了账号，存档、AI 复盘自动和云端对齐，换一台设备登录也能接着带局。
// 本机照样先存（离线也能用），有网时再同步；规则和存档导入一样，同一局留保存时间更新的那份（见 net/accountSync.ts）。
// 什么时候同步：打开页面、登录、存了一局（过几秒合并成一次）、删了一局、存了复盘、打开存档页、网络恢复
import { create } from 'zustand'
import { entries, get, set } from 'idb-keyval'
import { AccountError, accountAPI, accountToken, useAccount } from '../net/account'
import { syncEach } from '../net/accountSync'
import { t } from '../i18n'
import type { SyncPlan } from '../net/protocol'
import { addPendingDelete, dropPendingDelete, pendingDeletes } from './pendingDeletes'
import { archiveDB, archiveDeleteLocal, loadLastGame, noteSaved, onArchiveEvent, recapDB, reloadIfStale, saveLastGame, type ArchiveRecord } from './persistence'

interface SyncState {
  syncing: boolean
  /** 上次同步完成的时间（0 是这次打开还没同步过） */
  lastSync: number
  error: string
  /** 这次有几局没传上去（比如太大），别的都同步了：一句说明，没有是空 */
  skipped: string
  /** 每同步完一次加一，存档页看到它变了就重新读列表 */
  version: number
}

export const useSync = create<SyncState>(() => ({ syncing: false, lastSync: 0, error: '', skipped: '', version: 0 }))

let running: Promise<void> | null = null
let again = false

/** 马上同步一次（正在同步的话，同步完再来一次） */
export function syncNow(): Promise<void> {
  if (!accountToken()) return Promise.resolve()
  if (running) { again = true; return running }
  running = run().finally(() => {
    running = null
    if (again) { again = false; void syncNow() }
  })
  return running
}

/** 中转不收的局（太大）：存的时间没变就不再传 */
const refused = new Map<string, { savedAt: number; reason: string }>()

/** 跳过的写成一句：“血染阿瓦隆”没传上去：这一局的存档太大了 */
function skippedText(list: { id: string; reason: string }[], name: (id: string) => string): string {
  if (!list.length) return ''
  const names = [...new Set(list.map((x) => name(x.id) || t('无名剧本')))]
  return t('{names}没传上去：{reason}。其他的都同步好了', { names: names.slice(0, 3).map((x) => t('“{name}”', { name: x })).join(t('、')) + (names.length > 3 ? '…' : ''), reason: list[0].reason })
}

const userID = () => useAccount.getState().user?.id ?? ''

/** 告诉云端这一局删掉了；at 是在这台设备上删的时刻，别的设备在那以后又接着玩过的不删。没送到就留在名单里，下次同步前再补 */
async function deleteInCloud(user: string, id: string, at: number) {
  try {
    await accountAPI(`/me/games/${encodeURIComponent(id)}?at=${at}`, { method: 'DELETE' })
  } catch (e) {
    // 中转明确不收的不再试；没网、登录过期、服务器一时出错留着
    if (!(e instanceof AccountError) || e.status === 401 || e.status === 429 || e.status >= 500) throw e
  }
  dropPendingDelete(user, id)
}

/** 这次同步开始以后在这台设备上删掉的：同步计划是删之前定的，别又下载回来 */
const deletedNow = new Set<string>()

async function run() {
  useSync.setState({ syncing: true, error: '' })
  deletedNow.clear()
  try {
    const games = (await entries<string, ArchiveRecord>(archiveDB)).filter(([, r]) => r?.data)
    const user = userID()
    for (const [id, at] of Object.entries(pendingDeletes(user))) {
      // 删了又从备份导入、接着玩过：当没删
      if ((games.find(([x]) => x === id)?.[1].savedAt ?? 0) > at) dropPendingDelete(user, id)
      else await deleteInCloud(user, id, at)
    }
    const recapIDs = (await entries<string, unknown>(recapDB)).map(([id]) => id).filter((id) => !id.endsWith('.png'))
    const plan = await accountAPI<SyncPlan>('/me/sync', { body: { games: games.map(([id, r]) => ({ id, savedAt: r.savedAt, ended: !!r.data.winner })), recaps: recapIDs } })
    const byID = new Map(games)
    let changed = false
    const skipped: { id: string; reason: string }[] = []
    const each = async (ids: string[], one: (id: string) => Promise<void>) => {
      skipped.push(...await syncEach(ids, one, (e) => !(e instanceof AccountError) || e.status === 401))
    }
    await each(plan.push, async (id) => {
      const r = byID.get(id)
      if (!r) return
      // 上次就没传上去、之后没再改过的不重传（一次好几兆）
      const before = refused.get(id)
      if (before?.savedAt === r.savedAt) throw new AccountError(before.reason, 400)
      try {
        await accountAPI(`/me/games/${encodeURIComponent(id)}`, { method: 'PUT', body: { savedAt: r.savedAt, data: JSON.stringify(r.data) } })
        refused.delete(id)
      } catch (e) {
        if (e instanceof AccountError && e.status === 400) refused.set(id, { savedAt: r.savedAt, reason: e.message })
        throw e
      }
    })
    await each(plan.pull, async (id) => {
      if (deletedNow.has(id)) return
      const g = await accountAPI<{ savedAt: number; data: string }>(`/me/games/${encodeURIComponent(id)}`)
      const data = JSON.parse(g.data) as ArchiveRecord['data']
      if (deletedNow.has(id)) return
      await set(id, { data, savedAt: g.savedAt } satisfies ArchiveRecord, archiveDB)
      // 换成了别的设备上更新的版本：“继续上一局”也换掉；正开着这一局的页面手里的是旧的，重新加载
      if (loadLastGame()?.gameID === id) saveLastGame(data)
      noteSaved(id, 'cloud')
      changed = true
    })
    reloadIfStale()
    for (const id of plan.remove) { await archiveDeleteLocal(id); changed = true }
    await each(plan.recapPush, async (id) => {
      const recap = await get(id, recapDB)
      if (recap !== undefined) await accountAPI(`/me/recaps/${encodeURIComponent(id)}`, { method: 'PUT', raw: JSON.stringify(recap) })
    })
    await each(plan.recapPull, async (id) => {
      const recap = await accountAPI<unknown>(`/me/recaps/${encodeURIComponent(id)}`)
      await set(id, recap, recapDB)
      changed = true
    })
    useSync.setState((s) => ({
      syncing: false, lastSync: Date.now(), version: changed ? s.version + 1 : s.version,
      skipped: skippedText(skipped, (id) => byID.get(id)?.data.playName ?? ''),
    }))
  } catch (e) {
    useSync.setState({ syncing: false, error: (e as Error).message })
  }
}

let timer = 0
/** 过一会儿再同步（存档存得很勤，合并成一次） */
export function scheduleSync(ms = 8000) {
  if (!accountToken()) return
  window.clearTimeout(timer)
  timer = window.setTimeout(() => { void syncNow() }, ms)
}

/** 开始同步：页面打开时调一次 */
export function startCloudSync() {
  onArchiveEvent((e) => {
    if (!accountToken()) return
    if (e.kind === 'deleted') {
      // 删掉的局马上告诉云端，别的设备同步时跟着删；没送到的记着，同步前先补删
      const user = userID(), at = Date.now()
      deletedNow.add(e.id)
      addPendingDelete(user, e.id, at)
      void deleteInCloud(user, e.id, at).catch(() => scheduleSync())
    } else if (e.kind === 'recap') {
      // 复盘重新生成了：直接覆盖云端的
      void get(e.id, recapDB).then((recap) => recap !== undefined && accountAPI(`/me/recaps/${encodeURIComponent(e.id)}`, { method: 'PUT', raw: JSON.stringify(recap) })).catch(() => {})
    } else {
      scheduleSync()
    }
  })
  // 登录、换账号：马上同步；退出登录：清掉同步状态（本机的存档留着）
  let lastToken = accountToken()
  useAccount.subscribe((s) => {
    if (s.token === lastToken) return
    lastToken = s.token
    if (s.token) void syncNow()
    else { refused.clear(); useSync.setState({ lastSync: 0, error: '', skipped: '' }) }
  })
  window.addEventListener('online', () => scheduleSync(1000))
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') scheduleSync(2000) })
  void syncNow()
}

