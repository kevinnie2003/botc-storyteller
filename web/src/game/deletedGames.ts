// 这台设备上删掉过的局（自己删的、同步时跟着删的）：另一个开着没动的页面每分钟会存一次，不认得的话又把它存回来，
// 保存时间还比删的时候晚，云端也跟着复活（2026-12-22）。真的接着玩了（内容变了）才当没删
const KEY = 'DeletedGames'
/** 最多记多少局 */
const LIMIT = 300

function read(): Record<string, number> {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, number> | null
    return v && typeof v === 'object' ? v : {}
  } catch { return {} }
}
function write(all: Record<string, number>) {
  const kept = Object.entries(all).sort((a, b) => b[1] - a[1]).slice(0, LIMIT)
  try { if (kept.length) localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(kept))); else localStorage.removeItem(KEY) } catch { /* 存不了就算了 */ }
}

export const wasDeleted = (id: string) => read()[id] !== undefined
export function noteDeleted(id: string, at = Date.now()) { write({ ...read(), [id]: at }) }
export function forgetDeleted(id: string) {
  const all = read()
  if (all[id] === undefined) return
  delete all[id]
  write(all)
}
