// 说书人存档的云端同步：登录了账号，存档、AI 复盘自动和云端对齐，换一台设备登录也能接着带局。
// 本机照样先存（离线也能用），有网时再同步；规则和存档导入一样，同一局留保存时间更新的那份（见 net/accountSync.ts）。
// 什么时候同步：打开页面、登录、存了一局（过几秒合并成一次）、删了一局、存了复盘、打开存档页、网络恢复
import { create } from 'zustand'
import { entries, get, keys, set } from 'idb-keyval'
import { AccountError, accountAPI, accountToken, useAccount } from '../net/account'
import { syncEach } from '../net/accountSync'
import { showAlert } from '../ui/Alert'
import { t } from '../i18n'
import type { SyncPlan } from '../net/protocol'
import { addPendingDelete, dropPendingDelete, pendingDeletes } from './pendingDeletes'
import { heldGames, holdGames, noteOwner, othersGames, pruneOwners } from './gameOwners'
import { addPendingRecap, dropPendingRecap, noteRecapTimes, pendingRecaps, recapTimes } from './recapSync'
import { archiveDB, archiveDeleteLocal, loadLastGame, noteSaved, onArchiveEvent, recapDB, recapPosterDelete, reloadIfStale, saveLastGame, type ArchiveRecord } from './persistence'

interface SyncState {
  syncing: boolean
  /** 上次同步完成的时间（0 是这次打开还没同步过） */
  lastSync: number
  error: string
  /** 这次有几局没传上去（比如太大），别的都同步了：一句说明，没有是空 */
  skipped: string
  /** 这台设备上有几局是另一个账号的，没往这个账号传 */
  held: number
  /** 每同步完一次加一，存档页看到它变了就重新读列表 */
  version: number
}

export const useSync = create<SyncState>(() => ({ syncing: false, lastSync: 0, error: '', skipped: '', held: 0, version: 0 }))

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
  return t('{names}上传失败：{reason}。其余已同步', { names: names.slice(0, 3).map((x) => t('“{name}”', { name: x })).join(t('、')) + (names.length > 3 ? '…' : ''), reason: list[0].reason })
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

/** 把一份复盘传上云端（直接覆盖云端的）。没送到就留在名单里，下次同步再传 */
async function pushRecap(user: string, id: string) {
  const recap = await get<unknown>(id, recapDB)
  if (recap !== undefined) {
    try {
      const r = await accountAPI<{ at?: number }>(`/me/recaps/${encodeURIComponent(id)}`, { method: 'PUT', raw: JSON.stringify(recap) })
      if (typeof r.at === 'number') noteRecapTimes(user, { [id]: r.at })
    } catch (e) {
      // 中转明确不收的（太大）不再试；没网、登录过期、服务器一时出错留着
      if (e instanceof AccountError && e.status === 400) dropPendingRecap(user, id)
      throw e
    }
  }
  dropPendingRecap(user, id)
}

/** 正问着要不要传的是哪个账号，免得每次同步都弹一个 */
let asking = ''
/** 这台设备上有另一个账号的局：问一次要不要传到现在这个账号。不传的记下来不再问，账号页还能传 */
function askOthers(user: string, ids: string[]) {
  if (asking === user) return
  asking = user
  const name = useAccount.getState().user?.username ?? ''
  showAlert({
    title: t('这台设备上有另一个账号的对局'),
    message: t('本机存有 {n} 局来自其他账号的对局记录，是否同步到“{name}”？不同步仍会保留在本地。', { n: ids.length, name }),
    buttons: [
      { label: t('不同步'), role: 'cancel', action: () => { asking = ''; holdGames(user, ids) } },
      { label: t('上传'), action: () => { asking = ''; if (userID() === user) uploadOthers(ids) } },
    ],
  })
}

/** 另一个账号的局也传到现在这个账号。没说是哪几局就是全部 */
export function uploadOthers(ids?: string[]) {
  const user = userID()
  if (!user) return
  if (ids) { noteOwner(user, ids); void syncNow(); return }
  void entries<string, ArchiveRecord>(archiveDB).then((l) => uploadOthers([...othersGames(user, l.map(([id]) => id))]))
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
      const r = games.find(([x]) => x === id)?.[1]
      if (r && (r.imported || r.savedAt > at)) dropPendingDelete(user, id)
      else await deleteInCloud(user, id, at)
    }
    const recapIDs = (await entries<string, unknown>(recapDB)).map(([id]) => id).filter((id) => !id.endsWith('.png'))
    const plan = await accountAPI<SyncPlan>('/me/sync', { body: { games: games.map(([id, r]) => ({ id, savedAt: r.savedAt, ended: !!r.data.winner })), recaps: recapIDs, recapAt: recapTimes(user) } })
    const byID = new Map(games)
    // 只属于别的账号、这个账号的云端也没有的：不传，下面问一次。从备份文件导入的是特意放进来的，照传
    const others = othersGames(user, games.filter(([, r]) => !r.imported).map(([id]) => id))
    const held = plan.push.filter((id) => others.has(id))
    plan.push = plan.push.filter((id) => !others.has(id))
    plan.recapPush = plan.recapPush.filter((id) => !held.includes(id))
    // 刚从备份文件导入的，云端记着“删掉了”：是特意找回来的，当成刚存的传上去
    for (const id of plan.remove.filter((x) => byID.get(x)?.imported)) {
      const r: ArchiveRecord = { ...byID.get(id)!, savedAt: Date.now() }
      byID.set(id, r)
      await set(id, r, archiveDB)
      plan.push.push(id)
    }
    plan.remove = plan.remove.filter((x) => !byID.get(x)?.imported)
    let changed = false
    const skipped: { id: string; reason: string }[] = []
    // 同步到一半退出登录、换了账号：马上停，别把这个账号的局传进另一个账号（换完会重新同步一次）
    const each = async (ids: string[], one: (id: string) => Promise<void>) => {
      skipped.push(...await syncEach(ids, (id) => { if (userID() !== user) throw new Error(''); return one(id) }, (e) => !(e instanceof AccountError) || e.status === 401))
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
    // 本机重新生成过、上次没传成的，以本机的为准
    const waiting = pendingRecaps(user).filter((id) => !held.includes(id))
    await each([...new Set([...plan.recapPush, ...waiting])], (id) => pushRecap(user, id))
    const done: Record<string, number> = {}
    await each(plan.recapPull.filter((id) => !waiting.includes(id)), async (id) => {
      const recap = await accountAPI<unknown>(`/me/recaps/${encodeURIComponent(id)}`)
      await set(id, recap, recapDB)
      // 复盘长图是按旧的画的，下次打开重新画
      await recapPosterDelete(id)
      if (plan.recapAt?.[id]) done[id] = plan.recapAt[id]
      changed = true
    })
    // 第一次带时间的：本机已经有的那些，记下云端现在的时间，以后比它新的才再下载
    const seen = recapTimes(user)
    for (const id of recapIDs) if (seen[id] === undefined && plan.recapAt?.[id]) done[id] = plan.recapAt[id]
    noteRecapTimes(user, done)
    // 都同步过了，“刚导入”的记号去掉：以后在别的设备上删掉照样跟着删
    for (const [id, r] of byID) {
      if (!r.imported || skipped.some((x) => x.id === id)) continue
      const now = await get<ArchiveRecord>(id, archiveDB)
      if (now?.imported) await set(id, { data: now.data, savedAt: now.savedAt } satisfies ArchiveRecord, archiveDB)
    }
    if (userID() !== user) throw new Error('')
    // 同步好的都是这个账号的了
    const left = await keys<string>(archiveDB)
    pruneOwners(left)
    noteOwner(user, left.filter((id) => byID.has(id) || plan.pull.includes(id)).filter((id) => !held.includes(id) && !skipped.some((x) => x.id === id)))
    const refusedHere = heldGames(user), ask = held.filter((id) => !refusedHere.includes(id))
    if (ask.length) askOthers(user, ask)
    useSync.setState((s) => ({
      held: held.length,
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
      // 复盘重新生成了：直接覆盖云端的；没送到的记着，下次同步再传
      const user = userID()
      // 另一个账号的局不往这个账号传
      if (othersGames(user, [e.id]).size) return
      addPendingRecap(user, e.id)
      void pushRecap(user, e.id).catch(() => scheduleSync())
    } else {
      // 登录着带的局是这个账号的（还没同步就退出了也认得）
      noteOwner(userID(), [e.id], true)
      scheduleSync()
    }
  })
  // 登录、换账号：马上同步；退出登录：清掉同步状态（本机的存档留着）
  let lastToken = accountToken()
  useAccount.subscribe((s) => {
    if (s.token === lastToken) return
    lastToken = s.token
    if (s.token) void syncNow()
    else { refused.clear(); asking = ''; useSync.setState({ lastSync: 0, error: '', skipped: '', held: 0 }) }
  })
  window.addEventListener('online', () => scheduleSync(1000))
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') scheduleSync(2000) })
  void syncNow()
}

