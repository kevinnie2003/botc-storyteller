// 说书人存档同步的规则（纯函数）：中转用它算出哪些要上传、下载、删掉。测试在 relay/test/account.test.ts
// 规则和存档导入一样：同一局两边都有，留保存时间更新的那份。别的设备上删掉的局，这台设备上的没有更新过就跟着删。
// 例外：一边结束了（有胜负）、一边没结束，留结束了的那份，不管保存时间（2026-12-12：一个停在第 3 天的旧页面醒来后存了一次，
// 保存时间最新，盖掉了云端结束了的冰与火之歌）。结束后接着玩、再结束，胜负一直在，不受影响
import type { SyncPlan } from './protocol'

/**
 * 一项一项传：有一项被拒绝了（比如这一局太大）跳过它接着传，返回跳过的和原因。
 * 断网、登录过期（stop 说了算）后面的也传不了，直接抛出去
 */
export async function syncEach(ids: string[], one: (id: string) => Promise<void>, stop: (e: unknown) => boolean): Promise<{ id: string; reason: string }[]> {
  const skipped: { id: string; reason: string }[] = []
  for (const id of ids) {
    try { await one(id) } catch (e) {
      if (stop(e)) throw e
      skipped.push({ id, reason: (e as Error).message })
    }
  }
  return skipped
}

export interface CloudGame { id: string; savedAt: number; deletedAt?: number; ended?: boolean }

export function planSync(
  local: { games: { id: string; savedAt: number; ended?: boolean }[]; recaps: string[] },
  cloud: { games: CloudGame[]; recaps: string[] },
): SyncPlan {
  const plan: SyncPlan = { push: [], pull: [], remove: [], recapPush: [], recapPull: [] }
  const cloudGames = new Map(cloud.games.map((g) => [g.id, g]))
  const localIDs = new Set(local.games.map((g) => g.id))
  for (const g of local.games) {
    const c = cloudGames.get(g.id)
    if (!c) plan.push.push(g.id)
    else if (c.deletedAt) {
      // 删掉以后在这台设备上又接着玩过：留着，重新传上去
      if (g.savedAt > c.deletedAt) plan.push.push(g.id)
      else plan.remove.push(g.id)
    } else if (c.ended === true && g.ended === false) {
      if (g.savedAt !== c.savedAt) plan.pull.push(g.id)
    } else if (g.ended === true && c.ended === false) {
      if (g.savedAt !== c.savedAt) plan.push.push(g.id)
    } else if (g.savedAt > c.savedAt) plan.push.push(g.id)
    else if (c.savedAt > g.savedAt) plan.pull.push(g.id)
  }
  for (const c of cloud.games) if (!c.deletedAt && !localIDs.has(c.id)) plan.pull.push(c.id)
  const removed = new Set(plan.remove)
  const cloudRecaps = new Set(cloud.recaps)
  const localRecaps = new Set(local.recaps)
  plan.recapPush = local.recaps.filter((id) => !cloudRecaps.has(id) && !removed.has(id))
  plan.recapPull = cloud.recaps.filter((id) => !localRecaps.has(id))
  return plan
}
