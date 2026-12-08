// 说书人结算页的“成就统计”本来是游戏结束那一刻玩家手机算好发过去的快照。战绩的算法改了（PERF_VERSION 加一），以前那几局新达成的成就也会变：
// 登录了的玩家打开网页时在后台按现在的规则把最近的局重算一遍，传到中转按局存着（隐藏了战绩的不传），说书人打开结算页时取来换掉快照。
// 每局传过就记下（按这局战绩的内容），没变就不再传。用到 achievements.ts（大），首页空闲时才加载
import { counted, fetchHosted, fetchPlays, postEndNotes, useAccount } from '../net/account'
import type { PlayRecord } from '../net/protocol'
import { PERF_VERSION } from '../net/playMetrics'
import { gameAchievements, toNotes } from './achievements'

const KEY = 'EndNotesSent'
/** 只重算最近这么多局（再早的说书人也很少回去看） */
const RECENT = 30

/** 这局战绩的内容变了（重算了表现、公布了 MVP 等）就要重传；同桌的人改名不算 */
function signature(p: PlayRecord): string {
  const { mates: _m, detail: _d, ...rest } = p as PlayRecord & { detail?: boolean }
  const text = JSON.stringify(rest)
  let h = 0
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0
  return `${PERF_VERSION}:${h}`
}

let running = false
export async function syncEndNotes(): Promise<void> {
  const user = useAccount.getState().user
  if (running || !user || user.hideStats) return
  running = true
  try {
    let sent: Record<string, string> = {}
    try {
      const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { user?: string; map?: Record<string, string> } | null
      if (v?.user === user.id && v.map) sent = v.map
    } catch { /* 读不了就全部重传 */ }
    const [plays, hosted] = await Promise.all([fetchPlays(), fetchHosted().catch(() => [])])
    const recent = plays.slice(0, RECENT)
    const todo = recent.filter((p) => sent[p.gameId] !== signature(p))
    if (!todo.length) return
    const h = counted(hosted)
    const next: Record<string, string> = {}
    for (const p of recent) if (sent[p.gameId]) next[p.gameId] = sent[p.gameId]
    for (const p of todo) {
      try {
        await postEndNotes(p.gameId, toNotes(gameAchievements(plays, h, p.gameId)))
        next[p.gameId] = signature(p)
      } catch { break }
    }
    localStorage.setItem(KEY, JSON.stringify({ user: user.id, map: next }))
  } catch { /* 没网就下次再说 */ } finally {
    running = false
  }
}
