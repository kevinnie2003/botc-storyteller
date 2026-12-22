// AI 复盘同步要记的两样（按账号记）：
// - 重新生成了、还没传上云端的（PendingRecaps）：以前没传成就再也不传了
// - 本机这份是云端哪个时刻的（RecapTimes）：别的设备上重新生成过，云端的时间更新，就再下载一次
const PENDING = 'PendingRecaps'
const TIMES = 'RecapTimes'
/** 每个账号最多记多少份的时间 */
const LIMIT = 1000

function read<T>(key: string): Record<string, T> {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? '{}') as Record<string, T> | null
    return v && typeof v === 'object' ? v : {}
  } catch { return {} }
}
function write(key: string, all: Record<string, unknown>) {
  try { localStorage.setItem(key, JSON.stringify(all)) } catch { /* 存不了就算了 */ }
}

export const pendingRecaps = (user: string): string[] => (user ? read<string[]>(PENDING)[user] ?? [] : [])
export function addPendingRecap(user: string, id: string) {
  if (user) write(PENDING, { ...read(PENDING), [user]: [...new Set([...pendingRecaps(user), id])] })
}
export function dropPendingRecap(user: string, id: string) {
  const left = pendingRecaps(user).filter((x) => x !== id)
  const { [user]: _, ...rest } = read<string[]>(PENDING)
  write(PENDING, left.length ? { ...rest, [user]: left } : rest)
}

export const recapTimes = (user: string): Record<string, number> => (user ? read<Record<string, number>>(TIMES)[user] ?? {} : {})
export function noteRecapTimes(user: string, times: Record<string, number>) {
  if (!user) return
  const kept = Object.entries({ ...recapTimes(user), ...times }).sort((a, b) => b[1] - a[1]).slice(0, LIMIT)
  write(TIMES, { ...read(TIMES), [user]: Object.fromEntries(kept) })
}
