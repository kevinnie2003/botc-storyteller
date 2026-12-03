// 说书人存档同步的规则（纯函数）：中转用它算出哪些要上传、下载、删掉。测试在 relay/test/account.test.ts
// 规则和存档导入一样：同一局两边都有，留保存时间更新的那份。别的设备上删掉的局，这台设备上的没有更新过就跟着删
import type { SyncPlan } from './protocol'

export interface CloudGame { id: string; savedAt: number; deletedAt?: number }

export function planSync(
  local: { games: { id: string; savedAt: number }[]; recaps: string[] },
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
